---
status: accepted
date: 2026-10-10
---

# ADR-0052: OpenSearch のドメインをポッドごとに 1 つ持ち、ポッドのショップの商品を 1 つの索引（別名付き）に入れ、`shop_id` で振り分ける。検索は `packages/search` の 1 つの関数だけが組み立て、必ず `shop_id` の絞り込みと振り分けを付け、結果の各件の `shop_id` を返す前に確認する。日本語は Sudachi の形態素解析と ICU の正規化、2-gram の欄、読みの欄を持つ。順序の入れ替えは `catalog_version` を外部バージョンにして防ぐ

## Context

- 検索は OpenSearch を汎用部品として使う（[ADR-0001](0001-platform-and-stack.md)）。検索は RLS で守れないので、鍵の先頭のショップと試験で守る（[ADR-0003](0003-tenancy-and-rls.md)）。
- ポッドあたり商品 125 万、ショップ 1.25 万（S1）。ショップごとの索引は数が多すぎる。
- Amazon OpenSearch Service は kuromoji と ICU を全ドメインに含み、Sudachi を任意の追加として日本語に推す。Sudachi の辞書の差し替えは blue/green の展開か索引の作り直しで効く（[Plugins by engine version](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/supported-plugins.html)、2026-10-10 に確認）。
- 商品の変更イベントは順序が入れ替わる（[ADR-0016](0016-collection-membership-and-catalog-events.md)）。

## Options

置き場所：

1. **ポッドごとのドメイン、ポッドに 1 つの索引、`shop_id` で振り分け**
2. 全体で 1 つのドメイン
3. ショップごとの索引

解析：

- a. **Sudachi ＋ ICU ＋ 2-gram ＋ 読み**
- b. kuromoji ＋ 2-gram
- c. 2-gram だけ

## Decision

1 と a を採用する。詳細は [search-and-recommendations.md](../architecture/search-and-recommendations.md) の 4・5 節。

- ドメインはポッドごと（障害の範囲をポッドに揃える）。索引 `products_v<n>` と別名 `products`、プライマリのシャード 3、レプリカ 1、`routing = shop_id`（1 つのショップは 1 つのシャード）。

> 2026-10-10 の注記：最初はプライマリのシャード 12・`routing_partition_size = 4` としたが、S1 のポッドの索引は 6 GB 前後で、12 に分けると 1 シャード 0.5 GB ほどと小さすぎる（目安は 10〜30 GB。[capacity.md](../architecture/capacity.md)）。プライマリのシャードを 3 にし、`routing_partition_size` を使わない（OpenSearch ではプライマリのシャード数より小さい値が要り、3 では分ける利点が小さい）。最大のショップ（商品 10 万）でも 1 シャードに収まる。S2 で専用ポッドを持つ大きなショップは、索引をポッドごとに作り直して見直す。
- 欄の数はショップによらず固定（オプションとメタフィールドは `名前=値` の keyword の配列）。
- 解析：ICU の NFKC → Sudachi（C の分割、正規化した形、品詞と止め語の除去）。子の欄に 2-gram と読み（カタカナ、前方一致の edge_ngram）。検索時はひらがなをカタカナにして読みの欄と照合する。
- 問い合わせは `searchProducts(ctx, query)` だけが作る。`shop_id` の term と `routing` は `ctx` からだけ。`query_string` を使わない。返す前に各件の `shop_id` を確認し、違う件は捨てて数える。
- `search-indexer` はイベントを受けたら正本を読み直し（リードレプリカがイベントの番号より古ければ、writer を読む）、`version_type=external_gte`・`version=catalog_version` で文書全体を書く。在庫の有無と売れた数の書き込みも、同じ形にする。部分の更新をしない。

> 2026-12-24 の注記：当初は `version_type=external` とし、在庫の有無（15 分ごと）と売れた数（日次）は部分の更新で書いていた。部分の更新は文書のバージョンを 1 つ進めるので（[Update document](https://docs.opensearch.org/latest/api-reference/document-apis/update-document/)、2026-12-24 に確認）、次の商品の変更が「古い」として捨てられ、販売を止めた商品が検索に出続けた。リードレプリカの遅れでも、最後の変更が入らなかった（使い捨てのモデルで確認した）。[メルカリの ADR-0018](../../../mercari/docs/decisions/0018-search-index-layout-and-japanese-analysis.md) と同じ形にした。

### 他の案を選ばなかった理由

- **2（全体で 1 つ）**：1 つのドメインの障害が全ショップの検索を止める。ポッドの外にショップのデータのコピーを置くことになる（[ADR-0002](0002-pods-and-shop-placement.md)）。
- **3（ショップごと）**：ポッドに 1.25 万の索引で、シャード数とクラスタの状態が大きくなりすぎる。
- **b（kuromoji）**：表記の揺れの正規化が弱い。AWS は日本語に Sudachi を推す。b は Sudachi が使えないときの代わりにする。
- **c（2-gram だけ）**：「京都」で「東京都」が当たるような誤りが多く、順位が悪い。

## Consequences

- 良くなること：検索が 1 シャードだけを読み、速い。分離が 1 つの関数と返す前の確認の 2 重になる。
- 引き受けるコスト：ポッドごとのドメインの最小の費用。辞書の更新に索引の作り直しが必要である（四半期に 1 回まで）。

## Confirmation

- プロパティベーステスト PROP-SRCH-001（分離）、PROP-SRCH-002（反映の順序）、PROP-SRCH-003（公開）。
- lint：`packages/search` の外で OpenSearch の問い合わせを作るコードを禁止する。
- 本番：返す前に捨てた件数（0 が目標、SEV1 の候補）。
