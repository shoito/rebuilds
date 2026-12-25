# Decisions: VS Code

VS Code の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-stack-process-model-and-original-parts.md) | Rust のコアと Web の技術の画面を CEF に載せ、危ないものを別のプロセスに置く | proposed |
| [0002](0002-text-buffer-and-versioning.md) | 本文を不変の B+ ツリーの rope で持ち、バージョン付きのコピーを配る | proposed |
| [0003](0003-keystroke-path-and-latency-budget.md) | キー入力から画面までの経路では、拡張・LSP・ディスク・ネットワークを待たない | proposed |
| [0004](0004-rendering-ime-and-accessibility.md) | 見える行だけを DOM で描き、入力は EditContext で受け、読み上げに同じ本文を渡す | proposed |
| [0005](0005-workspace-trust.md) | 開いたフォルダーは信頼するまで、中のものを実行しない | proposed |
| [0006](0006-extension-isolation-permissions-and-api.md) | 拡張は WASM の部品として隔離し、宣言した権限とバージョン付きの API だけを渡す | proposed |
| [0007](0007-extension-registry-supply-chain.md) | 拡張はレジストリが署名したマニフェストからだけ入れ、検査・待ち・取り下げを通す | proposed |
| [0008](0008-durability-save-and-crash-recovery.md) | 未保存の編集をローカルの記録に残し、保存は置き換えで行い、外の変更を上書きしない | proposed |
| [0009](0009-lsp-versioned-requests-and-stale-results.md) | LSP のリクエストを本文のバージョンに結び、古い結果は種類ごとの表で捨てるか直す | proposed |
| [0010](0010-agent-boundaries.md) | AI エージェントを、署名・公開・取り下げ・安全の表・予算の値から外す | proposed |
| [0011](0011-app-update-and-rollback.md) | アプリは段階で自動更新し、起動できなければ前のバージョンに戻す | proposed |
| [0012](0012-ai-agent-edits-and-commands.md) | AI の編集は戻せる形で適用して後から表示し、コマンドは実行前に人が許す | proposed |
| [0013](0013-telemetry-and-privacy.md) | 計測は同意した人からだけ集め、ソースコード・パス・打った文字を型で送れなくする | proposed |
| [0014](0014-rope-leaf-node-layout-and-line-breaks.md) | rope のリーフと節の大きさ、改行の数え方、古いツリーの片付け | proposed |
| [0015](0015-undo-units-and-history-with-agent-edits.md) | 取り消しは 1 本の列で持ち、AI の編集は列の外に置いて位置をずらす | proposed |
| [0016](0016-anchors-and-replica-delivery.md) | 印を相対の長さのツリーで持ち、コピーは差分をまとめて送り、照合する | proposed |
| [0017](0017-text-encodings-and-lossless-open.md) | 文字コードは推定してよいが、元のバイトに戻ることを確認してから編集を許す | proposed |
| [0019](0019-ui-protocol-frames-and-viewport.md) | 画面には見える行の差分だけを番号付きのフレームで送る | proposed |
| [0020](0020-line-wrapping-with-width-table.md) | 折り返しは幅の表で main が決め、測り直しは後から適用する | proposed |
| [0021](0021-input-sequence-key-gate-and-editcontext.md) | 入力に番号を付けて EditContext と本文を揃え、キーのゲートを renderer に置く | proposed |
| [0022](0022-text-diff-engine-and-diff-view.md) | 差分は 1 つの自作の部品で計算し、期限を超えたら粗い差分を出す | proposed |
| [0024](0024-settings-layers-and-safety-classes.md) | 設定は 4 つの層で重ね、項目ごとの安全区分でワークスペースの値を絞る | proposed |
| [0025](0025-window-per-workspace-and-ui-state.md) | 1 つのウィンドウに 1 つのワークスペースを開き、画面の状態を本文と別に残す | proposed |
| [0026](0026-organization-policy-via-os-management.md) | 組織の設定は OS の端末の管理から受け、利用者の設定より厳しい側にだけ適用する | proposed |
| [0027](0027-grammar-wasm-host-and-incremental-parsing.md) | 文法は WASM にしてサンドボックスの syntax-host で動かし、解析を細かく区切る | proposed |
| [0028](0028-color-tokens-and-overlay-order.md) | 色は意味の番号で送り、重なりは属性ごとに上の層が勝つ | proposed |
| [0029](0029-tree-sitter-provenance-and-engine-boundary.md) | tree-sitter を汎用部品として使い、置き換えの境界を置く | proposed |
| [0030](0030-exec-protocol-multiplexing-and-resume.md) | `exec-protocol` は 1 本の接続に 4 つの組を重ねて運ぶ | proposed |
| [0031](0031-watch-events-as-hints-and-rescan.md) | 監視の通知は手がかりとし、実物を読んで決め、あふれたら走査し直す | proposed |
| [0032](0032-file-identity-names-and-case.md) | ファイルは名前のまま持ち、同じかどうかは OS の ID とフォルダーの性質で決める | proposed |
| [0033](0033-folder-search-by-streaming-scan-and-journaled-replace.md) | フォルダーの検索は索引なしの走査で流し、置き換えは記録付きで 1 ファイルずつ行う | proposed |
| [0034](0034-local-stores-one-writer-per-file.md) | ローカルの保存先は、1 つのファイルを 1 つのプロセスだけが書く | proposed |
| [0035](0035-recovery-log-format-and-base.md) | 復元の記録は、文書ごとの「元の全文 + 変更の列」にし、元は後からコピーする | proposed |
| [0036](0036-safe-save-replacement-and-recovery.md) | 保存は入れ替え後にも比べ、置き換えられない時は記録付きでその場に書く | proposed |
| [0037](0037-three-way-merge-as-proposal.md) | 外の変更との競合は、最後に合っていた本文を元に 3 者で比べ、取り込みは人が決める | proposed |
| [0038](0038-restore-order-and-unreadable-logs.md) | 復元は見えている文書から行い、読めない記録は消さずに脇へ置く | proposed |
| [0039](0039-shared-javascript-engine-for-extensions.md) | TypeScript の拡張は JavaScript のバンドルで配り、エンジンはアプリが持つ | proposed |
| [0040](0040-extension-call-model-and-backpressure.md) | 拡張は 1 つずつ順に呼び、待ちの列のオーバーフローは呼び出しの種類で決める | proposed |
| [0041](0041-extension-api-major-version-adapters.md) | 古い大きい番号の API は、最新の内部の API へ変換する層で支える | proposed |
| [0042](0042-extension-crash-attribution-and-quarantine.md) | ホストごと落とした拡張を、動いていた印と隔離のプロセスで絞り込む | proposed |
| [0043](0043-separate-host-for-process-capable-extensions.md) | プログラムを起動できる拡張は、別の extension-host で動かす | proposed |
| [0045](0045-language-server-declaration-and-lifecycle.md) | 言語サーバーは拡張の manifest で宣言させ、`workspace-host` が起動して監視する | proposed |
| [0046](0046-completion-filtering-and-acceptance.md) | 補完はローカルで絞り込み、確定のキーは「現在の本文に合う、見えている候補」にだけ適用する | proposed |
| [0047](0047-overlapping-language-servers.md) | 複数の言語サーバーの応答は、機能ごとに「合わせる」か「1 つを選ぶ」かを決める | proposed |
| [0048](0048-applying-workspace-edits.md) | 複数のファイルの書き換えは、先にすべてを確認し、バックアップを取ってから一度に適用する | proposed |
| [0049](0049-terminal-state-in-pty-host-and-frames.md) | 端末の画面の状態は `pty-host` が持ち、画面には最新のコマだけを送る | proposed |
| [0050](0050-terminal-rendering-with-webgl-grid.md) | 端末のグリッドは WebGL で描き、読み上げには同じ行の文字を渡す | proposed |
| [0051](0051-shell-integration-with-nonce-marks.md) | シェルとの連携は起動時に差し込み、合い言葉の付いた印だけを信じる | proposed |
| [0052](0052-terminal-sequence-allowlist-and-safe-links.md) | 端末の出力は、許した列だけを解釈し、ローカルに効くものは人の操作を要する | proposed |
| [0053](0053-git-cli-runner-and-minimum-version.md) | Git は利用者のマシンのコマンドを `git-runner` だけから動かす | proposed |
| [0054](0054-git-status-refresh-and-large-repositories.md) | Git の状態は監視をきっかけに 1 本ずつ取り直し、費用に合わせて間を空ける | proposed |
| [0055](0055-partial-staging-and-guarded-discard.md) | 部分のステージは Git の差分から作った patch で行い、捨てる前にバックアップを取る | proposed |
| [0056](0056-credential-relay-and-repository-config-guard.md) | Git の資格情報は中継だけして保存せず、リポジトリの設定は信頼の範囲と自動の実行で抑える | proposed |
| [0057](0057-agent-turn-and-approval-ticket.md) | 許可は `main` が出す券にし、表示した操作の中身と結ぶ | proposed |
| [0058](0058-checkpoint-store-and-revert.md) | バックアップはコンテンツハッシュで置き、戻す時は AI が最後に書いた中身と比べる | proposed |
| [0059](0059-agent-command-sandbox.md) | AI のコマンドのサンドボックスは OS の仕組みで作り、起動のたびに効いているかを試す | proposed |
| [0060](0060-model-provider-adapter.md) | 提供者の違いは薄い変換の層に閉じ、送信先を自動で変えない | proposed |
| [0061](0061-execution-defining-files-and-instructions.md) | 実行を決めるファイルは 1 つの一覧で決め、AI への指示の文は許可に影響させない | proposed |
| [0063](0063-publisher-identity-and-names.md) | 公開は公開者の本人の証拠とバンドルの中身を結び、名前は再利用しない | proposed |
| [0064](0064-publication-scan-and-human-review.md) | 公開の可否は検査結果の表で決め、疑いは人が見る | proposed |
| [0065](0065-tuf-roles-and-evidence-based-online-signing.md) | 拡張とアプリのマニフェストを分け、拡張のマニフェストは証拠を確認して自動で署名する | proposed |
| [0066](0066-client-evaluated-extension-rollout.md) | 拡張の待ちと段階は、署名した時刻からローカルで計算する | proposed |
| [0067](0067-signer-held-credentials-for-evidence.md) | 証拠を確認する公開鍵と CI の組を署名側が自分で持つ | proposed |
| [0069](0069-version-slots-and-fixed-launcher.md) | 変えない小さな launcher が、2 つの保存先のどちらを起動するか決める | proposed |
| [0070](0070-rollout-judgement-with-small-samples.md) | 段階的な配布は、1 件でも止め、台数が足りない項目は「判定できない」とする | proposed |
| [0071](0071-cef-branch-tracking-and-urgent-updates.md) | CEF は Extended のブランチを追い、急ぐ修正を深刻さと届き方で選ぶ | proposed |
| [0072](0072-reproducible-unsigned-build-and-signing.md) | 2 か所で作って一致した成果物だけを署名の境界で署名する | proposed |
| [0073](0073-single-writer-for-slot-switching.md) | 保存先の切り替えは launcher だけが書き、ほかは依頼するだけにする | proposed |
| [0074](0074-trust-record-identity-and-revocation.md) | 信頼の記録を、フォルダーの実体と結び、取り消しで実行側を止める | proposed |
| [0075](0075-spawn-guard-launch-specs.md) | 子プロセスは、種類ごとの型を持つ起動の仕様からだけ起動する | proposed |
| [0076](0076-secret-broker-and-os-key-store.md) | シークレットは `secret-broker` だけが OS の鍵の保管から読み、使うプロセスにだけ渡す | proposed |
| [0077](0077-renderer-lockdown-and-untrusted-rich-text.md) | 画面のプロセスをネットワークから切り、外から来た文は決まった部品のツリーに変えて描く | proposed |
| [0078](0078-telemetry-events-and-consent.md) | 計測はローカルで 1 時間ごとの数にまとめ、同意を目的ごとに分けて記録する | proposed |
| [0079](0079-crash-reports-reduced-on-device.md) | 異常終了の記録はローカルでアドレスだけに縮め、メモリのコピーをすぐ消す | proposed |
| [0080](0080-service-sli-without-device-ids.md) | 端末の届きの SLI は、端末の ID なしに、持っている番号の割合で数える | proposed |
| [0081](0081-latency-marks-and-paired-gate.md) | キー入力のゲートは、専用マシンで前のコードと交互に測って判定する | proposed |
| [0082](0082-memory-budgets-and-pressure-steps.md) | メモリはプロセスごとに予算を持ち、足りない時は決めた順に手放す | proposed |
| [0083](0083-single-limits-table-and-visible-degradation.md) | ローカルの上限を 1 つの表で持ち、超えたら機能ごとに切って通知する | proposed |
| [0084](0084-aws-accounts-and-network.md) | 署名・検体の実行・計測を、レジストリと別の AWS アカウントに置く | proposed |
| [0085](0085-distribution-continuity-and-osaka-dr.md) | 配布は大阪の複製へ自動で切り替え、公開は人が切り替える | proposed |
| [0086](0086-macos-and-windows-ci-environments.md) | 機能の試験は借りたマシン、遅れの計測は自前の実機、署名は別のマシンで行う | proposed |
| [0087](0087-simulators-with-one-seed.md) | コアは 1 つのシードで再現する中のモデル、OS と外部のツールは別のモデルで試す | proposed |
| [0088](0088-crash-and-power-loss-injection.md) | 異常終了は本物のプロセスを止めて、電源断は書き込みの記録の再生で試す | proposed |
| [0089](0089-ui-driver-and-manual-test-records.md) | 画面は意味のツリーで確認し、手動試験は人の名前付きの記録だけを合格とする | proposed |
<!-- adr-index:end -->
