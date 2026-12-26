# Roadmap: Gmail

## 進め方の原則

- **最初に walking skeleton を通す。** E1・E2・E4・E5・E8 の最小の部分で、外部の MTA → `mx-edge` → スプール → `inbound-pipeline` → `mailstore` → change log → JMAP → Web の受信箱をエンドツーエンドで通し、検証環境で外部の MTA から送ったメールが Web に出て、返信が外部に届くところまで作ってから、機能を広げる。確定後の 250、配送の冪等、`mailstore` だけの書き込みと change log、FORCE RLS、監視用メールは、最初から本物の形で作る。後から追加すると直せないため。
- **PoC を先に済ませる。** 次の PoC は、それぞれの Epic の Story の spec を承認する前に結果を記録する。
  - E2 の前：受信と送信の 1 台あたりの量、BYOIP の手続きの時間（`mx-throughput-poc`）。
  - E4 の前：MIME の解析のライブラリの選定（`mime-parser-poc`）、blob のパックと圧縮と費用（`blob-pack-poc`）、メールボックスのシャードの大きさ（`mailbox-shard-poc`）。
  - E6 の前：内容の分類器の形と推論の遅れ（`spam-classifier-poc`）、配った後の対処に使う索引の大きさと置き場所（`post-delivery-index-poc`）。
  - E10 の前：日本語の索引の 2-gram と形態素（`search-index-poc`）。
- **送信の IP を早くウォームアップする。** 外部への送信の到達は、IP のレピュテーションが育つまで時間がかかる。E7 の前でも、E1 で IP を取得し、監視用メールの少ない量から送り始める。
- **規則は 1 つのコードに。** SMTP の時点の判定は `crates/smtp-server`、認証は `crates/mailauth`、選別の統合は `crates/filter`、メールボックスの状態は `crates/mailstore`、スレッドは `crates/threading`、検索とフィルターの条件は `crates/search-lang` にだけ書く。
- **契約を先に固定する。** SMTP の時点の判定の決定表、blob とフレームの形式、change log の形、JMAP の拡張、IMAP のメールボックスの対応と UID の規則、スレッドの統合規則と件名の正規化、ラベルの排他の規則、データの区分（C1〜C3）は、人間がレビューして確定する。エージェントは勝手に変えない。
- **法務の確認待ちの Story は、spec を承認しない。** 設計と、法務によらない Story は進めてよい（[intent.md](intent.md) の「法務の確認待ち」L1〜L10）。下の表で「法務：L*」と書いた Story が当たる。
- **選別はシャドー評価から出す。** 規則とモデルは、評価セットの合否を通した後、本番でシャドー判定を経てから、段階的に判定に使う。

## Epic

PM が持つ。変更の一覧はここに書かず、各変更の `spec.md` の frontmatter（`epic`）から集計する（[process.md](../../../docs/process.md) の「粒度」）。各 Epic の品質の重点と合否基準は [quality.md](quality.md) の 5 節にある。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS・Terraform・CI（Rust と TypeScript、ファジングとモデルの枠）、BYOIP とネットワーク、Aurora（directory とシャード）と RLS、S3・SQS、ECS（Fargate と EC2）、フラグ、観測と監視用メール、監査ログ、大阪の最小構成 | 設計中 |
| E2 受信の SMTP | `mx-edge`、接続のレピュテーションと速さ、宛先の確認、SMTP の時点の判定、スプールと待ち行列、STARTTLS・MTA-STS・TLS-RPT、大阪の副 MX | 未着手（前に MX の PoC） |
| E3 送信者の認証 | SPF・DKIM・DMARC・ARC の検査、`Authentication-Results`、DKIM の署名と鍵、ARC シール、DMARC の集計の報告 | 未着手 |
| E4 メールの保存 | MIME の解析と上限、日本の文字コード、blob とパック、圧縮と暗号化、`mailstore` の配送、参照と GC、容量、消去 | 未着手（前に MIME・blob・シャードの PoC。消去の期限は法務：L6） |
| E5 ラベルとスレッド | システムと利用者のラベル、排他、アーカイブ、ミュート、スヌーズ、スレッド化 | 未着手 |
| E6 迷惑メールの選別 | 規則、レピュテーション、分類器、添付と URL の検査、利用者の報告、隔離、評価の枠、シャドー判定 | 未着手（前に分類器の PoC。既定の有効化は法務：L1、共有は法務：L10） |
| E7 送信の SMTP とレピュテーション | `outbound-gate`、`mta-out`、IP プールとウォームアップ、速さの調整、再試行、DSN、フィードバックループ、送信の上限、乗っ取りの検知 | 未着手（送信の選別は法務：L1、停止の範囲は法務：L2） |
| E8 同期の API とプッシュ | change log、JMAP（Core・Mail・Submission）と拡張、EventSource・WebSocket、モバイルのプッシュの経路 | 未着手 |
| E9 Web のクライアント | 受信箱、スレッド、作成、元に戻す送信、予約送信、ラベル、設定、HTML メールの安全な描画、外部画像の代理、配信停止のボタン | 未着手（画面の合わせ方は法務：L9、配信停止は法務：L2、画面の計測は法務：L8） |
| E10 検索 | 検索の文法と IR、索引、`search-node`、状態のビットマップ、候補 | 未着手（前に索引の PoC。演算子の確定は法務：L9、索引は法務：L1） |
| E11 IMAP と submission | IMAP4rev2、CONDSTORE・QRESYNC、IDLE、OBJECTID、SMTP の submission、OAuth の SASL | 未着手 |
| E12 フィルター・転送・自動化 | フィルター、確認付きの転送（SRS・ARC）、不在通知、スヌーズ | 未着手 |
| E13 アカウントと安全 | 作成、サインイン（パスキー、2 段階）、セッション、回復、乗っ取りの検知と対応、第三者のアプリの OAuth | 未着手（回復の SMS は法務：L3） |
| E14 組織 | 組織と組織単位、独自ドメイン、別名とグループ、配送の規則、管理の役割と監査、SSO | 未着手（契約は法務：L7） |
| E15 保持と eDiscovery | 保持の規則、保留、横断の検索と書き出し、捜査機関への対応の枠 | 未着手（法務：L4・L6） |
| E16 モバイルアプリ | iOS・Android、オフラインの読み書き、プッシュ、通知 | 未着手（プッシュの本文は法務：L3・L5、計測は法務：L8） |
| E17 本番の準備と GA の判定 | 負荷試験、到達性の試験、DR の訓練、外部のペンテスト、GA の判定 | 未着手（GA の判定は法務：L1〜L7） |
| E18 POP3 と取り込み（MVP の後） | POP3、他社のアカウントからのメールの取り込み | 未着手（MVP の後） |
| E19 S/MIME（MVP の後） | 組織向けの S/MIME の署名の検証と表示、署名と暗号化 | 未着手（MVP の後） |
| E20 添付の動的な解析（MVP の後） | サンドボックスでの実行、添付の中身の文字の抽出と検索 | 未着手（MVP の後。法務：L1） |
| E21 BIMI と送信の DANE（MVP の後） | BIMI のロゴの表示、送信の DANE | 未着手（MVP の後） |
| E22 受信箱の分類と重要の自動判定（MVP の後） | 受信箱のタブ、重要の自動判定 | 未着手（MVP の後。法務：L1） |
| E23 誤送信の対策（MVP の後） | 外部宛先の確認、送信の保留、組織の SMTP のリレー | 未着手（MVP の後） |
| E24 公開の REST API と送信者向けの画面（MVP の後） | 第三者向けの REST API、外部の送信者向けのレピュテーションの画面 | 未着手（MVP の後） |
| E25 海外のリージョン（MVP の後） | アカウントをリージョンに固定する、リージョンごとのセル | 未着手（MVP の後。法務：L5） |

E1〜E17 が MVP（S1）。領域の文書の「Story の候補」は、この番号で書く。

## Story

各 Story は、着手するときに `changes/YYMMDD-<slug>/` として起票する。ここは計画で、進み具合は各変更の `spec.md` の frontmatter で見る。順序は Epic の中での目安で、依存があるものを先に置いた。領域の文書（[architecture/README.md](architecture/README.md) の 7 節）を書くときに、各領域の「Story の候補」で直す。

### E1 基盤

| Story | 内容 |
| --- | --- |
| `dev-repo-bootstrap` | Gmail の再構築の開発リポジトリを作り、`changes/`・`specs/`・開発向けの `AGENTS.md`、CODEOWNERS（`crates/smtp-server`・`mailauth`・`filter`・`mailstore`・`threading` はテックリード）を置く（リポジトリ共通の ADR-0005） |
| `aws-accounts-and-network` | アカウント（本番、検証、報告のサンプルと学習の別のアカウント、監視の別のアカウント）、SCP、VPC。データの所在の約束は法務：L5 |
| `ip-ranges-and-byoip` | IP の範囲の取得、BYOIP、逆引き、ポート 25 の送信の制限の解除の申請、IP のウォームアップの開始（ADR-0001） |
| `edge-and-endpoints` | NLB（25・465・587・993）、CloudFront・WAF、ドメイン（`mx`・`smtp`・`imap`・`jmap`・`app.<brand>.<domain>`、`<brand>usercontent.<domain>`）、TLS |
| `ecs-fargate-and-ec2-capacity` | Fargate のサービスと、EC2（固定の IP、NVMe）のキャパシティープロバイダー |
| `terraform-root-modules` | ルートモジュールとポリシー検査 |
| `aurora-directory-and-rls` | directory のクラスタ、RLS、`SET LOCAL app.tenant_id`、RLS の外の表と、テナントをまたぐ経路の許可リスト（ADR-0007） |
| `mailbox-shards-baseline` | メールボックスのシャードの作成の自動化、シャードの割り当て、RLS（`app.account_id`）（ADR-0007） |
| `s3-sqs-baseline` | スプール・blob・索引のバケット、SSE-KMS、ライフサイクル、大阪への CRR と RTC、SQS の配送の待ち行列 |
| `ci-pipeline-baseline` | PR のゲート、Rust と TypeScript、ファジングの夜間、モデルの枠、テストの緩和の検出、依存の禁止リスト（ADR-0001） |
| `flags-appconfig` | `release.*`・`ops.*` のフラグ |
| `observability-and-mail-canary` | 観測の経路、外部の監視用アカウントとの送受の骨格（quality.md の 2.2.1 節 K） |
| `audit-log-table-and-archive` | 監査ログの表と、S3 の Object Lock へのコピー |
| `osaka-warm-standby` | 大阪の最小構成、Aurora Global Database、CRR の遅れの監視、大阪の鍵の毎日の確認 |
| `deploy-pipeline` | ゲート、カナリア、自動ロールバック、大阪のバージョンの揃え（4.1、4.3 節）（[delivery.md](architecture/delivery.md)） |
| `format-registry` | 形式の登録簿、テストベクトル、読み取り側の行き渡りのゲート（5.2 節）（[delivery.md](architecture/delivery.md)） |
| `shard-migrator` | 波、バージョンの記録、オンラインの DDL、埋め戻し（5.3 節）（[delivery.md](architecture/delivery.md)） |
| `telemetry-content-guard` | 属性の許可リスト、ビルドの検査、ログの走査（2.1、2.4 節）（[observability.md](architecture/observability.md)） |
| `kms-and-key-hierarchy` | KMS の用途ごとの鍵（DB の値に使う 3 つはマルチリージョン）、TRK、日ごとの KEK、索引の鍵、鍵を扱うタスクの保護（5 節）（[security.md](architecture/security.md)） |
| `iam-and-operator-access` | 人のロール、昇格の手順、DB のロールの一覧と CI の照合（6、7 節）（[security.md](architecture/security.md)） |
| `supply-chain-baseline` | 依存の許可リスト、SBOM、署名（10 節）（[security.md](architecture/security.md)） |

### E2 受信の SMTP

| Story | 内容 |
| --- | --- |
| `mx-throughput-poc` | PoC：`mx-edge`・`mta-out` の 1 台あたりの接続とメッセージ数、BYOIP の手続きの時間 |
| `smtp-server-core` | SMTP のステートマシン、EHLO・STARTTLS・PIPELINING・SIZE・8BITMIME・SMTPUTF8・CHUNKING、上限 |
| `connection-reputation-and-limits` | 接続のレピュテーション、IP・/24・ASN ごとの速さ、一時的な絞り（ADR-0002） |
| `recipient-validation` | 宛先の解決のキャッシュ、宛先がない・停止・容量超過の応答 |
| `end-of-data-checks` | DATA の終わりの同期的な検査と予算、決定表（ADR-0002） |
| `spool-and-delivery-queue` | スプールと SQS の確定後の 250、配送の待ち行列の 2 つの層、終わりの印のバッチ、掃除ジョブ、配り終えていないスプールの保留、重複の抑え（ADR-0002、ADR-0011） |
| `mta-sts-and-tls-rpt-inbound` | 本システムのドメインの MTA-STS の公開、TLS-RPT の受け取り |
| `osaka-secondary-mx` | 大阪の副 MX（受け付けてため、東京の再開後に配る） |
| `smtp-peer-sim` | SMTP の相手のシミュレーターと、受信の全場面（quality.md の 2.2.1 節 B） |
| `mx-drain` | `mx-edge` のライフサイクルフックと排出（4.2 節）（[delivery.md](architecture/delivery.md)） |
| `system-addresses-and-report-routing` | システムのあて先と DSN の解析の渡し（13 節）（[inbound-smtp.md](architecture/inbound-smtp.md)） |
| `inbound-sli` | 受け付けと SMTP の応答の計測、欠落の検出（3.4、4 節）（[observability.md](architecture/observability.md)） |

### E3 送信者の認証

| Story | 内容 |
| --- | --- |
| `spf-evaluation` | SPF の評価（RFC 7208）、照会の上限、マクロ |
| `dkim-verify` | DKIM の検証（RSA、Ed25519）、正規化、`Authentication-Results` |
| `dmarc-evaluation` | DMARC の評価、組織ドメインの決め方、方針の適用方法 |
| `arc-verify-and-seal` | ARC の検査とシール |
| `dkim-signing-and-key-rotation` | 本システムのドメインと組織のドメインの DKIM の署名、鍵の作成と交換、セレクター |
| `dmarc-reports` | DMARC の集計の報告の送信（受信側）と受け取り（本システムと組織のドメイン） |
| `auth-test-vectors-and-interop` | テストベクトルと、外部の実装との相互の検証（quality.md の 2.2.1 節 C） |
| `bulk-sender-requirements` | 大量の送信者のカウントと欠落の特徴（11 節）（[sender-authentication.md](architecture/sender-authentication.md)） |

### E4 メールの保存

| Story | 内容 |
| --- | --- |
| `mime-parser-poc` | PoC：MIME の解析のライブラリの選定（壊れた日本語のメール、入れ子、ファジングの耐性） |
| `blob-pack-poc` | PoC：パックの大きさ、zstd の水準と辞書、S3 のリクエストの費用 |
| `mailbox-shard-poc` | PoC：1 つのシャードあたりのアカウントの数、配送と同期の書き込み量 |
| `mime-parsing-and-limits` | MIME の解析と上限の層、パートのツリーの索引、文字コードの変換（日本の旧来の文字コード、機種依存の文字） |
| `blob-format-v1` | blob とフレームの形式、圧縮、blob ごとの鍵、テストベクトル（ADR-0003） |
| `mailstore-deliver` | 配送（blob の共有、プレフィックス、メタデータ、冪等）、`modseq` と change log と outbox |
| `blob-catalog-and-refcount` | blob のカタログのシャード、参照のカウント、鍵の破棄、GC（ADR-0003）。物理の消去期限は法務：L6 |
| `blob-packer` | 小さな blob のコンパクション、生きている割合の低いパックのコンパクション |
| `quota` | 容量のカウント、超過の応答、利用者への通知 |
| `mime-fuzzing` | MIME と文字コードのファジングと差分のファジング（quality.md の 2.2.1 節 A） |
| `shard-mover` | 移し替え（6.2 節）（[infrastructure.md](architecture/infrastructure.md)） |
| `charset-decoding-jp` | ラベルの表、推定、encoded-word の結合、RFC 2231、携帯のアドレス（6 節）（[message-parsing-and-storage.md](architecture/message-parsing-and-storage.md)） |
| `tenant-kek-hierarchy` | KEK と KMS、AES-KW、キャッシュ（7.2 節）（[message-parsing-and-storage.md](architecture/message-parsing-and-storage.md)） |
| `served-view-edits` | 配信形式、編集の表、範囲のリードレプリカ、後からの編集の世代（7.5 節）（[message-parsing-and-storage.md](architecture/message-parsing-and-storage.md)） |
| `crypto-erasure` | 鍵の破棄、KEK の破棄、TRK の破棄と `erasure_blocked`（5.3 節）（[security.md](architecture/security.md)） |

### E5 ラベルとスレッド

| Story | 内容 |
| --- | --- |
| `labels-and-exclusivity` | システムと利用者のラベル、排他の決定表、アーカイブ（ADR-0004） |
| `thread-ops-mute-snooze` | スレッドへの操作、ミュート、スヌーズ |
| `threading-v1` | スレッド化の規則、件名の正規化、仮のノード、統合（ADR-0005） |
| `threading-property-tests` | スレッド化のプロパティベーステスト（quality.md の 2.2.1 節 D） |
| `trash-and-spam-expiry` | ゴミ箱と迷惑メールフォルダーの 30 日の期限 |
| `label-rename-and-delete` | 名前の変更、バックグラウンドの消去（5.5 節）（[mailbox-model-labels-and-threads.md](architecture/mailbox-model-labels-and-threads.md)） |
| `label-and-thread-counts` | 件数の集計（7 節）（[mailbox-model-labels-and-threads.md](architecture/mailbox-model-labels-and-threads.md)） |

### E6 迷惑メールの選別

| Story | 内容 |
| --- | --- |
| `spam-classifier-poc` | PoC：分類器の形（勾配ブースティングと小さな言語モデル）、推論の遅れ、評価セットでの質 |
| `post-delivery-index-poc` | PoC：1 通あたりの URL・ドメイン・添付の数、受け手ごとに違う URL の割合、72 時間分の索引の大きさ。Valkey の別のクラスタと、S3 の特徴の記録を 10 分ごとに調べる形の費用と時間（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md) の 6.5 節） |
| `filter-pipeline-and-verdicts` | 多層パイプライン、判定と理由コード、データの区分の型（ADR-0008） |
| `rules-engine` | ルールエンジンと最初の規則の集合 |
| `reputation-service` | IP・ドメイン・URL・ハッシュのレピュテーション、外部のブロックリストの入力 |
| `content-classifier` | 分類器の推論（ONNX Runtime）、モデルのバージョン |
| `attachment-static-scan` | 添付の静的な検査（隔離したタスク）、既知のマルウェア停止 |
| `url-extraction-and-reputation` | URL の取り出しとレピュテーション、開くときの確認の API |
| `user-reports-and-consented-samples` | 迷惑メールの報告・迷惑メールではない、同意のある報告のサンプルの置き場所。範囲は法務：L1 |
| `filtering-consent-settings` | 選別の範囲の設定と示し方。既定の有効化は法務：L1 |
| `org-quarantine` | 組織の隔離と、管理者の確認と解除 |
| `filter-eval-and-shadow` | 評価の枠とシャドー判定（quality.md の 2.2.1 節 H） |
| `threat-intel-sharing` | 外部との脅威情報の共有。法務：L10 |
| `scanner-sandbox` | 監督と検査プロセス、seccomp と rlimit、定義更新の役（4.5 節）（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `malware-hash-list` | ハッシュ一覧の作成、`mx-edge` と `inbound-pipeline` への配布方法（4.2 節）（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `post-delivery-remediation` | 添付と URL の索引、配った後の対処（4.6・6.5 節）（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `filter-quality-monitoring` | 6 節の監視（[observability.md](architecture/observability.md)） |

### E7 送信の SMTP とレピュテーション

| Story | 内容 |
| --- | --- |
| `outbound-gate` | 送信依頼の解放、アカウントの送信上限、DKIM の署名、IP プールの選択 |
| `mta-out-queues-and-throttling` | 宛先のドメインごとの待ち行列と接続、速さの調整、MTA-STS の尊重、TLS-RPT の送信 |
| `retries-and-dsn` | 再試行とバックオフ、DSN の生成（RFC 3464） |
| `ip-pools-and-warmup` | プールの分け方とウォームアップの計画 |
| `feedback-loops-and-blocklist-monitoring` | 外部事業者のフィードバックループの登録と受け取り、ブロックリストの監視 |
| `outbound-content-filtering` | 送信の内容の選別。範囲は法務：L1 |
| `compromised-account-detection` | 送信の異常の検知、保留、本人への確認。停止の範囲は法務：L2 |
| `srs-for-forwarding` | 転送の SRS と、転送のプール |
| `mta-out-drain` | `mta-out` の排出と IP の移行（4.2 節）（[delivery.md](architecture/delivery.md)） |
| `deliverability-dashboard` | 5 節のダッシュボード（[observability.md](architecture/observability.md)） |
| `sending-limits` | ローリングウィンドウ、新しいアカウントの段階、短い時間の上限、超えたときの応答（10 節）（[outbound-smtp-and-reputation.md](architecture/outbound-smtp-and-reputation.md)） |

### E8 同期の API とプッシュ

| Story | 内容 |
| --- | --- |
| `change-log-and-modseq` | change log の形と保持、`modseq`（ADR-0006） |
| `jmap-core-and-mail` | JMAP の Core と Mail（`Email`・`Thread`・`Mailbox`・`*/changes`・`*/query`） |
| `jmap-submission` | `EmailSubmission`、FUTURERELEASE（`HOLDUNTIL`・`HOLDFOR`）、サーバーが追加するウィンドウと `<brand>:releaseAt`、取り消し（ADR-0041） |
| `jmap-extensions` | 本システムの拡張（スレッドへの操作、スヌーズ、ミュート、検索の文字列、配信停止） |
| `push-gateway` | EventSource・WebSocket のプッシュ、IMAP の IDLE への合図 |
| `mobile-push-pipeline` | APNs・FCM への送信の経路。本文の中身は法務：L3・L5 |
| `sync-convergence-sim` | 同期の収束のモデル（quality.md の 2.2.1 節 E） |
| `jmap-scope-enforcement` | DT-API-001 の判定（6 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `api-rate-limits` | JMAP の単位と GCRA、429 の形（7.1 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `push-subscriptions-webhook` | `PushSubscription`、確認、署名、バックオフ（8.2 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `jmap-mailbox-mapping` | メールボックス、役 `all`、非表示の所属、キーワード（6.1〜6.4 節）（[client-sync-and-protocols.md](architecture/client-sync-and-protocols.md)） |

### E9 Web のクライアント

| Story | 内容 |
| --- | --- |
| `web-shell-and-inbox` | 画面の骨格、受信箱、オフラインと楽観的更新。画面の合わせ方は法務：L9 |
| `thread-view-and-safe-html` | スレッドの表示、HTML メールの安全な描画（サンドボックスの iframe、CSS の制限） |
| `remote-image-proxy` | 外部画像の代理の取得（`<brand>usercontent.<domain>`） |
| `compose-and-drafts` | 作成、返信、転送、署名、下書きの自動保存、添付 |
| `undo-and-scheduled-send` | 元に戻す送信、予約送信 |
| `one-click-unsubscribe-button` | 配信停止のボタン。法務：L2 |
| `labels-and-settings-ui` | ラベル、設定、フォルダーの表示 |
| `ui-analytics` | 画面の計測。法務：L8 |
| `click-time-url-check` | `url-check` の API、先頭の集合の配布方法、Web の警告の画面（6.4 節）（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `external-image-proxy` | 画像の代理、再描画、キャッシュ、設定（7 節）。説明は法務：L8（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `one-click-unsubscribe` | 配信停止のボタンの条件と POST（10.1 節）。法務：L2（[sender-authentication.md](architecture/sender-authentication.md)） |
| `web-offline-and-optimistic` | IndexedDB、待ち行列、再投入（5 節）（[web-client.md](architecture/web-client.md)） |
| `click-time-link-check` | iframe の押下の受け渡しと、先頭のハッシュ確認（7.5 節。`url-check` は [attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)）（[web-client.md](architecture/web-client.md)） |
| `web-accessibility` | 一覧のキー操作、フォーカスの扱い、通知、表示の基準（WCAG 2.2 AA。11.1 節）（[web-client.md](architecture/web-client.md)） |

### E10 検索

| Story | 内容 |
| --- | --- |
| `search-index-poc` | PoC：2-gram と形態素、索引の大きさ、順位の質 |
| `search-language-and-ir` | 検索の文法と IR、WASM、演算子の決定表。演算子の確定は法務：L9 |
| `search-indexer-and-segments` | 索引の作成、セグメント、統合（ADR-0009）。索引の作成は法務：L1 |
| `search-node-and-placement` | `search-node` の受け持ちとコピー、NVMe のキャッシュ |
| `state-bitmaps` | 状態のビットマップと change log の追いつき |
| `search-reference-compare` | 参照実装との一致（quality.md の 2.2.1 節 I） |
| `search-analyzer-v1` | 正規化、CJK の 2-gram と 1-gram、アドレス（4 節）（[search.md](architecture/search.md)） |
| `search-suggestions` | 候補（9 節）（[search.md](architecture/search.md)） |

### E11 IMAP と submission

| Story | 内容 |
| --- | --- |
| `imap-core` | IMAP4rev2、メールボックスの対応、UID のカウント、`SPECIAL-USE`、`MOVE` |
| `imap-condstore-qresync` | CONDSTORE・QRESYNC、`VANISHED`、OBJECTID |
| `imap-idle` | IDLE と `push-gateway` |
| `smtp-submission` | 465・587 の submission、送信の依頼への変換 |
| `oauth-sasl` | `OAUTHBEARER`・`XOAUTH2` |
| `imap-interop` | 主な IMAP のアプリとの相互運用試験 |
| `imap-bandwidth-limits` | IMAP の読み出し・書き込み・コマンドの上限（7.2 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `imap-append-sent-dedupe` | 7.6 節（[client-sync-and-protocols.md](architecture/client-sync-and-protocols.md)） |
| `served-view-in-protocols` | 配信形式の返し方と、後からの停止の世代の切り替え（7.8 節）（[client-sync-and-protocols.md](architecture/client-sync-and-protocols.md)） |
| `imap-graceful-restart` | IMAP・submission の閉じ方（4.2 節）（[delivery.md](architecture/delivery.md)） |
| `submission-commit` | submission の確定の時点と上限の応答（4.2 節）（[outbound-smtp-and-reputation.md](architecture/outbound-smtp-and-reputation.md)） |

### E12 フィルター・転送・自動化

| Story | 内容 |
| --- | --- |
| `user-filters` | フィルターの条件（検索の IR）と動作、既存のメールへの適用 |
| `verified-forwarding` | 転送先の確認メール、転送の規則、SRS と ARC |
| `vacation-responder` | 不在通知（4 日、RFC 3834） |
| `snooze-and-schedule-workers` | スヌーズの再表示、予約送信の解放の仕組み |

### E13 アカウントと安全

| Story | 内容 |
| --- | --- |
| `account-signup` | アカウントの作成、アドレスの規則、迷惑な作成の抑え |
| `sign-in-passkeys-and-2sv` | パスキー、パスワードと 2 段階の確認、セッション |
| `risk-based-challenges` | 危険度での確認 |
| `account-recovery` | 回復の手段。SMS は法務：L3 |
| `ato-detection-and-response` | 乗っ取りの検知、転送・フィルターの変更通知、全セッションの失効 |
| `oauth-authorization-server` | 第三者のアプリの OAuth、スコープ、同意、アプリの確認 |
| `account-activity` | 活動の表示（サインイン、接続中のアプリ） |
| `password-hash-poc` | Argon2id の値、漏れた一覧の取り込みの条件（5.2 節）（[accounts-and-security.md](architecture/accounts-and-security.md)） |
| `app-registration-and-verification` | 開発者の登録、クライアントの種類、確認の区分、審査画面、組織のアプリの方針（5 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `pentest-internal` | 外部ペンテスト前の内部の試験（11 節）（[security.md](architecture/security.md)） |

### E14 組織

| Story | 内容 |
| --- | --- |
| `orgs-and-org-units` | 組織、組織単位、管理の役割 |
| `custom-domains` | ドメインの確認、MX・SPF・DKIM・DMARC・MTA-STS の案内 |
| `aliases-and-groups` | 別名、グループ（配布）、送信の許可 |
| `routing-rules` | 分けた配送、送信のゲートウェイ、全受け |
| `admin-audit-log` | 管理操作の監査ログ |
| `sso-saml-oidc` | SAML・OIDC の SSO |
| `org-contracts` | 契約の文書、サブプロセッサーの一覧。法務：L7 |
| `admin-api` | 組織の管理の API と `admin.*`（4、6 節）（[api-and-integrations.md](architecture/api-and-integrations.md)） |
| `org-allow-block-lists-ui` | 許可リスト・拒否リストの画面と API（9 節）（[organizations-domains-and-routing.md](architecture/organizations-domains-and-routing.md)） |

### E15 保持と eDiscovery

| Story | 内容 |
| --- | --- |
| `retention-rules` | 保持の規則と期限処理。期限は法務：L6 |
| `legal-holds` | 保留と、保留中の消去の停止 |
| `ediscovery-search-and-export` | 横断の検索と書き出し、担当の役割、監査 |
| `lawful-access-framework` | 捜査機関への対応の枠。法務：L4 |
| `archived-users` | 退職者の状態と手順（5 節）（[retention-and-ediscovery.md](architecture/retention-and-ediscovery.md)） |

### E16 モバイルアプリ

| Story | 内容 |
| --- | --- |
| `mobile-sync-core` | オフラインの DB と JMAP の同期の層（iOS・Android） |
| `mobile-inbox-and-compose` | 受信箱、スレッド、作成 |
| `mobile-notifications` | プッシュの受け取りと通知。本文は法務：L3 |
| `mobile-release-pipeline` | 配布、段階的なリリース |
| `mobile-analytics` | アプリの計測。法務：L8 |
| `click-time-url-check-mobile` | アプリのリンクの処理（6.4 節）（[attachment-and-url-scanning.md](architecture/attachment-and-url-scanning.md)） |
| `mobile-device-registration` | `<Brand>Device`、トークン、遠くからの消去（5 節）（[mobile-and-push.md](architecture/mobile-and-push.md)） |

### E17 本番の準備と GA の判定

| Story | 内容 |
| --- | --- |
| `load-tests` | 受信・送信・同期・検索の負荷試験（S1 のピークの 2 倍） |
| `deliverability-tests` | 外部の主な事業者への到達の試験 |
| `dr-failover-drill` | 大阪の副 MX と、大阪への切り替えの訓練 |
| `lost-submission-notice` | 切り替えで失った送信を戻し、送信者に再送するかを選んでもらう。文言は法務：L7 |
| `pentest-external` | 外部のペンテスト（SMTP、IMAP、JMAP、Web、OAuth、HTML の描画） |
| `slo-dashboards-alerts` | SLO とアラート（[runbooks/README.md](runbooks/README.md)） |
| `runbooks-e17` | 個別の手順の作成と確認 |
| `ga-readiness` | GA の判定。法務：L1〜L7 |
| `cost-baseline` | 本番の費用の計測と 8 節の見積もりの置き換え、下げる手段の採否（[capacity.md](architecture/capacity.md)） |

## エージェントに任せないこと

- **契約（SMTP の時点の判定の決定表、blob の形式、change log の形、JMAP の拡張、IMAP のメールボックスと UID の規則、スレッドとラベルの規則、データの区分）の確定**：利用者のデータとクライアントに出した後に変えるコストが最も高い。
- **分類モデルと規則の本番での有効化、評価セットの合否基準の変更**：QA と Dev の判断。
- **送信の上限・レピュテーションの閾値の変更、IP プールの割り当ての変更、アカウントの送信停止の解除**：Ops と到達性の担当が判断する。
- **ブロックリストの解除の申請、外部の事業者との連絡**：Ops が行う。
- **報告のサンプルの置き場所の中身を見ること**：権限を持つ人だけが、監査の下で行う。
- **大阪への切り替えの判断**：IC と Ops の責任者。
- **開示請求・捜査機関からの照会への応答、eDiscovery の書き出しの実行**：法務と Ops、組織の担当。
- **法務の判断**（L1〜L10）。
- **負荷試験・PoC・評価結果の解釈**：数字は出せるが、採否は Dev と PM の判断。

## 延期リスト

MVP の後に検討する。E18〜E25 に入れなかったもの。着手するときに `intent.md` から起票する。

- **機密モード**（[architecture/README.md](architecture/README.md) の 1.4 節。誤った安心と、法務の L3）。
- **委任（他の人のメールボックスを読み書きする許可）と組織の共有の受信箱の画面**（ADR-0007 の `app.account_ids` の形だけを用意する）。
- **利用者が手でスレッドから外す操作**（ADR-0005）。
- **組織ごとの暗号化の鍵（BYOK）と、保存を分ける組織**（ADR-0003）。
- **アプリパスワード**（作らない方針。要望が強ければ別の ADR）。
- **Sieve のフィルターの読み込みと書き出し**（filters-forwarding-and-automation の領域）。
- **S2 以降のセル構成**（infrastructure の領域）。
