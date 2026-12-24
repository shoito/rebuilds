---
status: proposed
date: 2026-12-21
---

# ADR-0012: テナントの IdP に任せ、端末の証明書で通信を利用者に結ぶ

## Context

ポリシーの条件の多くは「誰が」である（[ADR-0006](0006-policy-model-and-compilation.md)）。顧客の会社は、自社の IdP（Microsoft Entra ID、Okta など）で社員と組を管理している。本システムは、社員のパスワードを持たずに、次のことをする必要がある。

- 社員と組を IdP から取り込み、退職・異動をすぐに反映する。
- 管理者が管理の画面にログインする。
- PoP に来た通信が、どの社員のものかを、1 件ごとの問い合わせなしに決める。

IdP との連携（SAML、OIDC）と取り込み（SCIM）は、他の題材で設計済みである。

- Auth0：企業の接続（[ADR-0017](../../../auth0/docs/decisions/0017-enterprise-connections.md)）、接続の抽象（[ADR-0014](../../../auth0/docs/decisions/0014-connection-abstraction.md)）
- Datadog・Dropbox：SSO と SCIM（[Datadog の ADR-0052](../../../datadog/docs/decisions/0052-identity-sso-scim-keys-and-audit-trail.md)、[Dropbox の ADR-0042](../../../dropbox/docs/decisions/0042-teams-sso-scim-and-plans.md)）

## Options

通信の利用者の決め方：

1. **端末のクライアントの登録の時に IdP でログインし、端末ごとの証明書を出す。通信は証明書で利用者に結ぶ**
2. 通信のたびに、プロキシの認証（Cookie や見出し）で利用者を確かめる
3. 送り元の IP と、IdP のログの対応で推定する

## Decision

1 を既定にし、クライアントのない場合は 2 を使う。3 は、テナントが事務所の送り元の IP を登録したときの「利用者の分からない事務所の通信」の扱いにだけ使う（利用者は決めない）。

### IdP との連携と取り込み

- SAML 2.0 と OIDC で、テナントの IdP にログインを任せる。設計は Auth0 の企業の接続を引き継ぎ、ここでは設計し直さない。
- 社員と組は SCIM 2.0（RFC 7643、RFC 7644）で取り込む。SCIM の受け口は `identity-sync`。取り込んだ社員と組は、制御の面の DB と、ポリシーのバンドルの差分（利用者 → 組のビット集合）として PoP に配る。
- 無効化（退職）の反映：SCIM の無効化から、その利用者の端末の証明書の失効と、PoP の判定への反映まで p95 5 分（NFR-012）。
- 管理の画面のログインも、テナントの IdP で行う。IdP の障害の時の管理者の入口（break-glass）は、テナントごとに 2 人まで、パスキーで持つ（[Auth0 の ADR-0037](../../../auth0/docs/decisions/0037-break-glass-and-admin-roles.md) の形）。

### 端末の登録と証明書

- クライアントの登録の時に、社員がテナントの IdP でログインする。`identity-sync` は、端末の中で作った鍵（TPM・Secure Enclave。取り出せない）に対して、端末の証明書を出す。証明書には、テナント、端末の ID、利用者の ID を入れる。有効期間は 7 日で、クライアントが自動で更新する。更新の時に、利用者が有効で、端末が登録のままかを確かめる。
- 1 台を複数の社員が使う端末（共用の端末）は、OS のログインの利用者ごとに証明書を分ける。
- 端末の状態（会社の端末か、OS の更新、ディスクの暗号化、端末の管理の仕組みへの登録）は、クライアントが報告し、ポリシーの条件の「端末の状態」になる。報告の正しさは、端末の管理の仕組みの API で確かめられる範囲で確かめる（steering-and-client の領域）。

### クライアントのない場合

- PAC と明示のプロキシで来た通信は、最初にテナントの認証のドメイン（`auth-<tenant>.<brand>.<domain>`）へ転送し、IdP でログインさせ、プロキシの認証の Cookie を出す。HTTPS の CONNECT では Cookie を見られないので、テナントはプロキシの名前（なければ登録した事務所の送り元の IP）で決め、利用者は復号の後の転送で付ける Cookie で決める（[ADR-0055](0055-explicit-proxy-authentication.md)）。`Proxy-Authorization` は使わない。

  > 2026-12-23 の注記：初めは「`Proxy-Authorization` の型を使う」と書いていた。ADR-0055 はこの型を採らなかったので、揃えた（DOC-045）。
- 利用者を決められない通信は、テナントの「不明の利用者」の規則で判定する（[ADR-0004](0004-fail-open-and-fail-closed.md)）。

## Consequences

- 良くなること：
  - 通信ごとに IdP に問い合わせず、接続の最初に利用者とテナントが決まる（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。
  - 本システムは社員のパスワードを持たない。
  - IdP と SCIM の設計を、他の題材から引き継げる。
- 引き受けるコスト：
  - 端末の鍵の扱いは OS ごとに違う。古い端末（TPM のない機種）は、ソフトウェアの鍵になり、守りが弱い。
  - SCIM を使わない顧客は、無効化の反映が遅れる（ログインの時の確かめだけになる）。
  - 明示のプロキシの認証は、アプリ（ブラウザ以外）によっては動かない。

## Confirmation

- 試験：SCIM の無効化の後、5 分以内に、その利用者の端末の接続が拒まれる（見張りのテナントで常時）。
- 拒否の側のテスト：失効した証明書、別のテナントの証明書、期限切れの証明書、端末の ID の違う証明書で、トンネルを張れない。
- レビュー：SAML・OIDC・SCIM の実装が、Auth0 と Datadog の題材の ADR の検査の項目を満たす。
