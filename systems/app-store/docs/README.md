# App Store の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、法務の確認待ち（L1〜L15）、PM の決定（P1〜P15。手数料率そのものは、L1 の結論の後に入れる）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の仕様と違い、端末との契約、規模の段階、費用、非機能要件、領域の一覧 | Dev |
| [decisions/](decisions/README.md) | ADR（0001〜0013 が土台、0014〜0103 が領域。空きの番号がある。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、領域ごとの重点、テスト計画 | QA |
| [roadmap.md](roadmap.md) | 進め方の原則、Epic と Story、依存、エージェントに任せないこと | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、リリース、アラートと手順、定期作業 | Ops |

領域の文書（ADR の範囲は [architecture/README.md](architecture/README.md) の 7 節）：

| まとまり | 文書 |
| --- | --- |
| 開発者と審査 | [developer-accounts](architecture/developer-accounts.md)、[app-catalog-and-submission](architecture/app-catalog-and-submission.md)、[automated-analysis](architecture/automated-analysis.md)、[review-pipeline](architecture/review-pipeline.md) |
| 署名、配信、停止 | [signing-and-keys](architecture/signing-and-keys.md)、[distribution](architecture/distribution.md)、[device-contract](architecture/device-contract.md)、[enforcement](architecture/enforcement.md) |
| 購入と家族 | [accounts-and-sign-in](architecture/accounts-and-sign-in.md)（買い手と開発者のサインイン、復旧）、[purchases-and-entitlements](architecture/purchases-and-entitlements.md)、[subscriptions](architecture/subscriptions.md)、[refunds-and-notifications](architecture/refunds-and-notifications.md)、[family-and-minors](architecture/family-and-minors.md) |
| お金と法令 | [pricing-tax-and-ledger](architecture/pricing-tax-and-ledger.md)、[developer-payouts](architecture/developer-payouts.md)、[openness](architecture/openness.md)、[compliance-japan](architecture/compliance-japan.md) |
| 見つけ方と運用 | [search-and-ranking](architecture/search-and-ranking.md)、[ratings-and-reviews](architecture/ratings-and-reviews.md)、[security-and-operations](architecture/security-and-operations.md) |
| データモデル | [data-model](architecture/data-model.md)（規約、マニフェスト、全体の ER 図、流れ、不変条件）と、領域ごとの [data-model/](architecture/data-model/) |
| 経緯 | [design-log](architecture/design-log.md) |
| 前提知識の資料 | [primer/index.html](primer/index.html)（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） |
