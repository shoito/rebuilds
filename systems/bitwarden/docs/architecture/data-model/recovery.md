# Data model: 回復

回復コード、待ちのある依頼、封印した保管庫、組織の回復、脱退した人の仕事用の引き継ぎ。振る舞いは [recovery.md](../recovery.md)。

書き込み元は、個人の表が `account-api`、組織の表が `org-api`。期限と通知は `worker`。**運用者とサポートの役割には、どの表にも書く権限がない**（[ADR-0065](../../decisions/0065-support-console-without-takeover-actions.md)）。

## 1. ER 図

```mermaid
erDiagram
    accounts ||--o{ recovery_codes : "one confirmed"
    recovery_codes ||--|| key_wraps : "recovery wrap"
    accounts ||--o{ recovery_requests : "one open"
    recovery_requests ||--o{ recovery_notices : "every step"
    recovery_requests |o--o| sealed_vaults : "reset"
    accounts ||--o{ sealed_vaults : "up to two"
    organizations ||--o{ org_recovery_keys : "generations"
    org_recovery_keys ||--o{ org_recovery_key_boxes : "per recovery admin"
    organizations ||--o{ org_recovery_requests : "up to 20 open"
    organizations ||--o{ work_handover_requests : "two approvals"
    collections ||--o{ work_handover_requests : "work only"

    recovery_codes {
        bytea recovery_code_id PK
        text state
        bytea auth_hash
    }
    recovery_requests {
        uuid request_id PK
        text path
        text state
        timestamptz ready_at
    }
    recovery_notices {
        uuid request_id PK
        text kind PK
        text channel PK
    }
    sealed_vaults {
        uuid sealed_id PK
        int ak_epoch
        timestamptz purge_at
    }
    org_recovery_keys {
        uuid org_id PK
        int recovery_epoch PK
        bytea fingerprint
    }
    org_recovery_key_boxes {
        uuid org_id PK
        int recovery_epoch PK
        uuid account_id PK
        bytea recovery_key_box
    }
    org_recovery_requests {
        uuid request_id PK
        uuid target_account_id
        text state
    }
    work_handover_requests {
        uuid request_id PK
        uuid recipient_account_id
        text state
    }
```

## 2. `recovery_codes`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `recovery_code_id` | `bytea`（16） | 読める | 主キー。端末が作る乱数。コードの一部ではない。`key_wraps.wrap_id` と同じ値 |
| `account_id` | `uuid` | 読める | |
| `auth_hash` | `bytea`（32） | **ハッシュ** | `recovery/auth` の SHA-256。もとの値は、回復を使う時に 1 回だけ届く |
| `state` | `text` | 読める | `issued`・`confirmed`・`replaced` |
| `replaces_id` | `bytea` | 読める | 作り直しの途中の新しい行だけに入る |
| `confirmed_at`、`last_checked_at` | `timestamptz` | 読める | 1 年ごとの確認 |
| `attempts_today`、`attempts_on` | | 読める | 1 日 10 回 |
| `sealed_id`、`created_at` | | 読める | |

- 作り直しの間は、古い行と新しい行の 2 つが並ぶ。領域の文書の「`account_id` で一意」では、これを置けない。部分的な一意を 2 つにした：`(account_id) WHERE replaces_id IS NULL AND state <> 'replaced' AND sealed_id IS NULL` と、`(account_id) WHERE replaces_id IS NOT NULL AND sealed_id IS NULL`。新しいコードを確認したら、1 つのトランザクションで古い行を `replaced` にし、古いラップ済みの鍵を消し、`replaces_id` を空にする。
- **回復コードと `recovery/kek` は届かない。** 確認の入力も、端末の中で終わる。
- `auth_hash` から `recovery/kek` に近づけないことは、レビューで確認する（CR-21。未実施）。

## 3. `recovery_requests` と `recovery_notices`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `request_id` | `uuid` | 読める | 主キー |
| `account_id` | `uuid` | 読める | 一意：進んでいるもの（`requested`・`waiting`・`ready`）は 1 つ |
| `path` | `text` | 読める | `R4`・`R5`・`R6`・`R9` |
| `state` | `text` | 読める | recovery.md の 4.3 節の図 |
| `started_ip`、`started_device_kind` | `inet`、`text` | 読める | 通知に出す。終わったら IP を空にする |
| `first_notice_at`、`paused_seconds`、`ready_at` | | 読める | 待ちは最初の通知から数える。通知を送れない間の長さを足す |
| `expires_at`、`completed_at`、`cancelled_at`、`cancelled_by` | | 読める | `cancelled_by` は `device`・`email`・`key_change`（本人が鍵か回復コードを替えた） |

- `ready_at` を早める `UPDATE` は、トリガーで拒否する。遅らせることだけができる。
- `recovery_notices`：主キー `(request_id, kind, channel)`。`handed_off_at`、`result`。5 回 × メールと端末。止める設定の列はない。
- 待ちは、サーバーが守る手順である。悪意のあるサーバーは飛ばせるが、飛ばしても中身は開かない（[ADR-0035](../../decisions/0035-recovery-waits-and-sealed-vault.md)）。

## 4. `sealed_vaults`

作り直しの前の、個人の保管庫のまとまり。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `sealed_id` | `uuid` | 読める | 主キー |
| `account_id`、`vault_id` | `uuid` | 読める | 1 アカウントに、消えていないものが 2 つまで |
| `ak_epoch` | `integer` | 読める | 封印した時の値。新しいアカウントは、これに 1 足して始める |
| `had_two_step` | `boolean` | 読める | 真なら、前のマスターパスワードで開く時に、前の手段も求める |
| `sealed_at`、`purge_at` | `timestamptz` | 読める | `purge_at` は 90 日後 |
| `early_purge_requested_at` | `timestamptz` | 読める | 本人が早期削除を依頼した時刻。72 時間後に消す。取り消せる |
| `imported_at`、`purged_at` | `timestamptz` | 読める | |

- **行をコピーしない。** `vaults`・`key_wraps`・`identities`・`opaque_records`・`login_passkeys`・`two_step_methods`・`two_step_backup_codes`・`recovery_codes` の行に、`sealed_id` を付けるだけである。項目とマニフェストは、`vaults` の印でまとめて外れる。
- 「封印した」は、同期に出さないという意味である。**新しい暗号をかけるわけではない。** DB を盗んだ者から見れば、現在の保管庫と同じ強さで、弱い前のマスターパスワードなら同じように危ない。
- 90 日間、盗まれうるコピーが 1 人に最大 3 つになる。
- 消す順は [ADR-0073](../../decisions/0073-deletion-order-and-precedence.md)。

## 5. 組織の回復

**`org_recovery_keys`**：主キー `(org_id, recovery_epoch)`。`public_key`、`fingerprint`（名簿にもある）、`state`（`current`・`retiring`）、`created_at`。すべて「読める」。入れ替えが終わったら古い行を消す。`key_epoch` と紛らわしいので、世代の列を `recovery_epoch` にした。

**`org_recovery_key_boxes`**：主キー `(org_id, recovery_epoch, account_id)`。`recovery_key_box`（**暗号文**。回復の秘密鍵の HPKE の箱）、`recipient_fingerprint`、`signer_fingerprint`。

- 平文の回復の秘密鍵は、どこにも届かない。書き出す画面もない。
- **宛先の公開鍵は、`org_recovery_keys` でなく、確認した名簿の指紋から決める。** サーバーが別の公開鍵を配っても使わせないためである（CR-22。未実施）。

**`org_recovery_requests`**

| 列 | 区分 | 意味と制約 |
| --- | --- | --- |
| `request_id`、`org_id`、`target_account_id` | 読める | 対象ごとに、進んでいるものは 1 つ |
| `requested_by_account_id`、`reason_code`、`case_ref` | 読める | 自由な文は置かない |
| `state` | 読める | DT-REC-002 |
| `approved_by_1`、`approved_at_1`、`approved_by_2`、`approved_at_2` | 読める | 2 人は別の人で、対象と違う。CHECK |
| `single_admin_wait_until` | 読める | 1 人で進める 24 時間 |
| `expires_at`、`completed_at`、`cancelled_at` | 読める | |

**`work_handover_requests`**：`request_id`、`org_id`、`collection_id`（`work` だけ）、`left_account_id`、`recipient_account_id`、`state`（DT-REC-003）、承認の 4 列（上と同じ形）、`reason_code`、`item_count`、`expires_at`。すべて「読める」。暫定の扱い（2026-12-23）では、`state` は `requested` で止め、`expires_at` は空にする（DOC-075）。

- 領域の文書の `reason` は、自由な文を置かない決まりに合わせて `reason_code` にした。
- 承認数は、サーバーが守る手順で、暗号の保護ではない。DB を書き換えられる者は、承認を作れる。それでも、回復の管理者の端末がなければ開かない。
