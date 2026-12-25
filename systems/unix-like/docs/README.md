# UNIX 系 OS の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装はこの題材の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/unix-like/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L3）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、本家の仕様と意図した違い、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、主な決定、リスク、領域の文書の計画、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧 | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、POSIX の適合性テスト、Linux との差分テスト、落ちても壊れないことの試験（電源断の注入）、プロパティベーステスト、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、エージェントに任せないこと、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、リリースと切り戻し、アラートと手順、パニックの調べ方、ディスクの破損からの回復 | Ops |
| [architecture/](architecture/README.md) の領域の文書 | 7 節の 16 の領域（起動、メモリ、プロセス、システムコール、シグナル、ファイルシステム、装置、端末、マルチコア、ネットワーク、セキュリティ、ユーザーランド、観測、リリース、適合性テスト、容量） | Dev |
| [architecture/design-log.md](architecture/design-log.md) | 決めた経緯 | Dev |
| [architecture/data-model.md](architecture/data-model.md)・[data-model/](architecture/data-model/on-disk-filesystem.md) | ディスク上の形式、カーネルの主な表、ホストの記録の正本 | Dev |
| [primer/index.html](primer/index.html) | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
