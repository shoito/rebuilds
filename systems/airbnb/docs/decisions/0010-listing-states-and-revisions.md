---
status: accepted
date: 2026-10-10
---

# ADR-0010: リスティングはステートマシン（`draft`・`in_review`・`listed`・`snoozed`・`suspended`・`archived`）と、内容の改訂（`listing_revisions`）を分けて持つ。公開している改訂は 1 つで、重要な項目の編集は新しい改訂として審査を通ってから入れ替える。料金・カレンダー・規則は改訂に入れず、`listing_version` を上げる

> 2026-10-10 の注記：統合工程で、料金の規則の変化は `listing_version` でなく `pricing_version` を上げると直した（[ADR-0029](0029-nightly-price-rules-and-discounts.md)、[ADR-0037](0037-quote-binding-and-idempotency.md)）。

詳細は [listings-and-content.md](../architecture/listings-and-content.md) の 4 節。

## Context

- 偽のリスティングの手口に、審査を通った後で写真・題名・種類を差し替えるものがある（[ADR-0009](0009-trust-and-safety-and-ml-boundary.md)）。
- 予約・レビュー・損害請求・T&S の調査では、予約時にゲストが見た内容が必要である。
- 見積もりは `listing_version` で古さを確認する（[ADR-0004](0004-booking-state-machine-and-holds.md)）。検索の文書は外部バージョンで古い書き込みを捨てる（[ADR-0003](0003-search-for-date-range-availability.md)）。
- ホストは料金とカレンダーを 1 日に何度も変える。これを毎回審査に通すことはできない。

## Options

1. **ステートマシンと改訂を分ける。重要な項目の編集は新しい改訂を審査してから入れ替え、他はすぐに入れ替える**
2. 1 つの行を直接書き換え、変更のたびに公開後の審査をかける
3. 重要な項目の編集のたびに、リスティングを `in_review` に戻して検索から外す

## Decision

1 を採用する。

- 状態は `draft`・`in_review`・`listed`・`snoozed`・`suspended`・`archived`。遷移は `transitionListing()` だけが書く。`suspended` の出入りは T&S の措置の関数だけ。止まる前の状態を覚え、生きている措置が 1 件もなくなった時だけ、そこへ戻す（2026-12-24 に追加）。
- 内容は `listing_revisions` と `listing_texts` の行。`published_revision_id` が指す改訂は書き換えない。
- 重要な項目（種類、定員、寝室とベッド、浴室、題名、説明、写真）を含む編集は、編集中の改訂を審査し、`allow` で入れ替える。審査の間は古い改訂を出し続ける。
- 重要でない項目（設備、ハウスルール、他の文）は、同期的な検査を通れば保存時に入れ替える。
- 料金の規則・カレンダー・滞在の規則・チェックインの時刻・即時予約・キャンセルポリシーは改訂に入れない。変化で `listing_version`（見積もりの確認）か `calendar_version`（空室）か `pricing_version`（料金。見積もりを無効にしない）を上げる。両方の変化と状態の変化で `search_version` を上げ、検索の文書の外部バージョンにする。
- 改訂は消さない。見積もりのスナップショットに `revision_id` を入れる。

> 2026-12-24 の注記：`suspended` からの戻り先を追加した。前は、いつも `listed` に戻したので、ホストが休ませていたものも予約できるようになった。

### 他の案を選ばなかった理由

- **2**：公開後の審査が終わるまで、差し替えた写真で予約が取れる。偽のリスティングの手口を止められない。予約時の内容も残らない。
- **3**：写真 1 枚の修正で検索から消え、予約の機会を失う。ホストが直しを避ける。

## Consequences

- 良くなること：
  - 審査を通っていない重要な内容は、ゲストに出ない。
  - 予約時の内容を、改訂の ID で正確に再現できる。
- 引き受けるコスト：
  - 改訂の行が増える（1 リスティングで年に数十）。古い改訂は文の行だけ残し、写真は配るバケットに残す。
  - 編集中の改訂と公開している改訂の 2 つを画面で表示する必要がある（「審査中の変更があります」）。

## Confirmation

- PROP-LST-001（公開の改訂は 1 つで書き換えない）、PROP-LST-002（審査前の内容は出ない）、PROP-LST-007。
- ステートマシンの遷移の全組の表駆動テスト。
