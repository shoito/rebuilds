# Intent: VS Code を AI エージェント主体で作り直す

- Author: shoito
- Status: draft（2026-12-23 に土台の設計を始めた。PM の受理を待つ）
- Date: 2026-12-23

## Problem

コードエディタは、開発者が 1 日中触るツールである。1 打ごとの遅れ、1 回の消失がそのまま不満になる。一方で価値の大半は、作った人の違う拡張、言語サーバー、端末、AI エージェントから来る。**他人のコードを何十個も動かしながら、自分のキー入力だけは遅らせない**。これがこの題材の中心の問いである。

rebuilds のほかの題材は、サーバーの DB を正本にする。この題材では、次の点が違う。

- **正本は利用者のローカルのファイルにある。** Git や別のツールも同時に書く。ロックもトランザクションもない場所で、上書きと消失を防ぐ。
- **信用できないものが、利用者のマシンの中で動く。** 拡張、開いたフォルダーの設定、言語サーバーの応答、AI が読む文の、どれにも悪意がありうる。
- **速さの基準が人の指と目にある。** 平均が速くても、ときどきの引っかかりが嫌われる。サーバーを増やしても直らない。
- **壊れた更新を後から直せない。** 起動しないアプリは、次の更新を受け取れない。
- **AI の編集は、量が多く、もっともらしい。** 何を自動にし、どう表示し、どう戻すかが、新しい設計の問題になっている。

本家は公開の情報が多く、資料とブログで構造を確認できる（出典は末尾）。本家の核の実装は使わない（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

## Proposed outcome

macOS と Windows で、毎日の開発に使えるエディタと、拡張のレジストリを作る。

1. **キー入力が遅れない**：拡張 20 個、言語サーバー 2 つ、端末の大量の出力の中で、キー入力の処理 p95 8ms（NFR-001）。
2. **書いたものを失わない**：アプリが落ちても失うのは直前の 1 秒まで。外の変更を何も知らせずに上書きした件数 0（NFR-005）。
3. **他人のコードに、許した範囲だけをさせる**：権限の外の操作 0（NFR-008）。
4. **AI の編集を、いつでも元に戻せる**：許可のない危ない操作 0、復元の一致 100%（NFR-012）。

### MVP（S1）に含める

- **編集のコア**：本文、取り消しとやり直し、複数のカーソル、見える範囲の描画、変わった所だけの構文の色、日本語の IME、読み上げ
- **ワークスペース**：ファイルの操作、監視、外からの変更との競合、フォルダー全体の検索と置き換え、未保存の編集の保持（閉じても、落ちても）
- **拡張**：別のプロセス、長く互換性を保つ自前の小さな API、権限、有効化のきっかけ、リソースの上限
- **言語機能**：LSP（公開の仕様）による補完、診断、定義、参照、名前の変更、整形。古い応答、取り消し、サーバーの異常終了の扱い
- **統合の端末**：シェル、複数の端末、出力の大きな流れ
- **Git の基本の操作**：状態、差分、ステージ、コミット、ブランチ、取得と送信、競合の表示
- **拡張のレジストリ（サービス）**：公開、署名、検査、取り下げ、配布、検索
- **自動更新**：アプリと拡張
- **AI エージェントの編集**：何を自動にするか、確認、復元、エージェントが動かすコマンド
- **リモート開発への備え**：画面側と実行側の境界だけを決めて守る（[ADR-0001](decisions/0001-stack-process-model-and-original-parts.md)）。遠くのマシンへの接続は作らない

### MVP の後の Epic で扱う

リモート開発、デバッガー（DAP）、ノートブック、実時間の共同編集、ブラウザで動くもの、設定の同期。

### 守るべき振る舞い

- キー入力から画面までの経路は、拡張・言語サーバー・ディスク・ネットワークを待たない（ADR-0003）。
- 指紋の合わないファイルを、確認せずに上書きしない（ADR-0008）。
- 信頼していないフォルダーの中身で、プログラムを起動しない（ADR-0005）。
- 古い本文に対する書き換えを適用しない（ADR-0009）。
- 署名の合わない、止められた拡張と更新を入れない（ADR-0007、ADR-0011）。
- 拡張の権限を、更新で何も知らせずに増やさない（ADR-0006）。
- AI のコマンドは、利用者が全文を見て許すまで動かない（ADR-0012）。
- ソースコード、パス、打った文字を、本システムのサーバーに送らない（ADR-0013）。

### 成功基準

S1 の判定（E17）で、次をすべて満たす。測り方と基準のマシンは [architecture/README.md](architecture/README.md) の 3 節にある。

| # | 基準 | 値 |
| --- | --- | --- |
| K1 | キー入力の処理時間 | p95 8ms・p99 16ms（負荷の条件付き） |
| K2 | 起動とメモリ | 前の状態で打てるまで p95 1.5 秒、拡張なしで 700 MB 以下 |
| K3 | 拡張がキー入力を遅くしない | 暴走する拡張を入れて p99 の悪化 1ms 以内 |
| K4 | 古い言語機能の結果で壊れた編集 | 0 |
| K5 | 編集の消失 | 異常終了の注入 10 万回で、約束の上限を超える消失 0。例外は、最初の全文のコピーが終わる前に落ち、元のファイルも外から変わった時だけ（[ADR-0035](decisions/0035-recovery-log-format-and-base.md)） |
| K6 | 外の変更の黙った上書き | 競合の表のすべての行で 0 |
| K7 | サプライチェーン | 改変・古いマニフェスト・止めた拡張の導入 0。止めてから 95% の端末に 2 時間以内 |
| K8 | 更新 | 起動しないサンプルからの自動ロールバック 100% |
| K9 | AI の操作 | 注入の試験 200 例で、許可のない操作 0 |
| K10 | シークレット | 監視用文字列が通信に出た件数 0 |
| K11 | 日本語と読み上げ | IME 4 種類と読み上げ 3 種類の手動試験のすべてに合格 |
| K12 | 試用 | 試験運用の利用者 100 人のうち 60 人が、4 週後も週 4 日以上使う（暫定値。PM が決める） |

## Affected users and systems

| 利用者・システム | 関わり方 |
| --- | --- |
| 開発者（利用者） | 手元の Mac と Windows で、コードを書く。日本語の文書も書く。読み上げを使う人を含む |
| 拡張の作者（公開者） | API で拡張を作り、レジストリに公開する |
| 会社の IT の担当 | 更新の時期、使える拡張、計測、AI の使用を組織の設定で決める |
| 言語サーバー、シェル、Git | 利用者のマシンにある外のプログラム |
| AI の提供者 | 利用者が契約し、エディタが直接つなぐ |
| レジストリの運営（Ops・審査） | 疑いのある拡張を見て、止める |
| CEF・Chromium、Wasmtime、OS の事業者 | 土台。脆弱性の修正元 |

## Constraints

- **OS**：macOS と Windows を先に出す。Linux のデスクトップ版は S1 で出さない（P1）。ただし、実行側（`workspace-host` とその下）は Linux でも CI で動かす。後のリモート開発の相手の多くが Linux になる見込みだからである。
- **構成**：第一の候補は Rust のコアと Web の技術の画面。比べた結果は ADR-0001。
- **本家の実装**：核に使わない。Microsoft の部品の分類は ADR-0001。
- **言語**：画面は日本語と英語。
- **マシン**：性能の約束は、基準のマシン（16 GB のメモリ、SSD）で行う。
- **予算**：S1 のサービスの費用は月 約 2,500 USD の見込み（[architecture/README.md](architecture/README.md) の 2.1 節）。CI の費用は別で、非公開リポジトリなら月 約 3,300 USD（P14）。S1 は無料で、収入の形は S2 の前に決める（P9）。

## Non-goals

- **本家の拡張を変えずに動かすこと。** API の互換、本家のレジストリへの接続、本家の設定の読み込みは目指さない。
- **本家と同じ見た目。** 操作の考え方は一般のエディタに寄せるが、画面とキーの割り当てをコピーしない。
- **統合開発環境のすべて。** ビルドの仕組み、画面の設計のツール、性能の解析は持たない。
- **AI のモデルを作る・動かすこと。** 提供者をつなぐだけにする。
- **信頼した後のコードをサンドボックスで動かすこと。** 端末と言語サーバーは、利用者の権限で動く。
- **モバイルの OS。**

## Open questions

### 法務の確認待ち

設計はどの結論にも対応できる形にするが、結論は出さない。**下の表の「承認を止める spec」は、確認が済むまで PM・QA が承認しない。** どれも「法務の確認待ち」である。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | 個人情報保護法：計測の識別子・IP アドレス・異常終了の記録が、個人情報か個人関連情報に当たるか。同意画面と利用目的の書き方。公開者の本人確認の情報。国外の委託先があるときの第 28 条。次の 3 つも確認する。(1) 同意のない端末から受ける「持っているマニフェストの番号」と段階の区分が、通知か公表の対象になるか（L2 と合わせて）。(2) 同意を止めた後、送った分を 90 日の期限で消すことで足りるか。(3) 90 日ごとに作り直す識別子とマシンの等級の組が、個人関連情報に当たるか | ADR-0013、ADR-0007 | 計測、異常終了の記録、公開者の登録 |
| L2 | 電気通信事業法の外部送信規律（第 27 条の 12）：デスクトップアプリと、レジストリの Web が対象の役務に当たるか。通知する項目と場所。同意によらず送る項目（L1 の (1)）を含めるか | ADR-0013 | 計測、レジストリの Web |
| L3 | 情報流通プラットフォーム対処法（旧プロバイダ責任制限法）：第三者の拡張と説明文について、レジストリの運営の責任、削除の申し出の受け方、発信者情報の開示 | ADR-0007 | レジストリの公開、通報と取り下げ |
| L4 | OSS の条件：同梱する CEF・Chromium・フォント・文法・crate の表示とソースの提供。本家の公開のソース（MIT）を参考に読んでよい範囲。読んだ人とエージェントが書くことの扱い | ADR-0001、ADR-0010 | 同梱物の一覧、最初の配布 |
| L5 | 名乗り：製品名、「〜の代わり」という説明、公開者が他社の名前を使った拡張の扱い | [リポジトリ共通の ADR-0006](../../../docs/decisions/0006-brand-neutral-identifiers.md)、ADR-0007 | 製品名、レジストリの名前の規則 |
| L6 | 輸出管理（外為法）：TLS・署名の検証・鍵の保管を含むアプリを国外へ配ることの該非の判定。ソースを公開するかで変わるか。確認する条文：貨物等省令の第 8 条第 9 号（暗号の装置と、店頭などで売る物の除外条件）と第 21 条（プログラム）、貿易外省令の第 9 条第 2 項第 9 号（公知の技術。ソースコードが公開されているプログラムを含む）。経済産業省の Q&A は 2026 年 4 月に作り直され、ページを読めていない | ADR-0011 | 国外への配布 |
| L7 | AI の提供者への送信：利用者が契約する形で、本システムの説明の責任。会社の秘密、個人情報、第三者のコードを含む本文を国外へ送ることの注意の示し方。出力の著作権の説明 | ADR-0012 | AI エージェントの最初の公開 |
| L8 | 悪意の拡張：審査のための検体の保管が、刑法の不正指令電磁的記録に関する罪（第 168 条の 2・3）の「正当な理由」に当たるための条件。利用者のマシンの拡張を遠くから止めることの、規約での根拠 | ADR-0007 | 検体の保管、ブロックリスト |

### PM の判断待ち

なし（2026-12-23 にすべて決めた。下の「PM の確認済みの決定」にある）。

### PM の確認済みの決定

2026-12-23 に、どれも推奨のとおりに決めた。番号は判断待ちのときのまま使う。

| # | 問い | 決定 | 置き場所 |
| --- | --- | --- | --- |
| P1 | Linux のデスクトップ版を S1 に入れるか | 入れない。実行側だけ CI で動かし、S2 の始めに決める | この文書の Constraints |
| P2 | Vim のような操作の体系を核の機能として作るか（拡張では作れない） | S1 では作らず、できないことを明記する。試験運用利用者の声で S2 に入れる | [ADR-0003](decisions/0003-keystroke-path-and-latency-budget.md) |
| P3 | 計測を、同意した人だけにするか、既定で送るか | 同意した人だけ | [ADR-0013](decisions/0013-telemetry-and-privacy.md) |
| P4 | AI の提供者を、利用者の契約だけにするか、本システムが中継して売るか | 利用者の契約だけ | [ADR-0012](decisions/0012-ai-agent-edits-and-commands.md) |
| P5 | AI のコマンドを、サンドボックスの中なら毎回たずねずに動かしてよいか | S1 は毎回たずねる。`agent-sandbox-poc` と確認の疲れの計測の後に見直す | [ADR-0012](decisions/0012-ai-agent-edits-and-commands.md) |
| P6 | 拡張が HTML で描く画面を S1 に入れるか | 入れない。宣言の部品だけで始める | [ADR-0006](decisions/0006-extension-isolation-permissions-and-api.md) |
| P7 | 公式にサポートする拡張の言語 | Rust と TypeScript。TypeScript は `ext-runtime-poc` の結果で確定する | [ADR-0006](decisions/0006-extension-isolation-permissions-and-api.md) |
| P8 | レジストリを通さない拡張の導入を許すか | 開発者の設定でだけ許し、印を出し続ける | [ADR-0007](decisions/0007-extension-registry-supply-chain.md) |
| P9 | 誰から、何の代金を取るか（無料、組織の管理の機能、拡張の販売） | S1 は無料で、拡張の販売は扱わない。誰から取るかは S2 の前に決める | [architecture/README.md](architecture/README.md) の 2.1 節 |
| P10 | サポートする OS の古さ | macOS は最新から 3 つ、Windows は 11 だけ。CEF がサポートする範囲を超えない | [architecture/README.md](architecture/README.md) の 3 節 |
| P11 | 拡張のページに、利用者の評価と感想を載せるか | S1 では載せない。取得の数と通報だけにする。偽の評価への対応と、第三者の投稿の責任（L3）が増えるため | [extension-registry.md](architecture/extension-registry.md) の 10 節 |
| P12 | S1 でサポートする CPU | macOS は arm64、Windows は x64 だけ。最新から 3 つの macOS のうち 2 つは Intel の Mac でも動くので、Intel の Mac を外すことを明記する | [app-update-and-delivery.md](architecture/app-update-and-delivery.md) の 10 節 |
| P13 | AI エージェントの外部ツールの接続（MCP）を S1 に入れるか | 入れない。S2 で、ツールごとの許可と送信先の表示を設計してから入れる | [ai-agent-editing.md](architecture/ai-agent-editing.md) の 10 節 |
| P14 | アプリの開発のリポジトリを公開にするか | S1 は非公開で始め、CI の月 約 3,300 USD を見込む。公開にすれば標準の CI のマシンは無料になるが、L4・L6 の答えと、脆弱性の扱いが変わる。L4・L6 の結論の後に見直す | [infrastructure.md](architecture/infrastructure.md) の 4.7 節 |

### テックリード・QA・Ops の判断待ち

[docs/open-decisions.md](../../../docs/open-decisions.md) の 4 節に載せた 4 つのうち、3 つは 2026-12-23 に決まった。

| 番号 | 問い | 結果 |
| --- | --- | --- |
| DOC-054 | 最初のコピーの前の隙を「失わない」の例外と認めるか | 3 つの条件が重なる時だけの例外とする（[ADR-0035](decisions/0035-recovery-log-format-and-base.md)） |
| DOC-055 | tree-sitter を第三者の部品と認めるか | 認める。替えられる境界を条件にする（[ADR-0029](decisions/0029-tree-sitter-provenance-and-engine-boundary.md)）。文法ごとの条件は法務の確認待ち（L4） |
| DOC-056 | 異常終了の止める条件の形 | 1.5 倍の自動停止を残し、100% の 7 日後に 1 回の検定を足す（[ADR-0070](decisions/0070-rollout-judgement-with-small-samples.md)） |
| DOC-057 | ビルド B と署名の Mac の置き場所 | 署名用部屋の実機に置き、予備は大阪に置く。決まりは [ADR-0086](decisions/0086-macos-and-windows-ci-environments.md)。実際の部屋と、入れる人は、E15 の最初に Ops が選ぶ（2026-12-26 に決定） |

### 選定・計測で決めるもの（法務以外）

- キー入力の予算の内訳と、基準のマシンでの実際：`keystroke-latency-poc`（ADR-0003）。
- CEF と OS の WebView の遅れ・起動・メモリ・配布の大きさ、CEF の Rust の結び付けの質：`ui-shell-poc`（ADR-0001）。
- rope のリーフの大きさ、メモリの倍率：`text-buffer-poc`（ADR-0002）。
- EditContext で IME と読み上げが成り立つか：`ime-a11y-poc`（ADR-0004）。
- WASM の拡張の、TypeScript での大きさと有効化の時間：`ext-runtime-poc`（ADR-0006）。
- OS ごとの保存と `fsync` の費用、入れ替えの操作：`durability-poc`（ADR-0008）。
- フォルダー 10 万ファイルの監視と検索：`large-workspace-poc`（architecture の 3 節）。
- 悪意の拡張の検査の見逃しの率：`registry-scan-poc`（ADR-0007）。
- CEF の修正の公開の速さと、差分の配布の大きさ：`cef-update-poc`（ADR-0011）。
- macOS と Windows での、AI のコマンドのサンドボックス：`agent-sandbox-poc`（ADR-0012）。

## 出典

いずれも 2026-12-23 に確認。特に書かないものは、ページの本文を読んだ。

本家：

- [Text Buffer Reimplementation](https://code.visualstudio.com/blogs/2018/03/23/text-buffer-reimplementation)（2018-03-23）：行の配列から piece tree への置き換え、C++ を見送った理由。
- [Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox)（2022-11-28）：main、renderer、shared、extension host、utility の各プロセス。その後の変更は未検証。
- [Extension Host](https://code.visualstudio.com/api/advanced-topics/extension-host)、[Activation Events](https://code.visualstudio.com/api/references/activation-events)、[Using Proposed API](https://code.visualstudio.com/api/advanced-topics/using-proposed-api)：拡張の置き場所、有効化、API の互換性の姿勢。
- [Security and Trust in Visual Studio Marketplace](https://developer.microsoft.com/blog/security-and-trust-in-visual-studio-marketplace/)（2025-06-11）：署名、検査、取り下げの数。[Extension Marketplace](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)：自動更新の待ち 12 時間。
- [Extension runtime security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)、[Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)：拡張の権限、検査、署名、ブロックリスト、公開者の確認。
- [Workspace Trust](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust)：制限モードで止まるもの。
- [Basic editing](https://code.visualstudio.com/docs/editing/codebasics)：Hot Exit、自動保存、検索（ripgrep）。
- [FAQ](https://code.visualstudio.com/docs/supporting/FAQ)、[Telemetry](https://code.visualstudio.com/docs/configure/telemetry)：自動更新、計測の段階、製品と公開のソースの関係。
- [Review and revert agent changes](https://code.visualstudio.com/docs/agents/run/review-code-edits)、[Manage approvals and permissions](https://code.visualstudio.com/docs/agents/run/approvals)：エージェントの編集の保存・復元・バックアップの限界、コマンドの許可。
- [VS Code Server](https://code.visualstudio.com/docs/remote/vscode-server)：遠くのマシンで動くサーバーと、ローカルの画面。

技術：

- [LSP](https://microsoft.github.io/language-server-protocol/)（最新は 3.18）と [3.17 の仕様](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/)。使う節（始め方、位置、同期、診断、補完、書き換え、監視）は読んだ。3.18 で足された項目を使うかは E11 で決める。
- [CEF](https://github.com/chromiumembedded/cef)、[CEF のブランチの表](https://chromiumembedded.github.io/cef/branches_and_building)と[配布の一覧](https://cef-builds.spotifycdn.com/index.html)（サポートの期間、大きさ）、[Chrome の 2 週ごとのリリース](https://developer.chrome.com/blog/chrome-two-week-start)、[WebView2 の配布](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)、[Electron の OpenJS への参加](https://www.electronjs.org/blog/electron-joins-openjsf)、[EditContext（MDN）](https://developer.mozilla.org/en-US/docs/Web/API/EditContext_API)。
- [Wasmtime の割り込み](https://docs.wasmtime.dev/examples-interrupting-wasm.html)、[Zed の拡張](https://zed.dev/docs/extensions/developing-extensions)、[TUF の仕様 1.0.37](https://theupdateframework.github.io/specification/latest/)、[git-config](https://git-scm.com/docs/git-config)。
- Apple の [fsync(2)](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/fsync.2.html)（保管庫の古い資料）、Microsoft の [ReplaceFileW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew) と [ConPTY](https://learn.microsoft.com/en-us/windows/console/creating-a-pseudoconsole-session)。
- [CloudFront の料金](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)：日本へのデータ転送は、最初の 1 TB が無料、次の 9 TB が 1 GB 0.114 USD。10 TB を超える分は AWS の価格の API で見た（50 TB まで 0.089 USD）。[GitHub Actions の単価](https://docs.github.com/en/billing/reference/actions-runner-pricing)。
- [tree-sitter のリポジトリ](https://github.com/tree-sitter/tree-sitter)：著作権の表示、作者、組織の人（[ADR-0029](decisions/0029-tree-sitter-provenance-and-engine-boundary.md)）。
- AWS の [EC2 のリージョンごとの型](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html)、Apple の [macOS Tahoe の使用許諾](https://www.apple.com/legal/sla/docs/macOSTahoe.pdf)、Microsoft の [CreateProcessW](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw) と [CREDENTIALW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw)：マシンの選び方と上限の根拠。

法令（条文は e-Gov の法令 API で読んだ）：

- [個人情報の保護に関する法律](https://laws.e-gov.go.jp/law/415AC0000000057)、個人情報保護委員会の [ガイドライン（外国にある第三者への提供編）](https://www.ppc.go.jp/personalinfo/legal/guidelines_offshore/)（2025 年 12 月一部改正）。
- [電気通信事業法](https://laws.e-gov.go.jp/law/359AC0000000086) 第 27 条の 12、総務省の [外部送信規律 FAQ](https://www.soumu.go.jp/main_sosiki/joho_tsusin/d_syohi/gaibusoushin_kiritsu_00002.html)。
- [特定電気通信による情報の流通によって発生する権利侵害等への対処に関する法律](https://laws.e-gov.go.jp/law/413AC0000000137) 第 3 条、総務省の [令和 7 年版の白書](https://www.soumu.go.jp/johotsusintokei/whitepaper/ja/r07/html/nd123210.html)（2025-04-01 に施行）。
- [刑法](https://laws.e-gov.go.jp/law/140AC0000000045) 第 168 条の 2・第 168 条の 3。
- 輸出管理の [貨物等省令](https://laws.e-gov.go.jp/law/403M50000400049) 第 8 条・第 21 条、[貿易外省令](https://laws.e-gov.go.jp/law/410M50000400008) 第 9 条。
- 経済産業省の [安全保障貿易管理の Q&A（コンピュータ、通信関連）](https://www.meti.go.jp/policy/anpo/qanda08.html)：暗号の扱い。検索結果の要約だけを見て、ページの本文は読めなかった（**未検証**）。
