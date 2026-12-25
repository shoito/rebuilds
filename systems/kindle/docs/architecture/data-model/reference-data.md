# Data model: 辞書と機種の表

辞書の元とパック、電子ペーパーの機種の対応機能を持つ。振る舞いは [search-and-dictionary.md](../search-and-dictionary.md) と [epaper.md](../epaper.md)、決定は [ADR-0036](../../decisions/0036-display-caps-table-and-unknown-devices.md)、[ADR-0038](../../decisions/0038-epaper-device-admission.md)、[ADR-0064](../../decisions/0064-dictionary-packs-and-licences.md)。規約・流れ・横断的な不変条件は [data-model.md](../data-model.md) にある。

- 読者の行を持たない。どの辞書を引いたか、どの語を引いたかを、サーバーに送らない。
- 本の中の検索用索引は、表ではなくパッケージの `search` の部分である（[ADR-0062](../../decisions/0062-in-book-search-by-scanning.md)）。サーバーに、本文を横断する索引を置かない。
- 売り場の検索は、`metadata_revisions` の題・著者・ISBN だけを引く（P18）。別の検索基盤を置かない。

## 1. ER 図

主キーと、ほかの表を指す列だけを描く。

```mermaid
erDiagram
    dict_sources ||--|{ dict_packs : "packed as"
    display_caps ||--o{ device_admissions : "tested"
    dict_sources {
        text source_id PK
    }
    dict_packs {
        text pack_id PK
        integer pack_version PK
        text source_id FK
    }
    display_caps {
        text display_caps_id PK
        integer caps_version PK
    }
    device_admissions {
        text display_caps_id PK
        text os_version PK
        text app_version PK
        text row_code PK
    }
```

## 2. 表

### 2.1 `dict_sources`

辞書の元のデータと条件（[ADR-0064](../../decisions/0064-dictionary-packs-and-licences.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数行。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `source_id` | `text` | 不可 | 主キー |
| `name` | `text` | 不可 | — |
| `licence` | `text` | 不可 | — |
| `attribution` | `text` | 不可 | 出典の画面に出す文 |
| `encryption_allowed` | `boolean` | 不可 | CC BY-SA のデータは偽 |
| `fetched_at` | `timestamptz` | 不可 | — |

### 2.2 `dict_packs`

端末に配る辞書パック。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：年 数十。分割：しない。保持：公開をやめてから 2 年（案）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `pack_id` | `text` | 不可 | 主キーの 1 つ目 |
| `pack_version` | `integer` | 不可 | 主キーの 2 つ目 |
| `source_id` | `text` | 不可 | `dict_sources` |
| `lang_from` | `text` | 不可 | — |
| `lang_to` | `text` | 不可 | — |
| `object_sha256` | `bytea` | 不可 | パックのファイル |
| `signature` | `bytea` | 不可 | — |
| `sealed` | `boolean` | 不可 | — |
| `size_bytes` | `bigint` | 不可 | — |
| `published_at` | `timestamptz` | 可 | — |
| `withdrawn_at` | `timestamptz` | 可 | — |

- `sealed` が真なら、元の `encryption_allowed` も真（トリガー）。

### 2.3 `display_caps`

電子ペーパーの機種の対応機能（[ADR-0036](../../decisions/0036-display-caps-table-and-unknown-devices.md)）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数十。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `display_caps_id` | `text` | 不可 | 主キーの 1 つ目 |
| `caps_version` | `integer` | 不可 | 主キーの 2 つ目 |
| `maker` | `text` | 不可 | — |
| `model` | `text` | 不可 | — |
| `caps` | `jsonb` | 不可 | [epaper.md](../epaper.md) の 4.1 節の 10 項目 |
| `state` | `text` | 不可 | `candidate`・`supported`・`paused`・`ended` |

### 2.4 `device_admissions`

機種の確認結果（DT-DEVICE）。

- 保存先：`rights`。書くのは `catalog-service` だけ。
- 読者の行ではない。運用者に読書が見えるか：読書を含まない。
- 量：数百。分割：しない。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `display_caps_id` | `text` | 不可 | 主キーの 1 つ目 |
| `os_version` | `text` | 不可 | 主キーの 2 つ目 |
| `app_version` | `text` | 不可 | 主キーの 3 つ目 |
| `row_code` | `text` | 不可 | 主キーの 4 つ目。`DV-*` |
| `measured` | `jsonb` | 不可 | — |
| `passed` | `boolean` | 不可 | — |
| `tested_at` | `timestamptz` | 不可 | — |
