# Data model: イベントログと SIEM

イベントの保管の形、件数の記録、照合、欠落、保持、消去、取り込みの位置、書き出しのバッチと宛先とカーソル、アラートの規則とアラート。`log-spool` のローカルの保管。振る舞いは [event-logs-alerts-and-siem.md](../event-logs-alerts-and-siem.md)、[infrastructure.md](../infrastructure.md) の DR。方針は [ADR-0011](../../decisions/0011-event-logs-privacy-and-retention.md)・[ADR-0056](../../decisions/0056-event-envelope-spool-and-count-reconciliation.md)・[ADR-0057](../../decisions/0057-siem-export-delivery.md)・[ADR-0058](../../decisions/0058-alert-grouping-and-notification.md)・[ADR-0065](../../decisions/0065-inspection-skipped-reasons-and-monitoring.md)・[ADR-0075](../../decisions/0075-osaka-dr-for-control-plane.md)。

- イベントの本体は Aurora に置かない。ログの保管（S3 の列の形と索引。Datadog の題材の設計）に置き、`log-query` が問い合わせにいつも `tenant_id` を付ける。
- Aurora の表は `log-processor`、照合の Worker、保持の Worker、`siem-export`、`alert-engine`、`admin-api` が書く。
- マスキングの規則はポリシーのバージョンの `settings.redaction`（旧 `redaction_rules`。N8）。
- サポートの権限は [tenants-and-admins.md](tenants-and-admins.md) の `support_grants`・`support_access_log`（旧 `support_access_grants`。N3）。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--o{ retention_settings : "per event_type"
    tenants ||--o{ log_deletions : "deleted ranges"
    tenants ||--o{ log_gaps : "dropped ranges"
    tenants ||--o{ log_reconciliation : "hourly"
    tenants ||--o{ export_batches : "per minute"
    tenants ||--o{ siem_destinations : "exports to"
    siem_destinations ||--|| siem_cursors : "position"
    export_batches ||--o{ siem_cursors : "points at"
    tenants ||--o{ alert_rules : "defines"
    alert_rules ||--o{ alerts : "groups into"
    pops ||--o{ log_ingest_positions : "written up to"

    retention_settings {
        uuid tenant_id PK
        text event_type PK
        int searchable_days
    }
    log_deletions {
        uuid tenant_id PK
        text event_type PK
        date day PK
    }
    log_gaps {
        uuid tenant_id PK
        uuid gap_id PK
        bigint dropped_count
    }
    log_reconciliation {
        uuid tenant_id PK
        text pop_id PK
        text event_type PK
        timestamptz window_start PK
    }
    export_batches {
        uuid tenant_id PK
        text event_type PK
        timestamptz minute PK
        int seq PK
    }
    siem_destinations {
        uuid tenant_id PK
        uuid destination_id PK
        text kind
        text state
    }
    siem_cursors {
        uuid tenant_id PK
        uuid destination_id PK
        bigint batch_seq
    }
    alert_rules {
        uuid tenant_id PK
        uuid alert_rule_id PK
    }
    alerts {
        uuid tenant_id PK
        uuid alert_id PK
        text state
    }
    log_ingest_positions {
        text pop_id PK
        timestamptz window_start PK
    }
    pops {
        text pop_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. ログの保管

### 2.1 イベント（列指向形式）

エンベロープ（ADR-0056）と種類ごとの項目（ADR-0011）。区分 E。S1 1 日 10 億件（約 1 TB、圧縮で約 150 GB）、1 年 約 55 TB（圧縮後。[capacity.md](../capacity.md) の 6 節）。テナントと日（日本時間）で索引と S3 の接頭辞を分ける。

| 列 | 型（列指向形式） | 説明 |
| --- | --- | --- |
| `event_id` | UUID | PoP で作る UUIDv7。重複を除く鍵 |
| `tenant_id` | UUID | |
| `event_type` | 文字列 | `page`・`app_activity`・`policy_alert`・`dlp_incident`・`malware_alert`・`audit`・`log_gap`・`client_skip` |
| `schema_version` | 整数 | 形のメジャー N と N−1 を受ける（[ADR-0078](../../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)） |
| `pop_id`・`machine_id` | 文字列 | 旧名 `node_id`（N4） |
| `spool_seq` | 整数 | `(machine_id, tenant_id)` ごとの連番 |
| `occurred_at` | 時刻 | PoP の時計 |
| `bundle_id` | バイト列 | 判定に使ったポリシーバンドル |
| `id_seq` | 整数 | ID の層 |
| `redaction_rules_version` | 整数 | マスキングの節を適用した `active` のバージョンの `version_no`（N8） |
| `user_ref`・`device_id` | UUID | 分からなければ空 |
| トランザクションの項目 | | 送信先のドメインと URL のパス、方法と状態、大きさ、分類、アプリ、判定、当たった規則、段階、`transaction_id`、`http_malformed` の下位の種類、`aborted`、`coach` の理由と許可の期限、送信元 IP の組、`inspection_skipped`・`skip_reason`・`failure_profile`・`skip_phase`（検査せずに通したトランザクションだけ。通す前の 1 件目が `start`、終わりの 2 件目が `end`。`transaction_id` で結ぶ。[ADR-0065](../../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）、`tenant_evidence_conflict`、上限で拒否した理由コード、`shadow`（サンプル） |
| アプリの操作の項目 | | `app_id`、`activity`、`instance`（`corporate`・`other`・`unknown`）、`instance_id`、`tenant_restriction`、ファイル名、大きさ、ハッシュ |
| `dlp_incident` の項目 | | 規則、プロファイル、一致の種類ごとの数、ファイル名、大きさ、SHA-256、インスタンスの種類、動作、`inspection_skipped` の理由 |
| `malware_alert` の項目 | | SHA-256、実際の形式、判定、エンジン、`degraded`、`inspection_skipped` の理由 |
| 既定で記録しない項目 | | URL のクエリ文字列（マスクした形）、送信元の IP（`truncate_ip`）、共有の相手。テナントが `settings.redaction` で有効にしたときだけ |

- 復号しなかった通信は、SNI の名前と大きさだけ。
- 保持：ADR-0011 の表（[../data-model.md](../data-model.md) の 3.7 節）。消去は DT-LOG-002 で、テナントと日の区切りと S3 の接頭辞の単位。

### 2.2 運用のデータの組

| データセット | 中身 | 保持 |
| --- | --- | --- |
| `spool_manifest` | 1 分ごとの `(machine_id, tenant_id, event_type, minute)` の `written`・`dropped`・`seq_from`・`seq_to`。イベントと同じフローで送り、捨てる対象にしない。サーバーごとに、その分を出し終えた印の行（`tenant_id`・`event_type` は空）も、書き込み数が 0 でも 1 行送る | 13 か月 |
| `shadow_diff_minutely` | シャドー評価の集計（[policy-and-bundles.md](policy-and-bundles.md) の 4 節） | シャドー評価の終わりから 30 日 |
| `failure_audit_mismatches` | 障害時の表との違い：時刻、PoP、部品、トラフィックの種類、型、上書き、実際の結果、数え直しの結果（ID と理由コードだけ。[observability.md](../observability.md)） | 13 か月 |
| `breaker_events` | サーキットブレーカーの遷移：`pop_id`、`machine_id`、`component`、`from_state`、`to_state`、`at`、`skipped_count`（テナントの ID を持たない） | 13 か月 |

## 3. Aurora の表

### 3.1 `retention_settings`

テナントの保持設定（DT-LOG-002 の行 2・3）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`event_type` | | NOT NULL | 主キー |
| `searchable_days` | `integer` | NOT NULL | `CHECK (searchable_days >= 7)`。上限は `legal.retention_max_days`（アプリで確認する） |
| `archive_days` | `integer` | NOT NULL | 同上 |
| `changed_by`・`changed_at` | | NOT NULL | |

### 3.2 `log_deletions`

消した範囲。区分 A。月ごとの分割、13 か月。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`event_type`・`day` | | NOT NULL | 主キー |
| `deleted_at` | `timestamptz` | NOT NULL | 期間を過ぎてから 24 時間以内 |
| `rule` | `integer` | NOT NULL | DT-LOG-002 の行（2〜4） |

### 3.3 `log_gaps`

`log-spool` があふれて捨てた範囲と、サーバーをディスクごと失って送れなかった範囲（ADR-0056 の `log_gap`）。テナントに表示する。区分 C。月ごとの分割、13 か月。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`gap_id` | `uuid` | NOT NULL | 主キー |
| `pop_id`・`machine_id` | `text` | NOT NULL | |
| `event_type` | `text` | NOT NULL | |
| `range_from`・`range_to` | `timestamptz` | NOT NULL | 領域の文書の `from`・`to` |
| `dropped_count` | `bigint` | NULL | サーバーを失った時は、数も分からないので NULL |
| `reason` | `text` | NOT NULL | `spool_full`、`machine_lost` など |

### 3.4 `log_reconciliation`

毎時の照合（NFR-010）。区分 M（`tenant_id` を持つ）。S1 2 PoP × 30 × 8 種類 × 24 ≒ 1 日 1.2 万行。月ごとの分割、13 か月。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`pop_id`・`event_type`・`window_start` | | NOT NULL | 主キー |
| `written`・`dropped`・`stored` | `bigint` | NOT NULL | |
| `duplicates_removed` | `bigint` | NOT NULL | |
| `missing` | `bigint` | NOT NULL | `written - dropped - stored`（目標は 0.01% 以下、0.1% を超えたらチケット。[runbooks/README.md](../../runbooks/README.md) の 1 節） |

### 3.5 `log_ingest_positions`

S3 に書き終えた最後の位置。取り込みの進捗を見る。大阪で再開するときの再送の範囲は、この位置でなく、件数の記録と S3 にある数の比較で決める（[ADR-0075](../../decisions/0075-osaka-dr-for-control-plane.md)）。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `pop_id`・`window_start` | | NOT NULL | 主キー |
| `machine_positions` | `jsonb` | NOT NULL | `(machine_id, tenant_id)` ごとの最後の `spool_seq` |
| `updated_at` | `timestamptz` | NOT NULL | |

### 3.6 `export_batches`

書き出し用のバッチのカタログ。バッチの本体は S3（16 MiB まで）。区分 C。S1 30 × 8 × 1,440 ≒ 1 日 35 万行、日ごとの分割、7 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`event_type`・`minute`・`seq` | | NOT NULL | 主キー |
| `batch_seq` | `bigint` | NOT NULL | テナントごとのバッチの通し番号（カーソルが指す） |
| `object_key` | `text` | NOT NULL | |
| `event_count` | `integer` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 作成から 7 日 |

### 3.7 `siem_destinations`

書き出しの宛先。作成・変更・鍵のローテーションは管理者の再認証を要し、全管理者に通知する。区分 C（シークレットは `secret_ref`）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`destination_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `https`・`syslog`・`s3` |
| `endpoint` | `text` | NOT NULL | プライベートの範囲・リンクローカルは拒否する |
| `declared_location` | `text` | NOT NULL | 管理者の申告。`s3` は地域。日本国外は `legal.export_outside_japan` が許すまで作れない |
| `event_types` | `text[]` | NOT NULL | |
| `resolve_user` | `boolean` | NOT NULL | 既定 false（`user_ref` だけ） |
| `format_version` | `integer` | NOT NULL | 古い形は 6 か月前に通知して終える |
| `state` | `text` | NOT NULL | `active`・`paused`・`disabled`（最初の失敗から 7 日） |
| `secret_ref` | `text` | NULL | HMAC の鍵、外部の ID（台帳の行 11） |

### 3.8 `siem_cursors`

宛先ごとのカーソル。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`destination_id` | `uuid` | NOT NULL | 主キー |
| `batch_seq` | `bigint` | NOT NULL | |
| `line` | `integer` | NOT NULL | バッチの中の行 |
| `last_success_at` | `timestamptz` | NULL | |
| `first_failure_at` | `timestamptz` | NULL | |

### 3.9 `alert_rules`

アラートの規則（種類ごとの既定とテナントの条件）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`alert_rule_id` | `uuid` | NOT NULL | 主キー |
| `event_type` | `text` | NOT NULL | |
| `conditions` | `jsonb` | NOT NULL | 規則の名前、アプリ、グループ |
| `severity` | `text` | NOT NULL | |
| `notify_channels` | `jsonb` | NOT NULL | メールの宛先（`admin_id` の一覧。アドレスは `users` から引く）と Webhook（`secret_ref`） |

### 3.10 `alerts`

アラート（グループ化の鍵 `(tenant_id, alert_rule_id, user_ref, app_id)`、15 分のウィンドウ）。区分 C。月ごとの分割、1 年。量は**未検証**（[../data-model.md](../data-model.md) の 9 節）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`alert_id` | `uuid` | NOT NULL | 主キー |
| `alert_rule_id` | `uuid` | NOT NULL | |
| `user_ref` | `uuid` | NULL | |
| `app_id` | `text` | NULL | |
| `state` | `text` | NOT NULL | `open`・`acknowledged`・`resolved`・`dismissed` |
| `count` | `integer` | NOT NULL | |
| `first_at`・`last_at` | `timestamptz` | NOT NULL | `first_at` から 15 分後のイベントは新しいアラート |
| `notified_at` | `timestamptz` | NULL | 作ったときに 1 回だけ。1 テナント 1 時間 100 件まで |
| `decided_by` | `uuid` | NULL | |
| `reason` | `text` | NULL | |

- 索引：`(tenant_id, alert_rule_id, user_ref, app_id, first_at DESC)`（束ねの参照）。

## 4. PoP の中

| もの | 置き場所 | 中身 | 消え方 |
| --- | --- | --- | --- |
| マスクする前の値 | `log-spool` のメモリだけ | クエリ文字列、送信元の IP など | マスクした後に捨てる |
| ローカルの保管 | サーバーのディスク（暗号化） | マスクした後のイベントを圧縮。その PoP が全体の最大を 24 時間受けた量（1 台 約 15 GB） | 送った後も、書いてから 24 時間は消さない（ADR-0075）。あふれたら `page` → `app_activity` → それ以外の順に古いものから捨て、`log_gap` を書く。`inspection_skipped` のイベントと `client_skip` は、種類によらず最後の段（ADR-0056） |
| 件数の記録 | 同上 | `spool_manifest` の行 | あふれても捨てない。大阪で再開したら、直近 24 時間の分を先に送る |
| 送った位置 | 同上 | `(tenant_id)` ごとの送り終えた `spool_seq` | 置き換え |
