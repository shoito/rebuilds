# Data model: 取り下げと申し立て

停止フラグ、操作、通知の進捗、権利の申し立てを持つ。振る舞いは [revisions-and-withdrawals.md](../revisions-and-withdrawals.md)、決定は [ADR-0007](../../decisions/0007-revision-and-withdrawal.md)、[ADR-0049](../../decisions/0049-revision-kind-from-measured-diff.md)〜[ADR-0051](../../decisions/0051-withdrawal-approval-wait-and-limits.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 停止フラグ（いま何を止めているか）と、操作（誰が何をしたか）を分ける。停止フラグを外しても、操作の行は残る。
- 読者の行を持たない。影響は人数だけで書く。W6（1 人の取り消し）は停止フラグではなく、`entitlements.revoked_at` である。
- 承認は `approvals` にある（[operations.md](operations.md)）。前の案の `withdrawal_approvals` は作らない。
- 列の `content_revs` は、範囲の値として残した。表の `content_revisions` とは別のものである。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    editions ||--o{ availability_holds : "held by"
    withdrawal_operations ||--o{ availability_holds : "adds or ends"
    rights_claims |o--o{ withdrawal_operations : "causes"
    withdrawal_operations ||--o| withdrawal_notices : "notifies"
    withdrawal_operations ||--o{ approvals : "subject"
    availability_holds {
        uuid hold_id PK
        uuid edition_id FK
        uuid operation_id FK
    }
    withdrawal_operations {
        uuid operation_id PK
        uuid edition_id FK
        uuid claim_id FK
    }
    withdrawal_notices {
        uuid operation_id PK
    }
    rights_claims {
        uuid claim_id PK
        uuid edition_id FK
    }
    approvals {
        uuid approval_id PK
    }
    editions {
        uuid edition_id PK
        uuid work_id FK
        uuid live_release_id FK
    }
```

## 2. 表

### 2.1 `availability_holds`

停止フラグ。理由ごとに 1 行（[ADR-0050](../../decisions/0050-availability-holds-per-reason.md)）。

- 保存先：`rights`。書くのは `catalog-service` の取り下げの部品だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 1 万（想定）。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | — |
| `reason` | `text` | 不可 | `W1`〜`W5` |
| `scope` | `text` | 不可 | `edition`・`content_revs` |
| `content_revs` | `integer[]` | 可 | `content_revs` のときだけ |
| `use_scope` | `text` | 可 | `none`・`content_revs`・`edition`。W4 で必須 |
| `operation_id` | `uuid` | 不可 | 追加した操作 |
| `evidence_ref` | `text` | 可 | — |
| `starts_at` | `timestamptz` | 不可 | — |
| `ended_at` | `timestamptz` | 可 | 外した時刻 |
| `end_reason` | `text` | 可 | `W7`・`repaired`・`claim_rejected`・`claim_withdrawn`・`superseded_by_W4` |

- `CHECK (reason <> 'W4' OR use_scope IS NOT NULL)`。W4 でない行の `use_scope` は空。
- `(edition_id) WHERE ended_at IS NULL` に索引。W6 と W7 の値は受けない。

### 2.2 `withdrawal_operations`

止める・戻す操作の状態（DT-WDSTATE）。読者の ID は書かず、人数だけを書く。

- 保存先：`rights`。書くのは `catalog-service` の取り下げの部品だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 1 万（想定）。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `operation_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | — |
| `action` | `text` | 不可 | `stop`・`restore` |
| `reverts_operation_id` | `uuid` | 可 | W7 で戻す相手 |
| `reason` | `text` | 不可 | `W1`〜`W5`・`W7` |
| `state` | `text` | 不可 | `drafted`・`awaiting_approval`・`waiting`・`executing`・`held_by_limit`・`in_effect`・`reverted`・`ended`・`cancelled` |
| `version` | `integer` | 不可 | 条件付きの更新 |
| `content_hash` | `bytea` | 不可 | 承認画面に出したすべてのハッシュ |
| `effective_at` | `timestamptz` | 可 | — |
| `affected_at_draft` | `integer` | 不可 | — |
| `affected_at_execution` | `integer` | 可 | — |
| `claim_id` | `uuid` | 可 | `rights_claims` |
| `created_by` | `text` | 不可 | — |

- `executing` へ進むには、現在の `content_hash` への `approvals` が DT-WDGUARD の役割と人数だけある。
- 買った人に響く操作は、直近 1 時間に 10 冊まで（ADR-0051）。

### 2.3 `withdrawal_notices`

通知のストリーミングの進捗。相手の一覧は持たず、続きの場所だけを持つ。

- 保存先：`rights`。書くのは `catalog-service` の取り下げの部品だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 1 万。分割：しない。保持：2 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `operation_id` | `uuid` | 不可 | 主キー |
| `cursor` | `text` | 可 | 流し終えた所 |
| `sent_count` | `integer` | 不可 | — |
| `target_count` | `integer` | 不可 | — |
| `refund_requested_at` | `timestamptz` | 可 | 止めてから 72 時間後 |

### 2.4 `rights_claims`

権利の申し立て（DT-CLAIM）。

- 保存先：`rights`。書くのは `catalog-service` の取り下げの部品だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 数千（想定）。分割：しない。保持：結論から 7 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `claim_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 可 | 対象が決まるまで空 |
| `claimant_ref` | `text` | 不可 | 申し立てた人。中身は案件の保存先（L14） |
| `basis` | `text` | 不可 | 権利の種類と根拠 |
| `state` | `text` | 不可 | `received`・`needs_info`・`investigating`・`deciding`・`rejected`・`upheld`・`withdrawn`・`closed`・`court_order` |
| `info_due_at` | `timestamptz` | 可 | — |
| `author_due_at` | `timestamptz` | 可 | — |
| `decided_by` | `text[]` | 可 | 権利担当と法務 |
| `decision_reason` | `text` | 可 | — |
