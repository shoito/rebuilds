# Data model: 読者のアカウント

読者のアカウント、パスキー、セッション、回復、待ちの印を持つ。振る舞いは [reader-accounts.md](../reader-accounts.md)、決定は [ADR-0082](../../decisions/0082-reader-sign-in-and-staged-recovery.md) と [ADR-0083](../../decisions/0083-one-reader-per-device-and-temporary-slot.md)。

- どの表も `rights` のスキーマ `signin` に置き、書くのは `account-service` だけ。役割と KMS の鍵を `rights` のほかの表と分ける。
- **本の ID を持つ列は 1 つもない。** 緊急の読み取り（O10）からも外す。
- 作者のアカウント（[authors.md](authors.md)）とは、どの列でも結ばない。
- 本名、住所、カード番号を持たない。
- 登録した端末は `devices`（[entitlements-and-licences.md](entitlements-and-licences.md)）が持つ。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    reader_accounts ||--|{ reader_passkeys : "signs in"
    reader_accounts ||--o{ reader_sessions : "per app"
    reader_accounts ||--o{ reader_recovery_codes : "10 per set"
    reader_accounts ||--o{ reader_recovery_requests : "recovery"
    reader_accounts ||--o{ reader_holds : "waits"
    reader_recovery_requests |o--o{ reader_passkeys : "provisional"
    reader_recovery_requests |o--o{ reader_holds : "adds"
    reader_accounts |o--o{ reader_challenges : "one time"
    reader_accounts |o--o{ device_link_codes : "approves"
    reader_accounts {
        uuid reader_id PK
    }
    reader_passkeys {
        bytea credential_id PK
        uuid reader_id FK
        uuid request_id FK
    }
    reader_sessions {
        uuid session_id PK
        uuid reader_id FK
    }
    reader_recovery_codes {
        uuid reader_id PK
        integer set_no PK
        integer code_no PK
    }
    reader_recovery_requests {
        uuid request_id PK
        uuid reader_id FK
    }
    reader_holds {
        uuid hold_id PK
        uuid reader_id FK
    }
    reader_challenges {
        uuid challenge_id PK
        uuid reader_id FK
    }
    device_link_codes {
        bytea device_code_hash PK
        uuid reader_id FK
    }
```

## 2. 表

どの表も、運用者に読書は見えない。「すべての記録」を消した後は残り、退会後は、`reader_accounts` の番号と終わりの日時だけを残して消す。期間は「（案）」で、**法務の確認待ち（L9）**。

### 2.1 `reader_accounts`

- 量：約 50 万。分割：しない。保持：退会後も番号だけを残す（使い回さないため）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キー |
| `email_enc` | `bytea` | 可 | 列の暗号。退会で消す |
| `email_hash` | `bytea` | 可 | HMAC。一意 |
| `previous_emails_enc` | `bytea` | 可 | 30 日以内に変えた前のアドレスの一覧（アドレス、使い始めと終わりの日時）。まとめて列の暗号にかける |
| `state` | `text` | 不可 | `active`・`closed` |
| `created_at`、`closed_at` | `timestamptz` | `closed_at` は可 | — |

- 待ちもロックも、`state` に書かない。

### 2.2 `reader_passkeys`

- 量：約 65 万（1 人 1.3 個。想定）。分割：しない。保持：外してから 90 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `bytea` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `public_key`、`sign_count` | `bytea`、`bigint` | 不可 | — |
| `origin` | `text` | 不可 | `signup`・`added`・`recovery` |
| `request_id` | `uuid` | 可 | `recovery` なら必須（CHECK） |
| `provisional_until` | `timestamptz` | 可 | 弱い回復の「仮」の終わり |
| `created_at`、`revoked_at` | `timestamptz` | `revoked_at` は可 | — |

### 2.3 `reader_sessions`

- 量：約 100 万。分割：しない。保持：終わってから 90 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `session_id` | `uuid` | 不可 | 主キー |
| `reader_id`、`credential_id` | `uuid`、`bytea` | 不可 | — |
| `secret_hash` | `bytea` | 不可 | 一意 |
| `client` | `text` | 不可 | `app`・`browser` |
| `authenticated_at`、`last_used_on`、`expires_at` | `timestamptz`、`date`、`timestamptz` | 不可 | 使った時は日の単位 |
| `ended_at`、`end_reason` | `timestamptz`、`text` | 可 | — |

### 2.4 `reader_recovery_codes`

- 量：約 500 万（1 人 10 個）。分割：しない。保持：使った・作り直した日から 90 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id`、`set_no`、`code_no` | `uuid`、`integer`、`integer` | 不可 | 主キー |
| `code_hash` | `bytea` | 不可 | Argon2id |
| `used_at`、`replaced_at` | `timestamptz` | 可 | — |

### 2.5 `reader_recovery_requests`

- 量：年 約 1 万（想定）。分割：しない。保持：終わってから 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `method` | `text` | 不可 | `code_and_email`・`device_and_email`・`email_only`・`payment_check` |
| `strength` | `text` | 不可 | `strong`・`weak` |
| `state` | `text` | 不可 | `started`・`waiting`・`cooling`・`completed`・`cancelled`・`disputed`・`expired` |
| `opened_at`、`completes_at` | `timestamptz` | 可 | 開いた時刻、待ちの終わり |
| `temporary_slot_used` | `boolean` | 不可 | 仮の枠を使ったか。90 日の判定に使う |
| `payment_check_ref` | `text` | 可 | 決済側の番号だけ |
| `decided_by` | `text` | 可 | 争いを決めた担当 |

- 開いた依頼（`started`・`waiting`・`cooling`・`disputed`）は、読者に 1 つ（部分一意）。

### 2.6 `reader_holds`

- 量：年 約 1.5 万（想定）。分割：しない。保持：終わってから 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `kind` | `text` | 不可 | `recovery_strong`・`recovery_weak`・`email_changed`・`takeover_lock` |
| `request_id` | `uuid` | 可 | — |
| `starts_at`、`ends_at` | `timestamptz` | `ends_at` は可 | 空なのは `takeover_lock` だけ（CHECK） |
| `released_at`、`released_by` | `timestamptz`、`text` | 可 | 前からのパスキーで認めた時と、ロックを外した時 |
| `kept_items` | `text[]` | 可 | `takeover_lock` だけ。本人が残すと選んだ物（パスキー、コードの組、アドレス、支払いの手段、セッション、端末）の ID。空のままでは外せない（CHECK） |

- `takeover_lock` を外す関数は、`kept_items` にない物が 1 つでも生きていれば拒否する。端末だけは、「なくした」にするかを本人が選んだことを見る（[reader-accounts.md](../reader-accounts.md) の 6.3 節）。効いている `takeover_lock` は、1 人に 1 行（部分一意）。`starts_at` は、付け直しで変えない。

### 2.7 `reader_challenges`

- 量：日に約 1 万（想定）。分割：しない。保持：24 時間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `challenge_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 可 | 登録前は空 |
| `kind`、`value_hash` | `text`、`bytea` | 不可 | `webauthn`・`email_code` |
| `failed_count` | `integer` | 不可 | 5 回で使えない |
| `expires_at`、`consumed_at` | `timestamptz` | `consumed_at` は可 | 使えるのは 1 回だけ |

### 2.8 `device_link_codes`

電子ペーパーのサインインコード。

- 量：日に約 1,000（想定）。分割：しない。保持：24 時間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_code_hash` | `bytea` | 不可 | 主キー |
| `user_code_hash` | `bytea` | 不可 | 開いているものの中で一意 |
| `device_label` | `text` | 不可 | 許可の画面に出す機種の名前 |
| `reader_id` | `uuid` | 可 | 許可した読者 |
| `state` | `text` | 不可 | `pending`・`approved`・`denied`・`used` |
| `expires_at` | `timestamptz` | 不可 | 15 分 |

- `takeover_lock` を付ける時に、その読者の `approved` の行を `denied` にする。`used` にする時は、`reader_accounts` の行を `FOR SHARE` で取り、ロックがないことを見る（[reader-accounts.md](../reader-accounts.md) の 6.3 節）。

## 3. ほかの表に追加した列

| 表 | 列 | 説明 |
| --- | --- | --- |
| `devices` | `history_after` | 弱い回復で登録した端末に、位置とメモを返し始める時刻 |
| `devices` | `slot_kind`、`slot_held_until` | `normal`・`temporary`。サインアウトの後、枠が空く時刻 |
