# Data model: 保管庫と同期

保管庫、項目の暗号文、ラップ済みの鍵、3 段のマニフェスト、鍵のローテーションの下書き、復旧の世代。振る舞いは [sync-and-offline.md](../sync-and-offline.md)、分け方の理由は [ADR-0028](../../decisions/0028-content-and-key-wrap-in-separate-rows.md)。端末側は [device-stores.md](device-stores.md)、暗号文の内部構造は [item-contents.md](item-contents.md)。

書き込み元は `sync-api` だけ。例外は 2 つで、`sync_restore_state` は infrastructure のワークフローだけが追加し、`account_change_markers` は 3 つの API が関数を通して替える。

## 1. ER 図

```mermaid
erDiagram
    accounts |o--o{ vaults : "personal"
    organizations |o--o{ vaults : "collection"
    vaults ||--o{ vault_items : "ciphertext"
    vault_items ||--o| item_key_wraps : "current wrap only"
    vaults ||--o{ manifest_headers : "180 day chain"
    vaults ||--|| manifest_tables : "current"
    vaults ||--o{ manifest_buckets : "up to 256"
    vaults ||--o{ rekey_drafts : "24 hours"
    rekey_drafts ||--o{ rekey_draft_items : "new wraps"
    accounts ||--|| account_change_markers : "one bit answer"

    vaults {
        uuid vault_id PK
        text kind
        bigint vault_seq
        bigint manifest_rev
        int key_epoch
    }
    vault_items {
        uuid vault_id PK
        uuid object_id PK
        bigint object_rev
        bytea sealed_content
        boolean tombstone
    }
    item_key_wraps {
        uuid vault_id PK
        uuid object_id PK
        int key_epoch
        bytea sealed_item_key
    }
    manifest_headers {
        uuid vault_id PK
        bigint manifest_rev PK
        bytea header_hash
        uuid op_id
    }
    manifest_tables {
        uuid vault_id PK
        bytea entries
    }
    manifest_buckets {
        uuid vault_id PK
        int bucket_no PK
        bytea entries
    }
    rekey_drafts {
        uuid draft_id PK
        int target_epoch
    }
    rekey_draft_items {
        uuid draft_id PK
        uuid object_id PK
        bytea sealed_item_key
    }
    account_change_markers {
        uuid account_id PK
        bytea marker
    }
    sync_restore_state {
        int restore_epoch PK
        text reason
    }
```

`sync_restore_state` は、すべての保管庫に効く 1 つの値なので、どの表ともつながない。

## 2. `vaults`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `vault_id` | `uuid` | 読める | 主キー。UUIDv4。コレクションでは `collection_id` と同じ値 |
| `kind` | `text` | 読める | `personal`・`collection` |
| `owner_account_id`、`org_id` | `uuid` | 読める | `kind` に応じて、どちらか 1 つだけ。CHECK |
| `vault_seq` | `bigint` | 読める | サーバーが振る。取りに行く目印。**保護には使わない** |
| `manifest_rev`、`manifest_hash` | `bigint`、`bytea` | 読める | 現在のヘッダー |
| `key_epoch` | `integer` | 読める | 個人では `accounts.ak_epoch` と同じ。コレクションでは鍵の世代。**コレクションの世代の正本はここだけ** |
| `item_count` | `integer` | 読める | 削除マーカーを除く。上限 10,000／5,000 |
| `sealed_id` | `uuid` | 読める | 作り直しで封印した保管庫。**同期に出さない** |
| `created_at`、`updated_at` | `timestamptz` | 読める | |

- 一意：`(owner_account_id) WHERE kind = 'personal' AND sealed_id IS NULL`。現在の個人保管庫は 1 つ。
- 書き込みは、この行を `FOR UPDATE` で取ってから始める。1 つの保管庫の書き込みは、1 列に並ぶ。

## 3. `vault_items` と `item_key_wraps`

**`vault_items`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `vault_id`、`object_id` | `uuid` | 読める | 主キー。`object_id` は端末が作る UUIDv4 |
| `object_rev` | `bigint` | 読める | 端末が 1 ずつ進める |
| `sealed_content` | `bytea` | **暗号文** | 項目の中身の封印。1 KiB の段階で 1,155 バイト。名前、URL、利用者名、種類、メモ、履歴、ゴミ箱の状態は、すべてこの中 |
| `content_hash` | `bytea`（32） | 読める | 暗号文の SHA-256。コンテンツハッシュではない |
| `size_class` | `smallint` | 読める | 段（1、2、4、8、16、32、64）。`sealed_content` の長さと合うこと |
| `suite`、`format` | `smallint` | 読める | 移行の残りを数える。端末は許可リストで決める |
| `created_seq` | `bigint` | 読める | 初めて受けた時の `vault_seq`。**落とさない。** 「渡した範囲」から項目を出すのに必要（[ADR-0064](../../decisions/0064-audit-event-shape-and-delivery-ranges.md)） |
| `updated_seq` | `bigint` | 読める | 最後に受けた時の `vault_seq` |
| `written_at` | `timestamptz` | 読める | サーバーが受けた時刻。オフラインで作った時刻ではない |
| `tombstone` | `boolean` | 読める | 真なら `sealed_content` と `size_class` が空で、ラップ済みの鍵の行もない。CHECK |

**`item_key_wraps`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `vault_id`、`object_id` | `uuid` | 読める | 主キー。`vault_items` への外部キー |
| `object_rev` | `bigint` | 読める | 中身と同じ番号 |
| `key_epoch` | `integer` | 読める | `vaults.key_epoch` と同じ |
| `sealed_item_key` | `bytea` | **暗号文** | `item_key` の封印。162 バイト。個人は `personal_wrap_key`、コレクションは `collection_key` で封印する |

- 索引：主キーと、`vault_items (vault_id, updated_seq)`。
- 1 つの項目に、ラップ済みの鍵は今の 1 行だけ。世代が混ざらないことを主キーで示す。
- 中身とラップ済みの鍵の `object_rev` は、`commit_vault()` の中で確認する。毎日の検査で、食い違いを 0 件と数える。
- S1：3,810 万行ずつ。削除マーカーとゴミ箱で 1 割増し。
- **サーバーは、項目が下書きか、本システムが使う項目か、パスキーを含むか、ゴミ箱にあるかを知らない。** ただし、時刻と大きさの並びから適用できることはある。

## 4. マニフェスト

**`manifest_headers`**

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `vault_id`、`manifest_rev` | | 読める | 主キー |
| `header` | `bytea` | **読める・作れない** | 端末が認証したヘッダー（[ADR-0024](../../decisions/0024-manifest-header-chain-and-buckets.md)）。個人は HMAC、コレクションは署名。サーバーは読めるが、正しいものを作れない |
| `header_hash`、`prev_hash` | `bytea`（32） | 読める | チェーン |
| `op_id` | `uuid` | 読める | 保管庫の中で一意。二重送信を見分ける |
| `writer_fingerprint` | `bytea`（32） | 読める | ヘッダーからコピーする |
| `restore_epoch`、`written_at` | | 読める | |

- 180 日を過ぎた行を `worker` が消す。現在のヘッダーは、古くても消さない。
- S1：1 日 225,000 行、180 日で約 4,050 万行。月で分ける。`op_id` の一意は区画の中でしか効かないので、同じ保管庫の行をロックした後に、前の区画も見る。

**`manifest_tables`**（保管庫ごとに 1 行）と **`manifest_buckets`**（`bucket_no` 0〜255、空の組は行がない）：`entries`（**読める**。項目の ID、`object_rev`、暗号文のハッシュ、削除マーカー）、`hash`。今のものだけを持つ。

- S1：150 項目の保管庫で組が約 114 なので、`manifest_buckets` は約 2,900 万行。1 組の中身は小さく、行のヘッダーのほうが大きい。`manifest-poc` で、組の数を減らすか、表と一緒に 1 行に置くかを測る。

## 5. 鍵のローテーションの下書き

`account_rekey` と、コレクションの世代の更新の両方が使う。領域の文書にあった `account_rekey_drafts` をこの 2 つの表に合わせた。

| 表 | 列 | 区分 |
| --- | --- | --- |
| `rekey_drafts` | `draft_id`（主キー）、`vault_id`、`kind`（`account`・`collection`）、`from_epoch`、`target_epoch`、`base_manifest_rev`、`started_by_account_id`、`started_at`、`expires_at` | 読める |
| `rekey_draft_items` | `(draft_id, object_id)`（主キー）、`object_rev` | 読める |
| 同 | `sealed_item_key` | **暗号文** |

- 24 時間で捨てる。同じ保管庫に 2 つの下書きがあってよく、先に切り替えたほうを採る。
- 切り替えは、端末が `draft_id` を指す 1 回のリクエストである。サーバーは 1 つのトランザクションで、`item_key_wraps` を書き換え、`vaults.key_epoch` を進め、ヘッダーを追加し、新しい箱かラップ済みの鍵を置き、古いものと下書きを消す。
- **サーバーは、下書きのラップ済みの鍵が正しい鍵で封じられたかを確認できない。** 開けないラップ済みの鍵を置かれても、見つけるのは端末である。

## 6. 通知と復旧

**`account_change_markers`**：`account_id`（主キー）、`marker`（16 バイトの乱数）、`changed_at`。すべて「読める」。変更のたびに乱数を替える。再接続した端末が前の値を渡し、同じなら「変わっていない」の 1 ビットを返す。失っても、端末が `heads` を呼ぶだけである。

**`sync_restore_state`**：`restore_epoch`（主キー。1 ずつ増やす）、`raised_at`、`reason`（`region_failover`・`backup_restore`・`drill`）、`extensions_until`（14 日）、`raised_by_workflow_run`。追記だけ。現在の値は最大の行。

- **上げただけで、端末の保護が 1 段緩む**（分岐の統合を認める。[ADR-0026](../../decisions/0026-resend-after-restore-epoch.md)）。だから、2 人の承認のあるワークフローだけが書き、値と時刻を状態のページに出す。計画した切り替えでは上げない。
- 悪意のあるサーバーは、この値を好きに言える。端末は、ローカルの新しい項目を消さない（CR-32。未実施）。
