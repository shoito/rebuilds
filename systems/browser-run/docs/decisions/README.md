# Decisions: Browser Run

Browser Run の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 制御の面は共通の AWS 基盤、ブラウザは東京のベアメタルに置く | proposed |
| [0002](0002-microvm-isolation-and-threat-model.md) | 1 セッションに 1 つの microVM を当て、ブラウザは破られる前提で守る | proposed |
| [0003](0003-single-use-vms-and-warm-pool.md) | VM は 1 回で捨て、温めた未使用の VM の数で待ち時間を抑える | proposed |
| [0004](0004-session-lifecycle-drain-and-patching.md) | セッションは動かさず、6 時間の寿命と drain で新しいブラウザへ替える | proposed |
| [0005](0005-cdp-gateway-and-command-allowlist.md) | CDP は VM の外の中継で読み、許可の一覧にある命令だけを通す | proposed |
| [0006](0006-egress-proxy-and-ssrf.md) | ブラウザの通信は VM の外のプロキシだけを通し、送り先をそこで決める | proposed |
| [0007](0007-secrets-out-of-context-logs-and-recordings.md) | 秘密は参照で渡し、文脈・ログ・記録に値を出さない | proposed |
| [0008](0008-live-view-and-control-lock.md) | 操作権は 1 つだけにし、人が持つ間は自動の操作を中継で止める | proposed |
| [0009](0009-recording-format-masking-retention.md) | 記録を「操作の記録」と「画面の記録」に分け、信頼の度合いを変える | proposed |
| [0010](0010-prompt-injection-and-approval-gates.md) | 悪い指示は見抜けない前提で、外の関門と人の承認で被害を絞る | proposed |
| [0011](0011-crawler-identity-and-politeness.md) | クローラーは署名で名乗り、全テナントの合計でオリジンごとに速さを守る | proposed |
| [0012](0012-metering-quotas-and-fairness.md) | 使用量はホストの単調時計で測り、同時の数は台帳のトランザクションで数える | proposed |
| [0013](0013-agent-boundaries.md) | 作り手のエージェントを、本番の VM・秘密・記録・関門の値から外す | proposed |
<!-- adr-index:end -->
