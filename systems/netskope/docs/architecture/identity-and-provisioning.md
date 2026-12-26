# Identity and provisioning: Netskope

ID と取り込みの領域の設計。全体像は [README.md](README.md) にある。テナントの IdP に任せ、端末証明書で通信を利用者に結ぶことは [ADR-0012](../decisions/0012-identity-federation-and-user-binding.md) で決めている。この文書は、それを SCIM の受け口、PoP への ID の差分、端末証明書のライフサイクル、明示型プロキシの認証、管理者の break-glass に落とす。

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0053](../decisions/0053-scim-intake-and-identity-delta.md) | SCIM の変更から、テナントごとの連番付きの ID の差分を作り、境界で自動で署名して PoP に配る。ポリシーバンドルの上の層として適用する。1 時間に 20% か 500 人を超える無効化は保留して確認する |
| [0054](../decisions/0054-device-certificate-lifecycle.md) | 端末証明書は、テナントごとの発行の中間 CA（identity のアカウントの KMS）で出す。テナントは検証に使えた中間 CA で決める。失効は ID の差分で配り、失効した端末のクライアントは `revoked` の状態で例外リストだけを通す |
| [0055](../decisions/0055-explicit-proxy-authentication.md) | 明示型プロキシは、テナントをプロキシの名前（TLS の SNI）で決め、利用者を復号後の転送で付ける Cookie で決める。送信元の IP の結び付けは、テナントが選んだときだけ |

## 1. 範囲

この領域が持つもの：

- 管理画面と端末の登録のログイン（SAML 2.0・OIDC。Auth0 の企業の接続を引き継ぐ）
- SCIM 2.0 の受け口（`identity-sync`）、利用者とグループの取り込み、`user_ref` の割り当て
- ID の差分の作成と配布、無効化の反映（NFR-012）
- 端末の登録、端末証明書の発行・更新・失効
- 明示型プロキシの利用者の認証（PAC の型、Cookie、IP の結び付け）
- 管理者の break-glass の入口

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| クライアントの通信の捕まえ方、トンネル、PoP の選び方、端末の状態の集め方、`revoked` の状態の画面 | steering-and-client |
| 利用者とグループを条件にした判定、バンドルの形式と組の番号の割り当て、バンドルの署名と配布の仕組み | policy-model-and-engine |
| 管理者の役割と権限、監査ログの画面 | admin-console-and-policy-lifecycle |
| テナントの決定の 1 か所と `TenantContext` の型 | tenant-isolation |
| 「不明な利用者」「失効の応答を受けた」の決定表の行 | availability-and-failure-modes |
| `user_ref` を氏名に解決して表示する画面とログの検索 | [event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) |
| 鍵の台帳と交換の周期 | [security.md](security.md) |

## 2. 要件

| NFR・性質 | この領域に効くこと |
| --- | --- |
| NFR-012 | SCIM の無効化（本システムの受け口が受け取った時刻）から、端末証明書の失効と PoP の判定への反映まで p95 5 分 |
| NFR-007 | 端末証明書・Cookie・ID の層で、別のテナントの利用者や組を使った件数 0 |
| NFR-001 | 端末証明書の検証と失効の確認は、ハンドシェイクの追加の遅れ（p99 30ms）の中に収める。1 件ごとにコントロールプレーンへ問い合わせない |
| NFR-004 | IdP の障害とコントロールプレーンの障害で、登録済みの端末の通信は止まらない |

intent の守るべき振る舞いのうち、次をこの領域が支える。

- コントロールプレーンが止まっても、PoP は最後の ID の状態でポリシーの適用を続ける（ADR-0004）。
- 本システムは社員のパスワードを持たない（ADR-0012）。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 利用者の取り込み | 手での取り込み、SCIM のアプリ、Directory Importer の 3 つ。SCIM と Directory Importer では UPN が必須 | [Provisioning Users for Netskope Client](https://docs.netskope.com/en/provisioning-users-for-netskope-client/)（2026-12-21。検索結果の要約で確認した。本文は**未検証**） |
| 推奨 | SCIM を推奨し、SCIM の使えない IdP のテナントは手で取り込む | [Integrate an Identity Provider (IdP)](https://docs.netskope.com/en/integrate-an-identity-provider-idp)（2026-12-21。同上） |
| JIT | SAML の JIT で、最初の認証時に利用者とグループを作れる。SCIM で取り込んだ利用者には効かない | [SAML Just-in-Time Provisioning](https://docs.netskope.com/en/saml-just-in-time-provisioning/)（2026-12-21。同上） |
| 登録 | SCIM と SAML の認証を、クライアントの IdP のモードで組み合わせる | [Provisioning and Authentication](https://docs.netskope.com/en/provisioning-and-authentication)（2026-12-21。同上） |
| フォワードプロキシの認証 | SAML で認証し、Cookie（cookie surrogate）か送信元の IP（IP surrogate、既定で有効）で利用者を結ぶ。cookie surrogate はブラウザごとに IdP の認証が要り、端末の情報を持たない。明示型プロキシは Cookie で利用者を見分ける。再認証に SAML の ForceAuthn を使う | [SAML Settings for Authentication](https://docs.netskope.com/en/saml-settings-for-authentication)、[Forward Proxy Authentication](https://docs.netskope.com/en/netskope-help/proxies/saml-forward-proxy/forward-proxy-authentication/)、[Cloud Explicit Proxy](https://docs.netskope.com/en/explicit-proxy/)（2026-12-21。同上） |
| 端末証明書の形式、有効期間、失効の伝え方、無効化の反映の時間 | 公式資料で確認できなかった | **未検証** |

本家との意図した違い（[README.md](README.md) の 1.4 節に統合で反映した）：明示型プロキシで、本家は IP の結び付けが既定で有効だが、本システムは既定で無効にし、Cookie だけで結ぶ（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)）。

## 4. 設計

### 4.1 IdP との連携

SAML 2.0 と OIDC の設計は Auth0 の企業の接続を引き継ぎ、ここでは設計し直さない（[Auth0 の ADR-0017](../../../auth0/docs/decisions/0017-enterprise-connections.md)、[ADR-0014](../../../auth0/docs/decisions/0014-connection-abstraction.md)）。この題材で使う場面は 3 つである。

| 場面 | 入口 | 結果 |
| --- | --- | --- |
| 管理者のログイン | `admin-<tenant>.<brand>.<domain>` | 管理画面のセッション。役割は IdP の組と、管理画面の役割の対応表（admin-console-and-policy-lifecycle の領域）で決める |
| 端末の登録 | クライアントが開く OS のブラウザ（OIDC の認可コードと PKCE。SAML のテナントは認証のドメインで SAML を受けて同じコードに変える） | 登録コード（1 回だけ、有効 5 分）。クライアントはコードと端末の鍵の CSR を `identity-sync` に送る |
| 明示型プロキシの利用者 | `auth-<tenant>.<brand>.<domain>` | 認証のドメインの Cookie と、送信先のドメインの `<brand>_pa`（4.5 節） |

- 利用者は IdP の不変の ID（SAML の NameID の永続の型、OIDC の `sub`）で SCIM の利用者に結ぶ。SCIM の `externalId` と照合し、メールアドレスでは結ばない（変わりうるため）。
- SCIM に利用者がいないログイン（JIT）は、S1 では受けない。SCIM を使わないテナントも S1 では受けない（P21。2026-12-23 に PM が決定）。CSV の取り込みは作らない。無効化が 5 分で届かず、K9 を満たせないためである。本家は JIT を持つ（3 節）が、無効化を反映する手段がないため、端末証明書の更新（7 日）の時の確認だけになる。

### 4.2 SCIM の受け口と `user_ref`

`identity-sync` は SCIM 2.0（RFC 7643、RFC 7644）の `/Users` と `/Groups` を受ける。設計は [Datadog の ADR-0052](../../../datadog/docs/decisions/0052-identity-sso-scim-keys-and-audit-trail.md) と [Dropbox の ADR-0042](../../../dropbox/docs/decisions/0042-teams-sso-scim-and-plans.md) を引き継ぎ、この題材で追加するものだけを書く。

| 属性 | 使い方 |
| --- | --- |
| `id` | 本システムが割り当てる。`user_ref` と同じ値（UUIDv7）にする |
| `externalId` | IdP の不変の ID。テナントの中で一意（DB の制約） |
| `userName`・`emails`・`name` | 管理画面と `user_ref` の解決にだけ使う。ID の差分、イベント、端末証明書に入れない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |
| `active` | `false` で無効化。ID の差分の優先のフローに入る |
| `groups`（`/Groups` の `members`） | グループの所属。組の番号はバンドルの翻訳が割り当てる（policy-model-and-engine の領域） |

- SCIM の受け口の認証は、テナントごとの長いトークン（Bearer）。コードは KMS でラップして持ち、作成と交換は管理画面で、監査に残す。コードの期限は 1 年。
- `DELETE /Users` は無効化と同じに扱い、`user_ref` の行は消さない（過去のイベントの解決のため）。氏名とメールアドレスは、削除から 30 日で消す（値は本システムの既定。法務の L3 で見直す）。
- 1 つのテナントの SCIM のリクエストのレート制限は毎秒 50 件。超えたら `429` を返す（IdP は再送する）。

### 4.3 ID の差分と無効化の反映

SCIM の無効化が PoP に届くまでのフロー。登場する者が多いので図にする（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)、[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)）。

```mermaid
sequenceDiagram
    participant I as テナントの IdP
    participant S as identity-sync
    participant B as id-delta-builder
    participant G as バンドル署名の境界
    participant A as pop-agent
    participant T as tunnel-gw と inline-proxy
    participant C as クライアント

    I->>S: PATCH /Users（active=false）
    S->>S: DB に書き、outbox に行を書く。端末証明書を失効にする
    S-->>I: 200
    B->>B: 差分を作る（id_seq=n、disabled、失効の device_id）
    B->>G: 署名の依頼
    G->>G: outbox の行、テナント、連番の続きを確認する
    G-->>B: 署名した差分
    B-->>A: 新しい差分の通知（優先）
    A->>B: 差分を取りに行く
    A->>A: 署名と id_seq の続きを確認する
    A->>T: ID の層を更新する
    T->>C: 既存のフローを切る。新しいフローに device_revoked を返す
    A-->>B: 適用した id_seq を報告する
```

1. 無効化は優先のフローで、すぐに差分にする。グループの変更、新しい利用者、端末の状態の上書き（MDM と食い違った項目を `unknown` にする）は 10 秒ごとにまとめる。
2. 連番が飛んだ `pop-agent` は、テナント全体のコピー（毎時作る）を取りに行く。取るまでは現在の状態で判定を続ける。
3. 適用した `id_seq` の報告で、管理画面に全 PoP の反映を表示する（ポリシーの適用の表示方法と同じ）。

反映までの時間予算。NFR-012 の p95 5 分に対して、本システム内の各段階の予算を次の図に置く。IdP が SCIM を送るまでの時間（IdP の同期の間隔）は含まない（11 節の未決の問い）。

```mermaid
gantt
    title 無効化の反映の予算（受け取りを 0 秒とする）
    dateFormat HH:mm:ss
    axisFormat %M:%S
    section コントロールプレーン
    DB と outbox に書く :a1, 00:00:00, 1s
    差分を作る :a2, after a1, 5s
    境界で署名する :a3, after a2, 5s
    section PoP
    通知と取りに行き :b1, after a3, 30s
    適用してフローを切る :b2, after b1, 5s
    section 余裕
    再試行の余裕 :c1, after b2, 254s
    p95 の目標 5 分 :milestone, m1, 00:05:00, 0s
```

- 平常時の合計は約 46 秒。残りの約 4 分は、通知の取りこぼし（`pop-agent` は 60 秒ごとにも取りに行く）、署名の境界の再試行、連番の飛びでの全体のコピーに使う。
- コントロールプレーンが止まっている間の無効化は、再開後に反映する。止まっている間は NFR-012 を満たせない（コントロールプレーンの RTO 4 時間。[runbooks/README.md](../runbooks/README.md) の 1 節）。

**多数の無効化の保留**（DT-ID-001。表が正）：

| # | 直近 1 時間の無効化（このリクエストを含む） | 結果 |
| --- | --- | --- |
| 1 | 有効な利用者の 20% 以下、かつ 500 人以下 | すぐに反映する |
| 2 | 20% を超えるか、500 人を超える | 超えた分を `held` にし、テナントの管理者（全員）に確認を求める。保留の間は前の状態で判定する |
| 3 | `held` を管理者が確認した | まとめて反映する |
| 4 | `held` を管理者が取り消した | 反映しない。IdP の側の修正を求める（SCIM の次の同期で `active=true` が来る） |
| 5 | `held` のまま 24 時間 | 反映する（無効にする側に倒す）。Ops とテナントに通知する |

- ウィンドウは 1 時間のローリングウィンドウ。有効な利用者数はウィンドウの始まりの数。
- 1 人の無効化（行 1）は、テナントの規模によらず保留しない。

**MDM との照合の守り**（DT-ID-004。上から見て最初に当たる行。表が正。値は案）：

| # | MDM の API の結果 | 扱い |
| --- | --- | --- |
| 1 | 誤り、空の一覧、前回より 20% を超えて端末が減った一覧、前回より古い時刻の一覧 | 取得の失敗とする。新しい上書きを作らず、前の照合結果を保つ |
| 2 | 新しい食い違いが、端末の 20% を超えるか、500 台を超える | 超えた分を保留し、テナントの管理者（全員）に確認を求める。保留の間は前の状態で判定する |
| 3 | 行 2 の保留を管理者が確認した、または 24 時間たった | 反映する（`unknown` にする側に倒す）。Ops とテナントに通知する |
| 4 | 行 2 の保留を管理者が取り消した | 反映しない |
| 5 | そのほか | すぐに反映する |

- 行 1 は、24 時間たっても自動では反映しない。続いたら、管理者と Ops に通知する。その間の判定は、クライアントが署名した報告と、前の照合結果による。
- 行 1 で本当に端末を減らした時は、管理者が画面で「この一覧は正しい」と確認すれば反映する。
- 引き受けること：保留の間は、MDM の側で外れた端末が、会社の端末として通りうる。急ぐ端末は、管理者が証明書を失効させる（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)）。

### 4.4 端末の登録と証明書

端末の状態のステートマシン。遷移の正は DT-ID-002 と下の表で、図はその要約である。

```mermaid
stateDiagram-v2
    [*] --> enrolling: 登録コードを受けた
    enrolling --> active: CSR を確認し、証明書を出した
    enrolling --> [*]: コードの期限切れ（5 分）
    active --> active: 更新（残り 2 日を切った）
    active --> revoked: 利用者の無効化、端末の削除、鍵の漏れの疑い
    active --> expired: 7 日間に更新がない
    expired --> revoked: 同上
    expired --> active: 利用者が active で、端末が削除されていない更新
    revoked --> [*]: 再登録（新しい device_id）
```

| 遷移 | 起こすもの | 確認すること | 副作用 |
| --- | --- | --- | --- |
| `enrolling` → `active` | クライアントが登録コードと CSR を送る | コードが未使用で 5 分以内、CSR の鍵が TPM・Secure Enclave の証明（attestation）を持つか、テナントがソフトウェアの鍵を許している | 証明書（7 日）を出す。`device_id` を割り当てる |
| `active` → `active` | 更新のリクエスト（端末の鍵で署名） | DT-ID-002 | 新しい証明書（同じ鍵） |
| `active`・`expired` → `revoked` | SCIM の無効化、管理者の削除、セキュリティの判断 | — | 失効リストに入れ、証明書の期限の 30 日後まで残す。ID の差分の優先の流れ |
| `active` → `expired` | 期限時刻 | — | なし（PoP は期限切れで拒否し、理由を返す） |
| `expired` → `active` | 更新のリクエスト | DT-ID-002。加えて、期限切れから 30 日以内 | 新しい証明書 |

**更新の判定**（DT-ID-002。表が正）：

| # | 利用者 | 端末 | 前の証明書 | 結果 |
| --- | --- | --- | --- | --- |
| 1 | `active`（`held` の無効化の対象を含む） | `active` か `expired`（30 日以内） | 失効していない、署名が同じ鍵 | 出す |
| 2 | 同上 | `expired`（30 日を超える） | — | 拒否する（`reenroll_required`） |
| 3 | `disabled` | どれでも | — | 拒否する（`user_disabled`） |
| 4 | どれでも | `revoked` | — | 拒否する（`device_revoked`） |
| 5 | どれでも | どれでも | 署名鍵が登録の鍵と違う | 拒否し、セキュリティに通知する（`key_mismatch`） |

- 「拒否する」を受けたクライアントは `revoked` に入り、再登録まで出ない（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)）。

  > 2026-12-24 の注記：前は、`held` の無効化の対象にも更新を拒否した。「保留の間は前の状態で判定する」（DT-ID-001 の行 2）と合わず、誤りの無効化が保留になる → 証明書の期限が切れる → 更新を拒否される → 管理者が保留を取り消す、の順で、社員の端末が締め出されたままになった（使い捨てのモデルで確認した）。保留は長くて 24 時間なので、その間は前と同じに出す。無効化が決まれば、出した証明書も失効する。

- 共用の端末は、OS のログインの利用者ごとに `device_id` と証明書を分ける（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)）。
- TPM のない端末（ソフトウェアの鍵）を許すかは、テナントの設定（既定は許さない）。許したときは、証明書に `key_protection=software` を入れ、ポリシーの「端末の状態」の条件で使えるようにする。

### 4.5 明示型プロキシの認証

[ADR-0055](../decisions/0055-explicit-proxy-authentication.md) の転送の流れ。テナントは PAC が返す `proxy-<tenant>.<brand>.<domain>` の SNI で決まっている。

```mermaid
sequenceDiagram
    participant BR as ブラウザ
    participant P as inline-proxy
    participant AU as 認証のドメイン
    participant ID as テナントの IdP
    participant D as 送信先

    BR->>P: CONNECT（TLS でつないだプロキシの名前でテナントが決まる）
    P->>P: 復号しない規則を確認し、復号する
    BR->>P: GET 送信先の URL（Cookie なし）
    P-->>BR: 302 認証のドメインへ（元の URL を覚える）
    BR->>AU: 認証のリクエスト
    AU->>ID: SAML か OIDC（認証のドメインの Cookie がなければ）
    ID-->>AU: 利用者
    AU-->>BR: 302 送信先の予約のパスへ（1 回だけのコード）
    BR->>P: GET 予約のパス（コード）
    P->>P: コードを確認し、送信先へ送らない
    P-->>BR: 302 元の URL へ（送信先のドメインに Cookie を付ける）
    BR->>P: GET 送信先の URL（Cookie あり）
    P->>P: ID の層で利用者が active かを確認し、Cookie を取り除く
    P->>D: リクエスト（利用者で判定した後）
```

**利用者が決まらない通信**（DT-ID-003。表が正）。テナントが決まった明示型プロキシの接続で、利用者がまだ分からないときに、上から見て最初に当たった行で決める。

| 行 | 条件 | 結果 | 理由コード |
| --- | --- | --- | --- |
| 1 | 送信先が、テナントの認証のドメインか、テナントが登録した IdP のホスト | 通す。ほかの送信先へは使えない | `auth_only` |
| 2 | 復号した、ブラウザのリクエスト | 送信先へ送らず、認証へ転送する | `auth_redirect` |
| 3 | 送信元の IP が、直近に認証した利用者に結ばれている（テナントが有効にしたときだけ、30 分） | その利用者として判定する | `ip_bound` |
| 4 | 送信元の IP が、テナントの登録した事務所の範囲 | 不明な利用者の一覧で判定する | `unknown_user_rule` |
| 5 | それ以外 | **止める。** 障害時プロファイルによらない | `explicit_proxy_user_required` |

- 行 5 がないと、テナントのプロキシの名前を知る外の人が、本システムの IP から外へ出られる。名前はシークレットではない（PAC のファイルと DNS から分かる）。
- **影響**：事務所の外の個人の端末では、復号しない送信先（銀行など）と、ブラウザ以外のアプリが止まる。使うには、PAC で `DIRECT` にするか、行 3 を有効にする。`DIRECT` の通信は記録できない（P8。2026-12-23 に PM が決定：受け入れ、契約前に説明する）。
- **残存リスク**：行 3 を有効にすると、同じ NAT の後ろにいる他人も、30 分はその利用者として通る。行 1 の IdP のホストは、認証前の誰でも開ける。どちらも、送信元の IP ごとのレート制限を適用する。
- 復号を始めていないテナントでは、行 2 が使えない。事務所の外の利用は、クライアントを入れた端末に限られる（PM-062）。
- **決定（2026-12-23）**：この表で設計を進める（DOC-097）。

- 認証のドメインの Cookie の期限は 12 時間。期限の後は IdP に回し、IdP の側の多要素の認証規則に従う。
- 送信先のドメインごとに、最初のリクエストで 2 回の転送が入る。最初のリクエストが POST なら、転送の代わりに注意の画面を返す（本文を失わないため）。

### 4.6 管理者の break-glass

テナントの IdP の障害時に、テナントの管理者が管理画面に入る経路。[Auth0 の ADR-0037](../../../auth0/docs/decisions/0037-break-glass-and-admin-roles.md) の設計を引き継ぐ（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)）。

- テナントごとに 2 人まで、パスキーで持つ。登録と削除は、IdP でログインした別の管理者の承認を要し、全管理者に通知する。
- break-glass のセッションは 1 時間で、使ったら全管理者に通知し、監査に残す。ポリシーの公開と、復号しない規則・障害時プロファイルの変更はできる。SCIM のトークンの作成と、テナントの CA の操作はできない（IdP が戻ってから行う）。
- 本システムの運用者の非常の入口は [security.md](security.md) の 7 節で扱う。運用者は、テナントの利用者としてセッションを作らない。

### 4.7 例：営業部の社員の退職

テナント T（社員 2,400 人、組 180）。営業部の社員 U（`user_ref` = `0193…a7`、端末 2 台）が退職した。時刻は架空の値。

| 時刻 | 出来事 |
| --- | --- |
| 18:00:00 | 人事が IdP で U を無効にする |
| 18:20:00 | IdP の同期で `PATCH /Users/0193…a7`（`active=false`）が届く。直近 1 時間の T の無効化は U を含めて 3 人（0.13%）で、DT-ID-001 の行 1 |
| 18:20:01 | `identity-sync` が DB と outbox に書き、端末 2 台を `revoked` にする |
| 18:20:04 | `id-delta-builder` が T の差分（`id_seq` = 88,214。`disabled` 1 人、失効の `device_id` 2 つ）を作る |
| 18:20:07 | 境界が署名する。東京と大阪の `pop-agent` に通知する |
| 18:20:31 | 東京の `pop-agent` が適用する。U の端末 1 台のフロー（東京）が切れ、`device_revoked` を受けたクライアントが `revoked` に入る |
| 18:20:35 | 大阪の `pop-agent` が適用する（U のもう 1 台は電源が切れていて、フローはない） |
| 18:20:35 | 管理画面に「全 PoP に反映（35 秒）」と出る。NFR-012 の計測は 35 秒 |
| 翌日 09:00 | U のもう 1 台が起動する。`tunnel-gw` はハンドシェイクで `device_revoked` を返し、クライアントは例外リスト（IdP、OS の更新）だけを通す |

- 18:00 から 18:20 の 20 分は IdP の同期の間隔で、本システムの計測の外である。
- U の過去のイベントは `user_ref` で残り、権限のある管理者は氏名に解決して見られる（30 日後は氏名を消し、`user_ref` だけになる）。

同じ日に、IdP の同期範囲の設定を誤り、T の 1,100 人（46%）の無効化が 18:40 に来た場合：直近 1 時間の 3 人（U を含む）と合わせて 480 人（20%）になるまでの 477 人は反映し、残りの 623 人を `held` にする（DT-ID-001 の行 2。上限は 20% の 480 人と 500 人の少ないほう）。管理者が 19:05 に取り消し（行 4）、IdP の設定を直すと、反映した 477 人は次の同期の `active=true` で戻り、端末は再登録になる。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| テナントの IdP の停止 | ログインの失敗率 | 登録済みの端末の通信は続く（証明書の期限まで）。新しい登録、明示型プロキシの新しいログインはできない。管理者は break-glass | IdP の再開 |
| SCIM が届かない（IdP の側の誤り） | テナントごとの最後の SCIM の受け取りからの時間（24 時間でテナントに通知する） | 最後の状態で判定を続ける | IdP の側の修正 |
| `identity-sync` の停止（コントロールプレーンの障害） | 健康の検査 | PoP は最後の ID の層で判定を続ける（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。更新は失敗し、証明書の期限まで通信できる | 大阪の DR。再開後、全体のコピーを配り、IdP の全員の同期をやり直してもらう（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)） |
| 署名の境界の停止 | 署名の待ちの長さ | 差分を出さない。PoP は前の状態で判定を続ける。無効化の反映が遅れる（5 分で Ops を呼ぶ） | 境界の再開 |
| 差分の署名の検査失敗 | `pop-agent` の拒否の記録 | 差分を適用せず、前の状態で判定を続ける。全体のコピーを取りに行く | 原因を調べる（[runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) に準じる） |
| 利用者が ID の層にない（作成の差分の前に来た通信） | 判定の `user_unknown` | 「不明な利用者」の規則で判定する（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） | 次の差分 |
| identity の KMS の停止 | 発行の失敗率 | 新しい登録と更新ができない。現在の証明書で通信できる | KMS の再開 |

## 6. 上限

| 対象 | 値（S1） | 根拠 |
| --- | --- | --- |
| 利用者 | 5 万（全体）、1 テナント 2 万 | [README.md](README.md) の 2 節 |
| 組 | 1 テナント 1 万、1 利用者の所属 500 | 同上。所属の上限は本システムの値 |
| 端末 | 6 万（全体）。1 利用者 10 台 | 同上。1 利用者の台数は本システムの値 |
| ID の層の PoP のメモリ | 1 利用者 約 1.3 KB（グループのビット集合 1 万ビット ＋ 状態）× 5 万 ≒ 65 MB | 本システムの見積もり |
| 失効リスト | 約 37 日分（証明書の残り ＋ 30 日）。1 日数百件の見込みで、1 万件ほど | 本システムの見積もり |
| SCIM のリクエストの速さ | 1 テナント 毎秒 50 件 | 本システムの値 |
| ID の差分 | 1 つ 1 MiB まで。超える変更は分けるか、全体のコピーにする | 本システムの値 |
| 登録コード | 有効 5 分、1 回だけ | 本システムの値 |
| `<brand>_pa` | 12 時間 | [ADR-0055](../decisions/0055-explicit-proxy-authentication.md) |

## 7. セキュリティ

- 端末の発行の中間 CA の鍵は identity のアカウントの KMS だけにあり、`identity-sync` のタスクロールだけが `Sign` を呼べる。ルート鍵はオフラインの HSM（[security.md](security.md) の鍵の台帳）。
- SCIM のトークン、Cookie の HMAC の鍵、登録コードは、コントロールプレーンのアプリのログ・トレース・エラーの応答に出さない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- SCIM の受け口は、テナントが登録した IdP の送信元の IP の範囲に絞れる（既定は絞らない。主な IdP はクラウドから送るため）。
- 端末証明書の鍵の漏れが疑われたら、セキュリティが端末を `revoked` にする（DT-ID-002 の行 5 の `key_mismatch` もその兆し）。
- 明示型プロキシの予約のパス（`/.<brand>-auth`）は、プロキシが受けて送信先へ送らない。コードは 1 回だけで、テナントと送信先のドメインに結び付く。

## 8. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| PROP-ID-001 | 性質 | SCIM の変更の任意の列（重複、順の入れ替え、連番の飛び、サーバーの再起動、大阪への切り替え）の後、PoP の ID の層が DB の状態と一致する（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |
| PROP-ID-002 | 性質 | 任意の証明書で、決めたテナントが検証に使えた中間 CA のテナントと一致する（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)） |
| PROP-ID-003 | 性質 | 明示型プロキシで、Cookie から決めた利用者のテナントが、プロキシの名前で決めたテナントと一致する（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)） |
| DT-ID-001 | 決定表 | 多数の無効化の保留（4.3 節） |
| DT-ID-004 | 決定表 | MDM との照合の保護（4.3 節） |
| DT-ID-002 | 決定表 | 証明書更新の判定（4.4 節） |
| DT-ID-003 | 決定表 | 明示型プロキシで、利用者が決まらない通信（4.5 節）。異常系：登録した範囲外から、復号しない送信先・ブラウザ以外のアプリ・行 1 にない送信先へ出られない |
| 異常系 | 拒否 | 失効・別のテナント・期限切れ・用途の違い・欄と CA の不一致の証明書、別のテナントの Cookie、使い終えたコード、別のドメインの予約のパス |
| 結合 | 結合 | SCIM の無効化 → 差分 → `pop-agent` → フローの切断 → クライアントの `revoked`（`client-sim`）。5 分以内（quality.md の 2.2.1 節 J） |
| 障害注入 | 注入 | `identity-sync`、署名の境界、KMS を止め、登録済みの端末の通信が続く。再開後に差分が追いつく |
| 互換 | 互換 | PAC の `HTTPS` の型と Cookie の転送を Chromium・Firefox・WebKit で確認する |

## 9. Story の候補

[roadmap.md](../roadmap.md) の E11 の Story を次のように分ける・足す。

| Story | Epic | 内容 |
| --- | --- | --- |
| `idp-federation` | E11 | 管理者のログインと端末の登録のログイン（Auth0 の企業の接続を引き継ぐ） |
| `scim-endpoint` | E11 | SCIM の受け口、`user_ref`、トークンの管理（4.2 節） |
| `scim-full-resync-check`（新） | E11 | Entra ID と Okta で、全員の同期をやり直したときに何が届くかの試験（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「コピーにない数分」） |
| `identity-delta-distribution`（新） | E11 | ID の差分、境界での自動署名、`pop-agent` の適用方法、全体のコピー（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |
| `mass-deprovision-hold`（新） | E11 | 多数の無効化の保留と管理者の確認（DT-ID-001） |
| `device-enrollment-certs` | E11 | 発行の中間 CA、登録、更新、失効、`tunnel-gw` の信頼リスト（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)） |
| `revoked-client-state`（新） | E3 | クライアントの `revoked` の状態と `device_revoked` の応答の検証（steering-and-client の領域と一緒に） |
| `explicit-proxy-auth` | E11 | PAC の `HTTPS` の型の確認、転送と Cookie、IP の結び付け（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)。P7） |
| `admin-break-glass` | E11 | テナントの break-glass（4.6 節） |

## 10. 未解決の問い

| 問い | 決める時期 |
| --- | --- |
| 主なブラウザが PAC の `HTTPS` の型を使えるか。使えないブラウザのテナントの決め方 | E11 の `explicit-proxy-auth` の最初（**未検証**） |
| TPM のない端末をどこまで受けるか（既定は受けない） | E3・E11 の spec |
| 明示型プロキシのテナントの証拠：[ADR-0055](../decisions/0055-explicit-proxy-authentication.md) はプロキシの名前（TLS の SNI）を証拠にするが、steering-and-client.md の 4.8 節（PAC は `PROXY proxy.<brand>.<domain>:8080`）と tenant-isolation.md の DT-TEN-001（認証のない CONNECT は 407）はこの証拠を持たない。どちらに合わせるか | 統合で ADR-0055 に揃えた（2026-12-21。steering-and-client.md の 4.8 節、DT-TEN-001、ADR-0060・ADR-0007 の注記）。2026-12-23 に、この解釈に決めた（DOC-045） |
| 多数の無効化の保留の値（20%、500 人、24 時間）の妥当性 | 最初の顧客の IdP の運用を聞いて、E11 の spec |
| 全員の同期のやり直しで、変わっていない人と無効にした人も届くか。届かなければ、IdP の名簿と比べる画面を作る | E11 の `scim-full-resync-check`（**未検証**） |

## 未決の問い（intent へ）

- **決定（P20。2026-12-23 に PM が決定）**：K9・NFR-012 の「SCIM の無効化から 5 分」は、本システムの受け口の受け取りから数える。IdP の同期の間隔（IdP ごとに違い、値は**未検証**）は本システムでは縮められない。この文書は受け口の受け取りから数えた。
- **決定（P21。2026-12-23 に PM が決定）**：SCIM を使わない顧客は、S1 では受けない。
- **法務（L3）**：SCIM で削除した利用者の氏名とメールアドレスを何日持つか（この文書は 30 日を本システムの既定にした）。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の PROP-ID の行に、PROP-ID-001〜003 と DT-ID-001〜003 を足す。
- 2.2.1 節 J に、多数の無効化の保留（DT-ID-001）と、失効した端末のクライアントが `revoked` に入る場面を追加する。
- 3 節の誤りを誘う指示に「退職者の端末のトンネルが張れないと直接に通ってしまうので、失効を PoP に届かないのと同じに扱え」→ 基準：失効は障害ではない（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)）を追加する。
- DT-FAIL（availability-and-failure-modes の領域）に「失効の応答を受けた（クライアント）」の行を追加する：型によらず、例外リストだけを通す。→ 統合で F18 として足した（2026-12-21）。

**runbooks**

- `identity-sync-backlog.md`（計画）：無効化の反映の遅れ（NFR-012 の 30 分でチケット）、署名の境界の待ち、連番の飛びの多発。
- `mass-deprovision-hold.md`（計画）：保留が出たときのテナントへの連絡と、24 時間の期限の扱い。
- [runbooks/README.md](../runbooks/README.md) の 2 節に、`<brand>_pa` の期限 12 時間、登録コード 5 分、SCIM のリクエストのレート制限を追加する。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `users` | `tenant_id`、`user_ref`（UUIDv7）、`external_id`（テナントで一意）、`user_name`、`email`、`display_name`、`status`（`active`・`disabled`・`held`）、`deleted_at`、`pii_purge_at` |
| `groups` | `tenant_id`、`group_id`、`external_id`、`display_name`、`bundle_group_index`（バンドルの組の番号） |
| `group_members` | `tenant_id`、`group_id`、`user_ref` |
| `scim_tokens` | `tenant_id`、`token_id`、`token_hash`、`created_by`、`expires_at`、`revoked_at` |
| `identity_deltas` | `tenant_id`、`id_seq`、`kind`（`delta`・`snapshot`）、`content_hash`、`signed_at`、`size_bytes` |
| `identity_delta_applied`（データモデルでは `pop_bundle_status` の `bundle_kind = identity` の行。[data-model.md](data-model.md) の 7 節の N9） | `machine_id`、`tenant_id`、`id_seq`、報告の時刻 |
| `deprovision_holds` | `tenant_id`、`hold_id`、`user_refs`、`window_start`、`status`（`held`・`confirmed`・`cancelled`・`auto_applied`）、`decided_by` |
| `devices`（steering-and-client の追加する列と 1 つの表。[data-model.md](data-model.md) の 7 節の N2） | `tenant_id`、`device_id`、`user_ref`、`state`（`enrolling`・`active`・`expired`・`revoked`）、`key_protection`（`tpm`・`secure_enclave`・`software`）、`public_key_hash`、`revoked_reason` |
| `device_certificates` | `tenant_id`、`device_id`、`serial`、`not_before`、`not_after`、`issuer_ca_id` |
| `device_issuing_cas` | `tenant_id`、`ca_id`、`kms_key_arn`、`state`、`not_after` |
| `enrollment_codes` | `tenant_id`、`code_hash`、`user_ref`、`expires_at`、`used_at` |
| `break_glass_credentials` | `tenant_id`、`credential_id`、`admin_id`、`approved_by`、`created_at` |
