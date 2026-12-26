# Data model: 起動、コア、ロック

起動が作る物理メモリの地図、起動引数、デバイスツリーの上限、起動の段の印、コアごとの情報（`PerCpu`）、コアの状態、IPI の種類、ロックの形と `lock_order` の表の行の形式を書く。規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [boot-and-platform.md](../boot-and-platform.md) の 4・6・7 節と [concurrency-and-smp.md](../concurrency-and-smp.md) の 4 節。決定は [ADR-0020](../../decisions/0020-early-boot-el-and-first-mmu.md)、[ADR-0021](../../decisions/0021-devicetree-parsing-and-limits.md)、[ADR-0023](../../decisions/0023-secondary-cpu-bringup-and-power-off.md)、[ADR-0009](../../decisions/0009-locking-rules-and-lock-order.md)、[ADR-0100](../../decisions/0100-sleepable-context-token-and-lock-checks.md)、[ADR-0102](../../decisions/0102-no-kernel-preemption-and-ipi-kinds.md)。
- **`lock_order` の行の正本は [concurrency-and-smp.md](../concurrency-and-smp.md) の 4.4 節**のままにし、ここには行の形式だけを書く（D-13。行を 2 か所に書かない）。開発リポジトリの `rank` の定数は、その表から作る。
- どれもカーネルのメモリ内の表で、永続しない。

## 1. ER 図

```mermaid
erDiagram
    devicetree ||--|{ mem_range : "memory minus reserved"
    devicetree ||--|{ cpu_slot : "cpus nodes"
    devicetree ||--o{ boot_arg : "chosen bootargs"
    cpu_slot ||--o| per_cpu : "prepared before CPU_ON (nullable)"
    per_cpu ||--o| task : "current"
    per_cpu ||--|| task : "idle"
    per_cpu ||--o{ held_lock : "held_spin (debug)"
    held_lock }o--|| lock_rank : "rank"
    mem_range ||--o{ page_info : "pages"

    mem_range {
        u64 start
        u64 end
        text kind
    }
    cpu_slot {
        u64 mpidr PK
        text state
    }
    per_cpu {
        u32 cpu_id PK
        u64 mpidr FK
        u32 irq_depth
        u32 spin_depth
        u16 current_asid
        bool need_resched
        bool may_enter
    }
    lock_rank {
        u16 rank PK
        text name UK
        text kind
        bool irq
    }
    held_lock {
        u16 rank FK
    }
    boot_arg {
        text name PK
        text value
    }
    devicetree {
        u32 totalsize
    }
    task {
        i32 tid PK
    }
    page_info {
        u32 page_no PK
    }
```

## 2. 表

### 2.1 物理メモリの地図

デバイスツリーの `/memory` の `reg` から、カーネルのイメージ、デバイスツリー、`/memreserve/`、`/reserved-memory` を引いた範囲の一覧。32 個まで（固定の大きさの表）。起動の段 4 で作り、段 5 で memory の領域へ渡す。定義元：[boot-and-platform.md](../boot-and-platform.md) の 2・4.4・7.1 節、REQ-BOOT-006。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `start`、`end` | `u64`×2 | 物理アドレスの [start, end)。ページの境界に揃える（**案**：使える範囲は内側へ切り詰める） |
| `kind` | 列挙 | `Usable`・`KernelImage`・`Devicetree`・`MemReserve`・`ReservedMemory`（**案**。予約の範囲を種類付きで持ち、起動の記録に出す） |

制約：使える範囲は `/memory` の中にあり、予約の範囲と重ならず、互いに重ならない（PROP-BOOT-002）。予約の範囲はページの割り当てに 1 バイトも渡さない。

例（512 MiB の VM。[boot-and-platform.md](../boot-and-platform.md) の 7.1 節）：`/memory` = `0x7000_0000`〜`0x8fff_ffff`。`KernelImage` `0x7000_0000`〜`0x703f_ffff`、`Devicetree` `0x8fe0_0000`〜`0x8fe0_1fff`。`Usable` は 2 つ、130,046 ページ。

### 2.2 起動引数

`/chosen` の `bootargs`。全体 1,024 バイト以下、32 個以下、印字できる ASCII だけ。超えたらすべて捨てて既定で起動し、記録する。知らない引数は無視して記録。同じ引数が 2 回なら後のもの。定義元：[boot-and-platform.md](../boot-and-platform.md) の 4.4 節。

| `name` | 値の規則 | 既定 | 使う所 |
| --- | --- | --- | --- |
| `console` | `hvc0` | `hvc0` | devices-and-drivers |
| `root` | `vda` | `vda` | filesystem |
| `loglevel` | 0〜7 | 6 | observability |
| `init` | 絶対のパス、`PATH_MAX` 以下 | `/sbin/init` | processes-and-scheduling |
| `test` | `[a-z0-9_-]`、64 字以下 | なし（試験の方式でない） | conformance-and-testing |
| `maxcpus` | 1〜8 | 制限なし（`MAX_CPUS` の 8 まで） | boot-and-platform |

### 2.3 デバイスツリーの上限

信用しない入力の上限（[security.md](../security.md) の 4.3 節、[boot-and-platform.md](../boot-and-platform.md) の 9 節、ADR-0021）。

| 項目 | 上限 |
| --- | --- |
| 全体 | 2 MiB |
| 節の深さ | 32 |
| ノード数 | 4,096 |
| 性質の値の大きさ | 64 KiB |
| 名前と文字列 | 256 バイト |
| `reg` の組の数（1 つのノード） | 64 |
| `#address-cells`・`#size-cells` | 1 か 2 |
| メモリの範囲の数 | 32 |
| CPU の数 | 8（[concurrency-and-smp.md](../concurrency-and-smp.md) の `MAX_CPUS`。D-11） |

### 2.4 `boot_stage`

`.bss` の 1 語（`u64`、**案**）。段 0〜2 は Rust に入る前でリングに書けないので、最後に通った段階の番号だけを書く。QEMU の gdb で読む。定義元：[observability.md](../observability.md) の 4.1 節。

### 2.5 `PerCpu`

コアごとの情報。`TPIDR_EL1` にアドレスを入れ、128 バイトの境界に揃える。プライマリコアが、`CPU_ON` の前に、デバイスツリーの CPU ごとに用意し、物理アドレスを `CPU_ON` の文脈の値で渡す。数は `MAX_CPUS`（8）。定義元：[concurrency-and-smp.md](../concurrency-and-smp.md) の 4.2 節、[boot-and-platform.md](../boot-and-platform.md) の 6.1 節。

| 項目 | 型 | 意味 | 触れる者 |
| --- | --- | --- | --- |
| `cpu_id`、`mpidr` | `u32`、`u64` | 0 からの番号とデバイスツリーの番号 | 読むだけ |
| `current` | `Task` への参照 | 今走っている実行の流れ（PROP-SMP-004） | 自分のコア |
| `idle` | `Task` への参照 | アイドルの実行の流れ（表に入れない） | 自分のコア |
| `irq_depth` | `u32` | 割り込み処理の入れ子の深さ | 自分のコア |
| `spin_depth`、`saved_daif` | `u32`、`u64` | 持っているスピンロックの数、最初に止める前の割り込みマスク | 自分のコア |
| `held_spin` | 順位の並び（16 個まで） | 持っているスピンロック（デバッグビルド） | 自分のコア |
| `current_asid` | `u16` | 現在の ASID | `asid` のロックの中でほかのコアも読む |
| `need_resched` | アトミックな `bool` | 再スケジュールフラグ | ほかのコアも書く |
| `may_enter` | アトミックな `bool` | 開始許可フラグ。500 ms の待ちで外したコアは 0 のままにし、遅れて来たコアは `wfi` で止まる | プライマリコアが書き、セカンダリコアが読む |
| `counters` | `u64` の並び | 数の計測のコアごとの値（[observability-and-delivery.md](observability-and-delivery.md) の 2.3 節） | 自分のコアが書き、読み取り側が足す |
| `panic_depth` | `u32` | パニックの入れ子の深さ（2 なら 1 行、3 なら何も出さずに止まる。ADR-0141。**案**：置き場所） | 自分のコア |
| `saved_regs` | レジスタのコピー | 停止の IPI を受けたときに保存し、クラッシュの記録の `other.cpuN.*` に出す | 自分のコアが書き、パニックしたコアが読む |

スリープロックの持っているものの一覧（8 個まで）は、コアでなく `Task` に付ける（スリープロックを持ったまま別のコアに移るため）。

### 2.6 コアの状態

デバイスツリーの CPU ごとの状態。遷移は [boot-and-platform.md](../boot-and-platform.md) の 6.1 節の 7 行の表だけ（PROP-BOOT-004）。

| 状態 | 意味 |
| --- | --- |
| `Listed` | デバイスツリーにある |
| `Starting` | `CPU_ON` が `SUCCESS` を返した |
| `Online` | 準備完了フラグを立て、待ち行列に参加した |
| `Excluded` | `CPU_ON` の失敗、`maxcpus` を越える、500 ms を越えた。共有のデータに書かない |
| `Halted` | パニックの停止、`SYSTEM_OFF` |

### 2.7 IPI の種類

関数をほかのコアで呼ばせる汎用の IPI は持たない。TLB の消去はブロードキャストの `TLBI` で行う（ADR-0101）。定義元：[concurrency-and-smp.md](../concurrency-and-smp.md) の 4.7 節。

| SGI | 種類 | 受けたコアの処理 |
| --- | --- | --- |
| 1 | 再スケジュール | `need_resched` を立てる。アイドルなら待ち行列を見る |
| 2 | 停止 | 割り込みを止め、レジスタを `saved_regs` に保存して `wfi` で止まり続ける |

### 2.8 ロックの形と `lock_order` の行

ロックは作るときに順位を引数に取る（`SpinLock::new(rank::PIPE, value)`）。表にない順位は作れない。定義元：[concurrency-and-smp.md](../concurrency-and-smp.md) の 4.3・4.4 節、ADR-0009。

`lock_order` の行の形式（行そのものは [concurrency-and-smp.md](../concurrency-and-smp.md) の 4.4 節の 22 行）：

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `rank` | `u16` | 順位。小さいものから大きいものへだけ取る。スリープロックはスピンロックより小さい |
| `name` | 文字列 | `open_file`・`begin_op`・`mount`・…・`klog` |
| `kind` | 列挙 | 眠る・スピン |
| `protects` | 文 | 守るもの |
| `irq` | `bool` と注 | 割り込み処理で取るか |
| `same_kind` | 文 | 同じ種類を 2 つ取るときの順（番号の小さい順など） |
| `area` | 領域の名前 | 持ち主の領域 |

ロックの中身：

| 種類 | 項目 |
| --- | --- |
| スピンロック（券の方式） | 次の券、現在の番、順位、値。取ると `spin_depth` +1、0 から上がるときに割り込みマスクを `saved_daif` に保存 |
| スリープロック | 内側のスピンロック（同じ順位の内側として検査から外す）、持ち主の `Task`、待機チャネル、順位、値 |
