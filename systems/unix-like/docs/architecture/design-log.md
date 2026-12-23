# Design log: UNIX 系 OS

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

## 2026-12-19：既定案

PM の方針（推奨の既定案で進め、法務の判断が要るところは決めない）により、最初の設計で次のとおり決めた。法務の判断が要るものは [intent.md](../intent.md) の「法務の確認待ち」（L1〜L3）に残した。

- **題材の形**：本家は特定の製品ではなく、POSIX に沿う UNIX 系 OS 一般とする。規模は xv6 ほどから始める。
- **実行の場**：手元は MacBook Pro の Virtualization.framework、CI は QEMU の `virt`（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）。GitHub の Apple Silicon の macOS の実行環境では VM を起動できないため。
- **クラウドのコンテナは扱わない**：Cloud Run や ECS の ARM64 のコンテナで動かす案を検討した。コンテナはホストのカーネルを使うので、自前のカーネルを動かせず、OS の設計という題材の目的から外れる。Non-goals に入れた。
- **言語**：Rust（[ADR-0001](../decisions/0001-rust-aarch64-and-crate-boundaries.md)）。Go は GC と実行時の仕組みがカーネルに向かないので外した。
- **起動と装置**：Linux の arm64 のイメージの見出しで起動し、装置は PCI の上の virtio だけにする（[ADR-0002](../decisions/0002-boot-via-linux-arm64-image-protocol.md)、[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）。Virtualization.framework の装置の形は第三者の報告だけなので未検証とし、E1-S1 の `vz-devicetree-poc` で確かめる。
- **ABI**：Linux の AArch64 のシステムコールの一部に合わせ、同じ試験の ELF を Linux と比べる（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)、[ADR-0010](../decisions/0010-verification-strategy.md)）。

## 2026-12-19：統合

16 の領域の文書を 4 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 試験の起動の引数の名前が `test=`（boot-and-platform）と `<os>.run=`（terminals-and-shell の初稿）に分かれていた | `test=` に揃えた。起動器が作る値で、起動の引数の表は boot-and-platform が持つため | [conformance-and-testing.md](conformance-and-testing.md)、[observability.md](observability.md)、[boot-and-platform.md](boot-and-platform.md) |
| `TrapFrame` に `orig_x0` がなかった（288 バイト） | 中断したシステムコールの再開に要るので足した（288 バイト。`TPIDR_EL0` と合わせて名前のある項目の和。初めに 296 バイトと書いたのは計算の誤りで、データモデルの工程で直した） | [processes-and-scheduling.md](processes-and-scheduling.md)、[ADR-0043](../decisions/0043-register-save-and-context-switch.md) |
| `AT_RANDOM` の出どころが virtio-rng と書かれていた | カーネルの乱数の生成器から出す（ADR-0123） | [processes-and-scheduling.md](processes-and-scheduling.md) |
| `lock_order` の表で、`proc_tree` と `signal` を割り込みの処理で取らないとしていた | 端末の入力の割り込みが前面のグループにシグナルを送る（ADR-0091）ので、取ると改めた。順位は `tty`（210）より大きく、そのままでよい | [concurrency-and-smp.md](concurrency-and-smp.md) |
| `rename` の全体のロックが `lock_order` の表になかった | 順位 105 で足した（ADR-0074） | [concurrency-and-smp.md](concurrency-and-smp.md) |
| 起動の時間の予算の図で、副のコアの起動がファイルシステムの前にあった | 起動の段の表（ファイルシステムが段 9、副のコアが段 10）に合わせた | [capacity.md](capacity.md) |
| `/proc/counters`（ADR-0142）が最小の `/proc` の表になかった | 足した | [filesystem.md](filesystem.md) |
| ユーザーの空間の先頭 64 KiB を写さないこと（REQ-SEC-009）が、空間の形の表になかった | 足した | [memory.md](memory.md) |
| ファジングの判定（ADR-0164）が前提にする「返しうる `errno` の一覧」が、`syscall_table` の行になかった | 行の項目に足した | [syscalls-and-abi.md](syscalls-and-abi.md)、[ADR-0050](../decisions/0050-syscall-table-row-shape.md) |
| パイプの持ち主が processes-and-scheduling と filesystem の 2 か所にあった | 溜めと眠り・起こしは processes-and-scheduling、ファイルの記述子と VFS の物としては filesystem、と分けた | [README.md](README.md) の 7 節 |
| 起動器の終了の符号が 0・124・2 だけだった | ADR-0163 で 1（試験の失敗）・3・4（パニック）を足した。矛盾ではなく追加 | [quality.md](../quality.md) |
| 起動の時間の計測の終わりの印が `<os>-ready`（capacity）とプロンプト `<os>$ `（terminals-and-shell）に分かれていた | プロンプトに揃えた（ADR-0012 の「プロンプトの時刻」と REQ-TTY-009） | [capacity.md](capacity.md)、[boot-and-platform.md](boot-and-platform.md) |
| PROP-FS-010 と PROP-PROC-006 が同じ性質だった | PROP-PROC-006 にまとめ、PROP-FS-010 は欠番にした | [filesystem.md](filesystem.md)、[quality.md](../quality.md) |
| Story の番号が 2 つの文書で重なっていた（E14-S3） | 計測の道具を E14-S3、最初のリリースを E14-S5 に。E7-S1b は E7-S7 に | [roadmap.md](../roadmap.md)、[delivery.md](delivery.md)、[terminals-and-shell.md](terminals-and-shell.md) |
| スピンロックの見張り（1 秒）が上限の表になかった | 上限の表に足し、runbooks からは表へのリンクだけにした | [capacity.md](capacity.md)、[runbooks/README.md](../runbooks/README.md) |
| 「版」と書いた箇所 | 「バージョン」に直した（ルートの AGENTS.md の言語の規則） | 題材の全体 |

### 判断に回したもの

ADR と食い違うものは、ADR を書き換えずに [docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節（DOC-035〜038）に載せ、Dev に回した。

- ビルドの対象：ADR-0001 の `aarch64-unknown-none` と、ADR-0150 の `aarch64-unknown-none-softfloat`。
- ジャーナルの確定の順序：ADR-0008 の (5) と (6) の間のフラッシュ（ADR-0071 が足した）。
- 写しの関数の中のメモリ不足：ADR-0011 の `EFAULT` と、DT-MEM-001 の `SIGKILL`。
- フラッシュを出さない装置：filesystem.md と ADR-0083。
- 結果（2026-12-23、推奨で決めた）：対象は `-softfloat`、フラッシュは ADR-0071 の順、写しの中のメモリ不足は `SIGKILL`、フラッシュのない装置は読み出し専用。古い ADR には注記を足した（DOC-035〜038）。

範囲の判断は [intent.md](../intent.md) の「PM の判断待ち」（P1〜P9。2026-12-23 に全部決めた）に、法務の問いは L2・L3 に足した。

### 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L3） | [intent.md](../intent.md)。結論まで、そこに挙げた spec を承認しない |
| PM の決定（P1〜P9） | [intent.md](../intent.md) |
| Virtualization.framework の装置の形、メモリの下限、フラッシュの有無、署名の要件 | E1-S1 の `vz-devicetree-poc` |
| CI の KVM の可否と、2 つの場の差 | E1-S3 の `ci-qemu-parity-poc` |
| 適合の試験の集まり | E10-S1 の `conformance-suite-poc` |
| Arm Architecture Reference Manual で確かめる値（break-before-make、ASID の幅、ESR の値、PAN と `ldtr`・`sttr`） | E1・E2 の実装の前に、Arm の手引きで確かめる。各領域の文書に「未検証」と書いてある |

## 2026-12-19：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/on-disk-filesystem.md) の 11 ファイルを書いた（76 の表。ディスク 13、カーネル 52、ホスト 11）。ほかの題材の「データベースの表」は、この題材では、ディスクの上の形、カーネルの表、ホストのファイルの 3 つの置き場所に分けた。

- **規約**：ディスクの上の整数はリトルエンディアン。検査の値は CRC32C で、ブロックの末尾に置く。inode の番号 n は inode の表の n × 256 バイト目で、番号 0 は使わない（data-model.md の 7 節の D-1〜D-6）。
- **行の正本は元の場所に残す**：`lock_order`、`syscall_table`、ABI の正解の表、数の一覧、`limits` は、行を領域の文書に残し、data-model には形だけを書いた（D-13）。
- **案の値**：魔法の数やバイトの位置など、領域の文書と ADR に書いていない形は「案」と書いた。実装の前に Dev が確かめる。
- **直したもの**：`TrapFrame` の大きさ（288 バイト。統合で書いた 296 バイトは計算の誤り）、`TPIDR_EL0` の書き漏れ、ディレクトリの項目の長さ（4 の倍数）、ELF の上限（64 MiB）、ディスクの容量の上限（16 TiB）。どれも ADR の値に合わせた。
- **Dev に回したもの**：ジャーナルの区画と取引の上限、切り詰めの目標の大きさの項目、CPU の数の上限、`need_resched` の持ち主、128 MiB の VM のバッファキャッシュ（[docs/open-decisions.md](../../../../docs/open-decisions.md) の DOC-039〜043）。
- **結果**（2026-12-23、推奨で決めた）：取引の上限は min(1016, 区画の長さ − 2)、切り詰めの目標は inode に 8 バイト、CPU の上限は 8、`need_resched` は `PerCpu`、128 MiB の VM のバッファキャッシュは 512 個（2 MiB）で `begin_op` がバッファも予約する（DOC-039〜043）。
