# Design log: Browser Run

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

18 の領域の文書を 5 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。ADR はどれも `proposed` のままで、決定の意味が変わる ADR には `2026-12-23 の注記` を追加した。PoC・外部のレビュー・承認は、まだ 1 つも行っていない。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| README の最大 1,450 に、壊している途中の約 72 が入っていなかった。AZ を失ったときの空きが 13%（ADR-0022）と 8.5%（計測の文書）に分かれていた | 最大は 1,300 ＋ 72 ＋ 150 ＝ 1,522。AZ を失うと枠は 1,500 で、22 足りない。空きは、クロールが上限なら 8.5%（段 2）、平均なら 12.1%、抜ければ 15.2%（段 1）。先に細るのはウォームプール分で、次にクロール、1 回だけの操作、保証を超えるセッションの順 | [README.md](README.md) の 2 節、[ADR-0022](../decisions/0022-count-destroying-vms-in-capacity.md)、[pool-and-capacity.md](pool-and-capacity.md) の 4.5 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[quality.md](../quality.md) |
| 費用モデルに、ホストの EBS（1 台 600 GiB）、入れ替えの重なり、抽出のモデルの費用が見えていなかった | EBS は月 約 864 USD、重なりは最大 約 2,800 USD で、「その他」10,000 USD の内訳に入れた。抽出の費用は入れず、P23 にした | [README.md](README.md) の 2.1 節、[infrastructure.md](infrastructure.md) の 5.4 節 |
| 補充が 2 秒か 3 秒かで p95 が変わるのに、ADR-0003 の見直しは「5 秒を超えたら」だった | 2 秒で目標を見直し、3 秒で NFR-002 を守れない見込みとして扱う。ウォームプールの VM の寿命は 45〜60 分にばらす | [ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md)、[pool-and-capacity.md](pool-and-capacity.md) の 5 節 |
| ADR-0012 の「契約の半分を保証」が、実際の容量を超えうる | 保証は、容量から出す目安とする。式は ADR-0087 が正本。同時実行数は種類ごとに数える | [ADR-0012](../decisions/0012-metering-quotas-and-fairness.md) |
| README の図では、ハートビートがホストから `usage-service` へ直接に届いていた | ホストの報告の入り口は `fleet-api` だけ | [README.md](README.md) の 1.2 節 |
| 隔離の手順が、ホストを止めてからメモリのコピーを取る順だった | 先にネットワークを切り（3 つの相手が拒否し、開いている接続も切る）、動かしたままメモリ、ディスクの順にコピーし、最後に人が消す。セキュリティグループの変更だけでは、開いている接続がすぐには切れないことも書いた | [vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md)、[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)、[isolation.md](isolation.md) の 4.6 節、[infrastructure.md](infrastructure.md) の 5.1 節 |
| メモリのコピーを「取らない」（ADR-0007）と「取る」（手順）がぶつかっていた | 例外は、隔離の侵害の調査だけ。照会のためには取らない | [ADR-0007](../decisions/0007-secrets-out-of-context-logs-and-recordings.md)、[secrets.md](secrets.md)、[abuse-and-legal.md](abuse-and-legal.md) |
| 許可リストは「途中で広げられない」（ADR-0006）のに、新しいホストを承認できる（ADR-0010） | 一覧は途中で広がらない。人の承認で、別に 10 分の許可を足す。許可は一覧を変えない | [ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md)、[ADR-0010](../decisions/0010-prompt-injection-and-approval-gates.md)、[ADR-0043](../decisions/0043-forced-approval-flow-and-grants.md)、[ADR-0052](../decisions/0052-allowlist-patterns-and-exceptions.md) |
| 見えない引き渡しで「記録も止まる」と、「操作の記録はいつも書く」 | 止まるのは画面の記録と、人の入力の中身。操作の記録は書き続ける | [ADR-0008](../decisions/0008-live-view-and-control-lock.md)、[ADR-0009](../decisions/0009-recording-format-masking-retention.md)、[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md) |
| 画面の記録のシークレットの検査が、すべてのシークレットを見つけるように読めた | 指紋で見つけるのは、本システムが差し込んだシークレットだけ。人が打った値、変形された値、画像の中の文字は見つからないと書いた | [ADR-0009](../decisions/0009-recording-format-masking-retention.md) |
| 送信先の判定の順が、ADR-0006 と DT-EGR-001 で違った | DT-EGR-001 を正本にし、速さの判定はつなぐ前に置いた | [ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md) |
| CDP の表に、クライアントが必ず送る命令の扱いがなかった。未分類の命令があるとブラウザを更新できないと読めた | `Browser.setDownloadBehavior` などは直して受ける（ADR-0038）。新しい命令は `unreviewed` の行として止めたまま、更新は進める（ADR-0035） | [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md)、[README.md](README.md) の 6 節 |
| `file-service`・`file-scanner`・`extract-worker`・`robots-fetcher` が README とネットワークの設計になかった | 部品の表と図に追加した。検査と変換は、権限のないプロセスを 1 件ごとに作って捨てる | [README.md](README.md) の 1.2 節、[infrastructure.md](infrastructure.md) の 4.2 節 |
| ADR-0004 の図に、`allocating` からの終わりと、`idle` からの drain がなかった。PROP-SES-001 は、壊せないホストがあると満たせない | 図に追加し、正本は DT-SES-001 とした。PROP-SES-001 は、隔離したホストのものを除く | [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md)、[session-lifecycle.md](session-lifecycle.md) |
| シークレットの承認を `cdp-gateway` の申告で通す形に読めた | 台帳で承認を確認した `api` が許可に署名し、`secret-vault` が自分で確認して使い切る | [secrets.md](secrets.md) の S10、[mcp-and-agent-safety.md](mcp-and-agent-safety.md) の 7 節 |
| `secret-vault` への登録と終わりの通知をどの領域も持っていなかった | `session-service` が、割り当ての前に登録し、終わりを outbox で通知する。登録できなければ、シークレットを宣言したセッションを作らない | [session-lifecycle.md](session-lifecycle.md) の 4.3 節 |
| 承認の通知にシークレットの名前を入れてよいか（K10 と K11） | 画面には出す。Webhook・メールには出さない | [secrets.md](secrets.md) の DT-LEAK-001 |
| 拒否するホストの証明書一覧を `cdp-gateway` が受けていなかった | `egress-proxy` と同じ署名した一覧を受け、5 秒で新旧の接続を切る | [cdp-gateway.md](cdp-gateway.md) の 7 節 |
| 速さを数える単位がオリジンとホストに分かれていた。「IP で毎秒 10」の意味がなかった | ホストごとに数える（`http` と `https` を合わせる）。IP の上限は、クロールの新しい接続の、全テナントの合計 | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) ほか |
| 1 回だけの操作も署名が必要なのに、`bot-signer` が E11 にあった | E6-S4 に移した。`legal.*` の一覧を作る Story も E1-S9 に足した | [roadmap.md](../roadmap.md) |
| ホストの状態の名前が 3 通りあった | [infrastructure.md](infrastructure.md) の 5.1 節の名前（`joining`・`accepting`・`draining`・`suspect`・`quarantined`・`gone`）に揃えた | [pool-and-capacity.md](pool-and-capacity.md) |
| クロールのセッションの待ち時間が 30 秒と 10 秒 | 10 秒 | [session-lifecycle.md](session-lifecycle.md) の 4.1 節 |
| 接続の設定の呼び方（「接続の型」）と、許可との組の表が 2 か所 | 「接続の設定（`access_profile`）」に揃え、組は `mcp_grants` に持つ | [secrets.md](secrets.md)、[mcp-and-agent-safety.md](mcp-and-agent-safety.md) |

領域の文書の「quality.md・runbooks への項目」と「Story の候補」は、[quality.md](../quality.md)（2.2.1 節・2.2.2 節・3 節・4 節・5 節）、[runbooks/README.md](../runbooks/README.md)（1 節・2 節・4 節の計画の手順 16 本）、[roadmap.md](../roadmap.md) に入れた。

### 判断に回したもの

| 相手 | 項目 |
| --- | --- |
| PM | P19（MCP の秘密の差し込みの承認の既定。セキュリティと）、P20（SSO を S1 に入れるか）、P21（同時実行数の値）、P22（請求と支払いの手段）、P23（抽出の費用）。[intent.md](../intent.md) |
| 法務 | L11（使用量と請求の行の保持）を追加した。L1・L6・L8・L9・L10 に材料を足した |
| Dev・Ops | 操作の記録が 5 分か 4 MiB 書けないとき、自動の書き込みを止めてよいか（[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md)）。止めれば仕事が止まり、続ければ記録に穴があく。**結果（2026-12-23）**：止めると決めた。対象は自動の `write` と `secret_read`（DOC-068） |
| Dev | 「IP ごとに毎秒 10」を、クロールの新しい接続の全テナントの合計と読んだこと（[ADR-0011](../decisions/0011-crawler-identity-and-politeness.md)）。**結果（2026-12-23）**：この読みで決めた（DOC-069） |
| QA | 引き渡しの期限を始めから 10 分より長くしたとき、WCAG 2.2.1 の「10 回以上延ばせる」を満たせるか（[live-view-and-handoff.md](live-view-and-handoff.md) の 4.7 節）。**暫定の扱い（2026-12-23）**：始めの期限を 1〜10 分に絞る。QA の確認待ち（DOC-070） |
| セキュリティ | CDP の命令 682 個の分類（[cdp-gateway.md](cdp-gateway.md) の DT-CDP-001）。**暫定の扱い（2026-12-23）**：危険が大きい 5 つを狭い側に倒し、見直しの順番を 4.3.1 節に書いた。セキュリティと Dev の確認待ち（DOC-071） |
| セキュリティ | RLS の外に置く表の一覧（[tenancy-and-access.md](tenancy-and-access.md) の 6 節）。**暫定の扱い（2026-12-23）**：抜けていた `price_book` を追加し、承認まで表を増やさない（DOC-072） |
| 法務・PM | 期間の決まっていなかった行の保持（[ADR-0083](../decisions/0083-row-retention-where-undecided.md)）。**暫定の扱い（2026-12-23）**：案の値のまま持ち、本番では有効にしない（DOC-073） |
| Dev・法務 | 保全のコピーを大阪にも置くか。**結果（2026-12-23）**：置くと決めた（[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)）。保全の範囲と期間は L9 の確認待ち（DOC-074） |

### 事実の確認（2026-12-23）

| 項目 | 結果 |
| --- | --- |
| 上限（同時実行数、作る速さ、待ち時間）、価格、許可リスト、ライブビュー、引き渡し、記録、クロール、終わりの理由、監査ログの保持 | 本家の公開文書と一致した。出典は [README.md](README.md) の 1.4 節 |
| WebGL | 「未検証」を直した。本家は、普通のセッションと 1 回だけの操作では使えず、試験用のセッションだけで使える（2026-12-14 の変更の記録）。[ADR-0032](../decisions/0032-browser-launch-configuration.md) |
| Web Bot Auth の下書き | 個人の下書きから、IETF の作業部会の文書（draft-ietf-webbotauth-httpsig-protocol-01、2026-10-29）に直した。[ADR-0076](../decisions/0076-bot-signature-scope-and-key-directories.md) |
| 総務省の参入マニュアル［追補版］ | 2023-01-30 改定のものが今も案内されている。「より新しい改定の有無は未検証」を消した |
| Noto CJK のフォント | SIL Open Font License 1.1。貸す用途での扱いは L10 |
| EC2 の停止とメモリ、セキュリティグループの接続の追跡 | 止めるとメモリの中身がなくなる。規則を替えても、追跡している接続はすぐには切れないことがある |

**未検証のまま残したもの**：

- 本家：ブラウザの捨て方と使い回し、隔離の作り、止めている CDP の命令の一覧、WebRTC・QUIC・内部の IP の扱い、引き渡しの間の自動操作、アカウントをまたぐレート制限、ダウンロード、使ってはいけない用途、監査ログに出る操作、トークンの範囲、リリースで閉じる頻度。
- 本システムの前提：東京と大阪でのベアメタルの確保、動いているベアメタルのメモリのコピー、NAT の料金、Chromium のビルドの時間、長期の契約の割引。

### データモデルに渡す項目

列の案は、持ち主の文書の「data-model」の項目が持つ。ここは、数え落としを防ぐための一覧である。

| 保存先 | 表 | 持ち主 |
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
| 監視の DB（大阪） | `probe_runs` | [observability-and-release.md](observability-and-release.md) |
| Valkey | 作る速さの数、1 回だけの操作結果のコピー、冪等キーの状態 | [metering-and-billing.md](metering-and-billing.md)、[quick-actions.md](quick-actions.md) |
| ホスト内 | `vm_table`、`close_journal`、最後のハートビートの番号、観測した最大の地域の番号、接続トークンの現在の番号、操作権の番号と持ち主と引き渡しの種類、渡した命令の数 | [isolation.md](isolation.md)、[session-lifecycle.md](session-lifecycle.md) |
| `cdp-gateway` のメモリ | 仮の番号の表、操作の行の番号と送り待ち（4 MiB）、差し込んだシークレットの指紋、主な文書のリクエストの方式 | [cdp-gateway.md](cdp-gateway.md)、[secrets.md](secrets.md) |
| `egress-proxy` の手元 | 見た方針の最大の番号、名前のコピー、送信先ごとの数、送る前の記録（1 GiB） | [egress-control.md](egress-control.md) |

データモデルで揃えること：

- `hosts` には、4 つの領域が列を追加する。`pool_target`・`ready_net`・`used`・`cpu_pressure`・`reported_at`（容量）、`boot_id`・`cert_serial`・`guest_generation`・`quarantined_at`・`quarantine_reason`（隔離）。時刻の列は `last_report_at` と `reported_at` が重なるので、1 つにする。
- `sessions` の `connect_epoch`・`created_by_kind`・`created_by_id` は、session-lifecycle の列として持つ。
- 許可の署名は `api` が行う。`approvals` の「使った」印と、`vault-prod` の `secret_releases.approval_id` の一意制約の、どちらも持つ。
- 保全をかける側（仮フラグを含む）も、消去ジョブと同じく `recordings`・`files` の行に鍵をかけてから書く。
- 消去ジョブは、`legal_holds`（仮フラグを含む）を先に読む。対象は、記録、ファイル、クロールの結果、監査ログ、使用量である。
- テナントの列を持たない表（`hosts`、`crawl_host_lanes`、`robots_cache`、`global_denylist`、`site_requests` など）を RLS の例外リストに載せる。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 14 のファイルを作った。物理の表は 84（`prod` の Aurora に 76、`vault-prod` に 7、`watch` に 1）。表でない保存先は [data-model/stores.md](data-model/stores.md) に集め、破られた VM とホストが動かせるもの、動かせないものと理由を書いた。どれも Dev（テックリード）とセキュリティの確認を待つ。

### 「データモデルで揃えること」への答え

| 項目 | 答え |
| --- | --- |
| `hosts` の列の重なり | 1 つの表に合わせた。報告の時刻は `last_report_at` だけにした |
| `sessions` の `connect_epoch`・`created_by_kind`・`created_by_id` | 台帳の列にした |
| 承認の「使った」印と `secret_releases.approval_id` | 両方を持つ。正は `vault-prod` の一意制約で、`approvals.used_at` はコピー |
| 保全をかける側の鍵 | `recordings`・`files`・`crawl_results` の行に鍵をかけてから書く |
| 消去ジョブが先に読むもの | `legal_holds` の 1 つの表。仮フラグも同じ表に置いた |
| RLS の例外リスト | [tenancy-and-access.md](tenancy-and-access.md) の 6 節に足した。セキュリティの承認が必要 |

### 名前を揃えたもの

- `hosts.reported_at` → `last_report_at`。`revoked_host_certs` → `host_certs`（出した証明書のすべてを持つ形に広げた）。`hosts.cert_serial` は、更新の間に 2 枚あるので `host_certs` に移した。
- `revoked_generations` → `guest_generations.status = 'revoked'`（ADR-0033）。
- `daily_closed`・`month_closed` → `usage_periods` の `period_kind` と `status = 'closed'`（ADR-0085）。
- 台帳の `destroyed` → `closed`（ADR-0003）。
- `region_authority.epoch` → `region_epoch`。`epoch` とだけ書く名前をやめ、`region_epoch`・`connect_epoch`・`control_epoch`・`lease_epoch` に分けた。
- `id` だけの主キー → `<もの>_id`。`state` → `status`。`at` → `occurred_at`。`from`・`to` → `from_status`・`to_status`。
- `files.wrapped_key_id` → `wrapped_key` と `key_version`。

どれも名前と形の変更で、決定は変えていない。領域の文書の「data-model」の項目のうち、短い名前のまま残したものは、提案の記録として読む。

### 新しく決めたこと

- [ADR-0028](../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)：台帳を `session_id` の範囲で日ごとに分け、冪等キーを枠と同じトランザクションで書く。
- [ADR-0083](../decisions/0083-row-retention-where-undecided.md)：期間の決まっていなかった行の保持。証拠は 1 年、使い終わったものは 90 日。L5・L8・L9 の後に確定する。
- `tenant_slots` の `used <= cap` の制約を外した。契約を減らした時に、走っている数が上限を超えるためである。

### 持ち越し

[data-model.md](data-model.md) の 9 節にある。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **決めたもの**：DOC-070（引き渡しの始めの期限は 1〜10 分。WCAG 2.2.1 を満たすとは書かない）、DOC-072（RLS の外の表は、セキュリティの承認なしに増やさない）、DOC-094（`User-Agent` などは、現在の値と同じ時だけ通す）。
- **待ちのまま**：DOC-071（682 個の分類の見直しが必要。→ 2026-12-26 に決めた）、DOC-073（法務の結論が必要。→ 2026-12-26 に決めた）、P24（請求通貨。推奨がない。→ 下の節で決めた）。

## 2026-12-23：請求通貨（P24）

PM が、推奨案のとおりに決めた。円で請求する。S1 は 1 ブラウザ時間 50 円（税抜）で始める。為替の差は本システムが持つ。半年ごとに見直し、月の平均が 1 ドル 175 円を超えたら臨時に見直す。根拠と計算は [metering-and-billing.md](metering-and-billing.md) にある。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「AI に渡したブラウザが悪いページに乗っ取られても、被害はその 1 つのセッションで止まる。ほかの顧客にも、許していない送信先にも届かず、パスワードは記録に残らない。人が承認したことは、そのとおりに 1 回だけ行われる。人が引き取ったら、返すまで自動操作は届かない。終えたセッションは終わり、払うのは動いた時間だけである。記録には、したことが残り、欠けた所には欠落と書いてある」である。この約束がどの順番で壊れるかだけを探して、貸し出し、一生、中継、送信先、シークレット、引き取り、記録、キー、クロール、フラグ、大阪への切り替えの文書を読み直した。「乗っ取られる」は、いつ起きてもよい 1 つのイベントとして扱い、どう乗っ取るかは調べていない。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

確認をブラウザの外に置くこと、VM を 1 回で捨てること、承認を 1 つの対象に結びつけることは、正しかった。ブラウザ自身に送信先を守らせる案、1 台を洗って貸し直す案、「次の操作」を承認する案は、どれも約束を破った。穴は、乗っ取られたブラウザ側ではなく、それを囲む部品が止まった時と、部品間の線が切れた時にあった。多くは、次の 4 つの形をしていた。

- **控える前に、渡したり、答えたりした**（下の表の 1・4・5 行目）。
- **届いていないのに、終わったことにした**（2・3 行目）。
- **失ったことを、「ない」と読んだ**（5・6 行目）。
- **2 つの理由を、1 つの欄に書いた**（7 行目）。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 前の顧客が使っている VM が、次の顧客にも渡る（DOC-512） | A が借りる → VM を渡した直後に、ホストの `host-agent` だけが止まる：VM は動き続けるが、「貸した」とはまだ書いていない → 起動し直して、ローカルの表を読む：その VM が `warm` に見える → B が借りる。取り消した接続トークンの番号も、同じ形で古い値に戻る | 「貸した」とセッションの ID を、VM のポートを開く前に書く。番号、方針、操作権の控えも、書いてから答える（[isolation.md](isolation.md) の 4.5 節、[pool-and-capacity.md](pool-and-capacity.md) の 4.4 節、[stores.md](data-model/stores.md) の 2 節、[ADR-0027](../decisions/0027-fleet-api-direction-and-host-loss.md)） |
| 終えたセッションが動き続ける。拒否に追加した送信先と、まだつながっている（DOC-513） | 利用者がセッションを終える（送信先を拒否に追加する、接続トークンを取り消す、も同じ）→ コントロールプレーンとホストの間だけが切れる：台帳では終わりだが、ブラウザは寿命まで動き、外へもつながる。線が切れていなくても、ページが新しい接続を開かなければ、開いていた接続が残る。または、X を拒否に追加する（番号 2）→ 大阪へコピーされる前に、東京のコントロールプレーンを失う → 大阪で Y を拒否に追加する：これも番号 2 なので、ホストは「もう持っている」と答える | ホストの応答を待っていることを台帳の列に残す。5 秒で応答がなければ、署名した拒否リストに載せ、`egress-proxy` と `cdp-gateway` が切る。ホストは、狭めた方針を次の接続を待たずに送る。大阪へ移った後は、東京に残るセッションを狭めずに閉じる（[session-lifecycle.md](session-lifecycle.md) の 4.4 節、[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)、[ADR-0050](../decisions/0050-egress-channel-and-signed-session-policy.md)、[ADR-0051](../decisions/0051-egress-proxy-process-split-and-resolver.md)、[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)） |
| 漏れたキーを失効し、そのセッションを閉じ終えた後に、新しいブラウザが 1 つ動き出す（DOC-514） | 漏れたキーの「作る」リクエストが、`api` の確認を通る → 利用者がキーを失効する → そのキーのセッションをすべて閉じ終える → リクエストが台帳に書く：寿命まで動く。措置（R2〜R5）、解約、一覧を狭めることも、同じ順で抜ける | 作るトランザクションは、テナントのロックを取ってから、失効と措置を読み直す。止める側も同じロックで書き、コミット後にセッションを集める（[data-model.md](data-model.md) の 5.1 節、[tenancy-and-access.md](tenancy-and-access.md) の 4.3 節、[ADR-0080](../decisions/0080-restricted-keys-with-ceilings.md)） |
| 人が引き取った画面を、エージェントがクリックする（DOC-515） | 人が引き取る → 画面に「引き取った」と出る → ホストが控える前に、中継（`cdp-gateway`）が落ちる → 新しい中継が、控えに残った「自動」を読む → エージェントのクリックが届く | 番号・持ち主・期限をホストが控えてから、人に通知する。自動側を止めることだけは、控えを待たない（[live-view-and-handoff.md](live-view-and-handoff.md) の 4.3 節、[ADR-0065](../decisions/0065-control-transfer-barrier.md)） |
| 人が打ったパスワードや、差し込んだシークレットを、エージェントが読める（DOC-516） | 人が、見えない引き渡しでパスワードを入れる → 中継が落ちる → 新しい中継がつなぐ：「人が入れた欄」の一覧は空である → 人が返す：値が欄に残っている。または、シークレットを差し込む → 中継が落ちる → 新しい中継がつなぐ：マスクするための指紋がない → エージェントが `snapshot` を依頼する：ページが文字として出した値がそのまま返る | 空の一覧を「ない」と読まない。人が入れた欄が分からなければ、入力欄をすべて消す。指紋は、値を入れる前にコピーを渡し、新しい中継は、受け取るまで `snapshot` と `screenshot` に答えない（[secrets.md](secrets.md) の 4.4 節、[ADR-0062](../decisions/0062-secret-fingerprints-for-scrubbing.md)、[ADR-0066](../decisions/0066-invisible-handoff-cleaning-and-return.md)） |
| 記録が欠けているのに、欠落と書かれない（DOC-517） | 命令を VM に渡す → その行を送る前に、中継が落ちる → 誰も再接続しないまま、セッションが終わる：欠落を書くのは次の中継だけなので、欠落のない記録に見える。または、`egress-proxy` のサーバーをディスクごと失う：接続の行が消えたことに、誰も気づかない | 渡した命令と、外へ開いた経路の数を、ホストが先に数え、終わりの報告に載せる。`recording-writer` が、仕上げで必ず比べる。数が来なければ「数は不明」と書く（[recording.md](recording.md) の 4.1・4.7 節、[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md)） |
| 2 つの理由で止めたものが、1 つを解くと開く（DOC-518） | 障害 1 で、秘密の差し込みを止める → 障害 2 でも止める：もう止まっているので、何も残らない → 障害 1 が終わり、2 人で開ける：障害 2 の間に差し込める。同じ形で、規則の食い違ったホストが貸し出しに戻り、R3 で止めたクロールが動き出し、契約を終えたテナントが、解約の取り消しで戻った | フラグの値を、止めている理由の一覧にする。外すのは自分の理由だけで、空の時だけ開く。外すと決めたホストは `draining` にし、戻さない。クロールとテナントは、1 つの欄ではなく、残っている理由をすべて見る（[observability-and-release.md](observability-and-release.md) の 7 節、[infrastructure.md](infrastructure.md) の 5.1 節、[crawler.md](crawler.md) の 4.2 節、[tenancy-and-access.md](tenancy-and-access.md) の 4.4 節） |
| 「送信」が 2 回押される（DOC-519） | エージェントが `click` を呼ぶ → 「送信」が押される → 応答の前に `mcp-server` が落ちる → 文書のとおりに、同じ呼び出しをやり直す | 「結果が分からない」として扱う。やり直す前に、`snapshot` で済んだかを見る（[mcp-and-agent-safety.md](mcp-and-agent-safety.md) の 5 節） |

- **直し方が 2 つ以上の条件を持つものは、1 つずつ外して試した。** どれも、外すと壊れる順番があった。
- **採らなかった案**：
  - `host-agent` が起動し直した後に、知らない VM か、ウォームプールの VM をすべて壊す。二重には貸さなくなるが、借りている顧客のブラウザもなくなった。
  - 応答のないホストを丸ごと隔離する。終えていないほかのセッションも切れる。
  - 終えたセッションをすべて、拒否リストに載せる。1 日に約 149 万件になる。`egress-proxy` か `cdp-gateway` の片方だけに配ると、もう片方の経路が残った。
  - 応答を待っていることを `session-service` のメモリだけに持つ。入れ替わると忘れた。
  - キーの失効から決めた時間後に、もう一度閉じる。どれだけ待てばよいかが決まらない。ロックだけ、読み直すだけの案は、どちらも抜ける順番があった。
  - 数を比べるだけで、「数は不明」を書かない。ホストも失うと、欠落のない記録に見えた。
  - 止める理由を 1 つだけ覚える。最後に書いた理由を残しても、先に書いた理由を残しても、もう 1 つが残っている間に開いた。
- **あわせて直した食い違い**：
  - 引き渡しの間に中継が落ちた時、ADR-0026 の文は「接続を 0 と見なす」、表は「数える」だった。期限をホストにも控え、期限まで数える（[ADR-0026](../decisions/0026-timers-run-on-host.md)、[session-lifecycle.md](session-lifecycle.md) の S8）。
  - 送信先の承認を受けて署名する部品が、[egress-control.md](egress-control.md) の 4.7 節の図だけ、`cdp-gateway` だった。ほかの文書のとおり、`api` に揃えた。
  - シークレットの監査に `resume` があった。止めたシークレットを使えるようにする経路は、新しい値だけなので、除いた（[data-model/secrets-vault.md](data-model/secrets-vault.md)）。
  - 東京を失って大阪へ移ると、最後の数分の失効・停止・解約が消える。その時刻を、貸し出しを再開する前に通知する手順を追加した（[disaster-recovery.md](../runbooks/disaster-recovery.md)）。
- **メモリの上のキャッシュ**：Valkey に置くのは、速さの数、結果のコピー、1 回だけの操作の冪等キーだけである。空になっても、同じページをもう一度読むだけで済む（[ADR-0028](../decisions/0028-session-keyed-partitions-and-durable-idempotency.md)）。壊れたのは、部品が自分のメモリに持つコピーのほうだった（1・3・5・6 行目）。
- **決めずに残したもの**：
  - 大阪を主にした後も、切り離されただけで動き続けている東京を、どう止めるか。主かどうかを確認するのは、起動時だけである。→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」）。
  - ほかの 2 つ（大阪へ移った後に消えた失効、退職した人が許したエージェント）は、2026-12-24 に PM が決めた（この文書の最後の節）。
- **残る制限**：
  - 乗っ取られたブラウザは、許した送信先へは、見えているものを送れる。どの案でも同じである（[mcp-and-agent-safety.md](mcp-and-agent-safety.md) の 4.1 節）。
  - 乗っ取られたホストは、「済んだ」と嘘の応答ができる。急いで止める時は、ホストを外すか、全体の禁止リストを使う（ADR-0050）。
  - 拒否リストの配布そのものが止まると、`egress-proxy` は前の一覧で続ける。古さが 10 分になると、当番に通知する。
  - 中継と `recording-writer` の両方が指紋を失うと、そのセッションでは、終わるまで `snapshot` と `screenshot` を拒否する。

「AI に渡したブラウザが悪いページに乗っ取られたら、何を守れるか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確認した。モデルに入れていないのは、時間と量（5 秒、10 秒、4 MiB）、嘘を答えるホスト、一覧の配布が止まること、3 つ以上の部品が同時に止まること、画面の記録の中身、ファイルの受け渡し、1 つのセッションに 2 人がつなぐこと、東京へ戻す作業である。

## 2026-12-24：外した人が、古い招待で戻る穴の見直し

テナントのメンバーは、招待でだけ入る。外したメンバーが別の招待で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 外したメンバーが戻ってくる（DOC-580） | 招待が 2 通出る（管理者が 2 人いる）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外した時刻より前に作った招待では、戻れないようにする（[tenancy-and-access.md](tenancy-and-access.md) の 4.2 節） |

- **比べるのは、行を書く文の中でする。** 先に見てから書くと、見た後に外された人が戻った。
- **引き受けるもの**：外した人を戻すには、新しい招待が必要である。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：消えた失効と、辞めた人のエージェント

人の判断を待っていた 2 件を PM が決めた。

| 何が起きるか | 決めたこと |
| --- | --- |
| 東京を失って大阪へ移ると、最後の数分の失効が消える。「失効した」と答えたキーが、また使える（DOC-521） | 所有者が確認するまで、移る前のキーを止める（[tenancy-and-access.md](tenancy-and-access.md) の 4.5 節） |
| 会社の IdP で止めた人が、前に許したエージェントは、管理者がその人を外すまで動き続ける（DOC-522） | 許可の更新に、7 日以内の本人のサインインを求める（同 4.1 節） |

- **案に追加したこと**：
  - キーだけでなく、MCP の許可と、待っているクロールも止める。どれも、失効が残っていないことがある。
  - 移った後に作ったキーは、止めない。すべて止めると、作ったばかりのキーが動かず、壊れているように見えた。
  - 東京へ戻す時は、失うものがないので、確認を求めない。
  - サインインは、会社の IdP を通ったものだけを数える。本システムが覚えているサインインの続きや、許可の更新そのものを数えると、辞めた人のエージェントが動き続けた。
  - 日数は、案になかった。7 日を暫定値にした。
- **残る制限**：
  - 最後の数分に外した所有者も、「確認した」を押せる。
  - 辞めた人のエージェントは、最後のサインインから 7 日と、最後のトークンの 1 時間、走っているセッションの 6 時間までは動く。すぐに止めるには、管理者がその人を外す。
- **引き受けるもの**：所有者が確認するまで、仕事が止まる。週に 1 回もサインインしない人のエージェントは止まるので、人がいない間も動かすジョブには、API キーを使う。

起こりうる順番は、使い捨てのモデルですべて試した。キーは、通知するだけだと 43 通りのうち 9 で壊れ、現在の設計は 211 通りで壊れなかった。許可は、前の形だと 25,935 通りのうち 636 で壊れ、現在の設計は壊れなかった。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-589）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したテナントの削除が、そのまま行われる | 30 日の終わりが近い → 所有者が取り消す → 東京が止まり、取り消しは大阪に届かない → 誰も見ないうちに期限が来て、消える | 所有者へもう一度通知し、7 日たつまで、消すジョブを動かさない |

- **待ちの間は閉じているものでも、安全ではなかった。** 誰かが見れば気づくが、猶予の最後に取り消した時は、見る前に消える。
- **もう一度通知するだけでは、足りなかった。** 通知を読む前に、消すジョブが動く。
- 所有者は、もともと、大阪へ移った後にキーを確認する。ただ、確認する前に期限が来れば消えるので、消すジョブは別に止める。
- **残る制限**：通知を 7 日間に誰も読まなければ、消える。7 日は、この見直しで置いた値である。
- **引き受けるもの**：計画外の切り替え後、テナントの消去が最長 7 日延びる。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。猶予の最後の取り消しは、前の形で 17 通りのうち 3、通知するだけで 53 通りのうち 7 で壊れ、直した形は 45 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-25：行を返せない関数

テナントを決める前に行を引く関数が、行を返せない穴（DOC-607）を直すと決めた。Linear の題材で見つけ、同じ作りの題材を調べた。形は、Slack の題材の [data-model.md](../../../slack/docs/architecture/data-model.md) の 2.3 節と同じである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| どの API キーも通らない。締めと消去ジョブがテナントを見つけられない | 関数の持ち主を決めていないので、表の持ち主のまま作る → `FORCE` のために、関数の中でも RLS が効く → テナントを決める前で、設定がない → エラーになる | ログインできない専用ロール `tenant_resolver` を持ち主にし、関数が読む表だけに、すべての行を読む方針を付ける（[data-model.md](data-model.md) の 3.3 節） |

- **案に追加したこと**
  - GRANT を、関数が使う列だけにした。案は、表ごとの方針だけだった。表のすべてを渡すと、書き間違えた関数が、不要な列まで返せる。
  - CI が、関数を 1 つずつ、`app.tenant_id` のない接続から呼ぶ。マイグレーションは通り、関数もできるので、呼ぶまで気づけない。
- **採らなかった案**：`BYPASSRLS` を持つロールを持ち主にする。書き間違えた関数が、すべての表の、すべての行を読める。
- **決めずに残したもの**：関数の中で、表名にスキーマを付けること（DOC-612。次の節で決めた）。付けないと、呼んだ側が作った同じ名前の一時表を読む（ローカルの PostgreSQL 17 で確認した）。
- **残る制限**：関数の書き間違いまでは、DB が止めない。GRANT のある列なら、ほかのテナントの行も返る。
- **引き受けるもの**：関数が読む表か列を追加する時は、方針と GRANT も追加する。忘れると、CI で落ちる。

持ち主の穴は、順番の穴ではないので、使い捨てのモデルでは試していない。表の持ち主が持つ関数がエラーになり、専用ロールが持つ関数が行を返すことを、ローカルの PostgreSQL 17 の小さな表で確認した。本システムの表では、まだ試していない。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-25：関数が読む表と、呼べるロール

`SECURITY DEFINER` の関数を作るときの決まりを追加した（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-612）。関数を使う役割は、表にすでに書いてあった。それを実際に適用する方法がなかった。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 所有者の権限で動く関数が別の表を読む | 呼び出す側が同じ名前の一時表を作る → 関数を呼ぶ → 関数が一時表のほうを読む | 関数に `SET search_path = <スキーマ>, pg_temp` を付ける（[data-model.md](data-model.md) の 3.3 節） |
| 呼べるはずのないロールが関数を呼べる | 新しい関数を作る → `EXECUTE` は最初からすべてのロールにある → 権限のないロールが所有者の権限で行を読む | `EXECUTE` を `PUBLIC` から外し、使うロールだけに与える。作成と同じトランザクションで行う（同じ節） |

2 つの問題が起きることと、直した形では起きないことを、ローカルの PostgreSQL 17 で確認した。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：取り消した許可で出した、前のトークン

MCP のトークンに、どの許可で出したかを持たせた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-621）。規則は [tenancy-and-access.md](tenancy-and-access.md) の 4.1・4.5 節、表は [tenants-and-access.md](data-model/tenants-and-access.md) の 2.9 節にある。以前は、OAuth の手順を Slack の題材から引き継ぐとだけ書いていた。Slack も、同じ問題を 2026-12-25 に直している。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 前に渡したトークンが、また使える | 本人が許可を取り消す → 同じクライアントをもう一度許可する → 前のトークンで呼ぶ | トークンに `grant_id` を入れ、その行が有効な間だけ通す |
| 大阪へ移った後に、前のトークンがまた使える | 本人が許可を取り消す → 大阪にコピーされる前に東京を失う → 大阪では許可が残っているので、本人が許可し直すと同じ行を使う → 前のトークンで呼ぶ | 所有者が確認する前の許可し直しでは、移る前の行を取り消し、新しい行を作る |

- **案に追加したこと**：2 行目。`grant_id` を入れるだけでは、大阪で同じ行を使い回す時に防げなかった。もう 1 つ、セッションの `created_by_id` に `grant_id` を入れることにした。許可を取り消した時に、どのセッションを閉じるかを引けなかったためである。
- **採らなかった案**：人とクライアントの組ごとに番号を持ち、許可するたびに 1 つ増やす形。行の ID で足りる。
- **決めずに残したもの**：本人が取り消した許可を、所有者の確認だけで戻してよいか（DOC-627）。同じ人が許したほかのクライアントから、セッションを操作できるか（DOC-629）。どちらも、次の節で決めた。
- **残る制限**：取り消してから最長 30 秒は、呼び出しが通ることがある。確認した結果を使い回すためである。本人が最後の数分に取り消した許可は、所有者が「確認した」を押すと、また使える（次の節で直した）。

取り消し、許可し直し、大阪への切り替え、所有者の確認が起きるすべての順番を、使い捨てのモデルで調べた。人とクライアントの組で探す形は 85 通りのうち 29 通り、`grant_id` を入れても移る前の行を使い回す形は 7 通りで、前のトークンが通った。選んだ形で残るのは 4 通りで、どれも「残る制限」の 2 つ目に当たる。確認を本人が行う形にすると、0 になった。セッションを閉じる処理、30 秒の使い回し、Better Auth の実際の動きは、モデルにしていない。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：移った後の MCP の許可、セッションの持ち主、招待のメール

前の節で決めずに残した 2 件と、招待のメールの送り方を決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-626・627・629）。規則は [tenancy-and-access.md](tenancy-and-access.md) の 4.2・4.5 節と、[mcp-and-agent-safety.md](mcp-and-agent-safety.md) の 7 節にある。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 本人が取り消した MCP の許可が、また使える | 本人が許可を取り消す → 大阪にコピーされる前に東京を失う → 所有者が「確認した」を押す → 前のトークンが通る | 移る前の許可は、本人が許可し直すまで使えない |
| 別のクライアントが、ほかのセッションを操作できる | 本人が 2 つのクライアントを許可する → 片方がセッションを開く → もう片方が、その番号を指定して操作する | セッションを開いた許可と同じ許可のトークンだけを通す |
| 招待のメールを送れない | 招待を作る → アドレスもトークンもハッシュだけが残る → 送る処理は、宛先もリンクも分からない | アドレスは暗号化して持ち、トークンは招待の ID から作る |
| 招待を受け入れられない | リンクを開く → どのテナントの招待かが分からない → 行ごとの分離のため、招待の行が見えない | テナントを返す関数を 1 つ追加する |

- **案に追加したこと**：4 行目。テナントをまたぐ関数は、5 つから 6 つになった。関数の追加は、ほかの関数と同じく、セキュリティ担当の承認を待つ。
- **採らなかった案**：招待のリンクに `tenant_id` を入れる形。関数は増えないが、テナントを認証した主体から決めるという規則に、例外を作ることになる。
- **残る制限**：大阪へ移った後は、MCP を使う全員が、クライアントごとに 1 回ずつ許可し直す。取り消していない人も同じである。招待が使われるか切れるまで（最長 7 日）、相手のアドレスを暗号化して持つ。

1 行目は、前の節のモデルで、本人が確認する形を選ぶと 85 通りで起きないことを確認していた。2〜4 行目は文書を読んで見つけ、モデルにはしていない。招待のトークンの形は、Dropbox の題材のモデルで確認したものである。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：招待を受け入れられる人

招待を受け入れられるのは宛先の本人だけであることを、[tenancy-and-access.md](tenancy-and-access.md) の 4.2 節に書いた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-631）。データモデルには、`users.email_hash` を招待との照合に使うとあった。本文には、比べることも、違う時にどうするかも書いていなかった。

文書を読んで見つけた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 4 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-071、073、520、543）。

| 問い | 決めたこと |
| --- | --- |
| 大阪を主にした後も、切り離されただけの東京がブラウザを貸し続ける（DOC-520） | 東京は、主であることを 30 分確認できなければ止まる。大阪は、番号を上げてから 35 分待って書き込みを開ける（[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)） |
| CDP の命令 682 個の分類（DOC-071） | 危険が大きい 5 つを狭い側に倒した形を設計にする。人の見直しの順 1〜3 をセキュリティが承認するまで、本番で開けない（[cdp-gateway.md](cdp-gateway.md) の 4.3.1 節） |
| 期間の決まっていなかった行の保持（DOC-073） | 1 年・90 日・7 日の値を設計にする。法務の L5・L8・L9 の結論まで、本番で有効にしない（[ADR-0083](../decisions/0083-row-retention-where-undecided.md)） |
| ブラウザ全体が破られた時の、許可した送信先の外への持ち出し（DOC-543） | 「名前で見分けられる範囲で守れる」と書く。NFR-007 の 0 件も、見える名前と IP アドレスで数える（[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md)） |

- **案に追加したこと**：東京と大阪の間だけが切れた時のために、Ops の 2 人が東京の期限を 60 分ずつ延ばせるようにした。
- **採らなかった案**：番号を上げる前に、東京の入り口を閉じて確認する。東京の AWS の API が応答しないと、閉じたことを確認できない。
- **残る制限**：東京で走っていたセッションは、寿命まで続く。大阪に届くまで、`Close` も受け取れない。
- **確認が残っているもの**：命令の分類の見直し（セキュリティと Dev）と、法務の L5・L8・L9。どちらも、まだ行っていない。

東京と大阪の順番は、使い捨てのモデルで、時間を 7 つに区切り、間が 1 回切れて戻る場合までをすべて試した。今までの形は 32,439 通りのうち 20,658 で、東京だけが止まる形は 341,810 通りのうち 13,944 で、大阪で失効したキーが東京で使えた。大阪も待つ形では、69,644 通りで 1 つも起きなかった。モデルに入れていないのは、東京の期限を延ばす操作と、時計のずれである。ほかは、文書を読んで決めた。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
