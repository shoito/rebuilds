---
status: proposed
date: 2026-12-23
---

# ADR-0037: 見るだけの接続と引き渡しの間の命令を、効果で絞る

## Context

- 札には `operate` と `read` がある（[ADR-0081](0081-session-connect-token.md)）。`read` で何を送れるかは、まだ決まっていない。
- 本家は、接続に `{"mode":"readonly"}` を付けると、読むだけの CDP の命令に絞る（[CDP](https://developers.cloudflare.com/browser-run/cdp/)、確認日 2026-12-23）。その命令の一覧は、文書に見つからなかった（未検証）。
- 人が操作権を持つ間、自動の側が前に行った設定が、人の操作のじゃまになる。`Fetch` を有効にしたスクリプトは、人が開いたページの要求を止めたままにする。続きを送る命令は、操作権がないので届かない。

## Options

1. **効果（[ADR-0035](0035-cdp-command-table-and-effects.md)）で通す範囲を決め、止まったものは中継が代わりに進める**
2. 引き渡しの間も、続きを送る命令だけは通す
3. 引き渡しのたびに、自動の側の接続を切る

## Decision

1 を採用する。

- `read` の接続には、`conn` と `read` だけを通す。`secret_read` は通さない。見せたいのは画面であり、ログインの状態ではない。
- 普通の引き渡しの間、自動の側には `conn`・`read`・`secret_read` を通す。見えない引き渡しの間は、何も通さない。
- 自動の側が止めうるもの（`Fetch` で止まった要求、待たせた新しいタブ、デバッガーの停止）は、中継が代わりに、変更なしで進める。一覧は [cdp-gateway.md](../architecture/cdp-gateway.md) の DT-CDP-3 に置く。
- `read` の接続は、`Network` の領域を使えない。要求の見出しに Cookie が入るからである。

> 仮の扱い（2026-12-23）：`read` の接続では、DOM とページの中身を返す命令も使えない（`secret_read` にした）。隠した欄の値が入るからである。確認：セキュリティと Dev（DOC-071。[cdp-gateway.md](../architecture/cdp-gateway.md) の 4.3.1 節）。

### 退けた理由

- 2 は、`Fetch.continueRequest` で送り先や本文を変えられる。人の操作の中身を、スクリプトが書き換えられる。
- 3 は、普通の引き渡しで画面を見る用途を失う。スクリプトも壊れる。

## Consequences

- 良くなること：引き渡しで画面が固まらない。見るだけの札が漏れても、Cookie は読めない。
- 引き受けるコスト：
  - Puppeteer と Playwright は、`read` の接続では動かない（つなぐ時に `write` の命令を送るため）。
  - 引き渡しの間は、`Fetch` で作った代わりの応答や認証の差し込みが効かない。ページの見え方が変わることがある。

## Confirmation

- DT-CDP-2 と DT-CDP-3 の全行。
- 結合：`Fetch` を有効にしたスクリプトがつながったまま、人が 3 ページを移動でき、要求が 1 つも止まったままにならない。
