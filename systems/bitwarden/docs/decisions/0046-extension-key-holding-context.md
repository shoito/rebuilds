---
status: proposed
date: 2026-12-23
---

# ADR-0046: 拡張の鍵は、Chrome では offscreen の文書、ほかでは背後のページが持つ

## Context

[ADR-0010](0010-unlocked-state-and-lock.md) は、解錠中の鍵を「`offscreen` の文書か背後の処理の WebAssembly のメモリ」に置き、`storage.session` を備えとした。どのブラウザでどれを使うかは残した。

- Chrome の背後の処理（service worker）は、30 秒使わないと止まり、変数を失う（[Service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)、2026-12-23 に確認）。
- `offscreen` の文書は、1 つの拡張に 1 つだけ開ける。音の再生理由を除き、寿命の上限はない。使える拡張の API は `runtime` だけである（[offscreen](https://developer.chrome.com/docs/extensions/reference/api/offscreen)、同日に確認）。
- Firefox は、背後の処理に service worker を使えず、文書として動かす。Safari は、既定では文書として動かす（[background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)、同日に確認）。
- `storage.session` は、ディスクに書かれず、既定では content script から見えない（[chrome.storage](https://developer.chrome.com/docs/extensions/reference/api/storage)、同日に確認）。

[ADR-0001](0001-platform-and-stack.md) は、鍵の値を JavaScript の変数に出さないと決めた。`storage.session` に置くには、一度は出すことになる。

## Options

1. **長く生きる文書の WebAssembly に鍵を置く。`storage.session` は、その文書が止まるブラウザでだけ使う**
2. どのブラウザでも `storage.session` に置き、使うたびに読み出す
3. 止まるたびに施錠し、解錠をやり直させる

## Decision

1 を採用する。

| ブラウザ | 鍵を持つ所 | `storage.session` |
| --- | --- | --- |
| Chrome、Edge など | `offscreen` の文書の中の専用の Worker（理由は `WORKERS` と `CLIPBOARD`） | 使わない |
| Firefox、Safari | 背後のページ内の専用の Worker | 背後のページが 15 分の途中で止まると PoC で分かった場合だけ使う |

- `storage.session` に置くのは、`account_key` と施錠の時刻だけ。項目の中身、`collection_key`、マスターパスワードから導いた値は置かない。読める範囲は、拡張の画面と背後の処理だけにする。使うときは、ADR-0001 の「鍵を JavaScript に出さない」の例外として、暗号担当の承認を取る。
- **施錠の時刻は、時計の絶対の時刻で持つ。** 開くたび、使うたびに比べる。過ぎていたら、使わずに消す。タイマーが動かなかったことを、解錠を続ける理由にしない。
- 鍵を持つ所が落ちたら、施錠として扱う。何も知らせずに開き直さない（表の例外の場合を除く）。

- **表の例外（`storage.session`）は使わない**（2026-12-26 に決定）。鍵を持つ所が止まったら、どのブラウザでも施錠する。解錠のやり直しは増えうるので、`extension-memory-poc` で回数を測る。多ければ、例外を改めて検討する。その時は `vault-core` が鍵のバイト列を返す口も必要になり、[crypto-core.md](../architecture/crypto-core.md) の「鍵のバイト列を返す関数を持たない」も変わるので、先に暗号のレビュー（CR-40）を受ける。

- 2 は、鍵がいつも JavaScript から読める形になる。3 は、日に何度も 15 文字以上のパスワードを打たせ、短いパスワードへの圧力になる。

## Consequences

- 良くなること：Chrome では、鍵が WebAssembly のメモリから出ない。
- 引き受けるコスト：ブラウザごとに 2 つの形を試験する。メモリの圧迫で文書が消えると、予定より早く施錠になる。

## Confirmation

- `extension-memory-poc`（E5 の前）：3 つのブラウザで、15 分間に鍵を持つ所が止まる回数、スリープからの復帰、更新後を測る。
- 表駆動：DT-LOCK-001（[web-client-and-extension.md](../architecture/web-client-and-extension.md) の 4.4 節）。
- 検査：`storage.local`・`storage.sync`・ディスク上の拡張の保存場所に、目印の AK がない。
