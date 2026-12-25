# Data model: 検知とインシデント

検知、つながり、インシデント、判定、通知し、調査のメモ、要約、SIEM への書き出し。振る舞いは [cloud-detection-and-incidents.md](../cloud-detection-and-incidents.md) と [admin-console-and-investigation.md](../admin-console-and-investigation.md)。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    incidents ||--o{ incident_detections : "contains"
    detections ||--o| incident_detections : "belongs"
    detections ||--o{ incident_links : "linked"
    incidents ||--o{ incident_devices : "affects"
    detections ||--o{ detection_verdicts : "judged"
    entity_rarity ||--o{ incident_links : "explains"
    detection_verdicts }o--o{ rule_scores : "summed"
    incidents ||--o{ incident_notifications : "notifies"
    incidents ||--o{ investigation_notes : "notes"
    incidents ||--o{ incident_summaries : "drafted"
    siem_destinations ||--|| export_cursors : "position"

    incidents {
        uuid tenant_id PK
        uuid incident_id PK
        bigint incident_no
        text state
        text resolution
        text severity
    }
    incident_detections {
        uuid tenant_id PK
        uuid detection_id PK
        uuid incident_id
        timestamptz added_at
    }
    detections {
        uuid tenant_id PK
        uuid detection_id PK
        uuid device_id
        text source
        text rule_id
        integer rule_revision
    }
    incident_links {
        uuid tenant_id PK
        uuid detection_a PK
        uuid detection_b PK
        smallint table_row
    }
    incident_devices {
        uuid tenant_id PK
        uuid incident_id PK
        uuid device_id PK
        smallint own_confidence
        smallint confidence
    }
    detection_verdicts {
        uuid tenant_id PK
        uuid verdict_id PK
        uuid detection_id
        text verdict
        text reason_code
        text judged_by_role
    }
    entity_rarity {
        uuid tenant_id PK
        date day PK
        text kind PK
        text entity PK
        integer device_count
    }
    rule_scores {
        text rule_id PK
        integer rule_revision PK
        date day PK
        integer false_count
        integer unjudged_count
    }
    incident_notifications {
        uuid tenant_id PK
        uuid incident_id PK
        text reason PK
        text target PK
        text state
        smallint attempts
    }
    investigation_notes {
        uuid tenant_id PK
        uuid note_id PK
        uuid incident_id
        uuid author_id
    }
    incident_summaries {
        uuid tenant_id PK
        uuid summary_id PK
        uuid incident_id
        uuid requested_by
        text model_ref
        jsonb sentences
    }
    siem_destinations {
        uuid tenant_id PK
        uuid destination_id PK
        text kind
        text endpoint
        text state
    }
    export_cursors {
        uuid tenant_id PK
        uuid destination_id PK
        text next_batch
        timestamptz last_success_at
    }
    saved_searches {
        uuid tenant_id PK
        uuid search_id PK
        uuid owner_id
        text name
    }
```

## 2. 表

### 2.1 `detections`

検知 1 件。`observe` の段階の行も入るが、**管理画面の役割からは見えない**（RLS の条件に `stage <> 'observe'` を追加する）。

主キーは `(tenant_id, detection_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `detection_id` | `uuid` | — | 中身から決まる ID。端末の検知は記録の番号、クラウドの検知は規則・対象・ウィンドウから作る。同じ検知は 2 行にならない |
| `device_id`・`source` | `uuid`・`text` | — | 端末と、`sensor`・`cloud` |
| `rule_id`・`rule_revision`・`stage` | `text`・`integer`・`text` | — | 規則と、その時の段階 |
| `event_time`・`time_quality`・`received_at` | `timestamptz`・`text`・`timestamptz` | — | 起きた時刻、その質、届いた時刻 |
| `confidence`・`severity` | `smallint`・`text` | — | 規則からコピーする |
| `entities` | `jsonb` | — | ツリーのルート、`user_ref`、宛先、ハッシュ。つながりに使う。端末から来た文字を含む |
| `merged_count` | `integer` | — | 1 時間 1,000 件を超えた分をまとめた数（普段は 1） |

### 2.2 `incidents`

まとまり。番号は変えない。

主キーは `(tenant_id, incident_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `incident_id` | `uuid` | — | 主キー |
| `incident_no` | `bigint` | — | 人が使う番号（`#318`） |
| `state`・`resolution` | `text` | 後だけ可 | `open`・`investigating`・`contained`・`closed`・`merged` と、閉じた時の判定 |
| `severity` | `text` | — | 中の検知の最大 |
| `first_event_time` | `timestamptz` | — | 始まり。遅れて届けば早くなる |
| `merged_into`・`split_from` | `uuid` | 可 | まとめた先、分かれた元 |
| `oversized`・`assignee` | `boolean`・`uuid` | 後だけ可 | 大きすぎる印と、担当（`admin_id`） |

### 2.3 `incident_detections`

まとまりに入っている検知。

主キーは `(tenant_id, detection_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `detection_id` | `uuid` | — | 主キー |
| `incident_id` | `uuid` | — | → `incidents` |
| `added_at` | `timestamptz` | — | 追加した時刻 |

### 2.4 `incident_links`

検知どうしのつながりと、その理由。4 と 9 は「関連」に出すだけで、まとまりを作らない。

主キーは `(tenant_id, detection_a, detection_b)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `detection_a` | `uuid` | — | 主キー |
| `detection_b` | `uuid` | — | 主キー |
| `table_row` | `smallint` | — | DT-COR-001 の行 |
| `rarity_day` | `date` | 可 | 使った珍しさの表の日（7・8 行目） |

### 2.5 `incident_devices`

端末ごとの確信度。

主キーは `(tenant_id, incident_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `incident_id` | `uuid` | — | 主キー |
| `device_id` | `uuid` | — | 主キー |
| `own_confidence`・`confidence` | `smallint` | — | その端末の値と、追加した後の値（最大 99） |
| `corroborated_by` | `uuid` | 可 | 裏付けた検知 |

### 2.6 `detection_verdicts`

判定。変えた時は行を足し、立場ごとに最も新しい行を使う。

主キーは `(tenant_id, verdict_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `verdict_id` | `uuid` | — | 主キー |
| `detection_id` | `uuid` | — | → `detections` |
| `verdict`・`reason_code` | `text` | — | `false_positive`・`benign_expected`・`true_positive`・`undetermined` |
| `judged_by`・`judged_by_role` | `text` | — | 人と、`tenant`・`detection_team`。違えば DT-COR-003 の 5 行目 |
| `judged_at` | `timestamptz` | — | 時刻 |

### 2.7 `entity_rarity`

珍しさの表。14 日間に、その宛先や利用者を使った端末数。

主キーは `(tenant_id, day, kind, entity)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `day`・`kind` | `date`・`text` | — | 作った日と、`destination`・`user` |
| `entity` | `text` | — | 宛先か `user_ref` |
| `device_count` | `integer` | — | 端末数 |

### 2.8 `rule_scores`

規則の成績のうち、人の判定から出す数。台・日は `rule_daily_stats` と結んで取る。

主キーは `(rule_id, rule_revision, day)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rule_id` | `text` | — | 主キー |
| `rule_revision` | `integer` | — | 主キー |
| `day` | `date` | — | 日本時間の日 |
| `false_count`・`unjudged_count` | `integer` | — | 誤りと、まだ判定していない数 |

### 2.9 `incident_notifications`

出した通知。

主キーは `(tenant_id, incident_id, reason, target)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `incident_id` | `uuid` | — | 主キー |
| `reason`・`target` | `text` | — | 理由と送信先 |
| `state`・`attempts` | `text`・`smallint` | — | `pending`・`sent`・`failed`。24 時間まで再送する |
| `sent_at` | `timestamptz` | 可 | 送れた時刻 |

### 2.10 `investigation_notes`

担当者のメモ。人が直した報告もここに置く。

主キーは `(tenant_id, note_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `note_id` | `uuid` | — | 主キー |
| `incident_id`・`author_id` | `uuid` | — | → `incidents`、`admins` |
| `body`・`created_at` | `text`・`timestamptz` | — | 本文と時刻 |

### 2.11 `saved_searches`

保存した検索。文ではなく、型のある条件で持つ。

主キーは `(tenant_id, search_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `search_id` | `uuid` | — | 主キー |
| `owner_id`・`name` | `uuid`・`text` | — | 作った人と名前 |
| `conditions` | `jsonb` | — | 型のある条件 |

### 2.12 `incident_summaries`

AI の下書き。**ほかの表は、この表を参照しない**（REQ-ADM-002）。

主キーは `(tenant_id, summary_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `summary_id` | `uuid` | — | 主キー |
| `incident_id`・`requested_by` | `uuid` | — | → `incidents`、`admins` |
| `model_ref`・`sentences` | `text`・`jsonb` | — | 使ったモデルと、文ごとの引用 |
| `input_event_ids`・`dropped_sentences` | `jsonb`・`integer` | — | 渡した記録の ID と、落とした文の数 |
| `feedback` | `text` | 可 | `correct`・`wrong` |

### 2.13 `siem_destinations`

書き出し先。変えるには `tenant_owner` の再認証。

主キーは `(tenant_id, destination_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `destination_id` | `uuid` | — | 主キー |
| `kind`・`endpoint` | `text` | — | 形と宛先 |
| `secret_ref` | `text` | — | 資格情報の参照 |
| `state` | `text` | — | `active`・`paused` |

### 2.14 `export_cursors`

書き出しの続き。7 日のバッチ（S3）の、次の位置を持つ。

主キーは `(tenant_id, destination_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `destination_id` | `uuid` | — | 主キー |
| `next_batch`・`last_success_at` | `text`・`timestamptz` | 後だけ可 | 続きと、最後に送れた時刻 |
