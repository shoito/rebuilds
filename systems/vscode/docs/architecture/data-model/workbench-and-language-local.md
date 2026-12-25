# Data model: ローカルの画面・設定・補完

設定、キー、ウィンドウと画面の状態、最近の一覧、組織の設定のコピー、補完の履歴。振る舞いは [workbench-and-settings.md](../workbench-and-settings.md)・[rendering-and-input.md](../rendering-and-input.md)・[terminal.md](../terminal.md)・[language-features.md](../language-features.md)、方針は [ADR-0024](../../decisions/0024-settings-layers-and-safety-classes.md)・[ADR-0025](../../decisions/0025-window-per-workspace-and-ui-state.md)・[ADR-0026](../../decisions/0026-organization-policy-via-os-management.md)。

- 書くのは `main` だけ（設定と画面の専用スレッド）。`settings.json` と `keys.json` は、利用者も好きなツールで書ける。
- どれも JSON で、置き換えで書く。装置まで流すのは設定だけにする。画面の状態は、失っても並びが前に戻るだけである。

## 1. ER 図

箱はファイルか、ファイル内の一覧を表す。

```mermaid
erDiagram
    windows_json ||--o{ window_entry : "lists"
    window_entry }o--|| ui_json : "opens workspace"
    ui_json ||--o{ ui_tab : "tabs"
    ui_json ||--o{ ui_terminal : "terminals"
    settings_json ||--o| settings_last_good : "last readable copy"

    windows_json {
        int format
    }
    window_entry {
        text wid FK
        text bounds
    }
    ui_json {
        text wid PK
        int format
        json layout_tree
    }
    ui_tab {
        text uri PK
        int cursor
        text encoding_override
        text language_override
    }
    ui_terminal {
        int seq PK
        text shell_kind
        text start_folder
    }
    settings_json {
        text key PK
        json value
    }
    settings_last_good {
        text key PK
        json value
    }
```

## 2. 利用者のファイル

| ファイル | 中身 | 上限 | 壊れた時 |
| --- | --- | --- | --- |
| `settings.json` | 設定。知らない項目は残す。`formatter_choice`（言語 → サーバーの ID）もここの項目 | 1 MB、深さ 20 | 書き換えない。`settings.last-good.json` の値で動き、場所を示す |
| `keys.json` | `key`、`command`、`when`、`args` の一覧 | 1 MB | 同上。既定のキーで動く |
| `settings.last-good.json` | 最後に読めた `settings.json` のコピー | 1 MB | 既定値で動く |

- `settings.json` と `keys.json` は**形式の番号を持たない**。利用者が手で書くファイルだからである。項目名を変える時は、古い名前も読み続ける。
- エディタの画面から変える時も、利用者が書いた並びと注釈を残し、変える所だけを書き換える。書く前に、読んだ時から変わっていないかを確認する。
- 時間では消さない。

## 3. 画面の状態

### 3.1 `state/windows.json`

`format`、ウィンドウの一覧（`wid`、位置と大きさ、画面の番号、前に出ている順）。最大 10 ウィンドウ。

### 3.2 `workspaces/<WID>/ui.json`

`<WID>` は、フォルダーの ID とパスから作るハッシュ。フォルダーを移すと別の `<WID>` になり、画面の状態は引き継がない。

| 項目 | 説明 |
| --- | --- |
| `format`・`min_reader_format` | 形式の番号 |
| `folder_path`・`last_opened_at` | どのフォルダーか。最後に開いた日（1 年の掃除に使う） |
| `layout_tree` | 区画のツリーと、欄の幅 |
| `tabs` | `WorkspaceUri`、カーソル、巻き位置、折りたたみ、折り返し |
| `document_overrides` | 利用者が選んだ文字コードと言語（`WorkspaceUri` ごと） |
| `terminals` | シェルの種類、始まりのフォルダー、タブの名前。画面の中身と履歴は書かない |

- 変わってから 1 秒後にまとめて書く。壊れたら `ui.json.bad` に名前を変え、空の並びで開く。
- `last_opened_at` だけは、ウィンドウを開いた時に必ず書く。

### 3.3 そのほか

| ファイル | 中身 | 上限 | 消す時 |
| --- | --- | --- | --- |
| `state/recent.json` | 最近のフォルダーとコマンド | 50 と 50 | 古い順。利用者がすべて消せる |
| `state/policy-cache.json` | 最後に読めた組織の値と時刻 | 1 MB | OS の場所を読めて、組織の設定がなくなった時。壊れたら [ADR-0026](../../decisions/0026-organization-policy-via-os-management.md) の「読めない」側に倒す |

## 4. `completion_history`

`state/app.sqlite` にある。`(language_id, typed_prefix, label)` が主キー。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `language_id` | `TEXT` | NOT NULL | |
| `typed_prefix` | `TEXT` | NOT NULL | 打ちかけの先頭 3 文字まで |
| `label` | `TEXT` | NOT NULL | 選んだ候補の名前 |
| `use_count` | `INTEGER` | NOT NULL | |
| `last_used_at` | `INTEGER` | NOT NULL | 索引あり |

- 1,000 行まで。超えたら、最後に使った時刻が古い順に消す。
- 候補の名前はソースの識別子なので、送らない。制限されたフォルダーでは書かない。
- 補完の順位は、メモリのコピーから作る。キー入力の経路で SQLite を読まない。
