# Data model: クローラー

ジョブと URL、結果、全テナントで共有するホストの列、robots.txt のコピー、所有の確認。振る舞いは [crawler.md](../crawler.md)、方針は [ADR-0011](../../decisions/0011-crawler-identity-and-politeness.md)・[ADR-0074](../../decisions/0074-crawl-host-lane-and-fair-turns.md)・[ADR-0075](../../decisions/0075-robots-interpretation-and-usage-preferences.md)・[ADR-0077](../../decisions/0077-site-ownership-and-owner-lane.md)。

- **表は 2 つの組に分かれる。** テナントの組（ジョブ、URL、結果）と、相手のサイトの組（ホストの列、robots.txt）である。相手のサイトの組には、どのテナントが読んでいるかを書かない。
- リンクと中身は VM の申告である。DT-CRL-003 を通ったものだけが `crawl_urls` に入る。

## 1. ER 図

```mermaid
erDiagram
    crawl_jobs ||--o{ crawl_job_hosts : "visits"
    crawl_jobs ||--o{ crawl_urls : "queues"
    crawl_urls ||--o| crawl_results : "fetched as"
    crawl_host_lanes ||--o{ crawl_host_turns : "shared by"
    site_verifications ||--o{ crawl_host_lanes : "opens owner lane"
    robots_cache ||--o{ crawl_host_lanes : "sets interval"
    crawl_jobs {
        uuid tenant_id PK
        uuid job_id PK
        text status
        timestamptz results_expire_at
    }
    crawl_job_hosts {
        uuid tenant_id PK
        uuid job_id PK
        text host PK
        text ended_reason
    }
    crawl_urls {
        uuid tenant_id PK
        uuid job_id PK
        bytea url_hash PK
        text status
    }
    crawl_results {
        uuid tenant_id PK
        uuid job_id PK
        bytea url_hash PK
        smallint http_status
        boolean suspect
    }
    crawl_host_lanes {
        text host PK
        text lane PK
        smallint slot_no PK
        timestamptz next_allowed_at
        timestamptz lease_until
        integer pages_today
    }
    crawl_host_turns {
        uuid tenant_id PK
        text host PK
        timestamptz last_served_at
    }
    site_verifications {
        uuid tenant_id PK
        text host PK
        text status
    }
    robots_cache {
        text origin PK
        timestamptz expires_at
        text result
    }
```

## 2. 表

### 2.1 `crawl_jobs`

ジョブ 1 つに 1 行。

- 書き込み元：`job-service`。見える範囲：テナント。区分 C。
- 保持：90 日。S1 の量：1 日 約 1 万行（1 ジョブ 100 ページと仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `job_id` | `uuid` | NOT NULL | 主キー。UUIDv7 |
| `start_url` | `text` | NOT NULL | 2,048 字まで。クエリ文字列を含みうる |
| `scope` | `jsonb` | NOT NULL | ホストの範囲、含む・除くパターン、追加した部品のホスト（200 まで） |
| `purposes` | `text[]` | NOT NULL | `search`・`ai_use`・`ai_train` から 1 つ以上。既定なし |
| `page_limit` | `integer` | NOT NULL | 既定 100、最大 30,000 |
| `max_age_seconds` | `integer` | NOT NULL | 前の結果を使う幅。既定 86,400、0〜604,800 |
| `status` | `text` | NOT NULL | `queued`・`running`・`held`・`completed`・`canceled`・`stopped`・`expired`・`rejected`（DT-CRL-004） |
| `reason` | `text` | NULL | 画面に出すだけ。`held` から戻す判断には使わない |
| `created_at` | `timestamptz` | NOT NULL | |
| `finished_at` | `timestamptz` | NULL | |
| `results_expire_at` | `timestamptz` | NULL | 終わりから 14 日（`legal.crawl_result_retention_days`） |

- 終わりの状態から変わる更新をトリガーで拒否する。待ちと走っているものは 1 テナントに 20 まで。

### 2.2 `crawl_job_hosts`

ジョブとホストの組。続けて拒否された数で、そのジョブでのそのホストを終える（DT-CRL-002）。

- 書き込み元：`job-service`。見える範囲：テナント。区分 M。
- 保持：`crawl_urls` と同じ区画で消す。S1 の量：1 日 約 3 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `job_id` | `uuid` | NOT NULL | 主キー。パーティションキー |
| `host` | `text` | NOT NULL | 主キー |
| `pages` | `integer` | NOT NULL | |
| `consecutive_blocked` | `smallint` | NOT NULL | 5 で終える |
| `ended_reason` | `text` | NULL | `blocked`・`robots`・`retry_after_too_long`・`crawl_delay_too_long`・`denylisted` |

### 2.3 `crawl_urls`

待ちと、判定結果。

- 書き込み元：`job-service`。見える範囲：テナント。区分 T。
- 保持：ジョブを作った日から 22 日。作った日で分ける。S1 の量：1 日 約 300 万行（読む 100 万と、読まない 200 万。仮定）。22 日で約 6,600 万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `job_id` | `uuid` | NOT NULL | 主キー。パーティションキー。UUIDv7 の範囲 |
| `url_hash` | `bytea` | NOT NULL | 主キー。正規化した URL の SHA-256 |
| `url` | `text` | NOT NULL | |
| `host` | `text` | NOT NULL | |
| `depth` | `smallint` | NOT NULL | |
| `status` | `text` | NOT NULL | `queued`・`fetching`・`done`・`skipped`・`disallowed`・`blocked`・`errored` |
| `outcome` | `text` | NULL | DT-CRL-002・DT-CRL-003 の理由 |
| `attempts` | `smallint` | NOT NULL | 3 まで |
| `lease_epoch` | `bigint` | NULL | 開いた時のリースの番号。違う番号の結果は捨てる |
| `content_hash` | `bytea` | NULL | |
| `duplicate_of` | `bytea` | NULL | 同じジョブの `url_hash` |
| `usage_preference` | `text` | NULL | `allowed`・`denied`・`no_preference` |

- 待ちはページの上限の 10 倍まで。超えた分は数だけを `crawl_jobs` の結果に残す。
- 索引：`(tenant_id, job_id, host) WHERE status = 'queued'`。
- 22 日は、ジョブ 7 日、結果 14 日、消す余り 1 日の合計である。結果の中身は、行より先に `results_expire_at` で消す。

### 2.4 `crawl_results`

読んだページの結果。中身は S3。

- 書き込み元：`job-service`。見える範囲：テナント。区分 T。
- 保持：中身はジョブの終わりから 14 日。行は `crawl_urls` と同じ区画。S1 の量：1 日 100 万行。中身は 60 GB/日、14 日で 840 GB。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `job_id` | `uuid` | NOT NULL | 主キー。パーティションキー |
| `url_hash` | `bytea` | NOT NULL | 主キー |
| `session_id` | `uuid` | NULL | 読んだ VM のセッション。前の結果を使ったら NULL |
| `reused_from_job_id` | `uuid` | NULL | 同じテナントの前のジョブ |
| `s3_key` | `text` | NULL | 中身を消したら NULL |
| `wrapped_key` | `bytea` | NULL | |
| `key_version` | `integer` | NULL | |
| `formats` | `text[]` | NOT NULL | |
| `http_status` | `smallint` | NOT NULL | VM の申告 |
| `fetched_at` | `timestamptz` | NOT NULL | |
| `blocked_subresources` | `jsonb` | NOT NULL | 止めたホストと数 |
| `partial` | `boolean` | NOT NULL | 部品が 200 を超えた |
| `suspect` | `boolean` | NOT NULL | 破られた疑いのある VM が返した |

- **テナントをまたいで使い回さない。** `reused_from_job_id` は複合の外部キーと同じ条件（同じ `tenant_id`）を、書く関数で確認する。
- 索引：`(session_id)`。隔離の侵害の疑いで、`suspect` を付ける相手を引く。

### 2.5 `crawl_host_lanes`

ホストごとの順番の列。全テナントの合計で数える（[ADR-0074](../../decisions/0074-crawl-host-lane-and-fair-turns.md)）。

- 書き込み元：`job-service`。見える範囲：運用。区分 M。
- 保持：使わなくなって 90 日。S1 の量：約 10 万行（仮定）。1 ページに 2 回の更新。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `host` | `text` | NOT NULL | 主キー。`http` と `https` を合わせる。小文字、Punycode |
| `lane` | `text` | NOT NULL | 主キー。`default` か、所有者の列の `owner:<tenant_id>` |
| `slot_no` | `smallint` | NOT NULL | 主キー。`default` は 0 だけ。所有者の列は 0〜4 |
| `enabled` | `boolean` | NOT NULL | 所有者の列は 2 つから始め、誤りがなければ増やし、誤りで半分にする（[ADR-0077](../../decisions/0077-site-ownership-and-owner-lane.md)） |
| `interval_ms` | `integer` | NOT NULL | `default` は 1,000 以上、60,000 まで。所有者は 0 |
| `next_allowed_at` | `timestamptz` | NOT NULL | |
| `lease_epoch` | `bigint` | NOT NULL | 取るたびに 1 増える |
| `lease_until` | `timestamptz` | NULL | 60 秒 |
| `backoff_level` | `smallint` | NOT NULL | |
| `paused_until` | `timestamptz` | NULL | 429・503 の待ち。全テナントに効く |
| `pause_reason` | `text` | NULL | |
| `day` | `date` | NOT NULL | 日本時間 |
| `pages_today` | `integer` | NOT NULL | `default` は 1 万まで |

- `CHECK (lane <> 'default' OR (slot_no = 0 AND interval_ms >= 1000))`。
- 取るのは 1 つの `UPDATE`。`enabled`、`next_allowed_at`、`lease_until`、`paused_until`、`pages_today` をすべて確認する。時刻は DB の時計を使う。
- `default` の行に、テナントの ID も URL も書かない。

### 2.6 `crawl_host_turns`

どのテナントの番か。最後に順番が来た時刻が最も古いテナントを選ぶ。

- 書き込み元：`job-service`。見える範囲：テナント。区分 M。
- 保持：使わなくなって 7 日。S1 の量：数万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `host` | `text` | NOT NULL | 主キー |
| `last_served_at` | `timestamptz` | NULL | |
| `waiting` | `integer` | NOT NULL | 待ちの URL の数 |
| `day` | `date` | NOT NULL | |
| `pages_today` | `integer` | NOT NULL | 5,000 まで |

- 順番を選ぶ役だけが、`next_tenant_for_host(host)` でテナントをまたいで読む。テナントには、自分の待ちの見込みだけを 5 分の単位で表示する。

### 2.7 `robots_cache`

robots.txt のコピー。オリジンごと（[ADR-0075](../../decisions/0075-robots-interpretation-and-usage-preferences.md)）。

- 書き込み元：`job-service`（取るのは DB の権限のない `robots-fetcher`）。見える範囲：運用。区分 U。
- 保持：期限から 7 日。S1 の量：約 15 万行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `origin` | `text` | NOT NULL | 主キー。方式、ホスト、ポート |
| `fetched_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NOT NULL | 1〜24 時間。24 時間を過ぎたコピーは使わない |
| `result` | `text` | NOT NULL | `rules`・`no_rules`・`disallow_all` |
| `reason` | `text` | NULL | DT-CRL-001 の行 |
| `rules` | `jsonb` | NULL | 1 万行まで。元の文は持たない |
| `parser_version` | `integer` | NOT NULL | 変わったら取り直す |
| `retry_after` | `timestamptz` | NULL | |

### 2.8 `site_verifications`

所有の確認（[ADR-0077](../../decisions/0077-site-ownership-and-owner-lane.md)）。

- 書き込み元：`job-service`。見える範囲：テナント。区分 C。
- 保持：外してから 90 日。S1 の量：約 1,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `host` | `text` | NOT NULL | 主キー |
| `method` | `text` | NOT NULL | `dns`・`file` |
| `token` | `text` | NOT NULL | 128 ビットの乱数。公開の場所に置く値なのでシークレットではない |
| `covers_subdomains` | `boolean` | NOT NULL | 登録可能なドメインを DNS で確認したときだけ真 |
| `status` | `text` | NOT NULL | `pending`・`verified`・`failed`・`expired` |
| `verified_at`・`last_checked_at` | `timestamptz` | NULL | 24 時間ごとに確認し直す |
| `failures` | `smallint` | NOT NULL | 2 で所有者の列を閉じる |
