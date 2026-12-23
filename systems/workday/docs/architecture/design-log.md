# Design log: Workday

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-28：既定案

PM の方針（「判断が要るところは推奨の既定案でよい」）により、統合の工程で次のとおり決めた。法務・社労士・税理士の判断が要るものは決めず、[intent.md](../intent.md) の「法務・社労士・税理士の確認待ち」に残した。ADR を直したものには、日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **ADR と intent の状態**：基盤の ADR（0001〜0005）と intent.md は、他の題材と同じく `accepted`（確かめた）。先に次を直した。
  - ADR-0001：`Dec` の桁を、[ADR-0027](../decisions/0027-pay-item-graph-and-formula-language.md) の小数 10 桁に揃えた（注記）。
  - ADR-0005：個人情報保護委員会のガイドラインを、令和 7 年 6 月の一部改正のバージョンに直した（注記）。職務分掌の例の表の正本が [security-model.md](security-model.md) の 5.1 節であることと、ドメインの名前の対応を書いた（注記）。
  - ADR-0041：`aggregate` の操作を足すと決めたことを書いた（注記）。
- **intent.md**：年次有給休暇管理簿の保存を「施行規則 24 条の 7 で 5 年、附則 71 条で当分の間 3 年」に直した（L5）。厚生労働省の年 5 日の解説の URL を新しいもの（001140963.pdf）に直した。各領域が提案した確認待ち（L-HR・L-TA・L-ABS・L-PAY・L-JP・L-PMT・L-INT・L-MN・L-AUD・L-SEC）を、L12〜L58 の 1 つの通し番号に振り直して載せた（L-PMT-2 は L4 と同じなので L4 にまとめた）。各領域の文書と ADR の参照も新しい番号に直した。どれも確認待ちのまま。「選定・計測で決めるもの」のうち、領域の文書で決めたもの（源泉の方式、雇用保険の料率の区切り、健康保険組合の料率の持ち方）に「決定」を付けた。厚生年金の上限の引き上げの出典（厚生労働省）を参考に足した。
- **技術スタック**：画面にサーバーでの描画（SSR）は要らない。明細は保存した文書を画面で描き、PDF は確定のときに決定的に作る（4 節、[ADR-0036](../decisions/0036-payslips-wage-ledger-and-e-delivery-consent.md)、[ADR-0038](../decisions/0038-single-responsive-spa-and-offline-clock.md)）。
- **休職の持ち主**：休職・復職は core-hr の `employment_status` と `leave_start`・`leave_return` が持ち、休暇の領域は読むだけ（[ADR-0025](../decisions/0025-special-leave-and-leave-of-absence-boundary.md)）。7 節の表と [core-hr.md](core-hr.md) の持ち越しを直した。
- **データモデル**（[data-model.md](data-model.md) の 6 節）：休職の種類を `leave_of_absence_types` に改名（DM-1）。`pay_items` のシステムの行は同じ表で、RLS の部分の例外として 3 節の表に載せた（DM-2）。Better Auth の表はテナントの外に置き、理由と補う統制を書いた（DM-3）。住民税の通知・並行稼働の表の保存の期間を決めた（DM-4）。退職者の閲覧は、機微でないドメインは保存の期間（既定 5 年）の間、機微なドメインは退職から 3 年まで組織の範囲で見られる（DM-5）。口座の HMAC を `worker_payment_election` に足した（DM-6）。
- **データモデルを正本にした**（[data-model.md](data-model.md) と [data-model/](data-model/temporal.md)。6 節の DM-8〜DM-17）：facet の 3 つの表の列の名前を `subject_id`・`case_id` に揃えた（DM-8。ADR-0002 に注記）。人の中の複数の主体・職務・等級の主体の表を置いた（DM-9）。`mn_ref`・`mn_status` を facet から有効日付でない `mn_links` に移し（DM-10）、保管庫の状態は人事の側が引き取る形にした（DM-17）。時間を持つ表を 5 つの形に分け、`overtime_agreements` は期間つきの行にした（DM-11）。人事の側の HMAC の鍵を `tenant_keys` に置いた（DM-12）。全文検索の製品を置かない（DM-13）。定義のなかった表を最小の形で足した（DM-14）。給与の結果のパーティションの鍵を `pay_date` にした（DM-15）。採用・福利厚生の加入などは表を作らない（DM-16）。
- **業務プロセスの種類**：各領域が足した種類（`time_correction`、`time_period_reopen`、`overtime_agreement_change`、`annual_leave_designation`、`special_leave_grant`、`leave_balance_adjustment`、`leave_policy_change`、`pay_item_change`、`si_grade_change`、`bonus_entry` など）と、`payroll.retro_override` の権限を、[business-process-engine.md](business-process-engine.md) の 3.1 節に集めた。
- **権限**（[security-model.md](security-model.md)）：規則表の運用者の権限 `rules.import`・`rules.verify`・`rules.publish` と、取り込みと照合を分ける職務分掌の規則 S8 を足した。集計だけの操作 `aggregate` を足し、必ず少人数の抑止を通す。`security.admin` のドメインを一覧に足した。
- **支給日の前の口座の変更**：[security.md](security.md) の THR-020 の提案を採り、給与の確認の検査に「支給日の 10 営業日前より後の振込先の変更」の警告を足した（[payroll-engine.md](payroll-engine.md) の DT-PAY-004 の #10）。
- **runbook の名前**：`clock-offline-backlog` は `clock-ingest-backlog` に、`bulk-import-partial-failure` は `bp-partial-bulk` にまとめた。`payday-dr-bank-file` は作らず、[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) の「E. 支給日の DR」を使う（[runbooks/README.md](../runbooks/README.md) の 4 節）。
- **Story の名前**：`terminal-import` は `clock-terminal-integration` に、`inbox-ui` は `ui-inbox` に、`worker-register-report`・`attendance-register-report` は `statutory-registers` に、`authz-pentest` は `pentest-and-fixes` に、打刻・給与・業務プロセスの負荷試験は `load-test-suite` にまとめた（[roadmap.md](../roadmap.md)）。
- **Epic**：E1〜E12 が MVP。E13 年末調整と法定調書、E14 電子申請、E15 退職所得と退職金、E16 タレント管理。それ以外の MVP の後の機能は [roadmap.md](../roadmap.md) の延期の一覧。E13 の ADR は 0064〜0066 を使う（7 節）。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節（[observability.md](observability.md) は計測の側）。容量のパラメーターは [capacity.md](capacity.md) の 5 節、台数と費用は [infrastructure.md](infrastructure.md) の 5・11 節、保存の期間は [audit-and-retention.md](audit-and-retention.md) の 5.2 節、上限は各領域の文書（例：[object-model-and-effective-dating.md](object-model-and-effective-dating.md) の 3.1 節、[core-hr.md](core-hr.md) の 3.4 節）。
- **KMS のテナントの鍵の単位**：S1 は 1 テナント 1 本。S2 からはセルごとに 1 本の鍵で、暗号の文脈に `tenant_id` を入れ、テナントの DEK を包んで分ける。解約の暗号の消去はテナントの DEK の破棄で行う。専用の鍵は有料の選択肢として残す。S3 の鍵の費用は月 4 万 USD 程度から数十 USD（と選択肢の分）に下がる（[ADR-0052](../decisions/0052-kms-key-hierarchy.md) の 2026-09-28 の注記、[security.md](security.md) の 5.3 節）。
- **文書の間の参照**：領域の文書を書いた時点でまだなかった文書を、コードの書式（[payroll-engine.md](payroll-engine.md) など）で書いていたところを、リンクに直した。

持ち越し（計測・PoC・選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| PostgreSQL 18 の時間の制約（`WITHOUT OVERLAPS`、`PERIOD`）を Aurora で使ったときの RLS・`btree_gist` との組み合わせと性能。有効日付の書き込みを関数だけに限る方式（Aurora PostgreSQL は 18.3 が 2026-06-11 に出て、2026-09-28 の時点の最新は 18.4.2。[Aurora PostgreSQL の更新](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraPostgreSQLReleaseNotes/AuroraPostgreSQL.Updates.html)、2026-09-28 に確認。構文は [PostgreSQL 18 の CREATE TABLE](https://www.postgresql.org/docs/18/sql-createtable.html) で確かめた） | E1 の `temporal-constraints-poc`。使えなければ `EXCLUDE USING gist` で代える（[ADR-0002](../decisions/0002-effective-dated-data-model.md)） |
| Payroll Compute のタスクの数と、従業員のバッチの大きさ、入力の固定の並列の度合い | E12 の負荷試験（[capacity.md](capacity.md) の 7 節） |
| PDF のライブラリ | E10 の `payslip-pdf` の PoC |
| 監査の連鎖の単位（1 分か 1 時間か）と、`bp_events`・差分を本体ごと連鎖にするか | E11 で量を測って（[audit-and-retention.md](audit-and-retention.md) の 13 節） |
| 一次の資料で確かめられなかった値（子ども・子育て支援金の丸めの Q&A の原本、雇用保険の料率の適用の区切り） | E8 の `social-insurance-premiums`・`employment-insurance` の spec の前に、L32・L37 の確認で（[payroll-jp-rules.md](payroll-jp-rules.md) の 15 節）。他の値（等級表、介護保険の到達の月、標準賞与額の上限、通勤手当の非課税の限度、祝日の取り込みの元、拠出金の率）は 2026-09-28 に確かめた |
| 打刻機の機種と形式、銀行ごとの振込の締め切り | E6・E10 の着手の前 |
| 分析用の基盤のアカウント | S2 の前 |
| 費用の単価 | E12 の前に、AWS の料金の計算ツールで置き換える |
| 本家の振る舞いで未確認のもの（委任と進行中のタスク、代理のログインの条件。リリースの周期は 2026-09-28 に 1 節で確かめた） | 各領域の文書で、本家の資料で確かめる。設計は本家に依らない |

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「だれもが、支給日に、1 円もずれない給与を 1 回だけ受け取る。前の月のことが後から直ったら、差額を 1 回だけ払う。2 回払うことも、忘れることもない。前に計算して払った結果は変わらず、その時に分かっていたことで、いつでも説明できる。2 つの訂正が重なっても、計算をやり直しても、ファイルを 2 回送っても、2 回払うことも、払わないこともない」である。この約束がどの順番で壊れるかだけを探して、有効日付、給与の実行、遡及、支払、勤怠の締め、規則表、ログイン、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

時間の軸を 2 つ持つこと、固定した入力だけから計算すること、確定した結果を書き換えないことは、正しかった。1 回の計算は、何度やり直しても同じ額になる。穴は、1 回の計算の外側にあった。入力を固定してから確定するまでの間、2 つの実行が同時に開いている間、実行を取り消した後、ファイルを銀行に渡した後に、だれが差額を払い、だれが止めるかを決めていなかった。文書のままだと、約束の壊れ方が 8 つあった。表の最後の行は、メモリーの上の写し（Valkey）を合わせて調べて見つけたものである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 訂正の差額を、だれも払わない（DOC-428） | 4 月の実行が入力を固定する：等級 3 → 「4 月から等級 4」の訂正が入る：4 月は未確定なので、遡及の候補を作らない → 4 月を等級 3 で確定する → 5 月の実行には、差額のもとがない。または、訂正の事象を東京の SQS に渡す → 東京が落ちる：大阪の Relay は、渡した印のある行を送らない。または、受け手が 5 回失敗し、DLQ に入る：だれも呼ばれない | 候補は、もう始まった期間の全部に、実行の状態を見ずに作る。実行は `known_at` までの候補だけを使い、確定した結果が使ったものだけを閉じる（DT-PAY-005）。切り替えの後は、渡した行も送り直す。DLQ に 1 件入ったら呼び出す（[payroll-engine.md](payroll-engine.md) の 7.1 節、[ADR-0028](../decisions/0028-retro-deltas-and-bonus-runs.md)、[infrastructure.md](infrastructure.md) の 6.3 節、[observability.md](observability.md) の 5.2 節） |
| 同じ差額を、2 つの実行が払う（DOC-429） | 4 月を払う → 訂正が入り、候補ができる → 5 月の `regular` が入力を固定する：差額を入れる → `off_cycle` も入力を固定する：同じ差額を入れる → 両方を確定する：どちらも、もう一方を見ない | 確定と取消は、会社ごとに 1 つずつ行う。確定の前に、その人の有効な結果が、固定した時の一覧（`read_results`）と同じかを見る。違えば、その人を計算し直す（[payroll-engine.md](payroll-engine.md) の 4.1・5.2 節、[ADR-0026](../decisions/0026-payroll-run-stages-and-input-snapshot.md)、[data-model/payroll.md](data-model/payroll.md) の 3.4 節） |
| 実行を取り消して作り直すと、差額が消えるか、2 回になる（DOC-430） | 5 月の実行が 4 月の差額を計算し、候補を閉じる → 支払の前に取り消し、作り直す：候補は閉じたままなので、差額が入らない。または、4 月を確定する → 訂正が入る：候補は、確定した結果を指す → 4 月を取り消し、訂正を読んで作り直す → 5 月の実行は、取り消した結果と比べ、もう入っている差額をまた払う | 元の結果と前の差額は、固定のたびに、取り消していない結果から引く。取り消した実行が閉じた候補は、開き直す。ほかの実行が読んだ結果は、取り消せない（[payroll-engine.md](payroll-engine.md) の 4.1・7.1・7.2 節、[data-model/payroll.md](data-model/payroll.md) の 5.3 節、[ADR-0028](../decisions/0028-retro-deltas-and-bonus-runs.md)） |
| 1 回だけの調整や、手で精算した差額を、取り戻すか、また払う（DOC-431） | 4 月に、1 回だけの調整を払う → 4 月分の訂正が入る → 4 月を計算し直す：調整はもう読まれた後なので、見つからない → 払った調整を、差額として取り戻す。または、差額を「手で精算する」と除外する → 同じ月がもう一度直る：除外した差額はどこにも残っていないので、また払う | 計算し直すときは、その月の調整と、その月の設定を読む。実行が読んだ後に取り消した調整は、候補にする。除外した差額も計算し、払わない行として残す（[payroll-engine.md](payroll-engine.md) の 7.1・7.2 節、[data-model/payroll.md](data-model/payroll.md) の 4.3・5.2 節、[incident-response.md](../runbooks/incident-response.md)） |
| 戻ってきた振込を、2 回払う（DOC-432） | 振込が戻り、指示を `returned` にする → P が現金で渡す → Q が再支払いの指示を作る：指示は `returned` のままなので、止まらない。または、`off_cycle` の実行で払い直す：支給も税も 2 回になる。または、再支払いの直後に東京が落ちる：大阪では、まだ払っていないように見える | 指示の状態を、条件つきの 1 つの更新で `reissued` か `paid_manually` に変えられた人だけが払う。現金は、記録してから渡す。`off_cycle` は使わない。切り替えの後は、東京でもう払ったかを先に尋ねる（[payments-and-accounting.md](payments-and-accounting.md) の 3.6・3.7 節、[data-model/payments.md](data-model/payments.md) の 2.6 節、[ADR-0035](../decisions/0035-bank-transfer-files.md)） |
| 同じ振込ファイルを、銀行に 2 回渡す（DOC-433） | 東京でファイルを承認し、取り出し、銀行に渡す → 直後に東京が落ちる：最後の 1〜2 分は、大阪の DB にも監査の記録にも残らない → 大阪では、まだ渡していないように見える → もう一度渡す。または、大阪で `finalized` に見える実行を取り消し、作り直して渡す。切り替えがなくても、2 人目が同じファイルを取り出せる | 前に取り出した記録がある時と、切り替えの後は、取り出しと取消の前に、画面が 2 つのことを尋ねる：銀行に渡したか。取り出したファイルを、まだ持っている人がいるか。「渡した」なら、承認をやり直して `released` にする（[payments-and-accounting.md](payments-and-accounting.md) の 3.5 節、[ADR-0055](../decisions/0055-disaster-recovery-and-payday-continuity.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md) の E） |
| 締めの後に届いた打刻の分を、だれも払わない（DOC-434） | 月末の夜に打刻する：端末に通信がない → 人事が月を締める → 72 時間以内に打刻が届く：日だけを計算し直し、月の集計は変えない → 給与は、集計だけを読む | 日を計算する時に、月の締めの状態を見る。締めた月の打刻は、遅れの長さによらず訂正に回し、承認されたら、新しい集計のバージョンを作る（[time-and-attendance.md](time-and-attendance.md) の 5.8・7.3 節、[ADR-0023](../decisions/0023-overtime-agreement-monitoring-and-monthly-close.md)） |
| 次の実行に入らない人への未払いに、だれも気づかない（DOC-435） | 退職する → 4 月分が後から直る：候補はできる → 5 月の実行に、その人はいない：候補は開いたままで、だれの画面にも出ない。または、勤怠が未確定の人を、4 月の実行から外す → 5 月の実行は、5 月分だけを払う | 確認の検査が、実行に入っていない人も見る。開いた候補が残る人と、全額の結果がない人を出す（DT-PAY-004 の 11・12）。`off_cycle` で払い、全額は、まだ払っていない人にだけ計算する（DT-PAY-006）。外した人の調整は、次の実行が読めるように戻す（[payroll-engine.md](payroll-engine.md) の 4.1・8・11 節） |
| 失効したセッションが、まだ使える。権限の表が空になり、振込の承認が止まる（DOC-436） | 退職の発効で、セッションを失効させる：DB の行だけが変わる → Valkey の写しが、アイドルの期限（従業員は 8 時間）まで残る。写しを消しても、失効の前の行を読んだ要求が、後から書き戻す。または、権限の方針を有効にする → 遅れた reader から、権限の表を作る：空の表を 1 時間使う | 写しを作る前に「作りかけ」の印を置き、writer から読み、印がまだ自分のものなら写しに替える。失効は、コミットの後に写しを消し、outbox の事象でもう一度消す。権限の表も writer から作る。東京へ戻る前に、東京の Valkey を空にする（[integrations-and-bulk.md](integrations-and-bulk.md) の 7.3 節、[security-model.md](security-model.md) の 7.3 節、[ADR-0044](../decisions/0044-sso-api-clients-and-clock-terminals.md)、[infrastructure.md](infrastructure.md) の 6.3 節） |

- **採らなかった案**：
  - 候補を、先に読んだ実行だけのものにする。訂正が 1 つなら守れた。同じ月の訂正が 2 つあり、2 つの実行が 1 つずつ読むと、差額を 2 回払った。
  - まだ確定していない実行の差額も、前の差額に数える。その実行を捨てると、差額が消えた。
  - 1 人に開いた実行を 1 つだけにする。約束は守れるが、`off_cycle` が開いている間、その人を月次の実行に入れられない。
  - 確定の前に見るだけにし、確定を 1 つずつにしない。見てから確定するまでの間に、もう一方が確定した。
  - 計算に使った結果だけを比べる。訂正を取り消した時に、「差は 0」と決めた実行を見落とし、払いすぎた。
  - 新しい候補がある間は、確定を拒む。人の多い会社では変更が絶えず、支給日までに確定できなくなる（モデルでは試していない）。
  - 打刻が届いた時に、月の状態を見る。届いてから日を計算するまでの間に月が締まると、同じ穴が残った。
  - 銀行に渡したかだけを尋ねる。1 人が取り出したファイルを持っている間に、2 人目が渡し、その後で 1 人目も渡した。
  - 渡したかを、runbook だけで尋ねる。大阪の画面を使う給与の担当は、runbook を見ない。
  - 現金の記録を、だれでも取り消せるようにする。記録した人が渡しに行く間に、ほかの人が取り消して払い直した。
  - 退職した人を、次の月次の実行に自動で入れる。税と社会保険の扱いは専門家の判断なので、警告を出し、給与の担当が決める。
- **あわせて直した食い違い**：
  - DT-PAY-004 の 2 は、差引が負なら止める。[payroll-engine.md](payroll-engine.md) の 7.2 節は、振込を 0 円にして進める。遡及の差で負になる場合を、13 に分けた。
  - [incident-response.md](../runbooks/incident-response.md) は、銀行に渡した後の実行も `payroll_cancel` で取り消せると書いていた。[ADR-0004](../decisions/0004-payroll-engine.md) に合わせ、取り消せないとした。
  - 同じ runbook は、設定の誤りを「遡及の候補」で直すとしていた。設定を変えても候補はできないので、`for_period_start` を付けた調整で直す。
  - 入力の固定は、`hr_locked` の勤怠だけを認めていた。給与に渡した後は `handed_off` になるので、取り消して作り直す時に、全員が「未確定」で止まる。両方を認めた。
- **残る制限**：
  - 銀行に渡したファイルを全部組戻しても、その実行（`released`）は取り消せない。多く計算していた人への払い直しも同じ額になり、多い分は、次の実行の差額で直すことになる。取消を認めるかは、人の判断を待つ。
  - 締日より前に払う会社（月末締め、当月 25 日払いなど）は扱えない。入力の固定を締日の後にしているためである。扱うかは、人の判断を待つ。
  - 画面の問いに誤って答えると、2 回渡すのを止められない。
  - 差引が負になった人からの回収は、L28 の確認を待つ。
  - 現金などで払った分の仕訳がないので、払い終わっても未払金が残る。科目と計上の時期は L9 の確認を待つ。

「1 円もずれない給与をどう計算するのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、DB の分離のレベルと時計のずれ、遡及の差の税と社会保険（DT-PAY-003）、賞与の源泉が取り消した前月の結果を使う場合、払った賞与の訂正、1 か月に 2 つの給与のグループにいる人、2 つの `off_cycle` が同じ個別の調整を同時に読む場合、窓（24 か月）の境目、確定から銀行への受け渡しまでが全部、失った数分に入る場合、銀行が同じファイルを拒む場合である。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、ログインのアカウントに当てた。このアカウントはテナントの外にあり、2 つの会社で働く人は、1 つのアカウントで両方に入る。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 運用が止めたログインが開く（DOC-530） | 乗っ取りの疑いで止める → 本人が別の会社に入社する → 入社のタイマーが、アカウントを有効にする | タイマーが変えるのは、テナントの中の結び（`worker_accounts` の有効期間）だけにする。`auth_accounts.disabled_at` は、運用の人だけが付けて外す（[integrations-and-bulk.md](integrations-and-bulk.md) の 7.2 節） |
| 働いている会社に入れない（DOC-530） | 会社 B に入社する → 会社 A を退職する → 退職のタイマーが、アカウントを無効にする | 同上 |

前の文書は、`disabled_at` を誰が書くかを決めていなかった。上の 2 つは、タイマーが書くと読んだ場合の順番である。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

退職の発効や、運用の停止の時に、途中だったログインが何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 退職した人が、最長 12 時間入れる（DOC-564） | 従業員がログインし、状態に問題がない → 退職が発効し、利用者の行を書く → 見えているセッションを終える → 途中だったログインが、セッションを作る → 発効が確定する → そのセッションの要求が通る | 要求の始めに `AuthzContext` を作る時、今日に有効な従業員との結び（`worker_accounts`）がなければ拒む（[integrations-and-bulk.md](integrations-and-bulk.md) の 7.3 節、[security-model.md](security-model.md) の 7.1 節） |
| 運用が止めたアカウントに、セッションが残る（DOC-564） | 同じ順で、退職の代わりに、運用がログインを止める | セッションを作るトランザクションが、`auth_accounts` の行を取り、止まっていないことと、使った手段を見る。止める側は、その行を先に書く（同 7.3 節） |

- **失効だけに頼らない形にした。** 失効は、その時に見えるセッションしか終えられない。
- **引き受けるもの**：要求の始めに読む行が、1 つ増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
