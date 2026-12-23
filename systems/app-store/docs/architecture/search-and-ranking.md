# Search and ranking: App Store

検索の索引、日本語の名前、順位の式、ランキング、似た名前の扱いの設計。全体像は [README.md](README.md) にある。原則は [ADR-0011](../decisions/0011-search-ranking-and-review-integrity.md) で決めた。この文書は、それを索引の形（[ADR-0079](../decisions/0079-search-index-per-storefront.md)）、式と信号の測り方（[ADR-0080](../decisions/0080-ranking-formula-and-usage-signal.md)）、ランキング（[ADR-0081](../decisions/0081-charts-window-and-contribution-caps.md)）に落とす。

## 1. 範囲

持つもの：

- 検索の索引、名前の鍵、問い合わせの組み立て、候補の語
- 順位の段と式、`ranking_weights` の束、公開する説明
- 無料と有料のランキング
- 検索とランキングに出す・出さないの決定表
- 使い続けた割合の札（`usage_ticket`）

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 出来事を数えるかどうか、数え直し、I0〜I3 の措置、評価の計算 | [ratings-and-reviews.md](ratings-and-reviews.md) |
| 名前と画面の、提出の時の審査。似たアプリの検出 | `review-pipeline`、`automated-analysis` |
| 掲載情報の改訂 | `app-catalog-and-submission` |
| A0〜A6 の措置 | `enforcement` |
| 年齢の区分ごとに、入れられるアプリ | `family-and-minors`（[ADR-0012](../decisions/0012-privacy-and-minors.md)） |
| 広告、編集の特集 | MVP の後（E19） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| K9 | 決めた 500 の問いで、正しいアプリが 3 位までに 95% |
| NFR-008 | サーバー側の p95 300 ms |
| NFR-003 | A1〜A3 の決定から 5 分以内に配信を止める。検索からは 60 秒以内に消す |

| ID | 要件 |
| --- | --- |
| REQ-SRCH-1 | 掲載情報の公開から検索に出るまで p95 60 秒。措置から結果に出なくなるまで p99 60 秒 |
| REQ-SRCH-2 | 名前の完全な一致は、一般の語を除いて、いつも先頭の段に置く |
| REQ-SRCH-3 | 順位の要素と、効き方の大きさの順を、開発者向けと利用者向けの頁に公開する。重みは公開しない |
| REQ-SRCH-4 | 支払いの道、料率、自社のアプリかどうかは、順位に効かない |
| REQ-SRCH-5 | 検索の順位を、利用者ごとに変えない |
| REQ-SRCH-6 | 検索の記録に残る語を、ほかの利用者に見せない |
| REQ-SRCH-7 | ランキングは 1 時間ごとに作り、作った時刻と数え方の説明を出す |

intent の守るべき振る舞いのうち、「自社のアプリも、同じ審査・同じ順位の式を通る」の順位の側を、この領域が持つ。

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 順位の要素 | 文字の一致（名前、副題、検索の語、主な分類）と、利用者の行動（ダウンロード、評価とレビューなど）。重みは書いていない | [App Store search](https://developer.apple.com/app-store/search/) |
| 公開の日、新しいアプリ | 公開の日も使うことがある。信号の足りない新しいアプリは自動で持ち上げ、信号が集まれば外す | [DSA の危険の評価の報告（2024-12）](https://www.apple.com/legal/dsa/20241212_app-store_risk-assessment-report_non-confidential.pdf)（欧州向け。日本でも同じかは**未検証**） |
| 自社のアプリ | 同じ算法と同じ要素を使うと書く | 同上 |
| 利用者ごとの順位 | 検索の結果は個人に合わせない。表示の一部は端末の上で変わる | 同上 |
| 手での上書き | 限られた場合に、結果からアプリを外す・足すことがある | 同上 |
| 名前と検索の語の長さ | 名前 2〜30 文字、副題 30 文字。検索の語は 100（頁により「文字」と「バイト」の表記が違う）。宣伝の一文は順位に効かない | [App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/)、[Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) |
| 措置（2025 年） | 検索から外したもの 約 7,800、ランキングから外したもの 約 11,500 | [不正の対策の発表（2026-05）](https://www.apple.com/newsroom/2026/05/the-app-store-stopped-over-2-point-2-billion-usd-in-fraudulent-transactions-in-2025/) |
| ランキングの窓 | 上位のランキングは、およそ過去 24 時間のダウンロードの多さで並べる | [DSA の危険の評価の報告（2025-11）](https://www.apple.com/legal/dsa/20251119_app-store_risk-assessment-report_non-confidential.pdf)（欧州向け。日本でも同じかは**未検証**） |
| ランキングの計算の式、要素の重み | 公式の資料で確かめられなかった | **未検証** |

本家との意図した違い：

- 新しいアプリを持ち上げず、中央の値に寄せる（ADR-0080）。
- ランキングの窓は 24 時間ではなく、7 日の減る重みにする（[ADR-0081](../decisions/0081-charts-window-and-contribution-caps.md)）。1 日だけの買った入手で上がりにくくするため。
- 結果に、手でアプリを足さない。外すのは、記録の残る I2 の措置だけにする。
- 売上のランキングを作らない（ADR-0081）。

## 4. 設計

### 4.1 索引（ADR-0079）

索引への書き込みと、措置の先回りの経路を示す。

```mermaid
flowchart LR
    cat[("Aurora catalog")] --> relay["relay（outbox）"]
    relay --> q["通常の待ち行列"]
    relay --> qp["優先の待ち行列<br/>措置・取り下げ"]
    q --> idx["search-indexer"]
    qp --> idx
    qp --> vis[("Valkey<br/>storefrontVisible の写し")]
    idx --> os[("OpenSearch<br/>apps_jp")]
    api["search-service"] --> os
    api --> vis
    client["端末のクライアント"] --> api
```

| 欄 | 中身 | 使い道 |
| --- | --- | --- |
| `app_id` | keyword | ID、同じ点の並べ |
| `name`、`subtitle` | text（`ja_c`・`ja_b`・`ja_bigram`） | 一致。名前の重みがいちばん大きい |
| `name_key`、`name_main_key` | keyword | 段の決定（DT-RNK-1） |
| `developer_name` | text | 開発者の名前での検索 |
| `keywords` | text（`ja_c`） | 開発者が付けた語。低い重み |
| `description` | text（`ja_c`） | ごく低い重み |
| `category_ids`、`age_band`、`price_kind` | keyword | 絞り込み |
| `acq_30d`、`usage_rate` | 数 | 使われ方の係数 |
| `rating_rank`、`rating_weight` | 数 | 評価の係数（順位用の値。[ratings-and-reviews.md](ratings-and-reviews.md) の 4.4 節） |
| `last_quality_update_at` | date | 更新の係数。R2 の審査を通ったビルドの公開だけで進む |
| `visibility` | keyword | 見える範囲の写し |
| `search_version` | long | 外部のバージョン |

- S1 の大きさ：5 万文書 × 約 20 KB ＝ 約 1 GB。主シャード 1、写し 2（3 つの AZ）。
- 集計の写し（`acq_30d` など）は 1 時間ごとに、値が 5% 以上動いたアプリだけを書く。
- 掲載情報の公開から検索に出るまでの時間は、メルカリの [search-and-discovery.md](../../../mercari/docs/architecture/search-and-discovery.md) の 4.4 節と同じ経路で、p95 60 秒の中に収まる。

### 4.2 問い合わせ

- `search-service` の `searchApps(ctx, query)` だけが問い合わせを作る。`ctx` は、国、年齢の区分、時刻、重みのバージョンを持つ。アカウントの ID を持たない。
- 入力は 100 文字まで。演算子として読まない。
- 一致の条件は、メルカリの `match_v1` を使う（語の一致か、名前の 2-gram の 75%）。1 文字の誤りは、名前の 2-gram で拾う。
- 絞り込みは、分類、無料・有料、年齢の区分。並べ替えは順位だけにする。評価の順や入手の順を出すと、操作の的が増える。
- 1 ページ 25 件、200 件まで。
- 入力の途中の候補は、公開中のアプリの名前（数えた入手が 100 以上）と分類の名前だけから出す。利用者の検索の語を使わない（REQ-SRCH-6）。
- **検索の履歴**は、本人が見て消せるもの（90 日。ADR-0012）として `search_history` に持つ。順位には使わない。品質の計測には、語と件数だけを、別々のアカウントが 20 以上の語に限って集計する。

### 4.3 段と、出す・出さない

名前と問い合わせの一致で段を決める（DT-RNK-1）。上の行から見て、最初に当たった行を使う。`q` は問い合わせに `appNameKey()` を当てたもの。

| 行 | 条件 | 段 |
| --- | --- | --- |
| 1 | `q` が `generic_terms` にある | 2（式だけで並べる） |
| 2 | `name_key` ＝ `q` | 1 |
| 3 | `name_main_key` ＝ `q` | 1 |
| 4 | `match_v1` で一致 | 2 |
| 5 | どれでもない | 出さない |

- 段 1 の中も、同じ式で並べる。`name_main_key` を持つ有名なアプリと、後から同じ名前を取った小さなアプリが両方当たれば、使われているほうが上に来る。
- 似た名前（段 1 のアプリの鍵を含むが等しくないもの）は、段 2 に落ちる。人気があっても、本物の上には来ない。
- 1 つの開発者のアプリは、段 2 の上位 25 件の中で 3 件までにする。同じ中身の作り直しで、画面を埋めさせない。開発者の名前で探したときは、この上限をかけない。

検索とランキングに出すかは、次の表で決める（DT-RNK-2）。どれか 1 つでも「出さない」なら出さない。

| 状態 | 検索 | 名前の完全な一致 | ランキング |
| --- | --- | --- | --- |
| 公開中で、措置なし | 出す | 出す | 出す |
| 公開の前、取り下げ、その国で売らない | 出さない | 出さない | 出さない |
| A0（段階のリリースの停止） | 出す | 出す | 出す |
| A1（新しい入手の停止） | 出さない | 出さない | 出さない |
| A2（指定のビルドの配信の停止） | 出す。前の正しいビルドがなければ出さない | 同左 | 同左 |
| A3〜A6 | 出さない | 出さない | 出さない |
| I1 | 出す | 出す | 出さない |
| I2 | 出さない | 出す | 出さない |
| 基準の審査だけを通ったもの（ほかのストアのアプリ。[ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md) の DT-OPN-1） | 出さない | 出さない | 出さない |
| 13 歳未満で、年齢の区分を超えるもの | 出さない | 出さない | 出さない |
| 13〜17 歳で、年齢の区分を超えるもの | 出す。保護者の承認が要ると示す | 同左 | 出さない |

- この表の結果は `storefrontVisible(app, ctx)` の 1 つの関数だけが計算する。国と措置の部分を Valkey に写し、年齢の部分は要求の時に当てる。
- A1 で消えたアプリも、本人の購入の履歴からは再取得できる（`enforcement` と `purchases-and-entitlements` の範囲）。

### 4.4 順位の式（ADR-0080）

式の形と意味を示す。**数字は説明のための例で、本番の値ではない。** 本番の値は `ranking_weights` の束に置き、公開しない。

```text
score  = text × usage × rating × fresh
text   = 欄ごとの重みをかけた BM25 の点
usage  = 0.6 + (0.7 × a + 0.3 × k)
         a = ln(1 + 30 日の数えた入手) ÷ ln(1 + 100,000)、1 で頭打ち
         k = K ÷ (2 × 分類の中央の値)、1 で頭打ち
         K = (続けた数 + 50 × 中央の値) ÷ (札の数 + 50)
rating = 0.85 + 0.3 × (R − 1) ÷ 4
         R = (重みつきの和 + 20 × 3.9) ÷ (重みの和 + 20)
fresh  = 1.03（90 日以内の更新）から 0.97（365 日より古い）まで直線
```

- 幅の比は、`usage` 2.67、`rating` 1.35、`fresh` 1.06。公開した順（文字、使われ方、評価、更新）を、この比で守る（PROP-RNK-4）。
- 同じ点は `app_id` の順にする。
- `legal.usage_signal` が空の間は `k` を 0.5 に固定する。
- `fresh` の幅を小さくするのは、中身のない更新で順位を買わせないためである。

### 4.5 例：「家計簿」と「そらメモ」の 2 つの検索

**一般の語「家計簿」。** `generic_terms` にあるので、名前が「家計簿」だけのアプリも段 2 で並ぶ。分類の使い続けた割合の中央の値を 0.30 と置く。

| | A | B | C |
| --- | --- | --- | --- |
| `text` | 11.0 | 13.0 | 12.0 |
| 30 日の入手 | 20,000 | 300 | 8,000 |
| 札の数、続けた数 | 4,000、1,400 | 240、90 | 1,600、240 |
| `a`、`k` | 0.860、0.582 | 0.496、0.603 | 0.781、0.258 |
| `usage` | 1.377 | 1.128 | 1.224 |
| 重みの和、平均 → `rating` | 2,500、4.5 → 1.112 | 40、4.2 → 1.083 | 900、3.2 → 1.016 |
| 更新からの日数 → `fresh` | 30 日 → 1.03 | 20 日 → 1.03 | 400 日 → 0.97 |
| **`score`** | **17.35** | **16.35** | **14.47** |

- B は入手が少ないが、名前がよく合い、使い続けられているので、C より上に来る。
- C が 5,000 件の偽の入手を買い、1 件も見つからなかったとしても、`score` は 14.82 になるだけで、順位は変わらない。`a` が対数であることと、使い続けた割合が別に効くことによる。

**名前「そらメモ」。** 小さな開発者のアプリ「そらメモ」（入手 200）と、後から出た「そらメモ PRO 無料ノート」（入手 3 万）がある。前者は `name_key` が等しく段 1、後者は区切りの記号がないので `name_main_key` も「そらメモ PRO 無料ノート」の鍵になり、段 2 に落ちる。点が高くても、本物の下に置く。

### 4.6 ランキング（ADR-0081）

毎時の作り方を示す。10 時 0 分までの出来事で作る回の例である。

```mermaid
gantt
    dateFormat HH:mm
    axisFormat %H:%M
    section 出来事
    10時までの入手 :a, 09:00, 60m
    遅れて届くものを待つ :b, after a, 5m
    section 計算
    上限と判断を当てて集計 :c, after b, 5m
    前の回との比べ :d, after c, 3m
    公開 :milestone, e, 10:15, 0m
```

- 集計は、`integrity_state` が `counted` の行だけを読む。判断の持ち主は [ratings-and-reviews.md](ratings-and-reviews.md) である。
- 公開の前に、前の回と比べる。上位 50 の半分以上が入れ替わったら、公開せずに前のものを出し、当番に知らせる。計算の誤りか、大きな操作の兆しである。
- 一覧は年齢の区分ごとに 3 つ作る（DT-RNK-2 の年齢の行を当てた後のもの）。順位の点は同じで、出さないものを抜いて繰り上げる。
- 端末は CDN から受け取る（5 分のキャッシュ）。措置で外れたアプリは、`storefrontVisible()` の写しから 1 分ごとに CDN の一覧を作り直して消す。順位は繰り上げる。

**例：端末の群れ。** ゲーム Z の本当の新しい入手は、直近 24 時間に 600、24〜72 時間に 0 とする。攻撃者が 900 台で 5 つずつアカウントを替え、4,500 件を足した。

| 段階 | 数えるもの | 点 |
| --- | --- | --- |
| 何もしない | 600 ＋ 4,500 | 5,100 |
| 1 端末 2 件の上限 | 600 ＋ 1,800 | 2,400 |
| 群れの規則が当たり `held` | 600 | 600 |
| 比べる相手：正しい人気のアプリ Y（24 時間に 2,600、24〜72 時間に 3,000） | 2,600 ＋ 900 | 3,500 |

上限だけでも Y を超えられない。規則が当たった後は、Z は本当の位置に戻る。Z の開発者への罰は、この数だけでは決めない（競合が仕掛けたものかもしれない）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| OpenSearch が使えない | p95、5xx | 名前の鍵の前方一致を `catalog` の読み出しの写しで引き、段 1 だけを返す。「結果が少ない」と示す | 索引を戻す。作り直しは S1 で 30 分以内 |
| Valkey が使えない | 接続の誤り | `catalog` の読み出しの写しで見える範囲を引く。引けなければ結果を返さない | 自動 |
| 索引への反映の遅れ | 待ち行列の最古の年齢 60 秒 | 措置は写しで効くので、出てはいけないものは出ない | タスクを足す |
| ランキングの計算の失敗 | 20 分を過ぎて公開がない | 前のものを出し続け、時刻を示す | 同じ入力から作り直す |
| 規則の誤りで正しい入手を多く除いた | 除いた率が 7 日の平均の 2 倍 | `ops.chart_publish_enabled` を止め、最後の正しい回を出す | 前の規則のバージョンで数え直す |
| 重みの束の署名が合わない | `search-service` の起動時の検査 | 前の束を使い続ける | 出し直す |

- ストアの検索が止まっても、入っているアプリと、手元の更新は動く（NFR-014）。

## 6. 上限

| 対象 | 値 |
| --- | --- |
| 検索の最大（S1） | 250 件/秒（想定。1 台が週 3 回、1 日 約 430 万回、最大は平均の 5 倍） |
| 1 端末の検索 | 1 分に 60 回。超えたら 429 |
| 結果の深さ | 200 件 |
| ランキングの長さ | 200 位 |
| 検索の語 | 100 文字 |
| `generic_terms` | 5,000 語。四半期ごとに見直す |

検索の回数の想定は、公開の後の実測で置き換える。

## 7. セキュリティ

- 名前・説明・検索の語は、開発者が書いた信用しない文字である。画面に出すときは文字として扱い、エージェントに渡すときはデータとして渡す（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 重みの束と規則は、T&S と検索の担当だけが読める。漏れれば操作が楽になるので、S3 の読み取りを記録する。
- `search-service` は、アカウントの ID を受け取らない。検索の履歴は `storefront-api` が別に書く。
- 検索の語をログに出さない。語は病気や信仰を示しうる。
- 順位の説明の頁と、実際の式の要素が一致することを、束を変えるたびに人が確かめる。順位の主な事項の開示の要否は、法務の L1・L10 の結論を待つ。

## 8. テスト

- 決定表：DT-RNK-1、DT-RNK-2、DT-RNK-3（ADR-0081）の全行。
- 性質：

| ID | 性質 |
| --- | --- |
| PROP-RNK-2 | 1 アカウント・1 端末・1 つの支払いの手段が動かせる量は、上限を超えない（ADR-0011） |
| PROP-RNK-3 | どんな点でも、段 1 のアプリは段 2 のアプリより上に来る |
| PROP-RNK-4 | 係数の幅の比は `usage` > `rating` > `fresh`。束がこれを破れば、読み込みを拒む |
| PROP-RNK-5 | `storefrontVisible()` が偽のアプリは、索引と CDN がどれだけ古くても、`search-service` の結果に出ない |
| PROP-RNK-6 | 支払いの道・料率・自社の印だけを変えても、検索とランキングの結果は同じ |

- 問いの集まり：500 の問い（名前 250、書き方の揺れ 100、用途の語 100、似た名前 50）。正しい答えは、QA と PM が合成のアプリと公開のカタログから決め、毎日測る。種類ごとにも 95% を見る。
- 操作の評価：端末の群れ、検索の語の詰め込み、名前の乗っ取り、中身のない更新。
- 障害の注入：OpenSearch の停止、Valkey の停止、待ち行列の 10 分の遅れ。

## 9. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E16 | `search-index-and-ranking` | 索引、名前の鍵、式、500 の問い |
| E16 | `charts` | `chart_runs`、上限、公開の前の比べ |
| E16 | `storefront-visibility` | DT-RNK-2、Valkey の写し、措置の優先の経路 |
| E16 | `usage-ticket` | 札の発行と 28 日の報告。L9 の結論まで閉じておく |
| E16 | `ranking-explanation-page` | 要素と順の公開の頁 |

## 10. 未決の問い（intent へ）

新しい PM の判断待ちはない。法務の L9 に、次の 1 文を足した（[intent.md](../intent.md)）。

- 使い続けた割合の札（アカウントと結ばない 1 ビットの報告）が、端末の利用の情報の取得として、同意や表示を要するか（ADR-0080）。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/search-and-ratings.md](data-model/search-and-ratings.md) に移した。下の表の案は、提案の記録である。

- **quality.md**：表駆動の一覧に DT-RNK を足す。領域の重点 G に、名前の乗っ取りと検索の語の詰め込みを足す。
- **runbooks**：`ops.chart_publish_enabled`（止めるだけ。最後の正しい回を出し続ける）。`ranking-manipulation.md` に、前の回との比べで止まったときの確かめ方を書く。SLI に、検索の可用性と、措置から消えるまでの時間を足す。
- **data-model**（`catalog`）：

| 表 | 主な列 |
| --- | --- |
| `app_search_state` | `app_id`、`storefront`、`search_version`、`name_key`、`name_main_key`、`acq_30d`、`usage_rate`、`last_quality_update_at` |
| `generic_terms` | `storefront`、`term_key`、`reason`、`version` |
| `ranking_weight_versions` | `version`、`bundle_hash`、`approved_by`、`active_from` |
| `chart_runs` | `chart_run_id`、`storefront`、`kind`、`category_id`、`as_of`、`rules_version`、`weights_version`、`status` |
| `chart_entries` | `chart_run_id`、`position`、`app_id`、`score` |
| `usage_tickets` | `ticket_hash`、`app_id`、`storefront`、`cohort_week`、`result`、`redeemed_week`（アカウントと端末の列を持たない） |
| `search_history` | `account_id`、`query`、`searched_at`。本人だけ。90 日 |

- **端末の手元の状態**：`usage_ticket`、直近 14 日に開いた日の数（アプリごと。送るのは 1 ビットだけ）。
