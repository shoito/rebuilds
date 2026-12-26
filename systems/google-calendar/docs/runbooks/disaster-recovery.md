# Runbook: 災害復旧（大阪への切り替え）

- Owner: Ops
- 対応するアラート: DR のレプリケーション遅延（`AuroraGlobalDBRPOLag` 10 秒が 5 分）、大阪へ送る記録の遅れ、リージョン障害、大阪の待機の構成の異常（[README.md](README.md) の 4 節）。定期作業：DR の訓練（staging 四半期、本番の switchover 年 1 回）
- 最終確認日: 2026-10-04

決定は [ADR-0044](../decisions/0044-disaster-recovery-and-calendar-side-effects.md)、構成は [infrastructure.md](../architecture/infrastructure.md) の 5・6 節にある。

## 症状

- 東京のリージョン障害で、予定の読み書き・リマインダー・配送が広く止まり、回復の見込みが立たない。
- レプリケーション遅延が続き、東京が失われたときの RPO 1 分を守れない恐れがある。
- 大阪の待機の構成の確認（合成監視、SES の受信のテスト、Terraform の差分、レプリカ、AppConfig の一致、クォータ）が失敗した。

## 影響

RPO 1 分以内・RTO 1 時間以内（NFR-007）。切り替えると、全クライアント（Web・API・CalDAV）のトークンが 410 になり、取り直す。

## 確認

1. 東京の障害の範囲（AWS Health、合成監視、Aurora の状態）。AZ の障害なら切り替えない（自動のフェイルオーバーで足りる。[infrastructure.md](../architecture/infrastructure.md) の 6.2 節）。
2. レプリケーション遅延（`AuroraGlobalDBRPOLag`）の現在の値。失う範囲の見込み。
3. 大阪の確認の最新の結果：AppConfig の `tzdata.active_version` と `ops.*` が東京と同じか。違えば切り替え前に合わせる。

## 対処（切り替え）

切り替えは IC と Ops の責任者が決める。エージェントは判断しない（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」）。手順は DR のワークフローで自動化し、各段階の結果を記録する。

1. 東京の入口を止める：CloudFront のオリジンを保守の応答に、`alb-dav` の WAF を全拒否に。`ops.writes_enabled = false`。
2. Aurora の計画外のフェイルオーバーで大阪を昇格させる。旧プライマリに障害発生時点のスナップショットがあれば、手動スナップショットにコピーする。
3. **`sync_epoch` と `dr_epoch` を 1 つずつ上げる**（`platform_state`）。`sync_epoch` ですべてのトークンが 410 になる（[ADR-0005](../decisions/0005-change-log-and-sync-tokens.md)）。`dr_epoch` で、切り替え後の番号が、東京の出した番号と重ならなくなる（[ADR-0044](../decisions/0044-disaster-recovery-and-calendar-side-effects.md)）。どちらも、手順 6 で書き込みを再開する前に確認する。
4. **`dr_epoch_started_at` を記録する**（`platform_state`）。
   - あわせて、削除を待っている `ops.tenants` の行の `purge_reminded_at` を空にする。消す 1 日前の通知からやり直すためである。東京で直前に取り消した分が、大阪に届いていないことがある。`tenant-purge` は、手順 6 で書き込みを再開するまで動かない。
5. 大阪のサービスを広げる：`api` 45 タスク、`caldav` 20 タスク、Aurora の reader を 3 台（取り直しの殺到に備える。[capacity.md](../architecture/capacity.md) の 5.4 節）。`notifier` と `reminder-scheduler` を業務時間の下限の台数に。
6. `ops.writes_enabled = true` にし、CloudFront のオリジンと `dav.<brand>.<domain>` の DNS を大阪へ切り替える。
   - **開ける前に、外した人・失効させたキー・切ったセッションの操作をやり直す**（ジョブ `dr-narrowing-replay`。[ADR-0050](../decisions/0050-narrowing-journal-for-osaka.md)）。終わるまで先へ進まない。適用できない操作の一覧が出たら、1 件ずつ確認する。
   - **続けて、失った時間に担当が決めた停止と解除（アカウント、組織）を入れ直す。** これも開ける前に行う。決めた担当に聞き、対象ごとに、最後の決定だけを適用する。順にすべてやり直すと、解除したものをまた止めてしまう。
   - **ただし、乗っ取りの疑いで止めたアカウントは、解いた後でも、もう一度止めて見直す。** 見直しで外したパスキーやアプリパスワードが、大阪では戻っていることがあるためである（[security.md](../architecture/security.md) の 12 節）。
7. 大阪からの合成監視（Web の API と CalDAV が 410 から取り直して一致すること、iMIP の往復、リマインダー）を確認する。

### 失った範囲の副作用

| 副作用 | 確認すること |
| --- | --- |
| 外した人、失効させたアプリパスワード、切ったセッション | 6 でやり直している。最後の数秒の分は、届いていないことがある。再開した後に届いた記録は適用せず、一覧にして、下と同じ相手に通知する |
| 止めた公開のアドレス、取り消した削除 | 元に戻っていることがある。失った時刻の範囲を、組織の管理者と、次に開いた個人の利用者に通知し、もう一度確認してもらう。何が失われたかは、東京の DB が読めるまで、本システムからは分からない。SCIM でつないだ組織には、全件の同期を依頼する。IdP は、もう送ったと思っている |
| 端末の古い ETag | 切り替え後に変わった予定の `version` が `dr_epoch × 2^32` 以上になっている。端末は、その予定を取り直す |
| 外部へのメール | 失った変更は、多くの場合、外へ出ていない。例外は 2 つある。切り替え前に、大阪への複製が 15 分以上止まっていた時と、`ops.mail_waits_for_osaka` を false にしていた時である。その間に待たずに送った iMIP（`imip_outbound_log` のコピーと SES のイベント）を IC に伝える |
| 外部への iMIP の `SEQUENCE` | `dr_epoch_started_at` の後、外部の参加者のいる予定の最初の送信で、`SEQUENCE` が 1 つ余分に上がっている（`seq_margin_epoch`）。2 回目は上がらない |
| リマインダーの重複 | 大阪の `reminder-scheduler` が `dr_epoch_started_at − 2 分` より前の項目を送らずに数えている。重複は `dr_window` の印で、NFR-003 の重複の率から分けて報告する |
| Webhook・Web Push・メールの通知 | 取り消さない。全部の Webhook の経路の `pending_seq` を 1 上げて `exists` を 1 回送り、受け手に差分同期をさせる |
| 外部からの iMIP の受信 | 障害の間は MX 20 の大阪が受ける。東京の回復後、`imip-inbound` が東京の S3 の一覧から未処理のメールを拾い直す（同じ `Message-ID` は捨てる） |
| 送信上限の数（Valkey） | 大阪は空から数え直す。迷惑な送信の上限が一時的に緩むので、Complaint の率を見る |

## 対処（複製が遅れて、外部へのメールが待っている）

`AuroraGlobalDBRPOLag` が 10 秒を超え続けると、iMIP と予約者へのメールは、大阪に届くまで、最長 15 分待つ（[ADR-0044](../decisions/0044-disaster-recovery-and-calendar-side-effects.md)）。

1. 複製の回復の見込みを確認する（AWS Health、writer の負荷、tzdb の再計算などの大きな書き込み）。
2. 15 分待っても大阪で読めないメールは、自動で送られる。その後に東京を失うと、外部の人だけが、消えた時刻や予約を知っている状態になりうる。
3. 東京を失いそうなら、Ops の責任者が、`ops.imip_outbound` で外部への iMIP を止めるかを決める。大阪だけの障害と分かっていれば、`ops.mail_waits_for_osaka` を false にして、15 分を待たずに送る。
4. 複製が追いついたら、変えたフラグを元に戻す。

## 対処（大阪へ送る記録の遅れ）

アラートは 2 つある。`narrowing_outbox` の送っていない行が 5 秒を超えて残った時と、`narrowing_journal` の `ReplicationLatency` が 10 秒を 5 分超えた時である。東京は正常で、利用者への影響はない。ただし、この間に東京を失うと、外した人・失効させたキー・切ったセッションが、大阪で元に戻る。

1. 送っていない行が増えているなら、Relay の状態と、DynamoDB への書き込みのエラー（権限、スロットリング）を確認する。直れば、残りは Relay が送る。
2. `ReplicationLatency` だけが長いなら、AWS Health で、DynamoDB のグローバルテーブルの状態を確認する。
3. 直るまで、計画的な切り替えを始めない。IC には、東京を失うと元に戻る操作があることを伝える。

## 対処（東京へ戻す）

1. 東京の回復後、Aurora が東京をセカンダリとして加え直すのを待つ。
2. 計画作業として switchover（RPO 0）で戻す。番号が保たれるので、`sync_epoch` も `dr_epoch` も上げない。
3. 東京の Valkey を空にする。空き時間のコピーは 7 日残る。会議室の `booking_seq` は、切り替え後に大阪で同じ番号が使い直されたことがあり、残ったコピーが現在の空き時間に見える。
4. CloudFront のオリジン、`dav` の DNS、AppConfig を東京へ戻し、大阪を待機の台数に縮める。

## 訓練の合格基準

| 項目 | 基準 |
| --- | --- |
| RPO | 1 分以内（失った範囲の `change_seq` の数を記録） |
| RTO | 1 時間以内（判断から書き込みの再開まで） |
| 取り直し | 合成監視のクライアント（Web の API と CalDAV）が 410 から取り直し、全件と一致する。失った変更の ETag を持つ CalDAV のクライアントが、その予定を取り直す。取り直しの殺到の間、範囲の読み出しの p95 1 秒以内、30 分で平常へ戻る（[capacity.md](../architecture/capacity.md) の L8） |
| iMIP | 失った変更のメールが外部の受け手に届いていない。切り替え後の外部への次の `REQUEST` の `SEQUENCE` に余白が 1 つ付く |
| リマインダー | 重複は `dr_window` に数えられ、送り漏れ 0 |
| tzdb | 大阪の `tzdata.active_version` が東京と同じ |

## エスカレーション

- 切り替えの判断：IC と Ops の責任者。顧客への告知は PM と法務（データを失った範囲の扱い）。
- RTO を超えそうなら、AWS のサポートと経営に通知する。

## 事後

- 失った範囲（時刻、`change_seq` の数、外部へ出た副作用の数）を記録し、`changes/` の新しい `intent.md` として起票する。
- 手順で足りなかったことを、ここと [infrastructure.md](../architecture/infrastructure.md) の 6 節に反映する。
