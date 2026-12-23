# Design log: Airbnb

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-10：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも領域の文書の工程と E1〜E20 の PoC・試験で覆りうる。

- **空室の持ち方**：泊の範囲の `stay_claims` と排他の制約。泊ごとの行で空室を持つ案は、日程の変更・長い滞在・準備の日で行の数と更新の数が増え、二重の予約を一意の制約で止められても準備の日を表しにくいので外した（[ADR-0002](../decisions/0002-availability-representation-and-double-booking.md)）。
- **準備の日**：予約の後ろに 0〜2 泊。`block_span = [check_in, check_out + prep_nights)`。前後の両方の間が、各予約の後ろの間だけで守られる（Google Calendar の題材の [ADR-0033](../../../google-calendar/docs/decisions/0033-booking-creation-and-exclusion.md) と同じ考え方）。
- **検索**：OpenSearch の `date_range` の空きの区間と Valkey の空室の写しの 2 段。ステージ 1 の候補は 300 件（[ADR-0003](../decisions/0003-search-for-date-range-availability.md)）。
- **仮押さえ**：確認の画面の支払いの間 10 分、リクエストは 24 時間。どちらも `stay_claims` の行で、期限の切れた行は次の挿入と 1 分ごとの処理で外す（[ADR-0004](../decisions/0004-booking-state-machine-and-holds.md)）。
- **売上の確定**：即時予約は確定の時。リクエストはオーソリを取り、承認で確定（24 時間はオーソリの期限の中）。分割払いは MVP の後（[ADR-0005](../decisions/0005-payments-hold-capture-and-ledger.md)）。
- **送金の時期**：チェックインの予定の時刻 + 24 時間に release し、次の銀行の締めで送る（本家に寄せた既定値。本家の「チェックインの約 24 時間の後」は統合の工程で記事 3133 で確かめた）。28 泊以上の月ごとの送金は MVP の後。
- **サービス料**：ホストだけの型。既定 15%（本家の多くのホストは 15.5%。本システムの値は設定）。ゲストに見せる額は総額。
- **キャンセルポリシー**：MVP は柔軟（チェックインの 24 時間前まで全額、以後は使った泊と追加の 1 泊を残す）、中程度（5 日前まで全額、以後は追加の 1 泊と残りの泊の 50% を残す）、厳格（30 日前まで全額、7〜30 日前は 50%、7 日未満は返金なし）と、7 日以上前に確定した予約の確定から 24 時間の全額の返金。本家の表（[ヘルプの記事 475](https://www.airbnb.com/help/article/475)）に寄せた。違約金の妥当さは法務の L7。
- **レビュー**：チェックアウトから 14 日、同時の公開（本家に寄せる）。公開の前は直せる、公開の後は直せない。
- **iCal**：取り込みは 15 分ごと、2 年先まで、1 リスティング 5 件まで。書き出しは秘密のアドレス（作り直すと古いアドレスは 404）。
- **位置**：ずらした位置は半径 300〜800 m（人口の密度で変える）の中の決まった点。正確な住所はチェックインの 48 時間前ではなく、確定の時にゲストへ出す（本家の時期は**未検証**。予約の確定の後にゲストが場所を確かめられるほうを選んだ）。
- **180 日の上限**：本システムの予約・仮押さえ・リクエストの泊を、予約と同じトランザクションで数える。他の掲載先の泊は、ホストの申告と取り込んだ予定を `legal.minpaku_count_external_nights` の値に従って数えに足す。値の本番での有効化は法務の L1 の後（[ADR-0006](../decisions/0006-regulatory-night-cap-enforcement.md)）。
- **通貨**：表示は主な 10 通貨。支払いは提供者が対応する通貨でゲストの通貨、他は円。ホストへの送金は MVP は円だけ（[ADR-0008](../decisions/0008-multi-currency-and-fx.md)）。
- **税**：消費税・宿泊税・入湯税の計算の枠と税の表を作る。本システムが預かり納めるかは法務の L4 の後。既定は「ホストが納める。本システムは額を出して明細に書く」。
- **保証金**：MVP は持たない。損害の請求（チェックアウトから 14 日）で扱う。
- **本人確認**：ホストは公開の前に必須。ゲストは、日本の物件の名簿のため、チェックインの前に名簿の項目と旅券（日本に住所のない外国人）を入れる。eKYC の確認は規則で求める（初めての予約、高額、危険の点）。
- **メッセージの絞り込み**：予約の前は電話番号・メールアドレス・URL・外部のサービスの ID・外部の支払いへの誘導を伏せる。確定の後は外部の支払いへの誘導だけを止める。範囲は `legal.message_scan_mode`（法務の L9）。
- **ログイン**：パスキーを勧め、メールの一時コードと外部の ID の提供者。パスワードは持たない（accounts の領域で ADR にする）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

持ち越し（法務、計測・PoC・選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L14） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| ステージ 1 の候補の数、空きの区間の作り方、写しの大きさ | E7 の前の `availability-search-poc` |
| 熱い日付の先着の印、届出住宅のロックの待ち | E9 の前の `hot-dates-booking-poc` |
| 地名の辞書の出どころとライセンス、住所の検索の提供者 | E4 の前の `place-dictionary-poc` |
| iCal の取り込みの間隔と量、相手の対応 | E6 の前の `ical-import-poc` |
| 決済の提供者、為替の相場の提供者、提携銀行、eKYC の提供者、翻訳の提供者、地図の提供者 | E11・E12・E17・E3・E4 の選定の Story |
| core を分ける時期と分け方の鍵、1 リスティングの複数の同じ部屋 | infrastructure・capacity・availability-and-calendars の各領域 |
| 本家の振る舞いで未確認のもの（送金の時期、リクエストの間の日付、正確な住所の時期、料金の提案の方式） | 各領域の文書で公式の資料で確かめる。確かめられなければ未検証のまま、本システムの値を使う |

## 2026-10-10：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。最初の設計の ADR は直接直し、決定を覆した・具体にしたところに日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **予約の時の T&S の `hold`**（[ADR-0057](../decisions/0057-ts-decision-points-and-outcomes.md)、[ADR-0035](../decisions/0035-booking-decision-table-and-deadlines.md) の注記）：予約の `hold` は即時予約をリクエストに回す（`route = 'request_by_ts'`）。T&S が 4 時間以内（`ts_review_due_at`、`request_expires_at` を超えない）に判定し、断りは事象 `ts_decline`、認めるのは `ts_clear`。判定の前のホストの承認は 409 `ts_review_pending`。期限までに判定が出なければホストに任せる。DT-BKG-001 に行 13a・21a・21b・21c を足し、35 行・期限の列 8 つにした（[booking-and-holds.md](booking-and-holds.md) の 6.1.1・7.2 節）。
- **T&S の 150ms の超過**：booking-and-holds の領域は「`allow` で進めて事後の審査」、trust-and-safety の領域は「決定的な一致を確かめて `review`」と書いていた。「`booking` のプロセスの中の写しで決定的な一致（`block` の規則）だけを確かめ、当たれば `block`、当たらなければ進める。後から全部の規則で評価し、`allow` でなければ `review`（`ops_hold` と案件）」に揃え、両方の文書と ADR-0057 に書いた。
- **リクエストの断りの理由**：理由のコードを `dates_not_available`・`group_size`・`house_rules_conflict`・`maintenance`・`other` に、表を `request_declines` に揃えた（正本は [booking-and-holds.md](booking-and-holds.md) の 9 節と [ADR-0038](../decisions/0038-booking-requests-and-arrival-info-release.md)。trust-and-safety の領域の別のコードと `booking_decline_reasons` をやめた）。
- **キャンセルの税**（[ADR-0039](../decisions/0039-cancellation-policy-table-and-refund-decision-table.md)・[ADR-0034](../decisions/0034-tax-collection-model.md) の注記）：「使わなかった泊の税を全部返す。ポリシーに依らない。チェックインの前は全額」を 1 つの規則にし、正本を DT-CXL-001（[cancellations-and-changes.md](cancellations-and-changes.md) の 5.3 節）に置いた。ADR-0034 と [taxes.md](taxes.md) は参照だけにした。返した税・残した税の扱いは法務の確認待ち（L4）。
- **新しいホストの送金**（[ADR-0059](../decisions/0059-fake-listing-signals-and-new-host-holds.md)・[ADR-0048](../decisions/0048-release-payout-batching-and-holds.md)・[ADR-0005](../decisions/0005-payments-hold-capture-and-ledger.md) の注記）：ledger の「最初の予約の release から 72 時間」と T&S の「最初の 3 件、チェックアウトの後 24 時間まで、`host_payable_hold`」を、「最初の 3 件の予約は、各予約の `check_out_at` + 24 時間まで、ledger の `payout_holds`（`kind = 'wait'`、理由 `new_host_first_stays`）でそのホストの送金をバッチから外す。release は時刻どおり、仕訳は動かさない。持ち主は `payouts`」の 1 つにした（[ledger-and-payouts.md](ledger-and-payouts.md) の 7.3 節）。報告があれば T&S が措置の保留をかける。
- **排他の制約の書き方**（[ADR-0002](../decisions/0002-availability-representation-and-double-booking.md) の注記）：見出しと 5 節を `(listing_id =, claim_group <>, block_span &&)` に直した。ADR-0002 の S3 の分け方の鍵も、2 節と同じく置き場所の鍵に直した。
- **S3 の core の分け方**（2 節）：「`listing_id` のハッシュ」を「置き場所の鍵（届出住宅に結んだリスティングは届出住宅の ID、他はリスティングの ID）のハッシュ」に直した（[ADR-0078](../decisions/0078-stage-up-criteria-split-plan-and-unit-cost.md)）。
- **料金の変化と見積もり**（[ADR-0029](../decisions/0029-nightly-price-rules-and-discounts.md)・[ADR-0010](../decisions/0010-listing-states-and-revisions.md) の注記）：料金の規則・日付の上書きの変化は `pricing_version` だけを上げ、`listing_version` を上げない。見積もりは料金の変化で無効にならない（[ADR-0037](../decisions/0037-quote-binding-and-idempotency.md)）。PROP-PRC-003 を直した。
- **正確な住所を出す期間**（[ADR-0038](../decisions/0038-booking-requests-and-arrival-info-release.md) の注記）：`check_out_at + 14 日` と `+ 7 日` が並んでいたので、ADR-0007 の 7 日に揃えた。
- **泊数の上限**：検索の 1〜90 泊、日付を決めない検索の N = 28、税の 90 泊を、MVP の上限の 27 泊に揃えた（[ADR-0017](../decisions/0017-stay-rules-decision-table.md)）。
- **見張りのリスティング**：observability の領域の提案を採り、`listingVisible()` の DT-LST-VIS-001 に行 3a（見張りの利用者だけに見せる）を足した（[listings-and-content.md](listings-and-content.md) の 8 節、[search-and-ranking.md](search-and-ranking.md) の 5.4 節）。
- **名前の揃え**：
  - 共同ホストの役割は `owner`・`full`・`calendar_and_reservations`・`messages_only`（[ADR-0007](../decisions/0007-tenancy-host-accounts-and-rls.md)。calendar-sync・regulatory-compliance-japan・booking-and-holds の `calendar` を直した）。
  - 日付の上書きの列は `calendar_days.nightly_price_override`、書いた主体は `set_by_type`（pricing-and-fees の `calendar_days.price`・`price_source` を直した）。
  - 正確な位置を読む関数は `readExactLocation(viewer, listing_id, purpose)`（security の `openExactLocation` を直した）。本人確認の結果の表は `identity_verifications`（security の `kyc_results` を直した）。
  - Valkey の鍵は `avail:`・`prc:`・`qs:`・`ss:`・`claim:`・`idem:`・`sess:`・`quote:`・`vel:`・`rl:*`・`pmstok:`（infrastructure の `qsum:` を直した）。為替の相場の取り込みは `payments` の `fx-rate-importer`（infrastructure の `ledger` を直した）。
  - 設定の表は `service_fee_schedules`・`cancellation_policies`・`host_cancellation_fee_tables`・`tax_table_versions`・`municipal_rule_sets`・`fx_markup_versions`（delivery の `fee_schedules`・`cancellation_policy_versions` を直した）。`legal.*` の全部の一覧を [data-model/stores.md](data-model/stores.md) の 9.2 節に置き（データモデルの工程で移した）、[delivery.md](delivery.md) の 3.3 節の表に足りない値を足した。
  - runbooks の名前：`double-booking.md`・`calendar-double-booking.md` を [double-booking-or-cap-violation.md](../runbooks/double-booking-or-cap-violation.md)、`safety-incident-response.md` を [safety-incident.md](../runbooks/safety-incident.md)、`payout-delays.md` を [payout-failure.md](../runbooks/payout-failure.md) にした。
- **数の揃え**：為替の上乗せは 200 bp（pricing-and-fees の 8.2 節の例の 2.5% を直し、額を 455.14 ドルに計算し直した）。相場の写しの古さの上限は 2 時間（pricing-and-fees の 6 時間を直した）。S1 の iCal の取得は約 33 件/秒（2 節の 35 を直した）。Valkey の `avail:` は平均 250 バイト（capacity・infrastructure の 0.5 KB を直した）。
- **本家との意図した違い**（1.4 節）：共同ホストの管理を `owner` だけにすること、パスワードを持たないこと、予約の前にゲストの名前と顔の写真を見せないこと、PMS の API の審査、最長 27 泊、厳格の値（本家の厳格と同じと確かめた）、キャンセルの税の返し方、準備の日を含む iCal の書き出し、料金の上書きで無効にならない 15 分の見積もり、ホストだけの 15% のサービス料、位置のずらし方、15 分ごとの iCal の取り込み、`.ics` で終わらない取り込みのアドレス、リクエストの期限、新しいホストの送金の待ち、キャンセルの後のホストの取り分、ホストのキャンセルの罰、正確な住所を出す時期、レビューへの返答を足した。
- **検証の工程での直し（2026-10-10）**：公式の資料を取得し直して、次を確かめ・直した。
  - 本家：キャンセルポリシー（記事 475。本システムの厳格の値が本家の厳格と同じと確かめ、各ポリシーの税の返し方を足した）、サービス料（記事 1857。確認のみ）、送金の時期（記事 3133 で「チェックインの約 24 時間の後」を確かめ、**未検証**を外した。45 日は記事 425）、iCal（記事 99。3 時間、2 年、`.ics`。確認のみ）、レビュー（記事 13。確認のみ）、共同ホスト（記事 1534。確認のみ）。
  - 日本の法令：仲介業者の義務（掲載の前の届出番号の確かめ、表示、6 か月ごとの観光庁への報告、削除の求め）を観光庁のページで確かめ、[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 3・10 節に足した。180 日の数え方の施行規則第 3 条の本文と、届出番号の形（M と数字）は取得できず**未検証**のまま。名簿の項目と 3 年の保存、定期報告（偶数月の 15 日）は観光庁のページのまま。外国人の旅券の写しの保管は、厚生労働省・国土交通省の指導として自治体の案内で確かめた（ICT の本人確認の要件は**未検証**）。旅館業法の令和 5 年の改正（特定要求行為、名簿の職業の削除と連絡先の追加）を自治体の解説で確かめ、L2 に足した（条文の番号は**未検証**）。
  - 宿泊税：東京都（2027-04-01 から 3%、1 万 3 千円未満は免除、簡易宿所・民泊を足す）、大阪府（4 段階、民泊の清掃料を含む）、福岡市（市 150・450 円と県 50 円。条例の施行は 2020-04-01 と確かめて表に入れた）、京都市（2026-03-01 からの 5 段階）を確かめた。京都市の見直しの告知のページは 404 で、改正前の税率は**未検証**にした。
  - AWS：`rds.global_db_rpo`（20 秒以上、全部の二次の遅れが値を超えると主の commit を止める、2 つのリージョンだけのときは二次のパラメーターを既定に）と、switchover の RPO 0 を確かめた（確認のみ）。
- **品質と運用**：
  - 各領域の「テストと性質」の ID の一覧を [quality.md](../quality.md) の 2.2.2 節に置き、漏れの経路の表（2.2.1 節 H）に見張りのリスティング、予約の前のゲストの名前、`hold` の予約、名簿の権限の行を足した。
  - runbooks の手順を、作ったもの（[incident-response.md](../runbooks/incident-response.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[peak-season-operations.md](../runbooks/peak-season-operations.md)、[double-booking-or-cap-violation.md](../runbooks/double-booking-or-cap-violation.md)、[safety-incident.md](../runbooks/safety-incident.md)、[payout-failure.md](../runbooks/payout-failure.md)）と、計画のものに分けた（[runbooks/README.md](../runbooks/README.md) の 4 節）。
  - 表の目録と ER 図を持つデータモデルの正本は [data-model.md](data-model.md)（データモデルの工程で書いた。下の「決定（2026-10-10、データモデル）」）。
- **数値の正本**：
  - SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限は各 ADR と runbooks の 2 節。
  - 期限（仮押さえ 10 分、リクエスト 24 時間とチェックインの 2 時間前の早いほう、見積もり 15 分、T&S の `hold` 4 時間、送金の振り替え チェックイン + 24 時間）は [ADR-0035](../decisions/0035-booking-decision-table-and-deadlines.md) と [booking-and-holds.md](booking-and-holds.md) の 7.3 節。
  - お金（サービス料 15%、為替の上乗せ 200 bp、ホストのキャンセルの罰 10・25・50%、送金のバッチ 銀行の営業日 09:30）は [ADR-0031](../decisions/0031-host-only-service-fee.md)・[ADR-0043](../decisions/0043-fx-rate-snapshots-markup-and-staleness.md)・[ADR-0040](../decisions/0040-host-and-ops-cancellations.md)・[ADR-0048](../decisions/0048-release-payout-batching-and-holds.md)。
  - 法令（180 日、年度、外部の泊、名簿の 3 年）は [ADR-0065](../decisions/0065-regulated-nights-fiscal-year-and-external-overflow.md)・[ADR-0067](../decisions/0067-guest-registry-in-vault.md) と `legal.*`（[data-model/stores.md](data-model/stores.md) の 9.2 節）。
  - 期間（レビュー 14 日、損害の請求 14 日、iCal 15 分）は [ADR-0055](../decisions/0055-review-pairs-and-simultaneous-reveal.md)・[ADR-0050](../decisions/0050-damage-claim-lifecycle-and-guest-charge.md)・[ADR-0021](../decisions/0021-ical-import-pipeline-and-safety.md)。
  - 速さの上限（PMS のアプリとホスト 1 秒 20・瞬間 100、アプリ 1 秒 500、検索 1 セッション 1 秒 10 回、IP ごと 1 分 120 件）は [ADR-0068](../decisions/0068-pms-oauth-apps-scopes-and-rate-limits.md)・[search-and-ranking.md](search-and-ranking.md) の 10 節・[security.md](security.md) の 3.3 節。
  - 負荷と費用のモデル（S1 で月 約 4.3 万 USD、予約 1 件 約 2 円（予約の経路）・約 36 円（全原価の按分））は [capacity.md](capacity.md) と [infrastructure.md](infrastructure.md) の 9 節。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-10：データモデル

データモデルの工程で、索引だった [data-model.md](data-model.md) を、表の目録・ER 図・不変条件を持つ正本（[data-model/](data-model/) の 20 のファイル）に書き直した。名前・列・置き場所の食い違いは [data-model.md](data-model.md) の 7 節（D-1〜D-35）で決め、領域の文書を直した。ADR の決定は変えていない。アーキテクチャに関わるものは次の 1 つで、推奨の案で決めた。

- **取り込む iCal のアドレスの暗号化**（D-30）：アドレスは相手の秘密の値を含むが、[ADR-0073](../decisions/0073-key-layout-and-vault-envelope-encryption.md) の用途の鍵に当たるものがなかった。案は (a) `kms-pms-secrets` に文脈 `purpose = ical-url` を足す、(b) 新しい用途の鍵 `kms-ical-secrets` を作る、(c) core の保存時の暗号化だけにする。**(a) を推奨し採った**。外部の連携の秘密（PMS の秘密、Webhook の秘密）と同じ性質で、鍵の数を増やさない。`ical-scheduler` は暗号文を SQS の `ical-fetch` に入れ、DB に接続しない `ical-fetcher` だけが復号する（`kms-pms-secrets` の鍵の政策に `ical-fetcher` の役割と文脈 `ical-url` を足す）。security の領域で ADR-0073 の後継か注記にする。
- 他の決め事（`ledger_accounts` の名前、`_bps`、S3 のバケットの名前、`search_sample_checks`、Webhook の表を content に、`reservation_settlements` の主キー、通知の重複の鍵、最小の形で足した表など）は、データモデルの中の名前と形の決定で、[data-model.md](data-model.md) の 7 節にある。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は 2 つある。「同じ夜を 2 組に売らない」と、「払った人は、泊まれるか、返してもらえる」である。この 2 つが、どの順番で壊れるかだけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

文書のままだと、次の 4 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 同じ夜が 2 組に売れる（DOC-148） | A が仮押さえをして払う → 10 分が過ぎる → B の予約が、期限の切れた A の行を外して入る → A の成功の知らせが届き、行を見ずに確定する | 確定の前に、`confirmClaim` が行を確かめる。なければ取り直し、取れなければ取り消して返す（[booking-and-holds.md](booking-and-holds.md) の 7.2 節） |
| 払ったのに、部屋もお金もない（DOC-149） | A の 10 分が過ぎる → 期限の処理が照会する（まだ払っていない）→ A が払う → `payments` が成功を記録する（予約はまだ続いているので、返さない）→ 期限の処理が取り消す → 成功の知らせが届く（予約は終わっているので、何もしない） | 返すかどうかは、知らせを受けた遷移の関数だけが決める。返金のキーは試行ごとにする（[payments-and-fx.md](payments-and-fx.md) の 6.4 節） |
| 日程の変更で、今の夜まで失う。差額が返らない（DOC-150） | 差額を払う → 新しい夜の行が期限で外れる → 他のゲストが入る → 成功の知らせが届き、古い行だけを外す。または、変更が期限で失敗した後に成功が届く | `swapClaims` は、新しい行を持ってから古い行を外す。差額の冪等キーは変更ごとにし、試行に `alteration_id` を持たせる（[cancellations-and-changes.md](cancellations-and-changes.md) の 7.3 節） |
| 外で売れたと知っている夜を、もう一度売る（DOC-151） | A が仮押さえをする → 他のサイトで同じ夜が売れ、取り込む（重なるので、食い違いとして記録するだけ）→ A が払わずに期限が過ぎる → 埋め直す前に B が予約する | `claimStay` は、開いた食い違いのある夜を断る（[availability-and-calendars.md](availability-and-calendars.md) の 4.5 節） |

- **2 つ目の穴は、どちらの係も「相手がやる」と思っていたために空いた。** `payments` は「予約が終わっていたら返す」、`booking` は「返金は `payments` がする」と書いてあった。決める係を 1 つにした。
- **直しは、どれも必要だった。** 予約は 2 つの直しのうち片方だけでは壊れる。日程の変更は、行の確かめ、返金、変更ごとのキー、試行ごとの返金のキーの 4 つがそろって、はじめて全部の順番で持ちこたえた。
- **採らなかった案**：
  - 支払いの答えが来るまで仮押さえを延ばし続ける。決済の提供者が止まると、その夜がだれにも売れないまま残る。照会の延長は、これまでどおり 3 回までにする。
  - `settleAttempt` が予約の行をロックして決める。正しくできるが、返すかどうかの規則が `payments` と決定表の 2 か所に分かれる。
- あわせて、`architecture/README.md` のリクエストの流れが「承認で確定し、その後で売上を確定する」となっていたのを、[ADR-0035](../decisions/0035-booking-decision-table-and-deadlines.md) の順（売上の確定が成功してから確定）に揃えた（DOC-152）。キューの表に `booking` と `payments` が受け取る行がなかったので足した（DOC-153）。

予約の確定のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。日程の変更と外部の予定は、使い捨てのモデルで確かめた。モデルに入れていないのは、泊の一部だけの重なりと準備の日、180 泊の上限との組み合わせ、ロックの待ちと速さ、提供者が約束と違う答えを返す場合である。

## 2026-12-24：検索の索引の見直し

ほかの題材の検索で、索引の文書の番号が、中身の変化を表していない穴と、リージョンの切り替えの後に古い文書が新しい文書を拒む穴が見つかった（[Dropbox](../../../dropbox/docs/architecture/design-log.md)、[Slack](../../../slack/docs/runbooks/disaster-recovery.md) の B の手順 10）。同じ形の穴がないかを、リスティングの検索で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 届出の切れたリスティングや、停止したホストのリスティングが、検索に戻る（DOC-329） | 予約が入り、indexer がリスティングを読む → 届出が切れ、別の indexer が「出さない」と読む → 「出さない」が先に届き、文書を消す → 前に読んだ文書が届く。番号が同じなので、また入る | 検索に出してよいかを決める値の変化でも `search_version` を上げる。文書は消さず、出さない印だけの文書を書く（[search-and-ranking.md](search-and-ranking.md) の 4.4 節、[ADR-0024](../decisions/0024-listing-index-layout-and-stay-ranges.md)） |
| 切り替えの後、失ったはずの変更が検索にだけ残る。スナップショットの後の変更は抜ける（DOC-330） | 東京でリスティングを変える → 索引に書く → スナップショットを取る → 東京を失い、その変更は大阪に届いていない → スナップショットから戻す | 失った範囲が始まる前のスナップショットから戻し、全件の番号を core と比べて書き直す。東京へ戻した後は、残った索引と Valkey の写しを使わない（[disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0077](../decisions/0077-data-stores-layout-and-osaka-dr.md)） |

- **直しは、どれも必要だった。** 番号を上げるだけで文書を消すと、OpenSearch が消した番号を 60 秒で忘れるので、それより遅れた書き込みで戻った。印を残すだけで番号を上げないと、前に読んだ文書が同じ番号で上書きした。
- 予約そのものは、どの順番でも `reserveStay` が断る。壊れていたのは「届出の失効から検索に出なくなるまで 60 秒」（NFR-006）である。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なり、スナップショットを取っている間の書き込みである。

## 2026-12-24：セッションの写しの見直し

取り消したトークンが、Valkey の写しから使えてしまう順番があった（DOC-363）。要求が写しを引く（ない）→ `sessions` を読む（有効）→ 利用者がログアウトし、写しを消す → さっきの要求が、読んだ値で写しを作る。取り消しは 5 秒で効く約束なのに、最長 15 分使えた。PMS のトークン（60 秒）も同じだった。

「作りかけ」の印を先に置き、その印が残っているときだけ写しにする形に改めた。行は書き込みの主から読み、消す処理は outbox の事象でもう一度行う（[accounts.md](accounts.md) の 5.2 節）。

- **直しは、どれも必要だった。** 印を置いても、遅れている読み出しの写しから読むと、古い値で写しを作れた。主から読んでも、印がないと、取り消しの前に読んだ値を書けた。もう一度消さないと、消す前に処理が止まった時に残った。
- **採らなかった案**：写しを消さずに「取り消した」の印で上書きし、写しと同じ長さ残す。ふだんは持ちこたえた。Valkey の主が替わって最後の書き込みを失うと、印が消え、前に読んだ値で写しを作れた。
- **残る制限**：鍵を消す前の停止と、Valkey の主の交代が、「作りかけ」の 5 秒の間に重なると、古い写しが期限まで残りうる。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：乗っ取られたアカウントを返す順番の見直し

「これは私ではない」で止めたアカウントを、本人に返す手順を、6 つの題材（Airbnb、App Store、Coinbase、Gmail、Kindle、メルカリ）でまとめて見直した。この題材では、次の順番で壊れた（DOC-444）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 返したアカウントに、また入られる | 乗っ取った者がパスキーと共同ホストを足す → 本人が「これは私ではない」を押す → 担当が `locked` を解く → 足されたパスキーか共同ホストで、また入る | 本人が残すと言ったものだけを残し、送金の口座を戻してから、最後に解く（[accounts.md](accounts.md) の 7.4 節） |
| 錠の間も、乗っ取った者の口座へ送る | 送金の口座が変わる → 72 時間の待ちが終わる → 本人が気づき、錠をかける → 次の朝のバッチは待ちだけを見るので、変えられた口座へ送る | ホストのアカウントが `locked` の間は、終わりのない待ちを返す（同 7.3 節） |
| バッチを作った後の錠が、効かない | 09:00 にバッチを作る → 09:10 に本人が錠をかける → 09:30 に銀行へ頼む | 頼む直前に、錠と口座をもう一度見る。違えば取りやめ、次の営業日に今の口座へ送る（[ledger-and-payouts.md](ledger-and-payouts.md) の 7.2 節） |

- **直しは、どれも必要だった。** 錠だけを 2 回見ると、09:00 と 09:30 の間に、錠がかかり、担当が口座を戻し、錠を解いた時に、変えられた口座の行がそのまま送られた。口座だけを見ると、担当が口座を戻す前の朝に、変えられた口座へ送った。
- **あわせて直した食い違い**：錠の間も共同ホストが予約の案内を続ける、という文があった。DT-HST-001 の 1 は、錠の間は全員を拒むとしている。表を正とし、CS が代わりに進める形に揃えた。CS の手間と、ゲストが待つ時間が増える。共同ホストに続けさせるなら、乗っ取った者が足した共同ホストと見分ける方法が要る。
- **引き受けるもの**：09:00 と 09:30 の間に本人が口座を変えたときも、その日の分は、72 時間の待ちの後になる。
- **残る制限**：銀行に頼んだ後に錠をかけても、その送金は止められない。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、リスティング、アカウント、届出住宅に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 休ませていたリスティングが、断りなく予約できる（DOC-485） | ホストが休ませる → 措置で止まる → 異議が通る → 公開に戻る | 止まる前の状態を覚え、そこへ戻す（[listings-and-content.md](listings-and-content.md) の 4.2 節、[ADR-0010](../decisions/0010-listing-states-and-revisions.md)） |
| 措置が残っているリスティングが、公開される（DOC-485） | 措置が 2 件付く → 1 件の異議が通る → 公開に戻る | 措置を 1 件 1 行で持ち、1 件でも残れば止めたままにする（[trust-and-safety.md](trust-and-safety.md) の 5.5 節） |
| 終わった措置が、また効く（DOC-485） | 措置を決める → 異議が通る → 知らせが逆の順に届き、措置が後から当たる | 措置の ID ごとの行に、付いた時刻と終わった時刻を書く。終わりがあれば、後から届いた措置は効かない（同じ節） |
| 本人を確かめる前に、錠が解ける（DOC-486） | 本人が「これは私ではない」を押す → 措置が付いて停止になる → 措置が終わり、`active` に戻る | 理由を別々に持ち、状態は残っている理由から求める（[accounts.md](accounts.md) の 10.2 節） |
| 錠があるのに、送金が出る（DOC-486） | 錠がかかる → 措置が付き、状態が `suspended` に見える → 送金のバッチは `locked` だけを待つ | 送金は、状態ではなく錠を見る（同 7.3 節、[ledger-and-payouts.md](ledger-and-payouts.md) の 7.2 節） |
| 本人を確かめている間に、アカウントが消える（DOC-486） | 乗っ取った者が退会を頼む → 本人が錠をかける → 30 日が過ぎ、消去が始まる | 錠がある間は消さない。錠を解く前に、退会の申請も本人に見せる（同 7.4・10.2 節） |
| 停止の終わりや、退会の取り消しができない（DOC-487） | 停止か退会の申請 → その間に、同じメールアドレスで別のアカウントができる → 元のアカウントを戻せない | `deleted` になるまで、宛先を押さえる（同 4.2 節） |
| 行政の要請で止めた物件が、公開に戻る（DOC-488） | 要請で止める → 許可の期限が切れる → ホストが期限を直す → `verified` に戻る | 止める理由を 1 件 1 行で持つ（[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 4.2 節、[ADR-0064](../decisions/0064-registration-types-and-number-verification.md)） |

- **止まる前の状態を覚えるだけでは足りなかった。** 措置が 2 件の時に、1 件目の終わりで戻った。1 件 1 行と、両方が要る。
- **採らなかった案**：止める理由の欄を残し、その欄にある理由だけを外せるようにする。後から付いた理由が欄を上書きするので、先に付いた理由が残っていても開いた。
- **あわせて見たもの**：レビューの削除も、同じレビューに 2 件の措置が付く。1 件が取り消されても戻さない形にした（[reviews.md](reviews.md) の 7 節）。送金の保留（`payout_holds`）は、初めから 1 件 1 行だった。
- **引き受けるもの**：同じリスティングに措置が 2 件あると、ホストは 2 件とも異議を出すまで戻せない。
- **残る制限**：PMS のアプリの停止は、1 つの状態のまま残した。解くのは運用の人だけで、その時に理由を読むからである。誤って解くことは、仕組みでは防いでいない。
- **決めずに残したもの**：期限の付いた措置を、だれがいつ終わらせるか（DOC-489）。番号を直して確かめ直す間に、新しい予約を受けるか。4.2 節の本文は受けるとし、予約の判定と公開の表は `verified` だけを通す（DOC-490）。

**後から足した 1 つ**（同じ日。DOC-510）：理由を 1 件 1 行にしても、読む順を決めないと、また片方が消えた。措置の終わりと「これは私ではない」が同時に走る → 措置の側は錠をまだ見ていないので、`active` と書く → 錠があるのに、`users.status` は `active` になる。リスティングと届出住宅には、もうロックがあった。対象の行をロックしてから、残っている理由を全部読む形にした。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

ログイン、予約、口座の変更には、始まりと終わりがある。その間に錠がかかったり、相手が退会したりすると、何が残るかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 見積もりの後に止まったリスティングが、予約される（DOC-557） | ゲストが確認の画面を開き、見積もりができる → リスティングが措置で止まる → 予約がリスティングの行を取る → 予約が入る。見積もりと比べるのはバージョンだけで、止まってもバージョンは変わらない | 行を取った後に、公開中であることも見る。違えば 409 `listing_unavailable`（[booking-and-holds.md](booking-and-holds.md) の 5.1・6.2 節） |
| 退会した人に、予約が残る（DOC-558） | 退会が予約を数える（0 件）→ ほかの人が予約する → 公開中のリスティングを止める → 退会した | 予約は、ゲストとホストの行を先に取る。退会は、自分の行を取ってから、別の文で数える（[accounts.md](accounts.md) の 10.2 節） |
| チャージバックの残る人を、30 日で消す（DOC-558） | 退会した → その人へのチャージバックが届く → 30 日たち、個人のデータを消す | 消し始める前に、退会の条件をもう一度見る（同 10.2 節） |
| 外したはずのパスキーで、錠が解けた後に入られる（DOC-559） | 乗っ取った者がパスキーを確かめる → 本人が錠をかけ、全セッションが終わる → 本人が見直し、そのパスキーを外す → 錠が解ける → 途中だったログインが、セッションを作る | セッションを作るトランザクションが、`users` の行を取り、錠がないことと、パスキーがまだあることを見る（同 5.2 節） |
| 選ばなかったパスキーが、錠が解けた後に足される（DOC-559） | パスキーを足す要求が来る（セッションは生きている）→ 錠がかかり、全セッションが終わる → 本人が見直す → 錠が解ける → パスキーが書かれる | 書くトランザクションが、使っているセッションの行を取り、生きていることを見る（同 5.2 節） |
| 待ちのないまま、新しい口座へ送金が出る（DOC-567） | 口座の変更を頼む → 新しい口座が今の口座になる → バッチが待ちを見る（ない）→ 待ちが書かれる → バッチが、今の口座で送金の行を作る → 30 分後、口座を比べて銀行に頼む | 新しい口座は `pending` で書き、セッションを見て、待ちを書いてから有効にする。銀行に頼む直前にも、待ちを見る（[ledger-and-payouts.md](ledger-and-payouts.md) の 7.1・7.2 節） |

- **片方を見るだけでは、足りなかった。** 錠だけを見ると、錠が解けた後に届いたものを通す。最後に全セッションを終えるだけでは、その後にできるセッションが残る。
- **口座・セッション・待ちは、別々の DB にある。** 1 つのトランザクションでは書けない。順を決めるだけで守れた。銀行に頼む直前の見直しと、待ちを先に書くことの、どちらか片方では足りなかった。
- **採らなかった案**：リスティングが止まった時に、見積もりを全部無効にする。止める道はいくつもあり、1 つ忘れると抜ける。予約の 1 か所で見る方が漏れない。
- **採らなかった案**：行を取る文で、一緒に予約を数える。行を待つ間に入った予約を見落とした。
- **実装で気をつけること**：ゲストの権限では、RLS でホストの行が見えない。見えないことを「止まっていない」と読まないように、状態だけを返す関数で行を取る（[data-model/accounts-hosts-and-cohosts.md](data-model/accounts-hosts-and-cohosts.md) の 3.1 節）。
- **引き受けるもの**：予約のたびに、行のロックが 2 つ増える。錠のかかったホストには、新しい予約が入らない。退会を頼むとリスティングは休みになり、取り消した後は、ホストが自分で再開する。チャージバックや案件が開いている間は、消すのが 30 日より後になる（待てる長さは法務の L8）。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：退会の申請を、本人に知らせる

退会には 30 日の待ちがある。待つのは、頼んだのが本人でなかった時に、取り返せるようにするためである。ところが、申請があったことを、だれにも知らせていなかった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない退会で、アカウントが消える（DOC-572） | 乗っ取った者が退会を申請する → 全セッションが終わり、通知も止まる → 30 日たつ → 消える | 申請を受けた時と、消す 3 日前に、全経路で知らせる。「これは私ではない」で錠がかかる（[accounts.md](accounts.md) の 10.2 節） |
| 外した共同ホストが、戻ってくる（DOC-580） | 招待が 2 通出る（メールアドレスあてと、電話番号あて）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外した時刻より前に作った招待では、戻れないようにする（[host-tools-and-api.md](host-tools-and-api.md) の 4.3 節） |

- **送るだけでは、足りなかった。** 退会の途中は通知を止める決まりが、この知らせまで捨てた。「これは私ではない」も、退会の途中の要求として断られた。どちらも例外にした。
- **残る制限**：30 日の間、メールも SMS も端末も見ない人は、気づけない。
- **引き受けるもの**：知らせが、退会の申請のたびに 2 回増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
