# Design log: Coinbase

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。どれも `proposed` の ADR に基づく草案で、ロールの持ち主（Dev・PM・QA・Ops・法務）の承認を待つ。

## 2026-11-15：既定案

最初の設計（工程 1）で、判断が必要なところは推奨の既定案で進め、次のとおり決めた。法務の判断が必要なものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。

- **板の順序**：板ごとに 1 つの sequencer が入力に `seq` と時刻を付け、Amazon MSK に書けてから受け付ける。エンジンは記録から作り直せる決定的なレプリカで、レプリカのエンジンの要約で決定性を常に確認する（[ADR-0002](../decisions/0002-sequencer-and-event-journal.md)）。
- **約定の規則**：価格・時間の優先、板の注文の価格での約定。自己約定の防止の既定は本家の `dc` でなく `cancel_newest`（[ADR-0003](../decisions/0003-matching-rules-and-self-trade-prevention.md)）。
- **注文の拘束**：sequencer の前に台帳で拘束を書き、`client_order_id` で冪等にする（[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)）。
- **台帳**：Stripe とメルカリの複式簿記を引き継ぎ、資産ごとの貸借の一致と約定ごとに 1 回の記帳を足す。手数料は受け取る資産から引く（[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)）。
- **ウォレット**：ホット・ウォーム・コールドの 3 段。ホットの自動署名は利用者の暗号資産の 1% まで。ネットワークにつながる額の上限は `legal.hot_ratio_max`（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md)）。
- **署名**：方針と依頼の流れは自前、鍵は別のアカウントの署名の境界に閉じ、境界の中で方針と承認を確認し直す（[ADR-0007](../decisions/0007-signing-service-and-key-custody.md)）。
- **出金**：ステートマシン、許可リストの宛先だけ（待ち 24 時間。P4）、額による承認の段階、結果が分からない取引は作り直さない（[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md)）。
- **入金**：自前のノード 2 台で確認し、BTC は 3 承認で記帳・6 承認で出金に使える、ETH は確定で記帳（[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)）。
- **販売所**：板を通らない期限付きの提示、受け入れは 1 つのトランザクション、MVP はヘッジしない（[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md)）。
- **提供者**：eKYC・銀行・チェーン分析・トラベルルール・参照価格はアダプターの後ろ。障害の間は止める側に倒す（[ADR-0011](../decisions/0011-external-providers-boundary.md)）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

## 2026-11-15：統合

領域の文書（工程 2、21 本、ADR-0012〜0075）の間の食い違いを統合工程で次のとおり解いた。既存の ADR は、決定を変えるところに `2026-11-15 の注記（統合）` を追加した（ADR-0047 は注記に合わせて本文も直した）。どれも Dev（テックリード）か PM の承認を待つ。

- **入金の成熟の前の出金の止め**（D1。[ADR-0029](../decisions/0029-hold-kinds-and-withdrawal-restrictions.md)・[ADR-0009](../decisions/0009-deposits-confirmations-and-own-nodes.md)・[ADR-0050](../decisions/0050-fiat-withdrawals-idempotency-and-inquiry.md) の注記）：BTC の 6 承認前は、[ADR-0039](../decisions/0039-deposit-state-machine-and-withdrawal-lock.md) のとおり口座のすべての出金（暗号資産と日本円）を `held` の前で待たせる。`withdrawal_restrictions` に `scope`（`account`・`asset`）を追加し、`deposit_maturity` は `scope = account` の 1 行にした。ADR-0050 の円換算を引く式はやめた。売った日本円や、その日本円で買った ETH での持ち出しも閉じる。[ledger-and-balances.md](ledger-and-balances.md)・[fiat-and-banking.md](fiat-and-banking.md)・[withdrawals.md](withdrawals.md)・[deposits.md](deposits.md) を合わせた。
- **拘束に手数料の上限を足さない**（D2。[ADR-0004](../decisions/0004-order-entry-holds-and-idempotency.md)・[ADR-0005](../decisions/0005-ledger-balances-and-trade-settlement.md)・[ADR-0027](../decisions/0027-fee-schedules-and-rounding.md) の注記）：手数料は買い手は受け取る暗号資産、売り手は受け取る日本円から引くので、買いの拘束は `floor(価格 × 数量)` だけにした。成行の金額の指定は指定の金額のすべてをエンジンの代金の上限にする。PROP-LED-003 は「0 ≤ 手数料 ≤ 受け取る額」に改めた。README・order-entry-and-risk・ledger-and-balances・matching-engine・infrastructure・observability の例の数字を直した。
- **認証の変更後の 72 時間**（D3。[ADR-0008](../decisions/0008-withdrawal-pipeline-and-approvals.md) の注記、[ADR-0045](../decisions/0045-allowlist-registration-recorded-in-boundary.md)）：パスワードは持たないので、契機は [ADR-0053](../decisions/0053-sign-in-step-up-cooldown-and-api-keys.md) のパスキーの追加・TOTP の再設定・メール・電話番号の変更・回復にした。
- **ノードの遅れ**（D4）：食い違いではない。2 ブロック・1 エポックは SLO（目標）、3 ブロック・2 エポックは記帳を止める閾値（ADR-0009 の注記、[chain-nodes-and-confirmations.md](chain-nodes-and-confirmations.md) の 2 節）。
- **ブロードキャストの経路**（D5。[ADR-0047](../decisions/0047-fee-estimation-and-broadcast-paths.md) の注記と本文、ADR-0009 の注記）：署名の境界はノードへの経路を持たない（[ADR-0071](../decisions/0071-aws-accounts-network-and-egress.md)）。侵害時にコールドへ逃がす取引も境界の中で署名して普段の出力経路で渡し、`wallet-orchestrator` が流す。README の 1.2 節の図から境界 → ノードの線を外した。
- **ウォレットの間の移し替えの承認**（D6。[ADR-0037](../decisions/0037-transfer-routes-and-warm-target.md) の注記、題材の [AGENTS.md](../../AGENTS.md)）：コールドへ入る移し替え（目標を超えた分）は自動、ウォームとコールドから出る移し替えは 2 人以上の承認、と書き分けた。
- **出金の遷移**（D7。ADR-0008 の注記）：遷移のすべては [ADR-0042](../decisions/0042-withdrawal-transition-table.md) の DT-WD を正とする。
- **NFR-008 の除外**（D8）：「承認とコンプライアンスの待ちを除く」に揃えた（README の 3 節、withdrawals、custody-and-keys）。
- **拘束の照合**（D9）：NFR-004 を `source_type` ごとの比較で書き直し、販売所の受け入れの項を外した（1 つのトランザクションで記帳し、拘束を残さない。ADR-0010）。intent の同じ記述は intent の持ち主が直す。
- **手数料の見積もりの持ち主**（D10）：ノードからの見積もりは chain-nodes-and-confirmations、利用者の出金の手数料の表と引き上げの判断は withdrawals（README の 7 節）。
- **税の書類**（D11）：利用者への年間の報告書は ledger-and-balances、税務署への提出は regulatory-compliance-japan（README の 7 節）。
- **`kyc-vault` の中身**（D12。AGENTS.md）：公的個人認証の確認結果を置き、個人番号は受け取らない（集めるかは法務の L10）。
- **本番の監視**（D13）：取引の監視は注文と取り消しだけで約定させない（仮装売買の形を避ける。法務の L7）。入出金の監視は本番で最小の額を本システムの監視用ウォレットとの間で動かす（P13）。[observability.md](observability.md) の 4.5 節を既定案にした。quality.md は quality の持ち主が直す。
- **口座の制限の表**（D14。[ADR-0019](../decisions/0019-account-trading-restrictions.md) の注記）：`account_restrictions` は kyc-and-accounts の 1 つの表（[ADR-0052](../decisions/0052-account-lifecycle-levels-and-restrictions.md) の列の形）にし、取引の理由（`kyc_incomplete` など）は `reason_code` の値として足す。理由ごとの扱いは理由の表 `restriction_reasons` で持つ。
- **販売所の 2 つの規則**（D15。[ADR-0010](../decisions/0010-brokerage-quotes-and-inventory.md) の注記）：1% の比較は提示の時の仲値と受け入れの時の仲値（[ADR-0024](../decisions/0024-brokerage-mid-price-and-spread.md) と同じ）。スプレッドを広げるのは在庫の偏りを増やす向き（brokerage-quotes の式と同じ）。
- **注文の行の正本**（D16）：README の 1.3 節 A の 2 を、core の `orders` が正本、ledger は拘束の行と仕訳を冪等キーで書く、に直した（[ADR-0017](../decisions/0017-order-row-states-across-clusters.md)）。
- **持ち主の記録の更新失敗**（D17。[ADR-0072](../decisions/0072-matching-placement-across-azs.md) の注記）：[ADR-0002](../decisions/0002-sequencer-and-event-journal.md) の fencing と食い違わない。板ごとに 1 つの `transactional.id`、新しい持ち主は fencing の後に記録の末尾を読む、commit の後に受け付けを返す、の 3 つで、更新に失敗した古い持ち主が書き続けても入力は失われず重ならない。fail closed にはしない。「2 つ目の書き手は生まれない」は言い過ぎなので注記で直した。
- **費用の幅**（D18）：README の 2.1 節の約 8 万 USD（±50%）は残し、[capacity.md](capacity.md) の内訳の和 約 5.5 万 USD との差は未検証の項目で、`cost-baseline` で確認すると書いた。
- **手順の名前**（D19）：`order-intake-degraded` は `order-entry-degraded`、`market-data-lag` は `market-data-degraded`、`signing-policy-release` は `signing-policy-rollout` に揃えた。
- **署名の方針の切り替え**（[ADR-0035](../decisions/0035-signing-policy-bundle-and-decision-table.md) の注記）：「切り替えの間は 2 つのバンドルを最大 1 時間有効にしてよい」をやめ、[delivery.md](delivery.md) の 4.9 節（自動署名を止め、手続き中の依頼を待ってから切り替え、猶予を持たない）に揃えた。値を緩める変更の 24 時間の待ちは変えない。
- **ネットワークにつながる額の分子**（[ADR-0006](../decisions/0006-wallet-tiers-and-cold-ratio.md) の注記）：ホット ＋ ウォーム ＋ 集約の前の ETH の入金アドレスの残高にした（入金アドレスの鍵はオンライン）。[custody-and-keys.md](custody-and-keys.md) の 4 節を合わせた。
- **ETH の集約の手数料**（ADR-0009 の注記）：ETH 本体はアドレス自身の残高から支払う。本システムが手数料を送るのはトークンを扱うときだけ（[ADR-0041](../decisions/0041-eth-deposit-detection-and-sweep.md)）。
- **名前の統一**：
  - 入金の仕訳の型：deposits の `deposit_credit` を、ledger-and-balances の `crypto_deposit` に揃えた。
  - `legal.*` の鍵：`legal.daily_volume_publication` を ADR-0023 の `legal.daily_volume_definition` に揃え、領域の文書が追加した `legal.kyc_record_fields`・`legal.kyc_reverify_on_method_sunset`・`legal.travel_rule_threshold_jpy`・`legal.travel_rule_self_hosted_proof`・`legal.brokerage_display`・`legal.cost_basis_method` を [regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 4.2 節のカタログに追加した。
  - 法務と PM の番号：領域の文書の仮の番号を intent の番号にした（法務の L15〜L19、PM の P5〜P14）。
  - Story の Epic：`order-load-generator` を roadmap に合わせて E9 に置いた（capacity）。
- **本家との意図した違い**（README の 1.4 節）：取引所の置き場所、エンジンの冗長、板のすべての差分配信、個人の宛先の許可リストと待ち時間、手数料の段、手数料を取る資産の行を追加した。
- **事実の確認**：板と約定の優先・約定の価格・自己約定の防止・注文の状態、配信の通し番号、`level2` と `level2_batch`、置き場所と配備、INTX の帳簿の 24 時間を、公式資料で読み直して確認した（2026-11-15）。報道だけの項目（2026 年 5 月の停止、2025 年の漏えい）と個人向けの許可リストは**未検証**のままにした。

残したもの（次の工程で決める）：

- 口座の制限の理由コードの名前（`takeover_suspected` と `takeover_lock`、取引の `frozen` と `sanctions_match`・`legal_order`）を 1 つの一覧にそろえる（データモデル工程）。
- 署名方針の宛先の種類 `house_hot`・`house_warm`・`house_cold`（利用者用ウォレットの段階）と `house_wallet`（本システムの財産）の名前の取り違えやすさ（ADR-0035 の注記。データモデル工程）。
- 入金アドレスの残高を台帳で `wallet:hot:ETH` の中に持つか、別の口座にするか（[deposits.md](deposits.md) の 14 節。ledger-and-balances の領域）。

## 2026-11-15：データモデル

工程 4 で、領域の文書（21 本）の data-model の項目と ADR から、[data-model.md](data-model.md) と [data-model/](data-model/) の 14 のファイル（Aurora の 125 表、署名の境界の記録 6、`watch` の DynamoDB 2）を書いた。統合工程の結論（D1・D2・D9・D14 など）をそのまま形にし、統合で残した名前を次のとおり揃えた。どれも Dev（テックリード）の承認を待つ。領域の文書と ADR の本文は持ち主が直す（data-model.md の 10 節の G1〜G14）。

- **口座の制限の理由**（統合の残り。N1）：[accounts-and-kyc.md](data-model/accounts-and-kyc.md) の `restriction_reasons` を 1 つの一覧にした。`takeover_suspected` は `takeover_lock` に揃え、ADR-0019 の `frozen` は `kind = frozen` の `sanctions_match`・`legal_order`・`deceased` に分けた。`kyc_incomplete` と `closing` は制限の行にせず、寿命の状態で表す。`trading_suspended` は残し、DT-KYC-001 の `restricted` の行との違い（売りも止め、板の注文を取り消す）を理由の表の列で持つ。
- **署名方針の宛先の種類**（統合の残り。N2）：データモデルでは `tier_hot`・`tier_warm`・`tier_cold` と `house_wallet`。`wallets` の持ち主の列は台帳と同じ `property_class`（`user`・`house`）。
- **名前**：`account_id` は利用者の口座、台帳の口座は `ledger_account_id`（N3）。板は `btc_jpy`（N4）。自己約定の組は `self_trade_group_id`（N8）。AML の案件のイベントは `compliance_case_events`（N9）。
- **手数料の表は 1 つ**（N5）：`withdrawal_fee_tables` を `fee_schedules`（core、`crypto_withdrawal`）にまとめ、最小の出金額を `min_amount` にした。
- **仕訳の型**（N6）：`deposit_reversal_hold` は `hold`（`source_type = reorg`）。`fiat_withdrawal_return` を型の一覧に入れた。
- **残高の行を 2 つに分けた**（N7）：利用者の `balances` と、照合と在庫のための `ledger_balances`。`fee_revenue:*` は約定ごとに更新しない（capacity の行数を変えない）。
- **冪等キーの表**：`journals` の月単位のパーティションと全期間の一意を両立させるため、パーティション分割しない `idempotency_keys` を ledger に置いた（ADR-0001 の ledger の「冪等キー」）。同じ理由で `orders` は S1 ではパーティション分割しない。
- **出金の制限は 1 つの表**（N10）：`withdrawal_restrictions` の `scope`、`deposit_maturity` は `scope = account`（D1 のまま）。口座の制限・出金の待ちとは別の表。
- **見つけた食い違い**：精算の `to_user`（本システムのウォレット → 利用者用ホット。ADR-0032）を ADR-0037 と DT-POL が許さない（G1）。データモデルはこの経路を持たず、custody-and-keys と segregation-and-reconciliation の持ち主に委ねた。

残したもの：署名の境界の記録の保存先、`kyc-vault` の人ごとの鍵の表、日本円の出金の `returned` の仕訳の型、販売所の提示の量、`orders` の分け方、入金アドレスの残高の台帳での置き方（[data-model.md](data-model.md) の 9 節）。

## 2026-12-23：食い違いの扱い

[docs/open-decisions.md](../../../../docs/open-decisions.md) の DOC-024〜029 の結果。

- **決めたもの**（推奨で決めた）：
  - 署名の方針の切り替え（DOC-024）：猶予なし。前のバンドルは次が有効になった時に `retired`。緩める変更は先に `pending` で届けて 24 時間待ち、人の操作で有効にする。
  - 冪等キー（DOC-028）：パーティション分割しない `idempotency_keys`。消すのは注文の拘束・解放のキーだけ（13 か月）。
- **暫定の扱い**（確認を待つ）：
  - 方針のロールバックも 24 時間の例外なし（DOC-025。セキュリティ）。
  - 精算の `house_wallet` → 利用者用ホットは拒否したまま、販売所の買いを公開しない（DOC-026。セキュリティ・財務・法務）。
  - `trading_suspended` は売りも止める（DOC-027。法務・コンプライアンス）。
  - 組戻しの型 `fiat_withdrawal_refund` と、ETH の入金アドレスの口座 `wallet:deposit:ETH`（DOC-029。Dev・財務）。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **決めたもの**：DOC-025（方針のロールバックにも 24 時間の待ちの例外を作らない）、DOC-029（組戻しの型 `fiat_withdrawal_refund` と、口座 `wallet:deposit:ETH`）。
- **待ちのまま**：DOC-026 と DOC-027。暫定の扱いで設計を進めるが、法務の結論（L2・L3・L7・L16）が必要である。販売所の買いは公開しない。

## 2026-12-23：壊れる順番を探す見直し

中心となる約束は「1 つの出金は、1 回だけ届く」である。2 回届くか、いつまでも届かないか、届いたのに残高まで戻る順番だけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 同じ出金を 2 回送る。または、送った出金を取り消して残高まで戻す（DOC-154） | 東京が署名してブロードキャストする → まだブロックに入らないうちに東京が止まる → 大阪の DB と境界の記録には、送ったことがコピーされていない → 照合の差は 0 なので出金を再開する → 大阪が別の入力で署名してブロードキャストする（または、利用者の取り消しを受ける） | 署名した取引は、東京と大阪の両方の記録に書けてから渡す。切り替えでは、東京を締め出し、記録から出金を戻してから、遷移と板を動かす（[ADR-0076](../decisions/0076-signature-on-record-in-both-regions-before-release.md)） |
| 承認の済んだ出金が `signing` から動けない。承認を集め直すと、2 つの取引に署名する（DOC-155） | 承認が揃う → 境界に届く前に 30 分が過ぎる → 境界が拒否する（出口の遷移がない）。または、signer の応答が遅れる → 期限が切れて拒否される → 集約した承認で、別の取引に署名する → 先の署名も後から出てくる | signer に依頼する前に「受け付けた」と書く。期限は受け付けの時にだけ確認する。境界が「受け付けていない」と答えたときだけ、承認へ戻す（[withdrawals.md](withdrawals.md) の W27） |
| 送金は終わったのに、出金が終わらない（DOC-156） | 詰まる → 手数料が上限を超え、置き換えの承認を待つ（`replacing`）→ 元の取引がブロックに入る → `replacing` から進む遷移がない | W20 を `replacing` にも適用し、この出金の取引のどれが入っても進める |

- **照合は、送っていないことの証拠にならない。** 照合はブロックに入った取引だけを見る。ブロードキャストした取引も、署名して渡しただけの取引も、後から入りうる。「照合が 0 になったら開ける」という決まりが、かえって安心の理由になっていた。
- **修正はどれも必要だった。** 切り替えは、両方に書く、締め出す、コピーしてから動く、の 3 つのうち 1 つでも外すと壊れた。承認期限は、集約の遷移だけを追加すると、かえって 2 つの取引に署名した。
- 順番ではなく、組み合わせで届かなくなる穴も 2 つあった。
  - **作り直しの条件を、誰も確認できない**（DOC-157）：ADR-0044 は、署名の境界がノードに照会して確認するとしていた。ADR-0071 は、境界にノードへの経路を持たせない。方針の表にも作り直しの行がなく、依頼は最後の行で必ず拒否された。セキュリティと財務の 2 人の承認の行（P14）を足した。
  - **手数料を上げるお金が、お釣りに残っていない**（DOC-158）：入力と宛先の額を変えずに手数料を上げるには、お釣りから出すしかない。もとの決まりは「最小の組」を選ぶので、お釣りがほとんど残らないことがあった。0.002 BTC 以上残る組を選ぶことにした。
- **採らなかった案**：
  - 大阪が mempool を見て、送った取引を探す。mempool は取引を落とすので、見えないことは証拠にならない。
  - すべての取り消し前に、境界へ「この出金を閉じる」と書く。切り替え後の取り消しも守れるが、出金の行ごと失われた場合は守れない。記録から戻す手順があれば、閉じる手順は不要である。

二重送金のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。承認期限と置き換えの待ちは、使い捨てのモデルで確認した。モデルに入れていないのは、確定した取引の巻き戻り、鍵の侵害、ETH の nonce の割り当て、移し替えと集約、大阪に書く待ち時間である。

## 2026-12-24：乗っ取られたアカウントを返す順番の見直し

「これは私ではない」で止めたアカウントを、本人に返す手順を、6 つの題材（Airbnb、App Store、Coinbase、Gmail、Kindle、メルカリ）でまとめて見直した。この題材では、次の順番で壊れた（DOC-442）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 返した口座に、また入られる | 乗っ取った者がパスキーと API キーを追加する → 本人が口座を止める → 担当が本人を確認し、`takeover_lock` を外す → 追加されたパスキーか API キーで、また入る | 本人が残すと言ったものだけを残し、ほかを取り消してから、最後に外す（[kyc-and-accounts.md](kyc-and-accounts.md) の 5.4 節） |
| 止める前に依頼された出金が出ていく | 乗っ取った者が出金を依頼する → 承認を待つ（最長 3 営業日）→ 本人が口座を止める → 承認がそろい、署名して送る。または、止めている間は待ち、口座を返した後に送る | 署名を依頼する直前に、「依頼した後に口座が止まったか」を見る。もう外れていても取り消す（[withdrawals.md](withdrawals.md) の W28。日本円は [fiat-and-banking.md](fiat-and-banking.md) の 6.3 節） |
| 外したパスキーを署名の境界が受け続ける | 担当が、追加されたパスキーを取り消す → 境界の表には、取り消しを書く所がない | 取り消しも境界へ送る（[ADR-0045](../decisions/0045-allowlist-registration-recorded-in-boundary.md)） |

- **修正はどれも必要だった。**
  - パスキーだけを消しても、連絡先か API キーが残れば入られた。追加されて 3 日以内のものだけを消すと、前から入られていた時に残った。すべてを消しても、外した後に消すと、その間に入られた。
  - 出金は、「今止まっているか」を見るだけでは、返した後に送った。止めた通知で取り消すだけでは、通知が遅れた時に送った。
  - パスキーの取り消しをすぐに境界へ送ると、その鍵で依頼して承認を待っていた出金を境界が拒否し、`signing` から動けなくなった。その鍵で署名した出金がなくなってから送る。
- **引き受けるもの**：本人が依頼していた出金も取り消す。依頼したのがどちらかを仕組みでは見分けられない。本人が出し直す。

起こりうる順番は、使い捨てのモデルですべて試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：ロックや退会をまたぐ、書きかけのリクエストの見直し

口座を凍結している間も、照会のためのログインはできる。途中だったログインと追加が、凍結を外した後に何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 凍結を外した後に、乗っ取った者のセッションで取引できる（DOC-560） | 乗っ取った者がパスキーを確認する → 凍結し、全セッションが終わる → 途中だったログインが、セッションを作る → 本人が、前からあるパスキーで確認する → 乗っ取った者のパスキーを外す → 凍結を外す | 外すトランザクションが、本人が使っている 1 つを除いて、全セッションを終える（[kyc-and-accounts.md](kyc-and-accounts.md) の 5.4 節） |
| 外したパスキーで、凍結を外した後に入られる（DOC-560） | 同じ始まり → 本人が確認し、パスキーを外す → 凍結を外し、ほかのセッションを終える → 途中だったログインが、セッションを作る | 作る時に、使った手段がまだあることを見る（同 5.1 節） |
| 選ばなかった宛先や API キーが、凍結を外した後に追加される（DOC-560） | 宛先を追加するリクエストが来る（セッションは生きている）→ 凍結し、全セッションが終わる → 本人が見直す → 凍結を外す → 宛先が書かれる | 書くトランザクションが、口座とセッションの行を取り、凍結とセッションの両方を見る（同 5.2 節） |

- **2 つとも必要だった。** 外す時に全セッションを終えるだけでは、その後にできるセッションが残る。手段を見るだけでは、凍結の間にできたセッションが残る。
- **採らなかった案**：凍結の間はログインも止める。守れるが、本人が残高を確認できなくなる。照会だけを許す現在の表（DT-KYC-001）を変えない。
- **引き受けるもの**：本人も、確認に使った端末のほかでは、もう一度ログインする。
- **決めずに残したもの**：退会した口座の入金アドレスに、後から暗号資産が届いた時の扱い（DOC-569）。
- **穴がなかったもの**：注文と凍結のすれ違い。順序付けが、口座の停止を注文と同じ列に入れて判定する（[ADR-0019](../decisions/0019-account-trading-restrictions.md)）。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-586、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 本人が止めた口座から、出金される | 待ちが終わる → 本人が「これは私ではない」を押す → 東京が止まり、大阪に届かない → 大阪が署名して送る | 出金を再開する前に、直近 30 日の待ちをもう一度通知し、72 時間を数え直す。署名前の出金は取り消し、依頼し直してもらう |
| 担当が止めた口座が、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを再開する → 売り買いして、出金する | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを適用する |
| 失効させたキーや、消した宛先が戻ったことを、誰も知らない | 利用者が API キーを失効させ、宛先を消す → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を通知し、もう一度確認してもらう |

- **進んでいる待ちだけをやり直すのでは、足りなかった。** 待ちが終わった直後に止めた分も失われる。もう終わった待ちも、直近 30 日の分はやり直す。
- **した順にすべてやり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを適用する。
- **乗っ取りの疑いで凍結した口座は、最後の決定だけでも足りなかった**（DOC-591）。止める → 見直して、追加されたパスキーを外す → 解く → 東京が止まる、の順で、外したパスキーが大阪で戻り、また入られる。解いた後でも、もう一度止めて見直す。最後の決定だけを適用する形は 27 通りのうち 8 で壊れ、直した形は 19 通りで壊れなかった。
- **残る制限**
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 通知してから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）。
- **引き受けるもの**：計画外の切り替え後、直近 30 日に手段か連絡先を変えた人は、出金を最長 72 時間、余分に待つ。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。止めた口座への支払いは 22 通りのうち 3 で壊れ、直した形は 43 通りで壊れなかった。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-25：リフレッシュトークンの履歴と再送

アプリのログインの更新に、再送の決まりを追加した（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-608・609）。形はメルカリの題材を引き継ぐと書いていたが、そのための表と列がなかった。あわせて、`SECURITY DEFINER` の関数を作るときの決まりを追加した（DOC-612）。

| 何が起きるか | 起きる順番 | 直し方 |
| --- | --- | --- |
| 何もしていない人がログアウトする | アプリが更新を要求する → 応答が通信の途中で失われる → アプリが同じトークンを再送する → 現在のトークンと違うので、拒否される | 次のトークンがまだ使われていなければ、最初と同じ応答を返す。端末の鍵の署名があるので、時間の制限は設けない（[kyc-and-accounts.md](kyc-and-accounts.md) の 5.1 節） |
| 複製されたトークンに、気づけない | 誰かがトークンを複製して使う → 本人のトークンが古くなる → 本人が使っても、現在のトークンのハッシュしかないので「知らないトークン」になる | 使用済みのトークンのハッシュを `refresh_tokens` に残す。使用済みのトークンが届いたら、そのセッションを取り消す（同 5.1 節） |
| 所有者の権限で動く関数が別の表を読む | 呼び出す側が同じ名前の一時表を作る → 関数を呼ぶ → 関数が一時表のほうを読む | 関数に `SET search_path = <スキーマ>, pg_temp` を付ける（[data-model.md](data-model.md) の 3.3 節） |
| 呼べるはずのないロールが関数を呼べる | 新しい関数を作る → `EXECUTE` は最初からすべてのロールにある → 権限のないロールが所有者の権限で行を読む | `EXECUTE` を `PUBLIC` から外し、使うロールだけに与える。作成と同じトランザクションで行う（同じ節） |

- **引き受けるもの**：更新のたびに、`refresh_tokens` に 1 行を足す。

再送の決まりは、Airbnb やメルカリの題材で調べたモデルと同じ形なので、改めて調べていない。関数の 2 つの問題は、手元の PostgreSQL 17 で確認した。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：「これは私ではない」のリンク

通知のメールに入れる「これは私ではない」のリンクに、何を入れ、どう確認するかを決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-626）。[kyc-and-accounts.md](kyc-and-accounts.md) の 5.2 節にある。以前は、押すと口座が止まることだけを書いていた。

- **決めたこと**：ログインせずに押せる。リンクは署名で確認し、サーバーに行を作らない。期限は 30 日。開いただけでは止めず、画面のボタンで止める。
- **残る制限**：届いたメールを読める人は、だれでも口座を止められる。止めるほうに倒し、返す時に本人を確認する（5.4 節）。30 日より前の通知からは止められない。その時は窓口に頼む。

文書を読んで見つけた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。
