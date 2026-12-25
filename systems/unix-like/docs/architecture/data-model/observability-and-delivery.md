# Data model: 記録と配布

カーネルのログのリングバッファと 1 件の形、発生元の番号、数の一覧、クラッシュの記録、ホスト側のファイル（1 回の実行のディレクトリ、`metrics.jsonl`、`manifest.json`、`targets/*.toml`、`image/*.toml`、リリースの状態）を書く。試験結果の行は [testing-records.md](testing-records.md)、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [observability.md](../observability.md) の 4〜6 節、[delivery.md](../delivery.md) の 5・7 節、[capacity.md](../capacity.md) の 4.3 節、[userland-and-libc.md](../userland-and-libc.md) の 6 節。決定は [ADR-0140](../../decisions/0140-kernel-log-ring-and-line-format.md)、[ADR-0141](../../decisions/0141-panic-handling-and-crash-record.md)、[ADR-0142](../../decisions/0142-kernel-counters-and-exposure.md)、[ADR-0151](../../decisions/0151-release-artifacts-and-versioning.md)、[ADR-0153](../../decisions/0153-target-configs-and-parity-checks.md)、[ADR-0132](../../decisions/0132-disk-image-manifest-and-reproducible-build.md)、[ADR-0170](../../decisions/0170-measurement-method-and-result-format.md)。
- JSON と TOML の項目名は、領域の文書に例があるものはその名前、ないものは**案**。

## 1. ER 図

```mermaid
erDiagram
    klog_ring ||--o{ klog_record : "oldest first, 256 KiB"
    klog_record }o--|| log_source : "source"
    crash_record ||--o{ klog_record : "last 64"
    crash_record }o--|| release_manifest : "build_id"
    run_dir ||--o| crash_record : "crash.txt"
    run_dir ||--o{ metric_line : "metrics.jsonl"
    run_dir ||--o{ result_line : "results.jsonl"
    run_dir }o--|| target_config : "vz or qemu"
    release_manifest ||--|{ artifact : "files and sha256"
    release_manifest }o--|| image_manifest : "rootfs built from"
    release ||--|| release_manifest : "manifest.json"

    klog_ring {
        u64 next_seq
        u64 flushed_seq
        u64 dropped
    }
    klog_record {
        u64 seq PK
        u64 time
        u8 cpu
        u8 level
        u16 source FK
        u16 len
    }
    log_source {
        u16 id PK
        text name UK
    }
    crash_record {
        text version "v1"
        text build_id FK
        text reason
    }
    release_manifest {
        text version PK
        text commit
        u32 fs_format_version
    }
    artifact {
        text name PK
        text sha256
    }
    image_manifest {
        text name PK
    }
    target_config {
        text name PK
        u32 cpus
        u32 memory_mib
    }
    run_dir {
        text path PK
        int exit_code
    }
    metric_line {
        text metric
        f64 value
    }
    result_line {
        int v
        text ev
    }
    release {
        text version PK
        text state
    }
```

## 2. カーネル内の表

### 2.1 ログのリングバッファと 1 件の形

`.bss` の 256 KiB。ヒープより前から使える。`klog` のスピンロック（順位 900、最も大きい）の中ではコピーするだけ。満ちたら古い記録を捨てて `log.dropped` を数える。定義元：[observability.md](../observability.md) の 4.1・4.2 節、ADR-0140。

1 件の形（8 バイトの境界に揃える）：

| 位置 | 項目 | 型 | 意味 |
| --- | --- | --- | --- |
| 0 | `seq` | `u64` | 通し番号。単調に増える（PROP-OBS-001） |
| 8 | `time` | `u64` | `CNTVCT_EL0` の値 |
| 16 | `cpu` | `u8` | コアの番号 |
| 17 | `level` | `u8` | 0〜7（`emerg`〜`debug`） |
| 18 | `source` | `u16` | 発生元の番号（2.2 節） |
| 20 | `len` | `u16` | 本文の長さ（0〜512） |
| 22 | （予備） | `u16` | 0 |
| 24 | 本文 | `[u8; len]` | UTF-8。改行と制御の文字は `\xNN` |

リングの状態：`head`（最も古い記録の位置）、`tail`（次に書く位置）、`next_seq`、`flushed_seq`（コンソールへ流した最後の番号）、`dropped`、出力担当のフラグ（アトミックな値。順位の表の外）。

数：1 件は 24〜536 バイト。本文 80 バイトなら約 2,500 件。

### 2.2 発生元の番号

番号は**案**（名前は [observability.md](../observability.md) の 4.2 節）。名前に本家の OS の名前を使わない。

| 番号 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 名前 | `boot` | `mm` | `pci` | `virtio` | `blk` | `fs` | `journal` | `sched` | `sys` | `sig` | `tty` | `smp` | `panic` |

コンソールの 1 行の書式：`<通し番号> <秒>.<マイクロ秒> c<コア> <水準の 1 字> <発生元>: <本文>`（例：`000123 0.004512 c0 N boot: stage=4 begin`）。

### 2.3 数の一覧

コアごとの `u64`（`PerCpu.counters`）。加えるときは自分のコアの値だけを `Relaxed` で触り、読むときにすべてのコアを足す（PROP-OBS-004）。一覧の正本は [observability.md](../observability.md) の 6 節の表で、固定。定義元：ADR-0142。

| 名前 | 種類 | 持ち主 |
| --- | --- | --- |
| `mem.pages_total`、`mem.pages_free` | 値 | memory |
| `mem.reserve_low` | 累計 | memory |
| `proc.count`、`proc.zombies` | 値 | processes-and-scheduling |
| `proc.forks`、`proc.execs`、`sched.switches` | 累計 | processes-and-scheduling |
| `irq.<INTID>`、`irq.unknown`、`timer.late` | 累計 | boot-and-platform |
| `sys.calls`、`sys.enosys` | 累計 | syscalls-and-abi |
| `blk.reads`、`blk.writes`、`blk.flushes`、`blk.errors`、`virtio.broken` | 累計 | devices-and-drivers |
| `fs.commits`、`fs.replays` | 累計 | filesystem |
| `log.dropped`、`log.suppressed`、`console.dropped` | 累計 | observability |

表示方法：`/proc/counters`（1 行に `名前 値`）、クラッシュの記録の `counter.<名前>:`、試験時の電源の切断直前の記録。

### 2.4 クラッシュの記録

コンソールに出す行の並び。パニックの処理はディスクに書かない。書式を変えたら `v` の番号を上げる。行の一覧の正本は [observability.md](../observability.md) の 5.3 節。定義元：ADR-0141。

| 行 | 値 |
| --- | --- |
| `=== crash begin v1 ===` | 始まり。ランチャーはこれをパニックマーカーとみなし、終了コード 4 |
| `reason:` | 1 行 |
| `version:`、`build_id:` | カーネルのバージョン、ELF の `.note` の値 |
| `cpu:`、`task:` | コア、PID と名前 |
| `esr:`、`far:`、`elr:`、`spsr:` | 例外のときだけ |
| `x0:`〜`x30:`、`sp:` | 16 進 |
| `frame.N:` | 0 から 32 段まで |
| `locks:` | 名前と順位（デバッグビルド） |
| `other.cpuN.elr:`、`other.cpuN.frame.M:` | 止めたほかのコア |
| `counter.<名前>:` | 2.3 節 |
| `log:` | 最後の 64 件 |
| `=== crash end ===` | 終わり |

出さないもの：ユーザーのメモリ、ファイルの中身、乱数のプール（REQ-OBS-010）。

## 3. ホスト側のファイル

### 3.1 1 回の実行のディレクトリ

ランチャー（ADR-0012）と QEMU のラッパーが、1 回の起動ごとに作る。CI の実行の成果物は 30 日。

| ファイル | 中身 | 作る者 |
| --- | --- | --- |
| `console.log` | コンソールのすべての出力 | ランチャー |
| `results.jsonl` | `@@test` の行を抜き出したもの（[testing-records.md](testing-records.md) の 2.1 節） | ランチャー |
| `metrics.jsonl` | 計測結果（3.2 節） | 計測ツール |
| `crash.txt` | クラッシュの記録のマーカーの間 | ランチャー |
| `crash.symbolized.txt` | `build_id` の合う `kernel.elf` でアドレスをシンボルに変換したもの | ランチャー |
| 終了コード | 0・1・2・3・4・124（[testing-records.md](testing-records.md) の 2.2 節） | ランチャー |

ファイル名 `console.log`・`crash.txt`・`crash.symbolized.txt`・`results.jsonl`・`metrics.jsonl` は領域の文書による。ディレクトリの名前の付け方は未定。

### 3.2 `metrics.jsonl` の 1 行

1 件 1 行の JSON。定義元：[capacity.md](../capacity.md) の 4.3 節、ADR-0170。

| 項目 | 型 | 例 |
| --- | --- | --- |
| `metric` | 文字列 | `syscall_null_ns` |
| `value` | 数 | 612 |
| `unit` | 文字列 | `ns` |
| `stat` | 文字列 | `p50` |
| `samples` | 整数 | 31 |
| `target` | 文字列 | `vz`・`qemu`・`linux-qemu` |
| `kernel_sha256` | 文字列 | カーネルのイメージの SHA-256 |
| `build` | 文字列 | `release` |
| `vm` | 物 | `{"cpus":4,"memory_mib":512,"disk_sync":"full"}` |
| `host` | 物 | 機種、macOS のバージョン、電源につないでいるか（項目名は**案**：`model`、`macos`、`on_ac`） |
| `req` | 文字列 | `NFR-006` |

制約：すべての行に `target`・`kernel_sha256`・`vm`・`vm.disk_sync` がある（PROP-CAP-001）。形式のバージョンの項目を持たない（`@@test` の `v` と違い、ADR-0151 の MINOR の対象にも入っていない。[data-model.md](../data-model.md) の 9 節）。

### 3.3 `manifest.json`

リリースのマニフェスト。リリースは無期限に保管。定義元：[delivery.md](../delivery.md) の 5.1・9 節、ADR-0151。

| 項目 | 型 | 例・意味 |
| --- | --- | --- |
| `version` | 文字列 | `0.3.1`（`0.MINOR.PATCH`） |
| `commit` | 文字列 | `a1b2c3d` |
| `fs_format_version` | 整数 | スーパーブロックの `format_version`（[on-disk-filesystem.md](on-disk-filesystem.md) の 3.1 節） |
| `rust` | 文字列 | `1.100.1` |
| `qemu` | 文字列 | 固定した QEMU のバージョン |
| `files` | 物（ファイル名 → 物） | `kernel.img`：`sha256`・`build_id`、`kernel.elf`：`sha256`・`build_id`、`rootfs.img`：`sha256`（入れ子の形は**案**） |
| `results` | 物 | CI の夜ごとと手元の Virtualization.framework の結果の要約（PROP-DEL-002。形は未定） |

[delivery.md](../delivery.md) の 5.1 節の「ツールチェーンの固定の値」は、`rust`・`qemu` のほか `toolchain/*.toml` の値を含みうる。すべてを入れるかは開発リポジトリで決める。

### 3.4 `targets/vz.toml`・`targets/qemu.toml`

2 つの場の設定。ランチャーと QEMU のラッパーはこのファイルと引数の上書きだけを読む。定義元：[delivery.md](../delivery.md) の 7.1 節、ADR-0153。キーの名前は**案**。

| キー | `vz.toml` | `qemu.toml` | CI の検査 |
| --- | --- | --- | --- |
| `cpus` | 4 | 4 | 同じ値 |
| `memory_mib` | 512 | 512 | 同じ値 |
| `boot` | `VZLinuxBootLoader` | `-M virt,gic-version=3` と `-kernel` | — |
| `cpu_model` | — | `max`（TCG）、`host`（KVM） | — |
| `console` | virtio のコンソール | `virtio-serial-pci` と `virtconsole` | どちらも virtio |
| `disk.sync` / `disk.cache` | `full` | `writeback` | `full`、`unsafe` でない（REQ-DEL-007） |
| `rng` | 真 | 真 | どちらにもある |
| `disable_legacy` | — | 全部の virtio の装置に `on` | すべてにある |
| `root_port` | — | なし | ないこと |
| `bootargs` | `console=hvc0 root=vda` | 同じ | 同じ文字列 |
| `timeout_s` | 120 | 120（TCG は場の倍率を掛ける） | — |
| 共有のディレクトリ | 持たない | 持たない | ないこと |

### 3.5 `image/base.toml`・`image/test.toml`

ディスクイメージに置くファイルの一覧。`mkfs --manifest <一覧> --size <大きさ> -o <イメージ>` が読む。試験の一覧は基本の一覧を取り込み、`/test` を追加する。定義元：[userland-and-libc.md](../userland-and-libc.md) の 6 節、ADR-0132。キーの名前は**案**。

| キー | 型 | 意味 |
| --- | --- | --- |
| `include` | 文字列の並び | 取り込む一覧（`test.toml` が `base.toml` を） |
| `[[entry]].path` | 文字列 | イメージ内の絶対のパス |
| `[[entry]].kind` | 文字列 | `file`・`dir`・`hardlink` |
| `[[entry]].mode` | 整数（8 進） | 権限のビット。set-user-ID は書けない（`mkfs` が止める） |
| `[[entry]].uid`、`gid` | 整数 | 持ち主 |
| `[[entry]].source` | 文字列 | ビルドの成果物のパス（`file`）か、リンクの先のイメージ内のパス（`hardlink`。**案**） |

再現の規則：時刻はすべて `SOURCE_DATE_EPOCH`、パスのバイト順に inode とブロックを割り当てる、`fs_id` は一覧と中身の SHA-256 から、空きのブロックは 0。

### 3.6 リリースの状態

リリースごとの状態。遷移は [delivery.md](../delivery.md) の 5.3 節の DT-DEL-001（8 行）だけ。置き場所はタグと `release/v0.MINOR.PATCH/` の記録（手元の試験の記録は `release/<version>/host/`）。

| 状態 | 意味 |
| --- | --- |
| `Candidate` | タグの草案 |
| `HostVerified` | 手元の Virtualization.framework の試験の記録が揃った |
| `Approved` | 再現の一致と `NOTICE` を Ops が確認した |
| `Released` | 公開した |
| `Rejected` | 夜ごとか手元の試験の失敗、再現の不一致、`NOTICE` の欠落 |
| `Withdrawn` | 公開後にパニック・データの消失・隔離の侵害 |
