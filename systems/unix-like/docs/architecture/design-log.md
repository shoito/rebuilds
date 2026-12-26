# Design log: UNIX 系 OS

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-19：既定案

PM の方針（推奨の既定案で進め、法務の判断が必要なところは決めない）により、最初の設計で次のとおり決めた。法務の判断が必要なものは [intent.md](../intent.md) の「法務の確認待ち」（L1〜L3）に残した。

- **題材の形**：本家は特定の製品ではなく、POSIX に沿う UNIX 系 OS 一般とする。規模は xv6 ほどから始める。
- **実行の場**：手元は MacBook Pro の Virtualization.framework、CI は QEMU の `virt`（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）。GitHub の Apple Silicon の macOS の実行環境では VM を起動できないため。
- **クラウドのコンテナは扱わない**：Cloud Run や ECS の ARM64 のコンテナで動かす案を検討した。コンテナはホストのカーネルを使うので、自前のカーネルを動かせず、OS の設計という題材の目的から外れる。Non-goals に入れた。
- **言語**：Rust（[ADR-0001](../decisions/0001-rust-aarch64-and-crate-boundaries.md)）。Go は GC とランタイムがカーネルに向かないので外した。
- **起動と装置**：Linux の arm64 のイメージのヘッダーで起動し、装置は PCI の上の virtio だけにする（[ADR-0002](../decisions/0002-boot-via-linux-arm64-image-protocol.md)、[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）。Virtualization.framework の装置の形は第三者の報告だけなので未検証とし、E1-S1 の `vz-devicetree-poc` で確認する。
- **ABI**：Linux の AArch64 のシステムコールの一部に合わせ、同じ試験の ELF を Linux と比べる（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)、[ADR-0010](../decisions/0010-verification-strategy.md)）。

## 2026-12-19：統合

16 の領域の文書を 4 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 試験の起動引数名が `test=`（boot-and-platform）と `<os>.run=`（terminals-and-shell の初稿）に分かれていた | `test=` に揃えた。ランチャーが作る値で、起動引数の表は boot-and-platform が持つため | [conformance-and-testing.md](conformance-and-testing.md)、[observability.md](observability.md)、[boot-and-platform.md](boot-and-platform.md) |
| `TrapFrame` に `orig_x0` がなかった（288 バイト） | 中断したシステムコールの再開に必要なので追加した（288 バイト。`TPIDR_EL0` と合わせて名前のある項目の和。初めに 296 バイトと書いたのは計算ミスで、データモデル工程で直した） | [processes-and-scheduling.md](processes-and-scheduling.md)、[ADR-0043](../decisions/0043-register-save-and-context-switch.md) |
| `AT_RANDOM` の出どころが virtio-rng と書かれていた | カーネルの乱数の生成器から出す（ADR-0123） | [processes-and-scheduling.md](processes-and-scheduling.md) |
| `lock_order` の表で、`proc_tree` と `signal` を割り込み処理で取らないとしていた | 端末の入力の割り込みが前面のグループにシグナルを送る（ADR-0091）ので、取ると改めた。順位は `tty`（210）より大きく、そのままでよい | [concurrency-and-smp.md](concurrency-and-smp.md) |
| `rename` の全体のロックが `lock_order` の表になかった | 順位 105 で足した（ADR-0074） | [concurrency-and-smp.md](concurrency-and-smp.md) |
| 起動時間予算の図で、セカンダリコアの起動がファイルシステムの前にあった | 起動の段の表（ファイルシステムが段 9、セカンダリコアがオーダー 10）に合わせた | [capacity.md](capacity.md) |
| `/proc/counters`（ADR-0142）が最小の `/proc` の表になかった | 追加した | [filesystem.md](filesystem.md) |
| ユーザー空間の先頭 64 KiB をマップしないこと（REQ-SEC-009）が、空間の配置の表になかった | 追加した | [memory.md](memory.md) |
| ファジングの判定（ADR-0164）が前提にする「返しうる `errno` の一覧」が、`syscall_table` の行になかった | 行の項目に追加した | [syscalls-and-abi.md](syscalls-and-abi.md)、[ADR-0050](../decisions/0050-syscall-table-row-shape.md) |
| パイプの持ち主が processes-and-scheduling と filesystem の 2 か所にあった | バッファとスリープ・起床は processes-and-scheduling、ファイルの記述子と VFS の物としては filesystem、と分けた | [README.md](README.md) の 7 節 |
| ランチャーの終了コードが 0・124・2 だけだった | ADR-0163 で 1（試験の失敗）・3・4（パニック）を追加した。矛盾ではなく追加 | [quality.md](../quality.md) |
| 起動時間の計測の終了マーカーが `<os>-ready`（capacity）とプロンプト `<os>$ `（terminals-and-shell）に分かれていた | プロンプトに揃えた（ADR-0012 の「プロンプトの時刻」と REQ-TTY-009） | [capacity.md](capacity.md)、[boot-and-platform.md](boot-and-platform.md) |
| PROP-FS-010 と PROP-PROC-006 が同じ性質だった | PROP-PROC-006 にまとめ、PROP-FS-010 は欠番にした | [filesystem.md](filesystem.md)、[quality.md](../quality.md) |
| Story の番号が 2 つの文書で重なっていた（E14-S3） | 計測ツールを E14-S3、最初のリリースを E14-S5 に。E7-S1b は E7-S7 に | [roadmap.md](../roadmap.md)、[delivery.md](delivery.md)、[terminals-and-shell.md](terminals-and-shell.md) |
| スピンロックの監視（1 秒）が上限の表になかった | 上限の表に追加し、runbooks からは表へのリンクだけにした | [capacity.md](capacity.md)、[runbooks/README.md](../runbooks/README.md) |
| 「版」と書いた箇所 | 「バージョン」に直した（ルートの AGENTS.md の言語の規則） | 題材全体 |

### 判断に回したもの

ADR と食い違うものは、ADR を書き換えずに [docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節（DOC-035〜038）に載せ、Dev に回した。

- ビルドの対象：ADR-0001 の `aarch64-unknown-none` と、ADR-0150 の `aarch64-unknown-none-softfloat`。
- ジャーナルのコミット順序：ADR-0008 の (5) と (6) の間のフラッシュ（ADR-0071 が足した）。
- コピー関数の中のメモリ不足：ADR-0011 の `EFAULT` と、DT-MEM-001 の `SIGKILL`。
- フラッシュを出さない装置：filesystem.md と ADR-0083。
- 結果（2026-12-23、推奨で決めた）：対象は `-softfloat`、フラッシュは ADR-0071 の順、コピーの中のメモリ不足は `SIGKILL`、フラッシュのない装置は読み出し専用。古い ADR には注記を追加した（DOC-035〜038）。

範囲の判断は [intent.md](../intent.md) の「PM の判断待ち」（P1〜P9。2026-12-23 にすべて決めた）に、法務の問いは L2・L3 に足した。

### 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L3） | [intent.md](../intent.md)。結論まで、そこに挙げた spec を承認しない |
| PM の決定（P1〜P9） | [intent.md](../intent.md) |
| Virtualization.framework の装置の形、メモリの下限、フラッシュの有無、署名の要件 | E1-S1 の `vz-devicetree-poc` |
| CI の KVM の可否と、2 つの場の差 | E1-S3 の `ci-qemu-parity-poc` |
| 適合性テストの集合 | E10-S1 の `conformance-suite-poc` |
| Arm Architecture Reference Manual で確認する値（break-before-make、ASID の幅、ESR の値、PAN と `ldtr`・`sttr`） | E1・E2 の実装の前に、Arm の手引きで確認する。各領域の文書に「未検証」と書いてある |

## 2026-12-19：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/on-disk-filesystem.md) の 11 ファイルを書いた（76 の表。ディスク 13、カーネル 52、ホスト 11）。ほかの題材の「データベースの表」は、この題材では、ディスク上の形式、カーネルの表、ホストのファイルの 3 つの置き場所に分けた。

- **規約**：ディスク上の整数はリトルエンディアン。チェックサムは CRC32C で、ブロックの末尾に置く。inode の番号 n は inode の表の n × 256 バイト目で、番号 0 は使わない（data-model.md の 7 節の D-1〜D-6）。
- **行の正本は元の場所に残す**：`lock_order`、`syscall_table`、ABI の正解の表、数の一覧、`limits` は、行を領域の文書に残し、data-model には形だけを書いた（D-13）。
- **案の値**：マジックナンバーやバイトの位置など、領域の文書と ADR に書いていない形は「案」と書いた。実装の前に Dev が確認する。
- **直したもの**：`TrapFrame` の大きさ（288 バイト。統合で書いた 296 バイトは計算ミス）、`TPIDR_EL0` の書き漏れ、ディレクトリの項目の長さ（4 の倍数）、ELF の上限（64 MiB）、ディスクの容量上限（16 TiB）。どれも ADR の値に合わせた。
- **Dev に回したもの**：ジャーナルの区画とトランザクションの上限、切り詰めの目標の大きさの項目、CPU の数の上限、`need_resched` の持ち主、128 MiB の VM のバッファキャッシュ（[docs/open-decisions.md](../../../../docs/open-decisions.md) の DOC-039〜043）。
- **結果**（2026-12-23、推奨で決めた）：トランザクションの上限は min(1016, 区画の長さ − 2)、切り詰めの目標は inode に 8 バイト、CPU の上限は 8、`need_resched` は `PerCpu`、128 MiB の VM のバッファキャッシュは 512 個（2 MiB）で `begin_op` がバッファも予約する（DOC-039〜043）。

## 2026-12-23：壊れる順番を探す見直し

中心となる約束は「`fsync` が 0 を返した変更は、いつ電源が切れても残り、ファイルシステムは整合したまま起動する」である。この約束がどの順番で壊れるかだけを探して、[filesystem.md](filesystem.md)、データモデルの 2 つ（[ディスク上の形式](data-model/on-disk-filesystem.md)と[ジャーナル](data-model/journal.md)）、ADR-0008・0070〜0073・0083・0162、[手順書](../runbooks/disaster-recovery.md)を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。コミットの手順とディスク上の形式に規則を追加したので、実装の前に人がレビューする（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。

確定の 6 段の順（記録を書く、フラッシュ、コミットブロック、フラッシュ、本来の場所、空にする）は、そのままで正しかった。穴はその前後にあった。起動のときに何から調べるか、コミットの途中に来た呼び出しをどう扱うか、1 つの操作が途中で失敗したらどうするかである。文書のままだと、壊れる順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| `fsync` が返ったのに、二度と起動しない（DOC-215） | `fsync` が 0 を返す → 手順 5 で、スーパーブロックの前半だけがディスクに届く → 電源が切れる → 起動のとき、先にスーパーブロックを調べて「壊れている」と断る。直すためのコピーはジャーナルにあるのに、見ない | 先にジャーナルを調べ、有効なら、記録の中のコピーで判定する。どのトランザクションにもスーパーブロックを入れる（[filesystem.md](filesystem.md) の 7.2・7.4 節、[ADR-0073](../decisions/0073-mount-time-replay-and-read-only-fallback.md)） |
| コミットしたトランザクションが、再生されない（DOC-216） | 壊れたメタデータを見つけ、`error` フラグをトランザクションで書く（ほかの変更も一緒に確定する）→ スーパーブロックだけが本来の場所に届く → 電源が切れる → 起動のとき、印を見て、再生せずに読み出し専用でマウントする。また、DT-FS-001 の 10 行目を文字どおりに作ると、ディレクトリのブロックを含むトランザクションを再生しない | 印は再生後に見る。10 行目の条件を書き直す（同 7.4 節、[journal.md](data-model/journal.md) の 3.1・3.2 節） |
| 書けていないのに、`fsync` が 0 を返す（DOC-217） | A のための確定が始まる → B が `fsync` を呼ぶ。B の変更はコミットの途中のトランザクションにあり、現在のトランザクションは空なので、すぐに 0 を返す → 電源が切れる。または、5 秒ごとの確定が失敗する → `fsync` を呼ぶ。もう確定するものがないので、0 を返す | 変更の入った一番新しいトランザクションの、手順 4 が終わるまで待つ。確定に失敗したら、次に上げるまで `EIO` を返し続ける（同 7.2・9 節、[ADR-0071](../decisions/0071-journal-format-and-commit-protocol.md)） |
| 確定していない変更が、半分だけディスクに残る（DOC-218） | 手順 4 が終わり、新しい操作を許す → 本来の場所へ書く途中のブロックを次の操作が変える → 変わったブロックだけが届く → 電源が切れる | 手順 5 の間の書き換えも、シャドーコピーに回す（同 6.1 節、DT-FS-002 の 6・8 行目） |
| 消したファイルの領域が、二度と空かない（DOC-219） | 開いていない大きなファイル名を消す → そのトランザクションがコミットする → 領域を返すトランザクションの前に、電源が切れる。一覧に追加するのは「まだ開かれているとき」だけだった | リンクの数が 0 になったら、いつも同じトランザクションで一覧に追加する（同 7.3 節、[ADR-0072](../decisions/0072-orphan-list-and-chunked-truncation.md)） |
| 縮めて伸ばしたファイルに、消した中身がまた見える（DOC-220） | ファイルを縮める → 伸ばす → 伸ばした所に、縮める前の中身が見える。縮めるときに 0 で埋めると、確定前の電源断で、縮んでいないファイルの終わりが 0 になる | 0 で埋めるのは、伸ばすときにする（同 7.3 節、PROP-FS-012） |
| 名前のない inode が残る（DOC-221） | 空きのブロックがない → ファイルを作る。inode を取る → ディレクトリに追加するブロックがないので `ENOSPC` を返す → トランザクションは確定し、inode だけが残る | 失敗しうることを、最初の変更前に済ませる（同 7.2 節、PROP-FS-006） |
| 書き込みが、すべて止まったままになる（DOC-222） | P1 がディレクトリのロックを取る → P2 が操作を始める → 確定が始まり、P2 の終わりを待つ → P1 は確定の終わりを、P2 は P1 のロックを待つ | `begin_op` を、`rename`・inode・バッファのロックより先に呼ぶ（同 7.2 節、PROP-FS-011） |

- **待つ所は、どれも外すと壊れた。** 手順 2・4 と、手順 5 の後のフラッシュを 1 つ外すたびに、別の順番で壊れる。再生の最後のフラッシュも、外すと、ただの電源断が「ジャーナルの壊れ」に見える。以前の図には、このフラッシュが書かれていなかった。
- **採らなかった案**：
  - スーパーブロックのチェックサムを、先頭の 512 バイトの中に置く。装置が 512 バイトは必ず書き切るという、確認していない約束に頼る。
  - スーパーブロックを 2 か所に置く。どちらが新しいかを決める規則と、書く順の規則が増える。ジャーナルには、もうコピーがある。
  - 失敗した操作だけをトランザクションから取り消す。操作ごとに元のコピーを持つことになり、同じブロックを変えた別の操作と絡む。
- あわせて、文書の中の食い違いを直した。バッファの型 `DataBuf` は、ブロックの番号の区画で決めるとしていて、データの区画にあるディレクトリをトランザクションの外で書けた。`fsync` の例（[filesystem.md](filesystem.md) の 8 節）は、空きの数が変わるのに、スーパーブロックを記録に入れていなかった。空きのブロックを取り置いている間の `ENOSPC`、`error` フラグを消す操作、シンボリックリンクの行き先の置き場所（DOC-224）は、決まっていなかった。
- **人の判断を待つもの**：`lock_order` の表に、開いたファイルのロックと `begin_op` の待ちの行がない。この表の変更は人がレビューすると決めてあるので、案だけを書いた（DOC-223）。→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」）。

保存から起動までのモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、フラッシュの約束を守らない装置、書いた後に化けたビット、チェックサムが偶然に合う場合、3 つ以上のプロセスの重なり、再生にかかる時間である。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 1 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-223）。

| 問い | 決めたこと |
| --- | --- |
| `lock_order` の表に、開いたファイルのロックと `begin_op` の待ちの行がない | 90 `open_file` と 95 `begin_op` を追加する。どちらも `mount`（100）より先に取る（[concurrency-and-smp.md](concurrency-and-smp.md) の 4.4 節） |

- **案に追加したこと**：`open_file` は、オフセットのあるファイルだけで取る。パイプや端末で取ると、眠っている読み手が、ほかの読み手まで待たせる。
- **確認が残っているもの**：この表の変更は、人がレビューすると決めてある。レビューは、開発リポジトリで表を作る時（E9-S2）に行う。まだ行っていない。

文書を読んで決めた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。
