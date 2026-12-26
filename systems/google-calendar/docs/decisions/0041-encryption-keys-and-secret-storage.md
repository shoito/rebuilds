---
status: accepted
date: 2026-10-04
---

# ADR-0041: 保存時の暗号化は、データの種類ごとの KMS の鍵（マルチリージョン）で行い、テナントごとの鍵と予定の項目の暗号化は持たない。本システムのシークレットは、受け取って照合するだけのもの（アプリパスワード、トークン、ICS の秘密のアドレス）を SHA-256 の照合の値で、平文が必要なもの（Webhook の署名シークレット、同期トークンの鍵、VAPID の鍵）をエンベロープ暗号化で持ち、平文で DB に置かない

## Context

本システムが持つデータには、性質の違うものがある。

- **予定の中身**：タイトル、場所、説明、参加者のメールアドレス。量が多く、検索（`pg_bigm`）・`redact()`・展開の索引が平文を読む。
- **外から来た生のデータ**：iMIP の受信の生のメール（S3）、ICS の取り込みの元のファイル。本文に第三者の個人データを含む。
- **監査ログ**：改ざんされてはならない。
- **本システムのシークレット**：
  - CalDAV のアプリパスワード（[architecture/design-log.md](../architecture/design-log.md) の「2026-10-04：既定案」。OS の標準のカレンダーが Basic 認証で 15 分ごとに送る）
  - ICS の秘密のアドレスの鍵（URL を知る人は誰でも予定を読める）
  - Webhook の署名シークレット（`<Brand>-Signature`）、OAuth のクライアントシークレット
  - 同期トークンの HMAC の鍵（[ADR-0005](0005-change-log-and-sync-tokens.md)）
  - Web Push の VAPID の秘密鍵（RFC 8292）
  - iMIP の受け口の `token`（[ADR-0015](0015-imip-addressing-and-trust.md)）

CalDAV の資格情報の窃取は、脅威モデルの主な項目である（[security.md](../architecture/security.md) の 3 節）。アプリパスワードは、CalDAV の読み出し（S1 で 2,000 件/秒）のたびに確認する。遅いハッシュ（argon2id など）をリクエストごとに使うと、CPU を大きく使う。

DR の大阪で、同じ鍵で読めなければならない（NFR-007）。

## Options

保存時の暗号化：

1. **データの種類ごとの KMS の鍵（マルチリージョン）。テナントごとの鍵は持たない**
2. テナントごとの KMS の鍵（組織が自分の鍵を持てる形を含む）
3. 予定の項目をアプリの層で暗号化する

シークレット：

- a. **受け取って照合するだけの高いエントロピーのシークレットは、SHA-256 の照合の値で持つ。送るとき・署名するときに平文が必要なシークレットだけ、エンベロープ暗号化で持つ**
- b. すべてのシークレットを遅いハッシュで持つ
- c. すべてのシークレットをエンベロープ暗号化で持つ

## Decision

1 と a を採用する。

### 鍵の配置

| 鍵（エイリアス） | 守るもの | 使えるロール | 置き場所 |
| --- | --- | --- | --- |
| `aurora-data` | Aurora のクラスタ（保存時の暗号化）、スナップショット | RDS のサービス | prod、マルチリージョンの鍵（東京が主、大阪にレプリカ） |
| `s3-imip-raw` | iMIP の受信の生のメール（S3 の SSE-KMS の既定の暗号化） | SES の受信（`GenerateDataKey`）、`imip-inbound`（`Decrypt`） | prod、東京と大阪にそれぞれ |
| `s3-ingest` | ICS の取り込みの元のファイル、ICS の書き出しのファイル | `api`、`worker-*` の該当のもの | prod |
| `s3-assets` | Web の資産、tzdata のゾーンのデータ（公開。SSE-S3 でよい） | — | prod |
| `app-secrets` | エンベロープ暗号化の鍵の鍵（下の表） | シークレットごとに決めたロールだけ（キーポリシーの暗号化コンテキストで絞る） | prod、マルチリージョン |
| `audit-archive` | log-archive の監査ログの複製 | log-archive の書き込みのロール | log-archive のアカウント |
| `backup-vault` | AWS Backup の保管庫 | Backup のサービス | prod と大阪 |

- マルチリージョンの鍵は、大阪のレプリカを先に作る（[infrastructure.md](../architecture/infrastructure.md) の 6 節）。
- SES の受信の S3 の保存は、SES の「メッセージの暗号化」（S3 の暗号化のクライアントでの暗号化）を使わず、バケットの既定の SSE-KMS（`s3-imip-raw`）を使う。SES の暗号化は、取り出しに S3 の暗号化のクライアントが要り、その SDK は Java と Ruby だけが挙がっているため（[Deliver to S3 bucket action](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-action-s3.html)、2026-10-04 に確認）。同じ文書は、バケットの暗号化に自分の KMS の鍵を使うときは、エイリアスではなく完全な ARN を指定するよう求めている。
- 鍵削除の予約・無効化は、break-glass のロール以外に SCP で禁じる（他の題材と同じ）。

### シークレットの持ち方

| シークレット | 形 | 持ち方 | もう一度見せるか |
| --- | --- | --- | --- |
| CalDAV のアプリパスワード | `<brand>_ap_` ＋ 乱数（[ADR-0035](0035-accounts-auth-library-and-credentials.md) の形） | SHA-256 の照合の値（ADR-0035）。確認した結果を Valkey に 60 秒持つ（鍵は照合の値。停止から 60 秒以内に効かなくする [accounts-and-orgs.md](../architecture/accounts-and-orgs.md) の要件に合わせる） | 表示しない（作ったときだけ） |
| OAuth のアクセストークン・リフレッシュトークン、API の鍵 | 接頭辞付きの乱数（ADR-0035） | 同上 | 表示しない |
| ICS の秘密のアドレスの `token` | 160 ビットの乱数（[ADR-0025](0025-ics-subscriptions-both-directions.md)） | SHA-256 の照合の値だけ | 表示しない（作り直す） |
| Webhook の署名シークレット、OAuth のクライアントシークレット | 256 ビットの乱数 | エンベロープ暗号化（送るとき・確認するときに平文が必要） | Webhook のシークレットは作ったときだけ。作り直せる |
| 同期トークンの HMAC の鍵 | 256 ビット | Secrets Manager。90 日ごとに替え、前の鍵は 30 日（トークンの有効期間）残す | — |
| 組織への招待のトークンを作る鍵（`mail-key`） | 256 ビット | Secrets Manager。1 年ごとに替え、前の鍵は 40 日（招待の有効期間より長く）残す | — |
| VAPID の秘密鍵 | P-256 | `app-secrets` でラップして保存（大阪へレプリカ）。入れ替えの手順は reminders-and-notifications の領域（[reminders-and-notifications.md](../architecture/reminders-and-notifications.md)） | — |
| 予約者の個人情報（名前、メールアドレス、答え） | 予約者が入れた値 | エンベロープ暗号化。鍵の鍵は `app-secrets`、暗号化コンテキストは `{"purpose":"booking-pii","tenant_id":…}`。照合は `booker_email_hash`（SHA-256）。予約ページのサービスと notifier のロールだけが復号できる（[booking-pages.md](../architecture/booking-pages.md) の 10 節） | 持ち主の画面に出す。期間の後にマスクする（法務の L5・L6） |
| iMIP の受け口の `token` | 128 ビット | 照合の値（`imip_addresses.token_hash`） | 予定の ORGANIZER として送るので、送るたびにエンベロープ暗号化から作る |

- 高いエントロピーのシークレット（120 ビット以上の乱数）には、遅いハッシュもペッパーも不要である。SHA-256 の照合の値からシークレットを総当たりで求めることはできない。ログインはパスワードを持たない（ADR-0035）。
- 接頭辞（`<brand>_ap_` など）は、公開リポジトリでのシークレットの検出（シークレットスキャン）に載せる。
- ログ・トレース・エラーの報告に、シークレットと ICS の秘密のアドレスの経路を出さない（[observability.md](../architecture/observability.md) の 2 節）。

> 2026-10-04 の注記：データモデル工程で、予約者の個人情報の暗号文の鍵が表になかったので、推奨案（`app-secrets` に暗号化コンテキスト `booking-pii`）で追加した。新しい KMS の鍵は作らない。予定の項目のアプリの層の暗号化を持たない決定（下の「持たないもの」）は変えない。予約者の情報は予定の項目ではなく、予約の行の列である。

> 2026-12-26 の注記：招待のトークンを乱数で作ると、ハッシュしか残らず、メールを送る処理がリンクを作れなかった。招待の ID から作ることにし、その鍵を表に追加した（[accounts-and-orgs.md](../architecture/accounts-and-orgs.md) の 8.2 節）。

### 持たないもの

- **テナントごとの鍵**：S1 で 30 万の個人テナントがあり、鍵の数と KMS のリクエスト数が重い。組織が自分の鍵を持つ形（BYOK）は、大口の契約の要望が出たら別の ADR で決める。
- **予定の項目のアプリの層の暗号化**：検索・`redact()`・展開の索引が平文を読む。保護は RLS（[ADR-0004](0004-tenancy-and-rls.md)）と保存時の暗号化と、運用者の JIT（[security.md](../architecture/security.md) の 8 節）で行う。

### 他の案を選ばなかった理由

- **2（テナントごとの鍵）**：上のとおり。暗号の消去（鍵を消してテナントのデータを読めなくする）の利点はあるが、バックアップの 35 日の期限で同じことができる（[ADR-0042](0042-audit-log-and-data-lifecycle.md)）。
- **3（項目の暗号化）**：上のとおり。
- **b（遅いハッシュ）**：CalDAV の 2,000 件/秒で、1 回 50ms の argon2id なら 100 vCPU を使う。キャッシュしても、15 分ごとのポーリングで当たりの率が低い。
- **c（すべてエンベロープ暗号化）**：照合のたびに復号が要り、DB とアプリの鍵が同時に漏れれば、すべてのシークレットが平文になる。

## Consequences

- 良くなること：
  - 鍵の数が少なく、DR の大阪でも同じ鍵で読める。
  - CalDAV の毎回の認証が安い（SHA-256 1 回か、Valkey の 1 回の読み出し）。
  - DB の漏えいだけでは、アプリパスワード・トークンを使えない。
- 引き受けるコスト：
  - テナントごとの暗号の消去ができない。解約したテナントは、行の削除とバックアップの期限で消す。
  - ICS の秘密のアドレスは、もう一度見せられない。忘れたら作り直す（[ADR-0025](0025-ics-subscriptions-both-directions.md) と同じ）。

## Confirmation

- Terraform のポリシー検査：上の表の鍵の `kms:Decrypt` を表のロール以外に与えない。マルチリージョンの鍵に大阪のレプリカがある。
- CI：シークレットの列（`*_hash`・`*_ciphertext` 以外の名前でシークレットを持つ列）を作るマイグレーションを拒否する（列名と型の許可リスト）。
- 結合テスト：アプリパスワード・ICS の秘密のアドレスを DB から読んでも照合の値しかないこと、停止後 60 秒で Valkey の照合結果のコピーが使われなくなること。
- 本番：シークレットの形式の走査（ログ）、シークレットスキャンの通知を呼び出しにつなぐ（[observability.md](../architecture/observability.md) の 5 節）。
