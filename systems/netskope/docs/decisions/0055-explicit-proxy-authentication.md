---
status: proposed
date: 2026-12-21
---

# ADR-0055: 明示型プロキシで、テナントと利用者を決める形

## Context

クライアントのない端末（個人の端末、クライアントを入れられない場所）は、PAC と明示型プロキシ（`proxy.<brand>.<domain>`）で受ける（[ADR-0003](0003-steering-tunnel-and-pop-selection.md)）。利用者は IdP への転送と Cookie で決める。ただし HTTPS の CONNECT では Cookie を見られないので、明示型プロキシの認証の型は identity-and-provisioning の領域で決める、としている（[ADR-0012](0012-identity-federation-and-user-binding.md)）。

- テナントは接続の最初の 1 か所で決める（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。CONNECT の時点で端末証明書はない。TLS を復号するリーフ証明書はテナントの CA で作るので、復号前にテナントが必要である。
- ブラウザがプロキシに対して話せる認証は、Basic・Digest・NTLM・Negotiate などに限られる。Basic はパスワードを毎回送らせることになり、本システムは社員のパスワードを持たない（[ADR-0012](0012-identity-federation-and-user-binding.md)）。
- 本家は、SAML のフォワードプロキシの認証で、ブラウザとの間に Cookie（cookie surrogate）を置くか、送信元の IP（IP surrogate、既定で有効）で利用者を結ぶ。cookie surrogate はブラウザごとに IdP の認証が要り、端末の情報を持たない（[identity-and-provisioning.md](../architecture/identity-and-provisioning.md) の 3 節）。
- 個人の端末は、S1 では PAC と明示型プロキシで、ブラウザの通信だけ受ける（P7。2026-12-23 に PM が決定。L5 の結論で見直す）。

## Options

1. **テナントはプロキシの名前（TLS でつなぐプロキシの SNI）で決め、利用者は復号した後の転送で付ける Cookie で決める。復号しない通信は、テナントが有効にしたときだけ送信元の IP で結ぶ**
2. `Proxy-Authorization: Basic` で、IdP のパスワードを受けて IdP に確認する
3. 送信元の IP だけで結ぶ（ログイン後、同じ IP の通信を同じ利用者にする）

## Decision

1 を採用する。

### テナント

- テナントごとの PAC（`pac-<tenant>.<brand>.<domain>`）は、プロキシを `HTTPS proxy-<tenant>.<brand>.<domain>:443` として返す。ブラウザはプロキシに TLS でつなぎ、SNI の名前でテナントが決まる。名前とテナントの対応は全テナントで重ならない（DB の制約）。
- ブラウザが TLS でつなぐプロキシ（PAC の `HTTPS` の型）を使えない場合は、テナントが登録した事務所の送信元の IP でテナントを決める（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。どちらでも決まらない接続は、どのテナントの規則も適用せずに止める。
- 主なブラウザが PAC の `HTTPS` の型を使えるかは **未検証**。E11 の `explicit-proxy-auth` の最初に、Chromium・Firefox・WebKit で確認する。

### 利用者

- テナントが決まった CONNECT は、復号しない規則（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）に当たらなければ復号する。復号した最初のリクエストに利用者の Cookie（`<brand>_pa`。送信先のドメインに付く）がなければ、プロキシは次の転送で付ける。
  1. 元の URL を覚え、`auth-<tenant>.<brand>.<domain>` へ 302 で転送する。
  2. 認証のドメインは、自分のドメインの Cookie があれば IdP に回さず、なければテナントの IdP（SAML・OIDC）でログインさせる。
  3. 認証のドメインは、1 回だけ使える短いコード（有効 60 秒）を付けて、元のドメインの予約のパス（`/.<brand>-auth`）へ 302 で戻す。
  4. プロキシは予約のパスのリクエストを送信先へ送らずに受け、コードを確認し、送信先のドメインに `<brand>_pa` を付けて元の URL へ 302 で戻す。
- `<brand>_pa` の中身は、テナント、`user_ref`、発行の時刻、期限（12 時間）で、テナントごとの鍵の HMAC で守る。`Secure`・`HttpOnly`・`SameSite=Lax` を付ける。送信先へ送るリクエストからは、この Cookie を取り除く。
- プロキシは Cookie を使うたびに、ID の層（[ADR-0053](0053-scim-intake-and-identity-delta.md)）で利用者が `active` かを確認する。無効化された利用者の Cookie は、期限の前でも効かない（NFR-012）。
- 復号しない通信と、ブラウザ以外のアプリの通信は、Cookie を見られない。既定では「不明な利用者」の規則で判定する（[ADR-0004](0004-fail-open-and-fail-closed.md)）。テナントが有効にしたときだけ、`(テナント, 送り元の IP)` を、その IP で直近に Cookie で認証した利用者に 30 分結ぶ（IP の結び付け）。送信元の IP が複数の社員で共有される事務所の NAT では誤るので、テナントが登録した事務所の IP の範囲では使えない。

> 決定（2026-12-23）：「既定では不明な利用者の規則で判定する」のは、テナントが登録した事務所の IP の範囲だけにする。範囲外では、利用者が決まらない通信を、障害時プロファイルによらず止める。今のままだと、プロキシの名前を知る外の人が、本システムの IP から出られるためである。順は [identity-and-provisioning.md](../architecture/identity-and-provisioning.md) の 4.5 節（DT-ID-003）（DOC-097）。

- 端末の状態は分からないので、明示型プロキシの通信の端末の状態は「管理されていない」とする。

### 他の案を選ばなかった理由

- **2**：本システムが社員のパスワードを受けることになる。多くの IdP は多要素の認証を求め、Basic では答えられない。
- **3**：本家は既定で IP を使うが、日本の事務所や自宅の回線で NAT を共有すると別の社員の通信を取り違える。既定にせず、テナントが選んだときだけの補いにする。

## Consequences

- 良くなること：
  - 社員のパスワードを受けずに、ブラウザの通信を利用者に結べる。
  - 無効化が Cookie の期限を待たずに効く。
  - テナントの決定が、接続の最初の 1 か所（プロキシの名前か、事務所の IP）に保たれる。
- 引き受けるコスト：
  - 新しい送信先のドメインごとに、最初のリクエストで 2 回の転送が入る（IdP のログインは 12 時間に 1 回）。最初のリクエストの遅れが増える。
  - POST のリクエストが最初に来たときは、転送で本文を失う。最初のリクエストが POST なら、転送の代わりに注意の画面（再読み込みを促す）を返す。
  - ブラウザの追跡の防止の機能が Cookie を止めると、毎回の転送になりうる（互換性テストで確認する）。

## Confirmation

- 結合：`saas-sim` と Playwright（Chromium・Firefox・WebKit）で、転送の流れ、Cookie の取り除き、POST が最初のときの注意の画面、無効化後の拒否を確認する。
- 異常系のテスト：別のテナントの鍵の Cookie、期限切れの Cookie、使い終えたコード、別のドメインの予約のパスに来たコードで、利用者が決まらない。
- 異常系のテスト（DT-ID-003）：登録した事務所の範囲外から、Cookie も IP の結び付けもない接続で、認証のドメインと IdP のほかへ出られない。
- プロパティベーステスト（PROP-ID-003）：任意の接続の列で、Cookie から決めた利用者のテナントが、プロキシの名前（か事務所の IP）で決めたテナントと一致する。
