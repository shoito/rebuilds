# Data model: DLP

プロファイル、辞書、完全一致の元、指紋の組、索引のバンドル、例外、誤検知の報告、一致の文脈、事後検査。振る舞いは [dlp.md](../dlp.md)。方針は [ADR-0008](../../decisions/0008-dlp-inline-and-async-boundary.md)・[ADR-0048](../../decisions/0048-dlp-pattern-matching-stages.md)・[ADR-0049](../../decisions/0049-edm-and-fingerprint-index.md)・[ADR-0050](../../decisions/0050-text-extraction-worker-and-unscannable.md)・[ADR-0051](../../decisions/0051-dlp-false-positive-handling.md)。

- どの表も Aurora のテナントの表（FORCE RLS）。`admin-api` と `dlp-indexer` と事後検査の Worker が書く。
- プロファイル・辞書・例外は、`compiled` でポリシーのバージョンの `content.objects` にコピーし、次の公開で PoP に効く（[ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）。索引の本体はコピーせず、`dlp_index` のバンドルで配る。
- 完全一致の鍵（`edm_hmac`）は `tenant_keys` の行（dlp の `tenant_edm_keys` を合わせた。N10。[tls-and-keys.md](tls-and-keys.md) の 2.3 節）。
- 完全一致の元の値を持たない。テナント側（`dlp-indexer` の画面）で HMAC にして上げる。

## 1. ER 図

```mermaid
erDiagram
    dlp_profiles }o--o{ dlp_dictionaries : "uses"
    dlp_profiles }o--o| dlp_edm_sources : "exact match"
    dlp_profiles }o--o| dlp_fingerprint_sets : "fingerprint"
    dlp_edm_sources ||--o{ dlp_index_bundles : "indexed as"
    dlp_fingerprint_sets ||--o{ dlp_index_bundles : "indexed as"
    dlp_profiles ||--o{ dlp_exceptions : "value exclusions"
    dlp_profiles ||--o{ dlp_fp_reports : "reported"
    dlp_profiles ||--o{ dlp_match_snippets : "matched"
    dlp_profiles ||--o{ async_scan_jobs : "scanned later"
    tenant_keys ||--o{ dlp_index_bundles : "edm_hmac and data"

    dlp_profiles {
        uuid tenant_id PK
        uuid profile_id PK
        jsonb conditions
        int revision
    }
    dlp_dictionaries {
        uuid tenant_id PK
        uuid dictionary_id PK
    }
    dlp_edm_sources {
        uuid tenant_id PK
        uuid edm_source_id PK
        jsonb columns
        bytea index_bundle_id
    }
    dlp_fingerprint_sets {
        uuid tenant_id PK
        uuid fingerprint_set_id PK
        bytea index_bundle_id
    }
    dlp_index_bundles {
        uuid tenant_id PK
        bytea bundle_id PK
        text kind
        text state
    }
    dlp_exceptions {
        uuid tenant_id PK
        uuid exception_id PK
        text kind
        timestamptz expires_at
    }
    dlp_fp_reports {
        uuid tenant_id PK
        uuid report_id PK
        text status
    }
    dlp_match_snippets {
        uuid tenant_id PK
        uuid incident_event_id PK
        bytea ciphertext
    }
    async_scan_jobs {
        uuid tenant_id PK
        uuid job_id PK
        text state
    }
    tenant_keys {
        uuid tenant_id PK
        text key_kind PK
    }
```

## 2. 表

### 2.1 `dlp_profiles`

プロファイル（型の条件、辞書、完全一致・指紋、しきい値、近くの語）。区分 C。1 テナント 数十〜数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`profile_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | `(tenant_id, name)` で一意 |
| `conditions` | `jsonb` | NOT NULL | 型（マイナンバー、カード番号ほか）、しきい値、近くの語。マイナンバーの型は `legal.dlp_mynumber_profile_enabled` が有効なときだけ本番で使える |
| `dictionary_ids` | `uuid[]` | NOT NULL | |
| `edm_source_id`・`fingerprint_set_id` | `uuid` | NULL | |
| `revision` | `integer` | NOT NULL | |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.2 `dlp_dictionaries`

辞書。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`dictionary_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | |
| `terms` | `text[]` | NOT NULL | |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.3 `dlp_edm_sources`

完全一致の元の表の定義（値は持たない）。区分 S。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`edm_source_id` | `uuid` | NOT NULL | 主キー |
| `columns` | `jsonb` | NOT NULL | 列名と型（`digits`・`email`・`phone`・`id`・`text`） |
| `min_columns` | `integer` | NOT NULL | 既定 2 |
| `row_count` | `bigint` | NOT NULL | |
| `index_bundle_id` | `bytea` | NULL | → `dlp_index_bundles` |
| `uploaded_by`・`uploaded_at` | | NOT NULL | |

### 2.4 `dlp_fingerprint_sets`

文書フィンガープリントの組。区分 S。1 テナント 1 万文書・指紋 2,000 万まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`fingerprint_set_id` | `uuid` | NOT NULL | 主キー |
| `document_count` | `integer` | NOT NULL | `CHECK (<= 10000)`（テナントの合計はトリガー） |
| `fingerprint_count` | `bigint` | NOT NULL | |
| `index_bundle_id` | `bytea` | NULL | |
| `updated_at` | `timestamptz` | NOT NULL | |

### 2.5 `dlp_index_bundles`

テナントの DLP の索引のバンドル。本体は S3（テナントの `data` の鍵で暗号化）と PoP のディスク。区分 S。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`bundle_id` | | NOT NULL | 主キー |
| `bundle_seq` | `bigint` | NOT NULL | 境界の `dlp_index` の連番のコピー |
| `kind` | `text` | NOT NULL | `edm`・`fingerprint` |
| `key_generation` | `integer` | NOT NULL | `edm_hmac` と `data` の鍵の世代 |
| `size_bytes` | `bigint` | NOT NULL | |
| `state` | `text` | NOT NULL | `building`・`signed`・`distributed`・`retired`。`distributed`（全 PoP が適用を報告した）になるまで、これを指すポリシーのバージョンを公開できない。指すポリシーが `active` かその 1 つ前の間は `retired` にしない。S3 の本体は、`superseded` から 30 日残す（DOC-101。新しい鍵の索引の配布後に古いものを消す。[ADR-0062](../../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） |
| `signed_at` | `timestamptz` | NULL | |

### 2.6 `dlp_exceptions`

ファイルと値の除外（ADR-0051）。区分 S（値の除外は HMAC だけ）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`exception_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `file`・`value` |
| `sha256` | `bytea` | NULL | `file` のとき。1 テナント 1 万まで、期限 最長 90 日 |
| `value_hmac` | `bytea` | NULL | `value` のとき。`HMAC-SHA256(edm_hmac, profile_id ‖ 正規化した値)`。1 プロファイル 1,000 まで、期限 最長 365 日 |
| `rule_id` | `text` | NULL | `file` は規則ごと |
| `profile_id` | `uuid` | NULL | `value` は NOT NULL |
| `reason` | `text` | NOT NULL | |
| `created_by` | `uuid` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | `CHECK`（`file` は 90 日、`value` は 365 日まで） |

### 2.7 `dlp_fp_reports`

社員の誤検知の報告（一致した文字は含めない）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`report_id` | `uuid` | NOT NULL | 主キー |
| `user_ref` | `uuid` | NOT NULL | |
| `rule_id` | `text` | NOT NULL | |
| `profile_id` | `uuid` | NOT NULL | |
| `file_name` | `text` | NULL | |
| `sha256` | `bytea` | NULL | |
| `match_counts` | `jsonb` | NOT NULL | 一致の種類ごとの数 |
| `status` | `text` | NOT NULL | `open`・`exception_created`・`dismissed`。報告から例外は自動で作らない |
| `created_at` | `timestamptz` | NOT NULL | 1 年で消す |

### 2.8 `dlp_match_snippets`

マスクした一致の文脈（テナントが有効にし、`legal.dlp_match_snippet_allowed` が許すときだけ）。区分 T（暗号化）。日ごとの分割、30 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`incident_event_id` | `uuid` | NOT NULL | 主キー（イベントの `event_id`） |
| `ciphertext` | `bytea` | NOT NULL | テナントの `data` の鍵で暗号化。マイナンバーは全桁をマスクし、カード番号は下 4 桁だけ |
| `key_generation` | `integer` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 作成から 30 日 |

### 2.9 `async_scan_jobs`

「事後検査」のコピーの検査。コピーは S3（テナントの `data` の鍵で暗号化、1 つ 200 MiB まで）。区分 C（コピーは T）。日ごとの分割。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`job_id` | `uuid` | NOT NULL | 主キー |
| `event_id` | `uuid` | NOT NULL | 元のトランザクション（通す前に書いた 1 件目のイベント） |
| `copy_ref` | `text` | NULL | コピーの S3 の鍵。消したら NULL |
| `rule_id` | `text` | NOT NULL | |
| `state` | `text` | NOT NULL | `queued`・`scanning`・`done`・`failed`・`lost`（コピーが届かなかった。1 時間ごとの照合が足す。[../dlp.md](../dlp.md) の 4.7 節） |
| `result` | `jsonb` | NULL | 一致の種類と数、ML の分類（アラートにする） |
| `created_at` | `timestamptz` | NOT NULL | |
| `copy_deleted_at` | `timestamptz` | NULL | `CHECK (copy_deleted_at <= created_at + 24 時間)` を Worker が守る |

## 3. PoP の中

| もの | 置き場所 | 中身 |
| --- | --- | --- |
| DLP の索引 | サーバーのディスク（テナントの `data` の鍵で暗号化）とメモリ | 完全一致：64 ビットのハッシュ → 行の ID の一覧。指紋：64 ビットの鍵付きハッシュ |
| 検査中の本文 | `inline-proxy` のメモリ | 20 MiB まで（`dlp.inline_max_bytes`）。展開は深さ 3・合計 100 MiB・1,000 ファイル |
| 取り出した文字 | `extract-worker` のメモリ | 2,000 万字まで。ディスクに書かない |

- イベント `dlp_incident` の列は [event-logs-and-siem.md](event-logs-and-siem.md) の 2.1 節。
