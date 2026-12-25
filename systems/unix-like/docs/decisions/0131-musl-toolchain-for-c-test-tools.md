---
status: proposed
date: 2026-12-19
---

# ADR-0131: C のテストツールを、固定した musl で静的にビルドする

## Context

POSIX の適合性テストスイートと多くのテストツールは C で書かれている。[ADR-0005](0005-linux-aarch64-syscall-abi-subset.md) で、これらを musl と静的にリンクして動かすと決めた。musl は MIT のライセンスで（[musl の about](https://musl.libc.org/about.html)、2026-12-19 に確認）、カーネルのコアではない。

決めていないのは次のこと。

- musl をどこから取り、どうビルドするか（ホストの Mac か、CI の Linux か）。
- 試験の ELF の形（`ET_EXEC` か static-pie の `ET_DYN` か）。S1 の ELF の読み込みは静的な ELF だけを受ける（[ADR-0007](0007-process-model-and-scheduler.md)）。
- 再現できるビルド（NFR-013）と、配布するときの表示（[intent.md](../intent.md) の L3）。

## Options

1. **musl のソースをバージョンと SHA-256 で固定し、CI の Linux の実行環境の上で clang と lld でビルドする。テストツールは `-static -no-pie` で `ET_EXEC` にする。手元では同じ手順をコンテナで動かす。**
2. **Linux のディストリビューションが配る musl のクロスのツールチェーン（パッケージ）を使う。**
3. **1 と同じだが、テストツールを static-pie にする。**

## Decision

1 を採用する。

- **取り方**：musl のソースの tarball を、バージョンと SHA-256 を固定して取る。固定の値は delivery の領域のツールチェーンの表に書く（最新のバージョンは未検証。固定するときに確認する）。
- **ビルド**：CI の Linux の実行環境で、固定した clang と lld で AArch64 向けに静的のライブラリだけを作る（共有のライブラリと動的リンクの解釈系は作らない）。手元の Mac では、同じ手順をコンテナで動かす（ビルドだけで、VM は動かさない）。
- **試験の ELF**：`-static -no-pie`。CI で、AArch64・`ET_EXEC`・`PT_INTERP` なしを検査し、外れたらイメージに入れない（PROP-USER-004）。static-pie と動的リンクは S2 に、ELF の読み込みの拡張と合わせて追加する。
- **補助の表**：musl の静的なバイナリが起動のときに読む補助の表の項目と、最初に呼ぶシステムコールを、musl のソース（MIT。L2 の GPL の制限の外）で確認し、processes-and-scheduling と syscalls-and-abi の要件に足す（E10-S2）。
- **配置**：musl でビルドしたものは試験のイメージにだけ入れる。表示（COPYRIGHT）を `/usr/share/licenses/` に置く。配布物での表示の形は法務の確認待ち（L3）。
- **名前**：ツールチェーンの対象の名前（`aarch64-linux-musl` など）は、外の標準名前としてそのまま使う。本システムが作るツール・ファイル・crate の名前には使わない（AGENTS.md）。

他の案を採用しなかった理由：

- 2 はすぐ使える。しかしパッケージのバージョンがディストリビューションの都合で変わり、再現できるビルドを保ちにくい。macOS の手元で同じものを得にくい。
- 3 は、S2 のアドレス空間の配置の乱数化に近づく。しかし S1 の ELF の読み込みに再配置の処理（musl の起動の中で自分を再配置するにしても、カーネルが `ET_DYN` を置く場所を決める処理）を追加することになり、E3 の範囲が広がる。

## Consequences

- 良くなること：
  - 同じソースと同じツールチェーンから、同じ試験の ELF ができる。
  - 同じ ELF を Linux でも本システムでも動かせ、差分テストの基準になる。
- 引き受けるコスト：
  - musl のビルドの保守（バージョンの更新、clang の更新との相性）。
  - static-pie を前提にするテストツールは、S1 では動かない。

## Confirmation

- CI で、musl の tarball の SHA-256 の照合と、試験の ELF の検査（PROP-USER-004）を毎回動かす。
- 夜ごとに、同じ入力から 2 回ビルドした試験の ELF のハッシュが一致することを確認する。
