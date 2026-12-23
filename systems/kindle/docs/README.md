# Kindle の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は Kindle の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、制約、やらないこと、法務の確認待ち（L1〜L14）、PM の判断待ち（P1〜P14）、PoC、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の形と意図した違い、規模の段階（S1〜S3）、費用のモデル、非機能要件、技術スタック、主な決定、リスク、領域（17）と ADR の番号の範囲、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0013。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質の目標とリスク、テストの構成、領域ごとの重点、AI 自体の品質、本番での検証、Epic ごとの合否基準 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、依存、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、リリースとロールバック、アラートと手順、定期作業 | Ops |

## これから作る文書

| 文書 | 工程 |
| --- | --- |
| `architecture/` の領域の文書（[architecture/README.md](architecture/README.md) の 7 節） | 工程 2 |
| `architecture/design-log.md` | 工程 3 |
| `architecture/data-model.md`・`architecture/data-model/` | 工程 4 |
| `primer/index.html`（前提知識の資料） | 工程 5 |
