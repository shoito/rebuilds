# Data model: 使用量と請求

ハートビートからの累計、使用量の行、締め、請求の行、同時実行数、上限。振る舞いは [metering-and-billing.md](../metering-and-billing.md)、方針は [ADR-0012](../../decisions/0012-metering-quotas-and-fairness.md)・[ADR-0084](../../decisions/0084-usage-records-from-cumulative-heartbeats.md)・[ADR-0085](../../decisions/0085-usage-close-reconciliation-and-corrections.md)・[ADR-0086](../../decisions/0086-price-structure-hours-and-contracted-concurrency.md)・[ADR-0087](../../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md)。

- **時間の元は、ホストの単調時計だけ**である。VM、`guest-agent`、`cdp-gateway`、借り手の申告を使わない。
- 時間はミリ秒の整数（`_ms`）で持ち、途中で丸めない。0.01 時間への切り捨ては、月の締めで 1 回だけ行う。
- 日は日本時間で区切る。

## 1. ER 図

```mermaid
erDiagram
    sessions ||--o| usage_meters : "beats"
    usage_meters ||--o| usage_records : "closed into"
    usage_records ||--o{ usage_records : "reversed by"
    usage_periods ||--o{ usage_records : "sums"
    usage_reconciliations ||--o{ usage_periods : "gates"
    usage_periods ||--o{ invoice_lines : "exported as"
    price_book ||--o{ invoice_lines : "priced by"
    tenant_contracts ||--o{ invoice_lines : "concurrency"
    tenant_limits ||--o{ tenant_slots : "raises cap"
    tenant_contracts ||--o{ tenant_slots : "sets cap"
    usage_meters {
        uuid tenant_id PK
        uuid session_id PK
        bigint elapsed_ms
    }
    usage_records {
        uuid tenant_id PK
        uuid usage_record_id PK
        date usage_date PK
        text entry_kind
        bigint billed_ms
    }
    usage_periods {
        uuid tenant_id PK
        text period_kind PK
        date period_start PK
        text status
    }
    usage_reconciliations {
        date day PK
        text dimension PK
        text result
    }
    invoice_lines {
        uuid tenant_id PK
        date month PK
        text item PK
        integer close_seq PK
        numeric amount
    }
    price_book {
        text item PK
        date effective_from PK
        numeric unit_price
    }
    tenant_contracts {
        uuid tenant_id PK
        date effective_from PK
        integer contracted_sessions
    }
    tenant_limits {
        uuid tenant_id PK
        text item PK
        timestamptz expires_at
    }
    tenant_slots {
        uuid tenant_id PK
        text kind PK
        integer used
        integer cap
    }
    spend_limits {
        uuid tenant_id PK
        smallint notified_level
    }
```

## 2. 表

### 2.1 `usage_meters`

走っている間の累計。セッションに 1 行。速報の元。

- 書き込み元：`usage-service`。見える範囲：テナント。区分 M。
- 保持：閉じて 7 日。S1 の量：毎秒 約 125 行の更新。残るのは約 1,000 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | |
| `host_id` | `uuid` | NOT NULL | |
| `last_seq` | `bigint` | NOT NULL | ハートビートの番号 |
| `elapsed_ms` | `bigint` | NOT NULL | `GREATEST` で更新する。減らない |
| `handoff_ms` | `bigint` | NOT NULL | うち、引き渡しの時間 |
| `last_beat_at` | `timestamptz` | NOT NULL | 受け取った時刻 |
| `end_received` | `boolean` | NOT NULL | `end` のハートビートが来た |

- `UPDATE` は「そのセッションがそのホストに割り当てられている」を条件に入れる。別のホストのハートビートは捨てて通知する。

### 2.2 `usage_records`

使用量の行。追記だけ。直すときは打ち消しと正しい行を追加する。

- 書き込み元：`usage-service`。見える範囲：テナント。区分 B。
- 保持：13 か月。月で分ける。S1 の量：1 日 約 149 万行。13 か月で約 5.9 億行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `usage_record_id` | `uuid` | NOT NULL | 主キー |
| `usage_date` | `date` | NOT NULL | 主キー。パーティションキー。`sessions.closing_at` の日本時間の日 |
| `entry_kind` | `text` | NOT NULL | `usage`・`reversal`・`adjustment` |
| `session_id` | `uuid` | NOT NULL | 台帳より長く残るので、外部キーを張らない |
| `kind` | `text` | NOT NULL | |
| `close_reason` | `text` | NOT NULL | 台帳の複製 |
| `billable` | `boolean` | NOT NULL | DT-MTR-001 |
| `billed_ms` | `bigint` | NOT NULL | 課金しないなら 0。`reversal` は負 |
| `handoff_ms` | `bigint` | NOT NULL | |
| `capped` | `boolean` | NOT NULL | 台帳の時間 ＋ 500 ms で切った。ホストを調べる |
| `billed_month` | `date` | NOT NULL | 請求に入れる月。月の締め後の訂正は次の月 |
| `reverses_id` | `uuid` | NULL | 打ち消す行 |
| `reason_code` | `text` | NULL | `reversal`・`adjustment` で NOT NULL |
| `approved_by` | `text[]` | NULL | 手で行う打ち消しは 2 人 |
| `created_at` | `timestamptz` | NOT NULL | |

- 一意：`(tenant_id, session_id, usage_date) WHERE entry_kind = 'usage'`。`usage_date` は、変わらない `closing_at` から決まるので、セッションに 1 行になる。
- 作るのは、`closed` から 60 秒後。課金しない行も 0 で残す。

### 2.3 `usage_periods`

テナントと日、テナントと月の締め。

- 書き込み元：`usage-service`。見える範囲：テナント。区分 B。
- 保持：`legal.usage_retention_months`。未設定なら消さない（L11）。S1 の量：1 日 500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `period_kind` | `text` | NOT NULL | 主キー。`day`・`month` |
| `period_start` | `date` | NOT NULL | 主キー |
| `status` | `text` | NOT NULL | `open`・`checking`・`closed`・`held`・`exported` |
| `ledger_ms` | `bigint` | NOT NULL | 台帳の合計 |
| `host_ms` | `bigint` | NOT NULL | ホストの合計 |
| `unexplained_ms` | `bigint` | NOT NULL | 1 件の差から 500 ms を引いた残りの合計 |
| `billed_ms` | `bigint` | NOT NULL | |
| `held_reason` | `text` | NULL | `held` で NOT NULL。自動で抜けない |
| `closed_at` | `timestamptz` | NULL | |

- 月は、すべての日が `closed` になってから `checking` に進む。`exported` は月だけ。

### 2.4 `usage_reconciliations`

全体の照合。種類ごと、ホストごと（[ADR-0085](../../decisions/0085-usage-close-reconciliation-and-corrections.md)）。

- 書き込み元：`usage-service`。見える範囲：運用。区分 A。
- 保持：13 か月。S1 の量：1 日 約 20 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `day` | `date` | NOT NULL | 主キー |
| `dimension` | `text` | NOT NULL | 主キー。`total`・`kind:<種類>`・`host:<ID>` |
| `ledger_ms`・`host_ms`・`unexplained_ms` | `bigint` | NOT NULL | |
| `over_ratio` | `numeric(9,6)` | NOT NULL | 多い側。基準 0.001 以下 |
| `unexplained_ratio` | `numeric(9,6)` | NOT NULL | 基準 0.001 以下 |
| `uncharged_count` | `integer` | NOT NULL | 課金しない理由の件数 |
| `result` | `text` | NOT NULL | `passed`・`failed`・`unknown` |
| `checked_at` | `timestamptz` | NOT NULL | |

- `failed` か `unknown` が 1 つでもあれば、その日の `usage_periods` は `held` になる。

### 2.5 `invoice_lines`

請求の行。締め後は変えない。請求書と税と支払いは外の製品（P22）。

- 書き込み元：`usage-service`。見える範囲：テナント。区分 B。
- 保持：`legal.usage_retention_months`。未設定なら消さない（L11）。S1 の量：月に約 1,500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `month` | `date` | NOT NULL | 主キー |
| `item` | `text` | NOT NULL | 主キー。`browser_time`・`contracted_concurrency`・`adjustment` |
| `close_seq` | `integer` | NOT NULL | 主キー。締めの通し番号 |
| `quantity` | `numeric(18,2)` | NOT NULL | `browser_time` は 0.01 時間の単位に切り捨てた時間 |
| `unit_price` | `numeric(18,6)` | NOT NULL | |
| `currency` | `text` | NOT NULL | |
| `amount` | `numeric(18,6)` | NOT NULL | 量 × 単価。通貨の最小単位への丸めは、外の請求の製品に渡す時に行う（[data-model.md](../data-model.md) の 9 節） |
| `export_key` | `text` | NOT NULL | 冪等キー。一意 |
| `exported_at` | `timestamptz` | NULL | |

### 2.6 `price_book`

単価。始まりの日と一緒に足す。

- 書き込み元：`usage-service`（2 人の承認後）。見える範囲：共通。区分 B。
- 保持：消さない。S1 の量：数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `item` | `text` | NOT NULL | 主キー |
| `effective_from` | `date` | NOT NULL | 主キー |
| `unit_price` | `numeric(18,6)` | NOT NULL | |
| `currency` | `text` | NOT NULL | S1 は `JPY` だけ（P24） |
| `approved_by` | `text[]` | NOT NULL | `CHECK (cardinality(approved_by) >= 2)` |

### 2.7 `tenant_contracts`

契約した同時実行数。増やすのは月の途中でもよく、減らすのは翌月から（[ADR-0086](../../decisions/0086-price-structure-hours-and-contracted-concurrency.md)）。

- 書き込み元：`api` の運用者向けのエンドポイント。見える範囲：テナント。区分 B。
- 保持：`legal.usage_retention_months`。未設定なら消さない。S1 の量：約 1,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `effective_from` | `date` | NOT NULL | 主キー |
| `contracted_sessions` | `integer` | NOT NULL | 既定 50（P16）。試用は 5 |
| `approved_by` | `text` | NOT NULL | |

- 前の行より小さい値は、月の初めの日だけに置ける。

### 2.8 `tenant_slots`

同時実行数の正本。テナントと種類の組（[ADR-0087](../../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md)）。

- 書き込み元：`session-service`。見える範囲：テナント。区分 M。
- 保持：テナントの消去まで。S1 の量：1,500 行。最大で毎秒 約 144 回の更新。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | 主キー。`session`・`quick_action`・`crawl` |
| `used` | `integer` | NOT NULL | |
| `cap` | `integer` | NOT NULL | 既定 50・20・10。`tenant_contracts` と `tenant_limits` から計算して書く |

- `CHECK (used >= 0)`。取るのは `UPDATE ... SET used = used + 1 WHERE used < cap`。返すのは、`closed` にするのと同じトランザクション。
- **`CHECK (used <= cap)` は置かない。** 契約を減らした時に、走っている数が `cap` を超えることがある。走っているものは切らないので、`cap` だけを下げ、新しい分を拒否する。
- 5 分ごとに、閉じていない `sessions` の数と照合する。

### 2.9 `tenant_limits`

上限の引き上げ。

- 書き込み元：`api` の運用者向けのエンドポイント。見える範囲：テナント。区分 C。
- 保持：期限から 1 年。S1 の量：約 100 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `item` | `text` | NOT NULL | 主キー。`slots.session`・`rate.session`・`crawl.pages_per_day` など |
| `value` | `integer` | NOT NULL | |
| `reason` | `text` | NOT NULL | |
| `approved_by` | `text` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | |

### 2.10 `spend_limits`

テナントが決める、月の費用上限。

- 書き込み元：`api`。`notified_level` だけ `usage-service`。見える範囲：テナント。区分 C。
- 保持：テナントの消去まで。S1 の量：約 500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `amount` | `numeric(18,2)` | NOT NULL | |
| `currency` | `text` | NOT NULL | |
| `notified_level` | `smallint` | NOT NULL | `0`・`50`・`80`・`100` |
| `notified_month` | `date` | NULL | |
| `updated_by` | `uuid` | NOT NULL | |

- 判定は速報で行う。100% で新しい貸し出しを拒否し、走っているものは続ける。だから上限は超えうる。
