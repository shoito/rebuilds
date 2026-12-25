---
status: proposed
date: 2026-12-23
---

# ADR-0015: VM のネットワークには経路を作らず、ホストの中継のポート 1 つだけを見せる

## Context

[ADR-0006](0006-egress-proxy-and-ssrf.md) は、VM から届く先を `egress-proxy` だけにし、どのセッションの通信かを `host-agent` が付けると決めた。ホストの中でどう実現するかを決める。

Firecracker は、ネットワークの通信の選別をしない。ホスト側で規則を書く必要がある（[prod-host-setup](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md)、確認日 2026-12-23）。

## Options

1. **VM ごとのネットワーク名前空間に、中継のポート（`egress-relay`）だけを置く。経路を作らない**
2. ホストで転送（NAT）し、パケットの規則で `egress-proxy` だけを許す
3. VM からネットワークの装置を外し、vsock で `egress-proxy` への通信も運ぶ

## Decision

1 を採用する。

- VM ごとにネットワーク名前空間を作る。中にあるのは、VM のポートと、`egress-relay` が待つ 1 つの TCP の口だけ。外へ出る装置も、既定の経路もない。ホストの転送（`ip_forward`）は切る。
- `egress-relay` は `host-agent` の一部で、受けた TCP を、`egress-proxy` への mTLS の中の流れに詰め替える。流れには、割り当てのときに `session-service` から受け取った、署名付きのセッションの方針を付ける。形は [ADR-0050](0050-egress-channel-and-signed-session-policy.md)。VM から来た HTTP と `CONNECT` は、ホストでは解釈しない。読むのは、`egress-proxy` のレスポンスヘッダーだけである。
- 名前空間内のパケットの規則は、このエンドポイントへの TCP のほかをすべて落とす（UDP、ICMP、IPv6、ほかの宛先）。経路がないことと、規則の 2 重にする。
- 貸す前の VM のポートでは、`egress-relay` は受けない。セッションに割り当てた後にだけ開き、閉じる処理の始めに閉じる。
- `egress-proxy` に届かなければ、つながらないまま返す。別の経路を探さない。

### 採用しなかった理由

- 2 は、規則を 1 行間違えると、内部のネットワークへの経路が開く。1 では、規則を間違えても経路がない。
- 3 は、装置が 1 つ減る。ただし、CDP と外への通信が同じ装置を取り合い、大きなダウンロードが操作の遅れになる。保護の強さは 1 と大きく変わらない。`microvm-density-poc` で遅れの差が小さければ、見直す。

## Consequences

- 良くなること：
  - VM どうし、VM からホスト、VM からメタデータへの経路が、構成として存在しない。
  - どの VM も同じアドレスを使える。VM の中から、ホストの構成を推し量れない。
- 引き受けるコスト：
  - すべての通信が、ホストの利用者空間を 1 回通る。CPU の分は密度の計測に入れる。
  - VM の中のソフトは、プロキシを使えるものに限られる。

## Confirmation

- 経路の決定表（DT-ISO-001）の全行を、VM の root から確認する（`breakout-suite`、`egress-bypass`）。
- ホストの起動のときと 5 分ごとに、`ip_forward` と、名前空間内の装置の数を確認する。違えば、そのホストを `draining` にし（貸し出しには戻さない）、通知する。
