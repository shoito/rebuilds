# Architecture: Slack

全体像と横断的な方針。領域ごとの設計は、同じディレクトリの各ファイルにある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html#glossary)の用語集にある。

領域ごとの文書の一覧は 7 節にある。

## 1. 全体構成

### 1.1 コンテキスト

次の図は、本システムを使う人と、本システムがやり取りする外部のシステムを示す（[intent.md](../intent.md) の Affected users and systems）。中の部品は 1.2 節にある。

```mermaid
flowchart LR
  member["メンバー<br/>一般メンバー・管理者・ゲスト"]
  pwa["Web クライアント（PWA）"]
  agent["AI エージェント<br/>MCP クライアント（E9）"]
  app["アプリ（ボット・連携）<br/>公開 API・イベントの配信（E12、MVP の後）"]
  ops["運用者（Ops）"]
  sys["本システム<br/>ワークスペース、チャンネル、メッセージ、<br/>既読と通知、検索、ファイル"]
  idp["ID プロバイダー<br/>SAML・OIDC の SSO、Google・Microsoft"]
  push["Web Push サービス"]
  mail["メールの送信（SES）"]
  site["外部の Web サイト<br/>リンクのプレビューの取得先"]
  ga["Google Analytics 4<br/>利用状況の分析"]

  member --> pwa
  pwa -- "HTTPS・WebSocket" --> sys
  agent -- "リモート MCP" --> sys
  app <-- "公開 API・Webhook" --> sys
  ops -- "期限付きの権限" --> sys
  sys --> idp
  sys --> push
  sys --> mail
  sys --> site
  pwa -.-> ga
```

- SSO（SAML・OIDC）は Business+ 以上、Google・Microsoft でのログインは全プラン（[ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md)、[identity-and-access.md](identity-and-access.md)）。
- リンクのプレビューの取得は、VPC の外の権限を持たない取得器から行う（[ADR-0016](../decisions/0016-isolated-link-unfurling.md)）。
- GA4 は、送る内容と読み込む条件を絞って、クライアントから送る（[ADR-0025](../decisions/0025-product-analytics-with-ga4.md)）。
- 運用者のアクセスは [ADR-0035](../decisions/0035-operator-access.md)。

### 1.2 コンテナ

次の図は、コンポーネントと、書き込みの経路・配信の経路を示す。

```mermaid
flowchart LR
  Browser["Browser"]
  CDN["CDN / LB"]
  API["API server"]
  PG[("PostgreSQL")]
  Relay["Relay"]
  Valkey["Valkey Pub/Sub"]
  GW["Gateway<br/>（WS 常時接続）"]
  Workers["Workers<br/>search indexer・notification・thumbnail"]
  S3[("Object Storage（S3）")]
  Browser --> CDN
  CDN -- "HTTPS" --> API
  API -- "write（tx: message + outbox）" --> PG
  PG -- "outbox" --> Relay
  Relay --> Valkey
  Valkey -- "subscribe ws:..:ch" --> GW
  GW -- "WebSocket" --> Browser
  Relay --> Workers
  Browser -- "upload（presigned URL）" --> S3
```

| コンポーネント | 責務 |
| --- | --- |
| API server | 認証・認可、書き込みのすべて、履歴取得。**状態を持たない** |
| Gateway | WebSocket 接続の保持、購読管理、イベントのファンアウト。DB に触れない |
| Relay | outbox テーブルを順に読み、Valkey と各 Worker 向けキューに流す |
| Workers | 検索インデックス更新、通知（メール / Web Push）、サムネイル生成 |
| PostgreSQL | 唯一の正本（source of truth） |
| Valkey | リアルタイム配信用のバス（Pub/Sub）。**失われてもよい**（クライアントが差分取得で回復する） |

ポイントは **書き込み経路（API → DB）と配信経路（Relay → Gateway）を分ける** こと（[ADR-0002](../decisions/0002-db-as-source-of-truth-with-outbox.md)）。配信が落ちてもデータは失われず、クライアントは再接続時の差分取得で追いつく。

### 1.3 主要な流れ

- **送信キューと楽観表示**：送信は IndexedDB の `outbox` に書いてから「送信中」で出し、SharedWorker がチャンネルごとの FIFO で 1 件ずつ送り、結果ごとに差し替え・再送・失敗にする（[client.md](client.md) の 3.6 節）
- **チャンネルごとの同期の状態**：`stale`・`catching_up`・`live` を、WebSocket の接続・差分取得・`seq` の欠損で移る（[client.md](client.md) の 3.5 節）
- **再接続と差分取得**：欠損の検知や再接続のとき `after_seq` で差分を取り、reader の結果が届かなければ writer から読み直す（[realtime.md](realtime.md) の 6 節）

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| リアルタイムの規模 | 数千万の接続中のクライアントに、世界のどこへでも 500ms でメッセージを届ける。ピークでは 1 台のホストが約 1,600 万のチャンネルを受け持つ | [Real-time Messaging](https://slack.engineering/real-time-messaging/)（2023-04-11 の技術ブログ） |
| リアルタイムの構成 | Channel Server が、一貫性ハッシュで割り当てたチャンネルの履歴をメモリに持つ（状態を持つ）。Gateway Server が利用者の情報と WebSocket の購読を持ち、近い地域で接続を受ける。壊れた Channel Server は 20 秒未満で入れ替わる | 同上 |
| 本文の長さ | `text` は 4,000 文字以内を推奨。40,000 文字を超えるメッセージは切り詰める | [chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage) |
| 投稿のレート | アプリの投稿は、チャンネルごとに 1 秒 1 件まで。短いバーストは許し、ワークスペース全体の上限も持つ | [Rate limits](https://docs.slack.dev/apis/web-api/rate-limits/) |
| Web API のレート制限 | 段階（Tier 1〜4：1 分に 1 回以上・20 回以上・50 回以上・100 回以上）と特別な段階。API のメソッド × ワークスペース × アプリの単位で数え、プランで変えない | 同上、[ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) |
| 未審査の配布型のアプリ | 履歴・スレッドの取得が 1 分に 1 回、1 回 15 件まで（2025 年 5 月から） | [ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) の References（2026 年 9 月に確認） |
| Events API | 3 秒以内に 2xx を返す。失敗は 3 回まで再送する（すぐ・1 分後・5 分後）。60 分の配送の 95% 超が失敗すると、購読を一時的に無効にする | [The Events API](https://docs.slack.dev/apis/events-api/) |
| 無料のプラン | 直近 90 日のメッセージとファイルを閲覧・検索できる。アプリは 10 個まで。1 年より古いデータは順に消すことがある（2024-08-26 から） | [Usage limits for free workspaces](https://slack.com/intl/en-gb/help/articles/115002422943-Message-file-and-app-limits-on-the-free-version-of-Slack) |
| プランの区分と機能 | Free・Pro・Business+・Enterprise。SAML の SSO と SCIM は Business+ から。監査ログ・リーガルホールドは Enterprise だけ。有料プランに人数の上限はない | [ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) の References（2026 年 9 月に確認） |
| ファイル | 1 ファイル 1 GB まで | [Add files to Slack](https://slack.com/help/articles/201330736-Add-files-to-Slack)（ページは取得できず、検索の抜粋で確認） |
| 対応ブラウザ | Web（PWA を含む）は Safari 17 以上（macOS・iOS・iPadOS）。Chrome・Edge・Firefox は [client.md](client.md) の 1 節の表。ネイティブアプリは作らない。半年ごと（5 月・11 月）に見直す | [client.md](client.md) の 13 節（2026-09-26 に確認） |
| 本家の DB・検索用索引・通知経路の内部、通知の遅延と SLA の数値 | 公式資料で確認できなかった | **未検証** |

表の 1〜5 行目と 7・8・10 行目は 2026-10-11 に確認した。この設計は振る舞いを参考にするが、本家の内部実装の再現は目的にしない（[intent.md](../intent.md) の Constraints、[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| リアルタイムの配信 | Channel Server がチャンネルの履歴をメモリに持つ | DB を唯一の正本にし、Relay・Valkey・Gateway はベストエフォートで状態を作らない。欠けた分はクライアントが `seq` で取り戻す | 配信が落ちてもデータを失わない（[ADR-0002](../decisions/0002-db-as-source-of-truth-with-outbox.md)、[ADR-0003](../decisions/0003-redis-pubsub-for-fanout.md)、[realtime.md](realtime.md) の 1 節） |
| 長すぎる本文 | 40,000 文字を超えると切り詰める | 40,000 文字を超えると 400 で拒否する | [messaging.md](messaging.md) の「上限」 |
| 1 ファイルの大きさ | 1 GB まで | MVP は 100 MB まで。100 MB 超・最大 1 GB のマルチパートのアップロードは S2 で足す | [files.md](files.md) の 4・7 節 |
| 公開 API の形 | メソッド名を URL にする RPC（`chat.postMessage` など） | リソース指向の REST。本家の SDK との互換は目的にしない | [public-api.md](public-api.md) の 3.1 節、[ADR-0030](../decisions/0030-versioned-public-api.md) |
| パスワード | パスワードでのログインがある | 持たない。メールの OTP、パスキー、Google・Microsoft、SSO | [identity-and-access.md](identity-and-access.md) の 2.1 節 |
| Enterprise での MCP のクライアント | 登録済みのアプリだけ。管理者が通常のアプリの承認で承認する | 任意のクライアントを受ける（CIMD）。Enterprise は許可リスト（初期は空）を既定にし、MCP の利用そのものも既定で無効 | [mcp.md](mcp.md) の決定、[ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) |
| リンクのプレビュー | メンバーと投稿者が切れる | 加えて、ワークスペースの設定で無効にできる | [security.md](security.md) の決定 |
| データの保管地域 | Business+ から選べる | 単一リージョン（東京、DR は大阪）の間は提供しない | [ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) |
| Huddle、Slack Connect、Canvas・Lists、Enterprise Grid、モバイルネイティブアプリ | ある | 作らない（Workflow Builder と、公開 API・アプリは MVP の後） | [intent.md](../intent.md) の Non-goals |

## 2. 規模の段階

最初から最大規模の構成にはしない。段階ごとに、構成を変える地点を決めておく。

| 段階 | 同時接続 | 最大ワークスペースの人数 | 構成 |
| --- | --- | --- | --- |
| S1（MVP） | 5 万 | 5,000 | 1 リージョン（東京）・3 AZ。DB は writer 1 台＋reader 1 台。Valkey は 1 シャード。検索は PostgreSQL。災害復旧は、大阪にインスタンスなしの Aurora Global Database のセカンダリクラスタを置く |
| S2 | 25 万 | 20,000 | DB の reader を増やす。Valkey をクラスタにし、sharded pub/sub を使う。検索を OpenSearch へ移す（ADR-0004）。巨大チャンネル向けのファンアウト経路を分ける |
| S3 | 100 万 | 100,000 | セル構成：1 つのセルがスタック一式を持ち、ワークスペースをセルに割り当てる。大口のワークスペースには専用セルを割り当てる。災害復旧用に大阪リージョンを使う |

段階を上げる判断の基準は、[infrastructure.md](infrastructure.md) に書く。

### 2.1 費用モデル

アクティブなメンバー 1 人・1 か月の原価を次の和で見る。S1 の月額は [infrastructure.md](infrastructure.md) の 9 節の概算（東京のオンデマンド料金、±50%）を、DAU は [capacity.md](capacity.md) の 1 節の 10 万を使う。

```
メンバー 1 人・1 か月の原価 = 接続と API（Fargate：Gateway、API、Worker）
                          ＋ 正本の DB（Aurora：writer・reader、I/O-Optimized、Global Database の複製）
                          ＋ 配信のバス（ElastiCache の Valkey）
                          ＋ 配信の経路（CloudFront、ALB、データ転送）
                          ＋ 出口のネットワーク（NAT ゲートウェイ、Network Firewall）
                          ＋ 可観測性（ログ、メトリクス、トレース）
                          ＋ セキュリティの統制（WAF、GuardDuty、Security Hub ほか）
                          ＋ 保存（S3、バックアップ、大阪の待機）
                          ＋ 通知とキュー（SES、SQS、Secrets Manager、KMS ほか）
```

- S1 の本番は月 約 10,000 USD で、DAU 10 万で割ると、メンバー 1 人・1 か月 約 0.1 USD になる（staging・dev・shared の約 3,000 USD を含めない）。
- いちばん大きいのは Aurora（約 2,500 USD、本番の約 25%）で、Fargate、CloudFront・ALB・データ転送、可観測性（各 約 1,500 USD）が続く（[infrastructure.md](infrastructure.md) の 9 節）。
- S2 では検索に OpenSearch が加わる（[ADR-0004](../decisions/0004-postgres-fulltext-search-first.md)）。段階ごとの単価と台数は、capacity の領域で公開の価格から入れ、負荷試験で確認する。
- ワークスペースごとの原価は、[observability.md](observability.md) の上位テナントの指標から按分して推定する（[infrastructure.md](infrastructure.md) の 9 節）。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 規模 | 1 ワークスペース最大 5,000 人、全体で同時接続 5 万 | S2・S3 は 2 節 |
| NFR-002 | 送信 → 他者の画面に表示 | p99 500ms 以内（同一リージョン） | |
| NFR-003 | メッセージ投稿 API | p99 200ms 以内 | |
| NFR-004 | 可用性 | 月間 99.9% | S3 で 99.95% |
| NFR-005 | 耐久性 | 投稿 API が成功を返したメッセージは失わない | |
| NFR-006 | 検索への反映 | 投稿から 10 秒以内 | |
| NFR-007 | 復旧（AZ の障害） | RPO 0、RTO 5 分以内 | 自動フェイルオーバー |
| NFR-008 | 復旧（リージョン障害） | RPO 15 分以内、RTO 4 時間以内 | S3 で RPO 1 分、RTO 1 時間 |
| NFR-009 | テナント分離 | 別のワークスペースのデータが見えるイベントは 0 件 | ADR-0009 |
| NFR-010 | 通知の遅延 | DM と @メンバーの Web Push を、投稿から p95 5 秒以内に送信する | [read-state-and-notifications.md](read-state-and-notifications.md) の 10 節。送信までを測る（端末への到達は Push サービスに依存するため含めない） |

## 4. 技術スタック

| 層 | 選定 | AI エージェント視点での理由 |
| --- | --- | --- |
| 言語 | TypeScript（フロント・バック共通） | 型を API 契約として共有でき、エージェントが境界をまたいでも整合を保ちやすい |
| API | Hono RPC＋Zod | API の型をクライアントが直接参照し、生成を挟まずに契約を共有できる。入出力の変更が型検査の失敗として即座に見える（ADR-0008） |
| Gateway | Node.js＋`ws` | 同じ言語・同じイベント型を使える |
| DB | PostgreSQL 18＋Drizzle | SQL に近く、生成されるクエリが読みやすい。マイグレーションをレビューしやすい。18 は `uuidv7()` を標準で持つ（ADR-0009） |
| Web | React＋TanStack Query＋Vite | 学習データが多く、エージェントの出力品質が安定する |
| テスト | Vitest、fast-check、Testcontainers、Playwright | 実 DB・実ブラウザで検証でき、モックで誤魔化せない |
| ローカル環境 | Docker Compose（Postgres、Valkey、MinIO） | エージェントが 1 コマンドで起動・破棄できる |
| 認証 | Better Auth（自前でホスト） | TypeScript で、Hono・Drizzle と組み合わせられる。MCP の認可にも使える（ADR-0012、0028） |
| 実行基盤 | AWS（ECS Fargate、Aurora、ElastiCache、SQS、S3、CloudFront） | ADR-0011 |
| IaC | Terraform | 変更を plan で読んでから承認できる（ADR-0020） |
| 可観測性 | OpenTelemetry（ADOT）→ AMP、X-Ray、CloudWatch Logs、Grafana | ADR-0021 |
| フィーチャーフラグ | AWS AppConfig | ADR-0026 |
| 利用状況の分析 | Google Analytics 4（許可リストのイベントだけ） | ADR-0025 |
| AI エージェントとの接続 | リモート MCP サーバー（MCP 2026-07-28、公式 TypeScript SDK v2） | ADR-0028 |

詳細は [ADR-0007](../decisions/0007-typescript-stack.md)、API の契約の持ち方は [ADR-0008](../decisions/0008-hono-rpc-for-api-contract.md)。

## 5. 主な決定

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-per-channel-sequence.md) | 順序付けはチャンネル内連番 `seq` |
| [0002](../decisions/0002-db-as-source-of-truth-with-outbox.md) | DB を唯一の正本とし、配信はベストエフォート。連携は transactional outbox |
| [0003](../decisions/0003-redis-pubsub-for-fanout.md) | リアルタイム配信のバスは Redis Pub/Sub |
| [0004](../decisions/0004-postgres-fulltext-search-first.md) | 検索は PostgreSQL＋pg_bigm で始める |
| [0005](../decisions/0005-single-authorization-check.md) | 権限判定を 1 つの関数に集約する |
| [0006](../decisions/0006-message-body-ast.md) | 本文は独自の軽量 AST（JSON） |
| [0007](../decisions/0007-typescript-stack.md) | TypeScript で統一した技術スタック |
| [0008](../decisions/0008-hono-rpc-for-api-contract.md) | API の契約を Hono RPC の型で共有する。WebSocket イベントは Zod スキーマで検証する |
| [0009](../decisions/0009-pooled-tenancy-with-rls.md) | テナントは共有スキーマで持ち、RLS で分離を強制する。ID は UUIDv7 |
| [0010](../decisions/0010-accounts-and-workspace-members.md) | グローバルなアカウントと、ワークスペースごとのメンバーを分ける |
| [0011](../decisions/0011-aws-container-platform.md) | AWS 上で、ECS Fargate とマネージドサービスを使って動かす |
| [0012](../decisions/0012-self-hosted-auth-with-better-auth.md) | 認証は Better Auth で自前でホストし、ワークスペースとメンバーは自前のモデルで持つ |
| [0013](../decisions/0013-gateway-scaling-and-presence.md) | Gateway を水平に増やし、購読をノードごとに集約する。在席は TTL と必要な分だけの購読 |
| [0014](../decisions/0014-sqs-worker-queues-and-notification-delivery.md) | Relay と Worker の間に SQS。通知は冪等な多段の処理 |
| [0015](../decisions/0015-file-upload-scan-and-delivery.md) | ファイルは署名付き PUT、GuardDuty でスキャン、短命な署名付き URL で配る |
| [0016](../decisions/0016-isolated-link-unfurling.md) | リンクのプレビューは、VPC の外で権限を持たない取得器（Lambda）で行う。ADR-0011 の例外 |
| [0017](../decisions/0017-encryption-and-key-management.md) | TLS、KMS のカスタマー管理キー、Secrets Manager の自動ローテーション |
| [0018](../decisions/0018-audit-log.md) | 監査ログは同じトランザクションで DB に書き、改ざんできないアーカイブへ送る |
| [0019](../decisions/0019-data-retention-and-deletion.md) | 保持ポリシーとリーガルホールド。論理削除から非同期の物理削除へ |
| [0020](../decisions/0020-infrastructure-as-code-with-terraform.md) | インフラを Terraform で定義する |
| [0021](../decisions/0021-observability-stack.md) | OpenTelemetry で計装し、AMP・X-Ray・CloudWatch Logs に送る |
| [0022](../decisions/0022-zero-downtime-deploy-and-migrations.md) | 無停止のデプロイと、expand / contract のスキーマ変更 |
| [0023](../decisions/0023-cell-based-architecture.md) | S3 でセル構成に移る（proposed） |
| [0024](../decisions/0024-client-data-layer-and-offline.md) | クライアントは Timeline ストア＋TanStack Query、SharedWorker、IndexedDB |
| [0025](../decisions/0025-product-analytics-with-ga4.md) | 利用状況の分析に GA4 を使う。送る内容と読み込む条件を絞る |
| [0026](../decisions/0026-feature-flags.md) | フィーチャーフラグの種類と運用 |
| [0027](../decisions/0027-search-table-rls-exception.md) | 検索用のテーブルだけ RLS を外し、関数を経由してしか読めないようにする |
| [0028](../decisions/0028-remote-mcp-server.md) | AI エージェント向けに、リモートの MCP サーバーを提供する |
| [0029](../decisions/0029-rate-limiting.md) | レート制限を、層・主体・テナントの共通の枠組みで行う |
| [0030](../decisions/0030-versioned-public-api.md) | バージョン付きの公開 API を、内部 API と分けて提供する（MVP の後） |
| [0031](../decisions/0031-app-platform.md) | アプリのプラットフォーム（インストール、ボット、イベントの配信、インタラクティブ） |
| [0032](../decisions/0032-plans-and-entitlements.md) | プランごとの上限と機能を、ワークスペースの entitlement として持つ |
| [0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) | プラン、アプリの配布と審査、ボットの投稿の枠、配送の記録を、本家 Slack に寄せて決める |
| [0034](../decisions/0034-workspace-import-from-other-tools.md) | 他のツールからの取り込みは、新しいチャンネルに通常の投稿経路を通さずに行う。MVP の後（E8）に提供する |
| [0035](../decisions/0035-operator-access.md) | 運用者は常設で本文を読めず、DB は期限付きの権限、中身の参照は owner の許可で行う |

リポジトリ共通の決定（開発プロセス、ブランチモデル）は、ルートの [docs/decisions/](../../../../docs/decisions/) にある。

## 6. リスクと未解決の問い

- **巨大チャンネル（数千人）のファンアウト**：1 投稿あたり数千件の push になる。Gateway 側で購読をチャンネル単位にまとめ、Valkey からの受信を Gateway 1 台につき 1 回にする設計で足りるかは、負荷試験で確認する。
- **`last_seq` 採番のホットスポット**：全社アナウンスのように書き込みが集中するチャンネルでは、行ロック待ちが発生しうる。書き込み頻度は低いため問題になりにくいと見込むが、計測する。
- **RLS の性能と設定漏れ**：ポリシーの条件が全クエリに加わる。`workspace_id` を先頭にしたインデックスで足りるかを負荷試験で確認する。コンテキストの設定漏れは 0 件になる（安全側に倒れる）が、「データが消えた」ように見える不具合として現れるため、検知しにくい。
- **テナント間の負荷の偏り**：大きなワークスペース 1 つが共有 DB と Gateway を占有しうる。テナント単位の上限とレート制限（runbooks）で抑え、足りなければ ADR-0009 の「将来の拡張」へ移る。
- **未読数の正確さ**：近似で許容したが、「未読 3 件と出ているのに見当たらない」はユーザーの不信を招く。
- **データ保持と削除**：保持期間ポリシーやリーガルホールドは MVP に含めていない。E8 で扱う（ADR-0019、ADR-0033）。
- **マネージドサービスの対応状況**：2026-09 に確認済み。Aurora PostgreSQL は PostgreSQL 18（`uuidv7()`）と pg_bigm に対応し、大阪リージョンも Aurora PostgreSQL 18.3 以降の Global Database に対応している（ADR-0011 の Confirmation）。残るのは、大阪のセカンダリクラスタをインスタンスなしで持ち、切り替え前にインスタンスを追加する手順を、実環境で試すことだけ（[infrastructure.md](infrastructure.md)）。
- **検索の RLS の例外**：`search` スキーマだけは、テナント分離を関数の実装に頼る（ADR-0027）。関数の変更のレビューと、プロパティベーステストで守る。
- **認証の基盤への依存**：Better Auth の脆弱性（例：SSO プラグインの CVE-2026-53515、1.6.11 で修正）の影響を直接受ける。使うエンドポイントを許可リストで絞り、勧告を監視する（ADR-0012）。
- **ブラウザの対応**：SharedWorker と Web Push の対応は、ブラウザと OS のバージョンに依存する。下限は Safari 17 に決めた（[client.md](client.md) の 13 節）。
- **第三者のスクリプト**：GA4 を読み込むワークスペースでは、CSP が広がる（ADR-0025）。
- **AI エージェントの書き込み**：MCP の書き込みは、プロンプトインジェクションで誤用されうる。既定で無効にし、レート制限と監査で抑える（ADR-0028）。
- **外部との互換性**：公開 API とアプリ（E12）は、提供を始めると互換性を長く保つ義務が生じる。バージョンの方針（ADR-0030）と OpenAPI の破壊的変更の検査で守る。
- **レート制限の基盤**：判定のたびに Valkey へ 1 往復する。Valkey の障害中は、一般の制限が緩くなる（ADR-0029）。

### 残る未解決事項

持ち越し（計測・PoC・後の段階で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 巨大チャンネルのファンアウト、`last_seq` のホットスポット、RLS の性能 | E7 の `capacity-load-tests`（k6）で計測して判断する。足りなければ E10 の `large-channel-path` へ |
| 大阪の headless のセカンダリクラスタの切り替え手順 | 対応状況は確認済み（ADR-0011）。E1 の `terraform-foundation` の後、staging で手順を試す |
| iOS の PWA のバックグラウンドでの接続の寿命 | E4 の着手前に、実機の PoC で測る（[client.md](client.md) の 3.4 節） |

法務の確認待ちの項目（全データのエクスポートでメンバーへ自動で通知しないこと）は決めていない（[intent.md](../intent.md) の Open questions）。

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

| ファイル | 範囲 | ADR |
| --- | --- | --- |
| [data-model.md](data-model.md) | データモデルの正本：規約、ER 図、テーブルの定義（[data-model/](data-model/identity.md) に領域ごと）、Valkey・S3・検索・イベントの形式、横断的な不変条件、テナントのコンテキスト | [0001](../decisions/0001-per-channel-sequence.md)、[0002](../decisions/0002-db-as-source-of-truth-with-outbox.md)、[0009](../decisions/0009-pooled-tenancy-with-rls.md)、[0010](../decisions/0010-accounts-and-workspace-members.md) |
| [identity-and-access.md](identity-and-access.md) | 認証、セッション、SSO、招待、ロールと権限 | [0005](../decisions/0005-single-authorization-check.md)、[0009](../decisions/0009-pooled-tenancy-with-rls.md)、[0010](../decisions/0010-accounts-and-workspace-members.md)、[0012](../decisions/0012-self-hosted-auth-with-better-auth.md) |
| [messaging.md](messaging.md) | 投稿・編集・削除・スレッド・リアクション・メンション、本文、リンクのプレビュー | [0001](../decisions/0001-per-channel-sequence.md)、[0002](../decisions/0002-db-as-source-of-truth-with-outbox.md)、[0005](../decisions/0005-single-authorization-check.md)、[0006](../decisions/0006-message-body-ast.md) |
| [realtime.md](realtime.md) | Gateway、購読、ファンアウト、在席・入力中、再接続と差分取得 | [0001](../decisions/0001-per-channel-sequence.md)、[0002](../decisions/0002-db-as-source-of-truth-with-outbox.md)、[0003](../decisions/0003-redis-pubsub-for-fanout.md)、[0008](../decisions/0008-hono-rpc-for-api-contract.md)、[0009](../decisions/0009-pooled-tenancy-with-rls.md)、[0011](../decisions/0011-aws-container-platform.md)、[0013](../decisions/0013-gateway-scaling-and-presence.md) |
| [read-state-and-notifications.md](read-state-and-notifications.md) | 既読・未読、通知（Web Push、メール）、通知設定 | [0014](../decisions/0014-sqs-worker-queues-and-notification-delivery.md) |
| [search.md](search.md) | 全文検索、インデックス、権限の適用 | [0004](../decisions/0004-postgres-fulltext-search-first.md)、[0005](../decisions/0005-single-authorization-check.md)、[0027](../decisions/0027-search-table-rls-exception.md) |
| [files.md](files.md) | ファイルのアップロード、スキャン、サムネイル、配信 | [0009](../decisions/0009-pooled-tenancy-with-rls.md)、[0015](../decisions/0015-file-upload-scan-and-delivery.md) |
| [client.md](client.md) | Web クライアント | [0024](../decisions/0024-client-data-layer-and-offline.md) |
| [mcp.md](mcp.md) | AI エージェント向けのリモート MCP サーバー | [0028](../decisions/0028-remote-mcp-server.md) |
| [public-api.md](public-api.md) | バージョン付きの公開 API（MVP の後、E12） | [0030](../decisions/0030-versioned-public-api.md)、[0031](../decisions/0031-app-platform.md) |
| [apps.md](apps.md) | アプリのプラットフォーム：インストール、イベントの配信、インタラクティブ（MVP の後、E12） | [0030](../decisions/0030-versioned-public-api.md)、[0031](../decisions/0031-app-platform.md)、[0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) |
| [security.md](security.md) | 脅威モデル、暗号化、監査ログ、濫用対策、データのライフサイクル | [0016](../decisions/0016-isolated-link-unfurling.md)、[0017](../decisions/0017-encryption-and-key-management.md)、[0018](../decisions/0018-audit-log.md)、[0019](../decisions/0019-data-retention-and-deletion.md)、[0034](../decisions/0034-workspace-import-from-other-tools.md)、[0035](../decisions/0035-operator-access.md) |
| [infrastructure.md](infrastructure.md) | AWS の構成、環境、IaC、冗長化、バックアップと災害復旧、デプロイ、コスト | [0011](../decisions/0011-aws-container-platform.md)、[0020](../decisions/0020-infrastructure-as-code-with-terraform.md)、[0022](../decisions/0022-zero-downtime-deploy-and-migrations.md)、[0023](../decisions/0023-cell-based-architecture.md)、[0036](../decisions/0036-narrowing-journal-for-osaka.md) |
| [observability.md](observability.md) | ログ、メトリクス、トレース | [0021](../decisions/0021-observability-stack.md) |
| [capacity.md](capacity.md) | 負荷モデル、部品ごとの必要量、パラメーターの設定、キャパシティの運用 | — |
| [delivery.md](delivery.md) | ブランチ、CI、デプロイ、リリース、フィーチャーフラグ | [0020](../decisions/0020-infrastructure-as-code-with-terraform.md)、[0022](../decisions/0022-zero-downtime-deploy-and-migrations.md)、[0026](../decisions/0026-feature-flags.md) |
| [rate-limiting.md](rate-limiting.md) | レート制限、同時実行の制限、テナント単位の上限の一覧（プランによらない） | [0029](../decisions/0029-rate-limiting.md)、[0032](../decisions/0032-plans-and-entitlements.md)、[0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) |
| [design-log.md](design-log.md) | 設計工程ごとの決定の記録（経緯） | — |
