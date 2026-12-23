# Decisions: CrowdStrike

CrowdStrike の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | クラウドは共通の基盤を引き継ぎ、端末のセンサーだけを Rust で作る | proposed |
| [0002](0002-sensor-in-user-space-with-rust.md) | センサーを利用者の空間で動かし、カーネルのドライバーを作らない | proposed |
| [0003](0003-detection-content-as-typed-data.md) | 検知の規則を型のあるデータにし、止まらない解釈器で読む | proposed |
| [0004](0004-ring-rollout-with-positive-health.md) | 更新を輪で広げ、元気だという報告が来た時だけ進む | proposed |
| [0005](0005-last-known-good-self-recovery.md) | 更新で壊れた端末が、前の正しい状態に自分で戻る | proposed |
| [0006](0006-sensor-failure-decision-table.md) | センサーが間に合わない時に通すか止めるかを、決定表で決める | proposed |
| [0007](0007-split-detection-between-sensor-and-cloud.md) | すぐ止める検知は端末で、つなげて見つける検知はクラウドで行う | proposed |
| [0008](0008-response-automation-and-blast-limits.md) | 自動の対応を決定表で決め、一度に隔離できる台数に上限を置く | proposed |
| [0009](0009-typed-signed-remote-commands.md) | 遠隔の操作を、署名した型の決まった命令だけにする | proposed |
| [0010](0010-telemetry-minimization-and-retention.md) | 集める記録を種類ごとに決め、端末の中で伏せてから送る | proposed |
| [0011](0011-device-identity-and-tenant-isolation.md) | 端末ごとの鍵で身元を決め、テナントを型で運ぶ | proposed |
| [0012](0012-coexist-with-os-antivirus-and-intel-boundary.md) | OS のウイルス対策と並べて使い、評判の供給は境界の後ろに置く | proposed |
| [0013](0013-agent-boundaries-and-defensive-only.md) | AI に任せる範囲と、公開の文書に書かないことを決める | proposed |
<!-- adr-index:end -->
