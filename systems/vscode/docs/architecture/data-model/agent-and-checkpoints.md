# Data model: AI の番とバックアップ

AI の会話と番、許可の記録、送った物の一覧、バックアップの中身、複数のファイルの書き換え、Git で捨てた変更。振る舞いは [ai-agent-editing.md](../ai-agent-editing.md)・[language-features.md](../language-features.md) の 4.7 節・[git.md](../git.md)、方針は [ADR-0057](../../decisions/0057-agent-turn-and-approval-ticket.md)・[ADR-0058](../../decisions/0058-checkpoint-store-and-revert.md)・[ADR-0048](../../decisions/0048-applying-workspace-edits.md)・[ADR-0055](../../decisions/0055-partial-staging-and-guarded-discard.md)。

- 2〜4 節の表は `workspaces/<WID>/workspace.sqlite` にあり、書くのはその `workspace-host` だけである。`agent-host` はファイルに触れないので、会話の保存も `workspace-host` に依頼する。
- 送信先の設定 `provider_configs` だけはマシンで 1 つなので、`state/app.sqlite` に置き、`main` が書く。
- どれも送らない。本文を含むので、復元の記録と同じく、OS の利用者だけが読める場所に置く。

## 1. ER 図

```mermaid
erDiagram
    agent_conversations ||--o{ agent_turns : "has"
    agent_conversations ||--o{ agent_messages : "has"
    provider_configs ||--o{ agent_turns : "sends to"
    agent_turns ||--o{ turn_files : "changes"
    agent_turns ||--o{ agent_approvals : "asks"
    agent_turns ||--o{ turn_disclosures : "discloses"
    bulk_edit_sets ||--o{ bulk_edit_files : "plans"
    turn_files }o--o{ checkpoint_blobs : "before and after"
    bulk_edit_files }o--o{ checkpoint_blobs : "before and after"

    agent_conversations {
        text conversation_id PK
        integer last_used_at
    }
    agent_messages {
        text conversation_id PK
        integer seq PK
        blob content
    }
    provider_configs {
        text provider_config_id PK
        text host
        integer consented_at
    }
    agent_turns {
        text turn_id PK
        text state
        text end_reason
    }
    turn_files {
        text turn_id PK
        text path PK
        integer seq PK
        text capture
        text review_state
    }
    agent_approvals {
        text approval_id PK
        blob operation_sha256
        text answer
    }
    turn_disclosures {
        text turn_id PK
        integer seq PK
        text host
    }
    bulk_edit_sets {
        text set_id PK
        text kind
        text mode
        integer expires_at
    }
    bulk_edit_files {
        text set_id PK
        integer seq PK
        text state
    }
    checkpoint_blobs {
        blob sha256 PK
        integer raw_bytes
    }
```

`tree_hashes` は別のファイルにあり、ほかの表と結ばれない。

## 2. 番と会話

### 2.1 `agent_conversations`・`agent_messages`

会話の見出し（`conversation_id`、`created_at`、`last_used_at`）と、文の列。`agent_messages` は `(conversation_id, seq)` が主キーで、`role`（`user`・`assistant`・`tool`）、`turn_id`、`content`（圧縮した中立の型。[ADR-0060](../../decisions/0060-model-provider-adapter.md)）、`created_at` を持つ。最後に使ってから 30 日で、会話ごとに消す。

### 2.2 `agent_turns`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `turn_id` | `TEXT` | NOT NULL | 主キー。UUIDv7。`Transaction` の出どころにも書く |
| `conversation_id` | `TEXT` | NOT NULL | |
| `state` | `TEXT` | NOT NULL | `Preparing`・`Streaming`・`Deciding`・`Awaiting`・`Running`・`Done`・`Failed`・`Interrupted` |
| `provider_config_id`・`model` | `TEXT` | NOT NULL | |
| `tool_calls`・`tokens_sent`・`tokens_received` | `INTEGER` | NOT NULL | 上限は 100 回、200 万トークン |
| `started_at`・`ended_at`・`end_reason` | | `ended_at` は NULL 可 | |

- 終わっていない番は 1 つだけ。部分一意索引で守る（`WHERE state NOT IN (Done, Failed, Interrupted)`）。
- 起動時、終わっていない行をすべて `Interrupted` にする。自動で続けない。
- 行は 30 日で消す。確認待ちのファイルが残る番は、決まるまで消さない。
- 確認待ちの番か、終わっていない `bulk_edit_sets` がある間は、`workspaces/<WID>/pending` という空のファイルを置く。初めの行より先に作り、最後の 1 つが決まった後に消す。`main` は、DB を開かずに、このファイルの有無で 1 年の掃除を見送る。

### 2.3 `turn_files`

`(turn_id, path, seq)` が主キー。`seq` は、番の中で 1 から増える。AI が同じファイルを続けて変える間は 1 行で、「前」は最初の前、「後」は最後の後とする。変える直前のファイルが「後」と違えば、間に人が変えているので、新しい行を作る。戻す時は `seq` の大きい行から適用する（[ai-agent-editing.md](../ai-agent-editing.md) の DT-AGT-003）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `path` | `TEXT` | NOT NULL | ワークスペースのルートからのパス |
| `change` | `TEXT` | NOT NULL | `edit`・`create`・`delete`・`move`。`move` は `moved_to` を持つ |
| `source` | `TEXT` | NOT NULL | `tool`・`command` |
| `capture` | `TEXT` | NOT NULL | `copy`（中身を置いた）・`git_object`（番号だけ）・`none`（戻せない） |
| `before_sha256` | `BLOB` | NULL | 作成時は NULL |
| `before_git_oid` | `TEXT` | NULL | `git_object` の時だけ |
| `after_sha256` | `BLOB` | NULL | 書く前に、書く予定の値を入れる。削除は NULL |
| `written_at` | `INTEGER` | NULL | 書き終えた時刻。NULL なら途中 |
| `encoding`・`eol`・`has_bom`・`is_executable` | | NOT NULL | 戻す時に使う属性 |
| `review_state` | `TEXT` | NOT NULL | `Applied`・`Kept`・`Reverted`・`Conflicted`。コマンドの間に利用者も保存したファイルは、初めから `Conflicted` |
| `pre_revert_sha256` | `BLOB` | NULL | 戻す直前の中身。復元を取り消すため |

- `CHECK`：`capture = copy` なら、作成のほかは `before_sha256` が NOT NULL。`git_object` なら `before_git_oid` と `before_sha256` の両方が NOT NULL（取り出した後に比べるため）。

### 2.4 `agent_approvals`

「たずねる」操作の、表示した物と答え。`ApprovalTicket` そのものはメモリだけで、ここから作り直さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `approval_id` | `TEXT` | NOT NULL | 主キー |
| `turn_id` | `TEXT` | NOT NULL | |
| `operation` | `TEXT` | NOT NULL | 操作の種類 |
| `operation_sha256` | `BLOB` | NOT NULL | 表示したコンテンツハッシュ。コマンドの全文は持たない |
| `rule_row` | `TEXT` | NOT NULL | DT-AGT-001 の行 |
| `sandbox_level` | `TEXT` | NULL | `L0`〜`L3` |
| `answer`・`scope` | `TEXT` | NULL | 答えの前は NULL。`allow`・`deny`、`once`・`conversation` |
| `shown_at`・`answered_at`・`executed_at` | `INTEGER` | `shown_at` だけ NOT NULL | |

- 30 日で消す。`executed_at` を持つ行は、必ず `answer = allow`（`CHECK`）。PROP-AGT-003 はこの表で確認する。

### 2.5 `turn_disclosures`・`provider_configs`

- `turn_disclosures`：`(turn_id, seq)` が主キー。`host`、`item`（ファイルのパスか、ツールの結果の種類）、`bytes`、`sent_at`。送る前に書く。番と一緒に消す。
- `provider_configs`：`provider_config_id`、`kind`、`endpoint`、`host`、`model`、`consented_at`、`consent_text_version`。同意は送信先のホストごとで、`host` が変われば `consented_at` を NULL に戻す。鍵は [OS の鍵の保管](trust-and-permissions.md) にある。

## 3. バックアップの中身

### 3.1 `checkpoint_blobs`

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `sha256` | `BLOB` | NOT NULL | 主キー。圧縮する前のコンテンツハッシュ |
| `raw_bytes`・`stored_bytes` | `INTEGER` | NOT NULL | 元の大きさ（50 MB まで）と、置いた大きさ |
| `compression` | `TEXT` | NOT NULL | `zstd`・`none` |
| `created_at` | `INTEGER` | NOT NULL | |

中身は `workspaces/<WID>/blobs/<頭の 2 文字>/<sha256>` に置く。

**書く順**：(1) 中身を別の名前で書いて流し、名前を変える。(2) 1 つのトランザクションで、`checkpoint_blobs` と一覧の行を書き、装置まで流す。(3) ファイルを変える。(4) `written_at` を書く。

| 止まった所 | 次の起動で |
| --- | --- |
| 1 の途中・後 | 行のない中身を消す。ファイルは変わっていない |
| 2 の後 | ファイルのハッシュが「前」なら、変えていない。「後」なら `written_at` を埋める。どちらでもなければ、人が後から変えている。行を変えず、戻す時に DT-AGT-003 で見る |
| 3 の途中 | `safe-save` の表 DT-DUR-003 で解く |
| 3 の後 | 「後」と同じなので `written_at` を埋める |

**掃除**：参照数の列は持たない。一覧の行を期限で消した後、どの行も指さない中身のうち、置いてから 1 時間を過ぎたものを消す。数を列に持つと、落ちた時に行と数が食い違うからである。

**上限**：`stored_bytes` の合計で、ワークスペースごとに 2 GB。超えたら、確認待ちでなく、終わっているまとまりを古い順に消す。確認待ちだけで 2 GB に着いたら、新しい番を始めない。

### 3.2 `tree_hashes`

`workspaces/<WID>/tree-cache.sqlite` にある。`path`（主キー）、`bytes`、`mtime_ns`、`file_id`、`sha256`、`git_oid`。10 万ファイルで 10 万行・約 30 MB（見込み）。いつ消しても作り直せるので、`synchronous=NORMAL` にし、壊れたら捨てる。

## 4. 複数のファイルの書き換え

### 4.1 `bulk_edit_sets`

言語サーバーと拡張の書き換え、フォルダー全体の置き換え、Git で捨てた変更を 1 つの形で持つ。`git_discard` はバックアップの種類ではなく、この表の `kind` の値である。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `set_id` | `TEXT` | NOT NULL | 主キー |
| `kind` | `TEXT` | NOT NULL | `lsp`・`extension`・`replace`・`git_discard` |
| `mode` | `TEXT` | NOT NULL | `all_or_nothing`・`skip_changed` |
| `state` | `TEXT` | NOT NULL | `planned`・`writing`・`done`・`reverted`・`abandoned` |
| `origin_op` | `TEXT` | NULL | `git_discard` の時だけ。`discard`（捨てる）・`abort`（マージ・リベースを中止する） |
| `started_at`・`finished_at` | `INTEGER` | `started_at` は NOT NULL | |
| `expires_at` | `INTEGER` | NOT NULL | `git_discard` は 7 日、ほかは 30 日 |

| `kind` | `mode` | 期限 |
| --- | --- | --- |
| `lsp`・`extension` | `all_or_nothing` | 30 日 |
| `replace` | `skip_changed` | 30 日 |
| `git_discard` | `skip_changed` | 7 日 |

- この対応は `CHECK` で守る。検索語は持たない。
- 起動時に `planned`・`writing` の行があれば、続けるか、戻すか、そのままにするかをたずねる。「そのまま」は `abandoned` にする。

### 4.2 `bulk_edit_files`

`(set_id, seq)` が主キー。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `uri` | `TEXT` | NOT NULL | `WorkspaceUri`。`(set_id, uri)` で一意 |
| `before_sha256`・`after_sha256` | `BLOB` | NULL | `git_discard` では、捨てる前と、捨てた直後 |
| `unsaved_sha256` | `BLOB` | NULL | 未保存のまま捨てた文書の本文（DT-GIT-002 の 5 行目） |
| `encoding`・`eol`・`has_bom`・`is_executable` | | NOT NULL | |
| `state` | `TEXT` | NOT NULL | `planned`・`written`・`skipped`・`reverted` |

- 戻せるのは、現在のハッシュが `after_sha256` と同じものだけ。違えば比べる画面に出す。
- 開いている文書に適用した分は、本文の `Transaction` が正本で、ここには行だけを置く。1 つのまとまりは 2,000 ファイル・10 万編集・100 MB まで。
