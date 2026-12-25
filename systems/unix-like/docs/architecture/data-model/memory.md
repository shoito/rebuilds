# Data model: メモリ

物理のページの情報、カーネルのヒープの大きさの組、アドレス空間と領域の表、ページテーブルの項目のビットの使い方、ASID のビットマップ、空間の配置を書く。物理メモリの地図（起動から受け取る範囲の一覧）は [boot-cpus-and-locks.md](boot-cpus-and-locks.md)、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [memory.md](../memory.md) の 4 節、決定は [ADR-0006](../../decisions/0006-virtual-memory-layout-and-cow.md)、[ADR-0030](../../decisions/0030-buddy-page-allocator-and-page-info.md)（ページの情報）、[ADR-0031](../../decisions/0031-kernel-heap-size-classes-and-fallible-alloc.md)（ヒープ）、[ADR-0032](../../decisions/0032-region-table-and-fault-decision-table.md)（領域の表）、[ADR-0033](../../decisions/0033-asid-pool-allocation.md)（ASID）。
- どれもカーネルのメモリ内の表で、永続しない。

## 1. ER 図

```mermaid
erDiagram
    process ||--|| address_space : "owns"
    address_space ||--|{ region : "sorted by start, up to 1024"
    address_space ||--|| page_table : "root in TTBR0"
    address_space ||--o| asid_slot : "asid (nullable when reclaimed)"
    page_table ||--o{ page_table : "intermediate levels"
    page_table ||--o{ pte : "entries"
    pte }o--|| page_info : "maps physical page"
    page_info ||--o{ heap_slab : "slab base page"
    per_cpu ||--o| asid_slot : "current_asid"

    page_info {
        u32 refcount
        u8 state
        u8 order
        u16 flags
        u32 prev
        u32 next
    }
    region {
        u64 start
        u64 end
        u8 prot
        u8 kind
        bool private
    }
    address_space {
        u64 ttbr0_root
        u16 asid FK
        u64 brk_end
    }
    pte {
        u64 bits
    }
    asid_slot {
        u16 asid PK
        bool used
    }
    heap_slab {
        u16 size_class
        u16 free_count
    }
    process {
        i32 pid PK
    }
    page_table {
        u32 page_no PK
    }
    per_cpu {
        u16 current_asid FK
    }
```

- `pte }o--|| page_info`：リーフの項目と、中間の表を指す項目の両方。ユーザーのリーフの数とカーネルの保持数の和が `refcount`（PROP-MEM-001）。

## 2. 表

### 2.1 `PageInfo`

物理のページ 1 枚に 16 バイト。使えるメモリの先頭に配列で置き、ページの番号（物理アドレス / 4096 − 最初のページの番号）で引く。128 MiB で 32,768 個（512 KiB）、512 MiB で 131,072 個（2 MiB）、2 GiB で 524,288 個（8 MiB）。定義元：[memory.md](../memory.md) の 4.2 節、ADR-0030。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0 | `refcount` | `AtomicU32` | マップしているページテーブルの項目の数 + カーネルの保持数（PROP-MEM-001） |
| 4 | `state` | `u8` | `Free`・`Reserved`・`User`・`PageTable`・`Kernel`。遷移は DT-MEM-002 の 9 行だけ |
| 5 | `order` | `u8` | 空きのときのオーダー、割り当てたときのオーダー（0〜10。先頭のページだけ） |
| 6 | `flags` | `u16` | ヒープの大きさの組の番号など |
| 8 | `prev`、`next` | `u32`×2 | 空きビットマップの前後のページの番号（**案**：番号は 32 ビット、`u32::MAX` が「ない」。32 GiB まで 2^23 ページで足りる） |

制約：

- `refcount` の 0 からの減算は、リリースのビルドでも止める。`Free` の `get`・`put`・`free` は止める（DT-MEM-002-08）。
- `User`・`PageTable` は、割り当ての関数の中で 0 で埋めてから返す（PROP-MEM-003）。
- `User` の `refcount` が 1 から 0 になったら、TLB の消去の完了を待ってから `Free` にする。
- 予備のページ 64 枚（256 KiB）は空きビットマップから外して別のチェーンで持つ。中間の表とジャーナルのコミットだけが使う。16 枚を切ったら `mem.reserve_low` を数える。
- 空きビットマップと予備のチェーンは `page_alloc` のスピンロック（順位 500）。`refcount` はロックの外のアトミック操作（増加 `Relaxed`、減少 `Release` と 0 を見たら `Acquire` の柵。[concurrency-and-smp.md](../concurrency-and-smp.md) の 4.3 節）。

### 2.2 ヒープの大きさの組

組ごとに 1 つの `kheap` のスピンロック（順位 510）。元のページは `state` = `Kernel`、`flags` に組の番号。定義元：[memory.md](../memory.md) の 4.3 節、ADR-0031。

| 組の番号（**案**） | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 大きさ（バイト） | 16 | 32 | 64 | 128 | 256 | 512 | 1024 | 2048 |
| 元のページ 1 枚の数 | 256 | 128 | 64 | 32 | 16 | 8 | 4 | 2 |

- 2048 バイトを超える割り当ては、バディからオーダーに切り上げて取る（5000 バイト → 段 1）。
- すべて空いた元のページは、組ごとに 1 枚だけ残してバディに返す。

### 2.3 `AddressSpace`

プロセスのアドレス空間。プロセスごとに 1 つ。スリープロック `mm`（順位 120）で守る。定義元：[memory.md](../memory.md) の 4.4・4.8 節、ADR-0032、ADR-0033。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `regions` | `Region` の並び（開始のアドレスの順） | 領域の表。正本。1024 個まで（超えたら `mmap` は `ENOMEM`） |
| `root` | 物理アドレス | ページテーブルのルート（TTBR0 に入れる） |
| `asid` | `Option<u16>` | ASID。取り返されたら `None`、次に走るときに取り直す |
| `brk_start`、`brk_end` | `u64` | ヒープの領域の始まりと現在の終わり（**案**。`brk` が返す値の置き場所。[memory.md](../memory.md) の 4.8 節） |
| `mmap_hint` | `u64` | `mmap` の領域で次に探し始めるアドレス（**案**。上から下へ詰める） |

制約：ページテーブルは領域の表のコピー（PROP-MEM-005）。中間の表は `munmap` で返さず、空間の破棄でまとめて返す。

### 2.4 `Region`

1 つの領域。24 バイト程度（**案**）。定義元：[memory.md](../memory.md) の 4.4 節、ADR-0032。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `start`、`end` | `u64` | ページの境界に揃えた [start, end) |
| `prot` | ビットの組 | 読む・書く・実行 |
| `kind` | 列挙 | `Anon`（ヒープ・`mmap`・ELF の BSS とセグメント）、`Stack`、S2 で `File` |
| `private` | `bool` | S1 はすべて `true` |

制約：領域は重ならない。隣り合う同じ形はつなげる。`munmap`・`mprotect` で最大 3 つに割れる。`Stack` は 8 MiB で、下の端にガードページ 1 枚（マップしない。DT-MEM-001-02）。

### 2.5 ページテーブルの項目のビット

AArch64 の段 1 の変換の、4 KiB の粒度、48 ビットのアドレス。ビットの位置は Arm のアーキテクチャの手引きの段 1 の記述子の形による（**未検証**。手引きで確認する）。定義元：[memory.md](../memory.md) の 4.1・4.4 節、[boot-and-platform.md](../boot-and-platform.md) の 4.3 節、[security.md](../security.md) の 4.2 節。

| ビット | 名前 | ユーザーのリーフ | カーネルのリーフ | 意味 |
| --- | --- | --- | --- | --- |
| 0 | 有効 | 1 | 1 | 0 なら変換のフォルト |
| 1 | 表・ページ | 1 | 1（2 MiB のブロックは 0） | 段 3 では 1 |
| 4:2 | `AttrIndx` | 1（通常） | 1（通常）、0（装置のウィンドウ） | `MAIR_EL1` の番号。0 = `Device-nGnRE`、1 = 通常（書き戻し）、2 = キャッシュなし |
| 7:6 | `AP` | 書ける 01・読み出し専用 11 | 書ける 00・読み出し専用 10 | EL0 から触れるか、書けるか |
| 9:8 | `SH` | 内側の共有 | 内側の共有 | — |
| 10 | `AF` | 1 | 1 | マップするときに 1。ハードウェアの管理は使わない（ADR-0032） |
| 11 | `nG` | 1（ASID 付き） | 0（大域） | — |
| 47:12 | 出力のアドレス | 物理のページ | 物理のページ | — |
| 53 | `PXN` | 1（すべて） | コードだけ 0 | EL1 から実行できない |
| 54 | `UXN` | 領域が実行できなければ 1 | 1（すべて） | EL0 から実行できない |
| 55〜58 | ソフトウェアの印 | 使わない | 使わない | コピーオンライトは、領域が書けて項目が読み出し専用で `refcount` ≥ 2 で判定し、印を持たない |

制約：カーネルの空間は W^X（書けるなら `PXN` = 1）、ユーザーの項目はすべて `PXN` = 1、カーネルの項目はすべて EL0 の権限なし（PROP-SEC-001）。項目の入れ替えは break-before-make。

### 2.6 ASID のビットマップ

1 ビット = 1 つの ASID。幅は起動のときに ID レジスタで見る（16 ビットなら 65536 ビット = 8 KiB、8 ビットなら 256 ビット）。番号 0 はカーネルだけの空間に使い、常に 1。`asid` のスピンロック（順位 520）で、コアごとの現在の ASID（`PerCpu.current_asid`）と一緒に守る。定義元：[memory.md](../memory.md) の 4.7 節、ADR-0033。

- 返すときは `TLBI ASIDE1IS` の完了を待ってからビットを 0 にする。
- 尽きたら、どのコアの `current_asid` でもない空間を 1 つ選んで取り返す（8 ビットのときだけ起きる）。

### 2.7 空間の配置

1 つの定数の表にまとめ、後で配置をずらせる形にする（ADR-0120 で S1 はずらさない）。定義元：[memory.md](../memory.md) の 4.1 節、[boot-and-platform.md](../boot-and-platform.md) の 4.3 節。

| 範囲（仮想） | 中身 |
| --- | --- |
| `0xffff_ffff_8000_0000` から | カーネルのイメージ（4 MiB 以下） |
| `0xffff_7800_0000_0000` から | 装置のウィンドウ（ECAM、BAR、GIC） |
| `0xffff_7000_0000_0000` から | カーネルのスタック。16 KiB とガードページの 4 KiB を 32 KiB の間隔で |
| `0xffff_0000_0000_0000` + 物理 | ダイレクトマップ |
| `0x0000_ffff_f000_0000` から下の 8 MiB | ユーザーのスタック |
| `0x0000_ffff_e000_0000` から下へ | `mmap` の領域 |
| ELF の最後のセグメントの次から | ヒープ（`brk`） |
| `0x0000_0040_0000_0000` | `ET_DYN` の基点 |
| `0x0000_0000_0040_0000` から（例） | `ET_EXEC` のセグメント |
| `0x0`〜`0xffff` | マップしない |

- シグナルのシグナルトランポリンのページ（読み出しと実行だけ、全プロセスで同じアドレス）のアドレスは、まだ決まっていない（[signals.md](../signals.md) の 4.6 節が memory の領域に預けている）。
