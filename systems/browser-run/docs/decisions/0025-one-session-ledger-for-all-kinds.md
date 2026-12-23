---
status: proposed
date: 2026-12-23
---

# ADR-0025: 3 種類の貸し出しを 1 つの台帳で扱い、遷移を 1 つの関数に閉じる

## Context

VM を使う仕事は 3 種類ある。借り手がつなぐセッション、1 回だけの操作、クロールである。どれも、VM を取り、使い、壊し、使用量を残す。

[ADR-0004](0004-session-lifecycle-drain-and-patching.md) の性質（PROP-SES-001）は、「生きている VM には、必ず 1 つの閉じていないセッションか、プールの記録がある」である。1 回だけの操作の VM にも記録が要る。

遷移を起こす者は多い。借り手の API、`host-agent` の報告、当番の drain、悪用の停止、照らし合わせの仕事である。書く場所が分かれると、二重に閉じたり、理由が後から変わったりする。

## Options

1. **1 つの `sessions` の表に種類の列を持ち、遷移の関数を 1 つにする**
2. 種類ごとに表とステートマシンを分ける
3. 出来事だけを追記し、状態は計算で求める

## Decision

1 を採用する。

- `sessions.kind` は `session`・`quick_action`・`crawl`（[ADR-0087](0087-admission-order-kind-slots-and-shortage-tiers.md) の種類と同じ）。状態、理由のコード、VM の壊し方は同じである。
- 種類で変えるのは、待つ時間・寿命・つなぎ直しの可否の 3 つだけにする。値は [session-lifecycle.md](../architecture/session-lifecycle.md) の表に置く。
- 遷移は `transition(session, event)` の 1 つの関数だけが行う。純粋な関数にし、決定表（DT-SES-001）と同じ形にする。DB には、`version` の列を比べて書く。負けた側は読み直す。
- 終わりの理由は、`closing` に入るときに 1 回だけ書く。後から来た理由は、出来事の記録（`session_events`）に残すだけで、上書きしない。
- 遷移の行と、知らせ・使用量に渡す行（outbox）は、同じトランザクションで書く。
- 閉じた行は、日ごとの区画に分け、90 日で消す。使用量の行は別に持つ（metering-and-billing の領域）。

### 始まらなかった貸し出し

空きがない・割り当てが間に合わないときは、`active_at` が空のまま `closed` にする。理由は `internal_error`、細目（`close_detail`）は `no_capacity` か `assign_timeout` にする。NFR-010（失われたセッション）は、`active_at` のある行だけを数える。始まらなかった分は、NFR-001（作る API の成功）で数える。

### 退けた理由

- 2 は、「生きている VM に対応する記録」を探す場所が 3 つになり、照らし合わせで見落とす。
- 3 は、同時の数を数えるために毎回計算が要る。出来事は、調べのために残すだけにする。

## Consequences

- 良くなること：VM の漏れを、1 つの表と 1 つの照らし合わせで見つけられる。
- 引き受けるコスト：1 回だけの操作でも、台帳に 1 行と 3〜4 回の更新がかかる。最大で毎秒 72 件 × 4 ＝ 約 290 回の書き込みになる。

## Confirmation

- lint：`sessions.status` を書く SQL が、`transition` のほかにない。
- DT-SES-001 の全部の「状態 × 出来事」を、表駆動のテストで確かめる。表にない組は、テストが落ちる。
- 性質（PROP-SES-002）：`closing` に入った後、任意の出来事の並びで、理由が変わらない。
