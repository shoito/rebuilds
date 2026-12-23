# Design log: Notion

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-26：既定案

PM の方針（本家 Notion に寄せる、既定案）により、次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に集めた。計測・PoC で決めるものは、下の「持ち越し」に置いた。

- **本家の名前・接頭辞・ドメインを使わない**（リポジトリ共通の ADR-0006）。ヘッダーは `<Brand>-Version`・`X-<Brand>-Signature`、トークンは `<brand>_int_`、ドメインは `app.<domain>`・`api.<domain>`・`mcp.<domain>`・`<brand>.site`・`<brand>usercontent.<domain>`・`<brand>embed.<domain>`、ディープリンクは `<brand>://`。本家の名前は出典の説明にだけ書く。ADR-0024・0025 と api-and-integrations.md の「ADR-0006」を「リポジトリ共通の ADR-0006」と書き分けた（この題材の ADR-0006 はリッチテキスト）。
- ~~**ブロックの表の名前は `block`（単数）**。~~ 2026-09-27 に、テーブル名を複数形に揃え、`blocks` に改めた（下の「決定（2026-09-27）」、[data-model.md](data-model.md)）。
- **データベースの行とブロックの木**：行は `blocks` の行（`type = page`）で、`parent_type = data_source`、`parent_id` がデータソースの ID。行はどの `content` にも並べず、索引の表（`dbx_rows`）で列挙する（ADR-0014）。不変条件 T1・T3 をこの形に合わせた（[block-model.md](block-model.md) の 2・5 節、[databases.md](databases.md) の 2 節）。
- **Relay**：物理クラスタごとに群れを 1 つ持ち、論理シャードごとのリースで担当を分ける（[infrastructure.md](infrastructure.md) の 2 節の形）。S1 は 2 タスク。再シャーディングでリースは移動先の群れへ移る（[collaboration.md](collaboration.md) の 7.3 節）。
- **ページの `seq`** は `page_seqs` の行で採番し、この行のロックでページの書き込みを直列にする（[collaboration.md](collaboration.md) の 7 節）。
- **所有者・管理者もページの権限を迂回しない。** ゴミ箱に出るのは、自分が `can_edit` 以上を持つページだけで、管理者も同じ。読めないページを含むワークスペース単位の削除・復元（ワークスペースの削除、完全に削除したページの復元）は、所有者の依頼と監査ログを伴う運用者の経路で行う。block-model.md の 9 節を改めた。
- **削除の段階**は ADR-0022 のとおり：ゴミ箱 30 日 → 完全に削除（`purged_at`。運用者だけが 30 日戻せる）→ 物理削除 → バックアップ 35 日。block-model.md の 9 節と `blocks` に `purged_at` を足した。
- **閲覧だけの人もコメントを読める**（本家と同じ）。書く・解決する・リアクションはコメント可以上。公開サイトではコメントを描画しない（[comments-and-notifications.md](comments-and-notifications.md) の 2.2 節）。
- **チームスペースの所有者の `full_access` は、ACL で外せない**（ADR-0018）。
- **Web への公開と「リンクを知っている全員」の共有は、S1 では閲覧だけ**（`public` は `can_view` だけ）。ログインしていない閲覧者は、公開サイトのオリジンで見る（ADR-0020）。
- **同期ブロックの元を削除しても、参照を残す。** 参照には「元のブロックが削除されました」を出し、元を戻せば参照も戻る。本家は参照が 10 を超える元を削除すると参照もすべて消え、元に戻しても戻らない。この点は本家と違う（[block-model.md](block-model.md) の 7 節）。
- **親の共有の変更を ACL を持つ子孫にも加える**選択の既定は、外す・下げる変更ではオン、足す・上げる変更ではオフ（[permissions-and-sharing.md](permissions-and-sharing.md) の 11 節）。
- **検索**：ワークスペースの中で検索から隠した共有のページは、開いたことのないメンバーの検索に出さない。本文は 1 MB で切る。最近開いたページの加点はクライアントから渡す（[search.md](search.md) の 12 節）。
- **API**：個人のアクセストークンは MVP に入れない。公開の連携のリフレッシュトークンは 90 日。Webhook の署名は `verification_token` のまま（[api-and-integrations.md](api-and-integrations.md) の 11 節）。
- **エディタとクライアント**：ブロックをまたぐ部分的なテキストの選択は MVP に入れない。デスクトップも MVP は Web と同じ WASM の SQLite（OPFS）を使い、独自の暗号化はしない。埋め込みは許可した提供元だけを直接埋め込む（[editor.md](editor.md) の 17 節、[security.md](security.md) の 11 節）。collaboration.md の 11.2 節の「デスクトップはネイティブの SQLite」と端末の表の名前を、editor.md の 10 節に揃えた。
- **アカウントの削除**：プライベートの領域のページはゴミ箱に入れて通常の削除の段階に流し、所有者への引き継ぎは持たない（[security.md](security.md) の 7・11 節）。
- **数値の正本**：操作のログ（`page_ops`）は 30 日（block-model.md の 7 日を改めた）。1 トランザクションは操作 1,000・500 KB（capacity.md の 1 MB を改めた）。1 ページのブロックは上限 10 万（5 万で警告）、1 データソースの行は上限 25 万。検索は 1 利用者 1 分に 60 回（capacity.md の 30 回を改めた。MCP の `search` は 30 回）。保持期間は [security.md](security.md) の 7 節、上限は [block-model.md](block-model.md) の 10 節と [databases.md](databases.md) の 11 節、SLO は [runbooks/README.md](../runbooks/README.md) の 1 節。
- **監査ログ**：DB に 365 日、アーカイブ 2 年（Slack の ADR-0033 に合わせた）。閲覧の画面・CSV・SIEM は E10。
- **Epic**：E1〜E10 は [roadmap.md](../roadmap.md)。Enterprise の機能（監査ログの閲覧、ゴミ箱の保持期間の変更、管理者の内容の検索）は E10 とし、ADR-0022・security.md・permissions-and-sharing.md の「E9」を改めた。E9 は S2 への拡張。

## 2026-09-27：既定案

利用者の指示（問いを返さず既定案で決める）により、次のとおり決めた。

- **デスクトップのローカルの保存**：S1 はデスクトップも Web と同じ WASM の SQLite（OPFS）で、実装を 1 つにする。ネイティブの SQLite は S2 の候補にし、計測で決める（[ADR-0032](../decisions/0032-desktop-uses-wasm-sqlite-in-s1.md)。ADR-0013 の「デスクトップはネイティブ」だけを置き換えた）。
- **ゴミ箱のページと検索の索引**：ゴミ箱のページは索引に `in_trash: true` で残し、通常の検索から外し、ゴミ箱の画面の検索からだけ出す（ADR-0022 の注記、[search.md](search.md) の 1・6.1・10 節、[security.md](security.md) の 7 節）。
- **テーブル名は複数形**：多数派に合わせて全テーブルを複数形に揃えた（`block` → `blocks`、`dbx_row` → `dbx_rows` など）。規約と例外は [data-model.md](data-model.md) の冒頭。accepted の ADR には読み替えの注記を付けた。
- **連携・MCP・ジョブの表**：最小の列の定義を置いた（[api-and-integrations.md](api-and-integrations.md) の 12 節、[security.md](security.md) の 6〜8 節、[capacity.md](capacity.md) の 3.5 節）。公開 API のトークンの `{id}` から `workspace_id` を得てシャードへ振り分け、`global` にトークンの索引を持たない。MCP のトークンは `global` の認可サーバーが持つ。
- **検証による設計の修正**：OpenSearch はレプリカ 2 の Multi-AZ with Standby にし、索引の見積もりを約 3.7 TB、コストの概算に OpenSearch を足した（[search.md](search.md) の 9.1 節、[infrastructure.md](infrastructure.md) の 13 節）。デスクトップの更新の署名の検証を OS のコード署名に改めた（[delivery.md](delivery.md) の 6.2 節）。再シャーディングの初期コピーにクローンを使える（ADR-0028 の注記）。Fugue の性質の記述を改めた（ADR-0010 の注記）。

持ち越し（計測・PoC・運用で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| ブロックごとの ProseMirror と仮想化の閾値が NFR-002 に収まるか | E3 の前の `editor-poc`（ADR-0007） |
| OPFS のプライベートブラウズと追い出しの実際の挙動（対応状況・容量・方針は 2026-09-27 に文書で確認。ADR-0008・0013 の注記） | E4 の前の `opfs-poc`（ADR-0008・0013） |
| ~~Electron の自動更新の仕組み~~ | 2026-09-27 に解消。`electron-updater` の `generic` の提供元を使う（[delivery.md](delivery.md) の 6.2 節）。実装は E4 の `desktop-auto-update` |
| 負荷のモデルと台数、1 物理クラスタの上限、`pg_stat_statements.max`、`fillfactor`、検索のデータノード、`routing_partition_size` | E8 の負荷試験（k6）。[capacity.md](capacity.md) と [infrastructure.md](infrastructure.md) を置き換える |
| OpenSearch の単価（コストの概算の 4,500 USD は据え置く） | E8 の `load-test-k6` で確かめる（[infrastructure.md](infrastructure.md) の 13 節） |
| 確定済みのトランザクションをクライアントが保持し、リージョンの切り替えの後に再送するか | E8 の DR 訓練（[collaboration.md](collaboration.md) の 14 節） |
| 公開サイトの自動の検査の誤検知の許容度 | E8 の `abuse-reporting-and-takedown` の運用 |
| `acl_version` の S2 での競合 | E9 の前の計測（ADR-0019） |
| 再シャーディングの未検証の点（`FOR TABLES IN SCHEMA` と `rds_superuser`、使うバージョンでの `aurora_volume_logical_start_lsn()`）。フェイルオーバーでのスロットとクローンからの初期コピーは 2026-09-27 に解消（ADR-0028 の注記） | E9 の `reshard-drill-staging`（ADR-0028） |
| データレイクの形式（Hudi・Iceberg・zero-ETL） | S2 の前の比較（ADR-0030 は proposed のまま） |
| ~~ADR-0013 の「デスクトップはネイティブの SQLite」と、ADR-0008・0009・editor.md の食い違い~~ | 2026-09-27 に解消。S1 はデスクトップも WASM の SQLite、ネイティブの SQLite は S2 の候補として計測で決める（[ADR-0032](../decisions/0032-desktop-uses-wasm-sqlite-in-s1.md)） |
| ~~テーブル名の単数・複数の統一~~ | 2026-09-27 に解消。複数形に揃えた（[data-model.md](data-model.md) の冒頭の規約） |
| 本家の振る舞いで未検証のもの（購読の既定、ゴミ箱へ入れる水準、子で変えた後の親の変更など。2026-09-27 に公式の文書で確かめられなかったもの） | 各 Epic の Story で本家を観察して揃える |

## 2026-09-28：推奨案で確定

利用者の指示（判断が要るところは推奨案で決める）により、次のとおり決めた。法務の判断が要るもの（[intent.md](../intent.md) の L1〜L5）と、それに依存するものは決めていない。計測・PoC で決めるものは、上の「持ち越し」のまま残した。

- **デスクトップは S1 で WASM の SQLite**：ADR-0032 を承認済みとする。実装を 1 つにし、ネイティブの SQLite は S2 の前に計測で決める（[ADR-0032](../decisions/0032-desktop-uses-wasm-sqlite-in-s1.md)）。
- **無効化したメンバーのページの移し替え**：E10（Enterprise）で、所有者が別のメンバーへ移せるようにする。本家に揃え、退職者の記録を組織に残すため。所有者は中身を読まず、無効化から 30 日以内に限り、監査ログに残す。アカウントの削除では移さない決定は変えず、その扱いと保持は法務の確認待ち（L1・L2）のまま（[ADR-0033](../decisions/0033-transfer-private-pages-of-deactivated-members.md)、[permissions-and-sharing.md](permissions-and-sharing.md) の 2.2・11 節、[security.md](security.md) の 7・11 節）。
- **公開 API のトークンの `{id}` に `workspace_id` を埋め込む**：`global` に索引を持たずにシャードへ振り分けられるため（[api-and-integrations.md](api-and-integrations.md) の 3.1・11 節）。
- **リンクの閲覧者への編集・コメントの許可は S1 に入れない**：公開の経路を閲覧だけに絞り、濫用と権限の面を小さくするため。本家との差異として記録した（[permissions-and-sharing.md](permissions-and-sharing.md) の 7・11 節）。
- **ブロックをまたぐ部分的な選択は S1 に入れない**：ブロックごとの ProseMirror（ADR-0007）の上では作る費用が大きいため。本家との差異として記録した（[editor.md](editor.md) の 3.1・17 節）。
- **制限付きメンバーのロール**：MVP の後、E10 で `restricted_member` を足す。本家の Enterprise の運用に揃えるため（[permissions-and-sharing.md](permissions-and-sharing.md) の 2.2 節、[ADR-0021](../decisions/0021-accounts-members-guests-and-teamspaces.md) の注記、[roadmap.md](../roadmap.md) の E10）。
- **データソースのスキーマの上限（API）**：50KB を推奨の上限として文書に書き、1.5MB を超える更新だけを拒む。本家の API の文書の推奨に合わせ、画面と API で拒む基準を 1 つにするため（[databases.md](databases.md) の 11 節、[api-and-integrations.md](api-and-integrations.md) の 11 節）。
- **OpenSearch の単価**：概算（月 4,500 USD）は据え置き、E8 の `load-test-k6` で確かめる。台数と同じ試験で決めるのが確実なため（[infrastructure.md](infrastructure.md) の 13 節、[roadmap.md](../roadmap.md) の E8）。
- **本家の実装を核に使っていないことを確かめた**（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）：ブロックの層・CRDT（Fugue＋Peritext）・権限の判定・データベースの問い合わせ・数式の評価器・シャードのルーターは自前で作る。ProseMirror・SQLite（WASM）・Electron・OpenSearch・Aurora は本家と関係のない第三者の部品である。公開 API は本家の形に寄せるが、プロトコルの互換であり、本家の SDK や MCP サーバーの実装は使わない。直すところはなかった。

## 2026-09-28：データモデル

利用者の指示（データモデルを十分に設計し、ER 図を付ける。判断が要るところは推奨案で決める）により、[data-model.md](data-model.md) をデータモデルの正にし、領域ごとの定義を [data-model/](data-model/) に分けた。食い違いと抜けを、次のとおり決めた。ADR の決定は変えていない。

- **プライベートの領域の親**：最上位のプライベートのページを `parent_type = member`、`parent_id = 持ち主の member_id` にした。`workspace` の親では持ち主が決まらず、暗黙の ACL（ADR-0021）と移し替え（ADR-0033）を表せないため。T3 の終点を `teamspace` / `member` に改めた（[block-model.md](block-model.md) の 2・5 節）。
- **ワークスペースをまたぐ走査**：リマインダー・メールの送信待ち・Webhook の再試行・削除のジョブ・通報を期限で拾うため、DB ロール `sweeper` を足した。対象の表にだけ全行を読むポリシーを付け、中身の処理は拾った `workspace_id` でルーターを通して行う（[data-model.md](data-model.md) の 1.4 節）。
- **所属の目録**：ワークスペースの切り替えの一覧のため、`global.account_workspaces` を `members` の写しとして持ち、outbox の `member.changed` から更新する。認可には使わない。
- **`global` に足した表**：`site_subdomains`（公開サイトのホスト名の解決）、`plans`、`oauth_authorization_codes`、`mcp_tokens`、`account_notification_settings`、`push_subscriptions`、`email_suppressions`、`platform_audit_events`（ワークスペースに属さない監査。Slack と同じ）。
- **シャードに足した表**：`favorites`、`invitations`（トークンに `workspace_id` を埋め、`global` に索引を持たない）、`workspace_settings`、`dbx_view_orders`。クライアントに `recent_pages`。
- **ビューの手動の並び**：databases.md の「分数の索引」を ADR-0012 の形に揃え、アンカーの操作からサーバーが鍵を振る。
- **`relation_edges.from_data_source_id`**：プロパティ ID はデータソースの中でだけ一意なので足した。
- **パーティション**：`page_ops` は週、`outbox` は日、`inbox_items`・監査は月。パーティションの表の主キーは鍵を含め、`(page_id, seq)` の一意は `page_seqs` の採番で保証する。
- **Relay のリース**：物理クラスタごとのスキーマ `cluster_local.relay_leases` に置き、送り終えた `outbox.id` を持たせた。
- **公開の連携の主体のキー**：`bot:{installation_id}`。再インストールで古い共有が生き返らないため。
- **Valkey**：クエリの結果（`query_id`、15 分）を `ws:{w}:q:{query_id}` に置く。行の変更は、データソースを置いたページのチャンネルにも送り、ビューの購読を兼ねる。メールの判定のための最後の操作の時刻 `ws:{w}:ma:{member_id}` を足した。
- **SQS**：`db-recompute`（ロールアップ・行をまたぐ数式）と `directory-sync` を足した（[capacity.md](capacity.md) の 2.6 節）。
- **S3**：スナップショットのキーを `ws/{workspace_id}/...` に揃えた（ワークスペース単位の削除と移動のため）。
- **名前**：`page_seq`・`page_activity`・`block_text_state` の単数の表記、クライアントの `records` のキーの `table`（SQL の予約語）を `record_type` に直した。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「何人で同時に書いても、打った文字は消えず、最後には全員が同じページを見る。見えるのは、見てよい人だけである」とした。この約束がどの順番で壊れるかだけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 行を結合すると、文字が消えるか、二重に残る（DOC-225） | A と B が、同じ行の先頭で Backspace を押す。または、A が空の行に打ち、B がその行を結合する → B の変更が先に着く | 文字を ID のまま移す。どの行も、見えない 1 文字を先頭に持つ。結合は、先が今もすぐ上にあるときだけ当てる（[collaboration.md](collaboration.md) の 5.3 節、[editor.md](editor.md) の 3.2 節） |
| 打った文字が「適用済み」と答えられ、黙って消える（DOC-226） | 端末が変更 1 と 2 を続けて送る → 2 が先に当たる → 1 が着く | 端末は要求を 1 つずつ送り、サーバーは番号の順に当てる（[collaboration.md](collaboration.md) の 4 節） |
| 入力が、移動先のページを見ている人に届かない。ブロックの木が循環する（DOC-227） | API が、ブロックは P1 にあると読む → 別の人が P2 へ移す → 入力を P1 の `seq` で記録する。または、A を B の下へ移す変更と、B を A の下へ移す変更が、どちらも移す前の木を見て通る | 行をロックしてから読む。権限に影響する変更は、`acl_version` の行を先にロックする（同 7 節） |
| トグルごと消したページが、どこにも出ない。トグルごと移したページを、見てはいけない人が読める（DOC-228） | ページを含むトグルを消す、または閉じたページへ移す。トグルを消すのと同時に、別の人がその中へページを移す | ページか `database` を含むブロックを、ページと同じに扱う。ゴミ箱に入れ、`acl_version` を上げ、移動に同じ水準を求める（[block-model.md](block-model.md) の 9 節、[permissions-and-sharing.md](permissions-and-sharing.md) の 4.2・5.2 節） |
| 変更が、開いている人のだれにも届かない（DOC-229） | 変更 2 が番号を取る → 変更 3 が先にコミットされる → Relay が 3 を送り、3 まで送ったと覚える → 2 がコミットされる | Relay は、どこまで送ったかを覚えず、送り終えた行を消す（[collaboration.md](collaboration.md) の 7.3 節） |
| 共有を外した人が、読み続ける（DOC-230） | API が「読める」と答える → 共有を外す → 外した知らせが先に、古い「読める」（または、読み込みの残り）が後に届く。または、遅れた reader から読んだ古い権限を、新しい番号で覚える | 番号は writer から読み、権限と同じ時点かを確かめる。Gateway は送る直前に番号を比べ、15 分ごとに判定し直す。端末は、外された後に届いた分を保存しない（[permissions-and-sharing.md](permissions-and-sharing.md) の 5.1・5.4 節、[collaboration.md](collaboration.md) の 7.2 節） |
| 1 台の画面だけが、食い違ったままになる（DOC-231） | B が最後の変更を受け取る → 大阪に写る前に東京が止まり、その変更が失われる → 次の変更が同じ番号になり、B は「適用済み」とみなす。または、ページの前半を読む → 前半が変わる → 後半と、その時の番号を読む | 番号の世代（`seq_epoch`）を持ち、変わったら写しを取り直す。区切って読んだページは、いちばん小さい番号から追いつく（[collaboration.md](collaboration.md) の 8 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| 戻したものがまた消える。戻すと、別のページから消える（DOC-232） | 完全に削除したページを、運用者が戻す → 残っていた予約が、30 日後に物理削除する。または、ブロックを別のページへ移す → 元のページを古いバージョンへ戻す | 戻すときに予約も消す。移したブロックは動かさず、写しを作る。`page_id` は、戻すときに求め直す（[block-model.md](block-model.md) の 8・9 節） |

- **番号の意味を、広く取りすぎていた。** 8 つのうち 4 つは、番号の読み違いである。`tx_counter` と `outbox.id` の最大値は、それより前がすべて済んだことを意味しない。`seq` は、リージョンの切り替えで戻る。`acl_version` は、権限と別の時点に読むと、中身と合わない。
- **「ページ」と「それ以外のブロック」の間に、落ちるものがあった。** 移動・ゴミ箱・権限の規則は、この 2 つに分けて書いてあった。ページを含むトグルは後者として扱われ、中のページのことが抜けていた。
- **足した条件は、1 つずつ外して試した。** どれも、外すと壊れる順番があった。例外は、削除済みのブロックでの分割と、ゴミ箱から戻す先で、決めていなかった場合を決めただけである。
- **採らなかった案**：
  - サーバーが、適用済みの番号をすべて覚え、端末は並べて送る。後の入力は、前の入力の文字の隣に入ることが多い。先に着くと、隣の文字が見つからない。
  - 結合の先を、行の ID だけで指す。その行が先に結合されていると、行き先が分からない。
  - Gateway が、判定の答えを受けたら、待たせていた変更をすべて流す。判定の後に共有がもう一度変わっていると、外した人に届いた。
  - 物理削除の直前に、まだ消すべきページかを見るだけにし、予約は残す。戻したページをもう一度完全に削除すると、今度は消えずに残った。

残していた 3 つは、2026-12-24 に決めた。途中で見つけた穴も、1 つ直した。

- **ゴミ箱のページに届いた文字**（DOC-233）：ページがゴミ箱に入ったと知らずに書いた文字は、ゴミ箱の中のページに当てる。同じトランザクションに見出しへの変更があっても、当てないのはその変更だけにする。まとめて拒否すると、文字も消えた（[permissions-and-sharing.md](permissions-and-sharing.md) の 4.5 節）。
- **最後の 1 件の抜け**（DOC-234）：番号の飛びは、次の変更が届くまで分からない。画面に出しているページは、60 秒ごとに番号を照合する（[collaboration.md](collaboration.md) の 8・11.3 節）。
- **大阪の検索**（DOC-235）：空の索引に、全ページを入れ直す。かかる時間は測っていない。4 時間の目標に含めるかも決めていない（[search.md](search.md) の 9.4 節）。
- **検索の文書のバージョン**（DOC-260）：ページに書く → 共有を変える → 共有の更新が、先に索引に入る、の順で、本文の更新が古いものとして捨てられ、最後に書いた文字が検索に出ない。移動したページの下のページは、番号が変わらないので、更新がいつも捨てられる。バージョンを、ページの `seq` と `acl_version` の和にした（同 8 節）。取りこぼしを探す突き合わせも、番号の大小ではなく、値を比べることにした（同 5.3 節）。番号はワークスペースに 1 つなので、1 か所の共有を変えると、全ページが古く見えた。

2 人が同じ段落に書くモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確かめた。文字を合わせる CRDT そのものは、正しく動くものとした。モデルに入れていないのは、書式、2 段以上の入れ子、分割と結合の取り消し、結合を知らない人による結合先の行の削除、同期ブロック、データベースの行、権限の変更と重なったトランザクション、切り替えで失われた文字の隣に打った未送信の入力である。速さと費用も確かめていない。増えるのは、要求のたびに writer から読む 2 行（ピークで毎秒 約 2,800 件）と、前の答えを待つ時間である。E8 の負荷試験で測る。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

管理者が止めたメンバーが、IdP のいつもの照合で戻る順番があった（DOC-527）。管理者が止める → IdP が `active=true` を送る、の順で起きる。

SCIM は MVP の後なので、形だけを決めた。止めた側ごとに別の印を持ち、それぞれが自分の印だけを消す（[permissions-and-sharing.md](permissions-and-sharing.md) の SCIM の行）。どの直しが必要だったかと、採らなかった案は、[Dropbox の design-log.md](../../../dropbox/docs/architecture/design-log.md) の同じ日の節にある。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、ワークスペース、公開したページ、連携のアプリの停止に当てた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 運用者が止めたワークスペースが開く（DOC-544） | 通報で止める → オーナーが削除を頼む → オーナーが取り消す | 理由ごとに分けて持ち、状態は残っている理由から求める（[data-model/global.md](data-model/global.md) の `workspaces` と `operator_stops`） |
| 止めたページが、また開く（DOC-546） | 自動の検査と、読んだ人の通報の 2 件で止める → 1 件が「問題なし」で終わる | 止めた印を、公開の行ではなく通報の行に置く。止めている通報が 1 件でも残れば、公開しない（[permissions-and-sharing.md](permissions-and-sharing.md) の 8 節） |

- 公開の行は、公開するたびに新しくなる。前の行の印を、公開し直す時に見るかも、決めていなかった。見なければ、持ち主が公開をやめて、もう一度公開すると開いた。通報の行は、ページの ID で探すので、その間も残る。
- **採らなかった案**：止めた印を公開の行に置いたまま、公開の時に古い行も探す。2 件重なった時の穴が残った。
- **先にロックし、それから読む。** 残っている理由を読んでから行をロックすると、読んだ後に足された理由を見落とす。
- **消去は、停止を待つ。** 乗っ取った者が削除を頼んだのかもしれないからである。待つだけでは足りなかった。停止を解いた直後に、残っていた依頼で消えた。そこで、解く前に、依頼を持ち主に確かめる。
- **残る制限**：同じ中身を写した別のページは、この印では止まらない。公開のたびの自動の検査に任せる。
- **引き受けるもの**：運用者が止めている間は、削除を頼まれたデータが、約束した日数より長く残る。止める理由が 2 つあれば、両方が終わるまで開かない。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止めたワークスペースを、どこで断るかの見直し

前の回で、止める理由を 1 件 1 行で持つようにした。ところが、止まっていることを見る入口が、1 つもなかった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 運用者が止めても、そのまま使える（DOC-575） | 通報を受け、運用者がワークスペースを止める → `global` に印が付く → メンバーがページを開く → 要求は `global` を読まないので、読み書きできる | 状態の写しを、要求のたびに読む行に置き、どの入口でも見る（[permissions-and-sharing.md](permissions-and-sharing.md) の 4.5 節） |

- **写すだけでは、足りなかった。** 「止めた」と「戻した」が逆の順に届くと、止めたのに開いたままか、戻したのに閉じたままになる。番号を付け、大きい番号だけを書く（[data-model/global.md](data-model/global.md)）。
- **開いている接続には、「止まった」と伝える。** 「読めなくなった」と伝えると、開いた後に、メンバーがまだ送っていなかった文が、ページに戻らなかった。本人は、権限を失っていない（[collaboration.md](collaboration.md) の 10 節）。
- **あわせて直した食い違い**：エクスポートのリンクは、本文では 7 日の署名付き URL、[security.md](security.md) の表では短命の URL だった。表に合わせ、開くたびに確かめてから、短命の URL を出す。
- **あわせて決めたこと**：無効化したメンバーが、前に届いた招待を開いた時の扱いが、書いていなかった。断る（DOC-580。[permissions-and-sharing.md](permissions-and-sharing.md) の 2.2 節）。
- **残る制限**：止める前に出したファイルの URL は、期限まで開く。止まっている間の知らせは、開いた後も送らない。
- **引き受けるもの**：「止めた」と答えるのは、写しを書いた後になる。エクスポートのリンクを開くには、ログインが要る。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
