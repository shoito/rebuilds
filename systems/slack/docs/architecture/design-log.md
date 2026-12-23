# Design log: Slack

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-26：既定案

PM の方針（本家 Slack に寄せる、既定案）により、次のとおり決めた。上のリスクのうち、計測で確かめるものは決定の対象にせず、下の「持ち越し」に置いた。

- **対応ブラウザの下限は Safari 17**（macOS・iOS / iPadOS）。本家のモバイルアプリの下限（iOS 17）に合わせ、半年ごとに見直す（[client.md](client.md) の 13 節）。
- **通知の遅延を NFR にする（NFR-010）。** DM と @メンバーの Web Push を、投稿から p95 5 秒以内に送信する。本家は数値を公開していないが、「取りこぼさない」（[intent.md](../intent.md)）の価値を測るために、PM の案のまま NFR にした。runbooks の SLI と quality.md の E5 の合否基準に加えた。
- **@channel / @here / @everyone の制限は、本家に合わせる。** 提案の「1,000 人以上のチャンネルで制限」ではなく、本家の規則にした。
  - 参加者が 6 人以上のチャンネルでは送信前に確認を求める。owner・admin は確認を無効にできる。
  - owner・admin は使えるロールを絞れる。
  - 参加者が 10,000 人以上のチャンネルでは、@channel / @here を owner・admin だけが使える。
  - スレッドの返信の中では通知しない。
  - 出典：[Notify a channel or workspace](https://slack.com/help/articles/202009646-Notify-a-channel-or-workspace)、[Manage who can notify a channel or workspace](https://slack.com/help/articles/115004855143-Manage-who-can-notify-a-channel-or-workspace)（2026-09-26 に確認）。詳細は [messaging.md](messaging.md) の「誰が使えるか」。E3 の `mentions-and-broadcast` の spec で決定表にする。
- **監査ログの保持**は [ADR-0033](../decisions/0033-slack-aligned-platform-and-plan-decisions.md) で決めた（DB に 1 年、アーカイブに 2 年）。解決済み。
- 領域ごとの問いの決定は、各文書の「決定（2026-09-26、既定案）」にある：[client.md](client.md)、[security.md](security.md)、[identity-and-access.md](identity-and-access.md)、[search.md](search.md)、[mcp.md](mcp.md)、[public-api.md](public-api.md)、[apps.md](apps.md)。

持ち越し（計測・PoC・後の段階で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 巨大チャンネルのファンアウト、`last_seq` のホットスポット、RLS の性能 | E7 の `capacity-load-tests`（k6）で計測して判断する。足りなければ E10 の `large-channel-path` へ |
| 大阪の headless の二次クラスタの切り替え手順 | 対応状況は確認済み（ADR-0011）。E1 の `terraform-foundation` の後、staging で手順を試す |
| iOS の PWA のバックグラウンドでの接続の寿命 | E4 の着手前に、実機の PoC で測る（[client.md](client.md) の 3.4 節） |

## 2026-09-28：推奨案で確定

残っていた問いを、推奨案で次のとおり決めた。

- **Better Auth の `secondaryStorage` は使わない。** セッションの正本を DB の 1 か所に保ち、取り消しを単純にするため（[identity-and-access.md](identity-and-access.md) の 3.2 節）。
- **S3 で Global が止まったときは、キャッシュの切れたセッションを最長 4 時間まで延長して受け入れる。** 拒否すると Global が単一障害点に戻るため（[ADR-0023](../decisions/0023-cell-based-architecture.md)、[infrastructure.md](infrastructure.md) の 10.2 節）。上の「持ち越し」から外した。
- **オンコールの呼び出しの道具は PagerDuty にする。** SNS からそのまま受けられ、当番の表とエスカレーションを自前で作らずに済むため（[runbooks/incident-response.md](../runbooks/incident-response.md)、[ADR-0021](../decisions/0021-observability-stack.md) の注記）。
- **ファイルのバケットの暗号化は SSE-KMS とバケットキーにする。** ADR-0017 で決まっていたのに、files.md が「security.md で決める」のままだったので直した（[files.md](files.md)、[ADR-0017](../decisions/0017-encryption-and-key-management.md)）。

- **データモデルを 1 か所にまとめた。** [data-model.md](data-model.md) を正本にし、領域ごとの表の定義を [data-model/](data-model/identity.md) に分けた。領域の文書で名前や列が食い違っていたところは、data-model に合わせて直した。あわせて、次の細部を推奨案で決めた。
  - **時間で切る表は、UUIDv7 の ID の範囲で分割する。** PostgreSQL は分割した表の一意制約に分割キーを求める。`created_at` で切ると、冪等性に使う一意制約（`notification_log` など）が効かなくなるため（[data-model.md](data-model.md) の 2.8 節）。
  - **テナントをまたぐ `SECURITY DEFINER` 関数は、専用のロール `tenant_resolver` が持つ。** `BYPASSRLS` を与えず、関数が読む表だけにそのロール向けのポリシーを置く。期限の来た行を探す定期の Worker も、`scheduler_due_items` で `workspace_id` と主キーだけを得てから、RLS の下で読み直す（同 2.3 節）。
  - **`workspaces` にも RLS を掛ける**（`id` がコンテキストと一致する行だけ）。別のワークスペースの名前も漏らさないため（NFR-009）。
  - **メッセージに付かないファイル（アイコン、カスタム絵文字、アプリの画像）は `files.purpose` で区別し、ワークスペースのメンバー全員が読める**（[data-model/files-and-search.md](data-model/files-and-search.md)）。
  - **`members.kind` に `sample`（開発用のワークスペースのダミー）を加えた**（[ADR-0031](../decisions/0031-app-platform.md) の注記）。
  - **専用の表を持たないワークスペースの設定は `workspace_settings` の 1 行にまとめ、上書き（entitlement）は `workspace_entitlement_overrides` に 1 件ずつ理由と期限つきで置く**（[data-model/identity.md](data-model/identity.md)、[data-model/governance.md](data-model/governance.md)）。
  - **削除の台帳は、DB ではなく S3 の別のバケットに置く。** 復元で DB と一緒に巻き戻らないようにするため。**`response_url` の状態は Valkey に置く**（`trigger_id` と同じ扱い。失ったらアプリにやり直してもらう）（[data-model/stores.md](data-model/stores.md)）。
  - **KMS に `apps` キーを加えた**（[ADR-0017](../decisions/0017-encryption-and-key-management.md) の注記）。

## 2026-12-23：同期の穴を直す

「どの順番で壊れるか」だけを探して文書を読み直し、8 件の穴を見つけた（[未決の一覧](../../../../docs/open-decisions.md)の DOC-112・113・124〜129）。うち DOC-112・113 は、設計の芯を小さなモデル（[lab/model.js](../../lab/model.js)）で全部の順番に当てて確かめた。DOC-124・125・129 の直し方も、使い捨てのモデルで同じように確かめた（リポジトリには置いていない）。次のとおり直した。どれも、DB を正本にし配信を落としてよいとする決定（ADR-0002）は変えない。

- **最後の 1 件の抜けに気づく。** 番号の飛びは、次のイベントが来ないと現れない。つながっている間も 60 秒ごとに未読の要約と比べ、足りなければ差分を取る（[realtime.md](realtime.md) の 6 節）。`hello` で返す番号は reader から読むままにした。古い番号を返しても、同じ照合で直るためである。writer から読む案は、照合があれば要らないので採らない。
- **外した人に届き続けない。** 退出のイベントも落ちうる。15 分ごとの再検証で、購読の表も差し替える（同 5.1 節）。返事を待つ間に参加・退出のイベントが届いたら聞き直す。聞き直しがないと、いま外した人を古い返事で戻す順番があった。
- **履歴の応答に、時点の番号を付ける。** 行ごとに「どの番号の時点か」を持ち、それより後のイベントだけを当てる（[client.md](client.md) の 3.3 節）。`min_seq` だけ、覚えておいたイベントだけでは、どちらも壊れる順番が残った。
- **編集で増えたメンションには、編集の番号を付ける。** `mentions` は差分だけを直し、残った人の行は変えない。あわせて、@channel / @here は投稿の時にだけ決め、編集では変えないことにした（[messaging.md](messaging.md)）。最後の返信を消したら、`last_reply_seq` を残りの最大に戻す。
- **差分を諦めるかは API が決める。** 件数のほか、番号が途切れているとき、番号が戻っているときも `reset` を返す（[realtime.md](realtime.md) の 6 節）。
- **DB の世代を持つ。** データを失う切り替えのたびに `seq_epochs` へ行を足し、端末に手元の写しを捨てさせる（同 6 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)）。設定（SSM）ではなく DB に置いたのは、データと一緒に複製され、計画的に東京へ戻すときに値を写し忘れることがないためである。既読の位置も、チャンネルの `last_seq` を超えないようにした。
- **まとめて送るリアクションに、範囲の番号を付ける。** 最後の番号だけだと、直前の 1 件の抜けを見逃す。最初の番号も入れ、ほかのイベントを送る前に溜めた分を先に送る（同 5.3 節）。

直した後に、別の AI エージェントが独立して読み直し（人のレビューではない）、直し方が生んだ穴と、残っていた穴を 8 件見つけた。次のとおり直した。どれも使い捨てのモデルで、直す前に壊れ、直した後に壊れないことを確かめた（5 は要約の比べ方、7 は既読の順番だけ）。

1. **読み込みの途中に届いた返信を、一覧に足す。** `reset` の後は、開いているスレッドも取り直す。一覧にも時点の番号を付ける。付けないと、消された返信が一瞬戻る順番があった（[client.md](client.md) の 3.3 節）。
2. **参加せずに表示しているチャンネルも照合する。** 非公開に変わったら、その場で外す（[realtime.md](realtime.md) の 5.1 節・6 節）。
3. **つないでいる途中の退出に気づく。** 自分のストリームを先に購読し、一覧は writer から読み、参加・退出が届いたら読み直す（同 3.1 節）。
4. **表から外したら、本人にも知らせる。** 本人あてのイベントだけが落ちると、画面にチャンネルが残っていた（同 5.1 節）。
5. **要約の値は、1 つずつ比べる。** 行ごと捨てると、既読を送りそこねた端末が、最後の 1 件の抜けに気づけない（同 6 節）。ほかに、セルを移したときの説明、イベントの項目、テナントの表の説明の食い違いを直した。
6. **ためたイベントに 2 つ目の飛びがあれば、もう一度差分を取る**（[client.md](client.md) の 3.5 節）。
7. **既読の要求に、DB の世代を付ける。** 番号の上限だけでは、新しい投稿が古い番号に追いつくと効かない。復元で行だけを戻したときも、世代を足す（[read-state-and-notifications.md](read-state-and-notifications.md) の 1 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)）。
8. **リアクションのまとめは、途中で分けて当てない**（[realtime.md](realtime.md) の 5.3 節）。

照合で、読み取りはピークで毎秒 約 900 件増える（[capacity.md](capacity.md) の 1・2.5 節）。モデルは順番だけを試すもので、速さと費用は確かめていない。E7 の負荷試験で測る。

続けて、残っていた 4 件（DOC-130〜132・136）を直した。使い捨てのモデルで確かめたのは DOC-136 だけで、ほかの 3 件は、文書の突き合わせと数の見積もりで決めた。

- **Gateway は DB に触れない、に揃えた**（DOC-130）。`hello` のときは API に 2 回聞く（[realtime.md](realtime.md) の 3.1 節）。1 回にまとめる案は、購読する前の番号を受け取ることになり、その間の抜けに気づけないので採らない。再接続が殺到すると、API の要求が毎秒 約 2,200 件増える。投稿を守れるかは、E7 の負荷試験で確かめる（[capacity.md](capacity.md) の 2.5 節）。
- **チケットを使えないときの切断コードを足した**（DOC-131。4401）。表にあった近いコードは 4001 で、それに従うと、Valkey を切り替えるたびに、つなぎ直す人がログインからやり直すことになる（同 3.4 節）。
- **保持期間を過ぎた投稿を、端末からも消す**（DOC-132）。サーバーが削除のイベントを出す案は、消した件数だけ `seq` を使い、全員に配るので採らない。端末が保持期間を受け取り、起動したとき、1 日 1 回、差分を当てた後に自分で消す（[client.md](client.md) の 3.7 節）。
- **抜けてすぐ入り直しても、購読の表から外れない**（DOC-136）。表に、API が答えた時点の番号を持ち、それ以下の番号の退出を無視する（[realtime.md](realtime.md) の 5.1 節）。比べるのは、チャンネルのストリームの退出だけにした。メンバーのストリームの退出も比べ、参加は比べない形では、壊れる順番が残った。

直している途中で、もう 2 件見つけた（DOC-139・140）。どちらも、消したはずの投稿がサーバーに残る話で、まだ直していない。

この 4 件も、別の AI エージェントが独立して読み直した（人のレビューではない）。見つかった 8 件のうち、直した文に関わる 5 件を直した。使い捨てのモデルで確かめたのは 1 だけである。

1. **購読の表に足す前に、必ず API に確かめる**（[realtime.md](realtime.md) の 5.1 節）。加えてすぐ外した人が、遅れて届いた参加の知らせで、表に戻る順番があった。DOC-136 で比べる番号も、参加のイベントのものではなく、API の答えのものにした。再検証の返事を待つ間に非公開になったときも、聞き直す。
2. **購読を決めるときは、60 秒のキャッシュを使わない**（[identity-and-access.md](identity-and-access.md) の 6.2 節）。古い答えが、約 15 分の購読になるためである。
3. **つながっていない間に外されたチャンネルを、端末からも消す**（[client.md](client.md) の 3.7 節）。
4. **端末が早く消した行も、読み進めれば戻る**（同）。
5. **DOC-130・132 で古くなった文を揃えた**（資料の再接続の図、[security.md](security.md)、[ADR-0009](../decisions/0009-pooled-tenancy-with-rls.md)、[ADR-0019](../decisions/0019-data-retention-and-deletion.md)）。

残りの 3 件は前からあった穴で、まだ直していない（DOC-143〜145）。
