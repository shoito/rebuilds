# Review pipeline: App Store

審査の遷移、自動の承認の条件、待ち行列、指針のバージョン、審査員の画面、揃った判断、急ぎ、異議を決める。全体像は [README.md](README.md) にある。土台は [ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md) で、だれが何を決めるか（DT-REV-002）はそこにある。

| 対象 | 決定 |
| --- | --- |
| 遷移の書き方と、人の決定の証拠 | [ADR-0026](../decisions/0026-submission-transitions-and-signed-decisions.md) |
| 自動の承認の条件 | [ADR-0027](../decisions/0027-auto-approval-conditions.md) |
| 待ち行列の順と割り当て | [ADR-0028](../decisions/0028-review-queue-order-and-assignment.md) |
| 二重の審査、過去の例、異議 | [ADR-0029](../decisions/0029-double-review-precedents-and-appeals.md) |

## 1. 範囲

この領域が持つもの：提出の状態と遷移、決定の記録、待ち行列、指針と例、審査員の画面、二重の審査、急ぎ、却下への異議。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 検査と所見 | [automated-analysis.md](automated-analysis.md) |
| 提出の写し、再審査の級、公開の条件 | [app-catalog-and-submission.md](app-catalog-and-submission.md) |
| 公開した後の停止と、その異議 | [enforcement.md](enforcement.md) |
| 開発者のアカウントの制限と、その異議 | [developer-accounts.md](developer-accounts.md) |
| 基準の審査だけの道、ほかのストアとのやり取り | [openness.md](openness.md) |
| 指針の本文（方針の中身） | PM と T&S。ここではバージョンの持ち方だけを決める |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-005（承認のないビルドへの署名 0 件） | 人の決定にパスキーの署名を付け、`signing-service` が確かめる |
| NFR-006（50% を 24 時間、90% を 48 時間） | 期限の早い順、種類ごとの時間（5 節） |
| NFR-016（審査の RTO 8 時間） | 止まっている間の時間を、期限から除かない。見える形で遅れを知らせる |
| NFR-017（アクセシビリティ） | 審査員の画面をキーだけで使える |
| K5（食い違い 5% 以下） | 二重の審査（7 節） |

## 3. 本家の形（確かめたこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 時間 | 50% 以上を 24 時間以内、90% を 48 時間以内。出した順に審査するとは限らない | [App Review](https://developer.apple.com/distribute/app-review/)、[Overview](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/overview-of-submitting-for-review/) |
| 直っていない問題の理由 | 平均で 40% 以上が、2.1（完成していること）に関わる | App Review（同上） |
| 規模（2025 年） | 審査 9,100,620、却下 2,093,244、却下の後の承認 387,087 | [透明性の報告](https://www.apple.com/legal/app-store/transparency/2025/) |
| 却下の内訳（2025 年） | 性能 1,354,418、法令 495,673、デザイン 415,532、事業 283,820、安全 151,159 | 同上 |
| 急ぎ | 重い不具合の直しと、催しに合わせた公開。空きと需要に応じて受ける | [Request an expedited review](https://developer.apple.com/help/app-review/after-submitting-for-review/request-expedited-review) |
| 不具合の直しの先送り | 前に承認されたアプリの更新で、法令と安全に関わらなければ、次の更新で直すと答えて通せる。先送りした問題は、もう一度は先送りできない | [Bug Fix Submission](https://developer.apple.com/help/app-review/after-submitting-for-review/bug-fix-submissions) |
| 異議 | 却下 1 件に 1 回。App Review Board が見る。直して出し直したときは、異議を出さない | [Appeal](https://developer.apple.com/help/app-review/after-submitting-for-review/appeal-to-the-app-review-board) |
| 提出の状態 | 提出・項目・アプリの 3 つの層に、それぞれ状態がある | [Statuses](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-submission-statuses/) |
| 人の審査（欧州向けの報告） | すべてのアプリと更新が、人の審査を受ける。審査の担当は 500 人を超える | [DSA の危険の評価の報告（2025-11）](https://www.apple.com/legal/dsa/20251119_app-store_risk-assessment-report_non-confidential.pdf)、[同（2024-12）](https://www.apple.com/legal/dsa/20241212_app-store_risk-assessment-report_non-confidential.pdf)。日本でも同じかは**未検証** |
| 1 件の時間、日本での自動と人の割合、二重の審査の有無、異議の答えの期限 | — | **未検証** |

危険の低い更新を人を通さずに承認すること（P2）は、欧州向けの報告にある本家の形と違う。違いを引き受ける条件が、6 節の DT-REV-003 である。

## 4. 遷移（DT-REV-001）

この表が正本である。遷移はすべて `transitionSubmission()` が書き、`review_events` に 1 行足す。表にない組み合わせは拒む。

| 番号 | 今 | 出来事 | だれが | 条件 | 次 |
| --- | --- | --- | --- | --- | --- |
| T01 | — | 提出 | 開発者 | `submit` が開いている。同じ種類の開いた提出がない | `submitted` |
| T02 | `submitted` | 検査を始める | Worker | ビルドの事実がそろった | `auto_checking` |
| T03 | `auto_checking` | 形式の不備 | 自動 | C1・C2 の `finding` | `returned` |
| T04 | `auto_checking` | 既知のマルウェアと完全に一致 | 自動 | C3 の `finding` | `held` |
| T05 | `auto_checking` | 検査が終わる | 自動 | DT-REV-003 をすべて満たす。`ops.auto_approval_enabled` が開いている | `approved` |
| T06 | `auto_checking` | 検査が終わる、2 時間たつ | 自動 | T03〜T05 に当たらない | `queued` |
| T07 | `queued` | 次の 1 件を求める | 審査員 | 技能が合い、利害の関わりがない | `in_review` |
| T08 | `in_review` | 借りが切れる、手放す | Worker、審査員 | 手放すときは理由を書く | `queued`（元の `due_at`） |
| T09 | `in_review` | 尋ねる | 審査員 | 質問と、足りないものを書く | `needs_info` |
| T10 | `needs_info` | 返事 | 開発者 | 同じ審査員が 4 時間以内に戻れる | `in_review` |
| T11 | `needs_info` | 返事 | 開発者 | 同じ審査員が戻れない | `queued`（元の `due_at` に、待った時間を足す） |
| T12 | `needs_info` | 14 日たつ | Worker | 7 日と 13 日に知らせた | `withdrawn`（返事なし） |
| T13 | `in_review` | 承認 | 審査員 | 人の決定の行と、パスキーの署名 | `approved` |
| T14 | `in_review` | 却下 | 審査員 | 同上。条の番号と根拠が 1 つ以上 | `rejected` |
| T15 | `queued`・`in_review`・`needs_info` | 新しい型で、既知のマルウェアと一致 | 自動 | C3 の `finding` | `held` |
| T16 | `held` | 引き受ける | セキュリティの技能の審査員 | 4 時間以内（DT-REV-004） | `in_review` |
| T17 | 終わりでない状態のすべて | 取り下げ | 開発者 | `held` からの取り下げでも、所見と案件は残る | `withdrawn` |
| T18 | 終わりでない状態のすべて | 開発者の契約の終わり | Worker | `account_terminated` | `withdrawn`（制限） |

状態のつながりの要約を示す。取り下げ（T17・T18）は省いた。

```mermaid
stateDiagram-v2
    [*] --> submitted
    submitted --> auto_checking
    auto_checking --> returned: T03 形式の不備
    auto_checking --> held: T04 完全な一致
    auto_checking --> approved: T05 自動の承認
    auto_checking --> queued: T06
    queued --> in_review: T07
    in_review --> queued: T08 借りが切れる
    in_review --> needs_info: T09
    needs_info --> in_review: T10
    needs_info --> queued: T11
    in_review --> approved: T13
    in_review --> rejected: T14
    queued --> held: T15
    held --> in_review: T16
```

- ADR-0004 の図は要約で、T08・T11・T12・T15・T18 がない。この表で足した。
- 終わりの状態は `approved`・`rejected`・`returned`・`withdrawn` の 4 つ。終わった提出は動かない。直しは新しい提出で、`previous_submission_id` でつなぐ。
- `submission_hold` と `account_suspended` の間は、`queued` に置いたまま渡さない。時計は止めず、開発者に理由を示す。
- 譲渡の審査（[ADR-0016](../decisions/0016-app-transfer-and-ownership-periods.md)）も、同じ表を通る提出の 1 種類にする。必ず人が見る。
- 承認を後から無効にすることは、遷移ではない。`decision_annotations` に「無効」の行を足す。公開中のものへの扱いは DT-APP-002 が決める。

### 4.1 `scope` の組み合わせ（DT-REV-005）

審査員は、`baseline` と `listing` を別々に決める（[ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md)）。提出の状態は次のとおりにする。

| 求めた道 | `baseline` | `listing` | 提出の状態 | できること |
| --- | --- | --- | --- | --- |
| このストア | 承認 | 承認 | `approved` | 署名と掲載 |
| このストア | 承認 | 却下 | `rejected` | 掲載しない。開発者が求めれば、基準だけの提出に写して使える |
| このストア | 却下 | 見ない | `rejected` | どの道にも出せない |
| ほかのストアだけ | 承認 | 求めない | `approved` | 署名だけ |
| ほかのストアだけ | 却下 | 求めない | `rejected` | 出せない |

- `baseline` の却下に使える条は、`scope` が `baseline` の条だけである。掲載の条を理由に、基準で落とせない。画面が選ばせず、DB の制約でも拒む。

## 5. 待ち行列（DT-REV-004）

期限の早い順に、システムが 1 件ずつ渡す（[ADR-0028](../decisions/0028-review-queue-order-and-assignment.md)）。

| 種類 | `due_at` | 認める人 | 上限 |
| --- | --- | --- | --- |
| 仮の保留（`held`） | 4 時間 | 自動 | なし |
| 安全の直し | 4 時間。どれよりも先に渡す | T&S の担当 | なし |
| 公開中のアプリの重い不具合の直し | 12 時間 | 審査の担当 | 催しと合わせて、その日の人の審査の 10% |
| 催しに合わせた公開 | 24 時間 | 審査の担当 | 同上 |
| 新しいアプリ、R2 の更新 | 48 時間 | — | 開発者ごとに同時 10 件 |
| 掲載情報だけ（R1） | 24 時間 | — | 同上 |
| 譲渡 | 72 時間 | — | — |

- 自動で承認したものの後からの見直し（10%）は 72 時間、二重の審査（5%）は 72 時間で、別の列にする。人の時間の配分を決めて渡し、上の列が混んでもなくさない。
- 安全の直しと認めた提出には、決定に `safety_fix` の印を付ける。段階の進め方と、混んだときに遅らせないことは、[distribution.md](distribution.md) がこの印で決める。
- 急ぎを頼めるのは、1 つのアプリで 90 日に 2 回までにする。認めなかったときは、回数に数えない。
- 安全の直しかどうかは、開発者の言い分だけで決めない。案件か、脆弱性の番号か、再現の手順を見る。

### 5.1 時計

| 時計 | 始まり | 終わり | 使い道 |
| --- | --- | --- | --- |
| 全体の時間 | 提出 | 最初の `approved`・`rejected`・`returned` | 公開する |
| ストアの時間 | 同じ | 同じ。`needs_info` の時間を引く | NFR-006 の判定 |
| 人の時間 | `in_review` に入る | 出る | 人数の見積もり |

- `withdrawn` は、分布から外して件数を別に示す。
- **自動の承認と、人の審査を分けて示す。** 混ぜた数字だけでは、待っている人が見えない。

### 5.2 例：何人いれば間に合うか

仕事の量をちょうどこなす人数は約 92 人だが、余裕がない。[README.md](README.md) の 2.1 節は、下の試算から 104 人（想定）を使う。

- 必要な審査：1 か月に（1.8 万 ＋ 0.12 万）× 1.15 ＝ 22,080 回。
- 92 人の力：92 × 120 時間 ÷ 0.5 時間 ＝ 22,080 回。使う割合は 100% で、少しの集中でも列が縮まらない。

提出の揺れ（週で ±10%、日で ±15%）、週末は平日の 35%、1 年に 4 週のピーク（1.2 倍）、審査員の週末の出勤を平日の 30% と置き、1 年を 20 回ためした。どれも想定である。

| 審査員 | 人が見た分のうち、24 時間以内 | 同 48 時間以内 | 自動の 40% を含めた 48 時間以内 |
| --- | --- | --- | --- |
| 92 | 18% | 28% | 57% |
| 96 | 47% | 64% | 79% |
| 100 | 78% | 89% | 94% |
| **104** | **91%** | **96%** | **98%** |
| 108 | 96% | 98% | 99% |

- **S1 は 104 人で見積もる**（92 人より 12 人、月 約 960 万円多い）。100 人は、全体の数字では NFR-006 を満たすが、人が見た分の 90% には届かず、悪い年には 70% まで落ちた。
- このためし方は、技能の分かれ、病欠、1 件の時間の散らばりを含まない。実際はもう少し要る。`review-triage-poc` の実測で置き直す。
- P2 で自動の承認を使わないと決まれば、同じ余裕（約 13%）を見て 約 163 人になる。

## 6. 自動の承認の条件（DT-REV-003）

**全部を満たすときだけ**、T05 に進む。1 つでも欠けるか、分からなければ人へ回す。値は想定で、`review-triage-poc` で決める。使うのは、影の評価を 3 か月通してからである（P2。2026-12-23 に PM が決定）。

| 番号 | 条件 |
| --- | --- |
| M0 | 番号のほかは、前に人が承認したビルドと同じ（`content_tree_hash` が一致）。このときは M5・M6 を見なくてよい |
| M1 | 公開中のアプリの更新である。新しいアプリ、譲渡、基準だけの道の最初の提出ではない |
| M2 | 新しい権限、新しい種類の購入、新しい支払いの道、申告の行の追加・変更がない |
| M3 | 年齢の区分、名前、アイコン、分類、データの扱いの表示が変わっていない |
| M4 | 検査に、人へ回す `finding` と `inconclusive` がない（DT-ANL-001） |
| M5 | 最後に人が見たビルドと比べて、変わった関数が 10% 以下。新しい通信の先と、新しいネイティブの部品がない |
| M6 | 最後に人が見てから、90 日以内で、自動の承認が続けて 10 回まで |
| M7 | 開発者の登録から 180 日以上。直近 5 回の決定に却下がなく、1 年の間に安全の条での却下と措置がない |
| M8 | 譲渡・復旧・`owner` の交代から 90 日を過ぎている |
| M9 | 子ども向けの分類、金融、賭け事、医療のどれでもない |
| M10 | 開いている案件がない。直近 7 日の通報が、いつもの 3 倍を超えていない |

- 掲載情報だけの提出は、説明・検索の言葉・画面の写しだけの変更で、C9（似たアプリ）と C12 に当たらず、M7〜M10 を満たすときに、自動で承認できる。
- 自動で承認したものの 10% を、後から人が見る。選ばれた更新は、段階のリリースを 5% で待たせる（[ADR-0027](../decisions/0027-auto-approval-conditions.md)）。「待たせる」は、A0 の行を置いて外す形にする。対象は `review-service` の外の部品（[automated-analysis.md](automated-analysis.md) の見直しの選択）が選ぶ。承認した側が、見られるものを選べないようにするため。
- `ops.auto_approval_enabled` を閉じると、T05 は起きず、すべて T06 になる。104 人では追いつかないので、`review-backlog` の手順を同時に始める。

## 7. 揃った判断

### 7.1 指針のバージョン

- 指針は `guideline_clauses`（条の番号、バージョン、`scope`、本文、有効の日）に置く。決定は、必ず条とバージョンを指す。
- 提出には、**送った時に有効なバージョン**を当てる。待っている間に変わった決まりで落とさない。
- 新しいバージョンは、30 日前に知らせる。法令と安全に関わる条だけは、`immediate` の印を付けて、待っている提出にも当てられる。印を付けるのは、T&S の責任者と法務である。
- 条を変えるときは、過去の決定から 50 件を選び、新しい条での結論を 2 人が別々に出す。食い違いが 10% を超えたら、本文を直してから出す。

### 7.2 審査員の画面

1 件の審査で、見る順を決める。先に自分の目で見てから、機械の印を見る。

1. 提出の写し：前の承認との差分、開発者の説明、申告、審査用のアカウント。
2. 端末の画面：隔離した端末を遠くから操作する。審査員の手元の機械にアプリを入れない。
3. 所見：`finding` と `inconclusive`。根拠の画面へ飛べる。
4. 似たアプリの並べた表示、近い例を 3 件まで。
5. 機械の下書き：「機械の下書き」と示す。審査員が、自分の所見を 1 つ以上書いた後に開く。
6. 決定：`scope` ごとの結果、条、根拠、開発者への文。最後にパスキー。

- 却下の文には、条の番号、起きたこと、起きた場所（画面、手順）、直し方の例を必ず入れる。ひな形だけの文は送れない。
- 見つけた違反は、最初の 1 つで止めず、その回に見えたものをまとめて知らせる。1 つずつ落とすと、開発者は何度も出し直すことになる。
- 審査員の名前は、開発者に出さない。担当の番号だけを示す。

### 7.3 二重の審査と例

- 決まりは [ADR-0029](../decisions/0029-double-review-precedents-and-appeals.md)。S1 では、1.8 万件の 5% で月 900 件になる。
- 食い違いは、`scope` ごとの結果と、使った条の両方で測る。K5 は結果の食い違い、条ごとの 10% は条の食い違いで判定する。
- 審査員ごとの率も出すが、個人の評価に直接は使わない。使うと、2 人目が 1 人目に合わせようとする。

## 8. 却下から異議まで

### 8.1 異議の状態

```mermaid
stateDiagram-v2
    [*] --> filed: 30 日以内に 1 回
    filed --> assigned: 関わっていない人
    assigned --> answered: 3 営業日以内に最初の答え
    answered --> upheld: 維持
    answered --> overturned: 取り消し
    answered --> policy_review: 指針の見直しへ
    policy_review --> upheld
    policy_review --> overturned
    filed --> settled: 直した提出が承認された
    assigned --> settled
    upheld --> [*]
    overturned --> [*]
    settled --> [*]
```

- `policy_review` は 10 営業日まで。過ぎたら、審査の責任者が今の条で決める。
- `overturned` は、同じ写しの新しい提出を `in_review` で作る。担当は異議を見た人である。人の決定なので、`approved` にも署名が要る。
- 異議の相手が見つからない（少ない技能の 2 人とも関わった）ときは、審査の責任者が見る。

### 8.2 例：誤った却下が戻るまで

| 日時 | 出来事 |
| --- | --- |
| 月 9:00 | 家計のアプリの更新を提出。M9（金融）で人へ |
| 火 11:00 | 審査員 A が、条 5.1（権限の使い道）で却下。全体の時間 26 時間 |
| 火 13:00 | 開発者が異議。「写真の権限は、領収の読み取りに使う。手順は 3 枚目の画面」 |
| 火 13:05 | 担当を割り当て。A は外れる。A の決定を二重の審査で見ていた B も外れ、C になる |
| 水 16:00 | C が手順どおりに動かし、使い道を確かめる。`overturned` |
| 水 16:01 | 同じ写しの新しい提出が、C の担当で始まる。残りの項目を見る |
| 水 16:40 | C がパスキーで承認。署名は、新しい提出の ID と、同じハッシュに付く |
| 木 | 条 5.1 の例に「領収の読み取りの写真の権限」を足す。責任者が選ぶ |

- 元の却下の行はそのまま残り、「取り消された」の印の行が付く。開発者の履歴（M7）では、取り消された却下を数えない。

### 8.3 不具合の直しでの先送り

- 更新で見つかった違反が前からあり、法令と安全に関わらなければ、審査員は「先送りして通す」を選べる。開発者が同意したら承認し、`deferred_issues` に条と期限（次の提出）を残す。
- 先送りした問題は、次の提出でもう一度は先送りできない。
- 先送りの残っているアプリは、自動の承認にならない。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `review-service` が止まる | 監視 | 提出は受けて `submitted` で待つ。公開中のアプリは変わらない | RTO 8 時間（NFR-016）。戻ったら期限の順に |
| 待ち行列が伸びる | 48 時間を超える見込みが 10% | 不具合と催しの急ぎの受け付けを止め、今の待ち時間を公開する | 人を足す。**条件を緩めて自動の承認を増やさない** |
| 自動の承認が、悪い更新を通した | 後からの見直し、案件 | `ops.auto_approval_enabled` を閉じる。同じ条件で通った更新を全部見直す | 条件を直し、影の評価からやり直す |
| 審査員のアカウントの乗っ取り | 変わった動き、本人の届け出 | 公開鍵を一覧から外す。すぐに効く | その人の直近の承認を、別の人が全部見直す |
| パスキーの仕組みの障害 | 失敗の率 | 承認と却下を止める。所見は書ける | 署名のない決定の道は作らない |

## 10. 上限とセキュリティ

| 対象 | 値（想定） |
| --- | --- |
| 1 件の担当の借り | 45 分。操作していれば延び、最長 4 時間 |
| 1 人が同時に持てる提出 | 3（うち `needs_info` の返事待ちは数えない） |
| 却下の根拠の画像 | 1 件 20 枚 |
| 決定と根拠を持つ期間 | 決定の行は消さない。根拠の画像とバンドルは [security-and-operations.md](security-and-operations.md) の 4.6 節の表 |

- **利害の関わり**：審査員は、関わりのある会社を届け出る。その提出は渡らない。自社のアプリは、担当に自社だと示さない。
- 審査員は、決めた提出と、自分に渡った提出だけを見られる。検索して開くのは、責任者と監査だけ。見た記録を残す。
- 開発者の文と、アプリの中の文は、画面で文字として出す。機械の下書きを作るエージェントは、読むだけの権限で動く（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 異議・通報・開発者の返事に付くファイルも、信用しないファイルとして `analysis-prod` で開き、作り直したものだけを見せる。

## 11. テスト

- 決定表：DT-REV-001（状態 × 出来事の全組み合わせ）、DT-REV-002（ADR-0004）、DT-REV-003（条件を 1 つずつ欠けさせる・不明にする）、DT-REV-004、DT-REV-005。
- 性質：
  - PROP-REV-001・002（ADR-0004）：却下と、新しいアプリの承認には、必ず人の決定がある。
  - PROP-REV-003：1 つの提出に、決定は高々 1 つ（`scope` ごと）。
  - PROP-REV-004：決定した提出のハッシュは、署名したハッシュと一致する。
  - PROP-REV-005：条件の入力を 1 つでも不明にすると、人へ回る。
  - PROP-REV-006：人の審査なしに続けて通る更新は、10 回を超えない。
  - PROP-REV-007：同じ技能の中では、渡す順が `due_at` の順と一致する。安全の直しは先頭になる。
  - PROP-REV-008：異議を決めた人は、元の決定にも二重の審査にもいない。
  - PROP-REV-009：1 つの却下に、異議は高々 1 つ。
  - PROP-REV-010：取り消しの後も、元の却下の行は変わらない。
- 並行：承認と取り下げ、借りの切れと決定、2 人の同時の決定を重ねる。
- 評価の集まり：信用を貯めてから悪さをする列、譲渡の後、小さな変化の積み重ね。

## 12. Story の候補と未解決の問い

| Epic | Story | 受け入れの要点 |
| --- | --- | --- |
| E5 | `review-triage-poc` | 1 件の時間の分布、自動の割合、5.2 節のためし直し |
| E5 | `submission-state-machine` | DT-REV-001、DB の制約、PROP-REV-001〜004 |
| E5 | `reviewer-console` | 7.2 節の順、キーの操作、遠くからの端末 |
| E5 | `guideline-versions-and-precedents` | 送った時のバージョン、`immediate` |
| E5 | `double-review-sampling` | 2 人目に何も見せない、条ごとの判定 |
| E5 | `expedite-and-appeal` | DT-REV-004 の上限、8.2 の例 |
| E5 | `review-queue-and-clocks` | 2 つの時計、自動と人を分けた計測 |
| E5 | `auto-approval-shadow` | DT-REV-003、3 か月の影の評価。P2 の後に開く |
| E6 | `reviewer-decision-signatures` | `signing-service` での確かめ、審査員の鍵の一覧 |

### 未決の問い（intent へ）

- **P3 の材料**：審査の時間を公開するときは、自動の承認と人の審査を分けて示すことを勧める。混ぜると、人が見る分の 83% が間に合うだけで、全体の 90% を満たす。
- **P2 の材料**：余裕を見ると、自動の承認を使う場合 104 人、使わない場合 約 163 人で、差は 約 59 人になる（想定）。

どちらも新しい問いではなく、今ある P2・P3 の材料である。

### この領域で決めるもの

| 項目 | 決め方 | 期限 |
| --- | --- | --- |
| DT-REV-003 の値（10%、90 日、10 回、180 日） | `review-triage-poc` と 3 か月の影の評価 | E5 の承認の前と、影の評価の後 |
| 夜間と休日の審査の人数 | 提出の時間の分布の実測 | E5 の承認の前 |

## 13. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/review.md](data-model/review.md)と [data-model/apps-and-submissions.md](data-model/apps-and-submissions.md) に移した。下の表の案は、提案の記録である。

**quality.md**

- C 審査の重点に、DT-REV-003〜005 と PROP-REV-003〜010 を足す。
- 本番の判定の基準に「人が見た提出の 48 時間以内の割合（90%）」を足す。
- 「自動で承認したものの後からの見直しで、安全の条の違反が 1 件でも出たら自動の承認を閉じる」を足す。

**runbooks**

- 審査の時間の SLI を「ストアの時間」で測ることと、自動・人の 2 本に分けることを書く。
- `review-backlog.md`（計画）に、急ぎの受け付けの止め方、待ち時間の公開、人の足し方、条件を緩めないことを入れる。
- 計画の手順に `reviewer-key-compromise.md` を足す。
- 定期作業に、異議の取り消しの率と条ごとの食い違いの見直し（毎週）、審査員の公開鍵の一覧の棚卸し（毎月）を足す。

**data-model**（`catalog`）

| 表 | 主な列 |
| --- | --- |
| `submissions`（状態の列） | `state`、`row_version`、`due_at`、`next_action_at`、`queue_class`、`guideline_set_version`、`previous_submission_id`、借りている人と期限 |
| `review_events` | `submission_id`、遷移の番号、前と後、だれが、日時、理由 |
| `review_decisions` | `submission_id`、`scope`、結果、`safety_fix`、自動か人か、決めた人、条とバージョン、写しのハッシュ、署名、規則のバージョン。人の必須の CHECK |
| `decision_annotations` | 決定の ID、種類（取り消された・無効・先送り）、根拠 |
| `review_evidence` | 決定か所見の ID、画面・手順、ハッシュ |
| `guideline_clauses` | 条、バージョン、`scope`、本文、有効の日、`immediate` |
| `precedents` | 条、バージョン、論点、結論、元の決定、状態（有効・確かめ待ち） |
| `second_reviews` | 決定の ID、2 人目、結果、条、責任者の選んだ結論 |
| `appeals` | 対象の種類と ID（一意。審査の決定、措置、アカウントの制限、順位の措置）、状態、担当、最初の答えの期限、結果 |
| `reviewer_profiles` | 技能、利害の届け出、公開鍵（正本は `signing-prod`） |
| `deferred_issues` | `app_id`、条、先送りした提出、直した提出 |
