# Data model: 悪用、窓口、法務

措置、サイトの申し出、全体の禁止リスト、照会と保全、`legal.*` の記録。振る舞いは [abuse-and-legal.md](../abuse-and-legal.md)、方針は [ADR-0089](../../decisions/0089-metadata-signals-and-human-stop.md)・[ADR-0090](../../decisions/0090-site-desk-and-global-denylist.md)・[ADR-0091](../../decisions/0091-legal-value-catalog-and-unset-side.md)。照会の形は [Netskope の ADR-0067](../../../../netskope/docs/decisions/0067-legal-request-and-preservation.md) を引き継ぐ。

- ほとんどの表は RLS の外にある。専用のロールだけが読む。作り手のエージェントに読ませない。
- 書き込み元の「措置のエンドポイント」「窓口のエンドポイント」「法務用エンドポイント」は、`api` の運用者向けのエンドポイントの中で、役割を分けたものである。
- 画面・記録・ページの中身を措置の証拠としてコピーしない。

## 1. ER 図

```mermaid
erDiagram
    tenant_restrictions ||--o{ restriction_appeals : "disputed by"
    tenant_destination_hourly }o--o{ tenant_restrictions : "signals"
    site_requests ||--o{ global_denylist : "leads to"
    legal_cases ||--o{ legal_holds : "preserves"
    legal_holds ||--o{ legal_hold_items : "keeps"
    legal_holds ||--o{ legal_exports : "disclosed as"
    legal_config_versions ||--o{ legal_config_changes : "records"
    tenant_restrictions {
        uuid restriction_id PK
        uuid tenant_id
        text level
        text status
        timestamptz expires_at
    }
    restriction_appeals {
        uuid appeal_id PK
        uuid restriction_id
        text decision
    }
    tenant_destination_hourly {
        uuid tenant_id PK
        text host PK
        timestamptz hour PK
    }
    site_requests {
        uuid request_id PK
        text host
        text kind
        text status
    }
    global_denylist {
        uuid entry_id PK
        text host_pattern
        text scope
    }
    legal_cases {
        uuid case_id PK
        text decision
    }
    legal_holds {
        uuid hold_id PK
        uuid tenant_id
        boolean provisional
        timestamptz expires_at
    }
    legal_hold_items {
        uuid hold_id PK
        text data_kind PK
        text source_id PK
        text outcome
    }
    legal_exports {
        uuid export_id PK
        uuid hold_id
        timestamptz purged_at
    }
    legal_config_versions {
        integer version PK
        timestamptz applied_at
    }
    legal_config_changes {
        uuid change_id PK
        integer version
        text config_key
    }
```

## 2. 表

### 2.1 `tenant_restrictions`

テナントへの措置（R1〜R5）。

- 書き込み元：措置のエンドポイント。R1 だけは信号の集計ジョブ。見える範囲：運用。区分 A。
- 保持：終わりから 1 年。S1 の量：年に数百行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `restriction_id` | `uuid` | NOT NULL | 主キー |
| `tenant_id` | `uuid` | NOT NULL | |
| `level` | `text` | NOT NULL | `R1`〜`R5` |
| `scope` | `jsonb` | NOT NULL | ホスト、機能（`crawl`・`session_create`） |
| `status` | `text` | NOT NULL | `proposed`・`active`・`withdrawn`・`lifted`・`ended` |
| `reason_code` | `text` | NOT NULL | |
| `evidence_refs` | `jsonb` | NOT NULL | 数・ホスト・時刻だけ |
| `proposed_by` | `text` | NOT NULL | `system` は R1 だけ |
| `approved_by` | `text[]` | NOT NULL | R3・R4 は 2 人 |
| `starts_at` | `timestamptz` | NULL | |
| `expires_at` | `timestamptz` | NULL | R1 は 1 時間（合計 24 時間）、R2・R3 は 72 時間。R4・R5 は NULL |
| `review_at` | `timestamptz` | NULL | R4 は 14 日以内で NOT NULL |
| `lifted_by` | `text` | NULL | |

- `CHECK (level NOT IN ('R3','R4') OR status <> 'active' OR cardinality(approved_by) >= 2)`。
- 効いているかは、読むときに `expires_at` で判定する。期限のジョブが止まっても、過ぎた措置は効かない。
- テナントには、範囲・理由コード・期限・異議の出し方だけのコピーを出す。

### 2.2 `restriction_appeals`

異議。決めた 2 人と別の人が、2 営業日以内に見る。

- 書き込み元：措置のエンドポイント。見える範囲：運用。区分 A。
- 保持：`tenant_restrictions` と同じ。S1 の量：年に数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `appeal_id` | `uuid` | NOT NULL | 主キー |
| `restriction_id` | `uuid` | NOT NULL | → `tenant_restrictions` |
| `received_at` | `timestamptz` | NOT NULL | |
| `statement` | `text` | NULL | テナントが書いた文。信頼しない |
| `reviewer` | `text` | NULL | 措置の `approved_by` に入っていない人 |
| `decision` | `text` | NULL | `upheld`・`lifted` |
| `decided_at` | `timestamptz` | NULL | |

### 2.3 `tenant_destination_hourly`

信号の元の数。中身と URL のパスは持たない。

- 書き込み元：信号の集計ジョブ。見える範囲：運用。区分 M。
- 保持：30 日。日で分ける（扱いは L6）。S1 の量：1 日 約 120 万行（1 テナント 100 ホストと仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `host` | `text` | NOT NULL | 主キー |
| `hour` | `timestamptz` | NOT NULL | 主キー。パーティションキー |
| `connections`・`sessions` | `integer` | NOT NULL | |
| `short_sessions` | `integer` | NOT NULL | 30 秒より短い |
| `denied` | `integer` | NOT NULL | |

- 元は `egress-proxy` の接続の行と、`sessions`。VM の申告は使わない。ただし、どのホストへつなごうとするかは、VM が決める。

### 2.4 `site_requests`

サイトの持ち主からの申し出。

- 書き込み元：窓口のエンドポイント。見える範囲：運用。区分 P。
- 保持：終わりから 1 年。`contact_ciphertext` は、答えてから 90 日、遅くとも受け付けから 1 年（案）で消す（[ADR-0083](../../decisions/0083-row-retention-where-undecided.md)。L5 の確認待ち）。S1 の量：年に数百行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | NOT NULL | 主キー |
| `host` | `text` | NOT NULL | |
| `kind` | `text` | NOT NULL | DT-ABU-002 の種類 |
| `contact_ciphertext` | `bytea` | NULL | 申し出た人の連絡先。列の暗号 |
| `body` | `text` | NULL | 信頼しない。リンクにしない |
| `ours` | `text` | NULL | `yes`・`likely`・`no`・`unknown`。根拠は署名、IP、User-Agent の順 |
| `ownership` | `text` | NOT NULL | `unverified`・`dns`・`file`・`contact` |
| `status` | `text` | NOT NULL | `received`・`acting`・`answered`・`legal_case` |
| `received_at` | `timestamptz` | NOT NULL | |
| `replied_at` | `timestamptz` | NULL | 1 営業日以内 |

### 2.5 `global_denylist`

全体の禁止リスト。すべての入り口か、クロールだけ。

- 書き込み元：窓口のエンドポイント（入れるのは 1 人、外すのは 2 人）。見える範囲：運用。区分 C。
- 保持：外してから 1 年。S1 の量：数百行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `entry_id` | `uuid` | NOT NULL | 主キー |
| `host_pattern` | `text` | NOT NULL | ホスト、または登録可能なドメインとその下 |
| `scope` | `text` | NOT NULL | `crawl`・`all` |
| `reason` | `text` | NOT NULL | `site_request`・`load`・`attack_target`・`law`・`own_domain` |
| `request_id` | `uuid` | NULL | → `site_requests` |
| `list_seq` | `bigint` | NOT NULL | 配る一覧の番号。変えるたびに増える |
| `added_by` | `text` | NOT NULL | |
| `added_at` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NULL | 所有を確認していなければ NOT NULL（72 時間、延長 1 回） |
| `extended_count` | `smallint` | NOT NULL | 1 まで |
| `review_at` | `timestamptz` | NULL | 確認した行は 1 年後 |
| `removed_by` | `text[]` | NULL | 2 人 |
| `removed_at` | `timestamptz` | NULL | |

- 署名したファイルにして配る。`egress-proxy` は 60 秒ごとに取り、10 分以内に効く。

### 2.6 `legal_cases`

捜査機関などの照会の案件。書類そのものは法務の場所にある。

- 書き込み元：法務用エンドポイント。見える範囲：運用。区分 A。
- 保持：法務の結論まで消さない（L9）。S1 の量：年に数件。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `case_id` | `uuid` | NOT NULL | 主キー |
| `received_at` | `timestamptz` | NOT NULL | |
| `requester_kind` | `text` | NOT NULL | |
| `document_ref` | `text` | NOT NULL | |
| `tenant_ids` | `uuid[]` | NOT NULL | |
| `scope` | `jsonb` | NOT NULL | 期間、データの種類 |
| `decision` | `text` | NULL | `disclose`・`refer_to_tenant`・`decline` |
| `notice_decision` | `text` | NULL | `legal.disclosure_notice_policy`。既定の動きはない |
| `decided_by` | `text` | NULL | |

### 2.7 `legal_holds`

保全。仮フラグも同じ表に置き、消去ジョブが 1 か所だけを見ればよいようにする。

- 書き込み元：法務用エンドポイント。仮フラグは Ops とセキュリティの 2 人。見える範囲：運用。区分 A。
- 保持：法務の結論まで消さない。S1 の量：年に数十件。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | NOT NULL | 主キー |
| `case_id` | `uuid` | NULL | → `legal_cases`。仮フラグでは NULL |
| `tenant_id` | `uuid` | NOT NULL | |
| `provisional` | `boolean` | NOT NULL | 真なら 7 日で切れる |
| `data_kinds` | `text[]` | NOT NULL | `operation_recording`・`screen_recording`・`file`・`crawl_result`・`audit`・`usage` |
| `session_ids` | `uuid[]` | NULL | NULL はテナントのすべて |
| `range_from`・`range_to` | `timestamptz` | NOT NULL | |
| `expires_at` | `timestamptz` | NULL | 仮フラグは `CHECK (expires_at <= created_at + interval '7 days')` |
| `approved_by` | `text[]` | NOT NULL | 2 人 |
| `created_at` | `timestamptz` | NOT NULL | |
| `released_at` | `timestamptz` | NULL | |

- `CHECK (provisional OR case_id IS NOT NULL)`。
- かける側は、当たる `recordings`・`files`・`crawl_results` の行に鍵をかけてから書く。シークレットの値は対象にしない。
- 索引：`(tenant_id) WHERE released_at IS NULL`。

### 2.8 `legal_hold_items`

保全した物の一覧。区画や期限で消える前に、別の場所へコピーした証。

- 書き込み元：保全のジョブ。見える範囲：運用。区分 A。
- 保持：`legal_holds` と同じ。S1 の量：案件しだい。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `hold_id` | `uuid` | NOT NULL | 主キー。→ `legal_holds` |
| `data_kind` | `text` | NOT NULL | 主キー |
| `source_id` | `text` | NOT NULL | 主キー。記録・ファイルの ID、または区画と行の範囲 |
| `outcome` | `text` | NOT NULL | `copied`・`too_late`（もう `erasing` だった） |
| `object_key` | `text` | NULL | 保全のバケット。`copied` で NOT NULL |
| `wrapped_key` | `bytea` | NULL | 保全の鍵でラップし直したもの |
| `replica_verified_at` | `timestamptz` | NULL | 大阪の複製を確認した時。NULL の間は、元を消さない |
| `sha256` | `bytea` | NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

- 監査ログ・使用量・クロールの表は、区画を外す前に、当たる行をここへコピーする。大阪の複製を確認するまで、区画を外さない。

### 2.9 `legal_exports`

取り出しと引き渡し。`legal.disclosure_export_enabled` が入るまで、本番では閉じる。

- 書き込み元：法務用エンドポイント（2 人）。見える範囲：運用。区分 A。
- 保持：ファイルは引き渡しから 30 日。行は消さない。S1 の量：年に数件。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `export_id` | `uuid` | NOT NULL | 主キー |
| `hold_id` | `uuid` | NOT NULL | → `legal_holds` |
| `operators` | `text[]` | NOT NULL | `CHECK (cardinality(operators) >= 2)` |
| `file_sha256` | `bytea` | NOT NULL | |
| `trust_note` | `text` | NOT NULL | 画面の記録を含むなら「ページが偽造できる」と書く |
| `delivered_at` | `timestamptz` | NULL | |
| `delivered_to` | `text` | NULL | |
| `purged_at` | `timestamptz` | NULL | |

### 2.10 `legal_config_versions`

AppConfig に出した `legal.*` の一覧。

- 書き込み元：法務用エンドポイント。見える範囲：運用。区分 C。
- 保持：消さない。S1 の量：年に数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `integer` | NOT NULL | 主キー |
| `catalog` | `jsonb` | NOT NULL | 鍵ごとの値、L の番号、未設定のときの値 |
| `applied_at` | `timestamptz` | NOT NULL | |
| `applied_by` | `text` | NOT NULL | |

### 2.11 `legal_config_changes`

鍵ごとの変更。追記だけ。

- 書き込み元：法務用エンドポイント。見える範囲：運用。区分 A。
- 保持：消さない。S1 の量：年に数十行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | NOT NULL | 主キー |
| `version` | `integer` | NOT NULL | → `legal_config_versions` |
| `config_key` | `text` | NOT NULL | `legal.crawl_enabled` など |
| `before_value`・`after_value` | `jsonb` | NULL | |
| `approval_ref` | `text` | NOT NULL | 法務の承認の文書 |
| `applied_by` | `text` | NOT NULL | |
| `applied_at` | `timestamptz` | NOT NULL | |
