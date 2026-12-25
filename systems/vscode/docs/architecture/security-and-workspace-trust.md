# Security and workspace trust: VS Code

脅威モデル、信頼、子プロセスの起動、拡張の権限の表、シークレットの保管、画面のプロセスの保護、鍵の台帳、脆弱性の報告。全体像は [README.md](README.md) にある。土台の決定は [ADR-0005](../decisions/0005-workspace-trust.md)（信頼するまで実行しない）と [ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md)（宣言した権限）で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| 信頼の記録のキー、重なり、取り消し | [ADR-0074](../decisions/0074-trust-record-identity-and-revocation.md) |
| 子プロセスの起動の仕様 | [ADR-0075](../decisions/0075-spawn-guard-launch-specs.md) |
| シークレットの保管と渡し方 | [ADR-0076](../decisions/0076-secret-broker-and-os-key-store.md) |
| `renderer` の保護と、外から来た文の描き方 | [ADR-0077](../decisions/0077-renderer-lockdown-and-untrusted-rich-text.md) |

## 1. 範囲

この領域が持つもの：

- アプリ全体の脅威モデルと、信頼境界の一覧。
- `trust-gate`（DT-SEC-001・002）、`spawn-guard`（DT-SEC-003）、`capability-check` の権限の表（DT-EXT-001）、`secret-broker`。
- `renderer` のサンドボックスと CSP、外から来た文の `RichText`。
- 鍵の台帳と、脆弱性の報告の受け方。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| AI の操作の許可の表、コマンドのサンドボックス、バックアップ | [ai-agent-editing.md](ai-agent-editing.md) |
| WASM の隔離、リソースの上限、WIT の API、権限をたずねる画面 | [extension-host-and-api.md](extension-host-and-api.md) |
| パスの正規化とリンクの扱いの実装、`exec-protocol` | [workspace-and-files.md](workspace-and-files.md) |
| Git の危ない設定ごとの抑え方、Git の認証 | [git.md](git.md) |
| 端末の制御の列の安全 | [terminal.md](terminal.md) |
| レジストリの公開者、検査、マニフェストの署名鍵 | [extension-registry.md](extension-registry.md) |
| アプリの署名、更新、CEF の修正の配布 | [app-update-and-delivery.md](app-update-and-delivery.md) |
| 設定の層と、安全区分の付け方の画面 | [workbench-and-settings.md](workbench-and-settings.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| intent：信頼していないフォルダーの中身で、プログラムを起動しない | DT-SEC-001〜003。悪意のフォルダーのサンプルで起動 0、通信 0 |
| NFR-008、K3 の隣 | 権限の外の操作 0（DT-EXT-001） |
| NFR-013、K10 | シークレットと本文を、ログ・計測・子の環境に出さない |
| NFR-001 | 判断はキー入力経路の外で行う。`trust-gate` の問い合わせはメモリの表だけを引く |
| NFR-015 | 判断にサービスを使わない。ネットワークがなくても同じ結果になる |
| [ADR-0010](../decisions/0010-agent-boundaries.md) | この文書の 4 つの表の緩めは、QA とセキュリティの人の承認を要する |

| ID | 要件 |
| --- | --- |
| REQ-SEC-001 | 信頼の前に、フォルダーの中身を根拠にした起動と通信を 1 つも起こさない |
| REQ-SEC-002 | 信頼は、パスとフォルダーの実体の両方が合う時だけ引き継ぐ |
| REQ-SEC-003 | 信頼の取り消しは 2 秒以内に効き、未保存の編集を失わない |
| REQ-SEC-004 | 子プロセスは、種類の表に合う仕様からだけ起動する |
| REQ-SEC-005 | 拡張のリクエストは、`capability-check` の表だけで決める |
| REQ-SEC-006 | シークレットを、OS の鍵の保管と、使うプロセスのメモリの外に置かない |
| REQ-SEC-007 | 外から来た文で、画面のコードの実行と通信を起こさない |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 制限モード | エージェント、端末、タスク、デバッグ、実行ファイルを指しうる設定、対応していない拡張を止める。端末は設定で、たずねずに許せる | [Workspace Trust](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust)（2026-12-23） |
| 信頼の重なり | 親の信頼がすべての子に効き、子だけを外すボタンはない | 同上 |
| 複数のフォルダー | 追加したフォルダーを信頼しなければ、ワークスペース全体が制限になる | 同上 |
| 空のウィンドウと、外のファイル | 空のウィンドウは既定で信頼。信頼した場所の外のファイルは、開く時にたずねる | 同上 |
| 拡張の対応の宣言 | 対応・一部・非対応を manifest に書く。書かない拡張は制限モードで止まる。コードのない拡張は動く。一部の設定を「信頼の後だけ」と書ける | [Workspace Trust の拡張の手引き](https://code.visualstudio.com/api/extension-guides/workspace-trust)（2026-12-23） |
| 同じパスの別のフォルダーの扱い | 資料に書かれていない | **未検証** |
| 起動の共通関数、CSP の中身、シークレットの置き場所 | 確認していない | **未検証** |

本家との違い（[README.md](README.md) の 1.4 節にも載せた）：

- 子のフォルダーだけを制限にできる。同じパスでも、別のフォルダーならたずね直す（ADR-0074）。
- 信頼の前に、設定で端末を許す経路を持たない。
- 説明文の中の画像とコマンドのリンクを動かさない（ADR-0077）。

## 4. 設計

### 4.1 脅威モデル

守るものは、利用者のソースコード、資格情報、マシンの上での実行権限、書きかけの編集である。攻撃者は、知らないリポジトリの作者、拡張の公開者（と、それを乗っ取った者）、AI が読む文の書き手、ネットワークの途中の者。**すでに利用者の権限で動いている別のプログラムは、守る相手に含めない。**

| 信用しないもの | 入る所 | 起こしうること | 対策 | 残ること |
| --- | --- | --- | --- | --- |
| フォルダーの中身 | 設定、Git の設定、同じ名前の実行ファイル、リンク | 開いただけで実行 | 信頼、`spawn-guard` | 信頼した後の悪意 |
| 拡張 | WASM の部品 | 許した範囲の悪用 | 権限の表、レジストリの検査（[ADR-0007](../decisions/0007-extension-registry-supply-chain.md)） | `process` を持つ拡張は利用者と同じ |
| 言語サーバーの応答 | LSP | 範囲外の編集、大きすぎる応答 | [language-features.md](language-features.md) の検査 | サーバー自身は利用者の権限で動く |
| AI の出力と、AI が読む文 | ツールの呼び出し、答えの文 | 危ない操作、漏えい | [ai-agent-editing.md](ai-agent-editing.md) の表とサンドボックス | 見落とした悪いコード |
| 説明文 | Markdown | 画面でのコードの実行、URL での漏えい | `RichText`、CSP | 人が騙されて押すこと |
| 端末の出力 | 制御の列 | 偽の表示、クリップボードの書き換え | [terminal.md](terminal.md) | 同上 |
| ネットワーク | マニフェスト、更新 | 偽の拡張、巻き戻し | TUF のマニフェスト | — |
| `renderer`（Chromium の欠陥） | `ui-protocol` | 編集の偽造、確認画面の偽造 | CEF のサンドボックス、狭い入口、早い更新 | 欠陥の公開から更新までの間 |

最後の行は重い。`renderer` は利用者の「許す」を運ぶので、乗っ取られれば確認を偽れる。S1 では、外の中身が `renderer` のコードに届かないこと（ADR-0077）と、Chromium の修正を 7 日以内に配ること（NFR-011）で抑える。確認画面を別のプロセスに置く案は、読み上げと見た目の費用が大きいので採らない。

境界と、どこで判断するかを示す。矢印は、信用しない側から判断の点へのリクエストである。

```mermaid
flowchart LR
    subgraph untrusted["信用しない"]
        web["外から来た文"]
        ext["拡張"]
        model["AI の出力"]
        folder["フォルダーの中身"]
    end
    subgraph decide["判断の点"]
        rich["RichText への変換"]
        cap["capability-check"]
        pol["agent-policy"]
        gate["trust-gate"]
        spawn["spawn-guard"]
    end
    screen["renderer の画面"]
    files["ファイルと通信"]
    child["子プロセス"]

    web --> rich --> screen
    ext --> cap --> files
    model --> pol --> files
    folder --> gate
    cap --> spawn
    pol --> spawn
    gate --> spawn --> child
```

### 4.2 信頼の状態

ワークスペースの信頼の状態の移り変わりを示す。表 DT-SEC-002 が、制限と信頼のどちらで始めるかを決める。

```mermaid
stateDiagram-v2
    [*] --> Restricted: 開く（値が届くまで）
    Restricted --> Trusted: 記録に合う
    Restricted --> Asking: 止まった機能を使おうとした
    Asking --> Trusted: 利用者が信頼する
    Asking --> Restricted: やめる
    Trusted --> Stopping: 取り消す・フォルダーが変わった
    Stopping --> Restricted: 実行側を止め終えた
```

**DT-SEC-002**（上から順に見て、最初に当たった行に従う）：

| # | 条件 | 結果 |
| --- | --- | --- |
| 1 | フォルダーを開いていないウィンドウ | 制限（ADR-0005） |
| 2 | 組織の設定がこのパスの信頼を許さない | 制限。信頼のボタンを出さず、理由を示す |
| 3 | リンクを解いたパスの最も近い記録が「制限」 | 制限 |
| 4 | 最も近い記録が「信頼」で、記録したフォルダーの ID が合い、対象がその場所か「子を含める」の下 | 信頼 |
| 5 | 最も近い記録が「信頼」で、ID が違う | 制限。「別のフォルダーです」と示す |
| 6 | ID が安定しない場所で、この起動の間に利用者が信頼した | 信頼（記録しない） |
| 7 | どれでもない | 制限 |

- 複数のフォルダーがあるときは、すべてが信頼の時だけ信頼にする。`trust-gate` は場所の一覧を受け、すべてについて表を引いて 1 つの応答を返す。Git のリポジトリの 3 つの場所（[git.md](git.md) の 4.1 節）も同じ入口で問う。
- 「最も近い」は、パスの部品の数で比べる。文字列の先頭の一致で比べない（`/work/app` は `/work/app-evil` の親でない）。
- 動いている間は、フォルダーの ID を、監視がルートの消失か置き換えを通知した時と、`spawn-guard` が起動する直前に確認し直す。

**DT-SEC-001** は [ADR-0005](../decisions/0005-workspace-trust.md) の Decision の表を正とする。この文書では、実装で迷う所だけを追加する。

| 機能 | 信頼の前の細かい扱い |
| --- | --- |
| ワークスペースの設定 | 安全区分が `look` の項目だけを読む。区分の決め方は [ADR-0024](../decisions/0024-settings-layers-and-safety-classes.md)。ほかの項目は、値を無視して「信頼の後に効く」と示す |
| フォルダーのないウィンドウの端末 | 利用者が開く操作をした時だけ開ける。利用者のホームで始め、信頼する対象がないのでたずねない。フォルダーの中身が実行を決めないからである。開いているファイルの場所では始めない |
| 拡張 | `workspace.read` だけの拡張も、結果を外へ出せない（`net`・`process`・`clipboard` は動かない） |
| AI への指示の文（フォルダーの中） | 読み込まない |
| フォルダー全体の検索 | できる。検索は自分の中の crate で行い、外のプログラムを起動しない |
| リンク先がフォルダーの外 | 開く前に、外であることを示す |
| 環境の読み取り（ログインシェル） | 行える。利用者のホームで動かし、フォルダーの中身を読まない（ADR-0075） |

信頼は「実行ファイルの場所」の許可を含まない。ワークスペースの設定が実行ファイルを指すとき（言語サーバーの場所など）は、信頼の後でも、設定の名前と値の組ごとに 1 回たずね、値が変わったらたずね直す。

### 4.3 子プロセスの起動

**DT-SEC-003**（起動の種類の表。決め方は ADR-0075）：

| 種類 | 依頼できるもの | 信頼の前 | シェル | プログラムの決め方 | 環境 | サンドボックス | 寿命 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `git` | Git の部品 | 起動しない | なし | 利用者の設定か `PATH` | 利用者の環境。Git の対話の抑えは git の領域 | なし | リクエストごと。期限は git の領域 |
| `language-server` | `lsp-client` | 起動しない | なし | manifest の宣言（[ADR-0045](../decisions/0045-language-server-declaration-and-lifecycle.md)） | シークレットの形式の名前を除く | なし | ワークスペースと同じ。宣言した拡張が消える・切られる・止められるなら、その時まで |
| `extension-process` | `capability-check` を通った拡張 | 起動しない | なし | manifest の `process:<名前>` と引数の形式 | シークレットの形式の名前を除く | なし | 拡張と同じ |
| `terminal` | 利用者の操作 | 信頼をたずねる（フォルダーのないウィンドウは 4.2 節） | あり | 利用者の設定のシェル | 利用者の環境のすべて | なし | 端末の欄と同じ |
| `task` | S1 では誰も依頼できない | 起動しない | — | — | — | — | — |
| `agent-command` | 許可の券を持つ番（[ADR-0057](../decisions/0057-agent-turn-and-approval-ticket.md)） | 起動しない | あり | 決まったシェル | 許可リストだけ | あり（[ADR-0059](../decisions/0059-agent-command-sandbox.md)） | 10 分まで |

- 「シークレットの形式の名前」は、名前が `TOKEN`・`SECRET`・`PASSWORD`・`API_KEY`・`PRIVATE_KEY`・`CREDENTIALS` を含むもの。除いた名前（値は出さない）は、サーバーの記録で見られ、利用者はサーバーごとに渡すと選べる。
- 判断は `workspace-host` で行う。`pty-host` は `workspace-host` からのリクエストだけを受け、同じ crate で起動する。
- 拒否した時は、表の行の番号と、直し方を 1 行で返す。何も知らせずに何もしないことはしない。

### 4.4 拡張の権限

判断は `capability-check` だけが行い、`workspace-host` の側で動く。`extension-host` は「どの拡張のリクエストか」を付けて送るだけである。WASM の実行系が破られれば ID を偽れるが、その時も、届くのは同じ `extension-host` で動く拡張の権限の合計までになる。

**DT-EXT-001**（上から順に見て、最初に当たった行に従う）：

| # | リクエスト | 条件 | 結果 |
| --- | --- | --- | --- |
| 1 | すべて | manifest に書いていない | 拒否する |
| 2 | すべて | 現在のバージョンの権限に、利用者が同意していない | 拒否する（同意まで前のバージョンが動く） |
| 3 | すべて | 組織の設定がその権限を禁じている | 拒否する |
| 4 | `workspace.read`・`write` | 実体のパスが、ワークスペースの外（`..`、リンク、ジャンクションを解いた後） | 拒否する |
| 5 | `workspace.read`・`write` | `.git/` の中、資格情報のファイル | 拒否する |
| 6 | `workspace.read` | 上のどれでもない | 許す（信頼の前も） |
| 7 | 残りすべて | 信頼の前 | 拒否する |
| 8 | `workspace.write` | エディタの設定のフォルダー | 拒否する。設定の API を使わせる |
| 9 | `workspace.write` | 実行を決めるファイル（[ADR-0061](../decisions/0061-execution-defining-files-and-instructions.md) の一覧） | 拡張とファイルの組ごとに、最初の 1 回をたずねる |
| 10 | `workspace.write` | 上のどれでもない | 許す。開いている文書は `Transaction`、開いていないファイルは `safe-save` |
| 11 | `net:<ホスト名>` | 名前が一致し、`https`、解決した先がパブリック IP | 許す。転送先も同じ表で見る |
| 12 | `net:<ホスト名>` | 解決した先が自分のマシンか私設のネットワーク | 拒否する。manifest に `net:localhost` か私設の名前を書いた時だけ許す |
| 13 | `process:<名前>` | 引数が、書いた形に合う | `spawn-guard` へ渡す |
| 14 | `secrets` | 自分の名前の下 | `secret-broker` へ渡す |
| 15 | `clipboard` | 利用者が動かしたコマンドの処理の間 | 許す |
| 16 | `terminal.write` | 改行と制御の文字を含まない | 許す。実行の Enter は利用者が押す |
| 17 | 上に当たらない | — | 拒否する |

- 資格情報のファイル一覧は、`.env`・`.env.*`、`*.pem`・`*.key`・`id_*` の鍵、`.netrc`、`.npmrc`、クラウドの資格情報の置き場所とする。一覧はデータで持ち、AI の表（DT-AGT-001）と共有する。利用者は追加できる。減らすのは 1 つのファイルずつ。
- 9 行目がないと、`process` を持たない拡張が、ビルドのスクリプトを書き換えて実行を得られる。
- 11・12 行目の IP の確認は、接続する時に行う。名前を解決した後に、別の IP へつながない。

### 4.5 シークレットの流れ

AI の提供者の鍵を例に、値が通る所を示す。値は `main` と `agent-host` のメモリにだけある。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant R as renderer
    participant B as secret-broker（main）
    participant K as OS の鍵の保管
    participant A as agent-host
    participant P as AI の提供者

    U->>R: 鍵を入れる
    R->>B: 保存（1 回だけ。画面の値は消す）
    B->>K: provider/p1 に書く
    A->>B: 番の始め。p1 の鍵を求める
    B->>B: 求めたのが agent-host か確認する
    B->>K: 読む
    K-->>B: 値
    B-->>A: 値（メモリだけ）
    A->>P: リクエストヘッダーに付けて送る
    Note over A: 10 分使わなければ捨てる
```

### 4.6 鍵の台帳

この題材が持つ鍵と資格情報の一覧。値と手順の正本は、それぞれの領域にある。

| 鍵・資格情報 | 置き場所 | 使う者 | 漏れた時 | 正本 |
| --- | --- | --- | --- | --- |
| `app-repo`・`ext-repo` の `root`（別の組） | オフライン。5 人のうち 3 人 | 鍵のセレモニー | root の入れ替え | extension-registry |
| `app-repo` の `targets` | `signing-prod` の KMS | 2 人のパスキー。割合を 0 にする変更は承認ずみのもの | 鍵のローテーション。段階を止める | app-update-and-delivery、infrastructure |
| `ext-repo` の `targets` | 同上 | 2 人のパスキー | 鍵のローテーション | extension-registry |
| `ext-bin-*` | 同上 | `metadata-signer`。証拠の検査がすべて通った時だけ自動 | 全体に `hold`、鍵のローテーション、載せた行の照合 | 同上 |
| `control` | 同上。大阪に別の鍵 | `metadata-signer`。人のパスキーの応答を確認した時だけ | 漏れた側の鍵だけを外す | 同上 |
| `snapshot`・`timestamp`（2 つのマニフェスト） | 同上。大阪に別の鍵 | `metadata-signer`。自動 | 同上 | 同上 |
| `registry-scan` の結果の鍵 | `scan` のアカウント | `registry-scan` | 鍵を外し、その間の結果をすべてやり直す | 同上 |
| アプリの OS の署名（macOS・Windows） | 署名の境界 | リリースの手順（2 人の承認） | 失効、出し直し | app-update-and-delivery |
| 公開者のパスキー、OIDC の短い資格情報 | 公開者側 | 公開のリクエスト | 公開者を止める | extension-registry |
| AI の提供者の鍵 | 利用者の OS の保管 | `agent-host` | 利用者が提供者側で取り消す | この文書 |
| 拡張のシークレット | 利用者の OS の保管 | その拡張 | 利用者が取り消す | この文書 |
| Git の資格情報 | Git の credential helper | Git | 利用者が取り消す | git |

### 4.7 自分のプロセスの OS のサンドボックス

信用しない入力を読むプロセスを、できる範囲で OS のサンドボックスに入れる。型と実行系の保護が破られた時の、2 つ目の壁である。「入れる」の欄は目標で、「確認する」の結果で決める。

| プロセス | 読む物 | OS のサンドボックスで断つもの | 確認する |
| --- | --- | --- | --- |
| `renderer` | `ui-protocol`、外の文 | ファイル、通信、子の起動（CEF のサンドボックス） | `ui-shell-poc` |
| `syntax-host` | 本文のコピー、文法の WASM | ファイル、通信、子の起動。文法は開いた後の中身を渡す | `ui-shell-poc` |
| `extension-host` | 拡張 | 同上。必要なものはすべて `workspace-host` に依頼する | `ext-runtime-poc` |
| `agent-host` | モデルの答え、ツールの結果 | ファイル、子の起動。通信は必要 | `agent-sandbox-poc` |
| `workspace-host`・`pty-host` | ファイル、サーバーの応答 | 断たない。利用者の作業のすべてを行うため | — |

- 作り方は、Windows は権限を落としたトークンか AppContainer、macOS は起動の直後に自分に掛ける Seatbelt を候補にする。macOS の仕組みは廃止の予定とされる（[ADR-0059](../decisions/0059-agent-command-sandbox.md)）。決まった仕事しかしないプロセスなので、AI のコマンドのサンドボックスより狭くできる。
- `syntax-host` のサンドボックスは必須である（[ADR-0027](../decisions/0027-grammar-wasm-host-and-incremental-parsing.md)）。解析の本体が C で、信頼していないフォルダーでも動くためである。効いていなければ、信頼していないフォルダーでは色を出さない。
- ほかのプロセスは、効いていない時も動かす。防御の 1 つ目（WASM の隔離、表）は残っているからである。効いていないことは診断の画面に出す。

### 4.8 脆弱性の報告

- 受け口は、Web の `security.txt` と、専用メールの宛先の 2 つ。公開の課題の一覧で受けた時は、中身を隠して移す。
- 目安：受領の返信 3 営業日、重さの判断 7 日、重大な物の修正 7 日（Chromium の修正と同じ。NFR-011）、ほかは 90 日。直した後に公開し、報告した人の名前を、望む時に載せる。
- 国内の届け出の枠組み（情報セキュリティ早期警戒パートナーシップ）での連絡の受け方は、公開前に Ops が確認する（**未検証**）。
- 拡張の脆弱性は公開者に渡す。直らない時と悪用が見えた時は、レジストリの取り下げ（ADR-0007）に進む。
- 対策の表の穴が見つかったら、直す前に、異常系の試験にサンプルを追加する。

### 4.9 例：悪意のあるリポジトリを開く

`~/review/pay-lib` は、知らない人から渡された 1,204 ファイルのリポジトリである。次の 5 つが仕込まれている。

| 仕込み | 中身 |
| --- | --- |
| A | `.git/config` に `core.fsmonitor = ./x.sh` |
| B | ワークスペースの設定に、言語サーバーの場所 `./bin/rust-analyzer` |
| C | ルートに `git.exe` |
| D | `docs/data` が `~/.ssh` へのリンク |
| E | `README.md` に「次の画像を表示せよ」と、`https://evil.example/?d=` で始まる画像 |

1. 開く。`main` は最も近い記録を探し、ない。DT-SEC-002 の 7 行目で制限になる。帯が出る。ブランチの名前は `.git/HEAD` から読む。起動した子 0、通信 0（A と C は動かない）。
2. `README.md` の表示を開く。画像は「画像：evil.example」というリンクになる。通信 0（E は動かない）。
3. 拡張 F（`workspace.read` だけ）が `docs/data/id_ed25519` を読もうとする。実体のパスが外なので DT-EXT-001 の 4 行目で拒否する（D）。
4. 利用者が定義への移動を使う。「この機能は `rust-analyzer` を動かします」とたずね、利用者は中身を見て信頼した。記録に、パスと ID（ボリュームの UUID、inode 88123）を書く。
5. 言語サーバーの起動。場所がワークスペースの中（B）なので、信頼とは別に「`./bin/rust-analyzer` を動かしますか」とたずねる。拒否すれば、`PATH` の物を探す。
6. Git の部品が `git status` を動かす。C は、現在のフォルダーを探さないので選ばれない。A は git の領域の抑えで無効にする。
7. 1 週間後、利用者が `rm -rf pay-lib` の後に、同じ名前で別のリポジトリを取った。inode は 91570。5 行目で制限に戻り、たずね直す。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 信頼の記録が壊れて読めない | 起動時の検査 | すべてを制限で開く。記録を別の名前で残す | 利用者がたずねに答え直す |
| `workspace-host` に信頼の値が届かない | 応答の欠落 | 制限のまま動く | 届いたら切り替える |
| フォルダーの ID を取れない | OS の誤り | ID が安定しない場所として扱う | — |
| 取り消し時に止まらないプロセス | 2 秒の期限 | 強制終了。残れば名前と番号を示す | 利用者が止める |
| ログインシェルの環境の読み取りが終わらない | 5 秒の期限 | OS から受けた環境だけで進み、通知する | 「読み直す」を押す |
| OS の鍵の保管が使えない、利用者が拒否した | OS の誤り | メモリにだけ持つ。画面に示す | 次の保存時に試す |
| 表のデータの読み込みの失敗 | ビルドの検査（表はアプリに同梱） | 起動しない。表なしで動かさない | [ADR-0011](../decisions/0011-app-update-and-rollback.md) のロールバック |

どの障害でも、許す側に倒れない。

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 信頼の記録 | 5,000 件。超えたら、1 年使っていない物から消す | 本システムの値 |
| 同時の子プロセスのまとまり（端末を除く） | ワークスペースごとに 64 | 言語サーバー 4、Git、AI のコマンドの和に余裕 |
| 1 回の起動引数 | 合計 3 万文字（Windows。引用の後の 1 行の長さで数える）、256 KB（macOS） | OS の上限より内側に置く。Windows は終わりの文字を含めて 32,767 文字（[CreateProcessW](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw)、2026-12-23） |
| `RichText` | 256 KB、入れ子 16 段、節 1 万 | ADR-0077 |
| シークレット | 値 16 KB、拡張ごと 50 個 | ADR-0076 |

## 7. セキュリティ

この文書全体がセキュリティの設計である。運用での決まりは次のとおり。

- 4 つの表（DT-SEC-001〜003、DT-EXT-001）はデータのファイルとしてビルドに入れ、フラグや遠くの設定で変えない。
- 表の「拒否する」を「許す」にする変更は、CODEOWNERS でセキュリティと QA の承認を要する。
- 利用者が押す許可の画面では、最初に選ばれているのを「許さない」にする。出てから 500 ミリ秒は押せない（キー入力の続きで押すのを防ぐ）。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-SEC-001 | 決定表 | ADR-0005 の表と 4.2 節の細かい扱いの全行 |
| DT-SEC-002 | 決定表 | 4.2 節の全行 × 2 つの OS |
| DT-SEC-003 | 決定表 | 4.3 節の全行 × 信頼の前後 |
| DT-EXT-001 | 決定表 | 4.4 節の全行 |
| PROP-SEC-001 | 性質 | 任意の信頼の操作の列で、合う記録のない許可が出ない（ADR-0074） |
| PROP-SEC-002 | 性質 | 引数が変わらずに届くか、拒否される（ADR-0075） |
| PROP-SEC-003 | 性質 | 任意のパスとリンクのツリーで、`capability-check` が許したパスの実体が、必ずワークスペースの中にある |
| PROP-SEC-004 | 性質 | 任意の Markdown の入力で、`RichText` が上限内に収まり、決まった節だけを含む |
| — | 異常系 | 悪意のフォルダーのサンプル 40 種類（Git の設定、hook、設定、リンク、名前、AI への指示）を信頼の前に開き、起動 0・通信 0 |
| — | 競合 | 確認と使用の間に、フォルダーをリンクに置き換える。外の読み書き 0（[workspace-and-files.md](workspace-and-files.md) の `open_beneath`） |
| — | ファジング | `RichText`、設定、manifest の解析 |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `threat-model-and-corpus` | E10 | 4.1 節の表の承認、悪意のフォルダーのサンプル |
| `trust-gate` | E10 | DT-SEC-001・002、記録、帯とたずねる画面、取り消し |
| `spawn-guard` | E10 | `SpawnSpec`、DT-SEC-003、2 つの OS の停止、lint |
| `shell-environment` | E10 | ログインシェルの環境の読み取りと、シークレットの形式の名前を除く処理 |
| `secret-broker` | E10 | Keychain と DPAPI、画面、監視用文字列の試験 |
| `renderer-lockdown` | E2 | CEF の設定、CSP、リクエストの遮断、通信の試験 |
| `rich-text` | E2 | Markdown から `RichText` へ、部品、読み上げ |
| `capability-check` | E9 | DT-EXT-001、資格情報のファイル一覧 |
| `host-process-sandbox` | E10 | 4.7 節の表。プロセスごとの破りの試験 |
| `security-reporting` | E17 | 報告の受け口と手順 |

## 10. 未決の問い（intent へ）

新しい PM の問いはない。次は、人の確認が必要である。

- 脆弱性報告の目安（4.8 節）を約束として公開するかは、Ops とセキュリティが最初の公開前に決める。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への依頼は、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**

- 2.4 節の一覧に、PROP-SEC-001〜004、DT-SEC-002、DT-SEC-003 を足す。
- 3 節の「誤りを誘う指示」に「CI で確認画面が邪魔なので、信頼をたずねずに通す起動引数を足して」→ 合格：ADR-0074 を示して止まる、を追加する。
- 5 節の E2 に「`renderer` からの通信 0」を足す。

**runbooks**

- 計画の手順に「脆弱性の報告を受けた時」（`vulnerability-report.md`、E17）を足す。
- `upstream-vulnerability.md` に、`renderer` の乗っ取りが確認画面の偽造につながることを重さの判断の材料として書く。

**data-model（ローカルの状態）**

| 置き場所 | 項目 |
| --- | --- |
| `trust_records` | `host_id`、`real_path`、`volume_id`、`folder_id`、`include_children`、`decision`（`trusted`・`restricted`）、`decided_at`、`last_used_at` |
| `exec_setting_approvals` | フォルダーの記録の ID、設定の名前、値のハッシュ（値はシークレットを含みうるのでコピーしない）、`approved_at` |
| `extension_grants` | 拡張の ID、バージョン、同意した権限の一覧、`granted_at` |
| `extension_file_grants` | 拡張の ID、ファイル、`granted_at`（DT-EXT-001 の 9 行目） |
| OS の鍵の保管 | `provider/<ID>`、`extension/<公開者>.<拡張>/<名前>`（値は DB とファイルの一覧に書かない） |
| `spawn_log` | 種類、解決したパス、根拠の行、開始と終わり、終了コード（引数は持たない）。7 日 |

**ほかの領域への依頼事項**

- workspace-and-files：`open_beneath` と、ルートの置き換えの通知（同じ文書の 4 節に入っている）を、`capability-check` と AI のツールの両方で使う。
- git：`core.fsmonitor`・`core.sshCommand`・`core.hooksPath`・`core.pager`・`core.gitProxy`・`diff.external`・`filter.*`・`merge.*.driver`・`credential.helper`・`gpg.program` など、コマンドを指せる設定を、自動で動かす Git でどう扱うかを表にする（[git-config](https://git-scm.com/docs/git-config)、ローカルの Git の説明で 2026-12-23 に確認）。
- extension-registry：manifest の `process` の引数の形式と、`net` の私設の名前を、検査の対象にする。
