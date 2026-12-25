---
status: proposed
date: 2026-12-23
---

# ADR-0043: プログラムを起動できる拡張は、別の extension-host で動かす

## Context

[ADR-0006](0006-extension-isolation-permissions-and-api.md) は、1 つのワークスペースの拡張を 1 つの `extension-host` で動かすとした。権限は、別のプロセスの `capability-check` が、`extension-host` の付けた拡張の ID を見て判断する。

Wasmtime に、実体の外に出られる欠陥があったとする。権限のない拡張が `extension-host` を乗っ取り、ID を偽れる。届く範囲は、同じプロセスにいる拡張の権限の合計になる（[security-and-workspace-trust.md](../architecture/security-and-workspace-trust.md) の 4.4 節）。言語サーバー以外でも `process` を持つ拡張は入りうる。その 1 つがあるだけで、合計は「利用者と同じ」になる。

## Options

1. **`process` を持つ拡張だけを、2 つ目の `extension-host` に置く**
2. すべてを 1 つに置く（ADR-0006 のまま）
3. 拡張ごとにプロセスを分ける

## Decision

1 を採用する。

- ワークスペースごとに、`process` を持たない拡張の `extension-host` と、持つ拡張の `extension-host` の最大 2 つ。該当する拡張がなければ、そのプロセスは作らない。
- `workspace-host` は、どちらのプロセスにどの拡張がいるかを自分の表で持つ。1 つ目から来た `process` のリクエストは、付いている ID が何でも拒否する。
- manifest で言語サーバーを宣言するだけの拡張は、起動を `workspace-host` が行う（[language-features.md](../architecture/language-features.md)）。コードが `process` の API を輸入していなければ、1 つ目に置く。表示する権限の重さは変わらない（ADR-0006）。
- 更新で `process` が増えたら、同意後に 2 つ目へ移す。

2 を採らない理由：サンドボックスの欠陥 1 つで、権限のない拡張が何でもできる。3 は、[ADR-0001](0001-stack-process-model-and-original-parts.md) のとおり、メモリを払いすぎる。

## Consequences

- 良くなること：WASM のサンドボックスが破られても、権限のない拡張はプログラムを起動できない。
- 引き受けるコスト：メモリがプロセス 1 つ分増える（`ext-runtime-poc` で測る）。`process` を持つ拡張どうしは分けていない。
- [ADR-0006](0006-extension-isolation-permissions-and-api.md) と [ADR-0001](0001-stack-process-model-and-original-parts.md) の `extension-host` の数は、この決定に合わせて「最大 2」に直した（2026-12-23）。

## Confirmation

- 1 つ目の `extension-host` から、2 つ目の拡張の ID を付けた `process` のリクエストを送り、起動 0。
- 性能：2 つに分けても、拡張 20 個の合計が 600 MB 以内（NFR-004）。
