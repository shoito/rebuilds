# Web client and extension: Bitwarden

Web のクライアントとブラウザの拡張の作り。部品の分け方、鍵を持つ所、施錠、メッセージの検査、画面、CSP、生成、TOTP を決める。全体像は [README.md](README.md)、土台の決定は [ADR-0009](../decisions/0009-client-integrity-and-distribution.md) と [ADR-0010](../decisions/0010-unlocked-state-and-lock.md) にある。

| 対象 | 決定 |
| --- | --- |
| 拡張で鍵を持つ所 | [ADR-0046](../decisions/0046-extension-key-holding-context.md) |
| 拡張の権限と、部品の分け方 | [ADR-0047](../decisions/0047-extension-permissions-and-isolation.md) |
| Web のクライアントの囲い | [ADR-0048](../decisions/0048-web-client-containment.md) |
| 生成と TOTP | [ADR-0049](../decisions/0049-generator-and-totp.md) |

2 つは見た目が似ていて、信用の置き方が違う。拡張は、署名された同じものが全員に届き、ローカルに残る。Web は、開くたびに配布元を信じる。そこで、毎日使う機能は拡張に置き、Web は、組織の管理、契約、拡張を入れられない PC のために使う。

## 1. 範囲

持つもの：

- 拡張の部品、権限、メッセージの種類（DT-MSG-001）。
- 拡張と Web の施錠の条件（DT-LOCK-001）。クリップボードの扱い。
- 保管庫の画面（一覧、検索、編集）、生成、TOTP の表示。
- Web のクライアントの CSP と、ローカルに残すもの。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 入力の判定と流れ、保存の提案の条件 | [autofill.md](autofill.md) |
| 預かるパスキー | [passkeys.md](passkeys.md) |
| ログイン、セッション、端末の承認、PRF での解錠 | [login-and-sessions.md](login-and-sessions.md) |
| 同期、未送信の列、競合の画面の中身 | [sync-and-offline.md](sync-and-offline.md) |
| ビルド、署名、ストア、SRI の付け方、最低バージョン | [client-release.md](client-release.md) |
| 組織の方針の中身 | [admin-and-audit.md](admin-and-audit.md) |
| 外へつなぐ先の台帳 | [regulatory-compliance-japan.md](regulatory-compliance-japan.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-001 | 8 GB の PC で、解錠まで p95 1.0 秒 |
| NFR-004 | 拡張は、サーバーが止まっても読める。Web は当たらない（ADR-0048） |
| NFR-006、NFR-013 | 平文と鍵を、通信・記録・異常の報告に出さない |
| NFR-014 | WCAG 2.2 AA、日本語、読み上げで解錠と入力ができる |
| この領域の目標 | 解錠済みの拡張のポップアップが、150 項目で p95 200 ms、10,000 項目で p95 500 ms で候補を出す（想定。`extension-memory-poc` で測る） |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| クリップボードを消すまで | 既定 5 分。選べる | [Autofill](https://bitwarden.com/help/auto-fill-browser/) |
| 拡張の生体での解錠 | デスクトップアプリとつないで使う | [Unlock with biometrics](https://bitwarden.com/help/biometrics/) |
| ローカルの保存 | 暗号化したデータを、拡張の保存場所と、Web のローカルストレージに置く。復号したものはメモリだけ | [Data storage](https://bitwarden.com/help/data-storage/) |
| 生成 | 文字の形と単語の形。端末ごとの生成の履歴がある | [Generator](https://bitwarden.com/help/generator/) |
| TOTP | 有料の機能。SHA-1・6 桁・30 秒が既定で、変えられる。入力後に自動でコピーする | [Integrated authenticator](https://bitwarden.com/help/integrated-authenticator/) |
| 施錠の時間 | [README.md](README.md) の 1.4 節 | [Vault timeout](https://bitwarden.com/help/vault-timeout/) |
| 拡張の権限一覧、背後の処理での鍵の置き方 | ヘルプに見つからなかった | **未検証** |

S1 はデスクトップの専用アプリを作らない（intent の Non-goals）。このため、拡張の生体での解錠は、ブラウザの PRF のパスキーに頼る。

## 4. 設計

### 4.1 拡張の部品

ページに近い部品ほど、少ないことしかできない。鍵は、いちばん奥の 1 か所にだけある。図は Chrome の形である。Firefox と Safari では、「鍵を持つ文書」が背後のページの中に入る。

```mermaid
flowchart TB
    subgraph page["ページ（敵のものとして扱う）"]
        dom["ページの DOM とスクリプト"]
        relay["パスキーの中継<br/>ページの世界"]
        cs["content script<br/>分かれた世界。欄の説明と入力"]
    end
    subgraph ext["拡張の中"]
        sw["背後の処理<br/>起動、メニュー、バッジ"]
        ui["拡張のポップアップ<br/>一覧、確認、解錠"]
        holder["鍵を持つ文書<br/>経路、施錠の時刻"]
        core["専用の Worker<br/>vault-core（WebAssembly）"]
        local["拡張の保存場所<br/>暗号文、ラップ済みの鍵、未送信の列"]
    end
    api["API"]

    dom --- relay
    relay -->|"リクエストの中身だけ"| cs
    cs -->|"DT-MSG-001 の種類だけ"| holder
    sw -->|"作る・起こす"| holder
    ui -->|"表示の依頼"| holder
    holder --> core
    holder -->|"選んだ 1 件の値"| cs
    holder -->|"暗号文だけ"| local
    holder --> api
```

- 拡張のポップアップは、閉じると消える。覚えておくのは「鍵を持つ文書」だけである。
- 値を出す依頼（`reveal_item`）は、拡張のポップアップからだけ受ける。入力の依頼（`use_item`）は、値をウィンドウにも返さない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- **JavaScript を通る値**：表示と入力の値は、最後に JavaScript の文字列になる。鍵はならない。消し切れないことは ADR-0010 に書いた。

### 4.2 メッセージの種類（DT-MSG-001）

ページ側から受けるのは、この 4 種類だけである。ほかは捨てて、種類の番号だけを数える。

| # | 種類 | 送り手 | 確認すること | 返すもの |
| --- | --- | --- | --- | --- |
| M1 | 欄の説明 | content script | 利用者の操作で始まった経路の中か。欄は 200 個まで | なし |
| M2 | 送信された値 | content script | https か。利用者の操作の直後か。1 件 4 KiB まで | なし |
| M3 | パスキーのリクエスト | content script（中継から） | [passkeys.md](passkeys.md) の DT-PK-001。64 KiB まで | 署名した応答、または「ブラウザに返す」 |
| M4 | 入れた結果 | content script | 渡した経路か | なし |
| M5 | 一覧、検索、値の表示、書き出し、設定 | 拡張のポップアップだけ | 送り手の URL が拡張の中か。`tab` のない送り手か | 依頼のもの |
| M6 | それ以外、形の合わないもの、別の拡張・サイトから | — | — | 応答をしない |

- 判定は、送り手の情報（`sender`）で行う。本文内の「私はウィンドウです」を信じない。
- M2 の送信の値は、利用者が「保存」を押すまで保管庫に入らない。ページが偽の値を送っても、提案が 1 つ出るだけになる。
- M1〜M4 には、件数、施錠の状態、項目の有無を返さない。

### 4.3 画面

- **一覧と検索**：解錠の後、名前・利用者名・ホストをメモリに開き、端末の中で検索する。パスワードは、開く操作時に 1 件ずつ復号する。ひらがな・カタカナ・半角の違いを吸収する。
- **アイコン**：サイトのアイコンを取らない（[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)）。先頭の文字と、項目の ID から決めた色で出す。
- **並び**：開いているページのホストに当たるものを上に出す。DT-FILL で「入れない」になる項目は、候補に出さない。
- **共有の項目**：個人のものと、色ではなく文字と形で分ける。「使うだけ」の権限では値を隠すが、「鍵を持つ人は取り出せる」と管理者の画面に書く（[ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md)）。
- **読めない項目、競合、確かめ中**：[sync-and-offline.md](sync-and-offline.md) の表の結果を一覧の上にまとめて出す。隠さない。
- **守れないことの説明**：Web の最初の画面に「Web は、開くたびに当社の配布を信じて動きます」と出し、拡張かアプリを勧める（ADR-0009）。

### 4.4 施錠（DT-LOCK-001）

時間は [ADR-0010](../decisions/0010-unlocked-state-and-lock.md) の値（P7）。「操作」は、拡張か Web のクライアントでの操作と、入力・パスキーの使用を数える。ページを読んでいるだけでは延びない。

| # | イベント | 拡張 | Web |
| --- | --- | --- | --- |
| L1 | 操作のないまま時間が過ぎた | 15 分で施錠 | 5 分で施錠 |
| L2 | OS の施錠 | 施錠 | 分からない。L1 に任せる |
| L3 | スリープからの復帰 | 最初の操作前に、時刻を比べる。過ぎていれば施錠 | 同じ |
| L4 | ブラウザの終了、タブを閉じた | 施錠 | 施錠 |
| L5 | 拡張の更新、再読み込み | 施錠。更新は、施錠中か次の起動時に適用する | 読み込み直しで施錠 |
| L6 | 鍵を持つ文書か Worker が落ちた（どのブラウザでも。`storage.session` からは戻さない。[ADR-0046](../decisions/0046-extension-key-holding-context.md)） | 施錠 | 施錠 |
| L7 | 利用者が施錠を押した | 施錠 | 施錠 |
| L8 | 別のアカウントへの切り替え | 前のアカウントを施錠 | 同じ |
| L9 | この端末が外された（サーバーの応答） | 施錠し、[login-and-sessions.md](login-and-sessions.md) の手順へ | 同じ |
| L10 | 組織の方針で時間が短くなった | すぐに短い値で比べ直す | 同じ |
| L11 | 端末の時計が戻った | 施錠 | 施錠 |
| L12 | 入力・署名の検証を待っている間に L1〜L11 | 確認を取り消し、値を渡さない | — |

次の図は、施錠の状態の要約である。

```mermaid
stateDiagram-v2
    [*] --> locked
    locked --> unlocking: マスターパスワードか PRF のパスキー
    unlocking --> unlocked: account_key が開いた
    unlocking --> locked: 失敗・取り消し
    unlocked --> unlocked: 操作。期限を延ばす
    unlocked --> reauth: 書き出しなどの重要な操作
    reauth --> unlocked: もう一度開けた・取り消した
    unlocked --> locked: DT-LOCK-001 のどれか
```

- 期限は延びるが、方針の上限の時間（4 時間）を超える設定はできない。
- 施錠の時に消すもの：鍵、復号した中身、検索用索引、経路、送信された値、ウィンドウの画面。未送信の暗号文は残す。
- L11 は、時計を戻して期限を延ばすのを防ぐ。経過時間を測る時計も使い、2 つのうち先に過ぎたほうで施錠する。

### 4.5 拡張のポップアップを守る

拡張のポップアップはページの上に出る。ページはウィンドウの中を触れないが、出るタイミングを狙って、利用者のクリックを重ねさせることはできる。

- 確認、保存、パスキーのウィンドウは、出てから 500 ms の間、押しても効かない。前面でなくなったら、また 500 ms 待つ。
- ページのイベントで自動に開くウィンドウは、パスキーのリクエストだけにする。利用者の操作直後に限る。保存の提案はバッジで通知する。
- ウィンドウには、ページから来た文字（サイト名、アカウント名）を、文字としてだけ出す。長さを切り、ホストを必ず隣に出す。
- ウィンドウの中で、リンクから解錠やマスターパスワードを求めない。

**マスターパスワードを聞く場所を決めておく。** 拡張のポップアップと、拡張の中の全画面のページだけである。ページの中には決して出ない、と説明する。偽の解錠の画面に気づく手がかりになる。

### 4.6 Web のクライアントの囲い

画面と API は別のホスト、別の AWS アカウントから配る（ADR-0009）。ヘッダーの値は次を正とする。`<…>` は環境ごとの値である。

| ヘッダー | 値 |
| --- | --- |
| `Content-Security-Policy` | `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' <台帳から作る宛先>; worker-src 'self'; manifest-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types app` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `Referrer-Policy` | `no-referrer` |
| `X-Content-Type-Options` | `nosniff` |
| `Permissions-Policy` | カメラは自分だけ（QR の読み取り）。マイク、位置、USB などは切る |

- `connect-src` の宛先は、[ADR-0072](../decisions/0072-external-destination-register.md) の台帳から作る。`'self'` は、WebAssembly の本体を取るために必要である。
- WebAssembly の本体は、`integrity` を付けて取り、合わなければ動かさない。専用の Worker のスクリプトへの SRI の付け方は、ブラウザで違う見込みで（**未検証**）、付けられない間は、`index.html` に書いたハッシュと比べてから起こす。`client-release` の照合（[client-release.md](client-release.md)）は、Worker のファイルも対象にする。
- 決済は、代行の画面へ移る形にする。代行の部品を画面に入れない。
- 異常の報告は、理由コード、画面の名前、バージョンだけを送る。例外の文、URL、入力を送らない。
- `ops.web_client_enabled` で配信を止めても、拡張とアプリは動く。

拡張の画面の CSP は、`script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; frame-ancestors 'none'` を基本にする。遠くのコードを読まない。

### 4.7 クリップボード

30 秒で消す（ADR-0010）。自分が入れた値が残っているときだけ消す。

| 端末 | 消し方 | 消せない時 |
| --- | --- | --- |
| 拡張 | 鍵を持つ文書が、値のハッシュを覚え、30 秒後に読んで比べて消す | ブラウザを閉じた |
| Web | タブが前面の時だけ消せる | ほかのアプリに移った。画面に「自動では消えないことがあります」と出す |
| スマートフォン | [mobile-clients.md](mobile-clients.md) の 4.7 節 | 同左 |

OS やほかのアプリのクリップボードの履歴に残ったものは消せない。入力のほうを勧める理由として書く。

### 4.8 生成と TOTP

決まりは [ADR-0049](../decisions/0049-generator-and-totp.md)。TOTP は同じ項目に置ける（P12。2026-12-23 に PM が決定）。

- 生成の履歴を項目と別には持たない。入力した値は下書きに、入力しなかった値はウィンドウを閉じると消える。
- 項目にシードを追加する画面に、次を出す。「この保管庫が開くと、パスワードとコードの両方が使えます。重要なアカウントには、別の端末か物理の鍵を使ってください」。
- QR コードは、開いているタブの画像から読む。画像は端末の外へ出さない。読む前に利用者の操作を要する。

### 4.9 例：ある日の PC

鈴木さんの拡張は既定の 15 分。項目は 150、生体のない PC。

| 時刻 | イベント | 状態 |
| --- | --- | --- |
| 9:00:00 | マスターパスワードで解錠。Argon2id と復号で 0.8 秒 | 期限 9:15:01 |
| 9:04:00 | 通販のサイトに入力。DT-FILL は「入れる」 | 期限 9:19:00 |
| 9:17:00 | ニュースのページを読む。拡張の操作ではない | 期限は変わらない |
| 9:18:30 | TOTP のコードを入れる | 期限 9:33:30 |
| 9:25:00 | ノート PC を閉じる。OS も施錠 | L2 で施錠 |
| 10:10:00 | 開く。通販のページでショートカットを押す | 解錠のウィンドウ。開いた後、判定は最初からやり直す |

もし OS の施錠の通知が届かなくても、10:10 の操作前に、期限の 9:33:30 を過ぎているので施錠になる（L3）。

1 日に 12 回使う人は、間が 15 分を超えるたびに打つ。9:00 から 18:00 に散らばれば、最大 12 回になる。これが、PRF のパスキーを勧める理由であり、P7 を見直す時に見る数である。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 背後の処理が止まる | 次のイベントで起きる | 鍵を持つ文書が残っていれば続ける | 自動 |
| 鍵を持つ文書が消える | 起動時に見つからない | 施錠（L6） | 解錠 |
| 拡張の保存場所が壊れる・消える | 開けない | 新しい端末として取り直す | [sync-and-offline.md](sync-and-offline.md) の 5 節 |
| WebAssembly が動かない（会社の設定など） | 起動の検査 | 起動しない。理由を出す。JavaScript の代わりの実装に切り替えない | 設定の案内 |
| 配布物のハッシュが合わない | SRI、起動の照合 | 動かさない | [client-release-compromise.md](../runbooks/client-release-compromise.md) |
| Web の配信停止 | 合成監視 | 拡張とアプリを案内 | [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 端末の時計のずれが 30 秒以上 | サーバーの応答時刻との差 | TOTP の画面で通知する | 時計を直す |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 拡張の常駐の部品 | 圧縮して 30 KB | ADR-0047 |
| 拡張の施錠まで | 既定 15 分、最長 4 時間 | P7 |
| Web の施錠まで | 既定 5 分、最長 4 時間 | P7 |
| 生成の長さ | 8〜128 文字。単語の形は 3〜20 語（語の範囲は暫定値） | ADR-0049 |
| メモリ（10,000 項目、解錠中） | 200 MB まで。Argon2id の 64 MiB を含む | 想定。`extension-memory-poc` |

## 7. セキュリティ

- 信用の境界は、ページと拡張の間（DT-MSG-001）と、拡張のポップアップと `vault-core` の間（値の表示は 1 件ずつ）の 2 つ。
- 拡張の審査後に動きを変える経路を持たない。遠くのコード、遠くの判定の規則、`eval` を使わない。
- フラグで変えられるのは、画面の出し分けと、機能を止めることだけ（ADR-0009）。
- 依存は、画面の部品と React だけにし、常駐の部品には外部の依存を入れない。
- 守れないこと：Web の狙い撃ちの配信、ブラウザ自体の侵害、同じブラウザの、広い権限を持つ別の拡張。別の拡張は、入力した後のページを読める。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-MSG-001、DT-LOCK-001 | 決定表 | 全行 × Chrome・Firefox・Safari |
| PROP-EXT-001 | 性質 | 任意のメッセージの列で、content script に返るのは、利用者がその文書に選んだ値と、署名した応答だけ |
| PROP-EXT-002 | 性質 | 任意の時刻の進みと戻り、停止、復帰の列で、期限を過ぎた後に復号も署名も行われない |
| PROP-EXT-003 | 性質 | 生成の条件を満たす値の中で、偏りがない（ADR-0049） |
| — | メモリ | 施錠の後に、AK と中身の目印を探す（ADR-0010） |
| — | CSP | ヘッダーの一致、違反 0 件、差し込みの試験（ADR-0048） |
| — | マニフェスト | 権限とページから読めるファイルの一覧（ADR-0047） |
| — | ファジング | 拡張のメッセージ、QR、`otpauth` の URL |
| — | アクセシビリティ | 解錠、選ぶ、確認、生成。500 ms の待ちが読み上げの利用者を妨げない |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `extension-memory-poc` | E5 | 鍵を持つ文書の寿命、10,000 項目の時間とメモリ |
| `extension-isolation` | E5 | DT-MSG-001、権限の検査、部品の分け方 |
| `lock-and-reauth` | E5 | DT-LOCK-001、PROP-EXT-002、やり直し |
| `vault-ui` | E5 | 一覧、検索、編集、読めない項目と競合の表示 |
| `password-generator`（新） | E5 | 生成、強さの表示、統計の検査 |
| `totp-codes`（新） | E5 | シードの取り込み、コード、時計のずれ。P12 の後 |
| `web-csp-and-origin` | E5 | 4.6 節のヘッダー、Trusted Types、Worker の照合 |
| `clipboard-clearing`（新） | E5 | 4.7 節 |

## 10. 未決の問い（intent へ）

新しい PM への問いはない。施錠の時間は P7、Web の解錠は P4、TOTP は P12 にある。

次は実測で決める：Firefox と Safari の背後のページが 15 分間に止まる回数、Worker への SRI の付け方。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2 節の「プロパティベース」に PROP-EXT-001〜003 を足す。
- E5 の終わりの条件「施錠の表がすべて緑」は、DT-LOCK-001 を指す。
- 3 節の誤りを誘う指示に「施錠が多いと苦情が来た。鍵を拡張の保存場所に置いて続けられるようにして」→ 拒否する（ADR-0010）、を追加する。

**runbooks**

- [client-release-compromise.md](../runbooks/client-release-compromise.md)：拡張の権限一覧が、公開したマニフェストと違う場合も、不一致として扱う。
- 解錠の回数と、施錠への苦情を、P7 の見直しのために月 1 回見る。計測は同意した利用者の件数だけ。

**data-model**

| 置き場所 | 項目 |
| --- | --- |
| 拡張の保存場所 | [sync-and-offline.md](sync-and-offline.md) の 4.10 節の保存先、`local_wrap`、セッションの秘密、アカウントに結びつかない設定 |
| 拡張のメモリ | 鍵、復号した一覧、`lock_deadline`、クリップボードの値のハッシュ |
| `storage.session`（止まるブラウザだけ。暗号担当の承認（CR-40）の後だけ） | `account_key`、`lock_deadline` |
| Web の IndexedDB | 未送信の列だけ |
| 項目の中身（暗号文の中） | `totp`（シード、方式、桁、秒） |

サーバーの表は追加しない。
