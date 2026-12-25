# Roadmap: VS Code

Epic と Story の計画。何を作るかは [intent.md](intent.md)、全体像は [architecture/](architecture/README.md)、品質は [quality.md](quality.md) にある。

## 進め方の原則

- **最初に測るツールを作る。** キー入力の計測と基準のマシンを E1 で先に作り、どの Epic も、前のリリースとの差を見ながら進める。
- **約束を危うくする前提を先に潰す。** 画面の土台、キー入力の予算、本文の構造、IME の 4 つの PoC を機能の前に行う。
- **純粋な crate から作る。** 本文、復元の記録、LSP の状態、許可の表は、画面と OS なしで試験を通してから、プロセスに載せる。
- **早く自分たちで使う。** walking skeleton の後は、このエディタでこのエディタを書く。
- **安全の表は機能より先に置く。** `trust-gate`・`spawn-guard`・`capability-check`・`agent-policy` は、最初の利用者の機能と同じ Story か、その前に入れる。

**walking skeleton**（E1〜E6 の一部）：1 つのフォルダーを開き、ファイルを日本語で編集し、保存し、強制終了しても戻る。2 つの OS で動き、キー入力の遅れが毎晩記録される。

## Epic

E1〜E17 が S1。E1 と E2 がすべての土台になる。矢印は主な依存だけを書いた（E6 から E15・E16 へなど、下の表にある残りは省いた）。

```mermaid
flowchart LR
    e1["E1 計測と試験<br/>E2 シェル"] --> e3["E3 編集のコア"]
    e3 --> e4["E4 描画・入力"]
    e1 --> e5["E5 ワークスペース"]
    e3 --> e6["E6 失わない編集"]
    e5 --> e6
    e3 --> e8["E8 構文の色"]
    e5 --> e7["E7 検索<br/>E13 Git"]
    e5 --> e10["E10 信頼と安全"]
    e10 --> e9["E9 拡張"]
    e10 --> e12["E12 端末"]
    e9 --> e11["E11 言語機能"]
    e9 --> e14["E14 レジストリ"]
    e6 --> e7
    e7 --> e11
    e14 --> e15["E15 更新と配布"]
    e12 --> e16["E16 AI の編集"]
```

E17 は全部の Epic の後に行う。E4 と E15 は、最初の社内の配布前に終える。

| Epic | 目的 | 段階 | 依存 |
| --- | --- | --- | --- |
| E1 計測と試験の土台 | 遅れを測り、2 つの OS で試し、前提を確認する | S1 | なし |
| E2 シェル | CEF、プロセスの管理、ウィンドウ、コマンド、設定 | S1 | E1 |
| E3 編集のコア | 本文、取り消し、複数のカーソル | S1 | E1 |
| E4 描画・入力・IME・読み上げ | 見える行、EditContext、読み上げ | S1 | E2、E3 |
| E5 ワークスペース | ファイル、監視、`exec-protocol` | S1 | E2 |
| E6 失わない編集 | 復元の記録、保存、競合、バックアップの保存先 | S1 | E3、E5 |
| E7 検索 | フォルダー全体の検索と置き換え | S1 | E5、E6（バックアップの保存先） |
| E8 構文の色 | 変わった所だけの解析と色 | S1 | E3 |
| E9 拡張のホストと API | 隔離、権限、有効化、SDK | S1 | E3、E10 |
| E10 信頼と安全 | 信頼の表、起動の番人、脅威モデル | S1 | E5 |
| E11 言語機能 | LSP のクライアントと画面 | S1 | E7（`bulk-edit`）、E9 |
| E12 端末 | pty、ConPTY、画面 | S1 | E10 |
| E13 Git | 基本の操作 | S1 | E5、E6（3 者の比較、バックアップの保存先）、E10 |
| E14 レジストリ | 公開から取り下げまで | S1 | E9 |
| E15 アプリの更新と配布 | 署名、段階、ロールバック | S1 | E2、E6、E14（署名の境界と配布のネットワーク） |
| E16 AI の編集 | 編集、バックアップ、コマンド | S1 | E6、E10、E12 |
| E17 計測と S1 の判定 | 同意した計測、成功基準の判定 | S1 | すべて |
| E18 リモート開発 | 実行側を遠くのマシンで動かす | S2 | E17 |
| E19 デバッガー（DAP） | 公開の仕様でつなぐ | S2 | E17 |
| E20 ノートブック | セルの本文と実行 | S2 の後 | E17 |
| E21 実時間の共同編集 | 本文の同時編集 | S2 の後 | E18 |
| E22 ブラウザで動くもの | 画面側をブラウザへ | S2 の後 | E18 |
| E23 設定の同期 | 暗号化した設定の同期 | S2 | E17 |

## Story の候補

中身と要件の ID は、領域の文書の 9 節「Story の候補」にある。ここは、どの Epic でどれを作るかだけを持つ。

| Epic | Story（領域） | 注意 |
| --- | --- | --- |
| E1 | `core-sim-foundation`、`fs-sim-and-conformance`、`lsp-sim-and-ext-sim`、`check-loop`（[testing-and-simulation](architecture/testing-and-simulation.md)）<br/>`keystroke-latency-poc`、`ui-shell-poc`、`latency-marks-and-clock`、`reference-machines-and-photosensor`、`paired-latency-gate`、`budgets-toml`、`nightly-scenarios`（[performance-and-capacity](architecture/performance-and-capacity.md)）<br/>`text-buffer-poc`（[editor-core](architecture/editor-core.md)）<br/>`two-os-ci`、`reference-machine-runners`（[infrastructure](architecture/infrastructure.md)）<br/>`local-performance-view`（[telemetry-and-observability](architecture/telemetry-and-observability.md)） | 依存関係の一覧の検査（`deps-policy`）は `two-os-ci` に含める。`ext-sim` は `lsp-sim-and-ext-sim` と同じもの |
| E2 | `process-supervisor`、`window-and-layout`、`command-registry`、`settings-layers`、`settings-ui`、`localization`（[workbench-and-settings](architecture/workbench-and-settings.md)）<br/>`renderer-lockdown`、`rich-text`（[security-and-workspace-trust](architecture/security-and-workspace-trust.md)）<br/>`limits-and-banners`、`memory-ledger-and-pressure`（[performance-and-capacity](architecture/performance-and-capacity.md)）<br/>`crash-summary-local`（[telemetry-and-observability](architecture/telemetry-and-observability.md)）<br/>`ui-driver`（[testing-and-simulation](architecture/testing-and-simulation.md)） | プロセスの起動と監視は workbench-and-settings が持つ |
| E3 | `rope-and-positions`、`transaction-and-origins`、`undo-history`、`multi-cursor`、`mark-set`、`replica-delivery`、`encodings-and-line-endings`、`find-in-document`（[editor-core](architecture/editor-core.md)） | — |
| E4 | `ime-a11y-poc`、`ui-protocol-frames`、`visible-rows`、`line-wrapping`、`text-input-bridge`、`keymap-and-key-gate`、`reading-dom`、`text-diff`、`diff-view`、`invisible-characters`（[rendering-and-input](architecture/rendering-and-input.md)）<br/>`ime-replay`、`manual-test-records`（[testing-and-simulation](architecture/testing-and-simulation.md)） | — |
| E5 | `large-workspace-poc`、`exec-protocol-core`、`file-open-beneath`、`watcher-and-index`、`file-operations`（[workspace-and-files](architecture/workspace-and-files.md)） | — |
| E6 | `durability-poc`、`recovery-log-core`、`safe-save-replace`、`safe-save-in-place`、`disk-conflicts`、`three-way-merge`、`close-and-restore`（[durability-and-recovery](architecture/durability-and-recovery.md)）<br/>`checkpoint-store`（[ai-agent-editing](architecture/ai-agent-editing.md)）<br/>`ui-state-restore`（[workbench-and-settings](architecture/workbench-and-settings.md)）<br/>`crash-injection`、`power-loss-replay`（[testing-and-simulation](architecture/testing-and-simulation.md)） | `checkpoint-store` は保存先、掃除、障害注入まで。AI の番とのつなぎは E16。E7・E11・E13 が先に使う |
| E7 | `folder-search`、`folder-replace`（[workspace-and-files](architecture/workspace-and-files.md)）<br/>`bulk-edit`（[language-features](architecture/language-features.md)） | `bulk-edit` を先に作り、`folder-replace` が使う。E11 の名前の変更も同じものを使う |
| E8 | `syntax-wasm-poc`、`syntax-host-and-replica`、`grammar-build-pipeline`、`color-tokens-and-theme`、`first-15-languages`、`language-injection`、`folding-and-structural-selection`（[syntax-highlighting](architecture/syntax-highlighting.md)） | 始める前に、文法の条件の法務の結論（L4）が必要（ADR-0029） |
| E9 | `ext-runtime-poc`、`extension-host-scheduler`、`wit-api-1-0`、`js-runtime`、`activation-and-manifest`、`permission-prompts`、`crash-quarantine`、`extension-state`、`declarative-views`、`extension-sdk`、`poison-extension-suite`（[extension-host-and-api](architecture/extension-host-and-api.md)）<br/>`capability-check`（[security-and-workspace-trust](architecture/security-and-workspace-trust.md)）<br/>`extension-grammars`（[syntax-highlighting](architecture/syntax-highlighting.md)）<br/>`extension-load-view`（[telemetry-and-observability](architecture/telemetry-and-observability.md)） | `extension-grammars` のレジストリ側は E14 |
| E10 | `threat-model-and-corpus`、`trust-gate`、`spawn-guard`、`shell-environment`、`secret-broker`、`host-process-sandbox`（[security-and-workspace-trust](architecture/security-and-workspace-trust.md)）<br/>`settings-safety`（[workbench-and-settings](architecture/workbench-and-settings.md)） | — |
| E11 | `lsp-codec-and-negotiation`、`document-sync`、`server-supervisor`、`stale-result-policy`、`completion`、`diagnostics`、`navigation`、`formatting-and-rename`、`first-five-languages`（[language-features](architecture/language-features.md)）<br/>`semantic-overlay`（[syntax-highlighting](architecture/syntax-highlighting.md)） | — |
| E12 | `vt-core`、`pty-and-conpty`、`terminal-frames`、`terminal-webgl`、`terminal-input-and-ime`、`shell-integration`、`terminal-links`、`terminal-accessibility`（[terminal](architecture/terminal.md)） | — |
| E13 | `git-runner`、`git-status`、`git-stage-and-commit`、`git-discard-with-undo`、`git-branches-and-sync`、`git-askpass`、`git-conflicts`（[git](architecture/git.md)） | — |
| E14 | `registry-scan-poc`、`publisher-accounts`、`ci-trusted-publishing`、`name-rules`、`publish-pipeline`、`sandboxed-run`、`review-console`、`tuf-key-ceremony`、`metadata-signer`、`client-metadata`、`report-and-takedown`、`registry-search`（[extension-registry](architecture/extension-registry.md)）<br/>`aws-accounts-and-network`、`distribution-edge`、`osaka-mirror-and-dr`、`signing-boundary`、`scan-isolation`（[infrastructure](architecture/infrastructure.md)）<br/>`service-sli-and-watch`（[telemetry-and-observability](architecture/telemetry-and-observability.md)）<br/>`service-load-test`（[performance-and-capacity](architecture/performance-and-capacity.md)） | `signing-boundary` は 2 つのマニフェストに共通の枠組みを作る |
| E15 | `cef-update-poc`、`launcher-and-slots`、`updater`、`reproducible-build`、`app-signing-and-notarization`、`staged-rollout`、`upstream-watch`、`third-party-notices`、`org-update-policy`、`non-booting-samples`（[app-update-and-delivery](architecture/app-update-and-delivery.md)）<br/>`release-build-pair`、`os-signing-environment`（[infrastructure](architecture/infrastructure.md)）<br/>`organization-policy`（[workbench-and-settings](architecture/workbench-and-settings.md)）<br/>`rollout-inputs`（[telemetry-and-observability](architecture/telemetry-and-observability.md)） | — |
| E16 | `agent-sandbox-poc`、`agent-policy`、`approval-ticket`、`agent-edit-and-review`、`agent-command`、`provider-adapters`、`agent-turn`、`provider-consent-and-disclosure`、`injection-corpus`（[ai-agent-editing](architecture/ai-agent-editing.md)）<br/>`model-sim`（[testing-and-simulation](architecture/testing-and-simulation.md)） | — |
| E17 | `telemetry-schema-and-consent`、`crash-upload-and-symbols`、`telemetry-intake`（[telemetry-and-observability](architecture/telemetry-and-observability.md)）<br/>`security-reporting`（[security-and-workspace-trust](architecture/security-and-workspace-trust.md)） | ほかに、試用、K1〜K12 の判定、`nightly-scenarios` と `service-load-test` の通し、runbooks の残り。L1・L2 の結論が必要 |

## エージェントに任せないこと

正本は [ADR-0010](decisions/0010-agent-boundaries.md)。

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| アプリとマニフェストの署名、段階を進めること | すべての利用者のマシンで動き、後から直せない | 別のアカウントの鍵。人の承認が必要な署名と、証拠で自動署名を表で分け、どちらもエージェントに依頼する資格情報がない。自動で止める条件 |
| 拡張の承認、取り下げ、広がりの停止、ロールバック | 誤れば、悪意を通すか、人の仕事を止める | 人のパスキー、記録、毎週の見直し |
| 予算と上限値、復元の約束を緩めること | 1 回の緩めは見えず、積もると約束が崩れる | `budgets.toml` の CODEOWNERS、専用マシンのゲート |
| 信頼・権限・AI の許可の表を緩めること | 利用者のマシンの保護の最後の線 | 表の正解を QA とセキュリティが持つ。異常系の試験 |
| 拡張の API を消す・変えること | 他人の拡張を壊す | WIT の差分の検査、古いサンプル |
| 計測の項目を追加すること | シークレットが漏れる入口になる | 型、監視用文字列、PM と法務の確認 |
| IME・読み上げ・実際の遅れの合格の判定 | 人の指と耳でしか確認できない | 人の名前と日付の記録がなければ、リリースのゲートが開かない |
| 法務の確認待ち（L1〜L8）の結論 | 法令の解釈はエージェントが決めない | spec の承認の停止 |

## 延期リスト

| 項目 | 段階 | 理由 |
| --- | --- | --- |
| リモート開発、デバッガー、設定の同期 | S2 | 利用者が決めた範囲。境界だけ守る |
| ノートブック、共同編集、ブラウザ | S2 の後 | 同上 |
| Linux のデスクトップ版 | S2 の始めに決める | P1 |
| Vim のような操作の体系 | S2 の候補 | P2 |
| 拡張の HTML の画面 | S2 の候補 | P6 |
| アプリの差分の配布 | S2 | S1 の量なら全体の配布で足りる |
| 別の作業ツリーで並行に動く AI | S2 の候補 | [ADR-0012](decisions/0012-ai-agent-edits-and-commands.md) |
| タスク（フォルダーに書いたコマンドを名前で動かす） | S2 の候補 | S1 は端末で足りる（[ADR-0005](decisions/0005-workspace-trust.md)） |
| AI の外部ツールの接続（MCP） | S2 の候補 | P13 |
| 拡張のページの評価と感想 | S2 の候補 | P11 |
| Intel の Mac、arm64 の Windows | S1 では支えない。その後は決めていない | P12 |
| 1 つのウィンドウに複数のフォルダー | S2 の候補 | [ADR-0025](decisions/0025-window-per-workspace-and-ui-state.md) |
| 再起動後も残る取り消し | S2 の候補 | [ADR-0015](decisions/0015-undo-units-and-history-with-agent-edits.md) |
| 右の全体図（縮小の図） | 決めていない | スクロールの棒の印で始める |
| 512 MB を超えるファイル | S3 | 読み取り専用部分の読み込みが必要 |
| 本家の拡張の互換 | 扱わない | [intent.md](intent.md) の Non-goals |
