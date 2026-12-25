# Data model: 送信先の方針

テナントの送信先の一覧、セッションの署名した方針、例外の許可。振る舞いは [egress-control.md](../egress-control.md)、方針は [ADR-0006](../../decisions/0006-egress-proxy-and-ssrf.md)・[ADR-0050](../../decisions/0050-egress-channel-and-signed-session-policy.md)・[ADR-0052](../../decisions/0052-allowlist-patterns-and-exceptions.md)。

- **判定するのは `egress-proxy` だけ**で、`egress-proxy` はこの DB を読まない。署名した方針と許可を `host-agent` 経由で受けて確認する。
- 全体の禁止リスト（`global_denylist`）は [abuse-and-legal.md](abuse-and-legal.md)。`egress-proxy` のローカルの数と記録は [stores.md](stores.md) の 4 節。

## 1. ER 図

```mermaid
erDiagram
    host_lists ||--o{ access_profiles : "used by"
    sessions ||--o{ session_policies : "versions"
    sessions ||--o{ egress_grants : "widened by"
    approvals ||--o| egress_grants : "authorizes"
    host_lists {
        uuid tenant_id PK
        uuid host_list_id PK
        integer version PK
        text_array allow
        text_array deny
    }
    session_policies {
        uuid tenant_id PK
        uuid session_id PK
        integer policy_seq PK
        text mode
        timestamptz expires_at
    }
    egress_grants {
        uuid tenant_id PK
        uuid approval_id PK
        uuid session_id
        text host
        timestamptz expires_at
    }
```

## 2. 表

### 2.1 `host_lists`

名前を付けて使い回す一覧。直すたびに新しいバージョンの行を追加する。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：テナントの消去まで。S1 の量：約 3,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `host_list_id` | `uuid` | NOT NULL | 主キー |
| `version` | `integer` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | `(tenant_id, name, version)` で一意 |
| `allow` | `text[]` | NOT NULL | 200 まで。`crm.example` か `*.crm.example` の形だけ |
| `deny` | `text[]` | NOT NULL | 200 まで。両方に合えば拒否が勝つ |
| `updated_by` | `uuid` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

- セッションを作るときに中身をコピーする。後で直しても、走っているセッションは変わらない。
- 広げる更新は、監査の行を先に書く（[ADR-0082](../../decisions/0082-audit-before-granting.md)）。
- 形・公開接尾辞・Punycode は `api` が確認する。`CHECK` は数だけを見る。

### 2.2 `session_policies`

署名した方針。番号ごとに 1 行。追記だけ。

- 書き込み元：`session-service`。見える範囲：テナント。区分 C。
- 保持：`sessions` と同じ区画で消す（90 日）。S1 の量：1 日 約 149 万行。1 行は最大 32 KiB、ふつう 1 KB。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー。パーティションキー |
| `policy_seq` | `integer` | NOT NULL | 主キー。1 から。狭めるたびに 1 増える |
| `host_id` | `uuid` | NOT NULL | 方針を結ぶホスト |
| `mode` | `text` | NOT NULL | `list`・`public` |
| `allow` | `text[]` | NOT NULL | |
| `deny` | `text[]` | NOT NULL | |
| `ip_pool` | `text` | NOT NULL | `crawl`・`general`（[ADR-0053](../../decisions/0053-egress-ip-pools-and-affinity.md)） |
| `entry_kind` | `text` | NOT NULL | `sessions.kind` と同じ値 |
| `slow_hosts` | `jsonb` | NOT NULL | 遅らせるホストと速さ（R1）。ふだんは空 |
| `signature` | `bytea` | NOT NULL | KMS の非対称の鍵 |
| `signing_key_id` | `text` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 寿命の終わり ＋ 5 分 |
| `signed_at` | `timestamptz` | NOT NULL | |

- `policy_seq` が大きい行は、前の行より狭い。広げる差分は `session-service` が拒否し、プロパティベーステストで確認する。
- `(entry_kind = 'crawl') = (ip_pool = 'crawl')`。
- 宣言したシークレットがあるか、MCP のセッションなら `mode = 'list'`（[ADR-0010](../../decisions/0010-prompt-injection-and-approval-gates.md)）。

### 2.3 `egress_grants`

一覧にないホスト 1 つを、10 分だけ通す許可（[ADR-0043](../../decisions/0043-forced-approval-flow-and-grants.md)・[ADR-0052](../../decisions/0052-allowlist-patterns-and-exceptions.md)）。方針の行は変えない。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：90 日。S1 の量：1 日 数百行（既定は `deny`）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `approval_id` | `uuid` | NOT NULL | 主キー。→ `approvals`。1 つの承認に 1 つ |
| `session_id` | `uuid` | NOT NULL | |
| `host` | `text` | NOT NULL | 正確な名前 1 つ |
| `signature` | `bytea` | NOT NULL | 方針とは別の鍵 |
| `signing_key_id` | `text` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | `CHECK (expires_at <= signed_at + interval '10 minutes')` |
| `signed_at` | `timestamptz` | NOT NULL | |

- 生きている許可は 1 つのセッションに 10 まで。`api` が、セッションの助言ロックの中で数える。
- 拒否リスト・全体の禁止・アドレスの判定は越えられない。越えようとするホストには、依頼も作らない。
