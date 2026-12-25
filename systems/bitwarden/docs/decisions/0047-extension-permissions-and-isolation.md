---
status: proposed
date: 2026-12-23
---

# ADR-0047: 拡張は https のページに小さな部品だけを常駐させ、ページ側の部品を信用しない

## Context

自動入力、保存の提案、パスキーは、どれもページの中に部品を要する。拡張の権限が広いほど、拡張が乗っ取られたときの被害が大きい。

- `activeTab` は、利用者が拡張を呼び出した時だけ、開いているタブへの一時的な権限を与える。ほかのオリジンへ移ると消える（[activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)、2026-12-23 に確認）。
- 保存の提案は、利用者が送信する前から見ている必要がある。パスキーは、ページが動き出す前に中継を置く必要がある（[ADR-0042](0042-extension-passkey-interception.md)）。どちらも `activeTab` では間に合わない。
- ページから読める拡張のファイル（web accessible resources）があると、拡張を入れていることをサイトに知られうる（[Web accessible resources](https://developer.chrome.com/docs/extensions/reference/manifest/web-accessible-resources)、同日に確認）。

## Options

1. **https のページには小さな部品を常駐させ、http のページは利用者の操作時だけ触る**
2. すべてを `activeTab` にし、保存の提案とパスキーを、利用者が入れた時だけ広げる
3. すべてのページに、画面も含めた大きな部品を置く

## Decision

1 を採用する。

- 権限は、`https://*/*`、`activeTab`、`scripting`、`storage`、`offscreen`、`webNavigation`、`contextMenus`、`idle`、`alarms`、`clipboardWrite`、`clipboardRead` だけにする。`tabs`、`cookies`、`webRequest`、`history`、`nativeMessaging`、`webAuthenticationProxy` を求めない。追加するときは、この ADR を変える。
- `clipboardRead` は、30 秒後に「自分が入れた値か」を見るためだけに使う（[ADR-0010](0010-unlocked-state-and-lock.md)）。
- 常駐する部品は、欄の有無を見る、送信を通知する、パスキーを中継する、の 3 つだけ。画面、辞書、`vault-core`、外部のライブラリを入れない。大きさは圧縮して 30 KB までにする（暫定値）。
- **content script からのメッセージは、敵のものとして扱う。** 受ける種類を一覧（DT-MSG-001）で持ち、形を検査し、保管庫の一覧・検索・値の表示に当たる種類は、content script からは受けない。
- ページから読める拡張のファイルを 1 つも置かない。`externally_connectable` を書かず、Web のクライアントや別の拡張からの接続を受けない。
- 2 は保護としては最も狭いが、保存の提案とパスキーという主な機能が、許可を求める画面の後ろに隠れる。3 は、ページから触れる面が広がる。

## Consequences

- 良くなること：ページ側の部品が乗っ取られても、取れるのは、利用者がその文書に入れると決めた値だけになる。
- 引き受けるコスト：インストール時に「すべてのサイトのデータの読み取りと変更」に当たる警告が出る。なぜ必要かを、入れる前のページで説明する。http のサイトでは、保存の提案とパスキーが動かない。

## Confirmation

- マニフェストの検査：権限、ページから読めるファイル、`externally_connectable` を CI で一覧と比べる。
- ファジング：content script からの任意のメッセージで、値・一覧・件数が返らない（PROP-EXT-001）。
- 大きさの検査：常駐する部品が 30 KB を超えたら CI で落とす。
