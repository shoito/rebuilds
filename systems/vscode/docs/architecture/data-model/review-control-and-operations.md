# Data model: 審査・ブロックリスト・運営

運営の人、承認、審査、ブロックリスト、通報、名前の保護、操作の記録。振る舞いは [extension-registry.md](../extension-registry.md) の 4.4 節・4.8 節、方針は [ADR-0064](../../decisions/0064-publication-scan-and-human-review.md)・[ADR-0065](../../decisions/0065-tuf-roles-and-evidence-based-online-signing.md)・[ADR-0010](../../decisions/0010-agent-boundaries.md)。

- Aurora の `registry` スキーマ。書くのは `registry-api` の運営の画面だけで、公開者の画面とは別の DB ロールを使う。

## 1. ER 図

```mermaid
erDiagram
    operators ||--o{ operator_passkeys : "registers"
    operators ||--o{ approvals : "gives"
    passkey_assertions ||--|| approvals : "proves"
    reviews ||--o{ approvals : "needs one or two"
    control_entries ||--|{ approvals : "needs one or two"
    extension_versions ||--o{ reviews : "reviewed"
    extensions |o--o{ control_entries : "stopped by"
    extensions ||--o{ reports : "reported"
    operators ||--o{ operator_audit : "acts"

    operators {
        uuid operator_id PK
        text role
    }
    operator_passkeys {
        bytea credential_id PK
        uuid operator_id FK
    }
    approvals {
        uuid approval_id PK
        text subject_kind
        uuid subject_id
        uuid operator_id FK
        uuid assertion_id FK
    }
    passkey_assertions {
        uuid assertion_id PK
    }
    reviews {
        uuid review_id PK
        uuid version_id FK
        text decision
        int required_approvals
    }
    control_entries {
        uuid control_entry_id PK
        text kind
        text version_range
        timestamptz effective_from
    }
    extension_versions {
        uuid version_id PK
    }
    extensions {
        uuid extension_id PK
    }
    reports {
        uuid report_id PK
        text category
        text status
    }
    operator_audit {
        bigint seq PK
        bytea prev_hash
    }
```

## 2. 表

### 2.1 `operators`・`operator_passkeys`

運営の人。`operator_id`、`idp_subject`（社内の ID）、`role`（`reviewer`・`security`・`ops`・`release_approver`）、`account_id`（公開者でもある時だけ）、`active`、`created_at`。パスキーの列は `account_passkeys` と同じ。`signing-prod` のコピーは IaC で入れ、この表からは変えられない（[ADR-0067](../../decisions/0067-signer-held-credentials-for-evidence.md)）。

### 2.2 `approvals`

1 人の 1 回の承認。2 人の承認は 2 行になる。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_id` | `uuid` | NOT NULL | 主キー |
| `subject_kind` | `text` | NOT NULL | `review`・`control`・`expedite`・`app_targets` |
| `subject_id` | `uuid` | NOT NULL | 承認する行。`expedite` は `version_id` |
| `payload_sha256` | `bytea` | NOT NULL | 承認した中身。応答と同じ値 |
| `operator_id` | `uuid` | NOT NULL | `(subject_kind, subject_id, payload_sha256, operator_id)` で一意。同じ人は 2 回数えない |
| `assertion_id` | `uuid` | NOT NULL | 一意 |
| `decision` | `text` | NOT NULL | `approve`・`refuse` |
| `approved_at` | `timestamptz` | NOT NULL | |

- 中身が変わればハッシュが変わり、前の承認は数えない。
- 自分が属する公開者の拡張は承認できない。`operators.account_id` と `publisher_members` を、書く時に照らす。
- 運営の人が 1 人で行う `Yanked` は、ここに行を作らず、`extension_version_events` の `assertion_id` で示す。
- 必要な人数は、画面でなく署名側が数える。DB の値は、画面のためである。

| 操作 | 人数 |
| --- | --- |
| `Held` の審査 | 1 人。`process`・`net:*` を初めて持つものは 2 人 |
| `hold`、`Yanked`、`expedited` | 1 人 |
| `Blocked` にする・外す | 2 人 |
| アプリの `targets` | 2 人 |

### 2.3 `reviews`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `review_id` | `uuid` | NOT NULL | 主キー |
| `version_id` | `uuid` | NOT NULL | |
| `kind` | `text` | NOT NULL | `held`・`appeal`（別の人の見直し。1 回まで） |
| `required_approvals` | `smallint` | NOT NULL | 1・2 |
| `decision` | `text` | NULL | 決まるまで NULL。`publish`・`reject` |
| `reason_code`・`reason_text` | `text` | NULL | `reason_text` は公開者に返す文 |
| `opened_at`・`due_at`・`decided_at` | `timestamptz` | `decided_at` は NULL 可 | 待ちの目標は 2 営業日 |

- 生きている審査はバージョンに 1 つ（部分一意索引）。`appeal` は `(version_id)` で 1 つまで。
- S1 で月 約 40 件（公開の 1 割。見込み）。消さない。

### 2.4 `control_entries`

ブロックリストの元。`control` のマニフェストは、この表の生きている行から作る。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `control_entry_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `block`・`hold` |
| `extension_id` | `uuid` | NULL | NULL はすべての拡張。`kind = hold` の時だけ許す（`CHECK`）。`ops.ext_rollout_enabled` が使う |
| `version_range` | `text` | NOT NULL | `*` はすべてのバージョン |
| `reason_code` | `text` | NOT NULL | 端末に示すコード |
| `effective_from`・`effective_until` | `timestamptz` | `effective_until` は NULL 可 | |
| `lifted_at`・`lifted_by_entry` | | NULL | 外した時。外す操作も、承認の付いた 1 行にする |
| `published_in_version` | `bigint` | NULL | 初めて載った `control` の番号 |

- 行の中身は変えない。範囲を変える時は、新しい行を追加して古い行を外す。
- 生きている `block` は消さない。マニフェストは 1 MB・約 5,000 件が上限。80% で通知する。

### 2.5 `reports`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `report_id` | `uuid` | NOT NULL | 主キー |
| `extension_id`・`version` | | `version` は NULL 可 | |
| `category` | `text` | NOT NULL | `malware`・`impersonation`・`rights`・`other` |
| `body` | `text` | NOT NULL | 1 万文字まで。信用しない入力 |
| `contact` | `text` | NULL | 任意。区分：個人 |
| `status` | `text` | NOT NULL | `open`・`triaged`・`acted`・`dismissed` |
| `due_at`・`received_at`・`closed_at` | `timestamptz` | `closed_at` は NULL 可 | 悪意は 4 時間、ほかは 1 営業日 |

- 通報した人の IP アドレスは持たない。回数の制限はメモリで数える。
- `contact` は、閉じてから 90 日で NULL にする案とする。権利侵害の申し出の保存期間は法務の確認待ち（L1・L3）。

### 2.6 `protected_names`

似た名前の検査に使う保護の一覧。`normalized_name`（主キー）、`source`（`organization`・`popular`・`deleted`）、`note`、`added_at`。`popular` は毎月、利用の多い上位 200 から作り直す。基準は法務の L5。

### 2.7 `operator_audit`

運営の操作の 1 つに 1 行。追加するだけで、UPDATE と DELETE の権限をどのロールにも与えない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `seq` | `bigint` | NOT NULL | 主キー。抜けのない番号。最後の行を掛けて取る |
| `operator_id`・`action`・`subject_kind`・`subject_id` | | NOT NULL | |
| `evidence_sha256` | `bytea` | NOT NULL | 表示した証拠の全体のハッシュ |
| `prev_hash`・`row_hash` | `bytea` | NOT NULL | 前の行とつなぐ |
| `occurred_at` | `timestamptz` | NOT NULL | |

1 時間ごとに `security` のアカウントの、上書きできない S3 へコピーし、最後の `row_hash` を残す。DB の側を書き換えれば、ここで合わなくなる。消さない。
