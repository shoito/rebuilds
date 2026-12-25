# Data model: ID と端末

利用者、グループ、所属、SCIM のトークン、ID の差分、無効化の保留、端末、端末証明書と発行 CA、登録コード、端末の状態の上書き、MDM の接続。振る舞いは [identity-and-provisioning.md](../identity-and-provisioning.md)、[steering-and-client.md](../steering-and-client.md) の 4.6 節。方針は [ADR-0012](../../decisions/0012-identity-federation-and-user-binding.md)・[ADR-0017](../../decisions/0017-device-posture-reporting-and-freshness.md)・[ADR-0053](../../decisions/0053-scim-intake-and-identity-delta.md)・[ADR-0054](../../decisions/0054-device-certificate-lifecycle.md)。

- どの表も Aurora にあり、`identity-sync` が書く。SCIM の変更は同じトランザクションで `outbox` に行を書き、`id-delta-builder` が ID の差分を作る（[../data-model.md](../data-model.md) の 5.2 節）。
- 氏名とメールアドレスは `users` にだけ置く。差分・証明書・イベントは `user_ref` と `device_id` だけ。

## 1. ER 図

```mermaid
erDiagram
    users ||--o{ group_members : "member of"
    groups ||--o{ group_members : "has"
    users ||--o{ devices : "enrolls"
    devices ||--o{ device_certificates : "renews"
    device_issuing_cas ||--o{ device_certificates : "issues"
    users ||--o{ enrollment_codes : "starts enrollment"
    devices ||--o{ device_posture_overrides : "unknown by MDM"
    mdm_connections ||--o{ device_posture_overrides : "found by"
    deprovision_holds }o--o{ users : "holds"
    identity_deltas }o--|| scim_tokens : "changes via"

    users {
        uuid tenant_id PK
        uuid user_ref PK
        text external_id UK
        text status
        timestamptz deleted_at
    }
    groups {
        uuid tenant_id PK
        uuid group_id PK
        int bundle_group_index UK
    }
    group_members {
        uuid tenant_id PK
        uuid group_id PK
        uuid user_ref PK
    }
    devices {
        uuid tenant_id PK
        uuid device_id PK
        uuid user_ref
        text state
        text key_protection
    }
    device_certificates {
        uuid tenant_id PK
        text serial PK
        uuid device_id
        timestamptz not_after
    }
    device_issuing_cas {
        uuid tenant_id PK
        uuid ca_id PK
        text state
    }
    enrollment_codes {
        uuid tenant_id PK
        bytea code_hash PK
    }
    device_posture_overrides {
        uuid tenant_id PK
        uuid device_id PK
        text attribute PK
    }
    mdm_connections {
        uuid tenant_id PK
        uuid connection_id PK
    }
    deprovision_holds {
        uuid tenant_id PK
        uuid hold_id PK
        text status
    }
    identity_deltas {
        uuid tenant_id PK
        bigint id_seq PK
        text kind
    }
    scim_tokens {
        uuid tenant_id PK
        uuid token_id PK
    }
```

- `identity_deltas }o--|| scim_tokens` は「SCIM の受け口の変更が差分になる」ことを示す論理の関係で、外部キーはない（差分は outbox の範囲を持つ）。

## 2. 表

### 2.1 `users`

社員。区分 P（`user_name`・`email`・`display_name`）と C。S1 5 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`user_ref` | `uuid` | NOT NULL | 主キー。`user_ref` は UUIDv7（仮の ID） |
| `external_id` | `text` | NOT NULL | SCIM の `externalId`。`(tenant_id, external_id)` で一意 |
| `user_name` | `text` | NULL | 列の暗号。削除から 30 日で NULL |
| `user_name_hmac` | `bytea` | NULL | SCIM の `userName` の完全一致の参照。`(tenant_id, user_name_hmac)` で一意 |
| `email`・`display_name` | `text` | NULL | 列の暗号。削除から 30 日で NULL |
| `status` | `text` | NOT NULL | `active`・`disabled`・`held` |
| `deleted_at` | `timestamptz` | NULL | SCIM の `DELETE` |
| `pii_purge_at` | `timestamptz` | NULL | `deleted_at + legal.deleted_user_pii_days`（30 日） |
| `updated_at` | `timestamptz` | NOT NULL | |

### 2.2 `groups`

組。区分 C。1 テナント 1 万まで（S1）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`group_id` | `uuid` | NOT NULL | 主キー |
| `external_id` | `text` | NOT NULL | `(tenant_id, external_id)` で一意 |
| `display_name` | `text` | NOT NULL | |
| `bundle_group_index` | `integer` | NOT NULL | バンドルと ID の差分のビット集合の組の番号。`(tenant_id, bundle_group_index)` で一意、再利用しない（I7。policy-model-and-engine の `tenant_group_numbers` を持たない。N6） |
| `deleted_at` | `timestamptz` | NULL | 番号を残すため行を残す |

### 2.3 `group_members`

所属（入れ子を展開した後）。区分 C。S1 約 100 万行（1 人 約 20 組と置いた）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`group_id`・`user_ref` | `uuid` | NOT NULL | 主キー。索引 `(tenant_id, user_ref)` |

### 2.4 `scim_tokens`

SCIM の受け口のトークン。区分 S（ハッシュだけ）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`token_id` | `uuid` | NOT NULL | 主キー |
| `token_hash` | `bytea` | NOT NULL | 全体で一意（受け口はハッシュからテナントを決める） |
| `created_by` | `uuid` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 作成から 1 年まで（[security.md](../security.md) の 8 節の行 12） |
| `revoked_at` | `timestamptz` | NULL | |

### 2.5 `identity_deltas`

署名した ID の差分と全体のコピーのカタログ。本体は S3。区分 C。1 テナント 1 日 数百〜数千行、7 日で消す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`id_seq` | | NOT NULL | 主キー。`id_seq` は境界の値のコピー |
| `kind` | `text` | NOT NULL | `delta`・`snapshot`（毎時） |
| `outbox_from`・`outbox_to` | `bigint` | NOT NULL | 作った outbox の範囲（境界が確認する） |
| `resumed_from` | `bigint` | NULL | 大阪へ切り替えた後の最初の `snapshot` だけ。コピーの最後の `id_seq`（ADR-0075） |
| `content_hash` | `bytea` | NOT NULL | |
| `priority` | `boolean` | NOT NULL | `disabled` を含む差分（すぐ通知する） |
| `size_bytes` | `bigint` | NOT NULL | |
| `signed_at` | `timestamptz` | NOT NULL | |

差分の中身：利用者ごとの状態（`active`・`disabled`）、グループのビット集合（`bundle_group_index`）、失効した `device_id` の一覧（証明書の `not_after` の 30 日後まで。I17）、端末の状態の上書き（`device_posture_overrides`。N14、[../data-model.md](../data-model.md) の 10 節の G1）。

### 2.6 `deprovision_holds`

多数の無効化の保留（DT-ID-001）。区分 C。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`hold_id` | `uuid` | NOT NULL | 主キー |
| `user_refs` | `uuid[]` | NOT NULL | 保留した利用者 |
| `window_start` | `timestamptz` | NOT NULL | 1 時間のウィンドウ |
| `threshold` | `integer` | NOT NULL | `min(有効な利用者 × 20%, 500)` |
| `status` | `text` | NOT NULL | `held`・`confirmed`・`cancelled`・`auto_applied`（24 時間） |
| `decided_by` | `uuid` | NULL | |
| `decided_at` | `timestamptz` | NULL | |

### 2.7 `devices`

登録した端末。identity-and-provisioning の表に steering-and-client の列を追加した（N2）。区分 C。S1 6 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`device_id` | `uuid` | NOT NULL | 主キー |
| `user_ref` | `uuid` | NOT NULL | 共用の端末は OS のログインの利用者ごとに別の行（ADR-0012） |
| `state` | `text` | NOT NULL | `enrolling`・`active`・`expired`・`revoked` |
| `key_protection` | `text` | NOT NULL | `tpm`・`secure_enclave`・`software` |
| `public_key_hash` | `bytea` | NOT NULL | 更新で鍵を替えない（ADR-0054） |
| `revoked_reason` | `text` | NULL | `user_disabled`・`device_deleted`・`key_compromise`・`reenrolled` |
| `client_version` | `text` | NULL | |
| `last_seen_at` | `timestamptz` | NULL | フローを開いた最後の時刻（`tunnel-gw` の報告を 5 分ごとにまとめる） |
| `last_pop_id` | `text` | NULL | |
| `posture_reported_at` | `timestamptz` | NULL | 最後の署名付きの報告 |
| `posture_mdm_checked_at` | `timestamptz` | NULL | 最後の MDM の照合 |
| `mdm_device_ref` | `text` | NULL | MDM の端末の ID |

### 2.8 `device_certificates`

端末証明書（7 日）。区分 C。S1 約 50 万行（6 万台 × 約 5 日ごとの更新、`not_after` から 30 日残す）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`serial` | | NOT NULL | 主キー |
| `device_id` | `uuid` | NOT NULL | 索引 `(tenant_id, device_id, not_after DESC)` |
| `issuer_ca_id` | `uuid` | NOT NULL | → `device_issuing_cas` |
| `not_before`・`not_after` | `timestamptz` | NOT NULL | `not_after <= not_before + 7 日 + 1 時間` |
| `issued_at` | `timestamptz` | NOT NULL | |

### 2.9 `device_issuing_cas`

テナントごとの端末の発行の中間 CA（`identity` の KMS）。区分 C（鍵は KMS）。全テナントの一覧は共通バンドル `device_cas` で `tunnel-gw` に配る。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`ca_id` | `uuid` | NOT NULL | 主キー |
| `kms_key_arn` | `text` | NOT NULL | |
| `cert_pem` | `text` | NOT NULL | |
| `state` | `text` | NOT NULL | `active`・`retiring`（7 日の重ね）・`retired` |
| `not_after` | `timestamptz` | NOT NULL | 1 年で交換 |

### 2.10 `enrollment_codes`

登録コード（1 回だけ、5 分）。区分 S（ハッシュだけ）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`code_hash` | | NOT NULL | 主キー |
| `user_ref` | `uuid` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 作成から 5 分 |
| `used_at` | `timestamptz` | NULL | |

### 2.11 `device_posture_overrides`

MDM の照合で食い違った端末の状態の項目（DT-STEER-003 の 5 行）。区分 C。ID の差分で配る。行の追加と削除は、同じトランザクションで `outbox` に `identity.` で始まるイベントを書く。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`device_id`・`attribute` | | NOT NULL | 主キー。`attribute` は `managed`・`os_patch_level`・`disk_encrypted`・`mdm_enrolled`・`client_version` |
| `value` | `text` | NOT NULL | `unknown` だけ |
| `reason` | `text` | NOT NULL | `mdm_mismatch` |
| `connection_id` | `uuid` | NOT NULL | → `mdm_connections` |
| `created_at` | `timestamptz` | NOT NULL | 次の照合で一致すれば行を消す |

### 2.12 `mdm_connections`

テナントがつないだ MDM の API（1 時間ごとの照合。ADR-0017）。区分 S（資格情報は `secret_ref`）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`connection_id` | `uuid` | NOT NULL | 主キー |
| `provider` | `text` | NOT NULL | MDM の種類 |
| `endpoint` | `text` | NOT NULL | |
| `secret_ref` | `text` | NOT NULL | |
| `state` | `text` | NOT NULL | `active`・`failing`・`disabled` |
| `last_synced_at` | `timestamptz` | NULL | |

## 3. PoP の中

| もの | 置き場所 | 中身 |
| --- | --- | --- |
| ID の層 | `inline-proxy`・`tunnel-gw` のメモリ。ディスクには、最後の全体のコピーと、その後に適用した差分（署名のついたまま。現在の `id_seq` はこの 2 つから数える） | `user_ref` → 状態とグループのビット集合、失効した `device_id` の集合、端末の状態の上書き。ポリシーバンドルを入れ替えても残る（ADR-0053） |
| 明示型プロキシの IP の結び付け | `inline-proxy` のメモリ | `(tenant_id, 送り元の IP)` → `user_ref`（30 分。テナントが有効にしたときだけ。[ADR-0055](../../decisions/0055-explicit-proxy-authentication.md)） |
