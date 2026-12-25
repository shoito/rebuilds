# Data model: 署名と鍵

開発者の証明書、署名の記録、署名者の名簿。振る舞いは [signing-and-keys.md](../signing-and-keys.md)。鍵そのものは表に置かない（HSM の中だけ）。

- `signing-prod` の 2 つの表は、`prod` のどの役割からも書けない。`signing-service` は `catalog` を専用ビューで読むだけである（DT-OPS-001 の経路 5）。
- 2 つの表は、`signing-prod` の中の専用の小さな Aurora PostgreSQL に置く。`prod` と共有しない。大阪に Global Database のセカンダリを置き、1 分ごとに両方の地域の消せない S3 にコピーする（2026-12-23 に決めた。DOC-066）。S3 だけでは連番と一意を守れず、DynamoDB では制約をアプリ側で持つことになる。
- 二次も S3 も遅れて複製される。大阪に切り替えた時に失った行は、KMS の使用の記録と、配った一覧・マニフェストから補う。

## 1. ER 図

```mermaid
erDiagram
    developers ||--o{ developer_certificates : "持つ"
    review_decisions |o--o{ signing_ledger : "証拠"
    stoplist_publications |o--o| signing_ledger : "証拠"
    signer_registry ||--o{ review_decisions : "署名者"
    signer_registry ||--o{ enforcement_approvals : "署名者"

    developers {
        uuid developer_id PK
        text kind
        text display_name
        text state
    }
    developer_certificates {
        uuid certificate_id PK
        uuid developer_id FK
        text kind
        text status
        timestamptz not_after
    }
    review_decisions {
        uuid decision_id PK
        uuid submission_id FK
        text scope
        text result
        text decided_by_kind
        bytea payload_hash
    }
    signing_ledger {
        bigint signing_seq PK
        text purpose
        text subject_ref
        bytea evidence_hash
        bytea statement_hash
        text result
    }
    stoplist_publications {
        integer epoch PK
        bigint seq PK
        bytea snapshot_hash
        bigint signing_seq
        timestamptz published_at
    }
    signer_registry {
        text signer_id PK
        text role PK
        timestamptz valid_from PK
        timestamptz removed_at
    }
    enforcement_approvals {
        uuid action_id PK, FK
        text direction PK
        text approver_id PK, FK
        text role
        bytea payload_hash
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `developer_certificates`

開発者の証明書。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 10 万行。保持：失効から 7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `certificate_id` | `uuid` | 不可 | 主キー |
| `developer_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `person`・`ci` |
| `public_key` | `bytea` | 不可 |  |
| `issued_to` | `uuid` | 可 | 外部キー。`person` の持ち主（`portal_users`） |
| `status` | `text` | 不可 | `requested`・`active`・`expiring`・`expired`・`revoked`・`refused` |
| `not_after` | `timestamptz` | 不可 | 発行から 1 年 |
| `revoked_at` | `timestamptz` | 可 |  |
| `compromised_since` | `timestamptz` | 可 | 漏れたと見なす始まり。これより後のビルドを見直す |
| `certificate_object_key` | `text` | 可 | 発行した証明書 |

- 有効なものは 1 開発者に 5 つまで（トリガー）。
- `revoked` は A6 とは別の事実である。失効しても、出たビルドは止まらない。

### 2.2 `signing_ledger`

署名の記録。**署名前に**書く。書けなければ署名しない。

- 置き場所：`signing-prod` のアカウント。書き込み元：`signing-service`。区分：audit。
- 量：約 1.3 万行/日（マニフェスト 1.2 万、停止のヘッドの 1 時間ごとの出し直し、証明書など）。領収と権利の証明を除く。保持：7 年。大阪の二次と、東京と大阪の S3 にコピーする。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `signing_seq` | `bigint` | 不可 | 主キー。連番。欠落は照合で見つける。`failover` の行に書いた範囲の欠落だけは、切り替えによるもの（[ADR-0098](../../decisions/0098-osaka-recovery-with-stop-path-first.md)） |
| `purpose` | `text` | 不可 | `manifest`・`stoplist`・`developer_cert`・`store_registry`・`trust_bundle`・`failover` |
| `subject_ref` | `text` | 不可 | 提出、`(epoch, seq)`、証明書の ID など |
| `evidence_hash` | `bytea` | 不可 | 承認の署名と記録を正規化したハッシュ |
| `evidence_refs` | `jsonb` | 不可 | 決定の ID、`action_id`、署名者の一覧 |
| `statement_hash` | `bytea` | 不可 | 署名した文のハッシュ |
| `result` | `text` | 不可 | `signed`・`refused`・`recovered`（切り替えで失った行の復元）・`noted`（`failover` の行） |
| `original_signing_seq` | `bigint` | 可 | `recovered` の行だけ。失った行の元の番号 |
| `skipped_from`・`skipped_to` | `bigint` | 可 | `failover` の行だけ。飛ばした番号の範囲 |
| `refusal_code` | `text` | 可 | DT-KEY-003 のどの証拠が欠けたか |
| `signature_object_key` | `text` | 可 | 署名した結果。同じ依頼には同じ結果を返す |
| `prev_hash`・`row_hash` | `bytea` | 不可 | チェーン |

- 一意：`(purpose, statement_hash) WHERE result='signed'`。
- 追記だけ。
- 決定（2026-12-23）：領収と権利の証明（最大 約 350 件/秒）は、ここに 1 件ずつ書かない。件数を 1 時間ごとに比べる。案は [ADR-0033](../../decisions/0033-signing-evidence-and-daily-ledger.md)（DOC-064）。

### 2.3 `signer_registry`

署名してよい人の名簿。

- 置き場所：`signing-prod` のアカウント。書き込み元：`signing-service`。区分：audit。
- 量：約 200 行。保持：7 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `signer_id` | `text` | 不可 | 主キー |
| `role` | `text` | 不可 | 主キー。`reviewer`・`trust_safety`・`security`・`business`・`store_registry_approver` |
| `valid_from` | `timestamptz` | 不可 | 主キー。追加してから 24 時間後 |
| `public_key` | `bytea` | 不可 | パスキーの公開鍵 |
| `removed_at` | `timestamptz` | 可 | 外すのはすぐ効く |
| `approved_by` | `text[]` | 不可 | セキュリティの 2 人 |

- 追記と `removed_at` の更新だけ。`catalog` の名簿のコピーを署名の検証に使わない。

## 3. 署名の境界外の状態

| 置き場所 | 中身 | 書き込み元 |
| --- | --- | --- |
| HSM（`signing-prod`） | マニフェスト・停止リスト・領収・開発者の証明書・認可の一覧の、用途ごとの中間の鍵 | キーセレモニー |
| ルート鍵の保管 | ルート鍵（オンラインにしない） | ルート鍵のセレモニーの立会人 |
| S3 と CDN `trust/<bundle_no>` | 信頼バンドル。番号、中間の鍵、方式の組 | `signing-service` |

## 4. 決めたこと

- `signing_ledger` の連番の列を `signing_seq` と呼ぶ。停止リストの `seq`、監査ログの `seq` と混ざるのを防ぐためである。
