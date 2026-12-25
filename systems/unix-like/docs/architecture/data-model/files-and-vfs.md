# Data model: ファイルと VFS

VFS の 3 つの表（ディスクリプタテーブル、開いたファイル、inode のキャッシュ）と、マウントの表、`devfs` の装置、最小の `/proc` のファイルを書く。ディスク上の形式は [on-disk-filesystem.md](on-disk-filesystem.md)、バッファは [journal.md](journal.md)、パイプのバッファは [processes-and-signals.md](processes-and-signals.md) の 2.9 節、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [filesystem.md](../filesystem.md) の 4 節、決定は [ADR-0074](../../decisions/0074-vfs-objects-mounts-and-pipes.md)。
- どれもカーネルのメモリ内の表で、永続しない。

## 1. ER 図

```mermaid
erDiagram
    process ||--|| fd_table : "files"
    fd_table ||--o{ fd_entry : "0 to 1023"
    fd_entry }o--|| open_file : "shared by dup and fork"
    open_file }o--o| inode_cache_entry : "regular, directory, pipe (nullable)"
    open_file }o--o| devfs_node : "device (nullable)"
    inode_cache_entry ||--o| pipe : "pipe inode (nullable)"
    inode_cache_entry }o--|| mount : "dev"
    mount ||--|| inode_cache_entry : "root"
    process }o--|| inode_cache_entry : "cwd"

    fd_table {
        u32 open_count
    }
    fd_entry {
        i32 fd PK
        bool cloexec
        bool clofork
    }
    open_file {
        text kind
        u64 offset
        u32 status_flags
        u32 refcount
    }
    inode_cache_entry {
        u32 dev PK
        u32 ino PK
        u32 refcount
        bool valid
    }
    mount {
        text path PK
        text kind
        bool read_only
    }
    devfs_node {
        text name PK
        u32 major
        u32 minor
    }
    pipe {
        u32 len
    }
    process {
        i32 pid PK
    }
```

- `open_file }o--o| inode_cache_entry` と `open_file }o--o| devfs_node`：どちらか一方だけを指す（`kind` で決まる）。`/proc` のファイルはどちらも指さず、読むときに中身を作る。

## 2. 表

### 2.1 `FdTable` と記述子の項目

プロセスごとに 1 つ。項目は 1024（`RLIMIT_NOFILE` の既定。S1 は変えられない）。`fd_table` のスピンロック（順位 220）で守る。定義元：[filesystem.md](../filesystem.md) の 4.1 節、[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.5 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `entries[fd]` | `Option<OpenFile への参照>` | 0〜1023。`open` は空いている最小の番号に置く |
| `cloexec[fd]` | ビット | `FD_CLOEXEC`。`execve` で閉じる |
| `clofork[fd]` | ビット | `FD_CLOFORK`。fork で子側を閉じる（[processes-and-scheduling.md](../processes-and-scheduling.md) の 4.5 節の 4 段目） |

制約：閉じるときは、ロックの中で項目を外してロックを外し、その後に開いたファイルの参照を減らす（パイプや inode のロックを `fd_table` の中で取らない）。

### 2.2 `OpenFile`

全体の開いたファイル（POSIX の「開いたファイルの記述」）。全体で 65536 個まで。`dup`・`fork` で共有し、オフセットも共有する。自分のスリープロックでオフセットの更新を守る。定義元：[filesystem.md](../filesystem.md) の 4.1 節、ADR-0074。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `kind` | 列挙 | `Regular`・`Directory`・`PipeRead`・`PipeWrite`・`Device`・`Proc` |
| `offset` | `u64` | 読み書きの位置。ディレクトリは `getdents64` の位置（ブロックの番号 × 4096 + 中の位置） |
| `status_flags` | `u32` | アクセスモード（読み取り・書き込み・両方）と `O_APPEND`・`O_NONBLOCK` など。`fcntl(F_SETFL)` で変わる |
| `refcount` | `u32` | 記述子の項目からの参照数 |
| `inode` | inode のキャッシュへの参照（NULL 可） | 通常・ディレクトリ・パイプ |
| `device` | `devfs` の装置（NULL 可） | 装置 |
| `proc` | `/proc` のファイルの種類（NULL 可） | 2.6 節 |

制約：`refcount` = この開いたファイルを指す記述子の項目の数（全プロセス）。0 になったら inode の `refcount` を −1 し、パイプなら `readers`・`writers` を −1 して相手を起こす。

### 2.3 `InodeCacheEntry`

inode のキャッシュの 1 項目。全体で 4096 項目（`refcount` 0 のものから捨てる）。表はスピンロック、項目はスリープロック `inode`（順位 110。2 つ取るときは番号の小さい順）。定義元：[filesystem.md](../filesystem.md) の 4.1 節、ADR-0074。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `dev`、`ino` | `u32`×2 | 装置の番号と inode の番号（鍵） |
| `refcount` | `u32` | 開いたファイル・作業のディレクトリ・マウント・解決の途中からの参照数 |
| `valid` | `bool` | ディスクの inode を読み込んだか |
| `disk` | `DiskInode` のコピー | 種類、mode、リンクの数、uid・gid、大きさ、時刻、ブロックの番号（[on-disk-filesystem.md](on-disk-filesystem.md) の 3.3 節） |
| `pipe` | `Pipe` への参照（NULL 可） | ディスクに名前を持たないパイプの inode |

制約：

- 書き戻しはトランザクションの中の `log_write` だけ（inode の表のブロックを `Logged` にする）。
- `refcount` = 0 かつ `disk.links` = 0 になったら、孤児リストの手順で領域を返す（[on-disk-filesystem.md](on-disk-filesystem.md) の 3.6 節）。
- 同じ（`dev`、`ino`）の項目は 1 つ。

### 2.4 `Mount`

S1 は起動のときにカーネルがマウントする 3 つだけ。`mount` のスリープロック（順位 100）で守る。`mount(2)`・`umount2(2)` は `EPERM`。定義元：[filesystem.md](../filesystem.md) の 4.3 節、ADR-0074。

| `path` | `kind` | ルート | `read_only` |
| --- | --- | --- | --- |
| `/` | 自前の形式（`root=vda`） | inode 1 | DT-FS-001 の結果。動いている間の破損で真に変わる |
| `/dev` | `devfs`（メモリ） | `devfs` のルート | 偽 |
| `/proc` | 最小の `/proc`（メモリ） | `/proc` のルート | 真（どのファイルも読み出しだけ） |

項目：`path`、`kind`、`dev`（装置の番号）、`root`（ルートの inode への参照）、`covered`（隠したディレクトリの inode への参照。`/` はなし）、`read_only`。

### 2.5 `devfs` の装置

ドライバが登録した装置。番号は Linux の割り当てに合わせ、`st_rdev` を差分テストで比べる。定義元：[filesystem.md](../filesystem.md) の 4.4 節。

| `name` | `major:minor` | 振る舞い |
| --- | --- | --- |
| `console` | 5:1 | ラインディシプリンを通したコンソール |
| `tty` | 5:0 | 呼んだプロセスの制御する端末。なければ `ENXIO` |
| `null` | 1:3 | 読むと 0 バイト、書くと捨てる |
| `zero` | 1:5 | 読むと 0 で埋まる |
| `random`、`urandom` | 1:8、1:9 | カーネルの乱数の生成器 |
| `vda` | 254:0（未検証） | ブロック装置。S1 は読み出しだけで root だけが開ける |

### 2.6 最小の `/proc` のファイル

読むときに中身を作る。Linux と同じ書式（`/proc/counters` を除く）。定義元：[filesystem.md](../filesystem.md) の 4.6 節、[ADR-0142](../../decisions/0142-kernel-counters-and-exposure.md)。

| パス | 中身の元 |
| --- | --- |
| `/proc/self` | 呼んだプロセスのディレクトリ |
| `/proc/<pid>/stat` | `Process` の `pid`、`name`、`Task.state` の 1 文字、`ppid`、`pgid`、`sid`（最初の 8 個。残りは 0） |
| `/proc/<pid>/cmdline` | 引数を NUL でつないだもの（置き場所は未定。[data-model.md](../data-model.md) の 9 節） |
| `/proc/counters` | 数の一覧（[observability-and-delivery.md](observability-and-delivery.md) の 2.3 節） |
| `/proc/meminfo` | `MemTotal`・`MemFree`（`mem.pages_total`・`mem.pages_free` × 4） |

[filesystem.md](../filesystem.md) の 4.6 節の `/proc/<pid>/stat` の「最初の 8 個」の中身と、[ADR-0074](../../decisions/0074-vfs-objects-mounts-and-pipes.md) の `/proc` の一覧（`/proc/counters` がない）は、ADR-0142 で `/proc/counters` が追加された後の形として読む。
