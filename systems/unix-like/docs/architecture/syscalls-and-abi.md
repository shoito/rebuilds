# システムコールと ABI: UNIX 系 OS

この領域の設計。全体像は [README.md](README.md) にある。ユーザーのプロセスがカーネルを呼ぶ入口（`svc #0`）、番号から処理への 1 つの表（`syscall_table`）、引数の取り出しと検査、戻り値と `errno`、受け渡しの構造体の構造、ユーザーのメモリの読み書き（`UserPtr`）を扱う。

前提となる決定は次のとおり。

- ABI は Linux の AArch64 の一部に合わせる。番号は x8、引数は x0〜x5、戻り値は x0、失敗は `-errno`。表にない番号は `ENOSYS`（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)）
- ユーザーのメモリは `UserPtr<T>`・`UserSlice` と `copy_from_user`・`copy_to_user`・`copy_str_from_user` を通してだけ読み書きし、アドレスか権限の誤りのフォルトから `EFAULT` に回復する。メモリ不足は `SIGKILL`（[ADR-0011](../decisions/0011-user-memory-access-boundary.md)）
- ユーザー空間は下位の 48 ビット、カーネルは上位。PAN を使える CPU では有効にする（[ADR-0006](../decisions/0006-virtual-memory-layout-and-cow.md)）
- 4 層の検証（ホスト、VM のシステムコールの試験、適合と差分、ファジング）（[ADR-0010](../decisions/0010-verification-strategy.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0050](../decisions/0050-syscall-table-row-shape.md) | `syscall_table` の 1 行に、番号・名前・引数の種類・状態・中断のときの扱い・返しうる `errno` の一覧・Linux との違いの注・試験の ID を書く。表から、入口の振り分けと、状態の一覧の文書と、試験の有無の検査を作る。知らないフラグのビットは `EINVAL` |
| [0051](../decisions/0051-internal-error-type-and-errno-mapping.md) | カーネル内の失敗は 1 つの型 `KError` で表し、境界でだけ `-errno` に変換する。再開の印（`Restart*`）は内部だけのもので、ユーザーに漏らさない |
| [0052](../decisions/0052-abi-struct-layout-golden-table.md) | 受け渡しの構造体は `abi` の crate に `#[repr(C)]` で書き、大きさと各項目の位置を、Linux の上で測った正解の表と照合する。カーネル内の表現とは境界で変換する |
| [0053](../decisions/0053-partial-copy-results.md) | 読み書きの途中で `EFAULT` になったときは、1 バイトでもコピーしたらコピーした数を返し、1 バイトも写せなければ `EFAULT` を返す |

## 1. 範囲

- 扱う：
  - EL0 からの `svc #0` の例外の受け口、保存するレジスタの枠（trap frame）、戻り
  - `syscall_table` の形、未実装と部分の実装の扱い、呼ばれた未実装の番号の記録
  - 引数の取り出しと検査（ファイルの記述子、フラグ、ユーザーのアドレス、大きさ）
  - 戻り値、`errno` のコピー方法、内部エラーの型
  - 受け渡しの構造体（`stat`、`timespec`、`termios`、`siginfo_t`、`sigaction`、`dirent64`、`utsname`、`iovec` など）の形と変換
  - `UserPtr` の API、範囲の検査、フォルトからの回復の表（ADR-0011 の詳細）
  - システムコールの中断の結果（内部の再開の印）を、シグナルの領域へ渡す形
  - S1 の対象のシステムコールの一覧（番号付き）
- 扱わない：
  - 個々のシステムコールの意味（ファイルは [filesystem.md](filesystem.md)、プロセスは [processes-and-scheduling.md](processes-and-scheduling.md)、メモリのマッピングは [memory.md](memory.md)、シグナルは [signals.md](signals.md)、端末は [terminals-and-shell.md](terminals-and-shell.md)）
  - 中断されたシステムコールを再開するか `EINTR` にするかの決定表（[signals.md](signals.md) の DT-SIG-003）。ここは再開の印を返すところまで
  - ページフォルトの処理そのもの（[memory.md](memory.md)）。ここは回復の表を引く入口まで
  - 例外のベクタの配置と、EL の切り替え（[boot-and-platform.md](boot-and-platform.md)）
  - ユーザーランドの Rust のシステムコールの層（[userland-and-libc.md](userland-and-libc.md)）
  - Linux との差分テストの仕組みと「説明のある差」の表（[conformance-and-testing.md](conformance-and-testing.md)）

## 2. 要件

| 要件 | 目標 | NFR・intent |
| --- | --- | --- |
| REQ-SYS-001 | `syscall_table` にない番号、状態が「未実装」の番号は、副作用なしに `-ENOSYS` を返し、番号ごとの回数を記録する | ADR-0005 |
| REQ-SYS-002 | どのシステムコールも、x0 に 0 以上の値か、-4095〜-1 の `-errno` を返す。内部の印（再開の印など）を x0 に残して EL0 に戻らない | ADR-0005、ADR-0051 |
| REQ-SYS-003 | ユーザーのアドレスは `UserPtr`・`UserSlice` を経てだけ読み書きする。範囲外・マップされていない・権限のないアドレスは `-EFAULT` にし、パニックしない。メモリ不足は `SIGKILL`（DT-MEM-001-10） | NFR-005、ADR-0011 |
| REQ-SYS-004 | 受け渡しの構造体の大きさと各項目の位置が、Linux の AArch64 の ABI と一致する | ADR-0005、ADR-0052 |
| REQ-SYS-005 | フラグの引数に、知らないビットや組み合わせの許されない値があれば `-EINVAL` を返し、何も知らせずに無視しない（Linux が無視するものは表の注に書いて合わせる） | ADR-0050 |
| REQ-SYS-006 | 構造体の引数は一度だけカーネルにコピーしてから検査し、使う。検査後にユーザーのメモリをもう一度読まない | ADR-0011 |
| REQ-SYS-007 | 文字列の引数は上限付きでコピーする。パスは 4096 バイト（終わりの 0 を含む）を越えたら `-ENAMETOOLONG` | ADR-0011 |
| REQ-SYS-008 | 何もしないシステムコール（`getpid`）の往復 p50 1 µs 未満 | NFR-006 |
| REQ-SYS-009 | `syscall_table` の「実装」と「部分」のすべての行に、対応する試験の ID がある | ADR-0005 |
| PROP-SYS-001 | どのシステムコールに、どの引数（ユーザーのアドレスの範囲外を含む）を渡しても、カーネルはパニックせず、カーネルのアドレスを読み書きしない（[quality.md](../quality.md) の 2.2.2 のとおり） | NFR-005 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。GPL のコード（Linux の UAPI のヘッダーファイルを含む）は読んでいない（[intent.md](../intent.md) の L2）。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 呼び出しの形 | arm64 は `svc #0`、番号は `w8`、引数は x0〜x5、戻り値は x0（`pipe` などは x1 も） | [syscall(2)](https://man7.org/linux/man-pages/man2/syscall.2.html)（2026-12-19） |
| 失敗の伝え方 | C のラッパーは -1 を返し `errno` を置く。カーネルが x0 に `-errno` を返し、-4095〜-1 を失敗とみなす範囲は、上の man ページに書かれていない | 同上。範囲は**未検証** |
| `errno` の値 | POSIX は名前だけを決め、数の値を決めない | [XSH 2.3 Error Numbers](https://pubs.opengroup.org/onlinepubs/9799919799/functions/V2_chap02.html)（2026-12-19） |
| `errno` の数と、システムコールの番号 | Linux の汎用の表（AArch64 が使うもの）の値。公開文書で、番号の一覧を持つ一次資料は見つけられなかった | **未検証**（L2 の結論の後に、書き起こす出典を決める） |
| `rt_sigaction` の大きさの引数 | 4 番目の引数 `sigsetsize` が `sigset_t` の大きさと違えば `EINVAL` | [sigaction(2)](https://man7.org/linux/man-pages/man2/sigaction.2.html)（2026-12-19） |
| `termios` の 2 つの形 | `ioctl` の `TCGETS` が受ける `struct termios`（`<asm/termbits.h>`）は、`<termios.h>` のものと「違い、互換でない」 | [TCGETS(2const)](https://man7.org/linux/man-pages/man2/TCGETS.2const.html)（2026-12-19） |
| `getrandom` の上限 | urandom の側は 1 回 33554431 バイトまで。初期化の後の 256 バイト以下のリクエストは、すべてを返し、シグナルで中断されない | [getrandom(2)](https://man7.org/linux/man-pages/man2/getrandom.2.html)（2026-12-19） |
| PAN | ARMv8.1 の機能。有無は ID レジスタで見る | Arm Architecture Reference Manual（DDI 0487）。ページを開けず**未検証** |
| 構造体の大きさ（`struct stat` 128 バイト、`siginfo_t` 128 バイトなど） | 記憶による値 | **未検証**（ADR-0052 の正解の表で確認する） |

## 4. 入口の流れ

### 4.1 `svc` から戻りまで

EL0 で `svc #0` を実行すると、CPU は EL1 の同期例外のベクタへ移る。例外の原因のレジスタ（`ESR_EL1`）の種類が「AArch64 の SVC」なら、システムコールの入口に入る。

```mermaid
sequenceDiagram
  participant U as ユーザーのプロセス（EL0）
  participant V as 例外のベクタ（arch）
  participant E as 入口（syscall::dispatch）
  participant H as 処理の関数
  participant S as シグナルの検査
  U->>V: svc #0（x8 = 番号、x0〜x5 = 引数）
  V->>V: x0〜x30・sp_el0・elr_el1・spsr_el1 を trap frame に保存、orig_x0 も保存
  V->>E: ESR_EL1 の種類が SVC
  E->>E: 番号で syscall_table を引く。なければ・未実装なら ENOSYS を記録
  E->>E: 引数を種類ごとに取り出し、フラグと範囲を検査
  E->>H: 型付きの引数で呼ぶ
  H-->>E: Ok(値) または Err(KError)
  E->>E: KError を -errno に変換する。再開の印は印のまま渡す
  E->>S: EL0 へ戻る前に、届けるシグナルを見る（signals.md）
  S-->>V: x0 と elr_el1 を決める（再開なら elr を 4 戻し x0 を orig_x0 に）
  V->>U: eret
```

- `orig_x0` は、中断からの再開のために、最初の x0 を別に保存する。x0 は戻り値で上書きされるため。
- `svc` の後の `elr_el1` は、`svc` の次の命令を指す。再開は `elr_el1` から 4 を引き、同じ `svc` をもう一度実行させる（[signals.md](signals.md) の DT-SIG-003）。
- 例外に入ると割り込みは止まる。入口は、trap frame を保存した後に割り込みを許し、処理の関数は眠ってよい（ADR-0009 のスピンロックは持たない）。

### 4.2 `syscall_table` の行

表は 1 つの Rust のファイルに、行の並びとして書く（ADR-0050）。1 行は次の項目を持つ。

| 項目 | 例 | 使い道 |
| --- | --- | --- |
| `nr` | 63 | 番号。Linux の AArch64 の値 |
| `name` | `read` | 記録と文書 |
| `args` | `[Fd, UserBufMut, Len]` | 引数の取り出しと検査の型 |
| `status` | `Implemented`・`Partial`・`Unimplemented` | `Unimplemented` は入口で `ENOSYS` |
| `restart` | `Restartable`・`NoRestart`・`NotBlocking` | 中断のときの扱い。`Restartable` は `RestartIfSaRestart`、`NoRestart` は `RestartIfNoHandler` になる（[signals.md](signals.md) の DT-SIG-003 の入力） |
| `note` | 「`O_DIRECT` は `EINVAL`」 | Linux との違い。「説明のある差」の表の行へのリンク |
| `tests` | `["REQ-FS-004", "conf:read/1-1"]` | 試験の ID。`Implemented`・`Partial` で空なら CI が失敗 |

表から次の 3 つを作る。

- 入口の振り分け（番号 → 処理の関数）。番号は 0〜511 の配列にし、空きは `ENOSYS` の行で埋める。引くのは配列の添え字 1 回で済む。
- 状態の一覧の文書（開発リポジトリの `docs/syscalls.md` を生成する）。
- 試験の有無の検査（REQ-SYS-009）。

引数の種類は少数に限る。

| 種類 | 取り出し | 検査 | 失敗 |
| --- | --- | --- | --- |
| `Fd` | x の下位 32 ビットを `i32` に | 0 以上。表に開いているか（処理の関数で） | `EBADF` |
| `DirFd` | 同上 | `AT_FDCWD`（-100）か、0 以上 | `EBADF` |
| `Flags<T>` | 下位 32 ビット | 知っているビットだけか。組み合わせの規則（`O_RDONLY`・`O_WRONLY`・`O_RDWR` のどれか 1 つなど） | `EINVAL` |
| `UserPtr<T>` | 64 ビットのアドレス | 型を付けるだけ。範囲は読み書きのときに検査 | `EFAULT` |
| `UserBuf`・`UserBufMut` | アドレスと、次の引数の長さの組 | 長さが `isize::MAX` 以下。アドレス + 長さが 2^48 以下で折り返さない | `EFAULT`・`EINVAL` |
| `UserStr` | アドレス | 上限付きでコピーする（4.4） | `EFAULT`・`ENAMETOOLONG` |
| `Len`・`Int`・`Pid` | そのまま | 種類ごとの範囲 | `EINVAL` |

`Flags<T>` の知らないビットを `EINVAL` にするのは、何も知らせずに無視すると、テストツールが期待した振る舞いが起きずに、別の場所で失敗するためである。Linux が知らないビットを無視するシステムコール（`open` の一部のフラグなど）は、差分テストで確認してから、行の注に「無視する」と書いて合わせる（REQ-SYS-005）。

### 4.3 戻り値と `errno`

カーネル内の失敗は `KError` の 1 つの型で表す（ADR-0051）。

```rust
// Internal error type. Only syscall::dispatch converts it to -errno.
pub enum KError {
    Errno(Errno),       // EBADF, EFAULT, ... visible to user space
    RestartIfSaRestart, // interrupted; restart unless a handler without SA_RESTART ran
    RestartIfNoHandler, // interrupted; restart only if no handler ran (nanosleep, pause, sigsuspend)
}
```

- `Errno` は、Linux の AArch64 の `errno` の値を持つ列挙（`EPERM` = 1、`ENOENT` = 2、`EFAULT` = 14、`EINVAL` = 22、`ENOSYS` = 38 など。値は**未検証**で、ADR-0052 と同じく Linux の上で測った表で確認する）。
- 入口は `Errno(e)` を `-(e as i64)` にして x0 に置く。
- 再開の印は、シグナルの検査（[signals.md](signals.md)）が `-EINTR` か再開に変える。シグナルの検査後に印が残っていたら、カーネルの誤りとして止める（REQ-SYS-002）。デバッグビルドではパニック、リリースのビルドでは `-EINTR` にして記録する。

### 4.4 ユーザーのメモリの読み書き

ADR-0011 の API を次の形にする。

| 関数 | 振る舞い |
| --- | --- |
| `UserPtr<T>::read() -> Result<T, KError>` | `size_of::<T>()` バイトを一度にコピーする。`T` は `abi` の crate の型（`FromBytes` の印を持つもの）に限る |
| `UserPtr<T>::write(&T)` | 同上の書き込み |
| `UserSlice::copy_to(&mut [u8]) -> Result<usize, KError>` | コピーした数を返す。途中のフォルトは ADR-0053 に従う |
| `UserSlice::copy_from(&[u8]) -> Result<usize, KError>` | 同上 |
| `copy_str_from_user(ptr, max) -> Result<KString, KError>` | 0 のバイトまでコピーする。`max` で 0 がなければ `ENAMETOOLONG`（パス）か `E2BIG`（`execve` の引数）か `EINVAL` |
| `UserPtrArray::read_each(max)` | `argv`・`envp`・`iovec` の並び。数の上限を検査してから 1 つずつコピーする |

フォルトからの回復は、次の流れで行う。コピー関数は、決めた小さなアセンブリの関数（`__copy_user`）の中で、`ldtr`・`sttr`（EL0 の権限での読み書き）を使って 1 バイトずつではなく 8 バイトずつコピーする。PAN を使える CPU では、この関数の中だけ PAN を外す必要はない（`ldtr`・`sttr` は EL0 の権限で読み書きするため）。`ldtr`・`sttr` が PAN と関係なく使えるかは、Arm Architecture Reference Manual で確認する（**未検証**）。

```mermaid
sequenceDiagram
  participant H as 処理の関数（read）
  participant C as __copy_user
  participant X as 例外の処理（arch）
  participant M as ページフォルトの処理（memory）
  H->>C: copy_to_user(dst, src, 64)
  C->>C: 範囲の検査（dst + 64 が 2^48 以下）
  C->>X: 2 ページ目の書き込みでデータの中断
  X->>M: アドレスはユーザー空間。領域の表を引いてページを用意できるか
  alt 用意できた（デマンドページング、コピーオンライト）
    M-->>X: コピーした。命令をやり直す
    X-->>C: 続きをコピーする
  else 領域がない・権限がない
    M-->>X: 用意できない
    X->>X: 中断したアドレス（elr）を回復の表で引く。__copy_user の中なので回復の先がある
    X-->>C: 回復の先へ飛ぶ。残りのバイト数を返す
  end
  C-->>H: コピーした数、または EFAULT（ADR-0053）
```

- 回復の表は、`__copy_user` の中の読み書きの命令のアドレスと、飛ぶ先のアドレスの組の、整列した表である。リンクの時に 1 つの区画に集め、起動時に並びを検査する。
- 回復の表に載っていないアドレスで、ユーザーのアドレスのフォルトが起きたら、カーネルの誤りとしてパニックし、クラッシュの記録を残す（observability の領域）。
- ページフォルトの処理が眠る（ディスクからの読み込みは S2 のファイルのマッピングまではないが、ページの割り当ての待ちはありうる）ため、コピー関数はスピンロックを持って呼ばない（ADR-0009）。

### 4.5 構造体の境界の変換

受け渡しの構造体は、`abi` の crate に `#[repr(C)]` で書く（ADR-0052）。カーネル内の表現（inode の情報、時刻の型、シグナルの集合）は自由にし、境界の関数（`to_abi`・`from_abi`）で変換する。

| 構造体 | 使うシステムコール | 変換の注意 |
| --- | --- | --- |
| `stat` | `fstat`、`newfstatat` | 埋めの項目を 0 で埋める（カーネルのメモリを漏らさない） |
| `timespec` | `clock_gettime`、`nanosleep` | `tv_nsec` が 0〜999999999 の外なら `EINVAL` |
| `termios`（カーネルの構成） | `ioctl` の `TCGETS`・`TCSETS*` | `<termios.h>` の形ではなく、カーネルの構成（3 節）。musl が両者を変換する（**未検証**） |
| `winsize` | `TIOCGWINSZ` | |
| `sigaction`（カーネルの構成） | `rt_sigaction` | `sa_handler`・`sa_flags`・`sa_restorer`・`sa_mask` の順（**未検証**） |
| `siginfo_t` | シグナルのフレーム、`waitid`（S1 は対象外） | 128 バイト。使わない項目は 0 |
| `dirent64` | `getdents64` | 可変の長さ。8 バイトの境界に揃える |
| `utsname` | `uname` | 各項目 65 バイト。`sysname` は `<os>` の名前（[userland-and-libc.md](userland-and-libc.md)、L1） |
| `iovec` | `readv`、`writev` | 数の上限 1024（6 節） |

カーネルからユーザーへコピーする構造体は、まず全体を 0 で埋めてから項目を置く。埋めの項目や、使わない項目に、カーネルのスタックの古い値が残らないようにする（[security.md](security.md) の REQ-SEC-004）。

### 4.6 S1 の対象

[quality.md](../quality.md) の 2.2.3 のまとまりごとに、S1 の行を持つ。番号は Linux の AArch64 の汎用の表の値で、記憶による（**未検証**。L2 の結論の後に、決めた出典から書き起こして確認する）。

| まとまり | システムコール（番号） |
| --- | --- |
| ファイルの入出力 | `openat`（56）、`close`（57）、`read`（63）、`write`（64）、`readv`（65）、`writev`（66）、`lseek`（62）、`dup`（23）、`dup3`（24）、`fcntl`（25）、`pipe2`（59）、`fsync`（82）、`ftruncate`（46）、`ioctl`（29） |
| ファイルとディレクトリ | `newfstatat`（79）、`fstat`（80）、`mkdirat`（34）、`unlinkat`（35）、`renameat2`（276）、`linkat`（37）、`symlinkat`（36）、`readlinkat`（78）、`getdents64`（61）、`chdir`（49）、`getcwd`（17）、`faccessat`（48） |
| プロセス | `clone`（220。fork の形だけ）、`execve`（221）、`exit`（93）、`exit_group`（94）、`wait4`（260）、`getpid`（172）、`getppid`（173）、`setpgid`（154）、`getpgid`（155）、`setsid`（157）、`getsid`（156）、`set_tid_address`（96。musl の起動が呼ぶ） |
| シグナル | `kill`（129）、`tgkill`（131）、`rt_sigaction`（134）、`rt_sigprocmask`（135）、`rt_sigpending`（136）、`rt_sigsuspend`（133）、`rt_sigreturn`（139）、`sigaltstack`（132）、`setitimer`（103） |
| 時刻 | `clock_gettime`（113）、`nanosleep`（101） |
| メモリ | `brk`（214）、`mmap`（222。無名だけ）、`munmap`（215）、`mprotect`（226） |
| 権限 | `getuid`（174）、`geteuid`（175）、`getgid`（176）、`getegid`（177）、`setuid`（146）、`setgid`（144）、`fchmodat`（53）、`fchownat`（54）、`umask`（166）（範囲は [security.md](security.md) の ADR-0122） |
| その他 | `uname`（160）、`getrandom`（278）、`reboot`（142。init の電源の切断だけ） |

- `fork` は、AArch64 の汎用の表に `fork` の番号がないため、musl は `clone` に `SIGCHLD` だけを渡して呼ぶ（**未検証**）。S1 の `clone` は、フラグが `SIGCHLD` だけのときを fork として受け、それ以外のフラグは `EINVAL` にする（行の注。スレッドは S2）。
- `time` は AArch64 の汎用の表にない。musl は `clock_gettime` で作る（**未検証**）。

### 4.7 例：`openat` の成功と `EFAULT`

シェルが `cat /etc/motd` を動かし、`cat` が `openat(AT_FDCWD, "/etc/motd", O_RDONLY)` を呼ぶ。

| 段階 | 値 |
| --- | --- |
| `svc` の時のレジスタ | x8 = 56、x0 = 0xffff_ffff_ffff_ff9c（-100 = `AT_FDCWD`）、x1 = 0x0000_ffff_efff_ee10（ユーザーのスタックの上の文字列。スタックの上の端は 0x0000_ffff_f000_0000。[memory.md](memory.md) の 4.1）、x2 = 0（`O_RDONLY`）、x3 = 0 |
| 表を引く | `syscall_table[56]` = `openat`、`args = [DirFd, UserStr, Flags<OpenFlags>, Mode]` |
| 引数の検査 | `DirFd`：-100 なので現在のディレクトリ。`Flags`：0 は知っているビットだけ |
| 文字列のコピー | 0x0000_ffff_efff_ee10 から 4096 バイトを上限にコピーする。10 バイト目（`/etc/motd` の後）が 0 なので、長さ 9 のパス |
| 処理 | VFS がパスを解決し、ファイルの表に項目を作り、記述子 3 を返す |
| 戻り | x0 = 3、`elr_el1` = `svc` の次の命令 |

同じ呼び出しで、x1 にカーネルのアドレス 0xffff_0000_4000_0000 を渡した場合：

| 段階 | 値 |
| --- | --- |
| 範囲の検査 | 0xffff_0000_4000_0000 は 2^48（0x0001_0000_0000_0000）以上 |
| 戻り | コピーを始める前に `KError::Errno(EFAULT)`。x0 = -14（0xffff_ffff_ffff_fff2） |
| 記録 | 数の計測で「`EFAULT` の回数」を 1 増やす。ログは出さない（境界のファジングで大量に出るため） |

x1 がスタックの上の端の手前 3 バイト（0x0000_ffff_efff_fffd。次のページ 0x0000_ffff_f000_0000 は領域の外）を指し、`"/et"` の後に 0 がない場合：`__copy_user` が 0x0000_ffff_f000_0000 でフォルトし、回復の表から戻る。文字列のコピーは途中までの結果を使わず、`EFAULT` を返す（ADR-0053 の例外。文字列と構造体はすべてを写せなければ失敗）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 表にない番号、未実装の番号 | 表を引く | `-ENOSYS`。番号ごとの回数を数え、プロセスごとに最初の 1 回だけ記録する | 試験結果に回数の一覧を添え、どの未実装が呼ばれたかを示す |
| ユーザーのアドレスのフォルト（コピー関数の中） | 回復の表 | アドレスか権限の誤りは `-EFAULT`（ADR-0053）。メモリ不足は `SIGKILL`（[memory.md](memory.md) の DT-MEM-001-10） | なし（利用者の誤り） |
| ユーザーのアドレスのフォルト（コピー関数の外） | 回復の表に載っていない | パニック、クラッシュの記録 | カーネルの誤り。[runbooks/kernel-panic-triage.md](../runbooks/kernel-panic-triage.md) |
| 再開の印がシグナルの検査後に残った | 戻る直前の検査 | デバッグビルドはパニック。リリースは `-EINTR` と記録 | 誤りを直す |
| 構造体の構造の食い違い | ADR-0052 の正解の表との照合（CI） | ビルドの試験の失敗 | `abi` の crate を直す |
| 処理の関数の中のパニック | パニックの処理 | カーネル全体を止める（S1 はプロセスだけを殺す回復をしない） | クラッシュの記録から直す |

## 6. 上限

| 上限 | 値 | 超えたとき |
| --- | --- | --- |
| 引数の数 | 6（x0〜x5） | — |
| 番号の範囲 | 0〜511（表の配列の大きさ） | `ENOSYS` |
| パスの長さ（`PATH_MAX`） | 4096 バイト（終わりの 0 を含む） | `ENAMETOOLONG` |
| 名前の 1 つの部分（`NAME_MAX`） | 255 バイト（ファイルシステムの領域と合わせる） | `ENAMETOOLONG` |
| `iovec` の数（`IOV_MAX`） | 1024 | `EINVAL` |
| 1 回の `read`・`write` の大きさ | 0x7fff_f000 バイトに切り詰める（Linux と同じ値とされる。**未検証**） | 切り詰めた数だけ処理 |
| `execve` の引数と環境の合計 | [processes-and-scheduling.md](processes-and-scheduling.md) で決める | `E2BIG` |

## 7. セキュリティ

- 境界はこの領域の中心である。脅威モデルと、ほかの保護（W^X、PAN、入力の検査）は [security.md](security.md) にある。
- `UserPtr` を経ない読み書きを止める：`arch` と `syscall` の境界の crate の外で、`u64` から生のポインタへの変換を lint で禁じる（ADR-0011 の Confirmation）。
- 検査と使用の間の書き換え（TOCTOU）：構造体と文字列は一度コピーしてから検査する（REQ-SYS-006）。S1 はスレッドがないが、S2 のスレッドで破れないよう、最初からこの形にする。
- カーネルのメモリの漏れ：ユーザーへコピーする構造体は 0 で埋めてから項目を置く（4.5）。
- 番号の表の配列は、番号を添え字に使う前に範囲を検査する（512 以上は `ENOSYS`）。投機の実行で範囲外を読む問題（Spectre の種類 1）への対策は S1 では入れない（[security.md](security.md) の 10 節の問い）。

## 8. テスト

| ID | 種類 | 内容 | 層 |
| --- | --- | --- | --- |
| DT-SYS-001 | 決定表 | 引数の種類ごとの検査（下の表） | ホスト |
| PROP-SYS-001 | 性質 | 任意の番号と引数で、パニックせず、カーネルのアドレスを読み書きしない | VM のファジング |
| PROP-SYS-002 | 性質 | どの戻りも x0 ≥ 0 か、-4095〜-1 で `Errno` の列挙にある値 | VM のファジング |
| PROP-SYS-003 | 性質 | `copy_to_user(dst, src, n)` の後、コピーした数 k について、dst の最初の k バイトが src と一致し、k は dst から最初のコピーできないアドレスまでの長さに等しい | ホスト（コピー関数のモデル）、VM |
| PROP-SYS-004 | 性質 | `abi` の構造体の `to_abi`・`from_abi` の往復で値が変わらない。埋めの項目は 0 | ホスト |
| REQ-SYS-004 の試験 | 正解の表 | 構造体の大きさと位置を、Linux の上で測った表と照合する（ADR-0052） | ホスト（CI） |
| REQ-SYS-009 の試験 | 表の検査 | 「実装」「部分」の行の `tests` が空でない | ホスト（CI） |

DT-SYS-001（引数の検査）：

| 種類 | 入力 | 結果 |
| --- | --- | --- |
| `Fd` | -1 | `EBADF` |
| `Fd` | 0〜1023 で開いていない | `EBADF` |
| `DirFd` | -100 | 現在のディレクトリ |
| `DirFd` | -2 | `EBADF` |
| `Flags<OpenFlags>` | 知らないビット（例：0x4000_0000） | `EINVAL` |
| `Flags<OpenFlags>` | 下位 2 ビットが 3 | `EINVAL`（Linux の扱いは差分テストで確認する。**未検証**） |
| `UserBuf` | 長さ 0、アドレスは何でも | 成功（0 を返す）。アドレスを読まない |
| `UserBuf` | アドレス + 長さ > 2^48 | `EFAULT` |
| `UserBuf` | 長さ > `isize::MAX` | `EINVAL` |
| `UserStr` | 4096 バイトの中に 0 がない | `ENAMETOOLONG` |
| `UserStr` | 途中でコピーできないアドレス | `EFAULT` |

障害注入：

- 境界のファジング（E10-S5）：番号 0〜600、引数は「0、-1、カーネルのアドレス、2^48 の直前、マップされていないページの手前、正しいアドレス」の組み合わせを重みつきで選ぶ。24 時間でパニック 0、カーネルのアドレスの読み書き 0（NFR-005）。カーネルのアドレスの読み書きは、カーネルの空間に置いたカナリアのページの中身が変わらないこと、読み出した値がユーザーに出ないことで見る。
- コピー関数のフォルトの注入：ページの境界をまたぐすべての位置（0〜4095）で、2 ページ目を外してコピー、PROP-SYS-003 を確認する。

## 9. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E4-S1 | 入口（ESR の振り分け、trap frame、`orig_x0`）と `syscall_table` の行の形式、`ENOSYS` と未実装の記録、状態の一覧の生成 | REQ-SYS-001、REQ-SYS-002、REQ-SYS-009、ADR-0050 |
| E4-S2 | `UserPtr`・`UserSlice`・`copy_str_from_user`、`__copy_user` と回復の表 | REQ-SYS-003、REQ-SYS-006、REQ-SYS-007、PROP-SYS-003、ADR-0053 |
| E4-S3 | S1 の対象のシステムコールを、まとまりごとに表へ追加する（4.6） | 各領域の REQ |
| E4-S4 | `abi` の crate、正解の表の測り方と CI の照合 | REQ-SYS-004、PROP-SYS-004、ADR-0052 |
| E4-S5（新） | `KError` と `Errno` の列挙、`-errno` への変換、再開の印の受け渡し | REQ-SYS-002、ADR-0051 |
| E10-S5 | 境界のファジング（この文書の 8 節の引数の選び方） | PROP-SYS-001、PROP-SYS-002 |

## 10. 未解決の問い

- **番号と `errno` の値の出典（法務の確認待ち：L2）。** 案は 3 つある。(a) Linux の UAPI のヘッダーファイルからコピーする、(b) musl（MIT）の AArch64 の番号の表からコピーする、(c) Linux の上で小さな試験の ELF を動かし、`syscall` の番号ごとの振る舞いと `strerror` から測って書き起こす。推奨は (b) で、確認に (c) を使う。(b) も元は Linux の値なので、L2 の結論に含めて判断してもらう。
- **知らないフラグのビットの扱い。** Linux は一部のシステムコールで知らないビットを無視する（`open` が古くからそうだとされる。**未検証**）。`EINVAL` にする本システムの規則と、差分テストの結果が食い違ったら、行ごとに Linux に合わせるかを決める。食い違いの決め方の基準を QA と合わせる。
- **`ldtr`・`sttr` と PAN の関係。** コピー関数で PAN を外さずに済むかを、Arm Architecture Reference Manual で確認する（**未検証**）。済まなければ、ADR-0011 のとおり関数の中で外す。
- **1 回の `read`・`write` の切り詰めの値。** Linux の値（0x7fff_f000）を合わせるかは、差分テストで確認してから決める。

## 11. quality.md・runbooks・data-model への項目

- quality.md：
  - 2.2.2 に PROP-SYS-002〜004 と DT-SYS-001 を足す。
  - 2.1 の仕様レビューのゲートに「システムコールの spec に、`syscall_table` の行（引数の種類、`restart` の値、注）が書いてある」を追加する。
  - 5 節の E4 の合格基準に「構造体の正解の表との照合が通る」を追加する。
- runbooks：
  - kernel-panic-triage に「回復の表に載っていないアドレスでのユーザーのアドレスのフォルト」の見分け方（クラッシュの記録の `far_el1` がユーザー空間、`elr_el1` が `__copy_user` の外）を追加する。
  - 試験結果に添える「呼ばれた未実装の番号の一覧」の読み方を、conformance の手順に足す。
- data-model：
  - `syscall_table` の行の形式（4.2 の項目）をカーネルの主な表として載せる。
  - trap frame の形（x0〜x30、`sp_el0`、`elr_el1`、`spsr_el1`、`tpidr_el0`、`orig_x0`。288 バイト）を載せる。シグナルのフレーム（[signals.md](signals.md)）がこれをコピーする。
  - `abi` の構造体の一覧と、正解の表のファイルの置き場所。
