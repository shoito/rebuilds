# Data model: 自動の解析

検査の実行、所見、バリアントのハッシュ、振る舞い、似たアプリ、公開後の見直し。振る舞いは [automated-analysis.md](../automated-analysis.md)。

- `analysis-prod` は `catalog` に触れない。署名した結果のメッセージを SQS に置き、`review-service` の取り込み処理が、署名を検証してから下の表に書く（[ADR-0095](../../decisions/0095-aws-accounts-and-trust-boundaries.md)）。
- 表に入れるのは、番号・列挙・ハッシュと、逃がし方の決まった短い文だけ。バンドルから取った文を指示として読まない。

## 1. ER 図

```mermaid
erDiagram
    builds ||--o{ analysis_runs : "検査"
    analysis_runs ||--o{ findings : "所見"
    analysis_runs ||--o| finding_attestations : "署名"
    builds ||--o{ variant_digests : "2 回のハッシュ"
    analysis_runs ||--o| behaviour_profiles : "振る舞い"
    builds ||--o{ similarity_fingerprints : "指紋"
    apps ||--o{ recheck_selections : "見直し"
    recheck_selections |o--o| analysis_runs : "実行"
    malware_signatures |o--o{ findings : "一致"

    builds {
        uuid build_id PK
        uuid app_id FK
        bigint build_number
        bytea sha256
    }
    analysis_runs {
        uuid run_id PK
        uuid build_id FK
        text kind
        text status
    }
    findings {
        uuid run_id PK, FK
        text check_id PK
        integer check_version
        text result
    }
    finding_attestations {
        uuid run_id PK, FK
        bytea findings_hash
    }
    variant_digests {
        uuid build_id PK, FK
        text variant_id PK
        boolean matched
    }
    behaviour_profiles {
        uuid run_id PK, FK
        uuid build_id FK
    }
    similarity_fingerprints {
        uuid fingerprint_id PK
        text kind
    }
    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    recheck_selections {
        date selected_on PK
        uuid app_id PK, FK
        text cohort PK
    }
    malware_signatures {
        uuid signature_id PK
        text source
        text external_id
        text version
        text state
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `analysis_runs`

検査の 1 回分。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 3,700 行/日（提出 1,000 × 静的・動的と、見直し 1,686 本）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー |
| `build_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `static`・`dynamic`・`recheck` |
| `status` | `text` | 不可 | `running`・`completed`・`failed`・`timed_out` |
| `tool_version` | `text` | 不可 |  |
| `environment_id` | `text` | 不可 | 機種・OS・地域の組 |
| `task_identity` | `text` | 不可 | 1 件ごとに捨てるタスクの身分 |
| `started_at`・`finished_at` | `timestamptz` | 可 |  |
| `trace_object_key` | `text` | 可 | 通信と画面の記録（S3） |

### 2.2 `findings`

検査ごとの結果。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 18 万行/日（1 回に 50 項目と置く）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー。外部キー |
| `check_id` | `text` | 不可 | 主キー |
| `check_version` | `integer` | 不可 |  |
| `result` | `text` | 不可 | `clear`・`finding`・`inconclusive`・`not_applicable` |
| `confidence` | `numeric(4,3)` | 可 |  |
| `evidence_ref` | `text` | 可 | 根拠の場所。S3 の鍵と範囲 |
| `signature_id` | `uuid` | 可 | 外部キー。当たったマルウェアの型 |

- `inconclusive` を `clear` と読まない。自動承認の条件は `clear` か `not_applicable` だけを通す。
- 月ごとに分ける。主キーに `run_id`（UUIDv7）を含むので、`run_id` の範囲で分ける。

### 2.3 `finding_attestations`

所見のまとまりへの署名。自動承認の証拠。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：`analysis_runs` と同じ。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー。外部キー |
| `build_sha256` | `bytea` | 不可 | バンドルのハッシュ |
| `findings_hash` | `bytea` | 不可 | 所見のすべてを正規化したハッシュ |
| `variants_hash` | `bytea` | 不可 | バリアントのハッシュ一覧のハッシュ |
| `rules_version` | `text` | 不可 | 検査規則のバージョン |
| `signer_key_id` | `text` | 不可 | `findings-attestor` の鍵 |
| `signature` | `bytea` | 不可 |  |

- `signing-service` は、この行の署名を自分で検証してから、自動で承認した更新マニフェストに署名する（DT-KEY-003）。

### 2.4 `variant_digests`

別の環境で 2 回作ったバリアントのハッシュ。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 1.2 万行/日（ビルドに 12）。保持：マニフェストと同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `build_id` | `uuid` | 不可 | 主キー。外部キー |
| `variant_id` | `text` | 不可 | 主キー |
| `first_digest`・`second_digest` | `bytea` | 可 |  |
| `matched` | `boolean` | 不可 | 2 つが同じか（生成列） |

- `matched` でないバリアントは、公開の条件 P4 を満たさない。

### 2.5 `behaviour_profiles`

振る舞いの集合。後の見直しと比べる。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 2,700 行/日。保持：アプリの公開の間と 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー。外部キー |
| `build_id` | `uuid` | 不可 | 外部キー |
| `endpoints`・`permissions_used`・`screen_kinds` | `text[]` | 不可 | 通信の先、使った権限、画面の種類 |
| `purchase_screen_seen` | `boolean` | 不可 |  |

- 画面の文は入れない（S3 に 30 日だけ）。

### 2.6 `similarity_fingerprints`

似たアプリを見つける指紋。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 150 万行。保持：アプリの公開の間と 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `fingerprint_id` | `uuid` | 不可 | 主キー |
| `build_id` | `uuid` | 可 | 外部キー |
| `app_id`・`locale`・`listing_revision` | `uuid・text・integer` | 可 | 掲載情報の指紋のとき。`listing_revisions` を指す |
| `kind` | `text` | 不可 | `icon`・`name`・`screenshot`・`code` |
| `value` | `bytea` | 不可 |  |
| `model_version` | `text` | 不可 |  |

- CHECK：ビルドか掲載情報の、片方だけを指す。

### 2.7 `recheck_selections`

公開後に見直すアプリの選び方の記録。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：1,686 行/日。保持：3 年（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `selected_on` | `date` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `cohort` | `text` | 不可 | 主キー。`top`・`risky`・`random`・`triggered` |
| `probability` | `numeric(9,8)` | 不可 | 選ばれる確率。無作為の組の推定に使う |
| `draw_value` | `numeric(9,8)` | 不可 | 引いた値 |
| `run_id` | `uuid` | 可 | 外部キー |

### 2.8 `malware_signatures`

既知の悪いコードの型。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 10 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `signature_id` | `uuid` | 不可 | 主キー |
| `source`・`external_id`・`version` | `text` | 不可 | 組で一意 |
| `state` | `text` | 不可 | `shadow`・`active`・`stopped` |
| `pattern_object_key` | `text` | 不可 | 型の本体（S3） |

- `active` にするのはセキュリティ担当。自動の仮の措置（A1〜A3、24 時間）を置けるのは `active` の完全一致だけ。

## 3. 表の外

| 置き場所 | 中身 | 保持 |
| --- | --- | --- |
| `analysis-prod` の S3 `evidence/` | 所見の根拠、録画、通信の記録 | 決定から 1 年。画面の文は 30 日 |
| SQS（`analysis-prod` → `prod`） | 署名した結果。16 KB まで。大きいものは S3 の参照 | 14 日 |
