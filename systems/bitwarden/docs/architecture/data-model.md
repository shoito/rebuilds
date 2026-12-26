# Data model: Bitwarden

本システムの状態の、置き場所と規約の正本。表の列の正本は [data-model/](data-model/) の 13 のファイルで、この文書は、規約、マニフェスト、全体の ER 図、流れ、横断的な不変条件を持つ。領域の文書の「data-model」の項目は、提案の記録として残す。列や名前が違うときは、ここが正である。値（期間、上限、大きさ）は ADR が正である。

方針は 4 つである。

1. **すべての列に、サーバーが読めるかを書く。** 書いていない列は作れない（3.3 節）。
2. **1 つの表には、書き込み元を 1 つだけ決める。** 書き込み元が 2 つ以上ある表は、関数と役割で行を分ける。
3. **署名付きの文書が正本で、サーバーの表はそのコピーである。** 名簿、権限の表、方針、マニフェストがこれに当たる。食い違えば、端末は文書に従う。
4. **消える時と、消す順を、すべての表に決める**（3.6 節）。

この設計は PoC でも、独立した暗号のレビューでも、まだ確認していない。

## 1. ファイルの構成

| ファイル | 中身 | 表の数 |
| --- | --- | --- |
| [accounts-and-keys.md](data-model/accounts-and-keys.md) | アカウントのすべての列、AK のラップ済みの鍵、公開鍵ペア | 4 |
| [login-and-sessions.md](data-model/login-and-sessions.md) | 登録の記録、試行、確認、端末、セッション、2 段階認証 | 10 |
| [login-keyservice.md](data-model/login-keyservice.md) | シードと秘密鍵の保存先。表ではない | — |
| [vaults-and-sync.md](data-model/vaults-and-sync.md) | 保管庫、項目、包み、マニフェスト、下書き、復旧の世代 | 10 |
| [organizations.md](data-model/organizations.md) | 組織、名簿のチェーン、メンバー、招待、方針 | 5 |
| [collections.md](data-model/collections.md) | コレクション、権限の表のチェーン、鍵の箱 | 4 |
| [recovery.md](data-model/recovery.md) | 回復コード、依頼、封印した保管庫、組織の回復、引き継ぎ | 8 |
| [audit-and-support.md](data-model/audit-and-support.md) | 監査、チェーン、渡した範囲、サポートの案件 | 5 |
| [billing.md](data-model/billing.md) | 契約、席、使えるもの、代行 | 8 |
| [operations.md](data-model/operations.md) | 送信の記録、消すジョブ、保全フラグ、上限、`legal.*`。`narrowing_journal` | 9 |
| [item-contents.md](data-model/item-contents.md) | 暗号文の内部構造、書き出しのファイル | — |
| [device-stores.md](data-model/device-stores.md) | 端末内とメモリ | — |
| [stores.md](data-model/stores.md) | Aurora の外の保存先と、**盗まれた時に渡るもの** | — |

`prod` の Aurora の表は 64。ほかに、`client-release` の 2 つ、`watch` の 1 つ、`security` の台帳の 3 つがある。

## 2. 置き場所

| 保存先 | アカウント | 正本か | 失った時 |
| --- | --- | --- | --- |
| Aurora PostgreSQL | `prod`（東京。大阪に複製） | 正本 | コピーから戻し、`restore_epoch` を上げる |
| ラップしたシードと秘密鍵 | `login-keys`（東京と大阪。3 つ目は媒体） | 正本 | **マスターパスワードで誰も開けない** |
| `narrowing_journal`（DynamoDB） | `prod` | 正本ではない。やり直しのためのバックアップ | DB が無事なら困らない |
| 日次のコピー | `backup` | コピー | 作り直す |
| 監査のセグメント（S3） | `log-archive` | 90 日より前の監査の正本 | 戻らない |
| 開示の求め、期限付きの権限、弱点の報告の台帳 | `security`。変更は `log-archive` にコピーする | 正本 | `log-archive` のコピーから作り直す |
| 公開の記録 | `client-release` と、外の Rekor | 正本 | 外のコピーと比べて戻す |
| 計測と照合 | `watch` | 正本 | 検知が止まる |
| 端末内 | 利用者の端末 | コピー。**ただし、未送信の列だけは正本** | 未送信の変更を失う |

## 3. 規約

### 3.1 名前

| 名前の形式 | 意味 | 例 |
| --- | --- | --- |
| `sealed_<中身>` | 共通鍵の封印（`COSE_Encrypt0`）。端末だけが開く | `sealed_account_key`、`sealed_item_key`、`sealed_content`、`sealed_private_keys` |
| `<中身>_box` | 公開鍵の箱（`COSE_Sign1` の中の HPKE）。受け取る人だけが開く | `collection_key_box`、`recovery_key_box`、`account_key_box` |
| `kms_sealed_<中身>` | KMS の鍵の封印。**サーバーが開ける** | `kms_sealed_secret` |
| `keyservice_sealed_<中身>` | `login-keyservice` だけが開ける封 | `keyservice_sealed_state` |
| `<中身>_hash` | ハッシュか HMAC | `session_hash`、`code_hash` |
| `document`、`header` | 署名か HMAC のついた文書。サーバーは読めるが作れない | `org_rosters.document` |

- **`sealed_` だけの名前を、サーバーが開ける値に使わない。** 名前を見れば、誰が開けるかが分かるようにする。一度だけのコードを持つ `outbox` の列も `kms_sealed_params` と呼ぶ。
- 表名は、封印を持つ表が `_wraps`、箱を持つ表が `_boxes` で終わる。
- 「世代」の列は 4 つを区別する：`ak_epoch`（アカウントの鍵）、`key_epoch`（保管庫の鍵。個人では `ak_epoch` と同じ値）、`recovery_epoch`（組織の回復の鍵）、`seed_epoch`（シード）。`restore_epoch` は鍵ではなく、復旧の回数である。
- 作り直しで封印した行の印は `sealed_id`。封印（暗号）とは別の意味である。

### 3.2 ID

- 利用者や同僚に見える ID と、端末が作る ID は UUIDv4。サーバーの中だけの ID は UUIDv7（[ADR-0028](../decisions/0028-content-and-key-wrap-in-separate-rows.md)）。
- 例外は、シード側が作る `credential_id`、パスキーの資格情報の ID、公開鍵の指紋である。
- ID は秘密ではない。知っていても、何も開かない。

### 3.3 サーバーから見た区分

各表の「区分」の列は、次のどれかである。

| 区分 | 意味 | DB を盗んだ者には |
| --- | --- | --- |
| **読める** | 平文。サーバーが処理に使う | 見える |
| **読める・作れない** | 署名か HMAC のついた文書。サーバーは正しいものを作れない | 見える |
| **読める（KMS）** | 封印してあるが、サーバーは KMS で開ける | KMS の権限も盗めば見える |
| **読める（推測の材料）** | そのままでは意味がないが、シードと合わさると推測に使える | 見える。シードがなければ使えない |
| **ハッシュ** | もとの値は、リクエスト時に 1 回届くが、置かない | もとの値は分からない |
| **暗号文** | サーバーは置くだけで、開けない | 大きさだけ見える |
| **届かない** | どのリクエストにも、どの列にも現れない | — |

「届かない」もの：マスターパスワードとその長さ、AK、`personal_wrap_key` ほか AK から導く鍵、`collection_key`、`item_key`、利用者と組織の回復の秘密鍵、`export_key`、PRF の出力、回復コードと `recovery/kek`、QR コードの秘密、[item-contents.md](data-model/item-contents.md) のすべて。

表ごとの「読める」が、[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) の「知ること」のどの行に当たるか：

| ADR-0002 の行 | 表 |
| --- | --- |
| 連絡先、契約、支払い | `accounts`、`email_challenges`、`org_invitations`、`outbox`、billing の 8 つ |
| 2 段階認証のシークレット | `two_step_methods.kms_sealed_secret` |
| 登録の記録、公開鍵、開く手段の種類と数 | `opaque_records`、`login_passkeys`、`key_wraps`、`web_store_key_wraps` |
| 項目の数、大きさの段階、時刻、番号、書いた人 | `vaults`、`vault_items`、`item_key_wraps`、`manifest_*`、`rekey_*` |
| 端末、IP、同期の時刻、渡した範囲 | `devices`、`sessions`、`login_counters`、`device_requests`、`vault_delivery_marks`、`org_audit_events` |
| 回復 | `recovery_*`、`sealed_vaults`、`org_recovery_*`、`work_handover_requests` |
| 組織、名簿、権限、公開鍵、コレクションの種類 | `organizations`、`org_rosters`、`org_members`、`collections`、`collection_acls`、`collection_access`、`public_identities` |
| 方針 | `org_policy_documents` |
| 端末の申告 | `org_audit_events` の `class = 'client'` |

この工程で、ADR-0002 の表の書きもれを追加した。残りの表（`service_state` など）は、人に結びつく値を持たない。

### 3.4 テナントと役割

- すべての表に RLS をかけ、`FORCE` にする。接続の最初に `app.account_id` か `app.org_id` を決める。決めていない接続には 0 行が返る。
- 範囲は 3 つ。表ごとにどれかを決める（4 節の「範囲」）。

| 範囲 | 行を見られる条件 |
| --- | --- |
| A（アカウント） | `account_id = app.account_id` |
| O（組織） | `org_id = app.org_id` で、`org_members` で止まっていない |
| V（保管庫） | 個人なら持ち主。コレクションなら `collection_access` と `org_members` の両方で止まっていない |
| S（運用） | API の役割からは関数を通してだけ |

- DB ロールは、`account_api`・`sync_api`・`org_api`・`worker`・`ops_read`・`ops_write`。**`ops_read` には、`record`、`sealed_*`、`*_box`、`kms_sealed_*` の列の権限を与えない。** 期限付きの権限で入った人が、推測の材料を持ち出せないようにするためである。
- RLS は、サーバーの不具合から守る。**悪意のあるサーバーからは守らない。** それを守るのは、鍵と署名である。

### 3.5 時刻とお金

- 時刻は `timestamptz`（UTC）。契約の期間と請求の日だけ、日本時間の日付（`date`）で数える。
- 端末の時計から来た時刻は、サーバーの表では `org_audit_events.occurred_at` だけである。保護の判断に使わない。
- お金は円の整数。S1 で金額を持つ表はない（[billing.md](data-model/billing.md) の 5 節）。

### 3.6 保持と消す順

消す時は、保全フラグ、取り消しの待ち、通知、期限の順に見る。消すのは、配布の停止、ラップ済みの鍵、中身、平文の行の順である。正本は [ADR-0073](../decisions/0073-deletion-order-and-precedence.md)。決まっていなかった表の期間は [ADR-0081](../decisions/0081-row-retention-where-undecided.md)。

| きっかけ | 消えるもの | いつ | 残るもの |
| --- | --- | --- | --- |
| 項目の完全な削除 | 中身と包み | 端末が書いた時 | 削除マーカー 180 日。バックアップ 14 日 |
| `account_rekey` | 古い包み | 切り替えと同時 | 古い公開鍵。古い秘密鍵の封印は、あてた箱がなくなるまで。閉じた Web の未送信の変更を開く鍵の封印は 14 日 |
| 作り直しの後の、前の保管庫 | 封印した一式 | 90 日。本人は再認証と 72 時間で早められる | — |
| メンバーを外した | その人あての箱。次の世代から出なくなる | 切り替え時 | 名簿、監査、渡した範囲の印（1 年） |
| アカウントの削除 | 個人の一式、封印した保管庫、平文の行 | 72 時間（取り消せる） | 組織の監査の中の ID、公開鍵。端末に手元を消させるための、セッションのハッシュ（180 日） |
| 組織の支払いの停止 | すべてのコレクション | 180 日と 3 回の通知 | 監査、名簿、契約の行 |
| 組織の削除依頼 | 同上 | 14 日 | 同上 |
| 保全フラグ | **何も消えない** | 法務が解くまで | すべて |

どの行も、最長 14 日はバックアップに残る。端末のコピーは、その端末がつながるまで残る。アカウントの削除から 180 日を過ぎると、つながっても消えない。「消した」と答える時は、この 2 つを一緒に伝える。

## 4. マニフェスト

「範囲」は 3.4 節。「暗号文」は、端末だけが開ける列があるか。量は S1（個人 200,000、組織 2,000・50,000 人、項目 3,810 万）。索引と制約の細目は各ファイルにある。

| 表 | 書き込み元 | 範囲 | 暗号文 | 区画 | 保持 | S1 の行 |
| --- | --- | --- | --- | --- | --- | --- |
| `accounts` | account-api | A | — | — | 削除まで | 25 万 |
| `key_wraps` | account-api | A | ○ | — | 手段を外すまで | 約 60 万 |
| `identities` | account-api | A | ○ | — | 鍵を替え、前の組にあてた箱がなくなるまで | 25 万 |
| `web_store_key_wraps` | account-api | A | ○ | — | `account_rekey` から 14 日 | 数百 |
| `public_identities` | account-api | A、O | — | — | 指す文書がなくなるまで | 25 万強 |
| `opaque_records` | account-api | A | — | — | 替えるまで | 25 万 |
| `login_attempts` | account-api | S | — | — | 1 日 | 1 日分 |
| `login_counters` | account-api | S | — | — | 動かなくなって 30 日 | 数十万 |
| `email_challenges` | account-api | S | — | — | 1 日 | 1 日分 |
| `devices` | account-api | A | — | — | 外して 30 日 | 約 62.5 万 |
| `sessions` | account-api | A | — | — | 終わって 30 日。切れたものは、端末に伝わるまで | 約 100 万 |
| `login_passkeys` | account-api | A | — | — | 外すまで | 約 10 万 |
| `two_step_methods` | account-api | A | — | — | 外すまで | 約 15 万 |
| `two_step_backup_codes` | account-api | A | — | — | 作り直すまで | 約 150 万 |
| `device_requests` | account-api | A | ○ | — | 1 日 | 1 日分 |
| `vaults` | sync-api | V | — | — | 持ち主と同じ | 約 31 万 |
| `vault_items` | sync-api | V | ○ | — | 消すまで。印は 180 日 | 3,810 万＋1 割 |
| `item_key_wraps` | sync-api | V | ○ | — | 項目と同じ | 3,810 万 |
| `manifest_headers` | sync-api | V | — | 月 | 180 日 | 約 4,050 万 |
| `manifest_tables` | sync-api | V | — | — | 今のもの | 約 31 万 |
| `manifest_buckets` | sync-api | V | — | — | 今のもの | 約 2,900 万 |
| `rekey_drafts` | sync-api | V | — | — | 24 時間 | 数百 |
| `rekey_draft_items` | sync-api | V | ○ | — | 24 時間 | 数十万 |
| `account_change_markers` | 3 つの API | A | — | — | アカウントと同じ | 25 万 |
| `sync_restore_state` | 復旧のワークフロー | S | — | — | 消さない | 数行 |
| `organizations` | org-api | O | — | — | 監査の期限まで | 2,000 |
| `org_rosters` | org-api | O | — | — | 監査の期限まで | 数万 |
| `org_members` | org-api | O | — | — | 抜けて 1 年 | 5 万強 |
| `org_invitations` | org-api | O | — | — | 終わって 30 日 | 数千 |
| `org_policy_documents` | org-api | O | — | — | 監査の期限まで | 数千 |
| `collections` | org-api | O | — | — | 組織と同じ | 約 6 万 |
| `collection_acls` | org-api、sync-api | O | — | — | 監査の期限まで | 数十万 |
| `collection_access` | org-api、sync-api | O | — | — | 外れるまで | 約 30 万 |
| `collection_key_boxes` | org-api、sync-api | O | ○ | — | 現在の世代 | 約 35 万 |
| `recovery_codes` | account-api | A | — | — | 作り直すまで | 約 20 万 |
| `recovery_requests` | account-api | A | — | — | 終わって 1 年 | 数千 |
| `recovery_notices` | worker | A | — | — | 依頼と同じ | 数万 |
| `sealed_vaults` | account-api | A | — | — | 90 日 | 数千 |
| `org_recovery_keys` | org-api | O | — | — | 入れ替えまで | 約 2,000 |
| `org_recovery_key_boxes` | org-api | O | ○ | — | 同上 | 約 4,000 |
| `org_recovery_requests` | org-api | O | — | — | 終わって 1 年 | 数千 |
| `work_handover_requests` | org-api | O | — | — | 終わって 1 年 | 数千 |
| `org_audit_events` | 3 つの API | O | — | 日 | 90 日。後は S3 | 1 億 3,500 万 |
| `org_audit_segments` | worker | O | — | 日 | 90 日。後は S3 | 約 1,080 万 |
| `vault_delivery_marks` | sync-api | O | — | — | 抜けて 1 年 | 約 75 万 |
| `support_cases` | org-api（運用者向けのエンドポイント） | S | — | — | 閉じて 1 年 | 数千 |
| `support_actions` | org-api（運用者向けのエンドポイント） | S | — | — | 閉じて 1 年。戻していない停止は消さない | 数万 |
| `org_contracts` | account-api、worker | O | — | — | L11 | 2,000 |
| `org_contract_transitions` | 同上 | O | — | — | L11 | 数千 |
| `org_seat_periods` | 同上 | O | — | — | L11 | 数万 |
| `org_entitlements` | 同上 | O | — | — | 契約と同じ | 数千 |
| `org_billing_contacts` | account-api | O | — | — | L11 | 2,000 |
| `billing_checkouts` | account-api | O | — | — | 30 日 | 数百 |
| `billing_webhook_inbox` | account-api、worker | S | — | — | 処理して 90 日 | 数万 |
| `contract_notices` | worker | O | — | — | L11 | 数千 |
| `outbox` | 3 つの API | S | — | — | 送って 7 日 | 数百万 |
| `narrowing_outbox` | account-api、org-api | S | — | — | 送って 7 日 | 数万 |
| `deletion_jobs` | worker | S | — | — | 3 年 | 数万 |
| `preservation_holds` | 法務の承認付きのツール | S | — | — | 消さない（L4） | 数件 |
| `rate_counters` | 3 つの API | S | — | — | 1 日 | 失ってよい |
| `service_state` | worker、Ops | S | — | — | 今のもの | 1 |
| `client_version_policy` | 2 人の承認のワークフロー | S | — | — | 消さない | 数十 |
| `legal_config_values` | 承認付きのワークフロー | S | — | — | 消さない | 14 |
| `legal_config_changes` | 同上 | S | — | — | 消さない | 数十 |

- 「約」と「数」の行は、置いた仮定からの見込みで、測っていない。開く手段は 1 人 2.4、2 段階認証は 6 割、組織の 1 人は仕事用を含めて 6 つのコレクション、と置いた。
- RDB でない保存先のマニフェストは [stores.md](data-model/stores.md) の 2 節、端末は [device-stores.md](data-model/device-stores.md)。

## 5. 全体の ER 図

線だけを描く。列は各ファイルにある。15 を超えないよう、2 枚に分ける。

個人側：

```mermaid
erDiagram
    accounts ||--o{ key_wraps : "opens AK"
    accounts ||--o{ identities : "keypair"
    accounts ||--o{ opaque_records : "login"
    accounts ||--o{ devices : "registers"
    devices ||--o{ sessions : "holds"
    accounts ||--o{ two_step_methods : "second factor"
    accounts ||--o{ recovery_codes : "confirms"
    accounts ||--o{ recovery_requests : "waits"
    recovery_requests |o--o| sealed_vaults : "resets into"
    accounts ||--o{ vaults : "owns"
    sealed_vaults ||--|| vaults : "marks"
    vaults ||--o{ vault_items : "contains"
    vault_items ||--o| item_key_wraps : "wrapped by"
    vaults ||--o{ manifest_headers : "chain"
```

組織側：

```mermaid
erDiagram
    organizations ||--|{ org_rosters : "signed chain"
    organizations ||--o{ org_members : "copy"
    accounts ||--o{ org_members : "joins"
    organizations ||--o{ collections : "owns"
    collections ||--|| vaults : "same id"
    collections ||--|{ collection_acls : "signed chain"
    collections ||--o{ collection_access : "copy"
    collections ||--o{ collection_key_boxes : "per person"
    organizations ||--o{ org_recovery_keys : "generations"
    org_recovery_keys ||--o{ org_recovery_key_boxes : "per admin"
    organizations ||--o{ org_audit_events : "records"
    vaults ||--o{ vault_delivery_marks : "delivered to"
    organizations ||--|| org_contracts : "pays"
```

## 6. 主な流れ

### 6.1 項目を 1 件書く

中身、包み、マニフェスト、バックアップが 1 つのトランザクションに入る。

```mermaid
sequenceDiagram
    autonumber
    participant C as 端末
    participant S as sync-api
    participant D as Aurora

    C->>C: item_key を新しく作り、中身と鍵を封印する
    C->>C: マニフェストの組とヘッダーを作り、認証する
    C->>S: 封印の 2 つ、変わった組、ヘッダー、op_id
    S->>D: vaults の行を取る
    alt manifest_rev が進んでいた
        S-->>C: 409 と現在の番号。端末が統合して再送する
    else 同じ op_id がある
        S-->>C: 前と同じ答え
    else 進められる
        S->>D: vault_items と item_key_wraps を書く
        S->>D: manifest の 3 つの表を書く
        S->>D: vault_seq と manifest_rev を進める
        S->>D: 組織なら監査を書く。印を替える
        D-->>S: 確定
        S-->>C: 新しい番号
    end
```

サーバーが確認するのは、番号、大きさ、ハッシュ、書く権限だけである。中身が正しく封じられたかは確認できない。

### 6.2 組織の項目を渡す

記録を先に書く。書けなければ渡さない。

```mermaid
sequenceDiagram
    autonumber
    participant C as メンバーの端末
    participant S as sync-api
    participant D as Aurora

    C->>S: 前に見た vault_seq
    S->>D: org_members と collection_access を見る
    alt どちらかで止まっている
        S-->>C: 渡さない
    else 渡せる
        S->>D: 変わった項目とラップ済みの鍵を読む
        S->>D: vault_delivered と vault_delivery_marks を書く
        D-->>S: 確定
        S-->>C: 暗号文、ラップ済みの鍵、ヘッダー
        C->>C: マニフェストを確認してから開く
    end
```

### 6.3 メンバーを外す

止めるのが先、鍵を替えるのが後。間の時間は「入れ替え待ち」として見せる。

```mermaid
flowchart TB
    a["org_members.delivery_stopped_at<br/>narrowing_outbox"] --> b["渡すのをやめる"]
    a --> j["narrowing_journal<br/>大阪へ"]
    b --> c["署名付きの新しい名簿<br/>org_rosters"]
    c --> d["collections.rekey_pending_since"]
    d --> e["manage の人の端末<br/>rekey_drafts に新しい包み"]
    e --> f["切り替えのトランザクション<br/>item_key_wraps、collection_key_boxes、<br/>collection_acls、key_epoch"]
    f --> g["変えるべきパスワードの一覧<br/>vault_delivery_marks から"]
```

- 印から切り替えまでに書かれた項目は、脱退した人の持つ鍵で開く。暗号文が渡らないことだけが守りである。
- 鍵を替えても、脱退した人が前に開けた項目は守られない。だから最後の一覧が必要である。

### 6.4 作り直しと、前の保管庫の終わり

```mermaid
flowchart TB
    r["recovery_requests<br/>72 時間の待ち、知らせ"] --> t["1 つのトランザクション"]
    t --> s["前の行に sealed_id を付ける<br/>vaults、key_wraps、identities、<br/>opaque_records、手段"]
    t --> n["新しい AK のラップ済みの鍵、公開鍵、<br/>登録の記録、空の保管庫"]
    s --> w["sealed_vaults<br/>90 日"]
    w -->|"前の手段で開いて移す"| n
    w --> h{"保全フラグ"}
    h -->|"ある"| k["消さずに待つ"]
    h -->|"ない"| p["deletion_jobs<br/>包み、中身、平文の順"]
```

### 6.5 大阪へ切り替えた後

```mermaid
sequenceDiagram
    autonumber
    participant O as Ops のワークフロー
    participant D as 大阪の Aurora
    participant J as narrowing_journal
    participant C as 端末

    O->>D: 昇格する。書き込みは閉じたまま
    O->>D: sync_restore_state に restore_epoch を 1 つ足す
    O->>J: 直近の操作を読む
    O->>D: 停止・除外・削除の依頼を、もう一度当てる（取り消した依頼は除く）
    O->>D: 読み出しを開け、次に書き込みを再開する
    C->>D: 先頭を尋ねる
    D-->>C: 前より古い番号と、新しい restore_epoch
    C->>C: ローカルの新しい項目を消さない
    C->>D: 失われた変更を追記する（14 日）
```

`restore_epoch` が上がっていなければ、端末は古い番号を「巻き戻し」とみなして止まる。

## 7. 横断的な不変条件

| # | 不変条件 | 守る所 |
| --- | --- | --- |
| I1 | 区分のない列、`sealed_`・`_box` の名前なのにサーバーが開ける列がない | スキーマの検査（CI） |
| I2 | 「届かない」ものが、どのリクエスト・列・記録・バックアップにも現れない | 目印の値の試験（[quality.md](../quality.md)） |
| I3 | 1 つの保管庫のラップ済みの鍵は、すべてが `vaults.key_epoch` と同じ世代 | 切り替えのトランザクション。毎日の検査 |
| I4 | 削除マーカーのない項目には、ラップ済みの鍵がちょうど 1 つあり、`object_rev` が同じ | 書き込みの関数。毎日の検査 |
| I5 | マニフェストの表・組・ヘッダーのハッシュがつながる。サーバーは直さず、合わなければ通知する | 書き込みの関数。端末 |
| I6 | `ak_epoch`・`key_epoch`・`roster_rev`・`acl_rev`・`restore_epoch` は下がらない | トリガー。端末はローカルの最大とも比べる |
| I7 | `org_members`・`collection_access` は、名簿と権限の表より**広くない**。狭いことはある | 毎日の検査 |
| I8 | どのコレクションにも、現在の世代の `org_recovery` 宛ての箱がある | 切り替えの関数。毎日の検査 |
| I9 | `sealed_id` のある行は、同期と普通のログインに出ない | RLS の条件。試験 |
| I10 | 待ちの終わり（`ready_at`、`not_before`）は早まらない | トリガー |
| I11 | 保全フラグのある対象の行は、`deletion_jobs` で消えない | 消す関数。プロパティベーステスト |
| I12 | 組織の暗号文を渡した応答には、先に書いた監査がある | 1 つのトランザクション |
| I13 | 名簿、権限の表、監査、契約の遷移に `UPDATE` がない | 権限 |
| I14 | 個人の保管庫の ID が、組織の監査に現れない | `append_org_audit()` |
| I15 | 狭める操作には、同じトランザクションの `narrowing_outbox` がある | 関数。毎日の検査 |
| I16 | サポートの役割で書ける表は `support_cases`・`support_actions` と、止める印だけ | 権限の検査 |

**これらは、正しく動くサーバーの不変条件である。** 悪意のあるサーバーは破れる。それでも端末が気づけるのは、I3・I5・I6 と、I7 のうち名簿に出る分である。

## 8. 量

[capacity.md](capacity.md) の 7.1 節は、合計を約 125 GB と見込む。表の構造が決まったので、足りない分を足した。

| 中身 | 量 |
| --- | --- |
| capacity.md の合計 | 約 125 GB |
| 項目のラップ済みの鍵を別の行にした分（3,810 万 × 約 124 バイト） | 約 4.7 GB |
| マニフェストの組の、行のヘッダーと索引（2,900 万 × 約 120 バイト） | 約 3.5 GB |
| 監査のセグメント（約 1,080 万 × 約 250 バイト） | 約 2.7 GB |
| そのほかの表 | 約 1〜2 GB |
| 合計 | **約 140 GB** |

- 行のヘッダーと索引の大きさは計算の値で、測っていない。`manifest-poc` で確認する。
- 監査のセグメントは、5 分ごと（12 万個/日 × 90 日）で数えた。動く時間を 1 日 300 分と置いた値で、イベントが一日じゅうに散れば、最大 57.6 万個/日（2,000 組織 × 288）になりうる（9 節の G8）。

## 9. この工程で決めなかったこと

| # | 項目 | 現在の扱い | 決める人 |
| --- | --- | --- | --- |
| G1 | サーバーがコレクションの種類（`shared`・`work`・`admin`・`settings`）を知る | 席、引き継ぎ、回復の手順に必要なので持つ。DB を盗んだ者に「どれが管理用か」が分かる。ADR-0002 の表に書いた | 暗号担当 |
| G2 | `login-keyservice` の、途中の状態を封印する鍵が、鍵の台帳（[security.md](security.md) の表 KEY）にない。KMS の復号の監視数（タスク × 鍵の数）も変わる | 起動時だけ開く鍵として台帳に追加し、監視の式を「タスク数 × そのタスクが開く鍵の数」に揃えた（2026-12-26 に決定） | 封じ方は CR-11 で確認する |
| G3 | `authority_requests`・`privileged_access_grants`・`vulnerability_reports` の保存先 | 3 つとも `security` のアカウントに置く（2026-12-23 に決めた。DOC-081）。[stores.md](data-model/stores.md) の 2 節 | 決定。`authority_requests` を見てよい人と保持は、法務の確認待ち（L4） |
| G4 | アカウントの削除に、取り消せる待ちを置くか | 72 時間を置く（2026-12-23 に決めた。PM-160。ADR-0073） | 決定。時期の扱いは、法務の確認待ち（L1） |
| G5 | 保全フラグの後に利用者が書き換えた項目の、前の中身を残すか | 残らない | 法務（L4） |
| G6 | 契約、請求先、開示の求めの保持期間 | 消さずに置く | 法務、税務（L4、L11） |
| G7 | `manifest_buckets` を 1 行ずつ置くか、まとめるか | 1 行ずつ | `manifest-poc` |
| G8 | 監査のセグメントの間隔。1 分では、1 つに平均 2〜3 件しか入らない | 5 分にし、1,000 件で早く閉じる（2026-12-23 に決めた。DOC-082。[ADR-0064](../decisions/0064-audit-event-shape-and-delivery-ranges.md)） | 決定 |
