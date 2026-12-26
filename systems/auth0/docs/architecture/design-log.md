# Design log: Auth0

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

記録は README.md から本文のまま移したもので、本文内の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-27：既定案

PM の方針（本家 Auth0 に寄せる、既定案で進める）により、統合工程で次のとおり決めた。法務の判断が必要なものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に集めた。計測・PoC・選定で決めるものは、下の「持ち越し」に置いた。

- **ADR の状態**：基盤の ADR（0001〜0005）を、他の題材と同じく `accepted` にした（2026-09-27）。先に、ADR-0005 の NFR の番号（リージョン障害は NFR-006）と縮退の表（漏えいしたパスワードの照合、Actions の実行基盤、LDAP のコネクタ、エンタープライズの IdP）を直し、ADR-0004 を ADR-0025 に揃えた。intent.md も `accepted` にした。
- **本家の名前・接頭辞を使わない**（リポジトリ共通の ADR-0006）。ヘッダー・Cookie・ドメイン・接頭辞・クレームの名前空間は `<Brand>`・`<brand>`。本家から移るテナントの `auth0|...` の `user_id` は、テナントの顧客データとして受け取り、そのまま `sub` にする（本システムが作る識別子ではない。[users-and-profiles.md](users-and-profiles.md) の 3.1 節）。ログの種類のコード（`s`、`fp` など）と `/mfa/challenge`・`org_` のような一般の名前は、本家の名前を含まないので使う。
- **適合試験の対象**：OP の Basic・Config・Form Post・RP-Initiated Logout・Back-Channel Logout。Form Post を加え（intent の K2 の「未定」を埋めた）、Dynamic は持たない。GA の判定は `main` の夜間で 7 日続けて通ること（[quality.md](../quality.md)）。
- **漏えいしたパスワード**：法務の確認までは公式の range API を使い、セルフホストは確認後（ADR-0025 を正とし、ADR-0004・connections.md・attack-protection.md を揃えた）。
- **Signer の範囲**：テナントのトークン（ID・アクセス・ログアウト）に加え、**型を分けた外部 IdP のアサーション**（`apple_client_secret`、`oidc_client_assertion`、`saml_authn_request`）に署名する。接続ごとの鍵（`external_idp_keys`）を使い、宛先と有効期間は Signer が登録の値から決める（ADR-0047、[keys-and-secrets.md](keys-and-secrets.md) の 6.3 節、security.md）。Signer の DB のロールは 4 つの表（ADR-0059 を揃えた）。
- **HSTS**：本システムのドメインは `includeSubDomains` 付き。カスタムドメインには HSTS を付けるが `includeSubDomains`・`preload` は付けない（custom-domains.md を正とし、security.md の SEC-024 を直した）。
- **AWS のアカウント**：Actions のための `actions` のアカウントを追加した（ADR-0057、infrastructure.md）。作るのは E13 の着手時。
- **MFA の API**（`/mfa/challenge` など、埋め込み・ネイティブ向け）：MVP では持たず、MVP の後に扱う形を [mfa-and-passkeys.md](mfa-and-passkeys.md) の 8.1 節に書いた。
- **データベース接続の `authentication_methods`**（`password`・`passkey`）：connections.md の 4.1.1 節に足した（パスキーだけのユーザーを作るための設定）。
- **組織ごとのカスタムドメイン**：持たない（organizations.md、ADR-0051 を正とし、custom-domains.md の E14 の Story を外した）。
- **ログインのトランザクションの用語**：`login_transactions` の行を「トランザクション」、その参照の乱数を「handle」と呼び、画面の URL の `state` で運ぶ。アプリの OAuth の `state` とは別物（authentication-flows.md の 5.4 節、universal-login.md の 4 節）。
- **データモデル**：クライアントの資格情報は `client_credentials` の 1 つの表、`refresh_token_families` は 1 つの定義にまとめ、ユーザーを指す列は `user_pk` に揃え、テナント外の表を理由とともに列挙した（[data-model.md](data-model.md) の 3・9 節）。
- **ログの種類のコード**：本家に同じ意味のコードがあればそれを使い（`limit_wc`、`limit_mu`、`pwd_leak` など）、ないものは `ap_*` などの独自のコードにする（ADR-0042。attack-protection.md の 8 節を揃えた）。Back-Channel Logout の失敗は `oidc_backchannel_logout_failed`。
- **Epic**：E13 は Actions、E14 は Organizations とエンタープライズ接続。インポート・エクスポート、SCIM、PAR・DPoP・トークン交換・mTLS、SMS、MFA の API は「後回し」（[roadmap.md](../roadmap.md)）。
- **数値の正本**：レート制限は [management-api-and-rate-limiting.md](management-api-and-rate-limiting.md) の 6 節。トークンの有効期間は [ADR-0008](../decisions/0008-token-lifetimes-and-claims.md)。セッションは使われない期間 3 日・最終期限 7 日（[ADR-0027](../decisions/0027-server-side-sessions.md)）。JWKS のキャッシュは RP 300 秒・CloudFront 60 秒・オリジンの障害中 24 時間（[ADR-0047](../decisions/0047-signer-api-and-jwks-publishing.md)）。設定の反映は最大 15 秒（ADR-0032）。保持期間は [security.md](security.md) の 9 節。SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。
- **検証の工程の後の既定案**（2026-09-27）：
  - 認証イベントログの `user_name` には、本家と同じくメールアドレスを載せる。保持は `log_retention_days`、ストリームでは伏せ字を選べる（[logs-and-streams.md](logs-and-streams.md) の 3.1 節、[users-and-profiles.md](users-and-profiles.md)）。
  - 429 は方針の制限だけに使い、理由を `<Brand>-RateLimit-Reason`（`tenant`・`endpoint`・`user`・`concurrency`・`attack_protection`）で示す。過負荷・依存先の都合は 503 にする（[management-api-and-rate-limiting.md](management-api-and-rate-limiting.md) の 7.2 節、ADR-0062・ADR-0005 の注記）。
  - Cookie はすべて `__Host-` の接頭辞にする（`__Host-<brand>_did`・`__Host-<brand>_mfa_rd` を含む。一覧は [sessions-and-sso.md](sessions-and-sso.md) の 3.1 節）。
  - `consent_records` は `user_pk` で参照する（ADR-0013、[data-model.md](data-model.md) の 2 節）。
  - 署名鍵のローテーションの API の制限は、本家と同じバースト 5・1 日 5 にする（ADR-0046 の注記）。
- **訓練の頻度**：1 テナントの緊急ローテーションは四半期（ADR-0046 と keys-and-secrets.md に揃え、runbook を直した）。DR の計画外のフェイルオーバーは四半期、本番の switchover は年 1 回（ADR-0060）。
- 領域ごとの決定は、各文書の「決定」の節にある：[authentication-flows.md](authentication-flows.md) の 14 節、[universal-login.md](universal-login.md) の 17 節、[connections.md](connections.md) の 13 節、[users-and-profiles.md](users-and-profiles.md) の 16 節、[mfa-and-passkeys.md](mfa-and-passkeys.md) の 15 節、[attack-protection.md](attack-protection.md) の 17 節、[sessions-and-sso.md](sessions-and-sso.md) の 13 節、[tenants-and-applications.md](tenants-and-applications.md) の 13 節、[management-api-and-rate-limiting.md](management-api-and-rate-limiting.md) の 14 節、[dashboard.md](dashboard.md) の 12 節、[custom-domains.md](custom-domains.md) の 12 節、[email-delivery.md](email-delivery.md) の 16 節、[logs-and-streams.md](logs-and-streams.md) の 12 節、[keys-and-secrets.md](keys-and-secrets.md) の 13 節、[extensibility.md](extensibility.md) の 13 節、[organizations.md](organizations.md) の 13 節。

## 2026-09-27：推奨案で確定

PM の方針（判断が必要なところは推奨案で進める）により、法務以外の確認待ち・持ち越しを次のとおり決めた。法務の確認待ちと、法務の結論に依存するもの、計測・PoC が必要なものは、下の「持ち越し」に残した。

- **`private_key_jwt` の `aud`**：`issuer` だけを受ける。`draft-ietf-oauth-rfc7523bis` に合わせる。移るクライアントのために、アプリごとの互換のフラグ `legacy_token_endpoint_aud`（既定は無効、GA から 12 か月で廃止）を置く（[authentication-flows.md](authentication-flows.md) の 6.1・14 節、[ADR-0007](../decisions/0007-client-authentication-methods.md) の注記、[tenants-and-applications.md](tenants-and-applications.md) の `clients`）。
- **外向きの `oidc_client_assertion` の `aud`**：同じ規則で、IdP の `issuer` にする。主要な IdP が受けるかは E14 で確認する（[keys-and-secrets.md](keys-and-secrets.md) の 6.3・13 節）。
- **429 と 503 の分け方**：ADR-0005 の注記（429 は方針の制限、503 は過負荷・依存先の都合）を承認した。SLI を状態コードだけで分けられる（[ADR-0005](../decisions/0005-authentication-path-availability.md)、[ADR-0062](../decisions/0062-sli-and-synthetic-monitoring.md)）。
- **OpenID Foundation の会員**：E12 の前に会員になる。認証の費用は会員 700 USD・非会員 3,500 USD で、プロファイルが 5 つある（[intent.md](../intent.md)、[ADR-0064](../decisions/0064-conformance-suite-in-ci.md)、[roadmap.md](../roadmap.md) の E12）。
- **適合試験の Form Post**：対象に含める。PM の決定として確定した（[authentication-flows.md](authentication-flows.md) の 13.3・14 節、intent の K2）。
- **統合で追加した値**：列挙の時間の差の p90 10%（QA。[quality.md](../quality.md) の 2.2.1 節、[ADR-0015](../decisions/0015-database-connection-password-and-enumeration.md)）、`refresh_token_families.rotation` の列（Dev。[data-model/login-and-sessions.md](data-model/login-and-sessions.md) の 2 節）、Story の名前（PM。[roadmap.md](../roadmap.md)）、runbook の名前（Ops。[runbooks/](../runbooks/README.md)）をそのまま受け入れた。
- **漏えいしたパスワードの予備の案**：公式の range API を使う間の ADR-0005 の縮退の表の行を、Dev のテックリードの確認として確定した（[attack-protection.md](attack-protection.md) の 17 節）。
- **イントロスペクション**：持たない。JWT を JWKS で確認する形で足りる（[authentication-flows.md](authentication-flows.md) の 14 節）。
- **`resource`（RFC 8707）**：MVP では受けない。トークン交換で受けるときは `audience` と同じ意味に扱う（同上）。
- **同意画面の一部の許可**：持たない。まとめて許すか拒否するかにし、形を単純に保つ（同上）。
- **JWKS の `x5c`**：載せない。OIDC の検証に不要である（[keys-and-secrets.md](keys-and-secrets.md) の 13 節）。
- **耐量子の署名**：S1 では持たない。標準化を待つ（同上）。
- **セッション**：アプリごとの有効期間の上書きは持たない。`federated` のログアウトは E14 で扱う。パスワードの変更・再設定で他のセッションを既定で終える。端末の記憶は別の Cookie。Back-Channel Logout の出口は `worker-egress`（[sessions-and-sso.md](sessions-and-sso.md) の 13 節、[connections.md](connections.md) の 13 節）。
- **K3 の測り方**：データベース接続だけで測る。開発者キーを持たないため（[connections.md](connections.md) の 13 節）。
- **よく使われるパスワードの一覧**：本家と同じ SecLists の 1 万件（同上）。
- **ライブラリ**：WebAuthn は `@simplewebauthn/server`、SAML は第一候補を `@node-saml/node-saml` にする。どちらも着手時に基準を確認し、満たさないときだけ見直す（4 節、[mfa-and-passkeys.md](mfa-and-passkeys.md) の 15 節、[connections.md](connections.md) の 13 節）。
- **MFA**：BE=1 を拒否する設定は AAL3 と一緒に S2 以降。アカウントの画面は MVP の後。IdP の `amr`・`acr` は既定で引き継がない（[mfa-and-passkeys.md](mfa-and-passkeys.md) の 15 節）。
- **Public Suffix List**：`jp.<brand>.<domain>` を登録し、テナントのホスト名を互いに別の site にする。防御は登録に頼らない（[universal-login.md](universal-login.md) の 17 節、[custom-domains.md](custom-domains.md) の 12 節）。
- **ブランディング**：テナントの任意の HTML は MVP で入れない。サインアップの追加項目は MVP の後に 3 つの型で足し、`user_metadata` に保存する（[universal-login.md](universal-login.md) の 17 節）。
- **カスタムドメイン**：アプリごとにドメインを縛らない。配信のテナントの上限は、先に引き上げを申請する。DNS の確認は Google Public DNS と Cloudflare の DoH の 2 つで行う（[custom-domains.md](custom-domains.md) の 12 節）。
- **メール**：SES の上限は S2 の前に引き上げを申請する。予備の SES のアカウントは、合成監視のメールで毎日暖める（[email-delivery.md](email-delivery.md) の 16 節）。
- **ユーザー**：仮名の `sub` は持たない。本人のメタデータ更新は MVP の後。SCIM の最初のバージョンは `Users` だけ（[users-and-profiles.md](users-and-profiles.md) の 16 節）。
- **テナント**：アカウントを請求・契約の単位にする。ワイルドカードのコールバックの移行は、URL の個別の登録で支える（[tenants-and-applications.md](tenants-and-applications.md) の 13 節）。
- **Actions**：同期のトリガーの時限は既定 10 秒、テナントの上書きで 20 秒まで（[extensibility.md](extensibility.md) の 13 節、[ADR-0048](../decisions/0048-extensibility-triggers-and-failure-policy.md)）。
- **EventBridge の SaaS パートナーの登録**：E10 の着手前に申請する（[logs-and-streams.md](logs-and-streams.md) の 12 節）。

持ち越し（法務、計測・PoC で決めるもの）：

| 項目 | 理由 | いつ・どう決めるか |
| --- | --- | --- |
| 法務の確認待ち（L1〜L8、Pwned Passwords のデータセットの利用の条件、署名鍵の失効権限と運用者の参照の契約） | 法務 | [intent.md](../intent.md) の「法務の確認待ち」、[security.md](security.md) の 13 節。結論まで、そこに挙げた spec を承認しない |
| 法務の結論に依存するもの（第三者の CAPTCHA、WAF の ATP、ログの保持の日数の上限、同意の記録の削除後の扱い、ログストリームの国外への送信、SMS の送信事業者） | 法務に依存する | 各領域の文書の「未解決の問い」。L1・L2・L4・L5・L7・L8 の結論の後 |
| Argon2id のパラメーター、ハッシュのタスク数、Signer のタスク数 | 計測 | E12 の負荷試験（k6。[capacity.md](capacity.md) の 5 節） |
| RSA を 3072 ビットにするか | 計測 | 署名の CPU を E12 で測って決める（[keys-and-secrets.md](keys-and-secrets.md) の 13 節） |
| pepper の鍵の置き場所を、S3 で専用隔離（HSM など）へ移すか | PoC | S3 の前。NIST SP 800-63B-4 は、鍵をハードウェアで守ることを勧めている |
| Nitro Enclaves を Fargate で使えるか | PoC | 使えない（EC2 の親インスタンスが要件。[What is Nitro Enclaves?](https://docs.aws.amazon.com/enclaves/latest/user/nitro-enclave.html)、2026-09-27 に確認）。S3 で Signer を EC2 に移すかを S3 の前に評価する |
| Lambda のテナント分離のモードのコールドスタートと費用 | PoC | E13 の最初の PoC（[extensibility.md](extensibility.md) の 13 節） |
| 列挙の時間の差の 5% の妥当性、画面の LCP の目標、証明書発行の時間、共有の送信の 1 日の上限、検索を専用基盤へ移すか、攻撃の防御の閾値と PoW の難しさ、M2M の発行のログを失う件数 | 計測 | 各領域の文書の「持ち越し」（E3・E8・E11・E12、S2 の前） |
| 本家の振る舞いで未確認のもの（不審な IP の抑制のサインアップの補充速度の既定、認可コードの有効期間、ログインのトランザクションの有効期間、ブロックしたユーザーのリフレッシュトークン、リフレッシュでの組織のメンバーシップの確認など。セッションの既定値・リフレッシュトークンの猶予・ログのコードの意味は 2026-09-27 に確認した） | 確認するだけ（決定は済み） | 各領域の文書の「持ち越し」に書いた Epic で、本家の資料か試用のテナントで確認する |

## 2026-09-28：データモデル

ユーザーの依頼（各題材のデータモデルを十分に設計し、ER 図を付ける）により、[data-model.md](data-model.md) を索引から定義の正本に変え、`data-model/` に領域ごとの定義（92 テーブル、ER 図 14 個）を置いた。ADR の決定は変えていない。判断が必要だったところは推奨案で決めた（詳細は [data-model.md](data-model.md) の 9.2 節）。

- **パーティションキー**：時間で切る表は UUIDv7 の `id` の範囲で切る。旧い `audit_events` の `RANGE (occurred_at)` は主キーと合わず作れなかったので直した。分割した表のハッシュの引き当ては普通の索引にし、1 回限りは条件付きの更新で守る。
- **テナント外の表**：`signing_key_state_versions` を追加した（Signer が全テナントのバージョンを読むため。値はバージョンと時刻だけ）。
- **列名と型**：管理者を指す列は `member_user_id`（管理用テナントの `sub`）、`credential_tickets` はリンクの `secret_hash` とコードの `code_hash` に分けた、`clients` の主キーは `(tenant_id, client_id)`。
- **Valkey とリース**：Valkey のキーは `<用途>:{t:<tenant_id>}:...` で IP を HMAC にする。ログストリームのリースは DB の行で持つ。
- **持ち越し**：`refresh_tokens` の行数（再利用の検知のため使用済みの行を残すと S1 で十数億行になりうる）を E12 で測り、多ければ ADR-0003 の改訂を Dev のテックリードに諮る（[data-model.md](data-model.md) の 9.4 節）。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「コピーされたリフレッシュトークンは、コピーした人と持ち主の両方が使えば気づき、その後は誰も使い続けられない。応答が届かなくても、2 つのタブが同時に更新しても、リージョンを切り替えても、正しい利用者はログアウトされない」とした。この約束がどの順番で壊れるかだけを探して、更新、ログアウトと失効、1 回限りのもの、切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

「使うたびに替え、使用済みのものがもう一度来たら系列ごと失効させる」という中心の規則は正しかった。穴はその周りにあった。使用済みのトークンは正しい利用者からも来る。失効は、途中まで進んだログインやコードの交換と重なる。使用済みと失効の印は、切り替えで数秒ぶん消える。文書のままだと、約束が壊れる順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 猶予を置いたアプリでは、コピーに気づけない（DOC-272） | コピーができる → アプリが更新し、次のトークンを受け取る → 猶予の内に、コピーを持つ人が同じトークンを送る：別の新しいトークンが出る。系列が 2 本に分かれ、同じトークンは 2 度と来ない | 猶予の内の 2 回目には、最初と同じ次のトークンを返す。次のトークンは 1 つ先まで決めておき、1 つ前のトークンから導いた鍵で暗号化して持つ（[authentication-flows.md](authentication-flows.md) の 7.2 節、[ADR-0003](../decisions/0003-token-formats-and-signing-keys.md)、[ADR-0004](../decisions/0004-credential-storage.md)） |
| 応答が 1 回届かないだけで、正しい利用者がログアウトされる（DOC-273） | 猶予が既定の 0 のとき：アプリが更新する → 応答が失われる → もう一度送る：再利用とみなす。使用済みにした後で Signer に届かなかったときと、2 つのタブが同時に送ったときも同じ | 猶予の既定を 60 秒にする。署名を先に済ませ、使用済みの印と次の行を 1 つのトランザクションで書く（同上） |
| リージョンを切り替えると、正しい利用者がログアウトされる（DOC-274） | アプリが更新し、次のトークンを受け取る → それが大阪にコピーされる前に東京が止まる → 次のトークンを送る：大阪は知らないので拒否する。または、切り替えの間に応答が失われ、60 秒より後に再送する | 大阪にも、1 つ先のトークンの行がある。それが来たら、前のトークンは使用済みだったとみなす。失った範囲に使われたトークンには、猶予の時間上限を適用しない（同 7.2 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| ログアウトやパスワードの変更後に、その前のものから新しい系列ができる（DOC-275） | コードの交換が、セッションは有効と読む → ログアウトがセッションと系列を終える → 交換が新しい系列を作る。MFA の画面まで進んだログインと、承認済みでトークンを待つ端末も同じ | ユーザー → セッション → 系列の順に、1 つのトランザクションで終える。作る側は、同じ行ロックの下で、セッションか `users.auth_epoch` を確認する（[sessions-and-sso.md](sessions-and-sso.md) の 5.1 節、[ADR-0029](../decisions/0029-refresh-token-session-binding.md)、[ADR-0009](../decisions/0009-device-authorization-grant.md)） |
| 後から動く Worker が、新しいログインを終える。削除のログアウトが、どのアプリにも届かない（DOC-276） | パスワードを再設定する → 本人がログインし直す → 失効のリクエストが Worker に届く：新しいセッションも終わる。または、ユーザーを削除する → `session_clients` が消える → Worker が送信先を探す：見つからない | 終える対象とログアウトの送信先を、変更と同じトランザクションで決める。ログアウトトークンは、その配送の行からだけ作る（[sessions-and-sso.md](sessions-and-sso.md) の 5.1・6.2 節、[ADR-0028](../decisions/0028-logout-rp-initiated-and-back-channel.md)） |
| 認可コードが 2 回使われても、系列が残る。証明のないリクエストが、正しい交換を止める（DOC-277） | 正しいリクエストが 2 つ来る → 1 つ目がコードを消費する → 2 つ目が系列を失効させようとする（まだない）→ 1 つ目が系列を作る。または、`code_verifier` の違うリクエストが先にコードを消費する | 証明を確認し、署名した後に、消費と系列の作成を 1 つのトランザクションで行う。証明の合わないリクエストは、消費も失効もさせない（[authentication-flows.md](authentication-flows.md) の 5.4 節、[ADR-0003](../decisions/0003-token-formats-and-signing-keys.md)） |
| 「完了」と伝えたログアウト・失効・パスワードの変更が、切り替え後に元へ戻る（DOC-278） | ログアウトする → 「完了」と答える → 大阪にコピーされる前に東京が止まる：やり直しの元になる記録も、同じ DB から出るので届いていない | セキュリティを強める操作は、大阪にコピーされたことを確認してから答える（最大 2 秒）。ログインと更新は待たない（[ADR-0060](../decisions/0060-disaster-recovery-and-stages.md)、[ADR-0005](../decisions/0005-authentication-path-availability.md)、[infrastructure.md](infrastructure.md) の 6.3 節） |
| 変更前のリンクとパスワードが、変更後に効く（DOC-279） | 再設定のリンクを送る → アドレスを変える（または、画面からパスワードを変える）→ そのリンクで、パスワードを決められる。または、古いパスワードが照合に通る → パスワードを変える → ハッシュの作り直しが、古いパスワードに戻す | リンクは、送ったアドレスが今も同じときだけ使える。パスワードを変えたら、未使用再設定のリンクも無効にする。ハッシュの作り直しは、照合したハッシュのままのときだけ書く（[connections.md](connections.md) の 4.4〜4.7 節、[ADR-0015](../decisions/0015-database-connection-password-and-enumeration.md)） |

- **使用済みのトークンが来ても、コピーか、失われた応答かは、その場では分からない。** 拒否すれば正しい利用者が困り、別のものを返せば系列が分かれる。同じものを返せば、系列は 1 本のままなので、後の更新で分かる。上の 3 つは、この 1 つの考え方で直した。
- **追加した条件は、1 つずつ外して試した。** どれも、外すと壊れる順番があった。追加しても結果が変わらなかった 2 つは、文書に入れていない（アプリが、保存してあるトークンの値を比べてから書くこと。知らないトークンが来たときに、系列を失効させること）。
- **採らなかった案**：
  - 猶予の内の 2 回目に新しいトークンを出し、先に出したものを取り消す。先のものを受け取ったばかりのアプリがログアウトされ、コピーを持つ人だけが続けられた。
  - 猶予に時間の上限を置かず、次のトークンが未使用なら、いつでも同じものを返す。コピーに気づけない順番が残った。
  - 次のトークンをサーバーの鍵で計算する。暗号文を持たなくて済むが、その鍵とコピー 1 つから、先のトークンがすべて計算できる。
  - 失効は Worker に任せ、求めより新しいセッションを残す。モデルでは成り立った。ただ、「変更と同じトランザクションで行う」としていた文書もあったので、そちらにそろえた。外から遅れて届く Apple の通知と、組織からメンバーを外した後の片付けだけは、この形にした。
  - 再設定のリンクを、アドレスかパスワードが変わるたびに無効にする。リンクを作る側もロックしないと、変更の直前に始まったリクエストから、前のアドレスへのリンクができた。
- **あわせて直したこと**：
  - 設定の反映の時間が、[universal-login.md](universal-login.md) の 6 節だけ 60 秒だった。[ADR-0032](../decisions/0032-tenant-config-cache.md) の 15 秒にそろえた。
  - DR の訓練の合格基準（[quality.md](../quality.md) の 2.4 節）が、やり直しで 100% 戻ることを求めていた。ADR-0060 は「完全ではない」としていた。確認して返したものと、確認できなかったものに分けた。
  - 6 桁のコードの試行数を照合前に足すと決めた。後に足すと、並行のリクエストが上限を超えた（[mfa-and-passkeys.md](mfa-and-passkeys.md) の 7 節）。
  - MFA を省く Cookie の「世代番号」に列がなかった。`users.auth_epoch` を使う（同 10 節）。
  - `independent` の系列が止まる条件に、パスワードの変更・再設定が抜けていた（[sessions-and-sso.md](sessions-and-sso.md) の 7 節と ADR-0029）。再設定ですべて失効させるとした ADR-0015 にそろえた。
  - 端末の `user_code` の保存が、[authentication-flows.md](authentication-flows.md) の 7.4 節だけ SHA-256 のままだった。2026-09-28 に決めた HMAC にそろえた。
- **後で決めること**：応答が届かず、60 秒より後に戻ってきたアプリは、再ログインになる。次のトークンが未使用なら 1 回だけ同じものを返し、続けて 2 回来たら再利用とみなす案がある。応答を失うのが 1 回なら、モデルでは再ログインがなくなった。代わりに、コピーに気づくのが、更新 1 回ぶん遅れる。今は 60 秒のままにし、E5 の後に件数を見て決める（2026-12-24 の PM の決定。DOC-280。[authentication-flows.md](authentication-flows.md) の 14 節）。
- **残る制限**：応答が失われた後に Signer が猶予より長く止まったとき、切り替えで同じ系列の 2 回ぶんの更新を失ったとき、大阪への複製を 2 秒の内に確認できないまま切り替えたときは、再ログインか、失効のやり直しが必要である。

コピーに気づくかのモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確認した。モデルに入れていないのは、実際の時間（猶予、レプリケーション遅延、待ちの上限）、ロック待ちとデッドロック、暗号そのもの、失った範囲内で始まったログイン、組織・Actions・DPoP、使用済みに戻ったリカバリーコード、速さと費用である。`aurora_global_db_status()` がコミット直後の位置を返すかは、E1 で実物で確認する。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型をユーザーのブロックに適用した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 管理者がブロックした人が、また入れる（DOC-527） | 管理者がブロックする → 企業の IdP が、いつもの照合で `active: true` を送る | 管理者のブロックと IdP の停止を別に持つ。1 つでも残る間は `blocked` にする（[users-and-profiles.md](users-and-profiles.md) の 7.1・9 節、[ADR-0020](../decisions/0020-user-search-and-lifecycle.md)） |
| 会社を辞めた人が、別の会社の照合で入れる（DOC-528） | 2 つの会社の ID を 1 人のユーザーにリンクしている → 会社 A が止める → 会社 B の IdP が `active: true` を送る | IdP の印は、ユーザーではなく、その接続の ID に置く（同じ文書の 3.2・5.4 節） |

- **採らなかった案**：
  - 止めた側を 1 つだけ覚え、その側だけが解ける。後から重ねた停止が残らず、先側が解くと入れた。
  - SCIM をやめた時に、IdP の印を消す。止めた人がその時に全員戻った。消さずに誰も外せないままにすると、戻したい人を戻せなかった。
- **あわせて除いたもの**：`blocked_by` の `brute_force` と `breached_password`。どちらも別の表で止めていて、この欄に書く所がなかった。
- **引き受けるもの**：両方が止めた人を戻すには、両方が解く必要がある。画面に、どちらが止めているかを出す。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、テナントとカスタムドメインの停止に適用した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 運用者が止めたテナントが開く（DOC-544） | 通報 2 件で止める → 1 件を片付ける。または、停止の間に、アカウントの未払いが解ける | 運用者の停止を `tenant_stops` に 1 件 1 行で持つ。未払いは、アカウント側だけに置く（[tenants-and-applications.md](tenants-and-applications.md) の 3.4 節） |
| 所有を確認できないドメインが、また使われる（DOC-547） | TXT が 30 日見えない → 運用者がテナントを止め、ドメインにも「止めた」と書く → 運用者が再開し、ドメインも `ready` に戻る | テナントの停止では、ドメインの状態を変えない。`ready` に戻すのは、TXT・CNAME・証明書が 3 つとも正しい時だけ（[custom-domains.md](custom-domains.md) の 3.2 節） |

- **子は、親の停止をコピーしない。** ドメインはテナントの停止を、テナントはアカウントの停止を自分の状態に書き込まない。コピーすると、親が開いた時に、子の理由まで消える。
- ドメインまで止めていた前の形は、「止めている間も JWKS は配る」という 3.4 節の表とも合わなかった。
- **先にロックし、それから読む。** 残っている理由を読んでから行をロックすると、読んだ後に追加された理由を見落とす。
- **消去は停止を待つ。** 乗っ取った者が削除を依頼したのかもしれないからである。待つだけでは足りなかった。停止を解いた直後に、残っていた依頼で消えた。そこで、解く前に、依頼を持ち主に確認する。
- **未払いは消去を止めない。** 払わない会社も、データの削除は求められる。
- **引き受けるもの**：運用者が止めている間は、削除を依頼されたデータが、約束した日数より長く残る。止める理由が 2 つあれば、両方が終わるまで開かない。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：組織から外した利用者の戻り道の見直し

組織から外した利用者が、ほかの経路で戻らないかを見た。MVP の後の機能（E14）である。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 組織から外した利用者が、戻ってくる（DOC-576） | 接続が「ログインした人をメンバーにする」（`assign_membership_on_login`）になっている → 組織の管理者が利用者を外す → その人が、同じ接続でもう一度ログインする → またメンバーになる | 外した利用者を `organization_removed_members` に残し、招待か、Management API の追加でだけ戻す（[organizations.md](organizations.md) の 4 節） |
| 外したテナントの管理者が、戻ってくる（DOC-580） | 招待が 2 通出る（入った後に、もう 1 通送られた）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外す時に、その人あての招待を先に取り消す（[tenants-and-applications.md](tenants-and-applications.md) の 3.5 節） |

- **書いた後に、もう一度見る。** 先に見てから作るだけだと、見た後に外された人を、作り直した。
- **招待にも、古いものがある。** 招待を送る → 使わないまま、会社のログインで入る → 管理者が外す → 前の招待を開くと、戻れた。外した後に送った招待だけを受ける。
- **前の回で、見落としていた。** SCIM での停止と、管理者の停止の重なりだけを見ていた。組織の自動付与は、見ていなかった。
- **確認していないもの**：本家で、外した利用者が自動の付与で戻るか（未検証）。戻るなら、本家から移ってきた顧客には、振る舞いが変わる。
- **引き受けるもの**：表が 1 つ増える。中身は、利用者の ID と時刻だけである。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-589）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したテナントの削除が、そのまま行われる | 30 日の終わりが近い → `owner` が取り消す → 東京が止まり、取り消しは大阪に届かない → 誰も見ないうちに期限が来て、消える | `owner` へもう一度通知し、7 日たつまで、消す仕事を動かさない |

- **待ちの間は閉じているものでも、安全ではなかった。** 誰かが見れば気づくが、猶予の最後に取り消した時は、見る前に消える。
- **もう一度通知するだけでは、足りなかった。** 通知を読む前に、消す仕事が動く。
- そのほかの狭める操作は、前から、監査ログからやり直している。削除の取り消しは広げる操作なので、その表にない。
- **残る制限**：通知を 7 日間に誰も読まなければ、消える。7 日は、この見直しで置いた値である。
- **引き受けるもの**：計画外の切り替え後、テナントの削除が最長 7 日延びる。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。猶予の最後の取り消しは、前の形で 17 通りのうち 3、通知するだけで 53 通りのうち 7 で壊れ、直した形は 45 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-25：行を返せない関数

テナントを決める前に行を引く関数が、行を返せない穴（DOC-607）を直すと決めた。Linear の題材で見つけ、同じ作りの題材を調べた。形は、Slack の題材の [data-model.md](../../../slack/docs/architecture/data-model.md) の 2.3 節と同じである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| ダッシュボードの「自分のテナント」が出ない。保持の削除も、Back-Channel Logout の再試行も、期限の来た行を見つけられない | 関数の所有者を決めていないので、表の所有者のまま作る → `FORCE` のために、関数の中でも RLS が効く → テナントを決める前で、設定がない → エラーになる | ログインできない専用ロール `tenant_resolver` を所有者にし、関数が読む表だけに、すべての行を読むポリシーを付ける（[data-model.md](data-model.md) の 2.3 節） |

- **案に追加したこと**
  - GRANT を、関数が使う列だけにした。案は、表ごとのポリシーだけだった。表のすべてを渡すと、書き間違えた関数が、不要な列まで返せる。
  - CI が、関数を 1 つずつ、テナントのコンテキストのない接続から呼ぶ。マイグレーションは通り、関数もできるので、呼ぶまで気づけない。
  - 各表の説明にある関数名と所有者を 2.3 節の一覧にそろえた。前は、`platform` や `mgmt_app` が持つと読めるものがあった。
- **採らなかった案**：`BYPASSRLS` を持つロールを所有者にする。書き間違えた関数が、すべての表の、すべての行を読める。
- **決めずに残したもの**：関数の中で、表名にスキーマを付けること（DOC-612。次の節で決めた）。付けないと、呼んだ側が作った同じ名前の一時表を読む（手元の PostgreSQL 17 で確認した）。
- **残る制限**：関数の書き間違いまでは、DB が止めない。GRANT のある列なら、ほかのテナントの行も返る。
- **引き受けるもの**：関数が読む表か列を追加する時は、ポリシーと GRANT も追加する。忘れると、CI で落ちる。

所有者の穴は、順番の穴ではないので、使い捨てのモデルでは試していない。表の所有者が持つ関数がエラーになり、専用ロールが持つ関数が行を返すことを、手元の PostgreSQL 17 の小さな表で確認した。本システムの表では、まだ試していない。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-25：関数が読む表と、呼べるロール

`SECURITY DEFINER` の関数を作るときの決まりを追加した（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-612）。呼べるロールは、関数の表にすでに書いてあった。それを実際に適用する方法がなかった。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 所有者の権限で動く関数が別の表を読む | 呼び出す側が同じ名前の一時表を作る → 関数を呼ぶ → 関数が一時表のほうを読む | 関数に `SET search_path = <スキーマ>, pg_temp` を付ける（[data-model.md](data-model.md) の 2.3 節） |
| 呼べるはずのないロールが関数を呼べる | 新しい関数を作る → `EXECUTE` は最初からすべてのロールにある → 権限のないロールが所有者の権限で行を読む | `EXECUTE` を `PUBLIC` から外し、使うロールだけに与える。作成と同じトランザクションで行う（同じ節） |

2 つの問題が起きることと、直した形では起きないことを、手元の PostgreSQL 17 で確認した。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：招待のメールのリンク

管理者の招待と、組織への招待について、リンクのトークンをどう渡すかを書いた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-626）。[tenants-and-applications.md](tenants-and-applications.md) の 3.5 節と [organizations.md](organizations.md) の 6 節にある。仕組みはすでにあった。`email_outbox` は、リンクのトークンを暗号化して持ち、送信後に消す。招待の節に、それを使うことが書かれていなかった。

送り直す時は、新しいトークンを作る。送信後に消すので、前と同じリンクは作れないためである。前に届いたリンクは使えなくなる。トークンを招待の ID から作る形（Dropbox の題材）なら同じリンクを送れるが、パスワードの再設定などのメールと送り方を分けないために採らなかった。

文書を読んで見つけた。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 1 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-281）。

| 問い | 決めたこと |
| --- | --- |
| 大阪への複製を確認する時、東京の `highest_lsn_written` が、直前のコミットを必ず含むか | E1 の `osaka-warm-standby-skeleton` で、実物で確認する。含まなければ、コミット後に `AuroraGlobalDBRPOLag` の 2 倍の時間を待つ（[ADR-0060](../decisions/0060-disaster-recovery-and-stages.md)） |

- **案に追加したこと**：待つ時間が上限（2 秒、署名鍵の失効は 30 秒）を超える時は、届かなかった時と同じに扱う。
- **確認が残っているもの**：E1 での実物の確認。まだ行っていない。

文書を読んで決めた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：外へ送る部品を分ける

確認待ちの 1 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-635）。設計は [infrastructure.md](infrastructure.md) の 2.4 節に書いた。

以前の文書では、`worker-egress` の役割が文書ごとに違っていた。ログストリームの文書では、署名済みのリクエストだけを受け取る。キューの一覧と DB の接続数の表では、SQS からメッセージを受け取り、DB にもつながる。egress のサブネットには、SQS への経路も DB への経路もない。一覧のとおりに作ると、Back-Channel Logout もログストリームの Webhook も、1 件も送れない。

| 問い | 決めたこと |
| --- | --- |
| SQS と DB を使う処理は、どこで行うか | private のサブネットの `worker`。ログアウトトークンの依頼、復号、署名、結果の記録を行う |
| 宛先へは、だれが送るか | `worker-egress`（Lambda）。宛先を確認して、1 回だけ送る。鍵も、内部への経路も持たない |
| 本システムの障害を、宛先の失敗と区別するか | 区別する。ストリームを `disabled` にする判定に使わない。拒否された分は、再試行の回数にも数えない |

- **案に追加したこと**：
  - `worker-egress` は Lambda にし、Back-Channel Logout とログストリームの 2 つの関数に分ける。
  - 呼び出しが拒否されている間は、ログアウトの送信を 24 時間まで続ける。以前の規則のままでは、本システムの障害が 36 分続くと、その間のログアウトがアプリに届かずに終わる。
  - 拒否されたら、その関数を使う送信を 1 分止め、1 件だけ試してから元に戻す。ログアウトトークンは、送り直すたびに Signer で署名する。止めずに送り直すと、たまった配送の分だけ署名が増え、ログインの署名まで遅くなる。
  - ログストリームの次に送る時刻と、続けて失敗した回数を、`log_streams` に持つ。以前は、再試行の間隔だけを決めていて、それを覚えておく列がなかった。
  - カーソルは、リースを持っている送り手だけが進める。
  - Back-Channel Logout の滞留のアラートを加えた。手順書の名前はあったが、アラートの一覧に行がなかった。
- **採らなかった案**：`worker-egress` が、ログアウトトークンを自分で取りに行く形。Auth の内部の API への経路が必要になる。宛先の確認に漏れがあると、その API にも届く。
- **引き受けるもの**：送信のたびに、呼び出しが 1 回増える。Lambda の費用は、[infrastructure.md](infrastructure.md) の 10 節の見積もりにまだ入れていない。
- **確認が残っているもの**：
  - 同時実行の予約の数（E5 の `backchannel-logout-delivery`、E12 の `load-tests`）。
  - Lambda の VPC エンドポイントを、大阪でも作れるか（E1 の `osaka-warm-standby-skeleton`。**未検証**）。
- **残る制限**：送る間だけ、ログアウトトークンと、ログストリームの本文・`Authorization` の値が `worker-egress` のメモリを通る。
- **見つけたこと**：
  - SES と EventBridge は VPC エンドポイントから使うと書いてあったが、エンドポイントの一覧になかった。追加した。
  - テナントの SMTP サーバーでメールを送る時（E11）の経路が、ネットワークの設計に書かれていない。まだ決めていない（DOC-637）。

文書を読んで決めた。Auth0 ではモデルを作っていない。応答が来ない場面の順番は、[Datadog の題材](../../../datadog/docs/architecture/design-log.md)のモデルで調べた。Lambda の動きは AWS の資料で確認しただけで、動かして確認していない。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：テナントの SMTP サーバーにつなぐ経路

確認待ちの 1 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-637）。設計は [email-delivery.md](email-delivery.md) の 7.1 節と、[infrastructure.md](infrastructure.md) の 2.4 節に書いた。

以前の文書では、送信の Worker が、テナントの SMTP サーバーに直接つなぐことになっていた。しかし private のサブネットから外へ出る経路は、Network Firewall の許可リストにある宛先だけである。文書のとおりに作ると、テナントの SMTP サーバーでは 1 通も送れない。

| 問い | 決めたこと |
| --- | --- |
| SMTP サーバーへは、だれがつなぐか | `worker-egress` に 3 つ目の関数を置き、Worker が 1 通ずつ渡す |
| パスワードはどこを通るか | 復号は Worker が行う。送る間だけ、関数のメモリを通る |
| 遅い SMTP サーバーが、ほかのメールを待たせないか | テナントの事業者で送るメールは、別のキューと別のタスクで扱う。1 つのテナントが同時に送る数も限る |
| 本システムの失敗を、テナントの事業者の失敗と区別するか | 区別する。`failing` の判定に数えない |

- **案に追加したこと**：
  - 呼び出しが拒否された時に止める時間を、ほかの関数の 1 分ではなく、10 秒にする。確認コードのメールは 7 分半で捨てるためである。
  - `failing` から戻す方法を決めた。5 分に 1 通だけ試し、通ったら戻す。以前は、戻す方法が書かれていなかった。
  - 接続の試験も同じ関数を使い、5 秒で終える。
  - テナントの SES は、東京リージョンのものに限る。
  - 送信元の決定表に、`ses_cross_account` と `disabled` の行を追加した。
  - SMTP の関数の失敗は、チケットではなく呼び出しにする。
  - 汎用の OIDC のエンタープライズ接続（E14）でも、`worker-egress` に IdP の関数を追加する。
- **見つけて直したこと**：ソーシャル接続の認可コードの交換は、「再試行 1 回」とだけ書いてあった。応答がなかった時に同じコードで送り直すと、再利用とみなされることがある。接続できなかった時だけ再試行することにした。
- **採らなかった案**：テナントが登録したホストを、ファイアウォールの許可リストに追加する形。DB につながる Worker から、テナントの決めた宛先へ直接接続することになる。
- **引き受けるもの**：
  - 送る間だけ、SMTP のパスワードとメールの中身が `worker-egress` のメモリを通る。
  - 関数が止まると、自分の SMTP サーバーを使うテナントでは、確認・再設定・OTP のメールが届かない。共有の送信への切り替えを選んだテナントには届く。
- **確認が残っているもの**：時間、予約の数、同時に送る数（E11 の `tenant-email-providers`、E12 の `load-tests`）。

文書を読んで決めた。モデルは作っていない。Lambda の動きは AWS の資料で確認しただけで、動かして確認していない。見直しは AI エージェントによるもので、人のレビューは受けていない。
