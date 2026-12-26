# 価格・税・台帳: App Store

利用者が支払った 1 円を、開発者の取り分、手数料、消費税に分け、後から説明できる形で残す設計。全体像は [README.md](README.md) にある。原則は [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) で決めている。この文書は、それを次の 4 つに落とす。

- 価格の段階と為替の案（[ADR-0065](../decisions/0065-price-points-and-fx-proposals.md)）
- 料率の引き方（[ADR-0066](../decisions/0066-commission-schedule-lookup.md)）
- 消費税区分と端数（[ADR-0067](../decisions/0067-consumption-tax-decision-and-rounding.md)）
- 仕訳の型と部分の返金（[ADR-0068](../decisions/0068-journal-types-and-cumulative-refunds.md)）

料率は、法務の L1 の結論の後に決める（PM の P4。2026-12-26 に決定）。この文書の計算は、仮の 20% と、仮の消費税 10% を使う。

## 1. 範囲

この領域が持つもの：

- 価格の段階、価格の予定、ほかの国の価格の案
- `commission_schedule` と `developer_commission_classes`、`tax_rule_versions`、`developer_tax_profiles`
- 1 件の注文の金額を分ける計算（`packages/money-rules` の `quoteMoney()`）
- 仕訳の型、口座、残高、照合
- 消費税の書類の元の値

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 注文と試行の状態、結果が分からない請求 | [purchases-and-entitlements.md](purchases-and-entitlements.md) |
| 契約の途中の値上げの通知と同意、上位への変更の日割り | [subscriptions.md](subscriptions.md) |
| 返金を認めるかの判断 | [refunds-and-notifications.md](refunds-and-notifications.md) |
| 締めの日程、振込、源泉徴収、明細 | [developer-payouts.md](developer-payouts.md) |
| 別の決済と外へのリンクの報告、請求、監査 | [openness.md](openness.md) |
| `legal.*` のマニフェストと承認の手順 | [compliance-japan.md](compliance-japan.md) |
| 開発者の本人と組織の確認 | [developer-accounts.md](developer-accounts.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-013 | 台帳の差 0 円。説明のつかない差は、1 営業日以内に調べ始める |
| NFR-016 | 台帳は RPO 1 分・RTO 1 時間 |
| K7 | 誤った額 0 件。1 件ごとに内訳を示せる |
| 守るべき振る舞い | 台帳の行は書き換えず、和はいつも 0 になる |
| REQ-LED-001 | 同じイベントが何度届いても、仕訳は 1 組 |
| REQ-LED-002 | 全額を返した注文は、どの口座にも 1 円も残さない |
| REQ-LED-003 | 率・税・区分の値がないときは、売らない。0 とみなさない |
| REQ-LED-004 | 表を変えても、過去の注文の計算は変わらない |
| 規模 | S1 で注文 月 約 1,000 万（都度 500 万、更新 500 万）、最大 300 件/秒 |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 価格の段階 | 既定で最大 800。求めれば、上に 100 段（最大 1 万ドル） | [Set a price](https://developer.apple.com/help/app-store-connect/manage-app-pricing/set-a-price/) |
| 基準の国 | 基準の国の価格から、ほかの 174 の国と地域、43 の通貨の価格を作る。基準の国の価格は、税と為替では動かさない | 同上 |
| 自動の見直し | 為替と税に合わせて定期に直し、事前に通知する。開発者が自分で決めた国は、以後は自動で動かさない | 同上 |
| 取り分の計算 | 利用者の支払った額から、当てはまる税と手数料を引いたもの | [View payments and proceeds](https://developer.apple.com/help/app-store-connect/getting-paid/view-payments-and-proceeds/) |
| 日本の料率 | ストアの課金は、手数料 21% と決済処理 5% の合計 26% | [Changes to iOS in Japan](https://developer.apple.com/support/app-distribution-in-japan/) |
| 日本の消費税 | 本家の日本の法人が、特定プラットフォーム事業者の指定を受けた。日本に拠点のない開発者の有料アプリとアプリ内の購入について、10% を集めて納める | [知らせ](https://developer.apple.com/news/?id=bdl07n0d) |
| 1 円の丸めの順、台帳の作り | 公開資料で確認していない | **未検証** |

意図した違い：

| 論点 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 段階の数 | 最大 900 | 日本は 276 | S1 は日本だけ。追加するのは表の行だけで済む |
| 自動の見直しの間隔 | 定期（間隔は書かれていない） | 四半期に 1 回、差が 5% 以上のときだけ | 利用者が見る価格を落ち着かせる |

## 4. 価格

### 4.1 段と予定

- 価格はすべて税込みで、段階の表（`price_points`）から選ぶ。日本の段階は 50〜100,000 円の 276 段（[ADR-0065](../decisions/0065-price-points-and-fx-proposals.md)）。
- 価格の改訂の番号（`price_rev`）は、国ごとの予定が効くたびに 1 増える。端末が見た `price_rev` が古ければ、購入側が `price_changed` を返す。
- 値下げは期間の終わりを持てる。終わると、前の段階に戻る行が効く。

### 4.2 価格変更（DT-PRC-001）

| # | 変更 | 効く時 | 現在の定期購入の契約 | 通知 |
| --- | --- | --- | --- | --- |
| 1 | 開発者が基準の国の価格を上げる | 指定した時刻（最短で 1 時間後） | 変わらない。値上げは `subscriptions` の流れで別に依頼する | 開発者に確認画面 |
| 2 | 開発者が基準の国の価格を下げる | 同じ | 次の更新から新しい価格 | 同じ |
| 3 | 為替で、`auto` の国の案が 5% 以上ずれた | 通知の 14 日後 | 変わらない | 開発者に前と後の表 |
| 4 | 為替で、`auto` の国の案のずれが 5% 未満 | 動かさない | — | なし |
| 5 | `manual` の国で、為替がずれた | 動かさない | — | 四半期の画面にずれを示すだけ |
| 6 | 税率が変わった | 法令の日 | 税込みの額を変えない。取り分が変わる | 開発者に取り分の前と後 |
| 7 | 前の価格の 3 倍以上、または 3 分の 1 以下 | R1 の審査（[app-catalog-and-submission.md](app-catalog-and-submission.md)）の承認後 | 1・2 と同じ | 開発者に確認画面と、審査になること |

- 1〜6 は R0 で、機械の検査だけで効く。7 が、R0 の「決めた幅」の外である。
- 6 は「税込みの価格を保つ」を設計の既定にした。開発者は、予定を事前に入れて価格を変えられる。

## 5. 料率の引き方（DT-COM-001）

値は、L1 の結論の後に PM が決めるまで空である（P4）。空の間は、下の表のとおり、誰も買えない。表は形だけを示す。

| # | 場面 | 引く時刻 | 引く鍵 | 当たる行がないとき |
| --- | --- | --- | --- | --- |
| 1 | 都度の購入 | 注文を `pending` で書いた時刻 | 国・経路・区分・種類 | 買えない |
| 2 | 定期購入の最初 | 同じ | 1 に `charge_phase = first_year` を追加する | 申し込めない |
| 3 | 定期購入の更新 | その期間の注文を作った時刻 | 有効だった日数の合計が 1 年を超えたら `after_first_year` | 請求しない。`grace` と同じく使え、呼び出す |
| 4 | 上位への変更 | 新しい期間の注文を作った時刻 | 有効だった日数は、同じまとまりの中で続けて数える | 変更できない |
| 5 | 返金 | 引かない | 元の注文のコピー | 起きない |
| 6 | 別の決済・外へのリンク | 取引の時刻 | 国・経路・区分・種類 | 経路を閉じる（[openness.md](openness.md)） |

- 3 の「1 年」で率を分けるかは、率と一緒に決める（P4）。分けないなら、2 つの時期に同じ率の行を置く。
- 90 日先までに行のない鍵がないかを毎日調べる。3 の場面は、起きる前に見つける。

## 6. 消費税

### 6.1 区分の決定（DT-TAX-002）

どの行に当たるかは法務の L4・L5 で確認する。表は、結論を入れる場所を示す。

| # | 経路 | 開発者の区分 | `legal.platform_taxation` | 売上の消費税 | 手数料の消費税 | 有料の販売 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | ストアの課金 | `domestic` | 問わない | 開発者の取り分に含める | 計算する | できる |
| 2 | ストアの課金 | `foreign` | 値があり、有効日の後 | `tax_payable` に置く | `legal.commission_tax_treatment` | できる |
| 3 | ストアの課金 | `foreign` | 値があり、有効日の前 | 開発者の取り分に含める | 同上 | できる。開発者に申告の案内を出す |
| 4 | ストアの課金 | `foreign` | 値がない | — | — | **できない** |
| 5 | ストアの課金 | `unknown` | 問わない | — | — | **できない** |
| 6 | 別の決済・外へのリンク | `domestic`・`foreign` | 問わない | ストアは計算しない | 請求の書類で計算する | [openness.md](openness.md) |
| 7 | ストアの課金で、アプリ内のコイン | `foreign` | 値があり、有効日の後 | `legal.prepaid_tax_point`（発行時か、使った時か） | `legal.commission_tax_treatment` | 値がなければできない |

公的な資料に書かれていること（確認日 2026-12-23）。

- 指定の基準は、国外事業者が行う消費者向けの電気通信利用役務の対価のうち、プラットフォーム事業者を介して収受する額の合計が、1 課税期間で 50 億円を超えること（[消費税法](https://laws.e-gov.go.jp/law/363AC0000000108) 第 15 条の 2 第 2 項）。指定を受けた事業者は、国外事業者へ、適用されることとその年月日を通知する（同条第 5 項）。
- 対価を特定プラットフォーム事業者を介さずに収受するものは、対象とならない（[国税庁の Q&A](https://www.nta.go.jp/publication/pamph/shohi/kazei/pdf/0024004-028_02-1.pdf) 問 6）。
- 前払式支払手段に当たるゲーム内のコインの発行は、消費税の課税の対象とならない。引き換えに行うアイテムの提供は対象となる。交換の時期の把握が困難なときは、コインの額を収受した時に課税売上げを認識する（同 問 7）。

S1 の想定の売上は年 960 億円である。国外の開発者の分が 5.2% を超えると、50 億円を超える。S1 の最初の年から起こりうる。

### 6.2 端数

`quoteMoney()` は次の順で 1 件を分ける。すべて切り捨てで、残りを開発者の取り分にする。

```mermaid
flowchart TB
    g["税込みの額 G"] --> t["売上の消費税<br/>G × 10 ÷ 110"]
    t --> n["税抜きの額"]
    n --> c["手数料<br/>税抜き × rate_bps ÷ 10000"]
    c --> ct["手数料の消費税<br/>手数料 × 10 ÷ 100"]
    ct --> d["開発者の取り分 = 残り"]
    d --> s["注文にコピーする：額・行の ID・表のバージョン"]
```

| 例（DT-TAX-001 の一部） | 売上の消費税 | 手数料 | 手数料の消費税 | 開発者の取り分 |
| --- | --- | --- | --- | --- |
| 1,100 円、国内 | 100（取り分に含む） | 200 | 20 | 880 |
| 1,100 円、国外、2 の行 | 100（`tax_payable`） | 200 | 法務の L4・L5。下の計算では 0 と置く | 800 |
| 160 円、国内 | 14（取り分に含む） | 29 | 2 | 129 |
| 160 円、国外、2 の行 | 14（`tax_payable`） | 29 | 同上 | 117 |

- 1,100 円の 2 行は、ADR-0009 の例と同じ数字である。
- 国外の手数料の消費税を 0 と置いたのは計算の都合で、結論ではない。

### 6.3 書類

- 書類の元の値は `tax_documents` に置く。行を変えず、訂正は新しい書類にする。番号の付け方と PDF の扱いは [Shopify の ADR-0018](../../../shopify/docs/decisions/0018-invoice-documents-and-receipts.md) を引き継ぐ。
- 書類は 3 種類：利用者への領収、開発者への手数料の請求の書類、返金の書類。
- 利用者が適格請求書を求めたときの発行者は、`legal.invoice_issuer` の結論で決める。値がない間は、「適格請求書ではない」と書いた領収だけを出す。
- 公的な資料に書かれていること：
  - 媒介者等は、委託した側と自分の両方が適格請求書発行事業者で、課税資産の譲渡等の時までにその通知を受けているとき、自分の名前と登録番号で代わりに交付できる。コピーの保存と、委託した側へのコピーの交付が必要である（[消費税法施行令](https://laws.e-gov.go.jp/law/363CO0000000360) 第 70 条の 12、[国税庁の Q&A 問 48](https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/48.pdf)）。
  - プラットフォーム課税の対象となる提供では、特定プラットフォーム事業者（適格請求書発行事業者に限る）が、求めに応じて交付する（プラットフォーム課税の Q&A 問 10）。
- どちらの形にもできるよう、`developer_tax_profiles` に登録番号、登録の期間、通知を受けた日を持つ。

## 7. 手数料の消費税の月の調整

注文ごとに切り捨てると、安い物を多く売る開発者で差が大きくなる。160 円を 1,000 件売った月の例。

| 計算 | 額 |
| --- | --- |
| 手数料の合計（29 × 1,000） | 29,000 |
| 注文ごとの消費税の合計（2 × 1,000） | 2,000 |
| 月の合計から計算した消費税（29,000 × 10%） | 2,900 |
| 差（`commission_tax_adjustment`） | 900 を `developer_pending` から `tax_payable:commission` へ |

- 調整は、締めの直前に、開発者 × 税率ごとに 1 本だけ書く。鍵は `(commission_tax, <developer>:<yyyymm>:<rate>, adjust)`。
- その月に返金で戻した手数料は、月の合計から引いてから計算する。前の月の手数料を今月に戻した分の書類の形は、L5 で確認する。

## 8. 台帳

### 8.1 仕訳の型

ADR-0009 の口座に、次を追加する：`bank_operating`（銀行口座ごと）、`psp_fee_expense`、`commission_receivable`（報告の取引の手数料）。`tax_payable` は `sales` と `commission` に分ける。

| 型 | 冪等キー | 借方 | 貸方 |
| --- | --- | --- | --- |
| `order_paid` | `(order, <id>, paid)` | `psp_receivable` | `developer_pending`、`commission_revenue`、`tax_payable` |
| `refund_posted` | `(refund, <id>, post)` | `order_paid` の貸方の口座。締め後は `developer_payable` | `psp_receivable` |
| `late_success_returned` | `(attempt, <id>, late)` | `psp_receivable`、続けて `suspense` | `suspense`、続けて `psp_receivable` |
| `chargeback_opened` | `(chargeback, <id>, open)` | `suspense:chargeback` | `psp_receivable` |
| `chargeback_won` | `(chargeback, <id>, won)` | `psp_receivable` | `suspense:chargeback` |
| `chargeback_lost` | `(chargeback, <id>, lost)` | `refund_posted` と同じ口座。提供者の手数料は `psp_fee_expense` | `suspense:chargeback`、`psp_receivable` |
| `chargeback_reversed` | `(chargeback, <id>, reversed)` | `psp_receivable` | `chargeback_lost` の借方の口座へ戻す |
| `psp_settled` | `(settlement, <id>, post)` | `bank_operating`、`psp_fee_expense` | `psp_receivable` |
| `commission_tax_adjustment` | 7 節 | `developer_pending` | `tax_payable:commission` |
| `month_closed` | `(close, <developer>:<ccy>:<yyyymm>, move)` | `developer_pending` | `developer_payable` |
| `payout_*`、`withholding_*` | [developer-payouts.md](developer-payouts.md) | | |
| `route_commission_*` | [openness.md](openness.md) | | |
| `recon_adjustment` | `(recon, <source>:<external_id>, post)` | `suspense` と相手 | 同左 |
| `manual_adjustment` | `(manual, <case_id>, post)` | 案件による。2 人の承認 | 同左 |

- `late_success_returned` は、閉じた注文の請求が後から成功し、全額を返したもの（[ADR-0051](../decisions/0051-orders-attempts-and-unknown-results.md)）。開発者の口座には触れない。
- チャージバックは、開いている間は開発者の口座に触れない。負けた時だけ、返金と同じ割り方で戻す（[refunds-and-notifications.md](refunds-and-notifications.md) の DT-RFN-002）。
- 上位への変更で返す額は `subscriptions` が決める。割り方は、前の期間の注文への部分の返金として、9 節と同じ計算をする。
- 二重請求の返金も、開発者の取り分を作っていない分は `suspense` を通す。

### 8.2 書かれるまで

`commerce` と `ledger` は別のクラスタなので、outbox でつなぐ。金額は `commerce` が決めてコピー、台帳は検算だけをする。

```mermaid
sequenceDiagram
    participant M as commerce-service
    participant Q as outbox・SQS
    participant L as ledger-service
    participant R as 照合処理
    participant X as 決済プロバイダー
    M->>M: quoteMoney で分け、注文にコピーする
    M->>X: 請求
    X-->>M: 成功
    M->>M: paid・権利・outbox を 1 つの確定で書く
    M->>Q: order.paid（額と行の ID）
    Q->>L: 少なくとも 1 回
    L->>L: 和・型・表のバージョンを検算し、仕訳を書く
    R->>M: 5 分ごとに paid の注文を読む
    R->>L: 仕訳と突き合わせ、15 分を超えた欠落を出し直す
    X-->>R: 日ごとの精算の明細
    R->>L: 差を suspense に置き、案件を作る
```

- 表の正本は `ledger` にあり、`commerce` はコピーを持つ。コピーは outbox で届き、有効日の 24 時間前までに届いていることを確認する。届かなければ呼び出す。
- 検算が合わないイベントは、仕訳にせず `ledger_rejects` に置いて呼び出す。何も知らせずに直さない。

### 8.3 照合

3 段の照合と仮勘定の扱いは、[Stripe の ADR-0017](../../../stripe/docs/decisions/0017-three-way-reconciliation-with-suspense.md) を引き継ぐ。

| 照合 | 頻度 | 外れたとき |
| --- | --- | --- |
| 注文・返金と台帳 | 5 分ごと。15 分を超えた欠落 | 出し直す。二重・額の違いは SEV2 |
| 台帳の中（全口座の和、残高の行と仕訳の和） | 毎晩 | SEV2。支払いを止める |
| 台帳と提供者（取引ごと） | 毎日 | `suspense`。2 営業日で案件の期限 |
| 台帳と銀行（入金と振込） | 毎日 | 同じ |
| 税（`tax_payable` と、注文のコピーの合計） | 毎日、締め前 | 締めを止める |
| シャドー計算（`ledger-ref`） | 毎晩、前の日のすべての注文 | 差があれば締めを止める |

### 8.4 量

- 注文 1 件に行が 3〜4。S1 で月 約 4,000 万行。月ごとに区切り、13 か月を過ぎた区切りは S3 へコピーする。消す時期は `legal.retention` の値で決める。
- 最大 300 件/秒は、行にして 約 1,200 行/秒。ストアの口座は残高の行を持たないので、ここで並ばない（ADR-0068）。

## 9. 例：160 円を 3 回に分けて返す

国内の開発者。注文は手数料 29、手数料の消費税 2、取り分 129。今回の戻しは、累計の切り捨ての差である。

| 返金 | 累計 R | 手数料の累計 | 手数料 | 消費税の累計 | 消費税 | 取り分から |
| --- | --- | --- | --- | --- | --- | --- |
| 50 円 | 50 | floor(29 × 50 ÷ 160) ＝ 9 | 9 | 0 | 0 | 41 |
| 60 円 | 110 | 19 | 10 | 1 | 1 | 49 |
| 50 円 | 160 | 29 | 10 | 2 | 1 | 39 |
| 合計 | 160 | | 29 | | 2 | 129 |

- 毎回別に切り捨てると、手数料は 9 ＋ 10 ＋ 9 ＝ 28 で、1 円が残る。
- 途中で率が 20% から 15% に変わっても、この表は変わらない。注文のコピーを使うからである。

率の変わり目の例：6 月 30 日 23:59:59 に作った注文は 20%、7 月 1 日 00:00:00 に作った注文は 15% とする。前者の支払いが 00:00:05 に確定しても 20% のまま。月の区切りは支払いの確定の時刻なので、この注文は**7 月分の売上で、率は 20%** になる。1,100 円・国内なら取り分は 880 円で、15% の注文は 935 円である。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `ledger` が止まる | 書き込みの失敗 | 購入は続ける。outbox にたまる | たまった分を順に書く。照合が緑になるまで締めない |
| 率・税の行がない | 注文時、毎日の 90 日先の検査 | その組み合わせを売らない | 行を追加する（2 人の承認） |
| 誤った率の表を出した | シャドー計算、開発者の申し出 | その日付からの新しい注文を直した表にする。過去の注文は変えない | `manual_adjustment` を注文ごとに作り、明細に出す |
| 為替の供給が 2 つとも止まる | 取り込みの欠落 | 案を作らない。現在の価格のまま | 供給の復旧後、次の四半期に見直す |
| 開発者の区分が誤っていた | 書類の見直し | 直した日から新しい区分を使う | さかのぼる訂正は、法務と経理の案件 |
| 提供者の明細が届かない | 毎日 12 時の検査 | 前の日の照合を「未了」と示す | 3 日で締めを延ばすかを経理が決める |

## 11. 上限

| 項目 | 値 |
| --- | --- |
| 価格（日本） | 50〜100,000 円（税込み） |
| 1 つの商品の予定された価格変更 | 国ごとに 10 件 |
| 1 つの注文の部分の返金 | 20 回 |
| `rate_bps` | 0〜5,000。外の値は表の検査で拒否する |
| `manual_adjustment` | 1 件 100 万円まで。超えたら経理の責任者を追加して 3 人 |

## 12. セキュリティ

- 表（段階・率・税）の変更は、作る人と承認する人を分ける。`commission_schedule` と仕訳の型は CODEOWNERS（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- エージェントは、差の調査と草案まで。`manual_adjustment` の API に経路がない。
- 台帳に、利用者の番号を入れない。注文の ID だけを持つ。
- 開発者は、自分の組織の行だけを見る（RLS）。経理の役割だけが見られる。

## 13. テスト

| 種類 | 内容 |
| --- | --- |
| DT-PRC-001、DT-COM-001、DT-TAX-001、DT-TAX-002 | 全行。DT-TAX-001 は、区分 2 × 率 4 × 額 10（50・160・999 円の段階に近いもの・1,100・100,000 など）× 返金の分け方 3 を手で計算する |
| PROP-LED-001 | 全口座の和は 0。1 件ごとの行の和は、支払った額と一致する |
| PROP-LED-002 | どの分け方の返金でも、途中で元の額を超えず、全額で一致する |
| PROP-LED-003 | 月の調整の後、手数料の消費税は月の合計からの計算と一致する |
| PROP-PRC-001 | どの為替の列でも、`manual` の国の価格は動かない |
| 障害注入 | outbox の二重・入れ替え、返金が購入より先に届く、検算の失敗 |
| 参照実装 | `ledger-ref` と、100 万件の合成のイベントで一致 |

## 14. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E11 | `ledger-journals` | 8.1・8.2 節、PROP-LED-001 |
| E11 | `cumulative-partial-refunds` | 9 節、PROP-LED-002 |
| E11 | `price-tiers-and-fx` | 4 節、DT-PRC-001 |
| E11 | `commission-schedule` | 5 節、DT-COM-001、90 日先の検査 |
| E11 | `tax-rule-table` | 6.1・6.2 節、DT-TAX-001・002 |
| E11 | `monthly-commission-tax` | 7 節 |
| E11 | `tax-documents` | 6.3 節。L5 の後 |
| E11 | `reconciliation` | 8.3 節、`ledger-mismatch.md` |

## 15. 未解決の問い

- 決済プロバイダーの明細が、取引ごとの手数料を持つか。持たなければ、`psp_fee_expense` は入金ごとになる。提供者の選定で確認する。
- 為替の供給の 2 社は決めていない。S1 では、ほかの国の価格を表示しないので急がない。

### 未決の問い（intent へ）

新しい PM の判断待ちはない。次の 2 つを、今ある問いの中身に追加した（[intent.md](../intent.md)）。

- P4：低い率の区分を、年の途中で当てはまったときにすぐ使うか。定期購入の 1 年を過ぎた率を分けるか。
- L5：前の月の手数料を返金で戻したときの書類の形と、手数料の消費税を月に 1 回計算し直すことの扱い。

## 16. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/pricing-and-ledger.md](data-model/pricing-and-ledger.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の表駆動に DT-PRC・DT-COM を追加する。性質に PROP-PRC を追加する。2.2.1 節 E に「160 円を 3 回に分けて返す」「率の変わり目をまたぐ支払い」「160 円 × 1,000 件の月の調整」を足す。

**runbooks**：`ledger-mismatch.md`（計画）に、`ledger_rejects` の見方、シャドー計算の差、締めを止める手順を入れる。定期作業に「率・税の行の 90 日先の検査の確認（毎週、経理）」「国外の売上の年の合計（毎月、経理）」を追加する。

**data-model**

| 置き場所 | 表 | 主な列と制約 |
| --- | --- | --- |
| `catalog` | `price_points` | `(country, currency, amount, valid_from)` で一意 |
| `catalog` | `price_schedules` | `product_id`、`country`、`price_rev`、`point_id`、`mode`、`starts_at`、`ends_at` |
| `ledger` | `fx_rates` | `(source, pair, date)` で一意、`rate`、取得時刻 |
| `ledger` | `commission_schedule` | 5 つの鍵、`rate_bps`、`base`、`attribution_hours`、`valid`（期間）。鍵と期間の重なりを排他制約で拒否する |
| `ledger` | `developer_commission_classes` | `developer_id`、`class`、`valid`、根拠 |
| `ledger` | `tax_rule_versions` | 経路・区分・種類、税率、丸めの方法、`valid`、`approval_ref` |
| `ledger` | `developer_tax_profiles` | `developer_id`、`residency`、登録番号と期間、通知を受けた日、根拠の参照、`valid` |
| `ledger` | `journals`・`journal_lines` | `(source_type, source_id, event)` で一意（`journal_keys` で守る）。追記だけ |
| `ledger` | `account_balances` | 開発者の口座だけ |
| `ledger` | `ledger_rejects`、`recon_breaks`、`tax_documents` | 追記だけ。状態は別の行 |
| `commerce` | `orders` のコピー | 額 5 つ、`commission_row_id`、`tax_rule_version`、`price_rev`、区分 |

端末内：見た価格の `price_rev` だけ。
