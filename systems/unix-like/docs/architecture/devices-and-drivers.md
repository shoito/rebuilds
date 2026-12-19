# Devices and Drivers: UNIX 系 OS

装置とドライバを扱う。PCI の列挙と BAR の割り当て、装置の割り込みの割り当て、virtio の共通の層（装置の初期化、機能の交渉、仮想キュー、記述子の検査）、コンソール・ブロック・乱数のドライバ、装置の異常の扱いを決める。全体像は [README.md](README.md) にある。

前提となる決定は次のとおり。

- 装置は PCI の上の virtio に限り、デバイスツリーから見つける。最初のコンソールも virtio で、割り込みの前から待ち合わせ（ポーリング）で使う。共通の層で記述子を検査する（[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）
- QEMU は `virtio-blk-pci`、`virtio-serial-pci` と `virtconsole`、`virtio-rng-pci` で同じ形にそろえる（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）
- 起動器は virtio のコンソール・ブロック・乱数を付ける（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）
- `fsync` の約束はフラッシュの命令を確定の順序の中で出して守る（[ADR-0008](../decisions/0008-own-filesystem-with-metadata-journal.md)）
- GICv3 の SPI は全部を主のコアに向け、MSI（ITS）を使わない（[ADR-0022](../decisions/0022-gicv3-and-timer-setup.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0080](../decisions/0080-pci-enumeration-and-bar-assignment.md) | PCI は ECAM の窓で、デバイスツリーの `bus-range` の範囲を列挙する。橋（ブリッジ）の先は S1 では辿らない。BAR はカーネルが、デバイスツリーの `ranges` の窓から自分で割り当てる |
| [0081](../decisions/0081-device-interrupts-intx-and-polling.md) | 装置の割り込みは PCI の INTx を `interrupt-map` で SPI に写して使う。MSI-X は S1 では使わない。起動の前半とパニックの道筋は待ち合わせの方式で動く |
| [0082](../decisions/0082-virtio-transport-and-virtqueue-validation.md) | virtio は 1.x の現代の形（`VIRTIO_F_VERSION_1` 必須）と分割の仮想キューだけ。キューの大きさは 256 まで。返ってきた記述子の番号と長さを、出した要求の表と照らし、合わなければ装置を壊れたものとして止める |
| [0083](../decisions/0083-virtio-blk-flush-and-request-ordering.md) | virtio-blk は `VIRTIO_BLK_F_FLUSH` がなければ読み出し専用で使う。フラッシュは、それより前に出した書き込みが全部完了してから出す。要求の時間の上限 30 秒で `EIO` |

## 1. 範囲

- 扱う：
  - PCI のホストの橋の読み取り、ECAM での列挙、BAR の割り当て、命令のレジスタの有効化
  - 装置の割り込み（INTx から SPI への写像、共有の割り込みの振り分け）と、待ち合わせの方式
  - virtio の PCI の能力（共通の設定、通知、ISR、装置の設定）の読み取り
  - virtio の初期化の手順、機能の交渉、仮想キューの組み立てと検査
  - `virtio-console`、`virtio-blk`、`virtio-rng` のドライバ
  - 装置の DMA のメモリの持ち方
  - 装置の異常の扱い（装置がない、応答しない、壊れた応答）
- 扱わない：
  - GICv3 と INTID の入口（[boot-and-platform.md](boot-and-platform.md)）
  - 行の規律と `/dev/console`・`/dev/tty`（[terminals-and-shell.md](terminals-and-shell.md)）
  - バッファキャッシュ、確定の順序、`devfs`（[filesystem.md](filesystem.md)）。ここはブロックの読み書きとフラッシュの関数を出す
  - 乱数のプールと `getrandom`（[security.md](security.md)）。ここは装置から乱数のバイトを取る関数を出す
  - パニックの記録の形（[observability.md](observability.md)）。ここはパニックの時に使えるコンソールの出力の道筋を出す
  - virtio-net（[networking.md](networking.md)、S2）、virtio-fs（S2）

## 2. 要件

| ID | 要件 | NFR・intent |
| --- | --- | --- |
| REQ-DEV-001 | 装置は PCI のベンダー `0x1AF4` と装置の番号（`0x1040` + virtio の番号、または移行用の番号）で見つける。番地を決め打ちしない | ADR-0003 |
| REQ-DEV-002 | virtio の初期化は、仕様の 8 つの手順の順で行い、どこかで失敗したら `FAILED` を立てて、その装置を使わない | virtio 1.x の 3.1.1 |
| REQ-DEV-003 | `VIRTIO_F_VERSION_1` を出さない装置（古い形だけの装置）は使わない | ADR-0082 |
| REQ-DEV-004 | 装置が返した使用済みの項目（番号と長さ）は、出した要求の表と照らしてから使う。範囲の外の番号、出していない番号、2 回目の返却、受け皿より長い長さは、装置の異常として扱い、パニックしない | ADR-0003、quality.md 2.2.1 |
| REQ-DEV-005 | 装置がない・初期化に失敗した・応答しないとき、パニックせず、その装置を使う側にエラー（`ENODEV`・`EIO`）を返す | quality.md 2.2.1 |
| REQ-DEV-006 | `flush()` が返ったら、それより前に完了した書き込みは、装置の約束する持続の記憶に届いている | ADR-0008、NFR-003 |
| REQ-DEV-007 | `VIRTIO_BLK_F_FLUSH` を出さない装置は、読み出し専用でだけ使う | ADR-0083 |
| REQ-DEV-008 | virtio のコンソールは、割り込みを使う前（起動の段 7）と、パニックの時に、ロックを取らずに 1 文字ずつ出力できる | ADR-0003、NFR-011 |
| REQ-DEV-009 | 装置に渡すメモリは、装置が触る間、解放も再利用もしない。装置が書いた受け皿だけを、上の層に渡す | 守るべき振る舞い（隔離） |
| REQ-DEV-010 | 順に書いて `fsync`：100 MB/s 以上を満たすだけの、ブロックの要求の並列（同時に 32 個以上）を持つ | NFR-007 |

## 3. 本家の形（確かめたこと）

いずれも 2026-12-19 に確認。GPL のコードは読んでいない（[intent.md](../intent.md) の L2）。virtio の値は 1.2（委員会の仕様）と 1.3（委員会の仕様の草案 01、2023-10-06）で同じことを、1.3 の本文で確かめた。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 装置の見つけ方 | ベンダー `0x1AF4`、装置の番号 `0x1000`〜`0x107F`。現代の形は `0x1040` + virtio の番号。移行用の番号は網 `0x1000`、ブロック `0x1001`、コンソール `0x1003`、乱数 `0x1005`。ドライバは両方を受けなければならない | [virtio 1.3 の 4.1.2](https://docs.oasis-open.org/virtio/virtio/v1.3/virtio-v1.3.html)、[virtio 1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/virtio-v1.2.html)（2026-12-19） |
| virtio の装置の番号 | 網 1、ブロック 2、コンソール 3、乱数 4 | 同上の 5 章 |
| 状態のビット | `ACKNOWLEDGE` 1、`DRIVER` 2、`DRIVER_OK` 4、`FEATURES_OK` 8、`DEVICE_NEEDS_RESET` 64、`FAILED` 128 | 同上の 2.1 |
| 初期化の手順 | (1) 初期化、(2) `ACKNOWLEDGE`、(3) `DRIVER`、(4) 機能を読み、分かる部分を書く、(5) `FEATURES_OK`、(6) 読み直して `FEATURES_OK` が残っているか確かめる、(7) 装置ごとの準備（キュー）、(8) `DRIVER_OK`。失敗したら `FAILED` を立てる | 同上の 3.1.1 |
| 機能のビット | `VIRTIO_F_INDIRECT_DESC` 28、`VIRTIO_F_EVENT_IDX` 29、`VIRTIO_F_VERSION_1` 32、`VIRTIO_F_ACCESS_PLATFORM` 33、`VIRTIO_F_RING_PACKED` 34 | 同上の 6 章 |
| 分割の仮想キュー | 記述子は 16 バイト（番地 8、長さ 4、印 2、次 2）。印は `NEXT` 1、`WRITE` 2、`INDIRECT` 4。キューの大きさは最大 32,768 | 同上の 2.7 |
| PCI の能力 | `cfg_type`：共通の設定 1、通知 2、ISR 3、装置の設定 4、PCI の設定の窓 5。通知の番地は `cap.offset + queue_notify_off × notify_off_multiplier` | 同上の 4.1.4 |
| コンソール | キュー 0 = ポート 0 の受信、1 = ポート 0 の送信。2 以降は `VIRTIO_CONSOLE_F_MULTIPORT` のときだけ。機能 `SIZE` 0、`MULTIPORT` 1、`EMERG_WRITE` 2（設定の欄 `emerg_wr` に書いて 1 文字を出す） | 同上の 5.3 |
| ブロック | キュー 0 が要求のキュー。要求の種類 `IN` 0、`OUT` 1、`FLUSH` 4、`GET_ID` 8。状態 `OK` 0、`IOERR` 1、`UNSUPP` 2。大きさは 512 バイトの区画で数える。`VIRTIO_BLK_F_FLUSH` は 9、`VIRTIO_BLK_F_CONFIG_WCE` は 11 | 同上の 5.2 |
| ブロックの持続 | 書き込みは、完了し、かつ (1) `FLUSH` を出す装置で `FLUSH` も `CONFIG_WCE` も交渉しなかった、(2) `CONFIG_WCE` を交渉し書き戻しが 0 だった、(3) 完了の後に `FLUSH` を出しそれが完了した、のどれかで「安定」になる。持続の記憶を持つ装置は、安定した書き込みを記憶に届けてから完了を返す。`FLUSH` を出さない装置は、完了の前に記憶に届けてもよいが、必須ではない（落ちたときの消失を防がない） | 同上の 5.2.6。装置は `FLUSH` を出すべき（SHOULD）とする 5.2.5.2 |
| 乱数 | キュー 0 が要求のキュー。装置が受け皿を乱数で埋める | 同上の 5.4 |
| PCI のホストの橋 | `pci-host-ecam-generic`。設定の空間の位置 = `bus << 20 \| device << 15 \| function << 12 \| register`（関数ごとに 4 KiB）。`ranges` は少なくとも事前読み出しなしのメモリの窓を持つ | [host-generic-pci のバインディングの文書](https://www.kernel.org/doc/Documentation/devicetree/bindings/pci/host-generic-pci.yaml)（2026-12-19。GPL-2.0 か BSD-2-Clause の文書） |
| QEMU の `virt` | PCIe、32 個の virtio-mmio、GICv3 では既定で ITS を MSI に使う。装置の場所はデバイスツリーから読む | [QEMU の virt の文書](https://www.qemu.org/docs/master/system/arm/virt.html)（2026-12-19） |
| QEMU のディスクのキャッシュ | `cache=unsafe` だけが客のフラッシュを無視する（`cache.no-flush=on`）。`writeback`（既定）・`none`・`writethrough`・`directsync` はフラッシュを守る | [QEMU の man ページの -drive](https://www.qemu.org/docs/master/system/qemu-manpage.html)（2026-12-19） |
| Virtualization.framework のディスク | 同期の方式：`full`（ディスクの中のキャッシュから持続の記憶まで届ける）、`fsync`（`fsync` と同じ、最善の努力）、`none`（同期しない） | [VZDiskImageSynchronizationMode](https://developer.apple.com/documentation/virtualization/vzdiskimagesynchronizationmode)（2026-12-19） |
| Virtualization.framework のコンソール | `VZVirtioConsoleDeviceSerialPortConfiguration` が virtio のコンソールを作る | [Apple の文書](https://developer.apple.com/documentation/virtualization/vzvirtioconsoledeviceserialportconfiguration)（2026-12-19） |
| Virtualization.framework の PCI の BAR が起動の前に割り当て済みか、INTx の写像、ITS の有無、コンソールが `MULTIPORT`・`EMERG_WRITE` を出すか、ブロックの装置のキューの大きさ | 公式の資料に記述がない | **未検証**（`vz-devicetree-poc`） |
| QEMU の `-kernel` で起動したとき BAR が未割り当てか、virtio の PCI の装置が既定で移行用の番号を出すか | 文書で確かめられなかった | **未検証**（`ci-qemu-parity-poc`） |

## 4. PCI

[ADR-0080](../decisions/0080-pci-enumeration-and-bar-assignment.md) で決めた。

### 4.1 列挙

- デバイスツリーの `pci-host-ecam-generic` のノードから、ECAM の窓（`reg`）、バスの範囲（`bus-range`、なければ 0〜255）、BAR の窓（`ranges`）、割り込みの写像（`interrupt-map`）を読む。
- ECAM の窓を装置の窓（[memory.md](memory.md)）に写し、バス × 装置 32 × 関数 8 を読む。ベンダーが `0xFFFF` なら空き。関数 0 の見出しの多機能のビットが 0 なら、関数 1〜7 を飛ばす。
- 見出しの型 1（橋）は S1 では記録だけして辿らない。2 つの場の virtio の装置はバス 0 にある前提で、違えば `vz-devicetree-poc` で直す。
- 1 つの装置ごとに、ベンダー、装置の番号、クラス、BAR の大きさ、割り込みのピン、能力の並びを、装置の表に写す。

### 4.2 BAR の割り当て

- BAR の大きさは、全部 1 を書いて読み直して知る（命令のレジスタの読み書きの有効を切ってから行う）。
- カーネルが、`ranges` の窓から、大きさの順（大きいものから）に、大きさの境に合わせて割り当てる。64 ビットの BAR は 64 ビットの窓があればそこから、なければ 32 ビットの窓から。I/O の BAR は割り当てない（virtio の現代の形は使わない）。
- 割り当てた後に、命令のレジスタのメモリの読み書きと、バスの主（DMA）を有効にする。
- 窓が足りなければ、その装置を使わず記録する。

### 4.3 割り込み

[ADR-0081](../decisions/0081-device-interrupts-intx-and-polling.md) で決めた。

- 装置の割り込みのピン（INTA〜INTD）と装置の番号から、`interrupt-map-mask` と `interrupt-map` を引いて、GICv3 の SPI の番号を得る。写像が見つからなければ、その装置を待ち合わせの方式で使う。
- INTx は複数の装置で共有されうる。1 つの SPI に付いた装置を順に呼び、各装置は virtio の ISR の状態を読んで自分の割り込みかを判断する（ISR は読むと消える）。
- 割り込みの処理は、使用済みの項目を集めて、待ち手を起こすだけにする。眠らない、メモリを割り当てない（ADR-0009）。
- MSI-X は S1 では使わない。Virtualization.framework に ITS があるかが分からず、2 つの場で同じ道筋にできないため。

## 5. virtio の共通の層

[ADR-0082](../decisions/0082-virtio-transport-and-virtqueue-validation.md) で決めた。

### 5.1 初期化と機能の交渉

PCI の能力の並びから、共通の設定、通知、ISR、装置の設定の 4 つを見つける。どれかが欠けたら、その装置を使わない。初期化は仕様の 8 つの手順のとおりに進める。

| 機能 | S1 の扱い | 理由 |
| --- | --- | --- |
| `VIRTIO_F_VERSION_1`（32） | 必須。出さなければ使わない | 古い形を扱わない |
| `VIRTIO_F_ACCESS_PLATFORM`（33） | 出されたら受ける | IOMMU はないので、物理の番地をそのまま渡す |
| `VIRTIO_F_RING_PACKED`（34） | 受けない | 分割のキューだけにする |
| `VIRTIO_F_INDIRECT_DESC`（28） | 受けない | 間接の表の検査を省く。S3 で性能の計測の後に考える |
| `VIRTIO_F_EVENT_IDX`（29） | 受けない | 通知の抑えは S3 |
| 装置ごとの機能 | 各ドライバの表（6 節） | — |

装置の状態は次のとおり。表を正とし、図はその要約である。

| 今の状態 | 出来事 | 次の状態 |
| --- | --- | --- |
| `Found` | 能力が揃った | `Negotiating` |
| `Found` | 能力が欠けた、BAR の窓が足りない | `Unusable` |
| `Negotiating` | `FEATURES_OK` が残った、キューの準備ができた | `Live`（`DRIVER_OK`） |
| `Negotiating` | `VERSION_1` がない、`FEATURES_OK` が消えた、必須の装置の機能がない | `Failed`（`FAILED` を立てる） |
| `Live` | 記述子の検査の違反、`DEVICE_NEEDS_RESET`、要求の時間の上限 | `Broken`（`FAILED` を立て、全部の待ち手に `EIO`） |
| `Live` | `poweroff` | `Stopped`（装置を初期化に戻す） |

```mermaid
stateDiagram-v2
    [*] --> Found: PCI の列挙
    Found --> Negotiating: 能力と BAR が揃った
    Found --> Unusable: 能力の欠け、窓の不足
    Negotiating --> Live: FEATURES_OK と キューの準備
    Negotiating --> Failed: VERSION_1 なし、FEATURES_OK が消えた
    Live --> Broken: 検査の違反、NEEDS_RESET、時間の上限
    Live --> Stopped: poweroff
    Unusable --> [*]
    Failed --> [*]
    Broken --> [*]
    Stopped --> [*]
```

S1 では、`Broken` から初期化をやり直して戻ることはしない。ブロックの装置が `Broken` になったら、ファイルシステムは読み書きのエラーを受け、[filesystem.md](filesystem.md) の決まりで読み出し専用にする。

### 5.2 仮想キュー

- キューの大きさは「装置が示す最大」と 256 の小さいほう。2 のべき乗でなければ、その装置を使わない（分割のキューは 2 のべき乗を求める）。
- 記述子の表、利用可能の輪、使用済みの輪は、物理的に続いたページを 1 回で割り当て、装置が止まるまで解放しない。番地は物理の番地をそのまま渡す（IOMMU はない）。VM の中の装置はキャッシュの一貫を保つ前提で、デバイスツリーの `dma-coherent` がない場合も同じに扱い、場の差の表に書く（[delivery.md](delivery.md)）。
- 出した要求ごとに、先頭の記述子の番号をキーにした「出した要求の表」に、記述子の数、受け皿の番地と長さ、待ち手を書く。
- 使用済みの輪を読んだら、次を確かめる（DT-DEV-001）：
  - 番号がキューの大きさより小さい
  - 番号が出した要求の表にある（2 回目の返却でない）
  - 書かれた長さが、装置が書ける受け皿の長さの和以下
  - 使用済みの輪の索引の進みが、出した要求の数を越えない
- 1 つでも違えば、その装置を `Broken` にし、記録する。上の層には `EIO` を返す。
- 装置が書く受け皿は、上の層のバッファを直接渡さず、ドライバの持つページを渡してから写す（S1）。写しを省くのは S3 で計測してから。

```mermaid
sequenceDiagram
    participant U as 上の層（ファイルシステム）
    participant D as ドライバ
    participant Q as 仮想キュー
    participant V as 装置（VM の監視者）
    participant I as 割り込みの入口
    U->>D: 読む（ブロック 1234）
    D->>Q: 記述子 3 つを組み、利用可能の輪に足す
    D->>V: 通知の番地に書く
    V->>Q: 読んで処理し、使用済みの輪に足す
    V->>I: INTx（SPI）
    I->>D: ISR を読み、使用済みの輪を集める
    D->>D: 番号・長さを出した要求の表と照らす
    D-->>U: 待ち手を起こす（中身を写して返す）
```

### 5.3 待ち合わせの方式

起動の段 7 から割り込みを許す段 8 までと、パニックの時は、割り込みを使わず、使用済みの輪の索引を回って待つ。待ち合わせの関数はロックを取らない形を持ち、パニックの時に使う（REQ-DEV-008）。待ちには回数の上限（コンソールの 1 文字につき 100 万回）を設け、越えたらその文字を捨てる。

## 6. ドライバ

### 6.1 コンソール（`virtio-console`）

| 項目 | S1 |
| --- | --- |
| 受ける機能 | `VIRTIO_CONSOLE_F_EMERG_WRITE`（出されたら）。`SIZE`・`MULTIPORT` は受けない |
| キュー | 0（受信）、1（送信）だけ |
| 送信 | 送信用のページの輪（16 KiB）に貯め、まとめて記述子にして出す。満杯なら書く側を眠らせる（割り込みの処理の中では捨てて数える） |
| 受信 | 受信のキューに 1 KiB の受け皿を 16 個置き、届いたバイトを行の規律に渡す（[terminals-and-shell.md](terminals-and-shell.md)） |
| パニックの時 | `EMERG_WRITE` があれば設定の欄に 1 文字ずつ書く。なければ、送信のキューの専用の記述子 1 つを、ロックを取らずに使い、待ち合わせで完了を待つ |
| 名前 | 最初のコンソールの装置を `hvc0` とし、`console=hvc0` で選ぶ |

### 6.2 ブロック（`virtio-blk`）

[ADR-0083](../decisions/0083-virtio-blk-flush-and-request-ordering.md) で決めた。

| 項目 | S1 |
| --- | --- |
| 受ける機能 | `VIRTIO_BLK_F_FLUSH`（9。ないなら読み出し専用）、`VIRTIO_BLK_F_RO`（あれば読み出し専用）、`VIRTIO_BLK_F_BLK_SIZE`（読むだけ）、`VIRTIO_BLK_F_SEG_MAX`・`SIZE_MAX`（上限に使う）。`CONFIG_WCE` は受けない |
| 要求 | 見出し 16 バイト（種類、予約、区画の番号）・中身・状態 1 バイトの 3 つの記述子 |
| 単位 | 上の層は 4 KiB のブロックで呼ぶ。区画の番号 = ブロックの番号 × 8 |
| 並列 | キューの大きさ 256 ÷ 3 で、同時に 85 個まで出す |
| 順序 | ドライバは要求の順序を約束しない（装置は順不同で完了を返してよい） |
| `flush()` | それより前に出した書き込みが全部完了するまで待ち、`FLUSH` を出して完了を待つ。返る前に失敗が 1 つでもあれば `EIO` |
| 状態 | `OK` は成功、`IOERR` は `EIO`、`UNSUPP` は `EOPNOTSUPP`。それ以外の値は装置の異常（`Broken`） |
| 時間の上限 | 1 つの要求につき 30 秒。越えたら装置を `Broken` にする |
| 範囲 | 区画の番号 + 長さが容量を越える要求は、出す前に `EINVAL` |

`flush()` の約束（REQ-DEV-006）は、装置の側の設定にも頼る。Virtualization.framework では、起動器がディスクの同期の方式を `full` にする。QEMU では、`cache=unsafe` を使わない。この 2 つは起動器と QEMU の設定の決まりとして [delivery.md](delivery.md) に書き、CI で設定のファイルを検査する。

### 6.3 乱数（`virtio-rng`）

- キュー 0 に 64 バイトの受け皿を出し、埋まったバイトを返す関数 `fill(buf)` を出す。装置がない、または `Broken` なら `ENODEV`。
- 乱数のプールへの混ぜ方、`getrandom` の待ちの規則は [security.md](security.md) で決める。

## 7. 例：4 KiB を書いてフラッシュする

QEMU の `virt` で、ファイルシステムがブロック 1234 に 4 KiB を書き、フラッシュする。番地は QEMU の現在の配置の例で、カーネルはデバイスツリーから読む。

1. 列挙：ECAM の窓が物理 `0x40_1000_0000`（例）。装置 `00:02.0` の設定の空間は、窓 + (0 << 20 \| 2 << 15 \| 0 << 12) = 窓 + `0x1_0000`。ベンダー `0x1AF4`、装置 `0x1042`（ブロック = `0x1040` + 2）。
2. BAR：BAR 4 が 16 KiB の 64 ビット。64 ビットの窓 `0x80_0000_0000` から割り当てる。能力の並びから、共通の設定（BAR 4 の 0）、ISR（`0x1000`）、装置の設定（`0x2000`）、通知（`0x3000`、`notify_off_multiplier` = 4）。
3. 割り込み：ピン INTA。`interrupt-map` を引いて SPI 4（INTID 36）を得る（例）。
4. 交渉：装置の機能に `VERSION_1`・`FLUSH`・`SEG_MAX` がある。ドライバは `VERSION_1 | FLUSH | SEG_MAX` を書き、`FEATURES_OK` を確かめる。キューの大きさ = min(装置の 256, 256) = 256。`DRIVER_OK`。
5. 書き込み：区画の番号 = 1234 × 8 = 9,872。記述子 0（見出し：`OUT` 1、区画 9,872、16 バイト、`NEXT`）、記述子 1（ドライバのページに写した中身、4,096 バイト、`NEXT`）、記述子 2（状態、1 バイト、`WRITE`）。利用可能の輪に 0 を足し、索引を 1 進め、通知の番地（BAR 4 + `0x3000` + `queue_notify_off` × 4）に 0 を書く。
6. 完了：装置が INTx を立てる。ISR は 1。使用済みの輪に（番号 0、長さ 1）。表の照合：番号 0 は出した要求にあり、長さ 1 ≦ 書ける受け皿 1 バイト。状態は `OK`。待ち手を起こす。
7. フラッシュ：ファイルシステムが `flush()` を呼ぶ。出している書き込みは 0 個なので、すぐ `FLUSH`（種類 4、区画 0、中身なし）を出す。完了の状態 `OK` で返る。ここで、ブロック 1234 の 4 KiB は、装置の約束する持続の記憶に届いている（3 節の持続の条件 (3)）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 装置がない（ルートのブロックがない） | 列挙で見つからない | ルートを上げられないと記録し、init を動かさずに止める | 起動器の設定を見直す |
| コンソールがない | 列挙で見つからない | 記録のリングに貯めたまま起動を続ける | QEMU の gdb でリングを読む |
| 能力が欠けた、BAR の窓が足りない | 4.2・5.1 | その装置を `Unusable` にして記録 | 場の差の表に足す |
| `FEATURES_OK` が消えた | 手順 6 | `FAILED` を立て、`Failed` | 交渉する機能を見直す |
| 使用済みの項目の番号・長さが合わない | 5.2 の照合 | `Broken`、`FAILED`、待ち手に `EIO`、記録 | ファジングの再現の試験を足す |
| `DEVICE_NEEDS_RESET` | 設定の変化の割り込み、状態の読み取り | `Broken` | S1 では初期化をやり直さない |
| 要求が 30 秒返らない | 時間の上限 | `Broken`、待ち手に `EIO` | [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) のディスクの手順 |
| `IOERR` | 状態のバイト | その要求に `EIO`。装置は `Live` のまま | ファイルシステムが読み出し専用にする |
| 割り込みが来ない（INTx の写像の誤り） | 要求の時間の上限、待ち合わせでは完了している | 記録に「割り込みなしで完了」を数える | 割り込みの写像を場の差の表と照らす |
| 割り込みの嵐 | [boot-and-platform.md](boot-and-platform.md) の 5.1 | INTID を無効にし、装置を待ち合わせの方式に落とす | 記録を見て直す |

## 9. 上限

| 項目 | 上限 | 理由 |
| --- | --- | --- |
| バスの数 | `bus-range` の範囲（S1 はバス 0 だけを辿る） | 橋を辿らない |
| 装置の数 | 32 | 装置の表を固定の大きさにする |
| キューの大きさ | 256 | メモリと検査の量 |
| 1 つの要求の記述子 | 3（ブロック）、1（コンソール、乱数） | 間接の表を使わない |
| ブロックの要求の中身 | 128 KiB（`SEG_MAX`・`SIZE_MAX` がそれより小さければそちら） | バッファキャッシュの書き戻しの単位 |
| ブロックの要求の時間 | 30 秒 | エミュレーションの遅さでも越えない値 |
| ディスクの容量 | 16 TiB（区画の番号は 64 ビットだが、ファイルシステムの上限 2^32 ブロックに合わせる） | [filesystem.md](filesystem.md) |
| コンソールの送信の輪 | 16 KiB | 満杯なら書く側が眠る |

## 10. セキュリティ

- VM の監視者（装置の側）は、S1 の脅威のモデルでは信用する側に置く。ただし、装置の応答の誤りでカーネルのメモリを壊さないよう、使用済みの項目の照合（REQ-DEV-004）は必ず行う。装置の側を信用しない（機密の VM）の扱いは [security.md](security.md) で決め、S1 の対象外を推奨する。
- 装置に渡すページは、カーネルのほかのデータと同じページに置かない。渡す前に 0 で埋めるか、渡す中身で全部を埋める。
- 装置が書いた受け皿から読む長さは、使用済みの項目の長さ（照合済み）までにする。
- 装置の設定の空間から読む値（容量、`SEG_MAX` など）は、上限で切ってから使う。

## 11. テスト

### 11.1 決定表

| ID | 何を | 主な行 |
| --- | --- | --- |
| DT-DEV-001 | 使用済みの項目の照合（5.2 節） | 番号の範囲 × 出した要求の表の有無 × 長さ × 索引の進み |
| DT-DEV-002 | 装置の状態（5.1 節の表） | 全 6 行。表にない遷移を起こさない |
| DT-DEV-003 | 機能の交渉（5.1 節と 6 節の表） | 装置が出す機能の組 × ドライバの受け方 × 結果（`Live`・`Failed`・読み出し専用） |
| DT-DEV-004 | ブロックの要求の状態のバイト | `OK`・`IOERR`・`UNSUPP`・それ以外 × 返すエラー |

### 11.2 性質

| ID | 性質 |
| --- | --- |
| PROP-DEV-001 | 装置がどんな使用済みの項目を返しても、ドライバはパニックせず、出した要求の受け皿の外を読み書きしない（ホストの真似の装置とファジング） |
| PROP-DEV-002 | 1 つの要求は、ちょうど 1 回だけ完了する（成功か `EIO`）。待ち手が永久に残らない |
| PROP-DEV-003 | `flush()` が `Ok` を返したとき、それより前に `Ok` で完了した書き込みは、真似の装置の「持続」の像に全部入っている |
| PROP-DEV-004 | 装置に渡したページは、その要求が完了するか装置が `Broken` になるまで、解放されない |

### 11.3 試験の形

- 仮想キューの組み立てと照合は、ハードウェアに依存しない crate に置き、ホストの「真似の装置」（順不同の完了、壊れた番号、長すぎる長さ、2 回の返却、返さない）で試験する。真似の装置の振る舞いは virtio の仕様の文から作り、ドライバの実装から作らない。
- 真似の装置のブロックは、「揮発」と「持続」の 2 つの像を持ち、`FLUSH` の完了で揮発の完了した書き込みを持続に移す。電源断の注入（[conformance-and-testing.md](conformance-and-testing.md)）は持続の像を使う。
- VM の試験：装置なし・コンソールなし・読み出し専用のディスク・`FLUSH` を出さないディスク（QEMU の装置の性質で切る）で起動し、決めた振る舞いになることを確かめる。

## 12. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E1-S1 `vz-devicetree-poc` | 3 節の未検証の項目（BAR、INTx の写像、ITS、コンソールの機能、キューの大きさ）を書き出す | REQ-DEV-001 |
| E1-S3 `ci-qemu-parity-poc` | QEMU の BAR の状態、移行用の番号、`disable-legacy` の設定を確かめる | REQ-DEV-001・003 |
| E6-S1 PCI の列挙 | 4 節 | REQ-DEV-001・005 |
| E6-S2 virtio の共通の部分 | 5 節、真似の装置 | REQ-DEV-002〜004・009、DT-DEV-001〜003、PROP-DEV-001・002・004 |
| E6-S3 コンソール | 6.1 節、待ち合わせとパニックの道筋 | REQ-DEV-008 |
| E6-S4 ブロックと乱数 | 6.2・6.3 節 | REQ-DEV-006・007・010、DT-DEV-004、PROP-DEV-003 |

## 13. 未解決の問い

- Virtualization.framework の PCI の装置が、起動の前に BAR を割り当て済みか。割り当て済みなら、カーネルが割り当て直してよいか（VM の監視者が前提にする番地と食い違わないか）。`vz-devicetree-poc` で確かめ、ADR-0080 を直す。
- INTx の写像が 2 つの場のデバイスツリーにあるか。どちらかになければ、MSI-X（ITS）か待ち合わせの方式が要る。待ち合わせの方式だけで NFR-007 を満たせるかを計測する。
- Virtualization.framework のブロックの装置が `VIRTIO_BLK_F_FLUSH` を出すか。出さなければ、ADR-0083 では読み出し専用になり、S1 が成り立たない。その場合は `CONFIG_WCE` の書き通しの方式を代わりに使うかを決める。[filesystem.md](filesystem.md) の 3 節は「ない場は、書き込みの完了を安定とみなすしかない」としていて、この文書（読み出し専用にする）と食い違う。virtio の 5.2.6 では、`FLUSH` を出さない装置の完了は持続を約束しない。どちらに合わせるかを Dev（テックリード）が決める。
- 起動器のディスクの同期の方式を `full` に固定すると、NFR-007（100 MB/s）を満たせるか。`fs-journal-poc` と合わせて計測する。

## 14. quality.md・runbooks・data-model への項目

- quality.md の 2.2.2：PROP-DEV-001〜004、DT-DEV-001〜004 を足す。
- quality.md の 2.4：真似の装置は仕様の文から作り、ドライバの実装から作らない、を足す。
- quality.md の 5 節の E6：装置なし・コンソールなし・`FLUSH` なしのディスクでの起動、真似の装置のファジングを足す。
- runbooks/kernel-panic-triage.md：装置が `Broken` になった記録（装置、照合の違反の種類、番号、長さ）の読み方を足す。
- runbooks/disaster-recovery.md：ブロックの要求の時間の上限と `IOERR` のときの確認（起動器のディスクの同期の方式、ホストのディスクの空き）を足す。
- runbooks/deploy-and-rollback.md：リリースの前に、`targets/vz.toml` のディスクの同期の方式が `full`、`targets/qemu.toml` が `cache=unsafe` でないことを確かめる項目を足す。
- data-model：装置の表（PCI の位置、ベンダー、装置の番号、BAR、SPI、状態）、仮想キューの「出した要求の表」、ブロックの要求の見出しの形（16 バイト）。
