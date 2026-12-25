# Data model: 取引

取引、取引のイベント、キャンセルの申し出、出品と取引の照合。振る舞いは [transactions-and-state-machine.md](../transactions-and-state-machine.md)、方針は [ADR-0002](../../decisions/0002-transaction-state-machine-and-single-purchase.md)・[ADR-0025](../../decisions/0025-transaction-decision-table-and-deadline-pause.md)・[ADR-0026](../../decisions/0026-hot-listing-purchase-admission.md)・[ADR-0027](../../decisions/0027-cancellation-rules-and-listing-restoration.md)。規約は [data-model.md](../data-model.md) の 3 節。

- どの表も core のクラスタにあり、`transactions` のサービスだけが書く。
- 取引の状態は遷移関数 `transition()` だけが書く。DT-TXN-001（[transactions-and-state-machine.md](../transactions-and-state-machine.md) の 6.2 節）。
- お金は ledger のクラスタにあり、outbox のイベント（`transaction.paid`・`completed`・`cancelled`・`dispute_resolved`）でつなぐ（[ledger-and-proceeds.md](ledger-and-proceeds.md)）。
- 評価（`ratings`）は同じ core のトランザクションで書く（[messaging-comments-and-ratings.md](messaging-comments-and-ratings.md)）。

## 1. ER 図

```mermaid
erDiagram
    listings ||--o{ transactions : "sold through (one active)"
    transactions ||--|{ transaction_events : "records"
    transactions ||--o{ cancel_requests : "asked to cancel (up to 3)"
    transactions ||--o| payment_attempts : "paid by card or konbini"
    transactions ||--o{ shipments : "shipped"
    transactions ||--o{ ratings : "rated (sealed until completed)"
    reconciliation_runs ||--o{ reconciliation_findings : "finds"

    listings {
        uuid listing_id PK
        text status
        bigint version
        bigint price
    }
    transactions {
        uuid id PK
        uuid listing_id UK "partial: not cancelled or payment_expired"
        uuid buyer_id
        uuid seller_id
        uuid purchase_attempt_id UK "with buyer_id"
        bigint price
        text state
        text resume_state
        bigint version
        timestamptz next_deadline_at
        bool on_hold
        bigint refund_amount
    }
    transaction_events {
        uuid transaction_id PK "partition key"
        int seq PK
        text event
        text to_state
        text dt_row
        text idempotency_key UK "with transaction_id"
    }
    cancel_requests {
        uuid transaction_id PK
        smallint request_no PK
        text state
        timestamptz due_at
    }
    payment_attempts {
        uuid id PK
        uuid transaction_id UK
        text state
    }
    shipments {
        uuid id PK
        uuid transaction_id FK
        text direction
    }
    ratings {
        uuid rating_id PK
        uuid transaction_id FK
        text direction
        text state
    }
    reconciliation_runs {
        uuid id PK
        text kind
        timestamptz started_at
    }
    reconciliation_findings {
        uuid id PK
        uuid run_id FK
        text rule
        timestamptz resolved_at
    }
```

- `listings ||--o{ transactions`：1 つの出品に取引は何件でもあるが（取り消し後の再購入）、進行中（`cancelled`・`payment_expired` 以外。`completed` を含む）は 0 か 1。部分一意索引で守る（ADR-0002）。
- `transactions ||--o| payment_attempts`：残高だけで支払った取引は試行を持たない。カード・コンビニ払いの取引は 1 つ（[payments.md](payments.md)）。
- `payment_attempts`・`shipments`・`ratings` の列は代表だけ。各表は該当のファイル。

## 2. 制約の実装

| 制約 | 実装 |
| --- | --- |
| 二重販売なし | `CREATE UNIQUE INDEX transactions_one_active_per_listing ON transactions (listing_id) WHERE state NOT IN ('cancelled','payment_expired')`。購入は出品の条件付き更新後に挿入する（[listings-photos-and-catalog.md](listings-photos-and-catalog.md) の 2 節）。この索引は保護対象（ADR-0078） |
| 購入の冪等 | `UNIQUE (buyer_id, purchase_attempt_id)`。同じ試行の再送は既存の取引を返す |
| 操作の冪等 | `transaction_events` の `UNIQUE (transaction_id, idempotency_key)`。2 回目は前の結果を返す。断った遷移（409・422）は行を書かず、同じキーでやり直せる |
| 受け付けを残して取り消さない | 発送前の取り消しは、取引の行ロックの中で、`cancelled` でない往路の `shipments` がないことを確認する（[transactions-and-state-machine.md](../transactions-and-state-machine.md) の 6.4 節） |
| 状態は遷移関数だけ | `transactions` の `state`・期限の列の `UPDATE` 権限を `transactions` のロールだけに与え、関数の外の更新は lint で拒否する |
| 期限切れの検出 | `CREATE INDEX transactions_due ON transactions (next_deadline_at) WHERE next_deadline_at IS NOT NULL` |
| ロックの順 | 利用者（購入時だけ）→ 出品 → 取引（[transactions-and-state-machine.md](../transactions-and-state-machine.md) の 5.2 節） |

## 3. 表

### 3.1 `transactions`

取引の正本。2 者の RLS。定義元：[transactions-and-state-machine.md](../transactions-and-state-machine.md) の 5〜7 節。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `uuidv7()` | 取引の ID |
| `listing_id` | `uuid` | NOT NULL | — | |
| `buyer_id` | `uuid` | NOT NULL | — | |
| `seller_id` | `uuid` | NOT NULL | — | |
| `purchase_attempt_id` | `uuid` | NOT NULL | — | 購入のリクエストの `Idempotency-Key`（勝った試行だけが残る） |
| `listing_title` | `text` | NOT NULL | — | 作成時の題名のコピー（明細・通知に使う） |
| `price` | `bigint` | NOT NULL | — | 買い手が見た価格（= 出品の価格） |
| `payment_fee` | `bigint` | NOT NULL | `0` | 支払いの手数料（コンビニ払い 100） |
| `fee_table_version` | `integer` | NOT NULL | — | 手数料の表のバージョン |
| `shipping_rate_table_version` | `integer` | NOT NULL | — | 送料の表のバージョン |
| `shipping_method_code` | `text` | NOT NULL | — | 出品時の方法。発送時の段階は `shipments.method_code` |
| `shipping_payer` | `text` | NOT NULL | — | `seller`・`buyer` |
| `ship_days_code` | `text` | NOT NULL | — | `1_2`・`2_3`・`4_7` |
| `payment_method` | `text` | NOT NULL | — | `card`・`konbini`・`balance` |
| `balance_amount` | `bigint` | NOT NULL | `0` | ポイント・売上金・残高で支払う額（`hold_balance`） |
| `state` | `text` | NOT NULL | `'created'` | `created`・`paid`・`cancel_requested`・`shipped`・`delivered`・`received`・`completed`・`disputed`・`cancelled`・`payment_expired` |
| `resume_state` | `text` | NULL | — | `disputed` に入る前の状態。紛争の間に引き受けが来たら `shipped`（行 25） |
| `version` | `bigint` | NOT NULL | `1` | 遷移ごとに 1 上げる |
| `payment_due_at` | `timestamptz` | NULL | — | 期限の列（7 つ） |
| `ship_due_at` | `timestamptz` | NULL | — | |
| `overdue_notice_at` | `timestamptz` | NULL | — | 最後の通知を出す時刻。行 14 で入れ、通知したら NULL（行 14a） |
| `overdue_cancel_at` | `timestamptz` | NULL | — | 自動で取り消す時刻。行 14a で入れる |
| `cancel_response_due_at` | `timestamptz` | NULL | — | |
| `auto_receive_at` | `timestamptz` | NULL | — | |
| `seller_rating_due_at` | `timestamptz` | NULL | — | |
| `next_deadline_at` | `timestamptz` | NULL | — | 生きている期限の最小。止めている間は NULL |
| `on_hold` | `boolean` | NOT NULL | `false` | 運用の保留 |
| `paused_at` | `timestamptz` | NULL | — | 止めた時刻（紛争・保留） |
| `paused_seconds` | `bigint` | NOT NULL | `0` | ずらした秒の合計 |
| `ship_overdue` | `boolean` | NOT NULL | `false` | 発送期限を過ぎた |
| `refund_amount` | `bigint` | NULL | — | 一部返金額（行 36） |
| `cancel_reason_code` | `text` | NULL | — | 取り消しの理由（`ship_overdue`・`mutual`・`payment_failed`・`moderation`・`dispute` など） |
| `shipped_at` | `timestamptz` | NULL | — | 引き受けの時刻（補正の後） |
| `delivered_at` | `timestamptz` | NULL | — | |
| `received_at` | `timestamptz` | NULL | — | |
| `completed_at` | `timestamptz` | NULL | — | |
| `cancelled_at` | `timestamptz` | NULL | — | `cancelled`・`payment_expired` の時刻 |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |
| `updated_at` | `timestamptz` | NOT NULL | `now()` | |

- キー：PK `(id)`。部分 UK `(listing_id) WHERE state NOT IN ('cancelled','payment_expired')`。UK `(buyer_id, purchase_attempt_id)`。
- 索引：
  - `(next_deadline_at) WHERE next_deadline_at IS NOT NULL` — `deadline-runner`（1 分ごと、100 件ずつ、`FOR UPDATE SKIP LOCKED`）。
  - `(seller_id, state)`・`(buyer_id, state)` — 取引の一覧、退会の条件、未払いのコンビニ払いのカウント（1 人 2 件）。
  - `(listing_id)` — 出品と取引の照合（R1〜R4）と取引履歴。
  - `(state, updated_at) WHERE state NOT IN ('completed','cancelled','payment_expired')` — DR の再開時のずらし（1 万件ずつ）と R6。
- CHECK：
  - `buyer_id <> seller_id`。`state IN (...)`。`payment_method IN ('card','konbini','balance')`。
  - `price BETWEEN 300 AND 9999999`。`payment_fee >= 0`。`balance_amount BETWEEN 0 AND price + payment_fee`。`payment_method <> 'balance' OR balance_amount = price + payment_fee`。
  - `(state = 'disputed') = (resume_state IS NOT NULL)`。`resume_state IN ('paid','cancel_requested','shipped','delivered','received')`。
  - `refund_amount IS NULL OR (refund_amount > 0 AND refund_amount < price + payment_fee)`。
  - `(state = 'disputed' OR on_hold) OR paused_at IS NULL`。`NOT (state = 'disputed' OR on_hold) OR next_deadline_at IS NULL`。`paused_seconds >= 0`。
- RLS：2 者（`app.actor_id IN (buyer_id, seller_id)`）。サービスのロール：`deadline-runner`、`payments`・`shipping`・`ledger`・`ops-api` のイベントのコンシューマー（遷移関数を通る）、`listing-transaction-reconciler`（リードレプリカ）。
- 区分：P（金額の列は F）。
- 保持：取引の終わりから 10 年（ADR-0071。L5・L8）。期間の後は買い手・売り手の ID を残して題名のコピーを消す（仮名）。
- S1 の量：1 日 10 万行、1 年 3,650 万行（1 行 600 バイトで 22 GB）。進行中 50 万行前後。

### 3.2 `transaction_events`

取引のイベント（追記だけ）。DT-TXN-001 の行の番号を持つ。定義元：同 6.1 節。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `transaction_id` | `uuid` | NOT NULL | — | パーティションキー |
| `seq` | `integer` | NOT NULL | — | 取引ごとの連番 |
| `buyer_id` | `uuid` | NOT NULL | — | RLS のためのコピー |
| `seller_id` | `uuid` | NOT NULL | — | 同 |
| `event` | `text` | NOT NULL | — | 4.2 節のイベント（`purchase`・`payment_succeeded`・`deadline` など） |
| `deadline_column` | `text` | NULL | — | `event = 'deadline'` のとき、どの期限か |
| `actor_kind` | `text` | NOT NULL | — | `buyer`・`seller`・`system`・`operator` |
| `actor_id` | `uuid` | NULL | — | |
| `reason_code` | `text` | NULL | — | |
| `from_state` | `text` | NULL | — | 作成は NULL |
| `to_state` | `text` | NOT NULL | — | |
| `dt_row` | `text` | NOT NULL | — | DT-TXN-001 の行（`1`〜`38` と、追加した `14a`・`14b`・`21a`・`34a`） |
| `idempotency_key` | `text` | NULL | — | 画面の `Idempotency-Key`、`payment_inbox` の ID、`<carrier_inbox の ID>:<事象>`、期限は `deadline:<列>:<next_deadline_at>` |
| `case_id` | `uuid` | NULL | — | `cases`（content。論理参照） |
| `moderation_action_id` | `uuid` | NULL | — | `moderation_cancel` のとき |
| `rating_id` | `uuid` | NULL | — | `buyer_receipt`・`seller_rating` のとき |
| `listing_price` | `bigint` | NULL | — | `purchase` のときの出品の価格（照合 R5） |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |

- キー：PK `(transaction_id, seq)`。UK `(transaction_id, idempotency_key)`（NULL は重ならない）。
- 分割：`transaction_id` の範囲（UUIDv7 の月の境目）。1 つの取引のイベントは取引を作った月の区切りに入り、一意制約がパーティションキーを含む（D-21）。
- 索引：`(created_at)`（区切りごと）— 期限の遅れの SLI。
- CHECK：`dt_row ~ '^[1-9][0-9]?[a-z]?$'`。`(event = 'purchase') = (listing_price IS NOT NULL)`。`actor_kind IN (...)`。
- RLS：2 者（`buyer_id`・`seller_id` のコピー）。区分：P。
- 保持：取引と同じ 10 年。区切りごと S3 の `records` へコピーし、2 年を過ぎた区切りを `DROP`（[stores.md](stores.md) の 3 節）。
- S1 の量：1 日 60 万行（1 取引 6 イベントの見込み）。

### 3.3 `cancel_requests`

キャンセルの申し出（[ADR-0027](../../decisions/0027-cancellation-rules-and-listing-restoration.md)）。定義元：同 8 節。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `transaction_id` | `uuid` | NOT NULL | — | |
| `request_no` | `smallint` | NOT NULL | — | 取引ごとの連番 |
| `buyer_id` | `uuid` | NOT NULL | — | RLS のコピー |
| `seller_id` | `uuid` | NOT NULL | — | 同 |
| `requested_by` | `text` | NOT NULL | — | `buyer`・`seller` |
| `reason_code` | `text` | NOT NULL | — | `ship_overdue`・`mutual`・`buyer_mistake`・`seller_out_of_stock`・`other` |
| `state` | `text` | NOT NULL | `'open'` | `open`・`accepted`・`rejected`・`withdrawn`・`expired`・`superseded_by_shipment` |
| `due_at` | `timestamptz` | NOT NULL | — | 申し出 ＋ 48 時間 |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |
| `closed_at` | `timestamptz` | NULL | — | |

- キー：PK `(transaction_id, request_no)`。部分 UK `(transaction_id) WHERE state = 'open'` — 開いた申し出は 1 つ。
- 上限：`ship_overdue` を除いて 1 取引 3 件まで。遷移関数が、取引の行ロックの中で数える（行をまたぐので CHECK にできない）。
- CHECK：`request_no >= 1`。`reason_code <> 'ship_overdue' OR requested_by = 'buyer'`。`(state = 'open') = (closed_at IS NULL)`。
- RLS：2 者。区分：P。保持：取引と同じ。S1 の量：1 日 3,000 行（見込み）。

### 3.4 `reconciliation_runs`

core の照合の実行記録（出品と取引の照合、措置の適用の照合）。定義元：[observability.md](../observability.md) の 3 節、[transactions-and-state-machine.md](../transactions-and-state-machine.md) の 10 節。ledger の照合は `recon_runs`（[ledger-and-proceeds.md](ledger-and-proceeds.md)）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `uuidv7()` | |
| `kind` | `text` | NOT NULL | — | `listing_transaction`・`moderation_apply`・`search_index`・`dr_recovery` |
| `started_at` | `timestamptz` | NOT NULL | `now()` | |
| `finished_at` | `timestamptz` | NULL | — | |
| `examined` | `bigint` | NOT NULL | `0` | 見た件数 |
| `mismatches` | `integer` | NOT NULL | `0` | |
| `result` | `text` | NULL | — | `ok`・`mismatch`・`failed` |

- キー：PK `(id)`。索引：`(kind, started_at)`。
- RLS：なし（`reconcilers` のロール）。区分：M。保持：13 か月。S1 の量：1 日 300 行。

### 3.5 `reconciliation_findings`

照合の不一致の対象。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `uuidv7()` | |
| `run_id` | `uuid` | NOT NULL | — | → `reconciliation_runs(id)` |
| `rule` | `text` | NOT NULL | — | `R1`〜`R6` など |
| `target_type` | `text` | NOT NULL | — | `listing`・`transaction`・`moderation_action` |
| `target_id` | `uuid` | NOT NULL | — | |
| `severity` | `text` | NOT NULL | — | `page`・`ticket` |
| `detected_at` | `timestamptz` | NOT NULL | `now()` | |
| `resolved_at` | `timestamptz` | NULL | — | |
| `resolved_by` | `uuid` | NULL | — | |
| `resolution` | `text` | NULL | — | 直した遷移・措置の参照 |

- キー：PK `(id)`。FK `run_id`。索引：`(target_type, target_id)`。`(detected_at) WHERE resolved_at IS NULL` — 開いた不一致の一覧と指標。
- RLS：なし（`reconcilers`・`ops-api` のロール）。区分：M。保持：解決から 13 か月。

## 4. 外の置き場所

- Valkey：`listing:{id}:snap`（状態・バージョン・価格。60 秒以内）、`purchase:{listing_id}`（先着マーカー、15 秒、取り消しで比べて消す）（[stores.md](stores.md) の 1 節）。
- outbox のトピック：`transaction.created`・`paid`・`shipped`・`delivered`・`received`・`completed`・`cancelled`・`payment_expired`・`disputed`・`dispute_resolved`・`cancel_requested`。
- AppConfig：`ops.purchase_enabled`（全体・カテゴリ・出品）。
