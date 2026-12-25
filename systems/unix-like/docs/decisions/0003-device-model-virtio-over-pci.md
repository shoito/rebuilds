---
status: proposed
date: 2026-12-19
---

# ADR-0003: 装置は PCI の上の virtio に限り、デバイスツリーから見つける

## Context

Virtualization.framework の VM がゲストに見せる装置は、第三者の報告では次のとおりである（[intent.md](../intent.md) の出典。未検証）。

- 割り込みコントローラは GICv3、タイマーは Arm の汎用タイマー（仮想タイマー）、電源とセカンダリコアの起動は PSCI（HVC で呼ぶ）。
- 装置は PCI（ECAM）の上の virtio 1.x。コンソール、ブロック、ネットワーク、乱数、メモリのバルーン、ソケット（vsock）、ファイルの共有などがある。
- UART（シリアルの装置）はない。最初のコンソールも virtio のコンソールになる。
- PL031（時計）と PL061（GPIO。電源を切る合図に使われる）がある。

QEMU の `virt` は、GICv3、汎用タイマー、PSCI、PCI の上の virtio に加えて、PL011（UART）を持つ。2 つの場で同じカーネルを動かすには、共通の部分（GICv3、汎用タイマー、PSCI、PCI の上の virtio）だけに頼るのがよい（ADR-0004）。

## Options

1. **装置は PCI の上の virtio に限り、デバイスツリーから見つける。コンソールも virtio にする。**
2. **QEMU では PL011 を最初のコンソールにし、Virtualization.framework では virtio のコンソールにする。**
3. **virtio の MMIO の形（PCI を使わない）も最初から対応する。**

## Decision

1 を採用する。

- **見つけ方**：割り込みコントローラ、タイマー、PSCI、PCI のホストブリッジ（`pci-host-ecam-generic`）、時計と GPIO は、デバイスツリーの `compatible` で見つける。PCI の装置は、ECAM のウィンドウを通して列挙し、virtio の装置の番号で種類を見分ける。
- **S1 のドライバ**：virtio のコンソール（`virtio-console`）、ブロック（`virtio-blk`）、乱数（`virtio-rng`）。S2 でネットワーク（`virtio-net`）、ファイルの共有（`virtio-fs`）を追加する。
- **最初のコンソール**：virtio のコンソールを、割り込みが使えるようになる前から、ポーリング（ポーリング）で使えるようにする。それより前（デバイスツリーの解析の前）の出力は、メモリ内のリングにため、コンソールが使えるようになったら流す。クラッシュの記録にもこのリングを使う（observability の領域）。
- **電源を切る**：PSCI の `SYSTEM_OFF` を先に試し、効かない場の分は、デバイスツリーにある方法（GPIO など）を boot-and-platform の領域で決める。試験の終わりの電源の切断（ADR-0012）に使う。
- **ドライバの形**：virtio の共通の部分（装置の初期化の手順、仮想キュー、機能の交渉）を 1 つのモジュールにし、装置ごとのドライバはその上に置く。仮想キューの記述子の検査（大きさ、範囲）は共通の部分で行う。
- QEMU では、PL011 を使わず、`virtio-serial-pci` と `virtconsole` で同じ形にする（ADR-0004）。PL011 のドライバは作らない。

他の案を採用しなかった理由：

- 2 は、QEMU での最初の出力が楽になる。しかし、2 つの場で起動の経路が分かれ、Virtualization.framework でしか起きない起動の失敗を CI で見つけられない。
- 3 は、Firecracker などの別の VM に広げるときに必要だが、S1〜S3 の場（Virtualization.framework と QEMU）は PCI で足りる。必要になったら、共通の部分の下に MMIO の輸送の層を追加できる形にしておく。

## Consequences

- 良くなること：
  - 2 つの場で、同じドライバ、同じ起動の経路を通る。
  - 装置のアドレスを決め打ちしないので、VM のバージョンで装置の配置が変わっても動く。
- 引き受けるコスト：
  - 最初の出力が出るまでに、デバイスツリーの解析、PCI の列挙、virtio の初期化が必要である。それより前に止まると、何も見えない。メモリ内のリングと、QEMU の gdb の接続で調べる（runbooks の kernel-panic-triage）。
  - 第三者の報告の装置の形が違っていたら、この ADR を直す。`vz-devicetree-poc` で確認する。

## Confirmation

- `vz-devicetree-poc` で、Virtualization.framework の VM のデバイスツリーを書き出し、この ADR の前提（GICv3、PSCI、PCI の ECAM、UART がない）と照合する。結果を boot-and-platform の領域の「本家の仕様（確認したこと）」に書く。
- CI（QEMU）で、PL011 を設定に含めない構成で起動の試験を動かす。
