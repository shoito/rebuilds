# Data model: 定期購入

契約、期間、起点、変更の予約、請求を止める印、値上げの同意、割引。振る舞いは [subscriptions.md](../subscriptions.md)。更新の注文は [purchases-and-entitlements.md](purchases-and-entitlements.md) の `orders` にある。

- 状態は `transitionSubscription()` だけが書く。使えるかどうかは、契約の状態ではなく権利で決める。
- 期間は起点から数え直す（[ADR-0008](../../decisions/0008-subscription-lifecycle.md)）。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ subscriptions : "契約"
    subscriptions ||--o{ subscription_periods : "期間"
    subscriptions ||--o{ subscription_anchors : "起点"
    subscriptions ||--o{ subscription_events : "遷移"
    subscriptions ||--o| subscription_changes : "予約"
    subscriptions ||--o{ billing_holds : "止める印"
    subscriptions ||--o{ price_consents : "同意"
    accounts ||--o{ offer_redemptions : "割引"
    subscription_periods |o--o| orders : "請求"
    subscriptions ||--o{ entitlements : "権利"

    accounts {
        uuid account_id PK
        char storefront
        text state
    }
    subscriptions {
        uuid subscription_id PK
        uuid account_id FK
        text state
        timestamptz current_period_end
        timestamptz next_action_at
    }
    subscription_periods {
        uuid subscription_id PK, FK
        integer period_index PK
        text status
    }
    subscription_anchors {
        uuid subscription_id PK, FK
        integer anchor_no PK
        timestamptz anchor_at
        text reason
    }
    subscription_events {
        uuid subscription_id PK, FK
        integer event_no PK
        text from_state
        text to_state
    }
    subscription_changes {
        uuid subscription_id PK, FK
        integer effective_period_index
    }
    billing_holds {
        uuid subscription_id PK, FK
        text reason PK
        text source_id PK
        timestamptz released_at
    }
    price_consents {
        uuid subscription_id PK, FK
        integer price_rev PK
        timestamptz consented_at
    }
    offer_redemptions {
        uuid account_id PK, FK
        uuid group_id PK
        text offer_kind PK
        integer redemption_no PK
        bytea payment_method_ref_hash
    }
    orders {
        uuid order_id PK
        uuid account_id FK
        uuid developer_id
        text state
    }
    entitlements {
        uuid account_id PK, FK
        uuid entitlement_id PK
        text source_type
        timestamptz valid_until
        timestamptz revoked_at
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `subscriptions`

契約。まとまりごとに 1 つ。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：有効 500 万行。1 年に 約 500 万行ずつ増える（想定）。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 外部キー |
| `group_id`・`product_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `state` | `text` | 不可 | `active`・`grace`・`billing_retry`・`expired`・`revoked` |
| `auto_renew` | `boolean` | 不可 |  |
| `agreed_price_rev` | `integer` | 不可 | 同意した価格の改訂 |
| `billing_time_zone` | `text` | 不可 | 期間の暦 |
| `current_period_end` | `timestamptz` | 不可 |  |
| `next_action_at` | `timestamptz` | 可 | 更新・猶予・期限処理が見る時刻 |
| `original_transaction_id` | `uuid` | 不可 | 開発者への通知で使う |
| `paid_days_total` | `integer` | 不可 | 有効だった日数の合計。1 年を過ぎた率に使う |
| `row_version` | `bigint` | 不可 |  |

- 部分一意：`(account_id, group_id) WHERE state IN ('active','grace','billing_retry')`。
- 索引：`(next_action_at) WHERE next_action_at IS NOT NULL`。取り出しは `FOR UPDATE SKIP LOCKED`。

### 2.2 `subscription_periods`

契約の期間。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 510 万行/月。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `period_index` | `integer` | 不可 | 主キー。0 は試し。返した番号を使い直さない |
| `starts_at`・`ends_at` | `timestamptz` | 不可 |  |
| `order_id` | `uuid` | 可 | 外部キー |
| `status` | `text` | 不可 | `scheduled`・`current`・`ended`・`refunded` |

- `(subscription_id, period_index)` は `orders` と同じ組で、1 対 1 になる。

### 2.3 `subscription_anchors`

期間を数える起点。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：契約に平均 1.2 行。保持：契約と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `anchor_no` | `integer` | 不可 | 主キー |
| `anchor_at` | `timestamptz` | 不可 |  |
| `first_period_index` | `integer` | 不可 |  |
| `reason` | `text` | 不可 | `start`・`upgrade`・`recovered`・`enforcement_extension`・`developer_extension` |

### 2.4 `subscription_events`

契約の遷移。追記だけ。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 600 万行/月。保持：契約と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `rule_row` | `integer` | 不可 | DT-SUB-001 の行の番号 |
| `cause_id` | `text` | 不可 | `(subscription_id, cause_id)` で一意 |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.5 `subscription_changes`

次の更新で効く変更の予約。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 10 万行。保持：効いたら消す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `to_product_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `to_price_rev` | `integer` | 不可 |  |
| `effective_period_index` | `integer` | 不可 |  |

### 2.6 `billing_holds`

請求を止める印。外れるまで請求しない。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：ふだん数千行。A5・A6 で最大はそのアプリの契約の数。保持：契約と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `reason` | `text` | 不可 | 主キー。`enforcement_disabled`・`purchase_stop`・`ops_paused`・`chargeback_open` |
| `source_id` | `text` | 不可 | 主キー。措置・案件の ID |
| `placed_at` | `timestamptz` | 不可 |  |
| `released_at` | `timestamptz` | 可 |  |

### 2.7 `price_consents`

値上げへの同意。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：値上げのたびに契約の数。保持：契約と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `subscription_id` | `uuid` | 不可 | 主キー。外部キー |
| `price_rev` | `integer` | 不可 | 主キー |
| `amount` | `bigint` | 不可 | 表示した額 |
| `consented_by` | `uuid` | 不可 | 外部キー。未成年の契約では保護者のアカウント |
| `consented_at` | `timestamptz` | 不可 |  |

- 追記だけ。

### 2.8 `offer_redemptions`

トライアルと割引を使った記録。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 50 万行/月。保持：契約と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `group_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `offer_kind` | `text` | 不可 | 主キー。`introductory`・`promotional`・`win_back` |
| `redemption_no` | `integer` | 不可 | 主キー。導入の割引は 1 だけ（CHECK） |
| `subscription_id` | `uuid` | 不可 | 外部キー |
| `payment_method_ref_hash` | `bytea` | 不可 | 同じ支払いの方法での 3 件目を見つける |

## 3. 決めたこと

- 遷移の記録 `subscription_events` を追加した。領域の文書は `transitionSubscription()` が行を追加すると書くが、表名がなかった。
- 「有効だった日数の合計」は、期間を毎回足さずに `paid_days_total` に持つ。正しさは毎晩、期間の行から計算し直して確認する。
