---
status: proposed
date: 2026-12-19
---

# ADR-0153: 2 つの場の設定のファイルと差の検査

## Context

ADR-0004 は、2 つの場（Virtualization.framework と QEMU の `virt`）の設定を `targets/vz.toml`・`targets/qemu.toml` に書き、既知の差を delivery の領域の表に書くと決めた。CPU の型の選定もこの領域に任せた。

設定の誤りは、約束を何も知らせずに壊す。Virtualization.framework のディスクの同期方式が `full` でなければ、永続ストレージまで届かない。QEMU の `cache=unsafe` はゲストのフラッシュを無視する（[devices-and-drivers.md](../architecture/devices-and-drivers.md) の 3 節）。QEMU の virtio の PCI の装置が古い形も出すかは確認できていない（未検証）。QEMU の `-cpu max` の機能は QEMU のバージョンで変わる（[QEMU の virt の文書](https://www.qemu.org/docs/master/system/arm/virt.html)、2026-12-19 に確認）。

## Options

1. **設定は 2 つのファイルだけに書き、CI が決めた項目（同期の方式、キャッシュ、装置の一覧、古い形を切る、装置の置き場所）を検査する。QEMU のバージョンを固定し、TCG では `-cpu max`。差は 1 つの表に書く。**
2. **ランチャーと QEMU のラッパーの中に、場ごとの設定を直接書く。**
3. **QEMU の CPU の型を、名前の付いた型（特定のコアの型）に固定する。**

## Decision

1 を採用する。

- **ファイル**：`targets/vz.toml`・`targets/qemu.toml`。項目は CPU の数、メモリ、装置、ディスクの設定、起動引数、時間の上限。ランチャーと QEMU のラッパーはこのファイルと引数の上書きだけを読む。
- **CI の検査**（PR ごと）：
  - CPU の数、メモリ、起動引数が 2 つのファイルで同じ。
  - `vz.toml` のディスクの同期方式が `full`。
  - `qemu.toml` のディスクのキャッシュが `unsafe` でない。
  - `qemu.toml` の全部の virtio の装置に `disable-legacy=on`。
  - `qemu.toml` に PCIe のルートポートがない（装置はバス 0。ADR-0080）。
  - 手元の Mac のディレクトリを共有する装置がない（AGENTS.md の試験のデータの規則）。
- **CPU の型**：QEMU のバージョンを固定し、TCG では `-cpu max`、KVM が使えるなら `-cpu host`。カーネルは起動の記録に CPU の ID レジスタの値を出し、差の表と照合する。
- **差の表**：[delivery.md](../architecture/delivery.md) の 7.2 節を正とする。未検証の欄は `vz-devicetree-poc` と `ci-qemu-parity-poc` で埋める。カーネルは差をデバイスツリーと ID レジスタから読み、場の名前で分岐しない。

他の案を採用しなかった理由：

- 2 は、ファイルが減るが、設定が 2 つのプログラム（Swift と QEMU のラッパー）に散らばり、比べられない。
- 3 は、QEMU のバージョンを上げても CPU の機能が変わらないが、Apple Silicon の機能（PAN など）を持つ名前の型を選ぶ根拠がない。QEMU のバージョンを固定すれば `-cpu max` も変わらない。

## Consequences

- 良くなること：
  - `fsync` の約束を壊す設定が、PR の段階で落ちる。
  - 2 つの場の差が 1 つの表とファイルの比較で見える。
- 引き受けるコスト：
  - QEMU のバージョンを上げると `-cpu max` の機能が変わる。固定の PR で夜ごとのすべてを通す（ADR-0150）。
  - Virtualization.framework の設定の項目が増えたら（macOS の更新）、検査の項目を追加する。

## Confirmation

- DT-DEL-003（設定の検査）を、壊した設定のファイルで検査ツールが失敗することで確認する。
- `ci-qemu-parity-poc` で、2 つの場のデバイスツリーと ID レジスタを並べ、差の表のすべての行を埋める。
