# Intent: UNIX 系 OS を AI エージェント主体で作り直す

- Author: shoito
- Status: draft（2026-12-19 に土台の設計を始めた。PM の受理を待つ）
- Date: 2026-12-19

## Problem

OS の設計は、Web のサービスの設計と、守るものの形が違う。rebuilds の 22 の題材は、どれも「DB を正本にし、API とワーカーで動かす」型の中で設計した。その型の外にある、次の論点を扱った題材がない。

- **ハードウェアとの境界。** 起動したとき、カーネルはメモリの地図も装置の場所も知らない。外から渡される記述（デバイスツリー）を読み、割り込みとタイマーを自分で設定する。間違えれば、何も表示されないまま止まる。
- **アドレス空間を分けて守る。** 1 つの CPU の上で、互いに信用しないプログラムを同時に動かす。あるプログラムが別のプログラムやカーネルのメモリを読めたら、すべてが崩れる。境界は、ページテーブルと、システムコールの引数の検査だけが守る。
- **落ちても壊れない。** 電源はいつ切れてもよい。書き込みの途中で切れても、次の起動でファイルシステムが整合していなければならない。DB のトランザクションの仕組みを、DB の下の層で自分で作ることになる。
- **マルチコアの競合。** 割り込みはいつでも来る。別のコアは同じデータを同時に触る。ロックの取り方を 1 つ間違えると、まれにしか起きないデッドロックやデータの破損になる。
- **正しさの基準が外にある。** 「POSIX に沿う」とは、数千のインターフェースの振る舞いを規格の文に合わせることである。何をもって合っているとするかを、試験で示す必要がある。

AI エージェントがカーネルを書くとき、誤りは Web のサービスより見つけにくい。止まった場所が分からない、まれにしか再現しない、ログを出す仕組み自体がまだない、ということが起きる。エージェントが自分で確認して直せる仕組み（再現できる実行の場、速い試験、正しさの基準）を、設計の最初から持つ必要がある。

本家は特定の製品ではなく、POSIX に沿う UNIX 系 OS 一般とみなす。規格は POSIX.1-2024（IEEE Std 1003.1-2024。The Open Group Base Specifications Issue 8 と同じ文書）である。規模の目安は、MIT の教育用の OS である xv6（約 1 万行。Unix の第 6 版の構造に倣う）にする（出典は末尾）。

## Proposed outcome

MacBook Pro（Apple Silicon）の上の VM で起動し、シェルが動き、POSIX の選んだ範囲の試験に合格する、小さな UNIX 系 OS を作る。次の 6 つの価値を満たす。

1. **起動する**：Virtualization.framework の VM で、起動からシェルのプロンプトまで p95 2 秒（NFR-001）。CI の QEMU でも、同じカーネルのイメージが起動する（NFR-012）。
2. **プロセスが互いに守られる**：ユーザーのプロセスから、別のプロセスとカーネルのメモリを読み書きできる経路が 0（NFR-005）。
3. **落ちても壊れない**：書き込みの任意の時点で電源を切っても、次の起動後のファイルシステムの不整合が 0。`fsync` が返ったデータが失われる件数 0（NFR-003）。
4. **POSIX に沿う**：対象に選んだインターフェース（[quality.md](quality.md) の適合の対象の表）の適合性テストの合格率 100%（NFR-002）。
5. **長く動いても止まらない**：負荷をかけ続ける 24 時間の試験で、パニック 0、空きメモリの減り続け 0（NFR-004）。
6. **エージェントが自分で確認できる**：変更ごとの試験が 10 分以内に終わり、失敗したときに、どの試験がどこで落ちたかがログとクラッシュの記録から分かる（NFR-010、NFR-011）。

### MVP（S1）に含める

- **起動**：Virtualization.framework の Linux 用のランチャー（`VZLinuxBootLoader`）でカーネルを読み込ませ、デバイスツリーから、メモリ、CPU、割り込みコントローラ（GICv3）、タイマー、PCI のホストブリッジ、装置を見つける。例外のベクタ、PSCI でのセカンダリコアの起動。
- **ホストのランチャー**：VM の設定（CPU の数、メモリ、ディスクイメージ、コンソール）を受け、VM を起動し、コンソールの出力を端末とファイルに流す、Mac の上のコマンド（`<os>-vm`）。対話しない実行、時間の上限、終了コードを持ち、エージェントが試験に使える。
- **メモリ**：物理のページの割り当て、カーネルのヒープ、4 KiB の粒度のページテーブル、カーネルとユーザー空間の分離、要求時のページの割り当て、コピーオンライトの fork。
- **プロセス**：fork、execve（静的にリンクした ELF）、exit、wait、getpid などのプロセスの基本、時間の割り当てによるスケジューリング（4 コアまで）、スリープと起床、パイプ。
- **システムコール**：Linux の AArch64 の ABI に合わせた番号と構造体の構造で、S1 の対象（ファイル、ディレクトリ、プロセス、時刻、メモリの割り当て、シグナルの基本）を実装する。
- **ファイルシステム**：VFS、ディスク上の自前の形式、バッファキャッシュ、メタデータのジャーナル、起動のときの再生と整合性検査、ホストでイメージを作るツール（`mkfs`）と検査ツール（`fsck`）。`devfs`（コンソール、`/dev/null` など）。
- **装置**：PCI の列挙、virtio のコンソール・ブロック・乱数のドライバ、端末のラインディシプリン（行の編集、`^C` によるシグナル）。
- **シグナル**：送る、受ける、既定の動作、ハンドラの登録と戻り、子の終了通知、端末からの割り込み。
- **ユーザーランド**：init、シェル（パイプ、リダイレクト、ジョブの基本）、基本のコマンド（ls、cat、echo、mkdir、rm、cp、mv、ps、kill など）を Rust で書く。テストツールは、C で書かれたものを musl と静的にリンクして動かす。
- **検証の仕組み**：QEMU での CI、POSIX の適合性テストの対象の部分、Linux との差分テスト、ファイルシステムの電源断の注入の試験、ホストで動くプロパティベーステスト、パニックのときのクラッシュの記録。

### MVP の後の Epic で扱う

- **S2**：ネットワーク（virtio-net、IPv4、TCP と UDP、ソケット）、複数の利用者と権限（ログイン、uid と gid による分離の強化）、スレッド（`clone` の一部、futex）、動的リンクの ELF、`mmap` によるファイルのマッピング、仮想ファイルシステムの共有（virtio-fs）
- **S3**：コアごとのスケジューラと負荷の分散、ページキャッシュの書き戻しの調整、スワップ、ファイルシステムの容量の拡大（エクステント）、EFI での起動（`VZEFIBootLoader`）、より広い POSIX の範囲

### 守るべき振る舞い

- ユーザーのプロセスが渡したポインタで、カーネルが別のプロセスやカーネルのメモリを読み書きしない（ADR-0011）。
- 新しく渡すページは、必ず 0 で埋めてから渡す（ADR-0006）。
- メタデータの変更は、ジャーナルのトランザクションの中でだけ書く。確定する前に本来の場所に書かない（ADR-0008）。
- `fsync` が返ったデータは、その後の電源断で失われない（ADR-0008）。
- 起動のときに整合性検査で食い違いを見つけたら、読み出し専用でマウントして通知する。何も知らせずに直さない（filesystem の領域）。
- 壊れたデバイスツリー、ディスク、ELF、起動引数を渡されても、パニックせずにエラーにする（security の領域）。
- ロックは、決めた順序でだけ取る。割り込み処理の中で眠らない（ADR-0009）。

### 成功基準

S1 の判定（E14）で、次をすべて満たす。

| 基準 | 値 | 測り方 |
| --- | --- | --- |
| 起動時間 | p95 2 秒以内（Virtualization.framework、4 コア、512 MiB） | ランチャーの時刻とコンソールのプロンプトの時刻の差、100 回 |
| POSIX の適合 | 対象の表の試験の合格率 100% | 適合性テストの集合の対象の部分（[quality.md](quality.md)） |
| Linux との差分 | 対象のシステムコールの差分テストで、説明のない差 0 | 同じ試験の ELF を、Linux と本システムで動かして比べる |
| 落ちても壊れない | 電源断の注入 10 万回で、再生後の不整合 0、`fsync` の後のデータの消失 0 | 書き込みの記録の接頭辞を再生する試験 |
| 隔離 | 境界のファジング 24 時間で、カーネルのメモリの読み書き・パニック 0 | システムコールのファジング |
| 安定 | 24 時間の負荷試験で、パニック 0、空きページの減り続け 0 | 負荷の生成と、空きページ数の記録 |
| エージェントの確認ループ | 変更ごとの試験 10 分以内、試験の不安定の率 0.5% 未満 | CI の記録 |

## Affected users and systems

| 利用者・システム | 関わり方 |
| --- | --- |
| OS の設計を学ぶ人（このリポジトリの読み手） | 設計文書と前提知識の資料を読む。VM で動かして試す |
| 開発者（人と AI エージェント） | カーネルとユーザーランドを書き、MacBook Pro の VM と CI で試す |
| MacBook Pro（Apple Silicon、macOS） | VM を動かすホスト。Virtualization.framework を提供する |
| QEMU の `virt` マシン | CI での実行の場。Virtualization.framework と同じ形の装置を模擬する |
| CI（GitHub Actions の Linux の実行環境） | ビルド、QEMU での試験、適合と差分テスト |
| POSIX の規格（The Open Group、IEEE） | 振る舞いの正本 |
| Linux（試験の比べる相手） | 差分テストで、同じ試験を動かした結果を比べる |

## Constraints

- **実行の場**：開発の主な場は MacBook Pro の Virtualization.framework（macOS 14 以降を想定。バージョンは選定で決める）。GitHub の Apple Silicon の macOS の実行環境は、それ自体が VM で、入れ子の仮想化ができないため、CI では Virtualization.framework を使えない（出典は末尾）。CI は QEMU の `virt` で動かし、2 つの場の差を ADR-0004 で管理する。
- **CPU**：AArch64。ページの粒度は 4 KiB にする。Apple Silicon は 4 KiB と 16 KiB の粒度に対応し、64 KiB には対応しない（Apple の開発者フォーラムの回答。未検証）。
- **言語**：Rust の安定版。カーネルは `no_std`。夜間版（nightly）の機能に頼らない（ADR-0001）。
- **本家の実装**：既存の OS のコードを、カーネルにも依存にも使わない（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。GPL のコードを読む範囲は L2 の結論まで決めない。
- **装置の記述**：Virtualization.framework の VM の装置の形（GICv3、汎用タイマー、PSCI、PCI の ECAM の上の virtio、UART がない）は、公式資料で確認できていない（第三者の報告だけ。未検証）。E1 の最初の試作で、VM が渡すデバイスツリーを書き出して確認する（`vz-devicetree-poc`）。
- **予算**：手元の Mac と、GitHub Actions の Linux の実行環境の範囲。費用は [architecture/README.md](architecture/README.md) の 2.1 節。

## Non-goals

- **実機での起動。** Apple Silicon の Mac の上で、VM でなく直接起動することはしない。割り込みコントローラなどの仕様が公開されておらず、解析に頼ることになる。起動のセキュリティの設定を緩める必要もある。
- **クラウドのコンテナでの実行。** Cloud Run・ECS などのコンテナは、基盤の Linux のカーネルを共有するため、自前のカーネルを起動できない。コンテナの中で VM やエミュレータを動かす形は、この題材の論点（カーネルの設計）から外れるので扱わない（2026-12-19 に検討して外した）。
- **既存の OS とのバイナリの完全な互換。** Linux の ABI に合わせるのは、S1 の対象のシステムコールで、静的にリンクした ELF を動かすためである。Linux のすべてのシステムコール、`/proc` と `/sys` のすべて、動的リンクの仕組みの互換は目指さない。
- **POSIX の認証。** The Open Group の認証（UNIX の商標の使用の認定）は取らない。名乗りは L1 に従う。
- **グラフィックス、音、USB、ホットプラグ。** 画面はコンソールの文字だけにする。
- **x86-64 と RISC-V への移植。** S1〜S3 は AArch64 だけにする。アーキテクチャに依存する部分は 1 つのモジュールに閉じ込め、移植の余地は残す。
- **本番の利用者に配る製品。** 設計と学習のための OS であり、利用者の大切なデータを預ける用途を想定しない。

## Open questions

### 法務の確認待ち

設計はどの結論にも対応できる形にするが、結論は出さない。**下の表の「承認を止める spec」は、確認が済むまで PM・QA が承認しない。** どれも「法務の確認待ち」である。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | 商標：「UNIX」（The Open Group の登録商標）、「POSIX」（IEEE の商標）を、設計文書・資料・OS の表示（`uname` など）でどこまで使えるか。「UNIX 系」「POSIX に沿う」という説明の書き方の可否 | AGENTS.md の名前の規則、userland-and-libc の領域（`uname`） | `uname`、ログインの表示、配布のイメージの名前の spec |
| L2 | 著作権とライセンス：GPL の OS（Linux など）のコードを、設計の参考に読んでよい範囲（読んだ人が書くことの扱い、清浄な部屋の手順が必要か）。Linux のシステムコールの番号・構造体の構造（ABI）を、Linux の UAPI のヘッダーファイルからコピーすることと、文書から書き起こすことの違い。テストツール（GPL の適合性テストの集合）を試験場で動かし、結果を公開することの扱い。システムコールの番号と `errno` の値を、どこから書き起こすか（Linux の UAPI、musl の表、Linux の上で測る。推奨は musl を元にして測って確認する形。musl の値も元は Linux）。構造体の構造を Linux の上で測る手順（ADR-0052）。GPL か二重のライセンスの Devicetree のバインディングの文書を仕様書と同じに読んでよいか。Linux のカーネルを差分テストの比べる相手として動かすこと | ADR-0005、conformance-and-testing の領域、AGENTS.md の本家の実装の規則 | システムコールの番号の表、差分テスト、適合性テストの spec |
| L3 | 配布するイメージの第三者のライセンス：ディスクイメージに入れる musl（MIT）と、テストツールのバイナリの、表示と同梱の義務。`NOTICE` の形。テストツールのバイナリを配るか（推奨：結論まで配らない） | userland-and-libc、delivery の領域 | イメージの配布の spec |

### PM の判断待ち

いま待ちのものはない。

### PM の確認済みの決定

2026-12-23 に決めた。番号は判断待ちのときのまま使う。

| # | 問い | 決定 | 置き場所 |
| --- | --- | --- | --- |
| P1 | S1 の権限の範囲：すべて uid 0、資格情報と検査をすべて作り試験は一般の利用者に降りる、ログインまで作る | 資格情報と検査をすべて作り、試験は一般の利用者に降りる | [ADR-0122](decisions/0122-s1-credentials-and-file-permissions.md) |
| P2 | 疑似端末を S1 に入れるか | S2。適合性テストの端末のまとまりが届かなければ見直す | [ADR-0090](decisions/0090-single-console-tty-and-no-pty-in-s1.md) |
| P3 | シェルの制御の構文（`if`・`for`・`while`・`case`、`$(...)`）を S1 に入れるか | S1 の後半 | [ADR-0093](decisions/0093-shell-grammar-subset-and-job-control.md) |
| P4 | シンボリックリンクと FIFO を S1 に入れるか | シンボリックリンクは入れる。FIFO は S2 | [filesystem.md](architecture/filesystem.md) |
| P5 | 投機の実行の副チャネルと、配置を乱数でずらすこと（KASLR・ASLR）を S1 の外にするか | 外す | [ADR-0120](decisions/0120-s1-hardening-baseline.md) |
| P6 | ネットワーク（S2）を自前で作るか、既存の crate を使うか | 自前。予定が詰まれば既存の crate | [networking.md](architecture/networking.md) |
| P7 | ランチャーのバイナリと、配るイメージの署名 | ランチャーは配らずソースからビルドしてもらう。イメージの署名は S1 では付けない | [delivery.md](architecture/delivery.md) |
| P8 | CI を公開リポジトリで回すか | 公開（費用 0）。私的なら月約 67 ドルの見込み。手元の Mac を、公開リポジトリの試験の実行環境として登録しない | [capacity.md](architecture/capacity.md) |
| P9 | `#!` のスクリプトをカーネルで扱うか、リアルタイムシグナルの待ち行列を S1 に入れるか | どちらも S1 では扱わない | [processes-and-scheduling.md](architecture/processes-and-scheduling.md)、[signals.md](architecture/signals.md) |

### 選定・計測で決めるもの（法務以外）

- Virtualization.framework の VM の装置の形（デバイスツリーの中身、割り込み番号、PCI のウィンドウの場所、コンソールの装置の種類、電源を切る方法）：E1 の前の `vz-devicetree-poc`（[ADR-0003](decisions/0003-device-model-virtio-over-pci.md)）。
- `VZLinuxBootLoader` が受けるカーネルのイメージの形と、渡すレジスタの値（デバイスツリーのアドレス）が、Linux の arm64 の起動の規約どおりか：同じく `vz-devicetree-poc`（[ADR-0002](decisions/0002-boot-via-linux-arm64-image-protocol.md)）。
- QEMU の `virt` で、Virtualization.framework と同じ形（GICv3、PCI の上の virtio、UART を使わない）をどこまで再現できるか。CI の実行環境で KVM を使えるか、エミュレーション（TCG）になるか：E1 の `ci-qemu-parity-poc`（[ADR-0004](decisions/0004-two-execution-targets-vz-and-qemu.md)）。
- 適合性テストの集合（どの試験の集合の、どの部分を対象にするか）と、Linux との差分テストの比べ方：E10 の前の `conformance-suite-poc`（[ADR-0010](decisions/0010-verification-strategy.md)）。
- ファイルシステムのブロックの大きさ、ジャーナルの大きさ、inode の数の既定：E5 の `fs-journal-poc`（[ADR-0008](decisions/0008-own-filesystem-with-metadata-journal.md)）。
- macOS の対象のバージョン（Virtualization.framework の機能の差）：E1。
- Virtualization.framework のメモリの下限（NFR-008 の 128 MiB が成り立つか）、virtio-blk がフラッシュを出すか、署名の要件：`vz-devicetree-poc`（[capacity.md](architecture/capacity.md)、[ADR-0083](decisions/0083-virtio-blk-flush-and-request-ordering.md)）。

## 出典

いずれも 2026-12-19 に確認。

- IEEE, [IEEE Std 1003.1-2024](https://standards.ieee.org/ieee/1003.1/7700/)：POSIX.1-2024。2024-05-20 に承認、2024-06-14 に発行。IEEE Std 1003.1-2017 の改訂。
- The Open Group, [The Open Group Base Specifications Issue 8](https://pubs.opengroup.org/onlinepubs/9799919799/)：POSIX.1-2024 と同じ文書。
- MIT PDOS, [Xv6, a simple Unix-like teaching operating system](https://pdos.csail.mit.edu/6.1810/xv6/)：2006 年に作られ、6.1810 のために RISC-V に移した教育用の OS。Unix の第 6 版の構造と書き方に倣う。規模の「約 1 万行」は Wikipedia の [Xv6](https://en.wikipedia.org/wiki/Xv6) の比較の表による（二次資料。一次資料での行数は未検証）。
- Apple, [VZLinuxBootLoader](https://developer.apple.com/documentation/virtualization/vzlinuxbootloader)：Linux のカーネルを VM のゲストとして読み込み、設定するランチャー。`VZGenericPlatformConfiguration` と組み合わせたときだけ有効。
- Apple Developer Forums, [Virtualization framework, linux environment](https://developer.apple.com/forums/thread/718616)：`VZEFIBootLoader` は EFI を提供し、一般の起動ツールを使える。`VZLinuxBootLoader` はカーネルを直接動かす最も速い方法（回答者の説明。二次資料）。
- Apple Developer Forums, [VZLinuxBootLoader failed to boot Aarch64 64K kernel](https://developer.apple.com/forums/thread/780165)：対応するページの粒度は 4 KiB と 16 KiB で、64 KiB には対応しない（回答者の説明。未検証）。
- Linux kernel documentation, [Booting AArch64 Linux](https://kernel.org/doc/html/v6.16/arch/arm64/booting.html)：arm64 のカーネルのイメージのヘッダーの形式と、起動時のレジスタ（x0 にデバイスツリーの物理アドレス）の規約。
- nextbsd/nextbsd-kernel, [boot arm64 under Apple Virtualization.framework（Pull Request #72）](https://github.com/nextbsd/nextbsd-kernel/pull/72)：Virtualization.framework の VM が渡したデバイスツリーの報告（GICv3、PSCI は HVC、仮想タイマーは割り込み番号 27、RAM は 0x70000000 から、PL031 と PL061 はあり、シリアルの装置はない）。第三者の報告で、未検証。
- actions/runner-images, [Issue #9254](https://github.com/actions/runner-images/issues/9254)：GitHub の Apple Silicon の macOS の実行環境はそれ自体が VM で、QEMU も Virtualization.framework も VM を起動できない（保守者の説明）。
- Google Cloud, [Container runtime contract](https://docs.cloud.google.com/run/docs/container-contract)：Cloud Run は Linux の x86_64 の ABI に対応する（Non-goals の検討で参照）。
- AWS, [Use nested virtualization to run hypervisors in Amazon EC2 instances](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/amazon-ec2-nested-virtualization.html)：入れ子の仮想化に対応するインスタンスの種類（Non-goals の検討で参照）。
