# 返金と通知: App Store

返金の判断と実行、チャージバック、開発者のサーバーへの通知と履歴の API を決める。全体像は [README.md](README.md) にある。

| 対象 | 決定 |
| --- | --- |
| 返金の案件と、自動・規則・人の線 | [ADR-0061](../decisions/0061-refund-cases-and-automatic-lines.md) |
| チャージバックの間の権利、争う線 | [ADR-0062](../decisions/0062-chargebacks-and-entitlements.md) |
| 通知の番号と、履歴の取り直し | [ADR-0063](../decisions/0063-developer-events-versions-and-history.md) |

## 1. 範囲

持つもの：返金の案件、返金の実行、チャージバックの案件、通知の種類・送信・履歴、開発者の照会の API の形。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 返金の仕訳、手数料と税の戻し方、部分の返金の割り方 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md)（[ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md)） |
| 開発者の残高が負になったときの扱い | [developer-payouts.md](developer-payouts.md) |
| 権利の畳み込み | [purchases-and-entitlements.md](purchases-and-entitlements.md) |
| 契約の遷移、按分の額 | [subscriptions.md](subscriptions.md) |
| 未成年の取り消しの案件 | [family-and-minors.md](family-and-minors.md) の 4.6 節 |
| 停止の決定と、利用者への通知 | [enforcement.md](enforcement.md) |
| 別の決済の取引の返金 | 決済した事業者（[openness.md](openness.md)） |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-015 | 最初の送信 p95 60 秒 |
| NFR-011 | 二重請求は、見つけたらすぐ返す |
| NFR-013 | 返金の案件、提供者、台帳の差 0 円 |
| NFR-018、ADR-0012 | 通知に、名前・連絡先・家族の関係を入れない |
| ADR-0013 | エージェントは要約と草案まで。拒否する決定は人 |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 求め方 | 購入したアカウントで、専用ページから理由を選んで求める。24〜48 時間で更新を待つよう案内する。家族の管理者は、共有の支払いで買った家族の分も求められる | [払い戻しの手順](https://support.apple.com/en-us/118223) |
| 請求の途中 | 保留中の請求は、まだ求められない | 同上 |
| 開発者への問い合わせ | 依頼があると `CONSUMPTION_REQUEST` を送る。利用者の同意があるときだけ、12 時間以内に使われ方を返せる。返金の希望も書けるが、判断の材料の 1 つである | [Send Consumption Information](https://developer.apple.com/documentation/appstoreserverapi/send-consumption-information)、[ConsumptionRequest](https://developer.apple.com/documentation/appstoreserverapi/consumptionrequest) |
| 返金の通知 | `REFUND`・`REFUND_DECLINED`・`REFUND_REVERSED`。共有の取り消しは `REVOKE` | [notificationType](https://developer.apple.com/documentation/appstoreservernotifications/notificationtype) |
| 再送 | 前の試行から 1・12・24・48・72 時間後の 5 回。検証環境は 1 回だけ | [Responding](https://developer.apple.com/documentation/appstoreservernotifications/responding-to-app-store-server-notifications) |
| 履歴 | 本番 180 日、検証 30 日。1 回 20 件まで | [Get Notification History](https://developer.apple.com/documentation/appstoreserverapi/get-notification-history) |
| 求められる期間、判断の規則、チャージバックの扱い | 公開資料で見つけていない | **未検証** |

意図した違い：規則は認めるだけで拒否しない。通知に連番とバージョン番号を付ける。

## 4. 設計

### 4.1 返金の案件

次の図は案件の状態の要約である。

```mermaid
stateDiagram-v2
    [*] --> open: 求め・自動検出
    open --> info_wait: 開発者に事実を聞く
    open --> approved: 自動・規則
    open --> review: 人へ
    info_wait --> review: 答え・12 時間
    info_wait --> approved: 答えの後に規則で認める
    review --> approved: 人が認める
    review --> declined: 人が拒否する
    declined --> review: 見直しの依頼（1 回）
    approved --> executing: 提供者を呼ぶ
    executing --> completed: 受け付けた
    executing --> failed: 返せない
    failed --> executing: 別の方法
    completed --> reversed: 利用者側の誤りの取り消し
```

| 今 | きっかけ | 次 | 一緒に書くもの |
| --- | --- | --- | --- |
| `open` | DT-RFN-001 の結果 | `approved`・`info_wait`・`review` | 当たった行の番号 |
| `info_wait` | 答え、または 12 時間 | もう一度 DT-RFN-001 を適用する（聞くのは 1 回） | 答えのコピー |
| `review` | 人の決定 | `approved`・`declined` | 決めた人、理由コード |
| `declined` | 30 日以内の見直しの依頼 | `review` | 前と別の担当 |
| `approved` | 実行の処理 | `executing` | 返金の行（呼ぶ前に書く） |
| `executing` | 時間切れ | `executing` のまま | 参照番号で照会。新しい返金を作らない |
| `executing` | 受け付けた | `completed` | 権利の `revoked`、契約の遷移、outbox（台帳、通知） |
| `executing` | 元の方法に返せない | `failed` | 人が口座への振込など別の方法を決める |
| `completed` | 誤りと分かった取り消し | `reversed` | 新しい請求が成功した後に `restored` |

- `reversed` は、利用者の同意と、元の額の新しい請求があるときだけ使う。何も知らせずに請求し直さない。

### 4.2 認める線

DT-RFN-001。上から順に適用し、最初の行で決める。額と回数は設定の値で、P9 の決定を初期値にする。

| # | 場面 | 額 | 決める者 |
| --- | --- | --- | --- |
| 1 | 二重請求、閉じた注文の遅れた成功 | 全額 | 自動 |
| 2 | 変更の按分、始まっていない期間、使えなかった日数の返し（[subscriptions.md](subscriptions.md)） | 計算した額 | 自動 |
| 3 | A5・A6 で使えなくなった買い切り | `legal.stop_compensation` の表の額。**値がなければ人**（L14） | 自動（値があるとき） |
| 4 | チャージバックが開いている | — | 返金しない。DT-RFN-002 で扱う |
| 5 | すでに全額を返した | — | 「返金済み」と示して閉じる。断りに数えない |
| 6 | 未成年の承認や取り消しに関わる申し出 | — | [family-and-minors.md](family-and-minors.md) の案件へ |
| 7 | 消費する物か、理由が「届かない・動かない」で、開発者にまだ聞いていない | — | `info_wait` |
| 8 | 購入から 90 日以内、2,000 円以下、180 日間に規則で認めたものが 3 回未満、不正の印なし | 全額 | 規則 |
| 9 | そのほか（90 日より後、額が大きい、回数が多い、不正の印がある） | 人が決める | CS。2 万円以上は責任者 |

- チャージバックが開いている注文では、1〜3 に当たっても実行しない。閉じるまで `approved` のまま待つ。
- 180 日の回数は、8 で認めたものだけを数える。1〜3 は数えない。
- 7 は、利用者が「使われ方を開発者に聞いてよい」と同意したときだけ開発者に聞く。同意がなければ 8 に進む。同意しないことを不利に扱わない。
- 1 つの注文の部分の返金は 20 回まで（[pricing-tax-and-ledger.md](pricing-tax-and-ledger.md)）。返す額の累計から仕訳を割るので、注文の行をロックして `refund_seq` を付ける（[ADR-0068](../decisions/0068-journal-types-and-cumulative-refunds.md)）。
- 9 の目標は、2 営業日以内に決めること。利用者の画面に、現在の状態と、拒否した理由を出す。
- 定期購入の依頼は、現在の期間か直前の期間の 1 回分を対象にする。それより前は 9。認めると、更新も切る。

### 4.3 チャージバック

DT-RFN-002。状態の細部、期限、順序の入れ替わりは [Stripe の disputes.md](../../../stripe/docs/architecture/disputes.md) の 3・4 節の設計を引き継ぐ。

| # | 通知 | 条件 | 権利 | 請求と案件 | お金 |
| --- | --- | --- | --- | --- | --- |
| 1 | 開いた | 返金が済んでいる | 変えない | 返金の記録を証拠として出す | 二重に引かれた分を取り返す |
| 2 | 開いた | 返金が `executing` | 変えない | 返金の取り消しを試みる。できなければ 1 | 同じ |
| 3 | 開いた | 3,000 円未満 | 変えない | 争わない。4〜6 と同じ印を付ける | `chargeback_opened`（下の注） |
| 4 | 開いた | 3,000 円以上、渡した記録がある | 変えない | 証拠の草案を作り、人が出す。`chargeback_open` の印 | 同じ |
| 5 | 開いた | 3,000 円以上、渡した記録がない | 変えない | 争わない。開発者に通知する | 同じ |
| 6 | 開いた | 未成年の申し出がある | 変えない | 未成年の案件と結ぶ | 同じ |
| 7 | 勝ち | — | 変えない | 印を外す | `chargeback_won`。仮の口座を打ち消す |
| 8 | 負け | — | `revoked` | 印を外す。契約の現在の期間なら `revoked` | `chargeback_lost`。返金と同じ割り方で、開発者の取り分も戻す。提供者の手数料はストアが持つ |
| 9 | 負けの後の逆転 | — | `restored` | — | `chargeback_reversed`。負けた時の戻しを元に返す |

- 仕訳の型は [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) の 8.1 節が正本である。提供者が引いた時は、仮の口座（`suspense:chargeback`）に置く。**開発者の口座に触れるのは、負けた時だけ**。勝てば、開発者には何も起きない。
- 開発者には、開いた時・勝ち・負けを通知する。利用者の書いた理由の文は渡さず、種類のコードだけを渡す。

### 4.4 開発者への通知

種類（DT-NTF-001）。「共有」の列は、共有の権利を持つ家族の番号の分も送るかを示す。

| 種類 | 送るとき | 共有 |
| --- | --- | --- |
| `purchase.completed` | 買い切り・消費する物の `paid` | 送る（共有を始めた時） |
| `subscription.started`・`.renewed` | 申し込み、更新の成功 | 送る |
| `subscription.renewal_failed`・`.grace_started`・`.grace_ended` | DT-SUB-001 の 4・11・15 | 送らない（猶予の終わりだけ送る） |
| `subscription.plan_changed`・`.auto_renew_changed` | 変更、予約、解約とその取り消し | 送らない |
| `subscription.price_consent_changed` | 通知した・同意した | 送らない |
| `subscription.extended`・`.expired` | 停止の日数や開発者の延長、終わり | 送る |
| `refund.info_requested` | DT-RFN-001 の 7 | 送らない |
| `refund.completed`・`.declined`・`.reversed` | 案件の状態 | 完了と取り消しだけ、下の 2 行の形式で送る |
| `chargeback.opened`・`.closed` | DT-RFN-002 | 送らない |
| `share.revoked`・`.restored` | 家族を抜けた、共有をやめた、元の権利が返金された | 送る（共有された側の番号だけ） |
| `guardian_consent.withdrawn` | 保護者がそのアプリの許可を取り消した | 子どもの番号だけ |
| `test` | 開発者が画面で押した | — |

- エンベロープの項目：`event_id`、`type`、`app_id`、`app_seq`、`object_id`、`object_version`、`occurred_at`、`environment`、`data`（コピーと、署名した取引の証明）。
- 家族の共有の通知には、誰から共有されたか、同じ家族のほかの番号を入れない。2 つの番号が同じ家族と分かる ID も入れない。
- `guardian_consent.withdrawn` を受けた開発者には、「未成年である」ことが伝わる。区分は伝えない。伝えてよいかは L9 で確認する。

次の図は、受け口が止まった開発者が追いつくまでを示す。

```mermaid
sequenceDiagram
    participant M as commerce-service
    participant N as 通知の処理
    participant V as 開発者のサーバー
    M->>N: outbox（契約 S、object_version 7）
    N->>N: app_seq 1042 を付ける
    N-xV: 送信（失敗）
    Note over N,V: 1・12・24・48・72 時間の間隔で 5 回。合計 157 時間
    N->>N: dead にし、開発者にまとめて通知する
    V->>N: 履歴（app_seq 1041 より後）
    N-->>V: 1042 から 100 件ずつ
    V->>V: 手元より大きい object_version だけを適用する
    V->>M: 現在の状態の照会（必要なとき）
```

### 4.5 履歴と照会の API

| API | 返すもの | 上限 |
| --- | --- | --- |
| 通知の履歴 | `app_seq` より後。種類・取引で絞れる | 1 回 100 件、180 日 |
| 取引の照会 | 取引の現在の状態と、署名した証明 | 開発者 1 組織 50 回/秒 |
| 契約の照会 | 状態、終わり、更新の入り切り、予約の変更 | 同上 |
| 利用者の取引の一覧 | `app_account_ref` と取引の ID で引く | 同上 |
| 渡したことの報告 | `delivery_state` を `finished` に | 冪等 |
| 使われ方の回答 | 案件の ID、使った割合、渡したか、希望 | 1 案件に 1 回 |

- 認証は、開発者の組織の API の鍵（[developer-accounts.md](developer-accounts.md)）。自分のアプリの分だけを引ける。
- 検証環境は、別のホストと別の鍵で分ける。

### 4.6 例：1,100 円の消費する物の返金

国外の開発者で、手数料は仮の 20%（[ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) の例の左の列）。利用者は、180 日間に規則で 1 回返されている。

| 時刻 | イベント | 案件 | 権利・通知 |
| --- | --- | --- | --- |
| 1 日 10:00 | 「届かない」と求める。使われ方を聞くことに同意 | `open` → 7 行目で `info_wait` | `refund.info_requested` |
| 1 日 15:00 | 開発者が「渡していない」と答える | もう一度当て、8 行目で `approved` | — |
| 1 日 15:01 | 提供者に返金（参照は返金の ID） | `executing` | — |
| 1 日 15:01 | 受け付け | `completed` | `refund.completed`（`object_version` 2） |

- 戻す仕訳は元の逆：利用者へ 1,100、消費税 −100、手数料 −200、開発者の取り分 −800。
- 消費する物なので、権利の行はない。開発者が自分のサーバーで残高を直す。
- 開発者が 12 時間答えなければ、22:00 に同じ 8 行目で認める。1 日 15:01 の後にチャージバックが届いたら、DT-RFN-002 の 1 で、返金の記録を証拠に出す。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 返金の結果が分からない | 時間切れ | `executing` のまま照会。権利は残す | 照会。24 時間で呼び出し |
| 規則の誤りで大量に認めた | 1 時間の自動・規則の額が、前の 4 週の同じ時刻の 5 倍 | `ops.auto_refund_enabled` を切り、すべて人へ | 規則を直す。返した分は取り戻さない |
| 大きな措置で返金が集中 | A5・A6 の決定 | 提供者の上限に合わせて数日でならす。利用者に予定を示す | 台帳に先に引き当てる |
| 開発者の受け口が止まった | 失敗の連続 | そのアプリだけ遅れる。ほかに及ばない | 履歴で取り直す |
| 番号を付ける処理が止まった | `app_seq` の遅れ | 通知と履歴が遅れる。購入は止まらない | 処理の入れ替え。番号は DB から続ける |
| チャージバックの通知の欠落 | 提供者の日ごとの明細 | 明細から案件を作る | 自動 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 規則で認める額と回数 | 2,000 円、180 日で 3 回 | P9 の決定 |
| 規則で認める期間 | 購入から 90 日 | 本システムの値 |
| 開発者の応答を待つ時間 | 12 時間 | 本家と同じ |
| 人の見直し | 月 2 万件、1 件 5 分で 約 14 人 | 申請率 1%、人に回る割合 2 割。どれも想定 |
| 通知の量 | 平均 約 10 件/秒、最大 約 600 件/秒 | 取引 月 1,000 万件に 1 件 2〜3 通、最大は購入 300 件/秒の 2 倍。想定 |
| 送信の時間切れ | 10 秒。1 受け口に同時 20 本 | 本システムの値 |
| 通知の本文 | 64 KB | 本システムの値 |

## 7. セキュリティ

- 返金の画面の CS は、利用者のすべての買い物ではなく、その注文と、数えた回数だけを見る。広げるには理由と JIT の権限がいる（DT-PRV-001）。
- 人が認めた返金は、1 日の額の上限を担当者ごとに持つ。超えたら責任者が承認する。
- 利用者の書いた理由と、開発者の回答は、データとして扱う。エージェントの要約に、認めるか拒否するかの推奨を出させない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 不正の印は、同じ支払いの方法・端末での返金の数から付ける。印だけで拒否しない。
- 受け口の URL の検査、秘密の入れ替え、送信の隔離は Stripe の ADR-0025 のとおり。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-RFN-001・002 | 決定表 | 認める線、チャージバックの全行。2,000 円と 90 日と 3 回の境目を含む |
| DT-NTF-001 | 決定表 | 種類 × 共有の有無 × 送る項目 |
| PROP-RFN-001 | 性質 | 返した額の和 ≦ 支払った額 |
| PROP-RFN-002 | 性質 | 返金の `revoked` の前に、受け付けられた返金か負けがある |
| PROP-NTF-001 | 性質 | 履歴で取り直した受け手は、ストアの状態と一致する |
| — | 見える範囲 | 通知・履歴・照会の全項目に、名前・連絡先・家族の ID がない |
| — | 障害注入 | 返金の応答の前後の停止、返金とチャージバックの同時、7 日の受け口の停止 |

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E13 | `refund-rules-and-queue` | 4.1・4.2 節、CS の画面 |
| E13 | `refund-execution-and-inquiry` | 実行、照会、返せないとき |
| E13 | `developer-usage-report` | `info_wait` と回答の API |
| E13 | `chargebacks` | DT-RFN-002 |
| E13 | `server-notifications` | DT-NTF-001、番号、送信 |
| E13 | `notification-history-api` | 履歴と照会 |

## 10. 未解決の問い

- 申請率 1% と、人に回る割合 2 割は想定。E13 の公開後の 3 か月で直す。
- 争わない額 3,000 円は、提供者の手数料と作業の時間が分かってから直す。
- 提供者が何日前までの請求を元の方法に返せるか。提供者の選定で確認する。

### 決まった問い

- **PM（P9。2026-12-23 に決定）**：人の返金の判断に、月 約 14 人（想定）を置く。置かないなら、額か回数の線を上げる。線を上げると、開発者の取り分も減る。
- **法務（L14 に足した）**：A5・A6 で使えなくなった買い切りの補償の額（`legal.stop_compensation`。[compliance-japan.md](compliance-japan.md) の 3.4 節。値がない間は人が決める）。買ってからの日数で分けるか。
- **法務（L9 に足した）**：保護者の同意の取り消しの通知で、相手が未成年と開発者に分かること。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/refunds-and-notifications.md](data-model/refunds-and-notifications.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の性質に PROP-RFN・NTF、表駆動に DT-RFN・NTF を追加する。2.2.1 節に、返金とチャージバックの同時を足す。

**runbooks**：`refund-surge.md`（計画。規則の誤り、大きな措置の後の集中）。`ops.auto_refund_enabled`（止めるだけ）を 2 節の表に足す。SLI に、2 営業日以内の返金の決定（95%）を足す。

**data-model**（`commerce`）

| 表 | 主な列と制約 |
| --- | --- |
| `refund_cases` | `refund_case_id`、`order_id`、`state`、`rule_row`、`requested_by`、`decided_by`、`reason_code`、`info_due_at` |
| `refunds` | `refund_id`（提供者への参照）、`order_id`、`amount`、`refund_seq`、`state`。`order_id` ごとの和 ≦ 支払った額（注文の行の `refunded_amount` に CHECK） |
| `chargebacks` | `chargeback_id`、`order_id`、`provider_case_id` で一意、`state`、`evidence_due_at` |
| `developer_events` | `event_id`、`(app_id, app_seq)` で一意、`object_id`、`object_version`、`type`、`payload`。180 日 |
| `event_endpoints` | `endpoint_id`、`app_id`、`url`、`environment`、秘密の参照、`failing_since` |
| `event_deliveries` | `event_id`、`attempt`、`next_at`、`state`（`pending`・`delivered`・`dead`） |
