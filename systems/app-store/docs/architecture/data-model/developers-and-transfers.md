# Data model: 開発者と譲渡

開発者の登録と確認、組織の利用者と役割、契約への同意、制限、アプリの持ち主の期間と譲渡。振る舞いは [developer-accounts.md](../developer-accounts.md)、証明書は [signing.md](signing.md)、異議は [review.md](review.md) の `appeals` にある。

- 正本はすべて `catalog` にある。`commerce` と `ledger` は、持ち主の期間のコピーだけを持つ（[data-model.md](../data-model.md) の 3.4 節）。
- 能力（`submit`・`publish`・`maintain`・`sell`・`payout`）は、下の表から計算する（DT-DEV-001）。列に持たない。`sell` と `payout` に必要な税区分は `ledger` にあるので、`ledger-service` の API で引く。引けなければ閉じる。

## 1. ER 図

```mermaid
erDiagram
    developers ||--o{ developer_verifications : "確かめ"
    developers ||--o{ identity_links : "突き合わせ"
    developers ||--o{ developer_members : "所属"
    portal_users ||--o{ developer_members : "役割"
    developers ||--o{ developer_invitations : "招待"
    agreement_versions ||--o{ agreement_acceptances : "同意"
    developers ||--o{ agreement_acceptances : "同意"
    developers ||--o{ developer_restrictions : "制限"
    developers ||--o{ developer_api_keys : "発行"
    developers ||--o{ developer_org_events : "操作の記録"
    developers ||--o{ app_ownership_periods : "持つ期間"
    app_transfers |o--o| app_ownership_periods : "始める"
    app_transfers ||--o{ account_ref_mappings : "番号の対応"

    developers {
        uuid developer_id PK
        text kind
        text display_name
        text state
    }
    developer_verifications {
        uuid verification_id PK
        uuid developer_id FK
        text result
    }
    identity_links {
        text hash_kind PK
        bytea link_hash PK
        uuid developer_id PK, FK
    }
    developer_members {
        uuid developer_id PK, FK
        uuid user_id PK, FK
        text role
    }
    developer_invitations {
        uuid invitation_id PK
        uuid developer_id FK
        bytea token_hash
        timestamptz expires_at
    }
    portal_users {
        uuid user_id PK
        bytea email_hash
    }
    agreement_versions {
        text agreement_kind PK
        integer version PK
    }
    agreement_acceptances {
        uuid developer_id PK, FK
        text agreement_kind PK, FK
        integer version PK, FK
    }
    developer_restrictions {
        uuid restriction_id PK
        uuid developer_id FK
        text level
    }
    developer_api_keys {
        uuid key_id PK
        uuid developer_id FK
        timestamptz expires_at
    }
    developer_org_events {
        uuid developer_id PK, FK
        timestamptz occurred_at PK
        uuid event_id PK
        text operation
    }
    app_ownership_periods {
        uuid app_id PK, FK
        timestamptz valid_from PK
        uuid developer_id FK
        bigint source_version
    }
    app_transfers {
        uuid transfer_id PK
        uuid app_id FK
        text state
        timestamptz effective_at
    }
    account_ref_mappings {
        uuid transfer_id PK
        uuid old_ref PK
        uuid developer_id
        timestamptz expires_at
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `developers`

開発者（個人か組織）。1 行が 1 つの組織で、ほかの文書の「組織」と同じ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public・vault。
- 量：約 5 万行（公開アプリと同じ桁。想定）。保持：契約の終わりから `legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `individual`・`organisation` |
| `display_name` | `text` | 不可 | 店の画面に出す名前。変更は R1 |
| `legal_name_enc` | `bytea` | 不可 | 正式な名前。`vault` の鍵で暗号化 |
| `corporate_number` | `text` | 可 | 法人番号。`organisation` で国内なら必須（CHECK） |
| `country` | `char(2)` | 不可 | 契約の国 |
| `category` | `text` | 不可 | `standard`・`student`・`nonprofit` |
| `state` | `text` | 不可 | `started`・`verifying`・`needs_input`・`manual_review`・`verified`・`refused` |
| `row_version` | `bigint` | 不可 | 同時の更新を 1 つにする |

- 索引：`(state, created_at)`（確認待ち行列）。
- RLS：自分の組織の行だけ。

### 2.2 `developer_verifications`

本人と組織の確認の 1 回分。書類の画像は持たない。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 1.5 万行/年（新規 100 件/日のうち確認まで進むものと、年 1 回の再確認）。保持：`developers` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `verification_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `provider`・`provider_ref` | `text` | 不可 | 提供者と、その番号。組で一意 |
| `result` | `text` | 不可 | `passed`・`failed`・`needs_input`・`expired` |
| `verified_at` | `timestamptz` | 可 |  |
| `next_due_at` | `timestamptz` | 可 | 次の確認の期日。既定は 1 年後 |

- 追記だけ。最新の行を現在の結果とする。
- 索引：`(next_due_at)`。

### 2.3 `identity_links`

同じ人・会社・口座・鍵を見つけるためのハッシュ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 20 万行。保持：`developers` と同じ。止めた開発者の行は残す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hash_kind` | `text` | 不可 | 主キー。`person`・`corporate`・`bank`・`key` |
| `link_hash` | `bytea` | 不可 | 主キー。KMS の鍵による HMAC |
| `developer_id` | `uuid` | 不可 | 主キー。外部キー |
| `key_version` | `integer` | 不可 | HMAC の鍵のバージョン |

- 読めるのは確認の担当の役割だけ。開発者の画面と API の役割には `SELECT` を与えない。
- 重なりだけで登録を拒否しない（人の待ち行列に入れる）。

### 2.4 `portal_users`

開発者の画面に入る人。買い手のアカウント（`accounts`）とは別の表。パスキー、セッション、復旧は [sign-in.md](sign-in.md) の `portal_*` の 5 表にある。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 10 万行。保持：最後の所属が終わってから 1 年（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `user_id` | `uuid` | 不可 | 主キー |
| `email_enc` | `bytea` | 不可 | `vault` の鍵で暗号化 |
| `email_hash` | `bytea` | 不可 | HMAC。一意 |
| `disabled_at` | `timestamptz` | 可 |  |

### 2.5 `developer_members`

組織内の役割。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 15 万行。保持：外れてから 18 か月。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。外部キー |
| `user_id` | `uuid` | 不可 | 主キー。外部キー |
| `role` | `text` | 不可 | `owner`・`admin`・`developer`・`finance`・`support` |
| `app_scope` | `uuid[]` | 可 | NULL はすべてのアプリ |
| `last_used_at` | `timestamptz` | 可 |  |
| `removed_at` | `timestamptz` | 可 | これより前に作った招待では戻れない |

- 部分一意：`(developer_id) WHERE role='owner' AND removed_at IS NULL`。`owner` は 1 人。
- 1 組織 500 人まで（トリガー）。

### 2.6 `agreement_versions`

契約のバージョン。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：年に数行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `agreement_kind` | `text` | 不可 | 主キー。配布・有料・別の経路の 3 種類 |
| `version` | `integer` | 不可 | 主キー |
| `body_hash` | `bytea` | 不可 | 本文（S3）のハッシュ |
| `effective_at`・`consent_due_at` | `timestamptz` | 不可 | 効く日時と、同意の期日（既定は 60 日後） |

### 2.7 `agreement_acceptances`

契約への同意。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 5 万行/年。保持：契約の終わりから `legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。外部キー |
| `agreement_kind` | `text` | 不可 | 主キー。外部キー |
| `version` | `integer` | 不可 | 主キー。外部キー |
| `accepted_by` | `uuid` | 不可 | 外部キー。`portal_users` |
| `accepted_at` | `timestamptz` | 不可 |  |

- 追記だけ。

### 2.8 `developer_restrictions`

アカウントの制限。適用する行と外す行を追加していく。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：年に数百行。保持：消さない（決定の記録）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `restriction_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `level` | `text` | 不可 | `submission_hold`・`account_suspended`・`account_terminated` |
| `effect` | `text` | 不可 | `apply`・`lift` |
| `lifts_restriction_id` | `uuid` | 可 | 外部キー。`lift` のとき、外す行 |
| `reason_code` | `text` | 不可 | 理由の区分 |
| `evidence_ref` | `text` | 不可 | 案件・所見・届け出の参照 |
| `decided_by` | `text[]` | 不可 | 運用者の ID。段階ごとに 1・2・3 人以上 |
| `starts_at`・`ends_at` | `timestamptz` | 可 | `ends_at` は `submission_hold` で必須になることがある |
| `automatic` | `boolean` | 不可 | 規則が置いた 72 時間の `submission_hold` |

- CHECK：`cardinality(decided_by)` が段階の人数以上（`automatic` は 0 人）。`automatic` なら `level='submission_hold'` で `ends_at <= starts_at + 72 時間`。
- 追記だけ。効いている制限は、`apply` で `lift` がなく、期限の前の行。

### 2.9 `developer_api_keys`

開発者のサーバーが履歴と取引を引く鍵。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：secret。
- 量：約 1 万行。保持：失効から 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `secret_hash` | `bytea` | 不可 | 鍵の値は発行時だけ表示し、ハッシュを置く |
| `environment` | `text` | 不可 | `production`・`sandbox` |
| `issued_by` | `uuid` | 不可 | 外部キー。`portal_users` |
| `expires_at` | `timestamptz` | 不可 | 発行から 1 年 |
| `revoked_at` | `timestamptz` | 可 |  |

- 有効なものは 1 組織 10 個まで（トリガー）。

### 2.10 `developer_org_events`

組織の監査ログ。役割の変更、重い操作、CI の資格情報の発行。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：audit。
- 量：約 200 万行/年。保持：18 か月（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。外部キー |
| `occurred_at` | `timestamptz` | 不可 | 主キー |
| `event_id` | `uuid` | 不可 | 主キー |
| `user_id` | `uuid` | 不可 | 外部キー |
| `operation` | `text` | 不可 |  |
| `target_ref` | `text` | 不可 | 相手の ID |
| `reauthenticated` | `boolean` | 不可 | パスキーの追加確認をしたか |

- 追記だけ。月ごとに分ける。`owner` と `admin` だけが読む。ストアの運用者の記録（`audit_events`）とは別の表。

### 2.11 `app_ownership_periods`

アプリの持ち主の期間。**持ち主の正本**。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 6 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `valid_from` | `timestamptz` | 不可 | 主キー |
| `valid_to` | `timestamptz` | 可 | NULL は続いている |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `transfer_id` | `uuid` | 可 | 外部キー。譲渡で始まった期間 |
| `source_version` | `bigint` | 不可 | コピーの順番。アプリごとに 1 ずつ増える |

- 排他制約：`EXCLUDE USING gist (app_id WITH =, tstzrange(valid_from, valid_to) WITH &&)`。すき間がないことは、期間を閉じる行と始める行を同じトランザクションで書く関数と、毎日の検査で守る。
- `valid_to` を入れる更新だけを許す。

### 2.12 `app_transfers`

アプリの譲渡。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：年に数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `transfer_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `from_developer_id`・`to_developer_id` | `uuid` | 不可 | 外部キー。2 つは違う（CHECK） |
| `state` | `text` | 不可 | `requested`・`accepted`・`reviewing`・`scheduled`・`completed`・`cancelled` |
| `submission_id` | `uuid` | 可 | 外部キー。譲渡の提出（種類 `transfer`） |
| `decision_id` | `uuid` | 可 | 外部キー。審査の決定 |
| `effective_at` | `timestamptz` | 可 | `scheduled` で必須。承認から 24 時間以上先 |
| `commerce_ack_at`・`ledger_ack_at` | `timestamptz` | 可 | 期間のコピーを受け取った時刻 |
| `row_version` | `bigint` | 不可 |  |

- CHECK：`state='completed'` なら 2 つの受け取りの時刻が NOT NULL。
- 部分一意：`(app_id)` は終わっていない行で 1 つ。

### 2.13 `account_ref_mappings`

譲渡後に、新しい持ち主へ渡す番号の対応表。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：譲渡 1 回につき有効な買い手の数。保持：90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `transfer_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `old_ref` | `uuid` | 不可 | 主キー。前の持ち主に表示していた `app_account_ref` |
| `new_ref` | `uuid` | 不可 | 新しい持ち主の `app_account_ref`。`(transfer_id, new_ref)` で一意 |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし）。読んでよい、新しい持ち主 |
| `expires_at` | `timestamptz` | 不可 |  |

- 有効な権利を持つ人の行だけを作る。`account_id` を置かない。
- RLS：`developer_id` が一致し、`expires_at` の前の行だけ。前の持ち主には表示しない。

### 2.14 `developer_invitations`

組織への招待（[developer-accounts.md](../developer-accounts.md) の 10 節）。リンクは 7 日、1 回だけ。2026-12-24 に追加した。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：vault。
- 量：約 2 万行/年（想定）。保持：受けた・取り消した・切れた日から 90 日（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `invitation_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `email_enc` | `bytea` | 不可 | 招待先。`vault` の鍵で暗号化 |
| `email_hash` | `bytea` | 不可 | HMAC。受ける人の `portal_users.email_hash` と比べる |
| `role` | `text` | 不可 | `admin`・`developer`・`finance`・`support`。`owner` は招待で作らない |
| `app_scope` | `uuid[]` | 可 | NULL はすべてのアプリ |
| `token_hash` | `bytea` | 不可 | SHA-256。一意 |
| `invited_by` | `uuid` | 不可 | `portal_users` |
| `expires_at` | `timestamptz` | 不可 | 作成から 7 日 |
| `accepted_at`、`revoked_at` | `timestamptz` | 可 |  |

- 受ける時は、有効な行を 1 つの `UPDATE` で取り、同じトランザクションで `developer_members` を書く。

## 3. 決めたこと

- **ほかの表の `org_id` は `developer_id` と同じもの**なので、`developer_id` に揃えた。組織と個人を分ける別の ID は作らない。
- アプリに `developer_id` の列を置かない。現在の持ち主も `app_ownership_periods` から時刻で引く。譲渡の境目で、2 つの正本ができないようにするためである。
