# Data model: サインイン

パスキー、セッション、リカバリーコード、復旧の申請、待ちの印。振る舞いは [accounts-and-sign-in.md](../accounts-and-sign-in.md)、決定は [ADR-0102](../../decisions/0102-own-sign-in-for-buyers-and-developers.md) と [ADR-0103](../../decisions/0103-recovery-strength-and-staged-return.md)。

- 買い手の 6 表は `commerce` のスキーマ `signin`、開発者の 5 表は `catalog` に置く。2 つの間に、同じ人だと分かる列はない。
- **開発者の画面・審査員・エージェントの役割は、買い手の 6 表を 1 つも読めない。**
- メールのコード、リカバリーコード、セッションの値は、ハッシュだけを置く。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--|{ account_passkeys : "手段"
    accounts ||--o{ account_sessions : "端末ごと"
    accounts ||--o{ account_recovery_codes : "10 個 1 組"
    accounts ||--o{ account_recovery_requests : "復旧"
    accounts ||--o{ account_holds : "待ち"
    account_recovery_requests |o--o{ account_passkeys : "仮のもの"
    account_recovery_requests |o--o{ account_holds : "付ける"
    accounts |o--o{ signin_challenges : "1 回きり"
    portal_users ||--|{ portal_passkeys : "手段"
    portal_users ||--o{ portal_sessions : "ブラウザごと"
    portal_users ||--o{ portal_recovery_codes : "10 個 1 組"
    portal_users ||--o{ portal_recovery_requests : "復旧"
    portal_users |o--o{ portal_challenges : "1 回きり"

    accounts {
        uuid account_id PK
    }
    account_passkeys {
        bytea credential_id PK
        uuid account_id FK
        uuid request_id FK
    }
    account_sessions {
        uuid session_id PK
        uuid account_id FK
    }
    account_recovery_codes {
        uuid account_id PK, FK
        integer set_no PK
        integer code_no PK
    }
    account_recovery_requests {
        uuid request_id PK
        uuid account_id FK
        text state
    }
    account_holds {
        uuid hold_id PK
        uuid account_id FK
        text kind
    }
    signin_challenges {
        uuid challenge_id PK
        uuid account_id FK
    }
    portal_users {
        uuid user_id PK
    }
    portal_passkeys {
        bytea credential_id PK
        uuid user_id FK
    }
    portal_sessions {
        uuid session_id PK
        uuid user_id FK
    }
    portal_recovery_codes {
        uuid user_id PK, FK
        integer set_no PK
        integer code_no PK
    }
    portal_recovery_requests {
        uuid request_id PK
        uuid user_id FK
        text state
    }
    portal_challenges {
        uuid challenge_id PK
        uuid user_id FK
    }
```

## 2. 買い手の表

置き場所はどれも `commerce`、書き込み元は `commerce-service`。保持の値は草案で、正本は `legal.retention`（L9）。

### 2.1 `account_passkeys`

- 区分：subject。量：約 1,300 万行（1 人 1.3 個。想定）。保持：外してから 90 日。退会で消す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `bytea` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 外部キー |
| `public_key` | `bytea` | 不可 |  |
| `sign_count` | `bigint` | 不可 |  |
| `origin` | `text` | 不可 | `signup`・`added`・`recovery` |
| `request_id` | `uuid` | 可 | 外部キー。`origin='recovery'` なら必須（CHECK） |
| `provisional_until` | `timestamptz` | 可 | 弱い復旧で作ったもの。この時刻まで「仮」 |
| `created_at` | `timestamptz` | 不可 | DT-ACC-004 の 72 時間の判定に使う |
| `revoked_at` | `timestamptz` | 可 | 外したものは、ロックを外す証拠に数えない |

- `revoked_at` が空の行は、1 人 20 まで（トリガー）。

### 2.2 `account_sessions`

- 区分：secret。量：約 1,500 万行。保持：終わってから 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `session_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 外部キー |
| `secret_hash` | `bytea` | 不可 | 一意 |
| `device_key_hash` | `bytea` | 可 | クライアントのとき。機器の鍵の指紋 |
| `credential_id` | `bytea` | 不可 | 作ったパスキー |
| `authenticated_at`・`last_used_at`・`expires_at` | `timestamptz` | 不可 |  |
| `ended_at`・`end_reason` | `timestamptz`・`text` | 可 | `signed_out`・`expired`・`recovery_cancelled`・`closed` |

### 2.3 `account_recovery_codes`

- 区分：secret。量：約 1 億行（1 人 10 個）。保持：使った・作り直した日から 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `set_no`・`code_no` | `integer` | 不可 | 主キー。組の番号と 1〜10 |
| `code_hash` | `bytea` | 不可 | Argon2id |
| `used_at`・`replaced_at` | `timestamptz` | 可 | 作り直される前の組は、ロックを外す証拠に数えない |

### 2.4 `account_recovery_requests`

- 区分：subject。量：約 20 万行/年（想定）。保持：終わってから 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 外部キー |
| `method` | `text` | 不可 | `code_and_email`・`device_and_email`・`email_only`・`identity_check`・`guardian` |
| `strength` | `text` | 可 | `strong`・`weak`。`guardian` は空 |
| `state` | `text` | 不可 | `started`・`waiting`・`cooling`・`completed`・`cancelled`・`disputed`・`expired` |
| `opens_at`・`completes_at` | `timestamptz` | 可 | 開く時刻と、待ちの終わり |
| `guardian_account_id` | `uuid` | 可 | 外部キー。`guardian` なら必須（CHECK） |
| `identity_result_ref` | `text` | 可 | 提供者の番号だけ。書類は持たない |
| `disputed_by` | `text` | 可 | `old_passkey`・`new_passkey`・`mail_link` |
| `decided_by` | `text` | 可 | 争いを決めた担当 |

- 部分一意：`(account_id) WHERE state IN ('started','waiting','cooling','disputed')`。開いた依頼は 1 つ。

### 2.5 `account_holds`

- 区分：subject。量：約 30 万行/年（想定）。保持：終わってから 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `recovery_strong`・`recovery_weak`・`credential_change`・`takeover_lock` |
| `request_id` | `uuid` | 可 | 外部キー |
| `starts_at` | `timestamptz` | 不可 | `takeover_lock` では、72 時間を数え始める時刻。付け直しで変えない |
| `ends_at` | `timestamptz` | 可 | `takeover_lock` だけ空（CHECK） |
| `released_at`・`released_by` | `timestamptz`・`text` | 可 | `takeover_lock` だけに書ける |
| `kept_items` | `text[]` | 可 | `takeover_lock` だけ。本人が残すと選んだ物（パスキー、コードの組、アドレス、支払いの手段、家族、セッション）の ID。空のままでは外せない（CHECK） |

- 注文・支払いの手段・家族・退会の処理は、同じトランザクションで、効いている行を読む。
- `takeover_lock` を外す関数は、`kept_items` にない物が 1 つでも生きていれば拒否する（[accounts-and-sign-in.md](../accounts-and-sign-in.md) の 6.4 節）。効いている `takeover_lock` は、1 人に 1 行（部分一意）。

### 2.6 `signin_challenges`

- 区分：secret。量：約 10 万行/日（想定）。保持：24 時間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `challenge_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 可 | 外部キー。登録前は空 |
| `kind` | `text` | 不可 | `webauthn`・`email_code` |
| `value_hash` | `bytea` | 不可 |  |
| `failed_count` | `integer` | 不可 | 5 回で使えなくする |
| `expires_at`・`consumed_at` | `timestamptz` | 可 | 使えるのは 1 回だけ。`expires_at` は必須 |

## 3. 開発者の表

置き場所はどれも `catalog`、書き込み元は `developer-portal`。列は、相手の買い手の表から `account_id` を `user_id` に替えたもので、違いだけを書く。

| 表 | もと | 区分 | 量 | 保持 | 違い |
| --- | --- | --- | --- | --- | --- |
| `portal_passkeys` | 2.1 | vault | 約 15 万行 | 外してから 18 か月 | `provisional_until` を持たない |
| `portal_sessions` | 2.2 | secret | 約 30 万行 | 終わってから 90 日 | `device_key_hash` を持たない |
| `portal_recovery_codes` | 2.3 | secret | 約 100 万行 | 同じ | — |
| `portal_recovery_requests` | 2.4 | vault | 約 3,000 行/年（想定） | 18 か月 | `method` は `peer_approval`・`code_and_identity`・`identity_recheck`。`strength` と `guardian_account_id` を持たず、`approved_by`（`portal_users`）と `developer_ids`（F8 を適用する組織）を持つ |
| `portal_challenges` | 2.6 | secret | 約 3 万行/日（想定） | 24 時間 | — |

- 開発者には `account_holds` を作らない。組織の待ちは、`portal_recovery_requests` の `completes_at` から DT-DEV-001 の F8 を計算する。人の待ちも同じ行から計算する。
- `portal_recovery_requests` に `email_only` の値はない（CHECK）。

## 4. 決めたこと

- `portal_users.passkeys`（`jsonb`）をやめ、`portal_passkeys` に分けた。パスキーごとの登録の時刻と失効を、行で引くためである。
- 復旧で開いた時刻は `opens_at`、待ちの終わりは `account_holds.ends_at` を正とする。`accounts.state` には、待ちもロックも書かない。
- 退会では、買い手の 6 表の行をすべて消す。
