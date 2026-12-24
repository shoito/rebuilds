# Capacity: Netskope

負荷のモデル、PoP の部品ごとの必要量、常設の容量の規則、費用のモデルと単価、負荷の試験。全体の規模の段階と費用の式は [README.md](README.md) の 2 節、PoP の機器の構成は [pop-and-network.md](pop-and-network.md)、段階を上げる基準と制御の面の構成は infrastructure の領域にある。形は Coinbase の [capacity.md](../../../coinbase/docs/architecture/capacity.md) を引き継ぐ。

**ここの数値はすべて初期見積もりである。** 機械 1 台の性能は `proxy-throughput-poc`、HSM の性能は `tls-mint-poc`、単価は `pop-cost-poc`、通信の形は `traffic-profile-poc` で確かめ、結果で置き換える。確かめていないものは「未検証」と書く。

## 1. 範囲

- 持つもの：S1 の負荷のモデル（朝のピーク、大きな更新の配布、PoP の停止の時の張り直し、攻撃の通信）、PoP の部品ごとの必要量と台数、常設の容量の規則（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)）、データの増え方、月の費用の見積もり、負荷の試験の場面。
- 持たないもの：機器の構成と分散の仕組み（[pop-and-network.md](pop-and-network.md)）、段階を上げる基準と制御の面の構成（infrastructure）、テナントごとの資源の上限の値（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、tenant-isolation）、DLP の索引の大きさ（dlp の `dlp-index-poc`）、葉の証明書のキャッシュの持ち方（tls-interception）。

## 2. 要件

| 要件 | 内容 |
| --- | --- |
| NFR-001 | 足す遅れ p99 20ms・p50 3ms、TLS の握手の追加 p99 30ms（朝のピークの間も） |
| NFR-002 | 10 MiB 以下のアップロードの DLP p95 500ms、20 MiB で p99 2 秒 |
| NFR-004 | 1 つの PoP の停止でも、もう 1 つの PoP が全体を受ける |
| NFR-013 | 1 テナントの平常の 10 倍の負荷で、他のテナントの p99 の悪化 10% 以内 |
| [quality.md](../quality.md) の 2.2.1 節 H | 朝のピーク：25 Gbps、7 万件/秒、新しい TLS の接続 2 万件/秒、葉の作成 500 件/秒を 1 つの PoP に 30 分 |
| K10 | 保護する利用者 1 人の月の原価 3 USD 以下 |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 処理の形 | bare metal の上の single-pass の処理。どのデータセンターも全機能 | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)（[README.md](README.md) の 1.4 節。2026-12-21） |
| データセンターごとの機械の数、1 台の性能、回線の帯域、費用 | 公式の資料で確かめられなかった | **未検証**（2026-12-21） |

## 4. 負荷のモデル（S1）

[README.md](README.md) の 2 節の値から作る。

| 項目 | 平均（業務時間） | 最大 | 根拠・前提 |
| --- | --- | --- | --- |
| 通る量 | 約 11 Gbps | 25 Gbps | README の 2 節（1 人 月 20 GB、最大は平均の 2.3 倍） |
| HTTP の取引 | 2.7 万件/秒 | 7 万件/秒 | 同上（1 件の平均の応答 50 KB） |
| 新しい TLS の接続 | 約 0.8 万件/秒 | 2 万件/秒 | 取引の約 3 割 |
| 葉の証明書の作成（キャッシュの外れ） | — | 500 件/秒 | README の 2 節（2 段目のキャッシュを PoP の中で共有する。5.2 節） |
| 同時の流れ（トンネル） | 約 4 万 | 約 4 万 | 端末 6 万のうち業務時間に約 4 万 |
| イベント | 約 1.2 万件/秒（1 日 10 億件） | 7 万件/秒 | 取引ごとに 1 件 |

場面ごとのピーク：

| 場面 | 形 | 1 つの PoP が受ける最大 |
| --- | --- | --- |
| 朝のピーク | 9:00〜9:30 と 13:00〜13:30 に、ログインと SaaS の同期が集まる | 全体の最大（もう 1 つの PoP が止まっているとき） |
| PoP の停止の時の張り直し | 止まった PoP の約 2 万の流れが約 10 秒で移り、移った端末のアプリが TCP の接続を張り直す（1 台 約 30 接続と置くと約 60 万の接続が約 30 秒） | 新しい TLS の接続が平常の最大に約 2 万件/秒上乗せされ、約 4 万件/秒を 30 秒 |
| 大きな更新の配布 | OS の月の更新、Office の更新を、テナントの MDM が配る | 6 万台が 1 GB ずつを 4 時間で受けると、平均 約 33 Gbps で、最大の 25 Gbps を超える（**未検証**の仮定） |
| 攻撃の通信 | 入口への接続の洪水（送り元を偽った SYN・QUIC の Initial） | 送り元の IP ごとの上限と SYN cookie・Retry で、相互 TLS の前に落とす（[ADR-0022](../decisions/0022-transit-peering-and-ddos-defense.md)） |
| うるさい隣 | 1 テナントが平常の 10 倍 | テナントの上限で止まる（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） |

- 大きな更新の配布は、初めは README の 2 節の「最大は平均の 2.3 倍」に含めていたが、6 万台が同じ日に一斉に受けると最大を超える（統合で README から外した）。テナントの MDM で 5 日以上に分け、朝と昼の後のピークを外してもらう（P30。2026-12-23 に PM が決定）。1 日 1.2 万台が 1 GB ずつを 4 時間で受けると、平均 約 6.7 Gbps で、業務時間の平均の 11 Gbps と合わせて約 18 Gbps になり、1 つの PoP でも 25 Gbps に収まる。守られず最大を超えたときは、過負荷の扱い（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)）になり、検査は飛ばさない。
- 張り直しのピークは、クライアントでは制御できない（アプリが張り直す）。[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md) の 60% の余裕と、過負荷の `GOAWAY`（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)）で吸収する。

## 5. 部品ごとの必要量（S1、1 つの PoP が全体の最大を受けるとき）

### 5.1 `pop-node`

機械 1 台の性能は `proxy-throughput-poc` の前で、次の値を仮定する（**未検証**）。機械は 2 ソケット・64 コア・512 GB のメモリ・25 GbE ×2・NVMe 2 TB と置く。

| 資源 | 1 台の能力（仮定） | 全体の最大 | 60% の台数 | ＋1 台 |
| --- | --- | --- | --- | --- |
| 検査した通る量 | 5 Gbps | 25 Gbps | ⌈25 ÷ 3⌉ ＝ 9 | 10 |
| HTTP の取引 | 1.5 万件/秒 | 7 万件/秒 | ⌈7 ÷ 0.9⌉ ＝ 8 | 9 |
| 新しい TLS の接続（利用者の側と送り先の側の組） | 4,000 件/秒 | 2 万件/秒 | ⌈2 ÷ 0.24⌉ ＝ 9 | 10 |
| 同時の流れ | 8,000 | 4 万 | ⌈4 ÷ 0.48⌉ ＝ 9 | 10 |

- 最も多い台数を取り、**1 つの PoP に 10 台、2 つで 20 台**（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)）。
- 張り直しのピーク（新しい TLS の接続 約 4 万件/秒、30 秒）は、10 台の能力の合計 4 万件/秒と同じで、使用率がほぼ 100% になる。握手の遅れが悪化し、一部の機械が `shedding` に入る（[pop-and-network.md](pop-and-network.md) の 4.3 節）。30 秒の中で NFR-001 に戻ることを LT-3 で確かめる。届かなければ、1 台の能力か台数を見直す。
- メモリ：ポリシーのバンドル（1 テナント 64 MiB まで × 30 テナント ＝ 最大 約 1.9 GB）、目録と分類のバンドル、葉のキャッシュ、DLP の検査のバッファ（同時のアップロード × 20 MiB まで）、DLP の完全一致の索引（`dlp-index-poc`）。512 GB で足りる見込み（**未検証**）。
- `log-spool`：制御の面に届かない間、24 時間ためる（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。1 つの PoP が全体を受けて 24 時間届かないと、伏せて圧縮した後で約 150 GB（[README.md](README.md) の 2 節）、1 台あたり約 15 GB。NVMe 2 TB の中に入る。

### 5.2 HSM と葉の証明書

- 葉のキャッシュは 2 段で、2 段目は PoP に 2 つの `pop-keyservice` が持つ（[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md)）。10 台の `pop-node` が同じ名前を別々に作ることはない。`inline-proxy` は、キャッシュの鍵 `(tenant_id, SAN の組のハッシュ)` のハッシュで 2 つの `pop-keyservice` に振り分けるので、2 つが同じ葉を作る重複も起きない（ADR-0029。名前と関係なく振り分けると、外れは最大で 2 倍の 1,000 件/秒になりうる）。
- HSM は 2 台で、1 台で最大を使用率 60% 以下で受ける（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)）。外れは最大 500 件/秒なので、500 ÷ 0.6 ≒ 1 台 約 833 件/秒以上の ECDSA P-256 の署名の能力（続けて出せる量）が要る（機種の能力と単価は**未検証**、`tls-mint-poc`）。[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) も同じ要件である。
- 重みつきの公平な上限の元の値 `R_mint`（[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md)）は、PoP ごとに 500 件/秒とする（HSM の能力 833 件/秒ではなく、使ってよい量）。
- `pop-keyservice` は `key-node` 2 台で動かす（[ADR-0019](../decisions/0019-pop-node-layout-and-ecmp-drain.md)）。2 段目のキャッシュ（1 つあたり約 6 GiB。[tls-interception.md](tls-interception.md)）が入るメモリを持つ。

### 5.3 回線

- 受けと送りの両方向に、最大 約 25 Gbps（プロキシは送り先から受けた量をほぼそのまま利用者へ送る）。各 PoP は 100 Gbps の口 ×2、契約 12.5 Gbps ×2（[ADR-0022](../decisions/0022-transit-peering-and-ddos-defense.md)）。
- 平常は 2 つの PoP がそれぞれ全体の約半分（最大 約 12.5 Gbps）を受け、契約の中に入る。1 つの PoP の停止の時は、もう 1 つの PoP で 25 Gbps になり、契約を超えた分は従量（95 パーセンタイルの課金なので、月に 36 時間までの超過は課金に効かない）。
- peering へ出せる割合は**未検証**。peering の割合が高いほど回線の課金は減る。

### 5.4 専用線と制御の面

- `log-spool` の送り出し：最大 7 万件/秒 × 約 1 KB を伏せて圧縮して約 10 MB/秒（約 84 Mbps）。バンドルの取得、計測、「後で調べる」の写しを足しても 1 Gbps に届かない見込み（写しの量は**未検証**）。専用線（各 10 Gbps を 2 本。[README.md](README.md) の 2.1 節）で足りる。
- MSK：最大 7 万件/秒 × 1 KB ＝ 約 70 MB/秒の取り込み。3 ブローカーから始める（**未検証**。Datadog の題材の [capacity.md](../../../datadog/docs/architecture/capacity.md) の形で見積もる）。
- 制御の面の Fargate と Aurora は、README の 2.1 節の見込み（月 約 1.5 万 USD）のまま置く。データプレーンの量に比例しない。

## 6. データの増え方（S1）

| データ | 1 日 | 1 年 | 扱い |
| --- | --- | --- | --- |
| イベント（取引ごとに 1 件、約 1 KB） | 約 10 億件、約 1 TB（圧縮で約 150 GB） | 約 3,650 億件、約 55 TB（圧縮の後） | 検索は 30〜90 日、長期は 1 年（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |
| DLP・マルウェアのインシデント | 取引の 0.1% と置いて約 100 万件 | 約 3.7 億件 | 検索 1 年 |
| 監査（管理の操作） | 数千件 | 数百万件 | 5 年 |
| 「後で調べる」の写し | **未検証** | — | 保持は最長 24 時間（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)） |
| 葉の証明書（PoP のメモリ） | テナントごとの上位の数千 ＋ 使った名前 | — | 最長 7 日で切れる（送り先の証明書の期限が早ければその日） |

## 7. 常設の容量の規則

[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md) で決める。

| 部品 | 常設 | 足し方 |
| --- | --- | --- |
| `pop-node` | 各 PoP が、全体の最大を、機械 1 台を失った状態で、4 つの資源のどれも使用率 60% 以下で受ける台数 | 手配に数か月。3 か月先の見込みで起票する |
| HSM | 各 PoP に 2 台。1 台で葉の作成の最大を 60% 以下 | 同上 |
| 回線 | 各 PoP に 100 Gbps の口 ×2、契約 12.5 Gbps ×2 | 契約の帯域の変更（数週間。**未検証**） |
| 専用線 | 各 PoP に 10 Gbps ×2 | infrastructure |
| 制御の面 | 平常の量と目標の追跡での拡大 | infrastructure |

- 平常（両方の PoP が動いている）の各 PoP の使用率は約 30% になる。毎月、各 PoP の最大の時の使用率を、全体の最大を 1 つで受けたと換算して見る（換算の使用率 ＝ 実の使用率 × 全体の流量 ÷ その PoP の流量）。換算の使用率が 60% を超える見込みになったら、機械を足す変更を起票する。

## 8. 月の費用（S1、初期見積もり）

PoP の 1 つあたりの内訳。単価はすべて**未検証**で、`pop-cost-poc` の見積もりで置き換える。

| 項目 | 内訳 | 月（USD） | 前提 |
| --- | --- | --- | --- |
| `pop-node` | 10 台 × 3 万 USD を 48 か月で償却 | 約 6,300 | 機械の単価は**未検証** |
| HSM | 2 台 × 5 万 USD を 48 か月 | 約 2,100 | **未検証**（`tls-mint-poc`） |
| 経路の機器とネットワークの機器、`key-node` 2 台 | 25 万 USD を 48 か月 | 約 5,200 | **未検証** |
| ラックと電源 | 4 本 × 2,000 USD | 8,000 | **未検証**（[README.md](README.md) の 2.1 節のラック 4 本） |
| 回線 | 契約 25 Gbps × 0.3 USD/Mbps | 7,500 | **未検証** |
| IX と peering の口 | — | 1,000 | **未検証** |
| 外の洗浄のサービス | 待機の契約 | 2,000 | **未検証** |
| 保守と予備の部品 | — | 1,000 | **未検証** |
| PoP 1 つの合計 | | 約 3.3 万 | README の 2.1 節の表はこの値を使う（統合で 3 万から直した） |

全体：

| 部品（S1） | 月（USD） | 根拠 |
| --- | --- | --- |
| PoP 2 つ | 約 6.6 万 | 上の表 × 2 |
| 専用線 | 約 0.5 万 | README の 2.1 節 |
| 制御の面 | 約 1.5 万 | 同上 |
| ログ | 約 2 万 | 同上 |
| 検査の提供者 | 約 4 万 | 同上（利用者あたり 0.8 USD。**未検証**） |
| 合計 | 約 14.6 万（利用者 1 人 約 2.9 USD） | README の 2.1 節の表も同じ値（統合で 14 万・2.8 USD から直した）。K10 の 3 USD との差は小さい |

- PoP の原価の約 4 分の 1 はラックと電源で、機械の台数（ADR-0073 の 60% と ＋1 台）に比例する。`proxy-throughput-poc` で 1 台の能力が仮定の 2 倍なら、台数は約半分になり、利用者あたり約 0.2 USD 下がる。逆に半分なら上がり、K10 を超える。
- 費用を下げる手段：1 台の能力（`proxy-throughput-poc`）、peering の割合、検査の提供者の契約（README の 2.1 節で最も大きい部品の 1 つ）。
- 人の時間（サポートと運用）、外部の監査とペンテスト、AS 番号と IP のブロックの取得の費用は含めない。

## 9. 負荷の試験

| 場面 | 内容 | 合格 |
| --- | --- | --- |
| LT-1 朝のピーク | [quality.md](../quality.md) の 2.2.1 節 H のとおり。1 つの PoP に 25 Gbps、7 万件/秒、新しい TLS 2 万件/秒、葉の作成 500 件/秒を 30 分 | NFR-001・NFR-002。各機械の 4 つの資源の使用率が 54% 以下（10 台のうち 9 台で 60% 以下に相当） |
| LT-2 朝のピークと機械の故障 | LT-1 の途中で機械 1 台の電源を切る | NFR-001・NFR-002。残りの 9 台の使用率が 60% 以下。`inspection_skipped` が増えない |
| LT-3 PoP の停止の時の張り直し | 2 つの検証の PoP に LT-1 を半分ずつ流し、片方を止める。止めなかった PoP に約 2 万の流れと約 60 万の接続が 30 秒で来る | NFR-005。張り直しの 30 秒の後、60 秒の中に NFR-001 に戻る。`inspection_skipped` が増えない（PROP-FAIL-002） |
| LT-4 接続の洪水 | LT-1 の半分の正しい通信に、入口への新しい接続 100 万件/秒（送り元を偽る）を 10 分 | 正しい端末の流れの成功 99.9% 以上、NFR-001 |
| LT-5 うるさい隣 | 1 テナントに平常の 10 倍の接続と検査 | NFR-013 |
| LT-6 大きな更新の配布 | (ア) 5 日に分けた形：1 つの PoP に、業務時間の平均の 11 Gbps と更新の 6.7 Gbps を 4 時間。(イ) 同じ日に集まった形：更新だけで 33 Gbps | (ア) NFR-001・NFR-002 を守る。(イ) 検査を飛ばさず（PROP-FAIL-002）、足す遅れの悪化と止めた数を記録する |

- 負荷は自前の負荷の生成器（HTTP と TLS の接続。[quality.md](../quality.md) の 2.2 節）と `client-sim` で作る。通信の先は `saas-sim` で、本物の SaaS と顧客の通信を使わない。
- 夜間の試験は縮めた規模（検証の PoP の 2 台）で、E16 と段階を上げる前は本番と同じ台数の検証の PoP で行う。結果で 4〜8 節の値を置き換える。

## 10. 未解決の問い

- 機械 1 台の能力（5.1 節の 4 つの仮定）。`proxy-throughput-poc`。
- `pop-keyservice` への振り分け → ADR-0029 のハッシュの振り分けで確定した（2026-12-23。DOC-049。5.2 節）。
- 張り直しのピーク（LT-3）で、60% の余裕で足りるか。
- 「後で調べる」の写しの量と、専用線への影響。
- peering へ出せる割合。

### 未決の問い（intent へ）

- **決定（P30。2026-12-23 に PM が決定）**：大きな更新の配布は、テナントの MDM で 5 日以上に分けてもらう。例外は検査を飛ばす経路を足すので作らず、容量も増やさない。`traffic-profile-poc` の後に見直す（4 節）。
- **PM**：S1 の利用者あたりの原価の見込み（約 2.9 USD）が K10 の 3 USD に近い。`proxy-throughput-poc` と `pop-cost-poc` の結果しだいで超える。K10 の目標と、S1 の顧客の数の見込みを見直すか。

## 11. テスト

- 性質ではなく、負荷の試験（9 節）と本番の計測で確かめる。合否は QA が判定し、結果の解釈は Dev・QA・PM がレビューする（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。

## 12. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E16 | `load-test-morning-peak` | LT-1・LT-2 |
| E16 | `load-test-pop-failover-storm` | LT-3（**新しい候補**） |
| E16 | `load-test-ddos-and-noisy-tenant` | LT-4・LT-5（**新しい候補**） |
| E16 | `load-test-update-day` | LT-6（**新しい候補**） |
| E16 | `cost-baseline` | 8 節の単価と和の確かめ |
| E4 | `proxy-throughput-poc` | 5.1 節の 1 台の能力 |
| E5 | `tls-mint-poc` | 5.2 節の HSM の能力 |
| E2 | `pop-cost-poc` | 8 節の単価 |

## 13. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.1 節 H に、LT-2〜LT-6 の場面を足す。
- 2.2 節の負荷の行の「夜間（縮めた規模）」に、検証の PoP の 2 台で LT-1 の縮めた形を流すことを書く。

**runbooks**

- 定期作業：PoP ごとの最大の時の使用率と換算の使用率の確認（毎月、Ops）、費用の見直し（毎月、Ops と PM）。
- [pop-failover.md](../runbooks/pop-failover.md) の「確認」の 2（残りの PoP の余裕）に、換算の使用率と、張り直しのピークの間の `shedding` の機械の数を足す。
- 2 節の上限と容量のパラメーターの表に、`pop-node` の台数（PoP あたり 10）と HSM の台数（2）を足す。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `capacity_reviews` | `month`、`pop_id`、`resource`（`gbps`・`tx`・`new_tls`・`flows`）、`peak_utilization`、`normalized_utilization`、`action`、`reviewed_by` |
| `cost_reviews` | `month`、`component`、`estimate_usd`、`actual_usd`、`per_user_usd` |
