# Architecture: Uber

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く。ファイルの一覧と ADR の番号の範囲は 8 節にある。品質は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md)、データの置き場所の索引は [data-model.md](data-model.md) にある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html#glossary)の用語集にある。

## 1. 全体構成

### 1.1 コンテキスト

次の図は、本システムを使う人と、本システムがつながる外部のシステムを示す（[intent.md](../intent.md) の Affected users and systems）。中の部品は 1.2 節にある。

```mermaid
flowchart LR
    rider["乗客<br/>依頼、乗車、支払い、評価"]
    driver["ドライバー<br/>タクシーの乗務員、日本版ライドシェアのドライバー"]
    operator["タクシー事業者・営業所<br/>車両とドライバーの登録、運行管理、精算を受ける"]
    ops["社内の運用<br/>サポート、安全の対応、事業者の審査、経理"]
    sys["本システム<br/>配車、乗車、運賃、支払い、配信"]
    psp["PSP（決済代行）"]
    maps["地図・住所の提供者"]
    meter["タクシーメーターの製造者<br/>または車載の機器"]
    notify["通知（APNs・FCM）"]
    sms["SMS・音声の通話の中継"]

    rider --> sys
    driver --> sys
    operator --> sys
    ops --> sys
    sys --> psp
    sys --> maps
    sys --> meter
    sys --> notify
    sys --> sms
```

### 1.2 コンテナ

乗客とドライバーアプリから、配車・Trips・お金・配信までのコンテナを示す。

```mermaid
flowchart TB
    rider["乗客アプリ"]
    driver["ドライバーアプリ"]
    ops["事業者の管理画面（operator.&lt;domain&gt;）<br/>サポートのツール（ops.&lt;domain&gt;）"]
    api["API（api.&lt;domain&gt;）"]
    loc["位置の取り込み<br/>Go、loc.&lt;domain&gt;"]
    idx["地理空間の索引<br/>Go、メモリ、都市×グリッドで分割"]
    disp["配車<br/>Go、バッチのマッチング"]
    eta["ETA・経路<br/>Valhalla ＋ 商用地図"]
    trips["Trips<br/>ステートマシン・割り当ての確定"]
    pricing["Pricing<br/>運賃の規則"]
    pay["Payments<br/>外部の PSP"]
    settle["事業者への精算"]
    sns["SNS・SQS"]
    rt["リアルタイムの配信<br/>rt-router・rt-gateway（Go）"]
    push["車の位置（trip-location-fanout（Go））<br/>プッシュ通知・SMS"]

    rider -->|"HTTPS（API）・gRPC（常時接続）"| api
    driver -->|"位置（約 4 秒ごと、HTTPS）・gRPC（常時接続）"| loc
    ops --> api
    loc -->|"Kinesis loc-&lt;city&gt;"| idx
    api --> trips
    disp -->|"候補の検索"| idx
    disp -->|"割り当ての提案"| trips
    disp --> eta
    trips --> pricing
    trips --> pay
    pay --> settle
    trips -->|"outbox"| sns
    sns --> rt
    sns --> push
    rt -->|"両方のアプリ"| rider
    rt --> driver
```

| コンポーネント | 責務 |
| --- | --- |
| API | 認証、入力の検証、レート制限、受け入れの上限。乗客・ドライバー・事業者・運用の窓口 |
| 位置の取り込み | ドライバーの位置を受け取り、検証し、索引と軌跡のストアへ流す |
| 地理空間の索引 | オンラインのドライバーの最新の位置と状態をグリッドのセルでメモリに持つ。正本ではない |
| 配車 | 区域ごとに 2 秒のバッチで、依頼とドライバーの組を最適化し、割り当てを Trips に提案する |
| ETA・経路 | 迎車と乗車の ETA、多対一の ETA の行列、推計走行距離 |
| Trips | 乗車のステートマシンの正本。割り当ての確定、オファーの時間切れ、取り消し、提案時の条件の再確認 |
| Pricing | 地域と事業者の運賃の規則で、運賃の目安、事前確定運賃、変動運賃を計算する |
| Payments | 外部の PSP での与信と売上確定、返金。事業者への精算と照合 |
| リアルタイムの配信 | gRPC の双方向ストリームで状態の変化とオファーと車の位置を届ける。届かないときはプッシュ通知 |
| 安全 | 緊急の入口（端末だけで動く）、運用への通知、乗車の共有、番号を隠した通話、評価 |

原則は 5 つ。

- **割り当ての正本は Trips の DB。** 配車と索引はメモリの上で速く考えるが、割り当ては Trips が fencing token（`(region_gen, assignment_epoch)`）付きのトランザクションで確定する（[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)、[ADR-0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md)、[ADR-0039](../decisions/0039-city-cells-and-osaka-warm-standby.md)）。
- **位置は流れ、状態は残す。** 位置は失ってよい流れ（次の 4 秒で上書きされる）として扱い、乗車の状態は失わない正本として扱う（[ADR-0002](../decisions/0002-hex-grid-geospatial-model.md)、[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)）。
- **運賃の規則はデータ。** 地域・事業者・有効期間付きの規則をバージョンで持ち、計算はそのバージョンを引数に取る純粋な関数にする（[ADR-0018](../decisions/0018-versioned-fare-rules-and-integer-yen.md)）。
- **配車は再生できる。** 配車の入力（依頼、位置、ETA、乱数のシード）を記録し、同じ入力から同じ判断を再現できるようにする（[ADR-0004](../decisions/0004-batched-dispatch-and-offers.md)、[ADR-0015](../decisions/0015-offer-protocol-decision-log-and-replay.md)）。
- **法務の確認待ちは仕組みで止める。** 法務の確認待ちの経路は legal のフラグの裏に置き、法務の結論の記録がないと本番で有効にできない。緊急の入口はどのフラグでも止まらない（[ADR-0043](../decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md)）。

本家の構成との対応（出典の確認は 2026-09-27）：本家は 2014 年の構成で、配車を供給・需要・DISCO（配車の最適化）・地理の索引に分け、Ringpop（一貫ハッシュとゴシップ）でアプリケーションの層を分割していた（[How Uber Scales Their Real-time Market Platform](http://highscalability.com/blog/2015/9/14/how-uber-scales-their-real-time-market-platform.html)、2015）。その後、乗車などの状態を持つ Fulfillment の基盤を、可用性を優先した構成（last-write-wins）から、Spanner の強い一貫性のトランザクションと階層的なステートマシン（statechart）へ作り直した（[Uber's Fulfillment Platform: Ground-up Re-architecture](https://www.uber.com/us/en/blog/fulfillment-platform-rearchitecture/)、2021-07）。この設計は、後者の教訓（状態は強い一貫性で、1 つの遷移の仕組みで持つ）を S1 から採る。

### 1.3 本家の仕様（確認したこと）

領域の文書の 2 節と、上の「本家の構成との対応」で確認したことの要約。確認日はすべて 2026-09-27。括弧の中の日付は記事の公開日。細部は各領域の文書にある。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 位置の送信 | ドライバーは 4 秒ごとに位置を送る。受け取った位置はセルの ID で分けて供給のサービスに渡す | [How Uber Scales Their Real-time Market Platform](http://highscalability.com/blog/2015/9/14/how-uber-scales-their-real-time-market-platform.html)（2015。[location-ingestion.md](location-ingestion.md) の 2 節） |
| 都市での GPS の誤差 | 建物に遮られる都市では 50 m 以上になる | [Rethinking GPS](https://www.uber.com/en-CA/blog/rethinking-gps/)（2018-04-19。同上） |
| 配車のバッチ | 依頼後の数秒待って、近くの依頼とドライバーをまとめ、全員の平均の待ちが短くなるように組む。バッチの長さ・コストの式・解き方は**未検証**（確認した資料に書かれていない） | [Uber Marketplace: Matching](https://www.uber.com/us/en/marketplace/matching/)（[dispatch-and-matching.md](dispatch-and-matching.md) の 2 節） |
| 配車の目的 | DISCO は余分な走行と待ちを減らし、全体の ETA を最も低くすることを目指した。将来の見込みを使った計画もした | [How Uber Scales Their Real-time Market Platform](http://highscalability.com/blog/2015/9/14/how-uber-scales-their-real-time-market-platform.html)（同上） |
| 供給の索引と地理の単位 | 「Geo by Supply」は毎秒 100 万件の書き込みに耐えるよう作った。2015 年は S2 のセル（レベル 12）で分け、その後 H3 を作って公開した | 同上、[H3](https://www.uber.com/blog/h3/)（[geospatial-index.md](geospatial-index.md) の 2 節） |
| 分割の仕組み | Ringpop（一貫ハッシュとゴシップ）でアプリケーションの層を分けた。後に、クラスタの大きさによる拡張の制約があったと書いている | 同上、[Uber's Fulfillment Platform](https://www.uber.com/us/en/blog/fulfillment-platform-rearchitecture/)（同上） |
| 乗車の状態 | last-write-wins の可用性優先の構成で分断のときに状態が壊れたため、Spanner の強い一貫性のトランザクションと階層的なステートマシンへ作り直した | [Uber's Fulfillment Platform: Ground-up Re-architecture](https://www.uber.com/us/en/blog/fulfillment-platform-rearchitecture/)（2021-07。[trips-lifecycle.md](trips-lifecycle.md) の 2 節） |
| ETA | ルーティングエンジンの ETA に、実績との差（残差）を DeepETA で予測して足す。ルーティングエンジンは毎秒数十万件のリクエストを 1 桁ミリ秒で返す | [DeepETA](https://www.uber.com/us/en/blog/deepeta-how-uber-predicts-arrival-times/)、[ETA Phone Home: How Uber Engineers an Efficient Route](https://www.uber.com/us/en/blog/engineering-routing-engine/)（[eta-and-routing.md](eta-and-routing.md) の 2 節） |
| リアルタイムの配信 | RAMEN は優先度と数秒〜30 分の TTL を持ち、少なくとも 1 回届ける。SSE から gRPC の双方向ストリームに替え、受信の確認をすぐ返すようにした | [Uber's Real-Time Push Platform](https://www.uber.com/gb/en/blog/real-time-push-platform/)、[Uber's Next Gen Push Platform on gRPC](https://www.uber.com/us/en/blog/ubers-next-gen-push-platform-on-grpc/)（[notifications-and-realtime-push.md](notifications-and-realtime-push.md) の 2 節） |
| ML の展開 | 400 の用途、ピークで毎秒 1,500 万の予測。シャドー実行で新しいモデルを確認し、段階的に広げる | [Raising the Bar on ML Model Deployment Safety](https://www.uber.com/us/en/blog/raising-the-bar-on-ml-model-deployment-safety/)（[ml-platform.md](ml-platform.md) の 2 節） |
| 取り消しの料金 | 日本のヘルプは、マッチングの前の取り消しは無料、後はキャンセル料がかかることがあると説明する | [Uber の配車をキャンセルする](https://help.uber.com/en/riders/article/uber-%E3%81%AE%E9%85%8D%E8%BB%8A%E3%82%92%E3%82%AD%E3%83%A3%E3%83%B3%E3%82%BB%E3%83%AB%E3%81%99%E3%82%8B?nodeId=56270015-1d1d-4c08-a460-3b94a090de23)（[trips-lifecycle.md](trips-lifecycle.md) の 2 節） |

本家の位置送信のプロトコルと、偽装の検出方法も、確認した資料には書かれていない（**未検証**。[location-ingestion.md](location-ingestion.md) の 2 節）。

本家との意図した違い：

- 地理のグリッドは自前の六角形グリッド `geogrid` にし、H3 は使わない（[ADR-0002](../decisions/0002-hex-grid-geospatial-model.md)、リポジトリ共通の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- 索引の分割はゴシップを使わず、リースで持ち主を決める（[ADR-0011](../decisions/0011-geo-index-sharding-lease-and-rebuild.md)）。
- 乗車の状態は S1 から強い一貫性の DB と 1 つの遷移関数で持つ（[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)、[ADR-0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md)）。
- 配車のバッチは 2 秒で、S1 は空車だけを対象にする（[ADR-0004](../decisions/0004-batched-dispatch-and-offers.md)）。
- 運送の主体はタクシー事業者で、事業者を通さない個人ドライバーのライドシェアは作らない（intent の Non-goals）。アプリ内のターンバイターンのナビは持たず、外部のナビのアプリに引き継ぐ（[ADR-0005](../decisions/0005-maps-and-routing.md)）。

## 2. 規模の段階

規模の数値は設計の仮定で、提携先の車両の数から見直す（[intent.md](../intent.md) の Open questions）。

| 段階 | 地域 | オンラインの車両（ピーク） | 位置の受信（ピーク） | 配車の依頼の受け付け（ピーク） | 構成 |
| --- | --- | --- | --- | --- | --- |
| S1（MVP） | 東京（特別区・武三交通圏） | 1 万台 | 2,500 件/秒 | 30 件/秒（成立は約 3〜6 件/秒） | 東京リージョン・3 AZ。索引と配車は都市ごとに 1 組（主と待機）。Aurora の writer 1 台＋reader |
| S2 | 日本版ライドシェアの大都市部の 12 地域（東京、横浜、名古屋、京都、札幌、仙台、さいたま、千葉、大阪、神戸、広島、福岡） | 5 万台 | 12,500 件/秒 | 150 件/秒 | 都市ごとに索引と配車の組を分ける。東京は `metro` のセルのまとまりでさらに分ける |
| S3 | 全国 | 20 万台 | 50,000 件/秒 | 600 件/秒 | 都市のまとまりごとのセル構成。大阪でも受ける active-active を検討する |

- 位置の受信は、オンラインの車両 × 4 秒に 1 回で見積もる。本家もドライバーが 4 秒ごとに位置を送ると説明している（上の High Scalability の記事）。
- **「配車の依頼の受け付け」は、ピークに受け付ける依頼の数で、成立しない依頼（取り消し、`no_driver_found`、選び直し）を含む。** 1 万台で 1 乗車（迎車 7 分＋乗車 20 分）に約 27 分かかるので、成立する乗車は約 3〜6 件/秒である。容量・Trips・PSP の見積もりは、量ごとにどちらを使うかを分けている（[capacity.md](capacity.md) の 1.1 節）。この定義は 2026-09-28 に確定した（7 節）。
- S2 の 12 地域は、日本版ライドシェアで国土交通省がアプリのデータから不足の車両数を出した大都市部の地域に合わせた（[関東運輸局の資料](https://wwwtb.mlit.go.jp/kanto/content/000334295.pdf)、2026-09-27 に確認）。

### 2.1 費用モデル

成立した乗車 1 件の原価を次の和で見る。部品は 1.2 節のコンテナによる。

```
乗車 1 件の原価 = 位置の取り込みと索引（Kinesis、Fargate。乗車に関わらず車両の数に比例）
               ＋ 配車と ETA（Fargate の Valhalla。成立しない依頼の分を含む）
               ＋ Trips・Pricing・Payments（Fargate、Aurora core・money）
               ＋ リアルタイムの配信（常時接続を持つ Fargate）
               ＋ 外部（PSP の手数料、地図・住所・推計走行距離、SMS・通話）
```

- S1 の本番の月額は約 19,900 USD（±50%）と見積もった（[infrastructure.md](infrastructure.md) の 11 節）。外部の提供者の料金は含めていない。
- 大きく効くのは、Fargate（Valhalla と常時接続）と Aurora（2 クラスタ × 大阪）と見込む（同じ節）。位置の取り込みと常時接続の費用は、乗車の数ではなくオンラインの車両の数で決まる。
- 外部の提供者の単価と、量（転送、LCU、ログの量）は**未検証**で、提供者の選定と E12 の `cost-dashboard` の実測で置き換える。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 配車の判断の速さ | 依頼の受付から最初のオファーの送信まで p95 3 秒以内、p99 5 秒以内 | バッチの待ち（既定 2 秒）を含む（[ADR-0004](../decisions/0004-batched-dispatch-and-offers.md)） |
| NFR-002 | 位置の鮮度 | オンラインのドライバーは 4 秒ごとに送る。受信から索引への反映 p99 1 秒以内。最新の位置が 15 秒より古いドライバーは、配車の候補から外す | 通信が切れたドライバーへのオファーを避ける |
| NFR-003 | 迎車の ETA の精度 | 受諾の時点で表示した迎車の ETA と実際の到着の差の絶対値：中央値 60 秒以内、p90 180 秒以内 | 計測の定義は [eta-and-routing.md](eta-and-routing.md) の 6 節と [quality.md](../quality.md) |
| NFR-004 | 配車の可用性（都市ごと） | 月間 99.99%（依頼の受付と配車の判断が、5xx とタイムアウトなく行われた割合） | 都市ごとに測る。1 都市の障害を他の都市に広げない。SLI は `dispatch_intake`（99.99%）と `dispatch_decision`（99.9%） |
| NFR-005 | 割り当ての一意性 | 1 人のドライバーが同時に 2 つの有効な乗車に割り当てられるイベント、1 つの乗車に 2 人が割り当てられるイベントは 0 件 | [ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)。リージョンの切り替え後も含む |
| NFR-006 | 支払いの正しさ | 二重請求 0 件。請求した額は確定した運賃と一致する。事業者への精算と PSP の入金の不一致は T+2 営業日までに 0 件 | Stripe の題材の考え方を引き継ぐ |
| NFR-007 | 乗車の耐久性と復旧 | 受け付けた依頼と始まった乗車の記録を失わない。AZ の障害は RPO 0・RTO 5 分以内。リージョン障害は RPO 1 分以内・RTO 30 分以内 | 進行中の乗車は、ドライバーアプリの要約と journal で戻す（[ADR-0022](../decisions/0022-trip-outbox-and-offline-continuation.md)、[ADR-0039](../decisions/0039-city-cells-and-osaka-warm-standby.md)） |
| NFR-008 | 状態の配信 | 乗車の状態の変化が相手のアプリに届くまで p95 2 秒以内。車の位置表示の遅れ p95 6 秒以内 | 常時接続が切れているときはプッシュ通知 |
| NFR-009 | 位置のプライバシー | 乗車の相手でない人に正確な位置が見えるイベント 0 件（**例外は下の 2 つだけ**）。生の軌跡の保持は法務の結論の期間まで（L4）。人が軌跡を見る操作は 100% 監査ログに残す | 例外 1：**乗車の共有**（乗客が自分で始め、乗車の終わりで止まる。`legal.l4.share_trip`）。例外 2：**事業者の稼働の地図**（運送の主体の事業者の運行管理に限り、見るたびに監査。`legal.l4.operator_fleet_map`）。どちらも L4 の結論が `legal_gate_records` にある範囲でだけ有効（[ADR-0043](../decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md)） |
| NFR-010 | 安全の機能 | 緊急の入口の可用性 99.99%。通報から運用担当が受けるまで p95 30 秒以内 | 110・119 への発信の案内は、端末側だけで出す |

## 4. 技術スタック

| 層 | 選定 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 言語（一般） | TypeScript（API、Trips、Pricing、Payments、供給、管理画面、配信の振り分け） | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | — |
| 言語（ホットパス） | Go の 6 つのサービス：`loc-ingest`、`geo-index`、`dispatch`、`eta-service`、`rt-gateway`、`trip-location-fanout`（付随の役：`trail-builder`、`dispatch-shadow`） | メモリ上の状態と高い並行度を、単純な書き方で扱える（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0030](../decisions/0030-realtime-grpc-bidirectional-stream-gateway.md)、[ADR-0038](../decisions/0038-compute-on-fargate-and-data-stores.md)） | Go はコンパイルとテストが速く、エージェントの確認ループが短い。学習データも多い。Rust は所有権の制約で修正の往復が増える（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| サービス間の契約 | Protocol Buffers と gRPC（Go と TypeScript の間、アプリとの常時接続） | 型を 1 か所から生成する | — |
| API | Hono＋Zod | 他の題材と同じ | — |
| モバイル | ネイティブ（Swift・Kotlin）。モデルとプロトコルは Protocol Buffers から生成し、ステートマシンはテストのベクターで揃える | バックグラウンドでの位置の送信とバッテリーの管理が必要（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0006](../decisions/0006-native-apps-contracts-vectors-and-release-train.md)） | — |
| 地理 | 自前の六角形グリッド `geogrid`（`metro`・`district`・`block`・`street`・`spot`。判断の記録は `spot`） | [ADR-0002](../decisions/0002-hex-grid-geospatial-model.md) | — |
| DB | Aurora PostgreSQL 18 の `core`（乗車・供給・運賃・地図（PostGIS）・安全）と `money`（支払い・台帳） | [ADR-0038](../decisions/0038-compute-on-fargate-and-data-stores.md) | — |
| キャッシュ・一時的な状態 | Valkey（ElastiCache）`rt` と `cache`。正本は置かない | ADR-0038 | — |
| 非同期 | transactional outbox → SNS → SQS。位置情報のストリームは Kinesis Data Streams | [ADR-0022](../decisions/0022-trip-outbox-and-offline-continuation.md)、[ADR-0009](../decisions/0009-location-upload-and-validation.md) | — |
| 経路 | 自前で動かす Valhalla（OpenStreetMap）＋商用地図・住所の提供者 | [ADR-0005](../decisions/0005-maps-and-routing.md) | — |
| 実行基盤 | AWS 東京（ECS Fargate の ARM64）、災害復旧は大阪のウォームスタンバイ | [ADR-0038](../decisions/0038-compute-on-fargate-and-data-stores.md)、[ADR-0039](../decisions/0039-city-cells-and-osaka-warm-standby.md) | — |
| 鍵 | KMS の 6 種類（`location`・`pii`・`biometric`・`money`・`audit`・`app`） | [ADR-0036](../decisions/0036-location-privacy-keys-retention-and-audited-access.md) | — |
| IaC | Terraform | 他の題材と同じ | — |
| 可観測性 | OpenTelemetry（ADOT）→ AMP、X-Ray、CloudWatch Logs | 他の題材と同じ（[ADR-0040](../decisions/0040-per-city-slis-and-slos.md)） | — |
| フラグ | AWS AppConfig。release・ops・legal の 3 種類。割り当ての単位は都市・事業者・交通圏・利用者 | [ADR-0043](../decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md) | — |

## 5. 主な決定

どれも `accepted`（0001〜0005 と intent.md は、統合工程の修正を適用してから 2026-09-27 に `proposed`・`draft` から改めた）。状態の一覧は [decisions/README.md](../decisions/README.md)。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 基盤は他の題材の決定を引き継ぎ、ホットパスの 6 つのサービスは Go で、モバイルはネイティブで書く |
| [0002](../decisions/0002-hex-grid-geospatial-model.md) | 地理の単位は自前の六角形グリッド（geogrid）にし、ドライバーの索引はメモリの上で都市とセルで分ける |
| [0003](../decisions/0003-trip-state-and-single-assignment.md) | 乗車の状態は Aurora のステートマシンを正本にし、割り当ては `(region_gen, assignment_epoch)` の fencing token 付きのトランザクションで 1 つに限る |
| [0004](../decisions/0004-batched-dispatch-and-offers.md) | 配車は区域ごとの短いバッチで最適化し、オファーは 1 人ずつ、表示 15 秒・サーバーの期限 16.5 秒で送る |
| [0005](../decisions/0005-maps-and-routing.md) | 経路と ETA は OSM の上の Valhalla を自前で動かし、住所の検索と事前確定運賃の距離は商用提供者を使う |
| [0006](../decisions/0006-native-apps-contracts-vectors-and-release-train.md) | アプリは Swift と Kotlin で書き、共有は生成した型とステートマシンのテストのベクターに限る。週 1 回のリリース、強制の更新は乗車の最中と緊急の入口を塞がない |
| [0007](../decisions/0007-driver-background-location-and-battery.md) | ドライバーアプリは「使用中のみ」の許可で、出庫の間だけバックグラウンドで位置を取る。止まったら 60 秒で通知する |
| [0008](../decisions/0008-navigation-handoff-with-waypoints.md) | 外部のナビには主要経由地点を経由地として渡し、守ると確認した引き継ぎ先だけを事前確定運賃で使う |
| [0009](../decisions/0009-location-upload-and-validation.md) | 位置は HTTP/2 の POST で 4 秒ごとにまとめて送り、無状態の取り込みで検証して Kinesis に流す |
| [0010](../decisions/0010-location-trails-map-matching-and-retention.md) | 軌跡は保持期間を持つストアに分け、当てはめは Valhalla で遅れて行う。ログはグリッドのセルに丸め、人が見る操作は監査する |
| [0011](../decisions/0011-geo-index-sharding-lease-and-rebuild.md) | 索引は都市と `metro` のまとまりで分け、持ち主は DynamoDB のリースで決め、直近 35 秒から作り直す |
| [0012](../decisions/0012-geo-index-nearby-query-api.md) | 近くの空車の検索はリングを広げて外周までの距離で打ち切る。依頼前の地図の車は丸めて返す |
| [0013](../decisions/0013-batch-assignment-solver.md) | バッチの割り当ては迎車の ETA を主にしたコストで最短増加路法で解き、300 ms を超えたら貪欲法 |
| [0014](../decisions/0014-dispatch-eligibility-and-street-hails.md) | 候補の条件はバージョン付きのデータの純粋な関数で判定し、流しの実車（タクシーだけ）は索引から外す。日本版ライドシェアは承諾・事前確定運賃・運行枠内だけ |
| [0015](../decisions/0015-offer-protocol-decision-log-and-replay.md) | オファーは表示 15 秒・サーバーの期限 16.5 秒、届かなければ 5 秒で取り下げ。判断は丸めた入力ごと記録し、再生・シミュレーション・シャドー実行で比べる |
| [0016](../decisions/0016-valhalla-serving-traffic-and-eta-accuracy.md) | Valhalla は taxi の costing と週 1 回の検査付きのタイル。ETA は経路の時間に偏りの補正を足し、受諾の時点の表示と実際の差で計る |
| [0017](../decisions/0017-fare-distance-for-pre-fixed-fares.md) | 事前確定運賃の推計走行距離は確認の済んだ商用の地図だけで求め、通達の要件を API で守る |
| [0018](../decisions/0018-versioned-fare-rules-and-integer-yen.md) | 運賃の規則はバージョン付きのデータにし、円の整数と決めた段階の丸めだけで計算する |
| [0019](../decisions/0019-meter-fare-sources.md) | メーターの運賃は車載のメーターか認定ソフトメーターから受け取り、連携がなければ入力をシャドー計算と照合する |
| [0020](../decisions/0020-dynamic-fares-within-authorized-bands.md) | 変動運賃と変動迎車料金は、事業者ごとの認可の幅の中で、事業者の時間帯の表で変える |
| [0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md) | 遷移は 1 つの関数で行い、epoch を作成と解放で増やし、部分一意索引で有効な割り当てを 1 つに限る |
| [0022](../decisions/0022-trip-outbox-and-offline-continuation.md) | 乗車のイベントは outbox から少なくとも 1 回配り、ドライバーアプリは journal と署名付きの要約で通信が切れても乗車を続ける |
| [0023](../decisions/0023-psp-authorize-at-request-capture-at-end.md) | 依頼のときに与信し、乗車の終わりに売上を確定する。不足は追加の請求、結果不明のうちは次を送らない |
| [0024](../decisions/0024-fare-collection-model.md) | 運賃の受け取りは収納代行を既定、事業者を加盟店にする形を代わりに持ち、L6 まで本番で有効にしない |
| [0025](../decisions/0025-ledger-settlement-and-reconciliation.md) | 複式簿記の台帳で事業者の預り金を持ち、月 2 回の締めで精算し、3 者で照合する |
| [0026](../decisions/0026-supply-registry-and-document-verification.md) | 供給は事業者が登録し、この基盤が書類を確認し、配車に出てよいかを出庫と提案の両方で確認する |
| [0027](../decisions/0027-rideshare-operating-windows.md) | 日本版ライドシェアの運行枠は承認済みのデータにし、台数を出庫のトランザクションで守る |
| [0028](../decisions/0028-emergency-share-trip-and-incident-flow.md) | 緊急の入口は端末だけで 110・119 の画面を開き、運用へ通知する。共有は乗車の終わりで止まるリンク。事故の報告は事業者を手伝う |
| [0029](../decisions/0029-masked-communications-identity-and-ratings.md) | 通話は自前の中継と 050 の番号で番号を隠す。顔の照合（1 日の最初の出庫と抜き打ち）と PIN、評価の低い組は二度と配車しない |
| [0030](../decisions/0030-realtime-grpc-bidirectional-stream-gateway.md) | アプリとの常時接続は gRPC の双方向ストリーム 1 本にし、Go の rt-gateway で受ける |
| [0031](../decisions/0031-per-stream-sequence-redelivery-push-and-sms.md) | 配信は受け手ごとの seq と TTL で順序と再送を持ち、正しさは API の読み直し。届かなければプッシュ、SMS は限る |
| [0032](../decisions/0032-ops-console-roles-limits-change-requests-and-audit.md) | 運用ツールはロールと上限、理由付きの一時的な権限、書き手と承認者を分ける変更のリクエスト。閲覧と監査を毎日照合する |
| [0033](../decisions/0033-osm-import-and-service-area-polygons.md) | OSM は週 1 回の検査付きで取り込む。営業区域・交通圏はバージョン付きの多角形にし、グリッドのセルのコピーと多角形で判定する |
| [0034](../decisions/0034-geocoding-provider-and-pickup-points.md) | 住所の検索は自前の API の後ろに 1 社の提供者。乗降は乗客が確認したピンだけを保存し、乗降地点は運用が確認したデータ |
| [0035](../decisions/0035-ml-feature-store-and-shadow-rollout.md) | 最初のモデルは勾配ブースティングで ETA を補正し、特徴量は 1 つのパイプラインで両方に書き、シャドー実行を経て展開する（S2） |
| [0036](../decisions/0036-location-privacy-keys-retention-and-audited-access.md) | 位置と個人情報は 6 種類の KMS の鍵と保持期間で分け、人が見る操作は理由・範囲・期限付きの許可と改ざんできない監査ログ |
| [0037](../decisions/0037-authentication-device-integrity-and-fraud-response.md) | 利用者の種類ごとに認証を分け、ドライバーは出庫のたびに端末の完全性を確認する。不正の自動の処置は配車・特典から外すまで |
| [0038](../decisions/0038-compute-on-fargate-and-data-stores.md) | Go のホットパスと Valhalla は Fargate（ARM64）。Aurora は `core` と `money`、リースの表はリージョンごと |
| [0039](../decisions/0039-city-cells-and-osaka-warm-standby.md) | 位置・索引・配車は都市ごとのセル。大阪は縮小したウォームスタンバイ。切り替えでは `region_gen` を上げ、進行中の乗車は端末から戻す |
| [0040](../decisions/0040-per-city-slis-and-slos.md) | SLO は都市ごとにイベントで数える。不変条件は SLO にせず 1 件で呼び出す |
| [0041](../decisions/0041-load-model-admission-control-and-prescaling.md) | 負荷は平常時のピーク × 場面の倍率。ホットパスは 2 倍を常に持ち、依頼は受け入れの上限で絞り、予定で事前に広げる |
| [0042](../decisions/0042-replay-and-shadow-gates-for-dispatch-and-pricing.md) | 配車と運賃の変更は、再生・シミュレーション・シャドー実行・`fare-replay` のゲートを通し、都市のウェーブで出す |
| [0043](../decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md) | フラグは release・ops・legal。legal は `legal_gate_records` がないと本番で有効にできない。緊急の入口はフラグで止めない |
| [0044](../decisions/0044-app-languages-and-rider-driver-phrases.md) | 乗客アプリの言語を切り替えられる形にする（MVP の言語は日本語と英語）。乗客とドライバーのやり取りは定型文の対訳で行い、自由な文を外の提供者で訳さない |

領域ごとの ADR は、8 節の番号の範囲で起票する。範囲を使い切ったら 0044 以降から振る。リポジトリ共通の決定（本家の名前・接頭辞・ドメインを使わない [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md) など）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

## 6. 主要フロー

### 6.1 配車の依頼から受諾まで

1. 乗客アプリが、乗車地・降車地（乗客が確認したピン）を送る。Pricing が運賃の目安（事前確定運賃なら確定の額）を返し、乗客が確認して依頼する。
2. API が都市の受け入れの上限を確認する（[ADR-0041](../decisions/0041-load-model-admission-control-and-prescaling.md)）。Trips が乗車を作る。アプリの決済なら `payment_pending` で与信を待ち、通れば `requested` にして配車のキューに入れる。
3. 配車が、区域の 2 秒のバッチの締めで、索引から候補を取り、ETA の行列を求め、候補の条件（E1〜E9）を適用し、組を最適化する。
4. 配車が、組ごとに Trips へ割り当てを提案する。Trips は、ドライバーの `(region_gen, assignment_epoch)` と供給・営業区域・運行枠を確認し直し、1 つのトランザクションでオファーを作る（`offered`。落ちたら `NOT_ELIGIBLE` などで返す）。
5. ドライバーアプリにオファーが届き、表示後に `OfferDelivered` を返す（5 秒で届かなければ取り下げ）。受諾は offer ID と epoch 付きで送られ、Trips が確定する（`accepted`。サーバーの期限は 16.5 秒）。時間切れと辞退は、そのドライバーを除いて次のバッチに戻す。探し始めてから 3 分か 10 回で `no_driver_found`。受諾後にドライバーが取り消したら、そのドライバーを除いて探し直し、3 分と 10 回を数え直す。

次の図は、1〜5 の流れを示す。

```mermaid
sequenceDiagram
  participant R as "乗客アプリ"
  participant P as "Pricing"
  participant API as "API"
  participant T as "Trips"
  participant D as "配車"
  participant I as "地理空間の索引"
  participant E as "ETA・経路"
  participant Dr as "ドライバーアプリ"
  R->>P: 乗車地・降車地（乗客が確認したピン）
  P-->>R: 運賃の目安（事前確定運賃なら確定の額）
  R->>API: 依頼
  Note over API: 都市の受け入れの上限を確認する（ADR-0041）
  API->>T: 乗車を作る
  opt アプリの決済
    Note over T: payment_pending で与信を待つ
  end
  T->>D: requested にして配車のキューに入れる
  Note over D: 区域の 2 秒のバッチの締め
  D->>I: 候補を取る
  D->>E: ETA の行列を求める
  Note over D: 候補の条件（E1〜E9）を適用し、組を最適化する
  D->>T: 割り当てを提案（組ごと）
  Note over T: (region_gen, assignment_epoch)、供給・営業区域・運行枠を確認し直す
  alt 落ちた
    T-->>D: NOT_ELIGIBLE など
  else 通った
    Note over T: 1 つのトランザクションでオファーを作る（offered）
    T->>Dr: オファー
    Dr->>T: OfferDelivered（5 秒で届かなければ取り下げ）
    Dr->>T: 受諾（offer ID と epoch 付き）
    Note over T: accepted に確定（サーバーの期限は 16.5 秒）
  end
  Note over D: 時間切れと辞退は、そのドライバーを除いて次のバッチに戻す。探し始めてから 3 分か 10 回で no_driver_found
```

### 6.2 乗車から精算まで

1. `accepted` → `arriving` → `arrived` → `on_trip` →（`awaiting_fare` →）`completed`。各遷移は Trips の遷移関数だけが行い、outbox から両方のアプリへ配る。通信が切れても、ドライバーアプリは到着・乗車の開始・降車を journal で進める。
2. 運賃は、事前確定運賃なら依頼時点の額、メーターの運賃なら降車の時点のメーターの額で確定する。額が未定のときは `awaiting_fare` でドライバーを解放する。
3. Payments が PSP で売上を確定する。事業者への精算は、月 2 回の締めでまとめる。

## 7. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **法令と認可**：運賃の規則、日本版ライドシェアの条件、位置情報の扱い、ドライバーの労働の位置づけ、代金の受け取りの形は、法務の確認待ち（[intent.md](../intent.md) の L1〜L9）。規則はデータで持ち、該当の経路は legal のフラグの裏に置き、`legal_gate_records` の記録後に有効にする（[ADR-0043](../decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md)）。
- **二重割り当て**：配車のタスクの二重、索引の遅れ、リージョンの切り替えでの epoch の増分の損失。遷移関数・`(region_gen, assignment_epoch)`・部分一意索引の 3 段と、1 分ごとの検査で守る（[ADR-0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md)、[ADR-0039](../decisions/0039-city-cells-and-osaka-warm-standby.md)）。
- **タクシーメーターとの連携**：メーターの運賃を、車載の機器から自動で受け取れるか、ドライバーの入力に頼るかで、運賃の正しさの保証が変わる。メーターの製造者との連携は未確定。入力はシャドー計算と照合する（[ADR-0019](../decisions/0019-meter-fare-sources.md)）。
- **流しとの両立**：タクシーは、アプリの配車の合間に流しで客を乗せる。空車・実車の状態がずれると、実車の車にオファーが届く。メーターの状態を取れない場合は、ドライバーの操作と時間切れ 2 回の自動の休憩に頼る（[ADR-0014](../decisions/0014-dispatch-eligibility-and-street-hails.md)）。
- **2 つの実装の条件の食い違い**：候補の条件を配車（Go）と Trips（TypeScript）の両方で判定する。共通の決定表のベクター（DT-DISP-001）で食い違いを CI で止め、本番は `NOT_ELIGIBLE` の件数で見る。
- **索引の分割の境界**：都市や分割の境界の近くの依頼は、隣の分割の候補を取りこぼしうる。S1 は都市ごとに 1 組で避け、S2 は halo で扱う（[geospatial-index.md](geospatial-index.md)）。
- **ETA の精度**：OSM の上の経路は、日本の細い経路や右折の制限で誤差が出うる。本家は、ルーティングエンジンの ETA に、実績との差を学習したモデルで補正をかけている（[DeepETA](https://www.uber.com/us/en/blog/deepeta-how-uber-predicts-arrival-times/)、2022-02、2026-09-27 に確認）。S1 は偏りの補正の表で NFR-003 を満たせるかを計測し、足りなければ E13 の ETA の補正を前倒しする。時刻に依存する行列は Valhalla の設定変更と PoC が必要である。
- **地図の提供者の利用条件**：商用地図の利用条件が、結果の保存や他の地図との併用を制限する（Google は併用の禁止と緯度経度のキャッシュの期限。[ADR-0005](../decisions/0005-maps-and-routing.md)）。乗車の行には乗客のピンだけを置き、提供者の内容は期限付きの表に分ける（[ADR-0034](../decisions/0034-geocoding-provider-and-pickup-points.md)）。
- **大阪への切り替え**：Aurora の計画外の切り替えは直近の書き込みを失い、古い主の書き込みの止め方はベストエフォート。端末の要約と journal での復元、`region_gen`、人の判断の切り替えで抑える。RTO の内訳と大阪の Fargate の容量は **未検証**（E12 の `dr-drill`）。
- **緊急通報**：運用担当の人手が足りなければ、NFR-010 の 30 秒を守れない。安全担当は 24 時間の当番にし、夜間も 2 人以上を置く（2026-09-28 に確定。[safety-and-trust.md](safety-and-trust.md) の 15 節）。人数で 30 秒を守れるかは、S1 の前の訓練で計る。

### 残る未解決事項

持ち越し（確認・計測・PoC で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 提携先の車両の数（S1 の規模の見直し） | 最初の提携先との契約後に、2 節の表を見直す |
| 法務の L1〜L9 | 法務。結論まで該当の Story の spec を承認しない |
| 時刻に依存する行列の精度と p99、日本全体の Valhalla のタイルの大きさと起動時間 | E4 の `timedep-matrix-poc`・`valhalla-pool-fargate` |
| 住所の検索・推計走行距離の提供者、番号の中継・顔の照合・SMS・PSP の提供者 | E4・E10・E1・E8 の PoC と選定 |
| 最適化の計算の時間（n = 500） | E5 の `solver-benchmark-500` |
| SNS・SQS の区間の遅れ（オファーの配信の予算） | E6 の計測 |
| Go の GC の停止を含む p99 | E3 の負荷試験 |
| RTO の内訳、大阪の Fargate の容量、東京の書き込みの止め方 | E12 の DR の訓練 |
| 費用の量（転送、LCU、ログ）と可観測性・セキュリティのサービスの額（単価は 2026-09-27 に Price List API で確認済み） | E12 の `cost-dashboard` |

**決めずに残したもの**：法務の L1〜L9 と、それに依存する項目（キャンセル料の名目、共有・顔の照合・稼働の地図の有効化、保持期間、日本版ライドシェアの枠の判定など）、税理士の確認（手数料の消費税の端数、適格請求書）。運輸局・提携先に確認する事実（無事故・無免停の確認方法、雨天・酷暑の読み方、車載のナビだけの事業者、端末の貸与）も、外の相手の答えが必要なので残した。

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 8. 領域の文書

持ち主は、どれも Dev が書き、「レビュー」の列のロールが確認する。ADR は下の範囲内で採番する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [rider-and-driver-apps.md](rider-and-driver-apps.md) | 画面の流れ、バックグラウンドでの位置の送信、バッテリー、外部のナビへの引き継ぎ、通信が切れたときの乗車の継続、リリースと強制の更新 | 0006〜0008、0044（範囲を使い切ったので 0044 から） | QA | E1、E9 |
| [location-ingestion.md](location-ingestion.md) | 約 4 秒ごとの送信、検証、重複と順序、道路への当てはめ、軌跡の保存と保持 | 0009〜0010 | QA、セキュリティ | E3 |
| [geospatial-index.md](geospatial-index.md) | グリッドのセルの索引、分割、リース、再構築、検索の API | 0011〜0012 | QA | E3、E14 |
| [dispatch-and-matching.md](dispatch-and-matching.md) | バッチのマッチング、候補の条件、オファーと時間切れ、流しとの両立、判断の記録と再生 | 0013〜0015 | QA | E5、E6 |
| [eta-and-routing.md](eta-and-routing.md) | ETA の種類、Valhalla の運用、速度の表、精度の計測、推計走行距離 | 0016〜0017 | QA | E4 |
| [pricing-and-fares.md](pricing-and-fares.md) | メーターの運賃、事前確定運賃、迎車料金、変動運賃、バージョン付きの規則、端数 | 0018〜0020 | QA、法務の窓口 | E7 |
| [trips-lifecycle.md](trips-lifecycle.md) | ステートマシン、割り当ての確定、取り消し、タイマー、outbox、通信が切れたときの継続と復元 | 0021〜0022 | QA | E6 |
| [payments-and-payouts.md](payments-and-payouts.md) | PSP、与信と確定、返金、代金の受け取りの形、台帳、精算、照合 | 0023〜0025 | QA、お金の持ち主 | E8 |
| [supply-and-operators.md](supply-and-operators.md) | 事業者・営業所・車両・ドライバー、書類、出庫の判定、管理画面、日本版ライドシェアの運行枠 | 0026〜0027 | QA | E2、E12 |
| [safety-and-trust.md](safety-and-trust.md) | 乗車の共有、緊急通報、本人確認、評価、番号を隠した通話、事故の報告 | 0028〜0029 | QA、安全の持ち主 | E10 |
| [notifications-and-realtime-push.md](notifications-and-realtime-push.md) | 常時接続、順序と再送、オファーの配信、車の位置、プッシュ通知、SMS | 0030〜0031 | QA | E6、E9 |
| [support-and-operations-tools.md](support-and-operations-tools.md) | 乗車の調査、訂正と返金、軌跡の監査付きの閲覧、変更のリクエスト、問い合わせ | 0032 | QA、セキュリティ | E11 |
| [maps-and-geodata.md](maps-and-geodata.md) | OSM の取り込み、ODbL、住所の検索、乗降地点、区域の多角形 | 0033〜0034 | QA | E4 |
| [ml-platform.md](ml-platform.md) | ETA の補正のモデル、需要予測、特徴量、シャドー実行（S2） | 0035 | QA | E13 |
| [security.md](security.md) | 脅威モデル、認証、位置のプライバシー、鍵、監査ログ、データのライフサイクル、不正 | 0036〜0037 | セキュリティ | E1、E3、E10、E12 |
| [infrastructure.md](infrastructure.md) | AWS の構成、実行基盤、都市のセル、大阪への災害復旧、費用 | 0038〜0039 | Ops | E1、E12 |
| [observability.md](observability.md) | ログ、メトリクス、トレース、SLI、アラート、合成監視 | 0040 | Ops | E1 |
| [capacity.md](capacity.md) | 負荷モデル、部品ごとの必要量、受け入れの上限、負荷試験 L1〜L11 | 0041 | Ops | E5、E12 |
| [delivery.md](delivery.md) | CI/CD、ゲート（再生・シャドー評価・`fare-replay`）、都市のウェーブ、フラグ、アプリのリリース | 0042〜0043 | QA、Ops | E1 |
| [data-model.md](data-model.md) | データモデルの正本：規約、全体の ER 図、横断的な不変条件、位置の置き場所。領域ごとのテーブルと ER 図は [data-model/](data-model/) | なし（各領域の ADR を参照する） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計工程ごとの決定の記録（既定案、推奨案で確定） | なし | — | — |

## 9. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。領域の文書の Story の候補は、この番号で書く。

| Epic | 中身 |
| --- | --- |
| E1 基盤とビルド | AWS・Terraform・CI（Go・TypeScript・契約・ステートマシンのベクター）、Aurora `core`・`money`、KMS の 6 種類の鍵、認証の骨格、監査ログ、可観測性、フラグ（release・ops・legal）と `legal_gate_records`、アプリのリリースとバージョンの方針、SMS のワンタイムコード |
| E2 事業者と供給 | 事業者・営業所・車両・ドライバーの登録、書類の確認、出庫の判定とセッション、点呼、事業者の管理画面、振込先 |
| E3 位置と索引 | 位置の取り込みと検証、Kinesis、軌跡と当てはめ、索引とリースと再構築、検索、需給の集計、位置閲覧の許可、端末の完全性 |
| E4 地図と ETA | Valhalla のタイルと配信、ETA と補正と精度、推計走行距離、OSM と ODbL、住所の検索と乗降地点、区域の多角形 |
| E5 配車 | バッチの周期とリース、候補の条件、最適化、提案、判断の記録、再生・市場のシミュレーション・シャドー実行、受け入れの上限 |
| E6 乗車とリアルタイム | ステートマシン、割り当ての確定、タイマー、outbox、取り消し、journal と復元、オファーの手順、常時接続、車の位置、プッシュ通知、不変条件の検査 |
| E7 運賃 | バージョン付きの運賃の規則、金額の型、距離制とシャドー計算、事前確定運賃、価格グループ、迎車料金、メーターの連携、変動運賃（legal のフラグ）、水準の報告、`fare-replay` |
| E8 決済と精算 | PSP のラッパー、与信と確定、追加の請求、キャンセル料、台帳、締めと振込、照合、代金の受け取りの形（legal のフラグ） |
| E9 アプリ | 乗客とドライバーの画面、バックグラウンドの位置とバッテリー、オファーの画面、ナビの引き継ぎ、journal、ステートマシンのベクター、流しの実車（タクシーだけ） |
| E10 安全と信頼 | 緊急の入口と受け付け、乗車の共有（`legal.l4.share_trip`）、PIN、番号を隠した通話、メッセージ、評価、顔の照合（`legal.l4.driver_face_check`）、報告と事故、異常の検知、不正スコア |
| E11 サポートと運用ツール | 運用画面、ロールと上限、一時的な権限、乗車の調査、軌跡の監査付きの閲覧、変更のリクエスト、訂正と返金、問い合わせ、監査の照合 |
| E12 日本版ライドシェアと GA の準備 | 日本版ライドシェア（要件、運行枠、台数、拡大、運賃、配車の条件。legal のフラグ）と、GA の準備（負荷試験 L1〜L11、大阪と DR の訓練、予定の拡大、侵入試験、両リージョンの削除、費用） |
| E13 機械学習（S2） | 特徴量のストア、ETA の残差の補正のモデルと影の展開、需要予測と表示 |
| E14 複数の都市への展開（S2） | 都市のセルを 12 地域へ、パーティション表と halo、都市のウェーブの配備、都市ごとの区域と運賃のデータ |
| E15 配車と安全の S2 の改善 | 降車の近い実車の候補、予報の自動取り込み、事故の疑いの検知、VoIP の通話、公平さの項、QUIC |
