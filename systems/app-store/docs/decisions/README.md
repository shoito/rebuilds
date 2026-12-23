# Decisions: App Store

App Store の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 基盤と技術の選び方 | proposed |
| [0002](0002-stopping-apps-after-release.md) | 公開の後にアプリを止める段と、端末への届け方 | proposed |
| [0003](0003-trust-chain-and-key-custody.md) | 開発者から端末までの署名の鎖と、鍵の置き方 | proposed |
| [0004](0004-review-pipeline-and-human-decisions.md) | 審査のステートマシンと、自動と人の分担 | proposed |
| [0005](0005-app-build-version-metadata-model.md) | アプリ・ビルド・バージョン・掲載情報の分け方 | proposed |
| [0006](0006-variant-delta-and-staged-distribution.md) | バリアント・差分・段階のリリースと、大きな配信 | proposed |
| [0007](0007-purchase-and-entitlement-model.md) | 購入と権利のモデル、領収の署名、オフラインの確認 | proposed |
| [0008](0008-subscription-lifecycle.md) | 時間で動く定期購入のライフサイクル | proposed |
| [0009](0009-money-ledger-tax-and-payouts.md) | 台帳・手数料・税・返金・開発者への支払い | proposed |
| [0010](0010-open-distribution-and-payment-routes.md) | ほかのストアと、ほかの支払いの道への開き方 | proposed |
| [0011](0011-search-ranking-and-review-integrity.md) | 検索・順位・レビューの正しさの守り方 | proposed |
| [0012](0012-privacy-and-minors.md) | 購入の履歴の扱い、開発者に見せる範囲、未成年の保護 | proposed |
| [0013](0013-agent-boundaries.md) | AI エージェントに任せる範囲 | proposed |
<!-- adr-index:end -->
