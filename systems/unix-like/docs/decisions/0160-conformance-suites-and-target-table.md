---
status: proposed
date: 2026-12-19
decide_after: conformance-suite-poc（E10-S1）
---

# ADR-0160: 適合の試験の集まりの役割と、関数ごとの対象の表

## Context

NFR-002 は、適合の対象の表の試験の合格率 100% を求める。[ADR-0010](0010-verification-strategy.md) は、既存の適合の試験の集まりから対象の部分を選ぶと決め、どの集まりかを `conformance-suite-poc` に回した。

考えること：

- 既存の集まりの候補は、LTP の中の Open POSIX Test Suite（LTP は GPL-2.0。部分のライセンスは未検証）、LTP の `syscalls`（Linux の振る舞いに寄る）、The Open Group の認証の試験（入手の条件は未検証。認証は intent の Non-goals）。
- 外の試験は、試験の ID に本システムの要件の ID を含められない（ルートの AGENTS.md は試験の名前に要件の ID を求める）。
- 外の試験の結果には、PASS・FAIL のほかに UNRESOLVED・UNSUPPORTED などがあるとされる（未検証）。何を合格率に数えるかで、100% の意味が変わる。
- GPL の試験の道具を動かすこと・結果の公開・イメージの配布は、法務の確認待ち（[intent.md](../intent.md) の L2・L3）。

## Options

1. **自前の Rust の試験を主にし、Open POSIX Test Suite の対象の部分を外の基準として足す。関数ごとの対象の表に、POSIX の節・試験の ID・状態・対象外の理由・QA の承認を書く。外の結果は 3 つの判定に写す。**
2. **Open POSIX Test Suite だけで判定する。**
3. **自前の試験だけで判定する。**

## Decision

1 を採用する。最終の選定は `conformance-suite-poc` の結果で確かめる。

- **自前の試験**：POSIX の文から書く VM のシステムコールの試験。対象の表の全部の行に 1 つ以上置き、試験の ID に要件の ID を含める。
- **外の基準**：Open POSIX Test Suite のうち、対象の表の関数の `conformance/interfaces` の分。自前の試験を書いた人（エージェント）の読み違いを見つけるために使う。
- **LTP の `syscalls`**：適合の判定には使わない。差分の試験（[ADR-0161](0161-differential-testing-and-explained-diffs.md)）の題材の候補にする。
- **対象の表**：[quality.md](../quality.md) の 2.2.3 のまとまりを関数ごとに分け、関数、POSIX の節と確かめる文の要約、自前と外の試験の ID、状態（対象・一部・S2・対象外）、対象外の理由、QA の承認を書く。正本は開発リポジトリの `conformance/targets.toml`。
- **結果の写し方**：PASS → 合格、FAIL → 失敗、UNRESOLVED → 失敗（調べて試験の側の問題なら、理由を書いて対象外に）、UNSUPPORTED → 表に理由があれば対象外、なければ失敗、UNTESTED → 対象外（理由を書く）。合格率 = 合格 /（合格 + 失敗）。
- **法務**：結論が出るまで、外の試験の結果は要約（数）だけを公開し、試験のイメージは配らない。

他の案を退けた理由：

- 2 は、外の基準だけなので、エージェントの読み違いが入らない。しかし要件の ID と結び付かず、失敗から要件を辿れない。ライセンスの結論しだいで判定の仕組みごと使えなくなる。
- 3 は、ライセンスの心配がない。しかし期待の値を書く人の誤解がそのまま試験に入る（ADR-0010 が退けた案 2 と同じ問題）。

## Consequences

- 良くなること：
  - 失敗した試験から要件の ID と POSIX の文へ辿れる。
  - 外の試験が使えなくなっても、判定の主の部分は残る。
- 引き受けるコスト：
  - 対象の表の保守（行ごとの承認）が要る。
  - UNRESOLVED を失敗に数えるので、外の試験の不具合で合格率が下がることがある。調べて対象外にする手間が要る。

## Confirmation

- 対象の表の「対象」の行に、自前の試験が 1 つ以上あることを CI で確かめる。
- 結果の写し方の決定表（DT-CONF-001）を、作った結果の組で試験する。
