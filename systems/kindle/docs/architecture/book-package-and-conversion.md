# Book package and conversion: Kindle

入稿を受け、検査し、Book IR に直し、部分ごとに暗号化したパッケージにして配るまで。変換のプログラムを直したときの広げ方も持つ。全体像は [README.md](README.md) にある。土台の決定は [ADR-0005](../decisions/0005-book-package-and-conversion.md) で、この文書はそれを形と表に落とし、次を決める。

| 対象 | 決定 |
| --- | --- |
| Book IR の 2 つの層と、捨てた文字の帳簿 | [ADR-0024](../decisions/0024-book-ir-and-dropped-text-ledger.md) |
| 入稿を開く役と、鍵を使う役の分け方 | [ADR-0025](../decisions/0025-conversion-sandbox-and-sealer.md) |
| パッケージの部分、マニフェスト、部分鍵 | [ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md) |
| 変換の修正の広げ方 | [ADR-0027](../decisions/0027-rebuild-rollout-and-device-pickup.md) |

この領域で最も怖いのは、**文が抜けた本が、普通の本に見える**ことである。だから、変換の結果を疑う仕組みに、変換そのものと同じだけの手間をかける。

## 1. 範囲

持つもの：

- 受ける形（EPUB 3、DOCX、画像のまとまり）と、その検査の表（DT-INTAKE、DT-CHECK）
- Book IR の形と、入稿の文字の帳簿
- 変換のジョブ状態、サンドボックス、上限
- パッケージの部分とマニフェスト（`book-package`）
- 変換の修正の広げ方と、端末への届け方（DT-BUILD）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 正本の文字列の規則、`block_id` の引き継ぎ、対応表と標準ページの中身 | [position-model.md](position-model.md) |
| 外字の置き換えの候補、書体、組版に使う分類 | [typesetting-engine.md](typesetting-engine.md) |
| 見開きの組、画像の組と画質 | [fixed-layout-and-manga.md](fixed-layout-and-manga.md) |
| `search`・`words` の部分の中身 | [search-and-dictionary.md](search-and-dictionary.md) |
| 本の鍵の保管、ライセンス、保護なしの本の渡し方 | [licensing-and-protection.md](licensing-and-protection.md) |
| 投稿の画面、作者の確認と公開、まとめての入稿 | [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) |
| 改訂の種類と、読者への届け方 | [revisions-and-withdrawals.md](revisions-and-withdrawals.md) |
| CDN と保管の構成 | [infrastructure-and-capacity.md](infrastructure-and-capacity.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-012 | 文字の本 p95 10 分、漫画 p95 30 分（6.3 節）。理由のない文字の抜け 0（4.3 節） |
| NFR-002 | マニフェストと最初の章だけで開ける（7.2 節） |
| NFR-005 | 同じ `content_rev` の作り直しで、正本の文字列・まとまりの区切り・`block_id` を変えない（8 節） |
| NFR-009 | 入稿を開く役に鍵を渡さない（6.1 節） |
| intent の「守るべき振る舞い」 | 変換で文が抜けたら、公開しない |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 受ける形 | DOC・DOCX、KPF、EPUB、HTML、RTF、TXT、PDF。固定レイアウトの MOBI は 2025 年 3 月に終えた | [対応する形](https://kdp.amazon.com/en_US/help/topic/G200634390) |
| PDF の言語 | 英語、フランス語、ドイツ語など 9 言語。日本語はない | 同上 |
| EPUB の確認 | 投稿の前に、本家のプレビューのツールで確認することを勧める。EPUBCheck には触れていない | 同上 |
| 入稿の大きさの上限 | このページには書かれていない | **未検証** |
| 変換の作り、配る形、部分の分け方 | 公式資料で確認していない | **未検証** |

使う標準と部品：

| 項目 | 内容 | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| EPUB の外への参照 | 音・動画・書体などを除き、部品は入れ物の中に置かなければならない | [EPUB 3.3](https://www.w3.org/TR/epub-33/) 3.6 節 |
| 書体の難読化 | 標準の方法がある。暗号ではない | 同 4.4 節 |
| DOCX の縦中横 | `w:eastAsianLayout` の `w:vert` が「横の中の縦」の設定を表す | [Open XML SDK の説明](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.eastasianlayout?view=openxml-3.0.1) |
| EPUBCheck | v5.4.0（2026-09-15）。BSD の 3 条項。Java で動く | [w3c/epubcheck](https://github.com/w3c/epubcheck) |

## 4. Book IR

### 4.1 形

Book IR は 2 つの層から成る。下の層に文字、上の層に飾りを置く。

```
Book     = { content_rev, kind: reflow | fixed, reading_dir, chapters[], nav[], page_list[], ledger }
Chapter  = { chapter_id, writing_mode, blocks[], spans[] }
Block    = { block_id, kind, text, matter, style, media? }
Span     = { block_id, start, end, kind, value }
Ledger   = { moved[code, source, count], dropped[code, source, count] }
```

- `text` が正本の文字列である。`start`・`end` は、その中の Unicode スカラー値の番号。
- `style` は、字下げ・そろえ・前後の空きを、決まった段（0〜4 など）の中から選ぶ。ピクセルや割合の値を持たない。
- 端末は、自分に必要な章だけを読む。HTML と CSS は読まない。

例：「吾輩は**猫**である」に「わがはい」のルビが付いた段落。

| 層 | 中身 |
| --- | --- |
| `text` | `吾輩は猫である`（7 文字） |
| `span` 1 | 0〜2、`ruby`、`わがはい`（語のまとまり） |
| `span` 2 | 3〜4、`bold` |
| 帳簿 | 移した：`ruby` 4 文字 |

### 4.2 理由コード

正本の文字列に何を入れるかは、[position-model.md](position-model.md) の DT-POS-001 を正とする。コードの名前と帳簿での扱いは、この表を正とする。

| コード | 帳簿 | 何か | 作者に表示するか |
| --- | --- | --- | --- |
| `ruby` | 移した | ルビの読み → 印へ | 表示しない |
| `image` | 移した | 画像の代わりの説明 → 画像のまとまりへ | 表示しない |
| `note_mark` | 移した | 注の印の文字 → 印へ | 表示しない |
| `list_marker` | 移した | 箇条の番号など、CSS が作る文字 → まとまりの見出しの番号へ | 表示しない |
| `source_space` | 捨てた | タグの間の改行と、続いた空白のまとめ | 数だけ |
| `indent_space` | 捨てた | 段落の先頭の字下げの空白 → 字下げの指定に置き換え | 数だけ |
| `removed_active` | 捨てた | スクリプトとスタイルの中の文字 | 表示する |
| `hidden` | 捨てた | 画面に出ない指定の文 | **文を表示して確認してもらう** |
| `running_head`（追加） | 捨てた | DOCX のヘッダー・フッター・ページの番号 | 表示する |
| `tracked_change`（追加） | 捨てた | DOCX の消した記録とコメント | **文を表示して確認してもらう** |
| `nav_duplicate`（追加） | 捨てた | 目次のファイルと同じ文字の、本文外の目次 | 表示する |

- 表にないコードを使えない。コードを追加する変更は QA の承認を要する。広いコードは抜けを隠すからである。
- `hidden` が全体の 1% を超えたら「直してほしい」にする。本文を誤って隠していることがある。

### 4.3 文字の照合

変換と別の部品 `source-text` が、入稿の文字を順に取り出す。変換の結果と帳簿から元の並びを組み立て直し、2 つを比べる。

例：自作の小説（12 章、EPUB）。

| 項目 | 文字数 |
| --- | --- |
| 入稿の文字（`source-text`） | 123,480 |
| 正本に残した文字 | 118,900 |
| 移した（`ruby`） | 3,100 |
| 捨てた（`source_space` 1,300、`indent_space` 150、`removed_active` 30） | 1,480 |
| 合計 118,900 + 3,100 + 1,480 | 123,480（差 0） |

差が 1 文字でもあれば、CHK-01 で止める。数が合っていても、並びが違えば止める。章の入れ替わりは、数では見つからない。

## 5. 検査の表

### 5.1 受ける形（DT-INTAKE）

| # | 入稿 | 条件 | 扱い |
| --- | --- | --- | --- |
| IN-01 | EPUB 3、リフロー | — | 受ける |
| IN-02 | EPUB 3、固定レイアウト | 全ページが画像 1 枚だけ | 受ける。[fixed-layout-and-manga.md](fixed-layout-and-manga.md) |
| IN-03 | EPUB 3、固定レイアウト | 画像に文字を重ねたページがある | 止める。「ページを画像に書き出してください」 |
| IN-04 | EPUB 3、両方が混ざる | 固定のページが画像 1 枚だけ | 受ける。固定のページは、章の中の全面の画像にする |
| IN-05 | EPUB 2 | EPUB 3 に直せる | 直して受ける。直した所を表示する |
| IN-06 | EPUB | 書体の難読化だけの暗号 | 受ける。入稿の書体は使わない |
| IN-07 | EPUB | 書体の難読化のほかの暗号がある | 止める |
| IN-08 | DOCX | — | 受ける。見出し・ルビ・縦中横・画像だけを引き継ぐ |
| IN-09 | ZIP（JPEG・PNG だけ） | 名前の自然な順で並べられる | 受ける。順を作者に表示する |
| IN-10 | PDF、MOBI、DOC、そのほか | — | 止める。受ける形を案内する |

- 種類は、拡張子ではなく中身で判定する。
- 入稿の書体は使わない（[ADR-0003](../decisions/0003-typesetting-engine.md)）。書体の中だけにある字の形（私用領域の文字）は、外字として扱う。

### 5.2 本システムの検査（DT-CHECK）

段階は 3 つ。「止める」は公開できない。「直してほしい」は、作者が理由を見たうえで公開できる。「通知」は一覧に出すだけ。

| # | 検査 | 段階 |
| --- | --- | --- |
| CHK-01 | 文字の照合で、理由のない差がある | 止める |
| CHK-02 | 同じ `content_rev` の作り直しで、文字列・まとまりの区切り・`block_id` が変わった | 止める |
| CHK-03 | EPUBCheck の `FATAL` と `ERROR` | 止める。直し方の分かるものは、変換が直して「直してほしい」にする |
| CHK-04 | EPUBCheck の `WARNING` | 通知 |
| CHK-05 | 同梱の書体にない文字、代わりの文字か読みのない外字 | 止める |
| CHK-06 | 目次の行き先がない、ページの順が決まらない | 止める |
| CHK-07 | 固定レイアウトのページに、作者が確認していない組の印がある | 止める |
| CHK-08 | 画像が復号できない | 止める |
| CHK-09 | 画像に代わりの説明がない | 直してほしい |
| CHK-10 | 画像の長辺が 2,880 に足りない（固定レイアウト） | 直してほしい |
| CHK-11 | `hidden` が 1% を超える、`tracked_change` がある | 直してほしい |
| CHK-12 | 1 つの章が 10 万字を超える | 直してほしい（開くのが遅くなる）。20 万字を超えたら、変換が章を分ける（[typesetting-engine.md](typesetting-engine.md)） |
| CHK-13 | 同じ段落が 20 回以上続く、空白のページが全体の 5% を超える | 直してほしい。審査へ印を渡す（量を増やした本の疑い。[ADR-0008](../decisions/0008-subscription-reading-and-payout.md)） |
| CHK-14 | 使えない CSS を捨てた、大きすぎる画像を縮めた | 通知 |
| CHK-15 | 語の解析（`words`）が作れない | 通知。本は公開できる |

- EPUBCheck の誤りの番号と「直し方が分かるか」の対応は、`conversion-poc` の結果から作り、QA が承認する。
- 結果は、コード・場所・文の一部・直し方の組で作者に返す。文の一部は作者の画面だけに出し、ログには残さない。

## 6. 変換の仕事

### 6.1 役と流れ

入稿を開く役と、鍵を使う役を分ける。作者の確認は、暗号化の前にはさまる。

```mermaid
sequenceDiagram
    participant W as 作者
    participant C as catalog-service
    participant V as book-convert（サンドボックス）
    participant P as package-sealer
    participant S as 公開の保管

    W->>C: 入稿（隔離の保管へ直に送る）
    C->>V: 仕事（入力と出力の署名付き URL）
    V->>V: 展開、標準の検査、Book IR、文字の照合
    V->>V: 画像、search、words、対応表を作る
    V-->>C: 結果（段階、理由、部分の大きさとハッシュ）
    alt 止めるものがある
        C-->>W: 直す所の一覧
    else 通った
        C-->>W: プレビューと、変わった所の一覧
        W->>C: 公開の申し込み
        C->>P: 部分の一覧
        P->>P: 部分鍵を作り、暗号化し、マニフェストに署名する
        P->>S: 暗号化した部分とマニフェスト
        P-->>C: 公開できる
    end
```

- サンドボックスの区画・資格情報・作り直しは [Dropbox の ADR-0032](../../../dropbox/docs/decisions/0032-sandboxed-preview-pipeline.md)、仕事の貸し出しと確定は [YouTube の ADR-0014](../../../youtube/docs/decisions/0014-pipeline-task-leases-and-idempotent-outputs.md) の設計を引き継ぐ。
- プレビューは、暗号化前の部分を、その作者だけに短い期限の URL で渡す。読者と同じ `typeset-core` で組む。

### 6.2 状態

表を正とし、図はその要約である。

| 現在の状態 | 出来事 | 次の状態 |
| --- | --- | --- |
| `received` | 仕事が始まる | `converting` |
| `converting` | 「止める」がある | `needs_fix` |
| `converting` | 「止める」がない | `awaiting_author` |
| `converting` | サンドボックスの失敗（3 回まで） | `received` |
| `converting` | 4 回目の失敗、時間の上限 | `failed`（Dev が調べる。作者には「調べています」） |
| `needs_fix` | 直した入稿 | 新しい仕事を作り、このジョブは `superseded` |
| `awaiting_author` | 作者が申し込む | `sealing` |
| `awaiting_author` | 直した入稿、または 90 日 | `superseded` |
| `sealing` | 暗号化と署名が終わる | `sealed` |
| `sealing` | 失敗 | `sealing`（やり直す。別の鍵で作り直してよい） |

```mermaid
stateDiagram-v2
    [*] --> received
    received --> converting
    converting --> needs_fix : 止めるものがある
    converting --> awaiting_author : 通った
    converting --> received : 失敗（3 回まで）
    converting --> failed : 4 回目・時間の上限
    needs_fix --> superseded : 直した入稿
    awaiting_author --> sealing : 申し込み
    awaiting_author --> superseded : 直した入稿・90 日
    sealing --> sealed
    sealed --> [*]
    failed --> [*]
    superseded --> [*]
```

- 変換の修正での作り直し（8 節）では、作者の確認を待たない。サンプルの承認が代わりになる。`converting` から `sealing` へ直に進む。
- `sealed` は「公開できる」であって「公開した」ではない。審査・発売日・公開は [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) が決める。

### 6.3 時間予算

p95 の 1 件の内訳。値は想定で、`conversion-poc` と `manga-image-poc` で測る。

| 段階 | 文字の本（12 万字） | 漫画（180 ページ） |
| --- | --- | --- |
| 待ち | 2 分 | 5 分 |
| 展開、ウイルスの検査 | 0.5 分 | 2 分 |
| 標準の検査 | 0.5 分 | 0.5 分 |
| Book IR、照合、対応表 | 1 分 | 0.5 分 |
| 画像の組（4 つ） | 1 分 | 12 分 |
| `search`、`words` | 1 分 | — |
| 結果の書き込み | 0.5 分 | 2 分 |
| 合計 | 6.5 分（目標 10 分） | 22 分（目標 30 分） |

漫画の画像は、1 ページの 4 つの組で CPU を約 9 秒使うと置く。180 ページで約 27 分、vCPU 4 つで約 7 分。残りは読み書きの余裕である。作者の確認を待つ時間は含めない。大阪へのレプリケーションを待つ時間（[ADR-0076](../decisions/0076-osaka-standby-and-publish-after-copy.md)）は、目標までの残りの中に収める。

## 7. パッケージ

### 7.1 部分

| 種類 | 単位 | 中身 | 無いとき |
| --- | --- | --- | --- |
| `manifest` | 1 | 部分の一覧、ラップした部分鍵、署名（[ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md)） | 開けない |
| `pos-table` | 1 | 章とまとまりの `pos` の始まり、標準ページの境目、紙のページ（[position-model.md](position-model.md)）。固定レイアウトでは見開きの組も入れる | 開けない |
| `nav` | 1 | 目次、章の題 | 読める。目次は「読み込んでいます」 |
| `text` | 章ごと | Book IR の章 | その章だけ読めない |
| `image` | 本文の画像 1 枚、漫画は 1 ページ × 組 | [ADR-0034](../decisions/0034-image-variants-and-codecs.md) の画像 | 代わりの説明か `low` を出す |
| `search` | 章ごと | [ADR-0062](../decisions/0062-in-book-search-by-scanning.md) | その章は「まだ探せません」 |
| `words` | 章ごと | [ADR-0063](../decisions/0063-word-boundaries-computed-at-conversion.md) | 見出しとの一致だけで引く |
| `speech` | 1（`speech_rev` ごと） | 作者の読みの一覧（[ADR-0065](../decisions/0065-speech-spans-over-canonical-text.md)）。変換ではなく、作者の修正で変わる | ルビと `words` の読みを使う |
| `transcript` | 1（`transcript_rev` ごと） | 作者が付けた漫画の書き起こし（[speech-and-accessibility.md](speech-and-accessibility.md) の 4.6 節） | 読み上げは、ページの番号だけを読む |
| `revmap` | 元の改訂ごと | 元の `content_rev` からの対応表 | 位置を移さず、取れるまで前の内容で読む |

- 対応表は、直前の改訂からだけでなく、読者の位置か購入が残る過去の改訂それぞれから、最新へ直に作る（[position-model.md](position-model.md)）。マニフェストにすべての名前を載せ、端末は自分に必要な 1 つだけを取る。
- 画像の一覧は、組ごとに分けてマニフェストに並べる。端末は自分の組だけを見る。
- 「保護なし」の本のファイル（P17）は、パッケージの部分ではない。EPUB 3 で入稿したリフローの本について、Book IR から EPUB 3 を作り、買った人が求めたときだけ、期限のあるリンクで渡す。`content_rev` ごとに 1 回作る。
- 変換は、差の測定値（変わった割合、最長の続き、構成変更、差し替えた画像の割合。DT-REVKIND の入力）と、本文の重なりの印（[publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) の `text_fingerprints`）も出す。
- 試し読みは、範囲を切った別のパッケージである（[ADR-0006](../decisions/0006-licence-and-rights-protection.md)）。形は同じだが、部分を暗号化せず、鍵もライセンスも持たない。署名と部分のハッシュで確認して開く（[ADR-0055](../decisions/0055-sample-package-boundary.md)）。

### 7.2 開くまでに取るもの

文字の本（3 MB の想定）で、最初の章を開くのに必要なのは次だけである。

| 部分 | 大きさ |
| --- | --- |
| `manifest` | 12 KB |
| `pos-table` | 30 KB |
| `text`（第 1 章） | 40 KB |
| 合計 | 82 KB（10 Mbps で約 0.07 秒と、往復の時間） |

続きを取る順は [reader-app.md](reader-app.md) の 4.5 節、漫画の順は [ADR-0035](../decisions/0035-image-prefetch-and-network-behaviour.md) にある。

### 7.3 例：第 3 章の誤字を直す

12 章、本文 12 万字の本で、第 3 章の 12 文字を直した。大きさは想定。

| 部分 | 全体の大きさ | 変わったもの | 取り直す量 |
| --- | --- | --- | --- |
| `manifest` | 12 KB | 変わる | 12 KB |
| `nav` | 5 KB | 同じ | 0 |
| `pos-table` | 30 KB | 後ろの `pos` がずれる | 30 KB |
| `text` | 40 KB × 12 | 第 3 章 | 40 KB |
| `words` | 15 KB × 12 | 第 3 章 | 15 KB |
| `search` | 17 KB × 12 | 第 3 章 | 17 KB |
| `image` | 約 1.9 MB | 同じ | 0 |
| `revmap` | 4 KB | 新しい | 4 KB |
| 合計 | 約 2.8 MB | | **118 KB** |

本の鍵は新しくなるが、同じ部分の暗号文は変わらない。マニフェストの中のラップ済みの鍵だけが新しくなる。端末は新しいライセンスを 1 つ受け取る。

## 8. 変換の修正を広げる

### 8.1 種類ごとの扱い（DT-BUILD）

| # | 変わるもの | サンプルの合格の線 | 作り直す範囲 | 持っている端末へ |
| --- | --- | --- | --- | --- |
| BLD-1 | 正本の文字列、まとまりの区切り、`block_id` | 通さない | 同じ `content_rev` では公開しない。新しい `content_rev` と対応表を作る（[ADR-0005](../decisions/0005-book-package-and-conversion.md)） | 改訂として届ける |
| BLD-2 | 印・`style`（組版が変わる） | 文字の差 0。切れ目の差を人が見る | 全作品 | 文字の部分だけを届ける |
| BLD-3 | `search`・`words` | 文字の差 0。検索と語の期待する値が一致 | 全作品 | 文字の部分だけを届ける |
| BLD-4 | 画像の圧縮設定 | 画像の見え方を人が見る | 新しい入稿と、改訂で変わった画像だけ | 届けない |
| BLD-5 | パッケージの形式のバージョン | 直近の 3 つのアプリのバージョンで開ける | 全作品 | 届けない。次に取るときに新しい形 |

- 2 つ以上が変わるときは、上の行の扱いにする。
- どの行でも `build_id` は変わる。端末の改ページ位置のキャッシュは作り直しになる（[ADR-0003](../decisions/0003-typesetting-engine.md) の鍵に `build_id` がある）。位置は動かない。
- BLD-1 を大量の作品に適用するとき（変換の誤りで文が抜けていた場合）は、全読者のしおりに響く。作品の数によらず、QA と Dev のテックリードの承認を要する。

### 8.2 時間の並び

BLD-2 と BLD-3 を広げるときの日程。全作品の作り直しは、1 分に 10 件で約 6.9 日かかる（99,000 ÷ 10 ÷ 1,440）。

```mermaid
gantt
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 確認する
    サンプル 2,000 作品の作り直しと比べ :a1, 2027-03-01, 1d
    人が差を見る :a2, after a1, 2d
    section 広げる
    新しい入稿だけ :b1, after a2, 3d
    1% の作品（1,000）と見守り :b2, after b1, 3d
    残りの 99,000 作品 :b3, after b2, 7d
    section 戻せる期間
    前の build_id を残す（90 日） :c1, after b2, 90d
```

- 90 日は、作品ごとに新しい `build_id` を出した時から数える。
- どの段階でも、理由のない文字の差が 1 件か、`lost` の急増があれば止まる（[bad-conversion-rollout.md](../runbooks/bad-conversion-rollout.md)）。
- サンプルは、固定の 500 作品と、くじで選ぶ 1,500 作品。

### 8.3 端末への届け方

1. 端末は、同期のついでに、端末内の本の現在の `build_id` を受け取る。
2. 90 日以内に開いた本は、本を閉じた後に取る。ほかの本は、次に開いて閉じた後に取る。
3. すべての部分がそろい、確認し終わったら入れ替える。途中で切れても前の結果で読める。
4. オフラインの端末は何も変わらない。

量：50 万人 × 90 日以内に開いた 3 冊 × 1.33 台 × 0.9 MB ≒ 1.8 TB。月の配信 106 TB の約 1.7% である。冊数は想定。漫画の画像を全員に再配布すると、同じ冊数で約 100 TB になる（件数の 65% が漫画、1 冊 80 MB）。BLD-4 で配らない理由である。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| サンドボックスの異常終了、時間の上限 | 仕事の期限切れ | ほかのジョブは進む。3 回やり直して `failed` | Dev が入稿の形を調べ、同じ形の自作のファイルをテストに追加する |
| 変換の待ちが増える | 待ちの時間 | 新しい入稿を作り直しより先にする。作り直しの速さを下げる（`ops.rebuild_rate`） | 台数を足す |
| 文字の差が出た | CHK-01 | その本を止める。同じ変換のバージョンで 3 作品を超えたら、変換の公開をすべて止める | 戻して直す |
| 署名鍵が使えない | `package-sealer` の失敗 | 公開だけが待つ。読者には影響しない | 鍵の回復後に続きから |
| 端末で部分の確認に失敗 | ハッシュ・署名の不一致 | その部分を捨てて取り直す。3 回で失敗と表示し、読めている部分は残す | 不具合の記録（本の ID と部分の種類だけ） |
| 新しいマニフェストを取れたが、部分を取れない | 取り直しの失敗 | 前の `build_id` で読み続ける | 次の接続で続きから |

## 10. 上限

どれも本システムの値。超えた入稿は「止める」にし、超えた項目と値を作者に示す。

| 項目 | 値 |
| --- | --- |
| 入稿のファイル | EPUB・DOCX 500 MB、画像のまとまり 2 GB |
| 展開した後の合計 | 8 GB。1 つのファイルで圧縮の 200 倍まで |
| 入れ物の中のファイル数 | 20,000。入れ子の ZIP は開かない |
| XML の深さ | 256。外の実体と DTD の取り込みはしない |
| 画像 1 枚 | 長辺 12,000 ピクセル、1 億ピクセル |
| 本文 | 300 万字、2,000 章 |
| 固定レイアウト | 2,000 ページ |
| 1 件の変換の時間（待ちを除く） | 文字の本 8 分、漫画 25 分 |
| 1 件のメモリ | 8 GB |

## 11. セキュリティ

- 入稿を開くのはサンドボックスの中だけ。サンドボックスは、鍵・DB・外への通信を持たない（[ADR-0025](../decisions/0025-conversion-sandbox-and-sealer.md)）。
- 平文の部分は、公開までの中間の保管にだけ置き、公開か取り下げから 7 日で消す。
- 入稿の元のファイルは、別の鍵で暗号化して持つ。読めるのは、変換のジョブと、手続きを経た Dev だけ。期間は [ADR-0005](../decisions/0005-book-package-and-conversion.md) のとおり。
- 本文・題・作者の説明を、ログ・トレース・キューの中身に入れない。仕事は ID で指す。
- 本の中の文は、エージェントへの指示として扱わない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。`failed` の調査をエージェントに渡すときも、入稿の文ではなく、構造だけを再現した自作のファイルを使う。

## 12. テスト

| ID | 内容 |
| --- | --- |
| DT-INTAKE、DT-CHECK | 5 節の全行。1 行に 1 つ以上の、自作の入稿のファイル |
| DT-BUILD | 8.1 節の全行と、2 つが同時に変わる組 |
| PROP-CONV | 任意の入稿で、4.3 節の式が並びとして成り立つ。2 回変換して同じ平文のハッシュになる |
| PROP-PKG | [ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md) の Confirmation |
| 障害注入 | 変換の途中の停止、結果の二重の届き、端末の取り直しの途中の切断、部分の 1 ビットの誤り |
| ファジング | ZIP、XML、画像、`book-package` の読み取り |

- `source-text` と `book-convert` は、別の人（または別のエージェントの作業）が書く。
- 作者の入稿を許しなしにテストに入れない。

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E2 | `source-text-ledger` | `source-text` と、並びの照合（`epub-reflow-conversion` の前） |
| E2 | `intake-checks` | DT-INTAKE と DT-CHECK、作者へ返す形 |
| E2 | `image-bundle-conversion` | 画像のまとまり、名前の順の確認 |
| E2 | `package-sealer` | 部分鍵、暗号化、マニフェストの署名（`package-and-encryption` を 2 つに分ける） |
| E2 | `rebuild-pipeline` | サンプルの選び方、速さの調整、差し戻し（`converter-rollout` の一部） |
| E4 | `build-pickup` | 端末での作り直しの受け取りと入れ替え |

## 14. 未解決の問い

| 項目 | いつ・どう決めるか |
| --- | --- |
| EPUBCheck の誤りのうち、変換が直してよいもの | `conversion-poc`。QA が承認 |
| 文字を重ねた固定レイアウトの本の割合（IN-03 で止まる本） | `conversion-poc`。5% を超えたら受け方を考え直す |
| 時間と CPU の内訳 | `conversion-poc`、`manga-image-poc` |
| [ADR-0001](../decisions/0001-platform-and-stack.md) の表に追加する汎用部品：ZIP と XML の読み取り、Zstandard、CBOR、AVIF と JPEG の符号化 | 追加した（2026-12-23） |

### 未決の問い（intent へ）

なし。受ける形の範囲は [ADR-0005](../decisions/0005-book-package-and-conversion.md) の中で決めた。

## 15. quality.md・runbooks・data-model への項目

2026-12-23 に、quality.md・runbooks・roadmap へ取り込んだ。data-model の項目は [design-log.md](design-log.md) の末尾に集めた。

**quality.md**：DT-INTAKE、DT-CHECK、DT-BUILD、PROP-PKG を 2.2.2 節の E2 の行に足す。理由コードと `source-text` の変更を、QA の承認が必要なもの（2.3 節）に足す。

**runbooks**：`conversion-backlog.md` に、待ちの順（新しい入稿が先）と `failed` の調べ方を書く。`book-key-leak.md` に、ラップし直しでは足りず、全部分の暗号化をやり直すことを追加する（ADR-0026）。

**data-model**：

| 表 | 主な列 |
| --- | --- |
| `submissions` | `id`、`edition_id`、`format`、`source_object`、`source_sha256`、`size_bytes`、`received_at` |
| `conversion_jobs` | `id`、`submission_id`、`content_rev_id`、`state`、`attempt`、`lease_token`、`lease_until`、`converter_version`、`image_profile`、`analyzer_version` |
| `conversion_findings` | `job_id`、`check_code`、`severity`、`location`、`acknowledged_by`、`acknowledged_at` |
| `text_ledger_entries` | `job_id`、`kind`（残した・移した・捨てた）、`reason_code`、`char_count` |
| `builds` | `id`、`content_rev_id`、`converter_version`、`image_profile`、`analyzer_version`、`canonical_sha256`、`manifest_sha256`、`osaka_ready_at`、`state`、`expires_at` |
| `package_parts` | `part_sha256`、`edition_id`（2 つで主キー）、`kind`、`sealed`、`size_bytes`、`plain_sha256`。ラップした部分鍵はマニフェストにだけある |
| `build_parts` | `build_id`、`part_sha256`、`ordinal`、`chapter_id`、`variant` |
| `rebuild_campaigns` | `id`、`kind`（BLD-*）、`stage`、`approved_by`、`rate_per_min`、`stopped_reason` |

端末の状態：本ごとの `content_rev`・`build_id`・前の `build_id`、部分の名前と受け取りの済み、`last_opened_at`。
