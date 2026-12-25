---
status: proposed
date: 2026-12-23
---

# ADR-0041: 古い大きい番号の API は、最新の内部の API へ変換する層で支える

## Context

[ADR-0006](0006-extension-isolation-permissions-and-api.md) で、API の大きい番号を 3 年並べてサポートすると約束した。3 年間、エディタの中は変わり続ける。古い API の実装を別に残せば、セキュリティ修正も性能の改善も 2 か所に必要である。権限の検査が片方だけ古くなるのが、いちばん危ない。

WIT は、追加した項目に `@since`、試験的な項目に `@unstable`、廃止の項目に `@deprecated` を付けられる（[WIT の資料](https://component-model.bytecodealliance.org/design/wit.html)、2026-12-23 に確認）。

## Options

1. **ホストの実装は最新の 1 つだけ。古い番号の WIT は、Rust の薄い層で最新の内部の API に変換する**
2. 大きい番号ごとに、ホストの実装を丸ごと残す
3. 公開時に、レジストリが古い拡張を新しい API の形に変換する

## Decision

1 を採用する。

- 内部の API（`ext-core-api`）は公開しない。WIT の `1.x`・`2.x` のどれも、`ext-core-api` へのコピーである。`capability-check`（`workspace-host` の側。[security-and-workspace-trust.md](../architecture/security-and-workspace-trust.md) の 4.4 節）へのリクエストと、リソースの計測は、`ext-core-api` の入口からだけ行う。変換する層からは行えない。
- 変換する層は、型変換と、意味の違いの吸収だけをする。状態、I/O、権限の判断を持たない（crate の依存で止める）。
- 新しい大きい番号を出す条件は 3 つ。変換する層で古い番号のサンプルがすべて通る。移し方の手引きがある。困っている拡張 2 つの例が ADR にある。
- 変換できない変更は出さない。古い意味を最新の API で表せないなら、最新の API の側に、内部だけの入口を追加する。
- 小さい番号の追加には `@since` を付け、manifest の `api: "1.4"` を「1.4 以上の 1.x」と読む。アプリより新しい番号を求める拡張は入れず、前のバージョンを使い続ける。
- 古い番号を変換の層で支え、廃止の前に通知する考え方は [Shopify の ADR-0076](../../../shopify/docs/decisions/0076-api-runtime-version-lifecycles.md) と同じである。ただし、サポートを終えた番号を新しい番号で答える「繰り上げ」はしない。長さは ADR-0006 の 18 か月と 3 年を使う。3 年の数え始めは、新しい大きい番号が安定のアプリに入った日とする。

2 を採らない理由：権限の検査が 2 組になる。3 は、作者が送っていない中身を作者の名前で配ることになる。

## Consequences

- 良くなること：セキュリティ修正が 1 か所ですべての番号に効く。
- 引き受けるコスト：コピーの分の遅れ。内部の API が、古い番号の意味に縛られる。

## Confirmation

- 公開した番号ごとのサンプルの拡張を、変えずに CI で動かす（ADR-0006）。期待は、画面に出る値のコピーで比べる。
- 変換する層の crate が、`capability-check`・ファイル・通信の crate に依存していないことを `deps-policy` で確認する。
- WIT の差分の検査：消す、型を変える、`@since` のない追加を落とす。
