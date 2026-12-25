# Data model: 購入と権利

購入の意図、注文、請求の試行、取引、権利、開発者ごとの番号、`commerce` が持つコピー。振る舞いは [purchases-and-entitlements.md](../purchases-and-entitlements.md)。

- 権利の正本は `entitlement_events`。`entitlements` は同じトランザクションで畳み込んだ現在の形である。書くのは `applyEntitlementEvent()` だけ。
- `orders` は 1 つの表で、購入・定期購入・家族・価格と税・法令の列をすべて持つ。列はどれも注文を作った時のコピーで、後の訂正で書き換えない。
- 開発者に、この節の表を直接に読ませない。`app_account_ref` と自分のアプリの分だけを返す関数を通す（[data-model.md](../data-model.md) の 3.3 節）。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ purchase_intents : "買う意図"
    purchase_intents |o--o| orders : "作る"
    accounts ||--o{ orders : "注文"
    orders ||--o{ payment_attempts : "請求"
    orders ||--o{ transactions : "取引"
    accounts ||--o{ entitlements : "使える権利"
    entitlements ||--o{ entitlement_events : "イベント"
    accounts ||--o{ app_account_refs : "開発者ごとの番号"
    accounts ||--o{ entitlement_proofs : "証明の連番"
    product_copies ||--o{ orders : "売る物のコピー"
    product_copies ||--o{ price_copies : "価格のスナップショット"
    app_sale_copies ||--o{ product_copies : "売れるか"
    app_ownership_copies }o--|| app_sale_copies : "持ち主のコピー"

    accounts {
        uuid account_id PK
        char storefront
        text state
    }
    purchase_intents {
        uuid purchase_intent_id PK
        uuid account_id FK
        uuid product_id
        text result
    }
    orders {
        uuid order_id PK
        uuid account_id FK
        uuid developer_id
        text state
    }
    payment_attempts {
        uuid attempt_id PK
        uuid order_id FK
        text state
        timestamptz next_inquiry_at
    }
    transactions {
        uuid transaction_id PK
        uuid original_transaction_id
        text delivery_state
    }
    entitlements {
        uuid account_id PK, FK
        uuid entitlement_id PK
        text source_type
        timestamptz valid_until
        timestamptz revoked_at
    }
    entitlement_events {
        uuid account_id PK, FK
        uuid entitlement_id PK, FK
        integer seq PK
        text kind
    }
    app_account_refs {
        uuid account_id PK, FK
        uuid developer_id PK
        uuid app_account_ref
    }
    entitlement_proofs {
        uuid account_id PK, FK
        uuid app_id PK
        bytea device_key_fingerprint PK
    }
    product_copies {
        uuid product_id PK
        uuid app_id
        text sale_state
    }
    price_copies {
        uuid product_id PK
        char country PK
        integer price_rev PK
        bigint amount
    }
    app_sale_copies {
        uuid app_id PK
        boolean purchase_stop
    }
    app_ownership_copies {
        uuid app_id PK
        timestamptz valid_from PK
        uuid developer_id
        bigint source_version
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `purchase_intents`

端末で購入を押した 1 回。二重の購入を防ぐ鍵。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 1,200 万行/月。保持：90 日（想定。注文は別に残る）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `purchase_intent_id` | `uuid` | 不可 | 主キー。端末が作る |
| `account_id` | `uuid` | 不可 | 外部キー |
| `product_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `price_rev` | `integer` | 不可 | 端末が見た価格の改訂 |
| `result` | `text` | 不可 | `accepted`・`price_changed`・`already_owned`・`approval_required`・`purchase_unavailable` |
| `order_id` | `uuid` | 可 | 作った、または開いていた注文 |

### 2.2 `orders`

注文。1 つの表に、すべてのコピーの列を持つ。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage・money。
- 量：約 1,010 万行/月（都度 500 万、更新 約 510 万）。最大 300 件/秒。保持：`legal.retention`（税と会計の期間）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `order_id` | `uuid` | 不可 | 主キー |
| `purchase_intent_id` | `uuid` | 可 | 外部キー。更新の注文は NULL。一意 |
| `account_id` | `uuid` | 不可 | 外部キー |
| `payer_account_id` | `uuid` | 不可 | 外部キー。支払った人。家族の管理者のことがある |
| `app_id`・`product_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし）。注文を作った時の持ち主（`app_ownership_copies` から引いたコピー） |
| `state` | `text` | 不可 | `pending`・`paid`・`failed` |
| `paid_at` | `timestamptz` | 可 | 台帳の月を決める時刻 |
| `currency` | `char(3)` | 不可 |  |
| `gross_amount` | `bigint` | 不可 | 支払う額（税込み） |
| `sales_tax_amount` | `bigint` | 不可 | 売上の消費税 |
| `commission_amount` | `bigint` | 不可 | 手数料 |
| `commission_tax_amount` | `bigint` | 不可 | 手数料の消費税 |
| `developer_net_amount` | `bigint` | 不可 | 開発者の取り分 |
| `refunded_amount` | `bigint` | 不可 | 返した額の累計。`CHECK (BETWEEN 0 AND gross_amount)` |
| `refund_seq` | `integer` | 不可 | 返金の番号。20 まで |
| `commission_row_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし）。`commission_schedule` の行 |
| `tax_rule_version` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし）。`tax_rule_versions` の行 |
| `price_rev` | `integer` | 不可 |  |
| `payment_route` | `text` | 不可 | `store_billing`。ほかの経路の取引は `reported_transactions` |
| `developer_class` | `text` | 不可 | 手数料の区分のコピー |
| `subscription_id` | `uuid` | 可 | 外部キー。定期購入の注文 |
| `period_index` | `integer` | 可 | 0 は試し |
| `age_band_at_order`・`age_source_at_order` | `text` | 不可 | その時の区分と出どころ |
| `approval_request_id` | `uuid` | 可 | 外部キー。保護者の承認。一意 |
| `basis_approval_request_id` | `uuid` | 可 | 外部キー。更新の注文が、最初の承認を指す列 |
| `disclosure_version_set` | `text` | 不可 | 表示した表示の文のバージョンの組 |
| `legal_config_version` | `text` | 不可 |  |
| `row_version` | `bigint` | 不可 |  |
| `sales_tax_withheld` | `boolean` | 不可 | 売上の消費税をストアが預かるか |

- 部分一意：`(account_id, product_id) WHERE state='pending'`。一意：`(subscription_id, period_index)`。
- CHECK：税を取り分に含める行では `gross = commission + commission_tax + developer_net`、`tax_payable` に置く行では、これに `sales_tax` を追加する。どちらかは `tax_rule_version` の行が決めるので、`sales_tax_withheld`（真偽）の列で場合を分ける。
- CHECK：区分が未成年なら `approval_request_id` か `basis_approval_request_id` が NOT NULL。
- 索引：`(paid_at) WHERE state='paid'`（照合）、`(developer_id, paid_at)`、`(account_id, order_id)`。
- S1 では分けない（1 年 約 1.2 億行）。一意制約に月を入れられないためで、S2 の前に見直す。

### 2.3 `payment_attempts`

請求の試行。提供者を呼ぶ**前に**書く。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：money。
- 量：約 1,200 万行/月。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `attempt_id` | `uuid` | 不可 | 主キー。提供者への参照番号 |
| `order_id` | `uuid` | 不可 | 外部キー |
| `state` | `text` | 不可 | `created`・`succeeded`・`declined`・`unknown`・`not_found` |
| `provider` | `text` | 不可 |  |
| `provider_ref` | `text` | 可 |  |
| `payment_method_ref` | `text` | 不可 | 提供者側の支払いの手段の番号 |
| `decline_kind` | `text` | 可 | `soft`・`hard`・`provider` |
| `next_inquiry_at` | `timestamptz` | 可 |  |

- 部分一意：`(order_id) WHERE state IN ('created','unknown','not_found')`。
- カード番号を持たない。

### 2.4 `transactions`

取引。開発者に表示する単位で、署名した証明の元。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 1,010 万行/月。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `transaction_id` | `uuid` | 不可 | 主キー |
| `original_transaction_id` | `uuid` | 不可 | 定期購入の最初の取引 |
| `order_id` | `uuid` | 不可 | 外部キー |
| `app_account_ref` | `uuid` | 不可 | 開発者に渡す番号 |
| `ownership` | `text` | 不可 | `purchased`・`shared` |
| `delivery_state` | `text` | 不可 | `unfinished`・`finished` |
| `object_version` | `integer` | 不可 | 通知の順番 |

### 2.5 `entitlement_events`

権利のイベント。**権利の正本**。追記だけ。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 143 万行/日（無料の入手）と、有料の最大 約 33 万行/日。1 年 最大 約 6.4 億行。保持：`legal.retention`。退会後も番号だけで残す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `entitlement_id` | `uuid` | 不可 | 主キー。外部キー |
| `seq` | `integer` | 不可 | 主キー。権利ごとの番号 |
| `kind` | `text` | 不可 | `granted`・`extended`・`shared`・`revoked`・`restored` |
| `source_type` | `text` | 不可 | `order`・`subscription`・`share`・`free` |
| `source_id` | `uuid` | 不可 |  |
| `cause_id` | `text` | 不可 | 同じ原因を 2 回書かないための鍵 |
| `effective_at` | `timestamptz` | 不可 | 効く時刻 |
| `valid_until` | `timestamptz` | 可 |  |
| `approval_request_id` | `uuid` | 可 | 外部キー。注文のない無料の入手での、保護者の承認。`(account_id, approval_request_id)` で部分一意 |

- `account_id` のハッシュで 64 に分ける。時間では分けない。畳み込みがいつもアカウントごとだからである。
- 一意：`(account_id, source_type, source_id, cause_id)`。`source_id` が決まれば `account_id` も決まるので、[ADR-0052](../../decisions/0052-entitlement-lines-and-folding.md) の 3 つの組の一意と同じ意味になる。分けた表の一意制約には、分ける鍵を入れる必要がある。

### 2.6 `entitlements`

現在の権利。出どころごとに 1 行。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 5 億行/年ずつ増える。保持：退会まで。退会後は使えない形で残す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `entitlement_id` | `uuid` | 不可 | 主キー |
| `app_id`・`product_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `source_type` | `text` | 不可 |  |
| `source_id` | `uuid` | 不可 |  |
| `valid_until` | `timestamptz` | 可 | NULL は無期限 |
| `revoked_at` | `timestamptz` | 可 |  |
| `last_seq` | `integer` | 不可 | 畳み込んだ最後のイベント |

- `account_id` のハッシュで 64 に分ける。
- 一意：`(account_id, product_id, source_type, source_id)`。
- 部分一意：`(account_id, product_id) WHERE source_type IN ('order','free') AND revoked_at IS NULL AND valid_until IS NULL`。
- 措置（A5・A6）はここに書かない。

### 2.7 `app_account_refs`

開発者ごとに違う、買い手の番号。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 1 億行。保持：退会まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `developer_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `app_account_ref` | `uuid` | 不可 | 乱数。一意。`account_id` から計算で作らない |

### 2.8 `entitlement_proofs`

権利の証明の発行の連番。端末が古い証明を見分ける。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 5,000 万行（端末 1 台に買い物のあるアプリ 5 つ）。保持：90 日使われなければ消す（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。外部キー |
| `app_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `device_key_fingerprint` | `bytea` | 不可 | 主キー |
| `issued_seq` | `bigint` | 不可 | 進むだけ |
| `last_issued_at` | `timestamptz` | 不可 |  |

- 証明そのものは置かない。畳み込みからいつでも作り直す。

### 2.9 `product_copies`

`catalog` の売る物のコピー。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 30 万行。保持：元と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `product_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `kind` | `text` | 不可 |  |
| `group_id` | `uuid` | 可 | 別のクラスタの ID（外部キーなし） |
| `group_level` | `integer` | 可 |  |
| `family_shareable` | `boolean` | 不可 |  |
| `sale_state` | `text` | 不可 |  |
| `source_version` | `bigint` | 不可 | これより古いコピーを捨てる |

### 2.10 `price_copies`

`catalog` の価格の予定のコピー。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：business・public。
- 量：約 30 万行 × 改訂。保持：元と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `product_id` | `uuid` | 不可 | 主キー |
| `country` | `char(2)` | 不可 | 主キー |
| `price_rev` | `integer` | 不可 | 主キー |
| `currency` | `char(3)` | 不可 |  |
| `amount` | `bigint` | 不可 |  |
| `starts_at`・`ends_at` | `timestamptz` | 可 |  |
| `source_version` | `bigint` | 不可 |  |

### 2.11 `app_sale_copies`

アプリごとの、売ってよいかのコピー。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 5 万行。保持：元と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー |
| `purchase_stop` | `boolean` | 不可 |  |
| `acquisition_stop` | `boolean` | 不可 | 入手を止める措置が効いているか |
| `sell_enabled` | `boolean` | 不可 | 開発者の `sell` のうち、`catalog` で決まる分。税区分は `money_rule_copies` で確認する |
| `age_rating` | `text` | 不可 |  |
| `source_version` | `bigint` | 不可 |  |
| `updated_at` | `timestamptz` | 不可 | 遅れを測る |

### 2.12 `app_ownership_copies`

持ち主の期間のコピー。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 6 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー |
| `valid_from` | `timestamptz` | 不可 | 主キー |
| `valid_to` | `timestamptz` | 可 |  |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `source_version` | `bigint` | 不可 | アプリごとに 1 ずつ増える番号。飛んだら取り直す |
| `received_at` | `timestamptz` | 不可 |  |

- 期間の行がない時刻の注文は作らない（買えない）。

### 2.13 `money_rule_copies`

`ledger` の料率・税・開発者の区分のコピー。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 10 万行。保持：元と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rule_kind` | `text` | 不可 | 主キー。`commission`・`tax`・`developer_class`・`developer_residency` |
| `rule_row_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 可 | 別のクラスタの ID（外部キーなし）。区分の行だけ |
| `keys`・`values` | `jsonb` | 不可 | 引く鍵と値 |
| `valid` | `tstzrange` | 不可 |  |
| `source_version` | `bigint` | 不可 |  |

- 有効日の 24 時間前までに届いていることを毎時確認する。

## 3. 決めたこと

- **`orders` の列を 1 か所に集めた。** 正本はこの表である。定期購入（`subscription_id`・`period_index`）、家族（年齢区分と承認）、価格と税（額の 5 つと行の ID）、法令（表示の文と設定のバージョン）、譲渡（`developer_id`）を追加した。更新の注文が最初の承認を指す列は `basis_approval_request_id` と名付けた。
- コピーの表は `_copies` で終わる名前にした。コピーには `source_version` があり、正本側の画面からは読まない。
- 権利の証明の発行の連番（[ADR-0053](../../decisions/0053-per-app-device-bound-entitlement-proofs.md)）の置き場所が領域の文書になかったので、`entitlement_proofs` を追加した。
