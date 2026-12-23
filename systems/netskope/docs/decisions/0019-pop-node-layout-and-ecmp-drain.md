---
status: proposed
date: 2026-12-21
---

# ADR-0019: PoP の機械は同じ構成にし、ECMP と経路の取り下げで分散と drain を行う

## Context

PoP の中の機器の構成と、PoP の中での負荷の分散を決める。

- S1 の 1 つの PoP は、全体の最大（25 Gbps、HTTP の取引 7 万件/秒、新しい TLS の接続 2 万件/秒、同時の流れ 約 4 万）を 1 つで受ける（[architecture/README.md](../architecture/README.md) の 2 節）。
- データプレーンの部品は `tunnel-gw`、`inline-proxy`、`pop-keyservice`、`scan-broker`、`pop-agent`、`log-spool`（ADR-0001）。HSM は別の機器。
- 本家は、どのデータセンターも全機能を持ち、bare metal の上で single-pass で処理する（[architecture/README.md](../architecture/README.md) の 1.4 節）。
- 機械の入れ替え（デプロイ、故障）のたびに、流れが切れると端末は張り直す。予定の作業では切らずに移したい（drain。[runbooks/README.md](../runbooks/README.md) の 3 節）。

## Options

構成：

1. **部品ごとに機械の組を分ける**（`tunnel-gw` の組、`inline-proxy` の組、検査の組）
2. **どの機械も同じ構成にし、HSM だけを別の機器にする**

分散：

- a. 専用の負荷分散の機器（L4 のロードバランサー）
- b. **経路の機器の ECMP。各機械が入口の IP（VIP）を BGP で広告し、取り下げで外れる**

## Decision

2 と b を採用する。

### 機械の構成

- 処理の機械（`pop-node`）は、どれも同じ構成にし、`tunnel-gw`・`inline-proxy`（葉の証明書の 1 段目のキャッシュを含む）・`scan-broker`（と提供者の SDK の別のプロセス）・`pop-agent`・`log-spool` を同じ機械で動かす。1 つの流れの処理は、1 つの機械の中で終わる（機械の間で本文を渡さない）。`tunnel-gw` と `inline-proxy` を同じ機械に置くことは [ADR-0023](0023-tunnel-gw-to-proxy-handoff.md) の条件でもある。
- `pop-keyservice`（葉の証明書の作成と 2 段目のキャッシュ。[ADR-0029](0029-leaf-certificate-cache-and-premint.md)）は、PoP に 2 つ置く（tls-interception の領域）。置き場所は、`pop-node` と別の小さな機械 2 台（`key-node`）にし、管理ネットワークと HSM のネットワークにだけつなぐ。葉の秘密鍵を作る部品を、インターネットから接続を受ける機械から分けるためである。
- HSM は、PoP ごとに 2 台（同じ鍵を HSM の機能で写す。[ADR-0005](0005-tls-interception-and-tenant-ca.md)、[ADR-0028](0028-hsm-layout-and-tenant-ca-lifecycle.md)）。`pop-keyservice` は、葉の証明書の作成を 2 台に振り分ける。
- 管理ネットワーク（機器の設定、計測、`pop-agent` のバンドルの取得）は、利用者の通信用ネットワークと分ける。制御の面への専用線（[ADR-0001](0001-platform-and-stack.md)）は管理ネットワークにつなぐ。
- 台数の決め方は [capacity.md](../architecture/capacity.md) の規則（[ADR-0073](0073-pop-sized-for-full-peak-with-n-plus-one.md)）に従う。

### 分散

- 入口の IP は 3 種類：トンネルの入口（`gateway-<pop>.<brand>.<domain>`）、明示のプロキシの入口（`proxy.<brand>.<domain>`）、`gslb` の入口。
- 各 `pop-node` は、入口の IP を、その機械の健康の確かめが通る間だけ、PoP の経路の機器へ BGP で広告する。経路の機器は ECMP で、接続の 5 つの組のハッシュで機械に振る。機械の数が変わっても他の機械の接続の振り先が変わらないように、ハッシュの再計算を抑える方式（resilient hashing）を使う。
- 送り出しは、各機械が自分の送り出しの IP の範囲から出す（[ADR-0021](0021-egress-ip-pools-and-stickiness.md)）。戻りの通信は、その範囲の経路で同じ機械に届く。

### drain

- 機械の drain：`pop-agent` が、その機械の新しい流れを断る（`GOAWAY`）。クライアントは同じ入口の IP へ新しい接続を張り、ECMP で他の機械に届く（取り下げの前でも、断られた接続は張り直される）。今の流れは最長 10 分残し、その後に入口の IP の広告を取り下げる。
- PoP の drain（`ops.pop_drain.<pop>`）：`gslb` がその PoP を候補から外し、全機械が `GOAWAY` を送る（[ADR-0003](0003-steering-tunnel-and-pop-selection.md)、[ADR-0020](0020-gslb-health-and-candidates.md)）。
- 機械の故障：健康の確かめが 3 秒失敗すれば、広告を取り下げる。経路の機器は BFD（双方向の転送の検出）で 1 秒以内に機械の消失を知る。

### 他の案を選ばなかった理由

- **1（部品ごとの組）**：流れの本文が機械の間を渡り、帯域と遅れが増える。部品ごとの容量を別々に見積もる必要があり、1 つの組の不足が PoP 全体を詰まらせる。
- **a（専用の負荷分散の機器）**：25 Gbps と同時 4 万の流れを受ける機器が、PoP あたり 2 台（冗長）要る。機器の故障と設定が新しい障害の元になる。QUIC の接続の扱いも機器に依る。

## Consequences

- 良くなること：
  - 機械の種類が 1 つで、予備の部品と手順が少ない。台数で容量を足せる。
  - drain と故障の扱いが、経路の広告という 1 つの仕組みで済む。
- 引き受けるコスト：
  - 機械の上で、検査の SDK とプロキシが CPU とメモリを取り合う。プロセスごとの上限（cgroup）を置く（[ADR-0009](0009-inspection-engines-boundary.md)）。
  - ECMP は流れの大きさを見ない。大きな流れが偏ると、1 台が詰まる。機械ごとの使用率を見張る。
  - 経路の機器の ECMP の幅（同時に振れる機械の数）が上限になる。S1 の台数（[capacity.md](../architecture/capacity.md)）は幅の中に入る。

## Confirmation

- 試験（検証の PoP）：機械 1 台の drain で、切れた流れ 0（10 分の中で終わる流れ）。機械 1 台の電源断で、他の機械の流れが切れない（resilient hashing の確かめ。PROP-POP-001）。
- 見張り：機械ごとの CPU・帯域・流れの数の偏り（observability の領域）。
