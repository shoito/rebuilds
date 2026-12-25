# Data model: 作品と販売

作品、版、発売時刻、店に出すコピー、値段、権利の根拠、審査、入稿の一覧を持つ。振る舞いは [publisher-portal-and-catalog.md](../publisher-portal-and-catalog.md) と [speech-and-accessibility.md](../speech-and-accessibility.md)、決定は [ADR-0052](../../decisions/0052-listing-release-snapshots.md)、[ADR-0053](../../decisions/0053-rights-grants-and-evidence.md)、[ADR-0054](../../decisions/0054-price-schedule-and-pricing-model.md)、[ADR-0055](../../decisions/0055-sample-package-boundary.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 読者の行を 1 つも持たない。この領域の表から、誰が読むかは分からない。
- 「いま売っているか」は列にしない。`live_release_id`、権利の期間、発売時刻、停止フラグの 4 つから、DT-PUB で計算する。
- 発売時刻の正本は `release_schedules` の 1 か所である。変更が追記の行で残るので、大阪へ切り替えた後に、失われた変更を `log-archive` と比べられる。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

**版と店に出すコピー**

```mermaid
erDiagram
    works ||--|{ editions : "holds"
    editions ||--|{ release_schedules : "release time"
    editions ||--|{ listing_releases : "snapshots"
    listing_releases }o--|| metadata_revisions : "metadata_rev"
    listing_releases }o--|| sample_revisions : "sample_rev"
    listing_releases ||--o{ review_decisions : "reviewed by"
    editions ||--o{ price_schedules : "prices"
    works {
        uuid work_id PK
        uuid author_account_id FK
    }
    editions {
        uuid edition_id PK
        uuid work_id FK
        uuid live_release_id FK
    }
    release_schedules {
        uuid edition_id PK
        integer schedule_no PK
    }
    listing_releases {
        uuid release_id PK
        uuid edition_id FK
    }
    metadata_revisions {
        uuid edition_id PK
        integer metadata_rev PK
    }
    sample_revisions {
        uuid edition_id PK
        integer sample_rev PK
    }
    review_decisions {
        uuid decision_id PK
        uuid release_id FK
    }
    price_schedules {
        uuid price_id PK
        uuid edition_id FK
    }
```

**権利・取り分・入稿の一覧**

```mermaid
erDiagram
    editions ||--o{ rights_grants : "basis"
    editions ||--|{ edition_payees : "shares"
    intake_batches ||--|{ intake_rows : "rows"
    intake_rows }o--o| editions : "creates"
    editions ||--o{ text_fingerprints : "windows"
    editions ||--o{ edition_accessibility_reports : "per content_rev"
    editions ||--o{ listen_permissions : "listen"
    editions ||--o{ reading_corrections : "proposals"
    editions {
        uuid edition_id PK
        uuid work_id FK
        uuid live_release_id FK
    }
    rights_grants {
        uuid grant_id PK
        uuid edition_id FK
    }
    edition_payees {
        uuid edition_id PK
        date effective_month PK
        uuid author_account_id PK
    }
    royalty_schedules {
        text contract_type PK
        date effective_from PK
    }
    intake_batches {
        uuid batch_id PK
    }
    intake_rows {
        uuid publisher_id PK
        text external_ref PK
        uuid batch_id FK
    }
    text_fingerprints {
        bigint window_hash PK
        uuid edition_id PK
        integer content_rev PK
    }
    edition_accessibility_reports {
        uuid edition_id PK
        integer content_rev PK
    }
    listen_permissions {
        uuid edition_id PK
        timestamptz starts_at PK
    }
    reading_corrections {
        uuid correction_id PK
        uuid edition_id FK
    }
```

## 2. 表

### 2.1 `works`

作品。版をまとめるだけで、値段も状態も持たない。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：10 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `work_id` | `uuid` | 不可 | 主キー |
| `author_account_id` | `uuid` | 不可 | 作者か出版社。`author_accounts` |
| `imprint_id` | `uuid` | 可 | 出版社のレーベル |
| `series_name` | `text` | 可 | 本棚でまとめて出すとき |
| `created_at` | `timestamptz` | 不可 | — |

### 2.2 `editions`

商品としての版。**「販売中」の列も、発売時刻の列も持たない**（[ADR-0052](../../decisions/0052-listing-release-snapshots.md)、N5）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：10 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キー |
| `work_id` | `uuid` | 不可 | `works` |
| `layout_kind` | `text` | 不可 | `reflow`・`fixed` |
| `live_release_id` | `uuid` | 可 | いま店に出すコピー。`listing_releases` |
| `next_block_id` | `bigint` | 不可 | 次に振る `block_id`。戻さない（[ADR-0015](../../decisions/0015-block-identity-and-character-mapping.md)） |
| `weight_version` | `integer` | 不可 | 標準ページの重みの表。最初の公開から変えない（[ADR-0017](../../decisions/0017-standard-page-boundaries-and-carry-over.md)） |
| `sample_bp` | `integer` | 不可 | 試し読みの率。既定 1000。`CHECK (BETWEEN 500 AND 2000)`（P12） |
| `protection` | `text` | 不可 | `protected`・`unprotected`。既定は P5 |
| `in_subscription` | `boolean` | 不可 | 読み放題に入れるか |

- 1 つの作品で `in_subscription` が真の版は 1 つまで（部分一意索引。[ADR-0058](../../decisions/0058-lifetime-count-at-close.md)）。
- `weight_version` は、最初の公開後の更新をトリガーで拒否する。

### 2.3 `release_schedules`

**発売時刻の正本。** 変更のたびに 1 行足す。現在の値は、版ごとに `schedule_no` の最も大きい行。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 15 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `schedule_no` | `integer` | 不可 | 主キーの 2 つ目。1 から |
| `release_at` | `timestamptz` | 不可 | 分の単位。既定は日本の時刻の 0 時 |
| `change_kind` | `text` | 不可 | `initial`・`earlier`・`postponed`・`cancelled` |
| `changed_by` | `text` | 不可 | 作者の担当者か、運用者の `operator_ref` |
| `locked_at` | `timestamptz` | 可 | 72 時間前に固めた時刻 |
| `confirmed_after_failover_at` | `timestamptz` | 可 | 大阪への切り替え後に確認した時刻（[ADR-0076](../../decisions/0076-osaka-standby-and-publish-after-copy.md)） |
| `created_at` | `timestamptz` | 不可 | — |

- 追記だけ。`locked_at` と `confirmed_after_failover_at` だけ、空から 1 回書ける。
- `postponed` は版ごとに 2 行まで、最初の時刻から 180 日まで。
- 現在の `release_at` の 72 時間前を過ぎたら、作者の行を拒否する。10 分前を過ぎたら `cancelled` だけを受ける（[ADR-0047](../../decisions/0047-release-judgement-and-trusted-time.md)）。

### 2.4 `listing_releases`

審査する組のコピー。作った後は中身を変えない。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 40 万＋年 15 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `release_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | `editions` |
| `release_no` | `integer` | 不可 | 版の中の番号 |
| `content_rev` | `integer` | 不可 | `content_revisions` |
| `metadata_rev` | `integer` | 不可 | `metadata_revisions` |
| `sample_rev` | `integer` | 不可 | `sample_revisions` |
| `age_class` | `text` | 不可 | `general`・`advisory`・`adult` |
| `ai_declared` | `text[]` | 不可 | `text`・`image`・`translation`。空も可（P19） |
| `state` | `text` | 不可 | `draft`・`checking`・`needs_fix`・`confirm`・`in_review`・`approved`・`rejected`・`live`・`superseded` |
| `version` | `integer` | 不可 | 条件付きの更新に使う |

- `(edition_id, release_no)` で一意。
- 版ごとに `in_review` は 1 つ、`live` は 1 つ（部分一意索引）。
- `draft` を出た後の、`state` と `version` のほかの列の更新をトリガーで拒否する（PROP-PUB-001）。

### 2.5 `metadata_revisions`

題、説明、表紙。飾りのない文字だけを受ける。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 20 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `metadata_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `title` | `text` | 不可 | 題 |
| `title_reading` | `text` | 不可 | 読み。並べ替えに使う |
| `contributors` | `jsonb` | 不可 | 著者の名前、読み、役割の並び |
| `description` | `text` | 不可 | 説明 |
| `isbn` | `text` | 可 | 電子の本 |
| `print_isbn` | `text` | 可 | 紙のページの元の本 |
| `cover_sha256` | `bytea` | 不可 | 表紙の画像 |
| `categories` | `text[]` | 不可 | 分類 |

### 2.6 `sample_revisions`

試し読みの範囲（[ADR-0055](../../decisions/0055-sample-package-boundary.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 25 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `sample_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `content_rev` | `integer` | 不可 | `content_revisions` |
| `sample_bp` | `integer` | 不可 | 作った時の率 |
| `end_block_id` | `bigint` | 不可 | 範囲の最後のまとまり |
| `std_page_count` | `integer` | 不可 | 範囲の標準ページ |

### 2.7 `rights_grants`

配信してよい根拠と期間（[ADR-0053](../../decisions/0053-rights-grants-and-evidence.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 12 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `grant_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | `editions` |
| `basis` | `text` | 不可 | `own_work`・`digital_publication_right`・`licence`・`protection_ended` |
| `covers_distribution` | `boolean` | 不可 | 配信を含むか |
| `territories` | `text[]` | 不可 | 地域 |
| `starts_at` | `timestamptz` | 不可 | — |
| `end_kind` | `text` | 不可 | `date`・`open_ended`・`unspecified` |
| `ends_at` | `timestamptz` | 可 | `date` のときだけ |
| `post_term_redownload` | `text` | 不可 | 契約の終わりの後の再ダウンロードの条項（L1） |
| `accessible_text` | `text` | 可 | 電子データの提供の許可。空を「許す」と読まない（L5） |
| `evidence_level` | `text` | 不可 | `E1`・`E2`・`E3` |
| `evidence_ref` | `text` | 可 | 権利の書類の番号 |
| `confirmed_by` | `text` | 可 | 運用者 |

- `end_kind = 'date'` と `ends_at` の有無を CHECK で合わせる。
- 販売中の版には、現在の時刻に有効で `covers_distribution` が真の行が 1 つ以上ある（DT-PUB の 2。計算側で確認する）。

### 2.8 `edition_payees`

版の取り分を分ける相手。共著のための割合。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 11 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `effective_month` | `date` | 不可 | 主キーの 2 つ目。次の月の初めから効く |
| `author_account_id` | `uuid` | 不可 | 主キーの 3 つ目 |
| `share_bp` | `integer` | 不可 | 万分率 |

- 同じ版と月の `share_bp` の和は 10000（遅らせた制約トリガー）。

### 2.9 `price_schedules`

値段の予定表（[ADR-0054](../../decisions/0054-price-schedule-and-pricing-model.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 40 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `price_id` | `uuid` | 不可 | 主キー。注文が送信時の行を指す |
| `edition_id` | `uuid` | 不可 | `editions` |
| `price_jpy` | `integer` | 不可 | 税込みの円。0 か 100〜20000 |
| `is_discount` | `boolean` | 不可 | 値引きか |
| `starts_at` | `timestamptz` | 不可 | — |
| `ends_at` | `timestamptz` | 可 | 値引きのときだけ |
| `pricing_actor` | `text` | 不可 | `publisher`・`platform`（L6） |
| `reason` | `text` | 不可 | — |

- 値引きの期間は `EXCLUDE USING gist (edition_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (is_discount)`。
- `starts_at` を過ぎた行の更新と削除を拒否する（PROP-PRICE）。

### 2.10 `royalty_schedules`

売れた本の取り分の率。税抜きの 70% を入れる（P15。2026-12-23 に PM が決定。L7・L8 の結論で見直す）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数十。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `contract_type` | `text` | 不可 | 主キーの 1 つ目 |
| `effective_from` | `date` | 不可 | 主キーの 2 つ目 |
| `rate_bp` | `integer` | 不可 | 税抜きの額に掛ける |

### 2.11 `review_decisions`

審査の結論。エージェントは書けない（[ADR-0013](../../decisions/0013-agent-boundaries.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 15 万/年。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `decision_id` | `uuid` | 不可 | 主キー |
| `release_id` | `uuid` | 不可 | `listing_releases` |
| `outcome` | `text` | 不可 | `approved`・`rejected` |
| `decided_by` | `text` | 不可 | 運用者。規則なら `rule:<番号>` |
| `second_reviewer` | `text` | 可 | 2 人目 |
| `guideline_code` | `text` | 可 | 拒否した時の項目 |
| `note_to_author` | `text` | 可 | 箇所と直し方 |
| `created_at` | `timestamptz` | 不可 | — |

- 追記だけ。`rejected` なら `guideline_code` は NOT NULL。

### 2.12 `intake_batches`

出版社の、まとめての入稿。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数千。分割：しない。保持：2 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `batch_id` | `uuid` | 不可 | 主キー |
| `author_account_id` | `uuid` | 不可 | 出版社 |
| `manifest_sha256` | `bytea` | 不可 | 一覧のファイル |
| `dry_run` | `boolean` | 不可 | 「試し」 |
| `row_count` | `integer` | 不可 | 1000 まで |
| `state` | `text` | 不可 | `checking`・`uploading`・`converting`・`done` |

### 2.13 `intake_rows`

一覧の 1 行。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数十万。分割：しない。保持：2 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `publisher_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `external_ref` | `text` | 不可 | 主キーの 2 つ目。出版社側の番号 |
| `batch_id` | `uuid` | 不可 | 最後に送った回 |
| `source_sha256` | `bytea` | 可 | 同じなら変換をやり直さない |
| `edition_id` | `uuid` | 可 | できた版 |
| `state` | `text` | 不可 | — |
| `error_code` | `text` | 可 | — |

### 2.14 `text_fingerprints`

本文の重なりの印。本文は戻せない。間引きの率は仮（9 節）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 3,000 万。分割：しない。保持：版がある間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `window_hash` | `bigint` | 不可 | 主キーの 1 つ目。40 文字のウィンドウの要約の値 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 3 つ目 |

- 値が 256 で割り切れるウィンドウだけを持つ（1 冊 12 万字で約 470 行）。

### 2.15 `edition_accessibility_reports`

売り場に出す、読み上げの情報。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 25 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `is_text` | `boolean` | 不可 | 文字の本か |
| `image_count` | `integer` | 不可 | — |
| `described_image_count` | `integer` | 不可 | 説明のある画像 |
| `transcript_page_count` | `integer` | 不可 | 書き起こしのあるページ |
| `nav_item_count` | `integer` | 不可 | — |

### 2.16 `listen_permissions`

アプリの「聞く」を許すか。OS の読み上げソフトには効かない（[ADR-0011](../../decisions/0011-speech-and-accessibility.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 11 万。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `starts_at` | `timestamptz` | 不可 | 主キーの 2 つ目 |
| `allowed` | `boolean` | 不可 | — |
| `decided_by` | `text` | 不可 | — |

### 2.17 `reading_corrections`

読みの修正の提案。**送った人を持たない。**

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：想定 年 数万。分割：しない。保持：採否から 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `correction_id` | `uuid` | 不可 | 主キー |
| `edition_id` | `uuid` | 不可 | `editions` |
| `term` | `text` | 不可 | 語 |
| `proposed_reading` | `text` | 不可 | 案 |
| `state` | `text` | 不可 | `proposed`・`accepted`・`rejected` |
| `speech_rev` | `integer` | 可 | 入れた読みの一覧 |
