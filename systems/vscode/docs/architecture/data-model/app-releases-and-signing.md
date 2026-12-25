# Data model: アプリの配布と署名の境界

アプリのリリース、段階、マニフェストの番号、署名の依頼、署名側が持つ資格情報。振る舞いは [app-update-and-delivery.md](../app-update-and-delivery.md)・[infrastructure.md](../infrastructure.md) の 4.3〜4.5 節、方針は [ADR-0065](../../decisions/0065-tuf-roles-and-evidence-based-online-signing.md)・[ADR-0067](../../decisions/0067-signer-held-credentials-for-evidence.md)・[ADR-0070](../../decisions/0070-rollout-judgement-with-small-samples.md)・[ADR-0072](../../decisions/0072-reproducible-unsigned-build-and-signing.md)・[ADR-0085](../../decisions/0085-distribution-continuity-and-osaka-dr.md)。

- 2 節は `prod` の Aurora の `delivery` スキーマ。書くのはリリースのツールだけである。
- 3 節は `signing-prod` の中の別の DB。書くのは `metadata-signer` だけで、`prod` からは依頼の API しか届かない。DB の種類は [infrastructure.md](../infrastructure.md) で決めていない（[data-model.md](../data-model.md) の 9 節）。

## 1. ER 図

```mermaid
erDiagram
    app_releases ||--|{ app_release_artifacts : "per OS and CPU"
    app_releases ||--o{ app_rollout_events : "stages"
    app_rollout_events ||--|{ approvals : "two people"
    app_rollout_events ||--o| signing_requests : "asks by id"
    signing_requests ||--o{ metadata_publications : "results in"
    signed_bundle_index }o--|| signing_requests : "first signed by"
    trusted_credentials ||--o{ signing_requests : "verifies evidence"
    trusted_ci_bindings_replica ||--o{ signing_requests : "verifies evidence"

    app_releases {
        text version PK
        boolean urgent
    }
    app_release_artifacts {
        text version PK
        text os PK
        text cpu PK
        bytea signed_sha256
    }
    app_rollout_events {
        uuid rollout_event_id PK
        text version FK
        smallint to_percent
    }
    approvals {
        uuid approval_id PK
    }
    signing_requests {
        uuid request_id PK
        text kind
        text result
    }
    metadata_publications {
        text repo PK
        text role PK
        bigint metadata_version PK
        text site PK
    }
    signed_bundle_index {
        text extension_name PK
        text version PK
        bytea bundle_sha256
    }
    trusted_credentials {
        bytea credential_id PK
        text principal
        timestamptz active_from
    }
    trusted_ci_bindings_replica {
        uuid binding_id PK
        timestamptz active_from
    }
```

`app_rollout_events` と `signing_requests` は別のアカウントにあり、線は ID だけの参照である。

## 2. `prod` の表

### 2.1 `app_releases`・`app_release_artifacts`

月 2 行と、OS・CPU ごとの行。

| 表 | 列 | 説明 |
| --- | --- | --- |
| `app_releases` | `version`（主キー）、`commit_sha`、`urgent`、`security_floor`、`cef_version`、`sbom_sha256`、`created_at` | リリース 1 つ |
| `app_release_artifacts` | `(version, os, cpu)`（主キー）、`unsigned_sha256_a`、`unsigned_sha256_b`、`signed_sha256`、`size_bytes`、`signed_at` | 作るマシン A・B の未署名のハッシュと、署名後のハッシュ |

- `signed_sha256` を入れる条件は `unsigned_sha256_a = unsigned_sha256_b`（`CHECK`）。B を待てない緊急の例外は、`exception_approval_id`（2 人の承認記録）がある時だけ通す（ADR-0072）。
- 消さない。バンドルは S3 に、出してから 13 か月は残す。記号の表と同じ期間にし、異常終了を読めるようにする。

### 2.2 `app_rollout_events`

段階を変えた 1 回に 1 行。追加するだけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_event_id` | `uuid` | NOT NULL | 主キー |
| `version`・`os`・`cpu` | | `os`・`cpu` は NULL 可 | NULL はすべて |
| `from_percent`・`to_percent` | `smallint` | NOT NULL | `CHECK (0・1・10・50・100)` |
| `avoid_added` | `text[]` | NOT NULL | 追加した `avoid` |
| `reason_code` | `text` | NOT NULL | DT-UPD-004 の行 |
| `is_automatic` | `boolean` | NOT NULL | 真は `to_percent = 0` の時だけ（`CHECK`） |
| `evidence` | `jsonb` | NOT NULL | 決めた時の画面の値（件数、台数、見つける確率）のコピー |
| `targets_sha256` | `bytea` | NOT NULL | 署名した `targets` |
| `occurred_at` | `timestamptz` | NOT NULL | |

承認した人は `approvals`（`subject_kind = app_targets`）にある。自動で 0 にする時も、事前に 2 人が承認した行を指す。

## 3. `signing-prod` の表

### 3.1 `signing_requests`

署名の依頼と、その判断。1 時間ごとの `timestamp` は入れない（3.2 節だけに残る）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | NOT NULL | 主キー。依頼する側が作る。2 回届いても 1 回だけ行う |
| `kind` | `text` | NOT NULL | `ext_version`・`yank`・`control`・`expedite`・`ext_targets`・`app_targets`・`app_binary`・`credential_change` |
| `evidence` | `jsonb` | NOT NULL | 検査結果と署名、OIDC のトークン、パスキーの応答のコピー |
| `evidence_sha256` | `bytea` | NOT NULL | |
| `approver_credentials` | `bytea[]` | NOT NULL | 確認したパスキー。人が不要な種類は空 |
| `result`・`refusal_code` | `text` | `result` は NULL 可 | `signed`・`refused` |
| `received_at`・`decided_at` | `timestamptz` | | 24 時間の待ちの証拠になる |

- 使った記録は `security` にも送る。消さない。月 約 500 行。

### 3.2 `metadata_publications`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `repo`・`role`・`metadata_version`・`site` | | NOT NULL | 主キー。`site` は `tokyo`・`osaka` |
| `round` | `bigint` | NOT NULL | 回の番号。`timestamp` では `metadata_version = round × 2 ＋ (東京 1、大阪 0)`（`CHECK`） |
| `content_sha256`・`key_id` | | NOT NULL | |
| `signed_at`・`expires_at` | `timestamptz` | NOT NULL | |
| `written_tokyo_at`・`written_osaka_at` | `timestamptz` | NULL | S3 に書いた時刻 |

- 量は、2 つのマニフェスト × 2 か所 × 1 時間ごとの `timestamp` で日 約 96 行、ほかの役割を入れて年 約 5 万行。13 か月で消す。`root` と `targets` の行は消さない。
- `round` は増えるだけ。大阪へ移す時は 1,000 を足す（ADR-0085）。大阪の `metadata-signer` は、S3 の最後の `timestamp` から番号を読んで始める。

### 3.3 `signed_bundle_index`

`(extension_name, version)` が主キーで、`bundle_sha256` と `first_request_id` を持つ。「同じ名前とバージョンに、違うバンドルを署名しない」を、`prod` の DB を信じずに守る。消さない。

### 3.4 `trusted_credentials`・`trusted_ci_bindings_replica`

証拠を確認するためのコピー（ADR-0067）。

| 列 | 説明 |
| --- | --- |
| `credential_id`・`public_key` | パスキー |
| `principal_kind`・`principal` | `publisher_owner`・`publisher_member`・`operator` と、その名前 |
| `active_from`・`revoked_at` | 72 時間の待ちは、署名側の時計で数える |
| `added_by_request` | 認めた依頼。運営の行は IaC の番号 |

`trusted_ci_bindings_replica` は、`trusted_ci_bindings` の列に `active_from`・`added_by_request` を持つ。消さずに `revoked_at` を入れる。

### 3.5 事前に承認した変更

`preapproved_changes`：`version`（主キー）、`targets_sha256`、`targets_body`（割合を 0 にした `targets`）、`approver_credentials`、`approved_at`、`expires_at`（`targets` の期限の 90 日と同じ）、`used_at`。

- `to_percent = 0` のほかの変更は入れられない。`metadata-signer` が、現在の `targets` との差を確認する。
- 使うように依頼できるのは、`watch` の判定の部品と、Ops の 1 人だけである（ADR-0084）。
- 段階を 1 つ進めるたびに、次の「0 にするだけ」も一緒に承認する。現在の `targets` に合わない古いものは使えない。
