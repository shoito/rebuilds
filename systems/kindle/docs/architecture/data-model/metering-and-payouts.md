# Data model: 読んだ量と支払い

読んだ範囲、枠、金額、印、締めの状態と、会員と番号の対応（`store_link`）を持つ。振る舞いは [subscription-and-payouts.md](../subscription-and-payouts.md) と [privacy-and-regulatory-japan.md](../privacy-and-regulatory-japan.md)、決定は [ADR-0008](../../decisions/0008-subscription-reading-and-payout.md)、[ADR-0057](../../decisions/0057-membership-fee-by-calendar-month.md)〜[ADR-0061](../../decisions/0061-close-order-across-clusters.md)、[ADR-0068](../../decisions/0068-reading-stores-and-monthly-pseudonyms.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- `metering` には読者の ID がない。あるのは、月ごとの仮の ID と、支払いの会員の番号だけである。
- 読者の ID と番号を結ぶ 2 つの表（`store_link`）は、`rights` のクラスタの別のスキーマ・別の役割・別の KMS の鍵に置く。O10 の役割には、このスキーマの権限を与えない。
- 月の仮の ID と印の番号を同じ行に書く表は、`metering` にない。2 つを結ぶのは `store_link` の `meter_pseudonyms` だけである。
- 金額は整数の円。量は万分率のままの整数で持つ。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

**読者から切り離した行**

```mermaid
erDiagram
    payout_member_numbers ||--o{ meter_pseudonyms : "member_number"
    meter_pseudonyms ||..o{ meter_records : "pseudonym_id"
    payout_member_numbers ||..o{ read_marks : "member_number"
    month_allotments ||--|{ payout_lines : "split"
    meter_records }|--|| payout_lines : "counted into"
    payout_lines ||--o{ payout_holds : "held"
    payout_member_numbers {
        uuid reader_id PK
    }
    meter_pseudonyms {
        date month PK
        bytea member_number PK
    }
    meter_receipts {
        date month PK
        bytea receipt_digest PK
    }
    meter_records {
        date month PK
        bytea pseudonym_id PK
        uuid edition_id PK
        integer content_rev PK
        date read_date PK
        text exclusion_code PK
    }
    month_allotments {
        date month PK
        uuid run_id PK
        bytea pseudonym_id PK
    }
    payout_lines {
        date month PK
        uuid run_id PK
        bytea pseudonym_id PK
        uuid edition_id PK
    }
    payout_holds {
        uuid hold_id PK
    }
    read_marks {
        bytea member_number PK
        uuid edition_id PK
        integer content_rev PK
        date counted_month PK
    }
```

**金額と締め**

```mermaid
erDiagram
    payout_runs ||--|{ month_allotments : "computes"
    payout_runs ||--|{ payout_lines : "computes"
    payout_runs ||--|{ payout_totals : "computes"
    payout_adjustments }o--|| payout_totals : "applied_month"
    payout_runs ||..|| month_closes : "run_id and hashes"
    month_closes ||--|| payout_month_terms : "month"
    payout_totals ||..|{ payout_statement_lines : "copied"
    payout_runs {
        uuid run_id PK
    }
    month_allotments {
        date month PK
        uuid run_id PK
        bytea pseudonym_id PK
    }
    payout_lines {
        date month PK
        uuid run_id PK
        bytea pseudonym_id PK
        uuid edition_id PK
    }
    payout_totals {
        date month PK
        uuid run_id PK
        uuid author_account_id PK
        uuid edition_id PK
    }
    payout_adjustments {
        uuid adjustment_id PK
    }
    month_closes {
        date month PK
    }
    payout_month_terms {
        date month PK
    }
    payout_statement_lines {
        date month PK
        uuid author_account_id PK
        uuid edition_id PK
        text line_kind PK
        date origin_month PK
    }
```

## 2. 表

### 2.1 `payout_member_numbers`

会員と、支払いの会員の番号の対応。**この行があると、印が誰のものか分かる。**

- 保存先：`rights`、`store_link`。書くのは `reading-ledger` の受け取り口だけ。
- 運用者に読書が見えるか：見えない（O10 からも外す）。「すべての記録」を消した後：残る。退会後：`read_marks` が消える時まで残る（L9）。
- 量：約 10 万＋やめた会員。分割：しない。保持：`read_marks` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キー |
| `member_number` | `bytea` | 不可 | 16 バイトの乱数。一意 |
| `excluded` | `boolean` | 不可 | 監視用会員。支払いから除く |
| `membership_ended_on` | `date` | 可 | 会員をやめた日。戻ったら空にする |

### 2.2 `meter_pseudonyms`

会員の番号と、月ごとの仮の ID の対応。

- 保存先：`rights`、`store_link`。書くのは `reading-ledger` の受け取り口だけ。
- 運用者に読書が見えるか：見えない（O10 からも外す）。「すべての記録」を消した後：異議の期間が終わった月は消える。退会後：同左。
- 量：約 130 万。分割：`month`。保持：13 か月（仮）。締めと異議の後なら前に消せる。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目 |
| `member_number` | `bytea` | 不可 | 主キーの 2 つ目 |
| `pseudonym_id` | `bytea` | 不可 | 16 バイトの乱数。月の中で一意 |

- 作った時刻の列を持たない。`meter_records` と時刻で結べるようにしないためである。

### 2.3 `month_closes`

締めの状態の正本（[ADR-0061](../../decisions/0061-close-order-across-clusters.md)）。

- 保存先：`rights`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 1 行。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キー |
| `state` | `text` | 不可 | `open`・`cutoff`・`calculated`・`compared`・`approved`・`posted`・`paid`・`blocked` |
| `version` | `integer` | 不可 | 条件付きの更新 |
| `run_id` | `uuid` | 可 | 採用する計算。`payout_runs` |
| `input_hash` | `bytea` | 可 | — |
| `result_hash` | `bytea` | 可 | — |
| `blocked_reason` | `text` | 可 | — |
| `sealed_at` | `timestamptz` | 可 | `payout_runs.sealed_at` のコピー |
| `posted_at` | `timestamptz` | 可 | — |

- `approved` へ進むには、`(run_id, input_hash, result_hash)` のハッシュへの PM と QA の `approvals` がある。
- `posted` へ進むには `sealed_at` がある。

### 2.4 `payout_month_terms`

月の初めに固めた率と係数。

- 保存先：`rights`。書くのは `reading-ledger` の締めの作業だけ（値は承認後）。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 1 行。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キー |
| `share_rate_bp` | `integer` | 不可 | 分配率。仮に 5000（P3） |
| `reflow_coef_bp` | `integer` | 不可 | 10000 |
| `fixed_coef_bp` | `integer` | 不可 | 5000（P4） |
| `formula_version` | `text` | 不可 | `payout-core` のバージョン |
| `frozen_at` | `timestamptz` | 不可 | — |

- その月が始まった後の更新を拒否する。

### 2.5 `payout_statement_lines`

作者に表示する明細。`payout_totals` のコピー。作者の画面は `metering` を読まない。

- 保存先：`rights`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 約 5 万（想定）。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目。支払う月の締め |
| `author_account_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `line_kind` | `text` | 不可 | 主キーの 4 つ目。`reading`・`adjustment`・`hold_released` |
| `origin_month` | `date` | 不可 | 主キーの 5 つ目。もとの月 |
| `counted_pages` | `integer` | 可 | 区切りの出せる月だけ（[ADR-0069](../../decisions/0069-author-statistics-buckets.md)） |
| `amount_jpy` | `bigint` | 不可 | — |
| `held_jpy` | `bigint` | 不可 | — |
| `reason_code` | `text` | 可 | — |
| `ledger_key` | `text` | 不可 | 台帳に書く時の鍵。月と作者と種類 |
| `run_id` | `uuid` | 不可 | — |

### 2.6 `meter_receipts`

2 回届いた記録を捨てるための印。**仮の ID を持たない。**

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の受け取り口だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：変えない（人とつながらない）。退会後：同左。
- 量：約 1,000 万。分割：`month`。保持：置いた月の締めが終わるまで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目。置いた月 |
| `receipt_digest` | `bytea` | 不可 | 主キーの 2 つ目。月ごとの鍵の HMAC（端末の ID と通し番号） |
| `reader_shard` | `smallint` | 不可 | `receipt_digest` から |

### 2.7 `meter_records`

読んだ範囲。会員 × 版 × 日で 1 行。1 ページごとの時刻、端末、目か耳かの別を持たない。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の受け取り口だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：変えない。`meter_pseudonyms` が消えて人とつながらなくなる。退会後：同左。
- 量：月 180 万、約 2,300 万。分割：`month`。保持：13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目。置いた月 |
| `pseudonym_id` | `bytea` | 不可 | 主キーの 2 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 4 つ目 |
| `read_date` | `date` | 不可 | 主キーの 5 つ目 |
| `exclusion_code` | `text` | 不可 | 主キーの 6 つ目。数える行は `none`。ほかは `bad_date`・`too_fast`・`not_borrowed`・`bad_range` |
| `reader_shard` | `smallint` | 不可 | `pseudonym_id` から |
| `std_page_ranges` | `int4multirange` | 不可 | 標準ページの範囲の集合 |
| `seconds` | `integer` | 不可 | — |

- `read_date` は `month` の終わりより後にならない。
- `month` の状態が `cutoff` より後の行の追加を拒否する（次の月に置く）。

### 2.8 `payout_runs`

計算 1 回の記録。共通の分の数もここに持つ。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 数行。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー |
| `month` | `date` | 不可 | — |
| `input_hash` | `bytea` | 不可 | — |
| `result_hash` | `bytea` | 可 | 金額を書き終えたら入る |
| `reference_result_hash` | `bytea` | 可 | `payout-ref` の結果 |
| `difference_jpy` | `bigint` | 可 | 0 でなければ止まる |
| `pool_in_jpy` | `bigint` | 不可 | 読まなかった会員の分と、前の月の残り |
| `pool_out_jpy` | `bigint` | 不可 | 足した額の合計 |
| `pool_carry_jpy` | `bigint` | 不可 | 次の月への残り |
| `sealed_at` | `timestamptz` | 可 | 承認後。以後、この月の行を変えられない |

- 月ごとに `sealed_at` のある行は 1 つ。
- 封の後、同じ `run_id` のすべての表の更新・削除をトリガーで拒否する（期間での分割の削除を除く）。

### 2.9 `month_allotments`

会員ごとの枠（[ADR-0059](../../decisions/0059-common-share-and-unfunded-reading.md)）。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：変えない（つながらなくなる）。退会後：同左。
- 量：月 約 10 万。分割：`month`。保持：13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目 |
| `run_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `pseudonym_id` | `bytea` | 不可 | 主キーの 3 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `fee_jpy` | `integer` | 不可 | 月に割り当てた会費 |
| `own_share_jpy` | `integer` | 不可 | 自分の分 |
| `topup_jpy` | `integer` | 不可 | 追加する額 |
| `pool_jpy` | `integer` | 不可 | 枠 |

- `CHECK (pool_jpy = own_share_jpy + topup_jpy AND pool_jpy <= fee_jpy)`。

### 2.10 `payout_lines`

会員 × 版の額。**1 つの支払いの額を、名前なしで分解した行。**

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：変えない（つながらなくなる）。退会後：同左。
- 量：月 約 40 万。分割：`month`。保持：13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目 |
| `run_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `pseudonym_id` | `bytea` | 不可 | 主キーの 3 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 4 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `funding` | `text` | 不可 | `pool`・`trial_budget`・`uncollected_budget` |
| `measured_pages` | `integer` | 不可 | 範囲の和集合のページ |
| `already_counted_pages` | `integer` | 不可 | 前の月までの印で引いた数 |
| `counted_pages` | `integer` | 不可 | 数えたページ |
| `units` | `bigint` | 不可 | ページ × 係数（万分率のまま） |
| `amount_jpy` | `integer` | 不可 | — |

- `CHECK (counted_pages = measured_pages - already_counted_pages)`。
- `funding = 'pool'` の和は、その会員の `pool_jpy` に一致する（計算の検査）。

### 2.11 `payout_totals`

作者 × 版の合計。支払いの金額の正本。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 約 5 万（想定）。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目 |
| `run_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `author_account_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 4 つ目 |
| `counted_pages` | `integer` | 不可 | — |
| `gross_jpy` | `bigint` | 不可 | 分けた後の額 |
| `held_jpy` | `bigint` | 不可 | 保留の分 |
| `adjustment_jpy` | `bigint` | 不可 | 前の月の調整 |
| `payable_jpy` | `bigint` | 不可 | — |

- `CHECK (payable_jpy = gross_jpy - held_jpy + adjustment_jpy)`。

### 2.12 `payout_holds`

月 × 仮の ID × 版の保留（[ADR-0060](../../decisions/0060-holds-close-and-adjustments.md)）。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 運用者に読書が見えるか：見えない（案件には番号と数だけをコピーする）。「すべての記録」を消した後：変えない（つながらなくなる）。退会後：同左。
- 量：月 数百（想定）。分割：しない。保持：結論から 13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `month` | `date` | 不可 | — |
| `pseudonym_id` | `bytea` | 不可 | — |
| `edition_id` | `uuid` | 不可 | — |
| `rule_no` | `integer` | 不可 | DT-HOLD の 1〜5 |
| `amount_jpy` | `integer` | 不可 | — |
| `state` | `text` | 不可 | `held`・`released`・`forfeited` |
| `case_id` | `uuid` | 不可 | `operator_cases`（クラスタをまたぐ参照） |
| `decided_on` | `date` | 可 | — |

### 2.13 `payout_adjustments`

締めた月への後からの修正。次の月に足す。仮の ID を持たない。

- 保存先：`metering`、`store_meter`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 数百（想定）。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `adjustment_id` | `uuid` | 不可 | 主キー |
| `origin_month` | `date` | 不可 | — |
| `applied_month` | `date` | 不可 | — |
| `author_account_id` | `uuid` | 不可 | — |
| `edition_id` | `uuid` | 不可 | — |
| `amount_jpy` | `bigint` | 不可 | 負も可 |
| `reason_code` | `text` | 不可 | `hold_released`・`dispute_upheld`・`late_fee`・`author_fraud` |
| `source_id` | `uuid` | 不可 | 保留か異議の番号。2 回足さない |

- `(reason_code, source_id)` で一意。

### 2.14 `read_marks`

「生涯で 1 回だけ数える」ための印。読んだ日は持たない。

- 保存先：`metering`、`store_marks`。書くのは `reading-ledger` の締めの作業だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：**残る**（L9）。退会後：**残る**（会員をやめてから 24 か月。L9）。
- 量：約 360 万/年。分割：`reader_shard` で 16。保持：会員の間と、やめてから 24 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `member_number` | `bytea` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 3 つ目 |
| `counted_month` | `date` | 不可 | 主キーの 4 つ目 |
| `reader_shard` | `smallint` | 不可 | `member_number` から |
| `std_page_ranges` | `int4multirange` | 不可 | その月に数えたページ |
| `run_id` | `uuid` | 不可 | — |
| `delete_after` | `date` | 可 | 会員をやめた時に入れる |

- 封の前のやり直しは、その月の行をすべて置き換える。前の月の行は変えない。

点線は、クラスタかスキーマをまたぐ参照である。外部キーはない。

## 3. 誰がどの保管に届くか

| 役割 | `store_link`（`rights`） | `store_meter` | `store_marks` | `rights` のほか |
| --- | --- | --- | --- | --- |
| 受け取り口 | 引く、作る | 書くだけ | 届かない | `loans`、`membership_periods` を読む |
| 締めの作業 | 引くだけ | 読む、結果を書く | 読む、書く | `month_closes`、`payout_statement_lines` を書く |
| 消す仕事（本人の操作ジョブ） | 月の行を消すだけ | 届かない | 届かない | `erase_requests` |
| 期間で消す仕事 | 期限の過ぎた分割を落とす | 同左 | `delete_after` を過ぎた行を消す | — |
| 緊急の読み取り（O10） | **届かない** | **届かない** | **届かない** | 読める |
| ほかの人・サポート・エージェント | 届かない | 届かない | 届かない | 届かない |

受け取り口の「作る」は、初めて読んだ月に番号と仮の ID を追加することである。消すジョブと期間で消すジョブは、中身を読む権限を持たない。

## 4. 1 つの支払いを元までたどる

2027 年 1 月分の漫画 B を例にする。数は [subscription-and-payouts.md](../subscription-and-payouts.md) の 4.4 節のもので、作者は 1 人、調整も保留もない。体験の会員 T1 の 53 円を含む。

| 順 | 表 | 引く鍵 | 見える値 |
| --- | --- | --- | --- |
| 1 | `payout_statement_lines` | 月、作者、版 B | 220 円、`run_id` |
| 2 | `month_closes` | 月 | 同じ `run_id` と、入力と結果のハッシュ。`approvals` に PM と QA の署名 |
| 3 | `payout_totals` | 月、`run_id`、作者、版 B | `gross_jpy` 220、`held_jpy` 0、`adjustment_jpy` 0 |
| 4 | `payout_lines` | 月、`run_id`、版 B | 仮の ID `7c…` 167 円（`pool`、200 ページ）、`e1…` 53 円（`trial_budget`、40 ページ）。和は 220 |
| 5 | `month_allotments` | 月、`run_id`、`7c…` | 自分の分 445、追加する額 222、枠 667。A の 500 と B の 167 の和が 667 |
| 6 | `meter_records` | 月、`7c…`、版 B | 日ごとの標準ページの範囲と秒。和集合が 200 ページ |

- **ここで止まる。** `7c…` が誰かは、`store_link` の `meter_pseudonyms` と `payout_member_numbers` にだけある。監査の人が使う経路は、その 2 つを読めない。
- 6 は 13 か月（仮。L9）で消える。その後に残るのは、3 と、入力と結果のハッシュである。古い月は「合計が締めと合う」ことまでしか確認できない。引き受ける。
- 前の月までに数えたページ数は `already_counted_pages` にある。どの月に数えたかは `read_marks` にあり、締めの作業だけが引ける。
- 人がこの表を直接開くことはない。異議の調査は、上の 6 段をなぞる決まった処理を流し、作品ごとの合計と、式の途中の値を返す（[ADR-0072](../../decisions/0072-operator-permissions-and-audit.md)）。

## 5. 会員の番号と仮の ID を同じ場所に出さない

- 締めの作業は、`meter_pseudonyms` で 2 つをメモリの中で結ぶ。結んだ結果をログにも途中のファイルにも書かない。
- `read_marks` は書いた時刻の列を持たない。月ごとに 1 回の処理で、番号の順に書く。`payout_lines` の順と並べて結べないようにする。
- 監視用会員は `payout_member_numbers.excluded` で除く。`meter_records` には印を付けない。
