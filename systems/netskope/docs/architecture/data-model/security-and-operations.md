# Data model: 安全と運用

運用者の JIT、漏えいのイベント、キャパシティと費用のレビュー、監視用テナント、outbox。`watch` のアカウントの記録。振る舞いは [security.md](../security.md)、[observability.md](../observability.md)、[capacity.md](../capacity.md)、[tenant-isolation.md](../tenant-isolation.md) の監視用テナント。方針は [ADR-0068](../../decisions/0068-pop-hardware-protection-and-operator-access.md)・[ADR-0072](../../decisions/0072-canaries-in-watch-account-and-heartbeats.md)・[ADR-0073](../../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)。

- どの表も Aurora の運用の表。鍵の台帳 `key_inventory` は [tls-and-keys.md](tls-and-keys.md) の 2.5 節。運用のデータセット（`failure_audit_mismatches`、`breaker_events`）はログの保管にある（[event-logs-and-siem.md](event-logs-and-siem.md) の 2.2 節）。

## 1. ER 図

```mermaid
erDiagram
    operator_jit_grants }o--o| security_incidents : "case"
    security_incidents }o--o{ tenants : "affects"
    canary_tenants ||--|| tenants : "is synthetic"
    pops ||--o{ capacity_reviews : "monthly"
    outbox }o--|| tenants : "events for"

    operator_jit_grants {
        uuid grant_id PK
        text operator_ref
        text scope
        timestamptz expires_at
    }
    security_incidents {
        uuid incident_id PK
        text kind
        timestamptz first_notice_at
    }
    canary_tenants {
        uuid tenant_id PK
        text role
    }
    capacity_reviews {
        date month PK
        text pop_id PK
        text resource PK
    }
    cost_reviews {
        date month PK
        text component PK
    }
    outbox {
        bigint outbox_id PK
        uuid tenant_id
        text event_name
    }
    pops {
        text pop_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `operator_jit_grants`

運用者の期限付きの権限（ADR-0068、[ADR-0059](../../decisions/0059-support-access-to-tenant-logs.md)、[ADR-0067](../../decisions/0067-legal-request-and-preservation.md)）。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `grant_id` | `uuid` | NOT NULL | 主キー |
| `operator_ref` | `text` | NOT NULL | |
| `case_id` | `text` | NOT NULL | |
| `scope` | `text` | NOT NULL | `pop_read`（2 時間）・`pop_shell`（1 時間）・`bmc`（1 時間）・`hsm`（作業の時間帯）・`prod_read`・`log_support`（4 時間）・`legal_export`（4 時間） |
| `approvers` | `text[]` | NOT NULL | 申し出た者と別。`pop_shell`・`bmc`・`hsm`・`legal_export` は 2 人 |
| `starts_at`・`expires_at` | `timestamptz` | NOT NULL | `CHECK` で範囲ごとの最長 |

### 2.2 `security_incidents`

漏えい・侵害のイベント（[security.md](../security.md) の 11 節）。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `incident_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | |
| `detected_at`・`confirmed_at` | `timestamptz` | | |
| `tenant_ids` | `uuid[]` | NOT NULL | |
| `affected_user_ref_count` | `integer` | NULL | |
| `data_classes` | `text[]` | NOT NULL | [../data-model.md](../data-model.md) の 3.5 節の区分 |
| `first_notice_at` | `timestamptz` | NULL | 確認してから 24 時間以内 |
| `final_report_at` | `timestamptz` | NULL | |

### 2.3 `capacity_reviews`

毎月の換算の使用率（[capacity.md](../capacity.md) の 7 節）。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month`・`pop_id`・`resource` | | NOT NULL | 主キー。`resource` は `gbps`・`tx`・`new_tls`・`flows` |
| `peak_utilization` | `numeric(5,4)` | NOT NULL | |
| `normalized_utilization` | `numeric(5,4)` | NOT NULL | 60% を超える見込みでサーバーを追加する |
| `action` | `text` | NULL | |
| `reviewed_by` | `text` | NOT NULL | |

### 2.4 `cost_reviews`

毎月の費用（[capacity.md](../capacity.md) の 8 節）。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month`・`component` | | NOT NULL | 主キー |
| `estimate_usd`・`actual_usd` | `numeric(12,2)` | | |
| `per_user_usd` | `numeric(12,2)` | NULL | K10 の 3 USD と比べる |

### 2.5 `canary_tenants`

監視の合成のテナント（A と B）。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー。→ `tenants` |
| `role` | `text` | NOT NULL | `a`・`b`。一意 |
| `probe_urls` | `text[]` | NOT NULL | 本システムが持つ試しの送信先 |

- 共通バンドルの `t_canary` は、この表のテナントに先に適用する（[ADR-0078](../../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)）。

### 2.6 `outbox`

状態の変化と同じトランザクションで書くイベント（[../data-model.md](../data-model.md) の 3.8 節）。区分 M（本文は ID・状態・数・理由コードだけ）。S1 1 日 数十万行（SCIM の変更が多い）、送れた行は 7 日で消す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `outbox_id` | `bigint` | NOT NULL | 主キー（`GENERATED ALWAYS AS IDENTITY`。ID の差分の `outbox_from`・`outbox_to` が指す） |
| `tenant_id` | `uuid` | NULL | |
| `event_name` | `text` | NOT NULL | `<領域>.<過去形>` |
| `payload` | `jsonb` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL | |
| `relayed_at` | `timestamptz` | NULL | |

- 索引：`(tenant_id, outbox_id) WHERE event_name LIKE 'identity.%'`（`id-delta-builder` の読み）。

## 3. `watch` のアカウント

本体のアカウントから読めない・変えられない（ADR-0072）。保存先は [../data-model.md](../data-model.md) の 9 節の持ち越し。

| 記録 | 中身 | 保持 |
| --- | --- | --- |
| `canary_results` | 時刻、監視用端末、PoP、テストの種類、期待、結果、遅れ、提示された CA の指紋 | 13 か月 |
| `heartbeats` | SLI の名前、ウィンドウ、件数、最後に確認した時刻、送り手のバージョン。5 分届かなければ呼び出し | 13 か月 |
| 監査ログのハッシュチェーンの先頭 | テナントごとの `admin_audit_log`・`support_access_log` の先頭のハッシュ（1 時間ごと） | 5 年 |
