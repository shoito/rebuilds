# Data model: 記録と検索

端末の記録の番号、ファイルの一覧、照合、証拠のコピー、送ってよい量。**記録の本体は Aurora に置かない**（2 節）。振る舞いは [telemetry-pipeline-and-search.md](../telemetry-pipeline-and-search.md) と [capacity.md](../capacity.md)。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    devices ||--o{ event_streams : "numbers"
    partition_checkpoints ||--o{ event_streams : "owns"
    event_streams ||--o{ stream_manifests : "declares"
    devices ||--o{ loss_reconciliations : "reconciled"
    partition_checkpoints ||--o{ event_segments : "commits"
    detections ||--o| evidence : "copied"
    tenants ||--o{ event_segments : "stores"
    tenants ||--o{ admission_grants : "admits"

    event_streams {
        uuid tenant_id PK
        uuid device_id PK
        uuid stream_id PK
        text kind
        smallint partition_no
        bigint stored_through
    }
    partition_checkpoints {
        smallint partition_no PK
        bigint owner_epoch
        jsonb topic_offsets
    }
    stream_manifests {
        uuid tenant_id PK
        uuid device_id PK
        uuid stream_id PK
        timestamptz hour_start PK
        bigint seq_from
        bigint seq_to
        bigint generated
    }
    loss_reconciliations {
        uuid tenant_id PK
        uuid device_id PK
        uuid day PK
        text kind PK
        text result
        bigint missing
        bigint dropped
        bigint rejected
    }
    event_segments {
        uuid tenant_id PK
        timestamptz hour_start PK
        uuid segment_id PK
        text state
    }
    evidence {
        uuid tenant_id PK
        uuid detection_id PK
        text object_key
        integer event_count
        integer truncated_count
    }
    admission_grants {
        uuid tenant_id PK
        timestamptz window_start PK
        integer live_rate
        integer backlog_rate
    }
```

## 2. 表

### 2.1 `event_streams`

端末の番号の流れ。検知の流れと、普通の記録の流れを分ける。

主キーは `(tenant_id, device_id, stream_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `stream_id` | `uuid` | — | ローカルの保管を作り直すたびに新しい |
| `kind`・`partition_no` | `text`・`smallint` | — | `detection`・`event` と、分割の番号（始めに決めて変えない） |
| `accepted_ranges` | `int8multirange` | — | 届いた番号の範囲。1 時間ごとに書く。作業中の値は `event-processor` の手元にある |
| `stored_through` | `bigint` | — | 端末が消してよい番号。減らない |

### 2.2 `partition_checkpoints`

分割ごとの担当と、読んだ位置。ファイルの一覧と同じトランザクションで確定する。

主キーは `(partition_no)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `partition_no` | `smallint` | — | 主キー |
| `owner_epoch` | `bigint` | — | 担当の世代 |
| `topic_offsets` | `jsonb` | — | 3 つのトピックの位置 |
| `ranges_object_key` | `text` | — | 番号の範囲のコピー（S3） |

### 2.3 `event_segments`

記録のファイル一覧。検索は `active` だけを読む。

主キーは `(tenant_id, hour_start, segment_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `segment_id` | `uuid` | — | 主キー |
| `hour_start` | `timestamptz` | — | `event_time` の 1 時間の枠 |
| `state` | `text` | — | `active`・`replaced`・`expiring`・`deleted` |
| `object_key`・`checksum` | `text`・`bytea` | — | S3 の場所とコンテンツハッシュ |
| `row_count`・`size_bytes` | `bigint` | — | 件数と大きさ |
| `replaced_by` | `uuid` | 可 | まとめた先 |
| `replicated_at` | `timestamptz` | 可 | 大阪にコピーし終えた時刻。`stored_through` を進める条件 |

### 2.4 `stream_manifests`

端末が 1 時間ごとに送る申告。4 日後の確定に使った後は不要である。

主キーは `(tenant_id, device_id, stream_id, hour_start)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `stream_id` | `uuid` | — | 主キー |
| `hour_start` | `timestamptz` | — | 1 時間の枠 |
| `seq_from`・`seq_to`・`generated` | `bigint` | — | 番号の範囲と、作った数 |
| `dropped_ranges` | `jsonb` | — | 端末が捨てた範囲と理由 |

### 2.5 `loss_reconciliations`

端末 × 日の照合（DT-TEL-003）。

主キーは `(tenant_id, device_id, day, kind)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `day` | `uuid` | — | 主キー |
| `kind` | `text` | — | `detection`・`event`。別々に数える |
| `result` | `text` | — | `pending`・`manifest_missing`・`overcount`・`seq_conflict`・`detection_lost`・`lost`・`device_dropped`・`ok` |
| `missing`・`dropped`・`rejected` | `bigint` | — | 欠落、端末が捨てた数、拒否した数 |
| `finalized_at` | `timestamptz` | 可 | 4 日後の確定 |

### 2.6 `evidence`

検知の前後の記録の複製。

主キーは `(tenant_id, detection_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `detection_id` | `uuid` | — | 主キー |
| `object_key` | `text` | — | S3 の場所 |
| `event_count`・`truncated_count` | `integer` | — | コピーした数と、あふれた数 |
| `expires_at` | `timestamptz` | — | 消す時刻 |

### 2.7 `admission_grants`

再送に許した量（[ADR-0068](../../decisions/0068-fixed-peak-capacity-and-admission.md)）。

主キーは `(tenant_id, window_start)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `window_start` | `timestamptz` | — | ウィンドウの始まり |
| `live_rate`・`backlog_rate` | `integer` | — | リアルタイムの記録と、再送の毎秒の件数 |
| `backlog_remaining` | `bigint` | — | 残りの見込み |
