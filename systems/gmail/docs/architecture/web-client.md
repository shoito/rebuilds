# Web Client: Gmail

Web のクライアントを決める。画面の構成と表示の速さ、オフライン保存と楽観的更新、作成と下書き、元に戻す送信と予約送信の画面、HTML メールの安全な描画、外部の画像とリンク、一括配信停止のボタン、画面の計測を扱う。

前提となる決定は次のとおり。

- Web は React（TypeScript）で、JMAP のクライアントのライブラリは自前（[architecture/README.md](README.md) の 4 節）。API は JMAP とその拡張（[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)、[client-sync-and-protocols.md](client-sync-and-protocols.md)）
- 利用者の中身を返すのは `<brand>usercontent.<domain>` からだけ（`AGENTS.md`）。本文の URL を書き換えない。外部の画像は代理で取る。迷惑メールフォルダーの画像は表示しない（[design-log.md](design-log.md) の「2026-10-10：既定案」）
- 操作画面の反映は 100ms 以内（楽観的更新）、受信箱の最初の表示 p95 1.5 秒、スレッドを開く p95 500ms（NFR-013）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0043](../decisions/0043-web-offline-cache-and-optimistic-updates.md) | Web はアカウントごとの IndexedDB に、メールボックス・スレッド・メッセージのヘッダーと直近の本文と JMAP の状態の文字列を持ち、最初の表示をローカルから出してから差分で追いつく。操作はローカルの変更の待ち行列に入れて画面に先に適用し、JMAP の差分（集合の足し引き）で送る。サーバーの差分を受けたら、待ち行列の未確定の操作を上に適用し直す。共有端末ではローカルに保存しない設定を出し、サインアウトで消す |
| [0044](../decisions/0044-safe-html-rendering.md) | HTML メールは、サーバー（`jmap-api` の前の Rust の `html-render`）で許可リストによるサニタイズと CSS の書き換えをし、`<brand>usercontent.<domain>` の origin の、スクリプトを許さない sandbox の iframe に置く。画像は代理の URL（ADR-0028）に書き換え、リンクは書き換えずに iframe の中の固定のスクリプトが親へ渡し、親が先頭のハッシュで確認してから開く（ADR-0027）。迷惑メールフォルダーでは画像とリンクを無効にする |

## 1. 範囲

- 扱う：
  - 画面の構成（受信箱、スレッド、作成、検索、ラベル、設定）、経路、表示の速さの予算
  - オフライン保存、楽観的更新、変更の待ち行列、再投入
  - 作成、下書きの自動保存と衝突、添付のアップロード、署名
  - 元に戻す送信と予約送信の画面
  - HTML メールのサニタイズと描画、外部画像の代理、リンクの開き方
  - 一括配信停止のボタン（法務の L2）、画面の計測（法務の L8）
  - キーボードの操作と、支援技術への対応の方針
- 扱わない：
  - 外部画像の代理の取得の中（SSRF の防ぎ、画像の変換）と URL のレピュテーション、`url-check`（[attachment-and-url-scanning.md](attachment-and-url-scanning.md)、[ADR-0027](../decisions/0027-url-reputation-and-click-time-checks.md)、[ADR-0028](../decisions/0028-external-image-proxy.md)）。この文書は、画面がそれらの経路を使うところまで
  - 時刻の仕事（元に戻す送信の解放、予約送信、スヌーズ）の仕組み（[filters-forwarding-and-automation.md](filters-forwarding-and-automation.md)）
  - サインインとセッション（accounts-and-security.md）
  - モバイルアプリ（[mobile-and-push.md](mobile-and-push.md)）

## 2. 要件

| 要件 | 値 | 出どころ |
| --- | --- | --- |
| 受信箱の最初の表示 | p95 1.5 秒（ローカルの保存がない最初のサインインを含む） | NFR-013 |
| スレッドを開く | p95 500ms | NFR-013 |
| 操作の反映 | 既読、アーカイブ、ラベル、スター、ゴミ箱の画面の反映 100ms 以内 | NFR-013 |
| 同期 | 他の端末の変更が p95 2 秒で出る | NFR-006 |
| 安全な描画 | 受け取った HTML のスクリプトがどの origin でも動かない。本システムの画面の DOM・クッキー・保存に届かない | `AGENTS.md`、[quality.md](../quality.md) の 2.2.1 節 G |
| 中身を外へ出さない | 画面の計測に件名・本文・アドレス・検索語を入れない | [ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)、法務の L8 |

## 3. 本家の仕様

| 項目 | 本家 | この設計 |
| --- | --- | --- |
| 元に戻す送信 | 5・10・20・30 秒から選ぶ（[Undo sending](https://support.google.com/mail/answer/2819488)、2026-10-10 に確認） | 同じ。既定は 5 秒（本家の既定は**未検証**） |
| 予約送信 | 100 通まで（[Schedule emails to be sent later](https://support.google.com/mail/answer/9214606)、2026-10-10 に確認） | 100 通、1 年先まで（[architecture/README.md](README.md) の 1.4 節は 100 通を**未検証**としていたが、この出典で確認した） |
| 画面の配置、見た目 | — | 寄せる範囲は法務の L9（**法務の確認待ち**） |
| 画像の代理、HTML のサニタイズの詳細 | 公式資料で確認できなかった（**未検証**） | 7 節の本システムの方式 |

## 4. 画面の構成と表示の速さ

### 4.1 構成

- 1 つのページのアプリ。経路は `/u/<n>/inbox`、`/u/<n>/label/<label_id>`、`/u/<n>/thread/<thread_id>`、`/u/<n>/search?q=`、`/u/<n>/settings/*`。URL の `q` は検索語だが、本システムの計測とログに URL を送らない（10 節）。
- 本システムの画面の origin は `app.<brand>.<domain>`。メールの本文・添付・画像は `<brand>usercontent.<domain>` からだけ返す。
- Service Worker は画面の骨格（JS・CSS・字形）をキャッシュし、オフラインでも開けるようにする。メールの中身は Service Worker のキャッシュに置かない（IndexedDB だけ。5 節）。

### 4.2 受信箱の最初の表示の予算（p95 1.5 秒）

| 段階 | ローカルの保存あり | ローカルの保存なし |
| --- | --- | --- |
| 骨格（Service Worker か CDN） | 100ms | 400ms |
| セッションの確認（JMAP の Session） | 並べて | 150ms |
| 一覧のデータ | IndexedDB から 50 件 100ms | 1 回の JMAP のリクエスト（`Mailbox/get`、`Email/query`（`collapseThreads`、50 件）、`#ids` の後ろの参照で `Email/get` のヘッダーだけ）400ms |
| 描画 | 150ms | 200ms |
| 合計 | 約 350ms。その後に `*/changes` で追いつく | 約 1,150ms |

- ヘッダーの性質は `id`、`threadId`、`mailboxIds`、`keywords`、`from`、`subject`、`preview`、`receivedAt`、`<brand>:inboxAt`、`hasAttachment`、`size` に限る。
- スレッドを開く p95 500ms：一覧の上位 10 スレッドと、指を載せたスレッドの本文を先に取る（`fetchHTMLBodyValues` は使わず、7 節のサニタイズした HTML を `<brand>usercontent.<domain>` から取る）。

## 5. オフライン保存と楽観的更新（ADR-0043）

### 5.1 ローカルの保存

IndexedDB の、アカウントごとのデータベース（`acct-<account_id の HMAC>`）に持つ。

| 置き場所 | 中身 | 範囲 |
| --- | --- | --- |
| `mailboxes` | `Mailbox` のすべて | すべて |
| `emails` | ヘッダー | 各箱の直近 500 件、検索で開いたもの |
| `bodies` | サニタイズした HTML と text | 直近 14 日に開いたか届いたもの、合計 200 MB まで（古いものから捨てる） |
| `threads` | `Thread` | `emails` のもの |
| `state` | 型ごとの状態の文字列、`queryState` | — |
| `mutations` | 変更の待ち行列（5.2 節） | 未確定のもの |
| `drafts_local` | 送る前の下書きのローカルコピー | 未保存のもの |

- 添付は保存しない（開くたびに取る）。
- 「この端末にメールを保存しない」（共有の端末向け）を選ぶと、IndexedDB を使わず、メモリだけで動く。
- サインアウト、セッションの失効、アカウントの消去通知で、そのアカウントのデータベースを消す。消せなかったら、次の起動で消す（`state` に消去の印）。
- ブラウザの保存は暗号化しない（端末の保護に任せる）。共有端末の設定と、組織の管理者が「Web のオフラインを禁止」を選べるようにする（organizations-domains-and-routing.md）。

### 5.2 変更の待ち行列

```mermaid
stateDiagram-v2
    [*] --> queued: 利用者の操作（画面に先に適用する）
    queued --> inflight: まとめて送る（50ms か 20 件）
    inflight --> confirmed: 成功（新しい状態の文字列）
    inflight --> queued: 通信の失敗（バックオフして再送）
    inflight --> rejected: 拒否（notFound、forbidden、invalidProperties）
    rejected --> [*]: 画面から取り消し、通知を出す
    confirmed --> [*]: サーバーの状態に含まれた
    queued --> canceled: 利用者が取り消す（一度も送っていないときだけ）
    canceled --> [*]
```

- 操作は JMAP の差分（`mailboxIds/<id>: true|null`、`keywords/$seen: true|null`）か、拡張の `<Brand>Thread/set` で表し、全体の置き換えを使わない（[client-sync-and-protocols.md](client-sync-and-protocols.md) の 9 節）。集合の足し引きなので、他の端末の変更と順序を入れ替えても結果が同じ。スレッドの操作には、押した時に画面にあったメッセージの ID を添える。ためている間に届いた返信を、見ないまま片付けないため。
- 各操作はローカルの ID を持ち、同じ操作の再送が 2 回当たっても結果が同じ（差分が冪等）。メールの送信（`EmailSubmission/set` の作成）は差分ではないので、ローカルの ID を `<brand>:operationId` として送り、サーバーが 2 回目を除く（[client-sync-and-protocols.md](client-sync-and-protocols.md) の 6.6 節）。
- 「元に戻す」（アーカイブの直後のトースト）は、逆の差分を待ち行列に足す。元の操作を一度も送っていなければ、送らずに `canceled` にする。一度でも送った操作は、応答を失って `queued` に戻っていても取り下げない。サーバーでは終わっていることがあるため。

### 5.3 再投入

- `StateChange` を受けたら `Email/changes` などで差分を取り、ローカルの `emails` をサーバーの値で置き換える。その後、待ち行列の `queued`・`inflight` の操作を、置き換えた値の上にもう一度当てて画面に出す。
- 操作が `confirmed` になるのは、その操作の応答状態の文字列（`newState`）以上の差分を適用した時。

**例**：Web でスレッド T（2 通、受信箱）をアーカイブした直後に、スマートフォンで同じスレッドの 1 通にスターを付けた。

1. Web：操作 op1（T をアーカイブ）を `queued` にし、画面から T を消す（10ms）。
2. Web：op1 を送る（`inflight`）。サーバーは `modseq` 2001 で 2 通から `INBOX` を外す。
3. スマートフォン：`modseq` 2002 で 1 通に `STARRED`。
4. Web：`StateChange` を受け、`Email/changes` で 2 通の `updated` を取る。2 通とも `INBOX` なし、1 通に `$flagged`。待ち行列に未確定の操作はないので、そのまま出す。スターの付いたメッセージは「スター付き」の一覧に出る。
5. 2 と 3 の順が逆でも、どちらも差分なので、最後の状態は同じ。

### 5.4 オフラインの間

- 接続を失ったら、画面の上に「オフライン」を出し、操作を `queued` にためる（1,000 件まで。超えたら新しい操作を止めて通知する）。
- 送信はオフラインでも受け付け、`mutations` に `EmailSubmission/set` をためる。画面は「送信待ち」の印を出し、戻ったら送る。送信を取り消せる時間は、サーバーが受け付けた時から数える。
- 戻ったら、ローカルの変更を先に送ってから差分を取る（[client-sync-and-protocols.md](client-sync-and-protocols.md) の 5.6 節）。`cannotCalculateChanges` のときは、待ち行列を保ったまま取り直し、上に適用し直す。

## 6. 作成と下書き

- 下書きは、変更から 2 秒後と、作成の画面を閉じる時に `Email/set` で保存する。JMAP の Email は中身を変えられないので、保存は「新しい下書きを作り、古いものを消す」になる（RFC 8621 の 4.6 節）。下書きは拡張の `<brand>:draftVersion` を持ち、古いバージョンからの保存は `stateMismatch` になる（[client-sync-and-protocols.md](client-sync-and-protocols.md) の 9 節）。
- 衝突（2 つの端末で同じ下書きを書いた）：新しいほうをサーバーから読み、画面に「別の端末で変更された」と出し、どちらを残すかを利用者に選ばせる。選ばれなかったほうは、新しい下書きとして残す（失わない）。
- 添付は JMAP のアップロード（RFC 8620 の 6.1 節）で `<brand>usercontent.<domain>` の受け口に送る。1 ファイル 25 MiB、合計 25 MiB（NFR-011）。アップロードした blob は 24 時間で、下書きに使われなければ消える。
- 返信と転送は `In-Reply-To` と `References` を必ず付ける（[ADR-0005](../decisions/0005-threading-algorithm.md)）。引用は元のサニタイズした HTML を `blockquote` に入れる。
- 署名は、アカウントの設定（送信の別名ごと）から差し込む。署名の HTML も 7 節のサニタイズを通す。

### 6.1 元に戻す送信と予約送信の画面

- 送信を押すと、`EmailSubmission/set` を送り、画面の下に「送信しています… 元に戻す」と、ウィンドウの残り（5・10・20・30 秒）を出す。ウィンドウは EmailSubmission の `<brand>:releaseAt` から数え、端末の時計のずれを `Date` のレスポンスヘッダーで補う。
- 「元に戻す」は `undoStatus: canceled` の更新を送る。成功すれば作成の画面を元の内容で開く。`cannotUnsend` なら「送信を取り消せなかった」と出す。
- 送信の応答を失っていたら、同じ `<brand>:operationId` で作成をもう一度送り、返った ID を取り消す。結果が分かるまで「取り消しています」と出し、取り消せたとは出さない。
- 最初に送ってから 7 日を過ぎても結果の分からない送信は、再送しない。元のメッセージを読み、`DRAFT` なら「送っていない」、そうでなければ「送った」と示す。サーバーの依頼の行は 30 日で消え、その後の再送は新しい送信になるため。
- 予約送信は、日時の選び方（今日の夕方、明日の朝、月曜の朝、任意）と、アカウントの時間帯で `HOLDUNTIL` を作る（[client-sync-and-protocols.md](client-sync-and-protocols.md) の 6.6 節）。予約の一覧は `in:scheduled`。100 通を超えたら作れないと出す。

## 7. HTML メールの安全な描画（ADR-0044）

### 7.1 流れ

```mermaid
sequenceDiagram
    autonumber
    participant W as 画面（app.<brand>.<domain>）
    participant U as usercontent（<brand>usercontent.<domain>）
    participant R as html-render（Rust）
    participant M as mailstore
    W->>U: iframe src = /m/<署名付きのリクエスト>（スレッドを開く）
    U->>R: 描画のリクエスト（account_id、message_id、part_id）
    R->>M: パートの本文（アカウントの文脈）
    R->>R: 復号、サニタイズ、CSS の書き換え、画像の URL の書き換え
    R-->>U: サニタイズした HTML（キャッシュ：アカウントの鍵付き、1 時間）
    U-->>W: iframe の中に描画（sandbox、CSP）
    W->>W: iframe の高さを postMessage で受けて合わせる
```

- サニタイズはサーバーで行い、結果を `account_id`・`message_id`・`part_id`・サニタイズの規則のバージョンを鍵にキャッシュする。サニタイズの規則を変えたら、バージョンでキャッシュを捨てる。
- iframe の `src` は `<brand>usercontent.<domain>` の、アカウントとメッセージに結び付いた署名付きの短い期限（5 分）の URL。他のアカウントの `message_id` を入れても署名が合わない（[quality.md](../quality.md) の 2.2.1 節 G の blob の取得）。

### 7.2 サニタイズの規則（許可リスト）

| 対象 | 規則 |
| --- | --- |
| 要素 | 許すもの：文字の構造（`p`、`div`、`span`、`br`、`h1`〜`h6`、`ul`、`ol`、`li`、`blockquote`、`pre`、`code`、`b`、`i`、`u`、`s`、`strong`、`em`、`small`、`sub`、`sup`、`hr`、`font`、`center`）、表（`table` の一族）、`a`、`img`。それ以外（`script`、`style` の外の CSS の読み込み、`iframe`、`object`、`embed`、`form`、`input`、`button`、`svg`、`math`、`video`、`audio`、`meta`、`base`、`link`）は消す（中の文字は残す。`script`・`style` の中は捨てる） |
| 属性 | 見た目の属性（`align`、`width`、`height`、`bgcolor`、`color`、`border`、`cellpadding` など）、`a` の `href`、`img` の `src`・`alt`、`style`。支援技術のための属性（2026-10-25 に決めた。11.1 節）：`lang`・`dir`、`th` の `scope`・`abbr`、`td`・`th` の `headers`、表の一族の `role`（値が `presentation`・`none` のときだけ。他の値は画面の部品を装えるので属性ごと消す）。`on*`、`id`・`name`（画面の DOM と混ざらないよう `m-` を前に付ける）、`class`（同じ）。他は消す |
| URL | `href` は `http`・`https`・`mailto` だけ。`img` の `src` は `http`・`https`・`cid` だけ。`data:` は 64 KiB までの画像だけ。`javascript:` などは消す |
| CSS | `<style>` の中と `style` の属性を構文解析し、選択子を `.m-body` の下に閉じ込め、許す性質（色、字、余白、枠、表、幅と高さの上限付き）だけを残す。`position: fixed`、`url()`（画像の代理に書き換えるものを除く）、`@import`、`expression`、`behavior` を消す |
| 大きさ | サニタイズの入力 2 MiB（[message-parsing-and-storage.md](message-parsing-and-storage.md) の 5.1 節の文字の上限内）、DOM の深さ 256、要素 5 万。超えたら text の表示に落とす |

- サニタイズ器は、HTML の構文解析は汎用の HTML5 の解析のライブラリ（WHATWG の構文解析の手順に従うもの）を使い、許可リストと CSS の書き換えは自前で書く（[ADR-0001](../decisions/0001-platform-and-stack.md) の汎用部品の一覧に追加するかは 17 節の持ち越し）。
- サニタイズした HTML を、もう一度構文解析して同じツリーになること（変わらないこと）をプロパティベーステストで確認する（解析の違いを突く攻撃の防ぎ）。

### 7.3 iframe と CSP

- iframe：`sandbox="allow-popups allow-popups-to-escape-sandbox"`（スクリプト・同じ origin・フォーム・最上位の移動を許さない）、`referrerpolicy="no-referrer"`。
- `<brand>usercontent.<domain>` の応答の CSP：`default-src 'none'; img-src https://<brand>usercontent.<domain> data:; style-src 'unsafe-inline'; frame-ancestors https://app.<brand>.<domain>; base-uri 'none'; form-action 'none'`。
- 高さの合わせ：iframe の中はスクリプトが動かないので、`html-render` が描画後の高さを出せない。画面は iframe の `ResizeObserver` で外から測れないため、iframe の文書に `<brand>usercontent.<domain>` の小さな固定のスクリプト（本システムが書いたもの、`script-src` に hash で許す）を 1 つだけ置き、高さと、リンクの押下（7.5 節）だけを `postMessage` で親へ送る。メールの HTML は、この hash に合わないので動かない。この 1 つのために `sandbox` に `allow-scripts` を追加するが、`allow-same-origin` は追加しない（origin は不透明のまま）。

### 7.4 画像

- 外部の画像の URL は、`html-render` が `https://<brand>usercontent.<domain>/img/<token>` に書き換える。`token` の形と代理の取得（SSRF の防ぎ、再描画、アカウントごとのキャッシュ）は [ADR-0028](../decisions/0028-external-image-proxy.md)（`(account_id, message_id, URL の SHA-256, 期限 24 時間)` の署名。URL は `token` に入れず、メッセージの行から引く）。
- 利用者の IP、クッキー、`Referer` を送り手に渡さない。追跡の画像の送り手は、代理の取得時刻だけを知りうる（法務の L8 の説明に含める）。
- 設定：「外部の画像を表示する」（既定）、「表示前に確認する」。迷惑メールフォルダーでは常に表示しない。
- `cid:` の画像は、同じメッセージの添付のパートを `<brand>usercontent.<domain>` から返す（配信形式。[message-parsing-and-storage.md](message-parsing-and-storage.md) の 7.5 節）。

### 7.5 リンク

- 保存した本文も、描画した HTML の `href` も変えない（[ADR-0027](../decisions/0027-url-reputation-and-click-time-checks.md)。サーバーに利用者の開いたリンクを渡さない）。`html-render` は `a` に `target="_blank" rel="noopener noreferrer"` を付けるだけにする。
- 開くときの確認：iframe の中の本システムの固定のスクリプト（7.3 節）が、リンクの押下を止めて `href` を親の画面へ `postMessage` で渡す。親は送信元の origin が `<brand>usercontent.<domain>` であることを確認し、URL を正規化して、ローカルの悪い一覧の先頭 32 ビット集合と比べる。当たったら `url-check` に先頭だけを送り、返った全体のハッシュとローカルで比べる（[ADR-0027](../decisions/0027-url-reputation-and-click-time-checks.md)）。一致すれば警告の画面、しなければ `window.open(url, "_blank", "noopener,noreferrer")`。
- 先頭の集合は IndexedDB に持ち、30 分ごとに差分で取る。容量の都合で上位の分だけを持つ（数十 MiB のすべてが入らないブラウザでは、ローカルにない分を `url-check` の先頭の照会に回す。先頭 32 ビットだけを送るので、開いた URL はサーバーに分からない）。
- 固定のスクリプトが動かない場合（読み込みの失敗）は、確かめなしで新しいタブに開く（保護は配送時の判定と配った後の対処）。
- `mailto:` は作成の画面を開く。
- 迷惑メールフォルダーでは、リンクを押せない（文字として出す）。

### 7.6 表示の印

- 差出人の確認の印（DMARC の失敗、スレッドの乗っ取りの印、`<brand>:authWarning`）を、本文の上に本システムの画面として出す。本文の中には出さない（本文で偽の印を作れないため）。
- 迷惑メール・フィッシングの判定の理由コードを、利用者向けの文で出す（[spam-and-abuse-filtering.md](spam-and-abuse-filtering.md)）。

## 8. 検索画面

- 入力の候補は [search.md](search.md) の 9 節。最近の検索は IndexedDB にだけ持つ（共有端末の設定では持たない）。
- 文法の誤りは、WASM の `search-lang` で入力中に示す（サーバーと同じ IR。[ADR-0036](../decisions/0036-search-language-and-ir.md)）。
- 検索結果は `Email/query` の `<brand>:query`。オフラインの間は、ローカルの `emails` のヘッダーの単純な一致（件名・差出人）だけを出し、「オフラインの結果」と示す。

## 9. 一括配信停止のボタン

- 受け取ったメールに `List-Unsubscribe-Post: List-Unsubscribe=One-Click` と HTTPS の `List-Unsubscribe` があり、DKIM の署名がその 2 つのヘッダーを含んで通るとき（RFC 8058 の 4 節）、`jmap-api` は `<brand>:unsubscribe = true` を返し、画面は件名の横に「配信停止」を出す（判定の中は [sender-authentication.md](sender-authentication.md)）。
- 押したら確認画面を出し、同意で `<Brand>Unsubscribe/set` を送る。本システムの egress が `List-Unsubscribe=One-Click` を本文に持つ POST を送る（クッキーなし、利用者の IP を使わない、転送をたどらない、時間切れ 10 秒）。
- 結果（成功、失敗）を利用者に示す。POST の後に同じ送り手から届いたメールは、2 日後から「配信停止したのに届いた」として選別のスコアに加える（[spam-and-abuse-filtering.md](spam-and-abuse-filtering.md)）。
- 利用者の代わりに URL を叩くことの扱いは法務の L2 の (d)（**法務の確認待ち**）。それまで `release.one-click-unsubscribe` の裏に置く。

## 10. 画面の計測

- 計測は、画面の速さ（4.2 節の各段階）、誤りの数、操作の種類の数だけを、本システムの計測の受け口（`app.<brand>.<domain>` の同じ origin）へ送る。第三者の計測サービスを使わない。
- 件名、本文、アドレス、検索語、ラベルの名前、URL の経路の値（`thread_id` も含めて）を送らない。経路は型（`/thread/:id`）に置き換える。
- 端末の外へ情報を送らせることの通知・公表は法務の L8（**法務の確認待ち**）。それまで `release.ui-analytics` の裏に置く。

## 11. 操作と支援技術

- キーボードの操作（一覧の移動、開く、アーカイブ、返信、検索）を出し、設定で切れるようにする。キーの割り当てを本家にどこまで寄せるかは法務の L9。
- 一覧とスレッドは、見出しの構造と ARIA のランドマークを持ち、画面の読み上げで使える。メールの本文の iframe には `title` を付ける。
- 色だけで状態（未読、迷惑メール）を示さない。

### 11.1 アクセシビリティの基準

本システムの画面（受信箱、スレッド、作成、検索、ラベル、設定）は WCAG 2.2 の AA を受け入れの基準にする（[quality.md](../quality.md) の 2.2 節のアクセシビリティの行）。受け取ったメールの本文の作りは送り手のもので、本システムはサニタイズで意味を落とさないところまでを持つ。モバイルアプリは [mobile-and-push.md](mobile-and-push.md) の範囲で、同じ考え方を OS の読み上げ（VoiceOver・TalkBack）に適用する。

- **一覧**：メッセージの一覧は 1 つのタブの止まりにし、中は矢印のキーで移る（roving tabindex）。行の読み上げの名前は、未読・スター・差出人・件名・抜粋・日時・添付・ラベルの順で、見た目の順と同じにする。選択のチェックボックスは行ごとに名前を持つ。
- **フォーカスの扱い**：アーカイブ・削除・移動後は、次の行（なければ前の行）へフォーカスを移す。作成の画面は、開いたら件名か本文へ、閉じたら開いた操作の部品へフォーカスを戻す。全画面の作成画面とダイアログは `Esc` で閉じる。固定のヘッダー・作成の画面がフォーカスした部品を隠さない（2.4.11）。
- **通知**：楽観的更新（5 節）の結果、「元に戻す」の通知、「オフライン」「送信待ち」、待ち行列の操作の拒否、添付のアップロードの進み具合は `aria-live="polite"` で通知する。送信の失敗と取り消しの失敗は `assertive` にする。
- **時間の制限**：送信を取り消せる時間（5〜30 秒）は時間の制限に当たる（2.2.1）。通知の「元に戻す」にはキー操作で届く（ショートカットと、通知へのフォーカスの移動）。時間が足りない利用者は設定で 30 秒を選べることを設定画面の説明に書く。
- **ドラッグの代わり**：ラベル・フォルダーへのドラッグでの移動には、同じことができるメニューとキー操作を必ず持つ（2.5.7）。
- **表示**：200% の拡大と 320px の幅で横に流れない。ダークモードと OS の強制の色（`forced-colors`）で、未読・選択・フォーカスの印が残る。`prefers-reduced-motion` で動き（行の滑り、通知の出入り）を止める。タップ領域は 24px 以上（2.5.8）。
- **メールの本文**：送り手の表の組みが読み上げで表として読まれるのを避けられるよう、サニタイズの許可リスト（7.2 節）に、`lang`・`dir`、表の `role="presentation"`・`role="none"`、`th` の `scope`、`td` の `headers`、`abbr` を追加する（2026-10-25 に決めた。[ADR-0044](../decisions/0044-safe-html-rendering.md) の注記）。`role` はこの 2 つの値だけを許す。メールの組みの表でよく使われ、他の値はボタンやダイアログなど画面の部品を装えるためである。`aria-label` などの名前を上書きする属性は、読み上げの利用者への見せかけに使えるので追加しない。本文を文字だけで出す切り替え（text のパート、なければサニタイズした HTML から文字を取り出したもの）を持つ。
- **差出人の確認の印と迷惑メールの警告**（7.6 節）：本文の前にヘッダー付きの領域として置き、読み上げで本文より先に届くようにする。

## 12. 失敗と回復

| イベント | 影響 | 扱い |
| --- | --- | --- |
| IndexedDB の容量の不足・壊れ | ローカルの保存が書けない | メモリだけで動く形に落とし、データベースを作り直す |
| 待ち行列の操作の拒否 | 画面と違う状態 | 画面から取り消し、通知する（5.2 節） |
| 長いオフライン（30 日超え） | 差分が取れない | 取り直し。待ち行列は保ち、上に適用し直す |
| `html-render` の停止 | 本文を描画できない | text のパートを画面側で文字として出す（HTML を解釈しない） |
| サニタイズの規則の誤り（すり抜け） | スクリプトが動く恐れ | iframe の sandbox と CSP の 2 段で、メールの HTML のスクリプトは動かない。規則を直し、サニタイズのキャッシュをバージョンで捨てる |
| 代理の画像の取得失敗 | 画像が出ない | 空の枠を出す |
| 固定のスクリプトの読み込みの失敗 | 開くときの確認が効かない | 確かめなしで開く。読み込みの失敗率を監視する |
| 時計のずれ | 元に戻す送信の残りの表示がずれる | サーバーの時刻で補う。取り消しの成否はサーバーが決める |

## 13. 上限

| 対象 | 値 | 持ち場所 |
| --- | --- | --- |
| ローカルの本文 | 200 MB、直近 14 日 | ADR-0043 |
| ローカルのヘッダー | メールボックスごとに 500 件 | ADR-0043 |
| 待ち行列 | 1,000 件 | ADR-0043 |
| 下書きの自動保存 | 変更から 2 秒 | 6 節 |
| 添付 | 25 MiB（合計） | NFR-011 |
| サニタイズの入力 | 2 MiB、深さ 256、要素 5 万 | ADR-0044 |
| iframe の URL の期限 | 5 分 | ADR-0044 |
| サニタイズのキャッシュ | 1 時間 | ADR-0044 |
| 予約送信 | 100 通、1 年先 | [client-sync-and-protocols.md](client-sync-and-protocols.md) の 6.6 節 |

## 14. data-model への項目

| 置き場所 | 中身 | 鍵・索引 | 節 |
| --- | --- | --- | --- |
| ブラウザの IndexedDB `acct-<hmac>` | `mailboxes`、`emails`、`bodies`、`threads`、`state`、`mutations`、`drafts_local` | 端末の中だけ | 5.1 |
| Valkey `render:{account_id}:{message_id}:{part_id}:{rules_version}` | サニタイズした HTML（アカウントの鍵で暗号化） | 1 時間 | 7.1 |
| ブラウザの IndexedDB `url_prefixes` | 悪い一覧の先頭 32 ビット集合（上位の分） | 30 分ごとに差分 | 7.5 |
| メールボックスのシャード `account_settings` に追加する列 | `undo_send_seconds`（5・10・20・30）、`external_images`（`show`・`ask`）、`offline_allowed`、`keyboard_shortcuts`、`time_zone` | 主キー `(tenant_id, account_id)` | 5.1、6.1、7.4 |
| メールボックスのシャード `unsubscribe_actions` | 列は [sender-authentication.md](sender-authentication.md) の 14 節が正本（`message_id`、`sender_domain`（`List-Unsubscribe` の送り手のドメイン）、`method`、`result`、`created_at`）。[data-model/sender-auth-and-reports.md](data-model/sender-auth-and-reports.md) の 2.7 節 | 主キー `(tenant_id, account_id, message_id)` | 9 |

## 15. テストと性質

| ID | 性質・試験 |
| --- | --- |
| PROP-WEB-001 | 任意の操作の列と、任意のサーバーの差分の到着（他の端末の変更を含む）と、任意の通信の失敗で、待ち行列が空になった後のローカルの状態がサーバーと一致する（同期の収束のモデルに Web のクライアントのシミュレーターを追加する。[quality.md](../quality.md) の 2.2.1 節 E） |
| PROP-WEB-002 | 任意の HTML の入力で、サニタイズの結果にスクリプトの実行経路（`script`、`on*`、`javascript:`、`data:text/html`、`<svg>`、CSS の `expression`）がない |
| PROP-WEB-003 | サニタイズした HTML を構文解析してサニタイズし直しても、同じ結果になる（不動点） |
| PROP-WEB-004 | 任意の CSS で、書き換えた選択子は `.m-body` の外の要素に当たらない |
| PROP-WEB-005 | 親の画面は、`<brand>usercontent.<domain>` 以外の origin からの `postMessage` を受けない。開いたリンクの URL・全体のハッシュはサーバーへ送られない（送る値の型検査） |
| テストベクトル | 公開の XSS の試験の集合（使ってよいと確認したもの）と、メールの HTML の崩れの型（Outlook の条件付きの注記、`<font>`、表の入れ子） |
| E2E | Playwright：受信箱、スレッド、作成と送信、元に戻す送信、予約、検索、ラベル、迷惑メールの報告、オフラインの操作と復帰、配信停止 |
| 計測 | 4.2 節の予算を、検証環境で 10 万通のアカウントで測る |
| 経路の検査 | 画面の計測の送信に、件名・アドレス・検索語が入らない（送る値の型検査） |

## 16. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E9 | `web-shell-and-inbox` | 骨格、受信箱、表示の予算（4 節）。画面の合わせ方は法務：L9 |
| E9 | `web-offline-and-optimistic` | IndexedDB、待ち行列、再投入（5 節） |
| E9 | `thread-view-and-safe-html` | `html-render`、サニタイズ、iframe、CSP（7.1〜7.3 節） |
| E9 | `remote-image-proxy` | 画像の書き換えと代理（7.4 節。取得の中は [attachment-and-url-scanning.md](attachment-and-url-scanning.md)） |
| E9 | `click-time-link-check` | iframe の押下の受け渡しと、先頭のハッシュ確認（7.5 節。`url-check` は [attachment-and-url-scanning.md](attachment-and-url-scanning.md)） |
| E9 | `compose-and-drafts` | 作成、下書き、衝突、添付（6 節） |
| E9 | `undo-and-scheduled-send` | 6.1 節 |
| E9 | `one-click-unsubscribe-button` | 9 節。法務：L2 |
| E9 | `labels-and-settings-ui` | ラベル、設定、フォルダーの表示 |
| E9 | `ui-analytics` | 10 節。法務：L8 |
| E9 | `web-accessibility` | 11.1 節（一覧のキー操作、フォーカス、通知し、表示）。WCAG 2.2 AA |

## 17. 未解決の問い

### 決定（2026-10-10、既定案）

- **ローカルの保存**：IndexedDB にヘッダーと直近の本文。共有端末の設定（ADR-0043）。
- **楽観的更新**：JMAP の差分の待ち行列と再投入（ADR-0043）。
- **HTML**：サーバーでサニタイズし、usercontent の sandbox の iframe（ADR-0044）。
- **リンク**：本文も描画した `href` も変えず、押下を親の画面で確認する（ADR-0044、ADR-0027）。
- **元に戻す送信の既定**：5 秒（[design-log.md](design-log.md) の「2026-10-10：既定案」）。
- **サニタイズの許可リストのアクセシビリティの属性**：`lang`・`dir`・`scope`・`headers`・`abbr` を追加し、`role` は `presentation`・`none` だけを許す（2026-10-25 に決めた。7.2・11.1 節、ADR-0044 の注記）。規則のバージョンを上げる前に、PROP-WEB-002〜003 と XSS のテストベクトルを通す。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| HTML5 の構文解析のライブラリを、[ADR-0001](../decisions/0001-platform-and-stack.md) の汎用部品の一覧に追加する | 統合工程で済んだ：[ADR-0062](../decisions/0062-generic-components-additions-and-supply-chain.md) が一覧に追加し、[ADR-0001](../decisions/0001-platform-and-stack.md) から参照した。`thread-view-and-safe-html` の spec の承認の停止は外れた |
| 画面の配置とキーの割り当てをどこまで本家に合わせるか | 法務の確認待ち（L9） |
| 配信停止のボタン | 法務の確認待ち（L2） |
| 画面の計測通知・公表 | 法務の確認待ち（L8） |
| ブラウザの保存の暗号化（端末の鍵での） | セキュリティ（security.md）。MVP は端末の保護に任せる |

## 出典

- Gmail Help, [Undo sending your mail](https://support.google.com/mail/answer/2819488)、[Schedule emails to be sent later](https://support.google.com/mail/answer/9214606)（2026-10-10 に確認）
- [RFC 8620](https://www.rfc-editor.org/rfc/rfc8620) の 6.1 節、[RFC 8621](https://www.rfc-editor.org/rfc/rfc8621) の 4.6 節・7 節
- [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058)（One-Click の配信停止）、[RFC 2369](https://www.rfc-editor.org/rfc/rfc2369)（`List-Unsubscribe`）、[RFC 2392](https://www.rfc-editor.org/rfc/rfc2392)（`cid:`）
- WHATWG, [HTML Living Standard](https://html.spec.whatwg.org/)（`iframe` の `sandbox`）、W3C, [Content Security Policy Level 3](https://www.w3.org/TR/CSP3/)
