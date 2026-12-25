# Data model: 署名の境界

`signing-prod` のアカウントの**別の Aurora** にある表。`prod` からは、1 つの API で署名を依頼することしかできない。振る舞いは [security.md](../security.md) の 6〜8 節、[infrastructure.md](../infrastructure.md) の 5.2 節、[response-and-isolation.md](../response-and-isolation.md) の 5・6 節。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- 列の表では、`tenant_id uuid NOT NULL` を省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    signer_tenant_policy ||--o{ signer_device_registry : "owns"
    signer_tenant_policy ||--o{ signer_approver_credentials : "trusts"
    signer_device_registry ||--o| signer_isolation_desired : "desired"
    signer_device_registry ||--o{ signer_limit_ledger : "counted"
    signer_device_registry ||--o{ release_code_issues : "released by"
    signing_keys ||--o{ signing_records : "signs"
    trust_lists }o--o{ signing_keys : "lists"
    signing_generations ||--o{ signing_sequences : "restarts"
    signing_sequences ||--o{ signing_records : "numbers"
    release_evidence ||--o| signing_records : "justifies"

    signer_tenant_policy {
        uuid tenant_id PK
        integer contracted_devices
        timestamptz detect_only_until
        timestamptz updated_at
    }
    signer_device_registry {
        uuid tenant_id PK
        uuid device_id PK
        text state
        uuid device_group_id
        boolean is_critical
    }
    signer_approver_credentials {
        uuid tenant_id PK
        bytea credential_id PK
        uuid admin_id
        text_array roles
        timestamptz usable_from
        timestamptz revoked_at
    }
    signer_isolation_desired {
        uuid tenant_id PK
        uuid device_id PK
        text desired
        bigint isolation_gen
        timestamptz last_human_release_at
    }
    signer_limit_ledger {
        uuid tenant_id PK
        uuid ledger_id PK
        timestamptz counted_at PK
        uuid device_id
        text kind
        text approval_mode
        uuid request_id
    }
    release_code_issues {
        uuid tenant_id PK
        uuid code_id PK
        uuid device_id
        bigint isolation_gen
        timestamptz used_at
    }
    signing_keys {
        text key_id PK
        text key_purpose
        integer key_order
        text state
    }
    signing_records {
        uuid signing_id PK
        text key_id
        text kind
        bigint seq_no
        bytea content_hash
    }
    trust_lists {
        smallint root_rank PK
        bigint list_version PK
        bytea content_hash
        timestamptz signed_at
    }
    signing_generations {
        integer seq_gen PK
        text region
        timestamptz started_at
    }
    signing_sequences {
        text scope_kind PK
        text scope_id PK
        integer seq_gen PK
        bigint last_seq_no
    }
    release_evidence {
        uuid release_id PK
        text source_commit
        bytea build_hash_a
        bytea build_hash_b
    }
```

## 2. 表

### 2.1 `signer_limit_ledger`

台数の台帳（[ADR-0046](../../decisions/0046-blast-limit-ledger-in-command-signer.md)）。テナントのロックを取り、ウィンドウの中の `device_id` を重ねずに数え、書いて、確定してから署名する。署名に失敗しても消さない。

主キーは `(tenant_id, ledger_id, counted_at)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ledger_id` | `uuid` | — | 主キー |
| `device_id`・`kind` | `uuid`・`text` | — | 端末と命令の種類 |
| `approval_mode` | `text` | — | `auto`・`single`・`dual` |
| `counted_at`・`request_id` | `timestamptz`・`uuid` | — | 時刻と依頼 |

### 2.2 `signer_isolation_desired`

隔離の**あるべき状態の正本**（[ADR-0047](../../decisions/0047-isolation-as-desired-state-with-generation.md)）。

主キーは `(tenant_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `desired`・`isolation_gen` | `text`・`bigint` | — | `isolated`・`normal` と世代 |
| `approved_until` | `timestamptz` | 可 | 72 時間の終わり |
| `last_human_release_at` | `timestamptz` | 可 | 24 時間は自動で隔離しない（I08） |

### 2.3 `signer_tenant_policy`

判断に使うテナントの設定のコピー。

主キーは `(tenant_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `contracted_devices` | `integer` | — | 契約の台数（N の上の値） |
| `auto_isolation_group_ids` | `uuid[]` | — | 自動隔離を有効にした組 |
| `detect_only_until`・`updated_at` | `timestamptz` | 前だけ可 | 見つけるだけの期間、コピーした時刻（15 分より古ければ拒否する） |

### 2.4 `signer_device_registry`

端末がそのテナントのものかを、境界が自分で見るためのコピー。

主キーは `(tenant_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `state`・`device_group_id` | `text`・`uuid` | — | 端末の状態と端末グループ |
| `is_critical` | `boolean` | — | 重要な端末 |
| `seal_public_key` | `bytea` | — | 解除コードのもとをラップする鍵 |
| `predecessor_device_id` | `uuid` | 可 | 入れ直す前の端末。隔離の引き継ぎの根拠 |
| `last_connected_on` | `date` | 可 | N を数える時の「過去 30 日」 |

### 2.5 `signer_approver_credentials`

承認の応答を確認するための公開鍵と役割のコピー。

主キーは `(tenant_id, credential_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `credential_id` | `bytea` | — | 主キー |
| `admin_id`・`roles` | `uuid`・`text[]` | — | 人と、その役割 |
| `public_key` | `bytea` | — | 公開鍵 |
| `usable_from`・`revoked_at` | `timestamptz` | 後だけ可 | 24 時間の待ちと停止 |

### 2.6 `release_code_issues`

解除コードを出した記録。**コードそのものは残さない。**

主キーは `(tenant_id, code_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `code_id` | `uuid` | — | 主キー |
| `device_id`・`isolation_gen` | `uuid`・`bigint` | — | 端末と世代 |
| `approval_ref`・`issued_at` | `text`・`timestamptz` | — | 承認の記録と時刻 |
| `used_at` | `timestamptz` | 可 | 端末が使ったと通知した時刻 |

### 2.7 `signing_keys`

署名鍵の台帳。鍵の中身は KMS にあり、取り出せない。

主キーは `(key_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key_id` | `text` | — | 主キー |
| `key_purpose`・`key_order` | `text`・`integer` | — | 用途（規則、センサーのマニフェスト、命令）と順番 |
| `state` | `text` | — | `standby`・`active`・`retiring`・`revoked` |
| `kms_key_ref` | `text` | — | 東京と大阪の鍵の参照 |

### 2.8 `trust_lists`

ルート鍵で署名した、信じてよい鍵の一覧。

主キーは `(root_rank, list_version)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `root_rank`・`list_version` | `smallint`・`bigint` | — | 順番はこの組で比べる |
| `content_hash`・`signed_at` | `bytea`・`timestamptz` | — | コンテンツハッシュと時刻 |
| `keys` | `jsonb` | — | 鍵ごとの用途、順番、状態 |

### 2.9 `signing_records`

署名の 1 回ごとの記録。承認の記録と、毎日照合する。

主キーは `(signing_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `signing_id` | `uuid` | — | 主キー |
| `key_id`・`kind` | `text` | — | 鍵と、署名したものの種類 |
| `scope_kind`・`scope_id` | `text` | — | 番号の数え方（`signing_sequences` と同じ） |
| `key_order`・`seq_gen`・`seq_no` | `integer`・`integer`・`bigint` | — | 順番の組 |
| `min_contract` | `integer` | — | バンドルの契約の下限。1 つの公開に、同じ番号のバンドルが契約の数だけあるので、一意制約に入れる。バンドル以外は 0 |
| `tenant_id` | `uuid` | 可 | 命令とテナントの設定だけ |
| `content_hash`・`approval_refs` | `bytea`・`jsonb` | — | コンテンツハッシュと、確認した承認の応答 |
| `archived_at` | `timestamptz` | 可 | 写せた時刻。1 時間を超えたら署名を止める |

### 2.10 `release_evidence`

センサーのリリースの証拠（DT-DEL-001、DT-SEC-003）。2 つのビルドは、ここへ直接出す。

主キーは `(release_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | — | 主キー |
| `source_commit` | `text` | — | 元のコミット |
| `build_hash_a`・`build_hash_b` | `bytea` | — | 署名前の全ファイルのハッシュ |
| `provenance_refs`・`sbom_hash` | `jsonb`・`bytea` | — | 2 つの来歴と、依存関係の一覧 |
| `check_results` | `jsonb` | — | DT-DEL-001 の 4・5・6 行目の結果 |
| `approval_refs` | `jsonb` | — | 作成者でない 2 人の応答 |

### 2.11 `signing_generations`

署名の世代（[ADR-0070](../../decisions/0070-osaka-standby-with-signing-generation.md)）。

主キーは `(seq_gen)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `seq_gen` | `integer` | — | 主キー |
| `region`・`started_at` | `text`・`timestamptz` | — | リージョンと始まり |
| `approved_by`・`ledger_ref` | `text[]`・`text` | — | 2 人と、紙の台帳の番号 |

### 2.12 `signing_sequences`

番号の正本。

主キーは `(scope_kind, scope_id, seq_gen)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `seq_gen` | `integer` | — | 主キー |
| `scope_kind` | `text` | — | `command`（端末）・`content`（`hash`・`behavior`・`exclusion`）・`tenant_config`（テナント）・`sensor_manifest`（OS） |
| `scope_id` | `text` | — | 数える単位の ID |
| `last_seq_no` | `bigint` | — | 最後に使った番号。世代が変われば 1 から |
