# Browser Run

AI のエージェントと自動化のコードに、クラウドの上のブラウザを貸すサービス（以前の名前は Browser Rendering）を作り直す設計。中心の問いは「**AI に渡したブラウザが悪いページに乗っ取られたら、何を守れるか**」である。

- 答えの骨組み：ブラウザの中のものは信じない。1 つのセッションに 1 つの microVM を割り当て、1 回で捨てる。送信先・シークレット・操作権・計測・記録は、VM の外に置く。
- ブラウザは東京のベアメタルに置き、コントロールプレーンは、他の題材と同じ AWS 東京の基盤に置く。
- Chromium は、本家とは別の組織が作る第三者の部品として使う。この題材の核は、ブラウザの作り方ではなく、**信頼できないブラウザの貸し方**である（[ADR-0001](docs/decisions/0001-platform-and-stack.md)）。

主な論点：

1. 隔離：microVM・コンテナ・プロセスのどれを境界にするか。破られた段階ごとに何が残るか
2. 使い回しと捨て方：ウォームプールのブラウザの数と、待ち時間と費用
3. セッションの一生：再接続、寿命、リリースと、ブラウザの緊急修正
4. CDP の中継：600 を超える命令の、どれを通すか
5. 送信先の制御：SSRF、DNS リバインディング、WebRTC と QUIC の抜け道
6. シークレットと、人の介入：パスワードをモデルに見せずに使う。人とスクリプトの、どちらが操作するか
7. プロンプトインジェクション：止められるものと、止められないもの
8. クローラーの礼儀：署名した名乗り、robots.txt、全テナントの合計の速さ
9. 計測と課金：信じられないブラウザの使用時間を、どう数えるか

| 文書 | 内容 |
| --- | --- |
| [docs/](docs/README.md) | 設計ドキュメントの入口 |
| [docs/intent.md](docs/intent.md) | 何をなぜ作るか。法務の確認待ちと PM の判断待ち |
| [docs/architecture/](docs/architecture/README.md) | 全体像、規模の段階、費用、領域の文書 18 本、[統合の記録](docs/architecture/design-log.md) |
| [docs/decisions/](docs/decisions/README.md) | ADR（0001〜0102 の範囲） |
| [docs/quality.md](docs/quality.md) | 品質戦略 |
| [docs/roadmap.md](docs/roadmap.md) | Epic と Story |
| [docs/runbooks/](docs/runbooks/README.md) | SLO と手順 |
| [AGENTS.md](AGENTS.md) | エージェントが守る規則 |
