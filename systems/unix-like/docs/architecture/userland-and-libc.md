# Userland and libc: UNIX 系 OS

ユーザー空間で動くものの設計。Rust のプログラムが使うシステムコールの層（ランタイムの crate）、基本のコマンド、C のテストツールを musl でビルドする仕組み、ディスクイメージの中身と組み立て方、`uname` の値を扱う。全体像は [README.md](README.md) にある。

前提となる決定は次のとおり。

- ユーザーランドは Rust で書き、C のテストツールは musl と静的にリンクする（[ADR-0001](../decisions/0001-rust-aarch64-and-crate-boundaries.md)）
- システムコールの ABI は Linux の AArch64 の一部に合わせる。Rust のプログラムは自前の小さなシステムコールの層を持つ。動的リンクは S2（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)）
- ディスク上の形式と `mkfs` は filesystem の領域（[ADR-0008](../decisions/0008-own-filesystem-with-metadata-journal.md)、[filesystem.md](filesystem.md)）
- 本家の名前を識別子に使わない（AGENTS.md、[リポジトリ共通の ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0130](../decisions/0130-userland-runtime-crate-and-multicall-binary.md) | Rust のユーザーランドは `no_std` と `alloc` の上の自前のランタイムの crate（`<os>-rt`）で書く。番号と構造体の構造はカーネルと共有する ABI の crate（`<os>-abi`）から取る。基本のコマンドは 1 つの ELF（`/bin/box`）にまとめ、`argv[0]` で選ぶ。init とシェルは別の ELF |
| [0131](../decisions/0131-musl-toolchain-for-c-test-tools.md) | musl はバージョンとハッシュを固定したソースから、CI の Linux の上で clang と lld でビルドする。テストツールは `-static -no-pie`（`ET_EXEC`）。static-pie は S2 |
| [0132](../decisions/0132-disk-image-manifest-and-reproducible-build.md) | ディスクイメージは、置くファイルの一覧（`image/*.toml`）から `mkfs --manifest` で作る。基本のイメージと試験のイメージの 2 つ。時刻・inode の順・ファイルシステムの ID を中身から決め、同じ入力から同じハッシュのイメージを作る |

## 1. 範囲

- 扱う：
  - Rust のユーザーランドのランタイムの crate（`_start`、引数と環境と補助の表、システムコールのラッパー、`errno`、メモリの割り当て、パニック、入出力のバッファ）
  - カーネルと共有する ABI の crate（番号、構造体の構造、定数）
  - 基本のコマンドと、その選んだ選択肢
  - C のテストツールのビルドの仕組み（musl のツールチェーン）
  - ディスクイメージの中身（ディレクトリのツリー、`/etc` のファイル、ライセンスの表示）と組み立て方
  - `uname` の値
- 扱わない：
  - init とシェル（[terminals-and-shell.md](terminals-and-shell.md)）。ここは、それらが使うランタイムの crate とイメージ内の置き場所を決める
  - ELF の読み込みと、補助の表（auxv）を積むこと（[processes-and-scheduling.md](processes-and-scheduling.md)）。ここは、musl と `<os>-rt` が読む項目を要件として出す
  - `syscall_table` と各システムコールの振る舞い（[syscalls-and-abi.md](syscalls-and-abi.md)）
  - どの試験の集合を使うか、結果の受け渡し（[conformance-and-testing.md](conformance-and-testing.md)）
  - ツールチェーンの固定とリリース（[delivery.md](delivery.md)）。ここは musl とイメージの組み立てを決め、固定の仕組みは delivery に任せる
  - 名乗り（`sysname` の最終の値）の法的な扱い（[intent.md](../intent.md) の L1。法務の確認待ち）

## 2. 要件

| 要件 | 目標 | NFR・intent |
| --- | --- | --- |
| REQ-USER-001 Linux でも動く | `/bin/box`・init・シェルと Rust の試験のプログラムは、同じ ELF のまま Linux の AArch64 でも動く | ADR-0005、差分テスト（ADR-0010） |
| REQ-USER-002 番号の正本は 1 つ | システムコールの番号と構造体の構造は、カーネルとユーザーランドで同じ crate から取る | AGENTS.md の「システムコールの入口は 1 つの表」 |
| REQ-USER-003 基本のコマンド | 3.2 節の表のコマンドと選択肢が、POSIX の XCU の該当の文どおりに動く（選んだ選択肢の範囲で） | intent の MVP |
| REQ-USER-004 C のテストツールが動く | musl で静的にリンクしたテストツールが、本システムと Linux の両方で動く | NFR-002 |
| REQ-USER-005 再現できるイメージ | 同じソース・同じツールチェーン・同じ一覧から、同じハッシュのディスクイメージ | NFR-013 を広げる |
| REQ-USER-006 小さなイメージ | 基本のイメージは 64 MiB、使うのは 8 MiB 以内。128 MiB の VM で動く | NFR-008 |
| REQ-USER-007 ライセンスの表示 | イメージに入れる第三者の部品（musl など）の表示を、イメージの中と配布物に置く（形は法務の確認待ち：L3） | intent の L3 |
| REQ-USER-008 本家の名前を出さない | コマンド、ファイル名、`uname` の値、ログの接頭辞に本家の名前を使わない | AGENTS.md の名前の規則 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| `uname` の構造体 | `struct utsname` は `sysname`・`nodename`・`release`・`version`・`machine` の 5 つの文字列 | [POSIX sys/utsname.h](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/sys_utsname.h.html)（2026-12-19） |
| 基本のコマンド | `ls`・`cat`・`echo`・`mkdir`・`rmdir`・`rm`・`cp`・`mv`・`ln`・`ps`・`kill`・`uname`・`wc`・`head`・`test`・`sleep`・`touch`・`pwd`・`env`・`chmod`・`true`・`false` は POSIX の XCU にある。`sync`・`dmesg`・`poweroff` はない | [POSIX の utilities の索引](https://pubs.opengroup.org/onlinepubs/9799919799/idx/utilities.html)（2026-12-19） |
| シェル | `sh` の言語は XCU の 2 章「Shell Command Language」 | [POSIX sh](https://pubs.opengroup.org/onlinepubs/9799919799/utilities/sh.html)（2026-12-19） |
| musl | MIT のライセンス（2012 年から）。静的にリンクしたバイナリは外への依存がない | [musl の about](https://musl.libc.org/about.html)（2026-12-19） |
| musl の最新のバージョン | 未検証（公式のページが応答しなかった）。delivery の領域で固定するときに確認する | — |
| musl の静的なバイナリが起動のときに読む補助の表の項目、使うシステムコール | 未検証。musl のソース（MIT。GPL ではないので L2 の制限の外）を E10-S2 で読んで確認する | — |
| Linux の `uname` の `domainname` などの拡張の項目 | 未検証 | — |

## 4. ランタイムの crate とコマンド

### 4.1 crate の分け方

ユーザーランドの Rust は、3 つの crate の上に建てる。番号と構造体の構造はカーネルと共有する（ADR-0130）。

```mermaid
flowchart TB
  abi["&lt;os&gt;-abi<br/>番号・構造体の構造・定数（no_std、unsafe なし）"]
  kern["カーネル<br/>syscall_table"]
  rt["&lt;os&gt;-rt<br/>_start・システムコールのラッパー・割り当て・入出力"]
  box["/bin/box<br/>基本のコマンド"]
  init["/sbin/init"]
  sh["/bin/sh"]
  tests["Rust の試験のプログラム"]
  abi --> kern
  abi --> rt
  rt --> box
  rt --> init
  rt --> sh
  rt --> tests
```

- `<os>-abi` を共有すると、番号の誤りがカーネルとユーザーランドで同じになり、自分どうしの試験では見つからない。同じ ELF を Linux で動かす差分テスト（REQ-USER-001）が、この共通の誤りを見つける。
- `<os>-abi` の番号と構造体の構造は、公開文書から書き起こす（ADR-0005。Linux の UAPI のヘッダーファイルをコピーするかは L2）。

### 4.2 `<os>-rt` の中身

| 部品 | 決めたこと |
| --- | --- |
| `_start` | スタックから `argc`・`argv`・`envp`・補助の表を読み、`main(args, env)` を呼び、戻り値で `exit_group` |
| システムコールの包み | `svc #0`、番号は x8、引数は x0〜x5。戻り値が -4095〜-1 なら `Err(Errno)`。すべてのラッパーは `Result<T, Errno>` を返す |
| 割り当て | `brk` で伸ばす小さな割り当て（空きの一覧）と、64 KiB 以上は無名の `mmap`。`alloc` の `GlobalAlloc` に適用する |
| パニック | 標準エラーに 1 行を書き、`SIGABRT` を自分に送る（終了の状態はシグナル 6） |
| 入出力 | 4096 バイトのバッファ付きの読み書き。端末なら行ごとに流す |
| シグナル | `rt_sigaction` の包みと、`sa_restorer` に置く `rt_sigreturn` の踏み台（[signals.md](signals.md)） |
| 時刻 | `clock_gettime` の包み（vDSO は使わない。S1 のカーネルは vDSO を出さない） |
| スレッド | 持たない（S2） |

`<os>-rt` が読む補助の表の項目は `AT_PAGESZ`・`AT_RANDOM`・`AT_HWCAP`。musl が静的なバイナリで読む項目（`AT_PHDR` など。TLS の初期化に使うと考えられる）は未検証で、E10-S2 で musl のソースから確認し、[processes-and-scheduling.md](processes-and-scheduling.md) の execve の要件に足す。

### 4.3 基本のコマンド

1 つの ELF `/bin/box` が、`argv[0]` の最後の部分で動作を選ぶ。各コマンド名は `/bin/box` へのハードリンク（シンボリックリンクを S1 で持たないことがあるため。[filesystem.md](filesystem.md) の 14 節）。

| コマンド | S1 の選択肢 | 主なシステムコール | 判定基準 |
| --- | --- | --- | --- |
| `ls` | `-l`・`-a`・`-d`・`-1`（並びは名前のバイト順） | `openat`・`getdents64`・`newfstatat` | XCU ls |
| `cat` | なし（引数なしは標準入力） | `read`・`write` | XCU cat |
| `echo` | なし（`-n` も扱わない。XCU の文どおり） | `write` | XCU echo |
| `mkdir`・`rmdir` | `-p` | `mkdirat`・`unlinkat(AT_REMOVEDIR)` | XCU mkdir・rmdir |
| `rm` | `-r`・`-f` | `unlinkat` | XCU rm |
| `cp` | `-r`（中身と mode をコピーする） | `openat`・`read`・`write`・`fchmod` | XCU cp |
| `mv` | なし（`EXDEV` ならコピーして消す） | `renameat`、`EXDEV` のとき cp と rm の処理 | XCU mv |
| `ln` | `-s` | `linkat`・`symlinkat` | XCU ln |
| `ps` | `-e`・`-f` の一部（PID・PPID・状態・名前） | `/proc/<pid>/stat` を読む（[filesystem.md](filesystem.md) の 4.6 節） | XCU ps |
| `kill` | `-s 名前`・`-l`・`-数` | `kill` | XCU kill |
| `uname` | `-a`・`-s`・`-n`・`-r`・`-v`・`-m` | `uname` | XCU uname |
| `wc`・`head` | `wc -l -w -c`、`head -n` | `read` | XCU wc・head |
| `test`・`[` | ファイルの種類、文字列、整数の比較 | `newfstatat`・`faccessat` | XCU test |
| `sleep`・`touch`・`pwd`・`env`・`chmod`・`true`・`false` | `touch -c`、`chmod` は 8 進の mode だけ | `nanosleep`・`utimensat`・`getcwd`・`execve`・`fchmodat` | XCU の各ページ |
| `sync` | なし | `sync` | Linux の振る舞い（XCU にない） |
| `poweroff` | なし | `reboot`（電源を切る命令） | 本システムの決め事（[boot-and-platform.md](boot-and-platform.md)） |
| `dmesg` | なし | ログのリングバッファを読む入口（[observability.md](observability.md) で決める） | 本システムの決め事 |

- 終了の状態は、成功 0、失敗は 1 以上（XCU の各ページの「EXIT STATUS」に従う）。
- 出力の文言は POSIX の文に合わせ、GNU の coreutils の文言には合わせない。コマンドの出力は差分テストの比べる対象にしない（差分テストはシステムコールの試験のプログラムで行う。[conformance-and-testing.md](conformance-and-testing.md)）。
- 選択肢を追加するときは、この表に行を追加し、XCU の文を判定基準にした試験を追加する。

## 5. C のテストツールと musl

ADR-0131 で決めた。

```mermaid
sequenceDiagram
  participant CI as CI（Linux の実行環境）
  participant M as musl のソース（固定）
  participant T as テストツールのソース
  participant I as mkfs --manifest
  CI->>M: バージョンと SHA-256 を確認して展開
  CI->>M: clang と lld で AArch64 向けにビルド（静的だけ）
  CI->>T: 同じ clang・musl で -static -no-pie でビルド
  T-->>CI: 試験の ELF（ET_EXEC、解釈系なし）
  CI->>CI: ELF の検査（PT_INTERP がない、ET_EXEC、AArch64）
  CI->>I: 試験のイメージの一覧に追加する
  I-->>CI: test.img（ハッシュを記録）
```

- ビルドは CI の Linux の実行環境で行い、手元の Mac では同じ手順をコンテナで動かす（コンテナの中で VM を動かすのではなく、ビルドだけ。intent の Non-goals と矛盾しない）。
- ELF の検査で、`PT_INTERP` を持つもの（動的リンク）、`ET_DYN`（static-pie）を弾く。S2 で static-pie と動的リンクを追加するとき、この検査を変える。
- テストツールが使うシステムコールのうち `syscall_table` で未実装のものは、`ENOSYS` の記録（ADR-0005）で分かる。試験の集合を選ぶときに、この記録を `conformance-suite-poc` の入力にする。

## 6. ディスクイメージ

ADR-0132 で決めた。

### 6.1 中身

| パス | 基本 | 試験 | 中身 |
| --- | --- | --- | --- |
| `/sbin/init` | ○ | ○ | init（[terminals-and-shell.md](terminals-and-shell.md)） |
| `/bin/sh` | ○ | ○ | シェル |
| `/bin/box` と各コマンドのハードリンク | ○ | ○ | 4.3 節 |
| `/etc/rc` | ○ | ○ | init が最初に動かすシェルのスクリプト |
| `/etc/hostname` | ○ | ○ | `<os>`（init が `sethostname` に渡す） |
| `/etc/passwd`・`/etc/group` | ○ | ○ | root の 1 行ずつ（複数の利用者は S2） |
| `/dev`・`/proc` | ○ | ○ | マウントの点（空のディレクトリ） |
| `/tmp` | ○ | ○ | mode 1777 |
| `/root`・`/home` | ○ | ○ | 空 |
| `/usr/share/licenses/` | ○ | ○ | 第三者の部品の表示（musl の COPYRIGHT など。形は L3） |
| `/test/bin/` | | ○ | Rust の試験のプログラムと、musl でビルドしたテストツール |
| `/test/run` | | ○ | 試験の実行ツール（[conformance-and-testing.md](conformance-and-testing.md)） |

基本のイメージには musl でビルドしたものを入れない。musl の表示が必要なのは試験のイメージだけになる（L3 の範囲が狭くなる）。ただし、表示の置き場所は両方に作る。

### 6.2 組み立て

- 一覧（`image/base.toml`・`image/test.toml`）に、パス、種類、mode、uid・gid、元のファイル（ビルドの成果物のパス）を書く。試験のイメージの一覧は基本の一覧を取り込む。
- `mkfs --manifest image/test.toml --size 256M -o test.img` が、ファイルシステムの crate を使ってイメージを書く（[filesystem.md](filesystem.md) の 5 節）。
- 再現できるようにする規則：時刻はすべて `SOURCE_DATE_EPOCH`（最後のコミット時刻）、ファイルはパスのバイト順に置き、inode とブロックをその順に割り当てる、ファイルシステムの ID は一覧と中身の SHA-256 から作る、空きのブロックは 0 で埋める。
- イメージのハッシュをビルドの記録とリリースに残す（[delivery.md](delivery.md)）。

### 6.3 例：基本のイメージの大きさ

目標の値（ビルドして確認する）：

| もの | 大きさの目標 |
| --- | --- |
| `/bin/box`（Rust、最適化は大きさ優先、LTO） | 1.5 MiB |
| `/bin/sh` | 0.5 MiB |
| `/sbin/init` | 0.2 MiB |
| `/etc` とライセンスの表示 | 0.1 MiB |
| ファイルシステムの管理の区画（64 MiB のイメージ：ジャーナル 4 MiB、inode の表 1 MiB） | 5 MiB |
| 合計 | 約 7.3 MiB（REQ-USER-006 の 8 MiB 以内） |

64 MiB のイメージ（16384 ブロック）で、inode は 4096 個（16 KiB ごとに 1 つ）、inode の表は 256 ブロック。データの区画は約 58 MiB で、利用者が試しに書く余地を残す。

## 7. uname

| 項目 | 値 | 理由 |
| --- | --- | --- |
| `sysname` | `<os>`（仮。最終の値は法務の確認待ち：L1） | 本家の名前を使わない |
| `nodename` | `/etc/hostname` の中身（init が設定する。設定の前は `<os>`） | |
| `release` | カーネルのバージョン（例：`0.1.0`） | delivery の領域の付け方に従う |
| `version` | ビルドの識別（コミットの短いハッシュと `SOURCE_DATE_EPOCH` の日付） | 再現できるビルドで同じ値になる |
| `machine` | `aarch64` | Linux と同じ値にし、musl とスクリプトが CPU を正しく判定できるようにする |

`sysname`・`release`・`version` は Linux と違うので、差分テストの「説明のある差」の表に 1 行で載せる（[conformance-and-testing.md](conformance-and-testing.md)）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 未実装のシステムコールを呼んだ | `ENOSYS` | コマンドはエラーを 1 行出して 1 で終わる。カーネルは番号を数えて記録する | `syscall_table` に追加する |
| メモリが足りない | `brk`・`mmap` の `ENOMEM` | 割り当ての失敗をパニックにし、`SIGABRT` で終わる | — |
| musl のソースのハッシュが合わない | CI のビルド | ビルドを止める | 固定を見直す（[delivery.md](delivery.md)） |
| 試験の ELF が動的リンク | CI の ELF の検査 | イメージに入れずに止める | ビルドの選択肢を直す |
| イメージのハッシュが前回と違う（同じ入力） | 夜ごとの再現の確認 | 失敗として通知する | 差のあるファイルを比べて、再現できない元を除く |

## 9. 上限

| 項目 | 値 |
| --- | --- |
| 引数と環境の合計 | カーネルの `ARG_MAX` に従う（[processes-and-scheduling.md](processes-and-scheduling.md)） |
| `<os>-rt` の入出力のバッファ | 4096 バイト |
| 基本のイメージの大きさ | 64 MiB（使う量 8 MiB 以内） |
| 試験のイメージの大きさ | 256 MiB |

## 10. セキュリティ

- `<os>-rt` は `unsafe` を持てる crate に入る（システムコール、`_start`、割り当て）。ADR-0001 の「`unsafe` を持てる crate の一覧」に追加し、`// SAFETY:` の規則に従う。コマンドの crate は `#![forbid(unsafe_code)]`。
- イメージの中の mode は一覧で決め、`mkfs` が書く。set-user-ID のファイルは S1 では作らない（一覧に書けば `mkfs` が止める）。
- 試験のイメージは合成のデータだけで作る。手元のファイルを入れない（AGENTS.md）。

## 11. テスト

| ID | 内容 |
| --- | --- |
| PROP-USER-001 | `<os>-abi` の構造体の大きさと各項目の位置が、公開文書から作った期待の表と一致する（ホストの試験）。同じ試験の ELF を Linux で動かし、`stat` などの戻りの項目が意味の通る値になる（差分テスト） |
| PROP-USER-002 | 同じ一覧と同じ成果物から 2 回作ったイメージのハッシュが一致する（CI で毎回） |
| PROP-USER-003 | `/bin/box` の各コマンドの終了状態が、XCU の「EXIT STATUS」の文に従う（成功 0、失敗 1 以上）。コマンドごとの試験の表で確認する |
| PROP-USER-004 | 試験のイメージに入る全部の ELF は、AArch64・`ET_EXEC`・`PT_INTERP` なし（CI の検査） |

- コマンドの試験は、POSIX の XCU の文から作った入力と期待の出力の組で行う（REQ-USER-003）。Linux の GNU の coreutils の出力とは比べない。
- `/bin/box` と Rust の試験のプログラムを、Linux の AArch64 の上でも動かす試験を夜ごとに置く（REQ-USER-001）。

## 12. Story の候補

| Story | 中身 | 要件 |
| --- | --- | --- |
| E7-S2 | `<os>-abi` と `<os>-rt`（`_start`、包み、割り当て、入出力、パニック） | REQ-USER-001・002、PROP-USER-001 |
| E7-S5 | `/bin/box` と 4.3 節のコマンド | REQ-USER-003、PROP-USER-003 |
| E7-S6 | 一覧と `mkfs --manifest`、基本と試験のイメージ、再現の確認 | REQ-USER-005・006・007、PROP-USER-002 |
| E10-S2 | musl のツールチェーン、テストツールのビルド、ELF の検査、musl が読む補助の表の項目の確認 | REQ-USER-004、PROP-USER-004 |

## 13. 未解決の問い

| 問い | 選択肢 | 推奨 | 決める人 |
| --- | --- | --- | --- |
| Rust のユーザーランドを、Rust の標準ライブラリ（`std`）と musl の上で書くか | (a) `no_std` と自前の `<os>-rt`（ADR-0005・0130）、(b) `aarch64-unknown-linux-musl` の `std` | (a)。使うシステムコールが明示され、`std` が呼ぶ多くのシステムコール（スレッド、`statx` など）を S1 で用意しなくてよい | Dev |
| 基本のイメージに musl のものを入れないことで、L3 の範囲を試験のイメージに限るか | (a) 限る、(b) 基本にも C のツールを入れる | (a)。L3 の結論が出るまで、配布するイメージ（基本）の第三者の部品を Rust の crate だけにする | PM・法務（L3） |
| `sysname` の値 | 仮の `<os>` のまま、法務の結論で決める | — | 法務の確認待ち（L1） |
| `dmesg`・`poweroff` の入口 | `syslog(2)`・`reboot(2)` の Linux の番号を使うか、`/dev` の装置にするか | Linux の番号を使う（同じ ELF が Linux でも動く） | observability・boot-and-platform の領域 |

## 14. quality.md・runbooks・data-model への項目

- **quality.md**：2.2.1 に userland-and-libc の行（「コマンドの終了状態、Linux でも動く、イメージの再現」）を追加する。2.2.2 に PROP-USER-001〜004。5 節の E7 に PROP-USER-002・003 を足す。
- **runbooks**：リリースの手順（deploy-and-rollback）に、基本と試験のイメージのハッシュ、musl のバージョン、ライセンスの表示の確認（L3 の結論の後）を追加する。
- **data-model**：イメージの一覧（`image/*.toml`）の項目（パス、種類、mode、uid・gid、元）を書く。
- **README.md の 1.4 節**：`uname` の `sysname`・`release`・`version` が Linux と違う行を追加する候補。
- **architecture/README.md の NFR-013**：再現できるビルドの対象に、ディスクイメージを追加する候補（REQ-USER-005）。
