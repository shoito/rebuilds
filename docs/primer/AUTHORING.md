# 前提知識の資料の書き方

題材ごとの前提知識の資料（`systems/<name>/docs/primer/index.html`）を書くときの決まり。資料は GitHub Pages で公開する（[ADR-0008](../decisions/0008-primers-on-github-pages.md)）。共通の前提知識は [index.html](index.html) にあり、手本も兼ねる。

## 目的

設計の文書（intent・architecture・ADR・data-model）を読む人が、つまずかずに読めるように、**文書が前提にしている知識を補う**。設計の要約ではない。

- 対象の読み手：Web アプリの開発の経験はあるが、その題材の分野（決済、WebRTC、CRDT、給与計算など）には詳しくない人。
- 共通の前提知識（RLS、outbox、冪等、UUIDv7、ADR、規模の段階、ER 図の記号）は繰り返さず、共通の資料へリンクする。
- 題材の分野の概念・用語・業界の決まり・法令の枠組み・本家の製品の使われ方を、設計の文書の読み方とつなげて説明する。
- 各節の最後に、その知識が「設計の文書のどこで効くか」を 1〜2 行で示し、該当の文書へリンクする。

## ファイルの形

- 1 つの HTML ファイルに書く。CSS と JS は共通のもの（`docs/primer/assets/`）を相対パスで読む。
- `<head>` の直後に、既存のページと同じ Google アナリティクスのタグ（`G-LRH3HT8NDH`）を入れる（ルートの AGENTS.md）。
- サイト名は `rebuilds`。`<title>` は「〈題材〉の前提知識 | rebuilds」の形にし、`<meta property="og:site_name" content="rebuilds">` を入れる。`description` にはサイト名を入れない。
- 共有の表示のため、`og:title`（`<title>` と同じ）・`og:description`（`description` と同じ）・`og:url`（公開の URL）・`og:image`（題材ごとの `systems/<name>/docs/primer/og.png` の公開の URL）と `twitter:card` を入れる（`npm run check` が確かめる）。共有の画像は、`docs/questions.json` のジャンル・名前と `summary.json` の `question` から `node scripts/og.mjs <題材>` で作る（Chrome が要る）。どれかを変えたら作り直す（`npm run check` が古さを確かめる）。
- ページを足したら `npm run sitemap` で `sitemap.xml` を作り直す（`npm run check` が古さを確かめる）。
- 読み手の 3 段（5 分で読む要点・20〜30 分の本文・エキスパート向けの設計の判断の地図）は、資料と同じディレクトリの `summary.json` から `npm run pages` で作る。資料には `<!-- generated:intro -->`（h1 の直後）・`<!-- generated:cover -->`（スライドの表紙の h2 の直後）・`<!-- generated:audience -->`（hero の末尾）・`<!-- generated:summary -->`・`<!-- generated:decisions -->` の 5 つの区切り（閉じは `<!-- /generated:… -->`）を置き、その間は手で編集しない。形と生成は `scripts/summaries.mjs`、決定は [ADR-0010](../decisions/0010-primer-reader-levels.md) にある。1 つの題材だけを作り直すときは `node scripts/summaries.mjs <題材>` を使う。
- 読み手を引き込む仕掛け（[ADR-0011](../decisions/0011-reader-hooks-and-reading-events.md)）も `summary.json` から作る。
  - `question`：題材の問いを 1 行で（全角 8〜32 字、「？」で終えない。名詞の列にしない）。トップページの問いの一覧、資料の冒頭、共有の画像に出る。
  - `scene`：「素朴に作ると、何が壊れるか」の節（`naive`・`breaks`・`answer`・`href`）。`href` は答えを説明している節の `id`。設計の中の話として書き、出典の要る本家の事実は書かない。
  - `goals`：読み終えると、できることを 3 つ（各 10〜60 字、「できる」「られる」で終える）。hero と「振り返り」の節に出る。用語の暗記でなく、説明・判断・当てはめを求める。
  - `level`（入門・標準・発展）と `prerequisites`（6〜70 字）：hero に出る。読む時間は、手で書いた本文の字数から 1 分 600 字で生成する。
  - `uses`：先に読むと楽な、共通の前提知識の節の `id`（1〜4 個）。hero の「読む前に」に出る。「読む前に」には、ADR・S1・REQ・Epic などの記号の説明も生成される。
  - `decisions[].choice`：「あなたなら、どれを選ぶか」の選択肢。`context`（前提、70 字まで）、`chosen`（選んだ案の短い言い方）、`rejected`（2 つ以上の `{ short, when }`。`when` はその案が向く条件）。選択肢は 4〜30 字で、長さと形をそろえる（最長 ÷ 最短 ≤ 1.6）。理由は選択肢に入れず、`when` と既存の `chosen` に書く。「一番大きな決定」と同じ ADR の行は出題から外れるので、ほかに 3 行以上の `choice` が要る。
  - 資料の終わりの「振り返り」の節（最初の問いに自分の言葉で答え、`scene.answer` と `goals` と比べる）も生成される。
- 題材を足したら、`docs/questions.json` の合う組に題材を、`docs/updates.json` に行を足す。`npm run pages` が、トップページの問いの一覧と「最近の更新」、フィード（`feed.xml`）を作り直す。
- 用語集（`dl.glossary`）を変えたら `npm run pages` で用語の索引（`docs/glossary/`）を作り直す。`docs/patterns.md`・`docs/agents.md` を変えたときも同じ（`npm run check` が古さを確かめる）。
- 共通の CSS・JS は `?v=<日付>` を付けて読む。`primer.css`・`primer.js` を変えたら、全資料と `scripts/pages.mjs` の日付を揃えて上げる（古いキャッシュで図が崩れないように）。
- favicon は共通の `docs/primer/assets/favicon.svg` を相対パスで読む。
- 外部から読むのは、このタグと、共通の JS が読む Mermaid（jsdelivr）だけにする。画像は使わず、図は Mermaid かインラインの SVG にする。
- 本文は日本語で書く。短い文で、です・ます調にする。識別子とコードはそのまま。

```html
<!doctype html>
<html lang="ja">
<head>
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-LRH3HT8NDH"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-LRH3HT8NDH');
</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Slack の前提知識 | rebuilds</title>
<meta property="og:site_name" content="rebuilds">
<meta property="og:type" content="website">
<meta property="og:title" content="Slack の前提知識 | rebuilds">
<meta property="og:description" content="…">
<meta property="og:url" content="https://shoito.github.io/rebuilds/systems/slack/docs/primer/">
<meta property="og:image" content="https://shoito.github.io/rebuilds/docs/primer/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="…">
<meta name="primer-home" content="../../../../index.html">
<link rel="icon" href="../../../../docs/primer/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../../../../docs/primer/assets/primer.css?v=20261220">
</head>
<body>
<main>
  <header class="hero">…資料表示の見出し（h1）…</header>
  <section class="s cover">…スライドの表紙（h2）…</section>
  <section class="s" id="…"><h2>…</h2>…</section>
  …
</main>
<script src="../../../../docs/primer/assets/primer.js?v=20261220"></script>
</body>
</html>
```

## 節（`section.s`）

- 1 つの節が、スライドの 1 枚になる。資料表示では、上から順に読める 1 本の文書になる。
- 節は 13〜22 個（生成する「5 分で読む要点」と「設計の判断の地図」の 2 節は数えない）。1 節は、スライドの 1 画面に収まる分量を目安にする（文は 3〜8 文、表は 8 行まで）。
- 節には英小文字の `id` を付ける（目次とスライドのリンクに使う）。
- 構成の目安：
  1. 表紙（`section.s cover`）
  2. この題材は何をするサービスか（使う人、使われ方、規模の感覚）
  3. 分野の基本の概念（数節）
  4. 設計の主な論点と、それぞれを理解するのに要る知識（数節）
  5. データモデルの読み方（主な表とその関係。小さな ER 図）
  6. この題材から学べること（`id="learn"`、生成される「あなたなら、どれを選ぶか」の直前）：PM・Dev・QA・Ops・AI エージェントのロールごとに 2〜3 項目（AI エージェントは、この題材で任せないことと、誤りを止める仕組み）。各項目に、その学びが書いてある設計の文書へのリンクを付ける。ほかの題材でなくこの題材で学べることを書く。本文を読んだ後のまとめなので、本文より前に置かない
  7. 本家と違うところ、名前の置き換え（`<brand>`）
  8. 用語集（`dl.glossary`、各 `dt` に `id="g-…"`）。和語に置き換えた用語は、原語を括弧で添える（「仮想の番地（virtual address）」）
  9. 読む順（設計の文書へのリンク）。先頭に「まずこの 3 本」と目安の時間を置く

## 使える部品

| 部品 | 書き方 | 用途 |
| --- | --- | --- |
| 用語のポップアップ | `<a class="t" href="#g-sfu">SFU</a>`（用語集の `dt id="g-sfu"` を指す） | 初出の専門用語 |
| ステップ | `<div class="stepper"><ol><li>…</li></ol></div>` | 処理の流れ・手順を 1 段ずつ |
| タブ | `<div class="tabs"><div data-tab="名前">…</div>…</div>` | 並べて比べる説明 |
| 確認の問い | `<div class="quiz" data-answer="2"><p class="q">…</p><div class="opts"><button>…</button>…</div><p class="why">…</p></div>` | 誤解しやすい点の確認。`data-answer` は 1 から数える |
| スライドで順に出す | 要素に `data-frag` | スライド表示で → を押すたびに出る |
| 図 | `<pre class="mermaid">…</pre>` | 流れ・構成・ER |
| 手描きの図 | `<figure class="diagram"><svg class="viz" viewBox="0 0 800 H" role="img" aria-label="…">…</svg><figcaption>…</figcaption></figure>` | 概念の絵、前後の比較、データの形、時間の流れ（下の「手描きの SVG」） |
| 順に動く図 | `<figure class="diagram viz-steps">` の SVG の中で `<g data-step="2">`、図の下に `<ol class="viz-cap"><li>…</li></ol>` | 1 段ずつ進む流れ。前・次・再生のボタンが付き、スライドでは → で進む |
| 囲み | `<div class="callout">`、`callout key`（要点）、`callout warn`（注意） | 要点・注意 |
| カード | `<div class="cards"><div class="card"><h3>…</h3><p>…</p></div></div>` | 並列の概念 |
| 比較 | `<div class="compare"><div class="bad">…</div><div class="good">…</div></div>` | 良い例と悪い例 |
| 表示の限定 | `class="doc-only"`・`class="slide-only"` | どちらかの表示だけに出す |
| ほかの題材では | `<aside class="crosslink doc-only"><p class="crosslink-h">ほかの題材では</p><ul><li><a href="../../../stripe/docs/primer/index.html#idempotency">Stripe</a>：…</li></ul></aside>` | 同じ問題を別の題材がどう解いたか。資料全体で 2〜4 個、1 つに 1〜3 項目。リンク先の節の `id` を `npm run check` が確かめる |

- 確認の問いは、資料全体で 3〜6 個。場面を与えて「どうなるか」を問い、直前の文をそのまま問わない。
  - 選択肢の長さをそろえる（最長 ÷ 最短 ≤ 2、目安は 1.5）。正しい答えがいちばん長い問いは、資料の中の半分まで（`npm run check` が確かめる）。
  - 誤りの選択肢は、実際によくある誤解から作る（素朴な実装、ほかの分野の常識）。考える前に消せる選択肢を作らない。
  - `.why` は、正しい理由を 1 文と、いちばん選ばれやすい誤りがなぜ誤りかを 1 文。内部の ID は括弧の中の参照にとどめる。
  - 選ばれやすい誤りには `<button data-why="…">` で、押したときに先に出る説明を付けてよい。
  - 正誤は、色だけでなく「○ 正解」「× ちがいます」の文字でも出る（共通の JS）。
- Mermaid の `erDiagram` では、属性名に `pk`・`fk`・`uk` を使わない（パーサーが拒む）。

## 手描きの SVG

Mermaid は流れと関係の図に向く。次のものは、手描きの SVG（`svg.viz`）で描く。

- 概念の絵：仕組みを 1 枚で見せる（台帳の 2 列、索引の木、リングの上の配置など）。
- 前後・良し悪しの比較：同じ絵を 2 つ並べ、違うところだけ色を変える。
- データの形：ビットの配分、キーの並び、時間の軸の上の区間。
- 時間の流れ：何が、どの順に起きるか。`viz-steps` で 1 段ずつ見せる。

書き方：

- `viewBox` の幅は 800 を基本にする（狭い図は 640）。座標は 1 単位 = 1px で考える。
- 色はクラスで付け、色の値を直接書かない。テーマの変数に従うため。
  - 箱：`rect.v-box`、色は `v-accent`（主役）・`v-ok`（正しい・選んだ）・`v-warn`（注意）・`v-ng`（誤り・失敗）・`v-muted`（脇役）を重ねる。枠を太くするのは `v-strong`。
  - 囲い（境界・領域）：`rect.v-zone`（点線）。
  - 線：`path.v-line`／`line.v-line`。色は箱と同じクラス、`v-dash`（点線）・`v-thick`（太線）。矢印は `marker-end="url(#v-arrow)"`（色付きは `#v-arrow-accent`・`#v-arrow-ok`・`#v-arrow-ng`・`#v-arrow-warn`）。共通の JS が定義する。
  - 文字：既定は 14px。`v-title`（見出し）・`v-label`（線の説明）・`v-small`（注記）・`v-mono`（コード）・`v-strong`。色は `text.v-accent` など。
  - 揃え：`v-mid`（中央）・`v-end`（右）。
  - 文字の一部だけ色を変えるときは `tspan` に同じクラス（`v-accent` など）を付ける。
  - 番号の丸：`circle.v-badge` と `text.v-badge-text`。白抜きの丸は `circle.v-ring`。点は `circle.v-dot`、× は `path.v-cross`。
- 座標の目安：外側の余白 20、箱の高さは 44（1 行）か 56（2 行）、角は `rx="6"`。1 行の箱の文字は上端 + 27、2 行は上端 + 24 と + 44。箱の幅は和文 1 字 14px・英数字 1 字 7.5px で見積もり、左右に 24px 以上の余白を足す。
- 矢印の付いた線は 1 区間を 1 要素にする（`M… M…` とまとめると、矢印が最後の区間にしか付かない）。
- 段で変わる値を、同じ位置の文字で上書きしない（検査は全部の段を重ねて調べる）。新しい値は別の位置に箱を足して見せる。
- 比べる図は、左右に同じ並びの板（`v-box v-ng` と `v-box v-ok`）を置き、結論を下の 1 行に書く。
- 文字は 12px より小さくしない。1 つの箱の文字は 2 行まで。箱は文字に合わせて広げる。
- 1 枚に置く箱は 12 個までにする。多くなるなら 2 枚に分けるか、`viz-steps` で段に分ける。
- `role="img"` と、図の中身を文で言い換えた `aria-label` を必ず付ける。`figcaption` に、図から読み取ってほしいことを 1 文で書く。
- `viz-steps` では、段 1 に土台（登場する箱）を置き、段 2 から 1 つずつ動きを足す。段は 3〜7 にする。各段の説明を `viz-cap` に書く（段の数と同じ数）。
- `npm run check` が、文字が箱や図の外にはみ出していないか、文字どうしが重なっていないかを、ブラウザで描いて確かめる（`scripts/svg.mjs`。文字の幅がフォントに依存するため、CI では行わない）。

## リンク

- 設計の文書へのリンクは GitHub の URL にする（Pages では Markdown が描画されないため）：`https://github.com/shoito/rebuilds/blob/main/systems/<name>/docs/…`
- 共通の前提知識へは相対パス：`../../../../docs/primer/index.html#tenancy`

## 守ること

- 事実は、この題材の設計の文書と、公開されている標準・公式の資料に合わせる。設計の文書と食い違うことを書かない。
- 本家の内部の名前や、ブランドを含む識別子を使わない（[ADR-0006](../decisions/0006-brand-neutral-identifiers.md)）。製品の説明として本家の名前を書くのはよい。
- 法令は枠組みの説明にとどめ、断定的な法的判断を書かない。設計の文書で「法務の確認待ち」のものは、そう書く。
