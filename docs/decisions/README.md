# Decisions（リポジトリ共通）

このリポジトリ全体に関わる決定。題材ごとの決定は、各題材の `docs/decisions/` にある（例：[Slack](../../systems/slack/docs/decisions/README.md)）。書き方は [process.md](../process.md) の「決定の記録（ADR）」とテンプレート [adr.md](../templates/adr.md) に従う。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-adopt-ai-native-lifecycle.md) | AI-Native SDLC を骨格に、正本 spec と変更差分を分けて管理する | accepted |
| [0002](0002-trunk-based-development.md) | トランクベース開発を採る | accepted |
| [0003](0003-github-projects-for-planning.md) | 計画と進み具合は GitHub Projects で持ち、仕様の正本はリポジトリに置く | accepted |
| [0004](0004-agent-prs-via-github-app.md) | エージェントの PR は GitHub App から作り、人が承認する | accepted |
| [0005](0005-design-record-repository.md) | rebuilds を設計の記録に限定し、実装は題材ごとの開発リポジトリで行う | accepted |
| [0006](0006-brand-neutral-identifiers.md) | 本家に合わせても、名前・接頭辞・ドメインは本家のものを使わない | accepted |
| [0007](0007-no-reuse-of-original-implementation.md) | 題材の核に、本家の実装を使わない | accepted |
| [0008](0008-primers-on-github-pages.md) | 題材ごとの前提知識の資料を、HTML で書き GitHub Pages で公開する | accepted |
| [0009](0009-document-checks-and-ci.md) | 文書の検査ツールと CI を rebuilds に置く | accepted |
| [0010](0010-primer-reader-levels.md) | 前提知識の資料に読み手の 3 段を設け、要点と設計判断の地図をデータから SVG で作る | proposed |
| [0011](0011-reader-hooks-and-reading-events.md) | 題材を読み始め・読み続ける仕掛けを資料に追加し、読了と次の題材への移動を測る | proposed |
| [0012](0012-runnable-models-of-core-claims.md) | 題材の中心となる問いを、動かして確認できるモデルとページで持つ | accepted |
<!-- adr-index:end -->

この一覧は、各 ADR の frontmatter と見出しから生成したもの。当面は ADR を追加・更新したら生成し直す。生成は `npm run adr-index`、差分の検査は `npm run check` と rebuilds の CI（`docs-check`）で行う。開発リポジトリの `ci-pipeline` の対象ではない（手で編集する一覧は衝突しやすいため。[process.md](../process.md) の「衝突の防止」）。
