# Browser Run の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Browser Run の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、やらないこと、法務の確認待ち（L1〜L11）、PM の決定（P1〜P24。待ちはない）、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の仕様と意図した違い、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、領域の文書一覧（18 本）、Epic | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0102 の範囲。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質戦略、攻撃テスト、エージェントの確認ループ、eval | QA |
| [roadmap.md](roadmap.md) | Epic と Story、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリース、アラートと手順 | Ops |

## 領域の文書

| 文書 | 内容 |
| --- | --- |
| [isolation.md](architecture/isolation.md) | VM、jailer、VM のネットワーク、`guest-agent`、ホストの身元と隔離 |
| [pool-and-capacity.md](architecture/pool-and-capacity.md) | ウォームプールの VM、補充、ホストの選択、容量と AZ の喪失 |
| [session-lifecycle.md](architecture/session-lifecycle.md) | セッションのステートマシン、待ち時間、寿命、drain、ホストの喪失 |
| [browser-supply-and-patching.md](architecture/browser-supply-and-patching.md) | Chromium のビルド、起動の設定、修正の時計 |
| [cdp-gateway.md](architecture/cdp-gateway.md) | CDP の命令の表、効果、流量、互換 |
| [mcp-and-agent-safety.md](architecture/mcp-and-agent-safety.md) | MCP のツール、`snapshot`、強制の承認、接続の設定 |
| [quick-actions.md](architecture/quick-actions.md) | 1 回だけの操作、構造化の抽出 |
| [files.md](architecture/files.md) | ダウンロードとアップロード、検査、受け渡し |
| [egress-control.md](architecture/egress-control.md) | 送信先の判定、許可リスト、例外の許可、送信元 IP |
| [secrets.md](architecture/secrets.md) | シークレットの登録と差し込み、漏れの経路 |
| [live-view-and-handoff.md](architecture/live-view-and-handoff.md) | ライブビュー、操作権、引き渡し |
| [recording.md](architecture/recording.md) | 操作の記録、画面の記録、マスクし、消去 |
| [crawler.md](architecture/crawler.md) | ジョブ、robots.txt、速さ、名乗り |
| [tenancy-and-access.md](architecture/tenancy-and-access.md) | テナント、役割、API キー、接続トークン、監査 |
| [metering-and-billing.md](architecture/metering-and-billing.md) | 使用量、同時実行数、不足の段階、請求の行 |
| [abuse-and-legal.md](architecture/abuse-and-legal.md) | 悪用の信号と措置、申し出、照会、`legal.*` の一覧 |
| [infrastructure.md](architecture/infrastructure.md) | アカウント、ネットワークの経路、ホストの入れ替え、大阪 |
| [observability-and-release.md](architecture/observability-and-release.md) | 計測、監視、段階の合否、緩める変更 |
| [data-model.md](architecture/data-model.md)・[data-model/](architecture/data-model/) | データモデル：置き場所、規約、一覧、表の列、ER 図、流れ、不変条件、破られた VM が動かせる保存先 |
| [design-log.md](architecture/design-log.md) | 統合の記録：解いた食い違い、判断に回したもの、事実の確認、データモデルに渡す項目 |
| [primer/index.html](primer/index.html) | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） |
