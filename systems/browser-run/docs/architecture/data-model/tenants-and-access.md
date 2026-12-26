# Data model: テナント、人、キー、監査

テナント、利用者と役割、API キー、MCP の許可、サポートの権限、監査ログ。振る舞いは [tenancy-and-access.md](../tenancy-and-access.md)、方針は [ADR-0080](../../decisions/0080-restricted-keys-with-ceilings.md)・[ADR-0081](../../decisions/0081-session-connect-token.md)・[ADR-0082](../../decisions/0082-audit-before-granting.md)・[ADR-0083](../../decisions/0083-row-retention-where-undecided.md)。

- RLS と `tenant_id` の置き方は [data-model.md](../data-model.md) の 3.3 節。
- サインインと MFA は [Auth0 の題材](../../../../auth0/docs/architecture/data-model.md)の OIDC を使う。ここには、本システム側に必要な行だけを置く。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--o{ tenant_keys : "wraps data with"
    tenants ||--o{ members : "has"
    users ||--o{ members : "joins as"
    tenants ||--o{ invitations : "invites"
    users ||--o{ console_sessions : "signs in"
    tenants ||--o{ api_keys : "owns"
    api_keys ||--|| api_key_slots : "counted by"
    members ||--o{ mcp_grants : "consents"
    tenants ||--o{ support_grants : "allows"
    tenants ||--o{ audit_events : "chains"
    tenants {
        uuid tenant_id PK
        text status
    }
    tenant_keys {
        uuid tenant_id PK
        integer key_version PK
        text status
    }
    members {
        uuid tenant_id PK
        uuid user_id PK
        text role
        text status
    }
    users {
        uuid user_id PK
        text idp_subject
    }
    invitations {
        uuid tenant_id PK
        uuid invitation_id PK
        timestamptz expires_at
    }
    console_sessions {
        uuid console_session_id PK
        uuid user_id
        timestamptz expires_at
    }
    api_keys {
        uuid tenant_id PK
        uuid key_id PK
        text_array scopes
        timestamptz expires_at
    }
    api_key_slots {
        uuid tenant_id PK
        uuid key_id PK
        integer used
        integer cap
    }
    mcp_grants {
        uuid tenant_id PK
        uuid grant_id PK
        uuid user_id
        text client_id
    }
    support_grants {
        uuid tenant_id PK
        uuid support_grant_id PK
        timestamptz expires_at
    }
    audit_events {
        uuid tenant_id PK
        bigint seq PK
        timestamptz occurred_at PK
        text action
    }
    platform_audit_events {
        bigint seq PK
        timestamptz occurred_at PK
        text action
    }
```

## 2. 表

### 2.1 `tenants`

契約の単位。環境（開発・本番）は、テナントを分けて表す（[ADR-0080](../../decisions/0080-restricted-keys-with-ceilings.md)）。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：行は消さない。`closed` で名前を空にする。S1 の量：500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NULL | 表示名。`closed` で NULL |
| `environment` | `text` | NOT NULL | `development`・`production` |
| `status` | `text` | NOT NULL | `pending`・`trial`・`active`・`closing`・`closed`（DT-TEN-003） |
| `trial_ends_at` | `timestamptz` | NULL | `trial` の始まりから 14 日 |
| `contracted_at` | `timestamptz` | NULL | 契約した時刻。試用の間は NULL。解約を取り消したときの戻り先を決める |
| `closing_at` | `timestamptz` | NULL | ここから 30 日は取り消せる |
| `closed_at` | `timestamptz` | NULL | |
| `terms_version` | `text` | NULL | 同意した規約（`legal.terms_version`） |
| `idp_required` | `boolean` | NOT NULL | 自分の会社の IdP でのサインインを必須にしたか（P20）。既定 `false`。IdP の設定そのものは、Auth0 の題材側が持つ |
| `keys_confirmed_epoch` | `integer` | NOT NULL | 所有者が確認した時の `region_authority.confirm_epoch`。作る時は、その時の値を入れる。小さければ、移る前のキーを使えない（[tenancy-and-access.md](../tenancy-and-access.md) の 4.5 節） |
| `created_at` | `timestamptz` | NOT NULL | |

- 措置（R1〜R5）は `tenant_restrictions` にだけ書き、`status` に混ぜない（[abuse-and-legal.md](abuse-and-legal.md)）。
- テナントの列挙は `tenant_directory()` だけが行う。返すのは `tenant_id` と `status` だけ。

### 2.2 `tenant_keys`

テナントのデータキー（DEK）。記録・ファイル・クロールの結果・コピーの鍵をラップする。形は [Auth0 の ADR-0045](../../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)。

- 書き込み元：`api`。見える範囲：テナント。区分 K。
- 保持：テナントの消去まで。`retired` は参照が 0 になったら消す。S1 の量：500〜1,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `key_version` | `integer` | NOT NULL | 主キー |
| `dek_ciphertext` | `bytea` | NULL | KMS でラップした鍵。文脈は `purpose=tenant-dek`・`tenant_id`・`key_version`。`destroyed` で NULL |
| `status` | `text` | NOT NULL | `current`・`active`・`retired`・`destroyed` |
| `created_at` | `timestamptz` | NOT NULL | |
| `destroyed_at` | `timestamptz` | NULL | |

- 一意：`(tenant_id) WHERE status = 'current'`。`CHECK ((status = 'destroyed') = (dek_ciphertext IS NULL))`。
- **保全が残る間は `destroyed` にしない。** 鍵を捨てると、保全した記録も読めなくなる（[data-model.md](../data-model.md) の 6 節の I17）。
- シークレットの値の鍵は、ここに置かない。`vault-prod` の `secret_values` が別に持つ。

### 2.3 `users`

サインインする人。テナントをまたいで 1 行。

- 書き込み元：`api`。見える範囲：運用。区分 P。
- 保持：最後の `members` が消えてから 30 日。S1 の量：約 5,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `user_id` | `uuid` | NOT NULL | 主キー |
| `idp_subject` | `text` | NOT NULL | OIDC の主体。全体で一意 |
| `email_ciphertext` | `bytea` | NOT NULL | 列の暗号 |
| `email_hash` | `bytea` | NOT NULL | 鍵付きのハッシュ。招待との突き合わせに使う |
| `display_name` | `text` | NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

- テナントの列がない。`api` は、サインインした本人と、同じテナントのメンバーだけを返す関数を通す。

### 2.4 `members`

テナントと人の組と、役割。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：外した行は 1 年。S1 の量：約 5,000 行。1 テナント 500 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `user_id` | `uuid` | NOT NULL | 主キー。→ `users` |
| `role` | `text` | NOT NULL | `owner`・`admin`・`developer`・`operator`・`auditor`（DT-TEN-001） |
| `status` | `text` | NOT NULL | `active`・`removed` |
| `invited_by` | `uuid` | NULL | |
| `joined_at` | `timestamptz` | NOT NULL | |
| `removed_at` | `timestamptz` | NULL | これより前に作った招待では戻れない |
| `idp_signed_in_at` | `timestamptz` | NULL | 会社の IdP を通ったサインインの最後の時刻。覚えているサインインの続きと、許可の更新では書かない |

- 有効な `owner` が 1 人以上いることを遅延制約トリガーで守る。

### 2.5 `invitations`

招待。7 日、1 回。

- 書き込み元：`api`。見える範囲：テナント。区分 P。
- 保持：使った・切れた時から 30 日。S1 の量：数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `invitation_id` | `uuid` | NOT NULL | 主キー |
| `email_hash` | `bytea` | NOT NULL | 鍵付きのハッシュ |
| `email_ciphertext` | `bytea` | NULL | 招待した相手のアドレス。列の暗号。使った時と切れた時に NULL にする |
| `token_hash` | `bytea` | NOT NULL | トークンのハッシュ。トークンは、招待の ID と `mail-key` から作る。全体で一意 |
| `mail_key_id` | `text` | NOT NULL | トークンを作った鍵の ID |
| `role` | `text` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | `CHECK (expires_at <= created_at + interval '7 days')` |
| `created_at` | `timestamptz` | NOT NULL | |
| `used_at` | `timestamptz` | NULL | 1 つの `UPDATE` で使い切る |

- 受け入れる時は、どのテナントの招待かがまだ分からない。`resolve_invitation()`（[data-model.md](../data-model.md) の 3.3 節）でテナントを決めてから、行を読む。

### 2.6 `console_sessions`

管理画面のサインイン。承認の「人のサインインである」を、この行で確認する（DT-APR-002）。貸すブラウザの `sessions` とは別のもの。

- 書き込み元：`api`。見える範囲：運用。区分 S。
- 保持：終わりから 30 日。S1 の量：約 1 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `console_session_id` | `uuid` | NOT NULL | 主キー |
| `user_id` | `uuid` | NOT NULL | → `users` |
| `cookie_hash` | `bytea` | NOT NULL | 一意 |
| `mfa_at` | `timestamptz` | NOT NULL | MFA を通した時刻 |
| `reauthenticated_at` | `timestamptz` | NULL | シークレットの登録は 5 分以内の再認証を求める |
| `last_seen_at` | `timestamptz` | NOT NULL | 30 分使わなければ無効 |
| `expires_at` | `timestamptz` | NOT NULL | 始まりから 12 時間 |
| `revoked_at` | `timestamptz` | NULL | |

### 2.7 `api_keys`

API キー。値は持たない（[ADR-0080](../../decisions/0080-restricted-keys-with-ceilings.md)）。

- 書き込み元：`api`。見える範囲：テナント。区分 S。
- 保持：失効・期限から 1 年。S1 の量：約 5,000 行。1 テナント 100 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `key_id` | `uuid` | NOT NULL | 主キー。値 `<brand>_sk_<キーの ID>_<秘密>` の中の ID |
| `secret_hash` | `bytea` | NOT NULL | |
| `scopes` | `text[]` | NOT NULL | 9 つの範囲の部分集合。承認・シークレット・メンバーの値は `CHECK` で拒否する |
| `access_profile_ids` | `uuid[]` | NOT NULL | 選べる接続の設定。空は「なし」 |
| `features` | `text[]` | NOT NULL | 画面の記録など、任意の機能。既定は空 |
| `owner_user_id` | `uuid` | NOT NULL | 担当の人 |
| `expires_at` | `timestamptz` | NOT NULL | `CHECK (expires_at <= created_at + interval '1 year')`。既定 90 日 |
| `last_used_at` | `timestamptz` | NULL | 1 分の粗さで書く |
| `revoked_at` | `timestamptz` | NULL | |
| `revoke_reason` | `text` | NULL | `rotated`・`leaked`・`removed` |
| `created_at` | `timestamptz` | NOT NULL | |

- 索引：`(key_id)` で全体に一意。キーの ID からテナントを引く関数だけが、RLS の前に動く。

### 2.8 `api_key_slots`

キーごとの同時実行数。設定の行と、よく変わる数を分ける。

- 書き込み元：`session-service`。見える範囲：テナント。区分 M。
- 保持：`api_keys` と同じ。S1 の量：`api_keys` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `key_id` | `uuid` | NOT NULL | 主キー。→ `api_keys` |
| `used` | `integer` | NOT NULL | `CHECK (used >= 0)`。`cap` を下げた時に超えうるのは `tenant_slots` と同じ |
| `cap` | `integer` | NOT NULL | キーを作るときに必ず決める |

- `tenant_slots` と同じ取り方をする。鍵をかける順は、いつもキー、テナントの順にする。

### 2.9 `mcp_grants`

人が MCP のクライアントに出した許し。人とクライアントの組。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：取り消しから 1 年。S1 の量：約 2,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `grant_id` | `uuid` | NOT NULL | 主キー。MCP のトークンにも入れる（[tenancy-and-access.md](../tenancy-and-access.md) の 4.1 節） |
| `user_id` | `uuid` | NOT NULL | `(tenant_id, user_id)` → `members` |
| `client_id` | `text` | NOT NULL | OAuth のクライアント |
| `scopes` | `text[]` | NOT NULL | |
| `access_profile_ids` | `uuid[]` | NOT NULL | 同意の時に人が選んだ設定（[ADR-0041](../../decisions/0041-mcp-tools-and-access-profiles.md)） |
| `granted_at` | `timestamptz` | NOT NULL | |
| `revoked_at` | `timestamptz` | NULL | |

- 一意：`(tenant_id, user_id, client_id) WHERE revoked_at IS NULL`。
- **取り消した行は、元に戻さない。** もう一度許可したら、新しい行を作る。取り消す前に渡したトークンは、前の `grant_id` を持つので通らない。
- 有効な間に範囲や接続の設定だけを選び直したら、同じ行を書き換える。`grant_id` は変わらない。
- `granted_at` が `region_authority.confirm_before` より前の行は、取り消した行と同じに扱う。もう一度許可したら、その行に `revoked_at` を入れ、新しい行を作る。移る直前に取り消したことが、大阪に届いていないことがあるためである。
- `tenants.idp_required` なら、トークンの更新で、許した人の `members.idp_signed_in_at` が 7 日以内かを見る。古ければ拒否し、この行は残す。

### 2.10 `support_grants`

テナントが、本システムの運用者に出す期限付きの許可。形は [Auth0 の ADR-0056](../../../../auth0/docs/decisions/0056-operator-access.md)。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：終わりから 1 年。S1 の量：数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `support_grant_id` | `uuid` | NOT NULL | 主キー |
| `scope` | `text[]` | NOT NULL | `operation_recording`・`screen_recording`・`settings` |
| `operator_ref` | `text` | NULL | 決まった運用者。NULL は当番の誰か |
| `granted_by` | `uuid` | NOT NULL | 所有者か管理者 |
| `expires_at` | `timestamptz` | NOT NULL | |
| `revoked_at` | `timestamptz` | NULL | |

- 期限の長さは引き継ぎ元に従う。見たことは `audit_events` と `platform_audit_events` の両方に残す。

### 2.11 `audit_events`

テナントの監査ログ。力を増やす操作は、許す前に書く（[ADR-0082](../../decisions/0082-audit-before-granting.md)）。追記だけ。テナントごとのハッシュチェーン（[Workday の ADR-0048](../../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md)）。

- 書き込み元：許す部品（`api`、`session-service`、`file-service`）。どれも `append_audit()` だけを使う。見える範囲：テナント。区分 A。
- 保持：1 年（`legal.audit_retention_days`）。月で分ける。S1 の量：1 日 約 5 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `seq` | `bigint` | NOT NULL | 主キー。テナントごとの連番。抜けなし |
| `occurred_at` | `timestamptz` | NOT NULL | 主キー。パーティションキー |
| `event_id` | `uuid` | NOT NULL | |
| `actor_kind` | `text` | NOT NULL | `user`・`api_key`・`mcp_client`・`operator`・`system` |
| `actor_id` | `text` | NOT NULL | |
| `action` | `text` | NOT NULL | `approval.approve`・`live_view.open`・`secret.release` など |
| `target` | `text` | NOT NULL | 対象の種類と ID |
| `result` | `text` | NOT NULL | `allowed`・`denied`・`done` |
| `reason_code` | `text` | NULL | |
| `request_id` | `text` | NULL | |
| `source_ip` | `inet` | NULL | 扱いは `legal.*`（L5・L6） |
| `prev_hash`・`hash` | `bytea` | NOT NULL | `hash = SHA-256(prev_hash ‖ 正規化した行)` |

- 値・URL のパス・ページの文字を書かない。
- シークレットの取り出しは、先に `vault-prod` の `secret_releases` に書かれる。`api` が PrivateLink で読みに行き、`secret.release` の行としてコピーする。
- 行とチェーンの先頭を、別のアカウント（`log-archive`）へコピーする。
- `(tenant_id, seq)` の一意は、月の区画をまたぐと DB では守れない。`append_audit()` が、テナントごとの助言ロックの中で番号を付ける。

### 2.12 `platform_audit_events`

運用者と措置の監査。テナントの外。形は `audit_events` と同じで、チェーンは全体で 1 本。

- 書き込み元：`api` の運用者向けのエンドポイント。見える範囲：運用。区分 A。
- 保持：1 年。月で分ける。S1 の量：1 日 数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `seq` | `bigint` | NOT NULL | 主キー |
| `occurred_at` | `timestamptz` | NOT NULL | 主キー。パーティションキー |
| `event_id` | `uuid` | NOT NULL | |
| `target_tenant_id` | `uuid` | NULL | 対象のテナント |
| `operator_ref` | `text` | NOT NULL | |
| `action` | `text` | NOT NULL | |
| `target`・`result` | `text` | NOT NULL | |
| `reason_code`・`case_ref` | `text` | NULL | |
| `prev_hash`・`hash` | `bytea` | NOT NULL | |
