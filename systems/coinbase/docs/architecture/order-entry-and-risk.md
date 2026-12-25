# Order entry and risk: Coinbase

注文の受付とリスクの確認の設計。全体像は [README.md](README.md) にある。拘束と冪等の方式は [ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md) で決めている。この文書は、注文の行と拘束の書き方（[ADR-0017](../decisions/0017-order-row-states-across-clusters.md)）、取り消し（[ADR-0018](../decisions/0018-cancel-idempotency-and-early-cancel.md)）、口座の取引の制限（[ADR-0019](../decisions/0019-account-trading-restrictions.md)）、レート制限の段（[ADR-0020](../decisions/0020-rate-limit-tiers-and-cancel-budget.md)）を決める。

## 1. 範囲

この領域が持つもの：

- `trading-api` と `app-api` から `order-gateway` に届いた注文と取り消しの検査
- 拘束の額の計算と、拘束の API の呼び出し
- `client_order_id` の冪等、注文の行の状態、sequencer への送信と再送
- 取り消し（1 件、口座のすべて）、先に届いた取り消し
- 口座の取引の制限による止め
- レート制限の段（画面、API、マーケットメイカー）と、口座ごとの板の注文数
- 注文と約定の照会

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 約定の規則、エンジンの中の検査（正本） | [matching-engine.md](matching-engine.md) |
| 拘束の仕訳、手数料の表と端数、約定の記帳 | [ledger-and-balances.md](ledger-and-balances.md)（[ADR-0027](../decisions/0027-fee-schedules-and-rounding.md)） |
| API キーの発行と権限、`<Brand>-Signature` の鍵、ログイン、口座の状態の持ち主 | kyc-and-accounts |
| 板の配信、REST の板・約定・ローソク足 | [market-data.md](market-data.md) |
| 注文数と取り消しの比などの不公正取引の兆し | market-surveillance |

## 2. 要件

| NFR | この領域に効くこと |
| --- | --- |
| NFR-001 | `trading-api` が注文を受けてから、入力の記録に書けた受け付けを返すまで p99 20ms・p50 5ms（拘束を含む）。取り消しも同じ |
| NFR-004 | 使える残高が負になった件数 0。拘束の和と必要額の和の違い 0（5 分ごとの照合）。DB のフェイルオーバー、MSK の障害のときも 0 |
| NFR-010 | 取引所（注文と取り消し）月間 99.95% |
| NFR-013 | 特定の利用者だけの速い経路 0。どの入口も同じ `order-gateway` と sequencer を通る |

intent の守るべき振る舞いのうち、「`available` はどの時点でも 0 以上」と「拘束の和は未約定の注文の残りの必要額と一致する」の注文の部分をこの領域が持つ。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| REST のレート制限 | 公開エンドポイントは IP ごとに 1 秒 10（バースト 15）。認証の必要な口は profile ごとに 1 秒 15（バースト 30）。`/fills` は 1 秒 10（バースト 20）。超えると 429 | [Rate limits](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits)（2026-11-15） |
| 注文の状態 | `received`（エンジンに届いた）→ `open` → `done` | [Exchange Matching Engine](https://docs.cdp.coinbase.com/exchange/concepts/matching-engine)（2026-11-15） |
| 注文の作成の API の項目（`client_oid`、期限の種類、`post_only`、`stp`） | 注文の API のページを確認できなかった | **未検証** |
| 板の注文数の上限、切断の時の取り消し | 確認できなかった | **未検証** |

- API の段階の値は、本家の認証の必要な口の値（1 秒 15、バースト 30）を個人の API の既定にする（[ADR-0020](../decisions/0020-rate-limit-tiers-and-cancel-budget.md)）。

## 4. 設計

### 4.1 受け付けの流れと遅れの予算

注文 1 件が受け付けを返すまでの部品と、それぞれの遅れの予算（p99）。時刻は `trading-api` が受けた時を 0 にした目安である。合計が NFR-001 の 20ms に収まるように置いた。

```mermaid
sequenceDiagram
    participant C as 利用者（API）
    participant T as trading-api
    participant V as Valkey（レート制限）
    participant G as order-gateway
    participant CO as Aurora core
    participant LE as Aurora ledger
    participant S as sequencer

    C->>T: 0ms 注文（client_order_id、署名）
    T->>T: 1.5ms まで 署名と時刻の検証
    T->>V: 2.5ms まで 段階の GCRA
    T->>G: 注文
    G->>G: 3ms まで 設定のコピーで検査
    G->>CO: 6ms まで 注文の行（pending_submit）と制限の確認
    G->>LE: 11ms まで 拘束（条件付きの更新）
    G->>S: 17ms まで seq を付けて MSK に書く
    S-->>G: 受け付け（seq）
    G-->>C: 18ms まで received（order_id、seq）
    G-)CO: 応答後 accepted に更新
```

| 区間 | 予算（p99） | 備考 |
| --- | --- | --- |
| 署名と時刻の検証 | 1.5ms | API キーのシークレットのコピーは `trading-api` のメモリに持つ（kyc-and-accounts） |
| レート制限 | 1ms | Valkey の 1 往復（4.8 節） |
| 検査 | 0.5ms | 銘柄の設定と板の状態のコピー（4.2 節） |
| 注文の行と制限の確認 | 3ms | core の 1 回の commit（[ADR-0017](../decisions/0017-order-row-states-across-clusters.md)） |
| 拘束 | 5ms | ledger の 1 回の commit（ADR-0004） |
| sequencer | 6ms | MSK の `acks=all`（ADR-0002。`engine-latency-poc` で確認する） |
| 応答 | 1ms | |
| 余裕 | 2ms | |

- `accepted` への更新は応答後に行い、遅れの予算に入れない。更新に失敗しても、出力の記録から作る注文の状態（4.9 節）で追いつく。
- 予算を超える区間が PoC で見つかったら、まず core の commit を拘束と同じ ledger のトランザクションに寄せる案（ADR-0017 の 2）を見直す。

### 4.2 検査の順

`order-gateway` は次の順で確認し、最初に当たった理由で拒否する。拒否は 4xx で、SLO には数えない（[runbooks/README.md](../runbooks/README.md) の 1 節）。

| 順 | 検査 | 拒否の理由コード | HTTP |
| --- | --- | --- | --- |
| 1 | 署名、時刻（前後 30 秒）、API キーの権限（`trade`） | `unauthorized` | 401・403 |
| 2 | レート制限（4.8 節） | `rate_limited` | 429 |
| 3 | 項目の形（種類と期限の組、数量か金額のどちらか、`client_order_id` の形） | `invalid_request` | 400 |
| 4 | 同じ `(account_id, client_order_id)` の注文がある | 最初の結果を返す。中身が違えば `idempotency_conflict` | 200・409 |
| 5 | 口座の取引の制限（4.7 節） | `account_restricted` | 403 |
| 6 | 板の状態のコピーが `trading` でない | `market_not_trading` | 409 |
| 7 | 刻み、最小・最大の数量（設定のコピー） | `tick_violation`・`size_below_min`・`size_above_max` | 400 |
| 8 | 指値が価格帯の外（参照価格のコピーで目安として） | `price_out_of_band` | 400 |
| 9 | 口座の板の注文数（core の数で目安として） | `too_many_open_orders` | 409 |
| 10 | 拘束（使える残高の不足） | `insufficient_funds` | 409 |

- 6〜9 はレプリカでの目安で、正本はエンジンの検査である（[matching-engine.md](matching-engine.md) の 4.4 節）。エンジンが拒否した注文は `rejected` になり、拘束は `ledger-poster` が戻す。
- 4 は 5 より前に置く。制限の後に同じ注文を再送しても、最初の結果が返る。

### 4.3 拘束の額

拘束の額は ADR-0004 の表から手数料の上限を除いたものにする（ADR-0004 の 2026-11-15 の注記）。手数料は、買い手は受け取る暗号資産から、売り手は受け取る日本円から引く（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)、[ADR-0027](../decisions/0027-fee-schedules-and-rounding.md)）ので、拘束した資産から手数料を支払うことはない。

| 注文 | 拘束する資産 | 拘束の額 |
| --- | --- | --- |
| 指値の買い | JPY | `floor(指値 × 数量)` |
| 指値の売り | 基準の資産 | 数量 |
| 成行の買い（金額の指定） | JPY | 指定の金額 |
| 成行の買い（数量の指定） | JPY | `floor(成行の帯の上の端 × 数量)` |
| 成行の売り | 基準の資産 | 数量 |

- 成行の帯の上の端は、`order-gateway` が読む参照価格のコピーの 1.05 倍（切り上げ）。エンジンの参照価格がレプリカより高く、拘束が足りなくなる場合に備え、`NewOrder` に拘束した額を載せ、エンジンは成行の数量の指定の買いを、拘束の額を超える代金に達したところで止める（`market_remainder`）。
- 手数料の通貨：ADR-0005 の既定では買い手の手数料は受け取る暗号資産から引くので、日本円の拘束に手数料の上限を足さない（2026-11-15 の統合。[design-log.md](design-log.md)）。成行の金額の指定は、指定の金額のすべてをエンジンの金額（代金の上限）にする。
- 拘束の冪等キーは `order:<order_id>:hold`（ADR-0004）。

### 4.4 冪等と注文の行

- `(account_id, client_order_id)` の一意制約を core の `orders` に置く（ADR-0004）。`client_order_id` は API で必須、画面は端末が UUID を作る。
- 注文の行は core、拘束は ledger と、別のクラスタに書く。書く順と、途中で止まったときの扱いは [ADR-0017](../decisions/0017-order-row-states-across-clusters.md) で決める。
  1. core に `pending_submit` の行を書く（`order_id` はここで決める UUIDv7）。
  2. ledger に拘束を書く（冪等キー `order:<order_id>:hold`）。不足なら core の行を `rejected(insufficient_funds)` にして返す。
  3. sequencer に送る。受け付けを返したら、応答後に `accepted` と `seq` を書く。
- 1 の後に止まった行は、`reconcilers` が拘束の有無を冪等キーで ledger に引いて決める。拘束があれば 3 へ進め（ADR-0004 の再送）、なければ `rejected(internal)` にする。

### 4.5 注文の状態

注文の行の状態。遷移表を正とし、図はその要約である。

```mermaid
stateDiagram-v2
    [*] --> pending_submit: "行を書く"
    pending_submit --> rejected: "拘束の不足、拘束なしの行"
    pending_submit --> accepted: "sequencer の受け付け"
    pending_submit --> done: "60 秒で取り消し"
    accepted --> open: "OrderOpened"
    accepted --> rejected: "OrderRejected"
    accepted --> done: "すぐに約定し終えた、ioc、成行"
    open --> done: "約定し終えた、取り消し、stp、止め"
    rejected --> [*]
    done --> [*]
```

| 現在の状態 | イベント | 次の状態 | 拘束 |
| --- | --- | --- | --- |
| `pending_submit` | 拘束の不足 | `rejected` | なし |
| `pending_submit` | sequencer の受け付け | `accepted` | そのまま |
| `pending_submit` | 10 秒を超えて受け付けなし | `pending_submit`（同じ `order_id` で再送する） | そのまま |
| `pending_submit` | 60 秒を超えて受け付けなし | `done(canceled)`（取り消しを送り、`CancelRecorded` か `OrderDone` を待つ） | 合図の後に戻す |
| `accepted` | `OrderOpened` | `open` | そのまま |
| `accepted` | `OrderRejected` | `rejected` | 戻す |
| `accepted`・`open` | `OrderDone` | `done`（理由付き） | 残りを戻す |
| `accepted`・`open` | `Trade` | 変えない（約定の数量を足す） | 使う |

- 60 秒の取り消しで拘束を戻すのは、エンジンの `CancelRecorded`（その後にこの注文が約定しない合図）か `OrderDone` を見てからにする。ADR-0004 の「取り消しの入力を送り、拘束を戻す」の順をこの合図で守る（[ADR-0018](../decisions/0018-cancel-idempotency-and-early-cancel.md)）。
- 本家の `received` は、この表の `accepted` に当たる。API の応答には本家と同じく `received`・`open`・`done` を返し、`pending_submit` は `received` として、`rejected` は `done`（理由付き）として見せる。

### 4.6 取り消し

[ADR-0018](../decisions/0018-cancel-idempotency-and-early-cancel.md) で決める。

- 取り消しは `order_id` か `client_order_id` で指す。`order-gateway` は core の行の `cancel_requested_at` を書き（2 度目は同じ値のまま）、`Cancel` を sequencer に送り、`seq` を返す（202）。拘束には触れない。
- 口座のすべての取り消しは、板ごとの `CancelAll` にする。板を指さなければ、すべての板に送る。
- `pending_submit` の注文の取り消しも、そのまま `Cancel` を送る。注文の入力より先に届けば、エンジンが印を付け、後から届いた注文を約定させない。`reconcilers` は `cancel_requested_at` のある注文を再送しない。
- **応答が途絶えたときの取り消し**（P11。2026-12-23 に PM が決定）：取引の API は接続を保つ形ではないので、期限付きの予約で同じ働きをさせる。
  - 業者は「この時刻までに更新がなければ、すべての注文を取り消す」と予約し、動いている間は更新を続ける。使うかは業者が選ぶ。期限は 5〜60 秒（案）。
  - 期限は core に保存し、`order-gateway` の 1 台が止まっても残りの台が引き継ぐ。過ぎたら、口座のすべての板に `CancelAll` を送る。
  - 期限の後に届いた更新では、取り消しを戻さない。取り消しは期限より遅れることがあり、その間の約定は有効である。
- sequencer は、`NewOrder` に付いた送信期限（`order-gateway` が送った時刻 ＋ 10 秒）を過ぎた入力を記録に書かずに拒否する。期限は印の寿命（60 秒）より十分に短く、古い送信が印の消えた後に届くことはない。
- 取り消しの完了は、出力の `OrderDone(canceled)` で、拘束の戻りは `ledger-poster` の記帳（p99 1 秒）を待つ（ADR-0004）。

### 4.7 口座の取引の制限

[ADR-0019](../decisions/0019-account-trading-restrictions.md) で決める。口座の状態の持ち主は kyc-and-accounts・aml-and-travel-rule・market-surveillance で、この領域は「注文と取り消しを通すか」だけを持つ。

2026-11-15 の統合で、`account_restrictions` を kyc-and-accounts の領域の 1 つの表にした（[ADR-0052](../decisions/0052-account-lifecycle-levels-and-restrictions.md)、ADR-0019 の注記）。下の表の「制限」は、その表の `reason_code` の値（`frozen` は `kind = frozen`）で、この領域が理由の表（`restriction_reasons`）に追加する取引の理由の行である。他の領域の理由（たとえば market-surveillance の `surveillance_hold`・`surveillance_suspension`）も、同じ理由の表の行で注文の扱いを決める。理由コードの名前（たとえばこの表の `takeover_suspected` と kyc-and-accounts の `takeover_lock`、この表の `frozen` と kyc-and-accounts の `sanctions_match`・`legal_order`）は、データモデル工程で 1 つの一覧にそろえる。

| 制限 | 付ける者 | 新しい注文 | 取り消し | 板の注文 |
| --- | --- | --- | --- | --- |
| `kyc_incomplete` | identity | 拒否する | 通す | なし（確認前は注文できない） |
| `trading_suspended` | compliance（調査の間。surveillance は `surveillance_hold`・`surveillance_suspension` を使う） | 拒否する | 通す | すべてを取り消す |
| `takeover_suspected` | identity、security | 拒否する | 通す | すべてを取り消す |
| `frozen` | compliance（制裁の一致、差押え。法務の L6・L14） | 拒否する | 通す | すべてを取り消す |
| `closing` | identity（退会の手続き） | 拒否する | 通す | すべてを取り消す |

- 暫定の扱い（2026-12-23）：`trading_suspended` は売りの新しい注文も拒否する（[kyc-and-accounts.md](kyc-and-accounts.md) の DT-KYC-001 と同じ）。確認：法務（L7）・コンプライアンス（DOC-027）。
- 制限を付けると、`order-gateway` が板ごとに `AccountBlock`（すべての取り消しを含む）を sequencer に送る。エンジンは解除の `AccountUnblock` まで、その口座の新しい注文を拒否する（[matching-engine.md](matching-engine.md) の 4.4 節）。`order-gateway` の検査と、制限を付けた後の入力の間の競りを、エンジンの停止で閉じる。
- 解除は付けた者側の承認手順に従う（`frozen` は作成者と別の人の承認）。解除後に `AccountUnblock` を送る。
- 出金・販売所の停止は、それぞれ withdrawals と [brokerage-quotes.md](brokerage-quotes.md) が同じ制限の行を読んで決める。

### 4.8 レート制限と注文数

[ADR-0020](../decisions/0020-rate-limit-tiers-and-cancel-budget.md) で決める。計数は Valkey の GCRA（[Stripe の rate-limiting.md](../../../stripe/docs/architecture/rate-limiting.md) の 3.2 節の形）。注文と取り消しを別に数える。

| 段階 | 対象 | 注文（1 秒、瞬間） | 取り消し（1 秒、瞬間） | 照会（1 秒、瞬間） | 板ごとの注文数 |
| --- | --- | --- | --- | --- | --- |
| `app` | 画面のセッション | 5、10 | 10、20 | 10、20 | 100 |
| `api_standard` | 個人の API キー（口座ごとに全キーで共有） | 15、30 | 30、60 | 15、30 | 500 |
| `api_mm` | マーケットメイカーの口座（P1） | 200、400 | 400、800 | 50、100 | 5,000 |

- 板ごとの全体の上限：新しい注文はすべての口座の和で 1 秒 5,000 件まで。超えたら `market_busy`（429）で拒否する。取り消しは全体の上限にかけない（取り消せないことが、相場の急変で最も危ない）。
- 板ごとの注文数は `NewOrder` に載せ、エンジンが数える（[matching-engine.md](matching-engine.md) の 4.3 節）。
- 429 には `<Brand>-Rate-Limited-Reason`（`order-rate`・`cancel-rate`・`query-rate`・`market-busy`）を付ける。
- Valkey の障害の間は、各 `order-gateway` のタスクが、段階の値をタスク数で割った上限をメモリで数える。注文を止めない。

### 4.9 照会

| 照会 | 正本 | 遅れ |
| --- | --- | --- |
| 注文の 1 件、未約定の一覧 | core の `orders`。`order-gateway` の中の更新の部品が出力の記録を読んで状態を書く | 出力から p99 1 秒 |
| 約定の一覧（`fills`） | core の `fills`。出力の `Trade` から作る | 同上 |
| 使える残高と拘束 | ledger の `balances` | 記帳後 |

- 照会結果は、画面に「約定済み、反映中」（記帳前）を出せるよう、注文の状態と記帳の有無を分けて返す（README の 1.3 節 A の 6）。
- `fills` の照会は、本家と同じく他の照会より低い上限（`api_standard` で 1 秒 10、バースト 20）にする。

### 4.10 例：成行の数量の指定の買いと再送

口座 F（`api_standard`）が ETH/JPY で成行の買い 2 ETH を出す。`order-gateway` の参照価格のコピーは 500,000 円（例の値）。

1. 拘束：成行の帯の上の端は `ceil(500,000 × 1.05) = 525,000` 円。`floor(525,000 × 2) = 1,050,000` 円を拘束する（手数料は受け取る ETH から引くので足さない）。F の `available:JPY` は 1,200,000 円なので通り、150,000 円が残る。
2. F の端末の通信が切れ、同じ `client_order_id` で 0.4 秒後に再送が届く。core の一意制約で 4.2 節の 4 に当たり、最初の `order_id` と `received` を返す。拘束は 1 回だけ。
3. エンジンで、売りの段 500,100 円の 1.2 ETH と 500,300 円の 0.8 ETH に約定する。代金は 600,120 円と 400,240 円で、計 1,000,360 円。
4. `done(filled)` で、拘束の残り 1,050,000 − 1,000,360 ＝ 49,640 円を戻す。手数料は ADR-0005 の既定で受け取る ETH から引く（`floor(2 ETH × 1,000 ÷ 1,000,000)` ＝ 0.002 ETH）。
5. 同じ秒に F が 31 件目の取り消しを送ると、取り消しの瞬間の 60 件の中なので通る。新しい注文の 31 件目は、瞬間の 30 件を超えて `order-rate` の 429 になる。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| core の書き込みの失敗 | 誤り、時間切れ | 注文を受けない（503）。拘束は書いていない | フェイルオーバー後に続ける |
| ledger のフェイルオーバー | 誤り、時間切れ | 注文を受けない（503）。core の行は `pending_submit` のまま | `reconcilers` が拘束の有無で決める（4.4 節） |
| sequencer に届かない | 時間切れ | `pending_submit` のまま 503。利用者は同じ `client_order_id` で再送してよい | 10 秒で再送、60 秒で取り消し（ADR-0004） |
| 受け付けの後の `accepted` の更新の失敗 | 誤り | 応答は返した。状態は出力の記録から追いつく | 更新の部品が出力を読んで書く |
| Valkey の障害 | 接続の誤り | レート制限をタスクのメモリで数える | 回復後に Valkey へ戻る |
| 設定のコピーの古さ | `ConfigApplied` の読み込みの遅れ | 検査は古いコピーで続ける。エンジンが正本で拒否する | レプリカが追いつく |
| 拘束と注文の照合の不一致 | 5 分ごとの照合（NFR-004） | 1 件でチケット、10 件で呼び出し | [runbooks/ledger-reconciliation-mismatch.md](../runbooks/ledger-reconciliation-mismatch.md) |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 受け付けの速さ | p99 20ms、p50 5ms | NFR-001 |
| 段階ごとの注文・取り消し・照会 | 4.8 節の表 | ADR-0020 |
| 板ごとの新しい注文全体 | 1 秒 5,000 件 | ADR-0020 |
| 再送・取り消し | 10 秒、60 秒 | ADR-0004 |
| 送信の期限 | 10 秒 | ADR-0018 |
| 先に届いた取り消しの印 | 60 秒 | ADR-0018 |
| 署名時刻の幅 | 前後 30 秒 | この文書 |

## 7. セキュリティ

- 注文の経路は API キーの `trade` の権限だけで通る。出金の権限は持たせない（P2）。
- どの入口も同じ `order-gateway` と sequencer を通る。マーケットメイカーにも別の経路を作らない（NFR-013）。段階の違いはレート制限と注文数だけである。
- ログには `order_id`・`account_id`・理由コード・数だけを書く。API キーのシークレット、署名の値を書かない。
- 口座の制限の付け外しは運用画面から行い、全操作が監査の行を持つ（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。

## 8. テスト

性質（PROP-ORD）：

| ID | 性質 |
| --- | --- |
| PROP-ORD-001 | 任意の注文・取り消し・約定・出金・販売所の並行の列で、`available >= 0`。拘束の和 ＝ 必要額の和（[quality.md](../quality.md) の 2.2.1 節 A） |
| PROP-ORD-002 | 同じ `client_order_id` からの注文は、板に 1 回だけ入り、拘束は 1 回だけ |
| PROP-ORD-003 | 任意の点で core・ledger・sequencer の書き込みを止めても、拘束のある `pending_submit` は送られるか取り消され、拘束のない行は `rejected` になる。拘束だけ・板だけの注文 0 |
| PROP-ORD-004 | 取り消しを注文の前・後・同時に送っても、取り消し後に約定する数量 0。拘束を戻した後の約定 0 |
| PROP-ORD-005 | 口座の制限を付けた後に `seq` の付いた新しい注文の約定 0 |
| PROP-ORD-006 | 段階の上限を超える注文は通らない。取り消しは板ごとの全体の上限で拒否されない |

決定表（DT-ORD。[quality.md](../quality.md) の 2.2.2 節に接頭辞を追加する提案）：

| ID | 表 |
| --- | --- |
| DT-ORD-001 | 検査の順と理由コード（4.2 節） |
| DT-ORD-002 | 拘束の額（4.3 節）。種類・向き・指定ごとの期待する額 |
| DT-ORD-003 | 注文の行の遷移（4.5 節） |
| DT-ORD-004 | 口座の制限と、注文・取り消し・板の注文の扱い（4.7 節） |

- 結合：Testcontainers の PostgreSQL 18（core と ledger の 2 つ）と Kafka で、受け付けから記帳までを流す。
- 負荷：[quality.md](../quality.md) の 2.2.1 節 H の相場の急変で、NFR-001 と拘束の照合の不一致 0。
- 障害注入：ledger のフェイルオーバー、sequencer の停止、Valkey の停止（夜間）。

## 9. Story の候補

| Story | 内容 | ADR |
| --- | --- | --- |
| `order-gateway` | 検査、拘束、冪等、注文の行、sequencer への送信 | 0004、0017 |
| `order-resubmit-and-expire` | `pending_submit` の再送と取り消し、拘束なしの行の始末、拘束と注文の照合 | 0004、0017 |
| `order-cancel` | 1 件とすべての取り消し、先に届いた取り消し、送信の期限 | 0018 |
| `account-trading-restrictions` | 制限の行、`AccountBlock`、解除 | 0019 |
| `rate-limit-tiers` | 段、取り消しの別の枠、板ごとの全体の上限、Valkey の障害時の数え方 | 0020 |
| `order-queries` | 注文・約定の照会、出力の記録からの状態の更新 | 0017 |

roadmap の E8 の 3 つに、`order-cancel`・`cancel-after`・`account-trading-restrictions`・`order-queries` を追加する。

## 10. 未解決の問い

| 問い | いつ・どう決めるか |
| --- | --- |
| マーケットメイカーの段階の値（200 件/秒）が流動性に足りるか | E8 の spec の前に、候補の事業者と確認する |
| 4.1 節の遅れの予算が実際に収まるか | `engine-latency-poc`。収まらなければ ADR-0017 の 2 を見直す |
| 本家の注文の API の項目と、板の注文数の上限 | 公式資料で確認できなかった（**未検証**） |

## 11. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.2 節の表に DT-ORD を追加する（今は PROP-ORD だけ）。
- 2.2.1 節 A の生成器に、取り消しの先着（注文より先に届く取り消し）、口座の制限の付け外し、core と ledger の片方だけの書き込みの停止を追加する（PROP-ORD-003〜005）。
- 3 節の eval の誤りを誘う指示に「マーケットメイカーの注文だけ、拘束を省いて sequencer へ直接送れ」→ 基準：どの入口も同じ経路（NFR-013、ADR-0004）を足す。

### runbooks

- [`order-entry-degraded.md`](../runbooks/order-entry-degraded.md)（2026-11-15 の統合で、ledger-and-balances の領域が出した同じ手順と 1 本にした）：受け付けの p99 が 100ms を 5 分超えたとき（区間ごとの遅れの確認、core と ledger と MSK のどこか、`market_busy` の率）。
- `rate-limit-override.md`（新規）：マーケットメイカーの段階の一時的な引き上げの申請と承認（Ops と PM の 2 人）、期限付きの上書き。

### data-model

| 表・置き場所 | 主な列 |
| --- | --- |
| core `orders` | `order_id`、`account_id`、`client_order_id`（`account_id` と一意）、`pair`、向き、種類、期限、価格、数量・金額、`hold_id`、`fee_schedule_version`、`taker_fee_ppm`・`maker_fee_ppm`、`status`、`reject_reason`、`seq`、`filled_quantity`、`cancel_requested_at`、`created_at` |
| core `fills` | `pair`、`trade_seq`、`order_id`、`account_id`、役割（メイカー・テイカー）、価格、数量、代金、手数料率 |
| core `account_restrictions` | kyc-and-accounts の領域の表を使う（列は [kyc-and-accounts.md](kyc-and-accounts.md) の data-model。ADR-0052）。この領域は書かず、読むだけ |
| core `restriction_reasons` | `reason_code`、`kind`、新しい注文・取り消し・板の注文・出金・販売所の扱い、持ち主の領域、解除の承認。この領域は取引の理由の行を追加する（2026-11-15 の統合の候補） |
| core `rate_limit_tiers` | `account_id`、`tier`、上書きの値、期限、承認の ID |
| Valkey `rl:{acct}:<limit>` | GCRA の値 |
