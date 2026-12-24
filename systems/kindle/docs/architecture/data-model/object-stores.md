# Data model: パッケージと、DB の外の置き場

本の本文は DB にない。正本の文字の列、対応表、検索の索引は、S3 に置いた暗号化した部分の中にある。この文書は、S3・鍵・キュー・控えの置き場を持つ。振る舞いは [book-package-and-conversion.md](../book-package-and-conversion.md) と [infrastructure-and-capacity.md](../infrastructure-and-capacity.md)、決定は [ADR-0005](../../decisions/0005-book-package-and-conversion.md)、[ADR-0026](../../decisions/0026-package-parts-manifest-and-part-keys.md)、[ADR-0055](../../decisions/0055-sample-package-boundary.md)、[ADR-0071](../../decisions/0071-accounts-and-one-way-paths.md)。

## 1. 置き場の一覧

| 置き場 | アカウント | 書く者 | 中身 | 読書の記録があるか | 保持 |
| --- | --- | --- | --- | --- | --- |
| 入稿の元 | `convert-prod` | 作者の投稿の受け口 | 送られたファイルそのまま | ない | 契約の期間と、その後の再ダウンロードの間（[ADR-0005](../../decisions/0005-book-package-and-conversion.md)） |
| 途中の平文 | `convert-prod` | `book-convert` | 暗号化する前の部分、検査の結果 | ない | 公開か取り下げから 7 日 |
| 配信のパッケージ | `prod`。大阪に写し | `package-sealer` | 暗号化した部分、署名した目録 | ない | 指す `builds` がなくなってから 7 日 |
| 試し読み | 同上 | `package-sealer` | 暗号化しない部分、署名した目録 | ない | 同上 |
| 辞書パック | 同上 | 辞書の公開の仕事 | パックと署名 | ない | 公開をやめてから 2 年（案） |
| 本のファイル（保護なし。P17） | 同上 | 変換の進行役 | Book IR から作った EPUB 3 | ない | `content_rev` ごとに 1 つ。版がある間 |
| 計算の入力の控え | `prod` | 変換の進行役 | 対応表の区間だけ（[ADR-0061](../../decisions/0061-close-order-across-clusters.md)） | ない | `revision_maps` と同じ |
| 読書の記録の書き出し | `prod` | 本人の操作の仕事 | 1 人の位置と月の数 | **ある（1 人分）**。本人の画面からだけ取れる。人の役割はない | 7 日 |
| 監査とログの写し | `log-archive` | 各アカウント（書くだけ） | `audit_entries` の写し、発売の日時と取り下げの変更 | 読者と本の組はない | 監査 7 年（仮。L9） |
| 計測の 6 つの型 | `watch` | 各部品 | `telemetry_ops`・`telemetry_work`・`telemetry_account`・`telemetry_diag`・`telemetry_perf`・`telemetry_cdn` | 人と本を同じ行に持たない（[ADR-0078](../../decisions/0078-telemetry-types-without-reading.md)） | 30 日・13 か月・90 日・30 日・90 日・30 日（この順。仮） |
| 日次の写し | バックアップの保管 | AWS のバックアップ | 3 つのクラスタ | **ある**。戻す役割は、戻した先を読めない | 35 日 |

計測の置き場は表の結合ができない別のものにし、個人の表と結ぶ鍵を持たない。

## 2. 目録

目録は CBOR のバイトの列で、暗号化しない。題も本文も入れない。

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `package_format` | 整数 | 形のバージョン |
| `edition_id`、`content_rev`、`build_id` | — | どの内容の、どの変換の結果か |
| `package_kind` | 文字 | `book`・`sample` |
| `parts[].name` | 32 バイト | 配るバイトの列の SHA-256。S3 の名前と同じ |
| `parts[].kind` | 文字 | 3 節の 9 種類 |
| `parts[].chapter_id`、`variant`、`from_rev` | — | あるときだけ |
| `parts[].size` | 整数 | 取る前に空きを確かめる |
| `parts[].wrapped_key` | バイト | **包んだ部分の鍵。正本はここだけ。** `sample` では項目がない |
| `signature` | バイト | KMS の ECDSA P-256。目録の署名の鍵は、ライセンスの鍵と別 |

- 名前は SHA-256 で決まる。上書きがないので、CDN の控えを消す必要がない。
- 署名したバイトの列をそのまま置く。`builds.manifest_sha256` で確かめる。`build_parts` は目録の写しで、食い違えば目録が正しい。
- `edition_id` と `package_format` の項目は、ADR-0026 の一覧に足した。別の版の目録と取り違えたことを、端末が見つけるためである。

## 3. 部分の中身

どの部分も `Zstandard で縮める → AES-256-GCM で暗号化する` の順に作る。復号した中身は、端末のメモリにだけ置く。

| 種類 | 単位 | 中身の列 | 正本か |
| --- | --- | --- | --- |
| `text` | 章 | まとまりごとの `block_id`、種類、**正本の文字の列**、印（ルビ、注、画像、`style`） | **本文の正本** |
| `pos_table` | 1 | まとまりの `block_id` と始まりの `pos`、`matter`、標準ページの境目、紙のページ、書記素の区切りの例外、`spread_groups` | `pos` の正本 |
| `revmap` | 元の内容ごと | 下の表 | 対応の正本 |
| `nav` | 1 | 目次の題と行き先の `Anchor` | 写し |
| `image` | 1 枚 × 組 | 画像のバイトの列 | 入稿の元から作り直せる |
| `search` | 章 | `norm_version`、揃えた文字の列 2 本、元の文字への番号 | 作り直せる |
| `words` | 章 | `analyzer_version`、語の区切り、辞書の形、読み | 作り直せる |
| `speech` | 1 | `speech_rev`、作者の読みの一覧 | 作者の直しの正本 |
| `transcript` | 1 | `transcript_rev`、ページごとの書き起こし | 同上 |

DB の `package_parts.kind` と目録では `pos_table` と書き、領域の文書の `pos-table` と同じものを指す。

`revmap` の区間の列（[ADR-0015](../../decisions/0015-block-identity-and-character-mapping.md)、[ADR-0016](../../decisions/0016-direct-maps-from-every-live-revision.md)）：

| 項目 | 説明 |
| --- | --- |
| `from_rev`、`to_rev`、`map_revision` | どの内容から、どの内容へ。表の直しの番号 |
| `segments[].old_start`、`new_start`、`length` | 文字の区間 |
| `segments[].op` | `copy`・`move`。`insert` と `delete` は、間の抜けとして表す |
| `chapters[]` | 前と後の章の対応。文字が 1 つも残らないときに使う |

- 端末は、いまの `Anchor.content_rev` から、いま開く `content_rev` への表を 1 つだけ取る。
- 使われている内容のうち、新しい 50 個までから直接の表を作る。それより古いものは、50 個目までの古い表とつなぐ。
- どの内容が使われているかは `content_rev_usages` で決める。

## 4. 鍵

| 鍵 | 置き場 | 使える者 | 平文があるところ |
| --- | --- | --- | --- |
| 部分の鍵 | 目録の中（本の鍵で包む） | 端末、`package-sealer` | 端末と `package-sealer` のメモリ |
| 本の鍵 | `book_keys.wrapped_key`（KMS で包む）、端末の `licences`（端末の公開鍵で包む） | `licence-service`、`package-sealer`、その端末 | `licence-service` のメモリに 5 分まで。端末のメモリ |
| 本の鍵を包む鍵 | `keys-prod` の KMS（リージョンをまたぐ） | 上の 2 つの役割だけ | 出ない |
| ライセンスの署名の鍵 | `keys-prod` の KMS | `licence-service` | 出ない |
| 目録の署名の鍵 | `keys-prod` の KMS | `package-sealer` | 出ない |
| 保管ごとの暗号化の鍵 | KMS。`store_sync`・`store_meter`・`store_marks`・`store_link`・`rights` で別 | その保管の役割 | 出ない |
| 端末の鍵の組 2 つ | 端末の OS の安全な保管 | その端末だけ | 出ない |

鍵の平文は、ログ、トレース、エラー、キューの中身、テストの記録に出さない。

## 5. キューと、作り直せる控え

| 置き場 | 中身 | 読書の記録があるか | 失った時 |
| --- | --- | --- | --- |
| SQS：変換の仕事 | `job_id` | ない | `conversion_jobs` から入れ直す |
| SQS：クラスタの間の知らせ | `outbox` の行（ID と番号だけ） | 買った本・借りた本の組はある | 未送信の `outbox` から送り直す |
| SQS：読んだ量 | 会員の ID、版、範囲、日 | **ある**。書いてから数秒で消える。人の役割はない | 端末が送り直す（90 日ためる） |
| SQS：本人あての月の写し | 月、読者、版、数えたページ | **ある**。同上 | 締めの作業が送り直す |
| Valkey | 流量の数、開いている端末への配り先 | ない（`Anchor` を置かない） | 空から始める |
| CDN の控え | 暗号化した部分、目録、試し読み | ない | S3 から入る |
| `licence-service` のメモリ | 本の鍵（5 分）、発売の時刻（1 分） | ない | KMS と DB から読む |
| AppConfig | フラグと `legal_values` の写し | ない | DB と設定のリポジトリから配る |

- 4 回失敗した知らせは、失敗の列に移す。中身は出さず、ID と理由のコードだけを知らせる。読んだ量の列では、失敗の列も同じ鍵で暗号化し、14 日（案）で消す。
- キューの読み取りの権限を、人の役割に与えない。
