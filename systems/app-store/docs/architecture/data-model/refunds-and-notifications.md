# Data model: 返金と開発者への通知

返金の案件と実行、チャージバック、開発者への通知と届け先。振る舞いは [refunds-and-notifications.md](../refunds-and-notifications.md)。

- 通知の中身に、アカウントの ID・メール・名前を入れない。人を指すのは `app_account_ref` だけである（[ADR-0012](../../decisions/0012-privacy-and-minors.md)）。

## 1. ER 図

```mermaid
erDiagram
    orders ||--o{ refund_cases : "求め"
    refund_cases ||--o{ refund_case_events : "遷移"
    refund_cases |o--o{ refunds : "実行"
    orders ||--o{ refunds : "返した額"
    orders ||--o{ chargebacks : "争い"
    app_event_counters ||--o{ developer_events : "連番"
    developer_events ||--o{ event_deliveries : "送信"
    event_endpoints ||--o{ event_deliveries : "届け先"

    orders {
        uuid order_id PK
        uuid account_id FK
        uuid developer_id
        text state
    }
    refund_cases {
        uuid refund_case_id PK
        uuid order_id FK
        text state
    }
    refund_case_events {
        uuid refund_case_id PK, FK
        integer event_no PK
    }
    refunds {
        uuid refund_id PK
        uuid order_id FK
        integer refund_seq
        text state
    }
    chargebacks {
        uuid chargeback_id PK
        uuid order_id FK
        text provider_case_id
        text state
    }
    app_event_counters {
        uuid app_id PK
        bigint next_seq
    }
    developer_events {
        uuid app_id PK
        bigint app_seq PK
        date occurred_on PK
        uuid event_id
        text type
    }
    event_deliveries {
        uuid event_id PK
        uuid endpoint_id PK, FK
        date occurred_on PK
        text state
    }
    event_endpoints {
        uuid endpoint_id PK
        uuid app_id
        text environment
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `refund_cases`

返金の案件。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 10 万行/月（申請率 1%）。人の見直し 2 万。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `refund_case_id` | `uuid` | 不可 | 主キー |
| `order_id` | `uuid` | 不可 | 外部キー |
| `state` | `text` | 不可 | `open`・`info_wait`・`review`・`approved`・`declined`・`executing`・`completed`・`failed`・`reversed` |
| `rule_row` | `integer` | 可 | 当たった DT-RFN-001 の行 |
| `requested_by` | `text` | 不可 | `buyer`・`guardian`・`system`・`staff` |
| `reason_code` | `text` | 不可 | 開発者へ渡すのはこのコードだけ |
| `buyer_note_enc` | `bytea` | 可 | 利用者の文。開発者に渡さない |
| `developer_answer` | `jsonb` | 可 | 使われ方の回答 |
| `decided_by` | `text` | 可 |  |
| `info_due_at` | `timestamptz` | 可 | 12 時間 |
| `row_version` | `bigint` | 不可 |  |

- 部分一意：`(order_id) WHERE state IN ('open','info_wait','review','approved','executing')`。

### 2.2 `refund_case_events`

案件の遷移。追記だけ。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：約 40 万行/月。保持：案件と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `refund_case_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `actor_ref` | `text` | 不可 |  |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.3 `refunds`

返金の実行。提供者を呼ぶ前に書く。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：money。
- 量：約 10 万行/月。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `refund_id` | `uuid` | 不可 | 主キー。提供者への参照番号 |
| `order_id` | `uuid` | 不可 | 外部キー |
| `refund_case_id` | `uuid` | 可 | 外部キー。按分などの自動の返金では NULL |
| `refund_seq` | `integer` | 不可 | `(order_id, refund_seq)` で一意。1〜20 |
| `amount` | `bigint` | 不可 |  |
| `cumulative_amount` | `bigint` | 不可 | この返金までの累計。台帳の割り方に使う |
| `state` | `text` | 不可 | `created`・`succeeded`・`unknown`・`failed` |
| `reason_code` | `text` | 不可 |  |

- 書くときに注文の行をロックし、`orders.refunded_amount` と `refund_seq` を同じトランザクションで進める。

### 2.4 `chargebacks`

チャージバック。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：money。
- 量：約 2,000 行/月（想定）。保持：`orders` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `chargeback_id` | `uuid` | 不可 | 主キー |
| `order_id` | `uuid` | 不可 | 外部キー |
| `provider_case_id` | `text` | 不可 | 一意 |
| `state` | `text` | 不可 | `opened`・`evidence_sent`・`won`・`lost`・`reversed` |
| `amount`・`provider_fee` | `bigint` | 不可 |  |
| `evidence_due_at` | `timestamptz` | 可 |  |

### 2.5 `app_event_counters`

アプリごとの通知の連番。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 5 万行。保持：アプリと同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `next_seq` | `bigint` | 不可 |  |

- outbox を読む 1 つの処理だけが進める。

### 2.6 `developer_events`

開発者への通知。履歴の API の元。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：linkage。
- 量：平均 10 件/秒。1 日 約 86 万行、180 日で 約 1.6 億行。保持：180 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `app_seq` | `bigint` | 不可 | 主キー。確定後に付ける番号 |
| `occurred_on` | `date` | 不可 | 主キー。分ける鍵 |
| `event_id` | `uuid` | 不可 | 開発者が二重を捨てる鍵 |
| `type` | `text` | 不可 |  |
| `object_id` | `uuid` | 不可 | 取引か契約の ID |
| `object_version` | `integer` | 不可 | 小さい番号を捨てるための順番 |
| `payload` | `jsonb` | 不可 | コピーと、署名した取引の証明。アカウントの ID を入れない |
| `environment` | `text` | 不可 | `production`・`sandbox` |

- 日ごとに分け、古い区切りを丸ごと消す。
- 一意制約に `occurred_on` が入るので、`(app_id, app_seq)` の一意は `app_event_counters` で守り、毎日の検査で確認する。

### 2.7 `event_endpoints`

開発者の届け先。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：secret。
- 量：約 1 万行。保持：消してから 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `endpoint_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `url` | `text` | 不可 | 宛先の検査を通ったもの |
| `environment` | `text` | 不可 |  |
| `secret_ref` | `text` | 不可 | Secrets Manager の参照 |
| `failing_since` | `timestamptz` | 可 | 72 時間で警告 |

### 2.8 `event_deliveries`

送信の試行。5 回まで。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：telemetry。
- 量：約 100 万行/日。保持：30 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `event_id` | `uuid` | 不可 | 主キー |
| `endpoint_id` | `uuid` | 不可 | 主キー。外部キー |
| `occurred_on` | `date` | 不可 | 主キー。分ける鍵 |
| `attempt` | `integer` | 不可 |  |
| `state` | `text` | 不可 | `pending`・`delivered`・`dead` |
| `next_at` | `timestamptz` | 可 |  |
| `last_status` | `integer` | 可 |  |

## 3. 決めたこと

- 返金の行に `cumulative_amount` を置いた。台帳は、届く順ではなく `refund_seq` と累計で割る（[ADR-0068](../../decisions/0068-journal-types-and-cumulative-refunds.md)）。
- 案件の遷移の記録 `refund_case_events` を追加した。
