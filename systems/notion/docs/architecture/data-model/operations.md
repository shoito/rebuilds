# Data model: 運用（outbox・大阪へ送る記録・削除・監査・濫用・上限・マイグレーション）

配信とジョブのイベント、大阪へ送る記録、削除ジョブ、監査ログ、濫用の通報、上限の上書き、マイグレーションの記録、Relay のリース。`relay_leases` 以外は各シャード（`shardNNN`）に置く。`narrowing_outbox` は `global` にも置く。

## ER 図

```mermaid
erDiagram
  relay_leases ||--o{ outbox : "論理シャードごとに id の順に読む"
  page_seqs ||--o{ outbox : "page.committed の seq"
  blocks ||--o{ deletion_jobs : "page_purge の対象"
  members ||--o{ audit_events : "操作した人"
  published_sites ||--o{ abuse_reports : "通報の対象"
  integrations ||--o{ rate_limit_overrides : "連携の上限"
  schema_migrations ||--o{ migration_ledger : "global へ集約"

  outbox {
    bigint id PK "シャード内の連番"
    timestamptz created_at PK "パーティションキー"
    uuid workspace_id "テナント"
    uuid page_id "ページのイベントのとき"
    text event_type "page.committed など"
    jsonb payload "中身"
    jsonb trace_context "W3C"
  }
  relay_leases {
    int logical_shard PK "cluster_local スキーマ"
    text holder "Relay のタスク"
    timestamptz expires_at "10 秒"
  }
  deletion_jobs {
    uuid workspace_id PK "テナント"
    uuid id PK "UUIDv7"
    text kind "page_purge workspace_delete history_expire"
    uuid target_id "対象"
    text state "scheduled running done failed"
    timestamptz scheduled_at "実行の予定"
  }
  audit_events {
    uuid workspace_id PK "テナント"
    uuid id PK "UUIDv7"
    timestamptz occurred_at PK "パーティションキー"
    uuid actor_member_id FK "操作した人"
    text action "操作"
    bytea hash "ハッシュチェーン"
  }
  abuse_reports {
    uuid workspace_id PK "テナント"
    uuid id PK "UUIDv7"
    uuid site_id FK "published_sites"
    text source "user_report auto_scan"
    text state "open reviewing actioned dismissed"
    boolean stopping "公開を止めている"
  }
  rate_limit_overrides {
    uuid workspace_id PK "テナント"
    uuid id PK "UUIDv7"
    text limit_name "上限の名前"
    int value "値"
    timestamptz expires_at "期限"
  }
  schema_migrations {
    text version PK "マイグレーションの番号"
    timestamptz applied_at "適用した日時"
  }
  migration_ledger {
    int logical_shard PK "global"
    text last_applied "最後の番号"
  }
  page_seqs {
    uuid workspace_id PK "テナント"
    uuid page_id PK "ページ"
  }
  blocks {
    uuid workspace_id PK "テナント"
    uuid id PK "ページ"
  }
  members {
    uuid workspace_id PK "テナント"
    uuid id PK "メンバー"
  }
  published_sites {
    uuid workspace_id PK "テナント"
    uuid id PK "公開サイト"
  }
  integrations {
    uuid workspace_id PK "テナント"
    uuid id PK "連携"
  }
```

## outbox

- 目的：配信とジョブのイベント。変更と同じトランザクションで書き、Relay が Valkey と SQS へ送る（Slack の ADR-0002 と同じ考え方）。
- 正：[collaboration.md](../collaboration.md) の 7・7.3 節、[capacity.md](../capacity.md) の 3.1 節
- 読み手：論理シャードごとのリースを持つ 1 つの Relay のタスクが、`id` の順に読む。送り終えた行は消す（[collaboration.md](../collaboration.md) の 7.3 節）。DB ロール `relay` は `outbox` の読み取りと削除だけを持つ（RLS のポリシーは `relay` に全行を許す）。
- パーティション：`created_at` の日ごと。空になって 2 日たったパーティションを `DROP` する。
- 規模（S1）：1 日 約 1 億行（1,000 tx/秒のピークの見積もり）。残るのは、まだ送っていない行だけ

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `id` | bigint | NO | シーケンス | シャードのスキーマごとのシーケンス。再シャーディングの切り替え前に、移動先のシーケンスを進める（[ADR-0028](../../decisions/0028-zero-downtime-resharding.md)） |
| `created_at` | timestamptz | NO | `now()` | |
| `workspace_id` | uuid | NO | | |
| `page_id` | uuid | YES | | ページのイベントのとき |
| `event_type` | text | NO | | 下の表 |
| `payload` | jsonb | NO | | 下の表。`page.committed` だけが操作の本体（`ops`）を持つ |
| `trace_context` | jsonb | YES | | W3C Trace Context（[observability.md](../observability.md)） |

- PK `(id, created_at)`。索引は PK だけ（Relay は、残っている行を `id` の順に読む）。
- `workspace_id` を先頭にしない（1 節の例外。Relay がワークスペースをまたいで読む）。

イベントと送信先：

| `event_type` | `payload` | 送信先 |
| --- | --- | --- |
| `page.committed` | `{ page_id, seq, acl_version, tx_id, actor_id, device_id, tx_counter, via, records: [{ type, id, version }], ops }`（`ops` は `page_ops.ops` と同じ。`acl_version` は、上げたなら、上げた後の値） | Valkey `ws:{w}:pg:{page_id}`（行のページなら、データソースの `page_id` のチャンネルにも）、SQS `search-index`・`notify-events`・`db-recompute` |
| `acl.changed` | `{ acl_version, root_page_id? }`（変更ごとに 1 行。`root_page_id` はページか `database` の ID） | Valkey `ws:{w}:acl`、SQS `search-acl` |
| `member.changed` | `{ member_id, account_id?, role, deactivated }` | Valkey `ws:{w}:m:{member_id}`、SQS `directory-sync`（`global.account_workspaces` の更新） |
| `inbox.created` | `{ member_id, inbox_item_id }` | Valkey `ws:{w}:m:{member_id}`（バッジの更新） |
| `job.requested` | `{ job_kind: import / export / reindex, job_id }` | SQS `import-export` |
| `site.changed` | `{ site_id, page_id, action: published / unpublished / suspended }` | CDN の無効化の Worker（SQS `notify-events` の一種として） |

- Relay は、Valkey へは `payload` をそのまま送り、SQS へは `ops` を除いて送る（SQS の 256KB の上限と、Worker が DB から読み直すため）。読める接続にだけ送るのは、Gateway の購読の判定で守る（[collaboration.md](../collaboration.md) の 7.2 節）。
- Webhook は、通知の計画（`notify-events`）が購読を選び、30 秒のウィンドウでまとめて `webhook_deliveries` を作り、`webhook-delivery` のキューへ入れる。
- `db-recompute`（ロールアップと行をまたぐ数式の再計算）と `directory-sync` は、2026-09-28 に追加したキュー（[capacity.md](../capacity.md) の 2.6 節）。

## narrowing_outbox（`global` と各シャード）

- 目的：東京を失った時にやり直す操作の記録（[ADR-0035](../../decisions/0035-narrowing-journal-for-osaka.md)）。外した人・失効させたキー・切ったセッションの操作と同じトランザクションで書き、DynamoDB の `narrowing_journal`（[stores.md](stores.md)）へ送る。
- 置き場所：セッション・パスキー・MCP のトークンの操作は `global`、メンバー・API のトークン・MCP の同意の操作は各シャード。列は同じ。
- 書き手と読み手：`app` は `INSERT` だけ。シャードの残りは、そのシャードの Relay が送る。`global` の残りは、論理シャード 0 の Relay が送る。
- 保持：35 日。規模（S1）：1 日に数万行（ログアウトを含む見込み）
- 図には入れていない（他の表と関係を持たない）。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `op_id` | uuid | NO | `uuidv7()` | 操作の ID。`narrowing_journal` と同じ値 |
| `created_at` | timestamptz | NO | `now()` | 記録を古い順に読むための時刻 |
| `kind` | text | NO | | `member_remove`・`credential_revoke`・`session_revoke` |
| `workspace_id` | uuid | YES | | アカウント全体の操作では NULL（`global` の行だけ） |
| `target` | jsonb | NO | | 対象の ID だけ。すべてのセッションを切る操作は、アカウントの ID |
| `shipped_at` | timestamptz | YES | | `narrowing_journal` に書けた時刻 |

- PK `(op_id)`。CHECK：`kind` は上の 3 つだけ。索引 `(created_at) WHERE shipped_at IS NULL`（送っていない行を探す）。`workspace_id` を先頭にしない（1 節の例外。Relay がワークスペースをまたいで読む）。
- RLS：シャードの表は、`app` には自分のワークスペースの行の `INSERT` だけ、`relay` には全行を許す。`global` の表は、ほかの `global` の表と同じく RLS を持たない。
- やり直すジョブは、`ON CONFLICT DO NOTHING` で入れ、入った行の数で、届いていたかを判断する。衝突する列は書かない。書くと、`SELECT` の権限が必要になる。

## relay_leases（`cluster_local` スキーマ）

- 目的：論理シャードごとの Relay のリース。物理クラスタの中に持ち、`global` に置かない（[collaboration.md](../collaboration.md) の 7.3 節）。
- 置き場所：各物理クラスタのスキーマ `cluster_local`（2026-09-28 に名前を決めた）。論理レプリケーションの対象にしない。
- 規模：物理クラスタが持つ論理シャード数（S1 は 480 行）

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `logical_shard` | int | NO | | 0〜479 |
| `holder` | text | YES | | リースを持つ Relay のタスク |
| `expires_at` | timestamptz | YES | | 期限 10 秒。5 秒ごとに延ばす |
| `updated_at` | timestamptz | NO | `now()` | |

- PK `(logical_shard)`。
- 再シャーディングでは、移動元の Relay が残りを送り終えてからリースを手放す。

## deletion_jobs

- 目的：物理削除・ワークスペースの削除・履歴の期限切れの進み具合と再実行。
- 正：[security.md](../security.md) の 7 節、[ADR-0022](../../decisions/0022-trash-history-and-deletion-retention.md)
- 取り出し：`sweeper` がワークスペースをまたいで `scheduled_at <= now()` を拾い、ワークスペースのコンテキストで実行する。
- 保持・削除：`done` の 90 日後に消す。`workspace_delete` の完了で、そのワークスペースの行はすべて消える。
- 規模（S1）：数百万行

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `workspace_id` | uuid | NO | | |
| `id` | uuid | NO | | UUIDv7 |
| `kind` | text | NO | | `page_purge` / `workspace_delete` / `history_expire` |
| `target_id` | uuid | NO | | ゴミ箱のルートのブロック、またはワークスペース |
| `state` | text | NO | `'scheduled'` | `scheduled` / `running` / `done` / `failed` |
| `scheduled_at` | timestamptz | NO | | `purged_at` の 30 日後など |
| `attempts` | int | NO | `0` | |
| `progress` | jsonb | NO | `'{}'` | 消した段（行・ファイル・スナップショット・操作ログ・索引・コメント・通知）。途中からやり直す |
| `last_error` | text | YES | | |
| `completed_at` | timestamptz | YES | | |

- PK `(workspace_id, id)`。CHECK `kind IN (...)`、`state IN (...)`。UK `(workspace_id, kind, target_id) WHERE state <> 'done'`（同じ対象を二重に予約しない）。
- 完全に削除したページを運用者が戻すときは、同じトランザクションで `page_purge` の行を消す（[block-model.md](../block-model.md) の 9 節）。
- 索引 `(workspace_id, state, scheduled_at)`：ワークスペースの削除の進み具合。`(scheduled_at) WHERE state IN ('scheduled','failed')`：`sweeper` の取り出し（例外）。

## audit_events

- 目的：ワークスペースの監査ログ。操作と同じトランザクションで追記し、ハッシュチェーンを付けて Object Lock の S3 へ送る。ワークスペースに属さない記録は `global.platform_audit_events`。
- 正：[security.md](../security.md) の 6 節
- DB ロール：`app` には `INSERT` だけを許し、`UPDATE`・`DELETE` を許さない。
- パーティション：`occurred_at` の月ごと。365 日を過ぎたパーティションを `DROP` する。アーカイブは 2 年。
- 規模（S1）：1 日 約 20 万行、365 日で約 7,300 万行（見積もり）

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `workspace_id` | uuid | NO | | |
| `id` | uuid | NO | | UUIDv7 |
| `occurred_at` | timestamptz | NO | `now()` | |
| `actor_member_id` | uuid | YES | | 運用者の操作では NULL |
| `actor_kind` | text | NO | | `human` / `bot` / `mcp` / `operator` |
| `operator_id` | text | YES | | 運用者の ID |
| `action` | text | NO | | `page.share_changed`、`site.published`、`member.deactivated` など |
| `target_type` | text | NO | | `page` / `teamspace` / `member` / `integration` / `workspace` |
| `target_id` | uuid | YES | | |
| `ip` | inet | YES | | |
| `user_agent` | text | YES | | |
| `details` | jsonb | NO | `'{}'` | ID だけ。本文を含めない |
| `prev_hash` | bytea | NO | | ワークスペース内の直前の行のハッシュ |
| `hash` | bytea | NO | | |

- PK `(workspace_id, id, occurred_at)`。CHECK `actor_kind IN (...)`、`actor_kind = 'operator' OR actor_member_id IS NOT NULL`。
- 索引 `(workspace_id, occurred_at)`：期間での閲覧・CSV（E10）。`(workspace_id, target_id)`：対象ごとの履歴。

## abuse_reports

- 目的：公開サイトの通報と自動検査結果、確認の状態。
- 正：[security.md](../security.md) の 8 節
- 読み手：運用ツールが `sweeper` のロールで各シャードの未処理の行を集める。
- 保持・削除：決着の 1 年後に消す（法務の確認待ちの L3 に従って見直す）。`stopping` の行は、ページがある間は消さない。消すと、止めたページが開く。
- 規模（S1）：数万行

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `workspace_id` | uuid | NO | | |
| `id` | uuid | NO | | UUIDv7 |
| `site_id` | uuid | NO | | `published_sites.id` |
| `page_id` | uuid | NO | | |
| `source` | text | NO | | `user_report` / `auto_scan` |
| `reporter_email` | text | YES | | 任意 |
| `reason` | text | NO | | `phishing` / `malware` / `spam` / `other` |
| `score` | numeric | YES | | 自動検査の点数 |
| `state` | text | NO | `'open'` | `open` / `reviewing` / `actioned` / `dismissed` |
| `stopping` | boolean | NO | `false` | この通報で公開を止めている。自動検査が保留にした時と、運用者が取り下げを決めた時に真、公開を許すと決めた時に偽にする |
| `reviewed_by` | text | YES | | 運用者 |
| `created_at` | timestamptz | NO | `now()` | |
| `resolved_at` | timestamptz | YES | | |

- PK `(workspace_id, id)`。FK `(workspace_id, site_id)` → `published_sites`。
- 索引 `(workspace_id, state, created_at)`、`(state, created_at) WHERE state IN ('open','reviewing')`（`sweeper` の例外）、`(workspace_id, page_id) WHERE stopping`（公開と閲覧の判定）。

## rate_limit_overrides

- 目的：ワークスペース・連携ごとの上限の一時的な変更。変更は監査ログに残す。
- 正：[capacity.md](../capacity.md) の 3.5 節
- 保持・削除：期限の 30 日後に消す。期限を過ぎた行は効かない。
- 規模（S1）：数百行

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `workspace_id` | uuid | NO | | |
| `id` | uuid | NO | | UUIDv7 |
| `target` | text | NO | | `workspace` / `integration` |
| `integration_id` | uuid | YES | | `target = integration` のとき |
| `limit_name` | text | NO | | `tx_per_sec`、`api_per_min` など |
| `value` | int | NO | | |
| `reason` | text | NO | | |
| `created_by` | text | NO | | 運用者 |
| `created_at` | timestamptz | NO | `now()` | |
| `expires_at` | timestamptz | NO | | |

- PK `(workspace_id, id)`。CHECK `(target = 'integration') = (integration_id IS NOT NULL)`。索引 `(workspace_id, expires_at)`。

## schema_migrations

- 目的：このシャードのスキーマに適用したマイグレーション。`global.migration_ledger` に集める（[ADR-0031](../../decisions/0031-migration-rollout-by-shard-groups.md)）。
- 例外：テナントのデータではないので `workspace_id` と RLS を持たない。`migrator` だけが読み書きする。

| 列 | 型 | NULL | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `version` | text | NO | | マイグレーションの番号 |
| `checksum` | text | NO | | コンテンツハッシュ（別の内容の再適用を止める） |
| `applied_at` | timestamptz | NO | `now()` | |
| `duration_ms` | int | NO | | |

- PK `(version)`。
