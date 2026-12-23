# Search: ServiceNow

全体の検索（テーブルを横断する検索）、ナレッジの検索、カタログの検索、OpenSearch の索引と反映、日本語の解析器、ACL を効かせた検索、索引の鮮度を決める。

前提の決定は、検索に Amazon OpenSearch Service を使い、索引をセルごとに持ち、文書に `tenant_id` を入れて問い合わせに必ず付けること（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0002](../decisions/0002-tenancy-and-isolation.md)）、検索の出口は「索引の ACL の属性で絞った後、返す直前に各結果を判定の関数で確かめ直す。読めないフィールドの一致の強調を出さない」こと（[access-control.md](access-control.md) の 6.2 節の 9 行、[ADR-0012](../decisions/0012-acl-enforcement-at-every-exit.md)）、ナレッジは公開中のバージョンだけを索引に入れること（[knowledge.md](knowledge.md) の 6 節）である。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0043](../decisions/0043-japanese-analyzer-and-index-layout.md) | 日本語の解析器は Sudachi を既定にし、正規化の形（表記の揺れの吸収）と、未知の語のための 2 文字の n-gram の副フィールドを併せて持つ。索引はセルの OpenSearch のドメインに種類ごとの共有の索引を置き、`tenant_id` で経路を決める。テナントのフィールドは入れ子のフィールドの枠に入れ、フィールドの数を増やさない。辞書の更新は新しい索引への入れ直しと別名の切り替えで行う |
| [0044](../decisions/0044-acl-aware-search-and-index-freshness.md) | 検索は、行の ACL の述語のうち索引で表せる部分を OpenSearch の絞り込みにし、返す直前に DB で行の述語とフィールドの読み取りを確かめ直す。一致させるフィールドと強調は、見る人が読めるフィールドに限る。OpenSearch の総数を出さない。索引は outbox から、レコードのバージョンを外部のバージョンとして反映し、遅れを計測する |

この文書の決定表・性質は設計の草案である。ID は E9 の各変更の `spec.md` に移すときに確定する。

## 1. 目的と範囲

- 扱う：索引に入れるもの、索引の配置、日本語の解析、問い合わせの形、ACL の絞り込みと確かめ直し、強調、並べ替え、索引への反映と鮮度、索引の作り直し、検索の語の扱い。
- 扱わない：ナレッジの公開の範囲の規則（[knowledge.md](knowledge.md) の 6 節）、カタログの見える品目の集合（[service-catalog-and-requests.md](service-catalog-and-requests.md) の 6.1 節）、画面の検索の箱（[portal-and-ui.md](portal-and-ui.md)）、ACL の規則（[access-control.md](access-control.md)）。
- **検索は DB の代わりではない。** 正本は Aurora で、索引はいつでも DB から作り直せる写しである。リストの絞り込み（索引のある列）は DB で行い、全文と曖昧な一致だけを検索で行う。

## 2. 本家と外の資料（確かめたこと）

| 項目 | 内容 | 出典（2026-09-28 に確認） |
| --- | --- | --- |
| OpenSearch Service の日本語 | kuromoji と ICU はすべてのドメインに入っている。Sudachi は任意のプラグイン（`ZIP-PLUGIN` のパッケージ）で、日本語に勧められている。OpenSearch 1.3 以降 | [Plugins by engine version in Amazon OpenSearch Service](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/supported-plugins.html) |
| Sudachi の辞書の更新 | 辞書のファイルを関連付け直しても、すぐには効かない。次の blue/green のデプロイで効く。あるいは新しいパッケージで新しい索引を作って入れ直し、別名で切り替える | 同上 |
| Sudachi の提供 | 全リージョンで任意のプラグインとして使える。コンソールか `AssociatePackage` の API で関連付ける | [Amazon OpenSearch Service adds support for four new language analyzers](https://aws.amazon.com/about-aws/whats-new/2023/10/amazon-opensearch-four-language-analyzers/) |
| Sudachi の分割 | A（最も短い単位）、B（中くらい）、C（固有の名前の単位）の 3 つ。正規化の形のフィルターで表記の揺れを揃え、動詞・形容詞を基本の形にする。Apache-2.0 | [WorksApplications/elasticsearch-sudachi](https://github.com/WorksApplications/elasticsearch-sudachi) |
| kuromoji | 分割の方式は `normal`・`search`・`extended`。`search` は長い名詞を分け、元の複合語も同義語として持つ。既定の辞書は IPADIC | [kuromoji_tokenizer](https://www.elastic.co/docs/reference/elasticsearch/plugins/analysis-kuromoji-tokenizer)（Elasticsearch の文書。OpenSearch Service も kuromoji をすべてのドメインに入れる（[Plugins by engine version](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/supported-plugins.html)）。バージョンごとの細かな違いは未検証で、E9 `search-analyzer-evaluation` で確かめる）。`kuromoji_stemmer` は 4 文字以上のカタカナの語の末尾の長音（ー）を消す（[kuromoji_stemmer](https://www.elastic.co/docs/reference/elasticsearch/plugins/analysis-kuromoji-stemmer)） |
| シャードの大きさ | 検索の遅れが大事なときは 1 シャード 10〜30 GiB。1 ノードの JVM のヒープ 1 GiB あたり 25 シャードまで | [Choosing the number of shards](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/bp-sharding.html) |
| マルチテナント | 索引をテナントごとに分ける形と、共有する形と、その組み合わせがある | [Storing multi-tenant SaaS data with Amazon OpenSearch Service](https://aws.amazon.com/blogs/apn/storing-multi-tenant-saas-data-with-amazon-opensearch-service)（AWS のブログ。本文は取得できず、検索の結果の抜粋で確認。未検証で、形の選択は 5 節で自前に決める） |

- 本家の検索の基盤と ACL の効かせ方は、公開の資料で確かめられなかった（未検証。本家の振る舞いで、設計の前提ではない）。本家の全体の検索の名前と画面は写さない（[リポジトリ共通の ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）。

## 3. 索引に入れるもの

| 索引（種類） | 文書 | 入れるフィールド | 使う画面 |
| --- | --- | --- | --- |
| `task` | `task` の全クラスのレコード（進行中と完了。削除は除く） | 番号、短い説明、説明、状態、クラス、担当のグループ・担当者・依頼者の ID、CI の ID、作成・更新の時刻、索引の対象のテナントのフィールド、作業メモ・コメントの本文（下の注） | 全体の検索、担当者の類似のチケットの候補 |
| `kb` | 公開中のバージョン（`published`）だけ | 題名、本文（Markdown を文字列にしたもの）、キーワード、`kb_base_id`、`audience_id`、カテゴリ、評価の合計 | ナレッジの検索、ポータルの候補（[knowledge.md](knowledge.md)） |
| `catalog` | 公開中の品目のバージョン | 名前、説明、キーワード、カテゴリ、`audience_id` | ポータルのカタログの検索 |
| `ci` | `ci`（`retired` を含む。既定では出さない） | 名前、クラス、識別の値のうち表示してよいもの（シリアル番号、ホスト名、IP）、場所、所有のグループ | 全体の検索、参照の候補 |

- **作業メモとコメントは、`journal` の読み取りの規則（組み込み：作業メモは `agent` 以上）が違うので、文書の中で種類ごとに別のフィールドの枠に入れる**（4.3 節）。依頼者の検索で作業メモの語に一致させない。
- 添付ファイルの本文は MVP で索引に入れない（持ち越し）。
- 監査の履歴は入れない（履歴の検索は DB で行う）。
- テナントのテーブル（`custom_record`）は、管理者が「検索に入れる」を選んだテーブルだけを `task` と同じ形の索引 `record` に入れる。

## 4. 解析器（[ADR-0043](../decisions/0043-japanese-analyzer-and-index-layout.md)）

### 4.1 選定

| 観点 | Sudachi | kuromoji |
| --- | --- | --- |
| OpenSearch Service での扱い | 任意のプラグイン。関連付けが要る。「日本語に勧める」とされる | すべてのドメインに入っている |
| 表記の揺れ | 正規化の形（例：「サーバー」と「サーバ」、「問い合わせ」と「問合せ」を揃える。辞書の正規化の情報による） | 基本の形・読みのフィルターと、カタカナの末尾の長音を消す `kuromoji_stemmer` がある（「サーバー／サーバ」は揃う）。送り仮名・漢字の表記の揺れ（「問い合わせ／問合せ」）を揃える仕組みはない |
| 分割の単位 | A・B・C を選べる。索引は C（複合語を保つ）＋ A（短い単位）の併用ができる | `search` の方式で複合語を分け、元の語も持つ |
| 辞書 | 公式の辞書（小・中・大）。利用者の辞書 | IPADIC。利用者の辞書 |
| 辞書の更新 | 次の blue/green まで効かない。新しい索引への入れ直しで効かせる | 利用者の辞書は索引の設定なので、変えるには新しい索引への入れ直しが要る（未検証。E9 `search-analyzer-evaluation` で確かめる） |
| エンジンのバージョンとの結び付き | プラグインのパッケージが OpenSearch のバージョンごと。エンジンのバージョンを上げるときに、同じバージョンのパッケージが要る | 同梱 |

- **Sudachi を既定にする**（決定）。ITSM の文章は「サーバー／サーバ」「ログイン／ログオン」「問合せ／問い合わせ」のような表記の揺れが多く、正規化の形の効果が大きいと見込む。
- ただし、効果は E9 の評価で確かめる。評価のデータ（架空の社内のナレッジ 2,000 本と、実際の問い合わせを模した検索の語 300 と、正解の記事の組）で、Sudachi と kuromoji の nDCG@10 と再現率@20 を比べる。**Sudachi が kuromoji より低ければ、この決定を新しい ADR で置き換える**（[ADR-0043](../decisions/0043-japanese-analyzer-and-index-layout.md) の Confirmation）。
- 評価のデータに本物の社員の名前や本物の社内の文書を使わない（[AGENTS.md](../../AGENTS.md)）。

### 4.2 解析の組み立て

```
文字の前処理：ICU の正規化（NFKC、大文字・小文字を揃える）… 全角・半角の英数字の揺れを揃える
本文のフィールド（text）：
  ja     … Sudachi（分割 C）→ 正規化の形 → 品詞で助詞・助動詞を落とす → 止め語（組み込み＋テナント）
  ja_a   … Sudachi（分割 A）→ 正規化の形 → 同じ    … 複合語の部分での一致（「パスワード再設定」→「再設定」）
  bigram … CJK の 2 文字の n-gram               … 辞書にない語（製品の型番、社内の略語、誤字）の拾い上げ
  en     … 英語の標準の解析（語幹）             … 英語の文章
番号・識別の値（keyword）：大文字・小文字を揃えた完全一致と前方一致
```

- 問い合わせは `ja` と `ja_a` を主にし、`bigram` は重みを下げて足す（再現率の補い）。`en` は検索の語に英字が多いときに重みを上げる。
- 番号（`INC0001234`）と識別の値（ホスト名、シリアル番号）の完全一致は、最も高い重みにする（担当者は番号で探すことが多い）。
- 同義語は、テナントごとの同義語の一覧を問い合わせの時に展開する（索引の時に展開しない）。索引の解析器はセルで共通なので、テナントごとの索引の時の同義語を持てない。

### 4.3 辞書の更新

- Sudachi の辞書の更新（公式の辞書の新しいバージョン、組み込みの利用者の辞書の追加）は、新しいパッケージを作り、新しい索引（`task_v{n+1}`）に DB から入れ直し、別名（`task`）を切り替えてから古い索引を消す（5.4 節の作り直しと同じ手順）。
- テナントの利用者の辞書は MVP で持たない。テナントの語は同義語の一覧と `bigram` で拾う（持ち越し）。

## 5. 索引の配置（[ADR-0043](../decisions/0043-japanese-analyzer-and-index-layout.md)）

### 5.1 ドメインと索引

```
セルごとに 1 つの OpenSearch のドメイン（3 AZ、専用のマスター 3）
  索引：task_v{n}、kb_v{n}、catalog_v{n}、ci_v{n}、record_v{n}（別名で task などを指す）
  すべての文書：_routing = tenant_id、フィールド tenant_id（keyword）
専用のセル：専用のドメイン（他の顧客と共有しない。NFR-009）
```

- **テナントごとに索引を分けない。** S1 で 300 テナント、S3 で 3 万テナントに、種類ごとの索引を持つと、シャードの数が 1 ドメインの上限と JVM のヒープの目安（1 GiB あたり 25 シャード）を大きく超える（2 節）。
- `_routing = tenant_id` で、1 つのテナントの文書を 1 つのシャードに集める。問い合わせは同じ `routing` を付け、そのシャードだけを読む。大きなテナント（CI 500 万）が 1 つのシャードを大きくしすぎるときは、索引の設定 `routing_partition_size` で数シャードに広げる（E9・E10 の計測で決める）。
- **すべての問い合わせに `tenant_id` の絞り込みを付ける。** 問い合わせを組み立てる関数は 1 つで、`tenant_id` を引数に必須にする（型で強制する）。`routing` だけに頼らない（同じシャードに他のテナントもいる）。
- OpenSearch の細かなアクセス制御（文書の単位の権限）は使わない。Indexer と App の検索のロールは、そのセルの索引だけを読み書きする IAM の権限を持つ。テナントの分離は、上の必須の絞り込みと 6 節の DB での確かめ直しの 2 つで行う。

### 5.2 テナントのフィールド

- テナントのフィールドを索引のフィールドにすると、テナントの数 × フィールドの数で、索引のフィールドの数が OpenSearch の既定の上限（1 索引 1,000）を超える。
- **テナントのフィールドは、入れ子の枠に入れる。**

```
fields: nested [
  { fid: "<field_id>", kind: "text" | "keyword" | "journal_work_note" | "journal_comment",
    text: 解析する本文（ja / ja_a / bigram の副フィールド）, kw: 完全一致の値 }
]
```

- 組み込みの本文（短い説明、説明）と、作業メモ・コメントも同じ枠に入れる（`fid` は組み込みのフィールドの ID）。これで、6.3 節の「読めるフィールドだけに一致させる」を 1 つの形で書ける。
- 入れるのは、`string`・`text` の型で、管理者が「検索に入れる」を選んだテナントのフィールドだけ（1 テーブル 20 まで）。数・日付・参照のフィールドは索引に入れない（絞り込みは DB で行う）。

### 5.3 大きさ（S1、1 セル。初期見積もり）

| 索引 | 文書の数 | 1 文書 | 主の大きさ | シャード（主） |
| --- | --- | --- | --- | --- |
| `task` | 3,500 万（1 年分。セルに S1 の半分） | 約 3 KB（本文と作業メモの一部） | 約 110 GB | 6 |
| `ci` | 2,500 万 | 約 1 KB | 約 25 GB | 2 |
| `kb` | 10 万 | 約 8 KB | 約 1 GB | 1 |
| `catalog`、`record` | 数万 | — | 1 GB 未満 | 1 |

- 作業メモは、1 つのレコードの最新の 50 件、合計 32 KB までを入れる（長いレコードで文書を大きくしない）。それより古い作業メモの検索は、レコードの画面の中の検索で行う（DB）。
- レプリカ 1 で合計 約 280 GB。ノードの構成は [infrastructure.md](infrastructure.md) の 5 節。完了から 2 年を過ぎた `task` は索引から外す（DB には残る。持ち越し：古いレコードの検索の要望を見て）。

## 6. ACL を効かせた検索（[ADR-0044](../decisions/0044-acl-aware-search-and-index-freshness.md)）

### 6.1 流れ

```
検索（主体 P、語 q、種類 kind）
 1. 主体を解く（access-control の 3.4 節。acl_version でキャッシュ）
 2. 行の read の述語を、索引の絞り込みにコンパイルする（6.2 節）
      表せる部分 F_os と、表せない部分 R（なければ真）に分ける
 3. 読めるフィールドの集合 V を決める（ロールだけで決まる field の read。6.3 節）
 4. OpenSearch：tenant_id = T AND kind AND F_os AND nested(fields.fid ∈ V かつ語に一致)
      上位 N 件（N = 1 ページの件数 × 3、最大 150）の ID とバージョンと、V の中の強調を取る
 5. DB で確かめ直す（6.4 節）：
      SELECT id FROM <table> WHERE tenant_id = T AND id = ANY($ids) AND <行の read の述語（全体）>
      一致したフィールドについて、行ごとの field の read（レコードの条件を含む）を確かめる
 6. 確かめを通った行だけを、OpenSearch の順位の順に返す。強調は 3 と 5 を通ったフィールドだけ
 7. 1 ページに足りなければ、4 を次の N 件で繰り返す（最大 3 回）。それでも足りなければ、そこで止め「さらに探す」を出す
```

- **OpenSearch の総数（`hits.total`）を画面にも API にも出さない。** 総数は 5 の確かめの前の数で、読めない行を含む。出すのは「このページの結果」と「さらにあるか」だけにする。
- 集計（ファセット：状態ごとの件数など）は、OpenSearch の集計を使わない。必要なら、DB のリストの出口で数える（[portal-and-ui.md](portal-and-ui.md) の 4.5 節の上限付きの件数）。

### 6.2 行の述語のコンパイル

行の規則の条件は、SQL の述語にコンパイルできる形に限られている（[access-control.md](access-control.md) の 4.5 節）。そのうち索引で表せる部分を OpenSearch の絞り込みにする。

| 条件の要素 | OpenSearch での扱い |
| --- | --- |
| 索引に入れた型付きの列（クラス、状態、担当のグループ・担当者・依頼者の ID、CI の ID、`kb_base_id`、`audience_id`）と定数・主体の属性の比較 | `term`・`terms` の絞り込みに写す |
| `active`、時刻の `now` の相対の比較 | `term`・`range` に写す（`now` は要求の開始の時刻に固定） |
| 論理の結合（AND・OR・NOT） | `bool` に写す。ただし、表せない要素を含む枝は下の扱い |
| 1 段の参照のたどり（`assignment_group.manager = me`）、索引に入れていない列 | 表せない。AND の中なら R に回す（索引では真として扱い、DB で確かめる）。OR・NOT の中なら、その枝を含む式全体を R に回し、索引では `tenant_id` とクラスだけで絞る |

- 索引では「真として扱う」（広めに取る）方向にだけ近似する。狭める方向の近似はしない（読める行を落とさないため）。読めない行が 4 で混ざっても、5 で落ちる。
- 近似が大きい（R が主な絞り込みになる）テーブルでは、5 で多くの行が落ち、7 の繰り返しが増える。落ちた割合を計測し（quality の項目）、多ければ、その列を索引に入れる。
- 行の ACL の規則の変更は、索引を作り直さない。規則は問い合わせの時にコンパイルするからである（`acl_version` のキャッシュ）。

### 6.3 フィールドと強調

- **一致させるフィールドを、見る人が読めるフィールドに限る。** 3 の V は、フィールドの `read` の判定のうち、ロールだけで決まる（真の定数になる）フィールドの ID の集合である。V の外のフィールドの語には一致させない（入れ子の問い合わせの `fid ∈ V`）。
- レコードの条件で読めるかが変わるフィールド（例：「依頼者の会社が同じなら読める」）は、V に入れて一致させ、5 で行ごとに確かめる。読めない行では、そのフィールドの一致だけで結果に入った行を落とす（そのフィールド以外にも一致していれば残し、強調から外す）。
- こうするのは、「読めないフィールドにだけ一致した行が結果に出る」ことで、読めない値に語が含まれることを推測させないためである（PROP-ACL-004 の検索のバージョン）。
- 強調（ハイライト）は、入れ子の一致のうち、最終的に読めるフィールドの断片だけを返す。断片の長さは 150 文字まで。

### 6.4 DB での確かめ直し

- 確かめ直しは、リストの出口と同じ述語のコンパイラで作った SQL を、Aurora の reader で行う。1 回の検索で 1〜3 回の問い合わせ（ID の集合で引くので、索引の上で速い）。
- **索引の遅れと削除にも効く。** 索引に残っている削除済みのレコード、権限を外された後のレコード、索引のバージョンの古いレコードは、DB の今の値で判定されるので、結果に出ない。
- 強調の断片は、索引の時点の本文から作る。レコードの本文が索引の後に変わったとき、古い断片が出うる。断片を出すのは、索引のバージョン（6.5 節の外部のバージョン）が DB の `version` と等しい行だけにし、違えば断片を出さずに題名だけを出す。

### 6.5 ポータルとナレッジ

- ポータルの依頼者は、`requester` の組み込みの規則（DT-REQ-002、ナレッジの公開の範囲）で同じ流れを通る。ポータル用の別の検索を作らない。
- ナレッジの `audience` は主体の属性だけで評価できる（[service-catalog-and-requests.md](service-catalog-and-requests.md) の 6.1 節）。主体ごとに読める `audience_id` の集合をキャッシュし、`terms` の絞り込みにする。`kb` は 6.2 節の近似がほぼ要らない。
- カタログの検索は、見える品目の ID の集合（キャッシュ）を `terms` にする。

## 7. 索引への反映と鮮度（[ADR-0044](../decisions/0044-acl-aware-search-and-index-freshness.md)）

### 7.1 流れ

```
Record Service の保存 → outbox：record.changed（record_id, version, 変わったフィールドの ID）
   → Relay → SQS（セルごと。テナントの公平のため tenant_id をメッセージのグループの鍵にはしない）
   → Indexer：
       1. DB の reader から今の行を読む（version も）。reader の遅れで version が古ければ、少し待って読み直す（最大 3 回。なお古ければ writer から読む）
       2. OpenSearch に index（version_type = external、version = 行の version）
          行がなければ、削除の印だけの文書を index（version = 最後の version + 1）
```

- **外部のバージョンで、順序の逆転を防ぐ。** SQS の標準のキューは順序を保たず、同じレコードの 2 つの事象が逆に届きうる。OpenSearch は、今の文書のバージョンより小さいバージョンの書き込みを拒む（`version_conflict`）ので、古いバージョンで新しいバージョンを上書きしない。拒まれたら成功として捨てる。
- 事象の本文を索引に入れず、DB の今の行を読んで入れる。事象の重複・欠け・逆転があっても、最後の事象の処理で今の行になる。
- **文書に入れる値が変わったら、行の `version` を必ず上げる。** 別の表の値（ナレッジの評価の平均など）も同じ。上げないと、新しい値の書き込みが「同じバージョン」として拒まれる。
- **削除は、`deleted = true` だけを持ち本文のない文書で表し、7 日後に消す。** OpenSearch が消した文書のバージョンを覚えているのは 60 秒だけで（`index.gc_deletes`。[Delete document](https://docs.opensearch.org/latest/api-reference/document-apis/delete-document/)、2026-12-24 確認）、それより遅れた書き込みが、消した文書を戻す。
- ナレッジは、バージョンの状態が `published` になった・外れたことを事象にし、記事ごとに今の公開中のバージョンを入れる（なければ削除の印）。
- 一括の処理（取り込み、`bulk_job`）の大量の事象は、Indexer が `_bulk`（最大 500 件・5 MB）でまとめる。テナントごとの取り分（1 回の `_bulk` の中の 1 テナントの割合を 50% まで）で、1 テナントの大量の更新が他のテナントの反映を待たせないようにする。

> 2026-12-24 の注記：前は、削除で文書をすぐ消した。索引の対象でないフィールドだけの変更は捨てていたので、文書のバージョンが行に追いつかず、強調が出なくなり（6.4 節）、突き合わせ（7.3 節）が違いとして数えた。どちらでも、読めない行は 6.4 節の確かめ直しで出ない。

### 7.2 鮮度の目標

| 指標 | 定義 | 目標（案。正本は runbooks） |
| --- | --- | --- |
| 索引の遅れ | コミットの時刻から OpenSearch の反映（`refresh` の後、検索できる）まで | p95 5 秒、p99 30 秒 |
| 公開の遅れ（ナレッジ） | バージョンの公開のコミットから検索できるまで | p99 30 秒 |

- `refresh_interval` は 1 秒（既定）にする。書き込みが多い時間帯でも、検索できるまでの遅れを短くする。取り込みの一括の間は変えない（テナントの数が多く、1 テナントのための変更をしない）。
- 遅れは、Indexer が事象の中のコミットの時刻と、反映の完了の時刻の差を計測する（[observability.md](observability.md) の 3.2 節）。

### 7.3 突き合わせと作り直し

- **日次の突き合わせ**：テナントごとに、DB の `(id, version)` の抜き取り（1%、最大 1 万件）と、索引の同じ ID の外部のバージョンを比べる。違いがあれば、その ID を入れ直し、件数を記録する。違いが 0.1% を超えたら SEV3。索引からも同じ数の ID を抜き取り、DB に行がないものに削除の印を書く。
- **作り直し**：新しい索引 `*_v{n+1}` を作り、DB から全件を入れ、その間の事象は両方の索引に書く（Indexer は別名ではなく、2 つの具体の索引に書く）。全件の入れ直しが済み、突き合わせで違いがなければ、別名を切り替え、古い索引を消す。
- 作り直しの速さは、1 セルで 1 秒 5,000 文書を目安にする（`task` 3,500 万件で約 2 時間。未検証。E9 `index-reconcile-and-rebuild` と E12 `search-rebuild-drill` で計測）。

## 8. 検索の語

- 検索の語は、運用のログに残さない（個人の情報や機微な語を含みうる）。ポータルの事象にも語を入れない（[knowledge.md](knowledge.md) の 7.3 節）。
- 「よく検索されるのに記事がない語」の分析は、語を集計した形（テナント・日ごとに、結果が 0 件だった語の上位 100 と回数。5 回未満の語は捨てる）で持つ。個人に結び付けない（持ち越し：E9 の後。法務の L1 の結論を見て）。

## 9. 障害のときの振る舞い

| 障害 | 振る舞い |
| --- | --- |
| OpenSearch のドメインの障害 | 検索は 503 にし、画面は「検索は一時的に使えません。番号での検索とリストの絞り込みは使えます」を出す。番号の完全一致は DB で引く。リスト・フォームは影響を受けない。SEV2 |
| Indexer の停止・SQS の滞留 | 検索の結果が古くなる。6.4 節の確かめ直しで、削除・権限の変更は結果に出ない。遅れが 5 分を超えたら SEV3 |
| DB の reader の遅れ | 確かめ直しは reader で行うので、reader が遅れると、直前に権限を与えられた行が出ないことがある（読めない行は出ない側に倒れる）。reader の遅れが 1 秒を超えたら、確かめ直しを writer で行う |
| AZ の障害 | 3 AZ のドメインで、残る 2 AZ のレプリカで続ける |
| リージョンの障害 | 大阪には小さな待機のドメインだけを置き、索引は複製しない。切り替えの後、`kb` と `catalog` を先に DB から作り直し（数分。ポータルの自己解決を先に戻す）、`task`・`ci`・`record` は後から作り直す（数時間。未検証。E12 `search-rebuild-drill` で計測）（[infrastructure.md](infrastructure.md) の 6 節）。作り直しの間は全体の検索が使えない。東京へ戻すときも、東京に残った索引は使わず、空から作り直す |

## 10. セキュリティ

- テナントの分離は 2 重にする：問い合わせの必須の `tenant_id` の絞り込み（型で強制）と、DB（RLS の下）での確かめ直し。どちらか 1 つの誤りでは、他のテナントの行は返らない。
- ACL は、索引の近似の絞り込み（広めに取る）と、DB での確かめ直しの 2 段で効かせる。索引に ACL の規則を焼き込まない。
- 総数・ファセット・一致したフィールドの存在からの推測を閉じる（6.1・6.3 節）。
- 強調の断片は、今のバージョンの本文だけから出す（6.4 節）。
- OpenSearch のドメインは VPC の中に置き、アクセスのポリシーで Indexer と App のタスクのロールだけに限る。保存の暗号化はセルの KMS の鍵（[security.md](security.md) の 5 節）。
- 検索の語を記録しない（8 節）。

## 11. テスト

### 11.1 決定表

- DT-SRCH-001（6.2 節の条件の要素ごとの写し方。表せる・AND の中で表せない・OR の中で表せない）を、`spec.md` から読む表駆動テストにする。

### 11.2 性質ベーステスト（fast-check、Testcontainers の OpenSearch と PostgreSQL）

- **PROP-SRCH-001（検索は ACL を広げない）**：任意の ACL の規則・主体・レコード・語で、検索の結果の行の集合は、同じ主体のリストの出口で読める行の集合に含まれる。
- **PROP-SRCH-002（近似は読める行を落とさない）**：任意の行の述語で、索引の絞り込み F_os に合う行の集合は、行の述語に合う行の集合を含む。
- **PROP-SRCH-003（読めないフィールドだけの一致は出ない）**：任意のデータで、語が読めないフィールドの値にだけ含まれる行は、結果にも強調にも出ない。語が読めないフィールドにだけある 2 つのデータの集合で、結果は同じ。
- **PROP-SRCH-004（反映の順序）**：任意の保存の列と事象の重複・逆転・欠け（最後の事象は届く）で、最終の索引の文書のバージョンは DB の行のバージョンと等しい。行を消したら、本文のない文書だけが残る（削除の印の後に、古い書き込みがどれだけ遅れて届いても）。
- **PROP-SRCH-005（テナントの分離）**：任意の 2 テナントで、一方の主体の検索が他方の文書を返さない（索引の絞り込みを外したビルドでも、DB の確かめ直しで返らない）。

### 11.3 評価

- 4.1 節の解析器の評価（nDCG@10、再現率@20）。評価のデータは開発リポジトリに固定のバージョンで置く。解析器の設定を変える PR は、評価の値が下がらないことを CI で確かめる（[delivery.md](delivery.md) の 2 節）。
- 漏れの試験の検索の出口（[access-control.md](access-control.md) の 12.3 節）：読めないフィールドに「漏れの印」の語を入れ、その語で検索して、結果・強調・「さらにあるか」の印・応答の時間の差に出ないこと。

## 12. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E1 | `opensearch-domain-per-cell` | ドメイン、VPC、IAM、Sudachi のパッケージの関連付け（infrastructure と一緒に。同じ Story） |
| E9 | `search-analyzer-evaluation` | 4.1 節の評価のデータと比較、決定の確認 |
| E9 | `index-layout-and-mappings` | 4.2・5 節、入れ子のフィールドの枠、`routing` |
| E9 | `indexer-outbox-external-version` | 7.1 節（PROP-SRCH-004） |
| E9 | `acl-predicate-to-search-filter` | 6.2 節、DT-SRCH-001（PROP-SRCH-002） |
| E9 | `search-db-recheck-and-highlight` | 6.3・6.4 節（PROP-SRCH-001・003・005） |
| E9 | `knowledge-search-and-portal-suggest` | 6.5 節、ポータルの候補（knowledge と一緒に） |
| E9 | `index-reconcile-and-rebuild` | 7.3 節の突き合わせと作り直し、別名の切り替え |
| E9 | `search-leak-suite` | 11.3 節の漏れの試験 |
| E9 | `catalog-search` | カタログの検索（service-catalog-and-requests と一緒に） |
| E10 | `ci-search` | CI の索引と参照の候補 |
| E12 | `search-rebuild-drill` | 大阪での作り直しの時間の計測 |

## 13. 未解決の問い

### 決定（2026-09-28、既定案）

- **解析器は Sudachi を既定にし、E9 の評価で kuromoji に負ければ置き換える**（4.1 節、ADR-0043）。
- **テナントごとに索引を分けず、`routing = tenant_id` の共有の索引**（5.1 節）。
- **テナントのフィールドは入れ子の枠に入れる**（5.2 節）。
- **OpenSearch の総数とファセットを出さない**（6.1 節、ADR-0044）。
- **一致させるフィールドを読めるフィールドに限る**（6.3 節）。
- **索引には DB の今の行を外部のバージョンで入れる**（7.1 節）。
- **大阪には索引を複製せず、切り替えの後に `kb`・`catalog` から DB で作り直す**（9 節）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 大きなテナントの `routing_partition_size` | E9・E10 の計測 |
| 添付ファイルの本文の検索 | MVP の後。ウイルスの検査の後の本文の取り出し（[security.md](security.md)）と一緒に |
| テナントの利用者の辞書 | E9 の評価と顧客の要望を見て |
| 意味の検索（ベクトル）とナレッジの候補の改善 | 生成 AI の利用の方針（別の intent）の後 |
| 完了から 2 年を過ぎた `task` を索引から外すこと | E11 の後、古いレコードの検索の要望を見て |
| 検索の語の集計の分析 | E9 の後、法務の L1 を見て |
| OpenSearch の総数を出さないことが、担当者の使い勝手を下げないか | E9 の利用者の観察で QA と PM が確かめる |

## 14. quality.md・runbooks・data-model への項目

### quality.md

- 解析器の評価の値（nDCG@10、再現率@20）と、その推移。
- 検索の応答の時間の p95・p99（確かめ直しを含む）。
- 確かめ直しで落ちた行の割合（テーブル別）。多いと索引の近似が粗い兆し。
- 「さらに探す」の繰り返しの回数の分布。
- 索引の遅れの p95・p99、日次の突き合わせの違いの件数。
- 漏れの試験の検索の出口の結果：漏れ 0 件（K6）。

### runbooks

- `search-index-lag.md`：索引の遅れの警告の確かめ方（SQS の滞留、Indexer、OpenSearch の書き込みの拒否）と、Indexer の増やし方。
- `search-index-rebuild.md`：作り直しと別名の切り替えの手順、辞書の更新の手順。
- `opensearch-domain-degraded.md`：ドメインの赤・黄の状態の確かめ方と、検索の停止の告知。
- `search-reconcile-mismatch.md`：突き合わせの違いが多いときの調べ方。

### data-model（索引への追加の提案）

| 置き場所 | 中身 |
| --- | --- |
| OpenSearch `task_v{n}`、`ci_v{n}`、`kb_v{n}`、`catalog_v{n}`、`record_v{n}`（別名付き） | 3・5 節。`_routing = tenant_id`、外部のバージョン = 行の `version`。写しで、DB から作り直せる |
| Aurora `search_synonym`（テナントの同義語の一覧） | 4.2 節。メタデータ |
| Aurora `dict_table.searchable`、`dict_field.searchable` | 3・5.2 節。辞書の列（統合で data-dictionary-and-tables の 3.2 節に足した） |
| Aurora `search_reconcile_run` | 7.3 節。突き合わせの結果 |
| S3 Sudachi のパッケージ、評価のデータのバージョン | 4 節 |
