# Data model: アカウントと家族

買い手のアカウント、連絡先と生年月日の保管庫、年齢区分、家族、共有、保護者の承認、未成年の取り消し。振る舞いは [family-and-minors.md](../family-and-minors.md)。アカウントの置き場所は [ADR-0100](../../decisions/0100-account-rows-and-vault-schema.md)。

- **開発者と、開発者に表示する画面の役割は、この節の表を 1 つも読めない。**
- 生年月日、名前、連絡先は `account_vault` だけにある。ほかの表・ログ・通知・outbox にコピーしない。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--|| account_vault : "保管庫"
    accounts ||--o| account_age_bands : "区分"
    families ||--o{ family_members : "人"
    accounts ||--o{ family_members : "入る"
    accounts ||--o| share_settings : "共有の既定"
    entitlements ||--o{ entitlement_shares : "元の権利"
    accounts ||--o{ entitlement_shares : "受ける人"
    purchase_intents ||--o| approval_requests : "承認リクエスト"
    approval_requests |o--o| orders : "1 回だけ"
    accounts ||--o{ guardian_app_consents : "許可"
    orders ||--o{ minor_cancellation_cases : "取り消し"

    accounts {
        uuid account_id PK
        char storefront
        text state
        timestamptz close_requested_at
        timestamptz close_notified_at
    }
    account_vault {
        uuid account_id PK, FK
    }
    account_age_bands {
        uuid account_id PK, FK
        text band
        text source
    }
    families {
        uuid family_id PK
        timestamptz closed_at
    }
    family_members {
        uuid family_id PK, FK
        uuid account_id PK, FK
        timestamptz joined_at PK
        text role
        timestamptz left_at
    }
    share_settings {
        uuid account_id PK, FK
        text scope
    }
    entitlements {
        uuid account_id PK, FK
        uuid entitlement_id PK
        text source_type
        timestamptz valid_until
        timestamptz revoked_at
    }
    entitlement_shares {
        uuid owner_account_id PK, FK
        uuid owner_entitlement_id PK, FK
        uuid member_account_id PK, FK
        uuid entitlement_id
    }
    purchase_intents {
        uuid purchase_intent_id PK
        uuid account_id FK
        uuid product_id
        text result
    }
    approval_requests {
        uuid approval_request_id PK
        uuid child_account_id FK
        bytea payload_hash
        text state
    }
    orders {
        uuid order_id PK
        uuid account_id FK
        uuid developer_id
        text state
    }
    guardian_app_consents {
        uuid child_account_id PK, FK
        uuid app_id PK
        timestamptz withdrawn_at
    }
    minor_cancellation_cases {
        uuid case_id PK
        uuid order_id FK
        text state
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `accounts`

買い手のアカウント。名前も連絡先も持たない。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：subject。
- 量：約 1,000 万行（端末と同じ桁）。保持：退会後は `closed` の行だけを `legal.retention` まで残す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外へ出さない |
| `storefront` | `char(2)` | 不可 | 契約の国 |
| `state` | `text` | 不可 | `active`・`suspended`・`closed` |
| `close_requested_at` | `timestamptz` | 可 | 本人が退会を依頼した時刻。取り消したら空に戻す |
| `close_notified_at` | `timestamptz` | 可 | 退会の通知を、メールの事業者へ渡せた時刻。ここから 24 時間は進めない。取り消した時と、大阪へ切り替えた時は空に戻す |
| `closed_at` | `timestamptz` | 可 |  |
| `row_version` | `bigint` | 不可 |  |

- `catalog` の `ratings`・`search_history` は、この ID を持つが外部キーは張れない。退会は outbox の `account.closed` で伝える。

### 2.2 `account_vault`

名前、連絡先、生年月日。スキーマ `vault` に置く。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：vault。
- 量：約 1,000 万行。保持：退会で消す。保全フラグがあれば残す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `name_enc`・`email_enc`・`phone_enc` | `bytea` | 可 | アカウントごとのデータ鍵で暗号化 |
| `email_hash` | `bytea` | 不可 | HMAC。一意 |
| `previous_emails_enc` | `bytea` | 可 | 30 日以内に変えた前のアドレスの一覧（アドレス、使い始めと終わりの日時）をまとめて暗号化したもの。通知と、強い復旧だけに使う（[accounts-and-sign-in.md](../accounts-and-sign-in.md)） |
| `birth_date_enc` | `bytea` | 可 |  |
| `data_key_ref` | `text` | 不可 | 消すときは鍵も捨てる |
| `psp_customer_ref` | `text` | 可 | 支払いの手段は提供者側にある |

- `SELECT` をどのロールにも与えない。目的を書く関数（連絡を送る、区分を計算する、本人に表示する、案件で 1 件を表示する）だけを通す。運用者が 1 件を見る関数は、`audit_events` を同じトランザクションで書く。機械の目的（連絡、区分の計算）と本人の表示は件数だけを数える。監査ログのハッシュチェーンを 1 件ずつ進めると、そこで並ぶためである。

### 2.3 `account_age_bands`

年齢区分。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：subject。
- 量：約 1,000 万行。保持：退会まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `band` | `text` | 不可 | `under_13`・`13_17`・`adult`・`unknown` |
| `source` | `text` | 不可 | `self_declared`・`guardian_set`・`verified` |
| `band_table_version` | `text` | 不可 | `legal.age_bands` のバージョン |
| `changed_at` | `timestamptz` | 不可 |  |

- 弱い出どころで、強い出どころの値を上書きできない（トリガー）。
- 区分が変わる日は持たない。誕生日の処理は保管庫の関数が毎日「今日変わる人」だけを返す。

### 2.4 `families`

家族。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：subject。
- 量：約 100 万行（想定）。保持：閉じてから 1 年（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `family_id` | `uuid` | 不可 | 主キー。外へ出さない |
| `organizer_account_id` | `uuid` | 不可 | 外部キー |
| `closed_at` | `timestamptz` | 可 |  |

### 2.5 `family_members`

家族の人。6 人まで。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：subject。
- 量：約 300 万行。保持：抜けてから 1 年（想定。365 日に 2 回の数え方に使う）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `family_id` | `uuid` | 不可 | 主キー。外部キー |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `joined_at` | `timestamptz` | 不可 | 主キー |
| `role` | `text` | 不可 | `organizer`・`guardian`・`adult`・`child` |
| `free_acquisition_exempt` | `boolean` | 不可 | 13〜17 歳の無料の入手だけ、承認を外したか |
| `left_at` | `timestamptz` | 可 |  |
| `leave_reason` | `text` | 可 |  |

- 部分一意：`(account_id) WHERE left_at IS NULL`。同時に 1 つの家族だけ。

### 2.6 `share_settings`

購入済みアイテムを家族に表示する範囲。既定は `none`。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：subject。
- 量：約 300 万行。保持：退会まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `scope` | `text` | 不可 | `none`・`all_new` |
| `product_overrides` | `jsonb` | 不可 | 商品ごとの上書き |

### 2.7 `entitlement_shares`

共有の元と先。先の権利の行は `entitlements` にある。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 500 万行（想定）。保持：権利と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `owner_account_id` | `uuid` | 不可 | 主キー。外部キー |
| `owner_entitlement_id` | `uuid` | 不可 | 主キー。外部キー |
| `member_account_id` | `uuid` | 不可 | 主キー。外部キー |
| `entitlement_id` | `uuid` | 不可 | 受けた側の権利 |
| `ends_reason` | `text` | 可 | 終わった理由 |
| `grace_ends_at` | `timestamptz` | 可 | 抜けた後の 7 日 |

### 2.8 `approval_requests`

保護者の承認リクエスト。1 回だけ使える。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 100 万行/月（想定）。保持：注文と同じ。注文にならなければ 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_request_id` | `uuid` | 不可 | 主キー |
| `purchase_intent_id` | `uuid` | 不可 | 外部キー |
| `child_account_id` | `uuid` | 不可 | 外部キー |
| `snapshot` | `jsonb` | 不可 | 商品、改訂、額、期間、次の請求、区分 |
| `payload_hash` | `bytea` | 不可 |  |
| `state` | `text` | 不可 | `pending`・`approved`・`denied`・`expired`・`withdrawn`・`superseded`・`ordered` |
| `expires_at` | `timestamptz` | 不可 | 24 時間 |
| `decided_by` | `uuid` | 可 | 外部キー。保護者のアカウント |
| `signature` | `bytea` | 可 | 保護者のパスキー署名 |

- CHECK：`approved`・`ordered` なら `decided_by` と `signature` が NOT NULL。
- 索引：`(expires_at) WHERE state='pending'`。
- 部分一意：`(purchase_intent_id) WHERE state IN ('pending','approved','ordered')`。価格が変わって作り直した依頼は、前の行を `superseded` にする。

### 2.9 `guardian_app_consents`

前に承認したアプリの許可と、その取り消し。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 500 万行（想定）。保持：子どもが 18 歳になるか、退会まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `child_account_id` | `uuid` | 不可 | 主キー。外部キー |
| `app_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `granted_by` | `uuid` | 不可 | 外部キー |
| `granted_at` | `timestamptz` | 不可 |  |
| `withdrawn_at` | `timestamptz` | 可 | 取り消し。通知 `guardian_consent.withdrawn` の元 |

### 2.10 `minor_cancellation_cases`

未成年の取り消しの案件。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 1,000 行/月（想定）。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `case_id` | `uuid` | 不可 | 主キー |
| `order_id` | `uuid` | 不可 | 外部キー |
| `state` | `text` | 不可 | `received`・`collecting`・`review`・`accepted`・`not_accepted`・`closed` |
| `facts` | `jsonb` | 不可 | 注文時の区分・出どころ・承認のコピー |
| `reason_code` | `text` | 可 |  |
| `decided_by` | `text` | 可 |  |
| `legal_config_version` | `text` | 不可 | 適用した基準 |

## 3. 決めたこと

- 買い手のアカウントの行 `accounts` と、保管庫 `account_vault` の置き場所を [ADR-0100](../../decisions/0100-account-rows-and-vault-schema.md)（`proposed`）で決めた。領域の文書は「アカウントの保管庫」と書くだけで、どのクラスタのどの表かを決めていなかった。
- `guardian_app_consents` を追加した。[family-and-minors.md](../family-and-minors.md) の 4.7 節の取り消しを、置く表がなかった。
- サインインの手段（パスキー、セッション、復旧）の表は、[sign-in.md](sign-in.md) に置く。
