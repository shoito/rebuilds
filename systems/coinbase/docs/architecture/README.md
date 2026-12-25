# Architecture: Coinbase

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。設計工程ごとの決定の記録は [design-log.md](design-log.md) にある。データモデルの正本は [data-model.md](data-model.md)、品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。用語は[前提知識の資料](../primer/index.html)の用語集に置く。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部システムの関係。中身の部品は 1.2 節に描く。

```mermaid
flowchart TB
    user["個人の投資家<br/>アプリ・Web・API"]
    mm["法人・マーケットメイカー<br/>API（P1）"]
    staff["運用者・CS・コンプライアンス・財務<br/>運用画面"]
    sys["本システム<br/>販売所、取引所、台帳、保管、入出金、監視"]
    chain["Bitcoin と Ethereum のネットワーク<br/>自前のノード経由"]
    bank["提携銀行・信託銀行<br/>入金の口座、出金、信託"]
    prov["提供者<br/>eKYC、チェーン分析、トラベルルール、<br/>参照価格、HSM・MPC"]
    vasp["他の交換業者<br/>トラベルルールの相手"]
    reg["当局・自主規制団体<br/>報告、届出"]

    user --> sys
    mm --> sys
    staff --> sys
    sys <--> chain
    sys <--> bank
    sys <--> prov
    prov <--> vasp
    sys --> reg
```

### 1.2 コンテナ

主要なコンテナと、その間の呼び出し。大阪の DR の構成は infrastructure の領域で描く。

```mermaid
flowchart TB
    app["アプリ・Web・API の利用者"]
    ops["運用画面<br/>CS・承認・コンプライアンス"]
    edge["エッジ<br/>CloudFront・AWS WAF・NLB"]
    api["API の層（Fargate）<br/>app-api、trading-api、ws-gateway、ops-api"]
    domain["ドメインのサービス（Fargate）<br/>identity、order-gateway、ledger、brokerage、<br/>funding、wallet-orchestrator、compliance、surveillance"]
    me["マッチング（EC2・Rust）<br/>板ごとの sequencer と engine、レプリカの engine"]
    msk[("Amazon MSK<br/>入力の記録、出力の記録")]
    workers["非同期（Fargate）<br/>ledger-poster、md-publisher、deposit-watcher、<br/>rebalancer、reconcilers、relay"]
    aurora[("Aurora<br/>core、ledger、kyc-vault")]
    vk[("Valkey<br/>セッション、板のコピー、レート制限")]
    s3[("S3<br/>スナップショット、記録の保管、書き出し")]
    signer["署名の境界<br/>ホットとウォームの signer（HSM・MPC）"]
    cold["コールド<br/>ネットワークにつながない署名のセレモニー"]
    nodes["ノード（EC2）<br/>Bitcoin Core、Ethereum の実行と合意のクライアント"]
    ext["外部<br/>銀行・信託・eKYC・チェーン分析・<br/>トラベルルール・参照価格"]

    app --> edge
    ops --> edge
    edge --> api
    api --> domain
    domain --> aurora
    domain --> vk
    domain --> me
    me --> msk
    msk --> me
    msk --> workers
    workers --> aurora
    workers --> vk
    me --> s3
    domain --> signer
    domain --> nodes
    workers --> nodes
    domain --> ext
    ext -->|"Webhook"| domain
    domain -.->|"署名依頼のバンドル"| cold
```

| コンテナ | 責務 |
| --- | --- |
| エッジ（CloudFront、AWS WAF、NLB） | TLS の終端、ボットとレート制限、Web の静的な資産。板の配信の WebSocket と取引の API は NLB で受ける（遅れを減らす） |
| `app-api` | アプリと Web の入口。セッションの検証、`actor_id` の決定、画面ごとの集約。ドメインのサービスの公開の関数だけを呼ぶ |
| `trading-api` | 取引の REST の API（注文、取り消し、照会）。API キーの署名（`<Brand>-Signature`）の検証、キーごとのレート制限 |
| `ws-gateway` | 板・約定・ローソク足の配信と、本人の注文と約定の通知の WebSocket。銘柄ごとの通し番号を付けて配る |
| `ops-api` | 運用画面の入口。期限付きの権限、理由の入力、全操作の監査ログ（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md) を引き継ぐ） |
| `identity` | 口座開設、eKYC の提供者との連携と確認の状態、ログイン（パスキー、TOTP）、セッション、端末、API キー、退会（kyc-and-accounts の領域） |
| `order-gateway` | 注文の検査（刻み、最小の数量、価格帯、口座の状態）、拘束の記帳、冪等、sequencer への送信（[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)） |
| `ledger` | 複式簿記の仕訳、口座と残高、拘束、冪等な記帳の API。ledger の Aurora に書くのはこのサービスだけ（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)） |
| `brokerage` | 販売所の価格の提示と受け入れ、在庫の上限、スプレッドの調整（[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md)） |
| `funding` | 日本円の入出金（提携銀行のアダプター、利用者ごとの振込先の口座番号、出金の依頼）、信託の依頼（fiat-and-banking の領域） |
| `wallet-orchestrator` | 入金アドレスの払い出し、出金状態の管理、署名の依頼の組み立て、方針の判定、承認の集め、ブロードキャスト、ウォレットの間の移し替え（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)、[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)） |
| `compliance` | スクリーニング（制裁、チェーン分析）、トラベルルールの通知、取引の監視規則、疑わしい取引の届出の案件（aml-and-travel-rule の領域） |
| `surveillance` | 板の入力と約定の記録から、見せ玉・仮装売買・相場操縦の兆しを見つけ、案件にする（market-surveillance の領域） |
| `sequencer`（板ごと） | 板の入力に通し番号と時刻を付け、MSK の入力の記録に書き、書けたら受け付けを返す（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)） |
| `engine`（板ごと） | 入力の記録を番号の順に読み、板を変え、約定と注文の状態を出力の記録に書く。決定的（[ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md)） |
| レプリカの `engine` | 別の AZ で同じ入力を読み、出力の要約を本番と比べる。本番が止まったら引き継ぐ（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)） |
| MSK | 板ごとの入力の記録（1 つの区画）と出力の記録。3 AZ にコピーする。正本の記録は S3 にも移して長く持つ |
| `ledger-poster` | 出力記録の約定と取り消しを冪等キーで台帳に記帳する |
| `md-publisher` | 出力の記録から板の差分・約定・ローソク足を作り、Valkey のレプリカと `ws-gateway` に流す（market-data の領域） |
| `deposit-watcher` | 自前のノードから新しいブロックを読み、入金を見つけ、承認数・確定を追い、巻き戻りを見つける（[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)） |
| `rebalancer` | ウォレットの段階ごとの残高と目標を比べ、移し替えの依頼を作る（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)） |
| `reconcilers` | 拘束と未約定の注文、台帳とウォレット（チェーン）、台帳と銀行・信託の照合 |
| `relay` | outbox を読み、SNS へ流す |
| 署名の境界 | ホット（自動、上限付き）とウォーム（人の承認）の signer。方針と承認を確認し直してから署名する。別の AWS アカウントに置く（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)） |
| コールド | ネットワークにつながない機器と、複数の人と場所での署名のセレモニー。オンラインとは、署名の依頼と署名した取引のバンドル（QR や記録媒体）だけでやり取りする |
| ノード | BTC と ETH のそれぞれ 2 台以上の自前のノード（別の AZ）。入金の確認、手数料の見積もり、ブロードキャスト |
| Aurora core | 口座、本人確認の状態、注文の記録、出金と入金の状態、宛先の許可リスト、販売所の提示、コンプライアンスの案件。FORCE RLS |
| Aurora ledger | 口座、仕訳、残高、拘束、照合結果。`ledger` のサービスだけが書く |
| Aurora kyc-vault | 本人確認書類の参照、氏名・住所・生年月日、口座番号。エンベロープ暗号化。読む関数は監査の行を同じトランザクションで書く（[Workday の保管庫](../../../workday/docs/architecture/my-number-vault.md)の形） |
| Valkey | セッションのコピー、板のコピー（配信と販売所の参照）、レート制限。失ってよい（正本にしない） |
| S3 | エンジンのスナップショット、入力・出力記録の長期の保管、書き出し。大阪へコピーする |

原則は 6 つ。

- **板の正本は、順序をつけた入力の記録である。** 板の状態は記録から作り直せるレプリカで、sequencer が番号を付けて記録に書けた入力だけが板を変える。スナップショットは早く戻るための手段で、正本ではない（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)）。
- **お金の正本は台帳で、板は台帳を書かない。** エンジンは約定を出力するだけで、残高に触れない。注文の前に台帳が拘束を書き、約定の後に台帳が約定を記帳する。2 つは冪等キーと照合でつなぐ（[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)、[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)）。
- **鍵は方針の後ろに閉じる。** 署名鍵は署名の境界の中にだけあり、境界は方針と承認を自分で確認する。外から届く依頼を信じない（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)）。
- **ネットワークにつながる額を小さく保つ。** ホットは日々の出金に必要な分だけにし、残りはコールドに置く。割合の上限は `legal.*` の値で持つ（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)）。
- **チェーンは遅れ、巻き戻る。** 入金は閾値まで待ち、自前のノードで確認する。出金はブロードキャストの後も確定まで追い、作り直しは前の取引が確定しえないと分かってからにする（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)、[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)）。
- **法的に未決の値を設定とデータの型で分けて持つ。** コールドの割合、信託の額、トラベルルールの対象、確認の方式は `legal.*` の値と、口座・状態の種類で持ち、法務の結論でコードを書き直さずに切り替える。

### 1.3 主要な流れ

**A. 取引所の注文から約定と記帳まで**

指値の買いの注文が、板にある売りの注文と約定し、台帳に記帳されるまで。拘束は sequencer の前、記帳はエンジンの後に置く。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant OG as order-gateway
    participant L as ledger（Aurora）
    participant S as sequencer（BTC/JPY）
    participant K as MSK の記録
    participant E as engine（BTC/JPY）
    participant P as ledger-poster
    participant M as md-publisher

    U->>OG: 指値の買い 0.1 BTC、1,000 万円、client_order_id
    OG->>OG: 刻み・最小の数量・価格帯・口座の状態を検査する
    OG->>L: 拘束 100 万円。available が足りるときだけ更新する
    L-->>OG: 拘束を書いた（order_id、冪等キー）
    OG->>S: 注文の入力（order_id、拘束の ID）
    S->>K: seq を付けて書く（acks=all）
    K-->>S: 書けた
    S-->>OG: 受け付け（seq）
    OG-->>U: received（order_id、seq）
    K->>E: seq の順に入力を渡す
    E->>E: 価格・時間の優先で突き合わせる。自己約定を防ぐ
    E->>K: 出力：約定（trade_seq、価格は板の注文の価格）、注文の状態
    K->>P: 約定
    P->>L: 約定の記帳。冪等キーは pair と trade_seq
    K->>M: 約定と板の差分
    M-->>U: 配信（銘柄ごとの通し番号）
```

1. `order-gateway` は、`(account_id, client_order_id)` の一意制約で重複を止める。同じ値の再送には最初の結果を返す（[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)）。
2. 買いの指値は「数量 × 指値」を、売りは数量を拘束する。手数料は受け取る資産から引く（買い手は暗号資産、売り手は日本円）ので、拘束に追加しない（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)、ADR-0004 の 2026-11-15 の注記）。成行の買いは、金額の指定ならそのすべてを、数量の指定なら数量 × 価格帯の上限を拘束する。注文の行の正本は core の `orders` で、`order-gateway` が先に `pending_submit` で書く（[ADR-0017](../decisions/0017-order-row-states-across-clusters.md)）。拘束は ledger の Aurora の 1 つのトランザクションで、拘束の行と仕訳（`available` から `hold` へ）を冪等キー `order:<order_id>:hold` で書く。
3. sequencer は板ごとに 1 つだけ動き（epoch で囲う）、入力に `seq` と時刻を付けて MSK の区画に書く。書けてから受け付けを返す。拘束を書いた後に sequencer へ届かなかった注文は、`reconcilers` が同じ `order_id` で再送するか、取り消して拘束を戻す（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)）。
4. エンジンは、入力番号の順に、価格の良い順・同じ価格なら `seq` の順に突き合わせる。約定の価格は板にあった注文の価格で、テイカーの指値との差は買い手の拘束に戻る。同じ利用者の注文がぶつかったら、自己約定の防止の指定で取り消す（[ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md)）。
5. `ledger-poster` は約定ごとに 1 つの仕訳を書く。買い手の `hold:JPY` から売り手の `available:JPY`（手数料を引く）、売り手の `hold:BTC` から買い手の `available:BTC`（手数料を引く）、手数料の収益。冪等キーは `(pair, trade_seq)` で、再実行しても 2 度書かない（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)）。
6. 約定から台帳の記帳まで p99 1 秒（NFR-005）。記帳前の数量は、画面には「約定済み、反映中」と出し、出金にも次の注文にも使わせない。
7. レプリカのエンジンは、同じ入力から出力の要約（ハッシュチェーン）を作り、本番と入力の番号ごとに比べる。食い違ったら板を止める（NFR-003。[runbooks/market-halt.md](../runbooks/market-halt.md)）。

**B. 暗号資産の出金（承認と署名）**

許可リストの宛先への BTC の出金が、スクリーニング、方針、承認、署名、ブロードキャスト、確定を通るまで。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant W as wallet-orchestrator
    participant L as ledger
    participant C as compliance
    participant A as 承認者
    participant SG as signer（ホット・ウォーム）
    participant N as 自前のノード

    U->>W: 出金の依頼（許可リストの宛先、0.5 BTC、パスキーの確認）
    W->>L: 拘束 0.5 BTC＋出金の手数料
    L-->>W: 拘束を書いた
    W->>C: スクリーニング（宛先のスコア、制裁）とトラベルルールの通知
    C-->>W: 通過（スコア、通知の ID）
    W->>W: 方針を判定する（額、宛先の登録からの時間、端末、頻度、ホットの上限）
    alt ホットの自動の上限内
        W->>SG: 署名の依頼（出金の ID、方針の判定記録）
    else 上限を超える
        W->>A: 承認の依頼
        A-->>W: 額の段数の承認（作成者と別、それぞれ署名付き）
        W->>SG: 署名の依頼（承認の署名付き）
    end
    SG->>SG: 方針と承認の署名を検証し直す
    SG-->>W: 署名した取引
    W->>N: ブロードキャスト（2 台以上）
    N-->>W: 取引の ID、承認数の追跡
    W->>L: 承認数を満たしたら、拘束からホットウォレットの口座へ記帳する
    W-->>U: 完了の通知
```

1. 宛先は、登録から 24 時間（既定。P4）を過ぎた許可リストの中にだけ置ける。登録と変更は、パスキーの確認とメールの通知を要する（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)）。
2. スクリーニングを通らない出金（制裁の一致、チェーン分析のスコアが閾値を超える、トラベルルールの通知を送れない相手）は、`compliance_review` に止め、コンプライアンスの担当が判断する。止めた間も拘束は戻さない（法務の L5・L6）。
3. 方針は `wallet-orchestrator` と署名の境界の両方で判定する。境界内の判定は、承認者の署名、方針のバージョン、出金の ID の重複防止（同じ出金の ID に 2 度署名しない）を確認する（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)）。
4. 結果が分からないブロードキャストは作り直さない。BTC は同じ入力の取引だけ（手数料の引き上げ）、ETH は同じ nonce の取引だけを、新しく作ってよい（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)）。
5. 出金の依頼からブロードキャストまで、ホットで支払えるものは p95 30 分（承認とコンプライアンスの待ちを除く。NFR-008）。ホットの残高が足りない大きな出金は、ウォームからの補充か、コールドのセレモニーの後になる（最長 24 時間を目安にする）。

**C. 暗号資産の入金（承認数と巻き戻り）**

利用者ごとの入金アドレスに届いた ETH が、確定を待って残高に入るまで。巻き戻りの経路も含む。

```mermaid
sequenceDiagram
    participant X as 送り手
    participant N as 自前のノード 2 台
    participant D as deposit-watcher
    participant C as compliance
    participant L as ledger
    participant U as 利用者

    X->>N: 利用者の入金アドレスへ 2 ETH
    N-->>D: 新しいブロック（入金を含む）
    D->>D: 入金を見つける（detected）。2 台の結果を比べる
    D->>C: 送り手のスクリーニング、トラベルルールの情報の確認
    D-->>U: 入金を確かめ中（使えない）
    loop ブロックごと
        N-->>D: 先頭ブロック、確定した（finalized）ブロック
        D->>D: 入金のブロックが現在のチェーンにあるかを確認する
    end
    alt 確定に届き、スクリーニングを通った
        D->>L: 入金記帳（冪等キーは chain、取引の ID、出力の番号）
        L-->>U: 使える残高に入る
    else 記帳前に入金のブロックがチェーンから外れた
        D->>D: 入金を取り消す（reorged）。記帳はしていない
    else 記帳後に外れた（深い巻き戻り）
        D->>L: その額を拘束し、仮勘定に置く
        D->>D: 入金記帳を止め、運用に通知する
    end
```

1. BTC は 3 承認で記帳し、6 承認で出金に使えるようにする。ETH は合意のクライアントの「確定（finalized）」のブロックに入ったら記帳する（本システムの値。本家の値は**未検証**。[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)）。
2. 記帳は、自前のノード 2 台が同じブロックの ID と入金を返したときだけ行う。食い違えば記帳を止める。外部の提供者の結果は、ノードの遅れと分かれの監視にだけ使う。
3. 記帳後の巻き戻りは、閾値の選び方からまれである。起きたら、その額を拘束して仮勘定に置き、その資産の入金記帳を止め、[runbooks/chain-reorg.md](../runbooks/chain-reorg.md) に従う。
4. ETH の入金アドレスから利用者用ホットウォレットへの集約（sweep）は、記帳とは別の内部の移し替えとして、`rebalancer` の依頼で行う（方式は `eth-deposit-sweep-poc`）。

**D. 販売所の購入**

1. 利用者が「0.01 BTC を買う」を押すと、`brokerage` は板のコピーと参照価格からスプレッドを足した価格を、期限（既定 10 秒）付きの提示（`quote_id`）として返す（[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md)）。
2. 利用者が期限内で受け入れると、`brokerage` は ledger の 1 つのトランザクションで、利用者の日本円と本システムの在庫の口座（`house_inventory:BTC`）の間の仕訳を書く。提示を 2 度使えないよう、`quote_id` を冪等キーにする。
3. 販売所の取引は板を通らない。本システムの在庫が上限に近づくと、提示のスプレッドを広げ、上限で提示を止める。在庫のヘッジは MVP で持たない（P3、法務の L7）。

**E. 日本円の入金と出金**

1. 利用者ごとに、提携銀行の振込先の口座番号（仮想の口座番号）を払い出す。銀行の着金の通知（API）を受け、口座番号から利用者を決め、名義の照合（振込の依頼人の名義と、本人確認の氏名のカナ）を通ったら記帳する。名義の違う振込は記帳せず、組戻しの手続きに回す（fiat-and-banking の領域）。
2. 出金は本人の名義の口座にだけ送る。拘束 → 提携銀行の API への依頼（冪等の依頼番号）→ 結果の照会 → 記帳。結果が分からないときは依頼し直さず、照会で確認する（[Stripe の ADR-0018](../../../stripe/docs/decisions/0018-payout-execution-via-banking-partner.md) の形）。
3. 利用者の日本円の残高の合計を、毎営業日、信託の額と比べ、足りない分の信託を依頼する（計算は法務の L3）。

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 板と約定の優先 | Coinbase Exchange の板は連続の先着順で、受け付けた順に価格・時間の優先で約定する | [Exchange Matching Engine](https://docs.cdp.coinbase.com/exchange/concepts/matching-engine) |
| 約定の価格 | 板にあった注文の価格で約定する（テイカーの価格ではない） | 同上 |
| 自己約定の防止 | 同じ利用者の注文は約定しない。テイカーの指定が優先し、`dc`（既定）・`co`・`cn`・`cb` を選べる | 同上 |
| 注文の状態 | `received`（エンジンに届いた）→ `open`（残りが板にある）→ `done`（約定し終えたか、取り消された） | 同上 |
| 配信の通し番号 | 銘柄ごとに増える整数。抜けは取りこぼし、小さい番号は順序の入れ替わり。板の同期には `level2` の経路を勧める | [Exchange WebSocket Feed](https://docs.cdp.coinbase.com/exchange/websocket-feed/overview) |
| 板の配信経路 | `level2` は認証が要り、すべての更新を届ける。認証の不要な `level2_batch` は 50ms ごとにまとめて送る | [Channels](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels) |
| 取引所の置き場所と配備 | 米国の現物の取引所は AWS の US-EAST-1。注文の口・エンジン・配信の AZ の ID に use1-az4 を挙げる。配備は月・水・木の 14 時（米国東部）。どれも予告なく変わるとする | [Exchange Systems & Operations](https://docs.cdp.coinbase.com/exchange/introduction/systems-operations) |
| マッチングエンジンの 2026 年 5 月の停止 | 1 つの配置グループの Raft のクラスタが、1 つの AZ の障害で定足数を失い、数時間止まった（報道でだけ確認した） | [InfoQ](https://infoq.com/news/2026/06/coinbase-aws-failure-postmortem)（本家のブログは**未検証**。[infrastructure.md](infrastructure.md) の 3 節） |
| 宛先の帳簿の待ち | 国際の取引所（INTX）の帳簿の行は `PENDING` の 24 時間後に `ACTIVE` になる。個人向けの許可リスト（選んで有効にする、新しい宛先の 48 時間の保留）はヘルプのページを取得できなかった | [INTX Get Address Book](https://docs.cdp.coinbase.com/api-reference/international-exchange-api/rest-api/address-book/get-address-book)。個人向けは**未検証**（[withdrawals.md](withdrawals.md) の 3 節） |
| 手数料の段階 | メイカーとテイカーの率は 30 日の取引高で段階に分かれる。手数料を取る資産と端数の規則は**未検証** | [Get fees](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/fees/get-fee)（[ledger-and-balances.md](ledger-and-balances.md) の 3 節） |
| 日本の事業 | 2023 年 1 月に止めると発表した（報道でだけ確認した） | [Bloomberg](https://www.bloomberg.com/news/articles/2023-01-18/coinbase-stops-japan-operations-after-slump-in-digital-assets)、[CNBC](https://www.cnbc.com/2023/01/18/crypto-exchange-coinbase-says-it-will-halt-japan-operations-.html) |
| サポートの委託先からの漏えい | 2025 年 5 月、米国外のサポートの委託先の担当者が買収され、利用者のデータを持ち出した。鍵とウォレットには触れられなかった | [Help Net Security](https://www.helpnetsecurity.com/2025/05/15/coinbase-suffers-data-breach-gets-extorted/)（届出の本文は**未検証**） |
| マッチングエンジンの実装、言語、配置、遅れの値 | 公式資料で確認できなかった | **未検証** |
| コールドの割合、鍵の保管方式、出金の承認の段階、入金の承認数 | 公式資料で確認できなかった | **未検証** |
| 預かり資産の額、取引高 | 二次資料でだけ見つけた | **未検証** |

いずれも 2026-11-15 に確認。統合工程（2026-11-15）で、板と約定の優先・約定の価格・自己約定の防止・注文の状態（Matching Engine）、配信の通し番号（WebSocket Feed）、`level2` と `level2_batch`（Channels）、置き場所と配備（Systems & Operations）、INTX の帳簿の 24 時間を公式資料で読み直して確認した。報道だけの項目と**未検証**の項目はそのままにした。この設計は振る舞いを参考にするが、本家のコード・データ・ライブラリは使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 自己約定の防止の既定 | `dc`（小さいほうを取り消し、大きいほうを減らす） | 既定は新しいほうの取り消し（`cancel_newest`）。`cancel_oldest`・`cancel_both`・`decrement` も選べる | 利用者に最も予想しやすい。板にある注文の時間の優先を壊さない（[ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md)） |
| 販売所 | 本家の簡単な売買の画面の価格の作り方は**未検証** | 板のコピーと参照価格にスプレッドを足した期限付きの提示。板を通らない | 日本の販売所の形にする（[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md)。法務の L8） |
| 扱う資産 | 多数の暗号資産とトークン | BTC と ETH 本体だけ | MVP の範囲（intent） |
| ヘッダーと API キーの名前 | 本家の名前を含む | `<Brand>-Signature`、`<brand>_live_` | リポジトリ共通の ADR-0006 |
| サポートの担当の参照 | 委託先の担当者が利用者のデータを広く引けた（報道） | CS の画面は問い合わせに必要な項目だけを出し、本人確認書類と口座番号は保管庫の画面で、期限付きの権限と理由でだけ見る | 本家の 2025 年の事故（security の領域） |
| データの所在 | 国ごとに**未検証** | すべて日本（東京、DR は大阪） | 日本の交換業者にする |
| 取引所の置き場所 | US-EAST-1 | 東京、DR は大阪 | 日本の交換業者にする（[infrastructure.md](infrastructure.md) の 3 節） |
| エンジンの冗長 | 1 つの配置グループの Raft のクラスタ（報道） | 板ごとに単一の書き手のエンジンと、別の AZ のレプリカのエンジン。板ごとに本番の AZ を互い違いにする | 1 つの物理の障害で板を止めない（[ADR-0072](../decisions/0072-matching-placement-across-azs.md)） |
| 板のすべての差分配信 | 認証が必要である（`level2`）。認証なしは 50ms のまとめ（`level2_batch`） | 認証なしで、まとめずに配る（`book`） | 日本の利用者の多くは画面で板を見る。認証なしで NFR-002 の速さを出す（[ADR-0021](../decisions/0021-market-data-feed-and-book-seq.md)） |
| 個人の宛先の許可リスト | 選んで有効にする（**未検証**） | 必須（P4） | 乗っ取りの後の即時の出金を止める（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)） |
| 新しい宛先の待ち時間 | 個人 48 時間（**未検証**）、INTX 24 時間 | 24 時間（P4） | ADR-0008 の既定 |
| 手数料の段階 | 30 日の取引高の段階 | MVP は段階を 1 つにする。段階は P1（マーケットメイカー）の結論の後（P8） | 個人だけの MVP では段階の効果が小さい（[ADR-0027](../decisions/0027-fee-schedules-and-rounding.md)） |
| 手数料を取る資産 | **未検証** | 受け取る資産から引く（買い手は暗号資産、売り手は日本円）。拘束に手数料を足さない | 拘束の額と受け取りの額を、それぞれ 1 つの資産で閉じる（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)、ADR-0004 の 2026-11-15 の注記） |

## 2. 規模の段階

| 段階 | 稼働の口座 | 預かりの暗号資産（円換算） | 預かりの日本円 | 板 | 板の入力（注文と取り消し）の最大 | 約定の最大 | 配信の接続 | 暗号資産の入出金 | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 30 万 | 1,500 億円 | 150 億円 | 2（BTC/JPY、ETH/JPY） | 3,000 件/秒（全体）、平均 100 件/秒 | 300 件/秒、30 万件/日 | 2 万 | 入金 5,000 件/日、出金 4,000 件/日 | 東京の 3 AZ。板ごとに sequencer と engine を 1 組、レプリカの engine を別の AZ に 1 つ。MSK 3 ブローカー。Aurora は core・ledger・kyc-vault。ノードは BTC・ETH とも 2 台。大阪に Aurora Global Database、S3 のレプリカ、待機のノード |
| S2 | 150 万 | 7,500 億円 | 750 億円 | 10（銘柄の追加後） | 3 万件/秒 | 3,000 件/秒 | 10 万 | 入金 3 万件/日、出金 2 万件/日 | 板を EC2 の組に分けて置く（1 台に数板）。ledger のホットな口座をスロットに分ける（[Stripe の ADR-0016](../../../stripe/docs/decisions/0016-hot-accounts-and-ledger-sharding.md)）。配信を銘柄ごとの組に分ける |
| S3 | 500 万 | 2.5 兆円 | 2,500 億円 | 50 | 10 万件/秒 | 1 万件/秒 | 50 万 | 入金 10 万件/日、出金 7 万件/日 | ホットな板は専用の EC2。ledger を口座の持ち主のハッシュで分ける。入力記録の方式を見直す（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md) の `decide_after`） |

- 数値は本システムの想定である。国内の会員の合計は、2025 年 2 月に稼働の口座 約 740 万、預かりの暗号資産 約 3.49 兆円、金銭等 約 2,931 億円、現物の取引高 約 1.92 兆円/月だった（[intent.md](../intent.md) の出典）。1 口座あたりの預かりの暗号資産は約 47 万円になる。S1 は稼働の口座の約 4% と見込み、1 口座 50 万円として 1,500 億円にした。S3 は市場の大きな部分（稼働の口座の約 7 割）を取ったときの上の限りで、達する見込みではない。
- 預かりの日本円は、会員の合計の比（金銭等 ÷ 暗号資産 ≒ 8%）から、暗号資産の 1 割と置いた。
- 約定の数：S1 の取引高を市場の 4%（約 770 億円/月、約 25 億円/日）と置き、1 約定の平均を 1 万円（マーケットメイカーの小さな約定が多い）と見て、約 25 万件/日。余裕を見て 30 万件/日にした。最大は、相場の急変の 1 分の平均を、普段の平均（約 3.5 件/秒）の 85 倍ほどと置いた 300 件/秒。
- 板の入力：注文と取り消しは、約定の 30 倍と見込む（マーケットメイカーは注文を出しては取り消す）。平均は 30 万 × 30 ÷ 86,400 ≒ 104 件/秒。最大は急変の時の 30 倍で 3,000 件/秒。1 つの板の sequencer と engine は、最大のすべてを 1 つの板が受けても足りるように作る（`engine-latency-poc` で確認する）。
- 入出金は、稼働の口座の 2〜3% が 1 日に 1 回入金か出金すると見込んだ。日本円の入出金は暗号資産と同じほどの数と見込む（fiat-and-banking の領域で確認する）。
- ホットとウォームの合計は、利用者の暗号資産の `legal.hot_ratio_max`（翻訳の資料の 5%。法務の L2）を超えない。S1 で最大 75 億円になる。本システムは、ホットの自動署名で使える額を、それより小さい目標（既定は利用者の暗号資産の 1%、S1 で 15 億円）に置く。侵害時の損失の上限を決めるのはこの値である（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)）。

### 2.1 費用モデル

約定 1 件、出金 1 件、稼働の口座 1 つの月あたりの原価を次の和で見る。単価は capacity の領域で、AWS の東京の公開の価格と提供者の見積もりから入れる。

```
約定あたりの原価 = 板の入力（sequencer、MSK の書き込みとレプリカ、engine とレプリカの engine の EC2）× 約定あたりの入力の数（約 30）
               ＋ 記帳（Aurora ledger の仕訳 1 件、拘束の解放）
               ＋ 配信（md-publisher、ws-gateway の転送）
出金あたりの原価 = 署名（HSM・MPC の提供者の料金、署名の境界の部品）
               ＋ スクリーニング（チェーン分析の照会料金）＋ トラベルルールの通知料金
               ＋ チェーンの手数料（利用者から受ける出金の手数料との差は本システムが持つ）
               ＋ 承認の人の時間（上限を超える出金だけ）
口座あたりの月の原価 = 本人確認（eKYC の 1 回の料金を口座の寿命で割る）＋ 監視（取引の監視、制裁の照合）
                     ＋ 台帳と明細の保管 ＋ 通知 ＋ CS の人の時間
固定の原価 = ノード（BTC・ETH の各 2 台と大阪の待機。大きなディスク）＋ HSM・MPC の固定の料金
           ＋ コールドのセレモニーの場所と人 ＋ 外部の監査とペンテスト
```

- 最も大きいのは、固定の原価（ノード、HSM・MPC、コールドのセレモニー、監査）と、出金あたりの提供者の料金、CS とコンプライアンスの人の時間と見込む。約定あたりの原価は、入力の数（マーケットメイカーの注文と取り消し）に比例し、レート制限の段階とメイカーの手数料が主な制御の手段になる。
- S1 の本番の AWS の費用は、月 約 8 万 USD（±50%。本システムの見積もりで、単価は**未検証**）と置く。[capacity.md](capacity.md) の 8 節の内訳の和は約 5.5 万 USD で、この幅の下側にある。差は未検証の項目（ノード、署名の境界、外への転送、Aurora ledger の型）の幅で、E16 の `cost-baseline` で確認するまで幅を狭めない。提供者の料金（HSM・MPC、eKYC、チェーン分析、トラベルルール）は選定の後に capacity の領域で入れる。目標は、約定あたりの基盤の原価（提供者を除く）を、テイカーの手数料の既定（約定の額の 0.1%。本システムの値）の 1 割以下に置くことである。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 注文の受け付けの速さ | `trading-api` が注文を受けてから、入力の記録に書けた受け付けを返すまで p99 20ms・p50 5ms（東京の中、拘束の記帳を含む）。取り消しも同じ | [ADR-0002](../decisions/0002-sequencer-and-event-journal.md)、[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)。`engine-latency-poc` で確認する |
| NFR-002 | 板の配信の速さ | 入力の記録への書き込みから、配信の接続への送信まで p99 50ms。エンジンの 1 入力の処理 p99 100µs | market-data の領域 |
| NFR-003 | エンジンの決定性 | 同じスナップショットと入力の列から、出力の要約が一致しない件数 0。本番とレプリカのエンジンの要約の食い違い 0。日次のすべてのリプレイで食い違い 0 | [ADR-0002](../decisions/0002-sequencer-and-event-journal.md)、[ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md) |
| NFR-004 | 残高の二重使用なし | 使える残高が負になった件数 0。拘束の和と必要額の和の違い 0（5 分ごとの照合）。拘束は `source_type` ごとに比べる：`order` は未約定の注文の必要額、`withdrawal`・`fiat_withdrawal` は手続き中の出金額、`reorg`・`legal` は案件の記録（[ADR-0029](../decisions/0029-hold-kinds-and-withdrawal-restrictions.md)）。販売所の受け入れは 1 つのトランザクションで記帳し、拘束を残さない（[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md)）。DB のフェイルオーバー、MSK の障害のときも 0 | [ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md) |
| NFR-005 | 台帳の正しさと約定の反映 | 貸借が一致しない仕訳 0。約定から台帳の記帳まで p99 1 秒。約定の記帳の重複 0、欠落（出力の記録にあって台帳にない約定）が 1 分を超える件数 0 | [ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md) |
| NFR-006 | 照合 | 台帳と利用者用ウォレット（チェーン）の照合を、ホットとウォームは 1 時間ごと、コールドは毎日。台帳と銀行・信託の照合を毎営業日。説明のつかない差を翌営業日に 0 にする（仮勘定に置き、期限で人が確認する） | segregation-and-reconciliation の領域 |
| NFR-007 | ネットワークにつながる額 | ホットとウォームの利用者の暗号資産の割合が `legal.hot_ratio_max` を超える時間 0（10 分ごとに計る）。ホットの自動署名で使える額は、既定で利用者の暗号資産の 1% まで | [ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)。法務の L2 |
| NFR-008 | 出金 | 二重出金 0。許可リストの外部宛先への出金 0。ホットで支払える出金の依頼からブロードキャストまで p95 30 分（承認とコンプライアンスの待ちを除く）。上限を超える出金は 24 時間以内（営業日） | [ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md) |
| NFR-009 | 入金 | 閾値（BTC 3 承認、ETH の確定）に届いてから記帳まで p95 5 分。巻き戻りで消えた入金が使われた件数 0 | [ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md) |
| NFR-010 | 可用性 | 取引所（注文と取り消し）と販売所 月間 99.95%、板の配信 月間 99.95%、入出金の受け付け 月間 99.9%、運用画面 月間 99.5%。予定した板の停止（銘柄の設定変更）は数えない | 本家の SLA は確認しなかった（**未検証**） |
| NFR-011 | 耐久性と復旧 | 受け付けを返した注文・取り消しの消失 0（AZ の障害を含む）。AZ の障害で、板の再開まで RTO 5 分（レプリカのエンジンへの切り替え）。リージョン障害で、板は止めてから大阪で再開する RTO 4 時間、台帳の RPO 1 分（Aurora Global Database）、入力の記録の RPO はレプリケーション遅延（目標 1 秒）で、失った入力は利用者に取り消しとして通知する | infrastructure の領域、[ADR-0002](../decisions/0002-sequencer-and-event-journal.md) |
| NFR-012 | 自己約定 | 同じ利用者（同じ口座、同じ法人の口座の組）の売りと買いの約定 0 | [ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md) |
| NFR-013 | 公正さ | sequencer の番号の順と違う順でエンジンが処理した入力 0。特定の利用者だけの速い経路 0（どの入口も同じ sequencer を通る） | [ADR-0002](../decisions/0002-sequencer-and-event-journal.md) |
| NFR-014 | 鍵と署名 | 1 人で署名できる経路 0。方針外の署名 0。署名の境界の外での鍵マテリアルの平文 0 | [ADR-0007](../decisions/0007-signing-service-and-key-custody.md) |
| NFR-015 | スクリーニング | スクリーニングとトラベルルールの判定のない出金の署名 0。スクリーニングのない入金記帳 0（提供者の障害の間は記帳を止める） | aml-and-travel-rule の領域。法務の L5・L6 |
| NFR-016 | 個人データ | 本人確認書類・口座番号が保管庫の外（ログ、CS の画面、分析の基盤）に出たイベント 0。運用者の参照は全件が監査の行を持つ | kyc-and-accounts、security の各領域 |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 言語（サービス） | TypeScript（Hono＋Zod）。ドメインごとのパッケージを持つ 1 つのコードベースを、入口・Worker ごとのサービスとして出す | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 題材をまたいで、エージェントと人が同じツールで検証できる。マイクロサービスは、小さなチームとエージェントには重い |
| 言語（マッチング） | Rust。`engine-core`（I/O のない純粋な crate）、`sequencer`、`engine-host` | GC の停止がなく、遅れの裾を抑えられる。所有権でデータの競合を型で止め、検査付きの整数の演算で桁あふれを止める（[ADR-0001](../decisions/0001-platform-and-stack.md)） | コンパイルが遅く、修正の往復が増える（Uber の題材が Go を選んだ理由）。代わりに、コアを小さな純粋な crate に閉じ、プロパティベーステスト（proptest）とリプレイの比較で誤りを機械で落とす。Rust のタスクを eval に入れる |
| 実行基盤（マッチング） | ECS on EC2（コンピューティング最適化専用インスタンス、板ごとに CPU を固定）。レプリカは別の AZ | Fargate では CPU の固定と遅れの裾を制御できない（[ADR-0001](../decisions/0001-platform-and-stack.md)） | ECS のタスク定義と Terraform は他の題材と同じツールで書ける |
| 入力と出力の記録 | Amazon MSK（板ごとの区画、`acks=all`、`min.insync.replicas=2`、冪等の producer）。S3 に長く移す | 順序と耐久性を汎用管理のサービスで持つ。順序をつけるのは自前の sequencer（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)） | 手元と CI で Testcontainers の Kafka を使える。自前の複製の記録（Raft）は、エージェントが書くには誤りが見つけにくい |
| DB | Aurora PostgreSQL 18。core・ledger・kyc-vault の 3 クラスタ。FORCE RLS と `SET LOCAL`、ID は UUIDv7、transactional outbox、金額は `numeric(38,0)` | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md) | 拘束と仕訳の貸借の一致を DB の制約で持てる。エージェントの書き忘れを DB が落とす |
| キャッシュ | ElastiCache Valkey | 他の題材と同じ。失ってよい部品 | 題材をまたいで同じツールで検証できる |
| 非同期 | outbox → SNS・SQS（ドメインのイベント）。板の出力は MSK を直接読む | 他の題材と同じ | 同上 |
| 署名 | 署名の境界を別の AWS アカウントに置き、ホットとウォームは HSM か MPC の提供者、コールドはネットワークにつながない機器。方式は `custody-signing-poc` で選ぶ | [ADR-0007](../decisions/0007-signing-service-and-key-custody.md) | 方針の判定を純粋な関数と決定表にし、表駆動テストで全行を確認する。署名鍵にはエージェントも開発環境も触れない |
| ノード | Bitcoin Core、Ethereum の実行のクライアントと合意のクライアント（種類は `node-ops-poc` で選ぶ）。EC2 と大きな NVMe | 合意の規則を自前で書かない（[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)） | regtest と開発用チェーンを手元と CI で動かせ、チェーンの巻き戻りを試験で作れる |
| エッジ | CloudFront、AWS WAF（Bot Control）、NLB（取引の API と WebSocket） | 他の題材と同じ。取引の経路は遅れを減らす | 題材をまたいで同じツールで検証できる |
| 外部 | 提携銀行・信託銀行、eKYC、チェーン分析、トラベルルールの通知、参照価格の提供者。どれもアダプターの後ろ | [ADR-0011](../decisions/0011-external-providers-boundary.md) | アダプターの契約をモデル（シミュレーター）にし、エージェントが提供者なしでエンドツーエンドで試せる |
| アプリ | iOS・Android は React Native（TypeScript）、Web は React | 他の題材（メルカリ、X、Uber）と同じ形 | ネイティブの 2 つのコードベースは、小さなチームとエージェントに重い |
| IaC | Terraform | infrastructure の領域 | 題材をまたいで同じツールで検証できる |
| 可観測性 | OpenTelemetry（ADOT）→ CloudWatch・AMP・Managed Grafana | observability の領域 | 同上 |
| フラグ | AWS AppConfig（`release.*`、`ops.*`、`legal.*`） | 他の題材と同じ | 同上 |
| テスト | Vitest・fast-check、Rust の proptest とリプレイのツール（`engine-replay`）、自前の参照実装（`engine-ref`：素直な板、`ledger-ref`）、Testcontainers（PostgreSQL 18、Valkey、Kafka）、bitcoind の regtest、Ethereum の開発用チェーン、`chain-sim`・`bank-sim`・`screening-sim`、k6 と自前の注文の負荷の生成器、Playwright・Maestro | [quality.md](../quality.md) | 正しさを、実装と別の参照・リプレイ・シミュレーターで判定するので、エージェントが自分のテストに合わせて誤りを隠せない |

## 5. 主な決定

どれも `proposed`（2026-11-15。人の承認を待つ）。0001〜0011 は最初の設計の起票で、下の表に置く。領域ごとの ADR（0012〜0076）は 7 節の番号の範囲で起票し、一覧は [decisions/README.md](../decisions/README.md) にある。空けた番号は 0016、0030、0038（履行保証暗号資産の額の計算。法務の L2 の後）、0051、0067（漏えい等の報告手順。法務の L11 の後）。統合工程（2026-11-15）で、既存の ADR に日付入りの注記を追加した（[design-log.md](design-log.md)）。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 共通の基盤を引き継ぎ、サービスは TypeScript の 1 つのコードベースで出す。マッチングの部品だけを Rust で書き、ECS on EC2 に置く。Aurora は core・ledger・kyc-vault の 3 クラスタ |
| [0002](../decisions/0002-sequencer-and-event-journal.md) | 板ごとに 1 つの sequencer が入力に通し番号と時刻を付け、MSK に書けてから受け付ける。エンジンは記録から作り直せるレプリカで、スナップショットとリプレイで戻り、レプリカのエンジンの要約で決定性を常に確認する |
| [0003](../decisions/0003-matching-rules-and-self-trade-prevention.md) | 価格・時間の優先、板の注文の価格での約定、MVP の注文の種類、価格帯、刻みと最小の数量、自己約定の防止（既定は新しいほうの取り消し）、板の状態（取引中・取り消しだけ・停止） |
| [0004](../decisions/0004-order-entry-holds-and-idempotency.md) | 注文は sequencer の前に台帳で拘束を書き、`client_order_id` で冪等にする。拘束と注文の残りを照合で常に合わせ、届かなかった注文は再送するか取り消す |
| [0005](../decisions/0005-ledger-balances-and-trade-settlement.md) | Stripe とメルカリの台帳を引き継ぎ、資産ごとの貸借の一致、`available`・`hold` の口座、約定ごとに 1 回の記帳、利用者の財産と本システムの財産の口座の分け、日本円の信託との照合を追加する |
| [0006](../decisions/0006-wallet-tiers-and-cold-ratio.md) | ウォレットをホット・ウォーム・コールドの 3 段にし、ネットワークにつながる額の上限を `legal.*` の値で持ち、`rebalancer` が 10 分ごとに目標へ寄せる。履行保証暗号資産は別のコールドウォレットに置く |
| [0007](../decisions/0007-signing-service-and-key-custody.md) | 署名の方針と依頼の流れを自前で作り、鍵は別のアカウントの署名の境界に閉じる。境界の中で方針と承認を確認し直す。HSM・MPC・オンチェーンのマルチシグの選定は PoC の後に決める |
| [0008](../decisions/0008-withdrawal-pipeline-and-approvals.md) | 出金をステートマシンにし、拘束 → スクリーニング → 方針 → 額による承認 → 署名 → ブロードキャスト → 確定の順に進める。宛先は許可リストだけ。結果が分からない取引は作り直さない |
| [0009](../decisions/0009-deposits-confirmations-and-own-nodes.md) | 入金は利用者ごとのアドレスで受け、自前のノード 2 台で確認し、BTC は 3 承認、ETH は確定で記帳する。記帳後の巻き戻りは拘束と仮勘定で扱う。ノードは汎用クライアントを使う |
| [0010](../decisions/0010-brokerage-quotes-and-inventory.md) | 販売所は板を通らない期限付きの提示にし、受け入れを台帳の 1 つのトランザクションで記帳する。在庫は上限とスプレッドの広げで持ち、MVP ではヘッジしない |
| [0011](../decisions/0011-external-providers-boundary.md) | eKYC、銀行・信託、チェーン分析、トラベルルール、参照価格の提供者はアダプターの後ろに置き、判定と状態は自前で持つ。提供者の障害の間は、入出金を止める側に倒す |

リポジトリ共通の決定（開発プロセス、ブランチモデル、本家の名前・接頭辞を使わない規則の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)、本家の実装を核に使わない規則の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Stripe | 複式簿記の台帳（[ADR-0003](../../../stripe/docs/decisions/0003-double-entry-ledger.md)）、冪等（[ADR-0004](../../../stripe/docs/decisions/0004-idempotency.md)）、ホットな口座の分け方（[ADR-0016](../../../stripe/docs/decisions/0016-hot-accounts-and-ledger-sharding.md)）、3 者の照合と仮勘定（[ADR-0017](../../../stripe/docs/decisions/0017-three-way-reconciliation-with-suspense.md)）、提携銀行での振込（[ADR-0018](../../../stripe/docs/decisions/0018-payout-execution-via-banking-partner.md)）、エンベロープ暗号化と鍵の階層（[ADR-0019](../../../stripe/docs/decisions/0019-vault-encryption-and-key-hierarchy.md)） |
| メルカリ | 預かりの台帳と一回の振り替え（[ADR-0003](../../../mercari/docs/decisions/0003-escrow-and-double-entry-ledger.md)）、法的に未決の型を `legal.*` で持つ形 |
| Auth0 | 運用者の期限付きの権限と、エージェントが本番に経路を持たないこと（[ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)） |
| Workday | 本人確認書類の保管庫の形（[my-number-vault.md](../../../workday/docs/architecture/my-number-vault.md)） |
| Uber | ホットパスを別の言語で書く判断と、その言語の数の上限（[ADR-0001](../../../uber/docs/decisions/0001-platform-and-stack.md)） |
| Figma | 1 つの書き手が通し番号を付け、記録に書いてから確定する形（[architecture/README.md](../../../figma/docs/architecture/README.md) の 2 節） |

## 6. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **ホットウォレットの侵害**：署名鍵、署名の境界、方針の判定の誤り、承認者の乗っ取りで、ネットワークにつながる資産が流れ出る。2024 年 5 月の国内の流出の例がある。ホットの額の上限、境界の中での方針の再確認、承認者の端末の鍵、出金のレート制限、異常の時の全出金停止で、損失をホットの上限内に閉じる（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)、[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)、[runbooks/hot-wallet-compromise.md](../runbooks/hot-wallet-compromise.md)）。
- **内部者による持ち出し**：運用者・委託先の担当者が、利用者のデータや承認の権限を悪用する。本家の 2025 年の事故がこの形である。常設の権限を持たせず、参照の範囲を絞り、2 人の承認と監査で抑える（security の領域）。
- **エンジンの非決定性**：ハッシュの順序、浮動小数点、時計、スレッド、ライブラリの更新で、リプレイの結果が本番と違う。`engine-core` を純粋な crate に閉じ、レプリカのエンジンの要約の比較と日次リプレイで見つける（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)）。
- **拘束と板の食い違い**：拘束を書いた後に sequencer に届かない注文、エンジンが取り消したのに拘束が戻らない注文。照合（5 分ごと）と、`order_id` での再送で抑える（[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)）。
- **sequencer の二重化**：切り替え時に 2 つの sequencer が同じ板に書く。epoch の囲い（MSK のトランザクションの producer の fencing）と、エンジンでの番号の連続の検査で、古い書き手の入力を捨てる。
- **チェーンの巻き戻りと分かれ**：深い巻き戻り、ノードの分かれ、ノードの遅れ。閾値、2 台の比較、外部の監視、記帳の停止で抑える（[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)）。
- **出金の取り違え**：宛先の書き換え（利用者の端末のマルウェア）、詰まった取引の作り直しによる二重出金。許可リストと待ち時間、取引の作り直しの規則で抑える（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)）。
- **不公正取引**：見せ玉、仮装売買、相場操縦、内部者取引。監視の規則と、役職員の取引の制限で抑える（法務の L7）。
- **法令の移行**：開業の前後に、資金決済法から金融商品取引法への移行が施行される。業の名前、報告、資本の規律が変わる（法務の L1）。法令の言葉と値を `legal.*` と規則表に集め、コードの書き直しを減らす。
- **提供者への依存**：HSM・MPC、eKYC、チェーン分析、トラベルルールの提供者の障害・終了。アダプターの契約と、障害の間に止める側に倒す既定で抑える。外部への委託の管理は法務の L13。

### 残る未解決事項（2026-11-15）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L19） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| PM の決定（P1〜P14。2026-12-23 に PM が決定。P1〜P4：法人の口座、API キーの出金権限、販売所のヘッジ、宛先の待ち時間。P5 以降は領域の文書から追加した問いと、本システムの既定値の合意（P14）） | [intent.md](../intent.md) の「PM の確認済みの決定」 |
| MSK の `acks=all` の p99 と、エンジンの処理の速さ、レプリカのエンジンの遅れ | E9 の前の `engine-latency-poc`。NFR-001 を満たさなければ、入力記録の方式を見直す ADR を書く |
| 鍵の保管と署名の方式（HSM・MPC・オンチェーンのマルチシグ）と提供者 | E6 の前の `custody-signing-poc`（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)） |
| ETH の入金アドレスの方式と集約の費用 | E5 の前の `eth-deposit-sweep-poc` |
| ノードのクライアントの種類と運用 | E5 の前の `node-ops-poc` |
| ホットの自動署名上限（既定 1%）、承認の段階の額 | custody-and-keys・withdrawals の領域。財務・Ops・コンプライアンスと合意 |
| 費用の実績（単価は**未検証**） | E16 の `cost-baseline` |
| 本家の振る舞いで未確認のもの（エンジンの実装、コールドの割合、承認数、出金の承認の段階） | 公式資料で確認できなかった。本システムの値を使う |

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

工程 2 で、下の表の 1 行ごとに 1 つの文書を書く。領域の担当は、下の表の番号の範囲内で ADR を採番する（範囲外に出るときは、この表を先に更新する）。持ち主は、どれも Dev が書き、「レビュー」の列のロールが確認する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| `matching-engine.md` | `engine-core` の板の型、注文の種類と期限、約定の規則、自己約定の防止、価格帯、板の状態（取引中・取り消しだけ・停止）、銘柄の設定、スナップショットの形式、リプレイのツール、レプリカのエンジンと切り替え | 0012–0016 | QA | E9 |
| `order-entry-and-risk.md` | 注文の検査、拘束の額の計算（指値・成行）、冪等、sequencer への送信と再送、レート制限の段（個人・API・マーケットメイカー）、口座の状態による止め、注文の照会 | 0017–0020 | QA | E8 |
| `market-data.md` | 板の差分と全体、約定、ローソク足、配信の通し番号と取りこぼしの回復、`ws-gateway` の接続と上限、日々の売買高の公表（法務の L1） | 0021–0023 | QA、Ops | E10 |
| `brokerage-quotes.md` | 販売所の価格の作り方（板のコピー、参照価格、スプレッド）、提示の期限、受け入れの記帳、在庫の上限、在庫の調整（法務の L7・L8）、表示 | 0024–0026 | QA、法務 | E11 |
| `ledger-and-balances.md` | 勘定科目（資産ごと、利用者・本システム・ウォレット・仮勘定）、仕訳の型、拘束、約定の記帳、手数料の表と端数、明細と利用者への年間の報告書（法務の L10）、相続・差押え（法務の L14） | 0027–0030 | QA、財務、法務 | E4 |
| `segregation-and-reconciliation.md` | 台帳とチェーン（ウォレットの段階ごと）、台帳と銀行・信託、拘束と注文の照合、仮勘定、日本円の信託の額の計算（法務の L3）、分別管理の日次報告（法務の L2） | 0031–0033 | QA、財務、法務 | E13 |
| `custody-and-keys.md` | ウォレットの段階と上限、鍵の作成とセレモニー、鍵マテリアルの分け方と場所、署名の境界、方針の言語と決定表、承認者の鍵、移し替え（`rebalancer`）、履行保証暗号資産（法務の L2）、提供者の選定（法務の L13） | 0034–0038（範囲外：0076） | セキュリティ、財務、法務 | E6 |
| `deposits.md` | 入金アドレスの払い出し（BTC の導出、ETH の方式）、入金の状態、閾値、巻き戻りの扱い、集約、入金のスクリーニングとトラベルルールの情報（法務の L5） | 0039–0041 | QA、セキュリティ | E5 |
| `withdrawals.md` | 出金のステートマシン、宛先の許可リストと待ち時間、利用者の出金の手数料の表と、見積もりを使った手数料の引き上げの判断、方針と承認の段階、取引の作り直しの規則、詰まった取引、利用者への説明（法務の L12） | 0042–0045 | QA、セキュリティ、法務 | E7 |
| `chain-nodes-and-confirmations.md` | ノードの構成と台数、クライアントの選定、同期と更新、2 台の比較、外部の監視、先頭ブロックと確定の追跡、ノードからの手数料の見積もり（`fee-estimator`）、ブロードキャスト | 0046–0048 | Ops、セキュリティ | E5 |
| `fiat-and-banking.md` | 提携銀行のアダプター、利用者ごとの振込先の口座番号、名義の照合、組戻し、出金の依頼と結果、信託銀行との連携（法務の L3）、銀行の営業日 | 0049–0051 | QA、財務、法務 | E3 |
| `kyc-and-accounts.md` | 口座開設、eKYC の方式と状態（法務の L4）、再確認、法人の口座（P1）、ログインと端末、API キー、`kyc-vault`、退会と保持（法務の L11）、未成年（法務の L12） | 0052–0054 | セキュリティ、法務 | E2 |
| `aml-and-travel-rule.md` | 制裁の照合、チェーン分析のスクリーニングと閾値、取引の監視規則、疑わしい取引の届出の案件（法務の L4・L6）、トラベルルールの通知と受け取り（法務の L5）、提供者の障害時の既定 | 0055–0058 | QA、コンプライアンス、法務 | E12 |
| `market-surveillance.md` | 板の入力と約定の記録からの兆しの検出（見せ玉、仮装売買、相場操縦、価格の急変）、案件と調査、役職員の取引の制限、インサイダー取引の規制への備え（法務の L7） | 0059–0061 | コンプライアンス、法務 | E14 |
| `regulatory-compliance-japan.md` | 法令の枠組みと移行（法務の L1）、当局と自主規制団体への報告、`legal.*` の値の一覧と変更の手順、税務署への提出の書類（法務の L10。利用者への年間の報告書は ledger-and-balances）、システムのリスクと外部への委託（法務の L13）、自主規制の規則（法務の L9） | 0062–0064 | 法務、コンプライアンス | E15 |
| `security.md` | 脅威モデル（ウォレット、承認者、内部者、利用者の乗っ取り、宛先の書き換え）、アカウントの分け方、運用者の期限付きの権限と監査、CS の画面の参照範囲、個人データの扱い、漏えいの対応 | 0065–0067 | セキュリティ | E1、E16 |
| `observability.md` | ログ・メトリクス・トレース、SLI の計測（受け付け、配信、記帳、照合、ウォレットの割合）、正しさの監視（要約の比較、照合）、外形監視、シークレットを含まない計測の型 | 0068–0069 | Ops | E1、E16 |
| `capacity.md` | 負荷モデル（相場の急変、マーケットメイカーの入力、入出金のピーク）、部品ごとの必要量、費用モデルと単価、負荷試験 | 0070 | Ops | E16 |
| `infrastructure.md` | AWS のアカウントとネットワーク、マッチングの EC2 の配置、MSK、3 つの Aurora、ノード、署名の境界のアカウント、egress（銀行・提供者・ノードの P2P）、DR（大阪）と板の再開、段階を上げる基準 | 0071–0073 | Ops、セキュリティ | E1、E16 |
| `delivery.md` | CI/CD、段階のデプロイ（エンジンは板の停止の時間に入れ替える）、スキーマ変更、フラグ（`release.*`・`ops.*`・`legal.*`）、署名の方針と規則表のリリース方法、アプリのリリース | 0074–0075 | QA、Ops | E1、E16 |
| `data-model.md`・`data-model/` | データモデルの正本 | なし（各領域の ADR を参照する） | QA | 全 Epic |
| [`design-log.md`](design-log.md) | 設計工程ごとの「決定」の記録（工程 3 から） | なし | なし | なし |

- 範囲の空きは 5 節に書いた。次に採番する ADR は、各領域の範囲の空いた番号か、範囲を広げた後の番号である。
- 範囲を決めたときに、既存の `decisions/` に 0012 以降の番号がないことを確認した（2026-11-15）。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E16 が MVP（S1）。各 Epic の品質の重点と合否基準は [quality.md](../quality.md) の 5 節にある。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS・Terraform・CI（TypeScript と Rust）、3 つの Aurora と RLS、outbox、フラグ、監査ログ、運用画面の骨格、署名の境界のアカウント、大阪の最小構成 |
| E2 | アカウントと本人確認：口座開設、eKYC、ログイン、端末、API キー、`kyc-vault`、退会 |
| E3 | 日本円の入出金と信託：提携銀行、振込先の口座番号、名義の照合、出金、信託の依頼 |
| E4 | 台帳と残高：勘定科目、仕訳、拘束、約定の記帳、手数料、明細と報告書 |
| E5 | チェーンのノードと入金：ノード、入金アドレス、承認数と確定、巻き戻り、集約 |
| E6 | 保管と署名：ウォレットの段階、署名の境界、方針、承認者の鍵、キーセレモニー、`rebalancer`、履行保証暗号資産 |
| E7 | 暗号資産の出金：宛先の許可リスト、出金のステートマシン、承認の段階、ブロードキャストと追跡、手数料 |
| E8 | 注文の受付とリスクの確認：注文の検査、拘束、冪等、再送し、レート制限 |
| E9 | マッチングエンジンと sequencer：`engine-core`、sequencer、MSK の記録、スナップショットとリプレイ、レプリカのエンジン、板の停止と再開 |
| E10 | 板の配信と API：REST と WebSocket、板の差分、約定、ローソク足、通し番号 |
| E11 | 販売所：価格の提示、受け入れ、在庫の上限、表示 |
| E12 | AML とトラベルルール：スクリーニング、制裁、取引の監視、届出の案件、トラベルルールの通知 |
| E13 | 分別管理と照合：台帳とチェーン・銀行・信託の照合、仮勘定、日次の報告 |
| E14 | 不公正取引の監視：兆しの検出、案件、役職員の取引の制限 |
| E15 | 法令の対応と報告：法令の移行、当局・自主規制団体への報告、税の書類、`legal.*` の手順 |
| E16 | 本番の準備と GA の判定：負荷試験（相場の急変）、DR の訓練（板の再開）、キーセレモニーの監査、外部のペンテスト |
| E17 以降（MVP の後） | 銘柄の追加とトークン、積立、法人の大口の取引と外部でのヘッジ、板寄せでの再開、貸借 |
