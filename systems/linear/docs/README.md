# Linear の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は Linear の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/linear/docs/primer/index.html)（図解つき）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 本質、MVP の範囲、守るべき振る舞い、成功の基準、やらないこと | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、領域ごとの設計 | Dev |
| [decisions/](decisions/README.md) | ADR の一覧 | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、収束の性質ベーステスト、オフラインと再送の試験、遅延の予算、漏れの経路、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、延期の一覧 | PM |
| [runbooks/](runbooks/README.md) | SLO、アラートと手順、リリース、訓練 | Ops |
