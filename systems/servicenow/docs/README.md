# ServiceNow の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は ServiceNow の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/servicenow/docs/primer/index.html)（図解つき）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 本質、MVP の範囲、守るべき振る舞い、成功の基準、やらないこと、法務の確認待ち | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、ADR の一覧、リスクと統合の決定、領域の文書（データモデルの索引は [data-model.md](architecture/data-model.md)） | Dev |
| [decisions/](decisions/README.md) | ADR の一覧 | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、テストのレベルと領域ごとの重点、シフトライト、AI の eval、Epic ごとの合否基準 | QA |
| [roadmap.md](roadmap.md) | Epic（E1〜E12 と E13 以降）と Story、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLO、アラートと手順、リリースの方針、訓練 | Ops |
