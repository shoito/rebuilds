# Uber の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Uber の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 本質、日本での運営の形、MVP の範囲、守るべき振る舞い、法務の確認待ち（L1〜L9） | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、ADR の一覧、リスクと未解決事項、決定の経緯（design-log.md）、領域の一覧、Epic | Dev |
| [architecture/data-model.md](architecture/data-model.md) | データモデルの正本（規約、ER 図、テーブルの定義は [data-model/](architecture/data-model/)、不変条件、位置の置き場所の一覧） | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0043） | Dev |
| [quality.md](quality.md) | 品質目標とリスク、仕様レビューのゲート、テストのレベルと領域ごとの重点、再生・影のゲート、位置の漏洩テスト、DR の訓練の基準、本番での品質検証、Epic ごとの合否基準 | QA |
| [roadmap.md](roadmap.md) | Epic（E1〜E12 が MVP、E13〜E15 が S2）と Story、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリースと凍結、アラートと手順、定期作業と訓練 | Ops |
