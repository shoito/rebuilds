# Architecture: Notion

全体像と横断的な方針。領域ごとの設計は、同じディレクトリの各ファイルにある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/notion/docs/primer/index.html#glossary)の用語集にある。

領域ごとの文書の一覧は 7 節にある。

## 1. 全体構成

### 1.1 コンテキスト

次の図は、本システムを使う人と、本システムがやり取りする外部のシステムを示す。中身の部品は 1.2 節にある。

```mermaid
flowchart LR
  Member["ワークスペースのメンバー<br/>ブラウザ、デスクトップ"]
  Guest["ゲスト<br/>ページ単位で招待"]
  Viewer["公開ページの閲覧者"]
  Integ["連携<br/>公開 API の利用者、Webhook の受け手"]
  Agent["AI エージェント<br/>MCP、API とトークン"]
  Sys["本システム<br/>ブロックとページ、同時編集、データベース、<br/>権限と共有、検索、コメントと通知、API"]
  Mail["メール（SES）"]
  Push["デスクトップ・Web Push"]
  IdP["SAML の IdP<br/>SSO（MVP の後）"]
  Member -- "HTTPS・WebSocket" --> Sys
  Guest -- "HTTPS・WebSocket" --> Sys
  Viewer -- "公開サイト（別のドメイン）" --> Sys
  Integ -- "REST" --> Sys
  Sys -- "Webhook" --> Integ
  Agent -- "MCP・REST" --> Sys
  Sys --> Mail
  Sys --> Push
  Sys -- "SSO" --> IdP
```

使う人は [intent.md](../intent.md) の「Affected users and systems」による。公開サイトは [ADR-0020](../decisions/0020-published-pages-isolation.md)、連携と MCP は [api-and-integrations.md](api-and-integrations.md)、メールと push は [comments-and-notifications.md](comments-and-notifications.md) の 5 節、SSO は [permissions-and-sharing.md](permissions-and-sharing.md) の 6 節にある。

### 1.2 コンテナ

次の図は、変更の受け付けから配信までの経路と、主なコンポーネントを示す。

```mermaid
flowchart TB
  Client["ブラウザ・デスクトップ<br/>（ローカル保存：SQLite（WASM、OPFS））"]
  API["API<br/>変更の受け付け（操作の検証・権限・順序付け）"]
  Aurora[("Aurora<br/>（ワークスペースで論理シャード）")]
  Relay["Relay"]
  Bus["配信のバス"]
  GW["Sync Gateway（WebSocket）"]
  Worker["Worker<br/>（検索用索引、通知、ファイル、Webhook）"]
  Files[("ファイル（S3・CloudFront）")]
  Client -- "HTTPS（読み込み・API）" --> API
  Client <-- "WebSocket（変更の送受信・在席）" --> GW
  API --> Aurora
  Aurora -- "outbox" --> Relay
  Relay --> Bus
  Bus --> GW
  Relay --> Worker
  API --> Files
```

| コンポーネント | 責務 |
| --- | --- |
| API | 読み込み、検索、データベースの問い合わせ、共有設定。変更の受け付けと検証 |
| Sync Gateway | WebSocket の接続、ページ単位の購読、変更と在席の配信 |
| Relay | outbox を読み、配信のバスと SQS へ送る。物理クラスタごとにグループを持ち、論理シャードごとのリースで分担する（[collaboration.md](collaboration.md) の 7.3 節） |
| Aurora | ブロック・操作の記録・権限の正本。ワークスペースを単位に論理シャードに分ける |
| Worker | 検索用索引、通知、ファイルの処理、Webhook、エクスポート |
| クライアントのローカル保存 | 開いたページとブロックのコピー、未送信の変更の待ち行列（オフライン） |

原則は 3 つ。

- **すべてはブロック。** ページもデータベースの行も、ブロックの一種として同じ仕組みで保存・同期・権限判定をする（[ADR-0002](../decisions/0002-everything-is-a-block.md)）。
- **ワークスペースで分け、ワークスペースで閉じる。** テナントの境界はワークスペースで、Slack と同じく RLS で分ける。シャードもワークスペースで決め、1 つの操作が 1 つのシャードで閉じるようにする（[ADR-0003](../decisions/0003-workspace-sharding.md)）。
- **権限はページのツリーを継承する。** ブロックの権限は、祖先のページの設定から決まる。判定関数を 1 つにし、検索・通知・API・リレーションのすべてが通る（[ADR-0004](../decisions/0004-inherited-page-permissions.md)）。

### 1.3 主要な流れ

- **構造とプロパティの衝突**：サーバーがトランザクションを `seq` の順に適用するとき、2 台の端末の操作がどう決着するかを、表の 3 つの行で示す（[collaboration.md](collaboration.md) の 6 節）
- **長時間のオフラインの統合**：再接続後に、持っているページの鮮度を確認して追いつくことと、待ち行列を FIFO で送ることを示す（[collaboration.md](collaboration.md) の 11.4 節）
- **再シャーディング**：論理シャードを別の物理クラスタへ移す手順のうち、1 回の切り替え（8〜16 シャード）を示す（[infrastructure.md](infrastructure.md) の 3.4 節）
- **変更の流れと配信**：API がトランザクションを 1 つの DB のトランザクションで書き、Relay が outbox から配信のバスと SQS へ送る（[collaboration.md](collaboration.md) の 7 節）
- **権限変更の反映**：`acl_version` を上げ、`acl.changed` で Sync Gateway の購読と検索用索引を直す（[permissions-and-sharing.md](permissions-and-sharing.md) の 5.3 節）

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 規模 | 利用者 1 億超（2024 年 8 月）。ブロックは 2021 年の 200 億から 2024 年に 2,000 億超、6〜12 か月で倍。書き込みの 90% は既存の行の更新 | [100 million of you](https://www.notion.com/blog/100-million-of-you)（2026-10-11）、[Building and scaling Notion's data lake](https://www.notion.com/blog/building-and-scaling-notions-data-lake)（[block-model.md](block-model.md) の 1 節、[capacity.md](capacity.md) の 1.2 節） |
| シャード | Postgres をワークスペースの ID で 480 の論理シャード（スキーマ）に分け、1 つの物理 DB に 15 のスキーマを置いた。振り分けはアプリの層。後に物理を 32 から 96 に論理レプリケーションで分け、同期は 12 時間、利用者に見えたのは短い「保存中」の表示だけ | [Herding elephants](https://www.notion.com/blog/sharding-postgres-at-notion)、[The Great Re-shard](https://www.notion.com/blog/the-great-re-shard)（[ADR-0027](../decisions/0027-shard-router.md)、[infrastructure.md](infrastructure.md) の 3.4 節） |
| ブロックと変更単位 | ブロックは `id`・`type`・`properties`・`content`・`parent` を持つ。操作をまとめたトランザクションを `/saveTransactions` で送り、サーバーが検証して記録する | [The data model behind Notion's flexibility](https://www.notion.com/blog/data-model-behind-notion)（[block-model.md](block-model.md) の 1 節） |
| 配信 | `MessageStore` への WebSocket でレコードを購読し、バージョンが変わったら `syncRecordValues` で取り直す | 同上（[collaboration.md](collaboration.md) の 2 節） |
| テキストの統合 | 2025 年 7 月から、RGA に Peritext の書式の操作を追加した CRDT。分割・結合に text slice を使う。以前は同じブロックへの同時編集が LWW で失われた。テキスト以外のプロパティは片方だけが残る | [How Notion handles concurrent editing with CRDTs](https://www.notion.com/blog/how-notion-handles-concurrent-editing-with-crdts)、[オフラインで使う](https://www.notion.com/help/use-pages-offline)（[collaboration.md](collaboration.md) の 2 節） |
| オフライン | デスクトップとモバイルアプリだけ。明示したページ（有料プランでは最近のページとお気に入りも）。データベースは最初のビューの先頭 50 行、子ページは含めない | [How we made Notion available offline](https://www.notion.com/blog/how-we-made-notion-available-offline)（[collaboration.md](collaboration.md) の 2 節） |
| 検索 | Elasticsearch に、ブロック単位で、文書ごとの権限を解決して入れる。外部バージョンで新しい書き込みを優先する | [Rebuilding Notion's lexical search reindexer](https://www.notion.com/blog/rebuilding-notions-lexical-search-reindexer)（[search.md](search.md) の 2 節） |
| ロールと所有者 | ワークスペースの所有者、メンバーの管理者（Enterprise）、メンバー、ゲストの 4 つ。所有者はプライベートのページを含むデータにアクセスしうる | [Who's who in a workspace](https://www.notion.com/help/whos-who-in-a-workspace)、[Data your workspace owner can access](https://www.notion.com/help/data-accessible-by-your-workspace-owner)（2026-09-27。[permissions-and-sharing.md](permissions-and-sharing.md) の 2.2 節） |
| ゴミ箱と履歴 | ゴミ箱は 30 日（Enterprise は変えられる）。ページの履歴は Free 7 日、Plus 30 日、Business 90 日、Enterprise は任意 | [Duplicate, delete, and restore content](https://www.notion.com/help/duplicate-delete-and-restore-content)（[block-model.md](block-model.md) の 8・9 節） |
| 公開 API | `Notion-Version` の日付でバージョンを選ぶ。連携ごとに平均 3 回/秒（Business・Enterprise は 10 回/秒）。リクエストは 500 KB・1,000 ブロックまで、リッチテキストは 2,000 文字、配列は 100 要素まで。検索はタイトルだけ | [Versioning](https://developers.notion.com/reference/versioning)、[Request limits](https://developers.notion.com/reference/request-limits)（2026-10-11）、[Search](https://developers.notion.com/reference/post-search)（[api-and-integrations.md](api-and-integrations.md) の 4・5 節） |
| Webhook | 登録した URL に一度だけ `verification_token` を送って確認し、以後の配送に `X-Notion-Signature`（HMAC-SHA256）を付ける | [Webhooks](https://developers.notion.com/reference/webhooks)、[Event types & delivery](https://developers.notion.com/reference/webhooks-events-delivery)（[api-and-integrations.md](api-and-integrations.md) の 6 節） |
| エディタの実装、データベースの問い合わせの索引、在席・カーソルの実装 | 公式資料で確認できなかった | **未検証**（[editor.md](editor.md) の 3 節、[databases.md](databases.md) の 1 節、[collaboration.md](collaboration.md) の 2 節） |

日付を付けた行はその日に確認した。日付のない行は、各領域の文書が設計工程（2026-09-26〜27）で確認したもの。この設計は振る舞いを参考にするが、本家のコードを使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

- **所有者も、ページの権限を迂回しない。** 他のメンバーのプライベートのページは、所有者でも通常の画面では読めない（[permissions-and-sharing.md](permissions-and-sharing.md) の 2.2 節、[ADR-0033](../decisions/0033-transfer-private-pages-of-deactivated-members.md)）。
- **オフラインを Web（PWA）でも使える**（[ADR-0013](../decisions/0013-offline-availability-policy.md)）。テキストの CRDT は Fugue＋Peritext を自前で作る（[ADR-0010](../decisions/0010-text-crdt-with-server-ordered-structure.md)）。
- **検索はページ単位で索引し、権限キーと読み直しの二重で権限を適用する**（[ADR-0023](../decisions/0023-search-engine-and-permission-filtering.md)）。
- **公開 API の `POST` に `Idempotency-Key` を持つ。個人のアクセストークンは MVP で持たず、AI エージェントは MCP を使う**（[api-and-integrations.md](api-and-integrations.md) の 3.1・4.2 節）。
- **アカウントのメールアドレスは 1 つだけで、変える時は置き換える。** 本家は 5 つまで持てる（[security.md](security.md) の 7.2 節）。
- **ブロックをまたぐ部分的なテキストの選択を MVP で作らない**（[editor.md](editor.md) の 3 節）。
- **ヘッダー・ドメインに本家の名前を使わない**（`<Brand>-Version`、`X-<Brand>-Signature`。[リポジトリ共通の ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）。

## 2. 規模の段階

| 段階 | 利用者 | ブロック | 同時接続 | 構成 |
| --- | --- | --- | --- | --- |
| S1（MVP） | 10 万 | 10 億 | 1 万 | 1 リージョン（東京）。Aurora の 1 クラスタに論理シャード 480 を持つ（物理は 1） |
| S2 | 1,000 万 | 1,000 億 | 100 万 | 論理シャードを複数の物理クラスタに分ける。検索と分析を独立したクラスタに |
| S3 | 1 億 | 数千億 | 1,000 万 | 物理クラスタを増やし、データレイクを分析と AI の基盤にする。複数のリージョン |

論理シャード数（480）は、本家の値に合わせ、S1 から固定する（[Herding elephants](https://www.notion.com/blog/sharding-postgres-at-notion)）。物理の数だけを段階で増やす。

### 2.1 費用モデル

利用者の月の原価を次の和で見る。単価は [infrastructure.md](infrastructure.md) の 13 節の概算（Slack の単価をもとにした）による。

```
利用者の月あたりの原価 = Aurora（ブロック・操作ログ・権限の正本。書き込みと保存、Global Database の複製）
                     ＋ OpenSearch（ページ単位の索引と検索）
                     ＋ API・Sync Gateway・Relay・Worker（ECS Fargate）と配信のバス（ElastiCache）
                     ＋ ファイル（S3・CloudFront）とデータ転送
                     ＋ 通知（SES、Web Push）
                     ＋ バックアップ、大阪の待機、可観測性、セキュリティのサービス
```

- S1 の本番の月額は約 17,200 USD（±50%）。大きいのは Aurora（6,000）と OpenSearch（4,500）で、OpenSearch の単価は E8 の `load-test-k6` で確認する（[infrastructure.md](infrastructure.md) の 13 節）。
- 目安として、10 万の利用者で割ると、1 利用者の月あたり約 0.17 USD になる。
- Aurora の量は、トランザクションの数（1 件あたり平均 5 行の書き込み）と、30 日ぶんの操作ログで決まる。台数と単価は E8 の負荷試験で置き換える（[capacity.md](capacity.md) の 1 節）。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 同時編集の反映 | 入力から、同じページを開いた他の利用者の画面まで p99 500ms 以内（同一リージョン） | |
| NFR-002 | ページの表示 | 1,000 ブロックのページ表示 p75 1.5 秒以内（キャッシュなし）、300ms 以内（ローカルにあるとき） | |
| NFR-003 | データベースの問い合わせ | 1 万行のデータベースのビューの表示 p95 1 秒以内 | |
| NFR-004 | 耐久性 | 受け付けた変更（サーバーが確定したもの）は失わない | |
| NFR-005 | オフライン | オフラインで行った編集は、再接続時にすべて統合される | |
| NFR-006 | 検索への反映 | 編集から 30 秒以内 | |
| NFR-007 | 可用性 | 月間 99.9% | |
| NFR-008 | 復旧（AZ の障害） | RPO 0、RTO 5 分以内 | |
| NFR-009 | 復旧（リージョン障害） | RPO 15 分以内、RTO 4 時間以内。検索は含めない（[search.md](search.md) の 9.4 節） | |
| NFR-010 | 権限の分離 | 権限のないページの中身が見えるイベントは 0 件 | |

## 4. 技術スタック

| 層 | 選定 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 言語 | TypeScript（クライアント・API・Worker） | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 題材をまたいで、エージェントと人が同じツールで検証できる。型をクライアントとサーバーで共有する（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| クライアント | React、ブロックの層は自前、テキストの編集はブロックごとの ProseMirror。ローカル保存は SQLite（WASM、`opfs-sahpool`） | [ADR-0007](../decisions/0007-block-editor-with-per-block-prosemirror.md)、[ADR-0008](../decisions/0008-sqlite-wasm-opfs-local-store.md) | — |
| デスクトップ | Electron で Web のクライアントをラップする | [ADR-0009](../decisions/0009-electron-desktop-shell.md) | — |
| 共同編集 | テキストはブロックごとの CRDT（Fugue＋Peritext、自前の実装）。構造とプロパティはサーバーの順序 | [ADR-0010](../decisions/0010-text-crdt-with-server-ordered-structure.md) | 手本が少なく、エージェントは間違えやすい。収束の性質をテストで確認する（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 検索 | Amazon OpenSearch Service（S1 から） | [ADR-0023](../decisions/0023-search-engine-and-permission-filtering.md) | — |
| DB | Aurora PostgreSQL 18。論理シャード 480（PostgreSQL のスキーマ）とアプリ内のルーター | [ADR-0027](../decisions/0027-shard-router.md) | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 配信 | WebSocket の Gateway と、配信のバス（Slack の設計に倣う） | | — |
| 実行基盤・IaC・可観測性 | AWS、Terraform、OpenTelemetry | 他の題材と同じ | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |

## 5. 主な決定

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 基盤は他の題材の決定を引き継ぐ |
| [0002](../decisions/0002-everything-is-a-block.md) | すべてをブロックとして持つ |
| [0003](../decisions/0003-workspace-sharding.md) | ワークスペースで RLS と論理シャードを決める |
| [0004](../decisions/0004-inherited-page-permissions.md) | 権限はページのツリーを継承し、1 つの判定関数で決める |
| [0005](../decisions/0005-transactions-as-unit-of-change.md) | 変更は操作をまとめたトランザクションで送り、サーバーで順序を確定する |
| [0006](../decisions/0006-rich-text-as-normalized-spans.md) | リッチテキストを、正規化したスパンの配列で持つ |
| [0007](../decisions/0007-block-editor-with-per-block-prosemirror.md) | ブロックの層は自前で作り、ブロック内のテキストの編集に ProseMirror を使う |
| [0008](../decisions/0008-sqlite-wasm-opfs-local-store.md) | ローカル保存に SQLite（WASM）と OPFS を使い、書くタブを 1 つに限る |
| [0009](../decisions/0009-electron-desktop-shell.md) | デスクトップアプリを Electron でラップする |
| [0010](../decisions/0010-text-crdt-with-server-ordered-structure.md) | テキストはブロックごとの CRDT（Fugue＋Peritext）で統合し、構造とプロパティはサーバーの順序で決める |
| [0011](../decisions/0011-structural-and-property-conflict-rules.md) | 構造とプロパティの衝突は、サーバーの順序と決まった規則で解き、負けた変更を記録して本人に表示する |
| [0012](../decisions/0012-child-order-by-sibling-anchors.md) | 子の並びは前後の兄弟をアンカーにした操作で表し、分数インデックスは使わない |
| [0013](../decisions/0013-offline-availability-policy.md) | オフラインで使うページを理由ごとに記録して決め、Web とデスクトップで SQLite に保存する |
| [0014](../decisions/0014-database-query-index.md) | データベースの問い合わせは、シャード内の型付きの索引の表で行う |
| [0015](../decisions/0015-formula-evaluation-model.md) | 数式は共通の評価器で解釈し、サーバーの値を正として実体化する |
| [0016](../decisions/0016-relation-edges-as-single-source.md) | リレーションは 1 本の辺を正本にして、両側の値を導く |
| [0017](../decisions/0017-rollups-over-readable-rows-only.md) | ロールアップとリレーションをたどる数式は、見る人が読める行だけで計算する |
| [0018](../decisions/0018-permission-levels-and-inheritance.md) | 権限の水準を本家に合わせ、ACL は設定したページで継承を置き換える |
| [0019](../decisions/0019-workspace-acl-version-cache.md) | 実効権限は、ワークスペースの権限のバージョン（acl_version）をキーにキャッシュし、権限変更と同じトランザクションでバージョンを上げる |
| [0020](../decisions/0020-published-pages-isolation.md) | 公開ページは別の登録可能ドメインで、専用の描画サービスから配り、既定で検索エンジンに載せない |
| [0021](../decisions/0021-accounts-members-guests-and-teamspaces.md) | アカウントとメンバーを分け、ゲスト・連携もメンバーの行にし、チームスペースを最上位の暗黙の ACL にする |
| [0022](../decisions/0022-trash-history-and-deletion-retention.md) | ゴミ箱は 30 日、完全に削除した後も 30 日戻せ、ページの履歴はプランの日数で消す。バックアップの期限を削除の最終的な期限にする |
| [0023](../decisions/0023-search-engine-and-permission-filtering.md) | 検索は S1 から OpenSearch でページ単位に索引し、権限キーと読み直しの二重で権限を適用する |
| [0024](../decisions/0024-integration-access-model.md) | 公開 API は本家の仕様と日付のバージョンに寄せ、連携は明示的に共有されたページだけを読む |
| [0025](../decisions/0025-webhook-delivery.md) | Webhook は中身を含まない署名付きのイベントを配送時点の権限で、隔離した egress から送る |
| [0026](../decisions/0026-remote-mcp-server.md) | AI エージェント向けに、利用者の委任で動くリモートの MCP サーバーを提供する |
| [0027](../decisions/0027-shard-router.md) | 論理シャードを PostgreSQL のスキーマで持ち、アプリ内のルーターで物理クラスタへ振り分ける |
| [0028](../decisions/0028-zero-downtime-resharding.md) | 物理クラスタの分割は、論理レプリケーションとシャドー読み取りで、無停止で行う |
| [0029](../decisions/0029-disaster-recovery.md) | 災害復旧は、物理クラスタごとの Aurora Global Database と大阪のパイロットライトで行う |
| [0030](../decisions/0030-cdc-data-lake.md) | S2 で、変更データの取り込み（CDC）によるデータレイクを S3 に作る（proposed） |
| [0031](../decisions/0031-migration-rollout-by-shard-groups.md) | スキーマ変更は、論理シャードのグループの順に expand / contract で適用する |
| [0032](../decisions/0032-desktop-uses-wasm-sqlite-in-s1.md) | S1 のデスクトップも Web と同じ WASM の SQLite（OPFS）を使い、ネイティブの SQLite は S2 の候補にする（ADR-0013 の一部を置き換える） |
| [0033](../decisions/0033-transfer-private-pages-of-deactivated-members.md) | 無効化したメンバーのプライベートのページを、所有者が監査付きで別のメンバーへ移せるようにする（E10） |
| [0034](../decisions/0034-plans-and-entitlements.md) | プランごとの上限と機能を、`global` の権利とワークスペースごとの上書きで持つ。Slack の ADR-0032 と同じ形 |

リポジトリ共通の決定（開発プロセス、ブランチモデル、本家の名前・接頭辞・ドメインを使わない規則の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

## 6. リスクと未解決事項

- **権限の漏洩**：判定関数を通らない経路（検索、メンション、同期ブロック、履歴、ロールアップ、API、MCP、公開サイト、通知、Webhook、在席、エクスポート、ローカル保存）から、読めないページの中身が出る。経路ごとの漏洩の行列と `acl_version` で守る（[permissions-and-sharing.md](permissions-and-sharing.md) の 4.7 節、[quality.md](../quality.md) の 2.2.2 節）。
- **同時編集とオフラインの収束**：自前の CRDT（Fugue＋Peritext）と text slice の正しさ。プロパティベーステストで収束を示せないときは、Loro に切り替える（[ADR-0010](../decisions/0010-text-crdt-with-server-ordered-structure.md)）。構造とプロパティの競合では、到着順で古い値が新しい値を上書きしうる（[ADR-0011](../decisions/0011-structural-and-property-conflict-rules.md)）。
- **巨大なページ・データベース**：10 万ブロックのページ、25 万行のデータソースでの表示と問い合わせ。ブロックごとの ProseMirror の生成の費用は E3 の前の PoC で確認する（[editor.md](editor.md) の 4 節、[databases.md](databases.md) の 12 節、[capacity.md](capacity.md)）。
- **権限の継承の計算**：深いツリーと多数の共有設定で判定が重くなる。`acl_version` をワークスペースに 1 つにする方式は、権限変更が多い大きなワークスペースでヒット率が落ち、S2 で競合しうる（[ADR-0019](../decisions/0019-workspace-acl-version-cache.md)）。
- **端末のローカル保存**：Safari の追い出しは OPFS にも及ぶ。プライベートブラウズでは、Chrome は開けるがセッションの終わりに消え、Firefox と Safari は開けない（2026-09-27 に文書で確認。[editor.md](editor.md) の 10 節）。実際の挙動と複数タブの調整は、E4 の前の PoC で確認する（[ADR-0008](../decisions/0008-sqlite-wasm-opfs-local-store.md)）。
- **物理の分割と 480 の論理シャード**：再シャーディングは手順が長く、Aurora の writer のフェイルオーバーで論理レプリケーションのスロットが失われる（2026-09-27 に確認）。`FOR TABLES IN SCHEMA` を `rds_superuser` で使えるかは未検証。巨大なワークスペース 1 つは 1 つの論理シャードに収まる前提（[ADR-0028](../decisions/0028-zero-downtime-resharding.md)、[capacity.md](capacity.md) の 4 節）。
- **公開サイトの濫用**：フィッシング・マルウェアの配布。ドメインの分離と通報・自動検査で抑えるが、誤検知の許容度は運用で決める（[security.md](security.md) の 8 節）。
- **法務**：削除までの最長 95 日と監査ログのアーカイブの期間、アカウントの削除でのプライベートのページの扱い、公開サイトの取り下げの手続き、漏洩の報告、管理者の内容の検索は、法務の確認待ち（[intent.md](../intent.md) の「法務の確認待ち」L1〜L5）。結論が出るまで、該当する Story（E8 の `data-deletion-worker`・`workspace-and-account-deletion`・`abuse-reporting-and-takedown`・`security-incident-runbook`、E10 の `admin-content-search`）の spec を承認しない。

### 残る未解決事項

持ち越し（計測・PoC・運用で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| ブロックごとの ProseMirror と仮想化の閾値が NFR-002 に収まるか | E3 の前の `editor-poc`（ADR-0007） |
| OPFS のプライベートブラウズと追い出しの実際の挙動（対応状況・容量・方針は 2026-09-27 に文書で確認。ADR-0008・0013 の注記） | E4 の前の `opfs-poc`（ADR-0008・0013） |
| 負荷モデルと台数、1 物理クラスタの上限、`pg_stat_statements.max`、`fillfactor`、検索のデータノード、`routing_partition_size` | E8 の負荷試験（k6）。[capacity.md](capacity.md) と [infrastructure.md](infrastructure.md) を置き換える |
| OpenSearch の単価（コストの概算の 4,500 USD は据え置く） | E8 の `load-test-k6` で確認する（[infrastructure.md](infrastructure.md) の 13 節） |
| 確定済みのトランザクションをクライアントが保持し、リージョンの切り替え後に再送するか | E8 の DR 訓練（[collaboration.md](collaboration.md) の 14 節） |
| 公開サイトの自動検査の誤検知の許容度 | E8 の `abuse-reporting-and-takedown` の運用 |
| `acl_version` の S2 での競合 | E9 の前の計測（ADR-0019） |
| 再シャーディングの未検証の点（`FOR TABLES IN SCHEMA` と `rds_superuser`、使うバージョンでの `aurora_volume_logical_start_lsn()`）。フェイルオーバーでのスロットとクローンからの初期コピーは 2026-09-27 に解消（ADR-0028 の注記） | E9 の `reshard-drill-staging`（ADR-0028） |
| データレイクの形式（Hudi・Iceberg・zero-ETL） | S2 の前の比較（ADR-0030 は proposed のまま） |
| 本家の振る舞いで未検証のもの（購読の既定、ゴミ箱へ入れる水準、子で変えた後の親の変更など。2026-09-27 に公式文書で確認できなかったもの） | 各 Epic の Story で本家を観察して揃える |

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

各文書の冒頭にある ADR を「ADR」の列に示す（他の題材の ADR は除く）。

| ファイル | 範囲 | ADR |
| --- | --- | --- |
| [block-model.md](block-model.md) | ブロックのデータモデル、ページのツリー、同期ブロック、履歴 | 0002、0003、0004、0005、0006 |
| [editor.md](editor.md) | エディタ、リッチテキスト、ブロックの種類、クライアントの構成 | 0002、0004、0005、0006、0007、0008、0009、0032 |
| [collaboration.md](collaboration.md) | 同時編集の方式、変更の配信、在席、オフラインと統合 | 0002、0003、0004、0005、0010、0011、0012、0013、0032 |
| [databases.md](databases.md) | データベース、プロパティ、ビュー、フィルタ、リレーション、ロールアップ、数式、問い合わせ | 0014、0015、0016、0017 |
| [permissions-and-sharing.md](permissions-and-sharing.md) | ワークスペース、チームスペース、ページの権限と継承、ゲスト、公開、アカウント | 0003、0004、0018、0019、0020、0021、0022、0024、0033 |
| [search.md](search.md) | 全文検索、権限の適用 | 0023 |
| [comments-and-notifications.md](comments-and-notifications.md) | コメント、メンション、通知 | — |
| [api-and-integrations.md](api-and-integrations.md) | 公開 API、Webhook、インポートとエクスポート、リモートの MCP サーバー | 0024、0025、0026 |
| [security.md](security.md) | 脅威モデル、暗号化、監査ログ、データのライフサイクル | 0001、0003、0004、0018、0019、0020、0021、0022、0023、0024、0025、0033 |
| [data-model.md](data-model.md) | データモデルの正（規約、ER 図、全テーブルの定義。領域ごとの定義は [data-model/](data-model/)） | 0002、0003、0004、0005、0018、0019、0021、0027 |
| [infrastructure.md](infrastructure.md) | AWS の構成、シャード、冗長化、災害復旧 | 0001、0003、0027、0028、0029、0030、0035 |
| [observability.md](observability.md) | ログ、メトリクス、トレース、SLO | 0001 |
| [capacity.md](capacity.md) | 負荷モデル、部品ごとの必要量、パラメーター | — |
| [delivery.md](delivery.md) | CI/CD、リリース、フィーチャーフラグ | 0001、0031 |
| [design-log.md](design-log.md) | 設計工程ごとの決定の記録（経緯） | — |
