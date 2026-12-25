---
status: proposed
date: 2026-12-23
---

# ADR-0021: 小さな `sensor-guard` が起動の計画を渡し、2 つのプロセスが監視し合う

## Context

[ADR-0005](0005-last-known-good-self-recovery.md) の復旧は、「新しい組を読む前に、印を確認する」ことに頼る。確認する処理が、壊れうるセンサーの中にあると、壊れた時に確認できない。README は、監視を `sensor-guard` という小さな別のプロセスに分けている。残る問いは、`sensor-guard` 自身が壊れた時と、その更新である。

## Options

1. 確認する処理をセンサーの中に置く
2. `sensor-guard` に分け、OS のサービスの再起動の仕組みにだけ任せる
3. `sensor-guard` に分け、`sensor` と監視し合う。2 つを同時に更新しない

## Decision

3 を採用する。

- **`sensor-guard` だけが、どの組を読むかを決める。** `sensor` は「起動の計画」を受け取らなければ、規則を読まず、OS を待たせるイベントも購読しない（`passive`）。
- **`sensor-guard` は小さく保つ。** 持つのは、復旧の記録、組の署名とハッシュの確認、`sensor` の起動と停止、リソースの監視、だけ。規則の解釈器、イベントの処理、通信の処理を入れない。
- **合図**：`sensor` は 5 秒ごとに合図を送る。30 秒来なければ「固まった」とみなし、終わらせて起動し直す。固まりは、落ちたのと同じに数える。
- **`sensor-guard` の更新**は、`sensor` の更新と別の公開にし、同じリングを通す。`sensor` が確かめ役になり、新しい `sensor-guard` が 10 分動かなければ前のものに戻す。`trial` の間は、`sensor-guard` を更新しない。
- 2 つとも動かない時は、OS はそのまま動く。保護はなくなり、クラウドが無応答として気づく。

## Consequences

- 良くなること：
  - 新しいセンサーがどう壊れても、壊れていないコードが次の起動を決める
  - 固まったまま動かない状態を、落ちた状態と同じに扱える
- 引き受けるコスト：
  - プロセスが 1 つ増え、更新の公開も 2 種類になる
  - macOS では拡張を始めるのが OS なので、順番の守り方が Windows と違う（[ADR-0020](0020-macos-mdm-and-extension-lifecycle.md)）

## Confirmation

- 依存関係の検査：`sensor-guard` が `content-interp` と `detect-core` に依存したら CI で落とす
- 注入：`sensor` と `sensor-guard` を、片方ずつ・両方、任意の時点で落とし、OS が動き続ける
- `sensor-guard` の新しいバージョンをわざと動かなくし、前のものに戻る
