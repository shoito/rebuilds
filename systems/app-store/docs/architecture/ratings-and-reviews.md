# Ratings and reviews: App Store

評価、レビュー、開発者の返信、不正の検出、数え直し、I0〜I3 の措置の設計。全体像は [README.md](README.md) にある。原則は [ADR-0011](../decisions/0011-search-ranking-and-review-integrity.md) で決めた。この文書は、イベントと判断の分け方（[ADR-0083](../decisions/0083-integrity-events-decisions-and-recount.md)）、表示する平均（[ADR-0084](../decisions/0084-displayed-rating-and-reset.md)）、文の扱い（[ADR-0085](../decisions/0085-review-text-moderation-and-reviewer-identity.md)）に落とす。

## 1. 範囲

持つもの：

- 評価とレビューを書く・直す・消す、開発者の返信、通報
- 数えるイベントの記録、`counted`・`held`・`excluded` の判断、数え直し
- 表示する平均と、順位に渡す平均
- I0〜I3 の措置の記録と異議

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 順位の式、ランキングの計算、寄与の上限値 | [search-and-ranking.md](search-and-ranking.md)、[ADR-0081](../decisions/0081-charts-window-and-contribution-caps.md) |
| 開発者の停止、A0〜A6 | `enforcement`、`developer-accounts` |
| アカウントの作成時の不正、端末の番号の作り方 | `device-contract`、`purchases-and-entitlements` |
| 返金を悪用する人の扱い | `refunds-and-notifications` |
| 法令の上の申し出の窓口と期限の値 | `compliance-japan`（法務の L8・L11） |

## 2. 要件

| ID | 要件 |
| --- | --- |
| REQ-RAT-001 | そのアプリを入手したことのあるアカウントだけが書ける。1 アカウントは 1 アプリに 1 件で、直せる |
| REQ-RAT-002 | 低い評価を、低いという理由で消さない・数えないことをしない |
| REQ-RAT-003 | 数えるかどうかの規則は、星の数と文の感情を入力にしない |
| REQ-RAT-004 | 判断を変えたら数え直せる。いつの規則で数えたかを言える |
| REQ-RAT-005 | `held` は 72 時間以内に決める |
| REQ-RAT-006 | 正しい評価を除く率を 1% 以下にする（[quality.md](../quality.md) の E16） |
| REQ-RAT-007 | 文を消すときは、理由の一覧から人が選び、書いた人に理由と異議の経路を示す |
| REQ-RAT-008 | レビューから、その人の使うほかのアプリをたどれない |
| REQ-RAT-009 | 評価を依頼する画面は OS 標準のダイアログだけで、365 日に 3 回まで |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 評価 | 1〜5。まとめの評価は国ごと。新しく書くと前のものと入れ替わる | [Ratings and reviews overview](https://developer.apple.com/help/app-store-connect/monitor-ratings-and-reviews/ratings-and-reviews-overview/) |
| 数え直し | 新しいバージョンの公開時にできる。文は消えない。最近数え直したことをページに示す。回数の上限は書いていない | 同上、[Ratings, reviews, and responses](https://developer.apple.com/app-store/ratings-and-reviews/) |
| 返信 | 1 つのレビューに 1 つ。いつでも直せる。書いた人に通知が届く | 同上 |
| 評価を依頼する画面 | 365 日に 3 回まで | 同上 |
| 通報 | 不快なもの、迷惑なもの、規約違反を通報できる。書いた人には、通報されたことを通知しない | 同上 |
| 書ける人、公開までの遅れ | 入手した登録の利用者だけ。どの評価とレビューも、公開前に遅れを置く。迷惑な投稿、汚い言葉、似た投稿を機械で調べる | [DSA の危険の評価の報告（2024-12）](https://www.apple.com/legal/dsa/20241212_app-store_risk-assessment-report_non-confidential.pdf)（欧州向け。日本でも同じかは**未検証**） |
| 禁止 | 報酬付き・選り分けた・偽の評価で順位を上げること。評価を機能の条件にすること | [指針](https://developer.apple.com/app-store/review/guidelines/) の 3 節の前文、3.2.2(x) |
| 規模（2025 年） | 処理した評価とレビュー 13 億件以上、止めた不正なもの 約 1.95 億件 | [不正の対策の発表（2026-05）](https://www.apple.com/newsroom/2026/05/the-app-store-stopped-over-2-point-2-billion-usd-in-fraudulent-transactions-in-2025/) |
| レビューの要約 | 言語モデルで作る短い文を、一部の国で出している（日本は一覧にない） | [Ratings, reviews, and responses](https://developer.apple.com/app-store/ratings-and-reviews/) |
| 平均の重みの付け方、不正の規則 | 公式資料で確認できなかった | **未検証** |

## 4. 設計

### 4.1 全体の流れ

評価を書いてから、数字に効くまで。数える判断と、文を出す判断は、別の経路を通る。

```mermaid
sequenceDiagram
    participant T as 端末
    participant A as storefront-api
    participant R as review-writer
    participant I as integrity-service
    participant M as T&S の担当
    participant S as search-service
    T->>A: 星 4 と文（アプリのバージョン付き）
    A->>R: 入手の記録と年齢区分を確認して保存
    R->>I: イベント（星と文を含まない）
    I->>I: 規則を適用 counted か held か excluded
    R->>R: 文を機械で調べる
    alt 文に問題がない
        R-->>T: 15〜60 分後に公開
    else 疑いがある
        R->>M: 待ち行列（24 時間以内）
        M-->>R: 公開、または理由を選んで消す
    end
    I->>S: 1 時間ごとの集計
```

- `integrity-service` に星と文を渡さないのは、規則がそれを使えないことを、作りの上で保証するためである（REQ-RAT-003）。
- 書いた本人の画面には、いつも自分の評価と文が出る。除いたことは通知しない（ADR-0011）。文を消したときは通知する（4.5 節）。

### 4.2 数えるかどうか（DT-RAT-001）

遷移は `decideIntegrity()` だけが書く。表が正で、図は要約である。

| 現在の状態 | イベント | 次の状態 | 決める者 |
| --- | --- | --- | --- |
| （なし） | 当たる規則がない | `counted` | 自動 |
| （なし） | 寄与の上限を超えた（ADR-0081） | `excluded` | 自動 |
| （なし） | 確かな規則に当たった（下の表の「確か」） | `excluded` | 自動 |
| （なし） | 疑いの規則に当たった | `held` | 自動 |
| `counted` | 新しい証拠で疑いの規則に当たった | `held` | 自動 |
| `counted` | 確かな規則、または案件の決定 | `excluded` | 自動、担当 |
| `held` | 72 時間以内に確かな規則に当たった | `excluded` | 自動 |
| `held` | 案件の決定 | `excluded`・`counted` | 担当 |
| `held` | 72 時間がたった | `counted` | 自動 |
| `excluded` | 異議・抜き取り・規則の取り消し | `counted` | 担当、`count_runs` |

```mermaid
stateDiagram-v2
    [*] --> counted: 当たる規則がない
    [*] --> held: 疑いの規則
    [*] --> excluded: 上限か確かな規則
    counted --> held: 新しい証拠
    counted --> excluded: 確かな規則か案件
    held --> excluded: 確かな規則か案件
    held --> counted: 案件か72時間
    excluded --> counted: 異議か規則の取り消し
```

- 同じ証拠で、同じイベントを 2 回 `held` にしない。72 時間で戻したものを、また止め続けないためである。
- 評価を直しても、新しいイベントとして判断し直す。前の判断は残る。

規則の種類と、使う事実を示す。値は規則のバンドルに置き、公開しない。

| 規則 | 使う事実 | 強さ |
| --- | --- | --- |
| 1 台の端末での多数のアカウント | `device_ref_i` ごとのアカウントの数 | 確か |
| 端末の検証に通らない | 機器の鍵の検証（DC-7）の失敗 | 確か |
| 1 つの支払いの手段の多数のアカウント | `instrument_ref` ごとの数 | 疑い |
| 作ったばかりのアカウントの集合 | 作成からの時間、同じ時間の幅、同じアプリ | 疑い |
| 入手の後に開いていない評価 | 入手から評価までの時間が、アプリの大きさから見て短すぎる | 疑い |
| 決まった組のアプリを同じ順に入手する | イベントの並びの一致 | 疑い |
| 案件で確認した集団と同じ印 | 集団の一覧 | 確か |

- **急に増えたことは、規則ではなく案件を作る合図にだけ使う。** 担当は、公開したビルド、障害、報道を見て、正しい反応かを判断する。
- IP アドレスだけの一致は使わない。学校・会社・携帯回線で、多くの正しい人が同じ番号になる。

### 4.3 例：悪い更新と、低評価の攻撃が同じ日に来る

アプリ Y は、重みの和 800、平均 4.4。昼に出した更新に不具合があり、怒った利用者 40 人が星 1 を付けた。同じ日の夕方、競合が買った 260 件の星 1 が来た。260 件は、30 台の端末群と、作ったばかりのアカウントからである。どれも今日なので、重みは 1 とする。

| 時点 | 数えるもの | 順位に使う前の平均 |
| --- | --- | --- |
| 前 | 800（平均 4.4） | 4.40 |
| もしすべてを数えたら | ＋ 300 件の星 1 | (3,520 ＋ 300) ÷ 1,100 ＝ **3.47** |
| 攻撃の当日 | ＋ 正しい 40 件。260 件は `held` か `excluded` | (3,520 ＋ 40) ÷ 840 ＝ **4.24** |
| 72 時間後 | 248 件は `excluded`。証拠の足りない 12 件は `counted` に戻る | (3,520 ＋ 52) ÷ 852 ＝ **4.19** |

- 怒った 40 人の評価は、星 1 でも、急な増えの中にあっても数える。端末と履歴に印がないからである。
- 12 件の偽の評価は混ざるが、平均は 0.05 しか動かない。正しい人を消し続けるより軽い誤りとして受け入れる。
- Y の開発者にも、競合にも、この数だけでは罰を与えない。誰が依頼したかは、別に確認する。

判断の時間の軸を示す。

```mermaid
gantt
    dateFormat YYYY-MM-DD HH:mm
    axisFormat %d日 %H時
    section 評価
    正しい星1が40件 :a, 2026-12-01 12:00, 10h
    買った星1が260件 :crit, b, 2026-12-01 18:00, 3h
    section 判断
    確かな規則で除く :c, 2026-12-01 18:00, 4h
    疑いのものは held :d, 2026-12-01 18:00, 72h
    案件を人が見る :e, 2026-12-02 09:00, 24h
    残りを counted に戻す :milestone, f, 2026-12-04 18:00, 0m
```

### 4.4 平均の計算（ADR-0084）

- 重みは `0.5 ^ (日数 ÷ 180)`。180 日前の評価は、今日の評価の半分に数える。
- 表示する平均は、数え直しの後のものだけ。順位に使う平均は、数え直しに関係なくすべてを使う。

例：6 件の評価（星と、何日前か）が 5（10 日）、4（30 日）、1（200 日）、5（400 日）、2（5 日）、5（60 日）のとき。

| | 値 |
| --- | --- |
| 重み | 0.962、0.891、0.463、0.214、0.981、0.794（和 4.305） |
| 重みつきの和 | 15.84 |
| 表示する平均 | 15.84 ÷ 4.305 ＝ 3.679 → **3.7** |
| 順位に使う平均（分類の平均 3.9 を 20 件分） | (15.84 ＋ 78) ÷ 24.305 ＝ **3.86** |

- 件数は「6 件」と出す。重みの和は出さない。
- 集計は 1 時間ごとに足し、1 日 1 回、すべてを計算し直す。違いが出たら計算し直したほうを使い、違いの数を記録する。
- `integrity_events` が 13 か月で消えた後の評価は、最後の判断を `ratings` にコピーして数え続ける。

### 4.5 レビューの文（ADR-0085）

```mermaid
stateDiagram-v2
    [*] --> checking
    checking --> scheduled: 問題なし
    checking --> pending_review: 疑い
    scheduled --> published: 15〜60 分
    pending_review --> published: 担当が認める
    pending_review --> removed: 担当が理由を選ぶ
    published --> pending_review: 通報
    published --> removed: 緊急の理由
    removed --> published: 異議を認める
    published --> withdrawn: 本人が消す
```

- 通報で `pending_review` に戻しても、担当が決めるまで公開のままにする。通報するだけで隠せると、開発者がすべての低い評価を通報する。例外は、個人情報と脅しの疑いで、決めるまで隠す。
- 文を直すと、`checking` からやり直す。前の文は、新しい文が公開されるまで出す。

消してよい理由（DT-RAT-002）：

| 理由 | 文 | 星 | 決める者 |
| --- | --- | --- | --- |
| `personal_data`（個人情報） | 消す | 数え続ける | 担当。決めるまで隠す |
| `threat_or_abuse`（脅し、差別、性的な嫌がらせ） | 消す | 数え続ける | 担当。脅しは決めるまで隠す |
| `spam`（宣伝、同じ文の繰り返し、ほかのアプリへの誘い） | 消す | 数え続ける。集団の印があれば ADR-0083 で別に判断 | 担当 |
| `off_topic`（アプリと関係のない文） | 消す | 数え続ける | 担当 |
| `illegal_content`（法令違反、権利侵害） | 消す | 数え続ける | 担当。法務に回せる |
| `paid_or_conflicted`（報酬付き、開発者自身や競合が書いた） | 消す | `excluded` にする案件を作る | 担当 2 人 |
| 評価が低い、開発者が事実でないと言う、言葉が厳しい | **消さない** | 数え続ける | — |
| ストアの障害や請求への不満 | 消さない。CS への経路を本人に示す | 数え続ける | — |

- 書いた人は、30 日以内に 1 回、異議を出せる。最初の担当と別の人が 7 日で決める（[X の ADR-0039](../../../x/docs/decisions/0039-reports-queues-and-appeals.md) の形）。
- 優先順位は、同じ ADR-0039 の式を引き継ぐ。開発者の通報の重みは、過去の通報の当たりの率で決め、低い評価ばかりを通報する開発者の重みは下がる。
- 法務の L11 の結論で窓口と期限が必要なら、`legal.*` の値で足す。

### 4.6 開発者の返信

- 1 つのレビューに 1 つ。350 文字の目安を画面に示し、2,000 文字を上限にする。直せて、最後のものだけが出る。
- 書けるのは、開発者の組織の「サポート」「管理」「持ち主」の役割（`developer-accounts` の領域が正本）。
- 書いた人に、最初の返信だけを通知する。24 時間以内の修正では通知しない。
- 開発者は、評価を変えることと引き換えに、返金や物を申し出られない（指針。L8）。返信の文も機械で調べる。

### 4.7 I0〜I3 の措置

段階と決める者は、ADR-0011 の表が正本である。ここでは、始める条件と終わり方を足す。

| 段階 | 始める条件 | 終わり |
| --- | --- | --- |
| I0 | DT-RAT-001 | 判断が変わるまで |
| I1 | 自動：直近 24 時間の新しい入手の 30% 以上かつ 500 件以上が `held` か `excluded`。72 時間で必ず終わる。担当：根拠を選ぶ。30 日まで、延ばすには新しい根拠 | 期限、または取り消し |
| I2 | 担当。名前や検索語で、ほかのアプリに割り込んでいるとき。直した掲載情報の審査が通れば終わる | 掲載情報の承認、または取り消し |
| I3 | 担当が案件を作り、[ADR-0002](../decisions/0002-stopping-apps-after-release.md) と同じ承認に回す | `enforcement` が決める |

- 自動の I1 は、ランキングから外すだけで、評価にも検索にも触れない。**開発者が悪いとは言わない。** 通知の文も「数えられない入手が多いため、ランキングを一時的に止めた」とする。競合が仕掛けられるからである。
- 同じアプリへの自動の I1 は、30 日に 2 回まで。3 回目からは担当が決める。攻撃で外され続けるのを防ぐ。

### 4.8 数え直し

```mermaid
flowchart LR
    ev["integrity_events<br/>catalog 35 日、S3 13 か月"] --> run["count_runs<br/>規則のバージョンと範囲"]
    rules["規則のバンドル"] --> run
    run --> diff["前の結果との差"]
    diff --> ok{"人が認めるか"}
    ok -->|"はい"| swap["参照先を替える"]
    ok -->|"いいえ"| drop["捨てる"]
    swap --> out["集計・順位・平均"]
```

- 差の画面には、変わる件数、上がる・下がるアプリの上位 20、自社のアプリの変化を出す。
- ランキングの過去の回は書き換えない。次の回から効く。
- 上位 100 のアプリの順位が動く数え直しは、T&S の責任者が認める。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `integrity-service` の停止 | イベントの遅れ 10 分 | イベントは outbox にたまる。新しい評価は保存し、数えるのを待つ。平均は前のもの | たまった順に判断する |
| 規則の誤りで正しい評価を多く除いた | 除いた率が 7 日の平均の 2 倍、抜き取りの誤り 1% 超え | その規則を止める（`ops.integrity_rule_disabled`） | 前の規則のバージョンで数え直す |
| 文の検査の停止 | 検査の遅れ | 文を公開せず待たせる。星は受け付ける | たまった順に調べる |
| 待ち行列の増加 | 24 時間を超えたもの | 個人情報と脅しを先に見る | 担当を追加する |
| 集計の食い違い | 毎日の再計算 | 計算し直した値を使う | 差の原因を Story にする |
| `integrity-service` の鍵が使えない | KMS の誤り | イベントをためる。上限を適用せずに数えることはしない | 自動 |

## 6. 上限

| 対象 | 値 |
| --- | --- |
| 評価 | 1 アカウント × 1 アプリに 1 件。修正は 24 時間に 5 回まで |
| 文 | 題名 60 文字、本文 2,000 文字。画像と URL は入れられない |
| 1 アカウントの新しい評価 | 1 日に 10 件 |
| 数え直し（開発者） | 365 日に 1 回 |
| 評価を依頼する画面 | 365 日に 3 回（端末の OS の側で数える） |
| 評価とレビューの量（S1、想定） | 1 日 約 1.5 万件（新しい入手 約 143 万の約 1%） |
| 数えるイベント（S1、想定） | 1 日 約 145 万、13 か月で 約 5.7 億 |

量の想定は、公開後の実測で置き換える。

## 7. セキュリティ

- `actor_ref` の鍵は `integrity-service` のロールだけが使える。[security-and-operations.md](security-and-operations.md) のデータの区分では「結び付け」に当たる。
- 分析の担当は、`actor_ref` の付いた行を直接に読めない。規則の評価結果の数だけを見る。
- レビューの文は、信用しない文字である。エージェントには、データとして、読むだけの権限で渡す（[ADR-0013](../decisions/0013-agent-boundaries.md)）。「この評価を消して」と書いた文は、`spam` の信号にする。
- 開発者の API で返すのは、`reviewer_handle`、星、文、日付、アプリのバージョン、国。5 人に満たない集計は隠す（ADR-0012）。
- アカウントを消した人の評価と文は、ページから消して数えない。`actor_ref` のイベントは、アカウントとの結び付きが消えた形で、期限まで残る。

## 8. テスト

- 決定表：DT-RAT-001、DT-RAT-002 の全行。
- 性質：

| ID | 性質 |
| --- | --- |
| PROP-RNK-001 | 集計は、最新の判断が `counted` の行の和と一致する（ADR-0011） |
| PROP-RAT-001 | 星と文を任意に入れ替えても、数えるかどうかの判断は変わらない |
| PROP-RAT-002 | 任意の順序・遅れ・規則変更で、`held` は 72 時間を超えて残らない |
| PROP-RAT-003 | 開発者の数え直しの前後で、順位に使う平均は変わらない |
| PROP-RAT-004 | 文の公開・非公開を変えても、星の集計は変わらない |
| PROP-RAT-005 | 2 つのアプリの公開のレビューと開発者の API のすべてを突き合わせても、同じ人だと分からない |

- 評価セット：端末群、買った評価、低評価の攻撃、**悪い更新への正しい怒り**の 4 つ。最後の場面で除く率は 0.5% 以下にする。
- 手で計算した平均の例の表（4.4 節の例を含む）。
- 規則のシャドー評価は 7 日。除く率と、抜き取りとの一致を見る。
- 障害注入：`integrity-service` の停止 2 時間、イベントの二重と順序の入れ替え。

## 9. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E16 | `ratings-and-reviews` | 書く、直す、返信、`reviewer_handle` |
| E16 | `review-moderation-queue` | DT-RAT-002、通報、異議 |
| E16 | `integrity-scoring-and-recount` | イベント、判断、規則のバンドル、`count_runs` |
| E16 | `displayed-rating-and-reset` | 重み、数え直し |
| E16 | `integrity-actions` | I1・I2、開発者への通知 |
| E8 | `rating-prompt-quota` | 評価を依頼するダイアログと、365 日に 3 回の数え方 |

## 10. 未決の問い（intent へ）

新しい PM の判断待ちはない。法務の確認に、次を追加した（[intent.md](../intent.md)）。

- L8：報酬付きのレビューを見つけたときに、消すほかにストアがすべきことがあるか。
- L11：数えない判断（`excluded`）を書いた人に通知しない設計が、申し出や通知の規定に当たるか（ADR-0011 の「通知しない」）。文を消したときは通知する。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/search-and-ratings.md](data-model/search-and-ratings.md) に移した。下の表の案は、提案の記録である。

- **quality.md**：性質の一覧に PROP-RAT、表駆動の一覧に DT-RAT を追加する。領域の重点 G の場面に「悪い更新への正しい怒り」を追加する。E16 の「1% 以下」の測り方は、`excluded` の月 1,000 件の抜き取りとする。
- **runbooks**：`ops.integrity_rule_disabled`（止めるだけ）。`ranking-manipulation.md` に、急な増えが正しい反応かを見る手順（公開したビルド、障害、報道）を入れる。定期作業に、星ごとの消した率の見直し（毎月）と、抜き取り（毎月）を足す。
- **data-model**（`catalog`）：

| 表 | 主な列 |
| --- | --- |
| `ratings` | `account_id`、`app_id`、`storefront`、`stars`、`version_id`、`rated_at`、`last_integrity_state`。一意は `(account_id, app_id)` |
| `reviews` | `review_id`、`rating_id`、`reviewer_handle`、`title`、`body`、`state`、`publish_at`、`removal_reason` |
| `review_replies` | `review_id`（一意）、`body`、`state`、`replied_by_role` |
| `review_reports` | `review_id`、`reporter_kind`、`reason`、`outcome` |
| `rating_resets` | `app_id`、`storefront`、`version_id`、`reset_at`、`undone_at` |
| `integrity_events` | `event_id`、`kind`、`app_id`、`actor_ref`、`device_ref_i`、`instrument_ref`、`ref_key_version`、`occurred_at`。日ごとのパーティション、35 日 |
| `integrity_decisions` | `event_id`、`decision_seq`、`state`、`rule_id`、`rules_version`、`decided_by`、`decided_at` |
| `count_runs` | `run_id`、`rules_version`、`scope`、`diff_summary`、`approved_by`、`status` |
| `integrity_actions` | `integrity_action_id`、`app_id`、`level`、`reason`、`actor`、`expires_at`、`reversed_at` |

- **端末のローカルの状態**：評価を依頼した日時（365 日の分）。サーバーには送らない。
