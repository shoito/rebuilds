# Intent: App Store

- Author: shoito
- Status: draft
- Date: 2026-12-23

## Problem

スマートフォンの利用者は、会ったことのない開発者の作ったプログラムを、毎日のように自分の端末で動かす。端末には、連絡先、写真、位置、銀行のアプリが入っている。利用者が中身を確かめるすべはない。

開発者の側では、作ったものを何千万台に届け、代金を受け取り、国ごとの税を計算し、更新し続ける仕組みを、1 人では持てない。

ストアは、この間に立つ。審査し、署名し、配り、代金を集めて分ける。間に立つ者は、次の難しさを引き受ける。

- **審査を通ったアプリが、後から悪さをする。** 何億台の端末からどう止めるか。誤って正しいアプリを止めたら、どう戻すか。この題材の中心の問いである。
- **審査は、事業を止める決定である。** 遅い、理由が分からない、人によって違う、という不満が必ず出る。
- **お金が、だれも見ていない時に動く。** 定期購入の更新、請求の失敗、返金、税、国外への支払い。
- **順位は、お金になる。** だから操作される。
- **力が集まる。** 法律は、ほかのストアや別の決済に道を開くことを求め始めている。

## Proposed outcome

### 価値

- **利用者**：入れたアプリが審査を通ったそのものだと信じられる。悪いと分かれば止まる。買った物は、ストアが止まっていても使える。
- **開発者**：何が審査され、なぜ落ち、いつ払われるかが、前もって分かる。
- **ストア**：すべての決定に、根拠と、決めた人がいる。

### MVP（S1）に含める

1. **開発者の登録と提出**：本人と組織の確認、役割、契約への同意。ビルド、掲載情報、バージョンの提出（[ADR-0005](decisions/0005-app-build-version-metadata-model.md)）。
2. **審査**：自動の検査と人の審査、却下と再提出、異議、急ぎの審査、審査員の間の揺れの計測（[ADR-0004](decisions/0004-review-pipeline-and-human-decisions.md)）。
3. **署名と配信**：開発者の署名、ストアの署名、端末での検証。端末ごとのバリアント、差分、段階のリリース、一時の停止、取り下げ、証明書の失効、入っているアプリの停止（[ADR-0002](decisions/0002-stopping-apps-after-release.md)・[0003](decisions/0003-trust-chain-and-key-custody.md)・[0006](decisions/0006-variant-delta-and-staged-distribution.md)）。
4. **購入**：有料のアプリ、アプリの中の購入、自動更新の定期購入（更新、猶予、請求の試み、上位・下位への変更、家族の共有）、返金、開発者への通知、未成年の保護者の承認（[ADR-0007](decisions/0007-purchase-and-entitlement-model.md)・[0008](decisions/0008-subscription-lifecycle.md)・[0012](decisions/0012-privacy-and-minors.md)）。
5. **開発者への支払い**：国ごとの価格の段、税、手数料の率、為替、返金の後の精算（[ADR-0009](decisions/0009-money-ledger-tax-and-payouts.md)）。
6. **検索、順位、レビュー**：操作と偽のレビューの対策を含む（[ADR-0011](decisions/0011-search-ranking-and-review-integrity.md)）。
7. **日本の法令**：別の決済と外へのリンクへの道、表示、税、未成年、個人の情報（[ADR-0010](decisions/0010-open-distribution-and-payment-routes.md)）。

最初の市場は日本。対象はスマートフォンのアプリだけにする。

### MVP の後の Epic

検索の広告、編集の特集、企業の中だけの配布、試験の配布、ゲームの機能、別のストアの運営。

### 守るべき振る舞い

- 端末でアプリの起動を止める決定（A4〜A6）は、必ず 2 人以上の人が承認する。自動では効かせない。
- 端末は、ストアの署名と全体のハッシュが合わないものを、決して入れない。
- 審査の承認のないビルドに、署名しない。
- 却下には、必ず人の決定と、指針の条と、根拠がある。
- ストアや網が止まっても、入っているアプリは起動し、買った物は使える。
- 同じ購入、同じ期間の更新で、2 回請求しない。
- 台帳の行は書き換えず、和はいつも 0 になる。
- 開発者に、買った人の名前と連絡先を渡さない。
- 停止は利用者のデータを消さない。
- 低い評価を、低いという理由で消さない。
- 自社のアプリも、同じ審査・同じ順位の式を通る。

### 成功の基準

| 番号 | 基準 | 目標（S1） | 測り方 |
| --- | --- | --- | --- |
| K1 | 停止が届く | 承認から 15 分でオンラインの端末の 95%、24 時間ですべての端末の 90% | 毎月の訓練、実際の措置 |
| K2 | 誤った停止 | 対象でないアプリの停止 0 件。誤りと分かった A4〜A6 は、分かってから 1 時間以内に戻しを公開 | 措置の記録 |
| K3 | 承認のないビルドが端末に届く | 0 件 | 毎日の照合 |
| K4 | 審査の時間 | 50% を 24 時間以内、90% を 48 時間以内 | 待ち行列の計測 |
| K5 | 審査の揃い方 | 二重の審査の食い違い 5% 以下 | 5% の抜き取り |
| K6 | 二重の請求と、払ったのに使えない | 二重の請求 0 件。払った後 5 分で使えないもの 0.01% 以下 | 5 分ごとの照合 |
| K7 | 期限どおりの支払い | 対象の開発者の 99.9% に期日まで。誤った額 0 件 | 締めごとの照合 |
| K8 | 続けるつもりの人を失わない | 請求に失敗した契約の 60% を、60 日以内に回収（想定） | 定期購入の記録 |
| K9 | 検索の正しさ | 決めた 500 の問いで、正しいアプリが 3 位までに 95% | 毎日の計測 |
| K10 | 未成年の承認のない請求 | 0 件（年齢の区分が正しいとき） | 毎日の照合 |

## Affected users and systems

- **利用者**：端末でアプリを探し、入れ、買う人。家族の管理者と、子ども。
- **開発者**：個人と組織。組織の中の役割（持ち主、管理、開発、経理、サポート）。
- **ストアの中の人**：審査員、T&S、セキュリティ、CS、経理、法務、運用者。
- **つながる系**：端末の OS、決済の提供者、銀行と送金の提供者、本人確認の提供者、開発者のサーバー、ほかのストア。

## Constraints

- 端末の OS は設計しない。OS に求めることを契約（[architecture/README.md](architecture/README.md) の 1.5 節）にする。
- 本家とその運営者の製品・SDK を、核に使わない（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。本家の名前を識別子に使わない（[ADR-0006](../../../docs/decisions/0006-brand-neutral-identifiers.md)）。
- カード番号に触れない。決済と送金は外部の提供者に任せる。
- 法令の解釈を設計の文書で決めない。結論を `legal.*` の値で入れられる形にする。
- AI エージェントは、却下、停止、鍵、支払い、率を決めない（[ADR-0013](decisions/0013-agent-boundaries.md)）。
- 小さな無料の拡張の置き場は、VS Code の題材で扱う。

## Non-goals

- 端末の OS、アプリの実行環境、開発の道具（コンパイラ、IDE）を作ること。
- パソコン、時計、テレビ、車のアプリ。
- 音楽・動画・書籍などの、アプリでないものを売ること。
- 改造した端末で動くアプリを止めること。
- 審査で、すべての悪いアプリを見つけると約束すること。

## Open questions

### 法務の確認待ち

結論が出るまで、右の spec を承認しない。左の列の説明は、条文と公的な資料に書かれていることだけで、解釈は書かない。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | スマホ新法（第 3 条の指定、第 5〜13 条の義務）。指定の基準は月平均の利用者 4,000 万人。指定を受けるか、いつか。安全の確保などの例外（第 7・8 条）に、基準の審査・A4〜A6 の停止・知らせの画面・子どもの門が当たるか。手数料の水準。OS の事業者が別のとき、だれの義務か | ADR-0002、0010 | E9、E17 |
| L2 | 資金決済法の前払式支払手段（第 3 条）。アプリの中のコイン、ストアの残高とギフトの番号の発行者はだれか。基準日の未使用の残高が 1,000 万円を超えるときの届け出・供託（第 5・7・14 条、施行令 第 6 条） | ADR-0007、0009 | E10 |
| L3 | 代金の収納の代行と、国外の開発者への送金の位置づけ（資金決済法 第 2 条の 2、第 37 条。2026-06-01 に国境をまたぐ収納の代行の改正が施行）。除外に当たるか。締めまでの資金の保全 | ADR-0009 | E11、E15 |
| L4 | 消費税のプラットフォーム課税（消費税法 第 15 条の 2）。国外の開発者の分が 1 課税期間で 50 億円を超えるときの指定。国内・国外の区分の確かめ方。別の決済と外へのリンクは対象か。コインの発行と使用のどちらで課税を認識するか。手数料の消費税 | ADR-0009、0010 | E11 |
| L5 | インボイス。ストアが売り手のときと、開発者が売り手のときの書類の発行者。媒介者が代わりに交付する特例を使えるか | ADR-0009 | E11 |
| L6 | 特定商取引法。定期購入の最後の確認の画面に出す事項（第 12 条の 6）と、申し込みの取り消し（第 15 条の 4）。販売業者はだれか。開発者の氏名・住所の表示 | ADR-0008 | E2、E12 |
| L7 | 未成年者の契約の取り消し（民法 第 5 条、詐術は第 21 条）。保護者の承認の効き方、年齢の確かめ方の強さ、返金の範囲と、開発者の取り分の戻し方 | ADR-0012、0009 | E13、E14 |
| L8 | 景品表示法（第 5 条）。報酬つきのレビュー、偽のレビュー、開発者の誇大な掲載情報へのストアの責任。有料の抽選の表示。複数の種類を揃えると別の物がもらえる抽選は、カード合わせとして禁止に当たりうる | ADR-0011、0004 | E5、E16 |
| L9 | 個人情報保護法。開発者へ渡す番号と国の扱い（第 27 条）、国外の開発者への提供（第 28 条）、解析のための端末の情報 | ADR-0012 | E10、E13 |
| L10 | 取引透明化法。政令の今の条文（2025-12-18 施行の改正の後）からは、アプリのストアの区分がなくなっている。スマホ新法の側の開示の義務（第 10・13 条）との関係と、残る義務の有無 | ADR-0004、0011 | E18 |
| L11 | 情報流通プラットフォーム対処法。レビューが対象の役務に当たるか（主な目的に付随するものを除く規定がある）。当たるときの、申し出の受け付け、14 日以内の通知（第 22〜26 条） | ADR-0011 | E16 |
| L12 | 輸出管理（外為法 第 25 条）。暗号を含むアプリと、鍵の技術を国外の端末と開発者へ渡すことの該当の判定。だれが判定するか | ADR-0003、0005 | E3 |
| L13 | 国外の開発者への支払いの源泉徴収（所得税法 第 161 条・第 212 条の、著作権の使用料）。当たるか、租税条約の届出書を集めるか | ADR-0009 | E15 |
| L14 | 利用者が払ったアプリの起動を止めることの、規約と法令の上の根拠と、補償。公的機関の求めを受けたときの手続き | ADR-0002 | E9 |
| L15 | 審査のためのアプリの解析（動的な検査、コードの解析）と、似たアプリの検出のための複製の、著作権と契約の上の根拠 | ADR-0004 | E4 |

### PM の判断待ち

| # | 問い | 推奨 | 置き場所 |
| --- | --- | --- | --- |
| P1 | 製品の名前とドメイン | 設計では `<brand>` のまま進める | ルートの ADR-0006 |
| P2 | 危険の低い更新を、人を通さず自動で承認するか | 承認する。ただし影の評価を 3 か月通してから。しないと審査員が 約 52 人増える（想定） | ADR-0004 |
| P3 | 審査の時間の目標を、開発者への約束にするか | 目標として公開し、約束（補償）にはしない | NFR-006 |
| P4 | 手数料の率と、小規模の開発者の低い率 | 決めない。設計の計算では仮に 20% を使う。率は表で変えられる | ADR-0009、0010 |
| P5 | 手数料を税込みと税抜きのどちらにかけるか | 税抜き | ADR-0009 |
| P6 | MVP で、ほかのストアのアプリを受け入れるか | 契約と基準の審査までを MVP で作り、受け入れは L1 の結論の後に開く | ADR-0010 |
| P7 | 別の決済を使う開発者に、ストアの課金の併置を必須にするか | 必須にする（本家と同じ）。返金と家族の共有を選べるようにするため。ただし L1 の結論を優先する | ADR-0010 |
| P8 | 同意が要る値上げの線 | 値上げはすべて同意を求める。同意がなければ期間の終わりで終える | ADR-0008 |
| P9 | 規則だけで認める返金の額 | 1 回 2,000 円、180 日で 3 回まで | ADR-0009 |
| P10 | 年齢の境目（13・18 歳）と、無料の入手にも承認を求めるか | ADR-0012 の表のとおり | ADR-0012 |
| P11 | A4〜A6 を承認する責任者の当番（夜間・休日）の人数と費用 | T&S とセキュリティの 2 系統、各 4 人の輪番 | ADR-0002 |
| P12 | 開発者の登録の料金 | 取る。使い捨ての登録を減らす。学生と非営利は免除 | `developer-accounts` の領域 |

### 選定・計測で決めるもの

| PoC | 確かめる想定 | 期限 |
| --- | --- | --- |
| `review-triage-poc` | 1 件 30 分、自動の承認 40%。悪い更新を通す率 | E5 の前 |
| `store-verify-device-poc` | 低い性能の端末で、200 MB の検証が 2 秒以内 | E6 の前 |
| `delta-ratio-poc` | 更新 1 回の転送 平均 30 MB。チャンクとパッチの比 | E7 の前 |
| `cdn-price-poc` | 1 GB 1.5 円、最大 1 Tbps を 2 社で受けられるか | E7 の前 |
| `stop-propagation-poc` | 停止が 15 分で 95%、60 分で 99%、24 時間ですべての端末の 90% | E9 の前 |
| `renewal-peak-poc` | 月初の 50 万件の更新を 6 時間以内 | E12 の前 |

端末の数、提出の数、入手と更新の回数、売上の想定は、PoC では決まらない。PM が市場の調べで確かめ、公開の後の実測で置き換える。

## 出典

確認日はすべて 2026-12-23。特に書いたもの以外は、本文を読んだ。

本家：

- 日本での変更（料率、別の決済、ほかのストア、安全の検査、停止）：[Changes to iOS in Japan](https://developer.apple.com/support/app-distribution-in-japan/)
- 審査：[App Review](https://developer.apple.com/distribute/app-review/)、[Guidelines](https://developer.apple.com/app-store/review/guidelines/)、[提出の状態](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-submission-statuses/)
- 規模と措置：[2025 年の透明性の報告](https://www.apple.com/legal/app-store/transparency/2025/)、[不正の対策の発表（2026 年 5 月）](https://www.apple.com/newsroom/2026/05/the-app-store-stopped-over-2-point-2-billion-usd-in-fraudulent-transactions-in-2025/)
- 署名：[App code signing process](https://support.apple.com/guide/security/app-code-signing-process-sec7c917bf14/web)
- 配信：[段階のリリース](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/)、[アプリの大きさ](https://developer.apple.com/documentation/xcode/reducing-your-app-s-size)
- 購入：[Transaction](https://developer.apple.com/documentation/storekit/transaction)、[定期購入](https://developer.apple.com/app-store/subscriptions/)、[猶予](https://developer.apple.com/help/app-store-connect/manage-subscriptions/enable-billing-grace-period-for-auto-renewable-subscriptions/)、[通知の種類](https://developer.apple.com/documentation/appstoreservernotifications/notificationtype)、[通知の送り直し](https://developer.apple.com/documentation/appstoreservernotifications/responding-to-app-store-server-notifications)、[承認と購入のリクエスト](https://support.apple.com/ja-jp/105055)
- 価格と支払い：[価格の設定](https://developer.apple.com/help/app-store-connect/manage-app-pricing/set-a-price/)、[支払いの受け取り](https://developer.apple.com/help/app-store-connect/getting-paid/overview-of-receiving-payments/)、[日本の消費税の知らせ](https://developer.apple.com/news/?id=bdl07n0d)
- 検索：[Discovery on the App Store](https://developer.apple.com/app-store/search/)
- 誤った失効の例（2020 年、パソコン向けのアプリ）：[Michael Tsai のブログ](https://mjtsai.com/blog/2020/08/04/apple-remote-kills-long-time-developers-apps/)。二次の資料で、本家の一次の発表は確かめていない（**未検証**）

日本の法令と公的な資料：

- スマホ新法：[条文](https://laws.e-gov.go.jp/law/506AC0000000058)、[公正取引委員会の指針（2025-07-29）](https://www.jftc.go.jp/houdou/pressrelease/2025/jul/250729_smartphone.html)、[競争の監視の報告（2026-12-18）](https://www.jftc.go.jp/houdou/pressrelease/2026/dec/261218_sumaho_kyousou.html)
- 資金決済法：[条文](https://laws.e-gov.go.jp/law/421AC0000000059)、[施行令](https://laws.e-gov.go.jp/law/422CO0000000019)、[金融庁（2026-05-22）](https://www.fsa.go.jp/news/r7/sonota/20260522/20260522.html)。内閣府令の除外の細部は読んでいない（**未検証**）
- 消費税：[条文](https://laws.e-gov.go.jp/law/363AC0000000108)、[国税庁 No.6568](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6568.htm)、[プラットフォーム課税の Q&A](https://www.nta.go.jp/publication/pamph/shohi/kazei/pdf/0024004-028_02-1.pdf)。媒介者が交付する特例は、[国税庁の Q&A](https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/48.pdf) の検索の要約だけを見た（**未検証**）
- 源泉徴収：[所得税法](https://laws.e-gov.go.jp/law/340AC0000000033)、[国税庁 No.2884](https://www.nta.go.jp/taxes/shiraberu/taxanswer/gensen/2884.htm)
- [特定商取引法](https://laws.e-gov.go.jp/law/351AC0000000057)、[民法](https://laws.e-gov.go.jp/law/129AC0000000089)、[景品表示法](https://laws.e-gov.go.jp/law/337AC0000000134)、[消費者庁のカード合わせの Q&A](https://www.caa.go.jp/policies/policy/representation/fair_labeling/faq/card)。ステルスマーケティングの告示の本文は読んでいない（**未検証**）
- 取引透明化法：[条文](https://laws.e-gov.go.jp/law/502AC0000000038)、[区分と規模の政令](https://laws.e-gov.go.jp/law/503CO0000000017)。2022 年 8 月施行の条文にあった、携帯電話のソフトウェアの提供の区分（2,000 億円）が、2025 年 12 月 18 日施行の条文にはないことを、2 つの条文を並べて確かめた
- 情報流通プラットフォーム対処法：[条文](https://laws.e-gov.go.jp/law/413AC0000000137)、[施行規則](https://laws.e-gov.go.jp/law/504M60000008039)
- [個人情報保護法](https://laws.e-gov.go.jp/law/415AC0000000057)、[外為法](https://laws.e-gov.go.jp/law/324AC0000000228)
