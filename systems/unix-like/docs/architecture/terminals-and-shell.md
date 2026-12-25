# 端末とシェル: UNIX 系 OS

この領域の設計。全体像は [README.md](README.md) にある。端末のラインディシプリン（行の編集、エコー、`^C`・`^Z`・`^\` のシグナル、終わりの文字）、`termios` の設定、制御する端末と前面のプロセスグループ、背面のプロセスの読み書きの制御、最初のプロセス（init）、シェル（パイプ、リダイレクト、ジョブ制御）を扱う。

前提となる決定は次のとおり。

- コンソールは virtio のコンソールだけで、UART を使わない（[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）。ドライバは [devices-and-drivers.md](devices-and-drivers.md)
- `termios` と `ioctl` の構造体の構造は Linux の AArch64 の ABI（カーネルの構成）に合わせる（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)、[ADR-0052](../decisions/0052-abi-struct-layout-golden-table.md)）
- シグナルの生成と配達、プロセスグループとセッション、孤立の判定は [signals.md](signals.md)（[ADR-0061](../decisions/0061-signal-delivery-point-and-order.md)、[ADR-0062](../decisions/0062-process-groups-sessions-and-orphans.md)）
- 割り込み処理の中で眠らない。スピンロックを持ったままユーザーのメモリを読み書きしない（[ADR-0009](../decisions/0009-locking-rules-and-lock-order.md)）
- ランチャーは、ゲストがコンソールに書いた試験結果を終了コードに変換する（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）
- init、シェル、基本のコマンドは Rust で書く（[ADR-0001](../decisions/0001-rust-aarch64-and-crate-boundaries.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0090](../decisions/0090-single-console-tty-and-no-pty-in-s1.md) | S1 の端末は virtio のコンソールの 1 つ（`/dev/console`）だけ。疑似端末は S2。ラインディシプリンの論理はハードウェアに依存しない crate にし、端末の装置と分ける |
| [0091](../decisions/0091-line-discipline-in-interrupt-context.md) | 受け取った文字の処理（行の編集、エコー、シグナル）は割り込み処理の中で、端末のスピンロックだけを持って行う。バッファは固定の大きさ（入力 4096 バイト、出力 4096 バイト）。`read` は待機チャネルで眠り、ユーザーへのコピーはロックを外してから |
| [0092](../decisions/0092-init-duties-and-test-run-mode.md) | init は、コンソールを開いてセッションを作り、シェルを動かし、終わったら動かし直し、孤児を回収する。起動引数 `test=`（[boot-and-platform.md](boot-and-platform.md) の規則）でテストツールを動かし、結果を決めた形でコンソールに書いて電源を切る |
| [0093](../decisions/0093-shell-grammar-subset-and-job-control.md) | シェルは POSIX のシェルの言語の一部（単純なコマンド、パイプライン、並び、リダイレクト、引用、変数の展開）と、ジョブ制御（パイプラインごとのグループ、`fg`・`bg`・`jobs`）を持つ |

## 1. 範囲

- 扱う：
  - ラインディシプリン：カノニカルと非カノニカルの入力、行の編集（`ERASE`・`KILL`・`WERASE`）、エコー、`INTR`・`QUIT`・`SUSP` のシグナル、`EOF`、出力の処理（`ONLCR`）
  - `termios` の項目のうち S1 で適用するもの、`ioctl`（`TCGETS`・`TCSETS`・`TCSETSW`・`TCSETSF`・`TIOCGPGRP`・`TIOCSPGRP`・`TIOCSCTTY`・`TIOCNOTTY`・`TIOCGWINSZ`・`TIOCSWINSZ`・`FIONREAD`）
  - 制御する端末、前面のプロセスグループ、背面の読み書きの制御（`SIGTTIN`・`SIGTTOU`・`EIO`）
  - init：PID 1 の責務、試験の実行形式、電源の切断
  - シェル：文法の範囲、組み込みのコマンド、ジョブ制御の手順
- 扱わない：
  - virtio のコンソールのドライバ、仮想キュー、割り込みの割り当て（[devices-and-drivers.md](devices-and-drivers.md)）
  - シグナルの生成・配達の決定表、プロセスグループの規則（[signals.md](signals.md)）
  - 基本のコマンド（`ls`、`cat` など）、ユーザーランドのシステムコールの層、ディスクイメージの中身（[userland-and-libc.md](userland-and-libc.md)）
  - 試験結果の形式の中身（[conformance-and-testing.md](conformance-and-testing.md)）。ここは init が結果を書いて電源を切る手順
  - `devfs` の中の装置のファイルの作り方（[filesystem.md](filesystem.md)）
  - 疑似端末（S2。ADR-0090）、ログインと利用者の切り替え（S2）

## 2. 要件

| 要件 | 目標 | NFR・intent |
| --- | --- | --- |
| REQ-TTY-001 | カノニカルの入力では、`read` は行の終わり（`NL`・`EOL`・`EOF`）まで返らない。`ERASE` は 1 文字、`KILL` は行のすべて、`WERASE` は 1 語を消し、エコーも消す | XBD 11.1.6 |
| REQ-TTY-002 | 非カノニカルの入力では、`VMIN`・`VTIME` の 4 つの場合（XBD 11.1.7 の A〜D）のとおりに返る | XBD 11.1.7 |
| REQ-TTY-003 | `ISIG` のとき、`INTR`（既定 `^C`）で `SIGINT`、`QUIT`（`^\`）で `SIGQUIT`、`SUSP`（`^Z`）で `SIGTSTP` を前面のプロセスグループに送る。`NOFLSH` でなければ入力と出力のバッファを捨てる | quality.md 2.2.1 |
| REQ-TTY-004 | 背面のプロセスの読み書きと設定変更は DT-TTY-002 に従う（`SIGTTIN`・`SIGTTOU`・`EIO`・そのまま進む） | XBD 11.1.4、quality.md 2.2.1 |
| REQ-TTY-005 | 受け取った文字を割り込み処理で扱う間に、眠らず、メモリを割り当てない。バッファがあふれたら文字を捨て、数を記録する | ADR-0009 |
| REQ-TTY-006 | `tcgetattr`・`tcsetattr`・`isatty`・`tcsetpgrp` が、適合性テストの端末のまとまりに合格する | NFR-002 |
| REQ-TTY-007 | init は PID 1 として、親を失ったプロセスを回収し、ゾンビを残さない | NFR-004 |
| REQ-TTY-008 | init は起動引数でテストツールを動かし、結果を決めた形でコンソールに書き、電源を切る。試験が時間内に終わらなければ、ランチャーの時間上限（終了コード 124）に任せる | NFR-010、ADR-0012 |
| REQ-TTY-009 | シェルが出すプロンプトの文字列 `<os>$ ` がコンソールに現れた時点を、起動時間の計測の終わりとする | NFR-001 |
| REQ-TTY-010 | シェルは、前面のジョブを止めた（`^Z`）・終わった後に、前面のグループを自分に戻し、保存した `termios` に戻す | XBD 11.1.2 |
| PROP-TTY-001 | 任意の入力の列で、ラインディシプリンのバッファの中身の長さは上限（4096 バイト）を越えず、`read` で返る並びは、入力の列から編集の規則（DT-TTY-001）で作った並びと一致する | |
| PROP-TTY-002 | 任意の入力の列と `termios` の設定で、ラインディシプリンの crate はパニックしない | NFR-005 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| プロセスグループと前面 | 11.1.2 は前面のプロセスグループ、11.1.3 は制御する端末 | [XBD 11 General Terminal Interface](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/V1_chap11.html)（2026-12-19） |
| 背面の読み書きの制御 | 背面の読み込みで `SIGTTIN`、`TOSTOP` のときの背面の書き込みで `SIGTTOU`、孤立したグループでは `EIO`（11.1.4） | 同上 |
| カノニカルの入力 | 行の単位の入力と編集（11.1.6）。`MAX_CANON` があれば 1 行の上限で、越えたときの振る舞いは実装が決める。最小の値はこのページにない | 同上 |
| 非カノニカルの入力 | `MIN` と `TIME` の 4 つの場合（11.1.7） | 同上 |
| 特別な文字 | `INTR`・`QUIT`・`SUSP`・`ERASE`・`KILL`・`EOF`・`EOL`（11.1.9） | 同上 |
| `termios` の項目 | `c_iflag`・`c_oflag`・`c_cflag`・`c_lflag`・`c_cc[NCCS]`（11.2.1〜11.2.6）。`NCCS` の値は決めない | 同上 |
| カーネルの `termios` の形 | `TCGETS` が受ける形は `<asm/termbits.h>` のもので、`<termios.h>` の形と互換でない | [TCGETS(2const)](https://man7.org/linux/man-pages/man2/TCGETS.2const.html)（2026-12-19） |
| 端末の `ioctl` | `TCGETS`・`TCSETS*`・`TIOCGPGRP`・`TIOCSPGRP`・`TIOCSCTTY`・`TIOCNOTTY`・`TIOCGWINSZ`・`TIOCSWINSZ`・`FIONREAD` が別々のページで決まる | [ioctl_tty(2)](https://man7.org/linux/man-pages/man2/ioctl_tty.2.html)（2026-12-19） |
| 端末のシグナルの既定の動作 | `SIGTSTP`・`SIGTTIN`・`SIGTTOU` は止まる、`SIGINT` は終わる、`SIGQUIT` は異常な終わり | [XBD `<signal.h>`](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/signal.h.html)（2026-12-19） |
| シェルの言語 | 2.2 引用、2.5 変数、2.6 展開、2.7 リダイレクト、2.8 終了の状態、2.9 コマンド（2.9.2 パイプライン、2.9.3 並び）、2.10 文法、2.15 特別な組み込み | [XCU 2 Shell Command Language](https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html)（2026-12-19） |
| virtio のコンソール | 5.3 節。大きさ（行と桁）を装置が通知する機能のビットがあるとされる | [virtio 1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/csd01/virtio-v1.2-csd01.html)（2026-12-19。節の番号だけを確認した。機能のビットは**未検証**） |
| カーネルの `termios` の大きさ、`NCCS` の値、Linux のカノニカルの 1 行の上限 | 記憶による値（36 バイト、19、4096） | **未検証**（ADR-0052 の正解の表と差分テストで確認する） |
| Virtualization.framework のコンソールが端末の大きさを通知するか | 確認できなかった | **未検証**（`vz-devicetree-poc` で確認する） |

## 4. 端末の構成

### 4.1 部品

端末は 3 つの層に分ける（ADR-0090）。ラインディシプリンの論理は、ハードウェアに依存しない crate に置き、ホストでプロパティベーステストにかける（ADR-0001）。

```mermaid
flowchart TB
  proc["プロセス（read・write・ioctl）"]
  vfs["VFS：/dev/console の装置のファイル"]
  tty["端末の物：termios、前面のグループ、セッション、待機チャネル"]
  ld["ラインディシプリンの crate：入力のバッファ、編集、エコー、シグナルの判定"]
  drv["virtio のコンソールのドライバ（受信と送信の仮想キュー）"]
  sig["シグナル（signals.md）"]
  proc --> vfs --> tty
  tty --> ld
  drv -->|"割り込み：受け取った文字"| tty
  tty -->|"出力・エコー"| drv
  tty -->|"前面のグループに送る"| sig
```

- **端末の物**（`Tty`）：`termios`、`winsize`、前面のプロセスグループ、制御するセッション、入力と出力のバッファ、読み手と書き手の待機チャネル。1 つの端末に 1 つのスピンロック（`lock_order` の `tty`。`signal` より順位が小さい。シグナルを送る間に端末のロックを持つため）。
- **ラインディシプリンの crate**：入力の 1 バイトと `termios` を受け、「バッファに追加する・消す・行を終える・エコーする・シグナルを送る」の結果を返す純粋な関数の集合。ロックも装置も知らない。
- **装置**：S1 は `/dev/console` の 1 つ（virtio のコンソールのポート 0）。`/dev/tty` は、呼んだプロセスの制御する端末を指す別名にする。

### 4.2 `termios` で適用する項目

S1 では次の項目を適用する。ほかのビットは受け取って保存し、`TCGETS` で返すが、振る舞いは変えない（行の注に書く）。速さ（`c_cflag` の速さのビット、`c_ispeed`・`c_ospeed`）は保存だけする。

| 項目 | ビット・文字 | 既定 | 効果 |
| --- | --- | --- | --- |
| `c_iflag` | `ICRNL` | あり | 受け取った CR を NL に |
| `c_iflag` | `INLCR`、`IGNCR` | なし | NL を CR に、CR を捨てる |
| `c_iflag` | `IXON` | なし | S1 では適用しない（出力の一時停止を持たない） |
| `c_oflag` | `OPOST`、`ONLCR` | あり | 出力の NL を CR NL に |
| `c_lflag` | `ICANON` | あり | カノニカルの入力 |
| `c_lflag` | `ECHO`、`ECHOE`、`ECHOK`、`ECHONL`、`ECHOCTL` | `ECHO`・`ECHOE`・`ECHOK`・`ECHOCTL` | エコーと、消すときの表示方法。`ECHOCTL` は制御文字を `^C` の形で表示する |
| `c_lflag` | `ISIG` | あり | `INTR`・`QUIT`・`SUSP` のシグナル |
| `c_lflag` | `IEXTEN` | あり | `WERASE`、`LNEXT` |
| `c_lflag` | `NOFLSH` | なし | シグナルのときにバッファを捨てない |
| `c_lflag` | `TOSTOP` | なし | 背面の書き込みで `SIGTTOU` |
| `c_cc` | `VINTR` `^C`（0x03）、`VQUIT` `^\`（0x1c）、`VERASE` DEL（0x7f）、`VKILL` `^U`（0x15）、`VEOF` `^D`（0x04）、`VSUSP` `^Z`（0x1a）、`VWERASE` `^W`（0x17）、`VLNEXT` `^V`（0x16）、`VEOL` 0（使わない）、`VMIN` 1、`VTIME` 0 | 左のとおり | 値 0（`_POSIX_VDISABLE`）でその文字を無効に |

既定値は Linux の既定と同じにする（値は差分テストで確認する。**未検証**）。

### 4.3 入力の決定表 DT-TTY-001

受け取った 1 バイト（`ICRNL` などの変換後）の扱い。上の行から順に当てはめる。`LNEXT` の直後の 1 バイトは、どの行にも適用せずに普通の文字として扱う。

| # | `ISIG` | `ICANON` | `IEXTEN` | バイト | 結果 |
| --- | --- | --- | --- | --- | --- |
| 1 | あり | — | — | `VINTR` | 前面のグループに `SIGINT`。`NOFLSH` でなければバッファを捨てる。`ECHO` なら `^C` と改行を出す |
| 2 | あり | — | — | `VQUIT` | 同じく `SIGQUIT` |
| 3 | あり | — | — | `VSUSP` | 同じく `SIGTSTP` |
| 4 | — | あり | あり | `VLNEXT` | 次の 1 バイトを普通の文字にするフラグを立てる。`ECHOCTL` なら `^` と後退を出す |
| 5 | — | あり | — | `VERASE` | 行の中の最後の 1 文字（UTF-8 なら 1 つの符号の位置の分）を消す。行が空なら何もしない。`ECHOE` なら後退・空白・後退を出す |
| 6 | — | あり | あり | `VWERASE` | 最後の 1 語（空白の後の連なり）を消す |
| 7 | — | あり | — | `VKILL` | 行のすべてを消す。`ECHOK` なら改行を出す（`ECHOKE` は S1 で持たない） |
| 8 | — | あり | — | `VEOF` | 行を終える。`VEOF` の文字はバッファに入れない。空の行なら、`read` は 0 を返す（ファイルの終わり） |
| 9 | — | あり | — | NL、`VEOL` | 行を終え、文字をバッファに入れる。`ECHO` か `ECHONL` なら改行を出す |
| 10 | — | あり | — | ほかの文字 | 行に追加する。行が 4095 バイトなら捨て、`ECHO` なら BEL（0x07）を出す（1 バイトは行を終える文字に残す） |
| 11 | — | なし | — | 何でも | バッファに追加する。バッファが 4096 バイトなら捨てて数を記録する。`ECHO` なら出す |

- シグナルを送る 1〜3 行目は、端末のスピンロックを持ったまま、[signals.md](signals.md) の送る関数（眠らない）を呼ぶ。
- エコーは出力のバッファに書き、ドライバに送信を依頼する。出力のバッファがあふれたらエコーを捨てる（入力は捨てない）。

非カノニカルの `read` は、XBD 11.1.7 の 4 つの場合に従う。

| 場合 | `VMIN` | `VTIME` | `read` が返る時 |
| --- | --- | --- | --- |
| A | > 0 | > 0 | 最初の 1 バイトが来てから、`VMIN` バイトが揃うか、バイトの間が `VTIME` × 0.1 秒空いた時 |
| B | > 0 | 0 | `VMIN` バイトが揃った時 |
| C | 0 | > 0 | 1 バイトが来たか、呼んでから `VTIME` × 0.1 秒経った時（0 を返す） |
| D | 0 | 0 | すぐ。あるだけ返す（なければ 0） |

### 4.4 背面の読み書きの決定表 DT-TTY-002

制御する端末に対して、呼んだプロセスグループが前面でないときの扱い（XBD 11.1.4）。前面のプロセスと、その端末を制御する端末に持たないプロセスは、この表に適用しない（そのまま進む）。

| # | 操作 | `TOSTOP` | 呼んだ者がそのシグナルを無視・止めている | グループが孤立 | 結果 |
| --- | --- | --- | --- | --- | --- |
| 1 | `read` | — | `SIGTTIN` を無視か止めている | — | `EIO` |
| 2 | `read` | — | — | している | `EIO` |
| 3 | `read` | — | それ以外 | していない | グループに `SIGTTIN` を送り、再開の印で戻る（止まって、続いたらやり直す） |
| 4 | `write` | なし | — | — | そのまま書く |
| 5 | `write` | あり | `SIGTTOU` を無視か止めている | — | そのまま書く |
| 6 | `write` | あり | — | している | `EIO` |
| 7 | `write` | あり | それ以外 | していない | グループに `SIGTTOU` を送り、再開の印で戻る |
| 8 | 設定変更（`TCSETS*`、`TIOCSPGRP`、`TCFLSH` など） | 何でも | `SIGTTOU` を無視か止めている | — | そのまま変える |
| 9 | 設定変更 | 何でも | — | している | `EIO` |
| 10 | 設定変更 | 何でも | それ以外 | していない | グループに `SIGTTOU` を送り、再開の印で戻る |

- 孤立の判定は [signals.md](signals.md) の 4.7 の `outside_parents` を引く。
- 3・7・10 行目の再開の印は `RestartIfSaRestart`（[signals.md](signals.md) の DT-SIG-003）。シグナルで止まったプロセスが前面に移されて続くと、同じ `read` がやり直され、今度は前面なので読める。
- 設定変更の 8〜10 行目に `TOSTOP` によらず適用するのは、XBD 11.1.4 の書き方による（**未検証**の解釈。差分テストで確認する）。

### 4.5 制御する端末と前面のグループ

| 操作 | 規則 | 失敗 |
| --- | --- | --- |
| 制御する端末の割り当て | セッションの長が `TIOCSCTTY` を呼んだとき（S1 は、制御する端末を持たないセッションの長が端末を開いたときの自動割り当てをしない。`O_NOCTTY` の有無によらない） | セッションの長でない・端末が別のセッションのもの：`EPERM` |
| `tcsetpgrp`（`TIOCSPGRP`） | 呼んだ者の制御する端末で、グループは同じセッションにある。背面から呼んだら DT-TTY-002 の 8〜10 行目 | 制御する端末でない：`ENOTTY`。別のセッションのグループ：`EPERM` |
| `tcgetpgrp`（`TIOCGPGRP`） | 前面のグループを返す | 制御する端末でない：`ENOTTY` |
| `TIOCNOTTY` | 制御する端末を手放す。セッションの長なら、前面のグループに `SIGHUP` と `SIGCONT` | |
| セッションの長が終わる | 端末を手放し、前面のグループに `SIGHUP`（POSIX の `_exit`） | |

コンソールは切れない（モデムの回線の切断がない）ので、回線の切断による `SIGHUP` は起きない。

### 4.6 書き込みの流れ

`write` は、ユーザーのバッファを、端末のロックを持たずに、カーネルの一時の 256 バイトの区画にコピー（`UserSlice::copy_to`）、それからロックを取って出力の処理（`ONLCR`）をしながら出力のバッファに入れる。出力のバッファが満ちたら、ロックを外して待機チャネルで眠り、ドライバの送信完了の割り込みが起こす（ADR-0091）。

### 4.7 init

init は `/sbin/init`（Rust）で、カーネルが最初に作るプロセス（PID 1）が `execve` する（ADR-0092）。

```mermaid
stateDiagram-v2
    [*] --> Setup: カーネルが exec
    Setup --> Interactive: 起動引数に test= がない
    Setup --> TestRun: test=<試験の名前>
    Interactive --> Interactive: シェルが終わった。数秒おいて動かし直す
    Interactive --> PowerOff: poweroff のリクエスト（SIGUSR2 など）
    TestRun --> PowerOff: ツールが終わった。結果をコンソールに書く
    PowerOff --> [*]: 全プロセスに SIGTERM、待ち、SIGKILL、ファイルシステムを同期、reboot(POWER_OFF)
```

- **Setup**：`/dev/console` を 0・1・2 に開く、`setsid` で新しいセッションを作る、`TIOCSCTTY` で制御する端末にする、`PATH` などの環境を作る、ルートのファイルシステムが読み出し専用で上がっていたら（整合性検査の食い違い。[filesystem.md](filesystem.md)）警告をコンソールに出す。
- **回収**：init は `SIGCHLD` のハンドラで、`wait4(-1, WNOHANG)` を繰り返し、親を失って付け替えられたプロセスを回収する（REQ-TTY-007）。
- **シェル**：`fork` して、子は自分のグループを作り（`setpgid(0, 0)`）、前面にし（`tcsetpgrp`）、シグナルの処理を既定に戻して `/bin/sh` を `execve` する。シェルが終わったら、init が前面を自分に戻し、1 秒おいて動かし直す。続けて 5 回、1 秒以内に終わったら、動かし直しを止めて記録する（壊れたシェルで回り続けないため）。
- **TestRun**：`test=` の試験の名前から、テストツールのパスを決めて動かし（名前とパスの対応は [conformance-and-testing.md](conformance-and-testing.md)）、終わったら、結果を決めた形（[conformance-and-testing.md](conformance-and-testing.md)）でコンソールに書き、電源を切る。ランチャーが結果を終了コードに変換する（ADR-0012）。
- **PowerOff**：全プロセスに `SIGTERM`、2 秒待って `SIGKILL`、`sync`、`reboot` のシステムコール（電源を切る命令。カーネルが PSCI の `SYSTEM_OFF` を呼ぶ。[boot-and-platform.md](boot-and-platform.md)）。

### 4.8 シェル

シェル（`/bin/sh`）は、POSIX のシェルの言語（XCU 2）の一部を持つ（ADR-0093）。

| 持つもの | 内容 | XCU 2 の節 |
| --- | --- | --- |
| 引用 | `\`、`'...'`、`"..."` | 2.2 |
| 変数 | 代入、`$name`、`${name}`、`$?`、`$$`、`$!`、`$0`〜`$9`、`export` | 2.5 |
| 展開 | 変数の展開、`~` の展開、フィールドの分割、パターンの一致（`*`、`?`、`[...]`） | 2.6、2.14 |
| リダイレクト | `<`、`>`、`>>`、`2>&1` の形の複製、`<&-` の形の閉じ | 2.7 |
| コマンド | 単純なコマンド、パイプライン（`|`、`!`）、並び（`;`、`&`、`&&`、`||`）、`( ... )` の子のシェル | 2.9.1〜2.9.4 の一部 |
| 組み込み | `cd`、`exit`、`export`、`unset`、`set -e`・`set -m`、`jobs`、`fg`、`bg`、`wait`、`kill`、`echo`、`true`、`false`、`:` | 2.15 の一部 |
| 持たない（S1） | `if`・`for`・`while`・`case`、関数、コマンドの置き換え（`$(...)`）、ヒアドキュメント、算術の展開、別名、履歴、行の編集（ラインディシプリンのカノニカルの編集に任せる） | |

**ジョブ制御。** 対話のとき（標準の入力が端末で、`set -m`）、シェルはパイプラインごとにプロセスグループを作る。

```mermaid
sequenceDiagram
  participant Sh as シェル（pgid 40）
  participant C1 as cat（最初の子）
  participant C2 as grep（2 番目の子）
  participant T as 端末
  Sh->>Sh: SIGINT・SIGQUIT・SIGTSTP・SIGTTIN・SIGTTOU を無視
  Sh->>C1: fork。親と子の両方で setpgid(c1, c1)
  Sh->>C2: fork。親と子の両方で setpgid(c2, c1)
  Sh->>T: tcsetpgrp(0, c1)（前面にする）
  C1->>C1: シグナルの処理を既定に戻し、パイプをつなぎ、execve
  C2->>C2: 同上
  Note over T: 利用者が ^Z を押す
  T->>C1: グループ c1 に SIGTSTP（両方が止まる）
  Sh->>Sh: waitpid(-c1, WUNTRACED) が止まったと返す
  Sh->>T: tcgetattr でジョブの termios を保存、tcsetpgrp(0, 40)、シェルの termios に戻す
  Sh->>Sh: [1]+ Stopped と出す
  Note over Sh: 利用者が fg と打つ
  Sh->>T: ジョブの termios に戻し、tcsetpgrp(0, c1)
  Sh->>C1: kill(-c1, SIGCONT)
```

- `setpgid` を親と子の両方で呼ぶのは、どちらが先に走っても、子が `execve` する前・シェルが `tcsetpgrp` する前にグループができているようにするため。
- 子は、シェルが無視していたシグナルを `execve` の前に既定に戻す。`execve` はハンドラを既定に戻すが、無視の設定は引き継ぐため（POSIX の `exec`）。
- 背面のジョブ（`&`）は前面にしない。対話でないとき（試験のスクリプト）は、グループを作らず、`SIGINT`・`SIGQUIT` を背面のジョブで無視にする。
- パイプラインの終了状態は最後のコマンドのもの。シグナルで終わったら 128 + 番号（`^C` なら 130）。

### 4.9 例：`cat | grep x` を `^Z` で止めて `fg` で戻す

シェル（PID 40）が `cat | grep x` を動かす。`cat` は PID 51、`grep` は PID 52。

| 時刻 | イベント | 状態 |
| --- | --- | --- |
| 0 ms | 利用者が `cat | grep x` と Enter | ラインディシプリンがカノニカルの行（11 バイト + NL）を返す |
| 1 ms | シェルが `pipe2`（記述子 3・4）、`fork` 2 回、`setpgid` 4 回、`tcsetpgrp(0, 51)` | 前面のグループ 51。51 と 52 のグループは 51 |
| 2 ms | `cat` は `read(0, buf, 4096)` で端末の読み手として眠る。`grep` は `read(0, ...)` でパイプの読み手として眠る | どちらも中断できるスリープ |
| 1500 ms | 利用者が `hello x` と Enter | `cat` が起き、8 バイトを読み、パイプに書く。`grep` が出力する |
| 3000 ms | 利用者が `^Z`（0x1a） | DT-TTY-001 の 3 行目。グループ 51 に `SIGTSTP`。入力と出力のバッファを捨てる。`^Z` と改行のエコー |
| 3001 ms | 51 は `read`（`RestartIfSaRestart`）から戻る途中で、DT-SIG-002 の 6 行目。止まる。52 も止まる | 51・52 は `Stopped`。シェルに `SIGCHLD`（`CLD_STOPPED`） |
| 3002 ms | シェルの `waitpid(-51, WUNTRACED)` が戻る。ジョブの `termios` を保存、`tcsetpgrp(0, 40)` | 前面のグループ 40。`[1]+ Stopped  cat | grep x` を出す |
| 9000 ms | 利用者が `fg` | シェルが `tcsetattr`、`tcsetpgrp(0, 51)`、`kill(-51, SIGCONT)` |
| 9001 ms | 51 と 52 が続く。DT-SIG-003 の 3 行目で、51 の `read` がやり直され、端末の読み手として眠る | 前面のグループ 51 |

この間、端末の入力のバッファは最大でも 1 行（8 バイト）で、上限の 4096 バイトに遠い。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 入力のバッファがあふれた | バッファの長さ | 文字を捨て、カノニカルなら BEL のエコー、数を記録 | 利用者が読む・行を消す |
| 出力のバッファが満ちて送信が進まない（装置が応答しない） | 書き手のスリープが長い | 書き手は中断できる眠りで待つ（シグナルで抜けられる） | ドライバの異常は [devices-and-drivers.md](devices-and-drivers.md) |
| コンソールの装置がない（デバイスツリーに virtio のコンソールがない） | 起動時 | `/dev/console` を作らない。init は開けずに記録をリングに残し、TestRun なら電源を切る | ランチャーの設定を直す |
| シェルがすぐ終わり続ける | init の数 | 5 回で動かし直しを止め、コンソールに記録 | イメージを直す |
| init が終わった | カーネル | パニック（PID 1 の終わり）、クラッシュの記録 | [runbooks/kernel-panic-triage.md](../runbooks/kernel-panic-triage.md) |
| テストツールが応答をしない | ランチャーの時間上限 | ランチャーが VM を止め、終了コード 124 | 記録から調べる |

## 6. 上限

| 上限 | 値 | 理由 |
| --- | --- | --- |
| 入力のバッファ | 4096 バイト（カノニカルの 1 行は 4095 バイト + 行を終える文字） | 固定の大きさで、割り込みの中で割り当てない |
| `MAX_CANON`・`MAX_INPUT` | 4096 | 上と同じ。Linux の値と同じとされる（**未検証**） |
| 出力のバッファ | 4096 バイト | 同上 |
| 端末数 | 1（S1） | ADR-0090 |
| 端末の大きさ | 既定 80 桁 × 24 行。装置が通知すればその値。`TIOCSWINSZ` で変えられ、変えたら前面のグループに `SIGWINCH` | 装置が通知するかは**未検証** |
| シェルの 1 行 | 4095 バイト（入力のバッファで決まる） | |
| シェルのジョブの数 | 32 | S1 の試験に足りる |
| init のシェルの動かし直し | 続けて 5 回まで | 5 節 |

## 7. セキュリティ

- 端末への入力は信用しない入力である。ラインディシプリンの crate は、任意のバイト列と任意の `termios` の値でパニックしない（PROP-TTY-002）。ファジングの対象にする（[security.md](security.md) の 4.3）。
- `termios` の `c_cc` の添え字、`VMIN`・`VTIME` の値は、`TCSETS` で受け取った時に範囲を検査する（`c_cc` の大きさの外を読まない）。
- 端末の読み書きは、ユーザーのメモリのコピーを端末のスピンロックの外で行う（ADR-0091）。ロックを持ったままフォルトで眠らない。
- S1 は 1 人の利用者で、端末の権限（`/dev/console` の持ち主とモード）は [security.md](security.md) の DT-SEC-001 に従う。端末を通して別の利用者の入力を盗む問題（疑似端末、`TIOCSTI`）は S2 で扱う。`TIOCSTI`（入力への文字の差し込み）は S1 で持たない。

## 8. テスト

| ID | 種類 | 内容 | 層 |
| --- | --- | --- | --- |
| DT-TTY-001 | 決定表 | 入力の 11 行と、非カノニカルの A〜D | ホスト（ラインディシプリンの crate） |
| DT-TTY-002 | 決定表 | 背面の読み書きの 10 行 | VM |
| PROP-TTY-001 | 性質 | 任意の入力の列で、`read` で返る並びが、モデル（編集の規則を素直に書いたもの）と一致し、バッファが上限を越えない | ホスト |
| PROP-TTY-002 | 性質・ファジング | 任意の入力と `termios` でパニックしない | ホスト |
| REQ-TTY-003 の試験 | VM | 前面の子に `^C`・`^\`・`^Z` を入れ、届くシグナルと終了の状態を確認する。入力はテストツールがコンソールの入力に流す | VM（ランチャーと QEMU のラッパー） |
| REQ-TTY-007 の試験 | VM | 孫を残して子が終わり、孫が終わった後に、ゾンビが 0 | VM |
| REQ-TTY-008 の試験 | VM | `test=` で、成功するツール・失敗するツール・終わらないツールを動かし、終了コード 0・1・124 を確認する | QEMU、Virtualization.framework |
| シェルの試験 | VM | スクリプト（パイプ、リダイレクト、`&&`・`||`、引用、展開）の出力を期待の出力と比べる。同じスクリプトを Linux の POSIX のシェルでも動かして比べる（差分テスト） | QEMU |
| 適合性テスト | 適合 | [quality.md](../quality.md) の 2.2.3 の端末のまとまり（`tcgetattr`、`tcsetattr`、`isatty`、`tcsetpgrp`）。疑似端末を使う試験は S1 では外す（ADR-0090） | QEMU |

## 9. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E7-S1 | ラインディシプリンの crate（ホスト）、端末の物、`/dev/console`、`termios` と端末の `ioctl` | REQ-TTY-001〜003、REQ-TTY-005、REQ-TTY-006、DT-TTY-001、PROP-TTY-001、PROP-TTY-002、ADR-0090、ADR-0091 |
| E7-S7（新） | 制御する端末、前面のグループ、背面の読み書きの制御（E8-S4 の後） | REQ-TTY-004、DT-TTY-002 |
| E7-S3 | init（Setup、回収、シェルの動かし直し、PowerOff）と TestRun | REQ-TTY-007、REQ-TTY-008、ADR-0092 |
| E7-S4 | シェルの文法、組み込み、ジョブ制御 | REQ-TTY-009、REQ-TTY-010、ADR-0093 |
| E1-S7 | 試験結果の受け渡しと電源の切断（init の TestRun の側を担う） | REQ-TTY-008 |

## 10. 未解決の問い

- **疑似端末は S2 にする（P2。2026-12-23 に PM が決定）。** 適合性テストの集合の端末のまとまりは、疑似端末（`posix_openpt` など）を使って試験することが多いとされる（**未検証**。`conformance-suite-poc` で確認する）。案は (a) S1 はコンソールだけで、疑似端末を要する試験は対象の表から外す、(b) S1 に疑似端末を追加する（ラインディシプリンは共通なので、装置側だけ）、(c) 試験のときだけ、2 つ目の virtio のコンソールのポートを試験用端末にする。(a) で始め、`conformance-suite-poc` の結果で端末のまとまりが合格に届かなければ (b)。
- **シェルの文法の範囲（P3。2026-12-23 に PM が決定）。** 制御の構文（`if`・`for`・`while`・`case`）とコマンドの置き換えは、試験のスクリプトを書くのに必要なので、S1 の後半で足す（ADR-0093 の Consequences）。
- **端末の大きさの出どころ。** virtio のコンソールが大きさを通知する機能を、Virtualization.framework が持つかは**未検証**。持たなければ既定の 80 × 24 にする。
- **`O_NOCTTY` のない `open` での制御する端末の自動割り当て。** POSIX では実装が決めるとされる（**未検証**）。S1 は割り当てない（4.5）。Linux は割り当てるとされ、差分テストで違いが出たら、「説明のある差」にするかを QA と決める。

## 11. quality.md・runbooks・data-model への項目

- quality.md：
  - 2.2.2 に PROP-TTY-001・002、DT-TTY-001・002 を足す。
  - 2.2.3 の端末のまとまりに「疑似端末を使う試験は S1 では外す」注を追加する（ADR-0090 が承認されたら）。
  - 5 節の E7 の合格基準に「init の TestRun の終了コード 0・1・124」「シェルのスクリプトの差分テスト」を足す。
- runbooks：
  - kernel-panic-triage に「init が終わった」パニックの見分け方を足す。
  - 起動時間の計測（NFR-001）の終了マーカーが、プロンプトの文字列 `<os>$ ` であることを計測の手順に書く。
  - 「シェルの動かし直しが止まった」記録が出たときの対応（イメージの `/bin/sh` を確認する）。
- data-model：
  - 端末の物（`termios`、`winsize`、前面のグループ、セッション、バッファの大きさ）。
  - カーネルの構成の `termios` の構造体（ADR-0052 の正解の表で値が決まる）。
