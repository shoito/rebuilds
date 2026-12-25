# Boot and Platform: UNIX 系 OS

起動と、ハードウェアに近い土台を扱う。イメージのヘッダー、EL の確認と EL1 への降り方、最初の MMU、カーネルの高いアドレスへの移動、デバイスツリーの解析と検査、物理メモリの地図の受け渡し、GICv3、汎用タイマー、PSCI でのセカンダリコアの起動、電源の切断と再起動、起動時間を測るマーカーを決める。全体像は [README.md](README.md) にある。

前提となる決定は次のとおり。

- カーネルを Linux の arm64 のイメージの形にし、`VZLinuxBootLoader` と QEMU の `-kernel` で起動する。x0 のデバイスツリーだけを信じる（[ADR-0002](../decisions/0002-boot-via-linux-arm64-image-protocol.md)）
- 装置は PCI の上の virtio に限り、デバイスツリーの `compatible` で見つける。UART を使わない（[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）
- 同じイメージを Virtualization.framework と QEMU の `virt` で動かし、場の名前で分岐しない（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）
- 4 KiB の粒度、上位をカーネル・下位をユーザー、ダイレクトマップは `0xffff_0000_0000_0000` から（[ADR-0006](../decisions/0006-virtual-memory-layout-and-cow.md)）
- 時間の割り当ては 10 ms（[ADR-0007](../decisions/0007-process-model-and-scheduler.md)）
- ランチャーは電源の切断を終了コードに変換し、時間の上限で 124 を返す（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0020](../decisions/0020-early-boot-el-and-first-mmu.md) | EL2 で来たら VHE を使わずに EL1 へ降りる。最初の MMU は 4 KiB の粒度・48 ビットのアドレスで、2 MiB のブロックだけを使う。カーネルのイメージを `0xffff_ffff_8000_0000` に置き、MMU を有効にする前のコードはアドレスによらないアセンブリに限る |
| [0021](../decisions/0021-devicetree-parsing-and-limits.md) | デバイスツリーは、ハードウェアに依存しない crate で、コピーせずに読む。大きさ 2 MiB・深さ 32・ノード 4,096 などの上限を超えたら起動を止めて記録する。必須のノードが欠けたら止め、知らないノードは無視する |
| [0022](../decisions/0022-gicv3-and-timer-setup.md) | GICv3 はシステムレジスタで扱い、非セキュアの Group 1 だけを使う。タイマーは EL1 の仮想タイマーを、コアごとに 1 回ずつ設定する形で使う。設定する時刻は「時間の割り当ての終わり」と「最も早い時刻の待ち」の早いほう。割り込み番号はデバイスツリーから読む |
| [0023](../decisions/0023-secondary-cpu-bringup-and-power-off.md) | セカンダリコアは PSCI の `CPU_ON` で 1 つずつ起こし、1 つにつき 500 ms 待つ。来ないコアは外して起動を続ける。電源の切断は `SYSTEM_OFF` だけにし、戻ってきたら記録して `wfi` で止まる |

## 1. 範囲

- 扱う：
  - イメージのヘッダー（64 バイト）とリンクの配置
  - 入口のレジスタの検査、EL の確認と EL1 への降り方
  - 起動用ページテーブル、MMU とキャッシュの有効化、カーネルの高いアドレスへの移動
  - デバイスツリーの解析の crate、検査、上限
  - 物理メモリの地図（使える範囲と予約の範囲）を memory の領域へ渡す形
  - 起動引数（`bootargs`）の解析
  - 例外のベクタの置き場所と、例外の種類ごとの振り分けの入口
  - GICv3 の分配器と再分配器の設定、CPU のインターフェース、コア間の割り込み（SGI）の送り方
  - 汎用タイマー（EL1 の仮想タイマー）と時刻の元
  - PSCI の呼び方、セカンダリコアの起動、電源の切断と再起動
  - 起動の段階の順序、起動時間を測るマーカー（予算そのものは [capacity.md](capacity.md)）
- 扱わない：
  - ページの割り当て、ダイレクトマップの作り直し、ユーザー空間（[memory.md](memory.md)）
  - PCI の列挙、virtio、割り込み番号の装置への割り当て（[devices-and-drivers.md](devices-and-drivers.md)）
  - コアごとの情報の中身、ロック、他のコアの TLB の消去（[concurrency-and-smp.md](concurrency-and-smp.md)）
  - システムコールの入口の処理（[syscalls-and-abi.md](syscalls-and-abi.md)）。ここは例外のベクタから振り分ける所までを決める
  - ログのリングバッファとパニックの記録（[observability.md](observability.md)）。ここは起動の各段階が記録に書く印を決める
  - 入力の検査の脅威モデル（[security.md](security.md)）
  - イメージのビルドとリンク、2 つの場の差の表（[delivery.md](delivery.md)）

## 2. 要件

| ID | 要件 | NFR・intent |
| --- | --- | --- |
| REQ-BOOT-001 | イメージの先頭 64 バイトは、Linux の arm64 のヘッダーの形式（マジックナンバー `0x644d5241`、リトルエンディアン、4 KiB のページ、置き場所を問わない）にする | ADR-0002 |
| REQ-BOOT-002 | x0 の値が 8 バイトの境界でない、デバイスツリーのマジックナンバーが合わない、x1〜x3 が 0 でない場合は、起動を止めてログのリングバッファに理由を残す | 守るべき振る舞い（壊れた入力でパニックしない） |
| REQ-BOOT-003 | EL2 で来ても EL1 で来ても、同じ状態（EL1、割り込みを止めた状態、仮想タイマーを EL1 から使える）でカーネルの本体に入る | quality.md 2.2.1 |
| REQ-BOOT-004 | MMU を有効にする前に走るコードは、アドレスによらない命令（PC からの相対）だけで書き、イメージがどの 2 MiB の境界に置かれても動く | ADR-0002、ADR-0004 |
| REQ-BOOT-005 | デバイスツリーの解析は、どの入力（壊れた・切れた・循環する・大きすぎる）でもパニックせず、エラーの種類を返す | 守るべき振る舞い、NFR-005 |
| REQ-BOOT-006 | メモリの地図は、`/memory` の `reg` から、カーネルのイメージ、デバイスツリー、`/memreserve/`、`/reserved-memory` の範囲を引いたものにする。予約の範囲を 1 バイトもページの割り当てに渡さない | ADR-0006 |
| REQ-BOOT-007 | 装置のアドレス・割り込み番号・タイマーの周波数をカーネルの中に決め打ちしない。すべてデバイスツリーかシステムレジスタから読む | ADR-0003、ADR-0004 |
| REQ-BOOT-008 | タイマーの割り込みは、設定した時刻より前に来ない。時間の割り当て（10 ms）の終わりに来る（遅れの許す幅は場ごとに決める） | ADR-0007 |
| REQ-BOOT-009 | デバイスツリーにある CPU は、PSCI ですべて起こす。起きないコアがあっても、プライマリコアは起動を続け、起きたコア数と起きなかった理由を記録する | quality.md 2.2.1（セカンダリコアがすべて参加する） |
| REQ-BOOT-010 | 試験の終わりと `poweroff` で、PSCI の `SYSTEM_OFF` を呼び、ランチャーが VM の停止を受け取る | ADR-0012 |
| REQ-BOOT-011 | 起動の各段階の始まりと終わりを、時刻付きでログのリングバッファに書く。起動時間の内訳を記録から出せる | NFR-001、NFR-011 |
| REQ-BOOT-012 | ランチャーの開始からシェルのプロンプトまで p95 2 秒（Virtualization.framework、4 コア、512 MiB） | NFR-001 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。GPL のコードは読んでいない（[intent.md](../intent.md) の L2）。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| イメージのヘッダー | 64 バイト。`code0`・`code1`（各 4 バイト）、`text_offset`（8）、`image_size`（8）、`flags`（8）、予約 3 つ（各 8）、`magic` = `0x644d5241`（`ARM\x64`、4）、予約（4。PE のヘッダーの位置）。`flags` のビット 0 はエンディアン、ビット 1〜2 はページの大きさ（1 = 4 KiB）、ビット 3 は置き場所（1 = 48 ビットの範囲のどこでも） | [Booting AArch64 Linux](https://kernel.org/doc/html/v6.16/arch/arm64/booting.html)（2026-12-19） |
| 置き場所 | 2 MiB の境界のアドレス + `text_offset` に置く。イメージの先頭から `image_size` バイトを空ける | 同上 |
| 入口の状態 | x0 = デバイスツリーの物理アドレス、x1〜x3 = 0。DAIF をすべて止める。非セキュアの EL2（推奨）か EL1。MMU は切れている。命令のキャッシュは有効でもよいが、イメージの範囲は一貫の点まで掃除してある | 同上 |
| デバイスツリーの置き場所 | 8 バイトの境界、2 MiB 以下 | 同上 |
| セカンダリコア | `spin-table` か PSCI。PSCI では、デバイスツリーに `psci` のノードがあり、カーネルが `CPU_ON` で起こす。セカンダリコアの x0〜x3 は 0 | 同上 |
| タイマー | `CNTFRQ` に周波数が入っている。`CNTVOFF` はすべてのコアで同じ。EL1 で来る場合、`CNTHCTL_EL2.EL1PCTEN` が立っている | 同上 |
| GICv3 | EL1 で来る場合、`ICC_SRE_EL2.Enable` と `ICC_SRE_EL2.SRE` が 1。デバイスツリーが GICv3 を記述する | 同上 |
| デバイスツリーの構造 | ヘッダーは 10 個の 32 ビットの値（ビッグエンディアン）。マジックナンバー `0xd00dfeed`、形式のバージョン 17、互換の最小 16。予約の区画は 8 バイトの境界、構造の区画は 4 バイトの境界。区切りの値は `BEGIN_NODE` 1、`END_NODE` 2、`PROP` 3、`NOP` 4、`END` 9 | [Devicetree Specification（最新 v0.4）の 5 章](https://devicetree-specification.readthedocs.io/en/latest/chapter5-flattened-format.html)、[リリースの一覧](https://github.com/devicetree-org/devicetree-specification/releases)（2026-12-19） |
| タイマーのノード | `compatible` は `arm,armv8-timer`。`interrupts` は、セキュアの物理、非セキュアの物理、仮想、EL2 の物理、EL2 の仮想の順。`clock-frequency` は壊れたファームウェアの回避にだけ使う | [arm,arch_timer のバインディングの文書](https://www.kernel.org/doc/Documentation/devicetree/bindings/timer/arm,arch_timer.yaml)（2026-12-19。GPL-2.0 で配る文書。コードではない） |
| GICv3 の INTID | SGI 0〜15（コアごと）、PPI 16〜31（コアごと）、SPI 32〜1019、特別な番号 1020〜1023、LPI 8192 から | [GICv3 and GICv4 Software Overview（Arm DAI 0492B）](https://documentation-service.arm.com/static/5f1068720daa596235e7f6ef)（2026-12-19） |
| GICv3 の CPU のインターフェース | 優先度マスク `ICC_PMR_EL1`、Group 1 の有効化 `ICC_IGRPEN1_EL1`、受け取り `ICC_IAR1_EL1`、終わり `ICC_EOIR1_EL1`、SGI の送信 `ICC_SGI1R_EL1` | 同上 |
| PSCI の関数の番号 | `PSCI_VERSION` `0x8400_0000`、`CPU_ON` `0x8400_0003`（SMC32）・`0xC400_0003`（SMC64）、`SYSTEM_OFF` `0x8400_0008`、`SYSTEM_RESET` `0x8400_0009`、`PSCI_FEATURES` `0x8400_000A`（PSCI 1.0 から） | [Arm DEN 0022C（PSCI）](https://documentation-service.arm.com/static/5f905b78f86e16515cdc1fca)（2026-12-19。最新のバージョンは [Arm の文書のページ](https://support.arm.com/documentation/den0022/latest/) で、本文は未確認） |
| PSCI の戻り値 | `SUCCESS` 0、`NOT_SUPPORTED` -1、`INVALID_PARAMETERS` -2、`DENIED` -3、`ALREADY_ON` -4、`ON_PENDING` -5、`INTERNAL_FAILURE` -6 など。`CPU_ON` は非同期で、入口のアドレスは呼ぶ側から見た物理アドレス。文脈の値（context id）は起きたコアに渡される | 同上 |
| QEMU の `virt` | RAM は `0x4000_0000` から。固定のアドレスは RAM とフラッシュの 2 つだけで、ほかの装置の場所はデバイスツリーから読む。Linux の形のイメージでは x0 にデバイスツリーのアドレスを渡す。`gic-version=3` は 512 CPU まで | [QEMU の virt の文書](https://www.qemu.org/docs/master/system/arm/virt.html)（2026-12-19） |
| Virtualization.framework | `VZLinuxBootLoader` は Linux のカーネルを読み込み、起動引数を渡せる。`VZGenericPlatformConfiguration` との組み合わせでだけ有効。`guestDidStop` で、ゲストが VM を止めたことを通知する | [VZLinuxBootLoader](https://developer.apple.com/documentation/virtualization/vzlinuxbootloader)、[guestDidStop](https://developer.apple.com/documentation/virtualization/vzvirtualmachinedelegate/guestdidstop(_:))（2026-12-19） |
| Virtualization.framework の VM の中身 | GICv3、PSCI は HVC、仮想タイマーの INTID 27、RAM は `0x7000_0000` から、PL031 と PL061 がある、シリアルがない | [nextbsd-kernel PR #72](https://github.com/nextbsd/nextbsd-kernel/pull/72)（第三者の報告。**未検証**。`vz-devicetree-poc` で確認する） |
| Virtualization.framework が入れる EL、`CNTFRQ` の値、MMU とキャッシュの状態、デバイスツリーの置き場所 | 公式資料に記述がない | **未検証**（`vz-devicetree-poc`） |
| QEMU の `CNTFRQ` の値 | CPU の型と QEMU のバージョンで違うとの説明がある | **未検証**（`ci-qemu-parity-poc`） |
| ESR_EL1 の例外の種類（EC） | ビット 31:26。SVC（AArch64）`0x15`、下の EL からの命令のアボート `0x20`、同じ EL `0x21`、下の EL からのデータのアボート `0x24`、同じ EL `0x25` | Arm のシステムレジスタの文書（DDI 0601）の値。公式のページでの照合は**未検証**（第三者のコピーでだけ確認） |

## 4. 起動の段階

### 4.1 段の順序

起動は 1 本の決まった順に進む。各段階は、前の段階が終わったことだけを前提にする。段階の番号は記録の印（`boot.stage=N`）に使う。

| 段階 | 名前 | MMU | 主にすること | 失敗したとき |
| --- | --- | --- | --- | --- |
| 0 | 入口 | 切 | x0〜x3 の保存、DAIF の確認、BSS を 0 で埋める | 記録だけ残して `wfe` で止まる（コンソールはまだない） |
| 1 | EL の確認 | 切 | `CurrentEL` を読み、EL2 なら EL1 へ降りる（4.2） | EL3 か EL0 なら止まる |
| 2 | 最初の MMU | 切→入 | 起動用ページテーブルを作り、MMU とキャッシュを有効にする（4.3） | 止まる |
| 3 | 高いアドレスへ | 入 | `0xffff_ffff_8000_0000` の側へ飛び、スタックを高いアドレスに替える。例外のベクタ（`VBAR_EL1`）を置く | — |
| 4 | デバイスツリー | 入 | ヘッダーと上限の検査、メモリの地図、必須のノード（4.4） | 止まる（理由を記録） |
| 5 | 物理メモリ | 入 | メモリの地図を memory の領域へ渡し、ダイレクトマップを作る | 止まる |
| 6 | 記録の出力の準備 | 入 | ログのリングバッファの読み手を準備する（コンソールはまだ） | — |
| 7 | 装置の列挙 | 入 | PCI の列挙、virtio のコンソールをポーリング方式で使い始め、それまでの記録を流す | コンソールがなければログのリングバッファにためたまま続ける |
| 8 | 割り込みとタイマー | 入 | GICv3 と仮想タイマー（5 節）、割り込みを許す | 止まる |
| 9 | ファイルシステム | 入 | ルートの装置の再生と整合性検査（[filesystem.md](filesystem.md)） | 読み出し専用でマウントする |
| 10 | セカンダリコア | 入 | PSCI の `CPU_ON`（6 節） | 起きたコアだけで続ける |
| 11 | init | 入 | 最初のプロセスを作り、`/sbin/init` を exec する（[processes-and-scheduling.md](processes-and-scheduling.md)） | 止まる（理由を記録） |

段 0〜3 は `arch` の crate のアセンブリと、`unsafe` を閉じ込めた最小の Rust で書く。段 4 の解析は、ハードウェアに依存しない crate（ADR-0021）で、ホストで試験する。

### 4.2 EL の確認と EL1 への降り方

[ADR-0020](../decisions/0020-early-boot-el-and-first-mmu.md) で決めた。EL2 で来たときは、次を設定してから `eret` で EL1 に降りる。VHE（EL2 でカーネルを動かす方式）は使わない。

| レジスタ | 設定 | 理由 |
| --- | --- | --- |
| `HCR_EL2` | `RW` = 1（EL1 は AArch64）、ほかは 0 | 仮想化の罠を張らない |
| `CNTHCTL_EL2` | `EL1PCTEN` = 1、`EL1PCEN` = 1 | EL1 から物理のカウンターとタイマーを読める |
| `CNTVOFF_EL2` | 0 | すべてのコアで同じ値にする（起動の規約） |
| `ICC_SRE_EL2` | `Enable` = 1、`SRE` = 1 | EL1 から GICv3 のシステムレジスタを使う |
| `SCTLR_EL1` | 既知の値（MMU 切、キャッシュ切、リトルエンディアン） | EL1 の状態を 1 つに決める |
| `SPSR_EL2` | EL1h、DAIF をすべて止める | 割り込みを止めたまま降りる |
| `ELR_EL2` | 段 2 の入口のアドレス | — |

EL1 で来たときは、`ICC_SRE_EL1.SRE` を読み、1 でなければ GICv3 を使えないとして止める。EL1 で来た場合の `CNTHCTL_EL2` の設定は、起動の規約が呼ぶ側に求めている。

```mermaid
stateDiagram-v2
    [*] --> Entry: ランチャーがイメージに飛ぶ
    Entry --> CheckRegs: x0 から x3 を保存
    CheckRegs --> Halted: x0 が 8 の倍数でない、x1 から x3 が 0 でない
    CheckRegs --> AtEL2: CurrentEL = 2
    CheckRegs --> AtEL1: CurrentEL = 1
    CheckRegs --> Halted: CurrentEL = 3
    AtEL2 --> AtEL1: HCR_EL2 などを設定して eret
    AtEL1 --> MmuOn: 起動用ページテーブルで MMU を有効にする
    AtEL1 --> Halted: ICC_SRE_EL1.SRE が 0
    MmuOn --> HighHalf: 高いアドレスへ飛ぶ
    HighHalf --> [*]
    Halted --> [*]
```

### 4.3 最初の MMU とカーネルの配置

[ADR-0020](../decisions/0020-early-boot-el-and-first-mmu.md) で決めた。

| 範囲 | 仮想アドレス | 中身 | 作る時 |
| --- | --- | --- | --- |
| 起動用の恒等マッピング | イメージの物理アドレスと同じ（TTBR0） | イメージを含む 2 MiB のブロック。段 3 の後は使わない | 段 2 |
| カーネルのイメージ | `0xffff_ffff_8000_0000` から（TTBR1） | `.text`（読み出しと実行）、`.rodata`（読み出し）、`.data`・`.bss`（読み書き、実行不可） | 段 2 は 2 MiB のブロックで一括、段 5 で権限ごとの 4 KiB に作り直す |
| ダイレクトマップ | `0xffff_0000_0000_0000` + 物理アドレス（TTBR1） | 使えるメモリの全体（読み書き、実行不可） | 段 5（[memory.md](memory.md)） |
| 装置のウィンドウ | `0xffff_7800_0000_0000` から（[memory.md](memory.md)） | PCI の ECAM と BAR、GICv3 の分配器と再分配器 | 段 7・段 8 |

- アドレスは 48 ビット（`T0SZ` = `T1SZ` = 16）、粒度は 4 KiB。起動用の表は `.bss` に静的に置く（L0 を 2 つ、L1 を 2 つ、L2 を 2 つ）。
- `MAIR_EL1` は、属性の番号 0 を装置（`Device-nGnRE`。[memory.md](memory.md) の装置のウィンドウと同じ）、1 を通常のメモリ（書き戻しのキャッシュ）、2 をキャッシュなしの通常のメモリにする。
- 段 2 では W^X を守らない（2 MiB で一括に読み書き実行）。段 5 で権限を分けた表に替え、そこから先は W^X を守る（[security.md](security.md)）。段 2〜5 の間は、ユーザーコードも外からの入力の実行もない。
- イメージは、リンクのアドレスを高いアドレスに固定し、MMU を有効にする前のコードは `adr`・`adrp` の相対のアドレスだけを使う。再配置の表（PIE）は持たない。

### 4.4 デバイスツリーの解析

[ADR-0021](../decisions/0021-devicetree-parsing-and-limits.md) で決めた。デバイスツリーはコピーせずに、置かれた場所のまま読む。解析の前に、その範囲（最大 2 MiB）をダイレクトマップの外の読み出し専用ウィンドウとしてコピーする。

必須のノードと、読む性質：

| ノード | 読む性質 | 欠けたとき |
| --- | --- | --- |
| `/` | `#address-cells`、`#size-cells` | 止める |
| `/memory@...` | `device_type = "memory"`、`reg` | 止める |
| `/cpus/cpu@...` | `reg`（MPIDR の値）、`enable-method`（`psci` のみ受ける） | 止める（1 つもないとき）。`psci` 以外のコアは外す |
| `/psci` | `compatible`（`arm,psci-1.0`・`arm,psci-0.2`）、`method`（`hvc`・`smc`） | セカンダリコアを起こさず、電源の切断もできないと記録して続ける |
| `/intc`（`arm,gic-v3`） | `reg`（分配器、再分配器の範囲）、`#interrupt-cells` | 止める |
| `/timer`（`arm,armv8-timer`） | `interrupts`（3 番目の仮想タイマーを使う） | 止める |
| PCI のホストブリッジ（`pci-host-ecam-generic`） | `reg`、`ranges`、`bus-range`、`interrupt-map`、`interrupt-map-mask` | 装置なしで続け、記録する（[devices-and-drivers.md](devices-and-drivers.md)） |
| `/chosen` | `bootargs`、`stdout-path` | 引数なしとして続ける |
| `/reserved-memory`、`/memreserve/` | `reg`、`no-map` | なしとして続ける |

知らないノードと性質は読まずに飛ばす。`compatible` の比較は完全一致で、部分一致を使わない。

起動引数（`bootargs`）の規則：

| 引数 | 値 | 使う所 |
| --- | --- | --- |
| `console=` | `hvc0`（virtio のコンソールの最初のポート） | [devices-and-drivers.md](devices-and-drivers.md) |
| `root=` | `vda`（最初の virtio-blk） | [filesystem.md](filesystem.md) |
| `loglevel=` | 0〜7 | [observability.md](observability.md) |
| `init=` | 絶対のパス、`PATH_MAX` 以下 | [processes-and-scheduling.md](processes-and-scheduling.md) |
| `test=` | 試験の名前（`[a-z0-9_-]` で 64 字以下） | [conformance-and-testing.md](conformance-and-testing.md) |
| `maxcpus=` | 1〜8（`MAX_CPUS`）。8 を超える値は 8 として扱い、記録する | 6 節 |

- 全体で 1,024 バイト以下、引数は 32 個以下、印字できる ASCII だけ。超えたら引数をすべて捨て、既定で起動して記録する。
- 知らない引数は無視して記録する（ADR-0002）。同じ引数が 2 回あれば後のものを使う。

## 5. 割り込みとタイマー

[ADR-0022](../decisions/0022-gicv3-and-timer-setup.md) で決めた。

### 5.1 GICv3

- 分配器（GICD）のアドレスと、再分配器（GICR）の範囲はデバイスツリーの `reg` から読む。再分配器は、範囲を 128 KiB ずつ（RD と SGI の 2 つの 64 KiB の枠）進み、`GICR_TYPER` の親和性の値が自分の MPIDR と合うものを、そのコアのものにする。
- 割り込みはすべて、非セキュアの Group 1 にする。優先度は 3 段だけを使う：コア間の割り込み（SGI）`0x80`、タイマー `0x90`、装置（SPI）`0xa0`。`ICC_PMR_EL1` は `0xf0`。
- SPI はすべてをプライマリコアに向ける（S1）。装置の割り込みの分散は S3 で、計測してから決める。
- 割り込みの入口は 1 つ（`ICC_IAR1_EL1` を読み、INTID で振り分け、`ICC_EOIR1_EL1` で終える）。1020〜1023 は読み捨てる。表にない INTID は、数えて記録し、無効にする。
- 割り込み処理の中で眠らない（ADR-0009）。装置の処理は、割り込みでは完了フラグを付けて待機側を起こすだけにする。

### 5.2 汎用タイマー

- EL1 の仮想タイマー（`CNTV_CTL_EL0`、`CNTV_CVAL_EL0`）を使う。INTID は `/timer` の 3 番目の `interrupts`（PPI）。
- 周波数は `CNTFRQ_EL0` を読む。0 なら止める。デバイスツリーの `clock-frequency` は使わない。
- タイマーはコアごとに 1 回ずつ設定する（一定の周期では回さない）。設定する時刻は「現在のプロセスを走らせ始めた時刻 + `CNTFRQ_EL0` / 100（10 ms）」と、時刻の待ちの一覧（`nanosleep`、`alarm`。[processes-and-scheduling.md](processes-and-scheduling.md)）の最も早い時刻の、早いほう。時間の割り当ての決め方は [processes-and-scheduling.md](processes-and-scheduling.md) の 4.3 節を正とし、ここはその仕掛けのツールを出す。
- 割り込みが来たら、時間の割り当ての終わりなら `need_resched` を立て、時刻の待ちの期限なら待機側を起こし、次の時刻を設定し直す。設定した時刻と実際に来た時刻の差（遅れ）を数える。
- 単調な時刻（`CLOCK_MONOTONIC`）は `CNTVCT_EL0` から作る。実時間（`CLOCK_REALTIME`）の元は S1 では起動の時刻 0 とし、起動引数か RTC（PL031）で合わせるかは [syscalls-and-abi.md](syscalls-and-abi.md) と合わせて決める（10 節）。

```mermaid
sequenceDiagram
    participant T as 仮想タイマー
    participant G as GICv3
    participant C as コア（割り込みの入口）
    participant S as スケジューラ
    T->>G: CVAL に達した（PPI 27）
    G->>C: IRQ
    C->>G: ICC_IAR1_EL1 を読む（INTID 27）
    C->>S: 時間の割り当ての終わりなら need_resched を立てる
    C->>T: 次の時刻（割り当ての終わりと時刻の待ちの早いほう）を CVAL に設定する
    C->>G: ICC_EOIR1_EL1 に 27 を書く
    C->>S: 例外から戻る前に、印があれば切り替える
```

## 6. セカンダリコアと電源

[ADR-0023](../decisions/0023-secondary-cpu-bringup-and-power-off.md) で決めた。

### 6.1 セカンダリコアの起動

- PSCI の呼び方（`hvc` か `smc`）はデバイスツリーの `method` で決める。最初に `PSCI_VERSION` を呼び、0.2 より古ければセカンダリコアを起こさない。
- セカンダリコアは、デバイスツリーの順に 1 つずつ、`CPU_ON`（`0xC400_0003`）で起こす。引数は、相手の MPIDR、入口の物理アドレス（`secondary_entry`）、文脈の値（そのコアの `PerCpu` の物理アドレス。`PerCpu` とブートのスタック 16 KiB は [concurrency-and-smp.md](concurrency-and-smp.md) の 4.1・4.2 節で決める。開始許可フラグをここに追加する）。
- 起きたコアは、段 1〜3 を自分で通り（EL の確認、プライマリコアが作った表で MMU を有効にする）、自分の再分配器とタイマーを設定し、準備完了フラグをアトミックな書き込みで立てる。
- プライマリコアは、1 つのコアにつき 500 ms、印を待つ。来なければ、そのコアを使わないコアとして記録し、次へ進む。`ALREADY_ON` が返ったら、使わないコアとして記録する（ランチャーが先に起こしたコアを、知らない状態で使わない）。
- コアごとの情報、待ち行列への参加は [concurrency-and-smp.md](concurrency-and-smp.md) で決める。

```mermaid
sequenceDiagram
    participant P as プライマリコア
    participant F as PSCI（VM の監視者）
    participant S as セカンダリコア 1
    P->>P: PerCpu とブートのスタックを用意し、掃除する
    P->>F: CPU_ON（MPIDR=1、secondary_entry、情報のアドレス）
    F-->>P: SUCCESS
    F->>S: secondary_entry から EL1 か EL2 で動かす（x0 = 情報のアドレス）
    S->>S: EL の確認、MMU の有効化、高いアドレスへ
    S->>S: 再分配器、仮想タイマー、VBAR_EL1
    S->>P: 準備完了フラグを立てる
    P->>P: 500 ms 以内に印を見た。次のコアへ
    Note over P,S: 500 ms を越えたら、そのコアを外して記録し、次へ進む
```

コアの状態は次のとおり。表を正とし、図はその要約である。

| 現在の状態 | イベント | 次の状態 | 記録 |
| --- | --- | --- | --- |
| `Listed` | `CPU_ON` が `SUCCESS` | `Starting` | — |
| `Listed` | `CPU_ON` がそれ以外 | `Excluded` | 戻り値 |
| `Listed` | `maxcpus` か `MAX_CPUS`（8）を越える | `Excluded` | `maxcpus` か `MAX_CPUS` |
| `Starting` | 準備完了フラグ | `Online` | 起きるまでの時間 |
| `Starting` | 500 ms を越える | `Excluded` | 時間切れ |
| `Online` | パニックの停止の SGI | `Halted` | — |
| `Online` | `SYSTEM_OFF` | `Halted` | — |

```mermaid
stateDiagram-v2
    [*] --> Listed: デバイスツリーの cpu ノード
    Listed --> Starting: CPU_ON が SUCCESS
    Listed --> Excluded: CPU_ON の失敗、maxcpus、MAX_CPUS
    Starting --> Online: 準備完了フラグ
    Starting --> Excluded: 500 ms を越える
    Online --> Halted: パニックの停止、SYSTEM_OFF
    Excluded --> [*]
    Halted --> [*]
```

500 ms の待ちで外したコアが後から動き出すと、使わないはずのコアが共有のデータを触る。これを防ぐため、外したコアの `PerCpu` の開始許可フラグを 0 にしておき、遅れて来たコアはフラグを見て `wfi` で止まる。

### 6.2 電源の切断と再起動

- `poweroff`・試験の終わり：ファイルシステムを同期し（[filesystem.md](filesystem.md)）、ログのリングバッファを流しきり、コンソールの送信の仮想キューが空になる（装置がすべてを受け取った）まで待ってから、`SYSTEM_OFF` を呼ぶ（試験結果の行を失わないため。[conformance-and-testing.md](conformance-and-testing.md) の 10.1 節）。待ちの上限は 1 秒。戻ってきたら、「電源を切れなかった」と記録し、すべてのコアを `wfi` で止める。ランチャーは時間の上限（124）で終わる。
- `reboot`：`SYSTEM_RESET` を呼ぶ。ランチャーでの扱い（同じ設定でもう一度起動するか、終わるか）は ADR-0012 のランチャーの決まりに従い、S1 では「終わる」として扱う（10 節）。
- GPIO（PL061）での電源の切断は、`vz-devicetree-poc` で `SYSTEM_OFF` が効かないと分かったときだけ追加する。

## 7. 起動時間のマーカー

NFR-001 の 2 秒の内訳（予算）は [capacity.md](capacity.md) の 4.4 節を正とする。ここは、その区間を測るための印を決める。各段階の始まりと終わりに、`notice` の水準で `boot.stage=N begin`・`boot.stage=N end` をログのリングバッファに書く（時刻は `CNTVCT_EL0`。[observability.md](observability.md) の 4.2 節の書式）。

| capacity.md の区間 | 開始マーカー | 終了マーカー |
| --- | --- | --- |
| ランチャーと VM の作成とイメージの読み込み | ランチャーの `start` | `boot.stage=0 begin`（ランチャーの時刻とは、`CNTVCT_EL0` が VM の開始で 0 に近いことを使って近似する。**未検証**） |
| EL と MMU とデバイスツリーの解析 | `boot.stage=0 begin` | `boot.stage=4 end`（段 0〜2 はリングに書けないので、段 3 で段 0 の時刻をまとめて書く） |
| 物理メモリとログのリングバッファ | `boot.stage=5 begin` | `boot.stage=6 end` |
| PCI の列挙と virtio の初期化 | `boot.stage=7 begin` | `boot.stage=8 end`（GICv3 とタイマーを含む） |
| ジャーナルの再生と整合性検査 | `boot.stage=9 begin` | `boot.stage=9 end` |
| セカンダリコアの起動 | `boot.stage=10 begin` | `boot.stage=10 end` |
| init とシェル | `boot.stage=11 begin` | コンソールのプロンプト `<os>$ `（capacity.md の 4.2 節の測り方） |

capacity.md の図も、この文書の段階の順序（4.1 節。ファイルシステムが段 9、セカンダリコアがオーダー 10）に合わせてある（2026-12-19 の統合で揃えた）。
### 7.1 例：4 コア、512 MiB の VM の起動

数字は Virtualization.framework の第三者の報告と、本システムの設定から置いた暫定値である。実際の値は `vz-devicetree-poc` で埋める。

1. ランチャーが `cpus=4`、`memory=512 MiB`、`bootargs="console=hvc0 root=vda loglevel=6"` で VM を作る。RAM は `0x7000_0000`〜`0x8fff_ffff`（512 MiB）。
2. イメージのヘッダー：`text_offset` = 0、`image_size` = `0x0040_0000`（4 MiB。BSS を含む。[memory.md](memory.md) の見積もりの上限）、`flags` = `0xA`（リトルエンディアン、4 KiB、置き場所を問わない）。VM はイメージを `0x7000_0000`（2 MiB の境界）に置き、x0 = `0x8fe0_0000`（デバイスツリー、8 バイトの境界）で飛ぶ。
3. 段 0：x1〜x3 = 0、x0 の下位 3 ビット = 0 を確認する。`CurrentEL` = 1 なら段 2 へ、2 なら 4.2 の設定で降りる。
4. 段 2：起動用の表を作る。恒等マッピングは L0[0] → L1[1]（`0x4000_0000`〜`0x7fff_ffff` の 1 GiB）→ L2[384]〜L2[385]（`0x7000_0000` からの 4 MiB）。高いアドレスは `0xffff_ffff_8000_0000` の L0[511] → L1[510] → L2[0]〜L2[1] に、物理の `0x7000_0000`〜`0x703f_ffff` をマップする。
5. 段 4：デバイスツリーのヘッダーを読む。`totalsize` = `0x2000`（8 KiB）≦ 2 MiB、`version` = 17。ノード 63 個、深さ 4。メモリの地図は、`0x7000_0000`〜`0x8fff_ffff` から、イメージ（`0x7000_0000`〜`0x703f_ffff`）とデバイスツリー（`0x8fe0_0000`〜`0x8fe0_1fff`）を引いた 2 つの範囲になる。使えるページは (512 MiB − 4 MiB − 8 KiB) / 4 KiB = 130,046 ページ（その後、ページごとの情報の表に約 2 MiB を使う。[memory.md](memory.md)）。
6. 段 8：`CNTFRQ_EL0` = 24,000,000（Apple Silicon の値とされる。**未検証**）。10 ms の時間の割り当ては 240,000 カウント。仮想タイマーの INTID は 27。
7. 段 10：MPIDR 1〜3 に `CPU_ON` を呼ぶ。3 つとも 5 ms 以内に準備完了フラグが立つ。記録に `cpu.online=4 cpu.excluded=0` を書く。
8. init がシェルを動かし、プロンプトを出す。ランチャーは、開始から 1.4 秒でプロンプトを見て記録する（NFR-001 の 1 回分）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| x0 が壊れている、デバイスツリーのマジックナンバーが合わない | 段 0・段 4 の検査 | 起動を止め、ログのリングバッファに理由を書く。コンソールがないので、QEMU の gdb でリングを読む | [runbooks/kernel-panic-triage.md](../runbooks/kernel-panic-triage.md) の「何も表示されない」 |
| デバイスツリーが上限を超える、構造が壊れている | 解析の crate のエラー | 止めて、エラーの種類と位置（区画の中のバイトの位置）を記録 | ランチャー・VM の設定を見直す |
| EL3 で来た | 段 1 | 止める | 起動の規約の外。ランチャーの設定を見直す |
| `CNTFRQ_EL0` が 0 | 段 8 | 止める | 場の差の表（[delivery.md](delivery.md)）に追加する |
| セカンダリコアが来ない | 500 ms の待ち | 外して続け、記録する | ランチャーの CPU の数と照合する。続けば `maxcpus` で回避する |
| `SYSTEM_OFF` が戻る | 呼んだ後の次の命令 | 記録し、`wfi` で止まる | ランチャーの時間上限。`vz-devicetree-poc` で GPIO の方法を追加するかを決める |
| 割り込みの多発（同じ SPI が止まらない） | 1 秒に同じ INTID を 10 万回 | その INTID を無効にし、装置を壊れたものとして記録する | [devices-and-drivers.md](devices-and-drivers.md) の装置の異常の扱い |
| タイマーの遅れ（エミュレーションで 10 ms を越える） | 設定した時刻と来た時刻の差 | 遅れを数え（`timer.late`）、次の時刻を現在の時刻から設定し直す | 試験は時間の長さに頼らない（ADR-0004） |

## 9. 上限

| 項目 | 上限 | 理由 |
| --- | --- | --- |
| デバイスツリーの大きさ | 2 MiB | 起動の規約 |
| デバイスツリーの深さ | 32 | 解析の再帰の深さを固定する |
| ノード数 | 4,096 | S3 の 16 コアと装置で足りる値の 10 倍程度 |
| 性質の値の大きさ | 64 KiB | 1 つの値で解析の時間を使い切らせない |
| `reg` の組の数（1 つのノード） | 64 | メモリの範囲の分割 |
| メモリの範囲の数 | 32 | 地図の表を固定の大きさにする |
| CPU の数 | 8（`MAX_CPUS`。S1 の目標は 4） | S2 の範囲。S3 で 16 に上げる |
| 起動引数 | 1,024 バイト、32 個 | 4.4 節 |
| セカンダリコアの待ち | 1 コアにつき 500 ms | 起動時間予算を壊さない上限 |

## 10. セキュリティ

- デバイスツリー、起動引数、イメージ外のメモリの中身は、信用しない入力として扱う（AGENTS.md の運用と入力規則、[security.md](security.md)）。解析の crate は `#![forbid(unsafe_code)]` にし、バイトの切り出しは長さを確認する関数だけで行う。
- 段 2〜5 の間は W^X を守らないが、その間に外から来たものを実行しない。段 5 以降は、イメージの `.text` を読み出しと実行だけ、それ以外を実行不可にする。
- 予約の範囲（`/reserved-memory`、`/memreserve/`）をページの割り当てに渡さない（REQ-BOOT-006）。渡すと、VM の監視者が使うメモリを、ユーザーのページとして見せることになる。
- 起動引数で、カーネルの安全の仕組み（PAN、W^X、ロックの順序の検査）を切る引数を作らない。

## 11. テスト

### 11.1 決定表

| ID | 何を | 主な行 |
| --- | --- | --- |
| DT-BOOT-001 | 入口の状態検査（4.2 節の図） | `CurrentEL` 1・2・3 × x0 の境界 × x1〜x3 の値 × `ICC_SRE_EL1.SRE` |
| DT-BOOT-002 | 必須のノードが欠けたときの振る舞い（4.4 節の表） | 各ノードの有無 × 振る舞い（止める・外す・続ける） |
| DT-BOOT-003 | セカンダリコアの状態（6.1 節の表） | 全 7 行。表にない遷移を起こさない |
| DT-BOOT-004 | 起動引数（4.4 節） | 長さ、文字、数、重複、知らない引数 |

### 11.2 性質

| ID | 性質 |
| --- | --- |
| PROP-BOOT-001 | どのバイト列をデバイスツリーとして渡しても、解析はパニックせず、有限の手順で `Ok` かエラーを返す（ホストのファジング） |
| PROP-BOOT-002 | 解析が返すメモリの地図の使える範囲は、`/memory` の範囲内にあり、イメージ・デバイスツリー・予約の範囲と重ならず、互いに重ならない |
| PROP-BOOT-003 | 設定する比べる値は、現在の時刻より後で、「走らせ始めた時刻 + `CNTFRQ/100`」と時刻の待ちの最も早い時刻の小さいほうに等しい |
| PROP-BOOT-004 | セカンダリコアの状態は、6.1 節の表にない遷移をしない。`Excluded` のコアは、共有のデータに書き込まない |

### 11.3 VM の試験と障害注入

- 2 つの場で、EL1 と EL2 の両方の入り方を試す（QEMU の `virtualization=on` で EL2 から入る）。
- `maxcpus=1`・`2`・`4` と、CPU の数 1・4 の組で起動する。
- セカンダリコアを起こさない設定（`CPU_ON` を失敗させる試験用の QEMU の設定）で、プライマリコアだけで起動を続けることを確認する。
- 壊れたデバイスツリーを QEMU の `-dtb` で渡し、止まって理由が記録に残ることを確認する。
- イメージを 2 MiB の境界の別のアドレスに置いて起動する（REQ-BOOT-004）。

## 12. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E1-S1 `vz-devicetree-poc` | 3 節の未検証の項目（EL、`CNTFRQ`、デバイスツリー、`SYSTEM_OFF`、MMU とキャッシュの状態）を確認し、この文書の表を埋める | REQ-BOOT-003、REQ-BOOT-007、REQ-BOOT-010 |
| E1-S4 ヘッダーと最初の MMU | 段 0〜3、4.2 節と 4.3 節 | REQ-BOOT-001〜004、DT-BOOT-001 |
| E1-S5 デバイスツリーの crate | 4.4 節、ファジング | REQ-BOOT-005〜007、PROP-BOOT-001・002、DT-BOOT-002・004 |
| E1-S6 例外のベクタ、GICv3、タイマー | 5 節 | REQ-BOOT-008、PROP-BOOT-003 |
| E1-S7 電源の切断 | 6.2 節（試験結果の形式は conformance-and-testing の領域） | REQ-BOOT-010 |
| E9-S1 セカンダリコアの起動 | 6.1 節 | REQ-BOOT-009、DT-BOOT-003、PROP-BOOT-004 |
| E14-S1 起動時間の計測 | 7 節のマーカー（予算は capacity.md の 4.4 節） | REQ-BOOT-011・012 |

## 13. 未解決の問い

- 実時間の元：起動引数でランチャーが時刻を渡すか、PL031 のドライバを作るか。PL031 は QEMU にもある（QEMU の文書は RTC の型を明記していない）。ADR-0003 は「PCI の上の virtio に限る」としているので、PL031 を使うなら ADR-0003 の例外として書く必要がある。推奨は、起動引数（`time=<UNIX 秒>`）で渡すこと（装置を増やさない）。[syscalls-and-abi.md](syscalls-and-abi.md) と合わせて決める。
- `reboot` の扱い：ランチャーが `SYSTEM_RESET` を受けて同じ設定でもう一度起動するか、終わるか。ADR-0012 は電源の切断だけを決めている。推奨は S1 では「終わる」（終了コードは ADR-0012 の決まりに足す）。
- Virtualization.framework がセカンダリコアを PSCI の外で先に起こしているか（`ALREADY_ON` が返るか）。`vz-devicetree-poc` で確認する。
- ダイレクトマップの基点（`0xffff_0000_0000_0000`）と、カーネルのイメージの置き場所（`0xffff_ffff_8000_0000`）の組み合わせを [memory.md](memory.md) と合わせる。

## 14. quality.md・runbooks・data-model への項目

- quality.md の 2.2.2：PROP-BOOT-001〜004、DT-BOOT-001〜004 を足す。
- quality.md の 5 節の E1：EL1 と EL2 の両方の入り方、`maxcpus` の組、イメージの置き場所を変えた起動を追加する。
- runbooks/kernel-panic-triage.md：「何も表示されない」の手順に、段の番号（`boot.stage=N`）をログのリングバッファから読む手順と、4.1 節の段の表を引く手順を追加する。「セカンダリコアが来ない」の確認（ランチャーの CPU の数、`maxcpus`、PSCI の戻り値）を足す。
- data-model：物理メモリの地図（範囲、種類）、コアの状態の表（`Listed`〜`Halted`）、`PerCpu` に追加する開始許可フラグ（`PerCpu` の正本は concurrency-and-smp の領域）、起動引数の表。
