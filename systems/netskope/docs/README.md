# Netskope の設計ドキュメント

入口。このリポジトリには設計の文書だけを置き、実装は Netskope の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功の基準、利用者、制約、やらないこと、法務の確認待ち（L1〜L9）、PM の判断待ち（P1〜P7）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像（データプレーンと制御の面）、主要な流れ、本家の形と意図した違い、規模の段階（S1〜S3）、費用のモデル、非機能要件、技術スタック、主な決定、リスク、領域の文書の計画（19 本）と ADR の番号の範囲、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0013。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、障害の時の決定表・テナントの分離・復号しない規則・ポリシーの参照の実装・DLP の試験のベクトル、模型、確認ループと eval | QA |
| [roadmap.md](roadmap.md) | 進め方の原則、walking skeleton、Epic と Story、Epic の依存の図、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、上限とフラグ、リリース、アラートと手順（作ったもの 6 本と計画）、定期作業 | Ops |

これから作る文書（まだない）：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `architecture/<area>.md` | [architecture/README.md](architecture/README.md) の 7 節の 19 本（工程 2） | Dev |
| `architecture/design-log.md` | 工程ごとの「決定」の記録（工程 3 の統合から） | Dev |
| `architecture/data-model.md`・`architecture/data-model/` | データモデルの正本（工程 4） | Dev |
| `runbooks/` の計画の手順 | [runbooks/README.md](runbooks/README.md) の 4 節の「計画のもの」 | Ops |
| `primer/index.html` | 前提知識の資料（プロキシと TLS の復号、CA と証明書の信頼、SSE の通り道と PoP、フェイルオープンとフェイルクローズ、SaaS のインスタンスと操作、DLP の照合、通信の秘密と従業員のモニタリングの枠組み）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
