# Data model: 規則、センサー、配布

規則の段階と公開、ゲートの結果、除外、レピュテーションの一覧、センサーのリリース、リングの席と判定、テナントの設定の配布。振る舞いは [detection-content.md](../detection-content.md)、[content-and-sensor-rollout.md](../content-and-sensor-rollout.md)、[delivery.md](../delivery.md)。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

### 1.1 規則と公開

```mermaid
erDiagram
    content_rules ||--o{ rule_stage_changes : "stage"
    content_rules ||--o{ rule_daily_stats : "counted"
    content_rules }o--o{ content_releases : "included in"
    content_releases ||--o{ content_bundles : "compiled to"
    content_releases ||--o{ content_gate_results : "gated by"
    content_rules ||--o{ exclusions : "excluded by"
    intel_hashes }o--o{ content_releases : "listed in"

    content_rules {
        text rule_id PK
        integer revision PK
        text stage
        text author_ref
    }
    rule_stage_changes {
        uuid change_id PK
        text rule_id
        integer revision
        text from_stage
        text to_stage
    }
    rule_daily_stats {
        text rule_id PK
        integer revision PK
        date day PK
        bigint device_days
        bigint hits
    }
    content_releases {
        uuid release_id PK
        text kind
        integer seq_gen
        bigint seq_no
    }
    content_bundles {
        uuid bundle_id PK
        uuid release_id
        bytea sha256
        integer size_bytes
        text object_key
    }
    content_gate_results {
        uuid release_id PK
        smallint gate PK
        text sensor_version PK
        bytea bundle_sha256 PK
        text result
        text reason_code
    }
    exclusions {
        uuid tenant_id PK
        uuid exclusion_id PK
        text_array rule_ids
        uuid device_group_id
    }
    intel_hashes {
        bytea sha256 PK
        text tier
        timestamptz updated_at
    }
```

### 1.2 リングと設定の配布

```mermaid
erDiagram
    content_releases ||--o| rollouts : "rolled out"
    sensor_releases ||--o| rollouts : "rolled out"
    sensor_releases ||--o{ os_vendor_signatures : "signed by"
    rollouts ||--o{ rollout_rings : "rings"
    rollout_rings ||--o{ rollout_seats : "grants"
    rollouts ||--o{ rollout_probes : "control"
    rollouts ||--o{ rollout_judgements : "judged"
    tenant_update_settings ||--o{ rollout_seats : "delays"
    exclusions }o--o{ tenant_config_releases : "delivered in"

    rollouts {
        uuid rollout_id PK
        uuid release_id
        text kind
        text path
        text state
    }
    sensor_releases {
        uuid release_id PK
        text os
        text sensor_version
        timestamptz released_at
        timestamptz support_until
    }
    os_vendor_signatures {
        uuid release_id PK
        text vendor PK
        bytea signed_sha256
        timestamptz signed_at
    }
    rollout_rings {
        uuid rollout_id PK
        text ring PK
        smallint part PK
        integer seats
        integer granted_count
    }
    rollout_seats {
        uuid rollout_id PK
        uuid device_id PK
        uuid tenant_id
        text stratum
        text outcome
        timestamptz reverted_at
    }
    rollout_probes {
        uuid rollout_id PK
        uuid device_id PK
        timestamptz intent_at PK
        timestamptz healthy_at
    }
    rollout_judgements {
        uuid rollout_id PK
        timestamptz at PK
        text ring
        smallint row_no
    }
    tenant_update_settings {
        uuid tenant_id PK
        smallint content_delay_hours
        boolean delay_urgent
        text sensor_channel
    }
    tenant_config_releases {
        uuid tenant_id PK
        bigint config_version PK
        integer seq_gen
        bigint seq_no
        bytea sha256
        text object_key
    }
```

## 2. 表

### 2.1 `content_rules`

規則の台帳。**規則の中身は置かない。** 原稿は、限られた人の非公開リポジトリにある。

主キーは `(rule_id, revision)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rule_id` | `text` | — | 主キー |
| `revision` | `integer` | — | 主キー |
| `stage` | `text` | — | `draft`・`observe`・`detect`・`prevent`・`retired` |
| `event_kinds`・`min_contract` | `text[]`・`integer` | — | 見る種類と、必要な契約 |
| `confidence`・`severity` | `smallint`・`text` | — | 攻撃らしさと、`low`・`medium`・`high`・`critical` |
| `explain` | `text` | — | 管理者に表示する理由の文（400 字まで） |
| `author_ref` | `text` | — | 作った人（`operator_ref`） |

### 2.2 `content_releases`

規則とレピュテーションの一覧の公開。1 つ前の中身を含むチェーンになる（[ADR-0033](../../decisions/0033-overlapping-releases-and-presigned-reverts.md)）。

主キーは `(release_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | — | 主キー |
| `kind` | `text` | — | `hash`・`behavior`・`exclusion`（全テナント共通の分） |
| `seq_gen`・`seq_no` | `integer`・`bigint` | — | 境界が付けた値のコピー |
| `base_release_id` | `uuid` | 可 | チェーンの 1 つ前 |
| `urgent` | `boolean` | — | 緊急の経路。使えるかは `content-signer` が差分で確認する |
| `created_by`・`approved_by` | `text`・`text[]` | — | 作成者と、承認した 2 人（`operator_ref`） |
| `excluded_rules` | `jsonb` | — | どの規則がどの契約に入らなかったか |
| `published_at` | `timestamptz` | 可 | 署名した時刻 |

### 2.3 `content_bundles`

署名したバンドル。中身は S3 に置く。

主キーは `(bundle_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `bundle_id` | `uuid` | — | 主キー |
| `release_id` | `uuid` | — | → `content_releases` |
| `min_contract`・`max_contract` | `integer` | — | 読める契約の範囲 |
| `sha256`・`size_bytes`・`object_key` | `bytea`・`integer`・`text` | — | 全体のハッシュ、大きさ、置き場所 |
| `revert_steps` | `smallint` | — | 0 は公開そのもの、1〜4 はロールバック。番号は `seq_no` に足した値 |

### 2.4 `content_gate_results`

ゲート 1〜4 の結果。`content-signer` は、ここのハッシュと、署名するもののハッシュを比べる（[ADR-0028](../../decisions/0028-publish-gates-with-shipped-sensor-binaries.md)）。

主キーは `(release_id, gate, sensor_version, bundle_sha256)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | — | 主キー |
| `gate`・`sensor_version` | `smallint`・`text` | — | ゲートの番号と、試したセンサー（ゲート 1 は `-`）。ゲート 5（人の承認）は `content_releases.approved_by` |
| `bundle_sha256` | `bytea` | — | 試したもののハッシュ |
| `result`・`reason_code` | `text` | 後だけ可 | `pass`・`fail` と、DT-CNT-002 などの理由 |

### 2.5 `rule_stage_changes`

段階の上げ下げ（DT-CNT-003）と、その時の根拠の数。

主キーは `(change_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | — | 主キー |
| `rule_id`・`revision` | `text`・`integer` | — | → `content_rules` |
| `from_stage`・`to_stage` | `text` | — | 段階 |
| `device_days`・`false_count`・`unjudged_count` | `bigint`・`integer`・`integer` | — | 判断の時の値をコピーして残す |
| `approved_by`・`changed_at` | `text[]`・`timestamptz` | — | 承認と時刻 |

### 2.6 `rule_daily_stats`

規則ごとの、機械で数える数。テナントをまたぐので、`legal.cross_tenant_data_use`（L2）が決まるまで、合成のデータでだけ使う。

主キーは `(rule_id, revision, day)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rule_id` | `text` | — | 主キー |
| `revision` | `integer` | — | 主キー |
| `day` | `date` | — | 日本時間の日 |
| `device_days`・`hits` | `bigint` | — | 適用した台・日と、当たった数 |
| `unknowns`・`budget_exceeded` | `bigint` | — | 「不明」で終わった数、打ち切った数 |

### 2.7 `exclusions`

テナントの除外（DT-CNT-004）。**記録は止めない。**

主キーは `(tenant_id, exclusion_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `exclusion_id` | `uuid` | — | 主キー |
| `rule_ids` | `text[]` | — | 対象の規則。空は作れない |
| `device_group_id` | `uuid` | 可 | → `device_groups`。NULL は全端末で、2 人の承認が必要 |
| `match_kind`・`match_value` | `text`・`jsonb` | — | `sha256`、または `publisher_and_path`（両方が必要） |
| `reason`・`expires_at` | `text`・`timestamptz` | — | どちらも必須。既定 90 日 |
| `approval_request_id` | `uuid` | — | → `approval_requests` |

### 2.8 `intel_hashes`

レピュテーションを自前の段階に直したもの（DT-CNT-005）。

主キーは `(sha256)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `sha256` | `bytea` | — | 主キー |
| `tier` | `text` | — | `trusted`・`malicious`・`suspicious`・`unknown` |
| `provider_count`・`fleet_devices` | `smallint`・`integer` | — | 答えた提供者の数と、見えた端末数 |
| `updated_at` | `timestamptz` | — | 時刻 |

### 2.9 `sensor_releases`

センサーのリリース。2 つのビルドの証拠は、境界の `release_evidence` にある。

主キーは `(release_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | — | 主キー |
| `os`・`sensor_version` | `text` | — | OS とバージョン |
| `contract_version`・`source_commit` | `integer`・`text` | — | 契約と、元のコミット |
| `seq_gen`・`seq_no` | `integer`・`bigint` | — | 境界が付けた値のコピー |
| `released_at`・`support_until` | `timestamptz` | 可 | 出した時刻と、180 日のウィンドウの終わり |

### 2.10 `os_vendor_signatures`

OS の提供者の署名を求めた記録。毎日、承認の記録と照合する。

主キーは `(release_id, vendor)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | — | 主キー |
| `vendor`・`approval_id` | `text` | — | 提供者と、2 人の承認の ID |
| `signed_sha256`・`signed_at` | `bytea`・`timestamptz` | — | 署名の付いた後のハッシュ |

### 2.11 `cloud_deploys`

クラウドのデプロイ。

主キーは `(deploy_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `deploy_id` | `uuid` | — | 主キー |
| `service`・`image_digest` | `text` | — | 部品とイメージ |
| `stage`・`result` | `text` | — | `verify`・`5`・`25`・`100` と、結果 |
| `approved_by`・`started_at` | `text[]`・`timestamptz` | — | 承認と時刻 |

### 2.12 `rollouts`

1 つの公開を広げる進み。

主キーは `(rollout_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | — | 主キー |
| `release_id` | `uuid` | 可 | 規則かセンサーの公開の ID。表が 2 つに分かれるので、外部キーでなく書く時に確認する |
| `trust_list_ref` | `text` | 可 | `trust_list` の時の、ルート鍵の順位と一覧の番号。`release_id` と、どちらか 1 つだけ |
| `kind`・`path` | `text` | — | `hash`・`behavior`・`exclusion`・`sensor`・`trust_list` と、`normal`・`urgent` |
| `state` | `text` | — | `signed`・`ring_open`・`observing`・`paused`・`halted`・`reverting`・`reverted`・`complete`。`complete` も、次の公開が R5 を終えるまでは `halted` にできる |
| `ring` | `text` | 可 | `R0`〜`R5` |
| `base_rollout_id` | `uuid` | 可 | チェーンの 1 つ前。作る時に止まっている公開は飛ばす。後で止まれば、この公開も止める |
| `halt_reason`・`resumed_by` | `text`・`text[]` | 可 | 当たった行（人が「止めて戻す」を選んだ時は、その 1 人も）と、再開を承認した 2 人。`withdrawn_for_urgent`（緊急公開のために取り下げた）の行は再開できない |

### 2.13 `rollout_rings`

リングごとの席数。席は `granted_count` を 1 増やせた時だけ渡す。

主キーは `(rollout_id, ring, part)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | — | 主キー |
| `ring`・`part` | `text`・`smallint` | — | `part` は、R5 の先の分が 1、最後の 2,000 台が 2。ほかは 1 |
| `seats`・`granted_count` | `integer` | — | 席と、渡した数 |
| `opened_at`・`wait_until`・`closed_at` | `timestamptz` | 最後だけ可 | 開けた時、待ちの終わり、閉じた時 |

### 2.14 `rollout_seats`

席をもらった端末と、その結果。**応答しなくなっても席を戻さない**ので、行を消さない。R5 を終えた公開を席の外で適用した端末も、`ring` を `late` として書く。`late` は `granted_count` にも判定にも入れない。

主キーは `(rollout_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | — | 主キー |
| `tenant_id`・`device_id` | `uuid` | — | → `devices` |
| `ring`・`stratum` | `text` | — | リング（`R0`〜`R5` か `late`）と層 |
| `granted_at`・`intent_at`・`healthy_at` | `timestamptz` | 後の 2 つは可 | 席、`apply_intent`、`apply_healthy`。`intent_at` は、最初に「よい」と答える前に確定し、再照会では書き換えない |
| `restart_healthy_at` | `timestamptz` | 可 | センサーの公開だけ：再起動後の元気 |
| `outcome`・`reverted_at` | `text`・`timestamptz` | 可 | `healthy`・`silent`・`trial_failed`・`load_refused` と、戻った時刻 |

### 2.15 `rollout_probes`

比較用の組の報告。集計は `rollout_judgements` に残る。

主キーは `(rollout_id, device_id, intent_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | — | 主キー |
| `device_id` | `uuid` | — | 主キー |
| `stratum` | `text` | — | 層 |
| `intent_at`・`healthy_at` | `timestamptz` | 後だけ可 | `probe_intent`・`probe_healthy` |

### 2.16 `rollout_judgements`

1 分ごとの判定（DT-ROL-001）と、その時の数。

主キーは `(rollout_id, at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | — | 主キー |
| `at` | `timestamptz` | — | 判定した時刻。主キー |
| `ring`・`row_no` | `text`・`smallint` | — | リングと、当たった行 |
| `applied`・`silent`・`control`・`control_silent` | `integer` | — | 適用した数、無応答、比較用の組、その無応答 |
| `diff_points`・`z_value` | `numeric` | 可 | 差と、偶然の幅の何倍か |

### 2.17 `tenant_update_settings`

顧客が選ぶ時期。

主キーは `(tenant_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `content_delay_hours`・`delay_urgent` | `smallint`・`boolean` | — | 遅らせる幅と、緊急も遅らせるか（既定は `false`） |
| `sensor_channel` | `text` | — | `latest`・`previous` |

### 2.18 `tenant_config_releases`

テナントの設定（除外、残す宛先、通知の連絡先、`legal.*` の値）を署名し、2 段で配る単位。

主キーは `(tenant_id, config_version)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `config_version` | `bigint` | — | 主キー |
| `seq_gen`・`seq_no` | `integer`・`bigint` | — | テナントごとの番号 |
| `sha256`・`object_key` | `bytea`・`text` | — | 中身の置き場所 |
| `state` | `text` | — | `signed`・`first_stage`・`observing`・`second_stage`・`halted`・`complete` |
| `first_stage_devices`・`halt_reason` | `integer`・`text` | 後だけ可 | 1 割（5〜100 台）と、止めた理由 |
