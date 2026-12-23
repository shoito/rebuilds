# Billing and plans: Bitwarden

プラン、席の数え方、決済の代行とのつなぎ、支払いが止まった後の扱い。全体像は [README.md](README.md) にある。

請求の仕組みは、この題材の核ではない。ここで大事なのは 2 つだけである。**請求の都合で、パスワードを失わせないこと**と、**請求の仕組みを、保管庫に近づけないこと**。

| ADR | 決定 |
| --- | --- |
| [0067](../decisions/0067-plans-entitlements-and-seats.md) | 組織の機能だけを有料にする。守りは売らない。席は参加した人の期間の最大 |
| [0068](../decisions/0068-payment-provider-and-sales-channels.md) | 請求は決済の代行。S1 は組織の契約を Web だけで売る |
| [0069](../decisions/0069-behaviour-after-payment-stops.md) | 支払いが止まっても、閲覧・更新・書き出し・守りの操作は続ける |

## 1. 範囲

| 持つもの | 持たないもの（任せる領域） |
| --- | --- |
| プランと、使える機能・上限の値の持ち方 | 組織の人数やコレクションの上限の根拠（[ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md)、[capacity.md](capacity.md)） |
| 席の数え方 | 招待・参加・脱退の状態そのもの（[organizations-and-sharing.md](organizations-and-sharing.md)） |
| 契約の状態と、状態ごとにできること | 監査の種類と保持（[admin-and-audit.md](admin-and-audit.md)） |
| 決済の代行への送る項目と、照らし合わせ | 申し込みの画面の表示の法的な要件（[regulatory-compliance-japan.md](regulatory-compliance-japan.md)、L7） |

価格は決めない（P11）。例に出てくる額は、計算を見せるための仮の値である。

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-005 | 契約の状態の変化によるパスワードの喪失 0 件 |
| NFR-006 | 決済の代行へ渡す項目は、許可の一覧だけ |
| NFR-008 | 支払いが止まっていても、外した人への配布は 1 分以内に止まる |
| [ADR-0009](../decisions/0009-client-integrity-and-distribution.md) | 保管庫の画面に、外部のスクリプトを入れない |
| [intent](../intent.md) | L6・L7 の結論まで、本番で売らない |

## 3. 本家の形（確かめたこと）

どれも 2026-12-23 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 個人 | 無料は台数を限らない。有料は TOTP、添付、健康のレポート、緊急時のアクセスなどを足す | [Plans](https://bitwarden.com/help/password-manager-plans/)、[Pricing](https://bitwarden.com/pricing/) |
| 無料の共有 | 2 人まで、フォルダ 2 つまで | Plans |
| Teams と Enterprise | 記録、グループ、SCIM は Teams から。SSO、方針、組織の回復は Enterprise | Plans |
| 席 | 招待で自動に増える。上限を置ける。外しても減らない。月の途中の追加は日割り | [Manage subscription seats](https://bitwarden.com/help/manage-subscription-seats-in-your-organization/) |
| 止めた人（revoked） | 席を使わない | [Managing users](https://bitwarden.com/help/managing-users/) |
| 個人の解約 | 期間の終わりに無料へ戻る。項目は残る。TOTP の種は残るが、番号を作らない | [Cancel a subscription](https://bitwarden.com/help/cancel-a-subscription/) |
| 組織の失効 | クラウドは 7 日の猶予の後に無効。項目は残るが、所有者のほかは共有の項目を見られない | [Organization renewal](https://bitwarden.com/help/organization-renewal/) |
| 無効の後に、項目をいつまで持つか | 上の 2 ページに書かれていない | **未検証** |

違うこと：席は人数に合わせて自動で減る。支払いが止まっても、メンバーは共有の項目を読め、直せる。有料の個人のプランを S1 では持たない。

## 4. 設計

### 4.1 プランと使えるもの

P11 の推奨に沿った案である。範囲と価格は PM が決める。

| 名前 | `personal`（無料） | `team`（有料） |
| --- | --- | --- |
| 端末の数、項目の数 | 限らない（項目は 10,000 の上限） | 同じ |
| 2 段階のログイン、パスキー、回復コード、施錠 | あり | 同じ |
| 漏えい・使い回しの検査、暗号化した書き出し | あり | 同じ |
| `feature.sharing`（組織とコレクション） | なし | あり |
| `feature.org_recovery` | なし | あり |
| `feature.audit`、`feature.org_policies` | なし | あり |
| `limit.members.max` | — | 500 |
| 試しの期間 | — | 30 日（仮） |

- `personal` には期限も契約もない。だから、個人の保管庫が支払いで止まることはない。
- 値は `org_entitlements` に持ち、60 秒だけ手元に写す（[Slack の ADR-0032](../../../slack/docs/decisions/0032-plans-and-entitlements.md) の形）。
- 判定はサーバーだけが行う。守りの操作は、使える機能の判定を通さない。

### 4.2 契約の状態（DT-BILL-1）

表が正本で、図は要約である。状態を書くのは `transitionContract()` だけにする。

| 今 | 出来事 | 次 | 付いてくること |
| --- | --- | --- | --- |
| — | 組織を作る | `trialing` | 30 日。支払いの方法を求めない |
| `trialing` | 支払いの方法を登録し、最初の請求が成功 | `active` | |
| `trialing` | 30 日が過ぎた | `restricted` | 7 日前と当日に知らせる |
| `active` | 期間の請求が成功 | `active` | 席の最大を今の人数に戻す |
| `active` | 期間の請求が失敗 | `past_due` | 3・7・14 日目に再試行。所有者へ知らせる |
| `active` | 解約の予約があり、期間が終わる | `restricted` | 予約は、終わる直前まで取り消せる |
| `past_due` | 請求が成功 | `active` | 期間の起点は変えない |
| `past_due` | 14 日が過ぎた | `restricted` | 全部の所有者へ知らせる |
| `restricted` | 支払いが成功 | `active` | 新しい起点。止まっていた日は請求しない |
| `restricted` | 180 日が過ぎ、3 回の知らせを送れている | `ended` | コレクションの暗号文と鍵の包みを消す |
| `restricted` | 180 日が過ぎたが、知らせを送れていない | `restricted` | Ops が連絡先を調べる |
| どれか | 所有者が削除を求め、14 日の待ちが過ぎた | `ended` | 待ちの間は、どの所有者も取り消せる |
| `ended` | 何でも | `ended` | 新しい組織を作る |

```mermaid
stateDiagram-v2
    [*] --> trialing
    trialing --> active : 最初の支払い
    trialing --> restricted : 30 日
    active --> past_due : 請求の失敗
    past_due --> active : 支払い
    past_due --> restricted : 14 日
    active --> restricted : 解約の期間の終わり
    restricted --> active : 支払い
    restricted --> ended : 180 日と 3 回の知らせ
    active --> ended : 所有者の削除と 14 日
    ended --> [*]
```

- 日数は仮の値で、`billing.*` の設定に置く。
- チャージバックは「請求の失敗」と同じに扱う。

### 4.3 状態ごとにできること（DT-BILL-2）

| 操作 | `trialing`・`active`・`past_due` | `restricted` | `ended` |
| --- | --- | --- | --- |
| 閲覧、自動入力、同期の読み出し | できる | できる | できない（消えている） |
| 今ある項目の更新、削除、ゴミ箱から戻す | できる | できる | — |
| 書き出し | できる | できる | — |
| 新しい項目、コレクション、取り込み | できる | **止める**（402 `org_restricted`） | — |
| 招待、招待の受け入れ、止めた人を戻す | できる | **止める** | — |
| 今いるメンバーの役割と、コレクションの担当の変更 | できる | できる | — |
| メンバーを外す、端末の無効 | できる | できる | — |
| 鍵の世代の更新、指紋の照合 | できる | できる | — |
| 組織の回復 | できる | できる | — |
| 監査の閲覧と書き出し | できる | できる | 消える前に書き出す |
| 方針の変更 | できる | できる | — |
| 個人の保管庫 | 契約と関係なく使える | 同じ | 同じ |

- 止める行に当たった書き込みは、端末の列に残り、「組織の支払いが止まっているので、新しい項目を足せない」と出す。個人の保管庫へ移す提案は出さない。会社の項目が個人へ流れるからである。
- 役割と担当の変更を止めないのは、人を外す前に代わりの `manage` の人を決める必要があるからである（[ADR-0032](../decisions/0032-member-removal-and-staged-rekey.md)）。
- 競合の解決で「負けた値を残すための新しい項目」（[ADR-0007](../decisions/0007-encrypted-sync-and-conflicts.md) のパスキーの分割）が要るときは、`restricted` でも受ける。端末は、元の項目の ID を付けて送る。
- `ops.billing_enforcement_enabled` を切ると、どの契約も `restricted` と `ended` へ進まない。請求の側の障害で、大勢を止めないためである。

### 4.4 席の数え方（DT-BILL-3）

| 人の状態（名簿） | 席 |
| --- | --- |
| 招待した（`invited`）。まだ受けていない | 数えない |
| 招待を受けた（`accepted`）。指紋の照合を待っている | 数える |
| 参加している（`active`。役割によらない。回復の管理者も同じ） | 数える |
| 止めた、外した、照合が合わず塞がれた（`suspended`・`removed`・`blocked`） | 数えない |
| 複数のコレクションやグループにいる | 1 |
| 2 つの組織にいる | それぞれの組織で 1 |

- 期間ごとに `seat_max` を持つ。参加で人数が `seat_max` を超えたら、超えた分を残りの日数で日割りし、次の請求に足す。
- 期間の始めに、`seat_max` を今の人数にする。
- 管理者の置いた上限は 2 回確かめる。招待の時は「今の席と、受けていない招待の合計」で見て、超えるなら招待を拒む。参加の時は、同じトランザクションで今の席を見る。招待の後に上限を下げていれば、招待を受ける操作を「上限に達している」で止め、管理者へ知らせる。

### 4.5 決済の代行とのつなぎ

契約の申し込みから使えるまで。カードの番号は、本システムを通らない。

```mermaid
sequenceDiagram
    autonumber
    participant O as 組織の所有者
    participant B as billing のホスト
    participant A as account-api
    participant P as 決済の代行
    participant K as worker

    O->>B: team を申し込む
    B->>A: 組織と期間
    A->>A: 申し込みの行を先に書く
    A->>P: 内部の番号、席の数、期間
    P-->>B: 支払いのページの宛先
    B->>O: 代行のページへ移る
    O->>P: カードか、請求書の宛先
    P-->>A: 知らせ（中身は信じない）
    A->>A: 受け口に 1 回だけ入れる
    K->>P: 申し込みの番号で照会する
    P-->>K: 結果
    K->>A: DT-BILL-1 で状態を変える
    A-->>O: 使えるようになったことを知らせる
```

- 代行へ渡す項目：内部の番号、請求先の会社名・担当者名・メール・住所、席の数、期間、税の区分。この一覧を [ADR-0072](../decisions/0072-external-destination-register.md) の台帳に載せる。
- 毎日 03:00 に、全契約の状態、席、次の請求日を代行と照らす。違いは自動で直さず、チケットにする。`restricted` へ進める直前には、もう一度照会する。
- 代行の知らせが 1 時間来ないときは、照会だけで進める。

### 4.6 例：30 人の組織が、増え、払えなくなり、戻る

1 席 600 円・月（仮の値、税抜）。期間は毎月 1 日から。

| 日 | 出来事 | 人数 | `seat_max` | 請求 |
| --- | --- | --- | --- | --- |
| 2027-06-01 | 期間の始め | 30 | 30 | 30 × 600 = 18,000 円 |
| 06-16 | 5 人が参加 | 35 | 35 | 残り 15 日。5 × 600 × 15 ÷ 30 = 1,500 円を次に足す |
| 06-20 | 2 人が退職 | 33 | 35 | 返さない |
| 06-25 | 1 人が参加 | 34 | 35 | 足さない（最大を超えない） |
| 07-01 | 次の期間 | 34 | 34 | 34 × 600 ＋ 1,500 = 21,900 円。税 10% を足して 24,090 円 |

07-01 の請求が、カードの期限切れで失敗したとする。

```mermaid
gantt
    dateFormat YYYY-MM-DD
    axisFormat %y/%m/%d
    section 状態
    past_due（全部できる） :p1, 2027-07-01, 14d
    restricted（増やせない） :crit, p2, 2027-07-15, 180d
    ended（コレクションを消す） :milestone, p3, 2028-01-11, 0d
    section 知らせ
    再試行 3・7・14 日目 :n1, 2027-07-04, 11d
    60 日前 :milestone, n2, 2027-11-12, 0d
    30 日前 :milestone, n3, 2027-12-12, 0d
    7 日前 :milestone, n4, 2028-01-04, 0d
```

1. 7 月 15 日に `restricted` になる。34 人は、共有のパスワードを読み続けられる。
2. 7 月 20 日に 1 人が退職する。管理者はその人を外し、鍵の世代を上げ、変えるべきパスワードを変えて保存する。どれも通る。
3. 7 月 22 日に新しい社員を招待しようとして止まり、支払いの問題に気づく。カードを替えて払うと、数分で `active` になる。
4. 新しい起点は 7 月 22 日。7 月 15〜21 日の分は請求しない。7 月 1〜14 日の未払いの扱いは、払う前の画面に出す。

払わないままなら、2028-01-11 にコレクションが消える。個人の保管庫は残る。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 代行の停止 | 照会の失敗 | 新しい申し込みを待たせる。今の状態を変えない | 戻ったら照会 |
| 知らせの欠け、重複、順の入れ替わり | 日ごとの照らし合わせ | 照会した結果だけで決める | 自動 |
| 請求の側の広い障害で、失敗が急に増える | 1 時間の失敗が普段の 5 倍 | `ops.billing_enforcement_enabled` を切る | Ops が確かめて戻す |
| 災害の復旧で、契約の行が戻る | `restore_epoch` の手順 | 全契約を代行へ照会してから、状態の処理を始める | 自動 |
| 所有者が 1 人で、退職した | 知らせの不達 | `ended` へ進めない | サポートが契約書類で確かめ、請求先だけを替える。中身への権限は渡さない |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 1 組織の席 | 500 | [ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| 1 人が作れる試しの組織 | 同時に 1 つ | 試しの期間の使い回しを防ぐ |
| 代行への照会 | 契約 2,000 件を 1 日 1 回、毎秒 5 件で約 7 分 | [README.md](README.md) の 2 節の S1 |

## 7. セキュリティ

- 代行のスクリプトは、保管庫のホスト、拡張、アプリに入れない。契約のホストは、保管庫の Cookie とセッションを受けない。別に、解錠を伴わないログインで入る。
- 代行が破られて分かるのは、会社名、担当者、席の数、支払いの状態まで。メンバーと項目は分からない。
- 契約の乗っ取り：請求先のメールを替える操作は、所有者の全員に知らせる。請求先の担当者は、保管庫の権限を持たない。
- 悪いサーバーが嘘の `restricted` を返しても、増やす操作が止まるだけで、読めなくならない。

## 8. テスト

- 表駆動：DT-BILL-1 の全部の組（表にない組は拒む）、DT-BILL-2、DT-BILL-3。
- PROP-BILL-1：任意の参加と脱退の列で、請求の席が素直な計算と一致する。
- PROP-BILL-2：任意の状態の列で、`ended` の前の項目が読め、更新が通る。
- PROP-BILL-3：3 回の知らせの記録なしに `ended` にならない。
- 障害の注入：知らせの重複・逆順・欠け、照会の時間切れ。
- 通信の検査：代行へ送る項目が、許可の一覧と一致する。

## 9. Story の候補

| Story | Epic |
| --- | --- |
| `plans-and-billing`：プラン、契約の状態、代行 | E12 |
| `seat-counting`：DT-BILL-3 と日割り | E12 |
| `restricted-mode`：DT-BILL-2 と、クライアントの表示 | E12（E8 の書き込みの判定に足す） |
| `billing-reconciliation`：毎日の照らし合わせ | E12 |
| `final-confirmation-screen`：申し込みの最終の画面（L7 の後） | E12 |
| `store-billing-inquiry`：Apple への問い合わせ | E6 |
| `family-plan`：家族向けと、アプリ内の購入 | MVP の後 |

## 10. 未解決の問い

- 決済の代行の選定。条件：日本円、カードと銀行振込、こちらの番号での照会、支払いのページを代行が持つこと。
- 代行の請求書が日本の要件を満たすか。税務の確認が要る。
- 無料の個人のアプリと組織の契約を、1 つの iOS アプリで扱えるか（**未検証**）。

### 未決の問い（intent へ）

1. **P11 に足す**：S1 で個人・家族の有料のプランを売るか。推奨は、売らない（無料の `personal` と有料の `team` だけ）。売るなら、アプリ内の購入の対応が E6 と E12 に入る。
2. **新しい P**：払わない組織の共有の項目を、いつ消すか。推奨は、180 日と 3 回の知らせの後。消さずに持ち続けると、本人が忘れた暗号文と名簿を預かり続ける。

## 11. quality.md・runbooks・data-model への項目

- quality.md：DT-BILL-1〜3、PROP-BILL-1〜3。E12 の終わりの条件に「`restricted` で退職者を外し、鍵を替えられる」。
- runbooks：`billing-provider-outage.md`（計画、E12）。README の 2 節に `ops.billing_enforcement_enabled`。
- data-model：
  - `org_contracts`：組織、プラン、状態、期間の始めと終わり、`billing_source`、代行の番号、解約の予約、`restricted_at`
  - `org_contract_transitions`：前、後、出来事、時刻（追記だけ）
  - `org_seat_periods`：組織、期間、`seat_max`、足した席と日割りの元
  - `org_entitlements`：機能と上限、上書きの理由と期限
  - `billing_webhook_inbox`：代行、イベントの ID（一意）、受けた時刻、処理した時刻
  - `contract_notices`：種類、宛先の役割、送った時刻、届いたか
