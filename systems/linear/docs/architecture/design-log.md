# Design log: Linear

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-28：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、統合の工程で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。計測・PoC で決めるものは、下の「持ち越し」に置いた。どれも E1〜E12 の PoC・試験で覆りうる。

- **検索**：S1 から OpenSearch（[ADR-0030](../decisions/0030-search-engine-opensearch.md)）。4 節の技術スタックの「S1 は PostgreSQL の全文検索」を直した。
- **Slack**：チャンネルへの通知とリンクの展開は公開のチームだけ。スレッドの同期は MVP の後（[ADR-0039](../decisions/0039-slack-app-issue-creation-and-channel-notifications.md)）。1.1 節と 7 節を直した。
- **同期グループの種類**：`workspace`・`members`・`team:<id>`・`user:<id>`・`role:admin` の 5 つ。`members`（ゲストを除くメンバー）は ADR-0033 で足した。非公開のチームのモデルは `team:<id>` だけ。モデルごとの規則は `workspace`・`workspace_members`・`team`・`team_or_workspace`・`team_row`・`via`・`user`・`admin`・`teams`・`view_scope`（[data-model-and-schema.md](data-model-and-schema.md) の 3.5 節）。
- **`teams` の規則**：行の中のチームの ID の集合から読むと、公開のチームの人に非公開のチームの ID が届く。結び付けのモデル `ProjectTeam` の行から読む形に替えた（ADR-0003 の注記、ADR-0033）。
- **コメントの本文**：LWW（ADR-0022）。ADR-0002 の競合の表を直し、日付付きの注記を残した。
- **並びの鍵の振り直し**：窓（65 個から最大 1,024 個）で振り直す（ADR-0008）。墓標（ADR-0012）と `sync_epoch`（ADR-0013）とあわせて、ADR-0002・0003 に注記を残した。
- **outbox の `done`**：確定を確かめた後 15 分残し、DR のやり直しで送り直す（ADR-0014）。NFR-007 の「outbox に残っていれば送り直される」を、確定の後 15 分にも広げる。ADR-0005 に注記を残した。同期グループから外れたときの未確定のトランザクションは、サーバーが拒否するまで outbox に残す。
- **自動の処理の流量**：自動で閉じる・アーカイブ・繰り越しは `worker` の枠（1 ワークスペース 1 秒 50 変更）に従い、開始の時刻を散らす（ADR-0023・0026 の注記）。
- **通知係の書き込み**：通知係は `worker` と別の `notifier` の枠（1 ワークスペース 1 秒 50 変更、瞬間 500）で書く。インボックスの行は安く、受け手のグループだけに届くので、受け手ごとに 5 秒に 1 回のトランザクションにまとめる（[ADR-0054](../decisions/0054-per-workspace-write-admission.md) の注記、[capacity.md](capacity.md) の 2.2 節、[notifications-and-inbox.md](notifications-and-inbox.md) の 5.5 節）。自動の処理と通知が同じ枠を取り合わない。
- **やり直しの散らし**：既定 10 分、DR では `ops.epoch_reset_spread_min` で 30 分まで（ADR-0013 の注記）。
- **DR の権限の変更**：権限を狭める操作を DynamoDB のグローバルテーブルに追記し、昇格の後、書き込みを受ける前にやり直す（[ADR-0058](../decisions/0058-dr-permission-narrowing-journal.md)。Auth0 の題材の考え方に倣う）。
- **permessage-deflate**：差分の流れに使う。窓 4 KiB の文脈の持ち越し。E12 で、持ち越しなしと比べて確定する（ADR-0009 の注記）。
- **`Workspace` の持ち主**：permissions-and-teams。`Workspace`（`workspace` のグループ）と `WorkspaceSettings`（`members` のグループ）に分けた（[permissions-and-teams.md](permissions-and-teams.md) の 3.3 節）。
- **RLS の外の表**：`sync_outbox`・`client_devices`・`narrowing_outbox` だけを足し、`workspaces`・`oauth_apps` のコンテキストの前の読み出しは関数にした（[data-model.md](data-model.md) の 5 節）。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。保持の期間は [security.md](security.md) の 9 節。1 ワークスペースの書き込みの枠は [capacity.md](capacity.md) の 2.2 節。公開 API の枠は [api-and-webhooks.md](api-and-webhooks.md) の 4.2 節。クライアントの上限（outbox 5 万件・100 MiB、M1 5 万個）は [client-store-and-offline.md](client-store-and-offline.md) の 5.3・7.2 節。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。
- **検証の後の PM の決定（2026-09-28。推奨案）**：
  - **招待**：`members_can_invite` の既定を偽（管理者だけ）にした。本家の有料のプランの既定と同じで、B2B で安全な既定にするため（[permissions-and-teams.md](permissions-and-teams.md) の 3.3 節の注記）。
  - **手動のアーカイブ**：残す。本家はアーカイブを自動だけにするが、利用者が自動のアーカイブを待たずに片付けられるようにする。本家との意図した差異（[issues-and-workflow.md](issues-and-workflow.md) の 2・18 節）。
  - **イニシアチブの複数の親**：MVP の後。MVP は親を 1 つにする（[cycles-and-projects.md](cycles-and-projects.md) の 3.7・12 節）。
  - **見積もりのキー**：`E`（本家は `Shift+E`）のまま、法務の L8 の後に見直す（下の持ち越し）。
- **検証の工程での直し（2026-09-28）**：未検証の項目を公式の資料で確かめ、次を直した。本文のスキーマにノードを足すのは破壊の変更にし、`min_build` を先に上げる（y-prosemirror が知らないノードを共有の文書から消すため。ADR-0057 の注記、[editor-and-descriptions.md](editor-and-descriptions.md) の 3.2 節）。自動で閉じる・アーカイブに、本家の文書の除外の条件（進行中のサイクル・未完了のプロジェクト、期日、サブイシュー、親）を足した（ADR-0023 の注記）。データ転送の費用を CloudFront の日本の単価で見積もり直した（[infrastructure.md](infrastructure.md) の 11 節）。
- **データモデルの統合（2026-09-28）**：データモデルを [data-model.md](data-model.md) と [data-model/](data-model/) に集め、形（表・列・キー・索引）の正本にした。欠けていた `ProjectDescription`・`attachment_purges`・`audit_export_checkpoints` を足し、共通の列に `updated_at`、`trash` のモデルに `trashed_at`、定義の型に `bytes` を足した。日ごとのパーティションの表の一意の守り方（`tx_results` はロックの中の先の引き、`notification_keys`・`webhook_deliveries` は事象の日で分割）を決めた。コンテキストの前の関数 `resolve_api_credential`・`resolve_integration_target`・`scheduler_due_items`・`auth.upsert_workspace_directory` を起票した（セキュリティの担当の承認待ち）。一覧は [data-model.md](data-model.md) の 7 節。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

持ち越し（法務、計測・PoC・選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L8） | [intent.md](../intent.md) の「法務の確認待ち」、[security.md](security.md) の 13 節。結論まで、そこに挙げた Story の spec を承認しない |
| 反応型のストア（MobX か自前か） | E2 の前の `memory-tiers-poc`。イシュー 50 万件での一覧の描画、フィルターの再計算、メモリー |
| 1 ワークスペースの書き込みの上限（1 秒 300 変更）、楽観的な検証・group commit の要否 | E2 の前の `writer-throughput-poc`、E12 の負荷試験 L3 |
| 全体と部分のブートストラップの閾値（5 万件）、やり直しの閾値（5 万件）、部分の条件（30 日） | E3 の PoC（[ADR-0003](../decisions/0003-bootstrap-and-partial-sync.md)） |
| IndexedDB の一括の書き込みが NFR-003 に間に合うか（だめなら SQLite の WASM） | E3 の前の `bootstrap-poc` |
| 同期のログの保持の期間（30 日） | E3。法務の L5 の後に確定する |
| 見積もりのキー（本システムは `E`、本家は `Shift+E`） | 法務の L8 の後（[client-app.md](client-app.md) の 5 節） |
| permessage-deflate の文脈の持ち越しの採否、データ転送の量 | E12 の負荷試験 |
| OpenSearch の費用と型、1 文字の N-gram の索引の大きさ | E8 の `search-poc` |
| 本家の振る舞いで未確認のもの（同期のログの保持、本文の CRDT の部品、可用性の SLA の値） | 公式の資料で確かめられなかった。未検証のまま、本システムの値を使う（`lastSyncId` が全体で共通なことは第三者の解析で確かめた。1.3 節） |

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「応答を待たずに描いても、全員の画面は、最後にはサーバーと同じ状態にそろう」である。そろわないか、そろった値が本人の選んだものと違う順番だけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 画面が古いまま残り、だれも気づかない（DOC-159） | 変更が確定する → その知らせが Valkey で消える → 次の変更が来ない | Gateway が 5 秒ごとに最新の番号を確かめ、足りなければ取り直す。監査は、1 分以上遅れたまま止まった端末を `behind` として数える（[sync-engine.md](sync-engine.md) の 7.4 節、[ADR-0007](../decisions/0007-sync-actions-and-range-proof-deltas.md)） |
| 変えたのに、前の値に戻る（DOC-160） | 優先度を「高」にする → 続けて「低」にする → 「高」の送信だけが送り直しになる → 「低」が確定する → 「高」が後から確定する | 続きの送信に、1 つ前の ID（`prev`）を付ける。Writer は、その結果が決まるまで続きを当てない（[ADR-0006](../decisions/0006-transactions-writer-and-idempotency.md)） |
| チームから外れた人に変更が届き続ける。加わった人には届かない（DOC-161） | 接続が購読を読む → 管理者がその人を外す → 接続が番号を読み、そこから流し始める | 購読と番号を 1 つの写しで読み、その番号の次から流す（[ADR-0009](../decisions/0009-sync-gateway-protocol.md)）。最初の読み込みと遅延の読み込みも、行と同じ写しで購読を読む |
| 追いついている端末が、手元を捨てて読み直す（DOC-162） | 端末が最新の番号でつなぐ → 遅れた reader が古い番号を答える → 「端末のほうが先に進みすぎ」と判定する | そう見えたら、writer から読み直して決める |
| 見えなくなったはずの行が、手元に残る（DOC-163） | 古いコメントを読み込み始める → チームから外れ、手元の行を消す → 読み込みの応答が届く | 書く直前に、今の購読と比べて捨てる（[ADR-0012](../decisions/0012-lazy-loading-coverage-and-tombstones.md)） |
| 断られた変更が、別のタブに残る（DOC-164） | タブ A で変える → サーバーが断る → 眠っていたタブ B は、その知らせを受け取れない | タブに戻ったら、番号が同じでも、未確定の列を作り直す（[ADR-0015](../decisions/0015-multi-tab-leader-and-broadcast.md)） |
| 手元が古い状態に戻る（DOC-165） | 書き手のタブが、短い間 2 つになる → 新しい方が先まで保存する → 遅れた方が、自分の覚えている番号と比べて古い差分を保存する | 保存するトランザクションの中で読んだ番号と比べる（同じ ADR-0015） |

- **試験と監査の条件が、穴を隠していた。** 収束の性質は「全員が追いついた後」に確かめ、本番の監査は「その端末が受け取った所まで」を比べていた。どちらも、追いつかない端末を数えない。条件を「つながってから 10 秒」「1 分以上の遅れ」に直した。
- **「順に処理する」だけでは、順番は守れない。** 処理する側がどれだけ順に働いても、送り直しで順番は入れ替わる。
- **採らなかった案**：
  - 1 つの接続の送信を 1 つずつ処理し、送り直しの後は続きを止め、端末も全部の答えを待つ（DOC-160）。3 つとも守れば順番は守れるが、1 つでも外すと壊れた。`prev` は 1 つで足りる。
  - 最後の知らせを 2 回出す（DOC-159）。2 回とも消えうる。
  - 購読と番号を 1 つの写しで読むだけ、または、足りない範囲を流し直すだけ（DOC-161）。どちらも、片方だけでは壊れる順番が残った。

続けて変えたときのモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。DOC-162 は文書を読んで直した。残りは使い捨てのモデルで確かめた。モデルに入れていないのは、並びの鍵、本文の CRDT、グループをまたぐ移動、大阪への切り替えと `sync_epoch`、ログの保持との重なり、待ち時間と負荷である。

## 2026-12-24：切り替えの後の検索の索引

Slack の検索で、リージョンを切り替えた後に、失った変更の文書が新しい文書を拒む穴が見つかった（[Slack の disaster-recovery.md](../../../slack/docs/runbooks/disaster-recovery.md) の B の手順 10）。同じ穴がないかを、1 つの行とその文書の小さなモデルで確かめた。東京を失い、大阪で動かし、東京へ戻すまでの順番を全部試した。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 失ったはずの変更が、検索にだけ残る。大阪で変えたイシューが、新しい語で見つからない（DOC-328） | 東京でイシューを変える → 索引に書く → スナップショットを取る → 東京を失い、その変更は大阪に届いていない → 最新のスナップショットから戻す → 数え直しが違いを見つけて書くが、番号が小さいので拒まれる | 失った範囲が始まる前に取り終えたスナップショットから戻し、その後に数え直す。東京に残った索引は使わない（[disaster-recovery.md](../runbooks/disaster-recovery.md) の B の 6 と「東京へ戻す」） |

- **直しは、どれも必要だった。** 古いスナップショットだけでは、その後の変更が抜ける。数え直しだけでは、先へ進んだ文書を直せない。両方を守っても、東京に残った索引を使うと、戻した後に同じことが起きた。
- 見てよくないイシューが出ることはない。結果は、返す前に Aurora で読み直す（[search.md](search.md) の 6.3 節）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、スナップショットを取っている間の書き込みと、S3 の写しの遅れである。

## 2026-12-24：セッションの写しの見直し

取り消したセッションが、Valkey の写しから使えてしまう順番があった（DOC-366）。要求が写しを引く（ない）→ `auth.session` を読む（有効）→ 利用者がセッションを取り消し、写しを消す → さっきの要求が、読んだ値で写しを作る。接続を切られた端末は、すぐにつなぎ直すので、取り消しと重なりやすい。写しの期限（5 分）まで、チケットを取り直せた。

「作りかけ」の印を先に置き、その印が残っているときだけ写しにする形に改めた。行は書き込みの主から読む。消す処理のやり直しには、DR のために既にある `narrowing_outbox` の行を使う（[accounts-and-auth.md](accounts-and-auth.md) の 6.2・6.4 節）。どの直しが必要だったかと、採らなかった案は、同じ穴のあった [Airbnb の題材の記録](../../../airbnb/docs/architecture/design-log.md)（同じ日の「セッションの写しの見直し」）に書いた。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

管理者が止めたメンバーが、IdP のいつもの照合で戻る順番があった（DOC-527）。管理者が止める → IdP が `active=true` を送る、の順で起きる。招待、招待のリンク、許可したドメインからは、停止した人は前から戻れない（[accounts-and-auth.md](accounts-and-auth.md) の 7.2 節の行 2）。

SCIM は MVP の後なので、形だけを決めた。止めた側ごとに別の印を持ち、それぞれが自分の印だけを消す（[accounts-and-auth.md](accounts-and-auth.md) の 9 節）。どの直しが必要だったかと、採らなかった案は、[Dropbox の design-log.md](../../../dropbox/docs/architecture/design-log.md) の同じ日の節にある。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
