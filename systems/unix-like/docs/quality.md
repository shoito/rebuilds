# Quality: UNIX 系 OS

品質戦略。何を守るかは [intent.md](intent.md)、どう作るかは [architecture/](architecture/README.md)、どう確認するかの決定は [ADR-0010](decisions/0010-verification-strategy.md) にある。試験の名前には、対応する要件の ID（`REQ-...`・`PROP-...`）を含める。

- Owner: QA
- 最終確認日：2026-12-19

## 1. 品質目標とリスク

| リスク | 起きたときの被害 | 守る仕組み | 目標 |
| --- | --- | --- | --- |
| ユーザーのプロセスがカーネルや別のプロセスのメモリを読み書きする | 隔離が崩れ、すべての約束が無意味になる | `UserPtr` の 1 か所の境界（ADR-0011）、ページの権限と PAN（ADR-0006）、境界のファジング | NFR-005：0 件 |
| 電源断後にファイルシステムが壊れる、`fsync` したデータが消える | 利用者のデータを失う。起動できなくなる | メタデータのジャーナルと順序付きの書き込み（ADR-0008）、電源断の注入の試験 | NFR-003：0 件 |
| まれなデッドロック、データの競合 | ときどき止まる。原因を探せない | ロックの 2 種類と順序の表と検査（ADR-0009）、4 コアの負荷試験 | 順序の違反 0、NFR-004 |
| メモリの漏れ（参照数の誤り、ページの返し忘れ） | 長く動かすとメモリが尽きる | ページごとの参照数のプロパティベーステスト、長時間負荷試験の空きページの記録 | NFR-004：減り続け 0 |
| POSIX と違う振る舞い | テストツールやプログラムが期待どおり動かない | 適合性テスト、Linux との差分テストと「説明のある差」の表（ADR-0005、ADR-0010） | NFR-002：100% |
| 壊れた入力（デバイスツリー、ELF、ディスク、起動引数）でパニックする | 起動できない、攻撃の入口になる | 入力の解析の crate のファジング（ホスト）、解析の crate の lint と上限の表（ADR-0121） | パニック 0 |
| 2 つの場の差による見落とし | Virtualization.framework でだけ起動しない | 同じイメージ、装置の形をそろえる、リリース前の Virtualization.framework での試験（ADR-0004） | NFR-012 |
| 止まった場所が分からない | 直せない。エージェントの確認ループが回らない | ログのリングバッファとクラッシュの記録（observability の領域） | NFR-011：100% |

## 2. シフトレフト

### 2.1 仕様レビューのゲート

spec の承認前に、次を確認する。

- システムコールの spec に、POSIX の該当の箇所（節の番号）と、Linux と違う場合の扱いが書いてある。
- システムコールの spec に、`syscall_table` の行（引数の種類、`restart` の値、注）が書いてある（[syscalls-and-abi](architecture/syscalls-and-abi.md)、ADR-0050）。
- エラー側（`EFAULT`、`EBADF`、`EINVAL`、`ENOENT`、`EINTR` など）のシナリオが、成功側と同じ数だけある。規格が挙げるエラーのすべてを、試験か「対象外」の理由に対応付ける。
- ファイルシステムの spec に、電源断後に何が残るか（コミットしたトランザクション、`fsync` の約束）が書いてある。
- 並行の spec（ロック、待ち行列、TLB の消去）に、ロックの順序の表のどの行に当たるかが書いてある。
- 法務の確認待ち（[intent.md](intent.md) の L1〜L3）に関わる spec は、結論が出るまで承認しない。

### 2.2 テストのレベル構成

| レベル | 何を | どこで | いつ |
| --- | --- | --- | --- |
| ホストの単体 | ハードウェアに依存しない crate の関数 | ホスト（Mac、CI の Linux） | PR ごと |
| ホストのプロパティベース | ファイルシステムの形式とジャーナル、ページテーブルの組み立て、参照数、スケジューラと状態の決定表、ラインディシプリン、シグナルの状態 | ホスト | PR ごと（短く）、夜ごと（長く） |
| ホストのモデルの試験 | loom で、ロック・スリープと起床・切り替えの受け渡しのすべての交ざり方を試す（[concurrency-and-smp](architecture/concurrency-and-smp.md)） | ホスト | PR ごと |
| VM のシステムコールの試験 | Rust で書いた試験のプログラムがシステムコールを呼んで確認する | QEMU | PR ごと |
| 適合性テスト | 適合性テストの集合の対象の部分（musl で静的にリンク） | QEMU | 速い部分は PR ごと、すべては夜ごと |
| Linux との差分テスト | 同じ ELF を Linux と本システムで動かして比べる | QEMU（両方） | 夜ごと |
| 電源断の注入 | 書き込みの記録の接頭辞から再生し、整合と `fsync` の約束を確認する | ホスト | 夜ごと 10 万回 |
| ファジング | システムコールの引数（VM）、入力の解析（ホスト） | QEMU、ホスト | 夜ごと |
| 長時間負荷試験 | 24 時間のプロセス・ファイル・パイプ・シグナルの負荷 | Virtualization.framework | リリース前 |
| 2 つの場の試験 | 起動、適合性テストのすべて、起動時間 | Virtualization.framework | リリース前 |
| 計測 | 起動時間、システムコール、1 回り、書き込み、マルチコア。ゲストの中の計数器とホストの時刻で測る（[capacity](architecture/capacity.md) の 4 節、ADR-0170） | 判定は Virtualization.framework のリリースのビルドだけ。QEMU は前回との比で後退を監視する | リリース前（判定） |
| 小さなメモリ | 128 MiB の VM で起動と試験を通す（NFR-008） | QEMU、Virtualization.framework | PR ごと（QEMU）、リリース前（Virtualization.framework） |

### 2.2.1 領域ごとの重点

| 領域 | 重点 |
| --- | --- |
| boot-and-platform | 壊れたデバイスツリーでパニックしない。EL2 で来ても EL1 で来ても起動する。セカンダリコアがすべて参加する |
| memory | 参照数の和が、ページテーブルと領域の表の参照の和と一致する。fork の後に親と子が独立する。新しいページが 0 で埋まっている。割り当ての失敗の注入で、パニックせず空きのページが戻る |
| processes-and-scheduling | 状態の決定表の網羅。孤児は init に付く。ゾンビが残らない。PID が漏れない |
| syscalls-and-abi | すべての行に試験がある。表にない番号は `ENOSYS`。構造体の構造が Linux の ABI と一致する |
| signals | ハンドラの中で同じシグナルを止める。`rt_sigreturn` で元のレジスタに戻る。`EINTR` と再開の規則 |
| filesystem | 電源断の注入、整合性検査、名前の長さと深さの上限、同時の作成と削除、孤児リスト、読み出し専用への切り替え、パイプの原子性 |
| devices-and-drivers | 仮想キューの記述子の検査、装置がない・壊れた応答のときのエラー |
| terminals-and-shell | 行の編集、`^C` で前面のプロセスグループに `SIGINT`、背面のプロセスの読み込みで `SIGTTIN` |
| concurrency-and-smp | 順序の違反 0、4 コアの負荷でのデッドロック 0、他のコアの TLB の消去後に古いコピーを使わない |
| security | 境界のファジング、W^X、ファイルの権限の決定表 |
| conformance-and-testing | 対象の表の合格率、「説明のある差」の各行の根拠 |
| userland-and-libc | コマンドの終了状態、Linux でも動く、イメージの再現 |
| observability | わざとのパニックで `crash.txt` の必須の行が残る、二重のパニック、ログのリングバッファの通し番号と飛びの数 |
| delivery | 同じコミットから作ったイメージのハッシュの一致、壊した設定で設定の検査が失敗する、ランチャーの終了コード |
| capacity | 計測結果の行に場・ハッシュ・VM の設定がある、`limits` の表と文書の一致、128 MiB の VM |
| networking（S2） | 壊れた枠、TCP の決定表、模擬のネットワーク |

### 2.2.2 領域ごとの性質と決定表の ID

ID は領域の文書で採番した。意味と確認方法の正本は、各領域の文書の「テスト」の節にある。ここには 1 行の意味だけを書く。networking の行は S2 である。

| ID | 種類 | 意味 | 領域 |
| --- | --- | --- | --- |
| DT-BOOT-001 | 決定表 | 入口の状態検査（`CurrentEL`、x0〜x3、`ICC_SRE_EL1.SRE`） | [boot-and-platform](architecture/boot-and-platform.md) |
| DT-BOOT-002 | 決定表 | 必須のノードが欠けたときの振る舞い（止める・外す・続ける） | [boot-and-platform](architecture/boot-and-platform.md) |
| DT-BOOT-003 | 決定表 | セカンダリコアの状態の全 7 行 | [boot-and-platform](architecture/boot-and-platform.md) |
| DT-BOOT-004 | 決定表 | 起動引数（長さ、文字、数、重複、知らない引数） | [boot-and-platform](architecture/boot-and-platform.md) |
| PROP-BOOT-001 | 性質 | どのバイト列をデバイスツリーとして渡しても、解析はパニックせず、有限の手順で `Ok` かエラーを返す | [boot-and-platform](architecture/boot-and-platform.md) |
| PROP-BOOT-002 | 性質 | メモリの地図の使える範囲は `/memory` の中にあり、イメージ・デバイスツリー・予約の範囲と重ならず、互いに重ならない | [boot-and-platform](architecture/boot-and-platform.md) |
| PROP-BOOT-003 | 性質 | タイマーに設定する値は、今より後で、時間の割り当ての終わりと最も早い時刻の待ちの小さいほうに等しい | [boot-and-platform](architecture/boot-and-platform.md) |
| PROP-BOOT-004 | 性質 | セカンダリコアは状態の表にない遷移をしない。`Excluded` のコアは共有のデータに書き込まない | [boot-and-platform](architecture/boot-and-platform.md) |
| PROP-MEM-001 | 性質 | すべての物理のページについて、参照数 = それをマップしているページテーブルの項目の数 + カーネルの保持数 | [memory](architecture/memory.md) |
| PROP-MEM-002 | 性質 | fork の後、親と子のどちらかが書き込んだページの中身は、もう一方から見えない | [memory](architecture/memory.md) |
| PROP-MEM-003 | 性質 | ユーザーに新しくマップしたページの中身は、すべて 0 | [memory](architecture/memory.md) |
| PROP-MEM-004 | 性質 | バディの割り当ての空きの数 + 割り当て済みの数 = 全ページ。割り当てた範囲は重ならず、解放後に元のオーダーに戻る | [memory](architecture/memory.md) |
| PROP-MEM-005 | 性質 | ページテーブルの組み立ての結果は領域の表と一致する。カーネルの項目はユーザーの権限から触れない | [memory](architecture/memory.md) |
| PROP-MEM-006 | 性質 | `munmap` した範囲・`mprotect` で権限を外した範囲へのアクセスは、必ず `SIGSEGV` になる | [memory](architecture/memory.md) |
| PROP-MEM-007 | 性質 | プロセスを作って終わらせる操作の列の前後で、空きのページ数が一致する | [memory](architecture/memory.md) |
| DT-MEM-001 | 決定表 | ページフォルトの決定表の全行 | [memory](architecture/memory.md) |
| DT-MEM-002 | 決定表 | ページの状態の決定表の全行 | [memory](architecture/memory.md) |
| PROP-PROC-001 | 性質 | 状態の決定表にない遷移は起きない | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-002 | 性質 | fork・exit・wait4 の任意の列の後、ゾンビの数 = 回収されていない終わった子の数。すべて回収した後、PID と表の項目がすべて戻る | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-003 | 性質 | 親が先に終わった子は、必ず init の子になる | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-004 | 性質 | 走れるプロセスは、待ち行列の長さ × 10 ms（と場の許す幅）以内に走る | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-005 | 性質 | スリープと起床の手順で、条件が成り立った後に眠り続ける待機側がない（loom） | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-006 | 性質 | `PIPE_BUF` 以下の書き込みは、複数の書き手が同時に書いても混ざらない | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-PROC-007 | 性質 | 切り替えの前後で、ユーザーのレジスタ（汎用、浮動小数点・SIMD、`TPIDR_EL0`）がすべて同じ | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| DT-PROC-001 | 決定表 | 状態の決定表の全行 | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| DT-PROC-002 | 決定表 | パイプの書き込みの全行 | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| DT-PROC-003 | 決定表 | パイプの読み込みの全行 | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| PROP-SYS-001 | 性質 | どのシステムコールに、どの引数（ユーザーのアドレスの範囲外を含む）を渡しても、カーネルはパニックせず、カーネルのアドレスを読み書きしない | [syscalls-and-abi](architecture/syscalls-and-abi.md) |
| PROP-SYS-002 | 性質 | どの戻りも x0 ≥ 0 か、-4095〜-1 で `Errno` の列挙にある値 | [syscalls-and-abi](architecture/syscalls-and-abi.md) |
| PROP-SYS-003 | 性質 | `copy_to_user` がコピーした数 k まで中身が一致し、k は最初のコピーできないアドレスまでの長さに等しい | [syscalls-and-abi](architecture/syscalls-and-abi.md) |
| PROP-SYS-004 | 性質 | `abi` の構造体の `to_abi`・`from_abi` の往復で値が変わらない。埋めの項目は 0 | [syscalls-and-abi](architecture/syscalls-and-abi.md) |
| DT-SYS-001 | 決定表 | 引数の種類ごとの検査（`Fd`、`DirFd`、`Flags`、`UserBuf`、`UserStr`） | [syscalls-and-abi](architecture/syscalls-and-abi.md) |
| DT-SIG-001 | 決定表 | 生成時点の全行 | [signals](architecture/signals.md) |
| DT-SIG-002 | 決定表 | 配達の時点の全行 | [signals](architecture/signals.md) |
| DT-SIG-003 | 決定表 | 中断と再開の全行（`read`、`wait4`、`nanosleep`、`pause`） | [signals](architecture/signals.md) |
| PROP-SIG-001 | 性質 | シグナルマスクに `SIGKILL`・`SIGSTOP` が入らない | [signals](architecture/signals.md) |
| PROP-SIG-002 | 性質 | 入れ子のハンドラの後、レジスタとシグナルマスクが元に戻る | [signals](architecture/signals.md) |
| PROP-SIG-003 | 性質 | 停止のシグナルと `SIGCONT` が同時に保留にない | [signals](architecture/signals.md) |
| PROP-SIG-004 | 性質 | 任意の `setpgid`・`setsid`・終了・付け替えの列の後、各グループの `outside_parents` が数え直した値と一致する | [signals](architecture/signals.md) |
| PROP-FS-001 | 性質 | 書き込みの記録の任意の接頭辞から再生した後、整合性検査が通る | [filesystem](architecture/filesystem.md) |
| PROP-FS-002 | 性質 | `fsync` が 0 を返したファイルの内容と大きさは、任意の接頭辞からの再生後も、`fsync` の時点以降のもの（コミットの途中と、確定に失敗した後の `fsync` を含む） | [filesystem](architecture/filesystem.md) |
| PROP-FS-003 | 性質 | コミットしていないトランザクションの変更は、再生後に 1 つも残らない | [filesystem](architecture/filesystem.md) |
| PROP-FS-004 | 性質 | 再生は冪等で、途中で切れたコミットブロックは再生しない。途中で切れた本来の場所のブロック（スーパーブロックを含む）は、再生で元に戻る | [filesystem](architecture/filesystem.md) |
| PROP-FS-005 | 性質 | `rename` の後の電源断で、古い名前と新しい名前のどちらか一方だけが、同じ inode を指して残る | [filesystem](architecture/filesystem.md) |
| PROP-FS-006 | 性質 | 孤児リストの処理後、どの inode からも指されないブロック、リンクの数 0 で一覧にいない inode、どの名前からも指されない inode が 0 | [filesystem](architecture/filesystem.md) |
| PROP-FS-007 | 性質 | バッファの状態は DT-FS-002 にない遷移をしない | [filesystem](architecture/filesystem.md) |
| PROP-FS-008 | 性質 | どんなディスクイメージをマウントしても、形の crate はパニックせず、エラーか読み出し専用を返す | [filesystem](architecture/filesystem.md) |
| PROP-FS-009 | 性質 | コミットしていないトランザクションで解放したブロックは、そのトランザクションのコミットまで割り当てない | [filesystem](architecture/filesystem.md) |
| PROP-FS-011 | 性質 | ジャーナルの書き込みは区画の外に出ない。1 つのトランザクションの記録の数は `cap`（min(1016, 区画の長さ − 2)）を超えず、予約の待ちとロック待ちで止まらない | [filesystem](architecture/filesystem.md) |
| PROP-FS-012 | 性質 | 大きさを増やした部分は、書いた所のほかは 0 に読める。縮めるトランザクションのコミット前に電源が切れたら、元の中身は変わらない | [filesystem](architecture/filesystem.md) |
| PROP-FS-010 | 性質 | 欠番。PROP-PROC-006 と同じ性質なので、そちらにまとめた | [filesystem](architecture/filesystem.md) |
| DT-FS-001 | 決定表 | マウント方法の 12 行（壊したイメージを行ごとに作ってマウントする） | [filesystem](architecture/filesystem.md) |
| DT-FS-002 | 決定表 | バッファの状態の 11 行 | [filesystem](architecture/filesystem.md) |
| DT-FS-003 | 決定表 | `rename` の場合分け | [filesystem](architecture/filesystem.md) |
| DT-DEV-001 | 決定表 | 使用済みの項目の照合 | [devices-and-drivers](architecture/devices-and-drivers.md) |
| DT-DEV-002 | 決定表 | 装置の状態の全 6 行 | [devices-and-drivers](architecture/devices-and-drivers.md) |
| DT-DEV-003 | 決定表 | 機能の交渉 | [devices-and-drivers](architecture/devices-and-drivers.md) |
| DT-DEV-004 | 決定表 | ブロックのリクエストの状態のバイトと返すエラー | [devices-and-drivers](architecture/devices-and-drivers.md) |
| PROP-DEV-001 | 性質 | 装置がどんな使用済みの項目を返しても、ドライバはパニックせず、受信バッファの外を読み書きしない | [devices-and-drivers](architecture/devices-and-drivers.md) |
| PROP-DEV-002 | 性質 | 1 つのリクエストは、ちょうど 1 回だけ完了する。待機側が永久に残らない | [devices-and-drivers](architecture/devices-and-drivers.md) |
| PROP-DEV-003 | 性質 | `flush()` が `Ok` を返したとき、それより前に完了した書き込みは、模擬装置の持続のイメージにすべて入っている | [devices-and-drivers](architecture/devices-and-drivers.md) |
| PROP-DEV-004 | 性質 | 装置に渡したページは、リクエストが完了するか装置が `Broken` になるまで解放されない | [devices-and-drivers](architecture/devices-and-drivers.md) |
| DT-TTY-001 | 決定表 | 入力の 11 行と、非カノニカルの A〜D | [terminals-and-shell](architecture/terminals-and-shell.md) |
| DT-TTY-002 | 決定表 | 背面の読み書きの 10 行 | [terminals-and-shell](architecture/terminals-and-shell.md) |
| PROP-TTY-001 | 性質 | 任意の入力の列で、`read` で返る並びがモデルと一致し、バッファが上限を越えない | [terminals-and-shell](architecture/terminals-and-shell.md) |
| PROP-TTY-002 | 性質 | 任意の入力と `termios` でパニックしない | [terminals-and-shell](architecture/terminals-and-shell.md) |
| PROP-SMP-001 | 性質 | どの実行でも、ロックの取得順序は `lock_order` の順位に従う | [concurrency-and-smp](architecture/concurrency-and-smp.md) |
| PROP-SMP-002 | 性質 | スピンロックを持つ間と割り込み処理の中で、眠る関数・スリープロック・ユーザーのメモリの読み書きが呼ばれない | [concurrency-and-smp](architecture/concurrency-and-smp.md) |
| PROP-SMP-003 | 性質 | TLB の消去の完了後、どのコアも、外した・替えたコピーを使わない | [concurrency-and-smp](architecture/concurrency-and-smp.md) |
| PROP-SMP-004 | 性質 | 実行の流れは、待ち行列か、ちょうど 1 つのコアの `current` の 1 か所にだけいる | [concurrency-and-smp](architecture/concurrency-and-smp.md) |
| PROP-SMP-005 | 性質 | 券の方式のスピンロックで、取りに来た順に取れる | [concurrency-and-smp](architecture/concurrency-and-smp.md) |
| DT-SEC-001 | 決定表 | ファイルの権限の 9 行と、`EROFS`・探索・`access` の注 | [security](architecture/security.md) |
| DT-SEC-002 | 決定表 | `kill` の許可の 4 行 | [security](architecture/security.md) |
| DT-SEC-003 | 決定表 | `chmod`・`chown`・`setuid` の 10 行 | [security](architecture/security.md) |
| PROP-SEC-001 | 性質 | ページテーブルのすべての項目の権限（W^X、ユーザーの PXN、カーネルの EL0 の権限なし） | [security](architecture/security.md) |
| PROP-SEC-002 | 性質 | 解析の crate のパニック 0、上限を越える割り当て 0 | [security](architecture/security.md) |
| PROP-SEC-003 | 性質 | 権限の関数とモデルの一致 | [security](architecture/security.md) |
| PROP-SEC-004 | 性質 | `setuid` の列の後の uid の範囲 | [security](architecture/security.md) |
| PROP-USER-001 | 性質 | `<os>-abi` の構造体の大きさと各項目の位置が、公開文書から作った期待の表と一致する | [userland-and-libc](architecture/userland-and-libc.md) |
| PROP-USER-002 | 性質 | 同じ一覧と同じ成果物から 2 回作ったイメージのハッシュが一致する | [userland-and-libc](architecture/userland-and-libc.md) |
| PROP-USER-003 | 性質 | `/bin/box` の各コマンドの終了状態が、XCU の「EXIT STATUS」の文に従う | [userland-and-libc](architecture/userland-and-libc.md) |
| PROP-USER-004 | 性質 | 試験のイメージに入る全部の ELF は、AArch64・`ET_EXEC`・`PT_INTERP` なし | [userland-and-libc](architecture/userland-and-libc.md) |
| DT-OBS-001 | 決定表 | 記録を書いた後の流し方 | [observability](architecture/observability.md) |
| DT-OBS-002 | 決定表 | パニックの処理 | [observability](architecture/observability.md) |
| DT-OBS-003 | 決定表 | パニックにするか | [observability](architecture/observability.md) |
| PROP-OBS-001 | 性質 | 記録の通し番号は単調に増え、飛びの数の和は `log.dropped` と一致する | [observability](architecture/observability.md) |
| PROP-OBS-002 | 性質 | どの本文を書いても、リングの外を書かず、読んだ本文は書いた本文の先頭と一致する | [observability](architecture/observability.md) |
| PROP-OBS-003 | 性質 | どんなスタックの中身でも、経路の復元はパニックせず、32 段以内で止まり、スタックの範囲外を読まない | [observability](architecture/observability.md) |
| PROP-OBS-004 | 性質 | コアごとの数を足した値は、どの順に加えても、加えた回数の和と一致する | [observability](architecture/observability.md) |
| DT-DEL-001 | 決定表 | リリース状態の全 8 行 | [delivery](architecture/delivery.md) |
| DT-DEL-002 | 決定表 | バージョンの上げ方 | [delivery](architecture/delivery.md) |
| DT-DEL-003 | 決定表 | 設定の検査 | [delivery](architecture/delivery.md) |
| PROP-DEL-001 | 性質 | 同じコミットから別の実行環境で作った `kernel.img` と `rootfs.img` の SHA-256 が一致する | [delivery](architecture/delivery.md) |
| PROP-DEL-002 | 性質 | 公開したどのリリースのマニフェストにも、Virtualization.framework の試験結果があり、すべてが合格である | [delivery](architecture/delivery.md) |
| PROP-DEL-003 | 性質 | 公開したどのリリースの `build_id` からも、`kernel.elf` を引ける | [delivery](architecture/delivery.md) |
| PROP-CONF-001 | 性質 | ランチャーの終了コードは、6 つの終わり方の表のどれかに一致する | [conformance-and-testing](architecture/conformance-and-testing.md) |
| PROP-CONF-002 | 性質 | わざと壊したファイルシステムのビルドで、電源断の注入が 1 万回以内に違反を見つける | [conformance-and-testing](architecture/conformance-and-testing.md) |
| PROP-CONF-003 | 性質 | 比べるツールは、「説明のある差」の表にない差を必ず失敗にし、表にある差だけを通す | [conformance-and-testing](architecture/conformance-and-testing.md) |
| PROP-CONF-004 | 性質 | 同じ種類の電源断の注入とファジングは、同じ結果を出す | [conformance-and-testing](architecture/conformance-and-testing.md) |
| DT-CONF-001 | 決定表 | 結果のコピー方法の 5 行 | [conformance-and-testing](architecture/conformance-and-testing.md) |
| PROP-CAP-001 | 性質 | 計測結果のすべての行に、場・ハッシュ・VM の設定・ディスクの同期方式がある | [capacity](architecture/capacity.md) |
| PROP-CAP-002 | 性質 | `limits` の表の値と、capacity の 6 節の表の値が一致する | [capacity](architecture/capacity.md) |
| PROP-NET-001 | 性質 | TCP の crate は DT-NET-001 にない遷移をしない | [networking（S2）](architecture/networking.md) |
| PROP-NET-002 | 性質 | どんな枠を受けても、crate はパニックしない | [networking（S2）](architecture/networking.md) |
| PROP-NET-003 | 性質 | 決定的な模擬のネットワークの上で、送ったバイト列が、同じ順・同じ中身で受けた側に現れる | [networking（S2）](architecture/networking.md) |
| DT-NET-001 | 決定表 | TCP の状態とイベント | [networking（S2）](architecture/networking.md) |

### 2.2.3 POSIX の適合の対象の表

S1 で適合を確認するインターフェースのまとまり。どの試験の集合のどの試験を使うかは `conformance-suite-poc` で決め、conformance-and-testing の領域に、関数ごとの表として書く。

| まとまり | 主なインターフェース | S1 |
| --- | --- | --- |
| ファイルの入出力 | `open`、`close`、`read`、`write`、`lseek`、`dup`、`dup2`、`pipe`、`fsync`、`ftruncate` | 対象 |
| ファイルとディレクトリ | `stat`、`fstat`、`mkdir`、`rmdir`、`unlink`、`rename`、`link`、`symlink`、`readlink`、`getdents`（`readdir` の下）、`chdir`、`getcwd` | 対象 |
| プロセス | `fork`、`execve`、`_exit`、`wait`、`waitpid`、`getpid`、`getppid`、`setpgid`、`getpgrp`、`setsid` | 対象 |
| シグナル | `kill`、`sigaction`、`sigprocmask`、`sigsuspend`、`sigpending`、`alarm`、`pause` | 対象 |
| 時刻 | `clock_gettime`、`nanosleep`、`time` | 対象 |
| メモリ | `brk`、`mmap`（無名のみ）、`munmap`、`mprotect` | 対象 |
| 端末 | `tcgetattr`、`tcsetattr`、`isatty`、`tcsetpgrp` | 対象 |
| 権限 | `getuid`、`geteuid`、`chmod`、`chown`、`umask`、`access` | 対象（set-user-ID の `execve` と補助のグループは S2） |
| スレッド、ソケット、ファイルのマッピング | `pthread_*`、`socket` など、`mmap`（ファイル） | S2 |

- 関数ごとの表の正本は、conformance-and-testing の領域（`conformance/targets.toml`）にある（[conformance-and-testing](architecture/conformance-and-testing.md) の 5.2 節）。この表は、まとまりの要約である。
- 端末のまとまりのうち、疑似端末を使う試験は S1 では外す（ADR-0090、P2。[terminals-and-shell](architecture/terminals-and-shell.md)）。
- 権限のまとまりは、`getuid`・`geteuid`・`chmod`・`chown`・`umask`・`access` を対象にし、set-user-ID の `execve` と補助のグループは S2 にする（P1。2026-12-23 に PM が決定。ADR-0122、[security](architecture/security.md) の 10 節）。

「説明のある差」の候補（表の正本は [conformance-and-testing](architecture/conformance-and-testing.md) の 6.3 節。各行は QA の承認を待つ）：

| 候補 | 本システム | 出典 |
| --- | --- | --- |
| 無名の `MAP_SHARED` | S1 は `EINVAL` | [memory](architecture/memory.md) |
| ファイルの `mmap` | S1 は `ENODEV` | [memory](architecture/memory.md) |
| `PT_INTERP` のある ELF | `ENOEXEC` | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| `wait4` の `rusage` | 時間以外の多くの項目が 0 | [processes-and-scheduling](architecture/processes-and-scheduling.md) |
| 終了状態のコアダンプのフラグ | 立てない（ADR-0061） | [signals](architecture/signals.md) |
| リアルタイムシグナル | 数えない | [signals](architecture/signals.md) |

### 2.3 エージェントの確認ループ

エージェントは、変更ごとに次の順で確認する。どの段階も、失敗したら次の段階に進まない。

1. `cargo check` と clippy（`unsafe` の注の lint を含む）。
2. ホストの単体とプロパティベーステスト（変更した crate）。
3. QEMU での起動と、変更に関わるシステムコールの試験。
4. 変更に関わる適合性テストの速い部分。
5. 失敗したら、`results.jsonl` の `why` と、ログのリングバッファとクラッシュの記録を読み、試験の ID と要件の ID から、どの約束が破れたかを特定して直す。

試験を消す・飛ばす・期待値を緩めることで通したことにしない（ルートの AGENTS.md）。Linux との差は、「説明のある差」の表に足して通すのではなく、POSIX の該当の箇所を確認してから、QA の承認を得て追加する。

### 2.4 テスト環境とテストデータ

- 試験のディスクイメージは、`mkfs` とテストツールが作る合成のデータだけにする。手元の Mac のファイルを VM に共有して試験に使わない。
- 試験は時間の長さに頼らず、イベントの順序で判定する。時間に頼る試験は、場ごとに許す幅を決める（ADR-0004）。
- 乱数を使う試験（プロパティベース、ファジング、電源断の注入、`smp-jitter` の待ちの長さ）は、失敗したシードを記録し、同じシードで再現できるようにする（`smp-jitter` は [concurrency-and-smp](architecture/concurrency-and-smp.md)）。
- ホストの模擬装置（virtio）の振る舞いは、virtio の仕様の文から作り、ドライバの実装から作らない（[devices-and-drivers](architecture/devices-and-drivers.md)）。

### 2.5 アクセシビリティ

利用者の画面は、文字のコンソールだけである。グラフィックスの画面を持たないので、画面のアクセシビリティの基準は当てはまらない。前提知識の資料（HTML）は、リポジトリ共通の書き方（`docs/primer/AUTHORING.md`）に従う。

## 3. AI 自体の品質

この題材は、製品の中に AI の機能を持たない。AI が関わるのは、カーネルを書くエージェントである。エージェントの出力の品質は、2.3 の確認ループと、次で守る。

- `unsafe` を含む変更、ロックの順序の表の変更、ジャーナルのコミット順序の変更、システムコールの境界の変更は、エージェントに任せず、人がレビューする（[roadmap.md](roadmap.md) の「エージェントに任せないこと」）。
- エージェントが書いた試験は、実装と独立した基準（POSIX の文、Linux の結果）に照らしているかをレビューで見る。実装の振る舞いをコピーしただけの試験を受け入れない。

## 4. 本番での品質検証（シフトライト）

この題材に本番の利用者はいない。リリースしたバージョンを、利用者（読み手と開発者）が手元で動かす。

### 4.1 品質の判定基準

リリースの判定基準は [intent.md](intent.md) の成功基準と、[runbooks/README.md](runbooks/README.md) の SLO にする。

### 4.2 本番での検証

- リリース前に、手元の Virtualization.framework で 2 つの場の試験と長時間負荷試験を動かし、記録をリリースに添える。
- 利用者がパニックを報告したら、クラッシュの記録を受け取り、QEMU で再現する試験を追加する（[runbooks/kernel-panic-triage.md](runbooks/kernel-panic-triage.md)）。

### 4.3 異常から intent へ

パニック、ファイルシステムの不整合、隔離の侵害は、調べた結果を開発リポジトリの `changes/` に新しい intent として起票する。

## 5. テスト計画

| Epic | 主な試験 | 合格基準 |
| --- | --- | --- |
| E1 | 2 つの場の起動試験（EL1 と EL2 の入り方、`maxcpus` と CPU の数の組、イメージの置き場所を変えた起動）、ランチャーの終了コードの試験、壊れたデバイスツリーのファジング、再現できるビルドの比較、設定の検査ツールの試験 | 両方の場で起動、終了コード 0・1・2・3・4・124 が終わり方の表どおり（ADR-0163）、パニック 0、2 回のビルドのハッシュの一致、壊した設定で設定の検査が失敗する |
| E2 | PROP-MEM-001〜003、fork の独立、ページフォルトの試験 | 性質の違反 0 |
| E3 | 状態の決定表、fork・exec・wait の負荷 | ゾンビ・PID の漏れ 0 |
| E4 | 全行の試験、境界のファジング、構造体の正解の表との照合 | `syscall_table` の全行に試験、パニック 0、構造体の正解の表との照合が通る |
| E5 | PROP-FS-001〜003（10 万回）、`mkfs`・`fsck` の往復、DT-FS-001 の 12 行の壊したイメージをマウントする試験、PROP-FS-011 の境界の試験（`cap` ちょうどと `cap` + 1） | 不整合 0、消失 0、DT-FS-001 の全行が決めたマウント方法になる |
| E6 | 仮想キューの検査、装置の異常の応答、装置なし・コンソールなし・`FLUSH` なしのディスクでの起動、模擬装置のファジング | パニック 0、決めた振る舞いになる |
| E7 | ラインディシプリンの試験、シェルのスクリプトの差分テスト、init の TestRun の試験、PROP-USER-002・003 | 対象の表の端末のまとまりの合格、TestRun の終了コード 0・1・124、イメージのハッシュの一致、コマンドの終了状態が XCU に従う |
| E8 | シグナルの試験、`EINTR` の試験、`rt_sigreturn` のフレームのファジング | 適合性テストのシグナルのまとまりの合格、DT-SIG-003 の全行が VM で通る、`rt_sigreturn` のファジングでパニック 0 |
| E9 | 順序の検査、4 コアの負荷 | 違反 0、デッドロック 0 |
| E10 | 適合・差分・電源断・ファジングの夜ごとの仕組み、長時間負荷試験 | 夜ごとの結果が集計される。対象の表の合格 100%、説明のない差 0、電源断の注入 10 万回で違反 0、境界のファジング 24 時間でパニック 0、長時間の負荷 24 時間でパニック・空きページの減り続け・ゾンビの残り 0（REQ-CONF-001〜005） |
| E11 | わざとパニックさせる試験（`crash.txt` の必須の行）、二重のパニック、ほかのコアが `klog` を持つ間のパニック | 切れた・ない `crash.txt` が 0（NFR-011） |
| E12 | 境界のファジング 24 時間、権限の決定表 | NFR-005 |
| E14 | 成功基準のすべて | [intent.md](intent.md) の表をすべて満たす |

## 6. 責任分担

| 役割 | 持つもの |
| --- | --- |
| QA | この文書、適合の対象の表、「説明のある差」の表の承認、性質の ID |
| Dev | 試験の実装、ロックの順序の表、`syscall_table` |
| Ops | 夜ごとの試験の仕組み、リリース前の試験の記録、SLO |
| PM | 成功基準、S1 の判定 |
