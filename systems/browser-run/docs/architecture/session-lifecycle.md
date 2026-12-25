# Session lifecycle: Browser Run

セッションのステートマシンのすべての遷移、再接続、待ち時間、寿命、終わりの理由、`fleet-api`、照合の設計。全体像は [README.md](README.md) にある。骨組みは [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md) で決めている。この文書は、それを 1 つの台帳（[ADR-0025](../decisions/0025-one-session-ledger-for-all-kinds.md)）、時計の置き場所（[ADR-0026](../decisions/0026-timers-run-on-host.md)）、ホストとの口と失われた判断（[ADR-0027](../decisions/0027-fleet-api-direction-and-host-loss.md)）に落とす。

## 1. 範囲

この領域が持つもの：

- `sessions` の状態、遷移の決定表（DT-SES-001）、終わりの理由
- 接続の数え方、待ち時間、寿命、予告、延ばす操作
- `fleet-api` の呼び出しと、ホストが失われたという判断（DT-SES-002）
- 台帳とホストの照合

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| どのホストに置くか、待ちの順 | [pool-and-capacity.md](pool-and-capacity.md) |
| VM の破棄の手順と確認 | [isolation.md](isolation.md) |
| 借り手の接続の認証（接続トークン）、切断の見つけ方 | [tenancy-and-access.md](tenancy-and-access.md)、[cdp-gateway.md](cdp-gateway.md) |
| 引き渡しの期限と操作権 | [live-view-and-handoff.md](live-view-and-handoff.md) |
| 理由ごとの課金、使用量の行 | [metering-and-billing.md](metering-and-billing.md)（DT-MTR-001） |
| 緊急修正の期限と段階の順 | [browser-supply-and-patching.md](browser-supply-and-patching.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001・NFR-002 | 作る API 99.9%、CDP まで p95 1.0 秒・p99 3 秒 |
| NFR-008 | 終わりから破棄まで p99 10 秒 |
| NFR-010 | 本システムの理由で失われるセッション 0.1% 以下（月） |
| NFR-015 | コントロールプレーンが止まっても、走っているセッションは寿命まで続く |
| NFR-016 | AZ の停止から 5 分で平常に戻る |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 待ち時間 | 命令が来ない時間で数える。既定 60 秒、`keep_alive` で最長 20 分 | [Limits](https://developers.cloudflare.com/browser-run/limits/) |
| 寿命 | 使っている間は、決まった上限なし。新しいリリースで閉じる | 同上 |
| 終わりの理由 | 正常、待ちの時間切れ、Chromium の異常終了、接続の誤り、立ち退き | [Close reasons](https://developers.cloudflare.com/browser-run/reference/browser-close-reasons/) |
| 課金 | 本家の基盤の誤りで終わったセッションは、課金しない | 同上 |
| 再接続 | 複数の接続が同時につながる。切っても、ブラウザは残る | [Reuse sessions](https://developers.cloudflare.com/browser-run/features/reuse-sessions/) |
| HTTP での操作 | 作る、タブの一覧、閉じる | [Session management](https://developers.cloudflare.com/browser-run/cdp/session-management/) |
| 閉じる前の通知、立ち退きの頻度 | 見つからなかった | **未検証** |

**違い**：本家は「命令が来ない時間」で数え、この設計は「接続がない時間」で数える（ADR-0004）。つないだまま考えているエージェントは、切れない。その代わり、つないだまま放っておくと、寿命まで費用がかかる。画面と文書に書く。

## 4. 設計

### 4.1 種類ごとの値

状態と理由は 3 種類で同じ。違うのは次の値だけである。

| 値 | `session` | `quick_action` | `crawl` |
| --- | --- | --- | --- |
| 待ち時間 | 既定 60 秒、10 秒〜20 分。MCP の接続の設定では既定 300 秒 | 10 秒 | 10 秒 |
| 寿命 | 6 時間 | 3 分（仮定。操作そのものの上限は 60 秒。正本は [quick-actions.md](quick-actions.md)） | 10 分か 50 ページ（[ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md)） |
| 予告 | 10 分前、1 分前 | なし | なし |
| 再接続 | できる | できない。失敗として返す | できない。ジョブが別の VM でやり直す |
| つなぐ者 | 借り手 | `job-service` | `job-service` |

### 4.2 状態と遷移（DT-SES-001）

この表が正本で、図は要約である。表にない「状態 × イベント」は、状態を変えず、`session_events` に「無視した」と残す。

| 行 | 現在の状態 | イベント | 条件 | 次の状態 | 理由（細目） |
| --- | --- | --- | --- | --- | --- |
| S1 | なし | 貸し出しを受けた | 枠と予約が取れた | `allocating` | — |
| S2 | `allocating` | ホストが「使える」と返した | 期限内 | `active` | — |
| S3 | `allocating` | 空きがない | VM を割り当てていない | `closed` | `internal_error`（`no_capacity`） |
| S4 | `allocating` | 全体の期限（5 秒）が切れた | VM の有無が分からない | `closing` | `internal_error`（`assign_timeout`） |
| S5 | `allocating` | 借り手が閉じた | — | `closing` | `client_closed` |
| S6 | `active` | 数える接続が 0 になった | 引き渡しの途中でない | `idle` | — |
| S7 | `active` | 数える接続が 0 になった | 引き渡しの待ちか、人が操作権を持つ | `active` | — |
| S8 | `active` | 引き渡しが終わった。中継がなければ、`host-agent` に控えた期限が来た | 数える接続が 0 | `idle`（待ち時間を 0 から） | — |
| S9 | `idle` | つながった | — | `active` | — |
| S10 | `idle` | 待ち時間が切れた | — | `closing` | `idle_timeout` |
| S11 | `active` | 一度もつながらず、待ち時間が切れた | — | `closing` | `idle_timeout`（`never_connected`） |
| S12 | `active` | 寿命の 10 分前 | — | `draining` | — |
| S13 | `idle` | 寿命の 10 分前 | — | `idle` | —（次につないだとき S14） |
| S14 | `idle` | つながった | 寿命の 10 分前を過ぎている | `draining` | — |
| S15 | `active` | ホストの drain が始まった | — | `draining`（期限を付ける） | — |
| S16 | `idle` | ホストの drain が始まった | — | `closing` | `drained` |
| S17 | `draining` | 接続が 0 になった、つながった | — | `draining`（待ち時間は数える） | — |
| S18 | `draining` | 待ち時間が切れた | — | `closing` | `idle_timeout` |
| S19 | `draining` | drain の期限が来た | 寿命より早い | `closing` | `drained` |
| S20 | `active`・`idle`・`draining` | 寿命が来た | — | `closing` | `max_lifetime` |
| S21 | `active`・`idle`・`draining` | 借り手が閉じた（API、`Browser.close`） | — | `closing` | `client_closed` |
| S22 | `active`・`idle`・`draining` | ブラウザの終わり、枠の違反 | — | `closing` | `browser_crashed` |
| S23 | `active`・`idle`・`draining` | 規則の違反で止めた、テナントを止めた | — | `closing` | `policy_terminated` |
| S24 | `closed` でないもの | ホストが失われたと決めた | 隔離した後 | `closing` | `host_lost` |
| S25 | `closed` でないもの | 当番か照合が閉じた、ホストの疑い | — | `closing` | `internal_error` |
| S26 | `closing` | VM を壊したと確認した | — | `closed` | 変えない |
| S27 | `closing` | ホストを隔離した | — | `closed` | 変えない |
| S28 | `closing`・`closed` | S26・S27 のほかのすべて | — | 変えない | 変えない |

```mermaid
stateDiagram-v2
  [*] --> allocating
  allocating --> active : 使える
  allocating --> closed : 空きがない
  allocating --> closing : 期限切れ、借り手が閉じた
  active --> idle : 接続が 0
  idle --> active : 再接続した
  active --> draining : 寿命の予告、drain
  idle --> draining : 予告の後につないだ
  idle --> closing : 待ち時間、drain、寿命
  draining --> closing : 期限、待ち時間
  active --> closing : 閉じた、壊れた、寿命
  closing --> closed : 破棄か隔離を確認した
  closed --> [*]
```

- ADR-0004 の図に、線を 2 本足した。`allocating` から `closing`（VM を割り当てたか分からないときに、確認せずに `closed` にしないため）と、`idle` から `draining`（S14）である。
- 同時実行数は、`closed` になったトランザクションで返す（[ADR-0012](../decisions/0012-metering-quotas-and-fairness.md)）。`closing` の間は、枠を使ったままにする。
- `closing_at` は、`closing` に入った時に書く。使用量はここで止まる。
- 引き渡しの途中でも、寿命（S20）と緊急の drain（S19）は止まらない。人の画面に残りの時間を出す。

### 4.3 接続と再接続

- 数える接続は [ADR-0026](../decisions/0026-timers-run-on-host.md) の表のとおり。見るだけの接続では、待ち時間は止まらない。
- 再接続は、同じセッショントークンで行う（[ADR-0081](../decisions/0081-session-connect-token.md)）。切れていた間の CDP のイベントは再送しない。借り手は、`Target.getTargets` から作り直す。
- 切断の見つけ方は `cdp-gateway` が持つ。この領域が求めるのは、**切れてから 30 秒以内に、接続数が 0 になる**ことである。
- `cdp-gateway` のサーバーが替わると、経路が切れ、`idle` になる。借り手が 60 秒以内に再接続すれば続く。引き渡しの間なら、その期限まで `active` のまま残る（S7）。

待ち時間の例（既定 60 秒、寿命 6 時間）。

```mermaid
sequenceDiagram
  participant C as 借り手
  participant G as cdp-gateway
  participant H as host-agent
  participant S as session-service
  Note over C,S: 10:00:00 に始まった。寿命は 16:00:00
  C-xG: 12:00:00 接続が切れた
  G->>H: automation の接続 0
  H->>S: idle（12:00:01）
  C->>G: 12:00:50 同じトークンでつなぐ
  G->>H: automation の接続 1
  H->>S: active（待ち時間を消す）
  H-->>G: 15:50:00 予告（残り 10 分）
  G-->>C: 予告のイベント
  H->>H: 16:00:00 寿命。中継のポートと CDP を閉じる
  H->>S: closing（max_lifetime）、続けて closed
```

- 延ばす操作（`PATCH /sessions/{id}`）で変えられるのは、待ち時間だけである。寿命は延ばせない（PM の P2）。
- 予告は、CDP では `<Brand>.sessionEnding`、MCP では次の結果の付け足し、Webhook では `session.expiring` で届ける。

- `sessions` は、接続トークンの現在の番号（`connect_epoch`）を持つ。トークンを取り直すと 1 つ増やし、`host-agent` に伝える（[ADR-0081](../decisions/0081-session-connect-token.md)）。

**シークレットを宣言したセッション**は、`secret-vault` に登録する（[ADR-0060](../decisions/0060-secret-vault-double-check-and-value-path.md)）。`secret-vault` は `prod` の DB を読めないので、`session-service` が通知する。

| 時 | 通知すること | 届かないとき |
| --- | --- | --- |
| `allocating` の間、`Assign` の前 | セッションの ID、宣言したシークレット、許可リスト、期限（寿命の終わり） | 1 秒で 1 回やり直し、だめならセッションを作らない（503、`secret_unavailable`） |
| 方針を狭めた | 狭めた許可リストと `policy_seq` | outbox で届くまで送る。送信先そのものは、遅くとも 10 秒で `egress-proxy` の側で止まる（4.4 節） |
| `closing` に入った | 終わり | outbox で送る。届かなくても、登録は期限で切れる。5 分ごとに照らす |

**まとめて閉じる操作**：テナントの措置 R4（[ADR-0089](../decisions/0089-metadata-signals-and-human-stop.md)）では、2 人の承認記録を確認してから、そのテナントの `closed` でないすべてのセッションに S23 を起こす。理由は `policy_terminated`、細目は `tenant_restricted`。API キーの漏れでの失効も同じ経路を使い、理由は `client_closed` とする。

### 4.4 fleet-api とホストの報告

呼び出しの一覧は [ADR-0027](../decisions/0027-fleet-api-direction-and-host-loss.md) にある。順が入れ替わっても壊れないための規則は次のとおり。

- ホストの報告は `(host_id, boot_id, seq)` で重複を捨てる。古い `boot_id` の報告は受けない。
- 報告にあるセッションのうち、台帳でそのホストに割り当てていないものは、受けずに通知する。1 台のホストが、ほかのホストのセッションを閉じられない。
- **終わり（`Close`）、狭めた方針（`UpdatePolicy`）、接続トークンの取り消しは、ホストに届くまで効いていない。** `session-service` は、変えるのと同じトランザクションで `sessions.host_pending_since` を書く。ホストは、閉じたか、`policy_seq`、`connect_epoch` を返す。行の現在の値と同じときだけ、NULL に戻す。
- **5 秒たっても応答がなければ**、そのセッションを、ホストの証明書と同じ署名した拒否リスト（[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)）に載せる。一覧の 1 行は、セッションの ID、終わったか、使ってよい最小の `policy_seq` と `connect_epoch` である。`cdp-gateway` と `egress-proxy` は、5 秒以内に、合わない接続を拒否し、開いているものも切る。だから、ホストとコントロールプレーンの間だけが切れても、遅くとも 10 秒で効く。応答が来るか `closed` になったら、一覧から外す。
- 状態の報告は、台帳の遷移関数を通る。ホストが「閉じた」と言っても、理由は、そのホストが言える 5 つ（`client_closed`、`idle_timeout`、`max_lifetime`、`drained`、`browser_crashed`）だけを受ける。

### 4.5 ホストが失われたという判断（DT-SES-002）

この表が正本である。上から見て、最初に当たった行を使う。

| 行 | 報告がない時間 | 同時に報告のないホスト | `cdp-gateway` から届くか | サーバーの状態（クラウド） | 判断 |
| --- | --- | --- | --- | --- | --- |
| L1 | 30 秒未満 | — | — | — | 何もしない |
| L2 | 30〜60 秒 | — | — | — | `suspect`。貸し出しから外す |
| L3 | 60 秒以上 | 半分以上 | — | — | 決めない。呼び出し（コントロールプレーンの故障を疑う） |
| L4 | 60 秒以上 | 半分未満 | — | 止まった、消えた | 失われた。隔離して `host_lost` |
| L5 | 60 秒以上 | 半分未満 | 届く | 動いている | 決めない。`suspect` のまま、呼び出し |
| L6 | 60 秒以上 | 半分未満 | 届かない | 動いている、分からない | 失われた。隔離して `host_lost` |

- コントロールプレーンが起動してから 60 秒は、L3 として扱う。
- L5 のまま 30 分たったら、当番が drain か隔離を決める。
- 隔離した後に、そのホストから報告が来ても受けない。

### 4.6 照合

5 分ごとに、ホストの報告の VM の一覧と、台帳を比べる。

| 見つけたもの | すること |
| --- | --- |
| 台帳にないセッションの VM | 報告の応答で「あってはいけない」と伝え、壊させる |
| `closed` のセッションの VM | 同上。SEV2 として調べる |
| VM のない `active`・`idle`・`draining` | `internal_error` で閉じる |
| 60 秒を超えた `allocating` | S4 |
| 10 分を超えた `closing` | 呼び出し。`stuck` の VM を疑う |
| `tenant_slots` と、閉じていないセッションの数の差 | 数え直し、通知する |

### 4.7 例：コントロールプレーンが 20 分止まる

14:00:00 に `session-service` と Aurora の書き込みが止まり、14:20:00 に戻る。動いているセッションは 350 とする。

| 時刻 | イベント | 結果 |
| --- | --- | --- |
| 14:00:00 | 止まる | 新しい貸し出しは 503。走っている 350 は続く |
| 14:05:00 | セッション X の接続が切れる | `host-agent` が待つ時間を数える |
| 14:06:00 | X の 60 秒が切れる | ホストが閉じ、VM を壊す。`close_journal` に `idle_timeout` を書く |
| 14:10:00 | セッション Y の借り手が、CDP で閉じる | 同じく `client_closed` |
| 14:20:00 | 戻る。15 台のすべてが、20 分報告なしに見える | L3 と、起動から 60 秒の規則で、何も閉じない |
| 14:20:10 | ホストが報告と `close_journal` を送る | X と Y が、本当の理由で閉じる。`closing_at` は、止まった時刻からの経過をホストが伝え、台帳が計算する |
| 14:21:00 | 照合 | 差がないことを確認する |

X の使用量は 14:06:00 までで、20 分の停止の分は請求されない。遅れて届いた `closing_at` が、直前の報告より前か、受け取りより後なら、受け取った時刻ではなく、最後のハートビートの時刻を使う。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `Assign` の時間切れ | 1.5 秒 | 先のホストに `Close`、別のホストで 1 回やり直す | S4 |
| ホストの停止 | 報告の途切れ | DT-SES-002。約 70 秒で枠が戻る | 借り手が作り直す |
| コントロールプレーンの停止 | 監視 | 4.7 節 | 自動 |
| `secret-vault` に登録できない | 1 秒の時間切れ | シークレットを宣言したセッションだけを作らない。ほかは続く | `secret-vault` の回復 |
| ホストとコントロールプレーンの間だけの切断 | L5 | セッションは続く。終えたもの、狭めたもの、取り消した接続トークンは、拒否リストで止める（4.4 節） | ネットワークを直す |
| `cdp-gateway` の停止 | 経路の切断 | `idle` になり、再接続できる | 別のサーバーへ |
| 破棄を確認できない | 10 秒 | `closing` のまま。3 回でホストを `draining` にする | [isolation.md](isolation.md) |
| outbox の遅れ | 待ちの行の数 | 通知と使用量が遅れる。状態は正しい | 自動 |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 待ち時間 | 既定 60 秒、上限 20 分 | ADR-0004 |
| 寿命 | 6 時間。予告は 10 分前と 1 分前 | ADR-0004 |
| 貸し出しの全体の期限 | 5 秒（待ち 3 秒と、やり直し） | [ADR-0020](../decisions/0020-pool-target-and-waiting.md)、ADR-0027 |
| 報告 | 10 秒ごと。30 秒で `suspect`、60 秒で判断 | ADR-0027 |
| 1 つのセッションへの同時接続 | 10（自動と見るだけの合計。仮定） | 正本は [cdp-gateway.md](cdp-gateway.md) |
| `close_journal` | 24 時間分 | [ADR-0084](../decisions/0084-usage-records-from-cumulative-heartbeats.md) と同じ |
| 閉じた行の保持 | 90 日 | ADR-0025 |

## 7. セキュリティ

- 段階の表（[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md)）の行は変えない。「使用量の計測」の行について、段 3 のホストは、自分のセッションの終わりを早くも遅くも言える。早い嘘は請求を減らし、遅い嘘は台帳の時間で切られる（ADR-0084）。
- VM の申告で変わる遷移は S22 だけである。嘘をついても、自分のセッションが終わるだけになる。
- セッションの ID は推測できない値にするが、資格情報としては扱わない。つなぐにも閉じるにも、トークンか API キーが必要である。
- 別のテナントのセッションの ID には、ないものと同じ応答をする。

## 8. テスト

- **表駆動**：DT-SES-001 の全部の「状態 × イベント」（6 状態。表にない組は「無視」が正解）、DT-SES-002 の全行。
- **性質**：
  - PROP-SES-001（ADR-0004）：生きている VM には、閉じていないセッションかプールの記録が 1 つある。`closed` のセッションに生きている VM はない。ただし、隔離したホストの上の VM は「外と切れている」ものとして除く（ADR-0017）。
  - PROP-SES-002：`closing` に入った後、理由が変わらない。
  - PROP-SES-003：待ち時間を超えたら 2 秒以内に閉じ始める。寿命を超える VM がない。
  - PROP-SES-004：1 つのセッションに VM は 1 つ以下。
  - PROP-SES-005：終えた・狭めた・取り消したことは、ホストとの間がいつ切れても、`session-service` が入れ替わっても、遅くとも 10 秒で `cdp-gateway` と `egress-proxy` に効く。
- **決定的なモデル**：時計・ネットワーク・ホスト・台帳を 1 つのプロセスの中で動かし、切断・遅れ・順の入れ替わり・再起動を混ぜる。
- **障害注入**：コントロールプレーンを 20 分止める、1 つの AZ を止める、報告の経路だけを切る（L5）、切ってから終える・狭める・取り消す。

## 9. Story の候補

| Epic | Story | 完了の条件 |
| --- | --- | --- |
| E2 | `transition` と `sessions` | DT-SES-001、PROP-SES-002 |
| E2 | `fleet-api` と報告、`Assign` のやり直し | PROP-SES-004 |
| E2 | 接続の数え方、待ち時間、再接続 | 切れて 50 秒後に再接続できる。PROP-SES-003 |
| E2 | 寿命、予告、延ばす操作 | 予告が 3 つの経路で届く |
| E2 | drain | 走っているものが期限で閉じ、ホストが空になる |
| E2 | ホストが失われた判断と、コントロールプレーンの停止 | DT-SES-002、4.7 節のスクリプト |
| E7 | `secret-vault` への登録と、終わりの通知 | 登録を落とすと、セッションが作られない |
| E2 | 照合 | 差を 5 分以内に見つけて直す |

## 10. 未決の問い（intent へ）

新しい PM の問いはない。寿命（P2）と、人を待つ間の課金（P18）は、すでにある。

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：DT-SES-002、PROP-SES-002〜005、決定的なモデル。PROP-SES-001 の「隔離したホスト」の但し書き。
- **runbooks**：
  - 新しい手順の候補 `hosts-not-reporting.md`：L3 と L5 の見分け方。
  - 指標：理由ごとの終わりの数、`closing` の長さ、`suspect` の数、`idle` から再接続した率。
- **data-model**：
  - `sessions`：`id`、`tenant_id`、`kind`、`status`、`version`、`host_id`、`connect_epoch`、`created_by_kind`、`created_by_id`、`secret_registered_at`、`close_reason`、`close_detail`、`allocated_at`、`active_at`、`closing_at`、`closed_at`、`idle_timeout_ms`、`max_lifetime_ms`、`expected_deadline`、`policy_seq`、`host_pending_since`、`host_command_count`、`host_connection_count`（RLS。日ごとの区画、90 日）
  - `session_events`：`session_id`、`seq`、`event`、`from`、`to`、`ignored`、`actor`、`at`
  - ホスト内：操作権の番号・持ち主・引き渡しの種類・期限、接続トークンの現在の番号、VM に渡した命令の数（新しい `cdp-gateway` に渡す）、外へ開いた経路の数。`close_journal`（`session_id`、`seq`、理由、始まりからの経過）
