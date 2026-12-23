# VS Code の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装はこの題材の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。読む順は、intent.md → architecture/README.md → 主な ADR（0001・0003・0006・0008・0012）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L8）、PM の判断待ち（P1〜P10）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主な流れ、本家の形と意図した違い、規模の段階（S1〜S3）、費用のモデル、非機能要件、技術スタック、主な決定、リスク、領域の文書の計画、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0013。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、打鍵の計測、毒の拡張、異常終了の注入、拒否の側の試験、確認ループと eval | QA |
| [roadmap.md](roadmap.md) | Epic と Story、依存の図、エージェントに任せないこと、延期の一覧 | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限、リリース、アラートと手順、定期作業 | Ops |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `architecture/` の領域の文書 | [architecture/README.md](architecture/README.md) の 7 節の 18 本 | Dev |
| `architecture/design-log.md` | 決めた経緯（統合の工程から） | Dev |
| `architecture/data-model.md`・`data-model/` | レジストリの Aurora の表、手元の状態と記録の形 | Dev |
| `primer/index.html` | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
