# 定期購入: App Store

更新、猶予、請求の試行、変更、値上げ、トライアルと割引を決める。全体像は [README.md](README.md) にある。土台は [ADR-0008](../decisions/0008-subscription-lifecycle.md)（期限の列と 1 つの遷移関数）。

| 対象 | 決定 |
| --- | --- |
| 遷移の全表と、請求を止める印 | [ADR-0056](../decisions/0056-subscription-transition-table-and-billing-holds.md) |
| 起点の付け替えと、契約の地域の暦 | [ADR-0057](../decisions/0057-billing-anchor-and-contract-time-zone.md) |
| 更新のばらし方と、請求の試行の予定 | [ADR-0058](../decisions/0058-renewal-spread-and-retry-schedule.md) |
| 価格の改訂への同意、導入の割引 | [ADR-0059](../decisions/0059-price-changes-consent-and-introductory-offers.md) |

## 1. 範囲

持つもの：契約（`subscriptions`）、期間、起点、変更の予約、同意、割引の使用記録、更新の処理、`transitionSubscription()`、`subscription-ref`。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 注文、試行、`unknown` の照会、権利の書き込み | [purchases-and-entitlements.md](purchases-and-entitlements.md) |
| 返金の判断と実行、開発者への通知の形式 | [refunds-and-notifications.md](refunds-and-notifications.md) |
| 家族の共有の相手、保護者の承認 | [family-and-minors.md](family-and-minors.md) |
| 価格の段階、率（続けた年数での違いを含む）、税 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) |
| 停止の措置と `purchase_stop` | [enforcement.md](enforcement.md) |
| 最後の確認画面の法令の事項（L6） | [compliance-japan.md](compliance-japan.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-011 | 同じ期間の請求は 1 回（PROP-SUB-001） |
| NFR-012 | 期間の終わりまでに 99.9% を試みる |
| K8 | 失敗した契約の 60% を 60 日以内に回収（想定） |
| 規模 | S1 で有効 500 万件、更新 1 日 約 17 万件、月初 約 50 万件 |
| ADR-0002 | 止まっていた日数を延ばすか返す |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 変更 | 上位はすぐ、残りの分を返す。下位は次の更新から。同じ位は、長さが同じならすぐ、違えば次から | [Auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/) |
| 失敗 | 60 日試みる。猶予は 3・16・28 日。すべての更新か、支払ったことのある契約の更新だけかを選べる | 同上 |
| 延長 | 開発者は、更新の日を 1 年に 2 回、1 回 90 日まで延ばせる | 同上 |
| 導入の割引 | 利用者は、まとまりごとに 1 回 | 同上 |
| 値上げの同意 | 次のどれかで同意が必要：地域の定め、50% を超え、かつ 1 期間 約 5 米ドル（年ごとは年 50 米ドル）を超える、12 か月以内に値上げがあった | [Manage pricing](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions/) |
| 値上げの通知 | 事前の最短は、週ごと 7 日、月ごと 27 日、それより長いもの 30 日。間に合わなければ 1 期間は古い価格。同意がなければ期間の終わりで終わる | 同上 |
| 試みの間隔、起点の暦のタイムゾーン、按分の端数 | 公開資料で見つけていない | **未検証** |

意図した違い：値上げは、値の決まっていない国ではすべて同意を求める（P8）。次の期間の請求後でも、始まる前なら解約と返金ができる。

## 4. 設計

### 4.1 状態と遷移

5 つの状態は ADR-0008 のとおり。次の図は要約で、決定表（DT-SUB-001）を正とする。

```mermaid
stateDiagram-v2
    [*] --> active: 申し込み
    active --> active: 更新・変更
    active --> grace: 期間の終わりに未回収
    active --> billing_retry: 猶予なしで未回収
    active --> expired: 解約・不同意後の終わり
    active --> revoked: 返金・長い停止
    grace --> active: 回収
    grace --> billing_retry: 猶予の終わり
    grace --> expired: 解約
    grace --> revoked: 返金・長い停止
    billing_retry --> active: 回収
    billing_retry --> expired: 60 日・解約
    expired --> active: 申し込み直し
    revoked --> active: 申し込み直し・返金の取り消し
```

「終わり」は現在の期間の終わり、「請求」は次の期間の注文を指す。上から順に当て、最初に当たった行を使う。

| # | 今 | きっかけ | 条件 | 次 | 権利 | お金と印 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | なし・`expired`・`revoked` | 申し込み | 注文が `paid`（テストは 0 円） | `active` | `granted`（終わりまで） | 新しい起点 |
| 2 | `active` | 更新時刻 | 更新が入、止める印なし、同意が必要な改訂の待ちなし | `active` | — | 請求を作る |
| 3 | `active` | 請求の成功 | 終わりの前 | `active` | `extended`（次の終わりまで） | 次の期間の行 |
| 4 | `active` | 請求の失敗 | 終わりの前 | `active` | — | DT-SUB-003 の予定。利用者に通知する |
| 5 | `active` | 解約 | 請求がない・失敗 | `active`（更新は切） | — | 試みをやめる |
| 6 | `active` | 解約 | 請求が成功、次の期間は始まっていない | `active`（更新は切） | 次の期間の分だけを外す | 次の期間の全額を返す |
| 7 | `active` | 解約の取り消し | 終わりの前 | `active`（更新は入） | — | 請求がなければ作る |
| 8 | `active` | 終わり | 止める印がある | DT-SUB-004 | DT-SUB-004 | DT-SUB-004 |
| 9 | `active` | 終わり | 更新が切、または同意なし | `expired` | — | — |
| 10 | `active` | 終わり | 請求が `unknown` | `active` | `extended`（1 日ずつ） | 照会を続ける。24 時間で呼び出し |
| 11 | `active` | 終わり | 請求が失敗、猶予あり | `grace` | `extended`（猶予の終わりまで） | 試みを続ける |
| 12 | `active` | 終わり | 請求が失敗、猶予なし | `billing_retry` | — | 試みを続ける |
| 13 | `active` | 終わり | 請求をまだ試みていない（処理の遅れ） | `active` | `extended`（1 日ずつ） | すぐ請求する。呼び出し |
| 14 | `grace` | 回収 | — | `active` | `extended`（元の起点の次の終わりまで） | 期間は元の終わりから |
| 15 | `grace` | 猶予の終わり | 未回収 | `billing_retry` | — | 試みを続ける |
| 16 | `grace` | 解約 | — | `expired` | `revoked` | 試みをやめる |
| 17 | `billing_retry` | 回収 | — | `active` | `extended`（回収から 1 期間） | 新しい起点 |
| 18 | `billing_retry` | 終わりから 60 日・解約 | — | `expired` | — | 試みをやめる |
| 19 | `active`・`grace` | 現在の期間の返金完了 | — | `revoked` | `revoked` | 更新は切 |
| 20 | `revoked` | 返金の取り消し | 終わりの前 | `active`（更新は切） | `restored` | — |

- 6 の「次の期間の分だけを外す」は、終わりの時刻に効く `revoked` で書く（[purchases-and-entitlements.md](purchases-and-entitlements.md) の DT-ENT-003 の 5）。7 で解約を取り消したら `restored` を書き、返した分は新しい注文で請求する。
- 17・18・5・16 で、試行が `unknown` のときは、閉じるまで待ってから適用する。解約後に成功と分かったら、その額を返す。
- `period_index` は、請求の注文と 1 対 1 である。返した期間の番号は使い直さず、次の番号に進む。

### 4.2 更新の処理

```mermaid
sequenceDiagram
    participant J as 更新の処理
    participant M as commerce-service
    participant X as 決済プロバイダー
    participant U as 利用者
    J->>M: next_action_at を過ぎた契約を 500 件ずつ取る
    M->>M: 行をロックし、印・同意・更新の入り切りを確認する
    M->>M: 注文（契約と period_index で一意）と試行を書く
    M->>X: 請求
    X-->>M: 失敗（残高の不足）
    M->>M: DT-SUB-001 の 4、次の時刻を書く
    M->>U: 額・日・直し方の通知
```

- 取り出しは `FOR UPDATE SKIP LOCKED`。処理が 2 つ重なっても、注文の一意制約で 1 回になる。
- 毎日、「今日動くはずだった件数」と「動いた件数」を比べ、差を呼び出す。

失敗の種類ごとの扱い（DT-SUB-003）。予定の日は ADR-0058 にある。

| # | 提供者の結果 | 種類 | 次の試行 | 利用者への通知 |
| --- | --- | --- | --- | --- |
| 1 | 残高の不足、限度額、一時的な拒否 | `soft` | 予定の次の日 | 初回、猶予の終わりの 3 日前、猶予の終わり |
| 2 | 期限切れ、番号の無効 | `hard` | 支払いの方法が変わったとき | 初回、以後 7 日ごとに 3 回まで |
| 3 | 盗難・紛失・不正の疑い | `hard` | 同上 | 「支払いの方法を替えてください」とだけ示す |
| 4 | 時間切れ、提供者の誤り | `provider` | 照会で閉じてから 1 時間後 | なし |
| 5 | 対応表にない結果 | `soft` | 予定の次の日 | 1 と同じ。運用者に数を出す |

### 4.3 変更と解約

DT-SUB-002。まとまりの中の位（`level`）は、開発者が付ける。1 が最も上。

| # | 変更 | いつ | 現在の期間のお金 | 起点 |
| --- | --- | --- | --- | --- |
| 1 | 上位へ | すぐ | 残りの日の分を返す（下の式） | 新しい |
| 2 | 同じ位、同じ長さ | すぐ | 同じ | 新しい |
| 3 | 同じ位、違う長さ | 次の更新 | なし | 次の期間の始まり |
| 4 | 下位へ | 次の更新 | なし | 長さが同じなら変えない |
| 5 | トライアル・割引の中で上位へ | すぐ | 実際に支払った額で計算。0 円なら返さない | 新しい |
| 6 | `grace` の中で上位・同じ位へ | すぐ | 返さない（支払っていない）。古い請求は取り下げる | 新しい |
| 7 | `billing_retry` の中での変更 | すぐ | 同じ。申し込み直しと同じ扱い | 新しい |
| 8 | 予約後の別の変更 | — | 後の予約で置き換える。1 か 2 なら予約を消す | — |

- **すぐ効く変更は、新しい請求が成功してから、古い分を返す。** 新しい請求が失敗したら、何も変えない。`unknown` の間も古い契約のまま使える。
- 返す額 ＝ 切り上げ（現在の期間に支払った額 × 残りの日数 ÷ 期間の日数）。変えた日は使った日に数える。1 円未満は利用者に有利に切り上げる。開発者の取り分と税の割り方は [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) が決める。
- 次の期間の請求が済んでいるときの変更は、その全額も返す（DT-SUB-001 の 6 と同じ）。
- 解約の経路は、アプリの中とストアの画面に置く。申し込みより多い手数にしない。引き止めの画面は 1 回まで。
- 開発者が商品の販売をやめるときは、「新しい申し込みだけ止める」か「既存も期間の終わりで終える」を選ぶ。後者は 30 日前に利用者へ通知する。

### 4.4 請求を止める印

DT-SUB-004。終わりが来たときに、印がある契約の扱い。

| # | 印の理由 | 付ける者 | 使えるか | 外れたとき | 30 日を超えたとき |
| --- | --- | --- | --- | --- | --- |
| 1 | `enforcement_disabled`（A5・A6） | enforcement | 起動は停止リストで止まる。権利は残す | 止まった日数を足して終わりを延ばす。新しい起点 | `revoked`。使えなかった日の分を返す |
| 2 | `purchase_stop`（起動は止めない） | enforcement | 使える | 外れた日から次の期間。それまでの日は請求しない | `expired` |
| 3 | `ops_paused` | 運用 | 使える | すぐ請求する。期間は元の終わりから | 起きない（1 日で呼び出し） |
| 4 | `chargeback_open` | refunds | 終わりまで | 請求の前なら更新を続ける | 終わりで `expired`。待たない |

- 1 と 2 は、enforcement の `enforcement.applied`・`enforcement.reversed` で付け外しする。解除から 7 日以内に、全員の延長か返金を終える（[enforcement.md](enforcement.md) の 7 節）。
- 1 と 2 が両方あるときは 1 を適用する。すべての印が外れるまで請求しない。
- 1 の日数は、止まった時刻から外れた時刻までを日に切り上げて数える。A4（特定のビルド）は、直したビルドに替えれば使えるので数えない。直したビルドが 7 日出なければ、1 と同じに扱う（`enforcement.unresolved` で知る）。
- 終わりの前に外れた短い停止でも、日数は足す。

### 4.5 値上げ、トライアル、割引

値上げを既存の契約に適用するときの流れを月ごとの契約で示す。

```mermaid
gantt
    title 値上げの通知と同意（次の更新が 6 月 30 日の契約）
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 開発者
    値上げの予約 :milestone, a1, 2027-05-25, 0d
    section 利用者
    同意を待つ期間 :b1, 2027-05-31, 2027-06-30
    通知 1 回目 :milestone, b2, 2027-05-31, 0d
    通知 2 回目 :milestone, b3, 2027-06-16, 0d
    通知 3 回目 :milestone, b4, 2027-06-23, 0d
    通知 4 回目 :milestone, b5, 2027-06-29, 0d
    section 結果
    同意なしなら終わり、同意なら新しい価格 :milestone, c1, 2027-06-30, 0d
```

- 同意は、契約、価格の改訂、額、時刻、同意した人を残す。
- 同意後の解約は、いつでもできる。
- 消費税の率が変わっても、税込みの価格を勝手に変えない。開発者が改訂する。
- トライアルは、支払いの方法の登録を求める。0 円の期間（`period_index` 0）として持ち、終わりの扱いは DT-SUB-001 と同じ。猶予を試しの後にも適用するかは、開発者が選ぶ。
- 同じ支払いの方法で、同じまとまりの試行が 3 件目になったら、割引を出さずに通常の価格を示す。家族の正しい使い方もあるので、申し込みは拒否しない。

### 4.6 例：月末に始めた契約

小の内容（税込み 600 円）を 2027-01-31 10:00（日本時間）に始め、3 月 10 日に大の内容（1,200 円）へ変えた人。猶予は 16 日。

| 日 | イベント | 期間 | お金 | 状態 |
| --- | --- | --- | --- | --- |
| 1/31 | 申し込み | 1/31〜2/28 | 600 円 | `active` |
| 2/28 | 更新（請求は 2/27〜28 の間） | 2/28〜3/31 | 600 円 | `active` |
| 3/10 | 上位へ。1,200 円の請求が成功してから、小の分を返す | 3/10〜4/10 | ＋1,200 円、−388 円 | `active` |
| 4/9 | 更新の請求が残高の不足で失敗 | 同じ | 0 円 | `active` のまま |
| 4/10 | 終わり | — | 0 円 | `grace`（4/26 まで） |
| 4/11〜20 | 1・3・5・7・10 日目の試行が失敗 | — | 0 円 | `grace` |
| 4/22 | カードを替え、すぐの試行が成功 | 4/10〜5/10 | 1,200 円 | `active` |

- 388 円：期間は 31 日。2/28〜3/10 の 11 日を使い、残りは 20 日。600 × 20 ÷ 31 ＝ 387.09… を切り上げる。
- 1/31 の起点のまま変えなければ、終わりは 2/28、3/31、4/30、5/31 と続く。
- 4/22 に直さず、5/2（22 日目）の試行で成功していたら、4/26 から 5/2 までは使えず、新しい起点は 5/2、次の終わりは 6/2 になる。
- どこでも成功しなければ、4/10 から 60 日の 6/9 に `expired` になる。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 更新の処理が止まった | `next_action_at` の遅れ | 終わりを過ぎた契約は使えるまま（DT-SUB-001 の 13） | 遅れ 1 時間で呼び出し。`renewal-backlog.md`（計画） |
| 提供者が止まった | 失敗と時間切れの率 | `ops.renewal_charging_enabled` を切る。使えるまま（DT-SUB-004 の 3） | 戻したら、終わりの早い順に請求する |
| 失敗の種類の読み違い | 種類ごとの率の急な変化 | 表にない結果は `soft` | 対応表を直す |
| 1 つの商品の価格の誤り | 開発者の申し出、率の監視 | 請求の額は同意した改訂のまま。新しい改訂は当たらない | 誤った改訂の契約を案件として返す |
| 時計のずれ | DB の時刻だけを使う | 処理の機械の時計を使わない | — |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 期間の長さ | 1 週、1・2・3・6 か月、1 年 | 本家と同じ種類 |
| 更新の処理 | 平均 23 件/秒（50 万件を 6 時間）。最大 100 件/秒で設計 | `renewal-peak-poc` で確認する |
| 請求の試行 | `soft` 14 回と、支払いの方法を変えたとき（1 日 5 回まで） | ADR-0058 |
| まとまりの中の商品 | 50 | 本システムの値 |
| 値上げの予約 | 国ごとに 1 つ | 本家と同じ |
| 開発者による延長 | 1 年に 2 回、1 回 90 日まで | 本家と同じ |

## 7. セキュリティ

- 契約の変更と解約は、本人か、子どもの契約なら保護者だけができる。開発者は、延長と、更新の状態の照会だけができる。
- 署名した割引は、商品、価格、`app_account_ref`、1 回だけの番号、期限（24 時間）に結ぶ。使い回しを拒否する。
- 通知メールに、支払い画面への直接のリンクだけを置かない。「ストアのアプリを開く」経路を示し、偽のメールと見分けられるようにする。
- 運用者が契約を直すときも `transitionSubscription()` を通す。理由と承認を残す。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-SUB-001〜004 | 決定表 | 遷移、変更、失敗の種類、止める印の全行と、表の外の拒否 |
| PROP-SUB-001・002 | 性質 | 同じ期間の請求は 1 回。まとまりごとに有効は 1 つ（ADR-0008） |
| PROP-SUB-003 | 性質 | 止める印がある間に請求が作られない |
| PROP-SUB-004 | 性質 | 支払った期間の終わりより前に、返金なしで使えなくならない |
| PROP-SUB-005 | 性質 | 期間にすき間も重なりもない（`billing_retry` の間を除く） |
| PROP-SUB-006 | 性質 | 請求の額は、同意した改訂の額 |
| — | 参照実装 | `subscription-ref` と 5 年分。起点 29・30・31 日、うるう年、日本時間の 0・8・9・23 時 |
| — | 障害注入 | 処理の重複、請求の応答の前後の停止、終わりの瞬間の `unknown` |

- PROP-SUB-002 は、自分で買った契約だけを数える。家族から共有された契約とは重なってよい。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E12 | `renewal-peak-poc` | ADR-0058 |
| E12 | `billing-calendar-and-anchors` | ADR-0057、`subscription-ref` |
| E12 | `subscription-state-machine` | DT-SUB-001、更新の処理 |
| E12 | `grace-and-billing-retry` | DT-SUB-003、通知 |
| E12 | `plan-change` | DT-SUB-002、按分 |
| E12 | `billing-holds-and-extension` | DT-SUB-004、停止の日数の延長（E9 と合わせる） |
| E12 | `price-increase-consent` | 4.5 節 |
| E12 | `introductory-offers` | トライアル、署名した割引 |

## 10. 未解決の問い

- 提供者とカードの仕組みが、同じカードへの再請求を何回まで許すか。提供者の選定で確認し、ADR-0058 の予定を直す。
- 猶予 28 日の月ごとの契約では、猶予の終わりの近くで回収すると、数日で次の請求が来る。通知に次の請求日を必ず入れる。利用者の不満が多ければ見直す。
- 最後の確認画面の事項は L6 の結論を待つ。
- `legal.price_increase_consent` は [compliance-japan.md](compliance-japan.md) の 3.3 節にある。値がない間は `strict` で、すべて同意を求める。

### 決まった問い（intent の P8）

- **決定（2026-12-23 に PM が決定）**：値上げを既存の契約に適用するかの既定は「新しい契約だけ」にする。開発者の収入に効く。同意の要否は L6 の結論で見直す。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/subscriptions.md](data-model/subscriptions.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の表駆動に DT-SUB を追加する（現在の一覧にない）。2.2.1 節 D に「請求の後・期間の前の解約」「止める印の重なり」を追加する。

**runbooks**：`renewal-backlog.md`（計画）に、`ops.renewal_charging_enabled` の切り方と戻し方、終わりの早い順の追いつき、当日の件数の照合を入れる。SLI に、止める印が 7 日を超えた契約の数を足す。

**data-model**（`commerce`）

| 表 | 主な列と制約 |
| --- | --- |
| `subscriptions` | `subscription_id`、`account_id`、`group_id`、`product_id`、`state`、`auto_renew`、`agreed_price_rev`、`billing_time_zone`、`current_period_end`、`next_action_at`。`(account_id, group_id)` は `active`・`grace`・`billing_retry` で一意 |
| `subscription_periods` | `(subscription_id, period_index)` が主キー、`starts_at`、`ends_at`、`order_id` |
| `subscription_anchors` | `(subscription_id, anchor_no)`、`anchor_at`、`first_period_index`、`reason` |
| `subscription_changes` | 予約の変更。`subscription_id` で一意 |
| `billing_holds` | `subscription_id`、`reason`、`source_id`、`placed_at`、`released_at` |
| `price_consents` | `subscription_id`、`price_rev`、`amount`、`consented_by`、`consented_at` |
| `offer_redemptions` | `(account_id, group_id, offer_kind)`。導入の割引は一意 |
| `orders`（追加する列） | `subscription_id`、`period_index`。組で一意 |
