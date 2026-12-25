# Netskope の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Netskope の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L9）、PM の判断待ち（P1〜P31）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像（データプレーンとコントロールプレーン）、主要な流れ、本家の仕様と意図した違い、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、主な決定、リスク、領域の文書（19 本）と ADR の番号の範囲、Epic | Dev |
| [architecture/data-model.md](architecture/data-model.md)・[architecture/data-model/](architecture/data-model/) | データモデルの正本（コントロールプレーンの Aurora の 92 表、署名の境界の記録、PoP と端末のローカルの状態） | Dev |
| [architecture/design-log.md](architecture/design-log.md) | 工程ごとの「決定」の記録（統合、データモデル） | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0078。0052 は空き。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、障害時の決定表・テナント分離・復号しない規則・ポリシーの参照実装・DLP のテストベクトル、性質と決定表の ID の一覧、モデル、確認ループと eval | QA |
| [roadmap.md](roadmap.md) | 進め方の原則、walking skeleton、Epic と Story、Epic の依存の図、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限とフラグ、リリース、アラートと手順（作ったもの 6 本と計画）、定期作業 | Ops |

領域の文書（19 本。[architecture/README.md](architecture/README.md) の 7 節）：[steering-and-client](architecture/steering-and-client.md)、[pop-and-network](architecture/pop-and-network.md)、[inline-proxy](architecture/inline-proxy.md)、[tls-interception](architecture/tls-interception.md)、[policy-model-and-engine](architecture/policy-model-and-engine.md)、[admin-console-and-policy-lifecycle](architecture/admin-console-and-policy-lifecycle.md)、[url-categories-and-threat-protection](architecture/url-categories-and-threat-protection.md)、[saas-app-catalog-and-inline-casb](architecture/saas-app-catalog-and-inline-casb.md)、[dlp](architecture/dlp.md)、[identity-and-provisioning](architecture/identity-and-provisioning.md)、[event-logs-alerts-and-siem](architecture/event-logs-alerts-and-siem.md)、[tenant-isolation](architecture/tenant-isolation.md)、[availability-and-failure-modes](architecture/availability-and-failure-modes.md)、[regulatory-compliance-japan](architecture/regulatory-compliance-japan.md)、[security](architecture/security.md)、[observability](architecture/observability.md)、[capacity](architecture/capacity.md)、[infrastructure](architecture/infrastructure.md)、[delivery](architecture/delivery.md)。

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/` の計画の手順 | [runbooks/README.md](runbooks/README.md) の 4 節の「計画のもの」 | Ops |
| `primer/index.html` | 前提知識の資料（プロキシと TLS の復号、CA と証明書の信頼、SSE の経路と PoP、フェイルオープンとフェイルクローズ、SaaS のインスタンスと操作、DLP の照合、通信の秘密と従業員のモニタリングの枠組み）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
