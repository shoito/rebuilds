# Decisions: VS Code

VS Code の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-stack-process-model-and-original-parts.md) | Rust の核と Web の技術の画面を CEF に載せ、危ないものを別のプロセスに置く | proposed |
| [0002](0002-text-buffer-and-versioning.md) | 本文を不変の B+ 木の rope で持ち、バージョンつきの写しを配る | proposed |
| [0003](0003-keystroke-path-and-latency-budget.md) | 打鍵から画面までの経路では、拡張・LSP・ディスク・網を待たない | proposed |
| [0004](0004-rendering-ime-and-accessibility.md) | 見える行だけを DOM で描き、入力は EditContext で受け、読み上げに同じ本文を渡す | proposed |
| [0005](0005-workspace-trust.md) | 開いたフォルダーは信頼するまで、中のものを実行しない | proposed |
| [0006](0006-extension-isolation-permissions-and-api.md) | 拡張は WASM の部品として隔離し、宣言した権限とバージョンつきの API だけを渡す | proposed |
| [0007](0007-extension-registry-supply-chain.md) | 拡張はレジストリが署名した目録からだけ入れ、検査・待ち・取り下げを通す | proposed |
| [0008](0008-durability-save-and-crash-recovery.md) | 未保存の編集を手元の記録に残し、保存は置き換えで行い、外の変更を上書きしない | proposed |
| [0009](0009-lsp-versioned-requests-and-stale-results.md) | LSP の要求を本文のバージョンに結び、古い結果は種類ごとの表で捨てるか直す | proposed |
| [0010](0010-agent-boundaries.md) | AI エージェントを、署名・公開・取り下げ・安全の表・予算の値から外す | proposed |
| [0011](0011-app-update-and-rollback.md) | アプリは段階で自動更新し、起動できなければ前のバージョンに戻す | proposed |
| [0012](0012-ai-agent-edits-and-commands.md) | AI の編集は戻せる形で当てて後から見せ、コマンドは実行の前に人が許す | proposed |
| [0013](0013-telemetry-and-privacy.md) | 計測は同意した人からだけ集め、ソースコード・パス・打った文字を型で送れなくする | proposed |
<!-- adr-index:end -->
