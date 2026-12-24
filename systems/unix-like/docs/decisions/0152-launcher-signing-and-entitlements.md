---
status: proposed
date: 2026-12-19
---

# ADR-0152: 起動器の署名とエンタイトルメント

## Context

起動器（`<os>-vm`）は Virtualization.framework を使うので、`com.apple.security.virtualization`（真偽の値、macOS 11.0 から）のエンタイトルメントを付けて署名する必要がある（[Apple の文書](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.virtualization)、2026-12-19 に確認。ADR-0012）。ad hoc の署名（証明書なし）でこのエンタイトルメントが効くかは、資料の間で決め手がない（第三者の道具は効くとし、Apple の開発者フォーラムには失敗の報告がある。未検証）。macOS の外へバイナリを配るなら、Developer ID の署名と公証が要り、有料のアカウントが要る。

起動器の利用者は、開発者（人とエージェント）と、この設計を学ぶ読み手である（[intent.md](../intent.md)）。

## Options

1. **起動器は利用者が手元でビルドし、自分で署名する。まず ad hoc、だめなら無料の開発の証明書。S1 ではバイナリを配らない。**
2. **Developer ID で署名・公証したバイナリを配る。**
3. **署名の要らない形（QEMU の HVF で手元も動かす）にして、Virtualization.framework を使わない。**

## Decision

1 を採用する。

- **エンタイトルメント**：`com.apple.security.virtualization` = 真 だけ。S2 のネットワークは NAT で、`com.apple.vm.networking` は付けない。
- **署名の順**：(a) ad hoc（`codesign -s -` に `--entitlements`）。(b) 起動しなければ、無料の開発の証明書（Apple のアカウントの個人のチーム）。どちらで動いたかを `toolchain/host.toml` に書き、手順を開発リポジトリの README に書く。
- **配布**：S1 では起動器のバイナリを配らない。リリースの成果物は、カーネルとディスクのイメージと目録だけ（ADR-0151）。起動器はソースとタグで配る。
- **名前**：バンドルの ID、署名の識別子、実行ファイルの名前に、本家の名前を使わない。
- **確かめる時**：`vz-devicetree-poc` で (a) を試す。macOS の更新のたびに、リリースの前の手元の試験で起動器の終了の符号を確かめる（ADR-0012 の Confirmation）。

他の案を退けた理由：

- 2 は、利用者が楽だが、有料のアカウントと公証の手順の保守が要る。読み手は開発者で、ソースからのビルドで足りる。配るかは範囲の判断として PM に委ねる。
- 3 は、署名が要らないが、ユーザーが決めた開発の場（Virtualization.framework）と合わず、ADR-0004 の 2 つの場の設計を崩す。

## Consequences

- 良くなること：
  - 有料のアカウントなしで、エージェントと開発者が手元で起動器を使える（(a) か (b) が効けば）。
  - 配布の手順（公証）を S1 で持たない。
- 引き受けるコスト：
  - 利用者ごとに Xcode と署名の手順が要る。
  - (a) も (b) も効かなければ、有料のアカウントが要る。その場合はこの ADR を直し、費用を [capacity.md](../architecture/capacity.md) に足す。

## Confirmation

- `vz-devicetree-poc` の記録に、どの署名で VM が起動したかを残す。
- 起動器の試験（終了の符号 0・124・2・4）を、リリースの前に手元で動かす。
