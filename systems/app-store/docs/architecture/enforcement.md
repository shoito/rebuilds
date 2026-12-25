# Enforcement: App Store

公開後の措置（A0〜A6）の案件、承認、停止リストの作り方と届け方、到達率の測り方、解除、利用者と開発者への通知の設計。全体像は [README.md](README.md) にある。

段階・人数・つながらない端末・戻し方は [ADR-0002](../decisions/0002-stopping-apps-after-release.md) の DT-ENF-001・DT-ENF-002 を正とする。この文書は、一覧の形（[ADR-0046](../decisions/0046-stoplist-format-head-and-heartbeat.md)）、承認の中身（[ADR-0047](../decisions/0047-enforcement-approval-payload.md)）、到達率（[ADR-0048](../decisions/0048-stop-reach-measurement.md)）を追加し、案件から戻しまでをつなぐ。

## 1. 範囲

持つもの：案件と措置の状態、段階の選び方、承認画面、停止リストの組み立てと公開、監視用端末、到達率、解除、72 時間の見直し、通知し、措置への異議の受け口。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 疑いの検出、公開後の見直し | [automated-analysis.md](automated-analysis.md) |
| 署名の条件と鍵 | [signing-and-keys.md](signing-and-keys.md) |
| 端末での起動の停止 | [device-contract.md](device-contract.md) |
| A1〜A3 のときに何を渡すか | [distribution.md](distribution.md) |
| 返金、定期購入の日数の延長 | [refunds-and-notifications.md](refunds-and-notifications.md)、[subscriptions.md](subscriptions.md) |
| 開発者のアカウント停止の手続き | [developer-accounts.md](developer-accounts.md) |
| 公的機関の求めの受け方、透明性レポート | [compliance-japan.md](compliance-japan.md) |
| 異議の審理の進め方 | [review-pipeline.md](review-pipeline.md) |

## 2. 要件

NFR-001〜004、NFR-016（一覧の公開 RTO 30 分）、K1・K2 が効く。

| ID | 要件 |
| --- | --- |
| REQ-ENF-001 | A4〜A6 は、DT-ENF-001 の人数の承認の署名なしに、一覧に載らない |
| REQ-ENF-002 | 決定から 5 分以内に A1〜A3 が効く |
| REQ-ENF-003 | 承認から 15 分で、オンラインの端末の 95% に一覧が届く。解除も同じ |
| REQ-ENF-004 | 承認画面は、当たるアプリのすべてと、止まる端末数を示す |
| REQ-ENF-005 | A4 以上は、72 時間以内に別の担当が見直す。時間では戻さない |
| REQ-ENF-006 | 到達率を、誰がどのアプリを入れているかを集めずに測る |
| REQ-ENF-007 | すべての措置に、根拠・段階・承認者・理由コード・通知の記録がある |
| REQ-ENF-008 | 開発者は、自分のアプリの措置に 1 回の異議を出せる |

## 3. 本家の仕様（確認したこと）

確認日は 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 外した数（2025 年） | 166,899 のアプリ。最も多い理由は不正（90,608）、次が古いアプリの整理を含むデザイン（72,271） | [2025 年の透明性レポート](https://www.apple.com/legal/app-store/transparency/2025/) |
| 外したことへの異議 | 26,305 件。戻したのは 423 件（約 1.6%） | 同上 |
| 公的機関の求めで外した数 | 2,045。求めた国・地域だけで外す。日本は 25 | 同上 |
| 開発者が販売を止めたとき | 前に入れた人は、更新を受け取り、契約が有効なら購入履歴から取り直せる。外れるまで 24 時間以内 | [提供の管理](https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/manage-availability-for-your-app-on-the-app-store/) |
| 既知のマルウェア | 起動を止め、新しいインストールを取り消す（日本） | [日本での変更](https://developer.apple.com/support/app-distribution-in-japan/) |
| 段階の分け方、誰が命じるか、端末に届く時間、戻し方 | 公開資料で確認できなかった | **未検証** |

A1（新しい入手だけを止め、前の人は更新できる）は、本家の「開発者が販売を止めた」形に近い。

## 4. 案件と措置

### 4.1 段の選び方（DT-ENF-003）

案件を作る人は、上から見て、害を止められる最初の行を選ぶ。段階と人数は DT-ENF-001 が正である。

| 害 | 続いているか | 対象 | 選ぶ段階 |
| --- | --- | --- | --- |
| 不具合だけ（異常終了など） | — | あるビルド | A0。広がっていれば A2 |
| 規約違反（内容、課金の決まり） | — | アプリ | A1。直らなければ A3 まで。**A4 以上にしない** |
| だまして買わせる | 新しい人だけに及ぶ | アプリ | A1 と `purchase_stop` |
| 同上 | 入れた人にも及び、サーバー側の購入の停止で止まる | アプリ | A3 と `purchase_stop` |
| 情報の盗み取り、お金の被害、端末の故障 | 続いている | あるビルドから | A4 |
| 同上 | 続いている | すべてのビルド、または正しいビルドがない | A5 |
| 同上 | 続いている | 開発者が分かって複数のアプリで行う | A6 |
| 漏れた鍵で作られた偽物 | — | 1 つのマニフェスト | A4（`manifest` の行）と、鍵の失効 |
| 開発者のアカウントの乗っ取り | 続いている | 乗っ取りの後のビルド | A2、害があれば A4。**A6 にしない**（被害者である） |

- 「続いているか」は、今日も被害の報告か通信が見えるかで決める。分からなければ「続いている」とみなして案件を作り、判断は承認者がする。

### 4.2 措置の状態（DT-ENF-004）

| 今 | イベント | 次 | 条件 |
| --- | --- | --- | --- |
| — | 作る | `draft` | 根拠が 1 つ以上 |
| — | 既知のマルウェアとの完全一致 | `provisional` | A1〜A3 に限る（A1 だけには限らない）。一致しない前のビルドがあれば A1 と A2、なければ A3（ADR-0002。DOC-091）。起動は止めない。A4 以上は不可。24 時間で外れる |
| `provisional` | 人が確認した | `active` | T&S の担当 1 人 |
| `provisional` | 24 時間、または誤りと判断 | `reversed` | 期限の 4 時間前に責任者を呼ぶ |
| `draft` | A0〜A3 を命じる | `active` | DT-ENF-001 の 1 人。すぐ効く |
| `draft` | A4〜A6 の承認を求める | `awaiting_approval` | 軽い段階で足りない理由がある |
| `awaiting_approval` | 人数がそろい、前の公開が終わっている（6.2 節） | `canary` | 署名が 30 分以内。過ぎた署名は、同じ人が付け直せる |
| `awaiting_approval` | 拒否する | `declined` | 承認者の 1 人で足りる |
| `awaiting_approval` | 人数がそろわないまま 2 時間 | `declined` | 事業の責任者を呼ぶ。A3 は残る |
| `canary` | 監視用端末が合格、または 2 人が省く | `active` | 一覧を全体に公開 |
| `canary` | 監視用端末で対象外が止まる | `aborted` | 監視の一覧から新しい連番で外す |
| `canary` | 解除を先に公開する | `awaiting_approval` | 解除後に、新しい連番でやり直す |
| `active` | A4 以上で 72 時間以内に確定 | `confirmed` | 承認していない担当 |
| `active`・`confirmed` | 解除の承認 | `reversed` | A4 以上は 2 人（1 人は新しい人）。A0〜A3 は担当 1 人 |

> 2026-12-24 の注記：より強い段階に移ると、前の措置を `superseded` にして、効かなくしていた。A3 の後に A5 を出し、その A5 を誤りとして戻すと、正しかった A3 まで消え、悪いアプリがまた配られた（使い捨てのモデルで確認した）。`superseded` をなくし、軽い段階を残す。承認が 2 時間を過ぎた時の行は「2 時間」とだけ書いていた。順番を待つ停止まで拒否しないよう、条件を足した。

```mermaid
stateDiagram-v2
    [*] --> draft
    [*] --> provisional: 完全一致（A1〜A3）
    provisional --> active: 人が確認
    provisional --> reversed: 24 時間・誤り
    draft --> active: A0〜A3
    draft --> awaiting_approval: A4〜A6
    awaiting_approval --> canary: 承認がそろう
    awaiting_approval --> declined: 拒否する・2 時間
    canary --> active: 監視合格
    canary --> aborted: 対象外が止まった
    canary --> awaiting_approval: 解除を先に
    active --> confirmed: 72 時間の見直し
    active --> reversed: 解除
    confirmed --> reversed: 解除
```

- 書くのは `transitionEnforcement()` だけ。行は追記だけの `enforcement_events` に残す（[X の ADR-0038](../../../x/docs/decisions/0038-moderation-action-model.md) と同じ考え方）。今効いている措置は、その畳み込みである。
- 72 時間で確定しなくても、状態は `active` のまま変えない。事業の責任者を呼び続ける。
- **措置は 1 つずつ効き、1 つずつ外す。** 強い段階を命じても、先に出した軽い段階は残る。強い段階を戻すと、残った段階がそのまま効く。
- 軽い段階に緩めるときは、軽い段階を追加することと、元の段階を外すことを、1 つのトランザクションで行う。2 回に分けると、間で止まったときに、どちらも効かない。

## 5. 止めるまで

A4 を例に、案件から端末までを示す。A3 で広がりを止めてから、承認を待つ。

```mermaid
sequenceDiagram
    participant E as enforcement-service
    participant T1 as T&S の責任者
    participant T2 as セキュリティの責任者
    participant S as signing-service
    participant W as 監視用端末
    participant C as CDN とプッシュ
    participant D as 端末
    E->>E: A3 を担当 1 人で適用する
    E->>T1: 対象・端末数・軽い段階で足りない理由
    E->>T2: 同じもの
    T1->>E: 中身に鍵で署名
    T2->>E: 中身に鍵で署名
    E->>S: 行と承認の署名
    S->>S: 名簿・人数・期限・行のハッシュ・影響の数
    S->>W: 新しい連番のヘッド（監視だけ）
    W-->>E: 5 分で合否
    E->>C: 全体に公開、合図を送る
    C-->>D: ヘッドと差分
    D-->>E: 一覧の番号だけ
```

- 監視用端末へは、別の URL で同じ署名のヘッドを渡す。全体に出すとき、署名し直さない。
- 監視用端末数は 200 台（想定。機種・OS の世代・契約の番号を網羅する）。対象のアプリを入れたものと、よく使われる 500 のアプリを入れたものがある。合格は「対象が全台で止まり、ほかが 1 つも止まらない」。

### 5.1 15 分の内訳

NFR-001 の 15 分は、承認がそろった時から数える。監視の 5 分を含むので、残りは 10 分である。

```mermaid
gantt
    title 承認から 95% まで（分）
    dateFormat HH:mm
    axisFormat %H:%M
    section サーバー
    署名と監視への配布    :a, 00:00, 1m
    監視の確認            :b, after a, 5m
    CDN への公開            :c, after b, 1m
    プッシュの合図          :d, after c, 3m
    section 端末
    ずらしと取得            :e, 00:07, 5m
    余り                    :f, 00:12, 3m
```

- 1,000 万台に 3 分で合図を送ると、毎秒 約 5.6 万。
- 端末は 0〜2 分のずらしを入れて取る。5 分に 1,000 万台が 10 KB を取ると、約 2.7 Gbps、毎秒 約 3.3 万のリクエストになる。[security-and-operations.md](security-and-operations.md) の 4.8 節にも同じ 2 つの値を置いた。15 分にならすと 約 1.1 万、いちばん集まる 5 分で 約 3.3 万である。CDN との約束と負荷試験は、大きいほうで行う。
- プッシュが届かない端末は、次の API の応答の番号で気づく。それもない端末は 4 時間ごとの取得で気づく。24 時間で 90% は、この 2 つで届かせる。
- 数字はどれも想定で、`stop-propagation-poc` で確認する。

### 5.2 例：お金を盗むビルド

直近 30 日に 4 万台で使われたアプリ Y のビルド 212 が、銀行のアプリの画面に似せた画面を出していた。

| 時刻 | イベント |
| --- | --- |
| 21:10 | 通報が 1 時間に 14 件。規則が案件を作り、担当を呼ぶ |
| 21:25 | 担当が、212 から見つかった画面と通信先を確認する。211 にはない |
| 21:28 | 担当 1 人で A3 と `purchase_stop`。A3 の行が効き、21:32 にはどの地域からもマニフェストが取れない |
| 21:30 | DT-ENF-003 で A4 を選ぶ。4 万台は全体（1,000 万台）の 0.4% なので 2 人 |
| 21:47 | T&S とセキュリティの責任者が署名。連番 1902 |
| 21:53 | 監視が合格。全体に公開 |
| 22:02 | 承認から 15 分。オンラインの端末の 95.8% が 1902 以上を報告 |
| 22:15 | A3 を A2（212 だけ）に緩める。新しい人には 211 が渡る |
| 翌 09:30 | 開発者は、自分の CI の鍵の漏れを認める。前の中身を 213 として提出し、緊急の審査 |
| 翌 14:00 | 213 を公開。212 の端末は、段階を待たずに受け取る |
| 翌々日 | 別の担当が根拠を見直し、`confirmed`。24 時間で、すべての端末の 92% に届いた |

残りの 8%（約 80 万台。このうち Y の 212 が入った端末は、比で見れば 約 3,200 台）は、30 日後まで数を追う。

## 6. 停止リスト

形は [ADR-0046](../decisions/0046-stoplist-format-head-and-heartbeat.md)。

- 行を追加する・外すのは `publishStoplist()` の 1 か所だけ。効いている（`active`・`confirmed`）A4〜A6 の措置と、いま公開する 1 つの措置から、行の全体を毎回作り直し、前のコピーとの差を差分にする。手で差分を書かない。
- 作ったコピーは、別に書いた `stoplist-ref` の結果と比べ、違えば出さない。
- **大きさ**：1 行 約 100 バイト。S1 で A4〜A6 を年 500 行と置くと、5 年で 2,500 行、約 250 KB。S3 で 10 倍でも 約 2.5 MB で、差分は 1 行につき 約 100 バイト。端末の置き場所 16 MB に収まる。
- 行は自動では消さない。アプリがなくなっても、古い端末に入っている。消すのは解除の承認だけ。

### 6.1 段と、効くもの

| 段階 | 適用する場所 | 一覧の行 |
| --- | --- | --- |
| A0 | `rollouts` を `paused` または `halted` | なし |
| A1〜A3 | `enforcement_actions` の行。`storefront-api` が DT-DLV-002 で読む。取得の途中の端末は、入れ替えの直前の問い合わせで止まる（[device-contract.md](device-contract.md) の V10） | なし |
| A4 | 一覧。配信では A2 と同じに扱う | `build` か `manifest` |
| A5 | 一覧と、`purchase_stop`。配信では A3 と同じに扱う | `app` |
| A6 | 一覧と、全アプリの `purchase_stop`、開発者の証明書失効、支払いの保留の求め。配信では、全アプリを A3 と同じに扱う | `app` と `cert` |

- A4〜A6 が配信も止めるのは、DT-DLV-002 がその措置を読むからである。A2・A3 の行を別に足さない。前からある A2・A3 の行は残す（4.2 節）。
- ほかのストアから入ったアプリには、A0〜A3 が効かない。A4 以上は安全の理由だけで、`listing` の審査の違反を根拠にできない（DT-OPN-001、[ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md)）。理由コードに `safety` の印がなければ、`signing-service` が拒否する。
- 購入側へは `enforcement.applied`・`enforcement.reversed` を outbox で送る。使えなかった日数は、受けた側が数える。A4 の後 7 日たっても直したビルドが公開されていなければ、`enforcement.unresolved` を 1 回送る。
- 措置が付いた・外れたときは、同じ outbox の優先の経路で、検索と店のスクリーンショット（`storefrontVisible`）を先に替える（[search-and-ranking.md](search-and-ranking.md)）。
- **A0〜A3 は、大阪にコピーされるまで「東京だけ」と出す。** 行が大阪の `catalog` で読めたら「効いている」に替える。ふだんは 1 秒ほどである。付けた・外したことは、T&S の当番への呼び出しの仕組みにも残す。東京が止まったら、この記録と大阪の画面を比べ、足りない操作をもう一度行う（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md) の手順 5）。
- 大阪への切り替え後は、連番が 1,000 以上飛ぶことがある（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)）。端末は差分がなければ全体のコピーを取る。飛びを誤りとして扱わない。

### 6.2 公開は 1 つずつ

- **次の連番を作るのは、前の連番が全体に出たか、取りやめた後にする。** 承認のそろった措置は、そろった順に待つ。1 つに 約 7 分（5.1 節）かかるので、続けて止めるときは、後のものがその分だけ遅れ、NFR-001 の 15 分を超えることがある。その間も、A3 で広がりは止まっている。**この遅れは受け入れる**（2026-12-24 の PM の決定）。毎月の訓練で、2 つ続けて止め、2 つ目が届くまでの時間を測る。3 つ以上続けば、その数だけ延びる（3 つ目は 約 14 分待つ）。
- **解除は待たない。** 監視用端末に出ている停止があれば、`awaiting_approval` に戻し、解除を先に出す。飛ばした連番は使わない。
- ヘッドを置き換えるのは、`(epoch, seq)` が現在のヘッドより大きいときと、同じ番号で `issued_at` が新しいときだけにする。1 時間ごとの出し直しも、同じ条件で置く。S3 には `If-Match` を付けて書き、読んだ後にヘッドが替わっていれば失敗させる（[AWS の説明](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)。確認日 2026-12-24）。
- 監視の合格の後に `enforcement-service` が止まっても、1 分ごとの処理が、全体に出ていない公開を見つけて続ける。

> 2026-12-24 の注記：公開が重なる時のことを書いていなかった。停止 a が監視用端末に出ている間に停止 b を公開すると、b の一覧に a の行が入らない。b、a の順に全体へ出ると、a は連番が小さいので、端末に届かない。[data-model/enforcement.md](data-model/enforcement.md) の書き方（外していない行のすべて）で作ると、監視で落ちた a の行が、b の一覧で全体に出る。出し直しが、読んだ古いヘッドを後から置いても、同じように停止が消える（どれも使い捨てのモデルで確認した）。

## 7. 解除

手順は [mistaken-stop.md](../runbooks/mistaken-stop.md)。時間の目標を示す。

| 段階 | 目標 |
| --- | --- |
| 誤りと分かってから、解除の公開 | 1 時間（K2） |
| 公開から、オンラインの端末の 95% | 15 分（NFR-002） |
| 影響した全員への通知 | 24 時間 |
| 定期購入の日数の延長・返金 | 7 日 |

- 解除も監視用端末を通す。確認するのは「起動でき、データと権利が残り、ほかの停止が外れていない」こと。
- 2 つの措置が同じアプリに効いているとき、片方を戻しても、もう片方の行が残れば起動しない。解除の画面は、残る措置を A0〜A3 も含めてすべて示す。
- 戻した後の 72 時間は、同じ対象を同じ根拠で止め直せない。新しい根拠が必要である。

## 8. 通知（DT-ENF-005）

| 段階 | 利用者 | 開発者 | いつ |
| --- | --- | --- | --- |
| A0 | なし | 理由と数字 | すぐ |
| A1・A2 | なし。A2 は、悪いビルドの人に更新を勧める | 条、根拠、直し方、異議の経路 | 1 時間以内 |
| A3 | 取り直せないことを購入履歴の画面に | 同上 | 1 時間以内 |
| A4 | 起動時の画面、直ったら通知 | 同上と、止まった端末数の幅 | 公開後 1 時間以内。先に通知しない |
| A5・A6 | 起動時の画面。支払った人には、購入履歴とメールで返金の経路 | 同上 | 同じ |
| 解除 | 「使えるようになりました」。入れ直しは不要 | 誤りだったこと、期間、影響の数 | 公開と同時 |

- 開発者への根拠は、直すのに足りるだけを書く。通報した人が分かる情報と、検出の細かいやり方は書かない。書かなかったことは、書かなかったと示す。
- 捜査や公的機関の求めで通知を遅らせるときは、法務の承認と期限を記録する（L14）。
- 異議は 1 つの措置に 1 回。A0〜A3 は 3 営業日以内、A4 以上は 24 時間以内に最初の応答を返す。見るのは、その措置を命じた人・承認した人と別の人。進め方は [review-pipeline.md](review-pipeline.md) と、期限の持ち方は [YouTube の ADR-0048](../../../youtube/docs/decisions/0048-claim-dispute-appeal-state-machine-and-deadlines.md) に従う。
- 自社のアプリも、同じ段階・同じ人数・同じ通知にする。

## 9. 到達率

測り方は [ADR-0048](../decisions/0048-stop-reach-measurement.md)。運用画面には、次を並べて出す。

| 数 | 分母 | 使い道 |
| --- | --- | --- |
| オンラインの端末への到達率（15 分・60 分） | 承認後 60 分に通信した端末 | NFR-001 の合否 |
| すべての端末への到達率（24 時間・7 日・30 日） | 直近 30 日に通信した端末 | K1、残りの把握 |
| 契約の番号・機種・地域ごと | 同じ | 詰まりを探す。100 台に満たないますは隠す |
| まだ届いていない端末 | 直近 30 日に通信した端末 | 残る危険。割合の横に必ず出す |
| 通信がなく、分からない端末 | — | 届かないまま 30 日のウィンドウから出た端末の合計。「分からない：多くて N 台」と、上の数の隣に出す |

- 数は専用の Valkey の `stop_reach` から出し、割合を 1 時間ごとに `catalog` の `stop_reach_hourly` に残す。Valkey を失うと、数え直すまで割合を「不明」と出す。停止を届ける経路には関わらない。
- 電源の切れた端末は、30 日で上の行から消える。「残り 0 台」だけを見て、終わったと判断しない。
- 15 分の時点では、60 分の分母がまだ決まらない。画面には「今までに通信した端末」での途中の値を「仮」と付けて出し、60 分で確定する。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 責任者が 30 分で 2 人そろわない | 呼び出しの記録 | A3 のまま待つ。人数を減らさない | 事業の責任者と IC を呼ぶ |
| `enforcement-service`・東京の停止 | 合成監視 | 新しい措置を作れない。現在の一覧は効き続ける | 大阪で 30 分以内に公開を再開。連番は [security-and-operations.md](security-and-operations.md) の 4.9 節の決め方で飛ばす |
| 公開の途中で `enforcement-service` が止まる | 監視の合格から 2 分たっても、全体に出ていない | 端末は前の一覧のまま | 1 分ごとの処理が続きから出す（6.2 節） |
| ヘッドの出し直しが止まる | `issued_at` が 2 時間より古い | 24 時間までは影響なし。過ぎると新しい入手が止まる | 大阪の `signing-service` で出し直す |
| プッシュの提供者の障害 | 合図の成功率 | API の応答の番号と、4 時間ごとの取得で届く | 復旧後に再送する |
| CDN が古いヘッドを返す | 合成監視、端末の番号の伸び | もう 1 社から取る | コピーを消す。消えなければ外す |
| 誤った行を全体に出した | 監視用端末、問い合わせの急増 | 7 節の解除 | 新しい連番 |

- `enforcement-service` は、A1〜A3 を `catalog` に書く。`catalog` が止まっていれば、`storefront-api` も 60 秒で新しいマニフェストを渡さなくなるので、広がりは止まる。

## 11. 上限

| 対象 | 上限 |
| --- | --- |
| 1 つの措置の行 | 1,000。超えたら分け、それぞれ承認する |
| 1 時間に公開する A4 以上の措置 | 10。超えたら事業の責任者の承認を追加する |
| 1 つの措置で止まる端末 | 全体の 1% で 3 人。10% を超えたら IC を立ててから進める |
| ヘッドに並べる差分の数 | 64 |
| 解除が同時に待つ数 | なし。停止より先に出す |

## 12. セキュリティ

- 止める力は、奪われれば武器になる。対策は、承認者の鍵、`signing-prod` の名簿、行の全体の表示、監視用端末の 4 つを重ねる。
- 承認者が脅されている、または鍵を奪われたとき：1 人だけでは止められない。もう 1 人が「拒否する」を押すと、案件は止まり、セキュリティに通知する。
- 競合する開発者が通報を集めて止めさせようとする：通報の数は案件を作るだけで、段階を上げない。通報した端末群は [ratings-and-reviews.md](ratings-and-reviews.md) の不正の検出と同じ規則で見る。
- エージェントは案件の要約と行の草案まで。承認の API に経路を持たない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。草案の行も、`rows_hash` を作る前に人が開いて確認する。

## 13. テスト

- 表駆動：DT-ENF-001〜005 の全行。A4 以上の全組み合わせで、人数の不足・期限切れ・同じ人・解除の新しい人なしを拒否する。
- 性質：PROP-ENF-001（差分をどう配ってもコピーと一致）、PROP-ENF-002（対象外は止まらない）、PROP-ENF-003（出し直しで中身が変わらない）、PROP-ENF-004（到達率の記録に、アプリとアカウントが並ばない）。PROP-ENF-005：効いている A4〜A6 の措置の集合と、一覧の行は、いつも 1 対 1 で説明できる。PROP-ENF-006：公開がどう重なっても、承認した停止は全体の一覧に入り、監視で落ちた停止と解除た停止は入らない。
- 参照：`stoplist-ref` と毎晩比べる。
- 障害注入：公開の各段階で `enforcement-service` を落とし、二重の連番と抜けがないこと。ヘッドの出し直しが、読んだヘッドを後から置いても、新しいヘッドが残ること。
- 切り替え：A3 が「東京だけ」の間に東京を切り、大阪が配信を始める前に、出し直しの一覧にその A3 が出ること。
- 順番：停止と停止、停止と解除を重ねる。1 人目の署名から 31 分後に 2 人目が署名する。A3 の後の A5 を戻し、A3 が残ることを見る。
- 数：月の途中で `reach_token` を作り直す端末と、40 日のあいだ電源の切れた端末を混ぜ、残りの数を実際と比べる。
- 訓練：毎月、監視用アプリを A4 で止めて戻す。四半期に 1 回は夜間に、わざと対象を誤らせた案件を混ぜる。

## 14. Story の候補

| Epic | Story |
| --- | --- |
| E9 | `stop-propagation-poc`、`enforcement-actions-and-approval`、`approval-screen-and-impact`、`stoplist-publisher`、`stoplist-head-heartbeat`、`canary-fleet`、`stop-reach-dashboard`、`stop-reversal`、`monthly-stop-drill`、`user-and-developer-notices`、`enforcement-appeal-intake` |
| E17 | `alternative-store-safety-stop`（安全の理由だけの A4 以上） |

## 15. 未決の問い（intent へ）

新しい問いはない。L1・L14 と P11 が、この領域の承認を止める。

ほかの領域への依頼事項（2026-12-23 の統合で、受ける側の文書か ADR にあることを確認した）：

- `subscriptions`・`refunds-and-notifications`：`enforcement.applied` を受けて請求を止め、`enforcement.reversed` で日数を延ばす。
- `developer-payouts`：A6 で支払いを保留にする口。保留の判断はその領域が行う。
- `developer-accounts`：A6 とアカウントの停止を別の決定として記録する。アプリの譲渡の履歴を、証明書の行の「除くアプリ」のために引けるようにする。
- `security-and-operations`：プッシュの提供者の契約、承認者の当番、`reach_token` の記録の置き場所。

## 16. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/enforcement.md](data-model/enforcement.md) に移した。下の表の案は、提案の記録である。

- quality.md：DT-ENF-003〜005、PROP-ENF-003〜005 を足す。判定基準に「ヘッドの古さ 2 時間以内」を足す。
- runbooks：`malicious-app-stop.md` に DT-ENF-003 への参照を足す。`stoplist-head-stale.md`（ヘッドの出し直しの停止）を新しく作る。README の 1 節に、ヘッドの古さの SLI を追加する。
- data-model（`catalog`）：
  - `enforcement_cases`（`case_id`, `source`, `subject`, `evidence_refs`, `opened_by`）
  - `enforcement_actions`（`action_id`, `case_id`, `level`, `target`, `reason_code`, `safety`, `state`, `rows_hash`, `impact`, `review_due_at`）、`enforcement_events`（追記だけ。`origin` は `operator` か `recovered`。後者は、切り替え後に配った一覧から書き戻した行）
  - `enforcement_approvals`（`action_id`, `direction`, `approver_id`, `role`, `payload_hash`, `signature`, `expires_at`）
  - `stoplist_publications`（`epoch`, `seq`, `snapshot_hash`, `rows_added`, `rows_removed`, `published_at`）
  - `enforcement_notices`（`action_id`, `audience`, `sent_at`, `withheld_reason`）
  - 専用の Valkey：`stop_reach`（`reach_token`, `epoch`, `seq`, `first_seen_at`。35 日で消す）
