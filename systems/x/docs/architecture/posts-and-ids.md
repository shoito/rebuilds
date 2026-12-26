# Posts and IDs: X

投稿の書き込みの経路。検証（重み付きの文字数、URL の短縮、メンション・ハッシュタグの抜き出し）、返信とスレッド、引用、リポスト、返信の制限、リンクのカード、削除と後始末、`tid` の生成器と貸し出し、投稿状態のキャッシュ、S2 での投稿の表の分割、会話の ID を決める。

前提となる決定は、基盤と自前のコア（[ADR-0001](../decisions/0001-platform-and-stack.md)）、64 ビットの `tid`（[ADR-0002](../decisions/0002-post-ids-and-ordering.md)）、fan-out の組み合わせ（[ADR-0003](../decisions/0003-timeline-fanout-hybrid.md)）、`visible()`（[ADR-0004](../decisions/0004-single-tenant-and-visibility.md)）、outbox と Kinesis（[ADR-0005](../decisions/0005-event-log-and-outbox.md)）。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0008](../decisions/0008-post-write-path-and-idempotency.md) | 投稿の書き込みは、検証 → `tid` → 1 つの DB のトランザクション（`posts`・抜き出した要素・冪等の記録・outbox）で確定する。再送は `(author_id, client_request_id)` で同じ投稿を返す。リポストも `posts` の行で、関係の正本は `reposts` |
| [0009](../decisions/0009-post-state-tombstones-and-state-cache.md) | 削除と措置は行を消さず、状態と `state_version` を変える。投稿状態のキャッシュ（`ps:`）はバージョンの新しいものだけを書き、削除の確定の直後に書き換える。キャッシュの寿命は 45 秒で、イベントの取りこぼしがあっても 60 秒（NFR-009）の中で正本に戻る |
| [0010](../decisions/0010-post-table-partitioning-s2.md) | S2 で投稿の表を投稿の ID のハッシュで分割し、作者・会話ごとの一覧は別の索引の表（`author_posts`・`conversation_posts`）を、それぞれ作者・会話の ID で分割してイベントから作る |
| [0065](../decisions/0065-link-cards.md)（proposed） | リンクのカードは投稿ごとに 1 枚を保存し、画像は投稿に付くメディアの 1 種類として扱う。取り出しだけを egress の `worker-egress` に渡す |

## 1. 目的と範囲

- 扱う：
  - 投稿の種類（通常、返信、引用、リポスト）と、行の形式
  - 書き込みの経路、検証、冪等性、`tid` の採番
  - 文字数の数え方（`packages/text`）、URL の短縮、メンション・ハッシュタグの抜き出し
  - 返信とスレッド、会話の ID、返信の制限
  - リンクのカードを作る条件と、表示する条件
  - 削除と措置の状態、投稿状態のキャッシュ、後始末のイベント
  - `tid` の生成器の貸し出しと時計の監視（ADR-0002 の実装の細部）
  - S2 での投稿の表の分割
- 扱わない：
  - いいね・リポストの関係の表と数（[engagement-and-counters.md](engagement-and-counters.md)。この文書はリポストの `posts` の行の形式だけを書く）
  - ホームへの配布方法、プロフィールの一覧と会話の並べ方（[timeline-fanout.md](timeline-fanout.md)）
  - `visible()` の決定表の全体（[trust-and-safety.md](trust-and-safety.md)。この文書は、投稿の状態が `PostState` に何を渡すかを書く）
  - メディアのアップロードと変換（[media.md](media.md)）、短縮 URL の安全の確認（[trust-and-safety.md](trust-and-safety.md)）
  - 投稿数の上限（1 日あたり）とレート制限（[api-and-rate-limits.md](api-and-rate-limits.md)）
  - 投稿の検索用索引（[search-and-trends.md](search-and-trends.md)）

## 2. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 文字数 | 上限 280。ラテン文字・句読点・よく使う記号は 1、絵文字・CJK の文字・その他は 2。絵文字は肌の色や ZWJ の組み合わせでも 2。数える前に NFC に正規化する。URL は短縮されて 23 | [Counting characters](https://docs.x.com/fundamentals/counting-characters)（公式。2026-10-04 に確認）。重み 1 の Unicode の範囲の正確な一覧は、この文書には書かれていない（**未検証**） |
| ID | 41 ビットの時刻、10 ビットの機械、12 ビットの連番 | [ADR-0002](../decisions/0002-post-ids-and-ordering.md) |
| 鍵アカウントの投稿のリポスト | できない | **未検証**（ヘルプセンターに到達できない） |
| 返信できる人の制限 | 全員・フォローしている人・メンションした人などから選ぶ | **未検証**（同上） |

重み 1 の範囲は、公式文書の分類（ラテン文字・句読点・よく使う記号）を、この設計で Unicode の範囲に置き換えて決める（4.2 節）。本家のライブラリ `twitter-text` の設定の値はコピーしない（[ADR-0001](../decisions/0001-platform-and-stack.md)）。境界の文字で本家と数え方がずれうることは、受け入れる。

## 3. 要件（NFR との対応）

| 項目 | 目標 | NFR |
| --- | --- | --- |
| 投稿の API の応答 | p99 300ms（メディアの変換を除く）。内訳は 5.3 節 | NFR-001 |
| 確定した投稿を失わない | 確定を返した投稿は Aurora の writer にコミット済み。AZ の障害で RPO 0 | NFR-001・005 |
| 再送で重ならない | 同じ `client_request_id` の再送は、同じ投稿を返す | NFR-001 |
| 削除・措置が見えなくなるまで | 確定から全経路で p99 60 秒。この領域の受け持ちは、投稿状態のキャッシュが 45 秒以内に正本と一致すること | NFR-009 |
| 文字数 | クライアントとサーバーで同じ結果。サンプル集で不一致 0 | NFR-001（[quality.md](../quality.md) のリスク 8） |
| ID | 重なり 0。同じ生成器の中で単調に増える | NFR-005（[ADR-0002](../decisions/0002-post-ids-and-ordering.md)） |
| 瞬間的なピーク | S1 で投稿 3,000 件/秒を受ける。fan-out はキューで平準化する | NFR-001・002 |

## 4. 投稿の形

### 4.1 種類

| 種類（`kind`） | 本文 | 主な列 | タイムラインの項目の `flags` |
| --- | --- | --- | --- |
| `post` | あり | — | 0 |
| `reply` | あり | `in_reply_to_post_id`、`in_reply_to_user_id`、`conversation_id` | `REPLY` |
| `quote` | あり（空でもよい） | `quoted_post_id`。返信と引用を兼ねられる（`kind = reply` で `quoted_post_id` を持つ） | `QUOTE` |
| `repost` | なし | `repost_of_id` | `REPOST` |

- 投稿は `tid` を持つ（[ADR-0002](../decisions/0002-post-ids-and-ordering.md)）。リポストも自分の `tid` を持ち、タイムラインの項目は `(post_id = リポストの ID, author_id = リポストした人, repost_of_id = 元の ID)` になる。
- リポストのリポストは、元の投稿のリポストとして書く（`repost_of_id` は常に元の投稿）。
- **会話の ID**（`conversation_id`）は、会話のルートの投稿の ID。ルート投稿では自分の ID と同じ。返信は、返信先の `conversation_id` をコピーする。
- **スレッド**は、作者が自分の投稿へ続けた返信の列。別の列は持たず、`conversation_id` と `in_reply_to_user_id = author_id` で表す。

### 4.2 文字数（`packages/text`）

1. 本文を NFC に正規化する。保存する本文も NFC の後のもの。
2. URL を抜き出し（4.3 節）、URL の 1 つを 23 と数える。
3. 残りを書記素のまとまり（Unicode の拡張書記素クラスタ、UAX #29）ごとに数える。
   - 絵文字の書記素のまとまり（`Extended_Pictographic` を含むか、地域のフラグの組）は 2。
   - それ以外は、まとまりの各コードポイントの重みの和。重み 1 の範囲は U+0000–U+10FF、U+2000–U+200D、U+2010–U+201F、U+2032–U+2037。それ以外は 2。
   - この範囲は、公式文書の分類（ラテン文字・句読点・よく使う記号は 1）を、この設計で範囲に置き換えたもの。本家の範囲と同じかは**未検証**。
4. 合計が 280 以下なら受け付ける。上限は AppConfig の `ops.post.max_weighted_length` で持つ（既定 280）。
5. 同じ `packages/text` を Web とアプリとサーバーで使う。サンプル集（`text-examples.json`。日本語、絵文字の ZWJ、結合文字、異体字セレクター、URL の境界）を 3 者の試験で共有する。

| 例 | 数 |
| --- | --- |
| `こんにちは` | 10 |
| `hello` | 5 |
| `👍🏽`（肌の色付き） | 2 |
| `👨‍👩‍👧`（ZWJ） | 2 |
| `https://example.com/very/long/path` | 23 |
| 全角の 140 文字 | 280（上限） |

### 4.3 抜き出し

抜き出しは `packages/text` の 1 つの関数で行い、位置はコードポイントの数で持つ（UTF-16 の位置にしない。API の利用者の言語によらないため）。

| 要素 | 規則 | 保存 |
| --- | --- | --- |
| URL | `http://`・`https://` で始まるもの、または既知の TLD を持つドメインの形。末尾の句読点（`。`・`、`・`)` など）は含めない | `post_urls(post_id, position, short_code, expanded_url)`。本文には元の URL を保存し、表示で短縮の URL を出す |
| メンション | `@` か全角の `＠` の後に `[A-Za-z0-9_]{1,15}`。直前が英数字なら認めない（メールアドレスを除く） | `post_mentions(post_id, user_id, position)`。ハンドルを書き込みの時に利用者の ID に解決する。解決できないものは保存しない |
| ハッシュタグ | `#` か全角の `＃` の後に、文字（Unicode の L）・結合文字（M）・数字（N）・`_`・`ー`・`・` が 1 文字以上続き、数字だけではないもの | `post_hashtags(post_id, tag_norm, position)`。`tag_norm` は NFKC の後に小文字にしたもの |

- 1 件の投稿で解決するメンションは 50 件まで。超えた分は本文に残るが、`post_mentions` に入れない（通知の殺到の入口を狭める）。値は `ops.post.max_resolved_mentions`。
- 返信の時に、返信先の作者と、返信先が持つメンションを、本文の先頭に自動で入れない（本家の現在の画面の形は**未検証**）。返信先の作者は `in_reply_to_user_id` で持ち、通知もそれで送る。

### 4.4 URL の短縮

- 短縮の URL は `https://<brand>.<short-tld>/<code>`。`code` は短縮の行の `tid` を base62 にしたもの（11 文字以下）。
- 同じ投稿の同じ URL は同じ `code`。投稿をまたいでは使い回さない（クリックの計測と、措置での無効化を投稿ごとに行うため）。
- リンクの安全の確認（既知の悪いドメイン、フィッシング）は T&S が非同期に行い、`short_links.safety_state` を書く（[trust-and-safety.md](trust-and-safety.md)）。転送の時に `blocked` なら警告の画面を出す。判定が `safe` なら、リンクのカードを作る仕事を入れる（4.7 節）。
- 転送の処理は App API の外の小さな入口で行い、`visible()` で元の投稿を確認しない（URL は投稿の外でも共有されるため）。投稿が削除・措置されたら、その投稿の短縮の行を `disabled` にする（後始末、7.3 節）。

### 4.5 返信の制限

作者は投稿ごとに `reply_policy` を選ぶ。会話のルートの投稿設定が会話の全体に効く。

| `reply_policy` | 返信できる人 |
| --- | --- |
| `everyone`（既定） | 全員（ブロックの関係を除く） |
| `following` | ルート投稿の作者と、作者がフォローしている人と、ルート投稿でメンションされた人 |
| `mentioned` | ルート投稿の作者と、ルート投稿でメンションされた人 |

決定表（spec の `DT-POST-001` の元）：

| # | 返信する人はルートの作者 | ブロックの関係（どちらかの向き） | ルートの `reply_policy` | 作者がフォローしている | ルートでメンションされた | 結果 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | はい | — | — | — | — | 許す |
| 2 | いいえ | あり | — | — | — | 拒否（`reply_not_allowed`、存在を明かさない文言） |
| 3 | いいえ | なし | `everyone` | — | — | 許す |
| 4 | いいえ | なし | `following` | はい | — | 許す |
| 5 | いいえ | なし | `following` | いいえ | はい | 許す |
| 6 | いいえ | なし | `following` | いいえ | いいえ | 拒否 |
| 7 | いいえ | なし | `mentioned` | — | はい | 許す |
| 8 | いいえ | なし | `mentioned` | — | いいえ | 拒否 |
| 9 | いいえ | なし | — | — | — | ルート投稿が見えない（`visible()` が `hide`）なら、上の行より先に拒否（`not_found`） |

- 「フォローしている」は、書き込みの時の `following` の主キーで引く（キャッシュを使わない）。
- 制限は書き込みの時に判定する。後から作者がフォローを外しても、すでにある返信は消さない。

### 4.6 引用とリポストの規則

| 対象 | リポスト | 引用 |
| --- | --- | --- |
| 公開の投稿 | できる | できる |
| 鍵アカウントの投稿 | できない（本人も含む。承認したフォロワーの外に広がるため） | 書ける。引用の中の元の投稿は、閲覧者ごとに `visible()` で判定し、見えない人には「この投稿は表示できません」を出す |
| 削除・措置された投稿、見えない投稿 | できない（`not_found`） | できない（`not_found`） |
| ブロックの関係にある作者の投稿 | できない | できない |

- 同じ人が同じ投稿を 2 回リポストできない。正本は `reposts(post_id, user_id)` の主キー（[engagement-and-counters.md](engagement-and-counters.md)）。リポストの取り消しは、`reposts` の行を消し、リポストの `posts` の行を `deleted` にする。

### 4.7 リンクのカード

投稿に URL があれば、リンク先の題名・説明・画像を、カードとして表示する（[ADR-0065](../decisions/0065-link-cards.md)）。投稿の書き込みは、カードを待たない。カードは数秒後にできる。先に投稿を表示した画面には、次に読み直した時に出る。

- カードは 1 件の投稿に 1 枚で、本文の最初の URL から作る。画像・GIF・動画を付けた投稿には作らない。
- DM のカードはサーバーで作らない（[ADR-0037](../decisions/0037-dm-e2ee-readiness.md)）。
- カードには、投稿に書かれた URL のホスト名を必ず表示する。転送をたどった先のホスト名は使わない。利用者が開いた時の行き先と、同じとは限らないためである。

**カードの条件**（spec の `DT-POST-003` の元）。1 つでも満たさなければ、作らないし、表示しない。

| 条件 | 取り出す直前 | 表示するたび |
| --- | --- | --- |
| 投稿が見える（削除・措置がない） | 確認する | 確認する（閲覧者ごとの `visible()`） |
| 作者が鍵アカウントではない | 確認する | 確認する（`as:`） |
| リンクの判定が `safe` で、短縮の行が `disabled` ではない | 確認する | 確認する（`lc:` を作る時。45 秒ごと） |
| ホスト名が `policy.link_cards.denied_domains` にない | 確認する | 同上 |
| `ops.link_cards.enabled` が有効 | 確認する | 同上 |

- 取り出す直前の確認は、writer で行う。判定を書いた直後は、reader がまだ古いことがある。
- 取り出しの間に条件が変わっても、表示するたびの確認で、カードは出なくなる。
- 止めていた間の投稿や、鍵アカウントだった間の投稿には、後からカードを作らない。

```mermaid
sequenceDiagram
    autonumber
    participant T as ts-stream
    participant W as link-card-worker
    participant E as worker-egress
    participant S as リンク先
    participant DB as Aurora writer
    participant M as media-worker
    T->>DB: safety_state を safe にする
    T->>W: SQS link-cards に post_id を入れる
    W->>DB: カードの条件を確認する
    W->>E: URL を渡す（同期）
    E->>S: ページと画像を取り出す
    E-->>W: 題名, 説明, 画像
    W->>DB: link_cards と media の行を書く
    W->>M: 画像を S3 に置き, SQS media-jobs に入れる
    M->>M: 照合と変換
    M->>DB: 画像を attached にする
```

- `ts-stream` は、仕事を入れた後に、読み終わりの位置を進める。間で止まると同じ仕事が 2 回入ることがあるが、`link_cards` の主キーが `post_id` なので、カードは 1 枚しかできない。
- 仕事をやり直した時に `link_cards` の行があれば、取り直さず、画像の処理の仕事だけを入れ直す。途中で止まった時の最悪の場合は、画像のないカードが残ることである。
- 画像の処理が終わるまでは、画像のないカードを表示する。画像の扱いは [media.md](media.md) の 4.4 節に、`worker-egress` の役割と上限は [infrastructure.md](infrastructure.md) の 2.4 節に書く。
- カードができた時に、`lc:` は書き換えない。それまでの「カードなし」が切れるまで、最長 45 秒は表示されないことがある。

**結果の扱い**

| 起きたこと | 扱い |
| --- | --- |
| リンク先の失敗（エラー、時間切れ、題名がない、宛先の検査で拒否） | カードを作らない。結果を `lu:` に置き、24 時間は取り直さない |
| `worker-egress` の呼び出しが拒否された（`egress_refused`） | `link-card-worker` は、仕事の受け取りを 1 分止める。1 分たったら 1 件だけ試し、通ったら元に戻す |
| `worker-egress` から応答がない（`egress_no_answer`） | 1 分後に入れ直す。3 回続いたら、カードを作らずに終える |
| 仕事を最初に入れてから 1 時間たった | カードを作らずに終える。古い投稿のために、新しい投稿のカードを待たせない |

- 仕事を入れ直す時は、遅延を付けた新しい仕事を入れてから、元の仕事を消す。最初に入れた時刻と回数は、仕事に書いておく。

**同じ URL と同じホスト**

- 取り出しの結果を、Valkey の `lu:{url_hash}` に 24 時間置く。同じ URL の投稿には、この結果からカードを作る。画像は元のファイルをコピーし、投稿ごとに別のメディアにする。元の投稿が削除された時などでコピーできなければ、画像のないカードにする。
- 同時に取り出すのは、同じ URL なら 1 件、同じホストなら 2 件までにする。超えた仕事は 10 秒後に入れ直す。Valkey が使えない間は、取り出しを始めない。
- 取り出しでは専用の User-Agent を名乗り、投稿者と閲覧者の情報を送らない。画像は本システムの CDN から配信するので、閲覧者の IP アドレスはリンク先に渡らない。
- リンク先の持ち主からカードをやめるよう求められたら、ホスト名を `policy.link_cards.denied_domains` に追加する。新しいカードを作らなくなり、今あるカードも表示しなくなる。求めの受け方と、著作権の扱いは法務の L6 の確認待ちである。

**安全の判定が変わった時**

- T&S が `safety_state` を `warn` か `blocked` に変えたら、確定の直後に、`lc:{post_id}` を「カードなし」で上書きする。書けなくても、45 秒の寿命で切れる。
- 読み出しの経路は、キーがない時だけ `lc:` を書く（`SET NX`）。遅れた reader から読んだ古い判定で、「カードなし」を上書きしないためである。

## 5. 書き込みの経路

### 5.1 流れ

```mermaid
sequenceDiagram
    autonumber
    participant C as クライアント
    participant API as App API / Public API
    participant P as Post
    participant V as Valkey
    participant DB as Aurora writer
    participant R as Relay
    participant K as Kinesis posts
    C->>API: POST /posts 本文, media_ids, reply_to, quote_of, client_request_id
    API->>P: 認証済みの利用者とリクエスト
    P->>DB: 冪等の記録を引く author_id, client_request_id
    alt 記録がある
        DB-->>P: 既存の post_id
        P-->>C: 200 既存の投稿
    else 記録がない
        P->>P: 文字数, 抜き出し, メディアの所有と状態, 返信の制限, 引用の可否
        P->>P: tid を振る
        P->>DB: BEGIN posts, post_mentions, post_hashtags, post_urls, post_media, post_requests, outbox COMMIT
        DB-->>P: 確定
        P->>V: ps:post_id をバージョン付きで書く
        P-->>C: 201 投稿
        R->>DB: outbox を seq の順に読む
        R->>K: PutRecords 鍵は author_id
    end
```

- 返信・引用のときは、同じトランザクションで、返信先・引用先の数のためのイベント（`reply.added`・`quote.added`）を `engagement` の流れへ書く（[engagement-and-counters.md](engagement-and-counters.md) の 4.1 節）。
- 冪等の記録（`post_requests`）は、投稿の行と同じトランザクションで書く。同じ `client_request_id` で同時に 2 つのリクエストが来たら、主キーの重複で後の方が失敗し、既存の行を読み直して返す。保持は 24 時間。
- クライアントは、送信前に `client_request_id`（UUIDv7）を作って下書きと一緒に持ち、応答を受けるまで同じ値で再送する。
- `posts` の流れのイベントは `post.created`（本文を含まない。ID・作者・種類・返信先・引用先・リポスト元・会話の ID・メンションした利用者の ID・ハッシュタグ・言語・`state_version`）。本文が必要なコンシューマー（検索、T&S）は、イベントの後に正本を読む。イベントログに本文を流さないことで、削除後にイベントログ（7 日）とデータレイクに本文が残る量を減らす（保持は法務の L8）。

### 5.2 検証の順序

安い検査から順に行い、最初に失敗したもので返す。

| 順 | 検査 | 失敗の応答 |
| --- | --- | --- |
| 1 | 利用者の状態（凍結、読み取り専用制限） | `403 account_restricted` |
| 2 | レート制限（[api-and-rate-limits.md](api-and-rate-limits.md)） | `429` |
| 3 | 本文の形式（空でないか、メディアか引用がある。制御文字を除く） | `400 invalid_text` |
| 4 | 重み付きの文字数 | `400 text_too_long` |
| 5 | メディアの数と組み合わせ（画像 4 枚まで、GIF・動画は 1 つで画像と混ぜない）、所有者、変換の済み | `400 invalid_media` |
| 6 | 返信先・引用先の存在と `visible()`、返信の制限、引用の可否 | `404 not_found`・`403 reply_not_allowed` |
| 7 | T&S の同期の規則（重複の連投、既知の悪い URL。予算 20ms、超えたら通して非同期の判定に回す） | `403 post_rejected`（理由コード） |

### 5.3 遅延予算（NFR-001：p99 300ms）

| 区間 | 予算（p99） |
| --- | --- |
| 入口（認証、レート制限） | 40ms |
| 冪等の記録の確認 | 15ms |
| 検証（文字数・抜き出し・メディア・返信先の確認） | 60ms |
| T&S の同期の規則 | 20ms |
| DB のトランザクション（writer、同期のレプリケーション） | 80ms |
| 状態のキャッシュの書き込み、応答の組み立て | 25ms |
| 余裕 | 60ms |

### 5.4 状態

```mermaid
stateDiagram-v2
    [*] --> active: 確定
    active --> deleted: 作者が削除
    active --> restricted: T&S の措置 表示の制限 年齢 地域
    restricted --> active: 措置の取り消し 異議の認容
    active --> removed: T&S の措置 削除
    restricted --> removed: T&S の措置 削除
    removed --> active: 措置の取り消し
    restricted --> deleted: 作者が削除
    deleted --> purged: 保持期間の後のジョブ
    removed --> purged: 保持期間の後のジョブ
    purged --> [*]
```

- `posts.state` は `active`・`deleted`・`purged`。措置は `moderation_actions` が正本で、`posts` には効いている措置の要約（`mod_flags` のビット：`LABEL`・`REDUCE`・`REMOVED`・`AGE_GATED`・`GEO_WITHHELD`・`UNDER_REVIEW`・`NO_ENGAGE`・`MEDIA_REMOVED`、地域の一覧は `mod_geo`。[data-model.md](data-model.md) の 3.5 節）をコピーする（[trust-and-safety.md](trust-and-safety.md)）。図の `restricted` は `LABEL`・`REDUCE` などの制限、`removed` は `REMOVED` を表す。
- 状態が変わるたびに `state_version` を 1 つ上げる。`state_version` は投稿状態のキャッシュのバージョンになる（6 節）。
- `deleted` は作者が戻せない。`removed` は異議で戻りうる。
- `purged` は、本文・抜き出し・メディアの参照を消し、行の骨（ID・作者・状態）だけを残す。保持期間は法務の L8 の後に決める。開示請求のための保全（L2）がかかった投稿は、保全が解けるまで `purged` にしない。

## 6. 投稿状態のキャッシュ（`ps:`）

`visible()` は、読み出しのたびに `PostState` を要する（[ADR-0004](../decisions/0004-single-tenant-and-visibility.md)）。タイムラインの 1 ページで数十〜数百件を引くので、Aurora を毎回引かない。

| 鍵 | 中身 | 寿命 |
| --- | --- | --- |
| `ps:{post_id}` | `PostState`（作者、作者の鍵の状態、`state`、`mod_flags`、センシティブフラグ、返信の制限、`kind`、`repost_of_id`・`quoted_post_id`）と `state_version` | 45 秒 |
| `pb:{post_id}` | 表示の本体（本文、抜き出し、メディアの参照、作成時刻） | 1 時間。状態の判定に使わない |
| `lc:{post_id}` | リンクのカード（題名、説明、ホスト名、画像の参照）。カードがなければ「カードなし」の値を置く。URL のない投稿には置かない | 45 秒 |

- **バージョンの新しいものだけを書く。** 書き込みは Valkey Functions の `ps_put(key, version, value, ttl)` で行い、現在のバージョン以上のときだけ書く。Aurora の reader から読んだ古い状態が、削除後の状態を上書きしない。
- **削除・措置の確定の直後に、新しい状態を書く**（消すのではなく `deleted` の状態を書く）。書けなかったら（Valkey の障害）、`posts` の流れのコンシューマー（状態のキャッシュの更新役）がイベントから書く。それも遅れたら、45 秒の寿命で切れ、次の読み出しで正本から入る。
- 鍵アカウントへの切り替え・解除は、作者の状態のキャッシュ（`as:{user_id}`、寿命 45 秒、同じバージョンの規則）で持ち、`PostState` を組み立てるときに合わせる。作者の投稿を 1 件ずつ書き換えない。
- 寿命の 45 秒は、イベントの経路がすべて止まっても NFR-009 の 60 秒に収めるための上限。読み出しの抜き取りの監査（[quality.md](../quality.md) の 4.2 節）で、キャッシュが正本より古かった件数を数える。
- 正本を引くとき（キャッシュがない）は reader から読む。reader の遅れで古い状態を読んでも、バージョンの比較で新しいキャッシュを壊さない。削除の直後に、キャッシュがなく、reader が遅れている場合は、削除前の状態が最大で reader の遅れ（p99 1 秒未満を想定）だけ見える。これは NFR-009 の 60 秒以内に入る。

## 7. 削除と後始末

### 7.1 作者の削除

```mermaid
sequenceDiagram
    autonumber
    participant C as クライアント
    participant P as Post
    participant DB as Aurora writer
    participant V as Valkey
    participant K as Kinesis posts
    participant W as コンシューマー
    C->>P: DELETE /posts/id
    P->>DB: BEGIN state を deleted, state_version を上げる, outbox に post.deleted COMMIT
    P->>V: ps_put 新しいバージョンで deleted
    P-->>C: 204
    K-->>W: post.deleted
    W->>W: 状態のキャッシュの更新, 作者の最近の投稿から除く, 検索用の索引, 通知, カウンター, メディア, 短縮 URL
```

- 自分の投稿だけを消せる。リポストの取り消しは [engagement-and-counters.md](engagement-and-counters.md) の経路。
- 削除は冪等。`deleted` の投稿をもう一度消しても `204` を返し、イベントを出さない。

### 7.2 消えたものの表示方法

| 場面 | 表示方法 |
| --- | --- |
| 投稿の URL を直接開く | `404`（削除）。措置の場合は措置の種類の表示（[trust-and-safety.md](trust-and-safety.md)） |
| 会話の中の削除された投稿 | 「この投稿は削除されました」の枠を残し、子の返信は表示する（子の返信の作者の資産のため） |
| 引用の中の削除された投稿 | 「この投稿は表示できません」 |
| 削除された投稿のリポスト | 出さない（`visible()` がリポストの元の状態を見て `hide`） |

- `visible()` に渡す `PostState` は、リポストのときは元の投稿状態も持つ（`original: PostState`）。元が `hide` なら、リポストも `hide`。

### 7.3 後始末（正しさの条件ではない）

正しさは読み出しの `visible()` が持つ。後始末は、キャッシュと索引の量を減らすためと、外に残る経路（CDN、プッシュ）を止めるために行う。

| コンシューマー | 扱い | 文書 |
| --- | --- | --- |
| 状態のキャッシュの更新役 | `ps:` を新しいバージョンで書く | この文書の 6 節 |
| Timeline | 作者の最近の投稿（`ar:`）から除く。ホームのキャッシュからは、読み出しの時の詰め直しで除く | [timeline-fanout.md](timeline-fanout.md) |
| Search Indexer | 索引の文書に削除マーカーを入れ、後で消す | [search-and-trends.md](search-and-trends.md) |
| Notification | 削除された投稿に関わる未送信のプッシュを取り消し、通知の行を隠す | [notifications.md](notifications.md) |
| Counter Aggregator | 返信・引用の数を減らす（返信先・引用先の数） | [engagement-and-counters.md](engagement-and-counters.md) |
| Media | 他の投稿から参照されていなければ配信を止める。リンクのカードの画像も同じ | [media.md](media.md) |
| 短縮 URL | その投稿の `short_links` を `disabled` にする | 4.4 節 |

## 8. `tid` の生成器（ADR-0002 の実装）

### 8.1 貸し出し

```mermaid
sequenceDiagram
    autonumber
    participant T as Post のタスク
    participant DB as Aurora writer
    T->>DB: 期限の切れた番号を 1 つ取る FOR UPDATE SKIP LOCKED, region が自分のもの
    DB-->>T: generator_id, not_before = 前の持ち主の expires_at
    T->>T: not_before まで待ってから振り始める
    loop 20 秒ごと
        T->>DB: expires_at を now + 60 秒に延ばす holder が自分のときだけ
    end
    Note over T: 延ばせないまま expires_at の 5 秒前になったら振るのを止める
    T->>DB: 停止時に expires_at を now にして返す
```

- `tid_generator_leases(generator_id, region, holder, lease_epoch, expires_at)`。`generator_id` は東京 0〜511、大阪 512〜1023（ADR-0002）。`CHECK` で `region` と範囲の組を強制する。
- 取得は 1 回の SQL で行う：`expires_at < now()` の行のうち 1 つを `FOR UPDATE SKIP LOCKED` で取り、`holder`・`lease_epoch + 1`・`expires_at = now() + 60s` を書く。返り値の前の `expires_at` を `not_before` にする。
- DB の時刻（`now()`）で期限を決め、タスクの時計と比べるときは、取得の往復の時間を引いた控えめの値を使う。
- 1 つのタスクは 1 つの番号を持つ。投稿のサービスのほか、Accounts（利用者）、DM（メッセージ）、Media（メディア）、Engagement（リポスト）、短縮 URL も同じライブラリで番号を借りる。S1 の想定は、全体で 150 前後（リージョンの上限 512 の 3 割）。7 割を超えたらアラートにする。

### 8.2 時計

- 時刻は Amazon Time Sync Service に合わせた OS の時計。Fargate のタスクのメタデータが時計の誤差の上限と同期の状態を返すかは**未検証**（E1 の `tid-generator` で確認する）。返すなら、同期していない状態か、誤差の上限が 100ms を超えたら振るのを止める。
- 前の ID のミリ秒より時計が戻ったら、5ms までは待ち、それより大きければ `503 id_unavailable` で失敗させ、アラートを出す（ADR-0002）。投稿の API は、クライアントの再送（同じ `client_request_id`）で回復する。
- 連番が 4,096 に達したら次のミリ秒まで待つ。

### 8.3 失敗と回復

| 失敗 | 起きること | 回復 |
| --- | --- | --- |
| 貸し出しの延長ができない（DB の切り替え） | 期限の 5 秒前に振るのを止め、投稿が `503` | DB が戻れば同じ番号を延ばすか、取り直す。Aurora の切り替え（目標 60 秒以内）の間、投稿は止まる（NFR-005 の書き込みの停止の範囲） |
| 番号が尽きた（タスクが多すぎる） | 新しいタスクが起動時に番号を取れない | タスクを起動の失敗にし、アラート。1 タスクで複数の番号を持つか、配分の見直しの ADR を書く（ADR-0002） |
| 時計の大きな戻り | そのタスクが振らない | タスクを入れ替える。続くなら Time Sync の状態を調べる |
| 主キーの重複（起きてはいけない） | 投稿の確定が失敗 | アラート（SEV2）。貸し出しの表と、そのタスクの時計の記録を調べる |

## 9. S2 の分割（ADR-0010）

S1 は Aurora の 1 クラスタで、`posts` を `id` の範囲で月ごとのパーティションに分ける（`tid` は時刻の順なので、月の初めの時刻から境界の ID を計算できる）。古いパーティションの保守と、保持期間のジョブを軽くするため。

S2 では次の形にする。

```mermaid
flowchart LR
    W[Post の書き込み] -->|post_id のハッシュ| PS[(posts の分割 1..N)]
    PS -->|outbox| K[Kinesis posts]
    K --> AI[索引の作成役]
    AI -->|author_id のハッシュ| AP[(author_posts の分割)]
    AI -->|conversation_id のハッシュ| CP[(conversation_posts の分割)]
    R1[ID での読み出し] --> PS
    R2[作者の一覧 キャッシュの作り直し] --> AP
    R3[会話の表示] --> CP
```

- `posts` は投稿の ID のハッシュで分割する。1 件の読み出し（状態のキャッシュの元、埋め込み、API）は 1 つの分割で済む。
- `author_posts(author_id, post_id, kind)`・`conversation_posts(conversation_id, post_id, in_reply_to_post_id, author_id)` は、イベントから冪等に作る（主キーで重複を落とす）。遅れは p99 5 秒を目標にし、読み出し側では、作者の最近の投稿のキャッシュ（`ar:`）が新しい部分を補う（[timeline-fanout.md](timeline-fanout.md)）。
- S1 の計測で「作者の一覧の読み出し（キャッシュの作り直し、プロフィール）」が全体の読み出しの 2 割を超えるなどの理由で、作者のハッシュで `posts` を分けるほうがよいと分かったら、この ADR を見直す。

## 10. 障害と振る舞い

| 障害 | 起きること | 検知 | 回復 |
| --- | --- | --- | --- |
| Aurora の writer の切り替え | 投稿が失敗する（最大 60 秒） | API のエラー率 | クライアントが同じ `client_request_id` で再送する |
| Valkey の障害 | 状態のキャッシュが読めない・書けない | Valkey の接続のエラー | 状態は Aurora の reader から読む（読み出しの経路で 1 回の束ねた問い合わせ）。削除後の書き込みが失敗したら、イベントの経路と 45 秒の寿命で戻る |
| Relay の停止 | イベントが流れない。投稿は確定するが、ホームに届かない | outbox の最も古い行の年齢 | 待機の Relay が引き継ぐ。NFR-002 の外れとして数える |
| T&S の同期の規則の遅れ | 予算の 20ms を超える | 規則の遅延 | 通して非同期の判定に回す（投稿を止めない） |
| メンションの解決の失敗（利用者の表が遅い） | 投稿が遅れる | 区間の遅延 | 解決できない分は抜き出しに入れず、イベントの後に解決し直す（`post_mentions` を後から追加する。通知はその時に出る） |
| `worker-egress` の停止、大阪への切り替えで仕事を失う | その間の投稿にカードが付かない。投稿の表示は変わらない | `egress_*` の割合、仕事の最古の年齢 | 後からカードを作り直さない |

## 11. 上限

| 項目 | 値 | 持つ場所 |
| --- | --- | --- |
| 重み付きの文字数 | 280 | `ops.post.max_weighted_length` |
| 本文のバイト数（NFC の後、UTF-8） | 4,096 バイト（重み 280 の最悪の場合を超える余裕） | コード（形の上限） |
| 解決するメンション | 50 | `ops.post.max_resolved_mentions` |
| ハッシュタグ | 抜き出しは 30 まで | `ops.post.max_hashtags` |
| URL | 10 まで | `ops.post.max_urls` |
| リンクのカードの文字 | 題名 200、説明 300、サイト名 100 文字まで。超えた分は切る | コード（形の上限） |
| メディア | 画像 4 枚、または GIF 1、動画 1 | [media.md](media.md) |
| 冪等の記録の保持 | 24 時間 | 保持期間のジョブ |
| 1 日の投稿数 | [api-and-rate-limits.md](api-and-rate-limits.md) で決める | — |
| 生成器の番号 | リージョンごとに 512 | ADR-0002 |

## 12. data-model への項目

列・鍵・索引の正本は [data-model/posts.md](data-model/posts.md)にある。下の表は、この領域が求めた項目の要点である。

| 表・store | 列・鍵 | 備考 |
| --- | --- | --- |
| `posts` | `id bigint PK`（`tid`）、`author_id bigint`、`kind`、`text`（NFC）、`lang`、`in_reply_to_post_id`、`in_reply_to_user_id`、`conversation_id`、`quoted_post_id`、`repost_of_id`、`reply_policy`、`sensitive`、`has_media`、`region_code`（作成時に決めた地方。[search-and-trends.md](search-and-trends.md) の 9.2 節。L4 の確認待ち）、`state`、`mod_flags`、`mod_geo`、`state_version bigint`、`created_at`、`deleted_at`、`purged_at` | 公開の表（RLS なし）。S1 は `id` の範囲で月ごとのパーティション。索引：`(author_id, id DESC)`、`(author_id, id DESC) WHERE has_media`、`(conversation_id, id)`、`(in_reply_to_post_id, id)`、`(in_reply_to_post_id, author_id)`、`(quoted_post_id, id)`（[timeline-fanout.md](timeline-fanout.md) の 13 節） |
| `post_requests` | `(author_id, client_request_id) PK`、`post_id`、`state`（S2 の `reserved`）、`created_at` | 冪等の記録。24 時間。投稿者だけが使うが、書き込みの経路の内部の表なので RLS の対象にしない（API に出さない） |
| `post_mentions` | `(post_id, user_id) PK`、`position` | 索引 `(user_id, post_id DESC)`（メンションの一覧） |
| `post_hashtags` | `(post_id, tag_norm) PK`、`position` | 検索とトレンドはイベントから作る |
| `post_urls` | `(post_id, position) PK`、`short_code`、`expanded_url` | |
| `short_links` | `code PK`、`link_id`（`tid`）、`post_id`、`url`、`safety_state`、`disabled_at` | |
| `post_media` | `(post_id, media_id) PK`、`ord` | メディアの行は [media.md](media.md) |
| `link_cards` | `post_id PK`、`short_code`、`title`、`description`、`site_name`、`image_media_id`、`fetched_at` | 4.7 節 |
| `drafts` | `(owner_id, id) PK`（UUIDv7）、`text`、`media_ids`、`reply_to`、`quote_of`、`updated_at` | 本人だけの表（FORCE RLS）。[clients.md](clients.md) の 6.2 節 |
| `post_origin_logs` | `(post_id, ip_ct, port_ct, created_at)` | 開示に使うログ。形と鍵は [security.md](security.md) の 5.3 節。Post は書くだけ |
| `tid_generator_leases` | `generator_id smallint PK`、`region`、`holder`、`lease_epoch`、`expires_at` | `CHECK (region, generator_id の範囲)` |
| `author_posts`・`conversation_posts`（S2） | 9 節 | イベントから作る索引の表 |
| outbox のイベント | `posts` の流れ：`post.created`・`post.deleted`・`post.state_changed`（措置の反映） | 鍵は `author_id`（[ADR-0005](../decisions/0005-event-log-and-outbox.md)） |
| outbox のイベント（数） | `engagement` の流れ：返信・引用のとき `reply.added`・`quote.added`、削除と `removed` の措置で `reply.removed`・`quote.removed` | 鍵は返信先・引用先の `"{post_id}:{sub}"`（[engagement-and-counters.md](engagement-and-counters.md) の 4.1 節）。同じトランザクションで書く |
| Valkey `ps:{post_id}`・`as:{user_id}` | `PostState`・作者の状態とバージョン、寿命 45 秒 | 6 節 |
| Valkey `pb:{post_id}` | 表示の本体、寿命 1 時間 | |
| Valkey `lc:{post_id}`・`lu:{url_hash}` | リンクのカード（寿命 45 秒）、取り出しの結果（24 時間） | 4.7 節 |

## 13. テストと性質

### 13.1 性質

- **PROP-TID-001（重ならない）**：任意の生成器の数・貸し出しの交代・延長の失敗・時計の揺れ（戻りを含む）の列で、振った ID は全体で重ならず、同じ生成器の中で単調に増える（ADR-0002 の Confirmation）。
- **PROP-TID-002（時刻の順の近さ）**：時計のずれが ε 以内の生成器の間で、時刻 t1 < t2 − ε に振った ID は `id1 < id2`。
- **PROP-POST-001（冪等）**：同じ `(author_id, client_request_id)` のリクエストを何回、どの順で送っても、確定する投稿は 1 件で、すべての成功の応答が同じ ID を返す。
- **PROP-POST-002（確定とイベント）**：`post.created` が流れた投稿は確定しており、確定した投稿は必ず `post.created` が流れる（途中の失敗の注入を含む）。
- **PROP-POST-003（状態のキャッシュの単調）**：任意の書き込み・正本からの読み込み（遅れた reader を含む）・イベントの再送の列で、`ps:` のバージョンは減らない。最後のイベントから 45 秒後には、キャッシュは正本の状態と一致する。
- **PROP-POST-004（文字数の一致）**：任意の Unicode の列で、Web・アプリ・サーバーの `weightedLength` が同じ。NFC の正規化の前後で、正規化後の値が使われる。
- **PROP-POST-005（会話）**：任意の返信のツリーで、すべての投稿の `conversation_id` はルートの ID と等しい。
- **PROP-POST-006（リンクのカード）**：投稿の削除・措置、鍵アカウントへの切り替え、リンクの判定の変更をどの順に並べても、最後の変更から 60 秒たった後の応答に、4.7 節の条件を満たさないカードは含まれない。`lc:` の書き込みが失敗しても同じ。

### 13.2 表駆動・例示

- `DT-POST-001`：4.5 節の返信の制限の全行。
- `DT-POST-002`：4.6 節の引用・リポストの可否の全行。
- `DT-POST-003`：4.7 節のカードの条件の全行。取り出す直前と、表示する時の両方。
- 文字数のサンプル集：4.2 節の表と、日本語・絵文字・URL の境界の例（[quality.md](../quality.md) のリスク 8）。

### 13.3 結合・負荷

- 投稿のトランザクションの途中で失敗させ、`posts`・抜き出し・outbox のどれも残らない。
- 削除後、`ps:` の書き込みを失敗させ、Relay を止めても、60 秒以内に全経路の読み出しで見えない（漏れの経路の表の「削除直後の人」）。
- リンクのカード：`link-card-worker` を各段階の間で止めても、投稿にカードが 2 枚できず、画像の処理が残らない。`worker-egress` の宛先の検査は、[Slack の題材の ADR-0016](../../../slack/docs/decisions/0016-isolated-link-unfurling.md) の Confirmation と同じ例で試す。
- 負荷：S1 の瞬間的なピーク（3,000 件/秒）で投稿の p99 300ms。生成器の貸し出しの交代を負荷の最中に起こす。

## 14. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E1 | `tid-generator` | 8 節の貸し出し、時計の監視、PROP-TID-001・002 |
| E3 | `text-weighted-count` | 4.2 節の数え方とサンプル集 |
| E3 | `post-write-path` | 5 節の経路、冪等の記録、outbox のイベントの形式 |
| E3 | `post-state-cache` | 6 節の `ps:`・`as:`、`ps_put` の Function |
| E3 | `replies-and-threads` | 4.1 節の会話の ID、スレッド |
| E3 | `quote-and-repost` | 4.6 節の規則（リポストの関係は E6 の `likes-reposts-bookmarks` と共同） |
| E3 | `reply-restrictions` | 4.5 節と `DT-POST-001` |
| E3 | `post-delete-cleanup` | 7 節。物理削除は法務の L8 の後 |
| E3 | `short-links` | 4.4 節 |
| E3 | `link-cards` | 4.7 節の題名と説明まで。`release.link_cards` の裏に置く。`worker-egress` は [infrastructure.md](infrastructure.md) と共同。法務：L6 |

## 15. 未解決の問い

### 決定

2026-10-04 の既定案。E3 の計測で覆りうる。

- 書き込みは 1 つのトランザクション、冪等の記録は 24 時間（ADR-0008）。
- イベントに本文を載せない（ADR-0008）。
- 状態のキャッシュはバージョンの新しいものだけを書き、寿命 45 秒（ADR-0009）。
- S2 のパーティションキーは投稿の ID のハッシュ。作者・会話の一覧は別の表（ADR-0010）。
- 重み 1 の範囲は 4.2 節の 4 つ。位置はコードポイントで数える。
- 鍵アカウントの投稿はリポストできない。引用は書けるが、中身は閲覧者ごとに判定する。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 重み 1 の範囲が本家とずれる文字の扱い | E3 の `text-weighted-count` でサンプル集を広げ、ずれを記録する。合わせる必要があれば PM に確認 |
| Fargate で時計の誤差の上限が取れるか | E1 の `tid-generator` で確認する。取れなければ Time Sync の同期の状態だけを見る |
| 削除後に本文を消すまでの期間、イベント・データレイクの扱い | 法務の L8 |
| 開示請求のための保全と、`purged` の関係 | 法務の L2（[trust-and-safety.md](trust-and-safety.md) と共同） |
| 投稿の編集（MVP の後、E17） | `state_version` と別にバージョンの表を持つ。E17 の着手時に ADR |

## 16. quality.md・runbooks への項目

- quality.md：漏れの経路の表の「削除直後の人」の行に、`ps:` の書き込みの失敗と Relay の停止を重ねたシナリオを追加する。文字数のサンプル集を E3 の合否基準に入れる（すでにある）。
- runbooks：`tid-lease-exhaustion.md`（番号の使用率、起動の失敗）、`tid-clock-regression.md`（時計の戻りのアラート）、`post-write-latency.md`（5.3 節の区間ごとの確認方法）。統合工程で、時計の戻りは主キーの重複と同じ `tid-collision.md` にまとめた（[runbooks/README.md](../runbooks/README.md) の 4 節）。
