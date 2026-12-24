# Slack

ワークスペース単位で閉じた「チャンネル型メッセージング」を、順序保証付きのイベントストリームとして作り直す。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html)（図解つき）を読むと入りやすい。用語は資料の用語集で引ける。

| 文書 | 内容 |
| --- | --- |
| [intent.md](docs/intent.md) | 本質、スコープ、制約 |
| [architecture/](docs/architecture/README.md) | 全体像、規模の段階、非機能要件、技術スタック、領域ごとの設計 |
| [quality.md](docs/quality.md) | 品質戦略（シフトレフト / 本番での品質検証）、テスト計画 |
| [runbooks/](docs/runbooks/README.md) | SLO、リリースとロールバック、障害対応手順 |
| [roadmap.md](docs/roadmap.md) | Epic と進め方、AI 前提で作り直すなら |
| [decisions/](docs/decisions/) | ADR |
| [specs/](docs/specs/) | 実装済みの振る舞いの正本 |
| [changes/](docs/changes/) | 進行中の変更 |
