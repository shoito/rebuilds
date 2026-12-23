# Runbook: 大阪への切り替え（DR）

- Owner: Ops の責任者、IC
- 対応するアラート: Aurora Global Database の遅延（`AuroraGlobalDBRPOLag` 10 秒が 5 分。page）、東京のリージョンの障害、半年ごとの DR の訓練
- 最終確認日: 2026-10-10

構成と順序は [infrastructure.md](../architecture/infrastructure.md) の 7 節（[ADR-0073](../decisions/0073-aurora-layout-osaka-dr-and-ledger-rpo.md)）。目標はリージョンの障害で RPO 1 分・RTO 1 時間（NFR-011）。

## 症状

- 東京のリージョンの複数の部品（Aurora、ECS、ALB）が同時に使えない。AWS の Health Dashboard にリージョンの障害が出ている。
- または、大阪への複製の遅れ（`AuroraGlobalDBRPOLag`）が続き、ledger の commit が `rds.global_db_rpo = 60` で止まっている。

## 影響

- 購入・取引・振込・配送の受け付けが止まる。売上金の反映が遅れる。
- ledger の commit の停止の間、残高での購入の引き当ては 503。カードの購入と取引の遷移は進み、仕訳の事象は core の outbox に溜まる。

## 確認

1. 遅れだけか、リージョンの障害か。遅れだけなら、ledger の commit の待ち（[observability.md](../architecture/observability.md) の 5 節）と、複製の遅れの原因（書き込みの急増、ネットワーク）を見る。切り替えない。
2. 東京の回復の見込み。AWS の発表と、各部品の状態。
3. 大阪の準備：二次のクラスタの遅れ、ECR・AppConfig・Secrets Manager の写し、複数のリージョンの鍵、固定の IP の登録。

## 対処

**遅れだけのとき**

1. ledger の書き込みの急増なら、大型の企画の日の照合の頻度を戻す、Worker の並列を下げる。
2. `rds.global_db_rpo` を外さない（plan のポリシー検査で拒まれる）。止まりが長く利用者に影響するときは、Ops の責任者と財務の判断で値を広げる（変更の記録を残す）。

**切り替え（IC と Ops の責任者が決める。東京の回復の見込みが 1 時間を超えるとき）**

1. 大阪の AppConfig で `ops.purchase_enabled`・`ops.payouts_enabled`・`ops.carrier_enabled.*` を止める。
2. 切り替えの始まりの時刻を `dr_events` に書く。`deadline-runner` は止めたままにする。
3. ledger・core・content の二次を管理されたフェイルオーバーで昇格する（並行）。二次のリージョンのパラメーターのグループは既定のまま（`rds.global_db_rpo` を置かない）。
4. ECS を広げる（`identity`・`app-api`・`transactions` → 他のサービス → Worker）。Valkey を広げる。セッションと `listingVisible()` の写しは core から作り直す。
5. エッジの元を大阪の ALB へ向ける。
6. OpenSearch のドメインを作り、スナップショットから戻す（並行。数時間。待たない）。**使うのは、失った範囲が始まる前に取り終えたもののうち、最新のもの。** それより新しいものには、失った変更の文書が、大きい番号で残っていることがある。戻したら、日次の照合（[search-and-discovery.md](../architecture/search-and-discovery.md) の 8 節）を全件に 1 回かけ、スナップショットの後の変更を書き直す。終わるまで、検索は `ops.search_degraded_mode` で core の読み出しの写しからの「カテゴリの新着」だけを返す。
7. 照合：出品と取引、取引と台帳、直近 10 分の支払いの試行の提供者への照会、配送の照会。続けて、**失った購入と取り消しのお金**を片付ける。core と台帳は別々の時刻まで戻り、提供者は戻らないので、払ったお金と取引が食い違う。購入を開ける前（9 の前）に終え、片付けたものは `dr_events` の照合の結果に残す。
   - **提供者にあって core にない支払い**：失った時刻の範囲（前後 10 分の余裕を足す）に作られた支払いの一覧を提供者から取り、`payment_attempts` にない参照の番号を探す。確定していれば全額を返し（冪等キー `<参照の番号>:orphan_refund`）、まだ払えるなら閉じる。翌日の 3 者の照合（E1）で、支払いと返金の行が打ち消し合うことを確かめる。
   - **台帳にあって core にない取引**：預かりは `refund` の仕訳で払った手段へ、残高の引き当ては `reserve_release` で元の口座へ戻す。提供者への返金は、上の 1 回だけにする。
   - **core にあって台帳にない残高の引き当てと預かり**：取引の行の額で、`reserve` と `hold_balance` を同じ冪等キーで書き直す。
   - **台帳で返金が済んでいるのに、core で終わっていない取引**：T&S の運用者が `moderation_cancel` で `cancelled` にする（先に配送の受け付けを閉じる）。残すと、お金を返した取引の品を売り手が発送する。
   - **運送会社にあって core にない配送の受け付け**：失った時刻の範囲（前後 10 分の余裕を足す）に作られた受け付けの一覧を運送会社から取り、参照の番号（`<transaction_id>:ship:<attempt>`）が `shipments` にないものの行を書き直す。もう引き受けていたら、引き受けの事象として取引へ渡す。一覧を取れない運送会社には、受け付けのない `paid`・`cancel_requested` の取引を、参照の番号で 1 件ずつ照会する。8 で期限の処理を再開する前に終える。
8. 期限をずらす：終わっていない取引の生きている期限を、止まった時間だけ後ろへずらす（1 万件ずつ。[transactions-and-state-machine.md](../architecture/transactions-and-state-machine.md) の 7.3 節）。終わったら `dr_events` に戻した時刻を書き、`deadline-runner` を再開する。
9. 購入と配送の受け付けを開ける。
10. 取引と台帳の照合の不一致が 0 になり、失った時刻の範囲を含む銀行の明細の出金が `payout_batches` と一致してから、振込を開ける。台帳が失った振込は、明細の `payout_ref` で見つけて記帳し直す。明細を待たずに開けると、もう振り込んだ申請をもう一度振り込む。
11. 失った範囲（クラスタごとの時刻の範囲）を記録する。失った 60 秒以内の仕訳は、core の outbox の事象の出し直しと提供者の照会で作り直し、残りは日次の 3 者の照合で仮勘定に入れて財務が確かめる。

**東京へ戻す**：計画作業として Global Database の switchover（RPO 0）で行う。購入を止める時間帯を決め、上の 1〜10 と同じ確かめをする。ただし、東京に残った OpenSearch の索引と Valkey の中身は使わない。失った変更が、大きい番号や、期限のない写しで残っている。索引は空から作り直し（[search-and-discovery.md](../architecture/search-and-discovery.md) の 4.5 節）、Valkey は空にしてから core から作り直す。

## エスカレーション

- 昇格の後に照合の不一致が残る：SEV1。Dev のテックリードと財務。
- 大阪の Fargate の起動が遅く RTO を超えそう：AWS のサポート。起こすサービスの順を守り、購入の経路を先にする。

## 事後

- RPO・RTO の実測、失った範囲、照合の結果を `dr_events` と振り返りに残す。
- 半年ごとの訓練では、staging で同じ手順を回し（7 の片付けも、提供者の試験の環境で試す）、ECS の起動の時間と OpenSearch の戻しの時間を測る（`dr-failover-drill`）。
