# Roadmap: UNIX 系 OS

Epic と Story の計画。何を作るかは [intent.md](intent.md)、全体像は [architecture/](architecture/README.md)、品質は [quality.md](quality.md) にある。

## 進め方の原則

- **最初に、確認する仕組みを作る。** 起動と試験場（ランチャー、QEMU の CI、ログのリングバッファ）を E1 で先に作り、どの Epic も、最初の Story から試験と一緒に進める。
- **未検証の前提を先に潰す。** Virtualization.framework の装置の形（`vz-devicetree-poc`）と、2 つの場の差（`ci-qemu-parity-poc`）を、ほかの作業の前に確認する。違えば ADR-0002〜0004 を直してから進む。
- **ハードウェアに依存しない論理を先にホストで作る。** ファイルシステムの形式とジャーナル、ページテーブルの組み立て、状態の決定表は、VM に載せる前に、ホストのプロパティベーステストを通す。
- **作りかけの機能は、ビルドの feature の裏に置く。** 既定では切り、試験を通してから既定にする（AGENTS.md の運用の規則）。

## Epic

E1 がすべての土台で、E2・E6 がその次。E10 の検証の仕組みは E1 から並行して育てる。

```mermaid
flowchart LR
  E1["E1 起動と実行の場"] --> E2["E2 メモリ"]
  E1 --> E6["E6 装置とドライバ"]
  E1 --> E11["E11 観測"]
  E2 --> E3["E3 プロセスとスケジューラ"]
  E3 --> E4["E4 システムコールと境界"]
  E6 --> E5["E5 ファイルシステム"]
  E4 --> E5
  E4 --> E8["E8 シグナルとジョブ制御"]
  E5 --> E7["E7 端末とユーザーランド"]
  E8 --> E7
  E3 --> E9["E9 マルチコアとロック"]
  E1 --> E10["E10 適合と検証の仕組み"]
  E4 --> E12["E12 セキュリティ"]
  E7 --> E14["E14 S1 の判定"]
  E9 --> E14
  E10 --> E14
  E12 --> E14
  E14 --> E13["E13 ネットワーク（S2）"]
```

| Epic | 目的 | 段階 | 依存 |
| --- | --- | --- | --- |
| E1 起動と実行の場 | 2 つの場で同じイメージが起動し、試験を回せる | S1 | なし |
| E2 メモリ | 物理メモリ、ページテーブル、空間の分離、デマンドページング、コピーオンライト | S1 | E1 |
| E3 プロセスとスケジューラ | fork・exec・exit・wait、時間の割り当て、スリープと起床、パイプ | S1 | E2 |
| E4 システムコールと境界 | `syscall_table`、`UserPtr`、S1 の対象 | S1 | E3 |
| E5 ファイルシステム | VFS、ディスク上の形式、ジャーナル、`mkfs`・`fsck` | S1 | E4、E6 |
| E6 装置とドライバ | PCI の列挙、virtio のコンソール・ブロック・乱数 | S1 | E1 |
| E7 端末とユーザーランド | ラインディシプリン、init、シェル、基本のコマンド | S1 | E5、E8 |
| E8 シグナルとジョブ制御 | シグナルの経路、プロセスグループ、端末からの割り込み | S1 | E4 |
| E9 マルチコアとロック | 4 コア、順序の検査、他のコアの TLB の消去 | S1 | E3 |
| E10 適合と検証の仕組み | 適合・差分・電源断・ファジング・長時間の負荷 | S1 | E1 |
| E11 観測 | ログのリングバッファ、パニックとクラッシュの記録 | S1 | E1 |
| E12 セキュリティ | 境界のファジング、入力の検査、W^X と PAN、権限 | S1 | E4 |
| E13 ネットワーク | virtio-net、IPv4、UDP、TCP、ソケット | S2 | E14 |
| E14 S1 の判定 | 成功基準の計測と判定 | S1 | E7、E9、E10、E12 |

## Story

Story の ID は `<Epic>-S<番号>`。括弧の中は、領域の文書の「Story の候補」の表で付けた要件の ID である。中身の正本は各領域の文書にある。

### E1 起動と実行の場

- E1-S1 `vz-devicetree-poc`：Virtualization.framework の VM で、最小のイメージを起動し、x0 の値とデバイスツリーを書き出して、ADR-0002・0003 の前提を確認する。BAR・INTx・キューの大きさ（devices-and-drivers）と、ad hoc の署名で起動するか（delivery）も確認する（REQ-BOOT-003・007・010、REQ-DEV-001、REQ-DEL-008）。
- E1-S2 ランチャー `<os>-vm`：設定の読み込み、コンソールのファイルと端末への出力、時間の上限、終了コード（ADR-0012）、署名（REQ-DEL-007）。
- E1-S3 `ci-qemu-parity-poc`：QEMU の設定をそろえ、2 つの場の差の表を作る。CI のエミュレーションの速さと KVM の可否を測る（REQ-DEV-001・003、REQ-DEL-002・003、REQ-CAP-006）。
- E1-S4 イメージのヘッダー、EL の確認、最初の MMU、カーネルの高いアドレスへの移動（REQ-BOOT-001〜004、DT-BOOT-001）。
- E1-S5 デバイスツリーの解析の crate（ホストの試験とファジング付き）（REQ-BOOT-005〜007、PROP-BOOT-001・002、DT-BOOT-002・004）。
- E1-S6 例外のベクタ、GICv3、汎用タイマーの割り込み（REQ-BOOT-008、PROP-BOOT-003）。
- E1-S7 試験結果を受け渡す形と、試験の後の電源の切断（REQ-BOOT-010、REQ-CONF-007、REQ-TTY-008、PROP-CONF-001）。
- E1-S8 ビルドと再現の仕組み：ツールチェーンの固定、`kernel.ld`、2 回のビルドの比較（REQ-DEL-001・002・006、PROP-DEL-001・003）。[delivery](architecture/delivery.md) の 14 節。
- E1-S9 CI の段階：設定の検査、識別子の検査（REQ-DEL-003・007・008、DT-DEL-003）。[delivery](architecture/delivery.md) の 14 節。

### E2 メモリ

- E2-S1 物理のページの割り当てと、ページごとの情報（参照数）、予備のページ（REQ-MEM-004、PROP-MEM-004、DT-MEM-002）。
- E2-S2 カーネルのヒープと、失敗を返す割り当て（REQ-MEM-006・007）。
- E2-S3 ページテーブルの組み立ての crate（ホストのプロパティベーステスト）（REQ-MEM-002、PROP-MEM-005）。
- E2-S4 領域の表と、ユーザー空間の作成（REQ-MEM-008）。
- E2-S5 デマンドページングと、0 で埋める（REQ-MEM-001、PROP-MEM-003、DT-MEM-001）。
- E2-S6 コピーオンライト（REQ-MEM-003、PROP-MEM-001・002）。
- E2-S7 ASID の割り当て（REQ-MEM-005、ADR-0033）。[memory](architecture/memory.md) の 9 節。
- E2-S8 `brk`・`mmap`・`munmap`・`mprotect`。E4-S3 のメモリのまとまりと合わせる（REQ-MEM-009、PROP-MEM-006）。
- E2-S9 割り当ての失敗の注入と、メモリ不足の試験（REQ-MEM-006、PROP-MEM-007）。

### E3 プロセスとスケジューラ

- E3-S1 プロセステーブルと状態の決定表（REQ-PROC-001、PROP-PROC-001、DT-PROC-001）。
- E3-S2 レジスタの保存、コンテキストの切り替え、時間の割り当て（REQ-PROC-009・014、PROP-PROC-004・007）。
- E3-S3 fork（E2-S6 と合わせる）（REQ-PROC-002・003）。
- E3-S4 ELF の解析の crate と execve（静的）（REQ-PROC-004・005・013）。
- E3-S5 exit・wait4、孤児の付け替え、ゾンビの回収（REQ-PROC-006〜008、PROP-PROC-002・003）。
- E3-S6 スリープと起床、パイプのバッファ（REQ-PROC-010〜012、PROP-PROC-005・006、DT-PROC-002・003）。
- E3-S7 fork と exec と exit と wait の 1 回りの速さの計測。E14-S2 と合わせる（REQ-PROC-015）。[processes-and-scheduling](architecture/processes-and-scheduling.md) の 9 節。

### E4 システムコールと境界

- E4-S1 呼び出しの形と `syscall_table`（`ENOSYS` と未実装の記録、状態の一覧の生成）（REQ-SYS-001・002・009）。
- E4-S2 `UserPtr`・`copy_from_user` とフォルトからの回復（ADR-0011）（REQ-SYS-003・006・007、PROP-SYS-003）。
- E4-S3 S1 の対象のシステムコールを、まとまりごとに（[quality.md](quality.md) の 2.2.3）。`syslog(2)` を含む（REQ-OBS-004）。
- E4-S4 構造体の境界の変換と、ABI の形の試験（REQ-SYS-004、PROP-SYS-004）。
- E4-S5 `KError` と `Errno` の列挙、`-errno` への変換、再開の印の受け渡し（REQ-SYS-002、ADR-0051）。[syscalls-and-abi](architecture/syscalls-and-abi.md) の 9 節。

### E5 ファイルシステム

- E5-S1 ディスク上の形式とジャーナルの crate（ホスト）と、電源断の注入の試験（REQ-FS-001〜004、PROP-FS-001〜005・009・011）。
- E5-S2 `mkfs`・`fsck`（REQ-FS-005・006、PROP-FS-006・008）。
- E5-S3 バッファキャッシュと virtio-blk の接続、フラッシュの順序（REQ-FS-004・007、PROP-FS-007、DT-FS-002）。
- E5-S4 VFS、ファイルの記述子、パスの解決、マウント（REQ-FS-010、DT-FS-003）。
- E5-S5 起動のときの再生と整合性検査、孤児リスト、読み出し専用でのマウント（REQ-FS-005・011、DT-FS-001）。
- E5-S6 `devfs`、パイプのファイル、最小の `/proc`（REQ-FS-012、PROP-PROC-006）。

### E6 装置とドライバ

- E6-S1 PCI の列挙（ECAM）（REQ-DEV-001・005）。
- E6-S2 virtio の共通の部分と仮想キュー、模擬装置（REQ-DEV-002〜004・009、DT-DEV-001〜003、PROP-DEV-001・002・004）。
- E6-S3 virtio のコンソール（ポーリング方式と割り込みの方式）（REQ-DEV-008）。
- E6-S4 virtio-blk、virtio-rng（REQ-DEV-006・007・010、DT-DEV-004、PROP-DEV-003）。

### E7 端末とユーザーランド

- E7-S1 ラインディシプリンと `termios`、`/dev/console`（REQ-TTY-001〜003・005・006、DT-TTY-001、PROP-TTY-001・002）。
- E7-S2 ユーザーランドの Rust のシステムコールの層（`<os>-abi`、`<os>-rt`）（REQ-USER-001・002、PROP-USER-001）。
- E7-S3 init と試験の方式（TestRun）（REQ-TTY-007・008）。
- E7-S4 シェル（パイプ、リダイレクト、ジョブの基本）（REQ-TTY-009・010）。
- E7-S5 基本のコマンド（`/bin/box`）（REQ-USER-003、PROP-USER-003）。
- E7-S6 ディスクイメージの中身の組み立てと、再現の確認（REQ-USER-005〜007、PROP-USER-002）。
- E7-S7 制御する端末、前面のグループ、背面の読み書きの制御。E8-S4 の後（REQ-TTY-004、DT-TTY-002）。[terminals-and-shell](architecture/terminals-and-shell.md) の 9 節の「E7-S1b」に当たる。

### E8 シグナルとジョブ制御

- E8-S1 シグナルの状態と、送る・届ける（REQ-SIG-001・006、DT-SIG-001、PROP-SIG-001・003）。
- E8-S2 ハンドラの呼び出しと `rt_sigreturn`、`sigaltstack`（REQ-SIG-002・003・010、PROP-SIG-002）。
- E8-S3 既定の動作、停止と再開（REQ-SIG-005・008、DT-SIG-002）。
- E8-S4 プロセスグループ、セッション、前面の端末（REQ-SIG-007・009、PROP-SIG-004）。
- E8-S5 `EINTR` と再開の規則（REQ-SIG-004、DT-SIG-003）。

### E9 マルチコアとロック

- E9-S1 セカンダリコアの起動とコアごとの情報（REQ-BOOT-009、REQ-SMP-001、DT-BOOT-003、PROP-BOOT-004）。
- E9-S2 `SpinLock`・`SleepLock` と `lock_order` の表と検査（REQ-SMP-002・003、PROP-SMP-001・002・005）。
- E9-S3 4 コアの待ち行列（REQ-SMP-005・006、PROP-SMP-004）。
- E9-S4 他のコアの TLB の消去（REQ-SMP-004、PROP-SMP-003）。
- E9-S5 停止の IPI と、パニックのときのほかのコアの止め方。E11-S2 と合わせる（REQ-SMP-007）。[concurrency-and-smp](architecture/concurrency-and-smp.md) の 9 節。
- E9-S6 loom のモデルの試験と `smp-jitter`（PROP-SMP-004・005、PROP-PROC-005）。

### E10 適合と検証の仕組み

- E10-S1 `conformance-suite-poc`：試験スイートと対象の部分を決める（REQ-CONF-001、DT-CONF-001）。
- E10-S2 musl でテストツールを作る仕組み（REQ-USER-004、PROP-USER-004）。
- E10-S3 Linux との差分テストと「説明のある差」の表（REQ-CONF-002、PROP-CONF-003）。
- E10-S4 電源断の注入の夜ごとの実行（REQ-CONF-003、PROP-CONF-002・004）。
- E10-S5 システムコールのファジング（REQ-CONF-004、REQ-SEC-001、PROP-SYS-001・002）。
- E10-S6 長時間の負荷のテストツール（REQ-CONF-005）。

### E11 観測

- E11-S1 ログのリングバッファとログの水準（REQ-OBS-001〜004、DT-OBS-001、PROP-OBS-001・002）。
- E11-S2 パニックの記録（レジスタ、呼び出しの経路）（REQ-OBS-005・006・008・010、DT-OBS-002・003、PROP-OBS-003）。
- E11-S3 クラッシュの記録のコンソールとファイルへの出力（REQ-OBS-007・011）。
- E11-S4 数の計測（空きページ、プロセス、割り込み、待ち行列の待ちの時間、ロック待ちの回数）（REQ-OBS-009、PROP-OBS-004）。

### E12 セキュリティ

- E12-S1 脅威モデル（security の領域）の承認と、監査の要所の一覧。
- E12-S2 W^X、PXN、PAN の設定と試験（REQ-SEC-002・009、PROP-SEC-001）。
- E12-S3 入力の解析の crate のファジング（デバイスツリー、ELF、ディスク、起動引数）（REQ-SEC-005、PROP-SEC-002）。
- E12-S4 uid と gid とファイルの権限の決定表（REQ-SEC-006・007、PROP-SEC-003・004、DT-SEC-001〜003）。
- E12-S5 乱数の生成器、`getrandom`、`/dev/urandom`・`/dev/random`、`AT_RANDOM`（REQ-SEC-008、ADR-0123）。[security](architecture/security.md) の 9 節。

### E13 ネットワーク（S2）

- E13-S1 virtio-net のドライバ、ループバック（REQ-NET-004・005）。
- E13-S2 IPv4、ARP、ICMP（REQ-NET-003、PROP-NET-002）。
- E13-S3 UDP とソケットの API（REQ-NET-001・002）。
- E13-S4 TCP（REQ-NET-001・002・006、PROP-NET-001・003）。

### E14 S1 の判定

- E14-S1 起動時間の計測（100 回）（REQ-BOOT-011・012、REQ-CAP-001・002）。
- E14-S2 成功基準のすべての計測と、判定の記録（REQ-CAP-001）。
- E14-S3 計測ツール（システムコール、1 回り、書き込み、マルチコア）と結果の形式（REQ-CAP-002・003、ADR-0170）。[capacity](architecture/capacity.md) の 12 節。
- E14-S4 `limits` の表と、文書との突き合わせ（REQ-CAP-005、PROP-CAP-002、ADR-0171）。
- E14-S5 最初のリリース：成果物とマニフェスト、リリースの状態（REQ-DEL-004・005・009、DT-DEL-001・002、PROP-DEL-002）。[delivery](architecture/delivery.md) の 14 節の「E14-S3」に当たる。capacity の E14-S3 と番号が重なるため、ここで E14-S5 にした。

## エージェントに任せないこと

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| `unsafe` のブロックの追加と変更の承認 | メモリの安全の前提を、コンパイラが確認できない場所である | `// SAFETY:` の lint、`unsafe` を持てる crate の一覧の CI の検査、人のレビュー |
| ロックの順序の表（`lock_order`）の変更 | 順序の誤りは、まれなデッドロックとして後で現れる | デバッグビルドの順序の検査、人のレビュー |
| ジャーナルのコミット順序と、ディスク上の形式の変更 | 誤ると利用者のデータを失い、古いイメージを読めなくなる | 電源断の注入の試験、形式のバージョン番号、人のレビュー |
| システムコールの境界（`UserPtr`・回復の表）の変更 | 隔離の要である | 境界のファジング、人のレビュー |
| 「説明のある差」の表への行の追加 | 差を言い訳にして試験を通すことになりかねない | 各行に POSIX の該当の箇所、QA の承認 |
| 法務の確認待ち（L1〜L3）に関わる判断 | 法令の解釈はエージェントが決めない | intent の Open questions、spec の承認の停止 |
| `rt_sigreturn` の検査の変更 | ユーザーが書いたフレームから、EL1 に戻る `pstate` を作らせない要である | フレームのファジング、人のレビュー（[security](architecture/security.md) の 7 節、ADR-0060） |
| 権限検査の関数と、DT-SEC-001〜003 の変更 | ファイルと `kill` の権限判定の要である | 権限の関数とモデルの一致の試験（PROP-SEC-003）、人のレビュー（ADR-0122） |
| 乱数の生成器とシードの扱いの変更 | `getrandom`・`/dev/urandom`・`AT_RANDOM` の値の元である | RFC 8439 の正解の値の試験、人のレビュー（ADR-0123） |
| 解析の crate の lint の緩め（`#[allow]` の追加） | 壊れた入力でパニックしない約束（REQ-SEC-005）を支える | ファジング（PROP-SEC-002）、人のレビュー（ADR-0121） |
| リリースの判定 | 2 つの場の試験の記録を人が見て決める | runbooks の deploy-and-rollback の確認の項目 |

## 延期リスト

| 項目 | 段階 | 理由 |
| --- | --- | --- |
| ネットワーク | S2 | S1 の論点（プロセス、メモリ、ファイルシステム）を先に固める |
| スレッドと futex | S2 | ADR-0007 |
| 動的リンク、ファイルのマッピング | S2 | ADR-0005、ADR-0006 |
| 複数の利用者とログイン | S2 | S1 は 1 人の利用者で、権限は一部 |
| ファイルの共有（virtio-fs） | S2 | 試験に手元のファイルを使わない規則があり、急がない |
| コアごとの待ち行列 | S3 | NFR-009 の計測しだいで前倒し |
| スワップ、エクステント、16 KiB の粒度 | S3 | 計測してから |
| EFI での起動 | S3 | ADR-0002 |
| 実機での起動、クラウドのコンテナ | 扱わない | [intent.md](intent.md) の Non-goals |
