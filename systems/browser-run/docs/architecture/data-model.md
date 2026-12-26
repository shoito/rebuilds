# Data model

本システムの状態の、置き場所と規約の正本。表の列の正本は [data-model/](data-model/) の 14 のファイルで、この文書は、置き場所、規約、一覧、全体の ER 図、流れ、横断的な不変条件を持つ。領域の文書の「data-model」の項目は、提案の記録として残す。列や名前が違うときは、ここが正である。値（期間、上限、大きさ）は ADR が正である。

方針は 4 つである。

1. **1 つの置き場所には、書き込み元を 1 つだけ決める。** 書き込み元でないものは、API か通知で依頼する。書き込み元が 2 つ以上ある表（監査、`outbox`、冪等キー、承認、記録）は、書ける行か列を関数と役割で分ける。
2. **VM は、どの正本にも書けない。** VM から来た値を入れる列には「申告」と書き、課金・認可・送信先の判断に使わない（[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md)）。
3. **シークレットの値は `vault-prod` の外に置かない。** ほかの表が持つのは、名前か、ハッシュか、ラップした鍵だけである（[ADR-0007](../decisions/0007-secrets-out-of-context-logs-and-recordings.md)）。
4. **消える時をすべての表と保存先に決める。** セッションが終わった後に何が残るかを、3.6 節に 1 つの表で書く。

## 1. ファイルの構成

| ファイル | 中身 | 表の数 |
| --- | --- | --- |
| [tenants-and-access.md](data-model/tenants-and-access.md) | テナント、人、役割、キー、監査 | 12 |
| [sessions-and-ledger.md](data-model/sessions-and-ledger.md) | セッションの台帳、遷移、冪等キー | 3 |
| [hosts-and-guests.md](data-model/hosts-and-guests.md) | ホスト、証明書、イメージ、世代、修正の時計、地域の番号 | 7 |
| [egress-and-policies.md](data-model/egress-and-policies.md) | 許可リスト、署名した方針、10 分の許可 | 3 |
| [agents-and-quick-actions.md](data-model/agents-and-quick-actions.md) | 接続の設定、承認、1 回だけの操作 | 4 |
| [live-view-and-handoff.md](data-model/live-view-and-handoff.md) | リンクのトークン、見る人、引き渡し | 3 |
| [secrets-vault.md](data-model/secrets-vault.md) | `vault-prod` のシークレットと署名鍵 | 7 |
| [recordings.md](data-model/recordings.md) | 記録の台帳と、S3 の内部構造 | 4 |
| [files.md](data-model/files.md) | ファイルの台帳 | 4 |
| [crawler.md](data-model/crawler.md) | ジョブ、URL、結果、ホストの列 | 8 |
| [usage-and-billing.md](data-model/usage-and-billing.md) | ハートビートの累計、使用量、締め、請求の行、同時実行数 | 10 |
| [abuse-and-legal.md](data-model/abuse-and-legal.md) | 措置、申し出、禁止リスト、照会と保全 | 11 |
| [operations.md](data-model/operations.md) | リリース、outbox、Webhook、監視 | 8 |
| [stores.md](data-model/stores.md) | 表でない保存先のすべて。VM、ホスト、中継、プロキシ、S3、キュー、鍵、接続トークン | — |

物理の表は 84。`prod` の Aurora に 76（テナント 46、運用 29、共通 1）、`vault-prod` の Aurora に 7、大阪の `watch` に 1 である。`schema_migrations` は数に入れない。

## 2. 置き場所

| 置き場所 | 中身 | 書ける者 | VM からの経路 |
| --- | --- | --- | --- |
| Aurora（`prod`。東京、大阪に二次） | 3.1 節の表のうち、`vault` と `watch` のほか | 表ごとに 1 つのサービス | なし |
| Aurora（`vault-prod`。同上） | シークレット、登録、取り出しの監査、署名鍵の台帳 | `secret-vault`、`bot-signer` の運用 | なし |
| DB（`watch`。大阪） | 監視の結果 | 監視 | なし |
| S3（`prod`） | 記録、ファイル、クロールの結果、保全のコピー | `recording-writer`、`file-service`、`job-service`、保全の仕事 | なし。中身だけが、信頼する部品を通って入る |
| S3（`egress-prod`） | 接続の行（7 日） | `egress-proxy` | なし。どの行が生まれるかは変えられる |
| Valkey | 速さの数、1 回だけの操作結果のコピーと冪等の状態 | `api`、`job-service` | なし。コピーの中身は VM が作る |
| SQS | ハートビート、通知 | `fleet-api`、`relay` | なし |
| KMS | 署名鍵、ラップ用の鍵 | 鍵ごとに 1 つの役割 | なし |
| `cdp-gateway` のメモリ | 操作権の現在の値、操作の行の送り待ち、シークレットの指紋 | `cdp-gateway` | CDP の応答だけ。信頼しない入力として読む |
| ホスト内 | VM の一覧、始まりの時計、閉じた記録、操作権の番号 | `host-agent` | なし（段 3 では書ける） |
| VM の中 | ブラウザの状態、ダウンロードの途中 | VM の中のすべて | ある |

- **持たないもの**：シークレットの平文、API キーと接続トークンとリンクの値（ハッシュだけか、何も持たない）、画面の画像の流れ、人の入力の中身、CDP と MCP の本文、URL のクエリ文字列（例外は、クロールの URL と、テナントが入れた始まりの URL）、ゲストと Chromium のログ。
- 細かい保存先の一覧は [stores.md](data-model/stores.md) にある。

## 3. 規約

### 3.1 一覧

「書き込み元」のほかには、`INSERT`・`UPDATE`・`DELETE` の権限を与えない。「見える範囲」は、`テナント` が RLS、`運用` がサービスのロールの許可リスト、`共通` が全サービスの読み取りである。

| 表 | 書き込み元 | 見える範囲 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- |
| `tenants` | `api` | テナント | 行は消さない。`closed` で名前を空にする | 500 行 |
| `tenant_keys` | `api` | テナント | テナントの消去まで。`retired` は参照が 0 になったら消す | 500〜1,000 行 |
| `users` | `api` | 運用 | 最後の `members` が消えてから 30 日 | 約 5,000 行 |
| `members` | `api` | テナント | 外した行は 1 年 | 約 5,000 行。1 テナント 500 まで |
| `invitations` | `api` | テナント | 使った・切れた時から 30 日 | 数百行 |
| `console_sessions` | `api` | 運用 | 終わりから 30 日 | 約 1 万行 |
| `api_keys` | `api` | テナント | 失効・期限から 1 年 | 約 5,000 行。1 テナント 100 まで |
| `api_key_slots` | `session-service` | テナント | `api_keys` と同じ | `api_keys` と同じ |
| `mcp_grants` | `api` | テナント | 取り消しから 1 年 | 約 2,000 行 |
| `support_grants` | `api` | テナント | 終わりから 1 年 | 数十行 |
| `audit_events` | 許す部品（`api`、`session-service`、`file-service`）。どれも `append_audit()` だけを使う | テナント | 1 年（`legal.audit_retention_days`）。月で分ける | 1 日 約 5 万行（仮定） |
| `platform_audit_events` | `api` の運用者の口 | 運用 | 1 年。月で分ける | 1 日 数百行 |
| `sessions` | `session-service` | テナント | 閉じてから 90 日（[ADR-0025](../decisions/0025-one-session-ledger-for-all-kinds.md)）。日で分ける | 1 日 約 149 万行（セッション 60 万、1 回だけの操作 86 万、クロール 2 万から）。90 日で約 1.3 億行 |
| `session_events` | `session-service` | テナント | `sessions` と同じ区画で消す | 1 日 約 600 万行（1 件に 4 行と仮定） |
| `idempotency_keys` | `session-service`、`job-service`、`file-service`（自分の `endpoint` の行だけ） | テナント | 24 時間。日で分ける | 1 日 約 60 万行 |
| `hosts` | `session-service` | 運用 | `gone` から 1 年 | 動いている 15 行。7 日で入れ替えるので、年に約 800 行 |
| `host_certs` | `session-service` | 運用 | 期限から 30 日 | 1 日 30 行（12 時間ごとの更新） |
| `host_events` | `session-service` | 運用 | `hosts` と同じ | 年に数千行 |
| `host_images` | `session-service`（承認は CI の後の人） | 運用 | 消さない | 年に約 60 行 |
| `guest_generations` | `session-service` | 運用 | 消さない | 年に約 50 行 |
| `patch_clocks` | `session-service`（案は監視用ツール、決めるのは当番） | 運用 | 消さない | 年に約 50 行 |
| `region_authority` | 人の操作（`session-service` の専用エンドポイント、2 人） | 運用 | 消さない | 1 行 |
| `host_lists` | `api` | テナント | テナントの消去まで | 約 3,000 行 |
| `session_policies` | `session-service` | テナント | `sessions` と同じ区画で消す（90 日） | 1 日 約 149 万行。1 行は最大 32 KiB、ふつう 1 KB |
| `egress_grants` | `api` | テナント | 90 日 | 1 日 数百行（既定は `deny`） |
| `access_profiles` | `api` | テナント | テナントの消去まで | 約 2,000 行。1 テナント 100 まで |
| `approvals` | `approval_transition()` だけ。作る・取り消すのは `session-service` と `file-service`、決めるのは `api` | テナント | 90 日。`agent_reason` は 7 日 | 1 日 数千行（仮定） |
| `quick_actions` | `job-service` | テナント | 30 日。日で分ける | 1 日 約 86 万行。30 日で約 2,600 万行 |
| `extraction_calls` | `job-service` | テナント | 30 日。`quick_actions` と同じ区画で消す | 1 日 数万行（仮定） |
| `live_tickets` | `api`（`live-view` は内部エンドポイントで依頼する） | テナント | 90 日 | 1 日 数千行（仮定） |
| `viewer_sessions` | `api` | テナント | 90 日 | `live_tickets` と同じ |
| `handoffs` | `session-service`（`cdp-gateway` の通知から） | テナント | 90 日。`request_text` は 7 日 | 1 日 数千行（仮定） |
| `secrets` | `secret-vault` | vault | `deleted` から 1 年（名前の行だけ） | 約 5,000 行。1 テナント 500 まで |
| `secret_values` | `secret-vault` | vault | 入れ替え・消去ですぐ消す | `secrets` と同じ |
| `session_registrations` | `secret-vault`（`session-service` の資格情報の依頼だけ） | vault | 閉じてから 30 日 | シークレットを宣言したセッションの数。1 日 約 6 万行（1 割と仮定） |
| `secret_releases` | `secret-vault` | vault | 1 年 | 1 日 約 10 万行（仮定） |
| `totp_uses` | `secret-vault` | vault | 1 日 | 数千行 |
| `vault_audit_events` | `secret-vault` | vault | 1 年 | 1 日 数百行 |
| `bot_keys` | `bot-signer` の運用（人の承認） | vault | `retired_at` から 1 年 | 年に約 8 行 |
| `recordings` | `recording-writer`（始めと仕上げ）と消去の仕事（`erasing` から後） | テナント | 操作 90 日（30〜365）、画面 30 日（1〜30）で中身を消す。行は消した証として 1 年 | 1 日 約 161 万行（操作 149 万、画面 12 万。画面はセッションの 2 割と仮定） |
| `recording_chunks` | `recording-writer` | テナント | 仕上げの後に消す。残りは 24 時間 | 毎秒 約 44 行（436 の同時 ÷ 10 秒）。残っているのは数万行 |
| `recording_settings` | `api` | テナント | テナントの消去まで | 約 1,000 行 |
| `replay_tickets` | `api` | テナント | 90 日 | 1 日 数百行（仮定） |
| `files` | `file-service` | テナント | 中身は既定 24 時間（1 時間〜7 日）。`blocked`・`unscannable` は 24 時間。行は 90 日 | 1 日 約 2 万行（仮定）。中身は約 100〜200 GB |
| `session_files` | `file-service` | テナント | 90 日 | 1 日 約 2 万行（仮定） |
| `file_deliveries` | `file-service` | テナント | 1 年 | 1 日 約 1 万行（仮定） |
| `file_settings` | `api` | テナント | テナントの消去まで | 500 行 |
| `crawl_jobs` | `job-service` | テナント | 90 日 | 1 日 約 1 万行（1 ジョブ 100 ページと仮定） |
| `crawl_job_hosts` | `job-service` | テナント | `crawl_urls` と同じ区画で消す | 1 日 約 3 万行（仮定） |
| `crawl_urls` | `job-service` | テナント | ジョブを作った日から 22 日。作った日で分ける | 1 日 約 300 万行（読む 100 万と、読まない 200 万。仮定）。22 日で約 6,600 万行 |
| `crawl_results` | `job-service` | テナント | 中身はジョブの終わりから 14 日。行は `crawl_urls` と同じ区画 | 1 日 100 万行。中身は 60 GB/日、14 日で 840 GB |
| `crawl_host_lanes` | `job-service` | 運用 | 使わなくなって 90 日 | 約 10 万行（仮定）。1 ページに 2 回の更新 |
| `crawl_host_turns` | `job-service` | テナント | 使わなくなって 7 日 | 数万行 |
| `robots_cache` | `job-service`（取るのは DB の権限のない `robots-fetcher`） | 運用 | 期限から 7 日 | 約 15 万行（仮定） |
| `site_verifications` | `job-service` | テナント | 外してから 90 日 | 約 1,000 行 |
| `usage_meters` | `usage-service` | テナント | 閉じて 7 日 | 毎秒 約 125 行の更新。残るのは約 1,000 万行 |
| `usage_records` | `usage-service` | テナント | 13 か月。月で分ける | 1 日 約 149 万行。13 か月で約 5.9 億行 |
| `usage_periods` | `usage-service` | テナント | `legal.usage_retention_months`。未設定なら消さない（L11） | 1 日 500 行 |
| `usage_reconciliations` | `usage-service` | 運用 | 13 か月 | 1 日 約 20 行 |
| `invoice_lines` | `usage-service` | テナント | `legal.usage_retention_months`。未設定なら消さない（L11） | 月に約 1,500 行 |
| `price_book` | `usage-service`（2 人の承認後） | 共通 | 消さない | 数十行 |
| `tenant_contracts` | `api` の運用者の口 | テナント | `legal.usage_retention_months`。未設定なら消さない | 約 1,000 行 |
| `tenant_slots` | `session-service` | テナント | テナントの消去まで | 1,500 行。最大で毎秒 約 144 回の更新 |
| `tenant_limits` | `api` の運用者の口 | テナント | 期限から 1 年 | 約 100 行 |
| `spend_limits` | `api`。`notified_level` だけ `usage-service` | テナント | テナントの消去まで | 約 500 行 |
| `tenant_restrictions` | 措置のエンドポイント。R1 だけは信号の集計の仕事 | 運用 | 終わりから 1 年 | 年に数百行（仮定） |
| `restriction_appeals` | 措置の口 | 運用 | `tenant_restrictions` と同じ | 年に数十行 |
| `tenant_destination_hourly` | 信号の集計の仕事 | 運用 | 30 日。日で分ける（扱いは L6） | 1 日 約 120 万行（1 テナント 100 ホストと仮定） |
| `site_requests` | 窓口の口 | 運用 | 終わりから 1 年。`contact_ciphertext` は、答えてから 90 日、遅くとも受け付けから 1 年（案）で消す（[ADR-0083](../decisions/0083-row-retention-where-undecided.md)。L5 の確認待ち） | 年に数百行（仮定） |
| `global_denylist` | 窓口のエンドポイント（入れるのは 1 人、外すのは 2 人） | 運用 | 外してから 1 年 | 数百行 |
| `legal_cases` | 法務の口 | 運用 | 法務の結論まで消さない（L9） | 年に数件 |
| `legal_holds` | 法務用エンドポイント。仮フラグは Ops とセキュリティの 2 人 | 運用 | 法務の結論まで消さない | 年に数十件 |
| `legal_hold_items` | 保全の仕事 | 運用 | `legal_holds` と同じ | 案件しだい |
| `legal_exports` | 法務用エンドポイント（2 人） | 運用 | ファイルは引き渡しから 30 日。行は消さない | 年に数件 |
| `legal_config_versions` | 法務の口 | 運用 | 消さない | 年に数十行 |
| `legal_config_changes` | 法務の口 | 運用 | 消さない | 年に数十行 |
| `rollouts` | デプロイの仕組み（CI の役割） | 運用 | 1 年 | 年に約 500 行 |
| `rollout_decisions` | デプロイの仕組み | 運用 | 1 年 | 年に約 3,000 行 |
| `rule_changes` | デプロイの仕組み | 運用 | 消さない | 年に約 200 行 |
| `ops_flag_events` | `api` の運用者の口 | 運用 | 1 年 | 年に数百行 |
| `outbox` | 状態を変える部品（各サービス）。送るのは `relay` | 運用 | 送ってから 7 日。日で分ける | 1 日 約 500 万行（仮定） |
| `webhook_endpoints` | `api` | テナント | 外してから 90 日 | 約 500 行 |
| `webhook_deliveries` | Webhook の送り手 | テナント | 31 日。日で分ける（引き継ぎ元と同じ） | 1 日 約 10 万行（仮定） |
| `probe_runs` | 監視（`watch`） | watch | 1 年 | 1 日 約 1,700 行（5 分ごと × 6 段） |

- 「仮定」と書いた量は、ほかの文書に値がなく、この文書で置いた見込みである。実測で直す。
- 消去と保持期間のジョブは、書き込み元のサービスの中で動く。区画を外すのは、マイグレーション用ロールの、決まった関数だけである。

### 3.2 ID と名前

| 種類 | 型 | 対象 |
| --- | --- | --- |
| UUIDv7 | `uuid` | ほとんどの行。列名は `<もの>_id` にし、`id` とだけ書かない |
| 外部に公開する ID | `ses_`・`job_`・`file:` などの接頭辞 ＋ ID | API と画面。資格情報ではない |
| 乱数 | 256 ビット | リンクと再生のトークン、Cookie。DB にはハッシュだけを置く |
| 連番 | `integer`・`bigint` | `policy_seq`（セッションごと）、`record_seq`（記録ごと）、監査の `seq`（テナントごと）、`region_epoch`、`connect_epoch`、`control_epoch`、`lease_epoch` |
| コンテンツハッシュ | `bytea`（32） | `sha256`、`image_digest`、`target_hash`、監査の `hash` |

- **番号は 4 種類ある。** 混ぜないよう、`epoch` とだけ書かない。`region_epoch` は主の地域、`connect_epoch` は接続トークン、`control_epoch` は操作権、`lease_epoch` はクロールのホストの列の番号である。どれも増えるだけで、小さい番号を持つ者の書き込みと命令を拒否する。
- 状態の列は `status`。種類は `kind`。時刻は `_at`。期限は `expires_at`。
- 状態の値は `text` と `CHECK` で持つ。DB の列挙型を使わない。

### 3.3 テナントと RLS

テナントの表は、`tenant_id` を主キー・外部キー・索引の先頭に置く。

```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON <t>
  USING      (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

- トランザクションごとに `SET LOCAL app.tenant_id` を置く。1 つのリクエストの間に、テナントを替えない。
- アプリの役割は、表の持ち主でなく、`BYPASSRLS` を持たない。
- テナントの値は、認証した主体から決める。リクエスト本文、VM、ホストの申告から決めない。
- **テナントをまたぐ関数は、次の 6 つだけ**である（`SECURITY DEFINER`。返す列を固定する）。

| 関数 | 返すもの | 使う者 |
| --- | --- | --- |
| `tenant_directory()` | `tenant_id`、`status` | 締め、消去などの仕事 |
| `resolve_api_key(key_id)` | `tenant_id`、`secret_hash`、期限、失効 | `api` の認証 |
| `resolve_ticket(ticket_hash)` | `tenant_id`、`ticket_id` | リンクと再生の引き換え |
| `resolve_invitation(token_hash)` | `tenant_id`、`invitation_id` | 招待の受け入れ（2026-12-26 に追加） |
| `sessions_on_host(host_id)` | `tenant_id`、`session_id`、`status` | `fleet-api`、ホストの喪失 |
| `next_tenant_for_host(host)` | `tenant_id` | クロールの順番を選ぶ役 |

- **6 つの関数の持ち主は、専用ロール `tenant_resolver`（ログインなし）にする**。関数が読む表（`tenants`、`api_keys`、`live_tickets`、`replay_tickets`、`invitations`、`sessions`、`crawl_host_turns`）だけに、`TO tenant_resolver USING (true)` の方針と、使う列だけの GRANT を持つ。`BYPASSRLS` はない。前は、持ち主を決めていなかった。表の持ち主のままだと、`FORCE` のために、関数の中でも RLS が効く。テナントを決める前で設定がないから、エラーになる（ローカルの PostgreSQL 17 で確認した）。そのままなら、API キーの照合も、ホストの喪失の後始末もできない。形は、Slack の題材の [data-model.md](../../../slack/docs/architecture/data-model.md) の 2.3 節と同じである。
- CI は、上の関数を、`app.tenant_id` のない接続から 1 つずつ呼び、決めた列の行が返ることを確認する。持ち主が `tenant_resolver` で、`BYPASSRLS` を持たず、どの表の持ち主でもないことも見る。
- **関数の作り方**：上の関数には `SET search_path = <スキーマ>, pg_temp` を付け、`EXECUTE` を `PUBLIC` から外し、表の「使う者」の役割だけに与える。付けないと、呼び出した側の一時表を関数が読むことがある。外さないと、どのロールからも呼べる。作成と同じトランザクションで行い、CI は `pg_proc` の `SECURITY DEFINER` の関数をすべてこの節の一覧と比べる。書き方は、Slack の題材の [data-model.md](../../../slack/docs/architecture/data-model.md) の 2.3 節と同じである。

- 運用の表は、役割の許可リストで守る。RLS の外に置いてよい表の一覧は [tenancy-and-access.md](tenancy-and-access.md) の 6 節で、増やすにはセキュリティの承認が必要である。
- `hosts` などのホストの表は、テナントの列を持たない。ホストからテナントへは、`sessions` を通してだけたどれる。
- `vault-prod` も同じ RLS にする。加えて、`secret-vault` は、登録（`session_registrations`）のテナントと、依頼されたシークレットのテナントが同じことを確認する。

### 3.4 データの区分

| 記号 | 区分 | 置いてよい場所 | 作り手のエージェント |
| --- | --- | --- | --- |
| K | 鍵マテリアル | KMS。表には、ラップした鍵と ARN だけ | 読めない |
| S | テナントのシークレットと、そのヘッダー・トークン | `vault-prod`。`prod` ではハッシュか暗号文 | 読めない |
| T | ページの中身、URL、記録の中身、ファイル | S3（記録・ファイルごとの鍵）、`crawl_*` | 読めない |
| P | 個人データ（氏名、メール、申し出た人の連絡先） | 列の暗号 | 読めない |
| B | 使用量と請求 | Aurora | 合計だけ |
| C | テナントの設定、本システムの設定 | Aurora | 形だけ |
| A | 監査と証 | Aurora の追記だけの表と、別のアカウントへのコピー | 読めない |
| M | 運用の状態 | Aurora | マスクした後の指標だけ |

読めるかどうかの正本は [ADR-0013](../decisions/0013-agent-boundaries.md) である。

### 3.5 時刻、時間、お金

- 時刻は `timestamptz`（UTC）。使用量とクロールの「日」は、日本時間の `date` で持つ。
- **どの時計かを決める。** 使用量はホストの単調時計。台帳と期限の判定は DB の時計。操作の行は `cdp-gateway` の時計。画面の記録の順は `recording-writer` の時計。VM の時計は、どこにも使わない。
- 期限のあるもの（許可、措置、リンク、承認）は、読むときに `expires_at` で判定する。状態を直すジョブが遅れても、期限の後は効かない。
- 時間の長さは整数のミリ秒（`_ms`）。小数を使わない。
- お金は `numeric` と `currency` の組。浮動小数を使わない。単価と金額は小数 6 桁。通貨は円（`JPY`。P24）。

### 3.6 保持と、セッションが終わった後に残るもの

| もの | 終わった時 | その後に残るもの | 消える時 |
| --- | --- | --- | --- |
| VM、メモリ、ディスク、Cookie、ページの状態 | 10 秒以内に壊す（p99） | 残らない | すぐ |
| VM のディスクの鍵 | `host-agent` のメモリから消す | 残らない。だから、消し残したチャンクも読めない | すぐ |
| 接続トークン、方針、10 分の許可 | `closing` で無効になる | 行だけ。効かない | 90 日 |
| ライブビューのリンクと Cookie | 期限が切れる | ハッシュの行 | 90 日 |
| シークレットの登録 | 閉じる。通知が届かなくても、寿命の終わりで切れる | 名前の番号と送信先の行 | 30 日 |
| 中継のメモリのシークレットの指紋 | 記録の仕上げの後に消す | 残らない | 仕上げの時 |
| 台帳の行、遷移の行 | `closed` | 時刻、理由、ホスト | 90 日 |
| 操作の記録 | 仕上げる | 命令の名前と型と長さ。値はない | 90 日（30〜365） |
| 画面の記録（有効にした時だけ） | 仕上げる | マスクした後の画面 | 30 日（1〜30） |
| ファイル | 渡せる状態のまま残る | 中身と名前 | 既定 24 時間（1 時間〜7 日） |
| クロールの結果 | ジョブの終わりまで残る | 中身 | ジョブの終わりから 14 日 |
| 1 回だけの操作の結果 | 返して捨てる | 残らない。コピーを有効にした時だけ、最長 1 時間 | 返した時 |
| 接続の行 | `recording-writer` が操作の記録に入れる | 元の行 | 7 日 |
| 使用量の行 | 60 秒後に作る | 時間、理由、課金の可否 | 13 か月 |
| 監査の行 | — | 力を増やした操作、拒否した操作 | 1 年 |

- 消すのは、S3 の期限の規則ではなく、消去の仕事である。規則は取りこぼしの受けとして、最長の保持 ＋ 7 日に置く。
- 記録・ファイル・結果は、1 つずつの鍵で暗号化する。消すときは、ラップした鍵を先に消し、次に東京、最後に大阪の中身をすべてのバージョンで消す。
- **消す前に `legal_holds` を読む。** 仮フラグも見る。当たれば、別の場所へコピーしてから消す。
- 期間の決まっていなかった行の値は [ADR-0083](../decisions/0083-row-retention-where-undecided.md)、分け方は [ADR-0028](../decisions/0028-session-keyed-partitions-and-durable-idempotency.md) にある。

### 3.7 区画、outbox、マイグレーション

- 分ける表：`sessions`・`session_events`・`session_policies`（`session_id` の日）、`quick_actions`・`extraction_calls`（`action_id` の日）、`crawl_urls`・`crawl_results`・`crawl_job_hosts`（`job_id` の日）、`idempotency_keys`・`outbox`・`tenant_destination_hourly`・`webhook_deliveries`（日）、`audit_events`・`platform_audit_events`・`usage_records`（月）。
- 区画は 7 日先まで作っておく。作れていなければ通知する。
- 状態の変化を外へ伝えるときは、同じトランザクションで `outbox` に書く。受け手は `outbox_id` で重複を捨てる。
- **緩める列の追加**（許可を増やす、保持を延ばす）は、コードと同じく緩める変更として扱う（[ADR-0102](../decisions/0102-semantic-diff-for-loosening-changes.md)）。

## 4. 全体の ER 図

線だけを示す。列は各ファイルにある。

テナントとセッション：

```mermaid
erDiagram
    tenants ||--o{ members : "has"
    tenants ||--o{ api_keys : "owns"
    tenants ||--o{ access_profiles : "configures"
    host_lists ||--o{ access_profiles : "used by"
    tenants ||--o{ tenant_slots : "limited by"
    tenants ||--o{ sessions : "opens"
    api_keys ||--o{ sessions : "creates"
    access_profiles ||--o{ sessions : "shapes"
    hosts ||--o{ sessions : "runs"
    sessions ||--o{ session_policies : "bounded by"
    sessions ||--o{ approvals : "asks"
    approvals ||--o| egress_grants : "widens"
    sessions ||--o{ handoffs : "handed over"
    sessions ||--o{ live_tickets : "viewed by"
```

セッションが残すもの：

```mermaid
erDiagram
    sessions ||--o{ session_events : "explains"
    sessions ||--o| usage_meters : "beats"
    usage_meters ||--o| usage_records : "closed into"
    usage_records }o--|| usage_periods : "summed in"
    usage_periods ||--o{ invoice_lines : "exported as"
    sessions ||--o{ recordings : "recorded as"
    recordings ||--o{ recording_chunks : "built from"
    sessions ||--o{ session_files : "attaches"
    files ||--o{ session_files : "attached as"
    sessions ||--o| quick_actions : "ran"
    crawl_jobs ||--o{ sessions : "borrows"
    crawl_jobs ||--o{ crawl_urls : "queues"
    crawl_urls ||--o| crawl_results : "fetched as"
```

テナントの外と、保管庫（`vault-prod` の線は、DB をまたぐので外部キーではない）：

```mermaid
erDiagram
    guest_generations ||--o{ host_images : "embedded in"
    host_images ||--o{ hosts : "boots"
    hosts ||--o{ host_certs : "issued"
    crawl_host_lanes ||--o{ crawl_host_turns : "shared by"
    robots_cache ||--o{ crawl_host_lanes : "sets interval"
    site_requests ||--o{ global_denylist : "leads to"
    legal_cases ||--o{ legal_holds : "preserves"
    legal_holds ||--o{ legal_hold_items : "keeps"
    session_registrations ||--o{ secret_releases : "allows"
    secrets ||--o{ secret_releases : "released as"
    secrets ||--o| secret_values : "current value"
```

## 5. 主な流れ

### 5.1 作ってから閉じるまで

```mermaid
sequenceDiagram
    participant C as "client"
    participant S as "session-service"
    participant D as "Aurora prod"
    participant V as "secret-vault"
    participant H as "host-agent"
    participant U as "usage-service"
    C->>S: "作る（冪等キー付き）"
    S->>D: "テナントのロック（共有）を取り、失効と措置を読み直す"
    S->>D: "idempotency_keys, api_key_slots, tenant_slots, sessions, hosts.ready_net"
    S->>V: "使ってよいシークレットと送信先を登録"
    V-->>S: "session_registrations を書いた"
    S->>D: "session_policies（署名付き）, secret_registered_at"
    S->>H: "Assign（方針、region_epoch）"
    H-->>S: "動いた"
    S->>D: "sessions を active に"
    loop "10 秒ごと"
        H->>U: "ハートビート（fleet-api とキューを通る）"
        U->>D: "usage_meters.elapsed_ms = GREATEST"
    end
    H->>S: "閉じた（理由）"
    S->>D: "closing_at と close_reason を 1 回だけ書く"
    H-->>S: "VM を壊した"
    S->>D: "closed, 枠を返す, outbox"
    U->>D: "60 秒後に usage_records（台帳の時間で上から切る）"
```

- 冪等キー、枠、台帳の行は 1 つのトランザクションである。途中で落ちても、枠だけが減ることはない。
- `closed` と、枠を返すことも 1 つのトランザクションである。
- 中継と VM は、この図の DB のどれにも書かない。
- **止める側との順は、テナントの助言ロックで決める。** 台帳の行を作るトランザクションと、最初の方針を書くトランザクションは、始めにロックを共有で取り、その次の文で、キーか MCP の許可の失効、許した人の役割、テナントの状態、大阪へ移った後の確認、措置、許可リストを読み直す。失効、メンバーの変更、措置（R1〜R5）、解約、一覧を狭めることは、同じロックを排他で取って書き、**コミット後に**、走っているセッションを集める。だから、作る途中のセッションは、止める側に見つかるか、自分で拒否するかのどちらかになる。

> 2026-12-24 の注記：最後の項目を追加した。前は、`api` が 30 秒のコピーで確認した後、誰も読み直さなかった。作るリクエストを受け付ける → キーを失効する → そのキーのセッションを閉じ終える → 作るリクエストが書き込む、の順で、漏れたキーのブラウザが 1 つ残り、寿命まで動いた。ロックだけでも、読み直すだけでも、残る順番があった（使い捨てのモデルで確認した）。

### 5.2 シークレットを 1 回使う

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | `approvals` | 承認が必要なら `pending`、人が決めて `approved` | `session-service`、`api` |
| 2 | `cdp-gateway` のメモリ | 欄のオリジンと種類を確認する（DT-SEC-001） | `cdp-gateway` |
| 3 | `vault-prod` の `secret_releases` | 値を出す前の監査。`approval_id` の一意制約で 1 回だけにする | `secret-vault` |
| 4 | `cdp-gateway` のメモリ | 指紋を作り、コピーを `recording-writer` に渡してから差し込む。値は差し込んだら消す | `cdp-gateway` |
| 5 | 操作の記録 | 「シークレット `名前` を入れた」。値も長さもない | `cdp-gateway` → `recording-writer` |
| 6 | `approvals.used_at`、`audit_events` | 後からのコピー | `api` |

- 3 と 6 の間で落ちても、正は 3 である。コピーは `copied_seq` の続きから追いつく。
- 3 の後で差し込みに失敗すると、「出した」の行だけが残る。多めに残る側に倒す（[ADR-0082](../decisions/0082-audit-before-granting.md)）。

### 5.3 クロールの 1 ページ

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | `crawl_host_turns` | 次のテナントを選ぶ | `job-service` |
| 2 | `crawl_host_lanes` | 1 つの `UPDATE` でリースを取る。間隔、日の上限、止めている時刻を同時に確認する | 同上 |
| 3 | `crawl_urls` | `fetching` と `lease_epoch` | 同上 |
| 4 | S3、`crawl_results` | 返ってきた中身（VM の申告） | 同上 |
| 5 | `crawl_urls` | 見つかったリンクを、DT-CRL-003 を通して入れる | 同上 |
| 6 | `crawl_host_lanes` | リースを返し、次に行ってよい時刻を書く | 同上 |

- 書くたびに `lease_epoch` を比べる。期限の切れたリースの結果は捨てる。
- 2 の行は全テナントで共有する。テナントが増えても、相手のサイトへの速さは増えない。

## 6. 横断的な不変条件

| # | 不変条件 | 守る場所 | 確認方法 |
| --- | --- | --- | --- |
| I1 | VM・`guest-agent`・中継は、Aurora、S3、SQS、保管庫に書けない | ネットワークの規則、役割に権限がないこと | 攻撃テスト（`breakout-suite`）、役割の検査 |
| I2 | `sessions.status` を変えるのは `transition()` だけ | DB ロールの列の権限、lint | DT-SES-001 のすべての組 |
| I3 | `close_reason` と `closing_at` は 1 回だけ書く | トリガー | 性質：順を混ぜたイベント |
| I4 | 1 つの VM は 1 つのセッションにだけ割り当てる | `host-agent` の `vm_table`（ポートを開く前に書く）、`Assign` の冪等キー | 5 分ごとの照合 |
| I5 | `tenant_slots.used` は、閉じていない `sessions` の数と同じ | 同じトランザクション | 5 分ごとの照合 |
| I6 | 方針は、後の番号ほど狭い | `session-service`、`egress-proxy`（観測した最大の番号） | 性質：任意の差分 |
| I7 | 10 分を超える例外の許可はない。拒否と全体の禁止は越えない | `egress_grants` の `CHECK`、`egress-proxy` | 性質、DT-EGR-001 |
| I8 | 1 つの承認で、シークレット・ファイルを 2 回渡さない | `secret_releases.approval_id` と `file_deliveries.approval_id` の一意 | 競わせる試験 |
| I9 | 承認を決めたのは、サインインした人である | `approvals` の `CHECK`、`console_session_id` | API キーと MCP での拒否の試験 |
| I10 | シークレットの値は、`vault-prod` と差し込みの間のほかに現れない | 型、マスクの 2 段、列がないこと | 目印の値を流し、すべての保存先を探す |
| I11 | 渡したシークレットの数は、監査の行の数以下 | 先に書く順（[ADR-0082](../decisions/0082-audit-before-granting.md)） | PROP-TEN-003 |
| I12 | `usage_records` は、元の行がセッションに 1 つ。修正は打ち消しで行う | 部分一意索引、追記だけ | 性質：重複と欠落のハートビート |
| I13 | 請求する時間は、台帳の時間 ＋ 500 ms を超えない | `usage-service` | 性質：偽のハートビート |
| I14 | `trust = 'page'` の記録を監査の根拠として出さない | 生成列、取り出しの画面 | 表示の試験 |
| I15 | テナントの行は、テナントの外から見えない | RLS、複合の外部キー | PROP-TEN-004 |
| I16 | 相手のサイトの組の表に、テナントの ID も URL も書かない（所有者の列を除く） | 列がないこと、`CHECK` | スキーマの検査 |
| I17 | 保全の対象は、期限・テナントの消去・区画を外す仕事・鍵の破棄で消えない | 消すジョブが先に `legal_holds` を読む | 競わせる試験 |
| I18 | `closed` のテナントに残る行は、[ADR-0083](../decisions/0083-row-retention-where-undecided.md) の一覧だけ | 消去の仕事 | 表ごとに数える |
| I19 | 小さい `region_epoch` の命令をホストは受けない | `host-agent` の手元 | 大阪への切り替えの訓練 |
| I20 | 隔離したホストの証明書は、有効なものすべてが拒否される | `host_certs`、拒否リスト | 更新の途中で隔離する試験 |

## 7. この工程で決めたこと

| # | 決めたこと | 理由 |
| --- | --- | --- |
| N1 | 台帳を `session_id` の範囲で分け、冪等キーを Aurora に置く（[ADR-0028](../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)） | 分ける列と、二重の枠を防ぐ場所が決まっていなかった |
| N2 | 期間の決まっていなかった行の保持（[ADR-0083](../decisions/0083-row-retention-where-undecided.md)） | 消える時のない行を残さない |
| N3 | `revoked_host_certs` を `host_certs` に広げた。出した証明書のすべてを持つ | 更新の間は 1 台に 2 枚ある。`hosts` に番号を 1 つだけ持つと、隔離で片方を拒否し忘れる |
| N4 | `revoked_generations` の表は作らず、`guest_generations.status = 'revoked'` にした | 同じことを 2 か所に書かない |
| N5 | 番号の名前を `region_epoch`・`connect_epoch`・`control_epoch`・`lease_epoch` に分けた | `epoch` とだけ書くと、4 つが混ざる |
| N6 | `tenant_slots` の `used <= cap` の制約を外し、`UPDATE` の条件だけで守る | 契約を減らした時に、走っている数が上限を超える。制約があると、上限を下げられない |
| N7 | `usage_records` の一意を元の行だけの部分索引にした | 打ち消しと調整も `session_id` を持つので、単純な一意では入らない |
| N8 | 仮フラグを `legal_holds` の 1 つの列にし、コピーした証を `legal_hold_items` に分けた | 消去ジョブが見る場所を 1 つにする。区画を外す前にコピーし終えたかも分かる |
| N9 | 次の表を追加した：`tenant_keys`、`users`、`console_sessions`、`api_key_slots`、`support_grants`、`idempotency_keys`、`replay_tickets`、`file_settings`、`crawl_job_hosts`、`usage_reconciliations`、`tenant_contracts`、`legal_hold_items`、`vault_audit_events`、`outbox`、`webhook_endpoints`、`webhook_deliveries` | 領域の文書が振る舞いだけを書き、保存先がなかった |

名前を揃えたものの一覧は [design-log.md](design-log.md) の「データモデル」にある。

## 8. 段階ごとの変化

| 段階 | 変わること |
| --- | --- |
| S1 | 東京の 1 つの Aurora。大阪は二次。ブラウザのホストは東京だけ |
| S2 | 台帳の書き込みが約 10 倍になったら、`sessions` の組と `usage_*` を別のクラスタに分けるかを決める。`crawl_host_lanes` は、全テナントの合計を守るため、分けても 1 か所に置く |
| S3 | セルに分けるなら、テナントの表はセルごと。`crawl_host_lanes`・`robots_cache`・`global_denylist` は全体で 1 つ |

## 9. 持ち越し

- `invoice_lines.amount` を、通貨の最小単位へいつ丸めるか。通貨は円（P24）なので、最小単位は 1 円である。外の請求の製品（P22 で使うと決めた。どれにするかは未定）が決まってから書く。今は小数 6 桁で持つ。
- 抽出の費用を別に請求する（P23）なら、`extraction_calls` の 30 日では足りない。請求元の行を使用量と同じ保持で足す。
- `source_ip` を監査に持つ期間と、接続の行に IP・大きさ・時間を足すか（`legal.egress_log_detail`）は、L5・L6 の確認待ち。
- [ADR-0083](../decisions/0083-row-retention-where-undecided.md) の期間は、L5・L8・L9 の後に確定する。それまでは案の値で持ち、本番では有効にしない（暫定の扱い。DOC-073）。
- 大阪に切り替えた後、コピーしていない保存先（ファイル、クロールの結果）を指す行が残る。`files` は `lost`、`crawl_results.s3_key` は NULL にする。切り替えの手順にこの修正を入れる。
- 保全のコピー（S3）は、大阪にも置く（2026-12-23 に決めた。DOC-074）。保全の範囲と期間は L9 の確認待ち。
- `vault-prod` の監査の行は、`api` が PrivateLink で読みに行ってコピーする形で書いた。`secret-vault` のエンドポイントに、読むだけの操作を 1 つ足すことになる。E7-S1 で形を決める。
- `robots_cache.rules` は最大で 1 万行になる。大きさの分布を測り、S3 に移すかを決める。

## 10. 領域の文書・ADR との食い違い

| # | 場所 | 食い違い | 扱い |
| --- | --- | --- | --- |
| G1 | [metering-and-billing.md](metering-and-billing.md) の 12 節の `tenant_slots` | `used <= cap` の制約があると、契約の減（[ADR-0086](../decisions/0086-price-structure-hours-and-contracted-concurrency.md)）を書けない時がある | N6 のとおり、文書を直した |
| G2 | [tenancy-and-access.md](tenancy-and-access.md) の 6 節 | RLS の外に置く表の一覧に、ホスト、リリース、監視、`users` などがなかった | 一覧に追加した。`price_book` も抜けていたので追加した。セキュリティの承認なしに表を増やさない（決定 2026-12-23。DOC-072） |
| G3 | [tenancy-and-access.md](tenancy-and-access.md) の 6 節の「送信先ごとの合計」 | 「合計の行にはテナントの ID を持たない」とあるが、`tenant_destination_hourly` はテナントとホストの組で数える（[abuse-and-legal.md](abuse-and-legal.md)、L6） | 「持つ」に直した。ログの扱いは L6 の確認待ち |
| G4 | [ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md) の「台帳に `destroyed` を書く」 | `sessions.status` に `destroyed` はない | `closed` に揃えた |
| G5 | [ADR-0085](../decisions/0085-usage-close-reconciliation-and-corrections.md) の `daily_closed`・`month_closed` | `usage_periods` は、`period_kind` と `status` の組で表す | 名前だけを揃えた |
