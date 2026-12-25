# Architecture: UNIX 系 OS

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

ほかの題材の「データモデル」に当たるものは、この題材では、ディスク上のファイルシステムの形と、カーネルの主な表（プロセステーブル、ページの表、ファイルの表）になる。正本は工程 4 で `data-model.md` に書く。

## 1. 全体構成

### 1.1 コンテキスト

開発者は MacBook Pro の上で、ランチャー（`<os>-vm`）を通して VM を動かす。CI では、同じイメージを QEMU で動かす。カーネルは VM の装置だけを見て、ホストの Mac のことは知らない。

```mermaid
flowchart LR
  dev["開発者（人と AI エージェント）"]
  subgraph mac["MacBook Pro（Apple Silicon、macOS）"]
    launcher["ランチャー <os>-vm"]
    vz["Virtualization.framework"]
    vm["VM：本システム（カーネルとユーザーランド）"]
  end
  subgraph ci["CI（Linux の実行環境）"]
    qemu["QEMU の virt"]
    vm2["VM：同じイメージ"]
    linux["Linux（差分テストの比べる相手）"]
  end
  posix["POSIX.1-2024（振る舞いの正本）"]
  dev --> launcher --> vz --> vm
  dev -->|PR| ci
  qemu --> vm2
  vm2 -. 同じ試験を動かして比べる .- linux
  vm -. 振る舞いを合わせる .- posix
```

### 1.2 コンテナ

カーネル内の主な部品と、その間の呼び出し。箱は部品のまとまりで、ハードウェアに触れる部品は `arch` とドライバの層に閉じ込める（ADR-0001）。

```mermaid
flowchart TB
  user["ユーザーのプロセス（init・シェル・コマンド・テストツール）"]
  sys["システムコールの入口（syscall_table）と境界（UserPtr）"]
  proc["プロセスとスケジューラ"]
  sig["シグナル"]
  mm["仮想記憶（領域の表・ページテーブル・フォルト）"]
  pmm["物理メモリ（ページの割り当て・ヒープ）"]
  vfs["VFS（ファイルの表・パスの解決）"]
  fs["ファイルシステム（ディスク上の形式・ジャーナル）"]
  bc["バッファキャッシュ"]
  tty["端末（ラインディシプリン）"]
  drv["virtio のドライバ（コンソール・ブロック・乱数）"]
  arch["arch（例外・割り込み・タイマー・MMU・PSCI）"]
  boot["起動（デバイスツリーの解析）"]
  log["カーネルの記録（リングとクラッシュの記録）"]
  user --> sys
  sys --> proc
  sys --> vfs
  sys --> mm
  sys --> sig
  proc --> mm
  mm --> pmm
  vfs --> fs --> bc --> drv
  vfs --> tty --> drv
  drv --> arch
  proc --> arch
  boot --> arch
  boot --> pmm
  arch --> log
```

| 部品 | 責務 | 領域 |
| --- | --- | --- |
| 起動 | ヘッダー、EL の確認、最初の MMU、デバイスツリーの解析、セカンダリコアの起動 | boot-and-platform |
| arch | 例外のベクタ、GICv3、汎用タイマー、システムレジスタ、PSCI、MMU の操作、ユーザーのメモリの読み書きの回復の表 | boot-and-platform、memory |
| 物理メモリ | ページの割り当て、ページごとの情報（参照数）、カーネルのヒープ | memory |
| 仮想記憶 | 領域の表、ページテーブル、ページフォルトとコピーオンライトの処理、TLB の消去 | memory |
| プロセスとスケジューラ | プロセステーブル、状態遷移、fork・exec・exit・wait、待ち行列、コンテキストの切り替え、スリープと起床 | processes-and-scheduling |
| シグナル | 送る・受ける・既定の動作・ハンドラの呼び出しと戻り、ジョブ制御 | signals |
| システムコールの入口と境界 | 番号の表、引数の取り出し、`UserPtr` での読み書き、`errno` | syscalls-and-abi |
| VFS | ファイルの表、ファイルの記述子、パスの解決、マウント、`devfs`・パイプ | filesystem |
| ファイルシステム | ディスク上の形式、inode、ディレクトリ、空きビットマップ、ジャーナル、再生と整合性検査 | filesystem |
| バッファキャッシュ | ブロックのコピーの保持、書き戻し、フラッシュの順序 | filesystem |
| 端末 | ラインディシプリン（行の編集、エコー、`^C`・`^Z` のシグナル）、前面のプロセスグループ | terminals-and-shell |
| virtio のドライバ | PCI の列挙、virtio の共通の部分（仮想キュー）、装置ごとのドライバ | devices-and-drivers |
| カーネルの記録 | 起動の初めからのリング、ログの水準、パニックの記録、クラッシュの記録 | observability |

### 1.3 主要な流れ

**起動からシェルまで。** カーネルは x0 のデバイスツリーだけを手がかりに、メモリ、割り込み、装置を見つけ、最初のプロセスを作る。セカンダリコアは、プライマリコアが準備を終えてから PSCI で起こす。

```mermaid
sequenceDiagram
  participant L as ランチャー（<os>-vm）
  participant V as Virtualization.framework
  participant K as カーネル（プライマリコア）
  participant S as セカンダリコア
  participant I as init とシェル
  L->>V: カーネル・ディスク・起動引数・CPU の数で VM を作る
  V->>K: イメージを読み込み、x0 にデバイスツリーのアドレスを入れて動かす
  K->>K: EL の確認、最初の MMU、デバイスツリーの解析
  K->>K: 物理メモリ、ログのリングバッファ、PCI の列挙、virtio のコンソール
  K->>K: GICv3 とタイマー、ルートのファイルシステムの再生と検査
  K->>S: PSCI の CPU_ON でセカンダリコアを起こす
  S-->>K: 準備ができた（待ち行列に参加）
  K->>I: init を作り、/sbin/init を exec する
  I->>L: コンソールにプロンプトを出す（起動時間の計測の終わり）
```

**シェルがコマンドを動かす（fork・exec・コピーオンライト）。** fork はページをコピーせず、書き込みフォルトで初めてコピーする。exec はアドレス空間を作り直す。

```mermaid
sequenceDiagram
  participant Sh as シェル（親）
  participant K as カーネル
  participant C as 子
  Sh->>K: fork()
  K->>K: 領域の表をコピーし、書けるページを両方で読み出し専用に、参照数を +1
  K-->>Sh: 子の PID
  K-->>C: 0
  C->>K: スタックに書き込む（書き込みフォルト）
  K->>K: 参照数が 2 なのでページをコピーし、子のページテーブルを書き換える
  C->>K: execve("/bin/ls", argv, envp)
  K->>K: ELF を検査し、新しいアドレス空間を作り、古い空間を捨てる（参照数を -1）
  C->>K: exit(0)
  K-->>Sh: SIGCHLD と wait4 の戻り
```

**ファイルを書いて `fsync` する（ジャーナルのコミット）。** データを先に本来の場所に書き、メタデータはジャーナルで確定してから本来の場所に書く（ADR-0008）。

```mermaid
sequenceDiagram
  participant P as プロセス
  participant F as ファイルシステム
  participant B as バッファキャッシュ
  participant D as virtio-blk
  P->>F: write(fd, buf, n)
  F->>F: begin_op：ブロックを割り当て、inode の大きさを変える
  F->>B: データのブロックと、変えたメタデータのブロックに印を付ける
  F->>F: end_op
  P->>F: fsync(fd)
  F->>D: データのブロックを本来の場所に書く、フラッシュ
  F->>D: メタデータのブロックをジャーナルの区画に書く、フラッシュ
  F->>D: コミットの印（トランザクションの番号とチェックサム）を書く、フラッシュ
  F-->>P: 0（ここで約束が成り立つ）
  F->>D: メタデータを本来の場所に書き、ジャーナルを空にする
```

### 1.4 本家の仕様（確認したこと）

本家は特定の製品ではなく、POSIX に沿う UNIX 系 OS 一般とみなす。規模と構造の目安に xv6 を、実行の場の事実に Virtualization.framework の資料を使う。いずれも 2026-12-19 に確認（出典の一覧は [intent.md](../intent.md)）。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 振る舞いの規格 | POSIX.1-2024（IEEE Std 1003.1-2024 = The Open Group Base Specifications Issue 8）。2024-06-14 に発行 | [IEEE](https://standards.ieee.org/ieee/1003.1/7700/)、[The Open Group](https://pubs.opengroup.org/onlinepubs/9799919799/) |
| 規模の目安 | xv6：教育用の UNIX 系 OS。Unix の第 6 版の構造に倣う。約 1 万行（二次資料） | [MIT PDOS](https://pdos.csail.mit.edu/6.1810/xv6/)、[Wikipedia](https://en.wikipedia.org/wiki/Xv6) |
| 起動の方式 | Virtualization.framework の `VZLinuxBootLoader` は Linux のカーネルを直接読み込む。`VZGenericPlatformConfiguration` と組み合わせる | [Apple](https://developer.apple.com/documentation/virtualization/vzlinuxbootloader) |
| 起動の規約 | Linux の arm64 のイメージのヘッダーと、x0 にデバイスツリーのアドレス | [Booting AArch64 Linux](https://kernel.org/doc/html/v6.16/arch/arm64/booting.html) |
| VM の装置 | GICv3、PSCI（HVC）、仮想タイマー、PCI の上の virtio、UART なし（第三者の報告。未検証） | [nextbsd-kernel PR #72](https://github.com/nextbsd/nextbsd-kernel/pull/72) |
| ページの粒度 | 4 KiB と 16 KiB に対応、64 KiB に非対応（フォーラムの回答。未検証） | [Apple Developer Forums](https://developer.apple.com/forums/thread/780165) |
| CI での仮想化 | GitHub の Apple Silicon の macOS の実行環境では、VM を起動できない | [actions/runner-images #9254](https://github.com/actions/runner-images/issues/9254) |

本家（POSIX と一般の UNIX 系 OS）と意図して違う振る舞い：

| 項目 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| システムコールの ABI | POSIX は決めない。OS ごとに違う | Linux の AArch64 の ABI の一部に合わせる | 既存の試験の ELF を動かし、Linux と比べるため（ADR-0005） |
| ファイルシステムの形 | OS ごとに違う（ext4、UFS、APFS など） | 自前の形式とメタデータのジャーナル | 落ちても壊れない約束を、ホストで大量に試験するため（ADR-0008） |
| スレッド | POSIX のスレッドは多くの OS が持つ | S1 では持たない（S2） | 正しさを確認しやすい形から始めるため（ADR-0007） |
| フラグの引数の知らないビット | Linux は一部のシステムコールで無視するとされる（未検証） | `EINVAL`。Linux が無視すると差分テストで確認したものだけ、表の注に書いて合わせる | 何も知らせずに無視すると、テストツールが別の場所で失敗するため（[ADR-0050](../decisions/0050-syscall-table-row-shape.md)、[syscalls-and-abi.md](syscalls-and-abi.md)） |
| コアのファイル | 多くの OS は、既定の動作がコアのファイルを書くシグナルで、コアのファイルを書き、終了の状態にコアダンプのフラグを立てる | 書かない。印も立てない | 利用者のプロセスは QEMU の gdb の接続で調べる。カーネルのクラッシュの記録とは別のもの（[ADR-0061](../decisions/0061-signal-delivery-point-and-order.md)、[signals.md](signals.md)） |
| 端末 | 多くの OS は複数の端末と疑似端末を持つ | S1 は virtio のコンソールの 1 つ（`/dev/console`）だけ。疑似端末は S2 | S1 の論点の外（[ADR-0090](../decisions/0090-single-console-tty-and-no-pty-in-s1.md)、[terminals-and-shell.md](terminals-and-shell.md)） |
| atime | POSIX は読むたびに更新の印を付ける | atime が mtime・ctime より古いか、24 時間より古いときだけ更新する（Linux の relatime と同じ規則） | 読むたびにメタデータのトランザクションを作らない（[ADR-0074](../decisions/0074-vfs-objects-mounts-and-pipes.md)、[filesystem.md](filesystem.md)） |
| `mount` | 多くの OS は `mount(2)` を持つ | S1 は起動のときに決めた 3 つ（`/`・`/dev`・`/proc`）だけ。`mount(2)` は `EPERM` | S1 の論点の外。S2 で virtio-fs と合わせて決める（[ADR-0074](../decisions/0074-vfs-objects-mounts-and-pipes.md)、[filesystem.md](filesystem.md)） |
| ファイルの大きさの上限 | ext4 などは TiB の単位 | 約 4 GiB（二重の間接まで）。超える書き込みは `EFBIG` | エクステントは S3（[ADR-0070](../decisions/0070-on-disk-layout-and-format-version.md)、[filesystem.md](filesystem.md)） |
| `uname` の値 | Linux は `sysname` に自分の名前を返す | `sysname` は `<os>`（最終の値は法務の確認待ち：L1）、`release` はカーネルのバージョン、`version` はビルドの識別。`machine` は Linux と同じ `aarch64` | 本家の名前を使わない（[userland-and-libc.md](userland-and-libc.md) の 7 節） |

## 2. 規模の段階

OS の「規模」は、利用者数ではなく、扱うハードウェアと機能の広さで分ける。

| 段階 | CPU とメモリ | 機能 | 構成 |
| --- | --- | --- | --- |
| S1（MVP） | 1〜4 コア、128 MiB〜2 GiB | プロセス、仮想記憶、ファイルシステムとジャーナル、シグナル、端末、シェル、POSIX の対象の部分 | 全体で 1 つの待ち行列、1 つのディスク、virtio のコンソール・ブロック・乱数 |
| S2 | 1〜8 コア、〜8 GiB | ネットワーク、複数の利用者、スレッドと futex、動的リンク、ファイルのマッピング、ファイルの共有 | virtio-net とファイルの共有を追加する |
| S3 | 1〜16 コア、〜32 GiB | コアごとの待ち行列と負荷の分散、スワップ、エクステント、EFI での起動 | 計測で選んだ所の性能の作り直し |

上限値（CPU の数、メモリ）は、Virtualization.framework の上限と MacBook Pro の構成で変わる。capacity の領域で、計測と合わせて決める。

### 2.1 費用モデル

この題材の費用は、利用量ではなく、開発と試験の量で決まる。1 回の PR あたりの費用を部品ごとの和で書く。単価は capacity の領域で公開の価格から入れる。

| 部品 | 量（1 回の PR） | 費用の決まり方 |
| --- | --- | --- |
| CI のホストの試験 | Linux の実行環境の数分 | 実行環境の分の単価 × 分 |
| CI の QEMU の試験 | エミュレーションで 10 分以内（NFR-010） | 同上。エミュレーションの速さで決まる |
| 夜ごとの試験 | 適合・差分・電源断の注入・ファジング、合わせて数時間 | 同上 × 日数。PR の数によらない |
| リリース前の試験 | 手元の MacBook Pro で 24 時間の負荷試験 | 手元のマシンの時間（現金の費用はない） |
| エージェントの作業 | 変更ごとのモデルの呼び出し | トークンの単価 × 量。確認ループが速いほど少ない |

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 起動時間 | ランチャーの開始からシェルのプロンプトまで p95 2 秒（Virtualization.framework、4 コア、512 MiB） | ランチャーの記録で 100 回測る |
| NFR-002 | POSIX の適合 | 対象の表の試験の合格率 100% | 対象の表は [quality.md](../quality.md) |
| NFR-003 | 落ちても壊れない | 電源断の注入 10 万回で、再生後の不整合 0、`fsync` の後のデータの消失 0 | ADR-0008、ADR-0010 |
| NFR-004 | 安定 | 24 時間の負荷試験でパニック 0、空きページの減り続け 0、ゾンビの残り 0 | リリース前 |
| NFR-005 | 隔離 | 境界のファジング 24 時間で、カーネルのメモリの読み書き 0、パニック 0 | ADR-0011 |
| NFR-006 | システムコールの速さ | 何もしないシステムコール p50 1 µs 未満。fork と exec と exit と wait の 1 回り p50 1 ms 未満（Virtualization.framework、4 コア） | capacity の領域で計測の方法を決める |
| NFR-007 | ファイルの書き込みの速さ | 順に書いて `fsync`：100 MB/s 以上（Virtualization.framework、Mac の内蔵の SSD のディスクイメージ） | ジャーナルの 2 回書きを含む |
| NFR-008 | 小さなメモリ | 128 MiB の VM で起動し、シェルと対象の試験が動く | |
| NFR-009 | マルチコア | CPU を使うだけのプロセスを 4 つ動かしたとき、1 コアの 3 倍以上の仕事量 | 全体の待ち行列のロックの取り合いの確認 |
| NFR-010 | 確認ループの速さ | PR ごとの CI の試験 10 分以内、試験の不安定の率 0.5% 未満 | ADR-0010 |
| NFR-011 | 失敗の手がかり | パニック・試験の失敗のときに、ログのリングバッファとクラッシュの記録（レジスタ、呼び出しの経路、最後のログ）がコンソールとファイルに残る割合 100% | observability の領域 |
| NFR-012 | 2 つの場で動く | 同じイメージが Virtualization.framework と QEMU の両方で起動し、対象の試験に合格する | ADR-0004 |
| NFR-013 | 再現できるビルド | 同じソースと同じツールチェーンから、同じカーネルのイメージとディスクイメージ（ハッシュが一致） | delivery の領域（PROP-DEL-001）。ディスクイメージは userland-and-libc の REQ-USER-005 |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| カーネルの言語 | Rust の安定版、`no_std`、`aarch64-unknown-none-softfloat`（ADR-0001、ADR-0150） | GC がなく、ハードウェアを直接操作でき、メモリとロックの誤りの多くをコンパイルで止める | コンパイラと clippy が誤りを具体的に指摘し、エージェントが自分で直せる。学習データも多い |
| CPU | AArch64、EL1 のカーネルと EL0 のユーザー | Apple Silicon の VM で動く | Arm のアーキテクチャの手引きという公開の正本がある |
| 起動 | Linux の arm64 のイメージのヘッダー、`VZLinuxBootLoader`、QEMU の `-kernel`（ADR-0002） | 起動のツールを作らずに、2 つの場で同じ規約で起動する | 起動の手順が文書で決まっていて、試せる |
| 装置 | PCI の上の virtio だけ、デバイスツリーで見つける（ADR-0003） | 2 つの場の共通の部分 | 仕様（virtio 1.x）が公開文書で、ドライバの正しさを仕様と照合でせる |
| ホストのランチャー | Swift と Virtualization.framework（ADR-0012） | Virtualization.framework を素直に呼べる | 対話しない実行、時間の上限、終了コードで、テストツールから呼べる |
| CI の実行の場 | QEMU の `virt`（ADR-0004） | Linux の実行環境で動く | PR ごとに、人の手なしで起動と試験を回せる |
| ユーザーランド | Rust の init・シェル・基本のコマンド、C のテストツールは musl と静的リンク（ADR-0005） | 試験の集合をそのまま動かす | 同じ ELF を Linux でも動かして比べられる |
| ホストの試験 | Rust の単体の試験、プロパティベーステスト（proptest）、ファジング（cargo-fuzz） | ハードウェアに依存しない crate を速く試験する | VM を起動せずに数秒で結果が出る |
| ディスクのツール | 自前の `mkfs`・`fsck`（ファイルシステムの crate を共有）（ADR-0008） | カーネルと同じ形の定義を使う | 形の定義が 1 か所なので、食い違いが起きない |
| デバッグ | QEMU の gdb の接続、カーネルのログのリングバッファ、クラッシュの記録 | 何も表示されずに止まったときの手がかり | 記録が機械で読める形なので、エージェントが失敗を読める |

## 5. 主な決定

どれも proposed で、承認を待つ。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-rust-aarch64-and-crate-boundaries.md) | Rust の安定版で書き、AArch64 を対象にする。ハードウェアに依存しない論理を crate に分けてホストで試験し、`unsafe` を決めた層に閉じ込める |
| [0002](../decisions/0002-boot-via-linux-arm64-image-protocol.md) | カーネルを Linux の arm64 のイメージの形にし、`VZLinuxBootLoader` と QEMU の `-kernel` で起動する。装置はデバイスツリーだけを信じる |
| [0003](../decisions/0003-device-model-virtio-over-pci.md) | 装置は PCI の上の virtio に限る。コンソールも virtio にし、UART を使わない |
| [0004](../decisions/0004-two-execution-targets-vz-and-qemu.md) | 手元は Virtualization.framework、CI は QEMU の `virt`。同じイメージで、装置の形をそろえ、リリース前に Virtualization.framework で試験する |
| [0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md) | システムコールの ABI は Linux の AArch64 の一部に合わせ、musl で静的にリンクした試験の ELF を動かす |
| [0006](../decisions/0006-virtual-memory-layout-and-cow.md) | 4 KiB の粒度、上位をカーネル・下位をユーザー。デマンドページングとコピーオンライトの fork。新しいページは 0 で埋める |
| [0007](../decisions/0007-process-model-and-scheduler.md) | S1 はプロセスごとに 1 本の実行の流れ、全体で 1 つの待ち行列の時間の割り当て。スレッドは S2、コアごとの待ち行列は S3 |
| [0008](../decisions/0008-own-filesystem-with-metadata-journal.md) | 自前のディスク上の形式に、メタデータのジャーナルと順序付きのデータの書き込みを付ける。`mkfs`・`fsck`・試験が同じ crate を使う |
| [0009](../decisions/0009-locking-rules-and-lock-order.md) | ロックはスピンロックとスリープロックの 2 種類。順序を 1 つの表で決め、デバッグビルドで検査する |
| [0010](../decisions/0010-verification-strategy.md) | ホストの試験、VM のシステムコールの試験、POSIX の適合と Linux との差分、電源断の注入・ファジング・長時間の負荷の 4 層で確認する |
| [0011](../decisions/0011-user-memory-access-boundary.md) | ユーザーのメモリは `UserPtr` と `copy_from_user` などを通してだけ読み書きし、フォルトから `EFAULT` に回復する |
| [0012](../decisions/0012-host-launcher-on-virtualization-framework.md) | Mac の上のランチャーを Swift で作り、対話しない実行・時間の上限・終了コード・記録で、エージェントが試験に使えるようにする |

ほかの題材の設計を引き継ぐもの：

- 本物のコードを決定的に動かす大量の試験の考え方は、Linear の決定的なシミュレーター（[資料](https://shoito.github.io/rebuilds/systems/linear/docs/primer/index.html#learn)）を引き継ぎ、電源断の注入の試験に使う。
- 実装と独立した正解のデータで確認する考え方は、Workday のゴールデンデータ（[資料](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html#learn)）を引き継ぎ、Linux との差分テストに使う。
- 規格（RFC）から異常系の試験を作る考え方は、Auth0（[資料](https://shoito.github.io/rebuilds/systems/auth0/docs/primer/index.html#learn)）を引き継ぎ、POSIX のエラー側（`EFAULT`、`EBADF` など）の試験に使う。
- エージェントに任せないことの型と、確認ループは、[AI エージェントから読む](../../../../docs/agents.md) の 1 節と 3 節に合わせる。

## 6. リスクと未解決事項

- **Virtualization.framework の装置の形が未検証。** 第三者の報告に頼っている。違えば ADR-0002・0003 を直す。E1 の最初の `vz-devicetree-poc` で確認する。
- **何も表示されずに止まる。** コンソールが使えるようになる前に止まると、手がかりがない。QEMU の gdb の接続と、メモリ内のログのリングバッファで調べる（runbooks の kernel-panic-triage）。
- **2 つの場の差。** Virtualization.framework でしか起きない不具合を、リリース前まで見つけられない（ADR-0004）。
- **Linux に引っ張られる。** ABI を合わせることで、POSIX が決めない Linux の振る舞いを知らずに模擬する。差分テストの「説明のある差」の表で、POSIX を正として管理する（ADR-0005）。
- **GPL のコードの扱い。** 読んでよい範囲は L2 の結論まで決まらない。それまでは文書と仕様だけから書く。
- **エミュレーションの遅さ。** CI の QEMU がエミュレーションになると、試験が 10 分に収まらないおそれがある。`ci-qemu-parity-poc` で計測する。

決めた経緯（日付ごとの「決定」の記録）はここにためず、[design-log.md](design-log.md) に書く。

## 7. 領域の文書

工程 2 で作る。ADR の番号は、領域ごとの範囲内で採番する。0013〜0019 は土台の決定の追加に取っておく。

| ファイル | 範囲 | ADR | 関わる Epic |
| --- | --- | --- | --- |
| `boot-and-platform.md` | イメージのヘッダー、EL、最初の MMU、デバイスツリー、GICv3、汎用タイマー、PSCI、セカンダリコア、電源の切断 | 0002、0003、0012、0020〜0029 | E1 |
| `memory.md` | 物理のページの割り当て、ページごとの情報、カーネルのヒープ、ページテーブル、領域の表、ページフォルト、コピーオンライト、TLB の消去 | 0006、0030〜0039 | E2 |
| `processes-and-scheduling.md` | プロセステーブルと状態の決定表、fork・exec・exit・wait、ELF の読み込み、待ち行列、コンテキストの切り替え、スリープと起床、パイプのバッファ（容量とスリープと起床。ADR-0044） | 0007、0040〜0049 | E3 |
| `syscalls-and-abi.md` | 呼び出しの形、`syscall_table`、構造体の境界の変換、`errno`、ユーザーのメモリの読み書き | 0005、0011、0050〜0059 | E4 |
| `signals.md` | シグナルの状態、送る・届ける・ハンドラの呼び出しと `rt_sigreturn`、既定の動作、プロセスグループとセッション、ジョブ制御 | 0060〜0069 | E8 |
| `filesystem.md` | VFS、ファイルの記述子とファイルの表、パスの解決、ディスク上の形式、inode、ディレクトリ、ジャーナル、再生と整合性検査、バッファキャッシュ、`devfs`、パイプのファイルとしての面（記述子と VFS の物。ADR-0074） | 0008、0070〜0079 | E5 |
| `devices-and-drivers.md` | PCI の列挙、virtio の共通の部分と仮想キュー、コンソール・ブロック・乱数のドライバ、割り込みの割り当て | 0003、0080〜0089 | E6 |
| `terminals-and-shell.md` | 端末のラインディシプリン、`termios`、前面のプロセスグループ、init、シェル（パイプ、リダイレクト、ジョブ） | 0090〜0099 | E7 |
| `concurrency-and-smp.md` | セカンダリコアの準備、コアごとの情報、スピンロックとスリープロック、`lock_order` の表と検査、割り込みとの関係、他のコアの TLB の消去 | 0009、0100〜0109 | E9 |
| `networking.md` | S2：virtio-net、IPv4、ARP、UDP、TCP、ソケットの API | 0110〜0119 | E13 |
| `security.md` | 脅威モデル、カーネルとユーザーの境界、W^X と PAN、入力の検査（デバイスツリー・ELF・ディスク・起動引数）、uid と gid とファイルの権限、乱数 | 0011、0120〜0129 | E12 |
| `userland-and-libc.md` | ユーザーランドの Rust のシステムコールの層、基本のコマンド、musl でのテストツール、ディスクイメージの中身、`uname` | 0130〜0139 | E7 |
| `observability.md` | ログのリングバッファ、ログの水準、パニックとクラッシュの記録、呼び出しの経路の復元、数の計測（ページ、プロセス、割り込み） | 0140〜0149 | E11 |
| `delivery.md` | ツールチェーンの固定、ビルド、イメージの作成、署名とエンタイトルメント、2 つの場の差の表、CI、リリースとバージョン | 0004、0150〜0159 | E1、E14 |
| `conformance-and-testing.md` | 適合性テストスイートと対象の表、Linux との差分テストと「説明のある差」の表、電源断の注入、ファジング、長時間負荷試験、試験結果の受け渡し | 0010、0160〜0169 | E10 |
| `capacity.md` | 起動時間・システムコール・ファイルの書き込みの計測の方法、メモリの使い方、CPU とメモリの上限、CI の費用 | 0170〜0179 | E14 |

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある。

| Epic | 目的 |
| --- | --- |
| E1 起動と実行の場 | 2 つの場で同じイメージが起動し、コンソールに出力し、ランチャーと CI で試験を回せる |
| E2 メモリ | 物理メモリ、ページテーブル、カーネルとユーザー空間の分離、デマンドページング、コピーオンライト |
| E3 プロセスとスケジューラ | fork・exec・exit・wait、時間の割り当て、スリープと起床、パイプ |
| E4 システムコールと境界 | `syscall_table`、`UserPtr`、S1 の対象のシステムコール |
| E5 ファイルシステム | VFS、ディスク上の形式、ジャーナル、再生と検査、`mkfs`・`fsck` |
| E6 装置とドライバ | PCI の列挙、virtio のコンソール・ブロック・乱数 |
| E7 端末とユーザーランド | ラインディシプリン、init、シェル、基本のコマンド、イメージの中身 |
| E8 シグナルとジョブ制御 | シグナルのすべての経路、プロセスグループ、端末からの割り込み |
| E9 マルチコアとロック | 4 コア、ロックの順序の検査、他のコアの TLB の消去 |
| E10 適合と検証の仕組み | 適合性テスト、差分テスト、電源断の注入、ファジング、長時間負荷試験 |
| E11 観測 | ログのリングバッファ、パニックとクラッシュの記録 |
| E12 セキュリティ | 境界のファジング、入力の検査、W^X と PAN、ファイルの権限 |
| E13 ネットワーク（S2） | virtio-net、IPv4、UDP、TCP、ソケット |
| E14 S1 の判定 | 成功基準（[intent.md](../intent.md)）の計測と判定 |
