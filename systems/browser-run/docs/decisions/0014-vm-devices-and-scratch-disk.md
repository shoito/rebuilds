---
status: proposed
date: 2026-12-23
---

# ADR-0014: VM の装置を最小構成に固定し、書き込みの層は VM ごとの鍵で暗号化する

## Context

[ADR-0002](0002-microvm-isolation-and-threat-model.md) は、VM の隔離をテナントの境界にした。壁の強さは、VM に表示する装置の数と、ホストの設定で決まる。何を付けるかを実装の前に固定する。

- Firecracker の文書は、jailer を使うこと、VM ごとに別の uid・gid とネットワーク名前空間を割り当てること、既定の seccomp を外さないこと、SMT・KSM・swap を切ること、シリアルの装置を本番で使わないことを勧めている（[prod-host-setup](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md)、確認日 2026-12-23）。
- `m7i.metal-24xl` は EBS だけで、サーバーに付いた保存の装置を持たない（[AWS の M7i の表](https://aws.amazon.com/ec2/instance-types/m7i/)、確認日 2026-12-23）。書き込みの層をどこに置くかを決める必要がある。
- 1 台に 150 を置く計算は、メモリの貸しすぎをしない前提である（[architecture/README.md](../architecture/README.md) の 2 節）。

## Options

1. **装置を 4 つに固定する。書き込みの層は EBS の上の暗号化したファイル**
2. 書き込みの層を、ホストのメモリ（tmpfs）に置く
3. 装置を用途ごとに選べるようにする（メモリの回収、メタデータ、GPU）

## Decision

1 を採用する。

| 装置 | 使う | 中身 |
| --- | --- | --- |
| ルートのディスク（virtio-block） | する | 読み取り専用。OS・Chromium・フォント。全部の VM で共有する |
| 書き込みのディスク（virtio-block） | する | 3 GiB。VM ごとに作り、VM ごとの鍵で暗号化する。うち 1 GiB がダウンロードの場所 |
| ネットワーク（virtio-net） | する | 1 つ。先は [ADR-0015](0015-vm-network-without-routing.md) |
| vsock | する | 1 つ。使い方は [ADR-0016](0016-vsock-host-initiated-only.md) |
| シリアル、MMDS、メモリの回収（balloon）、GPU、装置の受け渡し、入れ子の仮想化 | しない | 必要なら、ADR を書いてから追加する |

- 鍵は `host-agent` がメモリの中で作り、どこにも書かない。壊すときは、鍵を先に捨てる（[ADR-0003](0003-single-use-vms-and-warm-pool.md)）。
- メモリは 2 GiB を固定で割り当て、貸しすぎをしない。足りなくなったページは、VM の中で Chromium が落ちる。ほかの VM には及ばない。
- CPU は、cgroup で最大 2 vCPU 分、重みは全部の VM で同じにする。ディスクとネットワークの速さも VM ごとに上限を置く。
- VM の設定は、1 つの型（`VmSpec`）からだけ作る。型にない項目は渡せない。

### 採用しなかった理由

- 2 は、150 × 3 GiB ＝ 450 GiB で、ホストの余り 44 GiB に入らない。
- 3 は、組み合わせごとに隔離の試験が必要である。速さや便利さのための 1 項目が壁の形を変える。

## Consequences

- 良くなること：VM の形が 1 つなので、`breakout-suite` が確認する対象も 1 つで済む。
- 引き受けるコスト：
  - EBS の容量と速さが、1 台の数を決める新しい制約になる。1 台 600 GiB と置く（仮定）。費用モデルには分けて載っていない。
  - 2 GiB を超えるページは開けない。

## Confirmation

- 動いている Firecracker の設定を API から読み、`VmSpec` と比べる試験を、PR と、ホストの起動のたびに行う。
- `microvm-density-poc` に、150 の VM が同時に書き込むときの EBS の待ちを入れる。
- 壊した後のファイルから、事前に書いた目印が読めないことを確認する。
