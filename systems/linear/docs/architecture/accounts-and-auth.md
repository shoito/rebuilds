# Accounts and Auth: Linear

アカウント（1 人が複数のワークスペース）、ログイン（メールのリンクとコード、Google、パスキー）、セッション、同期のチケット、招待、ワークスペースのログインの制限を決める。後の SAML・SCIM の置き場所も決める。認証ライブラリには、第三者のライブラリ Better Auth を評価して使う。

前提となる決定は、基盤（[ADR-0001](../decisions/0001-platform-and-stack.md)）、テナントとアカウントの置き場所（[ADR-0004](../decisions/0004-tenancy-and-permissions.md)）、ローカル DB をアカウント×ワークスペースで分けること（[ADR-0005](../decisions/0005-client-persistence-and-offline.md)、[ADR-0014](../decisions/0014-indexeddb-layout-durability-and-migrations.md)）、Gateway のチケット（[ADR-0009](../decisions/0009-sync-gateway-protocol.md)）、端末の ID のクッキー（[ADR-0016](../decisions/0016-memory-tiers-quota-and-offline-ux.md)）、権限の関数（[ADR-0032](../decisions/0032-single-policy-module-and-group-mapping.md)）。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0034](../decisions/0034-accounts-with-better-auth.md) | 認証サービスに Better Auth（MIT、1.7 系）を使い、`packages/auth` でラップする。使う部品は、メールの OTP（コードとリンク）、Google、パスキー、セッション、複数のセッション。組織（organization）の部品は使わず、ワークスペース・メンバー・招待は自前のモデルにして Writer を通す。アカウントの表は RLS の外の `auth` スキーマに置き、ワークスペース内の人（`User`）とは `account_id` で結ぶ。後の SAML・SCIM は同じライブラリの部品で追加する |
| [0035](../decisions/0035-sessions-and-sync-ticket.md) | セッションは HttpOnly のクッキーで、使わないまま 30 日で切れる。ワークスペースへの入り口は同期のチケット（60 秒・1 回限り）で、発行時にメンバーシップ・状態・ワークスペースのログインの制限を確認する。セッションの取り消しと停止は Valkey で Gateway に通知し、5 秒以内に接続を切る。Electron は、ログインをシステムのブラウザで行い、1 回限りのコードを PKCE の形で交換してセッションを得る |

## 1. 目的と範囲

- 扱う：
  - アカウント（ログインの主体）と、ワークスペース内の人（`User`）の分け方
  - ログイン手段：メールのリンクとコード、Google、パスキー
  - セッション、複数のアカウント、ログアウト、セッションの一覧と取り消し
  - 同期のチケットの発行（[sync-engine.md](sync-engine.md) の 9.3 節の `POST /sync/ticket`）と、Gateway への取り消しの通知
  - Electron のログイン
  - 招待（メール、招待リンク、許可したドメイン）、参加の手順
  - ワークスペースのログイン手段の制限
  - Better Auth の評価と使い方
  - 後の SAML・SCIM の置き場所
- 扱わない：
  - ロール、チーム、`can()`（[permissions-and-teams.md](permissions-and-teams.md)）
  - 公開 API のキー、OAuth 2.0 のアプリ（[api-and-webhooks.md](api-and-webhooks.md)）
  - 連携（GitHub・Slack）の資格情報（[integrations.md](integrations.md)）
  - 請求、プラン
  - ローカル DB の暗号化、共有端末（[security.md](security.md)）

## 2. 本家の仕様と、使う部品（確認したこと）

いずれも 2026-09-28 に確認。

### 2.1 本家（公式）

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| ログイン手段 | Google、メール（リンクか、メールのコードを入力）、パスキー、SAML（Enterprise） | [Login methods](https://linear.app/docs/login-methods) |
| 手段の制限 | 管理者がワークスペースの全員のログイン手段を制限できる（Business 以上）。オーナー・管理者は締め出されないよう、どの手段でも入れる。IP の制限と SAML は Enterprise | 同上 |
| 複数のアカウント | 「アカウントを追加する」で、再ログインなしにワークスペースを切り替える | 同上 |
| ログアウト | ある場所でログアウトすると、他のすべてのセッションもログアウトする | 同上 |
| セッション | 現在のセッションと他のセッション一覧（場所、最後に見た日、IP、最初のログイン日）。個別と「すべて」の取り消し。使わないセッションは 30 日で切れる | [Security & Access](https://linear.app/docs/security-and-access) |
| パスキー | デスクトップアプリでは使えない | 同上 |
| 招待 | メールで招く（カンマで複数）。許可したドメインのメールの人は招待なしで参加できる。招待リンクは誰でも参加でき、使い回せ、作り直せる。有料プランでは管理者だけが招く（設定で全員に許せる） | [Invite members](https://linear.app/docs/invite-members) |
| IdP | SAML の IdP から、招待なしでログインできる | 同上 |
| アカウントとリージョン | 利用者のアカウントは米国の認証サービスに置き、ワークスペースのデータはリージョンに置く | [How we built multi-region support for Linear](https://linear.app/now/how-we-built-multi-region-support-for-linear)（2024-05-23） |

- メールのコードの有効期間、招待の有効期間、メールアドレスの変更手順は、文書に書かれていない（**未検証**）。

### 2.2 Better Auth

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| バージョンとライセンス | `better-auth` 1.7.6、MIT。`@better-auth/passkey`・`@better-auth/sso`・`@better-auth/scim` も 1.7.6 | npm のレジストリ（`registry.npmjs.org`） |
| Hono | `app.all("/api/auth/*", c => auth.handler(c.req.raw))` で載る。Web 標準の API で、アダプターが不要 | [Hono integration](https://www.better-auth.com/docs/integrations/hono) |
| PostgreSQL | `pg` の Pool と Kysely。`database.schemaName` で `public` 以外のスキーマに置ける。CLI でマイグレーションを生成できる | [PostgreSQL](https://www.better-auth.com/docs/adapters/postgresql) |
| セッション | 既定 7 日。`updateAge`（既定 1 日）ごとに期限を延ばす。`freshAge`（既定 1 日）で、重い操作に最近のログインを求める。一覧、個別・他のすべて・すべての取り消し。二次の保存（Redis など）に置ける | [Session management](https://www.better-auth.com/docs/concepts/session-management) |
| メールの OTP | 6 桁、既定 300 秒、3 回まで。保存を平文・暗号化・ハッシュから選ぶ（既定は平文） | [Email OTP](https://www.better-auth.com/docs/plugins/email-otp) |
| マジックリンク | 既定 300 秒。トークンの保存を平文かハッシュから選ぶ。1 回限りで、原子的に消費する | [Magic link](https://www.better-auth.com/docs/plugins/magic-link) |
| パスキー | `@better-auth/passkey`。内部で SimpleWebAuthn を使う。`rpID` の設定、条件付きの UI（自動入力） | [Passkey](https://www.better-auth.com/docs/plugins/passkey) |
| 複数のセッション | 1 つの端末に既定 5 つ。アカウントごとにクッキーを追加し、`setActive` で切り替える | [Multi session](https://www.better-auth.com/docs/plugins/multi-session) |
| SSO | OIDC・OAuth2・SAML 2.0。SAML は samlify を使う。ドメインの確認、組織への自動の加入 | [SSO](https://www.better-auth.com/docs/plugins/sso) |
| SCIM | SCIM 2.0 の Users と Groups。`/scim/v2`、Bearer のトークン。配ることとログインは別 | [SCIM](https://www.better-auth.com/docs/plugins/scim) |
| 組織 | 組織・メンバー・ロール・招待（既定 48 時間）・チーム | [Organization](https://www.better-auth.com/docs/plugins/organization) |

- 本体の表（`user`・`session`・`account`・`verification`）の名前と列名は、設定の `modelName` と `fields` で変えられる。部品の表は部品の `schema` で変える。コードの型は元の名前のまま（[Database](https://www.better-auth.com/docs/concepts/database)、2026-09-28 に確認）。
- 公開された脆弱性の告知（GitHub Security Advisories）は 32 件（2024-12〜2026-08。Critical 2 件は SSO と SCIM の部品、High は本体・パスキー・OAuth の提供者の部品にもある）（[better-auth の Security Advisories](https://github.com/better-auth/better-auth/security/advisories)、2026-09-28 に確認）。告知から修正のバージョンまでの速さは、この確認では測っていない（3.4 節の手順で見る）。

## 3. Better Auth の評価と使い方

ADR-0034。

### 3.1 評価

| 観点 | Better Auth | 自前（SimpleWebAuthn、OIDC のクライアントなどの部品から組む） | 管理された IdP（Cognito など） |
| --- | --- | --- | --- |
| 必要な手段（メールのコード、Google、パスキー） | 部品がそろう | すべて書く | 多くはそろう。メールのコードとリンクの両方を 1 通で送る形は作り込みが必要（未検証。管理された IdP を採らないので確認しない） |
| 技術の合い方 | TypeScript、Hono、PostgreSQL（Kysely）。同じ Aurora の別スキーマに置ける | 同じ | 別のサービス。ユーザーの表が外にある |
| 後の SAML・SCIM | 部品がある（samlify、SCIM 2.0） | 大きな作業 | ある |
| データの所在（法務の L4） | 自分の Aurora（東京） | 同じ | リージョンを選べる |
| 危うさ | 若いライブラリ。認証のコアを外に頼る。バージョンアップで挙動が変わりうる | 自分で書いた誤り | 製品の制約。移行が難しい |
| 本家の実装との関係 | 本家と無関係の第三者の汎用部品（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) で使ってよい） | — | — |

- 採用：Better Auth。ただし、`packages/auth` でラップし、画面と他のサービスはラッパーの API だけを使う。Better Auth の型・関数を他のパッケージから直接使わない（lint）。置き換えるときの範囲を包みの中に閉じるため。

### 3.2 使う部品と使わない部品

| 部品 | 使うか | 理由 |
| --- | --- | --- |
| 核（アカウント、セッション） | 使う | — |
| `email-otp` | 使う | 1 通のメールに、6 桁のコードと、同じコードを埋めたリンクを入れる（5.1 節）。本家の「リンクかコード」と同じ体験 |
| `magic-link` | 使わない | コードと別のトークンを持つことになる。メールの OTP の 1 つにまとめる |
| Google（ソーシャル） | 使う | — |
| `@better-auth/passkey` | 使う | — |
| `multi-session` | 使う | 1 つのブラウザで複数のアカウント（本家の「アカウントを追加する」） |
| `organization` | **使わない** | ワークスペース・メンバー・招待・チームは、同期するモデルで、Writer を通して購読を変える必要がある（[ADR-0013](../decisions/0013-sync-group-changes-retention-and-reset.md)）。Better Auth の表に持つと、正本が 2 つになる |
| パスワード | 使わない | 本家もパスワードを持たない（2.1 節の手段にない） |
| `@better-auth/sso`・`@better-auth/scim` | MVP の後に使う | 9 節 |

### 3.3 置き場所

- 認証サービス（`auth` のタスク）は、Hono の上に Better Auth を載せ、`https://<brand>.<domain>/api/auth/*` で受ける。同期の Sync API と同じオリジンにし、クッキーをそのまま使えるようにする。
- 表は Aurora の `auth` スキーマ（`database.schemaName`）。RLS の外で、認証サービスの DB のロールだけが読み書きする（ADR-0004）。他のサービスは `auth` スキーマを読まない。セッションの確認は、認証サービスの内部の API（`POST /internal/session/verify`）か、共有の Valkey のキャッシュ（6.2 節）で行う。
- Better Auth の表と、この題材の言葉の対応：

| Better Auth | この題材 | 中身 |
| --- | --- | --- |
| `user` | アカウント | 人。メールアドレス、名前 |
| `account` | ログイン手段（識別子） | Google の `sub` など |
| `session` | セッション | 端末ごと |
| `verification` | 確認コード | メールの OTP |
| `passkey` | パスキー | 公開鍵、カウンター |

- 表名は Better Auth の既定のままにする。`modelName` で変えられるが、コードの型は元の名前のままなので、名前が 2 つになり、読み違いを招くため。この文書では「アカウント」と書く。

### 3.4 バージョンと脆弱性

- バージョンは固定し（`1.7.x` の範囲で、自動更新は patch だけ）、minor 以上の上げは、6 節の結合テストとログインの E2E を通してから行う。
- GitHub の Security Advisories と、npm の監査を CI で見る。認証ライブラリの High 以上の告知は、7 日以内に上げるか、回避を入れる（security の領域の脆弱性の対応に入れる）。
- 告知は多い（2.2 節。2026-09-28 までに 32 件）。部品は使うまで依存に入れない（組織・OAuth の提供者・stripe は使わない。SSO・SCIM は Enterprise の Epic で入れる）。告知の対象を、依存に入れた部品だけに絞る。

## 4. アカウントとワークスペース

ADR-0034。

### 4.1 分け方

```
 auth スキーマ（RLS の外。全体で 1 つ）       ワークスペースのスキーマ（RLS。ワークスペースごと）
 ┌──────────────────────────┐              ┌───────────────────────────────┐
 │ user（アカウント）          │ account_id   │ users（User。ワークスペース内の人）   │
 │  id, email, email_verified │◀─────────────│  account_id, role, status, name   │
 │ account（Google の sub…）   │              └───────────────────────────────┘
 │ session, passkey, …        │
 │ workspace_directory        │  アカウント → ワークスペースの一覧（入り口の表）
 └──────────────────────────┘
```

- アカウントは全体で 1 つ。ワークスペース内の人（`User`）は、ワークスペースごとに 1 行で、`account_id` を持つ（[permissions-and-teams.md](permissions-and-teams.md) の 3.2 節）。名前・表示名は `User` の側に持ち、ワークスペースごとに違ってよい。
- `auth.workspace_directory`：`(account_id, workspace_id, user_id, status)`。ログイン後に「どのワークスペースに入れるか」を出すための表。正本は各ワークスペースの `users` で、Writer がメンバーシップを変えるトランザクションの後、Relay の流れでコピーする（遅れは数秒）。入り口の表示に使うだけで、権限判定には使わない（判定は 6.3 節のチケットの発行で `users` を読む）。
- S3 で海外のリージョンを追加するときも、`auth` スキーマは 1 つのリージョンに置き、ワークスペースのデータはリージョンに置く（本家と同じ。ADR-0004）。

### 4.2 メールアドレス

- アカウントのメールアドレスは、小文字にした形で一意。`email_verified` は、メールの OTP か、Google の `email_verified` の主張で真になる。
- `User.email`（ワークスペース側）は、アカウントのメールアドレスのコピー。アカウントのメールアドレスを変えたら、Worker が各ワークスペースの `User.email` をシステムのトランザクションで変える。
- メールアドレスの変更：新しいアドレスへの OTP と、`freshAge`（1 日）の中のログインを求める。古いアドレスへ通知メールを送る。通知の「これは私ではない」を押すと、`loginLockedAt` が入り、全セッションを取り消す（6.4 節）。

### 4.3 アカウントの削除

- **求めてから 30 日は、消さない**（2026-12-24 の PM の決定。Figma の題材と同じ）。依頼は `auth.user.deletionRequestedAt` に書く。ワークスペースの唯一のオーナーなら、先にオーナーを移すよう求める。
  - 30 日間は、いつもどおり使える。すべての画面の上に、消す日と「取り消す」を出す。本人は、いつでも取り消せる。
  - 求めた時と、消す 3 日前に、登録のメールへ通知する。3 日前の通知を、メールの事業者へ渡せた時刻を `deletionRemindedAt` に書く。通知の「これは私ではない」を押すと、`loginLockedAt` が入り、全セッションを取り消す。
  - ワークスペースの `User` は、30 日間は変えない。先に停止にすると、依頼を取り消した時に、管理者が別の理由で止めた人まで戻る。
- **30 日後に、消し始める。** `auth.user` の行を取り、依頼が残っていて、`loginLockedAt` が空で、`deletionRemindedAt` から 3 日たったことを見て、同じトランザクションで `deletionStartedAt` を書く。ここからは取り消せない。
  - 始める前に、唯一のオーナーになっているワークスペースがないかを、もう一度見る。30 日間に、ほかのオーナーが抜けていることがある。あれば始めずに本人へ通知する。
  - 始めたら、セッションをすべて取り消し、全ワークスペースの `User` を停止にして仮名にし（[security.md](security.md) の 9.2 節）、最後にアカウントの行を消す。どこかのワークスペースで停止が拒否されたら（I-10）、アカウントの行は消さず、Ops に通知する。
- **大阪へ切り替えた後は、3 日前の通知からやり直す。** 本人が取り消した直後に東京を失うと、取り消しが大阪に届かず、何も知らせずに消える。書き込みを再開する前に `deletionRemindedAt` を空にする（[disaster-recovery.md](../runbooks/disaster-recovery.md) の B の 4）。消し始めるジョブは、`ops.writes_enabled` が偽の間は動かない。
- **ログインを止めている間は、進めない。** ログインを再開する前の見直し（15 節）で、依頼が本人のものかを確認する。違えば、取り消してから開ける。
- 30 日待つことが、個人情報の消去依頼の扱いに合うかは、**法務の確認待ち：L7**。
- 個人情報の削除依頼（法務の L7）で、履歴の名前を「削除された利用者」に置き換えるかは、security の領域と法務で決める。

## 5. ログイン

### 5.1 メール（コードとリンク）

```
 1. メールアドレスを入れる → POST /api/auth/email-otp/send-verification-otp
    （アカウントの有無にかかわらず、同じ応答と同じ時間で返す）
 2. メール：6 桁のコードと、リンク https://<brand>.<domain>/login/verify#e=<email>&c=<code>
 3a. コードを入力 → POST /api/auth/sign-in/email-otp
 3b. リンクを開く → 画面が「ログイン」のボタンを出す → 押すと 3a と同じ POST
 4. セッションのクッキーを受ける → ワークスペースの選択へ
```

- リンクの中身を URL のフラグメント（`#`）に置き、開いただけではサーバーに送らない。メールの安全のための自動の読み込み（リンクの先読み）が、1 回限りのコードを消費したり、ログを残したりしないようにするため。押すボタンを挟むのも同じ理由。
- コードは 6 桁、10 分、試行 3 回（Better Auth の既定の 5 分を 10 分に延ばす。メールの届きの遅れに備える）。保存は `hashed`。
- 新しいメールアドレスなら、この手順でアカウントを作る（招待や許可したドメインがなければ、入れるワークスペースはない。新しいワークスペースを作る画面を出す）。

### 5.2 Google

- OIDC。`email_verified` が真のときだけ、同じメールアドレスのアカウントに結ぶ（DT-AUTH-001）。
- 取得する範囲は `openid email profile` だけ。

### 5.3 パスキー

- ログイン後に、設定から登録する。登録には `freshAge` の中のログインを求める。
- `rpID` は `<brand>.<domain>`。ログイン画面で条件付きの UI（自動入力）を出す。
- デスクトップ（Electron）は、6.5 節のシステムのブラウザの経路で使える（本家のデスクトップはパスキーを使えない）。
- 1 アカウント 10 個まで。

### 5.4 アカウントの結び付け

DT-AUTH-001。ログイン手段の識別子が、どのアカウントになるか。上から評価し、最初に当たった行。

| # | 条件 | 結果 |
| --- | --- | --- |
| 1 | その識別子（Google の `sub`、パスキーの ID）がすでにアカウントに結ばれている | そのアカウント |
| 2 | Google で、`email_verified` が偽 | 拒否。「メールでログインしてください」 |
| 3 | 同じメールアドレスのアカウントがある（メールの OTP、または `email_verified` の Google） | そのアカウントに識別子を結ぶ。結んだことをメールで通知する |
| 4 | それ以外 | 新しいアカウント |

- 行 3 は、メールアドレスを持つ人が同じ人だとみなす。Google のアカウントのメールアドレスが別の人に再利用される危うさは、Google の `email_verified` と、結んだ時の通知メールで抑える。

### 5.5 流量制限

| 対象 | 上限 |
| --- | --- |
| OTP の送信（メールアドレスごと） | 1 時間に 5 回 |
| OTP の送信（IP ごと） | 1 時間に 30 回 |
| OTP の検証（コードごと） | 3 回（超えたら新しいコードが必要） |
| ログインの試み（IP ごと） | 1 分に 30 回 |

- WAF のレートの規則と、認証サービスの中のカウント（Valkey）の両方で行う。上限を超えても、送信の応答は同じ形で返す（メールアドレスの有無を明かさない）。

## 6. セッションと同期のチケット

ADR-0035。

### 6.1 クッキー

- セッションのクッキーは、`<brand>.<domain>` の HttpOnly・Secure・`SameSite=Lax`・`Path=/`。名前の接頭辞は `<brand>`（Better Auth の設定で変える。設定の名前は E4 で確認する）。
- 状態を変える API（`POST`・`PUT`・`DELETE`）は、`Origin` がワークスペースのオリジンであることを確認する（CSRF）。Better Auth の信頼するオリジン（`trustedOrigins`）も同じ一覧にする。
- 複数のアカウント：`multi-session` で、1 つのブラウザに 5 つまで。ローカル DB はアカウント×ワークスペースで分かれている（ADR-0014）ので、切り替えても混ざらない。

### 6.2 期限と確認

| 項目 | 値 |
| --- | --- |
| 使わないままの期限 | 30 日（本家と同じ）。`expiresIn` 30 日、`updateAge` 1 日 |
| 重い操作の最近のログイン（`freshAge`） | 1 日。パスキーの登録、メールアドレスの変更、アカウントの削除、オーナーの操作 |
| 確認のコピー | 認証サービスがセッションの有効を Valkey にコピーする（キーはトークンの SHA-256、TTL 5 分）。他のサービスはコピーを読み、なければ内部の API に聞く |

- 絶対の期限（使っていても切れる時間）は MVP では置かない。オフラインで長く使う端末が、つながった時に切れていると、送れない outbox がたまるため。Enterprise の設定（MVP の後）で追加する。
- セッションが切れても、ローカル DB と outbox は消さない。ログインし直したら、同じアカウント×ワークスペースの DB から続ける（ADR-0005）。
- **コピーの作り方**：認証サービスだけが、次の手順で作る。
  1. 鍵がないときだけ、自分の番号の「作りかけ」の印を 5 秒置く（`SET NX`）。置けなければ、`auth.session` を引いて答え、キャッシュは作らない。
  2. writer から `auth.session` を読む。reader は遅れていることがあるので、キャッシュを作る時には使わない。
  3. 印がまだ自分のものなら、コピーに置き換える（Lua で比べて書く）。消えていたら、キャッシュを作らない。

### 6.3 チケットの発行

DT-AUTH-002。`POST /sync/ticket {workspace_id, client_id}`。上から評価し、最初に当たった行。

| # | 条件 | 応答 | クライアント |
| --- | --- | --- | --- |
| 1 | セッションに `wipe_requested` がある（リモート消去。[security.md](security.md) の 4.3 節） | `401 wipe_required` | そのアカウントのローカル DB を、未送信を確認せずにすべて消し、ログイン画面へ |
| 2 | セッションがない・切れた・取り消された | `401` | ログイン画面。ローカル DB は残す |
| 3 | アカウントがそのワークスペースの `User` を持たない | `404`（ワークスペースの有無を明かさない） | ローカル DB を outbox ごと消す（件数を示してから。[bootstrap-and-partial-sync.md](bootstrap-and-partial-sync.md) の 7.6 節） |
| 4 | `User.status = suspended`、またはワークスペースが `pending_deletion` | `403 forbidden` | 同上 |
| 5 | ワークスペースのログインの制限（8 節）を、セッションのログイン手段が満たさない | `403 login_method_required`、`methods` | その手段でログインし直す画面。ローカル DB は残す |
| 6 | それ以外 | `200 {ticket, url}` | WebSocket で `hello` |

- 行 1 は security の領域の依頼で統合工程で追加した。取り消したセッションの行は、`wipe_requested` がある間は消さない（端末が次にチケットを求めるまで）。`wipe_requested` はセッション追加の列（`amr` と同じく Better Auth のセッション追加の列）。

- チケットは 60 秒・1 回限り（[sync-engine.md](sync-engine.md) の 9.3 節）。Valkey に SHA-256 だけを `{account_id, user_id, workspace_id, session_id, client_id}` と一緒に置く。
- Gateway は、`hello` でチケットを消費し、接続に `session_id` と `user_id` を結ぶ。
- 行 5 のために、セッションに「どの手段でログインしたか」（`amr`：`email_otp`・`google`・`passkey`、後に `saml`）を持つ（Better Auth のセッション追加の列。data-model への項目）。

### 6.4 取り消しの通知

| 契機 | 通知 | Gateway |
| --- | --- | --- |
| セッションの取り消し（本人、「すべての端末からログアウト」） | Valkey の `auth:revoked` に `session_id` | その `session_id` の接続に `kick: session_revoked` |
| 停止（`User.status = suspended`） | Writer の購読の削除（[permissions-and-teams.md](permissions-and-teams.md) の 7.4 節）と、Valkey の `auth:member_removed` に `(workspace_id, user_id)` | その人の接続に `kick: forbidden` |
| アカウントの削除を始めた時（求めから 30 日後。4.3 節） | 全セッションの取り消しと、全ワークスペースの停止 | 上の 2 つ |
| ログインの停止（乗っ取りの疑い。15 節の `account-takeover-response.md`） | `auth.user.loginLockedAt` を書き、その後の文で全セッションを取り消す。どちらも `narrowing_outbox` に書く（切り替えで失わないため。[ADR-0058](../decisions/0058-dr-permission-narrowing-journal.md)） | 1 行目と同じ |

- 目標：取り消し・停止から接続の切断まで p99 5 秒。
- Valkey の通知は落ちうるので、Gateway は 5 分ごとに、自分の接続の `session_id` の有効を、キャッシュ（6.2 節）でまとめて確認し、無効なものを切る。
- セッションの取り消しは、コミット後にコピーを消し、通知を流す。どちらかが済まなかった分は、Relay が `narrowing_outbox` の行からやり直す（[data-model/sync.md](data-model/sync.md) の 4 節）。API のトークンのキャッシュ（`api:cred:`）も同じ。
- キャッシュを消すだけだと、取り消し前に `auth.session` を読んでいたリクエストが、消した後に古いコピーを書き、キャッシュの期限（5 分）まで、取り消したセッションでチケットを取り直せた。
- 切られたクライアントは、再接続でチケットを求め、DT-AUTH-002 の行 1〜4 に当たる。
- **セッションを作る時は、同じトランザクションで `auth.user` の行を `FOR SHARE` で取る。** ログインが止まっていない（`loginLockedAt` が空）ことと、使ったメールアドレス・外部のアカウント・パスキーが今もあることを見てから書く。手段を追加する時は、続けて使っているセッションの行も取り、生きていることを見る。手段を確認した時に 1 回見るだけでは、見直しが終わってログインを再開した後に、セッションができることがある。
- **書いた後にも、同じことをもう一度見る。** 同じ行を `FOR SHARE` で取り直して見て、合わなければ、消してから拒否する。ログインできたと答えるのは、その後にする。Better Auth では、書く前のフックと書き込みが、同じトランザクションになるとは限らない（Slack の [identity-and-access.md](../../../slack/docs/architecture/identity-and-access.md) の 12.1 節）。書く前に見るだけだと、その間にログインを止めて、見直して、開けた時に、後から書かれたセッションが残る（使い捨てのモデルで確認した）。
  - **ログインを再開するのは、止めてから 5 分より後にし、直前に、生きているものの一覧をもう一度作って見る。** 途中だったリクエストが終わるのを待たないと、その後に、セッションやパスキーが書かれる。5 分は、この見直しで置いた値である。

### 6.5 Electron

```
 Electron（main）                         システムのブラウザ                 認証サービス
  │ verifier を作り、challenge = SHA-256(verifier)
  │ open https://<brand>.<domain>/login?desktop=<challenge> ─▶│
  │                                        │ 5 節のどれかでログイン（パスキーも可）
  │                                        │ POST /api/desktop/code {challenge} ─▶│ 60 秒・1 回限りの code
  │◀── <brand>://auth/callback?code=… ──────│
  │ POST /api/desktop/exchange {code, verifier} ───────────────────────────────▶│
  │◀────────────────────────────── Set-Cookie（Electron のセッションの区画） ─────│
```

- Electron の中でログイン画面（Google の OAuth、パスキー）を開かない。Google は埋め込みの WebView からの OAuth のリクエストを `disallowed_useragent` で拒否する（[Upcoming security changes to Google's OAuth 2.0 authorization endpoint in embedded webviews](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)、2026-09-28 に確認）。Electron のウィンドウがそれに当たるかは**未検証**だが、システムのブラウザを使えば問題にならない。パスキーの扱いも OS のブラウザの方が確か。
- `code` は `challenge` に結ぶ。他のアプリがディープリンクを横取りしても、`verifier` がなければ交換できない（RFC 7636 の PKCE の考え方）。
- ディープリンクの形は [client-app.md](client-app.md) の 11 節の規則（スキームは開発リポジトリの作成時に決める）。

### 6.6 ログアウト

- 既定は「この端末からログアウト」：この端末のセッションを取り消し、そのアカウントのローカル DB をすべて消す。未送信の outbox があれば、先に件数を示して確認する（ADR-0005）。
- 「すべての端末からログアウト」：全セッションを取り消す（6.4 節）。他の端末のローカル DB は、次にチケットを求めて `401` になった時点では消さない（その端末でログインし直せば続けられる）。
- 本家は、ログアウトですべてのセッションを切る。本システムは、この端末だけを既定にする。1 つの端末のログアウトで、他の端末のオフラインの作業（outbox）が送れなくなるのを避けるため。

## 7. 招待と参加

### 7.1 モデル

```ts
model("Invitation", {
  groups: { rule: "admin" }, load: { strategy: "instant" }, delete: { mode: "hard" },
  fields: {
    email:      { type: "string", conflict: "server_only", max: 320, pii: "identity" },
    role:       { type: "enum<admin,member,guest>", conflict: "server_only" },
    team_ids:   { type: "set<ref:Team>", conflict: "set", max: 50, on_delete: "remove" },
    invited_by: { type: "ref:User", conflict: "server_only", nullable: true, on_delete: "nullify" },
    expires_at: { type: "timestamp", conflict: "server_only" },
    status:     { type: "enum<pending,accepted,revoked,expired>", conflict: "server_only" },
  },
});
```

- トークンは同期する行に入れない。サーバーだけの表 `invitation_tokens(workspace_id, invitation_id, token_hash)` に SHA-256 だけを置く。
- 期限は 7 日（本システムの値。本家は**未検証**）。作り直すと新しい招待になり、前のトークンは無効。
- **招待のメールは、通知係が送る**（2026-12-26 に決定）。`sync_actions` に `Invitation` の作成があれば、行を writer で読み直し、`pending` で期限内の時だけ、リンクを作って送る。インポートで作った招待も送る。
  - トークンは乱数にせず、招待の ID と鍵（`mail-key`）から HMAC-SHA-256 で作る。通知係はキューから ID しか受け取らないので、乱数ではリンクを作れない。形と鍵の入れ替え方は、Dropbox の [stores.md](../../../dropbox/docs/architecture/data-model/stores.md) の 5.2 節と [security.md](../../../dropbox/docs/architecture/security.md) の 5.3 節と同じである。
  - 同じ招待のメールが 2 通届くことがある。リンクはどちらも同じである。
- `role = guest` は、フラグの裏（[permissions-and-teams.md](permissions-and-teams.md) の 6.4 節）。
- グループは `role:admin`。`members_can_invite` を真にしたワークスペース（既定は偽）では、メンバーが招待を作れるが、招待の一覧は管理者にだけ届く（メンバーには自分が作った招待の結果だけを通知で知らせる）。

### 7.2 参加の経路

DT-AUTH-003。ログインしたアカウントが、ワークスペースに入る経路。上から評価し、最初に当たった行。

| # | 条件 | 結果 |
| --- | --- | --- |
| 1 | すでに `User` がある（`active`） | 入る |
| 2 | すでに `User` がある（`suspended`） | 入れない（`403`） |
| 3 | 招待のトークンがあり、期限内で、`pending` で、招待のメールアドレスがアカウントの確認済みのメールアドレスと同じ（大文字・小文字を区別しない） | 参加（7.3 節）。`role` と `team_ids` は招待のとおり |
| 4 | 招待のトークンがあるが、メールアドレスが違う | 入れない。「招待は別のメールアドレス宛てです」と示す |
| 5 | 招待リンク（7.4 節）が有効 | `member` で参加 |
| 6 | アカウントの確認済みのメールアドレスのドメインが、ワークスペースの許可したドメインにある | `member` で参加（本家と同じく招待なし） |
| 7 | それ以外 | 入れない（`404`。ワークスペースの有無を明かさない） |

### 7.3 参加の書き込み

- 参加は、認証サービスが Writer にシステムのトランザクション（`origin = api`、`actor = system`）を送る：`User` を作り、`team_ids`（なければワークスペースの既定のチーム）の `TeamMembership` を作り、招待を `accepted` にする。Writer は同じトランザクションで `SyncSubscription` を作る（[permissions-and-teams.md](permissions-and-teams.md) の 7 節）。
- 冪等：`client_tx_id` を `join:<workspace_id>:<account_id>` から作る。二重に押しても 1 回だけ効く（[ADR-0006](../decisions/0006-transactions-writer-and-idempotency.md)）。
- 参加後、`auth.workspace_directory` に反映される（4.1 節）。

### 7.4 招待リンクと許可したドメイン

- 招待リンク：ワークスペースに 1 つ。`workspace_invite_links(token_hash, created_by, created_at, disabled_at)`。管理者が作り直すと前のリンクは無効。有効・無効は管理者の設定（既定は無効）。
- 許可したドメイン：ワークスペースの設定 `allowed_email_domains`（10 個まで）。ドメインの持ち主の確認（DNS の TXT）を必須にする（確認の値と状態はサーバーだけの表 `workspace_domain_verifications`）。確認していないドメインを許すと、誰かが同じドメイン公開のメールサービスのアドレスを作って入れるため。本家の文書は、許可したドメインを追加する手順だけを書き、持ち主の確認に触れない（[Invite members](https://linear.app/docs/invite-members)、2026-09-28 に確認。確認を求めるかは**未検証**）。
- よく使われる公開メールのドメイン（`gmail.com` など）は、許可したドメインに入れられない。

## 8. ワークスペースのログインの制限

- ワークスペースの設定 `login_methods`：`email_otp`・`google`・`passkey`（後に `saml`）の部分集合。既定はすべて。`owner` だけが変えられる（DT-PERM-002 の行 1）。
- 判定はチケットの発行（DT-AUTH-002 の行 5）で行う。アカウントのログインは全体で 1 つなので、ログイン画面ではワークスペースの制限を知らない。
- オーナー・管理者は、制限にかかわらず入れる（本家と同じく、締め出しを防ぐ）。
- 制限を変えたら、満たさないセッションの接続を切る（Writer の設定変更後、Worker が該当の接続を Gateway に通知する）。

## 9. 後の SAML・SCIM

- SAML：`@better-auth/sso` の SAML（samlify）で、ワークスペースごとの IdP の設定を持つ。ワークスペースの許可したドメイン（確認済み）と結び、そのドメインのメールアドレスのログインを IdP へ送る。`amr = saml`。IdP の属性でロールを決める機能は使わず、ロールはワークスペース側で管理する（Writer を通すため）。
- SCIM：`@better-auth/scim` の SCIM 2.0 の受け口で受け、Users の作成・停止・削除を、Writer のシステムのトランザクション（参加、`status = suspended`）に変える。管理者の停止と IdP の停止は、別の列で持つ。それぞれが自分の印だけを消し、どちらかが残る間は `suspended` のままにする（[Slack の identity-and-access.md](../../../slack/docs/architecture/identity-and-access.md) の 5.4 節と同じ）。Groups はチームのメンバーシップに対応付けるかをそのときに決める。
- どちらも Enterprise の Epic（E13 以降）で、ADR を書いて追加する。

## 10. 障害のときの振る舞い

| イベント | 起きること | 備え |
| --- | --- | --- |
| 認証サービスが落ちた | 新しいログイン、チケットの発行ができない | すでに接続しているクライアントは続ける。切れたクライアントはローカルで読み書きを続け（outbox にたまる）、再接続を待つ（NFR-006 の考え方） |
| メールの送信事業者が遅れる・落ちる | OTP が届かない | Google とパスキーで入れる。送信の失敗は画面に「メールが届かない場合は…」を出す。送信事業者を 2 つにするかは notifications-and-inbox と決める |
| Valkey のキャッシュが落ちた | セッションの確認が内部の API に集まる | 内部の API を横に増やす。コピーは失われてよい |
| 取り消しの通知が落ちた | 取り消したセッションの接続が残る | 5 分ごとの確認（6.4 節） |
| Better Auth のバージョンアップで挙動が変わる | ログインが壊れる | 6 節の結合テストとログインの E2E を上げる前の必須にする。段階的なリリース |
| Google の障害 | Google でログインできない | メールの OTP とパスキー |

## 11. セキュリティ

- **アカウントの有無を明かさない**：OTP の送信、招待の受け入れ、ワークスペースの URL は、有無で応答と時間を変えない。
- **1 回限りのコードの扱い**：OTP と Electron の `code` はハッシュで保存する。リンクの中身はフラグメントに置き、アクセスログに残さない（5.1 節）。
- **セッションのクッキー**：HttpOnly・Secure・`SameSite=Lax`。`Origin` の確認。セッショントークンはログ・トレースに出さない。
- **チケット**：60 秒・1 回限り、URL に入れない（[sync-engine.md](sync-engine.md) の 11 節）。
- **取り消しの即時性**：停止・取り消しから切断まで p99 5 秒。
- **アカウントの乗っ取り**：メールアドレスの変更とパスキーの登録に、最近のログインを求め、古いアドレスへ通知する。新しい端末でのログインを、メールで通知する（設定で止められる）。
- **許可したドメイン**：DNS での確認を必須にし、公開メールのドメインを許さない（7.4 節）。
- **ワークスペースの手段の制限**：チケットの発行で強制する。ログイン画面だけの制限にしない。
- **第三者の部品**：Better Auth のバージョンの固定と、告知への対応の期限（3.4 節）。認証のコアを外の部品に頼る危うさを、包み（`packages/auth`）と結合テストで抑える。
- **データの所在（法務の L4）**：アカウントの表は東京の Aurora。メールの送信事業者に渡るのは、メールアドレスと OTP だけ。
- **テストデータ**：実在の人のメールアドレスを使わない（AGENTS.md）。`example.com` などの予約のドメインを使う。

## 12. テスト

- **表駆動テスト**：DT-AUTH-001（結び付け）、DT-AUTH-002（チケット）、DT-AUTH-003（参加の経路）。
- **結合テスト**（Testcontainers の PostgreSQL と Valkey、メール送信の模擬）：
  - OTP の送信・検証・試行の上限・期限、リンクの経路（フラグメントとボタン）。
  - Google の OIDC の模擬（`email_verified` の真偽）。
  - パスキーの登録とログイン（仮想の認証器。Playwright の WebAuthn の仮想の認証器を使う）。
  - 取り消し・停止から Gateway の切断まで 5 秒以内（Valkey の通知を落とした場合は 5 分の確認で切れる）。
  - 招待の期限、作り直し、メールアドレスの不一致。参加の二重押しで 1 回だけ効く。
  - ログインと手段の追加を、停止・見直し・再開と、任意の所で止めながら重ねる。再開後に使えるのは、本人が残した手段で、再開後に作ったセッションだけ（6.4 節。Better Auth を実際に動かして確認する）。
- **プロパティベーステスト**：
  - **PROP-AUTH-001（チケットの 1 回限り）**：任意の並列の `hello` で、同じチケットで確立する接続は 1 つだけ。
  - **PROP-AUTH-002（入り口の一致）**：任意のメンバーシップ・停止・招待・セッションの取り消しの列（コピーを作っている途中のリクエストと、コピーを消す前の停止を含む）の後、チケットの発行の可否が、`users` の `status`、`auth.session`、DT-AUTH-002 の結果と一致する（`workspace_directory` の遅れに左右されない）。
  - **PROP-AUTH-003（削除の猶予）**：削除の依頼・取り消し・通知の遅れ・ログインの停止・ほかのオーナーの脱退・管理者による停止・リージョンの切り替えをどの順で混ぜても、求めから 30 日より前にも、通知する前にも消えない。「これは私ではない」と答えたアカウントは消えない。取り消したアカウントは、何も知らせずに消えない。オーナーのいないワークスペースは残らない。依頼を取り消しても、管理者が止めた人は戻らない。
- **E2E**：Electron のログインの経路（システムのブラウザ → ディープリンク → 交換）。
- **ペンテスト**（E12）：アカウントの列挙、OTP の総当たり、招待の乗っ取り、ディープリンクの横取り。

## 13. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E4 | `auth-service-skeleton` | 3.3 節の認証サービス、Better Auth、`auth` スキーマ、`packages/auth` の包み |
| E4 | `login-email-otp` | 5.1 節のコードとリンク、流量制限（5.5 節） |
| E4 | `login-google` | 5.2 節と DT-AUTH-001 |
| E4 | `login-passkey` | 5.3 節 |
| E4 | `sessions-and-multi-account` | 6.1・6.2・6.6 節、セッションの一覧と取り消し |
| E4 | `sync-ticket` | 6.3 節と DT-AUTH-002（sync-engine の `sync-ticket` と同じ Story） |
| E4 | `revocation-propagation` | 6.4 節の Gateway への通知と 5 分の確認 |
| E4 | `electron-login` | 6.5 節（client-app と共同） |
| E4 | `invitations` | 7.1〜7.3 節と DT-AUTH-003 |
| E4 | `invite-link-and-domains` | 7.4 節、DNS の確認 |
| E4 | `workspace-login-methods` | 8 節 |
| E4 | `account-email-change-and-delete` | 4.2・4.3 節。30 日の猶予、通知、取り消し、PROP-AUTH-003 |
| E4 | `workspace-directory` | 4.1 節の入り口の表と、ワークスペースの選択画面 |
| E12 | `auth-pentest-scope` | 12 節のペンテストの範囲 |
| E13 以降 | `saml-sso`・`scim` | 9 節 |

## 14. 未解決の問い

- 認証ライブラリを Better Auth にするか、自前にするか、管理された IdP にするか。
- Better Auth の組織の部品を使うか。
- ログアウトですべての端末を切るか（本家）、この端末だけにするか。
- セッションに絶対の期限を置くか。
- 招待の期限。
- 許可したドメインに DNS の確認を求めるか。
- メールのログインを、リンクとコードの 2 つの部品で作るか、コードの 1 つにするか。

### 決定

2026-09-28 の既定案。E4 の実装とセキュリティのレビューで覆りうる。

- **部品**：Better Auth を `packages/auth` でラップして使う（ADR-0034）。
- **組織の部品**：使わない。ワークスペース・メンバー・招待は自前のモデルで、Writer を通す（ADR-0034）。
- **ログアウト**：既定はこの端末だけ。「すべての端末から」を別に置く（ADR-0035）。
- **絶対の期限**：MVP では置かない。使わないまま 30 日で切れる（ADR-0035）。
- **招待の期限**：7 日。
- **許可したドメイン**：DNS の確認を必須にする。
- **メールのログイン**：OTP の 1 つの部品で、コードとリンクの両方を作る。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| クッキーの接頭辞の設定の名前 | E4 の `auth-service-skeleton` |
| Better Auth の告知への対応の速さ（告知から修正のバージョンまで） | E4 の着手前に、セキュリティのレビューで調べる |
| メールの送信事業者（SES か、別の事業者か）と、2 つ持つか | notifications-and-inbox と法務の L1 の後 |
| SAML の IdP の属性でロールを決めるか、SCIM の Groups をチームに対応付けるか | Enterprise の Epic（E13 以降） |
| 本家のコード・招待の期限、ドメインの確認 | 公式資料では確認できなかった（**未検証**のまま） |

## 15. quality.md・runbooks・data-model への項目

### quality.md

- DT-AUTH-001〜003 の表駆動テスト、12 節の結合テスト、PROP-AUTH-001〜003 を E4 のリリースの基準にする。
- Better Auth のバージョンを上げる PR には、ログインの E2E（メール、Google の模擬、パスキー、Electron）を必須にする。
- 本番：ログインの成功率（手段ごと）、OTP の送信から検証までの時間の p95、流量制限に当たった数。
- 本番：取り消し・停止から切断までの p99 5 秒、5 分の確認で切った数（通知の取りこぼしの目安）。
- E12 の外部のペンテストに、12 節の項目を入れる。

### runbooks

- `auth-outage.md`：認証サービス・メール送信の障害中の案内と、回復の確認方法。
- `account-takeover-response.md`：乗っ取りの疑いのときに、ログインを止めて全セッションを取り消し、追加されたもの（パスキー、外部のアカウント、変えられたメールアドレス、API キー、許可したアプリ、招待、アカウントの削除依頼）を本人と見直して外し、最後にログインを再開する手順と、本人への連絡。API キー、許可したアプリ、招待は認証サービスの外で書かれるので、一覧は、開ける直前にもう一度作って見る。開けるのは、止めてから 5 分より後にする（2026-12-24 に順番を決めた。前は、いつ何を外すかがなかった。ログインを止めずに外すと、その間にまた追加された。使い捨てのモデルで確認した）。
- `better-auth-advisory.md`：部品の脆弱性の告知を受けたときの影響の判断と、上げの手順。
- `invite-abuse.md`：招待リンクや許可したドメインの悪用のときの止め方。

### data-model（索引への追加の提案）

| 表・モデル | 中身 | 節 |
| --- | --- | --- |
| `auth.user`・`auth.account`・`auth.session`・`auth.verification`・`auth.passkey` | Better Auth の表（アカウント、ログイン手段、セッション、確認コード、パスキー）。`session` に `amr`・`wipe_requested`、`user` に `loginLockedAt`・`deletionRequestedAt`・`deletionRemindedAt`・`deletionStartedAt` の列を追加する | 3.3、4.3、6.3、6.4 |
| `auth.workspace_directory` | アカウント → ワークスペースの入り口のコピー | 4.1 |
| `invitations`（`Invitation`）・`invitation_tokens` | 招待と、トークンのハッシュ | 7.1 |
| `workspace_invite_links` | 招待リンク | 7.4 |
| `WorkspaceSettings`（[permissions-and-teams.md](permissions-and-teams.md) の 3.3 節） | `members_can_invite`、`allowed_email_domains`（確認の状態はサーバーだけの表 `workspace_domain_verifications`）、`login_methods`、`default_team_id` | 7.4、8 |
| Valkey | チケット、セッションのキャッシュ、`auth:revoked`・`auth:member_removed` の通知、流量のカウント | 5.5、6 |

## 出典

いずれも 2026-09-28 に確認。

- Linear Docs, [Login methods](https://linear.app/docs/login-methods)、[Security & Access](https://linear.app/docs/security-and-access)、[Invite members](https://linear.app/docs/invite-members)
- Linear, [How we built multi-region support for Linear](https://linear.app/now/how-we-built-multi-region-support-for-linear)（2024-05-23）
- Better Auth Docs, [Hono integration](https://www.better-auth.com/docs/integrations/hono)、[PostgreSQL](https://www.better-auth.com/docs/adapters/postgresql)、[Session management](https://www.better-auth.com/docs/concepts/session-management)、[Email OTP](https://www.better-auth.com/docs/plugins/email-otp)、[Magic link](https://www.better-auth.com/docs/plugins/magic-link)、[Passkey](https://www.better-auth.com/docs/plugins/passkey)、[Multi session](https://www.better-auth.com/docs/plugins/multi-session)、[SSO](https://www.better-auth.com/docs/plugins/sso)、[SCIM](https://www.better-auth.com/docs/plugins/scim)、[Organization](https://www.better-auth.com/docs/plugins/organization)
- npm, `better-auth`・`@better-auth/passkey`・`@better-auth/sso`・`@better-auth/scim` のレジストリの情報（1.7.6、MIT）
- IETF, [RFC 7636: Proof Key for Code Exchange](https://www.rfc-editor.org/rfc/rfc7636)
