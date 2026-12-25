# Data model: ジャーナルとバッファキャッシュ

ジャーナルの区画の内部構造（記述のブロック、コミットブロック、記録のブロック）と、カーネル内のジャーナルの状態、解放の保留、バッファキャッシュのバッファを書く。ディスクのほかの区画は [on-disk-filesystem.md](on-disk-filesystem.md)、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [filesystem.md](../filesystem.md) の 6・7 節、決定は [ADR-0071](../../decisions/0071-journal-format-and-commit-protocol.md)（形とコミットの順序）と [ADR-0073](../../decisions/0073-mount-time-replay-and-read-only-fallback.md)（再生）。
- 記述とコミットブロックのバイトの位置とマジックナンバーは、この工程の**案**である。コミットブロックのチェックサムをブロックの末尾に置くのは、途中まで書かれたコミットブロック（後ろは前の 0 のまま）を、自分の CRC32C で必ず弾くためである（PROP-FS-004）。

## 1. ER 図

```mermaid
erDiagram
    superblock ||--|| journal_area : "journal_start and journal_len"
    journal_area ||--o| journal_descriptor : "block 0"
    journal_area ||--o| journal_commit : "block 1, zero when empty"
    journal_descriptor ||--|{ journal_record : "n records, blocks 2 to n+1"
    journal_record }o--|| metadata_block : "copy of target"
    journal_state ||--o{ buffer : "logged and data lists"
    journal_state ||--o{ deferred_free : "held until step 6"
    buffer ||--o| buffer : "shadow copy (nullable)"

    journal_descriptor {
        u32 magic
        u64 txn
        u32 n
        u32_array targets "up to 1016"
    }
    journal_commit {
        u32 magic
        u64 txn
        u32 n
        u32 body_crc
        u32 self_crc
    }
    journal_record {
        bytes copy "4096"
    }
    journal_state {
        u64 txn PK
        u32 logged
        u32 reserved
        u32 ops_running
        u64 durable_txn
        text phase
    }
    buffer {
        u32 block_no PK
        text state
        u32 refcount
    }
    deferred_free {
        text kind
        u32 number
        u64 txn FK
    }
    superblock {
        u64 last_txn
    }
    journal_area {
        u32 start
        u32 len
    }
    metadata_block {
        u32 block_no PK
    }
```

- `journal_area ||--o| journal_commit`：コミットブロックが 0（手順 6 の後）なら、再生するトランザクションはない。

## 2. ジャーナルの区画の並び

| ジャーナルの中の位置 | 中身 | 256 MiB の例のディスクの番号 |
| --- | --- | --- |
| 0 | 記述のブロック | 2 |
| 1 | コミットブロック | 3 |
| 2〜(2 + n − 1) | 記録のブロック | 4〜 |
| 残り | 使わない（中身は意味を持たない） | 〜1025 |

- 区画の先頭は、形式のバージョン 1 ではいつもディスクの 2 である。起動のとき、スーパーブロックを読む前に記述とコミットブロックを調べるためである（[filesystem.md](../filesystem.md) の 7.4 節、[ADR-0073](../../decisions/0073-mount-time-replay-and-read-only-fallback.md) の 2026-12-23 の注記）。

- 1 つのトランザクションの記録の数 n の上限 `cap` は min(1016, `journal_len` − 2)。コミットのきっかけ（3/4）と `begin_op` の待ちの判定もこの値から計算する（D-7、[ADR-0071](../../decisions/0071-journal-format-and-commit-protocol.md) の 2026-12-23 の注記）。`journal_len` が 256 なら 254 と 190、1018 以上なら 1016 と 762。

## 3. 表

### 3.1 `JournalDescriptor`

ジャーナルの 0 番目のブロック。4096 バイト。自分のチェックサムを持たず、コミットブロックの `body_crc` で守る（ADR-0070 の「記述のブロックに CRC32C」は、コミットブロックが記述のブロックごと検査することで満たす）。永続。定義元：[filesystem.md](../filesystem.md) の 7.1 節、ADR-0071。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0x000 | `magic` | `u32` | `0x4353_444A`（ASCII の `J` `D` `S` `C`）。**案** |
| 0x004 | （予約） | `u32` | 0 |
| 0x008 | `txn` | `u64` | トランザクションの番号 |
| 0x010 | `n` | `u32` | 記録したブロックの数（1〜`cap`。外なら DT-FS-001 の 10 行目） |
| 0x014 | （予約） | `[u8; 12]` | 0 |
| 0x020 | `targets` | `[u32; 1016]` | 本来の場所のブロックの番号。i 番目が記録のブロック i の行き先。n 個より後は 0 |

制約：

- `targets` は、スーパーブロック（1）を必ず 1 つ含む（`last_txn`・`state`・`orphan_head`・空きの数）。ほかは、メタデータの区画（inode の空きビットマップ・データの空きビットマップ・inode の表）か、ディレクトリ・間接ブロック（データの区画）を指す。
- 同じ番号は 1 つのトランザクションに 1 回（DT-FS-002 の 4 行目の吸収）。
- 違えば、DT-FS-001 の 10 行目（再生せず読み出し専用）：1 がない、同じ番号が 2 回ある、予約のブロック 0・ジャーナルの区画・ディスクの外を指す。

### 3.2 `JournalCommit`

ジャーナルの 1 番目のブロック。4096 バイト。手順 3 で書き、手順 6 ですべて 0 に上書きする。永続。定義元：[filesystem.md](../filesystem.md) の 7.1・7.2 節、ADR-0071。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0x000 | `magic` | `u32` | `0x544D_434A`（ASCII の `J` `C` `M` `T`）。**案** |
| 0x004 | （予約） | `u32` | 0 |
| 0x008 | `txn` | `u64` | トランザクションの番号。記述のブロックと同じ |
| 0x010 | `n` | `u32` | 記述のブロックと同じ |
| 0x014 | `body_crc` | `u32` | CRC32C。記述のブロック（4096 バイト）と記録のブロック n 個をこの順につないだすべて |
| 0x018 | （予約） | — | 0 |
| 0xFFC | `self_crc` | `u32` | CRC32C。0x000〜0xFFB のすべて |

有効の条件（すべてが成り立つときだけ再生する）：`magic` が合う、`self_crc` が合う、`txn` と `n` が記述のブロックと同じ、`body_crc` が合う。`magic` か `self_crc` が合わなければ「ない」（コミットの途中で切れたか、空にした後。DT-FS-001 の 6 行目。すべて 0 なら記録を出さない）。この 2 つが合うのに、残りが合わなければ「壊れている」（同じ表の 10 行目）。

### 3.3 記録のブロック

ジャーナルの 2 番目から n 個。本来の場所のブロック（`targets[i]`）の、トランザクションをコミットした時点のスナップショットの 4096 バイトすべて。チェックサムはコミットブロックの `body_crc`。永続（次のトランザクションのコミットで上書きされる）。

### 3.4 `JournalState`

カーネル内のジャーナルの状態。マウントしたファイルシステムごとに 1 つ（S1 はルートの 1 つ）。`journal` のスピンロック（順位 300）で守る。揮発。定義元：[filesystem.md](../filesystem.md) の 7.2 節、ADR-0071。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `txn` | `u64` | 今受け付けているトランザクションの番号（= スーパーブロックの `last_txn` + 1 から） |
| `durable_txn` | `u64` | 手順 4 が終わった最後のトランザクションの番号。`fsync` は、変更の入った一番新しいトランザクションがこの番号以下になるまで眠る（[filesystem.md](../filesystem.md) の 7.2 節） |
| `logged` | `u32` | 現在のトランザクションに入ったメタデータのブロックの数。最初の操作でスーパーブロックが入るので、操作があれば 1 以上 |
| `reserved` | `u32` | 走っている操作の予約の和（1 操作 32） |
| `ops_running` | `u32` | `begin_op` から `end_op` までの操作の数 |
| `first_op_at` | `u64`（`CNTVCT_EL0`） | 現在のトランザクションの最初の操作時刻。5 秒のきっかけに使う |
| `phase` | 列挙 | `Open`（受け付ける）・`Draining`（新しい操作を止め、走っている操作を待つ）・`Committing`（手順 1〜4）・`Checkpointing`（手順 5〜6）・`Failed`（書き込みかフラッシュのエラーで読み出し専用にした。次にマウントするまで戻らない。`durable_txn` より新しい変更を待つ `fsync` は `EIO`） |
| `logged_list` | バッファへの参照の並び | `Logged` のバッファ（上限 = 2 節の n の上限） |
| `data_list` | バッファへの参照の並び | `DirtyData` のバッファ（手順 1 で先に書く） |
| `deferred` | `DeferredFree` の並び | 解放の保留 |
| `commit_waiters` | 待機チャネル | `fsync` と、予約が足りない `begin_op` が眠る |

制約：`logged` + `reserved` ≤ `cap`（超えるなら `begin_op` は確定まで眠る）。追い出せないバッファの数 + `ops_running` × 48（案）≤ バッファの数（同じく眠る。[filesystem.md](../filesystem.md) の 7.2 節）。コミットのきっかけは `logged` > `cap` × 3/4（1016 なら 762、254 なら 190）・`first_op_at` から 5 秒・`fsync` 系・バッファの空きの不足の早いほう。次のトランザクションのコミットは、前のトランザクションの手順 6 の後。

### 3.5 `DeferredFree`

トランザクションで解放したブロックと inode の保留。空きビットマップのビットは解放したトランザクションの中で 0 にし、割り当ての側がこの並びを見て、そのトランザクションの手順 6 の後まで使い回さない（PROP-FS-009）。揮発（電源断で失っても、空きビットマップはコミットしたトランザクションの内容のままなので、漏れも二重割り当ても起きない）。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `kind` | 列挙 | `Block`・`Inode` |
| `number` | `u32` | ブロックか inode の番号 |
| `txn` | `u64` | 解放したトランザクションの番号 |

数：1 つのトランザクションで、切り詰めの 256 ブロック単位が並ぶ程度。上限はジャーナルの n の上限で抑えられる空きビットマップの変更量による（未計測）。

### 3.6 `Buffer`

バッファキャッシュの 1 つのバッファ。中身は 4 KiB のページ（バディから）、ヘッダーはヒープ。各バッファはスリープロック（`buffer`、順位 130）、索引（番号 → バッファ）は `bcache` のスピンロック（順位 310）。揮発。定義元：[filesystem.md](../filesystem.md) の 6 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `block_no` | `u32` | ディスクのブロックの番号 |
| `state` | 列挙 | `Invalid`・`Clean`・`DirtyData`・`Logged`・`Committing`・`Checkpointing`。遷移は DT-FS-002 の 11 行だけ（PROP-FS-007） |
| `refcount` | `u32` | 使っている者の数。0 で LRU の末尾に入り、`Clean` なら追い出せる |
| `data` | 4 KiB のページ | ブロックのコピー |
| `shadow` | 4 KiB のページ（NULL 可） | `Committing`・`Checkpointing` の間に次のトランザクションが変えた分のコピー（DT-FS-002 の 6・8 行）。ある間は、読むのも変えるのもこちら |
| `lru` | 前後の参照 | 追い出しの順 |
| `kind` | 列挙 | `Meta`・`Data`。型 `MetaBuf`・`DataBuf` を作るときに、何のブロックかで決める。`Data` は通常のファイルの中身だけ（`log_write` と `write_data` の取り違えを型で止める）。以前は `region` の名前で、番号の区画で決めていた。ディレクトリと間接ブロックもデータの区画にあるので、2026-12-23 に改めた |

数：メモリの 1/64 を目安に、下限 512（2 MiB）・上限 16384（64 MiB）。128 MiB の VM で 512、512 MiB で 2048（[filesystem.md](../filesystem.md) の 6.3 節）。`Logged`・`Committing`・`Checkpointing`・`DirtyData` は追い出さない。

## 4. 例：`fsync` のトランザクション 41 の中身

[filesystem.md](../filesystem.md) の 8 節の例（`/a.txt` を作り 10000 バイト書いて `fsync`）をこの形で書く。

| ブロック | 項目 |
| --- | --- |
| 記述（ディスクの 2） | `magic` = `0x4353_444A`、`txn` = 41、`n` = 5、`targets` = [1, 1026, 1027, 1029, 2053, 0, …] |
| 記録（ディスクの 4〜8） | 1（スーパーブロック。`last_txn` = 41、`free_inodes` を −1、`free_blocks` を −3）、1026（inode の空きビットマップ、ビット 12 を 1）、1027（データの空きビットマップ、ビット 2100〜2102 を 1）、1029（inode 1 と 12）、2053（ルートのディレクトリの項目 `a.txt` → 12） |
| 確定（ディスクの 3） | `txn` = 41、`n` = 5、`body_crc` = 記述と記録 5 つの CRC32C、`self_crc` |

> 2026-12-23 の注記：以前の例は、スーパーブロックを記録に入れず、`last_txn` を次のトランザクションで書くとしていた。空きの数も変わるので、そのまま再生すると簡易検査の 1 に落ちる。
