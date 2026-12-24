# CrowdStrike の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は CrowdStrike の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、成功の基準、制約、やらないこと、法務の確認待ち（L1〜L9）、PM の決定と判断待ち（P1〜P44。待ちは P37 だけ）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の形、規模の段階、費用、非機能要件、技術スタック、リスク、領域の文書（16 本）の一覧 | Dev |
| [primer/index.html](primer/index.html) | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
| [architecture/design-log.md](architecture/design-log.md) | 工程ごとの「決定」の記録（統合、データモデル） | Dev |
| [architecture/data-model.md](architecture/data-model.md)・[data-model/](architecture/data-model/) | データモデルの正本。表の目録、ER 図、主な道筋、不変条件、領域ごとの列（8 本） | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0073。0025・0030・0035・0040・0062・0065 は空き。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、テストの構成、性質と決定表の ID の一覧、確認ループと eval、本番での判定 | QA |
| [roadmap.md](roadmap.md) | 進め方、Epic と Story、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限とフラグ、リリース、アラートと手順（7 本）、定期作業 | Ops |

領域の文書（16 本。[architecture/README.md](architecture/README.md) の 7 節）：[sensor-windows](architecture/sensor-windows.md)、[sensor-macos](architecture/sensor-macos.md)、[sensor-core-and-resilience](architecture/sensor-core-and-resilience.md)、[detection-content](architecture/detection-content.md)、[content-and-sensor-rollout](architecture/content-and-sensor-rollout.md)、[telemetry-pipeline-and-search](architecture/telemetry-pipeline-and-search.md)、[cloud-detection-and-incidents](architecture/cloud-detection-and-incidents.md)、[response-and-isolation](architecture/response-and-isolation.md)、[admin-console-and-investigation](architecture/admin-console-and-investigation.md)、[identity-and-device-enrollment](architecture/identity-and-device-enrollment.md)、[security](architecture/security.md)、[regulatory-and-privacy-japan](architecture/regulatory-and-privacy-japan.md)、[observability](architecture/observability.md)、[capacity](architecture/capacity.md)、[infrastructure](architecture/infrastructure.md)、[delivery](architecture/delivery.md)

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/legal-request.md` | 照会の手順（法務の確認待ち：L8 の後） | Ops、法務 |
