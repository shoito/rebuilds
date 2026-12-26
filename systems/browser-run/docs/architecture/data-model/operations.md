# Data model: リリース、イベント、通知、監視

段階的なリリース、緩める変更の承認、止めるフラグ、outbox、Webhook、監視の結果。振る舞いは [observability-and-release.md](../observability-and-release.md)、方針は [ADR-0100](../../decisions/0100-independent-watch-and-session-canaries.md)・[ADR-0101](../../decisions/0101-staged-rollout-with-automatic-rollback.md)・[ADR-0102](../../decisions/0102-semantic-diff-for-loosening-changes.md)。Webhook の形は [Stripe の ADR-0025](../../../../stripe/docs/decisions/0025-webhook-signing-and-isolated-delivery.md)。

- `probe_runs` だけは、大阪の `watch` のアカウントの DB にある。本番の部品は書けない。

## 1. ER 図

```mermaid
erDiagram
    rollouts ||--o{ rollout_decisions : "judged by"
    rule_changes |o--o{ rollouts : "shipped by"
    outbox ||--o{ webhook_deliveries : "sent as"
    webhook_endpoints ||--o{ webhook_deliveries : "receives"
    rollouts {
        uuid rollout_id PK
        text status
    }
    rollout_decisions {
        uuid rollout_id PK
        integer decision_seq PK
        text rule_id
    }
    rule_changes {
        uuid rule_change_id PK
        text verdict
        timestamptz applied_at
    }
    outbox {
        uuid outbox_id PK
        text topic
        timestamptz sent_at
    }
    webhook_deliveries {
        uuid tenant_id PK
        uuid delivery_id PK
        text status
    }
    webhook_endpoints {
        uuid tenant_id PK
        uuid endpoint_id PK
        text status
    }
    ops_flag_events {
        uuid event_id PK
        text flag
        timestamptz occurred_at
    }
    probe_runs {
        uuid run_id PK
        smallint step PK
        text result
        timestamptz occurred_at
    }
```

## 2. 表

### 2.1 `rollouts`

成果物 1 つの、段階的なリリース。

- 書き込み元：デプロイの仕組み（CI の役割）。見える範囲：運用。区分 M。
- 保持：1 年。S1 の量：年に約 500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | NOT NULL | 主キー |
| `artifact` | `text` | NOT NULL | `control-plane`・`cdp-gateway`・`live-view`・`egress-proxy`・`host-image`・`rules` |
| `from_digest`・`to_digest` | `bytea` | NOT NULL | |
| `status` | `text` | NOT NULL | `prepared`・`running`・`waiting`・`halted`・`reverted`・`completed` |
| `stage` | `text` | NOT NULL | `5`・`50`・`100`、または AZ の名前 |
| `emergency` | `boolean` | NOT NULL | |
| `started_by` | `text` | NOT NULL | 人 |
| `started_at` | `timestamptz` | NOT NULL | |
| `finished_at` | `timestamptz` | NULL | |

- 一意：`(artifact) WHERE status IN ('running','waiting','halted')`。

### 2.2 `rollout_decisions`

段階の合否の記録。どの数で進めたかを残す。追記だけ。

- 書き込み元：デプロイの仕組み。見える範囲：運用。区分 A。
- 保持：1 年。S1 の量：年に約 3,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | NOT NULL | 主キー。→ `rollouts` |
| `decision_seq` | `integer` | NOT NULL | 主キー |
| `stage` | `text` | NOT NULL | |
| `rule_id` | `text` | NOT NULL | `R01`〜`R10`（DT-REL-001） |
| `counts` | `jsonb` | NOT NULL | 新旧の件数と率 |
| `decided_by` | `text` | NOT NULL | `system` か人 |
| `occurred_at` | `timestamptz` | NOT NULL | |

### 2.3 `rule_changes`

規則のデータ変更と、緩めたものの一覧（[ADR-0102](../../decisions/0102-semantic-diff-for-loosening-changes.md)）。追記だけ。

- 書き込み元：デプロイの仕組み。見える範囲：運用。区分 A。
- 保持：消さない。S1 の量：年に約 200 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rule_change_id` | `uuid` | NOT NULL | 主キー |
| `data_kind` | `text` | NOT NULL | DT-REL-002 の `L01`〜`L09` |
| `verdict` | `text` | NOT NULL | `tighten`・`loosen`・`unknown` |
| `loosened` | `jsonb` | NOT NULL | 緩まったものの一覧 |
| `from_digest`・`to_digest` | `bytea` | NOT NULL | |
| `approved_by` | `text[]` | NOT NULL | 数は DT-REL-002。エージェントは数えない |
| `applied_at` | `timestamptz` | NULL | |

### 2.4 `ops_flag_events`

`ops.*` を変えた記録。追記だけ。値の正本は AppConfig。

- 書き込み元：`api` の運用者向けのエンドポイント。見える範囲：運用。区分 A。
- 保持：1 年。S1 の量：年に数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `event_id` | `uuid` | NOT NULL | 主キー |
| `flag` | `text` | NOT NULL | |
| `cause` | `text` | NOT NULL | 障害か変更の番号 |
| `action` | `text` | NOT NULL | `stop`（一覧に追加する）・`lift`（この `cause` だけを外す） |
| `causes_after` | `text[]` | NOT NULL | 変えた後に残る理由。空なら開いている |
| `reason` | `text` | NOT NULL | |
| `actor` | `text` | NOT NULL | |
| `approver` | `text` | NULL | `lift` では NOT NULL（2 人目） |
| `occurred_at` | `timestamptz` | NOT NULL | |

### 2.5 `outbox`

状態の変化と同じトランザクションで書く、外へ出すイベント。

- 書き込み元：状態を変える部品（各サービス）。送るのは `relay`。見える範囲：運用。区分 M。
- 保持：送ってから 7 日。日で分ける。S1 の量：1 日 約 500 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `outbox_id` | `uuid` | NOT NULL | 主キー。UUIDv7。パーティションキー |
| `tenant_id` | `uuid` | NULL | |
| `topic` | `text` | NOT NULL | `session.closed`・`session.expiring`・`secret.registration_closed`・`crawl.finished`・`invitation.created` など |
| `ordering_key` | `text` | NOT NULL | `session_id` など。同じ鍵の中では順を守る |
| `payload` | `jsonb` | NOT NULL | ID・状態・数・理由コードだけ |
| `created_at` | `timestamptz` | NOT NULL | |
| `sent_at` | `timestamptz` | NULL | |

- ページの文字、URL、シークレットの名前を入れない（DT-LEAK-001 の K11）。

### 2.6 `webhook_endpoints`

テナントの通知先。

- 書き込み元：`api`。見える範囲：テナント。区分 S。
- 保持：外してから 90 日。S1 の量：約 500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `endpoint_id` | `uuid` | NOT NULL | 主キー |
| `url` | `text` | NOT NULL | `https` だけ |
| `topics` | `text[]` | NOT NULL | |
| `signing_secret_ciphertext` | `bytea` | NOT NULL | テナントの鍵でラップする。作った時に 1 回だけ表示する |
| `status` | `text` | NOT NULL | `enabled`・`disabled` |
| `failing_since` | `timestamptz` | NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.7 `webhook_deliveries`

送った結果。

- 書き込み元：Webhook の送り手。見える範囲：テナント。区分 M。
- 保持：31 日。日で分ける（引き継ぎ元と同じ）。S1 の量：1 日 約 10 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `delivery_id` | `uuid` | NOT NULL | 主キー。UUIDv7。パーティションキー |
| `endpoint_id` | `uuid` | NOT NULL | → `webhook_endpoints` |
| `outbox_id` | `uuid` | NOT NULL | |
| `attempts` | `smallint` | NOT NULL | |
| `status` | `text` | NOT NULL | `pending`・`delivered`・`failed` |
| `last_status_code` | `smallint` | NULL | |
| `next_attempt_at` | `timestamptz` | NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

- 応答本文は残さない。

### 2.8 `probe_runs`

監視 1 回の、段階ごとの結果（[ADR-0100](../../decisions/0100-independent-watch-and-session-canaries.md)）。

- 書き込み元：監視（`watch`）。見える範囲：watch。区分 A。
- 保持：1 年。S1 の量：1 日 約 1,700 行（5 分ごと × 6 段）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | NOT NULL | 主キー |
| `step` | `smallint` | NOT NULL | 主キー。1〜6 |
| `result` | `text` | NOT NULL | `passed`・`broken`・`unknown` |
| `session_id` | `uuid` | NULL | 監視用セッション。ホストを引くために使う |
| `duration_ms` | `integer` | NOT NULL | |
| `occurred_at` | `timestamptz` | NOT NULL | |

- `unknown` を `passed` に数えない。3 回続いたら呼び出す。
