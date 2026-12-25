# Data model: パッケージと、DB の外の保存先

本の本文は DB にない。正本の文字列、対応表、検索用索引は、S3 に置いた暗号化した部分の中にある。この文書は、S3・鍵・キュー・控えの保存先を持つ。振る舞いは [book-package-and-conversion.md](../book-package-and-conversion.md) と [infrastructure-and-capacity.md](../infrastructure-and-capacity.md)、決定は [ADR-0005](../../decisions/0005-book-package-and-conversion.md)、[ADR-0026](../../decisions/0026-package-parts-manifest-and-part-keys.md)、[ADR-0055](../../decisions/0055-sample-package-boundary.md)、[ADR-0071](../../decisions/0071-accounts-and-one-way-paths.md)。

## 1. 保存先の一覧

| 保存先 | アカウント | 書き込み元 | 中身 | 読書の記録があるか | 保持 |
| --- | --- | --- | --- | --- | --- |
| 入稿の元 | `convert-prod` | 作者の投稿の受け口 | 送られたファイルそのまま | ない | 契約の期間と、その後の再ダウンロードの間（[ADR-0005](../../decisions/0005-book-package-and-conversion.md)） |
| 途中の平文 | `convert-prod` | `book-convert` | 暗号化する前の部分、検査結果 | ない | 公開か取り下げから 7 日 |
| 配信のパッケージ | `prod`。大阪にコピー | `package-sealer` | 暗号化した部分、署名したマニフェスト | ない | 指す `builds` がなくなってから 7 日 |
| 試し読み | 同上 | `package-sealer` | 暗号化しない部分、署名したマニフェスト | ない | 同上 |
| 辞書パック | 同上 | 辞書の公開の仕事 | パックと署名 | ない | 公開をやめてから 2 年（案） |
| 本のファイル（保護なし。P17） | 同上 | 変換の進行役 | Book IR から作った EPUB 3 | ない | `content_rev` ごとに 1 つ。版がある間 |
| 計算の入力のスナップショット | `prod` | 変換の進行役 | 対応表の区間だけ（[ADR-0061](../../decisions/0061-close-order-across-clusters.md)） | ない | `revision_maps` と同じ |
| 読書の記録の書き出し | `prod` | 本人の操作の仕事 | 1 人の位置と月の数 | **ある（1 人分）**。本人の画面からだけ取れる。人の役割はない | 7 日 |
| 監査とログの複製 | `log-archive` | 各アカウント（書くだけ） | `audit_entries` のコピー、発売の日時と取り下げの変更 | 読者と本の組はない | 監査 7 年（仮。L9） |
| 計測の 6 つの型 | `watch` | 各部品 | `telemetry_ops`・`telemetry_work`・`telemetry_account`・`telemetry_diag`・`telemetry_perf`・`telemetry_cdn` | 人と本を同じ行に持たない（[ADR-0078](../../decisions/0078-telemetry-types-without-reading.md)） | 30 日・13 か月・90 日・30 日・90 日・30 日（この順。仮） |
| 日次のコピー | バックアップの保管 | AWS のバックアップ | 3 つのクラスタ | **ある**。戻す役割は、戻した先を読めない | 35 日 |

計測の保存先は表の結合ができない別のものにし、個人の表と結ぶ鍵を持たない。

## 2. マニフェスト

マニフェストは CBOR のバイト列で、暗号化しない。題も本文も入れない。

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `package_format` | 整数 | 形式のバージョン |
| `edition_id`、`content_rev`、`build_id` | — | どの内容の、どの変換の結果か |
| `package_kind` | 文字 | `book`・`sample` |
| `parts[].name` | 32 バイト | 配るバイト列の SHA-256。S3 の名前と同じ |
| `parts[].kind` | 文字 | 3 節の 9 種類 |
| `parts[].chapter_id`、`variant`、`from_rev` | — | あるときだけ |
| `parts[].size` | 整数 | 取る前に空きを確認する |
| `parts[].wrapped_key` | バイト | **ラップした部分鍵。正本はここだけ。** `sample` では項目がない |
| `signature` | バイト | KMS の ECDSA P-256。マニフェストの署名鍵は、ライセンスの鍵と別 |

- 名前は SHA-256 で決まる。上書きがないので、CDN の控えを消す必要がない。
- 署名したバイト列をそのまま置く。`builds.manifest_sha256` で確認する。`build_parts` はマニフェストのコピーで、食い違えばマニフェストが正しい。
- `edition_id` と `package_format` の項目は、ADR-0026 の一覧に足した。別の版のマニフェストと取り違えたことを、端末が見つけるためである。

## 3. 部分の中身

どの部分も `Zstandard で縮める → AES-256-GCM で暗号化する` の順に作る。復号した中身は、端末のメモリにだけ置く。

| 種類 | 単位 | 中身の列 | 正本か |
| --- | --- | --- | --- |
| `text` | 章 | まとまりごとの `block_id`、種類、**正本の文字列**、印（ルビ、注、画像、`style`） | **本文の正本** |
| `pos_table` | 1 | まとまりの `block_id` と始まりの `pos`、`matter`、標準ページの境目、紙のページ、書記素の区切りの例外、`spread_groups` | `pos` の正本 |
| `revmap` | 元の内容ごと | 下の表 | 対応の正本 |
| `nav` | 1 | 目次の題と行き先の `Anchor` | コピー |
| `image` | 1 枚 × 組 | 画像のバイト列 | 入稿の元から作り直せる |
| `search` | 章 | `norm_version`、揃えた文字列 2 本、元の文字への番号 | 作り直せる |
| `words` | 章 | `analyzer_version`、語の区切り、辞書の構造、読み | 作り直せる |
| `speech` | 1 | `speech_rev`、作者の読みの一覧 | 作者の修正の正本 |
| `transcript` | 1 | `transcript_rev`、ページごとの書き起こし | 同上 |

DB の `package_parts.kind` とマニフェストでは `pos_table` と書き、領域の文書の `pos-table` と同じものを指す。

`revmap` の区間の列（[ADR-0015](../../decisions/0015-block-identity-and-character-mapping.md)、[ADR-0016](../../decisions/0016-direct-maps-from-every-live-revision.md)）：

| 項目 | 説明 |
| --- | --- |
| `from_rev`、`to_rev`、`map_revision` | どの内容からどの内容へ。表の修正番号 |
| `segments[].old_start`、`new_start`、`length` | 文字の区間 |
| `segments[].op` | `copy`・`move`。`insert` と `delete` は、間の抜けとして表す |
| `chapters[]` | 前と後の章の対応。文字が 1 つも残らないときに使う |

- 端末は、いまの `Anchor.content_rev` から、いま開く `content_rev` への表を 1 つだけ取る。
- 使われている内容のうち、新しい 50 個までから直接の表を作る。それより古いものは、50 個目までの古い表とつなぐ。
- どの内容が使われているかは `content_rev_usages` で決める。

## 4. 鍵

| 鍵 | 保存先 | 使える者 | 平文があるところ |
| --- | --- | --- | --- |
| 部分鍵 | マニフェストの中（本の鍵でラップする） | 端末、`package-sealer` | 端末と `package-sealer` のメモリ |
| 本の鍵 | `book_keys.wrapped_key`（KMS でラップする）、端末の `licences`（端末の公開鍵でラップする） | `licence-service`、`package-sealer`、その端末 | `licence-service` のメモリに 5 分まで。端末のメモリ |
| 本の鍵をラップする鍵 | `keys-prod` の KMS（リージョンをまたぐ） | 上の 2 つの役割だけ | 出ない |
| ライセンスの署名鍵 | `keys-prod` の KMS | `licence-service` | 出ない |
| マニフェストの署名鍵 | `keys-prod` の KMS | `package-sealer` | 出ない |
| 保管ごとの暗号化の鍵 | KMS。`store_sync`・`store_meter`・`store_marks`・`store_link`・`rights` で別 | その保管の役割 | 出ない |
| 端末の鍵ペア 2 つ | 端末の OS の安全な保管 | その端末だけ | 出ない |

鍵の平文は、ログ、トレース、エラー、キューの中身、テストの記録に出さない。

## 5. キューと、作り直せる控え

| 保存先 | 中身 | 読書の記録があるか | 失った時 |
| --- | --- | --- | --- |
| SQS：変換の仕事 | `job_id` | ない | `conversion_jobs` から入れ直す |
| SQS：クラスタ間の通知 | `outbox` の行（ID と番号だけ） | 買った本・借りた本の組はある | 未送信の `outbox` から再送する |
| SQS：読んだ量 | 会員の ID、版、範囲、日 | **ある**。書いてから数秒で消える。人の役割はない | 端末が再送する（90 日ためる） |
| SQS：本人あての月のコピー | 月、読者、版、数えたページ | **ある**。同上 | 締めの作業が再送する |
| Valkey | 流量の数、開いている端末への配り先 | ない（`Anchor` を置かない） | 空から始める |
| CDN の控え | 暗号化した部分、マニフェスト、試し読み | ない | S3 から入る |
| `licence-service` のメモリ | 本の鍵（5 分）、発売時刻（1 分） | ない | KMS と DB から読む |
| AppConfig | フラグと `legal_values` のコピー | ない | DB と設定のリポジトリから配る |

- 4 回失敗した通知は、失敗の列に移す。中身は出さず、ID と理由コードだけを通知する。読んだ量の列では、失敗の列も同じ鍵で暗号化し、14 日（案）で消す。
- キューの読み取り権限を人の役割に与えない。
