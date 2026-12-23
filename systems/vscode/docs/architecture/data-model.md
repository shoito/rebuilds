# Data model: VS Code

データモデルの正本。置き場所、だれが書くか、規約、目録、全体の ER 図、主な道筋、横断の不変条件を、ここに置く。列・制約・索引・保持の細部は [data-model/](data-model/) の領域ごとのファイルにある。

この題材のデータは、大きく 2 つに分かれる。

- **手元**：利用者の機械にある。SQLite のファイル、JSON のファイル、追記の記録の 3 つの形をとる。状態の多くはこちらにある。
- **サーバー**：拡張のレジストリとアプリの配布の Aurora、署名の境界、計測の S3。拡張と更新を配るためだけに持つ。

利用者のソースコードの正本は、利用者のファイルそのものである。ここにあるのは、その写しと記録だけになる。

方針：

- **列・制約・置き場所の形の正本は、このファイルと `data-model/`** である。領域の文書は振る舞いの正本で、各文書の 11 節の data-model の表は、提案の記録として残す。
- ADR と食い違えば ADR が正しい。
- 実装で形を変える時は、同じ PR でここを更新する。
- 量は S1（月の端末 3 万、拡張 200、公開 月 400 回。[README.md](README.md) の 2 節）の見積もりである。

2026-12-23 のデータモデルの工程で作った。

## 1. ファイルの構成

| ファイル | 領域 | 数 |
| --- | --- | --- |
| [trust-and-permissions.md](data-model/trust-and-permissions.md) | 手元：信頼、許し、OS の鍵の保管、起動の記録 | SQLite 6 表 |
| [extensions-local.md](data-model/extensions-local.md) | 手元：入れた拡張、落ちた回数、状態、言語サーバー、目録の写し | SQLite 5 表 |
| [agent-and-checkpoints.md](data-model/agent-and-checkpoints.md) | 手元：AI の会話と番、控え、複数のファイルの書き換え | SQLite 11 表 |
| [recovery-and-save.md](data-model/recovery-and-save.md) | 手元：復元の記録、保存の途中の印 | ファイル 7 種類 |
| [workbench-and-language-local.md](data-model/workbench-and-language-local.md) | 手元：設定、窓、画面の状態、補完の履歴 | JSON 7、SQLite 1 表 |
| [update-and-diagnostics-local.md](data-model/update-and-diagnostics-local.md) | 手元：更新の置き場、同意、性能、異常終了 | ファイル 13 種類 |
| [publishers.md](data-model/publishers.md) | Aurora：公開者、パスキー、CI の組、資格、応答、公開者の停止 | 8 表 |
| [extensions-and-publication.md](data-model/extensions-and-publication.md) | Aurora：拡張、バージョン、文法、証拠、検査、取得の数 | 8 表 |
| [review-control-and-operations.md](data-model/review-control-and-operations.md) | Aurora：運営の人、承認、審査、止める一覧、通報、操作の記録 | 8 表 |
| [app-releases-and-signing.md](data-model/app-releases-and-signing.md) | Aurora：リリースと段階。署名の境界：依頼、目録の番号、資格の写し | 3 表と 6 表 |
| [telemetry-and-ci.md](data-model/telemetry-and-ci.md) | S3：計測、異常終了、更新の結果、CDN の集計、見張りと段階の判定、CI | 14 種類 |

合計：Aurora 27 表、署名の境界 6 表、手元の SQLite 23 表（全部のファイルにある `store_meta` を除く）。

## 2. 置き場所

| 置き場所 | 中身 | 書く者 |
| --- | --- | --- |
| 利用者のフォルダー | ソースコード、ワークスペースの設定 | 利用者、`safe-save`（`workspace-host`）、利用者が動かす道具 |
| 手元のデータの場所 | 3 節 | ファイルごとに 1 つのプロセス |
| OS の鍵の保管 | 提供者の鍵、拡張の秘密 | `main` の `secret-broker` |
| Aurora PostgreSQL（`prod`、東京。大阪に写し） | `registry` と `delivery` のスキーマ | `registry-api`、リリースの道具 |
| S3（`prod`、東京と大阪） | バンドル、文法の WASM、アプリ、署名した目録 | バンドルは `registry-api`、目録は `metadata-signer` |
| `signing-prod` の DB と KMS | 署名の依頼、番号、資格の写し、鍵 | `metadata-signer` |
| `telemetry` の S3 | 計測、異常終了、更新の結果、記号の表 | `telemetry-intake`、集計、リリースの道具（記号の表だけ） |
| `watch` の S3（大阪） | 見張りの結果、段階の判定の入力と結果 | 見張り、判定の部品。入力は `prod` と `telemetry` の集計（書くだけ） |
| `security` の S3 | 署名の記録、`operator_audit` の写し | 足すだけ |

**メモリだけに持つもの**（落ちたら消えてよい）：開いた文書の本文と取り消しの履歴、`last_synced`、ファイルの一覧と監視の状態、`op_id` の結果（1,000 件・10 分）、Git のリポジトリの状態と 1 回限りのトークン、`ApprovalTicket`（10 分）、端末の画面と履歴、拡張の `Activating` などの短い状態。

**どこにも持たないもの**：公開者の長く使えるトークン、公開者の本人の確認の書類、端末と入れた拡張の組、更新の結果の端末の ID、CDN の記録の IP アドレス、起動した子の引数、設定の `exec` の値の写し。

## 3. 手元の置き場

### 3.1 場所

`<DATA>` は、macOS では `~/Library/Application Support/<Brand>/`、Windows では `%LOCALAPPDATA%\<Brand>\`。OS の利用者だけが読める権限で作る。同期される場所に置かない。`<APP>` は、`launcher` とバージョンの置き場がある、利用者ごとの導入の場所である（[app-update-and-delivery.md](app-update-and-delivery.md) の 4.1 節）。

```text
<DATA>/
  settings.json  keys.json  settings.last-good.json
  state/        trust.sqlite  app.sqlite  windows.json  recent.json  policy-cache.json
  secrets/      (Windows only)
  workspaces/<WID>/
                ui.json  workspace.sqlite  tree-cache.sqlite  blobs/  pending
                extension_state/<ID>.sqlite  logs/
  recovery/     lock  restoring  <doc_no>/  quarantine/
  extensions/<ID>/<version>/   extension_state/<ID>.sqlite
  language-servers/<sha256>/   module-cache/   tuf/ext-repo/
  diagnostics/  consent.json  queue/  perf/  crash/  logs/

<APP>/
  launcher  slots.json  staged.json  good/  attempts.log  versions/  incoming/  tuf/app-repo/
```

### 3.2 書く者、壊れにくさ、形の番号、上限、消す時

手元の全部の置き場の正本の表。**1 つのファイルを書くプロセスは 1 つだけ**である（[ADR-0034](../decisions/0034-local-stores-one-writer-per-file.md)）。

「壊れにくさ」の記号：

- **F**：SQLite。取引ごとに装置まで流す（WAL、`synchronous=FULL`、macOS は `fullfsync`）。
- **N**：SQLite。WAL、`synchronous=NORMAL`。電源断で最後の取引を失ってよい。
- **R**：置き換え。別の名前で書く → 流す → 名前を変える → フォルダーを流す。
- **r**：置き換え。流さない。電源断で前の中身に戻ってよい。
- **A**：追記。1 件ごとに長さと CRC を持ち、末尾の半分は捨てる。
- **I**：不変のファイル。名前がハッシュか番号で決まる。R と同じ順で置き、書き換えない。

| 置き場 | 書くただ 1 つの者 | 壊れにくさ | 壊れた時 | 形の番号 | 上限 | 消す時 |
| --- | --- | --- | --- | --- | --- | --- |
| `settings.json`・`keys.json` | `main`（と利用者） | R | 書き換えず、`last-good` で動く | なし（知らない項目を残す） | 1 MB・深さ 20 | 消さない |
| `settings.last-good.json` | `main` | R | 既定の値 | あり | 1 MB | 上書き |
| `state/trust.sqlite` | `main` | F | 脇へ置き、全部を制限で始める | `store_meta` | 5,000 フォルダー | 5,000 を超えたら 1 年使わないもの |
| `state/app.sqlite` | `main` | F | 脇へ置き、`extensions/` から作り直す | `store_meta` | 補完の履歴 1,000 行 | 拡張の行は消して 30 日 |
| `state/windows.json`・`recent.json` | `main` | r | 空で始める | あり | 10 窓、50 と 50 | 上書き |
| `state/policy-cache.json` | `main` | R | 「読めない」と同じ扱い | あり | 1 MB | 組織の設定がなくなった時 |
| `secrets/`・Keychain | `main` | R・OS | その秘密だけを入れ直してもらう | あり | 16 KB、拡張ごと 50 | 拡張・提供者を消した時、すぐ |
| `workspaces/<WID>/ui.json` | `main` | r | `.bad` にし、空の並び | あり | 5 MB | 1 年開かない時 |
| `workspaces/<WID>/workspace.sqlite` | その `workspace-host` | F | 脇へ置く。戻せない番は「控えなし」と示す | `store_meta` | 起動の記録 7 日、会話 30 日 | 表ごと（3.3 節） |
| `workspaces/<WID>/blobs/`・`pending` | その `workspace-host` | I | ハッシュが合わない中身は使わない | 圧縮の種類を行に持つ | 2 GB（控え） | 30 日。Git の分は 7 日 |
| `workspaces/<WID>/tree-cache.sqlite` | その `workspace-host` | N | 捨てて作り直す | `store_meta` | 10 万行 | 1 年開かない時 |
| `workspaces/<WID>/extension_state/` | その `workspace-host` | F | 脇へ置き、空で始めて示す | `store_meta` | 全体の値と合わせて 50 MB | 拡張を消して 30 日 |
| `workspaces/<WID>/logs/` | その `workspace-host` | 追記 | 読める所まで | なし | 拡張 5 MB、サーバー 20 MB | 7 日 |
| `extension_state/` | `main` | F | 同上 | `store_meta` | 50 MB の内 | 拡張を消して 30 日 |
| `recovery/`（`inplace-*` を除く） | `main` の復元のスレッド | A と R | 読める所まで戻し、残りは `quarantine/` | `meta`・`base`・`log` の頭 | 2 GB で知らせる | **時間では消さない**。保存か、捨てた時 |
| `recovery/<doc_no>/inplace-<op_id>/` | 保存する `workspace-host` | I と印 | DT-DUR-003 | `meta` に従う | 文書の 2 倍 | 書き終えた後 |
| `extensions/<ID>/<version>/` | 頼まれた `workspace-host`。消すのは `main` | I | ハッシュが合わなければ取り直す | バンドルの `manifest` | 拡張ごとに 200 MB | 使わない前のバージョンはすぐ。拡張を消した時 |
| `language-servers/`・`module-cache/` | 同上 | I | 取り直す・作り直す | 番号を名前に持つ | サーバー 1 つ 1 GB | どの行も指さなくなった時 |
| `tuf/ext-repo/` | `main` | R | `root` が読めれば取り直す。`root` は同梱のものから進める | あり | `control` 1 MB | 上書き |
| `<APP>/slots.json`・`attempts.log` | `launcher` | R・A | `good/` と `attempts.log` から作り直す | あり | 100 件 | 上書き |
| `<APP>/staged.json`・`versions/`・`incoming/`・`tuf/app-repo/` | `updater` | R・I | 取り直す | あり | 約 1 GB と 150 MB | 次を置く前に 1 つ前。途中のものは 7 日 |
| `<APP>/good/<番号>` | `main` | I | 印なしとして扱う | なし（空に近い） | 2 個ほど | その番号の置き場と一緒 |
| `diagnostics/consent.json` | `main` | R | 「答えていない」 | あり | 4 KB | 識別子は 90 日で作り直す |
| `diagnostics/queue/`・`perf/` | `main` | 追記 | 捨てる | あり | 1 MB、20 MB | 7 日 |
| `diagnostics/crash/` | `crash-reporter` | R | 捨てる | あり | 20 件 | 30 日。メモリの写しは 10 分まで |
| `diagnostics/logs/<プロセス>-<日>.log` | そのプロセス | 追記 | 読める所まで | なし | 種類ごと 20 MB | 7 日 |

- 例外は 2 つだけ。利用者が手で書く設定のファイルと、`diagnostics/logs/` のうち同じ種類のプロセスが複数ある時（名前にプロセスの番号を足して分ける）である。
- `diagnostics/crash/` の期限と件数の掃除も `crash-reporter` が行う。
- 消す仕事は、起動から 60 秒の後と、1 日に 1 回、持ち主が行う。打鍵の経路のスレッドでは行わない。
- 1 年開いていない `workspaces/<WID>/` は、`main` がフォルダーごと消す。開いている窓がないことと、`pending` がないことを先に確かめる。

### 3.3 `workspace.sqlite` の中の期限

| 表 | 期限 | 消さない条件 |
| --- | --- | --- |
| `spawn_log` | 7 日 | なし |
| `agent_conversations`・`agent_messages` | 最後に使ってから 30 日 | 確認待ちの番がある会話 |
| `agent_turns`・`turn_files`・`turn_disclosures` | 30 日 | 確認待ちのファイルがある番 |
| `agent_approvals` | 30 日 | なし |
| `bulk_edit_sets`・`bulk_edit_files` | `expires_at`（`git_discard` 7 日、ほか 30 日） | `planned`・`writing` のもの |
| `checkpoint_blobs` | どの行も指さず、置いてから 1 時間 | — |

### 3.4 形の番号と、移し方

手元の形は、アプリが 1 つ前に戻ることを前提に変える（[ADR-0011](../decisions/0011-app-update-and-rollback.md)）。

- **SQLite** は、全部のファイルに 1 行の表 `store_meta`（`format`、`min_reader_format`、`written_by_version`、`created_at`）を持つ。**JSON** は `format` と `min_reader_format` を頭に持つ。**追記の記録**は最初の 1 件に持つ。
- 列や項目を足すだけなら、`format` だけを上げる。古いアプリは、知らない列を無視し、書く時に残す。
- 意味を変えるなら 2 回に分ける。N のバージョンで新しい形を読めるようにし、N+1 で書き始めて `min_reader_format` を上げる。

| 開いた時 | すること |
| --- | --- |
| `format` が今と同じ | そのまま使う |
| `format` が古い | 写しを `<名前>.pre-<format>` に作ってから、1 つの取引で移す。写しは「良い」の印の 7 日後に消す |
| `format` が新しく、`min_reader_format` は今以下 | 使う。知らない列を消さない |
| `min_reader_format` が今より新しい | 読み取り専用で開く。書く物は `<名前>.v<今の format>` に新しく作る。前のものを消さない |
| 読めない・検査に落ちた | `<名前>.bad-<時刻>` に変え、3.2 節の「壊れた時」に従う。`.bad` は 30 日で消す。`recovery/` のものは消さない |

- SQLite は、開く時に `PRAGMA quick_check` を行う。`trust.sqlite` と `app.sqlite` は小さいので毎回、`workspace.sqlite` は前の終わり方が正常でなかった時だけにする。
- 大きいもの（`blobs/`）は移さない。行に形を持ち、古い形も読み続ける。

## 4. サーバーの規約

### 4.1 見える範囲

- **テナントの列も RLS も使わない。** レジストリは 1 つの公開の一覧で、拡張はだれでも読めるからである。
- 公開者の範囲は、`registry-api` が `publisher_members` で判定する。問い合わせの入口は、`publisher_id` を必ず渡す型だけにする。
- DB の役割は 4 つに分ける：公開者の画面、運営の画面、照らし合わせ（読むだけ）、移行。運営の表を、公開者の画面の役割からは読めなくする。
- お金の列はない。S1 は有料の拡張を扱わない。

### 4.2 ID、時刻、名前

| 項目 | 決まり |
| --- | --- |
| ID | UUIDv7。Aurora は `uuid`、手元は `TEXT`。拡張は、手元と目録では `<公開者>.<拡張>` で指す |
| ハッシュ | SHA-256 を 32 バイトで持つ（`bytea`・`BLOB`）。列の名前は `<何の>_sha256` |
| 時刻 | Aurora は `timestamptz`、手元は UTC のミリ秒の `INTEGER`。列の名前は `_at`。期間の始まりは `_from`、終わりは `_until` |
| 順番 | 時刻で決めない。手元は `seq`・`version`・`generation`、目録は番号で決める |
| 真偽 | Aurora は `boolean`、手元は 0・1 |
| 決まった値 | `text` と `CHECK`。知らない値を読んだら「止まる側」に倒す |
| 人の承認 | `passkey_assertions` の 1 つの形。ほかの表は `assertion_id` で指す |
| ファイルの場所 | 手元の表では `WorkspaceUri` か、根からのパス。OS の絶対パスは信頼の記録と `spawn_log` だけ |

### 4.3 消し方

- 公開の証拠、承認、署名の依頼、`operator_audit` は消さない。後から「だれが、何を見て、通したか」を言うためである。
- 名前は、消した後も行を残して空けない。
- 個人のデータは `accounts.email`、`reports.contact`、パスキーの公開鍵だけ。消す求めへの応え方と期間は法務の確認待ち（L1・L3）。
- 外部キーは `ON DELETE RESTRICT`。手元だけは、信頼の取り消しのように「一緒に消える」ことが安全な所で `CASCADE` を使う。

### 4.4 量（S1）

| 表・置き場 | 増え方 | 1 年の後 |
| --- | --- | --- |
| `extension_versions` | 月 400 行 | 約 5,000 行 |
| `scan_results` | 月 約 1.5 万行 | 約 18 万行 |
| `passkey_assertions` | 月 約 400 行 | 約 5,000 行 |
| `metadata_publications` | 日 約 100〜150 行 | 約 5 万行 |
| `extension_download_counts` | 日 約 1,000 行 | 約 40 万行 |
| `events`（S3） | 日 60 万件・約 180 MB | 90 日で約 16 GB（圧縮の前） |
| `update_result_events`（S3） | 月 約 6 万件 | 90 日で約 18 万件 |

Aurora は全部で 1 GB に届かない（見込み）。分けるのは、期限で消す `scan_results` だけにする。

## 5. 全体の ER 図

関係の線だけを示す。列は領域のファイルにある。

サーバー：

```mermaid
erDiagram
    publishers ||--|{ publisher_members : "members"
    accounts ||--o{ publisher_members : "belongs"
    publishers ||--o{ trusted_ci_bindings : "trusts"
    publishers ||--o{ publisher_stops : "stopped by"
    publishers ||--o{ extensions : "owns"
    extensions ||--o{ extension_versions : "versions"
    extension_versions ||--|| publication_evidence : "evidence"
    extension_versions ||--o{ scan_results : "scans"
    extension_versions ||--o{ extension_version_grammars : "grammars"
    extension_versions ||--o{ reviews : "reviews"
    extensions |o--o{ control_entries : "stops"
    reviews ||--o{ approvals : "approvals"
    control_entries ||--|{ approvals : "approvals"
    app_releases ||--o{ app_rollout_events : "stages"
    app_rollout_events ||--|{ approvals : "approvals"
    passkey_assertions ||--o| approvals : "proves"
    passkey_assertions ||--o| publication_evidence : "proves"
```

手元：

```mermaid
erDiagram
    trust_records ||--o{ exec_setting_approvals : "allows"
    trust_records ||--o{ git_config_approvals : "allows"
    trust_records ||--o{ extension_file_grants : "scopes"
    installed_extensions ||--|| extension_grants : "consented"
    installed_extensions ||--o{ extension_health : "health"
    installed_extensions ||--o{ extension_values : "state"
    provider_configs ||--o{ agent_turns : "used by"
    agent_conversations ||--o{ agent_turns : "turns"
    agent_turns ||--o{ turn_files : "files"
    turn_files }o--o{ checkpoint_blobs : "contents"
    bulk_edit_sets ||--o{ bulk_edit_files : "files"
    bulk_edit_files }o--o{ checkpoint_blobs : "contents"
```

別のファイルの間の線（`provider_configs` と `agent_turns` など）には外部キーがない。指す先がなければ「なし」と示し、誤りにしない。

## 6. 主な道筋

### 6.1 打鍵から、復元の記録、保存まで

```mermaid
sequenceDiagram
    participant E as main 編集スレッド
    participant L as main 復元スレッド
    participant D as recovery
    participant W as workspace-host
    participant F as 利用者のファイル

    E->>E: Transaction を当てる
    E--)L: txn（待たない）
    L->>D: log に追記（1 秒の中）
    L->>D: 装置まで流す（5 秒の中）
    E--)L: saving（これから書く中身のハッシュ）
    E->>W: 保存（op_id、バージョン、指紋）
    W->>F: 指紋を確かめて置き換える
    W-->>E: 新しい指紋
    E--)L: saved
    L->>D: saved を追記。後の編集がなければ、記録を消す
```

`renderer`、`workspace-host`、`main` のどれがどこで止まっても、`log` か新しいファイルのどちらかに本文がある。

### 6.2 AI の編集と、戻し

```mermaid
sequenceDiagram
    participant A as agent-host
    participant W as workspace-host
    participant B as blobs
    participant S as workspace.sqlite
    participant F as 利用者のファイル

    A->>W: 書き換えの頼み
    W->>B: 前と後の中身を置いて流す
    W->>S: turn_files の行（written_at なし）
    W->>F: safe-save で書く
    W->>S: written_at
    Note over W,F: 戻す時
    W->>F: 今のハッシュが後と同じか
    alt 同じ
        W->>F: 前の中身を書く
        W->>S: Reverted
    else 違う
        W->>S: Conflicted。比べる画面へ
    end
```

中身を置けなければ、書き換えない（[ADR-0058](../decisions/0058-checkpoint-store-and-revert.md)）。言語サーバーの書き換え、置き換え、Git で捨てる操作も、`bulk_edit_files` で同じ順に進む。

### 6.3 拡張の公開から、端末まで

```mermaid
sequenceDiagram
    participant P as 公開者の CI
    participant R as registry-api
    participant DB as Aurora
    participant C as registry-scan
    participant S as metadata-signer
    participant T as 端末の main

    P->>R: OIDC とバンドルの SHA-256
    R->>DB: publish_credentials（15 分・1 回）
    P->>R: バンドル
    R->>DB: extension_versions、publication_evidence、outbox
    R->>C: 検査の依頼
    C-->>R: 署名した結果、文法の WASM のハッシュ
    R->>DB: scan_results、extension_version_grammars
    R->>S: 署名の依頼と証拠
    S->>S: 自分の写しで証拠を確かめる
    S-->>R: 目録の番号
    R->>DB: Published
    T->>T: 目録を確かめ、24 時間を待つ
```

`metadata-signer` は、`prod` の DB を見ない。`trusted_credentials` と `signed_bundle_index` だけで決める。

### 6.4 アプリの切り替えと、戻し

```mermaid
flowchart TB
    U["updater<br/>versions/ に置く"] --> SG["staged.json<br/>updater だけが書く"]
    SG --> L{"launcher<br/>避けた番号か"}
    L -->|"避けた番号"| CUR["今の番号を起動"]
    L -->|"使える"| SL["slots.json を置き換え<br/>launcher だけが書く"]
    SL --> AT["attempts.log に始まり"]
    CUR --> AT
    AT --> M["main が起動"]
    M -->|"60 秒の中に条件を満たす"| G["good/ に印<br/>main だけが書く"]
    M -->|"印の前に落ちた"| L2{"launcher<br/>DT-UPD-001"}
    L2 -->|"もう 1 度"| AT
    L2 -->|"戻す"| RB["previous に替え<br/>avoided に足す"]
    RB --> AT
```

### 6.5 止める一覧

```mermaid
flowchart LR
    O["運営の人<br/>パスキー"] --> CE["control_entries<br/>approvals"]
    CE --> S["metadata-signer<br/>人数を数え直す"]
    S --> MP["metadata_publications<br/>番号"]
    MP --> CDN["CDN"]
    CDN --> T["端末の main<br/>tuf/ext-repo に置く"]
    T --> IE["installed_extensions<br/>block_state"]
    IE --> W["全部の workspace-host<br/>1 分の中に止める"]
```

`main` が 1 つの行を書き、全部の窓へ知らせる。窓ごとに別の判定をしない。

## 7. 横断の不変条件

| # | 不変条件 | 守る場所 | 確かめ方 |
| --- | --- | --- | --- |
| I1 | 手元の 1 つのファイルを書くプロセスは 1 つだけ | 3.2 節の表。OS のロック | 開いたプロセスの記録と表の突き合わせ（ADR-0034） |
| I2 | 未保存の本文は、`recovery/` か利用者のファイルのどちらかにある | 復元のスレッド、`safe-save` | 異常終了の注入（PROP-DUR） |
| I3 | 控えの行があるなら、その中身がある。ないなら書き換えない | 書く順（中身、行、ファイル） | 任意の点で止める試験 |
| I4 | 確認待ちの番の控えは、期限でも上限でも消えない | 掃除の条件、`pending` | 掃除の後の突き合わせ |
| I5 | 信頼の記録が壊れても、許す側に倒れない | `trust.sqlite` を空で始める | 壊した見本 |
| I6 | 1 つ前のアプリが、今の手元の全部を読める | `min_reader_format` | PROP-UPD-003 |
| I7 | `(拡張, バージョン)` に結ぶバンドルのハッシュは変わらない | トリガー、`signed_bundle_index` | 1 時間ごとの照らし合わせ |
| I8 | 目録に載るバージョンには、証拠と、署名の付いた検査の結果がある | `metadata-signer` | 同上（PROP-REG-001） |
| I9 | 2 人の承認は、違う 2 人が、同じ中身のハッシュに答えたもの | `approvals` の一意、署名の側の数え直し | 同じ人の 2 回、中身の差し替えで署名 0 |
| I10 | 人の応答は 1 回だけ使える | `challenge_nonce`・`assertion_id` の一意 | 使い回しの試験 |
| I11 | 更新の結果と CDN の記録から、端末を見分けられない | 列がない、受け口の型の検査 | 一覧にない列で落ちる試験 |
| I12 | 避けた番号のアプリは起動しない | `slots.json` を `launcher` だけが書く | PROP-UPD-001・002 |
| I13 | 手元の SQLite とログに、秘密の値がない | `secret-broker`、列がない | 目印の秘密を入れ、`<DATA>` の全部を探す |

## 8. この工程で決めたこと

| # | 決めたこと | 理由 |
| --- | --- | --- |
| V1 | 手元の書く者を、機械で 1 つの置き場は `main`、ワークスペースの置き場はその `workspace-host` に分けた（[ADR-0034](../decisions/0034-local-stores-one-writer-per-file.md)） | 窓が 10 あると、`workspace-host` も 10 ある |
| V2 | `git_discard` は `bulk_edit_sets` の `kind` の 1 つ。控えの種類ではない | 期限と戻し方が、ほかのまとまりと同じ形で書ける |
| V3 | パスキーの応答は `passkey_assertions` に揃え、承認した人は `approvals` に置いた | 6 つの表が別の形を持つと、確かめるコードも 6 つになる |
| V4 | 署名の側が、公開鍵と CI の組の写しを持つ（[ADR-0067](../decisions/0067-signer-held-credentials-for-evidence.md)） | `prod` の DB を信じると、`registry-api` を破った者が鍵を足せる |
| V5 | `slots.json` は `launcher` だけが書く（[ADR-0073](../decisions/0073-single-writer-for-slot-switching.md)） | `updater` の書き込みが、戻しを消しうる |
| V6 | `update_results` は `telemetry` の S3 に置く。端末の ID はない | `telemetry` は `prod` と経路を持たない（ADR-0084） |
| V7 | 文法の WASM のハッシュと道具の番号は、子の表 `extension_version_grammars` に置く | 1 つのバージョンに文法が複数ある |
| V8 | `exec_setting_approvals` は、値でなくハッシュを持つ | 値は環境変数を含み、秘密が入りうる。`git_config_approvals` とも揃う |
| V9 | `checkpoint_blobs` は参照の数の列を持たない | 落ちた時に、行と数が食い違う |
| V10 | AI の会話の置き場 `agent_conversations`・`agent_messages` を足した | 「会話は 30 日」と決めたが、表がなかった |
| V11 | `accounts`・`account_passkeys`・`publish_credentials`・`operators` を足した | `account_id` を指す表はあるが、指す先がなかった |

## 9. 持ち越し

- `signing-prod` の DB の種類。量は小さい。要るのは、強い一意の制約と、大阪から読める写し（[infrastructure.md](infrastructure.md) の実装の前に決める）。
- 公開者の画面のログインのセッションの形。公開と資格の変更は毎回パスキーを求めるので、セッションだけでは公開できない。
- `reports.contact` の 90 日、拒んだバンドルの 30 日、CDN の目録の要求の元の行の 7 日は、この工程の案である。L1・L3・L8 の後に見直す。
- S2（拡張 5,000）での `extension_download_counts` の分け方と、検索の索引。
- macOS の `fullfsync` での 1 回の取引の時間は**未検証**。AI の番と控えの書き込みに効く。基準の機械で測る（E1）。

## 10. 領域の文書・ADR との食い違い

直したもの（名前と、置き場の明らかな誤り）は [design-log.md](design-log.md) に書いた。人の判断に回した次の 3 つは、2026-12-23 に決まった。

| 場所 | 食い違い | 決まった形 |
| --- | --- | --- |
| ADR-0080・0070 と ADR-0084 | 沈黙の計算と自動の停止には、`prod` の取得の数、`telemetry` の更新の結果、`signing-prod` の「0 にするだけ」の 3 つが要る。しかし `telemetry` と `prod` に経路がない | `watch` に集めて判定する（DOC-061。ADR-0084） |
| [extension-registry.md](extension-registry.md) 4.9 節と ADR-0080 | 導入の数は「同じネットワークからの繰り返しを 1 に数える」とあるが、CDN の記録に IP アドレスを書かない | 除かずに数え、「取得の数」と呼ぶ（DOC-062） |
| [workspace-and-files.md](workspace-and-files.md) 4.2 節と [workbench-and-settings.md](workbench-and-settings.md) の DT-WB-003 | `workspace-host` の起動し直しの待ちが、0・1・4 秒と 0.5・1・2・4 秒で違う | DT-WB-003 を正本にし、0.5・1・2・4 秒に揃えた（DOC-063） |
