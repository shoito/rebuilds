# Dropbox の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Dropbox の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/dropbox/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 本質、MVP の範囲、守るべき振る舞い、成功基準、やらないこと、法務の確認待ち | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、主な決定、統合の決定、19 の領域の文書 | Dev |
| [architecture/data-model.md](architecture/data-model.md)、[architecture/data-model/](architecture/data-model/) | データモデルの正本：規約、ER 図、表の一覧（列・キー・索引・CHECK・RLS・保持・量）、DB の外の置き場所、端末の SQLite、横断的な不変条件 | Dev |
| [decisions/](decisions/README.md) | ADR の一覧 | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、決定的な同期のシミュレーター、ファイルシステムのエッジケースの試験、耐久性の確認、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリース、アラートと手順、作成済みの手順（インシデント、デプロイとロールバック、災害復旧、一斉の削除・ランサムウェアからの回復） | Ops |

これから作る文書：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/` の残りの手順 | [runbooks/README.md](runbooks/README.md) の 6 節の「計画の runbook」 | Ops |
| `primer/index.html` | 前提知識の資料（内容で区切る分割、3 つのツリーの同期、File Provider と Cloud Files API、Unicode の正規化）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
