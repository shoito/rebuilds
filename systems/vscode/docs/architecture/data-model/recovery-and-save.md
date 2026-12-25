# Data model: 復元の記録と保存

未保存の編集記録と、保存の途中の印。振る舞いは [durability-and-recovery.md](../durability-and-recovery.md)、本文の形式は [editor-core.md](../editor-core.md)、方針は [ADR-0008](../../decisions/0008-durability-save-and-crash-recovery.md)・[ADR-0035](../../decisions/0035-recovery-log-format-and-base.md)・[ADR-0036](../../decisions/0036-safe-save-replacement-and-recovery.md)・[ADR-0038](../../decisions/0038-restore-order-and-unreadable-logs.md)。

- 保存先は `recovery/`。SQLite を使わない、自前のファイルの形式である。
- 書くのは `main` の専用の 1 スレッドだけ。例外は `inplace-<op_id>/` で、保存を行う `workspace-host` が書く。`op_id` ごとに別のフォルダーなので、書き込み元は 1 つに決まる。
- 文書ごとにフォルダーを分ける。1 つの壊れが、ほかの文書に及ばない。

## 1. ファイルと関係

図は、1 つの文書のフォルダー内のファイルと、読む順の関係を示す。

```mermaid
erDiagram
    recovery_meta ||--|| recovery_base : "current generation"
    recovery_meta ||--|| recovery_log : "current generation"
    recovery_log ||--|{ recovery_log_entry : "append only"
    recovery_meta ||--o{ recovery_inplace : "while saving in place"

    recovery_meta {
        text doc_no PK
        text uri
        int format
        int generation
    }
    recovery_base {
        int generation PK
        bytes sha256
        bytes content
    }
    recovery_log {
        int generation PK
        bytes base_fingerprint
    }
    recovery_log_entry {
        int offset PK
        int kind
        int version
        int crc32c
    }
    recovery_inplace {
        text op_id PK
        bytes before
        bytes after
    }
```

| ファイル | 中身 | 書き方 |
| --- | --- | --- |
| `lock` | 動いているプロセスの番号と起動の ID | 起動時。OS のロックを掛ける |
| `restoring` | 今戻している `doc_no` | 戻す前に書いて流し、終わったら消す |
| `<doc_no>/meta` | 下の 2.1 節 | 置き換え |
| `<doc_no>/base-<世代>` | 先頭（形式の番号、長さ、SHA-256）と、UTF-8 の全文 | 別の名前で書き、流し、名前を変える |
| `<doc_no>/log-<世代>` | 2.2 節 | 追記だけ。例外は、起動後に壊れた末尾を切り詰める時（3 節） |
| `<doc_no>/inplace-<op_id>/` | `before`、`after`、`started`、`finished` | 前と後を流してから `started`。書き終えたら `finished` |
| `quarantine/<時刻>-<doc_no>/` | 読めなかった記録のフォルダーのすべて | 名前の変更だけ。中を直さない |

## 2. 形

数はどれもリトルエンディアン。現在の設計の番号は 1 とする。

### 2.1 `meta`

JSON。`format`、`min_reader_format`、`doc_no`（UUIDv7）、`uri`（名前のない文書は NULL）、`display_name`、`epoch`、`encoding`、`encoding_guessed`、`has_bom`、`eol`、`generation`、`created_at`。

- 2 つの世代があれば、`meta` の `generation` を使う。`meta` が読めなければ、`base` が読める世代のうち大きい方を使う。

### 2.2 `log` の 1 件

| 欄 | 大きさ | 説明 |
| --- | --- | --- |
| `length` | 4 バイト | `kind` から `payload` の終わりまで。64 MB まで |
| `kind` | 1 バイト | 1 `head`、2 `txn`、3 `base_ready`、4 `saved`、5 `cursor`、6 `saving` |
| `flags` | 1 バイト | 1 ビット目：知らないアプリは飛ばしてよい |
| `version` | 8 バイト | 本文のバージョン |
| `time_ms` | 8 バイト | UTC のミリ秒。並べ替えに使わない |
| `payload` | 可変 | 種類ごとの中身 |
| `crc32c` | 4 バイト | `length` から `payload` まで |

| 種類 | `payload` |
| --- | --- |
| `head` | 形式の番号、最後に知っていたファイルの指紋（ファイルの ID、大きさ、時刻、SHA-256）、文字コード、`base` がその指紋の中身か（世代を替えて作った `base` は 0） |
| `txn` | `base_version`、範囲と入れた文字列、出どころ、番の ID、組の番号 |
| `base_ready` | `base` の SHA-256 |
| `saved` | `op_id`、保存した `version`、保存した後の指紋 |
| `saving` | `op_id`、これから書く中身の SHA-256。保存を依頼する前に書く。`flags` の 1 ビット目を立てる |
| `cursor` | カーソルと巻き位置。`flags` の 1 ビット目を立てる |

- 種類の番号は追加するだけで、使い直さない。
- 長さが残りより大きい、CRC が合わない、`version` が前に戻る、のどれかで読むのを止める。そこまでが戻る本文である。`version` の欄には、どの種類でも、書いた時の本文のバージョンを入れる。保存の間に打ち進むと、`saved` の中の `version` は、欄の値より小さい。

## 3. 止まった所と、次の起動

| 止まった所 | 残るもの | 戻し方 |
| --- | --- | --- |
| `head` を書いた後、`base` をコピーしている間 | `log` と、元のファイル | `head` の指紋が合えば、ディスクのファイルを元にする。合わなければ、変更の列を文として見せる（ADR-0035 の例外） |
| `log` の追記の途中 | 末尾の半分の 1 件 | 捨て、続きを書く前に `log` をそこで切り詰める。失うのは 1 秒・5 秒の約束の中 |
| 新しい世代の `base` を流した後、`meta` の前 | 2 つの世代 | 古い世代を使う。古い `log` のすべてが残っている |
| `meta` の後、古い世代を消す前 | 2 つの世代 | 新しい世代を使い、古い方を消す |
| 保存後、`saved` の前 | 未保存の記録と、新しいファイル | ディスクのハッシュが本文と同じなら、未保存の印を消す（DT-DUR-001 の 5 行目）。本文は進んでいるが、`saving` のどれかと同じなら、自分の保存である。競合にしない |
| その場の書き込みの途中 | `started` あり、`finished` なし | DT-DUR-003 の 5 行目で書き終える |

コピーし始めた後の件は、両方の世代の `log` に書く。`meta` は、新しい `base` と、コピーし始めた後の件がすべて入った新しい `log` を流し終えてから替える。古い世代は、`meta` を流し終えてから消す。

> 2026-12-24 の注記：前は、コピーし始めた後の件をどうするかを書かず、`log` の壊れた末尾も「捨てる」とだけ書いていた。どちらも、次に戻す時に編集が欠けた。`saving` と、`head` の最後の項目も追加した（[durability-and-recovery.md](../durability-and-recovery.md) の 4.2・4.3・4.6 節）。

## 4. 大きさと、消す時

| 対象 | 上限 | 消す時 |
| --- | --- | --- |
| `log` | 50 MB までの文書は 1,000 件か 1 MB。超える文書は 5 万件か 64 MB | 次の世代ができた時 |
| 文書のフォルダー | 文書の大きさの約 2 倍（世代の切り替えの間） | 保存が装置に届いた後、または利用者が捨てた時。**時間では消さない**。消す直前に、`saved` の後の `txn` がないことを見る |
| 共有ドライブの文書 | 同上 | 保存の 24 時間後。条件は同じ |
| `quarantine/` | 全体で 2 GB を超えたら通知する | 利用者だけが消す |

- S1 の量：開いた文書 100、うち未保存 10、1 つ 1 MB なら約 20 MB。最悪は 512 MB の文書 1 つで約 1.1 GB。
- 復元の記録は、ワークスペースの 1 年の掃除、AI のバックアップの掃除、アプリの入れ直しのどれでも消さない。

## 5. ファイル外の一時のもの

保存の一時ファイルは、対象と同じフォルダーの `.<元の名前>.<op_id の頭 8 文字>.tmp`。書くのは `workspace-host` の `safe-save` だけである。残っていれば、次の起動で `op_id` と記録を突き合わせ、DT-DUR-003 で解いてから消す。
