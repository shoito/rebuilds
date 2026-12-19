# Observability: UNIX 系 OS

カーネルの中で起きたことを、後から読める形で残す。記録のリング、ログの水準と書式、コンソールへの出力、パニックの処理とクラッシュの記録、呼び出しの経路の復元、数の計測（ページ、プロセス、割り込み）を決める。全体像は [README.md](README.md) にある。

この題材に本番の利用者はいない。観測の読み手は、確認ループを回すエージェントと、パニックを調べる人である（NFR-010、NFR-011）。だから、記録は機械で読める決まった書式にし、起動器が 1 回の実行ごとのディレクトリにファイルとして残す（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）。

前提となる決定は次のとおり。

- デバイスツリーの解析より前の出力はメモリの中のリングに貯め、コンソールが使えるようになったら流す。クラッシュの記録にもこのリングを使う（[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）
- カーネルのイメージは `0xffff_ffff_8000_0000` に固定して置き、番地は起動ごとに変わらない（[ADR-0020](../decisions/0020-early-boot-el-and-first-mmu.md)）
- ロックの順位の表で、記録のリングのロック `klog` は最も大きい順位（900）のスピンロック（[concurrency-and-smp.md](concurrency-and-smp.md) の 4.4）
- パニックしたコアは、停止の IPI（SGI 2）でほかのコアを止めてから記録を出す。100 ms で止まらなければ止めずに出す（[concurrency-and-smp.md](concurrency-and-smp.md) の 4.7）
- 起動器はコンソールの全出力を 1 回の実行ごとのディレクトリに残す（ADR-0012）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0140](../decisions/0140-kernel-log-ring-and-line-format.md) | 記録のリングは 256 KiB の静的な領域で、古いものから上書きする。1 件は通し番号・時刻・コア・水準・発生元・本文。水準は 0〜7 の 8 段。コンソールへは決まった 1 行の書式で出し、`syslog(2)` の読み出しで読める |
| [0141](../decisions/0141-panic-handling-and-crash-record.md) | パニックは 1 つのコアだけが処理し、ほかのコアを止め、ロックを取らない出力の道筋でクラッシュの記録を出す。記録は始まりと終わりの印で囲んだ `key: value` の行。呼び出しの経路はフレームポインタで辿り、シンボルへの変換はホストで行う。ディスクには書かない |
| [0142](../decisions/0142-kernel-counters-and-exposure.md) | 数はコアごとの 64 ビットの数で持ち、読むときに足す。決めた一覧だけを持ち、`/proc/counters`（本システムの決め事）とクラッシュの記録と試験の終わりの出力で見せる |

## 1. 範囲

- 扱う：
  - 記録のリング（大きさ、1 件の形、上書き、書き手と読み手）
  - ログの水準、発生元の名前、頻度の抑え
  - コンソールへの出力の書式と、流し方
  - `syslog(2)` の読み出し（`dmesg` の入口）の振る舞い
  - パニックの処理の順序、クラッシュの記録の書式
  - 呼び出しの経路の復元、シンボルへの変換の分担
  - 数の計測の一覧、持ち方、見せ方
  - 起動の段の印（[boot-and-platform.md](boot-and-platform.md) の 4.1 節）を記録に残す形
- 扱わない：
  - 停止の IPI の送り方と受けたコアの処理（[concurrency-and-smp.md](concurrency-and-smp.md)）
  - コンソールの装置のドライバと、パニックの時の待ち合わせの出力（[devices-and-drivers.md](devices-and-drivers.md) の 6.1 節）
  - 起動器のファイルの置き場所と終了の符号（ADR-0012、[delivery.md](delivery.md)）
  - 試験の結果を受け渡す形（[conformance-and-testing.md](conformance-and-testing.md)）
  - `syslog(2)` の番号と `syscall_table` の行（[syscalls-and-abi.md](syscalls-and-abi.md)）、`dmesg` のコマンド（[userland-and-libc.md](userland-and-libc.md)）
  - `/proc` のファイルの仕組み（[filesystem.md](filesystem.md) の 4.6 節）
  - 利用者のプロセスのコアのファイル（[signals.md](signals.md)。書かない）

## 2. 要件

| ID | 要件 | NFR・intent |
| --- | --- | --- |
| REQ-OBS-001 | 起動の段 3（高い番地へ移った後）から、記録をリングに書ける。段 0〜2 は、最後に通った段の番号を 1 語に書く | NFR-011、ADR-0003 |
| REQ-OBS-002 | 記録の書き込みは、どの文脈（割り込みの処理の中、どのスピンロックを持っていても）から呼んでも、眠らず、メモリを割り当てず、デッドロックしない | ADR-0009 |
| REQ-OBS-003 | リングが満ちたら古い記録から上書きし、失った件数を数える。読み手は通し番号の飛びで失ったことを知る | NFR-011 |
| REQ-OBS-004 | コンソールへの 1 行は決まった書式（4.2 節）にし、機械で解析できる | NFR-010 |
| REQ-OBS-005 | パニックのとき、クラッシュの記録（理由、バージョン、ビルドの ID、例外のレジスタ、汎用のレジスタ、呼び出しの経路、持っていたロック、数の写し、最後の記録 64 件）をコンソールに出す。ロックを持ったコアが止まっていても出せる | NFR-011 |
| REQ-OBS-006 | パニックの処理の中で、さらにパニックが起きても、少なくとも 1 行（「二重のパニック」と番地）を出して止まる | NFR-011 |
| REQ-OBS-007 | パニックの処理は、ディスクに書かない | 守るべき振る舞い（落ちても壊れない） |
| REQ-OBS-008 | 呼び出しの経路の復元は、壊れたスタックでもパニックせず、上限（32 段）で止まる | NFR-011 |
| REQ-OBS-009 | 空きページ、プロセスの数、ゾンビの数を、ユーザーのプロセスから読める | NFR-004 |
| REQ-OBS-010 | 記録と数に、ユーザーのメモリの中身、ファイルの中身、乱数の値を出さない | 守るべき振る舞い（隔離） |
| REQ-OBS-011 | パニック・試験の失敗のときに、記録のリングとクラッシュの記録がコンソールとファイルに残る割合 100% | NFR-011 |

## 3. 本家の形（確かめたこと）

いずれも 2026-12-19 に確認。GPL のコードは読んでいない（[intent.md](../intent.md) の L2）。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| カーネルの記録の読み出し | `syslog(2)`（`klogctl`）。操作の番号は `CLOSE` 0〜`SIZE_BUFFER` 10。`READ_ALL` 3 は消さずに最後の `len` バイトを読み、読んだバイト数を返す。`SIZE_BUFFER` 10 は記録の溜めの大きさを返す。3 と 10 以外は特権が要る | [syslog(2)、Linux man-pages 6.20](https://man7.org/linux/man-pages/man2/syslog.2.html)（2026-12-19） |
| ログの水準 | `KERN_EMERG` 0、`ALERT` 1、`CRIT` 2、`ERR` 3、`WARNING` 4、`NOTICE` 5、`INFO` 6、`DEBUG` 7 | 同上 |
| POSIX の扱い | POSIX はカーネルの記録の読み出しを決めない。`dmesg` は POSIX のユーティリティにない | [POSIX の utilities の索引](https://pubs.opengroup.org/onlinepubs/9799919799/idx/utilities.html)（2026-12-19。[userland-and-libc.md](userland-and-libc.md) の 3 節と同じ） |
| フレームの記録 | AAPCS64 の 6.4.6：フレームの記録は 2 つの 64 ビットの値。低い番地が 1 つ前のフレームの記録を指し、高い番地が入口の LR。鎖の終わりは番地 0。どこまで記録を保つかはプラットフォームが 4 段から選ぶ | [AAPCS64（Issue 2026Q3）](https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst)（2026-12-19） |
| 例外のレジスタ | `ESR_EL1`（理由の種類はビット 31:26）、`FAR_EL1`（フォルトの番地）、`ELR_EL1`（戻る番地）、`SPSR_EL1` | Arm のシステムレジスタの文書（DDI 0601）。種類の値は [boot-and-platform.md](boot-and-platform.md) の 3 節（公式の頁での照合は**未検証**） |
| 時刻の元 | `CNTVCT_EL0` と `CNTFRQ_EL0` | [boot-and-platform.md](boot-and-platform.md) の 3 節 |
| virtio のコンソールの非常の書き込み | `VIRTIO_CONSOLE_F_EMERG_WRITE`（2）のとき、設定の欄 `emerg_wr` に書いて 1 文字を出す | [virtio 1.3 の 5.3](https://docs.oasis-open.org/virtio/virtio/v1.3/virtio-v1.3.html)（2026-12-19） |
| 2 つの場のコンソールが `EMERG_WRITE` を出すか | 公式の資料に記述がない | **未検証**（`vz-devicetree-poc`、`ci-qemu-parity-poc`） |

## 4. 記録のリング

[ADR-0140](../decisions/0140-kernel-log-ring-and-line-format.md) で決めた。

### 4.1 形

- 256 KiB の静的な領域（`.bss`）。ヒープより前から使える。
- 1 件は、見出し（通し番号 8 バイト、時刻 8 バイト（`CNTVCT_EL0` の値）、コア 1 バイト、水準 1 バイト、発生元の番号 2 バイト、本文の長さ 2 バイト、予備 2 バイト）と本文（UTF-8、512 バイトまで）。8 バイトの境にそろえる。
- 書き込みは `klog` のスピンロック（順位 900）の中で、書く位置を進めて写す。ロックの中では写すだけで、書式の組み立て（数を文字にするなど）はロックの外で、呼んだ側のスタックの 512 バイトの溜めで行う。
- 満ちたら、先頭の古い記録を捨てて場所を作り、捨てた件数を数える（REQ-OBS-003）。
- 段 0〜2 は Rust に入る前なので、リングに書かない。最後に通った段の番号を `.bss` の 1 語（`boot_stage`）にだけ書く。QEMU の gdb でこの語とリングを読む。

### 4.2 水準と書式

| 水準 | 名前 | 使う所 | コンソールの既定 |
| --- | --- | --- | --- |
| 0 | `emerg` | パニック | 出す |
| 1 | `alert` | 止める直前（読み出し専用での上げ、装置の `Broken`） | 出す |
| 2 | `crit` | 隔離の破れの疑い（回復の表にない番地のフォルト） | 出す |
| 3 | `err` | 要求の失敗（`EIO`、初期化の失敗） | 出す |
| 4 | `warn` | 続けられる異常（コアを外した、引数を無視した） | 出す |
| 5 | `notice` | 起動の段の区切り、ルートの上げ | 出す |
| 6 | `info` | 装置の発見、数の要約 | 出す |
| 7 | `debug` | 開発の時の詳細 | 出さない |

- 起動の引数 `loglevel=N` で、コンソールに出す上限の水準を変える（既定は 6）。リングには全部の水準を書く。
- コンソールの 1 行の書式：`<通し番号> <秒>.<マイクロ秒> c<コア> <水準の 1 字> <発生元>: <本文>`。例：`000123 0.004512 c0 N boot: stage=4 begin`。水準の 1 字は `E A C R W N I D`（0〜7）。
- 本文は、印字できる ASCII と UTF-8 だけにし、改行と制御の文字は `\xNN` に置き換える。機械で読む値は `key=value` を空白で並べる（例：`cpu.online=4 cpu.excluded=0`）。
- 発生元の名前は、モジュールの短い名前（`boot`、`mm`、`pci`、`virtio`、`blk`、`fs`、`journal`、`sched`、`sys`、`sig`、`tty`、`smp`、`panic`）。名前に本家の OS の名前を使わない。
- 頻度の抑え：同じ呼び出しの場所からの記録は 1 秒に 10 件まで。超えた分は数え、次に書けたときに `suppressed=N` を添える。水準 0〜2 は抑えない。

### 4.3 コンソールへの流し方

```mermaid
sequenceDiagram
    participant W as 書き手（任意の文脈）
    participant R as 記録のリング（klog）
    participant D as 流す役（割り込みの外の書き手）
    participant C as virtio のコンソール
    participant L as 起動器
    W->>R: klog を取り、1 件を写して外す
    W->>D: 割り込みの外なら、そのまま流す役を試す
    D->>R: 前に流した番号の次から、今の番号までを読む
    D->>C: 1 行ずつ送信の輪へ（満杯なら捨てて数える）
    C->>L: コンソールの出力
    L->>L: console.log に書く
    Note over W,D: 割り込みの処理の中の書き手は流さない。次の割り込みの外の書き手か、ユーザーへ戻る時点で流す
```

- 流す役は、試しに取れたときだけ流す（取れなければ、いま流しているほかのコアに任せる）。流す役の印は原子の値で、ロックの順位の表の外に置く（眠らず、待たず、試すだけなので順序の議論が要らない）。
- 段 7 でコンソールが使えるようになったら、それまでにリングに貯まった記録を全部流す。
- コンソールがない場合は流さず、リングに貯め続ける。

### 4.4 `syslog(2)` での読み出し

- 操作 `READ_ALL`（3）と `SIZE_BUFFER`（10）だけを実装し、ほかの操作は `EPERM`（特権の操作）か `EINVAL` を返す。S1 では 3 と 10 の読み出しを誰にでも許す（1 人の利用者。S2 の複数の利用者で見直す）。
- `READ_ALL` が返す中身は、4.2 節のコンソールの書式の行を、古いものから並べた文字列にする（Linux の書式と同じにはしない。差は「説明のある差」の候補として [conformance-and-testing.md](conformance-and-testing.md) に渡す）。
- `SIZE_BUFFER` は、書式にしたときの最大の大きさ（256 KiB × 2）を返す。
- 番号と `syscall_table` の行は [syscalls-and-abi.md](syscalls-and-abi.md) で決める。

## 5. パニックとクラッシュの記録

[ADR-0141](../decisions/0141-panic-handling-and-crash-record.md) で決めた。

### 5.1 パニックになるもの、ならないもの

| 出来事 | 振る舞い |
| --- | --- |
| カーネルの番地でのフォルト（回復の表にない） | パニック |
| ユーザーの番地でのフォルトで、回復の表にある場所 | `EFAULT`（[syscalls-and-abi.md](syscalls-and-abi.md)。パニックではない） |
| ユーザーのプロセスのフォルト | シグナル（[signals.md](signals.md)） |
| Rust の `panic!`、配列の範囲の外、`unwrap` の失敗 | パニック |
| ロックの順序の違反（デバッグのビルド） | パニック（持っているロックの一覧を記録） |
| カーネルのスタックの守りのページへのフォルト | コアごとの非常用のスタックに替えてからパニック（[memory.md](memory.md) の障害の表） |
| 装置の異常、ファイルシステムの不整合、壊れた入力 | パニックにしない。エラーを返して記録する（各領域の決まり） |

### 5.2 パニックの順序

```mermaid
sequenceDiagram
    participant P as パニックしたコア
    participant O as ほかのコア
    participant C as コンソール（待ち合わせ）
    participant L as 起動器
    P->>P: 割り込みを止め、パニックの印を原子の比べ替えで取る
    Note over P: 取れなければ、ほかのコアが処理中。自分は止まる
    P->>O: 停止の IPI（SGI 2）
    O->>O: レジスタをコアごとの場所に保存し wfi
    O-->>P: 止まった印（100 ms まで待つ）
    P->>P: klog のロックを奪う（ほかのコアは止まっている）
    P->>C: 始まりの印、理由、レジスタ、経路、ロック、数、最後の 64 件、終わりの印
    C->>L: コンソールの出力
    P->>P: 自動で電源を切る設定なら SYSTEM_OFF、そうでなければ wfi
    L->>L: 印の間を crash.txt に切り出し、シンボルに変換する
```

- 100 ms でほかのコアが止まらなければ、`klog` を奪わずに、リングを通さない出力（下）で記録を出す。止まらなかったコアの番号を記録する。
- 出力の道筋：コンソールの非常の書き込み（`EMERG_WRITE`）があればそれを、なければ送信のキューの専用の記述子を待ち合わせで使う（[devices-and-drivers.md](devices-and-drivers.md) の 6.1 節）。どちらもロックを取らない。
- 二重のパニック：コアごとの「パニックの深さ」を見て、2 回目なら 1 行（`panic: double fault pc=...`）だけを出して `wfi` で止まる。3 回目は何も出さずに止まる。
- 試験の時（起動器が起動の引数に試験の引数を入れたとき。引数の名前は [boot-and-platform.md](boot-and-platform.md) の `test=` と [terminals-and-shell.md](terminals-and-shell.md) の `<os>.run=` で揃っていない）は、記録を出した後に `SYSTEM_OFF` を呼び、起動器が早く終われるようにする。試験の結果の形（失敗の符号）は [conformance-and-testing.md](conformance-and-testing.md) で決める。ふつうの起動では `wfi` で止まり、QEMU の gdb で調べられるようにする。

### 5.3 クラッシュの記録の書式

始まりの印と終わりの印で囲み、間は `key: value` の行にする。起動器と解析の道具は印で切り出す。起動器は始まりの印を「パニックの印」とみなし、終了の符号 4 で終わる（[conformance-and-testing.md](conformance-and-testing.md) の 10.2 節）。

| 行 | 中身 |
| --- | --- |
| `=== crash begin v1 ===` | 始まり（書式のバージョン） |
| `reason:` | パニックの理由（1 行。`panic!` の文、例外の種類） |
| `version:`、`build_id:` | カーネルのバージョン、ビルドの ID（ELF の `.note` の値。[delivery.md](delivery.md)） |
| `cpu:`、`task:` | パニックしたコア、走っていたプロセスの PID と名前 |
| `esr:`、`far:`、`elr:`、`spsr:` | 例外のレジスタ（例外のときだけ） |
| `x0:` 〜 `x30:`、`sp:` | 汎用のレジスタ（16 進） |
| `frame.N:` | 呼び出しの経路。`N` は 0 から、値は番地（16 進）。32 段まで |
| `locks:` | 持っていたロックの名前と順位（デバッグのビルド） |
| `other.cpuN.elr:`、`other.cpuN.frame.M:` | 止めたほかのコアの戻る番地と経路 |
| `counter.<名前>:` | 数の写し（6 節） |
| `log:` | 最後の 64 件（4.2 節の書式） |
| `=== crash end ===` | 終わり |

- 番地はシンボルに変換せずに出す。カーネルの中にシンボルの表を持たない。起動器（または QEMU の包み）が、ビルドの成果物の、シンボルを残した ELF（`build_id` が一致するもの）で変換し、`crash.symbolized.txt` を作る（[delivery.md](delivery.md)）。
- ユーザーのメモリ、ファイルの中身、乱数のプールの中身を出さない（REQ-OBS-010）。レジスタの値はユーザーの値を含みうるが、パニックしたカーネルの調べに要るので出す。S2 の複数の利用者で見直す（[security.md](security.md)）。

### 5.4 呼び出しの経路の復元

- カーネルはフレームポインタを保つ形でビルドする（AAPCS64 の 4 段のうち、いつでも有効なフレームの記録を指す段。[delivery.md](delivery.md) のビルドの設定）。
- `x29` から鎖を辿る。各段で、番地が 16 バイトの境、今のスタック（そのプロセスのカーネルのスタックか、コアごとの例外のスタック）の範囲の中、前の段より高い、を確かめ、違えば止める。0 で終わる。32 段で止める。
- 例外の入口は、割り込まれた側の `ELR` と `x29` でフレームの記録を作ってから処理に入る。これで、例外をまたいで経路を辿れる。

## 6. 数の計測

[ADR-0142](../decisions/0142-kernel-counters-and-exposure.md) で決めた。

- 数はコアごとの 64 ビットの値で持ち、加えるときはそのコアの値だけを触る（割り込みを止めた中か原子の加算）。読むときに全部のコアを足す。
- 一覧は固定にし、足すときはこの表に行を足す。

| 名前 | 種類 | 意味 | 持ち主の領域 |
| --- | --- | --- | --- |
| `mem.pages_total` | 値 | 使えるページの数 | memory |
| `mem.pages_free` | 値 | 空きページの数 | memory |
| `mem.reserve_low` | 累計 | 予備のページが 16 枚を切った回数 | memory |
| `proc.count` | 値 | プロセスの数 | processes-and-scheduling |
| `proc.zombies` | 値 | ゾンビの数 | processes-and-scheduling |
| `proc.forks`、`proc.execs` | 累計 | fork・exec の回数 | processes-and-scheduling |
| `sched.switches` | 累計 | コンテキストの切り替えの回数 | processes-and-scheduling |
| `irq.<INTID>` | 累計 | INTID ごとの割り込みの回数 | boot-and-platform |
| `irq.unknown` | 累計 | 表にない INTID | boot-and-platform |
| `timer.late` | 累計 | タイマーが仕掛けた時刻より 10 ms 以上遅れて来た回数 | boot-and-platform |
| `sys.calls` | 累計 | システムコールの回数 | syscalls-and-abi |
| `sys.enosys` | 累計 | `ENOSYS` を返した回数（番号ごとの内訳は syscalls-and-abi の記録） | syscalls-and-abi |
| `blk.reads`、`blk.writes`、`blk.flushes`、`blk.errors` | 累計 | ブロックの要求 | devices-and-drivers |
| `virtio.broken` | 累計 | `Broken` になった装置の数 | devices-and-drivers |
| `fs.commits`、`fs.replays` | 累計 | ジャーナルの確定、起動の時の再生 | filesystem |
| `log.dropped`、`log.suppressed`、`console.dropped` | 累計 | 記録の上書き、頻度の抑え、コンソールで捨てた行 | observability |

- 見せ方は 3 つ：
  - `/proc/counters`：1 行に `名前 値`。読み出しだけ。Linux にないファイルで、本システムの決め事（[filesystem.md](filesystem.md) の 4.6 節の最小の `/proc` に足す）。
  - クラッシュの記録の `counter.*` の行。
  - 試験の時（`test=`）の電源の切断の直前に、全部の数を 1 行ずつ記録に書く。長い負荷の試験は、これと `/proc/meminfo`・`/proc/counters` を 60 秒ごとに読む（NFR-004）。

## 7. 例：試験の中でのカーネルのフォルト

QEMU の 4 コアで、試験 `fs_rename_stress` の最中に、コア 2 がカーネルの番地 `0xffff_0000_7a3f_1008` を読んでフォルトした。

1. コア 2 の例外の入口：`ESR_EL1` = `0x9600_0006`（同じ EL からのデータのアボート、種類 `0x25`）、`FAR_EL1` = `0xffff_0000_7a3f_1008`、`ELR_EL1` = `0xffff_ffff_8004_2a10`。回復の表にない番地なのでパニック。
2. パニックの印を取る（ほかのコアはパニックしていない）。停止の IPI を コア 0・1・3 に送る。3 つとも 0.2 ms で止まった印を返す。
3. `klog` を奪う。コア 0 がちょうど `klog` を持っていたが、止まっているので書き換えは起きない。
4. コンソールの非常の書き込みはない（QEMU の `virtconsole` が `EMERG_WRITE` を出さなかったとする）。送信のキューの専用の記述子で、待ち合わせで出す。記録は約 180 行、約 9 KiB。
5. 出力（抜粋）：

| 行 | 値 |
| --- | --- |
| `reason:` | `data abort at EL1, far=0xffff00007a3f1008` |
| `cpu:`、`task:` | `2`、`pid=41 name=fs_rename_stress` |
| `frame.0:` 〜 `frame.3:` | `0xffffffff80042a10`、`0xffffffff80038c44`、`0xffffffff8001f0b8`、`0xffffffff80011e20` |
| `locks:` | `inode(110) bcache(310)` |
| `counter.mem.pages_free:` | `98211` |
| `log:`（最後） | `000981 12.441207 c2 W fs: rename retry dir=17` |

6. 試験の時なので `SYSTEM_OFF` を呼ぶ。起動器（QEMU の包み）は、コンソールの出力の印の間を `crash.txt` に切り出し、`build_id` が一致する ELF で番地を変換して `crash.symbolized.txt` を作る（`frame.0` → `fs::dir::lookup`、など）。
7. エージェントは、`crash.symbolized.txt` の経路と `locks:` から、`rename` の中でディレクトリの項目を辿っている所と分かる。[runbooks/kernel-panic-triage.md](../runbooks/kernel-panic-triage.md) の手順で、同じ種で再現する。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| コンソールの前（段 3〜6）で止まった | 起動器の時間の上限、出力なし | リングと `boot_stage` に残る | QEMU の gdb でリングと `boot_stage` を読む（runbooks） |
| 段 0〜2 で止まった | 同上 | `boot_stage` だけに残る | 同上 |
| リングが満ちた | 書く位置が読み終わりに追いつく | 古いものを捨て、`log.dropped` を数える | 必要なら水準を下げる |
| コンソールの送信の輪が満杯 | 送信の失敗 | 行を捨て、`console.dropped` を数える | リングには残る |
| ほかのコアが止まらない | 100 ms の待ち | `klog` を奪わず、リングを通さずに出す | 止まらなかったコアを記録 |
| 二重のパニック | パニックの深さ | 1 行だけ出して止まる | 経路の復元・出力の道筋の誤りを疑う |
| 呼び出しの経路が壊れている | 5.4 節の検査 | そこで止め、`frame.N: <broken>` を出す | — |
| クラッシュの記録が終わりの印なしで切れた | 起動器の切り出し | 切れたまま `crash.txt` に残し、「不完全」と印を付ける | 出力の道筋を調べる |

## 9. 上限

| 項目 | 上限 | 理由 |
| --- | --- | --- |
| 記録のリング | 256 KiB | 起動から 1 分ほどの `info` を保つ大きさ。128 MiB の VM（NFR-008）でも小さい |
| 1 件の本文 | 512 バイト | スタックの溜めの大きさ |
| 頻度の抑え | 1 つの場所から 1 秒に 10 件 | 嵐でリングを埋めない |
| 呼び出しの経路 | 32 段 | 壊れたスタックで回り続けない |
| クラッシュの記録の最後の記録 | 64 件 | 出力を 10 KiB 前後に収める |
| ほかのコアの停止の待ち | 100 ms | concurrency-and-smp の決まり |
| 数の種類 | 固定の一覧（6 節）。`irq.<INTID>` は使われた INTID だけ | 表を固定の大きさにする |

## 10. セキュリティ

- 記録と数に、ユーザーのメモリの中身、ファイルの中身、乱数の値を出さない（REQ-OBS-010）。パスなどの文字列を記録に出すときは、64 バイトで切る。
- `syslog(2)` の読み出しを S1 で誰にでも許すのは、利用者が 1 人だから。カーネルの番地（ポインタ）が記録に出るので、S2 で複数の利用者を持つときは、特権を要するか、番地を隠す（[security.md](security.md)）。
- KASLR を持たないので（ADR-0020）、番地を記録に出しても新しく漏らす情報はない。KASLR を足すときは、この判断を見直す。
- 起動の引数で記録を切る、パニックを無視する設定は作らない。

## 11. テスト

### 11.1 決定表

| ID | 何を | 主な行 |
| --- | --- | --- |
| DT-OBS-001 | 記録を書いた後の流し方（4.3 節） | 割り込みの中か × 流す役が取れるか × コンソールがあるか × 送信の輪が満杯か |
| DT-OBS-002 | パニックの処理（5.2 節） | パニックの印が取れるか × ほかのコアが 100 ms で止まるか × `EMERG_WRITE` の有無 × 深さ 1・2・3 × 試験の時か |
| DT-OBS-003 | パニックにするか（5.1 節の表） | 出来事の種類 × 振る舞い |

### 11.2 性質

| ID | 性質 |
| --- | --- |
| PROP-OBS-001 | 記録のリングから読んだ記録の通し番号は単調に増え、飛びの数の和は `log.dropped` と一致する |
| PROP-OBS-002 | どの長さ・中身の本文を書いても、リングの外を書かず、読んだ本文は書いた本文の先頭（512 バイトまで、制御の文字を置き換えたもの）と一致する |
| PROP-OBS-003 | どんなスタックの中身でも、経路の復元はパニックせず、32 段以内で止まり、スタックの範囲の外を読まない |
| PROP-OBS-004 | コアごとの数を足した値は、どの順に加えても、加えた回数の和と一致する（S1 で減らす数は `mem.pages_free` などの値だけで、同じ規則で確かめる） |

### 11.3 試験の形

- リング、書式、経路の復元、クラッシュの記録の組み立ては、ハードウェアに依存しない crate に置き、ホストの性質ベーステストで確かめる。
- VM の試験：試験用のシステムコール（デバッグのビルドだけ）でわざとパニックさせ、起動器の `crash.txt` に、始まりと終わりの印と全部の必須の行があることを確かめる。4 コアで、ほかのコアが `klog` を持っている間にパニックさせる試験を含める。
- 二重のパニックの試験（クラッシュの記録の出力の中でわざとフォルトさせる）で、1 行が出て止まることを確かめる。
- 夜ごとの試験の失敗のうち、`crash.txt` が切れていた・なかった割合を数え、NFR-011 の判定に使う。

## 12. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E11-S1 記録のリングとログの水準 | 4 節、`boot_stage` | REQ-OBS-001〜004、DT-OBS-001、PROP-OBS-001・002 |
| E11-S2 パニックの記録 | 5.1〜5.4 節 | REQ-OBS-005・006・008・010、DT-OBS-002・003、PROP-OBS-003 |
| E11-S3 クラッシュの記録の出力 | 5.3 節の書式、起動器の切り出しとシンボルの変換（delivery と合わせる） | REQ-OBS-007・011 |
| E11-S4 数の計測 | 6 節、`/proc/counters` | REQ-OBS-009、PROP-OBS-004 |
| E4-S3 のうち `syslog(2)` | 4.4 節 | REQ-OBS-004 |

## 13. 未解決の問い

- `syslog(2)` の `READ_ALL` の中身を Linux の書式（`<水準>` の前置きなど）に合わせるか。推奨は合わせない（4.2 節の書式 1 つにする）。差分の試験で `dmesg` の出力を比べないなら影響がない。[conformance-and-testing.md](conformance-and-testing.md) と合わせて決める。
- `/proc/counters` を足すことを、[filesystem.md](filesystem.md) の最小の `/proc` の表に入れるか。推奨は入れる（長い負荷の試験が使う）。
- パニックの後に、ふつうの起動でも自動で電源を切るか。推奨は切らない（QEMU の gdb で調べるため）。起動器の時間の上限が働く。
- クラッシュの記録をディスクの予約の区画に書くか。推奨は書かない（REQ-OBS-007。ディスクが壊れている時に書くと被害が広がる）。起動器がコンソールの出力を残すので足りる。

## 14. quality.md・runbooks・data-model への項目

- quality.md の 2.2.2：PROP-OBS-001〜004、DT-OBS-001〜003 を足す。
- quality.md の 5 節に E11 の行を足す：わざとのパニックでの `crash.txt` の必須の行、二重のパニック、ほかのコアが `klog` を持つ間のパニック。合格の基準は「切れた・ない `crash.txt` が 0」。
- runbooks/kernel-panic-triage.md：「確認」の 2 に、`crash.symbolized.txt` の読み方（`reason`、`frame.N`、`locks`、`other.cpuN`）を足す。3 に、QEMU の gdb で `boot_stage` の語とリングを読む手順を足す。「事後」に、記録の項目を足すときは 6 節の数の表と 5.3 節の書式の行に足す、を足す。
- runbooks/README.md の SLI：「夜ごとの試験の失敗のうち、`crash.txt` が完全に残った割合」を NFR-011 の SLI として足す。
- data-model：記録のリングの 1 件の形（見出し 24 バイト + 本文）、クラッシュの記録の書式（`v1` の行の一覧）、数の一覧の表。
