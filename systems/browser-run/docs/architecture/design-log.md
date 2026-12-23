# Design log: Browser Run

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

## 2026-12-23：統合

18 の領域の文書を 5 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。ADR はどれも `proposed` のままで、決定の意味が変わる ADR には `2026-12-23 の注記` を足した。PoC・外部のレビュー・承認は、まだ 1 つも行っていない。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| README の最大 1,450 に、壊している途中の約 72 が入っていなかった。AZ を失ったときの空きが 13%（ADR-0022）と 8.5%（計測の文書）に分かれていた | 最大は 1,300 ＋ 72 ＋ 150 ＝ 1,522。AZ を失うと枠は 1,500 で、22 足りない。空きは、クロールが上限なら 8.5%（段 2）、平均なら 12.1%、抜ければ 15.2%（段 1）。先に細るのは温める分で、次にクロール、1 回だけの操作、保証を超えるセッションの順 | [README.md](README.md) の 2 節、[ADR-0022](../decisions/0022-count-destroying-vms-in-capacity.md)、[pool-and-capacity.md](pool-and-capacity.md) の 4.5 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[quality.md](../quality.md) |
| 費用のモデルに、ホストの EBS（1 台 600 GiB）、入れ替えの重なり、抽出のモデルの費用が見えていなかった | EBS は月 約 864 USD、重なりは最大 約 2,800 USD で、「その他」10,000 USD の内訳に入れた。抽出の費用は入れず、P23 にした | [README.md](README.md) の 2.1 節、[infrastructure.md](infrastructure.md) の 5.4 節 |
| 補充が 2 秒か 3 秒かで p95 が変わるのに、ADR-0003 の見直しは「5 秒を超えたら」だった | 2 秒で目標を見直し、3 秒で NFR-002 を守れない見込みとして扱う。温める VM の寿命は 45〜60 分にばらす | [ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md)、[pool-and-capacity.md](pool-and-capacity.md) の 5 節 |
| ADR-0012 の「契約の半分を保証」が、実際の容量を超えうる | 保証は、容量から出す目安とする。式は ADR-0087 が正本。同時の数は種類ごとに数える | [ADR-0012](../decisions/0012-metering-quotas-and-fairness.md) |
| README の図では、心拍がホストから `usage-service` へ直接に届いていた | ホストの報告の入り口は `fleet-api` だけ | [README.md](README.md) の 1.2 節 |
| 隔離の手順が、ホストを止めてからメモリの写しを取る順だった | 先にネットワークを切り（3 つの相手が拒み、開いている接続も切る）、動かしたままメモリ、ディスクの順に写し、最後に人が消す。セキュリティグループの変更だけでは、開いている接続がすぐには切れないことも書いた | [vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md)、[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)、[isolation.md](isolation.md) の 4.6 節、[infrastructure.md](infrastructure.md) の 5.1 節 |
| メモリの写しを「取らない」（ADR-0007）と「取る」（手順）がぶつかっていた | 例外は、隔離の破れの調べだけ。照会のためには取らない | [ADR-0007](../decisions/0007-secrets-out-of-context-logs-and-recordings.md)、[secrets.md](secrets.md)、[abuse-and-legal.md](abuse-and-legal.md) |
| 許可の一覧は「途中で広げられない」（ADR-0006）のに、新しいホストを承認できる（ADR-0010） | 一覧は途中で広がらない。人の承認で、別に 10 分の許しを足す。許しは一覧を変えない | [ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md)、[ADR-0010](../decisions/0010-prompt-injection-and-approval-gates.md)、[ADR-0043](../decisions/0043-forced-approval-flow-and-grants.md)、[ADR-0052](../decisions/0052-allowlist-patterns-and-exceptions.md) |
| 見えない引き渡しで「記録も止まる」と、「操作の記録はいつも書く」 | 止まるのは画面の記録と、人の入力の中身。操作の記録は書き続ける | [ADR-0008](../decisions/0008-live-view-and-control-lock.md)、[ADR-0009](../decisions/0009-recording-format-masking-retention.md)、[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md) |
| 画面の記録の秘密の検査が、全部の秘密を見つけるように読めた | 指紋で見つけるのは、本システムが差し込んだ秘密だけ。人が打った値、変形された値、画像の中の文字は見つからないと書いた | [ADR-0009](../decisions/0009-recording-format-masking-retention.md) |
| 送り先の判定の順が、ADR-0006 と DT-EGR-001 で違った | DT-EGR-001 を正本にし、速さの判定はつなぐ前に置いた | [ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md) |
| CDP の表に、クライアントが必ず送る命令の扱いがなかった。未分類の命令があるとブラウザを更新できないと読めた | `Browser.setDownloadBehavior` などは直して受ける（ADR-0038）。新しい命令は `unreviewed` の行として止めたまま、更新は進める（ADR-0035） | [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md)、[README.md](README.md) の 6 節 |
| `file-service`・`file-scanner`・`extract-worker`・`robots-fetcher` が README とネットワークの設計になかった | 部品の表と図に足した。検査と変換は、権限のないプロセスを 1 件ごとに作って捨てる | [README.md](README.md) の 1.2 節、[infrastructure.md](infrastructure.md) の 4.2 節 |
| ADR-0004 の図に、`allocating` からの終わりと、`idle` からの drain がなかった。PROP-SES-001 は、壊せないホストがあると満たせない | 図に足し、正本は DT-SES-001 とした。PROP-SES-001 は、隔離したホストのものを除く | [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md)、[session-lifecycle.md](session-lifecycle.md) |
| 秘密の承認を `cdp-gateway` の申告で通す形に読めた | 台帳で承認を確かめた `api` が許しに署名し、`secret-vault` が自分で確かめて使い切る | [secrets.md](secrets.md) の S10、[mcp-and-agent-safety.md](mcp-and-agent-safety.md) の 7 節 |
| `secret-vault` への登録と終わりの知らせを、どの領域も持っていなかった | `session-service` が、割り当ての前に登録し、終わりを outbox で知らせる。登録できなければ、秘密を宣言したセッションを作らない | [session-lifecycle.md](session-lifecycle.md) の 4.3 節 |
| 承認の知らせに秘密の名前を入れてよいか（K10 と K11） | 画面には出す。Webhook・メールには出さない | [secrets.md](secrets.md) の DT-LEAK-001 |
| 拒むホストの証明書の一覧を、`cdp-gateway` が受けていなかった | `egress-proxy` と同じ署名した一覧を受け、5 秒で新旧の接続を切る | [cdp-gateway.md](cdp-gateway.md) の 7 節 |
| 速さを数える単位が、オリジンとホストに分かれていた。「IP で毎秒 10」の意味がなかった | ホストごとに数える（`http` と `https` を合わせる）。IP の上限は、クロールの新しい接続の、全テナントの合計 | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) ほか |
| 1 回だけの操作も署名が要るのに、`bot-signer` が E11 にあった | E6-S4 に移した。`legal.*` の一覧を作る Story も E1-S9 に足した | [roadmap.md](../roadmap.md) |
| ホストの状態の名前が 3 通りあった | [infrastructure.md](infrastructure.md) の 5.1 節の名前（`joining`・`accepting`・`draining`・`suspect`・`quarantined`・`gone`）に揃えた | [pool-and-capacity.md](pool-and-capacity.md) |
| クロールのセッションの待つ時間が 30 秒と 10 秒 | 10 秒 | [session-lifecycle.md](session-lifecycle.md) の 4.1 節 |
| 接続の設定の呼び方（「接続の型」）と、許しとの組の表が 2 か所 | 「接続の設定（`access_profile`）」に揃え、組は `mcp_grants` に持つ | [secrets.md](secrets.md)、[mcp-and-agent-safety.md](mcp-and-agent-safety.md) |

領域の文書の「quality.md・runbooks への項目」と「Story の候補」は、[quality.md](../quality.md)（2.2.1 節・2.2.2 節・3 節・4 節・5 節）、[runbooks/README.md](../runbooks/README.md)（1 節・2 節・4 節の計画の手順 16 本）、[roadmap.md](../roadmap.md) に入れた。

### 判断に回したもの

| 相手 | 項目 |
| --- | --- |
| PM | P19（MCP の秘密の差し込みの承認の既定。セキュリティと）、P20（SSO を S1 に入れるか）、P21（同時の数の値）、P22（請求と支払いの手段）、P23（抽出の費用）。[intent.md](../intent.md) |
| 法務 | L11（使用量と請求の行の保持）を足した。L1・L6・L8・L9・L10 に材料を足した |
| Dev・Ops | 操作の記録が 5 分か 4 MiB 書けないとき、自動の書き込みを止めてよいか（[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md)）。止めれば仕事が止まり、続ければ記録に穴があく。**結果（2026-12-23）**：止めると決めた。対象は自動の `write` と `secret_read`（DOC-068） |
| Dev | 「IP ごとに毎秒 10」を、クロールの新しい接続の全テナントの合計と読んだこと（[ADR-0011](../decisions/0011-crawler-identity-and-politeness.md)）。**結果（2026-12-23）**：この読みで決めた（DOC-069） |
| QA | 引き渡しの期限を始めから 10 分より長くしたとき、WCAG 2.2.1 の「10 回以上延ばせる」を満たせるか（[live-view-and-handoff.md](live-view-and-handoff.md) の 4.7 節）。**仮の扱い（2026-12-23）**：始めの期限を 1〜10 分に絞る。QA の確認待ち（DOC-070） |
| セキュリティ | CDP の命令 682 個の分類（[cdp-gateway.md](cdp-gateway.md) の DT-CDP-001）。**仮の扱い（2026-12-23）**：危険が大きい 5 つを狭い側に倒し、見直しの順番を 4.3.1 節に書いた。セキュリティと Dev の確認待ち（DOC-071） |
| セキュリティ | RLS の外に置く表の一覧（[tenancy-and-access.md](tenancy-and-access.md) の 6 節）。**仮の扱い（2026-12-23）**：抜けていた `price_book` を足し、承認まで表を増やさない（DOC-072） |
| 法務・PM | 期間の決まっていなかった行の保持（[ADR-0083](../decisions/0083-row-retention-where-undecided.md)）。**仮の扱い（2026-12-23）**：案の値のまま持ち、本番では有効にしない（DOC-073） |
| Dev・法務 | 保全の写しを大阪にも置くか。**結果（2026-12-23）**：置くと決めた（[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)）。保全の範囲と期間は L9 の確認待ち（DOC-074） |

### 事実の確認（2026-12-23）

| 項目 | 結果 |
| --- | --- |
| 上限（同時の数、作る速さ、待つ時間）、価格、許可の一覧、ライブビュー、引き渡し、記録、クロール、終わりの理由、監査ログの保持 | 本家の公開の文書と一致した。出典は [README.md](README.md) の 1.4 節 |
| WebGL | 「未検証」を直した。本家は、普通のセッションと 1 回だけの操作では使えず、試験用のセッションだけで使える（2026-12-14 の変更の記録）。[ADR-0032](../decisions/0032-browser-launch-configuration.md) |
| Web Bot Auth の下書き | 個人の下書きから、IETF の作業部会の文書（draft-ietf-webbotauth-httpsig-protocol-01、2026-10-29）に直した。[ADR-0076](../decisions/0076-bot-signature-scope-and-key-directories.md) |
| 総務省の参入マニュアル［追補版］ | 2023-01-30 改定のものが今も案内されている。「より新しい改定の有無は未検証」を消した |
| Noto CJK のフォント | SIL Open Font License 1.1。貸す用途での扱いは L10 |
| EC2 の停止とメモリ、セキュリティグループの接続の追跡 | 止めるとメモリの中身がなくなる。規則を替えても、追跡している接続はすぐには切れないことがある |

**未検証のまま残したもの**：

- 本家：ブラウザの捨て方と使い回し、隔離の作り、止めている CDP の命令の一覧、WebRTC・QUIC・内部の IP の扱い、引き渡しの間の自動の操作、アカウントをまたぐ速さの上限、ダウンロード、使ってはいけない用途、監査ログに出る操作、トークンの範囲、リリースで閉じる頻度。
- 本システムの前提：東京と大阪でのベアメタルの確保、動いているベアメタルのメモリの写し、NAT の料金、Chromium のビルドの時間、長期の契約の割引。

### データモデルに渡す項目

列の案は、持ち主の文書の「data-model」の項目が持つ。ここは、数え落としを防ぐための一覧である。

| 置き場 | 表 | 持ち主 |
| --- | --- | --- |
| Aurora（`prod`） | `tenants`、`members`、`invitations`、`api_keys`、`mcp_grants`、`audit_events`、`platform_audit_events` | [tenancy-and-access.md](tenancy-and-access.md) |
| 同上 | `sessions`、`session_events` | [session-lifecycle.md](session-lifecycle.md) |
| 同上 | `hosts`、`host_events`、`host_images`、`region_authority` | [infrastructure.md](infrastructure.md) |
| 同上 | `revoked_host_certs` | [isolation.md](isolation.md) |
| 同上 | `guest_generations`、`patch_clocks` | [browser-supply-and-patching.md](browser-supply-and-patching.md) |
| 同上 | `host_lists`、`session_policies`、`egress_grants` | [egress-control.md](egress-control.md) |
| 同上 | `access_profiles`、`approvals` | [mcp-and-agent-safety.md](mcp-and-agent-safety.md) |
| 同上 | `quick_actions`、`extraction_calls` | [quick-actions.md](quick-actions.md) |
| 同上 | `files`、`session_files`、`file_deliveries` | [files.md](files.md) |
| 同上 | `live_tickets`、`viewer_sessions`、`handoffs` | [live-view-and-handoff.md](live-view-and-handoff.md) |
| 同上 | `recordings`、`recording_chunks`、`recording_settings` | [recording.md](recording.md) |
| 同上 | `crawl_jobs`、`crawl_urls`、`crawl_results`、`crawl_host_lanes`、`crawl_host_turns`、`robots_cache`、`site_verifications` | [crawler.md](crawler.md) |
| 同上 | `usage_meters`、`usage_records`、`usage_periods`、`invoice_lines`、`price_book`、`tenant_slots`、`tenant_limits`、`spend_limits` | [metering-and-billing.md](metering-and-billing.md) |
| 同上 | `tenant_restrictions`、`restriction_appeals`、`tenant_destination_hourly`、`site_requests`、`global_denylist`、`legal_cases`、`legal_holds`、`legal_exports`、`legal_config_versions`、`legal_config_changes` | [abuse-and-legal.md](abuse-and-legal.md) |
| 同上 | `rollouts`、`rollout_decisions`、`rule_changes`、`ops_flag_events` | [observability-and-release.md](observability-and-release.md) |
| `vault-prod` の DB | `secrets`、`secret_values`、`session_registrations`、`secret_releases`、`totp_uses` | [secrets.md](secrets.md) |
| 同上 | `bot_keys` | [crawler.md](crawler.md) |
| 見張りの DB（大阪） | `probe_runs` | [observability-and-release.md](observability-and-release.md) |
| Valkey | 作る速さの数、1 回だけの操作の結果の写し、冪等の鍵の状態 | [metering-and-billing.md](metering-and-billing.md)、[quick-actions.md](quick-actions.md) |
| ホストの手元 | `vm_table`、`close_journal`、最後の心拍の番号、見た最大の地域の番号、接続トークンの今の番号、操作権の番号と持ち主と引き渡しの種類、渡した命令の数 | [isolation.md](isolation.md)、[session-lifecycle.md](session-lifecycle.md) |
| `cdp-gateway` のメモリ | 仮の番号の表、操作の行の番号と送り待ち（4 MiB）、差し込んだ秘密の指紋、主な文書の要求の方式 | [cdp-gateway.md](cdp-gateway.md)、[secrets.md](secrets.md) |
| `egress-proxy` の手元 | 見た方針の最大の番号、名前の写し、送り先ごとの数、送る前の記録（1 GiB） | [egress-control.md](egress-control.md) |

データモデルで揃えること：

- `hosts` には、4 つの領域が列を足す。`pool_target`・`ready_net`・`used`・`cpu_pressure`・`reported_at`（容量）、`boot_id`・`cert_serial`・`guest_generation`・`quarantined_at`・`quarantine_reason`（隔離）。時刻の列は `last_report_at` と `reported_at` が重なるので、1 つにする。
- `sessions` の `connect_epoch`・`created_by_kind`・`created_by_id` は、session-lifecycle の列として持つ。
- 許しの署名は `api` が行う。`approvals` の「使った」印と、`vault-prod` の `secret_releases.approval_id` の一意の制約の、どちらも持つ。
- 保全をかける側（仮の印を含む）も、消去の仕事と同じく `recordings`・`files` の行に鍵をかけてから書く。
- 消去の仕事は、`legal_holds`（仮の印を含む）を先に読む。対象は、記録、ファイル、クロールの結果、監査ログ、使用量である。
- テナントの列を持たない表（`hosts`、`crawl_host_lanes`、`robots_cache`、`global_denylist`、`site_requests` など）を、RLS の例外の一覧に載せる。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 14 のファイルを作った。物理の表は 84（`prod` の Aurora に 76、`vault-prod` に 7、`watch` に 1）。表でない置き場は [data-model/stores.md](data-model/stores.md) に集め、破られた VM とホストが動かせるもの、動かせないものと理由を書いた。どれも Dev（テックリード）とセキュリティの確認を待つ。

### 「データモデルで揃えること」への答え

| 項目 | 答え |
| --- | --- |
| `hosts` の列の重なり | 1 つの表に合わせた。報告の時刻は `last_report_at` だけにした |
| `sessions` の `connect_epoch`・`created_by_kind`・`created_by_id` | 台帳の列にした |
| 承認の「使った」印と `secret_releases.approval_id` | 両方を持つ。正は `vault-prod` の一意の制約で、`approvals.used_at` は写し |
| 保全をかける側の鍵 | `recordings`・`files`・`crawl_results` の行に鍵をかけてから書く |
| 消去の仕事が先に読むもの | `legal_holds` の 1 つの表。仮の印も同じ表に置いた |
| RLS の例外の一覧 | [tenancy-and-access.md](tenancy-and-access.md) の 6 節に足した。セキュリティの承認が要る |

### 名前を揃えたもの

- `hosts.reported_at` → `last_report_at`。`revoked_host_certs` → `host_certs`（出した証明書の全部を持つ形に広げた）。`hosts.cert_serial` は、更新の間に 2 枚あるので `host_certs` に移した。
- `revoked_generations` → `guest_generations.status = 'revoked'`（ADR-0033）。
- `daily_closed`・`month_closed` → `usage_periods` の `period_kind` と `status = 'closed'`（ADR-0085）。
- 台帳の `destroyed` → `closed`（ADR-0003）。
- `region_authority.epoch` → `region_epoch`。`epoch` とだけ書く名前をやめ、`region_epoch`・`connect_epoch`・`control_epoch`・`lease_epoch` に分けた。
- `id` だけの主キー → `<もの>_id`。`state` → `status`。`at` → `occurred_at`。`from`・`to` → `from_status`・`to_status`。
- `files.wrapped_key_id` → `wrapped_key` と `key_version`。

どれも名前と形の変更で、決定は変えていない。領域の文書の「data-model」の項目のうち、短い名前のまま残したものは、提案の記録として読む。

### 新しく決めたこと

- [ADR-0028](../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)：台帳を `session_id` の範囲で日ごとに分け、冪等の鍵を枠と同じトランザクションで書く。
- [ADR-0083](../decisions/0083-row-retention-where-undecided.md)：期間の決まっていなかった行の保持。証は 1 年、使い終わった印は 90 日。L5・L8・L9 の後に確定する。
- `tenant_slots` の `used <= cap` の制約を外した。契約を減らした時に、走っている数が上限を超えるためである。

### 持ち越し

[data-model.md](data-model.md) の 9 節にある。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **決めたもの**：DOC-070（引き渡しの始めの期限は 1〜10 分。WCAG 2.2.1 を満たすとは書かない）、DOC-072（RLS の外の表は、セキュリティの承認なしに増やさない）、DOC-094（`User-Agent` などは、今の値と同じ時だけ通す）。
- **待ちのまま**：DOC-071（682 個の分類の見直しが要る）、DOC-073（法務の結論が要る）、P24（請求の通貨。推奨がない。→ 下の節で決めた）。

## 2026-12-23：請求の通貨（P24）

PM が、推奨の案のとおりに決めた。円で請求する。S1 は 1 ブラウザ時間 50 円（税抜）で始める。為替の差は本システムが持つ。半年ごとに見直し、月の平均が 1 ドル 175 円を超えたら臨時に見直す。根拠と計算は [metering-and-billing.md](metering-and-billing.md) にある。
