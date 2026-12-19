---
status: proposed
date: 2026-12-19
---

# ADR-0004: 手元は Virtualization.framework、CI は QEMU の 2 つの場で動かす

## Context

開発の主な場は、MacBook Pro の Virtualization.framework である（ユーザーの決定、2026-12-19）。一方、GitHub の Apple Silicon の macOS の実行環境は、それ自体が VM で、入れ子の仮想化ができず、Virtualization.framework で VM を起動できない（[intent.md](../intent.md) の出典）。エージェントの確認ループと、PR ごとの試験は、CI で動かす必要がある。

QEMU の `virt` マシンは、Linux の実行環境で動き、GICv3、汎用タイマー、PSCI、PCI の上の virtio を真似られる。CI の実行環境で KVM を使えなければ、命令をエミュレートする方式（TCG）になり、遅くなる。

## Options

1. **CI は QEMU の `virt` で、手元の Virtualization.framework と同じ装置の形にそろえる。リリースの前に、Virtualization.framework で同じ試験を動かす。**
2. **CI も Apple Silicon の Mac で動かす（自前の実行環境）。**
3. **QEMU だけで開発し、Virtualization.framework は使わない。**

## Decision

1 を採用する。

- **同じイメージ**：CI と手元で、同じカーネルのイメージ、同じディスクのイメージを使う。場ごとに別のビルドを作らない。
- **QEMU の設定をそろえる**：`-M virt,gic-version=3`、`-cpu` は Apple Silicon で使う機能に近いものを選ぶ（選定は delivery の領域）、装置は PCI の上の virtio だけ（`virtio-blk-pci`、`virtio-serial-pci` と `virtconsole`、`virtio-rng-pci`）、PL011 は使わない。設定は 1 つのファイル（`targets/qemu.toml`）に書き、Virtualization.framework の設定（`targets/vz.toml`）と、CPU の数、メモリ、装置の一覧を並べて比べる。
- **差の管理**：2 つの場の既知の差（デバイスツリーの中身、割り込みの番号、時計、エミュレーションの速さ）を delivery の領域の表に書く。カーネルは差をデバイスツリーから読み、場の名前で分岐しない。
- **CI の試験**：PR ごとに、ホストの試験（ハードウェアに依存しない crate）、QEMU での起動とシステムコールの試験、適合の試験の速い部分を動かす。夜ごとに、適合の試験の全部、差分の試験、電源断の注入の試験、長い負荷の試験を動かす（ADR-0010）。
- **リリースの前の試験**：リリース（イメージのバージョンを付ける）の前に、手元の MacBook Pro の Virtualization.framework で、起動の試験、適合の試験の全部、起動の時間の計測を動かし、結果をリリースの記録に添える（runbooks の deploy-and-rollback）。
- **時間の扱い**：エミュレーションでは時間の進みが不規則になる。試験は実時間の長さに頼らず、イベントの順序で判定する。時間に頼る試験（タイマー、`nanosleep`）は、許す幅を場ごとに決める。

他の案を退けた理由：

- 2 は、Virtualization.framework で毎回確かめられる。しかし、自前の実行環境の保守と費用がかかる。入れ子の仮想化ができる環境（新しい Mac の上の VM）の要件も確かめられていない。S2 で、リリースの前の試験を自動にするときに、改めて検討する。
- 3 は、ユーザーが決めた開発の場（MacBook Pro の Virtualization.framework）と合わない。また、Virtualization.framework に固有の起動の失敗を見つけられない。

## Consequences

- 良くなること：
  - PR ごとの試験が、ふつうの Linux の実行環境で動く。
  - 2 つの場で動くことが、装置の決め打ちを防ぐ。
- 引き受けるコスト：
  - Virtualization.framework でしか起きない不具合を、リリースの前まで見つけられないことがある。見つけたら、QEMU で再現する試験を足す。
  - エミュレーションは遅い。CI の 10 分の上限（NFR-010）に収まるよう、試験を速い部分と夜ごとの部分に分ける。

## Confirmation

- `ci-qemu-parity-poc` で、2 つの場のデバイスツリーと装置の一覧を並べ、差の表を作る。
- リリースの記録に、Virtualization.framework での試験の結果がないリリースを作らない（runbooks の deploy-and-rollback の確認の項目）。
