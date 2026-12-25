---
status: accepted
date: 2026-09-28
---

# ADR-0035: セッションは HttpOnly のクッキーで、使わないまま 30 日で切れ、絶対の期限は置かない。ワークスペースへの入り口は同期のチケットで、発行時にメンバーシップ・状態・ログインの制限を確認する。取り消しと停止は Valkey で Gateway に通知して 5 秒以内に切り、5 分ごとに確認し直す。Electron はシステムのブラウザでログインし、PKCE の形でコードを交換する

## Context

クライアントは WebSocket で Gateway につなぎ、最初のメッセージで 60 秒・1 回限りのチケットを送る（[ADR-0009](0009-sync-gateway-protocol.md)）。チケットの発行は認証の領域に任されていた（sync-engine.md の Story の `sync-ticket`）。

決めることは次のとおり。

- セッションの期限。本家は使わないセッションを 30 日で切る（[Security & Access](https://linear.app/docs/security-and-access)、2026-09-28 に確認）。この題材のクライアントは、7 日のオフラインの後も outbox を送れる必要がある（NFR-004）。
- ワークスペースの入り口で何を確認するか。アカウントのログインは全体で 1 つだが、ワークスペースごとにログイン手段の制限がある（本家は Business 以上。[Login methods](https://linear.app/docs/login-methods)、2026-09-28 に確認）。
- 長く続く WebSocket の接続に、セッションの取り消しとメンバーの停止をどう適用するか。本家の停止は「すぐにすべてのアクセスを失う」（[Members and roles](https://linear.app/docs/members-roles)、2026-09-28 に確認）。
- Electron でのログイン。本家のデスクトップはパスキーを使えない（Security & Access）。Google は埋め込みの WebView からの OAuth を拒否する（[Google Developers Blog](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)、2026-09-28 に確認）。

## Options

入り口の確認：

1. **チケットの発行時に、`users` の行（メンバーか、状態）とワークスペースのログインの制限を確認する**
2. ログイン時に、全ワークスペースの制限を確認する
3. Gateway が接続のたびに確認する

取り消しの適用方法：

- a. **Valkey の通知で即座に切り、5 分ごとにまとめて確認し直す**
- b. 次の再接続まで待つ
- c. 接続ごとに短い期限を持たせ、切れる前に取り直させる

Electron のログイン：

- x. **システムのブラウザでログインし、ディープリンクで返した 1 回限りのコードを PKCE の形で交換する**
- y. Electron のウィンドウの中でログイン画面を開く

## Decision

1・a・x を採用する。詳細は [accounts-and-auth.md](../architecture/accounts-and-auth.md) の 6 節。

- セッションのクッキーは HttpOnly・Secure・`SameSite=Lax`。状態を変える API は `Origin` を確認する。使わないまま 30 日で切れる（`expiresIn` 30 日、`updateAge` 1 日）。絶対の期限は MVP では置かない。重い操作には 1 日以内のログインを求める。
- セッションが切れてもローカル DB と outbox は消さない。ログインし直せば続けられる。
- `POST /sync/ticket` は DT-AUTH-002 で決める：セッションがない → `401`。`User` がない → `404`。停止 → `403 forbidden`（ローカル DB を消す）。ログイン手段が制限を満たさない → `403 login_method_required`。それ以外 → チケット。セッションに `amr`（ログイン手段）を持つ。
  > 2026-09-28 の注記：最初の行に「セッションに `wipe_requested` がある → `401 wipe_required`（ローカル DB を未送信を確認せずに消す）」を追加した（[ADR-0046](0046-device-data-no-app-encryption-and-remote-wipe.md) のリモート消去。[accounts-and-auth.md](../architecture/accounts-and-auth.md) の 6.3 節）。ワークスペースが `pending_deletion` のときも停止と同じ `403 forbidden` にする。
- 取り消し・停止は Valkey の `auth:revoked`・`auth:member_removed` で Gateway に通知し、該当の接続に `kick: session_revoked`・`kick: forbidden` を送る。目標は p99 5 秒。Gateway は 5 分ごとに、接続のセッションの有効をまとめて確認する。
- ログアウトの既定は「この端末だけ」。すべての端末からのログアウトを別に置く。本家はすべてを切るが、他の端末の未送信の outbox を送れなくしないため。
- Electron は、システムのブラウザでログインし、`challenge = SHA-256(verifier)` に結んだ 60 秒・1 回限りの `code` をディープリンクで受け、`verifier` と一緒に交換してセッションを得る（RFC 7636 の考え方）。
- 2 を採らない理由：ログイン後にワークスペースの制限が変わっても効かない。ログイン画面でワークスペースの制限を示すと、ワークスペースの有無が分かる。
- 3 を採らない理由：再接続の殺到のたびに、認証サービスと DB に確認が集まる。チケットの発行で 1 回確認すれば足りる。
- b を採らない理由：本家の「すぐに失う」を満たせない。WebSocket は何日もつながりうる。
- c を採らない理由：全接続の取り直しの負荷が常にかかる。オフラインの後の再接続の流れが複雑になる。
- y を採らない理由：Google の OAuth が拒否されうる。ログイン画面の中身を Electron のウィンドウで扱うと、資格情報の扱いの範囲が広がる。

> 2026-12-24 の注記：取り消しで確認のコピーを消すだけだと、その前に行を読んでいたリクエストが古いコピーを書き、最長 5 分、チケットを取り直せた。キャッシュは、先に「作りかけ」の印を置いて writer から作り、印が消えていたら作らない。消す処理は、`narrowing_outbox` の行からやり直す（[accounts-and-auth.md](../architecture/accounts-and-auth.md) の 6.2・6.4 節）。

## Consequences

- 良くなること：
  - 停止・取り消しが、長い接続にも数秒で効く。
  - ワークスペースのログインの制限が、入り口の 1 か所で強制される。
  - Electron でも、Google とパスキーでログインできる。
  - 長いオフラインの後も、ログインし直せば outbox を送れる。
- 引き受けるコスト：
  - 絶対の期限がないので、盗まれたセッションは使われ続ける限り有効。本人のセッション一覧と取り消し、新しい端末のログイン通知で抑える。Enterprise の設定で絶対の期限を追加する。
  - Valkey の通知を取りこぼすと、最大 5 分、取り消したセッションの接続が残る。
  - Electron のログインが、ブラウザとアプリを行き来する手順になる。

## Confirmation

- 表駆動テスト：DT-AUTH-002 の全行。
- プロパティベーステスト：PROP-AUTH-001（チケットの 1 回限り）、PROP-AUTH-002（入り口の一致）。
- 結合テスト：取り消し・停止から切断まで 5 秒以内。Valkey の通知を落としても 5 分で切れる。
- E2E：Electron のログインの経路。
- 本番：取り消し・停止から切断までの p99、5 分の確認で切った数。
