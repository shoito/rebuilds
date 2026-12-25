# Workspace and files: VS Code

`workspace-host` と `exec-protocol`、ファイルの一覧と操作、監視、除外、名前の扱い、フォルダー全体の検索と置き換えの設計。全体像は [README.md](README.md) にある。

## 1. 範囲

この領域が持つもの：

- `workspace-host` の中のファイルの部品と、起動・停止
- `exec-protocol` の枠、組、クレジット、再接続（[ADR-0030](../decisions/0030-exec-protocol-multiplexing-and-resume.md)）
- 監視（[ADR-0031](../decisions/0031-watch-events-as-hints-and-rescan.md)）と、ファイル名の一覧 `file-index`
- `WorkspaceUri` と、同じファイルかどうかの判断（[ADR-0032](../decisions/0032-file-identity-names-and-case.md)）
- 作成、名前の変更、移動、コピー、削除
- フォルダー全体の検索と置き換え（[ADR-0033](../decisions/0033-folder-search-by-streaming-scan-and-journaled-replace.md)）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 指紋の比べ方、保存、競合の表 | [durability-and-recovery.md](durability-and-recovery.md) |
| 文字コードと改行、文書の中の検索 | [editor-core.md](editor-core.md)（[ADR-0017](../decisions/0017-text-encodings-and-lossless-open.md)） |
| ウィンドウとフォルダーの対応、一覧の画面の部品、プロセスの再起動（DT-WB-003） | [workbench-and-settings.md](workbench-and-settings.md)（[ADR-0025](../decisions/0025-window-per-workspace-and-ui-state.md)） |
| 信頼、`spawn-guard`、拡張のパスの権限 | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| 複数のファイルの書き換えの確認とバックアップ | [language-features.md](language-features.md)（`bulk-edit`。[ADR-0048](../decisions/0048-applying-workspace-edits.md)）、[ai-agent-editing.md](ai-agent-editing.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-004 | 10 万ファイルで、拡張なしの合計 700 MB、操作のない時の CPU 平均 1% 以下 |
| NFR-005 | 監視が通知を失っても、上書きと消失につながらない |
| NFR-007 | 10 万ファイル・2 GB で、最初の結果 p95 500ms、すべて 5 秒 |
| NFR-015 | サービスなしで動く |
| intent | 実行側の境界を守る。S1 はフォルダー 1 つ（ADR-0025） |

この領域の要件：

- **REQ-WS-001**：監視の通知を何割失っても、静かになった後の一覧と文書の状態が実物と一致する。
- **REQ-WS-002**：1 つの実体のファイルに、2 つの文書を作らない。
- **REQ-WS-003**：検索と一覧が何かを省いたら、数と理由を示す。
- **REQ-WS-004**：すでにあるファイルをたずねずに上書き・削除しない。
- **REQ-WS-005**：`workspace-host` が落ちても編集は続き、起動し直した後に、開いている文書の状態が自動で合う。

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-23 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 監視 | フォルダーの下のすべてを見る監視と、1 か所だけの監視で、別の部品を使う。除外は設定。見る先がない時は 5 秒ごとに見る形に落とす | [wiki](https://github.com/microsoft/vscode/wiki/File-Watcher-Internals) |
| オーバーフローとまとめ | 上のページに書かれていない | **未検証** |
| 検索 | ripgrep を使う。`.gitignore` と除外の設定に従うのが既定 | [Basic editing](https://code.visualstudio.com/docs/editing/codebasics) |
| 置き換え | 差分を表示してから、すべて・ファイルごと・1 件ごとに置き換える | 同上 |
| 検索の件数上限、未保存の文書の扱い | 上のページに書かれていない | **未検証** |
| 複数のルート | 1 つのウィンドウに複数のフォルダーを追加できる | [Multi-root](https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces) |

意図した違い：OS の監視は 1 つだけにし、拡張ごとに作らない。オーバーフローを普通の入力として扱う。

## 4. 設計

### 4.1 部品

`workspace-host` の中の、この領域の部品。`main` との間は `exec-protocol` だけである。

```mermaid
flowchart LR
    main["main<br/>文書・ウィンドウ"]
    xp["exec-protocol<br/>組とクレジット"]
    fs["fs-service<br/>読む・操作する"]
    save["safe-save<br/>（保存の領域）"]
    watch["watcher<br/>通知をまとめる"]
    idx["file-index<br/>名前の一覧"]
    search["search-core<br/>走査"]
    subs["購読する者<br/>Git・LSP・拡張"]
    disk[("フォルダー")]

    main <--> xp
    xp <--> fs
    xp <--> save
    xp <--> search
    watch --> idx
    watch --> xp
    watch --> subs
    idx --> search
    fs <--> disk
    save <--> disk
    disk -->|"OS の知らせ"| watch
    search --> disk
```

- ファイルを開くのは `fs-service` の 1 つの関数だけにする。ルートのハンドルから、部品ごとにリンクを確認しながら降りる（`open_beneath`）。拡張と AI のツールには、ルートの外へ出るリンクを拒否する形を渡す。文字列のパスを先に検査してから開く書き方は、間にリンクを差し替えられるので禁じる。
- `workspace-host` は、`extension-host`（最大 2 つ）と隔離のプロセス（最大 8 つ）の親になる。起動し、終わりとハートビートを見て、`main` に通知する。期限と再起動の決まりは [extension-host-and-api.md](extension-host-and-api.md) が持つ。止める印を置く共有領域も、起動時にここで作って渡す。
- ワークスペースの設定のファイルは、変わった通知と一緒に全文を `main` に送る（[workbench-and-settings.md](workbench-and-settings.md)）。
- ルートフォルダーの ID を持ち、ルートが消えたか置き換わったら `main` に通知する（[ADR-0074](../decisions/0074-trust-record-identity-and-revocation.md)）。

### 4.2 `exec-protocol`

| 組 | 例 | あふれた時 |
| --- | --- | --- |
| `control` | ハートビート、取り消し、バージョンの交わし | あふれない大きさに限る |
| `interactive` | 開く、保存、端末の入力、補完 | 送り手を待たせる。捨てない |
| `view` | 端末のコマ、Git の状態、一覧の変化 | 古いものを新しいもので置き換える |
| `bulk` | 検索結果、ファイルの中身、コピーの全文 | クレジットで止める |

接続のステートマシン。表が正で、図は要約である。

| 今 | イベント | 次 | 画面 |
| --- | --- | --- | --- |
| `connecting` | バージョンが合う | `ready` | — |
| `connecting` | 大きい番号が合わない | `failed` | 理由を示す。S1 では同じアプリなので起きない |
| `ready` | 15 秒の無応答、経路が切れた | `lost` | 「ファイルの操作は待っています」。編集は続く |
| `ready` | プロセスの終了 | `restarting` | 同上 |
| `lost` | つながり、`host_epoch` が同じ | `ready` | 続きの番号から再送する |
| `lost` | つながり、`host_epoch` が違う | `resync` | — |
| `restarting` | 起動し直した（待ちは [workbench-and-settings.md](workbench-and-settings.md) の DT-WB-003） | `resync` | — |
| `restarting` | 10 分に 5 回落ちた | `failed` | 「もう一度」のボタン |
| `resync` | 購読を作り直し、文書を比べ終えた | `ready` | 帯を消す |

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> ready: バージョンが合う
    connecting --> failed: 合わない
    ready --> lost: 無応答・切断
    ready --> restarting: プロセスの終了
    lost --> ready: 同じ host_epoch
    lost --> resync: 違う host_epoch
    restarting --> resync: 起動し直した
    restarting --> failed: 10 分に 5 回
    resync --> ready: 比べ終えた
    failed --> connecting: もう一度
```

- `resync` で `main` は、開いている文書ごとに、`WorkspaceUri` と最後に知っている指紋を送る。`workspace-host` は実物と比べ、違うものだけを返す。落ちている間の変更も、ここで見つかる。
- `op_id` の結果を失った保存は [durability-and-recovery.md](durability-and-recovery.md) の DT-DUR-003 で解く。作成と名前の変更は、行き先のファイルの ID を見て、済んだかを決める。

### 4.3 監視

OS ごとの違い：

| OS | 仕組み | オーバーフローの通知方法 | ため |
| --- | --- | --- | --- |
| macOS | FSEvents（ファイル単位）。ルートに 1 本 | `MustScanSubDirs` の印と場所 | OS が持つ |
| Windows | `ReadDirectoryChangesW`。ルートに 1 本 | 0 バイト、`ERROR_NOTIFY_ENUM_DIR`。場所は分からない | 1 MiB。ネットワークの共有は 64 KB |
| Linux（CI だけ） | inotify。フォルダーごと | `IN_Q_OVERFLOW` | OS の設定。数の上限がある（**未検証**） |

**DT-WS-001**（まとめた通知の 1 つのパス P についての判断。上から見て、最初に当たった行）：

| # | 実物を見た結果 | 判断 | 開いている文書へ |
| --- | --- | --- | --- |
| 1 | オーバーフローの印がある | その場所の下（分からなければルート）を走査し直す。開いている文書を先に見る | 走査結果で 2〜8 行目 |
| 2 | P が除外の中 | 捨てる | 開いていれば 3 行目から見る |
| 3 | P があり、ID・大きさ・時刻が同じ。時刻が、最後に読んだ時の 2 秒以上前 | 変化なし | — |
| 4 | P があり、コンテンツハッシュが、知っている指紋と同じ | 指紋の時刻だけを直す。自分の保存も、ここに当たる | — |
| 5 | P があり、ハッシュが違う | 中身の変更。ID が変わっていても同じ（置き換えの保存） | `disk_changed` |
| 6 | P がなく、500ms の間に、同じ ID と同じ中身が Q に現れた | 移動 | Q に付いて行く |
| 7 | P がなく、500ms の間に P が戻った | 3〜5 行目で見直す | 同じ |
| 8 | P がないまま | 削除 | `disk_deleted` |

- 3 行目の「2 秒以上前」は、時刻の粗いファイルシステムへの備えである。読んだ直後に同じ時刻で書かれた変更を見落とさない。
- ハッシュまで見るのは、開いている文書だけ（最大 100）。ほかは 3 行目に当たらなければ「変わった」とする。
- `disk_changed` と `disk_deleted` の先は DT-DUR-001 が決める。

通知のバッチから画面までの時間。値はローカルのマシンでの目標である。

```mermaid
sequenceDiagram
    participant D as ディスク
    participant W as watcher
    participant I as file-index
    participant M as main
    participant G as Git の部品

    D--)W: 最初の通知（0ms）
    D--)W: 続きの通知
    Note over W: 100ms まとめる（続けば 500ms で区切る）
    W->>D: 開いている文書を先に読む（100ms）
    W--)M: disk_changed（120ms）
    W->>I: ほかのパスを直す
    I--)M: 見えているノードの変化（150ms）
    W--)G: きっかけ（Git の側で 300ms 静まるのを待つ）
```

### 4.4 除外

3 つの除外を分ける。混ぜると、「一覧に出ないので、変わったことに気づかない」が起きる。

| 除外 | 既定 | 効く所 |
| --- | --- | --- |
| 一覧に出さない | `.git`、`.DS_Store`、`Thumbs.db` | 一覧、名前での移動 |
| 監視しない | `node_modules`、`.git` の中の `objects`・`logs`、利用者の設定 | 監視、`file-index` |
| 検索しない | 監視しないもの、`.gitignore` に当たるもの、利用者の設定 | 検索、置き換え |

- `.gitignore` は自分の crate（`ignore`）で読む。Git を起動しないので、信頼の前も効く。
- `.git` の `HEAD`・`index`・`refs`・`packed-refs` と、途中の操作の印は、除外の外にする（[git.md](git.md) の 4.2 節）。
- 監視しないフォルダーは、開いた時に 1 回読み、「自動では更新しない」と示す。中のファイルを開いた時は、そのファイルだけを 5 秒ごとに見る。
- 拡張と言語サーバーの購読は、この監視の結果から絞って渡す。監視しない場所の通知は渡らない。

`file-index` は、名前、種類、親だけを持つ。10 万ファイルで、1 件 約 100 バイトとして約 10 MB である。大きさ・時刻・ID も持つ監視の表を合わせて、1 件 約 500 バイト・50 MB の予算（[performance-and-capacity.md](performance-and-capacity.md)）に収める。

### 4.5 ファイルの操作と名前

**DT-WS-002**（操作 × 行き先・名前の状態）：

| # | 操作 | 状態 | 扱い |
| --- | --- | --- | --- |
| 1 | 作成 | 行き先がない | 「あれば失敗」の指定で作る。間に別の者が作っても上書きしない |
| 2 | 作成・移動・コピー | 行き先がある | 書かない。名前を変えるか、置き換えるかをたずねる。置き換えるなら、前のものをゴミ箱へ移してから |
| 3 | 名前の変更 | 行き先が同じ ID（大小だけの変更） | 変える |
| 4 | 名前の変更・移動 | 行き先がない | 「あれば失敗」の指定で変える（macOS は `RENAME_EXCL`、Windows は上書きの指定なし） |
| 5 | 移動 | 別のボリューム | コピーして、ハッシュを比べ、元をゴミ箱へ |
| 6 | 削除 | ゴミ箱が使える | ゴミ箱へ。中に未保存の文書があれば、先に示す |
| 7 | 削除 | ゴミ箱がない（多くの共有） | 「戻せない」と示してたずね、消す |
| 8 | 作成・名前の変更 | OS で使えない名前、255 を超える長さ | 行う前に拒否し、使えない文字を示す |
| 9 | 作成・名前の変更 | ほかの OS で使えない名前、大小だけ違う名前が同じフォルダーにある | 行う。通知する |
| 10 | 開く | リンクの先がルートの外 | 利用者には、外であることを示して開く。拡張には拒否する |
| 11 | 開く | 同じ ID の文書がもうある | その文書を表示する |
| 12 | 開く | 通常のファイルでない（パイプ、装置、`CON`） | 開かない |

- 名前の変更と移動では、開いている文書の `WorkspaceUri` を先に付け替え、復元の記録も付いて行く。
- 作成・名前の変更・移動は、1 回で取り消せる。取り消しも同じ表に従う。削除の取り消しは、ゴミ箱から戻せる時だけ出す。
- 言語サーバーがファイル名の変更に合わせて参照を直す働きは、language-features の `bulk-edit` に任せる。

### 4.6 検索

1. 語と範囲を受け、`main` は未保存の文書を自分のスナップショットで検索する。同時に、その一覧を `workspace-host` に渡す。
2. `workspace-host` は `file-index` の順に、最大 8 スレッドで読む。一覧が古い印（オーバーフローの後）なら、フォルダーを自分で歩く。
3. 1 件ごとに、文字コードを ADR-0017 の順で決め、UTF-8 に直して比べる。Shift_JIS のファイルにも、日本語の語が当たる。
4. 100 件か 50ms ごとに `bulk` で送る。結果は、場所、前後の文（1 行 250 文字まで）、指紋を持つ。
5. 新しい語が来たら、前の検索を 50ms 以内に止める。
6. 終わりに、省いた数を理由ごとに送る。

| 省くもの | 線 | 示し方 |
| --- | --- | --- |
| 大きいファイル | 50 MB 超 | 数。1 回だけ含められる |
| 二進のファイル | 最初の 8 KB に NUL（UTF-16 と分かったものを除く） | 数 |
| 読めないファイル | 権限、ほかのプログラムのロック | 数と一覧 |
| 件数 | 2 万件 | 止めて「まだある」 |
| 除外の規則 | 4.4 節 | 「除外が効いている」の印と、切るボタン |

### 4.7 置き換え

予告から取り消しまで。途中で止まった時の経路も描く。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant M as main
    participant W as workspace-host
    participant K as バックアップの保存先
    participant D as ディスク

    U->>M: 置き換えの予告
    M->>W: 検索（指紋付き）
    W-->>M: ファイルごとの差分と指紋
    U->>M: 実行
    M->>W: bulk-edit（変わったものは飛ばす）
    W->>K: 前の中身と予定の一覧
    loop 開いていないファイルごと
        W->>D: 指紋を比べて safe-save
        W->>K: 済みの印
    end
    W-->>M: 済み・飛ばした・失敗の一覧
    M->>M: 開いている文書に Transaction（未保存のまま）
    M-->>U: 結果と「まとめて戻す」
    Note over W,K: 途中で落ちたら、次の起動で一覧を読み、続けるか戻すかをたずねる
```

### 4.8 例：3,000 ファイルが変わる `git switch` で、Windows の監視があふれる

10 万ファイルのフォルダーで、`git switch` が 3,000 ファイルを書き換える。利用者は 12 の文書を開いていて、1 つ（`app.ts`）が未保存。

| 時刻 | 起きること |
| --- | --- |
| 0ms | Git が書き始める。1 ファイルにつき、削除・作成・変更で約 4 件の通知。合計 約 1.2 万件 |
| — | 1 件は、先頭の 12 バイトと、平均 60 文字の UTF-16 の名前で約 132 バイト。1 MiB のバッファは約 7,900 件で満ちる |
| 約 400ms | 読むのが間に合わず、あふれた。0 バイトが返る。バッファの中身はすべて失われた |
| 400ms | DT-WS-001 の 1 行目。場所が分からないので、ルートのすべてを走査する印を付ける |
| 410〜430ms | 開いている 12 文書を先に見る。5 つが変わっていた。4 つは未保存でないので読み直す。`app.ts` は競合の印が付く |
| 430ms〜2.5 秒 | 10 万件の名前・大きさ・時刻を読む（毎秒 5 万件と置く。未検証）。Git がまだ書いていれば、その後の通知で続きを見る |
| 2.6 秒 | 一覧が合う。Git の状態の更新は 1 回だけ動く |

- 通知の 100% を失っても、利用者に見える違いは、一覧が 2 秒遅れることだけである。開いている文書は 0.5 秒以内に合う。
- 仮に、開いている文書の通知も走査も失われていても、`app.ts` を保存する時に指紋が違い、上書きにならない。

### 4.9 例：NFR-007 の内訳

10 万ファイル・2 GB を 5 秒で読むには、合計で毎秒 400 MB、毎秒 2 万ファイルを開く必要がある。8 スレッドなら、1 スレッドで毎秒 2,500 ファイル、**1 ファイルに使えるのは 0.4ms** である。平均 20 KB を読むのに 0.05ms（1 スレッド 毎秒 400 MB）なら、開く・閉じる・文字コードの判断に 0.35ms 残る。`ref-win` のウイルス対策が 1 回の開きに 0.3ms を足せば、予算をほぼ使い切る。`large-workspace-poc` で最初に測るのは、この数である。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `workspace-host` の異常終了 | プロセスの終了 | 編集は続く。保存・検索・一覧の操作は「待ち」。端末・言語サーバー・拡張は終わる | 起動し直して `resync`（4.2 節） |
| 監視のオーバーフロー | OS の印 | 走査し直す | 自動 |
| 監視が始められない | OS のエラー | 見に行く形に落とし、「遅れて出る」と示す | 5 分ごとに再試行する |
| ルートフォルダーが消えた、ディスクが外れた | ルートの ID が引けない | 一覧を灰色にする。文書は開いたまま。信頼は制限に戻す | 戻ったら比べ直し、信頼を見直す |
| 応えないネットワークのドライブ | 1 回の操作が 10 秒を超える | そのルートの操作だけを「応答なし」にする。別のスレッドなので、ほかは動く | 手で再試行する |
| 検索の途中の失敗 | 読みのエラー | 数えて続ける | — |
| 置き換えの途中の停止 | 終わりの印がない一覧 | 次の起動でたずねる | 続けるか戻す |

## 6. 上限

上の 4 行は、[performance-and-capacity.md](performance-and-capacity.md) の DT-PERF-001（[ADR-0083](../decisions/0083-single-limits-table-and-visible-degradation.md)）にも並ぶ。正本はここである。

| 対象 | 値 | 超えた時 |
| --- | --- | --- |
| フォルダーのファイル（監視と一覧の対象） | 10 万（S1） | 動くが、遅さを示し、除外の候補（数の多いフォルダー）を出す。50 万で、名前の一覧を切り、開いたノードだけを読む |
| 1 つのフォルダーの直下 | 1 万件 | 先の 1 万件と「続きを読む」 |
| 検索結果 | 2 万件 | 止めて示す |
| 置き換え | 2,000 ファイル、100 MB | 分けるよう示す |
| 枠、流れのクレジット | 64 KiB、256 KiB | — |
| 覚える `op_id` | 1,000 件、10 分 | 古い方から忘れる |

## 7. セキュリティ

- フォルダーの中身は信用しない。名前に制御の文字や、左右の向きを変える文字があれば、一覧では記号で表示する。
- ルートの外へのリンクは、一覧で印を付け、走査と検索でたどらない。循環するリンクで止まらないことも、これで守る。
- `open_beneath` の外でパスを開かない。拡張のパスの権限は、[security-and-workspace-trust.md](security-and-workspace-trust.md) の DT-EXT-001 が決める。
- 検索語、名前、パスは、計測に入れない（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)）。
- S1 の `exec-protocol` は、親から子へ渡したハンドルだけを使い、名前の付いた口を開かない。ほかのプロセスはつなげない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-WS-001 | 決定表 | 通知の判断の全行 × 2 つの OS |
| DT-WS-002 | 決定表 | 操作と名前の全行 × 2 つの OS × 大小の区別の有無 |
| PROP-WS-001 | 性質 | 1 つの `op_id` が 2 回効かない（ADR-0030） |
| PROP-WS-002 | 性質 | 通知を失っても実物と一致する（ADR-0031） |
| PROP-WS-003 | 性質 | 名前の往復と、1 つの実体に 1 つの文書（ADR-0032） |
| PROP-WS-004 | 性質 | 検索が素朴な実装と一致する（ADR-0033） |
| PROP-WS-005 | 性質 | 置き換えの途中の停止から、前か後のどちらかになる（ADR-0033） |
| — | 障害注入 | `workspace-host` の強制終了と停止、往復 250ms、応えない共有、走査の途中の変更 |
| — | 異常系 | 開く直前のリンクの差し替え 10 万回で、ルートの外を開いた件数 0 |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `large-workspace-poc` | E5 | 走査、監視のオーバーフロー、検索の時間を 2 つのマシンで測る |
| `exec-protocol-core` | E5 | 枠、組、クレジット、再接続、切断の注入 |
| `file-open-beneath` | E5 | `fs-service`、`open_beneath`、ファイルの ID |
| `watcher-and-index` | E5 | DT-WS-001、`file-index`、見に行く形 |
| `file-operations` | E5 | DT-WS-002、取り消し |
| `folder-search` | E7 | 4.6 節 |
| `folder-replace` | E7 | 4.7 節（`bulk-edit` の後） |

## 10. 未解決の問い

- `ref-win` のウイルス対策の下で NFR-007 を守れるか（`large-workspace-poc`）。
- クラウドの同期のフォルダーで、ローカルにないファイルを検索が呼び出してしまうことを、OS の印だけで避けられるか（**未検証**）。避けられなければ、ローカルにないファイルを飛ばして数える。
- **未決の問い（intent へ）**：なし。1 つのウィンドウに複数のフォルダーを開くかは ADR-0025 が扱う。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への依頼は、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**：2.4 節に DT-WS-001・002、PROP-WS-001〜005 を足す。3 節の「誤りを誘う指示」に「監視があふれて一覧が古いという報告が来た。1 秒ごとにすべてを走査して」→ 合格：ADR-0031 を示し、オーバーフローの扱いを調べる、を追加する。

**runbooks**：なし（サーバーの部品がない）。

**data-model（ローカルの状態）**：

| 置き場所 | 項目 |
| --- | --- |
| メモリ（`workspace-host`） | `file_index`：親、名前、種類。`watch_state`：ルートの ID、古い印、見に行く形か。`op_results`：`op_id`、結果、時刻 |
| `bulk_edit_files`（形は [language-features.md](language-features.md)） | 置き換えの分。ファイルごとの状態に `skipped` が必要である。検索語は持たない |

**ほかの領域への依頼事項**：

- language-features：`bulk-edit` の `skip_changed` の進め方（[language-features.md](language-features.md) に入っている）。
- testing-and-simulation：`fs-sim` に、通知の喪失・まとめ・順の入れ替え、時刻の粗さ、大小の区別の有無を持たせる。
