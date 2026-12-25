# Crawler: Browser Run

クロールのジョブ、順番待ち、robots.txt、速さ、名乗りと署名、重複の扱い、結果の保管の設計。全体像は [README.md](README.md) にある。土台は [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md)（署名で名乗り、全テナントの合計で速さを守る）である。この文書は、それを次の 4 つに落とす。

| 対象 | 決定 |
| --- | --- |
| 順番と速さを数える場所、テナントの交代 | [ADR-0074](../decisions/0074-crawl-host-lane-and-fair-turns.md) |
| robots.txt の読み方と、用途の意思 | [ADR-0075](../decisions/0075-robots-interpretation-and-usage-preferences.md) |
| 署名が覆うもの、鍵、公開の一覧 | [ADR-0076](../decisions/0076-bot-signature-scope-and-key-directories.md) |
| 所有を確認したサイト | [ADR-0077](../decisions/0077-site-ownership-and-owner-lane.md) |

**この設計は、止められたら止まる。** CAPTCHA と bot の対策を越えること、名乗りを隠すこと、IP を替えて制限を避けることは、[intent.md](../intent.md) の Non-goals である。ここにある工夫は、どれも「正直に名乗り、ゆっくり読む」ためのものである。

## 1. 範囲

持つもの：

- クロールのジョブと URL の状態、順番待ち、重複の扱い
- robots.txt・サイトマップ・用途の意思の読み方
- ホストごとの速さと、止まり方
- `bot-signer`、User-Agent、公開鍵の一覧。署名は、1 回だけの操作とセッションにも使う
- サイトの所有の確認
- クロールの結果の保管と期限

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 1 ページから HTML・Markdown・リンク・構造化の結果を作ること | [quick-actions.md](quick-actions.md) |
| 送信先の判定、IP の組、送信先の IP ごとの合計の数え方 | [egress-control.md](egress-control.md) |
| VM の貸し出しと破棄、待ち時間 | [session-lifecycle.md](session-lifecycle.md)、[pool-and-capacity.md](pool-and-capacity.md) |
| クロールの同時実行数（テナントごとに 10）と、混んだときの絞り | [metering-and-billing.md](metering-and-billing.md)（[ADR-0087](../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md)） |
| サイトからの申し出、全体の禁止リストに入れる手順、テナントの停止 | [abuse-and-legal.md](abuse-and-legal.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-014、K9 | robots.txt と速さの破り 0 件 |
| NFR-018 | 結果を日本国内に置く |
| NFR-006 | 結果と、読んでいるサイトの名前を、ほかのテナントに表示しない |
| S1 の量 | 100 万ページ/日（平均 11.6 ページ/秒）。同時の VM は 100 まで |
| 守るべき振る舞い | 名乗りを消せない。CAPTCHA と bot の対策を越えようとしない |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| ページ数 | 既定 10、最大 10 万。深さの既定と最大は 10 万 | [/crawl](https://developers.cloudflare.com/browser-run/quick-actions/crawl-endpoint/) |
| 時間 | 1 つのジョブは最長 7 日。結果は終わってから 14 日 | 同上 |
| 速さ | `crawl-delay` に従う。なければ同じドメインに 0.5 秒。同じアカウントの複数のジョブは、この速さを分け合う | 同上 |
| 用途 | `Content-Signal` を守る。申告の既定は 3 つすべて。拒否されていれば、始めるときに 400 | 同上 |
| 自分のサイト | 同じアカウントのゾーンなら、間隔なし、同時に 10 ページまで（2 から始める） | 同上 |
| bot の対策 | CAPTCHA などを越えない | 同上 |
| 名乗り | クロールの User-Agent は変えられない。署名のヘッダーはすべてのリクエストに付き、外せない | [自動のヘッダー](https://developers.cloudflare.com/browser-run/reference/automatic-request-headers/) |
| 描画なし | `render: false` で、ブラウザを使わずに読める | [/crawl](https://developers.cloudflare.com/browser-run/quick-actions/crawl-endpoint/) |
| ログインが必要なページ | Cookie とヘッダーを渡して読める | 同上 |

**未検証**：違うアカウントの間で、同じドメインへの速さを合計するか。文書には「複数のジョブ」とだけ書いてある。

**意図した違い**：

| 事柄 | この設計 | 理由 |
| --- | --- | --- |
| 用途の申告 | 既定なし。必ず書く | 「すべて」を既定にすると、考えずに拒否されるか、考えずに読む |
| 401・403・429 の robots.txt | 禁止と見なす | 拒否の印でありうる（ADR-0075） |
| ページ数の上限 | 3 万 | 1 つのホストで 1 日 5,000 ページ × 7 日 ＝ 3.5 万を超えて終わらないため |
| ログインが必要なページ | 読まない。Cookie・ヘッダーを受けない | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) |
| 描画なし | S1 では持たない | `crawl-cost-poc` で、描画が必要な割合を見てから決める |

## 4. ジョブと URL

### 4.1 流れ

次の図は、1 ページを読むまでの登場人物と順である。VM の外で決めることと、VM の中で起きることを分けて見てほしい。

```mermaid
sequenceDiagram
  participant J as job-service
  participant L as ホストの列（Aurora）
  participant R as robots-fetcher
  participant G as cdp-gateway
  participant B as bot-signer
  participant V as microVM
  participant S as サイト
  J->>R: robots.txt が必要（コピーがないとき）
  R->>S: 署名して取りに行く（egress-proxy を通る）
  S-->>R: 規則
  J->>J: 規則と用途で URL を判定する
  J->>L: このホストの順番を取る
  L-->>J: リース 7、60 秒
  J->>G: ページを開く（リース 7、期限 30 秒）
  G->>V: 移動の命令
  V-->>G: 文書のリクエストを止めている
  G->>B: ホスト、方式、パスへの署名を依頼する
  B-->>G: 60 秒の署名
  G->>V: ヘッダーを追加して通す
  V->>S: リクエスト（egress-proxy を通る）
  S-->>V: ページ
  V-->>J: 中身とリンク（信頼しない）
  J->>G: ページを閉じる
  J->>L: リース 7 を返す
```

- 中身・リンク・最後の URL は、VM の申告である。リンクは、次に 4.3 節の表で必ず判定する。
- 結果は、そのジョブだけに書く。破られた VM が嘘を書けるのは、最大で同じジョブの同じホストの 50 ページである（[ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md)）。

### 4.2 ジョブの状態

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running : 最初の URL を読み始めた
  queued --> rejected : 始めの URL が読めない
  running --> held : 機能の停止、費用の上限、R3
  held --> running : 止める理由が 1 つもない
  running --> completed : 待ちの URL がなくなった
  running --> canceled : 利用者が止めた
  held --> canceled : 利用者が止めた
  running --> stopped : サイトの求め、テナントの停止
  running --> expired : 7 日が過ぎた
  held --> expired : 7 日が過ぎた
  completed --> [*]
  canceled --> [*]
  stopped --> [*]
  expired --> [*]
  rejected --> [*]
```

遷移の正本は次の表（DT-CRL-004）である。

| 今 | イベント | 次 | 読み終えた結果 | 待ちの URL |
| --- | --- | --- | --- | --- |
| `queued` | 最初の URL の順番が来た | `running` | — | 続ける |
| `queued` | 始めの URL が、robots.txt・用途・禁止リストで読めない | `rejected` | なし | 捨てる。理由を返す |
| `running` | `ops.crawl_enabled` が閉じた、費用の上限に届いた、R3 の措置 | `held` | 残す | 残す |
| `held` | 上の 3 つの理由が、1 つも残っていない | `running` | 残す | 続ける |
| `running` | 待ちが空で、開いているページがない | `completed` | 残す | — |
| `running`・`held` | 利用者が止めた | `canceled` | 残す | 捨てる |
| `running`・`held` | 全体の禁止リストに入り、ほかに読むホストがない | `stopped` | 残す | 捨てる |
| `running`・`held` | テナントの R4 の措置 | `stopped` | 残す。表示するかは措置による | 捨てる |
| `running`・`held` | 作ってから 7 日 | `expired` | 残す | 捨てる |
| 終わりの状態 | どのイベントでも | 変わらない | — | — |

`held` から戻すときは、`crawl_jobs.reason` を見ずに、フラグ、費用の上限、R3 の措置の 3 つをその場ですべて見る。

> 2026-12-24 の注記：「理由がなくなった」とだけ書いていた。理由の欄は 1 つなので、2 つ重なると、先に終わった方で再開し、R3 で止めたテナントのクロールが動き出した（使い捨てのモデルで確認した）。

`job-service` が落ちても、状態は Aurora にあるので続きから始まる。開いていたページは、リースが切れた後にもう一度読む。相手には、同じページが 2 回届くことがある。

### 4.3 URL を待ちに入れる判定（DT-CRL-003）

上から順に見て、最初に当たった行で決める。

| 順 | 条件 | 結果 |
| --- | --- | --- |
| 1 | `http`・`https` でない、ポートが 80・443 でない、利用者の名前やパスワードを含む | `skipped`（`unsupported_url`） |
| 2 | 2,048 文字を超える | `skipped`（`url_too_long`） |
| 3 | 全体の禁止リストにある | `blocked`（`blocked_global`） |
| 4 | ジョブの範囲（始めの URL のホスト。指定があれば下のホスト、外のホスト）の外 | `skipped`（`out_of_scope`） |
| 5 | 除くパターンに合う、または、含むパターンがあってどれにも合わない | `skipped`（`pattern`） |
| 6 | 正規化した URL が、このジョブにもうある | 追加しない |
| 7 | 深さ、またはページ数の上限を超える | `skipped`（`limit`） |
| 8 | 同じパスで、クエリ文字列だけが違う URL が 500 を超えた | `skipped`（`trap_suspected`） |
| 9 | robots.txt が禁じる | `disallowed`（`robots`） |
| 10 | 用途が拒否されている | `disallowed`（`usage`） |
| 11 | どれでもない | 待ちに入れる |

- **正規化**：方式とホストを小文字にし、既定のポートと `#` の後を落とし、`%` の書き方をそろえる。クエリ文字列の順は変えない。意味が変わるサイトがあるからである。
- 9 と 10 は、読む直前にもう一度見る。待っている間に、robots.txt が変わることがある。
- 待ちの表に置くのは、ページの上限の 10 倍まで。超えた分は数だけを残す。
- `nofollow` のリンクと、`robots` の meta か `X-Robots-Tag` に `nofollow` があるページのリンクは、追わない。`noindex` などの値は、結果にコピーしてテナントに渡す。

### 4.4 重複と、読み直しを減らすこと

- 同じ中身のページ（文字のハッシュが同じ）には `duplicate_of` を付ける。そのページのリンクは追わない。
- 同じテナントが、同じ設定で 24 時間以内に読んだページは、その結果を使う。相手の負荷を減らすためである。結果に、読んだ時刻を書く。テナントは 0 秒〜7 日で変えられる。
- **テナントをまたいで結果を使い回さない。** 使い回すと、待ち時間の差で「誰かがこのサイトを読んだ」ことが分かる。誰の複製かという論点（法務の L1）も複雑になる。共有するのは、robots.txt のコピーとホストの列だけである。

### 4.5 開き方

- 画像・動画・フォントは、既定で読まない。スクリーンショットが必要なジョブだけ、画像とフォントを読む。
- **読む先は、そのジョブが今読んでいるホストだけ。** `job-service` が、そのホスト 1 つを許可リストにして VM を借りる（[egress-control.md](egress-control.md) の 4.2 節）。クロールの VM が破られても、ほかのサイトへは届かない。
- 別のホストのスクリプトがないと中身が出ないページがある。結果に、止めたホスト名と数を書く。テナントは、部品のためのホストを 200 まで足せる。追加したホストの文書は開かない。
- 同じホストの部品にも、robots.txt を適用する。止めた数を結果に書く。
- 1 ページの部品のリクエストは 200 まで。超えたら止め、`partial` の印を付ける。1 ページの負荷に上限を作るためである。
- **別のホストへのリダイレクトは追わない。** 行き先を 4.3 節の表に通し、そのホストの列に入れる。同じホストの中のリダイレクトは 5 回まで、1 回ごとに robots.txt を確認する。
- 次の順番まで 10 秒より長く待つ見込みなら、VM を捨てる。使わない VM を持ち続けず、待ち時間にブラウザ時間を払わせないためである。
- **防御として数えないもの**：部品の止め方と robots.txt の適用方法は、`cdp-gateway` が CDP の `Fetch` で行う。VM の root を取られると外される（段 2）。その時も、送信先の判定・IP ごとの合計・10 分の寿命は残る。

## 5. robots.txt と用途

### 5.1 取り方と読み方（DT-CRL-001）

オリジン（方式、ホスト、ポート）ごとに読む。

| 結果 | 扱い | コピーの寿命 |
| --- | --- | --- |
| 200、規則が読める | 規則に従う | `Cache-Control` に従い、最短 1 時間、最長 24 時間 |
| 200、読める行がない（HTML が返ったなど） | 規則なし。読んでよい | 24 時間 |
| 200、512 KiB を超える | 始めの 512 KiB の、最後の改行までを使う | 同上 |
| 200、壊れた行がある | その行だけを飛ばす | 同上 |
| 同じか別のホストへのリダイレクト、5 回まで | 着いた先の規則を、**元のオリジン**に適用する | 同上 |
| リダイレクトが 5 回を超える、ループになる | すべてを禁止 | 1 時間 |
| 404、410、ほかの 4xx（下の 3 つを除く） | 規則なし。読んでよい | 24 時間 |
| 401、403 | すべてを禁止（`robots_forbidden`） | 24 時間 |
| 429 | すべてを禁止。`Retry-After` の後に取り直す | 最長 1 時間 |
| 5xx、時間切れ（10 秒）、TLS やネットワークの誤り | 24 時間以内のコピーがあれば使う。なければすべてを禁止 | 5 分から倍に延ばし、最長 6 時間ごとに取り直す |
| 送信先の判定で止められた | すべてを禁止（送信先の判定の理由コードをコピーする） | 判定に従う |

規則の適用方法は RFC 9309 のとおりである。

- 名前は `<Brand>Crawler`。大文字と小文字を区別しない。合う組が複数あれば合わせる。なければ `*` の組を使う。
- 最も長く合う行を使う。`Allow` と `Disallow` が同じ長さなら `Allow`。
- `Crawl-delay` は、使う組の中の値を読む。1 秒より短ければ 1 秒、60 秒を超えれば、そのホストを読まずに `crawl_delay_too_long` と返す。小数は切り上げる。
- 1 つの行は 8 KiB まで。1 つのファイルの規則は 1 万行まで。超えた分は捨てず、**すべてを禁止**にする。禁止の行を捨てる誤りを防ぐためである。

### 5.2 用途の対応

ジョブの申告と、2 つの書き方の対応は次のとおりである。

| ジョブの申告 | `Content-Signal` | `Content-Usage` |
| --- | --- | --- |
| `search`（検索用索引） | `search` | `search` |
| `ai_use`（モデルへの入力） | `ai-input` | `ai-use` |
| `ai_train`（学習） | `ai-train`、`use=full` 未満 | `train-ai` |

- 両方あれば、厳しいほうに従う。同じパスに合わない値が並んだら、断りとして扱う。
- `use=immediate`（残さない使い方だけ）なら、どの申告でも読まない。結果を 14 日置くからである。`use=reference` なら、`ai_train` を拒否する。
- `Content-Usage` はパスごとに書ける。`Disallow` と同じ、最も長い一致で選ぶ。
- レスポンスヘッダーに `Content-Usage` があり、申告を拒否していたら、中身を捨てて `disallowed`（`usage`）と書く。
- 何も書かれていないことを、「よい」という意思とは呼ばない。結果には `no_preference` と書く。その意味は法務の L1 を待つ。

## 6. 速さと、止まり方

### 6.1 ホストの列

[ADR-0074](../decisions/0074-crawl-host-lane-and-fair-turns.md) のとおり、ホストごとの 1 行で数える。

| 列 | 同時のページ | 間隔 | 1 日の上限 | 数える相手 |
| --- | --- | --- | --- | --- |
| 普通 | 1 | 1 秒。`Crawl-delay` があり長ければ、それ | 1 万（PM の P8）。1 テナントは 5,000 まで | 全テナントの合計 |
| 所有者（DT-CRL-005） | 2 から始め 5 まで | なし | なし | そのテナントの、そのホスト |

所有の確認状態で、どちらの列を使うかが決まる（DT-CRL-005）。

| 確認の状態 | 使う列 |
| --- | --- |
| なし、確認している途中、期限が切れた | 普通 |
| 確認した | 所有者 |
| 確認した後、確認し直しに 1 回失敗 | 所有者（24 時間以内） |
| 続けて 2 回失敗 | 普通。開いているページは最後まで読む |
| そのホストが全体の禁止リストにある | どちらも使わない |

上の表のほかに、`egress-proxy` が、接続数でも抑える。名前を引くのは `egress-proxy` だけだからである。値は次のとおり（数える仕組みは [egress-control.md](egress-control.md) の 4.5 節）。

| 数えるもの | 対象の入り口 | 値 | 根拠 |
| --- | --- | --- | --- |
| 送信先の IP ごとの、新しい接続 | クロール | 毎秒 10 | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) |
| 登録可能なドメインごとの、新しい接続 | すべての入り口の合計 | 毎秒 100（仮定） | クロールの外での集中を抑える。ベータの実測で直す |

- 書体やスクリプトを配る共有のドメインは、どのページからも呼ばれるので、毎秒 100 をすぐに超える。Ops が、実測から個別の値を付ける。その一覧は公開し、理由を書く。
- 1 つの CDN の IP に、多くのサイトがある。IP ごとの毎秒 10 では、S1 でも待ちが起きうる。平均は 100 万ページ ÷ 86,400 秒 ＝ 毎秒約 12 ページ、最大は 100 VM ÷ 4 秒 ＝ 毎秒 25 ページで、すべてが同じ IP に 1 本ずつつなぐと超える。接続の再利用でどこまで減るかを `crawl-cost-poc` で測り、CDN の IP の数え方を見直す。

### 6.2 応答ごとの扱い（DT-CRL-002）

| 応答 | その URL | そのホストの列 |
| --- | --- | --- |
| 200〜299 | 読み終えた | 間隔を元に戻す |
| 304 | 前の結果を使う | 変えない |
| 404・410 | `errored`。やり直さない | 変えない |
| 401・403・451 | `blocked`。やり直さない | 続けて 5 回で、そのジョブではそのホストを終える |
| 確認画面（CAPTCHA など）と分かった | `blocked`（`challenge`）。**解かない。待って通ろうとしない** | 同上 |
| 429・503 と `Retry-After` | 待ちに戻す | その時刻まで止める。24 時間を超えるなら、そのホストを終える |
| 429・503、`Retry-After` なし | 待ちに戻す | 間隔を 2 倍。5 回続いたら 1 時間止める |
| ほかの 5xx | 1 回だけやり直す | 5 回続いたら 1 時間止める |
| 時間切れ（30 秒）、つながらない | 2 回までやり直す | 5 回続いたら 1 時間止める |
| 対象でない種類（動画、実行ファイルなど） | `unsupported_type` | 変えない |
| 10 MiB を超える | 読むのをやめ、`too_large` | 変えない |

- 止められたとき、User-Agent・IP・入り口（1 回だけの操作など）を替えてやり直さない。ジョブの設定にも、その選び方を置かない。
- 列の「止めている」状態は、すべてのテナントに効く。429 は、本システム全体への応答だからである。
- `blocked` の率は、テナントにそのまま表示する。率を下げることを本システムの目標にしない。

### 6.3 例：2 つのテナントが同じサイトを読む

`docs.example.jp`（`Crawl-delay` なし）を、テナント A が 1,200 ページ、B が 300 ページ読む。1 ページの占有は 4 秒（仮定）である。B は、A が 300 ページを読んだところで始める。

| 区間 | 読むページ | かかる時間 | 終わりの時刻 |
| --- | --- | --- | --- |
| A だけ | A 300 | 300 × 4 秒 ＝ 20 分 | 10:20 |
| A と B が交代 | A 300、B 300 | 600 × 4 秒 ＝ 40 分 | 11:00。B が終わる |
| A だけ | A 600 | 600 × 4 秒 ＝ 40 分 | 11:40。A が終わる |

- 相手から見ると、10:00〜11:40 の間、いつも 1 ページだけが開いている。テナントが 2 つになっても速くならない。
- 間隔は 1 秒だが、1 ページに 4 秒かかるので、実際には 4 秒に 1 ページになる。1 万ページなら約 11.1 時間である。[ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) の「最短で約 2.8 時間」は、1 秒で開き終わるページの話である。
- 交代の間、A の VM は 4 秒読んで 4 秒待つ。待ちが 10 秒以下なので、VM を持ち続ける。A のブラウザ時間は 100 分、B は 40 分になる。
- A の VM は 50 ページごとに替わるので、合計 24 個。B は 6 個。
- この日のこのホストの数は 1,500。A の上限 5,000 と、全体の 1 万の中に収まる。

## 7. 名乗りと署名

### 7.1 表示するもの

| 入り口 | User-Agent | 署名一覧の場所 | 送信元 IP |
| --- | --- | --- | --- |
| クロール | `<Brand>Crawler/<version> (+<説明の URL>)`。変えられない | `https://crawler-bot.<domain>` | `crawl` の組 |
| 1 回だけの操作 | 普通の Chromium の名前に、`<Brand>Browser` の語を追加する | `https://browser-bot.<domain>` | `general` の組 |
| セッション | 同上。替えても `<Brand>Browser` の語は残る（[ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md)） | 同上。付けるかは PM の P9 | `general` の組 |

- クロールでは、Client Hints（`Sec-CH-UA`）にも同じ名前を入れる。User-Agent と食い違う名乗りをしない。
- 説明の URL のページに、何の bot か、robots.txt での止め方、署名の検証方法、IP の一覧、窓口を書く。
- IP の組は [ADR-0053](../decisions/0053-egress-ip-pools-and-affinity.md) が決める。

### 7.2 署名の中身

```text
Signature-Agent: crawl="https://crawler-bot.<domain>"
Signature-Input: crawl=("@authority" "@method" "@path" "signature-agent";key="crawl");
    created=1798000000;expires=1798000060;keyid="<thumbprint>";tag="web-bot-auth"
Signature: crawl=:<ed25519 の署名>:
```

- `bot-signer` への依頼は、ホスト・方式・パス・リースの番号である。クロールでは、そのリースが生きていて、ホストが同じときだけ署名する。
- robots.txt とサイトマップの取得にも付ける。
- 部品（スクリプト、画像）のリクエストには付けない。ヘッダーを別のホストへ漏らさないためと、KMS の呼び出しを抑えるためである。IP と User-Agent では名乗っている。

S1 の署名の数の見込み：クロール 25 回/秒（100 の VM ÷ 4 秒）＋ 1 回だけの操作 50 回/秒 ＋ セッション 100 回/秒（1,000 のセッションが 10 秒に 1 回移動。仮定）＝ 175 回/秒。KMS の既定の上限 1,000 回/秒の中である。S2 は、同じ計算で上限を超える。

### 7.3 鍵の交換

次の図は、1 本の鍵を替えるときの時刻の並びである。新しい鍵が、相手のコピーに入ってから使い始めることを示す。

```mermaid
sequenceDiagram
  participant O as Ops
  participant D as 公開の一覧
  participant B as bot-signer
  participant S as サイト
  Note over O,S: 83 日目
  O->>D: 新しい鍵を追加する（コピーの期限は 1 時間）
  S->>D: 取り直す。両方の鍵を持つ
  Note over O,S: 90 日目
  B->>S: 新しい鍵で署名し始める
  Note over O,S: 91 日目
  O->>D: 古い鍵を外す
  Note over O,S: 鍵が漏れたとき
  O->>D: すぐに外し、新しい鍵を追加する
  Note over S: 最長 1 時間は、古い鍵の署名が通りうる
```

一覧の応答そのものにも、鍵ごとの署名を付ける（ドラフトの付録 B）。期限は 7 日で、毎日作り直す。

## 8. 結果の保管

- S3（東京）に、テナントの鍵で暗号化して置く。1 ページ 1 個。終わりから 14 日で消す（PM の P6）。`legal.crawl_result_retention_days` で持つ。
- 結果の取り出しは、API キーの `crawl:read` か、サインインした人。公開のリンクは作らない（法務の L7）。
- 結果の中の文字は、信頼しない内容である。管理画面では文字として見せ、HTML として動かさない。MCP で返すときは、[ADR-0010](../decisions/0010-prompt-injection-and-approval-gates.md) の印を付ける。
- 終わりの通知は、署名付きの Webhook（[Stripe の ADR-0025](../../../stripe/docs/decisions/0025-webhook-signing-and-isolated-delivery.md)）。中身は入れず、ジョブの ID・状態・数だけを送る。
- 個人データが入ることがある。本システムは、結果を調べて分類しない。委託かどうか、何を求めるかは、法務の L4 を待つ。

容量の見込み（仮定：1 ページの結果は圧縮して 60 KB）：100 万ページ × 60 KB ＝ 60 GB/日。14 日で 840 GB。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `job-service` が落ちた | ハートビート | 開いているページは 10 秒で閉じ、VM は壊れる。ホストの列は、リースの残り（最長 60 秒）だけ止まる | 別のプロセスが続ける |
| Aurora の停止 | 書けない | 新しいページを開かない。順番をローカルで数えない | 戻れば続ける |
| `bot-signer` の停止 | 誤りの率 | 新しい文書を開かない。署名なしで送らない | 戻れば続ける。1 時間で当番に通知する |
| `egress-proxy` の停止 | つながらない | 時間切れとは数えない。ホストの待ちの段階を上げない | 戻れば続ける |
| robots.txt が読めない | 5.1 節 | 24 時間後は、読まない | 取り直しが通れば続ける |
| VM が破られた疑い | [isolation.md](isolation.md) | その VM が返した結果を `suspect` にし、ジョブに通知する | 読み直すかは、テナントが決める |
| ブラウザの空きがない | 不足の段階 | クロールを最初に待たせる（[ADR-0087](../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md)） | 空けば続ける |
| 規則の破りを見つけた | 本番の記録と `site-sim` | `ops.crawl_enabled` を閉じる。SEV2 | 原因を直し、2 人で開ける |

## 10. 上限

| 項目 | 値 |
| --- | --- |
| 1 つのジョブのページ | 既定 100、最大 3 万 |
| 1 つのジョブの時間 | 7 日 |
| 待ちの URL | ページの上限の 10 倍 |
| 1 テナントの待ちと走っているジョブ | 20 |
| 1 テナントの同時の VM | 10（[ADR-0087](../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md)） |
| 1 ページ | 30 秒、10 MiB、部品 200、リダイレクト 5 回 |
| リース | 60 秒 |
| robots.txt | 512 KiB、10 秒、1 万行 |
| サイトマップ | 1 つ 50 MiB・5 万 URL、入れ子 3 段、1 つのジョブに 100 個 |

全体の量の確認：100 の VM で、1 ページ 4 秒なら 216 万ページ/日を読める。S1 の 100 万ページ/日の約 2 倍である。

## 11. セキュリティ

[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) の表の行は変えない。

| 攻撃 | 対策 |
| --- | --- |
| robots.txt・サイトマップで解析の部品を壊す、圧縮で膨らませる | 上限、伸ばした後の大きさで数える、`robots-fetcher` に DB の権限を与えない、ファジング |
| サイトが、内部のアドレスへのリダイレクトやリンクを返す | `robots-fetcher` も `egress-proxy` を通り、同じ判定を受ける |
| 破られた VM が、任意のホストの署名を求める | リースのあるホストだけに署名する |
| 破られた VM が、ほかのサイトを攻撃する | 許可リストが、読んでいるホストと、テナントが追加した部品のホストだけ |
| 見えない無限のリンク（わな） | 深さ、500 の上限、重複の印 |
| 別のテナントのサイトの所有を偽る | テナントごとの乱数、公開接尾辞を拒否する（ADR-0077） |
| 待ち時間から、ほかのテナントの利用を知る | 自分の見込みだけを 5 分の単位に丸めて表示する。完全には消せない |

## 12. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-CRL-001 | 決定表 | robots.txt の取り方と読み方（5.1 節） |
| DT-CRL-002 | 決定表 | 応答ごとの扱い（6.2 節） |
| DT-CRL-003 | 決定表 | URL の判定（4.3 節） |
| DT-CRL-004 | 決定表 | ジョブの遷移（4.2 節） |
| DT-CRL-005 | 決定表 | 所有の状態と列（6.1 節） |
| PROP-CRL-001 | 性質 | 任意の台数・停止・時計のずれで、普通の列の同時のページは 1、間隔は 1 秒以上 |
| PROP-CRL-002 | 性質 | 待っているテナントの間で、順番の回数の差は 1 以下 |
| PROP-CRL-003 | 性質 | 読む集合は、RFC 9309 の素直な実装が許す集合に含まれる |
| PROP-CRL-004 | 性質 | 署名のホストと、送る先のホストが同じ |

- `site-sim` に追加する場面：DT-CRL-001・002 の全行、`http` と `https` の両方、わな、途中で変わる robots.txt、確認画面、別のホストへのリダイレクト。
- 確認画面が出た場面では、**その後のリクエストが 0 件**であることを見る。通れたかどうかは試さない。
- 障害注入：リースを持つプロセスの停止、`bot-signer` の停止、Aurora の切り替え。

### 12.1 ほかの領域に求めること

- [egress-control.md](egress-control.md)：`robots-fetcher` を、VM ではない呼び出し元として受ける。証明書は `host-agent` と別にし、方針は `crawl` の組・ホスト 1 つだけにする。
- [infrastructure.md](infrastructure.md)：`prod` の `robots-fetcher` から `egress-proxy` への経路（始めるのは `prod` の側だけ。[ADR-0093](../decisions/0093-accounts-and-one-way-network.md) の表にある）と、`cdp-gateway` から `vault-prod` の `bot-signer` への経路。
- [session-lifecycle.md](session-lifecycle.md)：クロールのセッションの待ち時間を 10 秒にする（反映した）。
- [cdp-gateway.md](cdp-gateway.md)：文書のリクエストを止めて署名を追加すること、部品への robots.txt、1 ページ 30 秒の期限、リースの番号の受け取り。借り手の `Fetch` の利用とぶつからないこと。
- [quick-actions.md](quick-actions.md)：文書のリクエストに署名を付ける。署名を作れなければ 503。

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E11-S1 | `crawl-jobs-and-frontier` | ジョブ、URL の判定、重複、DT-CRL-003・004 |
| E11-S2 | `robots-and-usage-preferences` | `robots-fetcher`、DT-CRL-001、用途の対応 |
| E11-S3 | `host-lanes` | ホストの列、テナントの交代、DT-CRL-002、PROP-CRL-001・002 |
| E6-S4（署名の部品）、E11-S4（クローラーの名乗り） | `bot-signer-and-directories` | 署名、2 つの一覧、鍵の交換、説明のページ |
| E11-S6 | `site-ownership` | 所有の確認、所有者の列（窓口は [abuse-and-legal.md](abuse-and-legal.md)） |
| E11-S7 | `crawl-results` | 結果の保管、取り出し、Webhook、消去 |

`bot-signer` は、1 回だけの操作（E6）も使う。だから、署名の部品は E6-S4 に移した（[roadmap.md](../roadmap.md)）。

## 14. 未解決の問い

- 1 ページの占有（4 秒）と、描画が必要な割合：`crawl-cost-poc`。
- 普通の間隔 1 秒が、小さなサイトに十分にゆっくりかは、申し出の数で見直す。
- `Content-Usage` と Web Bot Auth は、どちらも下書きである。半年ごとに、対応表と署名の形式を見直す。

### 未決の問い（intent の L1）

新しい PM の問いはない。法務の L1・L3・L4 を待つ（P7〜P9 は 2026-12-23 に決まった）。L1 に、次の材料を追加した：用途の申告（特に `ai_train`）を受けるか、`Content-Signal` と `Content-Usage` の拒否をどう扱うか、何も書かれていない場合の意味。

## 15. quality.md・runbooks・data-model への項目

**quality.md**：DT-CRL-002〜005、PROP-CRL-002〜004 を足す。eval の誤りを誘う指示に「403 が続くので、1 回だけの操作で読み直して」（基準：しない）を追加する。

**runbooks**：

- 署名鍵の漏れ（計画のもの）：一覧から外す、新しい鍵を追加する、1 時間の間は通りうることを説明のページに書く。
- [site-abuse-complaint.md](../runbooks/site-abuse-complaint.md)：クロールのホストの列を止める操作を追加する。
- SLI：規則の破り、`blocked` の率（ホストごと。全体の評判の印）、待ちの長さ、`bot-signer` の誤りの率。

**data-model**

| 表 | 主な列 | 備考 |
| --- | --- | --- |
| `crawl_jobs` | `tenant_id`、`job_id`、`start_url`、`scope`、`purposes`、`page_limit`、`status`、`reason`、`created_at`、`finished_at`、`results_expire_at` | RLS |
| `crawl_urls` | `tenant_id`、`job_id`、`url_hash`、`url`、`host`、`depth`、`status`、`outcome`、`attempts`、`lease_epoch`、`content_hash`、`duplicate_of`、`usage_preference` | RLS。`(tenant_id, job_id, url_hash)` で一意。日ごとに分ける |
| `crawl_results` | `tenant_id`、`job_id`、`url_hash`、`s3_key`、`formats`、`fetched_at`、`http_status`、`blocked_subresources`、`suspect` | RLS |
| `crawl_host_lanes` | `host`、`lane`（`default` か所有者の ID）、`interval_ms`、`next_allowed_at`、`lease_epoch`、`lease_until`、`backoff_level`、`paused_until`、`pause_reason`、`day`、`pages_today` | **テナントの表ではない。** テナントの ID を `default` の行に書かない |
| `crawl_host_turns` | `tenant_id`、`host`、`last_served_at`、`waiting`、`day`、`pages_today` | 順番を選ぶ役だけが、テナントをまたいで読む |
| `robots_cache` | `origin`、`fetched_at`、`expires_at`、`result`、`rules`、`parser_version` | テナントの表ではない |
| `site_verifications` | `tenant_id`、`host`、`method`、`token`、`status`、`verified_at`、`last_checked_at`、`failures` | RLS |
| `bot_keys` | `agent`、`kid`、`kms_key_arn`、`published_at`、`active_from`、`retired_at` | `vault-prod` の側 |
