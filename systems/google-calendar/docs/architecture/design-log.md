# Design log: Google Calendar

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-04：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。その後の領域の工程と統合の工程での変更は、下の「統合」の節にある。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも E1〜E12 の PoC・試験で覆りうる。

- **モバイル**：MVP はネイティブのアプリを作らず、Web の画面（スマートフォンの幅に対応）と、OS の標準のカレンダー（CalDAV）で覆う（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- **Web の画面のオフライン**：最近の範囲（前後 4 週）の読み出しだけ。オフラインでの書き込みは MVP で持たない（[ADR-0039](../decisions/0039-offline-read-cache-and-local-data.md)）。
- **リアルタイム**：WebSocket は「変わった」の合図だけを送り、中身は差分の同期で取る（[ADR-0005](../decisions/0005-change-log-and-sync-tokens.md)）。
- **会議室の二重予約**：会議室の予約の行（`resource_bookings`）に、会議室と時刻の区間の `btree_gist` の排他の制約を付ける（[ADR-0019](../decisions/0019-room-booking-rows-and-recurring-acceptance.md)）。
- **検索**：S1 は Aurora の `pg_bigm` で、新しい部品を足さない（[ADR-0034](../decisions/0034-search-pg-bigm-acl-aware.md)）。
- **リマインダーの時計**：Aurora の計画の表と、シャードごとのメモリーのタイマーホイール（[ADR-0029](../decisions/0029-reminder-clock-buckets-and-timer-wheel.md)）。EventBridge Scheduler の 1 回ごとのスケジュールは採らない。
- **CalDAV の認証**：OAuth 2.0 の Bearer と、CalDAV 専用のアプリ用のパスワードの Basic 認証。ログインのパスワードは CalDAV に使わない（[ADR-0035](../decisions/0035-accounts-auth-library-and-credentials.md)。本家との意図した違い。1.4 節）。
- **Webhook の通知の期限**：既定 7 日、最大 30 日。自動の更新はしない。中身を入れず、`<Brand>-*` のヘッダーと署名を付ける（[ADR-0028](../decisions/0028-push-channels-signed-webhooks.md)）。
- **ICS の購読**：既定 6 時間ごと、条件つきで取る。1 回 10 MiB・予定 5 万件まで（[ADR-0025](../decisions/0025-ics-subscriptions-both-directions.md)）。
- **上限**：タイトル 1,024 文字、説明 64 KiB、直接の参加者 1,000 人、グループの展開 10,000 人、1 つの予定オブジェクトの上書き 1,000 件・RDATE 1,000 件・EXDATE 5,000 件、リマインダーは参加者ごとに 5 件・0〜40,320 分（本家の API と同じ。[Events resource](https://developers.google.com/workspace/calendar/api/v3/reference/events)、2026-10-04 に確認）。
- **祝日**：「日本の祝日」をシステムの公開のカレンダーとして配る。法の規則からの生成を正にし、内閣府の CSV を照合に使う（[time-zones-and-holidays.md](time-zones-and-holidays.md) の 9 節。CSV の利用の条件は法務の L7）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。iCalendar の `PRODID` は `-//<Brand>//Calendar//JA`。

## 2026-10-04：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。

- **テナントをまたぐ経路**：[ADR-0004](../decisions/0004-tenancy-and-rls.md) に、経路の許可リスト（X1 iTIP の配送、X2 空き時間、X3 共有のカレンダーの読み出し、X4 共有のカレンダーへの書き込み、X5 リマインダーの時計、X6 入口の解決、X7 tzdb の影響の探し、X8 個人から組織への移り、X9 SLI の集計、X10 Relay の outbox の読み出し、X11 ICS の購読の取得の予定）と、RLS の外の表の一覧を置いた。題材の `AGENTS.md` も同じ一覧を指す。CI は、`tenant_id` と FORCE RLS のない表、`BYPASSRLS` のロール、`SECURITY DEFINER` の関数を、この一覧と照らす。X4 は `release.cross-tenant-shared-writes` の裏で、有効にするのはテックリードの確認の後。
- **`SEQUENCE` を上げる変更**：RFC 5546 の 2.1.4 節の項目（DTSTART・DTEND・DURATION・RRULE・RDATE・EXDATE・STATUS）と TZID に、場所と参加者の削除を足したもの。[ADR-0006](../decisions/0006-organizer-and-attendee-copies.md) の一覧を [ADR-0014](../decisions/0014-itip-state-transfer-and-sequence.md) に揃え、内部の新旧の鍵を `(SEQUENCE, 主催者のバージョン)` と書き直した。
- **RFC との意図した違い**：[ADR-0007](../decisions/0007-interop-standards-scope.md) の 1 つの表（D1〜D6）にまとめた。存在しない時刻をずらす（RFC 5545 の 3.3.10 節と違う）、S/MIME を必須にしない（RFC 6047 の 2.2.2 節と違う）、`RANGE=THISANDFUTURE` を 1 回分にする、`SCHEDULE-AGENT=CLIENT` を中の参加者に当てない、DTSTART を最初の回にする、参加者の EXDATE を辞退にする。本家との意図した違いは 1.4 節の表。
- **tzdb の切り替えと会議室**：採用は AppConfig の `tzdata.active_version` の一度の切り替え（[ADR-0049](../decisions/0049-tzdata-rollout-and-schema-change-ordering.md)）。切り替えの完了から、影響するゾーンの会議室の予約の行と予約ページの区間の計算し直しの完了までを「切り替えの窓」とし、窓の中で排他の制約が新旧のバージョンの区間を比べることを [ADR-0002](../decisions/0002-time-representation.md) の原則の唯一の例外にした。重なりは後から承諾したほうを「要確認」、旧のバージョンの区間とだけ重なった辞退は窓の終わりに判定し直す（[ADR-0012](../decisions/0012-tzdb-update-recompute-and-propagation.md) の注記）。runbooks の採用の手順の 2・5 を書き直し、[tzdb-update.md](../runbooks/tzdb-update.md) にした。
- **`object_version` の意味**：展開の索引の行の `object_version` は「その行が最後に変わった予定オブジェクトのバージョン」で、照合はバージョンでなくその場の展開との比べで行う（[ADR-0010](../decisions/0010-occurrence-index-maintenance.md)）。[ADR-0003](../decisions/0003-recurrence-storage-and-expansion.md) に反映し、索引の書き込みを「差分だけ」に直した。予定オブジェクトのバージョンは `SEQUENCE` の元ではない。
- **1.2 節の絵**：CalDAV を CloudFront の後ろから外し、WAF つきの ALB（`alb-dav`）にした（[ADR-0043](../decisions/0043-accounts-network-ingress-and-service-placement.md)）。
- **展開・権限の不具合の戻し**：`release.recurrence-*`（events-and-recurrence の 10 節）と `release.policy-*`（sharing-and-acl の 11 節）の案をやめ、前のイメージへのロールバックにした。展開・時刻・権限の規則はフラグにしない（[runbooks/README.md](../runbooks/README.md) の 3 節、`AGENTS.md`）。
- **トークンだけを取る口**：`POST /v1/sync` に `tokensOnly` を足した。Web の画面はトークンを先に取り、次に窓の範囲の問い合わせをする（[api-and-push.md](api-and-push.md) の 4.6 節、[ADR-0026](../decisions/0026-public-rest-api-shape.md)・[ADR-0038](../decisions/0038-web-calendar-rendering-and-local-expansion.md) の注記）。
- **CalDAV の認証の失敗**：アカウントの全体を止めない。形の合わないものは数えず、取り消した・期限切れのアプリ用のパスワードはパスワードごと、合わないものは（IP, アカウント）の組ごと、全体は IP ごとに数え、超えた単位だけを止める（[sync-and-caldav.md](sync-and-caldav.md) の 6.7 節、[security.md](security.md) の CD2、[ADR-0043](../decisions/0043-accounts-network-ingress-and-service-placement.md) の注記）。
- **アラート**：tzdb の未採用、AppConfig のバージョンの不一致（タスクの間と東京・大阪）、変更のログの欠け、SLI の集計の欠け、シークレットスキャンの通知を [runbooks/README.md](../runbooks/README.md) の 4 節に足した。
- **リマインダーの送信の記録の鍵**：（利用者, 予定オブジェクト, `recurrence_id`, 方法, 分, 回の開始）。バージョンは鍵に入れない（[ADR-0030](../decisions/0030-reminder-planning-horizon-and-replan.md)）。1.3 節 C、`AGENTS.md`、[ADR-0046](../decisions/0046-sli-from-ledgers-and-delivery-tracing.md) を揃えた。保持は 35 日（[ADR-0042](../decisions/0042-audit-log-and-data-lifecycle.md)）に揃えた。発火は `reminder-scheduler` が行い、notifier は送るだけ（[capacity.md](capacity.md) の 3.3 節と [ADR-0047](../decisions/0047-time-shaped-capacity-and-calendar-write-admission.md) を [ADR-0029](../decisions/0029-reminder-clock-buckets-and-timer-wheel.md) に揃えた）。
- **SCIM**：MVP に含め、E4 の最後の Story として SSO の後に `release.scim` の裏で出し、GA の前に消す（[intent.md](../intent.md)、[roadmap.md](../roadmap.md)、[accounts-and-orgs.md](accounts-and-orgs.md) の 12 節、[ADR-0036](../decisions/0036-org-domains-sso-and-scim.md)）。
- **CalDAV の Basic 認証**：本家は受けない。本システムは CalDAV だけのアプリ用のパスワードで受ける。本家との意図した違いとして 1.4 節と [ADR-0035](../decisions/0035-accounts-auth-library-and-credentials.md) に書いた。
- **長く残すフラグ**：`release.*` は 100% の後 30 日で消す規則の例外を、[runbooks/README.md](../runbooks/README.md) の 3 節の一覧にした（`release.admin-event-access` は法務の L8 の結論まで、`release.cross-tenant-shared-writes` はテックリードの確認まで）。フラグの名前は `release.*` を kebab-case、`ops.*` を snake_case にした。
- **数値の揃え**：CalDAV の `PUT` の本文は 1 MiB（`max-resource-size`。XML の要求は 2 MiB。[ADR-0040](../decisions/0040-untrusted-calendar-input-gate.md) を直した）。ICS の購読の取得は約 17 万の URL・8 件/秒（capacity を直した）、取得は全体 30 秒・解析は 10 秒（security の SS4 を直した）。アプリ用のパスワードの照合の写しは 60 秒（capacity を直した）。会議室の `booking_seq` は `resources` の列（free-busy の `rooms` を直した）。
- **名前の揃え**：監査の表は `tenant_audit_events`・`platform_audit_events`、管理者の閲覧の許可は `admin_access_grants`（sharing-and-acl の `org_admin_audit` を直し、sharing-and-acl の 10 節を [ADR-0037](../decisions/0037-admin-roles-delegation-and-event-access.md) の「フラグの裏に仕組みを作る」に揃えた）。runbook の名前は [runbooks/README.md](../runbooks/README.md) の 4 節の一覧に揃えた（`tzdata-update.md` → `tzdb-update.md`、提案の別名をまとめた）。
- **品質と運用**：各領域の文書の「quality.md・runbooks・data-model への項目」を反映した。[quality.md](../quality.md) に Epic ごとの決定表と性質の一覧、漏れの経路の表の行、DR の訓練の合格基準を足した。runbooks の手順を、作ったもの（4 つ）と計画のものに分けて一覧にした。表と置き場所の索引は [data-model.md](data-model.md)。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限は各 ADR と runbooks の 2 節。保持の期間は [ADR-0042](../decisions/0042-audit-log-and-data-lifecycle.md) の表。負荷のモデルは [capacity.md](capacity.md) の 1 節。表と置き場所は [data-model.md](data-model.md)。
- **検証の工程での直し（2026-10-04）**：公式の資料を取得し直して、次を確かめ・直した。SES の受信は東京（`ap-northeast-1`）と大阪（`ap-northeast-3`）の両方にある。CloudFront の許すメソッドは 3 つの組から選び、`PROPFIND`・`REPORT` を含まない。ALB の規則は独自の HTTP のメソッドを条件に書ける。Aurora PostgreSQL 18（18.3・18.4・18.6）に `btree_gist` 1.6・`pg_bigm` 1.2・`pg_partman` 5.x がある。SES の受信の S3 への保存は 40 MB まで、Object Lock の既定の保持のあるバケットに書けない。本家の CalDAV は Basic 認証を 401 にする。本家の API の割り当て（1 分 10,000・600）は 2026-05-01 から新しいプロジェクトに当たる。本家の外部への約 2,000 件は「参加者にメール」の機能の数で、外部への招待は短い期間に 10,000 件（ADR-0015 の書き方を直した）。会議室の繰り返しの「半分以上・8 回以下」、グループの招待の 100,000 人と 200 人で 24 時間、予約ページの最短の予告 4 時間、Workspace の SLA の 99.9%、空き時間の照会の 50・100、RFC 5546 の 2.1.4・2.1.5 節、RFC 6047 の 2.2.2 節（S/MIME が MUST）を確かめた。tzdb のリリースには GPG の署名（`.asc`）がある（未検証を外した）。内閣府の CSV は 1955〜2027 年で、ページに利用の条件の記載はない（法務の L7 のまま）。`@better-auth/scim` の告知（1.7.0 で修正）を足した。リマインダーの終日の例（夏時間をまたがない例になっていた）を直した。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-04：データモデル

データモデルの完全版を [data-model.md](data-model.md) と [data-model/](data-model/) に作り、形（表・列・キー・索引・分割・保持）の正本をそこへ移した。領域の文書の「data-model への項目」は提案の記録として残す。名前と列の食い違いの解き方は [data-model.md](data-model.md) の 7 節（D-1〜D-32）にある。ADR の決定は変えていない。主なものは次のとおり。

- **回の識別子と系列**：`recurrence_id` は壁時計の時刻の文字列で、系列の全体は `''`（主キーに入れるため NULL にしない）。
- **展開の索引**：`(event_object_id, recurrence_id)` の一意は、月の分割の表なので DB で強制せず、カレンダーのロックの中の差分の書き込みと照合で守る。`hidden`・`cancelled` の写しと取り消した予定は行を持たない。
- **排他の制約の表は分割しない**：`resource_bookings`・`booking_reservations` は、時刻の区間の排他の制約を分割した表に作れないので、過去の行を毎日のジョブで消す。
- **リマインダーの送信の記録**：回の開始の日（`occurrence_on`）で分割し、日をまたぐ重複も一意の鍵で捨てる。受け手は利用者か予約（`recipient_id`）。
- **`sync_epoch`**：全体の 1 つの値（`platform_state`）だけ。テナントの移りは、カレンダーの `floor_seq` を上げて古いトークンを 410 にする。
- **アカウント**：Better Auth の既定の名前（`auth.user` ほか）。`auth.user` にテナントと利用者の ID を足す。確認したドメインは `principal_directory` に `@<domain>` で入れ、ログインの入口で SSO の組織を決める。

## 2026-10-04：データモデルの工程で見つけたテナントをまたぐ経路

[ADR-0004](../decisions/0004-tenancy-and-rls.md) の許可リスト（当時 X1〜X9）にない、テナントをまたぐ処理が 4 つ見つかった。PM の方針（法務の判断が要らないものは推奨の案で進める）により、推奨の案で決め、ADR-0004 に注記つきで反映した。題材の `AGENTS.md`、[security.md](security.md)、[data-model.md](data-model.md) の 5 節も揃えた。

| # | 処理 | 決定 | 採らなかった案 |
| --- | --- | --- | --- |
| 1 | Relay が全テナントの `outbox` を読む | 経路 X10。`relay` のロールにだけ、`outbox` の `SELECT`・`DELETE` を全テナントで許す専用の RLS のポリシーを付ける。`outbox` は iTIP の本文（予定の中身）を持つので RLS の外の表にしない | `outbox` を `ops` に置き、本文を S3 に出して行を ID だけにする（書き込みが S3 を待つ） |
| 2 | OAuth のトークン（API・CalDAV の Bearer）と予約の管理のリンク（`/m/<token>`）からテナントを決める | X6 の入口に足し、解決の表 `ops.oauth_token_directory`（`token_hash` → `tenant_id`、期限）と `ops.booking_manage_directory`（`manage_token_hash` → `tenant_id`・`booking_id`）を足す | トークンの形にテナントを埋める、管理のリンクを `/p/<slug>/m/<token>` にする |
| 3 | ICS の購読の取得の予定（`next_fetch_at`）を全テナントから探す | 経路 X11。X5 と同じ形の `ops.ics_fetch_schedule`（購読の ID・テナント・次の取得の時刻・状態だけ）を足し、`ics_scheduler` のロールで読む | 全テナントを順に回す保守のジョブで 5 分ごとに回す（30 万テナントで重い） |
| 4 | テナントをまたぐ共有のカレンダーの既定のリマインダーの購読者（`calendar_list_reminder_subscribers`）を、カレンダーのテナントに書く | 経路を足さず、X4（`shared_calendar_access`）で書く。`release.cross-tenant-shared-writes` が無効の間は、テナントをまたぐ共有のカレンダーの既定のリマインダーを計画しない | 購読者を見る人のテナントに置き、計画のジョブが毎時に X3 で読みに行く |

- あわせて、S2 のディレクトリのクラスタの表（`tenant_directory`、`account_directory`）を ADR-0004 の RLS の外の表の一覧に載せた（S1 では作らない）。
- 予約者の個人情報の暗号文の鍵は、[ADR-0041](../decisions/0041-encryption-keys-and-secret-storage.md) の秘密の持ち方の表に足した（`app-secrets`、暗号化のコンテキスト `booking-pii`）。

持ち越し（法務、計測・PoC・選定・確認で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L10） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| 展開の索引の行の数と書き込みの量、1 カレンダーの書き込みの上限（50 件/秒）、Aurora の writer の大きさ | E2 の前の `occurrence-index-poc`・`calendar-write-throughput-poc`、E12 の負荷試験 |
| 繰り返しの展開の参照の実装（libical か、多数決か）と、存在しない時刻・DTSTART の扱いの違い | E2 の着手前の `recurrence-reference-survey` |
| 会議室の排他の制約の書き込みの速さ、空き時間のキャッシュの冷たいときの速さ | E6 の前の `room-exclusion-poc`・`freebusy-poc` |
| 毎時 0 分の集中での scheduler と notifier の数、Web Push の送信の時間 | E9 の前の `reminder-burst-poc` |
| 検索の索引の大きさ（160〜240 GB の見込み）と更新の量、S2 で専用の基盤へ移すか | E11 の前の `search-bigm-poc`、[search.md](search.md) の 8 節の基準 |
| 共有のカレンダーへのテナントをまたぐ書き込み（X4）を有効にするか | テックリードの確認。認めなければ組織の外・個人どうしの上限を `reader` にする |
| tzdb の切り替えの窓の長さ（`Asia/Tokyo` の最悪の量）、計算し直しの 5,000 件/秒が同期に耐えるか | E12 の `tzdata-update-drill` |
| 信頼する tzdb の署名の鍵の指紋 | E3 の `tzdata-package` |
| CalDAV のクライアントの振る舞い（507 の続き、`Schedule-Tag`、`limit-recurrence-set`、届いた VTIMEZONE を使うか、ポーリングの間隔）、Thunderbird の自動化 | E8 の相互運用の試験と `caldav-client-lab`（**未検証**） |
| 外部のカレンダーが受け口の ORGANIZER へ返事を送るか、`SENT-BY` の表示、転送で DKIM が壊れる割合と ARC | E5 の相互運用の試験と、その後の計測（**未検証**） |
| Web Push の配信のサービスのホスト名の許可リスト、iOS の PWA での Web Push の条件 | E9 の `web-push`（**未検証**） |
| ブラウザごとの `compositionend` と `keydown` の順序 | E7 の `ime-guard` の手動の確認の表（**未検証**） |
| CloudFront の標準のログで URI の経路を外せるか | E8 の `ics-publish`（**未検証**） |
| `BUSY` で RRULE を返すことの是非 | E4 のセキュリティのレビュー |
| SES の送信で TLS を必須にするか、送信の率の引き上げの上限（S2 の 1 万通/秒） | E5 の `imip-outbound`、S2 の前に AWS に確かめる（**未検証**） |
| 予約ページで空きを確かめる他のカレンダーとの同時の書き込み、WAF だけでボットを止められるか | E10 の後の計測 |
| `RANGE=THISANDFUTURE` を受け付けるか | `range_ignored` の件数を見て、MVP の後に決める |
| S2 のテナントの移動の方式、S3 で CalDAV のクライアントがリダイレクトを覚えるか | S2・S3 の着手の前に別の ADR（**未検証**） |
| データモデルの持ち越し（[data-model.md](data-model.md) の 8 節） | テックリードとセキュリティの担当。E1・E4・E10 の spec の前 |
| 本家の振る舞いで未確認のもの（「これ以降」の表し方、同期のトークンの有効の期間、ICS の購読の間隔、繰り返しの回の上限、存在しない時刻の扱い、チャネルの期限、内部の保存の形） | 公式の資料で確かめられなかった。未検証のまま、本システムの値を使う |

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「国が時刻の規則を変えても、その街の 9 時の会議は 9 時のままである。会議から作ったもの（回の一覧、リマインダー、空き時間、会議室、招待、端末の写し）も、同じ新しい時刻にそろう」とした。この約束がどの順番で壊れるかだけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 系列の最後の回が消える。端末で動かした回が 2 つに見える（DOC-282） | 主催者が「これ以降」で系列を分ける → 国が夏時間をやめ、新しい規則に切り替わる → 回だけが 1 時間動き、UTC で持つ終わり（`UNTIL`）の外に出る。または、端末が 1 回を動かす → サーバーが新しい規則に切り替わる → 古い規則で書いた UTC の `RECURRENCE-ID` が届き、どの回にも当たらない | 系列の終わりも壁時計の時刻で持ち、壁時計の時刻で比べる。外から来た UTC の値は、送り手の規則、今の規則、ほかのバージョンの順に読んで、どの回かを決める（[events-and-recurrence.md](events-and-recurrence.md) の 3.3・4.1・6.2 節、[ADR-0008](../decisions/0008-recurrence-expansion-semantics.md)、[ADR-0013](../decisions/0013-external-timezone-definitions.md)） |
| 動かした 1 回だけが、古い規則のまま残る（DOC-283） | 1 回だけを別の国のタイムゾーンへ動かす → その国の規則が変わる → 計算し直しのジョブが、系列のタイムゾーンだけを見て対象から外す。完了の確認も同じ条件で数えるので、残りは 0 件に見える | 対象は、マスターか上書きのどれかが当たる予定にする。系列の終わりより後ろへ動かした回も含める。完了も同じ一覧で数える（[time-zones-and-holidays.md](time-zones-and-holidays.md) の 6.3 節、[ADR-0012](../decisions/0012-tzdb-update-recompute-and-propagation.md)） |
| 規則のバージョンを戻すか飛ばすと、予定が古い規則のまま残る（DOC-284） | 新しいバージョンに切り替える → 前へ戻す → もう一度切り替える。計算し直しの記録の鍵が 2 つのバージョンの組なので、2 回目は「済み」とみなされる。または、1 つ飛ばして上げる → 間のバージョンで変わった国が、対象に入らない | 切り替えのたびに、実際に替わる 2 つのバージョンを比べ、変わったタイムゾーンの行を残してから値を変える。行は、大阪で読めるまで待つ。計算は、いつも今のバージョンで行う（同 6.3 節、[ADR-0049](../decisions/0049-tzdata-rollout-and-schema-change-ordering.md)、[tzdb-update.md](../runbooks/tzdb-update.md)） |
| 重なっていない会議室の予約が「要確認」になり、その時間を後から来た人に取られる（DOC-285） | 続けて並んだ 2 つの会議が、同じだけ動く → ジョブが 1 つ目を動かす → まだ動いていない 2 つ目に当たる。2 つ目が動いた後も、だれも戻さない。予約ページでは、当たった予約を直せないまま止まる | 1 つの会議室（予約ページは持ち主 1 人）の予約を、まとめて置き直す。「要確認」の時間には新しい予約を入れず、空いたら承諾に戻す（[ADR-0012](../decisions/0012-tzdb-update-recompute-and-propagation.md) の「切り替えの窓」、[rooms-and-resources.md](rooms-and-resources.md) の 8 節、[booking-pages.md](booking-pages.md) の 6.3 節） |
| 7 日先の端のリマインダーが、鳴らない（DOC-286） | 毎時のジョブが、7 日先の 11:00 まで計画する → 10:30 に予定が動き、その予定の計画を 7 日先の 10:30 まで作り直す → 次のジョブは 11:00 から足す。10:45 の分は、だれも計画しない | どちらも同じ端（7 日と 1 時間先）まで書く。ジョブは、どこまで書いたかの印を持ち、遅れても飛んでも、そこから足す（[reminders-and-notifications.md](reminders-and-notifications.md) の 5.2・5.3 節、[ADR-0030](../decisions/0030-reminder-planning-horizon-and-replan.md)） |
| 取り消した回が、返事でよみがえる（DOC-287） | 主催者が 1 回を取り消す → 知らせが届く前に、参加者がその回を承諾する → 返事が届き、その回の上書きを作る | もうない回への返事は捨て、最新の招待を送り直す（[invitations-and-itip.md](invitations-and-itip.md) の 5.4・6.2 節、[ADR-0014](../decisions/0014-itip-state-transfer-and-sequence.md)） |
| 参加者が見ていない日時に、承諾がつく（DOC-288） | 主催者が 1 回を動かす → 知らせが届く前に、参加者が系列を承諾する → 系列の返事が、動かした回の「未回答」を消す。または、後から送ったタイトルだけの変更が先に届き、参加者は返事を求められない | 動かす前の返事では、その回の「未回答」を消さない。招待には、出欠を最後に戻した番号を入れる。参加者の写しは、それより古い返事を「未回答」に戻す（同 6.2・6.3 節、[ADR-0014](../decisions/0014-itip-state-transfer-and-sequence.md)） |
| 大阪へ切り替えた後、端末と外部の参加者が、消えた時刻を持ち続ける（DOC-289） | 主催者が会議を動かす → 端末が読み、外部の参加者にメールが届く → 大阪に写る前に東京を失う → 別の人がタイトルを変え、失った変更と同じ番号が付く。端末は「変わっていない」とみなし、外部の参加者には何も届かない | 切り替えの後の番号は、前に出した番号より先へ跳ばす。外部へのメールは、元の予定が大阪で読めてから送る（[ADR-0044](../decisions/0044-disaster-recovery-and-calendar-side-effects.md)、[data-model.md](data-model.md) の 2.6 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |

- **壁時計で持つものと、UTC で持つものが混ざっていた。** 会議の時刻は壁時計で持っていたのに、系列の終わりと、端末から届く回の識別子は UTC のまま比べていた。規則が変わると、片方だけが動く。
- **途中の姿を、結果とみなしていた。** 会議室の予約は、1 件ずつ動かす途中の重なりで「要確認」になった。返事は、主催者の変更と入れ違っただけで、新しい日時への答えとみなされた。
- **確かめる側が、直す側と同じ条件で数えていた。** 対象から漏れた予定は、残りの数にも入らず、0 件と出た。残りは今も対象の条件で数えるので、条件の漏れは、条件を使わない毎時の索引の照合（[events-and-recurrence.md](events-and-recurrence.md) の 9.5 節）で見つける。
- **足した条件は、1 つずつ外して試した。** どれも、外すと壊れる順番があった。
- **採らなかった案**：
  - 外から来た UTC の値を、今の規則だけ、または送り手の規則だけで読む。どちらにも、壊れる順番が残った。
  - 会議室の予約を 1 件ずつ動かし、最後に「要確認」だけを見直す。見直す前に、後から来た予約がその時間を取った。
  - 排他の制約の確かめを、コミットまで遅らせる。本当に重なる予約が 1 組でもあると全体が失敗し、どちらを「要確認」にするかが決まらない。
  - 計算し直しの行を、大阪に届くのを待たずに残す。東京を失うと、大阪は新しい規則で動くのに、計算し直す仕事が残っていない。
  - ETag に切り替えの回を入れる。切り替えの直後に、すべての端末がすべての予定の本文を取り直す。
- **あわせて直したもの**（文書どうしの食い違い。モデルは作っていない）：
  - `epoch` は全体で 1 つの値（[data-model.md](data-model.md) の D-11）なのに、カレンダーごとに上げると書いた所が 2 つあった。カレンダーの `floor_seq` を上げる形にした（[infrastructure.md](infrastructure.md) の 6.4 節、[incident-response.md](../runbooks/incident-response.md)）。
  - 消した予定は 30 日残り、同じ UID の行を作れない。CalDAV の `PUT` は新しい行を作ると書いていたので、予定を別のカレンダーへ移してから戻すと、書き込みが失敗する。ごみ箱の行を戻す形にした（[data-model.md](data-model.md) の 2.8 節、[sync-and-caldav.md](sync-and-caldav.md) の 6.4 節）。

- **後から直した 3 つ**（同じ日。どれも使い捨てのモデルで確かめた）。どれも、Valkey が空から始まる時と、東京へ戻す時の穴である：
  - Webhook の通知が、黙って止まった。Relay は、経路のあるカレンダーの集合を Valkey に持つ。空になると、どのカレンダーも「経路がない」と読まれた。集合がそろっている印を足し、印がなければ全部を流す（DOC-338）。**この直し方は足りず、同じ日にもう一度改めた**（下の「Webhook の経路と待ちの見直し」）。
  - 取り消したセッションが、また使えた。取り消しの一覧も Valkey にあり、空になると「取り消されていない」と読まれた。一覧にないことだけで通さず、資格の行かその 60 秒の写しも確かめる（[accounts-and-orgs.md](accounts-and-orgs.md) の 5 節。DOC-339）。
  - 東京へ戻した後、会議室の空き時間が、最大 7 日の間、古いまま見えることがあった。会議室の番号は `dr_epoch` で跳ばないので、東京に残った写しと番号が重なる。東京の Valkey を空にしてから使う（[disaster-recovery.md](../runbooks/disaster-recovery.md)。DOC-340）。予約そのものは DB の制約が決めるので、二重の予約にはならない。

国が夏時間をやめた時の 1 つの会議のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確かめた。モデルに入れていないのは、1 日に 2 回ある系列で間隔が規則のずれと同じ場合、存在しない時刻と 2 回ある時刻、2 回続いた切り替えと会議室の置き直しの組み合わせ、グループと主催者の変更、外部のカレンダーの振る舞い、検索と ICS の購読である。速さと費用も確かめていない。増えるのは、会議室 1 つ分をまとめて置き直す間の待ちと、外部へのメールが大阪を待つ時間である。E6 の `room-exclusion-poc` と E5 で測る。

## 2026-12-24：Webhook の経路と待ちの見直し

同じ日に足した「集合がそろっている印」（DOC-338）では、足りなかった（DOC-373）。Valkey は 3 つのシャードに分かれ、印と集合は別のシャードにありうる。経路を作り、集合に足す → 集合のあるシャードの主が替わり、最後の書き込みだけが消える → 印は残っている → 予定が変わっても「経路がない」と読まれ、通知が止まる。

集合そのものをやめ、経路があるかを DB の索引で見る形に改めた。あわせて、送りの待ちも Valkey から経路の行に移した。待ちを失うと、変更の少ないカレンダーでは、次の変更まで受け手が気づかない（[api-and-push.md](api-and-push.md) の 7.3 節）。

- **採らなかった案**：
  - 集合に先に足してから DB に書き、5 分ごとのジョブが、足りなかった経路の受け手に 1 回知らせる。全部の順番で持ちこたえたが、写しと印とジョブが要る。DB を引くほうが部品が少ない。
  - 待ちを、行の 1 つの印（真偽）で表し、送り終えたら消す。送っている間に来た変更が、印と一緒に消えた。
- **あわせて直した 2 つ**（同じ日）：
  - 送り係は DB に触れない場所（egress）にいるのに、経路の行を読み書きすることになっていた。テナントをまたいで経路を探す入口も、許可リストになかった（DOC-375）。DB の側の仕事を `worker-push` に分け、[ADR-0004](../decisions/0004-tenancy-and-rls.md) に X12 を足した。2 つに分けると、準備の後に止まった依頼が消える順番ができる。送りの行に、準備の時に読んだ番号と、1 分後の「出し直す時刻」を入れた。
  - 予定の変更の通知も、2 分のまとめの待ちが Valkey だけにあった（DOC-376）。`notifications` の行に移した。モデルにすると、取り消しの後に「移動しました」が届く順番も見つかった。先に行を締めてから送り、送る直前に写しを読む（[reminders-and-notifications.md](reminders-and-notifications.md) の 8 節）。
- **引き受けるコスト**：全部の変更が SQS と振り分けを通る。ピークで、SQS への要求が 1 秒 750、DB の索引の引きが 1 秒 7,500（見積もり。測っていない）。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、組織の利用者の停止に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 管理者が止めた利用者が、また入れる（DOC-527） | 管理者が止める → IdP が、いつもの照合で `active=true` を送る | 管理者の停止と IdP の停止を、別の時刻で持つ。それぞれが自分の印だけを消す（[accounts-and-orgs.md](accounts-and-orgs.md) の 12・15 節、[ADR-0036](../decisions/0036-org-domains-sso-and-scim.md)） |
| 移りを待つ間に止めた人が、有効になる（DOC-528） | SCIM が `pending` の利用者を作る → 管理者が止める → 本人が、個人のアカウントの移りに同意する | 移りが済んだ時も、2 つの印から状態を求める（同じ文書の 15 節） |

- **採らなかった案**：
  - 止めた側を 1 つだけ覚え、その側だけが解ける。後から重ねた停止が残らず、先の側が解くと入れた。
  - SCIM をやめた時に、IdP の印を消す。止めた人が、その時に全員戻った。消さずに誰も外せないままにすると、戻したい人を戻せなかった。
- **引き受けるもの**：両方が止めた人を戻すには、両方が解く必要がある。画面に、どちらが止めているかを出す。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、テナントの移動に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 解約の手続きの間のテナントが開き、期限が来ても消えない（DOC-548） | 解約を頼む → クラスタの移動が、書き込みを止める → 移動が終わり、`active` と書く | 移動の終わりに、`suspended_at` から状態を求め直す（[data-model/tenants-accounts-and-orgs.md](data-model/tenants-accounts-and-orgs.md) の 2.1 節、[ADR-0045](../decisions/0045-stage-up-criteria-tenant-sharding-and-cells.md)） |

前の文書は、移動の終わりに何を書くかを決めていなかった。消去のジョブは `suspended` のテナントだけを探すので、`active` と書くと、だれも見つけない。移動は S2 からの機能で、方式は別の ADR で決める。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：削除の知らせと、外した人の戻り道の見直し

待ちのある削除を本人が知れるかと、管理者が外した人が、ほかの道で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない削除で、予定が全部消える（DOC-572） | 乗っ取った者が、個人のアカウントの削除を依頼する → 7 日たつ → 消える。その間、だれにも知らせない | 依頼の時と、消す 1 日前に、メールとブラウザの通知で知らせる。「自分ではない」でログインが止まり、猶予が過ぎても消さない（[accounts-and-orgs.md](accounts-and-orgs.md) の 5 節） |
| 止めた後に、戻す手順がない（DOC-579） | 本人が「自分ではない」と言い、ログインを止める → どの順で何を見直すかが、どこにもない → 先にログインを開ける → 足されたパスキーで、また入られる | 止めた印を `status` とは別に持つ。生きているものを全部見直し、最後に開ける（[security.md](security.md) の 12 節） |
| 管理者が削除した人が、戻ってくる（DOC-576） | 管理者が利用者を削除する → 30 日たち、行が消える → 会社の IdP の次の同期か、その人のログインが、新しい利用者を作る | 外した人の印を、行を消した後も `removed_users` に残す。管理者の招待でだけ戻す（同 15 節） |

- **印を行に付けるだけでは、足りなかった。** 30 日の後に行が消えると、印も一緒に消えた。
- **採らなかった案**：どの場合にも、管理者の印を付ける。会社が退職の手続きをした後に、管理者が片付けとして外した人が、雇い直しても入れなかった。IdP の印が先にある時は、管理者の印を付けない。
- **書いた後に、もう一度見る。** 先に見てから作るだけだと、見た後に外された人を、作り直した。見ている間に行が消えた人も、同じになる。
- **招待にも、古いものがある。** 招待を送る → 使わないまま、会社のログインで入る → 管理者が外す → 前の招待を開くと、戻れた。外した後に送った招待だけを受ける。止めてから外した人もいるので、止めた時刻だけでなく、外した時刻とも比べる。30 日後に残す `removed_users` の時刻も、行を消した時刻ではなく、外した時刻にする。
- **戻す順は、ほかの題材と同じにした。** 前の回に、Dropbox・Figma・Linear で試した形である。途中だったログインが、戻した後に使えるセッションを残さないように、作る時に、止めた印と使った手段も見る。
- **残る制限**：7 日の間、メールも通知も見ない人は、気づけない。
- **あわせて足したもの**：招待は、本文に「招待したメールアドレスの人だけを利用者にできる」とあるのに、期限も置き場所も決めていなかった。`org_invitations` を足した（DOC-581。[accounts-and-orgs.md](accounts-and-orgs.md) の 8.2 節）。
- **引き受けるもの**：列が 1 つ、表が 2 つ増える。名前もメールアドレスの平文も持たない小さな行が、組織が SSO か SCIM を使う間、残る。同じメールアドレスを後からほかの人が使う時も、招待が要る。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、だれも気づかないまま、続きが進む（DOC-584、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したはずのアカウントや組織の削除が、行われる | 消す前の知らせが届く → 日がたつ → 管理者か本人が取り消す → 東京が止まり、取り消しは大阪に届かない → 消える | 知らせた印を空にし、1 日前の知らせからやり直す |
| 担当が止めたアカウントや組織が、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを開ける → 予定を読む | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを当てる |
| 外した人や、失効させたパスワードが戻ったことを、だれも知らない | 管理者が人を外し、アプリ用のパスワードを失効させる → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を知らせ、もう一度確かめてもらう |

- 取り消した時も、知らせた印を空にする。残すと、もう一度頼んだ時に、知らせないまま消える。
- **した順に全部やり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを当てる。
- **乗っ取りの疑いで止めたアカウントは、最後の決定だけでも足りなかった**（DOC-591）。止める → 見直して、足されたパスキーを外す → 解く → 東京が止まる、の順で、外したパスキーが大阪で戻り、また入られる。解いた後でも、もう一度止めて見直す。最後の決定だけを当てる形は 27 通りのうち 8 で壊れ、直した形は 19 通りで壊れなかった。
- **消す 1 日前の知らせを、組織にも足した。** 前は個人だけで、組織には、やり直す知らせがなかった。全部の管理者に送る。
- IdP は、止めた人をもう送ったと思っている。SCIM でつないだ組織には、全件の同期を頼む。
- **残る制限**
  - 直前に頼んだ削除は、頼んだこと自体が失われる。アカウントは残るので、本人が気づいて、もう一度頼むしかない。
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 知らせてから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）。
- **引き受けるもの**：計画外の切り替えの後、削除が最長 1 日遅れる。

起こりうる順番は、題材に共通の使い捨てのモデルで全部試した。取り消した削除は 33 通りのうち 3 で壊れ、直した形は 56 通りで壊れなかった。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：途中だったログインを、書いた後にも見る

セッションを作る時の確かめは「同じトランザクションで」と書いていた。認証の部品（Better Auth）では、そうなるとは限らない（DOC-597）。分かれていると、止める前に始まったログインが、開けた後に使える。どこで壊れたかと、モデルの結果は、[Linear の design-log.md](../../../linear/docs/architecture/design-log.md)の「途中だったログインを、書いた後にも見る」の節にある。直し方も同じにした。

- 書いた後にも、止まっていないことと、使った手段が今もあることを見る。パスキー、外部のアカウント、アプリ用のパスワードを足す時も、同じである（[accounts-and-orgs.md](accounts-and-orgs.md) の 5 節、PROP-ACCT-007）。
- 開けるのは、止めてから 5 分より後にする。開ける直前に一覧をもう一度作ることは、前から決めていた（[security.md](security.md) の 12 節）。
- **案から変えたこと**：案には、止めた印を先にコミットし、それからセッションを終わらせる、もあった。これは入れず、1 つのトランザクションのままにした。書いた後の確かめが、同じ行を取って待つので、分けなくても抜けない。
- **残る制限**：Better Auth を実際に動かしては、確かめていない。開発の始めに確かめる。
- **引き受けるもの**：見直しが早く済んでも、開けるまで 5 分かかる。ログインのたびに、行のロックが 1 つ増える。

見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
