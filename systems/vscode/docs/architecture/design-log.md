# Design log: VS Code

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

18 本の領域の文書を 5 つの組で並行に書いた。その食い違いを解き、持ち寄った項目を quality・runbooks・roadmap に入れ、本家と部品の事実を確認した。ADR はどれも `proposed` のままで、人の承認を待つ。PoC と外部の確認は、まだ 1 つも行っていない。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 拡張のホストは 1 つか 2 つか（ADR-0001・0006 と ADR-0043） | 最大 2。`process` を持つ拡張だけを別のホストに置く | ADR-0001・0006、README 1.2 節 |
| JavaScript のエンジンを、拡張ごとに入れるか（ADR-0006 と ADR-0039） | アプリが 1 つ持ち、WASM の中で動かす。拡張に同梱しない | ADR-0006 |
| 「1 回の呼び出し 5 秒」は計算か待ちか（ADR-0006 と ADR-0040） | 計算の時間。待ちは種類ごとの期限（DT-EXT-002） | ADR-0006、runbooks 2 節 |
| 拡張の `data` は「コードを持たない」のに、文法は字句の処理コードを含む | 拡張は文法のソースを入れ、レジストリが組み立てて署名する。動くのは `syntax-host` のサンドボックス。作り済みの文法は `Rejected` | extension-host-and-api、extension-registry（4.3 節、DT-REG-001 の 1 行目） |
| マニフェストの署名は「すべて 2 人の承認」か（ADR-0010・runbooks と ADR-0007・0065） | 役割ごとに分ける。`root` は 5 人のうち 3 人、アプリの署名と 2 つの `targets`・`Blocked`・解除は 2 人、`hold`・`Yanked`・`expedited` は 1 人。検査に通った拡張（`ext-bin-*`）と `snapshot`・`timestamp` だけが、証拠の検査付きの自動。どれも作り手のエージェントは依頼できない | ADR-0007・0010・0065、runbooks/README 3 節、security 4.6 節、roadmap |
| `ops.ext_rollout_enabled` を切っても、端末には届かない | `control` に全体の `hold` を書いて署名する操作に結ぶ。1 人のパスキー、効くまで最長 1 時間 10 分 | runbooks/README 2 節、malicious-extension、incident-response |
| `ops.app_rollout_enabled` の止め方 | 事前に 2 人が承認した「割合 0」のマニフェストを出す。`Staged` の端末を止めるのは `avoid` だけ | runbooks/README、bad-app-update、deploy-and-rollback |
| AI の許可とバックアップを、どのプロセスが持つか（README・ADR-0012 と ADR-0057・0058） | `workspace-host`。`agent-host` は汚れた文を読むので、判断も実行もしない | README 1.2 節、ADR-0001・0012 |
| AI の編集は「適用して保存する」か（ADR-0012 と DT-AGT-001） | 利用者の未保存の編集がある文書だけは、保存しない | ADR-0012 |
| AI が読める所と書ける所（ADR-0012 と ADR-0059・DT-AGT-001） | `.git/` の中を読む時はたずねる。サンドボックスの中では `.git` とエディタの設定に書けない | ADR-0012 |
| S1 にない機能が表にある（ADR-0005 のタスク、ADR-0012 の外部のツール） | タスクは S1 で持たない。外部のツールは P13 の答えまで拒否する | ADR-0005・0012、roadmap |
| フォルダーのないウィンドウの端末（ADR-0005 の表にない） | 利用者の操作時だけ、ホームで開ける | ADR-0005 |
| 復元記録の間隔と詰め直しの線（ADR-0008 と ADR-0035） | 約束は 1 秒・5 秒のまま。書き始めを 800ms・4.5 秒にする。50 MB を超える文書だけ、5 万件か 64 MB まで詰め直さない | ADR-0008 |
| 保存の途中の失敗（ADR-0008 は `ReplaceFileW` の 1176 だけ） | 1177 も扱う。macOS は `RENAME_SWAP` と `F_BARRIERFSYNC`。入れ替え後にも比べる | ADR-0008、testing（K14・K15） |
| キーが `renderer` に届く前の、CEF の画面のスレッドが予算にない | 段 0 として監視、待ちの lint に入れる。NFR-001 の 8ms には含めず、画面に出るまでの 33ms に含む | ADR-0003、README 3 節 |
| 同意なしに送る項目（ADR-0013 と ADR-0080・0066） | 持っているマニフェストの番号を追加する。段階の区分はバージョンごとに作り直し、拡張の区分は送らない。扱いは L1・L2 で確認する | ADR-0013、app-update 7 節、intent |
| 異常終了の記録に関数名を送るか（ADR-0013 と ADR-0079） | アドレスだけを送り、名前は受けた側で付ける | ADR-0013 |
| GPU の種類を更新の結果に付けるか | 付けない。ADR-0013 の表にない | app-update 4.10・11 節 |
| ブロックリストの届きを「端末の割合」と書くか「リクエストの割合」と書くか（NFR-010・runbooks と ADR-0080） | リクエストの割合で数える。端末の割合の代わりで、低めに出る | runbooks/README 1 節 |
| 異常終了の 1.5 倍で止める条件を、300 台で判定できるとした（ADR-0070） | 止める条件は残すが、S1 では緑と書かない。見つけられる割合の表を ADR に置いた。形は残し、100% の 7 日後の検定を足した（DOC-056） | ADR-0011・0070、DT-UPD-004、runbooks、quality 4 節 |
| 比べるビルドと署名の Mac を EC2 に置く（ADR-0086） | 東京に Apple のチップの型がないので、署名用部屋の実機にする。置き場所は暫定の扱い（DOC-057） | ADR-0072・0086、infrastructure、app-update |
| 配布の切り替えは手か自動か（disaster-recovery と ADR-0085） | 自動。大阪で署名する前に東京の役割を外し、「回」に 1,000 を足す。DB のセカンダリはインスタンスの作成が必要 | runbooks/disaster-recovery |
| `timestamp` の番号の形式と、大阪の鍵（ADR-0085 と 2 つのマニフェストの文書） | 2 つのマニフェストとも「回 × 2 ＋ 場所」。端末は、番号が大きくても古い `snapshot` を受けない | extension-registry 4.6 節、app-update |
| 更新を取り始める時刻が、段階を進めた直後に集まる | 0〜4 時間（急ぎは 0〜30 分）に散らす | app-update 4.2 節、performance 11 節 |
| 緊急更新の費用 510 USD | 月のデータ転送が 10 TB を超えた分の単価で、約 400 USD | app-update 4.9 節 |
| CI の費用が 2.1 節にない | 別枠にした。非公開リポジトリで月 約 3,300 USD。公開するかは P14 | README 2.1 節、infrastructure 4.7 節、intent |
| ローカルの上限が DT-PERF-001 にない（ウィンドウ、タブ、端末、Git、補完、AI のバックアップなど） | 行 15〜22 に足した | performance |
| プロセスの起動と監視の持ち主がない | workbench-and-settings の `supervisor`。名前の揺れ（`process-manager`）を揃えた | README 7 節、roadmap E2、ADR-0075 |
| バックアップの保存先の Epic（E16 だが、E7・E11・E13 が先に使う） | 保存先の部分を E6 に移した。`bulk-edit` は E7 で先に作る。Epic の依存も直した | roadmap、language-features 9 節 |
| 同じ名前の Story `signing-boundary` が 2 つ | E15 の側を `app-signing-and-notarization` に改めた | app-update 9 節 |

意味が変わった ADR には、本文に現在の結論を書き、日付入りの注記を追加した。中心は [ADR-0010](../decisions/0010-agent-boundaries.md) の「署名の種類」の表と [ADR-0086](../decisions/0086-macos-and-windows-ci-environments.md) である。

領域の文書の 11 節の項目は、次の所に入れた。

- [quality.md](../quality.md)：2.4 節に全部の PROP・DT の番号、3 節に誤りを誘う指示、4 節のゲート、5 節の Epic ごとの合否。
- [runbooks/](../runbooks/README.md)：署名の種類の表、アラート、これから書く手順（4 本を足した）、定期作業。手順の本文は 5 本を直した。
- [roadmap.md](../roadmap.md)：領域の文書の Story を E1〜E17 の下にすべて並べた。S1 で作らないものも追加した。
- データモデルの項目は、この節の最後に集めた。

### 判断に回したもの

PM-139〜142 は、2026-12-23 に決まった。142 は「S1 は非公開」（[intent.md](../intent.md)）。

| 番号 | 問い | 確認先 |
| --- | --- | --- |
| PM-139（P11） | 拡張のページの評価と感想 | PM |
| PM-140（P12） | S1 でサポートする CPU | PM |
| PM-141（P13） | AI の外部ツールの接続（MCP） | PM |
| PM-142（P14） | 開発リポジトリを公開にするか | PM |
| DOC-054 | 最初のコピーの前の隙を、「失わない」の例外と認めるか | QA |
| DOC-055 | tree-sitter を第三者の部品と認めるか | Dev（テックリード） |
| DOC-056 | 異常終了の止める条件の形 | QA |
| DOC-057 | 比べるビルドと署名の Mac の置き場所 | Ops |

DOC-054〜056 と、データモデル工程で出た DOC-061〜063 は、2026-12-23 に推奨案で決まった。

- 054：3 つの条件が重なる時だけ、「失わない」の例外とする（ADR-0035）。
- 055：tree-sitter を第三者の部品と認める。文法ごとの条件は法務の確認待ち（L4）で、それまで E8 の spec を始めない（ADR-0029）。
- 056：1.5 倍の自動停止を残し、100% の 7 日後の検定を足す。確率の表は、前側のぶれを入れて計算し直した（ADR-0070）。
- 057：待ち。暫定の扱いを ADR-0086 に書いた。
- 061：段階的な配布の判定を `watch` に置く（ADR-0084）。
- 062：「取得の数」と呼び、繰り返しを除かない（extension-registry の 4.9 節）。
- 063：`workspace-host` の再起動の待ちは、DT-WB-003 の 0.5・1・2・4 秒に揃える。

法務には、新しい番号を追加せず、L1 に 3 つの問い、L2 に送る項目の範囲、L6 に確認する条文を追加した（[intent.md](../intent.md)）。

### 事実の確認（2026-12-23）

| 項目 | 結果 | 直した文書 |
| --- | --- | --- |
| 本家の拡張の自動更新 | 確認した。公開から 12 時間待つのが既定（[資料](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)） | README 1.4 節 |
| 本家の Marketplace の署名、検査、強制の削除 | 確認した。2025 年は 6 月までに 136 件を調べ、110 件を消した（[記事](https://developer.microsoft.com/blog/security-and-trust-in-visual-studio-marketplace/)） | README 1.4 節、extension-registry |
| 本家のキー入力への割り込み | 確認した。`type` のコマンドを上書きできる（[vim-sample](https://github.com/microsoft/vscode-extension-samples/blob/main/vim-sample/README.md)） | README 1.4 節 |
| 本家の EditContext と tree-sitter | 確認した。EditContext は [1.101](https://code.visualstudio.com/updates/v1_101) で既定、tree-sitter は [1.97](https://code.visualstudio.com/updates/v1_97) で試験的な設定。現在の範囲は未検証 | README 1.4 節、syntax-highlighting |
| 本家の性能の画面 | 確認した。キー入力の予算は書かれていない（[wiki](https://github.com/microsoft/vscode/wiki/Performance-Issues)） | performance |
| CEF のブランチと大きさ | 確認した。Stable は約 2 週、Extended は約 8 週、LTS は約 9 か月（[ブランチの表](https://chromiumembedded.github.io/cef/branches_and_building)）。最小の配布は 106〜143 MB | ADR-0001、README 2 節 |
| tree-sitter の持ち主 | 一部を確認した。著作権の表示と作者の欄は個人で、MIT。始まりは二次資料だけ | ADR-0029 |
| CloudFront の単価 | 確認した。日本は 10 TB まで 0.114、50 TB まで 0.089 USD（AWS の価格の API） | README 2.1 節、app-update |
| Origin Shield と元の組 | 確認した。一緒に使える（[資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html)） | infrastructure |
| CDN の記録から IP を外せるか | 確認した。書く列を選べる（[資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html)） | ADR-0080、infrastructure |
| 東京の EC2 Mac | **誤りを直した**。Intel の `mac1` だけ（[型の一覧](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html)） | ADR-0086、infrastructure |
| macOS の仮想の台数 | 確認した。1 台に 2 つまで（[使用許諾](https://www.apple.com/legal/sla/docs/macOSTahoe.pdf)） | ADR-0086 |
| CI の単価 | 確認した。公開リポジトリの標準マシンは無料（[GitHub](https://docs.github.com/en/billing/reference/actions-runner-pricing)） | infrastructure |
| Windows の引数の長さ、資格情報の大きさ | **直した**。32,767 文字（[CreateProcessW](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw)）、2,560 バイト（[CREDENTIALW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw)） | security、ADR-0076 |
| LSP のバージョン | 確認した。今は [3.18](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.18/specification/)。設計は 3.17 の使う節を読んで書いた | intent |
| 輸出管理の条文 | 枠組みだけを確認した（e-Gov）。結論は L6。経済産業省の Q&A は読めず**未検証** | intent |
| 本家の計測の既定の段階、段階的な配布の割合、プロセスの現在の設計、利用者と拡張の数 | **未検証**。公式資料で見つからない | README 1.4 節 |
| Aurora・Fargate の単価、KMS の鍵での Developer ID の署名、ConPTY の OSC 8・133、早期警戒の手順、macOS と Intel の Mac の対応（Apple の資料） | **未検証** | 各領域の文書 |

### データモデル工程への項目

列の案は、各文書の 11 節にある。ここは、保存先ごとに名前を集めた一覧である。

| 保存先 | 名前 | 文書 |
| --- | --- | --- |
| Aurora（レジストリ） | `publishers`、`publisher_members`、`trusted_ci_bindings`、`extensions`、`extension_versions`、`publication_evidence`、`scan_results`、`reviews`、`control_entries`、`reports`、`operator_audit` | [extension-registry](extension-registry.md) |
| Aurora（配布） | `app_releases`、`app_rollout_events`、`update_results` | [app-update-and-delivery](app-update-and-delivery.md) |
| `signing-prod` | `metadata_publications`、`signing_requests` | [infrastructure](infrastructure.md) |
| S3 と集計（計測） | `events/`、`crashes/`、集計の表、記号の表 | [telemetry-and-observability](telemetry-and-observability.md) |
| 手元：信頼と許可 | `trust_records`、`exec_setting_approvals`、`extension_grants`、`extension_file_grants`、`git_config_approvals`、`spawn_log`、OS の鍵の保管の名前 | [security-and-workspace-trust](security-and-workspace-trust.md)、[git](git.md) |
| 手元：拡張 | `installed_extensions`、`extension_health`、`extension_state/<ID>.sqlite`、`module_cache` | [extension-host-and-api](extension-host-and-api.md) |
| 手元：AI | `agent_turns`、`turn_files`、`agent_approvals`、`turn_disclosures`、`provider_configs` | [ai-agent-editing](ai-agent-editing.md) |
| 手元：バックアップ（すべてで共用） | `checkpoint_blobs`、`tree_hashes`、`bulk_edit_sets`、`bulk_edit_files` | [ai-agent-editing](ai-agent-editing.md)、[language-features](language-features.md) |
| 手元：言語 | `language_server_installs`、`completion_history`、`formatter_choice`（利用者の設定の中） | [language-features](language-features.md) |
| 手元：復元 | `recovery/` の `meta`・`base-*`・`log-*`・`inplace-*`・`restoring` | [durability-and-recovery](durability-and-recovery.md)、[editor-core](editor-core.md) |
| 手元：画面と設定 | `settings.json`、`settings.last-good.json`、`keys.json`、`windows.json`、`workspaces/<ID>/ui.json`、`policy-cache.json`、`recent.json`。文字コードの選びと言語の選び | [workbench-and-settings](workbench-and-settings.md)、[rendering-and-input](rendering-and-input.md)、[syntax-highlighting](syntax-highlighting.md)、[terminal](terminal.md) |
| 手元：更新 | `slots.json`、`attempts.log`、2 つのマニフェストのコピー | [app-update-and-delivery](app-update-and-delivery.md) |
| 手元：計測 | `consent.json`、`perf/`、`crash/` | [telemetry-and-observability](telemetry-and-observability.md)、[performance-and-capacity](performance-and-capacity.md) |
| CI | `perf_runs`、`ci_machines`、光のセンサーの記録、文法の一覧 | [performance-and-capacity](performance-and-capacity.md)、[infrastructure](infrastructure.md)、[syntax-highlighting](syntax-highlighting.md) |

工程 4 で決めること：

- ローカルの保存先は、SQLite のファイル、JSON のファイル、追記の記録が混ざる。どれをどのプロセスだけが書くかを 1 つの表にする。
- `git_discard` は、git の文書ではバックアップの種類、language-features の文書では `bulk_edit_sets` の種類である。`bulk_edit_sets` の 1 種類にまとめる案で始める。
- `publication_evidence` の `kind` と、人のパスキーの応答（`reviews`・`control_entries`・`app_rollout_events`）の形を揃える。
- 端末の識別子を、`update_results` とリクエストの記録に入れない（ADR-0080）。
- `extension_versions` に、文法の WASM のハッシュとツールの番号を持つ列を追加する。
- 消す期限：許可の記録 30 日、`spawn_log` 7 日、バックアップ 30 日（Git の分は 7 日）、性能のローカルの記録 7 日、`perf_runs` 13 か月、計測の生のもの（ADR-0013）。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 11 本を書いた。ローカルの状態の多い題材なので、ローカルの保存先にも、サーバーの表と同じく、書き込み元・壊れにくさ・形式の番号・上限・消す時を決めた。量と時間は見積もりで、測っていない。

### 決めたこと

| 項目 | 結論 | 置き場所 |
| --- | --- | --- |
| ローカルの保存先を誰が書くか | 1 つのファイルに 1 つのプロセス。マシンで 1 つのものは `main`、ワークスペースのものはその `workspace-host` | [ADR-0034](../decisions/0034-local-stores-one-writer-per-file.md)、data-model 3.2 節 |
| `slots.json` を `updater` と `launcher` の両方が書く形だった | `launcher` だけが書く。`updater` は `staged.json`、本体は `good/` に置く | [ADR-0073](../decisions/0073-single-writer-for-slot-switching.md) |
| 署名側は、証拠を確認する公開鍵をどこから得るか | 自分でコピーを持つ。追加する・替えるには、前の資格情報の応答か 72 時間の待ち | [ADR-0067](../decisions/0067-signer-held-credentials-for-evidence.md) |
| `git_discard` | `bulk_edit_sets` の種類の 1 つ。バックアップの種類ではない | data-model/agent-and-checkpoints |
| パスキーの応答形式 | `passkey_assertions` の 1 つ。公開・審査・止める・段階のすべてが `assertion_id` で指す | data-model/publishers |
| 更新の結果 | 端末の ID を持たない。保存先は Aurora でなく `telemetry` の S3 | data-model/telemetry-and-ci |
| 文法の WASM のハッシュ | 子の表 `extension_version_grammars`。ツールの番号も持つ | data-model/extensions-and-publication |
| 消す期限 | 許可の記録 30 日、`spawn_log` 7 日、バックアップ 30 日（Git の分は 7 日）、会話 30 日、性能のローカルの記録 7 日、`perf_runs` 13 か月、計測の生のもの 90 日 | data-model 3.3 節、各ファイル |

### 揃えた名前

| 前 | 今 |
| --- | --- |
| `sha256`（バージョンのバンドル） | `bundle_sha256` |
| `size` | `size_bytes` |
| `jti` | `oidc_jti`（`publication_evidence`） |
| `from`・`until`（ブロックリスト） | `effective_from`・`effective_until` |
| `reviewer_id`、「承認した人」、「承認した 2 人」 | `approvals` の行 |
| `exec_setting_approvals` の値 | 値のハッシュ |
| `checkpoint_blobs` の参照数 | 列をやめた |

### 残っているもの

人の判断が必要な食い違いは、data-model 10 節の 3 つ。`signing-prod` の DB の種類などの持ち越しは、9 節にある。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- 食い違い DOC-057 は、暫定の扱い（署名用部屋の実機に置き、予備は別の場所に置く）で設計を進めると決めた。
- **待ちのまま**：部屋の場所と、入れる人。Ops が決める。→ 2026-12-26 に、部屋の決まりを設計にした（下の「残っていた確認待ちを決める」）。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「キーを押すと、拡張がいくつあっても、すぐに文字が出る。拡張、言語サーバー、AI の遅れて届いた応答が、その間に打ったものを壊すことはない。同じキーからは、いつも同じ文字になる。打ったものは、アプリやマシンが止まっても、ほかのプログラムが同じファイルを変えても、何かを取り消しても失われない。消した拡張や、止められた拡張が、動き続けることもない」である。この約束がどの順番で壊れるかだけを探して、キー入力の経路、補完、取り消し、保存と復元、拡張、AI の編集の文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

キー入力の経路で何も待たないこと、古い応答をバージョンで拒否すること、フレームに番号を付けること、入れ替えた後にも比べることは、正しかった。穴の多くは、利用者が見ていたものや、依頼した時のものを使うべき所で、処理する時の「今」を使うところにあった。現在の一覧、現在の本文、現在のディスク、現在のファイルの 4 つである。ほかに、手順の続きが書かれていない場面（異常終了から戻した後、保存の結果を待つ間、拡張を消した後）と、ものが着く早さでキー入力の結果が変わる所（拡張の表、2 打目の待ち）があった。文書のままだと、約束の壊れ方が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 同じキーを押しても、違う文字になる（DOC-417） | ウィンドウを開き、「(」を押す：拡張の表はまだ読んでいないので「(」になる → 最初のキー入力が描かれ、拡張が有効になる：表を読む → 「(」を押す：「()」になる。または、新しいバージョンが裏で届く → 30 分使わず、入れ替わる：何もしていないのにキーの結果が変わる | キー入力に効く表は、ウィンドウがキー入力を受ける前に読む。有効化でも、`Idle` での入れ替えでも変えない。新しい表は、ウィンドウを開き直した時か「今すぐ替える」から使う（[ADR-0003](../decisions/0003-keystroke-path-and-latency-budget.md) の R3、[extension-host-and-api.md](extension-host-and-api.md) の 4.2・4.9 節） |
| `Enter` で、見ていない候補が入る（DOC-418） | 「ge」の一覧を見ている → 「t」を打つ：`main` は裏で並べ直す → 新しい一覧が `main` に届く → 画面に出る前に `Enter` を押す：`main` は、新しい一覧の先頭を入れる。または、候補を確定する → 取り消す → `import` の行が遅れて届く：それだけが本文に入る | キーに、押した時に見えていたフレームの番号を付ける。`main` は、そのフレームの一覧と選択で決める。確定が取り消されていれば、遅れて届いた編集を適用しない（[ADR-0046](../decisions/0046-completion-filtering-and-acceptance.md)、[language-features.md](language-features.md) の DT-LSP-002、[rendering-and-input.md](rendering-and-input.md) の 4.2 節） |
| 2 打の列の途中で、打った文字が消える（DOC-419） | 2 打の列の 1 打目を、条件の合わない場所で押す：`renderer` は条件を知らないので、2 打目を待つ → すぐに「a」を打つ：`renderer` は文字にせず、`main` に送る → `main` は待っていない：合う割り当てがないので、何もしない | 待っているかは、`main` だけが知る。`renderer` は、止めたキーに、打つはずだった文字と押した時刻を付ける。`main` は、待っていなければ、その文字を挿す（[ADR-0021](../decisions/0021-input-sequence-key-gate-and-editcontext.md)、[rendering-and-input.md](rendering-and-input.md) の DT-REN-002） |
| 「保存した」と出たのに、打った文字がどこにも残らない（DOC-420） | 保存する → 打ち続ける → ファイルが置き換わり、「保存した」が届く：未保存の印が消える → 復元の記録が消える：打ち続けた分は、ファイルにも記録にもない → アプリが落ちる。または、打つ → AI がほかの場所を変える → 打った分を取り消す：保存した時の番号に戻り、AI の変更が未保存なのに印が消える | 印と記録を消すのは、本文が、保存した中身のままの時だけにする。消す直前にも、もう一度見る。これから書くコンテンツハッシュを記録に書いておき、戻した時に自分の保存を見分ける。列の外の変更をはさんだ取り消しは、新しい番号にする（[durability-and-recovery.md](durability-and-recovery.md) の 4.1・4.3・4.6 節、[ADR-0038](../decisions/0038-restore-order-and-unreadable-logs.md)、[ADR-0015](../decisions/0015-undo-units-and-history-with-agent-edits.md)） |
| 異常終了から戻した後の編集が、まとめて消える（DOC-421） | 記録の 1 件の途中で落ちる → 戻して、打つ：壊れた末尾の後ろに書き足す → また落ちる：読めるのは壊れた所までで、後ろは戻らない。または、全文をコピーし始める → 打つ：前の記録にだけ入る → 新しい世代に替わる → 落ちる。または、1,000 件を超えて打つ：未保存の編集を含む全文が、新しい `base` になる → 閉じる → `git switch` をする → 開いて「取り込む」を押す：元が違うので、ディスク側がその編集を消したように見え、消える | 戻したら、壊れた所で切り詰めてから書く。コピーしている間の件は、両方の世代に書き、そろってから替える。世代を替えた時の `base` は、3 者の比較の元にしない（[ADR-0035](../decisions/0035-recovery-log-format-and-base.md)、[ADR-0037](../decisions/0037-three-way-merge-as-proposal.md)、[data-model/recovery-and-save.md](data-model/recovery-and-save.md)） |
| ほかのプログラムが書いた中身が、知らされずに消える（DOC-422） | 保存前に比べる → ほかのプログラムが書く → 入れ替える：書かれた中身は、一時ファイルに残る → `workspace-host` が落ちる → 起動し直す：ディスクは自分の中身なので「保存した」とし、一時ファイルを消す。または、競合を表示する → また外から書かれ、通知が遅れる → 「自分を残す」を押す：現在のディスクを「知った」ことにするので、次の保存が、見ていない中身を上書きする。または、共有で保存が期限を超え、次を保存する → 前の保存が後から終わる：古い中身に戻る | 追い出した中身が前とも後とも違えば、残して表示する。「自分を残す」は、画面に表示した中身の指紋を使う。1 つのファイルの保存は 1 つずつ動かし、期限を超えても、終わるまで次を始めない（[durability-and-recovery.md](durability-and-recovery.md) の 4.3・4.5・4.7 節、[ADR-0036](../decisions/0036-safe-save-replacement-and-recovery.md)） |
| AI の変更を戻すと、人が打った文字も消える（DOC-423） | AI がコマンドを動かす → 人が同じファイルに打って保存する → コマンドが終わる：違いをすべて、コマンドの変更として覚える → 番を戻す：現在の中身は覚えた「後」と同じなので、「前」をそのまま書く。AI の 2 つの編集の間に打った時と、書いた直後に `workspace-host` が落ち、「後」を現在のファイルで埋めた時も同じ | 編集の「後」は、書く前に決める。間に人が変えていれば、一覧の行を分ける。コマンドの間に人も保存したファイルは、自動で戻さず、並べて表示する（[ai-agent-editing.md](ai-agent-editing.md) の 4.5 節と DT-AGT-003、[data-model/agent-and-checkpoints.md](data-model/agent-and-checkpoints.md) の 2.3 節、[ADR-0058](../decisions/0058-checkpoint-store-and-revert.md)） |
| 消した拡張や、止められた拡張が動き続ける（DOC-424） | 拡張を消す：その言語サーバーを止めるきっかけがない → 文書を開いている間、動き続ける → 落ちる：待ちの後に、また起動する。または、新しいバージョンを取って置く → それがブロックリストに載る → 使われずに `Idle` になる：置いたバージョンに替わる。または、止めてから 1 年たち、一覧から外れる → 閉じていた端末を開く：止めた拡張が動く | 消す・切る・止める時は、すべてのウィンドウで、実体、起動したもの、言語サーバーを止める。どの起動前にも、まだ入っているかを見る。置いたバージョンは、替える直前にもう一度判定する。止めている拡張は、一覧から外さない（[extension-host-and-api.md](extension-host-and-api.md) の 4.4・4.9 節、[language-features.md](language-features.md) の 4.1 節、[extension-registry.md](extension-registry.md) の 4.6・6 節） |

- **採らなかった案**：
  - 一覧を並べ直しても、選んでいた候補を選んだままにする。続きを打って別の候補がぴったり合っても、前の候補が選ばれ続ける。
  - まだ見えていない一覧がある時の `Enter` をすべて改行にする。下矢印と `Enter` を続けて押すと、選んだはずの候補が入らず、改行になる。
  - 2 打目を待つかどうかを、`main` が `renderer` に通知する。通知が着く前に打った文字が、2 打目になるか文字になるかが、着く早さで変わる。
  - 3 者の比較の元のために、最初の `base` を次の保存まで残す。大きなファイルでは、全文 1 つ分の保存先を長く使う。元がなければ 2 者で比べる形で足りる。
  - コマンドの後、利用者が最後に保存したままのファイルを一覧から外す。コマンドが先に変えた分が利用者の保存に含まれていると、その変更が一覧に出ない。
  - 期限を超えた保存に、取りやめを送る。保存を 1 つずつにすれば、不要である。
- **あわせて直した食い違い**：
  - [performance-and-capacity.md](performance-and-capacity.md) の 4.3 節は、キーの割り当てを最初のキー入力前に読むとし、ADR-0003 の R3 は、拡張の割り当てを有効化時に読むとしていた。
  - ai-agent-editing の 4.5 節と 5 節は「後」を書いた後に埋めるとし、データモデルは書く前に入れるとしていた。
  - DT-DUR-003 の 1 行目は、一時ファイルをいつも消すとし、[testing-and-simulation.md](testing-and-simulation.md) の K14 は、残った中身を比べて通知するとしていた。
  - extension-registry の 6 節は、1 年を過ぎた停止を一覧から外すとし、データモデルは消さないとしていた。
  - 壊れた `base` の代わりにディスクのファイルを使う決まりは、世代を替えた後だと、未保存の編集が抜けたファイルに続きを適用することになった。`base` がファイルの中身そのものだった時だけにした。
- **残る制限**：
  - 続けて速く打った時と、一覧を見てから押した時では、同じキーでも入る候補が違うことがある。決めるのは、押した時に見えていたものである。
  - `RENAME_SWAP` のない場所（多くの共有）では、比較と入れ替えの間の書き込みに気づけない（ADR-0036 に書いたとおり）。
- **人の判断か、実機でのテストを待つもの**：
  - 共有フォルダーで、`workspace-host` が落ちた後に、依頼していた名前の変更が、共有のサーバー側で後から行われることがあるか（DOC-425）。`durability-poc` で確認する。→ 起きる時の扱いを、2026-12-26 に決めた。

「拡張機能を何十個入れても、なぜ文字の入力が遅れないのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、本当の時間の長さ、マウスで候補を選ぶ操作、IME の変換中の外からの変更、複数のファイル名の変更、コマンドの間のほかのプログラムの変更、電源断の時に記録とファイルが装置へ届く順、ローカル DB が壊れて作り直す時の拡張一覧、アプリ自身の更新と戻しである。

**試せるページを作る間に、同じ約束を破る穴がもう 2 つ見つかった。** どちらも使い捨てのモデルで確認し、同じ日に直した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| ウィンドウを開くたびに、同じ「(」から違う文字が出る（DOC-440） | 2 つの拡張が、同じ言語の「(」に違う決まりを書いている → 表を並べて読む → 後に読み終えた表が残る → 次に開くと、もう 1 つの表が後になる | 重なった表は、利用者の設定、主に受け持つと宣言した拡張、拡張の ID の順で 1 つに決める（ADR-0003 の R3） |
| 開いてすぐに押した `Tab` だけ、インデントの幅が違う（DOC-441） | 文書が見える → `Tab` を押す：既定の幅で入る → `workspace-host` が起動し、フォルダーの設定が届く → `Tab` を押す：設定の幅で入る | インデントに効く設定は、文書の中身と一緒に読む。文書は、そろってからキー入力を受ける |

- **採らなかった案**：前に開いた時の値を覚えておき、新しい値が届くまで使う。閉じている間に設定が変わっていると、同じことが起きる。
- **引き受けるもの**：遅い共有フォルダーでは、設定のファイルを読む分だけ、打てるようになるのが遅れる。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を拡張の公開者の停止に適用した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 調べている公開者が、また公開できる（DOC-554） | 検査が 2 つの拡張を止め、公開者の新しい公開も止まる → 1 つの審査が「問題なし」で終わる | 止めた理由を `publisher_stops` に 1 件 1 行で持つ。審査が外すのは、そのバージョンの行だけ（[extension-registry.md](extension-registry.md) の 4.3 節） |
| 同上 | アカウントの乗っ取りで、人が公開者を止める → 前から待っていた審査が終わる | 同上 |

前の文書は、`publish_stopped` と `suspended` を誰が書き、誰が戻すかを決めていなかった。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 2 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-057、425）。

| 問い | 決めたこと |
| --- | --- |
| ビルド B と署名の Mac を置く部屋（DOC-057） | 東京の施錠区画に 2 人で入り、署名の Mac の予備は大阪に置く（[ADR-0086](../decisions/0086-macos-and-windows-ci-environments.md)）。実際の場所と名簿は、E15 の最初に Ops が選ぶ |
| 共有フォルダーで、落ちた後に古い名前の変更が行われるか（DOC-425） | `durability-poc` で測る。起きる共有では、測った時間が過ぎるまで、判定も保存も始めない（[durability-and-recovery.md](durability-and-recovery.md) の 4.7 節） |

- **案に追加したこと**：
  - 待つのは最初の保存だけでなく、DT-DUR-003 の判定もである。判定が先だと、「書いていない」と読んだ後に、古い中身へ替わる。
  - 部屋を選び終わるまで、署名した成果物を配らない。
- **確認が残っているもの**：共有ごとの動きと、KMS の鍵で macOS の署名ができるか。どちらも実機で測る。まだ行っていない。

文書を読んで決めた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。
