# Design log: Netskope

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-21：統合

19 の領域の文書を 5 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。ADR はどれも `proposed` のままで、決定の意味が変わる ADR には `2026-12-21 の注記` を追加した。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| ADR-0013 の表が「本番のポリシーバンドル」を本システムの 2 人の承認で署名するとし、ADR-0006・runbooks はテナントの管理者が公開するとしていた | バンドルの種類ごとの根拠に書き分けた：共通バンドルは 2 人の承認、テナントのバンドルは管理者の IdP の再認証、ID の差分は outbox の確認、脅威情報の高速経路は狭い例外（ADR-0034、ADR-0041、ADR-0053、ADR-0078） | [ADR-0013](../decisions/0013-agent-boundaries.md)、[ADR-0006](../decisions/0006-policy-model-and-compilation.md)、[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)、[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)、[README.md](README.md) の 1.2 節と流れ B、[roadmap.md](../roadmap.md)、[runbooks/README.md](../runbooks/README.md) の 3 節 |
| README の 1.2 節の図と表に、バンドル署名の境界がなかった | `bundle-signer`（別のアカウント）を部品として追加した | [README.md](README.md) |
| バンドルの署名鍵が 1 つ（ADR-0074）か、種類ごと（ADR-0070）か | バンドルの種類ごとの鍵（ポリシーと共通バンドル、ID の差分、`threat-fastpath`）。東京と大阪は同じ鍵マテリアル | [ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)、[infrastructure.md](infrastructure.md) |
| ADR-0074 のアカウントの表に `identity` と `pop-mgmt` がなかった | 追加した。署名の経路に `identity-sync` を追加した | [ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)、[infrastructure.md](infrastructure.md) の 4.1 節、[security.md](security.md) |
| 明示型プロキシのテナントの決め方が、事務所の IP（ADR-0007・ADR-0060）とテナントごとの名前（ADR-0055）に分かれていた | `proxy-<tenant>.<brand>.<domain>` の SNI を正にし、名前のない入口（TCP 8080）は事務所の IP で決め、どちらもなければ止める。利用者だけが不明なら認証へ | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、[ADR-0060](../decisions/0060-tenant-context-capability-type.md)、[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)、[tenant-isolation.md](tenant-isolation.md)、[steering-and-client.md](steering-and-client.md)、[pop-and-network.md](pop-and-network.md)、[security.md](security.md) |
| リーフ証明書の有効期間が「7 日」（ADR-0005）と「7 日と送信先の期限の早い方」（ADR-0029） | ADR-0029 に揃えた | [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、[runbooks/README.md](../runbooks/README.md) の 2 節 |
| NFR-002 の計り方が決まっていなかった | PoP が本文の最後のバイトを受けてから本文の段階の判定まで | [README.md](README.md) の 3 節、[runbooks/README.md](../runbooks/README.md) の 1 節 |
| 領域の文書にだけあった障害の行（失効、エンジンの片方の失敗、`policy-eval` の誤り、名前解決の部品） | DT-FAIL-001 に F18〜F21 として足した。どれも上書きできない（F19 の `security_first` の値は 2026-12-23 に直した。DOC-047）。`FailureOutcome` に `remaining_engine_result` を追加した | [availability-and-failure-modes.md](availability-and-failure-modes.md)、[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)、[ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md)、[ADR-0042](../decisions/0042-malware-scan-flow-and-buffering.md)、[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)、[ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)、[policy-model-and-engine.md](policy-model-and-engine.md)、[security.md](security.md) |
| ADR-0004 の表が F01〜F11 だけで、ログのあふれは「古いものから捨てる」だけ | 注記で DT-FAIL-001 を正にし、ログは種類の段階ごとに捨てる（ADR-0056）と書いた | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) |
| `on_oversize`・`on_unscannable` が規則のモデルになかった | `dlp.on_oversize`・`dlp.on_unscannable`・`malware.on_oversize` を規則の項目として追加した | [policy-model-and-engine.md](policy-model-and-engine.md) の 4.1 節、[ADR-0006](../decisions/0006-policy-model-and-compilation.md)、[ADR-0033](../decisions/0033-policy-bundle-layout-and-rule-bitsets.md)、[ADR-0050](../decisions/0050-text-extraction-worker-and-unscannable.md)、[dlp.md](dlp.md)、[url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) |
| ADR-0007 に、後の ADR の上限（R_conn × 25%、端末 1,000）と PoP の HSM でのラップ済みの鍵がなかった | 注記で ADR-0055・ADR-0061・ADR-0062 を足した | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、[runbooks/README.md](../runbooks/README.md) の 2 節 |
| ADR-0009 の結果のキャッシュにテナントの分けがなかった | 注記で `(tenant_id, sha256)` の鍵（ADR-0042）を書いた | [ADR-0009](../decisions/0009-inspection-engines-boundary.md) |
| ADR-0010 の署名が本文の JSON のパスで操作を取り出せる書き方だった | 注記で、本文の JSON のパスは記録の項目だけ（ADR-0045）と書いた | [ADR-0010](../decisions/0010-saas-app-and-activity-identification.md) |
| runbooks の DR の専用線の経路が「大阪の PoP から大阪リージョン」だった | 両方の PoP の専用線から Direct Connect Gateway を経て大阪の Transit Gateway へ（ADR-0074）。切り替えの順序、再送開始の位置、端末証明書の期限の確認を追加した | [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) |
| runbooks の PoP の段階が「各段階で 30 分」だった | ADR-0077 の R0〜R4（R3 は 25% ずつ 1 組 10 分の比較、最後に 30 分）、drain の 10 分、自動ロールバックの閾値に揃えた。ロールバックは A/B の区画 | [runbooks/README.md](../runbooks/README.md) の 3 節、[runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| バンドルのロールバックを「前のバンドルの ID を公開し直す」と書いていた | 前の中身を新しい連番で署名し直す（連番は前に進む。ADR-0034、ADR-0078） | [runbooks/README.md](../runbooks/README.md)、[runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) |
| 費用：README は PoP 1 つ 約 3 万・合計 14 万（2.8 USD）、capacity は 3.3 万・14.6 万（2.9 USD） | capacity.md の 8 節の内訳を正にし、README の 2.1 節を揃えた | [README.md](README.md) の 2.1 節、[capacity.md](capacity.md) |
| README は「最大は平均の 2.3 倍」に大きな更新の配布を含めたが、capacity は 6 万台の配布で約 33 Gbps になり 25 Gbps を超えるとした | README から更新の配布を外し、capacity の値を書いた。扱いは、テナントの MDM で 5 日以上に分けることに決まった（P30。2026-12-23 に PM が決定）。本システムのクライアントの更新は例外リストで PoP を通らない（DT-STEER-001 の 5）ので、食い違いはない | [README.md](README.md) の 2 節、[capacity.md](capacity.md) |
| 端末証明書が切れ始めるまでを 3.5 日（有効期間の半分で更新）と置いていた | ADR-0054 の「残り 2 日で更新」から約 2 日に直した | [availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.6 節 |
| 本家との意図した違いが領域の文書に「追加する候補」として残っていた | README の 1.4 節に 18 行を足した（遅れの測り直し、GSLB に届かないとき、CA の取り込み、既定の CA、顧客の HSM、DLP の勝ち方、当たらないときの既定、公開の形、URL の分類、サンドボックス、大きなファイル、点数の式、操作の見分け、完全一致の索引、暗号化したファイル、明示型プロキシの利用者、検索の期間、書き出しの方式） | [README.md](README.md) の 1.4 節と各領域の 3 節 |
| ADR の番号の範囲に 0036 と 0052 の空き | README の 5 節と 7 節に書いた | [README.md](README.md) |
| 領域の文書の Story の候補と roadmap の Story が重なっていた（E8・E9・E10） | 領域の文書の分け方で roadmap を置き換えた。`url-category-poc`・`scan-broker`・`top50-activity-signatures` は残した | [roadmap.md](../roadmap.md)、[url-categories-and-threat-protection.md](url-categories-and-threat-protection.md)、[saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md)、[dlp.md](dlp.md) |
| runbooks の計画の手順の名前の重なり（`tenant-mixup-suspected` と `tenant-mixup`、`catalog-signature-breakage` と `app-signature-drift`） | 既存の名前にまとめた | [runbooks/README.md](../runbooks/README.md) の 4 節 |
| ADR へのリンクのファイル名の誤り（統合の書き足しの中） | 実際のファイル名に直した | 統合で触った文書 |
| `legal.*` の鍵の名前 | 領域の文書と ADR に出る 15 の鍵と `legal.employee_notice_*` が、regulatory-compliance-japan.md の 4.2 節の表と一致することを確認した | [regulatory-compliance-japan.md](regulatory-compliance-japan.md) |

領域の文書の「quality.md・runbooks・data-model への項目」と「Story の候補」は、次のとおり取り込んだ。

- [quality.md](../quality.md)：2.1 節（分けるものの一覧）、2.2 節（契約の互換、検証の PoP、夜間の縮めた負荷）、2.2.1 節 A〜J、2.2.2 節（ID の全一覧と CI のゲート）、3 節（誤りを誘う指示 11 件）、4.1 節（ハートビートの欠落の扱い）、4.2 節（送信先の禁止の範囲の監視）、5 節（E8・E9・E10・E15 の合否基準）。
- [runbooks/README.md](../runbooks/README.md)：1 節（ハートビートの欠落、SLI の注、SLI の候補）、2 節（上限と `ops.*`）、3 節（段階、閾値、バンドルの公開、高速経路）、3.1 節（`legal.*` の適用）、4 節（計画の手順 16 本、各手順の中身、アラートの候補）、5 節（定期作業 8 件）。既存の手順 5 本にも項目を追加した。新しい手順の文書は作らず、計画に入れた（どれも Story の完了の条件で作る）。
- [roadmap.md](../roadmap.md)：Story の候補をすべて Epic の表に入れた。

### 判断に回したもの

ADR と食い違うもの、統合で揃えたが承認が必要なものは、[docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節（DOC-044〜051）に載せた。

- DOC-044〜046：ADR-0013 の署名の根拠、明示型プロキシのテナントの決め方、リーフ証明書の有効期間。統合で揃えた読みをテックリードが承認する。→ 2026-12-23：揃えた読みに決めた。ADR-0012 の `Proxy-Authorization` も ADR-0055 に揃えた。
- DOC-047：DT-FAIL-001 の F19・F20 の値（QA とテックリード）。→ 2026-12-23：F20 は `block`。F19 は残りのエンジンの判定で決め、`security_first` の危ない形式だけ `block`。
- DOC-048：`dlp_index_pending` を DT-FAIL-001 の行にするか（QA とテックリード）。→ 2026-12-23：行にしない。索引が全 PoP に届くまで公開できず、それでもなければ `dlp_inline.index_pending` として F07・F08 に適用する。
- DOC-049：`pop-keyservice` への振り分けを名前のハッシュにするか（HSM の必要量が最大で約 2 倍変わる）。→ 2026-12-23：ADR-0029 のハッシュの振り分けで確定した。
- DOC-050：HSM 1 台の要件（500 件/秒を受ける か、使用率 60% 以下で受けるか）。→ 2026-12-23：使用率 60% 以下（1 台 約 833 件/秒以上）。
- DOC-051：性質と決定表の ID の桁の違い（付け直すか）。→ 2026-12-23：3 桁に揃える方針。同じ日に、App Store・Bitwarden・Browser Run・Coinbase・Kindle と合わせて付け替えた。

範囲の判断は [intent.md](../intent.md) の「PM の判断待ち」の P8〜P31 と P1 への追記に、法務の問いは L1・L3・L4・L5・L6・L8・L9 の「工程 2 で足した問い」に追加した。PM の判断は open-decisions の 3 節の PM-044〜067 に載せた。

### 事実の確認（2026-12-21）

| 項目 | 結果 | 直した文書 |
| --- | --- | --- |
| 証明書を固定したアプリ（既定で検査の経路から外し、管理者が独自のアプリを例外に追加できる） | 確認した（[Certificate Pinned Applications](https://docs.netskope.com/en/certificate-pinned-applications) の本文） | [README.md](README.md) の 1.4 節、[intent.md](../intent.md) の出典 |
| Cloud Confidence Index（0〜100、5 つの段階） | 確認した。saas-app-catalog の文書と ADR-0044 の「1〜100」を 0〜100 に直した | [saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md)、[ADR-0044](../decisions/0044-app-risk-score-formula.md)、[README.md](README.md) の 1.4 節 |
| 専用送信元 IP | テナントに固有の固定の IP、日本を含む地域ごとのライセンスは確認した。「データプレーンごとに最低 2 つ」はデータシートの本文になく、**未検証**に直した | [intent.md](../intent.md) の出典、[README.md](README.md) の 1.4 節、[pop-and-network.md](pop-and-network.md) の 3 節、[ADR-0021](../decisions/0021-egress-ip-pools-and-stickiness.md) |
| 保持期間（Data Retention） | 既定の期間は確認した。延長の書き方を直した（Standard Reporting で 1 年、Transaction と Network は延長なし、Advanced Analytics は 7 日〜13 か月） | [event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の 3 節 |
| 可用性 99.999%、遅れ 50ms 未満（復号）・10ms 未満（復号しない）、月の 95 パーセンタイル | 検索結果の要約に記述がある。公式のページと発表は本文を取り出せず、契約の文書もないので**未検証**のまま。README の 1.4 節を pop-and-network.md の 3 節と同じ書き方に揃えた | [README.md](README.md) の 1.4 節と NFR-004、[pop-and-network.md](pop-and-network.md)、[intent.md](../intent.md) の出典 |
| NewEdge のデータシート、Client Network Configuration、Steering Configuration | 工程 1 で本文を確認した値のまま（変更なし） | — |
| プロキシの実装、CA の鍵の保管、部品ごとの障害時の振る舞い、QUIC の扱い、クライアントの対象の OS | 公式資料で確認できず、**未検証**のまま | — |

### 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L9） | [intent.md](../intent.md)。結論まで、そこに挙げた spec を承認しない |
| PM の判断待ち（P1〜P31） | [intent.md](../intent.md)、open-decisions の 3 節 |
| 統合で揃えた読み取りの承認、表の値（DOC-044〜051。044〜050 は 2026-12-23 に決めた） | open-decisions の 4 節。Dev（テックリード）と QA |
| 本家の SLA の値 | 契約の文書か、本文を取り出せる公式資料が手に入ったとき |
| 1 台の処理能力、HSM の機種、単価、通信の種類、URL の分類の質 | `proxy-throughput-poc`、`tls-mint-poc`、`pop-cost-poc`、`traffic-profile-poc`、`url-category-poc` |
| 計画の手順（runbooks の 4 節） | 「作る Story」の完了の条件。E16 の `runbooks-e16` で揃える |

### データモデル工程への項目

領域の文書の「data-model への項目」を、工程 4 のためにここに集める。列の正本は各領域の文書にあり、工程 4 で `data-model.md` と `data-model/` に移す。

| 領域 | 表・置き場所 |
| --- | --- |
| [steering-and-client.md](steering-and-client.md) | `client_configs`、`office_markers`、`devices`（追加する列：`client_version`・`last_seen_at`・`last_pop`・状態の報告時刻）、`device_posture_overrides`、`client_releases` |
| [pop-and-network.md](pop-and-network.md) | `pops`、`pop_nodes`、`egress_ip_pools`、`egress_ip_notices`、`bgp_changes` |
| [inline-proxy.md](inline-proxy.md) | バンドルの `HandoffContext`、バンドルのテナントの通知設定、カタログのバンドルの互換性のための復号しない一覧、トランザクションのイベントに追加する項目 |
| [tls-interception.md](tls-interception.md) | `tenant_cas`、`tenant_trusted_cas`、`tenant_tls_bypass`、バンドルの `trust bundle`、HSM の記録の照合 |
| [policy-model-and-engine.md](policy-model-and-engine.md) | `policy_versions`、`policy_bundles`、`bundle_seq_counters`（署名の境界の中）、`pop_bundle_status`、`tenant_group_numbers` |
| [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md) | `policy_versions`（共有）、`policy_version_transitions`、`admin_role_bindings`、`admin_audit_log`、`support_grants`、`shadow_diff_minutely`、`employee_notice_versions` |
| [url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) | `url_categories`、`provider_category_mappings`、`category_bundles`・`threat_bundles`、`threat_fastpath_holds`、`tenant_custom_categories`、`tenant_threat_exceptions`・`tenant_hash_allowlist`、イベント `malware_alert` の列 |
| [saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md) | `apps`、`app_attributes`、`app_signatures`、`catalog_versions`、`tenant_instances`、`tenant_restriction_settings`、`tenant_app_tags`、`app_miss_rate_hourly`、イベントの列 |
| [dlp.md](dlp.md) | `dlp_profiles`、`dlp_dictionaries`、`dlp_edm_sources`、`dlp_fingerprint_sets`、`dlp_index_bundles`、`tenant_edm_keys`、`dlp_exceptions`、`dlp_fp_reports`、`dlp_match_snippets`、`async_scan_jobs`、イベント `dlp_incident` の列 |
| [identity-and-provisioning.md](identity-and-provisioning.md) | `users`、`groups`、`group_members`、`scim_tokens`、`identity_deltas`、`identity_delta_applied`、`deprovision_holds`、`devices`、`device_certificates`、`device_issuing_cas`、`enrollment_codes`、`break_glass_credentials` |
| [event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) | イベント（保管の列の形）、`spool_manifest`、`log_reconciliation`、`log_gaps`、`redaction_rules`、`retention_settings`、`log_deletions`、`export_batches`、`siem_destinations`、`siem_cursors`、`alert_rules`、`alerts`、`support_access_grants`、`support_access_log` |
| [tenant-isolation.md](tenant-isolation.md) | `tenant_office_ranges`、`tenant_contracts`、`tenant_data_keys`、`pop_wrapped_keys`、`canary_tenants`、バンドルのテナントのリソースの設定、イベントに追加する項目 |
| [availability-and-failure-modes.md](availability-and-failure-modes.md) | `failure_profiles`、`failure_overrides`（`row_id` は F01〜F21）、`breaker_events`、イベントに追加する項目 |
| [regulatory-compliance-japan.md](regulatory-compliance-japan.md) | `legal_config_versions`、`legal_config_changes`、`tenant_legal_attestations`、`legal_requests`、`legal_holds`、`legal_exports` |
| [security.md](security.md) | `key_inventory`、`operator_jit_grants`、`pop_machines`、`egress_deny_ranges`、`security_incidents` |
| [observability.md](observability.md) | `canary_results`・`heartbeats`（`watch` のアカウント）、`failure_audit_mismatches` |
| [capacity.md](capacity.md) | `capacity_reviews`、`cost_reviews` |
| [infrastructure.md](infrastructure.md) | `log_ingest_positions`、`log-archive` の署名の記録 |
| [delivery.md](delivery.md) | `pop_releases`、`pop_rollouts`、`machine_images`、`contract_versions`、`shared_bundles` |

工程 4 で名前を揃えるもの（同じものを別の領域が別の名前で書いた候補）：

- `policy_versions`：policy-model-and-engine と admin-console-and-policy-lifecycle の両方が列を書いた。1 つの表にまとめる。
- `devices`：steering-and-client が追加する列と、identity-and-provisioning の表。1 つの表にまとめる。
- `support_grants`（admin-console-and-policy-lifecycle）と `support_access_grants`（event-logs-alerts-and-siem）：同じサポートの許可か、範囲（ポリシーのロールバックとログの参照）で分けるか。
- `pop_nodes`（pop-and-network）、`pop_machines`（security）、`machine_images`（delivery）：PoP のサーバーの表の分け方と名前。
- `tenant_group_numbers`（policy-model-and-engine）と `groups.bundle_group_index`（identity-and-provisioning）：バンドルの組の番号の持ち場所。

## 2026-12-21：データモデル

工程 4 で [data-model.md](data-model.md) と [data-model/](data-model/) の 13 のファイルを作った。コントロールプレーンの Aurora の 91 表、署名の境界の記録 3、ログの保管のデータセット、PoP と端末のローカルの状態を書いた。どれも Dev（テックリード）の承認を待つ草案である。

### 決めたこと

- 規約：ID は UUIDv7（共通のカタログだけ `cat.<slug>`・`app.<slug>`、PoP とサーバーは `tokyo`・`<pop>-n01` の形）、テナントの表は `tenant_id` を先頭にした複合キーと FORCE RLS、時刻は `timestamptz`（日の単位は日本時間）、ソフトデリートを一般に使わない（例外は `users.deleted_at`）、お金は `cost_reviews` の USD だけ。
- バンドルの連番の正本は署名の境界の `bundle_seq_counters`（バンドルの種類とテナントごと）。Aurora の連番はコピー（data-model.md の 3.4 節）。
- テナントの設定（障害時プロファイルと上書き、復号しない指定、クライアントの例外、マスキング）はポリシーのバージョンの `content.settings` の節で、表にしない（ADR-0037 のとおり）。
- 規則が参照するテナントの部品（DLP のプロファイルなど）は表で編集し、`compiled` でコピーをバージョンの内容に入れる。新しい [ADR-0036](../decisions/0036-policy-version-content-snapshots-referenced-objects.md)（policy-model-and-engine の範囲の空き）。
- 領域の文書になかった表を追加した：`tenants`、`tenant_idp_connections`、`tenant_admins`、`mdm_connections`、`outbox`、境界の `admin_role_replicas`・`bundle_signing_records`。

### 名前を揃えたもの

| 前の名前（文書） | 揃えた名前 | 直した文書 |
| --- | --- | --- |
| `policy_versions`（policy-model-and-engine と admin-console-and-policy-lifecycle） | 1 つの `policy_versions` | data-model だけ（列を合わせた） |
| `devices`（identity-and-provisioning と steering-and-client の追加する列）、`last_pop` | 1 つの `devices`、`last_pop_id` | [identity-and-provisioning.md](identity-and-provisioning.md)、[steering-and-client.md](steering-and-client.md) |
| `support_grants`（admin-console-and-policy-lifecycle）と `support_access_grants`（event-logs-alerts-and-siem）、`hash_prev` | `support_grants`（`scopes`：`settings_read`・`event_search`・`rollback`）、`prev_hash` | [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md)、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) |
| `pop_nodes`（pop-and-network）、`pop_machines`（security）、`machine_images`（delivery）、`node_id`、`pop` の列 | `pop_machines`（`serving_state` と `lifecycle_state`）、`machine_id`、`pop_id` | [pop-and-network.md](pop-and-network.md)、[security.md](security.md)、[delivery.md](delivery.md)、[availability-and-failure-modes.md](availability-and-failure-modes.md)、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md)、[policy-model-and-engine.md](policy-model-and-engine.md)、[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md) |
| `tenant_group_numbers`（policy-model-and-engine） | `groups.bundle_group_index` | [policy-model-and-engine.md](policy-model-and-engine.md) |
| `category_bundles`・`threat_bundles`（url-categories-and-threat-protection）、`shared_bundles`（delivery） | `shared_bundles`（`bundle_kind`） | [url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) |
| `failure_profiles`・`failure_overrides`、`tenant_tls_bypass`、`redaction_rules` | `policy_versions.content.settings` の節 | [availability-and-failure-modes.md](availability-and-failure-modes.md)、[tls-interception.md](tls-interception.md)、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) |
| `identity_delta_applied`（identity-and-provisioning） | `pop_bundle_status`（`bundle_kind = identity`） | [identity-and-provisioning.md](identity-and-provisioning.md) |
| `tenant_data_keys`（tenant-isolation）と `tenant_edm_keys`（dlp） | `tenant_keys`（`key_kind`）。`pop_wrapped_keys` に `key_kind` | [tenant-isolation.md](tenant-isolation.md)、[dlp.md](dlp.md) |
| break-glass の `admin_ref` | `admin_id` | [identity-and-provisioning.md](identity-and-provisioning.md) |
| infrastructure の `log-archive` の署名の記録 | 境界の `bundle_signing_records` のコピー | [infrastructure.md](infrastructure.md) |

### 値の確認

表の保持と上限を ADR と照合した（ADR-0011 の保持、ADR-0057 の書き出しのバッチ 7 日、ADR-0008 の一致の文脈 30 日とコピー 24 時間、ADR-0051 の例外の上限と期限、ADR-0059 の 72 時間と 30 日、ADR-0039 の `tenant_owner` 2〜5 人、ADR-0012 の break-glass 2 人、ADR-0015 の目印 3 つ、ADR-0021 の 30 日前の通知、ADR-0054 の 7 日、ADR-0067 の 30 日、DT-LOG-002 の最短 7 日）。データモデルの値で ADR と違うものはなかった。

### 判断に回したもの

- DOC-052：ID の差分の中身（ADR-0053）に端末の状態の上書き（ADR-0017）を入れるか。→ 2026-12-23：4 つ目の中身として入れる（`unknown` だけ）。
- DOC-053：PoP が使うテナントの鍵（完全一致、Cookie、ログの HMAC）を ADR-0062 の形で配るか。完全一致の鍵が鍵の台帳にない。→ 暫定の扱い（2026-12-23）：4 種類すべてを ADR-0062 の形で配り、確認まで本番の鍵を作らない。確認：セキュリティ、Dev（テックリード）。
- PM-068：SCIM で取り込まない管理者を持つか。→ 2026-12-23：持たない。
- 持ち越し（data-model.md の 9 節）：署名の境界と `watch` の記録の保存先、テナントの解約後の消し方、`alerts` の量、不一致率をテナントごとに持つか。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **決めたもの**：DOC-053（PoP で使う鍵 4 種類を二重の包みで配る）、DOC-096（索引の署名の根拠）、DOC-097（登録した事務所の外では、利用者が決まらない通信を止める）、DOC-098（ブロック画面のリーフ証明書の期限は 1 時間）、DOC-101（戻す先の索引を残す期間）。
- **残るゲート**：DOC-053 の本番の鍵は、[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) の注記の点を検証するまで作らない。
- **待ちのまま**：P31（K10 と顧客の数の見込み）。推奨が、2 つの PoC の後に決めることだからである。→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」）。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「検査の一部が壊れても、社員は働き続けられる。検査なしで通してよいものは通り、検査なしで出てはいけないものは出ない。どちらになるかは 1 か所で決まり、誰にでも同じである。何が検査なしで通ったかは、後で正確に読める。変えた規則はどの場所にも届き、古い規則は戻らない。本システムのコントロールプレーンが止まっても、誰も切られない。退職した人は、障害の間も入れない」である。この約束がどの順番で壊れるかだけを探して、障害時の決定表、PoP、クライアント、ポリシーの公開、ID、記録、大阪への切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

通すか止めるかを決定表の 1 か所で決めることと、PoP がコントロールプレーンに聞かずに最後のバンドルで続けることは、正しかった。毎回聞く案、すべて止める案、すべて通す案は、どれも約束を破った。穴の多くは、次の 3 つの形をしていた。

- **まだ分からないことを、「ない」とみなした**（下の表の 1・2 行目）。接続の始まりには、何が送られるかが分からない。「届かない」と「拒否された」は違う。
- **記録が確かに残る前に、先へ進んだ**（3・7 行目）。
- **同じものの 2 つのコピーが、違う古さのまま使われた**（5・6・8 行目）。サーバーどうし、PoP と大阪、画面と PoP である。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| HSM が 2 台とも止まると、止めるはずのファイルが検査なしで出る（DOC-403） | HSM が 2 台とも止まる → 社員がファイルの受け渡しのサイトへつなぐ：何を送るかはまだ分からず、「本文の検査が不要」（F04）として、復号せずに通す → HSM が戻る → 社員がファイルを送る | 接続の始まりに F03 と F04 を選ぶときは、分からない条件を「当たるかもしれない」と読む（[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節、[ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md)、[ADR-0035](../decisions/0035-unknown-values-and-unknown-user-rules.md)） |
| 退職した人の端末が、拒否された後に、検査なしで直接につながる（DOC-404） | 社員が退職する → 証明書の期限が切れる → PoP が退職を知る → 更新を拒否される：クライアントは「どの PoP にも届かない」と同じに扱い、直接につなぐ | PoP は、期限の切れた証明書にも理由を返す。拒否された端末は `revoked` に入り、再登録まで出ない。無効化が保留中の社員には、更新を出し続ける（[steering-and-client.md](steering-and-client.md) の 4.3 節、[identity-and-provisioning.md](identity-and-provisioning.md) の 4.4 節、[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)） |
| 検査せずに通したことが、どこにも残らない（DOC-405） | 検査エンジンが止まる → 社員がページを開く：表のとおりに通す → エンジンが戻る → プロキシが止まる：記録は、トランザクションの終わりに書くはずだった。または、「事後検査」で通す → コピーを渡し終える前にプロキシが止まる：記録には「事後検査」と残り、誰も調べない | 通す前に、記録をローカルディスクに書く。書けなければ止める（F22）。書けないサーバーは、受け入れから外す。「事後検査」の記録と検査の依頼を、1 時間ごとに照らす（[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節、[pop-and-network.md](pop-and-network.md) の 4.3 節、[dlp.md](dlp.md) の 4.7 節、[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |
| ローカルの保管があふれると、検査せずに通した記録から消える（DOC-406） | 検査が止まり、いくつかを検査せずに通す → 専用線が切れて、ローカルにたまる → 検査したトランザクションであふれる：検査せずに通した記録も「トランザクション」なので、最初に捨てられる | 検査せずに通した記録は、種類によらず最後の段階に入れる（[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の 4.3 節、[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)） |
| 変える前の規則が戻り、退職した人が通る（DOC-407） | 管理者が規則を変えるか、社員が退職する → サーバー 1 が適用する → コントロールプレーンが止まるか、休んでいたサーバー 2 が戻る：サーバー 2 は、古いまま接続を受ける。再起動したサーバーは、番号だけが新しく、人は古いコピーに戻る。遅れている PoP へ移った端末も、古い型に戻る | コントロールプレーンが答えなければ、サーバーどうしで新しいほうに揃える。戻るサーバーは、接続を受ける前に 1 回確認する。番号は別に書かず、ローカルのバンドルと差分から読む。クライアントも連番を確認する（[pop-and-network.md](pop-and-network.md) の 4.3 節、[steering-and-client.md](steering-and-client.md) の 4.1 節、[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)、[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |
| 大阪への切り替え後、退職した人がずっと入れる。最後に公開した規則が、誰にも知られずに消える（DOC-408） | 東京が社員 B の退職を番号 1 で配る → 大阪にコピーされる前に東京を失う → 大阪が、社員 A の退職を同じ番号 1 で配る：PoP は「もう持っている」と捨てる。規則も、コピーされる前に公開したものは大阪になく、次の公開で消える | 最初の署名前に、連番を 100 万進める。PoP だけが知る無効化を大阪が受け取り、IdP の全員の同期をやり直してもらう。最初の公開前に、管理者が最後の公開を確認する（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「コピーにない数分」、[disaster-recovery.md](../runbooks/disaster-recovery.md) の対処 3・4） |
| 大阪への切り替えで記録が欠け、誰も再送を依頼しない（DOC-409） | 東京の S3 にイベントを書く → 「ここまで書いた」という位置が、大阪にコピーされる → S3 のコピーが届く前に東京を失う：大阪は、位置の後だけを再送してもらう | 件数の記録と、大阪の S3 に実際にある数をウィンドウごとに比べ、足りないウィンドウを再送する。送ったイベントも 24 時間は消さない（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「イベントの再送」、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の 4.3 節） |
| 画面は「戻した」と出し、PoP は誤った規則のままになる（DOC-410） | 1 人が公開する → 別の 1 人が誤りに気づいて戻す → ロールバックが先に、公開が後に署名される → 公開が `active` になり、PoP が適用する → ロールバックが `active` と書かれる：PoP の連番のほうが新しいので、ロールバックは届かない | 署名後、`active` と書くトランザクションで、確認した `active` のままかをもう一度比べる。違えば、公開は拒否し、ロールバックは確かめからやり直す（[data-model.md](data-model.md) の 5.1 節、[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md)） |

ページを作る間に、もう 1 つ見つけた（DOC-427）。検査せずに通し、記録をディスクに書く → 送る前に、サーバーをディスクごと失う → 毎時の照合、の順で、記録も件数も届かず、差は 0 になる。何が検査なしで通ったかも、消えたことも分からない。サーバーごとに出し終えた印を送り、失ったと分かったら、最後の印から後を欠落の記録として見せることにした（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)）。

- **追加した条件は、1 つずつ外して試した。** どれも、外すと壊れる順番があった。
- **採らなかった案**：
  - HSM が 2 台とも止まったら、リーフ証明書のない名前をすべて止める。検査の不要なページまで開かなかった。
  - 記録を書けないサーバーを、残りの数を見ずに外す。どのサーバーも書けない時にすべてが外れ、検査した通信まで止まった。
  - あふれた時に、段階を分けずに古いものから捨てる。検査せずに通した記録も消えた。
  - 「後で調べられなかった」の印を取り消せないものにする。遅れて調べ終わったものまで、調べていないことになった。
  - 切り替え後、PoP がローカルの「無効」を、番号を見ずにいつも残す。職場に戻ったと大阪が知っている社員まで、拒否し続けた。
  - 切り替え後、24 時間分のイベントをすべて再送する。欠けないが、約 10 億件になる。
  - 公開とロールバックを 1 つずつに並べる。壊れないが、途中で止まったプロセスのために、期限付きの印が必要である。
- **あわせて直した食い違い**：
  - `ops.policy_publish_enabled` を止めた間のロールバックは、[admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md) の 5 節では「できない」、10 節の P12 では「許す」だった。P12 の決定に合わせた。
  - 照合のチケットの境界が、0.01% と 0.1% に分かれていた。[runbooks/README.md](../runbooks/README.md) の 0.1% に揃えた（目標は 0.01% のまま）。
  - 事後検査の理由コードが、[dlp.md](dlp.md) と ADR-0065 の一覧で違った。一覧に揃えた。F18 と DT-DLP-002 が使うコードは一覧になかったので、追加した。
- **決めずに残したもの**：
  - 検査を省略する範囲を広げる公開は 2 人が必要だが、ロールバックは 1 人でできる。型を厳しくした後のロールバックは、範囲を広げる。同じ日に PM が決めた（DOC-412。下の「ロールバックの人数と、記録を書けない時」）。
  - F22 は、`availability_first` を選んだテナントでも止める。止まるのは、検査の部品が壊れ、同時に PoP の多くのサーバーか端末のディスクが書けない時だけだが、顧客への約束として、これでよいか。同じ日に PM が、今のままと決めた（DOC-413。同じ節）。
  - IdP の全員の同期が、無効にした人も送るか。実物の IdP で確認する。

「社員の通信を全部調べる仕組みが落ちたら、通すか止めるか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確認した。モデルに入れていないのは、イベントを送る前にサーバーをディスクごと失うこと、テナントの CA を止めている間のリーフ証明書のキャッシュ、7 日か 10 万件を超えてたまったクライアントの記録、どことも話せない PoP での退職（[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.6 節の限界）、東京へ戻す作業、24 時間を超える停止、IdP ごとの同期のしかた、時間と量である。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、テナントの CA の停止に適用した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 漏れの疑いが残る鍵で、また復号する（DOC-553） | 疑い 1 で止める → 疑い 2 が来る → 疑い 1 が晴れ、止める前の状態に戻す | 疑いを事件 1 つに 1 行で持つ。1 行でも残っていれば、鍵を使わない（[tls-interception.md](tls-interception.md) の 4.2 節） |
| 使える世代が 2 つになる（DOC-553） | 交換の途中で止める → 次の世代が `active` になる → 古い世代を、止める前の状態に戻す | 世代の進みと停止を別に持つ。止まっている世代も、次の世代が `active` になれば `retired` に進む |

「止める前の状態に戻す」と決めていたが、その状態を覚えておく欄がなかった。進みを停止で上書きしなければ、覚えておく必要もない。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：ロールバックの人数と、記録を書けない時

人の判断を待っていた 2 件を PM が案のとおりに決めた。

| 何が起きるか | 決めたこと |
| --- | --- |
| 障害時プロファイルを 2 人で厳しくした後に、1 人で戻すと、検査を省略する範囲が広がる（DOC-412） | 範囲が広がる戻しも 2 人にする。急ぐときは、規則だけを 1 人で戻せる（[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)） |
| 検査せずに通す記録を書けないと、業務を優先するテナントでも止まる（DOC-413） | 今のまま止める。契約前に説明する（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |

- **案に追加したこと**：
  - 範囲が広がるかは、押した時ではなく、`active` と書く時に決める。押した後に、ほかの 2 人が設定を厳しくすることがある。規則だけのロールバックの設定も、その時の `active` から取る。
  - 規則だけのロールバックは、前に署名した内容ではない。サポートの権限と、`ops.policy_publish_enabled` を止めた間は使えない。
- **引き受けるもの**：設定を厳しくしたことが障害の原因なら、2 人そろうまで戻せない。
- **残る制限**：段階的な適用の途中で厳しくした設定は、段階的な適用をやめると、1 人で元に戻る。まだ全員に効いていないものなので、2 人にしていない。

ロールバックの順番は使い捨てのモデルで確認した。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-25：関数が読む表と、呼べるロール

`SECURITY DEFINER` の関数を作るときの決まりを追加した（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-612）。テナントを列挙する関数 `tenant_directory()` に当てはまる。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 所有者の権限で動く関数が別の表を読む | 呼び出す側が同じ名前の一時表を作る → 関数を呼ぶ → 関数が一時表のほうを読む | 関数に `SET search_path = <スキーマ>, pg_temp` を付ける（[data-model.md](data-model.md) の 3.3 節） |
| 呼べるはずのないロールが関数を呼べる | 新しい関数を作る → `EXECUTE` は最初からすべてのロールにある → 権限のないロールが所有者の権限で行を読む | `EXECUTE` を `PUBLIC` から外し、使うロールだけに与える。作成と同じトランザクションで行う（同じ節） |

2 つの問題が起きることと、直した形では起きないことを、ローカルの PostgreSQL 17 で確認した。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 2 件を、推奨のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の PM-067、DOC-414）。

| 問い | 決めたこと |
| --- | --- |
| 利用者 1 人の原価の見込み（約 2.9 USD）が、K10 の 3 USD に近い（PM-067） | 今は、K10 も S1 の顧客の数も変えない。`pop-cost-poc` と `proxy-throughput-poc` の結果で計算し直し、超えたら PM が見直す（[capacity.md](capacity.md) の 8 節） |
| 大阪への切り替え後、IdP の全員の同期で何が届くか分からない（DOC-414） | Entra ID と Okta で試す。送らないものがあれば、IdP の名簿と比べる画面を作る（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)） |

- **案に追加したこと**：名簿から取り込むのは `user_name` と有効かどうかだけで、比べ終えたら消す。原価が 3 USD を超えたら、見直しが決まるまで次の Epic の spec を承認しない。
- **確認が残っているもの**：2 つの PoC と、実物の IdP での試験は、まだ行っていない。

文書を読んで決めた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。
