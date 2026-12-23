# Browser Run の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は Browser Run の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、やらないこと、法務の確認待ち（L1〜L10）、PM の判断待ち（P1〜P18）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の形と意図した違い、規模の段階（S1〜S3）、費用のモデル、非機能要件、技術スタック、領域の計画（18 本）、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0013。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質の戦略、攻めの試験、エージェントの確認ループ、eval | QA |
| [roadmap.md](roadmap.md) | Epic と Story、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリース、アラートと手順 | Ops |

## これから作る文書

- 領域の文書 18 本（[architecture/README.md](architecture/README.md) の 7 節）と、その ADR（0014〜0103 の範囲）
- 統合の記録（`architecture/design-log.md`）
- データモデル（`architecture/data-model.md`）
- 前提知識の資料（`primer/`）
