# Runbook: 災害復旧（大阪への切り替え）

- Owner: Ops
- 対応するアラート: CRR の遅れ（`ReplicationLatency` が 15 分を超える）、Aurora Global Database の遅延（`AuroraGlobalDBRPOLag` 10 秒が 5 分）、東京のリージョンの障害（[README.md](README.md) の 4 節）。訓練
- 最終確認日: 2026-10-09

手順の設計は [infrastructure.md](../architecture/infrastructure.md) の 6 節と [ADR-0048](../decisions/0048-disaster-recovery-and-content-pending.md)。

## 症状

- 東京の Aurora・S3・ECS のどれかが、リージョンの単位で長く使えない。
- AZ の障害（1 つの AZ）は、この手順を使わない。Aurora の自動のフェイルオーバーと ECS の起動し直しで戻る（RPO 0・RTO 5 分）。

## 影響

- 切り替えまで、同期・API・共有リンク・アップロードが止まる。
- 切り替えで、Global Database の複製の遅れの分の commit（目標 1 分以内）を失いうる。CRR の遅れの分のブロック（目標 15 分以内）が大阪にないことがある。
- `epoch` を上げるので、全端末が木を読み直す（2 時間の窓に散らす）。まだ上げていない変更は失わない。失った commit で確定していた変更は、中身を持つ端末が上げ直す。

## 確認

1. 東京の障害がリージョンの単位か（AWS Health、複数のサービス、合成監視の東京と大阪の差）。
2. 大阪の待機の状態（[infrastructure.md](../architecture/infrastructure.md) の 6.6 節の確認）：Aurora の二次の遅れ、CRR の遅れ（`OperationsPendingReplication`）、大阪の AppConfig とクライアントの最低のバージョンが東京と同じか。
3. 東京が短く戻る見込みがあるか。自動では切り替えない。失う commit と全端末の読み直しの費用が大きいため。

## 対処（切り替え）

切り替えは IC と Ops の責任者が決める。ワークフロー（`dr-failover-workflow`）が次を順に行い、各段の結果を記録する。

1. 東京の入口を止め、`ops.writes_enabled = false`、`ops.uploads_enabled = false`（大阪の AppConfig にも当てる）。
2. Aurora を大阪で昇格する（計画外のフェイルオーバー）。古い一次の書き込みの停止は最善努力なので、東京の `api` のタスクを止めたことを確かめる。
3. `platform_state` の `epoch` を上げ、`dr_failover_at` と `lost_since` を記録する。`lost_since` は `dr_failover_at` の 60 分前で、Aurora の遅れがそれより長ければ、その分だけ前にする。前の切り替えの `lost_since` は消さない（まだ戻っていない端末が使う）。プラットフォームの事象に残す。
4. `dr-content-check` を始める：`dr_failover_at` の前 60 分に置いたブロック（確定したリビジョン、まだ確定していないアップロード、テナントをまたぐバッチの写し）を大阪の `blocks` で確かめる。欠けた一覧のブロックは、アップロードのセッションの行から作り直す。ほかの欠けたものは `content_pending_blocks` に入れ、リビジョンを `content_state = pending` にする（[infrastructure.md](../architecture/infrastructure.md) の 6.4 節）。
5. 大阪のサービスを広げる（`api`・`auth`・`notify`・`link`・`relay`）。Aurora の reader を 3 台に広げ、木の一覧を専用のエンドポイントで読む。
6. 4 の確かめが終わったら（見込みは 2 分以内）、CloudFront のオリジンを大阪へ。先に開くと、早く木を読み直した端末に `pending` の印が届かない。`content` の `/b/*` は大阪の写しから読む。
7. `ops.writes_enabled = true`、`ops.uploads_enabled = true`。合成監視の結果を IC に返す。

### 切り替えの後

- 古い `epoch` のカーソルは 409 `reset`。`reset` の応答の `retry_after` で、端末の読み直しを 2 時間の窓に散らす（[capacity.md](../architecture/capacity.md) の 3.3 節）。全端末の読み直しの完了の目標は 4 時間。
- `pending` のリビジョンのダウンロードは 503 `content_pending`。手元のファイルのハッシュが合う端末が、アップロードのセッションで欠けたブロックを送り、そろえば `ready` に戻る。バッチが写したものは、`batch-runner` が元のテナントから写し直す。`dr-content-check` の残りの数を見る。
- outbox は大阪の `relay` が未送信の行から流し直す。Worker と Webhook は重複を受けても同じ結果になる。
- 検索は、索引が戻るまで止める（`ops.search_enabled`）。OpenSearch のドメインを大阪に作り、`lost_since` より前に始めた最も新しいスナップショットから、**新しい番号の索引に**戻す。目録の `behind_since` から後のジャーナルを読み直す（[search.md](../architecture/search.md) の 7 節）。使えるスナップショットがなければ、空から作り直す。前の番号のまま始めると、`index_checkpoints` が「入れ終えた」と言うので、前からあるファイルが 1 つも入らない。

### 失った範囲

- 失った commit のうち、ファイルの中身とフォルダーの作成は、手元に持つ端末が読み直しの後に上げ直す（[sync-engine.md](../architecture/sync-engine.md) の 7.4 節）。切り替えの後にほかの人が書いたものとは、競合のコピーになることがある。カメラのアップロードも同じ。
- 移動・名前の変更・削除は、前の状態に戻る。利用者がもう一度行う。
- 中身を手元に持つ端末がないもの（Web と API から上げたものなど）は戻らない。メタデータの RPO（1 分）の範囲の損失として数える。

> 2026-12-23 の注記：これまでは「Synced と Remote の差として計画し直し、中身を上げ直す」と書いていた。決定表では、この差は「サーバーの変化」に当たり、上げ直されずに手元が古い中身へ置き換わった。

- 東京が戻らず、どの端末も持たないブロックを指すリビジョンは `lost` にし、前のリビジョンを残して持ち主に知らせる。`lost` の数を SEV1 の報告に入れる（NFR-005 の中身の RPO 15 分を超えたものを数える）。

## 対処（東京へ戻す）

1. 東京のリージョンの回復を確かめ、東京の Aurora を Global Database の二次として作り直し、追いつかせる。
2. 東京の `blocks` へ、大阪で受けたブロックが大阪 → 東京の CRR で写ったことを確かめる。東京に残っていたブロックで `pending` の残りを埋める。
3. 計画作業として、平日の利用の少ない時間に Aurora の switchover（RPO 0）で戻す。番号が保たれるので `epoch` を上げない。
4. CloudFront のオリジンを東京へ戻す。大阪を待機の大きさへ戻す。
5. 東京に残った検索の索引と Valkey の中身は使わない。検索は、戻す前に、大阪のスナップショットから新しい番号の索引を作っておく。Valkey は空にしてから開く。

## 訓練の合格基準

staging で四半期ごと、本番の switchover を年 1 回（E13 の `dr-failover-drill`）。

| 項目 | 合格 |
| --- | --- |
| メタデータ | RPO 1 分以内、RTO 1 時間以内（メタデータの API が使えるまで） |
| 中身 | CRR を止めた間のブロックが、すべて `pending` になる（数が一致する）。合成監視の端末からの送り直しで `ready` に戻る。`lost` が 0（訓練では東京が戻る前提） |
| 端末 | 読み直しの間、commit の p99 が 2 秒を超えない。全端末の読み直しが 4 時間以内。切り替えで commit を失ったファイルが、保存した端末から上がり直し、ほかの端末でも開ける |
| 戻し | switchover で `epoch` が変わらず、カーソルの取り直しが起きない |

## エスカレーション

- 切り替えの判断：IC と Ops の責任者。Dev のテックリードを呼ぶ。
- `lost` が 1 件以上：SEV1。持ち主への知らせの文面は法務と相談する（漏えい等の報告の要否は法務の L4、約束は L9）。

## 事後

- 失った commit の数、`pending` と `lost` の数、読み直しの時間を記録し、`changes/` に起票する。
- DR の後の取り直しを失った commit を見た端末だけに絞る改良（[architecture/README.md](../architecture/README.md) の 6 節の残る未解決事項）の判断の材料にする。
