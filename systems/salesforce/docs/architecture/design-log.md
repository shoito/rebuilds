# Design log: Salesforce

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-28：既定案

利用者の指示（判断が要るところは推奨の既定案で進める）により、統合の工程で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に集めた。計測・PoC・選定で決めるものは、下の「持ち越し」に置いた。

- **ADR の状態**：0001〜0063 は全て `accepted`（2026-09-28）。題材の最初の設計の間に直したものは、日付付きの注記を残した。
  - ADR-0003 の DML の順とスナップショットの形は、ADR-0008 と ADR-0007 で置き換えた。
  - ADR-0004 の 2 つの閉包の表と、オブジェクトごとの影の世代は、ADR-0014・ADR-0015・ADR-0016 で置き換えた。
  - ADR-0005 のハッシュでのシャードの決め方は ADR-0010・ADR-0055 で細かくし、上限の表に ADR-0041 の外向きの呼び出し・メール（と E13 の `tx.code_*`）を足した。
  - ADR-0002 の JSONB のキーは `field_no`（ADR-0006）。システムの列に `parent_id` を足した。
  - ADR-0018 の「集計した行を取得の行に数える」の例外（積み上げ集計、レポート、一括の問い合わせ）は ADR-0041。
  - ADR-0026・ADR-0049 の手順は 3a・3b・7a・7b（ADR-0008 の注記）。題名も 3a・7b・13（ADR-0026）と 3b・7a・13（ADR-0049）に直した。ADR-0021 の活動の割り当ての行は DT-SHR-001 の行 3 に足した。
  - ADR-0010 の分割の数は、分割する表が 13 に増えて約 3,300 になった。
- **`field_id` の一意の範囲**：「全組織で一意」（ADR-0006）と、Sandbox が元の組織の ID を共有すること（ADR-0038）の食い違いを、**組織の系統（本番の組織と、その Sandbox）の中で一意**に揃えた（ADR-0006 の注記、[metadata-and-runtime.md](metadata-and-runtime.md) の 3.2 節）。
- **DML の手順**：3・7 を 3a（保存の前のフロー）・3b（before トリガー）・7a（after トリガー）・7b（保存の後のフロー）に分け、手順 9（項目の変更の履歴）を手順 10・11 と同じく最上位で 1 回にした（ADR-0008 の注記、[metadata-and-runtime.md](metadata-and-runtime.md) の 6 節）。
- **項目の変更の履歴の置き場所**：18 か月で約 3.5TB になり主のクラスタを圧迫するので、**S1 から `events` と同じ形の別のクラスタ `history` に置く**。手順 9 は同じトランザクションの outbox に書き、Relay が写す。`opportunity_history` は主に残す（ADR-0047・ADR-0060 の注記、[audit-and-field-history.md](audit-and-field-history.md) の 5.2 節、[capacity.md](capacity.md) の 3 節、[infrastructure.md](infrastructure.md) の 4.3 節）。
- **OpenSearch の台数**：3 台（`r7g.xlarge`）ではメモリーとディスクが足りないので、`r7g.2xlarge.search` × 6（3 AZ に 2 つ）で見積もった（[capacity.md](capacity.md) の 7.1 節）。本番の費用の概算は約 40,000 から約 44,000 USD/月に直し、単価を確かめた後に約 44,500 USD/月にした（[infrastructure.md](infrastructure.md) の 9 節）。
- **NFR-005・K6**：OWD の変更は述語の切り替え（再計算なし）。目標をレコードの条件の共有ルールの再計算（15 分）と閉包の世代（5 分）に当て直した（3 節の注記）。
- **ダッシュボード**：見る人の権限だけで集計し、本家の「指定した実行ユーザー」は持たない（ADR-0030）。PM の確認済みの決定として intent に記録した。
- **送信のネットワーク**：ADR-0035 の「送信の VPC」を、本番と別の prod-egress のアカウントの VPC と SQS の受け渡しに読み替えた（ADR-0035 の注記、ADR-0054）。
- **システムの権限は 25**（ADR-0045）。正本は [orgs-users-and-auth.md](orgs-users-and-auth.md) の 7.1 節で、共有の領域の 3.2 節を合わせた。
- **活動の共有**：DT-SHR-001 に「活動の割り当て（本人と上司は `full`）」の行 3 を足した。旧い行 3 以降は 1 つ繰り下げた（[sharing-and-record-access.md](sharing-and-record-access.md) の 6.1 節）。
- **変更のイベントの購読**：オブジェクトの `view_all`（DT-EVT-001）を要し、共有で絞らない。共有の領域の 6.4 節を合わせた。
- **フローの種類**：`event_triggered` を足し、フローの式で保存の出どころ `$Origin` を読めるようにした（[automation-flows.md](automation-flows.md) の 3.4 節）。
- **組織の状態**：`orgs.migrating`（組織の移動の書き込みの止め、503 `ORG_MIGRATING`）と Sandbox の列を足した（[orgs-users-and-auth.md](orgs-users-and-auth.md) の 3.1 節）。
- **上限**：一括の問い合わせは `bulk.query` の予算（[query-language-and-api.md](query-language-and-api.md) の 4.5 節）。利用者のコードの `tx.code_*` と、名前空間ごとの内訳を登録簿に足した（[governor-limits.md](governor-limits.md) の 4 節）。
- **メタデータの部品**：`report_types` を足し、部品の鍵に形のバージョンを含めた（ADR-0007 の注記）。
- **`records.parent_id`**：主従の 1 本目の親に加え、活動の主の親を指す（[data-storage.md](data-storage.md) の 3.1 節）。
- **data-model**：`shard_no` で分割する表は 13。統合の工程では索引だけに保つとしたが、次の工程（下）で正本に改めた。
- **データモデルの完成（2026-09-28、既定案）**：[data-model.md](data-model.md) と [data-model/](data-model/) を、列・制約・索引・ER 図の正本にした（領域の文書は振る舞いの正本）。表は 171（`main` の RLS 147、`events` 3、`history` 1、RLS の外 20）、ER 図は 19。アーキテクチャの決定は変えず、次を決めた（詳しくは data-model.md の 8 節）。
  - SQL の予約語の列の名前を改めた（`is_unique`、`can_*`、`sort_order`、`trigger_order`、`from_at`・`to_at`）。`permission_sets`・`profiles` の主キーを `ps_id`・`profile_id` にした。
  - レコードの ID に接頭辞を持たず、`records` に `(org_id, id)` の索引を足した。
  - `change_events`・`org_events` を `event_id` の範囲で分割し、主キーを `(org_id, event_id)` にした（ADR-0033 の `event_id` の一意を分割の表で守るため）。`field_history` の主キーに `source_id` を足した。
  - 期限で動く仕事は `jobs.available_at` で予約し、組織をまたいで表を走査する役割を作らない。Worker の class に `maintenance` を足した。
  - 外部キーはメタデータと設定の表の間だけに張る。
  - 足りない表を最小で定めた：`sso_mfa_policies`、`profile_record_types`、`org_sharing_state`、`org_usage_hours`、`autonumber_counters`、`stats_parent_counts`。
- **数値の正本**：上限と割り当ては [governor-limits.md](governor-limits.md)。保持と消去は [security.md](security.md) の 7 節。SLO とアラートは [runbooks/README.md](../runbooks/README.md)。漏えいの経路は [security.md](security.md) の 4 節。量と台数は [capacity.md](capacity.md)。
- **検証の工程（2026-09-28）**：「未検証」の本家の振る舞いと AWS・部品の事実を、本家の PDF・ヘルプの本文、AWS の資料と Price List API、Wasmtime・QuickJS-ng・Better Auth の資料で確かめ、出典と確認日を付けた。確かめられないもの（試用の組織か PoC が要るもの）は「未検証」のまま、確かめる Story を添えた。設計を変えた・注記したものは次のとおり。
  - SLO の窓を 28 日から他の題材と同じ 30 日の移動の窓に直し、エラーバジェットを約 43 分、速い燃え方を 1 時間 14.4 倍にした（[runbooks/README.md](../runbooks/README.md) の 1 節、[ADR-0058](../decisions/0058-slis-and-per-org-resource-metrics.md) の注記）。
  - LEAK-012（検索の応答の時間から見えない一致を推し量れる）の既定の対策：1 ページごとに固定の候補のバッチ（3,000）を取り、バッチの全てを後で確かめ、下限の時間（600ms）まで待って返す。`more_may_exist` を見えない候補で変えない。残るリスク（下限を超えた要求、繰り返しの平均の比べ）は [search.md](search.md) の 6.4 節（[ADR-0032](../decisions/0032-search-permission-post-filter.md) の注記）。
  - 本家の Apex は API のバージョン 67.0 から既定で利用者の権限で動く。本システムの既定と同じ向きになった（ADR-0049 の注記。決定は変えない）。
  - 本家はフローの要素の数の上限（2,000）をなくしていた。本システムは CPU 時間の近似が粗いので残し、差として移行の文書に書く（[ADR-0025](../decisions/0025-flow-definition-and-bulk-engine.md) の注記）。
  - **SSO の MFA と特権を持つ利用者のパスキー**（利用者の指示による推奨の既定案。本家の 2026 年の方針に揃えた）：SSO でも IdP の `amr`（OIDC）・`AuthnContextClassRef`（SAML）を接続ごとの受け入れの一覧と比べ、確かめは既定で有効、組織の管理者は理由を記録した時だけ無効にでき監査に残る。主張がない・一覧にない時は SSO の後に本システムの 2 つ目の要素を求める。特権を持つ利用者（`modify_all_data`・`manage_users`・`customize_application` のどれか）はパスキーだけで TOTP を許さず、`sso_bypass` の非常用の管理者は 1 人あたりハードウェアのキーを 2 つ持つ（[ADR-0044](../decisions/0044-authentication-better-auth-sso-and-mfa.md) の注記、[orgs-users-and-auth.md](orgs-users-and-auth.md) の 6.3・6.4・14 節）。
  - Aurora・OpenSearch の仮に置いていた単価を Price List API で確かめ、保存を東京と大阪の 2 つ分で数え直して、本番の費用を約 44,500 USD/月にした（[infrastructure.md](infrastructure.md) の 9 節）。
  - 項目の変更の履歴で `long_text` を選べる型に戻し、「変わった」だけを記録する形に揃えた（ADR-0047 と [audit-and-field-history.md](audit-and-field-history.md) の食い違いを直した）。
- 各領域の「他の領域への依頼」は、この工程で持ち主の文書へ反映した（一覧は [data-model.md](data-model.md) の付録 A と、各文書の「2026-09-28」の書き込み）。領域ごとの決定は、各文書の「決定」の節にある。

持ち越し（法務、計測・PoC・選定で決めるもの）：

| 項目 | 理由 | いつ・どう決めるか |
| --- | --- | --- |
| 法務の確認待ち（L1〜L11） | 法務 | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた spec を承認しない |
| 1 トランザクションの上限の値、組織ごとの割り当ての値、エディションの分け方と価格 | 計測・PM | E2 の着手前に PM がエディションを決め、E3 で初期値を置き、E12 の負荷試験で値を決める（[governor-limits.md](governor-limits.md)） |
| ピボットの索引を全項目に張るか、trigram の索引 | PoC | E3 の PoC（[ADR-0010](../decisions/0010-record-tables-partitioning-and-pivots.md)） |
| 所有者の条件のルールの結合の速さ、`G_me` の読みの p99 | PoC | E4 の PoC（[sharing-and-record-access.md](sharing-and-record-access.md) の 15 節） |
| 日本語の解析器（kuromoji か Sudachi）、OpenSearch の 1 文書の大きさと台数 | PoC | E5 の着手前の PoC（[ADR-0031](../decisions/0031-search-index-and-japanese-analysis.md)、[capacity.md](capacity.md) の 7.1 節） |
| `history` のクラスタの Aurora の種類（Standard か I/O-Optimized）と台数 | 計測 | E11 で I/O を測る |
| 利用者のコードの燃料と CPU 時間の換算の係数、実体化の時間 | PoC | E13 の前の PoC（[ADR-0048](../decisions/0048-user-code-engine-quickjs-ng-on-wasmtime-fuel.md)） |
| IdP ごとの `amr`・`AuthnContextClassRef` の受け入れの一覧の既定値（特に、フィッシングに強いとみなす SAML のクラス） | 選定 | E2 の `org-sso-saml-oidc` で主な IdP の返す値を確かめて決める（[orgs-users-and-auth.md](orgs-users-and-auth.md) の 6.4 節） |
| 検索の 1 ページの下限の時間（600ms）と固定の候補のバッチ（3,000）の値 | 計測 | E5 の `search-api-post-filter` で、固定のバッチの後の確かめの p95 を測って決め直す（[search.md](search.md) の 6.4 節） |
| 分析用の写し（レポート）の置き場所 | PoC | S2 の前に別の ADR |
| S3 の最大の組織（50 億件）の置き方と共有の再計算 | 設計 | S3 の前に別の ADR（ADR-0005 の持ち越し） |
| 本家の振る舞いで未確認のもの（フローの再帰の回数、承認者のアクセスとロックを越える自動化、活動の見え方、レポートの集計が見えない行を数えないか、数式・積み上げ集計の FLS、レイアウトの必須が API に効くか、リストビューの上限、Partial Copy の件数） | 確かめるだけ | 2026-09-28 に公開の資料で確かめられるものは確かめた（項目の数、Sandbox の種類と容量、承認の数、入力規則の数など）。残りは各文書の「未検証」に添えた Story で、試用の組織で確かめる |

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「項目やレコードの種類を足すと、すぐに使えて、ほかの会社は何も気づかない。保存した値は、利用者が見ていた項目に入り、別の項目には入らない。項目を消すと、値はどこからも消え、新しい項目に現れない。期限までに取り消せば、全部が元どおりになる。一覧と検索は、最後に保存した値を見つけ、消したものは見つけない。見えるのは、会社の規則が見せてよいとするレコードだけで、規則を変えている間も同じである」である。この約束がどの順番で壊れるかだけを探して、メタデータ、画面、保存、ごみ箱、共有、積み上げ集計、検索、デプロイ、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

1 つの表に全ての会社の値を入れ、項目を番号で指し、番号を使い直さないことは、正しかった。項目を足しても表は増えず、ほかの会社は待たない。保存の時に、ロックの下でバージョンを確かめることも、正しかった。穴は、その外側にあった。画面を開いてから保存するまでの間、消してから取り消すまでの間、後で動くように予定した仕事、正本から作る写しである。文書のままだと、約束の壊れ方が 8 つあった。表の最後の 4 行は、リージョンの切り替え、メモリーの上の写し（Valkey）、1 つの状態に 2 つの理由が重なる所を、合わせて調べて見つけたものである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 保存した値が、見ていた項目と別の項目に入る（DOC-470） | 営業の人が画面を開く：項目「メモ」が見える → 管理者が「メモ」の名前を変える → 空いた名前「メモ」で、別の項目を作る → 営業の人が保存する：画面は名前で送るので、値は新しい「メモ」に入る。バージョンの確かめは、保存の要求が届いた後の変更しか見つけない | 画面は、項目を `field_id` で送る。その項目が消えていれば 400 で断り、打った値を画面に残す（[metadata-and-runtime.md](metadata-and-runtime.md) の 4.4 節、[ui-layouts-and-list-views.md](ui-layouts-and-list-views.md) の 6 節、[ADR-0003](../decisions/0003-metadata-driven-runtime.md)、[ADR-0023](../decisions/0023-layouts-and-record-page-composition.md)） |
| 型の変更を戻すと、値が消えるか、古い値に戻る（DOC-471） | デプロイで、文字の項目を数の項目に変える → 値を保存する → デプロイを戻す：古い `field_no` へ向け直すだけなので、保存した値がない → 15 日後に、予定した消去が、また使っている `field_no` の値を全部消す | 元の型へ、もう一度変換する。残してある古い値は、今の値と同じ意味の時だけ使う。変換が終わるまで、古い値を消さない（[metadata-and-runtime.md](metadata-and-runtime.md) の 5.2 節、[sandboxes-and-deploy.md](sandboxes-and-deploy.md) の 6.5 節、[ADR-0006](../decisions/0006-data-dictionary-and-field-lifecycle.md)、[ADR-0040](../decisions/0040-deploy-validation-and-rollback.md)） |
| 取り消した後に、予定した消去が走る（DOC-472） | 項目を消す → 取り消す → 最初の削除から 15 日たつ：予定した仕事が、今の状態を見ずに値を消す。または、消す → 取り消す → もう一度消す：2 回目の期限の前に、1 回目の仕事が消す。ごみ箱のレコードも同じ | 予定した仕事は、ロックの下で今の状態と期限を見てから消す。期限がまだなら、予定し直す。ごみ箱は、`in_bin` から `purging` へ、1 つの条件付きの更新で変えられた時だけ消す（[metadata-and-runtime.md](metadata-and-runtime.md) の 5.3 節、[data-storage.md](data-storage.md) の 5.3 節、[ADR-0006](../decisions/0006-data-dictionary-and-field-lifecycle.md)、[ADR-0011](../decisions/0011-recycle-bin-and-purge.md)） |
| 一覧がレコードを落とし、同じ一意の値を 2 つ保存できる（DOC-473） | 項目を消す → 整合の検査が、その項目の索引の行を余分な行として消す → 項目を取り消す：索引の行がないレコードは、一覧に出ない。または、管理者が索引の指定を付ける → すぐにその項目で探す：前からあるレコードの行が、まだない | 消した項目の索引の行も、期限まで作り続ける。索引と一意の指定は、前からあるレコードの行を全部作ってから効かせる（[metadata-and-runtime.md](metadata-and-runtime.md) の 5.3・5.5 節、[data-storage.md](data-storage.md) の 6 節、[data-model/metadata.md](data-model/metadata.md)） |
| 検索の対象にした項目が、検索に出ない。消した値が、索引に戻る（DOC-474） | 項目を検索の対象にする → 作り直しの仕事が文書を書く：番号（`row_version`）が前と同じなので、OpenSearch が全部断る。または、indexer がレコードを読む → レコードを完全に消し、文書も消す → 60 秒より後に、indexer が書く：OpenSearch は、消した文書の番号をもう覚えていない。または、組織の全体を前の時点に戻す → 検索を作り直す：番号が前より小さいので、断られる | 番号を、1 つのスナップショットで読んだ `row_version` と `metadata_version` の和にする。文書を消す代わりに、値のない印を書く。組織を戻した時は、文書を消し、60 秒より長く待ってから書く（[search.md](search.md) の 4.5・4.6 節、[ADR-0031](../decisions/0031-search-index-and-japanese-analysis.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md) の D） |
| ごみ箱の商談を理由に、取引先が見え続ける。戻した商談が、見えるはずの人に見えない（DOC-475） | 商談を消す → その所有者が取引先を開く：商談を理由に親を見せる行が残っている。または、商談を消す → 共有ルールを足す：ルールの仕事は、生きているレコードだけを読む → 商談を戻す：ルールの行がない | 消す時に、親を見せる行も消す。戻す時は、新しいレコードと同じに、全てのルールで評価し直す（[sharing-and-record-access.md](sharing-and-record-access.md) の 6.3 節、[data-storage.md](data-storage.md) の 5.2 節、[ADR-0011](../decisions/0011-recycle-bin-and-purge.md)、[ADR-0015](../decisions/0015-sharing-reasons-and-where-they-live.md)） |
| 規則のもとを変えても、見える人が変わらない（DOC-476） | 共有ルールが使う数式を変える：前からあるレコードの行を、作り直さない。または、ルールが使う項目の型を変える：変換で空になった値の行が残る。または、2 人の管理者が、上司を外す変更と、部下を入れる変更を同時に行う：互いを見ないので、外した上司が部下のレコードを見られる。または、元の所有者の共有を許す → 書く前に、所有者が変わる：消えるはずの共有が残る | 数式や型を変えた時も、新しい `rule_id` で行を作り、できてから切り替える。所属を変える仕事は、組織ごとに 1 つのロックを取る。手で共有する時は、先にレコードをロックする（[sharing-and-record-access.md](sharing-and-record-access.md) の 6.3・7.1〜7.3 節、[ADR-0015](../decisions/0015-sharing-reasons-and-where-they-live.md)、[ADR-0016](../decisions/0016-recalculation-rule-versions-and-skew.md)） |
| 親の合計が、子と合わない（DOC-477） | 子の保存が、親の合計を直す（まだ確定していない） → Worker が、同じ親の子を読む：保存の前の値が見える → 保存が確定する → Worker が、古い合計で上書きする | 数え直す時は、先に親の行をロックし、その後で子を読む（[automation-flows.md](automation-flows.md) の 7.3〜7.5 節、[ADR-0027](../decisions/0027-roll-up-summaries-incremental-with-reconciliation.md)） |
| リージョンを切り替えて戻すと、値が別の項目に入り、失った値が検索に出る（DOC-478） | 東京で項目「電話」を足す → 大阪へ届く前に、東京が落ちる → 大阪で項目「メモ」を足す：同じ番号になる → 東京へ戻し、「メモ」に保存する：東京の Valkey に残る部品は、その番号を「電話」としている。または、東京に残った索引を使う：失った値の文書も番号は同じなので、整合の検査は「差がない」と数える。または、失った保存のイベントが、もう外の相手に届いている | 切り替えの直後に、バージョンと項目の番号を 1,000 ずつ進める。東京へ戻す時も、索引と Valkey は空で始める。失ったレコードごとに、隙間のイベントを出す（[infrastructure.md](infrastructure.md) の 7.1 節、[disaster-recovery.md](../runbooks/disaster-recovery.md) の B、[ADR-0057](../decisions/0057-disaster-recovery-osaka-warm-standby.md)） |
| 外した共有や権限で、見え続ける（DOC-479） | 共有ルールを外す → 新しいバージョンを Valkey に書く → その書き込みを受け取っていない複製が、主になる → 次の変更まで、読みは古いルールで答える。または、遅い要求が、権限の割り当てを読む → 管理者が権限を外し、写しを消す → 遅い要求が、古い権限を写しに書き戻す | バージョンの写しは 60 秒で消え、なければ writer から読む。権限の割り当ては、写しを持たず、要求ごとに DB から読む（[metadata-and-runtime.md](metadata-and-runtime.md) の 4.3 節、[sharing-and-record-access.md](sharing-and-record-access.md) の 3.3 節、[data-model/stores.md](data-model/stores.md) の 1 節） |
| 消した項目が、ひとりでに戻る。戻した項目に保存した値が消える（DOC-480） | 項目の型を変え始める → 終わる前に、その項目を消す → 変換が終わる：状態を `active` に戻すので、項目も戻る。または、変換の間に消し、すぐに取り消す：書けるようになる → 値を保存する → 変換が終わる：値を写した後なので、保存した値が消える。または、積み上げ集計を消す → 子を保存する → 取り消す：古い合計が出る | 削除中かどうかは `deleted_at` だけで表し、変換の進みを表す `state` と混ぜない。積み上げ集計は、戻す時に数え直す。準備の仕事は、始めた後に定義が変わっていたら、やり直す（[metadata-and-runtime.md](metadata-and-runtime.md) の 4.1・5.3 節、[automation-flows.md](automation-flows.md) の 7.4 節、[ADR-0006](../decisions/0006-data-dictionary-and-field-lifecycle.md)） |
| 止める理由が 2 つある時、1 つを解くと開く（DOC-481） | 組織を未払いで止める（`read_only`） → 運用者が、壊れたデータを直すためにも止める：同じ値なので、何も残らない → 支払う → 直している途中で、書けるようになる。または、乗っ取りの疑いで利用者を凍結する → 別の管理者が無効にする → 有効に戻す：凍結も消える。または、承認の後もロックを残すレコードを、もう一度申請する → 取り消す：前のロックも外れる。または、宛先が 72 時間失敗して止まる → 管理者が「もう送らない」と決める：書く所がない → 別の人が再開する：送らないはずの相手に届く | `status` には段だけを書き、止める理由は `stops` に 1 件ずつ置く。解く時は、その理由の 1 件だけを消し、1 件でも残れば止まったままにする。承認のロックは、申請ごとに 1 行にする（[data-model.md](data-model.md) の 3.12 節、[orgs-users-and-auth.md](orgs-users-and-auth.md) の 3.1・5.2 節、[events-and-integrations.md](events-and-integrations.md) の 5.2 節、[automation-flows.md](automation-flows.md) の 8.4 節、[ADR-0043](../decisions/0043-orgs-editions-licenses-and-users.md)） |

- **採らなかった案**：
  - 画面を開いた後にメタデータが変わっていたら、必ず断る。値は守れたが、関係のない変更でも、打った値を入れ直すことになる。
  - 空いた項目の名前を、しばらく使えなくする。画面は何日でも開いたままにできるので、画面の守りには足りない。
  - 型の変更を戻す時に、消去の予定だけを取り消す。値は消えないが、変換の後に保存した値が、古い値に戻った。
  - 検索の番号が同じでも受け取る（`external_gte`）。遅れた書き込みが、前の設定で作った文書で上書きした。
  - 親が変わっていない時だけ、数えた合計を書く。整合の検査では足りた。新しい定義を作っている間の保存は、親を直さないので、変わったことに気づけなかった。
  - ルールの行を、型の切り替えの後に作り直す。作り終わるまで、見せてはならない人に見せた。
  - 変換の間は、項目を消せなくする。これでも守れるが、消したい管理者を、変換の終わりまで待たせる。消す前の状態を覚えて戻す形は、消している間に変換が終わると、項目に二度と書けなくなった。
  - 止める理由を、種類ごとに 1 件だけ持つ。未払いと容量の超過は同じ種類なので、片方を解くと開いた。
- **あわせて直した食い違い**：
  - ごみ箱から戻す時に、空にした参照は、まだ空の時だけ戻す。前は、その間に選び直した親を、元の親で上書きした（[data-storage.md](data-storage.md) の 5.2 節）。
  - 子を新しい親につなぐ保存は、確定の前に、親がごみ箱に入っていないかをもう一度見る。前は、親を消す操作と同時に動くと、消えた親を指す子が残った（[metadata-and-runtime.md](metadata-and-runtime.md) の 6.1 節）。
  - 組織を別のクラスタへ移す時、元のクラスタの書き込みの止めを外さず、保存は書く先のクラスタの止めを見る。前は、前の置き場所を覚えているタスクが元のクラスタに保存し、その値がなくなった。止めとバージョンを持つ `orgs` は `control` にあるとしていたので、S2 で主のクラスタを分ける時に、この 2 つの列をレコードと同じクラスタへ移す（[infrastructure.md](infrastructure.md) の 6.1 節、[ADR-0056](../decisions/0056-org-migration-by-row-filtered-logical-replication.md)）。
  - 積み上げ集計が使う数式や、集計する項目の型を変えた時も、定義の変更として数え直す（[automation-flows.md](automation-flows.md) の 7.4 節。モデルでは試していない）。
- **決めずに残したもの**：
  - （同じ日に PM が決めた。下の「空いた名前」）名前を変えて空いた項目の名前を、すぐに別の項目に使えるようにしておくか。REST API、一括の取り込みのファイルの見出し、Web からのリードのフォームは、項目を名前で受けるので、使い直されると、その値は新しい項目に入る。フロー、リストビュー、レポートは `field_id` で指すので、起きない。
  - 規約の違反で止めた組織が、削除の猶予の間に、データを書き出せるか（[orgs-users-and-auth.md](orgs-users-and-auth.md) の 3.3 節）。
- **残る制限**：
  - 型の変換で空になった値と、変換の後に利用者が自分で空にした値を、見分けられない。デプロイを戻すと、どちらも前の値が戻る。
  - 計画外の切り替えの前に開いた画面は、`row_version` が同じで中身の違うレコードを、上書きすることがある。

「項目を自由に足しても、なぜ DB の表は増えないのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、DB の分離のレベルと時計のずれ、同じ時に 3 人以上が変える場合、祖父母まで続く積み上げ集計、1 つのルールが 2 つの数式を使う場合、一括の取り込みとフローを通した保存、2 回続けて起きるリージョンの切り替えである。

## 2026-12-24：止めた人の、別の入口の見直し

無効にした人が、新しい利用者として入れる順番があった（DOC-529）。パスワードで入っていた人を無効にする → 組織が「初めての時に作る」を有効にする → その人が SSO でログインする、の順で起きる。`federation_id` が合う人だけを探していたからである。

同じ `username` かメールアドレスの利用者がいれば、凍結・無効の人も含めて、作らずに拒むことにした（[orgs-users-and-auth.md](orgs-users-and-auth.md) の 6.4 節）。凍結の理由は前から `stops` に 1 件ずつ持ち、無効とは別の欄なので、重なっても片方は消えない。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

利用者を凍結する時に、途中だったログインが何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 凍結した利用者が、そのまま使い続ける（DOC-564） | 利用者がログインし、状態に問題がない → 凍結が、利用者の行を書く → 凍結が、見えているセッションを終える → 途中だったログインが、セッションを作る → 凍結が確定する → そのセッションの要求が通る | 要求のたびに、利用者の行の `status` と `stops` も見る（[orgs-users-and-auth.md](orgs-users-and-auth.md) の 6.5 節） |

- **往復は増えない。** 権限の形（`perm_shape`）を求めるために、要求の始めに、もう利用者の行を読んでいた。同じ読みで見る。
- **採らなかった案**：セッションを作る時に、利用者の行を取って見直す。守れるが、凍結の側の書く順も決めなければならない。要求のたびに見る方が、忘れる場所がない。
- **引き受けるもの**：なし。読む列が 2 つ増えるだけである。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：空いた名前

名前を変えて空いた項目の名前も、15 日は別の項目に使えないと、PM が決めた（DOC-482。[metadata-and-runtime.md](metadata-and-runtime.md) の 5.3 節）。前の名前で送り続ける連携は、値が別の項目に入る前に 400 を受けて、気づける。

- **案に足したこと**：
  - 項目を消して、管理者がすぐに確定した時も、名前を 15 日空けない。名前を変えた時だけにすると、この順番で値が別の項目に入った（使い捨てのモデルで確かめた）。
  - 名前を戻して、もう一度変えたら、15 日を数え直す。最初に空いた時から数えると、気づく前に日が来た。
  - オブジェクトの名前にも当てる。REST のパスと一括のジョブは、オブジェクトを名前で受ける。
  - Web のフォームは、知らない名前の値を捨て、送り手には同じ応答を返す。だれも気づけないので、Setup に出す（[sales-objects.md](sales-objects.md) の 9.1 節）。
- **残る制限**：15 日より長く間を空けて送る連携（月に 1 回の取り込みなど）は、気づく前に名前が空くことがある。
- **引き受けるもの**：2 つの項目の名前を入れ替えるには、15 日待つか、別の名前にする。

モデルは AI エージェントが書いたもので、人のレビューは受けていない。
