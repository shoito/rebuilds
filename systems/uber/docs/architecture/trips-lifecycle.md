# Trips lifecycle: Uber

乗車のステートマシンの正本。状態とイベント、1 つの遷移関数、`assignment_epoch` による割り当ての確定、部分一意索引、取り消しとキャンセル料、Aurora の表で持つタイマー、outbox、通信が切れても乗車を続ける仕組みを決める。

前提となる決定は、乗車の状態は Aurora のステートマシンを正本にし、割り当ては fencing token 付きのトランザクションで 1 つに限ること（[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)）、配車はバッチで最適化しオファーは 1 人ずつ送ること（[ADR-0004](../decisions/0004-batched-dispatch-and-offers.md)）。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md) | 遷移は 1 つの関数だけが行い、ロックの順序は乗車 → ドライバーに固定する。`assignment_epoch` は割り当ての作成と解放で増やす。有効な割り当ては部分一意索引でドライバーごと・乗車ごとに 1 つ。タイマーは `trip_timers` の表で持つ |
| [0022](../decisions/0022-trip-outbox-and-offline-continuation.md) | 状態の変化は同じトランザクションで outbox に書き、少なくとも 1 回配る。ドライバーアプリは操作の記録（journal）と署名付きの乗車の要約を持ち、通信が切れても乗車を続け、つながったら順に再送する |

## 1. 目的と範囲

- 扱う：乗車の状態とイベント、遷移表、割り当ての作成・受諾・解放、配車への差し戻し、取り消しとキャンセル料の判定、無断キャンセル、タイマー、イベントの配信、乗車の区間、運賃の確定の待ち、通信が切れたときの継続、障害後の復元。
- 扱わない：組み合わせの計算（[dispatch-and-matching.md](dispatch-and-matching.md)）、運賃の額（[pricing-and-fares.md](pricing-and-fares.md)）、与信と売上確定（[payments-and-payouts.md](payments-and-payouts.md)）、アプリへの届け方（`notifications-and-realtime-push.md`）、緊急通報（`safety-and-trust.md`）。
- **割り当ての書き込みは、この領域の遷移関数だけが行う**（[AGENTS.md](../../AGENTS.md)）。配車は提案し、索引はコピーを持つだけである。

## 2. 本家の仕様（確認したこと）

- 本家の Fulfillment の基盤は、last-write-wins の可用性優先の構成で分断のときに状態が壊れたため、Spanner の強い一貫性のトランザクションと、階層的なステートマシンへ作り直した（[Uber's Fulfillment Platform: Ground-up Re-architecture](https://www.uber.com/us/en/blog/fulfillment-platform-rearchitecture/)、2021-07、2026-09-27 に確認）。
- 本家は、データセンターの切り替えのとき、ドライバーの端末に送っておいた状態の要約から乗車を戻していた（[How Uber Scales Their Real-time Market Platform](http://highscalability.com/blog/2015/9/14/how-uber-scales-their-real-time-market-platform.html)、2015、2026-09-27 に確認）。
- 本家の日本のヘルプは、ドライバーとのマッチングの前の取り消しは無料で、マッチングの後はキャンセル料がかかることがあると説明している（[Uber の配車をキャンセルする](https://help.uber.com/en/riders/article/uber-%E3%81%AE%E9%85%8D%E8%BB%8A%E3%82%92%E3%82%AD%E3%83%A3%E3%83%B3%E3%82%BB%E3%83%AB%E3%81%99%E3%82%8B?nodeId=56270015-1d1d-4c08-a460-3b94a090de23)、2026-09-27 に確認）。額と時間の条件は、そのページに書かれていない。この設計は本家の値によらず、事業者の規則で持つ（pricing の 4.3 節）。

## 3. 状態とイベント

### 3.1 乗車の状態

乗車の状態と遷移を、受諾までと、受諾後の 2 枚の図にする。図は 3.3 節の遷移表（DT-TRIP-001）の要約で、条件と副作用は表を正とする。

作成から受諾まで：

```mermaid
stateDiagram-v2
    [*] --> payment_pending: create（決済が app）
    [*] --> requested: create（決済が in_vehicle）
    payment_pending --> requested: 与信の成功
    payment_pending --> payment_failed: 与信の失敗・時間切れ
    requested --> offered: propose（配車）
    offered --> requested: 辞退・時間切れ・受信の確認なし
    offered --> accepted: accept
    requested --> no_driver_found: dispatch_deadline
    offered --> no_driver_found: 10 回目のオファーの辞退・時間切れ、dispatch_deadline
```

受諾後。ドライバーの取り消し（`driver_cancel`）は、理由で行き先が分かれる。理由が安全・迷惑行為でなければ、終端にならず `requested` に戻り、期限を新しくして再配車される（行 21・22）。

```mermaid
stateDiagram-v2
    state dc <<choice>>
    [*] --> accepted: offered から accept
    accepted --> arriving: depart
    accepted --> arrived: arrive
    arriving --> arrived: arrive
    accepted --> on_trip: start_trip
    arriving --> on_trip: start_trip
    arrived --> on_trip: start_trip
    arrived --> no_show: mark_no_show
    accepted --> dc: driver_cancel
    arriving --> dc: driver_cancel
    arrived --> dc: driver_cancel
    dc --> cancelled_by_driver: 理由が安全・迷惑行為
    dc --> requested: それ以外（再配車。期限は新しく 3 分）
    on_trip --> on_trip: 区間の分割
    on_trip --> completed: 降車（額が確定）
    on_trip --> awaiting_fare: 降車（額が未定か保留）
    awaiting_fare --> completed: 額の確定
```

図にない遷移：`payment_pending`〜`arrived` からの乗客の取り消し（`rider_cancel`）は `cancelled_by_rider`、終端以外からの `system_cancel` は `cancelled_by_system` になる（行 20・26）。

終端は `completed`、`cancelled_by_rider`、`cancelled_by_driver`、`cancelled_by_system`、`no_driver_found`、`no_show`、`payment_failed`。

- [ADR-0003](../decisions/0003-trip-state-and-single-assignment.md) の状態に、`payment_pending`・`awaiting_fare`・`cancelled_by_system`・`payment_failed` を加えた。
  - `payment_pending`：アプリの決済では、与信が通るまで配車しない（[payments-and-payouts.md](payments-and-payouts.md) の 4 節）。車内で支払う乗車はこの状態を飛ばす。
  - `awaiting_fare`：降車の後、メーターの額が届かないか保留（[pricing-and-fares.md](pricing-and-fares.md) の DT-FARE-004）のとき。**ドライバーはこの状態で割り当てから外れ、次のオファーを受けられる。**
- 乗車の状態とは別に、ドライバー側の割り当ての状態を `driver_assignments.status` に持つ（4 節）。

### 3.2 イベント

| イベント | 出し手 | 中身 |
| --- | --- | --- |
| `create` | 乗客 | `client_request_id`、見積もり、乗車地・降車地、決済の方法、日本版ライドシェアの承諾 |
| `authorization_succeeded` / `authorization_failed` | Payments（outbox） | 与信の ID |
| `propose` | 配車 | `driver_id`、`region_gen` と `assignment_epoch`（索引から読んだ値）、`vehicle_id`、`batch_id`、`trip_version`、迎車の ETA |
| `offer_delivered` | ドライバーアプリ（オファーを受け取った時） | `offer_id`（= `assignment_id`） |
| `accept` / `decline` | ドライバー | `offer_id`（= `assignment_id`）、`assignment_epoch`、辞退の理由（`street_hail` を含む） |
| `depart` | ドライバー（受諾の直後にアプリが自動で送る） | 同上 |
| `arrive` / `start_trip` / `segment_split` / `end_trip` | ドライバー | 同上と、発生時刻、位置（グリッドのセルに丸めない正確な値は乗車の記録にだけ置く）、`end_trip` はメーターの額か事前確定の確認 |
| `fare_confirmed` | Pricing（メーターの額の受け取り・保留の確認後） | 確定の額と `meter_readings` の ID |
| `rider_cancel` | 乗客 | 理由 |
| `driver_cancel` | ドライバー | 理由コード（安全・乗客の迷惑行為・車の故障・流しの客・その他） |
| `meter_hired` | メーターの連携（端末か車載の機器） | メーターが実車になった時刻と位置 |
| `rider_aboard` | 乗客 | 「この車に乗っている」の答え |
| `mark_no_show` | ドライバー | 到着の地点の近くにいること |
| `system_cancel` | 運用・安全担当 | 理由と担当の ID |
| `timer_fired` | タイマーの処理（6 節） | 種類と、タイマーの ID |

### 3.3 遷移表（DT-TRIP-001）

上から評価し、最初に一致した行を使う。表にない（状態、イベント）は拒否し、現在の状態を返す。

| # | 現在の状態 | イベント | 条件 | 次の状態 | 副作用 |
| --- | --- | --- | --- | --- | --- |
| 0 | 何でも | `timer_fired(k)` | 乗車の行をロックした後で見て、タイマーが `pending` でない（取り消されたか、もう処理した） | 変わらない | 何もしない |
| 1 | （なし） | `create` | 同じ `client_request_id` の乗車がある | 変わらない | 既存の乗車を返す |
| 2 | （なし） | `create` | 使っているセッションが生きている、乗客に有効な乗車がない、見積もりが有効、決済が `app` | `payment_pending` | 与信のリクエスト（outbox）、タイマー `authorization`（30 秒） |
| 3 | （なし） | `create` | 同上、決済が `in_vehicle`（タクシーだけ） | `requested` | タイマー `dispatch_deadline`（3 分）、配車のキューへ |
| 4 | `payment_pending` | `authorization_succeeded` | | `requested` | タイマー `dispatch_deadline` |
| 5 | `payment_pending` | `authorization_failed`・`timer_fired(authorization)` | | `payment_failed` | 乗客に通知する、与信の取り消し（時間切れの後で「取れていた」と分かることがある。[payments-and-payouts.md](payments-and-payouts.md) の 5.4 節） |
| 5a | `requested`・`offered` | `timer_fired(dispatch_deadline)`・`timer_fired(offer_expiry)`・`timer_fired(offer_delivery)` | 乗車の世代（`trips.region_gen`）が現在の世代より古い（大阪への切り替え後。8.5 節） | `requested` | 割り当てがあれば `undelivered` で解放（epoch を増やす）。`offer_count` を 0 に戻し、タイマー `dispatch_deadline` を今から 3 分で置き直す |
| 6 | `requested` | `propose` | 4.3 節の検査にすべて通る | `offered` | 割り当て（= オファー。`offer_id` は割り当ての ID）を作る（epoch を増やす）、`offer_count` を 1 増やす、タイマー `offer_delivery`（5 秒）と `offer_expiry`（16.5 秒） |
| 7 | `requested` | `propose` | 検査に通らない | 変わらない | 拒否理由を配車に返す |
| 7a | `offered` | `decline`・`timer_fired(offer_expiry)`・`timer_fired(offer_delivery)` | 行 7c か行 10 の条件に当たり、`offer_count` が 10（探し始めてから 10 回目のオファー） | `no_driver_found` | 割り当てを解放（epoch を増やす）、与信の取り消し（[dispatch-and-matching.md](dispatch-and-matching.md) の 8.1 節） |
| 7b | `offered` | `offer_delivered` | 同じ割り当て | 変わらない | 受信時刻を記録し、タイマー `offer_delivery` を取り消す |
| 7c | `offered` | `timer_fired(offer_delivery)` | 受信の確認がない | `requested` | 割り当てを `undelivered` で解放（epoch を増やす）。ドライバーの罰則にしない |
| 8 | `offered` | `accept` | 使っているセッションが生きている、割り当てが `offered`、epoch が一致、期限の前 | `accepted` | 迎車の約束の時刻を記録 |
| 9 | `offered` | `accept` | それ以外 | 変わらない | 「このオファーは無効」を返す |
| 10 | `offered` | `decline`・`timer_fired(offer_expiry)` | 同じ割り当て | `requested` | 割り当てを `declined`・`expired` で解放（epoch を増やす）。時間切れが 2 回続いたドライバーは、供給側に自動の休憩を求めるイベントを出す（[dispatch-and-matching.md](dispatch-and-matching.md) の 8.3 節） |
| 11 | `requested`・`offered` | `timer_fired(dispatch_deadline)` | | `no_driver_found` | 割り当てがあれば解放、与信の取り消し |
| 12 | `accepted` | `depart` | | `arriving` | |
| 13 | `accepted`・`arriving` | `arrive` | | `arrived` | タイマー `no_show_eligible`（既定 300 秒） |
| 14 | `accepted`・`arriving`・`arrived` | `start_trip` | | `on_trip` | `arrive` がなければ同時に記録する |
| 15 | `on_trip` | `segment_split` | 事前確定の乗車 | `on_trip` | 区間を閉じ、次の区間をメーターで始める（[pricing-and-fares.md](pricing-and-fares.md) の 7 節） |
| 16 | `on_trip` | `end_trip` | 額が確定している（事前確定、連携のメーター、照合に通った入力） | `completed` | 割り当てを完了（epoch を増やす）、売上確定のリクエスト |
| 17 | `on_trip` | `end_trip` | 額が未定か保留 | `awaiting_fare` | 割り当てを完了（epoch を増やす）、タイマー `fare_escalation`（10 分） |
| 18 | `awaiting_fare` | `fare_confirmed` | | `completed` | 売上確定のリクエスト |
| 19 | `awaiting_fare` | `timer_fired(fare_escalation)` | | 変わらない | 運用に通知する（24 時間まで繰り返す） |
| 20 | `payment_pending`〜`arrived` | `rider_cancel` | | `cancelled_by_rider` | 割り当てがあれば解放（`offered` なら `revoked` にし、ドライバーに `OfferRevoked` を配る）、DT-TRIP-002 でキャンセル料の額を決める（請求は 7.1 節の確認後） |
| 21 | `accepted`・`arriving`・`arrived` | `driver_cancel` | 理由が「安全」「乗客の迷惑行為」 | `cancelled_by_driver` | 割り当てを解放、乗客への料金なし、安全担当へ |
| 22 | `accepted`・`arriving`・`arrived` | `driver_cancel` | それ以外 | `requested` | 割り当てを `driver_cancelled` で解放し、優先して再配車。`offer_count` を 0 に戻し、タイマー `dispatch_deadline` を今から 3 分で入れる（流しの客を乗せるための取り消しもこの行。[dispatch-and-matching.md](dispatch-and-matching.md) の 7 節） |
| 22a | `accepted`・`arriving`・`arrived` | `meter_hired` | | 変わらない | 実車になった位置を記録し、ドライバーと乗客に聞く（[dispatch-and-matching.md](dispatch-and-matching.md) の 7 節）。問いがドライバーの端末に届いたら、タイマー `street_hail_check`（60 秒） |
| 22b | `accepted`・`arriving`・`arrived` | `rider_aboard` | | 変わらない | タイマー `street_hail_check` を取り消し、「乗車を開始」を押すようドライバーに通知する |
| 22c | `accepted`・`arriving`・`arrived` | `timer_fired(street_hail_check)` | 実車になった位置が乗車地から 200 m より遠い | `requested` | 行 22 と同じ。理由は `street_hail_unanswered`。運用の指標に数える |
| 22d | `accepted`・`arriving`・`arrived` | `timer_fired(street_hail_check)` | それ以外（近い、位置が分からない） | 変わらない | 運用の指標に数える |
| 24 | `arrived` | `mark_no_show` | `no_show_eligible` が過ぎ、ドライバーが乗車地の 200 m 以内 | `no_show` | 割り当てを解放、DT-TRIP-003 で無断キャンセルの料金 |
| 25 | `arrived` | `mark_no_show` | それ以外 | 変わらない | 理由を返す |
| 26 | 終端以外 | `system_cancel` | | `cancelled_by_system` | 割り当てがあれば解放、料金なし、与信の取り消し |
| 26a | `cancelled_by_rider` | `timer_fired(fee_confirmation)` | | 変わらない | `trip_conflicts` に `fee_unconfirmed` で記録し、運用に通知する（7.1 節） |
| 27 | 何でも | `timer_fired(k)` | 状態が k に関係しない | 変わらない | タイマーを `fired` にするだけ |
| 28 | 終端 | 何でも | | 変わらない | 遅れて届いたドライバーの操作は 8.4 節 |

- 行 23 は欠番（行 22 にまとめた）。
- **依頼と受諾は、使っているセッションが生きていることを、同じトランザクションの中で見る（行 2・3・8）。** アクセストークンは、ログインを止めた後も最長 10 分は通るためである。終わっていれば、依頼は 401 で断り、受諾は行 9 にする（[security.md](security.md) の 4 節）。
- **遅れて適用されるタイマーは、`pending` かどうかだけで見分ける（行 0）。** 乗車のバージョンで見分けると、オファーのたびにバージョンが進むので、`dispatch_deadline` が効かなくなる。状態や割り当ての ID で見分けると、前に探した時の期限が、探し直しを終わらせる。
- `on_trip` の乗車は、乗客の取り消しで終えない。運用が `system_cancel` で終える（事故・トラブル）。
- `completed` は乗車の終わりで、支払いの終わりではない。支払いの状態は Payments が持つ。
- 迎車の間に、ドライバーが動かない・位置が途絶えるときの扱いは、状態を変えずに運用と安全担当に通知する（`safety-and-trust.md`）。
- 到着・無断キャンセル（7.1 節）の位置の判定は、索引の `GetDriverLocation`（[geospatial-index.md](geospatial-index.md) の 6.5 節）で最新の位置を読んで行う。位置の Valkey のキャッシュは持たない（geospatial-index の 5.4 節）。
- 行 22 のとおり、流しの客を乗せるためのドライバーの取り消しを含め、理由が安全・迷惑行為でない取り消しは再配車に戻り、終端にならない。受諾から何分たっていても同じで、探す時間（3 分）と回数（10 回）は、その時から数え直す。

## 4. 割り当てと `assignment_epoch`（[ADR-0021](../decisions/0021-trip-transition-function-and-assignment-fencing.md)）

### 4.1 表

```sql
driver_dispatch_state (driver_id uuid PRIMARY KEY,
                       region_gen bigint NOT NULL,                   -- 最後に epoch を増やした時の世代（ADR-0039）
                       assignment_epoch bigint NOT NULL DEFAULT 0,  -- 単調に増える
                       active_assignment_id uuid,                    -- 有効な割り当て（なければ NULL）
                       updated_at)

driver_assignments (id uuid PRIMARY KEY,           -- = offer_id。オファーの記録を兼ねる（旧案の trip_offers）
                    trip_id uuid NOT NULL, driver_id uuid NOT NULL,
                    vehicle_id uuid NOT NULL, operator_id uuid NOT NULL, driver_session_id uuid NOT NULL,
                    service_kind,                  -- 'taxi' | 'rideshare'
                    region_gen bigint NOT NULL,    -- 作成時の世代
                    assignment_epoch bigint NOT NULL,   -- 作成時の epoch（作成で増やした後の値）
                    status,                        -- 'offered' | 'accepted' | 'arriving' | 'arrived' | 'on_trip'
                                                   -- | 'declined' | 'expired' | 'undelivered' | 'revoked' | 'released'
                                                   -- | 'driver_cancelled' | 'completed' | 'no_show'
                    decision_id,                   -- 配車の判断の ID（<zone>/<batch_id>）
                    pickup_eta_s, eta_source,      -- 提案時の迎車の ETA とその出どころ
                    offer_expires_at,              -- 作成 + 16.5 秒
                    delivered_at,                  -- OfferDelivered を Trips が記録した時刻
                    delivery_channel,              -- 'stream' | 'push' | 'api'（OfferDelivered が届いた経路）
                    shown_elapsed_ms,              -- 端末で受信から表示までの時間（OfferDelivered の値）
                    decline_reason,                -- 'driver' | 'street_hail' | ...
                    pickup_eta_s_at_accept, promised_arrival_at,
                    created_at, accepted_at, ended_at, end_reason)

CREATE UNIQUE INDEX one_active_assignment_per_driver ON driver_assignments (driver_id)
  WHERE status IN ('offered','accepted','arriving','arrived','on_trip');
CREATE UNIQUE INDEX one_active_assignment_per_trip ON driver_assignments (trip_id)
  WHERE status IN ('offered','accepted','arriving','arrived','on_trip');
```

- `driver_assignments` はオファーの記録を兼ね、`offer_id` はこの表の `id` である。dispatch-and-matching が `trip_offers` として提案した表は作らず、その列（`decision_id`、`pickup_eta_s`、`eta_source`、`delivered_at`、結果、`decline_reason`）と、オファーの配信の列（`delivery_channel`、`shown_elapsed_ms`）をこの表に持つ。オファーの結果（受諾・辞退・時間切れ・取り下げ・届かない）は `status` で表す。試したドライバーの一覧も、この表の終わった行から求める（統合の決定。[data-model.md](data-model.md) の 10 節）。
- 2 つの部分一意索引が最後の砦である（NFR-005）。遷移関数に不具合があっても、2 つ目の有効な割り当てのコミットは失敗する。
- `driver_dispatch_state` は Trips が持つ。ドライバーの本体（`drivers`）は供給の領域が持つ（[supply-and-operators.md](supply-and-operators.md)）。行がなければ、提案のトランザクションで `INSERT ... ON CONFLICT DO NOTHING` で作る（epoch 0）。

### 4.2 epoch の増やし方

| 操作 | epoch | 理由 |
| --- | --- | --- |
| 割り当ての作成（`propose` の成功） | +1 | 提案に使った索引のコピーが古ければ、ここで拒否できる |
| 受諾・出発・到着・乗車の開始 | 変えない | 同じ割り当ての中の進捗。順序は `trip_version` で決まる |
| 解放（辞退・時間切れ・取り消し・無断キャンセル・完了） | +1 | 解放前の epoch を持つ古い受諾や古い提案を拒否する |

- 索引は、ドライバーごとの `(region_gen, assignment_epoch, trip_version)` の辞書順で新しいイベントだけを適用する（[geospatial-index.md](geospatial-index.md) の 4.2 節）。上の増やし方で、この順序が割り当ての実際の順序と一致する。
- ドライバーアプリの操作は、すべて `(trip_id, assignment_id, region_gen, assignment_epoch)` を付ける。割り当ての `(region_gen, assignment_epoch)` と一致しなければ拒否する。

**世代（`region_gen`）**（[ADR-0039](../decisions/0039-city-cells-and-osaka-warm-standby.md)）：

- `region_gen` は、大阪への切り替え（と切り戻し）のたびに 1 上がる AppConfig の値である。Trips は、epoch を増やすトランザクションで現在の `region_gen` を `driver_dispatch_state` と `driver_assignments` に書く。乗車の行（`trips.region_gen`）には、遷移のたびに現在の値を書く。
- epoch の比較と一致の検査は、つねに `(region_gen, assignment_epoch)` の辞書順で行う。切り替えで複製されなかった epoch の増分と同じ値が新しいリージョンで再び使われても、世代が違うので古い操作・古い提案と取り違えない。乗車のバージョンも同じ理由で、`(region_gen, trip_version)` の辞書順で新しさを比べる（8.1 節）。
- 切り替え後、`driver_dispatch_state.region_gen` が現在の世代より小さい行は、最初の epoch の操作（作成・解放・復元）のときに現在の世代で書き直す。epoch の値はそのまま続けて増やす（0 に戻さない）。比較は `(region_gen, assignment_epoch)` の辞書順なので、戻しても戻さなくても正しさは同じである。戻さないのは、ログ・監査・再生で同じドライバーの epoch の値が世代をまたいで重複せず、読み違えを減らせるため（2026-09-28 に確定）。
- 復元した割り当て（8.5 節）は、現在の世代で epoch を 1 増やして関連付け直し、新しい `(region_gen, assignment_epoch)` をドライバーアプリに返す。アプリは以後その組を付けて送る。

### 4.3 提案の検査（`propose`）

1 つのトランザクションで、次をこの順に行う。

1. 乗車の行を `FOR UPDATE` で取る。状態が `requested` で、乗車の世代が現在の世代と同じで（古い世代の乗車は 8.5 節）、提案の `trip_version` が現在のバージョンと一致すること。
2. ドライバーの `driver_dispatch_state` を `FOR UPDATE` で取る。`(region_gen, assignment_epoch)` が提案の値と一致し、`active_assignment_id` が NULL であること。
3. ドライバーが、この乗車で辞退・時間切れ・取り下げになっておらず、受諾後に取り消してもいないこと（`driver_assignments` の終わった行から求める）。
4. 供給の条件（同じ Aurora の表を読む）：
   - ドライバーのセッションがオンラインで、`driver_session_id` が提案と一致する。
   - ドライバーと車両が有効（書類の期限内、停止されていない）。
   - 事業者が、乗車の価格グループ（[pricing-and-fares.md](pricing-and-fares.md) の 5.3 節）に入っている。
   - 乗車地か降車地が、事業者の営業区域内にある。降車地のない依頼は乗車地が中にある（乗車の作成時に [maps-and-geodata.md](maps-and-geodata.md) の 9.3 節で求めた営業区域の ID で判定する）。
   - `service_kind = rideshare` なら、乗客が日本版ライドシェアを承諾し、運賃が事前確定で、決済が `app` で、降車地が決まっていて、オファーの時刻と迎車の到着の見込みがともに事業者の運行枠内にある（[supply-and-operators.md](supply-and-operators.md) の 6 節、[dispatch-and-matching.md](dispatch-and-matching.md) の 5 節の E1・E5）。
5. 割り当てを `offered` で作り、epoch を 1 増やし、`active_assignment_id` を入れ、乗車を `offered` にし、タイマーを入れ、outbox に書く。

- 配車側も同じ条件で候補を絞る（[dispatch-and-matching.md](dispatch-and-matching.md) の 5 節）。**Trips は提案時に、供給・営業区域・運行枠の条件を確認し直す**（2026-09-27 の決定。[design-log.md](design-log.md) の「2026-09-27：既定案」）。ここでの検査は、索引のコピーの古さに対する最後の確認である。条件の判定は、配車（Go）と Trips（TypeScript）で同じバージョンのデータを読み、共通の決定表のテストのベクター（dispatch の 12.2 節の DT-DISP-001。`vectors/eligibility/`）を両方の CI で通して、2 つの実装の食い違いを防ぐ。条件の正本は配車の関数とし（[ADR-0014](../decisions/0014-dispatch-eligibility-and-street-hails.md)）、Trips の再確認は防御である。
- 検査に落ちた提案は、`ProposeOfferResponse.rejected`（`EPOCH_MISMATCH`、`TRIP_STATE_CHANGED`、`DRIVER_NOT_AVAILABLE`、`NOT_ELIGIBLE`、`CONSTRAINT_VIOLATION`）で配車に返す。供給・営業区域・運行枠の条件に落ちたときが `NOT_ELIGIBLE` である。配車はそのドライバーを次のバッチから除くか、索引の更新を待つ。

### 4.4 ロックの順序

- どの遷移も、**乗車の行 → ドライバーの `driver_dispatch_state` の行** の順でロックする。デッドロックを避けるため、逆の順は使わない。
- 受諾のリクエストはドライバーから来るが、先に割り当てから `trip_id` を読み（ロックなし）、乗車の行からロックする。
- `trip_timers` の行は、乗車の行をロックしてから読み書きする。タイマーを先にロックすると、ドライバーの応答と順序が逆になる。
- 1 つのトランザクションで 2 つの乗車の行をロックしない。

### 4.5 一意性の検査（本番）

- 1 分ごとに、有効な割り当てがドライバーごと・乗車ごとに 2 つ以上ないかを問い合わせる。部分一意索引があるので 0 件のはずで、1 件でも SEV1 とする（[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md)）。
- `driver_dispatch_state.active_assignment_id` と、有効な割り当ての行の食い違いも同じ検査で探す。食い違いは SEV2 とし、割り当ての行を正として直す手順を runbook に書く。

## 5. 遷移関数

### 5.1 形

```ts
// 純粋な部分：DB を触らない。時刻は引数。
function decide(trip: TripSnapshot, driverState: DriverDispatchSnapshot | null,
                event: TripEvent, ctx: { now: Instant; rules: CancelRules; eligibility: Eligibility })
  : { next: TripState; assignmentOps: AssignmentOp[]; timers: TimerOp[];
      outbox: OutboxEvent[]; reply: Reply } | { reject: RejectReason; reply: Reply };

// 書き込みの部分：1 つのトランザクション。
async function apply(cmd: TripCommand): Promise<Reply> {
  // 1. trip_commands で command_id を確認し、あれば前の結果を返す
  // 2. 乗車 → ドライバーの順にロック
  // 3. decide を呼ぶ
  // 4. 乗車の行を version の一致を条件に更新、割り当て・タイマー・trip_events・outbox・trip_commands を書く
  // 5. コミット
}
```

- 状態を変える書き込みは、この `apply` だけが行う。他のコードから `trips.state` や `driver_assignments.status` を更新するのは、lint とレビューで禁止し、DB のロールの権限でも止める（Trips のサービスのロールだけが更新できる）。
- `decide` の表は 3.3 節で、表駆動テストが `spec.md` の表を直接読む。モバイルの 2 つのアプリも、同じ表から作ったテストのベクターで状態の解釈を確認する（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- 時刻は DB の `clock_timestamp()` を 1 回読んで `ctx.now` に渡す。タスクごとの時計のずれで期限の判定が変わらないようにする。

### 5.2 冪等

```sql
trip_commands (trip_id uuid, command_id uuid, command_type, result jsonb, created_at,
               PRIMARY KEY (trip_id, command_id))
```

- アプリとサービスのリクエストは、すべて `command_id`（送り手が作る UUID）を持つ。同じ `command_id` の 2 回目は、前の結果を返す。
- 乗車の作成は、`(rider_id, client_request_id)` の一意制約で冪等にする。
- 保持は 30 日。

### 5.3 乗客ごとの有効な乗車

```sql
CREATE UNIQUE INDEX one_active_trip_per_rider ON trips (rider_id)
  WHERE state IN ('payment_pending','requested','offered','accepted','arriving','arrived','on_trip');
```

- 乗客は、同時に 1 つの乗車だけを依頼できる。`awaiting_fare` は含めない（降りた後に次を呼べる）。

## 6. タイマー

```sql
trip_timers (id bigserial PRIMARY KEY,
             trip_id uuid NOT NULL,
             kind,               -- 'authorization' | 'dispatch_deadline' | 'offer_delivery' | 'offer_expiry'
                                 -- | 'no_show_eligible' | 'fare_escalation' | 'fee_confirmation'
                                 -- | 'street_hail_check'
             due_at timestamptz NOT NULL,
             set_at_version bigint NOT NULL, -- 調査のための記録。判定には使わない
             status,             -- 'pending' | 'fired' | 'cancelled'
             fired_at)
CREATE INDEX trip_timers_due ON trip_timers (due_at) WHERE status = 'pending';
```

| 種類 | 期限（既定） | 設定 | 取り消すとき | 時間切れの遷移 |
| --- | --- | --- | --- | --- |
| `authorization` | 作成から 30 秒 | `payment_pending` | `payment_pending` を出たとき | `payment_failed` |
| `dispatch_deadline` | 与信の成功から 3 分。車内払い（与信なし）は作成から 3 分（[ADR-0004](../decisions/0004-batched-dispatch-and-offers.md)）。ドライバーの取り消しで配車に戻ったときは、その時から 3 分（行 22） | 探し始めるとき（行 3・4・5a・22） | 受諾か終端のとき。**`requested` と `offered` を行き来する間は、取り消しも置き直しもしない** | `no_driver_found` |
| `offer_delivery` | オファーから 5 秒 | `offered` | 受信の確認があったときと、そのオファーが終わったとき | 受信の確認がなければ `requested`（`undelivered`） |
| `offer_expiry` | オファーから 16.5 秒（アプリの表示は 15 秒、配信と送信の遅れの猶予 1.5 秒。[dispatch-and-matching.md](dispatch-and-matching.md) の 8.2 節） | `offered` | そのオファーが終わったとき（受諾を含む） | `requested`（割り当ての解放） |
| `no_show_eligible` | 到着から 300 秒（事業者の規則） | `arrived` | `arrived` を出たとき | 状態は変えない。ドライバーアプリの「無断キャンセル」を押せるようにするイベントを配る |
| `fare_escalation` | `awaiting_fare` から 10 分、以後 1 時間ごと | `awaiting_fare` | `awaiting_fare` を出たとき | 状態は変えない。運用に通知する |
| `fee_confirmation` | 乗客の取り消しから 1 時間（設計値） | `cancelled_by_rider` で、キャンセル料がかかるとき | `CANCEL_SEEN` が届いたときと、運用に回ったとき（8.4 節） | 状態は変えない。運用に通知する |
| `street_hail_check` | 問いがドライバーの端末に届いてから 60 秒 | 行 22a | 迎車を出たとき（乗車の開始、取り消し）と、乗客が「乗っている」と答えたとき（行 22b） | 行 22c・22d |

- タイマーは、状態遷移と同じトランザクションで入れ、表の「取り消すとき」に、同じトランザクションで `cancelled` にする。`requested`・`offered` の乗車には、`pending` の `dispatch_deadline` がいつもちょうど 1 つある（PROP-TRIP-008）。
- 処理のタスク（Trips のサービスの中、2 つ以上）は 200 ms ごとに、期限の来た `pending` の行を `ORDER BY due_at LIMIT 200` で読み（ロックは取らない）、1 行ずつ `apply(timer_fired)` を呼ぶ。読んでから適用するまでに、ドライバーが答えることがある。そこで `apply` は、乗車の行をロックした後で、タイマーがまだ `pending` かを見る（3.3 節の行 0）。2 つのタスクが同じ行を読んでも、後のほうは何もしない。
- 大阪への切り替え後、世代の古い乗車のタイマーは、8.5 節の待ちが終わるまで読む対象から外す（読んで飛ばすだけでは、200 行の上限が古い行で埋まる）。待ちが終わったら、`dispatch_deadline` だけは `due_at` を待たずに読み、行 5a を適用する。
- 遅れの予算：期限から遷移のコミットまで p99 1 秒。監視は「最古の `pending` の期限切れの行の経過時間」。5 秒を超えたら SEV2。
- `fired`・`cancelled` の行は 7 日で消す。
- オファーの時間切れの判定は、タイマーを待たずに `accept` の検査でも行う（`offer_expires_at` を過ぎた受諾は拒否）。タイマーの遅れで古い受諾が通らないようにする。

## 7. 取り消しとキャンセル料

### 7.1 乗客の取り消し（DT-TRIP-002）

規則の値は、乗車の価格グループの `cancellation_fee_rules`（[pricing-and-fares.md](pricing-and-fares.md) の 4.3 節）から取る。

| # | 状態 | 受諾からの経過 | ドライバーが遅れている（今 > 約束の到着 + 閾値） | 結果 |
| --- | --- | --- | --- | --- |
| 1 | `payment_pending`・`requested`・`offered` | - | - | 無料。与信を取り消す |
| 2 | `accepted`・`arriving` | ≦ 猶予（120 秒） | - | 無料 |
| 3 | `accepted`・`arriving` | > 猶予 | はい | 無料 |
| 4 | `accepted`・`arriving` | > 猶予 | いいえ | キャンセル料 |
| 5 | `arrived` | - | - | キャンセル料 |

**無断キャンセル（DT-TRIP-003）**

| # | 到着からの経過 | ドライバーが乗車地の 200 m 以内 | 結果 |
| --- | --- | --- | --- |
| 1 | < 待ち（300 秒） | - | 拒否 |
| 2 | ≧ 待ち | いいえ | 拒否（乗車地へ戻るよう返す） |
| 3 | ≧ 待ち | はい | `no_show`。無断キャンセルの料金 |

- 「約束の到着」は、受諾の時点で乗客に示した迎車の ETA（[eta-and-routing.md](eta-and-routing.md) の 4.2 節の `pickup_at_accept`）から求めた `promised_arrival_at`。
- 200 m の判定は、Trips が索引の `GetDriverLocation(driver_id, trip_id)`（[geospatial-index.md](geospatial-index.md) の 6.5 節）で最新の位置を読んで行う。位置が 15 秒より古いときは、ドライバーアプリが送った位置で判定し、その旨を記録する。
- **キャンセル料は、ドライバーアプリの記録がそろってから請求する。** 通信が切れていたドライバーが、乗客より先に取り消していたり、もう乗客を乗せていたりすることがあるため。
  1. 乗客が取り消した時に、上の表で額を求め、`trips.cancellation_fee_yen` に書く。0 円なら、これで決まる。料金がかかるなら、まだ請求せず、乗客には「確認中」と出す。
  2. ドライバーアプリは、取り消しを知ると `CANCEL_SEEN` を journal の最後に書く。journal は 1 件ずつ順に送る（8.3 節）ので、これが届けば、その前の操作はすべて届いている。
  3. Trips は、`CANCEL_SEEN` を受けた時に額を確定し、`cancellation_fee_finalized_at` を入れ、`trip.cancellation_fee_finalized` を outbox に書く。その前に届いた操作によっては、額は 0 円になるか、運用が決める（8.4 節の行 3・3a）。
  4. 1 時間たっても届かなければ、請求せずに運用へ回す（3.3 節の行 26a）。運用が決めた額も、同じイベントで Payments に伝える。
- 請求は Payments が行う（[payments-and-payouts.md](payments-and-payouts.md) の 5.4 節）。無断キャンセルの操作は、つながっているときに journal の後で送るので、この確認は不要である。料金の受け手が事業者かドライバーか、料金の法的な名目（運送約款の料金か）は、法務の確認待ち（L2・L8）。
- 取り消しの多い乗客への警告や利用の停止は、`safety-and-trust.md` と `support-and-operations-tools.md` で扱う。

### 7.2 ドライバーの取り消し

- 乗客に料金はかからない。乗車は再配車に戻る（3.3 節の行 22）。乗客の取り消しと入れ違ったときも、ドライバーが先なら料金はかからない（8.4 節の行 3a）。
- 取り消しの回数は、ドライバーと事業者ごとに記録し、事業者の管理画面に出す。この基盤からドライバーへの罰則は付けない。ドライバーの管理は事業者の責任で、労働の位置づけ（L5）にも関わるため。

## 8. outbox と、通信が切れたときの継続（[ADR-0022](../decisions/0022-trip-outbox-and-offline-continuation.md)）

### 8.1 outbox

```sql
outbox_events (id bigserial PRIMARY KEY,
               aggregate_type,       -- 'trip' | 'driver_assignment'
               aggregate_id uuid,
               event_type,           -- 'trip.state_changed' | 'driver.assignment_changed' | 'trip.fare_finalized'
                                     -- | 'trip.cancellation_fee_finalized' | ...
               payload bytea,        -- Protocol Buffers
               created_at, published_at)
```

- 状態の変化は、同じトランザクションで outbox に書く。Slack の題材の [ADR-0002](../../../slack/docs/decisions/0002-db-as-source-of-truth-with-outbox.md) と同じ考え方。
- 中継のタスク（2 つ以上）は、未配信の行を `ORDER BY id FOR UPDATE SKIP LOCKED` で取り、SNS の標準のトピック `trips-events` に書き、`published_at` を入れる。コミットの通知（`LISTEN/NOTIFY`）で起き、通知がなくても 50 ms ごとに見る。
- SNS から、購読する側ごとの SQS に配る：索引（[geospatial-index.md](geospatial-index.md)）、配車、Payments、リアルタイムの配信、運賃の水準の集計、分析。
- **届け方は少なくとも 1 回で、順序は保証しない。** 購読する側は、バージョンで古いイベントを捨てる。
  - `trip.state_changed`：`(trip_id, region_gen, trip_version)`。大阪への切り替えで直近の遷移を失うと、同じ `trip_version` がもう一度、違う中身で使われる。世代を先に比べないと、アプリは新しい状態を古いとみなして捨てる
  - `driver.assignment_changed`：`(driver_id, region_gen, assignment_epoch, trip_version)` と、索引が使う `TripAssignState`（`NONE`・`OFFERED`・`ACCEPTED`・`ARRIVING`・`ARRIVED`・`ON_TRIP`）
- 配信済みの行は 3 日で消す。未配信の最古の行の経過時間を監視する（2 秒を超えたら警告。NFR-008 の予算を食うため）。

### 8.2 乗車の要約

- 乗車に関わるすべての応答と、リアルタイムの配信イベントに、署名付きの乗車の要約（`TripSnapshot`）を付ける。中身は `trip_id`、乗車の世代（`trip_region_gen`）と `trip_version`、状態、`assignment_id`・`region_gen`・`assignment_epoch`、乗客と事業者とドライバーの ID、`service_request`・`product_code`・`party_size`・`fare_type`・`payment_mode`、価格グループ、見積もりの総額（事前確定なら）、乗車地・降車地（`street` に丸めた値）、発行の時刻。
- 署名は Ed25519。鍵は KMS で作り、Trips のサービスだけが署名できる。鍵の交代は `security.md` で扱う。
- アプリは最新の要約を端末に残す。障害後の復元（8.5 節）に使う。

### 8.3 ドライバーアプリの記録（journal）

通信が切れても、乗客を乗せて運び、降ろす操作はその場で進める。操作は端末の記録に残し、つながったら順に送る。

```proto
message TripCommand {
  string command_id = 1;            // UUID
  string trip_id = 2;
  string assignment_id = 3;
  uint64 assignment_epoch = 4;
  uint64 region_gen = 13;           // 割り当ての世代（ADR-0039）
  CommandType type = 5;             // ARRIVE / START_TRIP / SEGMENT_SPLIT / END_TRIP / DRIVER_CANCEL / MARK_NO_SHOW / CANCEL_SEEN ...
  uint32 journal_seq = 6;           // 乗車中で単調に増える
  string driver_session_id = 7;
  uint64 occurred_elapsed_ms = 8;   // セッションの単調時計（location-ingestion の 4.3 節）
  sint32 lat_e7 = 9; sint32 lng_e7 = 10;
  MeterReading meter = 11;          // END_TRIP・SEGMENT_SPLIT のとき
  uint32 passenger_count = 12;      // END_TRIP のとき。日本版ライドシェアの輸送人員の報告に使う（supply-and-operators の 6.6 節）
}
```

| 操作 | 通信が切れていてもできるか | 理由 |
| --- | --- | --- |
| 受諾 | いいえ | 割り当ての確定はサーバーでしか決まらない |
| 到着・乗車の開始・区間の分割・降車 | はい | 目の前の乗客を待たせない。運賃は事前確定の額かメーターの額で、端末が知っている |
| 無断キャンセル | いいえ | 待ちの時間と位置をサーバーで確認し、料金が生じるため |
| ドライバーの取り消し | 記録はできるが、つながるまで確定しない | 再配車はサーバーが行う |
| 乗客の取り消しを知った印（`CANCEL_SEEN`） | アプリが自動で書く | これより前の操作がすべて届いたことを、サーバーが知るため（7.1 節） |

- サーバーは、発生時刻を `anchor_server_time + (occurred_elapsed_ms − anchor_elapsed_ms)` で求める（出庫時の基準点。[location-ingestion.md](location-ingestion.md) の 4.3 節と、[supply-and-operators.md](supply-and-operators.md) の `driver_sessions`）。受信時刻より 2 秒以上未来、または前の遷移より前なら、発生時刻を受信時刻に置き換え、その旨を記録する。
- 乗車の記録（`trip_events`）には、発生時刻と記録の時刻の両方を残す。運賃の時間帯の判定（深夜）と、事業者の日報には発生時刻を使う。
- 再送は `journal_seq` の順に 1 件ずつ行い、前の応答を受けてから次を送る。同じ `command_id` は冪等（5.2 節）。

### 8.4 遅れて届いた操作と、現在の状態の食い違い（DT-TRIP-004）

| # | 現在の状態 | 届いた操作 | 結果 |
| --- | --- | --- | --- |
| 1 | 操作前の状態（例：`arrived` に `START_TRIP`） | - | 通常どおり適用し、発生時刻で記録 |
| 2 | すでに先の状態（例：`on_trip` に `ARRIVE`） | - | 何もしない（成功として返す） |
| 3 | `cancelled_by_rider`・`cancelled_by_system` | `START_TRIP`・`END_TRIP` | 状態は変えない。`trip_conflicts` に記録し、運用の確認に回す。キャンセル料は運用が決める（自動では請求しない） |
| 3a | `cancelled_by_rider` | `DRIVER_CANCEL` | 状態は変えない。発生時刻（8.3 節の置き換えの前の値）が乗客の取り消しより前なら、キャンセル料を 0 円にする。後なら変えない |
| 3b | `cancelled_by_rider` | `CANCEL_SEEN` | 状態は変えない。先に運用へ回っていなければ、キャンセル料を確定する（7.1 節） |
| 4 | `no_driver_found` | `START_TRIP`・`END_TRIP` | 3 と同じ |
| 5 | `completed` | `END_TRIP`（同じ額） | 何もしない |
| 6 | `completed` | `END_TRIP`（違う額） | `trip_conflicts` に記録し、運用の確認に回す |
| 7 | 割り当てが解放済み（epoch が違う） | 何でも | 3 と同じ |

- 終端の状態を、遅れて届いた操作で戻さない。戻すかどうかは人が決め、訂正は運賃の訂正と返金の手順（[payments-and-payouts.md](payments-and-payouts.md) の 6 節）で行う。
- 迎車の間と乗車の間に、サーバー側のタイマーでドライバーの操作に当たる遷移（到着・乗車の開始・降車・無断キャンセル）を自動では起こさない。通信が切れたドライバーの乗車を、サーバーの推測で終えないためである。

### 8.5 障害後の復元

- リージョン障害で大阪へ切り替えると、直近（RPO 1 分以内、NFR-007）のコミットが失われうる。切り替えには最大 30 分かかるので、大阪の DB に残ったオファーと配車の期限は、どれも過ぎている。その間も、ドライバーは乗客へ向かい、乗客を運んでいる。
- **待ち**：大阪の DB では配車の途中に見える乗車に、もう受諾したドライバーがいるかもしれない。そこで、入口を大阪へ向けてから 3 分（終わりの時刻は AppConfig の `restore_until`。空の間は待ち続ける）は、ドライバーの端末がつながり直すのを待つ。3 分は、DNS の TTL 60 秒と再接続の待ち（最大 30 秒）に余裕を加えた仮の値で、**未検証**である。E12 の `dr-drill` で、受諾済みのドライバーの端末がつながり直すまでの時間を測り、99% が戻る長さに変える（2026-12-26 に決定。[disaster-recovery.md](../runbooks/disaster-recovery.md) の B・E）。
  - 待ちの間は、世代の古い乗車への提案を受けず（4.3 節の 1。配車も、現在の世代の `requested` だけを読む）、そのタイマーも動かさない（6 節）。新しい依頼は、待ちが終わってから受け付ける。乗客の取り消しは受け付ける。
  - 待ちが終わっても `requested`・`offered` のままの乗車は、過ぎた期限で終わらせず、配車を最初からやり直す（3.3 節の行 5a）。
  - 失ったコミットのない切り替え（switchover）と戻しでは、待ちを 0 にする。
- **復元**：ドライバーアプリは、つながった先のサーバーに最新の `TripSnapshot` と、要約より後の journal を送る。サーバーは要約の署名を検証し、次の表（DT-TRIP-005）の最初に一致した行を使う。待ちの後に戻った端末にも、同じ表を使う。

| # | 大阪の DB の乗車 | 結果 |
| --- | --- | --- |
| 1 | 要約と同じ世代で、`trip_version` が要約と同じか大きい | 失った遷移はない。journal を 8.3・8.4 節のとおりに適用する |
| 2 | 行がなく、乗客に別の有効な乗車もない | 乗車と割り当てを、`restored` の印を付けて作り直し、journal を適用する。与信は Payments が PSP に照会して関連付け直す（[payments-and-payouts.md](payments-and-payouts.md) の 9 節） |
| 3 | 終端でなく、別のドライバーの割り当てもない | 要約にあって DB にない遷移を、`restored` の印を付けて記録し、journal を適用する |
| 4 | それ以外（終わっている、別のドライバーに渡っている、行がなく乗客が依頼し直している） | 状態は変えない。`trip_conflicts` に `restore_conflict` で記録し、「この乗車は終わった」と返す。アプリは、乗客を乗せる前なら迎車をやめて空車に戻る。乗せた後（journal か要約に `START_TRIP` がある）なら運び続け、もう 1 台の車をどうするかと運賃は、運用が決める |

- 行 2・3 では、割り当てを現在の `region_gen` で epoch を 1 増やして関連付け直し（4.2 節）、新しい `(region_gen, assignment_epoch)` を応答で返す。要約の古い世代の epoch を持つ操作は、以後すべて拒否される。
- 関連付け直すドライバーに、現在の世代で別の有効な割り当てがあれば（切り替え後に新しいオファーを受けた）、部分一意索引で関連付け直しが失敗する。行 4 と同じに扱う（二重割り当てを作らない）。
- 復元した乗車と `restore_conflict` は、すべて運用の確認一覧に出す。
- 乗客アプリも要約を持つが、復元には使わない（乗客は乗車を進める操作をしないため）。乗客アプリは、つながったら現在の状態を読み直す。

## 9. 障害のときの振る舞い

| 障害 | 振る舞い |
| --- | --- |
| Aurora の writer のフェイルオーバー（AZ の障害） | 数十秒、遷移が失敗する。アプリは同じ `command_id` で再送する。タイマーの期限が過ぎたものは、復旧後に順に処理する。オファーの時間切れは `accept` の検査でも止まる |
| 中継のタスクが止まる | outbox にたまる。状態は失われない。アプリはポーリング（`GET /trips/{id}`）で現在の状態を読める |
| SQS の購読する側が遅れる | バージョンで古いイベントを捨てるので、追いついた後の結果は同じ |
| タイマーの処理が止まる | 監視で SEV2。オファーは `accept` の検査で守られるが、再配車が遅れる |
| 配車が止まる | `requested` の乗車は `dispatch_deadline` で `no_driver_found` になり、与信を取り消す |
| Payments が遅い | `payment_pending` が 30 秒で `payment_failed` になる。乗客アプリは再試行を促す（同じ見積もりで、新しい `client_request_id`）。後から与信が取れていたと分かれば、Payments が取り消す |

## 10. セキュリティ

- 乗客・ドライバー・事業者・運用は、それぞれの ID と役割でだけ操作できる。ドライバーの操作は、トークンの `driver_id` と割り当ての `driver_id` の一致を確認する。事業者の管理画面は、自分の事業者の乗車だけを読める（RLS）。
- 乗車地・降車地の正確な位置は、乗車の相手と、その乗車の間だけに表示する（[AGENTS.md](../../AGENTS.md)）。`TripSnapshot` には丸めた値だけを入れる。ログ・トレースには乗車の ID と セルに丸めた値だけを書く。
- `system_cancel` と、復元・食い違いの確認の操作は、理由の入力と監査ログを必須にする。
- `auth` からの「この人のこの端末は、続いている乗車を持つか」に、乗車の ID か「ない」で答える（内部だけ）。writer で読み、読めなければエラーを返す。「ない」とは答えない（security の 4 節）。
- `TripSnapshot` の署名鍵は KMS の外に出さない。復元の経路は、署名の検証に失敗した要約を受けない。

## 11. テスト

### 11.1 決定表

- DT-TRIP-001（遷移表）、DT-TRIP-002（乗客の取り消し）、DT-TRIP-003（無断キャンセル）、DT-TRIP-004（遅れて届いた操作）、DT-TRIP-005（切り替え後の復元）を、`spec.md` から読む表駆動テストにする。
- 否定の表：3.3 節にない（状態、イベント）の組をすべて作り、すべて拒否され、DB が変わらないことを確認する。

### 11.2 プロパティベーステスト（fast-check、DB は Testcontainers の PostgreSQL）

- **PROP-TRIP-001（割り当ての一意）**：任意の順序・重複・並行の、提案・受諾・辞退・時間切れ・取り消し・配車のプロセスの切り替え（古い epoch の提案）の列の後で、どの時点でもドライバーごと・乗車ごとの有効な割り当ては高々 1 つ（[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md) の Confirmation）。
- **PROP-TRIP-002（epoch の単調）**：任意の列（リージョンの切り替えで直近の epoch の増分を失わせる列を含む）で、ドライバーの `(region_gen, assignment_epoch)` は辞書順で減らず、解放後・切り替え前の古い組の操作はすべて拒否される（ADR-0039 の PROP-INFRA-001 と同じ性質を Trips の側で確認する）。
- **PROP-TRIP-003（終端の不変）**：終端に入った乗車は、どんなイベントの列の後も同じ状態のままである。
- **PROP-TRIP-004（冪等）**：任意のイベントの列を、任意のリクエストを 2 回ずつ再送した列に変えても、最後の状態と `trip_events` の内容は同じ。
- **PROP-TRIP-005（索引の収束）**：outbox の `driver.assignment_changed` を任意の順序・重複で索引の規則（辞書順で新しいものだけ）に適用した結果は、DB の最後の割り当ての状態と一致する。
- **PROP-TRIP-006（通信の切断）**：ドライバーの journal を任意の位置で切り、任意の遅れで再送しても、乗客の取り消しがない列では、最後の状態と各遷移の発生時刻は、切らない場合と同じ。
- **PROP-TRIP-007（乗客ごとの有効な乗車）**：任意の並行の作成リクエストで、乗客ごとの有効な乗車は高々 1 つ。
- **PROP-TRIP-008（探し続ける）**：任意のイベントの列（前のオファーのタイマーが、次のオファーの後に適用される列と、受諾から 3 分を過ぎたドライバーの取り消しを含む）の後で、`requested`・`offered` の乗車には `pending` の `dispatch_deadline` がちょうど 1 つある。オファーを終わらせるタイマーはそのオファーのもの、探すのを終わらせるタイマーはその探し始めのものだけである。
- **PROP-TRIP-009（切り替え後の 1 台）**：失う遷移の数と、端末が戻る時刻をどう変えても、待ちの内に戻ったドライバーは乗車を続け、待ちの後に戻ったドライバーと別の車が、同じ乗客へ同時に向かい続けない。
- **PROP-TRIP-010（キャンセル料）**：ドライバーの journal をどこで切り、どれだけ遅らせても、ドライバーが先に取り消した乗車と、もう乗客を乗せていた乗車で、キャンセル料を自動で請求しない。
- **PROP-TRIP-011（ログインの停止）**：依頼・受諾・停止・再開・トークンの更新・乗車の終わりを任意の順に重ねる。続いている乗車の端末は、その乗車の操作を失わない。セッションが終わった後に始めた依頼と受諾は、通らない。

### 11.3 障害注入

- 遷移のトランザクションの途中で接続を切り、同じ `command_id` の再送で二重の遷移が起きない。
- Aurora のフェイルオーバーの間に、オファーの時間切れと受諾を重ねる。
- 中継のタスクを止めて再開し、索引が追いつくまでの時間を測る。
- 大阪への切り替えの訓練で、直近の遷移を失わせ、journal と要約で復元できることを確認する。待ちの間に戻る端末と、待ちの後に戻る端末の両方で行う。

## 12. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E6 | `trip-state-machine-core` | 3 節の状態と遷移表、`decide` と `apply`、`trip_events`、冪等（DT-TRIP-001、PROP-TRIP-003・004） |
| E6 | `assignment-fencing` | 4 節の表と部分一意索引、epoch、提案の検査、ロックの順序（PROP-TRIP-001・002） |
| E6 | `trip-timers` | 6 節の表と処理、取り消し、遅れの監視（PROP-TRIP-008） |
| E6 | `trip-outbox-relay` | 8.1 節、SNS・SQS、バージョンによる捨て方（PROP-TRIP-005）。E3 の索引と一緒に |
| E6 | `rider-cancellation-and-no-show` | 7 節（DT-TRIP-002・003）。`CANCEL_SEEN` による確定は `driver-journal-and-replay` と一緒に。料金の請求は E8 |
| E6 | `driver-journal-and-replay` | 8.3・8.4 節（DT-TRIP-004、PROP-TRIP-006・010）。E9 と一緒に |
| E6 | `ride-only-token` | ログインを止めた時に、続いている乗車だけに使えるトークン（security の 4 節、PROP-TRIP-011） |
| E6 | `trip-snapshot-and-restore` | 8.2・8.5 節の要約の署名と復元（DT-TRIP-005、PROP-TRIP-009）。E12 の大阪の訓練（`dr-drill`）で確認する |
| E6 | `single-assignment-monitor` | 4.5 節の 1 分ごとの検査と SEV1 |
| E6 | `region-gen-assignment-compare` | 4.2 節の `(region_gen, assignment_epoch)` の比較（Trips・索引・アプリのベクター。infrastructure の Story と同じ） |
| E6 | `propose-eligibility-recheck` | 4.3 節の提案時の条件の再確認と `NOT_ELIGIBLE`、共通の決定表のベクター（dispatch の `dispatch-eligibility` と一緒に） |
| E5 | `dispatch-propose-contract` | 配車からの提案の形と拒否の理由コード |
| E9 | `trip-app-test-vectors` | 3.3 節の表から作るモバイルのテストのベクター（apps の Story と同じ 1 つ） |
| E11 | `trip-conflict-review` | `trip_conflicts` と復元した乗車の確認画面 |

## 13. 未解決の問い

### 決定（2026-09-27、既定案）

- **与信の前に配車しない**：`payment_pending` を置く。車内で支払う乗車だけ飛ばす。
- **`awaiting_fare` でドライバーを解放する**：メーターの額の確認を待つ間に、ドライバーの稼働を止めない。
- **epoch は作成と解放で増やす**：進みでは増やさない。
- **ドライバーの取り消しは再配車に戻す**：安全・迷惑行為の理由のときだけ終端にする。
- **キャンセル料の猶予と待ち**：受諾から 120 秒、到着から 300 秒。事業者の規則で変えられる。
- **通信が切れたときに進められる操作**：到着・乗車の開始・区間の分割・降車。受諾と無断キャンセルは進めない。
- **配信**：SNS の標準のトピックと購読する側ごとの SQS。順序はバージョンで扱う。リアルタイムの配信も S1 は SNS を経る（[notifications-and-realtime-push.md](notifications-and-realtime-push.md) の 5.1 節）。
- **提案時の確認し直し**：Trips は供給・営業区域・運行枠を確認し直し、落ちたら `NOT_ELIGIBLE`。判定は配車と共通の決定表のベクターで揃える（4.3 節）。
- **世代**：割り当ての比較は `(region_gen, assignment_epoch)`（4.2 節、ADR-0039）。
- **位置の判定**：到着・無断キャンセルの位置は `GetDriverLocation` で読む。

### 決定（2026-09-28、推奨案で確定）

- **`region_gen` を上げても epoch は 0 に戻さない**：比較は組の辞書順なので正しさは同じで、世代をまたいで epoch の値が重ならず、ログと監査を読み違えにくい（4.2 節）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| キャンセル料の受け手と名目（L2・L8） | E6 の着手前に法務が確認する |
| 迎車の途中でドライバーが止まったときに、自動で再配車するか | 実績（止まった時間の分布）を見て E6 の後に決める |
| 切り替え後に、端末を待つ時間（3 分）が、99% の端末が戻る長さか | 大阪の訓練（`dr-drill`）で測って変える（8.5 節） |
| S3 の規模での Trips の DB の分け方（都市ごと） | infrastructure・capacity で決める |
| 予約の配車の状態（`scheduled`） | 予約の Epic で。[ADR-0003](../decisions/0003-trip-state-and-single-assignment.md) のとおり、長い流れは Temporal を検討する |

## 14. quality.md・runbooks・data-model への項目

### quality.md

- 二重割り当ての件数（常に 0。4.5 節の検査）。
- 提案の拒否の割合と理由の内訳（`EPOCH_MISMATCH` が多ければ索引が遅れている。`CONSTRAINT_VIOLATION` は 0 件が目標）。
- オファーの受諾・辞退・時間切れの割合。
- タイマーの遅れの p99、outbox の配信の遅れの p95。
- journal の再送の件数、遅れて届いた操作の件数、`trip_conflicts` の件数と解決までの時間。
- 取り消しの割合（状態ごと）と、キャンセル料がかかった割合。

### runbooks

- `double-assignment.md`：4.5 節の検査が 1 件でも見つけたときの対応（SEV1）。配車の停止、割り当ての確認方法、乗客とドライバーへの連絡。
- `trip-timer-lag.md`：タイマーの遅れの警告の確認方法と、処理のタスクの増やし方。
- `outbox-backlog.md`：outbox の滞留の確認方法（中継のタスク、SNS の制限）と、追いつかせ方。
- `trip-restore-after-failover.md`：大阪への切り替え後の、復元した乗車と食い違いの確認の手順。
- `stuck-trips.md`：`awaiting_fare` や迎車のまま長く残る乗車の探し方と、`system_cancel` の判断。

### data-model（索引への追加の提案）

| 置き場所 | 中身 |
| --- | --- |
| Aurora `trips` | `id`（UUID v7）、`city_id`、`rider_id`、`client_request_id`、`rider_session_id`、`state`、`version`、`region_gen`、`service_request`（`taxi`・`taxi_or_rideshare`・`rideshare`）、`pricing_group_id`、`fare_quote_id`、`fare_type`、乗車地・降車地（乗客が確認したピンだけ：`pickup_pin`・`dropoff_pin`（`lat_e7`・`lng_e7`、`origin=rider_confirmed_pin`）、`pickup_point_id`、乗降地点を含む区域の `pickup_area_ids`・`dropoff_area_ids`（`service_areas.area_id` とバージョン）。提供者の内容（`place_ref`、提供者の表示名・座標）は `trips` に置かず、提供者ごとの保存期限を持つ `trip_place_refs`（[maps-and-geodata.md](maps-and-geodata.md) の 7.3 節、[ADR-0034](../decisions/0034-geocoding-provider-and-pickup-points.md)）に置く）、`rideshare_consented_at`、`upfront_notice_version`・`upfront_consented_at`、`payment_mode`、`payment_id`、`current_assignment_id`、各時刻、`terminal_reason`、`final_fare_yen`。一意：`(rider_id, client_request_id)`、5.3 節の部分一意索引 |
| Aurora `driver_dispatch_state`、`driver_assignments` | 4.1 節 |
| Aurora `trip_segments`（`trip_id`、`segment_no`、`fare_type`、開始・終了の時刻と位置） | 3.3 節の行 15 |
| Aurora `trip_events`（`trip_id`、`version`、`from_state`、`to_state`、`event_type`、`actor`、`occurred_at`、`recorded_at`、`command_id`、`restored`） | 追記のみ。月ごとのパーティション |
| Aurora `trip_commands` | 5.2 節（30 日） |
| Aurora `trip_timers` | 6 節 |
| Aurora `outbox_events` | 8.1 節（配信の後 3 日） |
| Aurora `trip_conflicts`（`trip_id`、`command`、`server_state`、`status`、`resolved_by`、`resolution`） | 8.4 節 |
| Protocol Buffers `TripCommand`、`TripSnapshot`、`TripStateChanged`、`DriverAssignmentChanged` | 8 節 |
