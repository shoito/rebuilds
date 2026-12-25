---
status: proposed
date: 2026-12-23
---

# ADR-0052: 公開は、審査した組のコピーを指す

## Context

- 1 つの商品には、本文（`content_rev`）、掲載情報（題・説明・表紙）、試し読み、値段、発売日、権利がある。変わる早さも、変える人も違う。
- 発売中に説明の誤字を直し、同時に次の内容のバージョンを審査に出すことがある。1 行を書き換える形では、審査した本文と、公開した本文が違いうる。
- 販売を止めることと、買った人の利用を止めることは、別の操作で表す（[ADR-0007](0007-revision-and-withdrawal.md)）。
- 提出のコピーと、公開の参照先を替える形は、[app-store の ADR-0018](../../../app-store/docs/decisions/0018-submission-snapshots-and-live-pointer.md) で設計している。

## Options

1. **本文・掲載情報・試し読みを 1 つのコピーに固定して審査し、公開はコピーを指す。値段・権利・停止フラグはコピーの外に置く**
2. すべてを 1 つのコピーに入れる
3. 部品ごとに審査し、公開時に最新のものを組み合わせる

## Decision

1 を採用する。コピーと参照先の仕組みは app-store の ADR-0018 を引き継ぐ。ここでは、本に固有の分け方を決める。

- `listing_release` は、`edition_id`、`content_rev`、`metadata_rev`、`sample_rev`、年齢区分の申告を固定する。作った後は変えない。直すときは次の番号を作る。
- 公開は、`editions.live_release_id` を替えることである。替える時に、販売の条件（[publisher-portal-and-catalog.md](../architecture/publisher-portal-and-catalog.md) の DT-PUB）を確認し直す。
- 値段はコピーに入れない。毎週変わる値引きのたびに、本文の審査を待たせないためである。代わりに日時のある表で持つ（[ADR-0054](0054-price-schedule-and-pricing-model.md)）。
- 権利の期間もコピーに入れない。期限は、公開後にも来る（[ADR-0053](0053-rights-grants-and-evidence.md)）。
- **「販売中」の列を作らない。** 売ってよいかは、指しているコピー、発売時刻、DT-PUB の条件、停止フラグ（[ADR-0050](0050-availability-holds-per-reason.md)）から、1 つの関数で計算する。買った人の利用は、この関数の結果に入れない。
- 1 つの版で、審査に出せるコピーは同時に 1 つ。取り下げて出し直せる。
- `build_id` はコピーに入れない。変換の修正では文字列が変わらないので（[ADR-0005](0005-book-package-and-conversion.md)）、審査をやり直さない。

2 は、値引きのたびにコピーと審査が必要である。3 は、誰も見ていない組み合わせが店に出る。

## Consequences

- 良くなること：店に出ている本について、「誰がどの本文と説明を見て通したか」を 1 つの ID で示せる。
- 引き受けるコスト：説明だけの修正でもコピーが増える。審査は、変わった部分だけを表示して軽くする。

## Confirmation

- PROP-PUB-001：任意の提出・取り下げ・承認・公開の列で、`live_release_id` が指すコピーには、承認の記録がある。承認後にコピーは変わらない。
- PROP-PUB-002：DT-PUB の条件をどう変えても、購入のライセンスの数が変わらない。
