# Data model: TLS と鍵

テナントの CA、テナントが信じる CA、テナントの鍵、PoP の HSM でラップした鍵、鍵の台帳、HSM の記録の照合。HSM とリーフ証明書のキャッシュ。振る舞いは [tls-interception.md](../tls-interception.md)、[tenant-isolation.md](../tenant-isolation.md)、[security.md](../security.md) の 8 節。方針は [ADR-0005](../../decisions/0005-tls-interception-and-tenant-ca.md)・[ADR-0028](../../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)・[ADR-0029](../../decisions/0029-leaf-certificate-cache-and-premint.md)・[ADR-0030](../../decisions/0030-upstream-trust-store-and-revocation.md)・[ADR-0049](../../decisions/0049-edm-and-fingerprint-index.md)・[ADR-0062](../../decisions/0062-pop-tenant-data-keys-dual-wrap.md)・[ADR-0070](../../decisions/0070-key-inventory-and-rotation.md)。

- `tenant_cas`・`tenant_trusted_cas` は `admin-api` と `tls-ca-service`（`policy-service` の一部）が書く。HSM の操作はセキュリティと Ops の 2 人の役割で行い、結果の鍵のラベルだけを表に書く。
- テナントの鍵の値は表に置かない。KMS でラップした値と、PoP の HSM でラップした値だけ。
- 復号しないテナントの指定は表でなく、ポリシーのバージョンの `settings.tls_bypass`（旧 `tenant_tls_bypass`。N8）。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--o{ tenant_cas : "generations"
    tenants ||--o{ tenant_trusted_cas : "trusts"
    tenant_cas ||--o{ tenant_ca_suspicions : "stopped by"
    tenants ||--o{ tenant_keys : "key_kind and generation"
    tenant_keys ||--o{ pop_wrapped_keys : "rewrapped per PoP HSM"
    pops ||--o{ pop_wrapped_keys : "HSM wrap key"
    pops ||--o{ hsm_reconciliations : "daily"
    key_inventory ||--o{ tenant_cas : "row 1 and 2"
    key_inventory ||--o{ tenant_keys : "row 8 to 10"

    tenant_cas {
        uuid tenant_id PK
        int generation PK
        text method
        text state
        text hsm_key_label UK
    }
    tenant_ca_suspicions {
        uuid tenant_id PK
        uuid suspicion_id PK
        int generation FK
        timestamptz cleared_at
    }
    tenant_trusted_cas {
        uuid tenant_id PK
        uuid trusted_ca_id PK
    }
    tenant_keys {
        uuid tenant_id PK
        text key_kind PK
        int generation PK
        bytea wrapped_by_kms
    }
    pop_wrapped_keys {
        uuid tenant_id PK
        text key_kind PK
        int generation PK
        text pop_id PK
    }
    key_inventory {
        uuid key_row_id PK
        int key_no
        text location
        text state
    }
    hsm_reconciliations {
        text pop_id PK
        date day PK
        uuid tenant_id PK
        bigint mismatch
    }
    pops {
        text pop_id PK
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `tenant_cas`

テナントの発行 CA の世代（DT-TLS-004）。区分 C（鍵は HSM）。1 テナント 1〜3 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`generation` と） |
| `generation` | `integer` | NOT NULL | |
| `method` | `text` | NOT NULL | `brand_root`・`csr` |
| `state` | `text` | NOT NULL | `requested`・`key_ready`・`awaiting_signature`・`distributing`・`active`・`rotating`・`retired`。漏れの疑いで止めているかは、2.7 節の行で持つ |
| `hsm_key_label` | `text` | NULL | `key_ready` 以降 NOT NULL。全体で一意。`CHECK (hsm_key_label LIKE 'tca-' \|\| tenant_id \|\| '-g' \|\| generation)`（I10） |
| `csr_pem`・`cert_pem`・`chain_pem` | `text` | NULL | |
| `not_after` | `timestamptz` | NULL | 本システムのルートの方式は 2 年。期限の 90 日前に次の世代を始める |
| `approved_by` | `text[]` | NULL | 鍵の作成など、2 人の承認が必要な操作の人 |
| `state_changed_at` | `timestamptz` | NOT NULL | |

- 部分一意：`(tenant_id) WHERE state IN ('active','rotating')`。`rotating` の間、新しい世代は `distributing`。

### 2.2 `tenant_trusted_cas`

テナントが追加した送信先の信頼の CA（社内の PKI など）。区分 C。テナントのバンドルに入る。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`trusted_ca_id` | `uuid` | NOT NULL | 主キー |
| `cert_pem` | `text` | NOT NULL | |
| `crl_url` | `text` | NULL | |
| `added_by`・`added_at` | | NOT NULL | |

- 規則から参照される部品ではないが、テナントのバンドルの信頼リストの部分として、`compiled` で `content.objects` にコピーする（[ADR-0036](../../decisions/0036-policy-version-content-snapshots-referenced-objects.md) と同じ扱い）。

### 2.3 `tenant_keys`

テナントごとの対称鍵（コントロールプレーンの KMS でラップする）。tenant-isolation の `tenant_data_keys` と dlp の `tenant_edm_keys` を合わせた（N10）。区分 S。1 テナント 4〜8 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー（`key_kind`、`generation` と） |
| `key_kind` | `text` | NOT NULL | `data`（DLP の索引とコピーの暗号化。台帳の行 10）・`edm_hmac`（完全一致の索引と値の除外の HMAC。行 16。ADR-0049）・`log_hmac`（マスキングの `hmac`。行 9）・`proxy_cookie`（明示型プロキシの Cookie。行 8） |
| `generation` | `integer` | NOT NULL | |
| `wrapped_by_kms` | `bytea` | NOT NULL | |
| `kms_key_arn` | `text` | NOT NULL | テナントごとの KMS の鍵 |
| `state` | `text` | NOT NULL | `active`・`retiring`・`retired` |
| `created_at` | `timestamptz` | NOT NULL | |
| `retired_at` | `timestamptz` | NULL | `data` は 1 年で交換、`edm_hmac`・`log_hmac` は既定で交換しない、`proxy_cookie` は 90 日 |

### 2.4 `pop_wrapped_keys`

PoP の HSM のラップ用公開鍵でラップし直したテナントの鍵（ADR-0062）。バンドルと一緒に配る。区分 S。S1 30 テナント × 4 種類 × 2 PoP ≒ 240 行（世代の重ねで約 2 倍）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`key_kind`・`generation`・`pop_id` | | NOT NULL | 主キー。`(tenant_id, key_kind, generation)` → `tenant_keys` |
| `wrapped_by_pop_hsm` | `bytea` | NOT NULL | |
| `pop_hsm_key_label` | `text` | NOT NULL | PoP のラップ用の鍵。交換・停止で再ラップする |
| `created_at` | `timestamptz` | NOT NULL | |

- 決定（2026-12-23）：4 種類の `key_kind` をすべてこの形で配る。鍵の扱いの検証（ADR-0062 の注記の点）が済むまで、本番の鍵を作らない（DOC-053。[../data-model.md](../data-model.md) の 10 節の G2）。

### 2.5 `key_inventory`

鍵の台帳の実際の鍵（[security.md](../security.md) の 8 節の行ごとに、鍵の実体の行）。区分 A。S1 約 300 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key_row_id` | `uuid` | NOT NULL | 主キー |
| `key_no` | `integer` | NOT NULL | 台帳の行（1〜17） |
| `key_id` | `text` | NOT NULL | KMS の ARN、HSM のラベルなど。一意 |
| `location` | `text` | NOT NULL | `hsm`・`kms`・`tpm`・`memory` |
| `account` | `text` | NULL | AWS のアカウント、PoP |
| `tenant_id` | `uuid` | NULL | テナントごとの鍵 |
| `allowed_role` | `text` | NOT NULL | 使える者は 1 つ（ADR-0070） |
| `state` | `text` | NOT NULL | `pending`・`active`・`retiring`・`retired`・`suspended` |
| `not_after` | `timestamptz` | NULL | |
| `rotated_from` | `uuid` | NULL | → `key_inventory` |

### 2.6 `hsm_reconciliations`

HSM の記録と `pop-keyservice` の記録の毎日の照合。区分 A。S1 2 PoP × 30 テナント × 365 日 ≒ 2.2 万行/年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `pop_id`・`day`・`tenant_id` | | NOT NULL | 主キー |
| `hsm_sign_count` | `bigint` | NOT NULL | |
| `keyservice_sign_count` | `bigint` | NOT NULL | |
| `export_attempts` | `integer` | NOT NULL | 取り出しの試み（0 でなければ SEV。NFR-008） |
| `mismatch` | `bigint` | NOT NULL | |

### 2.7 `tenant_ca_suspicions`

CA の鍵の漏れの疑い。**事件 1 つに 1 行**で、晴れていない行が 1 つでもある世代の鍵は使えない（[tls-interception.md](../tls-interception.md) の 4.2 節）。区分 C。S1 で 年に数件（見込み）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`suspicion_id` | `uuid` | NOT NULL | 主キー |
| `generation` | `integer` | NOT NULL | 疑いのある世代。`tenant_cas` への参照（`tenant_id` と） |
| `source_ref` | `text` | NOT NULL | 事件の番号 |
| `raised_by`・`raised_at` | | NOT NULL | 止めた 1 人と時刻 |
| `cleared_by` | `text[]` | NULL | 晴らした 2 人 |
| `cleared_at` | `timestamptz` | NULL | |

- 索引：`(tenant_id, generation) WHERE cleared_at IS NULL`。一意にしない。
- 晴れていない行は消さない。晴れた行は、その世代の行と同じ期間残す。

## 3. PoP の中

| もの | 置き場所 | 中身 | 消え方 |
| --- | --- | --- | --- |
| テナントの発行 CA の鍵 | PoP の HSM（各 PoP 2 台、4 台にコピーする） | ラベル `tca-<tenant_id>-g<世代>`、取り出せない・署名だけ | 世代の `retired` の後、調査を終えて廃棄（2 人） |
| PoP のラップ用の鍵 | 同上 | PoP ごと、HSM の中で作る。取り出せない・ラップ済みの鍵を開けるだけ（DOC-053） | 交換・停止。サーバーの隔離で利用者の一覧から外す（[ADR-0068](../../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| リーフ証明書の 1 段目 | `inline-proxy` のメモリ | `(tenant_id, SAN の組のハッシュ)`、テナントごとに 2 万件の LRU | 7 日か送信先の期限の早い方 |
| リーフ証明書の 2 段目 | `pop-keyservice` のメモリ（`key-node`） | 同上、テナントごとに 10 万件。期限の 1 日前に作り直す | 同上 |
| 事前に作る名前の回数 | `pop-keyservice` のメモリと、テナントの `data` の鍵で暗号化したディスク | テナントごとの前日の名前の回数。上位 5,000 を毎日 05 時に作り直す | 毎日置き換え。PoP の外に送らない（ADR-0029） |
| テナントの鍵（開けた後） | `pop-keyservice`・`inline-proxy`・`log-spool` のメモリ | `TenantMap` | 再起動で消える。起動時に `pop_wrapped_keys` を HSM で開ける |
| 送信先の信頼リスト | 共通バンドル `trust` とテナントのバンドル | ルートの一覧、失効の集合（発行者、番号）、ECH の外側の名前、互換性のための復号しない一覧 | バンドルの入れ替え |
