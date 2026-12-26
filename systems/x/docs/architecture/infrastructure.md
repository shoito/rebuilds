# Infrastructure: X

AWS のアカウントとネットワーク、入口とホスト名、サービスの分け方と配置、Valkey のクラスタの分け方、Kinesis の流れとコンシューマー、バックアップと DR（大阪、`tid` の生成器の範囲、キャッシュの作り直し）、段階を上げる基準、S2・S3 の構成、Terraform、コストを決める。他の題材（Linear・Slack の infrastructure.md）の形を土台にし、この題材に固有の事情（キャッシュ・イベントログ・fan-out）だけを変える（[ADR-0001](../decisions/0001-platform-and-stack.md)）。

| ADR | 決定 |
| --- | --- |
| [0054](../decisions/0054-accounts-network-and-services.md) | アカウントとネットワークは他の題材の設計を引き継ぐ。入口は CloudFront → ALB（画面と API を分ける）。サービスは、入口（App API、Public API、Gateway、Ingest）、書き込み（Post、Graph、Engagement、Accounts、DM、T&S）、読み出し（Timeline、Ranking、Search）、イベントのコンシューマー、SQS の Worker に分け、ECS Fargate（ARM64）に置く。外部の宛先への送信は egress の専用経路にし、Lambda の `worker-egress` が行う |
| [0055](../decisions/0055-kinesis-consumers-and-valkey-clusters.md) | Kinesis のコンシューマーは自前の TypeScript の読み手（`packages/stream-consumer`）にし、遅れに厳しいコンシューマーは拡張ファンアウト（`SubscribeToShard`）、他は共有の読み出しを使う。シャードの担当と読み終わりの位置は Aurora に持つ（Valkey に結果を書くコンシューマーは ADR-0005 のとおり Valkey）。Valkey は用途で 4 つのクラスタ（`vk-timeline`・`vk-cache`・`vk-counters`・`vk-edge`）に分ける |
| [0056](../decisions/0056-disaster-recovery-osaka.md) | 大阪にウォームスタンバイを持ち、切り替えは人が判断してワークフローで行う。大阪は生成器の番号 512〜1023 だけを使う。送った outbox の行を 1 時間残し、切り替え後に大阪の Relay が直近 15 分を再送する。Valkey のキャッシュは空から作り直し、作り直しの範囲を狭めて殺到を抑える。プルの作者の最近の投稿は、入口を開く前に先に作る |

ログ・メトリクス・SLI は [observability.md](observability.md)、負荷と台数の根拠は [capacity.md](capacity.md)、CI とリリースは [delivery.md](delivery.md)、鍵と監査は [security.md](security.md) にある。数値のうち「初期見積もり」と書いたものは、E14 の負荷試験前の暫定値である。AWS の仕様で確認していないものは「未検証」と書く。

## 1. AWS アカウント

ADR-0054。Linear・Auth0 の題材と同じ形にする。

| アカウント | OU | 中身 |
| --- | --- | --- |
| management | Root | Organizations、SCP、IAM Identity Center、請求 |
| security | Security | GuardDuty・Security Hub・Inspector の委任管理者、調査用ロール |
| log-archive | Security | 組織の CloudTrail、Config、VPC フローログ、監査ログの複製、エッジのアクセスログ（[security.md](security.md) の 6・9 節）。Object Lock。東京 → 大阪へ複製 |
| shared | Infrastructure | ECR（東京・大阪に複製）、Route 53（`<brand>.<domain>`、`<brand>.<short-tld>`、`<brand>media.<domain>`）、Managed Grafana、Terraform の状態、アプリの署名鍵（[delivery.md](delivery.md) の 5 節） |
| edge | Infrastructure | CloudFront、WAF、ACM（us-east-1）、CloudFront のログ |
| data | Workloads/Prod | データレイク（S3、Glue、Athena）、学習と評価のジョブ（[ranking-and-recommendation.md](ranking-and-recommendation.md)）。本番のサービスアカウントと分け、学習の権限から本番の DB に届かないようにする |
| dev、staging | Workloads/NonProd | 開発・検証。staging は本番と同じ構成を最小の台数で持ち、負荷試験時だけ広げる |
| prod | Workloads/Prod | 本番（東京と大阪） |

- **SCP**（Workloads）：東京・大阪以外のリージョンを禁止する（us-east-1 のグローバルなサービスを除く）。CloudTrail・Config・GuardDuty の停止、KMS の鍵削除の予約・無効化を break-glass 以外に禁止する。
- data のアカウントは、prod から Firehose で S3 へ書かれた行だけを読む。本人だけの表は流さない（[security.md](security.md) の 3.4 節）。

## 2. ネットワーク

### 2.1 prod の VPC（東京・大阪で同じ形）

| サブネット | 置くもの | インターネットへの経路 |
| --- | --- | --- |
| public | ALB（`alb-app`、`alb-api`）、NAT | Internet Gateway |
| private | 入口・書き込み・読み出しのサービス、コンシューマー、Worker | NAT 経由。Network Firewall で宛先を許可リストに限る（APNs、FCM、SMS・メールの事業者、ハッシュ照合の提供者、Apple・Google の OIDC） |
| egress | `worker-egress`（Lambda。リンクのカードの取り出し、後の Webhook の送信。2.4 節） | 専用の NAT。本体の VPC エンドポイントと DB への経路を持たない |
| isolated | Aurora、ElastiCache（Valkey）、OpenSearch | なし |

- 入口は CloudFront → ALB だけ。ALB のセキュリティグループは CloudFront のマネージドプレフィックスリストだけを許し、CloudFront が付けるシークレットのヘッダーをリスナーの規則で確認する。
- VPC エンドポイント：S3、ECR、SQS、Kinesis、Firehose、KMS、Secrets Manager、CloudWatch Logs、STS、X-Ray、AppConfig、Lambda。

### 2.2 ホスト名と CloudFront

| ホスト名 | ビヘイビア | オリジン |
| --- | --- | --- |
| `<brand>.<domain>` | 既定：Web のシェル（ハッシュ付きの資産、`index.html`、Service Worker） | S3（静的） |
| 同 | `/<handle>/posts/<id>`、`/<handle>`（ボットと初回の HTML。[clients.md](clients.md) の 9 節）、`/api/*`、`/api/auth/*`、`/i/oauth/*` | `alb-app` → `app-api`（`/api/auth/*` は `auth`） |
| 同 | `/i/views`、`/i/rum` | `alb-app` → `ingest` |
| 同 | `/ws` | `alb-app` → `gateway`（WebSocket） |
| 同 | `/.well-known/apple-app-site-association`、`/.well-known/assetlinks.json` | S3（静的） |
| `api.<brand>.<domain>` | `/v1/*` | `alb-api` → `public-api` |
| `<brand>media.<domain>` | メディアの配信 | S3（メディア、OAC）。鍵アカウントは署名付きの URL（[media.md](media.md)） |
| `<brand>.<short-tld>` | 短縮 URL | `alb-app` → `app-api`（[posts-and-ids.md](posts-and-ids.md)） |
| `updates.<brand>.<domain>` | アプリの OTA の更新（[delivery.md](delivery.md) の 5 節） | S3（署名したバンドル）、`alb-api` → `public-api`（案内） |

- WebSocket も CloudFront を通す（Linear の ADR-0049 の考え方を引き継ぐ）。Gateway は 20 秒ごとに ping を送る（CloudFront の 10 分の無通信の切断に当たらない）。

### 2.3 外向きの送信

| 送信 | 経路 |
| --- | --- |
| APNs、FCM、SMS・メールの事業者、ハッシュ照合の提供者 | private → NAT → Network Firewall（許可リスト） |
| リンクのカードの取り出し（投稿の URL の先の OGP） | private の `link-card-worker` → egress の `worker-egress`（2.4 節）。SSRF の踏み台にしない（内部の宛先・メタデータの IP を拒否する） |
| 後の Webhook（[api-and-rate-limits.md](api-and-rate-limits.md) の 7 節） | private の Worker → egress の `worker-egress`（2.4 節） |

### 2.4 外へ送る部品（`worker-egress`）

利用者や開発者が指定した宛先との通信だけを、`worker-egress` に任せる。通信だけを行う小さな Lambda である。SQS、DB、S3、KMS を使う処理は、private のサブネットの Worker が行い、`worker-egress` を同期で呼び出す。分ける理由と、同期で呼び出す理由は、[Datadog の題材](../../../datadog/docs/architecture/notifications-and-integrations.md)の 8 節と同じである。

| 関数 | 呼び出す側 | 通信の全体 | 関数の実行時間 | 呼び出す側の待ち | 返すもの | 同時実行の予約 |
| --- | --- | --- | --- | --- | --- | --- |
| リンクのカード | `link-card-worker` | 10 秒（ページ 5 秒、画像 5 秒） | 12 秒 | 15 秒 | 題名、説明、サイト名、画像（WebP、長い辺 1,200 まで、1 MB まで）、失敗の種類 | 100 |
| Webhook（MVP の後） | Webhook の Worker | 作る時に決める | 同左 | 同左 | 状態コード、かかった時間、失敗の種類 | 作る時に決める |

- 関数は用途ごとに分ける。1 つにまとめると、カードの取り出しが増えた時に、Webhook を送れなくなる。
- `worker-egress` は鍵を持たない。権限はログの書き込みだけにする。呼び出しは Lambda の VPC エンドポイントを通し、AWS SDK の自動の再試行は切る。
- 宛先の検査、読む量の上限、HTML の解析と画像の作り直しを関数の中で行うことは、[Slack の題材の ADR-0016](../../../slack/docs/decisions/0016-isolated-link-unfurling.md) と同じにする。違うのは、置き場所（VPC の外ではなく、egress のサブネット）と、返す画像の大きさである。
- egress のサブネットのネットワーク ACL で、VPC のアドレス範囲への通信を拒否する。内部のサービスのセキュリティグループも、`worker-egress` からの接続を許可しない。ネットワークインターフェースを作る権限は、条件キー `lambda:SourceFunctionArn` を使い、関数のコードからは使えないようにする。
- `worker-egress` は、宛先との接続を閉じてから応答を返す。ログには、投稿の ID、結果の種類、かかった時間だけを書く。URL と、取り出した中身は書かない。メトリクスは呼び出す側が出す。
- 1 つのタスクが同時に呼び出す数は、予約の 9 割を最大のタスク数で割った数までにする。全体で予約を超えないので、ふだんは拒否されない。
- リクエストと応答は、どちらも 6 MB まで渡せる（[Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)、2026-12-26 に確認）。
- 時間と予約の数は仮の値で、E3 の `link-cards` と E14 の負荷試験で決める。

## 3. サービスと配置

ADR-0054。`worker-egress`（Lambda）を除いて、すべて ECS Fargate（ARM64）。サービスごとにタスク定義と IAM ロールを分ける。サービスの間は Service Connect（HTTP/2、TLS）。

### 3.1 サービス

| 区分 | サービス | 役割 | スケールの指標 |
| --- | --- | --- | --- |
| 入口 | `app-api` | 画面向けの BFF。セッションの確認、内部のサービスの束ね、公開の URL の HTML | CPU 50%、リクエスト数 |
| 入口 | `public-api` | 公開 API、OAuth、レート制限、使用量の計測 | CPU 50%、リクエスト数 |
| 入口 | `gateway` | WebSocket（DM、通知の数、`hidden` の通知） | タスクあたりの接続数（目標 1 万） |
| 入口 | `ingest` | 閲覧のイベント・RUM を束ねて Kinesis・Firehose へ | リクエスト数 |
| 入口 | `auth` | Better Auth（[accounts-and-auth.md](accounts-and-auth.md)） | CPU 50% |
| 書き込み | `post`、`graph`、`engagement`、`dm`、`accounts`、`ts` | 正本の書き込みと outbox | CPU 50% |
| 読み出し | `timeline` | フォロー中の読み出し、キャッシュとプルの合わせ、作り直し | CPU 50%、作り直しの同時実行数 |
| 読み出し | `ranking` | おすすめのパイプライン | CPU 60%（推論は S2） |
| 読み出し | `search-api` | 検索とトレンドの読み出し | CPU 50% |
| 読み出し | `media` | アップロードの受け付け、配信の URL | リクエスト数 |
| 送信 | `relay` | outbox → Kinesis | outbox の最古の行の年齢 |
| コンシューマー | `fanout-router`、`timeline-maint`、`counter-aggregator`、`search-indexer`、`trends`、`notification-builder`、`ts-stream`、`audit-sink` | Kinesis のコンシューマー（6 節） | シャード数と遅れ（`MillisBehindLatest`） |
| Worker | `fanout-worker`、`push-sender`、`mailer`、`sms-sender`、`media-worker`、`link-card-worker`、`reconciler`、`scheduler`、`retention-jobs` | SQS の仕事 | キューの最古のメッセージの年齢 |
| 外向き | `worker-egress`（Lambda） | 利用者や開発者が指定した宛先との通信（2.4 節） | 関数ごとの同時実行の予約 |
| 社内 | `ts-console` | T&S の作業画面（社内の入口。Identity Center の後ろ） | 固定 |

- 書き込みのサービスだけが Aurora の writer に書く。読み出しのサービスは reader と Valkey を読む。
- Relay は outbox の区画（`hash(partition_key) mod 64`）を期限付きの担当で分け合う（Linear の Relay と同じ考え方）。

### 3.2 WAF

- 共通のルール、IP の評判、Bot Control（登録・ログイン・投稿の入口に Targeted、閲覧に Common）。
- IP ごとのレート：`/api/auth/*` は 5 分 300、`/i/views` は 5 分 3,000、全体は 5 分 3 万。細かな上限はアプリの層のトークンバケット（[api-and-rate-limits.md](api-and-rate-limits.md)）。値は E11・E14 で調整する。

### 3.3 AZ の障害への備え

- 各サービスは、残る 2 AZ で最大負荷をさばける台数を常に持つ。平常時の使用率を 2/3 以下に保つ（[capacity.md](capacity.md) の 7 節）。
- Gateway の 1 AZ の喪失で、その AZ の接続が残る AZ へ再接続する。再接続は 0〜30 秒の乱数の待ちで散らす。

## 4. データの置き場所（S1）

| 置き場所 | 中身 | 冗長 |
| --- | --- | --- |
| Aurora PostgreSQL 18 | 正本（利用者、投稿、関係、エンゲージメント、通知、DM、措置、outbox、`auth` スキーマ、監査、`stream_leases`） | 3 AZ、Global Database で大阪へ |
| ElastiCache（Valkey） | キャッシュと短い状態（5 節） | クラスタモード、レプリカ。失ってよい |
| OpenSearch | 検索用索引（[search-and-trends.md](search-and-trends.md)） | 3 AZ、スナップショットを大阪へ |
| Kinesis Data Streams | イベントログ（6 節）。保持 7 日 | 東京だけ（大阪は空の流れ） |
| SQS | 仕事の待ち行列 | 東京だけ（大阪は空） |
| S3 | メディア、Web の資産、データレイク、監査ログの複製、スナップショット、OTA のバンドル | メディア・資産・OTA・スナップショットは大阪へ複製 |

## 5. Valkey の構成

ADR-0055。用途ごとにクラスタを分ける。理由：キャッシュの喪失の影響と、負荷の形が違う。タイムラインの書き込みの殺到が、セッションとレート制限を巻き込まないようにする。

| クラスタ | 中身 | 形（S1、初期見積もり） | 失ったとき |
| --- | --- | --- | --- |
| `vk-timeline` | ホームのキャッシュ（`tl:`。形は [ADR-0014](../decisions/0014-home-timeline-replica-format.md) の詰めた列）、作者の最近の投稿（`ar:`）、プルの候補（`pl:`）とプルの作者の一覧（`fanout:pull_any`） | クラスタモード、6 シャード × （プライマリ 1 ＋ レプリカ 1）、`cache.r7g.2xlarge` | 作り直し（7.5 節）。読み出しは作り直しで返す。直近 5 分のイベントをもう一度処理する（7.2 節） |
| `vk-cache` | 投稿状態のキャッシュ（`ps:`・`as:`・`pb:`）、リンクのカード（`lc:`・`lu:`）、閲覧者の集合（`vb:`・`vm:`・`vp:`・`vw:`・`vv:`）、ランキングの特徴と候補のキャッシュ、理由の記録の 1 時間のキャッシュ | 3 シャード × 2、`cache.r7g.xlarge` | Aurora から引き直す。reader の負荷が上がる |
| `vk-counters` | いいね・リポストなどの数のキャッシュ（`pc:`・`uc:`）と、部分ごとの最後の連番（[ADR-0023](../decisions/0023-counter-aggregation-and-reconciliation.md)） | 3 シャード × 2、`cache.r7g.large` | `post_counters` と流れの読み直しで戻す（[engagement-and-counters.md](engagement-and-counters.md)） |
| `vk-edge` | セッションとトークンのキャッシュ、レート制限のバケット、月間使用量、Gateway の pub/sub | 3 シャード × 2、`cache.r7g.large` | セッションは `auth` に再照会する。レート制限は近似（[api-and-rate-limits.md](api-and-rate-limits.md) の 5.5 節） |

- バージョンは Valkey 8 系（ElastiCache の対応のバージョンは E1 の着手時に確認する。**未検証**）。
- `vk-timeline` の記憶の量は、キャッシュの形（ソート済みセットか、詰めた列か）で 3 倍ほど変わる。形は [timeline-fanout.md](timeline-fanout.md) と E5 の前の `fanout-poc` で決まる。上の形は、ソート済みセットの場合でも入る大きさにした（[capacity.md](capacity.md) の 5.2 節）。
- 各ノードの記憶の量の値は AWS の仕様で確認していない（**未検証**。E1 で確認する）。
- `maxmemory-policy`：`vk-timeline` と `vk-cache` は `volatile-lru`（キャッシュには必ず TTL を付ける）、`vk-counters` と `vk-edge` は `noeviction`（あふれたら書き込みを失敗させ、アラートにする）。

## 6. Kinesis の流れとコンシューマー

ADR-0055。

### 6.1 流れ

| 流れ | 鍵 | 中身（ADR-0005） | モード |
| --- | --- | --- | --- |
| `posts` | 作者の ID | 作成、削除、措置の反映 | オンデマンド |
| `graph` | フォローする側の ID | フォロー、解除、申請、承認、ブロック、ミュート | オンデマンド |
| `engagement` | `"{post_id}:{user_id mod 8}"`（[ADR-0023](../decisions/0023-counter-aggregation-and-reconciliation.md)） | いいね、取り消し、リポスト、ブックマーク、返信・引用の数 | オンデマンド |
| `moderation` | 対象の ID | 措置、取り消し、異議の結果 | オンデマンド |
| `accounts` | 利用者の ID | 登録、鍵の切り替え、状態変更、セッションの取り消し | オンデマンド |
| `views` | 閲覧者のセッションで分けた鍵（[ADR-0024](../decisions/0024-view-counts-ingest-and-approximation.md) が ADR-0005 の鍵を置き換えた） | 閲覧のバッチ（Ingest から） | オンデマンド |
| `dm` | 会話の ID | DM のイベント（ID だけ。[ADR-0035](../decisions/0035-dm-conversation-model-and-storage.md)） | オンデマンド |
| `audit` | 対象の ID | 監査イベント（[security.md](security.md) の 6.1 節） | オンデマンド |

- `audit` は監査ログの複製を outbox から確かに流すための流れで、コンシューマーは `audit-sink`（Firehose → log-archive）だけ。`dm` は direct-messages の領域が追加した流れ。どちらも統合工程で [ADR-0005](../decisions/0005-event-log-and-outbox.md) の表に追加した。
- 確定した変更でない分析の記録（`ranking-served`、`api-usage`、`visibility-audit`、`rum`）は、Kinesis Data Streams を通さず Firehose へ直接書く（ADR-0005）。

### 6.2 事実（2026-10-04 に確認）

[Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html) による。

- オンデマンドの流れは、作った時に書き込み 4 MB/秒・読み出し 8 MB/秒で、東京のような「その他のリージョン」では書き込み 200 MB/秒・読み出し 400 MB/秒まで自動で広がる。それを超えるには申請が必要である（10 GB/秒まで）。
- 共有の読み出しは、1 シャードあたり 1 秒 5 回の `GetRecords`、合計 2 MB/秒を、すべてのコンシューマーで分け合う。
- 拡張ファンアウト（登録したコンシューマー）は、オンデマンドの Standard とプロビジョンドで、1 つの流れに 20 まで（On-demand Advantage では 50）。`SubscribeToShard` は、登録したコンシューマー・シャードごとに 1 秒 1 回。
- `PutRecords` は 1 回 500 件・10 MiB まで。1 シャードは 1 秒 1,000 件・1 MB の書き込み。
- オンデマンドの流れの数は、既定で 50 まで。

### 6.3 コンシューマーの読み方

| 流れ | 拡張ファンアウト（遅れに厳しい） | 共有の読み出し |
| --- | --- | --- |
| `posts` | `fanout-router`、`notification-builder`、`counter-aggregator`、`search-indexer`、`timeline-maint`、`ts-stream` | `trends`、Firehose（データレイク） |
| `graph` | `timeline-maint`、`counter-aggregator`、`notification-builder`、`ts-stream` | `ranking` の特徴の集計、Firehose |
| `engagement` | `counter-aggregator`、`notification-builder` | `trends`、`ranking` の特徴、`ts-stream`、Firehose |
| `moderation` | `timeline-maint`、`search-indexer`、`notification-builder` | Firehose |
| `accounts` | `timeline-maint`、`search-indexer` | Firehose |
| `views` | `counter-aggregator`（閲覧数） | Firehose |
| `dm` | `notification-builder` | `ts-stream`（カウントだけ）。Firehose にコピーしない |
| `audit` | — | `audit-sink` |

- 共有の読み出しを 8 つのコンシューマーで分けると、1 つのコンシューマーは 1 シャードを 1 秒に約 0.6 回しか読めず、遅れが秒の単位になる。NFR-002（p95 5 秒）・NFR-008（p95 5 秒）・NFR-009（60 秒）に関わるコンシューマーは拡張ファンアウトにする。
- 1 つの流れの拡張ファンアウトは最大 6 で、上限 20 の中に収まる。
- 作者の最近の投稿（`ar:`）は、別のコンシューマーにせず `fanout-router` が書く。`ar:` に入れてからプッシュのジョブを作る順を守るため（[timeline-fanout.md](timeline-fanout.md) の 5.1 節）。

### 6.4 自前の読み手

- `packages/stream-consumer`（TypeScript）。KCL は Java の実装で、Node.js からは別のプロセス（MultiLangDaemon）を通すことになるため使わない。
- **担当**：`stream_leases(stream, consumer, shard_id, owner, expires_at, parent_shard_ids)` を Aurora に持つ。期限は 20 秒、5 秒ごとに延ばす。タスクは空いた担当を `FOR UPDATE SKIP LOCKED` で取る。
- **`shard_id` は、リージョンをヘッダーに付ける**（`ap-northeast-1/shardId-000000000000`）。担当と位置の表は Aurora と一緒に大阪へ複製されるが、流れは複製されない。シャードの ID はリージョンが違っても同じになりうるので、リージョンがないと、東京の位置が大阪の流れの位置として使われ、イベントを読み飛ばす。数のキャッシュの `s0`〜`s7`（[engagement-and-counters.md](engagement-and-counters.md) の 4.2 節）も同じ形にする。
- **読み終わりの位置**：
  - DB に結果を書くコンシューマー：結果と位置（`stream_checkpoints`）を同じトランザクションで書く。
  - Valkey に結果を書くコンシューマー（`counter-aggregator`）：投稿ごとのキャッシュに部分ごとの最後の連番を持って冪等に追加し、追加し終えた後に `stream_checkpoints` に位置を書く（[ADR-0023](../decisions/0023-counter-aggregation-and-reconciliation.md)）。閲覧数だけは位置を先に書く（[ADR-0024](../decisions/0024-view-counts-ingest-and-approximation.md)）。
  - SQS に仕事を作るコンシューマー（`fanout-router`）と、外に送るコンシューマー：仕事を作った後に位置を書く（少なくとも 1 回。仕事は冪等）。
- **シャードの分割・統合**（オンデマンドで自動に起きる）：子のシャードは、親のシャードを最後まで読んだ後でしか読まない（`parent_shard_ids` で確認する）。同じ鍵の順序を保つため。
- **範囲を決めた読み直し**（7.2 節）：`{shard_id, from, to}` のジョブを SQS に置き、終わるまで消さない。担当も位置も使わない。`stream_checkpoints` は下げられない形なので、位置を戻す方法は使えない。
- 遅れの計測は、拡張ファンアウトの `MillisBehindLatest` と、イベントの `committed_at` との差（[observability.md](observability.md) の 4 節）。

## 7. バックアップと DR

ADR-0056。

### 7.1 バックアップ

| 対象 | 方法 | 保持 |
| --- | --- | --- |
| Aurora | 自動バックアップ（PITR）＋ AWS Backup。Vault Lock | 35 日（[security.md](security.md) の 7.4 節） |
| S3（メディア） | バージョニング、大阪へ複製。消したバージョンは 30 日で消える | 30 日 |
| OpenSearch | 1 時間ごとのスナップショット（大阪へ） | 7 日 |
| Valkey、SQS、Kinesis | バックアップしない | 失ってよい（正本と outbox から作り直す） |

### 7.2 AZ の障害（NFR-005：RPO 0、RTO 5 分）

| 部品 | 動き |
| --- | --- |
| Aurora | 別の AZ の reader へ自動のフェイルオーバー。確定を失わない |
| Valkey | レプリカの昇格。その間、`vk-timeline` の読み出しは作り直しに回る。昇格後は、直近 5 分のイベントをもう一度処理する（下） |
| ECS | 残る AZ でタスクを起動し直す |
| Kinesis・SQS | リージョンのサービスで、AZ の障害を吸収する |

**Valkey の primary が変わったら、直近 5 分のイベントをもう一度処理する。** 複製は非同期なので、昇格したレプリカには最後の書き込みがないことがある。キャッシュは残っているので、読み手には欠落が見えない。ノードを失って空になったときも同じに扱う。

- 見つけ方：`timeline-maint` が 10 秒ごとに、`vk-timeline` と `vk-cache` のシャードごとの今の primary を、そのシャードに置いた鍵 `pri:{n}` の中身と比べる。違うか、鍵がなければ、5 分前から今までの読み直しのジョブを SQS に置き、置けてから `pri:{n}` を今の primary に書き換える。primary の問い合わせ方は、E1 の `valkey-clusters` で確認する（**未検証**）。
- `vk-timeline`：`posts` の分は `fanout-router` が（`ar:` への挿入とプッシュ）、`graph` の分は `timeline-maint` が（補充と `pl:`）やり直す（[timeline-fanout.md](timeline-fanout.md) の 7 節）。
- `vk-cache`：`graph` の分だけをやり直す（閲覧者の集合。[follow-graph.md](follow-graph.md) の 6 節）。`ps:`・`as:` は 45 秒で切れるので不要である。
- この確認が 1 分止まったら呼び出す。止まっていた間の分は、Ops が、止まった時刻から始まるジョブを置いて埋める。

### 7.3 リージョン障害（NFR-005：RPO 1 分、RTO 1 時間）

S1 から大阪に **ウォームスタンバイ** を持つ。切り替えは IC と Ops の責任者が判断し、手順はワークフローで自動化する（[runbooks/README.md](../runbooks/README.md) の `disaster-recovery.md`）。

- Aurora Global Database の事実（計画外のフェイルオーバーはレプリケーション遅延ぶんを失いうる、古い一次の書き込みを先に止めることの勧め）は、Linear の題材で確認した内容を引き継ぐ（[Linear の infrastructure.md](../../../linear/docs/architecture/infrastructure.md) の 6.3 節、2026-09-28 に確認）。
- `rds.global_db_rpo` は設定しない。`AuroraGlobalDBRPOLag` が 10 秒を超えたら呼び出す。

```mermaid
flowchart TD
    d["判断：IC と Ops の責任者"]
    s1["1. 東京の書き込みを止める（届けば）<br/>ops.writes_enabled = false"]
    s2["2. 大阪の Aurora を昇格<br/>failover --allow-data-loss"]
    s3["3. 大阪の Valkey を空にし、サービスを広げる<br/>コンシューマーは昇格の時刻から読む<br/>生成器の番号は 512〜1023"]
    s4["4. プルの作者の一覧を作り、<br/>フォロワーの多い作者の ar: を先に作る<br/>（1,000 人以上、7 日ぶん）"]
    s5["5. 大阪の Relay が outbox の<br/>直近 15 分を再送する"]
    s6["6. 作り直しの上限を下げる<br/>ops.timeline.rebuild_rate"]
    s7["7. 入口を大阪へ<br/>CloudFront のオリジン、Route 53"]
    s8["8. 書き込みを開く<br/>ops.writes_enabled = true"]
    s9["9. 検索用索引をスナップショットから戻す<br/>（検索は 4 時間まで縮退）"]
    d --> s1 --> s2 --> s3 --> s4 --> s5 --> s6 --> s7 --> s8 --> s9
```

### 7.4 `tid` の生成器の範囲

- 生成器の番号は **0〜511 を東京、512〜1023 を大阪**（[ADR-0002](../decisions/0002-post-ids-and-ordering.md)）。大阪の `post`・`dm`・`accounts`・`media` のタスクは、待機の間も切り替え後も、512〜1023 だけを借りる。
- 貸し出しの表 `tid_generator_leases` は Global Database で大阪に複製されるが、失った範囲（RPO のウィンドウ）に東京の貸し出しの行があっても、大阪は別の範囲を使うので重ならない。番号の範囲で分けることが、DR での重なりを防ぐ要である。
- 大阪の生成器の上限は 512。S1 の大阪で `post` のタスクを最大 60 にしても足りる。
- 東京へ戻した後は、東京のタスクが 0〜511 を借り直す。大阪で振った ID はそのまま残る（時刻の順で並ぶ）。

### 7.5 キャッシュとイベント

| もの | 切り替え後 |
| --- | --- |
| Valkey の 4 つのクラスタ | 入口を開く前に、すべてを空にする。待機の間の確認や、前の切り替え時に書いたキャッシュが残っていることがあり、読み手はそれを現在のキャッシュとして読む |
| 流れの中身と位置 | 大阪のコンシューマーは、Aurora を昇格した時刻から読む。位置はリージョンごとに別に持つ（6.4 節）。前の切り替え時のイベントが流れに残っていても読まない |
| outbox の未送信の行 | Global Database で大阪に届いた分は、大阪の Relay が送る |
| 送ったが東京の Kinesis の中で消費されなかったイベント | **送った outbox の行を 1 時間残す**（`sent_at` を立て、1 時間ごとの区画を落とす）。大阪の Relay は、切り替えの時刻の 15 分前から後に送った行を再送する。コンシューマーは冪等（ADR-0005）なので重複はよい |
| 失った範囲（RPO のウィンドウ）の確定 | 失う。利用者には「確定」を返した投稿が消えうる。NFR-005 の RPO 1 分以内。投稿の削除・ブロック・鍵をかけたことは、端末が覚えておいて再送する（[clients.md](clients.md) の 4.5 節）。失った範囲は `ops.region.lost_window`、切り替えの番号は `ops.region.epoch` に入れ、App API が出す |
| `views` のイベント | 失う（失ってよいイベント） |
| ホームのキャッシュ（`tl:`） | 空から作り直す。single flight で利用者ごとに 1 回、全体の上限 `ops.timeline.rebuild_rate` を超えたら 24 時間・200 件に狭めて `partial` で返す（[ADR-0016](../decisions/0016-timeline-rebuild-single-flight.md)）。大阪の切り替えの直後は、上限を先に下げておく |
| 作者の最近の投稿（`ar:`） | `ar:` は全作者に持つ（[ADR-0015](../decisions/0015-fanout-pipeline-and-burst-control.md)）。入口を開く前に、まずプルの作者の一覧（`fanout:pull_any`）を Aurora から作り（[timeline-fanout.md](timeline-fanout.md) の 5.5 節）、次に、読み出しで合わせる作者（フォロワー 1,000 人以上と一覧の作者）の `ar:` を Aurora から作る。一覧がないまま開くと、フォロワーの多い作者の投稿がホームから消える。`ar:` がなければ読み手が Aurora から読む（同 4.2 節）ので抜けないが、先に作っておかないと、開いた直後の読み出しが Aurora に集まる。残りの作者は、最初に読んだ人が作る。東京の Kinesis を読み直せないので、ADR-0016 の「`posts` の流れを読み直して `ar:` を作り直す」は DR では使わない |
| 数のキャッシュ | `post_counters` から戻し、照合ジョブで 1 日で差を 0 に戻す（[quality.md](../quality.md) の 2.4 節） |
| SQS の仕事 | 失う。fan-out のジョブは、再送した `posts` のイベントから作り直される |
| 検索用索引 | 大阪に OpenSearch を常に置かない。失った範囲より前に作ったスナップショットから戻し（時間は E14 の `dr-drill` で測る。**未検証**）、その時刻より後に作られた投稿と、変わった投稿・作者の文書を、Aurora から作り直す（[search-and-trends.md](search-and-trends.md) の 7.5 節）。スナップショットは最大 2 時間前のもので、再送する 15 分では足りない。最新のものが失った範囲にかかると、Aurora が知らない削除や措置が索引に残る。検索の RTO は 4 時間 |

- outbox の行を送った後も 1 時間残すのは、ADR-0005 の「送れたら行を消す」を変える。理由：Kinesis はリージョンをまたいで複製されないので、送った直後のイベントが大阪のコンシューマーに届かない。Aurora の行は Global Database で届く。1 時間ぶんの行の量は、S1 のピークで 1 時間 約 2,000 万行と見込む（[capacity.md](capacity.md) の 5.1 節）。

### 7.6 東京へ戻す

- 東京の回復後、Aurora が東京を二次として加え直す。別の計画作業として switchover（RPO 0）で戻す。
- 順は 7.3 節と同じで、昇格の代わりに switchover を使う：大阪の書き込みを止める → switchover → 東京の Valkey を空にし、コンシューマーを switchover の時刻から始める → `fanout:pull_any` と `ar:` を作る → outbox を再送する → 入口を東京へ → 書き込みを開く。東京のタスクは先に広げておく。検索用索引も 7.5 節と同じに戻す。
- **東京の Valkey と流れは、障害の間も中身を持ち続けていることがある。** 空にせずに開くと、大阪にいた間の投稿がないキャッシュを、現在のキャッシュとして読む。流れに残った古いイベントを処理すると、切り替えで失われた削除まで適用して、正本にある投稿を `ar:` から消す。書き込みを止めずに `ar:` を作ると、作っている間の投稿が抜ける。
- 大阪へもう一度切り替えるときも、同じ順で行う。書き込みの止まる時間は、訓練（E14 の `dr-drill`）で測る。

### 7.7 大阪の待機の確認

| 確認 | 頻度 |
| --- | --- |
| 大阪からの合成監視（大阪の ALB へ直接、監視用アカウントで読み出し） | 1 分 |
| 大阪の Terraform の plan に差分がない | 毎日 |
| ECR・Secrets Manager・KMS のマルチリージョンの鍵の複製 | 毎日 |
| OpenSearch のスナップショットが大阪にある（最新が 2 時間以内） | 1 時間 |
| Fargate の vCPU のクォータと Kinesis のオンデマンドの上限が、大阪でも東京と同じ | 月 1 回 |
| SMS・メール・プッシュの事業者の設定が大阪からも使える | 月 1 回 |

## 8. S1 の構成と台数（初期見積もり）

根拠は [capacity.md](capacity.md)。

| リソース | 構成 |
| --- | --- |
| Aurora PostgreSQL 18 | writer `db.r8g.4xlarge` × 1、reader 同型 × 2（自動で 6 まで）。I/O-Optimized。大阪の二次に reader 同型 × 1 |
| Valkey | 5 節 |
| OpenSearch | データノード 3 ＋ 専用マスター 3。型は `search-poc` で決める |
| Kinesis | 6.1 節の 8 つの流れ、オンデマンド |
| `app-api` | 2 vCPU / 4 GB × 6〜30 |
| `timeline` | 2 vCPU / 4 GB × 6〜40（作り直しの殺到の時は 80 まで） |
| `ranking` | 2 vCPU / 4 GB × 6〜30 |
| `public-api` | 1 vCPU / 2 GB × 3〜12 |
| `gateway` | 2 vCPU / 4 GB × 6〜20 |
| `ingest` | 1 vCPU / 2 GB × 3〜12 |
| `post` | 1 vCPU / 2 GB × 3〜20（瞬間的なピーク） |
| `graph`、`engagement`、`dm`、`accounts`、`auth`、`ts` | 1 vCPU / 2 GB × 3〜10 ずつ |
| `fanout-worker` | 1 vCPU / 2 GB × 6〜60（[capacity.md](capacity.md) の 2 節） |
| コンシューマー | 0.5〜1 vCPU、シャード数に合わせる（計 20〜60） |
| 他の Worker | 0.5〜1 vCPU × 計 20（最大 80） |
| 大阪（ウォームスタンバイ） | 各サービスを最小 1〜2 タスク、Aurora のセカンダリに reader 1、Valkey は各クラスタ 1 シャード（空）、OpenSearch は置かない |

## 9. 段階を上げる判断の基準

次のどれかに当たり、戻らない見込みになったら、次の段階への移行を始める。移行に四半期ほどかかるので、上限の手前で始める。

| 指標 | S1 → S2 を始める目安 | S2 → S3 を始める目安 |
| --- | --- | --- |
| DAU | 20 万を 4 週続けて超える（S1 の想定 30 万の 2/3） | 270 万 |
| 投稿のピーク | 200 件/秒を 2 週続けて超える | 2,000 件/秒 |
| タイムラインの読み出しのピーク | 6,500 件/秒 | 6.5 万件/秒 |
| Aurora の writer の CPU（ピークの p95） | 60% を超える、または 1 段上げても 6 か月もたない | 機能ごとのクラスタの 1 つが最大のクラスで 60% |
| `vk-timeline` の記憶 | 70% を超え、シャードを追加しても 6 か月もたない | 記憶の階層が必要な量（[capacity.md](capacity.md) の 5.2 節） |
| fan-out の書き込み（ピーク） | 設計の 60%（18 万件/秒）を 2 週 | 180 万件/秒 |
| フォローの辺 | 4 億 | 10 億 |
| Kinesis の書き込み | 1 つの流れが東京の上限 200 MB/秒の 50% | 上限の引き上げの申請の後の 50% |
| 可用性 | — | 1 リージョン障害で読み出しが 1 時間止まることが許されない |

## 10. S2・S3 の構成

### 10.1 S2

- Aurora を機能ごとのクラスタに分ける：`posts`、`graph`、`engagement`、`dm`、`accounts`（[architecture/README.md](README.md) の 2 節）。投稿と関係は鍵で分割する。パーティションキーは [posts-and-ids.md](posts-and-ids.md)・[follow-graph.md](follow-graph.md) で決める。outbox は各クラスタに持ち、Relay は各クラスタを読む。
- `vk-timeline` のシャードを増やす（12〜24）。
- `views` はバッチのまま流す（[ADR-0024](../decisions/0024-view-counts-ingest-and-approximation.md)）。それでも S3 で約 170 MB/秒になり、東京の上限（200 MB/秒）の 8 割を超える見込み（[capacity.md](capacity.md) の 5.3 節）。S2 の間に上限の引き上げを申請する。
- Kinesis のオンデマンドの上限の引き上げを申請する。

### 10.2 S3

- 東京と大阪の両方で読み出しを受ける（書き込みは東京のまま）。大阪の Aurora のセカンダリから読み、キャッシュは各リージョンで持つ。
- タイムラインのキャッシュを記憶の階層に分ける（最近の利用者は Valkey、その他は安い保存）。方式は S3 の前に ADR を書く。
- 1 リージョン障害ですべてが止まらない構成（セルの分け方）は、S2 の計測の後に別の ADR で決める。

## 11. Terraform

開発リポジトリの `infra/` に置く。状態は shared のバケット（東京、大阪へ複製）。

| ルートモジュール | 中身 | 変更の承認 |
| --- | --- | --- |
| `org/`・`security/` | Organizations、SCP、Identity Center、GuardDuty、log-archive | Ops の責任者＋セキュリティ担当 |
| `global/edge` | CloudFront、WAF、ACM、Route 53。変数 `active_region` | Ops（WAF は `security:sensitive`） |
| `regional/network` | VPC、サブネット、NAT、Network Firewall、VPC エンドポイント | Ops |
| `regional/data` | Aurora、Valkey の 4 クラスタ、OpenSearch、Kinesis、SQS、S3 | Ops。状態を持つリソースの削除・置き換えは CI で拒否 |
| `regional/keys` | KMS の鍵（[security.md](security.md) の 5.2 節） | `security:sensitive` |
| `regional/services` | ECS、ALB、オートスケール、Service Connect | Ops |
| `data-account/` | データレイク、Glue、Athena、学習のジョブ | Ops ＋ データの責任者 |

- plan のポリシー検査（OPA・Checkov）で拒否する：isolated のサブネットの経路表に NAT・IGW、egress から VPC エンドポイント・isolated への経路、`pii`・`pii-logs`・`dm-content` の鍵の `kms:Decrypt` を決めたロール以外に与える、Valkey のクラスタに TTL のない方針（`vk-timeline` の `maxmemory-policy` が `volatile-lru` 以外）、Kinesis の `PutRecord(s)` の権限を Relay・Ingest 以外に与える（ADR-0005）、大阪の生成器の範囲の変数が 512〜1023 以外、`worker-egress` の `lambda:InvokeFunction` を 2.4 節の表の呼び出す側以外に与える、`worker-egress` のロールにログの書き込み以外の権限を与える（ネットワークインターフェースの権限を除く）。

## 12. 環境とデータ

| 環境 | データ |
| --- | --- |
| local・dev | seed（合成。本物の投稿・利用者を使わない。AGENTS.md） |
| staging | 合成のソーシャルグラフ（[quality.md](../quality.md) の 2.4 節：利用者 100 万、辺 2,000 万） |
| prod | 本番。合成監視のための監視用アカウント（[observability.md](observability.md) の 6 節） |

- 本番のデータを本番のアカウントの外（data のアカウントを除く）に出さない。data のアカウントにも本人だけの表を出さない。

## 13. コスト（S1、初期見積もり）

単価は AWS の価格表で確認していない（**未検証**）。E14 の `cost-baseline` で確定する。月の USD。

| 項目 | 見積もり | 根拠 |
| --- | --- | --- |
| CloudFront（メディアの配信） | 50,000〜100,000 | DAU 30 万 × 1 日 100〜200 MB の画像と動画。最大の不確かさ。量は [media.md](media.md) の画像の形式と動画の段階で決まる |
| CloudFront（API・資産）、WAF | 5,000 | — |
| ECS Fargate | 10,000〜15,000 | 8 節の台数の平均 |
| Aurora（東京 3 台、大阪 1 台、保存、バックアップ） | 10,000 | — |
| Valkey（4 クラスタ、大阪） | 12,000 | 5 節 |
| OpenSearch | 5,000 | `search-poc` で変わる |
| Kinesis（8 つの流れ、拡張ファンアウト）、Firehose | 4,000〜8,000 | 拡張ファンアウトはコンシューマー×シャードの時間と読んだ量で課金される |
| S3（メディア、データレイク）、Athena | 5,000 | — |
| MediaConvert | 3,000〜10,000 | 動画の割合で変わる |
| SMS、メール、外部の照合 | 3,000〜10,000 | SMS は登録とログインの数 × 単価。送信の上限で抑える |
| 可観測性、セキュリティのサービス | 6,000 | — |
| **本番の合計** | **約 120,000〜190,000** | — |

- メディアの配信が半分以上を占める見込み。画像の形式（AVIF・WebP）と、端末に合わせた大きさで量を減らす（[media.md](media.md)）。
- 費用は、アカウントとタグ（`service`、`env`）ごとに毎月見る。

## 14. data-model への項目

列・鍵・索引の正本は [data-model/platform-and-audit.md](data-model/platform-and-audit.md)、DB の外の置き場所は [data-model/stores.md](data-model/stores.md)にある。下の表は、この領域が求めた項目の要点である。

| 表・置き場所 | 中身 | 節 |
| --- | --- | --- |
| `stream_leases` | シャードの担当、親のシャード。`shard_id` はリージョン付き | 6.4 |
| `stream_checkpoints` | コンシューマーの読み終わりの位置。`shard_id` はリージョン付き | 6.4 |
| Valkey `pri:{n}`、SQS `timeline-replay-posts`・`timeline-replay-graph` | primary の交代の検知と、直近 5 分の読み直しの仕事 | 7.2 |
| `outbox.sent_at`、1 時間ごとの区画 | 送った行を 1 時間残す | 7.5 |
| Valkey `relay:lease:{n}` | Relay の区画の担当（期限付きの鍵。Valkey がなければ勧告的ロック。表は持たない） | 3.1 |
| `tid_generator_leases.region` | 東京 0〜511、大阪 512〜1023 の検査の制約 | 7.4 |
| Kinesis `audit` の流れ | 監査ログの複製 | 6.1 |

## 15. テスト

| 種類 | 対象 |
| --- | --- |
| 性質 | PROP-INFRA-001：任意のシャードの分割・統合とコンシューマーの再起動の列で、同じ鍵のイベントを、そのコンシューマーは確定の順に処理する（親を読み終える前に子を読まない）。PROP-INFRA-002：任意の DR の切り替え（東京の最後の k 件を失い、outbox の再送のウィンドウを重ねる）で、大阪のコンシューマーの結果は、イベントを 1 回ずつ適用した結果と同じ（冪等）。PROP-INFRA-003：任意の切り替えと切り戻し（計画外の大阪への切り替え、計画した東京への切り戻し、2 度目の切り替え。前のキャッシュ・流れ・位置が残っている場合を含む）の後、読み出しと検索結果は、開いているリージョンの Aurora だけから作った結果と同じ |
| 結合 | `stream-consumer` の担当の奪い合い（2 タスク、期限切れ）、位置の保存と結果の原子性 |
| 経路 | staging の `worker-egress` から、Aurora、Valkey、OpenSearch、VPC エンドポイントに接続できない |
| 障害注入 | Valkey の各クラスタの喪失、書き込みの最中のレプリカの昇格、Kinesis のコンシューマーの停止、Aurora のフェイルオーバー（[quality.md](../quality.md) の 2.2 節の AWS FIS） |
| DR の訓練 | [quality.md](../quality.md) の 2.4 節の合格基準。大阪の `tid` が 512 以上、キャッシュの作り直し p99 2 秒、Valkey を空にしてから `fanout:pull_any`・`ar:` を作ったことの確認 |
| ポリシー | 11 節の Terraform の検査 |

## 16. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E1 | `aws-accounts-and-network` | 1・2 節（roadmap の既存の Story） |
| E1 | `edge-and-waf` | 2.2・3.2 節 |
| E1 | `ecs-services-skeleton` | 3 節 |
| E1 | `valkey-clusters` | 5 節の 4 クラスタ |
| E1 | `stream-consumer-lib` | 6.4 節の `packages/stream-consumer`（`outbox-relay-kinesis` の後） |
| E1 | `terraform-root-modules` | 11 節 |
| E1 | `osaka-warm-standby` | 7・8 節の大阪の最小構成、7.7 節の確認 |
| E3 | `link-cards` | 2.4 節の `worker-egress` と、経路の試験（[posts-and-ids.md](posts-and-ids.md) と共同） |
| E14 | `dr-failover-workflow` | 7.3・7.6 節のワークフロー（Valkey を空にする、コンシューマーの読み始め、`fanout:pull_any` と `ar:` の先の作成、outbox の再送、検索の復元） |
| E14 | `dr-drill` | 訓練（staging 四半期、本番の switchover 年 1 回） |
| E14 | `cost-baseline` | 13 節の確定 |

## 17. 未解決の問い

### 決定

2026-10-04 の既定案。E1 と E14 で覆りうる。

- **サービスの分け方と配置**：入口・書き込み・読み出し・コンシューマー・Worker は Fargate に置く。リンク先と通信する `worker-egress` だけは Lambda にする（ADR-0054。2026-12-26 に変更）。
- **Kinesis のコンシューマーは自前の読み手、遅れに厳しいものは拡張ファンアウト。担当と位置は Aurora**（ADR-0055）。
- **Valkey は 4 クラスタ**（ADR-0055）。
- **DR はウォームスタンバイ、大阪は生成器 512〜1023、outbox を 1 時間残して再送する、キャッシュを空にしてから `ar:` を先に作る**（ADR-0056）。
- **`audit` の流れを追加する**。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| ElastiCache の Valkey のバージョン、ノードの記憶の量 | E1 の着手時に AWS の文書で確認する（**未検証**） |
| `vk-timeline` のキャッシュを大阪へ複製するか（Global Datastore） | S2 の前。DR の訓練の作り直しの時間と費用で決める。ElastiCache の Global Datastore の Valkey への対応は**未検証** |
| OpenSearch の大阪での復元の時間 | E14 の `dr-drill` |
| メディアの配信量と費用 | E7 と E14 の `cost-baseline` |
| S3 のセルの分け方、東京と大阪の両方での読み出し | S2 の計測の後に別の ADR |

## 18. quality.md・runbooks への項目

### quality.md

- DR の訓練の合格基準（[quality.md](../quality.md) の 2.4 節）に、「Valkey を空にし、`fanout:pull_any` と `ar:` を入口を開く前に作った」「outbox の再送の後、カウンターの照合の差が 1 日で 0」「大阪の `tid` の生成器の番号が 512 以上」を足す。
- 本番の指標：`AuroraGlobalDBRPOLag`、大阪の合成監視、OpenSearch のスナップショットの年齢。

### runbooks

- `disaster-recovery.md`：7.3 節の 9 段。
- `valkey-cluster-loss.md`：5 節のクラスタごとの影響と戻し方（`timeline-rebuild-storm.md` から参照）。

## 出典

いずれも 2026-10-04 に確認。

- AWS, [Amazon Kinesis Data Streams: Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- Aurora Global Database と CloudFront の WebSocket の事実は、Linear の題材の infrastructure.md の出典（2026-09-28 に確認）に従う。
