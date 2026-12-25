# Data model: 措置と停止リスト

案件、措置、承認、停止リストの行と公開、通知し、到達率。振る舞いは [enforcement.md](../enforcement.md)。段階・人数は [ADR-0002](../../decisions/0002-stopping-apps-after-release.md) の DT-ENF-001 が正である。

- 状態は `transitionEnforcement()`、一覧は `publishStoplist()` だけが書く。どちらも `enforcement-service` にある。
- 一覧は、効いている `stoplist_rows`（2.5 節）から毎回作り直す。差分を手で書かない。

## 1. ER 図

```mermaid
erDiagram
    enforcement_cases ||--o{ enforcement_actions : "措置"
    enforcement_actions ||--o{ enforcement_events : "遷移"
    enforcement_actions ||--o{ enforcement_approvals : "承認"
    enforcement_actions ||--o{ stoplist_rows : "追加する行"
    stoplist_publications ||--o{ stoplist_rows : "追加した回"
    stoplist_publications ||--o| signing_ledger : "署名の記録"
    signer_registry ||--o{ enforcement_approvals : "署名者"
    enforcement_actions ||--o{ enforcement_notices : "知らせ"
    apps ||--o{ app_impact_stats : "当たる幅"
    stoplist_publications ||--o{ stop_reach : "届いた端末"

    enforcement_cases {
        uuid case_id PK
        text source
        text state
    }
    enforcement_actions {
        uuid action_id PK
        uuid case_id FK
        text level
        text target_kind
        text state
    }
    enforcement_events {
        uuid action_id PK, FK
        integer event_no PK
        text origin
    }
    enforcement_approvals {
        uuid action_id PK, FK
        text direction PK
        text approver_id PK, FK
        text role
        bytea payload_hash
    }
    stoplist_rows {
        uuid row_id PK
        uuid action_id FK
        text row_kind
    }
    stoplist_publications {
        integer epoch PK
        bigint seq PK
        bytea snapshot_hash
        bigint signing_seq
        timestamptz published_at
    }
    signing_ledger {
        bigint signing_seq PK
        text purpose
        text subject_ref
        bytea evidence_hash
        bytea statement_hash
        text result
    }
    signer_registry {
        text signer_id PK
        text role PK
        timestamptz valid_from PK
        timestamptz removed_at
    }
    enforcement_notices {
        uuid action_id PK, FK
        text audience PK
    }
    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    app_impact_stats {
        uuid app_id PK, FK
        uuid build_id PK, FK
        date as_of PK
    }
    stop_reach {
        bytea reach_token PK
        integer epoch
        bigint seq
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `enforcement_cases`

案件。通報、監視、所見、公的機関の求めから開く。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：linkage。
- 量：約 300 行/月（想定）。保持：消さない。バンドルは閉じてから 3 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `case_id` | `uuid` | 不可 | 主キー |
| `source` | `text` | 不可 | `report`・`recheck`・`signature_match`・`monitor`・`authority`・`staff` |
| `subject` | `jsonb` | 不可 | 対象の種類と ID |
| `evidence_refs` | `text[]` | 不可 | 根拠（S3 と所見の ID） |
| `opened_by` | `text` | 不可 | 運用者、または規則の ID |
| `state` | `text` | 不可 | `open`・`closed` |
| `closed_at` | `timestamptz` | 可 | 証拠のバンドルの保持の起点 |

### 2.2 `enforcement_actions`

1 つの措置。段階ごと、対象ごとに 1 行。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：submission。
- 量：約 600 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `action_id` | `uuid` | 不可 | 主キー |
| `case_id` | `uuid` | 不可 | 外部キー |
| `level` | `text` | 不可 | `A0`〜`A6` |
| `purchase_stop` | `boolean` | 不可 | 新しい購入と更新も止めるか |
| `target_kind` | `text` | 不可 | `build`・`manifest`・`app`・`developer_cert`・`signing_key` |
| `target` | `jsonb` | 不可 | 対象の ID と範囲 |
| `reason_code` | `text` | 不可 | 端末に出す理由。文は端末が持つ |
| `safety` | `boolean` | 不可 | 安全の理由か |
| `state` | `text` | 不可 | `draft`・`provisional`・`awaiting_approval`・`canary`・`active`・`confirmed`・`reversed`・`declined`・`aborted` |
| `rows_hash` | `bytea` | 可 | 一覧に追加する・外す行のすべてのハッシュ。A4〜A6 で必須 |
| `impact` | `jsonb` | 可 | 当たる端末・アプリ・支払った人の幅 |
| `lighter_level_reason` | `text` | 可 | 軽い段階で足りない理由。A4〜A6 で必須 |
| `review_due_at` | `timestamptz` | 可 | 72 時間の見直し |
| `provisional_until` | `timestamptz` | 可 | 自動の仮の措置の期限。24 時間まで |
| `row_version` | `bigint` | 不可 |  |

- CHECK：A4〜A6 で `active` になるには `rows_hash` が NOT NULL。`provisional` は A1〜A3 だけ。
- 1 つの措置が足す行は 1,000 まで。
- 強い段階の措置が効いても、前の軽い段階の行は変えない（[enforcement.md](../enforcement.md) の 4.2 節）。
- 効いている措置の読み出し：`(target_kind, target) WHERE state IN ('provisional','active','confirmed')` の索引。

### 2.3 `enforcement_events`

措置の遷移。追記だけ。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：submission。
- 量：約 3,000 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `action_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `actor_id` | `text` | 可 | 自動なら NULL |
| `origin` | `text` | 不可 | `operator`・`rule`・`recovered`（切り替え後に、配った一覧に合わせて追加した・外した行） |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.4 `enforcement_approvals`

承認の署名。**承認から端末までをたどる起点**。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：audit。
- 量：約 100 行/月。保持：7 年より長く、措置と同じだけ持つ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `action_id` | `uuid` | 不可 | 主キー。外部キー |
| `direction` | `text` | 不可 | 主キー。`stop`・`restore` |
| `approver_id` | `text` | 不可 | 主キー。外部キー。`signer_registry.signer_id` |
| `role` | `text` | 不可 | `trust_safety`・`security`・`business` |
| `payload` | `jsonb` | 不可 | 段階、`rows_hash`、`impact`、期限のコピー |
| `payload_hash` | `bytea` | 不可 |  |
| `signature` | `bytea` | 不可 | パスキーの署名 |
| `signed_at` | `timestamptz` | 不可 | 主キー |
| `expires_at` | `timestamptz` | 不可 | 署名から 30 分 |

- 追記だけ。30 分を過ぎたら、同じ人が新しい行を追加できる。数えるのは期限の切れていない署名だけで、同じ人の行がいくつあっても 1 人と数える。

> 2026-12-24 の注記：主キーは `(action_id, direction, approver_id)` で、1 人は 1 つの向きに 1 回だけだった。2 人目が 30 分より遅れると、1 人目は署名し直せず、その停止は二度と出せなかった（使い捨てのモデルで確認した）。[ADR-0047](../../decisions/0047-enforcement-approval-payload.md) の「30 分を超えると取り直しになる」に合わせた。

- 必要な人数、解除の「止めたときに承認していない人が 1 人以上」は、`enforcement-service` と `signing-service` が別々に確認する。

### 2.5 `stoplist_rows`

停止リストの行。効いている行のすべてがここにある。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：public。
- 量：年 500 行（A4〜A6）。5 年で 2,500 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `row_id` | `uuid` | 不可 | 主キー |
| `action_id` | `uuid` | 不可 | 外部キー |
| `row_kind` | `text` | 不可 | `build`・`manifest`・`app`・`developer_cert`・`key_revoke` |
| `match_value` | `bytea` | 不可 | ID かハッシュ |
| `excluded_app_ids` | `uuid[]` | 可 | 証明書の行から除くアプリ（譲渡したもの） |
| `row_level` | `text` | 不可 | `A4`・`A5`・`A6` |
| `added_epoch`・`added_seq` | `bigint` | 不可 | 外部キー。追加した公開。`stoplist_publications` |
| `removed_epoch`・`removed_seq` | `bigint` | 可 | 外部キー。外した公開 |

- 効いている行：`removed_seq IS NULL` で、措置が `active`・`confirmed` のもの。監視用端末に出している措置の行は、その措置の公開一覧にだけ入れる。
- 一意：`(action_id, row_kind, match_value)`。解除を先に公開して番号を取り直した措置は、`added_epoch`・`added_seq` を新しい公開に替える。
- 1 行は一覧の中で 約 100 バイト。

### 2.6 `stoplist_publications`

停止リストの公開。連番は進むだけ。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：public。
- 量：年に約 1,000 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `epoch` | `integer` | 不可 | 主キー。鍵を替えるたびに上げる世代 |
| `seq` | `bigint` | 不可 | 主キー。世代の中の連番。戻さない。大阪への切り替えで 1,000 飛ばしてよい |
| `snapshot_hash` | `bytea` | 不可 | すべての行のハッシュ |
| `delta_hash` | `bytea` | 可 | 前の連番からの差分 |
| `rows_added`・`rows_removed` | `integer` | 不可 |  |
| `signing_seq` | `bigint` | 不可 | 別のクラスタの ID（外部キーなし）。`signing_ledger` の番号 |
| `canary_passed_at` | `timestamptz` | 可 | 監視用端末の合格 |
| `published_at` | `timestamptz` | 可 | CDN 2 社に出した時刻 |
| `abandoned_at` | `timestamptz` | 可 | 全体に出さないと決めた時刻（監視で落ちた、解除を先にした） |

- 追記と、`canary_passed_at`・`published_at`・`abandoned_at` の 1 回の記入だけ。
- 部分一意：`((true)) WHERE published_at IS NULL AND abandoned_at IS NULL`。終わっていない公開は、いつも 1 つだけになる。1 分ごとの処理は、この行を見つけて続ける。
- 1 時間ごとのヘッドの出し直しは行を追加しない（連番と中身が同じ）。

### 2.7 `enforcement_notices`

開発者と利用者への通知。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：submission。
- 量：約 2,000 行/月。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `action_id` | `uuid` | 不可 | 主キー。外部キー |
| `audience` | `text` | 不可 | 主キー。`developer`・`users`・`authority` |
| `sent_at` | `timestamptz` | 可 |  |
| `withheld_reason` | `text` | 可 | 通知を遅らせた理由（捜査など） |
| `template_version` | `text` | 不可 |  |

- 利用者の一覧を持たない。送った数だけを `authority` の記録と合わせて残す。

### 2.8 `app_impact_stats`

直近 30 日に使った端末数の幅。`signing-service` が `impact` を数え直す元。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：telemetry。
- 量：約 20 万行。保持：35 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `app_id` | `uuid` | 不可 | 主キー。外部キー |
| `build_id` | `uuid` | 不可 | 主キー。外部キー |
| `as_of` | `date` | 不可 | 主キー |
| `active_devices_band` | `text` | 不可 | 5 人未満は「5 未満」 |
| `share_of_all` | `numeric(7,6)` | 不可 | 全体の端末に占める割合 |
| `paying_users_band` | `text` | 可 | `commerce` から届く集計 |

- 更新の問い合わせの件数から作る。端末やアカウントの列を持たない。
- 行のないビルドと、公開から 2 日以内のビルドは、アプリ全体（ビルドの合計）で数える。アプリの行もなければ、1% 以上とみなす（[ADR-0047](../../decisions/0047-enforcement-approval-payload.md)）。

### 2.9 `stop_reach`

停止リストが届いた端末を 1 回ずつ数える。

- 置き場所：届いた数の保存先（専用の Valkey）。書き込み元：`storefront-api`。区分：telemetry。
- 量：約 1,000 万行（端末 1 台に 1 行を上書き）。保持：35 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `reach_token` | `bytea` | 不可 | 主キー。端末が 30 日ごとに作り直す乱数。前のものの行は、端末の通知で消す |
| `epoch` | `integer` | 不可 |  |
| `seq` | `bigint` | 不可 | 表示した最後の連番 |
| `first_seen_at` | `timestamptz` | 不可 | この連番を初めて表示した時刻 |
| `last_seen_at` | `timestamptz` | 不可 | 分母（直近 60 分・30 日）に使う |

- **アカウント、アプリ、措置の ID、IP の列を置かない**（PROP-ENF-004）。
- `catalog` と別の置き場所に置く。検索用と分けた専用の Valkey にする（2026-12-23 に決めた。DOC-066）。鍵が `reach_token`、値がほかの列で、期限は 35 日。1,000 万 × 約 150 バイト（見積もり）＝ 約 1.5 GB。
- 最大 約 3.3 万件/秒の上書きを受ける。受けられるかは `stop-propagation-poc` で測る（**未検証**）。失えば、端末の次の通知から数え直す。その間、到達率は分からない。

### 2.10 `stop_reach_hourly`

到達率の集計。1 時間ごとに `stop_reach` から作る。

- 置き場所：`catalog`。書き込み元：`enforcement-service`。区分：telemetry。
- 量：24 行/日 × 見ている連番の数。保持：13 か月（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `as_of` | `timestamptz` | 不可 | 主キー。1 時間に丸める |
| `epoch` | `integer` | 不可 | 主キー |
| `seq` | `bigint` | 不可 | 主キー。見ている一覧の連番 |
| `denominator_kind` | `text` | 不可 | 主キー。`online_60m`・`all_30d` |
| `reached`・`denominator` | `bigint` | 不可 | 端末数。割合はこの 2 つから出す |
| `out_of_sight` | `bigint` | 可 | `all_30d` だけ。この連番が届かないまま、30 日のウィンドウから出た端末の合計。減らさない |

- `reach_token` をコピーしない。15 分・60 分の割合は `stop_reach` から直接に出し、この表は後で振り返るために使う。

## 3. 承認から端末まで、たどる鍵

| 段階 | 鍵 | 次へのつながり |
| --- | --- | --- |
| 承認 | `enforcement_approvals.(action_id, direction, approver_id, signed_at)` | `payload_hash` に `rows_hash` が入る |
| 署名の記録 | `signing_ledger.signing_seq` | `evidence_refs` に `action_id` と署名者、`statement_hash` に一覧のヘッド |
| 公開 | `stoplist_publications.(epoch, seq)` | `signing_seq`、`snapshot_hash` |
| 行 | `stoplist_rows.(added_epoch, added_seq)` | `action_id` で措置へ戻る |
| 配信 | S3・CDN のヘッド `stoplist/head`、差分、コピー | ヘッドに `(epoch, seq)` と `snapshot_hash` |
| 端末 | 一覧のコピーと `launch-index` の `(epoch, seq)` | 理由の番号を画面に出す |
| 届いた数 | `stop_reach.(epoch, seq)` | 端末からアプリへは戻れない |

`security` のアカウントが、上の 4 段を 5 分ごとの件数と毎日の全件で比べる（[ADR-0096](../../decisions/0096-operator-access-and-audit-log.md)）。

## 4. 決めたこと

- 主キーを `case_id`・`action_id` にした（元の案は `id`）。
- **一覧の行を `stoplist_rows` の表にした。** 元の案は、公開の行に追加した数・外した数だけを持っていた。どの措置がどの連番で端末に届いたかを、1 行ずつ答えるために必要である。
