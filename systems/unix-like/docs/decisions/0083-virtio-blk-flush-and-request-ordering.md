---
status: proposed
date: 2026-12-19
---

# ADR-0083: virtio-blk のフラッシュと要求の順序

## Context

ファイルシステムは、確定の順序の中でフラッシュを出して `fsync` の約束を守る（ADR-0008）。virtio-blk では、書き込みは完了しただけでは揮発で、完了の後に出した `VIRTIO_BLK_T_FLUSH`（種類 4）が完了すると安定する。`VIRTIO_BLK_F_FLUSH`（ビット 9）を出さない装置は、完了の前に持続の記憶に届けてもよいが、必須ではない（[virtio 1.3](https://docs.oasis-open.org/virtio/virtio/v1.3/virtio-v1.3.html) の 5.2.6、2026-12-19 に確認）。装置は要求を順不同で完了してよい。

装置の側の設定も約束に効く。Virtualization.framework のディスクには同期の方式（`full`・`fsync`・`none`）があり、`full` だけが持続の記憶まで届ける（[VZDiskImageSynchronizationMode](https://developer.apple.com/documentation/virtualization/vzdiskimagesynchronizationmode)）。QEMU は `cache=unsafe` だけが客のフラッシュを無視する（[QEMU の man ページ](https://www.qemu.org/docs/master/system/qemu-manpage.html)）。

## Options

1. **`VIRTIO_BLK_F_FLUSH` を必須にし、ない装置は読み出し専用で使う。`flush()` は先に出した書き込みの完了を全部待ってから `FLUSH` を出す。**
2. **`FLUSH` がない装置では、書き込みの完了を安定とみなして読み書きで使う。**
3. **`CONFIG_WCE` を交渉し、書き戻しを 0（書き通し）にして、フラッシュを使わない。**

## Decision

1 を採用する。

- **機能**：`VIRTIO_BLK_F_FLUSH` がなければ、ブロックの装置を読み出し専用として上の層に見せ、記録する。`VIRTIO_BLK_F_RO` があれば読み出し専用。どちらの装置でも、確定のブロックが有効なまま残っていれば上げない（DT-FS-001 の 12 行目）。`CONFIG_WCE` は受けない。
- **要求**：見出し（16 バイト）・中身・状態（1 バイト）の 3 つの記述子。区画の番号 = 4 KiB のブロックの番号 × 8。区画 + 長さが容量を越える要求は出す前に `EINVAL`。
- **順序**：ドライバは要求の間の順序を約束しない。順序が要るところ（確定の印の前のジャーナル）は、上の層が完了を待ってから次を出す。
- **`flush()`**：呼ばれた時点で出している書き込みが全部完了するまで待ち、それから `FLUSH` を出して完了を待つ。待っている間に完了した書き込みに失敗があれば `EIO` を返す。
- **状態のバイト**：`OK` 0 は成功、`IOERR` 1 は `EIO`、`UNSUPP` 2 は `EOPNOTSUPP`、それ以外は装置の異常（`Broken`）。
- **時間の上限**：1 つの要求につき 30 秒。越えたら装置を `Broken` にし、待ち手全部に `EIO`。
- **場の設定**：起動器はディスクの同期の方式を `full` にする。QEMU は `cache=unsafe` を使わない。この 2 つを `targets/vz.toml`・`targets/qemu.toml` の検査として CI に入れる（[delivery.md](../architecture/delivery.md)）。

他の案を退けた理由：

- 2 は、どの装置でも書けるが、virtio の仕様は `FLUSH` のない装置の持続を約束しない。`fsync` の約束（ADR-0008）を、確かめられない前提に置くことになる。
- 3 は、フラッシュが要らないが、書き込みごとに持続を待つので遅く（NFR-007）、`CONFIG_WCE` を出さない装置では使えない。

## Consequences

- 良くなること：
  - `fsync` の約束が、仕様の文（完了の後のフラッシュの完了）にだけ頼る。
  - 真似の装置の「揮発と持続の 2 つの像」で、電源断の注入の試験がドライバまで含めて書ける。
- 引き受けるコスト：
  - Virtualization.framework の装置が `FLUSH` を出さなければ、S1 のファイルシステムが書けない。`vz-devicetree-poc` で最初に確かめる。
  - `flush()` が先の書き込みを全部待つので、並行の書き込みが多いと待ちが長い。NFR-007 の計測で確かめる。
  - 確定のブロックが有効なまま残ったディスクを、読み出し専用の装置で上げるときの扱いは、まだ決めていない（[filesystem.md](../architecture/filesystem.md) の 7.4 節）。

> 2026-12-23 の注記：[filesystem.md](../architecture/filesystem.md) の「書き込みの完了を安定とみなす」をやめ、この ADR に揃えた（DOC-038）。

## Confirmation

- PROP-DEV-003（`flush()` が `Ok` なら、先に `Ok` で完了した書き込みは持続の像に全部入っている）を、真似の装置で性質ベーステストにする。
- QEMU で `FLUSH` を出さない設定のディスクを付け、読み出し専用で上がることを VM の試験で確かめる。
- CI で `targets/*.toml` を読み、同期の方式とキャッシュの設定を検査する。
