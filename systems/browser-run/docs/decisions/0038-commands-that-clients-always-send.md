---
status: proposed
date: 2026-12-23
---

# ADR-0038: クライアントが必ず送る命令は、直して受け、効かないことを通知する

## Context

- [ADR-0005](0005-cdp-gateway-and-command-allowlist.md) は、`Browser.setDownloadBehavior` を「本システムが使う」とし、借り手には誤りを返すと書いた。
- Playwright 1.66.1 の `newContext()` は、いつもこの命令を送る。ダウンロードを受ける設定が既定だからである。誤りを返すと、`newContext()` そのものが失敗する（公開のソースの `crBrowser.ts` と `browserContext.ts`、確認日 2026-12-23）。Puppeteer 26.3.0 は、設定を渡したときだけ送る。
- Puppeteer の `browser.close()` は `Browser.close` を送る。ブラウザだけが落ちると、台帳には異常終了に見える。

## Options

1. **決めた 2 つの命令だけ、中継が意味を直して受ける。効かない部分はイベントで通知する**
2. 誤りを返し、使う側に設定を変えてもらう
3. 止めた命令のすべてに、成功を返す

## Decision

1 を採用する。

| 命令 | 中継がすること |
| --- | --- |
| `Browser.setDownloadBehavior` | 置き場所の指定を捨てる。`deny` はそのまま通す。`allow`・`allowAndName` は、セッションでダウンロードが有効なら本システムの置き場所で通し、無効なら `deny` に直して通す。どちらも成功を返す |
| `Browser.close` | ブラウザには送らない。成功を返し、`session-service` にセッションの終わり（`client_closed`）を求める |

- 直したことは、`<Brand>.commandAdjusted` のイベントで、命令の名前と理由を 1 回だけ通知する。
- ダウンロードが無効なときにページがダウンロードを始めたら、取り消しのイベントと `<Brand>.downloadBlocked` を送る。何も知らせずに消えたように見せない。
- この扱いを増やすには、この ADR の表に行を追加する。`Security.setIgnoreCertificateErrors` のように保護を外す命令は、追加しない。誤りを返す。

ADR-0005 の表の「本システムが使う」の行のうち、`Browser.setDownloadBehavior` だけをこの扱いに替える。守る約束（置き場所を借り手が決められない）は変わらない。

### 採用しなかった理由

- 2 は、「接続先を変えるだけで動く」（[intent.md](../intent.md) の価値 1）を最初の 1 行で壊す。
- 3 は、証明書の誤りを無視できたと思い込ませる。

## Consequences

- 良くなること：Playwright の既定の書き方が動く。終わりの理由が正しく残る。
- 引き受けるコスト：成功の応答と実際の動きが違う命令が 2 つできる。Playwright の `download.path()` は、借り手のサーバーにファイルがないので使えない。取り出しは API で行う（[files.md](../architecture/files.md)）。

## Confirmation

- `cdp-compat`：素の `chromium.connectOverCDP()` と `newContext()` が通る。
- 任意の引数で、ブラウザに渡る置き場所が本システムの値だけになる（PROP-CDP-001）。
