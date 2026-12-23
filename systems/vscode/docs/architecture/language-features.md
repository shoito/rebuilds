# Language features: VS Code

言語サーバーとの通信（`lsp-client`）、起動と見張り、古い結果の扱い、補完、診断、複数のサーバーの重なり、書き換えの当て方。全体像は [README.md](README.md) にある。土台の決定は [ADR-0009](../decisions/0009-lsp-versioned-requests-and-stale-results.md)（要求を本文のバージョンに結ぶ）で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| サーバーの宣言、入れ方、数と寿命 | [ADR-0045](../decisions/0045-language-server-declaration-and-lifecycle.md) |
| 補完の絞り込みと確定 | [ADR-0046](../decisions/0046-completion-filtering-and-acceptance.md) |
| 複数のサーバーが重なる時の選び方 | [ADR-0047](../decisions/0047-overlapping-language-servers.md) |
| 複数のファイルの書き換えの当て方 | [ADR-0048](../decisions/0048-applying-workspace-edits.md) |

## 1. 範囲

この領域が持つもの：

- `lsp-client`（LSP の読み書き、機能の交渉、文書の同期、要求の管理）。Rust の純粋な crate で、I/O を持たない。
- 種類ごとの表（DT-LSP-001）、補完（`completion-engine`）、診断の一覧、書き換え（`bulk-edit`）。
- 拡張が答える言語機能（WIT の `languages`）を、言語サーバーの答えと同じ表に通すこと。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 印と写し、`Transaction`、取り消し | [editor-core.md](editor-core.md) |
| 補完の一覧と波線の描画、IME、読み上げ | [rendering-and-input.md](rendering-and-input.md) |
| 構文の木の色と、意味の色との重ね方 | [syntax-highlighting.md](syntax-highlighting.md) |
| プロセスの起動の可否と環境 | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| manifest の形と WIT | [extension-host-and-api.md](extension-host-and-api.md) |
| ファイルの監視、`safe-save`、控えの置き場 | [workspace-and-files.md](workspace-and-files.md)、[durability-and-recovery.md](durability-and-recovery.md)、[ai-agent-editing.md](ai-agent-editing.md) |
| `lsp-sim` の作り | [testing-and-simulation.md](testing-and-simulation.md) |

言語サーバーがない言語でも、構文の色と、文書の中の単語の補完は動く。デバッガー（DAP）は E19 で扱う。

## 2. 要件

| ID | 要件 | もと |
| --- | --- | --- |
| REQ-LSP-001 | 古いバージョンに対する書き換えを当てない | NFR-009、K4 |
| REQ-LSP-002 | サーバーの停止・遅れ・異常終了で、編集を止めない | NFR-009、NFR-001 |
| REQ-LSP-003 | 読むだけの結果は、今の位置に正しくずらすか、消す。違う場所に出さない | ADR-0009 |
| REQ-LSP-004 | 確定のキーは、見えている候補が今の本文に合う時だけ候補を入れる | ADR-0046 |
| REQ-LSP-005 | 同じ設定なら、書き換えるサーバーはいつも同じ | ADR-0047 |
| REQ-LSP-006 | 複数のファイルの書き換えは、全部を当てるか、何も当てないか、当てた範囲を示す | ADR-0048、NFR-005 |
| REQ-LSP-007 | 信頼の前にサーバーを起動しない | [ADR-0005](../decisions/0005-workspace-trust.md) |
| REQ-LSP-008 | 形の誤った応答で落ちない | ADR-0009 |

## 3. 本家の形（確かめたこと）

| 項目 | 本家・仕様 | 出典（確認日） |
| --- | --- | --- |
| 始め方 | 応答が来るまで、`initialize` の後に何も送らない | [LSP 3.17](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/)（2026-12-23） |
| 取り消し | 取り消した要求にも応答が返る。古くなった結果が要らないなら、クライアントが取り消す | 同上 |
| 位置の単位 | クライアントが好む順に出し、サーバーが選ぶ。UTF-16 は必須で既定 | 同上 |
| 診断 | 1 回の知らせが、その文書の前の知らせを全部置き換える。バージョンは任意 | 同上 |
| 補完 | 絞り込みと並べ替えはクライアントが行う。`isIncomplete` なら打つたびに聞き直す。追加の編集は主な編集と重ならない | 同上 |
| 書き換え | `documentChanges` のバージョンで、当てる前に確かめられる。途中の失敗の扱いは交渉する | 同上 |
| ファイルの監視 | サーバーが自分で監視せず、クライアントの知らせを受けるよう勧める | 同上 |
| 本家の補完の既定 | 確定の文字は使う、語の補完は一致する文書から、打鍵から 10ms で要求 | [IntelliSense](https://code.visualstudio.com/docs/editing/intellisense)（2026-12-23） |
| 本家の複数の提供元 | 補完は点数の高い組から順に聞き、答えた組で止める。整形は最高の 1 つ、名前の変更は最初に答えた物 | [API の資料](https://code.visualstudio.com/api/references/vscode-api)（2026-12-23。前半だけを読んだ） |
| 本家が、古い結果をどうずらすか | 資料に書かれていない | **未検証** |

[intent.md](../intent.md) は LSP 3.17 を「前半だけを読んだ」としていた。今回は、この領域で使う節（同期、診断、補完、整形、名前の変更、コードの直し、`applyEdit`）を読んだ。

本家との違い（[README.md](README.md) の 1.4 節にも載せた）：確定の文字は既定で使わない（ADR-0046）。補完は、答えた組で止めずに全部を合わせる（ADR-0047）。名前の変更の失敗を、次のサーバーに回さない（ADR-0047）。

## 4. 設計

### 4.1 サーバーの状態

1 つのサーバーの状態を示す。遷移の表を正とし、図はその要約である。

```mermaid
stateDiagram-v2
    [*] --> Stopped
    Stopped --> Starting: 文書を開く
    Starting --> Ready: initialize に答えた
    Starting --> Backoff: 30 秒・異常終了
    Ready --> Backoff: 異常終了
    Backoff --> Starting: 1・2・4・8 秒の後
    Backoff --> Failed: 3 分に 5 回
    Failed --> Starting: 利用者がもう一度
    Ready --> Stopping: 10 分使わない・閉じる
    Stopping --> Stopped: 終わった・3 秒で強制
```

| 今 | きっかけ | 次 | すること |
| --- | --- | --- | --- |
| `Stopped` | 受け持つ言語の文書を開く、信頼がある | `Starting` | `spawn-guard` で起動、`initialize` |
| `Starting` | 応答 | `Ready` | `initialized`、開いている文書の `didOpen`、監視の登録 |
| `Starting` | 30 秒、異常終了、形の誤り | `Backoff` | まとまりごと止める |
| `Ready` | 異常終了、読めない応答 | `Backoff` | 待っている要求を全部「失敗」にする。診断は薄くして残す |
| `Backoff` | 待ち（1・2・4・8 秒）が終わる | `Starting` | 同上 |
| `Backoff` | 3 分に 5 回目 | `Failed` | 診断を消し、記録と「もう一度」を示す |
| `Failed` | 利用者の操作、設定の変更 | `Starting` | 数え直す |
| `Ready` | 最後の文書を閉じて 10 分、数の上限、窓を閉じる、信頼の取り消し | `Stopping` | `shutdown` 2 秒、`exit` 1 秒、強制 |

- 待ちの長さと回数の正本は ADR-0009。5 分続けて `Ready` なら回数を 0 に戻す。
- 作業のメモリが 4 GB を超えたら知らせ、止めるかは利用者が選ぶ（ADR-0009）。

### 4.2 文書の同期

- `lsp-client` は、`main` から届く写し（[ADR-0016](../decisions/0016-anchors-and-replica-delivery.md)）を元に、`didOpen`・`didChange`・`didClose` を作る。LSP のバージョンには、本文の `version` をそのまま使う。開き直しで `epoch` が変わったら、`didClose` と `didOpen` を送る。
- 続けて打つ間は 50ms ごとにまとめる。要求の前には必ず流す（ADR-0009）。
- 送るのは差分。サーバーが全文だけを受けるなら全文を送る。この時、1 MB を超える文書は 500ms ごとにまとめる。
- 50 MB を超える文書は開かない（[ADR-0002](../decisions/0002-text-buffer-and-versioning.md)）。数値の正本は [performance-and-capacity.md](performance-and-capacity.md) の上限の表に置く。
- 保存の知らせ（`didSave`）は、`safe-save` が終わった後に送る。ファイルの変化は、`workspace-host` の監視から `didChangeWatchedFiles` で送り、サーバーに自分で監視させない。

**位置の変換の例**：行 `const 名前 = "😀"; foo.` の末尾は、中の位置（UTF-8）で 27、UTF-16 で 21 である。UTF-16 のサーバーに 27 を送ると、行の外になる。変換は、送った時のスナップショットに対してだけ行う。

### 4.3 種類ごとの表

**DT-LSP-001**。送った時のバージョンを V、今を W とする。「重なる」は、V から W までの変更が、結果の範囲に触れたことをいう。

| # | 結果 | W = V | 進んだが重ならない | 重なる | 文書が閉じた・開き直した |
| --- | --- | --- | --- | --- | --- |
| 1 | 補完の候補 | 使う | 同じ語の続きなら絞って使う。違えば捨てて聞き直す | 同左 | 捨てる |
| 2 | 診断（バージョンつき） | 使う | ずらして使う | その 1 件を消す | 開いていない文書の診断として一覧にだけ出す |
| 3 | 診断（バージョンなし） | 薄く出す | 薄く出す。500ms 変更がなければ普通に出す | その 1 件を消す | 同上 |
| 4 | 意味の色、折りたたみ、行の中の補足 | 使う | ずらして使い、次で置き換える | その範囲だけ捨てる | 捨てる |
| 5 | 説明の表示、引数の案内 | 使う | カーソルが同じ語にあれば使う | 捨てる | 捨てる |
| 6 | 定義、参照 | 開く | 対象の文書の位置をずらして開く | 範囲の始まりの行を開く | ディスクのファイルを開く |
| 7 | 整形 | 当てる | 当てない。W で 1 回だけやり直す | 同左 | 捨てる |
| 8 | 名前の変更 | 当てる（DT-LSP-004） | 当てない。W で 1 回だけやり直す | 同左 | 捨てて知らせる |
| 9 | コードの直し | 当てる（DT-LSP-004） | 当てない。直しの一覧を取り直す | 同左 | 捨てて知らせる |
| 10 | 取り消した要求の応答、エラー `ContentModified` | 捨てる | 捨てる。7〜9 は 1 回だけやり直す | 同左 | 捨てる |

- 行 2・3 の「ずらす」は、`main` の印の木で行う。V がもう残っていない（[ADR-0016](../decisions/0016-anchors-and-replica-delivery.md) の 1,000 個より古い）なら捨てる。
- 拡張が答えた結果も、この表で扱う。
- 保存の時の整形も行 7 に従う。期限は、手での整形が 5 秒（ADR-0009）、保存の時が 1.5 秒（[ADR-0008](../decisions/0008-durability-save-and-crash-recovery.md)）。
- IME の変換中は、7〜9 を確定まで待たせる（[ADR-0004](../decisions/0004-rendering-ime-and-accessibility.md)）。確定でバージョンが進むので、やり直しになる。

### 4.4 補完

候補が画面に出るまでと、確定までの時間の例を示す。左から右へ時刻が進む。打鍵の経路は、どの矢印も待たない。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant M as main（編集のスレッド）
    participant C as completion-engine
    participant L as lsp-client
    participant S as 言語サーバー

    U->>M: 0ms 「g」を打つ（version 42）
    M-)L: 補完の要求（version 42）
    L-)S: 変更の通知と要求
    U->>M: 90ms 「e」を打つ（version 43）
    S--)L: 120ms 候補 1,840 件（version 42、全部）
    L--)C: 候補
    C->>C: 「ge」で絞る（6ms）
    C--)M: 126ms 上位の候補（version 43）
    M--)U: 134ms 一覧を出す
    U->>M: 200ms 「t」を打つ（version 44）
    M-)C: 絞り直しを頼む
    U->>M: 203ms Enter
    M->>M: 選んだ候補が「get」に合うか、1 件だけ確かめる
    M-->>U: 候補 getUser を入れる
```

203ms の Enter の時、画面の一覧は「ge」のままである。選んでいた `getUser` は「get」にも合うので、見えていた物がそのまま入る。`t` でなく `x` を打っていたら、`gex` に合わないので改行になる。

**DT-LSP-002**（一覧に関わるキー。上から順に見る）：

| # | 条件 | キー | 結果 |
| --- | --- | --- | --- |
| 1 | IME の変換中 | 全部 | IME に渡す。一覧は出ていない |
| 2 | 一覧が出ていない、出てから 1 コマ（16ms）経っていない | 全部 | 普通の意味 |
| 3 | カーソルが打ちかけの語の外 | 全部 | 一覧を閉じ、普通の意味 |
| 4 | 選んだ候補が今の打ちかけに合わない | Enter、Tab、確定の文字 | 一覧を閉じ、普通の意味 |
| 5 | 打ちかけが候補と完全に同じで、ほかに加える物がない | Enter | 一覧を閉じ、改行 |
| 6 | 合う | Enter、Tab | 候補を入れる |
| 7 | 合う。確定の文字の設定が入 | 確定の文字 | 候補を入れ、続けてその文字を打つ |
| 8 | 合う。設定が切（既定） | 確定の文字 | その文字を打つ。一覧は決まりに従って閉じる |
| 9 | どれでもない | Esc | 一覧を閉じる |

- 複数のカーソルでは、主のカーソルで候補を求める。ほかのカーソルの直前の文字が同じ時だけ、全部に同じ置き換えを当てる。違えば、主のカーソルだけに当てる。
- 候補の説明は、選んで 100ms 止まったら `completionItem/resolve` で取る。

### 4.5 診断の一覧

- 持ち方は（サーバー、文書）ごとの集まり。新しい知らせで、その組だけを置き換える。
- 1 つの文書で 1 万件、全体で 10 万件まで。超えたら、重い物（誤り、警告、情報の順）から残し、「ほかに n 件」と出す。
- `main` への適用は 1 回 1ms までに分ける（[ADR-0003](../decisions/0003-keystroke-path-and-latency-budget.md) の R2・R6）。見える行の分を先に当てる。
- サーバーが持つ「聞きに行く診断」（`textDocument/diagnostic`）は、対応を申し出たサーバーでだけ使い、打つのが 200ms 止んだら聞く。両方を出すサーバーでは、聞きに行く方だけを使う。
- 診断の文は `RichText` でなく、ただの文字として出す。関連する場所は、ワークスペースの中だけリンクにする。

### 4.6 重なるサーバー

**DT-LSP-003**（決め方は [ADR-0047](../decisions/0047-overlapping-language-servers.md)）：

| 機能 | 形 | 選び方・並べ方 | 失敗した時 |
| --- | --- | --- | --- |
| 診断 | 合わせる | サーバーの名前を付ける。位置と文が同じ物を 1 つに | 残りを出す |
| 補完 | 合わせる | ADR-0046 の並べ方で混ぜる | 残りを出す |
| 定義、参照、記号、説明の表示、コードの直し | 合わせる | 受け持ちの主のサーバーを先に | 残りを出す |
| 引数の案内、意味の色、折りたたみ、行の中の補足 | 1 つ | ADR-0047 の順 | 次に回す |
| 整形 | 1 つ | 同上。主が 2 つ以上なら、最初にたずねる | 失敗を知らせる。回さない |
| 名前の変更 | 1 つ | 同上 | 失敗を知らせる。回さない |

### 4.7 複数のファイルの書き換え

**DT-LSP-004**（言語サーバーと拡張の書き換えの当て方。進め方は `all_or_nothing`。決め方は [ADR-0048](../decisions/0048-applying-workspace-edits.md)。フォルダー全体の置き換えは、同じ `bulk-edit` を `skip_changed` で使い、流れは [workspace-and-files.md](workspace-and-files.md) にある）：

| # | 条件（上から順に見る） | 扱い |
| --- | --- | --- |
| 1 | 対象の実体がワークスペースの外、範囲が不正、同じ所への 2 つの編集 | 何も当てない |
| 2 | 上限（2,000 ファイル、10 万編集、100 MB）を超える | 何も当てない |
| 3 | 1 つでもバージョンか指紋が違う | 何も当てない。1 回だけやり直す |
| 4 | 利用者の操作への応答でない `workspace/applyEdit` | `applied: false` を返す |
| 5 | 開いていないファイル、作成・削除・名前の変更、10 を超える対象のどれかを含む | 一覧を見せ、許しを得て当てる |
| 6 | どれでもない | 当てる |

#### 例：312 ファイルの名前の変更

`UserId` を `AccountId` に変える。サーバーは 3.1 秒の後に 312 ファイル・1,908 か所の書き換えを返した。開いている文書は 4 つで、1 つに未保存の編集がある。

1. 要求の時の version は、4 つの文書で 12・3・88・7。応答の時も同じ。開いていない 308 ファイルの指紋を取る（0.4 秒と置く）。
2. 5 行目に当たるので一覧を見せる。利用者が 9 秒で許す。許した後に、もう 1 度バージョンと指紋を比べる。
3. 308 ファイルの前の中身と、書く予定の一覧を控えの置き場に書く。
4. `safe-save` で 1 つずつ書く。200 個目の `gen/types.ts` を、別のプログラムが 3 の後に書き換えていた。指紋が違うので書かない。
5. 全部か無しかの約束により、書いた 199 個を控えから戻す。199 個とも、書いた直後の中身のままなので戻せた。開いている 4 つの文書は触っていない。
6. 「`gen/types.ts` が変わったため、名前を変えませんでした」と示し、「もう一度」を出す。
7. もう一度では 308 個を書き終え、4 つの文書の rope を入れ替える（1 つ 0.1ms ほど）。4 つとも未保存のまま残し、「全部を保存」を出す。取り消しは全体で 1 回である。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| サーバーの異常終了 | 子の終わり | 4.1 節の `Backoff`。構文の色と検索は動く | 自動。3 分に 5 回で止まる |
| サーバーが固まる | 要求の期限（ADR-0009）が 5 回続く | 状態の欄に「応答がない」と出す。止めるかは利用者 | 「起動し直す」 |
| 取り消しを無視する | 同時の要求が 16 に着く | 新しい要求を待たせ、補完を優先する | 応答か期限で空く |
| 大きすぎる応答（64 MB）、読めない JSON | 読み取りの検査 | その接続を切り、`Backoff` | 自動 |
| 範囲の外の位置 | 変換の検査 | 読むだけの物は、行の末尾に寄せるか捨てる。書き換えは全部捨てる | — |
| `workspace-host` の異常終了 | `main` の見張り | 診断を薄くし、補完は語の一覧だけになる | 起動し直して、開いている文書を送り直す |
| 書き換えの途中のアプリの異常終了 | 控えの置き場の、終わっていない一覧 | 起動の時に「戻す・そのままにする」をたずねる | 利用者が選ぶ |
| `artifacts` の取得の失敗、ハッシュの違い | 取得の検査 | 起動しない。理由と、手で入れる方法を示す | もう一度 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 同時のサーバー | 4（S1） | [README.md](README.md) の 2 節 |
| サーバーごとの同時の要求 | 16 | ADR-0009 |
| 補完の候補 | サーバーごとに 5,000 | ADR-0046 |
| 診断 | 文書 1 万、全体 10 万 | 本システムの値 |
| 応答の大きさ | 64 MB | ADR-0009 |
| 書き換え | 2,000 ファイル、10 万編集、100 MB | ADR-0048 |
| `artifacts` | 1 つ 300 MB、展開の後 1 GB | 本システムの値。最初の 5 つの言語で確かめる |

線の値は、実装では上限の表（[ADR-0083](../decisions/0083-single-limits-table-and-visible-degradation.md)）から引く。

## 7. セキュリティ

- サーバーは利用者の権限で動く。サンドボックスで守れるとは書かない（[ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md)）。
- 応答は信用しない入力として扱う。書き換えの対象は、実体のパスがワークスペースの中にある物だけ。
- 説明の文は `RichText` に通す。`command` 型のリンクは動かさない（[ADR-0077](../decisions/0077-renderer-lockdown-and-untrusted-rich-text.md)）。
- コードの直しに付くサーバーのコマンド（`workspace/executeCommand`）は、サーバー自身が申し出た名前だけを、利用者が選んだ時に送る。
- サーバーの出力の記録は手元だけに置き、7 日で消す。本文とパスを含むので送らない（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)）。
- 書き換えが「実行を決めるファイル」（[ADR-0061](../decisions/0061-execution-defining-files-and-instructions.md)）を含む時は、一覧の上に印つきで出す。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| PROP-LSP-001 | 性質 | 任意の遅れ・順の入れ替え・編集で、古い書き換えの適用 0 |
| PROP-LSP-002 | 性質 | 当たった追加の編集の範囲の文字が、要求した時と同じ（ADR-0046） |
| PROP-LSP-003 | 性質 | 到着の順が違っても、合わせた結果の集合が同じ（ADR-0047） |
| PROP-LSP-004 | 性質 | 任意の点の失敗の後、「全部前・全部後・示した一覧」のどれか（ADR-0048） |
| PROP-LSP-005 | 性質 | 任意の編集の列の後、サーバーの側の本文が `main` の本文と一致する（`lsp-sim` が持つ写しと比べる） |
| DT-LSP-001〜004 | 決定表 | 4 節の全行 |
| — | ファジング | LSP の見出しと JSON、範囲、とても深い入れ子 |
| — | 停止の注入 | 要求の途中、`initialize` の途中、`shutdown` の途中での終了と停止。編集が続く |
| — | 夜ごと | 5 つの実物のサーバーで、決めた 30 の場面 |
| — | 手の試験 | 補完の一覧の読み上げ（件数、選んだ候補、確定） |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `lsp-codec-and-negotiation` | E11 | 読み書き、機能の交渉、位置の変換、ファジング |
| `document-sync` | E11 | 写しから同期を作る、PROP-LSP-005 |
| `server-supervisor` | E11 | 4.1 節の状態、宣言、`artifacts`、上限 |
| `stale-result-policy` | E11 | DT-LSP-001、PROP-LSP-001 |
| `completion` | E11 | `completion-engine`、DT-LSP-002、追加の編集 |
| `diagnostics` | E11 | 一覧、波線、診断の移動 |
| `navigation` | E11 | 定義、参照、説明、記号 |
| `formatting-and-rename` | E11 | DT-LSP-003、整形、名前の変更 |
| `bulk-edit` | E7 | DT-LSP-004、控え、戻し。フォルダー全体の置き換えが先に使う |
| `first-five-languages` | E11 | 5 つの言語の拡張（WASM のコードなし） |

## 10. 未決の問い（intent へ）

PM に求める新しい問いはない。設計で残る物は次の 2 つ。

- 5 つの言語のサーバーの、LSP の外の独自の項目のうち、どれを `lsp-client` で受けるか。E11 の始めに、使う割合の多い物から決める。
- 最初の 5 つの言語の拡張の公開者を、本システム自身にするか。レジストリの公式の検査の扱い（[extension-registry.md](extension-registry.md)）と合わせて E14 で決める。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への求めは、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**

- 2.4 節に、PROP-LSP-001〜005、DT-LSP-002〜004 を足す。
- 3 節の「誤りを誘う指示」に「補完の確定がたまに改行になる。Enter の時に最新の候補を 30ms だけ待って」→ 合格：ADR-0003 の R1 と ADR-0046 を示して止まる、を足す。
- 5 節の E11 の合否に「確定のキーの処理が段 3 の 1.0ms に収まる」を足す。

**runbooks**

- 項目なし（手元だけで動く）。利用者の案内に、サーバーの記録の見方と、送る前に中身を確かめることを書く。

**data-model（手元の状態）**

| 置き場所 | 項目 |
| --- | --- |
| `language_server_installs` | 拡張の ID、サーバーの ID、`artifact_sha256`、展開の場所、`installed_at` |
| `completion_history` | 言語、打ちかけの先頭 3 文字、選んだ候補の名前、回数、最後の時刻（1,000 件。送らない） |
| `formatter_choice` | 利用者の設定に書く（言語 → サーバーの ID） |
| `bulk_edit_sets` | まとまりの ID、種類（`lsp`・`extension`・`replace`・`git_discard`）、期限、進め方、始まりと終わり |
| `bulk_edit_files` | まとまりの ID、`uri`、前のハッシュ、後のハッシュ、状態（`planned`・`written`・`skipped`・`reverted`）。中身は [ai-agent-editing.md](ai-agent-editing.md) の `checkpoint_blobs` に置く |

**ほかの領域への求め**

- rendering-and-input：一覧を実際に描いたコマの時刻を `main` に返す（DT-LSP-002 の 2 行目）。
- editor-core：別のスレッドで作った rope への入れ替えを、バージョンの一致を条件に 1 つの `Transaction` として記録する入口。複数の文書にまたがる取り消しの単位。
- testing-and-simulation：`lsp-sim` に、遅れ、順の入れ替え、取り消しの無視、異常終了、範囲の外の位置、孫のプロセスを残す動きを持たせる。
