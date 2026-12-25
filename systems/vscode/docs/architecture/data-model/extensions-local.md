# Data model: ローカルの拡張と言語サーバー

入れた拡張、落ちた回数、拡張の状態、機械語、言語サーバー、レジストリのマニフェストのコピー。振る舞いは [extension-host-and-api.md](../extension-host-and-api.md)・[extension-registry.md](../extension-registry.md) の 4.6 節・[language-features.md](../language-features.md)、方針は [ADR-0006](../../decisions/0006-extension-isolation-permissions-and-api.md)・[ADR-0034](../../decisions/0034-local-stores-one-writer-per-file.md)・[ADR-0042](../../decisions/0042-extension-crash-attribution-and-quarantine.md)・[ADR-0045](../../decisions/0045-language-server-declaration-and-lifecycle.md)・[ADR-0066](../../decisions/0066-client-evaluated-extension-rollout.md)。

- 2 節の表は `state/app.sqlite` にあり、書くのは `main` だけである。
- バンドルなどの大きなファイルは、`main` に依頼された 1 つの `workspace-host` が取って置き、行は `main` が書く。
- 入れている拡張の一覧は、どこにも送らない（REQ-REG-005）。

## 1. ER 図

```mermaid
erDiagram
    installed_extensions ||--o{ extension_health : "crash counts"
    installed_extensions ||--o{ extension_values : "state files"
    installed_extensions ||--o{ language_server_installs : "declares"
    installed_extensions ||--o{ module_cache : "compiled from"

    installed_extensions {
        text extension_id PK
        text version
        blob bundle_sha256
        text source
        integer removed_at
    }
    extension_health {
        text extension_id PK
        text version PK
        text state
        integer suspected_until
    }
    extension_values {
        text key PK
        blob value
    }
    language_server_installs {
        text extension_id PK
        text server_id PK
        blob artifact_sha256
    }
    module_cache {
        blob component_sha256 PK
        text wasmtime_version PK
        text cpu PK
    }
```

`extension_values` は拡張ごとの別のファイルにあり、線は論理参照である。

## 2. `app.sqlite` の表

### 2.1 `installed_extensions`

S1 は 50 行まで（消した拡張の行を除く）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `extension_id` | `TEXT` | NOT NULL | 主キー |
| `version` | `TEXT` | NOT NULL | 今使うバージョン |
| `kind` | `TEXT` | NOT NULL | `data`・`wasm`・`js` |
| `bundle_sha256` | `BLOB` | NOT NULL | バンドルのハッシュ |
| `source` | `TEXT` | NOT NULL | `registry`・`file`・`dev` |
| `installed_at` | `INTEGER` | NOT NULL | |
| `enabled`・`auto_update` | `INTEGER` | NOT NULL | 0・1 |
| `block_state` | `TEXT` | NULL | `control`（ブロックリスト）・`policy`（組織）。理由コードは `block_reason` |
| `block_reason` | `TEXT` | NULL | |
| `next_version`・`next_bundle_sha256` | | NULL | 置いてある次のバージョン。`Idle` の時に、現在のマニフェストでもう一度確認してから替える |
| `removed_at` | `INTEGER` | NULL | 消した時刻。30 日後に、状態ファイルとこの行を消す |

- バンドルは `extensions/<ID>/<version>/` に開いて置く。レジストリが組み立てた文法の WASM は、その下の `grammars/<言語>.wasm` に置く。
- **順**：取る → ハッシュを確認する → 別の名前で開いて流す → 名前を変える → 行を書く。行がない場所は、次の起動で `main` が消す。
- ファイルが壊れて `app.sqlite` を作り直す時は、`extensions/` の中を見て行を作り直す。権限への同意は別のファイル（`trust.sqlite`）にあるので、残る。

### 2.2 `extension_health`

`(extension_id, version)` が主キー。落ちた回数は、マシンごと・バージョンごとに数える（DT-EXT-003）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `state` | `TEXT` | NOT NULL | 保存するのは `normal`・`suspected`・`isolated`・`stopped` だけ。`Activating` などの短い状態はメモリ |
| `crash_times_json` | `TEXT` | NOT NULL | 最新の 3 つ。10 分に 3 回の判定に使う |
| `reason_code` | `TEXT` | NULL | |
| `suspected_until` | `INTEGER` | NULL | 24 時間後 |

`Blocked` は `installed_extensions.block_state` で持つ。2 か所に書かない。古いバージョンの行は、そのバージョンを消した時に消す。

### 2.3 `language_server_installs`

`(extension_id, server_id)` が主キー。`artifact_sha256`、`install_dir`、`installed_at` を持つ。中身は `language-servers/<artifact_sha256>/` に置き、どの行も指さなくなったら `main` が消す。1 つ 300 MB、開いた後 1 GB まで。

### 2.4 `module_cache`

`(component_sha256, wasmtime_version, cpu)` が主キー。`code_sha256`、`size_bytes`、`last_used_at` を持つ。中身は `module-cache/<component_sha256>-<番号>-<cpu>.cwasm`。

- 読み込む前に `code_sha256` と比べ、違えば捨てて作り直す。
- 現在の Wasmtime の番号でないもの、入れてある拡張のどれも使わないものは、起動後の空いた時間に消す。残るのは入れてある拡張の分だけなので、大きさの上限を別に置かない。

## 3. 拡張の状態

| ファイル | 範囲 | 書き込み元 |
| --- | --- | --- |
| `extension_state/<ID>.sqlite` | 全体の値 | `main` |
| `workspaces/<WID>/extension_state/<ID>.sqlite` | ワークスペースごとの値 | その `workspace-host` |

表は 1 つで、`extension_values(key, value, updated_at)`。

- 上限は、全体の値とそのワークスペースの値の和で 50 MB。`main` は全体の値の大きさを `workspace-host` に通知し、`workspace-host` が書く前に比べる。超えた書き込みは誤りを返し、前の値を残す。
- 1 回の書き込みは 1 つのトランザクションにする。
- 拡張を消してから 30 日で、両方のファイルを消す。閉じているワークスペースの分は、次に開いた時に `workspace-host` が、`main` から受けた一覧にない拡張のファイルを消す。開かれなければ、1 年の掃除で消える。
- 壊れたら `.bad-<時刻>` に名前を変え、空で始めて、利用者に示す。

## 4. レジストリのマニフェストのコピー

`tuf/ext-repo/` にあり、書くのは `main` だけ。ネットワークから取るのは、依頼された 1 つの `workspace-host` である。

| ファイル | 中身 |
| --- | --- |
| `root.json` | 信じている `root`。古い `root` の鍵で確認してから進める |
| `snapshot.json`・`control.json`・`targets.json`・`ext-bin-<xx>.json` | 最後に確認したマニフェスト。区切りは使うものだけ |
| `timestamp.json` | 最後に書く |
| `client.json` | 形式の番号、これまでの最大の署名時刻 `max_signed_at`、段階の区分を作る無作為の値 `rollout_seed` |

- すべてを確認してから、中身、`snapshot`、`timestamp` の順に置き換えで書く。途中で止まれば、`timestamp` が古いままなので、次に取り直す。
- 起動時は、ブロックリストだけは単独で確認して使う。番号の大きい方を取る。途中で止まっても、一度見た「止める」を忘れない。
- `max_signed_at` は、`timestamp` を受ける前に進める。時計を戻しても、期限の切れたマニフェストは生き返らない。
- `rollout_seed` は送らない。`client.json` が壊れたら作り直す。区分が変わるだけで、待ちの 24 時間は変わらない。

## 5. 記録

| 場所 | 上限 | 書き込み元 |
| --- | --- | --- |
| `workspaces/<WID>/logs/ext-<ID>.log` | 拡張ごとに 5 MB | `workspace-host` |
| `workspaces/<WID>/logs/lsp-<server_id>.log` | 7 日・20 MB | `workspace-host` |

どちらも本文とパスを含みうるので、送らない。
