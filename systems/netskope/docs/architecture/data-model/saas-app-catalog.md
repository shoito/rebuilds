# Data model: SaaS のアプリの目録

アプリ、属性、署名、目録のバージョン、インスタンス、テナントの制限の見出し、アプリの印、当たらない率。振る舞いは [saas-app-catalog-and-inline-casb.md](../saas-app-catalog-and-inline-casb.md)。方針は [ADR-0010](../../decisions/0010-saas-app-and-activity-identification.md)・[ADR-0044](../../decisions/0044-app-risk-score-formula.md)・[ADR-0045](../../decisions/0045-app-signature-format-and-header-stage.md)・[ADR-0046](../../decisions/0046-instance-classification-and-tenant-restriction-headers.md)・[ADR-0047](../../decisions/0047-catalog-release-shadow-and-miss-rate.md)。

- 共通の表（`apps`、`app_attributes`、`app_signatures`、`catalog_versions`）は `catalog-service` だけが書く。公開は本システムの 2 人の承認で、共通のバンドル `catalog`（[policy-and-bundles.md](policy-and-bundles.md) の 2.4 節）になる。本家の目録・点数・署名のデータを使わない。
- テナントの表（`tenant_instances`、`tenant_restriction_settings`、`tenant_app_tags`）は `admin-api` が書く。前の 2 つは `compiled` でポリシーのバージョンの `content.objects` に写す（[ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）。

## 1. ER 図

```mermaid
erDiagram
    apps ||--o{ app_attributes : "nine attributes"
    apps ||--o{ app_signatures : "per catalog version"
    catalog_versions ||--o{ app_signatures : "contains"
    catalog_versions ||--o| shared_bundles : "published as catalog"
    apps ||--o{ tenant_instances : "registered"
    apps ||--o{ tenant_restriction_settings : "header values"
    apps ||--o{ tenant_app_tags : "sanctioned or not"
    apps ||--o{ app_miss_rate_hourly : "unknown activity rate"
    url_categories ||--o{ apps : "category_id"

    apps {
        text app_id PK
        text name
        text category_id
        bool deprecated
        text replaced_by
    }
    app_attributes {
        text app_id PK
        text attribute PK
        text value
        date checked_on
    }
    app_signatures {
        text app_id PK
        int catalog_version PK
        jsonb signature
    }
    catalog_versions {
        int catalog_version PK
        text state
        bytea bundle_id
    }
    tenant_instances {
        uuid tenant_id PK
        text app_id PK
        text instance_id PK
    }
    tenant_restriction_settings {
        uuid tenant_id PK
        text app_id PK
        text header_name PK
    }
    tenant_app_tags {
        uuid tenant_id PK
        text app_id PK
        text tag
    }
    app_miss_rate_hourly {
        text app_id PK
        timestamptz hour PK
        text pop_id PK
    }
    shared_bundles {
        bytea bundle_id PK
    }
    url_categories {
        text category_id PK
    }
```

## 2. 表

### 2.1 `apps`

アプリ。区分 U。S1 数千行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `text` | NOT NULL | 主キー。`app.<slug>`（N13） |
| `name` | `text` | NOT NULL | |
| `vendor` | `text` | NOT NULL | 提供者の会社 |
| `category_id` | `text` | NOT NULL | → `url_categories` |
| `domains` | `text[]` | NOT NULL | |
| `deprecated` | `boolean` | NOT NULL | |
| `replaced_by` | `text` | NULL | 写し先の `app_id` |
| `score` | `integer` | NOT NULL | 属性の点の和（0〜100。ADR-0044）。重みを変えたら全行を計算し直す |

### 2.2 `app_attributes`

9 つの公開の属性の値。区分 U。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id`・`attribute` | `text` | NOT NULL | 主キー |
| `value` | `text` | NOT NULL | `met`・`not_met`・`unverified`（`unverified` は 0 点） |
| `source_url` | `text` | NULL | |
| `checked_on` | `date` | NULL | 365 日を過ぎたら `unverified` に戻す |
| `checked_by` | `text` | NULL | 目録の担当（エージェントの草案は承認の前に入れない） |

### 2.3 `app_signatures`

署名（宣言の表。操作とインスタンスは URL と見出しだけで決める。ADR-0045）。区分 U。要求の例は S3。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id`・`catalog_version` | | NOT NULL | 主キー |
| `signature` | `jsonb` | NOT NULL | |
| `sample_refs` | `text[]` | NOT NULL | 記録した要求の例（`saas-sim` と合成のアカウントから） |

### 2.4 `catalog_versions`

目録のバージョン（下書き → 回帰の済み → 影の評価中 → 承認済み → 公開済み → 置き換え済み）。区分 U。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `catalog_version` | `integer` | NOT NULL | 主キー |
| `state` | `text` | NOT NULL | `draft`・`regressed`・`shadowing`・`approved`・`published`・`superseded` |
| `shadow_diff_count` | `integer` | NULL | 変えていないアプリの結果の違い（0 でなければ承認に進めない） |
| `shadow_started_at` | `timestamptz` | NULL | 最低 1 時間 |
| `approved_by` | `text[]` | NULL | 2 人 |
| `published_at` | `timestamptz` | NULL | |
| `bundle_id` | `bytea` | NULL | → `shared_bundles` |

### 2.5 `tenant_instances`

テナントが登録した会社のインスタンス。区分 C。1 テナント 1,000 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`app_id`・`instance_id` | | NOT NULL | 主キー |
| `name` | `text` | NULL | |
| `registered_by` | `uuid` | NOT NULL | |
| `updated_at` | `timestamptz` | NOT NULL | |

### 2.6 `tenant_restriction_settings`

テナントの制限の見出しの値。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`app_id`・`header_name` | `text` | NOT NULL | 主キー。見出しの名前は提供者の仕様のまま |
| `value` | `text` | NOT NULL | |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.7 `tenant_app_tags`

アプリの印（承認した・承認しない）。区分 C。規則の条件にはならず、管理の画面と既定の雛形で使う。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`app_id` | | NOT NULL | 主キー |
| `tag` | `text` | NOT NULL | `sanctioned`・`unsanctioned` |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.8 `app_miss_rate_hourly`

アプリごとの当たらない率（ADR-0047）。テナントの ID と要求の中身を持たない。区分 M。S1 数千アプリ × 24 × 2 PoP ≒ 1 日 20 万行、月ごとの分割、5 週で消す（4 週の中央値に使う）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id`・`hour`・`pop_id` | | NOT NULL | 主キー |
| `requests` | `bigint` | NOT NULL | |
| `unknown_activity` | `bigint` | NOT NULL | |

- テナントをまたぐ集計が使えるかは法務の L3 の確認待ち（`legal.cross_tenant_data_use`）。結論まで、テナントごとに数える設定も持つ（[../data-model.md](../data-model.md) の 9 節）。

## 3. PoP の中

| もの | 置き場所 | 中身 |
| --- | --- | --- |
| 目録のバンドル | 機械のディスクと、全プロセスが共有するメモリの写像 | アプリ、署名、点数、`t_canary`・`t_all`。`t_all` まで前のバンドルも |
| 互換のための復号しない一覧 | 共通のバンドル `trust` | 名前、理由のコード、再現の記録の ID、追加した spec |
