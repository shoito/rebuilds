# 購入と権利: App Store

注文、決済の試行、権利のイベント、署名した証明、つながらない端末、復元を決める。全体像は [README.md](README.md) にある。土台は [ADR-0007](../decisions/0007-purchase-and-entitlement-model.md)（注文と権利を分ける）で、この文書はそれを状態と表に落とす。

| 対象 | 決定 |
| --- | --- |
| 注文と試行の状態、`unknown` の閉じ方 | [ADR-0051](../decisions/0051-orders-attempts-and-unknown-results.md) |
| 出どころごとの権利の行と畳み込み | [ADR-0052](../decisions/0052-entitlement-lines-and-folding.md) |
| アプリごとの証明、機器の鍵、時計 | [ADR-0053](../decisions/0053-per-app-device-bound-entitlement-proofs.md) |

## 1. 範囲

この領域が持つもの：

- `purchase_intent_id`、注文、決済の試行、提供者への照会。
- `entitlement_events` と `applyEntitlementEvent()`。すべての領域がこれを通して権利を書く。
- 取引の証明と権利の証明、DT-ENT-001、復元。
- 開発者ごとの利用者の番号（`app_account_ref`）の発行。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 更新の請求の時期、猶予、変更 | [subscriptions.md](subscriptions.md) |
| 返金、チャージバック、開発者への通知 | [refunds-and-notifications.md](refunds-and-notifications.md) |
| 家族、保護者の承認、年齢区分 | [family-and-minors.md](family-and-minors.md) |
| 価格、率、税、仕訳の型、照合 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) |
| 機器の鍵、クライアントの状態 | [device-contract.md](device-contract.md) |
| `receipt-signing` の鍵 | [signing-and-keys.md](signing-and-keys.md) |
| `purchase_stop` を付ける判断 | [enforcement.md](enforcement.md) |
| 別の決済と外へのリンクの取引 | [openness.md](openness.md)。権利を作らない（[ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md)） |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-009・010 | 購入の可用性 月 99.95%、確定 p95 3 秒 |
| NFR-011、K6 | 二重請求 0 件。支払った後 5 分で使えないもの 0.01% 以下 |
| NFR-014 | ストアの全停止時も、購入済みアイテムが使える（DT-ENT-001） |
| NFR-018 | 番号を、開発者の間で突き合わせられない |
| 守るべき振る舞い | 開発者に、買った人の名前と連絡先を渡さない |
| 規模 | S1 で購入 月 500 万、最大 300 件/秒 |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 取引の完了 | アプリは、渡した後に `finish()` を呼ぶ。終わっていない取引は `unfinished` で取り出せる | [finish()](https://developer.apple.com/documentation/storekit/transaction/finish())、[Transaction](https://developer.apple.com/documentation/storekit/transaction) |
| 現在の権利 | 買い切りと、有効か猶予の中の定期購入を返す。消費する物、返金・取り消しの済んだ物は出ない | [currentEntitlements](https://developer.apple.com/documentation/storekit/transaction/currententitlements) |
| 復元 | 入れ直しや新しい端末では、取引が自動で手に入る。「復元」のボタンは、利用者が足りないと思ったときのためで、認証を求める | [sync()](https://developer.apple.com/documentation/storekit/appstore/sync()) |
| 購入の途中の結果不明の扱い、つながらない端末の期限の細部 | 公開資料で確認していない | **未検証** |

意図した違い：つながらないときの期限を表（DT-ENT-001）で公開する。

## 4. 設計

### 4.1 購入の受け付け

次の順で確認し、最初に外れたところで拒否する。すべて `commerce` の中のコピーで決め、`catalog` に問い合わせない。

| # | 確認すること | 外れたとき |
| --- | --- | --- |
| 1 | 同じ `purchase_intent_id` の注文がない | その注文の現在の結果を返す |
| 2 | `ops.purchases_enabled` が入で、アプリに `purchase_stop` がない | `purchase_unavailable` |
| 3 | 商品が売られていて、国が合い、端末の見た価格の改訂が今のもの | `price_changed` と新しい価格 |
| 4 | 買い切りなら、自分の有効な権利がない | `already_owned`。無料で再取得させる |
| 5 | 同じ商品の `pending` の注文がない | 開いている注文を返す |
| 6 | 年齢区分と保護者の承認（[family-and-minors.md](family-and-minors.md) の DT-FAM-002） | `approval_required`。注文はまだ作らない |
| 7 | 同じまとまりの有効な契約（定期購入） | 変更として扱う（[subscriptions.md](subscriptions.md) の DT-SUB-002） |

- 価格・商品・`purchase_stop` のコピーは outbox で届く。遅れの目標は 5 分以内（NFR-003 に合わせる）。`price_rev` が古ければ 3 で気づく。
- 注文は、価格、税、率、開発者の区分のコピーを持つ（[ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md)）。
- 無料のトライアルは 0 円の注文にし、試行を作らずに `paid` にする。
- 無料のアプリの入手は注文を作らない。上の 2・4・6 だけを確認し、`free` の出どころの権利を直接に書く。1 日 約 143 万件あり、注文にすると照合の対象が 10 倍を超えるためである。開発者への通知も出さない。

### 4.2 注文と試行

次の図は、1 つの試行の状態を示す。注文は、試行が閉じた時に `paid` か `failed` になる。

```mermaid
stateDiagram-v2
    [*] --> created: 呼ぶ前に書く
    created --> succeeded: 成功
    created --> declined: 拒否
    created --> unknown: 時間切れ・通信の失敗
    unknown --> succeeded: 照会で成功
    unknown --> declined: 照会で拒否
    unknown --> not_found: 照会で見つからない
    not_found --> succeeded: 5 分の内に見つかる
    not_found --> declined: 取り消しを送って閉じる
```

決定表（DT-ENT-002）を正とする。

| # | 試行 | 通知 | 経過 | 試行の次 | 注文 | すること |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `created` | 成功 | — | `succeeded` | `paid` | 権利の `granted`、取引、outbox を同じ確定で書く |
| 2 | `created` | 拒否 | — | `declined` | `failed` | 理由を示す。次の購入は新しい注文 |
| 3 | `created` | 時間切れ | 10 秒 | `unknown` | `pending` | 「確認しています」と示し、照会を始める |
| 4 | `created` | プロセスの停止 | 1 分 | `unknown` | `pending` | 掃除の処理が拾い、照会する。呼び直さない |
| 5 | `unknown` | 照会で成功 | 何時間でも | `succeeded` | `paid` | 1 と同じ。利用者に通知する |
| 6 | `unknown` | 照会で拒否 | — | `declined` | `failed` | 利用者に通知する |
| 7 | `unknown` | 照会で見つからない | 5 分未満 | `not_found` | `pending` | 照会を続ける |
| 8 | `not_found` | 見つからない | 5 分以上 | `declined` | `failed` | 参照番号で取り消しを送ってから閉じる |
| 9 | `unknown` | 答えがない | 24 時間 | `unknown` | `pending` | 当番を呼び出す |
| 10 | `unknown` | 答えがない | 72 時間 | `unknown` | `pending` | 人が提供者の明細で決める。時間で閉じない |
| 11 | `declined` | 遅れた成功 | — | `declined` のまま | `failed` のまま | 権利を渡さず、自動で全額を返す（[refunds-and-notifications.md](refunds-and-notifications.md) の DT-RFN-001 の 1） |
| 12 | `succeeded` | 同じ成功 | — | 変わらない | 変わらない | 捨てる |

次の図は、時間切れの後に端末を入れ直した利用者が、もう一度押したときの流れを示す。

```mermaid
sequenceDiagram
    participant T as 端末
    participant M as commerce-service
    participant X as 決済プロバイダー
    T->>M: 購入（intent A）
    M->>M: 注文 1 と試行を書く
    M->>X: 請求（参照は試行の ID）
    X--xM: 応答なし（10 秒）
    M-->>T: 確認しています
    T->>M: 入れ直した後の購入（intent B）
    M-->>T: 開いている注文 1 を返す
    M->>X: 参照番号で照会
    X-->>M: 成功していた
    M->>M: 注文 1 を paid にし、権利を書く
    M-->>T: 取引の証明
```

### 4.3 権利のイベント

権利の行は出どころごとに持つ（ADR-0052）。畳み込みの決定表（DT-ENT-003）を正とする。

| # | 行の今 | イベント | 結果 |
| --- | --- | --- | --- |
| 1 | なし | `granted`・`shared` | 有効。終わりはイベントの値（買い切りは無期限） |
| 2 | 有効・期限切れ | `extended`（終わりが今より後） | 終わりを延ばす |
| 3 | 有効・期限切れ | `extended`（終わりが今以前） | 拒否する。縮めるのは `revoked` |
| 4 | 有効 | `revoked`（効く時刻が今以前） | 使えない |
| 5 | 有効 | `revoked`（効く時刻が先） | その時刻まで使える |
| 6 | 取り消し済み | `extended` | 拒否して呼び出す（起きてはいけない） |
| 7 | 取り消し済み・取り消しの予定 | `restored` | 取り消しを外す。終わりは元のまま |
| 8 | 取り消しの予定 | もっと早い `revoked` | 早いほうを取る |
| 9 | どれでも | 同じ `cause_id` | 何もしない |

書いてよい原因：

| 原因 | イベント | 書く領域 |
| --- | --- | --- |
| 注文の `paid`、無料の入手 | `granted` | この領域 |
| 更新の成功、猶予の始まり、停止の日数の延長 | `extended` | subscriptions |
| 即時の変更、猶予の中の解約 | `revoked` | subscriptions |
| 返金の完了、チャージバックの負け | `revoked` | refunds-and-notifications |
| 返金の取り消し、チャージバックの負けからの逆転 | `restored` | refunds-and-notifications |
| 家族の共有、家族を抜ける、家族に戻る | `shared`、7 日後に効く `revoked`、`restored` | family-and-minors |

- 期間の終わりはイベントにしない。時刻と比べれば分かる。
- 消費する物の権利の行は作らない。取引と、渡したかの確認（4.4 節）だけを持つ。コインの残高は開発者が持つ（法務の L2）。
- 措置では `revoked` を書かない（ADR-0052）。

### 4.4 渡したことの確認

- 取引は `delivery_state` を持つ：`unfinished` → `finished`。アプリか開発者のサーバーが「渡した」と返すと `finished` になる。何度返しても同じ。
- `unfinished` の取引は、アプリの起動のたびに端末の API が返し、開発者の照会の API にも出す。
- 消費する物が 24 時間 `unfinished` のままなら、開発者の画面に数を出す。返金の判断の証拠にもする。
- 未完了でも、同じ商品の次の購入は止めない。止めるのは `pending` の注文だけである。

### 4.5 証明と、つながらない端末

取引の証明（JWS）の項目：取引の ID、最初の取引の ID、アプリの ID、商品の ID、`app_account_ref`、出どころの種類（`owned`・`shared`）、購入の時刻、期間の終わり、取り消しの時刻、数量、国、環境、開発者が渡した `developer_token`（UUID の形だけを受け付ける。メールアドレスなどを入れさせない）。`shared` には価格を入れない。

DT-ENT-001 の全行。上から順に適用する。

| # | 端末内の証明 | つながり | 使えるか | すること |
| --- | --- | --- | --- | --- |
| 1 | 署名・アプリ・機器の鍵のどれかが合わない | — | 使えない。前の正しい証明があればそれで決める | つながれば取り直す。報告する |
| 2 | なし（この端末でまだ取っていない） | ない | 使えない | 「一度つながると使えます」と示す |
| 3 | どれでも | ある | サーバーの現在の答えのとおり | 新しい証明に替える |
| 4 | 取り消しが載っている | ない | 使えない | — |
| 5 | 期限内 | ない | 使える | — |
| 6 | 買い切り、期限切れ | ない | **使える** | つながった時に更新 |
| 7 | 定期購入、終わりから 3 日以内 | ない | 使える | 同上 |
| 8 | 定期購入、終わりから 3 日より後 | ない | 使えない | 「つながると確認します」と示す。データは消さない |
| 9 | 失効した署名鍵で作られたもの | ない | 買い切りは使える。定期購入は 5・7・8 に従う | つながったらすぐ取り直す（[ADR-0003](../decisions/0003-trust-chain-and-key-custody.md) の DT-KEY-001） |

- 「つながりがある」は、ストアが 3 秒以内に答えたことを指す。**答えない・誤りを返すときは「ない」の行を適用する。** ストアの障害で使えなくしない。
- 「終わり」は、猶予の中では猶予の終わりである（subscriptions が `extended` で書く）。

### 4.6 復元

| 場面 | 扱い |
| --- | --- |
| 同じアカウントの新しい端末、入れ直し | 起動前に自動で取る。操作は不要 |
| 「復元」のボタン | 利用者が押したときだけ、すべてを取り直す。請求は起きない |
| 別のアカウントで購入したアイテム | 出さない。「別のアカウントで買った可能性」を示す。どのアカウントかは示さない |
| 販売をやめたアプリ・商品 | 権利は残る。再取得は A3 と起動の停止がない限りできる |
| アカウントの削除 | 権利は消える。削除前に、有効な契約と購入済みアイテムの一覧を示し、契約を解約させる。取引の記録は `legal.retention` の間だけ残す |
| アプリの譲渡 | 権利は変わらない。番号は 4.7 節 |
| 大阪への切り替えで失った注文 | 端末が、署名した取引の証明を送る。サーバーは自分の署名を検証し、提供者の請求一覧と合えば、同じ `purchase_intent_id` で注文と権利を書き戻す。合わないものは人が見る（[disaster-recovery.md](../runbooks/disaster-recovery.md)） |

アカウントがそのアプリを初めて手に入れた時は、イベントを outbox で不正の判定（[ratings-and-reviews.md](ratings-and-reviews.md) の `integrity_events`）へ渡す。2 回目からの再取得は、入手の数に入れない。

### 4.7 開発者ごとの番号

- `app_account_ref` は乱数で作り、`(account_id, developer_id)` に 1 つを表に置く。アカウントの ID から計算しない。鍵が漏れても、ほかの開発者の番号と結べない。
- アプリの譲渡では、新しい持ち主に新しい番号を出す。旧い番号との対応表の範囲と期間は [ADR-0016](../decisions/0016-app-transfer-and-ownership-periods.md) が決める。この領域は、有効な権利を持つ人の一覧から表を作る。
- 利用者は、買い物の画面で自分の番号を見られる。開発者への問い合わせに使う。

### 4.8 例：1,100 円の買い切り

| 時刻 | イベント | 注文・試行 | 権利 |
| --- | --- | --- | --- |
| 20:00:00 | intent A で購入。税込み 1,100 円、`price_rev` 7 | 注文 1 `pending`、試行 1 `created` | なし |
| 20:00:10 | 提供者が答えない | 試行 1 `unknown` | なし |
| 20:00:15 | 最初の照会も時間切れ | 同じ | なし |
| 20:00:40 | アプリを入れ直し、intent B で購入 | 注文 1 を返す。新しい請求はない | なし |
| 20:00:45 | 2 回目の照会（前の照会の 30 秒後）で成功と分かる | 試行 1 `succeeded`、注文 1 `paid` | `granted`（無期限） |
| 20:00:46 | 端末に取引の証明。アプリが `finished` を返す | — | 証明の期限は 30 日後 |
| 25 日後 | 圏外。残りが 5 日だが更新できない | — | 使える（5 行目） |
| 40 日後 | 圏外のまま | — | 使える（6 行目） |

請求は 1 回、権利は 1 つ。仕訳は [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) の例と同じ 1,100 円で、`order` 1 を元に 1 組だけ書く。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 提供者が答えない | 時間切れの率 | 試行を `unknown` にする。率が 50% を超えたら新しい購入を受け付けない | 照会で閉じる。`psp-outage.md`（計画） |
| `commerce` の書き込みができない | 合成監視 | 購入を拒否する。購入済みアイテムは端末内の証明で使える | 大阪への切り替え（NFR-016） |
| 切り替えで最後の 1 分を失った | 提供者の明細との照合 | 参照番号に注文がない成功を集め、人が確認して権利を戻すか返す | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| 署名サービスが止まった | 発行の失敗 | 購入は確定する。端末はサーバーの応答で使い、証明は後で取る | 自動で取り直す |
| 注文と権利の食い違い | 5 分ごとの照合 | 足りない `granted` を同じ `cause_id` で書き直す | 10 件で呼び出し |
| `catalog` のコピーが遅れる | outbox の遅れ | `price_changed` が増える。古い価格では売らない | 遅れの解消 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 提供者の時間切れ | 10 秒 | NFR-010 の p95 3 秒より長く取る。本システムの値 |
| 購入の最大 | 300 件/秒（S1） | [README.md](README.md) の 2 節 |
| 無料の入手の最大 | 250 件/秒 | [security-and-operations.md](security-and-operations.md) |
| 1 アカウントの購入の試行 | 1 分に 10 回、1 日に 100 回 | カード番号を試す攻撃を遅らせる。本システムの値 |
| 数量（消費する物） | 1 注文に 10 個まで | 本システムの値 |
| 証明の更新 | 残り 10 日から。ずらしを入れる | ADR-0053 |
| 証明の大きさ | 1 アプリ 64 KB | 商品 200 件を見込む。本システムの値 |

## 7. セキュリティ

- 開発者のサーバーは、端末の言い分だけで権利を与えない。取引の証明の署名、アプリの ID、環境を確認するよう文書で示す。検証環境の証明は、本番の鍵で署名しない。
- 購入の確定には、端末の生体認証かパスキーの確認を挟む。15 分間の続けての購入だけ省ける。未成年の承認は省けない。弱い復旧後の 72 時間は、有料の購入を受けない（[accounts-and-sign-in.md](accounts-and-sign-in.md) の DT-ACC-003）。
- カード番号に触れない。提供者の画面か、提供者の作ったトークンだけを使う。
- `(account_id, app_id)` の組を、ログ・トレース・エラーの報告に書かない。注文の ID だけを書く。
- 提供者の結果と、開発者が入れる商品名は、データとして扱う。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-ENT-001〜003 | 決定表 | つながらない端末、試行の結果、畳み込みの全行 |
| PROP-ENT-001 | 性質 | 1 つの `purchase_intent_id` の請求は 1 回まで（ADR-0007） |
| PROP-ENT-002 | 性質 | `entitlements` はイベントの畳み込みと一致（ADR-0007） |
| PROP-ENT-003 | 性質 | 返していない成功の請求数と、権利の数が一致（ADR-0051） |
| PROP-ENT-004 | 性質 | 共有の行のイベントが、自分の行の答えを変えない（ADR-0052） |
| PROP-ENT-005 | 性質 | 端末内の「今」は後ろに戻らない（ADR-0053） |
| — | 障害注入 | 提供者の応答の前後の 8 か所での停止。ストアの全停止で 7 日 |
| — | 異常系 | 偽・別の端末・別のアプリ・検証環境の証明 |

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E10 | `order-and-payment-attempt` | 4.1・4.2 節、DT-ENT-002 |
| E10 | `payment-inquiry-and-late-success` | 照会、24・72 時間、遅れた成功の返し |
| E10 | `entitlement-events` | DT-ENT-003、`applyEntitlementEvent()` |
| E10 | `delivery-confirmation` | 未完了の取引 |
| E10 | `signed-transactions` | 取引の証明、開発者の照会の API |
| E10 | `offline-entitlement` | DT-ENT-001、機器の鍵、時計 |
| E10 | `restore-purchases` | 4.6 節 |
| E10 | `app-account-ref` | 4.7 節 |

## 10. 未解決の問い

- 提供者が「参照番号での照会」と「参照番号での取り消し」の両方を持つか。持たない提供者は選べない。提供者の選定で確認する。
- 買い物のあるアプリが 1 台 5 つという想定。S1 の実測で直す。
- 権利のイベントは、無料の入手だけで 1 年 約 5.2 億行になる（[security-and-operations.md](security-and-operations.md)）。畳み込みはいつもアカウントごとなので、時間ではなくアカウントで分けた。古い行を安い置き場所へ移す仕組みは、S2 の計画で決める。

### 未決の問い（intent へ）

なし。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/purchases-and-entitlements.md](data-model/purchases-and-entitlements.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の表駆動に DT-ENT-002・003 を足す。2.2.1 節 D に「入れ直しの後の 2 回目の購入」「閉じた後の遅れた成功」を追加する。

**runbooks**：`psp-outage.md`（計画）に、`unknown` の数の見方、72 時間の人の確認、受け付けの停止と再開を入れる。SLI に、`unknown` の最も古い経過時間を足す。

**data-model**（`commerce`）

| 表 | 主な列と制約 |
| --- | --- |
| `purchase_intents` | `purchase_intent_id`（主キー）、`account_id`、`product_id`、`price_rev`、`result`、`order_id` |
| `orders` | `order_id`、`account_id`、`payer_account_id`、`product_id`、`state`、金額と税と率のコピー。`(account_id, product_id)` は `pending` で一意 |
| `payment_attempts` | `attempt_id`、`order_id`、`state`、`provider`、`next_inquiry_at`。`order_id` は `created`・`unknown`・`not_found` で一意 |
| `transactions` | `transaction_id`、`original_transaction_id`、`order_id`、`ownership`、`delivery_state` |
| `entitlement_events` | `entitlement_id`、`account_id`、`seq`、`kind`、`effective_at`、`valid_until`、`cause_id`、`approval_request_id`。追記だけ。`account_id` のハッシュで 64 に分ける |
| `entitlements` | `(account_id, product_id, source_type, source_id)` で一意、`valid_until`、`revoked_at`。`source_type` が `order` か `free` で、取り消しのない買い切りは `(account_id, product_id)` で一意 |
| `app_account_refs` | `(account_id, developer_id)` で一意、`ref` |

端末内：アプリごとの権利の証明、見たことのある最大のサーバーの時刻、機器の鍵の指紋、終わっていない `purchase_intent_id`。
