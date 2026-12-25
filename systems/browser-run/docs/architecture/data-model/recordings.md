# Data model: 記録

操作の記録と画面の記録の台帳、設定、再生のトークン。振る舞いは [recording.md](../recording.md)、方針は [ADR-0009](../../decisions/0009-recording-format-masking-retention.md)・[ADR-0062](../../decisions/0062-secret-fingerprints-for-scrubbing.md)・[ADR-0069](../../decisions/0069-operation-record-writing-and-gaps.md)・[ADR-0070](../../decisions/0070-screen-recording-capture-and-masking.md)・[ADR-0071](../../decisions/0071-recording-keys-erasure-and-hold.md)・[ADR-0072](../../decisions/0072-replay-isolation-and-labels.md)。

- 中身は S3 にある。この DB にあるのは、場所、鍵、期限、欠落の数だけである。
- **2 つの記録は信頼が違う。** `operation` は VM の外で書かれ、監査に使える（どの命令を送ったか。結果のコードはブラウザの応答による）。`screen` はページが偽造でき、参考だけである。1 つの行に混ぜない。
- 中身の形と置き場所は、この文書の 3 節。

## 1. ER 図

```mermaid
erDiagram
    sessions ||--o{ recordings : "recorded as"
    recordings ||--o{ recording_chunks : "built from"
    recording_settings ||--o{ recordings : "masks and expires"
    recordings ||--o{ replay_tickets : "opened by"
    legal_hold_items }o--o| recordings : "keeps"
    recordings {
        uuid tenant_id PK
        uuid recording_id PK
        uuid session_id
        text kind
        text status
        timestamptz expires_at
    }
    recording_chunks {
        uuid tenant_id PK
        uuid recording_id PK
        integer chunk_seq PK
    }
    recording_settings {
        uuid tenant_id PK
        integer version PK
        smallint operation_days
        smallint screen_days
    }
    replay_tickets {
        uuid tenant_id PK
        uuid ticket_id PK
        uuid recording_id
        timestamptz expires_at
    }
```

## 2. 表

### 2.1 `recordings`

記録 1 つに 1 行。1 つのセッションに `operation` が 1 つ、`screen` は 0 か 1 つ。

- 書き込み元：`recording-writer`（始めと仕上げ）と消去の仕事（`erasing` から後）。見える範囲：テナント。区分 A。
- 保持：操作 90 日（30〜365）、画面 30 日（1〜30）で中身を消す。行は消した証として 1 年。S1 の量：1 日 約 161 万行（操作 149 万、画面 12 万。画面はセッションの 2 割と仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `recording_id` | `uuid` | NOT NULL | 主キー |
| `session_id` | `uuid` | NOT NULL | 台帳より長く残るので、外部キーを張らない |
| `kind` | `text` | NOT NULL | `operation`・`screen` |
| `status` | `text` | NOT NULL | `writing`・`available`・`partial`・`held`・`erasing`・`erased` |
| `trust` | `text` | NOT NULL | 生成列：`operation` なら `system`、`screen` なら `page` |
| `started_at` | `timestamptz` | NOT NULL | |
| `ended_at` | `timestamptz` | NULL | |
| `expires_at` | `timestamptz` | NULL | セッションの終わりから数える |
| `hidden_at` | `timestamptz` | NULL | 保全の中で消去を求められた。テナントには表示しない（D5） |
| `erase_requested_at` | `timestamptz` | NULL | |
| `wrapped_key` | `bytea` | NULL | 記録ごとの鍵をテナントの鍵でラップしたもの。消すときに最初に NULL にする |
| `key_version` | `integer` | NOT NULL | → `tenant_keys` |
| `object_key` | `text` | NULL | 仕上げた 1 つのまとまり |
| `bytes` | `bigint` | NULL | |
| `gap_count` | `integer` | NULL | 欠けた命令の数。仕上げで書く。0 でなければ画面に出す。仕上げた後の NULL は「数は不明」で、これも画面に出す |
| `connection_gap_count` | `integer` | NULL | 欠けた接続数。読み方は同じ。セッションの終わりから 6 時間後に確定する |
| `stop_reason` | `text` | NULL | `limit`・`rate`・`fingerprint_missing`・`writer_lost`・`count_missing`（ホストの数が来ない） |
| `mask_config_version` | `integer` | NOT NULL | → `recording_settings.version` |
| `erased_at` | `timestamptz` | NULL | |

- 一意：`(tenant_id, session_id, kind)`。
- `CHECK (status <> 'erased' OR (wrapped_key IS NULL AND object_key IS NULL AND erased_at IS NOT NULL))`。
- 索引：`(expires_at) WHERE status IN ('available','partial')`（1 時間ごとの消去）。
- 消去も保全も、同じ行に `FOR UPDATE` をかけてから書く。`erasing` の後の保全は「間に合わなかった」と返す。
- 期間を短くしたら、今ある行の `expires_at` も縮める。長くしても延ばさない。

### 2.2 `recording_chunks`

書いている途中のバッチの一覧。前のバッチのハッシュでつなぐ。

- 書き込み元：`recording-writer`。見える範囲：テナント。区分 A。
- 保持：仕上げの後に消す。残りは 24 時間。S1 の量：毎秒 約 44 行（436 の同時 ÷ 10 秒）。残っているのは数万行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `recording_id` | `uuid` | NOT NULL | 主キー。→ `recordings` |
| `chunk_seq` | `integer` | NOT NULL | 主キー |
| `object_key` | `text` | NOT NULL | 上書きしない |
| `first_record_seq`・`last_record_seq` | `bigint` | NULL | `operation` の行の番号 |
| `hash`・`prev_hash` | `bytea` | NOT NULL | |
| `received_at` | `timestamptz` | NOT NULL | 画面の記録の時刻の基準。ページの時計を使わない |

- 受け取りは、S3 に置いてから返す。この行は後から追加してよい（DB の停止の間も記録は続く）。

### 2.3 `recording_settings`

テナントの保持とマスキング。直すたびにバージョンの行を追加する。

- 書き込み元：`api`。見える範囲：テナント。区分 C。
- 保持：テナントの消去まで。S1 の量：約 1,000 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `version` | `integer` | NOT NULL | 主キー |
| `operation_days` | `smallint` | NOT NULL | 既定 90。`CHECK (operation_days BETWEEN 30 AND 365)`。`legal.recording_retention_max_days` が未設定なら 90 まで |
| `screen_days` | `smallint` | NOT NULL | 既定 30。`CHECK (screen_days BETWEEN 1 AND 30)` |
| `mask_selectors` | `text[]` | NOT NULL | 50 まで |
| `unmask_selectors` | `text[]` | NOT NULL | 既定は空。追加するのは管理者だけで、監査を先に書く |
| `updated_by` | `uuid` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.4 `replay_tickets`

再生の画面だけに使うトークン。記録 1 つ、5 分、1 回（[ADR-0072](../../decisions/0072-replay-isolation-and-labels.md)）。

- 書き込み元：`api`。見える範囲：テナント。区分 S。
- 保持：90 日。S1 の量：1 日 数百行（仮定）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `ticket_id` | `uuid` | NOT NULL | 主キー |
| `recording_id` | `uuid` | NOT NULL | → `recordings` |
| `ticket_hash` | `bytea` | NOT NULL | 全体で一意 |
| `issued_to` | `uuid` | NOT NULL | 先に監査の行を書く |
| `expires_at` | `timestamptz` | NOT NULL | |
| `used_at` | `timestamptz` | NULL | |

## 3. S3 の内部構造

| 保存先 | 鍵の形式 | 中身 | 書き込み元 |
| --- | --- | --- | --- |
| 記録のバケット | `op/<tenant_id>/<日>/<recording_id>/chunk-<chunk_seq>` | 操作の行のバッチ。JSON Lines を縮め、記録の鍵で暗号化 | `recording-writer` |
| 同上 | `screen/<tenant_id>/<日>/<recording_id>/chunk-<chunk_seq>` | `rrweb` のイベント。マスクした後だけ | 同上 |
| 同上 | `op`・`screen` の下の `<recording_id>/final` | 仕上げた 1 つのまとまり。接続の行を混ぜ、欠落を書く | 同上 |
| 保全のバケット | `<hold_id>/<recording_id>` | 保全した記録の複製。期限の規則を持たない。大阪にもコピーする | 保全の仕事 |

操作の行（1 行）の項目は次のとおり。値を書かない規則は DT-REC-001 にある。

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `record_seq` | 整数 | `cdp-gateway` が付ける。1 ずつ増える。仕上げの前に、`host-agent` の数（`sessions.host_command_count`）と比べ、差が欠落 |
| `t` | 時刻 | `cdp-gateway` の時計 |
| `holder` | 文字 | `automation`・`preparing`・`human`・`none` |
| `control_epoch` | 整数 | 操作権の番号 |
| `kind` | 文字 | `command`・`navigation`・`input`・`secret`・`human_input`・`control`・`approval`・`file`・`connection`・`gap` |
| `method`・`effect` | 文字 | 命令の表にある名前だけ。ほかは `unknown` |
| `args` | 入れ子 | 型と長さだけ。シークレットでは長さも書かない |
| `result`・`ms` | 文字、整数 | 結果のコードと、かかった時間。CDP の命令では、破られたブラウザが偽れる |

- バケットの期限の規則は、最長の保持 ＋ 7 日に置く。消すのは消去の仕事で、規則は取りこぼしの受けである。
- 大阪へコピーする（15 分の目安）。消去は両方の、すべてのバージョンに及ぶ。
- 仕上げたまとまりは、鍵の名前の日付で分ける。保持がテナントごとに違うので、日の区画ごと消すことはしない。
