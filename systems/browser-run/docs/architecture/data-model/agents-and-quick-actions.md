# Data model: 接続の設定、承認、1 回だけの操作

エージェントに選ばせる設定、人の承認、1 回だけの操作の記録。振る舞いは [mcp-and-agent-safety.md](../mcp-and-agent-safety.md)・[quick-actions.md](../quick-actions.md)、方針は [ADR-0041](../../decisions/0041-mcp-tools-and-access-profiles.md)・[ADR-0043](../../decisions/0043-forced-approval-flow-and-grants.md)・[ADR-0046](../../decisions/0046-synchronous-quick-actions-and-one-retry.md)・[ADR-0047](../../decisions/0047-extraction-without-tools-and-with-evidence.md)・[ADR-0048](../../decisions/0048-result-cache-off-by-default.md)。

- ページの文字、ツールの本文、抽出の指示と結果は置かない。
- `mcp-server` は、消えて困る状態を持たない。

## 1. ER 図

```mermaid
erDiagram
    host_lists ||--o{ access_profiles : "gives list to"
    sessions }o--o| access_profiles : "opened with"
    sessions ||--o{ approvals : "asks"
    approvals ||--o| egress_grants : "becomes"
    sessions ||--o| quick_actions : "ran"
    quick_actions ||--o| extraction_calls : "extracted by"
    access_profiles {
        uuid tenant_id PK
        uuid access_profile_id PK
        text name
        integer version
    }
    approvals {
        uuid tenant_id PK
        uuid approval_id PK
        uuid session_id
        text kind
        text status
    }
    quick_actions {
        uuid tenant_id PK
        uuid action_id PK
        text result_type
    }
    extraction_calls {
        uuid tenant_id PK
        uuid action_id PK
        text provider
    }
```

## 2. 表

### 2.1 `access_profiles`

接続の設定。直すたびに `version` を上げ、前の値は監査に残す。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：テナントの消去まで。S1 の量：約 2,000 行。1 テナント 100 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `access_profile_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | テナントで一意 |
| `mode` | `text` | NOT NULL | `list`・`public`。MCP の許可に入れられるのは `list` だけ |
| `host_list_id` | `uuid` | NULL | → `host_lists`。`mode = 'list'` なら NOT NULL |
| `secret_names` | `text[]` | NOT NULL | 10 まで。`vault-prod` の名前で、外部キーはない |
| `file_policy` | `jsonb` | NOT NULL | ダウンロード・アップロードの可否、`unscannable`（`block`・`allow_with_warning`）、同じセッションでの再アップロード |
| `approval_policy` | `jsonb` | NOT NULL | 4 つの対象ごとに `deny`・`auto`・`approve`（[ADR-0043](../../decisions/0043-forced-approval-flow-and-grants.md)） |
| `idle_seconds` | `integer` | NOT NULL | 10〜1,200。MCP の既定 300 |
| `max_life_seconds` | `integer` | NOT NULL | 21,600 まで。MCP の既定 3,600 |
| `version` | `integer` | NOT NULL | |
| `updated_by` | `uuid` | NOT NULL | |
| `updated_at` | `timestamptz` | NOT NULL | |

### 2.2 `approvals`

強制の承認依頼と許可。1 つの対象に 1 行。

- 書き込み元：`approval_transition()` だけ。作る・取り消すのは `session-service` と `file-service`、決めるのは `api`。見える範囲：テナント。区分 A。
- 保持：90 日。`agent_reason` は 7 日。S1 の量：1 日 数千行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `approval_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | |
| `kind` | `text` | NOT NULL | `new_host`・`secret`・`download`・`upload` |
| `target` | `jsonb` | NOT NULL | 構造化した値：ホスト、シークレットの名前、ファイルの番号と SHA-256 |
| `target_hash` | `bytea` | NOT NULL | 画面で見た物と同じかを確認する |
| `status` | `text` | NOT NULL | `pending`・`approved`・`denied`・`expired`・`cancelled`・`used`・`lapsed` |
| `agent_reason` | `text` | NULL | エージェントが書いた文。200 字まで。信頼しない |
| `requested_by` | `text` | NOT NULL | |
| `requested_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 依頼しから 10 分 |
| `decided_by` | `uuid` | NULL | 決めた人の `user_id` |
| `decided_at` | `timestamptz` | NULL | |
| `console_session_id` | `uuid` | NULL | 決めた人のサインイン。API キーと接続トークンでは入らない |
| `grant_expires_at` | `timestamptz` | NULL | 承認から 10 分 |
| `used_at` | `timestamptz` | NULL | 1 回だけの許可に書く。`new_host` には書かない |

- 一意：`(tenant_id, session_id, target_hash) WHERE status = 'pending'`。
- 待っているものは 1 つのセッションに 5、1 時間に 20 まで。
- `CHECK (status NOT IN ('approved','denied','used','lapsed') OR decided_by IS NOT NULL)`。人が決めていない許可は作れない。
- 期限は、読むときに時刻で判定する。`expired`・`lapsed` を書く仕事が遅れても、許可は効かない。
- `approved` から `used` は、条件付きの `UPDATE` 1 回。シークレットでは、`vault-prod` の `secret_releases.approval_id` の一意制約が正で、この列は後からコピーする。

### 2.3 `quick_actions`

1 回だけの操作の記録。結果は持たない（[ADR-0046](../../decisions/0046-synchronous-quick-actions-and-one-retry.md)）。

- 書き込み元：`job-service`。見える範囲：テナント。区分 M。
- 保持：30 日。日で分ける。S1 の量：1 日 約 86 万行。30 日で約 2,600 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `action_id` | `uuid` | NOT NULL | 主キー。UUIDv7。パーティションキー |
| `session_id` | `uuid` | NULL | VM を借りられなければ NULL |
| `api_key_id` | `uuid` | NULL | |
| `outputs` | `text[]` | NOT NULL | `screenshot`・`pdf`・`html`・`markdown`・`links`・`json` |
| `target_host` | `text` | NULL | ホストだけ。URL のパスを書かない |
| `result_type` | `text` | NOT NULL | DT-QCK-001 の `error.type` か `ok` |
| `navigated` | `boolean` | NOT NULL | 真なら自動でやり直さない |
| `browser_ms` | `integer` | NULL | 表示用。請求は `usage_records` が正 |
| `bytes_out` | `bigint` | NULL | |
| `chromium_version` | `text` | NULL | |
| `suspect` | `boolean` | NOT NULL | 隔離の侵害の疑いがあるホストで動いた |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.4 `extraction_calls`

構造化の抽出の、モデルの呼び出し。

- 書き込み元：`job-service`。見える範囲：テナント。区分 M。
- 保持：30 日。`quick_actions` と同じ区画で消す。S1 の量：1 日 数万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `action_id` | `uuid` | NOT NULL | 主キー。→ `quick_actions` |
| `provider` | `text` | NOT NULL | `legal.extraction_providers` にあるもの |
| `model` | `text` | NOT NULL | |
| `tokens_in`・`tokens_out` | `integer` | NOT NULL | |
| `attempts` | `smallint` | NOT NULL | 2 まで |
| `unsupported_count` | `integer` | NOT NULL | 根拠の見つからない項目の数 |

- 指示、JSON Schema、ページの文字、答えは持たない。
- 使用量で請求する（P23。2026-12-23 に PM が決定）ので、請求の元になる行は保持を `usage_records` に合わせて別に作る。
