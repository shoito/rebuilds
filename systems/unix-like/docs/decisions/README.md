# Decisions: UNIX 系 OS

UNIX 系 OS の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの設計と、領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-rust-aarch64-and-crate-boundaries.md) | Rust で書き、AArch64 を対象にし、カーネルを crate に分ける | proposed |
| [0002](0002-boot-via-linux-arm64-image-protocol.md) | Linux の arm64 の起動の規約で VM に読み込ませる | proposed |
| [0003](0003-device-model-virtio-over-pci.md) | 装置は PCI の上の virtio に限り、デバイスツリーから見つける | proposed |
| [0004](0004-two-execution-targets-vz-and-qemu.md) | 手元は Virtualization.framework、CI は QEMU の 2 つの場で動かす | proposed |
| [0005](0005-linux-aarch64-syscall-abi-subset.md) | システムコールの ABI は Linux の AArch64 の一部に合わせる | proposed |
| [0006](0006-virtual-memory-layout-and-cow.md) | 4 KiB の粒度で、上位をカーネル、下位をユーザー空間にする | proposed |
| [0007](0007-process-model-and-scheduler.md) | プロセスは 1 本の実行の流れで始め、全体の待ち行列で割り当てる | proposed |
| [0008](0008-own-filesystem-with-metadata-journal.md) | 自前のファイルシステムをメタデータのジャーナルで守る | proposed |
| [0009](0009-locking-rules-and-lock-order.md) | ロックは 2 種類にし、順序を 1 つの表で決めて検査する | proposed |
| [0010](0010-verification-strategy.md) | 正しさを適合性テスト、Linux との差分、電源断の注入で確認する | proposed |
| [0011](0011-user-memory-access-boundary.md) | ユーザーのメモリは 1 つの型と関数を通してだけ読み書きする | proposed |
| [0012](0012-host-launcher-on-virtualization-framework.md) | Mac の上のランチャーを Swift で作り、エージェントが試験に使える形にする | proposed |
| [0020](0020-early-boot-el-and-first-mmu.md) | EL1 への降り方と最初の MMU の作り方 | proposed |
| [0021](0021-devicetree-parsing-and-limits.md) | デバイスツリーの解析の形と上限 | proposed |
| [0022](0022-gicv3-and-timer-setup.md) | GICv3 とタイマーの設定 | proposed |
| [0023](0023-secondary-cpu-bringup-and-power-off.md) | セカンダリコアの起動と電源の切断 | proposed |
| [0030](0030-buddy-page-allocator-and-page-info.md) | 物理のページの割り当てとページごとの情報の形 | proposed |
| [0031](0031-kernel-heap-size-classes-and-fallible-alloc.md) | カーネルのヒープの大きさの組と、失敗を返す割り当て | proposed |
| [0032](0032-region-table-and-fault-decision-table.md) | 領域の表の構造と、ページフォルトの決定表 | proposed |
| [0033](0033-asid-pool-allocation.md) | ASID の割り当て方 | proposed |
| [0040](0040-process-state-decision-table.md) | プロセスの状態の決定表と、停止と終わりの扱い | proposed |
| [0041](0041-wait-queues-and-lost-wakeup-rule.md) | 待機チャネルの待ち行列と、起床の取りこぼしを防ぐ手順 | proposed |
| [0042](0042-elf-loading-and-exec-commit-point.md) | ELF の読み込み方と、execve の戻れない点 | proposed |
| [0043](0043-register-save-and-context-switch.md) | レジスタの保存とコンテキストの切り替えの形 | proposed |
| [0044](0044-pipe-buffer-capacity-and-atomicity.md) | パイプのバッファの容量と、書き込みの原子性 | proposed |
| [0050](0050-syscall-table-row-shape.md) | syscall_table の 1 行に引数の種類・状態・試験を書く | proposed |
| [0051](0051-internal-error-type-and-errno-mapping.md) | カーネルの失敗を 1 つの型で表し境界で errno に変換する | proposed |
| [0052](0052-abi-struct-layout-golden-table.md) | ABI の構造体の構造を Linux で測った正解の表と照合する | proposed |
| [0053](0053-partial-copy-results.md) | 読み書きの途中の EFAULT はコピーした数を返す | proposed |
| [0060](0060-signal-frame-and-sigreturn-checks.md) | シグナルのフレームの形式と rt_sigreturn の検査 | proposed |
| [0061](0061-signal-delivery-point-and-order.md) | シグナルは EL0 へ戻る直前に 1 つずつ届ける | proposed |
| [0062](0062-process-groups-sessions-and-orphans.md) | プロセスグループとセッションを数の表で持ち孤立を判定する | proposed |
| [0070](0070-on-disk-layout-and-format-version.md) | ディスク上の形式の数字と、形式のバージョンの扱い | proposed |
| [0071](0071-journal-format-and-commit-protocol.md) | ジャーナルの区画の形と、コミット手順の数字 | proposed |
| [0072](0072-orphan-list-and-chunked-truncation.md) | 開いたまま消したファイルと大きな切り詰めを孤児リストで扱う | proposed |
| [0073](0073-mount-time-replay-and-read-only-fallback.md) | 起動のときの再生、簡易検査、読み出し専用でのマウント | proposed |
| [0074](0074-vfs-objects-mounts-and-pipes.md) | VFS の表、起動のときのマウント、パイプと atime の規則 | proposed |
| [0080](0080-pci-enumeration-and-bar-assignment.md) | PCI の列挙と BAR の割り当て | proposed |
| [0081](0081-device-interrupts-intx-and-polling.md) | 装置の割り込みは INTx とポーリング方式で扱う | proposed |
| [0082](0082-virtio-transport-and-virtqueue-validation.md) | virtio の共通の層と仮想キューの検査 | proposed |
| [0083](0083-virtio-blk-flush-and-request-ordering.md) | virtio-blk のフラッシュとリクエストの順序 | proposed |
| [0090](0090-single-console-tty-and-no-pty-in-s1.md) | S1 の端末は virtio のコンソール 1 つにし疑似端末は S2 にする | proposed |
| [0091](0091-line-discipline-in-interrupt-context.md) | ラインディシプリンの入力は割り込みの中で固定のバッファに処理する | proposed |
| [0092](0092-init-duties-and-test-run-mode.md) | init はシェルを守り、起動引数で試験を動かして電源を切る | proposed |
| [0093](0093-shell-grammar-subset-and-job-control.md) | シェルは POSIX の文法の一部とジョブ制御から始める | proposed |
| [0100](0100-sleepable-context-token-and-lock-checks.md) | 眠ってよい文脈を型で表し、残りを検査で止める | proposed |
| [0101](0101-tlb-shootdown-by-broadcast-tlbi.md) | 他のコアの TLB の消去はブロードキャストの TLBI で行う | proposed |
| [0102](0102-no-kernel-preemption-and-ipi-kinds.md) | S1 はカーネルの中で横取りせず、IPI を 2 種類に限る | proposed |
| [0110](0110-network-stack-placement-and-threading.md) | ネットワークの層の置き場所と、受けた枠を処理する実行の流れ | proposed |
| [0111](0111-tcp-scope-and-timers.md) | TCP の範囲と時間の値 | proposed |
| [0120](0120-s1-hardening-baseline.md) | S1 の硬化の基準線を決める | proposed |
| [0121](0121-untrusted-input-parser-contract.md) | 信用しない入力の解析の crate は lint と上限の表で守る | proposed |
| [0122](0122-s1-credentials-and-file-permissions.md) | S1 は資格と権限の検査を持ち、利用者の切り替えは S2 にする | proposed |
| [0123](0123-kernel-csprng-seeded-from-virtio-rng.md) | カーネルの乱数は virtio-rng でシードを入れた ChaCha20 にする | proposed |
| [0130](0130-userland-runtime-crate-and-multicall-binary.md) | ユーザーランドのランタイムの crate と、1 つにまとめたコマンド | proposed |
| [0131](0131-musl-toolchain-for-c-test-tools.md) | C のテストツールを、固定した musl で静的にビルドする | proposed |
| [0132](0132-disk-image-manifest-and-reproducible-build.md) | ディスクイメージを一覧から再現できる形で作る | proposed |
| [0140](0140-kernel-log-ring-and-line-format.md) | ログのリングバッファの形とコンソールの行の書式 | proposed |
| [0141](0141-panic-handling-and-crash-record.md) | パニックの処理とクラッシュの記録の形式 | proposed |
| [0142](0142-kernel-counters-and-exposure.md) | カーネルの数の持ち方と表示方法 | proposed |
| [0150](0150-toolchain-pinning-and-reproducible-build.md) | ツールチェーンの固定と再現できるビルド | proposed |
| [0151](0151-release-artifacts-and-versioning.md) | リリースの成果物とバージョンの付け方 | proposed |
| [0152](0152-launcher-signing-and-entitlements.md) | ランチャーの署名とエンタイトルメント | proposed |
| [0153](0153-target-configs-and-parity-checks.md) | 2 つの場の設定のファイルと差の検査 | proposed |
| [0160](0160-conformance-suites-and-target-table.md) | 適合性テストの集合の役割と、関数ごとの対象の表 | proposed |
| [0161](0161-differential-testing-and-explained-diffs.md) | Linux との差分テストの場と、「説明のある差」の表 | proposed |
| [0162](0162-power-failure-injection-model-and-oracle.md) | 電源断の注入の、壊れたイメージの作り方と判定 | proposed |
| [0163](0163-test-result-protocol-and-exit-codes.md) | 試験結果をコンソールの行で渡し、終了コードに変換する | proposed |
| [0164](0164-syscall-fuzzing-harness-and-oracles.md) | システムコールのファジングのツールと判定 | proposed |
| [0170](0170-measurement-method-and-result-format.md) | 性能の計測方法と、結果の形式 | proposed |
| [0171](0171-s1-resource-limits-defaults.md) | S1 のリソース上限の既定値を 1 つの表にまとめる | proposed |
<!-- adr-index:end -->
