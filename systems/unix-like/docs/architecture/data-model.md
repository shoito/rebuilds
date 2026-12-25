# Data model: UNIX 系 OS

データモデルの正本。この題材の「表」は、データベースの表ではなく、次の 3 種類である。規約、置き場所、全体の ER 図、主な流れ、横断的な不変条件、この工程で決めたことをここに置く。領域ごとの表（項目・型・大きさ・制約・数）と ER 図は [data-model/](data-model/) に置く。

- **ディスク上の形**：自前のファイルシステムのスーパーブロック、ジャーナルの記述とコミットブロック、空きビットマップ、inode、ディレクトリの項目、間接ブロック、孤児リスト。電源断と、バージョンの違うカーネルをまたいで残るので、バイトの位置まで決める。
- **カーネルのメモリ内の表**：ページごとの情報、領域の表、ページテーブルの項目、プロセスと実行の流れ、`TrapFrame`、待機チャネルのバケット、パイプ、ファイルの表、シグナルの状態、端末、`PerCpu`、`lock_order`、`syscall_table`、装置と仮想キュー、ログのリングバッファ、数。起動のたびに作り直し、永続しない。
- **ホスト側のファイルと記録**：`manifest.json`、`targets/*.toml`、`image/*.toml`、`metrics.jsonl`、`@@test` の行、クラッシュの記録、対象の表、説明のある差の表。開発リポジトリかリリースか 1 回の実行のディレクトリに置く。

方針：

- **定義の正本は、このファイルと `data-model/` の各ファイル**である。領域の文書は振る舞いの正本で、各文書の「data-model への項目」の節は提案の記録として残す。両者が食い違ったら、ADR の値を優先し、食い違いを 8 節に書いて持ち主の領域で直す。
- 例外として、行数が多く、コードと一緒に変わる表は、**行の正本を元の場所に残し、ここには行の形式だけを書く**（`lock_order` は [concurrency-and-smp.md](concurrency-and-smp.md) の 4.4 節、`syscall_table` と `abi` の構造体の正解の表は開発リポジトリ、数の一覧は [observability.md](observability.md) の 6 節、上限の既定値は [capacity.md](capacity.md) の 6 節）。同じ行を 2 か所に書かない（D-13）。
- ディスク上の形式のバイトの位置とマジックナンバーは、[ADR-0070](../decisions/0070-on-disk-layout-and-format-version.md) が工程 4 に預けたものを、この工程で**案**として決めた。`fs-journal-poc`（E5）で形の crate を作るときに確認する。
- 「S1 の数」は、128 MiB〜2 GiB・1〜4 コアの VM（[README.md](README.md) の 2 節）と、256 MiB の試験のディスクイメージ（65536 ブロック、inode 16384）での値である。
- 本家（POSIX・Linux・Arm・virtio の仕様）の値で、仕様を開いて確認していないものは「未検証」と書く。

2026-12-19 のデータモデル工程で作った。

## 1. ファイルの構成

| ファイル | 領域 | 表の数 |
| --- | --- | --- |
| [data-model/on-disk-filesystem.md](data-model/on-disk-filesystem.md) | 区画の並び、スーパーブロック、inode の空きビットマップ、データの空きビットマップ、inode、ディレクトリの項目、間接ブロック、孤児リスト、読み込みのときの検査 | 7 |
| [data-model/journal.md](data-model/journal.md) | ジャーナルの記述・確定・記録のブロック、ジャーナルの状態、解放の保留、バッファ | 6 |
| [data-model/memory.md](data-model/memory.md) | ページごとの情報、ヒープの大きさの組、アドレス空間、領域、ページテーブルの項目のビット、ASID のビットマップ、空間の配置 | 7 |
| [data-model/processes-and-signals.md](data-model/processes-and-signals.md) | `Process`、`Task`、`TrapFrame`、`Context`、`FpState`、`SigAction`、ハンドラのフレーム、待機チャネルのバケット、パイプ、プロセスグループ、セッション | 11 |
| [data-model/files-and-vfs.md](data-model/files-and-vfs.md) | ディスクリプタテーブル、開いたファイル、inode のキャッシュ、マウント、`devfs` の装置、最小の `/proc` | 6 |
| [data-model/terminals-and-credentials.md](data-model/terminals-and-credentials.md) | 端末の物、カーネルの構成の `termios`、`winsize`、資格情報 | 4 |
| [data-model/boot-cpus-and-locks.md](data-model/boot-cpus-and-locks.md) | 物理メモリの地図、起動引数、デバイスツリーの上限、`boot_stage`、`PerCpu`、コアの状態、IPI、ロックの形と `lock_order` の行の形式 | 8 |
| [data-model/syscalls-and-abi.md](data-model/syscalls-and-abi.md) | `syscall_table` の行、引数の種類、`KError`、`abi` の構造体、回復の表、`limits` | 6 |
| [data-model/devices.md](data-model/devices.md) | 装置の表、virtio のケイパビリティ、仮想キュー、出したリクエストの表、ブロックのリクエスト、コンソールと乱数の受信バッファ | 6 |
| [data-model/observability-and-delivery.md](data-model/observability-and-delivery.md) | ログのリングバッファと 1 件、発生元の番号、数の一覧、クラッシュの記録、1 回の実行のディレクトリ、`metrics.jsonl`、`manifest.json`、`targets/*.toml`、`image/*.toml`、リリースの状態 | 10 |
| [data-model/testing-records.md](data-model/testing-records.md) | `@@test` の行、終了コード、関数ごとの対象の表、説明のある差の表、失敗の記録 | 5 |

合計：76 の表（ディスク 13、カーネル 52、ホスト 11）。ER 図は 15 個（領域ごとに 11 個、4 節の全体図 4 個）。S2 のネットワーク（ソケットの表、TCP の接続）は [networking.md](networking.md) の 12 節のとおり S2 で足す。

## 2. 置き場所

| 置き場所 | 中身 | 永続 | 大きさ・数（S1） | 詳細 |
| --- | --- | --- | --- | --- |
| ディスクイメージ（virtio-blk の最初のディスク、自前の形式） | スーパーブロック、ジャーナル、空きビットマップ 2 つ、inode の表、データの区画（ファイル、ディレクトリ、間接ブロック） | はい | 4 KiB のブロック。256 MiB で 65536 ブロック、inode 16384、ジャーナル 1024 | [on-disk-filesystem.md](data-model/on-disk-filesystem.md)、[journal.md](data-model/journal.md) |
| カーネルの静的な領域（`.bss`） | ログのリングバッファ、`boot_stage`、起動用ページテーブル | いいえ | リング 256 KiB | [observability-and-delivery.md](data-model/observability-and-delivery.md)、[boot-cpus-and-locks.md](data-model/boot-cpus-and-locks.md) |
| 使えるメモリの先頭の配列 | ページごとの情報 | いいえ | 16 バイト × ページ数（128 MiB で 512 KiB） | [memory.md](data-model/memory.md) |
| カーネルのヒープ（大きさの組） | `Process`・`Task`・`AddressSpace`・領域の表・ファイルの表・開いたファイル・inode のキャッシュ・バッファのヘッダー・パイプのヘッダー・端末・装置の表・`PerCpu` | いいえ | 起動の直後 2 MiB（見積もり） | 各ファイル |
| バディから直接（ページ単位） | カーネルのスタック（16 KiB、上端に `TrapFrame`）、ページテーブル、ユーザーのページ、バッファの中身、パイプのバッファのページ、仮想キューのリング、装置の受信バッファ | いいえ | 1 プロセスの固定の分 約 36 KiB | [memory.md](data-model/memory.md) |
| ユーザーのスタック | シグナルのハンドラのフレーム、最初のスタック（`argv`・`envp`・補助の情報） | いいえ | フレームは約 4 KiB + 正解の表の大きさ | [processes-and-signals.md](data-model/processes-and-signals.md) |
| コンソールの出力（流れ） | 記録の行、`@@test` の行、クラッシュの記録 | ランチャーがファイルにする | 結果の 1 行 4096 バイトまで | [testing-records.md](data-model/testing-records.md) |
| 1 回の実行のディレクトリ（ホスト） | `console.log`、`results.jsonl`、`metrics.jsonl`、`crash.txt`、`crash.symbolized.txt`、終了コード | CI は 30 日 | — | [observability-and-delivery.md](data-model/observability-and-delivery.md) |
| 開発リポジトリ（ホスト） | `targets/*.toml`、`image/*.toml`、`toolchain/*.toml`、`rust-toolchain.toml`、`conformance/targets.toml`、説明のある差の表、`abi` の正解の表、`syscall_table`・`lock_order` の `rank`・`limits` の Rust のソース | はい（Git） | — | 各ファイル |
| リリースの成果物 | `kernel.img`、`kernel.elf`、`rootfs.img`、`manifest.json`、`NOTICE`、`targets/*.toml` | 無期限 | `kernel.img` 4 MiB 以下、`rootfs.img` 64 MiB | [observability-and-delivery.md](data-model/observability-and-delivery.md) |

## 3. 規約

### 3.1 エンディアン、整列、チェックサム

- **ディスク上の整数はすべてリトルエンディアン**（AArch64 の既定と同じ。D-1）。ホストのツール（x64 の CI を含む）も `from_le_bytes`・`to_le_bytes` で読み書きする。
- ディスク上の形式は、形の crate が項目ごとにバイト列から取り出す。構造体をバイト列に重ねない（`unsafe` を使わない。[ADR-0121](../decisions/0121-untrusted-input-parser-contract.md)）。そのため項目は 8 バイトの境界に揃っていなくてよい（inode の時刻の 12 バイト）。
- **チェックサムは CRC32C**（Castagnoli の多項式、初期値 `0xFFFF_FFFF`、最後に反転。**案**。D-3）。持つのはスーパーブロック、inode、ジャーナルのコミットブロック（記述と記録のブロックを含めた値と、自分の値）。データとディレクトリと間接ブロックには持たない（ADR-0070）。
- 自分のチェックサムはブロック・枠の**末尾の 4 バイト**に置き、その前のすべてを対象にする。512 バイトの単位で途中まで書かれたブロックを必ず弾くため（PROP-FS-004）。
- カーネル内の構造体の位置は、受け渡しの構造体（`abi` の crate）と、アセンブリが触るもの（`TrapFrame`・`Context`・`FpState`・`PerCpu` の先頭）だけを決める。ほかは Rust の配置に任せる。`PerCpu` は 128 バイトの境界に揃える。

### 3.2 単位と型の書き方

| 量 | 単位 | 書き方 |
| --- | --- | --- |
| ディスクのブロック | 4096 バイト | 番号は `u32`。0 は「ない・割り当てていない」（ブロック 0 は予約の区画で、データを置かない） |
| virtio-blk の区画 | 512 バイト | `u64`。区画の番号 = ブロックの番号 × 8 |
| ページ | 4096 バイト | ページの番号は `u32`（32 GiB まで） |
| 大きさ | バイト | 表では KiB・MiB（2 の累乗）で書く |
| ディスクの時刻 | 1970-01-01 UTC からの秒（`i64`）とナノ秒（`u32`） | 2038 年の問題を持たない（ADR-0070） |
| カーネルの時刻 | `CNTVCT_EL0` のティック（`u64`） | 秒への換算は `CNTFRQ_EL0` を読む |
| ホストの時刻 | `SOURCE_DATE_EPOCH`（秒） | 再現できるビルドとイメージ |
| 型名 | Rust の型（`u8`〜`u64`、`i32`、`i64`、`[u8; N]`、`Option<T>`） | 列挙は値の名前を並べる |

### 3.3 番号

| 番号 | 型 | 範囲 | 0 の意味 |
| --- | --- | --- | --- |
| inode の番号 | `u32` | 1〜`inode_count` − 1（ルートは 1） | ない（枠 0 は使わない。D-4） |
| ブロックの番号 | `u32` | 0〜`block_count` − 1 | ない |
| トランザクションの番号 | `u64` | スーパーブロックの `last_txn` + 1 から | — |
| PID・`tid`・`pgid`・`sid` | `i32` | 1〜32767 | `wait4`・`kill` の特別な値 |
| 記述子 | `i32` | 0〜1023 | 標準の入力 |
| uid・gid | `u32` | — | root |
| ASID | `u16` | 1〜65535（8 ビットなら 255） | カーネルだけの空間 |
| システムコールの番号 | `u16` | 0〜511 | — |
| 装置の番号 | `major:minor` | Linux の割り当て（[files-and-vfs.md](data-model/files-and-vfs.md)） | — |
| 記録の通し番号 | `u64` | 単調に増える | — |

### 3.4 ディスク上の形式のバージョン

- スーパーブロックに `format_version` と 3 種類の機能フラグ（`feature_incompat`・`feature_ro_compat`・`feature_compat`）を持つ（ADR-0070）。S1 は `format_version` = 1、フラグはすべて 0（**案**）。
- 互換でない変更（ブロックの意味が変わる、項目の位置が動く）は `format_version` を上げる。知らないバージョンのディスクはマウントしない（DT-FS-001 の 2 行目）。
- 追加する機能はフラグのビットで表す。古いカーネルが読むと壊すもの（S3 のエクステント）は `feature_incompat`、読むだけなら壊さないもの（索引付きのディレクトリなど）は `feature_ro_compat`、無視してよいものは `feature_compat`。
- 予約の領域（0 で埋めた場所）に項目を追加するときは、必ず機能フラグと組にする。0 が「機能なし」の意味になるようにする。
- `format_version` が変わったら、リリースの MINOR を上げ、`manifest.json` の `fs_format_version` に書く（[ADR-0151](../decisions/0151-release-artifacts-and-versioning.md)）。
- カーネル、ホストの `mkfs`・`fsck`、電源断の注入の試験は同じ形の crate を使うので、バージョンの読み分けは 1 か所にだけ書く（ADR-0008）。

### 3.5 カーネルの表の規則

- **上限を持つ。** どの表も数の上限を持ち、上限は `limits`（[ADR-0171](../decisions/0171-s1-resource-limits-defaults.md)）か、固定の大きさの配列で決める。ユーザーの入力で大きさの決まる割り当ては失敗を返す関数で行い、`ENOMEM` にする（ADR-0031）。
- **守るロックを書く。** 表ごとに、守るロックの名前と順位（[concurrency-and-smp.md](concurrency-and-smp.md) の 4.4 節）を書く。スピンロックの中ではユーザーのメモリに触れない。
- **状態は決定表の関数だけが変える。** 状態の項目（`Task.state`、`PageInfo.state`、`Buffer.state`、`Device.state`、コアの状態）は非公開にし、決定表を引く 1 つの関数だけが書く。表にない遷移はカーネルの誤りとして止める。
- **参照数はアトミックな型**（増加 `Relaxed`、減少 `Release` と 0 を見たら `Acquire`）。
- **ユーザーにコピーする構造体は 0 で埋めてから項目を置く**（REQ-SEC-004）。

### 3.6 ホストのファイルの規則

- 機械が読む記録は 1 件 1 行の JSON（`results.jsonl`、`metrics.jsonl`）。設定は TOML（`targets/`、`image/`、`toolchain/`、`conformance/`）。
- 互換でない変更のある記録は形式のバージョンを持つ（`@@test` の `"v"`、クラッシュの記録の `v1`）。上げたらリリースの MINOR を上げる（`@@test` は ADR-0151 の対象）。
- JSON と TOML のキーは `snake_case` の英語。領域の文書に例があるものはその名前（`ev`、`st`、`free_pages`）を使う。

### 3.7 命名

- 識別子（マジックナンバー、ファイル名、型名、記録の発生元、JSON のキー）に、本家の OS の名前を使わない（[ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md) のリポジトリ共通の規則）。マジックナンバーは一般の語の ASCII（`OSFS`、`JDSC`、`JCMT`）にした（D-2）。
- Rust の型は `UpperCamelCase`（`PageInfo`、`DiskInode`、`JournalCommit`）、項目は `snake_case`。ER 図の箱の名前は `snake_case` の英語。
- 状態と種類の値は `UpperCamelCase` の列挙（`Runnable`、`Logged`、`Live`）。ディスク上では整数の値で持つ。

### 3.8 バージョンと番号

| 値 | 置き場所 | 進め方 | 使い方 |
| --- | --- | --- | --- |
| `format_version` | スーパーブロック、`manifest.json` の `fs_format_version` | 互換でない形の変更 | 上げるかの判定（DT-FS-001） |
| 機能フラグ 3 種類 | スーパーブロック | 機能を追加するとき | 上げる・読み出し専用・無視 |
| `last_txn`・`txn` | スーパーブロック、記述とコミットブロック | トランザクションごとに +1 | コミットブロックの照合、再生の番号 |
| `generation` | inode | 枠を使い回すたびに +1 | 古い参照の見分け |
| リリースのバージョン | `manifest.json`、タグ、`uname` の `release` | `0.MINOR.PATCH` | MINOR は形・ABI・起動引数・`@@test` の形の変化 |
| `build_id` | ELF の `.note`、`manifest.json`、クラッシュの記録 | ビルドごと | `kernel.elf` を引く（PROP-DEL-003） |
| `"v"` | `@@test` の行 | 結果の形式の変化 | ランチャーの読み分け |
| `v1` | クラッシュの記録の開始マーカー | 書式の変化 | 解析のツールの読み分け |
| `seq` | ログのリングバッファの 1 件 | 1 件ごと | 飛びの数 = `log.dropped`（PROP-OBS-001） |

## 4. 全体の ER 図

領域をまたぐ主な関係だけを描く。項目は各領域の図にある。関係の記法は `||--||`・`||--o{`・`||--|{`・`}o--||`・`||--o|`・`}o--o|` を使い、NULL を許す参照は名前に `(nullable)` と書く。

### 4.1 ディスク上

スーパーブロックが区画の位置を持ち、inode とディレクトリの項目が番号で互いを指す。ジャーナルの記録は、本来の場所のメタデータのブロックのコピーである。

```mermaid
erDiagram
    superblock ||--|| journal_descriptor : "journal block 0"
    superblock ||--|| journal_commit : "journal block 1"
    journal_descriptor ||--|{ journal_record : "n copies"
    journal_record }o--|| metadata_block : "targets"
    superblock ||--|| inode_bitmap : "region"
    superblock ||--|| data_bitmap : "region"
    superblock ||--|{ inode : "inode table"
    superblock ||--o| inode : "orphan_head (nullable)"
    inode ||--o| inode : "orphan_next (nullable)"
    inode ||--o{ data_block : "direct"
    inode ||--o| indirect_block : "indirect"
    indirect_block ||--o{ data_block : "entries"
    data_block ||--o{ dir_entry : "directory data"
    dir_entry }o--|| inode : "ino"
```

### 4.2 カーネルのプロセスとメモリ

```mermaid
erDiagram
    per_cpu ||--o| task : "current"
    process ||--|| task : "S1 one"
    task ||--|| trap_frame : "kernel stack top"
    task ||--|| context : "switch"
    task }o--o| wait_bucket : "wait_chan (nullable)"
    process ||--|| address_space : "mm"
    address_space ||--|{ region : "regions"
    address_space ||--|| page_table : "root"
    page_table ||--o{ pte : "entries"
    pte }o--|| page_info : "physical page"
    process }o--|| process_group : "pgid"
    process_group }o--|| session : "sid"
    process ||--|{ sig_action : "64"
    process ||--|| credentials : "cred"
```

### 4.3 カーネルのファイル・端末・装置

```mermaid
erDiagram
    process ||--|| fd_table : "files"
    fd_table ||--o{ open_file : "entries, shared"
    open_file }o--o| inode_cache_entry : "inode (nullable)"
    open_file }o--o| devfs_node : "device (nullable)"
    inode_cache_entry ||--o| pipe : "pipe (nullable)"
    inode_cache_entry }o--|| mount : "dev"
    inode_cache_entry ||--o{ buffer : "inode table and data blocks"
    buffer }o--o| journal_state : "logged or data list (nullable)"
    buffer ||--o{ inflight : "block requests"
    inflight }o--|| virtqueue : "head descriptor"
    virtqueue }o--|| device : "queues"
    devfs_node ||--o| tty : "console (nullable)"
    tty }o--o| session : "controlling (nullable)"
```

### 4.4 ホスト側

```mermaid
erDiagram
    release ||--|| release_manifest : "manifest.json"
    release_manifest ||--|{ artifact : "files"
    release_manifest }o--|| image_manifest : "rootfs from"
    run_dir }o--|| target_config : "targets toml"
    run_dir ||--o{ result_line : "results.jsonl"
    run_dir ||--o{ metric_line : "metrics.jsonl"
    run_dir ||--o| crash_record : "crash.txt"
    crash_record }o--|| release_manifest : "build_id"
    result_line }o--o| test_case : "case id (nullable)"
    conformance_target ||--o{ test_case : "tests"
    explained_diff ||--o{ test_case : "pattern"
    syscall_row ||--o| explained_diff : "note (nullable)"
```

## 5. 主な流れ

### 5.1 パスの解決 `/a/b`

256 MiB のイメージで、根（inode 1）の下にディレクトリ `a`（inode 17）、その下にファイル `b`（inode 23）がある例。番号は説明のための値。1 つの部分ずつ、ディレクトリの inode を 1 つだけスリープロックで持って進む（[filesystem.md](filesystem.md) の 4.2 節）。

```mermaid
flowchart TB
  p["UserStr で /a/b をコピーする（PATH_MAX 4096）"]
  m["マウントの表：/ のルートは inode 1"]
  i1["inode 1：inode の表のブロック 1029、256 バイト目<br/>kind = ディレクトリ"]
  d1["direct[0] = 2053：ディレクトリの項目を線形に探す"]
  e1{"名前 a の項目があるか"}
  i17["inode 17：ブロック 1030 の 256 バイト目<br/>kind = ディレクトリか、探索の x があるか"]
  d17["inode 17 の direct[0] のブロックを探す"]
  e2{"名前 b の項目があるか"}
  i23["inode 23：ブロック 1030 の 1792 バイト目"]
  ic["inode のキャッシュ（dev, 23）の refcount + 1"]
  of["開いたファイルを作り、空いている最小の記述子に置く"]
  enoent["ENOENT"]
  eacces["ENOTDIR か EACCES"]
  p --> m --> i1 --> d1 --> e1
  e1 -->|ある| i17
  e1 -->|ない| enoent
  i17 -->|通る| d17 --> e2
  i17 -->|通らない| eacces
  e2 -->|ある| i23 --> ic --> of
  e2 -->|ない| enoent
```

- inode n の位置は「inode の表の先頭 + n × 256 バイト」（D-4）。inode 17 は 4352 バイト目でブロック 1030 の 256 バイト目、inode 23 は 5888 バイト目で 1030 の 1792 バイト目。
- 各ブロックはバッファキャッシュを通して読む（`Invalid` → `Clean`）。inode の `checksum`、ディレクトリの項目の `rec_len` が合わなければ `EIO` と読み出し専用（[on-disk-filesystem.md](data-model/on-disk-filesystem.md) の 3.7 節）。

### 5.2 fork とページの参照数

fork はページをコピーせず、書けるページを両方で読み出し専用にして `PageInfo.refcount` を上げる。書き込みフォルトで初めてコピーする（[memory.md](memory.md) の 4.5・4.9 節）。

```mermaid
sequenceDiagram
  participant Sh as シェル（親、ASID 7）
  participant K as カーネル（fork）
  participant PI as PageInfo（0x71234）
  participant FD as OpenFile
  participant C as 子（ASID 12）
  Sh->>K: fork()
  K->>K: 領域の表をコピーし、書けるページ 37 枚の項目を親子とも読み出し専用に
  K->>PI: refcount 1 → 2（37 枚とも）
  K->>K: 親の ASID 7 に TLBI ASIDE1IS
  K->>FD: ディスクリプタテーブルをコピーし、開いたファイルの refcount + 1
  K->>C: TrapFrame をコピーして x0 = 0、DT-PROC-001-01 で Runnable
  C->>K: ヒープに書く（権限のフォルト）
  K->>K: DT-MEM-001-08：新しいページを取り 4096 バイトコピーする
  K->>PI: 古いページの refcount 2 → 1
  C->>K: execve：古い空間を捨てる
  K->>PI: 残り 36 枚の refcount 2 → 1
  Sh->>K: 同じページに書く
  K->>PI: refcount = 1 を読む（DT-MEM-001-07：コピーせず書ける形に）
```

どの時点でも、各ページの `refcount` = それをマップしているページテーブルの項目の数 + カーネルの保持数（PROP-MEM-001）。

### 5.3 システムコールの入口

`TrapFrame` から `syscall_table` を引き、ユーザーのアドレスは `UserPtr` だけで読み書きする（[syscalls-and-abi.md](syscalls-and-abi.md) の 4.1〜4.4 節）。

```mermaid
sequenceDiagram
  participant U as ユーザー（EL0）
  participant V as 例外のベクタ（arch）
  participant TF as TrapFrame
  participant ST as syscall_table
  participant H as 処理の関数
  participant UP as UserPtr と __copy_user
  U->>V: svc #0（x8 = 56、openat）
  V->>TF: x0〜x30、sp_el0、elr、spsr、tpidr_el0、orig_x0 を保存
  V->>ST: 行 56 を引く（512 以上か Unimplemented なら ENOSYS）
  ST->>H: args の種類で x0〜x5 を取り出して検査（DirFd、UserStr、Flags、Int）
  H->>UP: パスを上限付きでコピーする
  UP-->>H: コピーした文字列、またはフォルトで回復の表から EFAULT
  H-->>V: Ok(fd) か KError
  V->>TF: x0 = fd か -errno。中断なら restart の項目と orig_x0 で決める
  V->>U: シグナルの検査後、TrapFrame を戻して eret
```

## 6. 横断的な不変条件

品質の ID は [quality.md](../quality.md) の 2.2 節にある。ここでは、どの表のどの項目で成り立たせるかを書く。

| 不変条件 | 表と項目 | 確認方法 | ID |
| --- | --- | --- | --- |
| ページの参照の数 = マップしているページテーブルの項目の数 + カーネルの保持数 | `PageInfo.refcount`、ページテーブルのリーフと中間の項目 | ホストのモデル、デバッグビルドの数え直し | PROP-MEM-001 |
| 空きの数 + 割り当て済みの数 = 全ページ。割り当ては重ならない | `PageInfo.state`・`order`、空きビットマップ | バディのプロパティベーステスト | PROP-MEM-004 |
| ページテーブルは領域の表のコピー | `Region`、ページテーブルの項目 | 組み立ての結果と領域の表の比較 | PROP-MEM-005 |
| 再生後に整合性検査が通る：`free_blocks` = データの空きビットマップの 0 の数、`free_inodes` = inode の空きビットマップの 0 の数、inode のビット 1 ⇔ `kind` ≠ 0、ルートがディレクトリで `links` ≥ 2、孤児リストがループにならない | `Superblock`、空きビットマップ 2 つ、`DiskInode` | 簡易検査（カーネル）と全体の `fsck`（ホスト）、電源断の注入 10 万回 | PROP-FS-001 |
| `fsync` が 0 を返したファイルの中身と大きさは古く戻らない | `JournalState.durable_txn`（手順 4 が終わったトランザクション。`fsync` はこの番号まで待つ）、データのブロックが手順 1 で先に書かれていること | 電源断の注入 | PROP-FS-002 |
| コミットしていないトランザクションの変更は残らない | コミットブロックの有効の条件（`magic`・`self_crc`・`txn`・`n`・`body_crc`） | 同上 | PROP-FS-003 |
| 再生は冪等で、途中まで書かれたコミットブロックは再生しない。途中まで書かれたスーパーブロックでも起動できる | `self_crc` を末尾に置く（3.1 節）。`targets` が必ずスーパーブロックを含む | 512 バイトで切る注入、2 回の電源断 | PROP-FS-004 |
| `rename` の後の電源断で、古い名前か新しい名前の一方だけが残る | 同じトランザクションの 2 つの `DirEntry` の変更 | 電源断の注入 | PROP-FS-005 |
| 孤児の処理後、漏れたブロックと inode が 0 | `orphan_head`・`orphan_next`・`flags`・`truncate_target`、空きビットマップ | 電源断の注入、`fsck` | PROP-FS-006 |
| バッファの状態は DT-FS-002 の 11 行だけ | `Buffer.state` | 決定表の試験 | PROP-FS-007 |
| トランザクションで解放したブロックは確定まで割り当てない | `DeferredFree`、データの空きビットマップ | わざと壊したビルドで注入が見つける | PROP-FS-009 |
| inode は大きさまでのすべてのブロックを持つ（どのトランザクションの後でも） | `DiskInode.size`・`direct`・間接 | 切り詰めの途中の電源断 | ADR-0072 |
| ディレクトリの項目はブロックを埋め、またがない | `DirEntry.rec_len` の和 = 4096 | 形の crate の検査、ファジング | PROP-FS-008 |
| 開いたファイルの参照の数 = 指す記述子の項目の数 | `OpenFile.refcount`、`FdTable.entries` | デバッグビルドの数え直し（**案**） | （新しい性質の候補） |
| inode のキャッシュの参照数 = 開いたファイル・作業のディレクトリ・マウント・解決の途中の参照数 | `InodeCacheEntry.refcount` | 同上（**案**） | （同上） |
| パイプの中身は容量を越えず、`PIPE_BUF` 以下の書き込みは混ざらない | `Pipe.len`・`capacity` | loom と VM の試験 | PROP-PROC-006、PROP-FS-010 |
| ゾンビの数 = 回収されていない終わった子の数 | `Task.state` = `Zombie`、`proc.zombies` | プロパティベーステスト | PROP-PROC-002 |
| 実行の流れは待ち行列か 1 つのコアの `current` のどちらか 1 か所 | `PerCpu.current`、待ち行列 | loom | PROP-SMP-004 |
| ロックは `lock_order` の順位の順にだけ取る | `PerCpu.held_spin`、`Task` のスリープロックの一覧 | デバッグビルドの検査 | PROP-SMP-001 |
| シグナルマスクに `SIGKILL`・`SIGSTOP` が入らない | `Task.sig_mask` | `rt_sigreturn` と `rt_sigprocmask` の試験 | PROP-SIG-001 |
| `outside_parents` = 数え直した値 | `ProcessGroup.outside_parents` | デバッグビルドの数え直し | PROP-SIG-004 |
| どの戻り値も x0 ≥ 0 か `Errno` の値 | `TrapFrame.x[0]`、`KError` | ファジング | PROP-SYS-002 |
| 受け渡しの構造体の往復で値が変わらず、埋めは 0 | `abi` の構造体、正解の表 | ホストの試験 | PROP-SYS-004 |
| 1 つのリクエストはちょうど 1 回完了し、受信バッファは完了まで解放しない | 出したリクエストの表 | 模擬装置とファジング | PROP-DEV-002、PROP-DEV-004 |
| 記録の通し番号は単調で、飛びの和 = `log.dropped` | 記録の 1 件の `seq`、リングの `dropped` | プロパティベーステスト | PROP-OBS-001 |
| 計測の行は場・ハッシュ・VM の設定・同期の方式を持つ | `metrics.jsonl` | CI の検査 | PROP-CAP-001 |
| `limits` と capacity の 6 節の表が一致する | `limits` | CI の突き合わせ | PROP-CAP-002 |

## 7. この工程で決めたこと（2026-12-19）

領域の文書と ADR の間で、形・位置・名前が決まっていなかったところを推奨案で決めた。ADR の決定は変えていない。ADR が必要な候補は D-9・D-10 で（D-7 は 2026-12-23 に ADR-0071 へ注記した）、Dev（テックリード）の確認を待つ（[design-log.md](design-log.md) への記録は統合の担当が行う）。

| # | 決めたこと | 理由 |
| --- | --- | --- |
| D-1 | ディスク上の整数はすべてリトルエンディアン | どの文書にも書かれていなかった。AArch64 の既定と同じで、カーネルで変換が不要 |
| D-2 | マジックナンバーをスーパーブロック `0x5346_534F`（`OSFS`）、記述のブロック `0x4353_444A`（`JDSC`）、コミットブロック `0x544D_434A`（`JCMT`）にした（**案**） | ADR-0070 と [filesystem.md](filesystem.md) の 5.2 節が「値は data-model で決める」とした。本家の名前を含まない一般の語 |
| D-3 | チェックサムは CRC32C で、自分の値は末尾の 4 バイト。ジャーナルの記述のブロックは自分の値を持たず、コミットブロックの `body_crc` で守る | 途中まで書かれたブロックを弾く（PROP-FS-004）。記述のブロックの 1016 個の番号（32 バイトのヘッダー + 4064 バイト）に余りがない |
| D-4 | inode の番号 n の枠は inode の表の n × 256 バイト目で、枠 0 は使わない。使える番号は 1〜`inode_count` − 1 | [filesystem.md](filesystem.md) の 8 節の例（inode 12 は 3072 バイト目）に合わせた |
| D-5 | inode に `truncate_target`（`u64`、0x80）を足した | ADR-0072 は inode に「目標の大きさ」を持つとするが、[filesystem.md](filesystem.md) の 5.3 節の inode の表に項目がなかった |
| D-6 | 空きビットマップのビットは LSB が先。データの空きビットマップはディスクのすべてのブロックを覆い、管理の区画は 1 | 「ブロックの数 / 32768」という大きさの決め方から、すべてのブロックを覆うと読んだ |
| D-7 | 1 つのトランザクションの上限を min(1016, `journal_len` − 2) とし、3/4 と予約の判定もこの値から計算する（2026-12-23 に決めた。DOC-039） | `mkfs` の下限 256 と電源断の注入のイメージ（ジャーナル 256）では、1016 が入らない。ADR-0071 に注記を足した |
| D-8 | ディレクトリの項目の `kind` は inode の `kind` と同じ値で持ち、`d_type` へは境界の関数で変換する | ディスクの値と ABI の値を分ける（ADR-0052 の考え方） |
| D-9 | `syscall_table` の行に `errnos`（返しうる `errno` の一覧）を入れた（**案**） | [syscalls-and-abi.md](syscalls-and-abi.md) の 16 行目の要約とファジングの判定 3 が使うが、ADR-0050 の項目にない。ADR-0050 の更新が必要 |
| D-10 | `TrapFrame` は名前のある項目だけで 288 バイト（16 バイトの倍数）。2026-12-19 の統合で ADR-0043 の「296 バイト」の誤りを直した | [ADR-0043](../decisions/0043-register-save-and-context-switch.md) |
| D-11 | CPU の数の上限と `PerCpu` の数は `MAX_CPUS` 8 にした（2026-12-23 に [boot-and-platform.md](boot-and-platform.md) も 8 に揃えた。DOC-041） | S1 は 1〜4 コア、S2 は 1〜8 コア。16 は S3 で上げる |
| D-12 | `need_resched` は `PerCpu` に置いた | 2026-12-23 にすべての文書を `PerCpu` に揃えた（DOC-042）。タイマーの割り込みと IPI はコアに来る |
| D-13 | 行の多い表（`lock_order`、`syscall_table`、正解の表、数の一覧、`limits`）は、行の正本を元の場所に残し、ここには形だけを書く | 2 か所に書くと食い違う。`lock_order` の置き場所は [concurrency-and-smp.md](concurrency-and-smp.md) の 11 節の問いへの答え |
| D-14 | `Process` に `name`（16 バイト）と `did_exec` を追加した（**案**） | `/proc/<pid>/stat`・クラッシュの記録の `task:` と、`setpgid` の `EACCES` の規則が必要なのに、4.1 節の表に置き場所がなかった |
| D-15 | `AddressSpace` に `brk_start`・`brk_end`・`mmap_hint` を追加した（**案**） | `brk` と `mmap` の振る舞い（[memory.md](memory.md) の 4.8 節）に必要な値の置き場所がなかった |
| D-16 | 位置・キーの名前で「案」と書いたもの（ディスクの位置、`TrapFrame`・`Context` の並び、発生元の番号、TOML のキー、`manifest.json` の入れ子）は、開発リポジトリの最初の実装で確認し、変えたらここを直す | 領域の文書に例がないもの |

## 8. 領域の文書との食い違い

見つけた食い違い。ADR の値に合わせれば済むものは 2026-12-19 に直した（[design-log.md](design-log.md)）。設計判断が必要なものは [docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節（DOC-039〜043）で Dev に回し、2026-12-23 に決めた。

| # | 食い違い | 場所 | この data-model の扱い |
| --- | --- | --- | --- |
| 1 | `TrapFrame` の大きさ 296 バイトと、項目の和 288 バイト | [ADR-0043](../decisions/0043-register-save-and-context-switch.md) の 24 行目、[processes-and-scheduling.md](processes-and-scheduling.md) の 171 行目 | D-10 | `TrapFrame` は名前のある項目だけで 288 バイト（16 バイトの倍数）。2026-12-19 の統合で ADR-0043 の「296 バイト」の誤りを直した | 解決：288 バイトに直した（ADR-0043）。元の扱い：[ADR-0043](../decisions/0043-register-save-and-context-switch.md) |
| 2 | `TrapFrame` の項目に `TPIDR_EL0` がない | [syscalls-and-abi.md](syscalls-and-abi.md) の 344 行目（ADR-0043 にはある） | 解決：syscalls-and-abi.md に追加した。元の扱い：ADR-0043 に合わせて入れた |
| 3 | `syscall_table` の行の「返しうる `errno`」 | [syscalls-and-abi.md](syscalls-and-abi.md) の 16 行目、[conformance-and-testing.md](conformance-and-testing.md) の 294 行目にあり、[ADR-0050](../decisions/0050-syscall-table-row-shape.md) の 29 行目と [syscalls-and-abi.md](syscalls-and-abi.md) の 4.2 節（113 行目まで）にない | 解決：ADR-0050 と syscalls-and-abi.md の行の項目に追加した。元の扱い：D-9 |
| 4 | ジャーナル 256 ブロック（`mkfs` の下限、電源断の注入のイメージ）と、1 つのトランザクション 1016 ブロック | [filesystem.md](filesystem.md) の 200 行目、[conformance-and-testing.md](conformance-and-testing.md) の 260 行目、[ADR-0071](../decisions/0071-journal-format-and-commit-protocol.md) の 28・30 行目 | 解決（2026-12-23、DOC-039）：上限を min(1016, `journal_len` − 2) にした。元の扱い：D-7 |
| 5 | inode の切り詰めの目標の大きさの項目がない | [filesystem.md](filesystem.md) の 237 行目（[ADR-0072](../decisions/0072-orphan-list-and-chunked-truncation.md) の 24 行目は持つとする） | 解決（2026-12-23、DOC-040）：filesystem.md の表に追加した。元の扱い：D-5 |
| 6 | ディレクトリの項目の長さが「8 の倍数」 | [security.md](security.md) の 158 行目（[filesystem.md](filesystem.md) の 253 行目と ADR-0070 は 4 の倍数） | 解決：4 の倍数に直した（ADR-0070）。元の扱い：4 の倍数 |
| 7 | ELF のファイルの上限 256 MiB | [security.md](security.md) の 157 行目（[processes-and-scheduling.md](processes-and-scheduling.md) の 331 行目、ADR-0042、capacity の 6 節は 64 MiB） | 解決：64 MiB に直した（ADR-0042）。元の扱い：64 MiB |
| 8 | ディスクの容量上限 2 TiB | [devices-and-drivers.md](devices-and-drivers.md) の 259 行目（[filesystem.md](filesystem.md) の 469 行目は 2^32 ブロック = 16 TiB） | 解決：16 TiB に直した（filesystem.md）。元の扱い：16 TiB（ADR-0070 の 32 ビットの番号） |
| 9 | CPU の数の上限 16 と `MAX_CPUS` 8 | [boot-and-platform.md](boot-and-platform.md) の 189・340 行目、[concurrency-and-smp.md](concurrency-and-smp.md) の 266 行目、[capacity.md](capacity.md) の 171 行目 | 解決（2026-12-23、DOC-041）：8 に揃えた。元の扱い：D-11 |
| 10 | `need_resched` の持ち主 | [processes-and-scheduling.md](processes-and-scheduling.md) の 98 行目、[concurrency-and-smp.md](concurrency-and-smp.md) の 108 行目 | 解決（2026-12-23、DOC-042）：`PerCpu` に揃えた。元の扱い：D-12 |
| 11 | 128 MiB の VM のバッファキャッシュ 8 MiB と 512 個（2 MiB） | [memory.md](memory.md) の 277 行目、[filesystem.md](filesystem.md) の 306 行目 | 解決（2026-12-23、DOC-043）：512 個（2 MiB）に揃えた。元の扱い：filesystem の 512 個（[journal.md](data-model/journal.md) の 3.6 節） |
| 12 | 2 つの ID が同じ性質（`PIPE_BUF` 以下の書き込みが混ざらない） | [quality.md](../quality.md) の PROP-PROC-006 と PROP-FS-010 | 解決：PROP-PROC-006 にまとめ、PROP-FS-010 は欠番。元の扱い：両方を書いた |

## 9. 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| ディスクの位置とマジックナンバー（案）の確定 | E5 の `fs-journal-poc`。形の crate と `mkfs`・`fsck` を作るとき |
| `TrapFrame` の 8 バイト、`errnos` の項目 | Dev が ADR-0043・0050 を確認する（D-9・D-10） |
| 受け渡しの構造体（`stat`、`termios`、`sigaction`、`siginfo_t`、`ucontext_t`）の大きさと位置 | ADR-0052 の正解の表（L2 の結論の後） |
| `/proc/<pid>/cmdline` の中身の置き場所（カーネルがコピーを持つか、ユーザーのスタックから読むか） | processes-and-scheduling の領域 |
| シグナルのシグナルトランポリンのページのアドレス | memory の領域（[signals.md](signals.md) の 4.6 節が預けた） |
| スパースファイル（大きさを越えた `lseek` の後の書き込み）の扱い | filesystem の領域。「大きさまでのすべてのブロックを持つ」（ADR-0072）なら、ホールを 0 のブロックで埋めることになる |
| `limits` の filesystem の行（記述子、パス、ジャーナル、バッファ）を capacity の 6 節で行に分ける | capacity の領域 |
| `metrics.jsonl` に形式のバージョンを持たせるか | capacity の領域（ADR-0170） |
| S2 のソケットの表と TCP の接続 | [networking.md](networking.md) の S2 |
