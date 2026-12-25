# Decisions: CrowdStrike

CrowdStrike の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | クラウドは共通の基盤を引き継ぎ、端末のセンサーだけを Rust で作る | proposed |
| [0002](0002-sensor-in-user-space-with-rust.md) | センサーをユーザー空間で動かし、カーネルのドライバーを作らない | proposed |
| [0003](0003-detection-content-as-typed-data.md) | 検知ルールを型のあるデータにし、止まらない解釈器で読む | proposed |
| [0004](0004-ring-rollout-with-positive-health.md) | 更新をリングで広げ、正常だという報告が来た時だけ進む | proposed |
| [0005](0005-last-known-good-self-recovery.md) | 更新で壊れた端末が、前の正しい状態に自分で戻る | proposed |
| [0006](0006-sensor-failure-decision-table.md) | センサーが間に合わない時に通すか止めるかを決定表で決める | proposed |
| [0007](0007-split-detection-between-sensor-and-cloud.md) | すぐ止める検知は端末で、つなげて見つける検知はクラウドで行う | proposed |
| [0008](0008-response-automation-and-blast-limits.md) | 自動の対応を決定表で決め、一度に隔離できる台数に上限を置く | proposed |
| [0009](0009-typed-signed-remote-commands.md) | 遠隔の操作を、署名した型の決まった命令だけにする | proposed |
| [0010](0010-telemetry-minimization-and-retention.md) | 集める記録を種類ごとに決め、端末の中でマスクしてから送る | proposed |
| [0011](0011-device-identity-and-tenant-isolation.md) | 端末ごとの鍵で身元を決め、テナントを型で運ぶ | proposed |
| [0012](0012-coexist-with-os-antivirus-and-intel-boundary.md) | OS のウイルス対策と並べて使い、レピュテーションの供給は境界の後ろに置く | proposed |
| [0013](0013-agent-boundaries-and-defensive-only.md) | AI に任せる範囲と、公開文書に書かないことを決める | proposed |
| [0014](0014-windows-event-sources.md) | Windows のイベントを WESP から受け、足りない種類は OS の公開の記録で補う | proposed |
| [0015](0015-windows-blocking-without-waiting.md) | Windows では OS を待たせず、事前に渡すルールと後からの停止で止める | proposed |
| [0016](0016-windows-isolation-filters.md) | Windows の通信の隔離を、WFP の永続のフィルターで行う | proposed |
| [0017](0017-windows-protected-service-and-membership.md) | Windows の会員と署名を先に検証し、ELAM なしで守られたサービスにする | proposed |
| [0018](0018-macos-auth-events-and-deadline.md) | macOS で待たせるイベントをプロセスの起動だけにし、100ms で応答をする | proposed |
| [0019](0019-macos-network-extension.md) | macOS の通信の記録と隔離を、別の System Extension に分ける | proposed |
| [0020](0020-macos-mdm-and-extension-lifecycle.md) | macOS は MDM で許可を配れる端末だけを受け、起動を待たせない | proposed |
| [0021](0021-guard-starts-sensor-with-plan.md) | 小さな `sensor-guard` が起動の計画を渡し、2 つのプロセスが監視し合う | proposed |
| [0022](0022-recovery-state-record.md) | 復旧の記録を 2 つの面に交互に書き、正常な電源切りを失敗に数えない | proposed |
| [0023](0023-resource-limits-spool-and-failure-rows.md) | リソースとあふれの扱いを段階で決め、障害の決定表に 4 行を足す | proposed |
| [0024](0024-self-protection-and-silence-signals.md) | センサーの保護は OS の仕組みに任せ、破られる前提でクラウドに気づかせる | proposed |
| [0026](0026-event-contract-versions-and-per-contract-bundles.md) | 契約は足すだけで育て、規則のバンドルを契約のバージョンごとに作る | proposed |
| [0027](0027-three-valued-rule-evaluation.md) | 規則を「真・偽・不明」の 3 つの値で評価し、式を数えられる形に限る | proposed |
| [0028](0028-publish-gates-with-shipped-sensor-binaries.md) | 規則の公開と段上げを、出荷したセンサーでの試験と件数の条件で通す | proposed |
| [0029](0029-scoped-and-expiring-exclusions.md) | 除外に幅の上限と期限を付け、記録は止めない | proposed |
| [0031](0031-ring-seats-and-stratified-selection.md) | リングを「席」の数で管理し、前の公開が健康な端末から層に分けて選ぶ | proposed |
| [0032](0032-silence-statistics-and-control-group.md) | 無応答を「適用しない組」と比べて判定し、R5 では最後の 2,000 台を残す | proposed |
| [0033](0033-overlapping-releases-and-presigned-reverts.md) | 重なる公開をチェーンとして扱い、ロールバックを公開時に一緒に署名する | proposed |
| [0034](0034-sensor-rings-and-customer-timing-choices.md) | センサーのリングを 15 営業日で進め、顧客の遅らせはリングを抜けた後に置く | proposed |
| [0036](0036-intake-lanes-and-partitions.md) | 記録の受け口を 3 つの経路に分け、テナントごとに分割の組を割り当てる | proposed |
| [0037](0037-record-numbering-dedup-and-reconciliation.md) | 記録に端末ごとの連番を付け、重複を除き、欠落を毎日照合する | proposed |
| [0038](0038-event-time-and-late-arrival.md) | 起きた時刻を基準にし、72 時間までの遅れを判定に入れる | proposed |
| [0039](0039-event-storage-search-and-evidence.md) | 記録を列指向形式で 30 日置き、検知に関わる分だけを証拠として残す | proposed |
| [0041](0041-incident-grouping-by-links.md) | 検知どうしのつながりを決定表で決め、つながったまとまりを 1 件にする | proposed |
| [0042](0042-late-events-rejudge-cloud-detections.md) | 遅れて届いた記録で、クラウドの検知とインシデントを判定し直す | proposed |
| [0043](0043-incident-severity-and-notification.md) | インシデントの重大度を 4 段にし、通知を 1 件 1 回にまとめる | proposed |
| [0044](0044-verdict-feedback-into-rules.md) | 誤りの判定を規則の成績に使い、自動では防御を弱めない | proposed |
| [0045](0045-response-decision-table-and-approval-counting.md) | 対応の決定表を 1 つの crate に置き、承認の数え方をそろえる | proposed |
| [0046](0046-blast-limit-ledger-in-command-signer.md) | 隔離の台数を署名の境界の台帳で、署名前に数える | proposed |
| [0047](0047-isolation-as-desired-state-with-generation.md) | 隔離を「あるべき状態」と世代で持ち、つながった時に署名し直す | proposed |
| [0048](0048-offline-one-time-release-code.md) | 解除コードを、端末に出した確認の文字への応答にする | proposed |
| [0049](0049-file-quarantine-and-single-file-collection.md) | ファイルの隔離を戻せる移動にし、取得は記録にある 1 つに限る | proposed |
| [0050](0050-incident-centred-investigation-with-bounded-views.md) | 調査の画面をインシデントから始め、ツリーと検索に上限を置く | proposed |
| [0051](0051-approval-request-shows-what-is-signed.md) | 承認画面に出す中身と、鍵で署名する中身を同じにする | proposed |
| [0052](0052-ai-summary-boundary.md) | AI の要約を、ツールを持たない別の部品にし、引用を機械で確認する | proposed |
| [0053](0053-employee-notices-with-fixed-wording.md) | 社員への通知を、端末内の決まった文で出す | proposed |
| [0054](0054-fixed-roles-and-signer-bound-passkeys.md) | 役割を 7 つに固定し、承認の鍵を署名の境界に登録する | proposed |
| [0055](0055-device-enrollment-with-two-hardware-keys.md) | 端末の登録を、期限付きのトークンと 2 つのハードウェアの鍵で行う | proposed |
| [0056](0056-reenrollment-clones-and-retirement.md) | 登録のやり直しは必ず新しい端末の ID にし、同じマシンなら隔離を引き継ぐ | proposed |
| [0057](0057-tenant-context-in-typescript-and-rls.md) | TypeScript の TenantContext を 3 つの入口だけで作り、DB とも結ぶ | proposed |
| [0058](0058-two-trust-roots-and-signed-key-list.md) | センサーに 2 つの信頼のルートを持たせ、署名鍵の一覧で鍵を入れ替える | proposed |
| [0059](0059-release-signing-requires-build-evidence.md) | センサーの配布の署名に、2 つのビルドの一致と来歴を求める | proposed |
| [0060](0060-operators-have-no-device-command-path.md) | 運用者に端末への命令の経路を持たせず、記録は許可と期限で見る | proposed |
| [0061](0061-quarantined-files-stay-on-device.md) | 隔離したファイルは端末に残し、取得したものは別のアカウントに閉じる | proposed |
| [0063](0063-legal-config-catalog-with-minimal-collection.md) | 法令の未決の値を一覧で持ち、決まるまで集めない・送らない側に倒す | proposed |
| [0064](0064-legal-request-case-and-scoped-hold.md) | 捜査機関等の照会を案件で扱い、範囲と期限を決めて保全する | proposed |
| [0066](0066-silence-classified-from-heartbeats.md) | 端末の無応答を、別の経路のハートビートと予告の有無で分けて扱う | proposed |
| [0067](0067-watch-account-and-mutual-heartbeats.md) | 監視を別のアカウントに置き、監視の停止も異常として呼び出す | proposed |
| [0068](0068-fixed-peak-capacity-and-admission.md) | 最大の量に合わせて常に用意し、再送は空きの分だけ入れる | proposed |
| [0069](0069-aws-accounts-by-blast-radius.md) | AWS のアカウントを、乗っ取られた時の被害の広さで分ける | proposed |
| [0070](0070-osaka-standby-with-signing-generation.md) | 大阪は小さな待機にし、切り替えのたびに署名の世代を上げる | proposed |
| [0071](0071-physical-device-lab.md) | 60 台の実機の部屋を自前で持ち、R0 と夜の試験を起動の領域で分ける | proposed |
| [0072](0072-dual-build-and-os-vendor-signing-chain.md) | センサーを 2 か所でビルドして比べ、OS の提供者の署名後にマニフェストを署名する | proposed |
| [0073](0073-receiver-first-order-and-contract-window.md) | 受け手を先に出し、180 日前までのセンサーの契約をクラウドが受ける | proposed |
<!-- adr-index:end -->
