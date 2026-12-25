# Search: Dropbox

名前と本文の検索を決める。索引の構造、日本語の解析、権限で絞る照会と結果の再確認、ジャーナルからの索引の更新、作り直し、プランごとの範囲、S2 の分け方、OCR の将来（E15）を扱う。

前提となる決定は次のとおり。

- 検索は Amazon OpenSearch Service。索引はコピーで、Aurora と S3 から作り直せる。権限判定は持たせず、返す前に `can()` で確認し直す。名前は n-gram、本文は形態素と n-gram（[ADR-0001](../decisions/0001-platform-and-stack.md)）
- 名前はすべてのプラン、本文はチームのプラン（テキスト、PDF の文字の層、Office の文書）。OCR は E15（[design-log.md](design-log.md) の「2026-10-09：既定案」）
- 社内の処理は outbox から SNS・SQS で受け、ジャーナルと食い違わない（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）
- パスのコピーは持たない。検索用の索引だけがコピーを持てる（[ADR-0008](../decisions/0008-node-identity-and-names.md)）
- 本文の抽出は、プレビューと同じ隔離の変換で行う（[previews-and-thumbnails.md](previews-and-thumbnails.md)）
- 法務の確認待ち：L1（本文の抽出と索引は中身を機械で読む処理）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0034](../decisions/0034-search-index-and-permission-filter.md) | 索引はノードごとの文書で、名前の索引（全プラン）と本文の索引（チームのプランの名前空間）に分け、テナントの ID で経路を決める。照会は `packages/access` が求めた読める名前空間の集合で絞り、上位の結果を Aurora で `can()` と現在の名前・場所に確認し直してから返す。索引の更新は outbox の合図で `ns_journal` を読み、`ns_seq` を外部バージョンにして適用する。パスは返す時に Aurora で作る |
| [0035](../decisions/0035-ocr-deferred-to-e15.md) | 画像と走査した PDF の OCR は MVP で持たず、E15 で、日本語のテストセットでの文字の誤りの率と 1,000 ページあたりの費用を測ってから決める。MVP の索引には OCR のための別の項目（`body_ocr`）と抽出器のバージョンだけを用意し、本文と混ぜない |

## 1. 範囲

- 扱う：
  - 索引の文書と項目、名前の索引と本文の索引の分け方
  - 日本語の解析（名前、本文）と照会の作り方
  - 権限で絞る照会、結果の再確認、件数の扱い
  - 索引の更新、遅れ、作り直し
  - フォルダーの中だけの検索、絞り込み（種類、更新時刻）
  - S2 の分け方、OCR の将来
- 扱わない：
  - 本文の抽出の隔離（[previews-and-thumbnails.md](previews-and-thumbnails.md)）
  - 読める名前空間の集合の求め方（[namespaces-and-sharing.md](namespaces-and-sharing.md) の 5.2 節）
  - 検索の入力の IME（E7 の `web-ime`）
  - OpenSearch のクラスタの構成と運用（[infrastructure.md](infrastructure.md)、[capacity.md](capacity.md)）

## 2. 要件

| 要件 | 目標 | NFR |
| --- | --- | --- |
| 名前の検索の速さ | p99 1 秒 | NFR-011 |
| 名前の索引の遅れ | 確定から名前の検索に出るまで p95 60 秒 | NFR-011 |
| 本文の索引の遅れ | 確定から本文の検索に出るまで p95 15 分 | NFR-011 |
| 取りこぼし | 日本語の部分一致で名前を取りこぼさない（1 文字の照会を含む） | NFR-011 |
| 漏れ | 読めない名前空間の名前・抜粋・件数が結果に出ない | NFR-007、quality.md の 2.2.1 節 F |
| 作り直し | 索引の全体を、Aurora と S3 から作り直せる | [ADR-0001](../decisions/0001-platform-and-stack.md) |

## 3. 本家の仕様（確認したこと）

- 本家の検索対象（名前、本文、画像の文字）とプランごとの区分、日本語の部分一致の振る舞いは、この文書の時点で公式資料で確認しなかった（**未検証**）。
- Amazon OpenSearch Service で日本語の解析の部品（Kuromoji、ICU）を使えるかは、`search-sizing-poc` で確認する（**未検証**）。

## 4. 索引の文書

ADR-0034。

### 4.1 名前の索引 `names-v<N>`

ノード（ファイル・フォルダー）ごとに 1 文書。文書の ID は `{ns_id}:{node_id}`。番号（`ns_seq`）は名前空間ごとに数えるので、名前空間をまたいで同じ文書を使わない（6 節）。マウントのノードは入れない（マウントした名前空間の最上位のノードを、その名前空間の文書として入れる）。

| 項目 | 型・解析 | 用途 |
| --- | --- | --- |
| `tenant_id` | keyword | 経路（routing）と絞り込み |
| `ns_id` | keyword | 権限の絞り込み |
| `node_id`、`parent_id` | keyword | 再確認 |
| `ancestor_ids` | keyword の配列（名前空間の最上位まで、深さ 256 まで） | フォルダーの中だけの検索 |
| `name` | text：`ja_name_ngram`（1〜2 文字の n-gram） | 部分一致 |
| `name.exact` | keyword（`name_key`） | 完全一致のブースト |
| `name.prefix` | text：edge n-gram（1〜20 文字） | 前方一致のブースト |
| `ext` | keyword | 種類の絞り込み |
| `is_folder` | boolean | 絞り込み |
| `size`、`modified_at` | long、date | 絞り込み、並べ替え |
| `deleted_at` | date | 削除マーカー（6 節）。印を書いた時刻。値のある文書は、照会で必ず除く |
| `ns_seq` | — | 外部バージョン（6 節） |

- 名前とパスは、この索引の中だけにコピーする（[ADR-0008](../decisions/0008-node-identity-and-names.md)）。表示のパスは入れない。返す時に Aurora で作る（5.3 節）。

### 4.2 本文の索引 `content-v<N>`

チームのプランの名前空間（持ち主のテナントがチームのプラン）の、現在のリビジョンのファイルごとに 1 文書。文書の ID、削除マーカー、外部バージョンは、名前の索引と同じ。

| 項目 | 型・解析 | 用途 |
| --- | --- | --- |
| `tenant_id`、`ns_id`、`node_id`、`rev_id` | keyword | 絞り込み、再確認 |
| `ancestor_ids` | keyword の配列 | フォルダーの中だけ |
| `body` | text：`ja_body_morph`（形態素） | 語の一致 |
| `body.ngram` | text：`ja_body_bigram`（2 文字の n-gram） | 形態素で切れない語の取りこぼしを防ぐ |
| `body_ocr` | text（E15 まで空。ADR-0035） | OCR の文字 |
| `extractor_version` | keyword | 作り直しの判定 |

- 本文は 1 ファイルの先頭 1 MiB の文字まで（抽出の上限は [previews-and-thumbnails.md](previews-and-thumbnails.md) の 7 節と合わせる）。
- 本文は索引に入れるが、`_source` に本文を持たない（`body` は `store: false`、`_source` から除く）。抜粋は 5.3 節のとおり、再確認の後に S3 の抽出のテキストから作る。索引のコピーの中に本文の全体のコピーを増やさないため。
- 一部だけの更新（`_update`、`update_by_query`）は、`_source` から文書を作り直すので、除いた本文を失う（[Source](https://docs.opensearch.org/latest/mappings/metadata-fields/source/)、2026-12-24 に確認）。本文の文書は、いつも丸ごと書く（6 節）。

### 4.3 解析

| 解析器 | 正規化 | 分け方 |
| --- | --- | --- |
| `ja_name_ngram` | ICU の正規化（NFKC と case folding）、ひらがなとカタカナを揃える、長音と中黒の揺れを揃える | 1〜2 文字の n-gram |
| `ja_body_morph` | 同上 | Kuromoji（search の分け方）、品詞で助詞・記号を除く |
| `ja_body_bigram` | 同上 | 2 文字の n-gram |

- 検索の正規化は `name_key`（NFC と case folding）より緩くする。全角と半角、ひらがなとカタカナを同じにする。検索は見つけるためのもので、名前の一意（[ADR-0008](../decisions/0008-node-identity-and-names.md)）とは目的が違う。
- 照会の語も同じ解析を通す。1 文字の語は 1 文字の n-gram で、2 文字以上は 2 文字の n-gram の連なり（`match_phrase`）で探す。
- 英字の語は、n-gram と別に `name.prefix` で前方一致を上げる。

## 5. 照会

ADR-0034。

### 5.1 流れ

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Search API
    participant AC as packages/access
    participant OS as OpenSearch
    participant DB as Aurora (reader)
    C->>S: search(query, scope?, filters, cursor?)
    S->>AC: readable ns set and roles (access_version)
    S->>S: limit to ns in scope, collect tenant_ids for routing
    S->>OS: bool query, filter ns_id in set, routing tenant_ids, size 100
    OS-->>S: hits (node_id, ns_id, score)
    S->>DB: recheck nodes: not deleted, ns_id same, name, can(actor, read)
    S->>S: drop stale hits, build display paths
    S-->>C: up to 25 results, next cursor, approximate count
```

- 読める名前空間の集合で `terms` の絞り込みをし、削除マーカーのある文書を除く。集合が 10,000 を超える主体（ほとんどいない）は、名前空間を 10,000 ずつに分けて照会する。
- 経路（routing）は、集合の名前空間の持ち主のテナントの ID の集合（多くの利用者で 1〜5）。叩くシャードを減らす。
- 本文の検索は、主体のプランが本文の検索を含むときだけ `content-v<N>` も照会し、名前と本文の結果を点数で混ぜる（本文の一致は 0.5 倍）。
- フォルダーの中だけの検索は、そのフォルダーが名前空間の最上位なら `ns_id` の絞り込み、それ以外は `ancestor_ids` の絞り込み。

### 5.2 件数と並び

- 件数は「約」として返し、1,000 を超えたら「1,000 件以上」にする。読める名前空間だけを絞った後の数なので漏れではないが、確認し直しで落ちる分があり、正確な数にならないため。
- 並びは点数（名前の完全一致 ＞ 前方一致 ＞ 部分一致 ＞ 本文）、同じ点数は更新時刻の新しい順。
- 続きの取得は `search_after` の値を署名した不透明なカーソル（15 分）にする。

### 5.3 再確認

- 索引の上位 100 件を Aurora（reader）で 1 回に引き、次を確認する：ノードがある・削除されていない・`ns_id` が同じ・`can(actor, read, node)`。名前と場所は Aurora の現在の値で返す（索引の遅れで古い名前を返さない）。
- 落ちた結果は返さず、次の 100 件を引き足す（最大 3 回）。
- 抜粋（本文の一致の周り 120 文字）は、再確認が通った結果だけについて、S3 の抽出のテキスト（`extracted_texts`）から作る。照会の語の位置は、同じ解析で探す。
- 表示のパスは、親をたどって作る（[ADR-0008](../decisions/0008-node-identity-and-names.md)。パスの解決のキャッシュは [metadata-and-journal.md](metadata-and-journal.md)）。主体のツリーの中のパス（マウントの場所から）で返す。

## 6. 索引の更新

ADR-0034。

```mermaid
flowchart LR
  OB["outbox: ns_committed(ns_id, seq range)"] --> SQ["SQS index-names (FIFO, group = ns_id)"]
  SQ --> IX["indexer"]
  IX --> J["ns_journal rows (ns_id, seq range):<br/>which nodes changed"]
  J --> ND["read the nodes as they are now, and ns_seq<br/>(one snapshot of Aurora)"]
  ND --> BU["bulk: whole documents or deletion marks<br/>version = ns_seq, version_type = external"]
  BU --> OSN["names-vN"]
  IX --> MV{"folder moved, deleted or restored?"}
  MV -->|yes| DQ["SQS index-descendants"]
  DQ --> LS["list the descendants in Aurora,<br/>1,000 at a time"]
  LS --> ND
  IX --> EX{"team plan file, content changed?"}
  EX -->|yes| TQ["text-extract-jobs"]
  TQ --> TX["text-extractor (sandbox)"]
  TX --> IC["indexer: content-vN upsert (version = ns_seq)"]
```

- 合図は outbox、変わったノードの一覧は `ns_journal`、中身は Aurora の現在の状態。indexer は、合図の `seq` の範囲の行からノードを選び、ノードの現在の状態（名前、祖先、見えるか）と名前空間の現在の `ns_seq` を 1 つのスナップショットで読み、文書を丸ごと書く。自分か祖先が削除されていれば、見えない。読んだ `ns_seq` が合図の範囲の終わりに届いていなければ、writer から読み直す。
- 文書のバージョンは、読んだ時の `ns_seq`（`version_type=external`）。古い更新が新しい更新を上書きしない。
- 見えないノードと、行のなくなったノードの文書は、消さずに、削除マーカー（`deleted_at`。名前と本文は空）を同じバージョンの決まりで書き、7 日後に消す。OpenSearch が消した文書の番号を覚えているのは 60 秒だけで（`index.gc_deletes`。[Delete document](https://docs.opensearch.org/latest/api-reference/document-apis/delete-document/)、2026-12-24 に確認）、その後に遅れて届いた書き込みで、文書が戻る。隠した入れ物の中のノード（[metadata-and-journal.md](metadata-and-journal.md) の 6.2 節）は飛ばし、出した時に書く。
- SQS は FIFO で、メッセージのグループを `ns_id` にする（名前空間内の順序を保つ）。外部バージョンがあるので、順序が崩れても結果は同じ。
- 名前空間ごとに `index_checkpoints(ns_id, names_seq, content_seq)` を持つ。合図が落ちても、5 分ごとの掃除で `namespaces.ns_seq` と比べて追いつく。
- **フォルダーの移動・削除・復元**：子孫の行は変わらず、ジャーナルにはフォルダーの 1 行しかない（[metadata-and-journal.md](metadata-and-journal.md) の 4.3 節）。しかし、子孫の文書は変わる（`ancestor_ids` と、見えるかどうか）。indexer は、子孫を Aurora から一覧し、名前と本文の文書を上と同じ決まりで丸ごと書く。`subtree_listing` の行（名前空間をまたぐ移動で「出す」など）でも同じ。別の待ち行列（`index-descendants`）で 1,000 件ずつ、バックグラウンドの優先度で進め、名前空間の次の更新を待たせない。`index_checkpoints` は、この待ち行列と `text-extract-jobs` に積んでから進める。名前の変更だけなら子孫は変えない（`ancestor_ids` は ID なので）。直すまでの間、フォルダーの中だけの検索は古い場所で絞られる（5.3 節の確認し直しで、範囲外のものは落とす）。
  - 削除で子孫の文書を残すと、確認し直しで落ちるだけの候補が残る。照会は 400 件までしか引かないので（5.3 節）、消したファイルが候補を埋め、似た名前の生きているファイルが出なくなる。
  - `update_by_query` で `ancestor_ids` だけを書き換えることはしない。始めた時に検索に見えていた文書しか選ばないので（[Update by query](https://docs.opensearch.org/latest/api-reference/document-apis/update-by-query/)、2026-12-24 に確認）、移動の直前に保存したファイルが漏れ、フォルダーの中だけの検索にずっと出ない。本文の文書では、本文も失う（4.2 節）。
  - 本文の文書は、現在のリビジョンのテキストがそろっているときだけ書く。そろっていなければ書かずに終え、抽出が終わった時にその時の場所で書く。前のリビジョンのテキストを新しい番号で書くと、後から届く現在のリビジョンが「古い」として捨てられる。現在のリビジョンの抽出に失敗したら、削除マーカーを書く。書かないと、もうファイルにない文字で当たり続ける。テキストが 90 日の期限で消えていれば、抽出し直す。
- **名前空間をまたぐ移動**：元の名前空間の文書に削除マーカーを付け、移動先の名前空間に新しい文書を書く（[ADR-0008](../decisions/0008-node-identity-and-names.md)）。同じ文書に書き続けると、よく使う名前空間（`ns_seq` が大きい）から、作ったばかりの共有フォルダー（`ns_seq` が小さい）へ移したファイルが「古い」として捨てられ、どの検索にも出ない。
- **共有の変更**：権限は照会の時に絞るので、索引を直さない。
- **プラン変更**：チームのプランへ上げたら、本文の索引を名前空間ごとにバックグラウンドで作る。下げたら、本文の文書に削除マーカーを付ける。

## 7. 作り直し

- 解析器か項目を変えたら、新しい番号の索引（`names-v<N+1>`）を作り、名前空間ごとに Aurora の現在のツリー（ジャーナルではなくツリーの一覧）から入れ、その時点の `ns_seq` を文書のバージョンにして `index_checkpoints` にも記録し、以後をジャーナルから追う。すべてが追いついたら別名（alias）を切り替える。
- 本文の作り直しは、S3 の抽出のテキストから入れる。抽出器のバージョンが変わったときだけ、抽出し直す。
- **リージョンを切り替えた後と、東京へ戻した後も、新しい番号の索引にする。** `index_checkpoints` は Aurora と一緒に大阪へコピーされるが、索引はコピーされない。前の番号のまま空の索引を使うと、すべて入れ終えたと読まれ、次に変わるまでファイルが検索に出ない。東京に残った索引には、大阪の間の変更が入っていない。失った変更の文書も、大きい番号で残っている。
- **大阪では、空から作らず、スナップショットから戻す**（2026-12-24 の PM の決定）。空から入れると 48 時間ほどかかる見込みである。
  - 平常から、OpenSearch の手動のスナップショットを 1 時間ごとに S3 の `search-snapshots` に取り、大阪へ CRR でコピーする。24 時間分を残す。
  - 戻すのは、失った範囲（`lost_since`）より前に始めたもののうち、いちばん新しいもの。後のものには、大阪にない変更が大きい番号で入っている。コピーが欠けていれば、1 つ前を使う。
  - スナップショットのマニフェストに、始めた時に **まだ索引に入れていなかった一番古い変更の時刻**（`behind_since`）を書く。`index_checkpoints` と `namespaces.ns_seq` を比べて求める。
  - 戻した索引に新しい番号を付け、`behind_since` から後の `ns_journal` を、時刻の順にすべての名前空間で読み直す。`index_checkpoints` は使わない。Aurora と一緒に複製されるので、スナップショットの後まで「入れ終えた」と書いてある。
  - 目安は 4 時間（X の題材と同じ。**未検証**）。`search-sizing-poc` と DR の訓練で測って決め直す。
  - 東京へ戻すときは計画作業なので、先に大阪のスナップショットから東京の索引を作り、追いついてから切り替える。
- S1 の量（名前 25 億文書）の作り直しの時間と大きさは `search-sizing-poc` で測る。目安は 48 時間以内。

## 8. 規模と S2

- S1：名前の索引 25 億文書。1 文書の大きさ（n-gram を含む）を 1 KB と見て、主の 2.5 TB、コピーを 1 つで 5 TB。シャードは 1 つ 30〜50 GB で、主のシャード 64。本文の索引はチームのプランの文書だけで、量は PoC で測る。すべて `search-sizing-poc` で確認する（本システムの見込み）。
- 書き込み：commit のピーク 5,000 件/秒に、1 件あたり平均 2 ノードの変更として、1 秒 1 万文書の更新。`bulk` で 1 回 1,000 文書にまとめる。
- S2：テナントの集合（コホート）ごとに索引を分け、`ns_directory`（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md)）にテナントの索引の位置を持つ。照会は、主体の読める名前空間の持ち主のテナントの索引だけを叩く。大きなチーム（10 万席）は専用索引にする。

## 9. 障害のときの振る舞い

| イベント | 起きること | 備え |
| --- | --- | --- |
| OpenSearch が落ちる | 検索が使えない | 検索だけを 503 にし、同期・一覧は続ける。Web は「検索が使えない」と出す。SLO は検索の SLI で見る |
| 索引の遅れ | 新しいファイルが出ない、消えたものが出る | 消えたものは確認し直しで落ちる。名前の索引の遅れの p95 が 10 分を超えたらチケット（[runbooks](../runbooks/README.md)） |
| 再確認の誤り | 漏れ | 応答の監査（抜き取りを `can()` に通し直す）。漏れの経路を `ops.search_enabled` で止め、前のイメージへ戻す |
| 子孫の書き直しの遅れ | フォルダーの中だけの検索に古い場所の結果。消したフォルダー内のファイルが候補に残る | 確認し直しで、範囲外と、見えないものを落とす |
| 抽出の失敗 | 本文が出ない | 名前の検索は出る。`failed` の理由ごとに数える |

## 10. data-model への項目

| 表・保存先 | 中身 | 主キー・索引 | 節 |
| --- | --- | --- | --- |
| `index_checkpoints`（名前空間の表） | `names_seq`、`content_seq`、`index_version`、`updated_at` | `(tenant_id, ns_id)` | 6、7 |
| `extracted_texts`（名前空間の表） | [previews-and-thumbnails.md](previews-and-thumbnails.md) の 12 節 | `(tenant_id, ns_id, rev_id)` | 4.2、5.3 |
| `ns_directory` に追加する列（S2） | `search_cohort` | — | 8 |
| OpenSearch | `names-v<N>`、`content-v<N>`、別名 `names`・`content` | 文書の ID は `{ns_id}:{node_id}`、routing は `tenant_id` | 4 |
| SQS | `index-names`（FIFO、グループは `ns_id`）、`index-descendants`、`text-extract-jobs` | — | 6 |

## 11. テスト

- **日本語の取りこぼしのテストセット**（E9 の合否基準）：1 文字の名前（「株」）、ひらがなとカタカナの揺れ（「ほうこく」と「ホウコク」）、全角と半角（「ＡＢＣ」と「ABC」、「ｶﾞ」と「ガ」）、NFD の名前、長音の揺れ（「サーバー」と「サーバ」）、複合語の部分（「議事録」の中の「事録」）、拡張子の中の一致、絵文字。照会と期待する結果の組を表にして、すべて当たることを確認する。
- **PROP-SRCH-001（読めないものを返さない）**：任意の名前空間・共有・退出・方針変更・索引の遅れの列で、検索結果（名前、パス、抜粋、件数の上限の扱い）に、主体の読めない名前空間のものが出ない。
- **PROP-SRCH-002（索引とツリーの一致）**：任意の書き込みの列の後、indexer が追いついたら、削除マーカーのない文書の集合が、削除されていないノードの集合と一致する（`node_id`、`ns_id`、`name`、`ancestor_ids`。本文の索引は、現在のリビジョンのテキストも）。書き込みの列には、保存直後のフォルダーの移動、フォルダーの削除と復元、番号の小さい名前空間への移動、移動と重なる本文の抽出を含める。
- **PROP-SRCH-003（古い更新で戻らない）**：任意の順序で合図とジャーナルを適用し、reader を遅らせ、書き込みを 60 秒より長く遅らせても、文書は最後の `ns_seq` の状態になる。消したノードの文書は戻らない。
- **PROP-SRCH-004（切り替え後）**：任意の時刻のスナップショット、indexer の遅れ、失う範囲の列で、戻して読み直した索引は、大阪のツリーと一致する。失った変更は残らない。
- 負荷：名前の検索 p99 1 秒、更新の遅れ p95 60 秒（`search-sizing-poc` と E13）。

## 12. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E9 | `search-sizing-poc` | 8 節の大きさ、4.3 節の解析の部品、作り直しの時間 |
| E9 | `search-names` | 4.1・4.3・5・6 節（ADR-0034。PROP-SRCH-001〜003、取りこぼしの集合） |
| E9 | `search-fulltext-team` | 4.2 節、6 節の本文の流れ。法務：L1 |
| E9 | `search-reindex` | 7 節（新しい Story の提案） |
| E13 | `search-snapshot-restore` | 7 節のスナップショットと、大阪での復元（PROP-SRCH-004） |
| E15 | `ocr-evaluation` | ADR-0035 の計測 |

## 13. 未解決の問い

### 決定

2026-10-09 の既定案。

- **索引の分け方**：名前と本文の 2 つの索引、テナントで経路（ADR-0034）。
- **権限**：読める名前空間で絞り、上位を Aurora で確認し直す（ADR-0034）。
- **更新**：outbox の合図とジャーナル、`ns_seq` を外部バージョンに（ADR-0034）。
- **パス**：索引に表示のパスを持たず、返す時に作る。
- **検索の正規化**：NFKC と case folding、ひらがなとカタカナを揃える（`name_key` より緩い）。
- **OCR**：E15 で測ってから（ADR-0035）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 本文の抽出と索引（中身を機械で読む処理）の同意と範囲 | **法務の確認待ち：L1** |
| OpenSearch での Kuromoji・ICU の使用、索引の大きさ、作り直しの時間 | `search-sizing-poc` |
| 大阪へ切り替えた後、検索を何時間で戻すか | スナップショットから戻すことは決めた（2026-12-24 の PM の決定。7 節）。時間は `search-sizing-poc` と DR の訓練で測って決める。目安は 4 時間 |
| 個人のプランの利用者が、チームの共有フォルダーの本文を検索できるか | 今は主体のプランで決める（個人のプランは名前だけ）。E9 の試用で見直す |
| 本家の検索範囲と振る舞い | 公式資料で確認しなかった（**未検証**） |
