# Data model: 運用

送信の控え、狭める操作の記録、消す仕事、上限、段、クライアントのバージョンの方針、`legal.*` の値、保全の印。振る舞いは [infrastructure.md](../infrastructure.md)、[capacity.md](../capacity.md)、[client-release.md](../client-release.md)、[regulatory-compliance-japan.md](../regulatory-compliance-japan.md)。

全部の列が「読める」。**どの表にも、暗号文、項目の名前、メールアドレスを入れない。** 例外は `outbox` の宛先で、送ったら空にする。

## 1. ER 図

表の間のつながりはほとんどない。線は、書く順でつながるものだけに引く。

```mermaid
erDiagram
    deletion_jobs }o--o{ preservation_holds : "checked first"
    legal_config_values ||--o{ legal_config_changes : "history"
    deletion_jobs ||--|| narrowing_outbox : "stop first"

    outbox {
        uuid message_id PK
        text kind
        timestamptz sent_at
    }
    narrowing_outbox {
        uuid operation_id PK
        text kind
        text target_id
        timestamptz shipped_at
    }
    deletion_jobs {
        uuid job_id PK
        text target_type
        uuid target_id
        int stage
    }
    preservation_holds {
        uuid hold_id PK
        uuid case_id
        text target_type
        uuid target_id
    }
    legal_config_values {
        text config_key PK
        text value
    }
    legal_config_changes {
        uuid change_id PK
        text config_key
    }
    client_version_policy {
        int policy_no PK
        text min_version
    }
    service_state {
        text state_key PK
        text shed_level
    }
    rate_counters {
        text subject PK
        text kind PK
        timestamptz window_start PK
    }
```

## 2. 送信の控え

**`outbox`**（メール、push、SQS へ送るもの。書くのは 3 つの API と `worker`。送るのは `worker` だけ）

| 列 | 意味と制約 |
| --- | --- |
| `message_id`、`kind`、`created_at` | 主キー、`mail`・`push`・`event` |
| `template`、`params` | 文面の番号と、差し込む値。**一度だけのコードとリンクは、送る直前まで `kms_sealed_params` に KMS の鍵で封じて置く** |
| `kms_sealed_params` | 上のもの。送ったら空にする |
| `recipient` | 宛先。送ったら空にする |
| `important` | 止められない知らせ（回復、端末の追加、手段の変更）。真のものを捨てない |
| `attempts`、`next_attempt_at`、`sent_at`、`result` | |

- push の中身は「変わった」だけ。保管庫の ID も入れない。

**`narrowing_outbox`**（`narrowing_journal` へ写す控え）：`operation_id`（主キー）、`scope_id`、`kind`、`target_id`、`ak_epoch`、`committed_at`、`shipped_at`。狭める操作と同じトランザクションで書く。書くのは `account-api` と `org-api`、送るのは `worker`。

- `kind` は [ADR-0079](../../decisions/0079-osaka-warm-standby-and-reopen-order.md) の対象の一覧と同じ。
- 送り終えていない行が 1 分を超えたら知らせる。

## 3. `narrowing_journal`（DynamoDB）

表ではないが、上の控えと対なので、ここに書く。

| 属性 | 意味 |
| --- | --- |
| `scope_id`（パーティションキー） | アカウントか組織の ID |
| `committed_at#operation_id`（ソートキー） | 時刻の順に並ぶ |
| `kind`、`target_id` | 操作の種類と、対象の ID |
| `ak_epoch` | `account_rekey` の時だけ。切り替えた後の番号 |
| `expires_at` | 35 日。TTL |

- 東京で書き、大阪へ写す。写しの遅れの分は失いうる。
- **2 度当てても同じ結果になる操作だけを入れる。** 「止める・外す・消す求め」で、「足す・戻す」は入れない。例外は、消す求めの取り消しである。対象ごとに最後の 1 つだけを見て、取り消しなら何もしない。求めだけを入れると、取り消した人のアカウントが、戻した後にまた止まり、消える（2026-12-24 に足した。使い捨てのモデルで確かめた）。
- マスターパスワードの変更は「古い登録を止める」として入れる。新しい登録の記録は入れない。推測の材料を、もう 1 か所に増やさないためである。
- `account_rekey` は「古い登録と、古い包みを止める」として入れる。当てるのは、DB の `ak_epoch` がその番号より小さい時だけである。古い登録に `login_blocked_at` を付け、`accounts.lost_ak_epoch` に番号を入れる。行は消さない。
- **これだけを盗まれると**：誰が抜けたか、誰が手段を変えたかの ID と時刻が分かる。名前とメールアドレスは分からない。

## 4. 消す仕事

**`deletion_jobs`**（書くのは `worker`。順と優先は [ADR-0073](../../decisions/0073-deletion-order-and-precedence.md)）

| 列 | 意味と制約 |
| --- | --- |
| `job_id` | 主キー |
| `target_type`、`target_id` | `account`・`sealed_vault`・`org_content` |
| `trigger` | `requested`・`expired`・`unpaid` |
| `not_before` | 取り消せる待ちの終わり。アカウントの本人の求めは 72 時間後。大阪へ切り替えるか、バックアップから戻した時は、知らせ直した時刻の 72 時間後より前にしない |
| `cancelled_at` | 待ちの間に取り消した時刻。段 1 より先へ進んだ仕事には入れられない |
| `stage` | 0〜5。増やすだけ。段 2 が終わるまで 3 にできない |
| `held_by_hold_id` | 保全の印で止まっている時だけ |
| `counts` | 表ごとに消した行の数 |
| `finished_at` | 3 年残す（仮） |

- 1 つの対象に、終わっておらず、取り消してもいない仕事は 1 つ。部分的な一意。

**`preservation_holds`**：`hold_id`、`case_id`、`target_type`、`target_id`、`placed_at`、`placed_by`、`released_at`、`released_by`。解けるのは法務の役割だけ。

- **消す文は、全部この表を見る。** 消す関数を 1 つにまとめ、アプリの役割から、対象の表の `DELETE` を直接には与えない。例外は、利用者の端末が行う項目の完全な削除と、`account_rekey` の置き換えである。保全の間にこれを止めるべきかは L4 で決める。

## 5. 上限と段

**`rate_counters`**：主キー `(subject, kind, window_start)`。`count`。`UNLOGGED` の表。DB の切り替えで空になってよい。空になると、上限が一度だけゆるむ。**ログインの失敗の数はここに置かない**（`login_counters`）。1 日で消す。

**`service_state`**：主キー `state_key`（`global` の 1 行）。`shed_level`（`normal`・`shed_bulk`・`shed_background`・`shed_user`）、`raised_at`、`reason_code`。

**`client_version_policy`**：主キー `policy_no`（増やすだけ）。`client_kind`、`min_version`、`blocked_versions`、`reason_code`、`approved_by_1`、`approved_by_2`、`effective_at`。追記だけ。今の値は、`client_kind` ごとの最大の番号の行。

## 6. `legal.*`

**`legal_config_values`**：主キー `config_key`。`value`、`valid_from`、`valid_until`、`approval_ref`。鍵は DT-LEGAL-001 の一覧だけ。**`approval_ref` のない値は入らない。** NOT NULL。

**`legal_config_changes`**：`change_id`、`config_key`、`old_value`、`new_value`、`applied_by`、`applied_at`、`approval_ref`。追記だけ。

- 暗号、回復の権限、知らせを変える鍵は、一覧にない（[ADR-0070](../../decisions/0070-legal-config-catalog.md)）。
