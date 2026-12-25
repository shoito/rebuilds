# PoP and network: Netskope

PoP（東京と大阪）の機器の構成、PoP の中の負荷の分散、`gslb`、drain、AS と IP のブロック、送信元 IP、回線と peering、DDoS の保護の設計。全体像は [README.md](README.md) にある。PoP をコロケーションの自前のサーバーに置くことは [ADR-0001](../decisions/0001-platform-and-stack.md)、トンネルと PoP の選び方と送信元 IP の方針は [ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md) で決めている。この文書は、それをサーバーの構成と分散（[ADR-0019](../decisions/0019-pop-node-layout-and-ecmp-drain.md)）、`gslb` の健康と候補（[ADR-0020](../decisions/0020-gslb-health-and-candidates.md)）、送信元 IP の選び方（[ADR-0021](../decisions/0021-egress-ip-pools-and-stickiness.md)）、回線と DDoS（[ADR-0022](../decisions/0022-transit-peering-and-ddos-defense.md)）に落とす。

## 1. 範囲

この領域が持つもの：

- PoP の機器の構成（処理のサーバー、HSM、経路の機器、管理ネットワーク）
- PoP の中の負荷の分散（ECMP）と、サーバーと PoP の drain
- `gslb` の健康の判定と候補の返し方
- AS 番号と IP のブロックの割り振り、経路の広告
- 送信元 IP（共用と専用）の選び方
- 回線と peering、DDoS の保護
- エニーキャストの入口（S3。方針だけ）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 台数とラックの数、回線の帯域の見積もり、費用 | [capacity.md](capacity.md) |
| クライアントの PoP の選び方と切り替えの時間 | [steering-and-client.md](steering-and-client.md) |
| PoP の停止時の決定表の行 | [availability-and-failure-modes.md](availability-and-failure-modes.md) |
| HSM の鍵の作り方とコピー、リーフ証明書 | tls-interception |
| PoP と AWS の専用線、コントロールプレーンのネットワーク、DR | infrastructure |
| PoP への段階的なリリース方法（デプロイ） | delivery |
| 機器の構成の管理（Ansible）と変更の承認の流れ | infrastructure、delivery |
| 電気通信事業法の該当性（法務の L1） | regulatory-compliance-japan |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001 | PoP の中でフローの処理を 1 つのサーバーに閉じ、サーバー間で本文を渡さない |
| NFR-004 | 1 つの PoP 月間 99.9%。データプレーン（どれかの PoP）月間 99.99% |
| NFR-005 | `gslb` が停止した PoP を候補から外し、drain で新しいフローを移す |
| NFR-007 | 専用送信元 IP を別のテナントに使わない |
| NFR-013 | あるテナントへの接続の洪水が、テナントの上限で止まる（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） |

この領域の要件（ID は `REQ-POP-*`）：

| ID | 要件 |
| --- | --- |
| REQ-POP-001 | どの処理のサーバーも同じ構成で、1 つのフローの処理を 1 つのサーバーの中で終える |
| REQ-POP-002 | サーバーの drain で、10 分以内に終わるフローを切らない。サーバー 1 台の故障で、他のサーバーのフローを切らない |
| REQ-POP-003 | `gslb` は、候補が空になる応答を返さない |
| REQ-POP-004 | 同じ利用者の通信は、同じ PoP にいる間、同じ送信元 IP から出る |
| REQ-POP-005 | 各 PoP は自分の入口の IP の範囲だけを広告し、経路の広告は RPKI の ROA と一致する |
| REQ-POP-006 | トンネルの入口は、端末証明書の相互 TLS が通るまで、フローと判定の処理をしない |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| ネットワークの大きさと機能 | 120 以上のデータセンター・80 以上の地域。どのデータセンターも全機能を持つ。bare metal の上の single-pass の処理 | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)（[README.md](README.md) の 1.4 節。2026-12-21） |
| 日本の場所 | 全機能のデータセンターの地図に TOKYO と OSAKA-KOBE | 同上 |
| GSLB | 送信元の IP の位置から近いデータセンターを既定で 10 返す | [Netskope Client Network Configuration](https://docs.netskope.com/en/netskope-client-network-configuration)（2026-12-21） |
| 専用送信元 IP | データセンターごとに顧客専用の IP を割り当てる。ライセンスが要り、既定では有効でない。全データセンターで 2 つずつ割り当てた例がある | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)、[Dedicated Egress IP のデータシート（2024-11）](https://www.netskope.com/wp-content/uploads/2023/01/2024-11-Dedicated-Egress-IPs-DS-617-5.pdf)（統合でデータシートの本文を確認した：テナントに固有の固定の IP、日本を含む地域ごとのライセンス。データセンターあたりの数は本文になく、ライセンスと 2 つずつの例は[コミュニティの投稿](https://community.netskope.com/tenant-administration-102/considerations-when-enabling-deip-7891)で**未検証**。2026-12-21） |
| peering | 公開と非公開の peering を持つ | [NewEdge のデータシート（2025-03）](https://www.netskope.com/wp-content/uploads/2022/12/2025-03-NewEdge-DS-333-11.pdf)（検索結果の要約で確認した。peering の数は**未検証**。2026-12-21） |
| 顧客の拠点との接続 | NewEdge Express Connect は BGP で主と従の経路を決める | [NewEdge Express Connect](https://docs.netskope.com/en/newedge-express-connect)（検索結果の要約で確認した。2026-12-21） |
| 可用性と遅れの SLA | 公開ページに、インラインのサービスの可用性 99.999%、処理の遅れが復号したトランザクション 50ms 未満・復号しないトランザクション 10ms 未満（月の 95 パーセンタイル）の SLA の記述がある | [NewEdge のページ](https://www.netskope.com/netskope-one/newedge)、[2021-09 の発表](https://www.netskope.com/press-releases/netskope-sets-new-industry-benchmarks-for-cloud-security-performance)（検索結果の要約で確認した。ページの本文は取り出せず、契約の文書は**未検証**。2026-12-21） |
| PoP の中の構成、負荷の分散、DDoS の保護の方式、エニーキャスト | 公式資料で確認できなかった | **未検証**（2026-12-21） |

- 可用性と遅れの SLA の値は、統合（2026-12-21）で [README.md](README.md) の 1.4 節にもこの記述を書き、値は**未検証**のままにした（ページの本文を取り出せなかった）。本システムの目標（NFR-001 の p99 20ms、NFR-004 の 99.99%）は変えない。

## 4. 設計

### 4.1 PoP の構成

1 つの PoP の機器の構成。台数は [capacity.md](capacity.md) の 5 節（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)）で決める。

```mermaid
flowchart TB
    tr1["回線の事業者 A<br/>100 Gbps"]
    tr2["回線の事業者 B<br/>100 Gbps"]
    ix["IX<br/>peering"]
    scrub["外のスクラビングサービス<br/>攻撃の時だけ"]
    rt["経路の機器 ×2<br/>BGP、ECMP、ACL"]
    nodes["pop-node ×10<br/>tunnel-gw、inline-proxy、scan-broker<br/>pop-agent、log-spool"]
    ks["key-node ×2<br/>pop-keyservice"]
    hsm["HSM ×2<br/>テナントの CA の鍵"]
    mgmt["管理ネットワーク<br/>構成、計測、バンドルの取得"]
    dx["専用線<br/>AWS 東京"]

    tr1 --> rt
    tr2 --> rt
    ix --> rt
    scrub -.-> rt
    rt --> nodes
    nodes --> ks
    ks --> hsm
    nodes --> mgmt
    mgmt --> dx
```

| 機器 | 役割 | 決定 |
| --- | --- | --- |
| `pop-node` | データプレーンの部品をすべて同じサーバーで動かす。1 つのフローは 1 つのサーバーで終わる（REQ-POP-001） | [ADR-0019](../decisions/0019-pop-node-layout-and-ecmp-drain.md) |
| `key-node` | `pop-keyservice`（リーフ証明書の作成と 2 段目のキャッシュ）を動かす小さなサーバー 2 台。管理ネットワークと HSM のネットワークにだけつなぐ | ADR-0019、[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) |
| HSM | テナントの CA の鍵。PoP ごとに 2 台で、HSM の機能でコピーする | [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) |
| 経路の機器 | 回線と IX の終端、BGP、ECMP（resilient hashing）、入口の ACL、送信のポートの範囲での振り分け | ADR-0019、[ADR-0021](../decisions/0021-egress-ip-pools-and-stickiness.md)、[ADR-0022](../decisions/0022-transit-peering-and-ddos-defense.md) |
| 管理ネットワーク | 機器の構成、計測、`pop-agent` のバンドルの取得（コントロールプレーンから。応答がなければ、ほかのサーバーから）、`log-spool` の送信。利用者の通信用ネットワークと分ける | ADR-0019 |

- `pop-node` の中の部品は、プロセスごとに CPU とメモリの上限（cgroup）を持つ。提供者の検査の SDK は別のプロセスで、ネットワークを持たない（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)）。
- リーフ証明書のキャッシュは 2 段で、1 段目は各 `pop-node` の `inline-proxy`、2 段目は `pop-keyservice` が持つ（[tls-interception.md](tls-interception.md)、ADR-0029）。

### 4.2 IP のブロックと経路の広告

自前の AS 番号と IPv4 の /22（1,024 個）を取る前提で割り振る。取得の手続きと、IPv6 の扱いは `asn-and-ip-block` で決める（**未検証**）。

| 範囲 | 大きさ | 用途 | 広告 |
| --- | --- | --- | --- |
| 東京の /24 | 256 | 入口の IP（/27：トンネル、明示型プロキシ、`gslb`、ポータルの検出）、共用の送信（/26）、専用送信（/26）、予備 | 東京だけから |
| 大阪の /24 | 256 | 同上 | 大阪だけから |
| 予備の /24 ×2 | 512 | PoP の追加（S2）、スクラビングサービスへの迂回の練習 | 広告しない |

- 各 PoP は、自分の /24 だけを、2 つの回線の事業者と IX へ広告する（REQ-POP-005）。他の PoP の範囲は広告しない。PoP の停止で、通信が経路の都合で別の PoP へ流れ込まない。切り替えはクライアントが行う（ADR-0003）。
- 入口の名前：`gateway-tokyo.<brand>.<domain>`、`gateway-osaka.<brand>.<domain>`、`proxy.<brand>.<domain>` とテナントごとの `proxy-<tenant>.<brand>.<domain>`・`pac-<tenant>.<brand>.<domain>`（どれも DNS で両方の PoP の明示型プロキシの入口の IP を返す。[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)）、`gslb.<brand>.<domain>`（同じ）。
- 専用送信の /26 は、PoP あたり 32 テナント分（2 つずつ）。S1 の 30 テナントがすべて選んでも足りる。
- 経路の広告は RPKI の ROA で署名し、広告の差分は ROA と合うことを機械で確認してから Ops の 2 人が承認する（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

### 4.3 PoP の中の分散と drain

各 `pop-node` は、入口の IP を、健康の確認が通る間だけ経路の機器へ BGP で広告する。経路の機器は ECMP で、接続の 5 つの組のハッシュでサーバーに振る。サーバーの数が変わっても他のサーバーの接続の振り先が変わらないよう、resilient hashing を使う（[ADR-0019](../decisions/0019-pop-node-layout-and-ecmp-drain.md)）。

サーバーの状態と遷移（DT-POP-002 が正本、図は要約）：

| 現在の状態 | 出来事 | 次の状態 | 動作 |
| --- | --- | --- | --- |
| `serving` | drain の指示（デプロイ、保守） | `draining` | 新しいフローに `GOAWAY`。入口の IP の広告は続ける |
| `serving` | 健康の確認が 3 秒失敗、BFD の消失 | `down` | 広告を取り下げる（経路の機器は 1 秒以内に外す） |
| `serving` | 過負荷（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)） | `shedding` | 新しいフローに `GOAWAY`。既存のフローは続ける |
| `shedding` | 過負荷が 30 秒続けて解けた | `serving` | |
| `draining` | フローが 0、または 10 分たった | `withdrawn` | 残りのフローを切り、広告を取り下げる |
| `withdrawn` | 作業が終わり、健康の確認が 60 秒続けて通り、規則と人の新しさを確認した（下） | `serving` | 広告を始める |
| `down` | 健康の確認が 60 秒続けて通り、規則と人の新しさを確認した（下） | `serving` | 広告を始める |

```mermaid
stateDiagram-v2
    [*] --> serving
    serving --> draining : drain の指示
    serving --> down : 健康の失敗
    serving --> shedding : 過負荷
    shedding --> serving : 30 秒解けた
    draining --> withdrawn : 流れ 0 か 10 分
    withdrawn --> serving : 60 秒健康、新しさを確認した
    down --> serving : 60 秒健康、新しさを確認した
```

- **戻る前に、規則と人の新しさを確認する。** `pop-agent` は、バンドルと ID の層の最新の連番を 1 回問い合わせ、新しいものがあれば適用してから、広告を始める。
  - 問い合わせる先は、まずコントロールプレーン。応答がなければ、同じ PoP のほかのサーバーと、もう一方の PoP のサーバー（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) の「配布」）。
  - どこからも応答がなければ、ローカルの最後のもので戻る（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。
  - ポリシーバンドルか ID の層がローカルにないサーバーは、取れるまで戻らない。

  > 2026-12-24 の注記：前は、健康の確認だけで戻った。管理者が規則を変える（社員が退職する）→ サーバー 1 が適用する → 休んでいたサーバー 2 が起動し、60 秒健康で接続を受け始める → 接続が届く、の順で、変える前の規則が戻り、退職した人が通った。ID の層を失ったサーバーでは、退職した人が「不明な利用者」として判定された。3 つの条件（戻る前に確認する、ほかのサーバーにも聞く、ID の層がなければ戻らない）は、1 つでも外すと壊れる（使い捨てのモデルで確認した）。

- **健康の確認は、`log-spool` がディスクに書けることも見る。** ただし、書けるサーバーが PoP の半分を切ったら、この項目は見ない（外れていたサーバーも戻る）。

  > 2026-12-24 の注記：この行を追加した。書けないサーバーは、検査せずに通してよい通信も止める（[availability-and-failure-modes.md](availability-and-failure-modes.md) の F22）。端末のトンネルは同じサーバーにつながったままなので、開き直しても通らなかった。半分の条件がないと、どのサーバーも書けない時にすべてが外れ、検査した通信まで止まった（どちらも使い捨てのモデルで確認した）。

- `GOAWAY` を受けたクライアントは、同じ入口の IP へ新しい接続を張り、ECMP で他のサーバーに届く（[steering-and-client.md](steering-and-client.md) の 4.3 節）。
- PoP の drain（`ops.pop_drain.<pop>`）は、全サーバーを `draining` にし、`gslb` が候補から外す。戻すのは 2 人の承認で、`gslb` の重みで段階に戻す（[runbooks/pop-failover.md](../runbooks/pop-failover.md)）。

### 4.4 gslb（DT-POP-001）

`gslb` は両方の PoP で動き、コントロールプレーンによらない（[ADR-0020](../decisions/0020-gslb-health-and-candidates.md)）。各 PoP の `gslb` は、2 秒ごとに両方の PoP の入口へ合成のフロー（監視用テナントの端末証明書）を開いて確認し、各 PoP の `pop-agent` からの自己申告（状態と容量の余裕）と合わせて決める。表が正本である。

| 外からの確認 | 自己申告 | drain | PoP の扱い |
| --- | --- | --- | --- |
| 3 回続けて失敗 | — | — | `down`：候補から外す |
| — | — | `ops.pop_drain.<pop>` が有効 | 候補から外す |
| 成功 | `degraded`、または余裕が 20 未満 | なし | 候補の後ろに回す |
| `down` の後、5 回続けて成功 | `ok` | なし | 戻す。先頭にする割合を 1 分ごとに 10%・50%・100% |
| 成功 | `ok`、余裕 20 以上 | なし | 位置の近い順（差 5ms 以内の判断はクライアント） |
| すべての PoP が上のどれかで外れる | — | — | 外さずに、最後に健康だった一覧を返す（REQ-POP-003） |

- 応答の有効期間は 5 分。クライアントは前回の一覧を持つ（ADR-0003）。
- 2 つの `gslb` の判定が食い違う（PoP の間のネットワークの分断）ときは、クライアントは届いた `gslb` の応答を使う。

### 4.5 送信元 IP

[ADR-0021](../decisions/0021-egress-ip-pools-and-stickiness.md) のとおり、PoP の範囲内で `(tenant_id, user_ref)` のハッシュで IP を選び、どのサーバーからでも同じ IP で出す。

| 種類 | 範囲 | 選び方 | 他のテナント |
| --- | --- | --- | --- |
| 共用 | PoP ごとに /26（64 個） | `(tenant_id, user_ref)` のハッシュ。利用者の分からない通信は端末の ID か送信元の IP | 共有する |
| 専用 | テナントごとに PoP あたり 2 つ（両方の PoP で 4 つ） | `user_ref` のハッシュで 2 つから | 使わない（DB の一意制約。ADR-0003） |

- どのサーバーからでも同じ IP で出すため、1 つの IP の送信元のポート（1024〜65535）をサーバーの数で分け、サーバー *i* は *i* 番目の範囲だけを使う。10 台なら 1 台あたり約 6,450 ポート。戻りの通信は、経路の機器が IP とポートの範囲でサーバーに振る。
- 1 つの IP と 1 つの送信先の組の同時接続が 2 万を超えたら、同じテナントの次の IP を使う（ポートの範囲は IP ごとに分けるので、10 台なら 1 台あたり約 6,450 の同時接続が 1 つの送信先への上限になる。[capacity.md](capacity.md) で確認する）。
- PoP を移れば IP も変わる。テナントは両方の PoP の範囲を SaaS の許可リストに入れる。変える 30 日前に通知する（ADR-0003）。

### 4.6 回線、peering、DDoS

[ADR-0022](../decisions/0022-transit-peering-and-ddos-defense.md) のとおり。

- 各 PoP は 2 つの回線の事業者に 100 Gbps のポートを 1 つずつ持ち、契約の帯域は 12.5 Gbps ずつ（PoP で 25 Gbps。[README.md](README.md) の 2.1 節）。1 つの事業者が止まっても、もう 1 つのメソッドで全体の最大を受ける（超えた分は従量）。
- 東京と大阪の IX に参加し、主な SaaS と通信事業者と peering する。peering で出せる通信は peering へ先に出す。
- DDoS の保護は層ごとに置く。

| 層 | 対策 | 置き場所 |
| --- | --- | --- |
| 帯域を埋める攻撃 | 契約の帯域の 80% を超え、攻撃の形と判定したら、その /24 を外のスクラビングサービスへ BGP で迂回 | 外のスクラビングサービス（選定は**未検証**） |
| 入口のポート以外 | 入口の IP への UDP/443・TCP/443・TCP/8080 以外を落とす | 経路の機器の ACL |
| 接続の洪水 | 送信元の IP ごとの新しい接続のレート制限（QUIC の Retry、TCP の SYN cookie） | `tunnel-gw` |
| 証明書のない流れ | 相互 TLS が通るまで、フローと判定をしない（REQ-POP-006） | `tunnel-gw` |
| 明示型プロキシ | 認証前は IdP への転送だけを返す。送信元の IP ごとのレート制限 | `tunnel-gw` |
| あるテナントへの集中 | テナントのリソース上限 | `inline-proxy`（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） |

- 自動の迂回は 1 つの /24 だけを対象にし、戻すのは当番が行う。

### 4.7 エニーキャスト（S3）

S3 で PoP が 15 に増える段階で、明示型プロキシと PAC の入口から、同じ IP を全 PoP から広告する形を検討する（ADR-0003）。トンネルの入口は、クライアントが遅れで選ぶので、エニーキャストにしない。S1 の割り振り（4.2 節）は、PoP ごとの /24 を広告する形で、エニーキャストの範囲は予備の /24 から取る。

### 4.8 例：東京のサーバー 1 台を夜のデプロイで drain する

平日 20:00（[runbooks/README.md](../runbooks/README.md) の 3.1 節の時間帯）に、東京の `pop-node-03` に新しいプロキシのイメージを入れる。東京のサーバーは 10 台で、このとき東京の同時のフローは約 6,000（業務の後で少ない。**未検証**の見込み）、1 台あたり約 600。

```mermaid
sequenceDiagram
    participant D as デプロイのツール
    participant A as pop-agent（node-03）
    participant R as 経路の機器
    participant C as クライアント（600 台）
    participant N as 他の 9 台

    D->>A: drain（20:00:00）
    A->>C: 新しいフローに GOAWAY
    C->>R: 同じ入口へ新しい接続
    R->>N: ECMP で他の 9 台へ
    Note over A: 20:06 に残りの流れ 8（長い WebSocket）
    A->>R: 流れ 0 か 10 分（20:10:00）、広告を取り下げる
    D->>A: イメージを入れ替える（20:10〜20:14）
    A->>R: 健康 60 秒と連番の確認後に広告（20:15:00）
```

1. 20:00 の `GOAWAY` の後、600 台のクライアントは新しいフローを他の 9 台へ張る。9 台のフローは 1 台あたり約 600 → 約 667 に増える（各サーバーの上限内。[capacity.md](capacity.md) の 5.1 節）。
2. 既存のフローのうち、20:10 まで残った長いフロー（WebSocket の 8 本など）は、広告の取り下げで切れ、アプリが張り直す。REQ-POP-002 は「10 分以内に終わる流れ」を切らないことなので、この 8 本は数えない。
3. resilient hashing により、他の 9 台の既存のフローの振り先は変わらない（PROP-POP-001）。
4. 20:15 に `node-03` は広告を始めるが、ECMP は新しい接続だけを振るので、フローは徐々に戻る。次のサーバーの drain は、`node-03` の監視が 30 分緑になってから行う（[runbooks/README.md](../runbooks/README.md) の 3 節）。
5. 共用の送信元 IP は、利用者ごとに同じ IP のまま（ポートの範囲がサーバーごとに違うだけ。PROP-POP-003）なので、SaaS の再ログインは起きない。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| サーバー 1 台の故障 | 健康の確認 3 秒、BFD 1 秒 | 広告の取り下げ。そのサーバーのフローは切れ、クライアントが同じ入口に張り直す | 60 秒健康で、新しさを確認してから戻す（4.3 節） |
| サーバーの過負荷 | CPU・メモリ・フローの数（ADR-0064） | `shedding`。新しいフローを他のサーバーへ | 30 秒解けたら戻す |
| PoP の半分以上のサーバーが過負荷 | `pop-agent` | `gslb` に `degraded`。新しい端末を他の PoP へ | 解けたら `ok` |
| 回線の事業者 1 つの停止 | BGP のセッションの切断 | もう 1 つの事業者と IX で受ける | 事業者の復旧 |
| 両方の事業者の停止、PoP の外部のネットワークの分断 | `gslb` の外からの確認 | PoP を `down`、クライアントは次の PoP へ | [runbooks/pop-failover.md](../runbooks/pop-failover.md) |
| HSM 1 台の停止 | `pop-keyservice` の健康 | もう 1 台で作る | HSM の復旧（tls-interception） |
| HSM 2 台の停止 | 同上 | リーフ証明書のキャッシュで続け、キャッシュにない名前は DT-FAIL-001 の行 | 同上 |
| 帯域を埋める攻撃 | 契約の帯域の 80% と攻撃の形 | /24 をスクラビングサービスへ迂回 | 当番が戻す |
| 経路の広告の誤り | ROA との照合、監視用端末 | 広告の変更を戻す（2 人の承認） | `network-incident.md`（計画） |
| `gslb` の 1 つの停止 | 他の `gslb` | クライアントは届く `gslb` か前回の候補を使う | 復旧 |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| サーバーの drain の最長 | 10 分 | ADR-0019 |
| サーバーの故障の検出 | 健康の確認 3 秒、BFD 1 秒 | ADR-0019 |
| `gslb` の確認 | 2 秒ごと、3 回の失敗で `down`、5 回の成功で戻す | ADR-0020 |
| `gslb` の応答の有効期間 | 5 分 | ADR-0020 |
| 共用の送信元 IP | PoP ごとに 64 個 | ADR-0021 |
| 専用送信元 IP | テナントごとに PoP あたり 2 つ、PoP あたり 32 テナント分 | ADR-0003、4.2 節 |
| 1 つの IP と送信先の同時接続 | 2 万で次の IP へ | ADR-0021 |
| 回線 | 100 Gbps の口 ×2、契約 12.5 Gbps ×2 | ADR-0022 |

## 7. セキュリティ

- 管理ネットワークを利用者の通信用ネットワークと分ける。PoP の管理ネットワークに、AI エージェントの経路を作らない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 経路の機器と BGP の変更は Ops の 2 人の承認で適用し、ROA と照合する。
- HSM は PoP の中で、管理ネットワークからだけ操作できる。HSM の操作の役割は人の 2 人（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。
- 機器の盗難：PoP のサーバーの永続のディスクに置くテナントのシークレットは、テナントごとのデータキーで暗号化する（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- 送信元 IP の悪用（本システムの IP からの攻撃と見なされる）：テナントのリソース上限と、送信先ごとの同時接続の上限で抑え、送信元 IP のレピュテーションを監視する。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-POP-001 | 決定表 | 外からの確認の列 × 自己申告 × drain で、候補の扱いが 4.4 節の表のとおり |
| DT-POP-002 | 決定表 | サーバーの状態遷移が 4.3 節の表のとおり |
| PROP-POP-001 | 性質 | サーバーの追加・取り下げの任意の列で、取り下げていないサーバーの既存の接続の振り先が変わらない（resilient hashing のモデル） |
| PROP-POP-002 | 性質 | 任意の健康の列で、`gslb` の応答の候補が空にならない |
| PROP-POP-003 | 性質 | 同じ `(tenant_id, user_ref)` は、同じ PoP の中でどのサーバーからでも同じ送信元 IP。専用の IP は別のテナントに使わない |
| PROP-POP-004 | 性質 | サーバーの停止・復帰、ディスクの読めない ID の層、コントロールプレーンの停止、専用線の切断の任意の列で、サーバーは、つながる相手のどれより古い規則と人で接続を受け始めない。1 台に届いたバンドルと ID の差分は、コントロールプレーンが止まっていても、つながるすべてのサーバーに届く |

- 検証の PoP での試験：サーバーの drain（切れる流れ 0）、サーバーの電源断、回線 1 つの切断、HSM 1 台の停止、スクラビングサービスへの迂回とロールバック（四半期ごと）。
- 負荷試験は [capacity.md](capacity.md) の 9 節（LT-4 の接続の洪水）。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E2 | `pop-cost-poc` | 機器、回線、スクラビングサービス、HSM の見積もり |
| E2 | `asn-and-ip-block` | AS 番号、IPv4 の /22、IPv6、ROA（4.2 節） |
| E2 | `pop-hardware-baseline` | `pop-node` の構成、経路の機器の ECMP（resilient hashing）とポートの範囲での振り分けの確認（ADR-0019、ADR-0021） |
| E2 | `pop-node-drain` | サーバーの状態（DT-POP-002）、`GOAWAY`、広告の取り下げ（**新しい候補**） |
| E2 | `pop-transit-and-peering` | 回線 2 つ、IX、peering |
| E2 | `ddos-defense` | ACL、接続のレート制限、スクラビングサービスの契約と迂回の訓練（ADR-0022。**新しい候補**） |
| E2 | `direct-connect` | 専用線（infrastructure と一緒に） |
| E2 | `gslb-service` | DT-POP-001、外からの確認、自己申告（ADR-0020） |
| E2 | `egress-ip-pools` | 共用と専用、ハッシュ、ポートの範囲、一意制約（ADR-0021） |

## 10. 未解決の問い

- 経路の機器が、resilient hashing と、IP とポートの範囲での振り分けを両方できるか（`pop-hardware-baseline`。**未検証**）。
- 外のスクラビングサービスの選定と、洗浄の場所が日本国外になる場合の扱い。
- IPv6 の入口と送信を S1 で持つか。
- `inline-proxy` から 2 つの `pop-keyservice` への振り分け → `(tenant_id, SAN の組のハッシュ)` のハッシュで確定した（2026-12-23。DOC-049。[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md)、[capacity.md](capacity.md) の 5.2 節）。

### 未決の問い（intent へ）

- **法務（L1 に含める）**：テナント専用送信元 IP を持つことと、スクラビングサービスへの迂回で通信が日本国外の設備を通ることが、電気通信事業の該当性と、越境（L4）の整理に影響するか。
- **決定（P10。2026-12-23 に PM が決定）**：専用送信元 IP を、S1 で有料の設定として売る（ADR-0003）。/26（PoP あたり 32 テナント分）で、S1 の想定の 30 テナントに足りる。L1 の結論で見直す。

## 11. quality.md・runbooks・data-model への項目

**報告する食い違いの候補**

- [README.md](README.md) の 1.4 節（「遅れと可用性の SLA の値」を**未検証**）と、この文書の 3 節（検索結果の要約で 99.999% と 50ms・10ms の記述を見つけた）。統合で README の 1.4 節をこの文書の 3 節と同じ書き方に揃えた（値は**未検証**）。

**quality.md**

- 2.2.2 節に、PoP とネットワーク（E2）の ID として DT-POP-001・002、PROP-POP-001〜003 を足す。
- 検証の PoP での試験（サーバーの drain、電源断、回線の切断、迂回）を 2.2 節の表に足す。

**runbooks**

- `network-incident.md`（計画のもの）に、回線の事業者 1 つの停止、経路の広告の誤り、スクラビングサービスへの迂回とロールバックの手順を入れる。
- [pop-failover.md](../runbooks/pop-failover.md) の「対処」に、サーバーの `shedding` が PoP の半分を超えたときに `gslb` が `degraded` にすることの確認を追加する。
- 定期作業：スクラビングサービスへの迂回の訓練（四半期ごと、Ops）、ROA と広告の照合（毎週、Ops）、送信元 IP のレピュテーションの確認（毎週、Ops）。
- SLI の候補：サーバーごとのフローの偏り、`gslb` の外からの確認の成功率、送信元 IP の送信先ごとの同時接続。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `pops` | `pop_id`（`tokyo`・`osaka`）、`ingress_prefix`、`state`（`ok`・`degraded`・`draining`・`down`）、`updated_at` |
| `pop_machines`（security の `pop_machines`、delivery の `machine_images` と 1 つの表にした。[data-model.md](data-model.md) の 7 節の N4） | `pop_id`、`machine_id`、`serving_state`（DT-POP-002）、`egress_port_slot`、A と B の区画のイメージ、`updated_at` |
| `egress_ip_pools` | `pop_id`、`ip`、`kind`（`shared`・`dedicated`）、`tenant_id`（専用のときだけ。`ip` で一意） |
| `egress_ip_notices` | `tenant_id`、`change`、`effective_at`（30 日前の通知） |
| `bgp_changes` | `change_id`、`diff`、`roa_checked`、`approved_by`（2 人）、`applied_at` |
