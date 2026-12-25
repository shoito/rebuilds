# Data model: 審査

決定と署名、遷移の記録、根拠、指針、過去の例、二重審査、異議、審査員。振る舞いは [review-pipeline.md](../review-pipeline.md)。提出の状態は [apps-and-submissions.md](apps-and-submissions.md) の `submissions` にある。

- 決定の行は消さず、書き換えない。取り消し・無効・先送りは `decision_annotations` に追加する。
- 決定の署名は決定と同じ行に置く。人の決定に署名がない行を、CHECK で拒否するためである。

## 1. ER 図

```mermaid
erDiagram
    submissions ||--o{ review_events : "遷移"
    submissions ||--o{ review_decisions : "決定"
    review_decisions ||--o{ decision_annotations : "後の印"
    review_decisions ||--o{ review_evidence : "根拠"
    review_decisions ||--o| second_reviews : "二重審査"
    review_decisions ||--o| appeals : "審査への異議"
    enforcement_actions ||--o| appeals : "措置への異議"
    developer_restrictions ||--o| appeals : "制限への異議"
    integrity_actions ||--o| appeals : "順位の措置への異議"
    appeals ||--o{ appeal_events : "経過"
    guideline_clauses ||--o{ precedents : "例"
    review_decisions |o--o{ precedents : "元の決定"
    submissions ||--o{ deferred_issues : "先送り"

    submissions {
        uuid submission_id PK
        uuid app_id FK
        text kind
        text change_class
        text state
    }
    review_events {
        uuid submission_id PK, FK
        integer transition_no PK
        text from_state
        text to_state
    }
    review_decisions {
        uuid decision_id PK
        uuid submission_id FK
        text scope
        text result
        text decided_by_kind
        bytea payload_hash
    }
    decision_annotations {
        uuid annotation_id PK
        uuid decision_id FK
        text kind
    }
    review_evidence {
        uuid evidence_id PK
    }
    second_reviews {
        uuid decision_id PK, FK
        text reviewer_id
        text result
    }
    appeals {
        uuid appeal_id PK
        text subject_kind
        text state
        timestamptz first_answer_due_at
    }
    enforcement_actions {
        uuid action_id PK
        uuid case_id FK
        text level
        text target_kind
        text state
    }
    developer_restrictions {
        uuid restriction_id PK
        uuid developer_id FK
        text level
    }
    integrity_actions {
        uuid integrity_action_id PK
        uuid app_id FK
        text level
    }
    appeal_events {
        uuid appeal_id PK, FK
        integer transition_no PK
    }
    guideline_clauses {
        text clause_id PK
        integer version PK
        text scope
    }
    precedents {
        uuid precedent_id PK
        text state
    }
    deferred_issues {
        uuid issue_id PK
        timestamptz due_at
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `review_events`

提出の遷移。追記だけ。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 8,000 行/日。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `submission_id` | `uuid` | 不可 | 主キー。外部キー |
| `transition_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `actor_kind` | `text` | 不可 | `developer`・`system`・`reviewer`・`lead` |
| `actor_ref` | `text` | 不可 |  |
| `reason_code` | `text` | 可 |  |
| `occurred_at` | `timestamptz` | 不可 |  |

- `submissions` の更新と同じトランザクションで書く。

### 2.2 `review_decisions`

審査の決定。**承認から署名までをたどる起点**。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 1,900 行/日（1 提出に `scope` が 2 つ）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `decision_id` | `uuid` | 不可 | 主キー |
| `submission_id` | `uuid` | 不可 | 外部キー |
| `scope` | `text` | 不可 | `baseline`・`listing`。`(submission_id, scope)` で一意 |
| `result` | `text` | 不可 | `approved`・`rejected` |
| `safety_fix` | `boolean` | 不可 | 安全の修正として先に通したか |
| `decided_by_kind` | `text` | 不可 | `human`・`auto` |
| `signer_id` | `text` | 可 | 審査員。正本の公開鍵は `signing-prod` の `signer_registry` |
| `payload_hash` | `bytea` | 可 | 署名したコンテンツハッシュ（下） |
| `signature` | `bytea` | 可 | 審査員のパスキー署名 |
| `findings_run_ids` | `uuid[]` | 不可 | 使った所見の実行 |
| `auto_signature` | `bytea` | 可 | 自動の決定に付けた、`review-service` の承認の鍵の署名 |
| `clauses` | `jsonb` | 不可 | 条とそのバージョン。却下で 1 つ以上 |
| `build_sha256`・`listing_snapshot_hash` | `bytea` | 不可 | 見たもののハッシュ |
| `guideline_set_version`・`decision_table_version` | `integer` | 不可 |  |
| `decided_at` | `timestamptz` | 不可 |  |

- CHECK：`decided_by_kind='human'` なら `signer_id`・`payload_hash`・`signature` が NOT NULL で `auto_signature` は NULL。`auto` ならその逆で、`result='approved'` だけ。却下と新しいアプリは人の決定だけ（トリガーが `submissions` と `apps` を見る）。
- `payload_hash` の中身：提出の ID、`scope`、結果、ビルドのハッシュ、掲載情報のコピーのハッシュ、指針と決定表のバージョン。
- 追記だけ。`UPDATE`・`DELETE` の権限をどのロールにも与えない。

### 2.3 `decision_annotations`

決定の後の印。追記だけ。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：年に数千行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `annotation_id` | `uuid` | 不可 | 主キー |
| `decision_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `overturned`・`invalidated`・`deferred` |
| `source_ref` | `text` | 不可 | 異議・二重審査・措置の ID |
| `created_by` | `text` | 不可 |  |

### 2.4 `review_evidence`

決定や所見の根拠。画面と手順。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 3,000 行/日。1 件 20 枚まで。保持：決定から 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `evidence_id` | `uuid` | 不可 | 主キー |
| `decision_id` | `uuid` | 不可 | 外部キー |
| `object_key` | `text` | 不可 | S3 の画像・録画 |
| `content_hash` | `bytea` | 不可 |  |
| `steps` | `text` | 不可 | 再現の手順 |

### 2.5 `guideline_clauses`

審査の指針の条。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：public。
- 量：約 200 行 × バージョン。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `clause_id` | `text` | 不可 | 主キー。例：`5.1` |
| `version` | `integer` | 不可 | 主キー |
| `scope` | `text` | 不可 | `baseline`・`listing` |
| `body` | `jsonb` | 不可 | 言語ごとの本文 |
| `effective_at` | `timestamptz` | 不可 |  |
| `immediate` | `boolean` | 不可 | 安全の理由で、待たずに適用するか |

### 2.6 `precedents`

揃えるための過去の例。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 2,000 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `precedent_id` | `uuid` | 不可 | 主キー |
| `clause_id` | `text` | 不可 | 外部キー |
| `clause_version` | `integer` | 不可 | 外部キー |
| `issue`・`conclusion` | `text` | 不可 | 論点と結論 |
| `source_decision_id` | `uuid` | 不可 | 外部キー |
| `state` | `text` | 不可 | `active`・`needs_check`・`retired` |
| `chosen_by` | `text` | 不可 | 審査の責任者 |

### 2.7 `second_reviews`

二重審査。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 900 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `decision_id` | `uuid` | 不可 | 主キー。外部キー |
| `reviewer_id` | `text` | 不可 | 1 人目と違う（トリガー） |
| `result` | `text` | 可 | 2 人目の結論 |
| `clauses` | `jsonb` | 可 |  |
| `resolved_by` | `text` | 可 | 食い違ったときに選んだ責任者 |
| `resolved_result` | `text` | 可 |  |

### 2.8 `appeals`

開発者からの異議。4 つの相手を 1 つの表で持つ。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 300 行/月（想定）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `appeal_id` | `uuid` | 不可 | 主キー |
| `subject_kind` | `text` | 不可 | `review_decision`・`enforcement_action`・`developer_restriction`・`integrity_action` |
| `decision_id` | `uuid` | 可 | 外部キー |
| `action_id` | `uuid` | 可 | 外部キー。`enforcement_actions` |
| `restriction_id` | `uuid` | 可 | 外部キー |
| `integrity_action_id` | `uuid` | 可 | 外部キー |
| `developer_id` | `uuid` | 不可 | 外部キー。出した開発者 |
| `state` | `text` | 不可 | `filed`・`assigned`・`answered`・`policy_review`・`upheld`・`overturned`・`settled` |
| `filed_at` | `timestamptz` | 不可 | 対象から 30 日以内 |
| `first_answer_due_at` | `timestamptz` | 不可 | 3 営業日。A4 以上の措置は 24 時間 |
| `assignee_id` | `text` | 可 | 対象の決定に関わっていない人（トリガー） |
| `statement_ref` | `text` | 不可 | 開発者の文と添付（S3。信用しないファイル） |
| `resulting_submission_id` | `uuid` | 可 | 外部キー。`overturned` で作った提出 |

- CHECK：4 つの ID のうち、`subject_kind` に合う 1 つだけが NOT NULL。
- 一意：4 つの ID それぞれに部分一意。1 つの対象に異議は 1 回。
- 評価とレビューの**文**を消したことへの異議は、買い手が出すので、ここに入れない（[search-and-ratings.md](search-and-ratings.md) の `review_removal_appeals`）。

### 2.9 `appeal_events`

異議の遷移。追記だけ。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：約 1,500 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `appeal_id` | `uuid` | 不可 | 主キー。外部キー |
| `transition_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `actor_id` | `text` | 不可 |  |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.10 `reviewer_profiles`

審査員の技能と利害の届け出。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：vault。
- 量：約 150 行。保持：役割を離れてから 7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reviewer_id` | `text` | 不可 | 主キー |
| `skills` | `text[]` | 不可 |  |
| `conflicts` | `jsonb` | 不可 | 関わりのある開発者と理由 |
| `public_key_fingerprint` | `bytea` | 不可 | 表示用。署名の検証には使わない |
| `active` | `boolean` | 不可 |  |

### 2.11 `deferred_issues`

セキュリティ修正を先に通し、後で直すことにした条。

- 置き場所：`catalog`。書き込み元：`review-service`。区分：submission。
- 量：年に数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `issue_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `clause_id` | `text` | 不可 | 外部キー |
| `deferred_submission_id` | `uuid` | 不可 | 外部キー |
| `fixed_submission_id` | `uuid` | 可 | 外部キー |
| `due_at` | `timestamptz` | 不可 |  |

## 3. 決めたこと

- **決定の署名は `review_decisions` の列にした。** 別の表 `review_decision_signatures` は作らない。1 つの決定に署名は 1 つで、分けると「署名のない人の決定」を DB の制約で拒否できないからである。
- **異議は `appeals` の 1 つの表にした。** 4 つとも「対象に 1 回、30 日以内、関わっていない人が決める」が同じで、期限の監視と統計を 1 つにできる。対象ごとに違う応答の期限は `first_answer_due_at` に入れる。
- 評価とレビューの文の異議は分けた。`appeals` は開発者が読む表で、買い手の `account_id` を持つ行を混ぜられないからである（[ADR-0012](../../decisions/0012-privacy-and-minors.md)）。
