# Data model: 装置

PCI の列挙で作る装置の表、virtio のケイパビリティの位置、仮想キュー（ディスクリプタテーブル、利用可能リング、使用済みリング）、出したリクエストの表、ブロックのリクエストヘッダー、コンソールと乱数の受信バッファを書く。規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [devices-and-drivers.md](../devices-and-drivers.md) の 4〜6 節。決定は [ADR-0080](../../decisions/0080-pci-enumeration-and-bar-assignment.md)、[ADR-0081](../../decisions/0081-device-interrupts-intx-and-polling.md)、[ADR-0082](../../decisions/0082-virtio-transport-and-virtqueue-validation.md)、[ADR-0083](../../decisions/0083-virtio-blk-flush-and-request-ordering.md)。
- 仮想キューのリングとブロックのリクエストヘッダーの形式は、virtio 1.x の仕様の分割キューと virtio-blk の節による（公開の標準。項目の並びは仕様で確認する。**未検証**）。装置の表と出したリクエストの表は、カーネルのメモリ内の表で、永続しない。

## 1. ER 図

```mermaid
erDiagram
    device ||--|{ bar : "up to 6"
    device ||--o| virtio_caps : "common, notify, isr, device cfg"
    device ||--o{ virtqueue : "queues"
    virtqueue ||--|| desc_table : "size entries"
    virtqueue ||--|| avail_ring : "driver to device"
    virtqueue ||--|| used_ring : "device to driver"
    virtqueue ||--o{ inflight : "keyed by head descriptor"
    inflight ||--o| blk_request : "virtio-blk only (nullable)"
    device }o--o| spi : "INTx mapped (nullable, else polling)"

    device {
        u8 bus PK
        u8 dev PK
        u8 func PK
        u16 vendor_id
        u16 device_id
        u32 class
        text state
    }
    bar {
        u8 index PK
        u64 addr
        u64 size
        bool is64
    }
    virtio_caps {
        u8 common_bar
        u32 common_off
        u32 notify_off_multiplier
    }
    virtqueue {
        u16 index PK
        u16 size
        u16 last_used_idx
        u16 free_head
    }
    desc_table {
        u64 addr
        u32 len
        u16 flags
        u16 next
    }
    avail_ring {
        u16 flags
        u16 idx
    }
    used_ring {
        u16 flags
        u16 idx
    }
    inflight {
        u16 head PK
        u8 desc_count
        u32 writable_len
    }
    blk_request {
        u32 type
        u64 sector
        u8 status
    }
    spi {
        u32 intid PK
    }
```

## 2. 表

### 2.1 `Device`

列挙で見つけた装置。32 個まで（固定の大きさ）。S1 はバス 0 だけを辿る。定義元：[devices-and-drivers.md](../devices-and-drivers.md) の 4・5.1 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `bus`、`dev`、`func` | `u8`×3 | PCI の位置（例：`00:02.0`） |
| `vendor_id`、`device_id` | `u16`×2 | 例：`0x1AF4`、`0x1042`（ブロック = `0x1040` + 2） |
| `class` | `u32`（下位 24 ビット） | クラスの番号 |
| `bars` | `Bar` の並び（6 個まで） | 番号、割り当てた物理アドレス、大きさ、64 ビットか。I/O の BAR は割り当てない |
| `int_pin` | `u8` | INTA〜INTD（0 はなし） |
| `spi` | `Option<u32>` | `interrupt-map` から引いた INTID。なければポーリング方式 |
| `caps` | `VirtioCaps`（2.2 節） | virtio のケイパビリティの位置 |
| `features` | `u64` | 交渉で受けた機能 |
| `state` | 列挙 | `Found`・`Negotiating`・`Live`・`Failed`・`Unusable`・`Broken`・`Stopped`（[devices-and-drivers.md](../devices-and-drivers.md) の 5.1 節の 6 行の表） |
| `driver` | 列挙 | `Console`・`Block`・`Rng`・なし |

### 2.2 `VirtioCaps`

PCI のケイパビリティの並びから見つける 4 つの位置。どれかが欠けたら `Unusable`。

| 項目 | 型 | 例（[devices-and-drivers.md](../devices-and-drivers.md) の 7 節） |
| --- | --- | --- |
| 共通の設定 | BAR の番号と位置 | BAR 4 の 0 |
| ISR | 同上 | BAR 4 の `0x1000` |
| 装置の設定 | 同上 | BAR 4 の `0x2000` |
| 通知 | 同上と `notify_off_multiplier` | BAR 4 の `0x3000`、4 |

### 2.3 仮想キュー

分割のキュー。大きさは「装置が示す最大」と 256 の小さいほうで、2 のべき乗でなければ使わない。3 つの区画は物理的に続いたページを 1 回で割り当て、装置が止まるまで解放しない。`virtqueue` のスピンロック（順位 320）で守る。定義元：[devices-and-drivers.md](../devices-and-drivers.md) の 5.2 節、virtio 1.x の分割のキュー。

| 区画 | 1 項目の形 | 大きさ（N = 256） |
| --- | --- | --- |
| ディスクリプタテーブル | `addr: u64`、`len: u32`、`flags: u16`（`NEXT`・`WRITE`）、`next: u16` の 16 バイト | 4096 バイト |
| 利用可能リング | `flags: u16`、`idx: u16`、`ring: [u16; N]`、`used_event: u16` | 518 バイト |
| 使用済みリング | `flags: u16`、`idx: u16`、`ring: [{id: u32, len: u32}; N]`、`avail_event: u16` | 2054 バイト |

ドライバの持つ項目：`size`、3 つの区画の物理アドレス、`free_head`（空きの記述子のチェーン）、`last_used_idx`（前に読んだ使用済みリングの索引）、`inflight`（2.4 節）。

### 2.4 出したリクエストの表

先頭の記述子の番号をキーにした表。リクエストごとに 1 行。定義元：[devices-and-drivers.md](../devices-and-drivers.md) の 5.2 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `head` | `u16` | 先頭の記述子の番号（鍵） |
| `desc_count` | `u8` | 記述子の数（ブロック 3、コンソール・乱数 1） |
| `buffers` | アドレスと長さの並び | ドライバの持つ受信バッファのページ（上の層のバッファを直接渡さない） |
| `writable_len` | `u32` | 装置が書ける受信バッファの長さの和 |
| `waiter` | 待機チャネル | 完了を待つ者 |
| `issued_at` | `u64`（`CNTVCT_EL0`） | 30 秒の時間上限の判定 |

使用済みの項目の照合（DT-DEV-001）：`id` < `size`、`id` が表にある（2 回目の返却でない）、`len` ≤ `writable_len`、索引の進捗が出したリクエスト数を越えない。1 つでも違えば `Broken`。照合が通った行は消す（PROP-DEV-002。1 つのリクエストはちょうど 1 回だけ完了する）。受信バッファのページは、行が消えるか装置が `Broken` になるまで解放しない（PROP-DEV-004）。

### 2.5 ブロックのリクエスト

3 つの記述子：ヘッダー（16 バイト、装置が読む）、中身（4 KiB の倍数、128 KiB まで）、状態（1 バイト、装置が書く）。同時に 85 個まで（256 ÷ 3）。定義元：[devices-and-drivers.md](../devices-and-drivers.md) の 6.2 節、ADR-0083、virtio 1.x の virtio-blk。

| 位置 | 項目 | 型 | 値 |
| --- | --- | --- | --- |
| 0 | `type` | `u32` | `IN` 0、`OUT` 1、`FLUSH` 4 |
| 4 | （予約） | `u32` | 0 |
| 8 | `sector` | `u64` | 512 バイトの区画の番号 = ブロックの番号 × 8。`FLUSH` は 0 |

状態のバイト：`OK` 0 は成功、`IOERR` 1 は `EIO`、`UNSUPP` 2 は `EOPNOTSUPP`、それ以外は `Broken`（値は virtio の仕様による。未検証）。

### 2.6 コンソールと乱数の受信バッファ

| 装置 | 受信バッファ | 定義元 |
| --- | --- | --- |
| コンソールの送信 | 送信用ページのリング 16 KiB。満杯なら書き込み側が眠る（割り込みの中では捨てて `console.dropped`） | [devices-and-drivers.md](../devices-and-drivers.md) の 6.1 節 |
| コンソールの受信 | 1 KiB の受信バッファを 16 個。届いたバイトをラインディシプリンへ | 同上 |
| コンソールのパニックの時 | 送信キューの専用記述子 1 つ（ロックを取らずポーリング）。`EMERG_WRITE` があれば設定の欄 | 同上、ADR-0141 |
| 乱数 | キュー 0 に 64 バイトの受信バッファ | 6.3 節 |
