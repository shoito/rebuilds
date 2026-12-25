# Data model: アプリと提出

アプリ、ビルド、バージョン、掲載情報、提出、公開の参照先、売る物。振る舞いは [app-catalog-and-submission.md](../app-catalog-and-submission.md)。

- 承認は「ビルドのハッシュと掲載情報のコピーのハッシュの組」に結ぶ（[ADR-0005](../../decisions/0005-app-build-version-metadata-model.md)）。どちらも行を直さない。
- `submissions` は 1 つの表である。コピーの列は `developer-portal` が作るときに 1 回だけ書き、状態の列は `transitionSubmission()` だけが書く。

## 1. ER 図

```mermaid
erDiagram
    apps ||--o{ builds : "受け取り"
    apps ||--o{ versions : "表示する番号"
    versions ||--o{ version_revisions : "組の改訂"
    builds ||--o{ version_revisions : "固定"
    apps ||--o{ listing_revisions : "言語ごと"
    apps ||--o{ listing_snapshots : "コピー"
    listing_snapshots ||--o{ version_revisions : "固定"
    apps ||--o{ submissions : "提出"
    version_revisions |o--o{ submissions : "対象"
    submissions ||--o{ remote_behaviors : "申告"
    apps ||--o| releases : "公開"
    version_revisions |o--o{ releases : "参照先"
    apps ||--o{ products : "売る物"
    products ||--o{ product_revisions : "改訂"
    subscription_groups |o--o{ products : "まとまり"

    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    builds {
        uuid build_id PK
        uuid app_id FK
        bigint build_number
        bytea sha256
    }
    versions {
        uuid version_id PK
        uuid app_id FK
        text marketing_version
    }
    version_revisions {
        uuid version_id PK, FK
        integer rev PK
        uuid revision_id
    }
    listing_revisions {
        uuid app_id PK, FK
        text locale PK
        integer revision PK
    }
    listing_snapshots {
        uuid listing_snapshot_id PK
        uuid app_id FK
        bytea snapshot_hash
    }
    submissions {
        uuid submission_id PK
        uuid app_id FK
        text kind
        text change_class
        text state
    }
    remote_behaviors {
        uuid submission_id PK, FK
        integer item_no PK
        text kind
    }
    releases {
        uuid app_id PK, FK
        uuid current_rollout_id FK
        char_array countries
    }
    products {
        uuid product_id PK
        uuid app_id FK
        text kind
        integer live_revision
    }
    product_revisions {
        uuid product_id PK, FK
        integer revision PK
    }
    subscription_groups {
        uuid group_id PK
        uuid app_id FK
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `apps`

アプリ。譲渡しても `app_id` は変わらない。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 10 万行（公開 5 万）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー |
| `bundle_identifier` | `text` | 不可 | バンドル内の識別子。一意。消したアプリのものも再び使わない |
| `kind` | `text` | 不可 | `app`・`game` |
| `state` | `text` | 不可 | `draft`・`listed`・`unlisted`・`removed`。A1〜A6 はここに書かない |
| `removed_at` | `timestamptz` | 可 | 取り下げた日時。元のバンドルの保持の起点 |

- 持ち主は `app_ownership_periods` で引く。

### 2.2 `builds`

受け取ったバンドル。行を直さない。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：約 100 万行/年（提出 3 万/月と、提出しないビルド）。保持：行は消さない。バンドルの保持は 3 節。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `build_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `build_number` | `bigint` | 不可 | アプリの中で前に進むだけ。`(app_id, build_number)` で一意 |
| `sha256` | `bytea` | 不可 | バンドルの全体のハッシュ。`(app_id, sha256)` で一意 |
| `content_tree_hash` | `bytea` | 不可 | 番号などを除いたコンテンツハッシュ |
| `certificate_id` | `uuid` | 不可 | 外部キー。開発者の証明書 |
| `permissions`・`components` | `jsonb` | 不可 | バンドルから読んだ権限と部品 |
| `min_contract` | `integer` | 不可 | 必要な端末の契約のバージョン |
| `tool_version` | `text` | 不可 | 読んだツールのバージョン |
| `original_object_key` | `text` | 不可 | S3 の元のバンドル |
| `received_via` | `text` | 不可 | `portal`・`ci` |

- バンドルの大きさ 4 GB まで、1 アプリ 1 日 50 件まで（受け取りの API と CHECK）。

### 2.3 `versions`

開発者が表示するバージョン番号。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 40 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `marketing_version` | `text` | 不可 | 例：`2.4.0`。`(app_id, marketing_version)` で一意 |

### 2.4 `version_revisions`

「ビルドと掲載情報のコピー」の組。追加するだけ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：約 40 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version_id` | `uuid` | 不可 | 主キー。外部キー |
| `rev` | `integer` | 不可 | 主キー |
| `revision_id` | `uuid` | 不可 | 1 列で指すための ID。一意 |
| `build_id` | `uuid` | 不可 | 外部キー |
| `listing_snapshot_id` | `uuid` | 不可 | 外部キー |
| `baseline_decision_id` | `uuid` | 可 | 外部キー。基準の承認の決定 |
| `listing_decision_id` | `uuid` | 可 | 外部キー。掲載の承認の決定 |
| `invalidated_at` | `timestamptz` | 可 | 承認を無効にした時刻 |

- 承認前の行は決定の ID が NULL。承認で 1 回だけ入れ、書き換えない（トリガー）。

### 2.5 `listing_revisions`

掲載情報の改訂。言語ごと。追加するだけ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 200 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `locale` | `text` | 不可 | 主キー。40 言語まで |
| `revision` | `integer` | 不可 | 主キー |
| `fields` | `jsonb` | 不可 | 名前、説明、分類、検索の言葉、年齢区分の答え、データの扱いの表示 |
| `asset_hashes` | `bytea[]` | 不可 | 画像と動画（S3）のハッシュ |
| `content_hash` | `bytea` | 不可 |  |

### 2.6 `listing_snapshots`

提出した時の、全言語の改訂の一覧。追加するだけ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 40 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `listing_snapshot_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `revisions` | `jsonb` | 不可 | `{locale: revision}` |
| `snapshot_hash` | `bytea` | 不可 | 一意。承認の署名に入る |

### 2.7 `products`

売る物（買い切り、消費する物、定期購入、アプリそのもの）。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 30 万行（1 アプリ 1,000 まで）。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `product_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `app`・`non_consumable`・`consumable`・`auto_renewable`・`non_renewing` |
| `group_id` | `uuid` | 可 | 外部キー。定期購入のまとまり。`auto_renewable` で必須 |
| `product_key` | `text` | 不可 | 開発者が付ける名前。`(app_id, product_key)` で一意、再び使わない |
| `live_revision` | `integer` | 可 | 売っている改訂 |
| `sale_state` | `text` | 不可 | `draft`・`on_sale`・`off_sale` |

### 2.8 `product_revisions`

売る物の改訂。追加するだけ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 60 万行/年。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `product_id` | `uuid` | 不可 | 主キー。外部キー |
| `revision` | `integer` | 不可 | 主キー |
| `names` | `jsonb` | 不可 | 言語ごとの名前と説明 |
| `group_level` | `integer` | 可 | まとまりの中の位 |
| `period` | `text` | 可 | `P1W`・`P1M`・`P1Y` など |
| `family_shareable` | `boolean` | 不可 |  |
| `decision_id` | `uuid` | 可 | 外部キー。承認の決定 |

### 2.9 `subscription_groups`

定期購入のまとまり。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：約 1 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `group_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `names` | `jsonb` | 不可 | 言語ごとの名前 |
| `grace_days` | `integer` | 不可 | 猶予の日数 |

### 2.10 `submissions`

提出。コピーの列と、審査状態の列を 1 つにした。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：1,000 行/日。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `submission_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `kind` | `text` | 不可 | `version`・`listing_only`・`transfer` |
| `revision_id` | `uuid` | 可 | 外部キー。`version_revisions.revision_id`。`transfer` 以外で必須 |
| `listing_snapshot_id` | `uuid` | 不可 | 外部キー |
| `product_revision_refs` | `jsonb` | 不可 | 一緒に出す売る物の改訂 |
| `idempotency_key` | `text` | 不可 | `(app_id, idempotency_key)` で一意 |
| `change_class` | `text` | 不可 | `R0`・`R1`・`R2` |
| `change_class_version` | `integer` | 不可 | 外部キー。決め方の表のバージョン |
| `previous_submission_id` | `uuid` | 可 | 外部キー。直して出し直した元、または異議で取り消された元 |
| `state` | `text` | 不可 | `submitted`・`auto_checking`・`returned`・`held`・`queued`・`in_review`・`needs_info`・`approved`・`rejected`・`withdrawn` |
| `row_version` | `bigint` | 不可 |  |
| `due_at` | `timestamptz` | 可 | 応答の期限 |
| `next_action_at` | `timestamptz` | 可 | 掃除の処理が見る時刻 |
| `queue_class` | `text` | 可 | 技能と緊急の区分 |
| `guideline_set_version` | `integer` | 可 | 適用する指針 |
| `decision_table_version` | `integer` | 可 | 自動承認の表（DT-REV-003） |
| `leased_by` | `text` | 可 | 借りている審査員 |
| `lease_expires_at` | `timestamptz` | 可 | 借りてから 45 分 |

- コピーの列は作った後に変えない（トリガー）。状態の列を書けるのは `review-service` のロールだけ（列の `GRANT`）。
- 部分一意：`(app_id, kind) WHERE state NOT IN ('approved','rejected','returned','withdrawn')`。
- 索引：`(queue_class, due_at) WHERE state='queued'`、`(next_action_at) WHERE next_action_at IS NOT NULL`。

### 2.11 `remote_behaviors`

サーバーで変わる中身の申告。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：submission。
- 量：1 提出に平均 3 行、200 行まで。保持：`submissions` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `submission_id` | `uuid` | 不可 | 主キー。外部キー |
| `item_no` | `integer` | 不可 | 主キー |
| `kind` | `text` | 不可 | `feature_switch`・`remote_content`・`user_generated`・`generated_by_model`・`interpreted_program` |
| `description` | `text` | 不可 |  |
| `review_access` | `text` | 不可 | 審査で見る方法。パスワードは Secrets Manager の参照だけを置く |

- 審査用パスワードは決定の 30 日後に消す。

### 2.12 `releases`

公開の参照先。アプリに 1 行。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：business。
- 量：約 5 万行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `live_revision_id` | `uuid` | 可 | 外部キー。`version_revisions.revision_id`。公開している組 |
| `previous_revision_id` | `uuid` | 可 | 外部キー。前の組 |
| `current_rollout_id` | `uuid` | 可 | 外部キー。進んでいる段階的なリリース |
| `countries` | `char(2)[]` | 不可 | 出す国 |
| `publish_at` | `timestamptz` | 可 | 開発者の決めた日時 |
| `published_at` | `timestamptz` | 可 |  |
| `row_version` | `bigint` | 不可 |  |

- 書くのは `publishRelease()` だけ。行をロックし、条件 P1〜P9 と同じトランザクションで替える。
- 措置（A1〜A6）はこの行を書き換えない。配る時に重ねて決める。

### 2.13 `change_class_versions`

再審査の区分の決め方の表のバージョン。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：年に数行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `integer` | 不可 | 主キー |
| `bundle_hash` | `bytea` | 不可 | リポジトリの表のハッシュ |
| `approved_by` | `text[]` | 不可 |  |
| `active_from` | `timestamptz` | 不可 |  |

## 3. S3 の置き場所

| 置き場所 | 中身 | 書き込み元 | 保持 |
| --- | --- | --- | --- |
| `analysis-prod` の `inbox/` | 受け取りの途中のバンドル | 開発者（署名付きの URL） | 合わなければ 24 時間 |
| `analysis-prod` の `originals/<sha256>` | 元のバンドル。開発者ごとの鍵で暗号化 | 受け取りの処理。書き換え不可 | 公開中と取り下げの後 1 年。却下・取り下げの提出は決定から 1 年。A4〜A6 で止めたものは案件が閉じてから 3 年 |
| `prod` の `listing-assets/<sha256>` | 作り直した画像と動画 | `package-processor` | 指すコピーがある間と 1 年 |

## 4. 決めたこと

- **`releases` はアプリに 1 行**の表にし、[distribution.md](../distribution.md) の 2 つの列を足した。段階の抽選に使う番号は `rollouts.rollout_id` で、`releases` の行の ID ではない。[ADR-0006](../../decisions/0006-variant-delta-and-staged-distribution.md) と [ADR-0039](../../decisions/0039-phased-release-states-and-auto-pause.md) が `release_id` と書いていたので、`rollout_id` に揃えた。
- `products` と `subscription_groups` は、領域の文書に名前のなかった表である。`product_revisions` と定期購入の `group_id` が参照先として追加した。
