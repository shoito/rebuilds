# Data model: コレクション

コレクション、署名付きの権限の表、配布のコピー、人ごとの鍵の箱。振る舞いは [organizations-and-sharing.md](../organizations-and-sharing.md)、鍵の更新は [ADR-0032](../../decisions/0032-member-removal-and-staged-rekey.md)。項目とマニフェストは、個人と同じ [vaults-and-sync.md](vaults-and-sync.md) の表に入る。

書き込み元は `org-api`。鍵の世代の切り替えだけは、`sync-api` が 1 つのトランザクションで、箱と権限の表も書く。

## 1. ER 図

```mermaid
erDiagram
    organizations ||--o{ collections : "owns"
    collections ||--|| vaults : "same id"
    collections ||--|{ collection_acls : "signed chain"
    collections ||--o{ collection_access : "copy for delivery"
    collections ||--o{ collection_key_boxes : "current epoch"
    accounts ||--o{ collection_access : "permission"
    public_identities ||--o{ collection_key_boxes : "recipient and sender"

    collections {
        uuid collection_id PK
        uuid org_id
        text kind
        timestamptz rekey_pending_since
    }
    vaults {
        uuid vault_id PK
        int key_epoch
    }
    collection_acls {
        uuid collection_id PK
        bigint acl_rev PK
        bytea document
    }
    collection_access {
        uuid collection_id PK
        uuid account_id PK
        text permission
    }
    collection_key_boxes {
        uuid collection_id PK
        int key_epoch PK
        bytea recipient_fingerprint PK
        bytea collection_key_box
    }
```

## 2. `collections`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `collection_id` | `uuid` | 読める | 主キー。`vaults.vault_id` への外部キー |
| `org_id` | `uuid` | 読める | |
| `kind` | `text` | 読める | `shared`・`work`・`admin`・`settings`。**サーバーは種類を知る**（[data-model.md](../data-model.md) の 9 節の G1） |
| `work_owner_account_id` | `uuid` | 読める | `work` の時だけ。CHECK |
| `current_acl_rev` | `bigint` | 読める | 増やすだけ |
| `rekey_pending_since`、`rekey_reason` | | 読める | 鍵のローテーション待ち。`member_removed`・`identity_changed`・`recovery_key_changed` |
| `created_at` | `timestamptz` | 読める | |

- 一意：`(org_id, kind) WHERE kind IN ('admin', 'settings')`、`(org_id, work_owner_account_id) WHERE kind = 'work'`。
- **名前の列はない。** 名前は、コレクションの中の設定の項目と、`admin` のコレクションのバックアップにあり、どちらも暗号文である。
- 鍵の世代は `vaults.key_epoch` だけに持つ。

## 3. `collection_acls`

権限の表のチェーン。列は `org_rosters` と同じ形：`(collection_id, acl_rev)`（主キー）、`document`（**読める・作れない**）、`document_hash`、`prev_hash`、`signer_fingerprint`、`roster_rev`、`accepted_at`。追記だけ。

- 文書の中身：（アカウント、権限）の列、鍵の世代、脱退した人の締め（[ADR-0030](../../decisions/0030-collection-access-list-and-groups.md)）。
- 最初の表は所有者か管理者、次からは、その時の `manage` の人が署名する。

## 4. `collection_access`

`sync-api` が、誰に暗号文を渡すかを決める表。権限の表のコピーに、配布を止めた印を追加したもの。領域の文書にはなく、データモデル工程で追加した。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `collection_id`、`account_id` | `uuid` | 読める | 主キー |
| `permission` | `text` | 読める | `use`・`view`・`edit`・`manage` |
| `acl_rev` | `bigint` | 読める | どの表からコピーしたか |
| `delivery_stopped_at` | `timestamptz` | 読める | 担当を外した時に、署名より先に書ける |

- 読み出しは、`org_members` と `collection_access` の両方で止まっていない人にだけ渡す。
- **サーバーは、この表を好きに変えられる。** 追加しても、鍵の箱がなければ中身は開かない。外しても、端末は署名付きの表を見て、ローカルの中身を消さない（DT-SYNC-002 の行 10）。

## 5. `collection_key_boxes`

人ごとに包んだ `collection_key`。領域の文書の `collection_key_wraps` をこの名前に替えた。共通鍵の封印は `_wraps`、公開鍵の箱は `_boxes` と呼び分ける。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `collection_id`、`key_epoch`、`recipient_fingerprint` | | 読める | 主キー |
| `recipient_kind` | `text` | 読める | `member`・`org_recovery` |
| `recipient_account_id` | `uuid` | 読める | `org_recovery` では空。CHECK |
| `collection_key_box` | `bytea` | **暗号文** | `COSE_Sign1` の中の `hpke_box`。渡した人の署名付き（[ADR-0016](../../decisions/0016-hpke-envelope-and-sender-authentication.md)） |
| `sender_fingerprint`、`created_at` | | 読める | |

- 現在の世代の行だけを残す。切り替え時に古い世代の行を消す。
- どのコレクションにも、`org_recovery` 宛ての行が 1 つある。毎日の検査で数える。
- **この箱を開けるのは、受け取る人の秘密鍵だけ。** 秘密鍵は AK で、AK は開く手段で開く。だから、1 人の弱いマスターパスワードが当たれば、その人の行の箱がすべて開く。`org_recovery` の箱は、回復の管理者の 1 人が当たれば開く。
