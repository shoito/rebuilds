# Data model: 端末と健康

端末の登録と証明書、端末グループ、OS の利用者との結び付け、ハートビートから見た現在の状態、保護の低下の記録。振る舞いは [identity-and-device-enrollment.md](../identity-and-device-enrollment.md) の 5 節、[observability.md](../observability.md) の 5 節、[sensor-core-and-resilience.md](../sensor-core-and-resilience.md)。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    device_groups ||--o{ devices : "groups"
    device_issuing_cas ||--o{ device_certificates : "issues"
    devices ||--o{ device_certificates : "renews"
    enrollment_tokens ||--o{ devices : "enrolls"
    mdm_connections ||--o{ devices : "confirms"
    devices ||--o{ os_account_links : "logon"
    devices ||--|| device_health : "now"
    devices ||--o{ sensor_recovery_events : "reports"
    devices ||--o{ enforcement_skips : "reports"
    devices ||--o{ device_refused_artifacts : "refuses"
    devices ||--o{ source_gaps : "reports"
    silence_events }o--o{ devices : "covers"

    device_groups {
        uuid tenant_id PK
        uuid device_group_id PK
        text name
        boolean auto_isolation_enabled
        text failure_mode
    }
    devices {
        uuid tenant_id PK
        uuid device_id PK
        text state
        uuid device_group_id
        bytea hardware_ref
    }
    device_issuing_cas {
        uuid tenant_id PK
        uuid ca_id PK
        bytea cert_sha256
        text cert_pem
        timestamptz not_after
        timestamptz retired_at
    }
    device_certificates {
        uuid tenant_id PK
        text serial PK
        uuid device_id
        uuid ca_id
        timestamptz not_before
        timestamptz not_after
    }
    enrollment_tokens {
        uuid tenant_id PK
        uuid token_id PK
        bytea token_hash
        integer max_devices
        integer used
    }
    mdm_connections {
        uuid tenant_id PK
        uuid mdm_id PK
        text kind
        text secret_ref
    }
    os_account_links {
        uuid tenant_id PK
        uuid device_id PK
        text os_account_ref PK
        uuid user_ref
        text local_ref
    }
    device_health {
        uuid tenant_id PK
        uuid device_id PK
        text presence_state
        timestamptz last_heartbeat_at
        text sensor_mode
        text protection_level
    }
    sensor_recovery_events {
        uuid tenant_id PK
        uuid device_id PK
        timestamptz occurred_at PK
        text kind PK
        text artifact_id
        text cause
    }
    enforcement_skips {
        uuid tenant_id PK
        uuid device_id PK
        timestamptz started_at PK
        text reason PK
        text operation
        bigint count
    }
    device_refused_artifacts {
        uuid tenant_id PK
        uuid device_id PK
        text artifact_id PK
        timestamptz refused_at
    }
    source_gaps {
        uuid tenant_id PK
        uuid device_id PK
        text source PK
        timestamptz started_at PK
        text reason
    }
    silence_events {
        uuid silence_id PK
        timestamptz started_at PK
        text scope_kind
        text scope_id
        smallint rule_row
        integer device_count
    }
```

## 2. 表

### 2.1 `device_groups`

端末グループ。自動隔離、障害時の `strict`、除外の範囲をこの単位で決める。

主キーは `(tenant_id, device_group_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_group_id` | `uuid` | — | 主キー |
| `name` | `text` | — | 名前 |
| `auto_isolation_enabled` | `boolean` | — | 既定は `false`（P4）。有効にするには 2 人の承認。効くのは境界のコピーに入ってから |
| `failure_mode` | `text` | — | `default`・`strict`（DT-FAIL-001） |

### 2.2 `devices`

端末の台帳。**登録と身元**だけを持つ。ハートビートで変わる値は `device_health` に置く。

主キーは `(tenant_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 登録のたびに新しい |
| `state` | `text` | — | `unconfirmed`・`active`・`long_absent`・`expired`・`revoked`・`replaced`・`retired`（[identity-and-device-enrollment.md](../identity-and-device-enrollment.md) の 5.2 節） |
| `device_name` | `text` | — | 端末から来た文字。信用しない |
| `device_group_id` | `uuid` | — | → `device_groups`。1 台は 1 つの端末グループに入る。保護の設定が違う端末グループへ移すには、2 人の承認（DT-ID-001） |
| `os`・`model_family` | `text` | — | `windows`・`macos` と、機種の系列。リングの層に使う |
| `hardware_ref` | `bytea` | 可 | TPM の固有の鍵のハッシュ（テナントごとの塩付き） |
| `hardware_verified` | `boolean` | — | `false` は `hardware_unverified` の印 |
| `auth_public_key`・`seal_public_key` | `bytea` | — | つなぐ時の署名用と、復号用。**行に 1 つずつ**なので、有効な鍵は 2 つにならない |
| `replaced_by` | `uuid` | 可 | 入れ直した後の `device_id` |
| `is_critical` | `boolean` | — | 重要な端末の印。外すには 2 人の承認 |
| `enrolled_at`・`retired_at` | `timestamptz` | 後だけ可 | 登録と退役 |

- `long_absent` は、`silence-monitor` が `device_health.presence_state` と同じトランザクションで書く。

### 2.3 `device_issuing_cas`

端末証明書を出す中間 CA。受け口は、検証に使えた CA からテナントを決める（DT-TEN-001）。

主キーは `(tenant_id, ca_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ca_id` | `uuid` | — | 主キー |
| `cert_sha256`・`cert_pem` | `bytea`・`text` | — | CA の証明書 |
| `kms_key_ref` | `text` | — | `identity` のアカウントの KMS の鍵。鍵そのものは置かない |
| `not_after`・`retired_at` | `timestamptz` | 後だけ可 | 期限（3 年ごとに入れ替え） |

### 2.4 `device_certificates`

端末証明書（90 日）。受け口は、期限の前の失効の行を 60 秒以内に読む。

主キーは `(tenant_id, serial)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `serial` | `text` | — | 主キー |
| `device_id`・`ca_id` | `uuid` | — | → `devices`、`device_issuing_cas` |
| `not_before`・`not_after` | `timestamptz` | — | 90 日 |
| `revoked_at`・`revoke_reason` | `timestamptz`・`text` | 可 | 失効 |

### 2.5 `enrollment_tokens`

登録のトークン。値は作った時に 1 回だけ表示する。

主キーは `(tenant_id, token_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `token_id` | `uuid` | — | 主キー |
| `token_hash` | `bytea` | — | 値のハッシュ |
| `company_owned`・`country` | `boolean`・`text` | — | 作る人の申告（`legal.byod_allowed`・`legal.sensor_allowed_countries`） |
| `max_devices`・`used` | `integer` | — | 台数の上限と、使った数。登録と同じトランザクションで増やす |
| `expires_at`・`revoked_at` | `timestamptz` | 後だけ可 | 期限 |
| `created_by` | `uuid` | — | → `admins` |

### 2.6 `mdm_connections`

MDM とのつなぎ。端末の一覧との照合しに使う（DT-ID-002 の 8 行目）。

主キーは `(tenant_id, mdm_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `mdm_id` | `uuid` | — | 主キー |
| `kind`・`secret_ref` | `text` | — | 種類と、資格情報の参照 |
| `last_synced_at` | `timestamptz` | 可 | 最後に照らした時刻 |

### 2.7 `os_account_links`

OS のログオンの ID と `user_ref` の結び付け。どの ID を取れるかは**未検証**。

主キーは `(tenant_id, device_id, os_account_ref)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `os_account_ref` | `text` | — | OS が持つ不変の ID |
| `user_ref` | `uuid` | 可 | → `users`。端末だけのアカウントは NULL |
| `local_ref` | `text` | 可 | `local:<番号>`。`CHECK`：`user_ref` と、どちらか 1 つだけ |

### 2.8 `device_health`

ハートビートから見た**現在の状態**。履歴は持たない（[../data-model.md](../data-model.md) の 9 節の G4）。`silence-monitor` が上書きする。

主キーは `(tenant_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `presence_state` | `text` | — | `online`・`offline_announced`・`silent`・`long_absent` |
| `last_heartbeat_at` | `timestamptz` | 可 | 受け口の時刻。端末の時計は使わない |
| `sensor_mode` | `text` | — | `last_known_good`（普段）・`trial`・`safe_mode`。端末の復旧記録の `mode` と同じ値 |
| `protection_level` | `text` | — | `full`・`degraded`（許可や接続の不足）・`passive`（規則を読まず、OS を待たせない） |
| `resource_level` | `text` | — | `normal`・`reduced`・`minimal`（DT-FAIL-003） |
| `sensor_version`・`config_version`・`trust_list_version` | `text`・`bigint`・`bigint` | — | 現在の番号 |
| `bundle_ids` | `jsonb` | — | 種類（`hash`・`behavior`・`exclusion`）ごとの `bundle_id` |
| `lkg_set_id`・`trial_set_id`・`trial_attempts` | `text`・`text`・`smallint` | 後の 2 つは可 | 組の ID と試行の回数。前の組で動きながら再照会を待つ間も、値が残る |
| `os_build`・`last_restart_reason` | `text` | — | OS のビルドと、最後の再起動理由 |
| `isolation_reported` | `text` | — | 端末が申告した隔離の状態。`device_isolation` との食い違いを見る |
| `sensor_protected`・`audit_policy_gap` | `boolean` | 可 | Windows だけ：守られたサービスで動くか、監査の設定が足りないか |
| `missing_permissions`・`source_coverage` | `text[]`・`jsonb` | 可 | 足りない許可と、取れているイベントの種類（主に macOS） |

### 2.9 `silence_events`

無応答の広がり（DT-OBS-001 の 1〜7 行目）。1 台の普段の電源切り（8 行目）は書かない。

主キーは `(silence_id, started_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `silence_id` | `uuid` | — | 主キー |
| `scope_kind`・`scope_id` | `text` | — | `all`・`tenant`・`sensor_version`・`bundle`・`device` と、その ID |
| `tenant_id` | `uuid` | 可 | テナントに表示する行だけ |
| `rule_row`・`device_count` | `smallint`・`integer` | — | 当たった行と台数 |
| `started_at`・`ended_at`・`notified_at` | `timestamptz` | 後の 2 つは可 | 時刻 |

### 2.10 `sensor_recovery_events`

自力の復旧履歴。更新の事故の証拠になる。

主キーは `(tenant_id, device_id, occurred_at, kind)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `kind` | `text` | — | `trial_failed`・`trial_unanswered`・`reverted`・`safe_mode_entered`・`safe_mode_left` |
| `artifact_id`・`cause` | `text` | 可 | 試したものと、理由の種類 |
| `occurred_at` | `timestamptz` | — | 起きた時刻 |

### 2.11 `enforcement_skips`

止めるはずが通した区間（DT-FAIL-001 の理由コード）。

主キーは `(tenant_id, device_id, started_at, reason)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `reason`・`operation` | `text` | — | 理由コードと、操作の種類 |
| `count` | `bigint` | — | 数 |
| `started_at`・`ended_at` | `timestamptz` | 後だけ可 | F01 は 1 件ずつ、ほかは区間 |

### 2.12 `device_refused_artifacts`

端末が二度と読まないもの（端末の `refused` のコピー）。

主キーは `(tenant_id, device_id, artifact_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `artifact_id` | `text` | — | センサー本体かバンドルの ID |
| `refused_at` | `timestamptz` | — | 時刻 |

### 2.13 `source_gaps`

OS からイベントを受け取れなかった区間。

主キーは `(tenant_id, device_id, source, started_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `source`・`reason` | `text` | — | OS の仕組みの種類と、理由 |
| `started_at`・`ended_at` | `timestamptz` | 後だけ可 | 区間 |
