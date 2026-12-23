# CrowdStrike の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は CrowdStrike の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、成功の基準、制約、やらないこと、法務の確認待ち、PM の判断待ち、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の形、規模の段階、費用、非機能要件、技術スタック、リスク、領域の文書の一覧 | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、テストの構成、確認ループと eval、本番での判定 | QA |
| [roadmap.md](roadmap.md) | 進め方、Epic と Story、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限とフラグ、リリース、アラートと手順 | Ops |
