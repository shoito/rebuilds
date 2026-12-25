# Data model: 内容のバージョンとパッケージ

内容のバージョン、対応表の一覧、入稿の元、変換のジョブ、マニフェストと部分の記録を持つ。振る舞いは [position-model.md](../position-model.md)、[book-package-and-conversion.md](../book-package-and-conversion.md)、[revisions-and-withdrawals.md](../revisions-and-withdrawals.md)、[fixed-layout-and-manga.md](../fixed-layout-and-manga.md)、決定は [ADR-0014](../../decisions/0014-canonical-text-and-block-boundaries.md)〜[ADR-0017](../../decisions/0017-standard-page-boundaries-and-carry-over.md)、[ADR-0024](../../decisions/0024-book-ir-and-dropped-text-ledger.md)〜[ADR-0027](../../decisions/0027-rebuild-rollout-and-device-pickup.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 本文の文字は、この領域のどの表にもない。文字は S3 の部分の中にある（[object-stores.md](object-stores.md)）。表が持つのはハッシュと数である。
- `content_revisions` の列は 3 つの部品が埋める。**書くのは `catalog-service` だけ**で、変換・改訂・公開の部品は、その中の関数である。
- 対応表の元にする内容は、`content_rev_usages` で決める。`reading` と締めの作業が 1 日 1 回、使われている `(edition_id, content_rev)` の一覧だけを通知する。人数も読者も送らない。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

**内容・対応表・パッケージ**

```mermaid
erDiagram
    editions ||--|{ content_revisions : "content_rev"
    content_revisions ||--o{ content_rev_usages : "still used"
    content_revisions ||--o{ revision_maps : "to_rev"
    revision_maps }o--|| package_parts : "part_sha256"
    content_revisions ||--|{ builds : "built as"
    builds ||--|{ build_parts : "manifest rows"
    build_parts }o--|| package_parts : "part_sha256"
    content_revisions ||--o{ fixed_pages : "fixed only"
    editions {
        uuid edition_id PK
        uuid work_id FK
        uuid live_release_id FK
    }
    content_revisions {
        uuid edition_id PK
        integer content_rev PK
    }
    content_rev_usages {
        uuid edition_id PK
        integer content_rev PK
        text source PK
    }
    revision_maps {
        uuid edition_id PK
        integer from_rev PK
        integer to_rev PK
        integer map_revision PK
        bytea part_sha256 FK
    }
    builds {
        uuid build_id PK
        uuid edition_id FK
        integer content_rev FK
    }
    build_parts {
        uuid build_id PK
        integer ordinal PK
    }
    package_parts {
        bytea part_sha256 PK
        uuid edition_id PK
    }
    fixed_pages {
        uuid edition_id PK
        integer content_rev PK
        bigint block_id PK
    }
```

**入稿と変換の仕事**

```mermaid
erDiagram
    submissions ||--|{ conversion_jobs : "converted by"
    rebuild_campaigns ||--o{ conversion_jobs : "rebuild"
    conversion_jobs ||--o{ conversion_findings : "checks"
    conversion_jobs ||--|{ text_ledger_entries : "char counts"
    submissions {
        uuid submission_id PK
        uuid edition_id FK
    }
    conversion_jobs {
        uuid job_id PK
        uuid submission_id FK
        uuid campaign_id FK
    }
    conversion_findings {
        uuid job_id PK
        integer finding_no PK
    }
    text_ledger_entries {
        uuid job_id PK
        text kind PK
        text reason_code PK
    }
    rebuild_campaigns {
        uuid campaign_id PK
    }
```

## 2. 表

### 2.1 `content_revisions`

**内容のバージョンの正本。** 位置・改訂・公開の列をここに集めた（N3）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 10 万＋年 11 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 2 つ目。版の中で 1 から |
| `canonical_sha256` | `bytea` | 不可 | 正本の文字列、まとまりの区切り、`block_id`、書記素の区切りのハッシュ |
| `pos_count` | `integer` | 不可 | `pos` の合計。2,000 万まで |
| `body_weight` | `bigint` | 不可 | 本文の重みの合計（2 倍の整数） |
| `std_page_count` | `integer` | 不可 | 標準ページの数 |
| `weight_version` | `integer` | 不可 | 版の値のコピー |
| `kind` | `text` | 不可 | `first`・`correction`・`change` |
| `declared_kind` | `text` | 不可 | 作者の申告 |
| `changed_ratio_bp` | `integer` | 可 | 変わった割合 |
| `longest_run` | `integer` | 可 | 最も長い続きの変更 |
| `structure_changed` | `boolean` | 可 | 章や画像の増減 |
| `replaced_image_bp` | `integer` | 可 | 差し替えた画像の割合 |
| `repair_approved_by` | `text` | 可 | W5 の修正の確認 |
| `published_at` | `timestamptz` | 可 | 公開した時刻。この順で改訂を数える |
| `rollout_state` | `text` | 不可 | `none`・`rolling`・`halted`・`done` |
| `rollout_percent` | `integer` | 不可 | 0・5・25・100 |

- `canonical_sha256` は変えられない。同じ `content_rev` の作り直しで違えば公開しない（CHK-02）。
- `kind = 'first'` は `content_rev = 1` のときだけ。

### 2.2 `content_rev_usages`

どの内容に、まだ位置・購入・数えた印が残るか。**あるかないかだけ**を持ち、人数も読者も持たない。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 30 万。分割：しない。保持：使う人がいなくなってから 90 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `source` | `text` | 不可 | 主キーの 3 つ目。`anchor`・`purchase`・`mark` |
| `last_seen_on` | `date` | 不可 | 毎日の集計で見た日 |

- 対応表を作る元の内容（[ADR-0016](../../decisions/0016-direct-maps-from-every-live-revision.md)）は、`anchor` か `purchase` の行がある新しい 50 個。

### 2.3 `revision_maps`

対応表の一覧。区間の列は `revmap` の部分にある。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 50 万/年。分割：しない。保持：元の内容が使われる間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `from_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `to_rev` | `integer` | 不可 | 主キーの 3 つ目 |
| `map_revision` | `integer` | 不可 | 主キーの 4 つ目。表の誤りを直したら 1 上げる |
| `part_sha256` | `bytea` | 不可 | 配る部分。`package_parts` |
| `calc_object` | `bytea` | 不可 | 計算の入力のスナップショットの名前（[ADR-0061](../../decisions/0061-close-order-across-clusters.md)） |
| `segment_count` | `integer` | 不可 | 10 万まで |
| `exact_bp` | `integer` | 不可 | 全文字を 1 点ずつ移したときの割合 |
| `moved_bp` | `integer` | 不可 | — |
| `nearest_bp` | `integer` | 不可 | — |
| `lost_bp` | `integer` | 不可 | — |
| `tool_version` | `text` | 不可 | — |

- `from_rev < to_rev`。逆は同じ表を逆に引く。
- `to_rev = from_rev + 1` の行は、版がある間は消さない（数えたページの引き継ぎに使う）。

### 2.4 `submissions`

入稿の元のファイルの記録。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 10 万＋年 18 万。分割：しない。保持：契約の期間と再ダウンロードの間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `submission_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | `editions` |
| `format` | `text` | 不可 | `epub3`・`epub2`・`docx`・`image_zip` |
| `source_object` | `text` | 不可 | `convert-prod` の保存先の名前 |
| `source_sha256` | `bytea` | 不可 | — |
| `size_bytes` | `bigint` | 不可 | — |
| `received_at` | `timestamptz` | 不可 | — |

### 2.5 `conversion_jobs`

変換のジョブと状態（[book-package-and-conversion.md](../book-package-and-conversion.md) の 6.2 節）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 18 万。分割：しない。保持：2 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `job_id` | `uuid` | 不可 | 主キー |
| `submission_id` | `uuid` | 不可 | — |
| `edition_id` | `uuid` | 不可 | — |
| `content_rev` | `integer` | 可 | 結果が通った時に決まる |
| `campaign_id` | `uuid` | 可 | 作り直しなら `rebuild_campaigns` |
| `state` | `text` | 不可 | `received`・`converting`・`needs_fix`・`awaiting_author`・`sealing`・`sealed`・`failed`・`superseded` |
| `attempt` | `integer` | 不可 | 4 回目で `failed` |
| `lease_token` | `uuid` | 可 | — |
| `lease_until` | `timestamptz` | 可 | — |
| `converter_version` | `text` | 不可 | — |
| `image_profile` | `text` | 不可 | — |
| `analyzer_version` | `text` | 不可 | — |

### 2.6 `conversion_findings`

検査結果。文の一部は持たず、場所だけを書く。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 100 万（想定）。分割：しない。保持：2 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `job_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `finding_no` | `integer` | 不可 | 主キーの 2 つ目 |
| `check_code` | `text` | 不可 | `CHK-01`〜`CHK-15` |
| `severity` | `text` | 不可 | `stop`・`fix_requested`・`notice` |
| `location` | `jsonb` | 不可 | ファイルと位置 |
| `acknowledged_by` | `text` | 可 | 作者の担当者 |
| `acknowledged_at` | `timestamptz` | 可 | — |

### 2.7 `text_ledger_entries`

入稿の文字の帳簿（[ADR-0024](../../decisions/0024-book-ir-and-dropped-text-ledger.md)）。数だけを持つ。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 200 万。分割：しない。保持：内容がある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `job_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `kind` | `text` | 不可 | 主キーの 2 つ目。`kept`・`moved`・`dropped` |
| `reason_code` | `text` | 不可 | 主キーの 3 つ目。`kept` では空の文字 |
| `char_count` | `integer` | 不可 | — |

- 仕事ごとの和が、`source-text` の数と一致する（CHK-01）。

### 2.8 `builds`

変換と暗号化の 1 回の結果。マニフェスト 1 つに当たる。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 25 万。分割：しない。保持：次の作り直しから 90 日。今のものは消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `build_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | — |
| `content_rev` | `integer` | 不可 | — |
| `package_kind` | `text` | 不可 | `book`・`sample` |
| `sample_rev` | `integer` | 可 | `sample` のときだけ |
| `package_format` | `integer` | 不可 | 前の形を 24 か月並べる（[ADR-0031](../../decisions/0031-old-app-versions-and-local-books.md)） |
| `converter_version` | `text` | 不可 | — |
| `image_profile` | `text` | 不可 | — |
| `analyzer_version` | `text` | 不可 | — |
| `font_set_version` | `text` | 不可 | 検査に使った書体 |
| `key_gen` | `integer` | 可 | 本の鍵の世代。`sample` では空 |
| `speech_rev` | `integer` | 不可 | 0 は一覧なし |
| `transcript_rev` | `integer` | 不可 | — |
| `canonical_sha256` | `bytea` | 不可 | `content_revisions` と同じでなければ書けない |
| `manifest_sha256` | `bytea` | 不可 | マニフェストのバイト列 |
| `osaka_ready_at` | `timestamptz` | 可 | マニフェストのすべての部分と本の鍵が大阪にそろった時刻 |
| `state` | `text` | 不可 | `sealed`・`current`・`previous`・`retired` |
| `expires_at` | `timestamptz` | 可 | — |

- `(edition_id, content_rev, package_kind, package_format)` ごとに `current` は 1 つ。
- `osaka_ready_at` が空の行を `current` にできない（CHECK。[ADR-0076](../../decisions/0076-osaka-standby-and-publish-after-copy.md)）。

### 2.9 `package_parts`

S3 の部分 1 つ。**ラップした部分鍵を持たない**（N7）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 2,600 万。分割：`edition_id` のハッシュで 16。保持：指す `build_parts` がなくなってから 7 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `part_sha256` | `bytea` | 不可 | 主キーの 1 つ目。配るバイト列の SHA-256。部分の名前 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `kind` | `text` | 不可 | `pos_table`・`nav`・`text`・`image`・`search`・`words`・`speech`・`transcript`・`revmap` |
| `sealed` | `boolean` | 不可 | 試し読みの部分は偽 |
| `size_bytes` | `integer` | 不可 | — |
| `plain_sha256` | `bytea` | 不可 | 外に出さない。変わらない部分を見つけるためだけに使う |

- 部分を版をまたいで使い回さない。`(edition_id, plain_sha256, sealed)` に索引。

### 2.10 `build_parts`

マニフェストに載る部分の並び。マニフェストのコピーで、食い違えばマニフェストが正しい。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 3,000 万。分割：`build_id` のハッシュで 16。保持：`builds` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `build_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `ordinal` | `integer` | 不可 | 主キーの 2 つ目 |
| `part_sha256` | `bytea` | 不可 | — |
| `chapter_id` | `integer` | 可 | — |
| `variant` | `text` | 可 | `phone`・`tablet`・`epaper`・`low` |
| `from_rev` | `integer` | 可 | `revmap` のときだけ |

### 2.11 `rebuild_campaigns`

変換の修正の広げ方（DT-BUILD）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 数十。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `campaign_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `BLD-1`〜`BLD-5` |
| `stage` | `text` | 不可 | `sample`・`new_only`・`one_percent`・`all`・`stopped` |
| `rate_per_min` | `integer` | 不可 | — |
| `stopped_reason` | `text` | 可 | — |
| `started_at` | `timestamptz` | 不可 | — |

- 段階を進める承認は `approvals`（`subject_type = 'rebuild_campaign'`）。

### 2.12 `fixed_pages`

固定レイアウトの 1 ページと、見開きの印。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 720 万。分割：しない。保持：内容がある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `block_id` | `bigint` | 不可 | 主キーの 3 つ目 |
| `ordinal` | `integer` | 不可 | — |
| `spread_mark` | `text` | 不可 | `left`・`right`・`center`・`none` |
| `mark_source` | `text` | 不可 | `submitted`・`suggested`・`author` |
| `confirmed_at` | `timestamptz` | 可 | 作者が確認した時刻 |
| `source_width` | `integer` | 不可 | — |
| `source_height` | `integer` | 不可 | — |
| `image_class` | `text` | 不可 | — |

- 見開きの組（`spread_groups`）は表ではなく、`pos-table` の部分の中にある。

## 3. 部分鍵をどこに置くか

ラップした部分鍵の正本は、**署名したマニフェストの中だけ**である（[ADR-0026](../../decisions/0026-package-parts-manifest-and-part-keys.md)）。`package_parts` には持たない。

1. `package-sealer` が、前の改訂と平文が同じ部分を `(edition_id, plain_sha256, sealed)` で見つける。
2. 前の `builds` のマニフェストを読み、前の本の鍵で部分鍵を開く。
3. 新しい本の鍵でラップし直し、新しいマニフェストにだけ書く。暗号文は使い回す。

- 表に 2 つ目のコピーを置くと、再ラップのたびに 2 か所を直すことになり、本の鍵が漏れたときに替える場所も増える。
- 本の鍵が漏れた版では、この使い回しをしない。すべての部分を暗号化し直す（[book-key-leak.md](../../runbooks/book-key-leak.md)）。
