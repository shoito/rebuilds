---
status: proposed
date: 2026-12-19
---

# ADR-0130: ユーザーランドのランタイムの crate と、1 つにまとめたコマンド

## Context

[ADR-0005](0005-linux-aarch64-syscall-abi-subset.md) は、ユーザーランドの Rust のプログラムが自前の小さなシステムコールの層を持つと決めた。決めていないのは次のこと。

- その層の形（`no_std` か、Rust の標準ライブラリか）と、番号・構造体の構造をどこから取るか。
- 基本のコマンド（`ls`・`cat` など 20 余り）を、別々の ELF にするか、1 つにまとめるか。

考えること：

- カーネルとユーザーランドで番号の表が 2 つあると、食い違いが起きる。1 つにすると、誤りが両方で同じになり、自分どうしの試験では見つからない。
- 同じ ELF を Linux の AArch64 でも動かせれば、差分テスト（[ADR-0010](0010-verification-strategy.md)）でその共通の誤りを見つけられる。
- 小さなイメージ（NFR-008）と、CI のビルドの時間（NFR-010）。

## Options

1. **`no_std` と `alloc` の上に自前の `<os>-rt` を作り、番号と構造体の構造はカーネルと共有する `<os>-abi` から取る。基本のコマンドは 1 つの ELF（`/bin/box`）にまとめ、`argv[0]` で選ぶ。init とシェルは別の ELF。**
2. **Rust の標準ライブラリを `aarch64-unknown-linux-musl` の対象で使い、コマンドを別々の ELF にする。**
3. **1 と同じ `<os>-rt` で、コマンドを別々の ELF にする。**

## Decision

1 を採用する。

- **`<os>-abi`**：番号、構造体の構造、定数（`O_*`・`E*`・`S_IF*` など）だけを持つ、`no_std` で `unsafe` のない crate。カーネルの `syscall_table` とユーザーランドが同じものを使う。中身は公開文書から書き起こす（Linux の UAPI のヘッダーファイルをコピーするかは [intent.md](../intent.md) の L2）。
- **`<os>-rt`**：`_start`、システムコールの包み（`Result<T, Errno>` を返す）、`brk` と無名の `mmap` の上の割り当て、バッファ付きの入出力、パニック（標準エラーに 1 行、`SIGABRT`）、シグナルの踏み台。vDSO とスレッドは持たない。`unsafe` を持てる crate の一覧に追加する。
- **Linux でも動く**：`<os>-rt` は Linux の AArch64 の ABI だけを使うので、同じ ELF が Linux でも動く。差分テストと、コマンドを Linux の上で動かす試験を夜ごとに置く。
- **`/bin/box`**：基本のコマンドを 1 つの ELF にまとめ、各コマンド名を `/bin/box` へのハードリンクにする。`argv[0]` の最後の部分で選ぶ。コマンドの crate は `#![forbid(unsafe_code)]`。
- **init とシェル**：別の ELF にする。init が `/bin/box` の不具合で起動できなくなることを避け、シェルの大きさと試験を分ける（中身は [terminals-and-shell.md](../architecture/terminals-and-shell.md)）。

他の案を採用しなかった理由：

- 2 は、標準ライブラリの便利さ（`std::fs`、`String` の書式）を使える。しかし `std` は起動とスレッドの準備で多くのシステムコールを呼び（どれを呼ぶかは未検証）、S1 の `syscall_table` に不要な行を追加することになる。ユーザーランドが musl の解釈に頼るので、カーネルの誤りが musl に吸収されて見えにくくなる。
- 3 は、コマンドごとに試験とビルドを分けられる。しかし ELF ごとに `<os>-rt` と書式の処理のコピーが入り、イメージが数倍になり、ビルドの時間も増える。

## Consequences

- 良くなること：
  - 番号の表は 1 つで、食い違いが起きない。共通の誤りは Linux との差分で見つかる。
  - 基本のイメージを 8 MiB 以内に収めやすい（[userland-and-libc.md](../architecture/userland-and-libc.md) の 6.3 節）。
- 引き受けるコスト：
  - `std` の容器や書式を使えず、`alloc` と `core::fmt` で書く。コマンドの実装の手間が増える。
  - 1 つの ELF の不具合が、すべてのコマンドに及ぶ。
  - `<os>-abi` の変更は、カーネルとユーザーランドの両方の試験を動かす。

## Confirmation

- `<os>-abi` の構造体の大きさと項目の位置を、公開文書から作った期待の表と比べるホストの試験（PROP-USER-001）。
- `/bin/box` と Rust の試験のプログラムを Linux の AArch64 の上で動かす試験（夜ごと）。
- `unsafe` を持てる crate の一覧の CI の検査に、`<os>-rt` だけが加わっていること。
