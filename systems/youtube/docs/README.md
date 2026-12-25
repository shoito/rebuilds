# YouTube の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は YouTube の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/youtube/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、MVP の範囲、守るべき振る舞い、成功基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L10）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、主な決定、統合の決定、リスク、領域の文書 22 本、データモデルの正本（[data-model.md](architecture/data-model.md) と [data-model/](architecture/data-model/)。142 表の一覧と ER 図、置き場所、形式）、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0071） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、ゴールデン動画の適合と VMAF、ABR のネットワークの記録での模擬、視聴回数の不正の試験、指紋の適合率と再現率、ライブの遅延の試験、耐久性の確認、性質と決定表の一覧、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限、リリース、アラートと手順（作成済み 7 本と計画）、CDN の障害、人気の急上昇への備え | Ops |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/` の計画の手順 | [runbooks/README.md](runbooks/README.md) の 4 節の「計画」の行 | Ops |
| `primer/index.html` | 前提知識の資料（コーデックとビットレートのラダー、VMAF、CMAF と HLS・DASH、ABR、CDN の多層のキャッシュ、LL-HLS、音声・映像の指紋）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
