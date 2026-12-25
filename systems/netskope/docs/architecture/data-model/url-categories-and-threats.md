# Data model: URL の分類と脅威

URL の分類、提供者の分類との対応表、高速経路の保留、独自の分類、脅威の例外、ハッシュの許可リスト。PoP の検査結果のキャッシュ。振る舞いは [url-categories-and-threat-protection.md](../url-categories-and-threat-protection.md)。方針は [ADR-0040](../../decisions/0040-url-category-taxonomy-and-bundle.md)・[ADR-0041](../../decisions/0041-threat-intel-fast-path-publication.md)・[ADR-0042](../../decisions/0042-malware-scan-flow-and-buffering.md)・[ADR-0043](../../decisions/0043-provider-query-data-minimization.md)。

- 共通の表は `catalog-service` が書く。分類と脅威のバンドルは `shared_bundles`（`category_full`・`category_delta`・`threat_full`・`threat_delta`）の行で、url-categories-and-threat-protection の `category_bundles`・`threat_bundles` を合わせた（N7。[policy-and-bundles.md](policy-and-bundles.md) の 2.4 節）。
- テナントの表は `admin-api` が書き、`compiled` でポリシーのバージョンの `content.objects` にコピーする（[ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）。

## 1. ER 図

```mermaid
erDiagram
    url_categories ||--o{ provider_category_mappings : "mapped from provider"
    url_categories ||--o| url_categories : "replaced_by"
    url_categories ||--o{ tenant_custom_categories : "included"
    shared_bundles ||--o{ threat_fastpath_holds : "held items"
    tenants ||--o{ tenant_custom_categories : "defines"
    tenants ||--o{ tenant_threat_exceptions : "excepts"
    tenants ||--o{ tenant_hash_allowlist : "allows"

    url_categories {
        text category_id PK
        text group_slug
        bool deprecated
        int version
    }
    provider_category_mappings {
        text provider PK
        text provider_category PK
        date effective_from PK
        text category_id
    }
    threat_fastpath_holds {
        uuid hold_id PK
        text item
        text guardrail
        text decision
    }
    tenant_custom_categories {
        uuid tenant_id PK
        uuid custom_category_id PK
    }
    tenant_threat_exceptions {
        uuid tenant_id PK
        uuid exception_id PK
        timestamptz expires_at
    }
    tenant_hash_allowlist {
        uuid tenant_id PK
        bytea sha256 PK
        timestamptz expires_at
    }
    shared_bundles {
        bytea bundle_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `url_categories`

自前の分類（約 80、12 の組）。区分 U。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `category_id` | `text` | NOT NULL | 主キー。`cat.<slug>`。消さない |
| `group_slug` | `text` | NOT NULL | 12 の組 |
| `name` | `text` | NOT NULL | |
| `deprecated` | `boolean` | NOT NULL | |
| `replaced_by` | `text` | NULL | コピー先 |
| `version` | `integer` | NOT NULL | 体系のバージョン |

### 2.2 `provider_category_mappings`

提供者の分類から自前の分類へのコピー（多対一）。区分 U。変更は分類のバンドルと同じく 2 人の承認。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `provider`・`provider_category`・`effective_from` | | NOT NULL | 主キー |
| `category_id` | `text` | NOT NULL | → `url_categories` |

### 2.3 `threat_fastpath_holds`

高速経路でガードレールに当たり、人の承認を待つ項目。区分 U。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | NOT NULL | 主キー |
| `item` | `text` | NOT NULL | 名前か URL か SHA-256 |
| `guardrail` | `text` | NOT NULL | `protected_list`・`delta_over_50k`・`domain_over_1000`・`low_confidence` |
| `feed` | `text` | NOT NULL | 供給 |
| `decision` | `text` | NULL | `approved`・`rejected` |
| `decided_by` | `text[]` | NULL | |
| `bundle_id` | `bytea` | NULL | 承認して入れたバンドル |
| `created_at`・`decided_at` | `timestamptz` | | |

### 2.4 `tenant_custom_categories`

テナントの独自の分類。区分 C。全テナントで共通の分類より先に見る。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`custom_category_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | `(tenant_id, name)` で一意 |
| `include_categories` | `text[]` | NOT NULL | |
| `include_urls`・`exclude_urls` | `text[]` | NOT NULL | |
| `revision` | `integer` | NOT NULL | |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.5 `tenant_threat_exceptions`

テナントの脅威の例外（名前の一覧）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`exception_id` | `uuid` | NOT NULL | 主キー |
| `name` | `text` | NOT NULL | |
| `reason` | `text` | NOT NULL | |
| `created_by` | `uuid` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | バンドルのコピーにも持ち、PoP が期限で外す（ADR-0036） |

### 2.6 `tenant_hash_allowlist`

誤検知の対処のハッシュの許可リスト。結果のキャッシュより先に見る。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`sha256` | | NOT NULL | 主キー |
| `reason` | `text` | NOT NULL | |
| `created_by` | `uuid` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | |

## 3. PoP の中

| もの | 置き場所 | 中身 | 消え方 |
| --- | --- | --- | --- |
| 分類のバンドル | サーバーごとに 1 つの写像（FST とパスの表） | 3,000 万の項目、1 つの名前・パスに 3 つまで | 全体は週 1、差分は 6 時間ごと |
| 脅威のバンドル | 同上 | 項目と期限（高速経路の既定 30 日） | 期限で外れる |
| マルウェアの検査結果のキャッシュ | `scan-broker` のメモリ | `(tenant_id, sha256)` → 判定。テナントをまたいで使わない（ADR-0042、[ADR-0009](../../decisions/0009-inspection-engines-boundary.md) の注記） | LRU と期限 |
| 検査を待つ本文 | `inline-proxy` のメモリ | 100 MiB まで（超えたら `malware.on_oversize`） | 判定の後 |

- イベント `malware_alert` の列（SHA-256、実際の形式、判定、エンジン、`degraded`、`inspection_skipped` の理由）は [event-logs-and-siem.md](event-logs-and-siem.md) の 2.1 節。
