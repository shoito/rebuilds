# Infrastructure: ServiceNow

AWS のアカウントとネットワーク、セル構成とルーター、メールの受信の振り分け、専用セルとテナントのセル間の移動、冗長化と災害復旧、Terraform の配置、段階を上げる基準、コストを決める。他の題材（Slack・Auth0 の infrastructure.md）を土台にし、この題材に固有の事情（セル、メタデータ駆動、タイマー、メール、検索）だけを変える（[ADR-0001](../decisions/0001-platform-and-stack.md)）。

前提の決定は、共有セルと専用セルを同じコード・同じバージョンで動かし、ルーターはテナントのデータを読まずにホスト名 → テナント → セルを解決すること（[ADR-0002](../decisions/0002-tenancy-and-isolation.md)）、S1 は東京の 1 リージョン・3 AZ で共有セル 2 つ、セルごとに Aurora の writer 1 台＋reader 2 台、大阪にウォームスタンバイ（[architecture/README.md](README.md) の 2 節）、NFR-006〜009 である。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0055](../decisions/0055-accounts-cells-and-edge-router.md) | セルごとに AWS アカウントを分け（共有セルも）、コントロールプレーン・エッジ・メール受信の入口を別のアカウントに置く。ルーターは CloudFront Functions と KeyValueStore でホスト名からセルのオリジンを選び、解決できないホスト名は 404 にする。セルの App はテナントを解決し直して、そのセルのテナントでなければ 421 にする |
| [0056](../decisions/0056-dedicated-cells-and-tenant-moves.md) | 専用セルは、1 つの顧客のための同じ形のセル（専用アカウント・DB・キャッシュ・検索のドメイン・鍵・受信のサブドメイン）にする。テナントのセル間の移動は、テナントの行のコピー → 短い書き込みの停止と差分 → ルーターの切り替え → 索引の作り直し、の手順で行い、S1 の 2 つの共有セルの間で訓練する |
| [0057](../decisions/0057-disaster-recovery-per-cell.md) | DR はセルごとに大阪のウォームスタンバイ（Aurora Global Database、S3 のレプリケーション、最小のタスク、空の検索のドメイン）を持ち、人の判断で切り替える。切り替え後、索引は DB から作り直し、失った範囲の受信メールは S3 の原本から冪等に取り込み直す |
| [0058](../decisions/0058-terraform-layout-stages-and-cost.md) | Terraform はセルを 1 つのモジュールとして持ち、セルの一覧（コントロールプレーンの台帳と同じもの）から作る。段階を上げる基準と、セル・アカウント・タグでの費用の配分を決める |

数値のうち「初期見積もり」と書いたものは、E12 の負荷試験前の暫定値である。台数の根拠は [capacity.md](capacity.md)、ログ・メトリクスは [observability.md](observability.md)、CI とリリースは [delivery.md](delivery.md)、統制と暗号化は [security.md](security.md) にある。AWS の仕様で確認していないものは「未検証」と書く。

## 1. AWS アカウントの構成（[ADR-0055](../decisions/0055-accounts-cells-and-edge-router.md)）

| アカウント | OU | 中身 |
| --- | --- | --- |
| management | Root | Organizations、SCP、IAM Identity Center、請求 |
| security | Security | GuardDuty・Security Hub・Inspector の委任管理者、調査用ロール |
| log-archive | Security | 組織の CloudTrail、Config、VPC フローログ、監査のハッシュチェーン、プラットフォームの監査（[security.md](security.md) の 6 節）。Object Lock。東京 → 大阪へレプリケーション |
| shared | Infrastructure | ECR（東京・大阪にレプリケーション）、Route 53（`<brand>.<domain>`）、Managed Grafana、Terraform の状態のバケット |
| edge | Infrastructure | CloudFront の配信、WAF、ACM（us-east-1）、ルーターの関数と KeyValueStore、静的な資産（`cdn`） |
| control | Workloads/Prod | コントロールプレーン：テナントの台帳（ホスト名・受信のアドレス → テナント → セル）、テナントの作成・移動・削除、フラグの配布（AppConfig）、課金の集計。小さな Aurora と ECS |
| mail-ingress | Workloads/Prod | SES の受信（東京・大阪）、受信の一時バケット、`mail-router`（2.3 節） |
| cell-s01、cell-s02 | Workloads/Prod | 共有セル（S1 は 2 つ） |
| cell-d{nn} | Workloads/Prod | 専用セル（S2 から。顧客ごと） |
| dev、staging | Workloads/NonProd | 開発・検証。staging は 2 つのセルとコントロールプレーンを最小の台数で持つ |

- **セルごとにアカウントを分ける。** 共有セルも同じ。セルの障害・誤操作・サービスのクォータの影響をセルに閉じる。専用セル（顧客ごとのアカウント）と同じ形にすれば、共有と専用で Terraform のモジュールが 1 つで済む。
- **SCP**（Workloads の OU）：東京・大阪以外のリージョンを禁止する（CloudFront・WAF・ACM・IAM のための us-east-1 のグローバルなサービスを除く）。CloudTrail・Config・GuardDuty の停止、KMS の鍵削除の予約・無効化を break-glass のロール以外に禁止する。データの所在の約束の範囲は法務の L3（[security.md](security.md) の 14 節）。
- セルのアカウントから他のセルのアカウントへの経路・ロールの引き受けを持たない。コントロールプレーンからセルへは、テナントの作成・移動のための限られた API（セルの `platform` の処理を呼ぶ）だけ。

## 2. ネットワーク

### 2.1 セルの VPC（東京・大阪で同じ形）

| サブネット | 置くもの | インターネットへの経路 |
| --- | --- | --- |
| public | ALB、NAT ゲートウェイ | Internet Gateway |
| private | App、Engine、Ingest、Notifier（メール・プッシュ）、Indexer、Relay | NAT 経由。Network Firewall で宛先を許可リストに限る（Web Push の配信のサービス、内閣府の CSV（祝日の取り込み）） |
| egress | `notifier-egress`（Lambda。テナントの指定する宛先との通信：Webhook、フローの呼び出し、テナントの IdP。2.4 節） | 専用の NAT（固定の Elastic IP）。DB・キャッシュ・VPC エンドポイントへの経路を持たない |
| isolated | Aurora、ElastiCache（Valkey）、OpenSearch | なし |

- 入口は CloudFront → ALB だけ。ALB のセキュリティグループは CloudFront のマネージドプレフィックスリストだけを許し、CloudFront が付けるシークレットのヘッダーを ALB のリスナーの規則で検査する（SEC-001）。
- VPC エンドポイント：S3、ECR、SQS、SNS、KMS、Secrets Manager、CloudWatch Logs、STS、X-Ray、AppConfig、SES（送信）、Lambda。
- `notifier-egress` は、宛先の名前を解決した後の IP を検査し、プライベート・リンクローカル・メタデータのアドレスへは送らない（SEC-073）。egress の NAT の固定の IP は、東京と大阪の分を最初からテナントに公開する（受け手の許可リストのため）。

### 2.2 ホスト名

| ホスト名 | 中身 |
| --- | --- |
| `<tenant>.<brand>.<domain>` | 作業画面、ポータル、API（ルーターでセルへ） |
| `cdn.<brand>.<domain>` | 静的な資産（テナントによらない） |
| `in.<brand>.<domain>` | 受信のアドレスのドメイン（MX は mail-ingress の SES） |
| `notify.<brand>.<domain>` | 送信ドメイン（SES の送信。各セルのアカウント） |
| `status.<brand>.<domain>` | ステータスページ（本システム外の事業者。障害のときも見られるように） |

- テナントの独自ドメイン（カスタムドメイン）は MVP で持たない（持ち越し）。

### 2.3 メールの受信の振り分け

```
顧客のメールサーバー ─▶ SES（mail-ingress。東京。受信の規則：*@in.<brand>.<domain>）
   ─▶ S3（mail-ingress の一時バケット。SSE-KMS。1 日で消える）─▶ SNS ─▶ SQS ─▶ mail-router
        mail-router：エンベロープの受け手 → テナント → セル（コントロールプレーンの台帳の複製）
                     セルの受信のバケットへコピーし、セルの SQS へ送り、一時的なオブジェクトを消す
                     解決できない受け手：捨てて記録する（送り主へのバウンスはしない。バックスキャッターを避ける）
   ─▶ セルの Ingest（[notifications-and-email-ingest.md] の 5 節の流れ）
```

- SES の受信の規則は、受け手のアドレス・ドメインで選ぶ。テナントの受信のアドレスは同じドメイン（`in.<brand>.<domain>`）の下にあるので、受信規則の段階でセルのバケットを選ぶには、テナントごとに規則を持つことになる（受信の規則は 1 つの規則の集合に 200 まで、1 つの規則の受け手は 500 まで、規則の集合はアカウントに 40 までで、どれも引き上げられない。[Service quotas in Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/quotas.html)、2026-09-28 に確認）。S3 の 3 万テナントは規則に収まらない。そこで、共有の入口に置いてから、`mail-router` がセルへ振り分ける。
- 一時バケットには、全テナントの原本が数秒から数分だけ置かれる。読めるのは `mail-router` のロールだけで、中身を解析しない（エンベロープの受け手は SES の通知から読む）。
- 専用セルは、この共有の入口を通さず、専用受信のサブドメインで受ける（4.1 節）。
- notifications-and-email-ingest の 5.1 節と [ADR-0034](../decisions/0034-inbound-email-threading-and-sender-trust.md) は、統合でこの節の形に合わせた。

### 2.4 外へ送る部品（`notifier-egress`）

テナントの指定する宛先との通信だけを、`notifier-egress` に任せる。通信だけを行う小さな Lambda である。DB、SQS、KMS を使う処理は、private のサブネットの `notifier` と App が行う。分ける理由と同期で呼び出す理由は、[Datadog の題材](../../../datadog/docs/architecture/notifications-and-integrations.md)の 8 節と同じである。この節には、この題材の値と、異なる点を書く。

| | 呼び出す側（`notifier`、App） | `notifier-egress` |
| --- | --- | --- |
| 置き場所 | private のサブネット（Fargate） | egress のサブネット（Lambda） |
| 行うこと | `notifier`：購読の選択、ACL の判定、シークレットの復号、署名、結果の記録、メールとプッシュの送信。App：OIDC の要求の組み立てと、応答の検証 | 宛先のアドレスの確認と、1 回の通信 |
| 権限 | 自分の表、SQS、KMS、SES、自分が使う関数の呼び出し | ログの書き込みだけ |
| インターネットへの経路 | Network Firewall の許可リストにある宛先だけ | 専用の NAT |
| 内部への経路 | Aurora、Valkey、VPC エンドポイント | ない |

- 呼び出す側は、署名や資格情報まで付けたリクエスト 1 件を渡す。呼び出しは、Lambda の VPC エンドポイントを通す。AWS SDK の自動の再試行は切る。
- `notifier-egress` は、宛先との接続を閉じてから応答を返す。ログには、配達か接続の ID、結果の種類、状態コード、かかった時間だけを書く。URL・ヘッダー・本文は書かない。メトリクスは呼び出す側が出す。
- egress のサブネットのネットワーク ACL で、VPC のアドレス範囲への通信を拒否する。内部のサービスのセキュリティグループも、`notifier-egress` からの接続を許可しない。ネットワークインターフェースを作る権限は、条件キー `lambda:SourceFunctionArn` を使い、関数のコードからは使えないようにする。

**関数は、用途ごとに 3 つ置く**（コードは同じ）。1 つにまとめると、一括の変更で Webhook が増えた時に、フローの呼び出しと、OIDC のログインまで同時実行の上限に当たる。`notifier` が受け取るキューも、`webhook` と `flow-request` に分ける。

| 関数 | 呼び出す側 | 宛先との通信の全体 | 関数の実行時間 | 呼び出す側の待ち | 返すもの | 同時実行の予約（1 セル） |
| --- | --- | --- | --- | --- | --- | --- |
| Webhook | `notifier` | 5 秒 | 7 秒 | 10 秒 | 状態コード、`Retry-After`、かかった時間、失敗の種類 | 100 |
| フローの呼び出し | `notifier` | 5 秒 | 7 秒 | 10 秒 | 上の 4 つと、応答本文の先頭 64 KB | 100 |
| テナントの IdP（2026-12-26 に追加） | App | 5 秒 | 7 秒 | 10 秒 | 上の 4 つと、応答本文（1 MB まで） | 100 |

- SQS の可視性タイムアウトは 60 秒にし、`notifier` の待ちより長くする。
- リクエストと応答は、どちらも 6 MB まで渡せる（[Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)、2026-12-26 に確認）。フローの本文は 256 KB まで（[workflow-engine.md](workflow-engine.md) の 8.1 節）、返す本文は 1 MB までなので収まる。
- Webhook の 5 秒は、配達のタイムアウト（[api-and-integrations.md](api-and-integrations.md) の 6.4 節）である。ほかの時間と予約の数は仮の値で、E3・E4 と E12 で決める。最初に作るのは、E3 の IdP の関数である。

**Webhook とフローの呼び出しの結果は、宛先の失敗と分けて記録する。**

| 起きたこと | 結果の種類 | 宛先に届いたか | 扱い |
| --- | --- | --- | --- |
| `notifier-egress` の呼び出しが拒否された（同時実行の上限、権限の誤り） | `egress_refused` | 届いていない | 1 分後にもう一度送る。次の間隔には進めない |
| `notifier-egress` から応答がない（時間切れ、異常終了、Lambda の 5xx） | `egress_no_answer` | 分からない | 宛先の失敗と同じ間隔で送り直す |

- どちらも本システムの障害である。購読を無効にする判定（72 時間の失敗）には数えない。24 時間で送るのをやめることは変えない。
- **拒否されたら、`notifier` は、その関数を使うキューからの受け取りを 1 分止める。** 1 分たったら 1 件だけ試し、通ったら元に戻す。拒否はすぐに返るので、止めずに送り直すと、たまった分の DB の読み取りと復号を何度も繰り返す。
- `notifier` の 1 つのタスクが同時に呼び出す数は、予約の 9 割を最大のタスク数で割った数までにする。全体で予約を超えないので、ふだんは拒否されない。
- 関数ごとに、`egress_*` の割合を監視する（[observability.md](observability.md) の 7.2 節）。

**テナントの IdP との通信は、送り直さない。**

- 通信するのは、OIDC のログイン（認可コードの交換、公開鍵（JWKS）の取得）と、OIDC の接続を登録・更新する時（設定の文書の取得）だけである。SAML では、証明書をテナントが登録し、応答をブラウザが運ぶので、`notifier-egress` を使わない。
- 認可コードは 1 回しか使えない（[Auth0 の題材](../../../auth0/docs/architecture/authentication-flows.md)の 5.4 節）。応答がなかった時に同じコードで送り直すと、再利用とみなされることがある。通信が失敗したら、そのログインを終わらせ、もう一度始めるよう表示する。
- 1 つの App のタスクが、1 つのテナントのために同時に呼び出すのは 2 件までにする。タスクが最大の 40 に増えても 80 件なので、IdP の応答が遅いテナントが 1 つあっても、予約の 100 件を使い切らない。超えた分は 3 秒まで待ち、空かなければ、もう一度試すよう表示する。
- 公開鍵は App のメモリに 1 時間置く。手元にない鍵の ID（`kid`）が来た時は、その前でも取り直す（1 分に 1 回まで）。
- `notifier-egress` が止まっている間は、OIDC を使うテナントの人が、新しくログインできない。ログイン済みの人と、SAML・パスワードでログインする人は影響を受けない。非常用の管理者も、パスワードと MFA でログインできる。
- 選んだ OIDC のライブラリで、通信の部分だけを `notifier-egress` に渡せるかは**未検証**である。E3 の `tenant-sso-saml-oidc` の始めに確認する。

## 3. セルとルーター（[ADR-0055](../decisions/0055-accounts-cells-and-edge-router.md)）

### 3.1 ルーター

```
利用者 ─▶ CloudFront（*.<brand>.<domain>、WAF）
            │ ビューアーの要求の CloudFront Function（JavaScript のランタイム 2.0）
            │   host = 要求のホスト名
            │   cell = KeyValueStore.get(host)          ← コントロールプレーンが書く（テナントの作成・移動・削除）
            │   なし → 404（どのセルにも送らない）
            │   あり → cf.selectRequestOriginById(cell のオリジン)。元のホスト名をヘッダーに付ける
            ▼
         セル cell-s01 の ALB ─▶ App：元のホスト名からテナントを解決し直す（コントロールプレーンの台帳の複製）
                                     このセルのテナントでなければ 421（SEC-002）
```

- CloudFront Functions は、KeyValueStore を読み（関数のランタイム 2.0 と `cf.kvs()`）、`updateRequestOrigin()`・`selectRequestOriginById()` で要求のオリジンを変えられる（[Helper methods for origin modification](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/helper-functions-origin-modification.html)、[Amazon CloudFront KeyValueStore](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/kvs-with-functions.html)、2026-09-28 に確認）。
- **ルーターの処理経路に、同期の依存（コントロールプレーンの API）を置かない。** 対応表はエッジの KeyValueStore にあり、コントロールプレーンが落ちてもルーターは動く（[ADR-0002](../decisions/0002-tenancy-and-isolation.md) の「ルーターは対応表のキャッシュで、コントロールプレーンが落ちても動き続ける」をエッジキャッシュで満たす）。
- KeyValueStore は 1 つのストアが 5 MB、キーが 512 バイト、値が 1 KB まで、1 つの関数に 1 つのストアである（[CloudFront quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)、2026-09-28 に確認）。S1 は 300 テナント（1 件 100 バイト程度）で小さい。S3 の 3 万テナントは約 3 MB で収まるが余裕が小さいので、S3 の前にセルの群ごとに配信と KeyValueStore を分ける。書き込みがエッジに届くまでの時間は公式文書に数値がなく、未検証（E1 `edge-router-kvs` で計測し、下のテナントの移動の「数十秒」を直す）。
- 1 つの配信に置けるオリジンは 100 まで（引き上げ可。同上）で、これがセルの数の上限になる。S1・S2 は 1 つの配信、S3 はセルの群ごとに配信を分ける（[ADR-0058](../decisions/0058-terraform-layout-stages-and-cost.md) の段階の基準）。
- セルの App は、コントロールプレーンの台帳の複製（ホスト名 → テナント → セル）を起動時に全件読み、以後はコントロールプレーンの変更イベント（SNS）で更新する。イベントを落としても、5 分ごとの全件の読み直しで追いつく。
- テナントの移動（4 節）の切り替えの間は、古いセルが 421 を返し、画面と API の SDK は 1 回だけ再送する（エッジの対応表が新しいセルを指すまでの数十秒）。

### 3.2 セルの中身

| 部品 | 置き場所 |
| --- | --- |
| App・Engine・Ingest・Notifier・Indexer・Relay | ECS Fargate（ARM64）。サービスごとにタスク定義と IAM ロール |
| `notifier-egress` | Lambda（ARM64）の関数 3 つ（2.4 節） |
| Aurora PostgreSQL 18 | writer 1 台＋reader 2 台（reader A：画面・API・検索の再確認。reader B：レポート。[reports.md](reports.md) の 4.1 節） |
| ElastiCache（Valkey） | クラスタモード。失われてもよい |
| OpenSearch Service | 3 AZ のデータのノードと専用マスター。Sudachi のパッケージ（[search.md](search.md) の 4 節） |
| SQS | イベントの種類ごとの標準のキュー＋DLQ |
| S3 | 添付、受信メールの原本、エクスポート、取り込みの原本。大阪へレプリケーション |
| SES（送信） | セルのアカウントで `notify.<brand>.<domain>` から送る。構成のセットでバウンス・苦情を SNS へ |
| KMS | セルの鍵（[security.md](security.md) の 5.2 節） |

### 3.3 ECS のサービス

| サービス | 役割 | スケールの指標 | 最小タスク数（S1、1 セル） |
| --- | --- | --- | --- |
| app | 画面のモデル、REST API、ポータル、検索の問い合わせ、レポートの問い合わせ | CPU 50%、ターゲットあたりの同時要求数 | 6（AZ ごとに 2） |
| engine | タイマーの取得と処理（フロー・承認・SLA・呼び出し）、`bulk_job`、日次ジョブ | タイマーの遅れの p99（優先度 0）、DB の CPU を見て上限 | 3 |
| ingest | メールの受信、CMDB の取り込み、取り込みの解析 | SQS の最古のメッセージの経過時間 | 2 |
| notifier | 通知（メール・プッシュ）、定期のレポート配信、Webhook とフローの呼び出しの署名と記録 | SQS の最古のメッセージの経過時間（キューごと） | 4 |
| indexer | 索引への反映 | SQS の最古のメッセージの経過時間 | 2 |
| relay | outbox → SQS | outbox の最古の行の経過時間 | 2（アクティブ 1、待機 1） |

- `notifier` は、通知（`notifier`）、Webhook（`webhook`・`webhook-retry`）、フローの呼び出し（`flow-request`）のキューごとに、同時に処理する数を決める。宛先が遅くても、メールと当番の呼び出しを待たせない。

## 4. 専用セルとテナントの移動（[ADR-0056](../decisions/0056-dedicated-cells-and-tenant-moves.md)）

### 4.1 専用セル

- 1 つの顧客（とその子会社のテナント群、本番とサブプロダクション）だけを置く、共有セルと同じ形のセル。専用アカウント・VPC・Aurora・Valkey・OpenSearch のドメイン・S3・KMS の鍵を持つ（NFR-009）。
- **同じコード・同じバージョンで動かす。** デプロイは共有セルの後の段（[delivery.md](delivery.md) の 6 節）。
- 受信のメールは、専用セルの受信のサブドメイン（`<cell>.in.<brand>.<domain>`）で、専用セルのアカウントの SES で受ける（2.3 節の共有の入口を通さない）。
- 大きさは顧客の規模で決め、最小構成（Aurora の writer `db.r8g.2xlarge`＋reader 1、Valkey 1 シャード、OpenSearch 3 ノード）から始める。
- 専用セルを出す条件（社員の数、料金、契約の最低の期間）は PM が E12 の前に決める（[intent.md](../intent.md)）。

### 4.2 テナントの移動

```
1. 準備：移動先のセルに、テナントの行を tenant_id で絞ってコピーする（platform のロール。論理のダンプ・読み込み、表ごと）
         S3 のテナントの接頭辞をコピーする（S3 Batch Operations）
2. 追いつき：コピーの後の変更を、監査履歴と outbox のイベントで差分として適用する（または 2 回目のコピー）
3. 停止：テナントを「移動中」にし、書き込みを止める（503 と Retry-After。目標 5 分以内）
         タイマーの取得からテナントを外す。受信のメールは SQS にためる
4. 最後の差分を適用し、件数とハッシュで両方を突き合わせる
5. 切り替え：コントロールプレーンの台帳と KeyValueStore のホスト名 → 新しいセル、受信の対応表を切り替える
6. 再開：テナントの状態を、残っている実行から求め直す（削除を待っていれば「停止」に戻る）
         新しいセルでタイマーの取得を始める（期限の過ぎたものから）。ためたメールを新しいセルへ流す
7. 索引：新しいセルで DB から作り直す（検索は作り直しの間、新しい行だけ）
8. 後始末：古いセルのテナントの行・S3・索引・キャッシュを、7 日後に消す（戻すための猶予）
```

- 採番カウンターの行（`number_counter`）、`meta_version`・`acl_version`、タイマー、SLA の計時の行も同じ手順でコピーする。タイマーの `due_at` は絶対の時刻なので、そのままコピーする。
- 移動の訓練を、S1 の 2 つの共有セルの間で E12 の前に通す（[ADR-0002](../decisions/0002-tenancy-and-isolation.md) の Confirmation）。手順の詳細と自動化は E12 の Story。

## 5. S1 の構成と台数（初期見積もり）

1 つの共有セル（S1 の負荷の半分）の本番。根拠は [capacity.md](capacity.md)。

| リソース | 構成 | 根拠 |
| --- | --- | --- |
| Aurora PostgreSQL 18 | writer `db.r8g.4xlarge` × 1、reader 同型 × 2（別の AZ）。I/O-Optimized。大阪の Global Database のセカンダリに reader 同型 × 1 | 書き込みのピーク 約 6,000 行/秒、9 時のタイマーのピーク（[capacity.md](capacity.md) の 2 節） |
| RDS Proxy | 使わない | `SET LOCAL` のテナントのコンテキストで接続が固定される（Slack・Auth0 と同じ） |
| ElastiCache（Valkey） | `cache.r7g.large`、クラスタモード 2 シャード × （プライマリ 1＋レプリカ 1） | 辞書・ACL のコンパイル済みのキャッシュ、レート制限、レポートの結果 |
| OpenSearch Service | データ `r7g.xlarge.search` × 3（3 AZ）、gp3 各 300 GB。専用マスター `m7g.large.search` × 3 | 主 約 140 GB、レプリカ 1（[search.md](search.md) の 5.3 節） |
| app | 2 vCPU / 4 GB × 12（ピーク）、最小 6、最大 40 | API のピーク 1,000 件/秒（セルあたり） |
| engine | 2 vCPU / 4 GB × 6（ピーク）、最小 3、最大 24 | 9 時のタイマーのピーク |
| ingest、notifier、indexer、relay | 1 vCPU / 2 GB × 計 14（ピーク）、最大 50 | |
| notifier-egress | Lambda の関数 3 つ。同時実行の予約は 100 ずつ | 2.4 節 |
| SQS | 標準のキュー＋DLQ。キューごと | |
| NAT ゲートウェイ | private × 3、egress × 3（東京）。大阪は各 1 | |
| 大阪（ウォームスタンバイ） | 各サービスを最小 1 タスク（engine・app は 2）、`notifier-egress` の関数（予約は東京と同じ）、Aurora のセカンダリに reader 1 台、Valkey は小さい別のクラスタ、OpenSearch は `r7g.large.search` × 2（空） | 6.3 節 |

コントロールプレーン（control）は、Aurora `db.r8g.large` の writer＋reader（大阪に Global Database のセカンダリ）、ECS の小さなサービス。mail-ingress は SES の受信、一時バケット、`mail-router`（0.5 vCPU × 2）。staging は同じ構成を最小の台数で持ち、負荷試験のときだけ本番と同じ台数に広げる。dev は夜間と週末に止める。

## 6. バックアップと災害復旧（[ADR-0057](../decisions/0057-disaster-recovery-per-cell.md)）

### 6.1 バックアップ

| 対象 | 方法 | 保持 |
| --- | --- | --- |
| Aurora（セル・コントロールプレーン） | 自動バックアップ（PITR）＋ AWS Backup の連続バックアップ。Vault Lock | 35 日（[ADR-0053](../decisions/0053-data-retention-and-deletion.md)） |
| S3（添付・原本） | バージョニング＋大阪へのレプリケーション | 保持期間（[security.md](security.md) の 9 節） |
| 監査のハッシュチェーン、プラットフォームの監査 | log-archive（Object Lock） | 7 年 |
| OpenSearch | 自動のスナップショット（サービスの既定）。復旧は DB からの作り直しを正とする | サービスの既定 |
| Valkey、SQS | バックアップしない | 失ってよい。SQS は outbox から作り直す（送信済みの印を外して再送する。6.4 節） |

### 6.2 AZ の障害（NFR-007：RPO 0、RTO 5 分）

| 部品 | 動き | 目安 |
| --- | --- | --- |
| Aurora | 別の AZ の reader（A を優先）へ自動でフェイルオーバー。コミット済みのデータは失わない | 通常 60 秒未満（Auth0 の infrastructure.md の 6.2 節で確認した AWS の文書による） |
| フェイルオーバーの間 | 保存は 503。タイマーの発火は止まり、復旧後に期限の古い順に発火する。SLA の `breached_at` は期限時刻なので、遅れても違反の時刻は正しい | 数十秒 |
| ECS | 残る AZ でタスクを起動し直す。平常時の使用率を 2/3 以下に保つ | 数分 |
| OpenSearch | 3 AZ のレプリカで続ける | — |
| Valkey | レプリカの昇格。その間、キャッシュは DB から作る | 数十秒 |

### 6.3 リージョン障害（NFR-008：RPO 1 分、RTO 1 時間。S2 で RTO 15 分）

- S1 から、**セルごとに**大阪にウォームスタンバイを持つ。コントロールプレーンと mail-ingress も同じ。
- **切り替えは人が判断する**（インシデントコマンダーが判断し、Ops の責任者が承認する）。手順は [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)。

| 部品 | 大阪に常に置くもの | 切り替え後 |
| --- | --- | --- |
| Aurora | Global Database のセカンダリ（reader 1 台） | 昇格（東京が生きていれば switchover で RPO 0、応答しなければ `--allow-data-loss` の failover）。writer の後に reader を追加する |
| ECS | 各サービスの最小のタスク | 台数を東京の平常に上げる（Fargate のクォータを大阪でも東京と同じにしておく） |
| S3 | レプリケーションの先のバケット | そのまま使う |
| OpenSearch | 空の小さなドメイン | ノードを増やし、`kb`・`catalog` を先に、`task`・`ci`・`record` を後から DB で作り直す（[search.md](search.md) の 9 節）。東京へ戻すときも、残っていた索引を使わず空から作り直す |
| Valkey | 空の小さなクラスタ | 空から使う。東京へ戻すときも空にしてから使う |
| SES の受信 | mail-ingress の大阪の受信規則とバケット | MX を大阪へ切り替える（Route 53 の重み付け。TTL 300 秒） |
| SES の送信 | 大阪のセルのアカウントの送信設定（DKIM を含む） | 送信の設定を大阪へ |
| ルーター | エッジ（グローバル）。セルのオリジンに大阪の ALB を登録済み | KeyValueStore の値は変えず、セルのオリジンの定義を大阪に向ける（`active_region`） |
| KMS | マルチリージョンの鍵のレプリカ | そのまま使う |

- 事実：Aurora Global Database の計画外のフェイルオーバーの RPO は通常は秒の単位で、レプリケーション遅延の分を失う。switchover は RPO 0（Auth0 の [infrastructure.md](../../../auth0/docs/architecture/infrastructure.md) の 6.3 節で 2026-09-27 に確認した AWS の文書による）。
- `AuroraGlobalDBRPOLag` が 10 秒を超えたら呼び出す（[observability.md](observability.md)）。

### 6.4 失った範囲の扱い

切り替え後、東京で最後の数秒〜1 分にコミットした書き込みを失う。

| 失ったもの | 起きること | 回復 |
| --- | --- | --- |
| 受信のメールから作ったレコード・追記 | レコードがない | **S3 の原本から取り込み直す。** 大阪へ複製済みの受信の原本のうち、`inbound_email` に行のないものをすべて、Ingest に流し直す。`(tenant_id, ses_message_id)` の一意で、大阪にすでにあるものは飛ばす（[ADR-0034](../decisions/0034-inbound-email-threading-and-sender-trust.md)）。東京にだけ残った原本は、東京が戻ってから取り込む |
| 画面・API での作成・更新 | 失う | テナントへ告知する（時刻の範囲を示す）。API のクライアントは冪等キーで再送できる（キーの行も失っているので、2 回目は新規として処理される） |
| 承認の回答 | 回答の前に戻る | 承認者に「もう一度回答してください」を通知する（承認の行のバージョンで 1 回だけ反映されるので二重にならない） |
| タイマーの発火（SLA の警告・違反、フローのステップ） | 発火の前に戻る | 大阪でもう一度発火する。違反の通知が 2 回届きうる（通知の一意の行も失っているため）。告知に含める |
| キューに入っていたイベント（通知、Webhook、索引への反映） | DB には送信済みの印があるのに、届いていない | outbox の印を外して再送する。範囲は、東京のキューの最も古いメッセージの経過時間（分からなければ 1 時間）。受け手は同じイベントを 1 回だけ扱う |
| 番号の取得 | 数の行が戻り、同じ番号をもう一度渡しうる | 書き込みを始める前に、すべての数を 10 万進める（欠番になる） |
| 送ったメール・Webhook | 送ったが記録がない | 同じイベントで再送うる（受け手の冪等に頼る。Webhook の配達の ID は同じイベントから作るので同じ） |
| 監査のハッシュチェーン | その日の行が失われた範囲で、東京のチェーン（S3 に置いた日の分）と大阪の DB が合わない | その日のチェーンの検証に「DR による欠落」の注記を追加する（プラットフォームの監査に範囲を残す）。改ざんと区別する |

- S3 のレプリケーション遅延の分の原本（未複製）は、大阪で取り込み直せない。顧客のメールサーバーの再送（SMTP の一時的な失敗）で届き直すものもある。S3 のレプリケーションの時間の保証（RTC）を使うかは、費用と一緒に E12 で決める（持ち越し）。

### 6.5 大阪の待機の構成の確認

| 確認 | 頻度 |
| --- | --- |
| 大阪の ALB へ直接の合成監視（監視用テナント） | 1 分 |
| 大阪の Terraform の plan に差分がない | 日次 |
| KMS のレプリカ、ECR・Secrets Manager のレプリカの同期 | 日次 |
| Fargate・OpenSearch・SES のクォータが大阪でも東京と同じ | 月次 |
| 索引の作り直しの時間（staging の大阪で） | 四半期の訓練 |

## 7. CI/CD と Terraform（[ADR-0058](../decisions/0058-terraform-layout-stages-and-cost.md)）

### 7.1 CI/CD

他の題材と同じ（GitHub Actions、OIDC、1 回ビルドして同じイメージを昇格させる、prod は Ops の承認）。この題材に固有の点（セルごとの段階的なデプロイ、リリース前の全テナントのメタデータのコンパイルの検査）は [delivery.md](delivery.md)。

```
main へのマージ ─▶ ビルド ─▶ shared の ECR ─▶ dev ─▶ staging（E2E・障害注入・k6）
  ─▶ prod：control ─▶ cell-s01（カナリアのセル）─▶ cell-s02 ─▶ 専用セル（Ops の承認を各段階で）
```

### 7.2 Terraform の配置

開発リポジトリの `infra/` に置く。状態ファイルは shared のバケット（東京、大阪へレプリケーション）。

| ルートモジュール | 中身 | 変更の承認 |
| --- | --- | --- |
| `org/` | Organizations、SCP、Identity Center、アカウントの作成（セルのアカウントを含む） | Ops の責任者＋セキュリティ担当 |
| `security/` | GuardDuty、Security Hub、Config、log-archive | 同上 |
| `global/edge` | CloudFront の配信、WAF、ACM、ルーターの関数、KeyValueStore（中身はコントロールプレーンが書く。Terraform は入れ物だけ）、変数 `active_region`（セルごと） | Ops（WAF とルーターの関数は `security:sensitive`） |
| `global/dns` | Route 53（`in`・`notify`・`cdn`・`status`） | Ops |
| `control/{region}` | コントロールプレーン | Ops |
| `mail-ingress/{region}` | SES の受信、一時バケット、`mail-router` | Ops |
| `cell/{cell_id}/{region}` | **セルのモジュール 1 つ**（VPC、Aurora、Valkey、OpenSearch、S3、SQS、SES の送信、KMS、ECS、Lambda）。変数：セルの種類（共有・専用）と大きさ | Ops。KMS・IAM は `security:sensitive`。状態を持つリソースの削除・置き換えは CI で拒否 |

- **セルの一覧は 1 か所に持つ。** `infra/cells.yaml`（セルの ID、種類、大きさ、アカウント、プライマリのリージョン）から、`cell/*` のルートモジュールの実体を作る。コントロールプレーンの台帳のセルの一覧と、CI で突き合わせる。
- plan のポリシー検査（OPA・Checkov）：isolated のサブネットの経路表に NAT・IGW がない、egress のサブネットから VPC エンドポイント・isolated への経路がない、`notifier-egress` の `lambda:InvokeFunction` を、2.4 節の表の呼び出す側以外に与えない、`tenant-secrets` の鍵の `Decrypt` を決めたタスクのロール以外に与えない、Aurora の暗号化と削除の保護、S3 のパブリックアクセスのブロック、OpenSearch のドメインが VPC の中。

## 8. 環境とデータ

| 環境 | 目的 | データ |
| --- | --- | --- |
| local | 開発、エージェントの確認ループ | seed（本物の個人情報を使わない。[AGENTS.md](../../AGENTS.md)） |
| dev | 結合の確認 | seed |
| staging | リリース前の確認、負荷・障害試験、DR の訓練、セルの移動の訓練 | 生成データ（テナント 300、社員 100 万相当、`task` 7,000 万行） |
| prod | 本番 | 本番。サブプロダクションのテナント（テナントの `environment`）も本番の基盤に置く（[ADR-0002](../decisions/0002-tenancy-and-isolation.md)） |

- 本番のデータを本番のアカウントの外に出さない。匿名化したコピーも作らない。
- 合成監視のために、各セルに社内の監視用テナントを置く（[observability.md](observability.md) の 6 節）。

## 9. 段階を上げる基準（[ADR-0058](../decisions/0058-terraform-layout-stages-and-cost.md)）

次のどれかに当たり、戻らない見込みになったら、次の段階への移行を始める。

| 指標 | 新しい共有セルを追加する目安 | S1 → S2 を始める目安 |
| --- | --- | --- |
| セルの Aurora の writer の CPU（ピークの p95） | 60% を超える、または 1 段上げても 6 か月もたない | 最大のクラスでも 60% を超える見込み |
| セルのタイマーの遅れ（優先度 0 の p99） | 9 時のピークで 30 秒を超える | — |
| セルのテナントの数 | 200（初期見積もり。E12 の負荷試験で決める） | — |
| 1 テナントの占有 | 1 テナントがセルの書き込みの 30% を超え続ける | 専用セルが必要な大口の契約の見込み |
| レポートの reader B | [reports.md](reports.md) の 4.3 節の基準 | 分析の専用クラスタへ |
| `task` の表 | 1 セルで 2 億行（vacuum と索引の大きさ。[ADR-0007](../decisions/0007-physical-layout-and-extension-index.md)） | パーティションの分け方の見直し |
| リージョンの切り替え | — | RTO 1 時間を、大口のテナントが契約で許さない（S2 は 15 分） |
| KeyValueStore・配信のオリジンの数 | 上限の 70% | セルの群ごとに配信を分ける（S3 の準備） |

- セルを追加するのは、Terraform の `cells.yaml` に 1 行を足し、新しいテナントの割り当ての先に加えることで行う。既存のテナントを動かすのは、偏りがあるときだけ（4.2 節の移動）。

## 10. コストの概算（S1、本番、1 か月）

**大まかな見積もりである。** ±50% の幅。データ転送、ログの量、サポートプラン、税は含めない。東京の単価は AWS の Price List API で 2026-09-28 に確認した値（オンデマンド）：Aurora PostgreSQL I/O-Optimized `db.r8g.4xlarge` 1 時間 3.464 USD、`db.r8g.2xlarge` 1.732 USD、OpenSearch `r7g.xlarge.search` 0.429 USD・`r7g.large.search` 0.214 USD・`m7g.large.search` 0.175 USD、gp3 1 GB 月 0.1464 USD、ElastiCache Valkey `cache.r7g.large` 0.2104 USD、Fargate ARM vCPU 1 時間 0.04045 USD・メモリ 1 GB 1 時間 0.00442 USD（[AWS Price List API](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/ap-northeast-1/index.json) ほか同じ形の AmazonES・AmazonElastiCache・AmazonECS の東京の価格表）。大阪の単価も同じ API で確認し、東京とほぼ同じ（`db.r8g.4xlarge` 3.456 USD、`r7g.xlarge.search` 0.42894 USD、`cache.r7g.large` Valkey 0.2103 USD、gp3 0.1464 USD、Fargate ARM は同じ）なので、同じ単価と置いた。SES（東京）は送信 受け手 1 件 0.0001 USD、添付 1 GB 0.12 USD、受信 1 通 0.0001 USD ＋ 256 KB ごとに 0.00009 USD。GuardDuty の S3 のマルウェアの保護（東京）は、検査 1 GB 0.1185 USD（1 GB を超えた分）と、オブジェクト 1 件 0.000282 USD（どれも AmazonSES・AmazonGuardDuty の東京の価格表、2026-09-28 に確認）。CloudFront・WAF・NAT の単価は確認していない（未検証。E12 `cost-baseline` で請求の実績に置き換える）。

| 項目 | 月額（USD、概算） |
| --- | --- |
| Aurora（セル 2 つ × 東京 r8g.4xlarge × 3＋大阪 × 1、I/O-Optimized、Global Database の複製とストレージ） | 23,000 |
| Aurora（コントロールプレーン：r8g.large × 2＋大阪 × 1） | 1,000 |
| OpenSearch（セル 2 つ × データ 3＋マスター 3＋gp3、大阪の小さなドメイン） | 3,500 |
| ElastiCache（セル 2 つ × 4 ノード、大阪の小さなクラスタ） | 1,500 |
| ECS Fargate（東京 平均 約 90 vCPU、大阪の待機 約 15 vCPU、コントロールプレーン・mail-router） | 3,800 |
| SES（送信 月 約 3,000 万通、受信） | 3,000 |
| CloudFront、WAF、ALB、データ転送 | 3,000 |
| NAT ゲートウェイ、Network Firewall（セル 2 つ × 東京と大阪） | 4,000 |
| S3（添付・原本の増加、レプリケーション）、バックアップ、log-archive | 1,500 |
| 可観測性（ログ、メトリクス、トレース、Grafana） | 3,000 |
| GuardDuty（S3 のマルウェアの保護を含む）、Security Hub、Inspector、Config、CloudTrail | 1,500 |
| KMS、Secrets Manager、Private CA | 800 |
| **本番の合計** | **約 50,000** |
| staging・dev・shared・edge・security | 約 8,000 |

- 最も大きいのは Aurora（約半分）。Savings Plans とリザーブドインスタンスで 20〜30% 下げられる。
- 費用は、アカウント（セル）とタグ（`cell`、`service`、`env`）ごとに毎月見る。テナントごとの費用の配分は、セルの費用をテナントの要求の重み（[api-and-integrations.md](api-and-integrations.md) の 7.1 節）とレコードの数で按分する（課金の集計。コントロールプレーン）。
- 専用セルの最小構成は、月 約 8,000〜10,000 USD（初期見積もり）。専用セルの料金の下限の材料にする（PM）。

## 11. Epic との対応

| Epic | Story の候補 |
| --- | --- |
| E1 | `accounts-and-scp`、`cell-terraform-module`、`edge-router-kvs`（3.1 節）、`control-plane-ledger`、`mail-ingress-router`（2.3 節）、`osaka-warm-standby-skeleton`、`opensearch-domain-per-cell`（search と一緒に）、`ses-inbound-infrastructure`（notifications-and-email-ingest と一緒に） |
| E12 | `tenant-cell-move-drill`（4.2 節）、`dr-failover-drill`（6.3・6.4 節）、`dedicated-cell-provisioning`（4.1 節）、`quota-increases`、`cost-baseline` |

## 12. 未解決の問い

### 決定（2026-09-28、既定案）

- **セルごとにアカウントを分ける（共有セルも）**（1 節、ADR-0055）。
- **ルーターは CloudFront Functions と KeyValueStore**（3.1 節）。
- **セルの App はテナントを解決し直し、別のセルのテナントは 421**（3.1 節）。
- **メールの受信は共有の入口と `mail-router`、専用セルは専用受信のサブドメイン**（2.3 節）。
- **専用セルは同じ形のセル**（4.1 節、ADR-0056）。
- **DR はセルごとの大阪のウォームスタンバイ、索引は作り直し、失ったメールは原本から取り込み直す**（6 節、ADR-0057）。
- **Terraform はセルのモジュール 1 つと `cells.yaml`**（7.2 節、ADR-0058）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| KeyValueStore の書き込みがエッジに届くまでの時間（上限値は 2026-09-28 に AWS の文書で確認した。3.1 節） | E1 `edge-router-kvs` の試験で計測する |
| SES の受信規則の数の上限と、受け手ごとの振り分けの代わりの形 | 済み（2026-09-28。規則の集合に 200 までで引き上げられないので、2.3 節の共有の入口と `mail-router` の形にした） |
| 1 セルのテナント数の上限 | E12 の負荷試験 |
| S3 のレプリケーションの時間の保証（RTC）を使うか | E12 の DR の訓練と費用 |
| 専用セルの顧客の管理する鍵 | S2 の前（[security.md](security.md)） |
| カスタムドメイン | 顧客の要望を見て |
| RTO 15 分（S2）の自動切り替え | S2 の前 |

## 13. quality.md・runbooks・data-model への項目

### quality.md

- セルごとの可用性（NFR-006）と、セル間の差。
- ルーターの 404・421 の件数（421 はテナントの移動の間だけのはず）。
- `AuroraGlobalDBRPOLag` の p99。
- DR の訓練結果（RTO・RPO の実測、索引の作り直しの時間）。
- セルの移動の訓練の書き込みの停止の時間。

### runbooks

- [disaster-recovery.md](../runbooks/disaster-recovery.md)：AZ・リージョン障害、失った範囲の取り込み直し、訓練。
- [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)：セルごとのデプロイとロールバック。
- `tenant-cell-move.md`：4.2 節の移動の手順（E12）。
- `router-mapping-mismatch.md`：ルーターの対応表とコントロールプレーンの台帳の食い違い（421 の急増）の確認方法。
- `mail-ingress-backlog.md`：`mail-router` の滞留と、解決できない受け手の急増。

### data-model（索引への追加の提案）

| 置き場所 | 中身 |
| --- | --- |
| コントロールプレーンの Aurora `tenant_registry`（テナント、ホスト名、環境、セル、状態）、`inbound_address`（受信のアドレス → テナント）、`cell`（セルの一覧） | 1・3 節。セルの DB ではなくコントロールプレーンに置く。RLS の外（テナントの台帳そのもの） |
| CloudFront KeyValueStore（ホスト名 → セル） | 3.1 節。コントロールプレーンが書くコピー |
| コントロールプレーン `tenant_move_run` | 4.2 節 |
| mail-ingress の S3 の一時バケット（1 日） | 2.3 節 |
