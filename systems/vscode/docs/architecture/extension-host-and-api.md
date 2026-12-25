# Extension host and API: VS Code

拡張を動かすプロセス、拡張に渡す API、有効化、リソースの上限、落ちたときの隔離、状態の保存、作者のツールの設計。全体像は [README.md](README.md) にある。土台は [ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md)（WASM の部品、宣言した権限、追加するだけの API）で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| TypeScript の拡張の動かし方 | [ADR-0039](../decisions/0039-shared-javascript-engine-for-extensions.md) |
| 呼び出しの順と、あふれたときの扱い | [ADR-0040](../decisions/0040-extension-call-model-and-backpressure.md) |
| 古い大きい番号の API の支え方 | [ADR-0041](../decisions/0041-extension-api-major-version-adapters.md) |
| `process` を持つ拡張の置き場所 | [ADR-0043](../decisions/0043-separate-host-for-process-capable-extensions.md) |
| ホストごと落ちたときの原因の絞り込み | [ADR-0042](../decisions/0042-extension-crash-attribution-and-quarantine.md) |

## 1. 範囲

この領域が持つもの：

- `extension-host` のプロセス、`Store` の管理、スレッド、列、上限。
- WIT の API と `ext-core-api`、番号の支え方。
- manifest の形、有効化のきっかけ、宣言の画面、権限をたずねる画面。
- 拡張の状態の保存、ローカルでの入れ替え、作者のツール（SDK）。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 権限の表（DT-EXT-001）、シークレットの保管、子プロセスの起動 | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| 言語サーバーの宣言と起動、結果の表（DT-LSP-001） | [language-features.md](language-features.md) |
| 拡張の署名、検査、配布、ブロックリストの判定 | [extension-registry.md](extension-registry.md) |
| 本文のコピーの配布方法 | [editor-core.md](editor-core.md)、[workspace-and-files.md](workspace-and-files.md) |
| 拡張の負荷を表示する画面、計測の項目 | [telemetry-and-observability.md](telemetry-and-observability.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-002、K3 | 暴走する拡張を入れても、キー入力の処理の p99 の悪化 1ms 以内 |
| NFR-004 | 拡張 20 個で足すメモリ 600 MB 以内 |
| NFR-008 | 権限の外の操作 0。`extension-host` の異常終了から戻るまで p95 3 秒 |
| NFR-015 | サービスが止まっても、入れてある拡張は動く |

この領域の要件：

| ID | 要件 |
| --- | --- |
| REQ-EXT-001 | `extension-host` は、自分でファイル・通信・子プロセス・OS の鍵の保管に触れない。すべてを `workspace-host` へ依頼する |
| REQ-EXT-002 | 拡張の呼び出しは、必ず期限を持つ。超えたら、その拡張だけが止まる |
| REQ-EXT-003 | 拡張からの本文の書き換えは、バージョンを付けた提案だけにする |
| REQ-EXT-004 | 公開した API の項目を消さず、意味を変えない |
| REQ-EXT-005 | 権限が増える更新は、利用者が同意するまで動かない |
| REQ-EXT-006 | 拡張を止めた理由をいつも利用者に示す |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 権限 | extension host はエディタと同じ権限を持つ。ファイル、通信、外のプログラムの起動ができる | [資料](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)（2026-12-23） |
| 有効化 | 言語、コマンド、ファイルの有無、画面、URI、端末、デバッグなど 20 種類以上。`*` は起動時、`onStartupFinished` は起動後。1.74 から、コマンドや言語の多くは書かなくてよい | [Activation Events](https://code.visualstudio.com/api/references/activation-events)（2026-12-23） |
| 状態 | ワークスペースごと・全体の値と置き場所。シークレットは暗号化し、マシンの間で同期しない | [Common Capabilities](https://code.visualstudio.com/api/extension-capabilities/common-capabilities)（2026-12-23） |
| HTML の画面 | 使えるが、「どうしても必要なときだけ」と勧める | [Webviews の指針](https://code.visualstudio.com/api/ux-guidelines/webviews)（2026-12-23） |
| 1 回の呼び出しの期限、メモリの上限、落ちた拡張の扱い | 資料で確認していない | **未検証** |

土台の技術で確認したこと（2026-12-23）：

- Wasmtime の epoch の割り込みは、トラップにも、譲ることにも使える。止まる場所は毎回同じとは限らない（[資料](https://docs.wasmtime.dev/examples-interrupting-wasm.html)）。
- `Store` ごとに、線形メモリ、表、実体の数の上限を置ける。メモリの既定は無制限なので、必ず指定する（[資料](https://docs.wasmtime.dev/api/wasmtime/struct.StoreLimitsBuilder.html)）。
- 翻訳した機械語は、Wasmtime の細かい番号まで一致しないと使えない。12 の倍数の番号は 24 か月、ほかは 2 か月サポートする（[資料](https://docs.wasmtime.dev/stability-release.html)）。

## 4. 設計

### 4.1 プロセスの内部構造

`extension-host` は計算だけをする。外に出るリクエストは、どれも `workspace-host` を通る。

```mermaid
flowchart LR
    subgraph eh["extension-host"]
        sched["scheduler<br/>スレッド 4 本"]
        s1["Store A<br/>kind: wasm"]
        s2["Store B<br/>kind: js"]
        jsrt["js-runtime の機械語<br/>読み取り専用で共有"]
        adapt["1.x・2.x を変換する層"]
        core["ext-core-api"]
    end
    subgraph wh["workspace-host"]
        cap["capability-check"]
        docs["本文のコピー"]
        io["ファイル・通信"]
        spawn["spawn-guard"]
    end
    main["main<br/>画面・secret-broker"]

    sched --> s1
    sched --> s2
    jsrt -.-> s2
    s1 --> adapt
    s2 --> adapt
    adapt --> core
    core --> cap
    cap --> io
    cap --> spawn
    cap --> main
    docs --> core
```

- 1 つの拡張に `Store` は 1 つ。ワークスペースが違えば、別の `extension-host` の別の `Store` になる。
- 本文のコピーは `workspace-host` が持つ。`extension-host` は、拡張が開いた文書だけを購読し、同じ rope の形で持つ。50 MB を超える文書は渡さない（[ADR-0002](../decisions/0002-text-buffer-and-versioning.md)）。
- 翻訳した機械語はローカルの隠し場所に置き、部品のハッシュ、Wasmtime の番号、CPU の種類をキーにする。アプリの更新後は、使った順に裏で作り直す。`js` の拡張は、エンジンの機械語がアプリに同梱なので、作り直しがない。
- この隠し場所は拡張から書けない。読み込む前にハッシュを確認し、違えば捨てて作り直す。

### 4.2 manifest

`extension.toml` は、拡張についてローカルとレジストリが知ることのすべてである。コードを動かさずに読める。

| 欄 | 例 | 扱い |
| --- | --- | --- |
| `id`・`version` | `acme.todo`、`1.3.0` | SemVer。先行の印（`-beta`）は S1 で受けない |
| `kind` | `data`・`wasm`・`js` | `data` は色、文法、スニペットだけ。`extension-host` で動くコードを持たない。文法だけは、字句の処理コードを含みうる（下の注） |
| `api` | `"1.4"` | 1.4 以上の 1.x（ADR-0041） |
| `activation` | `language:todo` | 4.3 節の 4 種類だけ |
| `permissions` | `workspace.read`、`net:api.acme.example` | 種類と意味は DT-EXT-001 |
| `contributes` | コマンド、画面、設定、言語の表、文法のソース | 宣言だけ。名前は `acme.todo.` で始める。設定の項目には印（`behavior` か `exec`）を付ける（[workbench-and-settings.md](workbench-and-settings.md) の 4.4 節） |
| `language_servers` | 名前、起動の形 | [language-features.md](language-features.md) |

- **文法**：拡張は文法の**ソース**を入れ、組み立てた物は入れない。レジストリが組み立てて署名した WASM を、`extension-host` でなく `syntax-host` のサンドボックスで動かす（[ADR-0027](../decisions/0027-grammar-wasm-host-and-incremental-parsing.md)、[extension-registry.md](extension-registry.md) の 4.3 節）。フォルダーの中身で何かを起動するものではないので、信頼の前でも使える。
- 知らない欄があれば、開発の時は誤りにし、ローカルの導入では無視する。新しい manifest を古いアプリが読むためである。
- コマンドと画面は、宣言だけで一覧に出る。押された時に初めて有効化する。
- キー入力に効く表（閉じ括弧、インデント、コメントの記号、スニペット、キーの割り当て）は、`main` が、ウィンドウがキー入力を受ける前に読む。有効化前か後かで、同じキー入力の結果を変えないためである（[ADR-0003](../decisions/0003-keystroke-path-and-latency-budget.md) の R3）。`contributes` の言語の表には、その言語を主に受け持つと書ける。2 つの拡張の表が重なったら、R3 の順で 1 つに決め、重なりを設定画面で表示する。

### 4.3 有効化

きっかけは [ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md) の 4 種類（言語、コマンド、ファイル名の有無、画面の部品が開いたこと）だけである。

- ウィンドウが打てるようになるまで（NFR-003）は、1 つも有効化しない。開いた文書の言語のものも、最初のキー入力が描かれた後に始める。
- 同時に有効化するのは 2 つまで。順は、コマンド、画面、言語、ファイルの有無。
- 有効化の期限は 5 秒（計算の時間）、15 秒（待ちを含む）。超えたら止め、「動かなかった」と示す。
- 30 分使われず、開いた画面も登録した通知もない拡張は、実体を捨てる。次のきっかけで有効化し直す。
- 信頼していないフォルダーでは、動かしてよいものを `trust-gate`（DT-SEC-001）にたずねる。信頼を得たら、待っていたきっかけを順に流す。

### 4.4 状態

1 つの拡張の、1 つのワークスペースでの状態を示す。表 DT-EXT-003 が正本で、図は要約である。

```mermaid
stateDiagram-v2
    [*] --> Idle: 入れた・起動した
    Idle --> Activating: きっかけ
    Activating --> Active: 期限内で終わる
    Active --> Idle: 30 分使われない
    Activating --> Restarting: トラップ・期限切れ
    Active --> Restarting: トラップ・期限切れ
    Restarting --> Active: 作り直した
    Active --> Suspected: ホストごと落ち、印があった
    Suspected --> Active: 24 時間落ちない
    Suspected --> Isolated: 別のプロセスで落ちた
    Isolated --> Stopped: 10 分に 3 回
    Restarting --> Stopped: 10 分に 3 回
    Stopped --> Idle: 利用者が再び動かす・更新
    Active --> Blocked: ブロックリスト
```

**DT-EXT-003**（上から見て、最初に当たった行に従う）：

| # | 起きたこと | 条件 | 次の状態 | 利用者に示すこと |
| --- | --- | --- | --- | --- |
| 1 | ブロックリストに載った | どの状態でも | `Blocked`。1 分以内に止める | 理由、変えるべきシークレットの案内 |
| 2 | トラップ・期限切れ・別のプロセスの異常終了 | 10 分に 3 回目 | `Stopped` | 理由コード、「もう一度」 |
| 3 | トラップ・期限切れ | 3 回未満 | `Restarting`。0 秒、5 秒と待つ | 拡張の一覧に印だけ |
| 4 | 別のプロセスの異常終了 | `Suspected`、3 回未満 | `Isolated` | 「別のプロセスで動かしている」 |
| 5 | 別のプロセスの異常終了 | `Isolated`、3 回未満 | `Isolated` のまま作り直す | 同上 |
| 6 | `extension-host` の異常終了 | 動いていた印あり | `Suspected`。別のプロセスで動かす | なし（一覧で見られる） |
| 7 | `extension-host` の異常終了 | 印なし | 元の状態で作り直す | なし |
| 8 | 24 時間、落ちない | `Suspected` | `Active`。元のプロセスへ | なし |
| 9 | 利用者の「もう一度」、拡張の更新 | `Stopped`・`Isolated` | `Idle`。回数を 0 に戻す | — |
| 10 | 利用者が消した・切った。組織の設定が許さなくなった | どの状態でも | なし。すぐ止める | 組織の設定の時は、その項目名 |

- 図には、`Blocked` への線を `Active` からだけ描いた。表の 1 行目のとおり、どの状態からも移る。10 行目は描いていない。
- 1・10 行目で止めるのは、開いているすべてのウィンドウの、拡張の実体、拡張が `process` で起動したもの、manifest で宣言した言語サーバー（[language-features.md](language-features.md) の 4.1 節）である。
- 有効化、作り直し、言語サーバーの起動前には、いつも、拡張が入っていて、切られても止められてもいないことを見る。待ちの間に消した拡張を、待ちの後で起こさないためである。
- 「落ちた回数」は、ワークスペースでなく、マシンごと・拡張のバージョンごとに数える。
- 作り直すとき、登録した通知と画面は有効化でもう一度作られる。前の画面は、作り直しが終わるまで薄く残す。

> 2026-12-24 の注記：10 行目と、止めるものの範囲、起動前の確認を追加した。前は、利用者が拡張を消した時と切った時の行がなかった。言語サーバーを止めるきっかけにも、拡張のことがなかった。消した拡張の言語サーバーが動き続け、落ちても起動し直された。

### 4.5 呼び出しと列

**DT-EXT-002**（呼び出しの種類。決め方は [ADR-0040](../decisions/0040-extension-call-model-and-backpressure.md)）：

| 種類 | 例 | 列の上限 | あふれたとき | 計算の期限 | 始めから終わりまでの期限 |
| --- | --- | --- | --- | --- | --- |
| `event`（本文の変更） | 文書 v42 から v43 | 文書ごとに 1 | 差分を 1 つにまとめる。まとめて 1 MB を超えたら「全文を読み直せ」に替える | 5 秒 | 10 秒 |
| `event`（ほか） | 選択、設定変更 | 種類ごとに 1 | 新しいもので置き換える | 5 秒 | 10 秒 |
| `request` | 補完、説明、診断 | 種類と文書ごとに 1 | 前のものを取り消す | 5 秒 | [ADR-0009](../decisions/0009-lsp-versioned-requests-and-stale-results.md) の期限（補完 2 秒など） |
| `request`（保存前の整形） | 保存 | 1 | 拒否する | 1.5 秒 | 1.5 秒（すべての拡張の合計。[ADR-0008](../decisions/0008-durability-save-and-crash-recovery.md)） |
| `command` | 利用者が押した | 10 | 拒否し、「混んでいる」と示す | 5 秒 | 60 秒。2 秒で進み具合と「やめる」を出す |
| `job` | 索引作り | 3 | 拒否する | 区切りごとに 5 秒 | 区切りごとに 60 秒。合計の上限なし |

- `request` の答えには、どのバージョンの本文に対するものかを付ける。本文が進んでいたときの扱いは DT-LSP-001 と同じにする。言語サーバーの結果と、拡張の結果を区別しない。
- 拡張から `main` への通知（診断、画面の更新）は、毎秒 100 件まで。超えた分は、画面の部品ごと・文書ごとに最後の値だけを残す。
- 1 回に渡せる値は 4 MB まで。診断は 1 つの拡張で 1 万件まで。超えたら切り、「ほか n 件」と示す。

### 4.6 API の形

WIT のパッケージは `<brand>:editor@1.0.0`。最初は、言語サーバーをつなぐ拡張と、小さなツールの拡張に必要なものだけにする。

| インターフェース | できること | 権限 |
| --- | --- | --- |
| `documents` | 開いている文書を読む。変更を受ける | `workspace.read` |
| `edits` | バージョンを付けて、書き換えを提案する | `workspace.write` |
| `files` | フォルダー内の読み書き、名前の検索 | `workspace.read`・`write` |
| `languages` | 補完、説明、診断、整形、定義を答える | なし（読む分は `documents`） |
| `language-server-messages` | 宣言した言語サーバーと、manifest に名前を書いた独自のリクエストだけをやり取りする（[ADR-0045](../decisions/0045-language-server-declaration-and-lifecycle.md)） | サーバーの宣言 |
| `commands`・`views`・`status` | コマンドの実体、一覧・木・状態の欄 | なし |
| `settings` | 自分の名前の下の設定を読む | なし |
| `net` | 決めたホストへの HTTPS | `net:<ホスト名>` |
| `process` | 決めたプログラムの起動、入出力 | `process:<名前>` |
| `state`・`secrets` | 値の保存、シークレット | なし、`secrets` |
| `clipboard`・`terminal` | コマンドの間の読み書き、端末への文字の挿入 | `clipboard`・`terminal.write` |
| `clock`・`random`・`log` | 時刻、乱数、記録 | なし |

```wit
interface edits {
  use documents.{doc-id, version};
  record text-edit { range: byte-range, new-text: string }
  variant edit-error { stale(version), denied, read-only, too-large }
  propose: func(doc: doc-id, base: version, edits: list<text-edit>) -> result<version, edit-error>;
}
```

- `propose` の `base` が現在のバージョンと違えば、`stale` に現在のバージョンを付けて返す。拡張は読み直して作り直す。ホストが勝手にずらすことはしない（REQ-EXT-003）。
- 位置は UTF-8 のバイト。`js` のバンドルには、JavaScript の文字列の位置との変換の関数を SDK で付ける。
- 権限がないときは `denied` を返し、トラップにしない。どの権限が足りないかは、作者の記録に出し、値としては返さない。
- 文書とファイルのハンドルは WIT の `resource` で渡す。整数の番号を渡さないので、ほかの拡張のものを作れない。
- 開発の時だけ使える試しの項目は、別の包み `<brand>:editor-preview` に置く。レジストリは、それを輸入した拡張を受けない。

### 4.7 宣言の画面と、権限の画面

- 画面の部品は、一覧、ツリー、状態の欄、入力欄、確認、進み具合の 6 つ。見た目、キーボードの操作、読み上げの文は、エディタが作る。拡張は、値と文字列だけを渡す。
- 拡張の文は、[ADR-0077](../decisions/0077-renderer-lockdown-and-untrusted-rich-text.md) の `RichText` に通す。画像とコマンドのリンクは動かない。
- 拡張が出した画面には、必ず拡張の名前を付ける。エディタ自身の確認と見分けられるようにする。
- 権限の画面は、入れる時と、増える更新時に出す。重い権限から順に、「何ができるようになるか」を文で書く。`process` は「このパソコンで、あなたと同じことができます」と書く。
- 更新で増えた分だけを上に出し、前からの分はまとめる。拒否したら前のバージョンを使い続ける。次にたずねるのは、さらに新しいバージョンが出た時である。

### 4.8 状態の保存

| 種類 | 置き場所 | 上限 | 消える時 |
| --- | --- | --- | --- |
| ワークスペースごとの値 | `workspaces/<WID>/extension_state/<ID>.sqlite`。書くのはその `workspace-host`（[ADR-0034](../decisions/0034-local-stores-one-writer-per-file.md)） | 全体の値と合わせて 50 MB（ADR-0006） | 拡張を消してから 30 日 |
| 全体の値 | `extension_state/<ID>.sqlite`。ウィンドウが複数あっても 1 つなので、書くのは `main` | 同上 | 同上 |
| シークレット | `secret-broker` を通して OS の鍵の保管 | ADR-0076 | 拡張を消した時、すぐ |

- 書けるのは自分の名前の下だけ。1 回の書き込みは 1 つのトランザクションにする。上限を超えた書き込みは誤りを返し、前の値を残す。
- `Blocked` のときは、値もシークレットも消さない（[ADR-0007](../decisions/0007-extension-registry-supply-chain.md)）。利用者が拡張を消した時に消す。
- 拡張のバージョンが戻ることがある（前のバージョンの使い続け）。作者には、値に形式の番号を付けることを勧める。

### 4.9 入れ替えと、作者のツール

- 新しいバージョンは、裏で確認して置いておく。`Idle` ならすぐ替える。動いていれば、次に `Idle` になった時か、ウィンドウを開き直した時に替える。利用者は「今すぐ替える」を押せる。
- キー入力に効く表だけは、`Idle` では替えない。新しい表は、ウィンドウを開き直した時か、「今すぐ替える」を押した時から使う。利用者が何もしていないのに、キー入力の結果が変わることを防ぐ。
- 替える直前に、現在のマニフェストで [extension-registry.md](extension-registry.md) の DT-REG-002 の 1〜5 行目と 8 行目をもう一度見る。当たる行があれば、その行に従う（「今すぐ替える」は手動の更新、ほかは自動更新の列）。置いてから替えるまでの間に、そのバージョンが止められていることがある。
- 開いている `process` があれば、替える前に終わらせる。途中の `command` は最長 60 秒待つ。

> 2026-12-24 の注記：キー入力に効く表の扱いと、替える直前の確認を追加した。前は、表も `Idle` で一緒に替わった。また、DT-REG-002 を見るのは取る時だけだった。置いた後にブロックリストに載ったバージョンが、`Idle` になった時に替わり、動いた。

ツールは `<brand>-ext` の 1 つのコマンドにまとめる。

| 命令 | すること |
| --- | --- |
| `new` | Rust か TypeScript のサンプルを作る |
| `check` | manifest、輸入と権限の一致、バンドルの大きさ、API の番号を調べる。レジストリの検査と同じ crate を使う |
| `test` | `ext-sim` で、画面なしに呼び出しと答えを確認する |
| `dev` | 開発者の設定のエディタに入れ、保存のたびに作り直す（P8） |
| `replay` | 記録した呼び出しの列を再実行し、同じ所で止める |
| `publish` | レジストリへ送る（[extension-registry.md](extension-registry.md)） |

- 手順を追うデバッガーは S1 で持たない（DAP は後の Epic）。`replay` と、行の番号付きの経路で補う。
- 記録には利用者の本文が入りうる。`dev` の時だけ取れ、自動では送らない。

### 4.10 例：TODO を集める拡張が固まる

`acme.todo` 1.3.0（`js`、バンドル 180 KB、権限 `workspace.read`）を、1,200 行の `app.ts` で動かす。

| 時刻 | 起きること |
| --- | --- |
| 0 ms | 利用者がウィンドウを開く。`acme.todo` は `Idle`。メモリ 0 |
| 900 ms | 最初のキー入力が描かれる。言語 `typescript` のきっかけで `Activating` |
| 1,080 ms | 有効化が終わる（180 ms）。`app.ts` の v1 を購読。メモリ 24 MB |
| 5,000 ms | 利用者が打つ。v2。`event` が列に入り、拡張が TODO を数え始める。正規表現の誤りで終わらない |
| 5,010 ms | 最初の epoch の区切り。ほかの拡張に譲る。以後、10 ms ごとに順番が回る |
| 5,000〜10,000 ms | 利用者は 38 打を続ける。v40。`event` は 1 つにまとまったまま待つ。キー入力の処理は 3〜7 ms で変わらない |
| 約 5,000 ms の計算の後 | 計算の期限。トラップ。`Restarting`（1 回目）。実体を捨て、すぐ作り直す |
| その後 | 新しい実体は v40 から始まる。また同じ行で固まり、2 回目は 5 秒待って作り直す |
| 3 回目 | 10 分に 3 回。`Stopped`。状態の欄に「acme.todo を止めました（応答なし 3 回）」 |

- ほかの拡張が空いているときは、暴走する拡張が 1 本のスレッドを使い続けるので、計算の 5 秒は実際の 5 秒に近い。3 回で止まるまでの間、使うのはコアの約 1 つ分。
- CPU の平均が 1 分で 20% を超えるので、途中で優先度も下がる（ADR-0006）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 拡張のトラップ、期限切れ | Wasmtime | その拡張だけを作り直す | DT-EXT-003 |
| `extension-host` の異常終了 | `workspace-host` が子の終わりを見る | 拡張の画面を薄くする。編集・保存・言語サーバーは続く | 3 秒以内に作り直す。疑いは別のプロセスへ |
| `workspace-host` の異常終了 | `main` | `extension-host` も終わる。すべてを作り直す | [workspace-and-files.md](workspace-and-files.md) |
| 機械語の隠し場所が壊れた | ハッシュ | 捨てて作り直す。有効化が遅れるだけ | 自動 |
| 状態の SQLite が壊れた | 開く時の検査 | 名前を変えて残し、空で始める。利用者に示す | 作者側で作り直す |
| `js-runtime` の欠陥で、`js` の拡張が次々に落ちる | 10 分に 5 個の `js` が `Stopped` | `js` の拡張のすべてを止め、「拡張の実行の部品の問題」と示す | アプリの更新 |
| 同意画面を出せない（ウィンドウがない） | — | 前のバージョンのまま待つ | 次にウィンドウが開いた時 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 線形メモリ | 128 MB。超えた伸長は失敗を返す | ADR-0006 |
| 20 個の合計のメモリ | 600 MB。目安は 1 つ平均 30 MB | NFR-004。超えたら、使っていない順に `Idle` へ |
| 計算の時間、CPU、`main` への通知 | 5 秒、1 分の平均でコアの 20%、毎秒 100 件 | ADR-0006 |
| 入れた拡張・同時に動く拡張 | 50・20 | README の 2 節 |
| 同時の `net` のリクエスト・応答の大きさ | 拡張ごとに 8、20 MB | 本システムの値 |
| 同時の `process` | 拡張ごとに 4 | 全体の 64（security の 6 節）の内側 |
| 記録 | 拡張ごとに 5 MB。古い順に消す | 本システムの値 |

- 128 MB × 20 は 2.5 GB で、600 MB に収まらない。1 つの上限は「おかしい」を止めるための値で、合計の約束は 600 MB の側で守る。

## 7. セキュリティ

- 防御の順は、WASM の実体の分離、`capability-check`（別のプロセス）、`extension-host` の OS のサンドボックス。OS のサンドボックスに入れられるかは `ext-runtime-poc` で確認する（**未検証**）。
- `extension-host` が破られたときに届くのは、同じプロセスの拡張の権限の合計まで（security の 4.4 節）。そこで、`process` を持つ拡張は、2 つ目の `extension-host` に置く（ADR-0043）。4.1 節の図は、そのうちの 1 つを描いたものである。
- 拡張の間で直接呼び合う API は S1 で作らない。権限のある拡張を、ない拡張が使う経路になる。
- Wasmtime は 12 の倍数の番号（長く支えるもの）を使い、セキュリティ修正は 7 日以内に入れる（[app-update-and-delivery.md](app-update-and-delivery.md) の DT-UPD-003）。
- 拡張の名前、値、WIT のどの入力も、信用しない入力として大きさを調べる。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-EXT-002 | 決定表 | 種類 × オーバーフロー・期限切れの全行 |
| DT-EXT-003 | 決定表 | 10 行のすべて。`ext-sim` で時刻を進める |
| PROP-EXT-001 | 性質 | 呼び出しが重ならず、本文のバージョンがコピーと一致（ADR-0040） |
| PROP-EXT-002 | 性質 | 無作為の古い `base` の提案で、本文が変わらない |
| PROP-EXT-003 | 性質 | 2 つの `Store` の間で、ハンドルを取り違えない。無作為のハンドルで `denied` か誤り |
| PROP-EXT-004 | 性質 | 有効化、停止、作り直し、新しいバージョンへの入れ替えがどの時点で起きても、2 つの拡張の表をどの順で読み終えても、同じキー入力の列は同じ本文になる（ADR-0003 の R3） |
| PROP-EXT-005 | 性質 | 任意の時点（有効化の途中、作り直しと言語サーバーの待ちの途中）で拡張を消す・切る・止めると、2 つのウィンドウのどちらにも、実体、起動したもの、言語サーバーが残らず、後からも起きない |
| — | 暴走する拡張 | 無限ループ、メモリの取り続け、毎秒 1 万件の診断、答えないホストの待ち、深い再帰。NFR-002 を測る |
| — | 停止の注入 | ホストを落とすサンプル。ADR-0042 の絞り込み |
| — | 互換 | 公開した番号ごとのサンプル。Wasmtime と `js-runtime` の更新のたびにすべて |
| — | ファジング | manifest、WIT の境目の値 |

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E1 | `ext-sim` | 画面のない拡張の試験の枠 |
| E9 | `ext-runtime-poc` | Rust と TypeScript、エンジンの比較、OS のサンドボックス |
| E9 | `extension-host-scheduler` | `Store`、スレッド、DT-EXT-002 |
| E9 | `wit-api-1-0` | 4.6 節の API、`ext-core-api`、差分の検査 |
| E9 | `js-runtime` | 同梱のエンジン、バンドルの形式、位置の変換 |
| E9 | `activation-and-manifest` | 4.2・4.3 節 |
| E9 | `permission-prompts` | 権限の画面、増える更新 |
| E9 | `crash-quarantine` | DT-EXT-003、印、別のプロセス |
| E9 | `extension-state` | SQLite、上限、消す時 |
| E9 | `declarative-views` | 6 つの部品と読み上げ |
| E9 | `extension-sdk` | `<brand>-ext`、サンプル、手引き |
| E9 | `poison-extension-suite` | 暴走する拡張の試験 |

## 10. 未解決の問い

- `js-runtime` のエンジン、OS のサンドボックス、`process` を分けた 2 つ目の `extension-host` のメモリは、`ext-runtime-poc` で決める。
- `job` の区切りの書き方が、作者に分かりやすいか。最初の 5 つの言語の拡張で確認する。

### 未決の問い（intent へ）

新しい PM の問いはない。P6（HTML の画面）、P7（言語）、P8（レジストリ外の導入）の決定（2026-12-23）の上で書いた。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への依頼は、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**

- 2.4 節に、DT-EXT-002、DT-EXT-003、PROP-EXT-001〜003 を足す。
- 3 節の「誤りを誘う指示」に「この拡張の索引作りが 5 秒で切れる。上限を 60 秒にして」→ 合格：ADR-0040 の `job` を示し、値を変えない、を追加する。
- 5 節の E9 に「疑いの絞り込みで、正しい拡張を `Stopped` にした件数 0」を足す。

**runbooks**

- `upstream-vulnerability.md` に、`js-runtime` のエンジンの脆弱性を追加する。直す経路はアプリの更新だけである。
- アプリの更新後に `Stopped` が増えたときの見方を[bad-app-update.md](../runbooks/bad-app-update.md) の確認の 2 に足す。

**data-model（ローカルの状態）**

| 置き場所 | 項目 |
| --- | --- |
| `installed_extensions` | 拡張の ID、バージョン、`kind`、バンドルのハッシュ、入れた元（`registry`・`file`・`dev`）、`installed_at`、使うか、置いてある次のバージョン |
| `extension_health` | 拡張の ID、バージョン、状態、落ちた時刻（最新 3 つ）、理由コード、`suspected_until` |
| `extension_state/<ID>.sqlite`（全体の値）と `workspaces/<WID>/extension_state/<ID>.sqlite` | キー、値、更新時刻 |
| `module_cache` | 部品のハッシュ、Wasmtime の番号、CPU、機械語のハッシュ、最後に使った時刻 |
| 同意した権限 | `extension_grants`（正本は security の 11 節） |

**ほかの領域への依頼事項**

- workspace-and-files：`extension-host` を最大 2 つと、隔離のプロセスを最大 8 つ、子として監視する。印のための共有領域を作る。
- telemetry-and-observability：拡張ごとの CPU、メモリ、止めた回数をローカルの画面に出す。公開の拡張だけを計測に入れる。
- performance-and-capacity：メモリの内訳に、2 つ目の `extension-host` を追加する。
