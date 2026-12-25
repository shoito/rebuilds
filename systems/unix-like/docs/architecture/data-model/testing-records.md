# Data model: 試験の記録

試験結果の行（`@@test`）、ランチャーの終了コード、関数ごとの対象の表、「説明のある差」の表、電源断の注入とファジングの失敗の記録を書く。1 回の実行のディレクトリは [observability-and-delivery.md](observability-and-delivery.md) の 3.1 節、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [conformance-and-testing.md](../conformance-and-testing.md) の 5〜10 節。決定は [ADR-0010](../../decisions/0010-verification-strategy.md)、[ADR-0160](../../decisions/0160-conformance-suites-and-target-table.md)、[ADR-0161](../../decisions/0161-differential-testing-and-explained-diffs.md)、[ADR-0162](../../decisions/0162-power-failure-injection-model-and-oracle.md)、[ADR-0163](../../decisions/0163-test-result-protocol-and-exit-codes.md)、[ADR-0164](../../decisions/0164-syscall-fuzzing-harness-and-oracles.md)。
- 対象の表と説明のある差の表の行の正本は開発リポジトリ（対象の表は `conformance/targets.toml`）。行の追加と承認は QA で、エージェントは草案だけを書く。

## 1. ER 図

```mermaid
erDiagram
    run_dir ||--o{ result_line : "results.jsonl"
    result_line }o--o| test_case : "case id (nullable for begin, end, exit)"
    test_case }o--o{ requirement : "REQ or PROP id in name"
    conformance_target ||--o{ test_case : "own tests"
    conformance_target ||--o{ external_test : "suite tests"
    explained_diff ||--o{ test_case : "matches test pattern"
    syscall_row ||--o| explained_diff : "note links (nullable)"
    run_dir ||--o| failure_record : "power failure or fuzz (nullable)"

    result_line {
        int v
        text ev
        text id
        text st
        int ms
    }
    test_case {
        text id PK
    }
    requirement {
        text id PK
    }
    conformance_target {
        text function PK
        text status
        text reason
        text approval
    }
    external_test {
        text name PK
    }
    explained_diff {
        text id PK
        text test_pattern
        text approval
        date review_by
    }
    failure_record {
        text kind
        u64 seed
    }
    run_dir {
        text path PK
        int exit_code
    }
    syscall_row {
        u16 nr PK
    }
```

## 2. 表

### 2.1 `@@test` の行

ゲストがコンソールに書く `@@test ` で始まる 1 行の JSON。1 行は 4096 バイト以下で、1 回の `write` で書く（ほかの書き込みと混ざらない）。ランチャーが抜き出して `results.jsonl` にする。形を変えたら `v` を上げ、リリースの MINOR を上げる（ADR-0151）。定義元：[conformance-and-testing.md](../conformance-and-testing.md) の 9・10.1 節、ADR-0163。

| `ev` | 書き込み元 | 項目 | 例 |
| --- | --- | --- | --- |
| `begin` | 試験の実行ツール | `suite`、`seed` | `{"v":1,"ev":"begin","suite":"vm-syscall","seed":12345}` |
| `case` | 同上 | `id`、`st`（`pass`・`fail`・`skip`）、`ms`、`fail` なら `why`（期待と実際の 1 行） | `{"v":1,"ev":"case","id":"REQ-FS-003.rename_replaces_target","st":"pass","ms":12}` |
| `metric` | `stress` | `t`（秒）、`free_pages`、`procs`、`zombies` | `{"v":1,"ev":"metric","t":3600,"free_pages":101234,"procs":37,"zombies":0}` |
| `end` | 試験の実行ツール | `pass`、`fail`、`skip` | `{"v":1,"ev":"end","pass":812,"fail":0,"skip":4}` |
| `exit` | init（試験の方式） | `status` | `{"v":1,"ev":"exit","status":0}` |

制約：

- どの行も `v` と `ev` を持つ。
- 試験の ID は、対応する要件の ID（`REQ-…`・`PROP-…`）を含む（ルートの AGENTS.md）。
- カナリア値（ファジングのカーネルのメモリの漏れの検出）を行に出さない。
- JSON として読めない行は捨てて記録する。`exit` がなければ終了コード 3。

### 2.2 ランチャーの終了コード

[conformance-and-testing.md](../conformance-and-testing.md) の 10.2 節の表を正とする（PROP-CONF-001）。

| 符号 | 終わり方 |
| --- | --- |
| 0 | 合格（`exit` の `status` 0 かつ `end` の `fail` 0）、または試験の方式でない電源の切断 |
| 1 | 失敗（`status` ≠ 0、または `fail` ≥ 1） |
| 2 | VM を起動できない（ADR-0012） |
| 3 | 試験の形なのに `exit` の行がないまま電源が切れた |
| 4 | パニックマーカー（`=== crash begin`）を見た |
| 124 | 時間の上限（ADR-0012） |

試験の形かどうかは、起動引数に `test=` があるかで決める。

### 2.3 関数ごとの対象の表

POSIX の対象のまとまりを関数ごとに分けた表。正本は開発リポジトリの `conformance/targets.toml`。定義元：[conformance-and-testing.md](../conformance-and-testing.md) の 5.2 節、ADR-0160。キーの名前は**案**。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `function` | 文字列 | `rename` など（鍵） |
| `posix_section` | 文字列 | XSH のページと、確認する文の要約 |
| `own_tests` | 文字列の並び | 自前の試験の ID |
| `external_tests` | 文字列の並び | Open POSIX Test Suite の試験の名前 |
| `status` | 列挙 | `対象`・`一部`・`S2`・`対象外` |
| `reason` | 文字列 | `一部`・`対象外` のとき必須 |
| `approval` | 文字列 | QA の名前と日付 |

### 2.4 「説明のある差」の表

Linux との差分テストで、差として認めた行。表にない差は試験の失敗（PROP-CONF-003）。POSIX が Linux の側を求めているなら、表に追加せずに直す。置き場所のファイル名は未定（開発リポジトリ）。定義元：[conformance-and-testing.md](../conformance-and-testing.md) の 6.3 節、ADR-0161。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `id` | 文字列 | `DIFF-NNN`（鍵） |
| `test_pattern` | 文字列 | 当てはまる試験の ID の型（`REQ-USER-*.uname_*` など） |
| `field` | 文字列 | 差の出る項目（戻り値、`errno`、出力の行の名前、コピーの項目） |
| `linux` | 文字列 | Linux の値 |
| `ours` | 文字列 | 本システムの値 |
| `posix_basis` | 文字列 | ページと、規格の言い方（「決めない」「実装が決める」「本システム側を求める」） |
| `approval` | 文字列 | QA の名前と日付 |
| `review_by` | 日付 | 1 年以内 |

最初の候補は DIFF-001〜004（`uname`、`mount`、`/proc`、`st_dev`）。`syscall_table` の行の `note` は、この表の `id` を指す。

### 2.5 失敗の記録

| 種類 | 記録する項目 | 定義元 |
| --- | --- | --- |
| 電源断の注入 | シード、縮めた操作の列（proptest の縮小）、切った点（記録の何番目の書き込みか、512 バイトで切ったか、2 回目の電源断か） | [conformance-and-testing.md](../conformance-and-testing.md) の 7.3 節、ADR-0162 |
| システムコールのファジング | シード、最後の 1000 回の呼び出しの列、判定のどれに当たったか（パニック・漏れ・表にない `errno`・無応答）。漏れは見つけたバッファだけを出す | 8.1 節、ADR-0164 |
| 入力の解析のファジング | 見つけた入力（回帰の試験の集合に追加する） | 8.2 節 |

電源断の注入のイメージの大きさは 16 MiB（4096 ブロック、ジャーナル 256 ブロック、inode 1024 個）。この大きさとジャーナルのトランザクションの上限の関係は [journal.md](journal.md) の 2 節。
