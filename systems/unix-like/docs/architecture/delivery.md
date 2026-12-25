# Delivery: UNIX 系 OS

ソースから、2 つの場で動くイメージを作り、試験し、リリースするまでの流れ。ツールチェーンの固定、ビルドの設定、再現できるビルド、成果物とバージョン、ランチャーの署名とエンタイトルメント、2 つの場の設定と差の表、CI の段、リリースの記録を決める。全体像は [README.md](README.md)、手順は [runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) にある。

この題材はサービスではなく、配るものはイメージとランチャーである。「デプロイ」はなく、「リリース（バージョンを付けて配る）」だけがある。本番の切り替えのフラグも持たない（AGENTS.md の運用の規則。試作の機能はビルドの feature の裏に置く）。

| 対象 | 方針 |
| --- | --- |
| ブランチモデル | リポジトリ共通の [ADR-0002](../../../../docs/decisions/0002-trunk-based-development.md)（トランクベース開発） |
| 2 つの場 | [ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)（手元は Virtualization.framework、CI は QEMU、同じイメージ） |
| ランチャー | [ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)（Swift の `<os>-vm` と QEMU のラッパー `<os>-qemu`） |
| 試験の層と結果の形式 | [ADR-0010](../decisions/0010-verification-strategy.md)、[conformance-and-testing.md](conformance-and-testing.md)（`@@test` の行、終了コード） |
| CI の時間予算と費用 | [capacity.md](capacity.md) の 7 節 |
| ディスクイメージの中身と組み立て | [userland-and-libc.md](userland-and-libc.md) の 6 節 |
| 手順 | [runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0150](../decisions/0150-toolchain-pinning-and-reproducible-build.md) | Rust のツールチェーンを `rust-toolchain.toml` でバージョンまで固定する。カーネルの対象は `aarch64-unknown-none-softfloat`、ユーザーランドは `aarch64-unknown-linux-musl`。フレームポインタを保ち、パスと時刻をビルドから消し、CI で 2 回ビルドしてハッシュを比べる |
| [0151](../decisions/0151-release-artifacts-and-versioning.md) | 成果物は、カーネルのイメージ、シンボルを残した ELF、ディスクイメージ、マニフェスト（`manifest.json`）。バージョンは `0.MINOR.PATCH` で、カーネルとディスクイメージとランチャーに同じ番号を付ける。ディスク上の形式のバージョンは別に持つ |
| [0152](../decisions/0152-launcher-signing-and-entitlements.md) | ランチャーは手元でビルドし、仮想化のエンタイトルメントを付けて自分で署名する（まず ad hoc、だめなら無料の開発の証明書）。S1 ではランチャーのバイナリを配らない |
| [0153](../decisions/0153-target-configs-and-parity-checks.md) | 2 つの場の設定は `targets/vz.toml`・`targets/qemu.toml` の 2 つのファイルだけに書き、CI が検査する（ディスクの同期方式、キャッシュ、装置の一覧、古い形の virtio を切る）。QEMU のバージョンを固定し、差の表を 1 つ持つ |

## 1. 範囲

- 扱う：
  - ツールチェーン（Rust、リンカー、musl、QEMU、Linux の比べる相手のイメージ、Xcode と Swift）の固定
  - カーネルのビルドの設定（対象、リンクの配置、フレームポインタ、最適化）
  - 再現できるビルド（NFR-013）の仕組みと確認方法
  - 成果物の一覧、名前、マニフェスト、保管
  - バージョンの付け方と、ディスク上の形式のバージョンとの関係
  - ランチャーの署名とエンタイトルメント
  - 2 つの場の設定のファイルと、差の表
  - CI の段（PR ごと、夜ごと、リリース前）と、`main` を守る規則
  - リリースの記録と判定の流れ
- 扱わない：
  - 試験の中身、対象の表、「説明のある差」の表（[conformance-and-testing.md](conformance-and-testing.md)）
  - CI の時間予算と費用の計算（[capacity.md](capacity.md)）
  - ディスクイメージに置くファイルの一覧と組み立てのツール（[userland-and-libc.md](userland-and-libc.md)）
  - ランチャーの終了コードの意味（ADR-0012、[conformance-and-testing.md](conformance-and-testing.md) の 10.2 節）
  - 法務の結論（[intent.md](../intent.md) の L1〜L3）。ここは枠組みだけを書く

## 2. 要件

| ID | 要件 | NFR・intent |
| --- | --- | --- |
| REQ-DEL-001 | 同じコミット・同じツールチェーンから、別の実行環境で 2 回ビルドしたカーネルのイメージとディスクイメージの SHA-256 が一致する | NFR-013、REQ-USER-005 |
| REQ-DEL-002 | ツールチェーン（Rust、musl、QEMU、Linux の比べる相手のイメージ）は、バージョンとハッシュで固定し、固定を変える変更は 1 つの PR に分ける | NFR-013 |
| REQ-DEL-003 | `main` に入る全部の PR は、PR ごとの CI（[capacity.md](capacity.md) の 7.1 節の段階）を通る。p95 10 分以内 | NFR-010 |
| REQ-DEL-004 | 1 つのリリースのカーネルのイメージ・ディスクイメージ・ランチャーは同じバージョン番号を持ち、マニフェストにすべてのハッシュを書く | runbooks/deploy-and-rollback |
| REQ-DEL-005 | リリースの記録に、Virtualization.framework での起動の試験・適合性テストのすべて・起動時間・24 時間の負荷試験結果がないリリースを作らない | ADR-0004、NFR-001、NFR-004、NFR-012 |
| REQ-DEL-006 | どのクラッシュの記録の `build_id` からも、シンボルを残した ELF を引ける（リリースは無期限、CI の実行は 30 日） | NFR-011 |
| REQ-DEL-007 | `targets/vz.toml` はディスクの同期方式を `full` にし、`targets/qemu.toml` は `cache=unsafe` を使わない。CI が検査する | NFR-003、ADR-0083 |
| REQ-DEL-008 | 識別子（成果物のファイル名、バンドルの ID、署名の識別子、crate の名前、ログの接頭辞）に本家の名前を使わない。CI が検査する | AGENTS.md の名前の規則 |
| REQ-DEL-009 | 配るイメージには、入れた第三者の部品のライセンスの表示を同梱する（形は法務の確認待ち：L3） | intent の L3 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| Rust の固定 | `rust-toolchain.toml` の `[toolchain]` に `channel`（`1.85.0` のようなバージョンも可）、`components`、`targets`、`profile` を書く。コマンドラインの `+toolchain`、環境変数、ディレクトリの上書きがこのファイルより優先する | [rustup の overrides](https://rust-lang.github.io/rustup/overrides.html)（2026-12-19） |
| Rust の安定版の最新 | 標準ライブラリの文書の見出しは 1.100.1（2026-11-25） | [std の Box のページ](https://doc.rust-lang.org/std/boxed/struct.Box.html)（2026-12-19） |
| `Box::try_new` | 安定版になく、夜間版の機能（`allocator_ext`）の裏にある | 同上（[memory.md](memory.md) の問いへの答え） |
| `aarch64-unknown-none` | 第 2 層。`#![no_std]` で `core` と `alloc`。同梱の `lld` でリンクし、リンカースクリプトは自分で用意する。浮動小数点の有無で 2 つの対象があり、カーネルを書くときは `-softfloat` を使うよう勧めている。ハードフロートの対象は NEON を前提にする | [rustc の aarch64-unknown-none のページ](https://doc.rust-lang.org/rustc/platform-support/aarch64-unknown-none.html)（2026-12-19） |
| 再現できるビルドの時刻 | `SOURCE_DATE_EPOCH`：1970-01-01 からの秒（`date +%s` と同じ形）。ビルドの時刻の代わりに使い、ソースの最後の変更時刻から決める。仕様は改訂 1.2（2026-09-23） | [reproducible-builds.org](https://reproducible-builds.org/specs/source-date-epoch/)（2026-12-19） |
| 仮想化のエンタイトルメント | `com.apple.security.virtualization`：Virtualization.framework を使えるかを示す真偽の値。macOS 11.0 から | [Apple の文書](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.virtualization)（2026-12-19） |
| ad hoc の署名でこのエンタイトルメントが効くか | 第三者のツールは効くと書き、Apple の開発者フォーラムには開発者のアカウントがなくて失敗した報告がある。決め手がない | [フォーラム 698220](https://developer.apple.com/forums/thread/698220)、[tmc/apple の codesign](https://pkg.go.dev/github.com/tmc/apple@v0.6.15/x/codesign)（2026-12-19）。**未検証**（`vz-devicetree-poc` で試す） |
| ネットワークのエンタイトルメント | `com.apple.vm.networking` は ad hoc の署名で通らず、有料のアカウントと Apple の承認が要るとの報告（ブリッジのネットワークで使う） | [フォーラム 729686](https://developer.apple.com/forums/thread/729686)（2026-12-19。二次の報告） |
| VM の設定の上限 | CPU の数とメモリの大きさは、`maximumAllowedCPUCount`・`minimumAllowedMemorySize`・`maximumAllowedMemorySize` の範囲に収める | [Apple の文書](https://developer.apple.com/documentation/virtualization/vzvirtualmachineconfiguration/maximumallowedcpucount)（2026-12-19） |
| VM を止める | `requestStop` はゲストに止まるよう依頼する（止まったかは返さない）。`stop` はゲストに機会を与えずに止める（macOS 12 から） | [requestStop](https://developer.apple.com/documentation/virtualization/vzvirtualmachine/requeststop())、[stop](https://developer.apple.com/documentation/virtualization/vzvirtualmachine/stop(completionhandler:))（2026-12-19） |
| ディスクの同期方式 | `full`・`fsync`・`none`（macOS 12 から）。`full` だけが永続ストレージまで届ける | [VZDiskImageSynchronizationMode](https://developer.apple.com/documentation/virtualization/vzdiskimagesynchronizationmode)（2026-12-19） |
| QEMU の `-cpu max` | TCG では最も多くの機能を模擬する。対応する機能は QEMU のバージョンで変わる。`host` は KVM・HVF でだけ使える | [QEMU の virt の文書](https://www.qemu.org/docs/master/system/arm/virt.html)（2026-12-19） |
| QEMU の `virt` の PL011 | 非セキュア側に PL011 を 1 つか 2 つ持つ（設定で外せるとは書いていない） | 同上 |
| QEMU のディスクのキャッシュ | `cache=unsafe` だけがゲストのフラッシュを無視する | [QEMU の man ページ](https://www.qemu.org/docs/master/system/qemu-manpage.html)（2026-12-19） |
| GitHub の arm64 の Linux の実行環境で KVM を使えるか | 公式資料に記述がない。x64 の大きな実行環境で仮想化を使えるという発表への言及はある | [runner-images の議論 7191](https://github.com/actions/runner-images/discussions/7191)（2026-12-19）。**未検証**（`ci-qemu-parity-poc`） |
| GitHub の Apple Silicon の macOS の実行環境 | VM を起動できない | [actions/runner-images #9254](https://github.com/actions/runner-images/issues/9254)（[intent.md](../intent.md) の出典） |
| musl の最新のバージョン | 公式のページが応答しなかった | **未検証**（[userland-and-libc.md](userland-and-libc.md) の 3 節と同じ。固定の PR で確認する） |

## 4. ビルド

### 4.1 ツールチェーンの固定

[ADR-0150](../decisions/0150-toolchain-pinning-and-reproducible-build.md) で決めた。

| ツール | 固定の仕方 | 置き場所 |
| --- | --- | --- |
| Rust | `rust-toolchain.toml` の `channel = "1.100.1"`（書いた時点の最新の安定版）、`profile = "minimal"`、`components = ["clippy", "rustfmt", "llvm-tools"]`、`targets = ["aarch64-unknown-none-softfloat", "aarch64-unknown-linux-musl"]` | 開発リポジトリのルート |
| crate | `Cargo.lock` を入れ、ビルドは `--locked` だけ | 同上 |
| musl と C のテストツール | ソースの tarball の URL と SHA-256 を `toolchain/musl.toml` に書く | 同上（ビルドは [userland-and-libc.md](userland-and-libc.md)） |
| ビルドの環境 | CI はコンテナイメージを digest（`sha256:...`）で固定する | `.github/` |
| QEMU | バージョンを固定し、コンテナイメージに入れる（選ぶバージョンは `ci-qemu-parity-poc`） | 同上 |
| Linux の比べる相手 | ディストリビューションの AArch64 のカーネルのイメージを、バージョンと SHA-256 で固定する（[conformance-and-testing.md](conformance-and-testing.md) の 6 節） | `toolchain/diff-ref.toml` |
| Xcode と Swift（ランチャー） | 対象の macOS のバージョンと Xcode のバージョンを `toolchain/host.toml` に書く。ランチャーは再現できるビルドの対象外 | 同上 |

- 固定を変える変更は、ほかの変更と混ぜず、1 つの PR にする（REQ-DEL-002）。固定の PR は、PR ごとの CI に加えて、夜ごとの試験のすべてを 1 回通してからマージする。
- 夜間版の Rust の機能に頼らない（ADR-0001）。`Box::try_new` のような夜間版の関数は使えない（[memory.md](memory.md) の 4.3 節の自前の `try_box`）。

### 4.2 カーネルのビルドの設定

| 設定 | 値 | 理由 |
| --- | --- | --- |
| 対象 | `aarch64-unknown-none-softfloat` | カーネルで浮動小数点・SIMD のレジスタを使わない。例外の入口でそれらを保存しなくてよい（[processes-and-scheduling.md](processes-and-scheduling.md) の問い、NFR-006）。ADR-0001 の「`aarch64-unknown-none`」を浮動小数点なし側に絞る |
| リンカー | 同梱の `rust-lld`、自前のリンカースクリプト（`kernel.ld`） | リンクのアドレスを `0xffff_ffff_8000_0000` に固定し、イメージのヘッダーを先頭に置く（ADR-0020） |
| `panic` | `abort` | 巻き戻しの表を持たない |
| フレームポインタ | `-C force-frame-pointers=yes` | 呼び出しの経路の復元（[observability.md](observability.md) の 5.4 節） |
| 最適化 | リリースは `opt-level = 3`、`codegen-units = 1`、`lto = "thin"`。デバッグは `opt-level = 1` とロックの順序の検査 | 再現できるビルドは `codegen-units = 1` で安定させる |
| デバッグ情報 | すべて残した ELF（`kernel.elf`）を作り、そこからヘッダー付きの生のイメージ（`kernel.img`）を `llvm-objcopy` で取り出す | シンボルへの変換は ELF で、起動は生のイメージで |
| ビルドの ID | リンカーの `--build-id=sha1`（中身から決まる）。クラッシュの記録の `build_id` に出す | [observability.md](observability.md) の 5.3 節 |
| パス | `--remap-path-prefix=<作業のディレクトリ>=/src` | 再現できるビルド |
| 時刻 | `SOURCE_DATE_EPOCH` = コミットの時刻。カーネルのバージョンの文字列に時刻を入れるならこれだけを使う | 同上 |

### 4.3 再現できるビルドの確認方法

```mermaid
sequenceDiagram
    participant PR as PR（コミット）
    participant A as 実行環境 A（x64）
    participant B as 実行環境 B（arm64）
    participant C as 比べる段階
    PR->>A: 固定のコンテナでビルド（--locked、SOURCE_DATE_EPOCH）
    PR->>B: 同じコンテナの arm64 バージョンでビルド
    A->>C: kernel.img、rootfs.img の SHA-256
    B->>C: kernel.img、rootfs.img の SHA-256
    C->>C: 一致すれば合格。違えば diffoscope の要約を添えて失敗
```

- PR ごとには、実行環境 A のビルドだけを使い、2 回目のビルドと比べる段階は夜ごとに動かす（PR の 10 分の予算に入れない。[capacity.md](capacity.md) の 7.1 節）。夜ごとの比較で違いが出たら、その日のマージを止める。
- 比べる対象は、カーネルのイメージとディスクイメージ（REQ-USER-005）。ランチャーは対象外（Xcode のビルドを再現させる手間に比べ、得るものが小さい）。
- 比べる相手の実行環境は x64 と arm64 にする（ホストの CPU の違いで出る差を見つけるため）。arm64 の実行環境が使えない場合は、x64 の別の実行環境で 2 回目を作る。

## 5. 成果物とバージョン

[ADR-0151](../decisions/0151-release-artifacts-and-versioning.md) で決めた。

### 5.1 成果物

| ファイル | 中身 | 配る | 保管 |
| --- | --- | --- | --- |
| `kernel.img` | ヘッダー付きの生のカーネルのイメージ | はい | リリースは無期限 |
| `kernel.elf` | シンボルとデバッグ情報を残した ELF | はい（調べる人のため） | リリースは無期限、CI の実行は 30 日 |
| `rootfs.img` | 基本のディスクイメージ（[userland-and-libc.md](userland-and-libc.md)） | はい | リリースは無期限 |
| `rootfs-test.img` | 試験のディスクイメージ | いいえ | CI の実行は 30 日 |
| `manifest.json` | バージョン、コミット、各ファイルの SHA-256、`build_id`、ディスク上の形式のバージョン、ツールチェーンの固定の値、試験結果の要約 | はい | リリースは無期限 |
| `NOTICE` | 第三者の部品のライセンスの表示（形は法務の確認待ち：L3） | はい | リリースは無期限 |
| `targets/vz.toml`、`targets/qemu.toml` | 2 つの場の既定の設定 | はい | — |

ファイル名に本家の名前を入れない。`<os>` の決まった名前が付くまでは、一般の言葉（`kernel`、`rootfs`）だけにする。

### 5.2 バージョン

- 形は `0.MINOR.PATCH`。S1 の判定（E14）まで `0.x` を使う。
- 上げ方：

| 変わったもの | 上げる所 |
| --- | --- |
| ディスク上の形式のバージョン（[filesystem.md](filesystem.md) の ADR-0070）、システムコールの ABI に見える振る舞い、起動引数、試験結果の形式（`@@test` の `v`） | MINOR |
| それ以外の修正 | PATCH |

- カーネルのイメージ、ディスクイメージ、ランチャー、マニフェストに同じ番号を付ける（REQ-DEL-004）。ランチャーは、自分と違う MINOR のイメージを渡されたら警告を出して続ける（止めない）。
- ディスク上の形式のバージョンはスーパーブロックに別に持ち、カーネルのバージョンとは独立に上がる。マニフェストには両方を書く。
- Git のタグは `v0.MINOR.PATCH`。

### 5.3 リリースの状態

リリースの流れは次のとおり。表を正とし、図はその要約である。判定は人（Ops）がする（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。

| 現在の状態 | イベント | 次の状態 | 誰が |
| --- | --- | --- | --- |
| `Candidate` | 候補のコミットにタグの草案を付けた | `HostVerified` の待ち | エージェントか人 |
| `Candidate` | 直近 3 晩の夜ごとの試験のどれかが失敗 | `Rejected` | CI |
| `Candidate` | Virtualization.framework の試験（起動、適合のすべて、起動時間、24 時間の負荷）がすべて合格 | `HostVerified` | 人が手元で動かし、記録を添える |
| `Candidate` | Virtualization.framework の試験のどれかが失敗 | `Rejected` | 人 |
| `HostVerified` | 再現できるビルドの比較が一致し、`NOTICE` が揃っている | `Approved` | 人（Ops） |
| `HostVerified` | 比較が違う、`NOTICE` が欠ける | `Rejected` | 人（Ops） |
| `Approved` | 成果物を公開した | `Released` | 人（Ops） |
| `Released` | パニック・データの消失・隔離の侵害が見つかった | `Withdrawn` | 人（Ops） |

```mermaid
stateDiagram-v2
    [*] --> Candidate: タグの草案
    Candidate --> HostVerified: VZ の試験の記録が揃った
    Candidate --> Rejected: 夜ごとの失敗、VZ の失敗
    HostVerified --> Approved: 再現の一致、NOTICE
    HostVerified --> Rejected: 再現の不一致、NOTICE の欠落
    Approved --> Released: 公開
    Released --> Withdrawn: 重大な不具合
    Rejected --> [*]
    Withdrawn --> [*]
```

## 6. ランチャーの署名とエンタイトルメント

[ADR-0152](../decisions/0152-launcher-signing-and-entitlements.md) で決めた。

- ランチャー（`<os>-vm`）には、`com.apple.security.virtualization` = 真 のエンタイトルメントのファイルを付けて署名する。
- 署名は、まず ad hoc（`codesign -s -` に `--entitlements`）で試す。`vz-devicetree-poc` で、ad hoc の署名で VM が起動しなければ、無料の開発の証明書（Apple のアカウントの個人のチーム）で署名する。どちらで動いたかを `toolchain/host.toml` に書く。
- S1 ではランチャーのバイナリを配らない。利用者は開発リポジトリのソースから `make launcher`（仮の名前）でビルドし、手元で署名する。配るなら Developer ID の署名と公証（notarization）が要り、有料のアカウントが必要である（範囲の問い。15 節）。
- バンドルの ID と署名の識別子は、`<os>` の名前か一般の言葉にする（REQ-DEL-008）。
- S2 のネットワークは NAT を使い、`com.apple.vm.networking`（ブリッジのネットワーク）は不要な見込み（[networking.md](networking.md)）。

## 7. 2 つの場の設定と差の表

[ADR-0153](../decisions/0153-target-configs-and-parity-checks.md) で決めた。

### 7.1 設定のファイル

設定は 2 つのファイルだけに書く。ランチャーと QEMU のラッパーは、このファイルと引数の上書きだけを読む。

| 項目 | `targets/vz.toml` | `targets/qemu.toml` | CI の検査 |
| --- | --- | --- | --- |
| CPU の数 | 4 | 4 | 同じ値 |
| メモリ | 512 MiB | 512 MiB | 同じ値 |
| 起動 | `VZLinuxBootLoader`、`VZGenericPlatformConfiguration` | `-M virt,gic-version=3`、`-kernel` | — |
| CPU の型 | 実機（Apple Silicon） | TCG：`-cpu max`（QEMU のバージョンを固定）。KVM が使えるなら `-cpu host` | — |
| コンソール | virtio のコンソール（出力はファイルと端末） | `virtio-serial-pci` と `virtconsole` | どちらも virtio のコンソール |
| ブロック | virtio-blk、同期の方式 `full` | `virtio-blk-pci`、`cache=writeback`（`unsafe` 以外） | `full` と、`unsafe` でないこと（REQ-DEL-007） |
| 乱数 | virtio-rng | `virtio-rng-pci` | どちらにもある |
| 古い形の virtio | なし（見込み。**未検証**） | 各装置に `disable-legacy=on` | QEMU の全部の virtio の装置にあること（[devices-and-drivers.md](devices-and-drivers.md) の ADR-0082） |
| 装置の置き場所 | VM が決める | バス 0 に直接（PCIe のルートポートを使わない） | ルートポートがないこと（ADR-0080） |
| PL011 | ない | ある（外せない）。カーネルは結び付けない | — |
| 起動引数 | `console=hvc0 root=vda` + 試験の引数 | 同じ | 同じ文字列 |
| 時間の上限 | 120 秒（[capacity.md](capacity.md) の 6 節） | 同じ（TCG は場の倍率を掛ける） | — |

### 7.2 差の表

2 つの場の既知の差を 1 つの表に書く。カーネルは差をデバイスツリーから読み、場の名前で分岐しない（ADR-0004）。値の多くは未検証で、`vz-devicetree-poc` と `ci-qemu-parity-poc` で埋める。

| 項目 | Virtualization.framework | QEMU の `virt` | カーネルの扱い |
| --- | --- | --- | --- |
| RAM の始まり | `0x7000_0000`（報告。**未検証**） | `0x4000_0000` | デバイスツリーの `/memory`（ADR-0020） |
| 入る EL | **未検証** | 既定は EL1、`virtualization=on` で EL2 | どちらも受ける（ADR-0020） |
| `CNTFRQ_EL0` | 24 MHz（とされる。**未検証**） | CPU の型と QEMU のバージョンで違う（**未検証**） | `CNTFRQ_EL0` を読む（ADR-0022） |
| 仮想タイマーの INTID | 27（報告。**未検証**） | デバイスツリーによる | デバイスツリー |
| PSCI の呼び方 | HVC（報告。**未検証**） | 既定は HVC（**未検証**） | デバイスツリーの `method`（ADR-0023） |
| MSI の仕組み | **未検証** | ITS（既定） | 使わない。INTx（ADR-0081） |
| PCI の BAR | **未検証** | `-kernel` では未割り当ての見込み（**未検証**） | カーネルが割り当てる（ADR-0080） |
| UART | ない | PL011 がある | 結び付けない（ADR-0003） |
| RTC・GPIO | PL031、PL061（報告。**未検証**） | RTC、PL061 | S1 では使わない（[boot-and-platform.md](boot-and-platform.md) の 13 節） |
| コンソールの `EMERG_WRITE` | **未検証** | **未検証** | あれば使う（[observability.md](observability.md) の 5.2 節） |
| `dma-coherent` | **未検証** | **未検証** | どちらも一貫とみなす（[devices-and-drivers.md](devices-and-drivers.md) の 5.2 節） |
| 速さ | 実機に近い | TCG は数倍〜数十倍遅い（KVM なら近い） | 試験は時間の長さに頼らない |
| PAN などの CPU の機能 | Apple Silicon の機能 | `-cpu max` の機能 | ID レジスタで有無を見る（ADR-0001）。起動の記録に ID レジスタの値を出す |

## 8. CI

PR ごとの段階と時間予算は [capacity.md](capacity.md) の 7.1 節を正とする。ここは、段階の中身と、`main` を守る規則を決める。

### 8.1 PR ごと

| 段階 | 内容 | 失敗の条件 |
| --- | --- | --- |
| 静的な検査 | `cargo fmt --check`、clippy（`unsafe` の `// SAFETY:` の lint を含む）、`unsafe` を持てる crate の一覧の検査（ADR-0001）、本家の名前の識別子の検査（REQ-DEL-008） | 1 件でも |
| 設定の検査 | `targets/*.toml` の 7.1 節の検査、ツールチェーンの固定の値が `toolchain/*.toml` と一致 | 1 件でも |
| ビルド | カーネル（リリースとデバッグ）、ユーザーランド、試験のディスクイメージ | 1 件でも |
| ホストの試験 | 単体、プロパティベース（短く）、電源断の注入 1,000 回 | 1 件でも |
| QEMU の試験 | 起動、VM のシステムコールの試験、適合性テストの速い部分（デバッグビルド） | 終了コードが 0 以外 |
| 要件の追跡 | 試験の ID の要件の ID が spec にあるか | 存在しない ID |

- 不安定な試験は、再実行で緑にしない（[docs/agents.md](../../../../docs/agents.md) の 3 節）。不安定の率 0.5% を超えたら（NFR-010）、その試験を隔離の一覧に移すのではなく、直すまで新しい試験の追加を止める。
- `unsafe`・`lock_order` の表・ジャーナルのコミット順序・`UserPtr` と回復の表の変更は、CODEOWNERS で人のレビューを必須にする（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。

### 8.2 夜ごと

適合性テストのすべて、Linux との差分テスト、電源断の注入 10 万回、ファジング、再現できるビルドの比較（4.3 節）、QEMU の値の後退の監視（[capacity.md](capacity.md)）。

### 8.3 リリース前（手元）

手元の MacBook Pro の Virtualization.framework で、起動の試験、適合性テストのすべて、起動時間（100 回）、24 時間の負荷試験。結果のディレクトリを、リリースの記録に添える（REQ-DEL-005）。

## 9. 例：`v0.3.1` のリリース

数字は説明のための値である。

1. 候補のコミット `a1b2c3d`（コミットの時刻 `SOURCE_DATE_EPOCH` = 1,797,600,000）。直近 3 晩の夜ごとの試験はすべて合格。
2. CI のビルド：`kernel.img` 3,407,872 バイト（3.25 MiB。[memory.md](memory.md) の上限 4 MiB の内側）、SHA-256 `5e0f…9a21`。`build_id` `7c3d…e041`。`rootfs.img` 64 MiB、SHA-256 `b81c…0f3d`。
3. 夜ごとの再現の比較：x64 と arm64 の両方で同じ 2 つのハッシュ。合格。
4. 手元の試験：起動時間 p95 1.38 秒（100 回）、適合性テストのすべて 1,419 / 1,419、24 時間の負荷でパニック 0、`mem.pages_free` の傾き 0、ゾンビ 0。ランチャーの終了コードはすべて 0。記録のディレクトリを `release/v0.3.1/host/` に置く。→ `HostVerified`。
5. `manifest.json`：

| 項目 | 値 |
| --- | --- |
| `version` | `0.3.1` |
| `commit` | `a1b2c3d` |
| `fs_format_version` | 2（前の `v0.3.0` と同じ。移行なし） |
| `rust` | `1.100.1` |
| `qemu` | `ci-qemu-parity-poc` で固定した値 |
| `kernel.img` | SHA-256、`build_id` |
| `rootfs.img` | SHA-256 |
| `results` | CI の夜ごとと手元の結果の要約 |

6. Ops が `NOTICE`（musl などの表示）を確認し、`Approved`。タグ `v0.3.1` と成果物を公開して `Released`。
7. 1 週間後、利用者がパニックを報告。`crash.txt` の `build_id` `7c3d…e041` から `v0.3.1` の `kernel.elf` を引いて変換する（REQ-DEL-006）。データの消失に当たると分かれば `Withdrawn` にし、`v0.3.0` に戻すよう通知する（ディスク上の形式のバージョンが同じなので、そのまま戻せる）。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 再現できるビルドの比較が違う | 夜ごとの比較 | その日のマージを止める。diffoscope の要約を残す | 時刻・パス・順序の漏れを直す |
| 固定したツールチェーンが取れない（配布の終わり） | ビルドの失敗 | ビルドを止める | 固定の PR で新しいバージョンに移る（夜ごとのすべてを通す） |
| musl のハッシュが合わない | ビルド | 止める（[userland-and-libc.md](userland-and-libc.md)） | 固定を見直す |
| `targets/*.toml` の検査の失敗 | PR の CI | 失敗 | 設定を直す |
| CI が 10 分を超える | CI の記録の p95 | [capacity.md](capacity.md) の 8 節 | 段階の見直し |
| ランチャーの署名が通らない（macOS の更新） | 手元の試験で終了コード 2 | リリースを止める | 署名の方法を ADR-0152 の順で替える |
| `kernel.elf` が見つからない | クラッシュの記録の変換 | アドレスのまま残す | 保管期限と置き場所を見直す |

## 11. 上限

| 項目 | 上限 | 理由 |
| --- | --- | --- |
| カーネルのイメージ | 4 MiB | [memory.md](memory.md) の見積もり、起動の最初の表（ADR-0020） |
| PR ごとの CI | 10 分（p95） | NFR-010 |
| CI の実行の成果物の保管 | 30 日 | 費用と、クラッシュを調べる期間 |
| ツールチェーンの固定を変える頻度 | 必要な時だけ。1 回に 1 つのツール | 原因の切り分け |

## 12. セキュリティ

- 第三者の crate は `Cargo.lock` と `--locked` で固定し、カーネルに入る crate の一覧を CI で検査する（ADR-0001）。新しい crate は、ADR か領域の文書に理由を書いてから追加する。
- CI のコンテナとツールチェーンは digest とハッシュで固定する。固定の値の変更は人がレビューする。
- 成果物の署名（配るイメージへの署名）は S1 では持たず、マニフェストの SHA-256 と Git のタグで確認する。署名を追加するかは [security.md](security.md) の脅威モデルで決める（15 節の問い）。
- 試験のディスクイメージには合成のデータだけを入れる（AGENTS.md）。手元の Mac のファイルを VM に共有する設定を `targets/vz.toml` に持たない。

## 13. テスト

### 13.1 決定表

| ID | 何を | 主な行 |
| --- | --- | --- |
| DT-DEL-001 | リリースの状態（5.3 節の表） | 全 8 行。表にない遷移を起こさない |
| DT-DEL-002 | バージョンの上げ方（5.2 節の表） | 変わったものの種類 × 上げる所 |
| DT-DEL-003 | 設定の検査（7.1 節の表の CI の検査の列） | 項目ごとの合格と失敗 |

### 13.2 性質

| ID | 性質 |
| --- | --- |
| PROP-DEL-001 | 同じコミットから別の実行環境で作った `kernel.img` と `rootfs.img` の SHA-256 は一致する（夜ごと） |
| PROP-DEL-002 | 公開したどのリリースのマニフェストにも、手元の Virtualization.framework の試験結果があり、すべてが合格である |
| PROP-DEL-003 | 公開したどのリリースの `build_id` からも、`kernel.elf` を引ける |

### 13.3 試験の方式

- 設定の検査ツールは、壊した設定のファイル（同期の方式 `none`、`cache=unsafe`、`disable-legacy` なし）で失敗することをそのツールの試験で確認する。
- ランチャーの試験（ADR-0012 の Confirmation）：すぐ電源を切るカーネルで 0、応答をしないカーネルで 124、壊れたカーネルで 2、パニックするカーネルで 4（[conformance-and-testing.md](conformance-and-testing.md) の 10.2 節）。

## 14. Story の候補

| Story | 内容 | 要件 |
| --- | --- | --- |
| E1-S1 `vz-devicetree-poc` | ad hoc の署名で VM が起動するか、7.2 節の Virtualization.framework の列を埋める | REQ-DEL-008、ADR-0152 |
| E1-S2 ランチャー | 6 節の署名、7.1 節の設定の読み込み | REQ-DEL-007 |
| E1-S3 `ci-qemu-parity-poc` | QEMU のバージョンの固定、`-cpu`、KVM の可否、7.2 節の QEMU の列 | REQ-DEL-002・003 |
| E1-S8（新） ビルドと再現の仕組み | 4 節、`rust-toolchain.toml`、`kernel.ld`、2 回のビルドの比較 | REQ-DEL-001・002・006、PROP-DEL-001・003 |
| E1-S9（新） CI の段階 | 8 節、設定の検査、識別子の検査 | REQ-DEL-003・007・008、DT-DEL-003 |
| E14-S5（新） 最初のリリース | 5 節の成果物とマニフェスト、リリースの状態 | REQ-DEL-004・005・009、DT-DEL-001・002、PROP-DEL-002 |

## 15. 未解決の問い

- ランチャーのバイナリは配らない（P7。2026-12-23 に PM が決定）。案 1：配らない（ソースからビルド）。案 2：Developer ID で署名・公証して配る（有料のアカウント）。案 1 を採る。読み手は開発者で、ソースからのビルドで足りる。
- 配るイメージの署名（P7。2026-12-23 に PM が決定。[security.md](security.md) と合わせる）。S1 では付けず、マニフェストのハッシュとタグで足りるとする。
- `NOTICE` の形と、テストツールのバイナリを配るか（法務の確認待ち：L3）。
- arm64 の実行環境で KVM が使えないとき、CI の QEMU を x64 の TCG にするか、arm64 の TCG にするか（`ci-qemu-parity-poc` の計測で決める。[capacity.md](capacity.md) の 7.1 節）。
- 解決（2026-12-23、DOC-035）：カーネルの対象は `aarch64-unknown-none-softfloat`（ADR-0150）。ADR-0001 に注記を足した。

## 16. quality.md・runbooks・data-model への項目

- quality.md の 2.2.2：PROP-DEL-001〜003、DT-DEL-001〜003 を足す。
- quality.md の 5 節の E1：再現できるビルドの比較、設定の検査ツールの試験、ランチャーの終了コード 4 を足す。
- runbooks/deploy-and-rollback.md：「確認」に、(a) `targets/vz.toml` の同期の方式が `full`、`targets/qemu.toml` が `cache=unsafe` でない、(b) `manifest.json` のすべてのハッシュと `build_id`、(c) `kernel.elf` の保管、を追加する。「対処」の 1 に、5.3 節のリリース状態の表の順で進める、を追加する。
- runbooks/kernel-panic-triage.md：「確認」の 1 に、`build_id` から `kernel.elf` を引いてシンボルに変換する手順を追加する。
- runbooks/README.md の SLI：夜ごとの再現できるビルドの比較の合格率（目標 100%）を足す。
- data-model：`manifest.json` の項目、`targets/*.toml` の項目、リリース状態の表。
- roadmap.md：E1-S8・E1-S9・E14-S5 の追加（14 節）。
