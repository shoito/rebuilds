# Data model: 対応と承認

対応の依頼、承認の依頼と応答、命令、隔離の状態、隔離と取得のファイル、社員への通知。振る舞いは [response-and-isolation.md](../response-and-isolation.md) と [admin-console-and-investigation.md](../admin-console-and-investigation.md) の 7・9 節。**ここの行は、署名の根拠にならない。** 上限とあるべき状態の正本は [signing-boundary.md](signing-boundary.md) にある。

表の保持・パーティション・量・見える範囲は [../data-model.md](../data-model.md) の 3.1 節にある。

- テナントの表が持つ `tenant_id uuid NOT NULL` は、列の表で省く。
- 「可」は NULL を許す列。

## 1. ER 図

図には、主キーと主な列だけを書く。列の正本は 2 節の表である。

```mermaid
erDiagram
    incidents ||--o{ response_requests : "asks"
    response_requests ||--o{ approval_requests : "proposes"
    response_requests ||--o{ commands : "auto basis"
    approval_requests ||--o{ approvals : "approved by"
    approver_credentials ||--o{ approvals : "signs"
    approval_requests ||--o{ commands : "human basis"
    devices ||--o{ commands : "receives"
    devices ||--o| device_isolation : "isolated"
    devices ||--o{ quarantined_files : "keeps"
    commands ||--o| collected_files : "collects"
    devices ||--o{ employee_notices : "shows"
    notice_settings ||--o{ employee_notices : "contacts"

    response_requests {
        uuid tenant_id PK
        uuid response_request_id PK
        uuid incident_id
        uuid device_id
        text state
        text result_row
    }
    approval_requests {
        uuid tenant_id PK
        uuid approval_request_id PK
        bigint request_no
        text kind
        bytea payload_hash
        text state
    }
    commands {
        uuid tenant_id PK
        uuid command_id PK
        uuid device_id
        text kind
        text basis
        bigint seq_no
    }
    approvals {
        uuid tenant_id PK
        uuid approval_request_id PK
        uuid admin_id PK
        bytea credential_id
        timestamptz approved_at
    }
    device_isolation {
        uuid tenant_id PK
        uuid device_id PK
        text state
        bigint isolation_gen
        bigint reported_gen
    }
    quarantined_files {
        uuid tenant_id PK
        uuid quarantine_id PK
        uuid device_id
        uuid detection_id
        bytea sha256
        bigint size_bytes
    }
    collected_files {
        uuid tenant_id PK
        uuid file_id PK
        uuid device_id
        uuid command_id
        bytea sha256
        bigint size_bytes
    }
    employee_notices {
        uuid tenant_id PK
        uuid notice_id PK
        uuid device_id
        text notice_kind
        text receipt_no
    }
    notice_settings {
        uuid tenant_id PK
        integer version PK
        jsonb contacts
        text custom_line
    }
```

## 2. 表

### 2.1 `response_requests`

`correlator` が出す、端末ごとの自動対応の依頼。可否は `command-signer` が DT-RESP-002 で決める。

主キーは `(tenant_id, response_request_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `response_request_id` | `uuid` | — | 主キー |
| `incident_id`・`device_id` | `uuid` | — | → `incidents`、`devices` |
| `confidence`・`severity`・`event_age` | `smallint`・`text`・`interval` | — | 判断の材料 |
| `evidence_ids` | `uuid[]` | — | 根拠の検知 |
| `state`・`result_row` | `text` | 後だけ可 | `pending`・`waiting`（I09）・`decided` と、当たった行（`I01`〜`I11`） |
| `requested_at`・`decided_at` | `timestamptz` | 後だけ可 | 時刻 |

### 2.2 `approval_requests`

承認の依頼。画面に出す中身と、署名の境界が照合する中身が同じになる 1 つの `payload` を持つ。

主キーは `(tenant_id, approval_request_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_request_id` | `uuid` | — | 主キー |
| `request_no`・`kind` | `bigint`・`text` | — | 人が使う番号と、命令・除外・設定・鍵などの種類 |
| `payload`・`payload_hash` | `jsonb`・`bytea` | — | 種類、端末の一覧、引数、世代、理由、承認が続く長さ。作った後は変えられない |
| `isolation_gen` | `bigint` | 可 | 隔離と解除だけ。依頼した人が見ていた世代 |
| `response_request_id` | `uuid` | 可 | 提案から始まった時の元 |
| `state`・`refused_reason` | `text` | 後だけ可 | `requested`・`approved`・`delayed`・`accepted`・`rejected`・`withdrawn`・`expired`・`refused` と理由 |
| `requested_by` | `uuid` | — | → `admins`。1 人目と数える |
| `expires_at` | `timestamptz` | — | 承認を集める期限（依頼から 30 分） |
| `delay_until` | `timestamptz` | 可 | 大きな隔離の 15 分の待ちの終わり |
| `approved_until` | `timestamptz` | 可 | 承認が効く終わり。隔離と解除は 72 時間、ほかは 30 分（9 節の G1） |

### 2.3 `approvals`

承認した人と、鍵の応答。境界は `assertion` を自分で確認する。

主キーは `(tenant_id, approval_request_id, admin_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_request_id` | `uuid` | — | 主キー |
| `admin_id` | `uuid` | — | 主キー |
| `credential_id` | `bytea` | — | → `approver_credentials` |
| `decision` | `text` | — | `approve`・`reject` |
| `assertion` | `jsonb` | — | `payload_hash` に結んだ応答 |
| `approved_at` | `timestamptz` | — | 時刻 |

### 2.4 `commands`

署名した命令 1 つ。つながり直して署名し直せば、同じ承認で行が増える。

主キーは `(tenant_id, command_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `command_id` | `uuid` | — | 主キー |
| `device_id`・`kind` | `uuid`・`text` | — | 端末と、DT-CMD-001 の種類 |
| `args` | `jsonb` | — | 型の決まった引数。文字列のコマンドは入らない |
| `basis` | `text` | — | `human_approval`・`auto_table`・`inherited`（入れ直しで隔離を引き継ぐ時） |
| `approval_request_id`・`response_request_id` | `uuid` | 可 | 根拠。`inherited` はどちらも NULL |
| `isolation_gen` | `bigint` | 可 | 隔離と解除だけ |
| `seq_gen`・`seq_no`・`signed_at` | `integer`・`bigint`・`timestamptz` | — | 境界が付けた値のコピー |
| `expires_at` | `timestamptz` | — | 署名から 10 分 |
| `outcome`・`reason_code`・`finished_at` | `text`・`text`・`timestamptz` | 可 | `done`・`refused`・`outcome_unknown`・`expired` と、DT-CMD-003 の理由 |

### 2.5 `device_isolation`

画面のための、1 台の隔離状態（DT-RESP-005）。あるべき状態の正本は、境界の `signer_isolation_desired`。

主キーは `(tenant_id, device_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | — | 主キー |
| `state` | `text` | — | `normal`・`waiting_device`・`isolating`・`isolated`・`releasing`・`needs_review` |
| `isolation_gen`・`reported_gen` | `bigint` | 後だけ可 | 境界の世代のコピーと、端末が返した世代 |
| `approved_until`・`since` | `timestamptz` | 前だけ可 | 承認の終わりと、現在の状態になった時刻（7 日ごとの通知） |

### 2.6 `quarantined_files`

**端末の中に**隔離したファイルの記録。中身と元の場所の全体は、クラウドに来ない。

主キーは `(tenant_id, quarantine_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `quarantine_id` | `uuid` | — | 主キー |
| `device_id`・`detection_id` | `uuid` | 後だけ可 | 端末と、当たった検知 |
| `sha256`・`size_bytes`・`signature_state` | `bytea`・`bigint`・`text` | — | ハッシュ、大きさ、署名の状態 |
| `masked_path` | `text` | — | マスクした後の場所 |
| `expires_at`・`restored_at`・`deleted_at` | `timestamptz` | 後の 2 つは可 | 30 日 |

### 2.7 `collected_files`

取得したファイルの記録。中身は `samples-prod` にあり、`prod` からは読めない。

主キーは `(tenant_id, file_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `file_id` | `uuid` | — | 主キー |
| `device_id`・`command_id` | `uuid` | — | 端末と命令 |
| `file_ref`・`reason` | `jsonb`・`text` | — | インシデントの記録の中のファイルを指す ID と、理由。場所の文字列は受けない |
| `sha256`・`size_bytes` | `bytea`・`bigint` | — | ハッシュと大きさ |
| `delete_after`・`deleted_at` | `timestamptz` | 後だけ可 | 消す時刻 |

### 2.8 `notice_settings`

社員への通知に入れる連絡先。`tenant_config_releases` で端末に届く。

主キーは `(tenant_id, version)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `integer` | — | 主キー |
| `contacts`・`custom_line` | `jsonb`・`text` | 後だけ可 | 連絡先と一言。リンクは入れられない |

### 2.9 `employee_notices`

端末に出した通知。受付の番号から担当者が記録を引く。

主キーは `(tenant_id, notice_id)`。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `notice_id` | `uuid` | — | 主キー |
| `device_id`・`notice_kind` | `uuid`・`text` | — | 端末と、DT-NOTICE-001 の種類 |
| `receipt_no` | `text` | — | 受付の番号（`K-20817`） |
| `detection_id`・`command_id` | `uuid` | 可 | もとの検知か命令 |
| `shown_at` | `timestamptz` | — | 出した時刻 |
