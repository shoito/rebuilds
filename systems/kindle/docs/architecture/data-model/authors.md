# Data model: 作者と出版社

作者・出版社のアカウント、担当者、回復、大事な操作の待ちを持つ。振る舞いは [security.md](../security.md) の DT-ATO と [publisher-portal-and-catalog.md](../publisher-portal-and-catalog.md)、決定は [ADR-0073](../../decisions/0073-author-account-takeover.md)。規約・道筋・横断の不変条件は [data-model.md](../data-model.md) にある。

- 作者のアカウントと読者のアカウントは別の番号である。同じ人でも、どの列でも結ばない。
- 口座の番号と税の番号を持たない。振り込みの側の参照だけを持つ。
- 公開の名前（題の横に出る著者の名前）は `metadata_revisions.contributors` にあり、`legal_name` とは結ばずに出す（L10）。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    author_accounts ||--|{ author_members : "roles"
    author_accounts ||--o{ author_recovery_requests : "recovery"
    author_accounts ||--o{ author_sensitive_changes : "waits"
    author_accounts {
        uuid author_account_id PK
    }
    author_members {
        uuid author_account_id PK
        uuid member_id PK
    }
    author_recovery_requests {
        uuid request_id PK
        uuid author_account_id FK
    }
    author_sensitive_changes {
        uuid change_id PK
        uuid author_account_id FK
    }
```

## 2. 表

### 2.1 `author_accounts`

個人の作者か出版社。読者のアカウントとは別の番号。

- 置き場：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 3 万（想定）。分割：しない。保持：退会の後は税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `author_account_id` | `uuid` | 不可 | 主キー |
| `kind` | `text` | 不可 | `individual`・`publisher` |
| `legal_name` | `text` | 不可 | 列の暗号。公開しない（L10） |
| `contact_ref` | `text` | 不可 | 連絡先の参照 |
| `identity_verified_at` | `timestamptz` | 可 | 本人か会社の確認 |
| `identity_expires_at` | `timestamptz` | 可 | 切れても販売は止めない |
| `tax_profile_ref` | `text` | 可 | 税の情報。中身は振り込みの側 |
| `payout_account_ref` | `text` | 可 | 口座。番号は振り込みの側にだけある |
| `payout_hold_until` | `timestamptz` | 可 | 口座の変更から 7 日（[ADR-0073](../../decisions/0073-author-account-takeover.md)） |
| `payout_block_reason` | `text` | 可 | `takeover_suspected`・`tax_missing` |
| `submission_hold` | `boolean` | 不可 | — |
| `account_suspended` | `boolean` | 不可 | — |
| `sensitive_actions_locked_at` | `timestamptz` | 可 | 「これは私ではない」の後。空に戻すのは O15 だけ |
| `kept_items` | `text[]` | 可 | O15 で、作者が残すと言った物（パスキー、符号の組、連絡先、担当者、口座、予定）の ID。ここにない物が 1 つでも生きていれば、`sensitive_actions_locked_at` を空に戻せない |

- 振り込みの指図は、`payout_hold_until` を過ぎ、`payout_block_reason` が空の時だけ作る（PROP-SEC-004）。事業者へ送る直前に、同じ 2 つと、口座が登録のままかをもう一度見る。違えば送らず、額を次の月へ戻す（PROP-SEC-005）。

### 2.2 `author_members`

担当者と役割。

- 置き場：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 5 万（想定）。分割：しない。保持：外してから 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `author_account_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `member_id` | `uuid` | 不可 | 主キーの 2 つ目。作者の側のログインの ID |
| `roles` | `text[]` | 不可 | `owner`・`editor`・`rights`・`sales`・`finance` |
| `imprint_ids` | `uuid[]` | 可 | 空なら全部 |
| `added_at` | `timestamptz` | 不可 | — |
| `removed_at` | `timestamptz` | 可 | — |

- `owner` は 1 人以上（遅らせた制約のトリガー）。

### 2.3 `author_recovery_requests`

パスキーをなくした作者の回復。

- 置き場：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 数百。分割：しない。保持：2 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `author_account_id` | `uuid` | 不可 | — |
| `method` | `text` | 不可 | `recovery_code`・`owner_approval`・`identity_recheck` |
| `effective_at` | `timestamptz` | 不可 | 72 時間か 7 日の後 |
| `state` | `text` | 不可 | `waiting`・`applied`・`cancelled` |
| `cancelled_via` | `text` | 可 | 前からの連絡先など |

### 2.4 `author_sensitive_changes`

DT-ATO の大事な操作と待ち。

- 置き場：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 約 10 万。分割：しない。保持：7 年（監査と同じ）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `change_id` | `uuid` | 不可 | 主キー |
| `author_account_id` | `uuid` | 不可 | — |
| `kind` | `text` | 不可 | `T1`〜`T5` |
| `payload_hash` | `bytea` | 不可 | 確認の署名に入れた中身 |
| `passkey_assertion` | `bytea` | 不可 | 署名の記録 |
| `device_first_seen_at` | `timestamptz` | 不可 | 新しい端末かの判定 |
| `effective_at` | `timestamptz` | 不可 | — |
| `state` | `text` | 不可 | `requested`・`waiting`・`applied`・`cancelled`・`rejected` |
| `cancelled_by` | `text` | 可 | — |

- `T1` の `effective_at` は求めた時刻の 7 日の後より前にできない（CHECK）。
