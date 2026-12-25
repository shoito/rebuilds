# Data model: Netskope

データモデルの正本。規約、置き場所、表の一覧、全体の ER 図、主な流れ、横断的な不変条件、この工程で決めたことをここに置く。領域ごとの表（列・キー・索引・CHECK・RLS・パーティション・保持・量）と ER 図は [data-model/](data-model/) に置く。

この題材のデータは、性質の違う 2 つの面にある。

- **コントロールプレーン**：Aurora PostgreSQL 18 の 1 つのクラスタ（テナント、管理者、ポリシーのバージョン、利用者とグループ、端末、カタログ、DLP の部品、ログの照合と書き出しの記録、運用の記録）。FORCE RLS と `SET LOCAL app.tenant_id`。イベントの本体は Aurora に置かず、MSK と S3 の列の形の保管と索引に置く（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- **データプレーン**：PoP のサーバーのメモリとディスクにある状態（署名したバンドル、ID の層、リーフ証明書のキャッシュ、`log-spool` のローカルの保管、現在の連番）、PoP の HSM の鍵、端末の TPM・Secure Enclave の鍵とクライアントのローカルの記録。どれもコントロールプレーンの行のコピーか、PoP の中だけで作り直せるもので、PoP はコントロールプレーンに問い合わせずにこれだけで動く（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。

方針：

- **列・制約・索引・置き場所の定義の正本は、このファイルと `data-model/` の各ファイル**である。領域の文書は振る舞いの正本で、各文書の「quality.md・runbooks・data-model への項目」の data-model の表は提案の記録として残す。この工程で名前を揃えたものは、領域の文書と ADR の側も直した（7 節）。両者が食い違ったら、ADR の値を優先し、食い違いを 10 節と [docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節に書く。
- 実装の変更（開発リポジトリの `changes/`）でマイグレーションや形を変えるときは、同じ PR でここを更新する。バンドルとイベントの形式（Protocol Buffers）の互換期間は [ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)。
- 「S1 の量」は S1（テナント 30、保護する利用者 5 万、端末 6 万、イベント 1 日 10 億件、HTTP のトランザクション 最大 7 万件/秒、PoP 2 つ・サーバー 24 台）の**初期見積もり**である（[README.md](README.md) の 2 節、[capacity.md](capacity.md) の 4〜6 節）。E16 の負荷試験で置き換える。
- 保持期間は [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) と `legal.*`（[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 4.2 節）で決める。法務の結論（L3・L8）まで、`legal.retention_max_days` は ADR-0011 の既定を上限にする（延ばせない）。
- 共通の土台（RLS、UUIDv7、outbox、冪等）は、先に [共通の前提知識](../../../../docs/primer/index.html) を読む。

2026-12-21 のデータモデル工程で作った。

## 1. ファイルの構成

| ファイル | 領域 | 表の数 |
| --- | --- | --- |
| [data-model/tenants-and-admins.md](data-model/tenants-and-admins.md) | テナント、IdP の接続、管理者と役割、break-glass、契約、事務所の IP、監査ログ、サポートの権限とその参照の記録 | 10 |
| [data-model/policy-and-bundles.md](data-model/policy-and-bundles.md) | ポリシーのバージョンと遷移、バージョンの内容の節、テナントのバンドル、共通バンドル、PoP の適用の報告、社員への通知。署名の境界の連番・署名の記録・役割のコピー | 6（境界 3） |
| [data-model/identity-and-devices.md](data-model/identity-and-devices.md) | 利用者、グループ、所属、SCIM のトークン、ID の差分、無効化の保留、端末、端末証明書と発行 CA、登録コード、端末の状態の上書き、MDM の接続 | 12 |
| [data-model/client-and-steering.md](data-model/client-and-steering.md) | クライアントの設定、事務所の目印、クライアントのリリース。端末のローカルの状態 | 3 |
| [data-model/tls-and-keys.md](data-model/tls-and-keys.md) | テナントの CA とその漏れの疑い、テナントが信じる CA、テナントの鍵、PoP の HSM でラップした鍵、鍵の台帳、HSM の記録の照合。HSM とリーフ証明書のキャッシュ | 7 |
| [data-model/saas-app-catalog.md](data-model/saas-app-catalog.md) | アプリ、属性、署名、カタログのバージョン、インスタンス、テナント制限ヘッダー、アプリの印、不一致率 | 8 |
| [data-model/url-categories-and-threats.md](data-model/url-categories-and-threats.md) | URL の分類、提供者の分類との対応表、高速経路の保留、独自の分類、脅威の例外、ハッシュの許可リスト。PoP の検査結果のキャッシュ | 6 |
| [data-model/dlp.md](data-model/dlp.md) | プロファイル、辞書、完全一致の元、指紋の組、索引のバンドル、例外、誤検知の報告、一致の文脈、事後検査 | 9 |
| [data-model/event-logs-and-siem.md](data-model/event-logs-and-siem.md) | イベントの保管の形、件数の記録、照合、欠落、保持、消去、取り込みの位置、書き出しのバッチと宛先とカーソル、アラートの規則とアラート。`log-spool` のローカルの保管 | 10 |
| [data-model/pop-and-network.md](data-model/pop-and-network.md) | PoP、サーバー、送信元 IP、IP の変更の通知、BGP の変更、送信先の禁止の範囲 | 6 |
| [data-model/delivery-and-releases.md](data-model/delivery-and-releases.md) | PoP のリリース、段階の進捗、契約のバージョン | 3 |
| [data-model/regulatory-and-legal.md](data-model/regulatory-and-legal.md) | `legal.*` のバージョンと変更、テナントの表明、捜査機関の照会、保全、取り出し | 6 |
| [data-model/security-and-operations.md](data-model/security-and-operations.md) | 運用者の JIT、漏えいのイベント、キャパシティと費用のレビュー、監視用テナント、outbox。`watch` のアカウントの記録、ログの保管の運用の記録 | 6 |

合計：Aurora の 92 表。署名の境界の記録 3、ログの保管の運用のデータセット 4（`shadow_diff_minutely`、`failure_audit_mismatches`、`breaker_events`、`spool_manifest`）と、イベントの本体、`watch` のアカウントの記録 2。ER 図は 14 個（領域ごとに 13 個、4 節の全体図 1 個）。5 節のフローの図は `sequenceDiagram` 3 個と `flowchart` 1 個。

## 2. 置き場所

| 置き場所 | 中身 | 見える範囲の分け方 | 詳細 |
| --- | --- | --- | --- |
| Aurora PostgreSQL 18（東京に writer 1・reader 1、大阪に Global Database のセカンダリ。[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)） | 3.1 節の表 | テナントの表は FORCE RLS、共通の表は全サービスが読み、持ち主だけが書く。運用の表はサービスのロールの許可リスト（3.3 節） | 各 `data-model/` |
| 署名の境界（`signing-prod` のアカウント。[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)） | バンドルの種類ごとの連番 `bundle_seq_counters`、署名の記録 `bundle_signing_records`、管理者の役割のコピー `admin_role_replicas`。署名鍵（KMS、HSM の裏付け） | `prod` のアカウントから書き換えられない。署名の記録は `log-archive` にコピーする。保存先（DB の種類）は 9 節の持ち越し | [policy-and-bundles.md](data-model/policy-and-bundles.md) の 3 節 |
| S3（東京、大阪へコピーする） | 署名したバンドルの本体（コンテンツハッシュの名前）、イベントの列の形の保管、書き出し用のバッチ（7 日）、監査ログの長期の保管（5 年）、DLP の索引の本体（テナントの鍵で暗号化）、「事後検査」のコピー（24 時間）、アプリの署名リクエストの例、法務の取り出しのファイル（30 日） | バケットと接頭辞ごとの KMS の鍵と役割。テナントの接頭辞は `tenant_id` | 各 `data-model/` |
| MSK（東京） | イベントと件数の記録（`log-spool` から） | トピックごとの IAM | [event-logs-and-siem.md](data-model/event-logs-and-siem.md) |
| ログの保管と索引（Datadog の題材の設計） | イベントの本体、シャドー評価の集計、運用の計測のデータセット | 問い合わせにいつも `tenant_id` を付ける（`log-query` の RLS の形）。サポートの役割は許可の範囲の条件を付ける | 同上 |
| AppConfig | `release.*`・`ops.*`・`legal.*`（`legal.*` のカタログと値） | `legal.*` は法務の承認（[ADR-0066](../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md)） | [regulatory-and-legal.md](data-model/regulatory-and-legal.md) |
| KMS（`prod`・`identity`・`signing-prod`） | テナントごとの KMS の鍵（テナントの鍵をラップする）、端末の発行の中間 CA、バンドルの署名鍵 | 鍵ごとに使える役割を 1 つ（[ADR-0070](../decisions/0070-key-inventory-and-rotation.md)） | [tls-and-keys.md](data-model/tls-and-keys.md) |
| PoP の HSM（各 PoP 2 台） | テナントの発行 CA の鍵（ラベルは `tenant_id` と世代）、PoP のラップ用の鍵 | 取り出せない。CA の鍵は署名だけ、ラップ用の鍵はラップ済みの鍵を開けるだけ（後者は 10 節の G2）。ラベルと `TenantContext` の照合（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)） | 同上 |
| PoP のサーバーのメモリ | バンドルから組み立てた表、ID の層、リーフ証明書の 1 段目のキャッシュ、テナントの鍵（開けた後）、マスクする前の値 | `TenantMap<T>`（[ADR-0060](../decisions/0060-tenant-context-capability-type.md)） | 各 `data-model/` の「PoP の中」 |
| PoP のサーバーのディスク（暗号化。鍵は TPM とネットワーク越しの解錠。[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） | 最後に受け取ったバンドル（現在の連番はそのヘッダーから読む）、最後の全体のコピーとその後の ID の差分、`log-spool` のローカルの保管（24 時間）、計測のローカルの保管（24 時間）、DLP の索引（テナントの鍵で暗号化）、事前に作る名前の回数 | テナントの鍵で暗号化するもの（索引、名前の回数）と、サーバーの鍵だけのもの | 同上 |
| 端末（クライアント） | 端末の鍵（TPM・Secure Enclave）、端末証明書、例外リストのコピー、PoP を通さずに通した接続の記録（7 日か 10 万件） | 端末の鍵で暗号化 | [client-and-steering.md](data-model/client-and-steering.md) |
| `watch` のアカウント | 監視の結果、ハートビート | 本体のアカウントから読めない・変えられない（[ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md)） | [security-and-operations.md](data-model/security-and-operations.md) |
| `log-archive` のアカウント | 署名の記録、監査ログのハッシュチェーンの先頭、運用者の操作、HSM の記録 | 追記だけ | 同上 |

- **持たないもの**：テナントの CA の秘密鍵の平文（HSM の外に出さない）、DLP の完全一致の元の値（テナント側でハッシュにする）、マスクする前の URL と一致した部分の文字（PoP のメモリだけ）、SCIM のトークンと登録コードの値（ハッシュだけ）、法務の照会の書類そのもの（法務の保管場所。参照だけ）。

## 3. 規約

### 3.1 表の一覧と見える範囲

DB の中のスキーマは `public` の 1 つ。表は持ち主のパッケージだけが書く（lint。[ADR-0001](../decisions/0001-platform-and-stack.md)）。

| 領域 | 表 | 見える範囲 |
| --- | --- | --- |
| テナント | `tenants` | 本人のテナント（RLS）。テナントを列挙する関数だけが全行を返す |
| 同 | `tenant_idp_connections`、`tenant_admins`、`admin_role_bindings`、`break_glass_credentials`、`tenant_contracts`、`tenant_office_ranges`、`admin_audit_log`、`support_grants`、`support_access_log` | テナント |
| ポリシー | `policy_versions`、`policy_version_transitions`、`policy_bundles`、`employee_notice_versions` | テナント |
| 同 | `pop_bundle_status` | 運用（`policy-service` が読み、テナントの行だけを管理画面に出す） |
| 同 | `shared_bundles` | 共通 |
| ID と端末 | `users`、`groups`、`group_members`、`scim_tokens`、`identity_deltas`、`deprovision_holds`、`devices`、`device_certificates`、`device_issuing_cas`、`enrollment_codes`、`device_posture_overrides`、`mdm_connections` | テナント |
| クライアント | `client_configs`、`office_markers` | テナント |
| 同 | `client_releases` | 共通 |
| TLS と鍵 | `tenant_cas`、`tenant_ca_suspicions`、`tenant_trusted_cas`、`tenant_keys`、`pop_wrapped_keys` | テナント |
| 同 | `key_inventory`、`hsm_reconciliations` | 運用 |
| カタログ | `apps`、`app_attributes`、`app_signatures`、`catalog_versions` | 共通 |
| 同 | `tenant_instances`、`tenant_restriction_settings`、`tenant_app_tags` | テナント |
| 同 | `app_miss_rate_hourly` | 運用（テナントの ID を持たない） |
| 分類と脅威 | `url_categories`、`provider_category_mappings`、`threat_fastpath_holds` | 共通 |
| 同 | `tenant_custom_categories`、`tenant_threat_exceptions`、`tenant_hash_allowlist` | テナント |
| DLP | `dlp_profiles`、`dlp_dictionaries`、`dlp_edm_sources`、`dlp_fingerprint_sets`、`dlp_index_bundles`、`dlp_exceptions`、`dlp_fp_reports`、`dlp_match_snippets`、`async_scan_jobs` | テナント |
| ログ | `log_gaps`、`retention_settings`、`log_deletions`、`export_batches`、`siem_destinations`、`siem_cursors`、`alert_rules`、`alerts` | テナント |
| 同 | `log_reconciliation` | テナント（行ごとに `tenant_id`） |
| 同 | `log_ingest_positions` | 運用 |
| PoP | `pops`、`pop_machines`、`bgp_changes`、`egress_deny_ranges` | 運用 |
| 同 | `egress_ip_pools`、`egress_ip_notices` | 運用（専用の IP と通知の行は `tenant_id` を持ち、管理画面にはそのテナントの行だけを出す） |
| 配布 | `pop_releases`、`pop_rollouts`、`contract_versions` | 運用 |
| 法務 | `legal_config_versions`、`legal_config_changes`、`legal_requests`、`legal_holds`、`legal_exports` | 運用（法務とセキュリティの役割だけ。エージェントの経路なし。[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） |
| 同 | `tenant_legal_attestations` | テナント |
| 運用 | `operator_jit_grants`、`security_incidents`、`capacity_reviews`、`cost_reviews`、`canary_tenants`、`outbox` | 運用 |

- `schema_migrations` は数に入れない。
- S2：大きなテナントの専用の組（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）でも、Aurora は分けない。S3 でログの保管をセルに分けるとき（[README.md](README.md) の 2 節）に、`export_batches`・`siem_cursors` をセルごとに持つかを見直す。

### 3.2 ID と名前

| 種類 | 型 | 作り方 | 対象 |
| --- | --- | --- | --- |
| UUIDv7 | `uuid` | PostgreSQL 18 の `uuidv7()`。PoP は Rust の UUIDv7 | ほぼすべての行の ID（`tenant_id`、`admin_id`、`user_ref`、`group_id`、`device_id`、`grant_id`、`alert_id` など）。イベントの `event_id` は PoP で作る（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)） |
| テナントの短い名前 | `text` | 管理画面で決める（小文字・数字・`-`、3〜32 文字） | `tenants.slug`。`proxy-<slug>`・`auth-<slug>`・`pac-<slug>` の名前に使う（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)）。全テナントで一意 |
| テナント内の番号 | `integer` | テナントごとに 1 から | `policy_versions.version_no`、`groups.bundle_group_index`（バンドルの組の番号。再利用しない） |
| 連番 | `bigint` | 署名の境界・`log-spool`・`identity-sync` が付ける | `bundle_seq`（バンドルの種類とテナントごと）、`id_seq`（ID の差分。テナントごと）、`spool_seq`（`machine_id` とテナントごと）、監査ログの `seq`（テナントごと） |
| コンテンツハッシュ | `bytea`（32） | SHA-256 | `bundle_id`（バンドル）、`content_hash`（ポリシーのバージョン）、監査ログの `hash`、ファイルの `sha256` |
| 鍵付きのハッシュ | `bytea`（8 か 32） | テナントの鍵の HMAC-SHA-256 | DLP の値の除外（32）、完全一致の索引（先頭 8）、ログの `hmac` の項目（先頭 8） |
| 共通のカタログの ID | `text` | カタログの担当が決める | `category_id`（`cat.<slug>`。[ADR-0040](../decisions/0040-url-category-taxonomy-and-bundle.md)）、`app_id`（`app.<slug>`）。消さず、廃止はコピー先を残す |
| PoP とサーバー | `text` | 構成の管理が決める | `pop_id`（`tokyo`・`osaka`）、`machine_id`（`<pop>-n<2 桁>` が `pop-node`、`<pop>-k<2 桁>` が `key-node`）。計測のラベル `pop`・`machine` と同じ値 |
| 外部の参照 | `text` | 相手が付ける | SCIM の `externalId`、IdP の主体、MDM の端末の ID、案件番号 |

- **`user_ref` は社員の仮の ID**（`users.user_ref`、UUIDv7）。イベント・バンドル・ID の差分・アラートは `user_ref` だけを持ち、氏名とメールアドレスは `users` にだけある（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- **管理者は `admin_id`**（`tenant_admins.admin_id`）。管理者は SCIM で取り込んだ社員で、`tenant_admins.user_ref` で `users` を指す（9 節の持ち越し）。本システムの運用者は `operator_ref`（IAM Identity Center の利用者の ID）。
- **サーバーは `machine_id`**。`pop-node` と `key-node` の両方を指す。イベントのエンベロープ（ADR-0056）と領域の文書の `node_id` は `machine_id` に揃えた（7 節の N4）。

### 3.3 見える範囲と RLS

テナントの表は、どれも `tenant_id` を持ち、主キー・外部キー・索引の先頭を `tenant_id` にする。外部キーは `tenant_id` を含む複合キーにし、別のテナントの行を参照するデータを DB が拒否する。

```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON <t>
  USING      (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

- トランザクションごとに `SET LOCAL app.tenant_id` を置く。`admin-api` は管理者のセッション（テナントの IdP の応答）から、`identity-sync` の SCIM の受け口は SCIM のトークンのハッシュから、Worker はジョブの `tenant_id` から決める。`current_setting` の `missing_ok` を使わない。
- テナントをまたぐ仕事（保持の消去、照合、バンドルの翻訳、カタログの再計算）は、`tenant_directory()`（`SECURITY DEFINER`。`tenant_id` と状態だけを返す）でテナントを列挙し、テナントごとにコンテキストを置き直す。
- **関数の作り方**：`tenant_directory()` には `SET search_path = <スキーマ>, pg_temp` を付け、`EXECUTE` を `PUBLIC` から外し、上の仕事をする Worker の役割だけに与える。付けないと、呼び出した側の一時表を関数が読むことがある。外さないと、どのロールからも呼べる。作成と同じトランザクションで行い、CI は `pg_proc` の `SECURITY DEFINER` の関数をすべて許可リストと比べる。書き方は、Slack の題材の [data-model.md](../../../slack/docs/architecture/data-model.md) の 2.3 節と同じである。
- アプリの DB ロールは表の持ち主でなく、`BYPASSRLS` を持たない。`BYPASSRLS` はマイグレーション用のロールだけ。
- **共通の表**（`apps`、`url_categories`、`shared_bundles` など）は RLS を持たず、全サービスのロールに `SELECT` を与え、書くのは持ち主（`catalog-service`、`policy-service`）だけ。
- **運用の表**はサービスのロールの許可リスト（表ごと）だけが読み書きする。テナントの ID を持つ行（`egress_ip_pools` の専用の IP、`log_reconciliation`）を管理画面に出すときは、`admin-api` が `tenant_id` で絞る関数を通す。
- **運用者は RLS を外さない。** サポートの参照は `log-query` のサポートの役割で、`support_grants` の範囲（テナント、種類、時間の範囲）が問い合わせに必ず付く（[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)）。運用者がテナントの表を直接読む経路はない。
- **`tenant_office_ranges` の重なりの禁止**は、RLS と関係なく全テナントで効く除外の制約（`EXCLUDE USING gist (cidr inet_ops WITH &&)`）で守る（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。`tenants.slug` の一意も同じく全体で効く。
- CI のスキーマの検査は、全表が 3.1 節の一覧にあること、テナントの表に FORCE RLS と方針があること、全表に区分（3.5 節）と保持（3.7 節）があることを確認する（roadmap の E13）。

### 3.4 データプレーンへのコピー

コントロールプレーンの行は、署名したバンドルとして PoP に届く。PoP は Aurora を読まない。

| バンドルの種類（`bundle_kind`） | 連番の範囲 | 出どころの表 | 署名の根拠 |
| --- | --- | --- | --- |
| `policy` | テナントごと（`bundle_seq`） | `policy_versions`（`content` の規則・設定・部品のコピー） | 管理者の再認証（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）、サポートのロールバックは本システムの 2 人 |
| `identity` | テナントごと（`id_seq`） | `users`・`groups`・`group_members`・`devices`（失効）・`device_posture_overrides` | outbox の出どころ（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |
| `dlp_index` | テナントごと | `dlp_edm_sources`・`dlp_fingerprint_sets` から作った索引 | 上げた管理者の再認証。索引のハッシュを結ぶ（DOC-096。[ADR-0049](../decisions/0049-edm-and-fingerprint-index.md)） |
| `catalog` | 全体 | `apps`・`app_signatures`・`catalog_versions` | 本システムの 2 人（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| `category_full`・`category_delta` | 全体 | `url_categories`・`provider_category_mappings` と供給 | 同上 |
| `threat_full`・`threat_delta` | 全体 | 脅威情報の供給 | 2 人。`threat_delta` の追加と延長だけは `threat-fastpath` の鍵（[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)） |
| `trust` | 全体 | 送信先のルートの一覧、失効の集合、ECH の外側の名前、互換性のための復号しない一覧、`tenant_trusted_cas` は含めない（テナントのバンドル） | 2 人 |
| `device_cas` | 全体 | `device_issuing_cas`（全テナントの中間 CA の一覧） | 2 人 |
| `egress_deny` | 全体 | `egress_deny_ranges` | 2 人 |

- 連番の正本は署名の境界の `bundle_seq_counters`（`bundle_kind` と `tenant_id` の組ごと。共通バンドルは `tenant_id` が NULL）。Aurora の `policy_bundles.bundle_seq`・`shared_bundles.bundle_seq`・`identity_deltas.id_seq` は、境界が返した値のコピーである（7 節の N5）。
- PoP は、バンドルの種類とテナントごとの現在の連番をサーバーのディスクに書き、再起動後も使う。連番が今以下のバンドルは読み込まない（ADR-0034）。ID の差分は連番の続きだけを適用し、飛んだら全体のコピーを取る（ADR-0053）。
- テナントの鍵（DLP の索引の鍵、ログの HMAC の鍵、明示型プロキシの Cookie の鍵）は、`pop_wrapped_keys` の PoP の HSM でラップした形でバンドルと一緒に届く（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)。10 節の G2）。

### 3.5 データの区分と暗号化

区分は [security.md](security.md) の 10 節。各表の「区分」の列に記号で書く。

| 区分 | 記号 | 例 | 置いてよい場所 |
| --- | --- | --- | --- |
| 鍵マテリアル | K | CA の鍵、署名鍵、端末の鍵 | HSM、KMS、TPM・Secure Enclave だけ。表には鍵のラベル・ARN・ラップした鍵だけ |
| 通信の中身 | T | 復号した本文、マスクする前の URL、一致した部分の文字 | PoP のメモリだけ。例外は「事後検査」のコピー（暗号化、24 時間）と、テナントが有効にしたマスクした一致の文脈（暗号化、30 日） |
| マスクした後のイベント | E | トランザクション、アプリの操作、警告 | PoP のディスク（暗号化）、ログの保管（日本） |
| 利用者の個人データ | P | 氏名、メールアドレス | Aurora の `users` だけ |
| テナントのシークレット | S | DLP の索引、SCIM のトークンのハッシュ、書き出しの宛先の鍵 | テナントの鍵か KMS で暗号化 |
| テナントの設定 | C | ポリシー、復号しない指定、障害時プロファイル | Aurora、署名したバンドル |
| 監査 | A | 管理操作、サポートの参照、運用者の操作、署名 | Aurora の追記だけの表と `log-archive` |
| 運用 | M | PoP とサーバーの状態、リリース、計測 | 出してよい |
| 共通 | U | カタログ、URL の分類 | 出してよい |

- P の列（`users.email`・`users.display_name`・`users.user_name`）は列の暗号にし、SCIM の参照は `external_id` と、`user_name` の HMAC の列で完全一致だけにする。
- S の列は `secret_ref`（Secrets Manager の参照）か、テナントの KMS の鍵でラップした値を持つ。値そのものを列に置かない。
- コントロールプレーンのアプリのログ・トレースに出してよいのは M・U の値と、ID・数・理由コードだけ（[ADR-0071](../decisions/0071-pop-telemetry-path-and-schema.md) の許可リスト）。

### 3.6 時刻

- 時刻は `timestamptz`（UTC で保存）。日の列（`day`、`month`、保持と消去の単位）は日本時間の暦。テナントの顧客は日本の企業で、保持の「日」と管理画面の日付を揃えるためである。
- イベントの `occurred_at` は PoP のサーバーの時計（Amazon Time Sync の NTP を専用線で引く）。コントロールプレーンの `now()` は記録の時刻で、イベントの時刻にしない。
- 期限は決める部品の時計で決める：共通バンドルの `t_canary`・`t_all` は PoP の時計（[ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)）、端末証明書の期限は `identity-sync` が書いた値、サポートの権限の期限は DB の時刻。端末の時計を使わない。
- 列名：時刻 `_at`、期限 `expires_at`、範囲 `range_from`・`range_to`、有効 `effective_from`・`effective_to`、証明書 `not_before`・`not_after`。

### 3.7 分割・保持・削除

| 表 | 分割 | 保持 |
| --- | --- | --- |
| イベント（ログの保管） | テナントと日（日本時間）で索引と S3 の接頭辞を分ける | ADR-0011 の表（トランザクション 30 日、アプリの操作と警告 90 日、DLP とマルウェア 1 年、監査 1 年。長期の保管 1 年、監査 5 年）。DT-LOG-002 で短く・長く（`legal.retention_max_days` まで）。保全が先 |
| `admin_audit_log`・`support_access_log` | 月ごと | Aurora に 13 か月、S3 に 5 年（ADR-0011 の監査） |
| `export_batches` | 日ごと | 7 日（[ADR-0057](../decisions/0057-siem-export-delivery.md)） |
| `log_reconciliation`・`log_gaps`・`log_deletions` | 月ごと | 13 か月 |
| `alerts` | 月ごと（`first_at`） | 1 年（警告のイベントの長い方に合わせる） |
| `policy_versions` | パーティション分割しない | `superseded`・`discarded` も消さない（ロールバックの先と監査）。`content` は 2 年より古い `discarded` を消す |
| `policy_bundles`・`shared_bundles` | パーティション分割しない | 行は消さない。本体（S3）は今と前の 10 個と 1 年以内のものを残す |
| `identity_deltas` | パーティション分割しない | 7 日（全体のコピーは毎時。最新のコピーより古い差分は PoP が取らない） |
| `users` | パーティション分割しない | 削除（SCIM の `DELETE`）から `legal.deleted_user_pii_days`（30 日）で P の列を消し、行は `user_ref` だけで残す（イベントの `user_ref` を解く先が消えたことを示す） |
| `device_certificates` | パーティション分割しない | `not_after` から 30 日 |
| `enrollment_codes`・`scim_tokens` | パーティション分割しない | 使った・切れた・失効から 30 日 |
| `dlp_match_snippets` | 日ごと | 30 日（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)） |
| `async_scan_jobs` | 日ごと | 行は 90 日。コピーは最長 24 時間で消し、`copy_deleted_at` を書く |
| 法務の記録 | パーティション分割しない | 案件の終わりから `legal.*` の結論まで消さない。取り出しのファイルは引き渡しから 30 日（ADR-0067） |
| 設定・状態の表 | — | 置き換え。履歴は `admin_audit_log` の前後の値 |

- **ソフトデリートを一般には使わない。** 消えたことに意味がある行は状態の列（`state`・`status` と `revoked_at`・`retired_at`）で表し、保持を過ぎた行は消す。例外は `users.deleted_at`（P の列を消すまでの猶予）である。
- 追記だけの表（`admin_audit_log`、`support_access_log`、`policy_version_transitions`、`legal_config_changes`、`bgp_changes`）は `UPDATE`・`DELETE` を権限で拒否する。分割の区切りを外すのは保持の Worker の役割だけ。
- テナントの解約（`tenants.state = closed`）の後のデータの消し方は 9 節の持ち越し（PM の判断）。

### 3.8 outbox とイベント

- `outbox` を 1 つ持つ。状態の変化と同じトランザクションで行を書き、`relay` が SNS・SQS へ流す（[ADR-0001](../decisions/0001-platform-and-stack.md)）。列は [security-and-operations.md](data-model/security-and-operations.md) の 2.6 節。
- ID の差分は outbox の行からだけ作る（`id-delta-builder`。[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)）。境界は、差分が outbox の行の範囲から作られたことを確認する。
- イベント名は `<領域>.<過去形>`（`identity.user_disabled`、`policy.version_activated`、`tenant_ca.state_changed`）。本文は ID・状態・数・理由コードだけで、P・T の値を入れない。

### 3.9 命名と型

- 表は複数形の snake_case、列は snake_case。主キーは `<単数形>_id`。
- 状態の列は `state`（ステートマシンを持つもの：バージョン、端末、テナントの CA、PoP のサーバー）か `status`（領域の文書が `status` と書いたもの：`users`、`deprovision_holds`）。値は `text` と `CHECK`（列挙型を使わない）。
- お金は `cost_reviews` の USD だけで、`numeric(12,2)`。顧客への請求は持たない（契約外）。
- バージョンの内容・バンドルの中身のようなツリーの構造のデータは `jsonb` にし、形は Protocol Buffers の定義から生成した Zod の型で検証する。

## 4. 全体の ER 図

主な表の関係だけを示す（列は各 `data-model/` の図）。バンドルの行と PoP の報告は論理参照で、PoP には外部キーがない。

```mermaid
erDiagram
    tenants ||--o{ tenant_admins : "has"
    tenants ||--o{ policy_versions : "versions"
    policy_versions ||--o{ policy_bundles : "compiled and signed as"
    policy_bundles ||--o{ pop_bundle_status : "applied on machine"
    pop_machines ||--o{ pop_bundle_status : "reports"
    tenants ||--o{ users : "provisions"
    users ||--o{ group_members : "member of"
    groups ||--o{ group_members : "has"
    users ||--o{ devices : "enrolls"
    devices ||--o{ device_certificates : "renews"
    tenants ||--o{ identity_deltas : "id_seq"
    tenants ||--o{ tenant_cas : "generations"
    tenants ||--o{ dlp_profiles : "defines"
    tenants ||--o{ siem_destinations : "exports to"
    tenants ||--o{ support_grants : "grants"
```

- `policy_versions ||--o{ policy_bundles`：1 つのバージョンは、段階・シャドー評価・全員の公開と戻しで複数のバンドルになる。バンドルは `active_version_no` のほかに段階とシャドーバージョンを指しうる。
- `pop_bundle_status`：サーバーとバンドルの種類とテナントの組ごとに今の 1 行（履歴は持たない）。ID の差分の適用も `bundle_kind = identity` の行で表す。
- イベントは Aurora の表でないので図にない。`users.user_ref`・`devices.device_id`・`policy_bundles.bundle_id`・`identity_deltas.id_seq` をイベントのエンベロープが指す（[event-logs-and-siem.md](data-model/event-logs-and-siem.md)）。

## 5. 主な流れ

どの表・置き場所のどの行が、どの順で書かれるかを示す。図の前の表が正で、図は要約である。

### 5.1 管理者の公開から PoP の適用まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | Aurora | `policy_versions`（`draft` → `compiled`。`content.objects` に部品のコピー、`content_hash` が固まる。[ADR-0036](../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）、`policy_version_transitions`、`admin_audit_log` | `policy-service`・`admin-api` |
| 2 | （テナントの IdP） | 再認証の応答（`nonce` ＝ `content_hash`） | テナントの IdP |
| 3 | 署名の境界 | `admin_role_replicas` で役割を確認し、`content` から翻訳し直して一致を確認し、`bundle_seq_counters` を 1 進め、`bundle_signing_records` を書く | `bundle-signer` |
| 4 | S3、Aurora | バンドルの本体（`bundle_id` の名前）。`active` の行が 1 のときと同じかを確認し、`policy_bundles`、`policy_versions`（`active`、前の `active` は `superseded`）、`policy_version_transitions` を 1 つのトランザクションで | `policy-service` |
| 5 | PoP のディスクとメモリ | バンドルの本体（連番はそのヘッダーにある）、組み立てた表 | `pop-agent` |
| 6 | Aurora | `pop_bundle_status`（10 秒ごと） | `pop-agent` の報告を `policy-service` が書く |

```mermaid
sequenceDiagram
    participant API as admin-api
    participant PS as policy-service
    participant DB as Aurora
    participant BS as bundle-signer
    participant S3 as S3
    participant AG as pop-agent

    API->>PS: 翻訳を依頼する（version_no）
    PS->>DB: content に部品のコピー、content_hash を書く（compiled）
    API->>PS: 公開（再認証の応答付き）
    PS->>BS: content、バンドル、応答
    BS->>BS: 役割のコピー、再翻訳、bundle_seq_counters を進める
    BS-->>PS: 署名したバンドル（bundle_seq）
    PS->>S3: バンドルの本体を bundle_id の名前で置く
    PS->>DB: active が変わっていないかを確認し、policy_bundles、policy_versions（active）
    PS-->>AG: 新しい bundle_id と bundle_seq を通知する
    AG->>S3: バンドルを取る（専用線の上の HTTPS）
    AG->>AG: 署名・テナント・形・連番を確認し、ディスクに置く
    AG-->>PS: 今の bundle_id と bundle_seq（10 秒ごと）
    PS->>DB: pop_bundle_status を書き換える
```

- **4 で書く前に、もう一度確認する。** `policy-service` は、`active` の行をロックし、1 で確認した `active` のままかを同じトランザクションで比べる。違えば書かない。公開は `base_outdated` を返し、ロールバックは 1 の確認からやり直して、新しい連番で署名し直す。PoP に通知するのは、4 をコミットした後だけである。

  > 2026-12-24 の注記：前は、署名前に 1 回だけ確認した。公開を署名する（連番 2）→ ロールバックを署名し（連番 3）、`active` と書く → PoP が連番 3 を適用する → 公開を `active` と書く、の順で、画面は「公開済み」と出し、PoP は戻した規則のままだった。逆の順なら、画面は「戻した」と出し、PoP は誤った規則のままになる（使い捨てのモデルで確認した）。
- ロールバックは、戻す先のバージョンの `content` を新しい `version_no` の行にコピーし、3〜6 をたどる（連番は前に進む。[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) の 15 行）。
- 共通バンドル（`shared_bundles`）は、2 の代わりに本システムの 2 人の承認（`approved_by`）で、`t_canary`・`t_all` をヘッダーに書いて同じ経路をたどる。

### 5.2 SCIM の変更から PoP の判定まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | Aurora | `users`・`groups`・`group_members`（同じトランザクションで `outbox`）。無効化が多ければ `deprovision_holds` | `identity-sync` |
| 2 | Aurora | `devices`（`revoked`、理由 `user_disabled`）、`outbox` | `identity-sync` |
| 3 | 署名の境界 | outbox の範囲とテナントと連番の続きを確認し、`bundle_seq_counters`（`identity`）を進め、`bundle_signing_records` | `bundle-signer` |
| 4 | S3、Aurora | 差分の本体、`identity_deltas` | `id-delta-builder` |
| 5 | PoP | ID の層、差分の本体（`id_seq` はそのヘッダーにある）。失効した端末のフローを切る | `pop-agent`、`tunnel-gw` |
| 6 | Aurora | `pop_bundle_status`（`identity`） | `policy-service` |

```mermaid
sequenceDiagram
    participant IDP as テナントの IdP
    participant IS as identity-sync
    participant DB as Aurora
    participant DB2 as id-delta-builder
    participant BS as bundle-signer
    participant AG as pop-agent

    IDP->>IS: SCIM PATCH（active=false）
    IS->>DB: users、devices（revoked）、outbox を 1 つのトランザクションで
    DB2->>DB: outbox を読む（無効化はすぐ、他は 10 秒ごと）
    DB2->>BS: 差分（outbox の範囲、id_seq の候補）
    BS->>BS: 出どころ・テナント・連番の続きを確認して署名
    BS-->>DB2: 署名した差分
    DB2->>DB: identity_deltas
    DB2-->>AG: 新しい id_seq を通知する
    AG->>AG: 連番の続きなら適用する。飛んだら全体のコピー
    AG-->>DB2: 今の id_seq（10 秒ごと）
```

### 5.3 イベントから保管と SIEM まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | PoP のメモリ | マスクする前の値（ディスクに出さない） | `inline-proxy` |
| 2 | PoP のディスク | マスクした後のイベント（`spool_seq`）、1 分ごとの件数の記録、あふれたら欠落の記録 | `log-spool`（`log-redact`） |
| 3 | MSK | イベントと件数の記録 | `log-spool` |
| 4 | ログの保管、S3、Aurora | イベント（`event_id` で重複を除く）、`log_ingest_positions` | `log-processor` |
| 5 | Aurora | `log_reconciliation`（毎時）、`log_gaps` | 照合の Worker |
| 6 | S3、Aurora | 書き出し用のバッチ、`export_batches` | `log-processor` |
| 7 | Aurora | `siem_cursors` | `siem-export` |
| 8 | Aurora | `alerts`（15 分の束ね） | `alert-engine` |

```mermaid
flowchart LR
    proxy["inline-proxy<br/>マスクする前の値（メモリ）"] --> spool["log-spool<br/>マスクしてローカルに 24 時間"]
    spool --> msk["MSK<br/>イベントと件数の記録"]
    msk --> proc["log-processor"]
    proc --> store[("ログの保管と索引<br/>S3 の列の形")]
    proc --> pos[("Aurora<br/>log_ingest_positions")]
    proc --> batch[("S3 の書き出し用のバッチ<br/>export_batches")]
    batch --> siem["siem-export<br/>siem_cursors"]
    siem --> dest["テナントの SIEM"]
    msk --> rec["照合の Worker<br/>log_reconciliation・log_gaps"]
    store --> rec
    msk --> alert["alert-engine<br/>alerts"]
```

### 5.4 テナントの CA のライフサイクル

| 状態（DT-TLS-004） | 書くもの | 書き込み元 |
| --- | --- | --- |
| `requested` | `tenant_cas`（世代 1、`method`）、`admin_audit_log` | `admin-api`（`settings_editor`、再認証） |
| `key_ready` | HSM の鍵（ラベル `tenant_id` と世代、4 台にコピーする）、`tenant_cas.hsm_key_label`、`key_inventory` | HSM の 2 人の役割、`tls-ca-service` |
| `awaiting_signature` | `tenant_cas.csr_pem`（CSR の方式だけ） | 同上 |
| `distributing` | `tenant_cas.cert_pem`・`chain_pem`。ポリシーのバージョンの設定の節に、配る組の集合 | `admin-api`、公開の手順（5.1 節） |
| `active` | `tenant_cas.state`、`approved_by` | 管理者の宣言 |
| `rotating` → `retired` | 次の世代の行（`requested` から）、古い世代の `retired`。HSM の鍵の廃棄は調査後 | 同上 |
| 漏れの疑い（状態は変えない） | `tenant_ca_suspicions`（セキュリティの 1 人で即時。晴らすのは 2 人） | セキュリティ |
| 毎日 | `hsm_reconciliations`（HSM と `pop-keyservice` の署名の数、取り出しの試行） | 照合の Worker |

```mermaid
sequenceDiagram
    participant A as テナントの管理者
    participant API as admin-api
    participant DB as Aurora
    participant SEC as セキュリティの 2 人
    participant HSM as PoP の HSM（4 台）
    participant KS as pop-keyservice

    A->>API: CA の方式を選ぶ
    API->>DB: tenant_cas（requested）
    SEC->>HSM: 鍵を作り 4 台にコピーする（取り出せない、署名だけ）
    SEC->>DB: hsm_key_label、key_ready、key_inventory
    A->>API: 証明書を配り始める（組を選ぶ）
    API->>DB: distributing、設定の節（ポリシーの公開）
    KS->>HSM: リーフ証明書の署名（ラベルの tenant_id と TenantContext を照合する）
    A->>API: 配り終えたと宣言
    API->>DB: active
    KS-->>DB: 毎日の署名数（hsm_reconciliations）
```

## 6. 横断的な不変条件

| # | 不変条件 | 守る場所 | 確認方法 |
| --- | --- | --- | --- |
| I1 | テナントの表の行は、`app.tenant_id` のテナントの行しか読めず書けない | FORCE RLS、複合の外部キー | PROP-TEN、RLS の異常系のテスト（NFR-007） |
| I2 | テナントごと・バンドルの種類ごとに、PoP が持つ `bundle_seq` は単調に増え、最後に署名したバンドルと一致する | 境界の `bundle_seq_counters`、`pop-agent` の確認 | PROP-POL-004 |
| I3 | `policy_bundles` の各行は `bundle_signing_records` の行と 1 対 1（`bundle_id`、`bundle_seq`、テナント、根拠の種類） | 境界の書き込み | 毎週の照合（[runbooks/README.md](../runbooks/README.md) の 5 節） |
| I4 | テナントごとに `active` のバージョンは高々 1 つ、進行中（`draft`・`compiled`・`shadowing`・`staged`）も高々 1 つ、`shadowing` も高々 1 つ | 部分一意索引 | DT-ADM-001 |
| I5 | `compiled` 以降のバージョンの `content_hash` は `content` の SHA-256 と一致し、変わらない | `CHECK`（`state <> 'draft'` なら NOT NULL）、トリガーで `compiled` の後の `content` の更新を拒否する | [ADR-0036](../decisions/0036-policy-version-content-snapshots-referenced-objects.md) の性質 |
| I6 | ID の差分の `id_seq` はテナントごとに抜けがない（大阪への切り替えと東京へのロールバックのたびに 1 回だけ飛び、全体のコピーから始める。ADR-0075）。PoP は続きだけを適用する | 境界、`pop-agent` | [ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md) の異常系のテスト |
| I7 | `groups.bundle_group_index` はテナントの中で一意で、組を消しても再利用しない | 一意制約、番号の採番は `max + 1` | バンドルと差分の組の番号の一致（ADR-0053） |
| I8 | 事務所の送信元の IP の範囲は、全テナントで重ならない。`tenants.slug` は全体で一意 | 除外の制約、一意制約 | DT-TEN-001 |
| I9 | 専用送信元 IP は 1 つのテナントだけに使う | `egress_ip_pools.ip` の主キーと `kind = dedicated` の `tenant_id` NOT NULL | PROP-POP-003 |
| I10 | テナントの CA の鍵のラベルの `tenant_id` は、その行の `tenant_id` と一致する。HSM の外に平文がない | `tenant_cas.hsm_key_label` の `CHECK`（接頭辞）、HSM の属性 | PROP-TLS-001、`hsm_reconciliations`（NFR-008） |
| I11 | 保管数 ＋ 破棄数 ＝ 書き込み数（`(pop, tenant, type, 時間の窓)` ごと、差 0.01% 以下） | `spool_manifest`、`log_reconciliation` | PROP-LOG-002、NFR-010 |
| I12 | イベント・書き出し・アラートに P と T の値がない | `log-redact`、`siem-export` の項目の選び | PROP-LOG-001、NFR-011 |
| I13 | 保全の範囲のイベントは、保持期間を過ぎても消さない | 消去の Worker が `legal_holds` を先に引く（DT-LOG-002 の行 1） | DT-LOG-002 |
| I14 | `tenant_owner` のロールはテナントに 2〜5 人、break-glass は 2 人まで | `admin_role_bindings` と `break_glass_credentials` の遅延制約トリガー | [ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)、[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md) |
| I15 | `admin_audit_log`・`support_access_log` はテナントごとのハッシュチェーンで、`seq` に抜けがない | 追記だけの権限、`prev_hash` | チェーンの先頭を 1 時間ごとに `watch` にコピーして比べる |
| I16 | サポートの参照は、有効な `support_grants`（範囲・期限・取り消しなし）の中だけ | `log-query` のサポートの役割の条件 | ADR-0059 の異常系のテスト |
| I17 | 失効した端末は、その証明書の `not_after` の 30 日後まで ID の差分の失効リストにある | 差分の作り方 | [ADR-0054](../decisions/0054-device-certificate-lifecycle.md) |

## 7. この工程で決めたこと（2026-12-21）

どれも Dev（テックリード）の承認を待つ草案である。名前を揃えたものは、領域の文書の data-model の表と ADR の本文も直した。

- **N1 `policy_versions` を 1 つの表にした**（policy-model-and-engine と admin-console-and-policy-lifecycle の列を合わせた）。段階のグループの集合は `staged_group_ids`、ロールバックの元は `source_version_no`。
- **N2 `devices` を 1 つの表にした**（identity-and-provisioning の表に、steering-and-client の `client_version`・`last_seen_at`・`last_pop_id`・`posture_reported_at`・`posture_mdm_checked_at` を追加した）。
- **N3 サポートの権限を `support_grants` の 1 つの表にした。** 範囲は `scopes`（`settings_read`・`event_search`・`rollback`）の集合。`event_search` のときだけ `event_types`・`range_from`・`range_to` を持つ。event-logs-alerts-and-siem の `support_access_grants` は `support_grants` と読む。参照の記録は `support_access_log`（`hash_prev` は `prev_hash`）。
- **N4 PoP のサーバーを `pop_machines` の 1 つの表にした。** pop-and-network の `pop_nodes`（DT-POP-002 の状態、送信のポートの範囲）、security の `pop_machines`（保護の状態、TPM、計測の値）、delivery の `machine_images`（A と B の区画）を合わせた。状態は 2 つの列に分けた：`serving_state`（DT-POP-002 の `serving`・`draining`・`shedding`・`withdrawn`・`down`）と `lifecycle_state`（`active`・`quarantined`・`retired`）。security の `draining` は `serving_state` の値である。ID は `machine_id`（イベントのエンベロープと `spool_manifest`・`breaker_events` の `node_id`、delivery と policy の `pop` の列も `machine_id`・`pop_id` に揃えた）。
- **N5 バンドルの連番の正本は署名の境界の `bundle_seq_counters`**（`bundle_kind`、`tenant_id`）。ポリシー・ID の差分・DLP の索引はテナントごと、共通バンドルは種類ごと。Aurora の `policy_bundles`・`shared_bundles`・`identity_deltas` の連番はコピー。infrastructure の「`log-archive` の署名の記録」は境界の `bundle_signing_records` をコピーしたもの。
- **N6 バンドルの組の番号は `groups.bundle_group_index`**。policy-model-and-engine の `tenant_group_numbers` は持たない（ADR-0053 の「同じ組の表」）。
- **N7 共通バンドルを `shared_bundles` の 1 つの表にした。** url-categories-and-threat-protection の `category_bundles`・`threat_bundles` と、カタログ・信頼リスト・端末の CA の一覧・送信先の禁止のバンドルを、`bundle_kind` の行にした。
- **N8 テナントの設定はポリシーのバージョンの内容の節にした**（[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) のとおり）。availability-and-failure-modes の `failure_profiles`・`failure_overrides`、tls-interception の `tenant_tls_bypass`、event-logs-alerts-and-siem の `redaction_rules`、クライアントの例外リストは、表でなく `content.settings` の節（`failure`・`tls_bypass`・`client_exceptions`・`redaction`）である。イベントの `redaction_rules_version` は、マスキングの節を適用した `active` のバージョンの `version_no` である。規則が参照する部品（DLP のプロファイルなど）は表で編集し、`compiled` でコピーを内容に入れる（新しい [ADR-0036](../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）。
- **N9 ID の差分の適用の報告は `pop_bundle_status`**（`bundle_kind = identity`）。identity-and-provisioning の `identity_delta_applied` は持たない。NFR-012 は監視（[ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md)）と `pop-agent` の計測で測る。
- **N10 テナントの鍵を `tenant_keys` の 1 つの表にした。** tenant-isolation の `tenant_data_keys` と dlp の `tenant_edm_keys` を `key_kind`（`data`・`edm_hmac`・`log_hmac`・`proxy_cookie`）の行にし、`pop_wrapped_keys` にも `key_kind` を追加した。
- **N11 名前の細かい統一**：ADR-0056 の欠落の記録 `log_gap` は表 `log_gaps`、break-glass の `admin_ref` は `admin_id`、PoP の `last_pop` は `last_pop_id`。
- **N12 領域の文書になかった表を追加した**：`tenants`、`tenant_idp_connections`、`tenant_admins`、`mdm_connections`（[ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md) の MDM の API の接続）、`outbox`、境界の `admin_role_replicas`（[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md) の役割のコピー）・`bundle_signing_records`。
- **N13 共通のカタログの ID は `text` の slug**（`cat.<slug>`、`app.<slug>`）。テナントの行は UUIDv7。
- **N14 端末の状態の上書きは ID の差分で配る**（[ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md)、[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)。10 節の G1）。

## 8. 段階ごとの変化

- S2：テナント 300、利用者 50 万、グループの上限は 1 テナント 1 万のまま。`group_members` が約 1,000 万行になる。`pop_bundle_status` は PoP 6・サーバー 約 100 台で約 10 万行（10 秒ごとの書き換えは、変わった行だけを書く）。大きなテナントの専用の組は、`pop_machines.dedicated_tenant_id` で表す。
- S3：ログの保管をセルに分ける。Aurora の `export_batches`・`log_reconciliation` をセルの持ち主に移すかを見直す。HSM の区画をテナントで分けるとき（ADR-0028）は `tenant_cas.hsm_partition` を追加する。

## 9. 持ち越し

| 項目 | 次に決める者・時 |
| --- | --- |
| 署名の境界の記録の保存先（DB の種類）と、大阪へのコピー方法 | infrastructure の領域（ADR の範囲 0074〜0076 は埋まっているので、範囲を広げてから起票する）。E1 の `signing-boundary` |
| `watch` のアカウントの記録の保存先 | observability の領域。E16 の前 |
| SCIM で取り込まない管理者（委託先など）を持つか。持つなら連絡先を `users` の外に置くことになり、security.md の 10 節（個人データは `users` だけ）と合わない | 持たない（2026-12-23 に PM が決定。[docs/open-decisions.md](../../../../docs/open-decisions.md) の PM-068） |
| テナントの解約後のデータの消し方（Aurora、ログ、HSM の鍵、PoP のバンドル） | PM と法務（L3）。E13 の前 |
| `alerts` の量（S1） | `traffic-profile-poc` の後 |
| `app_miss_rate_hourly` をテナントごとに持つか（法務の L3 の結論で、テナントをまたぐ集計が使えないとき） | saas-app-catalog-and-inline-casb の領域（[ADR-0047](../decisions/0047-catalog-release-shadow-and-miss-rate.md)） |

## 10. 領域の文書・ADR との食い違い

名前の揃え（7 節）は領域の文書と ADR も直した。次は ADR どうしの食い違いで、データモデルは仮の読みで形を決め、[docs/open-decisions.md](../../../../docs/open-decisions.md) の 4 節に載せた。

| # | 場所 | 食い違い | データモデルでの扱い |
| --- | --- | --- | --- |
| G1 | [ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md) と [ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md)、[steering-and-client.md](steering-and-client.md) の 4.6 節 | ADR-0053 は ID の差分の中身を「利用者の状態、グループのビット集合、失効した端末の一覧だけ」とし、ADR-0017 は MDM と食い違った端末の状態の項目を「利用者とグループの差分と同じ流れ」で配るとする | `device_posture_overrides` を ID の差分の 4 つ目の中身として配る。2026-12-23 にこの形に決め、ADR-0053 と ADR-0017 を揃えた（DOC-052） |
| G2 | [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) と [ADR-0049](../decisions/0049-edm-and-fingerprint-index.md)、[security.md](security.md) の 8 節の行 8・9 | ADR-0062 は PoP がコントロールプレーンの KMS で開けられないので PoP の HSM でラップし直すとするが、ADR-0049 の完全一致の鍵と、台帳の行 8（Cookie の鍵）・行 9（ログの HMAC の鍵）は「KMS でラップしてバンドルで配る」とする。完全一致の鍵は台帳（ADR-0070 の正本）に行がない | `tenant_keys` と `pop_wrapped_keys` に `key_kind` を持たせ、どの鍵も ADR-0062 の形で配れる形にした。決定（2026-12-23）：4 種類すべてを ADR-0062 の形で配る。鍵の扱いの検証（ADR-0062 の注記の点）が済むまで、本番の鍵を作らない。台帳に行 16・17 を足した（DOC-053） |
