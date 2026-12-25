# Data model: PoP とネットワーク

PoP、サーバー、送信元 IP、IP の変更の通知、BGP の変更、送信先の禁止の範囲。振る舞いは [pop-and-network.md](../pop-and-network.md)、[security.md](../security.md) の 9 節と ADR-0068 のサーバーの保護、[delivery.md](../delivery.md) の A と B の区画。方針は [ADR-0019](../../decisions/0019-pop-node-layout-and-ecmp-drain.md)・[ADR-0021](../../decisions/0021-egress-ip-pools-and-stickiness.md)・[ADR-0022](../../decisions/0022-transit-peering-and-ddos-defense.md)・[ADR-0068](../../decisions/0068-pop-hardware-protection-and-operator-access.md)・[ADR-0069](../../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)・[ADR-0077](../../decisions/0077-pop-release-image-rings-and-auto-rollback.md)。

- どの表も Aurora の運用の表。`pop-agent` の報告を `pop-control`（`policy-service` の一部）が書き、BGP と IP の変更は運用画面（2 人の承認）が書く。
- サーバーは `pop_machines` の 1 つの表（pop-and-network の `pop_nodes`、security の `pop_machines`、delivery の `machine_images` を合わせた。N4）。

## 1. ER 図

```mermaid
erDiagram
    pops ||--o{ pop_machines : "racks"
    pops ||--o{ egress_ip_pools : "owns"
    tenants ||--o{ egress_ip_pools : "dedicated"
    tenants ||--o{ egress_ip_notices : "notified 30 days before"
    pops ||--o{ bgp_changes : "changed"
    pop_releases ||--o{ pop_machines : "slot images"
    egress_deny_ranges }o--|| shared_bundles : "egress_deny"

    pops {
        text pop_id PK
        cidr ingress_prefix
        text state
    }
    pop_machines {
        text machine_id PK
        text pop_id
        text role
        text serving_state
        text lifecycle_state
        text active_slot
    }
    egress_ip_pools {
        inet ip PK
        text pop_id
        text kind
        uuid tenant_id
    }
    egress_ip_notices {
        uuid tenant_id PK
        uuid notice_id PK
        timestamptz effective_at
    }
    bgp_changes {
        uuid change_id PK
        bool roa_checked
        timestamptz applied_at
    }
    egress_deny_ranges {
        int list_version PK
        cidr cidr PK
        text reason
    }
    pop_releases {
        text image_version PK
    }
    shared_bundles {
        bytea bundle_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `pops`

PoP。区分 M。S1 2 行（`tokyo`・`osaka`）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `pop_id` | `text` | NOT NULL | 主キー |
| `ingress_prefix` | `cidr` | NOT NULL | |
| `hsm_wrap_key_label` | `text` | NOT NULL | PoP のラップ用の鍵（[tls-and-keys.md](tls-and-keys.md) の 2.4 節） |
| `state` | `text` | NOT NULL | `ok`・`degraded`・`draining`・`down` |
| `updated_at` | `timestamptz` | NOT NULL | |

### 2.2 `pop_machines`

PoP のサーバー（`pop-node` と `key-node`）。区分 M。S1 24 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `machine_id` | `text` | NOT NULL | 主キー。`<pop>-n<2 桁>`・`<pop>-k<2 桁>` |
| `pop_id` | `text` | NOT NULL | |
| `role` | `text` | NOT NULL | `pop_node`・`key_node` |
| `serving_state` | `text` | NOT NULL | DT-POP-002：`serving`・`draining`・`shedding`・`withdrawn`・`down`（`pop-agent` の報告） |
| `lifecycle_state` | `text` | NOT NULL | `active`・`quarantined`・`retired`（ADR-0068。security の `state` の `draining` は `serving_state` の値） |
| `egress_port_slot` | `integer` | NULL | `pop_node` だけ。送信のポートの範囲の番号 *i*（1024〜65535 を台数で分ける。台数が変われば drain の後に再配布する） |
| `tpm_ek_hash` | `bytea` | NOT NULL | |
| `measured_boot_baseline` | `bytea` | NOT NULL | ネットワーク越しの解錠の確認 |
| `unlock_enabled` | `boolean` | NOT NULL | 隔離・登録の消しで false |
| `slot_a_image`・`slot_b_image` | `text` | NULL | → `pop_releases` |
| `active_slot` | `text` | NOT NULL | `a`・`b`（ロールバックは前の区画で起動し直す） |
| `dedicated_tenant_id` | `uuid` | NULL | S2 の大きなテナントの専用の組 |
| `updated_at` | `timestamptz` | NOT NULL | |

- 一意：`(pop_id, egress_port_slot) WHERE role = 'pop_node' AND lifecycle_state = 'active'`。

### 2.3 `egress_ip_pools`

送信元 IP（共用の /26 と専用の各 PoP 2 つ）。区分 M。S1 2 × 64 ＋ 専用。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ip` | `inet` | NOT NULL | 主キー（専用の IP を 2 つのテナントに使えない。I9） |
| `pop_id` | `text` | NOT NULL | |
| `kind` | `text` | NOT NULL | `shared`・`dedicated` |
| `tenant_id` | `uuid` | NULL | `CHECK ((kind = 'dedicated') = (tenant_id IS NOT NULL))` |
| `per_destination_limit` | `integer` | NOT NULL | 既定 2 万 |

### 2.4 `egress_ip_notices`

送信元 IP の変更の通知（30 日前）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`notice_id` | `uuid` | NOT NULL | 主キー |
| `change` | `jsonb` | NOT NULL | 追加する・外す IP |
| `notified_at` | `timestamptz` | NOT NULL | |
| `effective_at` | `timestamptz` | NOT NULL | `CHECK (effective_at >= notified_at + 30 日)` |

### 2.5 `bgp_changes`

BGP の変更。区分 A。追記だけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | NOT NULL | 主キー |
| `pop_id` | `text` | NOT NULL | |
| `diff` | `text` | NOT NULL | 宣言の構成の差分 |
| `roa_checked` | `boolean` | NOT NULL | |
| `approved_by` | `text[]` | NOT NULL | 2 人 |
| `applied_at` | `timestamptz` | NULL | |

### 2.6 `egress_deny_ranges`

送信先の禁止の範囲（DT-SEC-001 の行 3）。共通バンドル `egress_deny` で配る。区分 M。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `list_version` | `integer` | NOT NULL | 主キー（`cidr` と）。security の `bundle_version` |
| `cidr` | `cidr` | NOT NULL | 管理ネットワーク、プライベート、リンクローカル、メタデータの範囲など |
| `reason` | `text` | NOT NULL | |

## 3. PoP の中

| もの | 置き場所 | 中身 |
| --- | --- | --- |
| サーバーの状態 | `pop-agent` のメモリ | DT-POP-002 の状態、健康の確認、BGP の広告 |
| ECMP の振り先 | 経路の機器 | 5 つの組のハッシュ（resilient hashing）、IP とポートの範囲の振り分け |
| `gslb` の健康 | 両方の PoP の `gslb` のメモリ | PoP の候補と重み |
