# Data model: 開いた経路と法令

配布先、ほかのストア、別の決済の印と報告・請求・監査。`legal.*` の変更の記録、表示の文、透明性レポート、公的機関の求め。振る舞いは [openness.md](../openness.md) と [compliance-japan.md](../compliance-japan.md)。

- 別の決済の報告は、`ledger` の中の別のスキーマ `partner_data` に置く。ストアの営業、審査、順位、自社のアプリの役割からは読めない（[ADR-0010](../../decisions/0010-open-distribution-and-payment-routes.md)）。
- 名前は、元の `partner-data` から `partner_data` に揃えた。SQL の識別子は、引用しない限りハイフンを使えないためである。

## 1. ER 図

開いた経路

```mermaid
erDiagram
    submissions ||--o{ distribution_targets : "配布先"
    alternative_stores |o--o{ distribution_targets : "ストア"
    alternative_stores ||--o{ alternative_store_events : "遷移"
    store_registry_lists }o--o{ alternative_stores : "載せる"
    route_tokens |o--o{ reported_transactions : "報告"
    reported_transactions ||--o{ route_invoice_lines : "請求の行"
    route_invoices ||--o{ route_invoice_lines : "行"
    route_invoices ||--o{ route_arrears : "遅れ"
    route_audits }o--o{ reported_transactions : "抜き取り"

    submissions {
        uuid submission_id PK
        uuid app_id FK
        text kind
        text change_class
        text state
    }
    distribution_targets {
        uuid submission_id PK, FK
        text target_key PK
    }
    alternative_stores {
        uuid store_id PK
        text operator_name
        text state
    }
    alternative_store_events {
        uuid store_id PK, FK
        integer event_no PK
        text from_state
        text to_state
    }
    store_registry_lists {
        bigint list_seq PK
        bytea content_hash
    }
    route_tokens {
        uuid token_id PK
        uuid app_id
        text route
        timestamptz issued_at
    }
    reported_transactions {
        uuid report_id PK
        uuid developer_id
        text kind
    }
    route_invoice_lines {
        uuid invoice_id PK, FK
        uuid report_id PK, FK
    }
    route_invoices {
        uuid invoice_id PK
        uuid developer_id
        integer yyyymm
        text state
    }
    route_arrears {
        uuid arrear_id PK
        uuid developer_id
        text kind
    }
    route_audits {
        uuid audit_id PK
        uuid developer_id
        text quarter
    }
```

法令。保全フラグ `legal_holds` は [security-and-operations.md](security-and-operations.md) にある。

```mermaid
erDiagram
    disclosure_items ||--o{ disclosure_texts : "文"
    report_metric_defs ||--o{ report_metrics : "値"
    authority_requests ||--o{ authority_decisions : "決定"
    legal_config_changes |o--o{ policy_changes : "知らせ"

    disclosure_items {
        text item_id PK
        text surface
    }
    disclosure_texts {
        text item_id PK, FK
        text locale PK
        integer version PK
    }
    report_metric_defs {
        text metric PK
        integer def_version PK
        text description
    }
    report_metrics {
        text metric PK, FK
        integer def_version PK, FK
        text period PK
        integer revision PK
        numeric value
    }
    authority_requests {
        uuid request_id PK
        text authority_name
        text kind
    }
    authority_decisions {
        uuid request_id PK, FK
        integer decision_no PK
        text result
    }
    legal_config_changes {
        uuid change_id PK
        text config_key
        timestamptz applied_at
    }
    policy_changes {
        uuid policy_change_id PK
        text kind
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `distribution_targets`

提出時に選んだ配布先。10 まで。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：1 提出に平均 1.2 行。保持：提出と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `submission_id` | `uuid` | 不可 | 主キー。外部キー |
| `target_key` | `text` | 不可 | 主キー。`self`、またはストアの ID |
| `store_id` | `uuid` | 可 | 外部キー。`self` では NULL |

- `self` がなければ、決定の `scope` は `baseline` だけ。

### 2.2 `alternative_stores`

ほかのストアの登録簿。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：public。
- 量：数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `store_id` | `uuid` | 不可 | 主キー |
| `operator_name` | `text` | 不可 |  |
| `state` | `text` | 不可 | `applied`・`verifying`・`authorized`・`suspended`・`revoked`・`declined` |
| `public_key` | `bytea` | 可 |  |
| `revoked_at` | `timestamptz` | 可 | 更新は 90 日続ける |
| `row_version` | `bigint` | 不可 |  |

- 異議は、ストアの運営者が出す別の手続きで、`appeals` には入れない（相手が開発者ではない）。

### 2.3 `alternative_store_events`

登録簿の遷移。追記だけ。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：audit。
- 量：年に数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `store_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `reason_code` | `text` | 不可 | 手数料の未払いだけの理由は選べない |
| `decided_by` | `text[]` | 不可 | `suspended`・`revoked` は 2 人 |

### 2.4 `store_registry_lists`

署名して配る、認可の一覧。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：public。
- 量：年に数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `list_seq` | `bigint` | 不可 | 主キー。進むだけ |
| `content_hash` | `bytea` | 不可 |  |
| `rows` | `jsonb` | 不可 | 1,000 行まで |
| `approvals` | `jsonb` | 不可 | 名簿の 2 人の署名 |
| `signing_seq` | `bigint` | 不可 | 別のクラスタの ID（外部キーなし）。`signing_ledger` の番号 |
| `published_at` | `timestamptz` | 可 |  |

### 2.5 `route_tokens`

別の決済や外へのリンクに入る時に出す印。**誰の印かを残さない**。

- 置き場所：`commerce`。書き込み元：`commerce-service`。区分：public。
- 量：約 30 万行/月（想定）。保持：13 か月。仮の印で届かないものは 30 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `token_id` | `uuid` | 不可 | 主キー。乱数 |
| `app_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `route` | `text` | 不可 | `in_app_alternative`・`link_out` |
| `country` | `char(2)` | 不可 |  |
| `issued_at` | `timestamptz` | 不可 |  |
| `attribution_hours` | `integer` | 不可 | 率の表からコピーした値 |
| `gate_result` | `text` | 不可 | 年齢のゲートの結果。区分は書かない |
| `provisional` | `boolean` | 不可 | つながらずに出した仮の印 |

- **アカウント、端末、IP、商品の列を置かない**（CI で列名を調べる）。
- 定期購入で更新の報告が続くものは、最初の取引が終わるまで残す。

### 2.6 `reported_transactions`

開発者が報告した、別の経路の取引。追記だけ。

- 置き場所：`ledger` の `partner_data` スキーマ。書き込み元：`ledger-service`。区分：money。
- 量：約 5 万行/月（想定）。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `report_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `external_ref` | `text` | 不可 | 開発者側の番号 |
| `kind` | `text` | 不可 | `purchase`・`renewal`・`refund`・`no_purchase` |
| `report_seq` | `integer` | 不可 | 訂正の番号 |
| `token_id` | `uuid` | 可 | 別のクラスタの ID（外部キーなし） |
| `amount_ex_tax`・`tax_amount` | `bigint` | 可 |  |
| `currency`・`country` | `char(3)・char(2)` | 不可 |  |
| `occurred_at` | `timestamptz` | 不可 |  |
| `corrects` | `uuid` | 可 | 外部キー |

- 一意：`(developer_id, external_ref, kind, report_seq)`。

### 2.7 `route_invoices`

開発者への手数料の請求。

- 置き場所：`ledger` の `partner_data` スキーマ。書き込み元：`ledger-service`。区分：money。
- 量：開発者 × 月。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `invoice_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `yyyymm` | `integer` | 不可 | `(developer_id, yyyymm)` で一意 |
| `commission_amount`・`commission_tax_amount` | `bigint` | 不可 |  |
| `due_on` | `date` | 不可 |  |
| `state` | `text` | 不可 | `draft`・`issued`・`disputed`・`paid`・`written_off` |

### 2.8 `route_invoice_lines`

請求の行。

- 置き場所：`ledger` の `partner_data` スキーマ。書き込み元：`ledger-service`。区分：money。
- 量：約 5 万行/月。保持：請求と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `invoice_id` | `uuid` | 不可 | 主キー。外部キー |
| `report_id` | `uuid` | 不可 | 主キー。外部キー |
| `commission_row_id` | `uuid` | 不可 | 外部キー。率の行 |
| `commission_amount` | `bigint` | 不可 |  |
| `disputed` | `boolean` | 不可 | 異議のある行だけを分ける |

### 2.9 `route_arrears`

報告と支払いの遅れ。

- 置き場所：`ledger` の `partner_data` スキーマ。書き込み元：`ledger-service`。区分：money。
- 量：数十行。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `arrear_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `invoice_id` | `uuid` | 可 | 外部キー。報告の遅れでは NULL |
| `kind` | `text` | 不可 | `unreported`・`unpaid` |
| `stage` | `integer` | 不可 | DT-OPN-004 の行 |
| `decided_by` | `text[]` | 可 | 経路を閉じるのは 2 人 |
| `resolved_at` | `timestamptz` | 可 |  |

### 2.10 `route_audits`

報告の監査。

- 置き場所：`ledger` の `partner_data` スキーマ。書き込み元：`ledger-service`。区分：money。
- 量：四半期に数件。保持：資料は 180 日。結果の行は `legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `audit_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし） |
| `quarter` | `text` | 不可 |  |
| `result` | `text` | 可 |  |
| `materials_delete_after` | `date` | 不可 | 資料（S3）を消す日 |

### 2.11 `legal_config_changes`

`legal.*` の値の変更記録。追記だけ。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：audit。
- 量：年に数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | 不可 | 主キー |
| `config_key` | `text` | 不可 |  |
| `old_value`・`new_value` | `jsonb` | 可 | NULL は「結論がない」 |
| `approval_ref` | `text` | 不可 | 法務の結論の文書 |
| `applied_by` | `text` | 不可 |  |
| `applied_at` | `timestamptz` | 不可 |  |

### 2.12 `disclosure_items`

表示する事項の一覧。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：public。
- 量：約 60 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `item_id` | `text` | 不可 | 主キー |
| `surface` | `text` | 不可 | どの画面に出すか |
| `law_ref` | `text` | 不可 | 条 |
| `counsel_item` | `text` | 不可 | L1〜L15 |

### 2.13 `disclosure_texts`

表示の文。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：public。
- 量：事項 × 言語 × バージョン。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `item_id` | `text` | 不可 | 主キー。外部キー |
| `locale` | `text` | 不可 | 主キー |
| `version` | `integer` | 不可 | 主キー |
| `body` | `text` | 不可 |  |
| `approval_ref` | `text` | 可 | なければ、その画面を閉じる |

### 2.14 `policy_changes`

規約と条件の変更通知。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：public。
- 量：年に数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `policy_change_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 |  |
| `change_id` | `uuid` | 可 | 外部キー。`legal_config_changes` が元のとき |
| `notified_at`・`effective_at` | `timestamptz` | 不可 |  |
| `document_ref` | `text` | 不可 |  |

### 2.15 `report_metric_defs`

透明性レポートの数え方。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：public。
- 量：約 40 行 × バージョン。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `metric` | `text` | 不可 | 主キー |
| `def_version` | `integer` | 不可 | 主キー |
| `query_ref` | `text` | 不可 | 数える問い合わせ（リポジトリ） |
| `description` | `text` | 不可 |  |

### 2.16 `report_metrics`

報告の値。追記だけ。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：public。
- 量：約 500 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `metric` | `text` | 不可 | 主キー。外部キー |
| `def_version` | `integer` | 不可 | 主キー。外部キー |
| `period` | `text` | 不可 | 主キー |
| `revision` | `integer` | 不可 | 主キー。直した値は新しい番号 |
| `value` | `numeric(20,4)` | 不可 |  |
| `masked` | `boolean` | 不可 | 5 人未満で隠した |

### 2.17 `authority_requests`

公的機関の求め。法務の役割だけが読む。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：vault。
- 量：年に数十行（想定）。保持：`legal.retention`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `authority_name` | `text` | 不可 |  |
| `kind` | `text` | 不可 |  |
| `authenticity_check` | `jsonb` | 不可 | かけ直しの記録 |
| `legal_basis` | `text` | 不可 |  |
| `scope_enc` | `bytea` | 不可 | 対象の範囲。暗号化 |
| `received_at`・`due_at` | `timestamptz` | 可 |  |

### 2.18 `authority_decisions`

求めへの決定。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：vault。
- 量：依頼に 1〜3 行。保持：記録は `legal.retention`。渡したコピーは 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー。外部キー |
| `decision_no` | `integer` | 不可 | 主キー |
| `result` | `text` | 不可 | `disclosed`・`partial`・`refused` |
| `fields_disclosed` | `text[]` | 不可 | 渡した項目名。値は書かない |
| `decided_by` | `text[]` | 不可 | 2 人 |
| `copy_object_key` | `text` | 可 | 渡したコピー |

## 3. 表の外

| 置き場所 | 中身 | 書き込み元 |
| --- | --- | --- |
| Git と AppConfig の `legal` のマニフェスト | 鍵、値、`when_unset`（値がないときに閉じるもの）、関わる `gates`、L の番号 | 法務の結論の後、2 人の承認 |

`legal` のマニフェストの値が正本で、`legal_config_changes` は「いつ、どの結論で変わったか」の記録である。食い違えば、AppConfig の適用の履歴と比べ、機能を閉じる側に倒す。
