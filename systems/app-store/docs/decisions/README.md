# Decisions: App Store

App Store の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 基盤と技術の選び方 | proposed |
| [0002](0002-stopping-apps-after-release.md) | 公開後にアプリを止める段階と、端末への届け方 | proposed |
| [0003](0003-trust-chain-and-key-custody.md) | 開発者から端末までの署名チェーンと、鍵の置き方 | proposed |
| [0004](0004-review-pipeline-and-human-decisions.md) | 審査のステートマシンと、自動と人の分担 | proposed |
| [0005](0005-app-build-version-metadata-model.md) | アプリ・ビルド・バージョン・掲載情報の分け方 | proposed |
| [0006](0006-variant-delta-and-staged-distribution.md) | バリアント・差分・段階的なリリースと、大きな配信 | proposed |
| [0007](0007-purchase-and-entitlement-model.md) | 購入と権利のモデル、領収の署名、オフラインの確認 | proposed |
| [0008](0008-subscription-lifecycle.md) | 時間で動く定期購入のライフサイクル | proposed |
| [0009](0009-money-ledger-tax-and-payouts.md) | 台帳・手数料・税・返金・開発者への支払い | proposed |
| [0010](0010-open-distribution-and-payment-routes.md) | ほかのストアと、ほかの支払いの経路への開き方 | proposed |
| [0011](0011-search-ranking-and-review-integrity.md) | 検索・順位・レビューの正しさの守り方 | proposed |
| [0012](0012-privacy-and-minors.md) | 購入履歴の扱い、開発者に表示する範囲、未成年の保護 | proposed |
| [0013](0013-agent-boundaries.md) | AI エージェントに任せる範囲 | proposed |
| [0014](0014-developer-identity-capabilities-and-restrictions.md) | 開発者の確認と、できることの決め方 | proposed |
| [0015](0015-organisation-roles-and-sensitive-operations.md) | 組織の役割と、乗っ取りに備えた重い操作 | proposed |
| [0016](0016-app-transfer-and-ownership-periods.md) | アプリの譲渡と、持ち主の期間 | proposed |
| [0018](0018-submission-snapshots-and-live-pointer.md) | 提出のコピーと、公開するものを指す仕組み | proposed |
| [0019](0019-derived-change-class.md) | 再審査の区分を差分から機械で決める | proposed |
| [0020](0020-declared-remote-behaviour.md) | サーバーで変わる中身の申告の形 | proposed |
| [0022](0022-single-use-analysis-sandboxes.md) | 信用しないバンドルを開く場所と、動かす場所 | proposed |
| [0023](0023-what-counts-as-downloaded-code.md) | 後から取るもののうち、コードと見る線 | proposed |
| [0024](0024-post-release-recheck-selection.md) | 公開後の見直しの選び方と、気づかれない動かし方 | proposed |
| [0026](0026-submission-transitions-and-signed-decisions.md) | 審査の遷移の書き方と、人の決定の証拠 | proposed |
| [0027](0027-auto-approval-conditions.md) | リスクの低い更新を自動で承認する条件 | proposed |
| [0028](0028-review-queue-order-and-assignment.md) | 審査待ち行列の順と、割り当て | proposed |
| [0029](0029-double-review-precedents-and-appeals.md) | 二重審査・過去の例・異議のつなぎ方 | proposed |
| [0031](0031-hybrid-signature-envelope.md) | 署名のエンベロープの形と、量子計算機に備えた 2 方式の署名 | proposed |
| [0032](0032-expiry-revocation-and-trust-bundle.md) | 期限と失効が効く時と、信頼バンドルの配布方法 | proposed |
| [0033](0033-signing-evidence-and-daily-ledger.md) | 署名前に自分で確認する証拠と、署名記録の照合 | proposed |
| [0034](0034-developer-certificate-lifecycle.md) | 開発者の証明書の数・更新・漏れの時の扱い | proposed |
| [0036](0036-variant-axes-and-splitting-rules.md) | バリアントを分ける軸と、分け方の規則のバージョン | proposed |
| [0037](0037-manifest-chunks-and-pack-files.md) | マニフェストの形式と、チャンクをまとめたパックのファイル | proposed |
| [0038](0038-release-pointer-and-manifest-access.md) | 今配るビルドを決める場所と、マニフェストの渡し方 | proposed |
| [0039](0039-phased-release-states-and-auto-pause.md) | 段階的なリリースの状態と、自動の一時停止の判定 | proposed |
| [0040](0040-pack-retention-and-sweep.md) | パックのファイルの残し方と掃除 | proposed |
| [0042](0042-privileged-install-agent-and-verify-order.md) | 検証を行う部分の置き場所と、番号を戻さない規則 | proposed |
| [0043](0043-stoplist-storage-and-launch-guard.md) | 端末での停止リストの保管と、起動前の確認 | proposed |
| [0044](0044-device-contract-versions.md) | 端末との契約のバージョンと、互換期間 | proposed |
| [0046](0046-stoplist-format-head-and-heartbeat.md) | 停止リストの形式と、ヘッドの定期の出し直し | proposed |
| [0047](0047-enforcement-approval-payload.md) | 停止の承認が署名する中身と、誤りの範囲を表示する画面 | proposed |
| [0048](0048-stop-reach-measurement.md) | 停止の到達率を、アプリの一覧を集めずに測る方法 | proposed |
| [0051](0051-orders-attempts-and-unknown-results.md) | 注文と決済の試行の状態、結果が分からないときの閉じ方 | proposed |
| [0052](0052-entitlement-lines-and-folding.md) | 権利の出どころごとの行と、イベントの畳み込み | proposed |
| [0053](0053-per-app-device-bound-entitlement-proofs.md) | アプリごとに分けた、端末に結ぶ権利の証明と時計の扱い | proposed |
| [0056](0056-subscription-transition-table-and-billing-holds.md) | 定期購入の遷移の全表と、請求を止める印 | proposed |
| [0057](0057-billing-anchor-and-contract-time-zone.md) | 期間を数える起点の付け替えと、契約の地域の暦 | proposed |
| [0058](0058-renewal-spread-and-retry-schedule.md) | 更新の請求のばらし方と、失敗の種類ごとの試行の予定 | proposed |
| [0059](0059-price-changes-consent-and-introductory-offers.md) | 価格の改訂への同意と、導入の割引の一度だけの規則 | proposed |
| [0061](0061-refund-cases-and-automatic-lines.md) | 返金の案件の状態と、規則だけで認める線 | proposed |
| [0062](0062-chargebacks-and-entitlements.md) | チャージバックの間の権利と、争うかどうかの決め方 | proposed |
| [0063](0063-developer-events-versions-and-history.md) | 開発者への通知の番号と、履歴の API での取り直し | proposed |
| [0065](0065-price-points-and-fx-proposals.md) | 価格の段階と、ほかの国の価格の案の作り方 | proposed |
| [0066](0066-commission-schedule-lookup.md) | 料率の表の引き方と、率を決める時刻 | proposed |
| [0067](0067-consumption-tax-decision-and-rounding.md) | 消費税区分の決め方と、端数処理 | proposed |
| [0068](0068-journal-types-and-cumulative-refunds.md) | 仕訳の型と、部分の返金の割り方 | proposed |
| [0071](0071-monthly-close-and-payout-run.md) | 月の締めの日程と、支払いの一括の流れ | proposed |
| [0072](0072-payout-holds-and-negative-balances.md) | 支払いの保留の条件と、負の残高の扱い | proposed |
| [0073](0073-cross-border-payouts-and-withholding.md) | 国外への支払いの為替と、源泉徴収の持ち方 | proposed |
| [0075](0075-family-sharing-as-derived-entitlements.md) | 家族の共有を、元の権利から作る行にすること | proposed |
| [0076](0076-guardian-approval-bound-to-purchase.md) | 保護者の承認を商品・価格・1 回に結ぶこと | proposed |
| [0077](0077-age-band-source-and-transitions.md) | 年齢区分の出どころと、上がり方・変え方 | proposed |
| [0079](0079-search-index-per-storefront.md) | 検索用索引の単位と、アプリ名の鍵 | proposed |
| [0080](0080-ranking-formula-and-usage-signal.md) | 検索の順位の式と、使い続けた割合の測り方 | proposed |
| [0081](0081-charts-window-and-contribution-caps.md) | ランキングの種類と時間のウィンドウ、寄与の上限 | proposed |
| [0083](0083-integrity-events-decisions-and-recount.md) | 数えるイベントと判断の分け方、数え直しの仕組み | proposed |
| [0084](0084-displayed-rating-and-reset.md) | 表示する平均の計算と、評価の数え直し | proposed |
| [0085](0085-review-text-moderation-and-reviewer-identity.md) | レビューの文の扱い、書いた人の表示方法、消す理由 | proposed |
| [0087](0087-baseline-only-path-and-store-registry.md) | 基準の審査だけの経路と、ほかのストアの登録簿 | proposed |
| [0088](0088-payment-route-tokens-and-notices.md) | 支払いの経路に入る印と、通知画面 | proposed |
| [0089](0089-route-reports-invoices-and-audits.md) | 報告の取引、手数料の請求、監査 | proposed |
| [0091](0091-legal-config-catalog.md) | `legal.*` のマニフェストと、表示の事項の持ち方 | proposed |
| [0092](0092-transparency-report-pipeline.md) | 透明性レポートの数の作り方 | proposed |
| [0093](0093-public-authority-requests.md) | 公的機関の求めの受け付けと、2 つに分けた決定 | proposed |
| [0095](0095-aws-accounts-and-trust-boundaries.md) | AWS のアカウントの分け方と、アカウントをまたぐ経路 | proposed |
| [0096](0096-operator-access-and-audit-log.md) | 運用者の権限、監査ログ、承認と署名の照合 | proposed |
| [0097](0097-independent-watch-account.md) | 本番の外に置く監視と、「確認できていない」の扱い | proposed |
| [0098](0098-osaka-recovery-with-stop-path-first.md) | 大阪への切り替えと、停止の経路を先に戻す順序 | proposed |
| [0099](0099-data-classes-and-retention.md) | データの区分、ログの中身、保持期間 | proposed |
| [0100](0100-account-rows-and-vault-schema.md) | 買い手のアカウントの行と、連絡先・生年月日の保管庫の置き場所 | proposed |
| [0102](0102-own-sign-in-for-buyers-and-developers.md) | 買い手と開発者を分けた、自前のサインイン | proposed |
| [0103](0103-recovery-strength-and-staged-return.md) | 復旧した人に、購入済みアイテムはすぐ戻し、お金・家族・公開は 72 時間待つ | proposed |
<!-- adr-index:end -->
