# Data model: CrowdStrike

データモデルの正本。規約、表の一覧、全体の ER 図、主な流れ、横断的な不変条件、Aurora の外の置き場所を書く。領域ごとの列と ER 図は [data-model/](data-model/) に置く。

この題材のデータは、4 つの場所に分かれる。

- **本番の Aurora**：テナント、端末、規則の台帳、検知、承認、命令の記録。
- **署名の境界の Aurora**：台数の台帳、隔離のあるべき状態、番号。本番の Aurora が書き換えられても、ここは変わらない。
- **S3 と MSK**：記録の本体。1 日 12 億件を Aurora に置かない。
- **端末**：復旧の記録、ローカルの保管、隔離フラグ。クラウドが止まっても、これだけで動く。

中心の考えは 1 つである。**強い操作の根拠になる行を、画面や相関が書ける場所に置かない。** 本番の Aurora にある承認や隔離の行は、画面に表示するためのコピーで、署名の根拠ではない。

読み方：

- **列・制約・置き場所の正本**は、このファイルと `data-model/` である。振る舞いの正本は領域の文書にある。領域の文書の末尾の表は、提案の記録として残す。
- 値が ADR と食い違ったら ADR を優先し、[docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節に書く。
- 「S1 の量」は見積もりである。根拠のないものは「未見積もり」と書いた。`sensor-cost-poc` と負荷試験で置き換える。
- 共通の土台（RLS、UUIDv7、outbox、冪等）は [共通の前提知識](../../../../docs/primer/index.html) にある。

2026-12-23 のデータモデル工程で作った。人のレビューは、まだ受けていない。

## 1. ファイルの構成

| ファイル | 領域 | 表の数 |
| --- | --- | --- |
| [tenants-and-admins.md](data-model/tenants-and-admins.md) | テナント、管理者、役割、承認の鍵、社員、監査 | 12 |
| [devices-and-health.md](data-model/devices-and-health.md) | 端末、証明書、現在の状態、保護の低下 | 13 |
| [content-and-rollout.md](data-model/content-and-rollout.md) | 規則、センサー、リング、テナントの設定の配布 | 18 |
| [events-and-search.md](data-model/events-and-search.md) | 記録の番号、ファイルの一覧、照合 | 7 |
| [detections-and-incidents.md](data-model/detections-and-incidents.md) | 検知、インシデント、判定、通知、書き出し | 14 |
| [response-and-approvals.md](data-model/response-and-approvals.md) | 承認、命令、隔離の状態、社員への通知 | 9 |
| [signing-boundary.md](data-model/signing-boundary.md) | 台帳、あるべき状態、鍵、番号、署名の記録 | 12（境界） |
| [legal-and-operations.md](data-model/legal-and-operations.md) | `legal.*`、照会と保全、運用者の権限、outbox | 8 と、`watch` 1、`lab` 1 |

合計 93 表：本番の Aurora が 81、署名の境界が 12、このほかに `watch` と `lab` に 1 つずつ。

## 2. 置き場所（Aurora の外を含む）

| 置き場所 | 中身 | 分け方と保護 | 大阪 |
| --- | --- | --- | --- |
| 本番の Aurora（`prod`） | 3.1 節の「テナント」「運用」「法務」の表 | FORCE RLS と、部品ごとの DB ロール | Global Database のセカンダリ |
| 境界の Aurora（`signing-prod`） | 3.1 節の「境界」の表 | `prod` から読み書きできない。API は 1 つ | 同上。番号は世代を上げて始める |
| S3：記録 | 列指向形式のファイル。`<tenant_id>/events/<日>/<時>/<ファイル>` | テナントごとの置き場所。検索ごとの短い権限 | S3 RTC でコピーする |
| S3：証拠と保全のコピー | `evidence` と `legal_holds` が指すファイル | 記録とは別の置き場所。どちらも法務の結論まで作らない | 同上 |
| S3：配るもの | バンドル、ロールバック、センサー、テナントの設定 | 中身は署名で守る。テナントの設定は、期限付きの URL だけで取れる | コピーする |
| S3：処理の途中 | `correlator` の 5 日分の状態（10 分ごと）、番号の範囲のコピー、SIEM のバッチ（7 日） | 部品ごとの権限 | コピーしない。端末からの再送で作り直す |
| MSK（保持 72 時間） | `detections`・`events-live`・`events-backlog`・`correlation-input`（各 96）、`device-health`（12） | テナントは、`device-gateway` だけが書けるヘッダーで運ぶ | コピーしない |
| KMS | 署名鍵、解除コードのもとの鍵、端末の CA、データキー | 使える者は鍵ごとに 1 つ。台帳は [security.md](security.md) の 7 節 | 署名鍵は同じ中身を置く |
| 金庫の機器 | `root-primary`（東京）、`root-recovery`（大阪） | ネットワークにつながない | — |
| `samples-prod` | 取得したファイルの中身 | テナントごとの鍵。`prod` と運用者は読めない | L4・L5 の結論の後に決める |
| `log-archive` | 監査、署名の記録、運用者の操作のコピー | 書くだけ。消せない | — |
| `watch`・`lab` | 監視の結果、部屋の実機の台帳 | 本番から変えられない | `watch` は大阪が主 |
| AppConfig | `release.*`・`ops.*` | `ops.*` は止めるだけ | — |

端末の中にあるもの：

| もの | 定義の正本 | 消える時 | クラウドのコピー |
| --- | --- | --- | --- |
| 復旧の記録（`RecoveryRecord`。2 つの面） | [sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 5.1 節 | 取り外し | `device_health`、`device_refused_artifacts` |
| 組の保存先（`trial` と `last_known_good`） | 同上 | 次の組に替わった時 | `device_health.lkg_set_id` |
| ローカルの保管（72 時間か 500 MB。マスクした後、暗号化） | 同じ文書の 8 節 | `stored_through` まで。あふれた時は決まった順 | `event_streams`、`stream_manifests` |
| 隔離フラグと、最後に受けた番号（`key_order`・`seq_gen`・`seq_no`） | [response-and-isolation.md](response-and-isolation.md) の 5.4・7.2 節 | 隔離フラグは解除、番号は取り外し | `device_isolation.reported_gen` |
| 隔離したファイル（端末ごとの鍵で暗号化） | [ADR-0049](../decisions/0049-file-quarantine-and-single-file-collection.md) | 30 日、または戻した時 | `quarantined_files` |
| `trust-list`、設定、通知の連絡先 | [ADR-0058](../decisions/0058-two-trust-roots-and-signed-key-list.md)、[ADR-0053](../decisions/0053-employee-notices-with-fixed-wording.md) | 新しいものに替わった時 | `device_health` の番号 |
| `auth_key`・`seal_key` | [ADR-0055](../decisions/0055-device-enrollment-with-two-hardware-keys.md) | TPM か Secure Enclave から出ない | 公開鍵だけが `devices` |

**持たないもの**：キー入力、画面、ファイルの中身、通信の本文（[ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)）。マスクする前の引数。登録のトークンと解除コードの値。規則の原稿。照会の書類そのもの。

## 3. 規約

### 3.1 表の一覧

「見える範囲」の意味は 3.3 節、「保持」の「案」は 3.5 節にある。列は、見出しのファイルにある。

#### テナントと管理者（[tenants-and-admins.md](data-model/tenants-and-admins.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `tenants` | `tenant_id` | `slug` は全体で一意 | テナント | — | 状態 | 34（顧客 30、部屋、自社、監視 2） |
| `tenant_contracts` | `tenant_id`, `effective_from` | `CHECK (contracted_devices > 0)` | テナント | — | 3 年 | 数十 |
| `tenant_idp_connections` | `tenant_id`, `connection_id` | — | テナント | — | 状態 | 1 テナント 1〜数行 |
| `admins` | `tenant_id`, `admin_id` | `(tenant_id, user_ref)` は一意 | テナント | — | 状態 | 1 テナント 数〜数十 |
| `admin_roles` | `tenant_id`, `admin_id`, `role` | `tenant_owner` は 2〜5 人（遅延制約トリガー） | テナント | — | 状態。履歴は監査 | 数百 |
| `approver_credentials` | `tenant_id`, `credential_id` | 1 人に、止めていない鍵は 2 つまで | テナント | — | 止めてから 3 年 | 1 テナント 2〜数十 |
| `break_glass_admins` | `tenant_id`, `credential_id` | テナントに 2 人まで | テナント | — | 状態 | 最大 68 |
| `users` | `tenant_id`, `user_ref` | `(tenant_id, idp_subject)` は一意 | テナント | — | 状態。消す時期は法務（L2） | 顧客の社員の数 |
| `groups` | `tenant_id`, `group_id` | `(tenant_id, idp_group_ref)` は一意 | テナント | — | 状態 | 未見積もり |
| `group_members` | `tenant_id`, `group_id`, `user_ref` | — | テナント | — | 状態 | 未見積もり |
| `support_grants` | `tenant_id`, `support_grant_id` | `CHECK (expires_at <= granted_at + interval '72 hours')` | テナント | — | 3 年 | 未見積もり |
| `admin_audit_log` | `tenant_id`, `seq`, `occurred_at` | 追記だけ。`seq` は、テナントのロックを取って 1 ずつ進める。`UPDATE`・`DELETE` を権限で拒否する | テナント | 月 | 3 年（案。L2・L8） | 未見積もり |

#### 端末と健康（[devices-and-health.md](data-model/devices-and-health.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `device_groups` | `tenant_id`, `device_group_id` | `(tenant_id, name)` は一意 | テナント | — | 状態 | 未見積もり |
| `devices` | `tenant_id`, `device_id` | `device_id` は全体でも一意。索引：`(tenant_id, hardware_ref)`、`(tenant_id, state)` | テナント | — | 退役の後も、記録とインシデントが残る間 | 6 万 ＋ 部屋・自社・監視 |
| `device_issuing_cas` | `tenant_id`, `ca_id` | 証明書のハッシュは全体で一意 | テナント | — | 出した証明書の期限が切れるまで | テナントごとに 1〜2 |
| `device_certificates` | `tenant_id`, `serial` | 索引：`(tenant_id, device_id)`、`(revoked_at) WHERE revoked_at IS NOT NULL` | テナント | — | `not_after` まで。その後の行は 90 日（案） | 1 日 約 2,000 件の更新 |
| `enrollment_tokens` | `tenant_id`, `token_id` | `token_hash` は全体で一意。有効なものはテナントに 10 個まで。`CHECK (used <= max_devices)`、期限は 30 日まで | テナント | — | 期限から 90 日（案） | 最大 10 × テナント |
| `mdm_connections` | `tenant_id`, `mdm_id` | — | テナント | — | 状態 | 0〜1 × テナント |
| `os_account_links` | `tenant_id`, `device_id`, `os_account_ref` | 索引：`(tenant_id, user_ref)` | テナント | — | 端末の行と同じ | 未見積もり |
| `device_health` | `tenant_id`, `device_id` | 索引：`(presence_state)`、`(tenant_id, last_heartbeat_at)` | テナント | — | 状態（1 台 1 行） | 6 万。ハートビートは毎秒 約 200 件 |
| `silence_events` | `silence_id`, `started_at` | 索引：`(scope_kind, scope_id, started_at)` | 運用 | 月 | 90 日（案） | 未見積もり |
| `sensor_recovery_events` | `tenant_id`, `device_id`, `occurred_at`, `kind` | 索引：`(artifact_id)` | テナント | 月 | 3 年（案。L9） | 未見積もり |
| `enforcement_skips` | `tenant_id`, `device_id`, `started_at`, `reason` | — | テナント | 日 | 90 日（案） | 未見積もり |
| `device_refused_artifacts` | `tenant_id`, `device_id`, `artifact_id` | — | テナント | — | 端末の行と同じ。1 台 200 件まで | 未見積もり |
| `source_gaps` | `tenant_id`, `device_id`, `source`, `started_at` | — | テナント | 日 | 90 日（案） | 未見積もり |

#### 規則、センサー、配布（[content-and-rollout.md](data-model/content-and-rollout.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `content_rules` | `rule_id`, `revision` | `CHECK (cardinality(event_kinds) <= 4)` | 運用 | — | 消さない | 最大 2 万 × 直した回数 |
| `content_releases` | `release_id` | `(kind, seq_gen, seq_no)` は一意。`CHECK (cardinality(approved_by) >= 2)`、作成者を含まない。`seq_no` は 10 ずつ | 運用 | — | 消さない | 月 約 40（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.4 節） |
| `content_bundles` | `bundle_id` | `(release_id, min_contract, revert_steps)` は一意。`size_bytes` は 32 MiB まで | 運用 | — | 行は消さない | 1 つの公開に、契約（最大 3）×（公開 1 ＋ ロールバック 4）で最大 15 |
| `content_gate_results` | `release_id`, `gate`, `sensor_version`, `bundle_sha256` | `gate` は 1〜4 | 運用 | — | 3 年（案） | 未見積もり |
| `rule_stage_changes` | `change_id` | 上げる変更は `cardinality(approved_by) >= 2`、下げる変更は 1 人 | 運用 | — | 消さない | 未見積もり |
| `rule_daily_stats` | `rule_id`, `revision`, `day` | — | 運用 | 月 | 1 年（案） | 1 日 最大 2 万 |
| `exclusions` | `tenant_id`, `exclusion_id` | 有効なものは 200 個まで。`cardinality(rule_ids)` は 1〜10。期限は 180 日まで | テナント | — | 切れてから 3 年（案） | 最大 200 × テナント |
| `intel_hashes` | `sha256` | — | 運用 | — | 置き換え。`trusted` は 90 日現れなければ外す | 一覧に入れるのは 90 万件まで |
| `sensor_releases` | `release_id` | `(os, sensor_version)`、`(os, seq_gen, seq_no)` は一意 | 運用 | — | 消さない | 月 2（2 つの OS） |
| `os_vendor_signatures` | `release_id`, `vendor` | — | 運用 | — | 消さない | 月 2 |
| `cloud_deploys` | `deploy_id` | — | 運用 | — | 1 年（案） | 1 日 数件 |
| `rollouts` | `rollout_id` | 種類ごとに、進行中は 3 つまで（ロックを取って数える） | 運用 | — | 3 年（案。L9） | 月 約 40 ＋ センサー |
| `rollout_rings` | `rollout_id`, `ring`, `part` | `CHECK (granted_count <= seats)`。1 つ前のリングが閉じていなければ行を作れない | 運用 | — | `rollouts` と同じ | 1 つの公開に 7 |
| `rollout_seats` | `rollout_id`, `device_id` | 索引：`(tenant_id, device_id)`、`(rollout_id, stratum, outcome)` | 運用 | `rollout_id` の範囲（UUIDv7 なので、月の区切りになる） | 3 年（案。L9） | 月 約 240 万（40 公開 × 6 万台） |
| `rollout_probes` | `rollout_id`, `device_id`, `intent_at` | — | 運用 | 日 | 30 日（案） | 未見積もり |
| `rollout_judgements` | `rollout_id`, `at` | 追記だけ | 運用 | 月 | 3 年（案。L9） | 1 日 最大 約 1.7 万（1,440 分 × 4 種類 × 3 つ） |
| `tenant_update_settings` | `tenant_id` | `CHECK (content_delay_hours IN (0,12,24,48))` | テナント | — | 状態。履歴は監査 | 34 |
| `tenant_config_releases` | `tenant_id`, `config_version` | 進行中は 1 つ | テナント | — | 3 年（案） | 未見積もり |

#### 記録と検索（[events-and-search.md](data-model/events-and-search.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `event_streams` | `tenant_id`, `device_id`, `stream_id` | — | テナント | — | 終わった流れは 90 日 | 約 12 万（6 万台 × 2 つの流れ） |
| `partition_checkpoints` | `partition_no` | `owner_epoch` が今より古い担当の確定を拒否する | 運用 | — | 状態 | 96 |
| `event_segments` | `tenant_id`, `hour_start`, `segment_id` | 索引：`(tenant_id, hour_start) WHERE state = 'active'` | テナント | 日（`hour_start`） | 30 日（P7）。消した行は 1 日 | まとめた後は 1 日 約 720（30 テナント × 24）。まとめる前は、1 回の確定を 1 つと数えて 1 日 約 35 万（テナントで分かれる分は未見積もり） |
| `stream_manifests` | `tenant_id`, `device_id`, `stream_id`, `hour_start` | — | テナント | 日 | 7 日（案） | 1 日 最大 288 万（12 万 × 24） |
| `loss_reconciliations` | `tenant_id`, `device_id`, `day`, `kind` | — | テナント | 日 | 90 日 | 最大 1,080 万（6 万台 × 90 日 × 2） |
| `evidence` | `tenant_id`, `detection_id` | `event_count` は 1,000 まで | テナント | — | 検知と同じ（案 1 年） | 0（`legal.evidence_copy_enabled` が未設定の間は作らない） |
| `admission_grants` | `tenant_id`, `window_start` | — | テナント | 日 | 30 日 | 未見積もり |

#### 検知とインシデント（[detections-and-incidents.md](data-model/detections-and-incidents.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `detections` | `tenant_id`, `detection_id` | 索引：`(tenant_id, event_time)`、`(tenant_id, device_id, event_time)`、`(tenant_id, rule_id, received_at)` | テナント | — | 1 年（案。L2・L8） | 1 日 500 件と置いた（[capacity.md](capacity.md) の 5 節）。1 年で 約 18 万 |
| `incidents` | `tenant_id`, `incident_id` | `(tenant_id, incident_no)` は一意。索引：`(tenant_id, state, severity)` | テナント | — | 1 年（案。L2・L8） | 検知より少ない |
| `incident_detections` | `tenant_id`, `detection_id` | 1 つの検知は、多くて 1 つのインシデントに入る | テナント | — | `incidents` と同じ | 検知と同じ |
| `incident_links` | `tenant_id`, `detection_a`, `detection_b` | `CHECK (detection_a < detection_b)`、`table_row` は 3〜9 | テナント | — | `incidents` と同じ | 未見積もり |
| `incident_devices` | `tenant_id`, `incident_id`, `device_id` | — | テナント | — | `incidents` と同じ | 1 件に 200 台を超えたら `oversized` |
| `detection_verdicts` | `tenant_id`, `verdict_id` | 追記だけ。索引：`(tenant_id, detection_id, judged_at)` | テナント | — | 1 年（案。検知と同じ） | 未見積もり |
| `entity_rarity` | `tenant_id`, `day`, `kind`, `entity` | — | テナント | 日 | 30 日（案。もとの記録と同じ） | 未見積もり |
| `rule_scores` | `rule_id`, `rule_revision`, `day` | — | 運用 | 月 | 1 年（案） | 0（L2 の結論まで作らない） |
| `incident_notifications` | `tenant_id`, `incident_id`, `reason`, `target` | 主キーで、同じ通知を 2 回出さない | テナント | — | 90 日（案） | 未見積もり |
| `investigation_notes` | `tenant_id`, `note_id` | — | テナント | — | `incidents` と同じ | 未見積もり |
| `saved_searches` | `tenant_id`, `search_id` | — | テナント | — | 状態 | 未見積もり |
| `incident_summaries` | `tenant_id`, `summary_id` | `input_event_ids` は 200 件まで | テナント | — | 90 日（案） | 0（L3 の結論まで作らない） |
| `siem_destinations` | `tenant_id`, `destination_id` | — | テナント | — | 状態 | 1 テナント 数行 |
| `export_cursors` | `tenant_id`, `destination_id` | — | テナント | — | 状態 | 書き出し先と同じ |

#### 対応と承認（[response-and-approvals.md](data-model/response-and-approvals.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `response_requests` | `tenant_id`, `response_request_id` | 索引：`(tenant_id, device_id) WHERE state = 'waiting'` | テナント | — | 1 年（案。検知と同じ） | 未見積もり |
| `approval_requests` | `tenant_id`, `approval_request_id` | `(tenant_id, request_no)` は一意。索引：`(tenant_id, state, expires_at)` | テナント | — | 3 年（案。L2・L8） | 未見積もり |
| `approvals` | `tenant_id`, `approval_request_id`, `admin_id` | 主キーで、同じ人の 2 回を 1 人にする | テナント | — | `approval_requests` と同じ | 依頼の 1〜2 倍 |
| `commands` | `tenant_id`, `command_id` | `(device_id, seq_gen, seq_no)` は一意。`basis` に合う参照が 1 つだけある | テナント | — | 3 年（案。L2・L8） | 未見積もり |
| `device_isolation` | `tenant_id`, `device_id` | 索引：`(tenant_id, state)` | テナント | — | 状態。履歴は `commands` と監査 | 最大 6 万 |
| `quarantined_files` | `tenant_id`, `quarantine_id` | 索引：`(tenant_id, device_id, expires_at)` | テナント | — | 消してから 1 年（案） | 0（L5 の結論まで作らない） |
| `collected_files` | `tenant_id`, `file_id` | 1 つ 100 MB、テナントで 1 日 20 個まで | テナント | — | 中身は `legal.collected_file_retention_days`（L4・L5）。行は 3 年（案） | 0（L4・L5 の結論まで作らない） |
| `notice_settings` | `tenant_id`, `version` | 連絡先は 3 つまで、一言は 100 文字まで | テナント | — | 3 年（案） | 未見積もり |
| `employee_notices` | `tenant_id`, `notice_id` | `(tenant_id, receipt_no)` は一意 | テナント | — | 1 年（案） | 未見積もり |

#### 署名の境界（[signing-boundary.md](data-model/signing-boundary.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `signer_limit_ledger` | `tenant_id`, `ledger_id`, `counted_at` | 追記だけ。索引：`(tenant_id, kind, approval_mode, counted_at)` | 境界 | 月 | 3 年（案） | 命令の数と同じ |
| `signer_isolation_desired` | `tenant_id`, `device_id` | `isolation_gen` は増えるだけ。見ていた世代が違う依頼は `stale_generation` | 境界 | — | 状態 | 最大 6 万 |
| `signer_tenant_policy` | `tenant_id` | 弱める変更は、2 人の応答を確認した時だけ | 境界 | — | 状態。履歴は `signing_records` | 34 |
| `signer_device_registry` | `tenant_id`, `device_id` | `device_id` は全体で一意 | 境界 | — | 状態 | `devices` と同じ |
| `signer_approver_credentials` | `tenant_id`, `credential_id` | 登録には、別の `tenant_owner` の応答が必要 | 境界 | — | 止めてから 3 年（案） | `approver_credentials` と同じ |
| `release_code_issues` | `tenant_id`, `code_id` | 1 回に 1 台 | 境界 | — | 3 年（案） | 未見積もり |
| `signing_keys` | `key_id` | 用途ごとに、`active` と `standby` は 1 つずつ（部分一意索引） | 境界 | — | 消さない | 用途 3 つ × 使う・予備 ＋ 過去の分 |
| `trust_lists` | `root_rank`, `list_version` | 追記だけ | 境界 | — | 消さない | 年 1〜数件 |
| `signing_records` | `signing_id` | 追記だけ。`(scope_kind, scope_id, key_order, seq_gen, seq_no, min_contract)` は一意 | 境界 | — | 3 年（案）。コピーは `log-archive` | 命令と公開数 |
| `release_evidence` | `release_id` | `build_hash_a = build_hash_b` でなければ、マニフェストの署名に進めない | 境界 | — | 消さない | 月 2 |
| `signing_generations` | `seq_gen` | 東京は奇数、大阪は偶数（`CHECK`）。2 人の承認 | 境界 | — | 消さない | 切り替えのたびに 1 |
| `signing_sequences` | `scope_kind`, `scope_id`, `seq_gen` | `last_seq_no` は増えるだけ。確定してから署名する | 境界 | — | 状態 | 端末数 ＋ テナント数 ＋ 数件 |

#### 法令と運用（[legal-and-operations.md](data-model/legal-and-operations.md)）

| 表 | 主キー | 主な制約と索引 | 見える範囲 | 分割 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- | --- |
| `legal_config_values` | `key`, `effective_from` | `key` は一覧の 18 個だけ。承認の記録がない行は作れない | 運用 | — | 消さない | 18 × 変えた回数 |
| `tenant_attestations` | `tenant_id`, `kind`, `text_version` | 追記だけ | テナント | — | 3 年（案） | テナント × 種類 |
| `legal_requests` | `request_id` | — | 法務 | — | 期間は法務（L8） | 未見積もり |
| `legal_holds` | `hold_id` | `CHECK (cardinality(approved_by) >= 2)`。索引：`(tenant_id, expires_at) WHERE released_at IS NULL` | 法務 | — | 外してから 3 年（案） | 未見積もり |
| `overseas_transfers` | `transfer_id` | `legal_key` は `legal_config_values.key` の名前 | 運用 | — | 消さない | 数件 |
| `operator_access_grants` | `access_grant_id` | `CHECK (expires_at <= granted_at + interval '4 hours')`。`tenant_records` には `support_grant_id` か `exception_kind` が必要 | 運用 | — | 3 年（案）。コピーは `log-archive` | 未見積もり |
| `region_switches` | `switch_id` | — | 運用 | — | 消さない | 半年に 1 回の訓練と障害 |
| `outbox` | `outbox_id`, `created_at` | 索引：`(created_at) WHERE sent_at IS NULL` | 運用 | 日 | 送ってから 7 日（案） | 未見積もり |
| `watch_checks` | `check_kind`, `site`, `ran_at` | 追記だけ | 別 | 月 | 1 年（案） | 1 分ごと〜1 時間ごと |
| `lab_devices` | `lab_device_id` | `slot` は一意 | 別 | — | 状態 | 60 ＋ 予備 6 |

### 3.2 ID と名前

| 種類 | 型 | 決まり |
| --- | --- | --- |
| 普段の ID | `uuid` | UUIDv7。`device_id` は登録のたびに新しい |
| 検知の ID | `uuid` | 中身から決まる。何度作り直しても同じ（[ADR-0042](../decisions/0042-late-events-rejudge-cloud-detections.md)） |
| 記録の ID | `(device_id, stream_id, seq)` | 端末が付ける（[ADR-0037](../decisions/0037-record-numbering-dedup-and-reconciliation.md)）。SIEM に出す `event_id` は、これをつないだ文字列 |
| 署名の順番 | `(key_order, seq_gen, seq_no)` | 正本は境界。本番の列はコピー |
| 隔離の世代 | `bigint` | `isolation_gen`。署名の世代 `seq_gen` とは別 |
| 人が読む番号 | `bigint`・`text` | `incident_no`、`request_no`、`receipt_no`。テナントの中で一意 |
| 顧客の社員 | `uuid` | `user_ref`。氏名は `users` だけ |
| 顧客の管理者 | `uuid` | `admin_id` |
| 本システムの人 | `text` | `operator_ref`。`admin_id` と混ぜない |

- 表は複数形、列は snake_case。状態の列は `state` にそろえ、値は `text` と `CHECK` で縛る。
- 時刻は `timestamptz`（UTC）。`day` の列は日本時間の日。端末から来た時刻は `event_time` と `time_quality` の組で持つ。
- 分割する表の主キーには、パーティションキーを入れる（PostgreSQL の決まり）。分割をまたいで一意にしたい番号を持つ `commands`・`signing_records`・`employee_notices` は、パーティション分割しない。
- 端末から来た文字（`device_name`、`entities`、`masked_path` など）は、どの表にあっても信用しない入力として扱う。

### 3.3 見える範囲と RLS

| 印 | 意味 | 数 |
| --- | --- | --- |
| テナント | `tenant_id` を主キーの先頭に持ち、FORCE RLS で守る。外部キーも `tenant_id` を含む | 56 |
| 運用 | 決まった部品の役割だけが読み書きする。`tenant_id` を持つ行を画面に出す時は、テナントで絞る関数を通す | 23 |
| 法務 | 法務とセキュリティの役割だけ | 2 |
| 境界 | `signing-prod` の部品だけ | 12 |
| 別 | `watch`・`lab` のアカウント | 2 |

```sql
ALTER TABLE detections ENABLE ROW LEVEL SECURITY;
ALTER TABLE detections FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON detections
  USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
```

- `withTenant(ctx, fn)` が、トランザクションごとに `SET LOCAL app.tenant_id` を置く。置き忘れれば 0 行になる（[ADR-0057](../decisions/0057-tenant-context-in-typescript-and-rls.md)）。
- アプリの役割は表の持ち主でなく、`BYPASSRLS` を持たない。
- `detections` には、管理画面の役割にだけ効く `AS RESTRICTIVE` の条件 `stage <> 'observe'` を追加する（REQ-COR-003）。
- AI エージェントの資格情報には、どの本番の表の役割も与えない（[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)）。

### 3.4 正本とコピー

同じことを 2 か所に書く時は、正本を 1 つに決める。食い違ったら、コピーを直す。

| こと | 正本 | コピー |
| --- | --- | --- |
| 隔離したいか | `signer_isolation_desired` | `device_isolation` |
| 今、隔離されているか | 端末の印 | `device_isolation.state`・`device_health.isolation_reported` |
| 何台隔離したか | `signer_limit_ledger` | 画面の残りの台数 |
| 承認の鍵と役割 | `signer_approver_credentials`（署名の判断） | `approver_credentials`・`admin_roles`（画面） |
| 番号 | `signing_sequences` | `commands`・`content_releases`・`sensor_releases` などの `seq_gen`・`seq_no` |
| 端末の復旧状態 | 端末の `RecoveryRecord` | `device_health` |
| 規則の段階 | `content_rules.stage` | `detections.stage`（その時の値） |

### 3.5 保持と消去

| 組 | 期間 | もと |
| --- | --- | --- |
| 記録と、そこから作るもの | 30 日 | ADR-0010、P7 |
| 番号の範囲、照合 | 90 日 | [telemetry-pipeline-and-search.md](telemetry-pipeline-and-search.md) の 4.8 節 |
| 検知とインシデント | 1 年（案） | ADR-0010。L2・L8 |
| 監査、承認、命令、署名の記録 | 3 年（案） | ADR-0010。L2・L8 |
| 更新の事故の証拠（席、判定、復旧の履歴） | 3 年（案） | [regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) の 7 節。L9 |

- **上の表にない期間の「案」は、この工程で置いた**（9 節の持ち越し）。`legal.retention_max_days` が決まるまで、延ばさない。
- 消去は、テナントごとに毎日動く。先に `legal_holds` を見る（DT-LEGAL-002）。保全の範囲に当たる時間のファイルは、コピーの一覧に載ってから消す。
- 規則の公開や鍵のように「消さない」と書いた表には、社員の値を入れない。
- 解約したテナントの消し方と期限は、**法務の確認待ち（L2）** である。社員が辞めた後に `users` の氏名を消す時期も、同じ確認に入れる。

## 4. 全体の ER 図

主な表の関係だけを示す。`signer_` の付く表と本番の表の線は、論理参照で、外部キーはない。

```mermaid
erDiagram
    tenants ||--o{ devices : "owns"
    devices ||--|| device_health : "now"
    devices ||--o{ event_streams : "numbers"
    devices ||--o{ detections : "raises"
    content_rules ||--o{ detections : "matched"
    detections ||--o| incident_detections : "belongs"
    incidents ||--o{ incident_detections : "contains"
    incidents ||--o{ response_requests : "asks"
    response_requests ||--o{ commands : "auto basis"
    approval_requests ||--o{ commands : "human basis"
    devices ||--o{ commands : "receives"
    signer_isolation_desired ||--o{ commands : "signed from"
    rollouts ||--o{ rollout_seats : "grants"
    devices ||--o{ rollout_seats : "applies"
```

- `commands` には根拠が必ず 1 つある。自動の表、人の承認、入れ直しの引き継ぎのどれかである。
- `event_streams` は番号だけを持つ。記録の本体は S3 にある。

## 5. 主な流れ

どの行がどの順で書かれるかを示す。表が正で、図は要約である。

### 5.1 端末の記録から、インシデントまで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | 端末 | ローカルの保管。マスクした後に `seq` を付ける | `sensor` |
| 2 | MSK | `detections`・`events-live`・`events-backlog`。書き終えたら `accepted` を返す | `device-gateway` |
| 3 | S3 → Aurora | ファイルを置き、`event_segments` と `partition_checkpoints` を 1 つのトランザクションで確定する | `event-processor` |
| 4 | MSK | `correlation-input`（検知と、規則が使う記録だけ。検知は 3 を待たない） | 同上 |
| 5 | Aurora | `detections`、`incident_links`、`incidents`、`incident_detections`、`incident_devices`、`outbox` を 1 つのトランザクションで | `correlator` |
| 6 | Aurora | `response_requests`（自動の対応を求める時）、`incident_notifications` | 同上 |
| 7 | Aurora → 端末 | 大阪にコピーした分だけ `stored_through` を進め、端末に返す | `event-processor`、`device-gateway` |

```mermaid
flowchart LR
    s["端末のローカルの保管<br/>seq を付ける"]
    m["MSK<br/>3 つの経路"]
    p["event-processor"]
    s3[("S3<br/>記録のファイル")]
    seg[("event_segments<br/>partition_checkpoints")]
    ci["correlation-input"]
    c["correlator"]
    inc[("detections<br/>incidents")]
    rr[("response_requests")]
    st["stored_through"]

    s --> m --> p
    p --> s3 --> seg
    p --> ci --> c --> inc --> rr
    seg -->|"大阪にコピーした後"| st
    st -->|"ここまで消してよい"| s
```

### 5.2 規則の公開から、健康な端末まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | Aurora | `content_releases`、`content_gate_results`（ゲート 1〜4） | `content-builder` |
| 2 | 境界 | `signing_sequences` を進め、`signing_records`。公開とロールバック 4 つを一緒に署名する | `content-signer` |
| 3 | S3、Aurora | バンドル、`content_bundles`、`rollouts`（`signed`） | `content-builder`、`rollout-service` |
| 4 | Aurora | `rollout_rings` の R0。席数だけ `rollout_seats` を作れる | `rollout-service` |
| 5 | Aurora | `rollout_seats` の `intent_at`。公開が止まっていないことを、同じトランザクションで確認する。確定してから「よい」と答える | `rollout-service` |
| 6 | 端末 | 「よい」をもらい、復旧の記録（`trial`、`attempts=1`）を書いてから読み込む | `sensor-guard` |
| 7 | Aurora | `rollout_seats` の `healthy_at`・`outcome`、`rollout_probes` | `rollout-service` |
| 8 | Aurora | `rollout_judgements`（1 分ごと）。進めば次の `rollout_rings`、止まれば `rollouts.state = halted` | 同上 |

```mermaid
sequenceDiagram
    participant B as content-builder
    participant K as content-signer
    participant R as rollout-service
    participant A as Aurora
    participant D as 端末

    B->>A: content_releases、ゲートの結果
    B->>K: 公開とロールバックの署名を依頼する
    K->>K: signing_sequences、signing_records
    K-->>B: 署名したバンドル
    B->>A: content_bundles
    R->>A: rollouts、rollout_rings（R0）
    D->>R: 席を求める
    R->>A: granted_count を 1 増やし、rollout_seats
    D->>R: apply_intent（今から読んでよいか）
    R->>A: 止まっていないことを確認し、intent_at を書く
    R-->>D: よい
    D->>R: 読み込んで 10 分後に apply_healthy
    R->>A: rollout_seats の結果
    R->>A: rollout_judgements
    alt 13 行目
        R->>A: 次のリングの rollout_rings
    else 1〜9 行目
        R->>A: rollouts を halted に。席は渡さない
        R-->>D: 署名済みのロールバックを案内する
    end
```

### 5.3 承認から、隔離の結果まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | Aurora | `approval_requests`（`payload_hash` が固まる）、`approvals` | `admin-api` |
| 2 | 境界 | 応答、役割、端末、世代、上限を自分の表で確認する | `command-signer` |
| 3 | 境界 | `signer_isolation_desired`（世代を 1 つ進める） | 同上 |
| 4 | 境界 | 端末がつながっていれば、`signer_limit_ledger` と `signing_sequences` を 1 つのトランザクションで確定し、署名して `signing_records` | 同上 |
| 5 | Aurora | `commands`、`device_isolation`（`isolating`） | `admin-api` |
| 6 | 端末 | 番号と隔離フラグをディスクに書いてから、遮断する | `sensor` |
| 7 | Aurora | `commands.outcome`、`device_isolation`（`isolated`・`reported_gen`）、`employee_notices`、`admin_audit_log` | `admin-api` |

```mermaid
sequenceDiagram
    participant H as 担当者
    participant A as admin-api と Aurora
    participant K as command-signer と境界の Aurora
    participant S as sensor

    H->>A: approval_requests、approvals
    A->>K: 中身と応答（「承認済み」という値は渡さない）
    K->>K: 応答、signer_ の表、世代を確認する
    K->>K: signer_isolation_desired の世代を進める
    alt つながっている
        K->>K: signer_limit_ledger と signing_sequences を確定
        K->>K: 署名し、signing_records
        K-->>S: 命令（期限 10 分）
        S->>S: 番号と印をディスクに書き、遮断
        S-->>A: 隔離した（世代）
        A->>A: commands.outcome、device_isolation
    else つながっていない
        K-->>A: waiting_device。台帳には書かない
        Note over K: 72 時間以内につながれば、同じ承認で署名する
    end
```

- 自動隔離は、1 の代わりに `response_requests` から始まる。承認の行はなく、`commands.basis` が `auto_table` になる。
- 1 と 5 の行を書き換えても、2 の確認は境界の表で行うので、命令は出ない。

### 5.4 端末の登録

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | 端末 | `auth_key`・`seal_key` を作る | `sensor` |
| 2 | Aurora | `enrollment_tokens.used` を 1 増やし、`devices` を追加する。入れ直しなら前の行を `replaced` にする | `enrollment-service` |
| 3 | `identity` | 中間 CA の鍵で証明書に署名する | 端末の CA |
| 4 | Aurora | `device_certificates`、`device_health` の最初の行 | `enrollment-service` |
| 5 | 境界 | `signer_device_registry`。前の端末が隔離中なら、`signer_isolation_desired` を引き継ぐ | `command-signer` |
| 6 | 端末 | 証明書と設定を受け、トークンを消す | `sensor` |

```mermaid
flowchart LR
    k["端末<br/>2 つの鍵を作る"]
    t[("enrollment_tokens<br/>used を 1 増やす")]
    j{"DT-ID-002・003"}
    d[("devices")]
    ca["identity の CA"]
    c[("device_certificates")]
    b[("signer_device_registry")]
    iso[("signer_isolation_desired<br/>引き継ぐ")]
    x["拒否する"]

    k --> t --> j
    j -->|"受ける"| d --> ca --> c --> b
    b -->|"前の端末が隔離中"| iso
    j -->|"受けない"| x
```

- 拒否した時は、2 のすべてを取り消す。トークンの数も戻る。
- 人が使う端末は、`legal.*` のゲートの値がそろうまで登録できない（DT-ID-002 の 3 行目。L1・L2・L4・L7）。

## 6. 横断的な不変条件

| # | 不変条件 | 何で守るか | 試験 |
| --- | --- | --- | --- |
| I1 | 別のテナントの行が見えない、指せない | FORCE RLS、`tenant_id` を含む外部キー | PROP-TEN-001 |
| I2 | 1 つの `device_id` に、有効な鍵は 1 つ | 鍵を `devices` の列で持つ。登録のたびに新しい行 | PROP-TEN-002 |
| I3 | 入れ直しで、隔離が何も知らせずに消えない | 登録時に `signer_isolation_desired` を引き継ぐ | PROP-TEN-003 |
| I4 | 同じ記録は 1 回だけ保管される | 番号の範囲とファイルの一覧を同じトランザクションで確定。`owner_epoch` | PROP-TEL-001 |
| I5 | 端末が消した番号は、大阪から読める | `stored_through` は `replicated_at` がそろった所まで | PROP-TEL-003 |
| I6 | R5 を終えるまで、適用した端末は、席数を超えない | `CHECK (granted_count <= seats)`。席の行を消さない。席の外の行（`late`）は、R5 を終えた公開にだけ作れる | PROP-ROL-001 |
| I7 | 止めた公開の中身が、後の公開でも、席をもらった端末でも広がらない | `base_rollout_id` のチェーンをたどって止める。読み込みの前に、止まっていないことを確認する | PROP-ROL-002・003・007 |
| I8 | 上限を超える自動隔離がない | 台帳に書いて確定してから署名する。テナントのロック | PROP-RESP-001 |
| I9 | 端末の最後の状態が最も新しい世代に合う | `isolation_gen` の比べ合わせ | PROP-RESP-003 |
| I10 | 同じ番号と同じ契約の、違う中身がない | `signing_records` の一意。東京は奇数、大阪は偶数の世代 | PROP-DR-001 |
| I11 | 根拠のない命令がない | `commands.basis` の `CHECK`。`signing_records` と毎日照合する | PROP-ADM-001 |
| I12 | 届いた順で、まとまりが変わらない | 中身から決まる `detection_id`。`incident_links` は検知の組だけで決まる | PROP-COR-001 |
| I13 | AI の要約がほかの行のもとにならない | `incident_summaries` を指す外部キーを作らない。要約の部品に、ほかの表の権限がない | スキーマの検査 |
| I14 | 除外が記録を減らさない | `exclusions` を記録の処理が読まない | PROP-CNT-005 |

CI のスキーマの検査は、すべての表が 3.1 節のマニフェストにあること、テナントの表に FORCE RLS があること、保持が書いてあることを確認する。

## 7. この工程で決めたこと

列の置き方だけで、振る舞いの決定は変えていない。ADR は起票していない。

- **端末の台帳と、現在の状態を分ける。** `devices` は登録と身元、`device_health` はハートビートで変わる値。書く回数が違い、S2 で分ける時の境目になる（[infrastructure.md](infrastructure.md) の 8 節）。
- **1 台は 1 つの端末グループに入る。** 2 つの端末グループに入ると、`strict` と既定のどちらに従うかが決まらない。
- **2 つのビルドの証拠は、境界にだけ置く。** 本番にコピーを置くと、署名の判断に使う値が 2 つになる。
- **テナントの許可と、運用者の権限を分ける。** 許すのはテナントで、使うのは運用者である。期限も違う（72 時間と 4 時間）。
- **監査を 1 つの表にする。** 検索の記録とサポートの閲覧も、同じチェーンに入れる。
- **復旧記録の形式は、`sensor-core-and-resilience.md` を正本のままにする。** ここには置き場所とコピーだけを書く。

## 8. 揃えた名前

| 前の名前 | 現在の名前 | 直した文書 |
| --- | --- | --- |
| `devices` と `device_health` の `protection_level` | `device_health.protection_level`（`full`・`degraded`・`passive`） | sensor-macos |
| `sensor_mode` の「普段」と `passive` | 普段は `last_known_good`。`passive` は `protection_level` の値にする | observability、sensor-core-and-resilience |
| `devices.os_build`・`sensor_protected`・`audit_policy_gap`・`missing_permissions`・`source_coverage` | `device_health` の列 | sensor-windows、sensor-macos |
| `devices.status`・`approval_requests.status` | `state` | identity-and-device-enrollment、admin-console-and-investigation |
| `devices.last_seen_at` | `device_health.last_heartbeat_at` | identity-and-device-enrollment |
| `device_certificates.seal_public_key` | `devices.seal_public_key`（`auth_public_key` と並べる） | identity-and-device-enrollment |
| `rule_version` | `rule_revision` | cloud-detection-and-incidents |
| `rule_scores.device_days` | `rule_daily_stats` と結んで取る | cloud-detection-and-incidents、detection-content |
| `exclusions.approved_by`、`rule_daily_stats` の鍵 | `approval_request_id`、鍵に `revision` を追加する | detection-content |
| `sensor_build_evidence` | `release_evidence`（境界） | delivery |
| `sensor_releases.commit_sha`、`sensor_version` だけの鍵 | `source_commit`、`release_id` | delivery |
| `operator_id`、`approver_id`、`collected_files.size` | `operator_ref`、`admin_id`、`size_bytes` | security、admin-console-and-investigation |
| `response_requests` を指す `request_id` | `response_request_id`。`signer_limit_ledger.request_id` は、承認と自動の両方を指すので残す | — |

追加した表：`tenants`、`tenant_contracts`、`tenant_idp_connections`、`group_members`、`admin_audit_log`、`device_groups`、`device_issuing_cas`、`mdm_connections`、`tenant_config_releases`、`signer_approver_credentials`、`outbox`。どれも、領域の文書の振る舞いに必要なのに、表の候補になかったものである。

## 9. 食い違いと持ち越し

| # | 食い違い | 扱い | 記録 |
| --- | --- | --- | --- |
| G1 | 隔離の承認期限は、承認のハッシュに入る。しかし「承認から 72 時間」なので、依頼時には時刻が決まらない | ハッシュには長さ（72 時間）を入れ、時刻 `approved_until` は、最後の承認後に境界が決める | DOC-105（決めた） |
| G2 | ADR-0003 と ADR-0029 は、全テナントに配る `exclusion` のバンドルと、テナントの除外を分ける。infrastructure の番号の表には、テナントの除外しかない | 別の番号で数える。共通の分は `content`、テナントの分は `tenant_config` | DOC-106（決めた） |
| G3 | 端末グループを変えられる役割が、DT-ID-001 にない。自動隔離を有効にした組へ移すと、2 人の承認なしに、その端末で自動隔離が有効になる | 保護の設定（自動隔離、`strict`、除外）が違う端末グループへの移動に、2 人の承認を求める。境界は、応答がなければ組を変えない | DOC-107（決めた） |
| G4 | 事故の証拠にハートビートの「いつ止まり、いつ戻ったか」を挙げているが、端末ごとのハートビートの履歴を持つ表がない。持てば、社員の勤務の様子を示しうる | 履歴を持たない。`rollout_seats` と `sensor_recovery_events` で出せる範囲にする | DOC-108（決めた） |
| G5 | 保全は「印を付ける」とあるが、1 つのファイルに多くの端末の記録が入る。印では、範囲外の社員の記録も残る | 範囲の行だけを別の場所にコピーし、元のファイルは期限どおりに消す。コピーが終わるまでは、元のファイルを消さない | DOC-109（決めた） |
| G6 | 除外の承認、自動隔離、重要な端末は `protection_admin` も承認し、境界が応答を確認する。ADR-0054 は、承認の鍵を持つ人を `responder` と `tenant_owner` で数えていて、`protection_admin` の鍵を書いていない | `protection_admin` にも、同じ登録の手順と 24 時間の待ちで鍵を持たせる | DOC-110（決めた） |
| G7 | capacity の Aurora の行は、確定（毎秒 約 4 回）と検知だけを数える。ハートビートの毎秒 約 200 件と、1 時間ごとの申告（平準化して毎秒 約 33 件）が入っていない | capacity の行に追加した。表の構造は変えず、LT-001 で測る | DOC-111（決めた） |

持ち越し：

- 領域の文書にない保持期間（7 日、90 日、1 年などの「案」）は、この工程で置いた。Ops と法務（L2・L8・L9）が確認する。
- `未見積もり` の量は、`sensor-cost-poc` と 90 日の試験運用で測る。
- `entity_rarity` は、珍しくない宛先の行を省けるかを E7 で決める。省いても DT-COR-001 の結果は変わらない形にする。
- `device_health` の書き込み（毎秒 約 200 件）をまとめるかは、負荷試験（LT-001）で決める。
