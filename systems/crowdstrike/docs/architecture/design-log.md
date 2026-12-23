# Design log: CrowdStrike

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

## 2026-12-23：統合

16 本の領域の文書を読み合わせ、食い違いを解いた。ADR はどれも `proposed` のままで、人の承認はまだない。PoC はまだ 1 つも行っていない。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| Windows の仕組みを使える条件が「未検証」のままだった | WESP の最初のリリースで登録できるのは MVI の会員だけ。最も大きいリスクとして書き、`mvi-and-signing-readiness` を E2 の最初に置く。遅れれば macOS を先に出す案を PM が決める。ドライバーを近道にしない | [README.md](README.md)、[intent.md](../intent.md)、[roadmap.md](../roadmap.md)、[ADR-0002](../decisions/0002-sensor-in-user-space-with-rust.md)、[ADR-0017](../decisions/0017-windows-protected-service-and-membership.md) |
| ELAM のドライバーを使うかどうか | 使わない。守られたサービスを使えるかは PoC で確かめる | ADR-0002、[ADR-0072](../decisions/0072-dual-build-and-os-vendor-signing-chain.md)、[delivery.md](delivery.md) |
| 障害の時の表が、Windows では実現できない行を持っていた | OS を待たせて止める行は macOS だけ。Windows は [ADR-0015](../decisions/0015-windows-blocking-without-waiting.md) に従う | [ADR-0006](../decisions/0006-sensor-failure-decision-table.md) |
| 「悪い規則は必ず R2 で止まる」と読めた | 1% 以上の端末で起き、失敗を報告できる不具合が、約 98% の見込みで R2 までに止まる。0.1% の不具合は R2 で 12%。残りは自力の復旧で抑える | README、intent、[quality.md](../quality.md)、[runbooks](../runbooks/README.md)、[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md) |
| **ADR-0004 の誤り**：1 つのテナントから選ぶ上限を、R2 も R3 も 5% としていた。30 テナントの合計は 3,000 台で、R3 の 6,000 台を選べない | R2 は 5%、R3 は 15% に直した（[ADR-0031](../decisions/0031-ring-seats-and-stratified-selection.md)） | ADR-0004、[content-and-sensor-rollout.md](content-and-sensor-rollout.md) |
| 止まる条件が、台数の少ない輪で厳しすぎた | **条件の一部を緩めた。** 台数の下限を足した。初めの条件では、R1 の 150 台で 3 台の沈黙が 2.0 ポイントになり、何も悪くない公開の約 2% が止まる。それが続くと、人が理由を見なくなる。引き換えに、R1 で 3 台か 4 台の沈黙、R1 から後で 2 台までの異常終了は、これだけでは止まらない。R0 は 1 台で止まるように厳しくし、R3 から後には偶然の幅の 4 倍の条件を足した | ADR-0004、quality、runbooks |
| 緊急の道の長さ（2 時間か 2 時間 30 分か） | R5 が開くまで 2 時間、全部で約 2 時間 30 分。検証の部屋の切り替えが要れば最大 2 時間 40 分 | ADR-0004、[ADR-0058](../decisions/0058-two-trust-roots-and-signed-key-list.md)、content-and-sensor-rollout、runbooks |
| 戻しに 2 人の承認を待つと遅れる | 戻しは公開の時に承認し、署名しておく。止まれば自動で配る。再開は 2 人 | ADR-0004、[ADR-0033](../decisions/0033-overlapping-releases-and-presigned-reverts.md)、[bad-update-on-endpoints.md](../runbooks/bad-update-on-endpoints.md) |
| `safe_mode` で隔離がどうなるか | 隔離は続け、解除は受ける。`safe_mode` を理由に自動で隔離しない | [ADR-0005](../decisions/0005-last-known-good-self-recovery.md) |
| 自動の隔離の上限が 1 時間の分だけだった | 24 時間に 3% か 10 台を足す（P20）。人が承認した大きな隔離に 15 分の待ちを置く（P21） | [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)、[ADR-0046](../decisions/0046-blast-limit-ledger-in-command-signer.md) |
| 小さく分けた依頼が、2 人の承認を通らずに済んだ | 直近 60 分の合計で数える | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md)、[ADR-0045](../decisions/0045-response-decision-table-and-approval-counting.md) |
| 証拠の写しを、法務の結論の前に作る設計だった | L2・L8 の結論まで切る。`legal.evidence_copy_enabled` を足し、鍵は 18 になった | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)、[ADR-0039](../decisions/0039-event-storage-search-and-evidence.md)、[regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) |
| NFR-010 の「欠け」が、端末が自分で捨てた数を含むか | 含めない。捨てた数は別に見せる | ADR-0010、README、runbooks |
| 送信の上限の単位と、検知の扱い | 契約の台数 × 毎秒 0.5 件 × 3 を、直近 1 時間の平均で見る。検知は対象の外 | [ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)、[capacity.md](capacity.md)、[telemetry-pipeline-and-search.md](telemetry-pipeline-and-search.md) |
| 送り直しの「毎秒 200 件」が、速さの約束に読めた | 上限にすぎない。速さは受け口が決める | [sensor-core-and-resilience.md](sensor-core-and-resilience.md)、README の流れ C |
| 心拍を記録と同じ道で送るか | 別のトピック `device-health`（12 パーティション）に分ける | [ADR-0066](../decisions/0066-silence-classified-from-heartbeats.md)、[ADR-0036](../decisions/0036-intake-lanes-and-partitions.md)、[observability.md](observability.md)、capacity |
| 検索の同時の数が文書で違った | テナントで動くのは 4 本、受けるのは 10 本、1 人 3 本。20 GB・30 秒・1 万行の先に達したもので切る | ADR-0039、telemetry、[admin-console-and-investigation.md](admin-console-and-investigation.md) |
| `silent` が、短い途切れと 7 日の不在の両方を指していた | 7 日の不在を `long_absent` と呼ぶ | [ADR-0056](../decisions/0056-reenrollment-clones-and-retirement.md)、[identity-and-device-enrollment.md](identity-and-device-enrollment.md)、admin-console |
| 公開の関門の表が、delivery と security に 2 つあった | 正本は DT-DEL-001。DT-SEC-003 は、`content-signer` が自分で確かめ直す表とした | [delivery.md](delivery.md)、[security.md](security.md) |
| MDM のない会社の扱いが文書で違った | Windows だけを受け、毎日の確かめを求める。MDM のない Mac は受けない（P12） | [ADR-0055](../decisions/0055-device-enrollment-with-two-hardware-keys.md)、identity |
| 大阪が東京の連番の続きを見積もる手順だった | 署名の世代 `seq_gen` を上げ、番号は 1 から始める | [disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0070](../decisions/0070-osaka-standby-with-signing-generation.md) |
| 手順書で、Ops がテナントの端末を解除・復元していた | Ops は行わない。テナントの担当者が行う | [mass-false-positive.md](../runbooks/mass-false-positive.md)、[signing-or-console-compromise.md](../runbooks/signing-or-console-compromise.md)、[ADR-0060](../decisions/0060-operators-have-no-device-command-path.md) |
| 受け手を戻すと、新しいセンサーの記録を読めなくなる | 新しい契約のセンサーが R1 より先に出ていれば、受け手を戻さない | [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[ADR-0073](../decisions/0073-receiver-first-order-and-contract-window.md) |
| 署名の道具を「KMS」とだけ書いていた | 実行ファイルの OS の署名は KMS の外にある | README の 4 節 |
| 「どこまで保管したか」の名前 | `stored_through` にそろえた | README、telemetry、disaster-recovery |

### quality・roadmap・runbooks に入れたもの

- **quality.md**：性質と決定表の ID の一覧（2.2.2 節）、画面・署名・法令の既定の評価（I〜K）、契約の窓の試験、Epic ごとの完了の条件。
- **roadmap.md**：領域の文書の Story の候補、PoC の順番、人の使う端末を登録する前に要る法務の結論、Epic の間の頼り方。
- **runbooks**：`device-silence.md` を足した。6 本を領域の結論に合わせ、定期作業とアラートを足した。`legal-request.md` は L8 の後に書く。

### 判断に回したもの

- PM：P9〜P44（[intent.md](../intent.md)、[open-decisions.md](../../../../docs/open-decisions.md) の PM-182〜PM-217）。最初に要るのは P9（Windows の会員）と P44（法務の期日）。
- 法務：L1〜L9 に、領域の文書が出した具体の問いを足した。結論は出していない。
- Ops：緊急の公開が夜の R4 で朝まで待つこと（DOC-104）。

### 事実の確認（2026-12-23）

確かめて README の 1.4 節に移したもの：本家の隔離の状態と許可の一覧、遠隔の操作の 3 つの段、更新を遅らせる・止める・固定する設定。WESP の会員の条件と対象のビルド、MVI の条件。

**未検証のまま残るもの**：

- Windows：WESP の出来事の項目、起動の前に止められる範囲、ETW の提供元、隔離がすでにある接続に効くか、ELAM なしで守られたサービスを使う手順、会員になる前の試験のしかた。API の概要のページはプレビューと書かれている。
- macOS：期限の長さ、`sensor-net` が落ちた時の扱い、拡張の自動の戻し、再起動の直後の隔離、鍵の証明。
- 規模と費用：普段の沈黙の率、東京の単価、部品の性能、大阪の MSK を広げる時間、RTO 4 時間、根の鍵の作業の時間。
- 端末：自社の CA での TPM の証明、OS のログオンの ID、全機種で起動の領域を 2 つ持てるか。
- 本家：自力の復旧、隔離の台数の上限、つながらない時の解除、鍵の構成、DR、心拍、記録を日本に置けるか、ISMAP の登録。
- 法令：刑法の条文の要件の当てはめ（L5）。

### 書かないことの確認（ADR-0013）

[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md) に照らして全部の文書を見た。

- 直したもの：[sensor-macos.md](sensor-macos.md) の 8 節の表から、許可がない時に見えなくなるものの列を外した。[observability.md](observability.md) の知らせのしきい値の細かな値を外した。取り外しの手順に読める手順書の行を、公式の復旧の手順への案内に替えた。
- 種類だけの一般の言葉なので残したもの：[ADR-0024](../decisions/0024-self-protection-and-silence-signals.md)、sensor-core-and-resilience の 10 節、observability の 9 節、infrastructure の 10 節。
- この確認は書いたエージェントによる。人のレビューは、まだ受けていない。

### データモデルの工程に渡すもの

表の候補：

| まとまり | 表 |
| --- | --- |
| 規則 | `content_rules`、`content_releases`、`content_bundles`、`content_gate_results`、`rule_stage_changes`、`rule_daily_stats`、`exclusions`、`intel_hashes` |
| 配布 | `rollouts`、`rollout_rings`、`rollout_seats`、`rollout_probes`、`rollout_judgements`、`tenant_update_settings` |
| センサーとデプロイ | `sensor_releases`、`sensor_build_evidence`、`os_vendor_signatures`、`cloud_deploys` |
| 記録 | `event_streams`、`partition_checkpoints`、`event_segments`、`stream_manifests`、`loss_reconciliations`、`evidence`、`admission_grants` |
| 検知 | `detections`、`incidents`、`incident_detections`、`incident_links`、`incident_devices`、`detection_verdicts`、`entity_rarity`、`rule_scores`、`incident_notifications` |
| 対応 | `response_requests`、`device_isolation`、`commands`、`quarantined_files`、`collected_files` |
| 署名の境界の中 | `signer_limit_ledger`、`signer_isolation_desired`、`signer_tenant_policy`、`signer_device_registry`、`release_code_issues` |
| 画面 | `approval_requests`、`approvals`、`investigation_notes`、`saved_searches`、`siem_destinations`、`export_cursors`、`incident_summaries`、`notice_settings`、`employee_notices` |
| ID と端末 | `admins`、`admin_roles`、`approver_credentials`、`break_glass_admins`、`enrollment_tokens`、`devices`、`device_certificates`、`os_account_links`、`users`、`groups`、`support_grants` |
| 鍵と運用 | `signing_keys`、`trust_lists`、`signing_records`、`release_evidence`、`operator_access_grants`、`signing_generations`、`signing_sequences`、`region_switches`、`lab_devices` |
| 法令 | `legal_config_values`、`tenant_attestations`、`legal_requests`、`legal_holds`、`overseas_transfers` |
| 健康 | `device_health`、`silence_events`、`watch_checks`、`sensor_recovery_events`、`enforcement_skips`、`device_refused_artifacts`、`source_gaps` |

`devices` には、`os_build`、`sensor_protected`、`audit_policy_gap`、`missing_permissions`、`source_coverage` も要る。

名前をそろえる点：

- `protection_level` が `devices` と `device_health` の両方にある。
- `sensor_mode` の値に、普段の状態と `last_known_good` をどう書くか。
- `support_grants`（テナントが許す）と `operator_access_grants`（運用者の一時の権限）を分けるか。
- `sensor_build_evidence` と `release_evidence` の重なり。
- 端末の中の復旧の記録（RecoveryRecord）と手元の保管を、表と同じ文書に書くか。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 8 本を書いた。表は、本番の Aurora が 81、署名の境界が 12、`watch` と `lab` に 1 つずつ。列の置き方だけを決め、ADR は起票していない。数と決定は変えていない。人のレビューは、まだ受けていない。

### 決めたこと

- `devices` は登録と身元、`device_health` は心拍で変わる値を持つ。上の「`devices` に要る」とした 5 つの列は、`device_health` に置いた。
- 端末は 1 つの `device_groups` にだけ入る。`strict` と自動の隔離を、組で決めるためである。
- 2 つのビルドの証拠は、境界の `release_evidence` だけに置く。
- `support_grants`（テナントが許す、72 時間）と `operator_access_grants`（運用者の権限、4 時間）は分け、後者が前者を指す。
- 復旧の記録と手元の保管は、データモデルには置き場所と写しだけを書く。形の正本は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) のまま。
- 候補になかった 11 の表を足した：`tenants`、`tenant_contracts`、`tenant_idp_connections`、`group_members`、`admin_audit_log`、`device_groups`、`device_issuing_cas`、`mdm_connections`、`tenant_config_releases`、`signer_approver_credentials`、`outbox`。

### 名前をそろえたもの

一覧は [data-model.md](data-model.md) の 8 節にある。主なもの：

- `protection_level` は `device_health` だけ。
- `sensor_mode` は `last_known_good`（普段）・`trial`・`safe_mode`。`passive` は `protection_level` の値。
- `sensor_build_evidence` は `release_evidence`、`rule_version` は `rule_revision`、`status` は `state`。

### 判断に回したもの

- DOC-105：隔離の承認の期限を、承認のハッシュにどう入れるか。
- DOC-106：全テナントに配る `exclusion` のバンドルの番号の数え方。
- DOC-107：端末の組を変える役割と承認。
- DOC-108：事故の証拠としての心拍の履歴。
- DOC-109：ファイルに混ざった、保全の範囲の外の記録。
- DOC-110：`protection_admin` の承認の鍵。
- DOC-111：Aurora の書き込みの見積もり。
- 領域の文書にない保持の期間は「案」として置いた。Ops と法務（L2・L8・L9）が確かめる。

## 2026-12-23：PM の決定

PM が、推奨のついた問いをいったん推奨どおりに進めると決めた。PoC、計測、法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **PM の問い**：P1〜P44 のうち 43 件を決めた（[intent.md](../intent.md)）。P37（K10 の見直し）は、推奨が「`sensor-cost-poc` の後に決める」なので、待ちのまま残した。
- **設計を足したもの**：P32。センサーの重い弱点を直す時、輪と判定を変えずに、待ちを各輪 1 営業日まで縮められる（[ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md)）。
- **食い違いのうち、案で決めたもの**：
  - DOC-104：夜の緊急の公開が、R4 で朝まで待つことを受け入れる。
  - DOC-105：承認のハッシュには長さだけを入れ、切れる時刻は境界が決める。
  - DOC-106：全テナントに配る `exclusion` は種類ごと、テナントの設定はテナントごとに番号を数える。
  - DOC-107：守りの設定（自動の隔離、`strict`、除外）が違う組への移動に、2 人の承認を求める。初めの案は自動の隔離だけだったが、除外と `strict` も組で決まり、同じ抜け道になるので広げた。
  - DOC-110：`protection_admin` にも承認の鍵を持たせる。命令の承認には使えない。
  - DOC-111：Aurora の書き込みに、心拍と 1 時間ごとの申告を足した。
- **待ちのまま残したもの**：DOC-108 と DOC-109。法務の結論（L1・L8・L9）が要る。仮の扱い（履歴を持たない、範囲の行だけを写す）で設計を進める。
