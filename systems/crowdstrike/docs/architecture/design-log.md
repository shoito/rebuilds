# Design log: CrowdStrike

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

16 本の領域の文書を読み合わせ、食い違いを解いた。ADR はどれも `proposed` のままで、人の承認はまだない。PoC はまだ 1 つも行っていない。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| Windows の仕組みを使える条件が「未検証」のままだった | WESP の最初のリリースで登録できるのは MVI の会員だけ。最も大きいリスクとして書き、`mvi-and-signing-readiness` を E2 の最初に置く。遅れれば macOS を先に出す案を PM が決める。ドライバーを近道にしない | [README.md](README.md)、[intent.md](../intent.md)、[roadmap.md](../roadmap.md)、[ADR-0002](../decisions/0002-sensor-in-user-space-with-rust.md)、[ADR-0017](../decisions/0017-windows-protected-service-and-membership.md) |
| ELAM のドライバーを使うかどうか | 使わない。守られたサービスを使えるかは PoC で確認する | ADR-0002、[ADR-0072](../decisions/0072-dual-build-and-os-vendor-signing-chain.md)、[delivery.md](delivery.md) |
| 障害時の表が、Windows では実現できない行を持っていた | OS を待たせて止める行は macOS だけ。Windows は [ADR-0015](../decisions/0015-windows-blocking-without-waiting.md) に従う | [ADR-0006](../decisions/0006-sensor-failure-decision-table.md) |
| 「悪い規則は必ず R2 で止まる」と読めた | 1% 以上の端末で起き、失敗を報告できる不具合が、約 98% の見込みで R2 までに止まる。0.1% の不具合は R2 で 12%。残りは自力の復旧で抑える | README、intent、[quality.md](../quality.md)、[runbooks](../runbooks/README.md)、[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md) |
| **ADR-0004 の誤り**：1 つのテナントから選ぶ上限を、R2 も R3 も 5% としていた。30 テナントの合計は 3,000 台で、R3 の 6,000 台を選べない | R2 は 5%、R3 は 15% に直した（[ADR-0031](../decisions/0031-ring-seats-and-stratified-selection.md)） | ADR-0004、[content-and-sensor-rollout.md](content-and-sensor-rollout.md) |
| 止まる条件が、台数の少ないリングで厳しすぎた | **条件の一部を緩めた。** 台数の下限を足した。初めの条件では、R1 の 150 台で 3 台の無応答が 2.0 ポイントになり、何も悪くない公開の約 2% が止まる。それが続くと、人が理由を見なくなる。引き換えに、R1 で 3 台か 4 台の無応答、R1 から後で 2 台までの異常終了は、これだけでは止まらない。R0 は 1 台で止まるように厳しくし、R3 から後には偶然の幅の 4 倍の条件を足した | ADR-0004、quality、runbooks |
| 緊急の経路の長さ（2 時間か 2 時間 30 分か） | R5 が開くまで 2 時間、全部で約 2 時間 30 分。検証の部屋の切り替えが必要なら最大 2 時間 40 分 | ADR-0004、[ADR-0058](../decisions/0058-two-trust-roots-and-signed-key-list.md)、content-and-sensor-rollout、runbooks |
| ロールバックに 2 人の承認を待つと遅れる | ロールバックは公開時に承認し、署名しておく。止まれば自動で配る。再開は 2 人 | ADR-0004、[ADR-0033](../decisions/0033-overlapping-releases-and-presigned-reverts.md)、[bad-update-on-endpoints.md](../runbooks/bad-update-on-endpoints.md) |
| `safe_mode` で隔離がどうなるか | 隔離は続け、解除は受ける。`safe_mode` を理由に自動で隔離しない | [ADR-0005](../decisions/0005-last-known-good-self-recovery.md) |
| 自動隔離の上限が 1 時間の分だけだった | 24 時間に 3% か 10 台を足す（P20）。人が承認した大きな隔離に 15 分の待ちを置く（P21） | [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)、[ADR-0046](../decisions/0046-blast-limit-ledger-in-command-signer.md) |
| 小さく分けた依頼が 2 人の承認を通らずに済んだ | 直近 60 分の合計で数える | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md)、[ADR-0045](../decisions/0045-response-decision-table-and-approval-counting.md) |
| 証拠のコピーを、法務の結論の前に作る設計だった | L2・L8 の結論まで切る。`legal.evidence_copy_enabled` を追加し、鍵は 18 になった | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)、[ADR-0039](../decisions/0039-event-storage-search-and-evidence.md)、[regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) |
| NFR-010 の「欠落」が、端末が自分で捨てた数を含むか | 含めない。捨てた数は別に表示する | ADR-0010、README、runbooks |
| 送信上限の単位と、検知の扱い | 契約の台数 × 毎秒 0.5 件 × 3 を直近 1 時間の平均で見る。検知は対象外 | [ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)、[capacity.md](capacity.md)、[telemetry-pipeline-and-search.md](telemetry-pipeline-and-search.md) |
| 再送の「毎秒 200 件」が、速さの約束に読めた | 上限にすぎない。速さは受け口が決める | [sensor-core-and-resilience.md](sensor-core-and-resilience.md)、README の流れ C |
| ハートビートを記録と同じ経路で送るか | 別のトピック `device-health`（12 パーティション）に分ける | [ADR-0066](../decisions/0066-silence-classified-from-heartbeats.md)、[ADR-0036](../decisions/0036-intake-lanes-and-partitions.md)、[observability.md](observability.md)、capacity |
| 検索の同時実行数が文書で違った | テナントで動くのは 4 本、受けるのは 10 本、1 人 3 本。20 GB・30 秒・1 万行の先に達したもので切る | ADR-0039、telemetry、[admin-console-and-investigation.md](admin-console-and-investigation.md) |
| `silent` が、短い途切れと 7 日の不在の両方を指していた | 7 日の不在を `long_absent` と呼ぶ | [ADR-0056](../decisions/0056-reenrollment-clones-and-retirement.md)、[identity-and-device-enrollment.md](identity-and-device-enrollment.md)、admin-console |
| 公開のゲートの表が、delivery と security に 2 つあった | 正本は DT-DEL-001。DT-SEC-003 は、`content-signer` が自分で確認し直す表とした | [delivery.md](delivery.md)、[security.md](security.md) |
| MDM のない会社の扱いが文書で違った | Windows だけを受け、毎日の確認を求める。MDM のない Mac は受けない（P12） | [ADR-0055](../decisions/0055-device-enrollment-with-two-hardware-keys.md)、identity |
| 大阪が東京の連番の続きを見積もる手順だった | 署名の世代 `seq_gen` を上げ、番号は 1 から始める | [disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0070](../decisions/0070-osaka-standby-with-signing-generation.md) |
| 手順書で、Ops がテナントの端末を解除・復元していた | Ops は行わない。テナントの担当者が行う | [mass-false-positive.md](../runbooks/mass-false-positive.md)、[signing-or-console-compromise.md](../runbooks/signing-or-console-compromise.md)、[ADR-0060](../decisions/0060-operators-have-no-device-command-path.md) |
| 受け手を戻すと、新しいセンサーの記録を読めなくなる | 新しい契約のセンサーが R1 より先に出ていれば、受け手を戻さない | [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[ADR-0073](../decisions/0073-receiver-first-order-and-contract-window.md) |
| 署名のツールを「KMS」とだけ書いていた | 実行ファイルの OS の署名は KMS の外にある | README の 4 節 |
| 「どこまで保管したか」の名前 | `stored_through` にそろえた | README、telemetry、disaster-recovery |

### quality・roadmap・runbooks に入れたもの

- **quality.md**：性質と決定表の ID の一覧（2.2.2 節）、画面・署名・法令の既定の評価（I〜K）、契約のウィンドウの試験、Epic ごとの完了の条件。
- **roadmap.md**：領域の文書の Story の候補、PoC の順番、人が使う端末を登録する前に必要な法務の結論、Epic の間の頼り方。
- **runbooks**：`device-silence.md` を追加した。6 本を領域の結論に合わせ、定期作業とアラートを追加した。`legal-request.md` は L8 の後に書く。

### 判断に回したもの

- PM：P9〜P44（[intent.md](../intent.md)、[open-decisions.md](../../../../docs/open-decisions.md) の PM-182〜PM-217）。最初に必要なのは P9（Windows の会員）と P44（法務の期日）。
- 法務：L1〜L9 に、領域の文書が出した具体的な問いを追加した。結論は出していない。
- Ops：緊急公開が夜の R4 で朝まで待つこと（DOC-104）。

### 事実の確認（2026-12-23）

確認して README の 1.4 節に移したもの：本家の隔離状態と許可リスト、遠隔の操作の 3 つの段階、更新を遅らせる・止める・固定する設定。WESP の会員の条件と対象のビルド、MVI の条件。

**未検証のまま残るもの**：

- Windows：WESP のイベントの項目、起動前に止められる範囲、ETW の提供元、隔離がすでにある接続に効くか、ELAM なしで守られたサービスを使う手順、会員になる前の試験のしかた。API の概要のページはプレビューと書かれている。
- macOS：期限の長さ、`sensor-net` が落ちた時の扱い、拡張の自動ロールバック、再起動直後の隔離、鍵の証明。
- 規模と費用：普段の無応答率、東京の単価、部品の性能、大阪の MSK を広げる時間、RTO 4 時間、ルート鍵の作業の時間。
- 端末：自社の CA での TPM の証明、OS のログオンの ID、全機種で起動の領域を 2 つ持てるか。
- 本家：自力の復旧、隔離の台数の上限、つながらない時の解除、鍵の構成、DR、ハートビート、記録を日本に置けるか、ISMAP の登録。
- 法令：刑法の条文の要件の当てはめ（L5）。

### 書かないことの確認（ADR-0013）

[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md) に照らしてすべての文書を見た。

- 直したもの：[sensor-macos.md](sensor-macos.md) の 8 節の表から、許可がない時に見えなくなるものの列を外した。[observability.md](observability.md) の通知のしきい値の細かな値を外した。取り外しの手順に読める手順書の行を、公式の復旧手順への案内に替えた。
- 種類だけの一般の言葉なので残したもの：[ADR-0024](../decisions/0024-self-protection-and-silence-signals.md)、sensor-core-and-resilience の 10 節、observability の 9 節、infrastructure の 10 節。
- この確認は書いたエージェントによる。人のレビューは、まだ受けていない。

### データモデル工程に渡すもの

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

`devices` には、`os_build`、`sensor_protected`、`audit_policy_gap`、`missing_permissions`、`source_coverage` も必要である。

名前をそろえる点：

- `protection_level` が `devices` と `device_health` の両方にある。
- `sensor_mode` の値に、普段の状態と `last_known_good` をどう書くか。
- `support_grants`（テナントが許す）と `operator_access_grants`（運用者の一時的な権限）を分けるか。
- `sensor_build_evidence` と `release_evidence` の重なり。
- 端末内の復旧記録（RecoveryRecord）とローカルの保管を表と同じ文書に書くか。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 8 本を書いた。表は、本番の Aurora が 81、署名の境界が 12、`watch` と `lab` に 1 つずつ。列の置き方だけを決め、ADR は起票していない。数と決定は変えていない。人のレビューは、まだ受けていない。

### 決めたこと

- `devices` は登録と身元、`device_health` はハートビートで変わる値を持つ。上の「`devices` に必要」とした 5 つの列は、`device_health` に置いた。
- 端末は 1 つの `device_groups` にだけ入る。`strict` と自動隔離を、組で決めるためである。
- 2 つのビルドの証拠は、境界の `release_evidence` だけに置く。
- `support_grants`（テナントが許す、72 時間）と `operator_access_grants`（運用者の権限、4 時間）は分け、後者が前者を指す。
- 復旧の記録とローカルの保管は、データモデルには置き場所とコピーだけを書く。定義の正本は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) のまま。
- 候補になかった 11 の表を足した：`tenants`、`tenant_contracts`、`tenant_idp_connections`、`group_members`、`admin_audit_log`、`device_groups`、`device_issuing_cas`、`mdm_connections`、`tenant_config_releases`、`signer_approver_credentials`、`outbox`。

### 名前をそろえたもの

一覧は [data-model.md](data-model.md) の 8 節にある。主なもの：

- `protection_level` は `device_health` だけ。
- `sensor_mode` は `last_known_good`（普段）・`trial`・`safe_mode`。`passive` は `protection_level` の値。
- `sensor_build_evidence` は `release_evidence`、`rule_version` は `rule_revision`、`status` は `state`。

### 判断に回したもの

- DOC-105：隔離の承認期限を、承認のハッシュにどう入れるか。
- DOC-106：全テナントに配る `exclusion` のバンドルの番号の数え方。
- DOC-107：端末グループを変える役割と承認。
- DOC-108：事故の証拠としてのハートビートの履歴。
- DOC-109：ファイルに混ざった、保全の範囲外の記録。
- DOC-110：`protection_admin` の承認の鍵。
- DOC-111：Aurora の書き込みの見積もり。
- 領域の文書にない保持期間は「案」として置いた。Ops と法務（L2・L8・L9）が確認する。

## 2026-12-23：PM の決定

PM が、推奨のついた問いをいったん推奨どおりに進めると決めた。PoC、計測、法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **PM の問い**：P1〜P44 のうち 43 件を決めた（[intent.md](../intent.md)）。P37（K10 の見直し）は、推奨が「`sensor-cost-poc` の後に決める」なので、待ちのまま残した。→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」）。
- **設計を追加したもの**：P32。センサーの深刻な脆弱性を直す時、リングと判定を変えずに、待ちを各リング 1 営業日まで縮められる（[ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md)）。
- **食い違いのうち、案で決めたもの**：
  - DOC-104：夜の緊急公開が R4 で朝まで待つことを受け入れる。
  - DOC-105：承認のハッシュには長さだけを入れ、切れる時刻は境界が決める。
  - DOC-106：全テナントに配る `exclusion` は種類ごと、テナントの設定はテナントごとに番号を数える。
  - DOC-107：保護の設定（自動隔離、`strict`、除外）が違う端末グループへの移動に、2 人の承認を求める。初めの案は自動隔離だけだったが、除外と `strict` も端末グループで決まり、同じ抜け道になるので広げた。
  - DOC-110：`protection_admin` にも承認の鍵を持たせる。命令の承認には使えない。
  - DOC-111：Aurora の書き込みに、ハートビートと 1 時間ごとの申告を足した。
- **待ちのまま残したもの**：DOC-108 と DOC-109。法務の結論（L1・L8・L9）が必要である。暫定の扱い（履歴を持たない、範囲の行だけをコピーする）で設計を進める。→ 2026-12-26 に、この扱いを設計にした（下の「残っていた確認待ちを決める」）。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「守るツールの更新で、会社の PC がすべて止まることはない。悪い更新が出ても、届くのは少しの端末だけである。その端末は、人が直しに行かなくても、最後に動いたものに自分で戻る。その日に電源を切っていた PC が、後から悪い更新を受けることもない。その間も、どの PC も守られていて、大丈夫でないのに大丈夫だと言われることはない」である。この約束がどの順番で壊れるかだけを探して、配布、端末の復旧、検知ルール、署名、隔離、基盤の文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

リングと席で広がりを抑えること、正常稼働の報告で進むこと、試す前に印を書くこと、ロールバックを事前に署名しておくことは、正しかった。穴の半分は、送ったことを、相手に届いて済んだこととみなすところにあった。「止めた」という通知し、「これから読む」、「正常だ」、ロールバックの案内の 4 つである。残りの半分は、表に行のない場面だった。文書のままだと、約束の壊れ方が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 止めたはずの更新を、端末が後から読み込む（DOC-388） | 席をもらい、更新を受け取る → 電源を切る → ほかの端末が落ち、公開が止まる → 電源を入れる：席も中身も手元にあるので、そのまま読み込む。または、「これから試す」の印を書いた直後に電源が切れる → 公開が止まる → 電源を入れる：印を見て、すぐに 2 回目を読み込む。または、東京が公開を止める → 大阪にコピーされる前に東京を失う → 大阪で再開する：大阪の記録では止まっていないので、2 人は、止めた公開だと知らない | 端末は、読み込む直前に、毎回「今から読んでよいか」と聞く。クラウドは、止まっていないことを確認し、記録を確定してから「よい」と答える。応答は 1 分で切れ、眠っていた時間も数える。起動した時は、先に前の組で動く。大阪へ切り替えた後は、配布を止めたまま始め、呼び出しの記録と照合してから再開する（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.1・4.2 節、[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 5.2 節、[infrastructure.md](infrastructure.md) の DT-DR-001、[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)、[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)、[ADR-0070](../decisions/0070-osaka-standby-with-signing-generation.md)） |
| 固まった端末がいるのに、次のリングが開く（DOC-389） | 1 台が読み込み、すぐ固まる：「これから読む」という報告は、まだ端末の中にある → ほかの端末から正常稼働の報告がそろい、席の 80% に届く → 待ちが終わる → 次のリングが開く：クラウドは、固まった 1 台が読み込んだことを知らない。知っていても、無応答と決まる 15 分より前なら、同じように開く | 記録を確定してから読み込ませる。80% に届いた時までに適用した端末が、すべて、元気・失敗・無応答のどれかに決まるまで待つ。延びるのは、長くて 15 分である。R0 と R1 では、取得を散らさない（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.1・4.2 節と DT-ROL-001 の 11 行目） |
| 通信の切れた端末に、直す手段が届かない（DOC-390） | 更新を読み込む：端末は動くが、クラウドにつながらない → 10 分たつ：落ちていないので「正しい組」にし、前の組を手放す → 公開が止まる：ロールバックの案内が届かない。または、端末を隔離する：通せるのは、本システムのクラウドと決めた宛先だけになる → 悪い更新で `safe_mode` に落ちる → ロールバックを取りに行く：バンドルは CloudFront にしかない | 「正常だ」に応答が来てから、前の組を手放す。15 分たっても応答がなければ失敗とみなし、前の組に戻って再照会する。受け口の障害で遅れた報告は、適用した端末でも比較用の組でも、無応答のままにする。隔離中の端末には、受け口が、バンドルとロールバックを渡す（[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 5.2 節の S03〜S05、[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.2・5 節、[infrastructure.md](infrastructure.md) の 4.2 節、[ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)） |
| 落ち続ける端末が、`safe_mode` に着かない（DOC-391） | 正しかった組が、起動から数分で OS ごと落ちるようになる → 起動し直す → また落ちる：起動に時間がかかるので「10 分に 3 回」に届かず、いつまでも繰り返す。または、その前に正常に電源を切っている：その時の印が残り、後の落ち方がすべて「正常な終わり」に見える | 10 分動く前に落ちた回数を、続いた分だけ数え、3 回で `safe_mode` にする。正常な終わりの印は、起動のたびに、何かを読み込む前に消す（[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 5.1 節と 5.2 節の S09・S10、[ADR-0022](../decisions/0022-recovery-state-record.md)） |
| 全体に行き渡った後や、人が止めた時に、悪い更新が戻らない（DOC-392） | 公開 N が R5 を終える → 問題が出る：判定の表は、進行中の公開しか見ない → N を含む N+1〜N+3 が、そのまま進む。または、自動で止まらないので、Ops が `ops.*` を切る：新しく適用するのは止まるが、適用した端末は悪い中身のまま残る。N から止められたとしても、N+3 を適用した端末は 4 つ前に戻る必要があり、署名したロールバックは 3 つ前までしかない | Ops の 1 人が「止めて戻す」を選べる。R5 を終えた公開にも適用し、後の公開も一緒に止める。ロールバックは、4 つ前まで署名しておく（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.5・4.6 節、[ADR-0033](../decisions/0033-overlapping-releases-and-presigned-reverts.md)、[bad-update-on-endpoints.md](../runbooks/bad-update-on-endpoints.md)） |
| センサーを、上げることも、1 つ前へ戻すこともできない端末が出る（DOC-393） | 端末が数か月眠る → その間に、新しいセンサーと、新しい項目を使う規則が全体に行き渡る → 起きて、センサーを上げる：端末内の規則は古い契約のもので、新しいセンサーは拒否する → 規則を 1 つも読めない。または、センサーを 1 つ前へ戻す：前のセンサーは、現在の規則を読めない。同じ公開の、前の契約向けの規則は、番号が同じなので「新しくない」と拒否される | センサーを替える時は、そのセンサーが読めるバンドルを一緒に渡し、1 つの変更として試す。同じ公開の、別の契約のバンドルは、同じ番号でも受ける（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.1 節、[detection-content.md](detection-content.md) の DT-CNT-002、[ADR-0026](../decisions/0026-event-contract-versions-and-per-contract-bundles.md)） |
| 戻っていない端末が「戻った」と報告する（DOC-394） | 端末は N で動き、N+1 を試している → N と N+1 が止まる → ロールバックの案内が届く：試用をやめ、前の組で動く。前の組は、止まった N である → 「戻った」と送る：画面では済んだことになり、端末は止めた中身で動き続ける | 試用をやめた後で、ロールバックを改めて適用する。それが動いた時だけ「戻った」と送る。案内は、そうなるまで、つながるたびに出す（[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 5.2 節の S07、[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.6 節） |
| 更新を 1 つ逃した端末が、その後の更新も受けられない（DOC-395） | 公開 N の間、電源を切っている → N が全体に行き渡り、リングが閉じる → 起きて、N+1 の席を求める：1 つ前の N で健康だと分かっていないので、拒否される → N の席ももうない：古い規則のまま残る | R5 を終えた最も新しい公開を席の外で適用する。すべてのリングを通った中身だけなので、リングを飛ばしていない（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.1 節、[ADR-0031](../decisions/0031-ring-seats-and-stratified-selection.md)） |

- **採らなかった案**：
  - 聞く代わりに、席をもらったまま何も言わない端末を無応答に数える。電源を切る端末は毎日多いので、普段の無応答が増え、悪い更新が見えにくくなる。後から読み込むことも防げない。
  - 緊急公開の、R0 と R1 の待ちを 25 分に延ばす。まだ決まらない端末がいる時だけ待てば足り、「R5 が開くまで 2 時間」を変えずに済む。
  - 遅れて届いた正常稼働の報告を、今までのとおり、書かれた時刻で数え直す。受け口が止まると、適用した端末は前の組に戻り、比較用の組だけが「正常だった」になる。その差で、悪くない公開が止まった。
  - R5 を終えた後も、自動で止める。比較用の組がないので、ほかの理由で落ちた端末が増えただけで、保護を古いものへ戻しかねない。
  - ロールバックの案内を、試用が終わるまで待たせる。止めたと分かっている中身で、最大 15 分動き続ける。
  - 新しいセンサーに、古い契約の規則も読ませる。上げる時は助かるが、前のセンサーへ戻す時の役に立たない。
  - どの端末にも、いつでも最新の公開を渡す。取り残しはなくなるが、リングを通っていない中身が広がる。
- **あわせて直した食い違い**：
  - 署名の記録は「同じ番号は 1 つだけ」としていて、契約ごとに同じ番号のバンドルを作る [ADR-0026](../decisions/0026-event-contract-versions-and-per-contract-bundles.md) と合わなかった。一意制約に、契約の下限を入れた（[data-model.md](data-model.md) の 3.1 節）。
  - 署名鍵を取り消すと、その鍵で事前に署名したロールバックも、端末が受けなくなる。外す前に署名し直す（[security.md](security.md) の DT-SEC-001）。
  - 判定の表は、`ops.*` で止めている間も 1〜9 行目を先に見るが、ステートマシンの図には `paused` から `halted` への線がなかった。
  - 公開を止めた後に出す、直した公開の「1 つ前」がどれかを書いていなかった。止めた公開と読むと、すべての端末が戻った後に、席を求められる端末がいない。止めた公開は飛ばして数え、ロールバックで正常だった端末は健康とみなす（[ADR-0031](../decisions/0031-ring-seats-and-stratified-selection.md)）。
- **残る制限**：
  - 止める直前の 1 分に「よい」をもらった端末は、止めた後に読み込むことがある。後からロールバックを案内する。
  - 「正しい組」にした後で電源を切り、その間に公開が止まった端末は、次の起動で、止めた中身で動く。つながると戻る。PROP-REC-006 と [content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.2 節は、これも起きないと読めたので、書き方を実際の動きに合わせた（DOC-426。ページを作る間に、使い捨てのモデルで確認した）。
  - 固まった端末は、誰かが電源を入れ直すまで止まったままである。1 回入れ直せば、前の組で起きる。
  - 10 分より長く動いてから落ちるのを繰り返す組や、確認が済んだ後で通信を切る組からは、端末だけでは戻れない。
- **人の判断か、実機でのテストを待つもの**：
  - 新しい `sensor-guard` が、入れ替え後の OS の再起動で起動しないと、前のものに戻す役の `sensor` も起動しない（DOC-396）。→ 2026-12-26 に決めた。
  - 緊急公開も、進行中の普段の公開と同じチェーンに並ぶので、平日は約 2 時間 30 分では届かない（DOC-397）。→ 2026-12-26 に決めた。

「セキュリティソフトの更新で、全社の PC を止めないためには」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、無応答の統計（普段の率と、何台で止めるか）、本当の時間の長さ、OS の起動そのものが壊れる場合、実機での読み込みと電源断、更新を遅らせるテナントの 2 段、大阪への切り替えで失う席と報告（試したのは、止めた記録を失う場合だけ）である。端末側の修正をすべて入れたモデルは 1 台だけで、2 台以上は試していない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-586、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消した回復がそのまま進んで終わる | 回復が始まる → ほかの管理者が、「違う」と言って止める → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、依頼した側が入る | 全管理者にもう一度通知し、72 時間を数え直す |
| 止めた承認の鍵が、また使える | 管理者が、なくした鍵を止める → 東京が止まる → 大阪が命令を受け付ける → 止めたはずの鍵で承認できる | 命令を起動する前に、担当の記録と、管理者への問い合わせで入れ直す |

- **引き受けるもの**：計画外の切り替え後、管理者の登録のやり直しが、最長 72 時間延びる。

文書を読んで見つけた。順番は、ほかの題材で試したモデル（取り消した削除、担当の停止）と同じ形である。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 5 件を、推奨と案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の PM-210、DOC-108、109、396、397）。

| 何が起きるか | 起きる順番 | 決めたこと |
| --- | --- | --- |
| `sensor-guard` の更新で、保護がなくなったまま戻らない（DOC-396） | 登録を新しいものへ替える → OS が再起動する → 新しいものが動かない → 戻す役の `sensor` も起動しない | 前のものが新しいものを確認する。OS が新しいものを直接起動して 10 分動くまで、前のものの登録を残す（[ADR-0021](../decisions/0021-guard-starts-sensor-with-plan.md)） |
| 緊急公開が、平日は約 2 時間 30 分で届かない（DOC-397） | 普段の公開が 3 つ進んでいる → 緊急公開がその上に並ぶ → 席を求められるのは、3 つを適用した端末だけ | すべてのリングを通った公開の上に作り、進行中の普段の公開は取り下げて出し直す（[ADR-0033](../decisions/0033-overlapping-releases-and-presigned-reverts.md)） |
| 保全で、範囲外の社員の記録も残る（DOC-109） | 1 つのファイルに多くの端末の記録が入る → ファイルごと残す | 範囲の行だけをコピーし、元のファイルは期限どおりに消す（[regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) の 6 節） |
| 事故の証拠に、設計にない履歴を挙げていた（DOC-108） | — | 端末ごとのハートビートの履歴は残さない。公開の席の結果と復旧の履歴で出せる範囲にする（同 7 節） |
| 1 台の原価の目標（K10）を見直すか（PM-210） | — | 今は変えない。`sensor-cost-poc` で計算し直し、GA の前に見直す |

- **案に追加したこと**：
  - `sensor-guard` の登録は、再起動を 1 回越えただけでは替えない。案のままだと、「前のものが起動すると動くが、OS が直接起動すると動かない」形で、保護がなくなった。
  - 取り下げた公開は再開しない。緊急公開が終わるまで、同じ種類の普段の公開を始めない。
  - 保全のコピーが終わるまで、元のファイルを消さない。後から届いた記録も、期限まで追加する。
- **引き受けるもの**：`sensor-guard` の更新には、OS の再起動が 2 回必要である。緊急公開のたびに、普段の規則が最大 3 つ分遅れる。
- **確認が残っているもの**：OS が 2 つの登録を許すか（E4 の実機）、保全のコピーを証拠として認めるか（L8）、履歴を持たないことでよいか（L9）。どれも、まだ確認していない。

`sensor-guard` の更新は、壊れ方 4 つと再起動 4 回までの順番を、使い捨てのモデルですべて試した。以前の手順は 41 通りのうち 22 で、最初の案は 83 通りのうち 20 で壊れ、直した手順は 99 通りで壊れなかった。モデルに入れていないのは、OS がサービスを登録する仕組みと、10 分より遅れて動き出す場合である。ほかは、文書を読んで決めた。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
