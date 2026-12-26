# Data model: 公開 API・アプリ・Webhook・書き出し

[data-model.md](../data-model.md) の一部。規約はそちらの 3 節に従う。振る舞いは [api-and-webhooks.md](../api-and-webhooks.md)（4〜9 節）を正とする。決定は [ADR-0038](../../decisions/0038-public-api-shape-and-change-feeds.md)、[ADR-0039](../../decisions/0039-oauth-apps-scopes-and-rate-limits.md)、[ADR-0040](../../decisions/0040-signed-webhooks-delivery.md)、[ADR-0054](../../decisions/0054-server-assembled-downloads.md)。トークンの形式と Webhook の本文・見出しは [stores.md](stores.md) の 5・6 節、レート制限の鍵は同 2 節。

| 表 | 置き場所 | 書く |
| --- | --- | --- |
| `oauth_apps` | `public`、RLS の外 | 開発者の画面（`auth`）、`webhook-fanout`（`webhook_state` と `webhook_failing_since`） |
| `oauth_app_stops` | `public`、RLS の外 | `abuse_ops`（関数だけ） |
| `oauth_grants`・`oauth_tokens`・`oauth_codes` | `public`、RLS の外 | `auth`（OAuth の認可サーバー）。`oauth_grants` の `hook_*` の 4 列だけは `webhook-fanout` |
| `team_app_policies` | テナントの表 | 管理の API |
| `webhook_deliveries` | `public`、RLS の外 | `webhook-fanout`、`auth`（`challenge` の依頼と、URL を変えた時に閉じる） |
| `export_jobs` | テナントの表 | `api`・`link`（作成）、`api`（`export-results` を受けて状態） |

`oauth_*` の表は名前・パスを持たない。`app_subscriptions` の表は作らず、`oauth_grants` と `oauth_apps` の Webhook の状態から引く。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ oauth_apps : "develops"
    oauth_apps ||--o{ oauth_app_stops : "stopped by"
    oauth_apps ||--o{ oauth_grants : "granted"
    accounts ||--o{ oauth_grants : "authorizes"
    oauth_grants ||--o{ oauth_tokens : "issues"
    oauth_apps ||--o{ oauth_codes : "code for"
    accounts ||--o{ oauth_codes : "code of"
    namespaces ||--o{ oauth_grants : "app folder"
    tenants ||--o{ team_app_policies : "allows or blocks"
    oauth_apps ||--o{ team_app_policies : "policy for"
    oauth_apps ||--o{ webhook_deliveries : "delivers"
    tenants ||--o{ export_jobs : "exports"
    accounts ||--o{ export_jobs : "requested"

    accounts {
        uuid account_id PK
    }
    tenants {
        uuid tenant_id PK
    }
    namespaces {
        uuid ns_id PK
    }
    oauth_apps {
        uuid app_id PK
        uuid developer_account_id FK
        text name
        text kind "full app_folder"
        text client_type "confidential public"
        bytea client_secret_hash
        text allowed_scopes
        text webhook_url
        text webhook_state "none pending enabled retrying disabled_failing disabled_by_developer"
        bytea webhook_secret_ciphertext
        boolean first_party
    }
    oauth_app_stops {
        uuid stop_id PK
        uuid app_id FK
        text reason "abuse secret_leaked legal other"
        timestamptz stopped_at
        timestamptz lifted_at
    }
    oauth_grants {
        uuid account_id PK
        uuid app_id PK
        text scopes
        uuid app_folder_ns_id
        bigint hook_seq
        bigint hook_sent_seq
        bigint hook_sending_seq
        uuid hook_delivery_id
        timestamptz created_at
        timestamptz revoked_at
    }
    oauth_tokens {
        bytea token_hash PK
        text kind "at rt"
        uuid account_id FK
        uuid app_id FK
        uuid grant_family_id
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    oauth_codes {
        bytea code_hash PK
        uuid app_id FK
        uuid account_id FK
        text code_challenge
        text redirect_uri
        timestamptz expires_at
        timestamptz used_at
    }
    team_app_policies {
        uuid tenant_id PK
        uuid app_id PK
        text decision "allow block"
    }
    webhook_deliveries {
        uuid delivery_id PK
        text kind "notify challenge"
        uuid app_id FK
        integer account_count
        integer attempts
        text result
        timestamptz expires_at
        timestamptz created_at
    }
    export_jobs {
        uuid tenant_id PK
        uuid export_id PK
        uuid actor_id
        uuid link_id
        text format "zip file"
        text state
        integer file_count
        bigint total_bytes
        timestamptz expires_at
    }
```

- `oauth_*` の主体（`accounts`）への関係は論理参照（S2 で同じディレクトリのクラスタにあるので外部キーを張ってよいが、`auth` スキーマとの間は張らない）。
- `oauth_grants.app_folder_ns_id` → `namespaces` は論理参照（RLS の外の表から名前空間の表へ）。

## 2. 表

### 2.1 `oauth_apps`・`oauth_app_stops`

公開 API のアプリ（自社のクライアントも 1 つのアプリとして登録する。`first_party`）。定義元：[api-and-webhooks.md](../api-and-webhooks.md) の 7・9 節。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `app_id` | `uuid` | NOT NULL | `uuidv7()` | `client_id` として使う |
| `developer_account_id` | `uuid` | NOT NULL | — | |
| `name` | `text` | NOT NULL | — | アプリ名（アプリのフォルダー名 `アプリ/<アプリの名前>` にも使う） |
| `kind` | `text` | NOT NULL | — | `full`・`app_folder` |
| `client_type` | `text` | NOT NULL | — | `confidential`・`public`（どちらも PKCE の `S256` を求める） |
| `client_secret_hash` | `bytea` | NULL | — | シークレットを持つアプリシークレットの SHA-256 |
| `redirect_uris` | `text[]` | NOT NULL | — | 完全一致（ループバックはポートだけ任意） |
| `allowed_scopes` | `text[]` | NOT NULL | — | [api-and-webhooks.md](../api-and-webhooks.md) の 7.2 節のスコープの部分集合 |
| `webhook_url` | `text` | NULL | — | `https`、私的なアドレスに解決しないもの |
| `webhook_state` | `text` | NOT NULL | `'none'` | `none`・`pending`（`challenge` の待ち）・`enabled`・`retrying`・`disabled_failing`・`disabled_by_developer` |
| `webhook_failing_since` | `timestamptz` | NULL | — | 24 時間で `disabled_failing` |
| `webhook_secret_ciphertext` | `bytea` | NULL | — | `<brand>_whsec_…` を `column-key` で暗号化した値（[security.md](../security.md) の 5.3 節） |
| `webhook_secret_prev_ciphertext` | `bytea` | NULL | — | 入れ替えの間の古いシークレット |
| `webhook_secret_prev_until` | `timestamptz` | NULL | — | 新旧を並べて署名する期限（24 時間） |
| `first_party` | `boolean` | NOT NULL | `false` | 自社のクライアント（レート制限のアカウントのバケットを共有） |
| `created_at`・`updated_at` | `timestamptz` | NOT NULL | `now()` | |

- キー：PK `app_id`。
- 索引：`(developer_account_id)` — 開発者の画面。`(webhook_state) WHERE webhook_state IN ('enabled','retrying')` — 送信の対象。
- CHECK：`kind IN (…)`、`client_type IN (…)`、`client_type = 'public' OR client_secret_hash IS NOT NULL`、`webhook_state = 'none' OR webhook_url IS NOT NULL`、`webhook_url IS NULL OR webhook_url LIKE 'https://%'`、`(webhook_secret_prev_ciphertext IS NULL) = (webhook_secret_prev_until IS NULL)`。
- アプリ全体を止めているかは、ここに書かず、`oauth_app_stops` の行から読む。
- 保持：削除まで（削除で認可とトークンを無効にする）。S1 の量：約 1 万行。

`oauth_app_stops` は、アプリ全体を止める理由を 1 件 1 行で持つ（[api-and-webhooks.md](../api-and-webhooks.md) の 7.4 節）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `stop_id` | `uuid` | NOT NULL | `uuidv7()` | |
| `app_id` | `uuid` | NOT NULL | — | |
| `reason` | `text` | NOT NULL | — | `abuse`・`secret_leaked`・`legal`・`other` |
| `stopped_by` | `text` | NOT NULL | — | 止めた担当（運用の人の ID） |
| `stopped_at` | `timestamptz` | NOT NULL | `now()` | |
| `lifted_by` | `text` | NULL | — | 解除した担当 |
| `lifted_at` | `timestamptz` | NULL | — | 解除した時刻 |

- キー：PK `stop_id`。FK `app_id` → `oauth_apps`。索引：`(app_id) WHERE lifted_at IS NULL` — 止めているか。
- CHECK：`reason IN (…)`、`(lifted_at IS NULL) = (lifted_by IS NULL)`。
- RLS：なし。書くのは、`abuse_ops` が呼ぶ `stop_app(app_id, reason)` と `lift_app_stop(stop_id)` だけである（[data-model.md](../data-model.md) の 3.3 節）。前者は、自社のクライアントを拒否し、開発者への `mail` を、開発者のアカウントのテナントの outbox に、同じトランザクションで書く。後者は、取り消していない認可が残っていれば 409 を返す。
- 読むのは、`auth`、`webhook`、`auth_verify_token()` である。
- 保持：アプリの行がある間は残す。S1 の量：数十行。

### 2.2 `oauth_grants`

利用者のアプリの認可（[ADR-0039](../../decisions/0039-oauth-apps-scopes-and-rate-limits.md)）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `account_id` | `uuid` | NOT NULL | — | |
| `app_id` | `uuid` | NOT NULL | — | |
| `scopes` | `text[]` | NOT NULL | — | 許したスコープ（書きは読みを含む） |
| `app_folder_ns_id` | `uuid` | NULL | — | アプリのフォルダーの名前空間（`kind = 'app_folder'`。トークンの `root_ns` をここに固定） |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |
| `revoked_at` | `timestamptz` | NULL | — | 取り消しで、すべてのトークンを無効にし、Webhook の対象から外す |
| `hook_seq` | `bigint` | NOT NULL | `0` | このアカウントに変更があるたびに 1 上げる（1 秒のウィンドウ。Webhook を持つアプリだけ） |
| `hook_sent_seq` | `bigint` | NOT NULL | `0` | アプリに通知し終えた `hook_seq`。小さい間は「未送」 |
| `hook_sending_seq` | `bigint` | NULL | — | 途中の依頼に入れた時の `hook_seq`。2xx が返ったら、`hook_sent_seq` をここまで進める |
| `hook_delivery_id` | `uuid` | NULL | — | 途中の依頼（`webhook_deliveries.delivery_id`）。依頼が終わったら、上の列と一緒に空に戻す |

- キー：PK `(account_id, app_id)`。FK `app_id` → `oauth_apps`。
- 索引：`(app_id, account_id) WHERE revoked_at IS NULL` — Webhook の扇（名前空間を読める主体 ∩ Webhook を持つアプリの認可）。`(app_id, account_id) WHERE hook_seq > hook_sent_seq` — 未送のアカウント。`(hook_delivery_id) WHERE hook_delivery_id IS NOT NULL` — 結果の反映。
- CHECK：`(hook_sending_seq IS NULL) = (hook_delivery_id IS NULL)`。
- 行は、利用者が同意した時に、認可コードと同じトランザクションで作る。取り消した後にもう一度同意したら、同じ行の `revoked_at` を空に戻し、`scopes` を入れ直す。
- 保持：取り消しから 1 年（この文書で決めた）。S1 の量：約 50 万行。

### 2.3 `oauth_tokens`

アプリのアクセストークンとリフレッシュトークン（端末の資格情報は `auth.device_credentials`）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `token_hash` | `bytea` | NOT NULL | — | `<brand>_at_…`・`<brand>_rt_…` の SHA-256 |
| `kind` | `text` | NOT NULL | — | `at`（4 時間）・`rt` |
| `account_id` | `uuid` | NOT NULL | — | |
| `app_id` | `uuid` | NOT NULL | — | |
| `grant_family_id` | `uuid` | NOT NULL | — | 同じ認可から出た系列（再使用で系列ごと無効） |
| `scopes` | `text[]` | NOT NULL | — | |
| `root_ns_id` | `uuid` | NULL | — | アプリのフォルダーのとき固定する名前空間 |
| `expires_at` | `timestamptz` | NOT NULL | — | `at` 4 時間、`rt` は使わないまま 90 日 |
| `used_at` | `timestamptz` | NULL | — | `rt` を最初に使った時刻（使うたびに替える） |
| `token_ciphertext` | `bytea` | NULL | — | `rt` の行だけ。このトークンと、一緒に出したアクセストークンを、1 つ前のトークンから導いた鍵で暗号化した値。鍵は保存しない。使われたら消す（[api-and-webhooks.md](../api-and-webhooks.md) の 7.1 節） |
| `revoked_at` | `timestamptz` | NULL | — | |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |

- キー：PK `token_hash`。FK `app_id` → `oauth_apps`。
- 索引：`(grant_family_id)` — 再使用の検出での系列の無効化。`(account_id, app_id)` — 認可の取り消し、チームの方針でアプリを止めたときの無効化。`(expires_at)` — 掃除。
- CHECK：`kind IN ('at','rt')`、`used_at IS NULL OR token_ciphertext IS NULL`。
- 保持：期限か取り消しから 7 日で消す（再使用の検出のため）。S1 の量：約 200 万行。

### 2.4 `oauth_codes`

認可コード（1 回、10 分）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `code_hash` | `bytea` | NOT NULL | — | |
| `app_id` | `uuid` | NOT NULL | — | |
| `account_id` | `uuid` | NOT NULL | — | |
| `scopes` | `text[]` | NOT NULL | — | |
| `code_challenge` | `text` | NOT NULL | — | PKCE の `S256` の値（`plain` を受けない） |
| `redirect_uri` | `text` | NOT NULL | — | |
| `auth_epoch` | `bigint` | NOT NULL | — | ログイン手段を確認した時の `accounts.auth_epoch`。交換の時に、現在の値と違えば拒否する（[accounts-and-teams.md](../accounts-and-teams.md) の 5.4 節） |
| `expires_at` | `timestamptz` | NOT NULL | `now() + 10 min` | |
| `used_at` | `timestamptz` | NULL | — | 2 回目の使用で、そのコードから出したトークンを無効にする |

- キー：PK `code_hash`。索引：`(expires_at)` — 掃除。`(account_id, app_id) WHERE used_at IS NULL` — 認可を取り消した時に、使っていないコードを消す。
- 保持：期限の 1 日後に消す。S1 の量：数千行。

### 2.5 `team_app_policies`

チームの管理者のアプリの許す・止める（[api-and-webhooks.md](../api-and-webhooks.md) の 7.3 節）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | — | |
| `app_id` | `uuid` | NOT NULL | — | |
| `decision` | `text` | NOT NULL | — | `allow`・`block` |
| `decided_by` | `uuid` | NOT NULL | — | `member_id` |
| `decided_at` | `timestamptz` | NOT NULL | `now()` | |

- キー：PK `(tenant_id, app_id)`。
- `block` にしたら、同じトランザクションで outbox に `access_changed`（`kind: app_block`、`tenant_id`、`app_id`）を書く。`auth` が、そのテナントのメンバーの、そのアプリのトークンを無効にする。`oauth_grants` の行をロックする順番は、[api-and-webhooks.md](../api-and-webhooks.md) の 7.3 節にある。
- RLS：テナント。Webhook の依頼を作る時の確認は、`webhook_accounts()` が、止めているかどうかだけを返す（[data-model.md](../data-model.md) の 3.3 節の X6）。S1 の量：約 1 万行。

### 2.6 `webhook_deliveries`

Webhook の送信の依頼と記録（[ADR-0040](../../decisions/0040-signed-webhooks-delivery.md)、[api-and-webhooks.md](../api-and-webhooks.md) の 9.4 節）。1 回の送信に 1 行で、再試行も別の行にする。本文のアカウントの一覧は持たない（数だけ）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `delivery_id` | `uuid` | NOT NULL | `uuidv7()` | `<Brand>-Delivery-Id` |
| `kind` | `text` | NOT NULL | `'notify'` | `notify`・`challenge` |
| `app_id` | `uuid` | NOT NULL | — | |
| `account_count` | `integer` | NOT NULL | — | 1,000 まで。`challenge` は 0 |
| `attempts` | `smallint` | NOT NULL | `0` | 続けて失敗した回数 |
| `result` | `text` | NOT NULL | `'pending'` | 下の表 |
| `last_status` | `smallint` | NULL | — | 最後の HTTP の状態（接続の失敗は NULL） |
| `last_error` | `text` | NULL | — | `timeout`・`connect`・`redirect`・`private_address`・`tls`・`challenge_mismatch`・`expired`（期限切れ）・`no_result`（結果が来ない） |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |
| `expires_at` | `timestamptz` | NOT NULL | `now() + 50 s` | 過ぎたら送らない |
| `next_attempt_at` | `timestamptz` | NULL | — | 10 秒、30 秒、2 分、10 分、30 分、以後 1 時間（±10%） |
| `delivered_at` | `timestamptz` | NULL | — | |

| `result` | 意味 | 次に起きること |
| --- | --- | --- |
| `pending` | 結果を待っている | 結果を反映する。2 分たっても来なければ `dropped` にする |
| `delivered` | 2xx が返った | 終わり |
| `retrying` | 受け手が失敗した | `next_attempt_at` に、この行を `failed` にして、次の依頼を作る |
| `failed` | 受け手の失敗で閉じた | 終わり |
| `dropped` | 期限切れ、結果が来ない、URL の変更か停止で閉じた | 終わり。未送のアカウントがあれば、次の依頼を作る |

- キー：PK `delivery_id`。FK `app_id` → `oauth_apps`。UK `(app_id) WHERE result IN ('pending','retrying')` — 途中の依頼はアプリごとに 1 つ。
- 索引：`(app_id, created_at)` — 開発者の画面、送信の失敗の続き。`(next_attempt_at) WHERE result = 'retrying'` — 再試行。`(created_at) WHERE result = 'pending'` — 結果の来ない依頼。
- `challenge` の結果は、行がまだ `pending` の時だけ反映する。値が合っていれば `webhook_state` を `enabled` にする。
- 未送のアカウントは、`oauth_grants` の `hook_seq > hook_sent_seq` の行（2.2 節）。
- 保持：30 日。S1 の量：約 3,000 万行。

### 2.7 `export_jobs`

サーバーで組み立てるダウンロード（フォルダーの ZIP、1 つの URL のファイル。[ADR-0054](../../decisions/0054-server-assembled-downloads.md)）。D-11。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | — | 対象の名前空間の持ち主のテナント |
| `export_id` | `uuid` | NOT NULL | `uuidv7()` | S3 の `x/<tenant_id>/<export_id>/` |
| `source` | `text` | NOT NULL | — | `api`・`web`・`link` |
| `actor_id` | `uuid` | NULL | — | ログインした主体（共有リンクの匿名は NULL） |
| `link_id` | `uuid` | NULL | — | 共有リンクから |
| `format` | `text` | NOT NULL | — | `zip`・`file` |
| `state` | `text` | NOT NULL | `'queued'` | `queued`・`building`・`ready`・`failed`・`expired` |
| `reason` | `text` | NULL | — | `export_too_large`・`block_hash_mismatch`・`timeout` |
| `file_count` | `integer` | NOT NULL | — | 10,000 まで |
| `total_bytes` | `bigint` | NOT NULL | — | 20 GiB まで |
| `created_at` | `timestamptz` | NOT NULL | `now()` | |
| `ready_at` | `timestamptz` | NULL | — | |
| `expires_at` | `timestamptz` | NOT NULL | `now() + 1 day` | S3 の 1 日に合わせる |

- キー：PK `(tenant_id, export_id)`。UK `export_id`（`files/export/status`）。
- 索引：`(tenant_id, actor_id) WHERE state IN ('queued','building')` — 1 アカウントの同時 3 つの上限。`(expires_at)` — 掃除。
- CHECK：`file_count <= 10000`、`total_bytes <= 21474836480`、`(source = 'link') = (link_id IS NOT NULL)`、`source = 'link' OR actor_id IS NOT NULL`。
- 対象の名前・パスはここに持たない（S3 の `manifest` だけ）。
- RLS：テナント。保持：作成から 7 日（この文書で決めた）。S1 の量：数百万行。
