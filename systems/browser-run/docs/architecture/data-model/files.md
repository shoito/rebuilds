# Data model: ファイル

ダウンロードとアップロードの台帳、セッションへの付け方、渡した記録。振る舞いは [files.md](../files.md)、方針は [ADR-0056](../../decisions/0056-file-service-and-quarantine-before-delivery.md)・[ADR-0057](../../decisions/0057-file-ids-retention-and-delivery-domain.md)。

- 中身は S3 の隔離と渡す場所の 2 つのバケットにある。状態を動かすのは `file-service` だけである。
- 名前・申告の大きさ・種類は、VM かサイトの申告である。場所の名前には使わない。

## 1. ER 図

```mermaid
erDiagram
    sessions ||--o{ session_files : "attaches"
    files ||--o{ session_files : "attached as"
    files ||--o{ file_deliveries : "delivered as"
    file_settings ||--o{ files : "expires by"
    approvals |o--o{ file_deliveries : "authorizes"
    session_files {
        uuid tenant_id PK
        uuid session_id PK
        uuid file_id PK
        timestamptz used_at
    }
    files {
        uuid tenant_id PK
        uuid file_id PK
        text direction
        text status
        timestamptz expires_at
    }
    file_deliveries {
        uuid tenant_id PK
        uuid delivery_id PK
        uuid file_id
        timestamptz expires_at
    }
    file_settings {
        uuid tenant_id PK
        smallint retention_hours
    }
```

## 2. 表

### 2.1 `files`

ファイル 1 つに 1 行。

- 書き込み元：`file-service`。見える範囲：テナント。区分 S。
- 保持：中身は既定 24 時間（1 時間〜7 日）。`blocked`・`unscannable` は 24 時間。行は 90 日。S1 の量：1 日 約 2 万行（仮定）。中身は約 100〜200 GB。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `file_id` | `uuid` | NOT NULL | 主キー。外には `file:<番号>` |
| `direction` | `text` | NOT NULL | `download`・`upload` |
| `source_session_id` | `uuid` | NULL | ダウンロードの元。外部キーを張らない |
| `display_name` | `text` | NULL | 無害にした名前。信頼しない。消すときに NULL |
| `declared_type` | `text` | NULL | 申告 |
| `detected_type` | `text` | NULL | 検査で分かった種類 |
| `type_mismatch` | `boolean` | NOT NULL | |
| `size` | `bigint` | NULL | `file-service` が数えた値。ダウンロード 1 GiB、アップロード 256 MiB まで |
| `sha256` | `bytea` | NULL | 同上。承認の対象になる |
| `status` | `text` | NOT NULL | `transferring`・`scanning`・`available`・`blocked`・`unscannable`・`expired`・`rejected`・`lost` |
| `scan_reason` | `text` | NULL | |
| `scanner_version` | `text` | NULL | 定義が変わったら検査し直す |
| `s3_key` | `text` | NULL | `<tenant_id>/<file_id>` |
| `wrapped_key` | `bytea` | NULL | ファイルごとの鍵を、テナントの鍵でラップしたもの |
| `key_version` | `integer` | NULL | → `tenant_keys` |
| `created_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | |
| `deleted_at` | `timestamptz` | NULL | |

- `CHECK (deleted_at IS NULL OR (display_name IS NULL AND s3_key IS NULL AND wrapped_key IS NULL))`。
- 索引：`(expires_at) WHERE deleted_at IS NULL`。1 時間ごとのジョブが消し、24 時間以内に終える。
- 1 つのセッションに 100 件・5 GiB、テナントに 50 GiB まで。

### 2.2 `session_files`

セッションに付けたファイル。エージェントは、ここにある物からだけ選べる。

- 書き込み元：`file-service`。見える範囲：テナント。区分 M。
- 保持：90 日。S1 の量：1 日 約 2 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 主キー |
| `file_id` | `uuid` | NOT NULL | 主キー。→ `files`。同じテナントだけ（複合の外部キー） |
| `attached_by` | `text` | NOT NULL | 人か API キー。MCP の主体を `CHECK` で拒否する |
| `attached_at` | `timestamptz` | NOT NULL | |
| `used_at` | `timestamptz` | NULL | VM に入れた時刻 |
| `target_host` | `text` | NULL | 入れた時の欄のホスト。送信先の保証ではない |

### 2.3 `file_deliveries`

取り出しの URL を出した記録。追記だけ。

- 書き込み元：`file-service`。見える範囲：テナント。区分 A。
- 保持：1 年。S1 の量：1 日 約 1 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `delivery_id` | `uuid` | NOT NULL | 主キー |
| `file_id` | `uuid` | NOT NULL | 外部キーを張らない（`files` より長く残る） |
| `principal` | `text` | NOT NULL | |
| `approval_id` | `uuid` | NULL | 一意。承認が必要だとき NOT NULL |
| `issued_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 5 分 |

- URL は書かない。

### 2.4 `file_settings`

テナントのファイルの保持。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：テナントの消去まで。S1 の量：500 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `retention_hours` | `smallint` | NOT NULL | 既定 24。`CHECK (retention_hours BETWEEN 1 AND 168)` |
| `delete_after_delivery` | `boolean` | NOT NULL | 取り出したら消す |
| `updated_by` | `uuid` | NOT NULL | |
| `updated_at` | `timestamptz` | NOT NULL | |
