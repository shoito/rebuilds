---
status: proposed
date: 2026-12-19
---

# ADR-0020: EL1 への降り方と最初の MMU の作り方

## Context

Linux の arm64 の起動の規約では、カーネルは非セキュアの EL2（推奨）か EL1 で、MMU を切った状態で入口に来る。イメージは 2 MiB の境の番地 + `text_offset` に置かれ、どの番地かはカーネルには前もって分からない（[Booting AArch64 Linux](https://kernel.org/doc/html/v6.16/arch/arm64/booting.html)、2026-12-19 に確認）。Virtualization.framework がどの EL で入れるかは確かめられていない（[boot-and-platform.md](../architecture/boot-and-platform.md) の 3 節。未検証）。

ADR-0006 は、カーネルを上位の範囲に置き、直接の写像を `0xffff_0000_0000_0000` から持つと決めた。物理の置き場所が場ごとに違う（QEMU は RAM が `0x4000_0000` から、Virtualization.framework は `0x7000_0000` からとの報告）ので、カーネルのコードの仮想の番地を物理の番地から切り離す必要がある。

## Options

1. **EL2 で来たら VHE を使わずに EL1 へ降りる。カーネルのイメージを固定の高い番地（`0xffff_ffff_8000_0000`）にリンクし、MMU を有効にする前のコードは PC からの相対の番地だけで書く。最初の表は 2 MiB のブロックだけで作る。**
2. **EL2 のまま VHE でカーネルを動かす。**
3. **イメージを番地に依らない形（PIE）でリンクし、起動の時に再配置の表を当てる。**

## Decision

1 を採用する。

- **EL**：EL2 で来たら、`HCR_EL2.RW` = 1、`CNTHCTL_EL2.EL1PCTEN`・`EL1PCEN` = 1、`CNTVOFF_EL2` = 0、`ICC_SRE_EL2.Enable`・`SRE` = 1、`SPSR_EL2` = EL1h で DAIF を止めた状態にして、`eret` で EL1 に降りる。EL3 で来たら止める。全部のコア（副のコアを含む）が同じ手順を通る。
- **番地**：48 ビット（`T0SZ` = `T1SZ` = 16）、4 KiB の粒度。カーネルのイメージは `0xffff_ffff_8000_0000` から。直接の写像は ADR-0006 のとおり `0xffff_0000_0000_0000` + 物理の番地。
- **最初の表**：`.bss` に静的に置き、イメージを含む 2 MiB のブロックを、恒等の写像（TTBR0）と高い番地（TTBR1）の両方に写す。高い番地へ飛んだ後、恒等の写像は使わない（最初のユーザーのプロセスが TTBR0 を替える）。
- **権限**：最初の表では W^X を守らない。物理メモリの管理ができた段（[boot-and-platform.md](../architecture/boot-and-platform.md) の段 5）で、`.text` を読み出しと実行、`.rodata` を読み出し、`.data`・`.bss` を読み書きと実行不可の 4 KiB の表に作り直す。
- **属性**：`MAIR_EL1` の 0 = `Device-nGnRE`（[memory.md](../architecture/memory.md) の装置の窓と同じ）、1 = 通常のメモリ（書き戻し）、2 = 通常のメモリ（キャッシュなし）。
- **書き方**：段 0〜3 は `arch` の crate の 1 つのアセンブリのファイルに置き、`adr`・`adrp` 以外の番地の計算を使わない。Rust に入るのは高い番地へ飛んだ後にする。

他の案を退けた理由：

- 2 は、EL2 で来る場では切り替えが要らないが、EL1 で来る場（来る可能性がある）では使えない。2 つの道筋を持つことになり、ADR-0004 の「場の名前で分岐しない」と合わない。
- 3 は、置き場所の自由が増えるが、再配置の処理を MMU の前に Rust なしで書く必要があり、誤りが起動の最初の段に入る。固定の高い番地で足りる。

## Consequences

- 良くなること：
  - EL と物理の置き場所の違いを、起動の最初の数十命令の中に閉じ込められる。それより後のコードは 1 つの状態だけを考えればよい。
  - カーネルのシンボルの番地が、場と起動ごとに変わらない。クラッシュの記録の番地をそのままシンボルに引ける（[observability.md](../architecture/observability.md)）。
- 引き受けるコスト：
  - 起動の段 2〜5 の間、W^X が成り立たない。その間に外の入力を実行しないことを、段の順序で守る。
  - カーネルの番地の乱数化（KASLR）を持たない。S1 の脅威のモデルで受け入れるかは [security.md](../architecture/security.md) で決める。
  - 最初の表は、イメージが 2 MiB の境をまたがない前提（`image_size` ≦ 2 MiB × 表の項目の数）。イメージが 4 MiB（[memory.md](../architecture/memory.md) の見積もりの上限）を越えたら、表の項目を足す。

## Confirmation

- 決定表 DT-BOOT-001（`CurrentEL` × 入口のレジスタ）を、QEMU の `virtualization=on`（EL2 から入る）と既定（EL1 から入る）の両方で VM の試験にする。
- イメージを 2 MiB の境の別の番地に置いて起動する試験を、CI で動かす。
- 段 5 の後に、`.text` に書き込む試験と `.data` を実行する試験が、権限のフォルトで止まることを確かめる。
