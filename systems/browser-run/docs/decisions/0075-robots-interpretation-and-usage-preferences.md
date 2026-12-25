---
status: proposed
date: 2026-12-23
---

# ADR-0075: robots.txt は RFC 9309 より厳しい側で読み、用途の申告を必須にする

## Context

- [ADR-0011](0011-crawler-identity-and-politeness.md) は、robots.txt を守り、5xx と時間切れをすべての禁止と見なすと決めた。4xx の細かい扱いと、用途の意思は決めていない。
- [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) は、400〜499 なら「読んでよい（MAY）」とする。401・403 は、相手が本システムを拒否している印のこともある。429 は「多すぎる」という応答である。検索の大手は、429 を 5xx と同じに扱う（[Google の文書](https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt)、確認日 2026-12-23）。
- 読んだ後の用途を伝える書き方が 2 つある。本家が守る `Content-Signal`（`search`・`ai-input`・`ai-train`・`use`。[/crawl](https://developers.cloudflare.com/browser-run/quick-actions/crawl-endpoint/)）と、IETF で作業中の `Content-Usage`（`train-ai`・`ai-use`・`search`。[attach-05](https://www.ietf.org/archive/id/draft-ietf-aipref-attach-05.txt)、[vocab-09](https://www.ietf.org/archive/id/draft-ietf-aipref-vocab-09.txt)）。後者は標準ではない（確認日 2026-12-23）。
- robots.txt を VM の中で読むと、破られたブラウザが「すべてよい」と偽れる。

## Options

1. **VM の外で読み、分からないときは禁止に倒す。用途をジョブごとに申告させ、2 つの書き方の厳しいほうに従う**
2. RFC 9309 の「読んでよい」をすべて使い、用途の意思は結果に書くだけにする
3. 用途の意思を見ない

## Decision

1 を採用する。

- robots.txt とサイトマップは、`job-service` の専用タスク（`robots-fetcher`）が `egress-proxy` を通して読む。VM で読まない。この経路は `prod` の側から始める接続である（[ADR-0093](0093-accounts-and-one-way-network.md) の表）。
- 401・403・429 は、すべてを禁止と見なす。404・410 と残りの 4xx は、規則がないと見なす。5 回を超えるリダイレクトも禁止にする。表は [crawler.md](../architecture/crawler.md) の DT-CRL-001 に置く。
- 24 時間を過ぎたコピーは使わない。読めないままなら、日数によらず禁止のままにする。RFC が許す「30 日後は読んでよい」を使わない。
- 規則は、文書だけでなく、同じホストの部品（スクリプト、画像、`fetch`）にも適用する。
- **用途**：ジョブは `search`・`ai_use`・`ai_train` から 1 つ以上を申告する。既定はない。申告した用途の 1 つでも拒否された URL は、読まずに `usage_disallowed` と書く。何も書かれていなければ、読む。
- 2 つの書き方の対応表は 1 か所に持つ。仕様が変わったら、表だけを直す。
- `ai_train` は、`legal.crawl_ai_train_enabled` が入るまで受けない（法務の L1）。
- robots.txt と用途の意思が法的に何を意味するかは、ここで決めない（法務の L1・L3）。

### 採用しなかった理由

- 2 は、拒否しているサイトを「拒否する紙がない」ことを理由に読む。本システムの名前で行うので、評判を失う。
- 3 は、意思が示されているのに、テナントへも伝えない。

## Consequences

- 良くなること：相手が何かの形で拒否していれば、読まない。テナントは、用途を決めてから始める。
- 引き受けるコスト：
  - 401・403 を返す設定の誤りのサイトを読めない。テナントには理由を返す。
  - スクリプトが `Disallow` のサイトでは、画面が欠ける。欠けた数を結果に書く。
  - 申告は、テナントの言葉である。読んだ後に別の使い方をしても、本システムには見えない。規約で扱う（法務の L8）。

## Confirmation

- DT-CRL-001 の全行を `site-sim` の場面で確認する。
- PROP-CRL-003：任意の robots.txt と URL で、本システムが読む集合は、RFC 9309 の素直な実装が許す集合の中に収まる。
- 解析の部品を常時ファジングする。
