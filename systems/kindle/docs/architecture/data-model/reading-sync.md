# Data model: 位置とメモの同期

`reading` のクラスタ（`store_sync`）の表。位置、しおり・ハイライト・メモ、本棚のコピーを持つ。振る舞いは [library-and-sync.md](../library-and-sync.md)、決定は [ADR-0039](../../decisions/0039-position-records-and-reread-rounds.md)〜[ADR-0042](../../decisions/0042-annotation-export-on-device.md)、[ADR-0068](../../decisions/0068-reading-stores-and-monthly-pseudonyms.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 書くのも読むのも `reader-api` だけで、本人のリクエストのときだけ動く。**人の役割がない。** サポートも、緊急の読み取りも、ここを読めない。
- すべての行が `reader_id` と `reader_shard` を持つ。行レベルの方針（RLS）で、リクエストの読者の行だけを表示する。
- 位置は `Anchor` で持つ。ページの番号、割合、`pos` だけの列はない（[ADR-0002](../../decisions/0002-position-model.md)）。
- `outbox` と `processed_events` は [operations.md](operations.md) にある。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    reader_sync_states ||--o{ reading_states : "change_seq"
    reading_states ||--|{ reading_positions : "computed from"
    reader_sync_states ||--o{ annotations : "change_seq"
    annotations ||--o{ annotation_ops : "applied"
    reader_sync_states ||--o{ library_items : "change_seq"
    library_items ||--o| revision_choices : "mode"
    reader_sync_states ||--o{ reading_month_copies : "own view"
    reader_sync_states {
        uuid reader_id PK
    }
    reading_positions {
        uuid reader_id PK
        uuid edition_id PK
        uuid device_id PK
        integer read_round PK
    }
    reading_states {
        uuid reader_id PK
        uuid edition_id PK
    }
    annotations {
        uuid annotation_id PK
        uuid reader_id PK
    }
    annotation_ops {
        date received_on PK
        uuid op_id PK
    }
    library_items {
        uuid reader_id PK
        uuid edition_id PK
    }
    revision_choices {
        uuid reader_id PK
        uuid edition_id PK
    }
    reading_month_copies {
        date month PK
        uuid reader_id PK
        uuid edition_id PK
    }
```

## 2. 表

### 2.1 `reader_sync_states`

読者ごとの続きの番号。書き込みの順を決める行。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：消した番号と時刻だけが残る。退会後：消える。
- 量：約 100 万。分割：しない。保持：アカウントのある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キー |
| `reader_shard` | `smallint` | 不可 | 3.4 節 |
| `sync_epoch` | `integer` | 不可 | すべての取り直しのたびに上げる |
| `epoch_reason` | `text` | 不可 | `initial`・`failover`・`restore`・`erased` |
| `erased_epoch` | `integer` | 不可 | 最後に `erased` で上げた時の番号。なければ 0 |
| `erased_at` | `timestamptz` | 可 | 最後にすべての記録の削除を依頼した時刻。これより前の位置を受け取らない |
| `annotations_erased_at` | `timestamptz` | 可 | 「メモも消す」を選んだ、最後の依頼時刻 |
| `last_seq` | `bigint` | 不可 | 最後に付けた `change_seq` |
| `purged_seq` | `bigint` | 不可 | ここまでのトゥームストーンは掃除した |

- 端末の番号が `erased_epoch` より小さければ、現在の理由によらず `erased` と同じに扱う（[data-model.md](../data-model.md) の 6 節の I9）。

### 2.2 `reading_positions`

端末 × 版 × 読み返しの回の 2 点（[ADR-0039](../../decisions/0039-position-records-and-reread-rounds.md)）。端末の `reading_positions` と同じ記録の複製。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：消える。退会後：消える。
- 量：約 600 万。分割：しない。保持：使っていない端末の行は 90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `device_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `read_round` | `integer` | 不可 | 主キーの 4 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `last_anchor` | `jsonb` | 不可 | 最後の `read`。値の形式は 3.3 節 |
| `last_at` | `timestamptz` | 不可 | 直した時刻。分からないときは、いちばん早い場合の時刻（library-and-sync の 4.2 節の T3） |
| `last_until` | `timestamptz` | 可 | 時刻が分からないときだけ。いちばん遅い場合の時刻 |
| `last_device_seq` | `bigint` | 不可 | — |
| `max_anchor` | `jsonb` | 不可 | いちばん先の `read` |
| `max_at` | `timestamptz` | 不可 | — |
| `max_device_seq` | `bigint` | 不可 | — |
| `updated_at` | `timestamptz` | 不可 | — |

- `last_device_seq` が今より小さい書き込みは、`last_*` を変えない（PROP-SYNC）。
- 記録を消すときは、`last_at` が求めた時刻より前の行を消す。`max_at` だけが前なら、`max_*` を `last_*` に合わせる。遅れて届いた記録にも、同じ決まりを適用する。

### 2.3 `reading_states`

読者 × 版の答え。`resume` と `furthest`。`reading_positions` から計算し直せるが、掃除した端末の点（`carried`）はここにしかない。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：消える。退会後：消える。
- 量：約 1,500 万/年。分割：しない。保持：アカウントのある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `read_round` | `integer` | 不可 | 現在の回 |
| `resume_anchor` | `jsonb` | 可 | — |
| `resume_at` | `timestamptz` | 可 | — |
| `resume_device_id` | `uuid` | 可 | — |
| `resume_device_seq` | `bigint` | 可 | — |
| `later` | `jsonb` | 不可 | `resume` より後かもしれない点（端末、`Anchor`、2 つの時刻）。ふつうは空 |
| `furthest_anchor` | `jsonb` | 可 | — |
| `furthest_at` | `timestamptz` | 可 | — |
| `carried_last` | `jsonb` | 可 | 掃除した端末の、最後の点と時刻 |
| `carried_max` | `jsonb` | 可 | 掃除した端末の、いちばん先の点 |
| `finished_at` | `timestamptz` | 可 | 読み終えた印 |
| `erased_at` | `timestamptz` | 可 | この本の記録の削除を依頼した時刻。これより前の位置を受け取らない |
| `annotations_erased_at` | `timestamptz` | 可 | この本の記録と一緒に「メモも消す」を選んだ、最後の依頼時刻 |
| `change_seq` | `bigint` | 不可 | — |

- `(reader_id, change_seq)` に索引。
- 1 冊の記録を消すと、行は残し、点をすべて空にして `erased_at` を書く。つながっていなかった端末に、消したことを伝えるためである。2 つの `*_erased_at` は、メモのトゥームストーンと同じ 180 日で空にし、点のない行は消す。「すべての記録」を消したときは、すぐに消す。180 日より長くつながらなかった端末の位置は、戻ることがある。

### 2.4 `annotations`

しおり、ハイライト、メモ。元の `Anchor` を書き換えない。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：読者が選んだときだけ消える（既定は残る）。退会後：書き出しを勧めてから消える。
- 量：約 3,000 万/年（想定）。分割：しない。保持：アカウントのある間。トゥームストーンは 180 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `annotation_id` | `uuid` | 不可 | 主キーの 2 つ目。端末が作る UUIDv7 |
| `reader_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `edition_id` | `uuid` | 不可 | — |
| `kind` | `text` | 不可 | `bookmark`・`highlight`・`note` |
| `start_anchor` | `jsonb` | 可 | トゥームストーンでは空 |
| `end_anchor` | `jsonb` | 可 | 範囲のとき |
| `rect` | `int4[]` | 可 | 固定レイアウトの矩形。0〜10000 |
| `color` | `text` | 可 | — |
| `body` | `text` | 可 | 10,000 文字まで |
| `snippet` | `text` | 可 | 選んだ文の控え（L3） |
| `alternates` | `jsonb` | 不可 | ぶつかった本文。1 つごとに、書いた `op_id`・時刻・端末を持つ。10 個まで |
| `rev` | `integer` | 不可 | 行が変わるたびに 1 増える。件数の照合だけに使う |
| `field_ops` | `jsonb` | 不可 | 項目ごとの、現在の値を書いた `op_id` と時刻（[ADR-0041](../../decisions/0041-annotation-merge-by-base-revision.md)） |
| `source_device_id` | `uuid` | 不可 | — |
| `deleted_at` | `timestamptz` | 可 | トゥームストーン |
| `change_seq` | `bigint` | 不可 | — |

- トゥームストーンでは、場所・本文・控え・`alternates` が空（CHECK）。
- `(reader_id, change_seq)` と `(reader_id, edition_id)` に索引。

### 2.5 `annotation_ops`

受け付けた操作の ID。2 回目を捨てる。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：消える。退会後：消える。
- 量：約 60 万（7 日分）。分割：日ごと。保持：7 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `received_on` | `date` | 不可 | 主キーの 1 つ目 |
| `op_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `reader_id` | `uuid` | 不可 | — |
| `reader_shard` | `smallint` | 不可 | — |
| `result_code` | `text` | 不可 | DT-ANNOT の行 |
| `result_rev` | `integer` | 可 | — |

- 重なりは、直近 7 日の分割をすべて引いて確認する。

### 2.6 `library_items`

本棚のコピー。**ここに行がないことを「読めない」の意味に使わない。**

- 保存先：`reading`。書くのは `reader-api`（`rights` の通知を受ける）だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：買った本は残る。終わった借りた本は消える（案）。退会後：消える（案）。
- 量：約 1,800 万/年。分割：しない。保持：アカウントのある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `source` | `text` | 不可 | `purchase`・`loan`・`preorder` |
| `source_version` | `bigint` | 不可 | 元の通知番号。古い通知で戻さない |
| `availability` | `text` | 不可 | `ok`・`redownload_paused`・`use_stopped`・`loan_ended` |
| `notice_code` | `text` | 可 | — |
| `hidden_at` | `timestamptz` | 可 | 読者が隠した |
| `acquired_at` | `timestamptz` | 不可 | — |
| `change_seq` | `bigint` | 不可 | — |

- `(reader_id, change_seq)` に索引。`rights` からすべてを作り直せる（`hidden_at` を除く）。

### 2.7 `revision_choices`

改訂の選び方。既定のままの本は行を作らない。

- 保存先：`reading`。書くのは `reader-api` だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：残る（案）。退会後：消える（案）。
- 量：約 50 万（想定）。分割：しない。保持：アカウントのある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reader_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `mode` | `text` | 不可 | `follow`・`ask`・`pinned` |
| `accepted_content_rev` | `integer` | 可 | 1 台で受け入れた内容 |
| `change_seq` | `bigint` | 不可 | — |

### 2.8 `reading_month_copies`

本人に表示する、数えたページのコピー。支払いの計算には使わない。

- 保存先：`reading`。書くのは `reader-api`（締めの作業のキューを受ける）だけ。
- 運用者に読書が見えるか：見えない。「すべての記録」を消した後：消える。退会後：消える。
- 量：月 約 40 万。分割：`month`。保持：13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `month` | `date` | 不可 | 主キーの 1 つ目 |
| `reader_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `reader_shard` | `smallint` | 不可 | — |
| `counted_pages` | `integer` | 不可 | — |

- 同じ主キーは置き換える。消した月の分は、締めの作業が送らない（[data-model.md](../data-model.md) の 6 節の I10）。

## 3. 合わせ方が使う列

| 場面 | 比べる列 | 結果 |
| --- | --- | --- |
| 1 台の古い記録が後から届く | `last_device_seq`、`max_device_seq` | 小さければ、その点を変えない |
| 2 台が違う場所で読んだ | `reading_positions` の各行の `last_at` と `last_anchor` | `reading_states.resume_*` を、library-and-sync の 4.3 節の順で選ぶ |
| 1 台の時刻が分からない | `last_until` と `resume_at` | 後かもしれなければ `later` に入れ、本を開いたときに聞く |
| いちばん先 | 同じ `read_round` の `max_anchor` を最新の内容へ移して比べる | `furthest_*` |
| 掃除した端末 | `carried_last`、`carried_max` | 行がなくなっても、答えは戻らない |
| 2 台が同じメモを直した | 操作の `replaces` と、`field_ops`・`alternates` の `op_id` | 項目ごとに決め、置き換えられていない本文を `alternates` に残す |
| 消した記録が別の端末から届く | `erased_at` と、記録の時刻 | 求めた時刻より前なら受け取らない |
| 消した後に、古い変更が届く | `deleted_at` | [ADR-0041](../../decisions/0041-annotation-merge-by-base-revision.md) の表に従う。トゥームストーンは 180 日 |

元の `Anchor` は、移した後も書き換えない。移した先は、端末がメモリの中で計算する。
