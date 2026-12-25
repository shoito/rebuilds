# Data model: テナントと管理者

テナント、契約の台数、IdP の接続、管理者と役割、承認の鍵、社員の `user_ref`、サポートの許可、監査。振る舞いは [identity-and-device-enrollment.md](../identity-and-device-enrollment.md) の 4・6 節と [security.md](../security.md) の 9 節。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    tenants ||--o{ tenant_contracts : "contract"
    tenants ||--o{ tenant_idp_connections : "federates"
    tenants ||--o{ users : "provisions"
    users ||--o| admins : "is"
    admins ||--o{ admin_roles : "has role"
    admins ||--o{ approver_credentials : "holds"
    admins ||--o{ break_glass_admins : "holds"
    groups ||--o{ group_members : "has"
    users ||--o{ group_members : "member of"
    tenants ||--o{ support_grants : "allows"
    tenants ||--o{ admin_audit_log : "chains"

    tenants {
        uuid tenant_id PK
        text slug
        text kind
        text state
    }
    tenant_contracts {
        uuid tenant_id PK
        uuid effective_from PK
        integer contracted_devices
    }
    tenant_idp_connections {
        uuid tenant_id PK
        uuid connection_id PK
        text protocol
    }
    users {
        uuid tenant_id PK
        uuid user_ref PK
        text idp_subject
        text state
    }
    admins {
        uuid tenant_id PK
        uuid admin_id PK
        uuid user_ref
        text state
    }
    admin_roles {
        uuid tenant_id PK
        uuid admin_id PK
        text role PK
    }
    approver_credentials {
        uuid tenant_id PK
        bytea credential_id PK
        uuid admin_id
        timestamptz usable_from
    }
    break_glass_admins {
        uuid tenant_id PK
        bytea credential_id PK
        uuid admin_id
    }
    groups {
        uuid tenant_id PK
        uuid group_id PK
        text idp_group_ref
        text display_name
    }
    group_members {
        uuid tenant_id PK
        uuid group_id PK
        uuid user_ref PK
    }
    support_grants {
        uuid tenant_id PK
        uuid support_grant_id PK
        text case_id
    }
    admin_audit_log {
        uuid tenant_id PK
        bigint seq PK
        timestamptz occurred_at PK
        text action
        text target_kind
        text target_id
        bytea hash
    }
```

## 2. 表

### 2.1 `tenants`

テナント。R0 の部屋、R1 の自社の社員、監視の A・B も、それぞれ 1 つのテナントとして持つ。顧客の 30 とは `kind` で分ける。

主キーは `(tenant_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `slug` | `text` | — | 短い名前 |
| `kind` | `text` | — | `customer`・`lab`・`staff`・`watch` |
| `state` | `text` | — | `active`・`suspended`・`closed`。登録の判定（DT-ID-002 の 2 行目）が見る。停止を外しても、`closed` は `active` に戻さない。止める理由が 2 つ以上になる操作を追加する時は、理由ごとに行を持ち、この列は残っている理由から求める |
| `detect_only_until` | `timestamptz` | 可 | 見つけるだけの期間の終わり（P3。初めは 14 日） |
| `isolation_destinations` | `jsonb` | — | 隔離時に残す宛先。5 つまで（[ADR-0008](../../decisions/0008-response-automation-and-blast-limits.md)） |
| `ai_summary_enabled` | `boolean` | — | 既定は `false`。`legal.ai_summary_enabled` と両方が必要 |

- 全テナントを回す処理は、`forEachTenant` が使う関数 `tenant_directory()`（ID と状態だけを返す）からテナントを 1 つずつ取る（[ADR-0057](../../decisions/0057-tenant-context-in-typescript-and-rls.md)）。

### 2.2 `tenant_contracts`

契約の台数。量の上限、登録の 110%、隔離の上限の N、再送の分け方の 4 つが使う。

主キーは `(tenant_id, effective_from)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `effective_from` | `uuid` | — | 主キー |
| `contracted_devices` | `integer` | — | 契約の台数。署名の境界のコピーは、2 人の承認で別に入れる |

### 2.3 `tenant_idp_connections`

テナントの IdP と SCIM の接続。

主キーは `(tenant_id, connection_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `connection_id` | `uuid` | — | 主キー |
| `protocol` | `text` | — | `saml`・`oidc` |
| `issuer`・`metadata` | `text`・`jsonb` | — | シークレットを含まない設定 |
| `secret_ref` | `text` | 可 | シークレットの保管場所の参照。値は置かない |
| `scim_token_hash` | `bytea` | 可 | SCIM の符号のハッシュ |
| `last_scim_at` | `timestamptz` | 可 | 24 時間届かなければ通知する |

### 2.4 `admins`

管理画面に入る人。SCIM で取り込んだ社員の 1 人である。

主キーは `(tenant_id, admin_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `admin_id` | `uuid` | — | 主キー |
| `user_ref` | `uuid` | — | → `users` |
| `state` | `text` | — | `active`・`disabled`。無効化は保留しない |

### 2.5 `admin_roles`

役割の割り当て。できることの正本は DT-ID-001。

主キーは `(tenant_id, admin_id, role)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `admin_id` | `uuid` | — | 主キー |
| `role` | `text` | — | `tenant_owner`・`responder`・`investigator`・`device_admin`・`protection_admin`・`identity_resolver`・`auditor` |
| `source` | `text` | — | `manual`・`idp_group`。`idp_group` だけでは承認できない（[ADR-0054](../../decisions/0054-fixed-roles-and-signer-bound-passkeys.md)） |
| `granted_by`・`granted_at` | `uuid`・`timestamptz` | — | 付けた人と時刻 |

### 2.6 `approver_credentials`

承認の鍵（パスキー）。公開鍵だけを持つ。**署名の判断に使うのは、境界の `signer_approver_credentials`** で、ここは画面のための行である。

主キーは `(tenant_id, credential_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `bytea` | — | 主キー |
| `admin_id` | `uuid` | — | → `admins` |
| `public_key` | `bytea` | — | 公開鍵 |
| `approved_by` | `uuid` | 可 | 別の `tenant_owner`。契約時の最初の 2 人は NULL |
| `usable_from` | `timestamptz` | — | 登録から 24 時間後 |
| `revoked_at` | `timestamptz` | 可 | すぐに効く |

### 2.7 `break_glass_admins`

IdP の障害時の入口。調査、隔離、解除はできる。役割と鍵は変えられない。

主キーは `(tenant_id, credential_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `bytea` | — | 主キー |
| `admin_id` | `uuid` | — | → `admins` |
| `public_key` | `bytea` | — | 公開鍵 |
| `last_used_at`・`revoked_at` | `timestamptz` | 可 | 使えば全管理者に通知する |

### 2.8 `users`

社員。**氏名とメールアドレスがあるのは、この表だけ**である。記録、検知、書き出しは `user_ref` だけを持つ。

主キーは `(tenant_id, user_ref)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `user_ref` | `uuid` | — | 社員の仮の ID |
| `idp_subject` | `text` | — | IdP の不変の ID。メールアドレスでは結ばない |
| `display_name`・`email` | `text` | 可 | 列の暗号。読めるのは `identity_resolver` の経路だけ |
| `state` | `text` | — | `active`・`disabled`・`deleted` |

### 2.9 `groups`

IdP の利用者の組。役割の割り当てのコピーにだけ使う。端末グループ（`device_groups`）とは別である。

主キーは `(tenant_id, group_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `group_id` | `uuid` | — | 主キー |
| `idp_group_ref`・`display_name` | `text` | — | IdP の ID と名前 |

### 2.10 `group_members`

端末グループに入っている人。

主キーは `(tenant_id, group_id, user_ref)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `group_id` | `uuid` | — | 主キー |
| `user_ref` | `uuid` | — | → `users` |

### 2.11 `support_grants`

**テナントが**、運用者に閲覧を許した記録。運用者側の権限は `operator_access_grants` で、別の表である（[ADR-0060](../../decisions/0060-operators-have-no-device-command-path.md)）。

主キーは `(tenant_id, support_grant_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `support_grant_id` | `uuid` | — | 主キー |
| `case_id` | `text` | — | 案件番号 |
| `scope` | `jsonb` | — | 種類と時間の範囲。検索だけ |
| `granted_by` | `uuid` | — | → `admins` |
| `granted_at`・`expires_at`・`revoked_at` | `timestamptz` | 最後だけ可 | 最長 72 時間 |

### 2.12 `admin_audit_log`

テナントごとのハッシュチェーンの監査。操作、承認、氏名の解決、**誰が何を検索したか**、サポートの閲覧を 1 つの表に置く。コピーは `log-archive`。

主キーは `(tenant_id, seq, occurred_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `seq` | `bigint` | — | テナントごとの連番 |
| `occurred_at` | `timestamptz` | — | パーティションキー |
| `actor_kind`・`actor_ref` | `text` | — | `admin`・`break_glass`・`operator`・`system` と、その ID |
| `action`・`target_kind`・`target_id` | `text` | — | 何を何に |
| `detail` | `jsonb` | — | 前後の値、理由、検索条件。氏名とシークレットを入れない |
| `prev_hash`・`hash` | `bytea` | — | チェーン |
