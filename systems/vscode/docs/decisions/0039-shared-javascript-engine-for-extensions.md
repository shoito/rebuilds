---
status: proposed
date: 2026-12-23
---

# ADR-0039: TypeScript の拡張は JavaScript の束で配り、エンジンはアプリが持つ

## Context

[ADR-0006](0006-extension-isolation-permissions-and-api.md) は、拡張を WASM の部品だけにし、TypeScript は「小さな JavaScript のエンジンごと WASM にする」とした。エンジンを拡張の 1 つずつに入れるか、アプリが 1 つ持つかは決めていない。

ComponentizeJS は、SpiderMonkey を元にしたエンジンを部品に入れる。資料は大きさを約 8 MB とし、試しの段階で安定を約束しないと書く（[ComponentizeJS](https://github.com/bytecodealliance/ComponentizeJS)、2026-12-23 に確認）。ADR-0006 が見直しの線にした 10 MB に近い。

[architecture/README.md](../architecture/README.md) の 2 節は、拡張の取得を 1 回 1 MB、月 180 万回と置く。全部の拡張に 8 MB のエンジンが入れば、送り出しは 180 万 × 8 MB ＝ 月 14.4 TB 増え、S1 の全体（月 約 11 TB）が 2 倍を超える。エンジンに脆弱性が見つかったときは、作者の全員が作り直すまで直らない。

## Options

1. **アプリがエンジンの WASM を 1 つ同梱し、拡張は JavaScript の束だけを配る**
2. 拡張ごとに、エンジンを入れた部品を配る
3. 公開の時に、レジストリがエンジンを入れて部品を作る

## Decision

1 を採用する。

- 拡張の包みは 2 種類にする。`kind: wasm`（Rust など。部品そのもの）と、`kind: js`（1 つにまとめた ES のモジュール）。どちらも同じ WIT の世界を実装し、権限・上限・API に差を付けない。
- エンジンは `js-runtime` という 1 つの WASM の部品で、アプリに同梱し、アプリの署名の中に入る。候補は QuickJS-ng と、StarlingMonkey。`ext-runtime-poc` で大きさ、有効化の時間、診断 1 万件の受け渡しを比べて選ぶ。ネイティブの V8 などは持たない。
- 拡張ごとに別の `Store` と別の実体を作る。共有するのは、翻訳した機械語（読み取り専用）だけで、メモリとハンドルは共有しない。
- エンジンは、外の世界を WIT の輸入からだけ得る。`fetch`・ファイル・環境変数を持たず、時計と乱数もホストが渡す。
- `eval` と `Function` による文字列の実行を切る。検査した中身と動く中身を同じにするためである。
- エンジンの更新はアプリの更新で届く。更新の前に、公開の `js` の拡張の全部を、有効化の試験に通す（[extension-registry.md](../architecture/extension-registry.md) の隔離した実行を使う）。

2 を採らない理由：上の送り出しと、脆弱性の修正が届かないこと。3 は、作者が送った中身と配る中身が変わり、エンジンの更新のたびに全部を作り直して署名し直す。

ADR-0006 の「エンジンごと WASM にする」は、エンジンも WASM の中で動かす、という意味で守る。拡張の側に同梱はしない。

## Consequences

- 良くなること：TypeScript の拡張が数百 KB で済む。エンジンの脆弱性を 1 回のアプリの更新で直せる。
- 引き受けるコスト：エンジンの更新で、拡張の振る舞いが変わりうる。JIT がなく、計算の重い処理は遅い。重い処理は `wasm` で書いてもらう。
- エンジンの欠陥は、全部の `js` の拡張に共通する。それでも WASM の実体の中に閉じ、権限の検査は外側にある。

## Confirmation

- `ext-runtime-poc`：20 個の `js` の拡張で、有効化 300ms 以内、合計のメモリの増え 600 MB 以内（NFR-004）。外れたら ADR-0006 の案 2 を見直す。
- 分離の試験：2 つの `js` の拡張の間で、グローバルの値と原型の書き換えが見えない。
- `eval`・`Function`・WIT にない輸入の使用で、有効化が失敗する。
