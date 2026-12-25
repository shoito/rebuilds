# Data model: テナントと管理者

テナント、IdP の接続、管理者と役割、break-glass、契約、事務所の IP、監査ログ、サポートの権限とその参照の記録。振る舞いは [admin-console-and-policy-lifecycle.md](../admin-console-and-policy-lifecycle.md)、[tenant-isolation.md](../tenant-isolation.md)、[identity-and-provisioning.md](../identity-and-provisioning.md) の 4.6 節、[event-logs-alerts-and-siem.md](../event-logs-alerts-and-siem.md) の 4.8 節。方針は [ADR-0007](../../decisions/0007-tenant-isolation-in-shared-proxy.md)・[ADR-0012](../../decisions/0012-identity-federation-and-user-binding.md)・[ADR-0039](../../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)・[ADR-0055](../../decisions/0055-explicit-proxy-authentication.md)・[ADR-0059](../../decisions/0059-support-access-to-tenant-logs.md)・[ADR-0061](../../decisions/0061-weighted-fair-limits-per-tenant.md)。

- どの表も Aurora にあり、`admin-api` が書く（`tenant_admins` の登録と IdP の接続は `identity-sync` も書く）。テナントの表は FORCE RLS（[../data-model.md](../data-model.md) の 3.3 節）。
- 管理操作は、どれも同じトランザクションで `admin_audit_log` に 1 行を書く。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--o{ tenant_idp_connections : "federates"
    tenants ||--o{ tenant_admins : "has"
    tenant_admins ||--o{ admin_role_bindings : "granted"
    tenant_admins ||--o{ break_glass_credentials : "holds"
    tenants ||--o{ tenant_contracts : "weight w"
    tenants ||--o{ tenant_office_ranges : "registers"
    tenants ||--o{ admin_audit_log : "chains"
    tenants ||--o{ support_grants : "grants"
    support_grants ||--o{ support_access_log : "used by"
    users ||--o| tenant_admins : "is"

    tenants {
        uuid tenant_id PK
        text slug UK
        text state
        text publish_approval
        text support_access_mode
    }
    tenant_idp_connections {
        uuid tenant_id PK
        uuid connection_id PK
        text protocol
        text issuer
    }
    tenant_admins {
        uuid tenant_id PK
        uuid admin_id PK
        uuid user_ref
        text idp_subject
        text state
    }
    admin_role_bindings {
        uuid tenant_id PK
        uuid binding_id PK
        uuid admin_id
        text role
    }
    break_glass_credentials {
        uuid tenant_id PK
        uuid credential_id PK
        uuid admin_id
    }
    tenant_contracts {
        uuid tenant_id PK
        date effective_from PK
        int contracted_users
    }
    tenant_office_ranges {
        uuid tenant_id PK
        uuid range_id PK
        cidr cidr "EXCLUDE overlap"
    }
    admin_audit_log {
        uuid tenant_id PK
        bigint seq PK
        text action
        bytea hash
    }
    support_grants {
        uuid tenant_id PK
        uuid grant_id PK
        text_array scopes
        timestamptz expires_at
    }
    support_access_log {
        uuid tenant_id PK
        bigint seq PK
        uuid grant_id
    }
    users {
        uuid user_ref PK
    }
```

## 2. 表

### 2.1 `tenants`

テナント。区分 C。S1 30 行。定義元：[ADR-0055](../../decisions/0055-explicit-proxy-authentication.md)、[ADR-0039](../../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)、[ADR-0059](../../decisions/0059-support-access-to-tenant-logs.md)。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー。RLS は `tenant_id = app.tenant_id` |
| `slug` | `text` | NOT NULL | 一意（全体）。`CHECK (slug ~ '^[a-z0-9-]{3,32}$')`。`proxy-<slug>`・`auth-<slug>`・`pac-<slug>` |
| `display_name` | `text` | NOT NULL | |
| `state` | `text` | NOT NULL | `provisioning`・`active`・`suspended`・`closed` |
| `publish_approval` | `text` | NOT NULL | `single`（既定）・`two_person`（ADR-0039） |
| `support_access_mode` | `text` | NOT NULL | `grant`（既定）・`notify`（ADR-0059。P5） |
| `created_at`・`updated_at` | `timestamptz` | NOT NULL | |

- テナントの列挙は `tenant_directory()` だけ（RLS の外で `tenant_id`・`slug`・`state` を返す）。

### 2.2 `tenant_idp_connections`

テナントの IdP（SAML・OIDC）。形は [Auth0 の企業の接続](../../../../auth0/docs/architecture/data-model.md)を引き継ぐ。区分 C。1 テナント 1〜3 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`connection_id` | `uuid` | NOT NULL | 主キー |
| `protocol` | `text` | NOT NULL | `saml`・`oidc` |
| `issuer` | `text` | NOT NULL | |
| `metadata` | `jsonb` | NOT NULL | 署名の証明書・JWKS の URL など（シークレットを含まない。OIDC のクライアントシークレットは `secret_ref`） |
| `secret_ref` | `text` | NULL | |
| `state` | `text` | NOT NULL | `active`・`disabled` |

### 2.3 `tenant_admins`

管理画面に入れる社員。区分 C（氏名とメールアドレスは `users` にある）。1 テナント 数〜数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`admin_id` | `uuid` | NOT NULL | 主キー |
| `user_ref` | `uuid` | NOT NULL | `(tenant_id, user_ref)` → `users`。一意 |
| `idp_subject` | `text` | NOT NULL | IdP の応答の主体。`(tenant_id, idp_subject)` で一意 |
| `state` | `text` | NOT NULL | `active`・`disabled`（SCIM で利用者が無効になれば `disabled`） |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.4 `admin_role_bindings`

管理者の役割（ADR-0039 の 7 つ）。区分 C。境界の `admin_role_replicas` にコピーする（[policy-and-bundles.md](policy-and-bundles.md) の 3.3 節）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`binding_id` | `uuid` | NOT NULL | 主キー |
| `admin_id` | `uuid` | NOT NULL | → `tenant_admins` |
| `role` | `text` | NOT NULL | `tenant_owner`・`policy_editor`・`settings_editor`・`policy_publisher`・`log_viewer`・`identity_resolver`・`auditor` |
| `granted_by` | `uuid` | NOT NULL | `admin_id` |
| `granted_at` | `timestamptz` | NOT NULL | |
| `revoked_at` | `timestamptz` | NULL | |

- 一意：`(tenant_id, admin_id, role) WHERE revoked_at IS NULL`。
- `tenant_owner` の有効な行はテナントに 2〜5（遅延制約トリガー。I14）。変更は `tenant_owner` の再認証を要する。

### 2.5 `break_glass_credentials`

IdP の障害時の管理者の入口（パスキー）。区分 S（公開鍵だけ）。1 テナント 2 行まで（[ADR-0012](../../decisions/0012-identity-federation-and-user-binding.md)）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`credential_id` | `uuid` | NOT NULL | 主キー |
| `admin_id` | `uuid` | NOT NULL | → `tenant_admins`（領域の文書の `admin_ref`） |
| `passkey_public_key` | `bytea` | NOT NULL | |
| `approved_by` | `uuid` | NOT NULL | 別の `tenant_owner` |
| `created_at`・`last_used_at`・`revoked_at` | `timestamptz` | | |

### 2.6 `tenant_contracts`

契約の利用者数（公平な上限の重み `w`。[ADR-0061](../../decisions/0061-weighted-fair-limits-per-tenant.md)）。区分 C。バンドルのテナントのリソースの設定に入る。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`effective_from` と） |
| `effective_from` | `date` | NOT NULL | |
| `contracted_users` | `integer` | NOT NULL | `CHECK (contracted_users >= 100)`（`w` の最小） |

### 2.7 `tenant_office_ranges`

事務所の送信元の IP（明示型プロキシの名前のない入口のテナントの決定、場所の判定）。区分 C。1 テナント 数〜数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`range_id` | `uuid` | NOT NULL | 主キー |
| `cidr` | `cidr` | NOT NULL | `EXCLUDE USING gist (cidr inet_ops WITH &&)`（全テナントで重ならない。I8） |
| `label` | `text` | NULL | |
| `added_by` | `uuid` | NOT NULL | |
| `added_at` | `timestamptz` | NOT NULL | |

### 2.8 `admin_audit_log`

管理操作の監査ログ。テナントごとのハッシュチェーン（[Workday の ADR-0048](../../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) の形）。区分 A。追記だけ。月ごとの分割。Aurora に 13 か月、S3 に 5 年。S1 1 日 数千行（[capacity.md](../capacity.md) の 6 節）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`seq` と） |
| `seq` | `bigint` | NOT NULL | テナントごとの連番（抜けなし） |
| `occurred_at` | `timestamptz` | NOT NULL | パーティションキー |
| `actor_type` | `text` | NOT NULL | `admin`・`break_glass`・`support`・`system` |
| `actor_ref` | `text` | NOT NULL | `admin_id`、運用者の `operator_ref`、部品名 |
| `action` | `text` | NOT NULL | `policy.publish`、`role.grant`、`identity.resolve`、`support.grant` など |
| `target_type`・`target_id` | `text` | NOT NULL | |
| `before`・`after` | `jsonb` | NULL | 前後の値（バージョンはコンテンツハッシュ。P の値とシークレットを入れない） |
| `reason` | `text` | NULL | 氏名への解決は必須 |
| `prev_hash`・`hash` | `bytea` | NOT NULL | `hash = SHA-256(prev_hash ‖ 正規化した行)` |

- チェーンの先頭を 1 時間ごとに `watch` のアカウントにコピーする（ADR-0039）。

### 2.9 `support_grants`

テナントが本システムの運用者に出すサポートの権限。ADR-0039 の 3 つの範囲と ADR-0059 のログの参照を 1 つの表で持つ（[../data-model.md](../data-model.md) の 7 節の N3）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`grant_id` | `uuid` | NOT NULL | 主キー |
| `case_id` | `text` | NOT NULL | 案件番号 |
| `scopes` | `text[]` | NOT NULL | `settings_read`・`event_search`・`rollback` の部分集合（空でない） |
| `event_types` | `text[]` | NULL | `event_search` を含むとき NOT NULL |
| `range_from`・`range_to` | `timestamptz` | NULL | `event_search` を含むとき NOT NULL。`range_from >= granted_at - 30 日` |
| `expires_at` | `timestamptz` | NOT NULL | `CHECK (expires_at <= granted_at + interval '72 hours')` |
| `granted_by` | `uuid` | NOT NULL | `tenant_owner` の `admin_id` |
| `granted_at` | `timestamptz` | NOT NULL | |
| `revoked_at`・`revoked_by` | | NULL | |

- 作成と取り消しは、テナントの全管理者に通知する。`rollback` の権限でのロールバックは、前に署名した内容への戻しに限り、本システムの 2 人の承認（ADR-0034）。

### 2.10 `support_access_log`

サポートの参照記録（ADR-0059）。区分 A。追記だけ。テナントごとのハッシュチェーン。月ごとの分割。保持は `admin_audit_log` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`seq` と） |
| `seq` | `bigint` | NOT NULL | |
| `grant_id` | `uuid` | NULL | 許可のない参照（テナントをまたぐ事故の調査）は NULL で、`approval_ref` を持つ |
| `approval_ref` | `text` | NULL | セキュリティと Ops の責任者の 2 人の承認 |
| `operator_ref` | `text` | NOT NULL | |
| `case_id` | `text` | NOT NULL | |
| `query_fields` | `text[]` | NOT NULL | 問い合わせの項目（値は書かない） |
| `range_from`・`range_to` | `timestamptz` | NOT NULL | |
| `result_count` | `integer` | NOT NULL | 1 回 1,000 件まで |
| `at` | `timestamptz` | NOT NULL | |
| `prev_hash`・`hash` | `bytea` | NOT NULL | 領域の文書の `hash_prev` |
