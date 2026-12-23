# VS Code の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装はこの題材の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。読む順は、intent.md → architecture/README.md → 主な ADR（0001・0003・0006・0008・0012）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L8）、PM の判断待ち（P1〜P14）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主な流れ、本家の形と意図した違い、規模の段階（S1〜S3）、費用のモデル、非機能要件、技術スタック、主な決定、リスク、領域の文書の一覧、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0089。空きは 5 つ。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、打鍵の計測、毒の拡張、異常終了の注入、拒否の側の試験、確認ループと eval | QA |
| [roadmap.md](roadmap.md) | Epic と Story、依存の図、エージェントに任せないこと、延期の一覧 | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限、リリース、アラートと手順、定期作業 | Ops |

領域の文書（18 本。範囲と ADR の番号は [architecture/README.md](architecture/README.md) の 7 節）：

| まとまり | 文書 |
| --- | --- |
| 編集の核と画面 | [editor-core](architecture/editor-core.md)、[rendering-and-input](architecture/rendering-and-input.md)、[syntax-highlighting](architecture/syntax-highlighting.md)、[workbench-and-settings](architecture/workbench-and-settings.md) |
| ファイルと失わない編集 | [workspace-and-files](architecture/workspace-and-files.md)、[durability-and-recovery](architecture/durability-and-recovery.md)、[git](architecture/git.md) |
| 他人のコード | [extension-host-and-api](architecture/extension-host-and-api.md)、[language-features](architecture/language-features.md)、[terminal](architecture/terminal.md)、[security-and-workspace-trust](architecture/security-and-workspace-trust.md) |
| AI の編集 | [ai-agent-editing](architecture/ai-agent-editing.md) |
| 配ることとサービス | [extension-registry](architecture/extension-registry.md)、[app-update-and-delivery](architecture/app-update-and-delivery.md)、[infrastructure](architecture/infrastructure.md)、[telemetry-and-observability](architecture/telemetry-and-observability.md) |
| 測ることと試すこと | [performance-and-capacity](architecture/performance-and-capacity.md)、[testing-and-simulation](architecture/testing-and-simulation.md) |
| データモデル | [data-model](architecture/data-model.md)（手元の置き場、Aurora、署名の境界、計測。領域ごとの 11 本は `data-model/`） |
| 決めた経緯 | [design-log](architecture/design-log.md) |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `primer/index.html` | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
