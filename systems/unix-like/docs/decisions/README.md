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
| [0006](0006-virtual-memory-layout-and-cow.md) | 4 KiB の粒度で、上位をカーネル、下位をユーザーの空間にする | proposed |
| [0007](0007-process-model-and-scheduler.md) | プロセスは 1 本の実行の流れで始め、全体の待ち行列で割り当てる | proposed |
| [0008](0008-own-filesystem-with-metadata-journal.md) | 自前のファイルシステムを、メタデータのジャーナルで守る | proposed |
| [0009](0009-locking-rules-and-lock-order.md) | ロックは 2 種類にし、順序を 1 つの表で決めて検査する | proposed |
| [0010](0010-verification-strategy.md) | 正しさを適合の試験、Linux との差分、電源断の注入で確かめる | proposed |
| [0011](0011-user-memory-access-boundary.md) | ユーザーのメモリは 1 つの型と関数を通してだけ読み書きする | proposed |
| [0012](0012-host-launcher-on-virtualization-framework.md) | Mac の上の起動器を Swift で作り、エージェントが試験に使える形にする | proposed |
<!-- adr-index:end -->
