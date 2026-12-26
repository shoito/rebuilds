---
status: accepted
date: 2026-09-28
---

# ADR-0013: 成り代わりは権限を広げず、承認・権限変更・エクスポートをさせない。テナントの SSO は複数の IdP を持ち、SP 起点を既定にし、非常用の管理者を残す

詳細は [access-control.md](../architecture/access-control.md) の 3.5・8・9 節。

## Context

テナントの管理者は、利用者からの「見えない」「押せない」の問い合わせに答えるため、その利用者の画面を確認したい。本家は成り代わりの機能を持ち、成り代わった相手と実際の人の両方を監査の表に残せる（[Enable impersonation tracking in audit logs](https://www.servicenow.com/docs/r/platform-security/enable-impersonation-tracking-audit-logs.html)、2026-09-28 に確認）。一方で、承認は J-SOX の証跡であり、他人が成り代わって答えてはいけない（[intent.md](../intent.md)）。

日本の企業の多くは、Microsoft Entra ID などの IdP で SSO を求める。本家は、SAML 2.0・OIDC の IdP を最大 10 までログイン画面に並べ、SSO の時に利用者を作ってグループに入れられる（[Multi-Provider single sign-on (SSO)](https://www.servicenow.com/docs/r/zurich/platform-security/authentication/c_MultipleProviderSingleSignOn.html)、2026-09-28 に確認）。成り代わりには専用ロール（impersonator）が必要である（[Impersonate a user](https://www.servicenow.com/docs/r/platform-administration/user-administration/t_ImpersonateAUserInUI16.html)、2026-09-28 に確認）。

## Options

### 成り代わり

1. **専用ロール、昇格、相手のロールが本人のロールの部分集合のときだけ、60 分、承認・権限変更・エクスポートを禁止**
2. 管理者なら誰にでも成り代われる。操作の制限なし
3. 成り代わりを持たない。「利用者として見る」の読み取り専用の表示だけ

### SSO の起点

- a. **SP 起点を既定、IdP 起点はテナントが明示的に有効にする**
- b. 両方を既定で受ける

### SSO の強制

- x. **強制しても `break_glass` の管理者を 2 人まで残す**
- y. 強制したらパスワードのログインを完全に止める

## Decision

1、a、x を採用する。

- 成り代わりの開始は DT-IMP-001 で決める。相手が本人の持たないロールを 1 つでも持てば拒否する。
- 成り代わりの間の書き込みは、履歴に相手と本人の両方を残す。承認の回答、ACL・ロール・グループ・SSO の変更、エクスポート、トークンの作成、本人確認の設定変更を禁止する。
- 相手は「最近の成り代わり」を見られる。
- テナントは最大 10 の IdP を持つ。利用者の対応付けは `(idp, subject)` を正本にし、メールアドレスでの紐付けは確認済みのドメインだけにする。ロールは IdP から直接付けず、グループを通す。
- `sso_required` でも、`break_glass` の管理者（最大 2 人、パスワード＋MFA）はログインでき、ログインのたびに管理者全員に通知する。
- （2026-12-26 に追加）OIDC の IdP との通信（設定の文書の取得、認可コードの交換、公開鍵の取得）は、App から直接行わず、内部への経路を持たない `notifier-egress` に渡す。IdP の URL は、テナントの管理者が登録する値だからである（[infrastructure.md](../architecture/infrastructure.md) の 2.4 節）。

2 を採らない理由：成り代わりで、自分の持たない権限（ACL の管理など）を得られる。承認の証跡が他人の操作で作れる。

3 を採らない理由：書き込みの画面（保存できるか）を確認できず、問い合わせの多くに答えられない。

b を採らない理由：IdP 起点の応答は要求と結び付かず、応答の横取り・再送の影響が大きい。Entra ID の「マイアプリ」からの起動を求めるテナントだけが有効にする。

y を採らない理由：IdP の障害や証明書の失効で、テナントが設定を直す手段を失う。

## Consequences

- 良くなること：
  - 成り代わりが権限の抜け道にならない。
  - IdP の障害のときも、テナントが自分で直せる。
- 引き受けるコスト：
  - 担当者が承認画面の動きを成り代わりで最後まで確認できない（回答の直前で止まる）。開発のテナントで、承認者の本人のテスト用利用者で確認する。
  - `break_glass` の資格情報の管理を顧客に任せる。

## Confirmation

- 決定表 DT-IMP-001・DT-SSO-001。
- プロパティベーステスト PROP-ACL-006（成り代わりは広げない）。
- SAML の攻撃の試験（署名の包み替え、アサーションの再送、`Audience` の違い、外部実体）を E3 の必須のチェックにし、E12 の外部ペンテストの範囲に入れる。
