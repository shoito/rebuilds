# Design log: ServiceNow

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-28：既定案

PM の方針（判断が要るところは推奨の既定案で進める）により、統合の工程で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した（L9 を足した）。計測・PoC で決めるものは、下の「持ち越し」に置いた。

- **ADR の状態**：0001〜0064 はすべて `accepted`。題材の最初の設計の間なので、食い違いは ADR を直接直し、日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。
- **冪等のキー**：ADR-0004 の `(flow_run, step, attempt)` の `attempt` は、ノードの実行の回（`iteration`）の意味で、配送の再試行の回数を含めない（ADR-0004 の注記、[workflow-engine.md](workflow-engine.md) の 5.5 節）。タイマーの索引は `(shard, due_at)`。
- **CMDB の調整と識別**：ADR-0005 の調整の決定表は到着の順序に依存するので、取り込み元ごとの状態の max の結合と純粋な選び方（[ADR-0038](../decisions/0038-attribute-reconciliation-per-source-state.md)）に置き換えた。一致は識別の項目の和集合で決める（[ADR-0037](../decisions/0037-ci-ingest-entry-point-and-ambiguity-hold.md)）。識別そのものは順序で変わりうることを ADR-0005 の注記と [AGENTS.md](../../AGENTS.md) に書いた。
- **NULL の `tenant_id` と組み込みのデータ**：組み込みのデータを「NULL の行」「コードのバージョンだけ」「テナントの作成の時の行」の 3 つに分けた。NULL の行の許可の一覧は、辞書・ロール・ACL の規則・国民の祝日に、`number_def`・`ci_relation_type`・`ci_attribute`・`ci_identification_rule`・`flow_def`・`flow_version` を足したもの（[data-model.md](data-model.md) の 3.1 節、ADR-0002・ADR-0054 の注記、AGENTS.md）。
- **タイマーの取得**：テナントをまたいで `timer` を読まない。`engine_scheduler` の関数 `claim_due_timers` が識別子だけを返し、テナントのコンテキストで取り直す（[workflow-engine.md](workflow-engine.md) の 5.3・8.3 節、ADR-0015・0018 の注記）。
- **タイマーの種類**：`page_escalation`（優先度 0）と `bulk_step`（優先度 3）を足した（[data-model/workflow-and-approvals.md](data-model/workflow-and-approvals.md) の 4 節）。
- **メールの受信**：infrastructure の共有の入口（mail-ingress）と `mail-router` でセルへ振り分ける。解決できない受け手はバウンスしない（後方散乱を避ける）（[notifications-and-email-ingest.md](notifications-and-email-ingest.md) の 5.1 節、ADR-0034・0035 の注記）。
- **ルーター**：ADR-0002 のルーターは、CloudFront Functions と KeyValueStore に細かくした（ADR-0002 の注記、ADR-0055）。
- **`ext_index`**：`value_ref` を持ち、参照のフィールドを必ず写す（ADR-0003 の注記、ADR-0007）。
- **SLA**：`sla_clock.breach_disputed_at` を足した（[sla-and-calendars.md](sla-and-calendars.md) の 6.2 節、ADR-0047 の注記）。一時停止の既定は [itsm-processes.md](itsm-processes.md) の 4.4 節で決めた形（SLA は依頼者の回答待ちだけ、OLA はベンダー待ちでも止める）を、sla-and-calendars に写した。
- **ロールと ACL**：組み込みのロールに `major_incident_manager`・`problem_manager` を足し、`requester` がポータルから自分のインシデントを作る組み込みの規則を足した（[access-control.md](access-control.md) の 3.3 節）。
- **代理**：`delegation.scope` に `requests` を足した（[workflow-engine.md](workflow-engine.md) の 7.1 節）。
- **辞書**：`searchable` の列を足した。CMDB の `multi` の属性は、CMDB の入口だけの辞書の型の例外とした。CI のクラスの付け替えは持ち越し（[data-dictionary-and-tables.md](data-dictionary-and-tables.md) の 3.2・3.3 節）。
- **設定のパッケージ**：配置・画面の規則・翻訳を入れる。レポートは `packaged` の印の付いたものだけ（[data-dictionary-and-tables.md](data-dictionary-and-tables.md) の 10.1 節）。
- **画面の規則とカタログの変数**：フォームの画面の規則で隠したフィールドは保存で捨てず、カタログの見えない変数は捨てる。違いは意図したもので、両方の文書に書いた（[portal-and-ui.md](portal-and-ui.md) の 4.3 節、[service-catalog-and-requests.md](service-catalog-and-requests.md) の 4.2 節）。
- **保持**：各領域の「（案）」を [security.md](security.md) の 9 節の表に一本化した。
- **Epic と Story**：Story の Epic の食い違いを揃えた（`cmdb-ingest-api` は E10、`business-time-wait` は E5、`incident-default-slas` は E6、`known-error-articles`・`catalog-form-kb-suggestions`・`catalog-search` は E9、`opensearch-domain-per-cell` は E1、タイマーのピークの負荷試験は E4 の `timer-burst-generator` と E12 の `timer-burst-load-test`）。当番の呼び出しは E5 でメールの経路から始め、プッシュは E8 の `web-push-and-pwa` の後に有効にする（[roadmap.md](../roadmap.md)）。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節、保持は [security.md](security.md) の 9 節、上限は各領域の文書（フローは [workflow-engine.md](workflow-engine.md) の 8.1 節、API のレート制限は [api-and-integrations.md](api-and-integrations.md) の 7.1 節）、負荷の見積もりは [capacity.md](capacity.md)。
- **本家の内部の名前の置き換え**（2026-09-28、検証の工程の後）：AGENTS.md の「内部の名前を写さない」に従い、本家の内部の名前と同じだったフィールド・表・値を、全文書・ADR・決定表・data-model で置き換えた。`caller_id` → `requester_id`（参照のたどりは `requester`。`caller_location` → `requester_location`、保留の理由 `awaiting_caller` → `awaiting_requester`、`external_caller_email` → `external_requester_email`）、`short_description` → `title`、`close_code` → `resolution_code`・`close_notes` → `resolution_notes`（インシデントと変更で同じ列を使う。選択肢はクラスごと）、`watch_list` → `watchers`、`cmdb_ci_id` → `ci_id`（たどりは `ci`）、`task_sla` → `sla_clock`・`task_sla_event` → `sla_clock_event`（Story `task-sla-evaluation-in-save` → `sla-clock-evaluation-in-save`）。`assignment_group`・`opened_by`・`kb_category` のような、どの ITSM の製品も使う一般の語は残した。出典の URL と本家の説明の中の名前は変えていない。
- **ITIL のバージョン**：S1 は ITIL 4 の用語のままにする。ITIL（Version 5）は、安定した後、S2 の前に見直す（PM が決めた。[intent.md](../intent.md)）。
- **変更の承認の方針の期限の既定**：`change_approval_policy_rule.due_after` の既定（通常 3 日、緊急 4 時間）を承認した（[itsm-processes.md](itsm-processes.md) の 8.5.1 節）。
- **データモデルの正本**（2026-09-28、データモデルの工程）：[data-model.md](data-model.md) と [data-model/](data-model/) を列・制約・索引・ER 図の正本にした（184 テーブル）。領域の文書は振る舞いの正本で、食い違ったらデータモデルに合わせて直す。主な決定：バージョン付きのメタデータは「定義の表 ＋ 不変のバージョンの表」にそろえた（`sla_def_version`・`escalation_policy_version`・`transform_map_version` を足した）。メタデータの論理削除は `deleted_at`。参照の列は `<name>_id`、辞書の名前は `_id` を除く。セッションの正本は Aurora の `user_session`（Valkey は写し）。`tenant_deletion_run` は制御の面に置く。NULL の行を持つ表の主キーは `id` だけにし、参照の先をトリガー `check_shared_ref()` で確かめる。列の決まっていなかった参照の先（`company`・`department`・`location`、`tenant_setting` など）を最小の形で定義した。一覧は [data-model.md](data-model.md) の 7 節の 10〜22。
- 領域ごとの決定は、各文書の「決定（2026-09-28、既定案）」の節にある。

持ち越し（法務、計測・PoC・選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L9） | [intent.md](../intent.md)、[security.md](security.md) の 14 節。結論まで、そこに挙げた spec を承認しない |
| 1 つのセルに入れるテナントの数と、専用のセルに移す基準 | E12 の負荷試験（[infrastructure.md](infrastructure.md) の 9 節）。専用のセルの販売の条件は PM が E12 の前に決める |
| カスタムのフィールドの索引の上限（テーブルごとの数） | E2 の計測（[ADR-0007](../decisions/0007-physical-layout-and-extension-index.md)） |
| タイマーの取得の間隔・窓・取り分と、9 時のピークの見積もり | E4・E12 の計測（[ADR-0018](../decisions/0018-flow-limits-and-tenant-fairness.md)、[ADR-0061](../decisions/0061-load-model-cell-sizing-and-timer-bursts.md)） |
| 関係のグラフの走査の上限と、グラフの専用の置き場所に移す基準 | E10 の計測（[ADR-0039](../decisions/0039-ci-relations-impact-traversal-and-service-model.md)） |
| 日本語の検索の解析器（Sudachi の確認） | E9 の評価（[ADR-0043](../decisions/0043-japanese-analyzer-and-index-layout.md)） |
| レポートの S2 の置き場所（別の Aurora か Redshift か） | E11・E12 の計測。S2 の前（[ADR-0045](../decisions/0045-report-execution-on-reader-and-daily-facts.md)） |
| 契約の SLA の報告で厳格と調整のどちらを使うか | E11 で PM（[ADR-0047](../decisions/0047-sla-attainment-and-breach-disputed.md)） |
| 選べる変更の期間（60 日）と予告の仕方 | E12 の前に PM（[ADR-0063](../decisions/0063-flags-and-staged-release-per-cell.md)） |
| KeyValueStore の書き込みがエッジに届くまでの時間（上限の値は 2026-09-28 に確かめた。[infrastructure.md](infrastructure.md) の 3.1 節） | E1 `edge-router-kvs` で計測（[infrastructure.md](infrastructure.md) の 12 節） |
| CI のクラスの付け替え、統合を戻す操作 | E10 の利用者の調査と運用の後（[cmdb-and-reconciliation.md](cmdb-and-reconciliation.md) の 14 節） |
| 本家の既定の値で確かめられなかったもの | 各領域の文書の 2 節に「未検証」と、設計の前提でないことを書いた（2026-09-28 の検証の工程）。確かめられたら直す（設計は本システムの値で進める） |

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「金曜の夕方に障害を報告すると、いつまでに動いてもらえるかが分かる。時間は、人が働く時間で数える。報告した人の答えを待つ間は止まり、答えれば動き出す。担当者は、期限の前に 1 回だけ知らされる。数え間違えた期限で、だれも責められない。過ぎた期限は、隠れない。カレンダーや契約を変えても、動いている期限は、人が決めない限り動かない」である。この約束がどの順番で壊れるかだけを探して、計時、インシデントの状態、メールの取り込み、当番の呼び出し、ワークフローのエンジン、検索、セッションとキャッシュ、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

期限を先に計算してタイマーに登録すること、計算を純粋な関数にすること、違反を期限の時刻で記録することは、正しかった。計算の関数には、穴を見つけなかった。穴は計算の前と後にあり、多くは次の 3 つの形をしていた。

- **期限の時刻と、それに気付く時刻が違う**（下の表の 1・2 行目）。タイマーは期限より少し後に鳴る。その間に、別の保存が入る。
- **起きた順と、届く順が違う**（5・7・8 行目）。メールも通知も、遅れて届く。
- **前提が変わった後も、前の値を使い続けた**（3・4・6 行目）。カレンダーと、レコードのバージョンである。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 過ぎた期限が「達成」と数えられる。間に合った人に、違反が残る（DOC-452） | 月曜 10:00 が期限 → 10:00 を過ぎたが、違反のタイマーはまだ鳴っていない（目標は p99 60 秒以内で、フェイルオーバーの間は鳴らない） → 解決を保存する：計時を止め、タイマーを消す → 違反がどこにも残らない。または、9:59 に解決の保存が始まる → ロックを待つ間に違反が立つ → 保存は 9:59 で計時を止める：間に合ったのに、違反が残る | 計時の行を変える処理は、行をロックした後で時計を読み、期限を過ぎていれば先に違反を記録する。タイマーは、ロックの取れたものだけを消す（[sla-and-calendars.md](sla-and-calendars.md) の 6.4・7 節、[workflow-engine.md](workflow-engine.md) の 5.1 節、[ADR-0021](../decisions/0021-sla-definitions-and-timers.md)） |
| 期限の前の警告が、一度も届かない（DOC-453） | 警告の時刻になる → タイマーが鳴る前に、依頼者への質問を保存する：計時が止まり、タイマーが消える → 返事が来て再開する：「すでに過ぎた割合の警告は送らない」ので、登録しない。または、50% の警告が、計時の行のバージョンを上げる → 75% の警告と違反のタイマーは、バージョンが違うので捨てられる | 警告を登録するかは、時刻を過ぎたかではなく、送ったかで決める。警告と違反の発火では、バージョンを上げない（[sla-and-calendars.md](sla-and-calendars.md) の 6.2・7 節、DT-SLA-002） |
| 数え間違えた違反が、休日を足しても「違反」のまま残る（DOC-454） | 月曜を休日に登録し忘れる → 月曜に違反が立つ → 解決する：計時は一時停止になり、期限の列は空になる → 休日を足して公開し、計算し直す：期限がないので「争いのある違反」にならない → 完了する：「違反」と数えられる。質問を挟んだ行は、止まっていた時間を前のカレンダーで数えたままなので、期限が 1 日遅くなる | 計算し直しでは、止まっていた時間も新しいカレンダーで数え直す。違反した行は、残り時間で判定する。解決してから完了した行にも、期限を残す（[sla-and-calendars.md](sla-and-calendars.md) の 6.6・8 節、[reports.md](reports.md) の 8.2 節、[ADR-0047](../decisions/0047-sla-attainment-and-breach-disputed.md)） |
| カレンダーの公開と重なった期限が、古いまま残る。または、過去の時刻に動く（DOC-455） | 起票の保存が、カレンダーを読む → 新しいカレンダーを公開し、計算し直しを終える → 起票の保存がコミットする：この行を計算し直すものがない。または、金曜 17:00 に、2 時間の期限で受ける → 月曜の朝、終業を 18 時から 20 時に延ばす → 期限が金曜 19:00 に動く：警告のないまま違反になる | 起票は、カレンダーの行をロックしてバージョンを決める。残り時間が 0 以下になる行は、前のバージョンのまま続ける（[sla-and-calendars.md](sla-and-calendars.md) の 6.5・8 節） |
| 答えていないのに時計が動き出す。1 つの報告が 2 件になる（DOC-456） | 依頼者が、追加のメールを送る → 取り込みが遅れる → 担当者が質問し、計時を止める → 前のメールを取り込む：答えと見なして再開する。または、顧客のサーバーが、同じメールを 2 つの経路で転送する → 途中のサーバーが足す行が違うので、ハッシュが合わない → インシデントが 2 件できる | 保留を解くのは、質問より後に届いたメールだけにする。質問と保留は、1 つの保存にする。同じメールは本文のハッシュで見分け、1 通ずつ取り込む（[itsm-processes.md](itsm-processes.md) の 4.2 節、[notifications-and-email-ingest.md](notifications-and-email-ingest.md) の 5.2・5.5 節、[ADR-0034](../decisions/0034-inbound-email-threading-and-sender-trust.md)） |
| 解決したのに完了にならず、達成率にも入らない（DOC-457） | 解決する：7 日後に完了にするタイマーを登録する → 依頼者が「ありがとう」と書く：レコードのバージョンが上がる → 7 日後にタイマーが鳴る：バージョンが違うので捨てられる → 計時は止まったまま残る。守った期限も過ぎた期限も、数えられない | 完了にするかは、バージョンではなく、状態と期日（`auto_close_at`）で決める（[itsm-processes.md](itsm-processes.md) の 4.3 節） |
| だれも呼ばれないまま、「当番の応答なし」になる（DOC-458） | 夜中に呼び出しを始める → Notifier が止まっている → 15 分ごとに次の段へ進み、全部の段が終わる → Notifier が動き出す：もう `notifying` ではないので、送らない。止まっていなくても、最後に知らせる `catch_all` の人は、受け付けられない | 段の時間は、その段の最初の通知を送った時から数える。全部の段が終わった後も、通知を送り、受け付ける（[assignment-and-on-call.md](assignment-and-on-call.md) の 6.3・7 節、[ADR-0027](../decisions/0027-on-call-rotations-and-escalation.md)） |
| 大阪へ切り替えると、警告も報告も届かず、同じ番号を 2 回渡す（DOC-459） | 警告の事象を、東京の SQS に渡す → 東京が落ちる：大阪の Relay は、渡した印のある行を送らない。または、取り込みが 30 分詰まっている → 切り替える：取り込み直すのは、前の 10 分だけである。または、番号の数の行が 1 分前に戻る → 同じ番号をもう一度渡す。東京へ戻すと、残っていた索引と Valkey の中身を、今のものとして使う | 書き込みを始める前に、キューに入っていた分の印を外し、番号の数を 10 万進める。行のない原本は、全部取り込む。東京へ戻すときは、残った索引と Valkey を空にする（[disaster-recovery.md](../runbooks/disaster-recovery.md) の B と「失った範囲の取り込み直し」、[infrastructure.md](infrastructure.md) の 6 節、[ADR-0057](../decisions/0057-disaster-recovery-per-cell.md)） |

- **足した条件は、1 つずつ外して試した。** どれも、外すと壊れる順番があった。
- **採らなかった案**：
  - カレンダーの変更を、変えた後の時間にだけ効かせる。忘れていた休日に数えた時間が残り、数え間違えた違反が消えない（「争いのある違反」にする今の決定とも合わない）。
  - 計算し直しのジョブを 2 回走らせる。2 回目の後にコミットする起票が残った。
  - 質問と保留を、別の保存のままにする。間に届いた返事を見分けられず、答えたのに時計が止まったままになった。
  - セッションの写しを、取り消した時に消す。消す前に DB を読んだ要求が、古い写しを書き戻した。
  - `async` のルールの印を、効果より先に別のトランザクションで書く。印だけを書いて落ちると、ルールが一度も行われなかった。
  - 東京に残った索引の上に、全部の行を書き直す。同じ番号で中身の違う文書が残った。
- **あわせて直した穴**（どれも、使い捨てのモデルで確かめた）：
  - 警告の事象が DLQ に入っても、Notifier が止まっても、だれも呼ばれなかった。送れた通知の遅れだけを見ていた（[observability.md](observability.md) の 7.2 節、[ADR-0060](../decisions/0060-alerts-and-runbook-mapping.md)）。
  - 1 つのテナントの期限の来たタイマーが 2,000 件を超えると、ほかのテナントのタイマーが、1 万件なら約 400 回待った。Valkey が落ちると、だれもタイマーを取らなかった（[workflow-engine.md](workflow-engine.md) の 8.3 節）。
  - 待ち始める前に真になった条件に、`wait_condition` が気付かなかった（同 4 節）。
  - 同じ事象が 2 回届くと、`async` のルールも 2 回行われた（同 6.1 節）。
  - 取り消したセッションが、Valkey の写しで使えた（[data-model/identity-and-access.md](data-model/identity-and-access.md) の 6.7 節）。
  - 遅れた reader から読んだ古い権限が、新しい番号のキャッシュに入りえた（[data-dictionary-and-tables.md](data-dictionary-and-tables.md) の 9.2 節）。
  - 索引から消した文書が、60 秒より遅れた書き込みで戻った（[search.md](search.md) の 7.1 節）。読めない行は、前から DB の確かめ直しで出ない。
- **決めずに残したもの**：
  - 優先度を上げると、新しい計時が今から始まり、前の期限より遅くなることがある。下げると、過ぎた期限の行が取り消され、達成率から消える。同じ日に PM が決めた（DOC-460。下の「だれの時間として数えるか」）。
  - メールが届いてから取り込むまでの遅れを、だれの時間として数えるか。同じ日に PM が、こちらの時間と決めた（DOC-461）。
  - 公開より前に完了した行は、計算し直さない。休日の登録漏れで付いた違反が、「違反」のまま残る。同じ日に PM が、印を付けると決めた（DOC-462）。
- **残る制限**：
  - 質問の前に書かれ、後に届いたメールは、答えと見分けられない。差出人の時計は信じない。
  - 同じメールの 2 通が、質問の前と後に 1 通ずつ届き、後の方を先に取り込むと、答えていないのに時計が動く。

「金曜の夕方に来た障害の期限を、どう数えるのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確かめた。モデルに入れていないのは、PostgreSQL のロックと `FOR SHARE` の実際の動きと負荷、8.3 節の SQL、OpenSearch の動き、1 つのインシデントに並ぶ複数の計時、さかのぼりの開始、タイムゾーンと夏時間（PROP-SLA の性質で確かめる）、5 つ以上のテナントのタイマーが同時にあふれる場合、数と時間の決め方（10 万、1 時間、5 分、1 分）である。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、利用者の無効化に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 管理者が無効にした人が、また入れる（DOC-527） | 管理者が無効にする → 夜の人事の取り込みが「在籍」を書く | 管理者と取り込みの印を、別の時刻で持つ。`active` は、どちらもない時だけ真にする（[access-control.md](access-control.md) の 3.1 節、[api-and-integrations.md](api-and-integrations.md) の 5.2 節） |
| 無効にした人が、2 人目の利用者として入れる（DOC-529） | パスワードで入っていた人を無効にする → その人が、SSO で初めてログインする → 有効な人が見つからないので、新しい利用者を作る | 無効の人も探し、無効の人だけがいれば作らずに拒む（同じ文書の 9.2 節の行 7） |

- **採らなかった案**：無効にした側を 1 つだけ覚え、その側だけが戻せる。後から重ねた無効が残らず、先の側が戻すと入れた。
- **引き受けるもの**：両方が止めた人を戻すには、両方が解く必要がある。画面に、どちらが止めているかを出す。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、テナントの台帳に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 使っているテナントが、30 日後に消える（DOC-548） | 削除を頼む → 取り消す → 30 日が過ぎる | 削除の実行に `cancelled` を足す。ジョブは、終わっていない実行だけを見る（[data-model/security-and-operations.md](data-model/security-and-operations.md) の 3.5 節） |
| 削除を待つテナントが開く（DOC-548） | 削除を頼む → セルの移動が、書き込みを止める → 移動が終わり、`active` と書く | 台帳の `state` は、残っている実行から求める（同じ文書の 3.3 節） |
| 「消した」と記録したのに、行が残る（DOC-548） | 削除の 30 日が過ぎる → 移動が、新しいセルへ行を写す → 今のセルの行を消す → 移動が終わる | 移動が終わるまで、消し始めない |

前の文書は、取り消しをどう書くかと、移動の終わりに何を書くかを決めていなかった。上の順番は、行をそのまま残し、`active` と書くと読んだ場合である。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：だれの時間として数えるか

人の判断を待っていた 3 件を、PM が案のとおりに決めた。

| 何が起きるか | 決めたこと |
| --- | --- |
| 優先度を上げると期限が延び、下げると違反が消える（DOC-460） | 新しい計時は起票の時刻から数え、待っていた時間も入れる。違反してから取り消した件数を、達成率の横に出す（[sla-and-calendars.md](sla-and-calendars.md) の 6.5.2 節） |
| 取り込みが遅れると、期限も遅くなる（DOC-461） | 起票も再開も、メールが届いた時刻から数える（同 6.6 節） |
| 休日を完了の後に直すと、間違った違反が残る（DOC-462） | 止まった行にも印だけを付ける。何日前かは問わない（同 8 節） |

- **案に足したこと**：
  - 解決の前に届いたメールを、解決の後に取り込むことがある。届いた時刻で一時停止を終えると、長さが負になり、期限が早くなった（183 通りのうち 56）。一時停止の始まりより前にはしない。
  - 止まった行には、変わった日だけを当てる。新しいカレンダーの全部を当てると、後から変えた営業時間が前の行に入り、440 の組のうち 70 で印を間違えた。
  - 止まった行の期限は変えないので、分類に使う期限を `disputed_end` に別に持つ。
  - 優先度を上げた時に、新しい期限がもう過ぎていることがある。保存の前に画面に出し、レポートでも件数を分ける。
  - `opened_at` が計時の起点になるので、画面と API からは書けないようにした。
- **残る制限**：担当のグループの OLA を優先度ごとに分けると、変えた時から数え直す。
- **引き受けるもの**：過ぎた月の調整の達成率が、休日を直した後に変わる。取り込みの遅れが、違反として数えられる。

使い捨てのモデルで確かめた。モデルは AI エージェントが書いたもので、人のレビューは受けていない。
