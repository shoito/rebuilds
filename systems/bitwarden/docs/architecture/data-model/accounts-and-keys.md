# Data model: アカウントと鍵

アカウント、開く手段ごとの包み、公開鍵の組。振る舞いは [crypto-core.md](../crypto-core.md)、鍵の階層は [ADR-0002](../../decisions/0002-key-hierarchy-and-server-knowledge.md)。区分の記号は [data-model.md](../data-model.md) の 3.3 節。

- 書く者は `account-api` だけ。組織の側（`org-api`）は、公開鍵を読むだけである。
- **`account_key`、`personal_wrap_key`、`export_key`、PRF の出力、回復コード、マスターパスワードは、どの列にも、どの要求にも現れない。**

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ key_wraps : "one per method"
    accounts ||--o{ identities : "live and sealed"
    identities }o--|| public_identities : "fingerprint"
    sealed_vaults |o--o{ key_wraps : "old wraps"
    sealed_vaults |o--o{ identities : "old keypair"

    accounts {
        uuid account_id PK
        text email UK
        int ak_epoch
        text status
    }
    key_wraps {
        uuid account_id PK
        bytea wrap_id PK
        text method
        bytea sealed_account_key
    }
    identities {
        uuid account_id PK
        bytea fingerprint PK
        int ak_epoch
        bytea sealed_private_keys
    }
    public_identities {
        bytea fingerprint PK
        uuid account_id
        bytea x25519_pub
        bytea ed25519_pub
    }
    sealed_vaults {
        uuid sealed_id PK
    }
```

## 2. `accounts`

1 人に 1 行。列の全部をここに集めた（どの領域の文書にもまとまっていなかった）。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `account_id` | `uuid` | 読める | 主キー。UUIDv4（[ADR-0028](../../decisions/0028-content-and-key-wrap-in-separate-rows.md)） |
| `email` | `text` | 読める | 小文字にそろえて一意。アプリの記録に書かない |
| `email_verified_at` | `timestamptz` | 読める | 確かめる前の行は作らない。NOT NULL |
| `previous_email`、`previous_email_notify_until` | `text`、`timestamptz` | 読める | 替えた後の 7 日（仮）、大事な知らせを古いほうへも送る。期限で空にする |
| `secondary_email`、`secondary_email_verified_at` | `text`、`timestamptz` | 読める | 任意。回復の知らせだけに使う |
| `display_name` | `text` | 読める | 任意、64 文字まで。組織のメンバーに見える。名簿には入れない（[ADR-0029](../../decisions/0029-signed-roster-chain.md)） |
| `locale` | `text` | 読める | メールの言語。既定は `ja` |
| `status` | `text` | 読める | `active`・`suspended`・`deleting`。残っている理由から求める値（下） |
| `suspended_at` | `timestamptz` | 読める | 止めた時刻。戻していない停止（`support_actions`）のうち、一番古いもの。1 つもなければ空 |
| `deletion_requested_at` | `timestamptz` | 読める | `deleting` の時だけ。72 時間の待ちの間も `deleting` にし、取り消したら空にして、`status` を求め直す。待ちの終わりは `deletion_jobs.not_before`。段は [ADR-0073](../../decisions/0073-deletion-order-and-precedence.md) |
| `ak_epoch` | `integer` | 読める | AK の世代。1 から始め、増やすだけ。`account_rekey` と作り直しで 1 上がる。`lost_ak_epoch` があれば、それより大きくする |
| `lost_ak_epoch` | `integer` | 読める | ふだんは空。復旧で `account_rekey` を失った時に、`narrowing_journal` にあった番号を入れる。空でない間は、包みを渡さず、個人の保管庫の継ぎ足しも受けない。次の入れ替えと作り直しは、これより大きい番号で行い、空に戻す（[ADR-0079](../../decisions/0079-osaka-warm-standby-and-reopen-order.md)） |
| `suite_write` | `smallint` | 読める | このアカウントが最後に書いた方式の番号。移行の残りを数えるためだけに使う。**端末は、この値で方式を選ばない**（[ADR-0004](../../decisions/0004-ciphertext-format-and-crypto-agility.md)） |
| `master_password_changed_at` | `timestamptz` | 読める | 設定の画面に出す |
| `created_at`、`updated_at` | `timestamptz` | 読める | |

- CHECK：`(status = 'deleting') = (deletion_requested_at IS NOT NULL)`、`ak_epoch >= 1`。
- `status` を書く時は、先にこの行をロックする。`deletion_requested_at` があれば `deleting`、なくて、戻していない停止があれば `suspended`、どちらもなければ `active`。同じトランザクションで書く。配布と書き込みは、停止と削除の求めのどちらが残っていても断る（2026-12-24 に決めた。前は、削除の求めの取り消しと、停止を戻す操作が、どちらも `active` と書けた。片方を終えると、もう片方まで解ける順番があった）。
- `ak_epoch` を下げる `UPDATE` は、トリガーで拒む。
- 持たない列：マスターパスワードの長さや強さ、ヒント、生年月日（年齢を集めるかは L6）、2 段階のログインの有無（`two_step_methods` から出す）。
- 索引：主キー、`email` の一意。S1 で 250,000 行。

## 3. `key_wraps`

開く手段ごとの、AK の包み。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `account_id`、`wrap_id` | `uuid`、`bytea` | 読める | 主キー。`wrap_id` は手段の ID：OPAQUE の `credential_id`、パスキーの資格情報の ID、回復コードの `recovery_code_id`。封の文脈の `object_id` と同じ値 |
| `method` | `text` | 読める | `password`・`passkey`・`recovery` |
| `ak_epoch` | `integer` | 読める | 封の文脈の `key_epoch` |
| `sealed_account_key` | `bytea` | **暗号文** | 32 バイトの AK の封。162 バイト。`COSE_Encrypt0` |
| `sealed_id` | `uuid` | 読める | 作り直しで封じた古い包みだけに入る。`sealed_vaults` への参照 |
| `created_at` | `timestamptz` | 読める | |

- 部分的な一意：`(account_id) WHERE method = 'password' AND sealed_id IS NULL`。
- `sealed_id` が空の行の `ak_epoch` は、`accounts.ak_epoch` と同じでなければならない。遅延の制約のトリガーで見る。
- 渡すのは、DT-LOGIN-001 の「渡す」になった要求にだけ。`sealed_id` のある行は、「前の保管庫を開く」口からだけ渡す。
- **盗まれると**：封そのものからは推測できないが、包みは「当たったか」を確かめる材料になる。パスワードの包みは、種（[login-keyservice.md](login-keyservice.md)）がなければ推測の計算を始められない。パスキーと回復コードの包みは、もとが 256 ビットの値なので推測の対象にならない。

## 4. `identities`

自分の秘密鍵の組の封。端末が開いて、組織の鍵の箱を開く。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `account_id`、`fingerprint` | `uuid`、`bytea`（32） | 読める | 主キー。`fingerprint` は `public_identities` への参照。今の組は、`public_identities.retired_at` が空のもの |
| `ak_epoch` | `integer` | 読める | 封じている AK の世代。`sealed_id` が空の行は、前の組も `accounts.ak_epoch` と同じ |
| `sealed_private_keys` | `bytea` | **暗号文** | X25519 と Ed25519 の秘密鍵の封 |
| `sealed_id` | `uuid` | 読める | 作り直しで封じたもの |
| `created_at` | `timestamptz` | 読める | |

- `account_rekey` の切り替えで、前の組も新しい AK で封じ直す。前の公開鍵にあてた箱がなくなり、名簿に新しい指紋が載ったら、前の行を消す。前の公開鍵は `public_identities` に残る。

> 2026-12-24 の注記：前は、切り替えで前の行を消していた。本人だけが開けるコレクションが、開かなくなった（[crypto-core.md](../crypto-core.md) の 4.7 節）。

## 5. `public_identities`

公開鍵の控え。**消したアカウントと、替える前の公開鍵も残る。** 名簿、権限の表、目録の署名を、残ったメンバーの端末が確かめるために要る。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `fingerprint` | `bytea`（32） | 読める | 主キー。計算は [crypto-core.md](../crypto-core.md) の 4.4 節 |
| `account_id` | `uuid` | 読める | 指紋の計算に入っている。アカウントを消した後も残るので、外部キーにしない |
| `suite` | `smallint` | 読める | |
| `x25519_pub`、`ed25519_pub` | `bytea`（32） | 読める | |
| `created_at`、`retired_at` | `timestamptz` | 読める | `retired_at` の後は、新しい箱の宛先にしない |

- 追記だけ。`UPDATE` は `retired_at` に 1 回だけ許す。
- サーバーは、この表の行を足したり替えたりできる。だから**端末は、この表を信じない。** 計算し直した指紋が、確かめた名簿の指紋と合う時だけ使う（[ADR-0005](../../decisions/0005-organization-sharing-and-key-verification.md)）。
- 消す時：どの組織の名簿からも指されず、アカウントもない行（ADR-0073）。
