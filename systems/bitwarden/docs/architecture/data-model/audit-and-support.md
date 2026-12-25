# Data model: 監査とサポート

組織の監査イベント、チェーンのセグメント、渡した範囲の印、サポートの案件。振る舞いは [admin-and-audit.md](../admin-and-audit.md)、行の形式の決定は [ADR-0064](../../decisions/0064-audit-event-shape-and-delivery-ranges.md)。方針の文書は [organizations.md](organizations.md) の 6 節。区分の記号は [data-model.md](../data-model.md) の 3.3 節。

- `org_audit_events` は、書き込み元が 3 つある（`account-api`・`org-api`・`sync-api`）。どれも `append_org_audit()` を通し、出せる `type` を役割ごとに分ける。`UPDATE`・`DELETE` の権限は、どれにもない。
- チェーンのセグメントは `worker` だけ、サポートの 2 つの表は `org-api` の運用者の口だけが書く。

## 1. ER 図

```mermaid
erDiagram
    organizations ||--o{ org_audit_events : "90 days in DB"
    organizations ||--o{ org_audit_segments : "hash chain"
    org_audit_segments ||--|{ org_audit_events : "from and to"
    vaults ||--o{ vault_delivery_marks : "per device"
    support_cases ||--o{ support_actions : "every view and stop"

    organizations {
        uuid org_id PK
    }
    vaults {
        uuid vault_id PK
    }
    org_audit_events {
        uuid event_id PK
        date recorded_on PK
        text class
        text type
        text object_id
    }
    org_audit_segments {
        uuid org_id PK
        bigint segment_no PK
        bytea prev_hash
        bytea hash
    }
    vault_delivery_marks {
        uuid vault_id PK
        uuid account_id PK
        uuid device_id PK
        bigint max_to_seq
    }
    support_cases {
        uuid case_id PK
        text target_type
        uuid target_id
    }
    support_actions {
        uuid action_id PK
        text action
    }
```

## 2. `org_audit_events`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `event_id`、`recorded_on` | `uuid`、`date` | 読める | 主キー。`recorded_on` は `recorded_at` の日付（UTC）で、区画の鍵 |
| `org_id` | `uuid` | 読める | |
| `class` | `text` | 読める | `server`・`client`・`signed`。NOT NULL。既定値を置かない |
| `type` | `text` | 読める | DT-AUDIT-001 の一覧だけ。`class` との組を CHECK で固定する |
| `recorded_at` | `timestamptz` | 読める | サーバーが受けた時刻 |
| `occurred_at` | `timestamptz` | 読める（端末の申告） | `client` の時だけ。CHECK |
| `actor_account_id`、`device_id` | `uuid` | 読める | 運用者の時は空にし、`details` に案件番号を入れる |
| `object_type`、`object_id` | `text` | 読める | 項目かコレクションの ID。**名前は入れない** |
| `network` | `cidr` | 読める | IPv4 は /24、IPv6 は /48。CHECK |
| `client_kind`、`result`、`reason_code` | `text` | 読める | |
| `document_hash` | `bytea`（32） | 読める | `signed` の時だけ。名簿・権限の表・方針の文書を指す。CHECK |
| `details` | `jsonb` | 読める | 種類ごとに決めた項目だけ。`vault_delivered` は `from_seq` と `to_seq` |

- 区画：`recorded_on` の日ごと。90 日より古い区画は、セグメントが `log-archive` にコピーされたことを確認してから外す。
- 索引：`(org_id, recorded_at)`、`(org_id, actor_account_id, recorded_at)`。
- S1：1 日 150 万行、90 日で 1 億 3,500 万行、約 41 GB。
- **`signed` の行も、サーバーが書く。** 署名の保護があるのは、指した先の文書であって、この行ではない。端末は文書を取り、署名を検証してから「署名を検証した」と出す。
- `client` の行は `legal.org_client_events_enabled` が `true` の時だけ受ける（L1）。それまでは、口が 403 を返す。
- 個人の保管庫の `vault_id`・`object_id` を入れようとしたら拒否する。`append_org_audit()` が `vaults.org_id` を見る。

## 3. `org_audit_segments`

`(org_id, segment_no)`（主キー）、`prev_hash`、`hash`、`from_event_id`、`to_event_id`、`event_count`、`storage_key`、`retain_until`、`sealed_at`。すべて「読める」。

- 5 分ごと。1,000 件たまったら、その前に閉じる。イベントのない間は作らない。
- `retain_until` は、書いた時の組織の設定で決める。後から短くできない（既定 1 年、最長 7 年。P10）。
- 本体は `log-archive` の S3（[stores.md](stores.md) の 2 節）。前のハッシュは S3 の側にも入っている。この表の行は 90 日で消し、組織ごとの最後の 1 行だけは残す。
- 量：1 日に約 12 万行（2,000 組織 × 動く 300 分 ÷ 5 分）。1 つのセグメントに平均 12.5 件。イベントが一日じゅうに散れば、最大で 57.6 万行になりうる。
- **チェーンが示すのは、コピーした後の書き換えと欠けだけ。** サーバーが最初から書かなかったことは分からない。

## 4. `vault_delivery_marks`

「この人のこの端末にどこまで渡したか」の要約。イベントは 90 日で DB から消えるので、脱退した人が触れたかもしれない項目の一覧を、S3 を読まずに出すために置く。領域の文書にはなく、この工程で追加した。

| 列 | 区分 | 意味と制約 |
| --- | --- | --- |
| `vault_id`、`account_id`、`device_id` | 読める | 主キー。コレクションだけ。CHECK は書き込みの関数で見る |
| `min_from_seq`、`max_to_seq` | 読める | 渡した範囲の両端 |
| `first_delivered_at`、`last_delivered_at` | 読める | |

- `vault_delivered` のイベントと同じトランザクションで書く。
- 間に抜けがあっても、両端の間は「渡した」とみなす。多めに出すほうが安全だからである。
- 事実の正本はイベントで、この表は要約である。抜けてから 1 年で消す（[ADR-0081](../../decisions/0081-row-retention-where-undecided.md)）。
- 項目の一覧は、`vault_items.created_seq <= max_to_seq` の項目から、`manage` の人の端末が作る。

## 5. サポート

**`support_cases`**：`case_id`（主キー）、`operator_id`、`target_type`（`account`・`org`）、`target_id`、`channel`、`opened_at`、`closed_at`。

**`support_actions`**

| 列 | 区分 | 意味と制約 |
| --- | --- | --- |
| `action_id`、`case_id` | 読める | 主キーと、案件 |
| `action` | 読める | `viewed`・`mail_resent`・`suspended`・`unsuspended`。**この 4 つのほかを足すには ADR が必要** |
| `target_type`、`target_id` | 読める | |
| `lifts_action_id` | 読める | `unsuspended` だけ。戻す `suspended` の行の番号。一意 |
| `performed_by`、`approved_by_1`、`approved_by_2` | 読める | 止める・戻すには 2 人の承認。3 人は別の人。戻す承認は、止めた時の人と違う。CHECK と関数 |
| `reason_code`、`performed_at` | 読める | 自由な文は置かない |

- **止めた 1 件を戻す 1 件で終わらせる。** 別の案件で止めた分が残っていれば、止まったままにする。戻していない `suspended` の行は、案件を閉じても、期限が来ても消さない。
- 組織が対象なら、同じトランザクションで `support_viewed` か `operator_action` を監査に書く。
- 個人が対象なら、本人の設定画面がこの表から日付と案件番号を出す。領域の文書の「設定画面に出る」をこれで満たす。
- 1 人 1 日 80 件まで。
- 回復、メールアドレスの変更、2 段階認証の解除の値は、`action` にない。口がないことを、CHECK でも示す（[ADR-0065](../../decisions/0065-support-console-without-takeover-actions.md)）。
- サポートの案件の本文（やりとり）は、外の問い合わせのツールに残る。ここには置かない。
