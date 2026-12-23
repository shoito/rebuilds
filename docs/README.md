# docs（リポジトリ共通）

題材によらない、開発の進め方の文書。題材ごとの設計は `systems/<name>/docs/` にある。

| 場所 | 内容 |
| --- | --- |
| （方針） | このリポジトリは設計の記録に限る。実装は題材ごとの開発リポジトリで行う（[ADR-0005](decisions/0005-design-record-repository.md)）。設計の約束を確かめる小さなモデルは、例外としてここに置く（[ADR-0012](decisions/0012-runnable-models-of-core-claims.md)） |
| [open-decisions.md](open-decisions.md) | 保留中の判断と食い違い：承認待ちの ADR と法務の確認待ち（自動）、PM の判断待ち、文書の食い違い、ADR の承認の後に直す文書 |
| [agents.md](agents.md) | AI エージェントの観点の、題材をまたいだまとめ：任せないこと、誤りを止める仕組み、確認ループと eval、技術の選定 |
| [patterns.md](patterns.md) | 題材をまたぐパターンの索引：テーマごとに、どの題材のどの ADR から読むか。読む順の道筋 |
| [breaking.md](breaking.md) | 壊れる順番の型：約束が破れる順番を 18 の型に分けた一覧。設計の見直しで、上から当てるために使う |
| [process.md](process.md) | 開発プロセス：成果物、ロールと持ち主、段と承認、規模に応じた経路、要件の書き方、衝突の防止、品質、運用 |
| [project-management.md](project-management.md) | GitHub の Issue・Projects・Actions での回し方：正本の分担、Issue の種類、ラベル、Projects の項目、自動化、エージェントの関わり方 |
| [decisions/](decisions/README.md) | リポジトリ共通の ADR（プロセスの採用、ブランチモデル、計画の置き場所、エージェントの PR、設計の記録への限定、本家の名前と実装を使わない規則、前提知識の資料の公開、文書の検査の道具） |
| [templates/](templates/README.md) | 各成果物のテンプレート |
