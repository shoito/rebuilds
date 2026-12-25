# Gmail の設計ドキュメント

入口。このリポジトリには設計文書だけを置き、実装は Gmail の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../../docs/decisions/0005-design-record-repository.md)）。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。読み手の順は、intent.md → architecture/README.md → 主な ADR → 気になる領域の文書。

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 本質、MVP の範囲、守るべき振る舞い、成功基準、やらないこと、法務の確認待ち | PM |
| [architecture/](architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、主な決定と統合の決定、領域の文書 22 本、[データモデル](architecture/data-model.md)（正本。規約、全体の ER 図、受信の流れ、不変条件） | Dev |
| [architecture/data-model/](architecture/data-model/) | 領域ごとの表の一覧（列・制約・索引・RLS・パーティション・保持・量）と ER 図、Aurora の外の置き場所と形式（blob v1、パック、セグメント v1、スプール、Valkey、SQS、状態の文字列と ID） | Dev |
| [decisions/](decisions/README.md) | ADR の一覧 | Dev |
| [quality.md](quality.md) | 品質戦略、リスク、MIME と SMTP のファジング、認証の相互運用試験、スレッド化の性質、選別の評価セット、同期の収束、耐久性の確認、テスト計画 | QA |
| [roadmap.md](roadmap.md) | Epic と Story、延期リスト | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリース、アラートと手順、IP のブロックリストと到達性の障害。核の手順 7 本（インシデント、デプロイ、DR、IP の掲載、迷惑メールの急増、乗っ取り、配送の滞り） | Ops |

これから作る文書：

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| `runbooks/` の計画の手順 | [runbooks/README.md](runbooks/README.md) の 4 節で「計画」としたもの | Ops |
| `primer/index.html` | 前提知識の資料（SMTP の配送と DSN、SPF・DKIM・DMARC・ARC、送信のレピュテーション、迷惑メールの選別、スレッド化、IMAP の CONDSTORE・QRESYNC と JMAP）（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
