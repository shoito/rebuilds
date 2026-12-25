# Data model: ポリシーとバンドル

ポリシーのバージョンと遷移、バージョンの内容の節、テナントのバンドル、共通バンドル、PoP の適用の報告、社員への通知。署名の境界の連番・署名の記録・役割のコピー。振る舞いは [policy-model-and-engine.md](../policy-model-and-engine.md)、[admin-console-and-policy-lifecycle.md](../admin-console-and-policy-lifecycle.md)、[delivery.md](../delivery.md)。方針は [ADR-0006](../../decisions/0006-policy-model-and-compilation.md)・[ADR-0033](../../decisions/0033-policy-bundle-layout-and-rule-bitsets.md)・[ADR-0034](../../decisions/0034-bundle-signing-sequence-and-distribution.md)・[ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md)・[ADR-0037](../../decisions/0037-policy-version-lifecycle-and-staged-rollout.md)・[ADR-0038](../../decisions/0038-shadow-evaluation-on-pop.md)・[ADR-0039](../../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)・[ADR-0078](../../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)。

- Aurora の表は `policy-service` が書く（`shared_bundles` は `catalog-service` も）。バージョンの遷移は `transitionPolicyVersion()` だけが書き、遷移ごとに `policy_version_transitions` と `admin_audit_log` に行を追加する。
- バンドルの連番の正本は署名の境界にある（3 節）。Aurora の連番はコピー（[../data-model.md](../data-model.md) の 3.4 節）。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--o{ policy_versions : "version_no"
    policy_versions ||--o{ policy_version_transitions : "transitions"
    policy_versions ||--o{ policy_bundles : "active, staged or shadow"
    policy_versions ||--o{ employee_notice_versions : "notice from"
    policy_bundles ||--o{ pop_bundle_status : "reported"
    shared_bundles ||--o{ pop_bundle_status : "reported"
    pop_machines ||--o{ pop_bundle_status : "reports"
    policy_bundles ||--|| bundle_signing_records : "signed (boundary)"
    shared_bundles ||--|| bundle_signing_records : "signed (boundary)"

    policy_versions {
        uuid tenant_id PK
        int version_no PK
        text state
        int revision
        jsonb content
        bytea content_hash
    }
    policy_version_transitions {
        uuid tenant_id PK
        int version_no PK
        int seq PK
        text to_state
    }
    policy_bundles {
        uuid tenant_id PK
        bigint bundle_seq PK
        bytea bundle_id UK
        int active_version_no
    }
    shared_bundles {
        text bundle_kind PK
        bigint bundle_seq PK
        bytea bundle_id UK
        timestamptz t_canary
        timestamptz t_all
    }
    pop_bundle_status {
        text machine_id PK
        text bundle_kind PK
        uuid tenant_id PK
        bigint bundle_seq
    }
    employee_notice_versions {
        uuid tenant_id PK
        int notice_version PK
    }
    bundle_signing_records {
        text bundle_kind PK
        uuid tenant_id PK
        bigint bundle_seq PK
    }
    pop_machines {
        text machine_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `policy_versions`

テナントのポリシーのバージョン（DT-ADM-001）。policy-model-and-engine と admin-console-and-policy-lifecycle の列を合わせた（N1）。区分 C。1 テナント 1 年 数百行。`content` は S1 の上限のバンドルで数 MiB（TOAST）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`version_no` と） |
| `version_no` | `integer` | NOT NULL | テナントごとに 1 から |
| `state` | `text` | NOT NULL | `draft`・`compiled`・`shadowing`・`staged`・`active`・`superseded`・`discarded` |
| `revision` | `integer` | NOT NULL | 編集ごとに 1 上げる（楽観的排他。`revision_conflict`） |
| `base_version` | `integer` | NULL | 下書きを作った時の `active`。署名前と、`active` と書くときに、現在の `active` と比べる（`base_outdated`） |
| `source_version_no` | `integer` | NULL | ロールバックで作った行の、戻す先 X |
| `content` | `jsonb` | NOT NULL | 2.1.1 の節 |
| `content_hash` | `bytea` | NULL | `compiled` 以降 NOT NULL で変わらない（I5） |
| `staged_group_ids` | `uuid[]` | NULL | `staged` の時に適用する組 |
| `shadow_started_at` | `timestamptz` | NULL | 7 日で自動に終える |
| `created_by` | `uuid` | NOT NULL | `admin_id` |
| `created_at`・`updated_at` | `timestamptz` | NOT NULL | |

- 部分一意索引（I4）：`(tenant_id) WHERE state = 'active'`、`(tenant_id) WHERE state IN ('draft','compiled','shadowing','staged')`、`(tenant_id) WHERE state = 'shadowing'`。
- `content` の更新は `state = 'draft'` の時だけ（トリガー）。

#### 2.1.1 `content` の節

形は Protocol Buffers の `PolicyVersionContent` で、`jsonb` は Zod の型で検証する。

| 節 | 中身 | 編集する役割（ADR-0039） | 正本 |
| --- | --- | --- | --- |
| `rules` | 通常の一覧と不明な利用者の一覧。規則ごとに ID、名前、6 つの軸の条件、動作、検査の指定、`dlp.on_oversize`・`dlp.on_unscannable`・`malware.on_oversize` | `policy_editor` | [policy-model-and-engine.md](../policy-model-and-engine.md) の 4.1 節 |
| `default_rule` | 当たらないときの既定（既定は「許して記録」） | `policy_editor` | ADR-0006 |
| `settings.failure` | 障害時プロファイル `profile`（`balanced`・`availability_first`・`security_first`）と上書きの一覧 `overrides`（`row_id` F01〜F22、`device_group`・`location`（NULL 可）、`outcome`）。`(row_id, device_group, location)` で一意 | `settings_editor` | [availability-and-failure-modes.md](../availability-and-failure-modes.md)、[ADR-0063](../../decisions/0063-failure-table-rows-and-override-precedence.md)（旧 `failure_profiles`・`failure_overrides`） |
| `settings.tls_bypass` | 復号しないテナントの指定（種類 `name`・`destination`・`category`、値、追加した管理者） | `settings_editor` | [tls-interception.md](../tls-interception.md)（旧 `tenant_tls_bypass`） |
| `settings.client_exceptions` | クライアントの例外リスト（名前、IP の範囲） | `settings_editor` | [steering-and-client.md](../steering-and-client.md) の DT-STEER-001 |
| `settings.redaction` | マスキングの規則（項目ごとに `drop`・`hmac`・`truncate_ip`・`keep`） | `settings_editor` | [event-logs-alerts-and-siem.md](../event-logs-alerts-and-siem.md) の DT-LOG-001（旧 `redaction_rules`） |
| `settings.ca_rollout` | テナントの CA の `distributing` の間、復号する組の集合 | `settings_editor` | [tls-interception.md](../tls-interception.md) の DT-TLS-004 |
| `settings.notification` | ブロック画面と注意の画面の言葉、問い合わせ先、`coach` の許可の期限（規則ごと） | `settings_editor` | [inline-proxy.md](../inline-proxy.md) |
| `objects` | 規則が参照するテナントの部品のコピー（`compiled` で入れる）：DLP のプロファイル・辞書・例外、独自の分類、脅威の例外、ハッシュの許可リスト、インスタンス、テナント制限ヘッダー。DLP の索引はバンドルの ID だけ | コピーするのは `policy-service` | [ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md) |

- 段階・シャドーバージョンの `settings` はバンドルに入れない。設定はいつも `active` のものを適用する（ADR-0036）。
- 設定の節で検査を省略する範囲を広げる変更（障害時プロファイルを弱める、`tls_bypass`・`client_exceptions` の追加）を含む公開は、`single` のテナントでも作成者と別の人の承認を要する（ADR-0039）。

### 2.2 `policy_version_transitions`

バージョンの遷移の記録。区分 A。追記だけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`version_no`・`seq` | | NOT NULL | 主キー |
| `from_state`・`to_state` | `text` | | |
| `actor_type`・`actor_ref` | `text` | NOT NULL | `admin`・`support`・`system`（7 日の自動の終わり） |
| `reauth_response_ids` | `text[]` | NULL | 公開の操作の再認証の応答の ID（2 人の承認は 2 つ） |
| `at` | `timestamptz` | NOT NULL | |

### 2.3 `policy_bundles`

署名したテナントのバンドル。本体は S3（`policy/<tenant_id>/<bundle_id 16 進>`）。区分 C。1 テナント 1 年 数百〜数千行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`bundle_seq` と） |
| `bundle_seq` | `bigint` | NOT NULL | 境界が付けた値のコピー |
| `bundle_id` | `bytea` | NOT NULL | バンドルのコンテンツハッシュ。一意 |
| `active_version_no` | `integer` | NOT NULL | |
| `staged_version_no`・`shadow_version_no` | `integer` | NULL | |
| `format_major` | `integer` | NOT NULL | 形のメジャー（ADR-0078） |
| `size_bytes` | `bigint` | NOT NULL | `CHECK (size_bytes <= 64 MiB)`（ADR-0033） |
| `basis` | `text` | NOT NULL | `admin_reauth`・`support_rollback` |
| `signing_key_id` | `text` | NOT NULL | |
| `signed_at` | `timestamptz` | NOT NULL | |

### 2.4 `shared_bundles`

全テナントで共通バンドル。url-categories-and-threat-protection の `category_bundles`・`threat_bundles` と delivery の `shared_bundles` を合わせた（N7）。区分 U。S1 1 年 約 3,000 行（分類の差分 6 時間ごと、脅威の差分は高速経路で多い）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `bundle_kind` | `text` | NOT NULL | 主キー（`bundle_seq` と）。`catalog`・`category_full`・`category_delta`・`threat_full`・`threat_delta`・`trust`・`device_cas`・`egress_deny` |
| `bundle_seq` | `bigint` | NOT NULL | 境界の値のコピー |
| `bundle_id` | `bytea` | NOT NULL | 一意 |
| `base_bundle_id` | `bytea` | NULL | 差分の元（`*_delta`）。適用した後のコンテンツハッシュが `bundle_id` と一致すること（ADR-0040） |
| `source_ref` | `text` | NULL | カタログのバージョン、供給の取得の ID など |
| `item_count` | `integer` | NULL | |
| `t_canary`・`t_all` | `timestamptz` | NOT NULL | 既定は `t_all = t_canary + 30 分`（ADR-0078） |
| `signing_basis` | `text` | NOT NULL | `two_person`・`threat_fastpath`（`threat_delta` だけ。ADR-0041） |
| `approved_by` | `text[]` | NULL | `two_person` のとき 2 人（別人） |
| `rollback_of` | `bytea` | NULL | ロールバックのとき、中身をコピーした前の `bundle_id` |
| `signed_at` | `timestamptz` | NOT NULL | |

### 2.5 `pop_bundle_status`

サーバーごとの現在のバンドル（10 秒ごとの報告）。identity-and-provisioning の `identity_delta_applied` を `bundle_kind = identity` の行にした（N9）。区分 M。S1 約 24 台 ×（テナント 30 × 3 種類 ＋ 共通 8）≒ 2,400 行。変わった行だけを書き換える。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `machine_id` | `text` | NOT NULL | 主キー（`bundle_kind`、`tenant_key` と） |
| `bundle_kind` | `text` | NOT NULL | `policy`・`identity`・`dlp_index`・共通の種類。`dlp_index` の行は、索引を指すポリシーを公開できるかの判断に使う（ADR-0037） |
| `tenant_key` | `uuid` | NOT NULL | テナントのバンドルは `tenant_id`、共通バンドルは全 0 の UUID（主キーに NULL を置かない） |
| `bundle_id` | `bytea` | NULL | `identity` は NULL |
| `bundle_seq` | `bigint` | NOT NULL | `identity` は `id_seq` |
| `format_major` | `integer` | NOT NULL | 作り手が最も古い受け手を知る（ADR-0078） |
| `reported_at` | `timestamptz` | NOT NULL | 15 分を超えて古ければチケット（[ADR-0065](../../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |

### 2.6 `employee_notice_versions`

社員への通知画面のバージョン（記録する項目の一覧。法務の L5）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`notice_version` | | NOT NULL | 主キー |
| `recorded_fields` | `text[]` | NOT NULL | マスキングの節から作る |
| `source_version_no` | `integer` | NOT NULL | 元のポリシーのバージョン |
| `published_at` | `timestamptz` | NOT NULL | |

## 3. 署名の境界の記録

`signing-prod` のアカウントに置く。`prod` のアカウントから書き換えられない。保存先は [../data-model.md](../data-model.md) の 9 節の持ち越し。

### 3.1 `bundle_seq_counters`

バンドルの種類とテナントごとの最後の連番（N5）。

| 列 | 説明 |
| --- | --- |
| `bundle_kind` | [../data-model.md](../data-model.md) の 3.4 節の種類 |
| `tenant_id` | テナントのバンドルはテナント、共通バンドルは NULL |
| `last_seq` | 署名のたびに 1 進める |
| `last_content_hash` | 最後に署名したバンドルのコンテンツハッシュ（ID の差分は最後の outbox の位置も） |
| `updated_at` | |

- 東京と大阪で同じ鍵マテリアルを使う（[design-log.md](../design-log.md)）。大阪へ切り替えたら、最初の署名前に、すべての行の `last_seq` に 100 万を足す（[ADR-0075](../../decisions/0075-osaka-dr-for-control-plane.md)）。

  > 2026-12-24 の注記：前は「この表のコピーの続きから進める」だった。コピーにない数分に使った番号と重なり、PoP が新しい変更を「もう持っている番号」として捨てた（使い捨てのモデルで確認した）。

### 3.2 `bundle_signing_records`

署名ごとの記録。`log-archive` にコピーする（infrastructure の「署名の記録」）。

| 列 | 説明 |
| --- | --- |
| `bundle_kind`・`tenant_id`・`bundle_seq` | 鍵 |
| `bundle_id` | バンドルのコンテンツハッシュ |
| `basis` | `admin_reauth`・`support_rollback`・`two_person`・`outbox`・`threat_fastpath` |
| `evidence_ref` | 再認証の応答の ID、承認者、outbox の範囲 |
| `signing_key_id` | バンドルの種類ごとの鍵（[security.md](../security.md) の 8 節の行 4・5・15） |
| `signed_at` | |

### 3.3 `admin_role_replicas`

公開の役割のコピー（ADR-0039）。`admin_role_bindings` の変更を、`tenant_owner` の再認証の応答を根拠に反映する。

| 列 | 説明 |
| --- | --- |
| `tenant_id`・`idp_subject` | 鍵 |
| `roles` | 公開に関わる役割（`policy_publisher`・`tenant_owner`） |
| `basis_ref` | コピーの根拠の再認証の応答 |
| `replicated_at` | |

## 4. PoP の中

| もの | 置き場所 | 中身 | 消え方 |
| --- | --- | --- | --- |
| バンドルの本体 | サーバーのディスク（暗号化） | 最後に受け取った各種類のバンドル。共通バンドルは `t_all` まで前のバンドルも | 新しいバンドルで置き換え |
| 現在の連番 | サーバーのメモリ | `(bundle_kind, tenant_id)` ごとの `bundle_seq`・`id_seq`。ディスクのバンドルと ID の層の、署名のヘッダーから読む | 再起動のたびに読み直す（ADR-0034、ADR-0053） |
| 組み立てた表 | `inline-proxy` のメモリ | ADR-0033 のビット集合の表（`TenantMap`） | 入れ替え |
| 利用者のグループのビット集合のため | 同上 | `(bundle_id, user_ref, id_seq)` を鍵 | バンドルか ID の層の入れ替え |
| シャドー評価の集計 | `log-spool` → ログの保管の `shadow_diff_minutely` | テナント × PoP × 1 分の `(今の規則、影の規則、今の動作、影の動作、段)` ごとの件数、`undetermined_body`、飛ばした数 | シャドー評価の終わりから 30 日（ADR-0038） |
