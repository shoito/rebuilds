---
status: proposed
date: 2026-12-19
---

# ADR-0150: ツールチェーンの固定と再現できるビルド

## Context

NFR-013 は、同じソースと同じツールチェーンから、同じカーネルのイメージ（ハッシュが一致）を作ると決めた。ユーザーランドの領域は、これをディスクイメージに広げた（[userland-and-libc.md](../architecture/userland-and-libc.md) の REQ-USER-005）。ADR-0001 は Rust の安定版と `aarch64-unknown-none` を選び、ビルドの対象のバージョンの固定をこの領域に任せた。

Rust の対象の文書は、カーネルを書くときは浮動小数点を使わない `aarch64-unknown-none-softfloat` を勧めている（[rustc のページ](https://doc.rust-lang.org/rustc/platform-support/aarch64-unknown-none.html)、2026-12-19 に確認）。プロセスの領域は、例外の入口で浮動小数点・SIMD のレジスタを保存しない前提にしている（[processes-and-scheduling.md](../architecture/processes-and-scheduling.md) の問い）。`rust-toolchain.toml` はバージョンまで固定できる（[rustup](https://rust-lang.github.io/rustup/overrides.html)）。時刻は `SOURCE_DATE_EPOCH` で固定するのが一般の方法である（[reproducible-builds.org](https://reproducible-builds.org/specs/source-date-epoch/)）。

## Options

1. **Rust をバージョンまで固定し、カーネルは `-softfloat` の対象。パスと時刻をビルドから消し、CI で別の実行環境で 2 回ビルドしてハッシュを比べる。**
2. **`stable` の最新を使い、再現は手元でときどき確認する。**
3. **Nix などの宣言的なビルドの仕組みに、ツールチェーンごと載せる。**

## Decision

1 を採用する。

- **Rust**：`rust-toolchain.toml` に `channel = "1.100.1"`（書いた時点の最新の安定版）、`profile = "minimal"`、`components = ["clippy", "rustfmt", "llvm-tools"]`、`targets = ["aarch64-unknown-none-softfloat", "aarch64-unknown-linux-musl"]`。
- **対象**：カーネルは `aarch64-unknown-none-softfloat`。カーネルで浮動小数点・SIMD のレジスタを使わない。ユーザーランドは `aarch64-unknown-linux-musl`（静的リンク。ADR-0005）。
- **crate**：`Cargo.lock` を入れ、ビルドは `--locked` だけ。
- **ほかのツール**：musl のソース、QEMU、Linux の比べる相手のイメージ、CI のコンテナは、バージョンとハッシュ（コンテナは digest）で `toolchain/*.toml` に固定する。固定を変える変更は 1 つの PR に分け、夜ごとの試験のすべてを通してからマージする。
- **カーネルの設定**：`rust-lld` と自前のリンカースクリプト、`panic = "abort"`、`-C force-frame-pointers=yes`、リリースは `codegen-units = 1`、リンカーの `--build-id=sha1`、`--remap-path-prefix`、`SOURCE_DATE_EPOCH` = コミットの時刻。
- **成果物**：すべてを残した `kernel.elf` から、`llvm-objcopy` でヘッダー付きの生の `kernel.img` を作る。
- **確認方法**：夜ごとに、x64 と arm64 の実行環境で同じコミットをビルドし、`kernel.img` と `rootfs.img` の SHA-256 を比べる。違えばその日のマージを止める。ランチャー（Swift）は対象外。

他の案を採用しなかった理由：

- 2 は、手間が少ないが、Rust のバージョンが上がるたびにイメージのハッシュが変わり、NFR-013 を確認できない。差分の原因の切り分けも難しくなる。
- 3 は、強い再現を得られるが、仕組みの学習と保守が重く、エージェントが Nix の式を誤りやすい。固定とハッシュの比較で NFR-013 は満たせる。

## Consequences

- 良くなること：
  - 同じコミットから同じイメージができ、利用者の報告とクラッシュの記録を、どのビルドのものか特定できる（`build_id`）。
  - カーネルで浮動小数点を使わないので、例外の入口の保存が軽い（NFR-006）。
- 引き受けるコスト：
  - Rust のバージョンを上げる PR を定期的に作る必要がある。
  - `-softfloat` は ADR-0001 の文（`aarch64-unknown-none`）より狭い。ADR-0001 に、この対象に絞った旨を注記した（2026-12-23、DOC-035）。
  - 夜ごとに 2 回ビルドする分、CI の時間が増える（[capacity.md](../architecture/capacity.md) の 7.2 節の費用に入れる）。

## Confirmation

- PROP-DEL-001（別の実行環境のビルドの SHA-256 の一致）を夜ごとに確認する。
- CI の設定の検査で、`rust-toolchain.toml` と `toolchain/*.toml` の値が、ビルドで使った値と一致することを確認する。
- カーネルの ELF に浮動小数点・SIMD の命令がないことを、`llvm-objdump` の結果の検査で確認する。
