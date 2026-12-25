# Processes and Scheduling: UNIX 系 OS

プロセスとスケジューラの設計。プロセステーブルと状態の決定表、fork・execve・exit・wait4、ELF の読み込み、待ち行列、レジスタの保存とコンテキストの切り替え、スリープと起床、パイプのバッファを扱う。全体像は [README.md](README.md) にある。

前提となる決定は次のとおり。

- S1 はプロセスごとに 1 本の実行の流れ。全体で 1 つの待ち行列、時間の割り当て 10 ms。スリープは待機チャネルで寝て、起こす側が同じ待機チャネルの待機側をすべて起こす。プロセステーブルの項目を「まとまりのもの」と「実行の流れのもの」に分けて書く（[ADR-0007](../decisions/0007-process-model-and-scheduler.md)）
- fork はコピーオンライト（[ADR-0006](../decisions/0006-virtual-memory-layout-and-cow.md)。[memory.md](memory.md)）
- execve は静的にリンクした ELF。動的リンクは S2（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)）
- ロックの順位は `lock_order` の表で決め、コンテキストの切り替えは待ち行列のロックを持ったまま行い、切り替えた先で外す（[ADR-0009](../decisions/0009-locking-rules-and-lock-order.md)。表は [concurrency-and-smp.md](concurrency-and-smp.md)）
- システムコールの引数の読み書きは `UserPtr` を通す（[ADR-0011](../decisions/0011-user-memory-access-boundary.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0040](../decisions/0040-process-state-decision-table.md) | 状態遷移を決定表 DT-PROC-001 の 1 つの関数 `transition` で行う。スリープは割り込めるスリープと割り込めないスリープを属性で分け、状態は ADR-0007 の 5 つのままにする。停止はユーザーへ戻る時点でだけ適用する。init（PID 1）が終わったらパニックする |
| [0041](../decisions/0041-wait-queues-and-lost-wakeup-rule.md) | 待機チャネルを 64 のバケットに散らした待ち行列で寝かせる。条件のロックを持ったままバケットのロックを取ってから条件のロックを外す手順で、起床の取りこぼしを防ぐ |
| [0042](../decisions/0042-elf-loading-and-exec-commit-point.md) | ELF は exec のときにすべて読んでマップする（要求時に読まない）。検査の上限（セグメント 16 個、ファイル 64 MiB など）を決める。新しいアドレス空間を作り終えるまでは古い空間を残し、戻れない点の後の失敗は `SIGKILL` にする |
| [0043](../decisions/0043-register-save-and-context-switch.md) | ユーザーのレジスタは例外の入口でカーネルのスタックの上にすべて保存する。浮動小数点・SIMD のレジスタは、コンテキストの切り替えのときに毎回保存する。カーネルは浮動小数点・SIMD のレジスタを使わない |
| [0044](../decisions/0044-pipe-buffer-capacity-and-atomicity.md) | パイプのバッファは 64 KiB（16 ページ）、`PIPE_BUF` は 4096。パイプに使うページの合計が物理メモリの 8 分の 1 を超えたら、新しいパイプは 1 ページにする。書き込みと読み込みの振る舞いを決定表 DT-PROC-002・003 にする |

## 1. 範囲

- 扱う：
  - プロセステーブル（まとまりの項目と実行の流れの項目）、PID の採番、プロセス数の上限
  - 状態の決定表と遷移関数
  - `fork`（`clone` の fork に当たる形）、`execve`、`exit`・`exit_group`、`wait4`、`getpid`、`getppid`
  - ELF の検査と読み込み、最初のスタック（`argv`、`envp`、補助の情報）の組み立て
  - 待ち行列、時間の割り当て、アイドル
  - レジスタの保存、コンテキストの切り替え
  - スリープと起床（待機チャネル）
  - パイプのバッファの振る舞い（読む・書く・`PIPE_BUF` の原子性・`EPIPE`）
- 扱わない：
  - シグナルの状態、届け方、ハンドラ、`SIGCHLD` の中身、停止と再開のリクエスト、プロセスグループとセッション（[signals.md](signals.md)）。ここは、シグナルが状態に与えるイベント（割り込めるスリープを起こす、停止させる、終わらせる）を遷移表の行として持つ
  - パイプのファイルの記述子と、ファイルの表への組み込み（[filesystem.md](filesystem.md)）。ここはための振る舞いを決める
  - アドレス空間のコピーと破棄の中身（[memory.md](memory.md)）
  - セカンダリコアの準備、スピンロックの形、他のコアを起こす割り込み（IPI）（[concurrency-and-smp.md](concurrency-and-smp.md)）
  - システムコールの入口と `errno` の変換（[syscalls-and-abi.md](syscalls-and-abi.md)）
  - init とシェルの中身（[terminals-and-shell.md](terminals-and-shell.md)）
  - スレッド（`clone` の `CLONE_VM` など）、futex、動的リンク（S2）

## 2. 要件

| ID | 要件 | NFR・intent |
| --- | --- | --- |
| REQ-PROC-001 | プロセスの状態遷移は、決定表 DT-PROC-001 の行だけで起きる | PROP-PROC-001、ADR-0007 |
| REQ-PROC-002 | fork の子は、親のファイルの記述子（`FD_CLOFORK` のものを除く）・シグナルの設定・アドレス空間のコピーを受け継ぎ、新しい PID を持ち、保留のシグナルと `alarm` を受け継がない | POSIX `fork` |
| REQ-PROC-003 | fork は、PID かプロセス数の上限に当たれば `EAGAIN`、メモリが足りなければ `ENOMEM` を返し、子を作らない | POSIX `fork` |
| REQ-PROC-004 | execve の後、PID・親・プロセスグループ・セッション・ファイルの記述子（`FD_CLOEXEC` のものを除く）・シグナルのマスクと保留を保ち、捕まえていたシグナルを既定に戻す | POSIX `exec` |
| REQ-PROC-005 | execve が戻れない点より前で失敗したら、呼んだプロセスは元のまま動き続け、`-errno` を受け取る | POSIX `exec` |
| REQ-PROC-006 | 終わったプロセスの子（生きているものもゾンビも）は init に付け替わる | POSIX `_exit` |
| REQ-PROC-007 | 終わったプロセスは、親が回収するまでゾンビとして終わりの状態を持つ。親が `SIGCHLD` を無視するか `SA_NOCLDWAIT` を持つなら、ゾンビを残さない | POSIX `_exit`、NFR-004 |
| REQ-PROC-008 | `wait4` の `pid`（-1、0、正、-1 より小さい）と `WNOHANG`・`WUNTRACED`・`WCONTINUED`、`ECHILD`・`EINTR` を POSIX の `waitpid` と Linux の ABI に合わせる | POSIX `waitpid`、ADR-0005 |
| REQ-PROC-009 | 走れるプロセスは、走れるプロセス数 × 10 ms 以内に必ず走る（飢えない） | ADR-0007 |
| REQ-PROC-010 | 起床を取りこぼさない。条件が成り立ったのに眠り続けるプロセスがない | ADR-0007 |
| REQ-PROC-011 | パイプの `PIPE_BUF`（4096 バイト）以下の書き込みは、ほかの書き込みと混ざらない | POSIX `write` |
| REQ-PROC-012 | 読み手のいないパイプへの書き込みは `EPIPE` を返し、`SIGPIPE` を送る。書き手のいない空のパイプの読み込みは 0（ファイルの終わり）を返す | POSIX `write`、Linux `pipe(7)` |
| REQ-PROC-013 | 壊れた ELF（範囲外、重なり、大きすぎる値）でパニックせず、`ENOEXEC` などを返す | intent の守るべき振る舞い |
| REQ-PROC-014 | ユーザーのレジスタ（汎用、浮動小数点・SIMD、`TPIDR_EL0`）は、切り替え後も元のまま戻る。別のプロセスの値が見えない | NFR-005 |
| REQ-PROC-015 | fork と execve と exit と wait4 の 1 回り p50 1 ms 未満（Virtualization.framework、4 コア） | NFR-006 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| fork で受け継ぐもの | ファイルの記述子は同じ開いたファイルの記述を指すコピー（`FD_CLOFORK` を除く）。子は新しい PID と別の親の PID を持つ。保留のシグナルは空、`alarm` は取り消し、時間の計数は 0、ファイルのロックとメモリのロックは受け継がない | POSIX.1-2024 XSH [fork](https://pubs.opengroup.org/onlinepubs/9799919799/functions/fork.html)（2026-12-19） |
| fork のエラー | `EAGAIN`（リソースが足りない、`CHILD_MAX` を超える。必須）、`ENOMEM`（任意） | 同上 |
| exec で保つもの | PID、親、プロセスグループ、セッション、実と補助の利用者・グループ、作業のディレクトリ、`umask`、制御端末、`alarm` の残り、`FD_CLOEXEC` のないファイルの記述子、シグナルのマスクと保留 | POSIX.1-2024 XSH [exec](https://pubs.opengroup.org/onlinepubs/9799919799/functions/exec.html)（2026-12-19） |
| exec のシグナル | 既定は既定のまま、無視は無視のまま（`SIGCHLD` は決めない）、捕まえていたものは既定に戻す | 同上 |
| exec のエラー | `E2BIG`（`argv` と `envp` の合計が `ARG_MAX` を超える）、`ENOEXEC`（形を認めない）、`ENOENT`、`EACCES`、`ETXTBSY` など | 同上 |
| 終わりの扱い | ファイルの記述子を閉じる。子（生きているものもゾンビも）を実装の決めるシステムのプロセスに付け替える。既定ではゾンビになり `SIGCHLD` を親に送る。`SA_NOCLDWAIT` か `SIGCHLD` の無視なら、ゾンビを残さない | POSIX.1-2024 XSH [_exit](https://pubs.opengroup.org/onlinepubs/9799919799/functions/_exit.html)（2026-12-19） |
| `waitpid` | `pid` の -1・正・0・-1 より小さいの意味、`WNOHANG`・`WUNTRACED`・`WCONTINUED`（XSI）、`ECHILD`・`EINTR`・`EINVAL` | POSIX.1-2024 XSH [waitpid](https://pubs.opengroup.org/onlinepubs/9799919799/functions/waitpid.html)（2026-12-19） |
| `wait4` | 規格の外（4.3BSD から）。`rusage` の引数のほかは `waitpid` と同じ | Linux man-pages, [wait4(2)](https://man7.org/linux/man-pages/man2/wait4.2.html)（2026-12-19） |
| パイプの書き込み | `PIPE_BUF` 以下の書き込みは混ざらない。`O_NONBLOCK` で空きが足りなければ何も書かずに `EAGAIN`。`PIPE_BUF` を超える書き込みは、書けた分を返すか `EAGAIN`。読み手がいなければ `EPIPE` と `SIGPIPE` | POSIX.1-2024 XSH [write](https://pubs.opengroup.org/onlinepubs/9799919799/functions/write.html)（2026-12-19） |
| パイプの容量 | Linux 2.6.11 から既定は 16 ページ（65,536 バイト）。使い過ぎの上限を超えると小さくなる。`PIPE_BUF` は Linux で 4096、POSIX の最小は 512。書き手がすべて閉じたら読み込みは 0 | Linux man-pages, [pipe(7)](https://man7.org/linux/man-pages/man7/pipe.7.html)（2026-12-19） |
| PID の上限 | Linux の `pid_max` の既定は 32768。64 ビットの最大は 2^22 | Linux man-pages, [proc_sys_kernel(5)](https://man7.org/linux/man-pages/man5/proc_sys_kernel.5.html)（2026-12-19） |
| 補助の情報（auxv） | `AT_PHDR`、`AT_PHENT`、`AT_PHNUM`、`AT_PAGESZ`、`AT_ENTRY`、`AT_RANDOM`（16 バイトの乱数のアドレス）、`AT_HWCAP`、`AT_UID` など、`AT_SECURE`、`AT_EXECFN` | Linux man-pages, [getauxval(3)](https://man7.org/linux/man-pages/man3/getauxval.3.html)（2026-12-19） |
| ELF の形 | 64 ビットの ELF のヘッダー、プログラムのヘッダー（`PT_LOAD`、`PT_INTERP`）、AArch64 のマシンの番号 183 | 未検証（System V gABI と Arm の AArch64 の ELF の文書をこの日に開いていない） |
| 最初のスタックの並び | `argc`、`argv` のアドレス、NULL、`envp` のアドレス、NULL、補助の情報の組、`AT_NULL`。スタックのアドレスは 16 バイトに揃える | 未検証（同上。AArch64 の手続きの呼び出しの規約と System V の ABI を開いていない） |
| プロセスの状態の名前 | POSIX は状態の一覧を決めない（ゾンビ、停止だけが文に出る） | POSIX.1-2024 の上の各節の文から判断 |

## 4. 設計

### 4.1 プロセステーブル

ADR-0007 に従い、項目を「まとまり（`Process`）」と「実行の流れ（`Task`）」に分ける。S1 は 1 つの `Process` に 1 つの `Task` で、`tid` = `pid` である。

| まとまり（`Process`） | 実行の流れ（`Task`） |
| --- | --- |
| `pid`、親（`ppid`）、子の一覧 | `tid`、状態（DT-PROC-001）、スリープの属性（割り込める・割り込めない）、待機チャネル |
| プロセスグループ、セッション（signals の領域） | カーネルのスタック（16 KiB）、保存した呼び出し先保存のレジスタ（`Context`） |
| アドレス空間（memory の領域） | 例外の入口で保存したユーザーのレジスタ（`TrapFrame`、カーネルのスタックの上端） |
| ファイルの表、作業のディレクトリ、`umask`（filesystem の領域） | 浮動小数点・SIMD のレジスタの保存場所 |
| シグナルの設定（signals の領域） | シグナルのマスク、実行の流れ宛ての保留（signals の領域） |
| 終わりの状態（`exit_code`）、時間の計数 | 走っているコアの番号（再スケジュールフラグ `need_resched` は、コアごとの `PerCpu` に置く。[concurrency-and-smp.md](concurrency-and-smp.md) の 4.2 節） |
| 利用者とグループ（security の領域） | — |

- プロセステーブルは、PID から `Process` を引く表と、親子のツリーの 2 つ。どちらも 1 つのスピンロック（`proc_tree`）で守る。
- **PID の採番**：1〜32767（Linux の `pid_max` の既定と同じ範囲）。前に渡した番号の次から順に探し、使われている番号（生きたプロセス、ゾンビ、その番号のプロセスグループ・セッションがまだあるもの）を飛ばす。
- **プロセス数の上限**：S1 は全体で 1024。超えたら fork は `EAGAIN`。

### 4.2 状態と遷移（ADR-0040）

状態は ADR-0007 の 5 つ（`Runnable`、`Running`、`Sleeping`、`Stopped`、`Zombie`）で、`Sleeping` は属性（割り込める・割り込めない）を持つ。fork の途中のプロセスは、表に入れるまでほかから見えないので、状態を持たない。遷移は 1 つの関数 `transition(task, event)` だけが行い、決定表にない組はカーネルの誤りとしてパニックし記録する（PROP-PROC-001）。

```mermaid
stateDiagram-v2
    [*] --> Runnable: fork の完了
    Runnable --> Running: dispatch
    Running --> Runnable: preempt・yield
    Running --> Sleeping: sleep（割り込める・割り込めない）
    Sleeping --> Runnable: wakeup・割り込める眠りへのシグナル
    Running --> Stopped: ユーザーへ戻る時点の停止
    Stopped --> Runnable: SIGCONT・SIGKILL
    Running --> Zombie: exit
    Zombie --> [*]: reap
```

決定表が正で、図はその要約である。

| ID | 現在の状態 | イベント | 条件 | 次の状態 | 付随する処理 |
| --- | --- | --- | --- | --- | --- |
| DT-PROC-001-01 | （なし） | `fork_done` | 子の準備がすべてできた | `Runnable` | 待ち行列の末尾に入れる。アイドルのコアがあれば起こす |
| DT-PROC-001-02 | `Runnable` | `dispatch` | — | `Running` | 待ち行列から外し、コアの番号を記す |
| DT-PROC-001-03 | `Running` | `preempt` | 時間の割り当てを使い切った（タイマーの割り込みで `need_resched`） | `Runnable` | 末尾に入れる |
| DT-PROC-001-04 | `Running` | `yield` | — | `Runnable` | 末尾に入れる |
| DT-PROC-001-05 | `Running` | `sleep` | 割り込める、保留の届けるべきシグナルがない | `Sleeping`（割り込める） | 待機チャネルのバケットに入れる（ADR-0041） |
| DT-PROC-001-06 | `Running` | `sleep` | 割り込める、保留の届けるべきシグナルがある | `Running` | 眠らずに `EINTR` の印を返す |
| DT-PROC-001-07 | `Running` | `sleep` | 割り込めない | `Sleeping`（割り込めない） | バケットに入れる |
| DT-PROC-001-08 | `Sleeping` | `wakeup` | 待機チャネルが合う | `Runnable` | バケットから外し、末尾に入れる |
| DT-PROC-001-09 | `Sleeping`（割り込める） | `signal_wake` | 届けるべきシグナルが来た（`SIGKILL` を含む） | `Runnable` | バケットから外す。スリープから戻った関数は `EINTR` を返す（再開の規則は signals の領域） |
| DT-PROC-001-10 | `Sleeping`（割り込めない） | `signal_wake` | — | `Sleeping`（割り込めない） | 何もしない。シグナルは起きた後に届ける |
| DT-PROC-001-11 | `Running` | `stop` | ユーザーへ戻る時点で、停止のリクエストがある | `Stopped` | 親に通知する（`WUNTRACED`、signals の領域） |
| DT-PROC-001-12 | `Stopped` | `continue` | `SIGCONT` | `Runnable` | 親に通知する（`WCONTINUED`） |
| DT-PROC-001-13 | `Stopped` | `kill` | `SIGKILL` | `Runnable` | 走ったらユーザーへ戻る時点で終わる |
| DT-PROC-001-14 | `Running` | `exit` | PID が 1 でない | `Zombie` | 4.5 の手順 |
| DT-PROC-001-15 | `Running` | `exit` | PID が 1 | （パニック） | init の終わりは回復できない。記録してパニック |
| DT-PROC-001-16 | `Zombie` | `reap` | 親の `wait4`、または自動の回収 | （表から消す） | PID を戻す |
| DT-PROC-001-17 | `Runnable`・`Sleeping`・`Stopped` | `exit` | — | （誤り） | 終わるのは走っているときだけ。パニックし記録 |

`Runnable` と `Sleeping` のプロセスへの停止のリクエストは、フラグを立てるだけで、状態は変えない。割り込める眠りなら起こし（DT-PROC-001-09）、ユーザーへ戻る時点で DT-PROC-001-11 を通す。これで、カーネル内の途中（ロックやリソースを持った状態）でプロセスが止まることがない。

### 4.3 スケジューラ

- 全体で 1 つの待ち行列（先に入れたものから走らせる）。スピンロック（`runqueue`）で守る（ADR-0007）。
- 時間の割り当ては 10 ms。各コアの汎用タイマーを、走らせ始めた時刻から 10 ms 後に割り込むように設定する。割り込みは `need_resched` を立てるだけで、切り替えはユーザーへ戻る時点か、カーネルが眠る時点で行う（カーネルの中では横取りしない。[concurrency-and-smp.md](concurrency-and-smp.md) の ADR-0102）。
- 走るものがないコアは、アイドルの実行の流れ（コアごとに 1 つ、表に入れない）で `wfi` を待つ。待ち行列に入れたときにアイドルのコアがあれば、そのコアに再スケジュールの IPI を送る。
- 優先度は S1 では持たない（`nice` は対象の表にない）。
- 公平さ：起きたものも、時間を使い切ったものも、末尾に入れる。待ち行列の長さを n とすると、走れるプロセスは n × 10 ms 以内に走る（REQ-PROC-009）。

```mermaid
sequenceDiagram
  participant T as タイマーの割り込み
  participant A as コア 0（プロセス A）
  participant Q as 待ち行列
  participant B as プロセス B
  T->>A: 10 ms が経った（need_resched を立てる）
  A->>A: ユーザーへ戻る前に need_resched を見る
  A->>Q: runqueue のロックを取り、A を末尾に入れる（preempt）
  Q-->>A: 先頭の B を外す（dispatch）
  A->>B: ロックを持ったまま切り替え
  B->>Q: 切り替えた先で runqueue のロックを外す
  B->>B: タイマーを 10 ms 後に設定してユーザーへ戻る
```

### 4.4 レジスタの保存とコンテキストの切り替え（ADR-0043）

- **例外の入口**：EL0 からの例外（システムコール、割り込み、フォルト）で、汎用レジスタ x0〜x30、`SP_EL0`、`ELR_EL1`、`SPSR_EL1`、`TPIDR_EL0` と、中断したシステムコールの再開のための最初の x0（`orig_x0`。[syscalls-and-abi.md](syscalls-and-abi.md)）を、カーネルのスタックの上端の `TrapFrame`（288 バイト。16 バイトの倍数）に保存する。
- **切り替え**：`switch(from, to)` は呼び出し先保存のレジスタ（x19〜x29、x30、`sp`）だけを `Context` に保存して戻す。待ち行列のロックを持ったまま呼び、切り替えた先の最初の処理（`finish_switch`）で外す。
- **浮動小数点・SIMD**：q0〜q31、`FPCR`、`FPSR`（520 バイト）は、ユーザーのプロセスを切り替えるときに毎回保存し、戻す。遅らせる方式（使ったときに例外で保存する）は、計測で必要になったら S3 で検討する。
- **カーネルは浮動小数点・SIMD のレジスタを使わない**。使うと、例外の入口のたびに保存が必要である。コンパイラが `memcpy` などで SIMD のレジスタを使わないよう、ビルドの対象の設定で止める（ADR-0001 との関係は 10 節）。
- **新しいプロセスの始まり**：fork の子の `Context` は、`fork_return`（ロックを外し、`TrapFrame` の x0 を 0 にしてユーザーへ戻る）から始まるように作る。

### 4.5 fork・execve・exit・wait4

**fork。** 失敗したら、作りかけのものを逆の順に捨て、子を表に入れない。

1. プロセス数と PID を確認し、PID を取る（だめなら `EAGAIN`）。
2. `Process` と `Task`、カーネルのスタック（16 KiB）を割り当てる（だめなら `ENOMEM`）。
3. アドレス空間をコピーする（コピーオンライト。memory の領域）。
4. ファイルの表をコピーする（開いたファイルの参照数を +1。`FD_CLOFORK` を閉じる）。
5. シグナルの設定をコピーし、保留を空、`alarm` を取り消す（signals の領域）。
6. `TrapFrame` をコピーし、子の x0 を 0 にする。
7. 親子のツリーに入れ、DT-PROC-001-01 で `Runnable` にする。親には子の PID を返す。

**execve（ADR-0042）。** 新しいアドレス空間を作り終えるまで、古い空間を残す。

```mermaid
sequenceDiagram
  participant P as プロセス
  participant E as execve
  participant F as ファイルシステム
  participant M as 仮想記憶
  P->>E: execve(path, argv, envp)
  E->>E: path・argv・envp をコピーする（ARG_MAX 128 KiB、超えたら E2BIG）
  E->>F: 開いて実行権限を確認し、すべて読む（64 MiB まで）
  E->>E: ELF のヘッダーとセグメントを検査（だめなら ENOEXEC）
  E->>M: 新しいアドレス空間を作り、セグメントとスタックをマップする
  Note over E: ここまでの失敗は -errno を返し、元のまま動く
  E->>M: 戻れない点：古い空間と入れ替え、古い空間を捨てる
  E->>E: FD_CLOEXEC を閉じ、捕まえていたシグナルを既定に戻す
  E-->>P: 新しい入口のアドレスとスタックでユーザーへ戻る
```

ELF の検査の決まり（REQ-PROC-013）：

| 検査 | 失敗のとき |
| --- | --- |
| 先頭のマジックナンバー `0x7f 'E' 'L' 'F'`、64 ビット、リトルエンディアン、マシンの番号 183（AArch64） | `ENOEXEC` |
| 種類が `ET_EXEC`、または `PT_INTERP` のない `ET_DYN`（静的な位置独立の実行ファイル） | `ENOEXEC` |
| `PT_INTERP` がある（動的リンク） | `ENOEXEC`（S2 まで。説明のある差の候補） |
| プログラムのヘッダーが 64 個以下、`PT_LOAD` が 16 個以下 | `ENOEXEC` |
| `p_offset + p_filesz` がファイルの大きさ以下、`p_filesz ≤ p_memsz`、和が折り返さない | `ENOEXEC` |
| `p_vaddr` と `p_offset` の 4096 での余りが等しい | `ENOEXEC` |
| セグメントがユーザー空間に収まり、互いに重ならず、スタックと `mmap` の領域に食い込まない | `ENOEXEC` |
| 入口のアドレスが、実行できるセグメントの中にある | `ENOEXEC` |
| ファイルが 64 MiB 以下 | `ENOEXEC` |

- `ET_DYN` は基点 `0x0000_0040_0000_0000` に置く（配置を乱数でずらすかは security の領域）。
- セグメントは exec のときにすべて読み、0 で埋めたページにコピーする。BSS は 0 のまま。読み込みの失敗はこの段階で `EIO` になり、走り出した後のフォルトで読み込みの失敗が起きない。
- 最初のスタックには、文字列（`argv`、`envp`、`AT_EXECFN`）、`AT_RANDOM` の 16 バイト（カーネルの乱数の生成器から。ADR-0123）、補助の情報（`AT_PHDR`、`AT_PHENT`、`AT_PHNUM`、`AT_PAGESZ`=4096、`AT_ENTRY`、`AT_UID`・`AT_EUID`・`AT_GID`・`AT_EGID`、`AT_SECURE`=0、`AT_HWCAP`、`AT_RANDOM`、`AT_EXECFN`、`AT_NULL`）、`envp`、`argv`、`argc` を上から置き、アドレスを 16 バイトに揃える。
- 戻れない点の後で失敗したら（S1 ではページテーブルの予備が尽きたときだけ）、そのプロセスに `SIGKILL` を送る。

**exit。**

1. ファイルの表を閉じる（パイプの書き手が減れば読み手を起こす）。
2. TTBR0 をカーネルだけの空間（ASID 0）に替えてから、アドレス空間を捨てる。
3. `proc_tree` のロックの中で、子を init に付け替える。付け替えた子にゾンビがあれば init を起こす。
4. 終わりの状態を記し、DT-PROC-001-14 で `Zombie` にする。
5. 親が `SIGCHLD` を無視するか `SA_NOCLDWAIT` なら、自分で回収の印を付け、親を待たずに表から消す。そうでなければ親に `SIGCHLD` を送り（signals の領域）、親の待機チャネルを起こす。
6. スケジューラに切り替える。カーネルのスタックは、自分の上では捨てられないので、切り替えた先の `finish_switch` が捨てる。ゾンビはカーネルのスタックを持たない。

**wait4。** `pid` の意味と `WNOHANG`・`WUNTRACED`・`WCONTINUED` は POSIX の `waitpid` のとおり。合う子がなければ `ECHILD`。合う子がいて、どれも報告するものがなければ、自分の `Process` を待機チャネルにして割り込めるスリープに入る（シグナルで `EINTR`）。`rusage` は、`ru_utime`・`ru_stime` を時間の計数から入れ、ほかは 0 にする（説明のある差の候補）。

### 4.6 スリープと起床（ADR-0041）

待機チャネル（カーネルのアドレスの値）を、64 のバケットに散らした待ち行列で持つ。バケットごとに 1 つのスピンロック（`waitq`）。起こす側は、同じ待機チャネルの待機側をすべて起こし、待機側は起きた後に条件を確認し直す（ADR-0007）。

起床の取りこぼしを防ぐ手順：

```mermaid
sequenceDiagram
  participant R as 読み手（眠る側）
  participant C as 条件のロック（pipe）
  participant W as バケットのロック（waitq）
  participant X as 書き手（起こす側）
  R->>C: ロックを取り、バッファが空と確認する
  R->>W: 条件のロックを持ったままバケットのロックを取る
  R->>C: 条件のロックを外す
  R->>W: 自分をバケットに入れ Sleeping にし、runqueue を取ってからバケットのロックを外して切り替える
  X->>C: ロックを取り、ために書く
  X->>W: バケットのロックを取り、同じ待機チャネルの待機側をすべて Runnable にする
  X->>C: ロックを外す
  R->>C: 起きたらロックを取り直し、条件を確認し直す
```

読み手が条件を確認してからバケットに入るまでの間、条件のロックかバケットのロックのどちらかを必ず持っている。書き手は条件を変えた後にバケットのロックを取るので、読み手がバケットに入る前に起こしが走ることはない。ロックの順位は、条件のロック < `waitq` < `runqueue` である（[concurrency-and-smp.md](concurrency-and-smp.md) の表）。

### 4.7 パイプのバッファ（ADR-0044）

- ためは 64 KiB（16 ページ）の環。ページは書いたときに割り当てる。パイプに使うページの合計が物理メモリの 8 分の 1（128 MiB で 16 MiB）を超えたら、新しいパイプのバッファは 1 ページにする（Linux の振る舞いに倣う）。
- `PIPE_BUF` は 4096。
- ためと、読み手の数・書き手の数を、1 つのスピンロック（`pipe`）で守る。待機チャネルは、読み取り側と書き込み側で別にする。
- スピンロックの間はユーザーのメモリに触れない（ADR-0009）。書き込みは、ユーザーの値を 4096 バイトずつロックの外でカーネルの一時的なページにコピーし、ロックの中でために移す。4096 バイト以下の書き込みは、1 回のコピーでまとめて移すので混ざらない。読み込みは逆の順にする。

書き込みの決定表：

| ID | 読み手 | 書く長さ n | 空き | `O_NONBLOCK` | 振る舞い |
| --- | --- | --- | --- | --- | --- |
| DT-PROC-002-01 | 0 | どれでも | — | どれでも | `EPIPE` と `SIGPIPE` |
| DT-PROC-002-02 | 1 以上 | n ≤ 4096 | ≥ n | どれでも | すべて書いて n を返す（混ざらない） |
| DT-PROC-002-03 | 1 以上 | n ≤ 4096 | < n | なし | 空きが n 以上になるまで眠る（割り込める）。起きたら 01 から引き直す |
| DT-PROC-002-04 | 1 以上 | n ≤ 4096 | < n | あり | 何も書かずに `EAGAIN` |
| DT-PROC-002-05 | 1 以上 | n > 4096 | ≥ 1 | なし | 書けるだけ書き、残りは空きを待って続ける。すべて書いたら n を返す |
| DT-PROC-002-06 | 1 以上 | n > 4096 | ≥ 1 | あり | 書けるだけ書いて、書いた長さを返す |
| DT-PROC-002-07 | 1 以上 | n > 4096 | 0 | あり | `EAGAIN` |
| DT-PROC-002-08 | — | — | — | なし | 眠っている間にシグナル：まだ何も書いていなければ `EINTR`（再開の規則は signals の領域）、書いていればその長さを返す |
| DT-PROC-002-09 | 眠っている間に 0 になった | — | — | なし | 書いた分があればその長さ、なければ `EPIPE` と `SIGPIPE` |

読み込みの決定表：

| ID | ための中 | 書き手 | `O_NONBLOCK` | 振る舞い |
| --- | --- | --- | --- | --- |
| DT-PROC-003-01 | 1 バイト以上 | どれでも | どれでも | 求めた長さと中の長さの小さいほうを返す。書き込み側のスリープを起こす |
| DT-PROC-003-02 | 空 | 0 | どれでも | 0（ファイルの終わり） |
| DT-PROC-003-03 | 空 | 1 以上 | あり | `EAGAIN` |
| DT-PROC-003-04 | 空 | 1 以上 | なし | 眠る（割り込める）。シグナルで `EINTR` |

### 4.8 例：シェルが `ls | wc -l` を動かす

4 コア、512 MiB の VM。シェルは PID 7。

| 時刻（相対） | イベント | 表と状態 |
| --- | --- | --- |
| 0 µs | シェルが `pipe2` で fd 3（読む）と fd 4（書く）を作る | ためは 0 ページ |
| 20 µs | シェルが fork → 子 PID 12（`ls` になる）。37 ページを読み出し専用で共有 | 子は `Runnable`、待ち行列の長さ 1。アイドルのコア 1 に IPI |
| 45 µs | シェルが fork → 子 PID 13（`wc` になる） | 長さ 2。コア 2 に IPI |
| 60 µs | コア 1 で PID 12 が fd 4 を fd 1 に `dup3` し、`execve("/bin/ls")`。ELF 1.2 MiB を読み、PT_LOAD 2 つをマップする。戻れない点の後、古い空間を捨てる | ASID 12 を消して返し、新しい ASID 14 を取る（ADR-0033） |
| 65 µs | コア 2 で PID 13 が fd 3 を fd 0 にし、`execve("/bin/wc")` | — |
| 400 µs | PID 13 が `read(0)`：バッファが空、書き手 1 → DT-PROC-003-04 で眠る | PID 13 は `Sleeping`（割り込める）、印は「パイプ P の読み取り側」 |
| 450 µs | PID 12 が 1 行 23 バイトずつ、合わせて 3,128 バイトを `write(1)`（DT-PROC-002-02）。最初の書き込みで PID 13 を起こす | ため 1 ページ。PID 13 は `Runnable` |
| 900 µs | PID 12 が exit。fd 1 を閉じて書き手が 0 になり、読み取り側を起こす。PID 7 に `SIGCHLD` | PID 12 は `Zombie`、カーネルのスタックはコア 1 の `finish_switch` が捨てる |
| 950 µs | PID 13 が残りを読み、次の `read` で 0（DT-PROC-003-02）。「136」を出して exit | PID 13 は `Zombie` |
| 1,000 µs | シェルの `wait4(-1)` が 12 と 13 を回収 | PID 12・13 を戻す。ためのページを返す |

時刻は見積もりで、NFR-006 の 1 ms の目標に合わせた予算の例である。計測の方法は [capacity.md](capacity.md) で決める。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| PID・プロセス数の上限 | fork の 1 段目 | `EAGAIN` | プロセスが終われば戻る |
| fork の途中のメモリ不足 | 割り当ての失敗 | 作りかけを逆の順に捨て、`ENOMEM` | — |
| 壊れた ELF | 4.5 の検査 | `ENOEXEC`、元のプロセスのまま | — |
| exec の戻れない点の後の失敗 | ページテーブルの予備の不足 | `SIGKILL` と記録 | — |
| 決定表にない遷移 | `transition` | パニックとクラッシュの記録（PROP-PROC-001） | 誤りを直す |
| init の終わり | DT-PROC-001-15 | パニック | init の誤りを直す |
| 起床の取りこぼし（眠り続ける） | 長時間負荷試験の監視（同じ待機チャネルで 60 秒以上眠るプロセスの記録） | 記録に警告（割り込めない眠りだけ） | 手順の誤りを直す |
| ゾンビのたまり | 長時間負荷試験のゾンビの数 | 記録 | 親の回収の誤りか、自動の回収の誤りを直す |

## 6. 上限

| 項目 | S1 の値 | 超えたとき |
| --- | --- | --- |
| プロセス数（全体） | 1024 | fork は `EAGAIN` |
| PID | 1〜32767 | 一巡して空きを探す。空きがなければ `EAGAIN` |
| `ARG_MAX`（`argv` と `envp` の文字列とアドレスの合計） | 128 KiB | `E2BIG` |
| ELF のファイル | 64 MiB | `ENOEXEC` |
| `PT_LOAD` の数 | 16 | `ENOEXEC` |
| 時間の割り当て | 10 ms | — |
| カーネルのスタック | 16 KiB | ガードページでパニック（memory の領域） |
| パイプのバッファ | 64 KiB（使い過ぎのときは 4 KiB） | 書き手は眠るか `EAGAIN` |
| `PIPE_BUF` | 4096 | — |
| 待機チャネルのバケット | 64 | — |

## 7. セキュリティ

- exec の後に古いアドレス空間を必ず捨て、ASID を消してから返す（memory の領域）。
- 切り替えで、浮動小数点・SIMD のレジスタも保存して戻すので、前のプロセスの値が次のプロセスに見えない（REQ-PROC-014）。新しいプロセスの浮動小数点・SIMD のレジスタは 0 で始める。
- `TrapFrame` の `SPSR_EL1` は、ユーザーへ戻る前に、EL0 で戻る値であることを確認する（`rt_sigreturn` でユーザーが書き換えうる。signals の領域と合わせる）。
- ELF の検査は、ハードウェアに依存しない crate に置き、ホストでファジングする（E12-S3）。
- 利用者を変える実行（set-user-ID）は S1 では扱わない。`AT_SECURE` は常に 0（S2 で security の領域と合わせる）。

## 8. テスト

| ID | 性質・試験 | どこで |
| --- | --- | --- |
| PROP-PROC-001 | 状態の決定表にない遷移は起きない | ホスト（`transition` にすべての状態とイベントの組を与える）、VM（デバッグビルドで `transition` の誤りが 0） |
| PROP-PROC-002 | fork と exit と wait4 の任意の列の後、ゾンビの数 = 回収されていない終わった子の数。すべて回収した後、PID とプロセステーブルの項目がすべて戻る | ホスト（模擬）、VM（4 コアの負荷） |
| PROP-PROC-003 | 親が先に終わった子は、必ず init の子になる | VM |
| PROP-PROC-004 | 走れるプロセスは、待ち行列の長さ × 10 ms（と、エミュレーションの場の許す幅）以内に走る | ホスト（スケジューラのモデル）、VM |
| PROP-PROC-005 | スリープと起床の手順で、条件が成り立った後に眠り続ける待機側がない | ホスト（loom で、眠る側と起こす側のすべての交ざり方を試す。[concurrency-and-smp.md](concurrency-and-smp.md)） |
| PROP-PROC-006 | `PIPE_BUF` 以下の書き込みは、複数の書き手が同時に書いても混ざらない | VM |
| PROP-PROC-007 | 切り替えの前後で、ユーザーのレジスタ（汎用、浮動小数点・SIMD、`TPIDR_EL0`）がすべて同じ | VM（2 つのプロセスが別の値を入れて回し続ける） |
| DT-PROC-001 | 状態の決定表の全行 | ホスト |
| DT-PROC-002・003 | パイプの書き込み・読み込みの全行 | ホスト（ための crate）、VM |
| — | ELF の検査の全行と、壊れた ELF のファジング | ホスト |
| — | `fork`・`execve`・`_exit`・`wait`・`waitpid`・`getpid`・`getppid` の適合性テストと、Linux との差分テスト | QEMU |

障害注入：

- 割り当ての失敗の注入（memory の領域）を fork と exec の各段階に適用し、元のプロセスが元のまま動くこと（REQ-PROC-005）を確認する。
- exec の読み込みに virtio-blk の読み込みの失敗を注入し、`EIO` が返ることを確認する。

## 9. Story の候補

| Story | 中身 | 要件 |
| --- | --- | --- |
| E3-S1 | プロセステーブルと状態の決定表（ADR-0040） | REQ-PROC-001、PROP-PROC-001、DT-PROC-001 |
| E3-S2 | レジスタの保存、コンテキストの切り替え、時間の割り当て（ADR-0043） | REQ-PROC-009、REQ-PROC-014、PROP-PROC-004・007 |
| E3-S3 | fork（E2-S6 と合わせる） | REQ-PROC-002・003 |
| E3-S4 | ELF の解析の crate と execve（ADR-0042） | REQ-PROC-004・005・013 |
| E3-S5 | exit・wait4、孤児の付け替え、ゾンビの回収 | REQ-PROC-006・007・008、PROP-PROC-002・003 |
| E3-S6 | スリープと起床（ADR-0041）、パイプのバッファ（ADR-0044） | REQ-PROC-010・011・012、PROP-PROC-005・006、DT-PROC-002・003 |
| E3-S7（新） | 1 回りの速さの計測（E14-S3 の計測ツールと合わせる） | REQ-PROC-015 |

## 10. 未解決の問い

- **カーネルの浮動小数点・SIMD の禁止と ADR-0001 の対象。** 解決（2026-12-23、DOC-035）：カーネルの対象を、浮動小数点を使わない `aarch64-unknown-none-softfloat` に揃えた（[ADR-0150](../decisions/0150-toolchain-pinning-and-reproducible-build.md)）。例外の入口で浮動小数点・SIMD のレジスタを保存しない。
- `PT_INTERP` のある ELF に `ENOEXEC` を返すのを、説明のある差に入れるか（Linux は解釈のツールを動かす）。推奨は入れる（S2 で動的リンクを入れるまで）。
- `#!` で始まるスクリプトは、S1 のカーネルでは扱わない（P9。2026-12-23 に PM が決定）。シェルが `ENOEXEC` を受けて自分で読む形にする。musl の `execvp` が `ENOEXEC` で `/bin/sh` を呼ぶかは未検証。terminals-and-shell の領域と合わせる。
- `wait4` の `rusage` の時間以外の項目を 0 にする差を、説明のある差に入れるか（QA）。
- 時間の割り当ての 10 ms が、エミュレーション（CI の QEMU）でも試験の時間に収まるか（capacity の領域）。

## 11. quality.md・runbooks・data-model への項目

- quality.md の 2.2.2：PROP-PROC-002〜007、DT-PROC-001〜003 を足す。
- quality.md の 2.2.3 の説明のある差の候補：`PT_INTERP` の ELF に `ENOEXEC`、`wait4` の `rusage` の多くの項目が 0、`#!` のスクリプトをカーネルで扱わない（P9）。
- runbooks の 2 節の上限：プロセス数 1024、PID 32767、`ARG_MAX` 128 KiB、ELF 64 MiB、時間の割り当て 10 ms、パイプ 64 KiB・`PIPE_BUF` 4096。
- runbooks の 4 節：長時間負荷試験で「同じ待機チャネルで 60 秒以上眠る」記録やゾンビのたまりが出たときの調べ方（眠っている待機チャネルと、最後に起こした者を記録から引く）。
- data-model：`Process` と `Task` の項目（4.1 の表）、`TrapFrame`（288 バイト、`orig_x0` を含む）と `Context` の形、待機チャネルのバケット、パイプのバッファの形。
