# 保留中の判断と食い違い

人の判断を待っているものを 1 か所に集めた一覧。エージェントは草案を書くが承認はしない（[process.md](process.md) の 2 節）ので、判断の待ちは文書のあちこちに残る。この一覧はそれを見失わないためにある。

- 1 節と 2 節は自動で生成する（`npm run open-decisions`）。`npm run check` が、生成し直していなければ落とす。
- 3〜5 節は手で書く。見つけた人（エージェントを含む）が行を足し、判断した人が「状態」を直す。解いたら、行を消さずに状態を「解決」にし、直したコミットか PR を書く。月に 1 回、解決の行を消す。
- 判断するのはロールの持ち主である。確認先は [process.md](process.md) の「判断に迷ったときの確認先」に従う（要件 → PM、設計と ADR → Dev、テスト → QA、本番 → Ops）。

## 1. 承認を待つ ADR（自動）

`status: proposed` の ADR。持ち主（Dev、範囲に関わるものは PM も）が読み、`accepted` にするか、直すか、退ける。検証や規模の段階を待ってから承認するものは、`decide_after` を書いて「判断する時点を待つもの」に分ける。

<!-- proposed-adrs:start -->
**今判断が要るもの**

| 題材 | ADR | 決定 | 起票日 |
| --- | --- | --- | --- |
| app-store | [ADR-0001](../systems/app-store/docs/decisions/0001-platform-and-stack.md) | 基盤と技術の選び方 | 2026-12-23 |
| app-store | [ADR-0002](../systems/app-store/docs/decisions/0002-stopping-apps-after-release.md) | 公開の後にアプリを止める段と、端末への届け方 | 2026-12-23 |
| app-store | [ADR-0003](../systems/app-store/docs/decisions/0003-trust-chain-and-key-custody.md) | 開発者から端末までの署名の鎖と、鍵の置き方 | 2026-12-23 |
| app-store | [ADR-0004](../systems/app-store/docs/decisions/0004-review-pipeline-and-human-decisions.md) | 審査のステートマシンと、自動と人の分担 | 2026-12-23 |
| app-store | [ADR-0005](../systems/app-store/docs/decisions/0005-app-build-version-metadata-model.md) | アプリ・ビルド・バージョン・掲載情報の分け方 | 2026-12-23 |
| app-store | [ADR-0006](../systems/app-store/docs/decisions/0006-variant-delta-and-staged-distribution.md) | バリアント・差分・段階のリリースと、大きな配信 | 2026-12-23 |
| app-store | [ADR-0007](../systems/app-store/docs/decisions/0007-purchase-and-entitlement-model.md) | 購入と権利のモデル、領収の署名、オフラインの確認 | 2026-12-23 |
| app-store | [ADR-0008](../systems/app-store/docs/decisions/0008-subscription-lifecycle.md) | 時間で動く定期購入のライフサイクル | 2026-12-23 |
| app-store | [ADR-0009](../systems/app-store/docs/decisions/0009-money-ledger-tax-and-payouts.md) | 台帳・手数料・税・返金・開発者への支払い | 2026-12-23 |
| app-store | [ADR-0010](../systems/app-store/docs/decisions/0010-open-distribution-and-payment-routes.md) | ほかのストアと、ほかの支払いの道への開き方 | 2026-12-23 |
| app-store | [ADR-0011](../systems/app-store/docs/decisions/0011-search-ranking-and-review-integrity.md) | 検索・順位・レビューの正しさの守り方 | 2026-12-23 |
| app-store | [ADR-0012](../systems/app-store/docs/decisions/0012-privacy-and-minors.md) | 購入の履歴の扱い、開発者に見せる範囲、未成年の保護 | 2026-12-23 |
| app-store | [ADR-0013](../systems/app-store/docs/decisions/0013-agent-boundaries.md) | AI エージェントに任せる範囲 | 2026-12-23 |
| app-store | [ADR-0014](../systems/app-store/docs/decisions/0014-developer-identity-capabilities-and-restrictions.md) | 開発者の確認と、できることの決め方 | 2026-12-23 |
| app-store | [ADR-0015](../systems/app-store/docs/decisions/0015-organisation-roles-and-sensitive-operations.md) | 組織の役割と、乗っ取りに備えた重い操作 | 2026-12-23 |
| app-store | [ADR-0016](../systems/app-store/docs/decisions/0016-app-transfer-and-ownership-periods.md) | アプリの譲渡と、持ち主の期間 | 2026-12-23 |
| app-store | [ADR-0018](../systems/app-store/docs/decisions/0018-submission-snapshots-and-live-pointer.md) | 提出の写しと、公開するものを指す仕組み | 2026-12-23 |
| app-store | [ADR-0019](../systems/app-store/docs/decisions/0019-derived-change-class.md) | 再審査の級を、差分から機械で決める | 2026-12-23 |
| app-store | [ADR-0020](../systems/app-store/docs/decisions/0020-declared-remote-behaviour.md) | サーバーで変わる中身の申告の形 | 2026-12-23 |
| app-store | [ADR-0022](../systems/app-store/docs/decisions/0022-single-use-analysis-sandboxes.md) | 信用しないバンドルを開く場所と、動かす場所 | 2026-12-23 |
| app-store | [ADR-0023](../systems/app-store/docs/decisions/0023-what-counts-as-downloaded-code.md) | 後から取るもののうち、コードと見る線 | 2026-12-23 |
| app-store | [ADR-0024](../systems/app-store/docs/decisions/0024-post-release-recheck-selection.md) | 公開の後の見直しの選び方と、気づかれない動かし方 | 2026-12-23 |
| app-store | [ADR-0026](../systems/app-store/docs/decisions/0026-submission-transitions-and-signed-decisions.md) | 審査の遷移の書き方と、人の決定の証拠 | 2026-12-23 |
| app-store | [ADR-0027](../systems/app-store/docs/decisions/0027-auto-approval-conditions.md) | 危険の低い更新を自動で承認する条件 | 2026-12-23 |
| app-store | [ADR-0028](../systems/app-store/docs/decisions/0028-review-queue-order-and-assignment.md) | 審査の待ち行列の順と、割り当て | 2026-12-23 |
| app-store | [ADR-0029](../systems/app-store/docs/decisions/0029-double-review-precedents-and-appeals.md) | 二重の審査・過去の例・異議のつなぎ方 | 2026-12-23 |
| app-store | [ADR-0031](../systems/app-store/docs/decisions/0031-hybrid-signature-envelope.md) | 署名の封筒の形と、量子計算機に備えた 2 方式の署名 | 2026-12-23 |
| app-store | [ADR-0032](../systems/app-store/docs/decisions/0032-expiry-revocation-and-trust-bundle.md) | 期限と失効が効く時と、信頼のバンドルの配り方 | 2026-12-23 |
| app-store | [ADR-0033](../systems/app-store/docs/decisions/0033-signing-evidence-and-daily-ledger.md) | 署名の前に自分で確かめる証拠と、署名の記録の照合 | 2026-12-23 |
| app-store | [ADR-0034](../systems/app-store/docs/decisions/0034-developer-certificate-lifecycle.md) | 開発者の証明書の数・更新・漏れの時の扱い | 2026-12-23 |
| app-store | [ADR-0036](../systems/app-store/docs/decisions/0036-variant-axes-and-splitting-rules.md) | バリアントを分ける軸と、分け方の規則のバージョン | 2026-12-23 |
| app-store | [ADR-0037](../systems/app-store/docs/decisions/0037-manifest-chunks-and-pack-files.md) | 目録の形と、チャンクをまとめた詰め合わせのファイル | 2026-12-23 |
| app-store | [ADR-0038](../systems/app-store/docs/decisions/0038-release-pointer-and-manifest-access.md) | 今配るビルドを決める場所と、目録の渡し方 | 2026-12-23 |
| app-store | [ADR-0039](../systems/app-store/docs/decisions/0039-phased-release-states-and-auto-pause.md) | 段階のリリースの状態と、自動の一時の停止の判定 | 2026-12-23 |
| app-store | [ADR-0040](../systems/app-store/docs/decisions/0040-pack-retention-and-sweep.md) | 詰め合わせのファイルの残し方と掃除 | 2026-12-23 |
| app-store | [ADR-0042](../systems/app-store/docs/decisions/0042-privileged-install-agent-and-verify-order.md) | 検証を行う部分の置き場所と、番号を戻さない規則 | 2026-12-23 |
| app-store | [ADR-0043](../systems/app-store/docs/decisions/0043-stoplist-storage-and-launch-guard.md) | 端末での停止の一覧の保管と、起動の前の確認 | 2026-12-23 |
| app-store | [ADR-0044](../systems/app-store/docs/decisions/0044-device-contract-versions.md) | 端末との契約のバージョンと、互換の期間 | 2026-12-23 |
| app-store | [ADR-0046](../systems/app-store/docs/decisions/0046-stoplist-format-head-and-heartbeat.md) | 停止の一覧の形と、頭の定期の出し直し | 2026-12-23 |
| app-store | [ADR-0047](../systems/app-store/docs/decisions/0047-enforcement-approval-payload.md) | 停止の承認が署名する中身と、誤りの範囲を見せる画面 | 2026-12-23 |
| app-store | [ADR-0048](../systems/app-store/docs/decisions/0048-stop-reach-measurement.md) | 停止の届いた割合を、アプリの一覧を集めずに測る方法 | 2026-12-23 |
| app-store | [ADR-0051](../systems/app-store/docs/decisions/0051-orders-attempts-and-unknown-results.md) | 注文と決済の試行の状態、結果が分からないときの閉じ方 | 2026-12-23 |
| app-store | [ADR-0052](../systems/app-store/docs/decisions/0052-entitlement-lines-and-folding.md) | 権利の出どころごとの行と、出来事の畳み込み | 2026-12-23 |
| app-store | [ADR-0053](../systems/app-store/docs/decisions/0053-per-app-device-bound-entitlement-proofs.md) | アプリごとに分けた、端末に結ぶ権利の証明と時計の扱い | 2026-12-23 |
| app-store | [ADR-0056](../systems/app-store/docs/decisions/0056-subscription-transition-table-and-billing-holds.md) | 定期購入の遷移の全表と、請求を止める印 | 2026-12-23 |
| app-store | [ADR-0057](../systems/app-store/docs/decisions/0057-billing-anchor-and-contract-time-zone.md) | 期間を数える起点の付け替えと、契約の地域の暦 | 2026-12-23 |
| app-store | [ADR-0058](../systems/app-store/docs/decisions/0058-renewal-spread-and-retry-schedule.md) | 更新の請求のばらし方と、失敗の種類ごとの試みの予定 | 2026-12-23 |
| app-store | [ADR-0059](../systems/app-store/docs/decisions/0059-price-changes-consent-and-introductory-offers.md) | 価格の改訂への同意と、導入の割引の一度だけの規則 | 2026-12-23 |
| app-store | [ADR-0061](../systems/app-store/docs/decisions/0061-refund-cases-and-automatic-lines.md) | 返金の案件の状態と、規則だけで認める線 | 2026-12-23 |
| app-store | [ADR-0062](../systems/app-store/docs/decisions/0062-chargebacks-and-entitlements.md) | チャージバックの間の権利と、争うかどうかの決め方 | 2026-12-23 |
| app-store | [ADR-0063](../systems/app-store/docs/decisions/0063-developer-events-versions-and-history.md) | 開発者への通知の番号と、履歴の API での取り直し | 2026-12-23 |
| app-store | [ADR-0065](../systems/app-store/docs/decisions/0065-price-points-and-fx-proposals.md) | 価格の段と、ほかの国の価格の案の作り方 | 2026-12-23 |
| app-store | [ADR-0066](../systems/app-store/docs/decisions/0066-commission-schedule-lookup.md) | 料率の表の引き方と、率を決める時刻 | 2026-12-23 |
| app-store | [ADR-0067](../systems/app-store/docs/decisions/0067-consumption-tax-decision-and-rounding.md) | 消費税の区分の決め方と、端数の処理 | 2026-12-23 |
| app-store | [ADR-0068](../systems/app-store/docs/decisions/0068-journal-types-and-cumulative-refunds.md) | 仕訳の型と、部分の返金の割り方 | 2026-12-23 |
| app-store | [ADR-0071](../systems/app-store/docs/decisions/0071-monthly-close-and-payout-run.md) | 月の締めの日程と、支払いの一括の流れ | 2026-12-23 |
| app-store | [ADR-0072](../systems/app-store/docs/decisions/0072-payout-holds-and-negative-balances.md) | 支払いの保留の条件と、負の残高の扱い | 2026-12-23 |
| app-store | [ADR-0073](../systems/app-store/docs/decisions/0073-cross-border-payouts-and-withholding.md) | 国外への支払いの為替と、源泉徴収の持ち方 | 2026-12-23 |
| app-store | [ADR-0075](../systems/app-store/docs/decisions/0075-family-sharing-as-derived-entitlements.md) | 家族の共有を、元の権利から作る行にすること | 2026-12-23 |
| app-store | [ADR-0076](../systems/app-store/docs/decisions/0076-guardian-approval-bound-to-purchase.md) | 保護者の承認を、商品・価格・1 回に結ぶこと | 2026-12-23 |
| app-store | [ADR-0077](../systems/app-store/docs/decisions/0077-age-band-source-and-transitions.md) | 年齢の区分の出どころと、上がり方・変え方 | 2026-12-23 |
| app-store | [ADR-0079](../systems/app-store/docs/decisions/0079-search-index-per-storefront.md) | 検索の索引の単位と、アプリの名前の鍵 | 2026-12-23 |
| app-store | [ADR-0080](../systems/app-store/docs/decisions/0080-ranking-formula-and-usage-signal.md) | 検索の順位の式と、使い続けた割合の測り方 | 2026-12-23 |
| app-store | [ADR-0081](../systems/app-store/docs/decisions/0081-charts-window-and-contribution-caps.md) | ランキングの種類と時間の窓、寄与の上限 | 2026-12-23 |
| app-store | [ADR-0083](../systems/app-store/docs/decisions/0083-integrity-events-decisions-and-recount.md) | 数える出来事と判断の分け方、数え直しの仕組み | 2026-12-23 |
| app-store | [ADR-0084](../systems/app-store/docs/decisions/0084-displayed-rating-and-reset.md) | 見せる平均の計算と、評価の数え直し | 2026-12-23 |
| app-store | [ADR-0085](../systems/app-store/docs/decisions/0085-review-text-moderation-and-reviewer-identity.md) | レビューの文の扱い、書いた人の見せ方、消す理由 | 2026-12-23 |
| app-store | [ADR-0087](../systems/app-store/docs/decisions/0087-baseline-only-path-and-store-registry.md) | 基準の審査だけの道と、ほかのストアの登録簿 | 2026-12-23 |
| app-store | [ADR-0088](../systems/app-store/docs/decisions/0088-payment-route-tokens-and-notices.md) | 支払いの道に入る印と、知らせの画面 | 2026-12-23 |
| app-store | [ADR-0089](../systems/app-store/docs/decisions/0089-route-reports-invoices-and-audits.md) | 報告の取引、手数料の請求、監査 | 2026-12-23 |
| app-store | [ADR-0091](../systems/app-store/docs/decisions/0091-legal-config-catalog.md) | `legal.*` の目録と、表示の事項の持ち方 | 2026-12-23 |
| app-store | [ADR-0092](../systems/app-store/docs/decisions/0092-transparency-report-pipeline.md) | 透明性の報告の数の作り方 | 2026-12-23 |
| app-store | [ADR-0093](../systems/app-store/docs/decisions/0093-public-authority-requests.md) | 公的機関の求めの受け付けと、2 つに分けた決定 | 2026-12-23 |
| app-store | [ADR-0095](../systems/app-store/docs/decisions/0095-aws-accounts-and-trust-boundaries.md) | AWS のアカウントの分け方と、アカウントをまたぐ経路 | 2026-12-23 |
| app-store | [ADR-0096](../systems/app-store/docs/decisions/0096-operator-access-and-audit-log.md) | 運用者の権限、監査ログ、承認と署名の照合 | 2026-12-23 |
| app-store | [ADR-0097](../systems/app-store/docs/decisions/0097-independent-watch-account.md) | 本番の外に置く見張りと、「確かめられていない」の扱い | 2026-12-23 |
| app-store | [ADR-0098](../systems/app-store/docs/decisions/0098-osaka-recovery-with-stop-path-first.md) | 大阪への切り替えと、停止の経路を先に戻す順序 | 2026-12-23 |
| app-store | [ADR-0099](../systems/app-store/docs/decisions/0099-data-classes-and-retention.md) | データの区分、ログの中身、保持の期間 | 2026-12-23 |
| app-store | [ADR-0100](../systems/app-store/docs/decisions/0100-account-rows-and-vault-schema.md) | 買い手のアカウントの行と、連絡先・生年月日の金庫の置き場所 | 2026-12-23 |
| app-store | [ADR-0102](../systems/app-store/docs/decisions/0102-own-sign-in-for-buyers-and-developers.md) | 買い手と開発者を分けた、自前のサインイン | 2026-12-23 |
| app-store | [ADR-0103](../systems/app-store/docs/decisions/0103-recovery-strength-and-staged-return.md) | 復旧した人に、買った物はすぐ戻し、お金・家族・公開は 72 時間待つ | 2026-12-23 |
| bitwarden | [ADR-0001](../systems/bitwarden/docs/decisions/0001-platform-and-stack.md) | 共通の基盤に載せ、暗号の処理は端末の Rust の 1 つの核に閉じる | 2026-12-23 |
| bitwarden | [ADR-0002](../systems/bitwarden/docs/decisions/0002-key-hierarchy-and-server-knowledge.md) | アカウントの鍵を端末で作り、サーバーには包んだ鍵だけを預ける | 2026-12-23 |
| bitwarden | [ADR-0003](../systems/bitwarden/docs/decisions/0003-login-with-opaque-and-kdf.md) | ログインは OPAQUE で行い、引き伸ばしは端末の Argon2id で行う | 2026-12-23 |
| bitwarden | [ADR-0004](../systems/bitwarden/docs/decisions/0004-ciphertext-format-and-crypto-agility.md) | 暗号文は COSE の形で文脈に結び、方式は番号の組で替える | 2026-12-23 |
| bitwarden | [ADR-0005](../systems/bitwarden/docs/decisions/0005-organization-sharing-and-key-verification.md) | 共有はコレクションごとの鍵を人ごとに包み、相手の公開鍵を確かめる | 2026-12-23 |
| bitwarden | [ADR-0006](../systems/bitwarden/docs/decisions/0006-recovery-without-operator-access.md) | 回復は利用者の回復コードと組織の回復の鍵で行い、運用者は回復できない | 2026-12-23 |
| bitwarden | [ADR-0007](../systems/bitwarden/docs/decisions/0007-encrypted-sync-and-conflicts.md) | 項目ごとに暗号文を同期し、認証した目録で戻しと欠けを見つける | 2026-12-23 |
| bitwarden | [ADR-0008](../systems/bitwarden/docs/decisions/0008-autofill-and-passkey-origin.md) | 自動入力とパスキーは、送り元を確かめ、利用者の操作でだけ動かす | 2026-12-23 |
| bitwarden | [ADR-0009](../systems/bitwarden/docs/decisions/0009-client-integrity-and-distribution.md) | クライアントは再現できるビルドと 2 人の署名で配り、Web の残る穴を明記する | 2026-12-23 |
| bitwarden | [ADR-0010](../systems/bitwarden/docs/decisions/0010-unlocked-state-and-lock.md) | 解錠の鍵はメモリにだけ置き、自動で施錠し、生体は OS の鍵の保管を使う | 2026-12-23 |
| bitwarden | [ADR-0011](../systems/bitwarden/docs/decisions/0011-breached-password-check.md) | 漏えいの照合は、端末からハッシュの先頭だけを直接に問い合わせる | 2026-12-23 |
| bitwarden | [ADR-0012](../systems/bitwarden/docs/decisions/0012-organization-admin-and-audit.md) | 組織の監査は中身を持たず、サーバーが見た事実と端末の申告を分ける | 2026-12-23 |
| bitwarden | [ADR-0013](../systems/bitwarden/docs/decisions/0013-agent-boundaries.md) | 作るエージェントは暗号・回復・署名を決めず、使うエージェントには鍵を渡さない | 2026-12-23 |
| bitwarden | [ADR-0014](../systems/bitwarden/docs/decisions/0014-derivation-labels-and-context-encoding.md) | 導出のラベルと文脈の符号化 | 2026-12-23 |
| bitwarden | [ADR-0015](../systems/bitwarden/docs/decisions/0015-single-seal-function-with-key-mark.md) | 共通鍵の封の形と、鍵の印の導き方 | 2026-12-23 |
| bitwarden | [ADR-0016](../systems/bitwarden/docs/decisions/0016-hpke-envelope-and-sender-authentication.md) | 公開鍵の包みの形と、送り手の確かめ方 | 2026-12-23 |
| bitwarden | [ADR-0017](../systems/bitwarden/docs/decisions/0017-account-rekey-replaces-identity.md) | アカウントの鍵の入れ替えの範囲 | 2026-12-23 |
| bitwarden | [ADR-0019](../systems/bitwarden/docs/decisions/0019-opaque-identifiers-and-keyservice-limits.md) | OPAQUE の識別子と、login-keyservice の中の試行の上限 | 2026-12-23 |
| bitwarden | [ADR-0020](../systems/bitwarden/docs/decisions/0020-passkey-unlock-with-prf.md) | パスキーの PRF を使う解錠 | 2026-12-23 |
| bitwarden | [ADR-0021](../systems/bitwarden/docs/decisions/0021-device-approval-with-qr-and-psk.md) | 新しい端末の承認での鍵の渡し方 | 2026-12-23 |
| bitwarden | [ADR-0022](../systems/bitwarden/docs/decisions/0022-device-sessions-and-step-up.md) | 端末のセッションと、認証のやり直し | 2026-12-23 |
| bitwarden | [ADR-0024](../systems/bitwarden/docs/decisions/0024-manifest-header-chain-and-buckets.md) | 目録を見出し・組の表・組の 3 段に分け、見出しの鎖を 180 日残す | 2026-12-23 |
| bitwarden | [ADR-0025](../systems/bitwarden/docs/decisions/0025-local-store-and-locked-sync.md) | 未送信の変更は暗号化して先に手元へ保存し、施錠中は確かめずに取り置く | 2026-12-23 |
| bitwarden | [ADR-0026](../systems/bitwarden/docs/decisions/0026-resend-after-restore-epoch.md) | 復旧の後は、手元の見出しの鎖をそのまま継ぎ足して戻す | 2026-12-23 |
| bitwarden | [ADR-0027](../systems/bitwarden/docs/decisions/0027-history-trash-and-long-offline.md) | 履歴・ゴミ箱は中身の中に持ち、競合の負けた値は利用者が見るまで残す | 2026-12-23 |
| bitwarden | [ADR-0028](../systems/bitwarden/docs/decisions/0028-content-and-key-wrap-in-separate-rows.md) | 項目の中身と鍵の包みを別の行に置き、端末が作る ID に時刻を入れない | 2026-12-23 |
| bitwarden | [ADR-0029](../systems/bitwarden/docs/decisions/0029-signed-roster-chain.md) | 名簿は全体を毎回書き、変更できる役割が署名した鎖にする | 2026-12-23 |
| bitwarden | [ADR-0030](../systems/bitwarden/docs/decisions/0030-collection-access-list-and-groups.md) | コレクションの権限の表に署名し、グループは端末が人へ展開する | 2026-12-23 |
| bitwarden | [ADR-0031](../systems/bitwarden/docs/decisions/0031-invitation-and-fingerprint-entry.md) | 指紋は「一致した」を押させず、聞いた数字を入れさせる | 2026-12-23 |
| bitwarden | [ADR-0032](../systems/bitwarden/docs/decisions/0032-member-removal-and-staged-rekey.md) | 脱退は名簿で締め、鍵の世代は下書きを作って 1 回で切り替える | 2026-12-23 |
| bitwarden | [ADR-0034](../systems/bitwarden/docs/decisions/0034-recovery-code-encoding-and-derivation.md) | 回復コードの形と導出 | 2026-12-23 |
| bitwarden | [ADR-0035](../systems/bitwarden/docs/decisions/0035-recovery-waits-and-sealed-vault.md) | 回復の待ちと、作り直しの前の保管庫の扱い | 2026-12-23 |
| bitwarden | [ADR-0036](../systems/bitwarden/docs/decisions/0036-organization-recovery-flow-and-key.md) | 組織の回復の流れと、回復の鍵の入れ替え | 2026-12-23 |
| bitwarden | [ADR-0038](../systems/bitwarden/docs/decisions/0038-fill-channel-bound-to-document.md) | 入力の値は、文書に結んだ通り道で渡す | 2026-12-23 |
| bitwarden | [ADR-0039](../systems/bitwarden/docs/decisions/0039-field-detection-rules.md) | 入力欄は、端末の中の一般の規則と、組み込みの補助の辞書で見つける | 2026-12-23 |
| bitwarden | [ADR-0040](../systems/bitwarden/docs/decisions/0040-save-prompt-and-draft-first.md) | 保存の提案は拡張の画面で行い、生成した値は入力の前に下書きにする | 2026-12-23 |
| bitwarden | [ADR-0041](../systems/bitwarden/docs/decisions/0041-equivalent-domains-by-owner.md) | 同等のドメインは、利用者か組織の管理者が登録した組だけを使う | 2026-12-23 |
| bitwarden | [ADR-0042](../systems/bitwarden/docs/decisions/0042-extension-passkey-interception.md) | 拡張のパスキーは、ページの呼び出しを中継して受け、範囲の外はブラウザに返す | 2026-12-23 |
| bitwarden | [ADR-0043](../systems/bitwarden/docs/decisions/0043-rp-id-and-client-data-responsibility.md) | RP ID を確かめる者と clientData を作る者を、口ごとに決める | 2026-12-23 |
| bitwarden | [ADR-0044](../systems/bitwarden/docs/decisions/0044-passkey-registration-durability.md) | パスキーは保存してから返し、バックアップの印はサーバーが受けた時に立てる | 2026-12-23 |
| bitwarden | [ADR-0046](../systems/bitwarden/docs/decisions/0046-extension-key-holding-context.md) | 拡張の鍵は、Chrome では offscreen の文書、ほかでは背後のページが持つ | 2026-12-23 |
| bitwarden | [ADR-0047](../systems/bitwarden/docs/decisions/0047-extension-permissions-and-isolation.md) | 拡張は https のページに小さな部品だけを常駐させ、ページ側の部品を信用しない | 2026-12-23 |
| bitwarden | [ADR-0048](../systems/bitwarden/docs/decisions/0048-web-client-containment.md) | Web のクライアントは未送信の変更だけを手元に置き、専用の Worker と CSP で囲む | 2026-12-23 |
| bitwarden | [ADR-0049](../systems/bitwarden/docs/decisions/0049-generator-and-totp.md) | 生成は vault-core の一様な乱数で行い、TOTP の種は項目の中に置く | 2026-12-23 |
| bitwarden | [ADR-0051](../systems/bitwarden/docs/decisions/0051-mobile-local-store-and-fill-index.md) | スマートフォンの手元の DB は暗号文のまま持ち、入力用の索引を暗号化して添える | 2026-12-23 |
| bitwarden | [ADR-0052](../systems/bitwarden/docs/decisions/0052-autofill-extension-unlock-by-os-key.md) | 自動入力の拡張は OS の鍵の保管で解錠し、拡張の中で Argon2id を動かさない | 2026-12-23 |
| bitwarden | [ADR-0053](../systems/bitwarden/docs/decisions/0053-android-fill-entry-points.md) | Android は自動入力サービスと Credential Manager を使い、ユーザー補助を使わない | 2026-12-23 |
| bitwarden | [ADR-0055](../systems/bitwarden/docs/decisions/0055-dual-build-comparison-and-signing-gate.md) | 2 か所のビルドを署名の前で比べ、一致したものだけを署名する | 2026-12-23 |
| bitwarden | [ADR-0056](../systems/bitwarden/docs/decisions/0056-public-release-log.md) | リリースの公開の記録を自分で持ち、第三者の追記の記録に固定する | 2026-12-23 |
| bitwarden | [ADR-0057](../systems/bitwarden/docs/decisions/0057-rollout-stages-per-store.md) | 段階の公開をストアごとの仕組みに写し、Web は同時に 2 つまでにする | 2026-12-23 |
| bitwarden | [ADR-0058](../systems/bitwarden/docs/decisions/0058-minimum-and-blocked-client-versions.md) | 古いクライアントは読み出しだけにし、悪いバージョンは全部拒む | 2026-12-23 |
| bitwarden | [ADR-0059](../systems/bitwarden/docs/decisions/0059-import-by-preview-and-rerun.md) | 取り込みは端末で解き、確認の後に入れ、やり直しで増えない | 2026-12-23 |
| bitwarden | [ADR-0060](../systems/bitwarden/docs/decisions/0060-portable-encrypted-export.md) | 暗号化した書き出しは、本サービスがなくても開ける形にする | 2026-12-23 |
| bitwarden | [ADR-0061](../systems/bitwarden/docs/decisions/0061-health-results-in-system-items.md) | 健康の検査の結果は、まとめた項目に置き、元の項目を書き換えない | 2026-12-23 |
| bitwarden | [ADR-0063](../systems/bitwarden/docs/decisions/0063-signed-policies-that-only-tighten.md) | 組織の方針は所有者が署名し、守りを強める向きにだけ効かせる | 2026-12-23 |
| bitwarden | [ADR-0064](../systems/bitwarden/docs/decisions/0064-audit-event-shape-and-delivery-ranges.md) | 監査は種類の欄を必ず持ち、「渡した」は範囲で 1 行にまとめる | 2026-12-23 |
| bitwarden | [ADR-0065](../systems/bitwarden/docs/decisions/0065-support-console-without-takeover-actions.md) | サポートの画面から、乗っ取りに使える操作を外す | 2026-12-23 |
| bitwarden | [ADR-0067](../systems/bitwarden/docs/decisions/0067-plans-entitlements-and-seats.md) | プランは組織の機能だけを分け、席は参加した人の期間の最大で数える | 2026-12-23 |
| bitwarden | [ADR-0068](../systems/bitwarden/docs/decisions/0068-payment-provider-and-sales-channels.md) | 請求は決済の代行に任せ、S1 は組織の契約を Web だけで売る | 2026-12-23 |
| bitwarden | [ADR-0069](../systems/bitwarden/docs/decisions/0069-behaviour-after-payment-stops.md) | 支払いが止まっても、閲覧・更新・書き出し・守りの操作は続けられる | 2026-12-23 |
| bitwarden | [ADR-0070](../systems/bitwarden/docs/decisions/0070-legal-config-catalog.md) | 法務の結論は `legal.*` のカタログで持ち、未設定なら送らない・売らない側にする | 2026-12-23 |
| bitwarden | [ADR-0071](../systems/bitwarden/docs/decisions/0071-authority-requests-and-preservation.md) | 開示の求めは案件で受け、持っているものの範囲だけを 2 人で取り出す | 2026-12-23 |
| bitwarden | [ADR-0072](../systems/bitwarden/docs/decisions/0072-external-destination-register.md) | 外部へ送る情報を 1 つの台帳で持ち、画面と通信の検査に同じものを使う | 2026-12-23 |
| bitwarden | [ADR-0073](../systems/bitwarden/docs/decisions/0073-deletion-order-and-precedence.md) | 消す時は、保全・取り消しの待ち・期限の順に見て、鍵の包みから先に消す | 2026-12-23 |
| bitwarden | [ADR-0074](../systems/bitwarden/docs/decisions/0074-key-inventory-and-rotation.md) | 運用の鍵を 1 つの台帳で持ち、鍵ごとに失った時と漏れた時を決める | 2026-12-23 |
| bitwarden | [ADR-0075](../systems/bitwarden/docs/decisions/0075-operator-access-and-split-of-secrets.md) | 運用者は常設の権限を持たず、DB と種に同じ人が届かないようにする | 2026-12-23 |
| bitwarden | [ADR-0076](../systems/bitwarden/docs/decisions/0076-vulnerability-intake-and-disclosure.md) | 脆弱性の報告を公開の窓口で受け、直した後に守れなかったことも公表する | 2026-12-23 |
| bitwarden | [ADR-0078](../systems/bitwarden/docs/decisions/0078-accounts-network-and-separation-of-duties.md) | AWS のアカウント、ドメイン、API の入口の分け方 | 2026-12-23 |
| bitwarden | [ADR-0079](../systems/bitwarden/docs/decisions/0079-osaka-warm-standby-and-reopen-order.md) | 大阪への切り替えの形と、書き込みを開けるまでの順序 | 2026-12-23 |
| bitwarden | [ADR-0080](../systems/bitwarden/docs/decisions/0080-short-backup-retention.md) | DB のバックアップの保持の長さと、置き場所 | 2026-12-23 |
| bitwarden | [ADR-0081](../systems/bitwarden/docs/decisions/0081-row-retention-where-undecided.md) | 期間の決まっていない行は、使い終わったら短く消し、争いに要る行は 1 年残す | 2026-12-23 |
| bitwarden | [ADR-0082](../systems/bitwarden/docs/decisions/0082-content-free-server-telemetry.md) | サーバーの記録に載せる項目と、利用者の印 | 2026-12-23 |
| bitwarden | [ADR-0083](../systems/bitwarden/docs/decisions/0083-client-telemetry-counts-to-watch.md) | 端末の計測の中身と、受け取る場所 | 2026-12-23 |
| bitwarden | [ADR-0084](../systems/bitwarden/docs/decisions/0084-watch-canaries-and-lying-proxy.md) | 外からの見張りの作りと、守りが動いていることの確かめ方 | 2026-12-23 |
| bitwarden | [ADR-0085](../systems/bitwarden/docs/decisions/0085-resync-spreading-and-admission.md) | 取り直しの殺到の散らし方と、受け入れの枠 | 2026-12-23 |
| bitwarden | [ADR-0086](../systems/bitwarden/docs/decisions/0086-shedding-order-and-login-lanes.md) | 過負荷の時に断る順と、ログインの枠 | 2026-12-23 |
| browser-run | [ADR-0001](../systems/browser-run/docs/decisions/0001-platform-and-stack.md) | 制御の面は共通の AWS 基盤、ブラウザは東京のベアメタルに置く | 2026-12-23 |
| browser-run | [ADR-0002](../systems/browser-run/docs/decisions/0002-microvm-isolation-and-threat-model.md) | 1 セッションに 1 つの microVM を当て、ブラウザは破られる前提で守る | 2026-12-23 |
| browser-run | [ADR-0003](../systems/browser-run/docs/decisions/0003-single-use-vms-and-warm-pool.md) | VM は 1 回で捨て、温めた未使用の VM の数で待ち時間を抑える | 2026-12-23 |
| browser-run | [ADR-0004](../systems/browser-run/docs/decisions/0004-session-lifecycle-drain-and-patching.md) | セッションは動かさず、6 時間の寿命と drain で新しいブラウザへ替える | 2026-12-23 |
| browser-run | [ADR-0005](../systems/browser-run/docs/decisions/0005-cdp-gateway-and-command-allowlist.md) | CDP は VM の外の中継で読み、許可の一覧にある命令だけを通す | 2026-12-23 |
| browser-run | [ADR-0006](../systems/browser-run/docs/decisions/0006-egress-proxy-and-ssrf.md) | ブラウザの通信は VM の外のプロキシだけを通し、送り先をそこで決める | 2026-12-23 |
| browser-run | [ADR-0007](../systems/browser-run/docs/decisions/0007-secrets-out-of-context-logs-and-recordings.md) | 秘密は参照で渡し、文脈・ログ・記録に値を出さない | 2026-12-23 |
| browser-run | [ADR-0008](../systems/browser-run/docs/decisions/0008-live-view-and-control-lock.md) | 操作権は 1 つだけにし、人が持つ間は自動の操作を中継で止める | 2026-12-23 |
| browser-run | [ADR-0009](../systems/browser-run/docs/decisions/0009-recording-format-masking-retention.md) | 記録を「操作の記録」と「画面の記録」に分け、信頼の度合いを変える | 2026-12-23 |
| browser-run | [ADR-0010](../systems/browser-run/docs/decisions/0010-prompt-injection-and-approval-gates.md) | 悪い指示は見抜けない前提で、外の関門と人の承認で被害を絞る | 2026-12-23 |
| browser-run | [ADR-0011](../systems/browser-run/docs/decisions/0011-crawler-identity-and-politeness.md) | クローラーは署名で名乗り、全テナントの合計でホストごとに速さを守る | 2026-12-23 |
| browser-run | [ADR-0012](../systems/browser-run/docs/decisions/0012-metering-quotas-and-fairness.md) | 使用量はホストの単調時計で測り、同時の数は台帳のトランザクションで数える | 2026-12-23 |
| browser-run | [ADR-0013](../systems/browser-run/docs/decisions/0013-agent-boundaries.md) | 作り手のエージェントを、本番の VM・秘密・記録・関門の値から外す | 2026-12-23 |
| browser-run | [ADR-0014](../systems/browser-run/docs/decisions/0014-vm-devices-and-scratch-disk.md) | VM の装置を最小の形に固定し、書き込みの層は VM ごとの鍵で暗号化する | 2026-12-23 |
| browser-run | [ADR-0015](../systems/browser-run/docs/decisions/0015-vm-network-without-routing.md) | VM のネットワークには経路を作らず、ホストの中継の口 1 つだけを見せる | 2026-12-23 |
| browser-run | [ADR-0016](../systems/browser-run/docs/decisions/0016-vsock-host-initiated-only.md) | vsock はホストの側からだけつなぎ、host-agent は CDP の中身を読まない | 2026-12-23 |
| browser-run | [ADR-0017](../systems/browser-run/docs/decisions/0017-host-identity-and-quarantine.md) | ホストには短い証明書だけを渡し、外すときは 3 つの相手が拒む「隔離」にする | 2026-12-23 |
| browser-run | [ADR-0020](../systems/browser-run/docs/decisions/0020-pool-target-and-waiting.md) | 温める数は「使える分と起動中の分の合計」で保ち、待ちは台帳の予約の順にする | 2026-12-23 |
| browser-run | [ADR-0021](../systems/browser-run/docs/decisions/0021-host-selection-and-az-balance.md) | ホストは、条件で絞ってから、AZ の偏りと空きで選ぶ | 2026-12-23 |
| browser-run | [ADR-0022](../systems/browser-run/docs/decisions/0022-count-destroying-vms-in-capacity.md) | 容量には壊している途中の VM も数え、AZ を失ったらクロールの分で受ける | 2026-12-23 |
| browser-run | [ADR-0025](../systems/browser-run/docs/decisions/0025-one-session-ledger-for-all-kinds.md) | 3 種類の貸し出しを 1 つの台帳で扱い、遷移を 1 つの関数に閉じる | 2026-12-23 |
| browser-run | [ADR-0026](../systems/browser-run/docs/decisions/0026-timers-run-on-host.md) | 待つ時間と寿命はホストの単調時計で数え、制御の面が止まっても閉じる | 2026-12-23 |
| browser-run | [ADR-0027](../systems/browser-run/docs/decisions/0027-fleet-api-direction-and-host-loss.md) | 割り当ては制御の面からホストへ直接に頼み、失われた判断は 3 つの証拠でする | 2026-12-23 |
| browser-run | [ADR-0028](../systems/browser-run/docs/decisions/0028-session-keyed-partitions-and-durable-idempotency.md) | 台帳はセッションの ID の範囲で日ごとに分け、冪等の鍵は枠と同じ DB に置く | 2026-12-23 |
| browser-run | [ADR-0030](../systems/browser-run/docs/decisions/0030-guest-image-as-separate-artifact.md) | ゲストのイメージを独立の成果物として作り、1 台のホストには 1 世代だけを載せる | 2026-12-23 |
| browser-run | [ADR-0032](../systems/browser-run/docs/decisions/0032-browser-launch-configuration.md) | ブラウザの起動の設定を 1 つに固定し、守りを外す設定を CI で禁じる | 2026-12-23 |
| browser-run | [ADR-0033](../systems/browser-run/docs/decisions/0033-patch-clock-and-rollback-rules.md) | 直しの時計は公開の時刻から始め、欠陥のある世代へは戻さない | 2026-12-23 |
| browser-run | [ADR-0035](../systems/browser-run/docs/decisions/0035-cdp-command-table-and-effects.md) | CDP の命令を 4 つの分類と 4 つの効果で表に書く | 2026-12-23 |
| browser-run | [ADR-0036](../systems/browser-run/docs/decisions/0036-single-owner-gateway-and-virtual-cdp-sessions.md) | 1 つのセッションを 1 つの中継が持ち、CDP のセッションの番号を仮のものにする | 2026-12-23 |
| browser-run | [ADR-0037](../systems/browser-run/docs/decisions/0037-read-connections-and-commands-during-handoff.md) | 見るだけの接続と引き渡しの間の命令を、効果で絞る | 2026-12-23 |
| browser-run | [ADR-0038](../systems/browser-run/docs/decisions/0038-commands-that-clients-always-send.md) | クライアントが必ず送る命令は、直して受け、効かないことを知らせる | 2026-12-23 |
| browser-run | [ADR-0041](../systems/browser-run/docs/decisions/0041-mcp-tools-and-access-profiles.md) | MCP の道具は少ない操作だけにし、許可の範囲は人が登録した設定から選ばせる | 2026-12-23 |
| browser-run | [ADR-0042](../systems/browser-run/docs/decisions/0042-snapshot-form-and-stable-refs.md) | snapshot は見える要素だけの木にし、参照を使う前に確かめ直す | 2026-12-23 |
| browser-run | [ADR-0043](../systems/browser-run/docs/decisions/0043-forced-approval-flow-and-grants.md) | 強制の承認は、すぐ断って待たせず、1 つの対象だけの許しを出す | 2026-12-23 |
| browser-run | [ADR-0046](../systems/browser-run/docs/decisions/0046-synchronous-quick-actions-and-one-retry.md) | 1 回だけの操作は同期で返し、ページを開く前の失敗だけやり直す | 2026-12-23 |
| browser-run | [ADR-0047](../systems/browser-run/docs/decisions/0047-extraction-without-tools-and-with-evidence.md) | 構造化の抽出は、道具を持たないモデルに文字だけを渡し、根拠を確かめる | 2026-12-23 |
| browser-run | [ADR-0048](../systems/browser-run/docs/decisions/0048-result-cache-off-by-default.md) | 1 回だけの操作の結果は既定で写さず、写すときもテナントと資格で分ける | 2026-12-23 |
| browser-run | [ADR-0050](../systems/browser-run/docs/decisions/0050-egress-channel-and-signed-session-policy.md) | VM の通信は host-agent が包み、署名した方針を添えて送る | 2026-12-23 |
| browser-run | [ADR-0051](../systems/browser-run/docs/decisions/0051-egress-proxy-process-split-and-resolver.md) | egress-proxy をつなぐ部分と管理の部分に分け、名前は自前で引く | 2026-12-23 |
| browser-run | [ADR-0052](../systems/browser-run/docs/decisions/0052-allowlist-patterns-and-exceptions.md) | 許可の一覧は名前と下位の 2 つの形だけで書き、例外は承認で足す | 2026-12-23 |
| browser-run | [ADR-0053](../systems/browser-run/docs/decisions/0053-egress-ip-pools-and-affinity.md) | 送り出しの IP を用途で分け、セッションの間は替えない | 2026-12-23 |
| browser-run | [ADR-0056](../systems/browser-run/docs/decisions/0056-file-service-and-quarantine-before-delivery.md) | ファイルは VM の外の file-service が取りに行き、検査が済むまで渡さない | 2026-12-23 |
| browser-run | [ADR-0057](../systems/browser-run/docs/decisions/0057-file-ids-retention-and-delivery-domain.md) | ファイルは番号で扱い、24 時間で消し、別のドメインから渡す | 2026-12-23 |
| browser-run | [ADR-0059](../systems/browser-run/docs/decisions/0059-node-bound-secret-injection.md) | 秘密は入力欄に結んで差し込み、欄の種類も確かめる | 2026-12-23 |
| browser-run | [ADR-0060](../systems/browser-run/docs/decisions/0060-secret-vault-double-check-and-value-path.md) | secret-vault も条件を確かめ、値は使う時にだけ出す | 2026-12-23 |
| browser-run | [ADR-0061](../systems/browser-run/docs/decisions/0061-totp-in-vault-and-human-only-factors.md) | 時刻のワンタイムコードは保管庫で作り、ほかの本人確認は人に渡す | 2026-12-23 |
| browser-run | [ADR-0062](../systems/browser-run/docs/decisions/0062-secret-fingerprints-for-scrubbing.md) | 伏せる側には値でなく、セッションごとの指紋を渡す | 2026-12-23 |
| browser-run | [ADR-0064](../systems/browser-run/docs/decisions/0064-live-view-ticket-redemption.md) | ライブビューのリンクは、人が押した時に 1 回だけ引き換える | 2026-12-23 |
| browser-run | [ADR-0065](../systems/browser-run/docs/decisions/0065-control-transfer-barrier.md) | 操作権は 1 つの処理で移し、途中の命令を片付けてから人に渡す | 2026-12-23 |
| browser-run | [ADR-0066](../systems/browser-run/docs/decisions/0066-invisible-handoff-cleaning-and-return.md) | 見えない引き渡しは、借り手の接続を外して掃除し、返す前に欄を消す | 2026-12-23 |
| browser-run | [ADR-0067](../systems/browser-run/docs/decisions/0067-live-view-stream-and-text-input.md) | 画面は最新の 1 枚だけを送り、文字は人の側で変換して確定した分を送る | 2026-12-23 |
| browser-run | [ADR-0069](../systems/browser-run/docs/decisions/0069-operation-record-writing-and-gaps.md) | 操作の記録は番号を付けてバッチで書き、欠けは欠けとして見せる | 2026-12-23 |
| browser-run | [ADR-0070](../systems/browser-run/docs/decisions/0070-screen-recording-capture-and-masking.md) | 画面の記録は隔離した世界で採り、入力の値を長さごと伏せる | 2026-12-23 |
| browser-run | [ADR-0071](../systems/browser-run/docs/decisions/0071-recording-keys-erasure-and-hold.md) | 記録は 1 つずつの鍵で暗号化し、保全を確かめる仕事だけが消す | 2026-12-23 |
| browser-run | [ADR-0072](../systems/browser-run/docs/decisions/0072-replay-isolation-and-labels.md) | 再生は別のドメインで動かし、画面の記録には信頼できない印を付ける | 2026-12-23 |
| browser-run | [ADR-0074](../systems/browser-run/docs/decisions/0074-crawl-host-lane-and-fair-turns.md) | クロールの順番をホストごとの台帳で数え、テナントの間で交代に回す | 2026-12-23 |
| browser-run | [ADR-0075](../systems/browser-run/docs/decisions/0075-robots-interpretation-and-usage-preferences.md) | robots.txt は RFC 9309 より厳しい側で読み、使い道の申告を必須にする | 2026-12-23 |
| browser-run | [ADR-0076](../systems/browser-run/docs/decisions/0076-bot-signature-scope-and-key-directories.md) | 署名は要求ごとに作って道まで覆い、クロールとほかで鍵を分ける | 2026-12-23 |
| browser-run | [ADR-0077](../systems/browser-run/docs/decisions/0077-site-ownership-and-owner-lane.md) | 所有を確かめたホストには別の列を用意し、普通の列の規則を変えない | 2026-12-23 |
| browser-run | [ADR-0080](../systems/browser-run/docs/decisions/0080-restricted-keys-with-ceilings.md) | API キーは範囲と上限つきの 1 種類にし、キーの上限を超える貸し出しをさせない | 2026-12-23 |
| browser-run | [ADR-0081](../systems/browser-run/docs/decisions/0081-session-connect-token.md) | つなぐ資格は 1 つのセッションだけの署名つきのトークンにし、DB なしで確かめる | 2026-12-23 |
| browser-run | [ADR-0082](../systems/browser-run/docs/decisions/0082-audit-before-granting.md) | 監査は許す部品が許す前に書き、止める操作では後から書く | 2026-12-23 |
| browser-run | [ADR-0083](../systems/browser-run/docs/decisions/0083-row-retention-where-undecided.md) | 期間の決まっていない行は、証は 1 年、使い終わった印は 90 日で消す | 2026-12-23 |
| browser-run | [ADR-0084](../systems/browser-run/docs/decisions/0084-usage-records-from-cumulative-heartbeats.md) | 使用量の行を累計の心拍から組み立て、終わった日に入れる | 2026-12-23 |
| browser-run | [ADR-0085](../systems/browser-run/docs/decisions/0085-usage-close-reconciliation-and-corrections.md) | 使用量は 2 つの物差しで照らしてから締め、後の訂正は減らす向きだけにする | 2026-12-23 |
| browser-run | [ADR-0086](../systems/browser-run/docs/decisions/0086-price-structure-hours-and-contracted-concurrency.md) | 価格の形は、ブラウザ時間の従量と、契約した同時の数にする | 2026-12-23 |
| browser-run | [ADR-0087](../systems/browser-run/docs/decisions/0087-admission-order-kind-slots-and-shortage-tiers.md) | 種類ごとに同時の数を持ち、不足のときは 3 段で保証の分を守る | 2026-12-23 |
| browser-run | [ADR-0089](../systems/browser-run/docs/decisions/0089-metadata-signals-and-human-stop.md) | 悪用は外から見える数だけで見つけ、自動は遅らせるまで、止めるのは人にする | 2026-12-23 |
| browser-run | [ADR-0090](../systems/browser-run/docs/decisions/0090-site-desk-and-global-denylist.md) | サイトの窓口は確かめる前に短く止め、確かめた後に長く止める | 2026-12-23 |
| browser-run | [ADR-0091](../systems/browser-run/docs/decisions/0091-legal-value-catalog-and-unset-side.md) | legal.* の値は一覧で持ち、未設定なら機能を開けない側に倒す | 2026-12-23 |
| browser-run | [ADR-0093](../systems/browser-run/docs/decisions/0093-accounts-and-one-way-network.md) | ホストを別のアカウントに置き、信頼する側からだけつなぐ | 2026-12-23 |
| browser-run | [ADR-0094](../systems/browser-run/docs/decisions/0094-host-replacement-with-surge-and-join-checks.md) | ホストは先に足してから空け、参加の検査に通ったものだけに貸す | 2026-12-23 |
| browser-run | [ADR-0095](../systems/browser-run/docs/decisions/0095-osaka-standby-without-browser-hosts.md) | 大阪には台帳と鍵とイメージを写し、東京が戻っても勝手に戻さない | 2026-12-23 |
| browser-run | [ADR-0099](../systems/browser-run/docs/decisions/0099-telemetry-allowlist-and-pull-from-hosts.md) | 計測に出す項目を許可の一覧で縛り、ホストの計測は取りに行く | 2026-12-23 |
| browser-run | [ADR-0100](../systems/browser-run/docs/decisions/0100-independent-watch-and-session-canaries.md) | 見張りを別のアカウントに置き、普通の借り手と同じ道で攻める | 2026-12-23 |
| browser-run | [ADR-0101](../systems/browser-run/docs/decisions/0101-staged-rollout-with-automatic-rollback.md) | 段ごとに今のバージョンと並べて比べ、外れたら自動で戻す | 2026-12-23 |
| browser-run | [ADR-0102](../systems/browser-run/docs/decisions/0102-semantic-diff-for-loosening-changes.md) | 守りを緩める差分は、規則の意味を計算して見つける | 2026-12-23 |
| coinbase | [ADR-0001](../systems/coinbase/docs/decisions/0001-platform-and-stack.md) | 共通の基盤を引き継ぎ、マッチングだけを Rust で EC2 に置く | 2026-11-15 |
| coinbase | [ADR-0002](../systems/coinbase/docs/decisions/0002-sequencer-and-event-journal.md) | 板ごとの sequencer が順序を決め、MSK の記録を板の正本にする | 2026-11-15 |
| coinbase | [ADR-0003](../systems/coinbase/docs/decisions/0003-matching-rules-and-self-trade-prevention.md) | 価格・時間の優先と自己約定の防止を engine-core にだけ書く | 2026-11-15 |
| coinbase | [ADR-0004](../systems/coinbase/docs/decisions/0004-order-entry-holds-and-idempotency.md) | 注文は sequencer の前に台帳で拘束し、client_order_id で冪等にする | 2026-11-15 |
| coinbase | [ADR-0005](../systems/coinbase/docs/decisions/0005-ledger-balances-and-trade-settlement.md) | 台帳を引き継ぎ、資産ごとの釣り合いと拘束と約定の記帳を足す | 2026-11-15 |
| coinbase | [ADR-0006](../systems/coinbase/docs/decisions/0006-wallet-tiers-and-cold-ratio.md) | ウォレットを 3 段にし、ネットワークにつながる額の上限を legal.* で持つ | 2026-11-15 |
| coinbase | [ADR-0008](../systems/coinbase/docs/decisions/0008-withdrawal-pipeline-and-approvals.md) | 出金をステートマシンにし、許可した宛先と額による承認だけで署名する | 2026-11-15 |
| coinbase | [ADR-0009](../systems/coinbase/docs/decisions/0009-deposits-confirmations-and-own-nodes.md) | 入金は自前のノード 2 台で確かめ、閾値の後に記帳する | 2026-11-15 |
| coinbase | [ADR-0010](../systems/coinbase/docs/decisions/0010-brokerage-quotes-and-inventory.md) | 販売所は板を通らない期限つきの提示にし、MVP ではヘッジしない | 2026-11-15 |
| coinbase | [ADR-0011](../systems/coinbase/docs/decisions/0011-external-providers-boundary.md) | 外部の提供者をアダプターの後ろに置き、障害の間は止める側に倒す | 2026-11-15 |
| coinbase | [ADR-0012](../systems/coinbase/docs/decisions/0012-engine-io-encoding-and-ticks.md) | エンジンの入出力を固定の符号化にし、時刻を Tick で進める | 2026-11-15 |
| coinbase | [ADR-0013](../systems/coinbase/docs/decisions/0013-instrument-config-versioning.md) | 銘柄の設定をバージョンつきにし、sequencer の入力でだけ変える | 2026-11-15 |
| coinbase | [ADR-0014](../systems/coinbase/docs/decisions/0014-output-hash-chain-and-snapshots.md) | 出力の要約を SHA-256 の連鎖にし、スナップショットの点を seq で決める | 2026-11-15 |
| coinbase | [ADR-0015](../systems/coinbase/docs/decisions/0015-shadow-engine-failover.md) | 写しのエンジンを書き手の候補にし、持ち主の記録と fencing で替える | 2026-11-15 |
| coinbase | [ADR-0017](../systems/coinbase/docs/decisions/0017-order-row-states-across-clusters.md) | 注文の行を core に先に書き、拘束は ledger に冪等キーで書く | 2026-11-15 |
| coinbase | [ADR-0018](../systems/coinbase/docs/decisions/0018-cancel-idempotency-and-early-cancel.md) | 取り消しを冪等にし、注文より先に届いた取り消しを板で覚える | 2026-11-15 |
| coinbase | [ADR-0019](../systems/coinbase/docs/decisions/0019-account-trading-restrictions.md) | 口座の取引の制限を理由ごとの行で持ち、板の入力で止めを閉じる | 2026-11-15 |
| coinbase | [ADR-0020](../systems/coinbase/docs/decisions/0020-rate-limit-tiers-and-cancel-budget.md) | 速さの上限を 3 つの段の GCRA で持ち、取り消しを別に数える | 2026-11-15 |
| coinbase | [ADR-0021](../systems/coinbase/docs/decisions/0021-market-data-feed-and-book-seq.md) | 配信を出力の記録から作り、エンジンの book_seq で取りこぼしを見る | 2026-11-15 |
| coinbase | [ADR-0022](../systems/coinbase/docs/decisions/0022-candles-from-sequencer-time.md) | ローソク足を sequencer の時刻で作り、日の足を日本時間で切る | 2026-11-15 |
| coinbase | [ADR-0023](../systems/coinbase/docs/decisions/0023-daily-volume-publication.md) | 日々の売買高を約定の記録から作り、台帳と照合してから公表する | 2026-11-15 |
| coinbase | [ADR-0024](../systems/coinbase/docs/decisions/0024-brokerage-mid-price-and-spread.md) | 販売所の中の価格とスプレッドを bp の整数の式にし、止める条件を表にする | 2026-11-15 |
| coinbase | [ADR-0025](../systems/coinbase/docs/decisions/0025-brokerage-inventory-target-and-replenishment.md) | 販売所の在庫を目標と上限で持ち、MVP の補充は承認つきの受け入れにする | 2026-11-15 |
| coinbase | [ADR-0026](../systems/coinbase/docs/decisions/0026-brokerage-price-display.md) | 販売所の画面に買いと売りの価格とスプレッドを並べて示す | 2026-11-15 |
| coinbase | [ADR-0027](../systems/coinbase/docs/decisions/0027-fee-schedules-and-rounding.md) | 手数料はバージョンつきの表と ppm の整数で持ち、切り捨てる | 2026-11-15 |
| coinbase | [ADR-0028](../systems/coinbase/docs/decisions/0028-statements-and-annual-report-source.md) | 明細は仕訳の射影にし、年間の報告書の計算の方法を legal.* で持つ | 2026-11-15 |
| coinbase | [ADR-0029](../systems/coinbase/docs/decisions/0029-hold-kinds-and-withdrawal-restrictions.md) | 拘束に種類を足し、出金だけの制限を拘束と別の行で持つ | 2026-11-15 |
| coinbase | [ADR-0031](../systems/coinbase/docs/decisions/0031-point-in-time-reconciliation-with-in-flight.md) | 台帳とチェーンは同じ高さで比べ、途中の項目を一覧で説明する | 2026-11-15 |
| coinbase | [ADR-0032](../systems/coinbase/docs/decisions/0032-house-share-settlement.md) | 本システムの持ち分の精算は、不足の向きを 1 時間で、余りを毎日行う | 2026-11-15 |
| coinbase | [ADR-0033](../systems/coinbase/docs/decisions/0033-trust-amount-method-and-daily-top-up.md) | 信託すべき額は方式の型で持ち、毎営業日に不足だけを自動で依頼する | 2026-11-15 |
| coinbase | [ADR-0034](../systems/coinbase/docs/decisions/0034-cold-key-quorum-and-locations.md) | コールドの鍵を 3-of-5 に分け、3 か所に置く | 2026-11-15 |
| coinbase | [ADR-0035](../systems/coinbase/docs/decisions/0035-signing-policy-bundle-and-decision-table.md) | 署名の方針を決定表のバンドルにし、2 人の承認の署名で出す | 2026-11-15 |
| coinbase | [ADR-0036](../systems/coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md) | 承認者の鍵を専用の機器に置き、承認は取引の中身に署名する | 2026-11-15 |
| coinbase | [ADR-0037](../systems/coinbase/docs/decisions/0037-transfer-routes-and-warm-target.md) | 移し替えの経路を固定し、ウォームの目標を 2% に置く | 2026-11-15 |
| coinbase | [ADR-0039](../systems/coinbase/docs/decisions/0039-deposit-state-machine-and-withdrawal-lock.md) | 入金をステートマシンにし、出金に使える閾値まで口座の出金を止める | 2026-11-15 |
| coinbase | [ADR-0040](../systems/coinbase/docs/decisions/0040-deposit-address-issuance-and-verification.md) | 入金のアドレスを利用者ごとに固定し、境界の中で導き直して確かめる | 2026-11-15 |
| coinbase | [ADR-0042](../systems/coinbase/docs/decisions/0042-withdrawal-transition-table.md) | 出金の遷移の決定表を確定し、取り消しと期限を足す | 2026-11-15 |
| coinbase | [ADR-0043](../systems/coinbase/docs/decisions/0043-one-transaction-per-withdrawal-and-fee-table.md) | 1 つの出金を 1 つの取引で送り、手数料は資産ごとの表にする | 2026-11-15 |
| coinbase | [ADR-0044](../systems/coinbase/docs/decisions/0044-stuck-transaction-replacement.md) | 詰まった取引は時間と回数を決めて置き換え、作り直しを確かめで縛る | 2026-11-15 |
| coinbase | [ADR-0045](../systems/coinbase/docs/decisions/0045-allowlist-registration-recorded-in-boundary.md) | 宛先の登録を署名の境界に記録し、待ち時間を境界で数える | 2026-11-15 |
| coinbase | [ADR-0046](../systems/coinbase/docs/decisions/0046-two-node-agreement-and-external-watch.md) | 2 台が一致する高さを合意の頭とし、外部と ID を比べる | 2026-11-15 |
| coinbase | [ADR-0047](../systems/coinbase/docs/decisions/0047-fee-estimation-and-broadcast-paths.md) | 手数料は 2 台の高いほうで見積もり、全ノードへ同じ取引を流す | 2026-11-15 |
| coinbase | [ADR-0049](../systems/coinbase/docs/decisions/0049-virtual-accounts-and-name-matching.md) | 日本円の入金は利用者ごとの口座番号で受け、名義を正規化して照らす | 2026-11-15 |
| coinbase | [ADR-0050](../systems/coinbase/docs/decisions/0050-fiat-withdrawals-idempotency-and-inquiry.md) | 日本円の出金は依頼の番号で冪等にし、結果の不明は照会で決める | 2026-11-15 |
| coinbase | [ADR-0052](../systems/coinbase/docs/decisions/0052-account-lifecycle-levels-and-restrictions.md) | 口座の寿命・確認の水準・制限を分け、使える機能を 1 つの表で決める | 2026-11-15 |
| coinbase | [ADR-0053](../systems/coinbase/docs/decisions/0053-sign-in-step-up-cooldown-and-api-keys.md) | ログインはパスキー第一、認証の変更の後 72 時間は出金を止める | 2026-11-15 |
| coinbase | [ADR-0054](../systems/coinbase/docs/decisions/0054-kyc-vault-purpose-api-and-retention.md) | kyc-vault は目的の関数だけで読み、画像を持たず、期限で鍵を破棄する | 2026-11-15 |
| coinbase | [ADR-0055](../systems/coinbase/docs/decisions/0055-screening-rule-table-and-human-reject.md) | スクリーニングは規則の表で判定し、拒むのは人だけにする | 2026-11-15 |
| coinbase | [ADR-0056](../systems/coinbase/docs/decisions/0056-sanctions-name-matching-inside-vault.md) | 制裁の名前の照合を金庫の中で行い、一覧の更新ごとに全件を照らす | 2026-11-15 |
| coinbase | [ADR-0057](../systems/coinbase/docs/decisions/0057-travel-rule-notification-and-receipt.md) | トラベルルールは署名の前に通知し、受け取りは入金に結び付ける | 2026-11-15 |
| coinbase | [ADR-0058](../systems/coinbase/docs/decisions/0058-transaction-monitoring-and-str-cases.md) | 取引の監視は宣言の規則で警告を出し、届出は 2 人で承認する | 2026-11-15 |
| coinbase | [ADR-0059](../systems/coinbase/docs/decisions/0059-surveillance-detectors-over-journals.md) | 監視の検出器を記録の上の決定的な関数にし、閾値を承認つきの表に置く | 2026-11-15 |
| coinbase | [ADR-0060](../systems/coinbase/docs/decisions/0060-surveillance-cases-actions-and-records.md) | 兆しを案件にまとめ、措置は提案者と別の責任者が承認する | 2026-11-15 |
| coinbase | [ADR-0061](../systems/coinbase/docs/decisions/0061-staff-trading-and-material-information.md) | 役職員の取引を登録した口座に限り、重要な情報の台帳で止める | 2026-11-15 |
| coinbase | [ADR-0062](../systems/coinbase/docs/decisions/0062-legal-config-catalog-and-approval.md) | legal.* の値をカタログで持ち、承認の記録なしに本番で効かせない | 2026-11-15 |
| coinbase | [ADR-0063](../systems/coinbase/docs/decisions/0063-regulatory-regime-switch.md) | 法令の型を legal.regime で持ち、用語・報告・規律を表で切り替える | 2026-11-15 |
| coinbase | [ADR-0064](../systems/coinbase/docs/decisions/0064-regulatory-report-exports.md) | 報告は基準の時刻から作り直せる書き出しにし、提出は人が行う | 2026-11-15 |
| coinbase | [ADR-0065](../systems/coinbase/docs/decisions/0065-operator-access-and-cs-view-scope.md) | CS の画面は伏せた項目だけを出し、金庫を見る操作を分ける | 2026-11-15 |
| coinbase | [ADR-0066](../systems/coinbase/docs/decisions/0066-automatic-withdrawal-tripwires.md) | 侵害の兆しで出金を自動で止め、開けるのは 2 人にする | 2026-11-15 |
| coinbase | [ADR-0068](../systems/coinbase/docs/decisions/0068-correctness-monitors-and-independent-watch.md) | 正しさの見張りを別のアカウントの独立の経路で持つ | 2026-11-15 |
| coinbase | [ADR-0069](../systems/coinbase/docs/decisions/0069-telemetry-schema-without-secrets.md) | 秘密と個人のデータを含まない計測の型を 1 か所で決める | 2026-11-15 |
| coinbase | [ADR-0070](../systems/coinbase/docs/decisions/0070-trading-path-provisioned-for-peak.md) | 取引の経路は急変の最大を常設で持ち、自動の拡大に頼らない | 2026-11-15 |
| coinbase | [ADR-0071](../systems/coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) | アカウントを用途と鍵の境界で分け、外への経路を 3 つに分ける | 2026-11-15 |
| coinbase | [ADR-0072](../systems/coinbase/docs/decisions/0072-matching-placement-across-azs.md) | 板の本番と写しを AZ に分け、板ごとに本番の AZ を互い違いにする | 2026-11-15 |
| coinbase | [ADR-0073](../systems/coinbase/docs/decisions/0073-osaka-dr-and-market-restart.md) | 大阪で入力の記録を追い続け、再生の終わりを正として板を再開する | 2026-11-15 |
| coinbase | [ADR-0074](../systems/coinbase/docs/decisions/0074-engine-swap-in-planned-halt-window.md) | エンジンを写しで先に確かめ、予定した板の停止の時間に入れ替える | 2026-11-15 |
| coinbase | [ADR-0075](../systems/coinbase/docs/decisions/0075-signed-config-bundles-for-policies-and-rules.md) | 方針と規則の表を、承認者が署名した設定のバンドルとして出す | 2026-11-15 |
| coinbase | [ADR-0076](../systems/coinbase/docs/decisions/0076-signature-on-record-in-both-regions-before-release.md) | 署名した取引は、東京と大阪の両方の記録に書けてから渡す | 2026-12-23 |
| crowdstrike | [ADR-0001](../systems/crowdstrike/docs/decisions/0001-platform-and-stack.md) | クラウドは共通の基盤を引き継ぎ、端末のセンサーだけを Rust で作る | 2026-12-23 |
| crowdstrike | [ADR-0002](../systems/crowdstrike/docs/decisions/0002-sensor-in-user-space-with-rust.md) | センサーを利用者の空間で動かし、カーネルのドライバーを作らない | 2026-12-23 |
| crowdstrike | [ADR-0003](../systems/crowdstrike/docs/decisions/0003-detection-content-as-typed-data.md) | 検知の規則を型のあるデータにし、止まらない解釈器で読む | 2026-12-23 |
| crowdstrike | [ADR-0004](../systems/crowdstrike/docs/decisions/0004-ring-rollout-with-positive-health.md) | 更新を輪で広げ、元気だという報告が来た時だけ進む | 2026-12-23 |
| crowdstrike | [ADR-0005](../systems/crowdstrike/docs/decisions/0005-last-known-good-self-recovery.md) | 更新で壊れた端末が、前の正しい状態に自分で戻る | 2026-12-23 |
| crowdstrike | [ADR-0006](../systems/crowdstrike/docs/decisions/0006-sensor-failure-decision-table.md) | センサーが間に合わない時に通すか止めるかを、決定表で決める | 2026-12-23 |
| crowdstrike | [ADR-0007](../systems/crowdstrike/docs/decisions/0007-split-detection-between-sensor-and-cloud.md) | すぐ止める検知は端末で、つなげて見つける検知はクラウドで行う | 2026-12-23 |
| crowdstrike | [ADR-0008](../systems/crowdstrike/docs/decisions/0008-response-automation-and-blast-limits.md) | 自動の対応を決定表で決め、一度に隔離できる台数に上限を置く | 2026-12-23 |
| crowdstrike | [ADR-0009](../systems/crowdstrike/docs/decisions/0009-typed-signed-remote-commands.md) | 遠隔の操作を、署名した型の決まった命令だけにする | 2026-12-23 |
| crowdstrike | [ADR-0010](../systems/crowdstrike/docs/decisions/0010-telemetry-minimization-and-retention.md) | 集める記録を種類ごとに決め、端末の中で伏せてから送る | 2026-12-23 |
| crowdstrike | [ADR-0011](../systems/crowdstrike/docs/decisions/0011-device-identity-and-tenant-isolation.md) | 端末ごとの鍵で身元を決め、テナントを型で運ぶ | 2026-12-23 |
| crowdstrike | [ADR-0012](../systems/crowdstrike/docs/decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md) | OS のウイルス対策と並べて使い、評判の供給は境界の後ろに置く | 2026-12-23 |
| crowdstrike | [ADR-0013](../systems/crowdstrike/docs/decisions/0013-agent-boundaries-and-defensive-only.md) | AI に任せる範囲と、公開の文書に書かないことを決める | 2026-12-23 |
| crowdstrike | [ADR-0014](../systems/crowdstrike/docs/decisions/0014-windows-event-sources.md) | Windows の出来事を WESP から受け、足りない種類は OS の公開の記録で補う | 2026-12-23 |
| crowdstrike | [ADR-0015](../systems/crowdstrike/docs/decisions/0015-windows-blocking-without-waiting.md) | Windows では OS を待たせず、前もって渡すルールと後からの停止で止める | 2026-12-23 |
| crowdstrike | [ADR-0016](../systems/crowdstrike/docs/decisions/0016-windows-isolation-filters.md) | Windows の通信の隔離を、WFP の永続のフィルターで行う | 2026-12-23 |
| crowdstrike | [ADR-0017](../systems/crowdstrike/docs/decisions/0017-windows-protected-service-and-membership.md) | Windows の会員と署名を先に確かめ、ELAM なしで守られたサービスにする | 2026-12-23 |
| crowdstrike | [ADR-0018](../systems/crowdstrike/docs/decisions/0018-macos-auth-events-and-deadline.md) | macOS で待たせる出来事をプロセスの起動だけにし、100ms で返事をする | 2026-12-23 |
| crowdstrike | [ADR-0019](../systems/crowdstrike/docs/decisions/0019-macos-network-extension.md) | macOS の通信の記録と隔離を、別の System Extension に分ける | 2026-12-23 |
| crowdstrike | [ADR-0020](../systems/crowdstrike/docs/decisions/0020-macos-mdm-and-extension-lifecycle.md) | macOS は MDM で許可を配れる端末だけを受け、起動を待たせない | 2026-12-23 |
| crowdstrike | [ADR-0021](../systems/crowdstrike/docs/decisions/0021-guard-starts-sensor-with-plan.md) | 小さな `sensor-guard` が起動の計画を渡し、2 つのプロセスが見張り合う | 2026-12-23 |
| crowdstrike | [ADR-0022](../systems/crowdstrike/docs/decisions/0022-recovery-state-record.md) | 復旧の記録を 2 つの面に交互に書き、正常な電源切りを失敗に数えない | 2026-12-23 |
| crowdstrike | [ADR-0023](../systems/crowdstrike/docs/decisions/0023-resource-limits-spool-and-failure-rows.md) | 資源とあふれの扱いを段で決め、障害の決定表に 4 行を足す | 2026-12-23 |
| crowdstrike | [ADR-0024](../systems/crowdstrike/docs/decisions/0024-self-protection-and-silence-signals.md) | センサーの守りは OS の仕組みに任せ、破られる前提でクラウドに気づかせる | 2026-12-23 |
| crowdstrike | [ADR-0026](../systems/crowdstrike/docs/decisions/0026-event-contract-versions-and-per-contract-bundles.md) | 契約は足すだけで育て、規則のバンドルを契約のバージョンごとに作る | 2026-12-23 |
| crowdstrike | [ADR-0027](../systems/crowdstrike/docs/decisions/0027-three-valued-rule-evaluation.md) | 規則を「真・偽・不明」の 3 つの値で評価し、式を数えられる形に限る | 2026-12-23 |
| crowdstrike | [ADR-0028](../systems/crowdstrike/docs/decisions/0028-publish-gates-with-shipped-sensor-binaries.md) | 規則の公開と段上げを、出荷したセンサーでの試験と件数の条件で通す | 2026-12-23 |
| crowdstrike | [ADR-0029](../systems/crowdstrike/docs/decisions/0029-scoped-and-expiring-exclusions.md) | 除外に幅の上限と期限を付け、記録は止めない | 2026-12-23 |
| crowdstrike | [ADR-0031](../systems/crowdstrike/docs/decisions/0031-ring-seats-and-stratified-selection.md) | 輪を「席」の数で管理し、前の公開が健康な端末から層に分けて選ぶ | 2026-12-23 |
| crowdstrike | [ADR-0032](../systems/crowdstrike/docs/decisions/0032-silence-statistics-and-control-group.md) | 沈黙を「当てない組」と比べて判定し、R5 では最後の 2,000 台を残す | 2026-12-23 |
| crowdstrike | [ADR-0033](../systems/crowdstrike/docs/decisions/0033-overlapping-releases-and-presigned-reverts.md) | 重なる公開を鎖として扱い、戻しを公開の時に一緒に署名する | 2026-12-23 |
| crowdstrike | [ADR-0034](../systems/crowdstrike/docs/decisions/0034-sensor-rings-and-customer-timing-choices.md) | センサーの輪を 15 営業日で進め、顧客の遅らせは輪を抜けた後に置く | 2026-12-23 |
| crowdstrike | [ADR-0036](../systems/crowdstrike/docs/decisions/0036-intake-lanes-and-partitions.md) | 記録の受け口を 3 つの道に分け、テナントごとに分割の組を割り当てる | 2026-12-23 |
| crowdstrike | [ADR-0037](../systems/crowdstrike/docs/decisions/0037-record-numbering-dedup-and-reconciliation.md) | 記録に端末ごとの連番を付け、重複を除き、欠けを毎日照らす | 2026-12-23 |
| crowdstrike | [ADR-0038](../systems/crowdstrike/docs/decisions/0038-event-time-and-late-arrival.md) | 起きた時刻を基準にし、72 時間までの遅れを判定に入れる | 2026-12-23 |
| crowdstrike | [ADR-0039](../systems/crowdstrike/docs/decisions/0039-event-storage-search-and-evidence.md) | 記録を列の形で 30 日置き、検知に関わる分だけを証拠として残す | 2026-12-23 |
| crowdstrike | [ADR-0041](../systems/crowdstrike/docs/decisions/0041-incident-grouping-by-links.md) | 検知どうしのつながりを決定表で決め、つながったまとまりを 1 件にする | 2026-12-23 |
| crowdstrike | [ADR-0042](../systems/crowdstrike/docs/decisions/0042-late-events-rejudge-cloud-detections.md) | 遅れて届いた記録で、クラウドの検知とインシデントを判定し直す | 2026-12-23 |
| crowdstrike | [ADR-0043](../systems/crowdstrike/docs/decisions/0043-incident-severity-and-notification.md) | インシデントの重さを 4 段にし、知らせを 1 件 1 回にまとめる | 2026-12-23 |
| crowdstrike | [ADR-0044](../systems/crowdstrike/docs/decisions/0044-verdict-feedback-into-rules.md) | 誤りの判定を規則の成績に使い、自動では守りを弱めない | 2026-12-23 |
| crowdstrike | [ADR-0045](../systems/crowdstrike/docs/decisions/0045-response-decision-table-and-approval-counting.md) | 対応の決定表を 1 つの crate に置き、承認の数え方をそろえる | 2026-12-23 |
| crowdstrike | [ADR-0046](../systems/crowdstrike/docs/decisions/0046-blast-limit-ledger-in-command-signer.md) | 隔離の台数を、署名の境界の台帳で、署名の前に数える | 2026-12-23 |
| crowdstrike | [ADR-0047](../systems/crowdstrike/docs/decisions/0047-isolation-as-desired-state-with-generation.md) | 隔離を「望む状態」と世代で持ち、つながった時に署名し直す | 2026-12-23 |
| crowdstrike | [ADR-0048](../systems/crowdstrike/docs/decisions/0048-offline-one-time-release-code.md) | 解除コードを、端末に出した確認の文字への応答にする | 2026-12-23 |
| crowdstrike | [ADR-0049](../systems/crowdstrike/docs/decisions/0049-file-quarantine-and-single-file-collection.md) | ファイルの隔離を戻せる移動にし、取得は記録にある 1 つに限る | 2026-12-23 |
| crowdstrike | [ADR-0050](../systems/crowdstrike/docs/decisions/0050-incident-centred-investigation-with-bounded-views.md) | 調査の画面をインシデントから始め、木と検索に上限を置く | 2026-12-23 |
| crowdstrike | [ADR-0051](../systems/crowdstrike/docs/decisions/0051-approval-request-shows-what-is-signed.md) | 承認の画面に出す中身と、鍵で署名する中身を同じにする | 2026-12-23 |
| crowdstrike | [ADR-0052](../systems/crowdstrike/docs/decisions/0052-ai-summary-boundary.md) | AI の要約を、道具を持たない別の部品にし、引用を機械で確かめる | 2026-12-23 |
| crowdstrike | [ADR-0053](../systems/crowdstrike/docs/decisions/0053-employee-notices-with-fixed-wording.md) | 社員への知らせを、端末の中の決まった文で出す | 2026-12-23 |
| crowdstrike | [ADR-0054](../systems/crowdstrike/docs/decisions/0054-fixed-roles-and-signer-bound-passkeys.md) | 役割を 7 つに固定し、承認の鍵を署名の境界に登録する | 2026-12-23 |
| crowdstrike | [ADR-0055](../systems/crowdstrike/docs/decisions/0055-device-enrollment-with-two-hardware-keys.md) | 端末の登録を、期限つきのトークンと 2 つのハードウェアの鍵で行う | 2026-12-23 |
| crowdstrike | [ADR-0056](../systems/crowdstrike/docs/decisions/0056-reenrollment-clones-and-retirement.md) | 登録のやり直しは必ず新しい端末の ID にし、同じ機械なら隔離を引き継ぐ | 2026-12-23 |
| crowdstrike | [ADR-0057](../systems/crowdstrike/docs/decisions/0057-tenant-context-in-typescript-and-rls.md) | TypeScript の TenantContext を 3 つの入口だけで作り、DB とも結ぶ | 2026-12-23 |
| crowdstrike | [ADR-0058](../systems/crowdstrike/docs/decisions/0058-two-trust-roots-and-signed-key-list.md) | センサーに 2 つの信頼の根を持たせ、署名の鍵の一覧で鍵を入れ替える | 2026-12-23 |
| crowdstrike | [ADR-0059](../systems/crowdstrike/docs/decisions/0059-release-signing-requires-build-evidence.md) | センサーの配布の署名に、2 つのビルドの一致と来歴を求める | 2026-12-23 |
| crowdstrike | [ADR-0060](../systems/crowdstrike/docs/decisions/0060-operators-have-no-device-command-path.md) | 運用者に端末への命令の経路を持たせず、記録は許可と期限で見る | 2026-12-23 |
| crowdstrike | [ADR-0061](../systems/crowdstrike/docs/decisions/0061-quarantined-files-stay-on-device.md) | 隔離したファイルは端末に残し、取得したものは別のアカウントに閉じる | 2026-12-23 |
| crowdstrike | [ADR-0063](../systems/crowdstrike/docs/decisions/0063-legal-config-catalog-with-minimal-collection.md) | 法令の未決の値を一覧で持ち、決まるまで集めない・送らない側に倒す | 2026-12-23 |
| crowdstrike | [ADR-0064](../systems/crowdstrike/docs/decisions/0064-legal-request-case-and-scoped-hold.md) | 捜査機関等の照会を案件で扱い、範囲と期限を決めて保全する | 2026-12-23 |
| crowdstrike | [ADR-0066](../systems/crowdstrike/docs/decisions/0066-silence-classified-from-heartbeats.md) | 端末の沈黙を、別の道の心拍と断りの有無で分けて扱う | 2026-12-23 |
| crowdstrike | [ADR-0067](../systems/crowdstrike/docs/decisions/0067-watch-account-and-mutual-heartbeats.md) | 見張りを別のアカウントに置き、見張りの停止も異常として呼び出す | 2026-12-23 |
| crowdstrike | [ADR-0068](../systems/crowdstrike/docs/decisions/0068-fixed-peak-capacity-and-admission.md) | 最大の量に合わせて常に用意し、送り直しは空きの分だけ入れる | 2026-12-23 |
| crowdstrike | [ADR-0069](../systems/crowdstrike/docs/decisions/0069-aws-accounts-by-blast-radius.md) | AWS のアカウントを、乗っ取られた時の被害の広さで分ける | 2026-12-23 |
| crowdstrike | [ADR-0070](../systems/crowdstrike/docs/decisions/0070-osaka-standby-with-signing-generation.md) | 大阪は小さな待機にし、切り替えのたびに署名の世代を上げる | 2026-12-23 |
| crowdstrike | [ADR-0071](../systems/crowdstrike/docs/decisions/0071-physical-device-lab.md) | 60 台の実機の部屋を自前で持ち、R0 と夜の試験を起動の領域で分ける | 2026-12-23 |
| crowdstrike | [ADR-0072](../systems/crowdstrike/docs/decisions/0072-dual-build-and-os-vendor-signing-chain.md) | センサーを 2 か所でビルドして比べ、OS の提供者の署名の後に目録を署名する | 2026-12-23 |
| crowdstrike | [ADR-0073](../systems/crowdstrike/docs/decisions/0073-receiver-first-order-and-contract-window.md) | 受け手を先に出し、180 日前までのセンサーの契約をクラウドが受ける | 2026-12-23 |
| kindle | [ADR-0001](../systems/kindle/docs/decisions/0001-platform-and-stack.md) | 組版の核は Rust で 1 つだけ作り、サーバーは共通の基盤に置く | 2026-12-23 |
| kindle | [ADR-0002](../systems/kindle/docs/decisions/0002-position-model.md) | 本の中の位置を、画面ではなく本文の文字で指す | 2026-12-23 |
| kindle | [ADR-0003](../systems/kindle/docs/decisions/0003-typesetting-engine.md) | 組版エンジンを自作し、同じ入力から同じ行を作る | 2026-12-23 |
| kindle | [ADR-0004](../systems/kindle/docs/decisions/0004-reading-state-sync.md) | 「最後に読んだ所」と「いちばん先」を分けて同期する | 2026-12-23 |
| kindle | [ADR-0005](../systems/kindle/docs/decisions/0005-book-package-and-conversion.md) | 入稿を 1 つの中間の形に直し、部分ごとに開けるパッケージで配る | 2026-12-23 |
| kindle | [ADR-0006](../systems/kindle/docs/decisions/0006-licence-and-rights-protection.md) | 端末ごとのライセンスで本を開き、買った本に期限を付けない | 2026-12-23 |
| kindle | [ADR-0007](../systems/kindle/docs/decisions/0007-revision-and-withdrawal.md) | 売ることを止めても、買った人の本は消さない | 2026-12-23 |
| kindle | [ADR-0008](../systems/kindle/docs/decisions/0008-subscription-reading-and-payout.md) | 読み放題は「読んだ標準ページ」で数え、会員ごとの会費を分ける | 2026-12-23 |
| kindle | [ADR-0009](../systems/kindle/docs/decisions/0009-fixed-layout-and-manga.md) | 漫画は画像の列として持ち、見開きの組は本の側で決める | 2026-12-23 |
| kindle | [ADR-0010](../systems/kindle/docs/decisions/0010-epaper-rendering.md) | 電子ペーパーは画面の能力の表で扱い、描き直しの回数を抑える | 2026-12-23 |
| kindle | [ADR-0011](../systems/kindle/docs/decisions/0011-speech-and-accessibility.md) | 作者の読み上げの設定は、読み上げソフトを止めない | 2026-12-23 |
| kindle | [ADR-0012](../systems/kindle/docs/decisions/0012-reading-history-privacy.md) | 読書の記録は目的ごとに分け、作者には合計だけを見せる | 2026-12-23 |
| kindle | [ADR-0013](../systems/kindle/docs/decisions/0013-agent-boundaries.md) | 取り下げ・支払いの式・鍵・組版の正解を AI エージェントに任せない | 2026-12-23 |
| kindle | [ADR-0014](../systems/kindle/docs/decisions/0014-canonical-text-and-block-boundaries.md) | 正本の文字の列の作り方と、まとまりの区切りの固定 | 2026-12-23 |
| kindle | [ADR-0015](../systems/kindle/docs/decisions/0015-block-identity-and-character-mapping.md) | 段落の ID の引き継ぎと、文字ごとの対応の作り方 | 2026-12-23 |
| kindle | [ADR-0016](../systems/kindle/docs/decisions/0016-direct-maps-from-every-live-revision.md) | 過去の各バージョンから最新への対応表を直接作る | 2026-12-23 |
| kindle | [ADR-0017](../systems/kindle/docs/decisions/0017-standard-page-boundaries-and-carry-over.md) | 標準ページの境目の決め方と、改訂の前後の対応 | 2026-12-23 |
| kindle | [ADR-0018](../systems/kindle/docs/decisions/0018-greedy-line-breaking-with-push-in-first.md) | 改行は行ごとに決め、詰めるほうを先に試す | 2026-12-23 |
| kindle | [ADR-0019](../systems/kindle/docs/decisions/0019-ruby-placement-and-overhang.md) | ルビは親文字の中央にそろえ、仮名にだけ掛ける | 2026-12-23 |
| kindle | [ADR-0020](../systems/kindle/docs/decisions/0020-provisional-page-and-break-cache.md) | 仮の 1 枚は段落の頭から行を組み、切れ目の控えは位置だけを持つ | 2026-12-23 |
| kindle | [ADR-0021](../systems/kindle/docs/decisions/0021-bundled-body-fonts.md) | 本文の書体は、明朝・ゴシック・UD の 3 つを同梱する | 2026-12-23 |
| kindle | [ADR-0024](../systems/kindle/docs/decisions/0024-book-ir-and-dropped-text-ledger.md) | Book IR の 2 つの層と、捨てた文字の帳簿 | 2026-12-23 |
| kindle | [ADR-0025](../systems/kindle/docs/decisions/0025-conversion-sandbox-and-sealer.md) | 入稿を開く役と、鍵を使う役を分ける | 2026-12-23 |
| kindle | [ADR-0026](../systems/kindle/docs/decisions/0026-package-parts-manifest-and-part-keys.md) | 部分ごとの鍵を本の鍵で包み、改訂で同じ部分を使い回す | 2026-12-23 |
| kindle | [ADR-0027](../systems/kindle/docs/decisions/0027-rebuild-rollout-and-device-pickup.md) | 変換の直しを、変わるものの種類ごとに広げる | 2026-12-23 |
| kindle | [ADR-0029](../systems/kindle/docs/decisions/0029-device-storage-by-recoverability.md) | 端末の保管を、失えないものと作り直せるものに分ける | 2026-12-23 |
| kindle | [ADR-0030](../systems/kindle/docs/decisions/0030-reader-session-in-core.md) | 読む画面の状態は核が持ち、OS の側は絵と入力だけを扱う | 2026-12-23 |
| kindle | [ADR-0031](../systems/kindle/docs/decisions/0031-old-app-versions-and-local-books.md) | 古いアプリでも、手元の本は開ける | 2026-12-23 |
| kindle | [ADR-0032](../systems/kindle/docs/decisions/0032-no-browser-reading-in-s1.md) | S1 ではブラウザで本を読めないことにする | 2026-12-23 |
| kindle | [ADR-0033](../systems/kindle/docs/decisions/0033-spread-groups-computed-at-conversion.md) | 見開きの組は変換で決め、空きはページとして数えない | 2026-12-23 |
| kindle | [ADR-0034](../systems/kindle/docs/decisions/0034-image-variants-and-codecs.md) | 漫画の画像を 4 つの組で前もって作る | 2026-12-23 |
| kindle | [ADR-0035](../systems/kindle/docs/decisions/0035-image-prefetch-and-network-behaviour.md) | 漫画の先読みは、組を単位に順位を付けて取る | 2026-12-23 |
| kindle | [ADR-0036](../systems/kindle/docs/decisions/0036-display-caps-table-and-unknown-devices.md) | 画面の能力の表は署名して配り、知らない端末では控えめに動く | 2026-12-23 |
| kindle | [ADR-0037](../systems/kindle/docs/decisions/0037-refresh-plan-and-ghost-budget.md) | 描き直しの種類を、残像の予算から決める | 2026-12-23 |
| kindle | [ADR-0038](../systems/kindle/docs/decisions/0038-epaper-device-admission.md) | 電子ペーパーの機種は、実機の関門を通ったものだけを「対応」と書く | 2026-12-23 |
| kindle | [ADR-0039](../systems/kindle/docs/decisions/0039-position-records-and-reread-rounds.md) | 位置は端末ごとの 2 点で持ち、読み返しの回で区切る | 2026-12-23 |
| kindle | [ADR-0040](../systems/kindle/docs/decisions/0040-state-based-sync-with-per-reader-sequence.md) | 差分の同期は、読者ごとの番号を各行に付けて行う | 2026-12-23 |
| kindle | [ADR-0041](../systems/kindle/docs/decisions/0041-annotation-merge-by-base-revision.md) | メモのぶつかりは「どの状態を見て直したか」で見分ける | 2026-12-23 |
| kindle | [ADR-0042](../systems/kindle/docs/decisions/0042-annotation-export-on-device.md) | メモの書き出しは端末で作り、引用の量を設定で決める | 2026-12-23 |
| kindle | [ADR-0044](../systems/kindle/docs/decisions/0044-entitlements-separate-from-licences.md) | 権利はサーバーの記録、ライセンスは端末の控えとして分ける | 2026-12-23 |
| kindle | [ADR-0045](../systems/kindle/docs/decisions/0045-licence-document-and-signed-stop-notices.md) | ライセンスも停止の知らせも、署名した文書で渡す | 2026-12-23 |
| kindle | [ADR-0046](../systems/kindle/docs/decisions/0046-device-registration-and-slots.md) | 端末の枠は登録中の端末だけで数え、作り直しを 1 台と見る | 2026-12-23 |
| kindle | [ADR-0047](../systems/kindle/docs/decisions/0047-release-judgement-and-trusted-time.md) | 発売はサーバーの 2 か所で判定し、読み放題の期限は進むだけの時刻で見る | 2026-12-23 |
| kindle | [ADR-0048](../systems/kindle/docs/decisions/0048-loans-separate-and-erasable.md) | 借りた本は買った権利と別の表に置き、終わった分を消せるようにする | 2026-12-23 |
| kindle | [ADR-0049](../systems/kindle/docs/decisions/0049-revision-kind-from-measured-diff.md) | 改訂の種類は、作者の申告と測った差の重いほうで決める | 2026-12-23 |
| kindle | [ADR-0050](../systems/kindle/docs/decisions/0050-availability-holds-per-reason.md) | 取り下げは理由ごとの停止の印で表し、いちばん厳しい印に従う | 2026-12-23 |
| kindle | [ADR-0051](../systems/kindle/docs/decisions/0051-withdrawal-approval-wait-and-limits.md) | 買った人に響く操作は、承認・待ち・上限の順に通す | 2026-12-23 |
| kindle | [ADR-0052](../systems/kindle/docs/decisions/0052-listing-release-snapshots.md) | 公開は、審査した組の写しを指す | 2026-12-23 |
| kindle | [ADR-0053](../systems/kindle/docs/decisions/0053-rights-grants-and-evidence.md) | 投稿者の権利を、範囲と期間のある記録で持つ | 2026-12-23 |
| kindle | [ADR-0054](../systems/kindle/docs/decisions/0054-price-schedule-and-pricing-model.md) | 値段は日時のある表で持ち、決める人を契約の値にする | 2026-12-23 |
| kindle | [ADR-0055](../systems/kindle/docs/decisions/0055-sample-package-boundary.md) | 試し読みは標準ページで測り、段落の切れ目で終える | 2026-12-23 |
| kindle | [ADR-0057](../systems/kindle/docs/decisions/0057-membership-fee-by-calendar-month.md) | 会費を、暦の月に日の数で割り当てる | 2026-12-23 |
| kindle | [ADR-0058](../systems/kindle/docs/decisions/0058-lifetime-count-at-close.md) | 「生涯で 1 回」は、届いた順でなく締めの時に決める | 2026-12-23 |
| kindle | [ADR-0059](../systems/kindle/docs/decisions/0059-common-share-and-unfunded-reading.md) | 共通の分は、読んだ量でなく読んだ会員の数で分ける | 2026-12-23 |
| kindle | [ADR-0060](../systems/kindle/docs/decisions/0060-holds-close-and-adjustments.md) | 保留は額を取り分けて持ち、締めた月を書き換えない | 2026-12-23 |
| kindle | [ADR-0061](../systems/kindle/docs/decisions/0061-close-order-across-clusters.md) | 締めは `metering` を先に確定し、`rights` の状態を後から進める | 2026-12-23 |
| kindle | [ADR-0062](../systems/kindle/docs/decisions/0062-in-book-search-by-scanning.md) | 本の中の検索は、そろえた文字の列を端から走査する | 2026-12-23 |
| kindle | [ADR-0063](../systems/kindle/docs/decisions/0063-word-boundaries-computed-at-conversion.md) | 語の区切りと読みは変換のときに作り、本に付ける | 2026-12-23 |
| kindle | [ADR-0064](../systems/kindle/docs/decisions/0064-dictionary-packs-and-licences.md) | 辞書は種類ごとの別のパックで配り、ライセンスの違うデータを混ぜない | 2026-12-23 |
| kindle | [ADR-0065](../systems/kindle/docs/decisions/0065-speech-spans-over-canonical-text.md) | 読み上げの文は、正本の範囲に結び付けた差し替えで作る | 2026-12-23 |
| kindle | [ADR-0066](../systems/kindle/docs/decisions/0066-screen-reader-virtual-elements.md) | 読み上げソフトには、段落ごとの見えない要素で本文を渡す | 2026-12-23 |
| kindle | [ADR-0067](../systems/kindle/docs/decisions/0067-accessible-text-requests.md) | 購入者への電子データは求めごとの案件で渡す | 2026-12-23 |
| kindle | [ADR-0068](../systems/kindle/docs/decisions/0068-reading-stores-and-monthly-pseudonyms.md) | 読書の記録を 4 つの保管に分け、月ごとの乱数の ID でつなぐ | 2026-12-23 |
| kindle | [ADR-0069](../systems/kindle/docs/decisions/0069-author-statistics-buckets.md) | 作者の統計は、引き算で少人数に戻せない区切りで出す | 2026-12-23 |
| kindle | [ADR-0070](../systems/kindle/docs/decisions/0070-legal-catalogue-and-notices.md) | 法務の値と画面の表示を、欠けたら閉じる目録で持つ | 2026-12-23 |
| kindle | [ADR-0071](../systems/kindle/docs/decisions/0071-accounts-and-one-way-paths.md) | AWS のアカウントの分け方と、アカウントをまたぐ経路 | 2026-12-23 |
| kindle | [ADR-0072](../systems/kindle/docs/decisions/0072-operator-permissions-and-audit.md) | 運用者の権限と、読書を映さない監査ログ | 2026-12-23 |
| kindle | [ADR-0073](../systems/kindle/docs/decisions/0073-author-account-takeover.md) | 作者のアカウントの乗っ取りへの、追加の確認と待ち | 2026-12-23 |
| kindle | [ADR-0074](../systems/kindle/docs/decisions/0074-aurora-clusters-by-purpose.md) | 目的ごとに 3 つの Aurora に分ける | 2026-12-23 |
| kindle | [ADR-0075](../systems/kindle/docs/decisions/0075-release-surge-prescale-and-admission.md) | 発売の瞬間は、予約の数で前もって増やし、待つ人を先に通す | 2026-12-23 |
| kindle | [ADR-0076](../systems/kindle/docs/decisions/0076-osaka-standby-and-publish-after-copy.md) | 大阪の待機の形と、写しがそろってからの公開 | 2026-12-23 |
| kindle | [ADR-0078](../systems/kindle/docs/decisions/0078-telemetry-types-without-reading.md) | 計測は 6 つの型だけにし、人と本を同じ行に書かない | 2026-12-23 |
| kindle | [ADR-0079](../systems/kindle/docs/decisions/0079-independent-watch-and-unverified-state.md) | 別のアカウントの見張りと、「確かめられていない」の扱い | 2026-12-23 |
| kindle | [ADR-0080](../systems/kindle/docs/decisions/0080-ci-gates-by-changed-path.md) | 触れた場所ごとの CI の関門と、正解の変更の分け方 | 2026-12-23 |
| kindle | [ADR-0081](../systems/kindle/docs/decisions/0081-staged-rollout-per-artifact-and-store.md) | 段階の配布を、出すものと店ごとに決める | 2026-12-23 |
| kindle | [ADR-0082](../systems/kindle/docs/decisions/0082-reader-sign-in-and-staged-recovery.md) | 読者のサインインを専用の部品に置き、回復した人に、買った本はすぐ、メモとお金は 72 時間待って渡す | 2026-12-23 |
| kindle | [ADR-0083](../systems/kindle/docs/decisions/0083-one-reader-per-device-and-temporary-slot.md) | 1 台の端末の読者は 1 人とし、サインアウトで本と記録を消す。回復の待ちの間だけ、仮の枠を 1 つ使える | 2026-12-23 |
| netskope | [ADR-0001](../systems/netskope/docs/decisions/0001-platform-and-stack.md) | 制御の面は共通の基盤、データプレーンは自前の PoP に置く | 2026-12-21 |
| netskope | [ADR-0002](../systems/netskope/docs/decisions/0002-data-plane-proxy-in-rust.md) | データプレーンのプロキシを Rust で自作し、汎用の crate を使う | 2026-12-21 |
| netskope | [ADR-0003](../systems/netskope/docs/decisions/0003-steering-tunnel-and-pop-selection.md) | 通信を HTTP/3 の上の流れで PoP に運び、GSLB と遅れで PoP を選ぶ | 2026-12-21 |
| netskope | [ADR-0004](../systems/netskope/docs/decisions/0004-fail-open-and-fail-closed.md) | 障害の時の開け閉めを、部品とトラフィックの種類の決定表で決める | 2026-12-21 |
| netskope | [ADR-0005](../systems/netskope/docs/decisions/0005-tls-interception-and-tenant-ca.md) | TLS をテナントごとの CA で復号し、鍵を HSM に閉じる | 2026-12-21 |
| netskope | [ADR-0006](../systems/netskope/docs/decisions/0006-policy-model-and-compilation.md) | ポリシーを 1 つのモデルで書き、PoP 向けの形に翻訳して配る | 2026-12-21 |
| netskope | [ADR-0007](../systems/netskope/docs/decisions/0007-tenant-isolation-in-shared-proxy.md) | 共有のプロキシで、テナントの鍵・メモリ・ログを分け、うるさい隣を抑える | 2026-12-21 |
| netskope | [ADR-0008](../systems/netskope/docs/decisions/0008-dlp-inline-and-async-boundary.md) | DLP は上限の中を内側で調べ、上限の外は規則の指定で扱う | 2026-12-21 |
| netskope | [ADR-0009](../systems/netskope/docs/decisions/0009-inspection-engines-boundary.md) | マルウェアの検査と ML の分類器を、提供者の境界の後ろに置く | 2026-12-21 |
| netskope | [ADR-0010](../systems/netskope/docs/decisions/0010-saas-app-and-activity-identification.md) | SaaS のアプリ・インスタンス・操作を、自前の目録と署名で見分ける | 2026-12-21 |
| netskope | [ADR-0011](../systems/netskope/docs/decisions/0011-event-logs-privacy-and-retention.md) | イベントのログは記録する項目と伏せ方を決め、日本に置いて SIEM へ出す | 2026-12-21 |
| netskope | [ADR-0012](../systems/netskope/docs/decisions/0012-identity-federation-and-user-binding.md) | テナントの IdP に任せ、端末の証明書で通信を利用者に結ぶ | 2026-12-21 |
| netskope | [ADR-0013](../systems/netskope/docs/decisions/0013-agent-boundaries.md) | AI エージェントを本番のポリシー・鍵・ログ・PoP の経路から外す | 2026-12-21 |
| netskope | [ADR-0014](../systems/netskope/docs/decisions/0014-client-traffic-capture-per-os.md) | 端末の通信を OS の接続ごとの仕組みで捕まえる | 2026-12-21 |
| netskope | [ADR-0015](../systems/netskope/docs/decisions/0015-network-location-and-captive-portal.md) | 事務所の中の判定とキャプティブポータルの扱い | 2026-12-21 |
| netskope | [ADR-0016](../systems/netskope/docs/decisions/0016-tunnel-liveness-and-reconnect-timers.md) | 流れの生死の見張りと切り替えの時間を決める | 2026-12-21 |
| netskope | [ADR-0017](../systems/netskope/docs/decisions/0017-device-posture-reporting-and-freshness.md) | 端末の状態を報告と MDM の照合で持ち、古さを決める | 2026-12-21 |
| netskope | [ADR-0018](../systems/netskope/docs/decisions/0018-client-update-channels-and-rollout.md) | クライアントの更新を、MDM の導入と署名つきの自己更新の段階で配る | 2026-12-21 |
| netskope | [ADR-0019](../systems/netskope/docs/decisions/0019-pop-node-layout-and-ecmp-drain.md) | PoP の機械は同じ構成にし、ECMP と経路の取り下げで分散と drain を行う | 2026-12-21 |
| netskope | [ADR-0020](../systems/netskope/docs/decisions/0020-gslb-health-and-candidates.md) | gslb の健康の判定と候補の返し方を決める | 2026-12-21 |
| netskope | [ADR-0021](../systems/netskope/docs/decisions/0021-egress-ip-pools-and-stickiness.md) | 送り出しの IP を PoP ごとの範囲から、利用者ごとに固定して選ぶ | 2026-12-21 |
| netskope | [ADR-0022](../systems/netskope/docs/decisions/0022-transit-peering-and-ddos-defense.md) | 回線を 2 つの事業者と IX で持ち、DDoS は入口の制限と外の洗浄で守る | 2026-12-21 |
| netskope | [ADR-0023](../systems/netskope/docs/decisions/0023-tunnel-gw-to-proxy-handoff.md) | tunnel-gw から inline-proxy へ接続を同じ機械の中で渡す | 2026-12-21 |
| netskope | [ADR-0024](../systems/netskope/docs/decisions/0024-body-buffering-in-memory-with-hold.md) | 本文の検査の写しをメモリだけに持ち、最後の部分を待たせる | 2026-12-21 |
| netskope | [ADR-0025](../systems/netskope/docs/decisions/0025-upstream-connection-pool-and-destination.md) | 送り先は PoP が名前から引き、接続はテナントごとに使い回す | 2026-12-21 |
| netskope | [ADR-0026](../systems/netskope/docs/decisions/0026-block-and-coach-response-delivery.md) | 止めた画面と注意の画面を要求の種類で出し分け、許しを PoP に持つ | 2026-12-21 |
| netskope | [ADR-0027](../systems/netskope/docs/decisions/0027-strict-http-parsing-and-compat-exceptions.md) | HTTP を厳しく解析し、互換の問題は復号しない規則で逃がす | 2026-12-21 |
| netskope | [ADR-0028](../systems/netskope/docs/decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) | PoP ごとに HSM を 2 台置き、テナントの CA を状態で管理する | 2026-12-21 |
| netskope | [ADR-0029](../systems/netskope/docs/decisions/0029-leaf-certificate-cache-and-premint.md) | 葉の証明書を 2 段でため、前日の上位の名前を前もって作る | 2026-12-21 |
| netskope | [ADR-0030](../systems/netskope/docs/decisions/0030-upstream-trust-store-and-revocation.md) | 送り先の信頼の一覧と失効の情報をバンドルで配り、PoP から問い合わせない | 2026-12-21 |
| netskope | [ADR-0031](../systems/netskope/docs/decisions/0031-name-resolution-and-do-not-decrypt-order.md) | 接続の名前の決め方と、復号しない規則を当てる順序 | 2026-12-21 |
| netskope | [ADR-0032](../systems/netskope/docs/decisions/0032-two-stage-evaluation-and-body-candidates.md) | 見出しの段と本文の段を、最初に当たる規則の意味のまま分ける | 2026-12-21 |
| netskope | [ADR-0033](../systems/netskope/docs/decisions/0033-policy-bundle-layout-and-rule-bitsets.md) | バンドルを、軸の値ごとの規則のビット集合で組む | 2026-12-21 |
| netskope | [ADR-0034](../systems/netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md) | テナントのバンドルを管理者の再認証で署名し、連番で巻き戻しを止める | 2026-12-21 |
| netskope | [ADR-0035](../systems/netskope/docs/decisions/0035-unknown-values-and-unknown-user-rules.md) | 分からない値を明示の値にし、不明の利用者を別の一覧で判定する | 2026-12-21 |
| netskope | [ADR-0036](../systems/netskope/docs/decisions/0036-policy-version-content-snapshots-referenced-objects.md) | ポリシーのバージョンの内容に、規則が参照するテナントの部品の写しを入れる | 2026-12-21 |
| netskope | [ADR-0037](../systems/netskope/docs/decisions/0037-policy-version-lifecycle-and-staged-rollout.md) | ポリシーのバージョンを 1 本の列で進め、段階の適用と戻しも新しいバージョンにする | 2026-12-21 |
| netskope | [ADR-0038](../systems/netskope/docs/decisions/0038-shadow-evaluation-on-pop.md) | 影の評価は PoP で見出しの段まで行い、違いを集計で返す | 2026-12-21 |
| netskope | [ADR-0039](../systems/netskope/docs/decisions/0039-admin-roles-publish-approval-and-audit-chain.md) | 管理者の役割を操作で分け、監査ログをハッシュの鎖で残す | 2026-12-21 |
| netskope | [ADR-0040](../systems/netskope/docs/decisions/0040-url-category-taxonomy-and-bundle.md) | URL の分類を自前の体系で持ち、提供者の分類を写してバンドルにする | 2026-12-21 |
| netskope | [ADR-0041](../systems/netskope/docs/decisions/0041-threat-intel-fast-path-publication.md) | 脅威の情報の止める側の差分だけを、機械の検査で速く公開する | 2026-12-21 |
| netskope | [ADR-0042](../systems/netskope/docs/decisions/0042-malware-scan-flow-and-buffering.md) | ダウンロードのマルウェアの検査で、危ない形式は全部を待たせる | 2026-12-21 |
| netskope | [ADR-0043](../systems/netskope/docs/decisions/0043-provider-query-data-minimization.md) | 検査の提供者への問い合わせはハッシュだけにし、出口を 1 つにする | 2026-12-21 |
| netskope | [ADR-0044](../systems/netskope/docs/decisions/0044-app-risk-score-formula.md) | アプリのリスクの点数を、出典つきの属性の重みの和で出す | 2026-12-21 |
| netskope | [ADR-0045](../systems/netskope/docs/decisions/0045-app-signature-format-and-header-stage.md) | アプリの署名は見出しの段で操作を決め、本文は記録の項目にだけ使う | 2026-12-21 |
| netskope | [ADR-0046](../systems/netskope/docs/decisions/0046-instance-classification-and-tenant-restriction-headers.md) | インスタンスを要求ごとに見分け、見分けられないものは SaaS の見出しで補う | 2026-12-21 |
| netskope | [ADR-0047](../systems/netskope/docs/decisions/0047-catalog-release-shadow-and-miss-rate.md) | 目録のバンドルを回帰と影の評価を経て出し、当たらない率で変化を見つける | 2026-12-21 |
| netskope | [ADR-0048](../systems/netskope/docs/decisions/0048-dlp-pattern-matching-stages.md) | 型の照合を、正規化・候補・検査の数字・近くの語・数の段で決める | 2026-12-21 |
| netskope | [ADR-0049](../systems/netskope/docs/decisions/0049-edm-and-fingerprint-index.md) | 完全一致と指紋の索引を、テナントの手元で鍵つきハッシュにして作る | 2026-12-21 |
| netskope | [ADR-0050](../systems/netskope/docs/decisions/0050-text-extraction-worker-and-unscannable.md) | 文字の取り出しを別のプロセスで行い、調べられない本文を規則で扱う | 2026-12-21 |
| netskope | [ADR-0051](../systems/netskope/docs/decisions/0051-dlp-false-positive-handling.md) | DLP の誤検知は、期限つきの狭い例外と社員の報告で扱う | 2026-12-21 |
| netskope | [ADR-0053](../systems/netskope/docs/decisions/0053-scim-intake-and-identity-delta.md) | SCIM の取り込みと、ID の差分を PoP へ配る形 | 2026-12-21 |
| netskope | [ADR-0054](../systems/netskope/docs/decisions/0054-device-certificate-lifecycle.md) | 端末の証明書の発行の CA と、更新・失効の形 | 2026-12-21 |
| netskope | [ADR-0055](../systems/netskope/docs/decisions/0055-explicit-proxy-authentication.md) | 明示のプロキシで、テナントと利用者を決める形 | 2026-12-21 |
| netskope | [ADR-0056](../systems/netskope/docs/decisions/0056-event-envelope-spool-and-count-reconciliation.md) | イベントの封筒、log-spool の伏せ方と、件数の照らし合わせ | 2026-12-21 |
| netskope | [ADR-0057](../systems/netskope/docs/decisions/0057-siem-export-delivery.md) | siem-export の配信の形 | 2026-12-21 |
| netskope | [ADR-0058](../systems/netskope/docs/decisions/0058-alert-grouping-and-notification.md) | アラートのまとめ方と、知らせの本文に書くもの | 2026-12-21 |
| netskope | [ADR-0059](../systems/netskope/docs/decisions/0059-support-access-to-tenant-logs.md) | サポートの権限でテナントのログを見る形 | 2026-12-21 |
| netskope | [ADR-0060](../systems/netskope/docs/decisions/0060-tenant-context-capability-type.md) | TenantContext を作れる場所を 1 つにし、テナントの表を型で引かせる | 2026-12-21 |
| netskope | [ADR-0061](../systems/netskope/docs/decisions/0061-weighted-fair-limits-per-tenant.md) | テナントの資源を、保証の分と借りの上限で分ける | 2026-12-21 |
| netskope | [ADR-0062](../systems/netskope/docs/decisions/0062-pop-tenant-data-keys-dual-wrap.md) | PoP のテナントのデータの鍵を、KMS と PoP の HSM の両方で包む | 2026-12-21 |
| netskope | [ADR-0063](../systems/netskope/docs/decisions/0063-failure-table-rows-and-override-precedence.md) | 障害の決定表の行の形と、上書きの解決の順を決める | 2026-12-21 |
| netskope | [ADR-0064](../systems/netskope/docs/decisions/0064-component-failure-detection-and-load-shedding.md) | 部品の障害を時間の予算とサーキットブレーカーで見つけ、過負荷は他へ移す | 2026-12-21 |
| netskope | [ADR-0065](../systems/netskope/docs/decisions/0065-inspection-skipped-reasons-and-monitoring.md) | inspection_skipped の理由のコードと、見張りと、古さの知らせを決める | 2026-12-21 |
| netskope | [ADR-0066](../systems/netskope/docs/decisions/0066-legal-config-catalog-and-privacy-side-defaults.md) | legal.* のカタログと、未設定の時に倒す側 | 2026-12-21 |
| netskope | [ADR-0067](../systems/netskope/docs/decisions/0067-legal-request-and-preservation.md) | 捜査機関等の照会への対応と、ログの保全の形 | 2026-12-21 |
| netskope | [ADR-0068](../systems/netskope/docs/decisions/0068-pop-hardware-protection-and-operator-access.md) | PoP の機器の守りと、運用者の入り方 | 2026-12-21 |
| netskope | [ADR-0069](../systems/netskope/docs/decisions/0069-proxy-egress-deny-and-abuse-prevention.md) | プロキシの送り先の禁止と、悪用の防止 | 2026-12-21 |
| netskope | [ADR-0070](../systems/netskope/docs/decisions/0070-key-inventory-and-rotation.md) | 鍵と秘密の台帳と、交換の周期 | 2026-12-21 |
| netskope | [ADR-0071](../systems/netskope/docs/decisions/0071-pop-telemetry-path-and-schema.md) | PoP の計測を手元にためて専用線で送り、項目を許可の一覧で縛る | 2026-12-21 |
| netskope | [ADR-0072](../systems/netskope/docs/decisions/0072-canaries-in-watch-account-and-heartbeats.md) | 見張りを別のアカウントに置き、正しさの SLI を心拍で確かめる | 2026-12-21 |
| netskope | [ADR-0073](../systems/netskope/docs/decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md) | 各 PoP を、全体の最大を機械 1 台の欠けで使用率 60% 以下で受ける大きさにする | 2026-12-21 |
| netskope | [ADR-0074](../systems/netskope/docs/decisions/0074-aws-accounts-network-and-direct-connect.md) | AWS のアカウントを分け、PoP とは専用線と予備の VPN でつなぐ | 2026-12-21 |
| netskope | [ADR-0075](../systems/netskope/docs/decisions/0075-osaka-dr-for-control-plane.md) | 制御の面を大阪の待機で再開し、イベントは PoP から送り直す | 2026-12-21 |
| netskope | [ADR-0077](../systems/netskope/docs/decisions/0077-pop-release-image-rings-and-auto-rollback.md) | PoP は不変のイメージを段で入れ替え、比べの判定で自動に戻す | 2026-12-21 |
| netskope | [ADR-0078](../systems/netskope/docs/decisions/0078-contract-compat-window-and-shared-bundle-rings.md) | 契約は 2 つのメジャーの窓で互換を保ち、共通のバンドルはテナントの組で段に当てる | 2026-12-21 |
| unix-like | [ADR-0001](../systems/unix-like/docs/decisions/0001-rust-aarch64-and-crate-boundaries.md) | Rust で書き、AArch64 を対象にし、カーネルを crate に分ける | 2026-12-19 |
| unix-like | [ADR-0002](../systems/unix-like/docs/decisions/0002-boot-via-linux-arm64-image-protocol.md) | Linux の arm64 の起動の規約で VM に読み込ませる | 2026-12-19 |
| unix-like | [ADR-0003](../systems/unix-like/docs/decisions/0003-device-model-virtio-over-pci.md) | 装置は PCI の上の virtio に限り、デバイスツリーから見つける | 2026-12-19 |
| unix-like | [ADR-0004](../systems/unix-like/docs/decisions/0004-two-execution-targets-vz-and-qemu.md) | 手元は Virtualization.framework、CI は QEMU の 2 つの場で動かす | 2026-12-19 |
| unix-like | [ADR-0005](../systems/unix-like/docs/decisions/0005-linux-aarch64-syscall-abi-subset.md) | システムコールの ABI は Linux の AArch64 の一部に合わせる | 2026-12-19 |
| unix-like | [ADR-0006](../systems/unix-like/docs/decisions/0006-virtual-memory-layout-and-cow.md) | 4 KiB の粒度で、上位をカーネル、下位をユーザーの空間にする | 2026-12-19 |
| unix-like | [ADR-0007](../systems/unix-like/docs/decisions/0007-process-model-and-scheduler.md) | プロセスは 1 本の実行の流れで始め、全体の待ち行列で割り当てる | 2026-12-19 |
| unix-like | [ADR-0008](../systems/unix-like/docs/decisions/0008-own-filesystem-with-metadata-journal.md) | 自前のファイルシステムを、メタデータのジャーナルで守る | 2026-12-19 |
| unix-like | [ADR-0009](../systems/unix-like/docs/decisions/0009-locking-rules-and-lock-order.md) | ロックは 2 種類にし、順序を 1 つの表で決めて検査する | 2026-12-19 |
| unix-like | [ADR-0010](../systems/unix-like/docs/decisions/0010-verification-strategy.md) | 正しさを適合の試験、Linux との差分、電源断の注入で確かめる | 2026-12-19 |
| unix-like | [ADR-0011](../systems/unix-like/docs/decisions/0011-user-memory-access-boundary.md) | ユーザーのメモリは 1 つの型と関数を通してだけ読み書きする | 2026-12-19 |
| unix-like | [ADR-0012](../systems/unix-like/docs/decisions/0012-host-launcher-on-virtualization-framework.md) | Mac の上の起動器を Swift で作り、エージェントが試験に使える形にする | 2026-12-19 |
| unix-like | [ADR-0020](../systems/unix-like/docs/decisions/0020-early-boot-el-and-first-mmu.md) | EL1 への降り方と最初の MMU の作り方 | 2026-12-19 |
| unix-like | [ADR-0021](../systems/unix-like/docs/decisions/0021-devicetree-parsing-and-limits.md) | デバイスツリーの解析の形と上限 | 2026-12-19 |
| unix-like | [ADR-0022](../systems/unix-like/docs/decisions/0022-gicv3-and-timer-setup.md) | GICv3 とタイマーの設定 | 2026-12-19 |
| unix-like | [ADR-0023](../systems/unix-like/docs/decisions/0023-secondary-cpu-bringup-and-power-off.md) | 副のコアの起動と電源の切断 | 2026-12-19 |
| unix-like | [ADR-0030](../systems/unix-like/docs/decisions/0030-buddy-page-allocator-and-page-info.md) | 物理のページの割り当てとページごとの情報の形 | 2026-12-19 |
| unix-like | [ADR-0031](../systems/unix-like/docs/decisions/0031-kernel-heap-size-classes-and-fallible-alloc.md) | カーネルのヒープの大きさの組と、失敗を返す割り当て | 2026-12-19 |
| unix-like | [ADR-0032](../systems/unix-like/docs/decisions/0032-region-table-and-fault-decision-table.md) | 領域の表の形と、ページの不在の決定表 | 2026-12-19 |
| unix-like | [ADR-0033](../systems/unix-like/docs/decisions/0033-asid-pool-allocation.md) | ASID の割り当て方 | 2026-12-19 |
| unix-like | [ADR-0040](../systems/unix-like/docs/decisions/0040-process-state-decision-table.md) | プロセスの状態の決定表と、停止と終わりの扱い | 2026-12-19 |
| unix-like | [ADR-0041](../systems/unix-like/docs/decisions/0041-wait-queues-and-lost-wakeup-rule.md) | 待ちの印の待ち行列と、起こしの取りこぼしを防ぐ手順 | 2026-12-19 |
| unix-like | [ADR-0042](../systems/unix-like/docs/decisions/0042-elf-loading-and-exec-commit-point.md) | ELF の読み込み方と、execve の戻れない点 | 2026-12-19 |
| unix-like | [ADR-0043](../systems/unix-like/docs/decisions/0043-register-save-and-context-switch.md) | レジスタの保存とコンテキストの切り替えの形 | 2026-12-19 |
| unix-like | [ADR-0044](../systems/unix-like/docs/decisions/0044-pipe-buffer-capacity-and-atomicity.md) | パイプの溜めの容量と、書き込みの原子性 | 2026-12-19 |
| unix-like | [ADR-0050](../systems/unix-like/docs/decisions/0050-syscall-table-row-shape.md) | syscall_table の 1 行に引数の種類・状態・試験を書く | 2026-12-19 |
| unix-like | [ADR-0051](../systems/unix-like/docs/decisions/0051-internal-error-type-and-errno-mapping.md) | カーネルの失敗を 1 つの型で表し境界で errno に写す | 2026-12-19 |
| unix-like | [ADR-0052](../systems/unix-like/docs/decisions/0052-abi-struct-layout-golden-table.md) | ABI の構造体の形を Linux で測った正解の表と照らす | 2026-12-19 |
| unix-like | [ADR-0053](../systems/unix-like/docs/decisions/0053-partial-copy-results.md) | 読み書きの途中の EFAULT は写した数を返す | 2026-12-19 |
| unix-like | [ADR-0060](../systems/unix-like/docs/decisions/0060-signal-frame-and-sigreturn-checks.md) | シグナルのフレームの形と rt_sigreturn の検査 | 2026-12-19 |
| unix-like | [ADR-0061](../systems/unix-like/docs/decisions/0061-signal-delivery-point-and-order.md) | シグナルは EL0 へ戻る直前に 1 つずつ届ける | 2026-12-19 |
| unix-like | [ADR-0062](../systems/unix-like/docs/decisions/0062-process-groups-sessions-and-orphans.md) | プロセスグループとセッションを数の表で持ち孤立を判定する | 2026-12-19 |
| unix-like | [ADR-0070](../systems/unix-like/docs/decisions/0070-on-disk-layout-and-format-version.md) | ディスクの形の数字と、形のバージョンの扱い | 2026-12-19 |
| unix-like | [ADR-0071](../systems/unix-like/docs/decisions/0071-journal-format-and-commit-protocol.md) | ジャーナルの区画の形と、確定の手順の数字 | 2026-12-19 |
| unix-like | [ADR-0072](../systems/unix-like/docs/decisions/0072-orphan-list-and-chunked-truncation.md) | 開いたまま消したファイルと大きな切り詰めを孤児の一覧で扱う | 2026-12-19 |
| unix-like | [ADR-0073](../systems/unix-like/docs/decisions/0073-mount-time-replay-and-read-only-fallback.md) | 起動のときの再生、軽い検査、読み出し専用での上げ | 2026-12-19 |
| unix-like | [ADR-0074](../systems/unix-like/docs/decisions/0074-vfs-objects-mounts-and-pipes.md) | VFS の表、起動のときのマウント、パイプと atime の規則 | 2026-12-19 |
| unix-like | [ADR-0080](../systems/unix-like/docs/decisions/0080-pci-enumeration-and-bar-assignment.md) | PCI の列挙と BAR の割り当て | 2026-12-19 |
| unix-like | [ADR-0081](../systems/unix-like/docs/decisions/0081-device-interrupts-intx-and-polling.md) | 装置の割り込みは INTx と待ち合わせの方式で扱う | 2026-12-19 |
| unix-like | [ADR-0082](../systems/unix-like/docs/decisions/0082-virtio-transport-and-virtqueue-validation.md) | virtio の共通の層と仮想キューの検査 | 2026-12-19 |
| unix-like | [ADR-0083](../systems/unix-like/docs/decisions/0083-virtio-blk-flush-and-request-ordering.md) | virtio-blk のフラッシュと要求の順序 | 2026-12-19 |
| unix-like | [ADR-0090](../systems/unix-like/docs/decisions/0090-single-console-tty-and-no-pty-in-s1.md) | S1 の端末は virtio のコンソール 1 つにし疑似端末は S2 にする | 2026-12-19 |
| unix-like | [ADR-0091](../systems/unix-like/docs/decisions/0091-line-discipline-in-interrupt-context.md) | 行の規律の入力は割り込みの中で固定の緩衝に処理する | 2026-12-19 |
| unix-like | [ADR-0092](../systems/unix-like/docs/decisions/0092-init-duties-and-test-run-mode.md) | init はシェルを守り、起動の引数で試験を動かして電源を切る | 2026-12-19 |
| unix-like | [ADR-0093](../systems/unix-like/docs/decisions/0093-shell-grammar-subset-and-job-control.md) | シェルは POSIX の文法の一部とジョブの制御から始める | 2026-12-19 |
| unix-like | [ADR-0100](../systems/unix-like/docs/decisions/0100-sleepable-context-token-and-lock-checks.md) | 眠ってよい文脈を型で表し、残りを検査で止める | 2026-12-19 |
| unix-like | [ADR-0101](../systems/unix-like/docs/decisions/0101-tlb-shootdown-by-broadcast-tlbi.md) | 他のコアの TLB の消去は放送の TLBI で行う | 2026-12-19 |
| unix-like | [ADR-0102](../systems/unix-like/docs/decisions/0102-no-kernel-preemption-and-ipi-kinds.md) | S1 はカーネルの中で横取りせず、IPI を 2 種類に限る | 2026-12-19 |
| unix-like | [ADR-0120](../systems/unix-like/docs/decisions/0120-s1-hardening-baseline.md) | S1 の硬化の基準線を決める | 2026-12-19 |
| unix-like | [ADR-0121](../systems/unix-like/docs/decisions/0121-untrusted-input-parser-contract.md) | 信用しない入力の解析の crate は lint と上限の表で守る | 2026-12-19 |
| unix-like | [ADR-0122](../systems/unix-like/docs/decisions/0122-s1-credentials-and-file-permissions.md) | S1 は資格と権限の検査を持ち、利用者の切り替えは S2 にする | 2026-12-19 |
| unix-like | [ADR-0123](../systems/unix-like/docs/decisions/0123-kernel-csprng-seeded-from-virtio-rng.md) | カーネルの乱数は virtio-rng で種を入れた ChaCha20 にする | 2026-12-19 |
| unix-like | [ADR-0130](../systems/unix-like/docs/decisions/0130-userland-runtime-crate-and-multicall-binary.md) | ユーザーランドの実行時の crate と、1 つにまとめたコマンド | 2026-12-19 |
| unix-like | [ADR-0131](../systems/unix-like/docs/decisions/0131-musl-toolchain-for-c-test-tools.md) | C の試験の道具を、固定した musl で静的にビルドする | 2026-12-19 |
| unix-like | [ADR-0132](../systems/unix-like/docs/decisions/0132-disk-image-manifest-and-reproducible-build.md) | ディスクのイメージを一覧から再現できる形で作る | 2026-12-19 |
| unix-like | [ADR-0140](../systems/unix-like/docs/decisions/0140-kernel-log-ring-and-line-format.md) | 記録のリングの形とコンソールの行の書式 | 2026-12-19 |
| unix-like | [ADR-0141](../systems/unix-like/docs/decisions/0141-panic-handling-and-crash-record.md) | パニックの処理とクラッシュの記録の形 | 2026-12-19 |
| unix-like | [ADR-0142](../systems/unix-like/docs/decisions/0142-kernel-counters-and-exposure.md) | カーネルの数の持ち方と見せ方 | 2026-12-19 |
| unix-like | [ADR-0150](../systems/unix-like/docs/decisions/0150-toolchain-pinning-and-reproducible-build.md) | ツールチェーンの固定と再現できるビルド | 2026-12-19 |
| unix-like | [ADR-0151](../systems/unix-like/docs/decisions/0151-release-artifacts-and-versioning.md) | リリースの成果物とバージョンの付け方 | 2026-12-19 |
| unix-like | [ADR-0152](../systems/unix-like/docs/decisions/0152-launcher-signing-and-entitlements.md) | 起動器の署名とエンタイトルメント | 2026-12-19 |
| unix-like | [ADR-0153](../systems/unix-like/docs/decisions/0153-target-configs-and-parity-checks.md) | 2 つの場の設定のファイルと差の検査 | 2026-12-19 |
| unix-like | [ADR-0161](../systems/unix-like/docs/decisions/0161-differential-testing-and-explained-diffs.md) | Linux との差分の試験の場と、「説明のある差」の表 | 2026-12-19 |
| unix-like | [ADR-0162](../systems/unix-like/docs/decisions/0162-power-failure-injection-model-and-oracle.md) | 電源断の注入の、壊れた像の作り方と判定 | 2026-12-19 |
| unix-like | [ADR-0163](../systems/unix-like/docs/decisions/0163-test-result-protocol-and-exit-codes.md) | 試験の結果をコンソールの行で渡し、終了の符号に写す | 2026-12-19 |
| unix-like | [ADR-0164](../systems/unix-like/docs/decisions/0164-syscall-fuzzing-harness-and-oracles.md) | システムコールのファジングの道具と判定 | 2026-12-19 |
| unix-like | [ADR-0170](../systems/unix-like/docs/decisions/0170-measurement-method-and-result-format.md) | 性能の計測の方法と、結果の形 | 2026-12-19 |
| unix-like | [ADR-0171](../systems/unix-like/docs/decisions/0171-s1-resource-limits-defaults.md) | S1 の資源の上限の既定値を 1 つの表にまとめる | 2026-12-19 |
| vscode | [ADR-0001](../systems/vscode/docs/decisions/0001-stack-process-model-and-original-parts.md) | Rust の核と Web の技術の画面を CEF に載せ、危ないものを別のプロセスに置く | 2026-12-23 |
| vscode | [ADR-0002](../systems/vscode/docs/decisions/0002-text-buffer-and-versioning.md) | 本文を不変の B+ 木の rope で持ち、バージョンつきの写しを配る | 2026-12-23 |
| vscode | [ADR-0003](../systems/vscode/docs/decisions/0003-keystroke-path-and-latency-budget.md) | 打鍵から画面までの経路では、拡張・LSP・ディスク・ネットワークを待たない | 2026-12-23 |
| vscode | [ADR-0004](../systems/vscode/docs/decisions/0004-rendering-ime-and-accessibility.md) | 見える行だけを DOM で描き、入力は EditContext で受け、読み上げに同じ本文を渡す | 2026-12-23 |
| vscode | [ADR-0005](../systems/vscode/docs/decisions/0005-workspace-trust.md) | 開いたフォルダーは信頼するまで、中のものを実行しない | 2026-12-23 |
| vscode | [ADR-0006](../systems/vscode/docs/decisions/0006-extension-isolation-permissions-and-api.md) | 拡張は WASM の部品として隔離し、宣言した権限とバージョンつきの API だけを渡す | 2026-12-23 |
| vscode | [ADR-0007](../systems/vscode/docs/decisions/0007-extension-registry-supply-chain.md) | 拡張はレジストリが署名した目録からだけ入れ、検査・待ち・取り下げを通す | 2026-12-23 |
| vscode | [ADR-0008](../systems/vscode/docs/decisions/0008-durability-save-and-crash-recovery.md) | 未保存の編集を手元の記録に残し、保存は置き換えで行い、外の変更を上書きしない | 2026-12-23 |
| vscode | [ADR-0009](../systems/vscode/docs/decisions/0009-lsp-versioned-requests-and-stale-results.md) | LSP の要求を本文のバージョンに結び、古い結果は種類ごとの表で捨てるか直す | 2026-12-23 |
| vscode | [ADR-0010](../systems/vscode/docs/decisions/0010-agent-boundaries.md) | AI エージェントを、署名・公開・取り下げ・安全の表・予算の値から外す | 2026-12-23 |
| vscode | [ADR-0011](../systems/vscode/docs/decisions/0011-app-update-and-rollback.md) | アプリは段階で自動更新し、起動できなければ前のバージョンに戻す | 2026-12-23 |
| vscode | [ADR-0012](../systems/vscode/docs/decisions/0012-ai-agent-edits-and-commands.md) | AI の編集は戻せる形で当てて後から見せ、コマンドは実行の前に人が許す | 2026-12-23 |
| vscode | [ADR-0013](../systems/vscode/docs/decisions/0013-telemetry-and-privacy.md) | 計測は同意した人からだけ集め、ソースコード・パス・打った文字を型で送れなくする | 2026-12-23 |
| vscode | [ADR-0014](../systems/vscode/docs/decisions/0014-rope-leaf-node-layout-and-line-breaks.md) | rope の葉と節の大きさ、改行の数え方、古い木の片付け | 2026-12-23 |
| vscode | [ADR-0015](../systems/vscode/docs/decisions/0015-undo-units-and-history-with-agent-edits.md) | 取り消しは 1 本の列で持ち、AI の編集は列の外に置いて位置をずらす | 2026-12-23 |
| vscode | [ADR-0016](../systems/vscode/docs/decisions/0016-anchors-and-replica-delivery.md) | 印を相対の長さの木で持ち、写しは差分をまとめて送り、照合する | 2026-12-23 |
| vscode | [ADR-0017](../systems/vscode/docs/decisions/0017-text-encodings-and-lossless-open.md) | 文字コードは推定してよいが、元のバイトに戻ることを確かめてから編集を許す | 2026-12-23 |
| vscode | [ADR-0019](../systems/vscode/docs/decisions/0019-ui-protocol-frames-and-viewport.md) | 画面には見える行の差分だけを、番号つきのフレームで送る | 2026-12-23 |
| vscode | [ADR-0020](../systems/vscode/docs/decisions/0020-line-wrapping-with-width-table.md) | 折り返しは幅の表で main が決め、測り直しは後から当てる | 2026-12-23 |
| vscode | [ADR-0021](../systems/vscode/docs/decisions/0021-input-sequence-key-gate-and-editcontext.md) | 入力に番号を付けて EditContext と本文を揃え、キーの門を renderer に置く | 2026-12-23 |
| vscode | [ADR-0022](../systems/vscode/docs/decisions/0022-text-diff-engine-and-diff-view.md) | 差分は 1 つの自作の部品で計算し、期限を超えたら粗い差分を出す | 2026-12-23 |
| vscode | [ADR-0024](../systems/vscode/docs/decisions/0024-settings-layers-and-safety-classes.md) | 設定は 4 つの層で重ね、項目ごとの安全の印でワークスペースの値を絞る | 2026-12-23 |
| vscode | [ADR-0025](../systems/vscode/docs/decisions/0025-window-per-workspace-and-ui-state.md) | 1 つの窓に 1 つのワークスペースを開き、画面の状態を本文と別に残す | 2026-12-23 |
| vscode | [ADR-0026](../systems/vscode/docs/decisions/0026-organization-policy-via-os-management.md) | 組織の設定は OS の端末の管理から受け、利用者の設定より厳しい側にだけ効かせる | 2026-12-23 |
| vscode | [ADR-0027](../systems/vscode/docs/decisions/0027-grammar-wasm-host-and-incremental-parsing.md) | 文法は WASM にしてサンドボックスの syntax-host で動かし、解析を細かく区切る | 2026-12-23 |
| vscode | [ADR-0028](../systems/vscode/docs/decisions/0028-color-tokens-and-overlay-order.md) | 色は意味の番号で送り、重なりは属性ごとに上の層が勝つ | 2026-12-23 |
| vscode | [ADR-0029](../systems/vscode/docs/decisions/0029-tree-sitter-provenance-and-engine-boundary.md) | tree-sitter を汎用の部品として使い、置き換えの境界を置く | 2026-12-23 |
| vscode | [ADR-0030](../systems/vscode/docs/decisions/0030-exec-protocol-multiplexing-and-resume.md) | `exec-protocol` は 1 本の接続に 4 つの組を重ねて運ぶ | 2026-12-23 |
| vscode | [ADR-0031](../systems/vscode/docs/decisions/0031-watch-events-as-hints-and-rescan.md) | 監視の知らせは手がかりとし、実物を読んで決め、溢れたら走査し直す | 2026-12-23 |
| vscode | [ADR-0032](../systems/vscode/docs/decisions/0032-file-identity-names-and-case.md) | ファイルは名前のまま持ち、同じかどうかは OS の ID とフォルダーの性質で決める | 2026-12-23 |
| vscode | [ADR-0033](../systems/vscode/docs/decisions/0033-folder-search-by-streaming-scan-and-journaled-replace.md) | フォルダーの検索は索引なしの走査で流し、置き換えは記録つきで 1 ファイルずつ行う | 2026-12-23 |
| vscode | [ADR-0034](../systems/vscode/docs/decisions/0034-local-stores-one-writer-per-file.md) | 手元の置き場は、1 つのファイルを 1 つのプロセスだけが書く | 2026-12-23 |
| vscode | [ADR-0035](../systems/vscode/docs/decisions/0035-recovery-log-format-and-base.md) | 復元の記録は、文書ごとの「元の全文 + 変更の列」にし、元は後から写す | 2026-12-23 |
| vscode | [ADR-0036](../systems/vscode/docs/decisions/0036-safe-save-replacement-and-recovery.md) | 保存は入れ替えの後にも比べ、置き換えられない時は記録つきでその場に書く | 2026-12-23 |
| vscode | [ADR-0037](../systems/vscode/docs/decisions/0037-three-way-merge-as-proposal.md) | 外の変更との競合は、最後に合っていた本文を元に 3 者で比べ、取り込みは人が決める | 2026-12-23 |
| vscode | [ADR-0038](../systems/vscode/docs/decisions/0038-restore-order-and-unreadable-logs.md) | 復元は見えている文書から行い、読めない記録は消さずに脇へ置く | 2026-12-23 |
| vscode | [ADR-0039](../systems/vscode/docs/decisions/0039-shared-javascript-engine-for-extensions.md) | TypeScript の拡張は JavaScript のバンドルで配り、エンジンはアプリが持つ | 2026-12-23 |
| vscode | [ADR-0040](../systems/vscode/docs/decisions/0040-extension-call-model-and-backpressure.md) | 拡張は 1 つずつ順に呼び、待ちの列の溢れは呼び出しの種類で決める | 2026-12-23 |
| vscode | [ADR-0041](../systems/vscode/docs/decisions/0041-extension-api-major-version-adapters.md) | 古い大きい番号の API は、最新の内部の API へ写す層で支える | 2026-12-23 |
| vscode | [ADR-0042](../systems/vscode/docs/decisions/0042-extension-crash-attribution-and-quarantine.md) | ホストごと落とした拡張を、動いていた印と隔離のプロセスで絞り込む | 2026-12-23 |
| vscode | [ADR-0043](../systems/vscode/docs/decisions/0043-separate-host-for-process-capable-extensions.md) | プログラムを起動できる拡張は、別の extension-host で動かす | 2026-12-23 |
| vscode | [ADR-0045](../systems/vscode/docs/decisions/0045-language-server-declaration-and-lifecycle.md) | 言語サーバーは拡張の manifest で宣言させ、`workspace-host` が起動して見張る | 2026-12-23 |
| vscode | [ADR-0046](../systems/vscode/docs/decisions/0046-completion-filtering-and-acceptance.md) | 補完は手元で絞り込み、確定のキーは「今の本文に合う、見えている候補」にだけ効かせる | 2026-12-23 |
| vscode | [ADR-0047](../systems/vscode/docs/decisions/0047-overlapping-language-servers.md) | 複数の言語サーバーの答えは、機能ごとに「合わせる」か「1 つを選ぶ」かを決める | 2026-12-23 |
| vscode | [ADR-0048](../systems/vscode/docs/decisions/0048-applying-workspace-edits.md) | 複数のファイルの書き換えは、先に全部を確かめ、控えを取ってから一度に当てる | 2026-12-23 |
| vscode | [ADR-0049](../systems/vscode/docs/decisions/0049-terminal-state-in-pty-host-and-frames.md) | 端末の画面の状態は `pty-host` が持ち、画面には最新のコマだけを送る | 2026-12-23 |
| vscode | [ADR-0050](../systems/vscode/docs/decisions/0050-terminal-rendering-with-webgl-grid.md) | 端末の格子は WebGL で描き、読み上げには同じ行の文字を渡す | 2026-12-23 |
| vscode | [ADR-0051](../systems/vscode/docs/decisions/0051-shell-integration-with-nonce-marks.md) | シェルとの連携は起動の時に差し込み、合い言葉の付いた印だけを信じる | 2026-12-23 |
| vscode | [ADR-0052](../systems/vscode/docs/decisions/0052-terminal-sequence-allowlist-and-safe-links.md) | 端末の出力は、許した列だけを解釈し、手元に効くものは人の操作を要する | 2026-12-23 |
| vscode | [ADR-0053](../systems/vscode/docs/decisions/0053-git-cli-runner-and-minimum-version.md) | Git は利用者の機械のコマンドを `git-runner` だけから動かす | 2026-12-23 |
| vscode | [ADR-0054](../systems/vscode/docs/decisions/0054-git-status-refresh-and-large-repositories.md) | Git の状態は監視をきっかけに 1 本ずつ取り直し、費用に合わせて間を空ける | 2026-12-23 |
| vscode | [ADR-0055](../systems/vscode/docs/decisions/0055-partial-staging-and-guarded-discard.md) | 部分のステージは Git の差分から作った patch で行い、捨てる前に控えを取る | 2026-12-23 |
| vscode | [ADR-0056](../systems/vscode/docs/decisions/0056-credential-relay-and-repository-config-guard.md) | Git の資格は中継だけして保存せず、リポジトリの設定は信頼の範囲と自動の実行で抑える | 2026-12-23 |
| vscode | [ADR-0057](../systems/vscode/docs/decisions/0057-agent-turn-and-approval-ticket.md) | 許しは `main` が出す券にし、見せた操作の中身と結ぶ | 2026-12-23 |
| vscode | [ADR-0058](../systems/vscode/docs/decisions/0058-checkpoint-store-and-revert.md) | 控えは中身のハッシュで置き、戻す時は AI が最後に書いた中身と比べる | 2026-12-23 |
| vscode | [ADR-0060](../systems/vscode/docs/decisions/0060-model-provider-adapter.md) | 提供者の違いは薄い変換の層に閉じ、送り先を自動で変えない | 2026-12-23 |
| vscode | [ADR-0061](../systems/vscode/docs/decisions/0061-execution-defining-files-and-instructions.md) | 実行を決めるファイルは 1 つの一覧で決め、AI への指示の文は許しに影響させない | 2026-12-23 |
| vscode | [ADR-0063](../systems/vscode/docs/decisions/0063-publisher-identity-and-names.md) | 公開は公開者の本人の証拠とバンドルの中身を結び、名前は再利用しない | 2026-12-23 |
| vscode | [ADR-0064](../systems/vscode/docs/decisions/0064-publication-scan-and-human-review.md) | 公開の可否は検査の結果の表で決め、疑いは人が見る | 2026-12-23 |
| vscode | [ADR-0065](../systems/vscode/docs/decisions/0065-tuf-roles-and-evidence-based-online-signing.md) | 拡張とアプリの目録を分け、拡張の目録は証拠を確かめて自動で署名する | 2026-12-23 |
| vscode | [ADR-0066](../systems/vscode/docs/decisions/0066-client-evaluated-extension-rollout.md) | 拡張の待ちと段階は、署名した時刻から手元で計算する | 2026-12-23 |
| vscode | [ADR-0067](../systems/vscode/docs/decisions/0067-signer-held-credentials-for-evidence.md) | 証拠を確かめる公開鍵と CI の組を、署名の側が自分で持つ | 2026-12-23 |
| vscode | [ADR-0069](../systems/vscode/docs/decisions/0069-version-slots-and-fixed-launcher.md) | 変えない小さな launcher が、2 つの置き場のどちらを起動するか決める | 2026-12-23 |
| vscode | [ADR-0070](../systems/vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md) | 段階の配布は、1 件でも止め、台数が足りない項目は「判定できない」とする | 2026-12-23 |
| vscode | [ADR-0071](../systems/vscode/docs/decisions/0071-cef-branch-tracking-and-urgent-updates.md) | CEF は Extended の枝を追い、急ぐ修正を深刻さと届き方で選ぶ | 2026-12-23 |
| vscode | [ADR-0072](../systems/vscode/docs/decisions/0072-reproducible-unsigned-build-and-signing.md) | 2 か所で作って一致した成果物だけを、署名の境界で署名する | 2026-12-23 |
| vscode | [ADR-0073](../systems/vscode/docs/decisions/0073-single-writer-for-slot-switching.md) | 置き場の切り替えは launcher だけが書き、ほかは頼むだけにする | 2026-12-23 |
| vscode | [ADR-0074](../systems/vscode/docs/decisions/0074-trust-record-identity-and-revocation.md) | 信頼の記録を、フォルダーの実体と結び、取り消しで実行の側を止める | 2026-12-23 |
| vscode | [ADR-0075](../systems/vscode/docs/decisions/0075-spawn-guard-launch-specs.md) | 子のプロセスは、種類ごとの型を持つ起動の仕様からだけ起動する | 2026-12-23 |
| vscode | [ADR-0076](../systems/vscode/docs/decisions/0076-secret-broker-and-os-key-store.md) | 秘密は `secret-broker` だけが OS の鍵の保管から読み、使うプロセスにだけ渡す | 2026-12-23 |
| vscode | [ADR-0077](../systems/vscode/docs/decisions/0077-renderer-lockdown-and-untrusted-rich-text.md) | 画面のプロセスをネットワークから切り、外から来た文は決まった部品の木に変えて描く | 2026-12-23 |
| vscode | [ADR-0078](../systems/vscode/docs/decisions/0078-telemetry-events-and-consent.md) | 計測は手元で 1 時間ごとの数にまとめ、同意を目的ごとに分けて記録する | 2026-12-23 |
| vscode | [ADR-0079](../systems/vscode/docs/decisions/0079-crash-reports-reduced-on-device.md) | 異常終了の記録は手元で番地だけに縮め、メモリの写しをすぐ消す | 2026-12-23 |
| vscode | [ADR-0080](../systems/vscode/docs/decisions/0080-service-sli-without-device-ids.md) | 端末の届きの SLI は、端末の ID なしに、持っている番号の割合で数える | 2026-12-23 |
| vscode | [ADR-0081](../systems/vscode/docs/decisions/0081-latency-marks-and-paired-gate.md) | 打鍵の関門は、固定の機械で前のコードと交互に測って判定する | 2026-12-23 |
| vscode | [ADR-0082](../systems/vscode/docs/decisions/0082-memory-budgets-and-pressure-steps.md) | メモリはプロセスごとに予算を持ち、足りない時は決めた順に手放す | 2026-12-23 |
| vscode | [ADR-0083](../systems/vscode/docs/decisions/0083-single-limits-table-and-visible-degradation.md) | 手元の上限を 1 つの表で持ち、超えたら機能ごとに切って知らせる | 2026-12-23 |
| vscode | [ADR-0084](../systems/vscode/docs/decisions/0084-aws-accounts-and-network.md) | 署名・検体の実行・計測を、レジストリと別の AWS アカウントに置く | 2026-12-23 |
| vscode | [ADR-0085](../systems/vscode/docs/decisions/0085-distribution-continuity-and-osaka-dr.md) | 配布は大阪の写しへ自動で切り替え、公開は人が切り替える | 2026-12-23 |
| vscode | [ADR-0086](../systems/vscode/docs/decisions/0086-macos-and-windows-ci-environments.md) | 機能の試験は借りた機械、遅れの計測は自前の実機、署名は別の機械で行う | 2026-12-23 |
| vscode | [ADR-0087](../systems/vscode/docs/decisions/0087-simulators-with-one-seed.md) | 核は 1 つの種で再現する中の模型、OS と外の道具は別の模型で試す | 2026-12-23 |
| vscode | [ADR-0088](../systems/vscode/docs/decisions/0088-crash-and-power-loss-injection.md) | 異常終了は本物のプロセスを止めて、電源断は書き込みの記録の再生で試す | 2026-12-23 |
| vscode | [ADR-0089](../systems/vscode/docs/decisions/0089-ui-driver-and-manual-test-records.md) | 画面は意味の木で確かめ、手の試験は人の名前つきの記録だけを合格とする | 2026-12-23 |
| リポジトリ共通 | [ADR-0010](decisions/0010-primer-reader-levels.md) | 前提知識の資料に読み手の 3 段を設け、要点と設計の判断の地図をデータから SVG で作る | 2026-11-29 |
| リポジトリ共通 | [ADR-0011](decisions/0011-reader-hooks-and-reading-events.md) | 題材を読み始め・読み続ける仕掛けを資料に足し、読了と次の題材への移動を測る | 2026-12-20 |

**判断する時点を待つもの**（frontmatter の `decide_after`）

| 題材 | ADR | 決定 | 判断する時点 |
| --- | --- | --- | --- |
| browser-run | [ADR-0023](../systems/browser-run/docs/decisions/0023-conditions-for-snapshot-start.md) | スナップショットからの起動は、5 つの条件を満たすまで使わない | snapshot-uniqueness-poc と warm-start-poc が終わったとき |
| browser-run | [ADR-0031](../systems/browser-run/docs/decisions/0031-chromium-source-build.md) | Chromium は公開の stable のタグから、改造せずに自分でビルドする | browser-supply-poc が終わり、法務の L10 の結論が出たとき |
| coinbase | [ADR-0007](../systems/coinbase/docs/decisions/0007-signing-service-and-key-custody.md) | 署名の方針を自前で持ち、鍵を別のアカウントの署名の境界に閉じる | E6 の前の custody-signing-poc の結果が出たとき（鍵の保管の方式と提供者の選定） |
| coinbase | [ADR-0041](../systems/coinbase/docs/decisions/0041-eth-deposit-detection-and-sweep.md) | ETH の入金を内部の送金まで見つけ、条件で集め直す | eth-deposit-sweep-poc の結果（E5 の前） |
| coinbase | [ADR-0048](../systems/coinbase/docs/decisions/0048-node-client-diversity-and-upgrades.md) | ETH の 2 組は違う種類のクライアントにし、1 台ずつ更新する | node-ops-poc の結果（E5 の前） |
| github | [ADR-0034](../systems/github/docs/decisions/0034-multi-region-repository-placement.md) | S3 では、リポジトリにホームのリージョンを割り当て、他のリージョンに非同期の読み取りの複製を置く | E11 の staging での検証（S3 の前） |
| kindle | [ADR-0077](../systems/kindle/docs/decisions/0077-stage-up-criteria-and-reader-shards.md) | 段階を上げる基準、読者での分割、2 つ目の CDN | S2 への移行を始めるとき |
| netskope | [ADR-0076](../systems/netskope/docs/decisions/0076-overseas-pop-placement.md) | 海外の PoP は日本の制御の面に従え、鍵とログを国で絞る | S2 の海外の PoP の手配を始めるとき（法務の L4・L6 の結論の後） |
| notion | [ADR-0030](../systems/notion/docs/decisions/0030-cdc-data-lake.md) | S2 で、変更データの取り込み（CDC）によるデータレイクを S3 に作る | S2 への移行を始めるとき |
| slack | [ADR-0023](../systems/slack/docs/decisions/0023-cell-based-architecture.md) | S3 でセル構成に移る | S3 への移行を始めるとき |
| unix-like | [ADR-0110](../systems/unix-like/docs/decisions/0110-network-stack-placement-and-threading.md) | ネットワークの層の置き場所と、受けた枠を処理する実行の流れ | S2 の開始（E14 の判定の後） |
| unix-like | [ADR-0111](../systems/unix-like/docs/decisions/0111-tcp-scope-and-timers.md) | TCP の範囲と時間の値 | S2 の開始（E14 の判定の後） |
| unix-like | [ADR-0160](../systems/unix-like/docs/decisions/0160-conformance-suites-and-target-table.md) | 適合の試験の集まりの役割と、関数ごとの対象の表 | conformance-suite-poc（E10-S1） |
| vscode | [ADR-0059](../systems/vscode/docs/decisions/0059-agent-command-sandbox.md) | AI のコマンドのサンドボックスは OS の仕組みで作り、起動のたびに効いているかを試す | E16 の前の agent-sandbox-poc の結果が出たとき |
<!-- proposed-adrs:end -->

## 2. 法務の確認待ち（自動）

各題材の intent.md の「法務の確認待ち」の L 番号の数。中身と、結論が出るまで止める spec は、各 intent.md にある。

<!-- legal-counts:start -->
| 題材 | 法務の確認待ち（L 番号の数） | 置き場所 |
| --- | --- | --- |
| airbnb | 14 | [intent.md](../systems/airbnb/docs/intent.md) |
| app-store | 15 | [intent.md](../systems/app-store/docs/intent.md) |
| auth0 | 8 | [intent.md](../systems/auth0/docs/intent.md) |
| bitwarden | 11 | [intent.md](../systems/bitwarden/docs/intent.md) |
| browser-run | 11 | [intent.md](../systems/browser-run/docs/intent.md) |
| coinbase | 19 | [intent.md](../systems/coinbase/docs/intent.md) |
| crowdstrike | 9 | [intent.md](../systems/crowdstrike/docs/intent.md) |
| datadog | 10 | [intent.md](../systems/datadog/docs/intent.md) |
| dropbox | 10 | [intent.md](../systems/dropbox/docs/intent.md) |
| figma | 6 | [intent.md](../systems/figma/docs/intent.md) |
| github | 表の形でない（intent を見る） | [intent.md](../systems/github/docs/intent.md) |
| gmail | 10 | [intent.md](../systems/gmail/docs/intent.md) |
| google-calendar | 10 | [intent.md](../systems/google-calendar/docs/intent.md) |
| kindle | 15 | [intent.md](../systems/kindle/docs/intent.md) |
| linear | 8 | [intent.md](../systems/linear/docs/intent.md) |
| mercari | 13 | [intent.md](../systems/mercari/docs/intent.md) |
| netskope | 9 | [intent.md](../systems/netskope/docs/intent.md) |
| notion | 5 | [intent.md](../systems/notion/docs/intent.md) |
| salesforce | 13 | [intent.md](../systems/salesforce/docs/intent.md) |
| servicenow | 9 | [intent.md](../systems/servicenow/docs/intent.md) |
| shopify | 11 | [intent.md](../systems/shopify/docs/intent.md) |
| slack | 表の形でない（intent を見る） | [intent.md](../systems/slack/docs/intent.md) |
| stripe | 9 | [intent.md](../systems/stripe/docs/intent.md) |
| uber | 9 | [intent.md](../systems/uber/docs/intent.md) |
| unix-like | 3 | [intent.md](../systems/unix-like/docs/intent.md) |
| vscode | 8 | [intent.md](../systems/vscode/docs/intent.md) |
| workday | 58 | [intent.md](../systems/workday/docs/intent.md) |
| x | 12 | [intent.md](../systems/x/docs/intent.md) |
| youtube | 10 | [intent.md](../systems/youtube/docs/intent.md) |
| zoom | 8 | [intent.md](../systems/zoom/docs/intent.md) |
<!-- legal-counts:end -->

## 3. PM の判断待ち

範囲（MVP に入れるか）の判断。どれも、選択肢と推奨を対応する ADR と intent.md に書いてある。

| ID | 題材 | 判断すること | 推奨 | 置き場所 | 状態 |
| --- | --- | --- | --- | --- | --- |
| PM-001 | Slack | 他のチャットツールからの取り込み（移行）を提供するか、どの範囲か | 本家のエクスポートのパブリックチャンネルを MVP の後に取り込む | [intent.md](../systems/slack/docs/intent.md)、[ADR-0034](../systems/slack/docs/decisions/0034-workspace-import-from-other-tools.md) | 解決（2026-10-25：パブリックを MVP の後の E8 に） |
| PM-002 | Stripe | 他の決済事業者とのカード番号の移行を提供するか | 取り込みと書き出しの両方を、MVP の後に運用者の仲介で | [intent.md](../systems/stripe/docs/intent.md)、[ADR-0034](../systems/stripe/docs/decisions/0034-card-data-migration.md) | 解決（2026-10-25：両方を E10 の後に） |
| PM-003 | GitHub | 他のホスティングからのリポジトリと Issue の取り込みを提供するか | Git に加えて、決めた 1 つの形式のアーカイブから Issue と PR を MVP の後に | [intent.md](../systems/github/docs/intent.md)、[ADR-0037](../systems/github/docs/decisions/0037-import-from-other-hosts.md) | 解決（2026-10-25：Git と Issue・PR を MVP の後に） |
| PM-004 | Salesforce | Web からのリードのフォームを MVP に入れるか | E5 に入れる | [intent.md](../systems/salesforce/docs/intent.md)、[ADR-0064](../systems/salesforce/docs/decisions/0064-web-lead-form-public-intake.md) | 解決（2026-10-25：E5 に入れる） |
| PM-005 | Salesforce | 本家からの移行の支援の範囲 | MVP は手順と移行の文書だけ | [intent.md](../systems/salesforce/docs/intent.md)、[ADR-0065](../systems/salesforce/docs/decisions/0065-migration-path-from-original.md) | 解決（2026-10-25：文書と CSV の手順、変換の道具は MVP の後） |
| PM-006 | Datadog | 組織のデータの書き出しの範囲 | 設定とテレメトリーの両方を MVP に | [intent.md](../systems/datadog/docs/intent.md)、[ADR-0067](../systems/datadog/docs/decisions/0067-org-data-export.md) | 解決（2026-10-25：両方を MVP に。費用は GA では数えない） |
| PM-007 | Datadog | 他の監視の道具からの移行を MVP に入れるか | MVP は手順書だけ、変換器は E17 の後 | [intent.md](../systems/datadog/docs/intent.md)、[ADR-0068](../systems/datadog/docs/decisions/0068-migration-from-other-monitoring-tools.md) | 解決（2026-10-25：MVP は手順書だけ、変換器は E17 の後） |
| PM-008 | X | 本人のデータの書き出しを MVP に入れるか | E14 に入れる | [intent.md](../systems/x/docs/intent.md)、[ADR-0064](../systems/x/docs/decisions/0064-personal-data-export-scope-and-format.md) | 解決（2026-10-25：E14 に入れる） |
| PM-009 | Shopify | 他の EC の基盤からの移行を MVP に入れるか、最初にどの基盤を受けるか | 自前の CSV の形と元の型のデータで受ける | [intent.md](../systems/shopify/docs/intent.md)、[ADR-0077](../systems/shopify/docs/decisions/0077-migration-import-from-other-platforms.md) | 解決（2026-10-25：独自の CSV の 4 種類を MVP に、元の型は後） |
| PM-010 | Uber | 訪日の旅行者を MVP の対象にするか（アプリの言語） | 日本語と英語と、人が訳した定型文 | [intent.md](../systems/uber/docs/intent.md)、[ADR-0044](../systems/uber/docs/decisions/0044-app-languages-and-rider-driver-phrases.md) | 解決（2026-10-25：日本語と英語と定型文） |
| PM-011 | Figma | 英語の UI を利用者に出す時期 | MVP は日本語だけ、英語は後から（仕組みは最初から両方） | [intent.md](../systems/figma/docs/intent.md)、[editor-and-tools.md](../systems/figma/docs/architecture/editor-and-tools.md) | 解決（2026-10-25：MVP から日本語と英語。推奨と違う判断） |
| PM-013 | Notion | 1 ファイルの大きさの上限（`limit.file.bytes`）の値 | 価格の設計の中で決める。本家の値は未確認 | [ADR-0034](../systems/notion/docs/decisions/0034-plans-and-entitlements.md) | 解決（2026-12-23、新しい案で決めた：Free は 5 MiB、有料のプランは 5 GiB（本家と同じ）） |
| PM-012 | YouTube | 音声解説を入れる時期 | MVP の後の候補 | [roadmap.md](../systems/youtube/docs/roadmap.md) | 解決（2026-10-25：MVP の後の候補のまま） |
| PM-014 | Coinbase | 法人の口座とマーケットメイカーを MVP に入れるか | 入れる。板の流動性が取引所の価値を決める | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨に条件を足して決めた：入れる。公開までにマーケットメイカーと契約できなければ、取引所の公開を遅らせ、販売所から始める。法務の L4 の結論で見直す） |
| PM-015 | Coinbase | API キーに出金の権限を持たせるか | MVP では持たせない。出金は画面とパスキーだけ | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-016 | Coinbase | 販売所の在庫をヘッジするか | MVP はヘッジしない。在庫の上限とスプレッドで持つ | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の L7 の結論で見直す） |
| PM-017 | Coinbase | 出金の宛先の許可の一覧を必須にするか | 必須にし、登録の後に 24 時間待つ | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-018 | Coinbase | 最小の額に満たない入金を、後の入金と合わせて記帳するか（P5） | しない。画面で最小の額を前もって知らせる | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-019 | Coinbase | ERC-20 のトークンの誤送を返却するか（P6） | MVP では扱わない | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-020 | Coinbase | `compliance_review` の判断までの目標と、営業時間の外の当番（P7） | 営業時間の中で 4 時間。時間外は優先の確認にだけ当番を置く | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-021 | Coinbase | メイカーへの払い戻しと、30 日の取引高による手数料の段を持つか（P8） | MVP は段 1 つで持たない（PM-014 の後に決める）。メイカーの率の既定は 500 ppm | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-022 | Coinbase | 退会のとき、最小の出金の額に届かない端数をどう扱うか（P9） | 推奨なし。既定の案は「残高が 0 のときだけ退会を受ける」 | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：退会のときだけ、販売所の最小の額より少なくても残り全部を売れるようにし、日本円は手数料なしで本人の口座へ送る。1 円に満たない分は法務の L12・L14 の結論で決める） |
| PM-023 | Coinbase | 未成年を受けるか（P10） | MVP では受けない | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の L12 の結論で見直す） |
| PM-024 | Coinbase | API の切断で注文を取り消す仕組みを MVP に入れるか（P11） | PM-014 でマーケットメイカーを入れるなら入れる | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた：入れる） |
| PM-025 | Coinbase | 注文ごとの公開の配信（level3 に当たるもの）を出すか（P12） | MVP では出さない | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-026 | Coinbase | 本番で入出金の見張り（canary）を回すか（P13） | 回す。mainnet で見張りのウォレットとの間に最小の額を動かす | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた。署名の方針の行はセキュリティと財務の合意が要る） |
| PM-027 | Coinbase | 領域の文書で置いた本システムの既定の値（累計 300 万円/24h、ウォーム 2%、CS 80 口座/日、注文の最大の数量、API の段、在庫の目標、スプレッド、損失の止め、自動の停止の閾値）をいつ誰と合意するか（P14） | 開発の既定として使い、GA の前に財務・Ops・セキュリティと合意する | [intent.md](../systems/coinbase/docs/intent.md) | 解決（2026-12-23、推奨で決めた。値は財務・Ops・セキュリティと合意する） |
| PM-028 | UNIX 系 OS | S1 の権限の範囲（全部 uid 0 / 資格と検査を全部作る / ログインまで）（P1） | 資格と検査を全部作り、試験は一般の利用者に降りる | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-029 | UNIX 系 OS | 疑似端末を S1 に入れるか（P2） | S2。適合の試験の端末のまとまりが届かなければ見直す | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-030 | UNIX 系 OS | シェルの制御の構文を S1 に入れるか（P3） | S1 の後半 | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-031 | UNIX 系 OS | シンボリックリンクと FIFO を S1 に入れるか（P4） | シンボリックリンクは入れる。FIFO は S2 | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-032 | UNIX 系 OS | 投機の実行の副チャネルと KASLR・ASLR を S1 の外にするか（P5） | 外す | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-033 | UNIX 系 OS | ネットワーク（S2）を自前で作るか、既存の crate を使うか（P6） | 自前。予定が詰まれば既存の crate | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-034 | UNIX 系 OS | 起動器のバイナリを配るか、配るイメージに署名するか（P7） | 起動器はソースからビルドしてもらう。イメージの署名は S1 では付けない | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-035 | UNIX 系 OS | CI を公開のリポジトリで回すか（P8） | 公開（費用 0） | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨に条件を足して決めた：公開（費用 0）。手元の Mac を、公開のリポジトリの試験の実行環境として登録しない） |
| PM-036 | UNIX 系 OS | `#!` のスクリプトとリアルタイムシグナルの待ち行列を S1 に入れるか（P9） | どちらも S1 では扱わない | [intent.md](../systems/unix-like/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-037 | Netskope | 障害の時の型の既定（P1） | `balanced`（本文の検査が要る通信だけ止め、他は通す） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-038 | Netskope | DLP の一致した部分の文字を既定で記録するか（P2） | 記録しない。テナントが伏せた形で有効にできる | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L9）） |
| PM-039 | Netskope | URL の問い合わせの文字列を既定で記録するか（P3） | 記録しない。テナントが伏せた形で有効にできる | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-040 | Netskope | PoP を S1 からコロケーションに置くか、クラウドで始めるか（P4） | S1 からコロケーション | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-041 | Netskope | 本システムの運用者がテナントのログを見るのに、テナントの許可を要るか（P5） | 要る（期限つきのサポートの権限） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-042 | Netskope | 海外の事務所の社員を S1 で受けるか（P6） | 受ける。日本の PoP を通す | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。開くのは法務の結論（L4・L6）の後） |
| PM-043 | Netskope | 管理されていない端末を S1 で受けるか（P7） | PAC と明示のプロキシで、ブラウザの通信だけ受ける | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L5）） |
| PM-044 | Netskope | PAC だけのテナントで、PAC の `DIRECT` で出た通信が記録できないことを、型の説明として受け入れるか（P8） | 決めていない | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：受け入れる。契約の前に、`DIRECT` の通信は記録できないと説明する。すべての記録が要る顧客には、クライアントを使ってもらう） |
| PM-045 | Netskope | キャプティブポータルの窓の既定（5 分）と、1 時間に 1 回の制限の値（P9） | 5 分・1 時間に 1 回 | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-046 | Netskope | 専用の送り出しの IP を S1 で売るか。/26（PoP あたり 32 テナント分）で足りるか（P10） | 有料の設定として売る（ADR-0003） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L1）） |
| PM-047 | Netskope | テナントの公開の承認の既定を 1 人にするか 2 人にするか（P11） | 1 人を既定にし、テナントが 2 人を選べる。検査を飛ばす範囲を広げる設定だけは常に 2 人 | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-048 | Netskope | `ops.policy_publish_enabled` を止めた間も、テナントの戻し（前に署名した内容への戻し）だけは許すか（PM と Ops）（P12） | 許す | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。Ops の確認も要る） |
| PM-049 | Netskope | 段階の適用の 14 日の期限で、知らせるだけにするか自動で戻すか（P13） | 知らせるだけ | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-050 | Netskope | `disabled` の利用者を、不明の利用者の一覧を見ずに止めてよいか。共用の端末の扱い（PM と QA）（P14） | 止める | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。QA の確認も要る） |
| PM-051 | Netskope | テナントを作るときの雛形に入れる、不明の値の推奨の規則と動作（P15） | 決めていない（PM が案を選ぶ） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：基本は許して記録する。未承認の保管のアプリでの `unknown_activity` は `coach`、不明の利用者と `uncategorized` は `alert`。復号しない通信には画面を出せないので、`coach` を `alert` に読み替える） |
| PM-052 | Netskope | 脅威の情報の速い経路を採るか。採らない場合、新しい悪いドメインが止まるまで最長 1 日以上かかる（P16） | 採る（ADR-0041 の案） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-053 | Netskope | リスクの点数に、日本向けの属性（保管の国、ISMAP）の重みを置くか（P17） | 置く | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-054 | Netskope | 暗号化したファイルを、承認していない送り先へ既定で止めるか。パスワードつきの zip を社外に送る慣習のある顧客では業務が止まる（P18） | 止める（テナントが変えられる） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨を変えて決めた：止める（テナントが変えられる）。ただし、導入から 14 日は記録と知らせだけにする） |
| PM-055 | Netskope | 顧客の手元の HSM（KMIP）で署名する形を、後の Epic で受けるか（P19） | 受けない。CSR の方式で顧客の PKI につなぐ | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-056 | Netskope | K9・NFR-012 の「SCIM の無効化から 5 分」を、本システムの受け口の受け取りから数えるか、IdP での無効化から数えるか（P20） | 受け口の受け取りから数える（IdP の同期の間隔は縮められない） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-057 | Netskope | SCIM を使わない顧客（CSV の取り込み）を S1 で受けるか。受けると K9 を満たせない（P21） | 決めていない | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：S1 では受けない。SCIM を必須にし、CSV の取り込みは作らない） |
| PM-058 | Netskope | 取引（page）の検索できる期間を、本家の 90 日に対し 30 日にしてよいか（P22） | 30 日（ADR-0011 の既定） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-059 | Netskope | 書き出しで `user_ref` を利用者の名前に解く設定を、テナントに許してよいか（PM と法務の L5）（P23） | 決めていない（法務の L5 の後） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：機能は作るが、L5 の結論まで本番で有効にできない。その後も既定は切り） |
| PM-060 | Netskope | SIEM の書き出しの古い形の保守の期間は 6 か月で足りるか（P24） | 6 か月 | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-061 | Netskope | 顧客向けの状況のページを PoP の単位で出すか、全体だけにするか（PM と Ops）（P25） | PoP の単位（東京・大阪） | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた。Ops の確認も要る） |
| PM-062 | Netskope | 法務の結論の前の本番（試しの顧客）で、復号なし（SNI の段だけ）で始めることを、顧客への提供として受け入れるか（P26） | 決めていない | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：受け入れない。顧客の通信は、試しの顧客でも、L1・L2・L3・L5 の結論まで受けない。それまでは社内の試験だけにする） |
| PM-063 | Netskope | テナントに見せる `inspection_skipped` の画面の粒度（理由のコードごと、利用者ごと）。利用者ごとは法務の L5 にかかわる（P27） | 決めていない | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：理由のコードごとの件数だけを見せる。利用者ごとの表示は L5 の結論の後に決める） |
| PM-064 | Netskope | 本システムの側の break-glass（`prod` の読み取り）を、テナントの許可なしに使ってよい場面の範囲（P5 と合わせて）（P28） | テナントをまたぐ事故とセキュリティの事象に限る | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-065 | Netskope | 海外の事務所の想定の見張りの端末の置き場所と回線（P6 の結論に合わせる）。自宅の回線の見張りの端末の置き方は Ops（P29） | P6 の後に決める | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：海外の事務所を開くまで置かない（P6）。自宅の回線の見張りの端末の置き方は Ops） |
| PM-066 | Netskope | 大きな更新の配布（6 万台が同じ日に受けると 4 時間で約 33 Gbps になり、S1 の最大 25 Gbps を超える）を、テナントの MDM の段階の配布に頼るか、配布の宛先をテナントが例外にできるようにするか、PoP の容量を増やすか。例外は検査を飛ばす経路を足す（ADR-0013）（P30） | 決めていない | [intent.md](../systems/netskope/docs/intent.md) | 解決（2026-12-23、新しい案で決めた：テナントの MDM で 5 日以上に分け、朝と昼の後のピークを外してもらう。例外と容量の追加はしない。`traffic-profile-poc` の後に見直す） |
| PM-067 | Netskope | S1 の利用者あたりの原価の見込み（約 2.9 USD）が K10 の 3 USD に近い。K10 の目標と、S1 の顧客の数の見込みを見直すか（P31） | `proxy-throughput-poc` と `pop-cost-poc` の結果の後に決める | [intent.md](../systems/netskope/docs/intent.md) | 待ち |
| PM-068 | Netskope | SCIM で取り込まない管理者（委託先など）を持つか。持つなら管理者の連絡先を `users` の外に置くことになり、[security.md](../systems/netskope/docs/architecture/security.md) の 10 節（個人のデータは `users` だけ）と合わない | 持たない（管理者はテナントの IdP の社員で SCIM で取り込む。データモデルは `tenant_admins.user_ref` を NOT NULL にした） | [data-model.md](../systems/netskope/docs/architecture/data-model.md) の 9 節、[tenants-and-admins.md](../systems/netskope/docs/architecture/data-model/tenants-and-admins.md) の 2.3 節 | 解決（2026-12-23、推奨で決めた） |
| PM-069 | VS Code | Linux のデスクトップ版を S1 に入れるか（P1） | 入れない。実行の側だけ CI で動かし、S2 の始めに決める | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-070 | VS Code | Vim のような操作の体系を核の機能として作るか（拡張では作れない）（P2） | S1 では作らず、できないことを明記する。試しの利用者の声で S2 に入れる | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-071 | VS Code | 計測を、同意した人だけにするか、既定で送るか（P3） | 同意した人だけ | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-072 | VS Code | AI の提供者を、利用者の契約だけにするか、本システムが中継して売るか（P4） | 利用者の契約だけ | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-073 | VS Code | AI のコマンドを、サンドボックスの中なら毎回たずねずに動かしてよいか（P5） | S1 は毎回たずねる。`agent-sandbox-poc` と確認の疲れの計測の後に見直す | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-074 | VS Code | 拡張が HTML で描く画面を S1 に入れるか（P6） | 入れない。宣言の部品だけで始める | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-075 | VS Code | 公式に支える拡張の言語（P7） | Rust と TypeScript。TypeScript は `ext-runtime-poc` の結果で確定する | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-076 | VS Code | レジストリを通さない拡張の導入を許すか（P8） | 開発者の設定でだけ許し、印を出し続ける | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-077 | VS Code | 誰から、何の代金を取るか（無料、組織の管理の機能、拡張の販売）（P9） | 決めていない。S1 は無料で、拡張の販売は扱わない | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた。S1 は無料と決めた。誰から取るかは S2 の前に決める） |
| PM-078 | VS Code | 支える OS の古さ（P10） | macOS は最新から 3 つ、Windows は 11 だけ。CEF が支える範囲を超えない | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-079 | App Store | 製品の名前とドメイン（P1） | 設計では `<brand>` のまま進める | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。名前そのものは公開の前に決める） |
| PM-080 | App Store | 危険の低い更新を、人を通さず自動で承認するか（P2） | 承認する。ただし影の評価を 3 か月通してから。しないと審査員が 104 人から 約 163 人に増える（約 59 人、月 約 4,700 万円。想定）。本家の欧州向けの報告は、すべての更新を人が見ると書くので、そこから外れる点になる | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-081 | App Store | 審査の時間の目標を、開発者への約束にするか（P3） | 目標として公開し、約束（補償）にはしない。自動の承認と、人が見た分を分けて公開する | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-082 | App Store | 手数料の率と、小規模の開発者の低い率。文字だけの案内にかけるか。低い率を年の途中から使うか。定期購入の 1 年を過ぎた率を分けるか（P4） | 率は決めない。設計の計算では仮に 20% を使い、表で変えられる。文字だけの案内にはかけない（本家と、もう 1 つの大きなストアもかけていない）。残る 2 つは率と一緒に決める | [intent.md](../systems/app-store/docs/intent.md) | 待ち（率は L1 の結論の後に決める。それまで計算は仮の 20% のまま。2026-12-23 に PM が確認） |
| PM-083 | App Store | 手数料を税込みと税抜きのどちらにかけるか（P5） | 税抜き | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L4・L5）） |
| PM-084 | App Store | MVP で、ほかのストアのアプリを受け入れるか（P6） | 契約と基準の審査までを MVP で作り、受け入れは L1 の結論の後に開く | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L1）） |
| PM-085 | App Store | 別の決済を使う開発者に、ストアの課金の併置を必須にするか（P7） | 必須にする（本家と同じ）。返金と家族の共有を選べるようにするため。ただし L1 の結論を優先する | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L1）） |
| PM-086 | App Store | 同意が要る値上げの線と、値上げを既存の契約に当てるかの既定（P8） | 値上げはすべて同意を求める。同意がなければ期間の終わりで終える。既定は「新しい契約だけ」にする | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L6）） |
| PM-087 | App Store | 規則だけで認める返金の額と、残りを決める人の数（P9） | 1 回 2,000 円、180 日で 3 回まで。人の判断に 月 約 14 人（想定）を置く。置かないなら線を上げるが、開発者の取り分も減る | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-088 | App Store | 年齢の境目（13・18 歳）、無料の入手にも承認を求めるか、家族の共有の既定、13 歳未満に別の決済を認めるか（P10） | ADR-0012 の表のとおり。共有の既定は「しない」。13 歳未満の別の決済は認めない（本家は保護者の門の後で認める） | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L1・L7）） |
| PM-089 | App Store | A4〜A6 を承認する責任者の当番（夜間・休日）の人数と費用（P11） | T&S とセキュリティの 2 系統、各 4 人の輪番。同じ人が同時に持てない役割の組（[security-and-operations.md](../systems/app-store/docs/architecture/security-and-operations.md) の 4.3 節）を満たす人数にする | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-090 | App Store | 開発者の登録の料金（P12） | 取る。使い捨ての登録を減らす。学生と非営利は免除 | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-091 | Browser Run | 始めの価格。S1 の費用は 1 時間 約 0.18〜0.25 USD で、本家の公開の価格 0.09 USD を上回る（P1） | 日本の置き場所・許可の一覧・操作の記録を価値にし、0.25 USD 以上で始める。S2 で下げる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた。通貨は PM-169） |
| PM-092 | Browser Run | 寿命の上限 6 時間を受け入れるか（P2） | 受け入れる。長い仕事は、続きを作り直す手順を示す | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-093 | Browser Run | 無料の枠を作るか（P3） | 作らない。支払いの手段を確かめた 14 日の試用にする（悪用を減らす） | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-094 | Browser Run | サインインなしのライブビューのリンク（P4） | 既定で無効。管理者が有効にできる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-095 | Browser Run | 引き渡しの既定を「見えない」にするか（P5） | する | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-096 | Browser Run | 保持：操作の記録 90 日（上限 1 年）、画面の記録 30 日、クロールの結果 14 日（P6） | この値で始める（L5・L9 の後に確定） | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L5・L9）） |
| PM-097 | Browser Run | robots.txt を、セッションと 1 回だけの操作に当てるか（P7） | 当てない。ただし、1 つの送り先への速さの上限は当てる（L3 の後に確定） | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L3）） |
| PM-098 | Browser Run | クロールの間隔 1 秒と、1 つのホストの 1 日 1 万ページ（全テナントの合計）（P8） | この値で始める | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-099 | Browser Run | 普通のセッションにも、名乗りの署名を付け、外せなくするか（P9） | 付ける。外せなくする | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-100 | Browser Run | 許可の一覧の既定：MCP と秘密では必須、ほかは「公開のサイトは全部よい」（P10） | この線で始める | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-101 | Browser Run | ダウンロードの既定（P11） | 無効。セッションごとに有効にする | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-102 | Browser Run | 使ってはいけない用途の一覧（大量のアカウントの作成、買い占め、投票、個人の追跡など）（P12） | 一覧を作り、規約に入れる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-103 | Browser Run | 大阪に、ブラウザのホストを持つか（東京の停止のとき）（P13） | S1 は持たない。台帳の写しだけを置き、貸し出しの再開は 24 時間を目安にする | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-104 | Browser Run | 構造化の抽出のモデル：本システムが選ぶか、テナントが選ぶか（P14） | 既定は日本の地域で動くモデル。テナントが自分の鍵で替えられる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-105 | Browser Run | 1 回だけの操作の結果の写し（本家は既定 5 秒）（P15） | 既定は写さない。有効にしてもテナントの中だけ | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-106 | Browser Run | テナントの同時の数の既定（P16） | 50。申請で上げる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-107 | Browser Run | S1 の本番の前に、外部のペンテストの合格を条件にするか（P17） | する（VM の root からの攻めを含める） | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-108 | Browser Run | 人の返事を待つ間のブラウザ時間に課金するか（P18） | する。待つ期限と、かかる額を画面に出す | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-109 | Bitwarden | 組織の回復で、個人の保管庫を対象から外すか（本家は利用者の鍵を戻せる）（P1） | 外す。仕事用のコレクションを分ける。抜けた人の仕事用は、2 人の承認と本人への知らせで、名指しの 1 人に渡せるようにする。渡すまで、期限で勝手に消さない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた。引き継ぎの実行は CR-37 のレビューまで出さない） |
| PM-110 | Bitwarden | 一般のメンバーの指紋の照合を必須にするか（P2） | 管理者と回復の鍵は必須、一般は勧めて「未確認」を表示。未確認が 20% を超えた組織には、警告を出し続ける | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-111 | Bitwarden | ページの中に候補を出す画面を S1 で入れないか（P3） | 入れない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-112 | Bitwarden | Web のクライアントでの解錠を、既定で許すか（P4） | 個人は許して説明する。組織は管理者が止められる | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-113 | Bitwarden | 回復コードの作成を飛ばせるか（P5） | 飛ばせるが、戻せないことへの同意を求める | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-114 | Bitwarden | 組織の SSO と SCIM を MVP に入れるか（依頼の MVP の一覧にない）（P6） | 入れない。鍵の形だけ用意する | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-115 | Bitwarden | 自動の施錠の既定と上限（P7） | 拡張 15 分・上限 4 時間、スマートフォン 1 分・上限 15 分 | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-116 | Bitwarden | マスターパスワードの最小の長さ（P8） | 15 文字。組み合わせの規則なし | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-117 | Bitwarden | 漏えいの照合を既定で入れるか（P9） | 切り。初めて使う時に説明して選ぶ | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-118 | Bitwarden | 監査の保持の期間（P10） | 既定 1 年、最長 7 年。量の見込みは 90 日で約 41 GB、1 年で約 164 GB（1 人 1 日 30 件の仮定）。90 日より古いものは S3 に置く | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-119 | Bitwarden | プランと価格、無料の範囲（P11） | 個人の無料は端末の数を絞らない。共有と監査を有料に。個人・家族の有料のプランは S1 で売らない。守りと組織の回復は分けて売らない（有料のプランに含める） | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた。価格の額は PM-170） |
| PM-120 | Bitwarden | サイトの TOTP の種を、パスワードと同じ保管庫に入れてよいか（P12） | 許す。2 つの要素が 1 か所になることを説明する | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-121 | Bitwarden | ファイルの添付を S1 に入れるか（P13） | 入れない。1 項目 64 KiB まで | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-122 | Bitwarden | マスターパスワードに加える第 2 の秘密を持たせるか（P14） | S1 は持たせず、強さの条件とパスキーで補う。S2 で選べる形を検討 | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-123 | Bitwarden | 対応する OS とブラウザの下限（P15） | iOS 17、Android 14（自動入力だけなら下げる余地あり）、主なブラウザの直近 2 つ | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-124 | Bitwarden | クライアントのソースを公開するか（P16） | 公開を推す。再現できるビルドを外から確かめるのに要る。公開しないと、公開の記録に書いたコミットも外から確かめられない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L3・L8）。それまで公開しない） |
| PM-125 | Kindle | 1 アカウントに登録できる端末の数（P1） | 10 台。外す操作は 30 日に 5 台まで。本ごとの上限は設けない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-126 | Kindle | 改訂の届け方の既定（P2） | 訂正は自動、変更は読者が選ぶ。買った時の内容も選べる | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-127 | Kindle | 読み放題の分け方（会員ごとか、全体の基金か）と分配率。読まなかった会員の分の配り方（P3） | 会員ごと。分配率は 50% を仮に置き、`payout-sim-poc` の後に決める。読まなかった会員の分は、読んだ会員に同じ額ずつ足し、会費を超えさせない。量で分けると、機械でめくる 1 会員が会費の 8 倍を動かせる | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。分配率は PoC の後に決める。法務の結論で見直す（L8）） |
| PM-128 | Kindle | 漫画と文字の本の、量の係数。前付けと後付け（目次、奥付、広告）を量に入れるか（P4） | 固定レイアウト 0.5 を仮に置き、分野ごとの取り分を見て決める。前付けと後付けは数えない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。係数は仮） |
| PM-129 | Kindle | 権利の保護の既定（P5） | 「保護あり」を既定にし、作者が本ごとに「なし」を選べる | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-130 | Kindle | 作者が、アプリの「聞く」を止められるようにするか（P6） | 止められる。OS の読み上げソフトは常に使える | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L4）） |
| PM-131 | Kindle | S1 で成人向けの本を扱うか（P7） | 扱わない（L13 の結論の後に見直す） | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L13）） |
| PM-132 | Kindle | サービスが終わるときに、読者へ何を約束するか（P8） | 終わりの知らせから 12 か月の再ダウンロードと、期限のないライセンス | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L11）） |
| PM-133 | Kindle | 権利の理由で利用を止めたときの返金（P9） | 購入からの期間によらず全額。決済の側へ頼むのは、誤りを戻せるように、止めてから 72 時間の後 | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L11・L14）） |
| PM-134 | Kindle | ブラウザで読む機能を S1 に入れるか（P10） | 入れない。ブラウザは購入と投稿だけ | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-135 | Kindle | S1 で受ける電子ペーパーの端末（P11） | Android の系統で、鍵の保管と描き直しの種類を確かめられた 2 機種 | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-136 | Kindle | 試し読みの量（P12） | 標準ページの 10%。作者が 5〜20% で選べる。漫画は 1 話を超えない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-137 | Kindle | 原価の目標 0.06 USD が妥当か（見込みは約 0.047 USD。漫画を読む量が 1.5 倍なら約 0.057 USD）（P13） | `delivery-cost-poc` の後に見直す | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。PoC の後に見直す） |
| PM-138 | Kindle | 読み放題に入れる本に、ほかの店で売らないことを求めるか（P14） | 求めない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L6）） |
| PM-139 | VS Code | 拡張のページに、利用者の評価と感想を載せるか（P11） | S1 では載せない。導入の数と通報だけにする | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-140 | VS Code | S1 で支える CPU（P12） | macOS は arm64、Windows は x64 だけ。Intel の Mac を外すことを明記する | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-141 | VS Code | AI エージェントの外の道具の接続（MCP）を S1 に入れるか（P13） | 入れない | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-142 | VS Code | アプリの開発の倉庫を公開にするか（P14） | 推奨なし。S1 は非公開で始め、CI の月 約 3,300 USD を見込む。L4・L6 の結論の後に見直す | [intent.md](../systems/vscode/docs/intent.md) | 解決（2026-12-23、推奨で決めた。S1 は非公開で始めると決めた。L4・L6 の結論の後に見直す） |
| PM-143 | App Store | L3・L13 の結論が遅れたとき、国内の開発者だけの有料の販売で先に公開するか（P13） | する。国外の開発者は無料のアプリだけにする。品ぞろえは減る | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L3・L13）） |
| PM-144 | App Store | 公的機関の求めを受ける、法務の夜間・休日の連絡先を置くか（P14） | 置く。2 人の輪番。P11 の当番と合わせて決める | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-145 | Browser Run | MCP の接続で、秘密の差し込みに毎回の承認を求めるのを既定にするか（P19。セキュリティと決める） | 既定は求めない（`auto`）。登録の画面で `approve` を選べる | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた。セキュリティの確認も要る） |
| PM-146 | Browser Run | テナントの IdP でのサインイン（SSO）の必須化を、S1 に入れるか（P20） | 入れる。SCIM は S2 | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-147 | Browser Run | 契約した同時の数に値を付けるか（P21。P1 と一緒に決める） | 既定の 50 は含め、増やす分だけ月額にする | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-148 | Browser Run | MVP の請求書と支払いを、何で行うか（P22） | 外の請求の製品をアダプターの後ろで使い、本システムは請求の行までを作る | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-149 | Browser Run | 構造化の抽出のモデルの費用を、ブラウザ時間の価格に含めるか（P23。P1・P14 と一緒に決める） | 含めず、使った量で別に請求する | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-150 | Bitwarden | 2 段階のログインを設定しない人に、新しい端末のメールの確認を外す設定を認めるか（本家は認める）（P17） | 認めない。使い回したパスワード 1 つで入られる | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-151 | Bitwarden | マスターパスワードは分かるが、2 つ目の要素・回復コード・開ける端末を全部失った人を、メールと 72 時間の待ちで通すか（P18） | 通さない。2 段階のログインの設定の時に、回復コードの確かめを求める | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-152 | Bitwarden | 作り直しの後に、前の保管庫を封じて 90 日残すことを、規約と画面に書くか（P19） | 書く。早く消せることも書く | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-153 | Bitwarden | 組織の書き出しの禁止を、個人の保管庫に効かせないか（本家は個人にも効く）（P20） | 効かせない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-154 | Bitwarden | 監査を外のシステム（SIEM）が取りに来る API を S1 に入れるか（P21） | 入れない。ファイルの書き出しで始める | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-155 | Bitwarden | 平文の書き出しを S1 で出すか（P22） | 警告つきで出す。出さないと、ほかの製品へ移れない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-156 | Bitwarden | PC で、預かったパスキーを使うたびに本人の確かめを求め続けるか（P23） | S1 は求め続け、使うのをやめた割合を見る。確かめたと偽る案は採らない | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-157 | Bitwarden | iOS のキーボードの上に、利用者名の候補を出すか（P24） | S1 では出さない。サイトと利用者名の一覧が、保管庫の外に残る | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-158 | Bitwarden | 払わない組織の共有の項目を、いつ消すか（P25） | 180 日と 3 回の知らせの後 | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-159 | Bitwarden | 運用に最低 7 人を置けるか（P26） | 置く。足りなければ公開を遅らせる。兼ねると、1 人の乗っ取りで DB と種の両方が漏れる | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-160 | Bitwarden | アカウントの削除に、取り消せる待ちを置くか。置かないと、2 つ目の要素まで奪った者がすぐに消せる | 置かない（求めにすぐ応じる）。置くなら、封じた保管庫を早く消す時と同じ 72 時間 | [ADR-0073](../systems/bitwarden/docs/decisions/0073-deletion-order-and-precedence.md) | 解決（2026-12-23、推奨を変えて決めた：取り消せる 72 時間の待ちを置く。待つ間は配布を止め、本人に知らせる） |
| PM-161 | Kindle | 売れた本の、作者の取り分の率（P15） | 税抜きの 70% の 1 つだけにし、配信の費用を引かない。出版社とは契約で別の率を持てる | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。法務の結論で見直す（L7・L8）） |
| PM-162 | Kindle | 無料の体験で読まれた分と、返金された会費の分を、本システムが負担するか（P16） | 負担する。体験は 1 人 1 か月 445 円まで、返金は会費の 1% を目安に見張る | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-163 | Kindle | 「保護なし」の本を、買った人がファイル（EPUB 3）で受け取れる機能を S1 に入れるか（P17） | 入れる。S1 では、EPUB 3 で入稿したリフローの本だけ | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-164 | Kindle | 売り場の検索と並びを、S1 でどこまで作るか（P18） | 題・著者・ISBN の検索と新しい順だけ。売れた順とおすすめは作らない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-165 | Kindle | AI で作った中身の申告を、読者に見せるか（P19） | S1 は集めるだけにし、見せない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-166 | Kindle | S1 で、国語辞典のデータを契約して入れるか（P20） | 1 つ契約する。E13 の spec の承認までにまとまらなければ、和英と英和だけで出す | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-167 | Kindle | 電子ペーパーのめくりの目標（K1、NFR-001）を、描き直しの種類で分けるか（P21） | 分ける。`page` は p95 450 ms、`full` は p95 900 ms。QA の確認も要る | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた。QA の確認も要る） |
| PM-168 | Kindle | データモデルで「（案）」と書いた保持の期間（外した端末 1 年、改訂の選択と本棚の写しの退会後の扱い、辞書パック 2 年、入稿の一覧 2 年、書き出しの行 30 日など）をこのまま使うか。読者の行は法務（L9）も確かめる | 表の値を仮に使い、読者の行は `legal.retention` に足す | [data-model.md](../systems/kindle/docs/architecture/data-model.md) の 9 節 | 解決（2026-12-23、推奨で決めた：表の値を使う。読者の行は法務の結論で見直す（L9）） |
| PM-169 | Browser Run | 請求の通貨を、円と米ドルのどちらにするか（P24。PM-091 は額だけを決めた） | 円で請求する。S1 は 1 ブラウザ時間 50 円（税抜）で始める。為替の差は本システムが持つ。半年ごとに見直し、月の平均が 1 ドル 175 円を超えたら臨時に見直す | [intent.md](../systems/browser-run/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-170 | Bitwarden | 有料のプランの価格の額（P27。PM-119 は売る範囲だけを決めた） | 1 人 月 600 円、年払いは 6,000 円（どちらも税抜）で始める。試しの組織の声と費用の実測を見て、売り始める前に確定する | [intent.md](../systems/bitwarden/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-171 | App Store | メールだけで復旧した買い手に、登録済みの支払いの手段での購入を 72 時間止めてよいか（P15） | 止める。買った物、更新、続いている定期購入は使える。リカバリーコードのある人は止めない | [intent.md](../systems/app-store/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-172 | Kindle | メールだけで回復した読者に、前のメモと続きの場所を見せることと、新しい購入を、72 時間止めてよいか（P22） | 止める。買った本はすぐ読める。リカバリーコードのある人と、前からの端末がある人は待たない | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-173 | Kindle | サインアウトで、その端末の本と記録を消してよいか（P23） | 消す。買った本は取り直せる。未送信のメモは先に送り、送れなければ読者が選ぶ | [intent.md](../systems/kindle/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-174 | CrowdStrike | S1 で、OS に元からあるウイルス対策を置き換えるか、並べて使うか（P1） | 並べて使う。ファイルの検査は OS に任せ、動きの検知と調査に集中する | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-175 | CrowdStrike | Windows 10 と、新しい仕組みのない Windows 11 を受けるか（P2） | 受けない。カーネルのドライバーを作らずに済む端末だけを対象にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-176 | CrowdStrike | 新しいテナントを、止める設定で始めるか、見つけるだけで始めるか（P3） | 14 日は見つけるだけにし、誤りを直してから止める設定にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-177 | CrowdStrike | 端末の自動の隔離を既定で有効にするか（P4） | 既定は切り。テナントが端末の組ごとに有効にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-178 | CrowdStrike | 自由に命令を打てる遠隔のシェルを S1 で出すか（P5） | 出さない。型の決まった操作だけにする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-179 | CrowdStrike | 顧客が検知の規則の更新を遅らせられる幅（P6） | 最大 48 時間。止めたままにはできない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-180 | CrowdStrike | 検索できる期間（P7） | 30 日。警告とインシデントは 1 年 | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-181 | CrowdStrike | AI の要約の既定（P8） | 切り。L3 の結論の後に、テナントが有効にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-182 | CrowdStrike | Microsoft Virus Initiative の会員になれない、または遅れる時、S1 の Windows（6 万台のうち 5 万台）をどうするか（P9） | macOS を先に出し、Windows は条件がそろうまで待つ。近道としてドライバーを作らない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-183 | CrowdStrike | Windows の対象を、ビルド 26200.9818 以降と 26300.9818 以降に限ってよいか（P2 の具体化）（P10） | 限る。最初の顧客に、対象のビルドの割合を聞く | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-184 | CrowdStrike | Windows で `strict`（初めて見る署名なしのものを止める）を選べない間、どう説明するか（P11） | 選べない理由を画面に出す。時期は `win-platform-poc` の後に書く | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-185 | CrowdStrike | MDM のない会社を受けるか（P12） | Windows の端末だけを受け、新しい端末の一覧を毎日確かめてもらう。MDM のない Mac は受けない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-186 | CrowdStrike | 直近 3 つの macOS を対象に保つか、27 以上に絞るか（P13） | 3 つを保つ。古い 2 つに、期限を過ぎた時の 2 つ目の守りがないことを説明する | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-187 | CrowdStrike | macOS で本体の戻しが自動でできない時、NFR-005 と K3 をどう測るか（QA と決める）（P14） | 規則のバンドルの戻しだけを 5 分以内の対象にし、本体は `passive` になるまでの時間で測る | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-188 | CrowdStrike | `safe_mode` の端末を自動で隔離するか（P15） | しない。故障が業務の停止になる。知らせだけにする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-189 | CrowdStrike | 電源断が 2 回続いて拒まれた正しい組を、もう一度試すか（QA と決める）（P16） | 試さない。次の公開を待つ | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-190 | CrowdStrike | L6 の結論まで、海外の事務所の端末をどう扱うか（P17） | 配らない。顧客に前もって伝える | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-191 | CrowdStrike | 検知の担当を何人置き、規則をどれだけの頻度で公開するか。`observe` の当たりを全部判定できる人数が要る（P18） | 平日に毎日を目標にする。判定が追いつかなければ、新しい規則の数を減らす | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-192 | CrowdStrike | 担当者が 1 人の会社で、2 人の承認をどうするか（P19） | 受けるが、契約の時に、承認の鍵を持つ 2 人目を求める。本システムの運用者は代わりにならない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-193 | CrowdStrike | 自動の隔離に、24 時間の上限（端末の 3% か 10 台の多いほう）を足すか（P20） | 足す。ゆっくり広がる誤りを止める。広い攻撃では、守りの足も引く | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-194 | CrowdStrike | 人が承認した大きな隔離（60 分に 10% か 20 台の多いほうを超える）に、15 分の待ちを置くか（P21） | 置く。待つ間に取り消せる。ただし、本物の攻撃への対応も 15 分遅れる | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-195 | CrowdStrike | 隔離を、日数で自動で解くか（P22） | 解かない。7 日ごとに担当者に知らせる | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-196 | CrowdStrike | 起きてから 1 時間を超えて届いた検知で、自動の隔離をするか（P23） | しない。人の承認にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-197 | CrowdStrike | 生の記録を、テナントの SIEM へ書き出せるようにするか（P24） | S1 では出さない。費用と L3 の結論の後に決める | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-198 | CrowdStrike | 夜間に自動の隔離の上限へ達した時、誰に知らせるか（P25） | テナントが決めた電話の当番。24 時間の監視の代行はしない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-199 | CrowdStrike | 止めた理由の種類を、社員の画面に出すか（P26） | 出さない。受付の番号だけを出し、担当者が伝える | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-200 | CrowdStrike | 重さが `medium` 以下のインシデントを、すぐ知らせる設定を置くか（P27） | S1 では置かない。1 日 1 回のまとめに入れる | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-201 | CrowdStrike | 規則を遅らせるテナントで、緊急の公開も遅らせるか（P28） | 既定は遅らせない。テナントが選べば遅らせる | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-202 | CrowdStrike | R2・R3 に先に選ばれることを、顧客にどう説明するか（L9 も関わる）（P29） | 契約か説明の文に書く。1 社あたりの割合の上限（5% と 15%）も示す | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-203 | CrowdStrike | 除外の期限を、既定 90 日、最長 180 日でよいか（P30） | この値にする。短いほど安全だが、担当の手間が増える | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-204 | CrowdStrike | 署名のない社内のソフトに、署名を付けることを導入の条件にするか（P31） | 条件にしない。付けることを勧める。付けなければ、更新のたびにハッシュの除外が要る | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-205 | CrowdStrike | センサーの重い弱点を直す時、輪の待ち（15 営業日）を縮めてよいか（Ops と決める）（P32） | 輪と判定は同じにし、2 人の承認で、待ちを各輪 1 営業日まで縮められるようにする。（ADR-0034 に入れた） | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-206 | CrowdStrike | 端末が捨てた記録の数と、欠けた数を、テナントに見せるか（P33） | 見せる。隠すと、調べの漏れに気づけない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-207 | CrowdStrike | 誰が誰の記録を検索したかを、テナントの監査の役に見せるか（L1 も関わる）（P34） | 見せる。監査の役だけ | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-208 | CrowdStrike | 検知の前後の記録を、30 日を超えて 1 年残すか（L2・L8 の結論が先）（P35） | 残す。検知 1 件に 1,000 件まで。社員向けの一覧に書く。結論までは切っておく | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-209 | CrowdStrike | 1 つの AZ が朝の最大に止まった時、記録の遅れを認めるか（Ops と決める）（P36） | 認める。検知は守られる。認めないなら、受け口と処理を 1.5 倍にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-210 | CrowdStrike | K10（1 台 月 0.8 USD）を見直すか（P37） | `sensor-cost-poc` の結果の後、GA の前に決める | [intent.md](../systems/crowdstrike/docs/intent.md) | 待ち |
| PM-211 | CrowdStrike | テナントの管理者と連絡が取れない時も、運用者は隔離・解除をしない、でよいか（P38） | よい。緊急の連絡先を 2 つ、契約の時に求める | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-212 | CrowdStrike | 署名の境界を作り直す約 6 時間、新しい隔離ができないことを、顧客に説明するか（P39） | 説明する | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-213 | CrowdStrike | 自社の社員の輪（R1）も、顧客の試しと同じ法務の関門で止めるか（P40） | 止める。社員の端末の記録という点で同じである | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-214 | CrowdStrike | 1 台だけの沈黙を、テナントに知らせるか（P41） | 知らせない。端末の一覧に出し、直前に重い検知があった時だけ知らせる。毎日の電源切りで知らせが埋まるのを避ける | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-215 | CrowdStrike | 大阪へ切り替えた後の 1 時間、自動の隔離を止めてよいか（P42） | 止める。上限の数え直しが済むまで、誤りを広げない | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-216 | CrowdStrike | 費用の表に入っていないもの（会員と第三者の試験、見張りの実機 8 台、予備 6 台、大阪の小さな MSK）を認めるか（P43） | 認める。額は E1 と E2 の始めに見積もり、K10 と合わせて見直す | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |
| PM-217 | CrowdStrike | L1・L2・L7 と、L4 の知らせの部分の結論に、期日を求めるか（P44） | 求める。90 日の試しの前に要るので、GA の 90 日以上前にする | [intent.md](../systems/crowdstrike/docs/intent.md) | 解決（2026-12-23、推奨で決めた） |

## 4. 文書の食い違い

本文と表、文書と文書が違うことを言っているもの。2026-10-10〜11 の見直し（図の追加、README の整理）で見つけ、直さずに残した。図は表を正として描いてある。

| ID | 題材 | 場所 | 食い違い | 確認先 | 状態 |
| --- | --- | --- | --- | --- | --- |
| DOC-001 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) 4 節、[fraud.md](../systems/stripe/docs/architecture/fraud.md) 2 節 | 不正検知で拒否する時点が違う。payments.md は手順 3 で「許可・拒否・3DS を要求」を返し、fraud.md は段 2（block）を 3DS の後・オーソリの前に評価する | Dev | 解決（2026-10-25：fraud.md に揃え、payments.md の手順と図を 3 段にした） |
| DOC-002 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) 3.1 節・3.3 節 | 3.3 節の `requires_payment_method → requires_confirmation`（決済の手段を付ける）が、3.1 節の遷移の表にない | Dev | 解決（2026-10-25：3.3 節の 2 つの遷移を表と図に足し、不正検知の拒否の行を 3 段に合わせた） |
| DOC-003 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) 7.2〜7.3 節、10.2 節 | `failed_before_send` に入る元と、`captured → partially_refunded → refunded` の条件が書かれていない。コンビニ・銀行振込の返金で、口座情報がないことと残高不足のどちらを先に判定するかが書かれていない | Dev、QA | 解決（2026-10-25、推奨で決めた：failed_before_send の入口と返金の状態の条件を書き、返金の失敗で状態を戻す。コンビニ・銀行振込の返金は残高を先に確かめる） |
| DOC-004 | GitHub | [pull-requests.md](../systems/github/docs/architecture/pull-requests.md) 3.3 節 | `mergeable_state` の 7 つの値のうち、判定が書いてあるのは `behind` だけ。ほかの値の判定と順序がない。決定表にすることを勧める | Dev、QA | 解決（2026-10-25、推奨で決めた：DT-PR-001 を足した。draft → unknown → dirty → blocked → behind → unstable → clean。本家の順は未検証） |
| DOC-005 | GitHub | [actions.md](../systems/github/docs/architecture/actions.md) 4.2 節 | ジョブの遷移の表に `waiting → completed(failure)`（否認・期限切れ）と `created → skipped`（needs の失敗・if が偽）がない。図には残した | Dev | 解決（2026-10-25：2 つの遷移を表に足した） |
| DOC-006 | Linear | [sync-engine.md](../systems/linear/docs/architecture/sync-engine.md) 4.4 節、[client-store-and-offline.md](../systems/linear/docs/architecture/client-store-and-offline.md)、[ADR-0014](../systems/linear/docs/decisions/0014-indexeddb-layout-durability-and-migrations.md) | `done` で outbox の行を消す時点。sync-engine.md は同じトランザクションで消し、ほかの 2 つは 15 分残す | Dev | 解決（2026-10-25：ADR-0014 に合わせ、done で印を付けて 15 分後に消す） |
| DOC-007 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) 11.3〜11.4 節 | 再接続で、heads の照合と差分の取得と、待ち行列の送信の順序が決まっていない。図では並行として描いた | Dev | 解決（2026-10-25、推奨で決めた：差分に追いついてから FIFO で送る） |
| DOC-008 | Auth0 | [universal-login.md](../systems/auth0/docs/architecture/universal-login.md) 3.2 節 | ステートマシンの遷移が一意に読めない。表にあるソーシャル・パスキーの遷移の元、MFA の後に同意・完了へ直接進めるか。図にしていない | Dev | 解決（2026-10-25：表に前の状態を足し、図にした。順序は connections.md・users-and-profiles.md に合わせて link → MFA → 同意） |
| DOC-009 | Auth0 | [mfa-and-passkeys.md](../systems/auth0/docs/architecture/mfa-and-passkeys.md) 4.2 節 | `disabled` から抜ける遷移が書かれていない | Dev | 解決（2026-10-25：管理者の解除と再設定を出口にした。解除で failure_count を 0 に戻す） |
| DOC-010 | Figma | [multiplayer.md](../systems/figma/docs/architecture/multiplayer.md) 7.2 節 | `Disconnected → Live`（Welcome の resume）が、Connecting と Loading を通らない。意図どおりか確かめる | Dev | 解決（2026-10-25：必ず Backoff → Connecting を通し、Welcome で Live か Loading に分かれる） |
| DOC-011 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) 11.2 節 | 「自分の名前の変更は既に確定して Synced に入っている」なら `Lc` は none になり、`Lc = place` と矛盾する（5.2 節の表では commit の成功で Synced も進む）。図は決定表の 6 が成り立つ順で描いた | Dev | 解決（2026-10-25：本文を図の順に直した） |
| DOC-012 | X | [ranking-and-recommendation.md](../systems/x/docs/architecture/ranking-and-recommendation.md) 4.1 節・8 節 | 4.1 節の表では「特徴の付加」が「軽いランク」より前、8.1 節と 4.1 節の図では後。同じ節に「800ms の割り振り」と「全体の締め切り 700ms」がある | Dev | 解決（2026-10-25：表の順を直した。700ms は ADR-0006 の 800ms の中の Ranking の締め切り） |
| DOC-013 | Uber | [trips-lifecycle.md](../systems/uber/docs/architecture/trips-lifecycle.md) タイマーの表 | `dispatch_deadline` を「与信の成功から 3 分」としているが、車内払い（与信なし）は作成の時点でこのタイマーを置く | Dev | 解決（2026-10-25：車内払いは作成から 3 分） |
| DOC-014 | Uber | [primer](../systems/uber/docs/primer/index.html) の乗車の状態の節 | 本文は「ドライバーの取り消しは requested に戻す」とだけ書くが、DT-TRIP-001 では安全・迷惑行為なら `cancelled_by_driver`、期限の後なら `no_driver_found` もある | Dev | 解決（2026-10-25：primer に例外の 2 つを書いた） |
| DOC-015 | ServiceNow | [itsm-processes.md](../systems/servicenow/docs/architecture/itsm-processes.md) 8.1 節 DT-CHG-001 の #12 | 「後」の列は通常の変更なら `new`、効果の列は「承認を取り直す（通常は `assess` から）」 | Dev、PM | 解決（2026-10-25：通常の変更は assess からやり直す。図も直した） |
| DOC-016 | Airbnb | [availability-and-calendars.md](../systems/airbnb/docs/architecture/availability-and-calendars.md) 4.7 節の表 | 「6.3 節で切り取る」は同じ文書の 6.3 節（DT-AVL-001）でなく、calendar-sync.md の 6.3 節を指すはず。リンクがない | Dev | 解決（2026-10-25：calendar-sync.md へのリンクにした） |
| DOC-017 | Gmail | [client-sync-and-protocols.md](../systems/gmail/docs/architecture/client-sync-and-protocols.md) 5.1〜5.2 節 | 状態の文字列の `modseq` を 36 進で書くとしているが、例の `"1.1000"` などは 10 進に見える | Dev | 解決（2026-10-25：例を 36 進にした） |
| DOC-018 | Google Calendar | [time-zones-and-holidays.md](../systems/google-calendar/docs/architecture/time-zones-and-holidays.md)、[free-busy-and-scheduling.md](../systems/google-calendar/docs/architecture/free-busy-and-scheduling.md)、ADR-0017 | 「README の 6 節の持ち越しを閉じる」「持ち越していた」と書くが、指す項目が README にも design-log にもない | Dev | 解決（2026-10-25：持ち越しは design-log に移されていなかったので、経緯の説明と ADR-0017 の注記で示した） |
| DOC-019 | Workday | [payroll-engine.md](../systems/workday/docs/architecture/payroll-engine.md) 4.2 節 | 既定値（締日 20 日、支給日 25 日、3 営業日前）を 2026 年 12 月に当てると、締日から確定の期限までが実質 1 営業日になる。勤怠の締めと入力の固定の期限は値がない | PM、Ops | 解決（2026-10-25、推奨で決めた：期限を会社ごとの設定にし、営業日が 2 日より少ない月に警告。既定値は置かない） |
| DOC-020 | Salesforce | [orgs-users-and-auth.md](../systems/salesforce/docs/architecture/orgs-users-and-auth.md) 7.1 節 | 移行用の権限 `set_audit_fields_on_import` は既定でどの権限セットにもなく、自分の持たない権限は渡せない規則のため、誰も付けられなかった（FOL-005 の反映で見つかった） | Dev | 解決（2026-10-25、推奨で決めた：管理者の依頼で運用者が期限つき・2 人の承認で付ける） |
| DOC-021 | 共通、Datadog、X、Workday | [共通の前提知識](primer/index.html) の 2 つの用語集、[Datadog](../systems/datadog/docs/primer/index.html)・[X](../systems/x/docs/primer/index.html)・[Workday](../systems/workday/docs/primer/index.html) の資料の用語集 | [AUTHORING.md](primer/AUTHORING.md) は「各 `dt` に `id="g-…"`」とするが、13 語（p99、SLO、RPO、RTO、AZ、Aurora Global Database、OTLP、StatsD、IR、発信者情報の開示、墓石、社労士・税理士、全銀協の規定形式）に `id` がない。用語の索引（`docs/glossary/`）は `id` のある語だけを集めるので、これらは載らない | Dev | 解決（2026-11-01、13 語に `id="g-…"` を付け、用語の索引に載せた） |
| DOC-022 | Shopify | [資料](../systems/shopify/docs/primer/index.html) の「テーマの言語は安全でなければならない」の比べの表と、[storefront-themes.md](../systems/shopify/docs/architecture/storefront-themes.md) 11 節の表 | 資料は歩数・出力（2 MB）・ループ（1,000 要素）をまとめて「超えたらそのセクションを空にする」と書く。設計では、空にするのは歩数・入れ子・データの読み出しで、出力の超過は 500（エッジは古いページを返せる）、ループは 1,000 で切る。図は設計に合わせた | Dev | 解決（2026-11-01：資料の本文を設計に合わせ、上限ごとの扱いを書き分けた） |
| DOC-023 | Google Calendar | [資料](../systems/google-calendar/docs/primer/index.html) の「会議室：二重予約を DB で防ぐ」の本文と、[rooms-and-resources.md](../systems/google-calendar/docs/architecture/rooms-and-resources.md) 5 節・ADR-0019 | 本文は「排他の制約で DB 自身に重なりを拒ませる」とだけ書く。設計では、会議室の行をロックして判断を順番にするのが主で、排他の制約は最後の守り。誤りではなく説明の不足。図はロックを含めて描いた | Dev | 解決（2026-11-01：資料の本文に、会議室の行のロックが主で排他の制約が最後の守りであることを書いた） |
| DOC-024 | Coinbase | [ADR-0035](../systems/coinbase/docs/decisions/0035-signing-policy-bundle-and-decision-table.md) と [delivery.md](../systems/coinbase/docs/architecture/delivery.md) 4.9 節 | ADR-0035 は署名の方針の切り替えで 2 つのバンドルを最大 1 時間有効にしてよいとし、delivery.md と runbooks の README は手続き中の依頼を待って猶予を置かない。統合で delivery.md に揃える注記を ADR に足した | Dev | 解決（2026-12-23、推奨で決めた：猶予なしの切り替えを正とし、前のバンドルは次が有効になった時に `retired` にする。緩める変更は先に `pending` で届けて 24 時間待ち、自動の署名を止めてから人の操作で有効にする） |
| DOC-025 | Coinbase | [deploy-and-rollback.md](../systems/coinbase/docs/runbooks/deploy-and-rollback.md) と ADR-0035 | 署名の方針を前のバージョンに戻すとき、緩める向きなら 24 時間の待ちがかかる（ADR-0035 の規則どおり）。障害の時のロールバックを例外にするか | セキュリティ | 解決（2026-12-23、推奨で決めた：ロールバックにも 24 時間の待ちの例外を作らず、待つ間は承認の段で払う） |
| DOC-026 | Coinbase | [data-model.md](../systems/coinbase/docs/architecture/data-model.md) 10 節 G1、ADR-0032・ADR-0037 | 販売所の精算で、本システムのウォレットから利用者用のホットへ移す向き（to_user）を ADR-0032 と segregation-and-reconciliation.md は定めるが、ADR-0037 の経路と custody-and-keys.md の DT-POL にこの行がなく、方針で拒まれる | Dev、セキュリティ | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：法務（L2・L3・L16）の結論と、経路のレビュー。仮の扱い：本システムのウォレットから利用者用のホットへの精算は拒んだままにし、販売所の買いを公開しない。経路 `house_to_hot` は、レビューに出す案として書いた。確認：セキュリティ、財務、法務（L2・L3・L16）） |
| DOC-027 | Coinbase | [data-model.md](../systems/coinbase/docs/architecture/data-model.md) 10 節 G2 | `trading_suspended`（order-entry-and-risk.md）は売りも止めるが、kyc-and-accounts.md の DT-KYC-001 の restricted の行は売りを通す | Dev、法務（L7） | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：法務（L7）の結論。仮の扱い：`trading_suspended` は売りも止め、板の注文を取り消し、本人の取り消しは通す。DT-KYC-001 に行を足した。確認：法務（L7）、コンプライアンス） |
| DOC-028 | Coinbase | [data-model.md](../systems/coinbase/docs/architecture/data-model.md) 10 節 G9 | `journals.idempotency_key` の全期間での一意（ledger-and-balances.md）と、月の分割（capacity.md）が両立しない。データモデルは分割しない `idempotency_keys` 表を足した（Dev の承認待ち） | Dev | 解決（2026-12-23、推奨で決めた：分割しない `idempotency_keys` で一意を守る。13 か月で消すのは注文の拘束・戻しのキーだけにし、お金が動くキーは消さない） |
| DOC-029 | Coinbase | [data-model.md](../systems/coinbase/docs/architecture/data-model.md) 10 節 G7・G10 | 日本円の出金の戻り（`fiat_withdrawal_return`）と完了後の組戻しの仕訳の型が型の表にない。ETH の集め直しの記帳先が `crypto_deposit` の借記先と合わない | Dev、財務 | 解決（2026-12-23、推奨で決めた：`fiat_withdrawal_return` を型の表に足し、完了後の組戻しは `fiat_withdrawal_refund`、ETH の入金のアドレスの残高は `wallet:deposit:ETH` に分ける） |
| DOC-030 | Shopify | [ADR-0002](../systems/shopify/docs/decisions/0002-pods-and-shop-placement.md) の Decision、[ADR-0011](../systems/shopify/docs/decisions/0011-shop-placement-and-rebalancing.md)、[資料](../systems/shopify/docs/primer/index.html) の「ポッド」の節 | ADR-0002 は S1 を「ポッド 4 つと隔離 1 つ」とする。後の ADR-0011 と資料は「共有 4・隔離 1・見張り 1」。ADR-0002 に、ADR-0011 で改めた旨の注記がない | Dev | 解決（2026-12-23、推奨で決めた：S1 は共有 4・隔離 1・見張り 1 に揃え、ADR-0002 に注記した） |
| DOC-031 | Notion | [資料](../systems/notion/docs/primer/index.html) の「権限」の節、[ADR-0018](../systems/notion/docs/decisions/0018-permission-levels-and-inheritance.md) | 資料は「水準は本家と同じ 5 段」と書くが、すぐ下の並びは none を含めて 6 つ（ADR-0018 も 6 つの全順序）。none を数えない意味かが読み取れない | Dev | 解決（2026-12-19：資料に「権限なし（none）を除いて 5 段」と書き足した） |
| DOC-032 | GitHub | [data-model.md](../systems/github/docs/architecture/data-model.md) の ER 図（`repository_checksums` と `pull_requests` の線） | 関係の名前は「has one」「0 or 1」なのに、多重度は `\|\|--o{`（0 以上）になっている。資料の ER 図は名前に合わせて `\|\|--\|\|`・`\|\|--o\|` に直した。文書の側をどちらに合わせるかが決まっていない | Dev | 解決（2026-12-23、推奨で決めた：ER 図の多重度を名前と主キーに合わせ、`\|\|--\|\|` と `\|\|--o\|` に直した。同じ書き方の `repository_stats` と `auto_merge_requests` も直した） |
| DOC-033 | Slack | [architecture/README.md](../systems/slack/docs/architecture/README.md) の NFR の表（対応ブラウザ）と 242 行、[client.md](../systems/slack/docs/architecture/client.md) の 13 節 | NFR の表は「モバイルアプリの下限は iOS 17。Web は Safari 26 以降」と書くが、ネイティブアプリは作らない設計で、同じファイルの 242 行と client.md は「Safari 17 以上」。資料は Safari 17 のまま | Dev | 解決（2026-12-23、推奨で決めた：Web（PWA を含む）の下限は Safari 17 に揃えた） |
| DOC-034 | Dropbox | [ADR-0005](../systems/dropbox/docs/decisions/0005-namespace-journal-and-cursors.md)・[ADR-0023](../systems/dropbox/docs/decisions/0023-tree-listing-snapshot-and-journal-retention.md)、[ADR-0029](../systems/dropbox/docs/decisions/0029-revision-and-placement-retention.md) の Context | ADR-0005 と ADR-0023 はジャーナルを「92 日の分割で落とす（カーソルの有効は 90 日）」とする。ADR-0029 の Context は「ジャーナルは 90 日で落とす」と書く。資料は 92 日のまま | Dev | 解決（2026-12-23、推奨で決めた：ジャーナルの保持を 92 日に揃えた。カーソルは最後の利用から 90 日のまま。期間は法務の L6 の確認待ち） |
| DOC-035 | UNIX 系 OS | [ADR-0001](../systems/unix-like/docs/decisions/0001-rust-aarch64-and-crate-boundaries.md)、[ADR-0150](../systems/unix-like/docs/decisions/0150-toolchain-pinning-and-reproducible-build.md) | ADR-0001 はビルドの対象を `aarch64-unknown-none` とする。ADR-0043 はカーネルで浮動小数点・SIMD を使わないとし、ADR-0150 は `aarch64-unknown-none-softfloat` を選んだ | Dev | 解決（2026-12-23、推奨で決めた：カーネルの対象を `aarch64-unknown-none-softfloat` に揃え、ADR-0001 に注記した） |
| DOC-036 | UNIX 系 OS | [ADR-0008](../systems/unix-like/docs/decisions/0008-own-filesystem-with-metadata-journal.md)、[ADR-0071](../systems/unix-like/docs/decisions/0071-journal-format-and-commit-protocol.md) | ADR-0008 の確定の順序には、(5) 本来の場所への書き込みと (6) ジャーナルを空にする、の間にフラッシュがない。ADR-0071 はそこにフラッシュを足した | Dev | 解決（2026-12-23、推奨で決めた：ADR-0071 の順序を正とし、ADR-0008 に (5) と (6) の間と (6) の後のフラッシュを注記した） |
| DOC-037 | UNIX 系 OS | [ADR-0011](../systems/unix-like/docs/decisions/0011-user-memory-access-boundary.md)、[memory.md](../systems/unix-like/docs/architecture/memory.md) の DT-MEM-001 | ADR-0011 は写しの関数の中のフォルトを「通常の処理を試して、だめなら `EFAULT`」とする。DT-MEM-001 はメモリ不足のときは `EFAULT` にせず `SIGKILL` にする | Dev | 解決（2026-12-23、推奨で決めた：番地か権限の誤りは `EFAULT`、葉のページのメモリ不足は写しの関数の中でも `SIGKILL` にする） |
| DOC-038 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) 3 節、[ADR-0083](../systems/unix-like/docs/decisions/0083-virtio-blk-flush-and-request-ordering.md) | フラッシュを出さない装置について、filesystem.md は「書き込みの完了を安定とみなす」とし、ADR-0083 は読み出し専用で上げる | Dev | 解決（2026-12-23、推奨で決めた：フラッシュを出さない装置は読み出し専用で上げる。DT-FS-001 に 11 行目を足した） |
| DOC-039 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md)、[ADR-0071](../systems/unix-like/docs/decisions/0071-journal-format-and-commit-protocol.md)、[data-model.md](../systems/unix-like/docs/architecture/data-model.md) 8 節 | ジャーナルの区画 256 ブロック（`mkfs` の下限、電源断の注入の像）に、1 つの取引の上限 1016 ブロックが入らない。案は上限を min(1016, `journal_len`−2) にすること | Dev | 解決（2026-12-23、推奨で決めた：1 つの取引の上限を min(1016, 区画の長さ − 2) にし、3/4、予約、上げるときの検査、境の試験も同じ値から決める） |
| DOC-040 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の inode の表、[ADR-0072](../systems/unix-like/docs/decisions/0072-orphan-list-and-chunked-truncation.md) | ADR-0072 は切り詰めの目標の大きさを inode に持つとするが、inode の表（256 バイト）にその項目がない | Dev | 解決（2026-12-23、推奨で決めた：inode の表に「切り詰めの目標の大きさ」8 バイトを足した） |
| DOC-041 | UNIX 系 OS | [boot-and-platform.md](../systems/unix-like/docs/architecture/boot-and-platform.md)、[concurrency-and-smp.md](../systems/unix-like/docs/architecture/concurrency-and-smp.md)、[capacity.md](../systems/unix-like/docs/architecture/capacity.md) | CPU の数の上限が 16（boot-and-platform）と `MAX_CPUS` 8（concurrency-and-smp、capacity）に分かれている | Dev | 解決（2026-12-23、推奨で決めた：CPU の数の上限を `MAX_CPUS` の 8 に揃えた。16 は S3 で上げる） |
| DOC-042 | UNIX 系 OS | [processes-and-scheduling.md](../systems/unix-like/docs/architecture/processes-and-scheduling.md)、[concurrency-and-smp.md](../systems/unix-like/docs/architecture/concurrency-and-smp.md) | `need_resched` の持ち主が `Task`（processes-and-scheduling）と `PerCpu`（concurrency-and-smp）に分かれている | Dev | 解決（2026-12-23、推奨で決めた：`need_resched` は `PerCpu` に置き、切り替えのときに消す） |
| DOC-043 | UNIX 系 OS | [memory.md](../systems/unix-like/docs/architecture/memory.md)、[filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) | 128 MiB の VM のバッファキャッシュが 8 MiB（memory）と 512 個 = 2 MiB（filesystem）に分かれている | Dev | 解決（2026-12-23、推奨で決めた：128 MiB の VM のバッファキャッシュは 512 個（2 MiB）に揃え、`begin_op` がバッファも予約する。1 操作 48 個は案） |
| DOC-044 | Netskope | [ADR-0013](../systems/netskope/docs/decisions/0013-agent-boundaries.md)、[ADR-0034](../systems/netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)、[roadmap.md](../systems/netskope/docs/roadmap.md) | ADR-0013 の表が本番のポリシーのバンドルを本システムの 2 人の承認で署名するとし、ADR-0034 はテナントのバンドルを管理者の再認証で署名するとしていた。統合で ADR-0013 の表をバンドルの種類ごとの根拠に書き分けた（注記つき） | Dev | 解決（2026-12-23、推奨で決めた：共通のバンドルは本システムの 2 人、テナントのバンドルは管理者の再認証、ID の差分は outbox の出どころで署名する。サポートの戻しだけを例外にする） |
| DOC-045 | Netskope | [ADR-0007](../systems/netskope/docs/decisions/0007-tenant-isolation-in-shared-proxy.md)、[ADR-0060](../systems/netskope/docs/decisions/0060-tenant-context-capability-type.md)、[ADR-0055](../systems/netskope/docs/decisions/0055-explicit-proxy-authentication.md) | 明示のプロキシのテナントの決め方が、事務所の IP（ADR-0007・0060）とテナントごとの名前（ADR-0055）に分かれていた。統合でテナントごとの名前を正にし、名前のない入口は事務所の IP で、どちらもなければ止める形に揃えた | Dev | 解決（2026-12-23、推奨で決めた：プロキシの名前、事務所の IP、止める、の順で決める。どのテナントのものでもない名前は止める。ADR-0012 の `Proxy-Authorization` も消した） |
| DOC-046 | Netskope | [ADR-0005](../systems/netskope/docs/decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0029](../systems/netskope/docs/decisions/0029-leaf-certificate-cache-and-premint.md) | 葉の証明書の有効期間が「7 日」（ADR-0005）と「作成から 7 日と送り先の証明書の期限の早い方」（ADR-0029）に分かれていた。統合で ADR-0005 を ADR-0029 の読みに揃えた | Dev | 解決（2026-12-23、推奨で決めた：作った時刻 ＋ 7 日と、送り先の証明書の期限の早いほう） |
| DOC-047 | Netskope | [availability-and-failure-modes.md](../systems/netskope/docs/architecture/availability-and-failure-modes.md) の DT-FAIL-001 | 統合で、領域の文書にだけあった障害の行を F18〜F21 として足した。F19（マルウェアの検査のエンジンの片方の失敗で、残りの判定で決める）と F20（`policy-eval` の想定外の誤りで止める）の値は、領域の文書の記述から写したもので、表の期待する値として承認されていない | QA、Dev | 解決（2026-12-23、推奨で決めた：F20 は `block`。F19 は残りのエンジンの判定で決め、`security_first` の危ない形式だけ `block`） |
| DOC-048 | Netskope | [dlp.md](../systems/netskope/docs/architecture/dlp.md)、[availability-and-failure-modes.md](../systems/netskope/docs/architecture/availability-and-failure-modes.md) | `dlp_index_pending`（完全一致の索引がまだ PoP に届いていない）を、DLP の結果として扱うか、DT-FAIL-001 の行にするかが決まっていない | QA、Dev | 解決（2026-12-23、推奨で決めた：行は足さない。索引が全 PoP に届くまでそれを指すポリシーを公開できず、それでもなければ `dlp_inline.index_pending` として F07・F08 に当てる） |
| DOC-049 | Netskope | [capacity.md](../systems/netskope/docs/architecture/capacity.md) の 5.2 節、[tls-interception.md](../systems/netskope/docs/architecture/tls-interception.md)、[ADR-0029](../systems/netskope/docs/decisions/0029-leaf-certificate-cache-and-premint.md) | capacity は `pop-keyservice` への振り分けを名前のハッシュにする前提で HSM の必要量を出し、しない場合は最大で約 2 倍になるとする。tls-interception と ADR-0029 は振り分けの方式を書いていない | Dev | 解決（2026-12-23、推奨で決めた：ADR-0029 のハッシュの振り分けで確定した。行の説明と違い、ADR-0029 は初めからハッシュと決めていた） |
| DOC-050 | Netskope | [ADR-0028](../systems/netskope/docs/decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)、[ADR-0073](../systems/netskope/docs/decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md) | HSM 1 台の要件が、500 件/秒を受けられる（ADR-0028）と、500 件/秒を使用率 60% 以下で受ける（ADR-0073）に分かれている。`tls-mint-poc` の機種の選び方が変わる | Dev | 解決（2026-12-23、推奨で決めた：1 台で 500 件/秒を使用率 60% 以下で受ける。約 833 件/秒以上（ECDSA P-256）） |
| DOC-051 | Netskope | [quality.md](../systems/netskope/docs/quality.md) の 2.2.2 節 | 性質と決定表の ID の番号の桁が、領域ごとに 1 桁（DT-FAIL-1）と 3 桁（DT-URL-001）に分かれている。統合では付け直さず、一覧に両方を載せた | QA | 解決（2026-12-23、推奨で決めた：3 桁に揃える。App Store・Bitwarden・Browser Run・Coinbase・Kindle・Netskope の要件・性質・決定表の ID を付け替えた） |
| DOC-052 | Netskope | [ADR-0053](../systems/netskope/docs/decisions/0053-scim-intake-and-identity-delta.md)、[ADR-0017](../systems/netskope/docs/decisions/0017-device-posture-reporting-and-freshness.md)、[steering-and-client.md](../systems/netskope/docs/architecture/steering-and-client.md) の 4.6 節 | ADR-0053 は ID の差分の中身を「利用者の状態、組のビット集合、失効した端末の一覧だけ」とし、ADR-0017 は MDM と食い違った端末の状態の項目を「利用者と組の差分と同じ流れ」で配るとする。データモデルは `device_posture_overrides` を差分の 4 つ目の中身として置いた（[data-model.md](../systems/netskope/docs/architecture/data-model.md) の 10 節の G1） | Dev | 解決（2026-12-23、推奨で決めた：ID の差分の 4 つ目の中身として、端末の状態の上書き（`unknown` だけ）を認める） |
| DOC-053 | Netskope | [ADR-0062](../systems/netskope/docs/decisions/0062-pop-tenant-data-keys-dual-wrap.md)、[ADR-0049](../systems/netskope/docs/decisions/0049-edm-and-fingerprint-index.md)、[security.md](../systems/netskope/docs/architecture/security.md) の 8 節の行 8・9 | ADR-0062 は PoP が制御の面の KMS で開けられないので PoP の HSM で包み直すとするが、ADR-0049 の完全一致の鍵と、鍵の台帳の行 8（Cookie の鍵）・行 9（ログの HMAC の鍵）は「KMS で包んでバンドルで配る」とする。完全一致の鍵は台帳（ADR-0070 の正本）に行がない。データモデルは `tenant_keys`・`pop_wrapped_keys` に `key_kind` を持たせ、どの鍵も ADR-0062 の形で配れるようにした（[data-model.md](../systems/netskope/docs/architecture/data-model.md) の 10 節の G2） | Dev（セキュリティ） | 解決（2026-12-23、推奨で決めた：4 種類の鍵をすべて ADR-0062 の二重の包みで配り、検証が済むまで本番の鍵を作らない） |
| DOC-054 | VS Code | [ADR-0035](../systems/vscode/docs/decisions/0035-recovery-log-format-and-base.md)、[ADR-0008](../systems/vscode/docs/decisions/0008-durability-save-and-crash-recovery.md) | 「上限を超える編集の消失 0」（K5）と書くが、開いて最初に打ってから元の全文を写し終わるまで（推定 0.2〜2 秒）に、異常終了と外からの変更が重なると、全文を戻せない。変更の列は残る。例外と認めるか、写し終わるまで打鍵を記録の外で守る別の形を求めるか | QA | 解決（2026-12-23、推奨で決めた：アプリの異常終了・最初の写しの完了前・元のファイルの外からの変更の 3 つが重なる時だけ、「失わない」の例外とする） |
| DOC-055 | VS Code | [ADR-0029](../systems/vscode/docs/decisions/0029-tree-sitter-provenance-and-engine-boundary.md)、[ADR-0007](decisions/0007-no-reuse-of-original-implementation.md) | tree-sitter は、GitHub（Microsoft の傘下）の編集機のために始まった。著作権の表示は個人で、MIT。共通の ADR-0007 の「本家の実装」に当たらず、第三者の汎用の部品と認めるか。E8 の spec は、これが決まるまで始めない | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：tree-sitter を第三者の部品と認め、替えられる境界で包む。文法ごとのライセンスは法務の確認待ち（L4）で、それまで E8 の spec を始めない） |
| DOC-056 | VS Code | [ADR-0070](../systems/vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md)、[quality.md](../systems/vscode/docs/quality.md) 4 節 | 「異常終了が前の 1.5 倍で止める」は、S1 の台数では偶然でも止まり（10% の段階で約 19%）、本当に 1.5 倍でも約半分は見逃す。この形のまま人の確認で補うか、待つ期間を延ばすか、別の条件にするか | QA | 解決（2026-12-23、推奨で決めた：1.5 倍を超えたら止める条件を残し、100% の 7 日後に 1 回の検定を足す。確率は前のバージョンの件数のぶれを入れて計算し直した） |
| DOC-057 | VS Code | [ADR-0086](../systems/vscode/docs/decisions/0086-macos-and-windows-ci-environments.md)、[ADR-0010](../systems/vscode/docs/decisions/0010-agent-boundaries.md) | 東京の EC2 に Apple のチップの Mac がないので、比べるビルドと署名の Mac を署名用の部屋の実機にした。部屋の場所、入れる人、予備の置き方、署名の鍵を持つ装置が決まっていない | Ops | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：部屋の場所と入れる人（Ops）。仮の扱い：比べるビルドと署名の Mac は署名用の部屋の実機に置き、予備は別の場所に置く。部屋の場所と入れる人は Ops が決める。確認：Ops） |
| DOC-058 | App Store | [ADR-0002](../systems/app-store/docs/decisions/0002-stopping-apps-after-release.md)、[ADR-0005](../systems/app-store/docs/decisions/0005-app-build-version-metadata-model.md)、[ADR-0042](../systems/app-store/docs/decisions/0042-privileged-install-agent-and-verify-order.md) | A2 と公開の戻しは、すでに更新した端末を直さない（端末は小さい番号のビルドを入れない）。直すのは大きい番号のビルドか A4 だけ、という限りをこのまま受け入れるか、ストアが署名した狭い例外（番号を下げる許し）を端末との契約に足すか。統合では、例外を作らない形に揃えた | Dev（セキュリティ） | 解決（2026-12-23、推奨で決めた：更新した端末を前のビルドへ戻せない限りを受け入れ、緊急でも番号を下げる例外を作らない） |
| DOC-059 | App Store | [ADR-0002](../systems/app-store/docs/decisions/0002-stopping-apps-after-release.md) の DT-ENF-001、[automated-analysis.md](../systems/app-store/docs/architecture/automated-analysis.md) | A2・A3 の「A1 と同じ」に、自動の仮の措置が含まれるかが読み取れなかった。統合では、既知のマルウェアとの完全な一致のときだけ A1〜A3 を 24 時間まで自動で置けると書いた（起動は止めない）。この範囲でよいか | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：自動の仮の措置は、既知のマルウェアとの完全な一致だけ、A1〜A3、最長 24 時間とし、起動は止めない） |
| DOC-060 | App Store | [README.md](../systems/app-store/docs/architecture/README.md) の NFR-016、[ADR-0098](../systems/app-store/docs/decisions/0098-osaka-recovery-with-stop-path-first.md) | 購入の RPO 1 分を、`commerce` の設定では守らない（守ると、大阪とのネットワークの障害で購入が止まる）。目標とし、失った注文を提供者の一覧と端末の証明から戻す。この扱いを受け入れるか、購入が止まってもよいとして強制するか | Ops | 解決（2026-12-23、推奨で決めた：購入の RPO 1 分は設定で強制せず、目標とする。設定で守るのは台帳だけ） |
| DOC-061 | VS Code | [ADR-0080](../systems/vscode/docs/decisions/0080-service-sli-without-device-ids.md)、[ADR-0070](../systems/vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md)、[ADR-0084](../systems/vscode/docs/decisions/0084-aws-accounts-and-network.md) | 段階の配布の沈黙の計算と自動の停止には、`prod` の取得の数、`telemetry` の更新の結果、`signing-prod` の「割合を 0 にする」変更の 3 つが要る。しかし `telemetry` は `prod` と経路を持たない。どこで合わせ、だれが停止を頼むかが決まっていない | Dev | 解決（2026-12-23、推奨で決めた：段階の配布の判定を `watch` のアカウントに置き、3 つの入力を集める） |
| DOC-062 | VS Code | [extension-registry.md](../systems/vscode/docs/architecture/extension-registry.md) 4.9 節、[ADR-0080](../systems/vscode/docs/decisions/0080-service-sli-without-device-ids.md) | 導入の数は「同じネットワークからの繰り返しを 1 に数える」と書くが、CDN の記録に IP アドレスを書かないので、繰り返しを除けない。データモデルは ADR に合わせ、除かずに数えた。公開者による水増しをどう防ぐかが残る | Dev | 解決（2026-12-23、推奨で決めた：繰り返しを除かずに数え、「導入の数」でなく「取得の数」と呼ぶ） |
| DOC-063 | VS Code | [workspace-and-files.md](../systems/vscode/docs/architecture/workspace-and-files.md) 4.2 節、[workbench-and-settings.md](../systems/vscode/docs/architecture/workbench-and-settings.md) の DT-WB-003 | `workspace-host` の起動し直しの待ちが、前者は「DT-WB-003 の 0・1・4 秒」、DT-WB-003 は 0.5・1・2・4 秒で、正本は前者だと書く。互いを指していて値が違う | Dev | 解決（2026-12-23、推奨で決めた：`workspace-host` の起動し直しの待ちは DT-WB-003 を正本とし、0.5・1・2・4 秒に揃える） |
| DOC-064 | App Store | [ADR-0033](../systems/app-store/docs/decisions/0033-signing-evidence-and-daily-ledger.md)、[data-model.md](../systems/app-store/docs/architecture/data-model.md) の 10 節 | 署名の前に必ず `signing_ledger` へ書くとするが、署名してよい条件の表（DT-KEY-003）に、領収と権利の証明の行がない。最大 約 350 件/秒で、ほかの署名の 1,000 倍を超える。1 件ずつ書くか、まとめて書くか、記録の対象から外すか | Dev（セキュリティ） | 解決（2026-12-23、推奨で決めた：領収と権利の証明は `signing_ledger` に 1 件ずつ書かず、鍵を分けたまま、KMS の使用の回数と `commerce` の数を 1 時間ごとに比べる） |
| DOC-065 | App Store | [ADR-0099](../systems/app-store/docs/decisions/0099-data-classes-and-retention.md)、[data-model.md](../systems/app-store/docs/architecture/data-model.md) の 10 節 | すべての表に区分を求めるが、9 つの区分に、開発者の業務の設定（段階のリリース、提出の付随の表）や outbox に当たるものがない。区分を 1 つ足すか、近い区分を当てるか。データモデルでは近い区分を当てた | Dev（セキュリティ） | 解決（2026-12-23、推奨で決めた：区分 `business` を足して 10 にし、outbox は運ぶ中身のいちばん重い区分を引き継ぐ） |
| DOC-066 | App Store | [ADR-0033](../systems/app-store/docs/decisions/0033-signing-evidence-and-daily-ledger.md)、[ADR-0048](../systems/app-store/docs/decisions/0048-stop-reach-measurement.md)、[data-model.md](../systems/app-store/docs/architecture/data-model.md) の 9 節 | `signing-prod` の記録と名簿、停止の届いた数（`stop_reach`）を置く器（DB の種類）と、大阪での持ち方が決まっていない | Dev | 解決（2026-12-23、推奨で決めた：署名の記録と名簿は `signing-prod` の専用の Aurora PostgreSQL、`stop_reach` は専用の Valkey に置く） |
| DOC-067 | App Store | [README.md](../systems/app-store/docs/architecture/README.md) の 1.2・7 節、[data-model.md](../systems/app-store/docs/architecture/data-model.md) の 9 節 | 買い手と開発者のサインイン（パスキー、セッション、復旧）を設計する領域がなく、運用者の画面の API もコンテナの表にない。領域の文書を足すか、既存の領域に入れるか | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：領域の文書 accounts-and-sign-in.md と ADR-0102・0103 を足し、復旧した人に買った物はすぐ、お金・家族・公開は 72 時間（案）待って渡すことにした。運用者の画面は operator-console と名付けた） |
| DOC-068 | Browser Run | [ADR-0069](../systems/browser-run/docs/decisions/0069-operation-record-writing-and-gaps.md)、[ADR-0009](../systems/browser-run/docs/decisions/0009-recording-format-masking-retention.md) | 操作の記録は「いつも書く」が、S3 などの障害では書けない。5 分か 4 MiB で自動の書き込みを止める形に揃えたが、記録の障害で顧客の仕事が止まることを受け入れるかの確認が要る | Dev（テックリード）と Ops | 解決（2026-12-23、推奨で決めた：記録が 5 分か 4 MiB 書けなければ、自動の `write` と `secret_read` を止める。書き方が割れていた文書も揃えた） |
| DOC-069 | Browser Run | [ADR-0011](../systems/browser-run/docs/decisions/0011-crawler-identity-and-politeness.md)、[crawler.md](../systems/browser-run/docs/architecture/crawler.md) | 「IP で毎秒 10」に数える対象がなかった。クロールの新しい接続の、全テナントの合計と読んで揃えた。数える単位もオリジンからホストに変えた。この読みの承認が要る | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：IP ごとの毎秒 10 は、クロールの新しい接続の全テナントの合計。交換の間は一時的に超えうると書いた） |
| DOC-070 | Browser Run | [live-view-and-handoff.md](../systems/browser-run/docs/architecture/live-view-and-handoff.md) の 4.7 節 | 引き渡しの延長は 5 分を 10 回だが、期限を始めから 10 分より長くすると、上限の 60 分で 10 回に届かない。WCAG 2.2 の 2.2.1 を満たすか、例外に当たるか | QA | 解決（2026-12-23、推奨で決めた：借り手が指定できる引き渡しの始めの期限を 1〜10 分に絞り、WCAG 2.2.1 を満たすとは書かない） |
| DOC-071 | Browser Run | [cdp-gateway.md](../systems/browser-run/docs/architecture/cdp-gateway.md) の DT-CDP-001、[ADR-0035](../systems/browser-run/docs/decisions/0035-cdp-command-table-and-effects.md) | CDP の命令 682 個の分類は、設計の案である。許す側の行に誤りがないかの見直しが要る | セキュリティと Dev（テックリード） | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：682 個の分類の見直し（セキュリティ、Dev）。仮の扱い：危険が大きい 5 つの命令の組を狭い側に倒し、見直しの順番と人が見る範囲を書いた。682 の内訳の数は変わらない。確認：セキュリティ、Dev） |
| DOC-072 | Browser Run | [tenancy-and-access.md](../systems/browser-run/docs/architecture/tenancy-and-access.md) の 6 節、[data-model.md](../systems/browser-run/docs/architecture/data-model.md) の 10 節（G2・G3） | RLS の外に置く表の一覧に、ホスト、`users`、リリース、`outbox` などがなかった。`tenant_destination_hourly` は「テナントの ID を持たない」とあったが、持つ設計だった。一覧を直した。増やすにはセキュリティの承認が要る | セキュリティ | 解決（2026-12-23、推奨で決めた：抜けていた `price_book` を一覧に足し、役割の許可を最小にして、セキュリティの承認なしに表を増やさない） |
| DOC-073 | Browser Run | [ADR-0083](../systems/browser-run/docs/decisions/0083-row-retention-where-undecided.md) | 承認、印、処置、申し出の連絡先などの保持が、どこにも書かれていなかった。1 年・90 日・7 日の案を置いた。L5・L8・L9 の後に確定する | 法務と PM | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：法務（L5・L8・L9）の結論。仮の扱い：期間は案の値で持ち、本番では有効にしない。連絡先に「受け付けから 1 年（案）」の上限を足した。確認：法務、PM） |
| DOC-074 | Browser Run | [data-model.md](../systems/browser-run/docs/architecture/data-model.md) の 9 節 | 保全した写しを大阪にも置くかが、決まっていない | Ops と法務 | 解決（2026-12-23、推奨で決めた：保全の写しを大阪にも置き、両方を確かめてから元を消す。保全の範囲・置き場・期間は法務の確認待ち（L9）） |
| DOC-075 | Bitwarden | [recovery.md](../systems/bitwarden/docs/architecture/recovery.md) 4.6 節、[ADR-0006](../systems/bitwarden/docs/decisions/0006-recovery-without-operator-access.md)、[ADR-0036](../systems/bitwarden/docs/decisions/0036-organization-recovery-flow-and-key.md) | 抜けた人の仕事用を引き継ぐ手順がどこにもなかった。DT-REC-003 を足し、2 つの ADR に注記した。鍵を渡す新しい道なので、承認と外部のレビュー（CR-37）が要る | Dev（暗号の担当）、PM | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：外部のレビュー（CR-37）。仮の扱い：引き継ぎの実行を出さず、依頼を待たせ、保管庫は消さずに `held` のまま残す。引き継ぎを認めることは PM が決めた（PM-109）。確認：暗号の担当、外部のレビュー（CR-37）） |
| DOC-076 | Bitwarden | [ADR-0001](../systems/bitwarden/docs/decisions/0001-platform-and-stack.md)、[ADR-0010](../systems/bitwarden/docs/decisions/0010-unlocked-state-and-lock.md)、[ADR-0046](../systems/bitwarden/docs/decisions/0046-extension-key-holding-context.md) | 「鍵を JavaScript に出さない」と「`storage.session` に置く」が両立しない。背後のページが止まるブラウザだけの例外とし、承認（CR-40）まで使わないと注記した。例外を認めるか | Dev（暗号の担当） | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：暗号のレビュー（CR-40）。仮の扱い：`storage.session` の例外を使わず、鍵を持つ所が止まったら施錠する。確認：暗号の担当（CR-40）） |
| DOC-077 | Bitwarden | [ADR-0002](../systems/bitwarden/docs/decisions/0002-key-hierarchy-and-server-knowledge.md)、[ADR-0004](../systems/bitwarden/docs/decisions/0004-ciphertext-format-and-crypto-agility.md)、[ADR-0005](../systems/bitwarden/docs/decisions/0005-organization-sharing-and-key-verification.md) | 抜けた人からの守り、サーバーが知ること、nonce の理由、世代を上げる人が、後の ADR（0015、0021、0032）と違った。慎重なほうに直して注記した。この読みでよいか | Dev（暗号の担当） | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：暗号のレビュー（CR-02・03・13・33・36）。仮の扱い：注記の狭いほうの説明を正とし、ADR-0005 の「管理者の端末・名簿」の読み方を注記した。確認：暗号の担当（CR-02・03・13・33・36）） |
| DOC-078 | Bitwarden | [ADR-0008](../systems/bitwarden/docs/decisions/0008-autofill-and-passkey-origin.md)、[ADR-0011](../systems/bitwarden/docs/decisions/0011-breached-password-check.md)、[ADR-0041](../systems/bitwarden/docs/decisions/0041-equivalent-domains-by-owner.md)、[ADR-0072](../systems/bitwarden/docs/decisions/0072-external-destination-register.md) | BS の印、検査の結果の置き場所、同等のドメインの置き場所、Digital Asset Links の例外が、ほかの ADR（0044、0061、0063、0043）と違った。後の ADR にそろえて注記した。この読みでよいか | Dev | 解決（2026-12-23、推奨で決めた：今の注記の読みで確定した。外部への送信の扱いは法務の確認待ち（L2）） |
| DOC-079 | Bitwarden | [security.md](../systems/bitwarden/docs/architecture/security.md) 6 節、[ADR-0019](../systems/bitwarden/docs/decisions/0019-opaque-identifiers-and-keyservice-limits.md)、[login-keyservice.md](../systems/bitwarden/docs/architecture/data-model/login-keyservice.md) | `login-keyservice` がログインの途中の状態を封じる共有の鍵が、鍵の台帳（表 KEY）にない。置くと、KMS の復号の見張りの数（タスク × 鍵の数）も変わる | 暗号の担当、Ops | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：暗号のレビュー（CR-11）。仮の扱い：起動の時だけ開く鍵として台帳に足し、見張りの式を「タスクの数 × そのタスクが開く鍵の数」に揃えた。確認：暗号の担当（CR-11）、Ops） |
| DOC-080 | Bitwarden | [observability.md](../systems/bitwarden/docs/architecture/observability.md) 14 節、[security.md](../systems/bitwarden/docs/architecture/security.md) 6 節 | 記録の印（`account_ref`）の鍵の置き場所が、「`prod` の秘密の保管」と「`prod` の KMS」で違う。漏れた時の扱いが変わる | Ops、暗号の担当 | 解決（2026-12-23、推奨で決めた：値を `prod` の Secrets Manager に置き、`prod` の KMS で封をする。読めるのは記録の部品と印を求める道具だけ） |
| DOC-081 | Bitwarden | [regulatory-compliance-japan.md](../systems/bitwarden/docs/architecture/regulatory-compliance-japan.md) 12 節、[security.md](../systems/bitwarden/docs/architecture/security.md) 14 節 | `authority_requests`・`privileged_access_grants`・`vulnerability_reports` を「別の DB・別の台帳」とだけ書き、どのアカウントに置くかがない。`prod` に置かないことだけ決めた | Ops、法務 | 解決（2026-12-23、推奨で決めた：3 つとも `security` のアカウントに、表・役割・鍵を分けて置き、変更を `log-archive` に写す。`authority_requests` を見てよい人と保持は法務の確認待ち（L4）） |
| DOC-082 | Bitwarden | [ADR-0064](../systems/bitwarden/docs/decisions/0064-audit-event-shape-and-delivery-ranges.md)、[data-model.md](../systems/bitwarden/docs/architecture/data-model.md) 8・9 節 | 監査のセグメントを組織ごとに 1 分で切ると、1 つに平均 2〜3 件しか入らず、最大で 1 日約 60 万個になる。間隔を延ばすかを決める | Dev、Ops | 解決（2026-12-23、推奨で決めた：5 分ごとにし、1,000 件で早く閉じる。DB の見込みは約 150 GB から約 140 GB になる） |
| DOC-083 | Kindle | [README.md](../systems/kindle/docs/architecture/README.md) の 6・7 節、[security.md](../systems/kindle/docs/architecture/security.md) の 10 節 | 読者のサインインとアカウントの回復（回復した人に、どの端末・買った本・メモを渡すか）を設計する領域がない。推奨は、[Auth0 の題材](../systems/auth0/docs/architecture/README.md)を土台にし、違いだけを書く短い領域の文書を足すこと。App Store の同じ問い（DOC-067）と一緒に決める | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：領域の文書 reader-accounts.md と ADR-0082・0083 を足し、回復した人に買った本はすぐ、メモとお金は 72 時間（案）待って渡すことにした） |
| DOC-084 | UNIX 系 OS | [on-disk-filesystem.md](../systems/unix-like/docs/architecture/data-model/on-disk-filesystem.md) 3.2 節、[journal.md](../systems/unix-like/docs/architecture/data-model/journal.md) の `DeferredFree`、[filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) 7.2 節 | 解放の取り置きの書き方が 2 通りある。on-disk-filesystem.md は「ビットは手順 6 の後まで 0 に戻さない」、journal.md は「空きの表は確定した取引の内容のまま」とする。前者だと、手順 6 の後、次の確定の前に電源が切れたとき、空いた inode のビットが 1 のまま残り、軽い検査に落ちて読み出し専用になる。推奨：ディスクのビットは解放した取引の中で 0 にし、使い回しの禁止はメモリの `DeferredFree` だけで守る | Dev | 解決（2026-12-23、推奨で決めた：ディスクのビットは解放した取引の中で 0 にし、使い回しの禁止はメモリの `DeferredFree` だけで守る） |
| DOC-085 | UNIX 系 OS | [ADR-0072](../systems/unix-like/docs/decisions/0072-orphan-list-and-chunked-truncation.md)、[filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) 7.2 節 | 切り詰めは 1 つの取引で 256 ブロックを解放するが、1 つの操作の予約は 32 ブロック。4 GiB のイメージで解放が散らばった最悪では、空きの表 32 ＋ inode 1 ＋ 間接 3 ＋ スーパーブロック 1 ＝ 37 ブロックを変え、予約を超える。推奨：変えたメタデータが予約に近づいたら、256 ブロックの前でも取引を区切る | Dev | 解決（2026-12-23、推奨で決めた：次の解放で予約の 32 ブロックを超えうるなら、256 ブロックの前でも取引を区切る） |
| DOC-086 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) 7.4 節（DT-FS-001 の 11 行目）、[ADR-0083](../systems/unix-like/docs/decisions/0083-virtio-blk-flush-and-request-ordering.md) | 読み出し専用で上げる装置（フラッシュなし、読み出し専用の印）に、確定のブロックが有効なまま残っていたときの上げ方がない。再生は書き込みなので行えず、そのまま上げると半端な中身が見えうる。選択肢：上げない、メモリの上だけで再生して見せる | Dev | 解決（2026-12-23、推奨で決めた：上げない。DT-FS-001 に 12 行目を足した） |
| DOC-087 | Coinbase | [ledger-and-balances.md](../systems/coinbase/docs/architecture/data-model/ledger-and-balances.md) 2.3 節・2.7 節 | 注文の冪等キーを 13 か月で消した後の送り直しを、何で弾くかが決まっていない。`holds` の一意が候補だが、`closed` の行も 13 か月で S3 へ移すので、同じ頃に消える。確かめるまでキーを消し始めないと書いた。推奨：`orders` の状態で弾けるかを試験で確かめる | Dev | 解決（2026-12-23、推奨で決めた：`orders` の状態で弾く。キーを消すのは拘束が `closed` になってから 13 か月の後で、試験に通るまで消し始めない） |
| DOC-088 | VS Code | [ADR-0070](../systems/vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md) | 異常終了を「同じ OS・CPU の端末と比べる」と書くが、300 台の条件を OS・CPU ごとに当てるかが決まっていない。S1 の 10% の段階は 390 台なので、分けると判定できない組が出る。分けて何度も判定すると、誤って止まる確率も表の値より上がる | QA | 解決（2026-12-23、推奨で決めた：判定は全体で 1 回。前の側を、新しい側の OS・CPU の割合に重みづけする。組ごとの数は人が見るだけ） |
| DOC-089 | VS Code | [workbench-and-settings.md](../systems/vscode/docs/architecture/workbench-and-settings.md) の DT-WB-003 | `syntax-host` の起動し直しの待ちは 0・1・4 秒の 3 つだけで、その次に落ちた時に `Stopped` にするのか、4 秒で続けるのかが書かれていない（`workspace-host` は 5 回目で `Stopped`） | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：4 秒の待ちで続け、10 分に 5 回目で `Stopped`） |
| DOC-090 | VS Code | [ADR-0035](../systems/vscode/docs/decisions/0035-recovery-log-format-and-base.md) の PROP-DUR-002 | 「失わない」の例外はアプリの異常終了だけだが、最初の写しの完了前の電源断と、元のファイルの外からの変更が重なっても、同じように全文を戻せない。電源断を例外に含めるか、別の守りを置くか | QA | 解決（2026-12-23、推奨で決めた：例外に電源断を含める。`base_ready` は `base` を流し終えてから書く） |
| DOC-091 | App Store | [ADR-0002](../systems/app-store/docs/decisions/0002-stopping-apps-after-release.md) の DT-ENF-001、[enforcement.md](../systems/app-store/docs/architecture/enforcement.md) 4.2 節 | 自動の仮の措置は A1〜A3 と決まったが、機械が 3 つのどれを選ぶか（既知のマルウェアに一致したら、いつも A3 か）の規則がない | Dev（セキュリティ） | 解決（2026-12-23、推奨で決めた：一致しない前のビルドがあれば A1 と A2、なければ A3） |
| DOC-092 | App Store | [ADR-0098](../systems/app-store/docs/decisions/0098-osaka-recovery-with-stop-path-first.md)、[signing.md](../systems/app-store/docs/architecture/data-model/signing.md) | 大阪へ切り替えた時、`signing_ledger` の最後の行は写しの遅れで失われうる。次の `signing_seq` をいくつ飛ばすか、失った行の番号と前の行のハッシュの鎖をどうつなぐかが決まっていない。飛ばさなければ、配った目録が指す番号を使い直す | Dev（テックリード） | 解決（2026-12-23、推奨で決めた：分かる最大の番号から 10,000 を飛ばし、最初の行に範囲と前の行のハッシュを書く） |
| DOC-093 | Bitwarden | [recovery.md](../systems/bitwarden/docs/architecture/recovery.md) 4.4 節・4.5 節、[organizations-and-sharing.md](../systems/bitwarden/docs/architecture/organizations-and-sharing.md) 4.3 節（DT-SHARE-001 の行 9・11） | DOC-075 と同じ署名の問題が、引き継ぎの外にもある。忘れたメンバーの仕事用の包み直しと、`manage` の人がいなくなった共有のコレクションの受け渡しは、回復の管理者が行うと書いてある。しかし端末は、`manage` を持たない人の署名した包みと権限の表を拒む。このままでは、組織の回復も終わらない | 暗号の担当（CR-37 と一緒に） | 待ち（2026-12-23、設計はこの仮の扱いで進めると決めた。残り：外部のレビュー（CR-37）。仮の扱い：署名の案を 3 つの場合に分けて書いた（DT-REC-004）。権限のある人が残る時だけ進め、ほかの 2 つは実行を出さない。確認：暗号の担当、外部のレビュー（CR-37）） |
| DOC-094 | Browser Run | [cdp-gateway.md](../systems/browser-run/docs/architecture/cdp-gateway.md) 4.3.1 節・4.4 節 | 仮の扱いで、`Fetch.continueRequest` と `Network.setExtraHTTPHeaders` の `User-Agent`・`Sec-CH-UA*` を断る。要求の見出しを全部写して送り直すクライアントの書き方では、値を変えていなくても断られる恐れがある（未検証）。断るか、今の値と同じなら通すか、中継が値を戻すかが決まっていない | Dev、セキュリティ | 解決（2026-12-23、推奨で決めた：今の値と同じなら通し、違えば断り、抜けていれば今の値を足す） |
| DOC-095 | Netskope | [ADR-0037](../systems/netskope/docs/decisions/0037-policy-version-lifecycle-and-staged-rollout.md) の状態の表の 8、[ADR-0034](../systems/netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)、[policy-and-bundles.md](../systems/netskope/docs/architecture/data-model/policy-and-bundles.md) の `basis` | 影の評価は 7 日で自動で終わり、影の表を外したバンドルに署名するとあるが、自動なので管理者の再認証がなく、署名の根拠のどれにも当たらない。案：影の表に期限を入れ、PoP が期限で外す | Dev | 解決（2026-12-23、推奨で決めた：影の表に最長 7 日の期限を入れて署名し、PoP が期限で外す） |
| DOC-096 | Netskope | [ADR-0049](../systems/netskope/docs/decisions/0049-edm-and-fingerprint-index.md)、[ADR-0034](../systems/netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)、[data-model.md](../systems/netskope/docs/architecture/data-model.md) のバンドルの表 | DLP の索引のバンドルは「ポリシーのバンドルと同じ署名」とあるが、境界は元の値を持たないので「翻訳し直して一致」を確かめられない。案：上げた管理者の再認証に索引のハッシュを結び、形・テナント・大きさを確かめる | Dev、セキュリティ | 解決（2026-12-23、推奨で決めた：上げた管理者の再認証に索引のハッシュを結び、形・テナント・大きさ・鍵の世代を確かめる。中身の正しさは確かめられないと書いた） |
| DOC-097 | Netskope | [ADR-0055](../systems/netskope/docs/decisions/0055-explicit-proxy-authentication.md)、[ADR-0035](../systems/netskope/docs/decisions/0035-unknown-values-and-unknown-user-rules.md)、[ADR-0022](../systems/netskope/docs/decisions/0022-transit-peering-and-ddos-defense.md)、[ADR-0069](../systems/netskope/docs/decisions/0069-proxy-egress-deny-and-abuse-prevention.md) | 明示のプロキシの復号しない通信は「不明の利用者」として判定し、`balanced` では許して記録する。テナントのプロキシの名前を知る外の人が、本システムの IP から出られる恐れがある。ADR-0022 の「認証の前は IdP への転送だけ」とも合わない。案：事務所の IP の外では、利用者が決まらない通信を止める | セキュリティ、Dev | 解決（2026-12-23、推奨で決めた：登録した事務所の IP の外では、利用者が決まらない通信を止める。認証のページと IdP だけは通す（DT-ID-003）） |
| DOC-098 | Netskope | [tls-interception.md](../systems/netskope/docs/architecture/tls-interception.md) の 4.5 節と PROP-TLS-002、[ADR-0005](../systems/netskope/docs/decisions/0005-tls-interception-and-tenant-ca.md) | 検証に失敗した送り先の葉は作らないとしつつ、止めた画面のためには接続の名前の葉を作る。その葉と、「それでも進む」で作る葉の期限が決まっていない。期限切れの送り先では、早いほうを取ると葉も期限切れになる。案：止めた画面の葉を例外とし、期限は 1 時間（案） | Dev、セキュリティ | 解決（2026-12-23、推奨で決めた：止めた画面と「それでも進む」の葉は、通常のキャッシュと分け、期限 1 時間、名前は接続の名前だけ） |
| DOC-099 | Netskope | [ADR-0029](../systems/netskope/docs/decisions/0029-leaf-certificate-cache-and-premint.md) の 2 段目のキャッシュ | 葉を期限の 1 日前に作り直すとあるが、送り先の証明書の残りが 1 日を切ると、作った葉がすぐ作り直しの対象になり、HSM の署名が増え続ける。案：送り先の証明書が新しくなるまで作り直さない | Dev | 解決（2026-12-23、推奨で決めた：作り直すと期限が延びる時だけ作り直す） |
| DOC-100 | Netskope | [ADR-0017](../systems/netskope/docs/decisions/0017-device-posture-reporting-and-freshness.md)、[ADR-0053](../systems/netskope/docs/decisions/0053-scim-intake-and-identity-delta.md) | MDM の API が空や古い一覧を返すと、全端末の項目が `unknown` になり、会社の端末の条件の規則が一度に当たらなくなる。多数の無効化の保留に当たる守りがない。案：同じ形の保留を足す | QA、Dev | 解決（2026-12-23、推奨で決めた：空や急に減った一覧は取得の失敗とみなす。20% か 500 台を超える食い違いは保留する（DT-ID-004）） |
| DOC-101 | Netskope | [ADR-0037](../systems/netskope/docs/decisions/0037-policy-version-lifecycle-and-staged-rollout.md) の状態の表の 15、[ADR-0049](../systems/netskope/docs/decisions/0049-edm-and-fingerprint-index.md) | 索引のバンドルを消さないのは、指すポリシーが `active` の間だけである。戻す先のバージョンの索引が消えていると、配り直すまで戻せず、作り直しにテナントの元の表が要ることもある。戻す先の索引をいつまで残すかが決まっていない | Dev、Ops | 解決（2026-12-23、推奨で決めた：PoP に `active` と 1 つ前の分、S3 に 30 日残す。それより古いものへ戻すには索引を作り直す） |
| DOC-102 | Kindle | [infrastructure-and-capacity.md](../systems/kindle/docs/architecture/infrastructure-and-capacity.md) の 4.2 節と費用の表 | `account-service` の 3 台を足して合計は 36 台だが、費用の表は 33 台のまま。月 約 140 USD（想定）を足し、合計と 1 人あたりの費用を計算し直す | Ops | 解決（2026-12-23、推奨で決めた：月 約 110 USD を足した。合計 約 2.37 万 USD、1 人あたり 約 0.047 USD） |
| DOC-103 | App Store | [ADR-0015](../systems/app-store/docs/decisions/0015-organisation-roles-and-sensitive-operations.md) と [accounts-and-sign-in.md](../systems/app-store/docs/architecture/accounts-and-sign-in.md) の DT-ACC-006 | ADR-0015 は「復旧の後は 72 時間、公開と口座の変更を止める」とだけ書き、だれの復旧かを決めていない。領域の文書は、組織の全体を止めるのは `owner` の復旧だけとし、ほかの人は本人の操作だけを止めた。この読み方でよいか | Dev | 解決（2026-12-23、推奨で決めた：領域の文書の読み方のとおり。組織の全体を止めるのは `owner` の復旧だけ） |
| DOC-104 | CrowdStrike | [content-and-sensor-rollout.md](../systems/crowdstrike/docs/architecture/content-and-sensor-rollout.md) の 4.8 節、[ADR-0004](../systems/crowdstrike/docs/decisions/0004-ring-rollout-with-positive-health.md) | ADR-0004 の緊急の道は業務時間の外も待ちを数え、R4 は 30 分で次へ進む。領域の文書は、R4 が席の半分の結果を待つので、夜は朝まで止まることが多いとする。案：朝まで待つことを受け入れ、起きている端末は輪が開いた順に守る。待たない案は、少ない結果で進むことになる | Ops | 解決（2026-12-23、案で決めた） |
| DOC-105 | CrowdStrike | [response-and-isolation.md](../systems/crowdstrike/docs/architecture/response-and-isolation.md) の 5.2 節、[ADR-0047](../systems/crowdstrike/docs/decisions/0047-isolation-as-desired-state-with-generation.md)、[ADR-0051](../systems/crowdstrike/docs/decisions/0051-approval-request-shows-what-is-signed.md) | 隔離の承認の期限は、境界が決め、承認のハッシュに入るとある。一方で「承認から 72 時間」なので、依頼の時には時刻が決まらず、ハッシュに入れられない。案：ハッシュには長さ（72 時間）を入れ、時刻は最後の承認の後に境界が決める | Dev、セキュリティ | 解決（2026-12-23、案で決めた） |
| DOC-106 | CrowdStrike | [infrastructure.md](../systems/crowdstrike/docs/architecture/infrastructure.md) の 5.2 節、[ADR-0003](../systems/crowdstrike/docs/decisions/0003-detection-content-as-typed-data.md)、[ADR-0029](../systems/crowdstrike/docs/decisions/0029-scoped-and-expiring-exclusions.md) | ADR は、全テナントに配る `exclusion` のバンドルと、テナントの除外を分けている。連番の表には `hash`・`behavior` とテナントごとの除外しかなく、全テナントの `exclusion` の数え方がない。案：種類ごとの行に `exclusion` を足す | Dev | 解決（2026-12-23、案で決めた） |
| DOC-107 | CrowdStrike | [identity-and-device-enrollment.md](../systems/crowdstrike/docs/architecture/identity-and-device-enrollment.md) の DT-ID-001、[ADR-0045](../systems/crowdstrike/docs/decisions/0045-response-decision-table-and-approval-counting.md) | 端末の組を変えられる役割がない。自動の隔離を有効にするには 2 人の承認が要るが、有効な組へ端末を移せば、承認なしにその端末で有効になる。案：有効な組への移動にも 2 人の承認を求める | セキュリティ、PM | 解決（2026-12-23、案で決めた。除外と `strict` の違う組への移動にも広げた） |
| DOC-108 | CrowdStrike | [regulatory-and-privacy-japan.md](../systems/crowdstrike/docs/architecture/regulatory-and-privacy-japan.md) の 7 節、[observability.md](../systems/crowdstrike/docs/architecture/observability.md) の 5 節 | 事故の証拠に「いつ止まり、いつ戻ったか」の心拍を挙げ、3 年残すとあるが、端末ごとの心拍の履歴を持つ設計がない。持てば、社員の勤務の様子を示しうる。案：履歴を持たず、輪の席の結果と復旧の履歴で出せる範囲にする | 法務（L1・L9）、Ops | 待ち（仮の扱い：履歴を持たない。確認：法務（L1・L9）、Ops） |
| DOC-109 | CrowdStrike | [regulatory-and-privacy-japan.md](../systems/crowdstrike/docs/architecture/regulatory-and-privacy-japan.md) の 6 節、[ADR-0064](../systems/crowdstrike/docs/decisions/0064-legal-request-case-and-scoped-hold.md)、[ADR-0039](../systems/crowdstrike/docs/decisions/0039-event-storage-search-and-evidence.md) | 範囲の外の記録はいつもの期間で消えるとあるが、1 つのファイルに多くの端末の記録が入る。ファイルに保全の印を付けると、範囲の外の社員の記録も残る。案：範囲の行だけを別の場所に写し、元のファイルは期限どおりに消す。写しを証拠として認めるかは法務が決める | 法務（L8）、Dev | 待ち（仮の扱い：範囲の行だけを写す。確認：法務（L8）、Dev） |
| DOC-110 | CrowdStrike | [ADR-0054](../systems/crowdstrike/docs/decisions/0054-fixed-roles-and-signer-bound-passkeys.md)、[identity-and-device-enrollment.md](../systems/crowdstrike/docs/architecture/identity-and-device-enrollment.md) の DT-ID-001、[ADR-0045](../systems/crowdstrike/docs/decisions/0045-response-decision-table-and-approval-counting.md) | `protection_admin` も除外、自動の隔離、重要な端末の変更を承認し、境界が応答を確かめる。ADR-0054 は、承認の鍵を持つ人を `responder` と `tenant_owner` で数えていて、`protection_admin` が鍵を持つかを書いていない。案：同じ登録の手順と 24 時間の待ちで、鍵を持たせる | セキュリティ | 解決（2026-12-23、案で決めた） |
| DOC-111 | CrowdStrike | [capacity.md](../systems/crowdstrike/docs/architecture/capacity.md) の 5 節、[observability.md](../systems/crowdstrike/docs/architecture/observability.md) の 5 節 | Aurora の書き込みは、確定（毎秒 約 4 回）と検知だけを数えている。`device_health` の心拍（6 万台が 5 分ごとで毎秒 約 200 件）と、端末の 1 時間ごとの申告（均して毎秒 約 33 件）が入っていない。案：行に足し、負荷の試験で測る | Ops | 解決（2026-12-23、案で決めた） |
| DOC-112 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 3.1 節・8 節・14 節、[ADR-0013](../systems/slack/docs/decisions/0013-gateway-scaling-and-presence.md) の Consequences、[capacity.md](../systems/slack/docs/architecture/capacity.md) の 2.1 節 | `hello` で返すチャンネルごとの最後の番号（`last_seq`）を、`realtime.md` と ADR-0013 は reader から、`capacity.md` は writer から読むとしている。reader が遅れている間につなぎ直すと、`ready` が古い番号を返し、端末は最新とみなして差分を取りに行かない。「その後のイベントで追いつく」のは、次のイベントが来たときだけである（[小さなモデル](../systems/slack/lab/model.js)で全部の順番を試して確かめた）。案：reader のままにし、DOC-113 の案で直す | Dev | 解決（2026-12-23、案で決めた。reader のままにし、`capacity.md` を揃えた。古い番号は DOC-113 の照合で直る） |
| DOC-113 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 1 節・4 節・6 節・11.3 節、[client.md](../systems/slack/docs/architecture/client.md) の 3.5 節 | Relay は Valkey への配信を 1 回だけ再試行して諦め、`resync` も送らない（4 節は「7 節・11 節」で送るとするが、11 節に書かれていない）。その 1 件がチャンネルの最後だと、つながり続けている端末は、次のイベントか、つなぎ直しか、画面の開き直しまで気づけない。6 節の「ベストエフォートにしても正しさが保たれる」と、[資料](../systems/slack/docs/primer/index.html#gap)の「配信の経路に再送の仕組みは要らない」は、このとき成り立たない（同じモデルで確かめた）。案：つながっている間も、ときどき手元の番号を reader の値と比べ、足りなければ差分を取る。モデルでは、これだけで DOC-112 も含めて全部の順番で直る。未読の要約（`GET unreads`）を 60 秒ごとに使うと、S1 で毎秒 約 830 件の読み取りが増える（5 万接続 ÷ 60 秒） | Dev | 解決（2026-12-23、案で決めた。つながっている間も 60 秒ごとに未読の要約と比べ、足りなければ差分を取る。資料の文も直した） |
| DOC-114 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 3.1 節、[rate-limiting.md](../systems/stripe/docs/architecture/rate-limiting.md) の 3.3 節 | `rate-limiting.md` は「コネクタを呼ぶ前に状態を「処理中」にしてコミットする」と書くが、`payments.md` の遷移の表にその遷移がない。表のとおりだと、オーソリの送信中も `requires_confirmation` のままなので、加盟店の取り消しを受け付けて `canceled` にする。その後に承認が届いても `canceled` は変わらず、オーソリを取り消す規則もない。カードの枠が残り、加盟店には取り消し済みと伝わる。障害がなくても起きる（[小さなモデル](../systems/stripe/lab/model.js)で全部の順番を試して確かめた）。案：試行を `sent` にするのと同じトランザクションで、PaymentIntent を `processing` にする行を表に足す | Dev | 解決（2026-12-23、案で決めた。まだ送っていない試行は、取り消しと更新で終わらせる。送る直前に行を取り直して確かめる） |
| DOC-115 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 6 節・7.4 節、[delivery.md](../systems/stripe/docs/architecture/delivery.md) の 4.2 節、[data-model/payments.md](../systems/stripe/docs/architecture/data-model/payments.md) | `delivery.md` などは「途中で止まった試行は、結果不明として照会で片付く」と書くが、応答を待つプロセスが止まった `sent`・`pending_send` を `unknown` にする処理がどこにもない（回復のジョブの索引は `unknown` だけ）。3DS の後なら、放棄のジョブが 1 時間後に失敗にして、顧客が払い直せる。先のオーソリが通っていれば二重になる（同じモデルで確かめた）。案：送信から 60 秒たっても結果のない試行を、`sweeper` が `unknown` にして照会に回す。DOC-114 と両方を直すと、モデルの全部の順番で壊れなくなる。片方だけでは足りない | Dev | 解決（2026-12-23、案で決めた。送る前に止まった試行（`pending_send`）も拾う。計画外のリージョンの切り替えの後は、送ったかもしれないとみなす） |
| DOC-116 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 5.1 節・8 節、[capacity.md](../systems/stripe/docs/architecture/capacity.md) の 3.5 節、[runbooks/README.md](../systems/stripe/docs/runbooks/README.md) | `automatic_async` は、キャプチャの前に `succeeded` を返す。`payments.md` は「キューに溜めて回復を待つ」「期限の 24 時間前になっても成功しなければ SEV2」と書くが、キューは 5 回の失敗で DLQ に移す設定で、DLQ から戻す手順も、この SEV2 のアラートもない。接続先の障害が数分続くと、`succeeded` のまま請求されない支払いが残る。案：`succeeded` で `authorized` のままの試行を `sweeper` が同じ冪等キーで積み直し、1 時間残ったら呼び出す | Dev・Ops | 解決（2026-12-23、案で決めた。オーソリの取り消しと返金も、同じように積み直す） |
| DOC-117 | Stripe | [disputes.md](../systems/stripe/docs/architecture/disputes.md) の 5.3 節、[payments.md](../systems/stripe/docs/architecture/payments.md) の 7.5 節・10 節 | `disputes.md` は、返金が `pending` のまま Dispute が来たら、返金を `failed` にして加盟店の残高に戻す。`pending` には、コネクタへ送った後の `sent`・`unknown` も入る。送った返金が受理されていると、顧客は返金とチャージバックの両方を受け取り、`failed` から戻る遷移もない。案：対象をまだ送っていない返金に限り、送った返金は照会で確定させ、受理されていたら反証に添える | Dev | 解決（2026-12-23、案で決めた。送る直前にも、進行中の Dispute がないかを確かめる） |
| DOC-118 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 6 節・7.2 節、[ADR-0030](../systems/stripe/docs/decisions/0030-payments-disaster-recovery.md)、[infrastructure.md](../systems/stripe/docs/architecture/infrastructure.md) の 5.4 節 | コネクタの参照番号の決め方が 3 通りある：Charge の ID から（`payments.md`）、PaymentIntent の ID と試行の番号から（ADR-0030）、冪等キーから（ADR-0030、`infrastructure.md`）。`authentication_required` の後に「同じ試行の中で再びオーソリする」と、どの決め方でも 1 回目と同じ番号になり、接続先が重複として断る。案：再びオーソリするときは新しい試行（Charge）を作り、3DS の結果を引き継ぐ。参照番号の決め方は ADR-0030 に揃える | Dev | 解決（2026-12-23、案で決めた。`charges` に試行の番号（`attempt_no`）を足した。ADR-0030 の中に残る食い違いは DOC-133） |
| DOC-119 | Stripe | [payment-methods.md](../systems/stripe/docs/architecture/payment-methods.md) の 5.2 節 | コンビニの期限切れの猶予は既定 1 時間だが、同じ節は、速報が入金の 90〜150 分後か翌営業日に届く例を挙げている。期限の間際に店頭で払った顧客の注文が失敗になり、入金は返金に回る。案：猶予を、収納代行ごとの速報の最大の遅れに余裕を足した値にし、選定の条件（[intent.md](../systems/stripe/docs/intent.md)）に「速報の最大の遅れ」を足す | PM・Dev | 解決（2026-12-23、案で決めた。猶予は、速報の最大の遅れに 1 時間を足す。値は収納代行を選ぶときに決める） |
| DOC-120 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 7.5 節、[data-model/stores.md](../systems/stripe/docs/architecture/data-model/stores.md)、[data-model/payments.md](../systems/stripe/docs/architecture/data-model/payments.md) | 結果不明の返金は「`pending` のまま照会で確定させる」とあるが、照会のメッセージ（`unknown_outcome.inquire`）は `charge_id` しか持たず、`refunds` に `unknown` を拾う索引もない。案：メッセージに対象の種類と ID を持たせ、索引を足す | Dev | 解決（2026-12-23、案で決めた） |
| DOC-121 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 7.4 節 | 照会で見つからず、続けて送った取り消しにも「該当する取引がない」と返った場合が、手順にない。`processing` のまま残る。案：照会の整合性の時間を過ぎていれば、取り消しが受理されたのと同じに扱う（接続先の仕様で確かめる） | Dev | 解決（2026-12-23、案で決めた。後から処理されないかは、接続先を選ぶときに仕様で確かめる） |
| DOC-122 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 7.4 節、[payouts-and-reconciliation.md](../systems/stripe/docs/architecture/payouts-and-reconciliation.md) の 5.3 節 | こちらに記録のない売上が精算ファイルで見つかったとき、`payments.md` は自動で取り消し・返金して SEV2、`payouts-and-reconciliation.md` は人が調べるブレイクとしている。案：人が調べるほうに揃える。取り込み損ねた正しい売上を返金してしまわないため | Dev・Ops | 解決（2026-12-23、案で決めた） |
| DOC-123 | Stripe | [api.md](../systems/stripe/docs/architecture/api.md) の 7.3 節、[data-model/audit-and-operations.md](../systems/stripe/docs/architecture/data-model/audit-and-operations.md) | 途中で止まった要求を同じ冪等キーで再送すると「行を取り直して回復する」が、前に作ったオブジェクトを見つける `resource_id` をいつ書くかが決まっていない。作成と確定を 1 回で送る要求では、2 つ目の PaymentIntent を作りうる。案：オブジェクトの作成と同じトランザクションで `resource_id` を書く | Dev | 解決（2026-12-23、案で決めた。再送は、その続きから進める） |
| DOC-124 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 5.1 節・14 節、[ADR-0013](../systems/slack/docs/decisions/0013-gateway-scaling-and-presence.md)、[identity-and-access.md](../systems/slack/docs/architecture/identity-and-access.md) の 7 節、[security.md](../systems/slack/docs/architecture/security.md) の 3.4 節 | チャンネルから外したイベント（`channel.member_left`）が配信の途中で落ちると、Gateway の購読の表からその人が外れない。`identity-and-access.md` は「publish は失われうる」として 15 分おきに再検証するが、対象はセッションとメンバーだけで、チャンネルの参加を含まない。非公開のチャンネルから外した人に、接続の寿命（最長 約 25 時間）まで新しい投稿が届きうる。逆に `channel.joined` が落ちると、新しい DM がすぐに届かない。案：再検証で読めるチャンネルの一覧（writer から読む）も返し、Gateway が表を差し替える。Valkey の購読を張り直した後にも 1 回行う | Dev・セキュリティ | 解決（2026-12-23、案で決めた。返事を待つ間に参加・退出のイベントが届いたら、聞き直す） |
| DOC-125 | Slack | [client.md](../systems/slack/docs/architecture/client.md) の 3.3 節、[260926-post-and-list-messages](../systems/slack/docs/changes/260926-post-and-list-messages/spec.md) | 履歴の応答（`{ messages, has_more }`）が、どの番号の時点のものかを持たない。前のページを読み込んでいる間に、そのページの投稿が消されると、端末は窓の外のイベントとして番号だけを進め、後から届いた消す前の本文を窓に足す。障害がなくても、消した投稿が残る。案：履歴の API が `min_seq` を受け、応答に時点の `last_seq` を返す。端末は、要求の間に届いたイベントを、足した行にも当てる | Dev | 解決（2026-12-23、案で決めた。時点の番号は行ごとに持つ（`as_of_seq`）。承認済みの spec は変えず、E4 の変更で直す） |
| DOC-126 | Slack | [read-state-and-notifications.md](../systems/slack/docs/architecture/read-state-and-notifications.md) の 2 節・3 節、[messaging.md](../systems/slack/docs/architecture/messaging.md) の「編集」「返信数」、[data-model/conversations.md](../systems/slack/docs/architecture/data-model/conversations.md) の `mentions` | 編集で足したメンションは「バッジは増やす」とあるが、`mentions` の `seq` は元の投稿の番号で、数え方は「`last_read_seq` より大きい `seq`」なので、既読の位置より前の投稿では数に入らない。つながっている端末と、要約を取り直した端末で数が違う。スレッドでも、最後の返信を消したときに `last_reply_seq` を戻す記述がなく、未読が消えない。案：編集で増えた行には編集のイベントの `seq` を入れる。返信を消したら残りの最大の `seq` に直し、`message.deleted` でも送る | Dev | 解決（2026-12-23、案で決めた。`mentions` は差分だけを直す。`@channel` などは投稿の時にだけ決める） |
| DOC-127 | Slack | [client.md](../systems/slack/docs/architecture/client.md) の 3.5 節、[realtime.md](../systems/slack/docs/architecture/realtime.md) の 4 節・6 節、[ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md) | 30 日の保持より古い位置からは「最新ページを取り直す」とあるが、古いと判定する方法がない。`client.md` は「`realtime.md` に従う」とし、`realtime.md` には件数（1,000 件超）しかない。途中のイベントが消えた差分をそのまま当て、消したはずの投稿が残りうる。案：差分の API が、先頭が `after_seq + 1` かを確かめ、続いていなければ取り直しの印を返す | Dev | 解決（2026-12-23、案で決めた。印は `reset`。1,000 件を超えたときと、番号が戻ったときも同じ印で返す） |
| DOC-128 | Slack | [runbooks/disaster-recovery.md](../systems/slack/docs/runbooks/disaster-recovery.md) の B、[client.md](../systems/slack/docs/architecture/client.md) の 3.3 節・3.5 節、[infrastructure.md](../systems/slack/docs/architecture/infrastructure.md) の 5.2 節 | 計画外のリージョンの切り替えでは、複製の遅れの分だけデータを失い、番号も戻る。先の番号まで持つ端末は、同じ番号で新しく作られた投稿を「適用済み」として捨てる。案：DB の世代番号を `ready` で返し、違えば端末の窓とキャッシュを捨てる。runbook の書き込みを開ける手順の前に、世代を上げる手順を足す | Dev・Ops | 解決（2026-12-23、案で決めた。世代は `seq_epochs` の表に持つ） |
| DOC-129 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 5.3 節、[data-model/stores.md](../systems/slack/docs/architecture/data-model/stores.md) の 4.4 節 | S2 の大規模チャンネルでは、リアクションも番号を使うが、まとめて送る `reaction.summary` に番号がない。次の投稿で、表示している全員が抜けたとみなし、差分を一斉に取りに行く。案：`reaction.summary` に、まとめた最後の `seq` を入れる | Dev | 解決（2026-12-23、案で決めた。直前の 1 件が落ちたことにも気づけるように、最初の `seq` も入れる） |
| DOC-130 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 3.1 節の図、[ADR-0013](../systems/slack/docs/decisions/0013-gateway-scaling-and-presence.md) の Consequences、[identity-and-access.md](../systems/slack/docs/architecture/identity-and-access.md) の 7 節、[capacity.md](../systems/slack/docs/architecture/capacity.md) の 2.2 節、[security.md](../systems/slack/docs/architecture/security.md) の 3.4 節 | 接続のときに、読めるチャンネルと `last_seq` を誰が DB から読むか。`realtime.md` の図と ADR-0013 は Gateway が読むとし、ほかの 3 つは「Gateway は DB に触れない」としている。案：Gateway は DB に触れない。API の検査用のエンドポイント（再検証と同じもの）が、読めるチャンネル・`last_seq`・`seq_epoch` を返し、図と ADR-0013 を揃える。再接続が殺到したときに、この要求が API に集まることを `capacity.md` で見積もる | Dev | 解決（2026-12-23、案で決めた。`hello` で API に聞くのは 2 回にする。一覧と番号を 1 回で受け取ると、購読する前の番号になり、その間の抜けに気づけない） |
| DOC-131 | Slack | [identity-and-access.md](../systems/slack/docs/architecture/identity-and-access.md) の 7 節、[realtime.md](../systems/slack/docs/architecture/realtime.md) の 3.4 節 | チケットを取り出せないときの切断コードが 4401 だが、`realtime.md` の表に 4401 がない。近いのは 4001（認証の失効。再接続せず、ログインからやり直す）で、使うとログインし直しになる。チケットは 30 秒で切れ、Valkey が失われても消えるので、必要なのは取り直しである。案：4401 を表に足し、「チケットを取り直して再接続する」とする | Dev | 解決（2026-12-23、案で決めた） |
| DOC-132 | Slack | [ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md) の「削除の流れ」、[client.md](../systems/slack/docs/architecture/client.md) の 3.7 節 | 保持期間を過ぎたメッセージは、保持の Worker が DB から消す。イベントを出さないので、開いている画面と、端末の読み取りのキャッシュには残る。キャッシュが消えるのは、容量の追い出しかログアウトのときだけである。案：端末が、ワークスペースとチャンネルの保持期間を受け取り、起動時と 1 日 1 回、期限を過ぎた行を手元からも消す | Dev・セキュリティ | 解決（2026-12-23、案で決めた。差分を当てた後にも消す） |
| DOC-133 | Stripe | [ADR-0030](../systems/stripe/docs/decisions/0030-payments-disaster-recovery.md) の「RPO と、失った決済の回復」、[infrastructure.md](../systems/stripe/docs/architecture/infrastructure.md) の 5.4 節 | コネクタの参照番号に、PaymentIntent の ID と試行の番号を入れる（1）と、冪等キーから決める（2）が両立しない。作成と確定を 1 回で送る要求の記録が切り替えで失われると、再送は新しい PaymentIntent の ID になり、番号も変わるので、アクワイアラが重複に気づけない。案：番号は（1）だけで決める。作成と確定を 1 回で送る要求では、PaymentIntent の ID のほうをアカウント・環境・冪等キーから決める。ID が作成の順でなくなるので、一覧の並びとカーソル（[api.md](../systems/stripe/docs/architecture/api.md) の 5 節）も直す | Dev | 解決（2026-12-23、案で決めた。同じ ID の行がもうあれば、その続きから進める。回復のジョブは、成功と伝えた後かもしれない決済を、すぐには取り消さない。取り消すと決めたときも、行を先に作る。どれも、使い捨てのモデルで要ると分かった） |
| DOC-134 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 3.1 節・3.2 節・8.1 節、[data-model/payments.md](../systems/stripe/docs/architecture/data-model/payments.md) の `charges` | 不正検知の段 3 で断ると、PaymentIntent はすぐ `requires_payment_method` に戻るが、試行はオーソリの取り消し（void）が受理されるまで `authorized` のままである。その間に顧客が別のカードで払い、承認が先に届くと、「`authorized` は 1 つまで」の一意制約に当たり、結果を書けない。案：取り消しを始めた試行（`void_requested_at` がある）を、一意制約と不変条件から除く | Dev | 解決（2026-12-23、案で決めた） |
| DOC-135 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 3.1 節・5 節 | 手動のキャプチャを送っている間も、PaymentIntent は `requires_capture` のままなので、取り消しと期限切れを受け付ける。キャプチャが先に通ると、顧客は請求されるのに、加盟店には取り消し済みと伝わる（使い捨てのモデルで確かめた）。DOC-114 と同じ形の穴である。案：キャプチャも、送る前に `processing` にしてコミットする。本家の[ライフサイクル](https://docs.stripe.com/payments/paymentintents/lifecycle)も、キャプチャの後は、決済手段によって `processing` か `succeeded` になるとしている（2026-12-23 に確認） | Dev | 解決（2026-12-23、案で決めた。`automatic` のキャプチャを断られたときは、オーソリを取り消して `requires_payment_method` に戻す。断る応答だけでは決めず、照会で確かめる） |
| DOC-136 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 5.1 節・11.2 節 | チャンネルから抜けてすぐ入り直すと、退出（チャンネルのストリーム）と参加（メンバーのストリーム）はRelay の別のパーティションを通りうるので、順番が入れ替わることがある。参加の後に古い退出が届くと、Gateway は入り直した人を購読の表から外す。次の再検証まで（最大で約 15 分）、新しい投稿は 60 秒ごとの照合でしか届かない。案：参加のイベントの `seq` を表に持ち、それ以下の `seq` の退出を無視する（使い捨てのモデルで、入れ替わっても正しくなることを確かめた） | Dev | 解決（2026-12-23、案で決めた。番号は、参加のイベントではなく、API が答えた時点の `last_seq` を使う。表に足す前に、API に確かめる） |
| DOC-137 | Stripe | [data-model/stores.md](../systems/stripe/docs/architecture/data-model/stores.md) の 3.1 節、[capacity.md](../systems/stripe/docs/architecture/capacity.md) の 2.6 節、[incident-response.md](../systems/stripe/docs/runbooks/incident-response.md) | 結果不明の照会のキューの名前が、`stores.md` では `recovery`、ほかの 2 つでは `unknown-outcome` である。`capacity.md` の表には、キャプチャ（`captures`）と返金（`refunds`）のキューの行もない。既定が `automatic_async` なので、キャプチャのキューは S1 のピークで毎秒 約 350 件（確定 500 件の 70%）になる。案：名前を `unknown-outcome` に揃え、2 つの行を足す | Dev・Ops | 解決（2026-12-23、案で決めた。`event-build` も `webhook-fanout` に揃え、`fraud-velocity` の行も足した） |
| DOC-138 | Stripe | [payments.md](../systems/stripe/docs/architecture/payments.md) の 7.6 節・11 節、[data-model/payments.md](../systems/stripe/docs/architecture/data-model/payments.md) の `setup_attempts` | カードの有効性の確認（SetupIntent）の途中でプロセスが止まると、`setup_attempts` が `processing` のまま残る。`sweeper` の表に、この行がない。同時に進む試行は 1 つまでの制約があるので、顧客はやり直せず、カードを保存できない。Checkout で保存していたなら、Session も期限切れにできない。11 節の表に、`processing` へ移る行もない。お金は動かないが、少額のオーソリで確かめる接続先では、その取り消しも残る。案：`sweeper` の対象に足し、60 秒動かなければ照会する。見つからなければ試行を `failed`、SetupIntent を `requires_payment_method` に戻す。11 節の表に `processing` の行を足す | Dev | 解決（2026-12-23、案で決めた。照会の答えにネットワークの取引 ID がなければ、`off_session` ではやり直しにする。少額のオーソリの取り消しは、受理されるまで送る） |
| DOC-139 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 4 節、[messaging.md](../systems/slack/docs/architecture/messaging.md) の「編集履歴は持たない」「削除」、[ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md)、[security.md](../systems/slack/docs/architecture/security.md) の 14 節 | 差分の元の `channel_events` は、`message.created`・`message.edited` の本文を持つ。保持は 30 日だが、月ごとのパーティションで落とすので、最長で約 61 日残る。投稿を消しても、編集しても、保持期間を過ぎても、前の本文がここに残り、差分の API からも読める。送った予約投稿の `scheduled_messages.body` も 30 日残る。一方、`messaging.md` は「本文を残さない」「前の本文は保存しない」とし、顧客には、バックアップを含めて最長 45 日で消えると説明している（バックアップの 35 日を足すと、約 96 日になりうる）。14 節の表にも、この 2 つの行がない。案：本文を持つイベントを、投稿ごとに最新の 1 つだけにする。編集と削除のトランザクションで、`content_seq` が指す前のイベントの本文を消し、`truncated` の印を付ける（端末は、今の本文を API で取り直す）。保持の Worker も、消した投稿のイベントの本文を消す。予約投稿は、送った時に `body` を空にする。14 節の表に行を足す | Dev・セキュリティ | 解決（2026-12-23、案より単純な形で決めた。最新の本文も `channel_events` に書かず、差分の API が、返すときに今の行から埋める。案の「最新の 1 つだけを残す」形では、消すべき場所が 2 つになる。配信できなかったイベント（`outbox_dead`）の本文も、調べ終えたときに空にする） |
| DOC-140 | Slack | [ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md) の「保持ポリシー」、[data-model/conversations.md](../systems/slack/docs/architecture/data-model/conversations.md) の `messages`・`scheduled_messages` | 保持の Worker は、期限を過ぎた投稿を行ごと消す。スレッドの返信は返信自体の日時で決めるので、親だけが先に期限を迎えることがある。ところが、返信の `thread_root_id` は親への外部キーなので、返信が残っているあいだ、親は消せない。バッチごと失敗しうる。送った予約投稿の `sent_message_id` も、行が残る 30 日のあいだ、同じように妨げる。案：期限内の返信が残っている親は、本文を消して墓標にし、最後の返信と一緒に消す（端末の手元の写しも同じにする）。ADR-0019 の Confirmation の「期限切れの行が 1 件も残らず」は「期限切れの本文が 1 件も残らず」に直す。`sent_message_id` の外部キーは外す | Dev | 解決（2026-12-23、案で決めた。`reminders` の外部キーも、同じ理由で外す。親の行のロックを取ってから、返信を確かめる） |
| DOC-141 | Stripe | [disaster-recovery.md](../systems/stripe/docs/runbooks/disaster-recovery.md) の「失った決済の回復」、[infrastructure.md](../systems/stripe/docs/architecture/infrastructure.md) の 5.4 節 | 計画外のリージョンの切り替えの後、大阪に行が残っている決済は「何もしない」としている。しかし、その行は古いことがある。東京でキャプチャが受理され、その記録だけを失うと、大阪では `requires_capture` のままなので、取り消しと期限切れを受け付ける。顧客は請求されたのに、加盟店には取り消し済みと伝わる。確定の記録だけを失ったときは、別のカードや変えた金額での確定が、前と同じ参照番号になる。前の承認を、新しい試行の結果として記録しうる。案：回復の表を、行があるかではなく、状態・額・カードがアクワイアラと合うかで分ける。回復が終わるまで、切り替えの前からあるカードの PaymentIntent への確定・更新・キャプチャ・取り消し・期限切れは、先に参照番号で照会してから受ける | Dev・Ops | 解決（2026-12-23、案を広げて決めた。今の番号だけでなく、続く番号も照会する。ジョブが変える前にも照合する。回復が終わった後も、終わっていない決済には続ける。どれも、使い捨てのモデルで要ると分かった） |
| DOC-142 | Stripe | [data-model.md](../systems/stripe/docs/architecture/data-model.md) の 3.1 節、[infrastructure.md](../systems/stripe/docs/architecture/infrastructure.md) の 5.4 節、[ADR-0030](../systems/stripe/docs/decisions/0030-payments-disaster-recovery.md) の Decision と Consequences | 返金と Event の ID は、記録を失うと元に戻せない。（1）計画外の切り替えで返金の記録を失い、加盟店が同じ冪等キーで再送すると、別の ID と参照番号の返金になる。一部の返金なら、アクワイアラは別の返金として受理し、二重の返金になる。DOC-133 で直したのは、作成と確定を 1 回で送る PaymentIntent だけである。（2）作り直した決済の Event は「同じ ID なので、加盟店の側で重複として捨てられる」としているが、Event の ID は時刻と乱数から作るので、スナップショットがなければ戻せない。案：キー付きの返金も、ID を冪等キーから決め、その行がもうあれば続きから進める。返金の一覧は、作成の時刻で並べる。Event は「元の ID に戻せないことがある」と書き直し、加盟店への案内に、対象の ID と種類で重複を捨てる方法を足す | Dev | 解決（2026-12-23、案で決めた。見つからない返金にも、回復が終わるまで 503 を返す） |
| DOC-143 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 5.1 節・6 節、[capacity.md](../systems/slack/docs/architecture/capacity.md) の 2.1 節、[client.md](../systems/slack/docs/architecture/client.md) の 3.5 節 | 招かれた直後にクライアントが差分を取りに行くと、遅れた reader には、まだメンバーの行がないことがある。API が reader で判定すると 404 になり、クライアントは「外された」とみなして、そのチャンネルを消す。次の照合（約 60〜80 秒後）まで見えない。逆に、外された直後の要求は、遅れた reader の判定を通りうる。`min_seq` で writer に切り替わると、外された後の投稿まで返す。案：Gateway の知らせに `last_seq` を入れ、最初の取得の `min_seq` に使う。writer に切り替えたときは、判定も writer でやり直す。reader で「読めない」と出たときも、writer で確かめてから 404 を返す | Dev | 解決（2026-12-23、案で決めた。招かれる前に送った要求の 404 が、知らせの後に届いても、クライアントは使わない） |
| DOC-144 | Slack | [ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md) の「リーガルホールド」「削除の流れ」、[data-model/governance.md](../systems/slack/docs/architecture/data-model/governance.md) の `held_message_versions` | リーガルホールドの対象の投稿は、保持期間を過ぎても、保持の Worker が残す。行は本文つきのままなので、履歴の API から読める。ADR-0019 の「ホールドで残したデータは、通常の API・検索からは見えない」と合わない。ほかの人の投稿だけが消えるので、誰がホールドの対象かも分かってしまう。案：保持の Worker は、ホールドの対象の期限切れを、メンバーによる削除と同じに扱う。`held_message_versions` に退避してから、本文を消して墓標にする | Dev・セキュリティ | 解決（2026-12-23、案で決めた。添付も残す。ホールドを作る処理と、編集・削除・保持の Worker には、順番を付ける） |
| DOC-145 | Slack | [realtime.md](../systems/slack/docs/architecture/realtime.md) の 3.4 節・12 節、[rate-limiting.md](../systems/slack/docs/architecture/rate-limiting.md) の 4.1 節 | 1 人の接続がワークスペースごとに 10 本を超えると、古い接続から `4000` で切る。`4000` は「待って再接続する」なので、切られたタブがつなぎ直すと、次に古いタブが切られ、追い出し合いが終わらない。SharedWorker のないブラウザで、タブを 11 個以上開くと起こる。チケットの上限（1 分に 10 回）にも当たり、ほかのタブの再接続も遅れる。案：本数の超過には別のコードを使い、切られたタブは、前面に戻るまで再接続しない | Dev | 解決（2026-12-23、案で決めた。コードは `4009`。利用者が「このタブで続ける」を押したときも、つなぎ直す） |
| DOC-146 | Slack | [ADR-0019](../systems/slack/docs/decisions/0019-data-retention-and-deletion.md) の「削除の流れ」、[search.md](../systems/slack/docs/architecture/search.md) の 2.3 節、[files.md](../systems/slack/docs/architecture/files.md) の 8 節 | 保持の Worker は、期限を過ぎた投稿を、イベントを出さずに消す。検索のインデックスとファイルは、削除のイベントを受けて消すので、期限を過ぎた本文が、検索に残り続ける。案：保持の Worker が、検索とファイルの Worker にだけ届く知らせ（`message.purged`）を積む。検索には墓標を書き、番号が同じなら墓標を優先する | Dev・セキュリティ | 解決（2026-12-23、DOC-139〜145 を直している途中で見つけ、案で決めた） |
| DOC-147 | Stripe | [infrastructure.md](../systems/stripe/docs/architecture/infrastructure.md) の 5.4 節、[data-model.md](../systems/stripe/docs/architecture/data-model.md) の 3.1 節、[data-model/payments.md](../systems/stripe/docs/architecture/data-model/payments.md) の `charges` | 計画外の切り替えの後に作り直す決済の中身は、接続先の照会の答え（状態と額）だけでは埋まらない。Charge の ID（`ch_`）は時刻と乱数から作るので戻せず、加盟店が控えた `latest_charge` や、`charge` を指定した返金が 404 になる。どのカードか（`charges.payment_method_id` は NOT NULL）、`client_secret`、`metadata` も分からない。 | Dev | 解決（2026-12-23、Charge の ID と `client_secret` は計算で戻す。カードや `metadata` は、再送かスナップショットから欠けた項目だけを埋め、埋まるまで Event を出さない） |
| DOC-148 | Airbnb | [booking-and-holds.md](../systems/airbnb/docs/architecture/booking-and-holds.md) の 7.2 節（DT-BKG-001 の行 6・16・18）、[availability-and-calendars.md](../systems/airbnb/docs/architecture/availability-and-calendars.md) の 4.5 節 | 支払いの成功の知らせが届くと、夜の行がまだあるかを見ずに予約を確定する。仮押さえの 10 分を過ぎた直後は、ほかのゲストの予約か期限の処理が、行を先に外していることがある。その後に知らせが届くと、同じ夜が 2 組に売れる。期限の処理が照会する経路（行 9・10）にだけ、取り直しの決まりがあった | Dev | 解決（2026-12-23、確定の前に `confirmClaim` が行を確かめ、なければ取り直す。取れなければ取り消して返す） |
| DOC-149 | Airbnb | [payments-and-fx.md](../systems/airbnb/docs/architecture/payments-and-fx.md) の 6.4 節、[booking-and-holds.md](../systems/airbnb/docs/architecture/booking-and-holds.md) の DT-BKG-001 の行 1 | 終わった予約に届いた支払いを、だれも返さない順番がある。`payments` は、成功を記録した時の予約の状態で返金を決める。その時に予約がまだ続いていて、知らせが届く前に期限で取り消されると、`payments` は返さず、`booking` は「返金は `payments` がする」として何もしない。返金の冪等キーも予約に 1 つなので、2 回目の余った支払いは返せない | Dev | 解決（2026-12-23、返すかどうかは `booking` の遷移の関数だけが決め、`reservation.payment_unapplied` で頼む。キーは試行ごと） |
| DOC-150 | Airbnb | [cancellations-and-changes.md](../systems/airbnb/docs/architecture/cancellations-and-changes.md) の 7.3 節（DT-ALT-001 の行 13・14）、[ADR-0042](../systems/airbnb/docs/decisions/0042-payment-adapter-contract-and-capture-timing.md) | 日程の変更にも同じ穴がある。差額の成功が届くと、新しい夜の行を見ずに入れ替えるので、今の予約の夜まで失う。変更が期限で失敗した後に届いた差額は、返す決まりがない。差額の冪等キーは決着の番号から作るので、失敗した変更と次の変更が同じキーになり、次の変更に、前の変更の支払いの結果が返る | Dev | 解決（2026-12-23、新しい行を持ってから古い行を外す。行 13a を足す。キーは変更ごと、試行に `alteration_id`） |
| DOC-151 | Airbnb | [calendar-sync.md](../systems/airbnb/docs/architecture/calendar-sync.md) の 6.4 節、[ADR-0022](../systems/airbnb/docs/decisions/0022-ical-conflict-clipping-and-reevaluation.md) | 他のサイトで売れたと知っている夜を、もう一度売る。取り込んだ予定が本システムの仮押さえと重なると、食い違いとして記録するだけで、夜の行には入れない。仮押さえが外れると、埋め直すまでの間、その夜は空いて見える。期限の切れた行は、次のゲストの予約が同じトランザクションで外すので、埋め直しが先に入ることはない | Dev | 解決（2026-12-23、`claimStay` が、開いた食い違いのある夜を断る） |
| DOC-152 | Airbnb | [architecture/README.md](../systems/airbnb/docs/architecture/README.md) の D の 2 | リクエストの流れが「承認で予約を確定し、その後で売上を確定する」となっている。[ADR-0035](../systems/airbnb/docs/decisions/0035-booking-decision-table-and-deadlines.md) と DT-BKG-001 は、売上の確定が成功してから予約を確定する | Dev | 解決（2026-12-23、ADR-0035 の順に揃えた） |
| DOC-153 | Airbnb | [data-model/stores.md](../systems/airbnb/docs/architecture/data-model/stores.md) の 5.2 節 | キューの表に、`payment.succeeded` を受けて予約を進める `booking` の行と、`ledger.refund_due` を受けて返金する `payments` の行がない | Dev | 解決（2026-12-23、`booking-events` と `payments-events` を足した） |
| DOC-154 | Coinbase | [custody-and-keys.md](../systems/coinbase/docs/architecture/custody-and-keys.md) の 6.1 節、[ADR-0073](../systems/coinbase/docs/decisions/0073-osaka-dr-and-market-restart.md)、[disaster-recovery.md](../systems/coinbase/docs/runbooks/disaster-recovery.md) | 東京が止まると、同じ出金を 2 回送りうる。署名の記録を大阪にいつ写すかを、どの文書も決めていない。大阪の DB は最大 1 分遅れる。照合はブロックに入った取引だけを見るので、送ったばかりの出金に気づかずに出金を開ける。大阪が同じ出金にもう 1 つの取引を作るか、利用者の取り消しを受けて、送った分の残高を戻す | Dev、セキュリティ | 解決（2026-12-23、[ADR-0076](../systems/coinbase/docs/decisions/0076-signature-on-record-in-both-regions-before-release.md) を起票。両方の記録に書けてから渡し、記録から戻してから動かす） |
| DOC-155 | Coinbase | [withdrawals.md](../systems/coinbase/docs/architecture/withdrawals.md) の 4.1 節、[ADR-0036](../systems/coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md) | 署名の依頼が境界に届く前に承認の期限（30 分）が切れると、出金は `signing` から動けない。ADR-0036 は「承認を集め直す」とするが、遷移の表に戻る行がない。そのまま集め直すと、先の依頼が signer の手元に残っている場合に、2 つの取引に署名しうる | Dev | 解決（2026-12-23、signer に頼む前に受け付けを書く。境界が「受け付けていない」と答えたときだけ `approving` に戻す W27 を足す） |
| DOC-156 | Coinbase | [withdrawals.md](../systems/coinbase/docs/architecture/withdrawals.md) の 4.1 節（W20・W21） | 置き換えの承認を待つ間（`replacing`）に元の取引がブロックに入ると、進む行がない。送金は終わったのに、記帳も拘束の戻しも終わらない | Dev | 解決（2026-12-23、W20 を `replacing` にも当てる） |
| DOC-157 | Coinbase | [ADR-0044](../systems/coinbase/docs/decisions/0044-stuck-transaction-replacement.md)、[ADR-0071](../systems/coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md)、[custody-and-keys.md](../systems/coinbase/docs/architecture/custody-and-keys.md) の 6.2 節 | 作り直しの条件を、ADR-0044 は署名の境界が自分でノードに照会して確かめるとし、ADR-0071 は境界にノードへの経路を持たせない。方針の表にも作り直しの行がなく、依頼は最後の行で拒まれる | Dev、セキュリティ | 解決（2026-12-23、チェーンを確かめたセキュリティと財務の 2 人の承認を要する行 P14 を足す） |
| DOC-158 | Coinbase | [ADR-0043](../systems/coinbase/docs/decisions/0043-one-transaction-per-withdrawal-and-fee-table.md) | BTC の置き換えは入力と宛先の額を変えないので、上げる手数料はお釣りから出すしかない。入力は「最小の組」を選ぶので、お釣りがほとんど残らず、詰まった取引の手数料を上げられないことがある | Dev、財務 | 解決（2026-12-23、お釣りが 0.002 BTC 以上残る組を選ぶ） |
| DOC-159 | Linear | [sync-engine.md](../systems/linear/docs/architecture/sync-engine.md) の 7.4 節、[ADR-0007](../systems/linear/docs/decisions/0007-sync-actions-and-range-proof-deltas.md)、[ADR-0053](../systems/linear/docs/decisions/0053-convergence-audit.md) | 最後の変更の知らせが落ちると、次の変更が来るまで、だれも気づかない。欠けは、次の範囲が届いて初めて見つかる。収束の監査も、端末が受け取った所までを比べるので「一致」と数える。シミュレーターの性質も「全員が追いついた後」に確かめるので、追いつかない端末を見つけない | Dev、セキュリティ（関数の承認） | 解決（2026-12-23、Gateway が 5 秒ごとに最新の番号を確かめる。監査に `behind` を足す。関数 `sync_heads` は承認を待つ） |
| DOC-160 | Linear | [sync-engine.md](../systems/linear/docs/architecture/sync-engine.md) の 4.4・5.2 節、[ADR-0006](../systems/linear/docs/decisions/0006-transactions-writer-and-idempotency.md) | 続けて送った変更のうち、前のものだけが送り直しになると、後のものが先に確定する。最後に選んだ値が、送り直した前の値に戻る。作成と更新なら、更新が拒まれる。文書は「作成の後の更新が先に当たることはない」と書いていた | Dev | 解決（2026-12-23、`submit` に 1 つ前の ID `prev` を付け、その結果が決まるまで続きを当てない） |
| DOC-161 | Linear | [sync-engine.md](../systems/linear/docs/architecture/sync-engine.md) の 9.3 節、[ADR-0009](../systems/linear/docs/decisions/0009-sync-gateway-protocol.md)、[ADR-0011](../systems/linear/docs/decisions/0011-bootstrap-stream-and-chunked-snapshots.md) | 接続は、購読を読み、その後で番号を読む。間にチームから外れた人には、非公開のチームの変更が届き続ける。加わった人には、届かないのに「これで全部」と伝える。最初の読み込みも、購読を始めに 1 回だけ読む | Dev、セキュリティ | 解決（2026-12-23、購読と番号と行を 1 つの写しで読み、その番号の次から流す） |
| DOC-162 | Linear | [sync-engine.md](../systems/linear/docs/architecture/sync-engine.md) の 9.4 節（行 2・3） | 遅れた reader の値で「端末のほうが先に進みすぎ」「世代が違う」と判定すると、追いついている端末が手元を捨てて全部を読み直す | Dev | 解決（2026-12-23、当たったら writer から読み直して決める） |
| DOC-163 | Linear | [bootstrap-and-partial-sync.md](../systems/linear/docs/architecture/bootstrap-and-partial-sync.md) の 6.3・7.4 節、[ADR-0012](../systems/linear/docs/decisions/0012-lazy-loading-coverage-and-tombstones.md) | 読み込みの途中でチームから外れると、消した後に応答が届き、見えなくなったはずの行が手元に残る。墓標は、手元にあった行にしか書かない | Dev、セキュリティ | 解決（2026-12-23、行を書くトランザクションの中で今の購読と比べ、外れた行を捨てる） |
| DOC-164 | Linear | [client-store-and-offline.md](../systems/linear/docs/architecture/client-store-and-offline.md) の 8.4 節、[ADR-0015](../systems/linear/docs/decisions/0015-multi-tab-leader-and-broadcast.md) | 拒否の知らせを取りこぼしたタブは、番号 `L` だけを比べる。拒否は `L` を進めないので、断られた値が画面に残る | Dev | 解決（2026-12-23、戻ったら `pending` を必ず作り直す） |
| DOC-165 | Linear | [client-store-and-offline.md](../systems/linear/docs/architecture/client-store-and-offline.md) の 8.2 節、[ADR-0015](../systems/linear/docs/decisions/0015-multi-tab-leader-and-broadcast.md) | 書き手のタブが短い間 2 つになると、遅れた方が古い差分を保存し、手元の行と番号が古い状態に戻る。送信の側の備えだけが書いてある | Dev | 解決（2026-12-23、保存のトランザクションの中で読んだ番号と比べる） |
| DOC-166 | Shopify | [cart-and-checkout.md](../systems/shopify/docs/architecture/cart-and-checkout.md) の 7.1・7.2 節、[ADR-0005](../systems/shopify/docs/decisions/0005-checkout-state-machine-and-exactly-once-orders.md)、[ADR-0029](../systems/shopify/docs/decisions/0029-checkout-completion-decision-table.md) | 買い手が戻ってやり直した後に、前の試行の「取り消し済み」の通知が届くと、今の試行を閉じる。そのまま払うと、決定表に当てはまる行がなく、注文も返金もない | Dev | 解決（2026-12-23、決定表に行 0 を足す。今の試行でない結果は、チェックアウトを変えず、その決済だけを返す） |
| DOC-167 | Shopify | [payments-integration.md](../systems/shopify/docs/architecture/payments-integration.md) の 5.1〜5.3 節、[ADR-0035](../systems/shopify/docs/decisions/0035-payment-attempt-states-and-result-normalization.md) | カードが 1 回断られただけで試行を閉じる。提供者の画面は開いたままなので、同じ画面で別のカードを使うと、注文も返金もないまま決済が通る | Dev | 解決（2026-12-23、「失敗」は、もう支払えないセッションだけに使う） |
| DOC-168 | Shopify | [cart-and-checkout.md](../systems/shopify/docs/architecture/cart-and-checkout.md) の 5.3 節 | 払ってから戻ると、先に聞いた「成功」を持つ処理が、決済を取り消した後で注文を作る。だれも払っていない注文が残る | Dev | 解決（2026-12-23、先に自分の行で試行をやめ、取り消しの依頼を同じトランザクションに残してから送る） |
| DOC-169 | Shopify | [payments-integration.md](../systems/shopify/docs/architecture/payments-integration.md) の 8 節、[orders-and-fulfillment.md](../systems/shopify/docs/architecture/orders-and-fulfillment.md) の 4.1 節、[ADR-0038](../systems/shopify/docs/decisions/0038-capture-timing-and-authorization-expiry.md)、[ADR-0044](../systems/shopify/docs/decisions/0044-returns-state-and-restock.md) | 売上の確定の答えを待つ間に注文を取り消すと、提供者はもう確定しているのに「未確定」とみなし、取り消した分まで請求する | Dev、財務 | 解決（2026-12-23、送る前に額と印を書く。印の後の取り消しは返金にし、結果を待って送る） |
| DOC-170 | Shopify | [flash-sales-and-queueing.md](../systems/shopify/docs/architecture/flash-sales-and-queueing.md) の 5.4 節、[ADR-0024](../systems/shopify/docs/decisions/0024-waiting-room-ordering-and-admission-rate.md) | チェックアウトを作っただけで離れた人が、待合室の人数に 7 日残る。多いと、在庫が残っているのに、待っている人が入れない | Dev、Ops | 解決（2026-12-23、送信しないまま 15 分たったチェックアウトを閉じ、人数から外す） |
| DOC-171 | Shopify | [orders-and-fulfillment.md](../systems/shopify/docs/architecture/orders-and-fulfillment.md) の 4.1 節（行 10）、[ADR-0039](../systems/shopify/docs/decisions/0039-order-status-axes-and-edits.md) | 送り状を書き出した後の取り消しで、もう棚を出た商品が、売れる数に戻る | Dev | 解決（2026-12-23、検品中に置き、棚を確かめるまで売らない） |
| DOC-172 | Shopify | [orders-and-fulfillment.md](../systems/shopify/docs/architecture/orders-and-fulfillment.md) の 4.1 節（行 9）・5.4 節、[ADR-0039](../systems/shopify/docs/decisions/0039-order-status-axes-and-edits.md)、[ADR-0040](../systems/shopify/docs/decisions/0040-fulfillment-orders-and-partial-fulfillment.md) | 棚に見つからず欠品で取り消した商品が、売れる数に戻り、次の人に売れる | Dev | 解決（2026-12-23、手元の数も、同じトランザクションで減らす） |
| DOC-173 | Shopify | [app-platform-and-apis.md](../systems/shopify/docs/architecture/app-platform-and-apis.md) の 5.4・5.5 節、[inventory-and-reservations.md](../systems/shopify/docs/architecture/inventory-and-reservations.md) の 9 節、[ADR-0009](../systems/shopify/docs/decisions/0009-admin-api-graphql-and-cost-limits.md) | 在庫を +n する一括の更新が、結果を書く前に止まると、始め直しでもう一度足す。API の答えを失ったアプリが、冪等の鍵なしで繰り返しても同じ。照合では見つからない | Dev | 解決（2026-12-23、済んだ記録を、数と同じトランザクションに書く。±n で動かす呼び出しには鍵を必須にする） |
| DOC-174 | Shopify | [webhooks.md](../systems/shopify/docs/architecture/webhooks.md) の 5.1 節、[ADR-0061](../systems/shopify/docs/decisions/0061-webhook-delivery-and-signing.md)、[disaster-recovery.md](../systems/shopify/docs/runbooks/disaster-recovery.md) | 受け手は、持っている `<brand>_version` より小さい本文を捨ててよい。大阪へ切り替えると、届いていなかった変更の分だけ番号が戻る。正しい在庫の通知が捨てられるか、同じ番号の古い通知が後から勝ち、外の販売先に古い数が残る（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、アプリに見せる番号の上の桁に、変更を失った切り替えの回数 `version_epoch` を入れ、大阪のサービスを起こす前に全ショップで 1 上げる） |
| DOC-175 | Shopify | [disaster-recovery.md](../systems/shopify/docs/runbooks/disaster-recovery.md) の手順 7、[infrastructure.md](../systems/shopify/docs/architecture/infrastructure.md) の 7.2 節、[payments-integration.md](../systems/shopify/docs/architecture/payments-integration.md) の 10 節（P1） | 切り替えでチェックアウトの行ごと失われた決済を、前の 2 つは「日次の突き合わせで返金する」、P1 は「呼び出すだけ」とする。`refunds.payment_attempt_id` は必須なので、返金の行を付ける先もない。 | Ops、Dev | 解決（2026-12-23、日次の突き合わせ P1 が、失った範囲 `ops.lost_ranges` に作られた決済だけ、試行の行を作り直して全額を返す。3 つの文書をそろえた） |
| DOC-176 | Shopify | [carts-and-checkouts.md](../systems/shopify/docs/architecture/data-model/carts-and-checkouts.md) の 2.1 節、[cart-and-checkout.md](../systems/shopify/docs/architecture/cart-and-checkout.md) の 5.3・7.2・8 節 | 5 回目の試行が失敗するか、買い手が戻ると、`attempt` を 6 に上げる更新を CHECK（1〜5）が拒む。失敗なら `payment_pending` のまま残る。 | Dev | 解決（2026-12-23、5 回目の失敗・取り消しでは `attempt` を上げずに `expired` にし、新しいチェックアウトを案内する） |
| DOC-177 | Shopify | [app-platform-and-apis.md](../systems/shopify/docs/architecture/app-platform-and-apis.md) の 5.4 節、[returns-and-refunds.md](../systems/shopify/docs/architecture/returns-and-refunds.md) の 7 節 | 返金と行の取り消しは、今も冪等の鍵なしで受ける。答えを失ったアプリが繰り返すと、上限の内でもう 1 単位を返金・取り消しする。 | Dev | 解決（2026-12-23、返金と行の取り消しにも冪等の鍵を必須にした） |
| DOC-178 | Shopify | [inventory-and-reservations.md](../systems/shopify/docs/architecture/inventory-and-reservations.md) の 9 節、[catalog-and-pricing.md](../systems/shopify/docs/architecture/catalog-and-pricing.md) の 11 節 | 9 節は在庫の一括の調整に CSV を挙げるが、11 節の 4 種類の CSV に在庫がない。±n か絶対の数かも書いていない。絶対の数なら、書き出しの後に出荷した分が、売れる数に戻る。案：「書き出した時の数」と「新しい数」の 2 列にし、今の数が前者と違う行は断る | PM、Dev | 待ち |
| DOC-179 | Shopify | [inventory-and-reservations.md](../systems/shopify/docs/architecture/inventory-and-reservations.md) の 4.3 節 | 店頭などで売れた −n が、引き当て中の単位に当たると断られ、どこにも残らない。引き当てが戻ると、もうない品物がまた売りに出る（使い捨てのモデルで確かめた）。案：断った −n を残し、引き当てが戻る時に先に引く | Dev、PM | 待ち |
| DOC-180 | メルカリ | [transactions-and-state-machine.md](../systems/mercari/docs/architecture/transactions-and-state-machine.md) の 6.2・6.4 節、[payments-and-escrow.md](../systems/mercari/docs/architecture/payments-and-escrow.md) の 7・8.3 節、[ADR-0031](../systems/mercari/docs/decisions/0031-konbini-pending-payments-and-late-payments.md) | カードの期限（30 分）で「まだ払っていない」と聞いた直後に、買い手が 3-D セキュアの画面で払う。聞いた答えのとおり取引を終え、品は別の人に売れる。返すと決めていたのは、コンビニ払いの入金だけだった | Dev | 解決（2026-12-23、提供者で支払いを閉じてから終える。終わった取引への入金は、どこで見つけても全額を返す） |
| DOC-181 | メルカリ | [transactions-and-state-machine.md](../systems/mercari/docs/architecture/transactions-and-state-machine.md) の 6.2・6.4 節、[shipping-integrations.md](../systems/mercari/docs/architecture/shipping-integrations.md) の 6 節、[ADR-0027](../systems/mercari/docs/decisions/0027-cancellation-rules-and-listing-restoration.md) | 売り手が荷物を渡した後、引き受けの通知が届く前に 48 時間の期限が来ると、取引を取り消して返金し、品をまた売りに出す | Dev | 解決（2026-12-23、先に運送会社で受け付けを閉じる。もう引き受けていたら、取り消さずに `shipped` へ進める） |
| DOC-182 | メルカリ | [shipping-integrations.md](../systems/mercari/docs/architecture/shipping-integrations.md) の 5.1・5.2・5.4 節、[ADR-0006](../systems/mercari/docs/decisions/0006-shipping-orchestration-via-carriers.md)、[ADR-0042](../systems/mercari/docs/decisions/0042-carrier-event-ranking-and-implied-acceptance.md) | 引き受けの通知で配送の行だけを進めて止まると、やり直しでも取引に渡さない。紛争の間の引き受けと、引き受けより先に届いた例外も届かない。渡したのに、取引は発送の前のまま残る | Dev | 解決（2026-12-23、取引の答えを得るまで渡し続ける。紛争の間は戻り先を進め、例外も引き受けを含むとみなす） |
| DOC-183 | メルカリ | [payouts-and-points.md](../systems/mercari/docs/architecture/payouts-and-points.md) の 7.2・7.3 節、[ADR-0005](../systems/mercari/docs/decisions/0005-payments-via-providers-and-capture-at-purchase.md)、[ADR-0040](../systems/mercari/docs/decisions/0040-balance-spend-order-and-reservation.md) | 引き当てを戻した後に同じ番号で買い直すと、「前に引き当てた」と答えてすぐに `paid` になる。預かりが空のまま、売り手が発送する | Dev | 解決（2026-12-23、預かりに移せたと確かめてから進む。支払いの前に終わった取引の分は戻す） |
| DOC-184 | メルカリ | [listings-and-photos.md](../systems/mercari/docs/architecture/listings-and-photos.md) の 4.2 節、[ADR-0002](../systems/mercari/docs/decisions/0002-transaction-state-machine-and-single-purchase.md)、[ADR-0011](../systems/mercari/docs/decisions/0011-listing-state-machine-and-versions.md) | 取引中の出品を措置で消すと、完了の遷移が断られ、発送した売り手にお金が渡らない。異議で戻すと、売れた品をもう一度売れる | Dev | 解決（2026-12-23、消した出品の取引も最後まで進める。戻す先は取引で決める） |
| DOC-185 | メルカリ | [ledger-and-proceeds.md](../systems/mercari/docs/architecture/ledger-and-proceeds.md) の 5.4 節、[stores.md](../systems/mercari/docs/architecture/data-model/stores.md) の 4.1 節、[ADR-0003](../systems/mercari/docs/decisions/0003-escrow-and-double-entry-ledger.md) | ポイントとカードで払った取引で、`cancelled` を `paid` より先に読むと、ポイントだけを返して決着する。後から入ったカードの代金が、預かりに残る | Dev | 解決（2026-12-23、取引を終える事象に、提供者で確定した額を持たせ、そろうまで決着させない） |
| DOC-186 | メルカリ | [payments-and-escrow.md](../systems/mercari/docs/architecture/payments-and-escrow.md) の 9 節、[payouts-and-points.md](../systems/mercari/docs/architecture/payouts-and-points.md) の 6.2 節、[ADR-0038](../systems/mercari/docs/decisions/0038-payout-batching-execution-and-failure-handling.md) | 返金や振込の依頼の行を書いた後、相手に出す前に止まると、だれも続きをしない | Dev | 解決（2026-12-23、終わっていない依頼をすべて拾い、同じ番号で出し直す） |
| DOC-187 | メルカリ | [disaster-recovery.md](../systems/mercari/docs/runbooks/disaster-recovery.md) の 7・10、[infrastructure.md](../systems/mercari/docs/architecture/infrastructure.md) の 7.2・7.3 節、[ADR-0073](../systems/mercari/docs/decisions/0073-aurora-layout-osaka-dr-and-ledger-rpo.md) | 大阪への切り替えで最後の数秒を失うと、払った購入が消えて別の人が買える。台帳が失った振込は、もう一度出す | Dev、Ops | 解決（2026-12-23、購入を開ける前に、提供者の一覧と台帳を core と比べて片付ける。振込は、銀行の明細を確かめてから開ける。再開は翌営業日まで遅れうる） |
| DOC-188 | メルカリ | [transactions-and-state-machine.md](../systems/mercari/docs/architecture/transactions-and-state-machine.md) の 6.2 節（行 27）、[disputes-and-customer-support.md](../systems/mercari/docs/architecture/disputes-and-customer-support.md) の 4 節 | 相手が 48 時間答えないキャンセルの申し出は、運用の案件になり、期限も消える。しかし、運用が `cancel_requested` の取引を決める事象が、決定表にない。だれも操作しなければ、代金は預かりに残る。 | Dev | 解決（2026-12-23、行 27 で紛争にし、運用が返金するか続けるかを決める） |
| DOC-189 | メルカリ | [transactions-and-state-machine.md](../systems/mercari/docs/architecture/transactions-and-state-machine.md) の 13 節、[transactions.md](../systems/mercari/docs/architecture/data-model/transactions.md) の 3.3 節 | キャンセルの申し出は 1 取引 3 回まで。発送の期限の前に使い切ると、売り手が発送しないときの、拒めない申し出（`ship_overdue`）も出せない。 | Dev | 解決（2026-12-23、`ship_overdue` の申し出は、回数に数えない） |
| DOC-190 | メルカリ | [payments-and-escrow.md](../systems/mercari/docs/architecture/payments-and-escrow.md) の 10.2・10.3 節 | 完了の前にチャージバックで負けると、預かりの全額を充てる。匿名の配送で届いたと確かめられる売り手にも、代金が渡らない。完了の後なら、同じ証拠で本システムが負担する（DT-CB-001 の行 2）。案：完了の前の負けにも DT-CB-001 を当てる | PM、財務 | 待ち |
| DOC-191 | メルカリ | [ledger-and-proceeds.md](../systems/mercari/docs/architecture/ledger-and-proceeds.md) の 4.3 節（型 5 `settle`）、[payments-and-escrow.md](../systems/mercari/docs/architecture/payments-and-escrow.md) の 9 節 | ポイントとカードで払った取引の一部の返金を、どの手段へいくら戻すかが決まっていない。`refund_amount` をそのまま提供者へ頼むと、カードで払った額を超えることがある。案：カードの分を先に、残りをポイント・売上金へ戻す | PM、財務 | 待ち |
| DOC-192 | メルカリ | [disaster-recovery.md](../systems/mercari/docs/runbooks/disaster-recovery.md) の 7、[shipping-integrations.md](../systems/mercari/docs/architecture/shipping-integrations.md) の 10 節 | 大阪への切り替えで配送の受け付けの行を失うと、売り手が渡した荷物の通知に合う行がない。取引は `paid` のまま残り、返金されうる（使い捨てのモデルで確かめた）。 | Dev、Ops | 解決（2026-12-23、購入を開ける前に、運送会社に聞いて行を書き直す。受け付けの一覧か参照の番号で引けることを、選定の条件に足した） |
| DOC-193 | メルカリ | [transactions-and-state-machine.md](../systems/mercari/docs/architecture/transactions-and-state-machine.md) の 6.2 節（行 14）、[ADR-0002](../systems/mercari/docs/decisions/0002-transaction-state-machine-and-single-purchase.md)、[ADR-0027](../systems/mercari/docs/decisions/0027-cancellation-rules-and-listing-restoration.md) | 発送の期限が過ぎても、買い手が何もしないと、取引は `paid` のまま、代金は預かりに残り続ける。自動では取り消さないと決めたので、終わりの期限がない。案：発送の期限から 14 日で、買い手に最後の知らせを出し、その 7 日後に、`ship_overdue` の申し出と同じ手順（先に運送会社で受け付けを閉じる）で取り消す | PM | 待ち |
| DOC-194 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) の 7.4 節、[metadata-and-journal.md](../systems/dropbox/docs/architecture/metadata-and-journal.md) の 4.2・8.2 節、[infrastructure.md](../systems/dropbox/docs/architecture/infrastructure.md) の 6.3・6.4 節、[ADR-0005](../systems/dropbox/docs/decisions/0005-namespace-journal-and-cursors.md)、[ADR-0048](../systems/dropbox/docs/decisions/0048-disaster-recovery-and-content-pending.md) | 大阪への切り替えでサーバーが最後の編集を失うと、端末は木を読み直し、上げ終わった編集を、編集の前の中身で置き換える。保存した中身が、どこにも残らない（使い捨てのモデルで確かめた）。 | Dev、Ops | 解決（2026-12-23、端末が `files/find_lost_revisions` に失われたものを聞き、上げ直す。移動と削除は `epoch` も条件にする。カメラの写真と、大阪にないブロックも上げ直せるようにした） |
| DOC-195 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) の 7.1・7.2 節、[file-system-integration.md](../systems/dropbox/docs/architecture/file-system-integration.md) の 6.5 節、[ADR-0006](../systems/dropbox/docs/decisions/0006-sync-conflict-model.md)、[ADR-0010](../systems/dropbox/docs/decisions/0010-local-state-db-and-intent-log.md) | 手元のファイルが変わっていないと確かめてから置き換えるまでの間に、人が保存した中身が消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、元のファイルを退避してから比べ、上書きしない `rename` で置く。退避は 10 分残し、もう一度比べてから捨てる） |
| DOC-196 | Dropbox | [file-system-integration.md](../systems/dropbox/docs/architecture/file-system-integration.md) の 4.2・4.3 節、[ADR-0015](../systems/dropbox/docs/decisions/0015-local-change-observation-and-move-detection.md) | 走査の途中で人が移したフォルダーを「消えた」と読み、削除を送る。だれも消していないファイルが、ほかの端末から消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、走査の間のイベントを先に当て、もう一度そのパスを見てから消す） |
| DOC-197 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) の 6.1・6.2 節、[ADR-0006](../systems/dropbox/docs/decisions/0006-sync-conflict-model.md) | 衝突の決定表に、移動と編集、移動と削除、同じ名前への移動の組に当たる行がない。同期が止まるか、ファイルが木から消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、中身と置き場所を別々に当て、行 3・4・6・10・11 を広げた。消えたものの戻し方を、消え方ごとに決めた） |
| DOC-198 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) の 6.2・9.1・10.1 節、[metadata-and-journal.md](../systems/dropbox/docs/architecture/metadata-and-journal.md) の 4.1 節、[ADR-0011](../systems/dropbox/docs/decisions/0011-selective-sync-and-access-loss.md)、[ADR-0021](../systems/dropbox/docs/decisions/0021-committer-operations-and-conditions.md) | フォルダーの削除が、外から移されたファイルと、この端末に出していないファイルを巻き込む。条件の `base_seq` は、送る時の番号とも読めた（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、どちらも「中に残っているもの」に数える。`base_seq` は、計画を作った時の番号と決めた） |
| DOC-199 | Dropbox | [block-storage.md](../systems/dropbox/docs/architecture/block-storage.md) の 4.2・5.2・6 節、[ADR-0007](../systems/dropbox/docs/decisions/0007-block-storage-layout-on-s3.md)、[ADR-0019](../systems/dropbox/docs/decisions/0019-block-refcount-and-gc-protocol.md) | `block-verifier` が S3 のオブジェクトを確かめた直後に GC が動くと、確定したファイルのブロックが S3 にない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、確かめる前にピンを付ける。毎週の在庫の突き合わせは、直接消さずに GC に任せる） |
| DOC-200 | Dropbox | [versions-and-recovery.md](../systems/dropbox/docs/architecture/versions-and-recovery.md) の 4.3・5.2 節、[ADR-0029](../systems/dropbox/docs/decisions/0029-revision-and-placement-retention.md)、[ADR-0045](../systems/dropbox/docs/decisions/0045-audit-log-and-data-lifecycle.md) | 期限の処理が中の一部を消したフォルダーを、利用者が復元できる。戻したフォルダーの中が欠ける（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、消し始める前に根へ印を付け、戻せなくする。巻き戻しの間は消去を止める） |
| DOC-201 | Dropbox | [versions-and-recovery.md](../systems/dropbox/docs/architecture/versions-and-recovery.md) の 6.1〜6.6 節、[ADR-0030](../systems/dropbox/docs/decisions/0030-restore-and-rewind-as-journaled-batches.md) | 巻き戻しは、今見えているものだけを比べる。フォルダーごと消えたファイルは戻らず、始まりの後に同僚が変えたものは消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、削除したものと見えないものも比べる。始まりの後の変更と、対象から外した変更は、そのまま残す） |
| DOC-202 | Dropbox | [block-storage.md](../systems/dropbox/docs/architecture/block-storage.md) の 4.4・5.2 節、[ADR-0019](../systems/dropbox/docs/decisions/0019-block-refcount-and-gc-protocol.md) | 1,024 ブロックを超えるファイルの一覧（S3 の `blocklists`）を、いつ、どう消すかが書かれていない。番地が中身の値なので、同じ中身のリビジョンは 1 つの一覧を共有する。リビジョンと一緒に消すと、残ったファイルが読めなくなる。切り替えの後、一覧が大阪に届いていない場合の扱いもない。案：一覧にも参照の数とピンを持たせ、ブロックと同じ手順で消す。決まるまでは消さない。`dr-content-check` は、一覧のないリビジョンも「中身の待ち」にする | Dev | 待ち |
| DOC-203 | Dropbox | [sync-engine.md](../systems/dropbox/docs/architecture/sync-engine.md) の 6.2・9.1・9.2 節、[file-system-integration.md](../systems/dropbox/docs/architecture/file-system-integration.md) の 8.2 節 | サーバーで消えた、選択型の同期で外した、または共有から外されたフォルダーを手元で消すとき、中の「同期しない項目」（長すぎる名前、同じ名前の 2 つ目など）の扱いが書かれていない。フォルダーごと消すと、どこにも上がっていない中身が、知らせなしにゴミ箱に入るか消える。案：`ignored` のほかの項目が残るフォルダーは消さず、状態の表示に出す。`unmount` では「`<Brand>` に保存できなかった変更」へ移す | Dev | 待ち |
| DOC-204 | Dropbox | [capacity.md](../systems/dropbox/docs/architecture/capacity.md) の 3.3 節、[metadata-and-journal.md](../systems/dropbox/docs/architecture/metadata-and-journal.md) の 7.1 節 | 木の一覧の 1 ページの件数が食い違う。capacity.md は 1,000 件（1 秒 約 550 ページ）、metadata-and-journal.md・ADR-0023・desktop-client.md は 2,000 件とする。案：2,000 件にそろえ、見積もりを 1 秒 約 280 ページに直す | Dev | 待ち |
| DOC-205 | GitHub | [git-storage.md](../systems/github/docs/architecture/git-storage.md) の 5.2・5.3 節、[ADR-0006](../systems/github/docs/decisions/0006-ref-update-consensus.md) | 遅れているだけの push を、回収が「止まった」とみなして中止すると、後から COMMIT が複製に届く。`healthy` の複製がどれも DB と一致せず、リポジトリを読むことも push することもできない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、回収は、聞く前に、その push を全ての複製で止める。coordinator と回収の、先に書いた方で決める） |
| DOC-206 | GitHub | [git-storage.md](../systems/github/docs/architecture/git-storage.md) の 5.2・6.1・6.3・7.2 節、[disaster-recovery.md](../systems/github/docs/runbooks/disaster-recovery.md) の C | 複製の修復・作成が DB と比べてから `healthy` と書くまでの間に push が成功すると、その push を持たない複製が `healthy` になる。古い複製を消すと、成功を返した push がどこにも残らない（使い捨てのモデルで確かめた）。 | Dev、Ops | 解決（2026-12-23、比べた後に push が入っていないときだけ `healthy` と書く。ack は、今も `healthy` の複製の分だけ数える。バックアップの前に、残っている複製を調べる） |
| DOC-207 | GitHub | [git-storage.md](../systems/github/docs/architecture/git-storage.md) の 7.1・8.1・11.1 節、[ADR-0007](../systems/github/docs/decisions/0007-fork-network-object-sharing.md)、[ADR-0030](../systems/github/docs/decisions/0030-data-retention-and-deletion.md) | fork からの PR を開いた後、保守の前に fork を消すと、PR とマージした後の base が指すコミットが消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、別のリポジトリの ref から指す前に、objects を共有の置き場へ移す。消す直前に、今の ref を読み直す） |
| DOC-208 | GitHub | [git-storage.md](../systems/github/docs/architecture/git-storage.md) の 4.3・15 節、[capacity.md](../systems/github/docs/architecture/capacity.md) | 読み取りで複製と照らすチェックサムを、フロントエンドが 5 秒覚える。push の成功の直後に、遅れた複製だけが一致し、push の前のブランチを返す（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、要求のたびに DB の writer から読む。届かない間は、3 つの複製がそろったときだけ読ませる） |
| DOC-209 | GitHub | [pull-requests.md](../systems/github/docs/architecture/pull-requests.md) の 1.3・2 節、[git-protocols.md](../systems/github/docs/architecture/git-protocols.md) の 5.4 節、[ADR-0005](../systems/github/docs/decisions/0005-git-as-source-of-truth.md) | ref の Event が遅れるか、二度届くか、Worker が途中で止まると、PR の最新のコミットと、DB の ref の写しが前に戻る（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、Event は合図にだけ使い、ロックを取ってから Git の今の ref に合わせる） |
| DOC-210 | GitHub | [pull-requests.md](../systems/github/docs/architecture/pull-requests.md) の 6.2・8.3 節、[ADR-0012](../systems/github/docs/decisions/0012-merge-queue-with-speculative-groups.md) | マージの直後に head へ成功した push が、ブランチの自動削除で消える。キューに入っている PR に push すると、前の head のまま `merged` になる（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、自動削除は、head がマージした SHA のままのときだけ行う。キューは、取り込む直前に head を読む） |
| DOC-211 | GitHub | [actions.md](../systems/github/docs/architecture/actions.md) の 3.1・4.2 節、[pull-requests.md](../systems/github/docs/architecture/pull-requests.md) の 4.5・5.4・9 節 | push の直後に、1 つ前のコミットのチェック・承認・自動マージの予約が、新しいコミットに効く。だれも確かめていないコミットが base に入る（使い捨てのモデルで確かめた）。 | Dev、セキュリティ | 解決（2026-12-23、実行は、その head のテストマージを待つ。マージの判定が、承認の対象と、予約の後に push した人を自分で確かめる） |
| DOC-212 | GitHub | [disaster-recovery.md](../systems/github/docs/runbooks/disaster-recovery.md) の B の 6、[ADR-0032](../systems/github/docs/decisions/0032-disaster-recovery-strategy.md) | マージの直後に大阪へ切り替えると、復元した複製がどれも DB のチェックサムと一致せず、読めない。失ったマージの PR が `merged` のまま残る（使い捨てのモデルで確かめた）。 | Ops、Dev | 解決（2026-12-23、復元を 1 回の ref の更新として DB に書く。失ったマージの PR を `open` に戻す） |
| DOC-213 | GitHub | [pull-requests.md](../systems/github/docs/architecture/pull-requests.md) の 6.2・8.3 節 | base を動かした後、PR を `merged` にする前に API かキューの Worker が止まると、squash と rebase の PR は `open` のまま残る。もう一度マージすると、base に同じ PR のコミットが 2 つできる。キューの Worker は、自分の早送りを「base の変更」とみなして作り直す。案：ref の Event に `pull_request_merges.id` を入れて照合し、`started` の行がある間は次のマージを始めない。キューも早送りの前に同じ行を書く | Dev | 待ち |
| DOC-214 | GitHub | [git-storage.md](../systems/github/docs/architecture/git-storage.md) の 7.2 節、[actions.md](../systems/github/docs/architecture/actions.md) の 3.1 節 | 非公開のネットワークでは、ref から到達できない SHA を返さない。base が動いてテストマージを作り直すと、待っているジョブは自分の `<BRAND>_SHA` を取得できず、失敗する。案：ジョブのトークンに、自分の実行の `merge_sha` だけは取得させる | Dev | 待ち |
| DOC-215 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.2・7.4 節、[ADR-0071](../systems/unix-like/docs/decisions/0071-journal-format-and-commit-protocol.md)、[ADR-0073](../systems/unix-like/docs/decisions/0073-mount-time-replay-and-read-only-fallback.md) | `fsync` が返った後、スーパーブロックを本来の場所へ書く途中で電源が切れると、二度と起動しない。起動のとき、ジャーナルを見る前に、半分だけ新しいスーパーブロックを「壊れている」と断る（[モデル](../systems/unix-like/lab/model.js)で確かめた）。 | Dev | 解決（2026-12-23、先にジャーナルを調べ、記録の中の写しで判定する。どの取引にもスーパーブロックを入れる） |
| DOC-216 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.4 節（DT-FS-001 の 6〜10 行目）、[journal.md](../systems/unix-like/docs/architecture/data-model/journal.md) の 3.1・3.2 節 | `error` の印を書いた取引は、確定しても再生されない。10 行目を文字どおりに作ると、ディレクトリのブロックを含む取引も再生しない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、印は再生の後に見る。10 行目の条件を書き直し、記録と合わない確定のブロックは黙って捨てない） |
| DOC-217 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.2・9 節、[ADR-0071](../systems/unix-like/docs/decisions/0071-journal-format-and-commit-protocol.md) | 確定の途中に呼んだ `fsync` と、確定に失敗した後の `fsync` が、書けていないのに 0 を返す（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、変更の入った一番新しい取引が安定するまで待つ。失敗したら、次に上げるまで `EIO` を返し続ける） |
| DOC-218 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 6.1 節（DT-FS-002 の 6・8 行目） | 本来の場所へ書く途中のブロックを、次の操作が変える場合の行がない。そのまま変えると、確定していない変更が半分だけディスクに残る（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、手順 5 の間の書き換えも、影の写しに回す） |
| DOC-219 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.3 節、[on-disk-filesystem.md](../systems/unix-like/docs/architecture/data-model/on-disk-filesystem.md) の 3.6 節、[ADR-0072](../systems/unix-like/docs/decisions/0072-orphan-list-and-chunked-truncation.md) | 開いていない大きなファイルの名前を消した直後に電源が切れると、その領域を、だれも返せない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、リンクの数が 0 になったら、いつも同じ取引で孤児の一覧に足す） |
| DOC-220 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.3・11 節 | 縮めてから伸ばしたファイルに、消した中身がまた見える。縮めるときに 0 で埋めると、確定の前の電源断で、縮んでいないファイルの終わりが消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、0 で埋めるのは、大きさを増やすときにする） |
| DOC-221 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 7.2・9 節 | 空きのブロックがないときにファイルを作ると、`ENOSPC` を返した後に取引が確定し、名前のない inode が残る（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、失敗しうることを、最初の変更の前に済ませる。取り置きがあれば、確定を待って 1 度だけ探し直す） |
| DOC-222 | UNIX 系 OS | [filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 4.2・7.2 節 | inode のロックと `begin_op` のどちらを先にするかが書かれていない。混ざると、2 つの操作と確定が互いを待ち、書き込みが全部止まる（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-23、`begin_op` を先に呼ぶ） |
| DOC-223 | UNIX 系 OS | [concurrency-and-smp.md](../systems/unix-like/docs/architecture/concurrency-and-smp.md) の 4.4 節、[filesystem.md](../systems/unix-like/docs/architecture/filesystem.md) の 4.1・7.2 節 | `lock_order` の表に、開いたファイルの眠るロック（オフセットの更新）と、`begin_op` の待ちの行がない。案：開いたファイルを 90、`begin_op` の待ちを 95 で足す（どちらも `mount` の 100 より先）。この表の変更は、人がレビューすると決めてある（[roadmap.md](../systems/unix-like/docs/roadmap.md)） | Dev | 待ち |
| DOC-224 | UNIX 系 OS | [on-disk-filesystem.md](../systems/unix-like/docs/architecture/data-model/on-disk-filesystem.md) の 3.3 節、[ADR-0070](../systems/unix-like/docs/decisions/0070-on-disk-layout-and-format-version.md) | シンボリックリンクは S1 で作ると決めた（P4）のに、データモデルは「予約」「S1 のカーネルは作らない」のままだった。行き先の文字列をどこに置くかも書かれていない | Dev | 解決（2026-12-23、中身のブロック 1 つに置き、取引の記録に入れる） |
| DOC-225 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 4・5.1・5.3・6 節、[editor.md](../systems/notion/docs/architecture/editor.md) の 3.2 節、[ADR-0010](../systems/notion/docs/decisions/0010-text-crdt-with-server-ordered-structure.md) | 2 人が同じ行の先頭で Backspace を押すと、文字が二重に残る。続く 2 つの行を同時に結合するか、空の行に打つのとその行の結合が重なると、文字が消えた行へ入り、どこにも出ない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-24、文字を ID のまま移す。どの行も、見えない 1 文字を先頭に持つ。結合は、先が今もすぐ上にあるときだけ当てる） |
| DOC-226 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 4・11.4 節、[client.md](../systems/notion/docs/architecture/data-model/client.md) | 端末が変更 1 と 2 を続けて送り、2 が先に当たると、後から着いた 1 は「適用済み」と答えられる。打った文字が黙って消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-24、端末は要求を 1 つずつ送る。サーバーは番号の順に当て、一時的な失敗で止まる） |
| DOC-227 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 7 節、[block-model.md](../systems/notion/docs/architecture/block-model.md) の 5 節、[ADR-0019](../systems/notion/docs/decisions/0019-workspace-acl-version-cache.md) | 検証の後にロックを取るので、移したばかりのブロックへの入力が、前のページの番号で記録され、移動先を見ている人に届かない。A を B の下へ移す変更と、B を A の下へ移す変更がどちらも通り、ブロックの木が循環する（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-24、ロックを取ってから読む。権限に影響する変更は、`acl_version` の行を先にロックする） |
| DOC-228 | Notion | [block-model.md](../systems/notion/docs/architecture/block-model.md) の 9 節、[permissions-and-sharing.md](../systems/notion/docs/architecture/permissions-and-sharing.md) の 4.2・5.2 節、[search.md](../systems/notion/docs/architecture/search.md) の 5.3 節、[ADR-0011](../systems/notion/docs/decisions/0011-structural-and-property-conflict-rules.md)、[ADR-0018](../systems/notion/docs/decisions/0018-permission-levels-and-inheritance.md)、[ADR-0022](../systems/notion/docs/decisions/0022-trash-history-and-deletion-retention.md) | ページを含むトグルを消すと、中のページがどのページにも、ゴミ箱にも出ない。閉じたページへトグルごと移すと、見てはいけない人が、中のページを読める（使い捨てのモデルで確かめた）。 | Dev、セキュリティ | 解決（2026-12-24、ページか `database` を含むブロックを、ゴミ箱・`acl_version`・移動に要る水準のどれでも、ページと同じに扱う） |
| DOC-229 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 7.3 節、[operations.md](../systems/notion/docs/architecture/data-model/operations.md) | Relay が「どこまで送ったか」を `id` で覚えるので、遅れてコミットされた小さい `id` の行を飛ばす。その変更は、開いている人のだれにも届かない（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-24、覚えるのをやめ、送り終えた行を消す（Slack と同じ）） |
| DOC-230 | Notion | [permissions-and-sharing.md](../systems/notion/docs/architecture/permissions-and-sharing.md) の 5.1・5.4 節、[collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 7.2・10 節、[capacity.md](../systems/notion/docs/architecture/capacity.md) の 2.2 節、[ADR-0019](../systems/notion/docs/decisions/0019-workspace-acl-version-cache.md) | 共有を外した知らせより後に、古い「読める」という答えか、読み込みの残りが届くと、外した人が読み続ける。遅れた reader から読んだ古い権限を、新しい番号で覚えることもある（使い捨てのモデルで確かめた）。 | Dev、セキュリティ | 解決（2026-12-24、`acl_version` は writer から、権限と同じ問い合わせで読む。Gateway は送る直前に番号を比べ、15 分ごとに判定し直す） |
| DOC-231 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 8・11.3・14 節、[disaster-recovery.md](../systems/notion/docs/runbooks/disaster-recovery.md) の B・C、[ADR-0029](../systems/notion/docs/decisions/0029-disaster-recovery.md) | リージョンの切り替えで最後の変更が失われると、`seq` が戻る。失われた番号まで持つ端末は、同じ番号の新しい変更を「適用済み」とみなし、1 台の画面だけが食い違い続ける。区切って読むページも、読む間の変更が抜ける（使い捨てのモデルで確かめた）。 | Dev、Ops | 解決（2026-12-24、番号の世代 `seq_epoch` を持ち、変わったら写しを取り直す。区切って読んだページは、いちばん小さい番号から追いつく） |
| DOC-232 | Notion | [block-model.md](../systems/notion/docs/architecture/block-model.md) の 8・9 節、[ADR-0022](../systems/notion/docs/decisions/0022-trash-history-and-deletion-retention.md) | 完全に削除したページを運用者が戻しても、残っていた予約が 30 日後に物理削除する。別のページへ移したブロックは、元のページを古いバージョンへ戻すと、移した先から消える（使い捨てのモデルで確かめた）。 | Dev | 解決（2026-12-24、戻すときに予約も消す。移したブロックは動かさず、新しい ID で写しを作る） |
| DOC-233 | Notion | [permissions-and-sharing.md](../systems/notion/docs/architecture/permissions-and-sharing.md) の 4.4・4.5 節、[collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 6 節、[ADR-0011](../systems/notion/docs/decisions/0011-structural-and-property-conflict-rules.md) | ゴミ箱のページへの編集の扱いが食い違う。ADR-0011 と 6 節は、テキストの編集と挿入を当て、復元で戻すと書く。4.5 節の 8 行目は、戻す・完全に削除する以外をすべて 409（`page_in_trash`）にする。案：エディタのトランザクションのテキストの編集と挿入だけを当て、公開 API とほかの操作は 409 のままにする | Dev、PM | 待ち |
| DOC-234 | Notion | [collaboration.md](../systems/notion/docs/architecture/collaboration.md) の 7.2・11.3 節 | 開いているページで最後の 1 件の配信が落ちると、次の変更か 10 分ごとの照合まで気づかない。読み込みと購読の開始の間に入った変更も同じ。案：表示中のページだけ 60 秒ごとに照合する（Slack と同じ。1 万接続で毎秒 約 170 回）。差分の取得は、reader が足りなければ writer から読み直す | Dev、Ops | 待ち |
| DOC-235 | Notion | [disaster-recovery.md](../systems/notion/docs/runbooks/disaster-recovery.md) の B、[infrastructure.md](../systems/notion/docs/architecture/infrastructure.md) の 8.2 節 | 大阪で作るものの一覧に OpenSearch がないのに、手順 10 は索引を 1 時間前からの差分で作り直す。差分だけでは、ほとんどのページが検索に出ない。案：切り替え時にドメインを作り、全件を作り直す時間を訓練で測る。その間の検索の出し方も決める | Ops、Dev | 待ち |

## 5. ADR が承認されたら直す文書

1 節の ADR が `accepted` になったら、合わせて直す箇所。ADR を退けたら、行を消す。

| ID | ADR | 直す箇所 | 状態 |
| --- | --- | --- | --- |
| FOL-001 | Slack ADR-0035（運用者のアクセス） | ADR-0009 のロールの表に `ops_read` を足す。infrastructure.md 1 節の「本番への書き込み権限は Ops のグループだけに与え」を JIT の形に | 解決（2026-10-25、ADR の承認と同時に直した） |
| FOL-002 | Stripe ADR-0035（CDE の外の運用者のアクセス。2026-10-25 に承認） | JIT の仕組みの選定（ADR-0020 の注記、E10 の PoC）と揃える | 待ち（E10 の PoC の後） |
| FOL-003 | GitHub ADR-0038（運用者のアクセス） | data-model.md 2.3 節（「運用者は break-glass」）、ADR-0028・0031 の書き方を JIT の形に | 解決（2026-10-25、ADR の承認と同時に直した） |
| FOL-004 | Notion ADR-0034（プランと権利） | data-model/global.md の権利の名前（`guest_limit` など）、api-and-integrations.md 5 節の 600 回の対象の書き方 | 解決（2026-10-25、ADR の承認と同時に直した。`workspace_entitlements` の表も定義した） |
| FOL-005 | Salesforce ADR-0064（Web からのリードのフォーム）と ADR-0065（本家からの移行）。どちらも 2026-10-25 に承認 | orgs-users-and-auth.md（ログインできないフォームの利用者、`set_audit_fields_on_import`）、governor-limits.md（`alloc.web_form_submissions`）、automation-flows.md（`$Origin` の `web_form`）、infrastructure.md（`forms.` のホスト） | 解決（2026-10-25：4 文書に反映した） |
| FOL-006 | Datadog ADR-0068（他の道具からの移行） | monitors-and-alerting.md に、取り込んだモニターと移行の待ちのダウンタイムを書く（変換器を作る E17 の後で足りる） | 待ち（ADR は 2026-10-25 に承認） |
| FOL-007 | X ADR-0064（本人のデータの書き出し。2026-10-25 に承認） | data-model/users-and-accounts.md の `data_export_requests` に目録のバージョンの列を足す | 解決（2026-10-25：catalog_version の列を足した） |
| FOL-008 | Gmail ADR-0044（安全な HTML の描画） | 浄化の許可の一覧に `lang`・`dir`・表の `role`・`scope`・`headers`・`abbr` を足す提案（web-client.md 17 節の持ち越し）。Dev とセキュリティの判断 | 解決（2026-10-25、推奨で決めた：lang・dir・scope・headers・abbr を許し、role は presentation と none だけ） |
| FOL-009 | 全題材 | primer の「読む順」に、今回足した文書（design-log.md、Dropbox の web-client.md など）が載っていない | 解決（2026-10-25：全題材の読む順に design-log.md、Dropbox に web-client.md を足した） |
| FOL-010 | 全題材 | architecture/README.md の 4 節（技術スタック）の多くに「エージェントにとっての理由」の列がない（[agents.md](agents.md) の 4 節） | 解決（2026-10-25：20 題材の 4 節に列を足した。GitHub・Notion・X は根拠がなく「—」。FOL-012 を参照） |
| FOL-011 | Workday payroll-engine.md 4.2 節（DOC-019） | 会社ごとの期限の設定（勤怠の締め、入力の固定、`released` の期限）を、data-model/payroll.md の `pay_groups` に列として足す。勤怠の締めと入力の固定に既定値を置くか（PM・Ops） | 待ち |
| FOL-012 | GitHub・Notion・X の ADR-0001 | 技術の選定に「エージェントにとっての理由」が書かれていない（README の 4 節の列が「—」）。書くなら ADR-0001 に注記で足す（Dev） | 待ち |
