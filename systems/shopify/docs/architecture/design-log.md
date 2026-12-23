# Design log: Shopify

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-10：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも領域の文書の工程と E1〜E18 の PoC・試験で覆りうる。

- **ポッドの範囲**：アプリのサービスまで含む完全なセル。本家（アプリのサーバーを共有）と違う。DB の接続の数と、うるさい隣人の影響をポッドに閉じる（[ADR-0002](../decisions/0002-pods-and-shop-placement.md)）。
- **ショップの移し替え**：自前の `shop-mover`（PostgreSQL の論理デコード）。Ghostferry は MySQL 向けで、核の設計を自前にするため使わない（[ADR-0002](../decisions/0002-pods-and-shop-placement.md)）。
- **在庫を引き当てる時点**：支払いの開始（チェックアウトの送信）。カートに入れた時点では引き当てない。期限は通常 15 分、フラッシュセールのショップは 10 分（[ADR-0004](../decisions/0004-inventory-reservation-model.md)）。
- **熱い品目**：在庫を枠の行に分ける（既定 1、フラッシュセールの品目は 32）。Valkey で数えて正本にする案は、障害のときに売り越すので外した（[ADR-0004](../decisions/0004-inventory-reservation-model.md)）。
- **非同期の決済（コンビニ払い・銀行振込）**：支払いの番号を出した時点で「支払い待ち」の注文を作り、在庫を確定する。支払いの期限（提供者の設定。既定 3 日）を過ぎたら注文を取り消し、在庫を戻す（payments-integration の領域）。
- **売上の確定の時点**：既定は注文の作成と同時の自動の確定。事業者は「発送の時に確定」を選べる（オーソリの期限は提供者の値）。
- **待合室**：自前（CloudFront Functions の許可証の確かめと、`waiting-room` の列）。開始の前に来た人は乱数で並べ、以後は来た順（flash-sales-and-queueing の領域）。
- **ボット対策**：AWS WAF の Bot Control と CAPTCHA・Challenge の動作を使い、許可証、1 人あたりの数の上限、重複の検出は自前。外部のチャレンジの提供者は E13 の選定で比べる。
- **ストアフロントの描画の場所**：東京の元（Fargate）で描画し、エッジでキャッシュする。エッジでの描画（Lambda@Edge）は、日本の買い手には東京からの往復が短く、利点が小さいので外した。
- **キャッシュの無効化**：ショップ（大きなショップは商品・コレクション）の世代の番号をキャッシュの鍵に入れ、KeyValueStore で配る。CloudFront の無効化の API はパスの単位で、数と費用の上限があるので主にしない。
- **テーマの言語**：自前（仮の名前は Loom、拡張子 `.loom`）。`{{ }}`・`{% %}` の形は、Jinja や Django にもある公開の形として使う。既定で HTML をエスケープする（[ADR-0007](../decisions/0007-theme-language-design.md)）。
- **関数のサンドボックス**：Wasmtime（燃料）。V8 の isolate は燃料の仕組みがなく決定的な上限を付けられないので外した（[ADR-0008](../decisions/0008-extension-sandbox-wasm.md)）。
- **Admin API**：GraphQL だけ、四半期ごとの日付のバージョン、費用の上限は本家に寄せる（[ADR-0009](../decisions/0009-admin-api-graphql-and-cost-limits.md)）。
- **検索**：OpenSearch（汎用の部品）。順位付けとおすすめは自前の規則。search-and-recommendations の領域で ADR にする。
- **ギフトカード・ポイント**：MVP の後。法務の L5 の後に設計する。
- **運送会社**：MVP は 3 社の送り状の CSV（書き出しと追跡の番号の取り込み）と、選定した 1 社の API。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

## 2026-10-10：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。最初の設計の ADR は直接直し、決定を覆した・具体にしたところに日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **振り分けと KeyValueStore**（[ADR-0002](../decisions/0002-pods-and-shop-placement.md) の注記）：KeyValueStore は 1 つの保存が 5 MB で、全ホストは入らない。要求の多いホストだけの「熱い集まり」（4 MB まで）と、集まりにないホストを中継する全体の `edge-router` にした（[ADR-0010](../decisions/0010-shop-routing-hot-set-and-custom-domains.md)）。[storefront-api-and-caching.md](storefront-api-and-caching.md) の 4.1 節で、値のないホストは `edge-router` へ送る形に直した。
- **ポッドをまたぐ経路 P5**（ADR-0002 の注記）：全体の面からポッドへの読み出しの写し（アプリの定義、プランの上限、言語と通貨の表）を P5 として足した。[app-platform-and-apis.md](app-platform-and-apis.md) の持ち越しはこれで閉じた。写しの表と移し替えの表を、[ADR-0003](../decisions/0003-tenancy-and-rls.md) の RLS の外の表の一覧に足した（ADR-0003 の注記）。
- **移し替えの切り替え**（ADR-0002 の注記）：「伝わる前の要求は 421 で再送させる」を、[ADR-0012](../decisions/0012-shop-mover-logical-decoding-and-cutover.md) の 15 分（最大 24 時間）の中継の窓に置き換えた。`x-<brand>-pod-id` の不一致の 421 は残す。[quality.md](../quality.md) の 2.2.1 節 I と [roadmap.md](../roadmap.md) の `shop-directory-and-routing` も直した。
- **Webhook の本文**（ADR-0002 の注記）：全体の `webhook-dispatcher` は本文を運ぶが保存しない（[ADR-0062](../decisions/0062-webhook-egress-and-payload-custody.md)）。「全体の面はショップのデータを持たない」は「保存しない」と読む。
- **非同期の部品の置き場所**（1.2 節）：`cache-invalidator`・`search-indexer`・`notifier` はポッドの中に置き、`webhook-dispatcher` だけを全体の面に置く（[infrastructure.md](infrastructure.md) の 5 節）。1.2 節の図と表を直し、`edge-router`・`billing` を足した。
- **在庫の数の置き場所**（[ADR-0004](../decisions/0004-inventory-reservation-model.md) の注記）：`available`・`reserved`・`committed` は枠の行、`on_hand`・`unavailable` は拠点の行（[ADR-0020](../decisions/0020-inventory-slot-counters-and-reservation-sweep.md)）。図の `fulfilled`・`restocked` は引き当ての行の状態でなく、注文の側の状態として持つ。
- **決済のアダプター**（[ADR-0006](../decisions/0006-payments-via-providers.md) の注記）：`findByReference` を必須の操作に足した（[ADR-0035](../decisions/0035-payment-attempt-states-and-result-normalization.md)）。事業者の提供者・運送会社の認証の情報は、Secrets Manager でなく、ポッドの DB の KMS の封筒の暗号に置く（[ADR-0066](../decisions/0066-encryption-and-key-layout.md)。ADR-0042 の注記、payments-integration・orders-and-fulfillment の表を直した）。
- **S3 の置き場所**：ショップのデータの S3 のキーは、ポッドに依らない `shops/<shop_id>/…` に揃えた（メディア、テーマ、書き出し、一括の操作の結果、サイトマップ、送り状、監査ログの写しは `audit/shops/<shop_id>/…`）。移し替えで S3 を動かさない。
- **Valkey の鍵**：ショップのデータの鍵は全部 `{<shop_id>}:<種類>:…` で始める（クラスタのハッシュタグ。[ADR-0028](../decisions/0028-cart-storage-in-valkey.md) の注記）。ポッドの運用の鍵は `sys:`、全体の待合室の鍵は `wr:{<sale_id>}:` で、ショップのデータの値を持たない。一覧は [data-model.md](data-model.md)。
- **検索のシャード**（[ADR-0052](../decisions/0052-search-index-per-pod-and-japanese-analysis.md) の注記）：主のシャードを 12 から 3 にし、`routing_partition_size` を使わない。索引はポッドあたり 6 GB 前後で、12 では 1 シャード 0.5 GB ほどと小さすぎるため。
- **返金の税の方式の名前**（[ADR-0017](../decisions/0017-consumption-tax-calculation-and-rounding.md)・[ADR-0043](../decisions/0043-refund-calculation-from-unit-allocations.md) の注記）：taxes-and-invoices の `difference` と returns-and-refunds の「差分（D）」が逆の中身を指していたので、`independent`（返す分だけで計算）と `recompute`（返品の後の注文の税額との差）に揃えた。どちらを使うかは法務の確認待ち（L4）のまま。
- **関数の輸入**（[ADR-0008](../decisions/0008-extension-sandbox-wasm.md) の注記）：`proc_exit` を許す（[ADR-0058](../decisions/0058-function-io-contract.md)）。
- **外貨の通貨（仮、PM の判断待ち）**：intent の MVP は「表示と支払いの通貨」を含むが、外貨のマーケットは海外への販売を伴い、越境の税（法務の L4）と E22 の設計が要る。MVP では仕組み（マーケット、固定の価格、換算と丸め、為替の写し）を作って試験し、外貨のマーケットの有効化は `release.markets-foreign-currency` の裏に置く。MVP で買い手が使える通貨は JPY だけ。[intent.md](../intent.md) と [roadmap.md](../roadmap.md) を同じ書き方に直した。**残る問い**：MVP の GA の判定に外貨の表示（支払いは JPY）だけを含めるか、E22 まで全部を止めるか。
- **本家との意図した違い**（1.4 節）：振り分け、P5、移し替えの中継の窓、売上の確定の時点（最初の発送）、同じ行の複数の商品の割引を持たない、別の行の商品の割引は常に両立、組み合わせの規則を全ショップで同じに、Webhook の購読を消さずに止める、Webhook の専用の秘密を足した。
- **見張りのポッド `p00`**：S1 のポッドは共有 4・隔離 1・見張り 1 になった（2 節、[ADR-0011](../decisions/0011-shop-placement-and-rebalancing.md)）。
- **費用**（2.1 節）：S1 の本番の月の原価は約 18.7 万 USD、共有のポッド 1 つ 約 5,700 USD。capacity と infrastructure の 9 節の値に揃え、目標「1 ポッド月 100 万円以下」に収まることを確かめた。
- **Story**：領域の文書が足した Story（`checkout-submit-idempotency`、`checkout-admission-limits`、`purchase-limits`、`surge-auto-queue`、`inventory-location-selection`、`inventory-movements`、`discount-function-merge`、`payment-inquiry-and-circuit-breaker` ほか 26 件）を [roadmap.md](../roadmap.md) に足し、E6 の `cart` を「Valkey が正本、ログインした買い手のカートだけ 30 分ごとに DB へ写す」に直した。
- **検証の工程での直し（2026-10-10）**：公式の資料を取得し直して、次を確かめ・直した。
  - CloudFront の KeyValueStore は鍵 512 バイト・値 1 KB・保存 5 MB・関数に 1 つ・1 回の更新 50 鍵か 3 MB・アカウントに 200。マルチテナントの配信のテナントはアカウントに 1 万（引き上げ可）、別名はテナントに 100、継続のデプロイは使えない。タグでの無効化（`CacheTagConfig`、1 オブジェクト 50 タグ）はテナントにも使える（確認のみ）。
  - CloudFront の VPC origin のアカウントをまたぐ共有（AWS RAM）は 2025-11-06 の発表（確認のみ）。
  - Aurora PostgreSQL 18 は 2026-06 に一般提供、2026-08 に 18.4（[infrastructure.md](infrastructure.md) の 4 節の未検証を外し、18 で始める）。
  - Aurora の書き込みの交代の後の論理レプリケーションのスロットは、公式の文書に記述がない。AWS のブログは交代の後に作り直すと書く。**未検証**のまま、失う前提で設計した（[shops-and-pods.md](shops-and-pods.md) の 8.6 節）。
  - Wasmtime の `consume_fuel` は決定的に止める仕組みで、燃料が尽きるとトラップ。`epoch_interruption` は決定的でない（確認のみ。ADR-0008 の使い分けのとおり）。
  - 国税庁の Q&A（令和 8 年 5 月改訂）の問 57：一の適格請求書につき税率ごとに 1 回の端数処理、方法は任意、商品ごとの端数処理の合計は不可。[taxes-and-invoices.md](taxes-and-invoices.md) の未検証を外した。当てはめ（本システムが出すレシートへの適用）は法務の確認待ち（L4）のまま。
  - 消費者庁の最終確認画面のガイドライン：令和 3 年の改正の第 12 条の 6 の考え方。意見募集（2021-11-24）の入口だけを確かめ、確定したガイドラインの本文は取得できなかった（**未検証**。intent の出典に書いた）。表示の事項の当てはめは法務の確認待ち（L1）。
  - 本家の Functions の上限（命令 1,100 万、メモリー 10,000 kB、スタック 512 kB、テーブル 4・要素 1 万、入力 128 kB・出力 20 kB、200 行を超えると比例、入力のクエリ 3,000 バイト・費用 30）、Admin API の回復（100・200・1,000・2,000）と 1 クエリ 1,000、Webhook の 4 時間に 8 回と応答 5 秒（確認のみ）。Webhook の失敗が続いたときに消す購読の種類は文書に書いていないので、「Admin API で作った購読を消す」を「購読を消す」に直した。
- **品質と運用**：
  - 各領域の文書の「テスト」「data-model への項目」の提案を反映した。[quality.md](../quality.md) に、性質と決定表の一覧（2.2.2 節）、漏れの経路の表の行、判定基準、Epic の合否基準を足した。
  - runbooks の手順を、作ったもの（[incident-response.md](../runbooks/incident-response.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[flash-sale-operations.md](../runbooks/flash-sale-operations.md)、[shop-move.md](../runbooks/shop-move.md)、[oversell-or-paid-without-order.md](../runbooks/oversell-or-paid-without-order.md)）と計画のものに分けて一覧にし、2 節に新しいフラグ（`ops.inventory_item_sales_enabled` ほか）を足した。
  - 表と置き場所は [data-model.md](data-model.md)（その後のデータモデルの工程で正本にした。下の「決定（2026-10-10、データモデル）」）。
- **数値の正本**：
  - SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限は各 ADR と runbooks の 2 節。
  - 引き当ての期限 15 分（フラッシュセールのショップ 10 分）と枠（既定 1、セール 32、1〜64）は [ADR-0004](../decisions/0004-inventory-reservation-model.md)・[ADR-0020](../decisions/0020-inventory-slot-counters-and-reservation-sweep.md)。許可証 15 分は [ADR-0025](../decisions/0025-queue-pass-tokens.md)。
  - 関数の上限（燃料 1,000 万、メモリー 10 MiB、入力 128 KiB、出力 20 KiB、1 段 50ms）は [ADR-0008](../decisions/0008-extension-sandbox-wasm.md)。Admin API の費用（1 クエリ 1,000、回復 100・200・1,000/秒、容量はその 10 倍）は [ADR-0009](../decisions/0009-admin-api-graphql-and-cost-limits.md)。Webhook の送り直し（4 時間に 8 回、1・4・10・20・30・45・60・70 分）は [ADR-0061](../decisions/0061-webhook-delivery-and-signing.md)。KeyValueStore の熱い集まり（4 MB、3.5 MB で外し始め、固定の枠 1 MB）は [ADR-0010](../decisions/0010-shop-routing-hot-set-and-custom-domains.md)。
  - 負荷と費用のモデルは [capacity.md](capacity.md)、単位あたりの原価は [infrastructure.md](infrastructure.md) の 9 節。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-10：データモデル

[data-model.md](data-model.md) を、索引からデータモデルの正本に書き直した。規約（ID、テナントと RLS、全体とポッド、金額、税、バージョン、分割・保持・削除、暗号化）、全体の ER 図とチェックアウトから配送までの道筋の図、[data-model/](data-model/) の 19 の領域のファイル（Aurora の 205 表の列・キー・索引・CHECK・RLS・分割・保持・S1 の量と、ER 図 20 個）と、Aurora の外の置き場所（[stores.md](data-model/stores.md)）を持つ。名前と列の食い違いは data-model の 7 節（D-1〜D-41）で決め、領域の文書を直した。ADR の決定は変えていない。

アーキテクチャに関わる次の 2 つは、PM の方針（法務でない判断は推奨の案）により推奨の案で決め、ADR に注記した。

- **ポッドから全体の待合室への受け渡し（D-16）**：待合室（全体の面）は、ポッドのセールの設定（開始・終わり、`rate_cap`、`k`・`q`）と在庫の予算の材料（`U = Σavailable`、`R = Σreserved`、5 秒ごと）を要るが、[flash-sales-and-queueing.md](flash-sales-and-queueing.md) の 5.4 節は「DB の読み出しの写しから」と書くだけで、経路が ADR-0002 の P1〜P5 にない。
  - **決定：案 a（推奨）**。P3（各ポッドが SNS へ出したものを全体で集める）に含める。ポッドの `workers` が `sale/config`・`sale/budget` の事象を出し、`waiting-room` が全体の `waiting_room_sales` と Valkey の `wr:{<sale_id>}:budget` に当てる。値は ID と数だけで、全体の面はショップのデータを持たない。[ADR-0002](../decisions/0002-pods-and-shop-placement.md) の P3 に注記した。
  - 案 b：P6 として新しい経路を足す（ADR-0002 を直す）。中身は案 a と同じで、名前だけが増える。
  - 案 c：`waiting-room` がポッドの読み出しの写しを直接読む。「1 つの要求は 1 つのポッドだけ」と全体の面の分離に反するので外した。
- **X1 の発見の索引（D-6）**：[ADR-0003](../decisions/0003-tenancy-and-rls.md) は「`shop_id` を主キーと索引の先頭に置く」とするが、領域の文書の引き当ての掃除・inbox・照会の予定は `shop_id` を先頭にしない部分索引（`(expires_at) WHERE state = 'reserved'` など）を置いていた。
  - **決定：案 a（推奨）**。決めた表の部分索引だけを例外にし、その索引は `sys` の `SECURITY DEFINER` の関数（ショップの ID だけを返す）からだけ使う。作業はショップごとに `SET LOCAL` して本体を読む（data-model の 3.4 節の一覧）。[ADR-0003](../decisions/0003-tenancy-and-rls.md) の X1 に、表の一覧と規則を注記した。
  - 案 b：例外を作らず、作業がショップを全部回す。1 秒ごとの作業（inbox、照会）でポッドの 1.25 万ショップを回すのは重い。
- **写しの表を足した（D-8）**：P5 の写しに、為替・通貨・言語・署名の公開鍵・関数・保持と保全と削除の方針を足した。どれも ADR-0003 の注記の「全体の写し（`*_replica`）」の区分の中で、経路は P5 のまま。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は 3 つある。「店にある数より多く売らない」「払った人には注文が届く（商品がもうなければ、お金が戻る）」「だれも買わなかった商品は、また売りに出る」である。この 3 つが、どの順番で壊れるかだけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

在庫の引き当て・確定・戻しそのものは壊れなかった（モデルでは、1 つのトランザクションを 1 歩とした）。壊れたのは、決済、配送、待合室、外からの更新との受け渡しである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 払ったのに、注文も返金もない（前の試行の通知）（DOC-166） | 買い手が決済のページから戻る → もう一度、支払いに進む → 前の試行の「取り消し済み」の通知が届き、今の試行を閉じる → 買い手が払う → 決定表に当てはまる行がない | 決定表の先頭に行 0 を足し、今の試行ではない結果を分けた（[cart-and-checkout.md](cart-and-checkout.md) の 7.2 節） |
| 払ったのに、注文も返金もない（断られたカード）（DOC-167） | カードが断られる → 「失敗」の通知で試行を閉じる → 買い手が、開いたままの画面で別のカードを使う → 決済が通る | 「失敗」は、もう支払えないセッションだけに使う（[payments-integration.md](payments-integration.md) の 5.1 節） |
| だれも払っていない注文ができる（DOC-168） | 買い手が払う → 戻る → 通知を受けた処理が照会し、「成功」と聞く → `void` が通る → その処理が、聞いた「成功」で注文を作る | 買い手が戻ったら、先に自分の行で試行をやめ、その後で `void` を送る（[cart-and-checkout.md](cart-and-checkout.md) の 5.3 節） |
| 取り消した分まで請求する（DOC-169） | 売上の確定を送る → 提供者が確定する → 答えが届く前に、注文を取り消す → `void` は断られ、減額は間に合わない | 送る前に、額と印を書く。印の後の取り消しは返金にし、確定の結果を待って送る（[payments-integration.md](payments-integration.md) の 8 節） |
| 在庫が残っているのに、待っている人が入れない（DOC-170） | 待合室が 2 人を入れる → 2 人ともチェックアウトを作り、送信しないで離れる → 待合室は、7 日の間「まだ中にいる」と数える | 送信しないまま 15 分たったチェックアウトを閉じ、数えから外す（[flash-sales-and-queueing.md](flash-sales-and-queueing.md) の 5.4 節） |
| もう出た商品を、もう一度売る（DOC-171） | 送り状を書き出す → 荷物が出る → 買い手が取り消す → 売れる数に戻る → 次の買い手が買う | 作業を始めた後の取り消しは、棚を確かめるまで売れる数に戻さない（[orders-and-fulfillment.md](orders-and-fulfillment.md) の 4.1 節の行 10） |
| 棚にない商品を、もう一度売る（DOC-172） | 棚に見つからない → 欠品で取り消す → 売れる数に戻る → 次の買い手が買う | 欠品の取り消しでは、手元の数も減らす（同じ節の行 9） |
| 在庫が 2 回足され、店にない数まで売れる（DOC-173） | 一括の更新で +n を足す → 結果を書く前に止まる → 始め直して、もう一度足す。または、API の答えを失ったアプリが、鍵を付けずに繰り返す | 済んだ記録を、数と同じトランザクションに書く。在庫を ±n で動かす呼び出しには、鍵を必須にする（[app-platform-and-apis.md](app-platform-and-apis.md) の 5.4・5.5 節） |

- **直しは、どれも必要だった。** 決済のやり直しは、行 0、手順 1 で試行を比べること、「失敗」の意味、先に自分の行でやめること、`void` の依頼を同じトランザクションに残すことの 5 つがそろって、はじめて全部の順番で持ちこたえた。売上の確定は、先に書く印と、結果を待つ返金の両方が要る。
- **見張りにも、同じ穴があった。** 15 分のアラートはチェックアウトが完了したかを、日次の突き合わせ P1 は試行の記録があるかを見ていた。注文が 1 つもなければアラートが鳴るが、やり直しで 2 回払って注文が 1 つできると、どちらも気づかない。試行ごとに、注文か返金があるかを見るようにした。
- **在庫が 2 回足されたことは、照合では今も見つからない。** 移動の履歴も 2 回書かれるので、数と履歴は合ってしまう。
- **採らなかった案**：
  - 確定の答えが来るまで、取り消しを断る。提供者が止まると、その間ずっと取り消せない。
  - 待合室の `F` を、人数ではなく許可証の ID の集まりで数える。事象が 2 回届いてもずれなくなるが、1 回のずれは 1 人多く入るだけで、売り越しにはならない。
- あわせて、[ADR-0024](../decisions/0024-waiting-room-ordering-and-admission-rate.md) の予算の式に抜けていた `R` と、どこにも値のなかった決済のセッションの期限（60 分）を書いた。

はじめに残した 6 件のうち、次の 4 件も同じ日に直した。大阪へ切り替えると Webhook の番号が戻り、外の販売先に古い在庫の数が残る（DOC-174）。切り替えで試行の行を失った決済を、返せない（DOC-175）。5 回目の決済が失敗すると、チェックアウトが終わらない（DOC-176）。返金や行の取り消しの答えを失ったアプリが繰り返すと、2 回返す（DOC-177）。残りの 2 件、在庫の CSV の形（DOC-178）と、引き当て中に店頭で売れた分の扱い（DOC-179）は、PM の判断を待つ。

前の試行の通知のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかの穴は、使い捨てのモデルで確かめた。モデルに入れていないのは、トランザクションの中のロックの待ち、いくつもの商品を含む注文の一部だけの引き当て、枠の分割とまとめ、ショップの移し替え、提供者が約束と違う答えを返す場合、期限の長さ（15 分、60 分など）である。

## 2026-12-24：検索の索引の見直し

Notion の検索で、索引の一部だけを書き換えた後に、次の更新が捨てられる穴が見つかった（[Notion の ADR-0023](../../../notion/docs/decisions/0023-search-engine-and-permission-filtering.md) の注記）。同じ形の穴がないかを、ストアフロントの商品の検索で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 販売を止めた商品が、検索に出続ける（DOC-307） | 商品の販売を止める → 在庫の有無が変わる → indexer が商品を読む → 15 分ごとの仕事が、在庫の有無だけを書き換え、文書のバージョンを 1 つ進める → indexer の書き込みが「古い」として捨てられる。次に商品を変えるまで直らない | 在庫の有無と売れた数も、商品を読み直して全体を書く。`version_type=external_gte` にして、番号が同じでも書けるようにする（[search-and-recommendations.md](search-and-recommendations.md) の 4.4 節、[ADR-0052](../decisions/0052-search-index-per-pod-and-japanese-analysis.md)） |
| 最後の変更が、次に商品を変えるまで検索に出ない（DOC-308） | 商品の販売を止める → 事象が届く → indexer が、遅れた読み出しの写しから、前の状態を読む → そのまま書く | 読んだ `catalog_version` が事象の番号より古ければ、書き込みの主から読み直す。索引と DB を日次で比べ、違う商品を書き直す（同 4.4 節） |

- **採らなかった案**：
  - 全体を書くが、`version_type=external` のままにする。在庫の有無の書き込みは番号が同じなので、いつも捨てられた。
  - 在庫の有無が変わるたびに、`catalog_version` を進める。この番号は、キャッシュの世代と Webhook の番号にも使う（[ADR-0016](../decisions/0016-collection-membership-and-catalog-events.md)）。商品は変わっていないのに、どちらも動いてしまう。
- **残る制限**：番号が同じ書き込みは、後から書いたほうが残るので、1 つ前の在庫の有無が、日次の照合まで残ることがある。在庫の有無の絞り込みは目安で、買えるかどうかはチェックアウトで決まる。

**後から直した 1 つ**（同じ日。使い捨てのモデルで確かめた）：東京へ戻した後、失ったはずの変更が検索にだけ残り、その後に販売を止めても出続けることがあった（DOC-333）。東京で商品を変える → 索引に書く → 東京を失い、その変更は大阪に届いていない → 東京へ戻し、残った索引を使う。失った変更の文書のほうが番号が大きいので、日次の照合で違いを見つけても、正しい書き込みが拒まれる。大阪と同じく、東京でも空から作り直す（[disaster-recovery.md](../runbooks/disaster-recovery.md)）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なり、ショップの移し替えである。

## 2026-12-24：トークンの写しの見直し

取り消したトークンが、Valkey の写しから使えてしまう順番があった（DOC-367）。要求が写しを引く（ない）→ 行を読む（有効）→ 事業者がアプリを消し、写しを消す → さっきの要求が、読んだ値で写しを作る。5 秒で効く約束なのに、さらに 60 秒使えた。「作りかけ」の印を先に置き、その印が残っているときだけ写しにする形に改めた（[app-platform-and-apis.md](app-platform-and-apis.md) の 4.3 節）。どの直しが必要だったかと、採らなかった案は、同じ穴のあった [Airbnb の題材の記録](../../../airbnb/docs/architecture/design-log.md)（同じ日の「セッションの写しの見直し」）に書いた。

あわせて、管理のセッションの取り消しがポッドにどう届くかを、どの文書も決めていなかった（DOC-374）。入場の主張（60 秒）を受け取る → セッションを取り消す → ポッドが知らせを受け、このセッションのトークンを取り消す → 主張を出す → 新しい 15 分のトークンができる。取り消したセッションをポッドに配り、トークンを読む時に見る形にした（[merchant-admin-and-staff.md](merchant-admin-and-staff.md) の 4.2 節）。

- **採らなかった案**：トークンを作る前に、終わったセッションの一覧を見る。見た後に知らせが届くと、残った。トークンを書いた後に `identity` へ聞く形なら持ちこたえたが、ポッドから全体への呼び出しが増える。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：在庫の通知のまとめの見直し

在庫の Webhook を「1 品目 1 秒 1 回」にまとめるとだけ書いてあり、その 1 秒の最後の変化をどうするかがなかった（DOC-400）。在庫が 5 になり、送る → 同じ 1 秒に 3 になる → 印があるので捨てる → 外の販売先は 5 のまま、次に在庫が動くまで売り続ける。まとめの終わりに、今の数を読んで送る形にした（[webhooks.md](webhooks.md) の 4.1 節）。印を拠点ごとに分けていなかったので、別の拠点の変化も消えた。あわせて直した。

- **採らなかった案**：
  - 送ってから印を消す。読んでから消すまでの変化が、印に当たって捨てられた。
  - 最初の事象をすぐ送り、後の変化があったときだけ、終わりにもう一度送る。最初の通知は速いが、印が 2 つ要る。1 秒の遅れは、目標（10 秒）の中に収まる。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの欄で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、ショップの凍結と、配送の指示の保留に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 規約の違反で凍結したショップが、支払っただけで開く（DOC-464） | 未払いで凍結する → 規約の違反が見つかり、同じ欄に書く場所がない（または上書きする）→ 事業者が払う → `active` に戻る | 凍結の理由を 1 件 1 行で持ち、残っている行から状態を求める（[shops-and-pods.md](shops-and-pods.md) の 9 節、[ADR-0013](../decisions/0013-shop-lifecycle-and-data-deletion.md)） |
| 凍結したショップを、閉めて開け直すと開く（DOC-464） | 規約の違反で凍結する → 事業者が閉店する → 90 日の中で再開する → `active` に戻る | 再開の時も、残っている理由を見る。あれば `frozen` に戻す（同じ節） |
| 事業者が止めた注文が発送される（DOC-465） | 支払い待ちの注文ができる → 事業者が、怪しい注文として保留する → 入金がある → `open` になり、倉庫が発送する | 保留も 1 件 1 行で持つ（[orders-and-fulfillment.md](orders-and-fulfillment.md) の 5.1 節、[ADR-0040](../decisions/0040-fulfillment-orders-and-partial-fulfillment.md)） |

- **採らなかった案**：
  - 重い理由だけを残す。未払いの記録が消えるので、規約の違反を直した時に、払っていないのに開いた。
  - 前の理由を覚えておき、外す時にそこへ戻す。先に付いた理由が先に終わると、終わった理由に戻り、凍結が解けなかった。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

スタッフのアカウントの乗っ取りでは、ショップへの入場を止めて、セッションを取り消していた。その間に途中だったログインが、何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 入場を戻した後に、乗っ取った者が入れる（DOC-560） | 乗っ取った者がパスキーを確かめる → 入場を止め、全セッションが終わる → 途中だったログインが、セッションを作る → 所有者と見直し、そのパスキーを外す → 入場を戻す | 先に、アカウントの `status` を `locked` にする。セッションを作るトランザクションが、その行を取り、`active` であることと、使った手段を見る（[merchant-admin-and-staff.md](merchant-admin-and-staff.md) の 4.2 節、[security.md](security.md) の 10 節） |

- **`locked` は前からあった。** 状態の値はあったが、乗っ取りの手順が使っていなかった。
- **引き受けるもの**：`locked` の間は、その人が入っているほかのショップにも入れない。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：外したスタッフの戻り道の見直し

ショップが外したスタッフが、ほかの道で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| ショップが外したスタッフが、戻ってくる（DOC-576） | 組織が、SSO での自動の作成（JIT）を使っている → ショップがスタッフを外し、行が消える → その人が、会社の IdP でログインする → 既定の役割の所属ができる | 外した時は行を消さず `removed` にし、ショップの招待でだけ戻す（[merchant-admin-and-staff.md](merchant-admin-and-staff.md) の 4.3 節） |

- **行を残すだけで守れた。** 自動の作成は、行がない人だけに所属を作る。2 つのログインの間に外されても、同じ行があるので作れない。
- **招待にも、古いものがある。** 招待を送る → 使わないまま、会社のログインで入る → 管理者が外す → 前の招待を開くと、戻れた。外した後に送った招待だけを受ける。
- **引き受けるもの**：外したスタッフの行が残る。中身は、アカウントの ID と状態だけである。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
