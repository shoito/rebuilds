# Kindle の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Kindle の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 問題、望む結果、MVP の範囲、守るべき振る舞い、成功基準、制約、やらないこと、法務の確認待ち（L1〜L15）、PM の判断待ち（P1〜P23）、PoC、出典 | PM |
| [architecture/](architecture/README.md) | 全体像、主要な流れ、本家の仕様と意図した違い、規模の段階（S1〜S3）、費用モデル、非機能要件、技術スタック、主な決定、リスク、領域（18）と ADR の番号の範囲、Epic。領域の文書は下の表 | Dev |
| [decisions/](decisions/README.md) | ADR の一覧（0001〜0083。空きの番号がある。どれも `proposed`） | Dev |
| [quality.md](quality.md) | 品質の目標とリスク、テストの構成、領域ごとの重点、AI 自体の品質、本番での検証、Epic ごとの合否基準 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、依存、エージェントに任せないこと、後回しにしたもの | PM |
| [runbooks/](runbooks/README.md) | SLI と SLO、リリースとロールバック、アラートと手順、定期作業 | Ops |

## 領域の文書

| 文書 | 答える問い |
| --- | --- |
| [position-model.md](architecture/position-model.md) | 本の中の場所をどう指し、改訂の後にどう移すか |
| [typesetting-engine.md](architecture/typesetting-engine.md) | どの端末でも同じ行にするには、どう組むか |
| [book-package-and-conversion.md](architecture/book-package-and-conversion.md) | 入稿から、文を落とさずにパッケージを作るには |
| [reader-app.md](architecture/reader-app.md) | 読む画面と端末の保管、古いアプリの扱い |
| [fixed-layout-and-manga.md](architecture/fixed-layout-and-manga.md) | 漫画の見開きと画像、先読み |
| [epaper.md](architecture/epaper.md) | 遅い画面とバッテリーで、どう読ませるか |
| [library-and-sync.md](architecture/library-and-sync.md) | 本棚と、位置・メモの同期 |
| [licensing-and-protection.md](architecture/licensing-and-protection.md) | 端末ごとのライセンス、発売の瞬間、なくした端末 |
| [reader-accounts.md](architecture/reader-accounts.md) | 端末をなくした読者に、本・端末・メモをいつ渡すか。1 台を回して使うとき |
| [revisions-and-withdrawals.md](architecture/revisions-and-withdrawals.md) | 改訂の届け方と、理由ごとの取り下げ |
| [publisher-portal-and-catalog.md](architecture/publisher-portal-and-catalog.md) | 作者と出版社の画面、権利の確認、値段、審査 |
| [subscription-and-payouts.md](architecture/subscription-and-payouts.md) | 読んだ量の数え方と、作者への分け方 |
| [search-and-dictionary.md](architecture/search-and-dictionary.md) | 本の中の検索と、辞書 |
| [speech-and-accessibility.md](architecture/speech-and-accessibility.md) | 読み上げソフトと「聞く」、表示の調整 |
| [privacy-and-regulatory-japan.md](architecture/privacy-and-regulatory-japan.md) | 読書の記録の保管と期間、日本の法令 |
| [security.md](architecture/security.md) | 脅威、アカウントの分け方、運用者の権限 |
| [infrastructure-and-capacity.md](architecture/infrastructure-and-capacity.md) | AWS の構成、発売の負荷、費用、大阪の DR |
| [observability-and-delivery.md](architecture/observability-and-delivery.md) | 計測、監視、CI のゲート、段階的な配布 |
| [data-model.md](architecture/data-model.md)・[data-model/](architecture/data-model/) | データモデルの正本：表と保存先、書き込み元、消した後に残るもの、同じ行から開く例 |
| [design-log.md](architecture/design-log.md) | 工程ごとに解いた食い違いと、事実の確認、データモデルに渡す項目 |
| [primer/index.html](primer/index.html) | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） |
