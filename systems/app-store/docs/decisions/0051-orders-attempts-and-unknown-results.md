---
status: proposed
date: 2026-12-23
---

# ADR-0051: 注文と決済の試行の状態、結果が分からないときの閉じ方

## Context

[ADR-0007](0007-purchase-and-entitlement-model.md) は、同じ `purchase_intent_id` を 1 つの注文にし、結果が分からないうちは新しい請求を作らないと決めた。残る問いは次の 3 つである。

- 利用者がアプリを入れ直すと、端末は別の `purchase_intent_id` を作る。前の請求の結果が分からないまま、同じ物をもう一度買える。
- 提供者に「その番号の請求はない」と言われた後で、遅れて成功することがある。
- いつまで `unknown` を待ち、だれが閉じるか。

## Options

1. **注文と試行を分け、アカウントと商品の組に開いた注文を 1 つだけにする。閉じるのは提供者の答えか人だけにする**
2. 一定の時間で `unknown` を失敗とみなし、買い直させる
3. 利用者に「もう一度買いますか」と聞き、選ばせる

## Decision

1 を採用する。

- **注文**（`orders`）は `pending`・`paid`・`failed` の 3 つだけを持つ。返金は注文の状態にせず、別の行にする（[ADR-0061](0061-refund-cases-and-automatic-lines.md)）。
- **試行**（`payment_attempts`）は `created`・`succeeded`・`declined`・`unknown`・`not_found` を持つ。呼ぶ前に書き、試行の ID を提供者への参照の番号にする（[Shopify の ADR-0035](../../../shopify/docs/decisions/0035-payment-attempt-states-and-result-normalization.md) の形）。
- `(account_id, product_id)` に `pending` の注文は 1 つまで。部分一意の索引で守る。2 つ目の `purchase_intent_id` には、開いている注文を返す。
- 1 つの注文に 閉じていない試行（`created`・`unknown`・`not_found`）がある間は、新しい試行を作れない。これも部分一意の索引で守る。
- 照会の間隔は [Shopify の ADR-0036](../../../shopify/docs/decisions/0036-payment-webhook-inbox-and-inquiry-schedule.md) を引き継ぐ（5 秒から始め、後は 30 分ごと、24 時間で呼び出し）。72 時間を過ぎても、時間で失敗にしない。提供者の日ごとの明細か、人の確かめで閉じる。
- `not_found` は、提供者の照会に反映される時間（既定 5 分）の後に、参照の番号で取り消しを送ってから `failed` にする。
- 閉じた後に成功が見つかったら、権利を渡さず、自動で全額を返す。利用者は「買えなかった」と知らされているからである。閉じる前の成功は、何時間後でも権利を渡す。

### 他の案を選ばなかった理由

- **2**：遅れて成功すると二重の請求になる。NFR-011 は 0 件である。
- **3**：利用者は結果を知りえない。答えを利用者に負わせることになる。

## Consequences

- 良くなること：端末の入れ直し、別の端末、2 回の押下のどれでも、請求は 1 回になる。
- 引き受けるコスト：結果が分からない間、その人はその商品を買えない。最長で提供者の次の日の明細までかかる。同じ消費する物を続けて買うときも、前の注文が閉じるまで待つ。

## Confirmation

- 表駆動：DT-ENT-002 の全行（[purchases-and-entitlements.md](../architecture/purchases-and-entitlements.md) の 4.2 節）。
- 性質：任意の数の `purchase_intent_id`・時間切れ・遅れた成功で、同じ商品の成功した請求のうち、返していないものと権利の数が一致する（PROP-ENT-003）。
- 障害の注入：提供者の応答の前後の 8 か所で落とす（[quality.md](../quality.md) の 2.2.1 節 D）。
