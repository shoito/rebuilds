# Design log: GitHub

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-26：既定案

PM の方針（本家 GitHub に寄せる、既定案）により、次のとおり決めた。上のリスクのうち、計測・PoC で確かめるものは決定の対象にせず、下の「持ち越し」に置いた。残りの判断は、2026-09-28 に推奨案で確定した（次の節）。

- **NFR-009 の RTO**：Web・API と、直近 7 日に push か fetch のあったリポジトリの読み書きは 4 時間以内、全リポジトリは 24 時間以内（3 節）。30 TB を 4 時間で全部戻すことは見込めないため（[capacity.md](capacity.md) の 2.8 節、ADR-0032）。認められない場合の代案（大阪に活発なリポジトリの非同期の複製を常に置く）は S2 で採る。
- **NFR-011 の追加**：通知を Web の受信箱に p95 30 秒以内、メールを p95 5 分以内（3 節）。本家は数値を公開していないが、「開発の流れをつなぐ」（[intent.md](../intent.md)）の価値を測るために NFR にした。[runbooks](../runbooks/README.md) の SLI と [quality.md](../quality.md) の E5 の合否基準に加えた。
- **Web の画面の言語は英語と日本語。** 利用者の設定、なければ `Accept-Language` で選ぶ。開発者向けの用語は訳さない（[web.md](web.md) の 9 節）。本家の画面は英語だけなので、ここは本家との違い。
- **公開リポジトリの大量の clone の費用の対策**（intent.md の未解決の問い）：人気の公開リポジトリは bundle-uri と CDN で配り（ADR-0008）、リポジトリごと・IP ごとの clone のレート制限をかける（[git-protocols.md](git-protocols.md) の 8 節、[capacity.md](capacity.md) の 4 節）。利用者ごとの帯域の課金は MVP に含めない。
- **Web の描画の方式**を [ADR-0035](../decisions/0035-web-rendering-ssr-streaming.md) にした。
- **Actions のホストの台数と費用**：ADR-0023 の SMT の無効を前提に、1 ホスト約 40 VM、ピーク 54 台、本番の費用 約 30 万ドル/月に直した（[capacity.md](capacity.md) の 2.9 節、[infrastructure.md](infrastructure.md) の 4・9 節）。
- **バックアップ**：大阪の S3 に直接書く（レプリケーションは使わない）。消去したリポジトリは「最新の完全な復元点を常に残す」の例外で、消去から 35 日で消える（[git-storage.md](git-storage.md) の 9・11 節、ADR-0030）。
- **識別子**：リポジトリ共通の ADR-0006 に合わせ、ヘッダー・トークンの接頭辞・ドメイン・環境変数・パスを置き換え用の名前にした。api-and-webhooks.md の「ヘッダーの名前と商標」「トークンの接頭辞」の問いは、これで決着した。
- 領域ごとの問いの決定は、各文書の「決定（2026-09-26、既定案）」にある：[identity-and-permissions.md](identity-and-permissions.md) の 14 節、[notifications.md](notifications.md) の 12 節、[api-and-webhooks.md](api-and-webhooks.md) の 16 節、[issues.md](issues.md) の 16 節、[search.md](search.md) の 9 節、[web.md](web.md) の 12 節、[pull-requests.md](pull-requests.md) の 14 節、[actions.md](actions.md) の 18 節、[security.md](security.md) の 15 節。

## 2026-09-28：推奨案で確定

残っていた判断を、推奨案で確定した。あわせて、リポジトリ共通の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)（本家の実装を核に使わない）に照らして見直した。

- **非公開の fork のネットワークでの SHA の参照**：到達可能性の検査を既定でかける。Go のストレージの層に自前で持ち、Git の v2 の `want` と Web・API の SHA の参照がここを通る。本家より厳しく、本家との違い。費用は E1 で測る（[ADR-0007](../decisions/0007-fork-network-object-sharing.md) の注記、[git-storage.md](git-storage.md) の 7.2 節、[identity-and-permissions.md](identity-and-permissions.md) の 6・14 節）。
- **Actions のランナーのエージェント**：actions/runner の fork をやめ、Go で自前で作る。ADR-0007 に反していたため（[ADR-0036](../decisions/0036-own-runner-agent-and-no-original-components.md)、[actions.md](actions.md) の 9.2・18 節）。
- **本家の公開の部品**：Markdown に cmark-gfm、UI に Primer を使わない。言語の判定の go-enry（第三者）と、開発の道具の CodeQL などは、核から外れ置き換えがきくので使ってよい（[ADR-0036](../decisions/0036-own-runner-agent-and-no-original-components.md)、[web.md](web.md) の 4.1 節）。
- **NFR-009 の RTO の範囲**：2026-09-26 の既定案のまま確定した。大阪に常にノードを置く案は S1 で採らない（[ADR-0032](../decisions/0032-disaster-recovery-strategy.md)）。
- **S3 のルーティングの表**：Aurora Global Database に置く。ADR-0032 で使っており、運用を増やさない（[ADR-0034](../decisions/0034-multi-region-repository-placement.md)。proposed のまま）。
- **S3 のメタデータの置き場所**：PR・Issue などリポジトリに属するものはホームのリージョンに、利用者・Organization などはグローバルに置く。マージと ref の更新を 1 つのリージョンで完結させるため（[ADR-0034](../decisions/0034-multi-region-repository-placement.md)、[infrastructure.md](infrastructure.md) の 10 節）。
- **GraphQL の実装**：Pothos ＋ GraphQL Yoga。第三者の部品で、REST と同じサービス関数を呼べる（[api-and-webhooks.md](api-and-webhooks.md) の 5.1・16 節）。

## 2026-09-28：データモデルの統合

データモデルを [data-model.md](data-model.md) にまとめるときに、文書の間の食い違いを推奨案で決めた。アーキテクチャの決定は変えていない。

- **テーブルの規則**：主キーは `id bigint`（IDENTITY）、外部キーは `<単数形>_id`、リポジトリは必ず `repo_id`。`repositories`・`repository_networks`・`storage_nodes` の主キーも `id` にし、複製の表のノードの列は `storage_node_id` にした（GraphQL の `node_id` と紛れないため）。`node_id` は列に持たず読み取りのときに計算する。列挙は `text` と `CHECK`、SHA は `bytea`。S3 で複数のリージョンが採番するときは、IDENTITY の範囲をリージョンで分ける。
- **ユーザーと Organization の ID**：`owners.id` をそのまま使う。App の bot と ghost も `owners` に行を持つ（リポジトリは持てない）。
- **ref の更新の Event の名前**：`repository.refs_updated` にそろえた（ADR-0006 の Decision と [git-protocols.md](git-protocols.md) の形）。[git-storage.md](git-storage.md) と [roadmap.md](../roadmap.md) の `refs.updated` を直し、ADR-0006 に注記した。
- **複製のチェックサムのファイル**：`spokes/checksum` を `gitd/checksum` にした（本家の内部の名前を使わない。リポジトリ共通の ADR-0006 の趣旨）。
- **Issue の削除**：[ADR-0030](../decisions/0030-data-retention-and-deletion.md) のとおり論理削除と日次の消去にした。[issues.md](issues.md) の「物理削除」を直した。
- **PR の base のリポジトリ**：列は `repo_id` だけにした（`base_repo_id` は持たない。API の `base.repo`）。マージ可能かのキャッシュのキーは `network_id`。
- **ネットワークの単位の表**（`network_replicas`、`pull_request_merge_states`、`commit_verifications`、`lfs_objects`）は `repo_id` を持てないので、リポジトリの `can()` を通った後にだけ読むシステムの表として扱う。
- **足りなかったテーブルを最小の形で定めた**：`accounts`（Better Auth のパスワード）、`ssh_auth_fingerprints`、`owner_redirects`、`enterprises`・`enterprise_memberships`（E10）、`repository_stats`・`repository_topics`・`stars`、`issue_comments`、`notification_threads`・`email_suppressions`・`inbound_email_receipts`、`check_suites`・`check_runs`・`commit_statuses`、`merge_queues`（単一ライターのリース）、`releases`・`release_assets`、`repository_bundles`・`repository_backups`・`network_maintenance`・`lfs_usage`、`actions_policies`・`actions_token_revocations`・`runner_registration_tokens`、`oauth_grants`、`code_index_nodes`、`deletion_records`・`legal_holds`。
- **保持の既定**：`push_events` は 5 週（バックアップの 35 日を覆う）、`ruleset_evaluations` は 180 日、`pull_request_events` は 90 日、`actions_usage` は 13 か月、`notification_deliveries` は 14 日、`deletion_records` は消去から 60 日。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「成功を返した push は、どのサーバーが壊れても消えず、ブランチが勝手に前へ戻らない。画面、マージ、チェックも、push したブランチと合っている」である。この約束がどの順番で壊れるかだけを探して、push からマージまでの文書と、復旧の手順を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

「2 つ以上の複製に書けてから成功を返す」という中心の手順は正しかった。穴は、その横で動く処理（回収、修復、読み取り、保守、写し、マージ、復旧）が、途中の push や、成功したばかりの push を見ていないところにあった。文書のままだと、約束が壊れる順番が 10 あった。DOC-213 と DOC-214 は、2026-12-24 に直した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| リポジトリを、読むことも push することもできなくなる（DOC-205） | push の COMMIT が A に届く → 30 秒が過ぎ、回収が 3 つの複製に聞く（新しいのは A だけ）→ 遅れていた COMMIT が、聞かれた後の B と C に届く → 回収が中止と決める。DB は古い値、`healthy` の B と C は新しい値になる | 回収は、聞く前に、その push を全ての複製で止める。coordinator と回収の、先に書いた方で決める（[git-storage.md](git-storage.md) の 5.2・5.3 節、[ADR-0006](../decisions/0006-ref-update-consensus.md)） |
| 成功を返した push が、どこにも残らない（DOC-206） | 新しい複製 D を DB と比べ、一致する → push が A と B で確定し（C には届かない）、成功を返す → B を失う → D を `healthy` と書く → ノードの退避が、それを見て A を消す | 修復・作成の途中の複製は push を受けない。`healthy` と書くのは、比べた後に push が入っていないときだけにする。ack は、今も `healthy` の複製の分だけ数える（同 5.2・6.1・6.3 節）。ネットワークを分けるときも同じ（同 7.2 節） |
| fork を消すと、PR とマージした後のブランチのコミットが消える（DOC-207） | fork に push する → base へ PR を開く → 保守の前に fork を消す | 別のリポジトリの ref から指す前に、objects を共有の置き場へ移す。objects を消す直前に、今の ref を読み直す（同 7.1・8.1・11.1 節、[ADR-0007](../decisions/0007-fork-network-object-sharing.md)） |
| 成功の直後に、push の前のブランチが返る（DOC-208） | COMMIT が A と C に届き、成功を返す → フロントエンドが、push の前に覚えたチェックサムを B に渡す → まだ古い B が一致し、答える | チェックサムは、要求のたびに DB の writer から読む。届かない間は、3 つの複製がそろったときだけ読ませる（同 4.3 節） |
| PR と、DB の ref の写しが前に戻る（DOC-209） | Worker が `head_sha` を書いた後に止まる → やり直すと「同じ」なので何もせず、`refs/pull/{number}/head` が古いまま残る。または、消したブランチの作成の Event が、後から届く → 写しに戻る | Event は合図にだけ使い、ロックを取ってから Git の今の ref に合わせる（[pull-requests.md](pull-requests.md) の 2 節、[git-protocols.md](git-protocols.md) の 5.4 節、[ADR-0005](../decisions/0005-git-as-source-of-truth.md)） |
| マージと重なった push が、ブランチごと消える。または、base に入っていないのに「マージ済み」になる（DOC-210） | マージする → head に push する → 自動削除が、そのブランチを消す。または、キューに入れる → head に push する → 前の head のまま取り込み、PR が `merged` になる | 自動削除は、head がマージした SHA のままのときだけ行う。キューは、取り込む直前に head を読む（[pull-requests.md](pull-requests.md) の 6.2・8.3 節、[ADR-0012](../decisions/0012-merge-queue-with-speculative-groups.md)） |
| 確かめていないコミットに、前のチェック・承認・自動マージの予約が効く（DOC-211） | push する → 新しい head のテストマージができる前に、`pull_request` の実行が、1 つ前のもので走って成功する。または、push する → 古い承認や予約を取り消す前に、マージする | 実行は、Event が指す head のテストマージを待つ。承認は、今の差分と同じものだけを数える。自動マージの前に、予約の後に push した人の権限を確かめる（[actions.md](actions.md) の 3.1 節、[pull-requests.md](pull-requests.md) の 4.5・9 節） |
| 大阪に切り替えた後、リポジトリを読めない。失ったマージの PR が「マージ済み」のまま残る（DOC-212） | PR をマージする → Git のバックアップに入る前に、東京が止まる → DB の写しには、マージが残っている → 復元した複製は、どれも DB のチェックサムと一致しない | 復元を、1 回の ref の更新として DB に書く。失ったマージの PR を `open` に戻す（[disaster-recovery.md](../runbooks/disaster-recovery.md) の B の 6、[ADR-0032](../decisions/0032-disaster-recovery-strategy.md)） |
| 変更は base に入ったのに、PR が `open` のまま残る。もう一度マージすると、base に同じ PR のコミットが 2 つできる（DOC-213） | squash でマージする → base が動く → `merged` と書く前に API が止まる → もう一度マージする。キューでも、早送りの直後に Worker が止まると、次の Worker が同じ PR を積み直す | マージの記録を、base の更新の予約・確定と同じトランザクションで決める。閉じる、base を変える、キューから外すときは、先に記録を見る（[pull-requests.md](pull-requests.md) の 6.2・8.3 節、[git-storage.md](git-storage.md) の 5.2 節、[ADR-0006](../decisions/0006-ref-update-consensus.md)、[ADR-0012](../decisions/0012-merge-queue-with-speculative-groups.md)） |
| 待っているジョブが、自分の対象のコミットを取得できない（DOC-214） | PR の実行が承認を待つ → base が動き、テストマージを作り直す → ジョブが始まる → 前のテストマージは、どの ref からも到達できない。非公開のネットワークでは返らず、公開のネットワークでも、保守が消すと返らない | そのジョブにだけ、自分の実行の SHA を返す。やり直せる間は消さない（[git-storage.md](git-storage.md) の 7.2・8.1 節、[actions.md](actions.md) の 3.1 節、[ADR-0007](../decisions/0007-fork-network-object-sharing.md)） |

- **待っても、push が止まったことにはならない。** 30 秒を長くしても、遅れに上限はないので、順番は残る。だから、待ってから聞くのではなく、止めてから聞く。
- **条件は、外すと壊れるものだけを残した。** git-storage.md の 5.2・5.3・6.1・6.3 節に足した条件は、1 つずつ外して試し、どれも、外すと壊れる順番があった。
- **2 つの故障が続くと、人の手が要る。** 回収の問い合わせに 1 台が答えず、もう 1 台を失うと、成功を返した push は残るが、`healthy` の複製がなくなり、だれも読めなくなる順番が残る。以前の手順は、ここですぐにバックアップから復元し、その後の push を失わせていた。モデルでは、どの順番でも、成功した push がそろった複製が 1 つは残っていた。先にそれを探す手順にした（[disaster-recovery.md](../runbooks/disaster-recovery.md) の C の 2）。
- **採らなかった案**：
  - DB に届かない間、2 つの複製が同じ答えなら読ませる。または、キャッシュした一覧の複製が、みな同じ答えなら読ませる。どちらも、退避や修復と重なると、成功した push を持たない複製だけがそろい、古いブランチを返した。
  - Event を `version` の順に並べ直してから当てる。待つのをやめた後に届いた Event が、写しを前に戻した。
  - マージのコミットの SHA を先に記録し、base に含まれるかを Git に聞く。base を変えてもう一度マージすると、遅れていた前のマージも、前の base に入った。
  - `started` の記録がある間は、次のマージを断る。止まった API と、遅いだけの API は区別できないので、残った記録をいつ閉じてよいかが決まらない。
  - ジョブには、ref から到達できない SHA も全て返す。ジョブが、読めない fork のコミットも取得できた。
- あわせて、文書どうしの食い違いを 2 つ直した。fork を消すときに、すぐに ref を消すか（[git-storage.md](git-storage.md) の 11.1 節）、90 日残すか（[ADR-0030](../decisions/0030-data-retention-and-deletion.md)）。`pull_request` の実行の結果を、テストマージに付けるか（[actions.md](actions.md) の 4.2 節）、head に付けるか（[pull-requests.md](pull-requests.md) の 5.4 節）。どちらも、後の方にそろえた。
- **残る制限**：非公開のネットワークで、ジョブが `<BRAND>_TOKEN` ではなく PAT かデプロイキーで取得するときは、ref から到達できないコミットは返らない。どの実行のジョブかを確かめられないからである。

成功を返した push が残り、読めるかのモデル（DOC-205）は [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ここに入れた故障は 1 つまでで、2 つ続く場合を含め、ほかは使い捨てのモデルで確かめた。モデルに入れていないのは、3 つ以上の故障の重なり、1 つのネットワークに多くのリポジトリがあるときに修復が終わるまでの時間、複製が止めた push を覚えておく期間、DB に長く届かないフロントエンド、速さと費用である。

## 2026-12-24：検索の索引の見直し

Notion の検索で、索引の一部だけを書き換えた後に、次の更新が捨てられる穴が見つかった（[Notion の ADR-0023](../../../notion/docs/decisions/0023-search-engine-and-permission-filtering.md) の注記）。同じ形の穴がないかを、Issue・PR の索引とコードの索引で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 非公開にした Issue が、公開として検索に当たる。または、最後のコメントが検索に出ない（DOC-302） | リポジトリを非公開にする → indexer が、遅れた reader から、作ったばかりの Issue を「公開」と読む → 一括の書き換えは、まだ索引にないので見つけない → indexer が「公開」と書く → 除外の行を片付ける。または、コメントを書く → 非公開にする → indexer が読む → 一括の書き換えが、文書のバージョンを 1 つ進める → indexer の書き込みが「古い」として捨てられる | 一部だけを書き換えない。Issue を DB から一覧し、文書を丸ごと書く。バージョンは、Issue の番号とリポジトリの番号の和にする（[search.md](search.md) の 4.3・5.3 節、[ADR-0015](../decisions/0015-search-permission-filtering.md)） |
| コメントやラベルの変更が、次にだれかがその Issue を変えるまで、検索に出ない（DOC-303） | コメントを書く → indexer が、遅れた reader から前の中身を読み、そのまま書く。または、コメントを編集する（Issue の番号は進まない）→ indexer が読んで書く → 番号が同じなので捨てられる | 読んだ番号がイベントの番号に届いていなければ、writer から読み直す。文書に入る値は、どの表の変更でも番号を進める（同 5.3 節、[data-model/issues.md](data-model/issues.md)） |
| 非公開にしたリポジトリのコードが、公開として検索に当たる（DOC-304） | push のない時に非公開にする → コミットが同じなので「作り直しは済んだ」と判定し、除外の行を片付ける → シャードの属性は「公開」のまま残る | 作り直しと片付けを、コミットとリポジトリの番号の両方で決める（同 3.3・4.3 節、[data-model/search.md](data-model/search.md)） |

- **採らなかった案**：
  - 書き直す Issue を、索引から選ぶ。まだ索引に入っていない Issue が漏れ、後から「公開」と書かれた。
  - 番号の和だけを入れ、reader の遅れを見ない。最後の変更が失われる順番が残った。
- **残る制限**：公開の種類や持ち主を変えるたびに、そのリポジトリの Issue を読み直す。Issue の多いリポジトリほど、検索に戻るまでが長い。15 分のアラートの内に収まるかは、E6 の `search-exclusions` で測る（**未検証**）。

**後から直した 1 つ**（同じ日。使い捨てのモデルで確かめた）：大阪で作り直す検索として、コードの索引だけを書いていた。Issue・Pull Request・リポジトリの索引も大阪に写しがないのに、作り直す手順がなかった（DOC-336）。東京へ戻した後に、残った索引を使うと、失った変更の文書のほうが番号が大きく、正しい書き込みが拒まれる。どちらの時も、空から作り直す（[search.md](search.md) の 5.3 節）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なりである。Issue の移動で文書の ID を変える決まりは、同じ形の [Dropbox の名前空間の移動](../../../dropbox/docs/architecture/design-log.md) のモデルで確かめ、GitHub のモデルには入れていない。

## 2026-12-24：ジョブの待ち行列の見直し

ジョブが、いつまでも始まらない順番があった（DOC-370）。ジョブを DB に `queued` で書く → Scheduler が、Valkey のリストに足す前に止まる。または、足した後に Valkey の主が替わり、最後の書き込みだけが消える。「失っても DB から作り直せる」と書いてあったが、失ったことに誰が気づくかを決めていなかった。Scheduler が 30 秒ごとに DB と比べ、ないものを足す（[actions.md](actions.md) の 5.2 節）。渡す時の DB の条件付きの更新が、2 回目の実行を止めるので、多めに足してよい。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、リポジトリ、アカウント、App のインストールに当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 濫用で無効にしたリポジトリや、2 件目の通知があるリポジトリが開く（DOC-491） | 著作権の通知で無効にする → 2 件目の通知か、濫用の判断が重なる → 1 件目の反論が通り「再び有効にする」 | 措置をケースごとに 1 件 1 行で持ち、残っていれば開かない（[security.md](security.md) の 6 節） |
| 停止したアカウントが、ログインできる（DOC-491） | 停止する → 別のケースで非表示にする → 状態が `suspended` から `hidden` に変わる | 状態は、残っている行のうち一番重いものにする（同じ節） |
| 採掘の疑いが残っているのに、Actions が動く（DOC-491） | 2 つのジョブで検知する → 1 件が誤検知と分かり、一時停止を解く | 一時停止も、検知ごとの行にする（[actions.md](actions.md) の 13 節） |
| 入れたアカウントが止めた App が、また動く（DOC-492） | App の持ち主が止める → 入れたアカウントも止める → App の持ち主が解く | 印を 2 つに分け、止めた側だけが自分の印を消す（[api-and-webhooks.md](api-and-webhooks.md) の 7.1 節） |

- **採らなかった案**：App の停止の印を 1 つのままにし、止めた側だけが解けるようにする。後から止めた側の停止が記録に残らず、先の側が解くと動いた。
- **あわせて確かめたもの**：無効にしたリポジトリを消してから戻しても、無効のままである。削除（`deleted_at`）と無効が、別の列だからである。
- **引き受けるもの**：同じリポジトリに措置が 2 件あると、持ち主は、2 件とも異議か反論を出すまで開けない。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

管理者が止めたメンバーが、IdP のいつもの照合で戻る順番があった（DOC-527）。管理者が止める → IdP が `active=true` を送る、の順で起きる。所有者が Organization から外した人も、同じ順番で戻る。

SCIM は MVP の後なので、形だけを決めた。止めた側ごとに別の印を持ち、それぞれが自分の印だけを消す（[identity-and-permissions.md](identity-and-permissions.md) の SCIM の項目。持ち方は E10 の spec で決める）。どの直しが必要だったかと、採らなかった案は、[Dropbox の design-log.md](../../../dropbox/docs/architecture/design-log.md) の同じ日の節にある。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：外した人が、古い招待で戻る穴の見直し

Organization とリポジトリには、招待で入る。外した人が、別の招待で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 外した人が、戻ってくる（DOC-580） | 招待が 2 通出る（利用者あてと、メールアドレスあて）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外す時に、その人あての招待を先に期限切れにする（[identity-and-permissions.md](identity-and-permissions.md) の 2 節） |

- **所属の行を消すので、外した時刻が残らない。** 時刻を比べる代わりに、招待の側を切る。
- **招待を切るのが先で、所属を消すのが後である。** 所属を先に消し、招待を後のトランザクションで切ると、その間に招待を受けた人が戻った。
- **残る制限**：外した時に、まだその人のものと分かっていないメールアドレスあての招待は、切れない。招待の一覧には残るので、owner が取り消せる。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：アカウントの削除の待ち

アカウントと Organization の削除は、本家に合わせて、依頼するとすぐに消していた。入り込んだ人が依頼すると、本人は取り消せず、持っているリポジトリを全部失った（DOC-573）。PM が、消し始める前に 7 日待つことに決めた（[ADR-0030](../decisions/0030-data-retention-and-deletion.md)）。消し始めた後の復元は、今までどおり作らない。

- **案に足したこと**：
  - Organization の削除も、同じ 7 日を待つ。手順が同じで、owner の 1 人に入り込まれると、全部のリポジトリを失うためである。
  - 知らせは、30 日の中に外したアドレスにも送る。今のアドレスだけだと、入り込んだ人が先にアドレスを替えた時に、本人へ届かなかった。
  - 取り消しは、メールからログインせずにできる。
  - 前の日の知らせを送れていない間と、運用者がアカウントを止めている間は、始めない。停止を終わらせる前に、残っている依頼を本人に確かめる。待つだけだと、停止を終わらせた直後に消えた。
  - 始める時に、依頼と、依頼した人の権限を、同じトランザクションでもう一度見る。別々に見ると、外された owner の依頼で Organization が消えた。
  - リージョンを切り替えた後は、前の日の知らせを送り直す。取り消した直後に東京を失うと、取り消しが大阪に届かず、黙って消えた。
- **残る制限**：今のアドレスも、30 日の中に外したアドレスも、7 日見ない人は、気づけない。
- **引き受けるもの**：本当に消したい人も、7 日待つ。急いで隠したいリポジトリは、待つ間に、非公開にするか、1 つずつ削除できる。待つ日数が、個人情報の消去の求めに合うかは、法務が見る。

起こりうる順番は、使い捨てのモデルで全部試した。アカウントの削除は、今のアドレスだけに知らせる形が 450 通りのうち 112 で壊れ、今の形は 621 通りで壊れなかった。Organization の削除は、依頼だけを見る形が 30 通りのうち 9 で壊れ、今の形は 22 通りで壊れなかった。切り替えの直前の取り消しは、知らせ直さないと 33 通りのうち 3 で壊れ、知らせ直すと 37 通りで壊れなかった。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、だれも気づかないまま、続きが進む（DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 担当が止めたアカウントやリポジトリが、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを開ける → clone と push をする | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを当てる |
| 外した人や、失効させたトークンが戻ったことを、だれも知らない | Organization の所有者がメンバーを外し、本人がトークンを失効させる → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を知らせ、もう一度確かめてもらう |

- **した順に全部やり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを当てる。
- **乗っ取りの疑いで止めたアカウントは、最後の決定だけでも足りなかった**（DOC-591）。止める → 見直して、足された鍵を外す → 解く → 東京が止まる、の順で、外した鍵が大阪で戻り、また入られる。解いた後でも、もう一度止めて見直す。最後の決定だけを当てる形は 27 通りのうち 8 で壊れ、直した形は 19 通りで壊れなかった。
- **止めたものを解く前に、何を見直すかが、書いていなかった**（DOC-592）。解くだけだと、足された鍵やトークンで、また入られる。使い捨てのモデルでは、メールボックスも読まれている前提で、282 通りの全部が壊れた。本人と全部見直してから解く形は、202 通りで壊れなかった。
- アカウントの削除の待ちは、前の回で直した。
- **残る制限**
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 知らせてから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）。

起こりうる順番は、題材に共通の使い捨てのモデルで全部試した。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
