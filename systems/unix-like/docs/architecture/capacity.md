# Capacity: UNIX 系 OS

計測の方法と、リソースの上限と、費用の設計。起動時間（NFR-001）、システムコールの速さ（NFR-006）、ファイルの書き込みの速さ（NFR-007）、小さなメモリ（NFR-008）、マルチコアの仕事量（NFR-009）、確認ループの時間（NFR-010）の測り方、CPU とメモリの上限、上限と容量のパラメーターの一覧、CI の費用を扱う。全体像は [README.md](README.md) にある。

この題材の「容量」は、利用者数ではなく、1 台の VM のリソースと、開発と試験の量で決まる（[README.md](README.md) の 2 節）。

前提となる決定は次のとおり。

- 手元は Virtualization.framework、CI は QEMU の `virt`。時間に頼る試験は、場ごとに許す幅を決める（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）
- ランチャーは、起動の時刻とプロンプトの時刻を、1 回の実行ごとのディレクトリに残す（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）
- 4 層の試験と、夜ごと・リリース前の試験の分け方（[ADR-0010](../decisions/0010-verification-strategy.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0170](../decisions/0170-measurement-method-and-result-format.md) | 計測は、ゲストの中の計数器（`CNTVCT_EL0`）で区間を測るものと、ホストのランチャーの時刻でエンドツーエンドを測るものの 2 つに分ける。短い操作はまとめて回して 1 回あたりを出す。結果は 1 行 1 件の JSON で残し、場・ビルド・設定の指紋を付ける。判定はリリースのビルドの Virtualization.framework の値だけで行う |
| [0171](../decisions/0171-s1-resource-limits-defaults.md) | S1 の上限の既定値を、128 MiB の VM で動くことを基準に 1 つの表（`limits`）に集め、カーネルと試験とこの文書が同じ表を見る |

## 1. 範囲

- 扱う：
  - NFR-001・006・007・008・009・010 の測り方と、判定の場
  - 起動時間予算
  - 128 MiB の VM のメモリの予算
  - CPU とメモリの上限、上限と容量のパラメーターの一覧
  - CI の時間予算と費用
- 扱わない：
  - 数の計測（空きページ、割り込みの数）の仕組みそのもの（[observability.md](observability.md)）。ここは何を数えるかを求める
  - 夜ごとの試験の仕組み（[conformance-and-testing.md](conformance-and-testing.md)）
  - ツールチェーンとビルドの固定、CI の設定（[delivery.md](delivery.md)）
  - 各上限値の根拠になる設計（[memory.md](memory.md)、[processes-and-scheduling.md](processes-and-scheduling.md)、[concurrency-and-smp.md](concurrency-and-smp.md)、[filesystem.md](filesystem.md)）。ここは一覧にまとめる

## 2. 要件

| ID | 要件 | NFR |
| --- | --- | --- |
| REQ-CAP-001 | NFR-001・006・007・009 の判定の値は、リリースのビルドを Virtualization.framework（4 コア、512 MiB）で動かした計測から出す。QEMU の値は後退の監視にだけ使う | NFR-001、NFR-006、NFR-007、NFR-009 |
| REQ-CAP-002 | 計測結果には、場、カーネルのイメージのハッシュ、ホストの機種と macOS のバージョン、VM の設定、ディスクの同期方式を付ける。付いていない結果を判定に使わない | NFR-013 |
| REQ-CAP-003 | 計測ツールは、同じ ELF を Linux でも動かせる（比較のため）。カーネルに計測のための特別なシステムコールを追加しない | ADR-0005 |
| REQ-CAP-004 | 128 MiB の VM で、起動、シェル、対象の試験が動く | NFR-008 |
| REQ-CAP-005 | 上限の既定値は 1 つの表にあり、カーネル・試験・この文書・runbooks が同じ値を見る | — |
| REQ-CAP-006 | PR ごとの CI の試験は 10 分以内 | NFR-010 |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-19 に確認。

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| Virtualization.framework の CPU の数の上限 | `maximumAllowedCPUCount`・`minimumAllowedCPUCount` を問い合わせる。`cpuCount` は上限以下。値は資料に書かれていない | Apple, [maximumAllowedCPUCount](https://developer.apple.com/documentation/virtualization/vzvirtualmachineconfiguration/maximumallowedcpucount)（2026-12-19） |
| Virtualization.framework のメモリの下限 | `minimumAllowedMemorySize` を問い合わせる。`memorySize` は下限以上。値は資料に書かれていない | Apple, [minimumAllowedMemorySize](https://developer.apple.com/documentation/virtualization/vzvirtualmachineconfiguration/minimumallowedmemorysize)（2026-12-19） |
| ディスクイメージの同期方式 | `full`（ディスクイメージを持つ永続の記憶まで同期する）、`fsync`（システムの最善の同期）、`none`（同期しない）。macOS 12 から | Apple, [VZDiskImageSynchronizationMode](https://developer.apple.com/documentation/virtualization/vzdiskimagesynchronizationmode)（2026-12-19） |
| GitHub の Linux の実行環境の単価 | Linux 2 コア（x64）$0.006/分、Linux 2 コア（arm64）$0.005/分、Linux 4 コア（x64、大きな実行環境）$0.012/分、Linux 4 コア（arm64）$0.008/分 | GitHub Docs, [Actions runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)（2026-12-19） |
| 公開リポジトリ | 標準の実行環境は公開リポジトリでは無料。GitHub Free の私的なリポジトリは月 $12 分の利用を含む | GitHub Docs, [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)（2026-12-19） |
| 標準の実行環境の大きさ | 公開リポジトリ：x64・arm64 とも 4 CPU、16 GB、SSD 14 GB。私的なリポジトリ：2 CPU、8 GB、14 GB | GitHub Docs, [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)（2026-12-19） |
| 実行環境での KVM | 資料に明記がない（Android のツールのハードウェアの加速には対応と書かれている）。arm64 の実行環境で AArch64 のゲストを KVM で動かせるかは未検証 | 同上 |
| 汎用タイマーの周波数 | `CNTFRQ` は起動前に設定済み（Linux の arm64 の起動の規約）。Virtualization.framework と QEMU での値は未検証 | Linux kernel documentation, [Booting AArch64 Linux](https://kernel.org/doc/html/v6.16/arch/arm64/booting.html)（2026-12-19） |

## 4. 計測の方法（ADR-0170）

### 4.1 2 つの時計

| 時計 | 何を測るか | 精度の目安 |
| --- | --- | --- |
| ホストのランチャーの時刻（単調時計） | 起動時間（NFR-001）、試験の全体の時間 | ミリ秒 |
| ゲストの中の計数器 `CNTVCT_EL0`（`CNTFRQ_EL0` で秒に直す） | システムコールの速さ、fork と exec の 1 回り、書き込みの速さ、起動の中の区間 | 周波数で決まる（24 MHz なら 41.7 ns。値は未検証） |

- ユーザーのプロセスが `CNTVCT_EL0` を直接読めるよう、カーネルは `CNTKCTL_EL1` で EL0 からの読み取りを許す。これで、計測ツールがシステムコールを呼ばずに時刻を読める（Linux でも同じ命令で読めるので、同じ ELF で比べられる。未検証）。
- 計数器の 1 刻みより短い操作は、まとめて回して 1 回あたりを出す。

### 4.2 指標ごとの測り方

| NFR | 測り方 | 回数と集計 | 判定 |
| --- | --- | --- | --- |
| NFR-001 起動時間 | ランチャーが `start` を呼んだ時刻から、コンソールにシェルのプロンプト `<os>$ `（[terminals-and-shell.md](terminals-and-shell.md) の REQ-TTY-009）が出た時刻まで | 100 回、VM を毎回作り直す。p95 | 2 秒以内 |
| NFR-006 何もしないシステムコール | `getppid` を 10 万回回した時間 ÷ 10 万を 1 サンプルとし、31 サンプル | p50 | 1 µs 未満 |
| NFR-006 fork と exec と exit と wait の 1 回り | 静的な小さな ELF（`/bin/true`）を fork・exec し、`wait4` で回収するまでを 1 回とし、1000 回 | p50 | 1 ms 未満 |
| NFR-007 書き込みの速さ | 256 MiB を 1 MiB ずつ `write` して `fsync` が返るまで。ファイルは毎回新しく作る。ディスクイメージの同期方式は `full` | 10 回。中央値 | 100 MB/s 以上 |
| NFR-008 小さなメモリ | 128 MiB の VM で、起動の試験と、PR ごとのシステムコールの試験と、適合性テストの速い部分を通す | 1 回（すべて通れば合格） | すべて合格 |
| NFR-009 マルチコア | 決まった量の整数の計算を回すプロセスを 1 つと 4 つで動かし、1 秒あたりの仕事の量を比べる | 各 10 回。中央値の比 | 3 倍以上 |
| NFR-010 確認ループ | CI の PR ごとの試験の始まりから終わりまで（CI の記録） | 28 日の PR のすべて。p95 | 10 分以内 |

- 計測の前に 3 回の空回しをして、ページの割り当てとキャッシュをウォームアップする。
- 判定の値は、リリースのビルドを Virtualization.framework（4 コア、512 MiB）で動かしたものだけ（REQ-CAP-001）。手元の Mac は電源につなぎ、ほかの重い処理を止める（runbooks の deploy-and-rollback の確認の項目に追加する）。
- QEMU の値は、同じ CI の実行環境での前回との比で、後退（20% を超える悪化）を監視するのに使う。エミュレーションの絶対の値は判定に使わない（ADR-0004）。

### 4.3 結果の形式

1 件 1 行の JSON にし、1 回の実行のディレクトリ（ADR-0012）に `metrics.jsonl` として残す。

| 項目 | 例 |
| --- | --- |
| `metric` | `syscall_null_ns` |
| `value`、`unit` | `612`、`ns` |
| `stat` | `p50` |
| `samples` | `31` |
| `target` | `vz`（`qemu`、`linux-qemu`） |
| `kernel_sha256` | カーネルのイメージのハッシュ |
| `build` | `release` |
| `vm` | `{"cpus":4,"memory_mib":512,"disk_sync":"full"}` |
| `host` | 機種、macOS のバージョン、電源につないでいるか |
| `req` | `NFR-006` |

### 4.4 起動時間予算

NFR-001 の 2 秒の内訳の見積もり。カーネルは、各区間の終わりに `CNTVCT_EL0` の値をログのリングバッファに残し、ランチャーの時刻と並べて、どの区間が予算を超えたか分かるようにする。

```mermaid
gantt
  title 起動時間予算（初期見積もり、合計 2000 ms）
  dateFormat x
  axisFormat %L ms
  section ホスト
  ランチャーと VM の作成とイメージの読み込み : a1, 0, 400ms
  section カーネル
  EL と MMU とデバイスツリーの解析 : a2, after a1, 50ms
  物理メモリとログのリングバッファ : a3, after a2, 50ms
  PCI の列挙と virtio の初期化 : a4, after a3, 150ms
  ジャーナルの再生と整合性検査 : a5, after a4, 200ms
  セカンダリコアの起動 : a6, after a5, 50ms
  section ユーザー
  init とシェルの起動 : a7, after a6, 100ms
  section 余裕
  余裕 : a8, after a7, 1000ms
```

| 区間 | 予算 | 根拠 |
| --- | --- | --- |
| ランチャーと VM の作成とイメージの読み込み | 400 ms | 未計測。E1-S1 の `vz-devicetree-poc` で測る |
| EL と MMU とデバイスツリーの解析 | 50 ms | 見積もり |
| 物理メモリとログのリングバッファ | 50 ms | 512 MiB のページごとの情報（2 MiB）を埋める時間を含む |
| PCI の列挙と virtio の初期化 | 150 ms | 見積もり。装置の数（コンソール、ブロック、乱数）による |
| ジャーナルの再生と整合性検査 | 200 ms | ジャーナルが空のとき。再生があるときは filesystem の領域で上限を決める |
| セカンダリコアの起動 | 50 ms | 1 つにつき数 ms の見込み（未計測）。待ちの上限は 500 ms（[concurrency-and-smp.md](concurrency-and-smp.md)） |
| init とシェル | 100 ms | exec 2 回と、端末の設定 |
| 余裕 | 1000 ms | 未計測の区間が多いため、半分を余裕に取る |

### 4.5 例：何もしないシステムコールの 1 サンプル

`CNTFRQ_EL0` が 24,000,000（24 MHz。暫定値）のとき。

1. ツールが `CNTVCT_EL0` を読む：`1,203,456,000`。
2. `getppid` を 100,000 回呼ぶ（`svc #0`、x8 = 173。番号は syscalls-and-abi の領域の表に従う）。
3. `CNTVCT_EL0` を読む：`1,204,924,800`。
4. 差は 1,468,800 刻み = 61.2 ms。1 回あたり 612 ns。
5. これを 31 回繰り返し、中央値を `syscall_null_ns` の `p50` として残す。

612 ns なら NFR-006 の 1 µs に収まる。浮動小数点・SIMD のレジスタを入口で保存しない（ADR-0043）ことと、カーネルの空間を外さないこと（security の領域で決める）が、この値に効く。

## 5. メモリの予算（128 MiB）

[memory.md](memory.md) の 4.10 節の見積もりに、ユーザー側を追加する。

| 使い道 | 大きさ | 根拠 |
| --- | --- | --- |
| カーネルの固定の分 | 約 9 MiB | memory.md の 4.10 節（ページごとの情報、イメージ、ヒープ、バッファキャッシュ 2 MiB、予備） |
| init とシェル | 約 3 MiB | 静的な ELF 2 つの常駐の見積もり |
| テストツール（同時に 1〜4 つ） | 約 4〜16 MiB | 1 つ 4 MiB の見積もり |
| パイプのバッファ | 16 MiB まで | 使い過ぎの上限（ADR-0044） |
| 残り | 約 84 MiB 以上 | 試験の中の `mmap`・ヒープ・fork のコピー |

カーネルの固定の分は REQ-MEM-007 の 24 MiB に収まる。計測は、起動の直後と試験の後の空きページ数を、数の計測（observability）から取る。

## 6. 上限とパラメーター（ADR-0171）

S1 の上限の既定値。カーネルのソースの 1 つの表（`limits`）に置き、試験とこの文書と runbooks の 2 節が同じ値を見る。値を変えるときは、この表と `limits` を同じ変更で直す。

| パラメーター | 既定 | 決めた所 | 超えたとき |
| --- | --- | --- | --- |
| VM の CPU の数 | 4（`MAX_CPUS` 8） | concurrency-and-smp | 9 番目からを起こさない |
| VM のメモリ | 512 MiB（試験）、128 MiB（小さなメモリの試験）。2 GiB まで試験する | README の 2 節 | 32 GiB を超える分は使わない |
| 時間の割り当て | 10 ms | ADR-0007 | — |
| プロセス数 | 1024 | processes-and-scheduling | `EAGAIN` |
| PID の範囲 | 1〜32767 | processes-and-scheduling | 一巡して空きを探す |
| `ARG_MAX` | 128 KiB | processes-and-scheduling | `E2BIG` |
| ELF のファイル | 64 MiB | ADR-0042 | `ENOEXEC` |
| カーネルのスタック | 16 KiB | memory | パニック |
| ユーザーのスタック | 8 MiB | ADR-0032 | `SIGSEGV` |
| 1 プロセスの領域の数 | 1024 | ADR-0032 | `ENOMEM` |
| 予備のページ | 64 枚 | ADR-0030 | — |
| パイプのバッファ | 64 KiB（使い過ぎのとき 4 KiB） | ADR-0044 | 眠るか `EAGAIN` |
| `PIPE_BUF` | 4096 | ADR-0044 | — |
| セカンダリコアの起動の待ち | 500 ms | concurrency-and-smp | そのコアなしで続ける |
| スピンロックの監視 | 1 秒 | concurrency-and-smp | 回り続けたロックと持ち主を記録する（デバッグビルド） |
| ファイルの記述子の数（プロセスごと） | 1024 | filesystem | `EMFILE` |
| パスの長さ | 4096（終端を含む） | filesystem | `ENAMETOOLONG` |
| ジャーナルの大きさ | 1024 ブロック（4 MiB）。256〜8192 | filesystem | 256 より小さければマウントしない |
| 1 つのトランザクションのブロック | min(1016, ジャーナルの大きさ − 2) | ADR-0071 | 確定が終わるまで眠る |
| バッファキャッシュ | メモリの 1/64（512〜16384 個。128 MiB で 512 個 = 2 MiB、512 MiB で 2048 個 = 8 MiB） | filesystem | 確定を早める。操作は予約が取れるまで眠る |
| ランチャーの時間上限 | 120 秒 | ADR-0012 | 終了コード 124 |
| PR ごとの CI の時間の上限 | 10 分 | NFR-010 | 失敗 |

## 7. CI の時間と費用

### 7.1 PR ごとの時間予算（10 分）

| 段階 | 予算 | 並べ方 |
| --- | --- | --- |
| ビルド（カーネル、ユーザーランド、ディスクイメージ。キャッシュあり） | 2 分 | 1 つ目の仕事 |
| ホストの単体とプロパティベーステスト、loom | 2 分 | ビルドと並べる |
| QEMU での起動と、システムコールの試験 | 4 分 | ビルドの後 |
| 適合性テストの速い部分 | 2 分 | 起動の試験と並べる |
| 余裕 | 2 分 | — |

QEMU がエミュレーション（TCG）で動くと、4 分に収まらないおそれがある（[README.md](README.md) の 6 節）。E1-S3 の `ci-qemu-parity-poc` で、x64 の実行環境のエミュレーションと、arm64 の実行環境での KVM の可否（未検証）を測り、速いほうを選ぶ。

### 7.2 費用

CI は公開リポジトリで回す（P8。2026-12-23 に PM が決定）。標準の実行環境は無料で、現金の費用は 0 である。手元の Mac は、このリポジトリの実行環境として登録しない。外部の人の変更が、その Mac で動くおそれがあるためである。Virtualization.framework での試験は、人が手元で動かす（[delivery.md](delivery.md)）。私的なリポジトリにした場合の見積もり：

| 項目 | 量 | 単価 | 月の費用 |
| --- | --- | --- | --- |
| PR ごとの試験 | 1 PR に 3 つの仕事 × 10 分 = 30 分。月 200 PR で 6,000 分 | $0.006/分（Linux 2 コア x64） | $36 |
| 夜ごとの試験 | 適合・差分・電源断の注入・ファジングを 4 つの仕事 × 60 分 = 240 分。30 日で 7,200 分 | 同上 | $43.2 |
| 合計 | 13,200 分 | — | 約 $79（GitHub Free の含む分 $12 を引くと約 $67） |
| arm64 の実行環境にした場合 | 同じ分数 | $0.005/分 | 約 $66 |
| リリース前の 24 時間の試験 | 手元の MacBook Pro | — | 現金の費用なし |

PR の数と夜ごとの時間は暫定値で、E1 の後に CI の記録で置き換える。エージェントのトークンの費用は、確認ループの速さ（NFR-010）で決まり、この表には入れない（[README.md](README.md) の 2.1 節）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 判定の値が目標を超える | リリース前の計測 | リリースしない | 区間の記録から超えた所を探して直す |
| QEMU の値が前回より 20% を超えて悪化 | 夜ごとの監視 | 記録と通知。PR は止めない | 後退した日の変更を探す |
| 計測結果に指紋がない | 結果の検査 | その結果を捨てる | ツールを直す |
| CI が 10 分を超える | CI の記録の p95 | 新しい試験の追加を止め、遅い段階を探す | 並べ方の見直し、試験の夜ごとへの移し替え（QA の承認） |

## 9. 上限

この文書の 6 節が S1 の上限の一覧である。

## 10. セキュリティ

- 計測結果に、手元の Mac の利用者の名前やパスを入れない（ホストの情報は機種と macOS のバージョンだけ）。
- EL0 からの `CNTVCT_EL0` の読み取りを許すことは、時間を使ったサイドチャネル攻撃（キャッシュの時間の差を測る）を容易にする。S1 は 1 人の利用者で、試験の正確さを優先して許す。S2 の複数の利用者で、security の領域が見直す。

## 11. テスト

| ID | 試験 | どこで |
| --- | --- | --- |
| PROP-CAP-001 | 計測結果のすべての行に、場・ハッシュ・VM の設定・ディスクの同期方式がある | ホスト（結果の検査ツール） |
| PROP-CAP-002 | `limits` の表の値と、この文書の 6 節の表の値が一致する | ホスト（CI で文書とソースを比べる。開発リポジトリ） |
| — | 計測ツールを Linux（QEMU）で動かし、結果の形式が同じになる | QEMU |
| — | 128 MiB の VM の試験（NFR-008） | QEMU（PR ごと）、Virtualization.framework（リリース前） |

## 12. Story の候補

| Story | 中身 | 要件 |
| --- | --- | --- |
| E14-S1 | 起動時間の計測（100 回）と区間の記録 | REQ-CAP-001・002、NFR-001 |
| E14-S2 | 成功基準のすべての計測と、判定の記録 | REQ-CAP-001 |
| E14-S3（新） | 計測ツール（システムコール、1 回り、書き込み、マルチコア）と結果の形式（ADR-0170） | REQ-CAP-002・003 |
| E14-S4（新） | `limits` の表と、文書との突き合わせ（ADR-0171） | REQ-CAP-005、PROP-CAP-002 |
| E1-S3 | `ci-qemu-parity-poc` に、エミュレーションの速さと KVM の可否の計測を含める | REQ-CAP-006 |
| E11-S4 | 数の計測に、空きページ・待ち行列の待ちの時間・ロック待ちの回数を含める | NFR-008、NFR-009 |

## 13. 未解決の問い

- Virtualization.framework の `maximumAllowedCPUCount`・`minimumAllowedMemorySize` の実際の値（手元の機種で問い合わせる。E1-S1）。128 MiB が下限を下回るなら、NFR-008 を下限に合わせて直す必要がある（PM）。
- `CNTFRQ` の値（2 つの場）。
- NFR-007 の判定で、ディスクの同期方式を `full` にするか `fsync` にするか。`full` は電源断の約束と合うが遅い。推奨は `full`（NFR-003 の約束を、計測と同じ設定で守るため）。PM と Ops の判断。
- CI は公開リポジトリで回す（P8。2026-12-23 に PM が決定。費用は 0）。手元の Mac は実行環境として登録しない（7.2 節）。
- arm64 の実行環境で KVM が使えるなら、QEMU の試験を arm64 に寄せる（E1-S3）。

## 14. quality.md・runbooks・data-model への項目

- quality.md の 2.2：計測試験の行（ゲストの中の計数器とホストの時刻。判定は Virtualization.framework のリリースのビルドだけ）。
- quality.md の 2.2.2：PROP-CAP-001・002。
- runbooks の 1 節：「QEMU の計測の後退（20% を超える悪化）」を監視する SLI の候補。
- runbooks の 2 節：この文書の 6 節の表で置き換える（同じ値を 2 か所に書かない形にする）。
- runbooks の deploy-and-rollback：計測前の確認（電源、ほかの処理、ディスクの同期方式 `full`）。
- data-model：`metrics.jsonl` の 1 行の形式（4.3 節）。
