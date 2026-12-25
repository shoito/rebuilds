# Data model: 法令と照会

`legal.*` のバージョンと変更、テナントの表明、捜査機関の照会、保全、取り出し。振る舞いは [regulatory-compliance-japan.md](../regulatory-compliance-japan.md)。方針は [ADR-0066](../../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md)・[ADR-0067](../../decisions/0067-legal-request-and-preservation.md)。

- 法令に関わる値の結論は書かない。`legal.*` の鍵の一覧と未設定の時の向きは [regulatory-compliance-japan.md](../regulatory-compliance-japan.md) の 4.2 節が正本で、値は AppConfig にある。
- `legal_requests`・`legal_holds`・`legal_exports` は法務とセキュリティの役割だけが読み書きする。AI エージェントは経路を持たない（ADR-0067、[ADR-0013](../../decisions/0013-agent-boundaries.md)）。操作は監査のアカウントへハッシュチェーンでコピーする。

## 1. ER 図

```mermaid
erDiagram
    legal_config_versions ||--o{ legal_config_changes : "changes"
    tenants ||--o{ tenant_legal_attestations : "attests"
    legal_requests ||--o{ legal_holds : "preserves"
    legal_requests ||--o{ legal_exports : "discloses"
    legal_holds ||--o{ legal_exports : "within"

    legal_config_versions {
        int version PK
        jsonb catalog
        timestamptz applied_at
    }
    legal_config_changes {
        uuid change_id PK
        text key
        text approval_ref
    }
    tenant_legal_attestations {
        uuid tenant_id PK
        uuid attestation_id PK
        text kind
    }
    legal_requests {
        uuid request_id PK
        text decision
        text notice_decision
    }
    legal_holds {
        uuid hold_id PK
        uuid request_id
        uuid tenant_id
        timestamptz expires_at
    }
    legal_exports {
        uuid export_id PK
        uuid hold_id
        bytea file_hash
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `legal_config_versions`

`legal.*` のカタログのバージョン（AppConfig に出したもの）。区分 C。共通。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `integer` | NOT NULL | 主キー |
| `catalog` | `jsonb` | NOT NULL | 鍵ごとの `prod_value`・`effective_from`・`effective_to`・`approval_ref`（ADR-0066 の列） |
| `applied_at` | `timestamptz` | NOT NULL | |
| `applied_by` | `text` | NOT NULL | |

### 2.2 `legal_config_changes`

鍵ごとの変更の記録。区分 A。追記だけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | NOT NULL | 主キー |
| `version` | `integer` | NOT NULL | → `legal_config_versions` |
| `key` | `text` | NOT NULL | |
| `before`・`after` | `jsonb` | NULL | |
| `approval_ref` | `text` | NOT NULL | 法務の承認 |
| `applied_by`・`applied_at` | | NOT NULL | |

### 2.3 `tenant_legal_attestations`

テナントの表明（復号の同意のモデル `tenant_attestation` など。L2・L5）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`attestation_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `decryption_consent` など |
| `attested_by` | `uuid` | NOT NULL | `admin_id` |
| `attested_at` | `timestamptz` | NOT NULL | |
| `document_ref` | `text` | NULL | テナントの規程の参照 |
| `revoked_at` | `timestamptz` | NULL | |

- 一意：`(tenant_id, kind) WHERE revoked_at IS NULL`。

### 2.4 `legal_requests`

捜査機関などの照会の案件。書類そのものは法務の保管場所。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | NOT NULL | 主キー |
| `received_at` | `timestamptz` | NOT NULL | |
| `requester_kind` | `text` | NOT NULL | |
| `document_ref` | `text` | NOT NULL | |
| `tenant_ids` | `uuid[]` | NOT NULL | |
| `scope` | `jsonb` | NOT NULL | 期間、種類 |
| `decision` | `text` | NULL | `disclose`・`refer_to_tenant`・`decline` |
| `notice_decision` | `text` | NULL | `notify`・`delay`・`no_notice`（既定は `legal.law_enforcement_notice_policy`） |
| `decided_by` | `text` | NULL | |

### 2.5 `legal_holds`

保全。範囲のイベントは保持期間を過ぎても消さない（DT-LOG-002 の行 1。I13）。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | NOT NULL | 主キー |
| `request_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `event_types` | `text[]` | NOT NULL | |
| `range_from`・`range_to` | `timestamptz` | NOT NULL | |
| `user_refs` | `uuid[]` | NULL | NULL は全員 |
| `expires_at` | `timestamptz` | NULL | |
| `approved_by` | `text[]` | NOT NULL | |
| `released_at` | `timestamptz` | NULL | |

- 消去の Worker は、消す前に `(tenant_id, event_type, day)` が有効な保全の範囲に入らないことを確認する。

### 2.6 `legal_exports`

取り出しと引き渡し。ファイルは引き渡しから 30 日で消す。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `export_id` | `uuid` | NOT NULL | 主キー |
| `request_id`・`hold_id` | `uuid` | NOT NULL | |
| `operators` | `text[]` | NOT NULL | セキュリティ担当と Ops の責任者（JIT 4 時間） |
| `file_hash` | `bytea` | NOT NULL | |
| `event_count` | `bigint` | NOT NULL | |
| `resolved_user` | `boolean` | NOT NULL | |
| `delivered_at` | `timestamptz` | NULL | |
| `delivered_to` | `text` | NULL | |
| `purged_at` | `timestamptz` | NULL | `delivered_at + 30 日` まで |
