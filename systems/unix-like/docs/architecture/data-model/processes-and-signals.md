# Data model: プロセスとシグナル

プロセスの表（`Process` と `Task`）、レジスタを保存する `TrapFrame`・`Context`・浮動小数点の保存の場所、待ちの印の桶、パイプの溜め、シグナルの設定、ハンドラのフレーム、プロセスグループとセッションを書く。資格（uid・gid）は [terminals-and-credentials.md](terminals-and-credentials.md)、ファイルの表は [files-and-vfs.md](files-and-vfs.md)、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [processes-and-scheduling.md](../processes-and-scheduling.md) の 4 節と [signals.md](../signals.md) の 4 節。決定は [ADR-0007](../../decisions/0007-process-model-and-scheduler.md)（まとまりと実行の流れ）、[ADR-0040](../../decisions/0040-process-state-decision-table.md)、[ADR-0041](../../decisions/0041-wait-queues-and-lost-wakeup-rule.md)、[ADR-0043](../../decisions/0043-register-save-and-context-switch.md)、[ADR-0044](../../decisions/0044-pipe-buffer-capacity-and-atomicity.md)、[ADR-0060](../../decisions/0060-signal-frame-and-sigreturn-checks.md)、[ADR-0061](../../decisions/0061-signal-delivery-point-and-order.md)、[ADR-0062](../../decisions/0062-process-groups-sessions-and-orphans.md)。
- どれもカーネルのメモリの中の表で、永続しない。シグナルのフレームだけはユーザーのスタックに書く。

## 1. ER 図

```mermaid
erDiagram
    process ||--|| task : "S1 one task, tid = pid"
    process ||--o{ process : "children (ppid)"
    process }o--|| process_group : "pgid"
    process_group }o--|| session : "sid"
    session ||--o| tty : "controlling terminal (nullable)"
    process ||--|{ sig_action : "64 slots"
    task ||--|| trap_frame : "top of kernel stack"
    task ||--|| context : "callee-saved"
    task ||--|| fp_state : "q0-q31, fpcr, fpsr"
    task }o--o| wait_bucket : "wait channel (nullable)"
    pipe ||--|{ wait_bucket : "read side and write side channels"

    process {
        i32 pid PK
        i32 ppid FK
        i32 pgid FK
        i32 sid FK
        u64 sig_pending
        i32 exit_code
    }
    task {
        i32 tid PK
        text state
        text sleep_kind
        usize wait_chan
        u64 sig_mask
        u64 sig_pending
    }
    process_group {
        i32 pgid PK
        i32 sid FK
        u32 members
        u32 outside_parents
        u32 stopped
    }
    session {
        i32 sid PK
        u32 ctty FK
    }
    sig_action {
        u64 handler
        u64 flags
        u64 mask
        u64 restorer
    }
    trap_frame {
        u64_array x "x0-x30"
        u64 orig_x0
    }
    context {
        u64_array regs "x19-x30, sp"
    }
    fp_state {
        bytes q "512"
    }
    wait_bucket {
        u8 index PK "0-63"
    }
    pipe {
        u32 len
        u32 readers
        u32 writers
    }
    tty {
        u32 id PK
    }
```

## 2. 表

### 2.1 `Process`（まとまり）

プロセスの表の 1 行。全体で 1024 個まで（超えたら fork は `EAGAIN`）。PID → `Process` の表と親子の木は、`proc_tree` のスピンロック（順位 230）で守る。シグナルの項目はプロセスごとの `signal` のスピンロック（順位 240）。定義元：[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.1 節、[signals.md](../signals.md) の 4.1・4.7 節。

| 項目 | 型 | 意味 | 領域 |
| --- | --- | --- | --- |
| `pid` | `i32` | 1〜32767。前に渡した番号の次から探す | processes-and-scheduling |
| `ppid`、`children` | `i32`、参照の並び | 親子の木。親が終わったら init（PID 1）に付け替える | 同上 |
| `name` | `[u8; 16]` | `/proc/<pid>/stat` の名前と、クラッシュの記録の `task:` に出す名前（**案**：大きさは Linux の `comm` に倣った値。`execve` のパスの最後の部分） | 同上、observability |
| `did_exec` | `bool` | `execve` を済ませたか。`setpgid` で exec 済みの子を `EACCES` にするため（**案**） | signals |
| `pgid`、`sid` | `i32`×2 | プロセスグループとセッション | signals（ADR-0062） |
| `mm` | `AddressSpace` への参照 | [memory.md](memory.md) の 2.3 節 | memory |
| `files` | `FdTable` | [files-and-vfs.md](files-and-vfs.md) の 2.1 節 | filesystem |
| `cwd` | inode のキャッシュへの参照 | 作業のディレクトリ | filesystem |
| `umask` | `u16` | 既定 022 | filesystem、security |
| `cred` | `Credentials` | [terminals-and-credentials.md](terminals-and-credentials.md) の 2.4 節 | security |
| `sig_actions` | `[SigAction; 64]` | 処理の設定（2.6 節） | signals |
| `sig_pending` | `u64` | まとまり宛ての保留。ビット n − 1 がシグナル n | signals |
| `sig_info` | 保留の印ごとの `siginfo_t` の要約 | 最初の 1 つ（送った PID と uid） | signals |
| `stop_state` | 列挙 | `None`・`Stopping(sig)`・`Stopped(sig)` と、親へ知らせたかの印 | signals |
| `itimer_real` | 期限の時刻と間隔 | `setitimer` の `ITIMER_REAL`。`timer` の一覧（順位 420）にも載る | signals |
| `exit_code` | `i32` | 終わりの状態（`wait4` の形） | processes-and-scheduling |
| `utime`、`stime` | `u64`（ティック） | 時間の計数。`rusage` の `ru_utime`・`ru_stime` | 同上 |
| `auto_reap` | `bool` | 親が `SIGCHLD` を無視するか `SA_NOCLDWAIT` のとき、ゾンビにせず回収する印 | 同上 |

### 2.2 `Task`（実行の流れ）

S1 は 1 つの `Process` に 1 つの `Task`、`tid` = `pid`。状態の項目は `transition(task, event)` だけが書ける非公開の項目にする（ADR-0040）。定義元：[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.1・4.2・4.4 節、[signals.md](../signals.md) の 4.1 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `tid` | `i32` | = `pid` |
| `state` | 列挙 | `Runnable`・`Running`・`Sleeping`・`Stopped`・`Zombie`。遷移は DT-PROC-001 の 17 行だけ（PROP-PROC-001） |
| `sleep_kind` | 列挙 | 割り込める・割り込めない（`Sleeping` のときだけ） |
| `wait_chan` | `usize` | 待ちの印（カーネルの番地の値）。眠っていないときは 0 |
| `kstack` | 4 ページ（16 KiB） | カーネルのスタック。上端に `TrapFrame`。ゾンビは持たない |
| `context` | `Context` | 2.4 節 |
| `fp` | `FpState` | 2.5 節 |
| `sig_mask` | `u64` | 止める集合。`SIGKILL`・`SIGSTOP` のビットは常に 0（PROP-SIG-001） |
| `sig_pending` | `u64` | 実行の流れ宛ての保留（同期の例外、`tgkill`） |
| `altstack` | `ss_sp`・`ss_size`・`ss_flags` | 代わりのスタック |
| `sync_fault` | 番号と `siginfo_t` | 同期の例外の情報を 1 つ |
| `restart` | 列挙と値 | 再開の情報（`nanosleep` の期限など） |
| `on_cpu` | `Option<u8>` | 走っているコアの番号 |

`need_resched` は [processes-and-scheduling.md](../processes-and-scheduling.md) の 4.1 節では `Task` の項目、[concurrency-and-smp.md](../concurrency-and-smp.md) の 4.2 節では `PerCpu` の項目である。ここでは `PerCpu` に置いた（タイマーの割り込みはコアに来て、そのコアの今の実行の流れに効くため。D-12）。

### 2.3 `TrapFrame`

EL0 からの例外の入口で保存するユーザーのレジスタ。カーネルのスタックの上端に置く。288 バイトで、16 バイトの倍数（ADR-0043）。

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0x000 | `x[0..31]` | `[u64; 31]` | x0〜x30。システムコールの番号は x8、引数は x0〜x5、戻り値は x0 |
| 0x0F8 | `sp_el0` | `u64` | ユーザーのスタックの番地 |
| 0x100 | `elr_el1` | `u64` | 戻る番地 |
| 0x108 | `spsr_el1` | `u64` | 戻る状態。ユーザーへ戻る前に EL0 の値か確かめる |
| 0x110 | `tpidr_el0` | `u64` | ユーザーのスレッドの番地（PROP-PROC-007） |
| 0x118 | `orig_x0` | `u64` | 最初の x0。中断したシステムコールを再開するとき x0 を戻す |

- fork の子は親の `TrapFrame` を写し、x0 を 0 にする。シグナルのフレーム（2.7 節）は x0〜x30・`sp_el0`・`elr_el1`・`spsr_el1` を写す。

### 2.4 `Context`

`switch(from, to)` が保存する呼び出し先保存のレジスタ。104 バイト（**案**の並び）。定義元：ADR-0043。

| 位置 | 項目 | 型 |
| --- | --- | --- |
| 0x00 | x19〜x29 | `[u64; 11]` |
| 0x58 | x30（戻る番地） | `u64` |
| 0x60 | `sp` | `u64` |

fork の子の `Context` の x30 は `fork_return` を指す。

### 2.5 `FpState`

浮動小数点・SIMD のレジスタの保存の場所。520 バイト。ユーザーのプロセスを切り替えるたびに保存して戻す。新しいプロセスは 0。定義元：[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.4 節。

| 位置 | 項目 | 型 |
| --- | --- | --- |
| 0x000 | q0〜q31 | `[u128; 32]` |
| 0x200 | `fpcr` | `u32` |
| 0x204 | `fpsr` | `u32` |

### 2.6 `SigAction`

1 つのシグナルの処理の設定。カーネルの中の形で、ユーザーの `sigaction` とは `abi` の crate の境界の関数で変換する（[syscalls-and-abi.md](syscalls-and-abi.md) の 2.4 節）。定義元：[signals.md](../signals.md) の 4.1 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `handler` | `u64` | `SIG_DFL`（0）・`SIG_IGN`（1）・ハンドラの番地 |
| `flags` | `u64` | `SA_RESTART`・`SA_NOCLDSTOP`・`SA_NOCLDWAIT`・`SA_ONSTACK`・`SA_RESTORER`（領域の文書に出る旗。ほかの旗の扱いは ADR-0052 の正解の表と差分の試験で決める） |
| `mask` | `u64` | ハンドラの間に足す止める集合 |
| `restorer` | `u64` | 戻りの台（`SA_RESTORER` のとき） |

数：プロセスごとに 64（`_NSIG` = 64、`sigset_t` = 8 バイト）。`execve` で捕まえていたものを既定に戻す。

### 2.7 ハンドラのフレーム

ハンドラを呼ぶときにユーザーのスタック（代わりのスタックがあればそちら）に書く。先頭は 16 バイトの境。大きさと各項目の位置は ADR-0052 の正解の表で決め、`abi` の crate に置く（ここには並びだけを書く）。定義元：[signals.md](../signals.md) の 4.6 節、ADR-0060。

| 順 | 部分 | 大きさ |
| --- | --- | --- |
| 1 | `siginfo_t` | 128 バイト（未検証） |
| 2 | `ucontext_t` の先頭（`uc_flags`、`uc_link`、`uc_stack`、`uc_sigmask`） | 正解の表 |
| 3 | `mcontext`（`fault_address`、x0〜x30、`sp`、`pc`、`pstate`） | 正解の表 |
| 4 | 拡張の記録の区画（浮動小数点と SIMD の記録、終わりの印） | 約 4 KiB |
| 5 | フレームの記録（x29、x30） | 16 バイト |

制約：`rt_sigreturn` はフレームを一度だけカーネルに写してから検査する。`pstate` は EL0 で変えてよいビットだけを受け、止める集合から `SIGKILL`・`SIGSTOP` を外し、拡張の記録の種類と大きさを検査する（ADR-0060）。

### 2.8 `WaitBucket`

待ちの印を混ぜて割り当てる 64 の桶。桶ごとに `waitq` のスピンロック（順位 400）と待ち手の鎖。起こす側は同じ印の待ち手を全部 `Runnable` にする。定義元：[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.6 節、ADR-0041。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `index` | 0〜63 | 印の値を混ぜた値の下位 6 ビット（**案**：混ぜ方は実装が決める） |
| `waiters` | `Task` への参照の鎖 | 同じ桶の待ち手。印の違う待ち手も混ざる |

待ちの印の例：パイプの読む側・書く側（パイプの番地 + 0・+ 1）、`wait4` の親の `Process` の番地、端末の読み手・書き手、ジャーナルの `commit_waiters`。

### 2.9 `Pipe`

パイプの溜め。ディスクに名前を持たない inode と、開いたファイル 2 つ（読み手と書き手）から指される（[files-and-vfs.md](files-and-vfs.md)）。`pipe` のスピンロック（順位 200）で溜めと数を守る。定義元：[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.7 節、[filesystem.md](../filesystem.md) の 4.5 節、ADR-0044、ADR-0074。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `pages` | 16 個のページへの参照（NULL 可） | 64 KiB の環。ページは書いたときに割り当て、空になったら 1 枚を残して返す |
| `capacity` | `u32` | 65536。パイプのページの合計が物理メモリの 1/8 を超えていたら、作るときに 4096 |
| `head`、`len` | `u32`×2 | 読む位置と、溜まっているバイト数 |
| `readers`、`writers` | `u32`×2 | 開いている読み手と書き手の開いたファイルの数 |

制約：`len` ≤ `capacity`。`PIPE_BUF` = 4096 以下の書き込みは 1 回で移す（混ざらない。PROP-PROC-006・PROP-FS-010）。読み手が 0 なら書きは `EPIPE` と `SIGPIPE`（DT-PROC-002）、書き手が 0 で空なら読みは 0（DT-PROC-003）。全体のパイプのページの数は 1 つの原子の数で持つ（**案**）。

### 2.10 `ProcessGroup`

`pgid` ごとに 1 行。者の数が 0 になったら消す。プロセスの表と同じ `proc_tree` のロックで守る（`lock_order` に行を足さない）。定義元：[signals.md](../signals.md) の 4.7 節、ADR-0062。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `pgid` | `i32` | グループの長の PID |
| `sid` | `i32` | 属するセッション |
| `members` | `u32` | 者の数 |
| `outside_parents` | `u32` | 同じセッションの別のグループに親を持つ者の数。0 なら孤立 |
| `stopped` | `u32` | 止まった者の数 |

制約：`outside_parents` は fork・終了・`setpgid`・`setsid`・付け替えのたびに直し、デバッグのビルドでは数え直した値と比べる（PROP-SIG-004）。0 になったときに `stopped` > 0 なら全員に `SIGHUP` と `SIGCONT`。

### 2.11 `Session`

`sid` ごとに 1 行。定義元：[signals.md](../signals.md) の 4.7 節、[terminals-and-shell.md](../terminals-and-shell.md) の 4.5 節、ADR-0062。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `sid` | `i32` | セッションの長の PID |
| `ctty` | `Option<TtyId>` | 制御する端末。S1 は `/dev/console` の 1 つか、なし |

PID の採番は、この 2 つの表に残っている番号（グループやセッションがまだある番号）も飛ばす（[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.1 節）。
