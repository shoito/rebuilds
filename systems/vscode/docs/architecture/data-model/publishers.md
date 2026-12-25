# Data model: 公開者と資格情報

公開者、所属する人、パスキー、CI の組、公開の短い資格情報、公開者の停止。振る舞いは [extension-registry.md](../extension-registry.md) の 4.1 節・4.2 節、方針は [ADR-0063](../../decisions/0063-publisher-identity-and-names.md)・[ADR-0067](../../decisions/0067-signer-held-credentials-for-evidence.md)。

- Aurora の `registry` スキーマ。書くのは `registry-api` だけである。
- ここにあるパスキーの公開鍵は、画面のログインに使う。公開の証拠を確認するのは、`signing-prod` のコピー（[app-releases-and-signing.md](app-releases-and-signing.md)）である。
- 長く使えるトークンの表はない。作らないと決めたからである（[ADR-0007](../../decisions/0007-extension-registry-supply-chain.md)）。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ account_passkeys : "registers"
    accounts ||--o{ publisher_members : "belongs"
    publishers ||--|{ publisher_members : "has"
    publishers ||--o{ trusted_ci_bindings : "trusts"
    trusted_ci_bindings ||--o{ publish_credentials : "issues"
    publishers ||--o{ publisher_stops : "stopped by"
    accounts ||--o{ passkey_assertions : "signs"
    account_passkeys ||--o{ passkey_assertions : "verified by"

    accounts {
        uuid account_id PK
        text email UK
        text status
    }
    account_passkeys {
        bytea credential_id PK
        uuid account_id FK
        bytea public_key
    }
    publishers {
        uuid publisher_id PK
        text name UK
        text status
    }
    publisher_stops {
        uuid publisher_stop_id PK
        uuid publisher_id FK
        text scope
        timestamptz lifted_at
    }
    publisher_members {
        uuid publisher_id PK
        uuid account_id PK
        text role
    }
    trusted_ci_bindings {
        uuid binding_id PK
        uuid publisher_id FK
        text repository
        timestamptz active_from
    }
    publish_credentials {
        uuid credential_id PK
        uuid binding_id FK
        text jti UK
        bytea bundle_sha256
    }
    passkey_assertions {
        uuid assertion_id PK
        text purpose
        bytea payload_sha256
    }
```

## 2. 表

### 2.1 `accounts`

公開者側の人。S1 で約 150 行（見込み）。区分：個人。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | NOT NULL | 主キー |
| `email` | `text` | NULL | 連絡のメール。小文字に揃えて一意。消した後は NULL |
| `status` | `text` | NOT NULL | `CHECK (active・suspended・deleted)` |
| `created_at`・`deleted_at` | `timestamptz` | `created_at` は NOT NULL | |

- 本人確認書類は持たない。削除依頼が来たら、`email` を NULL にし、行は残す。公開の証拠が指すからである（期間は法務の確認待ち。L1）。

### 2.2 `account_passkeys`

`credential_id`（主キー）、`account_id`、`public_key`、`sign_count`、`label`、`is_backup`、`created_at`、`revoked_at`。1 人 10 個まで。取り消しても行は残す。

- `owner` が 1 人の公開者では、予備を入れて 2 つ以上を求める。数の検査は、`owner` を減らす・資格情報を消す操作のトランザクションの中で、公開者の行を掛けてから行う。

### 2.3 `publishers`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `publisher_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | 英小文字・数字・`-` |
| `normalized_name` | `text` | NOT NULL | `-` を除いた形。一意。消しても残す |
| `status` | `text` | NOT NULL | `active`・`publish_stopped`・`suspended`・`deleted`。`deleted` のほかは、残っている停止（2.8 節）から求める値 |
| `verified_domain`・`verified_at` | | NULL | ドメインの印 |
| `ownership_changed_at` | `timestamptz` | NULL | 譲渡・復旧の時刻。DT-REG-001 の 10 行目（30 日） |
| `publish_allowed_from` | `timestamptz` | NULL | 譲渡・復旧の 72 時間後 |
| `auto_update_hold_until` | `timestamptz` | NULL | 同じく 7 日後。`control` の `hold` を出す元 |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.4 `publisher_members`

`(publisher_id, account_id)` が主キー。`role`（`owner`・`publisher`）、`active_from`、`added_by`。`owner` の追加は、別の `owner` が認めればすぐ、認めなければ 72 時間後に有効になる。

### 2.5 `trusted_ci_bindings`

`binding_id`、`publisher_id`、`issuer`、`repository`、`workflow`、`environment`、`active_from`、`revoked_at`。生きている行は `(publisher_id, issuer, repository, workflow, environment)` で一意（部分索引）。変更は、取り消しと新しい行で表す。

### 2.6 `publish_credentials`

CI の OIDC と引き換えに渡す、15 分・1 回の資格情報。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `uuid` | NOT NULL | 主キー |
| `binding_id`・`extension_name` | | NOT NULL | |
| `issuer`・`jti` | `text` | NOT NULL | `(issuer, jti)` で一意。使い回しをここで止める |
| `bundle_sha256` | `bytea` | NOT NULL | 32 バイト |
| `token_hash` | `bytea` | NOT NULL | 資格情報のハッシュ。値は持たない |
| `expires_at`・`used_at` | `timestamptz` | `expires_at` は NOT NULL | 使う時は `used_at IS NULL` を条件にした 1 つの UPDATE |

- 30 日で消す。OIDC のトークンの期限は 30 日よりずっと短いので、消しても使い回せない。公開の証拠は `publication_evidence` にコピーする。

### 2.7 `passkey_assertions`

人の承認を表すパスキーの応答は、公開者のものも運営のものも、すべてこの 1 つの形で持つ。ほかの表は `assertion_id` で指す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `assertion_id` | `uuid` | NOT NULL | 主キー |
| `actor_kind` | `text` | NOT NULL | `account`・`operator` |
| `account_id`・`operator_id` | `uuid` | NULL | `actor_kind` に合う方だけ NOT NULL（`CHECK`） |
| `credential_id` | `bytea` | NOT NULL | どのパスキーか |
| `purpose` | `text` | NOT NULL | 下の表 |
| `payload_sha256` | `bytea` | NOT NULL | 承認したコンテンツハッシュ。中身の形は `purpose` ごとに決め、並びを揃えて作る |
| `challenge_nonce` | `bytea` | NOT NULL | 一意。同じ応答を 2 回使えない |
| `client_data_json`・`authenticator_data`・`signature` | `bytea` | NOT NULL | 確認し直すための、元の応答 |
| `verified_at` | `timestamptz` | NOT NULL | |

| `purpose` | `payload_sha256` の元 | 指す表 |
| --- | --- | --- |
| `publish` | 拡張の名前、バージョン、バンドルの SHA-256 | `publication_evidence` |
| `credential_change` | 公開者、追加する・替える・外す資格情報 | なし（署名側へ渡す） |
| `yank` | 拡張、バージョン、理由 | `extension_version_events` |
| `review` | バージョン、バンドルの SHA-256、判断 | `approvals` |
| `control` | `control_entries` の 1 行の中身 | `approvals` |
| `expedite` | バージョン、`expedited` | `approvals` |
| `app_targets` | 出す `targets` の全体のハッシュ | `approvals` |

- challenge は `SHA-256(purpose ‖ payload_sha256 ‖ challenge_nonce)` にする。画面が表示した中身と、署名した中身を結ぶ。
- 行は変えず、消さない。参照先の証拠が不要になる時がないからである。S1 で年 約 5,000 行（見込み）。

### 2.8 `publisher_stops`

公開者を止めた理由。**1 件に 1 行**で、`lifted_at` が空の行が 1 つでもあれば止まっている（[extension-registry.md](../extension-registry.md) の 4.3 節）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `publisher_stop_id` | `uuid` | NOT NULL | 主キー |
| `publisher_id` | `uuid` | NOT NULL | |
| `scope` | `text` | NOT NULL | `publish`（新しい公開を受けない）・`all`（資格情報も使えない） |
| `version_id` | `uuid` | NULL | 検査が止めた時の、そのバージョン（DT-REG-001 の 5 行目）。人が止めた時は NULL |
| `reason_code` | `text` | NOT NULL | |
| `placed_at` | `timestamptz` | NOT NULL | |
| `lifted_at` | `timestamptz` | NULL | 外した時刻 |

- 索引：`(publisher_id) WHERE lifted_at IS NULL`。一意にしない。
- `publishers.status` は、公開者の行をロックしてから求め、同じトランザクションで書く。`all` の行が残っていれば `suspended`、`publish` の行だけなら `publish_stopped`、1 行もなければ `active`。
- 人が追加する・外す操作は、`operator_audit` に残す。行は消さない。S1 で年に数件（見込み）。
