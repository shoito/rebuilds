# API and webhooks: Dropbox

公開の REST API、OAuth 2.0 のアプリとスコープ、レート制限、カーソルと long-poll、自社のクライアントへの WebSocket の合図、Webhook（登録の確認、署名、再試行、停止）、大きなファイルのアップロードのセッションの API の形を決める。

前提となる決定は次のとおり。

- 公開の API と自社のクライアントの API は同じもの（[architecture/README.md](README.md) の 1.2 節）
- カーソルは名前空間ごとの位置の組を署名した不透明な文字列で、リクエスト本文で送り、90 日で取り直し。取り直しは 409 `reset`。合図は名前空間の番号だけ。Webhook は合図をアプリと利用者の組にまとめ、中身を入れない（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）
- 条件なしの上書きの API を持たない。公開 API の「上書き」は、サーバーが現在の `rev` を条件にする形に直す（[ADR-0006](../decisions/0006-sync-conflict-model.md)）
- 本家の `content_hash` と互換の値は出さない。追加するかはこの領域で決める（[ADR-0002](../decisions/0002-chunking-and-block-addressing.md)）
- アップロードのセッションと `chunker_version` 0（[ADR-0018](../decisions/0018-upload-sessions-and-block-grants.md)）
- 端末への合図は WebSocket、使えないときは 60 秒ごとの確認と long-poll（[design-log.md](design-log.md) の「2026-10-09：既定案」）
- 名前は `<Brand>`・`<brand>`（リポジトリ共通の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0038](../decisions/0038-public-api-shape-and-change-feeds.md) | 公開 API は `api.<brand>.<domain>/v1/` の、JSON の本文を持つ `POST` の呼び出しの形にする。ノードはパス・`id:`・`ns:` で指し、書き込みは `add`・`update`・`overwrite` の 3 つの方式を、すべて条件付きの commit に直す。変更は `list_folder`・`continue`・`get_latest_cursor` と、`notify.<brand>.<domain>` の long-poll で取る。WebSocket の合図は自社のクライアントだけ。中身の送受信はブロックの URL の計画で行い、API は中身を通さない。互換の `content_hash` は出さない |
| [0039](../decisions/0039-oauth-apps-scopes-and-rate-limits.md) | OAuth 2.0 は認可コードと PKCE（S256）だけで、シークレットを持つアプリにも PKCE を求める。アクセストークン `<brand>_at_`（4 時間）とリフレッシュトークン `<brand>_rt_`（使うたびに替え、再使用を検知したら系列ごと無効）。スコープは対象と読み書きで分ける。アプリのフォルダーのアプリは、専用の名前空間だけに届くトークンを持つ。レート制限は（アプリ, アカウント）・アプリ・アカウント・名前空間の 4 つのバケット |
| [0040](../decisions/0040-signed-webhooks-delivery.md) | Webhook はアプリごとの 1 つの URL に、変更のあったアカウントの一覧だけを送る。登録は `challenge` の応答で確認する。署名は Webhook 専用シークレットで `<Brand>-Signature: t=<秒>,v1=<hex>`（時刻と本文の HMAC-SHA256）。1 秒ごとにまとめ、再試行で未送のアカウントを合わせ、24 時間失敗し続けたら止める。送る前にアプリの認可を確認する |
| [0054](../decisions/0054-server-assembled-downloads.md) | （統合工程）フォルダーの ZIP と 1 つの URL のダウンロードは、Worker の `export-builder` が S3 から S3 の `exports` へ組み立て、署名付き URL で返す。API は中身を通さない。10,000 ファイル・20 GiB まで |

## 1. 範囲

- 扱う：
  - API の形、ドメイン、指し方、エラー、ページング、バージョン
  - 書き込みの方式と条件、アップロードとダウンロードの API の形
  - カーソル、long-poll、WebSocket の合図
  - OAuth 2.0 のアプリ、トークン、スコープ、アプリのフォルダー、チームのアプリの方針
  - レート制限
  - Webhook
- 扱わない：
  - commit の中身と条件の検査（[metadata-and-journal.md](metadata-and-journal.md)）
  - ブロックの検証と許可（[block-storage.md](block-storage.md)）
  - 共有・リンク・検索の意味（[namespaces-and-sharing.md](namespaces-and-sharing.md)、[shared-links.md](shared-links.md)、[search.md](search.md)）。この文書は入口の形だけ
  - ログイン、SSO、端末の登録（[accounts-and-teams.md](accounts-and-teams.md)）
  - egress の経路の構成（[infrastructure.md](infrastructure.md)）

## 2. 要件

| 要件 | 目標 | NFR |
| --- | --- | --- |
| 読み出し | 1 フォルダー 1,000 件まで p99 300ms | NFR-001 |
| commit | 操作 100 件まで p99 500ms | NFR-001 |
| 差分 | 変更 2,000 件以下の `continue` p99 1 秒 | NFR-010 |
| 合図 | 確定から WebSocket の合図・long-poll の戻りまで p99 5 秒 | NFR-002 |
| Webhook | 変更から最初の送信まで p95 30 秒、少なくとも 1 回 | NFR-012 |
| 漏れ | 読めない名前空間の名前・中身・有無が、API・long-poll・Webhook に出ない | NFR-007 |
| 何も知らせずに上書きしない | 条件のない書き込みの経路がない | NFR-004 |
| 可用性 | 月間 99.9% | NFR-006 |

## 3. 本家の仕様（確認したこと）

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 差分取得 | `list_folder` でカーソル、`list_folder/continue` で続き、`list_folder/longpoll` で変化を待つ | [ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) の Context（2026-10-09 に確認） |
| Webhook | 登録は `challenge` を返して確認する。本文は変更のあったアカウントの一覧だけ。アプリシークレットの HMAC-SHA256 の署名。10 秒で応答。失敗は約 10 分の指数の再試行。失敗が多いと止める | [Webhooks](https://docs.dropboxapi.com/dropbox-api/docs/webhooks)（2026-10-09 に確認） |
| パス | 大文字小文字を区別しない。ID は区別する | [HTTP API documentation](https://www.dropbox.com/developers/documentation/http/documentation)（2026-10-09 に確認） |
| OAuth | PKCE（`S256` を勧め、`plain` もある）。アクセストークンは短命で、期限は応答で返す。`token_access_type=offline` でリフレッシュトークンを受ける | [OAuth Guide](https://docs.dropboxapi.com/dropbox-api/docs/oauth)（2026-10-09 に確認） |
| スコープの名前、レート制限の値、アクセストークンの期限の値 | 同上の資料で確認できなかった（**未検証**） | — |

本家に合わせるのは振る舞い（RPC の形、カーソル、long-poll、Webhook の本文）で、名前と識別子は独自にする。本家の SDK との互換は目標にしない（[intent.md](../intent.md) の Non-goals）。

**本家との違い**（[architecture/README.md](README.md) の 1.4 節に載せた）：

| 項目 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| Webhook の署名鍵 | アプリシークレット | Webhook 専用シークレット（入れ替えられる） | アプリシークレットを Webhook の受け口のサーバーに置かせない |
| Webhook の再試行 | 約 10 分 | 24 時間 | 受け手の短い停止で通知を失わない |
| PKCE | シークレットを持てないアプリ向け、`plain` もある | すべてのアプリに `S256` だけ | 認可コードの横取りを防ぐ（OAuth 2.0 の現在の勧め） |

## 4. API の形

ADR-0038。

### 4.1 ドメインと呼び出し

| ドメイン | 用途 |
| --- | --- |
| `api.<brand>.<domain>/v1/…` | メタデータ、commit、共有、リンク、検索、アップロードとダウンロードの計画 |
| `notify.<brand>.<domain>/v1/…` | long-poll、WebSocket |
| `content.<brand>usercontent.<domain>` | ブロックとプレビューの配信（署名付き URL。API の利用者は URL を受け取るだけ） |
| S3 の `incoming` | ブロックの PUT（署名付き URL） |

- 呼び出しは `POST`、本文は JSON、`Authorization: Bearer <brand>_at_…`。引数は本文に入れ、URL のクエリ文字列に名前・パス・カーソルを入れない（ログに残さないため）。
- 応答に `request_id` を付ける。

### 4.2 主な呼び出し

| 呼び出し | 中身 | スコープ |
| --- | --- | --- |
| `files/get_metadata` | ノードの情報 | `files.metadata.read` |
| `files/list_folder` | `{path, recursive, limit ≤ 2000}` → `{entries, cursor, has_more}` | 同上 |
| `files/list_folder/continue` | `{cursor}` → 同上。カーソルが使えなければ 409 `reset` | 同上 |
| `files/list_folder/get_latest_cursor` | 現在の位置のカーソルだけ | 同上 |
| `files/find_lost_revisions` | `{items ≤ 1000}` → サーバーが持っていないものだけ。大阪への切り替え後に使う（[metadata-and-journal.md](metadata-and-journal.md) の 8.2 節） | 同上 |
| `files/list_folder/longpoll`（`notify`） | `{cursor, timeout: 30〜480}` → `{changes, backoff?}` | 同上 |
| `files/commit` | 操作の列（1 名前空間、1,000 件まで）。応答は `committed`・`need_blocks`・`blocks_pending` | `files.content.write`（中身）、`files.metadata.write`（移動など） |
| `files/create_folder`・`move`・`copy`・`delete` | 1 つの操作の簡単な形。中で `files/commit` に直す | `files.metadata.write` |
| `files/upload_session/start`・`blocks`・`status`・`finish` | [block-storage.md](block-storage.md) の 4.4 節 | `files.content.write` |
| `files/download_plan` | `{rev_id | path, first_block?, limit ≤ 1024}` → ブロックの一覧と URL | `files.content.read` |
| `files/export`・`files/export/status` | `{paths | ids, format: zip | file}` → `202 {export_id}`、できたら署名付き URL（[ADR-0054](../decisions/0054-server-assembled-downloads.md)） | `files.content.read` |
| `files/get_thumbnail`・`get_preview` | 署名付き URL | `files.content.read` |
| `files/list_revisions`・`restore` | バージョンと復元。削除したファイル・フォルダーは、戻す先の親と名前を付けられる（[versions-and-recovery.md](versions-and-recovery.md)） | 読み・`files.content.write` |
| `files/search` | [search.md](search.md) | `files.metadata.read`（本文の抜粋は `files.content.read` も） |
| `sharing/*`、`links/*` | 共有フォルダー、共有リンク | `sharing.read`・`sharing.write` |
| `users/get_current_account`、`users/get_space_usage` | アカウント、容量 | `account.read` |

### 4.3 ノードの指し方

- `path`：利用者のツリーの中のパス（`/` から）。最上位から `name_key` で 1 段ずつ引く（[ADR-0008](../decisions/0008-node-identity-and-names.md)）。大文字小文字と NFC・NFD を区別しない（本家と同じ。3 節）。
- `id:<node_id>`：ノードの ID。移動しても変わらない。
- `ns:<ns_id>/<相対のパス>`：名前空間内のパス。共有フォルダーをマウントの場所によらずに指す。
- `rev:<rev_id>`：読み出しのとき、リビジョンを指す。
- 応答のノードは `id`、`name`、`path_display`（主体のツリーの中のパス）、`ns_id`、`rev`、`node_ver`、`size`、`content_sha256`、`modified_at`、`is_folder`、`is_mount` を持つ。`node_ver` を返す応答は、全体に 1 つ `epoch` を持つ。
- 読めないもの・ないものは同じ 404 `not_found`。

### 4.4 書き込みの方式

[ADR-0006](../decisions/0006-sync-conflict-model.md) の条件に直す。

| 方式 | 条件 | ぶつかったとき |
| --- | --- | --- |
| `add` | その親にその `name_key` がまだない | 409 `conflict`（`autorename: true` なら ` (1)` などの名前で作る） |
| `update` | `base_rev` が現在の `rev`（移動・名前の変更・削除は `base_node_ver` と `epoch`） | 409 `conflict` と現在の状態。`epoch` が古ければ 409 `reset` |
| `overwrite` | サーバーが同じトランザクションで現在の `rev` を読み、それを `base_rev` にして書く | 起きない。前の中身はバージョン履歴に残り、ジャーナルに `base_rev` が載る |

- 公式の SDK の既定は `add`。`overwrite` は利用者が明示したときだけ使う。`overwrite` でも前の中身はバージョン履歴に残るので、中身は失われない（何も知らせずに消えない）。ただし同時編集の片方は「古いリビジョン」になるので、SDK の文書で `update` を勧める。
- 409 の本文は現在の `rev`・`node_ver`・名前を返す。読めない主体には返さない（その前に 404）。

### 4.5 アップロードとダウンロード

- **小さなファイル**（1,024 ブロック以下）：`files/commit` にブロックの一覧を付ける。`need_blocks` なら PUT して再送する（[block-storage.md](block-storage.md) の 4.1〜4.3 節）。
- **大きなファイル**：アップロードのセッション（同 4.4 節）。
- 公開 API の利用者は `chunker_version` 0（4 MiB の固定）を使ってよい。公式の SDK（TypeScript、Python）は `sync-core` の WASM で 1 を使う。
- **ダウンロード**：`files/download_plan` でブロックの URL を受け、利用者が組み立てる。1 ブロックのファイル（多くの 1 MiB 以下のファイル）は URL が 1 つで、そのまま GET すればよい。公式の SDK が組み立てを持つ。
- API のサーバーは中身を通さない（[ADR-0001](../decisions/0001-platform-and-stack.md)）。「1 つの URL で大きなファイルを取る」とフォルダーの ZIP は、`files/export` で Worker の `export-builder` が S3 の中で組み立て、`202` と `export_id` を返し、できたら署名付き URL（1 時間）を返す。10,000 ファイル・20 GiB まで（[ADR-0054](../decisions/0054-server-assembled-downloads.md)）。
- ファイルの同一性の値は `content_sha256` を返す。本家の `content_hash` と互換の値は出さない（ADR-0038）。

### 4.6 エラー

| HTTP | `error.tag` | 意味 |
| --- | --- | --- |
| 400 | `bad_request`、`invalid_name`、`nested_share`、`use_upload_session` など | リクエストの誤り |
| 401 | `invalid_token`、`expired_token` | トークン |
| 403 | `missing_scope`、`team_policy`、`app_folder_only` | スコープ・方針 |
| 404 | `not_found` | ない、または読めない |
| 409 | `conflict`、`reset` | 条件の不一致、カーソルの取り直し |
| 429 | `too_many_requests`（`reason`） | レート制限。`Retry-After` |
| 507 | `owner_quota_exceeded` | 容量 |
| 5xx | `internal`、`unavailable` | 再試行してよい（`Retry-After` があれば従う） |

- 本文は `{error: {tag, message}, request_id}`。`message` に名前・パスを入れない。

### 4.7 バージョン

- 互換性を壊す変更は `/v2/` にし、`/v1/` を少なくとも 12 か月残す。項目の追加は互換とし、利用者は知らない項目を無視する。

## 5. カーソルと long-poll

ADR-0038。

- カーソルの中身と有効期間は [ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) のとおり。公開 API のカーソルは、`list_folder` の `path` をルートに、その下の名前空間の位置を持つ。
- `longpoll` は `notify` の Notify が受け、カーソルの署名と `access_version` を確認し、カーソルの名前空間を Valkey で購読する。どれかの名前空間の `ns_seq` がカーソルの位置より進めば `{changes: true}`、時間切れなら `{changes: false}` を返す。中身は返さない。
- `timeout` は 30〜480 秒（既定 30）。戻りに ±10% の揺らぎを足す（同時の再接続を散らす）。混んでいるときは `backoff`（秒）を返し、利用者はその間呼ばない。
- （アプリ, アカウント）ごとに同時 4 本まで。
- 読めなくなった名前空間は購読から外す（`access_version` が変われば、次の戻りで `{changes: true}` を返し、`continue` で `unmount` を受けさせる）。

## 6. WebSocket の合図（自社のクライアント）

ADR-0038。

```mermaid
sequenceDiagram
    participant D as Desktop or mobile (foreground)
    participant N as Notify
    participant V as Valkey (sharded pub/sub)
    participant R as Relay
    D->>N: wss://notify.<brand>.<domain>/v1/stream
    D->>N: auth {access token}
    D->>N: watch {cursor}
    N->>N: verify cursor HMAC, access_version, ns set
    N->>V: SSUBSCRIBE ns:<ns_id> for each ns
    R->>V: SPUBLISH ns:<ns_id> {seq}
    V-->>N: {ns_id, seq}
    N-->>D: {ns_id, seq} (only if seq > cursor position)
    D->>D: list/continue
    N-->>D: ping every 25 s
```

- トークンは接続後の最初のメッセージで送る（URL に入れない）。
- 1 接続で名前空間 1,000 まで（[namespaces-and-sharing.md](namespaces-and-sharing.md) の 12 節のマウントする上限と同じ）。1 アカウント 10 接続まで。
- Notify は 24 時間で接続を閉じ、端末は 1〜30 秒の揺らぎで張り直す。張り直しのとき、端末は `list/continue` で確認する。
- 合図を受けなくても、端末は 60 秒ごとに `list/continue` で確認する（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）。WebSocket を張れない環境（プロキシ）では long-poll を使う。
- 公開 API には WebSocket を出さない。形を変えられる余地を残すため。公開 API は long-poll と Webhook を使う。

## 7. OAuth 2.0

ADR-0039。

### 7.1 流れとトークン

- 認可のエンドポイント：`www.<brand>.<domain>/oauth2/authorize`。トークン：`api.<brand>.<domain>/oauth2/token`。
- 認可コード＋PKCE（`S256` だけ）。シークレットを持つアプリにも PKCE を求める。暗黙的なフロー、パスワードのフローは持たない。
- `redirect_uri` は登録した値と完全一致（`localhost` のループバックはポートだけ任意）。`state` を必須にする。
- 認可コード：1 回だけ、10 分。
- アクセストークン：`<brand>_at_` ＋ 32 文字の base62 ＋ 6 文字の CRC32。4 時間。DB には SHA-256 だけを持つ。
- リフレッシュトークン：`<brand>_rt_` ＋ 同じ形。`token_access_type=offline` のときだけ出す（本家に合わせる。3 節）。使うたびに新しいものに替える。古いものがもう一度来たら、60 秒以内の再送のほかは、再使用とみなし、その系列（同じ認可から出たすべて）を無効にする。使われないまま 90 日で切れる。
- **入れ替えの再送**：入れ替えた古いリフレッシュトークンが、最初に使ってから 60 秒以内にもう一度来て、次のトークンがまだ使われていなければ、**最初と同じ答え**（次のリフレッシュトークンと、その時のアクセストークン）を返す。応答が通信で失われたアプリは、前のトークンを再送するしかない。前は、それを再使用とみなし、連携を切った。
  - 60 秒は、最初に使った時から数え、再送しても延びない。その外か、次のトークンが使われた後なら、これまでどおり取り消す。2 回目に、別の新しいトークンは出さない。出すと系列が 2 本に分かれ、コピーを持つ人が使い続けても気づけない。
  - 同じアプリからのリクエストだけに答える。判定は writer で行う。先に `oauth_grants` の行を `FOR UPDATE` で取り、取り消されていないことを見てから答える。取り消す側も、同じ行を先に書く。どちらかが取らないと、取り消しと重なって入れ替えたトークンが残る（ローカルの PostgreSQL 17 で確認した）。
  - 応答は、次のトークンの行に、前のトークンから導いた鍵で暗号化して置く（`token_ciphertext`）。鍵は保存しないので、DB だけでは開けられない。次のトークンが使われたら消す。考え方と手順は、Auth0 の題材の [authentication-flows.md](../../../auth0/docs/architecture/authentication-flows.md) の 7.2 節と同じである。
  - 開発者の文書に、次の 4 つを書く。更新は 1 つずつ行う。応答が届かなければ、同じトークンで 60 秒以内に再送する。待つのをやめたリクエストの応答は、後から届いても捨てる。新しいトークンは、保存してから使う。
- 接頭辞とチェックサムの形式は、シークレットの走査に登録する（リポジトリ共通の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）。
- 利用者がアプリの認可を取り消したら、そのアプリのその利用者のすべてのトークンを無効にし、使っていない認可コードを消し、Webhook の対象から外す。コードを残すと、狭いスコープで認可し直した後に、前のコードで広いスコープのトークンを受け取れる（使い捨てのモデルで確認した）。

### 7.2 スコープ

| スコープ | 中身 |
| --- | --- |
| `account.read` | アカウントの情報、容量 |
| `files.metadata.read` | 一覧、メタデータ、差分、long-poll、検索（名前） |
| `files.metadata.write` | 作成（フォルダー）、移動、名前の変更、削除、復元 |
| `files.content.read` | ダウンロードの計画、プレビュー、検索の抜粋 |
| `files.content.write` | アップロード、commit の中身の変更 |
| `sharing.read`・`sharing.write` | 共有フォルダーのメンバー、共有リンク |
| `team.members.read`、`team.policies.read`・`write`、`team.audit.read` | チームの管理のアプリ（管理者だけが認可できる） |

- 書き込みのスコープは同じ対象の読みを含む。
- スコープの名前は本システムのもの（本家の名前は**未検証**）。

### 7.3 アプリの種類

| 種類 | 届く範囲 |
| --- | --- |
| フルアクセス | 利用者のツリーの全体（`can()` の範囲） |
| アプリのフォルダー | 利用者のルートの `アプリ/<アプリの名前>` の専用の名前空間だけ |

- アプリのフォルダーは `shared_folder` の名前空間（利用者だけが `owner`、`app_folder=true`）として作り、利用者のルートの `アプリ` フォルダーの下にマウントする。トークンは `root_ns` をこの名前空間に固定し、`app.ns_ids` はこの 1 つだけになる。共有と共有リンクの作成は許さない。名前空間の種類を増やさずに、RLS で範囲を閉じるため（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md)）。
- チームの管理者は、アプリを「許す・止める」で管理でき、止めたアプリのチームのメンバーのトークンを無効にする（[accounts-and-teams.md](accounts-and-teams.md) の管理画面）。
- **止めたアプリには、途中だった認可と更新からも、トークンを出さない**（2026-12-26 に決定）。
  - 同意画面は、止めたアプリの同意を受け付けず、チームの管理者が止めていることを表示する。
  - 認可コードの交換とリフレッシュトークンの入れ替えは、先に `oauth_grants` の行を `FOR UPDATE` でロックする。ロックした後に、別の文で、アカウントが属するテナントの `team_app_policies` を writer から読む。止めているか、方針を読めなければ、`invalid_grant` を返す。
  - 無効にする側も、メンバーごとに同じ行をロックし、それから別の文でトークンを無効にする。1 つの文にまとめると、ロックを待つ間に発行されたトークンが対象に入らない（ローカルの PostgreSQL 17 で確認した）。
  - 方針は、無効にする処理が始まる前にコミットされている。発行する側が先にロックすれば、無効にする側がそのトークンを見つける。後なら、発行する側が方針を読んで拒否する。S2 でクラスタを分けても、この順番は変わらない。
  - 止めてすぐに許すと、許した後の接続が 1 回切れることがある。もう一度認可すれば使える。

### 7.4 アプリ全体の停止

悪用の疑い、アプリシークレットの漏えい、法務の判断などで、1 つのアプリをすべての利用者について止める（2026-12-26 に決定）。使うのは、通報の受付の担当（`abuse_ops`）だけである。チームの管理者が止める操作（7.3 節）とは別に記録し、片方を解いても、もう片方は残る。

- **止める理由 1 件を、`oauth_app_stops` の 1 行にする。** 解除していない行が 1 件でも残る間は、止めたままにする。`oauth_apps` に状態の列は持たず、そのつど行を読む。1 つの列で持つと、2 つの理由で止めたアプリが、片方の解除で動き出す（使い捨てのモデルで確認した）。
- **止めたら、そのアプリの認可もすべて取り消す。** `auth` のジョブが 1 分ごとに、止めているアプリの認可を探し、1 件ずつ、本人が取り消す時と同じ手順（7.1 節）で取り消す。トークンを残すと、漏れたトークンが、解除した後にまた使える。
- **解除できるのは、認可をすべて取り消した後だけである。** 途中で解除すると、残ったトークンがまた使える。解除した後も取り消しを続けると、つなぎ直した人の接続が切れる（使い捨てのモデルで確認した）。解除した後は、利用者がもう一度認可する。
- アプリのフォルダーのファイルは、止めても消さない。
- 止めた時と解除した時に、アプリの開発者へメールで通知する。操作した人と理由は、プラットフォームのイベントに残す。
- 自社のクライアント（`first_party`）は、この方法では止めない。間違えると、全員のクライアントが止まるためである。
- 止める基準と、開発者への通知の文面は、開発者向けの規約と合わせて決める（**法務の確認待ち：L9**）。

| 経路 | 止めた後の応答 | 効くまで |
| --- | --- | --- |
| 同意画面 | 同意を受け付けず、本システムが止めていることを表示する | すぐ |
| 認可コードの交換、リフレッシュトークンの入れ替え | `invalid_grant`。7.3 節と同じく、`oauth_grants` の行をロックした後に、writer から停止の行を読む | すぐ |
| API の呼び出し | 401。`auth_verify_token()` が、停止の行も見る | 最長 60 秒（トークンの検証結果のキャッシュ） |
| Webhook | 新しい依頼を作らない（9.4 節） | 途中の依頼は、最長 1 分の間、届くことがある |

## 8. レート制限

ADR-0039。値は本システムの既定で、`ops.*` で下げられる。Valkey のトークンバケットで数える。

| バケット | 上限 | 備考 |
| --- | --- | --- |
| （アプリ, アカウント） | 1 分 1,200 回、バースト 200 | すべての呼び出し |
| （アプリ, アカウント）の中身の計画 | 1 分 120 回 | `commit` の `need_blocks`、`upload_session/blocks`、`download_plan`（1 回 1,024 ブロックまで） |
| アプリ | 1 分 100,000 回 | 申し出で上げる |
| アカウント（すべてのアプリと自社のクライアントの和） | 1 分 3,000 回 | 1 つのアカウントへの集中を抑える |
| 名前空間の commit | 1 秒 200 件 | [ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) |
| long-poll の同時 | （アプリ, アカウント）4 本 | — |

- 超えたら 429 `too_many_requests`、`reason`（`app_account`・`app`・`account`・`namespace`）、`Retry-After`（秒）。
- 自社のクライアントはアプリとして登録し、同じバケットで数える（アカウントのバケットだけは共有）。
- 本家の値は確認できなかった（**未検証**）。

## 9. Webhook

ADR-0040。

### 9.1 登録

- アプリの開発者の画面で、アプリごとに 1 つの URL を登録する。`https` で、公開の CA の正しい証明書、私的なアドレスに解決しないもの。
- 登録と変更のとき、`GET <url>?challenge=<32 バイトの乱数の hex>` を送り、10 秒以内に本文でその値を返したら有効にする（本家と同じ形。3 節）。送信は 9.4 節と同じキューで `webhook-sender` に依頼し、値の比較も `webhook-sender` が行う。1 分以内に結果が出なければ失敗と表示し、開発者にもう一度押してもらう。押し直すか URL を変えたら、前の確認の結果は使わない。
- 署名シークレット `<brand>_whsec_…` を登録時に 1 回だけ表示する。入れ替えでは、新旧の 2 つを 24 時間並べて署名する。

### 9.2 送る中身

```http
POST /webhook HTTP/1.1
Content-Type: application/json
<Brand>-Signature: t=1791504000,v1=5f2b…,v1=9a1c…
<Brand>-Delivery-Id: 0192a8f0-…

{"notification":{"accounts":["acc_01J…","acc_01K…"]},"delivery_id":"0192a8f0-…","sent_at":"2026-10-09T03:20:00Z"}
```

- 本文は、変更のあったアカウントの ID の一覧だけ（本家と同じ形。3 節）。名前・パス・名前空間の ID を入れない。受け手はカーソルで取りに来る。
- 署名：`HMAC-SHA256(秘密, t + "." + 本文のバイト)` の hex。受け手は `t` が 5 分以内かを確認する。入れ替えの間は `v1` が 2 つ並ぶ。
- 1 回の本文のアカウントは 1,000 まで。超えたら分ける。

### 9.3 何を送るか

```mermaid
flowchart LR
  OB["outbox: ns_committed(ns_id, seq)"] --> F["webhook-fanout"]
  F --> R["readers(ns): ns_access の主体を展開"]
  R --> X["∩ app_subscriptions（Webhook を持ち、files.metadata.read を持つアプリの認可）"]
  X --> P["認可の行の hook_seq を 1 上げる（1 秒ごとにまとめる）"]
  P --> S["依頼を作り、webhook-sender が送る（9.4 節）"]
```

- `webhook-fanout` は、名前空間の変更ごとに、その名前空間を読める主体（グループを展開）と、Webhook を持つアプリの認可の共通部分を求め、その認可の行（`oauth_grants`）の `hook_seq` を 1 上げる。`hook_seq` が、アプリに通知し終えた番号（`hook_sent_seq`）より大きい行が、「未送のアカウント」である。アプリのフォルダーのアプリは、その名前空間だけを見る。
- 同じ名前空間の変更は 1 秒のウィンドウでまとめる。
- 依頼を作る時に、各アカウントについて、アプリの認可が取り消されていないことと、チームの方針がアプリを止めていないことを、DB で確認する。外れたアカウントは除く。方針は、止めているかどうかだけを `webhook_accounts()` で引く（[data-model.md](data-model.md) の 3.3 節の X6）。方針で外れたアカウントは、`hook_sent_seq` を `hook_seq` にそろえる。そろえないと、毎秒選ばれ続ける。

### 9.4 送信と再試行

`webhook-fanout` が依頼を作り、`webhook-sender` が送り、`webhook-fanout` が結果を反映する（2026-12-25 に決定）。`webhook-sender` は、利用者の決めた宛先へ接続するので、DB・Valkey・シークレットに届かない場所に置く。前は、そこから DB に結果を書き、Valkey のコピーを読むことになっていた。

```mermaid
sequenceDiagram
    participant F as webhook-fanout
    participant D as DB
    participant Q as SQS
    participant S as webhook-sender
    participant R as 受け手
    F->>D: 依頼の行を作り、認可の行に依頼の ID と hook_seq を書く
    F->>Q: webhook-send（URL、署名済みの本文、期限）
    Q->>S: 依頼
    S->>R: POST（期限を過ぎていたら送らない）
    R-->>S: 応答
    S->>Q: webhook-results（依頼の ID と結果だけ）
    Q->>F: 結果
    F->>D: 依頼がまだ pending なら、hook_sent_seq を進める
```

アプリの Webhook の状態：

```mermaid
stateDiagram-v2
    [*] --> enabled: challenge ok
    enabled --> enabled: 2xx within 10 s
    enabled --> retrying: timeout, 429, 5xx, connect error, 3xx, other 4xx
    retrying --> enabled: 2xx
    retrying --> disabled_failing: failing for 24 h
    disabled_failing --> enabled: developer re-verifies (challenge)
    enabled --> disabled_by_developer: developer turns off
```

- **依頼を作る。** `webhook-fanout` が、1 つのトランザクションでアプリの行をロックし、アプリ全体の停止（7.4 節）と途中の依頼がないことを確認してから、未送のアカウントを 1,000 まで選ぶ。`webhook_deliveries` に 1 行を作り、選んだ認可の行に、依頼の ID（`hook_delivery_id`）と、その時の `hook_seq`（`hook_sending_seq`）を書く。署名まで済ませ、コミットした後でキューに入れる。
- **期限は、依頼を作ってから 50 秒にする。** `webhook-sender` は、期限を過ぎた依頼を送らない。認可と方針を確認するのは依頼を作る時だけなので、期限がないと、キューが遅れた時に、取り消された後のアカウントの ID を送ってしまう。
- **結果は、`delivery_id` が同じで、まだ `pending` の行にだけ反映する。** 2xx なら、その依頼の認可の行の `hook_sent_seq` を `hook_sending_seq` まで進める。現在の `hook_seq` まで進めてはならない。送っている間に同じアカウントがまた変わった分が、通知されずに残る。
- **2 分たっても結果が来なければ、行を `dropped` にして、新しい依頼を作る。** 期限切れと、結果が来なかった依頼は、受け手の失敗に数えない。数えると、こちらの障害で、正常な受け手を `disabled_failing` にしてしまう。
- アプリごとに、途中の依頼は 1 つだけにする。待っている間に増えたアカウントは、次の依頼（再試行を含む）に合わせる。少なくとも 1 回届ける。受け手はカーソルで取りに来るので、重なってよい。
- **送るたびに、再試行でも、新しい `delivery_id` を使う。** 再試行では本文のアカウントが増えることがある。同じ ID を使うと、ID で重複を除く受け手が、増えたアカウントを捨てる。
- 開発者が URL を変えるか送信を止めたら、`auth` が同じトランザクションで途中の依頼を閉じる。すでにキューに入った依頼は、最長 1 分の間、前の URL に届くことがある。
- 未送のアカウントを Valkey の集合に置くと、Valkey を失った時に通知が消え、送っている間の 2 回目の変更も消えた。
- 再試行：10 秒、30 秒、2 分、10 分、30 分、以後 1 時間ごと（±10%）。`Retry-After` は 1 時間まで従う。
- 24 時間失敗し続けたら `disabled_failing` にし、開発者にメールで通知する。未送のアカウントは捨てる（`hook_sent_seq` を `hook_seq` に揃える。受け手はカーソルで取れるので、中身は失われない）。
- 送信は egress の経路から。名前解決の結果が私的なアドレスなら送らない。リダイレクトを追わない。接続 3 秒・全体 10 秒で切る。
- 最初の送信は変更から p95 30 秒（NFR-012）。

## 10. 障害のときの振る舞い

| イベント | 起きること | 備え |
| --- | --- | --- |
| Notify が落ちる | 合図と long-poll が止まる | 端末は 60 秒ごとの確認で追いつく。long-poll は時間切れの扱いで戻る |
| Valkey の pub/sub が落ちる | 合図が届かない | 同上。合図は失ってよい（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)） |
| Webhook の受け手が遅い | 送信が詰まる | アプリごとに 1 本で、他のアプリに影響しない。10 秒で切る |
| `webhook-sender` か、そのキューが止まる | 依頼が期限切れになり、届かない | 2 分後に新しい依頼を作る。受け手の失敗には数えない。期限切れの数を監視し、増えたらチケット（9.4 節） |
| `webhook-fanout` の遅れ | 送信が遅れる | outbox の遅れとして監視。p95 が 5 分を超えたらチケット（[runbooks](../runbooks/README.md)） |
| リフレッシュトークンの再使用（60 秒以内の再送を除く） | 盗まれた可能性 | 系列を無効にし、利用者にメールで通知する |
| 入れ替えの応答がアプリに届かない | アプリは前のトークンしか持たない | 60 秒以内の再送に、同じ応答を返す（7.1 節） |
| レート制限の Valkey が落ちる | 制限が効かない | API の前の WAF のレート制限（IP ごと）を外側に持つ。名前空間の commit の上限は DB のロックで守られる |

## 11. data-model への項目

| 表・保存先 | 中身 | 主キー・索引 | 節 |
| --- | --- | --- | --- |
| `oauth_apps`（RLS の外） | アプリ、開発者のアカウント、種類（フル・アプリのフォルダー）、`redirect_uris`、許したスコープ、シークレットのハッシュ、Webhook の URL・状態・シークレット（`column-key` で暗号化） | `(app_id)` | 7、9 |
| `oauth_app_stops`（RLS の外） | アプリ全体を止める理由。止めた人と時刻、解除した人と時刻 | `(stop_id)`、`(app_id)`（解除していない行） | 7.4 |
| `oauth_grants`（RLS の外） | アカウント、アプリ、スコープ、`app_folder_ns_id`、作成・取り消しの時刻、Webhook の番号（`hook_seq`・`hook_sent_seq`・`hook_sending_seq`）と、途中の依頼の ID（`hook_delivery_id`） | `(account_id, app_id)`、`(app_id, account_id)` | 7、9 |
| `oauth_tokens`（RLS の外） | トークンのハッシュ、種類（`at`・`rt`）、系列、期限、使った時刻、取り消し | `(token_hash)`、`(grant_family_id)` | 7.1 |
| `oauth_codes` | コードのハッシュ、PKCE の `code_challenge`、期限 | `(code_hash)` | 7.1 |
| `team_app_policies`（テナントの表） | アプリごとの許す・止める | `(tenant_id, app_id)` | 7.3 |
| `namespaces` に追加する列 | `app_folder`（boolean）、`app_id` | — | 7.3 |
| `webhook_deliveries`（RLS の外） | `delivery_id`、種類（通知・`challenge`）、アプリ、アカウントの数、試行数、結果、期限、時刻。30 日で消す | `(app_id, created_at)`、途中の依頼はアプリごとに 1 つ | 9.1、9.4 |
| Valkey | レート制限のバケット、long-poll と WebSocket の購読 | — | 5、6、8 |

- `oauth_*` の表は名前・パスを持たない。`app_subscriptions` は `oauth_grants` と `oauth_apps` の Webhook の状態から引く（別の表にしない）。

## 12. テスト

決定表：

- **DT-API-001（書き込みの方式）**：4.4 節の 3 方式 × 現在の状態（ない・同じ `rev`・違う `rev`・削除済み・読めない）。
- **DT-API-002（スコープ）**：4.2 節の呼び出し × スコープ × アプリの種類。
- **DT-HOOK-001（送信の結果）**：9.4 節の応答の種類（期限切れ、結果が来ない場合を含む）× 経過時間 → 状態。

プロパティベーステスト：

- **PROP-API-001（条件のない書き込みがない）**：API の定義のすべての書き込みの呼び出しが、`files/commit` の条件付きの操作に直る（[ADR-0006](../decisions/0006-sync-conflict-model.md) の Confirmation）。
- **PROP-API-002（カーソル）**：任意の書き込みの列と任意の時点のカーソルで、`continue` を順に適用した結果が全件の取り直しと一致する（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) の性質を公開 API の形で確認する）。
- **PROP-API-003（アプリのフォルダー）**：アプリのフォルダーのトークンで、どの呼び出しも、その名前空間外の名前・中身・有無を返さない。
- **PROP-API-004（止めたアプリ）**：アプリの許可と停止、同意、認可の取り消し、コードの交換、更新をどの順で混ぜても、無効にする処理が終われば、止めたアプリのトークンは 1 つも使えない。取り消した認可のコードでは、トークンを受け取れない。
- **PROP-API-005（アプリ全体の停止）**：2 つ以上の理由の停止と解除、認可の取り消しのジョブ、再認可をどの順で混ぜても、解除していない理由が残る間は、同意・交換・更新・API・Webhook のどれも通らない。止める前に出したトークンは、解除した後も使えない。解除した後に認可した人の接続は切れない。
- **PROP-HOOK-001（取りこぼさない）**：任意の変更の列（送っている間の変更を含む）、受け手の失敗、`webhook-fanout` と `webhook-sender` の停止、キューの遅れと重複の列で、24 時間以内に回復した受け手は、変更のあった各アカウントを少なくとも 1 回受ける。受け手が一度も失敗していなければ、`disabled_failing` にならない。
- **PROP-HOOK-002（署名）**：本文か `t` を 1 ビット変えると、署名の検査が失敗する。
- **PROP-HOOK-003（漏れなし）**：送る本文に、アカウントの ID 以外の識別（名前、パス、名前空間の ID）が含まれない。認可を取り消したアカウントは、キューが遅れても、取り消しの 60 秒後から含まれない。

結合テスト：PKCE の検査（`plain` を拒否する）、リフレッシュトークンの再使用での系列の無効化、60 秒以内の再送に同じ応答を返すこと（同時の 2 つと、間の取り消しを含む）、止めたアプリのコードの交換と更新を拒否すること（方針を読めない場合を含む）、レート制限の各バケット（仮想時計）、Webhook の SSRF の宛先、証明書の検査、`challenge`（確認の途中で URL を変えた場合を含む）。`webhook-sender` のタスクから、DB・Valkey・Secrets Manager・KMS に届かないこと。

## 13. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E11 | `public-api-v1` | 4 節（ADR-0038。DT-API-001、PROP-API-001・002） |
| E11 | `oauth-apps-and-scopes` | 7 節（ADR-0039。DT-API-002、PROP-API-003・004） |
| E11 | `app-wide-stop` | 7.4 節（ADR-0039。PROP-API-005）。法務：L9 |
| E11 | `rate-limits` | 8 節（ADR-0039） |
| E11 | `api-longpoll` | 5 節 |
| E3 | `notify-gateway` | 6 節（WebSocket） |
| E11 | `webhooks` | 9 節（ADR-0040。DT-HOOK-001、PROP-HOOK-001〜003） |
| E11 | `sdk-typescript-python` | 4.5 節の組み立てと分割を持つ公式の SDK（新しい Story の提案） |
| E11 | `files-export` | 4.5 節の `files/export` と、E7 の `web-download`・共有リンクのフォルダーの ZIP の組み立て（ADR-0054） |

## 14. 未解決の問い

### 決定

2026-10-09 の既定案。

- **形**：`POST` と JSON の呼び出し、`/v1/`（ADR-0038）。
- **上書き**：`overwrite` は現在の `rev` を条件にし、前の中身はバージョン履歴に残す（ADR-0038）。
- **WebSocket**：自社のクライアントだけ（ADR-0038）。
- **互換の `content_hash`**：出さない（ADR-0038）。
- **OAuth**：すべてのアプリに PKCE（S256）、トークンの形式と期限（ADR-0039）。
- **アプリのフォルダー**：専用名前空間（ADR-0039）。
- **Webhook**：専用シークレット、24 時間の再試行（ADR-0040）。
- **1 つの URL のダウンロードとフォルダーの ZIP**：Worker が S3 の中で組み立てる（統合工程の ADR-0054）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| スコープの名前、レート制限、トークンの期限の本家の値 | 公式資料で確認できなかった（**未検証**） |
| 公開 API に WebSocket を出すか | E11 の後、利用者の要望で |

## 出典

いずれも 2026-10-09 に確認。

- Dropbox Developers, [Webhooks](https://docs.dropboxapi.com/dropbox-api/docs/webhooks)
- Dropbox Developers, [OAuth Guide](https://docs.dropboxapi.com/dropbox-api/docs/oauth)
- Dropbox Developers, [HTTP API documentation](https://www.dropbox.com/developers/documentation/http/documentation)
