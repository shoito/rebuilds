# Data model: 法令と運用

`legal.*` の値、テナントの表明、照会と保全、国外への送信先、運用者の権限、リージョンの切り替え、outbox。`watch` と `lab` のアカウントの表も書く。振る舞いは [regulatory-and-privacy-japan.md](../regulatory-and-privacy-japan.md)、[security.md](../security.md) の 9 節、[infrastructure.md](../infrastructure.md)、[observability.md](../observability.md) の 7 節。法令の結論は書かない（**法務の確認待ち**）。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    legal_requests ||--o{ legal_holds : "holds"
    legal_config_values ||--o{ overseas_transfers : "permits"
    tenants ||--o{ tenant_attestations : "attests"
    tenants ||--o{ legal_requests : "concerns"
    support_grants ||--o{ operator_access_grants : "allows"

    legal_requests {
        uuid request_id PK
        uuid tenant_id
        timestamptz received_at
        text state
    }
    legal_holds {
        uuid hold_id PK
        uuid request_id
        uuid tenant_id
        jsonb scope
    }
    legal_config_values {
        text key PK
        timestamptz effective_from PK
        text l_ref
        jsonb value
        text approval_ref
        integer catalog_version
    }
    overseas_transfers {
        uuid transfer_id PK
        text purpose
        text provider
        text country
        text legal_key
    }
    tenant_attestations {
        uuid tenant_id PK
        text kind PK
        integer text_version PK
        uuid attested_by
        timestamptz attested_at
    }
    operator_access_grants {
        uuid access_grant_id PK
        text operator_ref
        text case_id
        text scope
    }
    region_switches {
        uuid switch_id PK
        text from_region
        text to_region
        timestamptz decided_at
        text reason
    }
    outbox {
        uuid outbox_id PK
        timestamptz created_at PK
        text topic
        jsonb payload
        timestamptz sent_at
    }
    watch_checks {
        text check_kind PK
        text site PK
        uuid ran_at PK
        text result
        integer latency_ms
    }
    lab_devices {
        text lab_device_id PK
        text model
        text os_build
        text state
    }
```

## 2. 表

### 2.1 `legal_config_values`

法務が承認した値。行がなければ「未設定の時」の値を返す（DT-LEGAL-001）。

主キーは `(key, effective_from)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key`・`l_ref` | `text` | — | 鍵と L の番号 |
| `value` | `jsonb` | — | 値 |
| `effective_from`・`effective_to` | `timestamptz` | 後だけ可 | 有効な期間。切れたら未設定に戻る |
| `approval_ref`・`catalog_version` | `text`・`integer` | — | 承認の記録と、一覧のバージョン |

### 2.2 `tenant_attestations`

規程と周知を済ませたという、テナントの表明（L1）。確認はしない。

主キーは `(tenant_id, kind, text_version)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `kind`・`text_version` | `text`・`integer` | — | 種類と、文のバージョン |
| `attested_by`・`attested_at` | `uuid`・`timestamptz` | — | 人と時刻 |

### 2.3 `legal_requests`

照会の案件。書類そのものは置かず、参照だけを持つ。

主キーは `(request_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | — | 主キー |
| `tenant_id`・`received_at` | `uuid`・`timestamptz` | — | 相手のテナントと受けた時刻 |
| `state` | `text` | — | `received`・`held`・`exported`・`closed` |
| `decision_ref`・`notice_decision` | `text` | 可 | 法務の判断の参照と、通知するか（既定は `notify`） |
| `exported_sha256`・`exported_by` | `bytea`・`text[]` | 可 | 取り出したもののハッシュと 2 人 |

### 2.4 `legal_holds`

保全。範囲は、テナント、期間、種類、端末か利用者の一覧で決める。

主キーは `(hold_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | — | 主キー |
| `request_id`・`tenant_id` | `uuid` | — | → `legal_requests` |
| `scope` | `jsonb` | — | 範囲 |
| `expires_at`・`released_at` | `timestamptz` | 後だけ可 | 既定 90 日。延ばす時は承認し直す |
| `approved_by` | `text[]` | — | 2 人 |
| `manifest_object_key` | `text` | 可 | 範囲の記録だけをコピーしたファイルの一覧（9 節の G5） |

### 2.5 `overseas_transfers`

国外へ送る機能の台帳（L3）。ここにない送信先へは、出口が通さない。

主キーは `(transfer_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `transfer_id` | `uuid` | — | 主キー |
| `purpose`・`provider`・`country` | `text` | — | 目的、提供者、国 |
| `fields`・`legal_key` | `text[]`・`text` | — | 送る項目と、可否を決める鍵 |

### 2.6 `operator_access_grants`

**運用者が**、一時に得た権限。

主キーは `(access_grant_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `access_grant_id` | `uuid` | — | 主キー |
| `operator_ref`・`case_id` | `text` | — | 人と案件 |
| `scope` | `text` | — | `prod_repair`・`tenant_records`。端末への命令という値はない |
| `tenant_id`・`support_grant_id` | `uuid` | 可 | → `support_grants` |
| `exception_kind`・`tenant_notified_at` | `text`・`timestamptz` | 可 | 許可のない閲覧（取り違えか侵害の疑い）と、72 時間以内の通知 |
| `approved_by`・`reason` | `text[]`・`text` | — | 別の 1 人。例外は 2 人 |
| `granted_at`・`expires_at` | `timestamptz` | — | 4 時間まで |

### 2.7 `region_switches`

東京と大阪の切り替えの記録。

主キーは `(switch_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `switch_id` | `uuid` | — | 主キー |
| `from_region`・`to_region` | `text` | — | 向き |
| `decided_at`・`reason`・`approved_by` | `timestamptz`・`text`・`text[]` | — | 判断 |
| `replica_lag_seconds` | `integer` | 可 | 失いうる量 |

### 2.8 `outbox`

状態の変化を、同じトランザクションで外へ通知するための行（[ADR-0001](../../decisions/0001-platform-and-stack.md)）。

主キーは `(outbox_id, created_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `outbox_id` | `uuid` | — | 主キー |
| `topic`・`payload` | `text`・`jsonb` | — | ID、状態、数だけ。個人の値と端末から来た文字を入れない |
| `tenant_id` | `uuid` | 可 | テナント |
| `created_at`・`sent_at` | `timestamptz` | 後だけ可 | 時刻 |

### 2.9 `watch_checks`

監視の結果。`watch` のアカウントに置き、`prod` から変えられない。

主キーは `(check_kind, site, ran_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ran_at` | `uuid` | — | 主キー |
| `check_kind`・`site` | `text` | — | 種類と、`tokyo`・`osaka` |
| `result`・`latency_ms` | `text`・`integer` | 後だけ可 | 結果と時間 |

### 2.10 `lab_devices`

検証の部屋の実機。`lab` のアカウントに置く。

主キーは `(lab_device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `lab_device_id` | `text` | — | 主キー |
| `model`・`os_build` | `text` | — | 機種と OS |
| `slot`・`boot_area` | `smallint`・`text` | 前だけ可 | 60 の枠と、`r0`・`test`。予備は枠が NULL |
| `state` | `text` | — | `reimaging`・`r0_ready`・`r0_running`・`night_test`・`broken` |
