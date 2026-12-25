# Mercari の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Mercari の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L13）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、本家の仕様と意図した違い、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、主な決定、リスク、統合の決定と残る未解決事項、領域の文書（21 本）、Epic | Dev |
| [architecture/data-model.md](architecture/data-model.md)・[architecture/data-model/](architecture/data-model/) | データモデルの正本：規約、146 表の一覧（列・制約・索引・RLS・パーティション・保持・量）と ER 図、購入から振込までの流れ、横断的な不変条件、Aurora の外の置き場所と外部の形式、`legal.*` の一覧 | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0079。番号の空きは architecture の 5 節） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、二重販売なし・台帳の貸借の一致・振り替えの重複防止のプロパティベーステスト、ステートマシンの期限の試験、配送の Webhook の競合の試験、偽ブランドの分類器の評価セット、人気の商品の負荷試験、性質と決定表の一覧、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、エージェントに任せないこと、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限とフラグ、リリース、アラートと手順（作ったもの 7 本と計画）、人気の商品と大型キャンペーンの日の運用 | Ops |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/` の計画の手順 | [runbooks/README.md](runbooks/README.md) の 4 節の「計画のもの」 | Ops |
| `primer/index.html` | 前提知識の資料（C2C の預かりと複式簿記、一品の一回の購入、期限付きのステートマシン、日本語の検索と保存した検索の照合、匿名配送、分類器と人の審査、資金決済法の 3 つの枠組み）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
