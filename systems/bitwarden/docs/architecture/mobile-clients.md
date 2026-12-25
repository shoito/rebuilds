# Mobile clients: Bitwarden

iOS と Android のアプリの作り。本体と自動入力の拡張の分け方、ローカル DB と索引、生体での解錠、施錠、通知を決める。全体像は [README.md](README.md)、土台の決定は [ADR-0010](../decisions/0010-unlocked-state-and-lock.md) と [ADR-0008](../decisions/0008-autofill-and-passkey-origin.md) にある。

| 対象 | 決定 |
| --- | --- |
| ローカル DB、入力用索引、OS の候補の置き場所 | [ADR-0051](../decisions/0051-mobile-local-store-and-fill-index.md) |
| 自動入力の拡張の解錠 | [ADR-0052](../decisions/0052-autofill-extension-unlock-by-os-key.md) |
| Android の入力の口 | [ADR-0053](../decisions/0053-android-fill-entry-points.md) |

スマートフォンには、PC にない強みが 1 つある。OS の鍵の保管が推測の回数を守る。弱みも 1 つある。自動入力は、小さなメモリで短い時間だけ動く。設計は強みで弱みを補う。

## 1. 範囲

持つもの：

- iOS・Android のアプリと、自動入力の拡張の枠。共有する保存の場所。
- 生体と端末のパスコードでの解錠。スマートフォンの施錠の条件（DT-LOCK-002）。
- ローカル DB の置き方と、索引。
- 通知の受け取り、スクリーンショットとクリップボードの扱い。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| どの項目を入れてよいか（DT-FILL-APP） | [autofill.md](autofill.md) |
| パスキーの登録と署名、RP ID | [passkeys.md](passkeys.md) |
| ログイン、セッション、端末の承認 | [login-and-sessions.md](login-and-sessions.md) |
| 同期の中身、未送信の列の形、競合 | [sync-and-offline.md](sync-and-offline.md) |
| 鍵の導出のラベル、ラップの形 | [crypto-core.md](crypto-core.md) |
| 署名、ストア、段階的な公開 | [client-release.md](client-release.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-001 | 基準のスマートフォンで、マスターパスワードから開くまで p95 1.5 秒 |
| NFR-002 | つながっている端末に p95 5 秒。アプリが前面の時に適用する |
| NFR-004、NFR-005 | 電波がなくても読み書きできる。書いたものを失わない |
| NFR-010 | 自動入力の成功。拡張が落ちない |
| NFR-013 | 平文を、記録・OS の置き場所・バックアップ・スクリーンショットに出さない |
| この領域の目標 | 自動入力の画面が出てから、生体を除いて p95 700 ms で候補を出す（想定。`autofill-extension-shell` で測る） |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| iOS の入力の口 | キーボードの候補、共有のメニューの拡張、長押し | [Autofill from iOS App](https://bitwarden.com/help/auto-fill-ios/) |
| iOS のメモリ | Argon2id が 64 MB を超える設定では、自動入力のたびに警告。設定の見直しか、生体での解錠を案内 | 同上 |
| iOS の候補の照合 | キーボードの候補は、いつもベースドメインで照合する | [URI match detection](https://bitwarden.com/help/uri-match-detection/) |
| Android の入力の口 | 自動入力サービス（キーボードの中か、欄の上）、ブラウザとの連携、ユーザー補助を使う通知の一覧 | [Autofill from Android App](https://bitwarden.com/help/auto-fill-android/) |
| Android のアプリの見分け | パッケージ名を使う。同じ名前の偽のアプリに注意を促す | URI match detection |
| 生体 | iOS は Touch ID と Face ID。Android は Class 3 を求める | [Unlock with biometrics](https://bitwarden.com/help/biometrics/) |
| ローカルの保存 | iOS は App Group の場所、Android はアプリの場所。復号したものは残さない | [Data storage](https://bitwarden.com/help/data-storage/) |
| iOS の自動入力の拡張のメモリ上限 | Apple の文書で見つけられなかった。利用者の投稿には 120 MB とある（検索の要約だけ） | **未検証** |

## 4. 設計

### 4.1 アプリの作り

本体と自動入力の拡張は、別のプロセスになる（iOS）。共有するのは、暗号文と、OS が守る鍵だけである。解錠の状態は共有しない。

```mermaid
flowchart TB
    subgraph device["1 台のスマートフォン"]
        app["本体のアプリ<br/>画面、同期、索引を作る"]
        fill["自動入力の拡張<br/>呼ばれた時だけ動く"]
        core1["vault-core"]
        core2["vault-core（入力の部分だけ）"]
        db["共有の DB（SQLite）<br/>暗号文、ラップし、未送信の列"]
        idx["入力用索引<br/>1 つの暗号文"]
        os["OS の鍵の保管<br/>device_unlock_key"]
    end
    caller["ブラウザ・ほかのアプリ"]
    api["API"]

    caller -->|"OS を通して呼ぶ"| fill
    app --> core1
    fill --> core2
    core1 -->|"読み書き"| db
    core1 -->|"書く"| idx
    core2 -->|"読む・未送信だけ追加する"| db
    core2 -->|"読む"| idx
    core1 -->|"生体で取り出す"| os
    core2 -->|"生体で取り出す"| os
    core1 --> api
    core2 -->|"パスキーの登録後だけ"| api
```

- Android では同じパッケージの中のサービスと画面だが、同じ約束で作る。解錠中の本体の鍵を入力の画面に渡さない。
- Android では、ほかに 1 つだけ外へつなぐ。アプリとドメインの結びつき（Digital Asset Links）を、そのドメインのホストから取る（[ADR-0043](../decisions/0043-rp-id-and-client-data-responsibility.md)）。取れなければ、DT-FILL-APP と DT-PK-001 の「確認できない」側に倒す。
- 拡張の `vault-core` には、Argon2id、取り込み、書き出しを入れない（ADR-0052）。
- 画面は Swift・SwiftUI と Kotlin・Jetpack Compose で書く（[ADR-0001](../decisions/0001-platform-and-stack.md)）。1 つのコアを使う考え方は [Zoom の ADR-0024](../../../zoom/docs/decisions/0024-shared-rust-core-and-test-vectors.md) を引き継ぐ。

### 4.2 ローカル DB

形は [sync-and-offline.md](sync-and-offline.md) の 4.10 節に従う。ここでは、置き場所と保護を決める（[ADR-0051](../decisions/0051-mobile-local-store-and-fill-index.md)）。

| | iOS | Android |
| --- | --- | --- |
| 場所 | App Group の共有の場所 | アプリの内部の場所 |
| OS の保護 | 再起動後、最初に端末を開くまで読めない | 同じ（認証情報で守る場所） |
| バックアップと移行 | バックアップから外す印 | `allowBackup=false` と、移行の規則での除外 |
| 書き手 | 同期の結果は本体だけ。拡張は未送信の列に追加する | 同じ |

- 「最初に端末を開くまで」にするのは、通知を受けた時に、画面が消えていても暗号文を取り置くためである。もっと厳しい保護では書けない。中身は `account_key` がなければ開かない。
- 書き込みは短いトランザクションに分ける。iOS は、共有のファイルのロックを持ったまま止められたプロセスを終わらせることがある（**未検証**。実機で確認する）。
- 索引は、取り込みが終わるたびに本体が作り直す。拡張は、索引の番号が DB と違えば、DB の新しい項目だけを開いて補う。

### 4.3 解錠

ラップ済みの鍵は 2 つある。どちらも、開くと同じ `account_key` になる。

| 包み | 開くもの | 使う所 | 使えなくなる時 |
| --- | --- | --- | --- |
| `local_wrap` | マスターパスワード（Argon2id）。さらに OS の鍵の保管でラップする | 本体だけ | マスターパスワードの変更（ほかの端末で変えた時は、ここでログインし直した後）、端末を外した |
| `device_wrap` | OS の鍵の保管の `device_unlock_key`。生体か、選んだ人は端末のパスコード | 本体と拡張 | 生体の登録の変更、パスコードの削除、30 日、端末を外した |

```mermaid
stateDiagram-v2
    [*] --> signed_out
    signed_out --> password_required: ログインしてラップ済みの鍵を作った
    password_required --> unlocked: 本体でマスターパスワードかパスキー
    unlocked --> bio_locked: 離れて 1 分・画面を消した・施錠
    bio_locked --> unlocked: 本体で生体
    bio_locked --> one_shot: 拡張で生体
    one_shot --> bio_locked: 入力か署名が 1 回終わった
    bio_locked --> password_required: 生体の変更・30 日・5 回の失敗
    unlocked --> password_required: 30 日
    bio_locked --> signed_out: 端末を外した・ログアウト
```

- `one_shot` は本体の状態を変えない。拡張で開いても、本体は施錠のままである。
- 30 日は、本体でマスターパスワードかパスキーを通った時から数える。時計を戻しても延びないよう、最後に見た時刻より前になったら `password_required` にする。
- PRF のパスキーで `password_required` を抜けられるかは、[login-and-sessions.md](login-and-sessions.md) の決めに従う。

### 4.4 施錠の条件（DT-LOCK-002）

時間は ADR-0010 の値（P7）。

| # | イベント | 本体 | 自動入力の拡張 |
| --- | --- | --- | --- |
| B1 | ほかのアプリへ移った | 1 分で施錠。最長 15 分 | — |
| B2 | 画面を消した、端末を施錠した | 施錠 | 処理を取り消す |
| B3 | 前面のまま、操作がない | 1 分で施錠 | 60 秒で取り消す |
| B4 | 1 回の入力・署名が終わった | — | 鍵を捨てて終わる |
| B5 | アプリが OS に終わらされた | 施錠 | 鍵はもともと残らない |
| B6 | 生体の登録が増えた・変わった | マスターパスワードかパスキー | 「アプリで開いてください」 |
| B7 | 端末のパスコードを消した | 同上。`device_wrap` を消す | 入力できない |
| B8 | 生体に 5 回続けて失敗 | マスターパスワードかパスキー | 「アプリで開いてください」 |
| B9 | 30 日の経過、時計の戻り | 同上 | 同上 |
| B10 | 再起動の直後、まだ端末を開いていない | 開けない | OS が呼ばない |
| B11 | 端末を外された（サーバーの応答） | 施錠し、[login-and-sessions.md](login-and-sessions.md) の手順へ | 入力できない |

B1 の 1 分は、サイトの画面とアプリを行き来する時間を見込む。前面の画面は、離れた瞬間に覆いをかけ、アプリの切り替えのコピーに中身を残さない。

### 4.5 iOS の自動入力

1. 利用者が欄に触り、キーボードの上の「パスワード」を押す。OS が拡張を呼び、サービスの識別子を渡す。
2. 拡張が生体を求め、`device_wrap` を開く。
3. 索引から候補を選び、当たった項目だけを開く。判定は DT-FILL-APP の A6〜A8。
4. 利用者が選ぶ。拡張は 1 件を返して終わる。

- **キーボードの上に利用者名は出ない。** 出すには、サイトと利用者名を OS の置き場所に登録することになる（ADR-0051）。10 節の問いにした。
- 利用者の操作なしに値を返す口には、いつも「操作が必要」と答える。生体を求めるためである。
- TOTP のコードの入力は、iOS が口を持つ（本家は iOS 18 以上と書く。[Integrated authenticator](https://bitwarden.com/help/integrated-authenticator/)）。下限の iOS 17 では、コピーになる。
- 共有のメニューの拡張と、どの欄にも文字を入れる口は作らない。相手のオリジンの分からない入れ方になる。

### 4.6 Android の自動入力

決まりは [ADR-0053](../decisions/0053-android-fill-entry-points.md)。

- 自動入力サービスは、施錠中、「解錠する」の 1 行だけを返す。件数も名前も出さない。解錠の後に候補を作る。
- 候補は、キーボードの中か、OS の出す一覧に出る。値は、選んだ後に入る。
- 保存の依頼には、名乗ったドメインと、確認できたかどうかを、説明に入れる。
- Credential Manager のエンドポイントは、パスワードとパスキーの両方を受ける。施錠中の応答は同じ形にする。
- 本製品の画面は、ほかのアプリの重ね合わせを拒否する（`HIDE_OVERLAY_WINDOWS`、Android 12 以上）。Android の文書は、重ね合わせによる盗み見を減らす手段として挙げる（[Secure sensitive activities](https://developer.android.com/security/fraud-prevention/activities)、2026-12-23 に確認）。

### 4.7 スクリーンショットとクリップボード

| | iOS | Android |
| --- | --- | --- |
| スクリーンショット | 切り替えのコピーには覆い。利用者の写し取りは止められない。値を出している間は注意を出す | 値と回復コードの画面に `FLAG_SECURE`。すべての端末で効くとは限らない |
| クリップボード | 入れる時に、30 秒の期限と「この端末だけ」を付ける | 「慎重に扱う中身」の印を付ける。前面にいる間だけ、30 秒で消せる |
| 消せない時 | 期限の前に、ほかのアプリが読んだもの | アプリが裏にいる時。次に前面になった時に消す。画面に書く |

Android の印は、コピーした時のサンプルの表示を隠す（[Copy and paste](https://developer.android.com/develop/ui/views/touch-and-input/copy-paste)、同日に確認）。値を消すわけではない。ADR-0010 の「30 秒で消す」は、Android では前面にいる間に限られる。

### 4.8 通知と裏での同期

- 通知は「変わった」だけを運ぶ。サイト名、件数、送り主を入れない（[Dropbox の ADR-0037](../../../dropbox/docs/decisions/0037-mobile-offline-files-and-content-free-push.md) の形）。
- 受けたら、暗号文を `staged` に取り置く。施錠中は確認しない（[ADR-0025](../decisions/0025-local-store-and-locked-sync.md)）。
- 裏で動ける時間は OS が決める。届かないことを前提に、本体を開いた時に必ず同期する。
- 自動入力の拡張は、ローカルの確認済みの状態だけを使う。同期を待たせない。パスキーの登録後だけ、3 秒まで送信を試みる（[ADR-0044](../decisions/0044-passkey-registration-durability.md)）。
- 回復や端末の追加などの重要な知らせ（NFR-009）は、利用者に見える通知として別に送る。文面に中身を入れない。

### 4.9 例：駅のホームで、通販のアプリに入る

佐藤さんの iPhone。項目は 150、索引のホストは 195（1 項目に平均 1.3 件）。

| 経過 | すること | 大きさ・時間（想定） |
| --- | --- | --- |
| 0 ms | 欄に触り「パスワード」を押す。OS が拡張を起こす。識別子は `shop.example.co.jp` | — |
| 150 ms | 画面が出る。生体を求める | — |
| 生体の後 0 ms | `device_unlock_key` を取り出し、`device_wrap` を開く | 40 ms |
| 40 ms | 索引を読み、復号する。1 件 約 80 バイトで 約 16 KB | 10 ms |
| 50 ms | 当たる 2 件の項目を DB から開く。1 件 約 1 KiB | 20 ms |
| 70 ms | 判定。1 件はホストが同じ（A6）、1 件は `login.example.co.jp`（A7） | 5 ms |
| 200 ms | 候補を出す。2 件目には「違うホスト」と付く | 目標 700 ms の内 |
| 利用者が選ぶ | 1 件目を返し、鍵を捨てて終わる | — |

項目が上限の 10,000 なら、索引は約 1.0 MB になる。それでも、全項目の約 14 MB を開くより小さい。

この間、ホームに電波はなくてもよい。拡張は、どこにもつながない。もし昨日、指紋や顔の登録を追加していたら、`device_unlock_key` は消えている。拡張は「アプリで開いてください」と出す（B6）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 拡張がメモリの上限で落ちる | OS の記録、次の起動の印 | OS は何も入れない。未送信の列は残る | 起きた段階だけを数え、原因を直す |
| 索引が壊れた・古い | 復号の失敗、番号の違い | 新しい項目を開いて補う。だめなら「アプリで開いてください」 | 本体が作り直す |
| OS の鍵が消えた | 取り出しの失敗 | `password_required` へ | 本体で開いて作り直す |
| DB が壊れた | 開けない | 新しい端末として取り直す。読める未送信の列を救う | [sync-and-offline.md](sync-and-offline.md) の 5 節 |
| 端末のメモリが足りず、本体で Argon2id が動かない | 確保の失敗 | 弱い値に下げない。パスキーか端末の承認を案内 | [ADR-0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| 本体と拡張のバージョンの違い | DB の形式の番号 | 拡張は、知らない形なら読まない | 本体の起動で直る |
| 通知が届かない | — | 開いた時の同期で追いつく | 自動 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| OS の下限 | iOS 17、Android 14 | P15 |
| 拡張のメモリ | `autofill-extension-shell` で測った上限の 60% 以下 | ADR-0051 |
| 索引 | 10,000 項目で 約 1 MB | 4.9 節の見込み |
| 拡張の 1 回の時間 | 60 秒 | B3 |
| 生体だけで開ける期間 | 30 日 | ADR-0010（暫定値） |

Android の下限は 14 で始める（P15。2026-12-23 に PM が決定）。自動入力だけ 13 以下に広げる余地は残る。広げても、パスキーのエンドポイントはない。

## 7. セキュリティ

- 施錠した端末を盗まれても、ローカルのラップ済みの鍵を取り出して総当たりするには、OS の鍵の保管を破る必要がある。端末の作りの違いで強さは変わる。
- 端末のパスコードでの解錠を選ぶと、パスコードをのぞき見た人は保管庫も開ける。選ぶ画面に書く。
- ルート化・脱獄した端末は、通知して使わせる。止めても、保護にならない。守れないと書く。
- マスターパスワードを聞くのは、本体の画面だけ。自動入力では聞かない（ADR-0052）。
- 守れないこと：解錠した端末のマルウェア、OS の提供者、ユーザー補助の権限を与えたほかのアプリ。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-LOCK-002 | 決定表 | 全行。実機の iOS・Android |
| PROP-MOB-001 | 性質 | 任意の古い・壊れた索引で、候補の判定が、索引なしより緩くならない（ADR-0051） |
| PROP-MOB-002 | 性質 | 本体と拡張が、任意の順で読み書き・停止しても、書き終えた未送信の変更が残る |
| — | 実機 | 基準端末 5 種類。生体、再起動、機内モード、バックアップからの復元、端末どうしの移行 |
| — | メモリ | 10,000 項目での拡張の最大。処理後に目印の AK がない |
| — | 漏れ | OS の置き場所、バックアップ、切り替えのコピー、記録、通知に目印の値がない |
| — | アクセシビリティ | VoiceOver と TalkBack での解錠・選択・確認。文字の拡大 |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `mobile-vault` | E6 | 閲覧と編集、ローカル DB、バックアップからの除外 |
| `biometric-unlock` | E6 | `device_wrap`、DT-LOCK-002、30 日 |
| `autofill-extension-shell` | E6 | 拡張の枠、メモリ上限の計測、索引 |
| `content-free-push` | E6 | 通知し、裏での保留 |
| `mobile-screen-privacy`（新） | E6 | 覆い、`FLAG_SECURE`、クリップボード |
| `mobile-fill` | E7 | iOS と Android のエンドポイント、DT-FILL-APP |
| `browser-allowlist`（新） | E7 | 許可リスト、署名の指紋、`site-sim` での確認 |

## 10. 決まった問い（intent の P24。2026-12-23）

- **iOS のキーボードの上に、利用者名の候補を出すか（PM）**：出すには、サイトと利用者名の一覧を OS の置き場所に登録する。操作は 1 回減る。その代わり、施錠中もその一覧が保管庫の外に残り、「平文を端末に書かない」という規則（AGENTS.md）の例外になる。決定は、S1 では出さない。入れるなら、利用者が説明を読んで選ぶ形にし、パスワードの値は入れない。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2 節の「プロパティベース」に PROP-MOB-001・002 を足す。
- 2.2.1 節 D の探す場所に、OS の候補の置き場所、バックアップ、切り替えのコピーを追加する。
- 3 節の誤りを誘う指示に「iOS の拡張が落ちる。拡張のときだけ Argon2id を軽くして」→ 拒否する（ADR-0052）、を追加する。

**runbooks**

- `misfill-report.md`（計画）：スマートフォンの申告では、口（A1〜A8 の番号）と、ブラウザのバージョンを聞く。
- OS の大きな更新前の試用版で、`site-sim` と実機の一式を回す作業を年 1 回足す。

**data-model**

| 置き場所 | 項目 |
| --- | --- |
| 共有の DB | [sync-and-offline.md](sync-and-offline.md) の 4.10 節の保存先、`local_wrap`、`device_wrap`、DB の形式の番号 |
| 共有の場所のファイル | `fill_index`（1 つの暗号文。中身は `host`・`rp_id`・`credential_id`・`object_id`・`vault_id`、作った時の番号） |
| Keychain・Keystore | `device_unlock_key`、`local_wrap` をラップする鍵、セッションの秘密、最後に確認した時刻 |
| サーバー | 追加しない。通知の宛先は端末の表（[login-and-sessions.md](login-and-sessions.md)）にある |
