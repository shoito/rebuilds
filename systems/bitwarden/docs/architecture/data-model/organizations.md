# Data model: 組織と名簿

組織、署名付きの名簿のチェーン、メンバー、招待、方針。振る舞いは [organizations-and-sharing.md](../organizations-and-sharing.md) と [admin-and-audit.md](../admin-and-audit.md) の 4.1 節。コレクションは [collections.md](collections.md)。

書き込み元は `org-api` だけ。

この領域には、2 種類の表がある。**署名付きの文書**（保護の正本。サーバーは読めるが作れない）と、**サーバーが配布を決めるためのコピー**（速く引くための表）である。2 つが食い違ったら、端末は文書に従う。

## 1. ER 図

```mermaid
erDiagram
    organizations ||--|{ org_rosters : "signed chain"
    organizations ||--o{ org_members : "copy for delivery"
    organizations ||--o{ org_invitations : "7 days"
    organizations ||--o{ org_policy_documents : "hash in roster"
    accounts ||--o{ org_members : "up to 5 orgs"
    org_rosters }o--o| org_policy_documents : "policy hash"
    public_identities ||--o{ org_rosters : "signer"

    organizations {
        uuid org_id PK
        text name
        bytea org_fingerprint
        bigint current_roster_rev
    }
    org_rosters {
        uuid org_id PK
        bigint roster_rev PK
        bytea document
        bytea document_hash
    }
    org_members {
        uuid org_id PK
        uuid account_id PK
        text status
        text role
    }
    org_invitations {
        uuid invitation_id PK
        text email
        text role
    }
    org_policy_documents {
        uuid org_id PK
        bytea document_hash PK
        bytea document
    }
```

## 2. `organizations`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `org_id` | `uuid` | 読める | 主キー。UUIDv4 |
| `name` | `text` | 読める | 招待のメールと請求に使う |
| `org_fingerprint` | `bytea`（32） | 読める | 起点の名簿のハッシュ。書いた後に変えられない。**端末は、この列でなく、自分が固定した値を使う** |
| `current_roster_rev` | `bigint` | 読める | 増やすだけ |
| `suspended_at` | `timestamptz` | 読める | 本システムが止めた時刻。戻していない停止（`support_actions`）のうち、一番古いもの。1 つもなければ空 |
| `content_deleted_at` | `timestamptz` | 読める | 中身を消し終えた時刻（[ADR-0073](../../decisions/0073-deletion-order-and-precedence.md)） |
| `created_at` | `timestamptz` | 読める | |

- プランと支払いの状態は `org_contracts` だけが持つ。領域の文書にあった `plan_id` は置かない。

## 3. `org_rosters`

全員の ID・指紋・役割・照合の有無に、所有者か管理者が署名した文書のチェーン（[ADR-0029](../../decisions/0029-signed-roster-chain.md)）。

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `org_id`、`roster_rev` | | 読める | 主キー。1 から 1 ずつ |
| `document` | `bytea` | **読める・作れない** | `COSE_Sign1`。500 人で約 40 KB。名前とメールアドレスは入れない |
| `document_hash`、`prev_hash` | `bytea`（32） | 読める | `prev_hash` は 1 つ前の `document_hash` と同じ。書き込みの関数で見る |
| `signer_fingerprint` | `bytea`（32） | 読める | `public_identities` への参照 |
| `accepted_at` | `timestamptz` | 読める | サーバーが受けた時刻。署名の時刻ではない |

- 追記だけ。`UPDATE`・`DELETE` の権限を `org-api` にも与えない。消すのは、組織の最後の監査が切れた後の `worker` だけ。
- **サーバーができること**：新しい名簿を隠す、返さない。**できないこと**：人を追加する、役割を変える、指紋を替える（署名が合わなくなる）。
- 照合していない人の指紋は、最初の 1 回だけサーバーを信じている。文書に「未照合」と書いてある。

## 4. `org_members`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `org_id`、`account_id` | `uuid` | 読める | 主キー |
| `status` | `text` | 読める | DT-SHARE-003：`invited` は招待の表にあるので、ここは `accepted`・`blocked`・`active`・`suspended`・`removed` |
| `role`、`is_recovery_admin` | `text`、`boolean` | 読める | `owner`・`admin`・`member`。`is_recovery_admin` は所有者か管理者だけ。CHECK |
| `verified` | `boolean` | 読める | 名簿のコピー |
| `fingerprint` | `bytea`（32） | 読める | 名簿のコピー |
| `roster_rev` | `bigint` | 読める | どの名簿からコピーしたか |
| `delivery_stopped_at` | `timestamptz` | 読める | **配布を止めた時刻。名簿より先に書ける**（[ADR-0032](../../decisions/0032-member-removal-and-staged-rekey.md) の順 1） |
| `fingerprint_failures` | `smallint` | 読める | 3 回で `blocked` |
| `joined_at`、`removed_at` | `timestamptz` | 読める | |

- 名簿を受けたトランザクションの中で書き直す。`status` を強める（`active` にする）には、受けた名簿が必要である。弱める（止める）のは、名簿がなくてもできる。
- 席を数えるのは `accepted` と `active`（DT-BILL-003）。
- 索引：`(account_id) WHERE status = 'active'`。S1 で 50,000 行。

## 5. `org_invitations`

`invitation_id`（主キー）、`org_id`、`email`、`role`、`token_hash`（**ハッシュ**）、`invited_by_account_id`、`expires_at`（7 日）、`accepted_account_id`、`accepted_at`、`cancelled_at`。`token_hash` のほかは「読める」。

- **まだ利用者でない人のメールアドレスが入る。** 終わってから 30 日で消す（[ADR-0081](../../decisions/0081-row-retention-where-undecided.md)）。
- 鍵も、組織の中身も入れない。
- リンクのトークンは、`org-api` が乱数で作る。招待の行と同じトランザクションで、リンクを `outbox.kms_sealed_params` に封印する。`worker` は送る直前に開き、送ったら消す（[operations.md](operations.md) の 2 節）。
- 送り直す時は、新しいトークンで `token_hash` を置き換える。前に届いたリンクは使えなくなる（2026-12-26 に決定）。

## 6. `org_policy_documents`

| 列 | 型 | 区分 | 意味と制約 |
| --- | --- | --- | --- |
| `org_id`、`document_hash` | | 読める | 主キー。ハッシュは名簿の中にもある |
| `document` | `bytea` | **読める・作れない** | DT-POLICY-001 の行 1〜6。保護の正しさは、名簿の署名とハッシュで決まる |
| `effective_at`、`created_at` | `timestamptz` | 読める | 強める変更は 7 日後 |

- 行 7（同等のドメインの組）は、サイトの名前を示すので、ここに置かない。`settings` のコレクションの項目にする（[ADR-0063](../../decisions/0063-signed-policies-that-only-tighten.md)）。
