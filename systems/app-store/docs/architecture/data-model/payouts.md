# Data model: 開発者への支払い

締め、一括、承認、支払い、保留、受け取りの口座、源泉徴収、明細。振る舞いは [developer-payouts.md](../developer-payouts.md)。

- 状態は `applyPayoutEvent()` だけが書き、仕訳と同じトランザクションにする。
- 口座番号は持たない。提供者の参照と末尾 4 桁だけを置く。

## 1. ER 図

```mermaid
erDiagram
    close_periods ||--o{ payout_batches : "月"
    payout_batches ||--o{ payout_approvals : "2 人"
    payout_batches ||--o{ payouts : "一括"
    payouts ||--o{ payout_events : "遷移"
    payouts ||--o{ payout_holds : "保留"
    payout_accounts ||--o{ payouts : "受け取り"
    withholding_rules |o--o{ payouts : "源泉"
    treaty_documents |o--o{ payouts : "届け出"
    close_periods ||--o{ developer_statements : "明細"

    close_periods {
        integer yyyymm PK
        text state
    }
    payout_batches {
        uuid batch_id PK
        text run_kind
        text state
        bytea content_hash
    }
    payout_approvals {
        uuid batch_id PK, FK
        text approver_id PK
        bytea content_hash
    }
    payouts {
        uuid payout_id PK
        uuid developer_id
        integer attempt
        text state
    }
    payout_events {
        uuid payout_id PK, FK
        integer event_no PK
    }
    payout_holds {
        uuid hold_id PK
        uuid payout_id FK
        text reason_code
    }
    payout_accounts {
        uuid payout_account_id PK
        uuid developer_id
        text name_match
    }
    withholding_rules {
        uuid withholding_rule_id PK
        integer rate_bps
        tstzrange valid
    }
    treaty_documents {
        uuid treaty_document_id PK
        uuid developer_id
    }
    developer_statements {
        uuid developer_id PK
        char currency PK
        integer yyyymm PK, FK
        bytea lines_hash
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `close_periods`

月の締め。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：12 行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `yyyymm` | `integer` | 不可 | 主キー |
| `state` | `text` | 不可 | `open`・`checking`・`closed` |
| `recon_summary` | `jsonb` | 不可 | 照合 6 種類の結果。差があれば閉じない |
| `closed_by` | `text` | 可 |  |
| `closed_at` | `timestamptz` | 可 |  |

- 閉じた月を開け直さない。遅れた仕訳は翌月に入る。

### 2.2 `payout_batches`

支払いの一括。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：月に 1〜3 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `batch_id` | `uuid` | 不可 | 主キー |
| `yyyymm` | `integer` | 不可 | 外部キー |
| `run_kind` | `text` | 不可 | `first`・`rerun` |
| `run_no` | `integer` | 不可 | `(yyyymm, run_no)` で一意 |
| `pay_on` | `date` | 不可 | 支払いの日。`business_days` を引いて決める |
| `state` | `text` | 不可 | `draft`・`approved`・`executing`・`completed` |
| `content_hash` | `bytea` | 不可 | 件数・合計・一人ごとの額・口座の参照のハッシュ |
| `created_by` | `text` | 不可 |  |

### 2.3 `payout_approvals`

一括の承認。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：audit。
- 量：1 つの一括に 2 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `batch_id` | `uuid` | 不可 | 主キー。外部キー |
| `approver_id` | `text` | 不可 | 主キー |
| `content_hash` | `bytea` | 不可 |  |
| `signature` | `bytea` | 不可 | パスキーの署名 |
| `signed_at` | `timestamptz` | 不可 |  |

- 作った人は書けない（トリガー）。`content_hash` が一括の現在の値と違えば無効。

### 2.4 `payouts`

開発者への 1 回の支払い。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 5,000 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `payout_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `currency` | `char(3)` | 不可 |  |
| `yyyymm` | `integer` | 不可 | 外部キー |
| `attempt` | `integer` | 不可 | `(developer_id, currency, yyyymm, attempt)` で一意 |
| `batch_id` | `uuid` | 可 | 外部キー |
| `state` | `text` | 不可 | `scheduled`・`held`・`submitted`・`paid`・`failed`・`unknown`・`returned`・`superseded` |
| `gross_amount`・`withholding_amount`・`net_amount` | `bigint` | 不可 | 円 |
| `withholding_rule_id` | `uuid` | 可 | 外部キー |
| `treaty_document_id` | `uuid` | 可 | 外部キー |
| `payout_account_id` | `uuid` | 不可 | 外部キー |
| `request_ref` | `uuid` | 不可 | 提供者への冪等キー。呼ぶ前に書く。一意 |
| `payout_currency` | `char(3)` | 可 |  |
| `fx_rate` | `numeric(20,10)` | 可 | 提供者が実行した率 |
| `foreign_amount` | `bigint` | 可 |  |
| `row_version` | `bigint` | 不可 |  |

- 部分一意：`(developer_id, currency) WHERE state IN ('scheduled','held','submitted','unknown')`。
- CHECK：`gross = withholding + net`、`net > 0`。

### 2.5 `payout_events`

支払いの遷移。追記だけ。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 2 万行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `payout_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `cause` | `text` | 不可 |  |
| `provider_payload_hash` | `bytea` | 可 |  |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.6 `payout_holds`

支払いの保留。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：月に数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `payout_id` | `uuid` | 不可 | 外部キー |
| `reason_code` | `text` | 不可 | `amount_jump`・`first_large`・`account_changed`・`case_open`・`capability_closed`・`transfer_reserve`・`tax_rule_missing`・`legal_unset`・`balance_changed` |
| `placed_by` | `text` | 不可 | 規則か人 |
| `review_at` | `timestamptz` | 不可 | 見直しの日 |
| `released_by` | `text[]` | 可 | 2 人 |
| `released_at` | `timestamptz` | 可 |  |

- 理由を開発者に出す。`case_open` は、案件の中身を出さない。

### 2.7 `payout_accounts`

受け取りの口座の参照。番号は提供者にある。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：vault。
- 量：約 6,000 行。保持：契約の終わりから `legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `payout_account_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `provider_ref` | `text` | 不可 |  |
| `last4` | `text` | 不可 |  |
| `name_match` | `text` | 不可 | `matched`・`mismatched`・`unknown` |
| `changed_at` | `timestamptz` | 不可 | 14 日の保留の起点 |
| `active` | `boolean` | 不可 | `(developer_id) WHERE active` で一意 |

### 2.8 `withholding_rules`

源泉徴収の率の表。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `withholding_rule_id` | `uuid` | 不可 | 主キー |
| `country`・`entity_kind`・`income_kind`・`treaty_status` | `text` | 不可 | 引く鍵。期間と合わせて 5 つ |
| `rate_bps` | `integer` | 不可 |  |
| `valid` | `tstzrange` | 不可 |  |
| `approval_ref` | `text` | 不可 |  |

- 排他制約：鍵が同じで、期間が重ならない。

### 2.9 `treaty_documents`

租税条約の届出書の参照。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：vault。
- 量：数百行。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `treaty_document_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `kind` | `text` | 不可 |  |
| `object_ref` | `text` | 不可 | 書類（S3。暗号化） |
| `expires_on` | `date` | 可 |  |
| `verified_by` | `text` | 可 |  |

### 2.10 `developer_statements`

開発者の月の明細。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 5,000 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `currency` | `char(3)` | 不可 | 主キー |
| `yyyymm` | `integer` | 不可 | 主キー。外部キー |
| `lines_hash` | `bytea` | 不可 | 明細の行のハッシュ |
| `object_key` | `text` | 不可 | 書き出し（S3） |

- 明細に、買い手の番号を入れない。`app_account_ref` も入れない。

### 2.11 `business_days`

銀行の休業日。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：約 120 行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `holiday` | `date` | 不可 | 主キー |
| `country` | `char(2)` | 不可 | 主キー |
| `reason` | `text` | 不可 |  |

## 3. 決めたこと

- 月の列は、`close_periods`・`payouts`・`developer_statements` のどれも `yyyymm` に揃えた（元の案では `period` と混ざっていた）。
