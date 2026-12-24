# Design log: Mercari

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-10：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも領域の文書の工程と E1〜E18 の PoC・試験で覆りうる。

- **購入の守り方**：DB の条件つきの更新と部分一意の索引を正本にし、Valkey の先着の印を前に置く。Valkey の Lua での在庫の数えは、障害のときに二重に売りうるので正本にしない（[ADR-0002](../decisions/0002-transaction-state-machine-and-single-purchase.md)）。
- **取引の状態**：`created`（支払い待ち）→ `paid`（預かり）→ `shipped` → `delivered` → `received`（受取評価）→ `completed`（売り手の評価と振り替え）。分かれ道は `cancel_requested`、`cancelled`、`disputed`、`payment_expired`。配達済みは受取評価の代わりにしない（[ADR-0002](../decisions/0002-transaction-state-machine-and-single-purchase.md)。決定表の全 38 行は [ADR-0025](../decisions/0025-transaction-decision-table-and-deadline-pause.md)）。
- **期限の既定値**：コンビニ払いの支払いの期限は購入日を含む 3 日目の 23:59:59、受取評価の自動の完了は発送の 9 日後の 13 時（どちらも本家に寄せる）。売り手の評価の期限は受取評価の後 3 日（72 時間。本システムの値。本家は受取評価の翌日以降に自動で完了することを統合の工程で確かめ、1.4 節の意図した違いにした）。発送の期限は売り手の選んだ発送までの日数の最終日の翌日の 23:59:59 で、過ぎたら買い手がキャンセルを申し出られる（本システムの値）。
- **カードの売上の確定**：購入の時にオーソリと同時に確定する。受取評価まで最長で数週間かかり、オーソリの期限を超えうるため（[ADR-0005](../decisions/0005-payments-via-providers-and-capture-at-purchase.md)）。
- **台帳の置き場所**：core と別の Aurora クラスタ（ledger）。取引の状態とお金の仕訳は outbox と冪等キーでつなぐ。同じ DB で 1 つのトランザクションにする案は、S3 で core を分けたときに作り直しになるので外した（[ADR-0003](../decisions/0003-escrow-and-double-entry-ledger.md)）。
- **手数料**：販売の手数料の率は、カテゴリごとにバージョンの付いた表で持つ。既定 10%（本家と同じ。統合の工程で公式のヘルプで確かめた）、1 円未満は切り捨て（本システムの値。[ADR-0034](../decisions/0034-chart-of-accounts-journal-types-and-fee-rounding.md)）。送料は売り手の負担なら売上金から差し引く。
- **売上金の期限**：口座の種類と期限の仕組みは作る。日数（本家は 180 日）と、本人確認で期限のない残高にする規則は `legal.*` に置き、法務の L1 の後に有効にする（[ADR-0004](../decisions/0004-proceeds-model-under-payment-services-act.md)）。
- **振込**：提携銀行の API。予備に全銀の形式のファイル。手数料は 1 回 200 円（本家に寄せた既定値。値は設定）。
- **ポイント**：MVP では本システムが付けるポイント（キャンペーン、補償）だけ。売上金からポイントへの交換は法務の L1 の後。
- **配送**：MVP は運送会社 2 社の匿名の配送（`<Brand>便`）と、匿名でない配送（追跡の番号の入力）。匿名でない配送に変えるには本人確認を求める（本家に寄せる）。
- **値下げ交渉**：MVP はコメントと価格の変更。値下げは、いいねした利用者に通知する（1 出品 24 時間に 1 回まで）。
- **検索**：OpenSearch と Sudachi。売れた品は同じ索引で `status` の欄で分け、既定の検索は販売中だけ（[ADR-0008](../decisions/0008-search-engine-and-index.md)）。
- **保存した検索の照合**：自前の逆索引（OpenSearch の percolator は、S3 の 5 億件の保存した検索と 1 秒 35 件の新しい出品で、索引と照合の費用が大きいので外した）。
- **価格の提案**：売れた品の直近 90 日の四分位（同じカテゴリ・ブランド・状態。件数が 20 に満たなければ親のカテゴリへ広げる）（[ADR-0010](../decisions/0010-ml-boundary-for-pricing-and-recommendations.md)）。
- **T&S**：出品は同期の検査の後に公開し、非同期の分類器で保留にする（公開の前に分類器を待つと、出品の速さ K10 を守れない）。偽ブランドの疑いの高いブランドは、規則で「公開の前に分類器を待つ」に切り替えられる（[ADR-0009](../decisions/0009-trust-and-safety-pipeline-boundary.md)）。
- **本人確認**：外部の eKYC の提供者（マイナンバーカードの IC を優先、書類と顔の照合を予備）。本システムは結果と確認の水準を持ち、書類の画像を長く持たない（期間は法務の L2・L5 の後）。
- **ログイン**：電話番号の SMS の確認を必須にし、パスキーを勧める。パスワードは持たない（[ADR-0066](../decisions/0066-sign-in-sessions-and-devices.md)）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

## 2026-10-10：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。最初の設計の ADR は直接直し、決定を覆した・具体にしたところに日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **残高の hold の冪等キー**（[ADR-0003](../decisions/0003-escrow-and-double-entry-ledger.md) の注記）：カードの hold と残高の hold が同じ冪等キー `(transaction, <id>, hold)` だったので、組み合わせの支払いで 2 つ目が書けなかった。残高の hold を `(transaction, <id>, hold_balance)`（型 `hold_balance`）に分けた（[ADR-0040](../decisions/0040-balance-spend-order-and-reservation.md)、[ledger-and-proceeds.md](ledger-and-proceeds.md) の 4.3 節）。
- **取り消しの後の出品**（[ADR-0002](../decisions/0002-transaction-state-machine-and-single-purchase.md) の注記）：取り消しの後の出品は `on_sale` に戻すが、発送の後の取り消し（紛争の判断）は `paused` に戻す（[ADR-0027](../decisions/0027-cancellation-rules-and-listing-restoration.md)）。DT-LST-001 の行 7a で表した（[listings-and-photos.md](listings-and-photos.md) の 4.2 節）。先着の印は取り消しで比べて消す（[ADR-0026](../decisions/0026-hot-listing-purchase-admission.md)）。
- **匿名の配送の `shipped` の条件**（[ADR-0006](../decisions/0006-shipping-orchestration-via-carriers.md) の注記）：「`accepted` のない匿名の配送は `shipped` にならない」を「順位 1 以上の運送会社の事象のない配送は `shipped` にならない」と読む（[ADR-0042](../decisions/0042-carrier-event-ranking-and-implied-acceptance.md)）。`delivered` の後の例外（`lost` など）は取引に渡さず、運用の待ち行列にだけ入れる。[quality.md](../quality.md) の 2.2.1 節 D と [security.md](security.md) の 3.2 節を揃えた。
- **保存した検索のまとめの窓**：3 分（[ADR-0023](../decisions/0023-saved-search-alert-windows-and-caps.md)）。1.3 節 E の「15 分」と [runbooks/](../runbooks/README.md) の 2 節を直した。NFR-008 は出品の公開・値下げの commit から数え、窓を含む（3 節）。運用で伸ばす口は `ops.saved_search_digest_minutes`。
- **索引の件数**：販売中・取引中に、売れた品（取引の完了 × 365 日）を足して数え直した。S1 約 7,000 万、S2 約 2.8 億、S3 約 8.5 億（2 節）。[search-and-discovery.md](search-and-discovery.md) の 4.1 節、[capacity.md](capacity.md) の 3 節、[ADR-0008](../decisions/0008-search-engine-and-index.md) の注記を直した。S2 の売れた品の索引の分割の準備（2.4 億件、[ADR-0074](../decisions/0074-stage-up-criteria-and-split-plan.md)）は S2 の中で当たる。
- **本家との意図した違い**（1.4 節）：発送の後の取り消しの `paused`、72 時間の売り手の評価の期限、返金で戻ったポイントの最短 30 日、コンビニ払いの手数料 100 円、依頼の時点の振込の不能での手数料の返し、パスワードと外のアカウントのログインを持たないこと、退会の流れ、静かな時間、写真 10 枚、自動の完了の 1 つの形、評価の 3 段、値下げの通知、売れた品の検索のログイン、メッセージの画像なしを足した。評価を完了まで伏せて同時に公開するのは、本家と同じだと確かめた（違いではない）。題名 40 文字も本家と同じ。説明 1,000 文字の本家の上限は**未検証**。
- **法務の番号**：未成年を L12、特定電子メール法（案内のメール）を L13 として [intent.md](../intent.md) に足した。どちらも法務の確認待ち。[accounts-and-devices.md](accounts-and-devices.md)・[identity-verification.md](identity-verification.md)・[categories-brands-and-pricing-suggestions.md](categories-brands-and-pricing-suggestions.md)・[notifications.md](notifications.md)・[ADR-0065](../decisions/0065-notification-preferences-tokens-and-email.md)・[ADR-0068](../decisions/0068-account-deletion-and-minors.md) から参照した。
- **ledger を分ける段階**：S2 は熱い口座のスロット（`fee_revenue`・`psp_receivable`・`shipping_payable` を 16 に分け、残高の行を持たない）、S3 は口座の持ち主のハッシュでの分割（[ADR-0074](../decisions/0074-stage-up-criteria-and-split-plan.md)）。2 節の表と [roadmap.md](../roadmap.md) の延期の一覧を揃えた。
- **領域をまたぐ提案**：
  - 見張りの出品を `listingVisible()` で見張りの利用者だけに見せる：**採る**。見張りの出品が本物の利用者の検索・購入に出ると、見張りの結果が汚れ、本物の購入で取引が残る。`sentinel` の印を持つ出品は、`sentinel` の印を持つ閲覧者のときだけ `visible`、それ以外は `hidden` にする行を `listingVisible()` の決定表の先頭（措置の行の後）に置く（[ADR-0007](../decisions/0007-single-tenant-and-party-visibility.md) の注記、[observability.md](observability.md) の 4 節、[search-and-discovery.md](search-and-discovery.md) の 5.4 節）。
  - DR の切り替えの間の期限を、止まった時間だけ延ばす：**採る**。切り替えの間は利用者が支払い・発送・受取評価をできず、利用者の責任でない期限切れになる。切り替えを始めた時刻を全体の止める時刻として `dr_events` に書き、`deadline-runner` を再開する前に、終わっていない取引の生きている期限を、止まった時間だけ後ろへずらす（[ADR-0025](../decisions/0025-transaction-decision-table-and-deadline-pause.md) の「ずらす」と同じ規則。注記を足した）。S1 で進行中の取引 50 万件前後を 1 万件ずつ更新し、RTO の照合の段の中で終える。
  - 売れた品の検索をログインした利用者に限る：**採る**。売れた品の価格の一覧は、相場のデータとして持ち出しの価値が最も高い。電話番号で確かめたアカウントごとの速さの上限が効くので、IP だけの上限より強い。売り手の価格の提案はログインした出品の画面で使うので影響しない。ログインしていない利用者には販売中の検索だけを出す（[search-and-discovery.md](search-and-discovery.md) の 5.6 節、[security.md](security.md) の 3.3 節、[ADR-0008](../decisions/0008-search-engine-and-index.md) の注記）。
- **人気の出品の数**（[ADR-0026](../decisions/0026-hot-listing-purchase-admission.md) の注記）：同時実行 4、`lock_timeout` 200ms、Valkey がないときに 1 出品の DB に同時に届く購入は 48 件まで。48 件を守るため、`transactions` のタスクの最大を 12 にした（[capacity.md](capacity.md) の 4.2・5 節。1 秒 5,000 件の CPU は約 5 vCPU で、12 タスクで足りる）。[transactions-and-state-machine.md](transactions-and-state-machine.md) の 5.3 節、[infrastructure.md](infrastructure.md) の 7.4 節と揃えた。
- **名前の揃え**：
  - 本人確認の水準：`legal.balance_requires_kyc_level` の開発の値を `verified_document` にした（`ekyc_verified` は水準の名前にない。[ADR-0056](../decisions/0056-ekyc-provider-and-verification-levels.md)）。
  - 振込の上限の `legal.*`：`legal.payout_limit_yen.{level}`・`legal.payout_monthly_limit_yen.{level}` に揃えた（[identity-verification.md](identity-verification.md) の 5 節。[payouts-and-points.md](payouts-and-points.md) を直した）。
  - 本人確認の閲覧の権限は `kyc.view`、鍵は `kms-kyc`（[ADR-0070](../decisions/0070-operator-access-vault-reveal-and-audit.md)、[ADR-0069](../decisions/0069-key-layout-and-vault-envelope-encryption.md)。[ADR-0057](../decisions/0057-identity-data-minimization-and-retention.md) と [identity-verification.md](identity-verification.md) の `kyc_viewer` を直した）。
  - 価格の提案の Valkey の鍵は `price:*`（[ADR-0016](../decisions/0016-price-suggestion-from-sold-percentiles.md)。[infrastructure.md](infrastructure.md) と [ADR-0072](../decisions/0072-accounts-network-and-egress.md) の `price_stats:*` を直した）。
  - 閲覧の履歴の表は `view_history`（[security.md](security.md) の `browsing_history` を直した）。
  - 発送までの日数のコードは `1_2`・`2_3`・`4_7`（[transactions-and-state-machine.md](transactions-and-state-machine.md) を [listings-and-photos.md](listings-and-photos.md) に揃えた）。
  - 照合の記録の表は、core が `reconciliation_runs`・`reconciliation_findings`、ledger が `recon_runs`・`recon_breaks`（[data-model.md](data-model.md)）。
  - runbooks の名前：`ledger-settlement-mismatch.md` を [ledger-reconciliation-mismatch.md](../runbooks/ledger-reconciliation-mismatch.md)、`payout-failures.md` を [payout-failure.md](../runbooks/payout-failure.md) にした。
- **検証の工程での直し（2026-10-10）**：公式の資料を取得し直して、次を確かめ・直した。
  - 本家：販売の手数料 10%（[ヘルプの記事 65](https://help.jp.mercari.com/guide/articles/65/)。未検証を外した）、振込の手数料 200 円と売上金の 180 日（記事 96）、支払いの期限と自動の完了（記事 61sell・115）、配送の方法と料金（公式のコラム。ゆうパケットポストの資材の代金を足した）、写真 20 枚・商品名 40 文字・価格の幅（記事 62）、評価の 2 段と完了での同時の公開と売り手の評価がないときの翌日以降の完了（記事 1016・115）、保存した検索の 30 日（記事 239）。らくらくメルカリ便の自動の完了が「配達完了から 2 日後の 13 時」であることを新たに確かめ、1.4 節に足した。商品説明の上限、手数料の端数、コンビニ払いの手数料は確かめられず**未検証**のまま。
  - AWS：`rds.global_db_rpo` は Aurora PostgreSQL の Global Database のパラメーターで、値は 20 秒以上、全部の二次の RPO の遅れが値を超えると主の commit を止め、2 つのリージョンだけのときは二次のリージョンのパラメーターのグループを既定のままにするよう勧める。switchover は RPO 0。[ADR-0073](../decisions/0073-aurora-layout-osaka-dr-and-ledger-rpo.md) と [infrastructure.md](infrastructure.md) の 7.2 節の記述のまま（確認のみ）。
  - 日本の法令：資金決済法の 2025 年の改正（国境を跨ぐ収納代行への資金移動業の規制の適用）を金融庁の説明資料で確かめ、[intent.md](../intent.md) の出典に足した。国内の収納代行の扱いと本システムへの当てはめは法務の確認待ち（L1）。犯罪収益移転防止法の非対面の本人確認の「ホ」方式が 2027 年 4 月 1 日から使えなくなることを法律事務所の解説で確かめた（改正命令の本文は**未検証**）。`document_face`（書類と顔の照合）が取引時確認の方式として足りなくなりうるので、[identity-verification.md](identity-verification.md) と [ADR-0056](../decisions/0056-ekyc-provider-and-verification-levels.md) に注記を足した（L2）。古物営業法の古物競りあっせん業は競りの方法の売買の場で、フリーマーケットのサイトの運営は届出の要らない例に挙がることを愛知県警察の資料で確かめた（当てはめは L6）。取引デジタルプラットフォーム消費者保護法は日本法令外国語訳データベースの概要のまま（L7）。
- **品質と運用**：
  - 各領域の文書の「テストと性質」の ID の一覧を [quality.md](../quality.md) の 2.2.2 節に置いた。漏れの経路の表（2.2.1 節 G）に見張りの出品と売れた品の検索の行を足した。
  - runbooks の手順を、作ったもの（[incident-response.md](../runbooks/incident-response.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[hot-listing-or-campaign-day.md](../runbooks/hot-listing-or-campaign-day.md)、[ledger-reconciliation-mismatch.md](../runbooks/ledger-reconciliation-mismatch.md)、[payout-failure.md](../runbooks/payout-failure.md)、[account-takeover.md](../runbooks/account-takeover.md)）と、計画のものに分けた（[runbooks/README.md](../runbooks/README.md) の 4 節）。
  - 表と置き場所の索引は [data-model.md](data-model.md)。ER 図を含む正本は、データモデルの工程で書いた（下の「決定（2026-10-10、データモデル）」）。
- **数値の正本**：
  - SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限は各 ADR と runbooks の 2 節。
  - 期限（支払い 3 日目の 23:59:59、カード 30 分、発送の期限、キャンセルの応答 48 時間、自動の完了 発送の 9 日後の 13:00、売り手の評価 72 時間）は [ADR-0025](../decisions/0025-transaction-decision-table-and-deadline-pause.md) と [transactions-and-state-machine.md](transactions-and-state-machine.md) の 7.1 節。
  - お金（販売の手数料 10%、振込の手数料 200 円、コンビニ払いの手数料 100 円、売上金の期限 180 日は `legal.*` の開発の値、振込の待ち 72 時間）は [ADR-0034](../decisions/0034-chart-of-accounts-journal-types-and-fee-rounding.md)・[ADR-0031](../decisions/0031-konbini-pending-payments-and-late-payments.md)・[ADR-0035](../decisions/0035-proceeds-lots-expiry-and-kyc-conversion.md)・[ADR-0038](../decisions/0038-payout-batching-execution-and-failure-handling.md)・[ADR-0067](../decisions/0067-account-takeover-step-up-and-payout-holds.md)。
  - 上限（写真 10 枚・1 枚 20 MB、価格の変更 1 出品 1 日 10 回、`engagement` のプッシュ 1 人 1 日 30 通、保存した検索のプッシュ 1 人 1 日 20 通）は [ADR-0012](../decisions/0012-photo-pipeline-and-perceptual-hashes.md)・[listings-and-photos.md](listings-and-photos.md) の 9 節・[ADR-0064](../decisions/0064-fanout-batching-quiet-hours-and-caps.md)・[ADR-0023](../decisions/0023-saved-search-alert-windows-and-caps.md)。
  - 運用の承認の上限（返金 3 万円、補償 3,000 円、1 日 3 万円）は [ADR-0060](../decisions/0060-ops-money-interventions-and-proceeds-hold.md)。
  - 負荷と費用のモデル（S1 で月 約 8.1 万 USD、取引 1 件 約 4 円）は [capacity.md](capacity.md)、単位あたりの原価は [infrastructure.md](infrastructure.md) の 9 節。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-10：データモデル

データモデルの工程で、索引だった [data-model.md](data-model.md) を、表の目録と ER 図を持つ正本（[data-model/](data-model/) の 15 のファイル）に書き直した。名前・列・置き場所の決め（D-1〜D-30）と、直した領域の文書の一覧は [data-model.md](data-model.md) の 7 節。ADR の決定は変えていない。アーキテクチャに関わる 2 件は推奨の案で次のとおり決めた。

- **T&S の暗号文の鍵**：取引のメッセージ・コメントの保持の写し、通報の証拠、権利者の連絡先、法令の申出者は「T&S の鍵」で暗号化すると決まっていたが（[messaging-and-comments.md](messaging-and-comments.md) の 4.3 節、[trust-and-safety.md](trust-and-safety.md) の 17 節）、[ADR-0069](../decisions/0069-key-layout-and-vault-envelope-encryption.md) の鍵の一覧にない。**推奨：KMS の鍵 `kms-ts` を足し、`Decrypt` を `trust-safety` のタスクの役割と、法務の書き出しのジョブだけに与える**。データの鍵は content の `data_keys`（`purpose = 'ts'`）に包んで置く。案：content の保存時の鍵 `kms-content` を使う（採らない。DB を読める役割がそのまま本文を読めてしまう）。security の領域で ADR-0069 に注記するか後継の ADR を起票する。
- **記録のバケット `records`**：決済・運送会社の Webhook の本文、外部の明細、全銀の形式のファイル、分割の表の古い区切りの写しを、S3 の `records` のバケットにまとめ、接頭辞ごとに KMS の鍵と書ける役割を分ける。ledger の物（明細、全銀のファイル）は Object Lock のガバナンスのモードで 10 年（[data-model/stores.md](data-model/stores.md) の 3 節）。案：接頭辞ごとに別のバケット（採らない。ライフサイクルと大阪への写しの設定が増えるだけで、鍵と役割の分けは政策でできる）。[infrastructure.md](infrastructure.md) の 4.2 節の S3 の一覧に足した。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「1 つの品は 1 人にだけ売れ、お金と品が離れない」である。払った人は、品を受け取るか、お金を返してもらえる。渡した人は、代金を受け取れる。別の人に売れた品の代金は、だれも払わない。この約束が、どの順番で壊れるかだけを探して、購入から振込までの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

「1 人にだけ売れる」は、出品の行の条件つきの更新と部分一意の索引で守れていた。壊れたのはその後だった。文書のままだと、お金か品が行き場を失う順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 別の人に売れた品の代金を払う（DOC-180） | カードの期限（30 分）で、払ったかを提供者に聞く（まだ）→ A が 3-D セキュアの画面で払う → 聞いた答えのとおり取引を終え、出品を販売中に戻す → B が買う → A の成功の知らせが届く。返すと決めていたのはコンビニ払いの入金だけだった | 提供者で支払いを閉じてから終える。終わった取引への入金は、どこで見つけても全額を返す（[transactions-and-state-machine.md](transactions-and-state-machine.md) の 6.4 節、[payments-and-escrow.md](payments-and-escrow.md) の 8.3 節） |
| 渡した荷物の代金が、買い手に返金される（DOC-181） | 発送の期限が過ぎ、買い手が取り消しを申し出る → 売り手が荷物を渡す → 引き受けの通知が取引に届く前に 48 時間が過ぎる → 取り消して返金し、出品を販売中に戻す | 取り消す前に、運送会社で受け付けを閉じる。もう引き受けていたら、取り消さずに `shipped` へ進める（同 6.4 節、[shipping-integrations.md](shipping-integrations.md) の 6.1 節）。返送の期限も同じ（[disputes-and-customer-support.md](disputes-and-customer-support.md) の 6.3 節） |
| 渡したのに、取引が発送の前のまま残る（DOC-182） | 引き受けの通知で配送の行を進める → 取引に渡す前に処理が止まる → やり直すと「配送はもう進んでいる」ので、取引に渡さない。紛争の間の引き受けと、引き受けより先に届いた例外も、取引に届かなかった | 取引の答えを得るまで渡し続ける。紛争の間は、戻り先を `shipped` に進める。例外も引き受けを含むとみなす（[shipping-integrations.md](shipping-integrations.md) の 5.1・5.2・5.4 節、DT-TXN-001 の行 25） |
| 預かりが空のまま、売り手が発送する（DOC-183） | ポイントを引き当てる → 購入が失敗し、引き当てを戻す → 同じ番号で買い直すと「前に引き当てた」と答える → すぐに `paid` になり、売り手が発送する | 預かりに移せたと確かめてから `paid` にする。支払いの前に終わった取引の分は戻す（[payouts-and-points.md](payouts-and-points.md) の 7.2 節） |
| 消した出品の取引が、いつまでも終わらない（DOC-184） | 取引中の出品を T&S が消す → 買い手が受け取る → 出品を売り切れにする遷移が断られ、同じトランザクションの完了も戻る。異議で出品を戻すと、売れた品をもう一度売れた | 消した出品の取引も最後まで進める。異議で戻す先は、取引で決める（[listings-and-photos.md](listings-and-photos.md) の 4.2 節の行 8a・17） |
| 返すはずの代金が、預かりに残る（DOC-185） | ポイントとカードで払う → 取り消す → `ledger` が `cancelled` を `paid` より先に読み、ポイントだけを返して決着する → 後からカードの代金が預かりに入る | 取引を終える事象に、提供者で確定した額を持たせ、そろうまで決着させない。古い事象も捨てない（[ledger-and-proceeds.md](ledger-and-proceeds.md) の 5.4 節） |
| 返金や振込が途中で止まり、だれも続きをしない（DOC-186） | 依頼の行を書く → 提供者や銀行に出す前に処理が止まる。拾うのは、出した後に結果が不明になったものだけだった | 終わっていない依頼をすべて拾い、同じ番号で出し直す（[payments-and-escrow.md](payments-and-escrow.md) の 9 節、[payouts-and-points.md](payouts-and-points.md) の 6.2 節） |
| 大阪への切り替えで、払った購入が消える。同じ振込を 2 回出す（DOC-187） | A が払う → core の最後の数秒を失う（取引も試行もなく、出品は販売中に戻る）→ 購入を開け、B が買う。振込も、銀行に出した記録を台帳が失うと、もう一度出した | 購入を開ける前に、提供者の一覧と台帳を core と比べて片付ける。振込は、銀行の明細を確かめてから開ける（[disaster-recovery.md](../runbooks/disaster-recovery.md) の 7 と 10） |

- **聞くだけでは足りない。** 「払ったか」「渡したか」を相手先に聞いてから取引を終えても、聞いた後に払え、渡せる。相手先で閉じれば、答えはもう変わらない。
- **直しの部品は、外すと壊れるものだけを残した。** 支払いは「閉じる」「答えを得るまで繰り返す」「それでも来たお金を返す」の 3 つ、発送の前の取り消しは「閉じる」「取引の行のロックの中で確かめる」「取り消した取引に新しい QR を出さない」の 3 つがそろって、はじめて全部の順番で持ちこたえた。
- **翌日の照合は、直す前から穴の一部をふさいでいた。** 遅れたカードの入金は、3 者の照合（E1）が翌日に見つけて返す決まりだった。それでも、買い手はその間お金を失ったままになる。直した後も、閉じた後に入ったお金の知らせまで失われたときは、この照合だけが見つける。渡した荷物の取引を取り消した場合は、運用の待ち行列に出るが、返金と再販売はその前に済んでいた。
- **採らなかった案**：
  - 期限の後に、知らせを待つ時間を足す。遅れには上限がないので、順番は残る。
  - 終えた取引を、後から来た入金や引き受けで生き返らせる。出品は、もう別の人に売れているかもしれない。
- あわせて、文書どうしの食い違いを直した。取り消しで戻るポイントは、元のロットへ戻す（[payments-and-escrow.md](payments-and-escrow.md) の 9 節は「新しいロット」としていた）。期限の冪等キーは、5 分後のやり直しが「前に処理した」にならない形にした。`balance_reservations` の CHECK は、預かりに移した後の戻しを拒んでいた。
- **後から直した 3 つ**（同じ日。どれも使い捨てのモデルで確かめた）：
  - キャンセルの申し出に相手が答えないと、取引が `cancel_requested` のまま残った。運用がこの状態の取引を決める行もなかった。紛争にして、運用が決める（DT-TXN-001 の行 27。DOC-188）。
  - 申し出の 3 回の上限を先に使い切ると、売り手が発送しないときに、買い手が抜けられなかった。発送の期限切れの申し出は数えない（DOC-189）。
  - 大阪への切り替えで配送の受け付けの行を失うと、渡した荷物の通知に合う行がなく、返金されえた。購入を開ける前に、運送会社に聞いて行を書き直す（[disaster-recovery.md](../runbooks/disaster-recovery.md) の 7。DOC-192）。受け付けの一覧か、本システムの参照の番号で引けるかは運送会社によるので（**未検証**）、選定の条件に足した。
- **直していない穴**：発送の期限が過ぎても、買い手が何もしないと、取引は `paid` のまま残る。自動で取り消さないと決めたのは [ADR-0002](../decisions/0002-transaction-state-machine-and-single-purchase.md) なので、PM の判断を待った（DOC-193）。完了の前のチャージバック（DOC-190）と、組み合わせの支払いの一部の返金（DOC-191）も同じである。3 つとも、2026-12-24 に PM が決めた（下の「お金の行き先の 3 つの判断」）。

購入と支払いの期限のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確かめた。モデルに入れていないのは、匿名でない配送で発送の通知より先に渡した荷物、閉じた QR を運送会社が引き受けた場合、チャージバックと返金の重なり、金額の計算、ロックの待ちと速さ、相手先が約束と違う答えを返す場合である。

## 2026-12-24：検索の索引の見直し

ほかの題材の検索で、索引の文書の番号が、中身の変化を表していない穴と、リージョンの切り替えの後に古い文書が新しい文書を拒む穴が見つかった（[Dropbox](../../../dropbox/docs/architecture/design-log.md)、[Slack](../../../slack/docs/runbooks/disaster-recovery.md) の B の手順 10）。同じ形の穴がないかを、出品の検索で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 停止した売り手の出品が、検索に出続ける。停止を解いても戻らないことがある（DOC-332） | 審査員が売り手を止める → 措置の事象が、core に効く前に届き、停止の前の状態を読む。または、停止の前に出品を読んだ indexer の書き込みが、後から届く。どちらも番号が同じなので、そのまま残る | 文書の番号を、出品の番号と売り手の状態の番号の和にする。検索は、core の状態が変わった事象で書き直す（[search-and-discovery.md](search-and-discovery.md) の 4.4 節、[ADR-0018](../decisions/0018-search-index-layout-and-japanese-analysis.md)） |
| 切り替えの後、スナップショットの後の変更が検索に出ない。失ったはずの変更が残る（DOC-337） | 出品を変える → スナップショットの後なので、戻した索引にない。または、東京で変えた後にスナップショットを取り、その変更が大阪に届いていない | 失った範囲が始まる前のスナップショットから戻し、全件を core と比べて書き直す。東京へ戻した後は、残った索引と Valkey の中身を使わない（[disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0073](../decisions/0073-aurora-layout-osaka-dr-and-ledger-rpo.md)） |

- 検索に出ても、停止した売り手の出品は買えない。購入は core の状態で断る。壊れていたのは「措置から検索に出なくなるまで 60 秒」（NFR-016）である。
- **採らなかった案**：
  - 停止の事象だけ、書き込み側から読む。停止の前に読んだ文書が、後から届く順番が残った。
  - 売り手の停止で、全出品の `version` を上げる。`version` は購入の条件と `If-Match` にも使うので、売り手の状態の変化で、買い手の画面の確かめが落ちる。
- **残る制限**：カテゴリやブランドの設定の公開で変わる欄は、番号に入らない。公開の前に読んだ文書が後から届くと、次に出品が変わるまで、前の名前のまま残る。全件を比べる時間は `dr-failover-drill` で測る（**未検証**）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なり、スナップショットを取っている間の書き込みである。

## 2026-12-24：セッションの写しの見直し

取り消したトークンが、Valkey の写しから使えてしまう順番があった（DOC-364）。要求が写しを引く（ない）→ `sessions` を読む（有効）→ 利用者が「これは私ではない」を押し、写しを消す → さっきの要求が、読んだ値で写しを作る。取り消しは 5 秒で効く約束なのに、最長 15 分使えた。

「作りかけ」の印を先に置き、その印が残っているときだけ写しにする形に改めた。行は書き込みの主から読み、消す処理は outbox の事象でもう一度行う（[accounts-and-devices.md](accounts-and-devices.md) の 5.2 節）。どの直しが必要だったかと、採らなかった案は、同じ穴のあった [Airbnb の題材の記録](../../../airbnb/docs/architecture/design-log.md)（同じ日の「セッションの写しの見直し」）に書いた。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：乗っ取られたアカウントを返す順番の見直し

「これは私ではない」で止めたアカウントを、本人に返す手順を、6 つの題材（Airbnb、App Store、Coinbase、Gmail、Kindle、メルカリ）でまとめて見直した。この題材では、次の順番で壊れた（DOC-443）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 返したアカウントに、また入られる | 乗っ取った者がパスキーを足し、メールアドレスを変える → 本人が「これは私ではない」を押す → 口座と電話番号だけを戻し、`locked` を解く → 足されたパスキーで、また入る。足したパスキーで、自分で錠を解くこともできた | 錠を解けるのは、最初の変更より前からあるパスキーか、eKYC だけ。本人が残すと言ったものだけを残してから、最後に解く（[accounts-and-devices.md](accounts-and-devices.md) の 7.3 節） |
| 錠の前に頼まれた振込が、出ていく | 乗っ取った者が振込を頼む → 本人が錠をかける → 振込のまとめは 72 時間の待ちだけを見るので、送る | まとめの前に、「最後に錠を解いた時刻より前に頼まれたか」を見る（[payouts-and-points.md](payouts-and-points.md) の 4.2 節） |
| 錠の間に、仕組みが振込を頼む | 乗っ取った者が口座を変える → 錠がかかる → 売上金の期限が来て、自動の振込の申請が、変えられた口座を覚える → 錠を解いた後に送る | 錠の間は、自動の申請を作らず、次の日に回す（同 9 節） |

- **見る問いは、「頼んだ後に錠がかかったか」では足りない。** 錠の間に、仕組みが頼むことがあるからである。「錠を解く前に頼まれたか」なら、どちらも止まる。
- **引き受けるもの**：本人が頼んでいた振込も取り消し、額を元に戻す。本人が頼み直す。
- **残る制限**：確かめてから銀行に頼むまでの数十秒に錠がかかると、その回の振込は出る。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、出品とアカウントに当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 措置が残っている出品を、また売れる（DOC-468） | 偽ブランドの疑いで消す → 別の案件でも消す → 1 件目の異議が通り、`paused` に戻る → 売り手が再開する | 措置を 1 件 1 行で持ち、ほかに生きている措置がある間は戻さない（[listings-and-photos.md](listings-and-photos.md) の DT-LST-001 の行 17a、[ADR-0011](../decisions/0011-listing-state-machine-and-versions.md)） |
| 審査を待つはずの出品が、また売れる（DOC-468） | 買われる → 規則が保留にする（取引中なので状態は変えない）→ 取引が取り消される → 販売中に戻る | 取引中に付いた保留も行に残し、取引が取り消された時に効かせる（同じ表の行 6a） |
| 本人を確かめる前に、錠が解ける（DOC-469） | 本人が「これは私ではない」を押す → 措置が付いて停止になる → 措置が終わり、`active` に戻る | 理由を別々に持ち、`status` は残っている理由から求める（[accounts-and-devices.md](accounts-and-devices.md) の 9.2 節） |
| 停止が、電話番号を変えるだけで解ける（DOC-469） | 停止される → 番号が別の人のものになり、`phone_unbound` になる → 新しい番号を足す → `active` に戻る | 同じ |

- **「一番重い理由」だけを見ると、別の穴が開いた。** 措置と錠が重なると `suspended` になる。振込の止めが `locked` を待っていると、錠があるのに振込が出る。止めるかどうかは、`status` ではなく、その理由を見て決める。
- **消す仕事も同じだった。** 乗っ取った者が退会を頼み、本人が錠をかける。30 日が過ぎた時に錠を見ないと、本人を確かめている間に消える。錠がある間は消さず、錠を解く前に、退会の申請も本人に見せる。
- **番号の一意の索引も揃えた。** 前の索引は `active`・`restricted`・`locked` だけを見ていたので、停止の間と退会の猶予の間は、番号を押さえていなかった。その間に同じ番号のアカウントができると、元のアカウントを戻せない。消えるまで押さえる形にした。
- **引き受けるもの**：同じ出品に措置が 2 件あると、売り手は 2 件とも異議を出すまで戻せない。

**後から足した 1 つ**（同じ日。DOC-510）：理由を 1 件 1 行にしても、読む順を決めないと、また片方が消えた。措置の終わりと「これは私ではない」が同時に走る → 措置の側は錠をまだ見ていないので、`active` と書く → 錠があるのに、`status` は `active` になる。対象の行をロックしてから、残っている理由を全部読む形にした。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

ログイン、購入、口座の変更には、始まりと終わりがある。その間に錠がかかったり、相手が退会したりすると、何が残るかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 退会した人に、取引が残る（DOC-558） | 退会が取引を数える（0 件）→ 買い手が買う → 退会が、販売中の品を止める → 退会した | 購入は、買い手と売り手の行を先に取る。退会は、自分の行を取ってから、別の文で数える（[transactions-and-state-machine.md](transactions-and-state-machine.md) の 5.2 節、[accounts-and-devices.md](accounts-and-devices.md) の 9.2 節） |
| 退会した人の品が、また販売中に戻って売れる（DOC-558） | 退会を頼み、販売中の品が止まる → 支払いの期限が切れ、別の品が販売中に戻る → 取引を数える（0 件）→ 退会した → 買い手が買う | 買う時に、売り手の行を必ず見る（[transactions-and-state-machine.md](transactions-and-state-machine.md) の 5.1 節） |
| チャージバックの残る人を、30 日で消す（DOC-558） | 退会した → その人へのチャージバックが届く → 30 日たち、個人のデータを消す | 消し始める前に、退会の条件をもう一度見る（[accounts-and-devices.md](accounts-and-devices.md) の 9.2 節） |
| 外したはずのパスキーで、錠が解けた後に入られる（DOC-559） | 乗っ取った者がパスキーを確かめる → 本人が錠をかけ、全セッションが終わる → 本人が見直し、そのパスキーを外す → 錠が解ける → 途中だったログインが、セッションを作る | セッションを作るトランザクションが、`accounts` の行を取り、錠がないことと、パスキーがまだあることを見る（同 5.2 節） |
| 選ばなかったパスキーが、錠が解けた後に足される（DOC-559） | パスキーを足す要求が来る（セッションは生きている）→ 錠がかかり、全セッションが終わる → 本人が見直す → 錠が解ける → パスキーが書かれる | 書くトランザクションが、使っているセッションの行を取り、生きていることを見る（同 5.2 節） |
| 待ちのないまま、新しい口座へ振り込む（DOC-567） | 口座の変更を頼む → 新しい口座が今の口座になる → 振込を頼む → まとめが申請を拾う → 待ちを見る（ない）→ 待ちが書かれる → 銀行に頼む | 新しい口座は `pending` で書き、セッションを見て、待ちを書いてから有効にする。まとめは、申請を拾った後に待ちを読む（[payouts-and-points.md](payouts-and-points.md) の 4.2 節） |
| 錠の前に頼まれた振込が、乗っ取った者の口座へ出る（DOC-568） | 乗っ取った者が振込を頼む（セッションは生きている）→ 本人が錠をかけ、全セッションが終わる → 本人が見直し、口座を戻す → 錠が解ける → 申請が書かれる → まとめが銀行に頼む | 申請の時刻に、書いた時刻ではなく、セッションを確かめた時刻を入れる。解く前の申請として取り消される（同 4.2 節） |

- **片方を見るだけでは、足りなかった。** 錠だけを見ると、錠が解けた後に届いたものを通す。最後に全セッションを終えるだけでは、その後にできるセッションが残る。
- **口座は、待ちやセッションとは別の DB にある。** 1 つのトランザクションでは書けない。待ちを先に書くことと、まとめが申請を拾った後に待ちを読むことの、両方が要った。
- **採らなかった案**：販売中に戻る道ごとに、売り手を見る。道が多く（支払いの期限切れ、審査の終わりなど）、1 つ忘れると抜ける。買う時の 1 か所で見る方が漏れない。
- **採らなかった案**：行を取る文で、一緒に取引を数える。行を待つ間に売れた取引を見落とした。
- **実装で気をつけること**：買い手の権限では、RLS で売り手の行が見えない。見えないことを「止まっていない」と読まないように、状態だけを返す関数で行を取る（[data-model/accounts-devices-and-verification.md](data-model/accounts-devices-and-verification.md) の 2.1 節）。
- **引き受けるもの**：購入のたびに、行のロックが 2 つ増える。同じ売り手への購入どうしは待たない。錠のかかった売り手の品は、買えない。チャージバックや案件が開いている間は、消すのが 30 日より後になる（待てる長さは法務の L5）。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：退会の申請を、本人に知らせる

退会には 30 日の待ちがある。待つのは、頼んだのが本人でなかった時に、取り返せるようにするためである。ところが、申請があったことを、だれにも知らせていなかった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない退会で、アカウントが消える（DOC-572） | 乗っ取った者が退会を申請する → 全セッションが終わり、通知も止まる → 30 日たつ → 消える | 申請を受けた時と、消す 3 日前に、全経路で知らせる。「これは私ではない」で錠がかかる（[accounts-and-devices.md](accounts-and-devices.md) の 9.2 節、[notifications.md](notifications.md) の 6.3 節） |

- **送るだけでは、足りなかった。** 退会の途中は通知を止める決まりが、この知らせまで捨てた。「これは私ではない」も、退会の途中の要求として断られた。どちらも例外にした。
- **残る制限**：30 日の間、メールも端末も見ない人は、気づけない。
- **引き受けるもの**：知らせが、退会の申請のたびに 2 回増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：お金の行き先の 3 つの判断

待ちにしていた 3 件を、PM が案のとおりに決めた。書く前に小さなモデルに全部の順番を実行させ、案に足りない所を足した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 売り手が発送せず、買い手も何もしないと、代金が残り続ける（DOC-193） | 払う → 発送の期限が過ぎる → だれも何もしない | 14 日後に両方へ知らせ、その 7 日後に、受け付けを閉じてから取り消す（[transactions-and-state-machine.md](transactions-and-state-machine.md) の 7.1・8 節） |
| きちんと送った売り手に、代金が渡らない（DOC-190） | 匿名の配送で届く → 完了の前に、カードの不正利用のチャージバックが来る → 負ける → 預かりの全額を充てる | 完了の前の負けにも、負担の表を当てる（[payments-and-escrow.md](payments-and-escrow.md) の 10.1 節） |
| カードで払った額より多い返金を、提供者に頼む（DOC-191） | ポイントとカードで払う → 一部の返金に同意する → 同意した額をそのまま頼む | 使った順の逆に戻す。提供者へは、提供者で払った額まで（同 9 節） |

- **案に足したこと**：
  - 自動の取り消しは、`paid` の間だけ働かせる。別の理由の申し出が開いている間も働かせると、相手が答えられる 48 時間の途中で取引が終わった。
  - チャージバックの負担は、1 回だけ決めて書く。台帳と取引が別々に決めると、その間に届いた配達済みの事象で、結論が分かれた。
  - チャージバックの結果が出るまで、運用も紛争を終えられない。先に続けさせると、預かりが空のまま取引が進んだ。
- **引き受けるもの**：盗まれたカードの損を、本システムが持つ場面が増える。額は毎月、財務が見る。発送が遅れても待ちたい買い手がいても、21 日で終わる。

起こりうる順番は、使い捨てのモデルで全部試した。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、だれも気づかないまま、続きが進む（DOC-584、DOC-586、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したはずの退会が、行われる | 消す前の知らせが届く → 日がたつ → 本人が取り消す → 東京が止まり、取り消しは大阪に届かない → 消える | 知らせた印を空にし、3 日前の知らせからやり直す |
| 本人が止めた口座へ、振込が出る | 待ちが終わる → 本人が「これは私ではない」を押す → 東京が止まり、大阪に届かない → 大阪が振り込む | 振込を開ける前に、直近 30 日の待ちをもう一度知らせ、72 時間を数え直す |
| 担当が止めたアカウントや出品が、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを開ける → 売り買いする | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを当てる |
| 外した端末やブロックが戻ったことを、だれも知らない | 利用者が端末を外し、相手をブロックする → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を知らせ、もう一度確かめてもらう |

- **進んでいる待ちだけをやり直すのでは、足りなかった。** 待ちが終わった直後に止めた分も失われる。もう終わった待ちも、直近 30 日の分はやり直す。
- 取り消した時も、知らせた印を空にする。残すと、もう一度頼んだ時に、知らせないまま消える。
- **した順に全部やり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを当てる。
- **乗っ取りの疑いで止めたアカウントは、最後の決定だけでも足りなかった**（DOC-591）。止める → 見直して、足されたパスキーを外す → 解く → 東京が止まる、の順で、外したパスキーが大阪で戻り、また入られる。解いた後でも、もう一度止めて見直す。最後の決定だけを当てる形は 27 通りのうち 8 で壊れ、直した形は 19 通りで壊れなかった。
- **残る制限**
  - 直前に頼んだ削除は、頼んだこと自体が失われる。アカウントは残るので、本人が気づいて、もう一度頼むしかない。
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 知らせてから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）。
- **引き受けるもの**：計画外の切り替えの後、退会は最長 3 日、振込は最長 72 時間、余分に待つ。

起こりうる順番は、題材に共通の使い捨てのモデルで全部試した。取り消した削除は 33 通りのうち 3 で壊れ、直した形は 56 通りで壊れなかった。止めた口座への支払いは 22 通りのうち 3 で壊れ、直した形は 43 通りで壊れなかった。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
