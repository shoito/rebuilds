# Data model: システムコールと ABI

`syscall_table` の行の形式、引数の種類、内部の失敗の型、`abi` の crate の受け渡しの構造体の一覧、ユーザーのメモリの読み書きの回復の表、上限の表（`limits`）を書く。`TrapFrame` は [processes-and-signals.md](processes-and-signals.md) の 2.3 節、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [syscalls-and-abi.md](../syscalls-and-abi.md) の 4 節。決定は [ADR-0005](../../decisions/0005-linux-aarch64-syscall-abi-subset.md)、[ADR-0011](../../decisions/0011-user-memory-access-boundary.md)、[ADR-0050](../../decisions/0050-syscall-table-row-shape.md)（行の形式）、[ADR-0051](../../decisions/0051-internal-error-type-and-errno-mapping.md)（`KError`）、[ADR-0052](../../decisions/0052-abi-struct-layout-golden-table.md)（構造体の正解の表）、[ADR-0053](../../decisions/0053-partial-copy-results.md)、[ADR-0171](../../decisions/0171-s1-resource-limits-defaults.md)（`limits`）。
- **`syscall_table` の行と、構造体の大きさ・位置の正本は開発リポジトリ**（Rust の定数の並びと、正解の表のファイル）である。ここには形だけを書く（D-13）。

## 1. ER 図

```mermaid
erDiagram
    trap_frame ||--|| syscall_row : "x8 indexes table 0-511"
    syscall_row ||--|{ arg_kind : "args, up to 6"
    syscall_row ||--o{ test_id : "tests"
    syscall_row ||--o| explained_diff : "note links (nullable)"
    syscall_row ||--o{ abi_struct : "passes"
    arg_kind ||--o| user_ptr : "UserPtr, UserBuf, UserStr"
    user_ptr }o--|| fixup_entry : "faults recover via"
    abi_struct ||--|| golden_row : "size and offsets"
    syscall_row ||--o{ limit_row : "checks"

    syscall_row {
        u16 nr PK
        text name UK
        text status
        text restart
        text note
    }
    arg_kind {
        text kind
    }
    test_id {
        text id PK
    }
    abi_struct {
        text name PK
        u32 size
    }
    golden_row {
        text struct_name FK
        text field
        u32 offset
        u32 size
    }
    fixup_entry {
        u64 insn_addr PK
        u64 fixup_addr
    }
    limit_row {
        text name PK
        u64 default_value
        text unit
    }
    trap_frame {
        u64 x8
    }
    user_ptr {
        u64 addr
    }
    explained_diff {
        text id PK
    }
```

## 2. 表

### 2.1 `syscall_table` の行

番号 0〜511 の配列。空きは `ENOSYS` の行で埋める。表は Rust のファイル内の定数の並びで、生成のツールを挟まない。表から、入口の振り分け、状態の一覧の文書（開発リポジトリの `docs/syscalls.md`）、試験の有無の検査を作る。定義元：[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.2 節、ADR-0050。

| 項目 | 型 | 例 | 意味 |
| --- | --- | --- | --- |
| `nr` | `u16` | 63 | 番号。Linux の AArch64 の値（未検証。L2 の後に出典から確認する） |
| `name` | 文字列 | `read` | 記録と文書 |
| `args` | `ArgKind` の並び（6 個まで） | `[Fd, UserBufMut, Len]` | 引数の取り出しと検査の型 |
| `status` | 列挙 | `Implemented`・`Partial`・`Unimplemented` | `Unimplemented` は入口で `ENOSYS` と `sys.enosys` |
| `restart` | 列挙 | `Restartable`・`NoRestart`・`NotBlocking` | 中断のときの扱い。DT-SIG-003 の入力 |
| `errnos` | `Errno` の並び | `[EBADF, EFAULT, EINTR, EIO]` | 返しうる `errno`。ファジングの判定 3 が使う（**案**。D-9） |
| `note` | 文字列 | 「`O_DIRECT` は `EINVAL`」 | Linux との違い。説明のある差の行へのリンク |
| `tests` | 文字列の並び | `["REQ-FS-004", "conf:read/1-1"]` | `Implemented`・`Partial` で空なら CI が失敗（REQ-SYS-009） |

数：S1 の対象は約 75 行（[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.6 節）。ほかは `Unimplemented`。

### 2.2 引数の種類

入口が種類ごとに取り出しと検査をしてから、型付きの引数で処理の関数を呼ぶ。定義元：[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.2 節。

| 種類 | 取り出し | 検査 | 失敗 |
| --- | --- | --- | --- |
| `Fd` | 下位 32 ビットを `i32` | 0 以上、表に開いている | `EBADF` |
| `DirFd` | 同上 | `AT_FDCWD`（−100）か 0 以上 | `EBADF` |
| `Flags<T>` | 下位 32 ビット | 知っているビットだけ、組み合わせの規則 | `EINVAL` |
| `UserPtr<T>` | 64 ビットのアドレス | 型だけ。範囲は読み書きのとき | `EFAULT` |
| `UserBuf`・`UserBufMut` | アドレスと次の引数の長さ | 長さ ≤ `isize::MAX`、アドレス + 長さ ≤ 2^48 | `EFAULT`・`EINVAL` |
| `UserStr` | アドレス | 上限付きでコピーする | `EFAULT`・`ENAMETOOLONG` |
| `Len`・`Int`・`Pid` | そのまま | 種類ごとの範囲 | `EINVAL` |

### 2.3 `KError`

カーネル内の失敗の型。`syscall::dispatch` とシグナルの検査だけが `-errno` に変換する。定義元：[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.3 節、ADR-0051。

| 値 | 意味 | 入口のコピー方法 |
| --- | --- | --- |
| `Errno(e)` | ユーザーに表示する失敗。`e` は Linux の AArch64 の値の列挙 | x0 = −e（−4095〜−1。PROP-SYS-002） |
| `RestartIfSaRestart` | 中断。`restart` = `Restartable` から | ハンドラなし、か `SA_RESTART` なら x0 = `orig_x0` で再開、そうでなければ `-EINTR` |
| `RestartIfNoHandler` | 中断。`restart` = `NoRestart` から | ハンドラを呼ばなければ再開、呼んだら `-EINTR` |

`errno` の値は、ADR-0052 と同じ試験の ELF で測り、正解の表に入れる。

### 2.4 `abi` の受け渡しの構造体

`#[repr(C)]`、`no_std`、`unsafe` なし。カーネル内の表現は自由にし、`to_abi`・`from_abi` で変換する。ユーザーへコピーする構造体は全体を 0 で埋めてから項目を置く（PROP-SYS-004）。大きさと位置の正本は、Linux の AArch64 の上で試験の ELF が測った正解の表（開発リポジトリの 1 つのファイル）。定義元：[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.5 節、ADR-0052。

| 構造体 | 使うシステムコール | 分かっている大きさ・注 |
| --- | --- | --- |
| `stat` | `fstat`、`newfstatat` | 埋めの項目を 0 で埋める |
| `timespec` | `clock_gettime`、`nanosleep` | `tv_nsec` が 0〜999999999 の外なら `EINVAL` |
| `termios`（カーネルの構成） | `ioctl` の `TCGETS`・`TCSETS*` | [terminals-and-credentials.md](terminals-and-credentials.md) の 2.2 節 |
| `winsize` | `TIOCGWINSZ`・`TIOCSWINSZ` | 同 2.3 節 |
| `sigaction`（カーネルの構成） | `rt_sigaction` | `sa_handler`・`sa_flags`・`sa_restorer`・`sa_mask` の順（未検証） |
| `siginfo_t` | シグナルのフレーム | 128 バイト。使わない項目は 0 |
| `ucontext_t`・`mcontext` | シグナルのフレーム、`rt_sigreturn` | [processes-and-signals.md](processes-and-signals.md) の 2.7 節 |
| `dirent64` | `getdents64` | 可変の長さ、8 バイトの境界 |
| `utsname` | `uname` | 各項目 65 バイト × 6。`sysname` は `<os>`（L1） |
| `iovec` | `readv`、`writev` | 数の上限 1024 |

正解の表の 1 行（**案**）：構造体の名前、大きさ、項目名、位置、大きさ、測った日、Linux のカーネルのバージョン（`toolchain/diff-ref.toml` の固定の値）。

### 2.5 回復の表

`__copy_user` の中の読み書きの命令のアドレスと、飛ぶ先のアドレスの組。リンクの時に 1 つの区画に集め、アドレスの順に並べる。起動時に並びを検査する。定義元：[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.4 節。

| 項目 | 型 |
| --- | --- |
| `insn_addr` | `u64`（カーネルのイメージ内のアドレス） |
| `fixup_addr` | `u64` |

制約：表にないアドレスでユーザーのアドレスのフォルトが起きたら、パニックとクラッシュの記録（DT-MEM-001-12）。

### 2.6 `limits`

S1 の上限の既定値を並べたカーネルのソースの 1 つの表。`sysconf`・`fpathconf` の戻り値もここから返す。行の値の正本は [capacity.md](../capacity.md) の 6 節の表で、CI が突き合わせる（PROP-CAP-002）。定義元：ADR-0171。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `name` | 文字列 | 例：`max_procs`、`pipe_buf`（名前は**案**） |
| `default` | `u64` | 既定値 |
| `unit` | 列挙 | 個・バイト・ミリ秒など |
| `area` | 領域の名前 | 決めた領域 |
| `on_exceed` | 文 | 超えたときの振る舞い（`EAGAIN` など） |

この data-model に出る上限（記述子 1024、開いたファイル 65536、inode のキャッシュ 4096、`PATH_MAX` 4096、`NAME_MAX` 255、`LINK_MAX` 65000、`IOV_MAX` 1024、ジャーナル 1024 ブロック、バッファ 512〜16384）は、capacity の 6 節では「filesystem の領域で決める」の 1 行にまとまっている。`limits` に入れるときは行に分ける（[data-model.md](../data-model.md) の 9 節）。
