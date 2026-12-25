---
status: proposed
date: 2026-12-23
---

# ADR-0001: Rust のコアと Web の技術の画面を CEF に載せ、危ないものを別のプロセスに置く

## Context

エディタは、信用できないものを同時にいくつも動かす。他人の拡張、言語サーバー、シェル、壊れたファイル、AI エージェントが依頼したコマンドである。どれかが固まっても落ちても、キー入力と未保存の編集は無事でなければならない（[intent.md](../intent.md) の K1・K3・K5）。最初に、言語、画面の作り方、プロセスの分け方、どのプロセスが何を待ってよいかを決める。

利用者の第一の候補は「Rust のコア + Web の技術の画面」である。また、本家を作り運営する組織は Microsoft であり、同社の部品のどれを使ってよいかを、[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) に照らして 1 つずつ決める必要がある。

後の Epic のリモート開発のために、画面側と実行側の境界だけは今決める。後から引くと、ファイル・端末・Git・拡張のすべての呼び出しを書き直すことになる。

## Options

画面の作り方：

1. **Rust のコア + CEF（Chromium を同梱する枠組み）の上の Web の画面**
2. Rust のコア + OS の WebView（macOS は WebKit、Windows は WebView2）
3. Electron
4. Rust で GPU の描画の画面を自作する

プロセス：

- a. **キー入力の経路だけを `main` と `renderer` に置き、残りを役割ごとの別のプロセスに出す**
- b. 1 つのプロセスのスレッドで分ける
- c. 拡張 1 つごとに 1 プロセス

## Decision

1 と a を採用する。

### 画面

| 案 | 良い点 | 採らない理由・引き受けること |
| --- | --- | --- |
| 1 CEF | 2 つの OS で同じエンジンと同じバージョン。IME・読み上げ・文字の組み立てが揃っている。描画の遅れを 1 つの対象で直せる | 配布が大きい（約 150 MB と置く。CEF の最小の配布だけで、圧縮して 106〜143 MB ある（[CEF の配布の一覧](https://cef-builds.spotifycdn.com/index.html)、安定の 156。2026-12-23 に確認）。Windows では余裕が少なく、`cef-update-poc` で測る）。Chromium の脆弱性の修正を、自分で急いで配る義務を負う（[ADR-0011](0011-app-update-and-rollback.md)） |
| 2 OS の WebView | 配布が小さい。エンジンは OS が更新する | エンジンが OS ごとに違い、macOS では OS のバージョンでも変わる。遅れ・IME・読み上げの確認が倍以上になる。Windows では Microsoft のエンジンが描画のコアに入る |
| 3 Electron | 実績が多い | GitHub が 2013 年に作った（[Electron の発表](https://www.electronjs.org/blog/electron-joins-openjsf)）。今は OpenJS Foundation のものだが、本家の土台そのもので、プロセスの構成まで引き写しになる |
| 4 自作の GPU の画面 | 遅れを最も短くできる見込み | IME、読み上げ、フォント、画面の部品を 2 つの OS で自作する。MVP の主な論点が画面の工具箱に移る |

`ui-shell-poc` で 1 と 2 のキー入力の遅れ・起動・メモリを同じマシンで測る。2 が明らかに速ければ見直す。画面と核の間は `ui-protocol`（型付きのメッセージ）だけにし、4 への置き換えの余地を残す。

### プロセス

| プロセス | 数 | 役割 | 待ってはいけないもの | 落ちたとき |
| --- | --- | --- | --- | --- |
| `main`（Rust、CEF の browser process） | 1 | ウィンドウ、編集のコア（テキスト、取り消し、カーソル）、コマンドの振り分け、復元の記録 | 編集のスレッドは、ディスク・ネットワーク・他のプロセスの応答を待たない | 全体が落ちる。復元の記録から起動し直す（[ADR-0008](0008-durability-save-and-crash-recovery.md)） |
| `renderer`（CEF のサンドボックスの中、TypeScript） | ウィンドウごと 1 | 描画と入力だけ。ファイルもネットワークも触れない | 同上 | 本文は `main` にある。再描画するだけ |
| `syntax-host` | 1 | 構文木と色（WASM の文法） | — | 色が古いまま編集は続く。作り直す |
| `workspace-host` | ワークスペースごと 1 | ファイルの読み書き、監視、検索、Git、言語サーバーの管理。信頼・権限・AI の許可の判断と、AI のバックアップ。実行側の親 | — | 編集は続き、保存・検索が「待ち」になる。起動し直す |
| `extension-host` | ワークスペースごと最大 2（`process` の権限を持つ拡張を分ける。[ADR-0043](0043-separate-host-for-process-capable-extensions.md)）。落とした疑いのある拡張は別 | 拡張の WASM（[ADR-0006](0006-extension-isolation-permissions-and-api.md)） | — | 拡張の表示が消える。3 秒以内に起動し直す |
| `pty-host` | ワークスペースごと 1 | 端末の子プロセス | — | その端末内のプロセスは失われる。画面に示す |
| `agent-host` | ワークスペースごと 1 | AI の提供者との通信、番の進行、文脈の組み立て。操作は `workspace-host` に依頼する（[ADR-0012](0012-ai-agent-edits-and-commands.md)、[ADR-0057](0057-agent-turn-and-approval-ticket.md)） | — | 途中の番を「中断」にする。適用済みの編集は残る |
| `updater`・`crash-reporter` | 各 1 | 更新、異常終了の記録 | — | 次の起動で続ける |

- 言語サーバーと Git のコマンドは、`workspace-host` の子プロセスである。
- b は、WASM の文法・CEF の外の C の部品・拡張の実行系の欠陥が、そのまま本文を持つプロセスを落とす。c は、拡張 20 個で 20 プロセスのメモリを払う。拡張は 1 つのプロセスの中で WASM の実体ごとに分け、問題を起こしたものだけを別のプロセスに移す。

### 画面側と実行側の境界（リモート開発の備え）

- **画面側**：`main`・`renderer`・`syntax-host`。本文、取り消しの履歴、復元の記録、設定、キーの割り当てを持つ。
- **実行側**：`workspace-host` とその下（`extension-host`・`pty-host`・`agent-host`・言語サーバー・Git）。ファイルと、プログラムの実行を持つ。
- 間は `exec-protocol` の 1 本だけ。非同期で、バージョンと機能の一覧を最初に交わす。ファイルは `WorkspaceUri` で指し、画面側は OS のパスを直接開かない。切断・再接続・250ms の往復の遅れを MVP の試験で注入する。
- MVP では同じマシンの中だけで使う。認証、転送、サーバーの配布は後の Epic で決める。

### Microsoft の部品の分類

| 部品 | 分類 | 扱いと理由 |
| --- | --- | --- |
| Code - OSS、Monaco、vscode-textmate、vscode-oniguruma、node-pty、vscode-jsonrpc、vscode-languageserver 系 | 核。使わない | 本家の実装そのもの。ソースもコピーしない |
| WebView2 | 核（描画と入力）。使わない | 画面の作り方で CEF を選んだので不要 |
| Electron | 核（土台）。使わない | 上の表 |
| LSP・DAP の仕様 | 公開のプロトコル。使う | 振る舞いの互換であり、実装の再利用ではない（共通の ADR-0007）。読み書きは自作する |
| ConPTY、UI Automation、DirectWrite などの Windows の API | OS の入口。使う | Windows で動く限り避けられない。コアは、それを包む自作側にある。`conhost` の再配布の部品は同梱しない |
| `windows` crate（API の結び付け） | コアの外。使う | API の宣言だけ。別の結び付けに置き換えられる |
| TypeScript（言語と型検査） | コアの外の開発ツール。使う | 型は出荷の前に消える。変換は第三者の esbuild で行い、実行時に残らない。JSDoc か別の言語に置き換えられる |
| MSVC のリンカー、署名のツール、Playwright、GitHub Actions | コアの外の開発・試験・CI のツール。使う | 製品に入らない。置き換えられる |
| Microsoft が作った言語サーバー（TypeScript、Python の一部など） | 利用者が選ぶ外のプログラム。同梱しない | 第三者の拡張が起動の仕方を書く。使用の条件は公開者の責任で示す |

- Wasmtime（`extension-host`）と CEF は、第三者の汎用部品として使う。
- tree-sitter（`syntax-host`）は、第三者の汎用部品と分類する（2026-12-23 に決めた。DOC-055）。文法ごとの条件は法務の確認待ち（L4）。始まりに GitHub が関わったという二次資料があるが、著作権の表示は個人で、現在の保守の組織が Microsoft のものだと示す資料は見つからない。確認したことと、使えなくなった時の代わりは [ADR-0029](0029-tree-sitter-provenance-and-engine-boundary.md) にある。Microsoft が配る `@vscode/tree-sitter-wasm` は使わない。

## Consequences

- 良くなること：拡張・言語サーバー・端末・AI のどれが落ちても、編集は続く。リモート開発で動かすものの一覧が、最初から決まっている。
- 引き受けるコスト：プロセスが多く、メモリが増える（NFR-004 の 700 MB）。CEF の Rust の結び付けの保守。実行側のすべてが非同期になる。
- `main` に CEF の C++ が同居するので、CEF の欠陥で全体が落ちる。復元の記録で受ける。

## Confirmation

- 依存関係の一覧の検査（`deps-policy`）：上の表の「使わない」が、直接にも間接にも入っていないことを CI で確認する。
- 停止の試験：プロセスごとに強制終了と停止（SIGSTOP 相当）を注入し、上の表どおりに編集が続くことを確認する。
- `renderer` と `main` の crate に、ファイル・ネットワークの API の直接の呼び出しがないことを lint で確認する（復元の記録と設定の専用スレッドを除く）。
