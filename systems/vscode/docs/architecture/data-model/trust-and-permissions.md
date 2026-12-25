# Data model: 信頼と許可

フォルダーの信頼、設定の実行ファイルの許可、Git の設定の許可、拡張の権限への同意、OS の鍵の保管の名前、子プロセスの起動記録。振る舞いは [security-and-workspace-trust.md](../security-and-workspace-trust.md) と [git.md](../git.md)、方針は [ADR-0074](../../decisions/0074-trust-record-identity-and-revocation.md)・[ADR-0024](../../decisions/0024-settings-layers-and-safety-classes.md)・[ADR-0056](../../decisions/0056-credential-relay-and-repository-config-guard.md)・[ADR-0076](../../decisions/0076-secret-broker-and-os-key-store.md)。

- 1〜5 の表は `state/trust.sqlite` にある。書くのも読むのも `main` だけである。`workspace-host` は、`main` から現在の値を受け取る（[ADR-0034](../../decisions/0034-local-stores-one-writer-per-file.md)）。
- 1 つの許可を 1 つのトランザクションで書き、装置まで流してから適用する。取り消しは、先に実行側を止め、次に書く。
- ファイルが壊れたら、`trust.sqlite.bad-<時刻>` に名前を変え、空で始める。結果は「すべてが制限、すべての許しなし」で、許す側に倒れない。

## 1. ER 図

```mermaid
erDiagram
    trust_records ||--o{ exec_setting_approvals : "allows values"
    trust_records ||--o{ git_config_approvals : "allows filters"
    extension_grants ||--o{ extension_file_grants : "same extension"

    trust_records {
        text trust_id PK
        text real_path
        text folder_id
        text decision
    }
    exec_setting_approvals {
        text trust_id PK
        text setting_name PK
        blob value_sha256 PK
    }
    git_config_approvals {
        text trust_id PK
        text config_name PK
        blob value_sha256 PK
    }
    extension_grants {
        text extension_id PK
        text permissions_json
        text granted_version
    }
    extension_file_grants {
        text extension_id PK
        text trust_id PK
        text relative_path PK
    }
```

`extension_file_grants` は `trust_records` にも結ばれる。図では線を省いた。

## 2. `trust.sqlite` の表

### 2.1 `trust_records`

最大 5,000 件。超えたら、`last_used_at` が 1 年より古い行から消す。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `trust_id` | `TEXT` | NOT NULL | 主キー。UUIDv7 |
| `host_id` | `TEXT` | NOT NULL | S1 は `local` だけ |
| `real_path` | `TEXT` | NOT NULL | リンクを解いた後のパス。`(host_id, real_path)` で一意 |
| `volume_id`・`folder_id` | `TEXT` | NOT NULL | macOS はボリュームの UUID と inode、Windows はボリュームの番号とファイルの ID |
| `include_children` | `INTEGER` | NOT NULL | 0・1 |
| `decision` | `TEXT` | NOT NULL | `CHECK (trusted・restricted)` |
| `decided_at`・`last_used_at` | `INTEGER` | NOT NULL | UTC のミリ秒 |

- ID が安定しない場所は行を作らない。その起動の間だけ、`main` のメモリに持つ。
- 「最も近い記録」は、パスの部品に分けて上へたどり、1 段ずつ一意索引を引く。文字列の先頭の一致で探さない。
- 行を消すと、下の 2 つの許可も消える（外部キーの `ON DELETE CASCADE`）。`decision` を `restricted` に変えた時も、同じトランザクションで消す。

### 2.2 `exec_setting_approvals`

設定の `exec` の印の項目の、値ごとの許可。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `trust_id`・`setting_name`・`value_sha256` | | NOT NULL | 主キー |
| `approved_at` | `INTEGER` | NOT NULL | |

- 値そのものは持たない。`exec` の項目は環境変数を含み、シークレットが入りうるからである（REQ-SEC-006）。画面に出す値は、現在の設定のファイルから読む。
- 値が変わればハッシュが合わず、たずね直しになる。

### 2.3 `git_config_approvals`

DT-GIT-001 の 6 行目の許可。列は `exec_setting_approvals` と同じ形で、`setting_name` の代わりに `config_name`（`filter.<driver>.clean` など）を持つ。

### 2.4 `extension_grants`

拡張の権限への同意。拡張 1 つに 1 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `extension_id` | `TEXT` | NOT NULL | 主キー。`<公開者>.<拡張>` |
| `permissions_json` | `TEXT` | NOT NULL | 同意した権限の、並びを揃えた一覧 |
| `granted_version` | `TEXT` | NOT NULL | 同意した時のバージョン |
| `granted_at` | `INTEGER` | NOT NULL | |
| `declined_version` | `TEXT` | NULL | 増えた権限を拒否したバージョン。より新しいものが出るまでたずねない |

- 動かしてよい条件は「そのバージョンの権限が、同意した一覧に含まれる」。バージョンの一致では見ない。権限が増えない更新でたずね直さないためである。
- 拡張を消したら、この行と `extension_file_grants` をすぐ消す。

### 2.5 `extension_file_grants`

DT-EXT-001 の 9 行目（実行を決めるファイルへの、最初の 1 回の許可）。`(extension_id, trust_id, relative_path)` が主キーで、`granted_at` を持つ。フォルダーの信頼がなくなれば消える。

## 3. OS の鍵の保管

書くのは `main` の `secret-broker` だけである。

| 名前 | 中身 | 上限 | 消す時 |
| --- | --- | --- | --- |
| `provider/<設定の ID>` | AI の提供者の鍵 | 16 KB | 提供者の設定を消した時 |
| `extension/<公開者>.<拡張>/<名前>` | 拡張のシークレット | 1 つ 16 KB、拡張ごと 50 個 | 拡張を消した時、すぐ |

- macOS は Keychain。Windows は `secrets/<名前の SHA-256>.bin` で、DPAPI で暗号化した中に、形式の番号、名前、値を入れる。置き換えで書く。
- 値も名前も、SQLite に書かない。拡張を消す時は、先頭の名前で保管側を探す。

## 4. `spawn_log`

`spawn-guard` が起動した子の記録。`workspaces/<WID>/workspace.sqlite` にあり、書くのはその `workspace-host` だけ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `spawn_id` | `TEXT` | NOT NULL | 主キー。UUIDv7 |
| `kind` | `TEXT` | NOT NULL | DT-SEC-003 の種類（`git`・`language-server` など） |
| `resolved_path` | `TEXT` | NOT NULL | 解決した後のプログラムの場所 |
| `rule_row` | `TEXT` | NOT NULL | 許した根拠の表と行 |
| `started_at` | `INTEGER` | NOT NULL | 索引あり |
| `ended_at`・`exit_code` | `INTEGER` | NULL | 終わるまで NULL |

- 引数と環境は持たない。7 日で消す。
- 送らない。パスを含むので、「報告を作る」にも入れない。
