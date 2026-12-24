# 開発者への支払い: App Store

締めた取り分を、期日までに、正しい相手へ、1 回だけ払う設計。全体像は [README.md](README.md) にある。原則は [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md)。この文書は、締めと一括の流れ（[ADR-0071](../decisions/0071-monthly-close-and-payout-run.md)）、保留と負の残高（[ADR-0072](../decisions/0072-payout-holds-and-negative-balances.md)）、国外と源泉徴収（[ADR-0073](../decisions/0073-cross-border-payouts-and-withholding.md)）を決める。

## 1. 範囲

この領域が持つもの：

- 月の締め、支払いの一括、承認、実行、失敗と組戻し
- 最低の額、保留、負の残高
- 源泉徴収の規則の表と、国外への支払い
- 開発者の明細
- 振込先の口座の状態（番号そのものは提供者が持つ）

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 取り分の計算、仕訳の型の決まり、照合 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) |
| 開発者の本人と組織の確認、経理の役割、退会と譲渡 | [developer-accounts.md](developer-accounts.md) |
| 返金の判断 | [refunds-and-notifications.md](refunds-and-notifications.md) |
| 開発者の停止と、不正の案件 | [enforcement.md](enforcement.md) |
| 報告の取引の手数料の請求 | [openness.md](openness.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| K7 | 対象の開発者の 99.9% に期日まで。誤った額 0 件 |
| NFR-013 | 支払いと銀行の差 0 円 |
| REQ-PAY-001 | 1 つの期間の取り分を、2 回払わない |
| REQ-PAY-002 | 一括は、作った人と別の 2 人が承認するまで実行できない |
| REQ-PAY-003 | 止めているお金のすべてに、理由・担当・見直しの日がある |
| REQ-PAY-004 | 源泉徴収と送金の法務の値がないうちは、国外へ払わない |
| REQ-PAY-005 | 出した明細は変わらない。直しは次の月に、理由の付いた行で出る |
| 規模（想定） | S1 で、売上のある開発者 5,000。1 か月の支払い 約 58〜64 億円 |

- 支払いの額：税抜きの売上 約 73 億円から仮の 20% を引いて 約 58 億円（すべて国外で、ストアが納税する場合）。すべて国内なら、開発者が納める消費税を含むので 約 64 億円になる。

## 3. 本家の形（確かめたこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 期日 | 取引の会計月の最後の日から 45 日以内 | [Overview of receiving payments](https://developer.apple.com/help/app-store-connect/getting-paid/overview-of-receiving-payments/) |
| まとめ方 | 通貨ごと・会計月ごとに 1 回。口座は 1 つだけで、分けられない | 同上 |
| 最低の額 | 日本の円の口座は 0.02 ドル。表にない国の口座は 40 ドル | [Minimum payment threshold](https://developer.apple.com/help/app-store-connect/reference/reporting/minimum-payment-threshold/) |
| 繰り越し | 届かない額は次の期間へ | [View payments and proceeds](https://developer.apple.com/help/app-store-connect/getting-paid/view-payments-and-proceeds/) |
| 為替 | 銀行の率で変える。普通は支払いの日の率で、着金の 3 営業日前より前にはならない | Overview of receiving payments |
| 銀行からの組戻し | 理由と、直すことを示す。直した後、2 回の支払いの周期の中で送り直す | View payments and proceeds |
| 明細 | 前の会計月の分を、今の会計月の最初の金曜までに出す | Overview of receiving payments |
| 負の残高、保留の条件 | 公開のページに書かれていない | **未検証** |

意図した違い：

| 論点 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 期日 | 45 日以内 | 翌月の末日まで（約 30 日） | 開発者の資金繰り |
| 最低の額（国内） | 0.02 ドル | 1,000 円（想定） | 振込の費用をストアが持つため |
| 組戻しの後 | 2 周期の中 | 同じ月に 1 回だけ再実行 | 失敗を期日までに直す |

## 4. 月の流れ

### 4.1 日程

2027 年 6 月分の売上の例。7 月 25 日は日曜なので、前の営業日の 23 日に払う。

```mermaid
gantt
    title 2027年6月分の支払い
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 締め
    仕訳の遅れを待つ・照合 :a1, 2027-07-01, 2027-07-05
    締め（3 営業日目） :milestone, m1, 2027-07-05, 0d
    明細（5 営業日目） :milestone, m2, 2027-07-07, 0d
    section 一括
    草案と保留（10 営業日目） :milestone, m3, 2027-07-14, 0d
    2 人の承認（12 営業日目まで） :a2, 2027-07-14, 2027-07-16
    実行 :milestone, m4, 2027-07-23, 0d
    section 直し
    失敗した口座の直し :a3, 2027-07-23, 2027-07-28
    再実行 :milestone, m5, 2027-07-28, 0d
    期日 :milestone, m6, 2027-07-31, 0d
```

- 営業日の暦は、銀行の休業日の表（年ごとに前もって入れる）で決める。10 月までに翌年の表がなければ知らせる。
- 照合が赤いときは締めない。5 営業日目までに緑にならなければ、経理の責任者が、締めを延ばすか、差のある開発者だけを外して進めるかを決める。

### 4.2 状態

一括（`payout_batches`）は `draft` → `approved` → `executing` → `completed` と進む。中身が変われば `draft` に戻り、承認はやり直しになる。

1 人ごとの支払い（`payouts`）の状態。

```mermaid
stateDiagram-v2
    [*] --> scheduled: 一括の草案
    scheduled --> held: 保留が付く
    held --> scheduled: 全部の保留が外れる
    held --> superseded: 翌月の一括に含める
    scheduled --> submitted: 承認の後に依頼
    submitted --> paid: 着金
    submitted --> failed: 依頼の時の不能
    submitted --> unknown: 応答が切れる
    unknown --> paid: 照会で成功
    unknown --> failed: 照会で不成立
    paid --> returned: 組戻し
    failed --> [*]
    superseded --> [*]
    returned --> [*]
```

遷移の決定表（DT-PAY-003）。`applyPayoutEvent()` だけが書く。

| 今 | 出来事 | 次 | 仕訳 |
| --- | --- | --- | --- |
| なし | 一括の草案。残高が最低の額以上 | `scheduled` | なし |
| なし | 残高が最低の額未満、または 0 以下 | 作らない（繰り越し） | なし |
| `scheduled` | DT-PAY-001 に当たる | `held` | なし |
| `held` | 全部の保留が外れた。一括の実行の前 | `scheduled` | なし |
| `held` | 一括の実行の時にまだ保留 | `held` のまま。外れたら再実行か翌月 | なし |
| `held` | 翌月の一括の草案 | `superseded`。残高は新しい支払いに含まれ、残る保留の理由も写す | なし |
| `scheduled` | 承認済みの一括の実行。残高が承認の額以上 | `submitted` | `payout_submitted` |
| `scheduled` | 実行の時に残高が承認の額より少ない | `held`（理由 `balance_changed`） | なし |
| `submitted`・`unknown` | 着金の確かめ | `paid` | `payout_paid` |
| `submitted`・`unknown` | 不能の確定 | `failed` | `payout_reversed` |
| `submitted` | 30 秒で応答なし | `unknown` | なし |
| `paid` | 組戻し | `returned` | `payout_returned` |
| そのほか | — | 拒む | なし |

- `failed` と `returned` の後は、新しい `attempt` の行を作る。口座を直し、確かめが済んでからである。
- `unknown` は 1 時間ごとに照会する。24 時間で呼び出す。
- 開いている支払い（`scheduled`・`held`・`submitted`・`unknown`）は、開発者 × 通貨に 1 つまで。部分一意の索引で守る。一括は残高の全部を払うので、2 つ開くと二重に払うからである。前の月の支払いが `unknown` のままなら、その開発者の翌月の行を作らない。

### 4.3 実行と失敗

```mermaid
sequenceDiagram
    participant A as 経理 2 人
    participant P as ledger-service（支払い）
    participant X as 送金の提供者
    participant B as 銀行
    participant D as 開発者
    A->>P: 一括の内容のハッシュに署名して承認
    P->>P: 依頼の番号を保存し、payout_submitted を書く
    P->>X: 1 件ずつ依頼（番号つき）
    X-->>P: 応答が切れる
    P->>P: unknown。同じ番号で照会するだけ
    P->>X: 照会
    X-->>P: 口座の名義が違うため不能
    P->>P: failed。取り分を developer_payable に戻す
    P->>D: 理由と、直し方
    D->>P: 口座を直す（パスキーでもう一度確かめる）
    A->>P: 再実行の一括を承認
    P->>X: 新しい番号で依頼
    X->>B: 振込
    B-->>P: 翌日の明細で着金を確かめ、paid
```

- 承認の形は [Coinbase の ADR-0036](../../../coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md) を引き継ぐ。承認するのは「件数・合計・一人ごとの額・口座の参照」のハッシュである。1 件でも変われば無効になる。
- この例の口座の直しは、14 日の保留（DT-PAY-001 の 3）に当たる。振込の不能を直した場合だけは、名義が確認の済んだ組織の名前と一致すれば、保留を付けない。名義が一致しなければ保留し、翌月になる。

### 4.4 仕訳

| 型 | 冪等の鍵 | 借方 | 貸方 |
| --- | --- | --- | --- |
| `payout_submitted` | `(payout, <id>, submit)` | `developer_payable` | `payout_in_transit`、`withholding_payable` |
| `payout_paid` | `(payout, <id>, paid)` | `payout_in_transit` | `bank_operating` |
| `payout_reversed` | `(payout, <id>, reverse)` | `payout_in_transit`、`withholding_payable` | `developer_payable` |
| `payout_returned` | `(payout, <id>, return)` | `bank_operating`、`withholding_payable` | `developer_payable` |
| `withholding_remitted` | `(withholding, <国>:<yyyymm>, remit)` | `withholding_payable` | `bank_operating` |
| `negative_written_off` | `(writeoff, <case_id>, post)` | `refund_loss` | `developer_payable` |

- `payout_returned` で源泉の額を戻してよいかは、納付の前か後かで変わる。納付の後の扱いは L13 で確かめる。

## 5. 保留（DT-PAY-001）

一括の草案の時と、実行の直前の 2 回、全部の条件を見る。複数に当たれば、すべてを付ける。

| # | 条件 | 理由のコード | 外し方 |
| --- | --- | --- | --- |
| 1 | 今月の額が 10 万円以上で、前月の額の 3 倍を超える | `amount_jump` | 担当が売上の中身を見て、別の 1 人が承認 |
| 2 | 前月の額が 0 円で、今月が 100 万円以上 | `first_large` | 同じ |
| 3 | 口座を 14 日以内に変えた（4.3 節の例外を除く） | `account_changed` | 本人へ別の道で確かめ、別の 1 人が承認。14 日で自動には外れない |
| 4 | 不正・措置の案件が開いている。A6 が効いている | `case_open` | 案件の決定。T&S と経理の 2 人。取り分の扱いは契約と L14 |
| 5 | [developer-accounts.md](developer-accounts.md) の DT-DEV-001 で `payout` が「×」（F1・F2・F4・F5・F8・F10・F11） | `capability_closed`（F の番号を添える） | F1〜F8 は、事実が消えれば自動。F10・F11 は 4 と同じ |
| 6 | アプリの譲渡から 60 日以内で、渡した側の退会の支払い | `transfer_reserve`（額の一部だけ） | 60 日で自動に外れ、残りを払う |
| 7 | 源泉の規則が 1 行に決まらない | `tax_rule_missing` | 揃えば自動 |
| 8 | 国外の口座で、`legal.cross_border_payout` か `legal.withholding` に値がない | `legal_unset` | 値が入れば自動 |
| 9 | 実行の時の残高が、承認の額より少ない | `balance_changed` | 翌月の一括に入れる |
| 10 | どれにも当たらない | — | 払う。1% を後から抜き取りで見る |

- S1 の想定で、人が見る保留（1〜4）は月に 約 100 件（売上のある開発者の 2%）。経理の 2 人が 2 日で見られる量に置いた。実測で線を直す。
- 6 で残す額は、譲ったアプリの直近 60 日の取り分 × 直近 12 か月の返金の率（最低 5%、想定）。残りはふつうに払う。渡した側が売り続けるなら、残さない。次の取り分から引けるからである。
- 止めている額の合計を、毎日 1 つの数で見る。

## 6. 国外への支払いと源泉徴収（DT-PAY-002）

[所得税法](https://laws.e-gov.go.jp/law/340AC0000000033)に書かれていること（確認日 2026-12-23）：第 212 条第 1 項は、非居住者または外国法人に対し国内において国内源泉所得の支払をする者に、支払の際に所得税を徴収し、徴収の日の属する月の翌月 10 日までに納付することを求める。第 161 条第 1 項第 11 号ロは、国内において業務を行う者から受ける著作権の使用料または譲渡の対価で、当該業務に係るものを挙げる。第 213 条第 1 項第 1 号の率は 100 分の 20 である。開発者への支払いが当たるかは、法務の L13 で決める。

| # | 開発者 | 口座 | 規則の行 | すること |
| --- | --- | --- | --- | --- |
| 1 | 国内 | 国内 | 要らない | 全額を円で払う |
| 2 | 国内 | 国外 | `legal.cross_border_payout` | 値がなければ保留 8 |
| 3 | 国外 | 国外 | 1 行に決まり、率が 0 | 全額を払う。規則の行の ID を写す |
| 4 | 国外 | 国外 | 1 行に決まり、率が 0 より大きい | 引いて払い、`withholding_payable` に分ける |
| 5 | 国外 | 国外 | 決まらない | 保留 7 |
| 6 | 国外 | 国内 | 3〜5 と同じ。口座の国ではなく、開発者の区分で引く | 同じ |

例（率 20% は説明のための仮の値）：`developer_payable` 800,000 円。源泉 160,000 円、送る額 640,000 円。提供者の率が 1 ドル 150 円なら 4,266.66 ドル。支払いの行に、規則の行の ID、率、税の額、150、実行の時刻、4,266.66 を写す。率が締めの日から動いた分は、開発者の負担である。

- 租税条約の届出書の原本の扱い、集める書類の種類は、L13 の後に決める。`treaty_documents` は、参照・期限・確かめた人だけを持つ。
- 期限の切れる 60 日前に、開発者へ知らせる。

## 7. 例：国内の開発者 K の 6 月分

税込み 1,100 円の商品を、6 月に 1,000 件売った。仮の 20%、国内。

| 日 | 出来事 | `developer_pending` | `developer_payable` |
| --- | --- | --- | --- |
| 6 月中 | 1,000 件（880 × 1,000） | 880,000 | 0 |
| 6 月中 | 20 件の全額の返金（880 × 20） | 862,400 | 0 |
| 7/5 | 手数料の消費税の月の調整。手数料 196,000 の 10% ＝ 19,600 で、注文ごとの合計と同じ。差 0 | 862,400 | 0 |
| 7/5 | 締め | 0 | 862,400 |
| 7/7 | 明細：売上 1,078,000、手数料 196,000、手数料の消費税 19,600、取り分 862,400 | 0 | 862,400 |
| 7/10 | 6 月の購入 5 件を返金（880 × 5） | 0 | 858,000 |
| 7/14 | 草案。前月の額 300,000 円の 3 倍を超えない。保留なし | 0 | 858,000 |
| 7/23 | 実行 | 0 | 0 |
| 7/26 | 銀行の明細で着金を確かめ、`paid` | 0 | 0 |

- 7 月の売上は `developer_pending` に別に積まれる。表では省いた。
- 支払いの知らせには「締めた額 862,400、締めの後の返金 −4,400、振込 858,000」と書く。6 月の明細は直さない。
- 前の月が 250,000 円だったら、858,000 円は 3 倍（750,000 円）を超える。保留 1 に当たり、人が見る。

## 8. 明細

- 明細（`developer_statements`）は、月 × 通貨ごとに 1 つ。画面・CSV・API で同じ中身を出す。
- 中身：国・道・商品ごとの件数と額、率と率の行の ID、手数料と消費税、返金、調整、前の月からの繰り越し、保留の額と理由の種類、源泉、為替。
- 1 件ごとの行は、取引の ID・日時・商品・額だけを持つ。買った人の情報と `app_account_ref` は入れない。
- 作った後に、行の合計と台帳の残高の動きを照らす。合わなければ出さない。
- 手数料の請求の書類（[pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) の 6.3 節）を、明細に付ける。

## 9. お金を預かっている間

- 締めの前の取り分と、締めた後の取り分を合わせると、S1 で最大 約 110 億円になる。6 月分の 約 58〜64 億円に、支払いの日までの 7 月の売上（約 4 分の 3 か月分）を足した額である（**想定**）。
- 代金の受け取りと送金の位置づけは L3 である。[資金決済法](https://laws.e-gov.go.jp/law/421AC0000000059) 第 2 条の 2 は、受取人からの委託などにより資金を受け入れて引き渡す行為のうち、国内から国外へ、または国外から国内へ資金を移動させるもの（内閣府令で定めるものを除く）などを、為替取引に該当するものとする。
- どの結論でも要る数を、毎日残す：`developer_pending`・`developer_payable`・`payout_in_transit` の合計を、国内と国外に分けたもの。
- 保全の方法は `legal.fund_safeguarding` で受ける。値がなければ、外部の開発者の有料の販売を開かない。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 送金の提供者が実行の日に止まる | 依頼の失敗 | `ops.payouts_enabled` を止める。依頼した分は照会だけ | 復旧の後に続ける。翌々営業日までに戻らなければ、銀行のファイルでの予備の手順 |
| 一括の途中で処理が落ちる | 実行中のまま 30 分 | 依頼の番号のある行は照会、ない行だけを続ける | 自動。件数と合計を承認と照らす |
| 照合が赤い | 締めの前の検査 | 締めない | 4.1 節 |
| 誤った額を払った | 開発者の申し出、影の計算 | 次の一括を止める。同じ原因の範囲を出す | 不足は追加で払う。払いすぎは、開発者の同意を得て次の締めで引く |
| 口座の乗っ取り | 口座の変更の知らせへの返事 | 保留 3。変更を取り消す | `payout-failure.md` |
| 営業日の表の誤り | 銀行の休業で依頼が残る | 翌営業日に着金 | 表を直す |

- 期日に遅れそうなときは、対象の開発者へ、理由と新しい日を 2 営業日前までに知らせる。

## 11. 上限

| 項目 | 値 |
| --- | --- |
| 最低の額 | 国内の口座 1,000 円、国外 5,000 円相当（想定） |
| 1 件の振込 | 1 億円。超えるときは分けずに、経理の責任者が承認に加わる |
| 1 つの一括 | 5,000 件。超えたら複数に分ける |
| 口座 | 開発者 × 通貨に 1 つ |
| 再実行 | 1 か月に 1 回 |

## 12. セキュリティ

- 口座の変更は、[developer-accounts.md](developer-accounts.md) の役割の表（申し込みは経理も可、承認は 2 人）に従い、パスキーでの再確認が要る。変更の知らせは、持ち主と、変更の前の連絡先の両方に送る。計画外のリージョンの切り替えの後は、直近 30 日の変更をもう一度知らせ、3 日待ってから支払いを開ける（[disaster-recovery.md](../runbooks/disaster-recovery.md) の対処 10。2026-12-24 に足した）。
- 承認は人のパスキーだけ。作った人は承認できない。エージェントの身分は、一括の承認と実行の API を持たない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 口座の番号・税の書類は、提供者と金庫に置く。画面には末尾 4 桁だけを出す。

## 13. テスト

| 種類 | 内容 |
| --- | --- |
| DT-PAY-001・002・003 | 全行。3 倍ちょうど、14 日ちょうど、前の月が 0 円、残高が 1 円少ない |
| PROP-PAY-001 | どの失敗・時間切れ・再実行の列でも、1 つの期間に払いすぎない |
| PROP-PAY-002 | 保留が残る支払いは、`submitted` にならない |
| PROP-PAY-003 | 承認の後に中身を 1 つ変えると、実行できない |
| 暦 | 25 日が土日・祝日、年末年始、10 連休、月末が休業日 |
| 結合 | 合成の開発者 1,000 で 3 か月の締め。送金の模型で、時間切れ・不能・組戻し |
| 影の締め | 本番の最初の 2 回は、`ledger-ref` で同じ締めを計算し、1 円の差もないこと |

## 14. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E15 | `monthly-close` | 4.1 節、営業日の表 |
| E15 | `payout-batch-and-approval` | 4.2・4.3 節、DT-PAY-003 |
| E15 | `payout-holds` | 5 節、DT-PAY-001 |
| E15 | `negative-balance-and-writeoff` | ADR-0072 |
| E15 | `developer-statements` | 8 節 |
| E15 | `withholding` | 6 節、DT-PAY-002。L13 の後 |
| E15 | `held-funds-daily-report` | 9 節。L3 の前に作れる |

## 15. 未解決の問い

- 送金の提供者が、依頼の番号での照会と、実行した為替の率の返しを持つか。提供者の選定で確かめる。
- 国外の口座の最低の額は、送金の費用の見積もりの後に決める。

### 未決の問い（intent へ）

| 問い | 推奨 | 理由 |
| --- | --- | --- |
| L3・L13 の結論が遅れたとき、国内の開発者だけで先に公開するか | 国内だけで公開し、国外の開発者は無料のアプリだけにする | 両方を待つと、E9 と E10 が済んでも公開できない。ただし品ぞろえが減る |

L13 には「組戻しの時に、納付した源泉の額をどう扱うか」を足した（[intent.md](../intent.md)）。

## 16. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/payouts.md](data-model/payouts.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の性質と表駆動に PROP-PAY・DT-PAY を足す。5 節の E15 に「影の締めの 2 回が 0 円の差」を足す。

**runbooks**：`payout-failure.md`（計画）に、提供者の停止、途中で落ちた一括、口座の乗っ取り、期日の遅れの知らせを入れる。SLI に「期日までに着金した割合 99.9%」「見直しの日を過ぎた保留 0 件」を足す。定期作業に、毎月の締めと一括（経理）、毎年 10 月の営業日の表を足す。

**data-model**（`ledger`）

| 表 | 主な列と制約 |
| --- | --- |
| `close_periods` | `(yyyymm)` で一意、状態、照合の結果、締めた人 |
| `payout_batches` | `batch_id`、`yyyymm`、`run_kind`（最初・再実行）、`content_hash`、状態、作った人 |
| `payout_approvals` | `batch_id`、承認者、署名、`content_hash`。作った人は書けない |
| `payouts` | `(developer_id, currency, yyyymm, attempt)` で一意、開いている行は `(developer_id, currency)` で一意、額、源泉、規則の行、`request_ref`、状態、為替の写し |
| `payout_events` | 追記だけ |
| `payout_holds` | `payout_id`、理由のコード、付けた規則か人、`review_at`、外した 2 人 |
| `payout_accounts` | `developer_id`、提供者の参照、末尾 4 桁、名義の一致、`changed_at` |
| `withholding_rules` | 5 つの鍵、率、`valid`、`approval_ref` |
| `treaty_documents` | `developer_id`、種類、参照、期限、確かめた人 |
| `developer_statements` | `(developer_id, currency, yyyymm)` で一意、行のハッシュ |
| `business_days` | `(date)`、休業の理由 |
