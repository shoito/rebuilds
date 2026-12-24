# Data model: 本人の操作と法令の値

消す求め、書き出し、作者に見せる区切り、`legal.*` の値、表示の文、照会を持つ。振る舞いは [privacy-and-regulatory-japan.md](../privacy-and-regulatory-japan.md) と [speech-and-accessibility.md](../speech-and-accessibility.md)、決定は [ADR-0067](../../decisions/0067-accessible-text-requests.md)、[ADR-0069](../../decisions/0069-author-statistics-buckets.md)、[ADR-0070](../../decisions/0070-legal-catalogue-and-notices.md)。規約・道筋・横断の不変条件は [data-model.md](../data-model.md) にある。

- `author_stat_buckets` は人数を持たない。20 人に届かない区切りは、行そのものを作らない。
- `legal_values` の空の値は「値がない」で、0 とも「許す」とも読まない。
- 期間の値は全部が仮で、**法務の確認待ち（L9）**である。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    disclosure_texts }|..o{ order_disclosures : "shown_versions"
    authority_requests }o--|| operator_cases : "case"
    erase_requests {
        uuid request_id PK
    }
    history_export_requests {
        uuid request_id PK
    }
    author_stat_buckets {
        uuid edition_id PK
        date month PK
        integer bucket_no PK
        text status PK
    }
    legal_values {
        text key PK
        text row_key PK
        integer value_no PK
    }
    disclosure_texts {
        text item_code PK
        integer text_version PK
    }
    order_disclosures {
        text order_ref PK
    }
    authority_requests {
        uuid request_id PK
        uuid case_id FK
    }
    accessible_text_requests {
        uuid request_id PK
    }
    operator_cases {
        uuid case_id PK
    }
```

## 2. 表

### 2.1 `erase_requests`

消す求め。写しから戻した後に、もう一度消すための一覧。

- 置き場：`rights`。書くのは本人の操作の仕事だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。1 冊を消した求めの本の番号（下の締めまで）。「全部の記録」を消した後：残る。退会の後：残る。
- 量：月 数千（想定）。分割：しない。保持：終わりから 40 日（案。写しの 35 日より長く）と、求めた月の締めの、遅いほう。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `scope` | `text` | 不可 | `edition`・`all`・`account` |
| `edition_id` | `uuid` | 可 | `edition` のときだけ。求めた月の締めが終わったら空にする |
| `include_annotations` | `boolean` | 不可 | 既定は偽 |
| `requested_at` | `timestamptz` | 不可 | — |
| `cancellable_until` | `timestamptz` | 不可 | `all` は 24 時間の後、`account` は 7 日の後 |
| `reminded_at` | `timestamptz` | 可 | `account` だけ。始める前の日の知らせを、送信の事業者へ渡せた時刻。これがなければ `waiting` から進めない（CHECK） |
| `stage` | `text` | 不可 | `waiting`・`sync_done`・`link_pending`・`done`・`cancelled` |
| `link_due_on` | `date` | 可 | 異議の期間が終わる日 |
| `completed_at` | `timestamptz` | 可 | — |

### 2.2 `history_export_requests`

読書の記録の書き出し。

- 置き場：`rights`。書くのは本人の操作の仕事だけ。
- 運用者に読書が見えるか：見えない（求めた事実だけ）。「全部の記録」を消した後：消える。退会の後：消える。
- 量：月 数千（想定）。分割：しない。保持：ファイルは 7 日、行は 30 日（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `reader_id` | `uuid` | 不可 | — |
| `object_ref` | `text` | 可 | 本人の画面からだけ取れる |
| `state` | `text` | 不可 | `requested`・`ready`・`expired` |
| `expires_at` | `timestamptz` | 可 | — |

### 2.3 `author_stat_buckets`

作者に見せる区切り（[ADR-0069](../../decisions/0069-author-statistics-buckets.md)）。**人数を持たない。** 20 人に満たない区切りは行を作らない。

- 置き場：`rights`。書くのは `reading-ledger` の締めの作業だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：月 約 20 万（想定）。分割：しない。保持：13 か月（仮）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `edition_id` | `uuid` | 不可 | 主キーの 1 つ目 |
| `month` | `date` | 不可 | 主キーの 2 つ目 |
| `bucket_no` | `integer` | 不可 | 主キーの 3 つ目 |
| `status` | `text` | 不可 | 主キーの 4 つ目。`provisional`・`final` |
| `days` | `date[]` | 不可 | まとめた日 |
| `pages` | `integer` | 不可 | `provisional` は 10 ページ単位 |
| `below_threshold` | `boolean` | 不可 | 月の全体が 20 人未満。この時 `pages` は 0 で画面に出さない |

### 2.4 `legal_values`

`legal.*` の値の正本。AppConfig へは、ここから配る。

- 置き場：`rights`。書くのは運用の API だけ（法務と PM の承認の後）。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数百。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `key` | `text` | 不可 | 主キーの 1 つ目。DT-LEGAL の鍵 |
| `row_key` | `text` | 不可 | 主キーの 2 つ目。`legal.retention` の行など |
| `value_no` | `integer` | 不可 | 主キーの 3 つ目 |
| `value` | `jsonb` | 可 | 空は「値がない」 |
| `effective_from` | `timestamptz` | 不可 | — |
| `question_ids` | `text[]` | 不可 | `L9` など |
| `conclusion_ref` | `text` | 不可 | 結論の文書の番号 |

- 追記だけ。承認は `approvals`（`subject_type = 'legal_value'`）。

### 2.5 `disclosure_texts`

購入・入会の画面に出す文。事項のコードは privacy の領域の表のもの。

- 置き場：`rights`。書くのは運用の API だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数百。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `item_code` | `text` | 不可 | 主キーの 1 つ目 |
| `text_version` | `integer` | 不可 | 主キーの 2 つ目 |
| `body` | `text` | 不可 | — |
| `effective_from` | `timestamptz` | 不可 | — |

### 2.6 `order_disclosures`

注文か入会の時に出した文の組。本の ID を持たない。

- 置き場：`rights`。書くのは `licence-service` の、決済の知らせの受け口だけ。
- 運用者に読書が見えるか：見えない（注文の番号だけ）。「全部の記録」を消した後：残る。退会の後：決済の側の決まり。
- 量：月 約 130 万。分割：しない。保持：注文と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `order_ref` | `text` | 不可 | 主キー |
| `shown_versions` | `jsonb` | 不可 | 事項とバージョンの組 |
| `shown_at` | `timestamptz` | 不可 | — |

### 2.7 `authority_requests`

捜査機関などの照会。対象の人は案件の中にだけ書く。

- 置き場：`rights`。書くのは法務の画面だけ。
- 運用者に読書が見えるか：見えない（案件の中だけ）。「全部の記録」を消した後：残る。退会の後：残る。
- 量：年 数十（想定）。分割：しない。保持：L9 の結論まで消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `case_id` | `uuid` | 不可 | `operator_cases` |
| `agency_kind` | `text` | 不可 | — |
| `outcome` | `text` | 可 | `answered`・`partly`・`declined` |
| `decided_at` | `timestamptz` | 可 | — |

### 2.8 `accessible_text_requests`

電子データの提供（[ADR-0067](../../decisions/0067-accessible-text-requests.md)）。**障害の種類と証明の書類を持たない。**

- 置き場：`rights`。書くのは本人の操作の仕事だけ。
- 運用者に読書が見えるか：緊急の読み取り（O10）で見える。注文の番号。「全部の記録」を消した後：残る。退会の後：決済の側の決まり。
- 量：年 数百（想定）。分割：しない。保持：渡してから 1 年（案。L5）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 不可 | 主キー |
| `order_line_id` | `text` | 不可 | — |
| `state` | `text` | 不可 | `requested`・`checking`・`approved`・`ready`・`delivered`・`declined` |
| `eligibility_confirmed` | `boolean` | 可 | 確かめた・確かめられない |
| `checked_at` | `timestamptz` | 可 | — |
| `link_expires_at` | `timestamptz` | 可 | 7 日 |
| `decline_reason` | `text` | 可 | — |
