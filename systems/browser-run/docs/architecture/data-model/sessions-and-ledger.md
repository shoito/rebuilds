# Data model: セッションの台帳

3 種類の貸し出し（セッション、1 回だけの操作、クロール）の、ただ 1 つの台帳。振る舞いは [session-lifecycle.md](../session-lifecycle.md)、方針は [ADR-0004](../../decisions/0004-session-lifecycle-drain-and-patching.md)・[ADR-0025](../../decisions/0025-one-session-ledger-for-all-kinds.md)・[ADR-0026](../../decisions/0026-timers-run-on-host.md)・[ADR-0027](../../decisions/0027-fleet-api-direction-and-host-loss.md)・[ADR-0028](../../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)。

- **書き込み元は `session-service` の `transition()` だけ**である。ホストの報告も、当番の操作も、この関数を通る。`cdp-gateway`・ホスト・VM は、DB につながない。
- シークレットの値、URL、ページの文字を置かない。
- 同時実行数（`tenant_slots`）は [usage-and-billing.md](usage-and-billing.md)、方針（`session_policies`）は [egress-and-policies.md](egress-and-policies.md) にある。ホストのローカルの状態は [stores.md](stores.md) の 2 節。

## 1. ER 図

```mermaid
erDiagram
    sessions ||--o{ session_events : "explains"
    idempotency_keys |o--o| sessions : "created"
    hosts ||--o{ sessions : "runs"
    tenant_slots ||--o{ sessions : "counted by"
    sessions ||--o{ session_policies : "limited by"
    sessions ||--o| usage_meters : "measured by"
    sessions ||--o{ recordings : "recorded as"
    sessions {
        uuid tenant_id PK
        uuid session_id PK
        text kind
        text status
        uuid host_id
    }
    session_events {
        uuid tenant_id PK
        uuid session_id PK
        integer event_seq PK
        text event
    }
    idempotency_keys {
        uuid tenant_id PK
        text endpoint PK
        bytea key_hash PK
        date created_on PK
    }
```

## 2. 表

### 2.1 `sessions`

貸し出し 1 件に 1 行。

- 書き込み元：`session-service`。見える範囲：テナント。区分 M。
- 保持：閉じてから 90 日（[ADR-0025](../../decisions/0025-one-session-ledger-for-all-kinds.md)）。日で分ける。S1 の量：1 日 約 149 万行（セッション 60 万、1 回だけの操作 86 万、クロール 2 万から）。90 日で約 1.3 億行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー。UUIDv7。パーティションキー。外には `ses_…` で表示する。資格情報ではない |
| `kind` | `text` | NOT NULL | `session`・`quick_action`・`crawl` |
| `status` | `text` | NOT NULL | `allocating`・`active`・`idle`・`draining`・`closing`・`closed`（DT-SES-001） |
| `version` | `integer` | NOT NULL | 比べて書くための番号 |
| `host_id` | `uuid` | NULL | → `hosts`。割り当ての前は NULL |
| `connect_epoch` | `integer` | NOT NULL | 接続トークンの現在の番号（[ADR-0081](../../decisions/0081-session-connect-token.md)） |
| `policy_seq` | `integer` | NOT NULL | 現在の方針の番号 |
| `host_pending_since` | `timestamptz` | NULL | 終わり・方針・`connect_epoch` を変え、ホストの応答を待ち始めた時刻。変えるのと同じトランザクションで書く。応答が現在の行と同じときだけ NULL に戻す。5 秒を過ぎたら拒否リストに載せる（[session-lifecycle.md](../session-lifecycle.md) の 4.4 節） |
| `created_by_kind` | `text` | NOT NULL | `api_key`・`mcp_client`・`user`・`system` |
| `created_by_id` | `text` | NOT NULL | `api_key` はキーの ID、`mcp_client` は `mcp_grants.grant_id`。枠を返す先と、失効した時に閉じるセッションを、この値で引く。MCP のツールは、この値がトークンの `grant_id` と同じ時だけ動く |
| `access_profile_id` | `uuid` | NULL | 使った接続の設定 |
| `crawl_job_id` | `uuid` | NULL | `kind = 'crawl'` のとき NOT NULL |
| `secret_names` | `text[]` | NOT NULL | 宣言したシークレットの名前。10 まで |
| `secret_registered_at` | `timestamptz` | NULL | `secret-vault` に登録した時刻 |
| `screen_recording` | `boolean` | NOT NULL | 作るときだけ決められる（[ADR-0070](../../decisions/0070-screen-recording-capture-and-masking.md)） |
| `close_reason` | `text` | NULL | 8 つの理由コード。`closing` に入る時に 1 回だけ書く |
| `close_detail` | `text` | NULL | `no_capacity`・`assign_timeout`・`never_connected`・`tenant_restricted` など |
| `allocated_at`・`active_at`・`closing_at`・`closed_at` | `timestamptz` | NULL | 使用量は `closing_at` で止まる |
| `idle_timeout_ms` | `integer` | NOT NULL | 10 秒〜20 分。種類ごとの既定は DT-SES-001 の前の表 |
| `max_lifetime_ms` | `integer` | NOT NULL | `session` 6 時間、`quick_action` 3 分、`crawl` 10 分まで |
| `host_command_count`・`host_connection_count` | `bigint` | NULL | 閉じた報告でホストが言った、渡した命令と、`egress-proxy` へ開いた経路の数。`recording-writer` が欠けを数えるのに使う。ホストを失えば NULL |
| `expected_deadline` | `timestamptz` | NULL | 表示と照合だけに使う。期限を数えるのはホスト |
| `created_at` | `timestamptz` | NOT NULL | |

- `CHECK ((status IN ('closing','closed')) = (close_reason IS NOT NULL))`。書いた後の `close_reason` と `closing_at` の変更は、トリガーで拒否する（I3）。
- `CHECK (kind <> 'session' OR max_lifetime_ms <= 21600000)`。
- `CHECK (cardinality(secret_names) = 0 OR secret_registered_at IS NOT NULL OR status IN ('allocating','closing','closed'))`。
- 索引：`(host_id) WHERE status <> 'closed'`（ホストの喪失、1 台 30 の上限）、`(expected_deadline) WHERE status <> 'closed'`、`(tenant_id, created_at DESC)`、`(crawl_job_id) WHERE crawl_job_id IS NOT NULL`、`(host_pending_since) WHERE host_pending_since IS NOT NULL`。
- `session_id` の範囲で日ごとに分ける。UUIDv7 は作った時刻の順に並ぶので、主キーを変えずに、日の区画をまるごと外せる。区画は 92 日後に外す（[ADR-0028](../../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)）。寿命 6 時間を足しても、閉じてから 90 日を下回らない。
- ホスト側から引く仕事は、`sessions_on_host(host_id)` でテナントと ID だけを得て、テナントごとに分けて書く。

### 2.2 `session_events`

遷移と、無視したイベント。調査のために残す。状態の根拠にはしない。

- 書き込み元：`session-service`。見える範囲：テナント。区分 M。
- 保持：`sessions` と同じ区画で消す。S1 の量：1 日 約 600 万行（1 件に 4 行と仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー。パーティションキー |
| `event_seq` | `integer` | NOT NULL | 主キー。セッションの中の連番 |
| `event` | `text` | NOT NULL | DT-SES-001 のイベント |
| `from_status` | `text` | NULL | |
| `to_status` | `text` | NULL | |
| `ignored` | `boolean` | NOT NULL | 表にない組なら真 |
| `reason` | `text` | NULL | 後から来た理由。`sessions.close_reason` は変えない |
| `actor` | `text` | NOT NULL | `client`・`host:<ID>`・`system`・`operator:<参照>` |
| `occurred_at` | `timestamptz` | NOT NULL | |

- 追記だけ。`from`・`to` は SQL の予約語なので、列名に使わない。

### 2.3 `idempotency_keys`

作るリクエストの冪等キー。枠も速さも 二重に使わないために、枠と同じトランザクションで書く（[Stripe の ADR-0004](../../../../stripe/docs/decisions/0004-idempotency.md)）。

- 書き込み元：`session-service`、`job-service`、`file-service`（自分の `endpoint` の行だけ）。見える範囲：テナント。区分 M。
- 保持：24 時間。日で分ける。S1 の量：1 日 約 60 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `endpoint` | `text` | NOT NULL | 主キー。`sessions`・`crawl_jobs`・`files` |
| `key_hash` | `bytea` | NOT NULL | 主キー。`Idempotency-Key` のハッシュ |
| `created_on` | `date` | NOT NULL | 主キー。パーティションキー。探すときは今日と昨日を見る |
| `request_hash` | `bytea` | NOT NULL | 本文が違えば 422 |
| `resource_id` | `uuid` | NULL | 作ったもの。トークンは返さず、取り直させる |
| `status` | `text` | NOT NULL | `in_progress`・`done` |
| `expires_at` | `timestamptz` | NOT NULL | |

- 1 回だけの操作の鍵は Valkey にある（[stores.md](stores.md) の 5 節）。
- `created_on` が主キーに入るので、日をまたぐ同じ鍵は、入れる前に昨日の区画を引いて確認する。鍵ごとの助言ロック（advisory lock）の中で行う。
