# Data model: 運用・承認・監査

案件、権限、承認、監査、照合、配布、クラスタの外への通知を持つ。振る舞いは [security.md](../security.md) と [observability-and-delivery.md](../observability-and-delivery.md)、決定は [ADR-0072](../../decisions/0072-operator-permissions-and-audit.md)、[ADR-0079](../../decisions/0079-independent-watch-and-unverified-state.md)、[ADR-0081](../../decisions/0081-staged-rollout-per-artifact-and-store.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 監査の行に、読者の ID と本の ID を一緒に書けない。CHECK で拒否する。組は `operator_case_subjects` にだけある。
- 承認の署名は `approvals` の 1 つの表に集めた。作者側の確認（パスキー）は `author_sensitive_changes` にあり、混ぜない。
- `outbox` は `rights` と `reading` に 1 つずつある。`metering` は持たない（[ADR-0061](../../decisions/0061-close-order-across-clusters.md)）。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    operator_cases ||--o{ operator_case_subjects : "about"
    operator_cases ||--o{ operator_grants : "grants"
    operator_grants ||--o{ approvals : "subject"
    operator_cases |o--o{ audit_entries : "case_id"
    approvals }o--o{ audit_entries : "approval_ids"
    outbox ||..o{ processed_events : "event_id"
    operator_cases {
        uuid case_id PK
    }
    operator_case_subjects {
        uuid case_id PK
        integer subject_no PK
    }
    operator_grants {
        uuid grant_id PK
        uuid case_id FK
    }
    approvals {
        uuid approval_id PK
    }
    audit_entries {
        timestamptz at PK
        uuid entry_id PK
    }
    reconciliation_runs {
        uuid run_id PK
    }
    rollouts {
        uuid rollout_id PK
    }
    outbox {
        date created_on PK
        uuid event_id PK
    }
    processed_events {
        date received_on PK
        uuid event_id PK
        text consumer PK
    }
```

## 2. 表

### 2.1 `operator_cases`

運用者の作業の単位。

- 保存先：`rights`。書くのは運用の API だけ。
- 運用者に読書が見えるか：見えない（番号だけ）。「すべての記録」を消した後：残る。退会後：残る。
- 量：月 数千（想定）。分割：しない。保持：終わりから 7 年（監査と同じ。仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `case_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `support`・`withdrawal`・`payout_hold`・`authority`・`incident` |
| `state` | `text` | 不可 | `open`・`closed` |
| `opened_by` | `text` | 不可 | `operator_ref` |
| `opened_at` | `timestamptz` | 不可 | — |
| `closed_at` | `timestamptz` | 可 | — |

### 2.2 `operator_case_subjects`

案件の相手。監査に書けない「読者と本の組」は、ここにだけ置く。

- 保存先：`rights`。書くのは運用の API だけ。
- 運用者に読書が見えるか：案件の権限がある人だけ：案件の中の読者と本の組。「すべての記録」を消した後：残る（案件の間）。退会後：残る（案件の間）。
- 量：月 数千（想定）。分割：しない。保持：案件の終わりから 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `case_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `subject_no` | `integer` | 不可 | 主キーの 2 つ目 |
| `reader_id` | `uuid` | 可 | 列の暗号 |
| `edition_id` | `uuid` | 可 | — |
| `provided_record_ref` | `text` | 可 | 本人が渡した記録。期限付き |

- 行レベルの方針で、有効な `operator_grants` のある案件だけを表示する。

### 2.3 `operator_grants`

案件に結んだ、期限付きの権限（DT-OPS）。

- 保存先：`rights`。書くのは運用の API だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 数千（想定）。分割：しない。保持：7 年（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `grant_id` | `uuid` | 不可 | 主キー |
| `case_id` | `uuid` | 不可 | — |
| `operator_ref` | `text` | 不可 | — |
| `operation_code` | `text` | 不可 | `O1`〜`O14` |
| `expires_at` | `timestamptz` | 不可 | 2 時間。`O10` は 60 分、`O7` は 1 件 5 分 |
| `revoked_at` | `timestamptz` | 可 | — |

### 2.4 `approvals`

**運用者の承認の署名は、すべてこの表に置く**（N6）。

- 保存先：`rights`。書くのは運用の API だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 1 万（想定）。分割：しない。保持：7 年（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_id` | `uuid` | 不可 | 主キー |
| `subject_type` | `text` | 不可 | `withdrawal_operation`・`month_close`・`operator_grant`・`ops_open`・`legal_value`・`key_operation`・`rebuild_campaign` |
| `subject_id` | `text` | 不可 | — |
| `content_hash` | `bytea` | 不可 | 画面に出したコンテンツハッシュ |
| `approver_ref` | `text` | 不可 | — |
| `role` | `text` | 不可 | `rights`・`legal`・`ops`・`pm`・`qa`・`security` |
| `decision` | `text` | 不可 | `approve`・`deny` |
| `signature` | `bytea` | 不可 | パスキーの署名 |
| `approved_at` | `timestamptz` | 不可 | — |

- `(subject_type, subject_id, content_hash, approver_ref)` で一意。1 人が 2 つの役割を兼ねられない。
- 作成者の行を拒否する（書き込みの関数が相手の `created_by` と比べる）。追記だけ。
- 中身が変わると `content_hash` が変わり、前の承認は数えない。

### 2.5 `audit_entries`

監査。操作と同じトランザクションで書く（[ADR-0072](../../decisions/0072-operator-permissions-and-audit.md)）。

- 保存先：`rights`。書くのは、操作をした部品だけ（追記だけ）。
- 運用者に読書が見えるか：読者か本の、どちらか一方の ID だけ。「すべての記録」を消した後：残る。退会後：残る。
- 量：月 約 30 万（想定）。分割：月ごと。保持：7 年（仮。L9）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `at` | `timestamptz` | 不可 | 主キーの 1 つ目 |
| `entry_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `chain_id` | `text` | 不可 | チェーンの名前（部品ごと） |
| `chain_seq` | `bigint` | 不可 | チェーンの中の番号。抜けがない |
| `operation_code` | `text` | 不可 | — |
| `actor_ref` | `text` | 不可 | 運用者か作者の担当者 |
| `case_id` | `uuid` | 可 | — |
| `subject_reader_id` | `uuid` | 可 | — |
| `subject_edition_id` | `uuid` | 可 | — |
| `approval_ids` | `uuid[]` | 不可 | — |
| `outcome` | `text` | 不可 | — |
| `prev_hash` | `bytea` | 不可 | — |

- `CHECK (subject_reader_id IS NULL OR subject_edition_id IS NULL)`（PROP-SEC-003）。
- UPDATE と DELETE の権限をどのロールにも与えない。

### 2.6 `reconciliation_runs`

毎日の照合結果。件数だけ。

- 保存先：`rights`。書くのは照合のジョブだけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 1 万。分割：しない。保持：13 か月（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー |
| `check_name` | `text` | 不可 | `purchase_licence`・`annotation_count`・`meter_received`・`holds_listing` |
| `compared_count` | `bigint` | 不可 | — |
| `difference_count` | `bigint` | 不可 | — |
| `verdict` | `text` | 不可 | `match`・`difference`・`unverified`（DT-WATCH） |
| `finished_at` | `timestamptz` | 可 | — |

### 2.7 `rollouts`

アプリとエンジンの段階的な配布（[ADR-0081](../../decisions/0081-staged-rollout-per-artifact-and-store.md)）。

- 保存先：`rights`。書くのは配布のジョブだけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 数百。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | 不可 | 主キー |
| `artifact` | `text` | 不可 | アプリ、エンジン、書体、対応機能の表 |
| `version` | `text` | 不可 | — |
| `store` | `text` | 不可 | `ios`・`android`・`epaper`・`none` |
| `stage` | `text` | 不可 | `internal`・`p1`・`p10`・`p50`・`full`・`halted`・`replaced` |
| `stage_started_at` | `timestamptz` | 不可 | — |
| `halt_code` | `text` | 可 | `R1`〜`R6` |

### 2.8 `outbox`

クラスタの外への通知。業務の行と同じトランザクションで書く。`rights` と `reading` に 1 つずつ。`metering` は持たない。

- 保存先：`rights`、`reading`。書くのは、`rights` では各サービス、`reading` では `reader-api` だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。未送信の分だけ（`rights`）、見えない（送り終えると消す）（`reading`）。「すべての記録」を消した後：送り終えると消える。退会後：同左。
- 量：1 日 約 60 万（`rights`）、1 日 約 5 万（`reading`）。分割：日ごと。保持：送ってから 1 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `created_on` | `date` | 不可 | 主キーの 1 つ目 |
| `event_id` | `uuid` | 不可 | 主キーの 2 つ目。受ける側の重なりの鍵 |
| `topic` | `text` | 不可 | — |
| `aggregate_key` | `text` | 不可 | 順を守る単位 |
| `payload` | `jsonb` | 不可 | ID と番号だけ。題・位置・メモを入れない |
| `sent_at` | `timestamptz` | 可 | — |

### 2.9 `processed_events`

受けた通知の ID。2 回目を捨てる。`rights` と `reading` に 1 つずつ。

- 保存先：`rights`、`reading`。書くのは、`rights` では各サービス、`reading` では `reader-api` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 100 万（`rights`）、約 100 万（`reading`）。分割：日ごと。保持：14 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `received_on` | `date` | 不可 | 主キーの 1 つ目 |
| `event_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `consumer` | `text` | 不可 | 主キーの 3 つ目 |
