# Data model: 価格・税・台帳

価格の段階と予定、為替、手数料、税、仕訳、残高、照合。振る舞いは [pricing-tax-and-ledger.md](../pricing-tax-and-ledger.md)。

- 価格は `catalog`、料率・税・仕訳は `ledger` が正本である。
- **台帳は追記だけ**で、仕訳ごとの借方と貸方の和は等しい。訂正は、逆の仕訳を追加する。
- `ledger` に、買い手の番号と `app_account_ref` を置かない。元のイベントを指すのは `order_id` などの ID だけである。

## 1. ER 図

```mermaid
erDiagram
    price_points ||--o{ price_schedules : "段"
    products ||--o{ price_schedules : "予定"
    fx_rates |o--o{ price_schedules : "自動の換算"

    price_points {
        uuid point_id PK
        bigint amount
        timestamptz valid_from
    }
    price_schedules {
        uuid product_id PK, FK
        char country PK
        integer price_rev PK
        uuid point_id FK
        timestamptz starts_at
    }
    products {
        uuid product_id PK
        uuid app_id FK
        text kind
        integer live_revision
    }
    fx_rates {
        text source PK
        text pair PK
        date rate_date PK
        numeric rate
    }
```

台帳側。`catalog` とは outbox でつながる。

```mermaid
erDiagram
    journal_keys ||--|| journals : "二重を防ぐ"
    journals ||--o{ journal_lines : "借方と貸方"
    ledger_accounts ||--o{ journal_lines : "口座"
    ledger_accounts ||--o| account_balances : "残高"
    commission_schedule |o--o{ journals : "率"
    tax_rule_versions |o--o{ journals : "税"
    developer_tax_profiles }o--|| ledger_accounts : "開発者"
    developer_commission_classes }o--|| ledger_accounts : "開発者"
    recon_breaks |o--o| journals : "直し"
    tax_documents }o--|| journals : "書類"
    ledger_accounts ||--o{ ledger_daily_totals : "日ごと"

    journal_keys {
        text source_type PK
        text source_id PK
        text event PK
        uuid journal_id
    }
    journals {
        date posted_month PK
        uuid journal_id PK
        text journal_type
    }
    journal_lines {
        date posted_month PK, FK
        uuid journal_id PK, FK
        integer line_no PK
        uuid ledger_account_id FK
        bigint amount
    }
    ledger_accounts {
        uuid ledger_account_id PK
        text code
        uuid developer_id
    }
    account_balances {
        uuid ledger_account_id PK, FK
        bigint balance
    }
    commission_schedule {
        uuid commission_row_id PK
        integer rate_bps
        tstzrange valid
    }
    tax_rule_versions {
        uuid tax_rule_version PK
        tstzrange valid
    }
    developer_tax_profiles {
        uuid developer_id PK
        timestamptz valid_from PK
        text residency
    }
    developer_commission_classes {
        uuid developer_id PK
        timestamptz valid_from PK
        text class
    }
    recon_breaks {
        uuid break_id PK
        text recon_kind
        text external_ref
        text state
    }
    tax_documents {
        uuid document_id PK
        text kind
        text document_no
    }
    ledger_daily_totals {
        uuid ledger_account_id PK, FK
        date day PK
        bigint debit_total
        bigint credit_total
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `price_points`

選べる価格の段階。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：国ごとに 約 300 行（日本は 276 段）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `point_id` | `uuid` | 不可 | 主キー |
| `country`・`currency` | `char(2)・char(3)` | 不可 |  |
| `amount` | `bigint` | 不可 | 税込み。通貨の最小単位 |
| `valid_from` | `timestamptz` | 不可 |  |

- 一意：`(country, currency, amount, valid_from)`。

### 2.2 `price_schedules`

売る物の価格の予定。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：business・public。
- 量：約 30 万行 × 国。S1 は日本だけ。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `product_id` | `uuid` | 不可 | 主キー。外部キー |
| `country` | `char(2)` | 不可 | 主キー |
| `price_rev` | `integer` | 不可 | 主キー |
| `point_id` | `uuid` | 不可 | 外部キー |
| `mode` | `text` | 不可 | `manual`・`auto`（為替と税で動かす） |
| `starts_at` | `timestamptz` | 不可 |  |
| `ends_at` | `timestamptz` | 可 |  |
| `existing_subscribers` | `text` | 不可 | 値上げを既存の契約に適用するか。既定は新しい契約だけ |

- 排他制約：同じ商品と国で、期間が重ならない。

### 2.3 `fx_rates`

為替のスナップショット。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：約 1 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `source` | `text` | 不可 | 主キー |
| `pair` | `text` | 不可 | 主キー |
| `rate_date` | `date` | 不可 | 主キー |
| `rate` | `numeric(20,10)` | 不可 |  |
| `fetched_at` | `timestamptz` | 不可 |  |

### 2.4 `ledger_accounts`

台帳の口座。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 2.5 万行（開発者 × 通貨 × 種類）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ledger_account_id` | `uuid` | 不可 | 主キー |
| `code` | `text` | 不可 | `developer_pending`・`developer_payable`・`payout_in_transit`・`psp_receivable`・`commission_revenue`・`tax_payable`・`withholding_payable`・`refund_loss`・`commission_receivable`・`psp_fee_expense`・`bank_operating`・`suspense` |
| `sub_code` | `text` | 可 | `tax_payable` の `sales`・`commission`、`suspense` の `chargeback`、銀行口座 |
| `developer_id` | `uuid` | 可 | 別のクラスタの ID（外部キーなし）。開発者の口座だけ |
| `currency` | `char(3)` | 不可 |  |

- 一意：`(code, sub_code, developer_id, currency)`（NULL も同じ値と見なす `NULLS NOT DISTINCT`）。

### 2.5 `commission_schedule`

手数料率の表。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `commission_row_id` | `uuid` | 不可 | 主キー |
| `country`・`payment_route`・`developer_class`・`product_kind`・`charge_phase` | `text` | 不可 | 引く 5 つの鍵 |
| `rate_bps` | `integer` | 不可 | 0〜5,000 |
| `base` | `text` | 不可 | `net_of_tax`。何に掛けるか |
| `attribution_hours` | `integer` | 可 | 外へのリンクの印を数える時間 |
| `valid` | `tstzrange` | 不可 |  |
| `approval_ref` | `text` | 不可 |  |

- 排他制約：5 つの鍵が同じで、期間が重ならない。行を直さず、期間を閉じて新しい行を追加する。

### 2.6 `developer_commission_classes`

開発者の手数料の区分。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 1 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `valid_from` | `timestamptz` | 不可 | 主キー |
| `class` | `text` | 不可 | `standard`・`small` |
| `valid_to` | `timestamptz` | 可 |  |
| `basis` | `jsonb` | 不可 | 売上の合計などの根拠 |

### 2.7 `tax_rule_versions`

税の決まり。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tax_rule_version` | `uuid` | 不可 | 主キー |
| `payment_route`・`residency`・`product_kind` | `text` | 不可 |  |
| `sales_tax_bps`・`commission_tax_bps` | `integer` | 可 |  |
| `sales_tax_withheld` | `boolean` | 不可 | `tax_payable` に置くか |
| `rounding` | `text` | 不可 | 端数の扱い |
| `valid` | `tstzrange` | 不可 |  |
| `approval_ref` | `text` | 不可 |  |

### 2.8 `developer_tax_profiles`

開発者の税区分と登録番号。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 6,000 行と、変更の行。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `developer_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `valid_from` | `timestamptz` | 不可 | 主キー |
| `residency` | `text` | 不可 | `domestic`・`foreign`・`unknown` |
| `invoice_registration_number` | `text` | 可 |  |
| `registration_period` | `tstzrange` | 可 |  |
| `notified_at` | `timestamptz` | 可 | 通知を受けた日 |
| `basis_ref` | `text` | 不可 |  |

### 2.9 `journal_keys`

仕訳の冪等キー。月で分けない。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 1,100 万行/月。保持：仕訳と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `source_type` | `text` | 不可 | 主キー。`order`・`refund`・`attempt`・`chargeback`・`settlement`・`close`・`payout`・`route_invoice`・`recon`・`manual` など |
| `source_id` | `text` | 不可 | 主キー |
| `event` | `text` | 不可 | 主キー。`paid`・`post`・`move` など |
| `journal_id` | `uuid` | 不可 |  |
| `posted_month` | `date` | 不可 |  |

- `(source_type, source_id)` のハッシュで 16 に分ける。
- 仕訳と同じトランザクションで先に書く。重なれば、仕訳を書かずに前の結果を返す。

### 2.10 `journals`

仕訳。追記だけ。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 1,100 万行/月。保持：13 か月後に S3 へコピーし、消す時期は `legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `posted_month` | `date` | 不可 | 主キー。分ける鍵（日本時間） |
| `journal_id` | `uuid` | 不可 | 主キー |
| `journal_type` | `text` | 不可 | 型の一覧（pricing-tax-and-ledger の 8.1 節）だけ |
| `occurred_at` | `timestamptz` | 不可 | 元のイベントの時刻。率と持ち主はこれで引く |
| `commission_row_id`・`tax_rule_version` | `uuid` | 可 | 外部キー |
| `refund_seq` | `integer` | 可 |  |
| `case_ref` | `text` | 可 | `manual_adjustment` で必須 |
| `approved_by` | `text[]` | 可 | `manual_adjustment` で 2 人 |

- 主キーは `(posted_month, journal_id)`。外部キーを張るのは `journal_lines` だけで、ほかの表の `journal_id` は `journal_keys` を通して引く（毎日の検査で確認する）。

### 2.11 `journal_lines`

仕訳の行。追記だけ。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 4,000 万行/月、約 6 GB/月。最大 約 1,200 行/秒。保持：`journals` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `posted_month` | `date` | 不可 | 主キー。外部キー |
| `journal_id` | `uuid` | 不可 | 主キー。外部キー |
| `line_no` | `integer` | 不可 | 主キー |
| `ledger_account_id` | `uuid` | 不可 | 外部キー |
| `direction` | `text` | 不可 | `debit`・`credit` |
| `amount` | `bigint` | 不可 | 正の整数（CHECK） |
| `currency` | `char(3)` | 不可 |  |

- 制約トリガー（確定時）：仕訳ごと・通貨ごとに、借方の和 ＝ 貸方の和。行が 2 つ以上ある。
- 型ごとに使える口座と向きを、`postJournal()` と DB の表の両方で確認する。
- `UPDATE`・`DELETE`・`TRUNCATE` の権限をどのロールにも与えない。月の区切りを外す処理だけが別の役割を持つ。

### 2.12 `account_balances`

開発者の口座の残高。仕訳と同じトランザクションで進める。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 2 万行。保持：口座と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ledger_account_id` | `uuid` | 不可 | 主キー。外部キー |
| `balance` | `bigint` | 不可 |  |
| `last_journal_id` | `uuid` | 不可 |  |
| `row_version` | `bigint` | 不可 |  |

- ストアの口座の行は作らない（書き込みが 1 行に集まるため。ADR-0068）。

### 2.13 `ledger_daily_totals`

ストアの口座の日ごとのまとめ。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 30 行/日。保持：仕訳と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ledger_account_id` | `uuid` | 不可 | 主キー。外部キー |
| `day` | `date` | 不可 | 主キー |
| `debit_total`・`credit_total` | `bigint` | 不可 |  |
| `through_journal_id` | `uuid` | 不可 | ここまで追加した |

### 2.14 `ledger_rejects`

検算が合わず、仕訳にしなかったイベント。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：ふだん 0。保持：仕訳と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reject_id` | `uuid` | 不可 | 主キー |
| `source_ref` | `text` | 不可 |  |
| `reason_code` | `text` | 不可 | `sum_mismatch`・`unknown_rule`・`ownership_missing`・`type_violation` |
| `payload` | `jsonb` | 不可 |  |
| `resolution_of` | `uuid` | 可 | 外部キー。修正の行が元の行を指す |

- 追記だけ。1 行でも開いていれば、その月を締めない。

### 2.15 `recon_breaks`

照合の差。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：月に数百行。保持：仕訳と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `break_id` | `uuid` | 不可 | 主キー |
| `recon_kind` | `text` | 不可 | `orders`・`internal`・`provider`・`bank`・`tax`・`shadow` |
| `external_ref` | `text` | 不可 |  |
| `amount_difference` | `bigint` | 不可 |  |
| `state` | `text` | 不可 | `open`・`explained`・`adjusted` |
| `due_at` | `timestamptz` | 不可 | 2 営業日 |
| `adjusting_journal_id` | `uuid` | 可 |  |

### 2.16 `tax_documents`

領収、手数料の請求の書類、返金の書類。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：money。
- 量：約 1,010 万行/月。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `document_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `receipt`・`commission_invoice`・`refund_note` |
| `document_no` | `text` | 不可 | 発行者と種類の中で一意 |
| `journal_id` | `uuid` | 不可 | 元の仕訳 |
| `amounts` | `jsonb` | 不可 | 税率ごとの額 |
| `corrects_document_id` | `uuid` | 可 | 外部キー |

- 追記だけ。訂正は新しい書類。名前と宛先は入れない。領収に載せる名前は、出す時に保管庫から読む。

### 2.17 `app_ownership_copies`

持ち主の期間のコピー。形は `commerce` の同じ表と同じ。

- 置き場所：`ledger`。書き込み元：`ledger-service`。区分：public。
- 量：約 6 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー |
| `valid_from` | `timestamptz` | 不可 | 主キー |
| `valid_to` | `timestamptz` | 可 |  |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `source_version` | `bigint` | 不可 |  |
| `received_at` | `timestamptz` | 不可 |  |

- 注文の `developer_id` が、イベントの時刻の期間の行と違えば `ledger_rejects`（`ownership_missing`）に置く。

## 3. 決めたこと

- **仕訳の冪等キーを `journal_keys` に分けた。** `journals` は月で分けるので、`(source_type, source_id, event)` の一意を月をまたいで守れない。分ける鍵の入らない一意制約を、分けた表には置けないからである。
- 口座の表 `ledger_accounts` と、ストアの口座の日ごとのまとめ `ledger_daily_totals` に名前を付けた。まとめは ADR-0068 の決定にあり、表名がなかった。
