---
status: proposed
date: 2026-12-23
---

# ADR-0066: 見えない引き渡しは、借り手の接続を外して掃除し、返す前に欄を消す

## Context

[ADR-0008](0008-live-view-and-control-lock.md) は、見えない引き渡しの始めに、仕込まれたスクリプトを外し、読み込み直すと決めた。手順を細かく見ると、次の抜けがある。

- 借り手が登録したものは、`Page.addScriptToEvaluateOnNewDocument` と `Runtime.addBinding` だけではない。要求を書き換える `Fetch`、イベントの受け取りもある。1 つずつ外すと、漏れる。
- 借り手は、`Fetch` で偽の応答を返せる。Service Worker や HTTP の写しに、偽のスクリプトを残せる。読み込み直しても、それが動く。
- 送信の結果の画面を読み込み直すと、**同じ送信がもう一度起きる**ことがある。支払いなら 2 重になる。
- 人が返した時、入力した値が欄に残っていれば、エージェントが読める。

Chromium のソースでは、登録したスクリプトは CDP のセッションごとに持ち、セッションを切り離すと、そのセッションの部品が片付けられる（[devtools_session.cc](https://chromium.googlesource.com/chromium/src/+/HEAD/third_party/blink/renderer/core/inspector/devtools_session.cc)・[inspector_injected_script_manager.cc](https://chromium.googlesource.com/chromium/src/+/HEAD/third_party/blink/renderer/core/inspector/inspector_injected_script_manager.cc)、確認日 2026-12-23）。

## Options

1. **借り手の CDP のセッションを全部切り離し、写しを消して読み込み直す。返す前に、人の入力した欄を消す**
2. 登録を 1 つずつ外し、イベントを中継で捨てる
3. 新しい `BrowserContext` を作り、人はそこでログインする

## Decision

1 を採用する。

### 始め

1. 操作権を人に移す（[ADR-0065](0065-control-transfer-barrier.md)）。画面の記録を止める。
2. 借り手の CDP のセッションを、ブラウザから切り離す。借り手には、仮の番号のまま見せる。
3. Service Worker を止めて登録を消し、HTTP の写しを消し、Service Worker を通さない設定にする。
4. 今のページの出どころで分ける（DT-CTL-003）。`GET` で来たページは、写しを使わずに読み込み直す。送信の結果などは、読み込み直さない。
5. 終わったら、人の入力を開ける。5 秒で終わらなければ、人に「掃除できなかった」と出し、続けるかを選ばせる。

### 返す時

1. 人が入力した欄（中継が、要素の番号で覚えている）のうち、まだ文書の中にあるものを調べる。
2. 残っていれば、人に数を見せる。既定は「消して返す」。「残して返す」も選べる。
3. 借り手の CDP のセッションを付け直し、`<Brand>.handoffComplete` を送る。前に有効にした領域と登録は**戻さない**。借り手が、もう一度設定する（[cdp-gateway.md](../architecture/cdp-gateway.md) の 4.6 節）。
4. 期限切れでは、人に聞けない。欄を必ず消す。

### 残る抜け

- サイトの保管庫（`localStorage`、IndexedDB）に仕込まれたものは消さない。消すと、ログインの途中の状態も消える。サイトがそれをスクリプトとして動かす作りなら、入力を写せる。
- サイト自身のスクリプトが、入力を画面や保管庫に写したものは残る。
- ログインの後の Cookie は、借り手が読める。これは、引き渡しの目的そのものである。

### 退けた理由

- 2 は、外し忘れが漏れになる。
- 3 は、抜けがいちばん少ない。だが、途中まで進んだ画面（支払い、2 つ目の確認）を続けられない。ログインだけの用途として、後で足す候補にする。

## Consequences

- 良くなること：外し忘れが起きない。切り離したセッションには、イベントが届きようがない。
- 引き受けるコスト：
  - Service Worker の登録を消すので、オフラインの機能や通知が止まるサイトがある。
  - 前の設定が消えるので、Puppeteer・Playwright の同じ `page` は、返した後に動かないことがある（未検証。`cdp-compat-poc`）。動かなければ、借り手はつなぎ直す。つなぎ直しは、見える引き渡しとの違いとして文書に書く。

## Confirmation

- PROP-CTL-003：始めから返すまでの間、借り手に届くのは、`<brand>.control_held` と、終わりの知らせだけである。
- 仕込みの集まり：登録したスクリプト、呼び出しの口、`Fetch`、偽の Service Worker、写しに残した偽のスクリプト。どれも入力を受け取れない。
- 送信の結果の画面で引き渡し、`site-sim` が受けた送信の数が 1 のまま。
