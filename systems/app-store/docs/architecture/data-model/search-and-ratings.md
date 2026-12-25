# Data model: 検索・順位・評価

検索の状態、ランキング、使われ方のチケット、検索履歴、評価、レビュー、不正のイベントと判断。振る舞いは [search-and-ranking.md](../search-and-ranking.md) と [ratings-and-reviews.md](../ratings-and-reviews.md)。

- 検索用索引（OpenSearch）と、店に出してよいかの印（Valkey）は、`catalog` から作り直せるキャッシュである。
- 不正のイベントの `actor_ref` などは HMAC で、鍵は `integrity-service` だけが持つ。`account_id` と `actor_ref` を並べて持つ表はない。
- 順位の材料に、支払いの経路・料率・自社のアプリかどうかを入れない。その列も作らない（[ADR-0011](../../decisions/0011-search-ranking-and-review-integrity.md)）。

## 1. ER 図

検索とランキング

```mermaid
erDiagram
    apps ||--o{ app_search_state : "国ごと"
    ranking_weight_versions ||--o{ chart_runs : "重み"
    chart_runs ||--o{ chart_entries : "200 位"
    apps ||--o{ chart_entries : "載る"
    apps ||--o{ usage_tickets : "1 ビット"
    generic_terms }o--o{ app_search_state : "一般の語"

    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    app_search_state {
        uuid app_id PK, FK
        char storefront PK
        bigint search_version
        integer acq_30d
    }
    ranking_weight_versions {
        integer version PK
        bytea bundle_hash
    }
    chart_runs {
        uuid chart_run_id PK
        text kind
        text category_id
        timestamptz as_of
    }
    chart_entries {
        uuid chart_run_id PK, FK
        integer position PK
    }
    usage_tickets {
        bytea ticket_hash PK
        date cohort_week
        boolean result
    }
    generic_terms {
        char storefront PK
        text term_key PK
        integer version
    }
```

評価と不正

```mermaid
erDiagram
    apps ||--o{ ratings : "星"
    ratings ||--o| reviews : "文"
    reviews ||--o| review_replies : "返信"
    reviews ||--o{ review_reports : "通報"
    reviews ||--o| review_removal_appeals : "書いた人の異議"
    apps ||--o{ rating_resets : "数え直しの起点"
    apps ||--o{ rating_aggregates : "平均"
    integrity_events ||--o{ integrity_decisions : "判断"
    count_runs |o--o{ integrity_decisions : "数え直し"
    apps ||--o{ integrity_actions : "措置"

    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    ratings {
        uuid rating_id PK
        uuid app_id FK
        smallint stars
        text last_integrity_state
    }
    reviews {
        uuid review_id PK
        uuid rating_id FK
        text reviewer_handle
        text state
    }
    review_replies {
        uuid review_id PK, FK
        text state
    }
    review_reports {
        uuid report_id PK
        uuid review_id FK
        text reporter_kind
    }
    review_removal_appeals {
        uuid review_id PK, FK
        text state
        timestamptz due_at
    }
    rating_resets {
        uuid app_id PK, FK
        char storefront PK
        uuid version_id PK, FK
        timestamptz reset_at
    }
    rating_aggregates {
        uuid app_id PK, FK
        char storefront PK
        numeric displayed_average
        timestamptz computed_at
    }
    integrity_events {
        date occurred_on PK
        uuid event_id PK
        text kind
        integer ref_key_version
    }
    integrity_decisions {
        date occurred_on PK, FK
        uuid event_id PK, FK
        integer decision_seq PK
        text state
    }
    count_runs {
        uuid run_id PK
        integer rules_version
        text status
    }
    integrity_actions {
        uuid integrity_action_id PK
        uuid app_id FK
        text level
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `app_search_state`

索引の元。国ごと。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：public。
- 量：約 5 万行。保持：アプリがある間。取り下げても消さない。消すと番号が 1 に戻り、もう一度出した時の書き込みが索引に拒否される。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `storefront` | `char(2)` | 不可 | 主キー |
| `search_version` | `bigint` | 不可 | 索引の書き込みの順番。古いものを捨てる。中身を読む前に、同じトランザクションで上げる（[ADR-0079](../../decisions/0079-search-index-per-storefront.md)） |
| `name_key`・`name_main_key` | `text` | 不可 | 正規化した名前。似た名前を見つける |
| `acq_30d` | `integer` | 不可 | 数えた入手の 30 日の数 |
| `usage_rate` | `numeric(5,4)` | 可 |  |
| `last_quality_update_at` | `timestamptz` | 可 |  |

- 索引：`(storefront, name_main_key)`。

### 2.2 `generic_terms`

一般の語。名前の完全一致を特別に扱わない。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：public。
- 量：5,000 行まで。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `storefront` | `char(2)` | 不可 | 主キー |
| `term_key` | `text` | 不可 | 主キー |
| `version` | `integer` | 不可 |  |
| `reason` | `text` | 不可 |  |

### 2.3 `ranking_weight_versions`

順位の重みのバージョン。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：public。
- 量：年に数十行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `integer` | 不可 | 主キー |
| `bundle_hash` | `bytea` | 不可 |  |
| `approved_by` | `text[]` | 不可 |  |
| `active_from` | `timestamptz` | 可 |  |

### 2.4 `chart_runs`

ランキングの 1 回分。1 時間ごと。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：public。
- 量：約 1,500 行/日（30 分類 × 2 種類 × 24）。保持：13 か月（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `chart_run_id` | `uuid` | 不可 | 主キー |
| `storefront` | `char(2)` | 不可 |  |
| `kind` | `text` | 不可 | `free`・`paid` |
| `category_id` | `text` | 不可 |  |
| `as_of` | `timestamptz` | 不可 | ここまでのイベントで作った |
| `rules_version`・`weights_version` | `integer` | 不可 | 外部キー |
| `status` | `text` | 不可 | `built`・`published`・`held`（前の回と違いすぎる） |

### 2.5 `chart_entries`

順位。200 位まで。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：public。
- 量：約 30 万行/日。保持：`chart_runs` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `chart_run_id` | `uuid` | 不可 | 主キー。外部キー |
| `position` | `integer` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `score` | `numeric(12,6)` | 不可 |  |

- `(chart_run_id, app_id)` で一意。月ごとに区切る。

### 2.6 `usage_tickets`

使われ方を匿名で返すチケット。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：telemetry。
- 量：約 140 万行/日（新しい入手に 1 枚）。保持：60 日（想定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ticket_hash` | `bytea` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `storefront` | `char(2)` | 不可 |  |
| `cohort_week` | `date` | 不可 |  |
| `result` | `boolean` | 可 | 28 日後も、直近 14 日に 2 日以上開いたか |
| `redeemed_week` | `date` | 可 | 日ではなく週だけを残す |

- **アカウント、端末、注文の列を置かない。** `legal.usage_signal` が空の間は 1 行も書かない。

### 2.7 `search_history`

本人の検索履歴。

- 置き場所：`catalog`。書き込み元：`search-service`。区分：subject。
- 量：約 430 万行/日。90 日で 約 3.9 億行。保持：90 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 不可 | 主キー。別のクラスタの ID（外部キーなし） |
| `searched_on` | `date` | 不可 | 主キー。分ける鍵 |
| `history_id` | `uuid` | 不可 | 主キー |
| `query_enc` | `bytea` | 不可 |  |
| `searched_at` | `timestamptz` | 不可 |  |

- 書くのは `storefront-api`。本人のリクエストの関数だけが読む。順位・おすすめの学び・運用者の画面から読めない。
- 日ごとに分け、古い区切りを消す。本人が消したら行を消す。

### 2.8 `ratings`

星の評価。1 人 1 アプリに 1 つ。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：linkage。
- 量：約 1.5 万行/日。保持：本人が消すか、退会まで。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rating_id` | `uuid` | 不可 | 主キー |
| `account_id` | `uuid` | 不可 | 別のクラスタの ID（外部キーなし）。**開発者に表示しない**  |
| `app_id` | `uuid` | 不可 | 外部キー。`(account_id, app_id)` で一意 |
| `storefront` | `char(2)` | 不可 |  |
| `stars` | `smallint` | 不可 | 1〜5 |
| `version_id` | `uuid` | 不可 | 外部キー |
| `rated_at` | `timestamptz` | 不可 |  |
| `last_integrity_state` | `text` | 不可 | `counted`・`held`・`excluded` のコピー |

### 2.9 `reviews`

レビューの文。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：public。
- 量：約 5,000 行/日（想定）。保持：消した・取り下げた文は 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `review_id` | `uuid` | 不可 | 主キー |
| `rating_id` | `uuid` | 不可 | 外部キー。一意 |
| `reviewer_handle` | `text` | 不可 | アプリごとに違う表示名。開発者に渡すのはこれだけ |
| `title`・`body` | `text` | 不可 |  |
| `state` | `text` | 不可 | `checking`・`scheduled`・`pending_review`・`published`・`removed`・`withdrawn` |
| `publish_at` | `timestamptz` | 可 |  |
| `removal_reason` | `text` | 可 |  |
| `decided_by` | `text` | 可 |  |

### 2.10 `review_replies`

開発者の返信。1 つのレビューに 1 つ。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：public。
- 量：約 1,000 行/日。保持：レビューと同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `review_id` | `uuid` | 不可 | 主キー。外部キー |
| `body` | `text` | 不可 |  |
| `state` | `text` | 不可 |  |
| `replied_by_role` | `text` | 不可 | 人の名前は出さない |
| `updated_at` | `timestamptz` | 不可 |  |

### 2.11 `review_reports`

レビューへの通報。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：linkage。
- 量：約 500 行/日。保持：1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `report_id` | `uuid` | 不可 | 主キー |
| `review_id` | `uuid` | 不可 | 外部キー |
| `reporter_kind` | `text` | 不可 | `buyer`・`developer` |
| `reporter_ref` | `bytea` | 不可 | HMAC。同じ人の重なりを見る |
| `reason` | `text` | 不可 |  |
| `outcome` | `text` | 可 |  |

### 2.12 `review_removal_appeals`

消されたレビューを書いた人の異議。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：linkage。
- 量：月に数百行。保持：1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `review_id` | `uuid` | 不可 | 主キー。外部キー |
| `state` | `text` | 不可 | `filed`・`upheld`・`overturned` |
| `statement_enc` | `bytea` | 不可 |  |
| `filed_at` | `timestamptz` | 不可 | 消してから 30 日以内 |
| `due_at` | `timestamptz` | 不可 | 7 日 |
| `decided_by` | `text` | 可 | 消した担当と違う（トリガー） |

- 書いた人は `ratings.account_id` から引く。開発者はこの表を読めない。

### 2.13 `rating_resets`

開発者が平均を数え直し始めた点。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：public。
- 量：年に数千行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `storefront` | `char(2)` | 不可 | 主キー |
| `version_id` | `uuid` | 不可 | 主キー。外部キー |
| `reset_at` | `timestamptz` | 不可 |  |
| `undone_at` | `timestamptz` | 可 |  |

### 2.14 `rating_aggregates`

平均と星ごとの数。1 時間ごとの足し込みと、1 日 1 回の再計算。

- 置き場所：`catalog`。書き込み元：`review-writer`。区分：public。
- 量：約 5 万行。保持：最新。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `storefront` | `char(2)` | 不可 | 主キー |
| `star_counts` | `bigint[]` | 不可 | 星ごとの実際の件数 |
| `weighted_counts` | `numeric(14,4)[]` | 不可 | 日数で重みを付けた件数 |
| `displayed_average` | `numeric(2,1)` | 可 | 数え直しの後の平均。重みが 5 件に届かなければ NULL |
| `ranking_average` | `numeric(6,4)` | 不可 | 数え直しに関係しない平均。順位だけに使う |
| `computed_at` | `timestamptz` | 不可 |  |

### 2.15 `integrity_events`

初めての入手・チケットの発行・評価・レビューの、数えるかを決めるイベント。番号は隠す。

- 置き場所：`catalog`。書き込み元：`integrity-service`。区分：linkage。
- 量：約 145 万行/日。35 日で 約 5,100 万行。保持：`catalog` に 35 日、S3（Parquet）に 13 か月。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `occurred_on` | `date` | 不可 | 主キー。分ける鍵 |
| `event_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `acquisition`・`usage_ticket`・`rating`・`review` |
| `app_id` | `uuid` | 不可 | 外部キー |
| `actor_ref`・`device_ref_i`・`instrument_ref` | `bytea` | 可 | HMAC |
| `ref_key_version` | `integer` | 不可 | 鍵は 13 か月で替える |
| `features` | `jsonb` | 不可 | 時刻の間隔、端末の新しさなど |

- 日ごとに分け、35 日で外す。

### 2.16 `integrity_decisions`

数えるかの判断。追加するだけ。

- 置き場所：`catalog`。書き込み元：`integrity-service`。区分：linkage。
- 量：約 150 万行/日。保持：イベントと同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `occurred_on` | `date` | 不可 | 主キー。外部キー |
| `event_id` | `uuid` | 不可 | 主キー。外部キー |
| `decision_seq` | `integer` | 不可 | 主キー。最後の行が現在の判断 |
| `state` | `text` | 不可 | `counted`・`held`・`excluded` |
| `rule_id` | `text` | 不可 |  |
| `rules_version` | `integer` | 不可 |  |
| `decided_by` | `text` | 不可 | `rule`・`staff`・`appeal` |
| `run_id` | `uuid` | 可 | 外部キー |
| `held_until` | `timestamptz` | 可 | 72 時間 |

### 2.17 `count_runs`

数え直しの 1 回分。

- 置き場所：`catalog`。書き込み元：`integrity-service`。区分：public。
- 量：月に数回。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `run_id` | `uuid` | 不可 | 主キー |
| `rules_version` | `integer` | 不可 |  |
| `scope` | `jsonb` | 不可 |  |
| `diff_summary` | `jsonb` | 不可 | 前との違い |
| `approved_by` | `text` | 可 |  |
| `status` | `text` | 不可 | `shadow`・`approved`・`applied`・`discarded` |

### 2.18 `integrity_actions`

順位と評価の措置 I0〜I3。

- 置き場所：`catalog`。書き込み元：`integrity-service`。区分：submission。
- 量：月に数百行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `integrity_action_id` | `uuid` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー |
| `level` | `text` | 不可 | `I0`〜`I3` |
| `reason` | `text` | 不可 |  |
| `actor` | `text` | 不可 |  |
| `notified_at` | `timestamptz` | 可 | I1 から通知する |
| `expires_at` | `timestamptz` | 可 |  |
| `reversed_at` | `timestamptz` | 可 |  |

## 3. 表の外

| 置き場所 | 中身 | 失ったとき |
| --- | --- | --- |
| OpenSearch `apps_jp` | 索引。約 1 GB。`search_version` を外のバージョンとして使う | 空の索引に、`app_search_state` と掲載情報から入れる。地域を切り替えた時も同じ |
| Valkey `storefrontVisible:<app_id>` | 店に出してよいか。30 秒で捨てる | `releases` と措置から作り直す。ないとき、引けない間は `catalog` を読む |
| S3 `integrity/dt=…/`（Parquet） | 35 日より古いイベントと判断。`actor_ref` のまま | 作り直せない。大阪へコピーする |

## 4. 決めたこと

- `integrity_actions` の主キーを `integrity_action_id` にした（元の案は `action_id`）。`enforcement_actions.action_id` と混ざるためである。
- `integrity_decisions` に `occurred_on` を追加した。イベントと同じ区切りで外すためである。
- `rating_aggregates` を追加した。1 時間ごとの集計（[ADR-0084](../../decisions/0084-displayed-rating-and-reset.md)）を置く表名がなかった。
- `usage_tickets` の 60 日は、この工程で置いた想定である。
