# シグナル: UNIX 系 OS

この領域の設計。全体像は [README.md](README.md) にある。シグナルの状態（処理の設定、保留、シグナルマスク）、送る（`kill`、カーネル内のイベント）、届ける（EL0 へ戻る直前）、ハンドラのフレームと `rt_sigreturn`、既定の動作（終わる・止まる・続ける・無視する）、プロセスグループとセッション、ジョブ制御、システムコールの中断と再開を扱う。

前提となる決定は次のとおり。

- S1 はプロセスごとに 1 本の実行の流れ。プロセスの状態は `Runnable`・`Running`・`Sleeping`・`Stopped`・`Zombie` で、遷移は processes-and-scheduling の決定表に従う。項目は「まとまりのもの」と「実行の流れのもの」に分けて書く（[ADR-0007](../decisions/0007-process-model-and-scheduler.md)）
- シグナルの番号、`sigaction` と `siginfo_t` の形は Linux の AArch64 の ABI に合わせる（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)、[ADR-0052](../decisions/0052-abi-struct-layout-golden-table.md)）
- 中断されたシステムコールは、内部の再開の印（`RestartIfSaRestart`・`RestartIfNoHandler`）で返る（[ADR-0051](../decisions/0051-internal-error-type-and-errno-mapping.md)、[syscalls-and-abi.md](syscalls-and-abi.md)）
- ハンドラのフレームはユーザーのスタックに書く。書き込みは `UserPtr` を通す（[ADR-0011](../decisions/0011-user-memory-access-boundary.md)）
- スピンロックを持っている間と割り込み処理の中では眠らない（[ADR-0009](../decisions/0009-locking-rules-and-lock-order.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0060](../decisions/0060-signal-frame-and-sigreturn-checks.md) | ハンドラのフレームは `siginfo_t` と `ucontext_t` を Linux の形で置き、浮動小数点のレジスタを含める。戻りのアドレスは `SA_RESTORER` の `sa_restorer`、なければカーネルが全プロセスにマップする読み出しと実行だけのページのシグナルトランポリン。`rt_sigreturn` は `pstate` を EL0 の値に限り、`SIGKILL`・`SIGSTOP` をシグナルマスクから外す |
| [0061](../decisions/0061-signal-delivery-point-and-order.md) | 届けるのは EL0 へ戻る直前だけ。1 回の戻りで 1 つのフレームを作る。順序は、同期の例外のシグナル → `SIGKILL` → 番号の小さい順。シグナルマスクにある無視のシグナルは保留に残す。`A` の既定の動作はコアのファイルを書かず、終了状態のコアダンプのフラグも立てない |
| [0062](../decisions/0062-process-groups-sessions-and-orphans.md) | プロセスグループとセッションは、プロセステーブルの項目（`pgid`・`sid`）と、グループごとの数の表で持つ。孤立の判定は、終わる・グループを移るたびに、影響を受けるグループだけで行い、止まった者がいる孤立したグループに `SIGHUP` と `SIGCONT` を送る |

## 1. 範囲

- 扱う：
  - シグナルの番号と既定の動作の表
  - プロセスごとのシグナルの状態（処理設定の表、保留の集合、シグナルマスク、代替スタック、`setitimer` の時計）
  - 生成：`kill`、`tgkill`、カーネル内のイベント（例外、子の終了、パイプ、端末、時計）、生成時点の決定表
  - 配達：EL0 へ戻る直前の検査、配達の決定表、ハンドラのフレーム、`rt_sigreturn`
  - 停止と再開（`SIGSTOP`・`SIGTSTP`・`SIGTTIN`・`SIGTTOU` と `SIGCONT`）
  - `SIGCHLD` と `wait4` の関わり（`SA_NOCLDSTOP`・`SA_NOCLDWAIT`・`SIGCHLD` の無視）
  - プロセスグループとセッション（`setpgid`・`getpgid`・`setsid`・`getsid`）、孤立したプロセスグループ
  - システムコールの中断と再開の決定表（DT-SIG-003）
  - `rt_sigsuspend`・`pause` の形、`alarm`（`setitimer` の `ITIMER_REAL`）
- 扱わない：
  - プロセスの状態の決定表そのもの（[processes-and-scheduling.md](processes-and-scheduling.md)）。ここは、シグナルが起こすイベント（止まる、続ける、終わる）を渡す
  - 端末がシグナルを作る規則（`^C`・`^Z`、背面のプロセスの読み書き）（[terminals-and-shell.md](terminals-and-shell.md)）。ここは端末から送られたシグナルの扱い
  - `kill` の権限の決定表（[security.md](security.md) の DT-SEC-002）
  - 引数の取り出し、`errno`、`sigaction` の構造体の構造（[syscalls-and-abi.md](syscalls-and-abi.md)）
  - スレッドごとのシグナル（S2。ADR-0007）
  - リアルタイムシグナルの待ち行列（`sigqueue`、`SA_SIGINFO` の値の受け渡し）は S1 では番号の受け付けだけ（6 節）

## 2. 要件

| 要件 | 目標 | NFR・intent |
| --- | --- | --- |
| REQ-SIG-001 | `SIGKILL` と `SIGSTOP` は、ハンドラの登録、無視、シグナルマスクへの追加のどれもできない。`rt_sigaction` で設定しようとしたら `EINVAL`、`rt_sigprocmask` では何も知らせずに外す | POSIX XSH 2.4.3 |
| REQ-SIG-002 | ハンドラを呼ぶ間、そのシグナルと `sa_mask` をシグナルマスクに追加する（`SA_NODEFER` なら追加しない）。`rt_sigreturn` で元の集合に戻す | quality.md 2.2.1 |
| REQ-SIG-003 | `rt_sigreturn` の後、割り込まれた時点のレジスタ（x0〜x30、`sp`、`pc`、`pstate` の条件フラグ、浮動小数点のレジスタ）がすべて元に戻る | quality.md 2.2.1 |
| REQ-SIG-004 | 中断されたシステムコールの戻りは DT-SIG-003 に従う（`EINTR` か、再開） | quality.md 2.2.1、ADR-0051 |
| REQ-SIG-005 | 既定の動作は DT-SIG-002 に従う。止まったプロセスは `SIGCONT` か `SIGKILL` まで走らない | POSIX XBD `<signal.h>` |
| REQ-SIG-006 | `SIGCONT` を生成したら、保留の停止のシグナルを捨てる。停止のシグナルを生成したら、保留の `SIGCONT` を捨てる。止まったプロセスへの `SIGCONT` は、シグナルマスクや無視の設定によらず、プロセスを続けさせる | POSIX XSH 2.4.1 |
| REQ-SIG-007 | 孤立したプロセスグループに、既定の動作の `SIGTSTP`・`SIGTTIN`・`SIGTTOU` が送られたら、捨てる。止まった者がいるグループが孤立したら、`SIGHUP` と `SIGCONT` を全員に送る | POSIX XSH 2.4.3、`_exit` |
| REQ-SIG-008 | 子が終わる・止まる・続くと、親に `SIGCHLD` を送る（`SA_NOCLDSTOP` なら止まる・続くでは送らない）。`SIGCHLD` を `SIG_IGN` にするか `SA_NOCLDWAIT` を付けた親の子は、ゾンビにならずに回収される | NFR-004（ゾンビの残り 0） |
| REQ-SIG-009 | `setpgid`・`setsid` は、POSIX の制約（同じセッションの中だけ、セッションの長は移れない、`exec` した子は移せない）を守り、破ったら `EPERM`・`EACCES`・`ESRCH` | POSIX XSH `setpgid` |
| REQ-SIG-010 | フレームを書けない（スタックが壊れている、マップされていない）ときは、`SIGSEGV` を既定の動作で届け、プロセスを終わらせる。カーネルはパニックしない | NFR-005 |
| PROP-SIG-001 | 任意の生成と配達と `rt_sigprocmask` の列の後、シグナルマスクに `SIGKILL`・`SIGSTOP` が入っていない | |
| PROP-SIG-002 | 任意のハンドラの入れ子（ハンドラの中で別のシグナル）の後、すべての `rt_sigreturn` が済むと、シグナルマスクとレジスタが最初の値に戻る | |
| PROP-SIG-003 | 保留の集合に停止のシグナルと `SIGCONT` が同時に入っていることはない | |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 生成と配達の考え方 | 生成・配達・受理・保留、シグナルマスク、`SIGCONT` と停止のシグナルが互いの保留を消すこと | [XSH 2.4.1](https://pubs.opengroup.org/onlinepubs/9799919799/functions/V2_chap02.html)（2026-12-19） |
| 処理の種類 | `SIG_DFL`・`SIG_IGN`・ハンドラ。`SIGKILL`・`SIGSTOP` は捕まえることも無視することもできない。非同期のシグナルで安全な関数の一覧は 2.4.3 | [XSH 2.4.3](https://pubs.opengroup.org/onlinepubs/9799919799/functions/V2_chap02.html)（2026-12-19） |
| 中断の効果 | ハンドラを呼んだら、中断された関数の振る舞いは関数ごとに決まる。`EINTR` は 2.3 | [XSH 2.4.4、2.3](https://pubs.opengroup.org/onlinepubs/9799919799/functions/V2_chap02.html)（2026-12-19） |
| 既定の動作 | T・A・I・S・C の表（`SIGCHLD`・`SIGURG`・`SIGWINCH` は I、`SIGCONT` は C、`SIGSTOP`・`SIGTSTP`・`SIGTTIN`・`SIGTTOU` は S、`SIGABRT`・`SIGBUS`・`SIGFPE`・`SIGILL`・`SIGQUIT`・`SIGSEGV`・`SIGSYS`・`SIGTRAP`・`SIGXCPU`・`SIGXFSZ` は A、ほかは T）。番号は決めない。0 は空のシグナル | [XBD `<signal.h>`](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/signal.h.html)（2026-12-19） |
| Linux の番号 | 1 `SIGHUP` 〜 31 `SIGSYS`（x86・ARM と多くのアーキテクチャで同じ列）、リアルタイムシグナルは 32〜64 | [signal(7)](https://man7.org/linux/man-pages/man7/signal.7.html)（2026-12-19） |
| 配達の順序 | 複数の標準シグナルの順序は決まっていない。リアルタイムシグナルは番号の小さい順。両方あるとき Linux は標準を先に届ける | 同上 |
| `SA_RESTART` | 再開するもの（遅い装置の `read`・`write`・`ioctl`、`wait4` など）と、`SA_RESTART` によらず `EINTR` になるもの（`pause`、`sigsuspend`、`nanosleep`、`poll` など） | 同上 |
| `sa_flags` | `SA_NOCLDSTOP`、`SA_NOCLDWAIT`、`SA_NODEFER`、`SA_ONSTACK`、`SA_RESETHAND`、`SA_RESTART`、`SA_RESTORER`（C のライブラリ用）、`SA_SIGINFO`。`rt_sigaction` の `sigsetsize` が違えば `EINVAL` | [sigaction(2)](https://man7.org/linux/man-pages/man2/sigaction.2.html)（2026-12-19） |
| フレームとシグナルトランポリン | カーネルはユーザーのスタックにフレームを作り、ハンドラの戻り先はシグナルトランポリン。シグナルトランポリンは vDSO か C のライブラリ（`SA_RESTORER`）にある。引数はアーキテクチャごとに違う | [sigreturn(2)](https://man7.org/linux/man-pages/man2/sigreturn.2.html)（2026-12-19） |
| AArch64 のフレームの形式（`ucontext_t` の中の `mcontext` と、浮動小数点の記録） | 文書で確認できなかった | **未検証**（ADR-0052 の正解の表で測る） |
| musl が `SA_RESTORER` を付けるか | 確認できなかった | **未検証** |
| シグナルマスクにある無視のシグナルの扱い | POSIX は「捨てるか保留に残すかは決めない」とされる。Linux は保留に残すとされる | **未検証**（差分テストで確認する） |

## 4. シグナルの状態

### 4.1 持つもの

| 持ち主 | 項目 | 形 |
| --- | --- | --- |
| まとまり（プロセス。S2 でスレッドグループ） | 処理設定の表 | 64 個の `SigAction { handler, flags, mask, restorer }` |
| まとまり | 保留の集合（まとまり宛て） | 64 ビット |
| まとまり | 停止フラグ | `StopState::{None, Stopping(sig), Stopped(sig)}`、親へ通知したかの印 |
| まとまり | `ITIMER_REAL` の時計 | 期限時刻と間隔 |
| 実行の流れ（S1 はプロセスと同じ） | シグナルマスク | 64 ビット |
| 実行の流れ | 保留の集合（実行の流れ宛て。例外のシグナル、`tgkill`） | 64 ビット |
| 実行の流れ | 代替スタック | `ss_sp`、`ss_size`、`ss_flags` |
| 実行の流れ | 同期の例外の情報 | 番号と `siginfo_t`（`si_addr` など）を 1 つ |
| 実行の流れ | 再開の情報 | `nanosleep` の期限時刻など |

標準のシグナル（1〜31）は数えない。同じシグナルが保留の間に何度来ても、保留フラグは 1 つである（[signal(7)](https://man7.org/linux/man-pages/man7/signal.7.html)）。`siginfo_t` は、保留フラグごとに最初の 1 つ（送った PID と uid）を持つ。

状態は、プロセスごとの 1 つのスピンロック（`lock_order` の `signal`）で守る。端末の割り込み処理からも送るため、送る側は眠らない（ADR-0009）。

### 4.2 1 つのシグナルの経路

あるプロセスの、ある番号のシグナルが通る状態。シグナルマスクと処理の設定で分かれる。

```mermaid
stateDiagram-v2
    [*] --> Discarded: 生成。処理が無視で止めていない（DT-SIG-001）
    [*] --> Pending: 生成
    Pending --> Pending: シグナルマスクにある
    Pending --> Discarded: SIGCONT と停止のシグナルが互いを消す・処理を無視に変えた
    Pending --> Delivering: EL0 へ戻る直前で、シグナルマスクにない
    Delivering --> Ignored: 処理が無視、既定の動作が I
    Delivering --> Terminated: 既定の動作が T・A
    Delivering --> Stopped: 既定の動作が S（孤立したグループでは捨てる）
    Delivering --> Handler: ハンドラ。フレームを書く
    Handler --> [*]: rt_sigreturn
    Stopped --> [*]: SIGCONT・SIGKILL
    Ignored --> [*]
    Discarded --> [*]
    Terminated --> [*]
```

正は 4.3・4.4 の決定表で、図はその要約である。

### 4.3 生成の決定表 DT-SIG-001

送られたシグナル（`kill`、カーネル内のイベント）を、受け手のプロセスに記す時点の扱い。上の行から順に当てはめ、最初に合った行を使う。

| # | シグナル | 受け手の状態 | 処理の設定 | シグナルマスク | 結果 |
| --- | --- | --- | --- | --- | --- |
| 1 | 0（空のシグナル） | 何でも | — | — | 何もしない。権限の検査だけ（`kill` の存在の確認） |
| 2 | 何でも | `Zombie` | — | — | 何もしない（成功を返す） |
| 3 | `SIGKILL` | 何でも | — | — | 保留に記す。止まっていれば続けさせ、眠っていれば起こす |
| 4 | `SIGCONT` | 何でも | 何でも | 何でも | 保留の停止のシグナル（`SIGSTOP`・`SIGTSTP`・`SIGTTIN`・`SIGTTOU`）を捨てる。止まっていれば続けさせ、親に `SIGCHLD`（`CLD_CONTINUED`）。その後、5 行目以下で `SIGCONT` 自身を扱う |
| 5 | 停止のシグナル | 何でも | 何でも | 何でも | 保留の `SIGCONT` を捨てる。その後、6 行目以下で扱う |
| 6 | 何でも | — | `SIG_IGN` | 入っていない | 捨てる |
| 7 | 何でも | — | `SIG_DFL` で既定の動作が I（`SIGCHLD`・`SIGURG`・`SIGWINCH`、`SIGCONT`） | 入っていない | 捨てる（`SIGCONT` の続けさせる効果は 4 行目で済んでいる） |
| 8 | 何でも | — | `SIG_IGN`、または既定の動作が I | 入っている | 保留に記す（ADR-0061。Linux に合わせる。**未検証**） |
| 9 | 何でも | — | それ以外 | 何でも | 保留に記す。眠っていて中断できる眠りなら起こす |

- 眠りには「中断できる眠り」（パイプの読み込み、`wait4`、`nanosleep`、端末の読み込み）と「中断できない眠り」（ディスクの読み書きの完了の待ち、ページフォルトの処理の中）の 2 種類がある。9 行目は中断できる眠りだけを起こす。3 行目の `SIGKILL` も、中断できないスリープは起こさず、スリープが終わってから届ける。
- 例外のシグナル（`SIGSEGV`・`SIGBUS`・`SIGILL`・`SIGFPE`・`SIGTRAP`）は、例外を起こした実行の流れの保留に記す。例外のシグナルがシグナルマスクにあるか無視なら、既定の動作に戻してから記す（止めたままだと同じ命令でまた例外になり、進まないため。Linux の振る舞いとされる。**未検証**）。

### 4.4 配達の決定表 DT-SIG-002

EL0 へ戻る直前（システムコールの戻り、例外の戻り、割り込みの戻り）に、保留の集合からシグナルマスクを除いたものを見る（ADR-0061）。届けるシグナルを 1 つ選び、次の表で扱う。

| # | 処理の設定 | 既定の動作 | 条件 | 結果 |
| --- | --- | --- | --- | --- |
| 1 | — | — | `SIGKILL` | プロセスを終わらせる。終了の状態は「シグナル 9 で終わった」 |
| 2 | `SIG_IGN` | — | — | 保留から外し、何もしない |
| 3 | `SIG_DFL` | I | — | 保留から外し、何もしない |
| 4 | `SIG_DFL` | C（`SIGCONT`） | — | 保留から外し、何もしない（続けさせる効果は生成の時点で済んでいる） |
| 5 | `SIG_DFL` | S | `SIGTSTP`・`SIGTTIN`・`SIGTTOU` で、プロセスグループが孤立している | 保留から外し、捨てる |
| 6 | `SIG_DFL` | S | それ以外 | プロセスを止める。親に `SIGCHLD`（`CLD_STOPPED`。親が `SA_NOCLDSTOP` なら送らない）。`wait4` の `WUNTRACED` に通知する |
| 7 | `SIG_DFL` | T | — | プロセスを終わらせる。終了の状態は「シグナル n で終わった」 |
| 8 | `SIG_DFL` | A | — | 7 と同じ。コアのファイルを書かず、終了状態のコアダンプのフラグも立てない（ADR-0061） |
| 9 | ハンドラ | — | — | フレームを書いて、ハンドラから走らせる（4.6）。`SA_RESETHAND` なら処理を `SIG_DFL` に戻す。シグナルマスクに `sa_mask` と、`SA_NODEFER` でなければそのシグナルを追加する |

プロセスを終わらせる・止める・続けさせるイベントは、[processes-and-scheduling.md](processes-and-scheduling.md) の状態の決定表へ渡す。シグナルの領域は、プロセスの状態を直接書き換えない。

### 4.5 中断と再開の決定表 DT-SIG-003

システムコールが再開の印を返したとき（[syscalls-and-abi.md](syscalls-and-abi.md) の 4.3）、DT-SIG-002 の結果と合わせて、x0 と戻り先を決める。

| # | 再開の印 | 届けたシグナルの結果 | `SA_RESTART` | x0 | 戻り先（`elr_el1`） |
| --- | --- | --- | --- | --- | --- |
| 1 | `RestartIfSaRestart` | ハンドラを呼ぶ | あり | `orig_x0` | `svc` の命令（-4）。ハンドラの後に同じシステムコールをやり直す |
| 2 | `RestartIfSaRestart` | ハンドラを呼ぶ | なし | `-EINTR` | `svc` の次 |
| 3 | `RestartIfSaRestart` | ハンドラを呼ばない（無視・止まって続いた・届けるものがない） | — | `orig_x0` | `svc` の命令（-4） |
| 4 | `RestartIfNoHandler` | ハンドラを呼ぶ | 何でも | `-EINTR` | `svc` の次 |
| 5 | `RestartIfNoHandler` | ハンドラを呼ばない | — | `orig_x0` | `svc` の命令（-4）。`nanosleep` は残りの時間で眠り直す |
| 6 | 何でも | 終わる（T・A・`SIGKILL`） | — | — | 戻らない |

- 1 と 3 の再開は、フレームに保存するレジスタの値（`pc` = `svc` の命令、x0 = `orig_x0`）を先に直してから、フレームを書く。ハンドラから `rt_sigreturn` で戻ると、`svc` がもう一度動く。
- `read` が一部のデータを読んだ後にシグナルで中断されたときは、再開の印ではなく、読んだ数を返す（POSIX の `read` の規則。処理の関数が決める）。
- `pause` と `rt_sigsuspend` は、届けるハンドラがあるときだけ起きる（無視のシグナルでは起きない）ので、実際には 4 行目の結果になる。`rt_sigsuspend` は、眠る間だけシグナルマスクを引数の集合に替え、フレームには元の集合を保存する。

### 4.6 ハンドラのフレーム

ハンドラを呼ぶときは、ユーザーのスタック（`SA_ONSTACK` で代替スタックがあれば、そちら）に、次の形のフレームを書く（ADR-0060）。

| 部分 | 中身 | 大きさ |
| --- | --- | --- |
| `siginfo_t` | `si_signo`、`si_errno`、`si_code`、送った者の `si_pid`・`si_uid`、または例外の `si_addr`、子の `si_status` | 128 バイト（**未検証**） |
| `ucontext_t` の先頭 | `uc_flags`、`uc_link`、`uc_stack`（代替スタック）、`uc_sigmask`（ハンドラを呼ぶ前のシグナルマスク） | Linux の形（**未検証**） |
| `mcontext`（Linux の `sigcontext` の形） | `fault_address`、x0〜x30、`sp`、`pc`、`pstate` | 同上 |
| 拡張の記録の区画 | 浮動小数点と SIMD のレジスタ（v0〜v31、`fpsr`、`fpcr`）の記録、終了マーカー | 同上（区画は約 4 KiB） |
| フレームの記録 | x29 と x30 の組（呼び出しの経路の復元のため） | 16 バイト |

- フレームの先頭は 16 バイトの境界に揃える。
- ハンドラを呼ぶレジスタ：x0 = シグナルの番号、x1 = `siginfo_t` のアドレス、x2 = `ucontext_t` のアドレス、`sp` = フレームの先頭、`pc` = ハンドラ、x30（戻り先）= シグナルトランポリン。
- シグナルトランポリン：`SA_RESTORER` が付いていれば `sa_restorer`。なければ、カーネルが全プロセスの決めたアドレスにマップする、読み出しと実行だけのページの中の 2 命令（x8 に 139 を入れて `svc #0`）。ページのアドレスは [memory.md](memory.md) の空間の配置で決める。
- フレームの書き込みは `UserPtr` を通す。書けなければ REQ-SIG-010 のとおり `SIGSEGV` を既定の動作で届ける。届けようとしていたのが `SIGSEGV` そのものでも同じで、ハンドラを呼ばずに終わらせる。

```mermaid
sequenceDiagram
  participant P as プロセス（EL0）
  participant K as カーネル（戻る直前）
  participant H as ハンドラ（EL0）
  participant T as シグナルトランポリン
  P->>K: 割り込み・例外・システムコール
  K->>K: DT-SIG-002 でハンドラの行。DT-SIG-003 で x0 と pc を直す
  K->>K: trap frame と浮動小数点のレジスタを、ユーザーのスタックのフレームにコピーする
  K->>K: シグナルマスクに sa_mask とそのシグナルを追加する
  K->>H: eret（x0 = 番号、x1 = siginfo、x2 = ucontext、x30 = シグナルトランポリン）
  H->>T: ret
  T->>K: svc #0（x8 = 139、rt_sigreturn）
  K->>K: フレームを一度だけコピーして検査（pstate、シグナルマスク）
  K->>P: 保存したレジスタとシグナルマスクに戻して eret
```

`rt_sigreturn` の検査（ADR-0060）：

- `pstate` は、条件フラグ（N・Z・C・V）と、EL0 で利用者が変えてよいビットだけを受け、例外の水準は EL0、割り込みを止めるビットは 0 に直す。EL1 に戻る値は作らせない。
- シグナルマスクから `SIGKILL`・`SIGSTOP` を外す。
- `sp` と `pc` は何でもよい（ユーザー空間の外なら、戻った後の例外で `SIGSEGV` になる）。
- フレームの拡張の記録の区画は、記録の種類と大きさを検査し、知らない種類や区画の外にはみ出す大きさなら `SIGSEGV`。

### 4.7 プロセスグループとセッション

プロセスは `pgid`（プロセスグループ）と `sid`（セッション）を持つ（ADR-0062）。端末は前面のプロセスグループと、制御する端末のセッションを持つ（[terminals-and-shell.md](terminals-and-shell.md)）。

| 操作 | 規則 | 失敗 |
| --- | --- | --- |
| `setpgid(pid, pgid)` | `pid` は自分か自分の子。子は同じセッションで、まだ `execve` していない。`pgid` は `pid` 自身か、同じセッションにあるグループ。セッションの長は移れない | 子でない・`exec` した子：`ESRCH`・`EACCES`。セッションの長・別のセッション：`EPERM`。`pgid` < 0：`EINVAL` |
| `setsid()` | 呼んだ者がグループの長でなければ、新しいセッションとグループを作り、制御する端末を持たない | グループの長：`EPERM` |
| `getpgid(pid)`、`getsid(pid)` | `pid` = 0 は自分 | ない：`ESRCH` |
| `kill(-pgid, sig)` | グループの全員に、権限のある者にだけ送る | 誰にも送れない：`EPERM`、グループがない：`ESRCH` |
| `kill(-1, sig)` | 権限のある全員に。init（PID 1）と自分は除く（Linux に合わせる。**未検証**） | |

**孤立したプロセスグループ。** POSIX の定義では、グループのどの者の親も、同じグループにいるか、別のセッションにいるとき、そのグループは孤立している。言い換えると、同じセッションの別のグループに親を持つ者が 1 人もいないとき孤立する。

- グループごとに「同じセッションの別のグループに親を持つ者の数」（`outside_parents`）を数えて持つ。プロセスが終わる、`setpgid` で移る、親が付け替えられる（孤児を init へ）たびに、影響を受けるグループ（そのプロセスグループと、その子たちのグループ）の数だけを直す。
- 数が 0 になったグループに、止まった者がいれば、全員に `SIGHUP` を送り、続けて `SIGCONT` を送る（REQ-SIG-007）。
- DT-SIG-002 の 5 行目と、端末の背面の読み書きの規則（[terminals-and-shell.md](terminals-and-shell.md) の DT-TTY-002）は、この数が 0 かで孤立を判定する。

### 4.8 `SIGCHLD` と `wait4`

| 親の `SIGCHLD` の設定 | 子が終わった | 子が止まった・続いた |
| --- | --- | --- |
| `SIG_DFL` | ゾンビにし、`SIGCHLD` を記す（既定の動作は I なので、DT-SIG-001 の 7 行目で捨てる。`wait4` は起きる） | `SIGCHLD` を記す（同上）。`wait4` の `WUNTRACED`・`WCONTINUED` に通知する |
| ハンドラ | ゾンビにし、`SIGCHLD` を届ける | `SA_NOCLDSTOP` がなければ届ける |
| `SIG_IGN`、または `SA_NOCLDWAIT` | ゾンビにせず回収する。`wait4` で待っている親は、子がすべていなくなったら `ECHILD` | `SIG_IGN` なら捨てる |

`wait4` の中のスリープは「中断できる眠り」で、`restart` は `Restartable`（DT-SIG-003 の 1〜3 行目）。

### 4.9 例：シェルの前面の `sleep 10` に `^C`

シェル（PID 40、`pgid` 40、`sid` 40）が `sleep 10`（PID 42、`pgid` 42）を前面で動かしている。利用者が 3.0 秒の時点で `^C` を押す。

```mermaid
sequenceDiagram
  participant D as virtio のコンソール（割り込み）
  participant T as 端末のラインディシプリン
  participant K as シグナル
  participant S as sleep（PID 42）
  participant Sh as シェル（PID 40）
  Note over S: t=0.000 nanosleep(10 秒)で中断できる眠り
  D->>T: t=3.000 受け取りのキューに 0x03
  T->>K: ISIG あり、INTR の文字。前面のグループ 42 に SIGINT
  K->>K: DT-SIG-001 の 9 行目。保留に記し、PID 42 を起こす
  K->>S: t=3.001 nanosleep は RestartIfNoHandler で戻る
  K->>K: 戻る直前、DT-SIG-002 の 7 行目（SIG_DFL、T）。DT-SIG-003 の 6 行目
  K->>Sh: PID 42 は Zombie。SIGCHLD（既定は I なので捨てる）、wait4 を起こす
  Sh->>Sh: wait4 は 42 と、状態 0x0002（シグナル 2 で終わった）を返す
  Sh->>T: tcsetpgrp で前面を 40 に戻し、改行とプロンプトを出す
```

- 状態 0x0002 は、下位 7 ビットがシグナルの番号（2）、コアダンプのフラグ（0x80）が 0 の値である（`WIFSIGNALED` が真、`WTERMSIG` が 2）。値の形式は Linux と同じとされる（**未検証**。差分テストで確認する）。
- 端末からシグナルを送る処理は割り込みの中で動く。シグナルの状態のスピンロックだけを取り、眠らない。

同じ場面で、`sleep` の代わりに `SIGINT` にハンドラ（`SA_RESTART` なし）を登録した試験のプログラムが `read(0, buf, 100)` で眠っていた場合：

| 段階 | 値 |
| --- | --- |
| 割り込まれた時点 | `sp` = 0x0000_ffff_efff_e9a0（ユーザーのスタック。[memory.md](memory.md) の 4.1）、`pc` = 0x0000_0000_0040_1a24（`svc` の次）、`orig_x0` = 0 |
| DT-SIG-003 | 2 行目。x0 = -4（`-EINTR`）、`pc` はそのまま |
| フレーム | 大きさを 4752 バイト（0x1290）とすると、新しい `sp` = 0x0000_ffff_efff_e9a0 - 0x1290 = 0x0000_ffff_efff_d710（16 の倍数）。大きさは ADR-0052 の正解の表で決まる。ここの値は例 |
| ハンドラの呼び出し | x0 = 2、x1 = `siginfo_t` のアドレス、x2 = `ucontext_t` のアドレス、x30 = シグナルトランポリン |
| シグナルマスク | 0 → 0x2（ビット 1 = `SIGINT`） |
| `rt_sigreturn` の後 | `sp` = 0x0000_ffff_efff_e9a0、x0 = -4、シグナルマスク = 0。musl の `read` は -1 と `errno` = `EINTR` を返す |

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| フレームを書けない（スタックが壊れた、マップされていない、代替スタックが小さい） | `UserPtr` の書き込みが `EFAULT` | `SIGSEGV` を既定の動作で届け、終わらせる | なし（プログラムの誤り） |
| `rt_sigreturn` のフレームが壊れている（拡張の記録の大きさが変） | 検査 | `SIGSEGV` を既定の動作で | なし |
| `rt_sigreturn` で EL1 に戻る `pstate` を渡された | 検査 | EL0 の値に直して戻る（攻撃の試行。数を記録する） | なし |
| 中断できないスリープが長く続き、`SIGKILL` が届かない | 観測の数（保留の `SIGKILL` の時間） | スリープが終わるまで待つ | 長い場合は [runbooks/kernel-panic-triage.md](../runbooks/kernel-panic-triage.md) の停止の調べ方 |
| 再開の印が残った | [syscalls-and-abi.md](syscalls-and-abi.md) の 5 節 | 同左 | 同左 |
| 孤立の数の食い違い（デバッグビルド） | 数をすべて数え直す検査と比べる | パニック | 誤りを直す |

## 6. 上限

| 上限 | 値 | 理由 |
| --- | --- | --- |
| シグナルの番号 | 1〜64（`_NSIG` = 64、`sigset_t` = 8 バイト） | Linux の ABI に合わせる（signal(7) の 32〜64） |
| リアルタイムシグナル（32〜64） | 番号と処理の設定は受け付ける。S1 は数えず、標準のシグナルと同じく保留フラグを 1 つだけ持つ。値の受け渡し（`sigqueue`）は持たない | S1 の対象の表にない。S2 で待ち行列を追加する |
| 入れ子のハンドラの深さ | 上限を設けない（スタックが尽きたら `SIGSEGV`） | POSIX の振る舞い |
| 代替スタックの最小（`MINSIGSTKSZ`） | フレームの大きさ以上。値は ADR-0052 の表で決める | 小さければ `sigaltstack` が `ENOMEM` |
| `ITIMER_REAL` の分解能 | 汎用タイマーの割り込み（10 ms の時間の割り当てとは別に、期限で割り込みを予約する） | [boot-and-platform.md](boot-and-platform.md) |

## 7. セキュリティ

- `kill` の権限は [security.md](security.md) の DT-SEC-002 に従う。送れないプロセスの有無を `EPERM` と `ESRCH` で区別するのは POSIX のとおりで、PID の存在は漏れる（S1 は 1 人の利用者なので扱わない）。
- `rt_sigreturn` は、ユーザーが用意したフレームからレジスタを戻すため、EL1 に戻る値を作らせない（4.6）。フレームを偽造してレジスタを好きな値にする攻撃（SROP）は、EL0 の中の話で、カーネルの境界は破れない。シグナルトランポリンのアドレスの秘匿は S1 では行わない。
- フレームにコピーする値は、trap frame と浮動小数点のレジスタだけ。カーネルのアドレスやカーネルのスタックの値をコピーしない。`siginfo_t` の使わない項目は 0 で埋める。
- `SIGKILL` はスリープの種類を除いて止められない。init（PID 1）は、自分で登録したハンドラのないシグナルを受けない（Linux に合わせる。**未検証**）。init が誤って終わると全体が止まるため。

## 8. テスト

| ID | 種類 | 内容 | 層 |
| --- | --- | --- | --- |
| DT-SIG-001 | 決定表 | 生成の時点（4.3）の全行 | ホスト（シグナルの状態の crate） |
| DT-SIG-002 | 決定表 | 配達の時点（4.4）の全行 | ホスト、VM |
| DT-SIG-003 | 決定表 | 中断と再開（4.5）の全行。`read`（パイプ）、`wait4`、`nanosleep`、`pause` で | VM |
| PROP-SIG-001 | 性質 | シグナルマスクに `SIGKILL`・`SIGSTOP` が入らない | ホスト |
| PROP-SIG-002 | 性質 | 入れ子のハンドラの後、レジスタとシグナルマスクが元に戻る | ホスト（模擬）、VM |
| PROP-SIG-003 | 性質 | 停止のシグナルと `SIGCONT` が同時に保留にない | ホスト |
| PROP-SIG-004 | 性質 | 任意の `setpgid`・`setsid`・終了・付け替えの列の後、各グループの `outside_parents` が、すべてを数え直した値と一致する | ホスト |
| REQ-SIG-003 の試験 | VM | ハンドラの中ですべての汎用と浮動小数点のレジスタを壊し、戻った後に元の値を確認する | VM |
| REQ-SIG-010 の試験 | VM | `sp` をマップされていないアドレスにしてシグナルを受ける。`SIGSEGV` で終わり、カーネルはパニックしない | VM |
| 適合性テスト | 適合 | [quality.md](../quality.md) の 2.2.3 のシグナルのまとまり（`kill`、`sigaction`、`sigprocmask`、`sigsuspend`、`sigpending`、`alarm`、`pause`）とプロセスのまとまりの `setpgid`・`getpgrp`・`setsid` | QEMU |
| 差分テスト | 差分 | DT-SIG-001 の 8 行目、`kill(-1)`、終了状態の値、例外のシグナルを止めたときの扱い（3 節と 4.3 の未検証の項目） | QEMU（両方） |

障害注入：`rt_sigreturn` のフレームのファジング（`pstate`、拡張の記録の種類と大きさをでたらめにする）。カーネルがパニックせず、EL1 で走るユーザーの命令が 0 であることを確認する。

## 9. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E8-S1 | シグナルの状態の crate（ホスト）、生成の決定表、`kill`・`tgkill`・`rt_sigprocmask`・`rt_sigpending` | REQ-SIG-001、REQ-SIG-006、DT-SIG-001、PROP-SIG-001、PROP-SIG-003 |
| E8-S2 | ハンドラのフレーム、シグナルトランポリンのページ、`rt_sigaction`、`rt_sigreturn` と検査、`sigaltstack` | REQ-SIG-002、REQ-SIG-003、REQ-SIG-010、PROP-SIG-002、ADR-0060 |
| E8-S3 | 配達の決定表、既定の動作、停止と再開、`SIGCHLD` と `wait4` の関わり | REQ-SIG-005、REQ-SIG-008、DT-SIG-002、ADR-0061 |
| E8-S4 | プロセスグループとセッション、孤立の数、`SIGHUP`・`SIGCONT` | REQ-SIG-007、REQ-SIG-009、PROP-SIG-004、ADR-0062 |
| E8-S5 | 中断と再開の決定表、`rt_sigsuspend`・`pause`・`nanosleep` の再開、`setitimer`（`alarm`） | REQ-SIG-004、DT-SIG-003 |

## 10. 未解決の問い

- **フレームの形式をどこまで Linux に合わせるか。** 案は (a) `siginfo_t` と `ucontext_t`（`mcontext` と浮動小数点の記録を含む）を Linux の形にする、(b) `siginfo_t` と `ucontext_t` の先頭（`uc_sigmask` まで）だけを合わせ、`mcontext` は自前の形式にする、(c) すべてを自前にする。推奨は (a)（ADR-0060）。テストツールや musl が `mcontext` を読むかは**未検証**で、読まないと分かれば (b) で十分になる。
- **リアルタイムシグナルの待ち行列は S2 にする（P9。2026-12-23 に PM が決定）。** S1 の対象の表（[quality.md](../quality.md) の 2.2.3）にはない。
- **コアのファイルを書くか。** 推奨は書かない（ADR-0061）。カーネルのクラッシュの記録（observability の領域）とは別のもので、利用者のプロセスの調査には QEMU の gdb の接続を使う。必要になったら S3 で検討する。
- **3 節の未検証の項目**（AArch64 のフレームの形式、musl の `SA_RESTORER`、シグナルマスクにある無視のシグナル、例外のシグナルを止めたときの扱い、init の保護、`kill(-1)`）は、E8 の最初の Story の前に、差分テストで確認する。

## 11. quality.md・runbooks・data-model への項目

- quality.md：
  - 2.2.2 に PROP-SIG-001〜004、DT-SIG-001〜003 を足す。
  - 5 節の E8 の合格基準に「DT-SIG-003 の全行が VM で通る」「`rt_sigreturn` のファジングでパニック 0」を足す。
  - 差分テストの「説明のある差」の候補：コアダンプのフラグを立てない（ADR-0061）、リアルタイムシグナルを数えない（6 節）。
- runbooks：
  - kernel-panic-triage に「プロセスが `SIGKILL` で終わらない」場合の調べ方（中断できないスリープの待機チャネル、保留の集合を記録から読む）を追加する。
- data-model：
  - プロセステーブルのシグナルの項目（4.1。まとまりのものと実行の流れのものに分けて）、`pgid`・`sid`、プロセスグループの表（`pgid`、`sid`、者の数、`outside_parents`、止まった者の数）、セッションの表（`sid`、制御する端末）。
  - ハンドラのフレームの形式（4.6）。ADR-0052 の正解の表で値が決まる。
