# AGENTS.md

既存のソフトウェア・SaaS を AI エージェント主体で再構築するなら、どう設計し、どう作るかを記録するリポジトリ。題材ごとに `systems/<name>/` を持ち、設計の文書だけを置く。実装のコード、`specs/`、`changes/`、CI は、題材ごとの開発リポジトリに置く（[ADR-0005](docs/decisions/0005-design-record-repository.md)）。

- このリポジトリに実装のコードを置かない。例外は 2 つだけ：文書を検査・生成する道具（`scripts/`）とその CI（[ADR-0009](docs/decisions/0009-document-checks-and-ci.md)）、題材の芯の問いを確かめる小さなモデルとページ（`systems/<name>/lab/`、`docs/lab/`。[ADR-0012](docs/decisions/0012-runnable-models-of-core-claims.md)）。
- 題材の核（主な論点を担う部分）に、本家の実装を使わない（[ADR-0007](docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- 下の「守ること」のうち、`specs/`・`changes/`・テスト・ブランチに関する規則は、開発リポジトリで適用する。

## 最初に読むもの

1. [docs/process.md](docs/process.md) — 開発プロセスと成果物の定義
2. 作業する題材の `systems/<name>/AGENTS.md`
3. その題材の `docs/intent.md`、`docs/architecture/README.md`、`docs/decisions/`

## 守ること

- 変更は `docs/process.md` の「規模に応じた経路」に従い、必要な成果物を先に書いてから実装する。
- `specs/` の正本は直接編集しない。変更は `changes/YYMMDD-<slug>/spec.md` に差分として書き、アーカイブ時に反映する。
- 承認済みの `spec.md` の要件・シナリオ・決定表・性質を、実装の都合で書き換えない。合わないときは作業を止め、次の相手に確認する（[process.md](docs/process.md) の「判断に迷ったときの確認先」）。
  - 要件の食い違い → PM
  - 設計・ADR との食い違い → Dev（テックリード）
  - テストとして書けない・判定できない → QA
  - 本番の制約との食い違い → Ops
- エージェントは草案を作り、実装するが、承認はしない。承認はロールの持ち主（人間）が行う。
- ブランチは `<system>/<YYMMDD-slug>` で切り、変更ごとに worktree を分ける。`main` へ直接 push しない。コミットは Conventional Commits の形で英語で書く（[ADR-0002](docs/decisions/0002-trunk-based-development.md)）。
- 未完成の振る舞いは、release フラグの裏に置いてからマージする。
- 要件 ID・ADR 番号を採番したら、既存の `specs/`・`changes/`・`decisions/` と重複していないか確かめる。
- テストの削除・skip・期待値の緩和で、テストを通したことにしない。
- テスト名には、対応する要件 ID（`REQ-...` / `PROP-...`）を含める。
- アーキテクチャに影響する選択をしたら ADR を起票する。既存の ADR に反する実装はしない。
- 設計の文書を書いたら、[docs/breaking.md](docs/breaking.md) の表の問いを上から当てる。とくに、止める・消す・戻す操作は、理由を 1 件ずつ別の行で持つ（同じ穴を、20 を超える題材で見つけた）。
- 同じ間違いを 2 回したら、該当する `AGENTS.md` に規則として追記する。
- 公開する HTML（`index.html`、`docs/primer/`、`systems/*/docs/primer/`、`systems/*/lab/`）を新しく作ったら、既存の HTML と同じ Google アナリティクスのタグ（`G-LRH3HT8NDH`）を `<head>` の直後に入れる。

## 検査と Skill

- 文書を変えたら、作業の終わりに `npm run check` を通す（初回は `npm ci`）。Mermaid の構文、SVG の図の文字のはみ出し、相対リンク、ADR の番号・見出し・一覧、公開する HTML のタグ、表記を確かめる。ADR の一覧は `npm run adr-index` で生成し、手で編集しない。
- `.claude/settings.json` のフックが、編集したファイルと、作業の終わりに変わったファイルへ同じ検査をかける。
- 文書の食い違い（本文と表、文書と文書）を見つけたら、直さずに [docs/open-decisions.md](docs/open-decisions.md) の 4 節に行を足す。範囲の判断を PM に委ねたら 3 節に足す。会話や報告にだけ書いて終わりにしない。
- 繰り返す作業は `.claude/skills/` の Skill に従う：新しい題材（`new-subject`）、ADR の起票（`adr`）、題材を横断した見直し（`design-review`）。

## 言語

- ドキュメントは日本語で書く。
- コード、コードコメント、コミットメッセージは英語で書く。
- version は「版」ではなく「バージョン」と書く。固有の名前（日本版ライドシェア、Winter '27 版、令和 7 年版の白書など）と、種類を表す語（TypeScript 版、縮小版、完全版など）は「版」のままにする。
- state machine は「ステートマシン」と書く。「状態の機械」「状態機械」とは書かない。
- 英語を直訳した語を作らない。定着した語を使う（左の語は `npm run check` が止める）。
  - 砂場 → サンドボックス、頁 → ページ、遮断器 → サーキットブレーカー、作業の木 → 作業ツリー
  - 仮想の機械 → 仮想マシン、捕らわれのポータル → キャプティブポータル、鍵の部屋 → 署名用の部屋
- 次の語は、文脈に合う語を選ぶ（機械では判定できない）。
  - bundle は「バンドル」、batch は「バッチ」。どちらも「束」と書かない。
  - network は「ネットワーク」、supply chain は「サプライチェーン」。「網」「供給網」と書かない。
  - peak は「ピーク」（「山」と書かない）、token は「トークン」（「札」と書かない）、Git の repository は「リポジトリ」（「倉庫」と書かない）。
