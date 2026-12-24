# Design log: X

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-04：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。その後の領域の工程と統合の工程での変更は、下の「統合」の節にある。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも E1〜E14 の PoC・試験で覆りうる。

- **テナント**：1 つ。RLS は本人だけの表に限る（[ADR-0004](../decisions/0004-single-tenant-and-visibility.md)）。
- **ID**：投稿・利用者・DM のメッセージは 64 ビットの `tid`。共通の UUIDv7 から外れる（[ADR-0002](../decisions/0002-post-ids-and-ordering.md)）。
- **fan-out**：プッシュとプルの組み合わせ。閾値の既定は 1 万フォロワー。写しは 800 件、アクティブ（30 日以内に読んだ）なフォロワーだけに配る（[ADR-0003](../decisions/0003-timeline-fanout-hybrid.md)）。
- **出来事のログ**：Kinesis Data Streams（オンデマンド）。仕事の待ち行列は SQS（[ADR-0005](../decisions/0005-event-log-and-outbox.md)）。
- **ランキング**：S1 は規則と軽いスコア。学習済みのモデルは S2（[ADR-0006](../decisions/0006-ranking-boundary.md)）。
- **アプリ**：React Native（Expo）で iOS・Android を MVP に含める。日本の利用者の大半がスマートフォンで使うため（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- **文字数**：本家と同じ重み付きの 280。数え方は公開の仕様から自前で実装し、`twitter-text` を使わない（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- **DM の暗号化**：MVP はサーバーの側の保存の暗号化（KMS）だけ。エンドツーエンドの暗号化は MVP の後（法務の L3 とあわせて決める）。
- **レート制限のヘッダー**：本家の `x-rate-limit-*` の形でなく、IETF の `RateLimit`・`RateLimit-Policy` の形にする（領域の工程で確定した。[ADR-0047](../decisions/0047-rate-limit-token-buckets.md)）。

## 2026-10-04：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。

- **出来事のログの流れ**：8 つにした（`posts`・`graph`・`engagement`・`moderation`・`accounts`・`views`・`dm`・`audit`）。`engagement` の鍵は `"{post_id}:{user_id mod 8}"`（[ADR-0023](../decisions/0023-counter-aggregation-and-reconciliation.md)）、`views` の鍵は閲覧者のセッションのハッシュ（[ADR-0024](../decisions/0024-view-counts-ingest-and-approximation.md)）。`dm` は ID だけを運び、データレイクへ写さない（[ADR-0035](../decisions/0035-dm-conversation-model-and-storage.md)）。ADR-0005 の表を直し、注記を残した。
- **Firehose へ直接書く記録**：ランキングの配信の記録（`ranking-served`）、API の計量（`api-usage`）、見える範囲の抜き取り（`visibility-audit`）、RUM（`rum`）は、確定した変更でないので Kinesis Data Streams を通さない（ADR-0005 の注記）。名前は `ranking-served` に揃えた（observability の `ranking-reasons` を直した）。
- **outbox の保持**：送った行を 1 時間残し、DR で大阪の Relay が直近 15 分を送り直す（[ADR-0056](../decisions/0056-disaster-recovery-osaka.md)）。ADR-0005 の「送れたら消す」を直した。
- **カウンターの位置**：ADR-0005 の「結果とシャードの位置を同じ `MULTI`」は Valkey のクラスタでは書けないので取り消した。数の写しは投稿ごとのハッシュに部分ごとの最後の連番を持って冪等に足し（ADR-0023）、シャードの位置は全消費者とも Aurora の `stream_checkpoints` に持つ（[ADR-0055](../decisions/0055-kinesis-consumers-and-valkey-clusters.md) の注記）。`vk-counters` は数と連番だけを持つ。
- **「Valkey の桁ごとの数」**：[README.md](README.md) の 7 節の engagement-and-counters の行と intent の旧い書き方。閲覧の数を確率で概算する方式（桁ごとに確率で足す数え方。HyperLogLog と並ぶ案）を指していたが、数の小さい投稿で誤差が 2% に収まらないので採らなかった（[ADR-0024](../decisions/0024-view-counts-ingest-and-approximation.md) の案 c）。今の形は「投稿ごとのハッシュ `pc:{post_id}` に、数の欄と、`engagement` の鍵の部分（`sub` = 利用者の ID の下 3 ビット、8 つ）ごとの最後の連番を持つ」（ADR-0023）。閲覧の数も同じハッシュの `view` の欄で、HyperLogLog は使わない（ADR-0024）。intent の同じ書き方も直した。
- **ミュートの向き**：ミュートは逆向きの表を持たない（[ADR-0012](../decisions/0012-viewer-sets-cache.md)）。2 つの向きはブロック（`blocks`・`blocked_by`）だけ。ADR-0007 を直した。
- **`ar:` の範囲**：全作者に持つ（直近 7 日・200 件。[ADR-0015](../decisions/0015-fanout-pipeline-and-burst-control.md)）。ADR-0003 を直した。作者の方式は別の `authors` の表を作らず `users.fanout_mode` に置く。
- **DR の `ar:`**：大阪では東京の Kinesis を読み直せないので、入口を開く前に、合わせに要る作者の `ar:` を Aurora から作る（ADR-0016 の注記、[infrastructure.md](infrastructure.md) の 7.5 節）。
- **`visible()` の面**：`ViewerContext.surface` を足した。面で変わるのはミュートの当て方と `interstitial` の扱いだけで、ブロック・鍵・削除・措置は面に関わらず同じ（ADR-0004 の注記、AGENTS.md）。
- **本人だけの表**：領域の文書が足した表（`ranking_feedback`、`dm_message_hidden`、`dm_requests`、`dm_settings`、`user_settings`、通知の表、`oauth_grants`、`data_export_requests` ほか）を ADR-0004 の一覧に足した。正本の一覧は [data-model.md](data-model.md) の 3 節。予約の投稿は MVP に含めない。
- **列の持ち主**：他の領域が求めた列を、持ち主の文書の表に足した。`users.account_mod`・`graph_version`・`fanout_mode`・`pinned_post_id`・`flags` と、新しい `user_settings`（`region`・`personalized_ranking`・`home_default_tab` ほか）は [accounts-and-auth.md](accounts-and-auth.md) の 12 節。`posts.region_code`・`has_media` と `drafts` は [posts-and-ids.md](posts-and-ids.md) の 12 節。DM の設定は `user_settings` の列にせず `dm_settings` に分けた。
- **フラグと設定の名前空間**：フラグは `release.*`・`ops.*`・`experiment.*`、決めた値は `policy.*`・`retention.*`・`legal.*`・`ts.*`（[delivery.md](delivery.md) の 3 節、AGENTS.md）。ランキングの A/B は `experiment.ranking.*` に揃えた（AGENTS.md の `release.ranking.*` を直した）。法務の確認待ちの振る舞いの門は `release.*` にし、`legal.l3.*` を `release.dm_report_evidence`・`release.dm_media_matching` に、`release.ranking.reasons` を `release.ranking_reasons` に、`policy.phone.max_accounts` を `ts.registration.max_accounts_per_phone` に改めた。`ops.timeline.rebuild_window` は `ops.timeline.rebuild_rate` に揃えた。
- **鍵**：通報の証拠の写しとメディアの隔離の置き場に、KMS の鍵 `ts-evidence` を足した（[ADR-0051](../decisions/0051-encryption-and-key-layout.md) の注記）。
- **Valkey の置き場所**：`pl:` は `vk-timeline` に置く（`vk-cache` から外した）。読み出しの命令の数（[capacity.md](capacity.md) の 3 節）を直した。閲覧者の集合は 1 回の Function で読む。
- **閲覧の流れの量**：1 レコード（25 件のバッチ）を 2 KB に揃えた（engagement-and-counters の値）。S1 のピーク 1.6 MB/秒・瞬間 4.8 MB/秒で、`views` も温めた量を 20 MB/秒にする。S3 は約 170 MB/秒で東京の上限の 8 割を超えるので、S2 の間に上限の引き上げを申請する（[capacity.md](capacity.md) の 5.3 節）。Ingest の口は `/i/views` に揃えた。
- **おすすめの負荷**：候補は S1 で 800 件、特徴の付加は軽いランクの後の 200 件だけ（[ranking-and-recommendation.md](ranking-and-recommendation.md)）。capacity の見積もりを合わせた。
- **検索とミュート**：ミュートした作者は投稿の検索から除くが、`from:` で指定したときは出す（[search-and-trends.md](search-and-trends.md) の 6.3 節、[follow-graph.md](follow-graph.md) の 4.5 節）。
- **アプリの段階の配布**：iOS は App Store の 7 日の段階的リリース（1% → 2% → 5% → 10% → 20% → 50% → 100%）、Android は 1% → 10% → 50% → 100%（[runbooks/README.md](../runbooks/README.md) の 3 節を直した。[ADR-0062](../decisions/0062-mobile-release-and-min-version.md)）。
- **品質と運用**：各領域の文書の「quality.md・runbooks への項目」を反映した。漏れの経路の表に、おすすめの続きのページ（`rk:`）、クライアントの手元の写し、運用者・T&S のコンソール、アカウントの状態の変更の直後、閲覧者の集合の更新の失敗、作った後のブロック（通知）を足した。DR の訓練の合格基準を足した。runbooks の手順を、作ったもの（3 つ）と計画のものに分けて一覧にした。
- **法務の確認待ちの追加**：通知の要約のメールと特定電子メール法を L11 として足した。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。利用者の行動の上限は [api-and-rate-limits.md](api-and-rate-limits.md) の 5.3 節。保持の期間は [security.md](security.md) の 7.1 節。負荷のモデルは [capacity.md](capacity.md) の 1 節。表と置き場所は [data-model.md](data-model.md)。
- **検証の工程での直し（2026-10-04）**：公式の資料を取得し直して、次を確かめ・直した。おすすめの今の構成（SimClusters、作者の減衰の下限、新しい作者の押し上げ。[README.md](README.md) の 1.3 節）、Chat の鍵の預け方（Juicebox。公式の文書で確かめ、未検証を外した）、情報流通プラットフォーム対処法の指定（2025-04-30 の 5 社の後、5 月に 4 社を追加）、申出から 7 日の期限（第三者の解説で確認、省令の条文は未検証）、CloudFront KeyValueStore の上限と、CloudFront Functions で国の見出しを読めること（[media.md](media.md)）、App Store の段階的リリースの割合、Kinesis の上限、IETF の `RateLimit` の草案（draft-11、まだ RFC でない）、公開 API の課金と上限、メディアの上限。help.x.com と blog.x.com は再び 403 で、そこにしかない値は未検証のまま残した。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-04：データモデル

データモデルの完全版（[data-model.md](data-model.md) と [data-model/](data-model/)）を作る工程で、領域の文書と ADR の間の名前と列の食い違いを次のとおり解いた。ADR の決定は変えていない。

- **正本の移動**：列・鍵・索引の正本を [data-model.md](data-model.md) と [data-model/](data-model/) に移した。領域の文書の「data-model への項目」は要点で、食い違ったらデータモデルに合わせて直す。
- **措置の要約の形**：`posts.mod_flags` をビット（`LABEL`・`REDUCE`・`REMOVED`・`AGE_GATED`・`GEO_WITHHELD`・`UNDER_REVIEW`・`NO_ENGAGE`・`MEDIA_REMOVED`）と地域の列 `posts.mod_geo` にし、`users.account_mod` もビットと `account_mod_detail` にした（[data-model.md](data-model.md) の 3.5 節）。[posts-and-ids.md](posts-and-ids.md) の `restricted`・`age_gated`・`geo_withheld` と [trust-and-safety.md](trust-and-safety.md) の `label`・`reduce`・`removed`・`geo` の食い違いを、この名前に揃えた。
- **作者の状態のバージョン**：`as:` のバージョンとして `users.state_version` を足した（[posts-and-ids.md](posts-and-ids.md) の 6 節が求めていたが、`users` の表になかった）。
- **本人だけの表の列**：`owner_id` に揃えた（`user_contacts`・`user_birthdates`・`dm_message_hidden`・`oauth_grants` の `user_id` を直した）。`user_contacts` に変更の保留の `slot`（`current`・`pending`）と HMAC の鍵のバージョンを足した。
- **`auth` スキーマ**：`auth.user.email`・`phone_number` に平文でなく HMAC の値を入れ、`auth.session` に IP を残さない（[security.md](security.md) の 5.3 節の「平文の列を持たない」を Better Auth の表にも当てる）。Better Auth のバージョンで動くかは E2 の `auth-signup-login` で確かめる。
- **通知のまとめ**：日ごとに分けた `notifications` には、領域の文書の部分の一意の索引 `(owner_id, group_key) WHERE is_open` を張れない（分ける鍵を含まないため）。開いている行を `notification_open_groups` の主キーで 1 つにし、まとめない種類の冪等は分ける鍵 `bucket_on`（元の投稿の `tid` の日）を含めた一意にした。
- **出来事の名前**：鍵の切り替えは `accounts` の流れの `accounts.protected_changed` に揃えた（[follow-graph.md](follow-graph.md) の `graph` の流れの `account.protected_changed` を直した）。投稿の措置は `moderation.action_applied` と `post.state_changed` を同じトランザクションで書く。
- **Relay の区画**：`relay_partitions` は表にせず、Valkey の `relay:lease:{n}`（なければ勧告的ロック）にした（[infrastructure.md](infrastructure.md) の 14 節を直した）。
- **足した表**：`notification_open_groups`、`processed_events`（DB に書く消費者の重複の記録）、`post_shard_map`・`engagement_shard_map`（S2。`graph_shard_map` と同じ形）。`legal_holds` の `from`・`to` は SQL の予約語を避けて `period_from`・`period_to` にした。
- **DB のロールと S2 のクラスタ**：サービスごとの DB のロールと列の単位の書き込みの権限（[data-model.md](data-model.md) の 3.3 節）、S2 のクラスタへの表の割り当て（S1 の `main` を `core` として残す。3.12 節）を決めた。
- **S2 で同じトランザクションを保てない書き込み（推奨。S2 の着手の時に ADR で確定する）**：
  - フォローと `users.graph_version`：バージョンを関係のクラスタの表（`graph_versions(user_id, version)`、`user_id` の分割）に移す。
  - 措置と要約：`moderation_actions`・`moderation_action_events` を対象と同じクラスタ・分割に置き（投稿・メディアは `posts`、アカウントは `accounts`）、案件・通報・法令の表は `core` に残す。ADR-0038 の「同じトランザクション」を保つ。
  - 投稿と `media` の `attached`：付け先の正本を `post_media`・`dm_messages.media_id` にし、`media.state` の `attached` は出来事から冪等に書く。付ける前の確かめ（`ready` で同じ作者）は書き込みの時に読む。

持ち越し（法務、計測・PoC・選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L11） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| fan-out の閾値、アクティブの定義、写しの形と件数、新着の窓、Worker と Valkey の 1 シャードの速さ | E5 の前の `fanout-poc` |
| 閲覧の数の取り込みの費用と誤差 | E6 の前の `view-count-poc` |
| 日本語の検索の索引の大きさ、Sudachi との比較 | E9 の前の `search-poc` |
| おすすめの候補の数と `ranking` のタスクの数（S1 の CPU が足りない見込み） | E10 の負荷試験 |
| Kinesis のシャードの分割の後、同じ鍵の連番が増え続けるか | E6 の `counter-aggregator` |
| 有害なメディアのハッシュの照合の提供者 | E11 の `media-hash-matching`（法務の L4・L7 とあわせる） |
| 「見えなくなった」の知らせ（`hidden`）を誰に送るか | E5（[clients.md](clients.md) の 4.4 節） |
| MediaConvert で 1 分の動画 p95 60 秒を守れるか、CloudFront の無効化の時間 | E7 の `video-transcode`・`media-delivery-and-takedown` |
| ElastiCache の Valkey のバージョンとノードの記憶、Global Datastore、KMS の要求のクォータ、サーバーの時計のずれ | E1 の着手の時 |
| S2 で同じトランザクションを保てない書き込み（[data-model.md](data-model.md) の 7 節。推奨は上の「データモデル」の決定） | S2 の着手の時に ADR を書く |
| 本家の振る舞いで未確認のもの（ヘルプセンターの値、6,800 万人、2012 年の講演の数値） | 公式の資料で確かめられなかった。未検証のまま、本システムの値を使う |

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「フォローしている人の投稿は、書かれてすぐ、ホームに 1 回出る。フォロワーが 100 人の人でも、1,000 万人の人でも同じ。消した投稿と、フォローを外した人・ブロックした人の投稿は、残らず、戻らない。フォローしている人の投稿が、黙って抜けることはない」である。この約束がどの順番で壊れるかだけを探して、fan-out、投稿、フォローの関係、端末、検索、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

フォロワーの多い作者の投稿を配らずに読む時に混ぜること、見える範囲を読む時に決めること、写しをいつでも作り直せる形にすることは、正しかった。穴の多くは、写しが「ある」ことを「全部そろっている」と読むところにあった。途中から始まった一覧、最後の書き込みを失ったレプリカ、変更を知らない集合、別のリージョンの写し、端末の古い写しは、どれも欠けていることが読み手から見えない。文書のままだと、約束の壊れ方が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| Valkey の一部を失った後、投稿が黙って抜ける（DOC-317） | ノードを失う → 作者が次の投稿をする：最近の投稿の一覧（`ar:`）が、その 1 件だけで始まる → 読む：前の投稿がない。または、作り直しが、空の写しを置いた後で止まる：読むたびに寿命が延び、ほとんど空のホームが残る。または、レプリカが昇格する：最後の書き込みだけが消え、写しは残るので、誰も作り直さない | 写しの頭に「この時刻より新しい投稿は全部ある」（`complete_from`）を持ち、足りない分は Aurora から読む。止まった作り直しは、次の読み出しがやり直す。喪失と昇格の後は、直近 5 分の出来事をもう一度処理する（[timeline-fanout.md](timeline-fanout.md) の 4.2・7 節、[infrastructure.md](infrastructure.md) の 7.2 節、[ADR-0014](../decisions/0014-home-timeline-replica-format.md)、[ADR-0016](../decisions/0016-timeline-rebuild-single-flight.md)） |
| フォロワーの多い作者の投稿が、全員のホームから消える（DOC-318） | 配らない作者の一覧（`fanout:pull_any`）を失う → 空の一覧として読む：誰の投稿を混ぜるかが分からない。または、瞬間のピークで「今から 7 日」と書く → 後の投稿では「もう入っている」ので書かない：期限が先に切れ、後の投稿が消える | 配らない投稿のたびに書く。全部入れ終えた印を持ち、印がなければ手元の写しを使い続けて、Aurora の writer から作り直す（[timeline-fanout.md](timeline-fanout.md) の 5.4・5.5 節、[ADR-0015](../decisions/0015-fanout-pipeline-and-burst-control.md)） |
| 書いたばかりの投稿や、フォローしたばかりの人の投稿が抜ける（DOC-319） | 投稿する → 配り終わる：読む人の写しはまだない → ホームを開く：作り直しが `ar:` を読む → その後で、別の消費者が `ar:` に入れる。または、フォローする → 過去の投稿を補充する → その人が投稿する：配る側が、フォローの行がまだ届いていない読み取りの複製を読む | `ar:` は、配る前に振り分け役が書く。補充は、フォローの行がどの複製からも見えるようになった後に、もう一度行う（同 5.1・8.1 節、[ADR-0055](../decisions/0055-kinesis-consumers-and-valkey-clusters.md)） |
| フォローを外した人の投稿が戻る。または、取り消した措置やブロックの後、投稿が戻らない（DOC-320） | 配る側がフォロワーを読む → フォローを外し、写しから除く → 遅れた書き込みが届く：読み出しは、返信先のフォローしか確かめない。または、措置で投稿が隠れる → 読み出しが写しから除く → 措置が取り消される：入れ直す人がいない | 読み出しは、全項目の作者をフォローしているかを確かめる。写しから除くのは、消した投稿と、フォローを外した人の投稿だけにする（同 6.4・8 節、[ADR-0003](../decisions/0003-timeline-fanout-hybrid.md)） |
| ブロックした人の投稿が、最大 1 時間ホームに出る。または、フォローしている人が鍵をかけると、その人の投稿が最大 1 時間消える（DOC-321） | 閲覧者の集合の写しが切れる → ブロックする：写しがないので何もしない → ホームを開く：遅れた reader から、ブロックのない集合を読み込む。または、2 つのブロックの更新が逆の順に届く：先の 1 件が「古い」と捨てられる。または、フォローしている人が鍵アカウントに切り替える：閲覧者の集合は、それを知らない | 写しがない間も番号（`vv:`）を書き、番号が飛んだら集合を読み込み直す。中身のない集合にも印を持たせ、「ない」と分ける。鍵アカウントの投稿は、隠す前にフォローを確かめる（[follow-graph.md](follow-graph.md) の 6 節、[ADR-0012](../decisions/0012-viewer-sets-cache.md)） |
| しばらく閉じていたアプリのホームで、間の投稿が抜ける（DOC-322） | 閉じている間に、1 ページより多く投稿がある → 開く：最初のページを、端末の古い写しに合わせる → 下へ辿る：続きは写しの終わりから取るので、間は取られない。または、配り終わるまでに 10 秒より長くかかる → 新着の確かめが、`since_id` の 10 秒前からしか読まない | 端末は、応答で切れ目なく埋まった「確かめた範囲」を持ち、続きはその端から取る。ホームの新着の窓を 5 分にする（[clients.md](clients.md) の 3.2 節、[timeline-fanout.md](timeline-fanout.md) の 6.3 節、[ADR-0049](../decisions/0049-client-data-layer-and-offline.md)） |
| リージョンを切り替えた後、投稿が抜ける。消した投稿が検索の索引に残る（DOC-323） | 大阪へ切り替える → 投稿する：複製された東京の読み終わりの位置が、大阪の流れの位置として使われ、出来事を読み飛ばす。または、東京へ戻す：残っていた写しが今の写しとして読まれ、大阪にいた間の投稿がない。または、検索を 2 時間前のスナップショットから戻す → 読み直せる出来事は 15 分ぶん：間の削除が入らない | 位置にリージョンを付ける。開く前に Valkey を空にし、流れは切り替えの時刻から読む。東京へは、大阪の書き込みを止めてから戻す。検索は、後から変わった投稿を Aurora から作り直す（[infrastructure.md](infrastructure.md) の 6.4・7.3〜7.6 節、[ADR-0056](../decisions/0056-disaster-recovery-osaka.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| 消した投稿の本文が、検索の索引に残る。鍵を開けた人の投稿が、検索に戻らない（DOC-324） | いいねの数を 2 回直す：OpenSearch が、文書のバージョンを 1 つずつ上げる → 投稿を消す：`state_version` を使う書き込みが「古い」と断られる（返す前の `visible()` が落とすので、利用者には出ない）。または、鍵をかけた時の作業の間に鍵を開ける：作者ごとに 1 つなので、2 つ目の作業が入らない | 投稿の分と作者の分の番号を文書の中に別に持ち、分ごとに比べる。作者の分の作業は番号ごとに作り、古い文書がなくなるまで繰り返す（[search-and-trends.md](search-and-trends.md) の 7.2・7.3 節、[ADR-0026](../decisions/0026-search-index-layout-and-visibility.md)） |

- **採らなかった案**：
  - 昇格の後に、`ar:` だけを読み直す。配った写し（`tl:`）から最後の投稿が抜けたまま残った。
  - 足りない分を、Aurora の writer から読む。reader の遅れは避けられるが、ノードを失った直後に、全員の作り直しが書き込みの DB に集まる。
  - 配る側が、フォローしたばかりの人の一覧も読む。全部の配りに読み出しが 1 つ増える。2 回目の補充は、フォローした時だけで済む。
  - 鍵をかけた時に、フォロワー全員の集合を捨てる。捨てた後に、遅れた reader から前の集合が読み込まれる順番が残った。
  - 検索の文書を、投稿と作者の番号の和を 1 つの番号にして、毎回全体を書く。DB が 1 つなら壊れないが、いいねの数を直すたびに本文を読み直す。S2 で DB が分かれると、和が正しい順にならない。
- **あわせて直した食い違い**：
  - `ar:` を書く部品が、[timeline-fanout.md](timeline-fanout.md)（振り分け役）と [infrastructure.md](infrastructure.md)・ADR-0055（消費者 `author-recent`）で違った。振り分け役に揃えた。
  - 作り直しが Aurora から読むのは作者ごとに 50 件までで、それより多く書く作者の投稿が欠け、PROP-TL-002（作り直しても同じ結果）に反した。7 日ぶんを読む。
  - 配れずに DLQ に残った投稿は「作り直しで戻る」とあった。よく読む人の写しは作り直しにならないので、再投入するまで出ない。
  - 続きのページの引数が、[timeline-fanout.md](timeline-fanout.md) では `max_id`、API とクライアントの文書では `until_id` だった。`until_id` に揃えた。
  - S2 で逆向きの表が遅れても「追いつけば欠けは埋まる」とあった。済んだ配りはやり直されないので、2 回目の補充で埋める（[follow-graph.md](follow-graph.md) の 10 節）。
- **残る制限**：
  - 読む人ごとの「フォロワーの多いフォロー先」（`pl:`）は、最大 10 分古い。10 分の間に 1,000 人未満から閾値を超えた作者の投稿は、その間、一部の人のホームに出ない。
  - 切り替えの直前の最大 1 分に確定した削除・ブロック・措置は、投稿と同じく失われる（NFR-005 の範囲）。消した投稿がまた見える。端末が覚えておいて送り直し、失った時間を利用者に出す（DOC-327。2026-12-24 の PM の決定。下の「重なりと、失った操作」）。

「フォロワー 1,000 万人へ、投稿をどう届けるのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、おすすめの並び、プロフィールと会話の一覧、表示の数、ミュートの語、名前を続けて変えた利用者の検索（`users-v1`）、投稿の直後に Valkey が記憶の不足でその一覧を追い出す場合、複製の遅れの間に昇格が 2 回続く場合、10 秒ごとの primary の確かめが止まっている間である。

## 2026-12-24：セッションの写しの見直し

取り消したセッションが、Valkey の写しから使えてしまう順番があった（DOC-365）。要求が写しを引く（ない）→ `auth.session` を読む（有効）→ 利用者がほかの端末からログアウトさせ、写しを消す → さっきの要求が、読んだ値で写しを作る。5 秒が目標なのに、最長 10 分使えた。API のトークン（5 分）も同じだった。

「作りかけ」の印を先に置き、その印が残っているときだけ写しにする形に改めた。行は書き込みの主から読み、消す処理は outbox の出来事（`accounts.sessions_revoked`）でもう一度行う（[accounts-and-auth.md](accounts-and-auth.md) の 6.2・6.3 節）。どの直しが必要だったかと、採らなかった案は、同じ穴のあった [Airbnb の題材の記録](../../../airbnb/docs/architecture/design-log.md)（同じ日の「セッションの写しの見直し」）に書いた。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：数の書き戻しと、主の交代の見直し

いいねなどの数が、週ごとの照合まで小さいまま残る順番が 2 つあった。

- **書き戻しの間の変化が写らない**（DOC-401）：数を読む → いいねが付き、対象の集合に入る → 読んだ数を書く → 集合を消す。いいねの分の印も消える。集合を脇へ移してから読む形にした。
- **主が替わると、最後の数件が消える**（DOC-402）：いいねを足す → 位置を進める → 複製される前に主が替わる。`pc:` は残っているので、「Valkey を失ったとき」の手順は始まらない。主の番号が変わったら、最初の足し算の前に、2 分前へ戻って読み直す形にした。次の書き戻しの時に気づく形では、その前に足した新しい出来事が連番を進め、失った分が戻らなかった（[engagement-and-counters.md](engagement-and-counters.md) の 4.4 節）。数と対象の集合は別のシャードにあるので、集合だけを失う順番もある。読み直した出来事は、数に足さなくても、集合には入れる。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：アカウントを止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、アカウントの状態に当てた（DOC-467）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 乗っ取りのロックが、本人の確かめなしで解ける | 本人が「自分ではない」と申し出て、ロックする → 投稿に措置が付き、凍結になる → 異議が通り、凍結が終わる → 通常に戻る | 理由を別々に持ち、状態は残っているものから求める（[accounts-and-auth.md](accounts-and-auth.md) の 8.1 節、[ADR-0044](../decisions/0044-account-states-deletion-and-age.md)） |
| 凍結が、停止とログインで解ける | 凍結される → 本人が停止する → 30 日の中でログインし、戻す → 通常に戻る | 同じ |
| 乗っ取った人が、データを書き出せる | ロックする → 措置が付き、凍結になる → 書き出しは凍結の間も受け付ける | 書き出しは、状態ではなく `locked_at` を見て止める（[security.md](security.md) の 7.5 節、[ADR-0064](../decisions/0064-personal-data-export-scope-and-format.md)） |
| 本人を確かめている間に、アカウントが消える | 乗っ取った人が停止する → 本人が申し出て、ロックする → 30 日が過ぎ、削除が始まる | ロックがある間は削除に進めない。ロックを解く前に、停止の申し出も本人に見せる（[accounts-and-auth.md](accounts-and-auth.md) の 8.2 節） |

- **猶予の起点も直した。** 停止の 30 日を、状態が変わった時刻から数えていた。ほかの理由で状態が動くと、数え直しになる。`deactivated_at` から数える。
- **採らなかった案**：状態の遷移の表に矢印を足すだけにする。前の状態を覚えていないので、凍結が終わった時に、ロックへ戻すかを決められない。
- **残る制限**：S2 で措置とアカウントの DB が分かれると、同じトランザクションで計算し直せない。知らせが逆の順に届くと、終わった措置がまた効く。措置ごとに番号を持ち、新しい知らせだけを当てる形を、S2 の ADR で決める。

**後から足した 1 つ**（同じ日。DOC-510）：理由を 1 件 1 行にしても、読む順を決めないと、また片方が消えた。同じ投稿に、2 つの措置が同時に付く → どちらも、相手の行を見る前に要約を計算する → 後から書いた要約に、先の措置がない → `visible()` は要約を見るので、先の措置が効かない。対象の行をロックしてから、残っている理由を全部読む形にした。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

ロックの間も、読み出しだけのログインはできる。途中だったログインが、ロックが外れた後に何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| ロックが外れた後に、乗っ取った者のセッションで投稿できる（DOC-560） | 乗っ取った者がパスキーを確かめる → ロックし、全セッションが終わる → 途中だったログインが、セッションを作る → 本人が、前からあるパスキーで確かめる → 乗っ取った者のパスキーを外す → ロックを外す | 外すトランザクションが、本人が確かめに使った 1 つを除いて、全セッションを取り消す（[accounts-and-auth.md](accounts-and-auth.md) の 6.3 節） |
| 外したパスキーで、ロックが外れた後に入られる（DOC-560） | 同じ始まり → 本人が確かめ、パスキーを外す → ロックを外し、ほかのセッションを取り消す → 途中だったログインが、セッションを作る | 作る時に、使った手段がまだあることを見る（同 6.3 節） |

- **2 つとも要った。** 外す時に取り消すだけでは、その後にできるセッションが残る。手段を見るだけでは、ロックの間にできたセッションが残る。
- **採らなかった案**：ロックの間は、ログインも止める。守れるが、本人が確かめに進めなくなる。
- **引き受けるもの**：本人も、確かめに使った端末のほかでは、もう一度ログインする。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：停止の知らせと、前の連絡先の見直し

停止にも、連絡先の変更にも待ちがある。待ちの間に本人が気づけるかと、待ちが過ぎた後に本人が戻れるかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない停止で、アカウントが消える（DOC-572） | 乗っ取った者がアカウントを停止する → 30 日たつ → 消える。その間、だれにも知らせない | 停止した時と、満了の 3 日前に知らせる。「自分ではない」で `locked_at` が入る（[accounts-and-auth.md](accounts-and-auth.md) の 8.2 節） |
| 前からの連絡先で、本人を確かめられない（DOC-577） | 乗っ取った者が連絡先を替える → 保留が過ぎ、前の連絡先が消える → 本人が取り戻しに来る → 前からの連絡先が残っていない | 30 日の中に替えられた連絡先を、全部残す。知らせと本人の確かめだけに使う（同 6.3 節） |

- **1 つだけ残す案は、どちらを選んでも足りなかった。** 最後の 1 つだと、続けて 2 回替えられた時に、本人の連絡先が残らない。最初の 1 つだと、本人が自分で替えた後に、ほかの人に替えられた時に残らない。
- **全部残すだけでも、足りなかった。** 見直しの後も、乗っ取った者の連絡先が「前の連絡先」として残り、知らせにも、本人の確かめにも使えた。見直しで残さなかったものは、ここからも消す。
- **残る制限**：30 日の間、今と前のどの連絡先も端末も見ない人は、気づけない。
- **引き受けるもの**：替えられた連絡先を、暗号化して 30 日持つ。知らせが、停止のたびに 2 回増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：重なりと、失った操作

人の判断を待っていた 3 件を、PM が案のとおりに決めた。

| 何が起きるか | 決めたこと |
| --- | --- |
| ホームをこまめに見るアプリほど、重ねて返した投稿で月の上限を使い切る（DOC-325） | `since_id` の重なりは数えない（[api-and-rate-limits.md](api-and-rate-limits.md) の 6.1 節） |
| 同じ投稿が、別の人のリポストで 2 回出る（DOC-326） | 端末が 1 つにまとめ、リポストした人の名前を足す（[clients.md](clients.md) の 3.2 節） |
| 切り替えの直前に消した投稿が、また見える（DOC-327） | 端末が、削除・ブロック・鍵を送り直す。端末にないものは、失った時間を出す（同 4.5 節） |

- **案に足したこと**：
  - 計量で数えないのは、前に返した範囲の中だけにした。案のまま「`since_id` 以下は数えない」とすると、今の時刻の ID を渡し続けるアプリの投稿が 1 件も数えられない。短い列を全部試すと、案では 5,418 通りのうち 3,206 通りで数え漏れがあり、範囲を覚える形では 0 だった。正しく聞くアプリが二重に数えられる列は、どちらも 0 だった。
  - 送り直すのは、対象ごとに最後の状態だけにした。した順に送ると、取り消したブロックが戻った。
  - 鍵をかけたことも送り直す。失うと、見せないはずの人に見えるのは、ブロックと同じである。
- **残る制限**：切り替えの後に PC でブロックを外し、その後に電話がつながると、もう一度ブロックになる。画面に出すので、本人が戻せる。狭いほうへ間違うので受け入れる。

計量と送り直しは使い捨てのモデルで確かめた。リポストのまとめは、モデルにしていない。モデルは AI エージェントが書いたもので、人のレビューは受けていない。
