# Data model: 権利・端末・ライセンス

買った権利、借りた本、会員の期間、端末、ライセンス、本の鍵を持つ。振る舞いは [licensing-and-protection.md](../licensing-and-protection.md) と [subscription-and-payouts.md](../subscription-and-payouts.md)、決定は [ADR-0044](../../decisions/0044-entitlements-separate-from-licences.md)〜[ADR-0048](../../decisions/0048-loans-separate-and-erasable.md)、[ADR-0057](../../decisions/0057-membership-fee-by-calendar-month.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 「読めるか」は、`entitlements` か `loans`、`availability_holds`、`licence_entries` の 3 つを `licence-policy` で合わせて決める。1 つの列にまとめない。
- **緊急の読み取り（O10）では、誰がどの本を買い、いま何を借りているかが見える。** どこまで読んだかは、この領域のどの列にもない。
- 買った本には期限の列がない。`licence_entries` の CHECK が、購入に期限の付いた行を拒否する。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    entitlements }o--|| editions : "bought"
    loans }o--|| editions : "borrowed"
    membership_periods ||--o{ loans : "allows"
    devices ||--o{ device_events : "log"
    devices ||--o{ licence_entries : "latest per book"
    licence_entries }o--|| editions : "for"
    licence_entries }o--|| licence_signing_keys : "signed by"
    content_revisions ||--|{ book_keys : "key_gen"
    entitlements {
        uuid entitlement_id PK
        uuid reader_id FK
        uuid edition_id FK
    }
    loans {
        uuid loan_id PK
        uuid reader_id FK
        uuid edition_id FK
    }
    membership_periods {
        uuid period_id PK
        uuid reader_id FK
    }
    devices {
        uuid device_id PK
        uuid reader_id FK
        text display_caps_id FK
    }
    device_events {
        uuid device_id PK
        integer event_no PK
    }
    licence_entries {
        uuid device_id PK
        uuid edition_id PK
    }
    book_keys {
        uuid edition_id PK
        integer content_rev PK
        integer key_gen PK
    }
    licence_signing_keys {
        text key_id PK
    }
    editions {
        uuid edition_id PK
        uuid work_id FK
        uuid live_release_id FK
    }
    content_revisions {
        uuid edition_id PK
        integer content_rev PK
    }
```

## 2. 表

### 2.1 `entitlements`

買った・もらった権利。注文の行ごとに 1 行。期限の列を持たない。

- 保存先：`rights`。書くのは `licence-service` の、決済の通知の受け口だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。買った本。「すべての記録」を消した後：残る。退会後：決済側の決まり。
- 量：月 約 120 万。分割：しない。保持：消さない（[ADR-0044](../../decisions/0044-entitlements-separate-from-licences.md)）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `entitlement_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | 読者のアカウント（6 節の参照） |
| `edition_id` | `uuid` | 不可 | `editions` |
| `kind` | `text` | 不可 | `purchase`・`grant` |
| `source` | `text` | 不可 | 決済側の名前 |
| `order_line_id` | `text` | 不可 | 注文の行 |
| `purchased_content_rev` | `integer` | 可 | 買った時の内容。成立の前は空 |
| `protection_at_purchase` | `text` | 可 | — |
| `listen_allowed_at_purchase` | `boolean` | 可 | L4 |
| `granted_at` | `timestamptz` | 可 | 成立 |
| `revoked_at` | `timestamptz` | 可 | 取り消し |
| `revoke_reason` | `text` | 可 | `refund`・`payment_failed`・`minor`・`support` |
| `refunded_at` | `timestamptz` | 可 | `withdrawal_refund` の印。権利は変えない |

- `(source, order_line_id)` で一意。`revoked_at` を空に戻せない（DT-ENT）。
- `(reader_id, edition_id) WHERE revoked_at IS NULL` に索引。

### 2.2 `loans`

**借りた本の正本。** 期限は持たない。期限は端末のライセンスごとに `licence_entries.valid_until` にある。

- 保存先：`rights`。書くのは `licence-service` だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。借りた本。「すべての記録」を消した後：終わった貸し出しは消える（異議の期間の後）。退会後：終わらせて、同じに消す。
- 量：月 約 30 万。分割：しない。保持：終わりから 13 か月（仮。[ADR-0048](../../decisions/0048-loans-separate-and-erasable.md)）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `loan_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `edition_id` | `uuid` | 不可 | — |
| `borrowed_at` | `timestamptz` | 不可 | — |
| `ended_at` | `timestamptz` | 可 | 返した・終わった |
| `end_reason` | `text` | 可 | `returned`・`membership_ended`・`purchased`・`withdrawn`・`account_closed` |
| `withdrawal_ends_at` | `timestamptz` | 可 | W1 の始まりから 30 日 |

- `(reader_id, edition_id) WHERE ended_at IS NULL` で一意。
- 開いている行は 1 人 20 まで（`membership_periods` の行を固めてから数える）。

### 2.3 `membership_periods`

読み放題の、会費のある期間（[ADR-0057](../../decisions/0057-membership-fee-by-calendar-month.md)）。

- 保存先：`rights`。書くのは `licence-service` の、決済の通知の受け口だけ。
- 運用者に読書が見えるか：見えない（会員かどうかだけ）。「すべての記録」を消した後：残る。退会後：決済側の決まり。
- 量：月 約 10 万。分割：しない。保持：税と会計の期間。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `period_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `source_subscription_id` | `text` | 不可 | 決済側の購読 |
| `starts_on` | `date` | 不可 | 日本の暦日 |
| `ends_on` | `date` | 不可 | 終わりの日を含む |
| `usable_until` | `date` | 可 | 返金で使えなくなった日 |
| `fee_net_jpy` | `integer` | 不可 | 税抜き。体験は 0 |
| `kind` | `text` | 不可 | `paid`・`trial` |
| `state` | `text` | 不可 | `active`・`grace`・`billing_retry`・`expired`・`revoked` |
| `collected_at` | `timestamptz` | 可 | 会費を受け取った時刻。空なら割り当てない |

- 同じ読者の期間は重ならない（`EXCLUDE`）。

### 2.4 `devices`

登録した端末。公開鍵だけを持つ（[ADR-0046](../../decisions/0046-device-registration-and-slots.md)）。

- 保存先：`rights`。書くのは `licence-service` だけ。
- 運用者に読書が見えるか：見えない（端末名と日付。O8・O9）。「すべての記録」を消した後：残る。退会後：消す（案）。
- 量：約 70 万。分割：しない。保持：外してから 1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `name` | `text` | 不可 | 読者が付ける |
| `model` | `text` | 不可 | — |
| `display_caps_id` | `text` | 可 | 電子ペーパーのとき |
| `wrap_public_key` | `bytea` | 不可 | 本の鍵をラップする相手 |
| `auth_public_key` | `bytea` | 不可 | 端末の資格情報 |
| `key_level` | `text` | 不可 | `hardware`・`os_keystore` |
| `reinstall_mark_hash` | `bytea` | 可 | 作り直しの印 |
| `state` | `text` | 不可 | `active`・`replaced`・`removed`・`lost`・`wiped` |
| `slot_kind` | `text` | 不可 | `normal`・`temporary`（回復待ちの間の仮の枠。[ADR-0083](../../decisions/0083-one-reader-per-device-and-temporary-slot.md)） |
| `slot_held_until` | `timestamptz` | 可 | 上限を超えたサインアウトの後、枠が空く時刻 |
| `history_after` | `timestamptz` | 可 | この時刻まで、位置とメモを返さない（[ADR-0082](../../decisions/0082-reader-sign-in-and-staged-recovery.md)） |
| `last_entry_seq` | `bigint` | 不可 | この端末へ出したライセンスの番号の、いちばん大きい値 |
| `registered_at` | `timestamptz` | 不可 | — |
| `last_seen_on` | `date` | 不可 | 日の単位 |

- `active` は、`temporary` を除いて読者ごとに 10 台まで。`temporary` は 1 台まで（読者の行を固めてから数える。PROP-DEVICE）。

### 2.5 `device_events`

登録・外す・なくしたの記録。30 日の回数を数える。

- 保存先：`rights`。書くのは `licence-service` だけ。
- 運用者に読書が見えるか：見えない（端末の操作だけ）。「すべての記録」を消した後：残る。退会後：消す（案）。
- 量：年 約 100 万（想定）。分割：しない。保持：1 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `event_no` | `integer` | 不可 | 主キーの 2 つ目 |
| `event` | `text` | 不可 | DT-REGDEV の出来事 |
| `counts_as_removal` | `boolean` | 不可 | — |
| `at` | `timestamptz` | 不可 | — |

### 2.6 `licence_entries`

端末 × 版の、最後に出した 1 件。履歴は持たない。

- 保存先：`rights`。書くのは `licence-service` だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。端末ごとの買った本・借りた本。「すべての記録」を消した後：買った本は残る。借りた本は `loans` と一緒に消える。退会後：消す（案）。
- 量：約 2,400 万/年。分割：`device_id` のハッシュで 16。保持：端末の行と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `device_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `edition_id` | `uuid` | 不可 | 主キーの 2 つ目 |
| `entry_seq` | `bigint` | 不可 | `devices.last_entry_seq` から採る。同じ本でも必ず増える |
| `type` | `text` | 不可 | `purchase`・`loan`・`stop` |
| `content_revs` | `integer[]` | 不可 | 鍵を入れた内容 |
| `valid_until` | `timestamptz` | 可 | `loan` のときだけ |
| `reason_code` | `text` | 可 | `stop` のときだけ |
| `ref_id` | `uuid` | 可 | `stop` の根拠。停止フラグか、取り消した権利か、終わった貸し出し |
| `key_id` | `text` | 不可 | 署名鍵 |
| `issued_at` | `timestamptz` | 不可 | — |

- `CHECK (type <> 'purchase' OR valid_until IS NULL)`、`CHECK (type <> 'loan' OR valid_until IS NOT NULL)`。
- `CHECK (type <> 'stop' OR ref_id IS NOT NULL)`。

### 2.7 `book_keys`

ラップした本の鍵。平文は `licence-service` のメモリに 5 分まで。

- 保存先：`rights`。書くのは `licence-service`（`package-sealer` の結果を受ける）だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：約 21 万＋世代。分割：しない。保持：買った人がいる限り。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `content_rev` | `integer` | 不可 | 主キーの 2 つ目 |
| `key_gen` | `integer` | 不可 | 主キーの 3 つ目 |
| `wrapped_key` | `bytea` | 不可 | `keys-prod` の KMS の鍵でラップする |
| `state` | `text` | 不可 | `current`・`previous`・`leaked` |
| `created_at` | `timestamptz` | 不可 | — |

- 緊急の読み取り（O10）の役割から `wrapped_key` の列を外す。

### 2.8 `licence_signing_keys`

署名鍵のマニフェスト。秘密側は KMS の中。

- 保存先：`rights`。書くのは `licence-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数行。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key_id` | `text` | 不可 | 主キー |
| `kms_key_arn` | `text` | 不可 | — |
| `public_key` | `bytea` | 不可 | アプリに入れるものと同じ |
| `state` | `text` | 不可 | `next`・`current`・`previous`・`revoked` |
| `trusted_received_before` | `timestamptz` | 可 | 漏れた鍵だけ |

- `next` と `current` は 1 つずつ。

## 3. 期限はどこにあるか

| 場所 | 期限 | 意味 |
| --- | --- | --- |
| `entitlements` | なし | 買った本に期限を付けない |
| `loans` | なし | 返す期限はない。借りた・返したの事実だけ |
| `licence_entries.valid_until` | あり | この端末が、つながずに開ける最後の時刻。`loan` だけ |
| 端末の `licences` | 文書の中 | 上の値のコピー |

会員をやめると `loans.ended_at` が入る。端末のローカルのライセンスは `valid_until` まで開く。2 つの時刻が違ってよいのは、このためである。
