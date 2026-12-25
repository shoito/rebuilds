# 日本の法令への対応: App Store

法務の結論を、コードを書き直さずに受け取るための設計。`legal.*` のマニフェスト、表示の事項、透明性レポート、公的機関の求めを扱う。全体像は [README.md](README.md) にある。

**この文書は法令を解釈しない。** 書くのは、条文と公的な資料に書かれていることと、結論が入る場所だけである。どの L も、結論は「法務の確認待ち」とする。

決めたこと：

- マニフェストと表示の事項（[ADR-0091](../decisions/0091-legal-config-catalog.md)）
- 報告の数の作り方（[ADR-0092](../decisions/0092-transparency-report-pipeline.md)）
- 公的機関の求め（[ADR-0093](../decisions/0093-public-authority-requests.md)）

## 1. 範囲

この領域が持つもの：

- L1〜L15 と、設計・鍵・閉じる機能の対応
- `legal.*` のマニフェストの形式、値がないときの振る舞い、承認の手順
- 表示の事項のマニフェストと、出した表示の記録
- 条件の変更を開発者へ通知する期間
- 透明性レポート
- 公的機関の求めの受け付けと案件

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 各鍵の値をどう使うか | 鍵の持ち主の領域（3 節の表） |
| 停止の段階と承認 | [enforcement.md](enforcement.md) |
| 却下理由と異議 | [review-pipeline.md](review-pipeline.md) |
| 権利侵害の申し出のうち、レビューの文章 | [ratings-and-reviews.md](ratings-and-reviews.md) |
| 画面そのもの | 画面を持つ領域 |
| 保持期間の実行（消す処理） | [security-and-operations.md](security-and-operations.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| Constraints | 結論を `legal.*` の値で入れられる形にする |
| REQ-LGL-001 | 値のない鍵に結び付いた機能は、本番で開けない |
| REQ-LGL-002 | どの注文についても、出した表示の文を後から示せる |
| REQ-LGL-003 | 公開した数を元のイベントから作り直せる |
| REQ-LGL-004 | 公的機関の求めだけを理由に、停止の段階と人数を変えない |
| REQ-LGL-005 | 依頼に応じるために、持っていない情報を集めない |
| K1〜K10 | 報告元の数と、同じイベントから計算する |

## 3. L の対応表

左の 2 列は条文と資料にあること、右の 3 列は設計側である。条文の確認日は 2026-12-23、出典は [intent.md](../intent.md) の末尾にまとめた。

### 3.1 競争と透明性

| L | 書かれていること | 鍵（案） | 値がないとき | 使う領域 |
| --- | --- | --- | --- | --- |
| L1 | スマホ新法。公正取引委員会が、政令で定める規模以上の事業者を指定する（第 3 条）。指定事業者は、毎年度、報告書を提出する（第 14 条） | `legal.designated_operator`、`legal.route_notice_text`、`legal.baseline_scope` | `close`：別の決済・外へのリンク・ほかのストアを開かない | [openness.md](openness.md)、[enforcement.md](enforcement.md) |
| L10 | 取引透明化法。政令の現在の条文に、アプリのストアの区分がない | `legal.notice_periods` | `strict`：4.3 節の既定の日数で通知する | この領域、[search-and-ranking.md](search-and-ranking.md) |
| L11 | 情報流通プラットフォーム対処法。指定された者は、申し出の方法を公表し（第 22 条）、14 日以内の総務省令で定める期間内に通知し（第 25 条）、毎年 1 回公表する（第 28 条） | `legal.rights_claim_deadline` | `strict`：窓口を置き、14 日で答える | [ratings-and-reviews.md](ratings-and-reviews.md) |

### 3.2 お金と税

| L | 書かれていること | 鍵（案） | 値がないとき | 使う領域 |
| --- | --- | --- | --- | --- |
| L2 | 資金決済法 第 3 条の前払式支払手段。基準日の未使用残高が 1,000 万円を超えるときの届け出と供託（第 5・7・14 条、施行令 第 6 条） | `legal.prepaid_issuer`、`legal.store_balance` | `close`：アプリ内のコインの種類と、ストアの残高・ギフトの番号を出さない | [purchases-and-entitlements.md](purchases-and-entitlements.md) |
| L3 | 資金決済法 第 2 条の 2。国境をまたぐ収納代行のうち、内閣府令で定めるもの以外は為替取引に当たるとする | `legal.cross_border_payout`、`legal.fund_safeguarding` | `close`：[developer-payouts.md](developer-payouts.md) の 5・9 節 | 同左 |
| L4 | 消費税法 第 15 条の 2。1 課税期間で 50 億円を超えるときの指定 | `legal.platform_taxation`、`legal.tax_residency_evidence`、`legal.prepaid_tax_point`、`legal.commission_tax_treatment` | `close`：国外の開発者の有料の販売 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) |
| L5 | 消費税法 第 57 条の 4 と、施行令 第 70 条の 12 の媒介者等の特例 | `legal.invoice_issuer` | `strict`：「適格請求書ではない」領収だけを出す | 同上 |
| L13 | 所得税法 第 161・212・213 条 | `legal.withholding` | `close`：国外への支払い | [developer-payouts.md](developer-payouts.md) |

### 3.3 利用者を守るもの

| L | 書かれていること | 鍵（案） | 値がないとき | 使う領域 |
| --- | --- | --- | --- | --- |
| L6 | 特定商取引法 第 11 条の広告の表示、第 12 条の 6 の最後の確認画面の表示 | `legal.disclosure_items`、`legal.seller_of_record`、`legal.price_increase_consent` | `close`：有料の物の販売。値上げの同意だけは `strict`：同意を求める | [subscriptions.md](subscriptions.md)、[developer-accounts.md](developer-accounts.md) |
| L7 | 民法 第 5 条・第 21 条 | `legal.age_bands`、`legal.minor_cancellation` | `strict`：[ADR-0012](../decisions/0012-privacy-and-minors.md) の表で承認を求め、取り消しは人の案件にする | [family-and-minors.md](family-and-minors.md) |
| L8 | 景品表示法 第 5 条。カード合わせについての消費者庁の Q&A | `legal.random_item_rules` | `close`：有料の抽選の商品 | [review-pipeline.md](review-pipeline.md)、[ratings-and-reviews.md](ratings-and-reviews.md) |
| L9 | 個人情報保護法 第 27 条（第三者への提供）、第 28 条（外国にある第三者への提供） | `legal.developer_data_sharing`、`legal.usage_signal`、`legal.retention` | 渡すものは `strict`：番号だけ。保持は `keep`：消さない | [purchases-and-entitlements.md](purchases-and-entitlements.md)、[search-and-ranking.md](search-and-ranking.md)、[security-and-operations.md](security-and-operations.md) |

### 3.4 アプリの扱い

| L | 書かれていること | 鍵（案） | 値がないとき | 使う領域 |
| --- | --- | --- | --- | --- |
| L12 | 外為法 第 25 条。政令で定める特定の種類の貨物に係る技術の提供の許可 | `legal.export_classification` | `close`：国外の開発者への鍵のツールの提供、暗号の申告が「あり」の提出の公開 | [app-catalog-and-submission.md](app-catalog-and-submission.md)、[signing-and-keys.md](signing-and-keys.md) |
| L14 | 端末での停止の、規約と法令の上の根拠 | `legal.device_stop_terms`、`legal.stop_compensation`、`legal.authority_notice` | `close`：外の開発者の有料のアプリの公開。補償の額だけは `strict`：人が決める | [enforcement.md](enforcement.md)、この領域 |
| L15 | 審査のためのアプリの解析と複製の、著作権と契約上の根拠 | `legal.analysis_terms` | `close`：外の開発者の提出を受けない | [automated-analysis.md](automated-analysis.md) |

- L14 で「停止そのもの」を閉じない理由：外のアプリがなければ、止める相手もない。先に公開を閉じるほうが安全である。
- 鍵の名前は、この表を正とする。ほかの文書が使う `legal.*` は、すべてこの表にある（2026-12-23 に照らした）。

## 4. `legal.*` のマニフェスト

### 4.1 形と読み方

列、`legalValue(key, at)`、lint は、[Coinbase の文書](../../../coinbase/docs/architecture/regulatory-compliance-japan.md)の 4 節を引き継ぐ。この題材で追加する列は次の 2 つである。

| 列 | 中身 |
| --- | --- |
| `when_unset` | `close`・`keep`・`strict` のどれか 1 つ。空を許さない |
| `gates` | 値が入るまで閉じる機能（`release.*` の名前）の一覧。`close` の行では必ず 1 つ以上 |

### 4.2 値が入るまで

結論から本番までの流れを示す。エージェントは草案と試験結果までを作る。

```mermaid
sequenceDiagram
    participant L as 法務
    participant V as Dev
    participant Q as QA
    participant K as 経理・PM
    participant O as Ops
    L->>L: 結論の文書（L の番号、値、有効日）
    L->>V: 文書の ID
    V->>V: マニフェストの変更の PR（値と approval_ref）
    V->>Q: 値の前後の決定表の結果
    Q-->>V: 承認
    L-->>V: 承認
    K-->>V: お金と範囲に関わる鍵だけ承認
    V->>O: 適用の依頼
    O->>O: 適用し、legal_config_changes に残す
    O->>O: gates の release を開けるかは別の承認
```

- 値を入れることと、機能を開けることを分ける。値が入っても、機能は自動で開かない。
- 有効日を先の日付で入れられる。施行の日に、デプロイなしで切り替わる。

### 4.3 条件の変更通知

指針・規約・料率・仕様を変えるときは、`policy_changes` に行を作り、効く日より前に通知する。日数は `legal.notice_periods` から取る。

公正取引委員会の[指針](https://www.jftc.go.jp/houdou/pressrelease/2025/jul/250729_smartphone.html)は、指定事業者の開示の時期を次のように説明する（確認日 2026-12-23）：条件の変更は変更の 15 日前まで。作業に 15 日より長くかかると見込まれるときは、その日数を確保した日まで。すべての利用の拒絶は 30 日前まで。一部の拒絶は拒絶をする時まで。仕様変更は、内容に応じた合理的な日数を確保した日まで。サイバーセキュリティの確保などで速やかな拒絶が必要な場合の例外もある。

| 変更（DT-LGL-002） | 設計の既定（指定の有無によらない） |
| --- | --- |
| 指針の条を厳しくする | 30 日前。すでに公開中のアプリは、次の提出まで対象にしない |
| 指針の条を緩める、言い回しだけ | 当日 |
| 料率を上げる、新しい費用 | 90 日前 |
| 料率を下げる | 当日 |
| 契約の変更 | 30 日前 |
| API と提出の形の変更 | 90 日前 |
| 開発者のアカウントの終了（安全の理由以外） | 30 日前。理由と異議の経路を添える |
| 安全の理由での措置 | 措置と同時。[ADR-0002](../decisions/0002-stopping-apps-after-release.md) の通知 |

- 既定は、上の指針の日数より短くならないように置いた。足りるかどうかは L1・L10 で確認する。
- 通知は、日本語で出し、問い合わせの窓口も日本語で受ける。

## 5. 表示の事項

### 5.1 マニフェスト

`disclosure_items` は「どの画面に、何をどの根拠で出すか」の表である。文の正しさは法務が決める。下は、条文の号と、値の出どころの対応である。

| 事項 | 条文 | 値の出どころ |
| --- | --- | --- |
| 分量（回数、期間、内容） | 特定商取引法 第 12 条の 6 第 1 項第 1 号 | 商品の改訂 |
| 対価 | 同 第 11 条第 1 号 | 注文のコピーの税込みの額 |
| 支払いの時期と方法 | 同 第 2 号 | 契約の次の請求日、支払いの手段 |
| 提供の時期 | 同 第 3 号 | 商品の種類ごとの固定の文 |
| 申し込みの期間の定め | 同 第 4 号 | 割引・無料トライアルの終わりの日 |
| 撤回・解除に関する事項 | 同 第 5 号 | 解約の経路、期限、返金規則の文 |
| 販売する者の名前など | 同 第 6 号（主務省令） | `legal.seller_of_record` の結論と、開発者の登録の情報 |

- 主務省令（[施行規則](https://laws.e-gov.go.jp/law/351M50000400089) 第 23 条第 1 項。確認日 2026-12-23）が並べる事項：販売する者の氏名または名称、住所、電話番号。法人が電子の方法で広告するときの代表者か責任者の氏名。外国の者が国内に事務所を持つときの、その所在の場所と電話番号。価格と送料のほかに負担する金銭。引き渡した物が契約に合わないときの責任の定め。ソフトウェアの動作の環境。2 回以上続けて契約が必要だときの、その旨と条件。数の制限などの特別の条件。書面を請求するときの費用。電子メールで広告するときのメールアドレス。
- どの事項を誰の情報で、どの画面に出すかは L6 の結論で決める。欄は `disclosure_items` に行を追加すれば増やせる。
- 同条第 2 項は、申し込みになることと、上の事項について、人を誤認させるような表示を禁じる。ボタンの文はマニフェストの項目として持ち、開発者が変えられない。

### 5.2 出した記録

```mermaid
flowchart LR
    d["disclosure_items<br/>事項と画面"] --> r["画面を描く"]
    t["disclosure_texts<br/>文のバージョン"] --> r
    v["注文・契約の値"] --> r
    r -->|"事項が欠ける"| x["描かない。申し込みを止める"]
    r -->|"すべてある"| s["画面を出す"]
    s --> o["注文にコピーする<br/>文のバージョンの組と値"]
```

- 画面の画像は残さない。文のバージョンと値があれば、同じ表示を作り直せる。
- 記録を持つ期間は `legal.retention`。値がない間は消さない。

## 6. 公的機関の求め

### 6.1 案件の状態

```mermaid
stateDiagram-v2
    [*] --> received
    received --> verifying: 機関の代表の番号へかけ直す
    verifying --> closed: 真正と確認できない
    verifying --> assessing: 真正。停止と情報に分ける
    assessing --> clarifying: 範囲が広い・根拠が足りない
    clarifying --> assessing
    assessing --> declined: 法務の決定
    assessing --> approved: 法務の決定
    approved --> executed: 取り出し、または措置の案件へ
    executed --> closed
    declined --> closed
```

### 6.2 誰が何を決めるか（DT-LGL-001）

| # | 依頼 | 先に必要なこと | 決める人 | すること |
| --- | --- | --- | --- | --- |
| 1 | アプリの停止・削除 | 真正、根拠、対象のアプリの ID | DT-ENF-001 の段階の承認者。法務は根拠をまとめる | `enforcement-service` に案件を作る。段階は害の重さで選ぶ |
| 2 | 1 人の購入記録 | 真正、根拠、本人を特定できる情報 | 法務 2 人 | 依頼の範囲の項目だけを取り出し、暗号化して渡す |
| 3 | あるアプリを入れた全員 | — | 法務 2 人がまず絞りを求める | 端末のアプリ一覧はない。購入・入手の記録の範囲だけを答える |
| 4 | 端末の位置・通信の中身・アプリ内のデータ | — | 法務 1 人 | 持っていないと答える |
| 5 | 開発者の身元 | 真正、根拠 | 法務 2 人 | 登録の情報のうち、依頼の範囲だけ |
| 6 | 記録の保全（消さないこと） | 真正 | 法務 1 人 | `legal_holds` を付ける。渡すかは別の決定 |
| 7 | 命に関わる緊急の 2・5 | 真正（電話でのかけ直し） | 法務 1 人とセキュリティの責任者 1 人 | 渡し、24 時間以内に別の法務が見直す |
| 8 | 署名鍵、特定の端末だけへの偽の更新、審査を飛ばすこと | — | 事業の責任者・法務・セキュリティの 3 者 | 仕組みの上でできないと答える。依頼があったことを記録する |
| 9 | 弁護士など、公的機関でない者 | — | 法務 1 人 | この流れに入れず、権利の申し出の窓口へ |

- 8 は、`signing-service` が審査の承認とハッシュを自分で確認するので（[ADR-0003](../decisions/0003-trust-chain-and-key-custody.md)）、1 人の判断では作れない。法令の上で応じる義務があるかは、法務が決める。
- 応じるかの基準は、個人情報保護法 第 27 条第 1 項の各号を法務が案件ごとに見る。設計は、使った号を記録する欄を持つだけである。

### 6.3 例：悪いアプリと利用者の情報を 1 通で求められた

架空の時刻で追う。

| 時刻 | イベント |
| --- | --- |
| 10:00 | 県警を名乗る文書が窓口に届く。「アプリ Z を今日中に止め、入れた全員の名簿がほしい」 |
| 10:40 | 法務が、県警の公開の代表の番号にかけ直し、真正と確認する |
| 11:00 | 案件を 2 つに分ける。停止（1 の行）と、情報（3 の行） |
| 11:10 | T&S が、Z の振る舞いを自分で確認し始める。担当 1 人が A1 を命じ、新しい入手を止める |
| 12:30 | 名簿について、法務が絞りを求める。端末の一覧はないことも伝える |
| 15:00 | 不正な送金を起こす動きを確認した。責任者 2 人が A4 を承認する。求めではなく、確認した害が根拠である |
| 翌日 11:00 | 被害の届けのある 3 人の購入記録に絞った依頼が来る。法務 2 人が承認し、3 人分の決めた項目だけを渡す |

報告には「停止の求め 1 件、措置あり 1 件」「情報の求め 1 件、一部に応じた 1 件、対象 3 人（5 未満と表示）」と入る。

## 7. 透明性レポート

年に 1 回、暦の年の分を翌年 3 月末までに公開する。

| 章 | 数 | 元のイベント |
| --- | --- | --- |
| 審査 | 提出、承認、却下（条ごと）、差し戻し、審査の時間の 50%・90%、二重審査の食い違い | `review_events` |
| 自動の決定 | 自動承認数、後の見直しで誤りだった数 | 同上 |
| 異議 | 申し立て、取り消し、答えまでの時間 | 同上 |
| 措置 | A0〜A6 の段階ごと、理由ごと。誤りと分かって戻した数と、戻るまでの時間 | `enforcement_actions` |
| 届き方 | A4〜A6 の 15 分・24 時間の到達率。つながらない端末数 | 停止の届き方の集計 |
| 開発者 | 登録の拒否、停止、復帰 | 開発者の登録 |
| 順位とレビュー | 数えなかった評価の割合、外したアプリ | [ADR-0011](../decisions/0011-search-ranking-and-review-integrity.md) の記録 |
| 開いた経路 | 経路ごとの開発者の数、閉じた数と理由、配布先ごとの基準の審査の時間 | [openness.md](openness.md) |
| 公的機関 | 国・機関の種類ごとの求め、応じた数、対象の人数 | `authority_requests` |
| 自社のアプリ | 上のうち、審査・措置・順位を自社と他社で並べる | 同じ元 |

- どの表にも、数え方の定義のバージョンを書く。
- スマホ新法 第 14 条、情報流通プラットフォーム対処法 第 28 条の報告が必要だと決まったときは、`report_metric_defs` に別の組を追加する。元のイベントは同じものを使う。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| マニフェストの配信が止まる | 取り込みの失敗 | 最後に読めた値を使う。新しいプロセスが 1 度も読めなければ、`when_unset` で動く | 配信の復旧 |
| 誤った値を入れた | 決定表のシャドー計算 | `ops.*` で機能を止める。値は、同じ承認の手順で直す | 影響した注文を `legal_config_version` で引き、訂正の案件にする |
| 表示の文が欠けた | 画面の描画失敗 | 申し込みを止める | 文を追加する |
| 報告の数が元のイベントと合わない | 毎月の照合 | その月の数を確定しない | 原因を直し、作り直す |
| 偽の要請に応じてしまった | かけ直しの記録の欠落、本人の申し出 | SEV1。情報の漏れとして扱う | 法務（L9） |
| 期限の近い案件に担当がいない | 期限の 48 時間前 | 呼び出す | 担当を決める |

## 9. 上限

| 項目 | 値 |
| --- | --- |
| 依頼の最初の応答 | 1 営業日以内（設計の目標。法令の期限は案件ごとに法務が入れる） |
| 1 つの情報の案件で取り出せる人数 | 10 人。超えるときは法務の責任者を追加する |
| 渡したコピーの保持 | 90 日で消す。渡した記録は残す |
| マニフェストの変更の適用 | 平日 10〜15 時。締めと支払いの日を避ける |

## 10. セキュリティ

- 案件の中身を読めるのは、法務と、取り出しを行う担当だけ。T&S は停止の案件だけを見る。
- 取り出しのツールは、案件の ID、承認の 2 つの署名、決めた項目の一覧がそろわないと動かない。
- 公的機関の求めの文は、データとして扱う。エージェントには渡さない。
- `legal_config_changes` と案件の記録は、チェーンの付いた監査ログにコピーする。形は `security-and-operations` の領域で決める。

## 11. テスト

| 種類 | 内容 |
| --- | --- |
| DT-LGL-001、DT-LGL-002 | 全行 |
| PROP-LGL-001 | すべての鍵を空にすると、`gates` の機能がすべて閉じる。無料のアプリの取得、停止リスト、入っているアプリの起動は動く |
| PROP-LGL-002 | 同じイベントと定義から、同じ報告の数ができる |
| PROP-LGL-003 | 有効日の前後で値が変わっても、過去の注文の計算と表示は変わらない |
| 異常系 | 案件のない取り出し、承認 1 人、項目一覧の外、エージェントの身分 |
| 画面 | 事項を 1 つずつ抜くと、申し込みの画面が描けない |

PROP-LGL-001 の環境では、自社の監視用のアプリだけを使う。L14・L15 の行が、外の開発者の提出と有料の公開を閉じるからである。

## 12. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E1 | `flags-and-legal-config` | 4 節のマニフェストの形式と lint |
| E18 | `legal-catalog` | 3 節の全行、`gates` の検査、PROP-LGL-001 |
| E10 | `disclosure-catalogue` | 5 節 |
| E18 | `policy-change-notices` | 4.3 節 |
| E18 | `transparency-report` | 7 節 |
| E18 | `public-authority-requests` | 6 節。L9・L14 の後 |
| E18 | `ga-decision` | 残る `close` の鍵が 0 件であること |

`disclosure-catalogue` は、最初の購入画面で必要なので E10 に置く（[roadmap.md](../roadmap.md)）。

## 13. 未解決の問い

- 透明性レポートを英語でも出すか。最初は日本語だけで作る。

### 決まった問い（intent の P14。2026-12-23）

| 問い | 決定 | 理由 |
| --- | --- | --- |
| 公的機関の求めの、法務の夜間・休日の連絡先を置くか（人数と費用）。P14 | 置く。2 人の輪番。P11 の当番と合わせて決める | DT-LGL-001 の 7 は、法務がいないと動かない |

## 14. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/openness-and-compliance.md](data-model/openness-and-compliance.md) に移した。下の表の案は、提案の記録である。

**quality.md**：2.2 節の表駆動と性質に DT-LGL・PROP-LGL を追加する。5 節の E18 の合否に「`close` の鍵が空の行 0 件」「報告の抜き取り 100 件の一致」を足す。

**runbooks**：`public-authority-request.md`（計画）に、かけ直し、2 つに分ける手順、緊急の 2 人、拒否の方法を入れる。定期作業に「マニフェストの空の鍵一覧（毎週、法務と PM）」「報告の月の確定（毎月）」「偽の要請の訓練（半年ごと）」を足す。

**data-model**

| 置き場所 | 表 | 主な列と制約 |
| --- | --- | --- |
| 設定の置き場所（Git と AppConfig） | `legal` のマニフェスト | 4.1 節の列 |
| `catalog` | `legal_config_changes` | 鍵、前と後、`approval_ref`、適用の人と時刻。追記だけ |
| `catalog` | `disclosure_items`・`disclosure_texts` | 事項の番号、画面、条、L。文は `(item_id, locale, version)` で一意 |
| `commerce` | 注文・契約の列 | `disclosure_version_set`、`legal_config_version` |
| `catalog` | `policy_changes` | 種類、通知した日、効く日、文書の参照 |
| `catalog` | `report_metric_defs`・`report_metrics` | `(metric, def_version, period, revision)` で一意。追記だけ |
| `catalog`（読める役割を分ける） | `authority_requests`・`authority_decisions` | 機関、種類、真正の確認方法、根拠、範囲、決めた 2 人、渡した項目 |
| 各クラスタ | `legal_holds` | 対象、範囲、期限、案件の ID。消す処理が必ず見る |
