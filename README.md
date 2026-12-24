# rebuilds

既存のソフトウェア・システム・SaaS を、**AI（コーディングエージェント）を主な作り手として再構築するなら、どう設計し、どう作るか** を記録するリポジトリ。

> 非公式の思考実験です。各サービスの名前は題材を示すためにだけ使っており、各サービスの運営会社とは関係ありません。公開されている情報をもとに「作り直すなら」を考えたもので、本家の実際の作りとは異なります。

**はじめての方へ**：[Slack のページ](https://shoito.github.io/rebuilds/systems/slack/lab/)か [Stripe のページ](https://shoito.github.io/rebuilds/systems/stripe/lab/)で、設計を自分の手で壊してみると入りやすい（各 5 分）。30 の題材のどれにも同じようなページがあり、[公開サイト](https://shoito.github.io/rebuilds/)の問いの一覧から選べる。

実際の開発は、題材ごとの開発リポジトリで行う（[ADR-0005](docs/decisions/0005-design-record-repository.md)）。

開発プロセスは Anthropic の [AI-Native SDLC Playbook](https://claude.com/blog/the-ai-native-sdlc-playbook) の intent → spec → plan を骨格にしている。そこへ Kiro の EARS 記法と要件 ID、OpenSpec の正本／差分の分離、MADR 形式の ADR を組み合わせた。これらの言葉は、[共通の前提知識](https://shoito.github.io/rebuilds/docs/primer/index.html)の「開発の流れ」「ADR」「要件の書き方」で図解している。詳細は [docs/process.md](docs/process.md)、採用の理由は [ADR-0001](docs/decisions/0001-adopt-ai-native-lifecycle.md) にある。

## 前提知識の資料

題材ごとに、設計の文書を読む前に要る知識をまとめた資料を、GitHub Pages で公開している。資料表示とスライド表示を切り替えられる（[ADR-0008](docs/decisions/0008-primers-on-github-pages.md)）。

- 入口：<https://shoito.github.io/rebuilds/>
- 共通の前提知識：[docs/primer/index.html](docs/primer/index.html)
- 書き方：[docs/primer/AUTHORING.md](docs/primer/AUTHORING.md)
- 人の判断を待っているもの（承認待ちの ADR、PM・法務の判断待ち、文書の食い違い）：[docs/open-decisions.md](docs/open-decisions.md)
- AI エージェントを主な作り手にする設計の、題材をまたいだまとめ：[docs/agents.md](docs/agents.md)（任せないこと、誤りを止める仕組み、確認ループと eval、技術の選定）
- テーマ別の索引と読む順の道筋：[docs/patterns.md](docs/patterns.md)（台帳、ステートマシン、ファンアウト、同期など、どの題材から読むか）
- 約束が破れる順番の型：[docs/breaking.md](docs/breaking.md)（30 の題材で見つけた穴を 18 の型に分け、例、直し方、試せるページを付けた一覧）

## 題材

| 題材 | ジャンル | 主な論点 | 状態 |
| --- | --- | --- | --- |
| [Slack](systems/slack/) | チャット | リアルタイム配信、メッセージ順序、既読管理、検索 | 設計済み |
| [Stripe](systems/stripe/) | 決済 | 冪等性、台帳（二重記入簿記）、Webhook 配信、カード情報の隔離（PCI DSS） | 設計済み |
| [GitHub](systems/github/) | Git ホスティング | Git ストレージと複製、PR / レビュー、CI（Actions）、コード検索 | 設計済み |
| [Notion](systems/notion/) | ドキュメント / DB | ブロックモデル、共同編集（CRDT）、権限、シャーディング | 設計済み |
| [Auth0](systems/auth0/) | 認証基盤（CIAM） | OAuth / OIDC、MFA とパスキー、攻撃の防御、テナントの隔離 | 設計済み |
| [Figma](systems/figma/) | デザインツール | 中央の権威サーバーでの共同編集、WebGL / WASM での描画、巨大なドキュメント | 設計済み |
| [Zoom](systems/zoom/) | ビデオ会議 | WebRTC、SFU、帯域の推定、低遅延、録画 | 設計済み |
| [Uber](systems/uber/) | 配車のマーケットプレイス | マッチング、地理空間の索引、動的な料金、リアルタイムの位置 | 設計済み |
| [Linear](systems/linear/) | イシュー管理 | ローカルファーストの同期エンジン、オフライン、キーボード中心の即時の操作 | 設計済み |
| [Salesforce](systems/salesforce/) | CRM プラットフォーム | メタデータ駆動のマルチテナント、レコードの共有モデル、宣言的な自動化 | 設計済み |
| [ServiceNow](systems/servicenow/) | IT サービス管理 | 継承するテーブル、ワークフローと SLA、CMDB の識別と照合 | 設計済み |
| [Workday](systems/workday/) | 人事・給与 | 有効日付のデータ、業務プロセス、日本の給与計算、マイナンバーの保護 | 設計済み |
| [X](systems/x/) | SNS | タイムラインのファンアウト、フォローのグラフ、おすすめの順位付け、検索とトレンド、モデレーション | 設計済み |
| [Google カレンダー](systems/google-calendar/) | 予定管理 | 繰り返しの予定とタイムゾーン、招待（iTIP / iMIP）、空き時間と会議室、CalDAV と差分同期、リマインダー | 設計済み |
| [Dropbox](systems/dropbox/) | ファイル同期 | 同期エンジンと衝突の解決、内容で区切るブロックと重複の排除、名前空間と共有、バージョンと復元、オンデマンドのファイル | 設計済み |
| [Datadog](systems/datadog/) | 監視・オブザーバビリティ | 大量の取り込み、自前の時系列 DB、ログの保存と検索、テールサンプリング、モニターの評価 | 設計済み |
| [Shopify](systems/shopify/) | EC 基盤 | フラッシュセールの在庫と売り越しの防止、チェックアウトと注文の一意、ポッドのシャーディング、テーマの言語、拡張のサンドボックス | 設計済み |
| [YouTube](systems/youtube/) | 動画配信 | 変換とラダー、ABR と CDN、低遅延のライブ、視聴回数の確定、著作物の照合 | 設計済み |
| [Gmail](systems/gmail/) | メール | 受信と送信の MTA と送信の評判、SPF・DKIM・DMARC、迷惑メールの選別と通信の秘密、ラベルとスレッド、JMAP と IMAP の同期 | 設計済み |
| [メルカリ](systems/mercari/) | C2C マーケットプレイス | 一品の購入の一回性、預かりと売上金の台帳、匿名の配送、保存した検索、偽ブランドの検知 | 設計済み |
| [Airbnb](systems/airbnb/) | 宿泊のマーケットプレイス | 日付の範囲の空室の検索、二重予約の防止、民泊の 180 日の上限、多通貨の決済とホストへの送金、双方向のレビュー | 設計済み |
| [Coinbase](systems/coinbase/) | 暗号資産の取引所 | 板とマッチングエンジン、ホット・コールドのウォレットと鍵、台帳と分別管理、チェーンの確定とリオーグ、日本の法令（資金決済法・犯収法・トラベルルール） | 設計済み |
| [Netskope](systems/netskope/) | セキュリティサービスエッジ（SSE） | 障害の時の開け閉め、TLS の復号とテナントの CA、通り道と PoP、ポリシーの判定、インラインの CASB と DLP、テナントの隔離 | 設計済み |
| [VS Code](systems/vscode/) | コードエディタ | 打鍵の経路と遅れの予算、拡張の隔離と権限、失わない編集、LSP の古い応答、拡張と更新のサプライチェーン、AI エージェントの編集 | 設計済み |
| [App Store](systems/app-store/) | アプリのストア | 公開した後の悪いアプリの停止と戻し、署名の鎖、審査での自動と人の分担、差分の配信、購入と権利、定期購入、開発者への支払いと税 | 設計済み |
| [Browser Run](systems/browser-run/) | AI エージェント向けのクラウドのブラウザ | 信頼できないブラウザの隔離（microVM）、使い捨てとプール、CDP の中継、送り先の制御、秘密と人への引き渡し、プロンプトインジェクション、クローラーの名乗り、計測 | 設計済み |
| [Bitwarden](systems/bitwarden/) | パスワードマネージャー | 鍵の階層とサーバーが知らないこと、パスワードを渡さないログイン、嘘をつくサーバーへの備え、共有と脱退、運用者が読めないままの回復、自動入力とパスキー、クライアントの配布への信用 | 設計済み |
| [Kindle](systems/kindle/) | 電子書籍（買う・読む・出す） | 端末と文字の大きさをまたぐ位置、日本語の組版、同期、本の権利の保護、改訂と取り下げ、読まれた量での支払い、漫画と電子ペーパー | 設計済み |
| [CrowdStrike](systems/crowdstrike/) | 端末の検知と対応（EDR） | 壊さない配り方、端末のセンサー、端末とクラウドの検知、自動の対応の上限、強い権限の守り | 設計済み |
| [UNIX 系 OS](systems/unix-like/) | OS（カーネル） | 起動と仮想化の場、プロセスとスケジューラ、仮想記憶、ジャーナルつきのファイルシステム、POSIX の適合の試験 | 設計済み |

「設計済み」は、intent・アーキテクチャ・ADR・quality・runbooks・roadmap がそろい、公式の資料での事実の確認と、文書の間の整合の見直しを終えた状態を指す。法務の確認待ちの事項と、PoC・計測で確かめる事項は、各題材の文書に残している。

## 構成

```
.
├── AGENTS.md                  # エージェント向けの共通ルール（CLAUDE.md は symlink）
├── .claude/                   # Skill（new-subject・adr・design-review）とフックの設定
├── scripts/                   # 文書の検査（npm run check）と ADR の一覧の生成（ADR-0009）、モデルの検査（ADR-0012）
├── index.html                 # GitHub Pages の入口
├── .github/                   # CODEOWNERS、PR テンプレート
├── docs/
│   ├── process.md             # 開発プロセス（方法論）の定義
│   ├── patterns.md            # 題材をまたぐパターンの索引と読む順
│   ├── agents.md              # AI エージェントの観点の、題材をまたいだまとめ
│   ├── breaking.md            # 約束が破れる順番の型と、直し方
│   ├── open-decisions.md      # 保留中の判断と食い違いの一覧
│   ├── project-management.md  # GitHub での回し方
│   ├── templates/             # 各成果物のテンプレート
│   ├── primer/                # 共通の前提知識の資料と、資料の CSS・JS
│   ├── lab/                   # どの題材のモデルとページでも使う部品（起こりうる順番を全部試す、読む人が順番を選ぶ）
│   └── decisions/             # リポジトリ共通の ADR
└── systems/<name>/            # 題材ごとの設計
    ├── AGENTS.md              # 題材固有のルール
    ├── lab/                   # 芯の問いを確かめる小さなモデルと、読む人が壊せるページ（ADR-0012）
    └── docs/
        ├── intent.md          # なぜ・何を作るか（PM）
        ├── architecture/      # 全体像と領域ごとの設計（Dev）
        ├── decisions/         # ADR（Dev）
        ├── quality.md         # 品質戦略（QA）
        ├── runbooks/          # SLO、リリース、障害対応（Ops）
        ├── roadmap.md         # Epic と Story（PM）
        ├── primer/            # 前提知識の資料（HTML、GitHub Pages）
        ├── specs/             # 開発リポジトリへ移す予定（ADR-0005）
        └── changes/           # 開発リポジトリへ移す予定（ADR-0005）
```

実装のコード、`specs/`（正本）、`changes/`（変更ごとの spec・plan）、CI、IaC は、題材ごとの開発リポジトリに置く。`lab/` のモデルは、設計の約束を確かめるためのもので、製品の実装ではない。

## 新しい題材の始め方

1. `systems/<name>/docs/` に、テンプレートから `intent.md` を作る。
2. `architecture/README.md`、`quality.md`、`roadmap.md`、`runbooks/README.md` を書き、主要な決定を ADR にする。
3. 開発リポジトリを作り、最初の Epic の最初の変更を、そこの `changes/YYMMDD-<slug>/` に作る。
