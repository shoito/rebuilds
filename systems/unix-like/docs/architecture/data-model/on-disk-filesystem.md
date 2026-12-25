# Data model: ディスク上のファイルシステム

自前のファイルシステムのディスク上の形式。区画の並び、スーパーブロック、空きビットマップ 2 つ、inode、ディレクトリの項目、間接ブロック、孤児リスト、読み込みのときの検査の上限を書く。ジャーナルの区画の内部構造は [journal.md](journal.md) にある。規約（エンディアン、チェックサム、バージョン）は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [filesystem.md](../filesystem.md) の 5・7 節、決定は [ADR-0070](../../decisions/0070-on-disk-layout-and-format-version.md)（形とバージョン）と [ADR-0072](../../decisions/0072-orphan-list-and-chunked-truncation.md)（孤児リスト）。**バイトの位置とマジックナンバーの正本はこのファイル**である（ADR-0070 が工程 4 に預けた）。
- 位置とマジックナンバーは、この工程の**案**である（「案」と書いた行）。`fs-journal-poc` で形の crate を作るときに確認し、変えるならここを直す。
- どの構造も、カーネル・ホストの `mkfs`・`fsck`・電源断の注入の試験が、同じ形の crate（`no_std`、`#![forbid(unsafe_code)]`）で読み書きする。読むときは `from_le_bytes` で項目ごとに取り出し、構造体をバイト列へ直接重ねない（[ADR-0121](../../decisions/0121-untrusted-input-parser-contract.md)）。そのため 8 バイトの境界に揃わない項目（inode の時刻）があってよい。

## 1. ER 図

ディスク上の構造と、互いを指す番号の関係。線の名前は、どの項目が指すかを表す。

```mermaid
erDiagram
    superblock ||--|| inode_bitmap : "inode_bitmap_start"
    superblock ||--|| data_bitmap : "data_bitmap_start"
    superblock ||--|{ inode : "inode_table_start"
    superblock ||--o| inode : "orphan_head (nullable)"
    inode ||--o| inode : "orphan_next (nullable)"
    inode ||--o{ data_block : "direct 0-11"
    inode ||--o| indirect_block : "single and double indirect"
    indirect_block ||--o{ indirect_block : "double to single"
    indirect_block ||--o{ data_block : "block numbers"
    data_block ||--o{ dir_entry : "directory data"
    dir_entry }o--|| inode : "names"

    superblock {
        u32 magic
        u32 format_version
        u32 feature_incompat
        u32 block_count
        u32 inode_count
        u32 orphan_head FK
        u64 last_txn
        u32 checksum
    }
    inode {
        u32 ino PK "slot index, not stored"
        u16 kind
        u16 mode
        u32 links
        u64 size
        u32 flags
        u32 orphan_next FK
        u64 truncate_target
        u32 checksum
    }
    dir_entry {
        u32 ino FK
        u16 rec_len
        u8 name_len
        u8 kind
        bytes name
    }
    indirect_block {
        u32_array entries "1024 block numbers"
    }
    data_block {
        u32 block_no PK
    }
    inode_bitmap {
        bits used "bit n = inode n"
    }
    data_bitmap {
        bits used "bit n = block n"
    }
```

- `superblock ||--|{ inode`：inode の表は `inode_count` 個の枠を持ち、枠 0 は使わない（2.3 節）。ルートの inode 1 は `mkfs` が必ず作るので 1 以上。
- `superblock ||--o| inode : orphan_head`：0 は一覧が空。

## 2. 区画の並び

先頭から、予約、スーパーブロック、ジャーナル、inode の空きビットマップ、データの空きビットマップ、inode の表、データの区画の順（[ADR-0008](../../decisions/0008-own-filesystem-with-metadata-journal.md)）。位置と長さはスーパーブロックに書き、カーネルは毎回スーパーブロックから計算する（決め打ちしない）。

| 区画 | 大きさ | 256 MiB の例（65536 ブロック） | 64 MiB の例（基本のイメージ） | 16 MiB の例（電源断の注入） |
| --- | --- | --- | --- | --- |
| 予約 | 1 ブロック（0 で埋める） | 0 | 0 | 0 |
| スーパーブロック | 1 ブロック | 1 | 1 | 1 |
| ジャーナル | 既定 1024（`mkfs` で 256〜8192） | 2〜1025 | 2〜1025 | 2〜257（256） |
| inode の空きビットマップ | ⌈`inode_count` / 32768⌉ | 1026 | 1026 | 258 |
| データの空きビットマップ | ⌈`block_count` / 32768⌉ | 1027〜1028 | 1027 | 259 |
| inode の表 | `inode_count` × 256 / 4096 | 1029〜2052 | 1028〜1283 | 260〜323 |
| データの区画 | 残り | 2053〜65535 | 1284〜16383 | 324〜4095 |

- 256 MiB の例は [filesystem.md](../filesystem.md) の 5.1 節、64 MiB の例は [userland-and-libc.md](../userland-and-libc.md) の 6.3 節（inode 4096 個、inode の表 256 ブロック）、16 MiB の例は [conformance-and-testing.md](../conformance-and-testing.md) の 7.3 節（4096 ブロック、ジャーナル 256、inode 1024 個）から計算した。
- 16 MiB の例のジャーナル 256 ブロックでは、1 つのトランザクションの上限は 254 ブロックになる（[journal.md](journal.md) の 2 節の `cap`。D-7）。

## 3. 表

### 3.1 `Superblock`

ディスクのブロック 1 に 1 つ。4096 バイト。どのトランザクションの記録にもコピーが入る。マウントするときは、先にジャーナルを調べ、有効なトランザクションがあれば記録の中のコピーを、なければブロック 1 を読む。DT-FS-001 の 1〜3・8・9 行（[filesystem.md](../filesystem.md) の 7.4 節）は、そのコピーの項目だけで決まる。永続。定義元：[filesystem.md](../filesystem.md) の 5.2 節、ADR-0070、ADR-0072。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0x000 | `magic` | `u32` | `0x5346_534F`（バイトの並びは ASCII の `O` `S` `F` `S`）。**案**。本家の名前を含まない一般の語 |
| 0x004 | `format_version` | `u32` | 形式のバージョン。S1 は 1（**案**）。知らない値ならマウントしない |
| 0x008 | `feature_incompat` | `u32` | 互換でない機能フラグ。S1 は 0。知らないビットがあればマウントしない |
| 0x00C | `feature_ro_compat` | `u32` | 読み出しだけなら互換の機能フラグ。S1 は 0。知らないビットがあれば読み出し専用 |
| 0x010 | `feature_compat` | `u32` | 互換の機能フラグ。S1 は 0。知らないビットは無視 |
| 0x014 | `block_size` | `u32` | 4096 固定。ほかの値ならマウントしない（DT-FS-001 の 3 行目として扱う） |
| 0x018 | `block_count` | `u32` | ディスクのブロックの数（256 MiB で 65536） |
| 0x01C | `inode_count` | `u32` | inode の表の枠の数（256 MiB で 16384。使える番号は 1〜16383） |
| 0x020 | `journal_start`、`journal_len` | `u32`×2 | ジャーナルの区画（2、1024）。`journal_start` は、形式のバージョン 1 ではいつも 2。違うか、`journal_len` が 256 より小さければマウントしない（DT-FS-001 の 3 行目） |
| 0x028 | `inode_bitmap_start`、`inode_bitmap_len` | `u32`×2 | inode の空きビットマップ（1026、1） |
| 0x030 | `data_bitmap_start`、`data_bitmap_len` | `u32`×2 | データの空きビットマップ（1027、2） |
| 0x038 | `inode_table_start`、`inode_table_len` | `u32`×2 | inode の表（1029、1024） |
| 0x040 | `data_start`、`data_len` | `u32`×2 | データの区画（2053、63483） |
| 0x048 | `free_blocks` | `u32` | 空きのブロックの数。簡易検査の 1 で空きビットマップと比べる |
| 0x04C | `free_inodes` | `u32` | 空きの inode の数。同上 |
| 0x050 | `state` | `u16` | 1 = `clean`、2 = `mounted`、3 = `error`（値は**案**） |
| 0x052 | （予約） | `u16` | 0 |
| 0x054 | `orphan_head` | `u32` | 孤児リストの先頭の inode の番号。0 は空 |
| 0x058 | `last_txn` | `u64` | 最後にコミットしたトランザクションの番号。どのトランザクションも、自分の番号を書いて記録に入れる。次のトランザクションは +1 から |
| 0x060 | `fs_id` | `[u8; 16]` | ファイルシステムの ID。再現できるイメージでは一覧と中身の SHA-256 の先頭 16 バイト（[ADR-0132](../../decisions/0132-disk-image-manifest-and-reproducible-build.md)） |
| 0x070 | （予約） | — | 0 で埋める。項目を追加するときは互換の機能フラグと組で使う |
| 0xFFC | `checksum` | `u32` | CRC32C。0x000〜0xFFB のすべて |

制約：

- 区画は重ならず、並びの順で、`data_start + data_len = block_count`。違えば DT-FS-001 の 3 行目（`fs: bad geometry`）。
- `inode_bitmap_len` = ⌈`inode_count` / 32768⌉、`data_bitmap_len` = ⌈`block_count` / 32768⌉、`inode_table_len` = `inode_count` / 16（`inode_count` は 16 の倍数）。
- `free_blocks` ≤ `data_len`、`free_inodes` ≤ `inode_count` − 1。
- `state` はトランザクションの中で書く（読み書きでマウントしたら `mounted`、きれいに外すと `clean`、動いている間の破損で `error`。ADR-0073）。例外はホストの `fsck --repair` で、全体の検査が通った後に `error` を `clean` に戻す。
- 大きさの上限：`block_count` は 2^32 − 1 まで（16 TiB 弱。[filesystem.md](../filesystem.md) の 10 節）。

### 3.2 inode の空きビットマップ・データの空きビットマップ

ビットの並び。1 = 使っている、0 = 空き。ビット n はバイト n / 8 の、下位から n mod 8 番目（LSB が先。**案**）。永続。定義元：[filesystem.md](../filesystem.md) の 5.1 節。

| 表 | ビット n の意味 | 数 | 決まって 1 のビット |
| --- | --- | --- | --- |
| inode の空きビットマップ | inode の番号 n | `inode_count` ビット（256 MiB で 16384） | ビット 0（番号 0 は「ない」）、ビット 1（ルート） |
| データの空きビットマップ | ディスクのブロック n（区画を問わずすべて） | `block_count` ビット（256 MiB で 65536） | ブロック 0〜`data_start` − 1（管理の区画） |

- 表の最後のブロックの、数を超えた分のビットは 1 にする（使えない番号を空きと数えない）。
- 解放したビットは、解放したトランザクションの中で 0 にする。そのトランザクションのコミット手順の 6 が終わるまで使い回さないことは、メモリの保留（[journal.md](journal.md) の `DeferredFree`）だけで守る（PROP-FS-009）。ビットを後から戻す形だと、手順の 6 と次の確定の間の電源断で 1 のまま残り、簡易検査に落ちる（2026-12-23 に決めた。DOC-084）。

### 3.3 `DiskInode`

inode の表の中の 256 バイトの枠。inode の番号 n の枠は、inode の表の先頭から n × 256 バイト目（ブロック `inode_table_start` + n / 16 の、(n mod 16) × 256 バイト目）。枠 0 は使わない（0 は「ない」を表す番号のため）。永続。定義元：[filesystem.md](../filesystem.md) の 5.3 節、ADR-0070、ADR-0072。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0x00 | `kind` | `u16` | 0 = 空き、1 = 通常のファイル、2 = ディレクトリ、3 = シンボリックリンク、4 = FIFO（予約）、5 = 装置（予約）。値は**案** |
| 0x02 | `mode` | `u16` | 権限のビット 12 個（set-user-ID・set-group-ID・sticky と rwx×3）。`stat` の `st_mode` の下位 12 ビットと同じ並び |
| 0x04 | `links` | `u32` | リンクの数。ディレクトリは親の項目、自分の `.`、子の `..` を含む。上限 65000 |
| 0x08 | `uid` | `u32` | 持ち主 |
| 0x0C | `gid` | `u32` | グループ |
| 0x10 | `size` | `u64` | バイトの大きさ |
| 0x18 | `atime_sec`、`atime_nsec` | `i64`、`u32` | 最後の読み（relatime の規則。[ADR-0074](../../decisions/0074-vfs-objects-mounts-and-pipes.md)） |
| 0x24 | `mtime_sec`、`mtime_nsec` | `i64`、`u32` | 中身の変更 |
| 0x30 | `ctime_sec`、`ctime_nsec` | `i64`、`u32` | inode の変更 |
| 0x3C | `generation` | `u32` | 枠を使い回すたびに +1 |
| 0x40 | `flags` | `u32` | ビット 0 = 孤児リストにいる、ビット 1 = 切り詰め中（**案**）。ほかは 0 |
| 0x44 | `orphan_next` | `u32` | 孤児リストの次の inode。0 は終わり |
| 0x48 | `direct` | `[u32; 12]` | 直接のブロック。0 は割り当てていない |
| 0x78 | `single_indirect` | `u32` | 一重の間接ブロック。0 はない |
| 0x7C | `double_indirect` | `u32` | 二重の間接ブロック。0 はない |
| 0x80 | `truncate_target` | `u64` | 切り詰めの目標の大きさ。`flags` のビット 1 が立っているときだけ意味を持つ（ADR-0072。D-5） |
| 0x88 | （予約） | — | 0 で埋める |
| 0xFC | `checksum` | `u32` | CRC32C。0x00〜0xFB のすべて |

制約：

- `kind` = 0 ⇔ inode の空きビットマップのビットが 0（簡易検査の 2）。
- シンボリックリンク（3）の行き先は、中身のブロック `direct[0]` に置き、`size` をその長さにする。NUL は書かない。`PATH_MAX` − 1（4095）バイトまでなので、1 ブロックに収まる。`size` が 1〜4095 でなければ、下の番号の範囲外と同じに扱う。このブロックは `MetaBuf` としてトランザクションの記録に入れる（2026-12-23 に決めた。DOC-224）。
- `kind` が予約の値（4・5）の inode は、S1 のカーネルは作らない。読んだら `EIO` にせず、種類として `stat` で返す（[filesystem.md](../filesystem.md) の 14 節）。
- `size` ≤ (12 + 1024 + 1024 × 1024) × 4096。超える書き込みは `EFBIG`。
- 「大きさまでのすべてのブロックを持つ」：⌈`size` / 4096⌉ 個の論理のブロックが、すべて 0 でない番号を持つ（ADR-0072。どのトランザクションの後でも成り立つ）。
- `flags` のビット 0 が立つ ⇔ 孤児リストのチェーンにいる。
- 番号の範囲：`direct`・間接・`orphan_next` の値は、0 か、データの区画の中（`orphan_next` は 1〜`inode_count` − 1）。外なら `EIO` と `error`（ADR-0073）。

### 3.4 `DirEntry`

ディレクトリのデータのブロックの中の、長さの変わる項目。項目はブロックをまたがない。永続。定義元：[filesystem.md](../filesystem.md) の 5.4 節、ADR-0070。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0 | `ino` | `u32` | inode の番号。0 は空いた項目 |
| 4 | `rec_len` | `u16` | 次の項目までのバイト。4 の倍数 |
| 6 | `name_len` | `u8` | 名前の長さ（1〜255） |
| 7 | `kind` | `u8` | inode の `kind` と同じ値（**案**）。`getdents64` の `d_type` へは境界の関数で変換する |
| 8 | `name` | `[u8; name_len]` | 名前。NUL で終わらない。`/` と NUL を含まない |

制約：

- 8 + `name_len` ≤ `rec_len`、`rec_len` mod 4 = 0、1 つのブロックの項目の `rec_len` の和 = 4096。
- 各ディレクトリの最初のブロックの先頭は `.`（自分）、次は `..`（親。ルートでは自分）。
- 空いたブロックは、`ino` = 0、`rec_len` = 4096 の項目 1 つ。
- `getdents64` のオフセット = ブロックの番号 × 4096 + ブロック内の位置。
- 同じディレクトリに同じ名前は 1 つ（作るときに線形に探して確認する）。

### 3.5 間接ブロック

`u32` の番号を 1024 個並べたブロック。一重の間接はデータのブロックを、二重の間接は一重の間接ブロックを指す。0 は割り当てていない。チェックサムを持たない（ADR-0070。データとディレクトリのブロックと同じ）。永続。

| 論理のブロック | 置き場所 |
| --- | --- |
| 0〜11 | `direct[0..12]` |
| 12〜1035 | `single_indirect` の 1024 個 |
| 1036〜1,049,611 | `double_indirect` の i 番目の一重の間接の j 番目（論理 = 1036 + i × 1024 + j） |

### 3.6 孤児リスト

スーパーブロックの `orphan_head` から、inode の `orphan_next` でつなぐ片方向のチェーン。新しい孤児は先頭に追加する。出し入れは、それを起こした操作と同じトランザクションで書く（ADR-0072）。

| 場面 | 書く項目 |
| --- | --- |
| `unlink`・`rename` の上書きでリンクの数が 0（開かれているかに関わらない） | inode：`flags` のビット 0、`orphan_next` = 前の先頭。スーパーブロック：`orphan_head` = この inode |
| 切り詰めを始める（リンクの数が 0 で、誰も開いていない。大きな `ftruncate`） | inode：`flags` のビット 1、`truncate_target`。大きな `ftruncate` は、このトランザクションで一覧にも追加する |
| 1 つのトランザクションで最大 256 ブロックを後ろから解放 | inode：`size`、`direct`・間接、空きビットマップ |
| 終わり | inode：`flags` を戻し、リンクの数 0 なら `kind` = 0。一覧から外す（前の項目の `orphan_next` か `orphan_head` を書き換える） |

制約：一覧は `inode_count` より短い手数で終わる（簡易検査の 4。ループなら読み出し専用）。リンクの数が 0 で `kind` が 0 でない inode は、どのトランザクションの後でも一覧にいる（以前は、開いていないファイルを一覧に追加せず、名前を消したトランザクションの直後の電源断で、誰も返せない領域が残った）。

### 3.7 読み込みのときの検査の上限

ディスクイメージは信用しない入力である（[security.md](../security.md) の 4.3 節、ADR-0121）。上の制約のうち、読むたびに検査するもの。

| 検査 | 失敗のとき |
| --- | --- |
| スーパーブロックの `magic`・`checksum`・`format_version`・機能フラグ・区画の位置 | マウントしない・読み出し専用（DT-FS-001） |
| inode の `checksum`、`kind` の値、番号の範囲 | その操作は `EIO`、`state` = `error`、読み出し専用 |
| ディレクトリの項目の `rec_len`（4 の倍数、ブロックの中、8 + `name_len` 以上）、`name_len` 1〜255 | 同上 |
| 間接の深さ（二重まで）、番号の範囲 | 同上 |
| ジャーナルのコミットブロックのチェックサム、`n`、`targets` の番号 | 再生しない。自分のチェックサムだけが合うときと、`n` か番号がおかしいときは、読み出し専用（[journal.md](journal.md) の 3.1・3.2 節） |

[security.md](../security.md) の 4.3 節は項目の長さを「8 の倍数」と書いている。ADR-0070 と [filesystem.md](../filesystem.md) の 5.4 節の「4 の倍数」に合わせた（[data-model.md](../data-model.md) の 8 節）。
