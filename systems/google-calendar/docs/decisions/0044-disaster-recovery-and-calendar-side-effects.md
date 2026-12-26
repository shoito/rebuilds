---
status: accepted
date: 2026-10-04
---

# ADR-0044: リージョン障害は大阪のウォームスタンバイへ人の判断で切り替え、書き込みを止めてから昇格し、`sync_epoch` を上げる。失った範囲外への副作用は、外部への iMIP の次の送信で `SEQUENCE` を 1 つ余分に上げること、リマインダーの送信の重複を数えて SLO から分けること、で扱う

## Context

NFR-007 は、リージョン障害で RPO 1 分以内・RTO 1 時間以内を求める。[ADR-0005](0005-change-log-and-sync-tokens.md) は、DR の切り替えで `epoch` を上げ、古いトークンに 410 を返すと決めた。他の題材（Linear の ADR-0050）は、大阪のウォームスタンバイ、書き込みを止めてからの昇格、`sync_epoch` の引き上げを決めている。

Aurora Global Database の計画外のフェイルオーバーは、レプリケーション遅延ぶんを失いうる。古い一次の書き込みを止める仕組みは最善努力で、先にアプリの書き込みを止めることが勧められている（[Using switchover or failover in Amazon Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)。Linear の infrastructure.md の 6.3 節で 2026-09-28 に確認した事実を引き継ぐ）。

カレンダーには、失った範囲（最後の数十秒）の変更が、すでに外へ出ている場合がある。

- **外部への iMIP**：失った変更の `REQUEST`（`SEQUENCE` を上げたもの）が外部の参加者に届いている。大阪では `SEQUENCE` が 1 つ前のままで、次の変更で同じ値の `SEQUENCE` を別の中身で送ると、相手は古い（同じ `SEQUENCE` で `DTSTAMP` が新しいだけの）更新と見て、時刻の変更を出欠を戻さずに適用するか、捨てる（RFC 5546 の 2.1.5 節。相手の実装次第で**未検証**）。
- **リマインダー**：失った範囲で送った通知の送信記録が大阪にない。大阪の `reminder-scheduler` が同じ鍵で再送うる。
- **Webhook・Web Push・メールの通知**：送ったものは取り消せない。
- **外部からの iMIP の受信**：東京の S3 にだけあり、大阪で処理されていないメールがある。

## Options

1. **大阪のウォームスタンバイ。人の判断で切り替え、書き込みを止めてから昇格し、`sync_epoch` を上げる。外への副作用は、iMIP の `SEQUENCE` の余白と、リマインダーの重複の計数で扱う**
2. 1 に加えて、送った iMIP の `SEQUENCE` とリマインダーの送信記録を、DynamoDB のグローバルテーブルに書いてから外へ出す
3. パイロットライト（大阪に DB のセカンダリだけ置き、切り替えのときにサービスを作る）

## Decision

1 を採用する。

### 構成

- 大阪に、各サービスを最小 1〜2 タスク、Aurora のセカンダリ（reader 1 台）、空の Valkey、SQS、SES の受信（MX 20）を置く（[infrastructure.md](../architecture/infrastructure.md) の 5 節）。
- `rds.global_db_rpo` は設定しない。`AuroraGlobalDBRPOLag` が 10 秒を 5 分超えたら呼び出す（[runbooks/README.md](../runbooks/README.md) の 4 節）。

### 切り替えの手順（ワークフロー）

1. IC と Ops の責任者が切り替えを決める（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。
2. 東京の入口を止める（CloudFront のオリジンを保守の応答に、`alb-dav` の WAF を全拒否に）。`ops.writes_enabled = false`。
3. Aurora の計画外のフェイルオーバーで大阪を昇格させる。古い一次の障害の時点のスナップショットがあれば、手動のスナップショットにコピーする。
4. **`sync_epoch` と `dr_epoch` を上げる**：どちらも `ops.platform_state` の全体の 1 つの値である。`sync_epoch` で、Web・API・CalDAV のトークンはすべて 410 になり、取り直しになる（[ADR-0005](0005-change-log-and-sync-tokens.md)）。`dr_epoch` で、切り替え後に振る番号が、前に出した番号と重ならなくなる（下の「番号を使い回さない」）。
5. **`dr_epoch_started_at` を記録する**：下の iMIP とリマインダーの扱いに使う。
6. 大阪のサービスを広げる（[capacity.md](../architecture/capacity.md) の 5 節の取り直しの殺到）。
7. `ops.writes_enabled = true` にし、CloudFront のオリジンと `dav.<brand>.<domain>` の DNS を大阪へ切り替える。

### 番号を使い回さない

端末は、東京が出した `event_objects.version` を ETag としてローカルに持つ。大阪で続きから振ると、失った変更と同じ番号が別の中身に付く。端末は 410 の後に全件の ETag を取り直しても「変わっていない」と見て、消えた時刻を持ち続ける。`If-Match` も通り、見ていない変更を上書きできる。

- `packages/writer` は、`version` を `greatest(前の値 + 1, dr_epoch × 2^32)`（新しい行の前の値は 0）、`change_seq` を `greatest(前の値, dr_epoch × 2^32) + n` で振る。切り替え後の最初の書き込みで、前に出したどの番号よりも先へ飛ぶ。
- `dr_epoch` は、同じトランザクションで `ops.platform_state` から読む。サービスが 10 秒ごとに読むコピーは使わない。
- ETag・CTag・`Schedule-Tag` の形は変えない。変わっていない予定の番号は同じなので、端末は、ローカルと ETag の違う予定だけを取り直す。

### 失った範囲外への副作用

| 副作用 | 扱い |
| --- | --- |
| 外部への iMIP と予約者へのメール | 送る Worker は、本文の元にした予定オブジェクトが、大阪の reader で同じ `version` 以上で読めてから送る（予約も、一緒に書いた予定オブジェクトで比べる）。失う変更は外へ通知しない。確認コードのメールは待たない。レプリケーション遅延は通常 1 秒未満（[Using Amazon Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)。YouTube の infrastructure.md で 2026-10-10 に確認した事実を引き継ぐ）で、NFR-011 の 60 秒に収まる見込み（E5 で測る）。複製が止まれば、メールは最長 15 分待ち、その後は待たずに送る（2026-12-26 に決定）。15 分は、最初にキューへ入れた時刻から数える。大阪で動いている間は、ローカルの reader なのですぐに通る。Ops が `ops.mail_waits_for_osaka` を false にすると、15 分を待たずに送る |
| 外部への iMIP の `SEQUENCE` | 待たずに送ったメールへの備え。`dr_epoch_started_at` の後、外部の参加者のいる主催者のコピーは、最初に外部へ送る `REQUEST`・`CANCEL` で、`SEQUENCE` を本来の値より 1 つ余分に上げる（予定オブジェクトに `seq_margin_epoch` を記録して 1 回だけ）。RFC 5546 は `SEQUENCE` が飛ぶことを禁じていない。本システム内の参加者のコピーは、`(SEQUENCE, 主催者のバージョン)` で判定するので影響しない（[ADR-0014](0014-itip-state-transfer-and-sequence.md)） |
| リマインダーの重複 | 大阪の `reminder-scheduler` は、通知の時刻が `dr_epoch_started_at − 2 分` より前の項目を送らずに数える（遅れすぎ）。その後の項目は送る。失った範囲で東京が送った分と重なるものは重複になりうる。重複の数を `dr_window` の印で数え、NFR-003 の重複の率から分けて報告する |
| Webhook・Web Push・メールの通知 | 取り消さない。Webhook の受け手は `epoch` の 410 で取り直す。公開 API の文書に、DR の後に同じ変更の通知が 2 回届きうることを書く |
| 外部からの iMIP の受信 | 東京の S3 にあって処理していないメールは、東京の回復後、`imip-inbound` が S3 の一覧から拾い直す（同じ `Message-ID` は捨てる）。東京の障害の間に届くメールは、MX 20 の大阪が受ける |
| 送信上限の数（Valkey） | 大阪の Valkey は空から始まる。上限の数は 0 から数え直す（迷惑な送信の上限が一時的に緩む）。DB の `imip_send_quota` の上書きは残る |

### 大阪が受けたメールの扱い（平常時）

- 東京が主の間に、送り手の都合で大阪の SES の受信にメールが届いたら、大阪の `imip-inbound-relay`（最小 1 タスク）が、S3 の鍵を東京の SQS へ送る（リージョンをまたぐ SQS の送信）。東京の `imip-inbound` が、大阪の S3 から読む（`s3-imip-raw` の大阪の鍵の `Decrypt` を東京のロールに許す）。

### 東京へ戻す

- 東京の回復後、Aurora が東京を二次として加え直し、計画作業として switchover（RPO 0）で戻す。番号が保たれるので、`sync_epoch` も `dr_epoch` も上げない。東京の Valkey は空にしてから使う（会議室の `booking_seq` は `dr_epoch` で飛ばないので、東京に残った空き時間のキャッシュと番号が重なりうる。2026-12-24 に追加）。

### 他の案を選ばなかった理由

- **2（DynamoDB に先に書く）**：リマインダーの送信のたびに、リージョンをまたぐ書き込みの往復を待つことになる。リマインダーの集中（[capacity.md](../architecture/capacity.md) の 3 節）で、送信の開始が遅れる。外部へのメールは、大阪の reader で読めるのを待てば足りる。失った範囲は 1 分以内で、リマインダーは重複の計数で足りる。
- **ETag に `epoch` を入れる**：切り替えの直後に、すべての予定の ETag が変わり、すべての端末が全件の本文を取り直す。番号の飛びなら、変わった予定だけで済む。
- **切り替え後に、外部の全員へ現在の予定を再送する**：失った範囲が誰に届いたかは大阪に残らないので、外部の参加者のいる予定のすべてに送ることになる。
- **3（パイロットライト）**：サービスの起動とイメージの取得、Valkey・SQS の作成で、RTO 1 時間に収まらない見込み。

## Consequences

- 良くなること：
  - 切り替え後、端末も外部の参加者も、失った変更を持ち続けない。
  - 失った範囲の変更で外部へ送った `SEQUENCE` と、大阪の次の送信の `SEQUENCE` がぶつからない。
  - リマインダーの重複が、DR のウィンドウの分として数えられ、平常時の品質の指標を汚さない。
- 引き受けるコスト：
  - 外部へのメールが、大阪へのレプリケーション遅延だけ遅くなる。複製が止まると、外部へのメールが最長 15 分遅れる。その後に東京を失うと、外部の人だけが、消えた時刻を知っている。
  - 東京の送る側から大阪の reader へのネットワークの経路が必要である（[infrastructure.md](../architecture/infrastructure.md) の 6.3 節）。
  - DR の後、外部の参加者のいる予定の次の変更で、外部のカレンダーが出欠を戻しうる（`SEQUENCE` が上がるため。本来は戻さなくてよい変更でも）。
  - 待たずに送っている間に東京を失い、失った範囲で 2 回 `SEQUENCE` を上げた予定は、余白 1 では足りない。レプリケーション遅延と東京の障害が重なった時だけなので引き受ける。
  - すべてのクライアントが取り直す。大阪の `api`・`caldav` を先に広げる。

> 2026-12-24 の注記：初めは、切り替え後も `version`・`change_seq` を続きから振り、外部への iMIP は確定するとすぐに送っていた。最後の数秒を失うと、失った変更を見た端末は同じ ETag のせいで消えた時刻を持ち続け、失った変更のメールを受けた外部の参加者は、次の変更まで消えた時刻を信じた（`SEQUENCE` の余白は、次の変更がなければ効かない）。どちらも使い捨てのモデルで確認し、番号の飛びと、大阪に届いてから送る形を追加した。

## Confirmation

- E12 の `dr-failover-drill`（staging、四半期）：RPO・RTO を測る。切り替え後、合成監視のクライアント（Web の API と CalDAV）が 410 から取り直して一致する。
- プロパティベーステスト：PROP-SYNC-003（切り替え後の番号）。
- 結合テスト：大阪の reader で読めないバージョンの予定から作った iMIP を送らず、読めた後に送る。`ops.mail_waits_for_osaka` が false なら待たない。最初にキューへ入れてから 15 分たてば、読めなくても送る。
- 結合テスト：`dr_epoch_started_at` の後の最初の外部への `REQUEST` の `SEQUENCE` が 1 つ余分に上がり、2 回目は上がらない。
- 結合テスト：大阪の `reminder-scheduler` が、`dr_epoch_started_at − 2 分` より前の項目を送らない。
- 合成監視：大阪の SES の受信へのテストのメールが、東京の `imip-inbound` で処理される。
