# Data model: ログインとセッション

OPAQUE の登録の記録、試行、メールの確認、端末、セッション、2 段階認証、端末の承認。振る舞いは [login-and-sessions.md](../login-and-sessions.md)。シード側の保存先は [login-keyservice.md](login-keyservice.md)。区分の記号は [data-model.md](../data-model.md) の 3.3 節。

書き込み元は `account-api` だけ。期限で消すのは `worker`。保持の暫定値は [ADR-0081](../../decisions/0081-row-retention-where-undecided.md)。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ opaque_records : "live and sealed"
    accounts ||--o{ login_attempts : "two minutes"
    accounts ||--o{ login_counters : "per scope"
    accounts ||--o{ email_challenges : "codes and links"
    accounts ||--o{ devices : "registered"
    devices ||--o{ sessions : "server side"
    accounts ||--o{ login_passkeys : "up to 10"
    accounts ||--o{ two_step_methods : "second factor"
    accounts ||--o{ two_step_backup_codes : "ten hashes"
    accounts ||--o{ device_requests : "one at a time"

    opaque_records {
        bytea credential_id PK
        int seed_epoch
        int ksf_id
        bytea record
    }
    login_attempts {
        uuid attempt_id PK
        bytea keyservice_sealed_state
    }
    login_counters {
        uuid account_id PK
        text scope PK
    }
    email_challenges {
        uuid challenge_id PK
        text purpose
        bytea code_hash
    }
    devices {
        uuid device_id PK
        text kind
        text push_token
    }
    sessions {
        bytea session_hash PK
        text state
    }
    login_passkeys {
        bytea passkey_credential_id PK
        bytea public_key
    }
    two_step_methods {
        uuid method_id PK
        bytea kms_sealed_secret
    }
    two_step_backup_codes {
        uuid account_id PK
        int code_no PK
    }
    device_requests {
        uuid request_id PK
        bytea account_key_box
    }
```

## 2. `opaque_records`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `credential_id` | `bytea`（32） | 読める | 主キー。`login-keyservice` が作った乱数（[ADR-0019](../../decisions/0019-opaque-identifiers-and-keyservice-limits.md)） |
| `account_id` | `uuid` | 読める | 今のものは 1 つ：`UNIQUE (account_id) WHERE sealed_id IS NULL` |
| `seed_epoch` | `integer` | 読める | どのシードで作ったか |
| `ksf_id` | `smallint` | 読める | KDF の構成の番号（DT-KDF-001） |
| `record` | `bytea` | **読める（推測の材料）** | RFC 9807 の登録の記録。パスワードも `export_key` も入っていないが、**シードと合わさると、ローカルで推測できる** |
| `login_blocked_at` | `timestamptz` | 読める | 復旧で変更を失った古い記録。ログインを受けない（[ADR-0079](../../decisions/0079-osaka-warm-standby-and-reopen-order.md)）。封印した後に、前の保管庫を開く時は見ない |
| `sealed_id` | `uuid` | 読める | 作り直しで封印したもの。前の保管庫を開く時だけ使う |
| `created_at` | `timestamptz` | 読める | |

- マスターパスワードの変更は、新しい行を追加し、古い行と古いラップ済みの鍵を消すまでを 1 つのトランザクションで行う。その中で、消す行の `credential_id` が、始めた時に見たものと同じかを確認する。違えば、何も変えない。引き上げ、シードの入れ替え、回復、`account_rekey` も同じ。

## 3. 試行と確認

**`login_attempts`**（1 通目と 3 通目の間の状態。期限から 1 日で消す）

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `attempt_id` | `uuid` | 読める | 主キー |
| `account_id`、`credential_id` | `uuid`、`bytea`（32） | 読める | ない人への偽の応答では空。**この差を応答に出さない。** 3 通目の後に、`credential_id` が現在の登録と同じかを見る |
| `keyservice_sealed_state` | `bytea` | **読めない**（`login-keyservice` の封印） | `account-api` も開けない。1 回使うか、2 分で空にする |
| `ksf_id`、`expires_at` | `smallint`、`timestamptz` | 読める | |

**`login_counters`**：主キー `(account_id, scope)`。`scope` は `known:<device_id>`・`unknown`・`second:<method_id>`。`consecutive_failures`、`total_failures`、`blocked_until`、`updated_at`。すべて「読める」。成功で 0 に戻す。30 日動かない行は消す。

**`email_challenges`**（登録の確認のリンク、新しい端末の 6 桁、回復の確認、アドレスの変更）

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `challenge_id` | `uuid` | 読める | 主キー |
| `purpose` | `text` | 読める | `register`・`new_device`・`recovery`・`change_email`・`secondary_email` |
| `account_id`、`email` | `uuid`、`text` | 読める | 登録では `account_id` が空 |
| `code_hash` | `bytea`（32） | **ハッシュ** | リンクの値は 256 ビットなので SHA-256。**6 桁の値は、DB の外の鍵の HMAC**（[Auth0 の ADR-0023](../../../../auth0/docs/decisions/0023-otp-and-recovery-codes.md)）。ただのハッシュでは、DB を盗んだ者が 100 万通りを一瞬で試せる |
| `attempts`、`expires_at`、`used_at` | | 読める | 6 桁は 5 回、5 分。使うのは 1 回 |

## 4. 端末とセッション

**`devices`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | 読める | 主キー。UUIDv4 |
| `account_id` | `uuid` | 読める | |
| `kind` | `text` | 読める | `web`・`chrome`・`firefox`・`safari`・`ios`・`android` |
| `display_name` | `text` | 読める | 既定は「Windows の Chrome」の形。利用者が替えられる。本人の名前を入れる人がいるので、平文だと画面に書く |
| `client_version` | `text` | 読める | 最後に申告した値。偽れる（[ADR-0058](../../decisions/0058-minimum-and-blocked-client-versions.md)） |
| `push_provider`、`push_token` | `text` | 読める | `apns`・`fcm` と宛先の印。届かなければ空にする。許可がない間は持たない（L9） |
| `first_seen_at`、`last_seen_at`、`revoked_at` | `timestamptz` | 読める | `last_seen_at` は 1 時間に 1 回だけ書く |

- 索引：`(account_id) WHERE revoked_at IS NULL`。S1 で約 625,000 行。50 台を超えたら本人に通知する（拒否しない）。
- 「既知の端末の印」は保存しない。HMAC を計算し直し、`revoked_at` を見て決める。

**`sessions`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `session_hash` | `bytea`（32） | **ハッシュ** | 主キー。256 ビットの秘密の SHA-256。もとの値は、リクエストのたびに届くが置かない |
| `account_id`、`device_id` | `uuid` | 読める | |
| `state` | `text` | 読める | `pending`・`active`・`stale`・`revoked`。`revoked` にするのは、端末を外した時と、アカウントを消した時だけ |
| `authenticated_at` | `timestamptz` | 読める | やり直しの 5 分を測る |
| `last_ip` | `inet` | 読める | 最後の 1 つだけ。終わったら空にする（ADR-0081） |
| `idle_expires_at`、`expires_at` | `timestamptz` | 読める | [ADR-0022](../../decisions/0022-device-sessions-and-step-up.md) の期限 |
| `created_at`、`ended_at` | `timestamptz` | 読める | |

- セッションを盗んでも、得られるのは暗号文と「読める」列だけである。
- `stale` と `revoked` の行は、Web を除いて、その端末がログインし直すか、消し終えたと伝えるまで残す（ADR-0081）。`devices` の行が先に消えるので、`device_id` は外部キーにしない。

## 5. パスキーと 2 段階認証

**`login_passkeys`**（本製品へのログイン用。利用者が預けた、ほかのサイトのパスキーではない）

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `passkey_credential_id` | `bytea` | 読める | 主キー。`opaque_records.credential_id` と混ぜないよう、名前を分けた |
| `account_id`、`public_key`、`sign_count` | | 読める | |
| `uv_capable` | `boolean` | 読める | UV のないものはログインに使わない（L3） |
| `display_name` | `text` | 読める | |
| `sealed_id` | `uuid` | 読める | 作り直しで封印したもの |
| `created_at`、`last_used_at` | `timestamptz` | 読める | |

- 「開ける」か「ログインだけ」かは、`key_wraps` に行があるかで決める。領域の文書にあった `has_wrap` の列は、二重になるので持たない。
- **PRF の出力は届かない。** 送る形を、決めた項目だけから組み立てる（[ADR-0020](../../decisions/0020-passkey-unlock-with-prf.md)）。
- 1 アカウント 10 個まで（仮）。

**`two_step_methods`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `method_id` | `uuid` | 読める | 主キー |
| `account_id`、`type` | | 読める | `totp`・`security_key` |
| `kms_sealed_secret` | `bytea` | **読める（KMS）** | TOTP のシークレット。サーバーが確認するので読める。DB だけを盗んだ者には読めない。文脈に `account_id` と `method_id` を結ぶ |
| `security_key_credential_id`、`public_key`、`sign_count` | | 読める | `security_key` の時だけ |
| `last_used_step` | `bigint` | 読める | 同じ TOTP の再利用を拒否する |
| `disabled_at`、`sealed_id`、`created_at` | | 読める | |

- **このシークレットは、サイトの TOTP のシークレットではない。** サイトのものは項目の暗号文の中にあり、サーバーには見えない。

**`two_step_backup_codes`**：主キー `(account_id, code_no)`（1〜10）。`code_hash`（**ハッシュ**。Argon2id）、`used_at`、`sealed_id`。中身は開かない。回復コードとは別のもの（[ADR-0034](../../decisions/0034-recovery-code-encoding-and-derivation.md)）。

## 6. `device_requests`

端末の承認。5 分、1 回だけ（[ADR-0021](../../decisions/0021-device-approval-with-qr-and-psk.md)）。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 読める | 主キー。QR コードに入る |
| `account_id`、`requesting_session_hash` | | 読める | 受け取れるのは同じセッションだけ |
| `ephemeral_public_key` | `bytea`（32） | 読める | 新しい端末の使い捨ての公開鍵 |
| `state` | `text` | 読める | DT-DEVICE-001 |
| `account_key_box` | `bytea` | **暗号文** | AK の HPKE（PSK の形）の箱。渡したら、または期限で空にする |
| `approved_by_device_id`、`expires_at` | | 読める | |

- 一意：`(account_id) WHERE state IN ('requested', 'approved')`。
- **QR コードの 32 バイトの秘密は届かない。** 届いていれば、箱を開けてしまう。
