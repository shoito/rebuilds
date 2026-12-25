# Data model: 端末内

読む端末の 3 つの保存先と、OS の鍵の保管、メモリを持つ。振る舞いは [reader-app.md](../reader-app.md)、[library-and-sync.md](../library-and-sync.md)、[licensing-and-protection.md](../licensing-and-protection.md)、決定は [ADR-0029](../../decisions/0029-device-storage-by-recoverability.md)。

- 書くのは、その端末のアプリだけである。サーバーは、応答を返すだけで、端末の行を直接変えない。
- どの保存先も、OS のクラウドのコピーと、端末間の移動から外す。
- 運用者は、端末の中を読めない。端末から送る不具合の記録に、題・本文・位置・メモの項目はない。
- 共有端末では、その端末を開ける人が本棚と位置を見られる。隠す設定（`device_hidden`）は、画面に出さないだけである。

## 1. 3 つの保存先

| 保存先 | 失ったら | 書き方 | 量（1 台。想定） |
| --- | --- | --- | --- |
| `user.sqlite` | 送っていない分だけが戻らない | WAL、`synchronous=FULL` | 5〜50 MB |
| `cache.sqlite` | 作り直す | WAL、`synchronous=NORMAL` | 1〜20 MB |
| `parts/<hash>` | 取り直す | 別の名前で書き、ハッシュを確認してから名前を変える | 本の大きさ |

## 2. ER 図

```mermaid
erDiagram
    device_identity ||--o{ licences : "wrapped for"
    library_items ||--o| licences : "opens with"
    library_items ||--o{ reading_positions : "rounds"
    library_items ||--o{ annotations : "marks"
    library_items ||--o{ meter_queue : "loans only"
    annotations ||--o{ outbox : "sent by"
    reading_positions ||--o{ outbox : "sent by"
    library_items ||--o{ part_files : "current build"
    library_items ||--o{ page_breaks : "cache"
    annotations |o--o| recently_removed : "moved to"
    device_identity {
        uuid device_id PK
    }
    library_items {
        uuid edition_id PK
    }
    licences {
        uuid edition_id PK
    }
    reading_positions {
        uuid edition_id PK
        integer read_round PK
    }
    annotations {
        uuid annotation_id PK
        uuid edition_id FK
    }
    meter_queue {
        integer meter_seq PK
        uuid edition_id FK
    }
    outbox {
        uuid op_id PK
    }
    recently_removed {
        uuid annotation_id PK
    }
    page_breaks {
        blob layout_key_hash PK
        integer chapter_id PK
    }
    part_files {
        blob part_sha256 PK
    }
```

`part_files` は表ではなく、`parts/` のファイルである。

## 3. `user.sqlite`

| 表 | 主キー | 主な列 | 保持 |
| --- | --- | --- | --- |
| `library_items` | `edition_id` | `source`、`availability`、`notice_code`、`hidden_at`、`change_seq`。端末だけの列：`current_content_rev`、`previous_content_rev`、`pending_content_rev`、`pending_lost_count`、`build_id`、`previous_build_id`、`image_variant`、`keep_all`、`last_opened_at` | 本棚にある間 |
| `licences` | `edition_id` | `document`（署名したバイト列）、`entry_seq`、`received_at` | 小さい `entry_seq` で上書きしない |
| `reading_positions` | `edition_id`、`read_round` | `last_anchor`、`last_reason`（`read`・`jump`・`listen`）、`last_mono_at`、`last_boot_id`、`last_server_at`、`last_after_at`、`last_device_seq`、`max_anchor`、`max_device_seq`、`change_anchor`（文字の大きさを変える前の位置）。サーバーの応答：`resume_anchor`、`resume_device_id`、`furthest_anchor` | 本棚にある間 |
| `annotations` | `annotation_id` | サーバーの `annotations` と同じ項目、`dirty_fields` | トゥームストーンは、受け付けられるまで |
| `outbox` | `op_id` | `kind`、`payload`、`created_seq`、`mono_at`、`boot_id`、`server_at`、`after_at`、`acked_at` | 受け付けから 24 時間たち、その後に同じ `sync_epoch` の応答を受けるまで |
| `meter_queue` | `meter_seq` | `edition_id`、`content_rev`、`read_date`、`std_page_ranges`、`seconds`、`mode`、`acked_at` | 90 日か 10,000 行まで。受けた分はすぐ消す |
| `recently_removed` | `annotation_id` | メモの全項目、`removed_at` | 30 日 |
| `revision_choices` | `edition_id` | `mode`、`accepted_content_rev`、`change_seq` | 本棚にある間 |
| `device_hidden` | `edition_id` | この端末だけ出さない印。送らない | 外すまで |
| `sync_cursor` | 1 行 | `sync_epoch`、`change_seq` | — |
| `trusted_time` | 1 行 | `server_time`、`mono_at`、`boot_id`、`last_written` | — |
| `device_identity` | 1 行 | `device_id`、2 つの鍵の名前（鍵そのものは OS の保管） | 登録している間 |
| `settings` | `key` | 文字の大きさ、余白、声、辞書パック、電子ペーパーの表示。送らない | — |
| `store_meta` | `key` | `schema_version`、`last_device_seq`、`last_meter_seq` | — |

- `server_at` は、同じ起動の中で同期していたときの、記録した時のサーバーの時刻。`after_at` は、その前に最後に同期した時刻。どちらも記録した時に書く（[library-and-sync.md](../library-and-sync.md) の 4.2 節）。
- `reading_positions` はサーバーと同じ名前にした。端末は自分の行だけを持つので、`device_id` の列はない。
- `mode`（目か耳か）は、サーバーで時間の下限を決めるためだけに送る。サーバーには残さない。
- 位置を書く時は、`reading_positions` と `outbox` を同じトランザクションで書く。位置の `outbox` は本ごとに最新の 1 行だけを残す。

## 4. `cache.sqlite` とファイル

| 保存先 | 鍵 | 中身 | 保持 |
| --- | --- | --- | --- |
| `page_breaks` | `edition_id`、`chapter_id`、`layout_key` のハッシュ | ページの先頭の `pos` の差の列、`engine_version`、`font_set_version`、`last_used_at` | 本ごとに新しい 8 つの `layout_key` |
| `downloads` | `part_sha256` | 取得の途中のバイト数、順番 | 終わるまで |
| `covers` | `cover_sha256` | 表紙の縮小の画像 | 使わない順に消す |
| `parts/<hash>` | ファイル名 | 暗号化した部分 | 現在の内容と、入れ替え前の内容 |
| 辞書パック | `pack_id`、`pack_version` | パックのファイル | 読者が消すまで |

`page_breaks` にあるページの切れ目は、位置ではない。文字の大きさを変えれば別の行になり、消しても失うものはない。

## 5. 端末の OS の保管とメモリ

| 場所 | 中身 |
| --- | --- |
| OS の安全な保管 | 鍵ペア 2 つ（本の鍵を受け取る鍵、端末の資格情報の鍵）。外に取り出せない |
| メモリだけ | 開いた本の鍵と部分鍵、解いた本文、絵にしたページ、検索語、移した先の `pos`、対応の段階 |

## 6. 消したときに端末に残るもの

| 操作 | この端末 | ほかの端末 |
| --- | --- | --- |
| 1 冊の記録を消す | その本の `reading_positions`、未送信の位置と `meter_queue` を消す | 次につながった時に、`reading_states.erased_at` を見て、求めた時刻より前の分を消す |
| すべての記録を消す | 同じことをすべての本に行う。メモは選んだときだけ | `erased_epoch` と `erased_at` を見て、求めた時刻より前の分を消す。メモと未送信のメモは、選んだときだけ |
| 端末を外す・なくした | — | 外された端末は、次につながった時にすべてを消す。つながらない間は残る |
| サインアウト、別の読者のサインイン | すべてを消す。送れない未送信のメモだけを、暗号化して最長 30 日残す（[reader-accounts.md](../reader-accounts.md) の DT-SHARED） | 変わらない |
| 退会（求めてから 7 日後に始まる） | すべてを消す | 同左 |
