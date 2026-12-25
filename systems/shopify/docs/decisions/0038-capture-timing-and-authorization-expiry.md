---
status: accepted
date: 2026-10-10
---

# ADR-0038: 売上確定は、既定で注文の作成直後に outbox のジョブで行う。事業者は「最初の発送で確定」と「手動」を選べる。どれも確定は 1 回だけで、その時点の注文の残りの額を確定する。オーソリの期限（提供者の対応機能の値）の 72 時間前と 24 時間前に事業者に通知し、24 時間前に未確定なら、既定で残りの額を自動で確定する

## Context

- [architecture/design-log.md](../architecture/design-log.md) の「2026-10-10：既定案」は、既定は注文の作成と同時の自動確定、事業者は「発送時に確定」を選べると決めた。
- 本家は、チェックアウトでの自動、注文全体の配送で自動、手動の 3 つを持つ。オーソリの期限は提供者による（本家の決済で 7 日）。期限の 1 日前に通知する設定がある（[Payment authorization and capture](https://help.shopify.com/en/manual/payments/payment-authorization)、2026-10-10 に確認）。
- Stripe の題材は、一部の確定を 1 回だけ許す（[Stripe の payments.md](../../../stripe/docs/architecture/payments.md) の 5.3 節）。他の提供者も同じ制約を持ちうる（未検証）。
- 確定を注文の作成のトランザクションの中で呼ぶと、外部の呼び出しがロックを持ったまま待つ。

## Options

1. **確定は注文の作成後のジョブ。1 回だけ。期限の前に自動で確定する**
2. 確定を `completeCheckout` の中で同期に呼ぶ
3. 発送ごとに複数回確定する

## Decision

1 を採用する。詳細は [payments-integration.md](../architecture/payments-integration.md) の 8 節。

- `automatic`（既定）：`completeCheckout` が outbox に `payment.capture_requested` を書き、`capture-worker` が冪等キー `<checkout_id>:<attempt>:capture` で確定する。提供者が「オーソリと同時の確定」を持つなら、セッションの作成で指定し、ジョブは照会だけ行う。
- `on_first_fulfillment`：最初の配送の作成で、注文の残りの額（キャンセルした行を除いた額）を確定する。本家の「全体の配送で確定」と違い、分割の配送で期限が切れるのを避ける。
- `manual`：事業者が管理画面か Admin API で確定する。
- 確定の額は、確定の時点の注文の残りの額。確定後のキャンセル・返品は返金にする。

> 2026-12-23 の注記：「確定の時点」は、提供者に送る前に、確定の額と印（`capture_requested_at`）を試行に書いた時とする。印の後のキャンセルは、結果がまだ分からなくても返金にし、結果を待ってから送る。以前は境目を決めていなかった。応答を待つ間のキャンセルが `void` か減額になり、提供者がもう確定した額から引かれなかった（[payments-integration.md](../architecture/payments-integration.md) の 8 節）。

- 期限：アダプターの対応機能の値 `authorization_ttl`（手段・カードの区分ごと）から `authorization_expires_at` を注文に持つ。72 時間前と 24 時間前に事業者に通知する。24 時間前に未確定なら、ショップの設定 `capture_before_expiry`（既定 有効）で残りの額を確定する。無効なら、期限の後に `financial_status = expired` にし、事業者に通知する（注文は取り消さない）。
- 確定の失敗（拒否）は、`financial_status = capture_failed` にして事業者に通知する。自動で注文を取り消さない。

### 他の案を選ばなかった理由

- **2**：提供者の遅れが、チェックアウトの行ロックと NFR-001 の確定の p99 に乗る。
- **3**：提供者によって 2 回目の確定ができない。

## Consequences

- 良くなること：確定の失敗が注文の作成を巻き戻さない。分割の配送でも期限で売上を失わない。
- 引き受けるコスト：`automatic` でも、確定の完了は注文の作成の数秒後になる。確定前のキャンセルは取り消し（`void`）、後は返金と分岐する。
- `on_first_fulfillment` は本家の「全体の配送で確定」と違う。

## Confirmation

- プロパティベーステスト：任意のキャンセル・配送・返品の列で、確定の額＋取り消しの額＝オーソリの額、返金の合計 ≤ 確定の額（PROP-PAY-004）。
- 表駆動テスト：確定の方式 × イベント（作成、配送、キャンセル、期限の 24 時間前）の表。
