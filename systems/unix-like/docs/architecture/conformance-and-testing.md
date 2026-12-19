# Conformance and Testing: UNIX 系 OS

正しさを確かめる仕組みの設計。POSIX の適合の試験の集まりと関数ごとの対象の表、Linux との差分の試験と「説明のある差」の表、ファイルシステムの電源断の注入、ファジング、長い負荷の試験、VM から起動器へ試験の結果を渡す形を扱う。全体像は [README.md](README.md)、品質の戦略は [quality.md](../quality.md) にある。

前提となる決定は次のとおり。

- 4 つの層（ホストの試験、VM のシステムコールの試験、適合と差分、電源断の注入・ファジング・長い負荷）で確かめる（[ADR-0010](../decisions/0010-verification-strategy.md)）
- 同じ ELF を Linux と本システムで動かせる ABI（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)）
- 手元は Virtualization.framework、CI は QEMU。試験は時間の長さでなく出来事の順序で判定する（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）
- 起動器は、客がコンソールに書いた結果を終了の符号に写す。時間の上限で 124、起動の失敗で 2（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）
- init の試験の形が、試験の道具を動かし、結果を書いて電源を切る（[terminals-and-shell.md](terminals-and-shell.md) の ADR-0092）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0160](../decisions/0160-conformance-suites-and-target-table.md) | 適合の判定は、POSIX の文から書く自前の Rust の試験を主にし、外の基準として Open POSIX Test Suite の対象の部分を足す。関数ごとの対象の表に、POSIX の節・試験の ID・状態を書く。外の試験の結果の 5 種類を、合格・失敗・対象外の 3 つに写す |
| [0161](../decisions/0161-differential-testing-and-explained-diffs.md) | 固定した Linux のカーネルを QEMU で動かし、本システムの試験の道具を `/init` にして同じ ELF を動かす。正規化した出力と作業のディレクトリの写しを比べ、表にない差を失敗にする。「説明のある差」の各行に POSIX の該当の文と QA の承認を書く |
| [0162](../decisions/0162-power-failure-injection-model-and-oracle.md) | 電源断の注入は、ホストでファイルシステムの crate に操作の列を流し、書き込みとフラッシュの記録から、フラッシュの後の書き込みの部分集合と 512 バイトの切れで壊れたディスクの像を作る。再生の後の木が、確定の境の見本の木のどれかに一致することを確かめる |
| [0163](../decisions/0163-test-result-protocol-and-exit-codes.md) | 試験の結果は、コンソールの `@@test ` で始まる 1 行の JSON で渡す。起動器の終了の符号は、0 合格、1 失敗、3 結果がない、4 パニック、124 時間切れ、2 起動の失敗 |
| [0164](../decisions/0164-syscall-fuzzing-harness-and-oracles.md) | システムコールのファジングは、客の中の Rust の道具が `syscall_table` の型から引数を作る。判定は、パニック、カーネルの見張りの値の漏れ、表にない `errno`、30 秒の無応答の 4 つ |

## 1. 範囲

- 扱う：
  - POSIX の適合の試験の集まりの選び方と、関数ごとの対象の表の形
  - 外の試験の結果の写し方と、合格率の数え方（NFR-002）
  - Linux との差分の試験の場、比べ方、「説明のある差」の表の形と最初の候補
  - 電源断の注入の模型と判定（PROP-FS-001〜005 を確かめる仕組み）
  - システムコールのファジングと、入力の解析のファジングの仕組み
  - 長い負荷の試験の負荷と合格の基準
  - 試験の結果の受け渡しの形と、起動器の終了の符号
  - 試験の名前の付け方、試験の時間の予算、不安定な試験の扱い
- 扱わない：
  - 各領域の要件と性質の中身（各領域の文書）。ここは確かめる仕組みを決める
  - 境界の脅威のモデルと、ファジングで狙う所の選び方（[security.md](security.md)）
  - 試験を動かす CI の構成とツールチェーン（[delivery.md](delivery.md)）
  - 計測の方法（起動の時間、システムコールの速さ）（[capacity.md](capacity.md)）
  - init が試験の道具を動かす手順（[terminals-and-shell.md](terminals-and-shell.md)）
  - パニックの記録の形（[observability.md](observability.md)）。ここは起動器がその印を見つけることだけを決める

## 2. 要件

| 要件 | 目標 | NFR |
| --- | --- | --- |
| REQ-CONF-001 対象の表の合格 | 関数ごとの対象の表の「対象」の行の試験が全部合格 | NFR-002 |
| REQ-CONF-002 説明のない差 0 | 差分の試験で、「説明のある差」の表にない差 0 | intent の成功の基準 |
| REQ-CONF-003 電源断の注入 | 夜ごとに 10 万回、PROP-FS-001〜005 の違反 0 | NFR-003 |
| REQ-CONF-004 境界のファジング | リリースの前に 24 時間、パニック 0、カーネルのメモリの読み書き 0 | NFR-005 |
| REQ-CONF-005 長い負荷 | 24 時間、パニック 0、空きページの減り続け 0、ゾンビの残り 0 | NFR-004 |
| REQ-CONF-006 PR の速さ | PR ごとの CI の試験 10 分以内、不安定の率 0.5% 未満 | NFR-010 |
| REQ-CONF-007 失敗の手がかり | 失敗した試験ごとに、試験の ID、要件の ID、種（シード）、コンソールの記録が残る | NFR-011 |
| REQ-CONF-008 試験の名前 | 試験の ID に要件の ID（`REQ-...`・`PROP-...`）を含める | ルートの AGENTS.md |
| REQ-CONF-009 再現 | 乱数を使う試験は、記録した種で同じ失敗を再現する | [quality.md](../quality.md) の 2.4 節 |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| LTP のライセンス | GPL-2.0 | [linux-test-project/ltp](https://github.com/linux-test-project/ltp)（2026-12-19） |
| Open POSIX Test Suite の置き場所 | LTP の `testcases/open_posix_testsuite` に、2005 年に止まった元の計画の手入れされた分かれとして入っている（LTP の試験の書き方の文書の記述） | [LTP の test-writing-guidelines（Android の写し）](https://android.googlesource.com/platform/external/ltp/+/303499d37083daed38a336910c81a8297d04452e/doc/test-writing-guidelines.txt)（2026-12-19） |
| Open POSIX Test Suite のライセンス | 未検証（LTP 全体は GPL-2.0。部分ごとの表示は `conformance-suite-poc` で確かめる） | — |
| Open POSIX Test Suite の結果の種類 | PASS・FAIL・UNRESOLVED・UNSUPPORTED・UNTESTED などとされる。未検証（元の文書で確かめていない） | — |
| The Open Group の認証の試験の集まり | 未検証（入手の条件とライセンスを確かめていない。認証は intent の Non-goals） | — |
| 電源断と応用の整合 | ファイルシステムごとに、電源断の後に残る順序の約束が違う。記録を取り、電源断の後の状態を作って調べる方法（ALICE） | [Pillai ほか, OSDI 2014](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/pillai)（2026-12-19） |
| virtio-blk の書き込みの安定 | 完了した書き込みは、その後のフラッシュの完了で安定する。位置は 512 バイトの単位 | [virtio 1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/csd01/virtio-v1.2-csd01.html) の 5.2（2026-12-19） |
| 4 KiB の書き込みが 512 バイトの単位で途中まで残りうるか | 未検証（仕様は原子性の単位を書いていないと読んだ。Virtualization.framework と QEMU の実際は未検証）。最も悪い場合として 512 バイトの切れを注入する | — |

ほかの題材から引き継ぐもの：

- 本物のコードを決定的なシミュレーターで大量に動かす考え方：[Linear の ADR-0010](../../../linear/docs/decisions/0010-deterministic-sync-simulator.md)。電源断の注入に使う。
- 実装と独立した正解のデータ：[Workday の ADR-0061](../../../workday/docs/decisions/0061-golden-dataset-ci.md)。Linux との差分の試験に使う。
- 確認ループと eval：[AI エージェントから読む](../../../../docs/agents.md) の 3 節。

## 4. 試験の層と予算

### 4.1 層と動かす時

| 層 | 道具 | 場 | PR ごと | 夜ごと | リリースの前 |
| --- | --- | --- | --- | --- | --- |
| ホストの単体・性質ベース | `cargo test`、proptest | CI の Linux | 変えた crate、性質は 256 例 | 全部、性質は 1 万例 | — |
| VM のシステムコールの試験 | Rust の試験のプログラム（`/test/bin/`） | QEMU | 全部 | 全部（4 コアと 1 コア） | Virtualization.framework で全部 |
| 適合の試験 | 対象の表の試験 | QEMU | 速い部分（1 本 1 秒未満のもの） | 全部 | Virtualization.framework で全部 |
| Linux との差分の試験 | 同じ ELF を両方で | QEMU（両方） | — | 全部 | — |
| 電源断の注入 | ファイルシステムの crate | CI の Linux | 1000 回 | 10 万回 | — |
| ファジング | `sysfuzz`、cargo-fuzz | QEMU、CI の Linux | — | システムコール 2 時間、解析ごと 15 分 | システムコール 24 時間 |
| 長い負荷の試験 | `stress` | Virtualization.framework | — | — | 24 時間 |

### 4.2 PR ごとの 10 分の予算

| 段 | 予算 | 越えたとき |
| --- | --- | --- |
| ビルド（カーネル、ユーザーランド、試験のイメージ） | 2 分 | キャッシュを見直す（[delivery.md](delivery.md)） |
| ホストの試験（電源断の注入 1000 回を含む） | 2 分 | 重い性質を夜ごとへ移す |
| QEMU の起動と VM のシステムコールの試験 | 3 分 | 試験のイメージを分けて並べて動かす |
| 適合の試験の速い部分 | 2 分 | 速い部分の選び方を見直す |
| 余り | 1 分 | — |

QEMU がエミュレーション（TCG）になるかで大きく変わる。`ci-qemu-parity-poc` の計測で予算を見直す（[ADR-0004](../decisions/0004-two-execution-targets-vz-and-qemu.md)）。

### 4.3 試験の名前と不安定な試験

- 試験の ID は `<要件の ID>.<短い名前>`。例：`REQ-FS-003.rename_replaces_target`、`PROP-FS-002.fsync_survives_crash`。1 つの試験が複数の要件に当たるときは、主な 1 つを名前に、残りを試験の付帯の情報に書く。
- PR ごとの CI では、失敗した試験を再試行しない（再試行で隠さない）。
- 夜ごとに、その日に失敗した試験を同じ種で 3 回動かし直し、結果が割れたものを「不安定」として一覧に載せる。不安定の率 = 不安定な試験の失敗の数 / 全部の試験の実行の数。一覧に載った試験は、直すまでの持ち主を決める（試験を消す・飛ばす・期待を緩めることはしない）。

## 5. POSIX の適合

### 5.1 試験の集まりの選び方

ADR-0160 で決めた。最終の選定は `conformance-suite-poc`（E10-S1）で行う。

| 候補 | 中身 | ライセンス | 役割の推奨 |
| --- | --- | --- | --- |
| 自前の Rust の試験 | POSIX の文から書く VM のシステムコールの試験。要件の ID つき | 自前 | 主。対象の表の全部の行に 1 つ以上 |
| Open POSIX Test Suite（LTP の中） | 関数ごとのアサーションの試験 | 未検証（LTP は GPL-2.0） | 外の基準。対象の表の関数の `conformance/interfaces` の分 |
| LTP の `syscalls` | Linux のシステムコールの振る舞いの試験 | GPL-2.0 | 差分の試験の題材の候補。適合の判定には使わない（Linux に寄るため） |
| The Open Group の認証の試験 | 認証のための試験 | 未検証 | 使わない（認証は Non-goals） |

- 自前の試験を主にするのは、試験の ID に要件の ID を含められ、POSIX のどの文を確かめるかを試験ごとに書けるからである。外の試験は、自前の試験を書いた人（エージェント）の読み違いを見つける基準として使う。
- GPL の試験の道具を CI で動かすこと、結果を公開すること、試験のイメージを配ることの扱いは、法務の確認待ち（[intent.md](../intent.md) の L2・L3）。結論が出るまで、試験のイメージは配布しない（[userland-and-libc.md](userland-and-libc.md) の ADR-0132 と同じ扱い）。

### 5.2 関数ごとの対象の表

[quality.md](../quality.md) の 2.2.3 のまとまりを、関数ごとに分けた表を、この領域が持つ（正本は開発リポジトリの `conformance/targets.toml`。ここには形と例を書く）。

| 項目 | 意味 |
| --- | --- |
| 関数 | `rename` など |
| POSIX の節 | XSH の頁（例：`functions/rename.html`）と、確かめる文の要約 |
| 自前の試験 | 試験の ID の一覧 |
| 外の試験 | Open POSIX Test Suite の試験の名前の一覧 |
| 状態 | `対象`・`一部`（対象外の部分を書く）・`S2`・`対象外` |
| 対象外の理由 | 状態が `一部`・`対象外` のとき必須。例：「`O_TMPFILE` は Linux に固有」 |
| 承認 | QA の名前と日付 |

例：

| 関数 | POSIX の節 | 自前の試験 | 外の試験 | 状態 | 対象外の理由 |
| --- | --- | --- | --- | --- | --- |
| `rename` | XSH rename：新しい名前は操作の間ずっと見える。`EXDEV`・`EISDIR`・`ENOTEMPTY`・`EINVAL` | `REQ-FS-003.rename_*`（DT-FS-003 の各行） | `rename/*`（名前は PoC で確かめる） | 対象 | — |
| `fsync` | XSH fsync：データを装置へ移すまで戻らない。`EBADF`・`EINVAL`・`EIO` | `REQ-FS-002.fsync_*`、`PROP-FS-002` | `fsync/*` | 対象 | `EINTR` は眠らない設計のため起きない（試験は「起きない」を確かめる） |
| `mmap` | XSH mmap | memory の領域の試験 | `mmap/*` | 一部 | ファイルの写像は S2 |
| `pthread_create` | XSH pthread_create | — | — | S2 | ADR-0007 |

### 5.3 結果の写し方

| 外の試験の結果 | 本システムの判定 | 合格率の数え方 |
| --- | --- | --- |
| PASS | 合格 | 分子と分母 |
| FAIL | 失敗 | 分母 |
| UNRESOLVED | 失敗（調べて、試験の側の問題と分かったら、対象の表に理由を書いて対象外にする） | 分母 |
| UNSUPPORTED | 対象の表の状態が `一部`・`対象外` で理由があれば対象外。なければ失敗 | 対象外は数えない |
| UNTESTED | 対象外（理由を対象の表に書く） | 数えない |

NFR-002 の合格率 = 合格 / （合格 + 失敗）。100% を求める。対象外は、対象の表に理由と QA の承認があるものだけ。

## 6. Linux との差分の試験

ADR-0161 で決めた。

### 6.1 場

```mermaid
sequenceDiagram
  participant CI as CI の夜ごとの仕事
  participant QL as QEMU（固定した Linux のカーネル）
  participant QO as QEMU（本システム）
  participant C as 比べる道具
  CI->>QL: initramfs の /init に試験の実行の道具、作業のディスクは mkfs.ext4 で作る
  CI->>QO: 試験のイメージ（同じ試験の ELF）
  QL-->>CI: @@test の行（試験ごとの戻り値・errno・出力・作業のディレクトリの写し）
  QO-->>CI: 同じ形の行
  CI->>C: 2 つの結果と「説明のある差」の表
  C-->>CI: 差の一覧（表にあるもの、ないもの）
  CI->>CI: 表にない差が 1 つでもあれば失敗
```

- Linux のカーネルは、ディストリビューションが配る AArch64 のカーネルのイメージを、バージョンとハッシュで固定する（選び方は [delivery.md](delivery.md)）。Linux は比べる相手として動かすだけで、コードは読まない（L2）。
- 試験の実行の道具（`/test/run`）は `<os>-rt` の上の Rust の ELF なので、Linux でも `/init` としてそのまま動く（[userland-and-libc.md](userland-and-libc.md) の REQ-USER-001）。
- 両方とも同じ QEMU の CPU のモデルとコアの数（1 と 4）で動かす。

### 6.2 比べるもの

試験のプログラムは、比べてよい事実だけを出す。PID、inode の番号、時刻、番地は、そのまま出さず、関係（「子の PID は親の PID と違う」「2 つの名前が同じ inode を指す」）にして出す。

| 比べるもの | 例 |
| --- | --- |
| 戻り値と `errno` の名前 | `rename → -1 ENOTEMPTY` |
| 出力の行 | 試験が `@@test` の `case` の付帯の情報に書く事実 |
| 終了の状態とシグナル | `exit 0`、`signal SIGPIPE` |
| 作業のディレクトリ（`/scratch`）の写し | 名前のバイト順の並びで、種類・mode・リンクの数・大きさ・中身の SHA-256（inode の番号と時刻は除く） |
| 呼ばれた未実装の番号 | 本システムの側だけ。差ではなく付帯の情報として残す（[syscalls-and-abi.md](syscalls-and-abi.md)） |

`getdents64` の並びは、ファイルシステムごとに違う（ext4 と自前の形）。試験は並べ替えてから出す。

### 6.3 「説明のある差」の表

| 項目 | 意味 |
| --- | --- |
| ID | `DIFF-NNN` |
| 試験の型 | 当てはまる試験の ID の型（例：`REQ-USER-*.uname_*`） |
| 項目 | 差の出る項目（戻り値、`errno`、出力の行の名前、写しの項目） |
| Linux | Linux の値 |
| 本システム | 本システムの値 |
| POSIX の根拠 | 該当の頁と、規格が何を言っているか（「決めない」「実装が決める」「本システムの側を求める」） |
| 承認 | QA の名前と日付 |
| 見直しの日 | 1 年以内 |

規則：

- POSIX が Linux の側の振る舞いを求めているなら、表に足さずに本システムを直す。
- 表への行の追加はエージェントに任せない（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。エージェントは草案を書き、QA が承認する。
- 表にない差は、試験の失敗として扱う（ADR-0005）。

最初の候補（QA の承認を待つ）：

| ID | 試験の型 | 項目 | Linux | 本システム | POSIX の根拠 |
| --- | --- | --- | --- | --- | --- |
| DIFF-001 | `uname` の試験 | `sysname`・`release`・`version` | Linux の値 | `<os>` とバージョン（[userland-and-libc.md](userland-and-libc.md) の 7 節） | 値は実装が決める（sys/utsname.h） |
| DIFF-002 | `mount` の試験 | 戻り値 | root なら成功 | `EPERM`（[filesystem.md](filesystem.md) の 4.3 節） | `mount` は POSIX にない |
| DIFF-003 | `/proc` を読む試験 | 読めるファイル | 多い | 最小の 4 つ（[filesystem.md](filesystem.md) の 4.6 節） | `/proc` は POSIX にない |
| DIFF-004 | `st_dev` を比べる試験 | `st_dev` の値 | ext4 の装置の番号 | 本システムの装置の番号 | 値は実装が決める |

## 7. 電源断の注入

ADR-0162 で決めた。PROP-FS-001〜005 を確かめる（[filesystem.md](filesystem.md) の 12 節）。

### 7.1 流れ

```mermaid
sequenceDiagram
  participant G as 操作の列の生成（種）
  participant F as ファイルシステムの crate
  participant R as 記録の装置
  participant X as 壊れた像の生成
  participant O as 判定
  G->>F: 作る・書く・切り詰め・rename・unlink・fsync など 50〜200 個
  F->>R: 書き込み（ブロック番号と中身）とフラッシュ
  G->>O: 見本の木（確定の境ごと）と fsync の時点
  R->>X: 記録の全部
  X->>X: 切る点を選ぶ。最後のフラッシュの後の書き込みは部分集合だけ残す。10% で 1 つを 512 バイトで切る
  X->>F: 壊れた像で上げる（再生、軽い検査、孤児の一覧）
  F->>O: 再生の後の木、全体の fsck の結果
  O->>O: fsck が通る、木が見本のどれかに一致、fsync した中身が残る
```

### 7.2 判定

- 確定の境ごとに、見本（メモリの中の単純な木）の写し S0、S1、… を取る。一度にジャーナルにいる取引は 1 つ（[ADR-0071](../decisions/0071-journal-format-and-commit-protocol.md)）なので、切った点で安定している最後の確定を c とすると、再生の後の木は Sc か Sc+1 のどちらかに一致しなければならない。
- 上の一致は、メタデータ（名前、種類、リンクの数、大きさ、mode）で比べる。データの中身は、確定の境の後に本来の場所で上書きしたブロックだけ、ブロックごと（切れを入れたときは 512 バイトごと）に古い中身か新しい中身のどちらかを許す。それ以外のブロックは見本と同じでなければならない。
- `fsync` が返った時点が c 以前にあれば、そのファイルの中身と大きさが、その時点以降のものであることを、上の一致が保証する（PROP-FS-002）。
- 全体の `fsck` が通る（PROP-FS-001）。孤児の一覧の処理の後、漏れたブロックと inode が 0（PROP-FS-006）。
- 再生の途中でもう一度切る（2 回の電源断）注入を 10% に入れる（PROP-FS-004）。

### 7.3 数字

| 項目 | 値 |
| --- | --- |
| 像の大きさ | 16 MiB（4096 ブロック、ジャーナル 256 ブロック、inode 1024 個）。小さくして、空きの不足と取引の分割を多く起こす |
| 1 回の操作の列 | 50〜200 個 |
| 夜ごとの回数 | 10 万回（PR ごとに 1000 回） |
| 1 回の時間の目標 | 20 ms 以下（10 万回を 8 並びで約 4 分） |
| 失敗したとき | 種と、縮めた操作の列（proptest の縮小）と、切った点を記録する |

### 7.4 試験が効いていることの確認

月に 1 回、わざと壊したビルド（ADR-0071 の (5) の後のフラッシュを抜く、確定の前に本来の場所に書く、解放の取り置きを外す）で注入を動かし、1 万回以内に違反を見つけることを確かめる。見つけられなければ、操作の列の生成か判定を直す。

### 7.5 VM での電源断

ホストの注入は、virtio-blk のドライバのフラッシュの順序の誤りを見つけられない。夜ごとに QEMU で書き込みの負荷をかけ、ランダムな時刻に QEMU を止めて、次の起動の DT-FS-001 の行とホストの `fsck` を確かめる（50 回）。

## 8. ファジング

ADR-0164 で決めた。狙う所の選び方と脅威のモデルは [security.md](security.md)。

### 8.1 システムコールのファジング

客の中の Rust の道具 `sysfuzz` が、種から呼び出しの列を作る。

| 引数の型 | 作る値 |
| --- | --- |
| 記述子 | 開いている記述子、閉じた番号、-1、1024 以上 |
| ユーザーの番地 | 正しい緩衝、NULL、写していないページ、カーネルの番地（`0xffff_0000_0000_0000` 以上）、写した範囲の終わりをまたぐ、ユーザーの空間の最後のページ |
| 大きさ | 0、1、4096、正しい緩衝より 1 大きい、`SIZE_MAX` に近い値 |
| 旗 | 決めたビット、全部のビット、知らないビット |
| パス | 空、`PATH_MAX` ちょうど・超え、`..` の連続、途中の NUL がない長い列 |

判定：

1. **パニック**：起動器がパニックの印（[observability.md](observability.md)）を見つけたら失敗。
2. **カーネルのメモリの漏れ**：カーネルは、起動のときに決めた見張りの値（毎回の起動で乱数から作る 16 バイト）で埋めたページを持つ。`sysfuzz` は、ユーザーに返ってきた全部の緩衝に見張りの値がないかを調べる。見張りの値はファジングの結果の行に出さず、カーネルが起動の引数で道具に渡す。
3. **表にない `errno`**：`syscall_table` の各行の「返しうる `errno`」の一覧（[syscalls-and-abi.md](syscalls-and-abi.md)）にない値が返ったら失敗。
4. **無応答**：30 秒進まなければ失敗（起動器の時間の上限より短く、道具の中の見張りで知らせる）。

- `sysfuzz` は 1000 回ごとに `fork` した子で動かし、子が殺されても続ける。
- 失敗したら、種と、最後の 1000 回の呼び出しの列を結果の行に出し、縮めた列を試験として足す。
- S1 は網羅の帰還（どの道筋を通ったか）を持たない。S2 で QEMU の側でカーネルの命令の番地を集める案を検討する（10 節）。

### 8.2 入力の解析のファジング

ホストで cargo-fuzz を、デバイスツリー、ELF、ディスクの像（ファイルシステムの crate）、起動の引数の解析の 4 つに当てる。判定はパニックしないこと（PROP-FS-008 など）。夜ごとにそれぞれ 15 分、見つけた入力を回帰の試験の集まりに足す。

## 9. 長い負荷の試験

| 項目 | 決めたこと |
| --- | --- |
| 場 | 手元の Virtualization.framework、4 コア、512 MiB、試験のイメージ |
| 負荷 | `stress` が、fork と exec と exit と wait の繰り返し、ファイルの作成・書き込み・`fsync`・削除、パイプの読み書き、シグナルの送受を、4 つの組で並べて動かす |
| 記録 | 60 秒ごとに、空きページの数（`/proc/meminfo`）、プロセスの数、ゾンビの数を `@@test` の `metric` の行で出す |
| パニック | 0 |
| 空きページの減り続け | 最初の 1 時間を除き、1 時間ごとの最小値を並べた直線の傾きが、全ページの 0.05%/時 より緩く、最後の 1 時間の最小値が最初の 1 時間の最小値より全ページの 1% 以上少なくない |
| ゾンビの残り | 負荷を止めて 10 秒後に 0 |

基準の値は QA の承認を待つ。値の根拠（バッファキャッシュが埋まるまでの減り）は、最初の 24 時間の実行で見直す。

## 10. 試験の結果の受け渡し

ADR-0163 で決めた。

### 10.1 行の形

客は、コンソールに `@@test ` で始まる 1 行の JSON を書く。1 行は 4096 バイト以下で、1 回の `write` で書く。

| 出来事 | 書く者 | 例 |
| --- | --- | --- |
| `begin` | 試験の実行の道具 | `@@test {"v":1,"ev":"begin","suite":"vm-syscall","seed":12345}` |
| `case` | 同上 | `@@test {"v":1,"ev":"case","id":"REQ-FS-003.rename_replaces_target","st":"pass","ms":12}` |
| `metric` | `stress` | `@@test {"v":1,"ev":"metric","t":3600,"free_pages":101234,"procs":37,"zombies":0}` |
| `end` | 試験の実行の道具 | `@@test {"v":1,"ev":"end","pass":812,"fail":0,"skip":4}` |
| `exit` | init（試験の形） | `@@test {"v":1,"ev":"exit","status":0}` |

- `st` は `pass`・`fail`・`skip`。`fail` には `why`（期待と実際の 1 行）を付ける。
- コンソールの 1 回の `write` は、ほかの書き込みと混ざらない（[terminals-and-shell.md](terminals-and-shell.md) と [devices-and-drivers.md](devices-and-drivers.md) への要件）。カーネルの記録の行は、行の間に入ってよい。
- 電源を切る前に、コンソールの送りの仮想キューを空にする（[boot-and-platform.md](boot-and-platform.md) の電源の切断の手順にある「記録のリングを流しきる」に、コンソールの送りを含める要件）。

### 10.2 終了の符号

```mermaid
stateDiagram-v2
  [*] --> Running: VM を起動した
  [*] --> StartFailed: VM を起動できない
  Running --> Panicked: パニックの印を見た
  Running --> TimedOut: 時間の上限
  Running --> PoweredOff: 客が電源を切った
  PoweredOff --> Passed: exit の status 0 で、end の fail 0
  PoweredOff --> Failed: exit の status が 0 でない、または end の fail が 1 以上
  PoweredOff --> NoResult: 試験の形なのに exit の行がない
  PoweredOff --> Passed: 試験の形でない（対話の後の電源の切断）
```

| 終わり方 | 終了の符号 |
| --- | --- |
| 合格、または試験の形でない電源の切断 | 0 |
| 失敗（`exit` の `status` が 0 でない、または `end` の `fail` が 1 以上） | 1 |
| VM を起動できない | 2（ADR-0012） |
| 試験の形なのに `exit` の行がないまま電源が切れた | 3 |
| パニックの印を見た | 4 |
| 時間の上限 | 124（ADR-0012） |

起動器は、`@@test` の行を抜き出した `results.jsonl` を、1 回の実行のディレクトリに、コンソールの全部の記録と並べて残す（ADR-0012）。試験の形かどうかは、起動器が起動の引数に試験の引数を入れたかで決める。試験の引数の名前は、[boot-and-platform.md](boot-and-platform.md) の `test=` と [terminals-and-shell.md](terminals-and-shell.md) の `<os>.run=` に分かれており、揃えるまで決めない（14 節）。

## 11. 例：ある夜の実行

| 段 | 数字 | 結果 |
| --- | --- | --- |
| VM のシステムコールの試験（QEMU、4 コア） | 812 件、合格 812、対象外 4（S2 の `pthread_*` の前提の試験） | 終了の符号 0、7 分 |
| 適合の試験の全部 | 1460 件（自前 830、外 630）。外の 630 のうち UNSUPPORTED 41（対象の表の理由あり）、UNRESOLVED 2 | 合格率 = 1417 / 1419。UNRESOLVED の 2 件は失敗として数え、NFR-002 を満たさない。翌朝、持ち主が調べる |
| 差分の試験 | 812 件のうち差 9 件。DIFF-001 に当たる 3、DIFF-004 に当たる 5、表にない 1（`renameat` の `EINVAL` と `EISDIR` の取り違え） | 失敗。表にない 1 件を、試験の ID・両方の値・POSIX の rename の頁つきで報告 |
| 電源断の注入 | 10 万回、違反 0、平均 14 ms/回、8 並びで 3 分 | 合格 |
| システムコールのファジング | 2 時間、約 4100 万回の呼び出し、パニック 0、見張りの漏れ 0、表にない `errno` 1 件（`lseek` の `whence` = 5 で `EINVAL` でなく 0） | 失敗。種 `0x9e3779b9` と縮めた 3 回の列を試験として足す |

ここで、表にない差の 1 件をエージェントが直すときは、まず POSIX の rename の頁で `EINVAL` と `EISDIR` の条件を確かめる。Linux に合わせるのでなく、POSIX の文に合わせて直す。POSIX が両方を許すなら、DIFF の行の草案を書いて QA に渡す（[quality.md](../quality.md) の 2.3 節）。

## 12. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 試験の途中でパニック | パニックの印 | 終了の符号 4。クラッシュの記録を実行のディレクトリに残す | [runbooks の kernel-panic-triage](../runbooks/kernel-panic-triage.md) |
| 結果の行が壊れている（JSON として読めない） | 起動器の抜き出し | その行を捨てて記録し、`exit` がなければ 3 | 道具を直す |
| 夜ごとの仕事が途中で止まる | CI の時間の上限 | その段を失敗とし、残りの段は動かす | 次の夜 |
| Linux の側の起動に失敗 | 差分の試験の Linux の側の終了の符号 | 差分の試験を「動かせなかった」とし、失敗として数える | 固定の Linux のイメージを確かめる |
| 電源断の注入の 1 回が 1 秒を超える | 注入の道具の見張り | その種を「遅い」と記録して続ける | 種で再現して調べる |

## 13. 上限

| 項目 | 値 |
| --- | --- |
| 結果の 1 行 | 4096 バイト |
| PR ごとの CI | 10 分 |
| 夜ごとの合計 | 6 時間以内（目安。費用は [capacity.md](capacity.md)） |
| 「説明のある差」の行の見直し | 1 年以内 |
| 電源断の注入の 1 回 | 1 秒（超えたら遅いとして記録） |

## 14. セキュリティ

- 見張りの値は毎回の起動で変え、結果の行と記録に出さない。漏れを見つけたら、どの緩衝から見つけたかだけを出す。
- 試験のイメージは合成のデータだけで作る（AGENTS.md）。
- ファジングで見つけた、隔離を破る入力（カーネルのメモリを読めた）は、公開の CI の記録に詳細を出さず、[security.md](security.md) の手順で扱う。

## 15. テスト

この領域の仕組み自体の試験：

| ID | 内容 |
| --- | --- |
| PROP-CONF-001 | 起動器の終了の符号は、10.2 節の表の 6 行のどれかに一致する（わざと合格・失敗・結果なし・パニック・時間切れ・起動の失敗を起こす試験） |
| PROP-CONF-002 | わざと壊したファイルシステムのビルドで、電源断の注入が 1 万回以内に違反を見つける（7.4 節） |
| PROP-CONF-003 | 比べる道具は、「説明のある差」の表にない差を必ず失敗にし、表にある差だけを通す（作った 2 つの結果の組での単体の試験） |
| PROP-CONF-004 | 同じ種の電源断の注入とファジングは、同じ結果を出す |
| DT-CONF-001 | 5.3 節の結果の写し方の 5 行を、作った結果の組で確かめる |

## 16. Story の候補

| Story | 中身 | 要件 |
| --- | --- | --- |
| E1-S7 | 結果の行の形、起動器の終了の符号（起動器の側）、init の試験の形との接続 | REQ-CONF-007、PROP-CONF-001、ADR-0163 |
| E10-S1 | `conformance-suite-poc`：試験の集まりの選定、関数ごとの対象の表の最初のバージョン、結果の写し方 | REQ-CONF-001、DT-CONF-001 |
| E10-S2 | musl で試験の道具を作る仕組み（[userland-and-libc.md](userland-and-libc.md)） | REQ-USER-004 |
| E10-S3 | Linux との差分の試験の場、比べる道具、「説明のある差」の表 | REQ-CONF-002、PROP-CONF-003 |
| E10-S4 | 電源断の注入の夜ごとの実行、試験が効いていることの確認、VM での電源断 | REQ-CONF-003、PROP-CONF-002・004 |
| E10-S5 | `sysfuzz` と見張りの値、入力の解析のファジング | REQ-CONF-004 |
| E10-S6 | `stress` と記録、合格の基準の判定 | REQ-CONF-005 |

## 17. 未解決の問い

| 問い | 選択肢 | 推奨 | 決める人 |
| --- | --- | --- | --- |
| GPL の試験の道具（Open POSIX Test Suite、LTP）を CI で動かし、結果を公開してよいか。Linux のカーネルを比べる相手として動かすことの扱い | — | 法務の結論まで、結果の要約（合格の数）だけを公開し、試験のイメージは配らない | 法務の確認待ち（L2・L3） |
| 試験の引数の名前 | `test=`（boot-and-platform）、`<os>.run=`（terminals-and-shell） | どちらかに揃える。起動器が作る値なので、boot-and-platform の起動の引数の表を正にする | Dev（テックリード） |
| 網羅の帰還つきのファジング | (a) S1 は帰還なし、(b) QEMU の側でカーネルの命令の番地を集める | (a)。S2 で (b) を検討 | Dev |
| 長い負荷の試験の基準の値 | 9 節の値 | 最初の 24 時間の実行で見直す | QA |
| 適合の試験の速い部分の選び方 | (a) 1 本 1 秒未満、(b) 変えた領域に関わるもの | (a) から始め、予算が足りなければ (b) を足す | QA |

## 18. quality.md・runbooks・data-model への項目

- **quality.md**：2.2.2 に PROP-CONF-001〜004 と DT-CONF-001 を足す。2.2.3 の表の後に「関数ごとの表の正本は conformance-and-testing の領域（`conformance/targets.toml`）」と足す。2.3 の確認ループに「失敗したら `results.jsonl` の `why` から読む」を足す。5 節の E10 の合格の基準に、REQ-CONF-001〜005 の数字を足す。
- **runbooks**：夜ごとの試験の SLI（適合の合格率、表にない差の数、電源断の注入の違反、ファジングの見つけた数、不安定の率）と、失敗したときの持ち主の決め方を書く。終了の符号 3・4 を kernel-panic-triage の入口に足す。
- **data-model**：結果の行の形（10.1 節）、「説明のある差」の表の項目（6.3 節）、関数ごとの対象の表の項目（5.2 節）を書く。
- **ADR-0012 の注**：終了の符号 1・3・4 を足したことを、起動器の領域（boot-and-platform か delivery）で参照する。
