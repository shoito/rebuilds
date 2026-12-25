---
status: proposed
date: 2026-12-23
---

# ADR-0038: 入力の値は、文書に結び付けた経路で渡す

## Context

[ADR-0008](0008-autofill-and-passkey-origin.md) は、オリジンをブラウザの情報から取り、渡す前にもう一度確認すると決めた。どの情報を使い、どう渡すかは決めていない。

危ないのは、確認してから渡すまでの間である。タブやフレームの番号は、ページが移っても変わらない。番号だけを宛先にすると、確認した後に開いた別のページへ値が届きうる。

- MDN は、`frameId` はフレームを指すだけで中の文書を指さず、この競合のために `documentId` を追加したと書く。移った後の `documentId` への操作は、別の文書へ届かずに失敗する（[Work with documentId](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId)、2026-12-23 に確認）。
- 送り手の `origin` は、`about:blank` では URL と違い、`sandbox` の iframe では中身のない値になりうる（[runtime.MessageSender](https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender)、同日に確認）。

## Options

1. **content script が開いた接続（`runtime.Port`）を、文書 1 つに結び付けた経路として使う。`documentId` が取れる環境では、それも照合する**
2. タブとフレームの番号を宛先にして送る
3. 値を入れた関数を `scripting.executeScript` で差し込む

## Decision

1 を採用する。

1. 利用者が操作したら、拡張はそのタブの各フレームで content script を起こす。content script は接続を開き、入力欄の候補の説明だけを送る。
2. 拡張は、接続の `sender.origin`・`sender.documentId`・`sender.frameId` を記録する。**content script が本文で言う URL は、判定に使わない。**
3. フレームの親をたどり、祖先のすべてのオリジンを集める。1 つでも分からなければ「違うオリジン」として扱う。
4. `origin-match` が DT-FILL（[autofill.md](../architecture/autofill.md) の 4.2 節）で決める。確認が必要なら、拡張のポップアップで聞く。
5. 渡す直前に、同じ接続が開いていること、`documentId` と祖先の並びが 3 と同じことを確認し、その接続へ 1 件の値を送る。どれかが違えば、値を送らず最初からやり直す。
6. content script は、入力欄がまだ同じ文書にあり、見えていることを確認して入れる。終わったら接続を閉じる。

- 1 回の操作経路は 60 秒で閉じる（暫定値）。確認のウィンドウを開いたまま放置した操作を後から通さない。
- `use_item`（[ADR-0013](0013-agent-boundaries.md)）は、値を呼び出し元に返さない。値を受け取るのは、経路の部品だけである。
- 2 は、上の競合がそのまま残る。
- 3 は、`documentIds` を指定すれば Chrome では安全だが、Safari と Firefox のどのバージョンから使えるかを文書のページで確認できなかった（**未検証**）。ブラウザごとに保護の形が分かれる。
- 1 の `sender.documentId` が使えるバージョンも**未検証**。`fill-channel-poc` で確認する。

## Consequences

- 良くなること：確認した文書と、値を受け取る文書が同じになる。
- 引き受けるコスト：確認の間にページが移ると、最初からやり直しになる。
- 残存リスク：正しい文書に差し込まれた悪いスクリプトは、入力した値を読める（ADR-0008）。

## Confirmation

- 性質（PROP-FILL-002）：判定の後、渡す前に、移動・再読み込み・フレームの差し替え・祖先の変更を任意に挟んでも、値が別の文書に届かない。
- `fill-channel-poc`（E7 の前）：Chrome・Firefox・Safari で、移動した時に接続が閉じること、`sender.origin` と `documentId` が取れること、戻る操作で復元したページの動きを確認する。取れない環境では、確認を必須にするか入力を止める。
