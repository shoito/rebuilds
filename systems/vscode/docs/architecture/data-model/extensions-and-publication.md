# Data model: 拡張と公開

拡張、バージョン、文法の WASM、公開の証拠、検査結果、取得の数。振る舞いは [extension-registry.md](../extension-registry.md)、方針は [ADR-0007](../../decisions/0007-extension-registry-supply-chain.md)・[ADR-0064](../../decisions/0064-publication-scan-and-human-review.md)・[ADR-0065](../../decisions/0065-tuf-roles-and-evidence-based-online-signing.md)。

- Aurora の `registry` スキーマ。書くのは `registry-api` だけである。`registry-scan` は DB に触れず、署名した結果を待ち行列で返す（[ADR-0084](../../decisions/0084-aws-accounts-and-network.md)）。
- 端末はこの DB を読まない。端末にとっての正本は、署名したマニフェストである。DB とマニフェストの違いは 1 時間ごとに照合する。

## 1. ER 図

```mermaid
erDiagram
    publishers ||--o{ extensions : "owns"
    extensions ||--o{ extension_versions : "has"
    extension_versions ||--o{ extension_version_grammars : "built grammars"
    extension_versions ||--|| publication_evidence : "proved by"
    extension_versions ||--o{ scan_results : "checked"
    extension_versions ||--o{ extension_version_events : "history"
    extensions ||--o{ extension_download_counts : "counted per day"

    publishers {
        uuid publisher_id PK
    }
    extensions {
        uuid extension_id PK
        uuid publisher_id FK
        text normalized_name UK
    }
    extension_versions {
        uuid version_id PK
        uuid extension_id FK
        text version
        bytea bundle_sha256
        text state
    }
    extension_version_grammars {
        uuid version_id PK
        text language_id PK
        bytea wasm_sha256
        text toolchain_version
    }
    publication_evidence {
        uuid version_id PK
        text kind
        uuid assertion_id FK
        uuid credential_id FK
    }
    scan_results {
        uuid scan_result_id PK
        uuid version_id FK
        text check_kind
        text result
    }
    extension_version_events {
        uuid event_id PK
        uuid version_id FK
        text to_state
    }
    extension_download_counts {
        date day PK
        uuid extension_id PK
        text version PK
    }
```

## 2. 表

### 2.1 `extensions`

S1 で 200 行、S2 で 5,000 行。公開者 1 つに 100 まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `extension_id` | `uuid` | NOT NULL | 主キー |
| `publisher_id` | `uuid` | NOT NULL | |
| `name`・`normalized_name` | `text` | NOT NULL | `(publisher_id, normalized_name)` で一意。消しても残す |
| `display_name`・`description`・`categories` | | NOT NULL | 最新の公開のバンドルからコピーする。検索に使う（`pg_trgm` の索引） |
| `latest_version_id` | `uuid` | NULL | 今勧めるバージョン |
| `created_at`・`deleted_at` | `timestamptz` | `created_at` は NOT NULL | 消すとすべてのバージョンが `Yanked` |

拡張のページの README と画像は S3 に置く。鍵は `bundle_sha256` から決まる。

### 2.2 `extension_versions`

月 400 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version_id` | `uuid` | NOT NULL | 主キー |
| `extension_id`・`version` | | NOT NULL | 一意。拒否したバージョンも番号を使い終える |
| `bundle_sha256` | `bytea` | NOT NULL | 変えられない |
| `size_bytes`・`unpacked_bytes`・`file_count` | | NOT NULL | 50 MB・200 MB・5,000 まで |
| `kind` | `text` | NOT NULL | `data`・`wasm`・`js` |
| `state` | `text` | NOT NULL | `Uploaded`・`Scanning`・`Published`・`Held`・`Rejected`・`Yanked`・`Blocked` |
| `state_reason` | `text` | NULL | DT-REG-001 の行 |
| `api_version`・`permissions` | `text`・`text[]` | NOT NULL | |
| `published_at` | `timestamptz` | NULL | マニフェストに載せた時刻。24 時間の待ちの始まり |
| `auto_update_not_before` | `timestamptz` | NULL | |
| `expedited` | `boolean` | NOT NULL | |
| `deleted_content_at` | `timestamptz` | NULL | バンドルの中身を消した時刻 |

- `bundle_sha256`・`permissions`・`version` の UPDATE は、トリガーで拒否する。
- 同じ番号で違うハッシュは 409、同じハッシュは前の応答を返す。
- 上限（拡張 1 日 10、公開者 1 日 50）は、公開者の行を掛けてから数える。
- 索引：`(state, version_id)`（待ちの一覧）、`(extension_id, published_at DESC)`。

### 2.3 `extension_version_grammars`

レジストリが組み立てた文法の WASM。文法を持つバージョンだけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version_id`・`language_id` | | NOT NULL | 主キー |
| `source_sha256` | `bytea` | NOT NULL | バンドル内の文法のソース |
| `wasm_sha256` | `bytea` | NOT NULL | 2 回の組み立てが一致した値。`ext-bin` の行に載る |
| `wasm_bytes` | `bigint` | NOT NULL | |
| `toolchain_version` | `text` | NOT NULL | 組み立てのツールの番号 |
| `built_at` | `timestamptz` | NOT NULL | |

ツールの番号を変えても、今ある行を作り直さない。新しいバージョンから使う。

### 2.4 `publication_evidence`

バージョン 1 つに 1 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `oidc`・`passkey` |
| `assertion_id` | `uuid` | NULL | `passkey` の時だけ。`passkey_assertions` を指す |
| `oidc_issuer`・`oidc_jti`・`oidc_token` | | NULL | `oidc` の時だけ。トークンは期限の切れた元の文字列。`(oidc_issuer, oidc_jti)` で一意 |
| `binding_id`・`commit_sha` | | NULL | どの CI の組の、どのコミットか |
| `bundle_sha256` | `bytea` | NOT NULL | バンドルと同じ値（外部キーで `extension_versions` と結ぶ） |
| `received_at` | `timestamptz` | NOT NULL | |

`CHECK` で、`kind` ごとに必要な列がそろうことを守る。消さない。

### 2.5 `scan_results`

7 つの検査を 1 回に 7 行。月 約 1.5 万行（公開 400 回 × 7 と、毎週のやり直し 約 400 バージョン × 7 × 4.3 週。見込み）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `scan_result_id` | `uuid` | NOT NULL | 主キー |
| `version_id`・`scan_run_id`・`check_kind` | | NOT NULL | 一意 |
| `trigger` | `text` | NOT NULL | `publish`・`weekly`・`manual` |
| `result` | `text` | NOT NULL | `pass`・`hold`・`reject`・`timeout` |
| `findings` | `jsonb` | NOT NULL | コードと場所。見つけたシークレットの値は入れない。64 KB まで |
| `ruleset_version` | `text` | NOT NULL | 検査の型の番号 |
| `signature` | `bytea` | NOT NULL | `scan` の鍵での署名 |
| `finished_at` | `timestamptz` | NOT NULL | |

- 公開時の結果は、バージョンの行がある間は残す。`weekly` の `pass` は 13 か月で消す。
- 月の RANGE で分ける。`publish` の行は、古い区切りを切り離す前に確認する（`weekly` だけを消すので、区切りごとは捨てない）。

### 2.6 `extension_version_events`

状態の移り変わりの 1 つに 1 行。`event_id`、`version_id`、`from_state`、`to_state`、`reason_code`、`actor_kind`、`assertion_id`（`Yanked` の時）、`at`。追加するだけ。`state` の変更と同じトランザクションで書く。

### 2.7 `extension_download_counts`

`(day, extension_id, version)` が主キーで、`downloads` を持つ。CDN の記録から作る。

- 元の行は 24 時間で消す。IP アドレスは初めから書かない（[ADR-0080](../../decisions/0080-service-sli-without-device-ids.md)）。そのため、同じネットワークからの繰り返しは除けない。画面では「取得の数」と呼ぶ。
- 日 1 行 × 使われているバージョン。S1 で年 約 40 万行まで。13 か月で消し、30 日の合計は `extensions` の画面のために計算する。

### 2.8 `outbox`

署名の依頼、検査の依頼、通知を、状態変更と同じトランザクションで書く。`outbox_id`、`topic`、`payload`、`created_at`、`sent_at`。送って 7 日で消す。形は Slack の [ADR-0002](../../../../slack/docs/decisions/0002-db-as-source-of-truth-with-outbox.md) に従う。

## 3. 中身の保存先（S3）

| 鍵 | 中身 | 消す時 |
| --- | --- | --- |
| `quarantine/<version_id>` | 受け取ったバンドル。検査が終わるまで | 公開なら `bundles/` へ移す。拒否したものは 30 日（検体を長く残す条件は法務の確認待ち。L8） |
| `bundles/<sha256>` | 公開したバンドル | 消さない。`Blocked` は CDN から外し、元は残す（L8） |
| `grammars/<sha256>.wasm` | 組み立てた文法 | 同上 |
| `pages/<sha256>/` | 拡張のページの文と画像 | バンドルと同じ |
