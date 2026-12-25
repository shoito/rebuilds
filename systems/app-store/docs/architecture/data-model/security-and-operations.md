# Data model: 権限・監査・配達

監査ログ、JIT の権限、役割、照合の実行、保全フラグ、outbox。クラスタ外の置き場所。振る舞いは [security-and-operations.md](../security-and-operations.md)。

- `audit_events`・`legal_holds`・`outbox` は、3 つのクラスタに**同じ形**で置く。マイグレーションの定義は 1 つで、クラスタごとに適用する。1 つにまとめないのは、操作と同じトランザクションで書くためである。

## 1. ER 図

```mermaid
erDiagram
    operator_roles ||--o{ jit_grants : "役割の人"
    jit_grants |o--o{ audit_events : "権限で操作"
    reconciliation_runs ||--o{ reconciliation_breaks : "差"
    legal_holds }o--o{ audit_events : "付け外し"

    operator_roles {
        text operator_id PK
        text role PK
        timestamptz granted_at PK
        timestamptz removed_at
    }
    jit_grants {
        uuid grant_id PK
        text operator_id FK
        text case_id
        text operation
        timestamptz expires_at
    }
    audit_events {
        date occurred_month PK
        bigint seq PK
        text operator_id
        text case_id
        text operation
    }
    reconciliation_runs {
        uuid run_id PK
        text kind
        text subject
        text result
    }
    reconciliation_breaks {
        uuid run_id PK, FK
        text ref PK
        text_array found_in
    }
    legal_holds {
        uuid hold_id PK
        text case_ref
        text scope_kind
        text scope_ref
        timestamptz review_at
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `audit_events`

運用者の操作記録。ハッシュチェーン。

- 置き場所：3 つのクラスタすべて。書き込み元：操作をしたサービス。区分：audit。
- 量：約 10 万行/月（3 つの合計。想定）。保持：7 年。`log-archive` へ 1 分ごとにコピーする。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `occurred_month` | `date` | 不可 | 主キー。分ける鍵 |
| `seq` | `bigint` | 不可 | 主キー。クラスタごとの連番 |
| `occurred_at` | `timestamptz` | 不可 |  |
| `operator_id` | `text` | 不可 |  |
| `grant_id` | `uuid` | 可 | 別のクラスタの ID（外部キーなし）。JIT の権限 |
| `case_id` | `text` | 可 |  |
| `operation` | `text` | 不可 |  |
| `target_kind`・`target_ref` | `text` | 可 | 1 つだけ。アカウントとアプリの両方に関わる操作では書かず、`case_id` だけにする |
| `approver_ids` | `text[]` | 不可 |  |
| `reason_code` | `text` | 不可 |  |
| `prev_hash`・`hash` | `bytea` | 不可 |  |

- 追記だけ。書けなければ、操作も失敗する。
- 連番とチェーンは、1 行のヘッドの行（`audit_heads`、クラスタに 1 行）をロックして進める。運用者の操作だけなので、量の問題にならない。
- **`app_id` と `account_id` の列を置かない。**

### 2.2 `audit_heads`

監査ログのハッシュチェーンの先頭。

- 置き場所：3 つのクラスタすべて。書き込み元：操作をしたサービス。区分：audit。
- 量：クラスタに 1 行。保持：最新。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `cluster` | `text` | 不可 | 主キー |
| `last_seq` | `bigint` | 不可 |  |
| `last_hash` | `bytea` | 不可 |  |

### 2.3 `legal_holds`

消してはならない印。案件、公的機関の求め、争い。

- 置き場所：3 つのクラスタすべて。書き込み元：操作をしたサービス。区分：audit。
- 量：数百行（想定）。保持：外してから 7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `case_ref` | `text` | 不可 | 案件か求めの ID |
| `scope_kind` | `text` | 不可 | `account`・`app`・`developer`・`order`・`build`・`case` |
| `scope_ref` | `text` | 不可 |  |
| `reason_code` | `text` | 不可 |  |
| `placed_by` | `text[]` | 不可 |  |
| `placed_at` | `timestamptz` | 不可 |  |
| `review_at` | `timestamptz` | 不可 | 見直しの日。期限で自動では外れない |
| `released_at` | `timestamptz` | 可 |  |

- 索引：`(scope_kind, scope_ref) WHERE released_at IS NULL`。
- 消す処理（`retention-sweeper`、退会、区切りを外す処理）は、同じトランザクションでこの表を見る。引けなければ消さない。
- 対象が複数のクラスタにあるときは、`hold_id` を同じにして 3 つに書き、毎時、3 つがそろっているかを確認する。
- 区切りを丸ごと外す表では、印の付いた行を先に `<表>_held` の S3 のまとまりへコピーしてから外す。

### 2.4 `outbox`

別のクラスタ・検索・通知へ送るイベント。

- 置き場所：3 つのクラスタすべて。書き込み元：操作をしたサービス。区分：運ぶ中身のいちばん重い区分（`topic` ごとに登録する。ADR-0099）。
- 量：最大 約 1,000 行/秒（`commerce`）。保持：送ってから 7 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `created_on` | `date` | 不可 | 主キー。分ける鍵 |
| `outbox_id` | `uuid` | 不可 | 主キー |
| `topic` | `text` | 不可 |  |
| `aggregate_key` | `text` | 不可 | 同じ鍵は順番に送る |
| `source_version` | `bigint` | 可 | 受け手が古いものを捨てる |
| `payload` | `jsonb` | 不可 | ID・状態・額・理由コードだけ。名前・連絡先・検索語を入れない |
| `sent_at` | `timestamptz` | 可 |  |

- 元の変更と同じトランザクションで書く。少なくとも 1 回届く。受け手は冪等にする。
- 索引：`(outbox_id) WHERE sent_at IS NULL`。

### 2.5 `operator_roles`

運用者の役割。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：audit。
- 量：約 300 行。保持：外してから 7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `operator_id` | `text` | 不可 | 主キー |
| `role` | `text` | 不可 | 主キー |
| `granted_by` | `text` | 不可 |  |
| `granted_at` | `timestamptz` | 不可 | 主キー |
| `removed_at` | `timestamptz` | 可 |  |

- 同時に持てない組（審査員と T&S の責任者、一括を作る人と承認する人、Dev と承認する役割）をトリガーで拒否する。

### 2.6 `jit_grants`

案件に結んだ短い権限。

- 置き場所：`catalog`。書き込み元：運用者の画面。区分：audit。
- 量：約 3,000 行/月（想定）。保持：7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `grant_id` | `uuid` | 不可 | 主キー |
| `operator_id` | `text` | 不可 | 外部キー |
| `case_id` | `text` | 不可 |  |
| `operation` | `text` | 不可 | DT-OPS-002 の操作 |
| `approved_by` | `text[]` | 不可 |  |
| `approval_signature` | `bytea` | 可 |  |
| `expires_at` | `timestamptz` | 不可 | 2 時間。break-glass は 4 時間 |
| `revoked_at` | `timestamptz` | 可 |  |

### 2.7 `reconciliation_runs`

承認・署名の記録・KMS の使用記録の照合。

- 置き場所：`security` のアカウント。書き込み元：`security-reconciler`。区分：audit。
- 量：件数が 5 分ごと（288 行/日 × 種類）、全件が毎日。保持：7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `count`・`full` |
| `subject` | `text` | 不可 | `manifest`・`stoplist`・`payout`・`audit_chain` |
| `window` | `tstzrange` | 不可 |  |
| `approvals_count`・`ledger_count`・`kms_count` | `bigint` | 不可 | 3 つの記録の件数 |
| `result` | `text` | 不可 | `matched`・`lagging`・`mismatched` |
| `finished_at` | `timestamptz` | 不可 |  |

### 2.8 `reconciliation_breaks`

照合で見つかった、片方にしかない行。

- 置き場所：`security` のアカウント。書き込み元：`security-reconciler`。区分：audit。
- 量：ふだん 0。保持：7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー。外部キー |
| `ref` | `text` | 不可 | 主キー |
| `found_in` | `text[]` | 不可 |  |
| `explained_by` | `text` | 可 | 人が確認した理由 |

## 3. クラスタ外の置き場所

| 置き場所 | 中身 | 書き込み元 | 保持 |
| --- | --- | --- | --- |
| `log-archive` の S3（Object Lock、東京と大阪） | 監査ログ、署名の記録、CloudTrail のコピー | 各サービスの追記の役割 | 7 年 |
| `log-archive` の S3 `ledger-cold/` | 13 か月より古い `journals`・`journal_lines`（Parquet） | `ledger-service` の区切りを外す処理 | `legal.retention` |
| `watch`（主は大阪） | ハートビート、監視用端末の結果、呼び出しの経路 | 監視用端末、`prod` のハートビート | 13 か月（想定） |
| AppConfig | `release.*`・`ops.*`・`legal.*` | 段階ごとの承認 | 履歴を残す |
| リポジトリの `data_class_registry` | 表・列・ログの種類ごとの区分と期間 | PR | Git |
| SNS・SQS | outbox のイベント。FIFO は `aggregate_key` ごと | relay | 14 日。デッドレターも 14 日 |

## 4. 決めたこと

- 連番の列は `seq` のまま、クラスタごとに別の列とする。3 つを並べるときは `(cluster, seq)` で指す。
- チェーンの先頭の行 `audit_heads`、照合の差の行 `reconciliation_breaks` を追加した。
- `reconciliation_runs` の元の案の `left_count`・`right_count` は、3 つの記録を比べるので `approvals_count`・`ledger_count`・`kms_count` に変えた。
