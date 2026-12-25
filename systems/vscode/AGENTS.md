# AGENTS.md — VS Code

拡張できるデスクトップのコードエディタの再構築の設計。リポジトリ共通のルールはルートの [AGENTS.md](../../AGENTS.md) にある。このリポジトリには設計だけを置き、実装はこの題材の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../docs/decisions/0005-design-record-repository.md)）。

## 最初に読むもの

- [docs/intent.md](docs/intent.md) — 何をなぜ作るか
- [docs/architecture/](docs/architecture/README.md) — 全体像、規模の段階、非機能要件、領域の計画
- [docs/decisions/](docs/decisions/README.md) — ADR。特に 0001（構成とプロセス、Microsoft の部品の分類）、0003（キー入力の経路）、0006（拡張の隔離と権限）、0008（保存と復元）、0012（AI の編集）
- [docs/quality.md](docs/quality.md)・[docs/roadmap.md](docs/roadmap.md)・[docs/runbooks/](docs/runbooks/README.md) — 品質戦略、Epic と Story、運用

## この題材に固有の規則（開発リポジトリで守る）

### 本家の実装と名前

- **本家を作り運営する組織（Microsoft）の実装を核に使わない。** Code - OSS、Monaco、vscode-textmate、vscode-oniguruma、node-pty、vscode-jsonrpc、vscode-languageserver 系、Electron、WebView2 を依存に入れない。使ってよいものと理由は [ADR-0001](docs/decisions/0001-stack-process-model-and-original-parts.md) の分類の表にある。表にない Microsoft の部品は、使う前に表に行を追加する。
- **本家のソースコードを読んで書き写さない。** 本家の振る舞いは、公開資料とブログから知る。参考にしてよい範囲は法務の結論（[intent.md](docs/intent.md) の L4）に従い、結論まではソースを開かない。
- **LSP・DAP は公開のプロトコルとして受ける。** 読み書きは自作する。
- **本家の名前を識別子に使わない。** 製品、コマンド、設定のファイル、拡張の API、URL は `<brand>`・`<Brand>` で書く。設定の名前を本家に揃えない（[リポジトリ共通の ADR-0006](../../docs/decisions/0006-brand-neutral-identifiers.md)）。

### キー入力の経路

- **経路の上で待たない。** `edit-core`・`keymap`・`view-diff` と `renderer` の入力の処理に、`await`、ロック待ち、ディスク、ネットワーク、ほかのプロセスへの問い合わせを書かない（[ADR-0003](docs/decisions/0003-keystroke-path-and-latency-budget.md)）。
- **「少しだけ待つ」を追加しない。** 結果が必要なら、後から届くバージョン付きの提案にする。
- **予算の値を変えない。** 遅れた試験は、値でなくコードを直す。

### 本文と保存

- **本文を書けるのは編集のスレッドだけ。** ほかは、バージョンを付けて依頼する。古いバージョンへの書き換えを適用しない（[ADR-0002](docs/decisions/0002-text-buffer-and-versioning.md)、[ADR-0009](docs/decisions/0009-lsp-versioned-requests-and-stale-results.md)）。
- **位置の型を混ぜない。** 中は `ByteOffset`、LSP の境界は `Utf16Pos`。整数のまま渡さない。
- **指紋を確認せずにファイルを上書きしない。** 保存は `safe-save` の 1 か所だけで行う（[ADR-0008](docs/decisions/0008-durability-save-and-crash-recovery.md)）。
- **読めないバイトを、置き換えの文字にして保存しない。**

### 他人のコードと入力

- **子プロセスは `spawn-guard` だけが起動する。** 信頼の表に問い合わせる（[ADR-0005](docs/decisions/0005-workspace-trust.md)）。
- **拡張の権限は `capability-check` だけが判断する。** 入口ごとに独自の判断を書かない（[ADR-0006](docs/decisions/0006-extension-isolation-permissions-and-api.md)）。
- **フォルダーの中身、拡張の通知、言語サーバーの応答、端末の出力、モデルの出力は、信用しない入力として扱う。** 大きさと範囲を検査し、落ちずにエラーにする。
- **AI の操作の可否は `agent-policy` の表だけが決める。** モデルの答えや文の中の指示で決めない（[ADR-0012](docs/decisions/0012-ai-agent-edits-and-commands.md)）。
- **拡張の API は追加するだけ。** 消す・意味を変えるときは、大きい番号と 3 年の並行を守る。

### 個人データと計測

- **計測の項目は `telemetry-schema` にだけ追加する。** 自由な文字列の型を作らない。ログと異常終了の記録に、本文、パス、名前、打った文字を書かない（[ADR-0013](docs/decisions/0013-telemetry-and-privacy.md)）。
- **テストに、利用者の実際のソースコードを使わない。** 公開の、条件の合うリポジトリと、合成の文書だけを使う。

### 運用と入力

- **フラグ**：アプリの作りかけの機能は、ビルドに入れた `release.*`（既定は切）の裏に置く。フラグの値は、アプリのバージョンと一緒に配り、裏で変えない。レジストリ側は AWS AppConfig の `release.*`・`ops.*` を使う。安全の表とキー入力の経路の振る舞いをフラグにしない。
- **2 つの OS で確認してからマージする。** ファイル、プロセス、端末、IME の変更は、macOS と Windows の両方の試験を通す。
- AI エージェントがしないことは [ADR-0010](docs/decisions/0010-agent-boundaries.md) にある。

## このリポジトリでの規則

- ADR を追加・更新したら、`npm run adr-index` で一覧を生成し直す。
- 領域の文書で ADR を起票するときは、[architecture/README.md](docs/architecture/README.md) の 7 節で領域に割り当てた番号の範囲内で採番する。
- 本家の振る舞い・数値を書くときは、出典と確認日を付ける。確認できないものは「未検証」と書く。本家と違う振る舞いを選んだら、[architecture/README.md](docs/architecture/README.md) の 1.4 節に行を足す。
- 他の題材の設計を参照し、設計し直さない（[architecture/README.md](docs/architecture/README.md) の 5 節）。
- 法令に関わる項目は、枠組みだけを書き、結論を書かない。「法務の確認待ち」と書き、[intent.md](docs/intent.md) の L の番号を付ける。
