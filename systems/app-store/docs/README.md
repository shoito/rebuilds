# App Store の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、法務の確認待ち（L1〜L15）、PM の判断待ち（P1〜P12）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の形と違い、端末との契約、規模の段階、費用、非機能要件、領域の計画 | Dev |
| [decisions/](decisions/README.md) | ADR（0001〜0013。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、領域ごとの重点、テスト計画 | QA |
| [roadmap.md](roadmap.md) | 進め方の原則、Epic と Story、依存、エージェントに任せないこと | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、リリース、アラートと手順、定期作業 | Ops |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `architecture/<領域>.md` | 19 の領域の文書（[architecture/README.md](architecture/README.md) の 7 節）。工程 2 | Dev |
| `architecture/data-model.md` | データモデルの正本。工程 4 | Dev |
| `primer/index.html` | 前提知識の資料。工程 5 | Dev |
