# Data model: 配布とリリース

PoP のリリース、段階の進捗、契約のバージョン。振る舞いは [delivery.md](../delivery.md)。方針は [ADR-0077](../../decisions/0077-pop-release-image-rings-and-auto-rollback.md)・[ADR-0078](../../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)。

- どの表も Aurora の運用の表で、リリースのツールと `pop-control` が書く。サーバーの A と B の区画は [pop-and-network.md](pop-and-network.md) の `pop_machines`（delivery の `machine_images` を合わせた。N4）。共通バンドルは [policy-and-bundles.md](policy-and-bundles.md) の `shared_bundles`。クライアントのリリースは [client-and-steering.md](client-and-steering.md) の `client_releases`。

## 1. ER 図

```mermaid
erDiagram
    pop_releases ||--o{ pop_rollouts : "rolled out"
    pops ||--o{ pop_rollouts : "per PoP and ring"
    pop_releases ||--o{ pop_machines : "slot a or b"
    contract_versions ||--o{ pop_releases : "accepted majors"

    pop_releases {
        text image_version PK
        text commit_sha
        text sbom_ref
    }
    pop_rollouts {
        uuid rollout_id PK
        text image_version
        text pop_id
        text ring
        text verdict
    }
    contract_versions {
        text contract PK
        int producer_major
        int oldest_consumer_major
    }
    pops {
        text pop_id PK
    }
    pop_machines {
        text machine_id PK
    }
```

## 2. 表

### 2.1 `pop_releases`

PoP のイメージ（OS、5 つの Rust のサービス、`scan-broker` と SDK、`pop-otel`、サーバーの設定）。本体は成果物の保管。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `image_version` | `text` | NOT NULL | 主キー（`pop-2027.03.2` の形） |
| `commit_sha` | `text` | NOT NULL | |
| `signature_ref` | `text` | NOT NULL | コードの署名鍵の署名 |
| `sbom_ref` | `text` | NOT NULL | |
| `accepted_majors` | `jsonb` | NOT NULL | 契約ごとに受けるメジャー（N と N−1） |
| `built_at` | `timestamptz` | NOT NULL | |

### 2.2 `pop_rollouts`

段（R0〜R4）とサーバーの組ごとの進捗。区分 A。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | NOT NULL | 主キー |
| `image_version` | `text` | NOT NULL | |
| `pop_id` | `text` | NOT NULL | |
| `ring` | `text` | NOT NULL | `R0`〜`R4` |
| `machine_ids` | `text[]` | NOT NULL | R3 は 25% ずつ |
| `started_at`・`ended_at` | `timestamptz` | | 入れ替えの操作は平日 20〜23 時 |
| `verdict` | `text` | NULL | `passed`・`rolled_back`（自動ロールバックの条件。ADR-0077） |
| `rollback_reason` | `text` | NULL | |
| `approved_by` | `text` | NULL | |

### 2.3 `contract_versions`

契約ごとの作り手のメジャーと、動いている最も古い受け手（ADR-0078）。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `contract` | `text` | NOT NULL | 主キー。`policy_bundle`・`shared_bundle`・`event`・`stream`・`siem_export` |
| `producer_major` | `integer` | NOT NULL | 作り手が今作るメジャー |
| `oldest_consumer_major` | `integer` | NOT NULL | `pop_bundle_status.format_major` の最小から更新する |
| `updated_at` | `timestamptz` | NOT NULL | |

- `CHECK (producer_major - oldest_consumer_major <= 1)`：N−2 の受け手が残る間は作り手のメジャーを上げない。
