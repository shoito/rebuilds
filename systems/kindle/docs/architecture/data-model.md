# Data model: Kindle

本システムの状態の、置き場所と規約の正本。表の列の正本は [data-model/](data-model/) の 13 のファイルで、この文書は、規約、全体の ER 図、流れ、例、横断的な不変条件を持つ。領域の文書の「data-model」の項目は、提案の記録として残す。列が違うときは、ここが正である。振る舞いは領域の文書が、値（期間、上限、大きさ）は ADR が正である。

方針は 4 つである。

1. **1 つの表には、書き込み元を 1 つだけ決める。**
2. **「誰が何を読んだか」を、人の役割が読める所に置かない。** 読める所に何が残るかは、2 節に正直に書く。
3. **場所は文字で持つ。** ページの番号、割合、`pos` だけの列を、保存と同期に作らない（[ADR-0002](../decisions/0002-position-model.md)）。
4. **すべての表に、消した後に何が残るかを書く。**

この設計は、PoC でも法務の確認でもまだ確認していない。

## 1. ファイルの構成

| ファイル | 中身 | 表の数 |
| --- | --- | --- |
| [catalog-and-publishing.md](data-model/catalog-and-publishing.md) | 作品、版、発売時刻、店に出すコピー、値段、権利の根拠、審査 | 17 |
| [authors.md](data-model/authors.md) | 作者と出版社のアカウント、重要な操作の待ち | 4 |
| [reader-accounts.md](data-model/reader-accounts.md) | 読者のアカウント、サインイン、回復、待ちの印 | 8 |
| [content-and-packages.md](data-model/content-and-packages.md) | 内容のバージョン、対応表の一覧、変換、部分の記録 | 12 |
| [entitlements-and-licences.md](data-model/entitlements-and-licences.md) | 買った権利、借りた本、端末、ライセンス、本の鍵 | 8 |
| [withdrawals.md](data-model/withdrawals.md) | 停止フラグ、操作、申し立て | 4 |
| [reading-sync.md](data-model/reading-sync.md) | 位置、メモ、本棚のコピー | 8 |
| [metering-and-payouts.md](data-model/metering-and-payouts.md) | 読んだ範囲、枠、金額、印、`store_link` | 14 |
| [reference-data.md](data-model/reference-data.md) | 辞書、電子ペーパーの機種 | 4 |
| [privacy-and-legal.md](data-model/privacy-and-legal.md) | 削除依頼、作者に表示する区切り、`legal.*` | 8 |
| [operations.md](data-model/operations.md) | 案件、承認、監査、`outbox` | 9 |
| [object-stores.md](data-model/object-stores.md) | S3、マニフェスト、部分の中身、鍵、キュー、控え | — |
| [device-stores.md](data-model/device-stores.md) | 端末の 3 つの保存先、OS の保管、メモリ | — |

サーバーの表は 96 種類。`outbox` と `processed_events` は `rights` と `reading` に 1 つずつあるので、置く数は 98（`rights` 79、うち `store_link` 2、`signin` 8。`reading` 10。`metering` 9、うち `store_marks` 1）である。端末には、`user.sqlite` に 14、`cache.sqlite` に 3 の表がある。

## 2. 置き場所

### 2.1 誰が書き、運用者に読書が見えるか

「読書」は、どの本の、どこを、いつ読んだか、何を書き込んだかを指す。

| 保存先 | 書き込み元 | 中身 | 運用者に読書が見えるか |
| --- | --- | --- | --- |
| `rights` | 表ごとに 1 つの部品 | 作品、権利、端末、ライセンス、取り下げ、締めの状態、監査 | どこまで読んだかは**ない**。ただし、緊急の読み取り（O10。別の 2 人の承認、60 分）では、**買った本と借りた本の一覧が見える** |
| `rights` の `store_link` | 受け取り口。消すジョブは月の行を消すだけ | 読者と、支払いの番号・仮の ID の対応 | 見えない。O10 からも外す |
| `rights` の `signin` | `account-service` | 読者のメール、パスキー、セッション、回復 | 見えない。本の ID がない。O10 からも外す |
| `reading`（`store_sync`） | `reader-api` | 位置、メモ、本棚のコピー | 見えない。人の役割がない |
| `metering`（`store_meter`） | 受け取り口と締めの作業 | 仮の ID ごとの読んだ範囲と金額 | 見えない。人の役割がない |
| `metering`（`store_marks`） | 締めの作業 | 番号ごとの、数えたページ | 見えない。人の役割がない |
| S3 のパッケージ | `package-sealer` | 暗号化した本 | 読者の情報がない |
| 計測（`telemetry_*`） | 各部品 | 6 つの型 | 人と本を同じ行に持たない |
| 監査（`audit_entries` と `log-archive`） | 操作をした部品 | 誰が何を操作したか | 読者と本の組がない。組は案件の中だけ |
| バックアップ | AWS | 3 つのクラスタのコピー | 戻す役割は、戻した先を読めない |
| 端末 | その端末のアプリ | 本、位置、メモ、未送信の分 | 届かない |

- **審査、サポート、エージェントは、どの保存先でも読書を見られない。** サポートが見るのは、端末名と日付、本人が渡した記録だけである（[security.md](security.md) の DT-OPS の O8）。
- 「見えない」は、役割を作らないことと、保管ごとの KMS の鍵で守る。AWS の管理者の権限を持つ人が、役割を追加することまでは防げない。追加した事実が `log-archive` に残り、`security` が照合する（[ADR-0072](../decisions/0072-operator-permissions-and-audit.md)）。
- `membership_periods` と `loans` は O10 で見える。読み放題の会員が何を借りたかは、読書に近い。終わった行を消せるようにしたのは、このためである（[ADR-0048](../decisions/0048-loans-separate-and-erasable.md)）。

### 2.2 消した後に残るもの

[privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md) の DT-ERASE を表名で書いたもの。「退会後」は、求めてから 7 日の待ちが終わり、退会が始まった後を指す。残す期間はどれも仮で、**法務の確認待ち（L9）**。

| 表・保存先 | 「すべての記録」を消した後 | 退会後 |
| --- | --- | --- |
| `reading_positions`、`reading_states`、`reading_month_copies`、`annotation_ops` | なし（24 時間以内）。求めた後に読んだ分は残る | なし |
| `annotations` | **残る。** 読者が「メモも消す」を選んだときだけ消える | なし。事前に書き出しを勧める |
| `reader_sync_states` | 消した番号と時刻だけが残る | なし |
| `library_items`、`revision_choices` | 買った本の行は残る。終わった借りた本は消える | なし |
| `loans`（終わった行）と、その `licence_entries` | 異議の期間が終わった日に消える | 同左 |
| `meter_pseudonyms` | 異議の期間が終わった月から消える。まだの月は、終わった日に消える | 同左 |
| `meter_records`、`month_allotments`、`payout_lines` | 行は残るが、上の行が消えると**誰のものか分からない**。13 か月で消える | 同左 |
| `read_marks`、`payout_member_numbers` | **残る。** どの本のどのページを数えたかと、数えた月 | **残る。** 会員をやめてから 24 か月 |
| `entitlements`、注文 | 残る。買った本を読むために必要 | 決済側の決まり |
| `payout_totals`、`month_closes`、`author_stat_buckets` | 読者の行ではない | 同左 |
| `signin` の 8 表 | 残る。サインインに必要 | `reader_accounts` の番号と終わりの日時だけが残る |
| `erase_requests` | 消した事実だけが 40 日ほど残る | 同左 |
| バックアップ | 35 日で消える。戻したら、`erase_requests` でもう一度消す | 同左 |
| ほかの端末 | 次につながった時に消える。つながらない端末には残る | 同左 |

- 残るもののうち、読んだ本が人に結びつくのは `annotations`、`read_marks` と `payout_member_numbers` の組、買った本の一覧、の 3 つである。消す画面に、この 3 つを名前で書く。
- 1 冊だけを消したときは、その本の `reading_states` に、消した時刻だけの行が 180 日残る。つながっていない端末の古い位置を拒否するためである。消す画面に書く。
- `read_marks` を残すのは、同じページへ二重に支払わないためである。人の役割はこれを読めない。

### 2.3 持たないもの

読者の本名と住所、カード番号、作者の口座番号、本文を横断する検索用索引、検索した語、辞書で引いた語、障害の種類、ページをめくった時刻の列、部分鍵と本の鍵の平文。

**読者のアカウント**は [reader-accounts.md](data-model/reader-accounts.md) が持つ。ほかの表は `reader_id`（`uuid`）だけで指す。アカウント側が守る約束は 3 つ：番号を使い回さない、退会の通知を 1 回以上送る、認めたリクエストに `reader_id` を付ける。

## 3. 規約

### 3.1 ID

- サーバーの ID は UUIDv7。端末が作る `annotation_id` と `op_id` も UUIDv7 で、再送しても同じ値である。
- 版ごとの続き番号は整数：`content_rev`、`metadata_rev`、`sample_rev`、`release_no`。版をまたいで一意ではないので、いつも `edition_id` と組で書く。
- `block_id` は版の中の `bigint` で、`editions.next_block_id` から取り、使い回さない。
- 部分・マニフェスト・画像は、中身の SHA-256 が名前になる。
- `pseudonym_id` と `member_number` は 128 ビットの乱数。UUIDv7 を使わない。作った時刻が分かるためである。

### 3.2 値の型

- 時刻は `timestamptz`（UTC）。月と日は日本の時刻の `date` で、月はその月の 1 日で書く。発売時刻は `timestamptz`。
- お金は整数の円（`integer`、合計は `bigint`）。割合は万分率の整数で、列名を `_bp` で終える。浮動小数点を使わない。
- 状態は `text` と CHECK。変えるときは `version` か、前の状態を条件にして更新する。
- ページの範囲の集合は `int4multirange`。重なりの足し算と引き算を DB の型に任せる。
- 名前は複数形の snake_case。「版」は `edition`、内容のバージョンは `content_rev`。

### 3.3 `Anchor` の形

`jsonb` で持ち、次の 5 つの項目だけを許す（CHECK の関数）。

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `content_rev` | 整数 | 指した時の内容 |
| `block_id` | 整数 | まとまり |
| `offset` | 整数 | まとまりの中の、Unicode のコードポイントの番号 |
| `affinity` | `before`・`after` | 境目のどちらの文字か |
| `quote` | 前 16 文字、後 16 文字 | 移した先の確認。本文を含むので、ログに出さない |

- 移した先の `pos` と段（`exact`・`moved`・`nearest`・`lost`）は、どの表にも書かない。
- 範囲は `start_anchor` と `end_anchor` の 2 つで持つ。固定レイアウトの矩形は `rect` に追加する。

### 3.4 `reader_shard`

0〜255 の `smallint`。もとにする番号は、その保管が持つものだけにする（[ADR-0077](../decisions/0077-stage-up-criteria-and-reader-shards.md)）。

| 保管 | もと | 持つ表 |
| --- | --- | --- |
| `store_sync` | `reader_id` | 読者の行のすべて（`outbox` と `processed_events` を除く） |
| `store_meter` | `pseudonym_id`。`meter_receipts` は `receipt_digest` | `meter_receipts`、`meter_records`、`month_allotments`、`payout_lines` |
| `store_marks` | `member_number` | `read_marks` |
| `rights` | — | 持たない。S3 で読者側を分けるときに足す |

- 作者ごとの合計（`payout_totals` など）は持たない。読者で分ける行ではない。
- 同じ人でも、保管ごと・月ごとに違う組になる。組の番号で、仮の ID をつなげない。

### 3.5 見える範囲

- `reading` は行レベルの方針（RLS）で、リクエストの `reader_id` の行だけを表示する。`reader-api` のロールに、方針を外す権限を与えない。
- `rights` の作者側の表は、`author_account_id` と役割で絞る。
- 保管ごとに、スキーマ・役割・KMS の鍵を分ける（[ADR-0068](../decisions/0068-reading-stores-and-monthly-pseudonyms.md)）。
- クラスタをまたぐ外部キーと結合を作らない。同じクラスタの中では外部キーを付ける。例外は分割した大きな表（`package_parts`、`build_parts`）で、毎日の照合で確認する。

### 3.6 消し方

- 期間で消すジョブは `legal_values` の `legal.retention` の値で動く。値が空なら動かさない。本人が消す操作は、値がなくても動く。
- 月で分けた表は、分割ごと落とす。
- 「（案）」と書いた期間は、どの ADR にもない値である。9 節に集めた。
- 消したことを示す列（`deleted_at`）は、`annotations` のトゥームストーンにだけ使う。

### 3.7 クラスタをまたぐ通知

- 業務の行と同じトランザクションで `outbox` に書き、SQS で送る。受ける側は `processed_events` で 2 回目を捨てる。
- 中身は ID と番号だけ。題、本文、位置、メモを入れない。
- 順が必要なものは、行の番号（`source_version`）で古い通知を捨てる。
- `metering` への書き込みと締めは、この形を使わない。順は [ADR-0061](../decisions/0061-close-order-across-clusters.md) にある。

## 4. 全体の ER 図

線だけを描く。実線は同じクラスタの中、点線はクラスタかスキーマをまたぐ参照（外部キーなし）。

**作品から配るファイルまで**（`rights`）

```mermaid
erDiagram
    author_accounts ||--o{ works : "owns"
    works ||--|{ editions : "holds"
    editions ||--|{ release_schedules : "release time"
    editions ||--|{ listing_releases : "snapshots"
    editions ||--o{ rights_grants : "basis"
    editions ||--o{ availability_holds : "held by"
    withdrawal_operations ||--o{ availability_holds : "adds or ends"
    editions ||--|{ content_revisions : "content_rev"
    submissions ||--|{ conversion_jobs : "converted by"
    conversion_jobs }o--o| content_revisions : "creates"
    content_revisions ||--o{ revision_maps : "to_rev"
    content_revisions ||--|{ builds : "built as"
    builds ||--|{ build_parts : "manifest rows"
    build_parts }o--|| package_parts : "part_sha256"
```

**読者から、読む場所まで**（`rights` と `reading`）

```mermaid
erDiagram
    reader_accounts ||--|{ reader_passkeys : "signs in"
    reader_accounts ||--o{ reader_holds : "waits"
    reader_accounts ||..o{ entitlements : "reader_id"
    reader_accounts ||..o{ loans : "reader_id"
    reader_accounts ||..o{ devices : "reader_id"
    reader_accounts ||..o| reader_sync_states : "reader_id"
    entitlements }o--|| editions : "bought"
    loans }o--|| editions : "borrowed"
    devices ||--o{ licence_entries : "latest per book"
    licence_entries }o--|| editions : "for"
    content_revisions ||--|{ book_keys : "key_gen"
    entitlements ||..o| library_items : "copied by outbox"
    reader_sync_states ||--o{ reading_states : "change_seq"
    reading_states ||--|{ reading_positions : "computed from"
    reader_sync_states ||--o{ annotations : "change_seq"
    reader_sync_states ||--o{ library_items : "change_seq"
```

`reader_accounts` は `rights` の別のスキーマ `signin` にあり、外部キーを張らない。

**読んだ量から支払いまで**（`store_link`、`metering`、`rights`）

```mermaid
erDiagram
    payout_member_numbers ||--o{ meter_pseudonyms : "member_number"
    meter_pseudonyms ||..o{ meter_records : "pseudonym_id"
    payout_member_numbers ||..o{ read_marks : "member_number"
    meter_records }|--|| payout_lines : "counted into"
    month_allotments ||--|{ payout_lines : "split"
    payout_lines }|--|| payout_totals : "summed"
    payout_lines ||--o{ payout_holds : "held"
    payout_adjustments }o--|| payout_totals : "applied_month"
    payout_runs ||--|{ payout_totals : "run_id"
    month_closes ||..|| payout_runs : "run_id and hashes"
    month_closes ||--o{ approvals : "signed"
    payout_totals ||..|{ payout_statement_lines : "copied"
```

## 5. 主な流れ

### 5.1 本を開き、別の端末で続きを読む

```mermaid
sequenceDiagram
    participant A as 端末 A
    participant API as reader-api
    participant DB as reading
    participant B as 端末 B

    A->>A: reading_positions と outbox に書く
    A->>API: Anchor、通し番号、何ミリ秒前か（age_ms）
    API->>DB: reader_sync_states の行を固め、last_seq を増やす
    API->>DB: reading_positions を直し、reading_states を計算する
    API-->>A: 受け付けた op_id
    B->>API: 続きの番号 sync_epoch と change_seq
    API-->>B: reading_states の resume_anchor
    B->>B: 必要なら revmap で移し、その文字を含むページを開く
```

| 順 | 引く行 | 引く鍵 |
| --- | --- | --- |
| 1 | 端末 A の `reading_positions` | 版、`read_round` |
| 2 | `reading_positions` | `(reader_id, edition_id, device_id, read_round)` |
| 3 | `reading_states` | `(reader_id, change_seq)` |
| 4 | 端末 B の `library_items.current_content_rev` | 版 |
| 5 | `pos_table`、`text`、内容が違えば `revmap` の部分 | マニフェストの中の名前 |
| 6 | 端末 B の `page_breaks` | `layout_key`。なければ組み直す |

### 5.2 例：文字を大きくした後と、改訂の後

自作の短い話「渡し船」を使う。例を短くするため、本文はこれだけで、画面は 4 行とする。

| まとまり | `pos`（内容 1） | 本文（内容 1） | `pos`（内容 2） |
| --- | --- | --- | --- |
| b1（見出し） | 0–4 | 一　渡し船 | 0–4 |
| b2 | 5–25 | 朝の渡し船は、霧が晴れるまで岸を離れない。 | 5–29。「朝**いちばん**の渡し船は…」に変わった |
| b3 | 26–48 | 船頭は櫂を膝に置き、向こう岸の鐘を数えていた。 | 30–52 |
| b4 | 49–74 | 七つ目の鐘が鳴ったとき、霧の中に小さな灯がともった。 | 53–78 |

**1. 位置を書く。** 端末 A は 1 行 14 字で読んでいる。1 回めくると、2 画面目の先頭は `pos` 39 の「岸」になる。段落の途中の文字である。

```
reading_positions（端末 A、read_round 1）
  last_anchor = { content_rev: 1, block_id: 3, offset: 13, affinity: after,
                  quote: 前「ない。船頭は櫂を膝に置き、向こう」 後「岸の鐘を数えていた。七つ目の鐘が」 }
```

`reading_states.resume_anchor` に同じ値が入る。`pos` の 39 は、どの行にも書かない。

**2. 文字を大きくする。端末 B で開く。** どちらも 1 行 9 字とする。《》は保存した文字、□ は字下げ。

| 元の画面（1 行 14 字、`pos` 39–74） | 大きな文字の画面（1 行 9 字、`pos` 26–56） |
| --- | --- |
| 《岸》の鐘を数えていた。 | □船頭は櫂を膝に置 |
| □七つ目の鐘が鳴ったとき、霧 | き、向こう《岸》の鐘を |
| の中に小さな灯がともった。 | 数えていた。 |
| | □七つ目の鐘が鳴っ |

- 使った行：`resume_anchor` → `pos_table`（b3 は 26 から。26＋13＝39）→ `page_breaks` の大きな文字の行（39 を含むページは 26 から始まる）。
- 端末 A が文字を大きくしただけなら、`reading_positions` は変わらない。新しい `page_breaks` の行ができるだけである。何度変えても、位置はずれない。
- 開いた先頭は 26 で、39 は 2 行目にある。それでも位置を 26 に書き換えない。書き換えるのは、読者がめくったときだけである。

**3. 改訂が届く。** 作者が b2 に「いちばん」の 4 文字を足し、内容 2 になった。話が短いので、変わった割合は 8 ÷ 148 で約 5% あり、種類は「変更」になる（[ADR-0049](../decisions/0049-revision-kind-from-measured-diff.md)）。端末 B の読者だけが、新しい内容を受け入れた。

| 使う行・部分 | 値 |
| --- | --- |
| `content_revisions` | 内容 2。`pos_count` 79。`kind` は `change`、`changed_ratio_bp` は 540 |
| 端末 B の `library_items` | `current_content_rev` が 2、`previous_content_rev` が 1 |
| `content_rev_usages` | `(版, 1, anchor)` があるので、内容 1 からの表を作る |
| `revision_maps` | `from_rev` 1、`to_rev` 2、`exact_bp` 10000 |
| `revmap` の部分 | `copy` 0–5 → 0–5、間に 6–9「いちばん」が入る、`copy` 6–74 → 10–78 |
| マニフェストと `pos_table`（内容 2） | b3 は 30 から |
| 端末 B の `page_breaks` | 内容 2 の `layout_key` の行。2 画面目は 30–60 |

- 39 は 2 つ目の区間にあり、`exact` で 43 へ移る。43 は b3 の 13 番目（30＋13）で、同じ「岸」である。`quote` の前後 16 文字も合う。
- 端末 B の 2 画面目（1 行 9 字）は 30 から始まり、2 行目は「き、向こう《岸》の鐘を」になる。**改訂の前と同じ行が同じ所に出る。**
- サーバーの `resume_anchor` は `content_rev: 1` のままである。端末 B がめくると、初めて `content_rev: 2` の `Anchor` が書かれる。まだ内容 1 の端末 A は、同じ表を逆に引いて 39 に戻す。

指した文が消えた改訂では、行 `nearest` か `lost` になる。その例は [position-model.md](position-model.md) の 4.6 節にある。

### 5.3 買ってから開くまで

| 順 | 部品 | 書く行 |
| --- | --- | --- |
| 1 | 決済の通知の受け口 | `entitlements`、`order_disclosures`、`outbox` |
| 2 | `reader-api` | `library_items`（本棚に出る） |
| 3 | `licence-service` | `release_schedules` を読み、`availability_holds` を確認し、`book_keys` を開く。`devices.last_entry_seq` を増やし、`licence_entries` を直す |
| 4 | 端末 | `licences`、`parts/<hash>`、`library_items.current_content_rev` |

2 が遅れても、3 は動く。`library_items` はコピーで、読めるかどうかの判定に使わない。

### 5.4 改訂と取り下げ

```mermaid
flowchart LR
    sub["submissions"] --> job["conversion_jobs"]
    job --> rev["content_revisions"]
    rev --> map["revision_maps"]
    rev --> build["builds<br/>osaka_ready_at を待つ"]
    build --> rel["listing_releases が live"]
    rel --> roll["rollout_percent<br/>5、25、100"]
    roll --> choice["revision_choices<br/>届けるか、聞くか"]
    claim["rights_claims"] --> op["withdrawal_operations"]
    op --> appr["approvals<br/>content_hash への署名"]
    appr --> hold["availability_holds"]
    hold --> lic["licence_entries の stop<br/>W4 の利用の範囲だけ"]
```

- 改訂では、前の `builds` を 90 日残す。戻すときは新しい `content_rev` を作らず、広げるのを止める。
- 取り下げを戻すときは、停止フラグの `ended_at` を入れる。`entitlements` を触っていないので、読者ごとの復元はない。

### 5.5 読んだ量から支払いまで

| 順 | 部品 | 書く行 |
| --- | --- | --- |
| 1 | 端末 | `meter_queue` |
| 2 | 受け取り口 | `meter_receipts`、`meter_pseudonyms`（月の初めての 1 回）、`meter_records` |
| 3 | 締めの作業 | `payout_runs`、`month_allotments`、`payout_lines`、`payout_holds`、`payout_totals` |
| 4 | PM と QA | `approvals` |
| 5 | 締めの作業 | `payout_runs.sealed_at` と `read_marks`、次に `payout_statement_lines`、台帳 |
| 6 | `reader-api` | `reading_month_copies` |

1 つの支払いの額は、`payout_statement_lines` → `month_closes` → `payout_totals` → `payout_lines` → `month_allotments` と `meter_records` の順にたどれる。**どの行にも読者の ID はなく、仮の ID で止まる。** 値の入った例は [metering-and-payouts.md](data-model/metering-and-payouts.md) の 4 節にある。

## 6. 横断的な不変条件

| # | 不変条件 | 守る所 | 確認方法 |
| --- | --- | --- | --- |
| I1 | 買った本のライセンスに期限がない | `licence_entries` の CHECK | DT-LIC |
| I2 | 発売時刻より前に、鍵を渡さない | `release_schedules` を 2 つの部品が別に読む | ADR-0047 の試験 |
| I3 | 同じ `content_rev` の正本の文字列は変わらない | `content_revisions.canonical_sha256`、`builds` の書き込み | PROP-POS-001 |
| I4 | 位置とメモの `content_rev` から、最新への表がある | `content_rev_usages`、公開前の確認 | 毎日の照合 |
| I5 | 見た目の変更で、`reading_positions` が変わらない | `reader-session` | PROP-POS |
| I6 | 読者の操作なしに `annotations` の行が減らない | `deleted_at` を書ける操作は 2 つ（消す、記録を消す） | `annotation_count` の照合 |
| I7 | 販売を止める印が利用を止めない | `availability_holds.use_scope` は W4 だけ | DT-WD |
| I8 | `metering` のどの列にも `reader_id` がない | スキーマの検査（列名と型） | CI |
| I9 | 記録を消した後、どの端末からも古い記録が戻らない。消すと選んでいないメモは、未送信のものも残る | `reader_sync_states` と `reading_states` の `erased_at`。それより前の位置を端末もサーバーも受け付けない。切り替え後は、終わった依頼をもう一度行う | PROP-ERASE に、消した後の切り替えを追加する |
| I10 | 消した月のコピーが締め後に作られない | 締めの作業が `erase_requests` を見て、求めた月までの分を送らない | PROP-ERASE |
| I11 | 同じ会員の同じページに、2 回払わない | `read_marks`、`already_counted_pages` | ADR-0058 の試験 |
| I12 | 会員の枠が会費（税抜き）を超えない | `month_allotments` の CHECK | PROP-PAY |
| I13 | 封をした月の行が変わらない | `payout_runs.sealed_at` のトリガー | 障害注入（ADR-0061） |
| I14 | 監査に読者と本の組がない | `audit_entries` の CHECK | PROP-SEC-003 |
| I15 | 大阪にそろう前の内容を公開しない | `builds.osaka_ready_at` の CHECK | 切り替えの訓練 |
| I16 | 部分鍵がマニフェストのほかにない | `package_parts` に列がない。漏れの走査 | 毎日の走査 |
| I17 | 弱い回復で登録した端末に、`history_after` の前は、位置・メモ・隠した本を返さない | `reader-api` が端末の行を見る。読めなければ返さない | PROP-RECOVER-002 |
| I18 | 回復・取り消し・ロックで、`entitlements` と `annotations` の行が減らない | `account-service` に、その 2 表を書く権限がない | PROP-RECOVER-003 |

## 7. この工程で決めたこと

| # | 項目 | 決めたこと | 理由 |
| --- | --- | --- | --- |
| N1 | 端末の未送信範囲 | `meter_queue` | 読んだ範囲の正本ではなく、送る列である |
| N2 | 端末とサーバーの位置 | どちらも `reading_positions` | 同じ記録の複製である。端末は自分の行だけを持つ |
| N3 | 内容のバージョンの表 | `content_revisions` の 1 つ。`osaka_ready_at` は `builds` に置く | コピーがそろうのは、変換の結果ごとである。作り直しでも公開を待つ |
| N4 | 借りた本 | `loans` が正本。期限は `licence_entries.valid_until` だけ（[ADR-0048](../decisions/0048-loans-separate-and-erasable.md)） | 消さない表に、読んだ本の一覧をためない |
| N5 | 発売時刻 | `release_schedules` が正本。`editions` に列を持たない | 変更の跡が残り、切り替え後に比べられる |
| N6 | 承認の署名 | `approvals` の 1 つの表 | 取り下げ、締め、法令の値、鍵、作り直しが同じ形の署名を使う |
| N7 | ラップした部分鍵 | 署名したマニフェストの中だけ | [ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md) のとおり。替える場所が 1 つになる |
| N8 | `store_link` | `rights` の別のスキーマ・役割・KMS の鍵。読めるのは受け取り口と締めの作業だけ | [ADR-0068](../decisions/0068-reading-stores-and-monthly-pseudonyms.md)、[ADR-0072](../decisions/0072-operator-permissions-and-audit.md) |
| N9 | 締めの順 | `metering` を先に確定し、`rights` の状態を後から進める（[ADR-0061](../decisions/0061-close-order-across-clusters.md)） | どこで落ちても、同じ段階からやり直せる |
| N10 | `reader_shard` | 3.4 節の表 | [ADR-0077](../decisions/0077-stage-up-criteria-and-reader-shards.md) |
| N11 | 表名 | 複数形 | 1 つの規則にする |

## 8. 段階ごとの変化

| 項目 | S1 | S2 | S3 |
| --- | --- | --- | --- |
| `reading` | 1 クラスタ。`reading_positions` 約 600 万行 | `reader_shard` で 4 つに分ける | 読者のセル |
| `metering` | 1 クラスタ。`meter_records` 月 180 万行 | 2 つに分ける。月 1,800 万行 | 月 1 億行を超える。セルごとに締め、合計を足す |
| `rights` | 1 クラスタ | リードレプリカを追加する | 読者側（`entitlements`、`loans`、`devices`、`licence_entries`）をセルに分ける |
| パッケージ | 約 23 TB、部分 約 2,600 万 | 10 倍 | 作品の表はすべてのセルにコピーする |

量の計算（S1）：手に入れる本は 50 万人 × 月 3 冊で 150 万。うち購入を 120 万、貸し出しを 30 万と置いた（想定）。漫画の部分は 4 万作品 × 180 ページ × 3 組で約 2,200 万、文字の本は 6 万作品 × 約 60 個で約 400 万。

## 9. 持ち越し

| 項目 | 現在の置き方 | 決める人 |
| --- | --- | --- |
| 「（案）」と書いた保持期間（端末、辞書パック、入稿の一覧、書き出しなど） | 表の値を使う（2026-12-23 に PM が決定。PM-168）。読者の行は `legal.retention` に追加する | 法務（L9。読者の行だけ） |
| 貸し出しの行を消す時期 | ADR-0048 の暫定値 | 法務（L9） |
| 本文の重なりの印の間引き（256 に 1 つ） | 仮。見つける率を `text_fingerprints` の PoC で測る | QA |
| サインインの表の保持期間 | [reader-accounts.md](data-model/reader-accounts.md) の（案） | 法務（L9） |
| `content_rev_usages` を 1 日 1 回にしてよいか | 公開前に、もう一度だけ集める | Dev |

## 10. 領域の文書・ADR との食い違い

| # | 食い違い | 直し方 |
| --- | --- | --- |
| G1 | 落とした文字の理由コードを、位置とパッケージの 2 つの文書が、互いに相手が正本だと書いていた。コードも違った | 何を入れるかは DT-POS-001、コードは [book-package-and-conversion.md](book-package-and-conversion.md) の 4.2 節を正とし、名前を揃えた |
| G2 | [ADR-0068](../decisions/0068-reading-stores-and-monthly-pseudonyms.md) の `store_sync` の中身は「位置、ハイライト、メモ」だけ。本棚のコピー、改訂の選択、月のコピーも置く | 決定は変わらない。この文書のマニフェストが正 |
| G3 | [ADR-0040](../decisions/0040-state-based-sync-with-per-reader-sequence.md) は、理由 `erased` のときだけ端末の記録を消す。消した後に大阪へ切り替わると、理由が上書きされ、つながっていなかった端末が古い記録を送り戻す | `erased_epoch` の列を追加した（I9） |
| G4 | [ADR-0044](../decisions/0044-entitlements-separate-from-licences.md) は、権利を「買った・借りた」の 1 つで書く | ADR-0048 で分けた。買った権利の決定は変わらない |
| G5 | 監視用会員の印が月の行（`meter_pseudonyms`）にあった | 会員ごとの性質なので `payout_member_numbers.excluded` へ移した |
| G6 | DT-ERASE に、借りた本と、借りた本の本棚のコピーの行がない | ADR-0048 の行を足した |
