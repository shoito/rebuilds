# Data model: ライブビューと引き渡し

ライブビューのリンク、見る人の Cookie、引き渡しの記録。振る舞いは [live-view-and-handoff.md](../live-view-and-handoff.md)、方針は [ADR-0008](../../decisions/0008-live-view-and-control-lock.md)・[ADR-0064](../../decisions/0064-live-view-ticket-redemption.md)・[ADR-0065](../../decisions/0065-control-transfer-barrier.md)・[ADR-0066](../../decisions/0066-invisible-handoff-cleaning-and-return.md)。

- **現在の操作権は、この DB にない。** `cdp-gateway` のメモリと `host-agent` のローカルにあり、番号 `control_epoch` で守る（[stores.md](stores.md) の 2 節・3 節）。DB が止まっても、引き取りと返却は続く。
- 画面の画像と、人の入力は、どこにも置かない。

## 1. ER 図

```mermaid
erDiagram
    sessions ||--o{ live_tickets : "linked by"
    live_tickets ||--o| viewer_sessions : "redeemed as"
    users ||--o{ viewer_sessions : "views as"
    sessions ||--o{ handoffs : "handed over"
    live_tickets {
        uuid tenant_id PK
        uuid ticket_id PK
        uuid session_id
        text permission
        timestamptz expires_at
    }
    viewer_sessions {
        uuid tenant_id PK
        uuid viewer_session_id PK
        uuid session_id
        text permission
        timestamptz expires_at
    }
    handoffs {
        uuid tenant_id PK
        uuid handoff_id PK
        uuid session_id
        text mode
        text outcome
    }
```

## 2. 表

### 2.1 `live_tickets`

リンクに入れるトークン。5 分、1 回（[ADR-0064](../../decisions/0064-live-view-ticket-redemption.md)）。

- 書き込み元：`api`（`live-view` は内部エンドポイントで依頼する）。見える範囲：テナント。区分 S。
- 保持：90 日。S1 の量：1 日 数千行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `ticket_id` | `uuid` | NOT NULL | 主キー |
| `ticket_hash` | `bytea` | NOT NULL | 256 ビットのトークンのハッシュ。全体で一意。トークンそのものは持たない |
| `session_id` | `uuid` | NOT NULL | |
| `audience_user_id` | `uuid` | NULL | NULL は、同じテナントの権限のある人 |
| `allow_anonymous` | `boolean` | NOT NULL | サインインなし（P4）。真なら `permission = 'view'` だけ |
| `permission` | `text` | NOT NULL | `view`・`control` |
| `expires_at` | `timestamptz` | NOT NULL | |
| `created_by` | `text` | NOT NULL | |
| `used_at` | `timestamptz` | NULL | 1 つの `UPDATE` で、期限・未使用・相手を確認して書く |
| `used_by` | `uuid` | NULL | |

- 未使用のリンクは 1 つのセッションに 5 つまで。

### 2.2 `viewer_sessions`

引き換えた後の、見る人の Cookie。1 つのセッションだけに使える。

- 書き込み元：`api`。見える範囲：テナント。区分 S。
- 保持：90 日。S1 の量：`live_tickets` と同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `viewer_session_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | NULL | サインインなしなら NULL |
| `cookie_hash` | `bytea` | NOT NULL | 全体で一意 |
| `permission` | `text` | NOT NULL | `view`・`control` |
| `expires_at` | `timestamptz` | NOT NULL | 60 分か、セッションの終わりの早いほう。人が操作権を持つ間は延ばす |
| `revoked_at` | `timestamptz` | NULL | 管理者が切った時 |

- 再接続するたびに、`members` のロールを確認する。同時に見る人は 5 人まで。

### 2.3 `handoffs`

引き渡しの依頼と結果。操作権の現在の値ではなく、起きたことの記録。

- 書き込み元：`session-service`（`cdp-gateway` の通知から）。見える範囲：テナント。区分 M。
- 保持：90 日。`request_text` は 7 日。S1 の量：1 日 数千行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `handoff_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | |
| `mode` | `text` | NOT NULL | `hidden`（見えない。既定）・`shared`（普通） |
| `requested_by` | `text` | NULL | NULL は、人が自分で引き取った |
| `request_text` | `text` | NULL | 借り手が書いた文。200 字まで。信頼しない |
| `deadline` | `timestamptz` | NOT NULL | 依頼しから 10 分（既定）。指定は 1〜10 分（DOC-070）。延長を足して 60 分まで |
| `extended_count` | `smallint` | NOT NULL | 10 まで |
| `taken_by` | `uuid` | NULL | |
| `taken_at` | `timestamptz` | NULL | |
| `outcome` | `text` | NULL | `completed`・`failed`・`timed_out`・`cancelled`・`session_ended` |
| `ended_at` | `timestamptz` | NULL | |
| `cleaning_result` | `text` | NULL | DT-CTL-003 の行と、続けた時の選択 |
| `control_epoch_from`・`control_epoch_to` | `integer` | NULL | 操作の記録と突き合わせる |

- 一意：`(tenant_id, session_id) WHERE ended_at IS NULL`（同時に 1 つ）。1 時間に 20 まで。
- 入力の数・長さ・時刻の間隔を書かない。
