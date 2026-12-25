# Data model: シークレットの保管庫（`vault-prod`）

シークレットの値、セッションの登録、取り出しの監査、署名鍵。振る舞いは [secrets.md](../secrets.md)・[crawler.md](../crawler.md) の 7 節、方針は [ADR-0007](../../decisions/0007-secrets-out-of-context-logs-and-recordings.md)・[ADR-0059](../../decisions/0059-node-bound-secret-injection.md)・[ADR-0060](../../decisions/0060-secret-vault-double-check-and-value-path.md)・[ADR-0061](../../decisions/0061-totp-in-vault-and-human-only-factors.md)・[ADR-0076](../../decisions/0076-bot-signature-scope-and-key-directories.md)・[ADR-0093](../../decisions/0093-accounts-and-one-way-network.md)。

- **`vault-prod` のアカウントの、別の Aurora** に置く。`prod` の部品は、この DB につながらない。使えるのは PrivateLink の API だけである。
- 平文の値はどの列にもない。暗号文を解けるのは `secret-vault` のロールだけで、人の役割には与えない。
- `prod` の側が持つのはシークレットの**名前**だけである。名前からは値を引けない。
- 表は同じ RLS の規約に従う。`tenant_id` は、`prod` の行を外部キーで指せない。

## 1. ER 図

```mermaid
erDiagram
    secrets ||--o| secret_values : "current value"
    secrets ||--o{ secret_releases : "released as"
    session_registrations ||--o{ secret_releases : "allows"
    secrets ||--o{ totp_uses : "code once"
    secrets ||--o{ vault_audit_events : "changed"
    secrets {
        uuid tenant_id PK
        uuid secret_id PK
        text name
        text kind
        text status
    }
    secret_values {
        uuid tenant_id PK
        uuid secret_id PK
    }
    secret_releases {
        uuid release_id PK
        uuid tenant_id
        uuid session_id
        uuid secret_id
    }
    session_registrations {
        uuid tenant_id PK
        uuid session_id PK
        timestamptz expires_at
    }
    totp_uses {
        uuid secret_id PK
        bigint time_step PK
    }
    vault_audit_events {
        uuid tenant_id PK
        uuid event_id PK
        uuid secret_id
        text action
    }
    bot_keys {
        text agent PK
        text kid PK
        timestamptz active_from
        timestamptz retired_at
    }
```

## 2. 表

### 2.1 `secrets`

シークレットのヘッダー。

- 書き込み元：`secret-vault`。見える範囲：vault。区分 S。
- 保持：`deleted` から 1 年（名前の行だけ）。S1 の量：約 5,000 行。1 テナント 500 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `secret_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | 英小文字。`(tenant_id, name) WHERE status <> 'deleted'` で一意 |
| `kind` | `text` | NOT NULL | `password`・`totp`・`text`・`provider` |
| `hosts` | `text[]` | NOT NULL | 正確な名前だけ。10 まで。`*.` を `CHECK` で拒否する |
| `needs_approval` | `boolean` | NOT NULL | |
| `status` | `text` | NOT NULL | `active`・`suspended`・`deleted` |
| `version` | `integer` | NOT NULL | 値を入れ替えるたびに増える |
| `attestation_version` | `text` | NOT NULL | 登録時に示した確認の文（`legal.credential_use_attestation`） |
| `attested_by` | `uuid` | NOT NULL | |
| `attested_at` | `timestamptz` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.2 `secret_values`

現在の値の暗号文。1 つのシークレットに 1 行だけ。

- 書き込み元：`secret-vault`。見える範囲：vault。区分 K。
- 保持：入れ替え・消去ですぐ消す。S1 の量：`secrets` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `secret_id` | `uuid` | NOT NULL | 主キー。→ `secrets` |
| `version` | `integer` | NOT NULL | `secrets.version` と同じ |
| `ciphertext` | `bytea` | NOT NULL | 値は 4 KiB まで。AAD に `secret_id` |
| `wrapped_dek` | `bytea` | NOT NULL | KMS の文脈は `purpose=session-secret`・`tenant_id`・`version` |
| `kms_key_arn` | `text` | NOT NULL | |

- 前の値を残さない。主キーに `version` を入れないのは、残せなくするためである。
- 値の長さは、どの API・ログにも出さない。

### 2.3 `session_registrations`

どのセッションが、どのシークレットをどの送信先で使えるか。`prod` を読めない `secret-vault` の判断の元。

- 書き込み元：`secret-vault`（`session-service` の資格情報の依頼だけ）。見える範囲：vault。区分 C。
- 保持：閉じてから 30 日。S1 の量：シークレットを宣言したセッションの数。1 日 約 6 万行（1 割と仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー |
| `secret_ids` | `uuid[]` | NOT NULL | 宣言したシークレット。10 まで |
| `allow` | `text[]` | NOT NULL | 方針の許可のコピー |
| `policy_seq` | `integer` | NOT NULL | 小さい番号の通知を捨てる |
| `expires_at` | `timestamptz` | NOT NULL | 寿命の終わり。終わりの通知が来なくても、ここで切れる |
| `closed_at` | `timestamptz` | NULL | |

- `allow` は狭めるだけ。広がる更新を拒否する。

### 2.4 `secret_releases`

値を出す**前**に書く監査の行（[ADR-0082](../../decisions/0082-audit-before-granting.md)）。追記だけ。

- 書き込み元：`secret-vault`。見える範囲：vault。区分 A。
- 保持：1 年。S1 の量：1 日 約 10 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | NOT NULL | 主キー |
| `tenant_id` | `uuid` | NOT NULL | |
| `session_id` | `uuid` | NOT NULL | |
| `secret_id` | `uuid` | NOT NULL | |
| `origin` | `text` | NOT NULL | `cdp-gateway` が言ったオリジン |
| `approval_id` | `uuid` | NULL | 全体で一意。同じ許可を 2 回使わせない |
| `copied_seq` | `bigint` | NOT NULL | `prod` の `audit_events` へコピーするための連番 |
| `released_at` | `timestamptz` | NOT NULL | |

- 「出した」の記録で、「入った」の記録ではない。入ったかは操作の記録にある。
- 索引：`(session_id, secret_id, released_at)`。10 分に 5 回の上限をここで数える。

### 2.5 `totp_uses`

出したワンタイムコードの区切り。同じコードを 2 回出さない（[ADR-0061](../../decisions/0061-totp-in-vault-and-human-only-factors.md)）。

- 書き込み元：`secret-vault`。見える範囲：vault。区分 S。
- 保持：1 日。S1 の量：数千行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `secret_id` | `uuid` | NOT NULL | 主キー |
| `time_step` | `bigint` | NOT NULL | 主キー。30 秒の区切りの番号 |
| `used_at` | `timestamptz` | NOT NULL | |

- コードとシードは書かない。

### 2.6 `vault_audit_events`

シークレットの登録・入れ替え・停止・消去の監査。追記だけ。

- 書き込み元：`secret-vault`。見える範囲：vault。区分 A。
- 保持：1 年。S1 の量：1 日 数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `event_id` | `uuid` | NOT NULL | 主キー |
| `secret_id` | `uuid` | NOT NULL | |
| `action` | `text` | NOT NULL | `create`・`rotate`・`suspend`・`delete`。止めたシークレットは、新しい値を入れる `rotate` でだけ使えるようになる |
| `actor_id` | `text` | NOT NULL | 人の `user_id` か、本システムの疑いの措置 |
| `copied_seq` | `bigint` | NOT NULL | `secret_releases` と同じ連番の列 |
| `occurred_at` | `timestamptz` | NOT NULL | |

### 2.7 `bot_keys`

名乗りの署名鍵の台帳。鍵は KMS の中だけにある（[ADR-0076](../../decisions/0076-bot-signature-scope-and-key-directories.md)）。

- 書き込み元：`bot-signer` の運用（人の承認）。見える範囲：vault。区分 K。
- 保持：`retired_at` から 1 年。S1 の量：年に約 8 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `agent` | `text` | NOT NULL | 主キー。`crawler`・`browser` |
| `kid` | `text` | NOT NULL | 主キー。鍵の指紋 |
| `kms_key_arn` | `text` | NOT NULL | |
| `published_at` | `timestamptz` | NOT NULL | 一覧に載せた時刻。使い始めの 7 日前 |
| `active_from` | `timestamptz` | NOT NULL | |
| `retired_at` | `timestamptz` | NULL | 使うのをやめた時刻。1 日後に一覧から外す |

- 使っている鍵は `agent` ごとに 1 本（`EXCLUDE USING gist (agent WITH =, tstzrange(active_from, retired_at) WITH &&)`）。
