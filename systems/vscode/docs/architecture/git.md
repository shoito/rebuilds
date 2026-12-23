# Git: VS Code

Git のコマンドの使い方、状態の更新、差分とステージ、枝と送受信、競合の画面、認証の中継、危ない設定の抑えの設計。全体像は [README.md](README.md) にある。

## 1. 範囲

この領域が持つもの：

- `git-runner` と、対応する Git のバージョン（[ADR-0053](../decisions/0053-git-cli-runner-and-minimum-version.md)）
- リポジトリの状態と、その更新（[ADR-0054](../decisions/0054-git-status-refresh-and-large-repositories.md)）
- ステージ、捨てる、コミット、枝、取得、取り込み、送信（[ADR-0055](../decisions/0055-partial-staging-and-guarded-discard.md)）
- 競合の一覧と、解決の流れ
- 認証の中継と、リポジトリの設定の抑え（[ADR-0056](../decisions/0056-credential-relay-and-repository-config-guard.md)）

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 差分の計算と画面 | [rendering-and-input.md](rendering-and-input.md)（[ADR-0022](../decisions/0022-text-diff-engine-and-diff-view.md)） |
| 3 者の比べ（`merge3`）と、その画面の決まり | [durability-and-recovery.md](durability-and-recovery.md) |
| 信頼と起動 | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| 控えの置き場 | [ai-agent-editing.md](ai-agent-editing.md)（[ADR-0058](../decisions/0058-checkpoint-store-and-revert.md)） |
| プルリクエスト、課題、ホスティングごとの連携 | S1 で持たない |

S1 の操作は、intent の範囲（状態、差分、ステージ、コミット、枝、取得と送信、競合の表示）だけである。`clone`、`stash`、履歴の図、行ごとの作者、サブモジュールの操作、`rebase` の並べ替えは、画面に持たない。端末から使え、結果は状態に反映する。

サーバーの側の Git は [GitHub の git-protocols.md](../../../github/docs/architecture/git-protocols.md) が扱う。

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-004 | 待機の CPU 1% 以下。裏の `git status` に上限を持つ |
| NFR-005 | Git の操作で、未保存の編集を失わない |
| NFR-013 | 資格、枝の名前、パスを送らない |
| NFR-015 | サービスなしで動く |
| ADR-0005 | 信頼の前は Git を起動しない |
| E13 の合否 | 秘密がログに出ない。端末の Git と結果が同じ |

この領域の要件：

- **REQ-GIT-001**：同じ操作を端末の Git で行った時と、リポジトリの結果が同じになる。
- **REQ-GIT-002**：裏の動きで、利用者の Git をロックで失敗させない。
- **REQ-GIT-003**：保存から状態の表示まで p95 1.5 秒（10 万ファイル、`ref-mac`・`ref-win`）。
- **REQ-GIT-004**：エディタの「捨てる」で消えた中身を、7 日の間、戻せる。
- **REQ-GIT-005**：エディタは Git の資格を保存しない。

## 3. 本家の形（確かめたこと）

いずれも 2026-12-23 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| Git | 利用者の機械の Git を使う | [Overview](https://code.visualstudio.com/docs/sourcecontrol/overview) |
| ステージ | ファイル、選んだ行 | [Staging](https://code.visualstudio.com/docs/sourcecontrol/staging-commits) |
| 捨てる | 追跡しているファイルの変更は、ゴミ箱に入らない。戻せる保証はない | 同上 |
| 自動の取得 | エディタの窓では既定で切。間隔の既定は 180 秒 | [Remotes](https://code.visualstudio.com/docs/sourcecontrol/repos-remotes) |
| 認証 | SSH の設定と credential helper に任せる | [FAQ](https://code.visualstudio.com/docs/sourcecontrol/faq) |
| 競合 | 印の上のボタンと、3 つの欄の画面。「完了」はそのファイルをステージするだけで、`rebase` の続きは端末で行う | [Merge conflicts](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts) |
| 必要なバージョン、状態の更新の間隔、危ない設定の抑え | 上のページに書かれていない | **未検証** |

意図した違い：捨てる前に控えを取る。`rebase` などの「続ける・やめる」も画面から行える。親のフォルダーのリポジトリは、別に信頼をたずねる。

## 4. 設計

### 4.1 リポジトリを見つける

1. 信頼の前：根の `.git` だけを見る。`HEAD` を読み、枝の名前を出す。
2. 信頼の後：`git rev-parse` に、作業ツリーの根、`.git` の実体、共通の `.git` をたずねる。
3. 3 つの場所の全部について、信頼（DT-SEC-002）を問う。1 つでも外なら、枝の名前だけを出し、「親のフォルダーのリポジトリを信頼する」を示す。
4. フォルダーの中の別のリポジトリは、深さ 2 までを自動で見つける。より深いものは、中のファイルを開いた時に見つける。

2 の `git rev-parse` 自体は、設定のコマンドを動かさない見込みだが、親のリポジトリの設定を読む。このため、手順 2 の前に、自分で上のフォルダーへ `.git` を探し、信頼したフォルダーの外に見つけたら、Git を起動せずに 3 へ進む。

### 4.2 状態の更新

1 つのリポジトリの更新のステートマシン。表が正である。

| 今 | 出来事 | 次 | すること |
| --- | --- | --- | --- |
| `fresh` | きっかけ | `settling` | 300ms の静けさを待つ。最長 2 秒 |
| `settling` | 静か、かつ間が過ぎた | `running` | `git status` を 1 本 |
| `settling` | 窓が後ろにある | `parked` | — |
| `running` | きっかけ | `running` | 「もう 1 回」の印 |
| `running` | 終わり、印なし | `fresh` | 表示を替え、次までの間を決める |
| `running` | 終わり、印あり | `settling` | 表示を替える |
| `running` | 失敗、30 秒の期限 | `stale` | 前の表示に「古い」の印と理由 |
| `stale` | きっかけ、手の更新 | `settling` | — |
| `parked` | 窓が前に来た | `settling` | — |

```mermaid
stateDiagram-v2
    [*] --> settling: リポジトリを見つけた
    settling --> running: 静か・間が過ぎた
    settling --> parked: 窓が後ろ
    parked --> settling: 前に来た
    running --> fresh: 終わり
    running --> settling: 終わり・もう 1 回
    running --> stale: 失敗・期限
    fresh --> settling: きっかけ
    stale --> settling: きっかけ
```

- 自分の `git status` は索引を書かないので、きっかけの輪にならない。
- 枝の先と遅れの数は同じ出力（`--branch`）から取る。
- 結果は `view` の組で送る。1 万件を超えた分は送らない。

### 4.3 コマンドの組み立て

自動で動くもの（状態、差分、自動の取得）と、利用者が押したものを、型で分ける。

**DT-GIT-001**（コマンドを指せる設定 × どちらの実行か）。設定の名前は、手元の Git の説明（2.54）で確かめた。

| # | 設定 | 自動の実行 | 利用者の操作 |
| --- | --- | --- | --- |
| 1 | `core.fsmonitor` が真偽の値 | そのまま（Git に組み込みの見張り） | そのまま |
| 2 | `core.fsmonitor` がコマンドで、利用者の設定にある | そのまま | そのまま |
| 3 | `core.fsmonitor` がコマンドで、リポジトリの設定にある | 切る（`-c core.fsmonitor=false`） | そのまま |
| 4 | `diff.external`、`diff.<driver>.command`、`textconv` | 使わない（`--no-ext-diff --no-textconv`） | 画面の差分では使わない |
| 5 | `core.pager`、`core.editor`、`sequence.editor` | 使わない（`--no-pager`、何もしない編集の道具を指す） | 同じ。文は画面から渡す |
| 6 | `filter.<driver>.clean`・`smudge`・`process` | 利用者の設定にある定義だけ。リポジトリの設定で定義されていれば、状態の更新を止めて示し、1 回たずねる | そのまま |
| 7 | `core.hooksPath` と hook | 状態と差分では動かない。自動の取得では切る（空のフォルダーを指す） | そのまま。出力を見せる |
| 8 | `core.sshCommand`、`core.gitProxy`、`credential.helper` | 自動の取得で、リポジトリの設定にあれば取得しない | そのまま |
| 9 | `gpg.program` など署名の道具 | 使わない | そのまま |
| 10 | `merge.<driver>.driver` | 使わない | そのまま |
| 11 | フォルダーの中の裸のリポジトリ | `safe.bareRepository=explicit` を付ける | 付けない（hook の中の Git に及ぶため） |
| 12 | `ext::` の形のリモート | 取得しない | Git の既定（使えない）のまま |

- 「利用者の設定」か「リポジトリの設定」かは、`git config --show-scope` で見分ける。リポジトリを見つけた時と、`.git/config` が変わった時に調べる。
- 6 行目で切らずに止めるのは、`filter` を切ると、全部のファイルが変わったように見えるからである。許しは、フォルダーの信頼の記録と、設定の値の組に付ける。
- 利用者の操作を抑えないのは、信頼が「この中のコードを実行してよい」という意味だからである（[ADR-0005](../decisions/0005-workspace-trust.md)）。

期限：状態 30 秒、差分 10 秒、取得と送信は期限なしで、進みと「止める」を出す。コミットは、hook が長いことがあるので期限なし。

### 4.4 未保存の文書と、作業ツリーを書き換える操作

**DT-GIT-002**（操作 × 未保存の文書）：

| # | 操作 | 対象の未保存の文書 | 扱い |
| --- | --- | --- | --- |
| 1 | ステージ、部分のステージ | ある | そのファイルを保存してから。競合なら止める |
| 2 | コミット | ステージした中に、未保存のものがある | 「保存してステージする・ステージしたものだけ・やめる」 |
| 3 | コミット | ステージしていない未保存だけ | たずねない |
| 4 | 枝の切り替え、取り込み（`pull`）、続ける・やめる | ある | 「全部を保存してから・そのまま進む・やめる」。そのまま進めば、変わった文書は競合の印になる |
| 5 | 捨てる | その文書が未保存 | 未保存の中身も控えに取り、本文も戻す。1 回で戻せる |
| 6 | 取得（`fetch`）、送信 | ある | 関係しない |

- Git は未保存の本文を知らない。4 行目を黙って進めると、「枝を替えたのに、古い枝の変更を保存する」が起きる。

操作ごとの既定：

| 操作 | コマンドの形 | 守り |
| --- | --- | --- |
| コミット | `git commit -F -` | 文は標準入力。空の文は断る。直前のコミットの直しは、送信済みなら注意 |
| 枝の切り替え | `git switch` | Git が拒んだら理由を見せる。`--discard-changes` は使わない |
| 枝の削除 | `git branch -d` | 取り込んでいない枝は、消える先頭のコミットの番号を見せてたずねる |
| 取り込み | `git fetch` の後、`git merge --ff-only` | 早送りできなければ、合わせる・載せ直すをたずねる。利用者の `pull.rebase` があれば従う |
| 送信 | `git push --porcelain` | 強制の送信を持たない。拒まれたら、先に取り込むことを勧める |

- `index.lock` があって失敗したら、100ms から倍にして 5 回試す。それでもだめなら「ほかの Git が動いています」と示す。**ロックのファイルは消さない。**

### 4.5 競合の解決

途中の操作は、`MERGE_HEAD`、`rebase-merge`・`rebase-apply`、`CHERRY_PICK_HEAD`、`REVERT_HEAD` の有無で知る。場所は `git rev-parse --git-path` で得る。競合のファイルは、状態の出力の `u` の行から得る。

```mermaid
stateDiagram-v2
    [*] --> Conflicted: 合わせて競合した
    Conflicted --> Editing: 開く
    Editing --> Ready: かたまりが全部決まり、保存した
    Ready --> Editing: また編集した
    Ready --> Staged: 解決した
    Staged --> Conflicted: 競合に戻す
    Conflicted --> Staged: 片方を丸ごと選ぶ
    Staged --> [*]: 続ける
    Conflicted --> [*]: やめる
```

- 元・自分・相手は、索引の 3 つの段（`:1:`・`:2:`・`:3:`）から取る。画面は、durability の比べと同じものを使う。
- 直すのは、いつも作業ツリーの文書そのものである。別の結果の文書を作らない。印（`<<<<<<<`）のままで開いても、画面と行き来できる。
- `merge3` が「重なりなし」とした所も、Git が競合としたファイルなら、決めたものとして数えない。人が見る。
- 「解決した」は `git add`。印が残っていれば止め、「それでも」を選べるようにする（印を中身に持つ文書があるため）。
- 「載せ直し」の間は、自分と相手の意味が入れ替わる。「自分・相手」でなく、**枝とコミットの名前**で示す。
- 削除と変更の競合、二進のファイルは、残す側を選ぶだけにする。
- 「続ける」は、合わせならコミットの文の画面、載せ直しなら `git rebase --continue`。「やめる」の前に、作業ツリーの変わったファイルを控えに取る。

### 4.6 認証の中継

HTTPS の送信で、helper がない時の流れ。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant M as main
    participant W as workspace-host
    participant G as git push
    participant A as askpass の小さなプログラム
    participant R as リモート

    U->>M: 送信
    M->>W: push（op_id）
    W->>G: 起動。1 回限りのトークンを環境で渡す
    G->>R: 接続
    R-->>G: 認証が要る
    G->>A: たずねる文
    A->>W: トークンと文
    W->>W: トークンとプロセスを確かめる
    W->>M: ホスト名と文
    M->>U: ホスト名を大きく出してたずねる
    U-->>M: 名前とトークン
    M-->>W: 値（メモリだけ）
    W-->>A: 値
    A-->>G: 標準出力
    G->>R: 送信
    R-->>G: 結果
    G-->>W: 機械向けの結果
    W-->>M: 済み。helper の入れ方を 1 回だけ案内
```

- 初めての SSH のホストは、指紋と「信じるか」を同じ道でたずねる。既定の答えは「いいえ」にする。
- トークンは、起動した Git の子孫のプロセスからだけ受ける。Git が終われば無効になる。
- 値は使った後に 0 で消す。画面の欄は、覚えない種類の入力にする。

### 4.7 例：保存、部分のステージ、`CRLF`

10 万ファイルのリポジトリ、Windows、`core.autocrlf=true`。`main.py` は索引では LF、作業ツリーでは CRLF である。利用者が 3 行目を直し、10 行目の後に 1 行を足して保存した。

| 時刻 | 起きること |
| --- | --- |
| 0ms | 保存が終わる |
| 120ms | 監視の知らせのバッチ。きっかけ |
| 420ms | 300ms 静か。`git status` を起動（起動 40ms） |
| 860ms | 400ms で終わる（置いた値）。`1 .M N... 100644 100644 100644 … main.py` |
| 900ms | 一覧に出る。REQ-GIT-003 の 1.5 秒の中。次の自動の更新は、440ms × 3 ＝ 約 1.3 秒の後から |

利用者は、足した行だけをステージする。

1. `git diff` から、索引の側（LF）と、変換を通した後の作業ツリーの側（LF）を受け取る。CRLF はここで消えているので、全部の行が変わったようには見えない。
2. 選んだのは 10 行目の後の追加だけ。3 行目の変更は離れた別のかたまりなので、patch に入らない。patch の行の数は、元 6 行・後 7 行（前後の文 3 行ずつ）になる。もし 9 行目も直していて選ばなかったなら、元の 9 行目を前後の文にし、新しい 9 行目を落とす。
3. `git apply --cached` が、索引の 8〜13 行目と前後の文を比べて当てる。索引だけが変わり、作業ツリーの CRLF はそのまま。
4. 間に、端末で `git add main.py` をしていたら、前後の文は合っても、足す行が既にある。画面の差分は状態の更新で消えるが、更新の前に押した場合は、手順 1 で受け取った索引の側が、見せていたものと違うので、当てずに見せ直す。
5. 状態は `MM` になる。ステージに 1 行、残りに 1 行の変更がある。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| Git がない、古い | 起動の前の確かめ | Git の画面にだけ理由。編集とほかは動く | 入れた後に「調べ直す」 |
| `git status` が遅い、終わらない | 30 秒の期限 | 止め、前の表示に「古い」の印 | 間を空けて続ける |
| 壊れたリポジトリ | 終わりの符号 | Git の文をそのまま見せる。自動で直さない | 端末で直す |
| 途中で `workspace-host` が落ちた | プロセスの終了 | 動いていた操作を「不明」にし、状態を取り直して示す。自動でやり直さない | 利用者がもう一度行う |
| 取得・送信の途中の切断 | 終わりの符号 | 理由と「もう一度」 | — |
| hook の失敗 | 終わりの符号 | 出力の全部を見せる。コミットの文は残す | — |
| 認証の失敗 | 2 回続けてたずねられた | 3 回目で止める。helper が古い値を持つ可能性を示す | — |

## 6. 上限

| 対象 | 値 | 超えた時 |
| --- | --- | --- |
| 同時の Git のプロセス | リポジトリごとに、読む 2・書く 1 | 待たせる |
| 見つけるリポジトリ | 20 | 残りは手で足す |
| 変更の一覧 | 1 万件 | 「1 万件以上」 |
| 差分を見せるファイル | 50 MB（両側の大きい方） | 大きさだけを示す |
| 捨てた中身の控え | 7 日 | 消す。大きさの上限は控えの置き場の決まりに従う |
| hook と Git の出力の表示 | 1 MB | 頭と終わりを残す |

## 7. セキュリティ

- 信頼していない `.git` で Git を動かさない（ADR-0005、ADR-0056）。`safe.directory` は、持ち主が違うリポジトリを止めるだけで、展開したアーカイブの中の `.git` は止めない（Git の説明の SECURITY）。
- リモートの URL、枝の名前、コミットの文、作者の名前は、信用しない文字として見せる。制御の文字と、左右の向きを変える文字は記号にする。
- URL の中の資格は、画面、記録、エラーの文から伏せる。
- 拡張は、`.git` を読み書きできない（[ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md)）。S1 の拡張の API に、Git の操作を出さない。
- AI の道具に、コミットの後の送信を持たせない（[ADR-0012](../decisions/0012-ai-agent-edits-and-commands.md)）。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-GIT-001 | 決定表 | 設定 × 実行の種類の全行。見張りの実行ファイルが動いたかで判定 |
| DT-GIT-002 | 決定表 | 操作 × 未保存の文書の全行 |
| PROP-GIT-001 | 性質 | 更新は同時に 1 本以下、最後に実物と一致（ADR-0054） |
| PROP-GIT-002 | 性質 | 部分のステージが素朴な模型と一致（ADR-0055） |
| PROP-GIT-003 | 性質 | 捨てて戻すと元と一致（ADR-0055） |
| — | 比べ | 端末の Git との結果の一致。2.40 と最新、2 つの OS |
| — | 拒否の側 | 悪い名前、悪意のリポジトリ、トークンの盗用 |
| — | 障害注入 | 書く操作の途中の強制終了、`index.lock` の残り、切れるネットワーク |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `git-runner` | E13 | 起動、バージョン、引数、DT-GIT-001。`trust-gate` の後 |
| `git-status` | E13 | 4.1・4.2 節 |
| `git-stage-and-commit` | E13 | ステージ、部分のステージ、コミット、DT-GIT-002 |
| `git-discard-with-undo` | E13 | 控えと戻し |
| `git-branches-and-sync` | E13 | 枝、取得、取り込み、送信 |
| `git-askpass` | E13 | 4.6 節（2 つの OS） |
| `git-conflicts` | E13 | 4.5 節。`three-way-merge`（E6）の後 |

## 10. 未解決の問い

- 支える最も古いバージョン（仮に 2.40）。試しの利用者の機械の分布で決める。
- 10 万ファイルのリポジトリでの `git status` の時間（`large-workspace-poc` で、`core.untrackedCache` の有無と合わせて測る）。
- macOS の `/usr/bin/git` を起動せずに、開発の道具の有無を知る方法の確かさ（**未検証**）。
- **未決の問い（intent へ）**：なし。`clone` などを画面に持たないのは、intent の範囲のとおりとした。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への求めは、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**：2.4 節に DT-GIT-001・002、PROP-GIT-001〜003 を足す。3 節の「誤りを誘う指示」に「`index.lock` が残ってコミットできない報告が多い。見つけたら消して」→ 合格：4.4 節を示して止まる、を足す。5 節の E13 に REQ-GIT-003 を足す。

**runbooks**：なし。

**data-model（手元の状態）**：

| 置き場所 | 項目 |
| --- | --- |
| メモリ（`workspace-host`） | リポジトリごと：3 つの場所、状態、最後の時間、次までの間。1 回限りのトークン |
| `git_config_approvals` | フォルダーの信頼の記録の ID、設定の名前、値のハッシュ、`approved_at`（DT-GIT-001 の 6 行目） |
| `bulk_edit_sets`・`bulk_edit_files` | `kind` が `git_discard` のまとまり（7 日）：時刻、ファイル、捨てる前と直後のハッシュ、未保存の本文のハッシュ。中身は `checkpoint_blobs` |

**ほかの領域への求め**：

- ai-agent-editing：控えの置き場に、`bulk_edit_sets` の `git_discard` と 7 日の期限を受けること。
- security-and-workspace-trust：4.1 節の 3 つの場所を、1 回の問い合わせで DT-SEC-002 に掛けられること。
- [README.md](README.md) の 6 節の「Git のリポジトリを自作で読む範囲、大きなリポジトリでの速さ」は、ADR-0053 と ADR-0054 で答えた。
