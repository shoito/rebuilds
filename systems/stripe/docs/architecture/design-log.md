# Design log: Stripe

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-26：既定案

PM の方針（本家 Stripe に寄せる、既定案）により、次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に集めた。計測・PoC・接続先の選定で決めるものは、下の「持ち越し」に置いた。

- **本家の名前・接頭辞を使わない**（リポジトリ共通の ADR-0006）。見出しは `<Brand>-Version`・`<Brand>-Should-Retry`・`<Brand>-Rate-Limited-Reason`・`<Brand>-Signature`。API キーは `<brand>_{pk|sk|rk}_{live|test}_`、Webhook の署名の秘密は `<brand>_whsec_`。ドメインは `api.<domain>`・`js.<domain>` など。オブジェクトの ID の接頭辞（`pi_`、`cus_`、`du_` など）は秘密ではないので本家に合わせる。ADR-0002・0006・0008・0025 の表記を改めた。
- **Dispute の ID は `du_`**、手数料は 1 件 1,500 円（本家の日本と同じ。[Stripe 料金](https://stripe.com/jp/pricing)）。
- **残高が足りないときの返金は本家に合わせる。** 利用可能な残高から引き、足りなければカードの返金は残高が足りるまで保留（最長 30 日、過ぎたら `insufficient_funds` で失敗）、他の決済手段の返金は失敗にする（[支払いの返金とキャンセル](https://docs.stripe.com/refunds)）。Dispute の引き落としはマイナスを許す。[payments.md](payments.md) の 10.2 節、[ledger.md](ledger.md)、ADR-0016 を揃えた。コンビニ・銀行振込の返金のために `refunds_payable` の口座を足した。
- **CDE の構成は ADR-0029 を正とする。** アカウントは cde-live・cde-test（ほかに cde-nonprod、cde-shared）。本体 → CDE は PrivateLink、CDE → 本体は SQS（`connector-results`）だけ。PaymentMethod の作成は「ブラウザ → vault-ingest（使い捨ての `card_input`）→ 本体の API → vault-core の紐づけ」の向きにし、CDE から本体を呼ばない。境界を越える識別子は `pm_` だけ（紐づけの 1 回だけ `card_input`）。[card-vault.md](card-vault.md)、[security.md](security.md)、[infrastructure.md](infrastructure.md)、[checkout.md](checkout.md)、ADR-0027 を揃えた。
- **Webhook の送信元の IP** は、専用の egress VPC の Elastic IP 付き NAT から出し、東京 3 個・大阪 3 個を最初から公開する（ADR-0025）。
- **数値の正本**：レート制限は [rate-limiting.md](rate-limiting.md) の 4 節（エッジの IP は api 5 分に 30,000、Vault・Checkout 5 分に 1,000）。Webhook の送信のタイムアウト（接続 5 秒・全体 15 秒）と送信先ごとの同時実行（10）は [events-and-webhooks.md](events-and-webhooks.md)。`lock_timeout` は 2 秒。冪等キーのパーティションは 48 時間で `DROP`。保持期間は [security.md](security.md) の 13 節。SLO は [runbooks/README.md](../runbooks/README.md) の 1 節。
- **監査の記録**：`security_events` は `audit_events` の一部として扱い、DB に 1 年、アーカイブに 7 年（ADR-0023）。
- **API のバージョン**：上げたバージョンを戻せる期間は 72 時間（本システムの決定）。`.preview` のバージョンは持たない（[api.md](api.md) の 15 節）。
- **その他の既定案**：要求のログは本文を持たずメタデータを 30 日。ダッシュボードのセッションはアイドル 12 時間・絶対 7 日。独自のロールは持たない。レビュー中の決済の入金は止めない。Checkout に CAPTCHA 相当の部品を作らず WAF の Challenge とルールで守る。`fingerprint` は加盟店ごと。銀行振込の PaymentIntent は自動で失効させない。ダッシュボードのホームは日次の集計の表から出す。`Retry-After` を 429 に付ける。
- 領域ごとの決定は、各文書の「決定と持ち越し」の節にある：[api.md](api.md)、[auth-and-keys.md](auth-and-keys.md)、[payments.md](payments.md)、[payment-methods.md](payment-methods.md)、[events-and-webhooks.md](events-and-webhooks.md)、[checkout.md](checkout.md)、[dashboard.md](dashboard.md)、[fraud.md](fraud.md)、[rate-limiting.md](rate-limiting.md)、[card-vault.md](card-vault.md)、[security.md](security.md)。

持ち越し（計測・PoC・接続先の選定で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 最初のカードのコネクタ（30 日のオーソリ、3DS Server と iframe、照会 API と整合性の時間、重複の扱い、TR-31 の要否、精算のサイクル、Dispute の通知の手段） | E3 の着手前に選ぶ。ADR-0011・0012・0030 の前提を確かめる |
| コンビニ収納代行（速報・確報、取り消し） | E8 の着手前に選ぶ |
| 提携銀行（振込の API の件数・締め・重複の識別子・名義照会、バーチャル口座の数と費用、口座振替での回収） | E4（入金）・E8（銀行振込）の着手前に選ぶ。法務の確認の結果にも依る |
| 外部の不正検知サービス、eKYC・反社・制裁の照合の提供者 | E9、E2 で選ぶ |
| 同時実行の上限、スロットの数、KMS の上限、コネクタの応答時間の実測 | E10 の負荷試験（k6） |
| QSA の選定、PrivateLink・指紋の扱い、附属書 A1 | E10 の QSA の事前相談 |
| JIT の仕組み（AWS TEAM など） | E10 の PoC（ADR-0020） |
| 検索 API の索引、読み取りの割当を止めるか | E11 の PoC と計測 |
| 本家の振る舞いで未確認のもの（手数料の丸め、`cancellation_reason`、アクセスポリシーの `code`、Webhook の自動の無効化の条件など） | 各文書の「持ち越し」に書いた Epic の Story で、本家のサンドボックスを観察して揃える |

## 2026-09-28：推奨案で確定

PM の方針（判断が要るところは推奨案でよい）により、法務以外の残りを次のとおり決めた。法務の確認待ち（L1〜L8）と、それに依るものは決めていない。接続先の選定、PoC、計測の項目は、上の「持ち越し」に残した。

- **3D セキュアの範囲は ADR-0012 のまま**（日本で発行されたカードの CIT では常に要求）。ガイドライン 6.1 版の都度の認証の原則に沿い、MVP はリスクの判断を持たないため。本家との違いは記録に残した（[ADR-0012](../decisions/0012-3ds-via-connector.md) の 2026-09-28 の注記、[fraud.md](fraud.md) の 5 節）。
- **決済の経路のレート制限は、全体の枠だけのまま**。正当な決済を断らないことを優先するため（[ADR-0009](../decisions/0009-rate-limiting.md)、[rate-limiting.md](rate-limiting.md) の 4.2 節）。
- **Aurora DSQL を S3 の候補から外し、ADR-0031 を accepted にした**。トリガーと RLS がなく、台帳の制約とテナントの分離が DB で守れないため（[ADR-0031](../decisions/0031-active-active-cells.md)、[infrastructure.md](infrastructure.md) の 10 節）。
- **境界を越える値の例外は `card_input` の 1 つだけとし、承認した**。カード会員データを含まず、使い捨てで 30 分で失効するため（[ADR-0029](../decisions/0029-multi-account-and-cde-layout.md) の注記、[card-vault.md](card-vault.md) の 2 節）。
- **DEK のキャッシュは AWS Encryption SDK の caching CMM で行う**。5 分のキャッシュをそのまま表せ、CDE に DynamoDB を足さずに済むため（[ADR-0019](../decisions/0019-vault-encryption-and-key-hierarchy.md) の 2026-09-28 の注記）。
- **結果不明を起こすテスト用のカード番号は、`4000000000` で始まり本家の表にない番号から選ぶ**。本家の番号との衝突を CI で防げるため（[payment-methods.md](payment-methods.md) の 4・8 節）。
- **会計への出力は、MVP では仕訳の CSV を経理が取り込む形にする**。会計システムを選ぶ前に始められるため（[payouts-and-reconciliation.md](payouts-and-reconciliation.md) の 7 節）。勘定科目の名前は法務・経理の確認待ちのまま。
- **ダッシュボードのセッションの長さは、本システムの値（アイドル 12 時間・絶対 7 日）で確定した**。本家の値が公開されていないため（[auth-and-keys.md](auth-and-keys.md) の 3.3 節）。
- **接続先の選定の条件と、比べる候補の絞り方を決めた**。コネクタ、収納代行、提携銀行、eKYC、不正検知、QSA を、各 Epic の Story で同じ物差しで選ぶため。どの会社にするかは選ばない（[intent.md](../intent.md) の「接続先の選定（法務以外）」）。QSA の最初の審査は、本番の加盟店を受け入れる前に受ける（[security.md](security.md) の 16 節）。
- **本家の実装を核に使っていないことを確かめた**（リポジトリ共通の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。本家の `stripe-node` は、Webhook の署名の互換を確かめるテストの道具としてだけ使い、製品のコードには入れない（[ADR-0025](../decisions/0025-webhook-signing-and-isolated-delivery.md) の 2026-09-28 の注記）。

## 2026-09-28：データモデル

データモデルを [data-model.md](data-model.md) と [data-model/](data-model/) にまとめ、列・制約・索引の正本にした（領域の文書は振る舞いの正本）。その際、文書の間の食い違いと抜けを、推奨案で次のとおり決めた。

- **パーティションをまたぐ一意**：PostgreSQL はパーティションの鍵を含まない一意を張れない。`idempotency_keys`・`connector_inbox`・`bank_statement_lines` は、`pg_advisory_xact_lock` で直列にし、直近のパーティションを確かめてから挿入する。`events` は日付の列 `created_on` をパーティションの鍵にし、同じ日の中で `(account_id, idempotency_source, created_on)` を一意にする（主な守りは遷移関数の冪等）。`webhook_deliveries` は `event_created_on` を鍵に含めて一意にする。[api.md](api.md)・[events-and-webhooks.md](events-and-webhooks.md) を揃えた。
- **`livemode` の列を持たない**（Vault DB を含む）。[payment-methods.md](payment-methods.md)・[card-vault.md](card-vault.md) を揃えた。
- **DEK の表（`vault_deks`）を持たない。** DEK は AWS Encryption SDK のメッセージに包んだ形で入る（ADR-0019 の注記）。漏洩の疑いの対象は `edk_hash`・`cmk_key_id` で探す。
- **内部向けの指紋を本体に置く。** 紐づけの応答で返し、`payment_methods.fingerprint_internal` に持つ。プラットフォームの不正検知だけが使い、加盟店に出さない（[ADR-0019](../decisions/0019-vault-encryption-and-key-hierarchy.md) の 2026-09-28 の注記）。QSA の確認の対象に含める。
- **公開可能キーの写しを CDE に置く**（`vault_publishable_keys`、本体 → CDE の `sync_publishable_key`）。vault-ingest が加盟店向けの指紋を計算するのに加盟店が要るため。あわせて、保存の状態を CDE に伝える `set_card_attached` を足した（保持の期限の計算に要る）。どちらも本体 → CDE の向きで、境界を越える識別子は変えない。[card-vault.md](card-vault.md) を揃えた。
- **`security_events` は `audit_events` の `category = 'security'` の行**（ビュー）にする。[auth-and-keys.md](auth-and-keys.md)・[dashboard.md](dashboard.md) を揃えた。
- **プラットフォームの行はテナントテーブルに入れない。** 不正検知のルール・リストは `platform_fraud_rules`・`platform_fraud_list_items`、入金・照合の加盟店をまたぐ表は RLS の例外にする。RLS の例外の一覧の正本は [data-model.md](data-model.md) の 3.3 節。[fraud.md](fraud.md)・[payouts-and-reconciliation.md](payouts-and-reconciliation.md)・[security.md](security.md) を揃えた。
- **テナントをまたぐ探索**は、`SECURITY DEFINER` の解決の関数と、読み取りだけの `sweeper` ロールで行う（[data-model.md](data-model.md) の 3.2・3.3 節）。
- **足りなかった表を最小で定義した**：`connector_routes`、`refund_bank_details`、`vault_publishable_keys`、`vault_bin_ranges`、`vault_test_cards`、`platform_fraud_list_items`。口座番号の列の暗号化に KMS の `bank-accounts` を足した（[security.md](security.md) の 5 節）。

## 2026-12-23：お金の記録がずれる穴を直す

「どの順番で壊れるか」だけを探して文書を読み直し、10 件の穴を見つけた（[未決の一覧](../../../../docs/open-decisions.md)の DOC-114〜123）。うち DOC-114・115 は、オーソリの芯を小さなモデル（[lab/model.js](../../lab/model.js)）で全部の順番に当てて確かめた。次のとおり直した。結果が分かるまで次の試行をしない、という決定（ADR-0011）は変えない。

- **送る前に `processing` にする。** 送っている間も `requires_confirmation` のままだと、取り消しを受け付けた後に承認が届き、加盟店には取り消し済み、顧客のカードには枠が残る。障害がなくても起きた（[payments.md](payments.md) の 3.1 節・4 節）。取り消しの側で送信中の試行を調べる案もあるが、状態を見るだけで判断できるほうを採った。
- **途中で止まった処理を拾う場所を 1 つにまとめた。** 試行、キャプチャ、取り消し、返金のどれも、`sweeper` が DB の状態から拾う（同 7.6 節）。キューと DLQ は、失ってもよいものとして扱う（CDE から結果と通知を運ぶ `connector-results` を除く）。
- **まだ送っていない試行も拾う。** `sent` は送る前に必ずコミットするので、`pending_send` のままの試行は送っていないと言い切れる（使い捨てのモデルで、全部の順番に当てて確かめた。リポジトリには置いていない）。ただし、計画外のリージョンの切り替えでは、そのコミットが失われていることがある。切り替えの手順では、カードの試行をすべて結果不明として扱う（[disaster-recovery.md](../runbooks/disaster-recovery.md)）。
- **送った返金は、Dispute が来ても失敗にしない。** 照会で確定させ、受理されていたら証拠に添える（[disputes.md](disputes.md) の 5.3 節）。
- **3DS を求められたら、新しい試行で送り直す。** 参照番号は ADR-0030 の決め方（PaymentIntent の ID と試行の番号）に揃え、`charges.attempt_no` を足した（[payments.md](payments.md) の 6.1 節・7.2 節）。
- **記録のない売上は、人が調べる。** 自動の返金はやめた（同 7.4 節）。
- **取り消しに「該当する取引がない」と返ったら、受理と同じに扱う**（同 7.4 節）。接続先の仕様で確かめる。
- **コンビニの期限切れの猶予は、収納代行の速報の最大の遅れから決める**（[payment-methods.md](payment-methods.md) の 5.2 節）。本家の約 1 時間より長くなりうる。
- **途中で止まった要求の再送は、前に作ったオブジェクトの続きから進める**（[api.md](api.md) の 7.3 節）。
- **カードの送り始めの `processing` では、Event を出さない**（[payments.md](payments.md) の 13 節）。出すと、ふつうのカードの決済のたびに Event が 1 つ増え、加盟店がすることのない通知が届く。

直した後に、別の AI エージェントが独立して読み直し（人のレビューではない）、直し方が生んだ穴と、残っていた穴を 8 件見つけた。次のとおり直した。1〜3 と 7・8 は、使い捨てのモデルで、直す前に壊れ、直した後に壊れないことを確かめた。

1. **一部のキャプチャの額を、送る前に残す**（`charges.amount_to_capture`）。残さないと、積み直しが全額を請求する（[payments.md](payments.md) の 5.3 節）。
2. **Checkout の Session は、PaymentIntent を取り消せたときだけ期限切れにする**（[checkout.md](checkout.md) の 3.1 節）。DOC-114 と同じ形の穴が、Session の側に残っていた。
3. **届いていないと分かった返金は、Dispute があれば送り直さない**（[payments.md](payments.md) の 7.5 節）。
4. **切り替えの後に結果不明とみなすのは、カードの試行だけにする**（同 7.6 節）。支払い待ちのコンビニ・銀行振込まで変えると、顧客が払っても反映できない。返金の参照番号は、返金の ID から決める。
5. **`sweeper` の停止と、`connector-results` の DLQ を、アラートにする**（[observability.md](observability.md) の 5.2 節）。回復を 1 つの仕組みに集めたので、それが止まったときに気づく必要がある。
6. **台帳にない売上は、見つけた時点で SEV2 にする**（[payouts-and-reconciliation.md](payouts-and-reconciliation.md) の 5.3 節）。
7. **次の試行を送る前に終わったときの遷移を、表に足した**（[payments.md](payments.md) の 3.1 節）。ないと、`processing` のまま残る。
8. **取り消しが受理され、応答だけを失ったときの終わらせ方を足した**（同 7.4 節・7.5 節）。

モデルが試すのは順番だけである。接続先の仕様、かかる時間、負荷は確かめていない。接続先の仕様は E3 の選定で、負荷は E10 の試験で確かめる。

続けて、残っていた 5 件（DOC-133〜135・137・138）を直した。DOC-137 のほかは、使い捨てのモデルで、直す前に壊れ、直した後に壊れないことを確かめた。

- **再送した要求は、リージョンを切り替えても同じ番号になる**（DOC-133）。コネクタの参照番号は、PaymentIntent の ID と試行の番号だけで決める。作成と確定を 1 回で送る要求では、その ID を冪等キーのハッシュから決める（[data-model.md](data-model.md) の 3.1 節）。モデルで、足りないことが 2 つ分かった。
  1. 同じ ID の行がもうあるときに、新しい ID を使うと、二重に請求する順番がある。その行の続きから進める（[api.md](api.md) の 7.3 節）。
  2. 回復のジョブが、行を作らずにオーソリを取り消すと、加盟店に成功を返した決済が、後で取り消される順番がある。行を先に作る（[infrastructure.md](infrastructure.md) の 5.4 節）。
- 代わりに、PaymentIntent の一覧は、ID ではなく作成の時刻で並べる（[api.md](api.md) の 5.1 節）。
- **取り消しの途中のオーソリは、次の支払いを妨げない**（DOC-134）。一意制約と不変条件から、取り消しを始めた試行を除く（[payments.md](payments.md) の 3.2 節）。
- **キャプチャも、送る前に `processing` にする**（DOC-135。同 5.3 節）。`automatic` のキャプチャを断られたときの行き先が決まっていなかったので、オーソリを取り消して `requires_payment_method` に戻すことにした。
- **キューの名前と台数を揃えた**（DOC-137。[capacity.md](capacity.md) の 2.6 節）。抜けていた行を足し、台数の合計から DB の接続数を数え直した（約 1,160 → 約 1,280。上限の目安は 2,500）。
- **カードの保存も、途中で止まれば拾う**（DOC-138。[payments.md](payments.md) の 11 節）。照会の答えにネットワークの取引 ID が含まれるかは、接続先を選ぶときに確かめる。

この 5 件も、別の AI エージェントが独立して読み直した（人のレビューではない）。見つかった 8 件のうち、直した文に関わる 6 件を直した。1〜3 は、使い捨てのモデルで、直す前に壊れ、直した後に壊れないことを確かめた。

1. **断る応答だけで、キャプチャが断られたと決めない**（[payments.md](payments.md) の 7.5 節）。送り直しに返る「重複」や「キャプチャ済み」を拒否と取り違えると、請求した決済を「取り消した」と伝えてしまう。照会で確かめてから決め、やり直すときは参照番号を変える。
2. **切り替えの後、オーソリだけの決済をすぐには取り消さない**（[infrastructure.md](infrastructure.md) の 5.4 節）。DOC-133 のモデルは、成功を伝えたかをジョブが知っている、と置いていた。実際には、その記録も決済と一緒に失われる。
3. **回復が終わるまで、見つからない PaymentIntent に 404 を返さない**（同）。404 を受けた加盟店が新しい決済で払い直すと、二重の請求になる。代わりに返す 503 は、冪等キーに保存しない（[api.md](api.md) の 7.3 節）。`lock_timeout` の 429 も同じにした。保存すると、待って再送しても、同じ応答が返り続ける。保存の件は、直している途中で気づいた。モデルでは確かめていない。
4. **手動のキャプチャを断られたら、Event で知らせる**（[payments.md](payments.md) の 13 節）。
5. **少額のオーソリの取り消しも、受理されるまで送る**（同 11 節）。
6. **一覧のカーソルの行がなければ、空の一覧ではなくエラーを返す**（[api.md](api.md) の 5.1 節）。

残りの 2 件は前からあった穴で、次のとおり直した（DOC-141・142）。どちらも、計画外のリージョンの切り替えの後に起こる。

- **大阪に残った行も、変える前にアクワイアラと照合する**（DOC-141。[payments.md](payments.md) の 7.7 節）。東京の記録を最後から何件失っても壊れないかを、使い捨てのモデルで、手動と自動のキャプチャのそれぞれについて、あり得る順番をすべて試した。はじめの案のままでは足りず、次の 4 つを足した。
  1. 今の番号だけでなく、続く番号も照会する。大阪の行が知らない試行が、東京で送られていることがある。
  2. 1 つ見つからないだけで止めない。送る前に終わった試行の番号は、アクワイアラに届いていない。
  3. 期限切れや `sweeper` が変える前にも照合する。
  4. 見つけた承認にも、不正検知の段 3 を通す。断って「失敗」と伝えた後で、その記録だけを失っていることがある（[fraud.md](fraud.md) の 2 節）。
- 見つけた承認が大阪の行の知らない試行なら、キャプチャの要求のほかは取り消す。同じカードなら引き継ぐ形も壊れなかったが、照会の答えにはカードの情報がないので、採らない。顧客のカードには、短いあいだ、2 つ分の枠が押さえられることがある。
- **キー付きの返金も、同じ ID になる**（DOC-142。[data-model.md](data-model.md) の 3.1 節）。加盟店が控えた返金の ID が見つからないときは、回復が終わるまで 503 を返す。404 を返すと、新しい返金を送り直す順番があった。
- **Event の ID は、元に戻せないことがあると認めた**（[events-and-webhooks.md](events-and-webhooks.md) の 9 節）。加盟店には、対象の ID と種類で見分けるよう案内する。

モデルで試していないのは、金額の違い（カードの違いだけを試した）と、複数のコネクタにまたがる照会である。照会のあいだに行が変わる場合は、別の小さなモデルで、答えを捨てる規則が要ることを確かめた。作り直す決済の中身をどう埋めるかは、後から決めた（DOC-147）。

作り直す決済の中身は、次のとおり決めた（DOC-147。[infrastructure.md](infrastructure.md) の 5.4 節）。

- **計算で戻せるものは、計算で決める。** Charge の ID は PaymentIntent の ID と試行の番号から、`client_secret` は ID から計算する。どちらも、記録を失っても、東京で返した値に戻る。`client_secret` は、DB にハッシュだけを置いていたので、取得の応答に入れると書いてあるのに入れられなかった。この食い違いも一緒になくなった。
- **戻せないものは、名前を残して、欠けた項目だけを埋める。** カードや `metadata` は、加盟店の再送か、障害時点のスナップショットから埋める。まるごと上書きすると、大阪で加盟店が変えた値が消えた。
- **中身が埋まるまで、Event を出さない。** 先に出すと、`metadata` で注文を探す加盟店は、どの注文か分からずに読み捨てることがある。2 回目は届かない。使い捨てのモデルで、直しの 2 つとも、外すと壊れることを確かめた。
- **採らなかった案**：カードの下 4 桁などを、照会の答えに含める接続先だけを選ぶ。接続先を狭めるわりに、`metadata` は戻らない。

## 2026-12-24：入金を止めた後の見直し

入金（加盟店への振込）を作ってから銀行に依頼するまでの間に、入金を止める理由が付くと、どうなるかを見直した（DOC-449）。ほかの題材で見つけた型（作った時に正しかった一覧を、後で見直さずに送る）を当てたものである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 止めたのに、送られる | 6:00 に入金を作る → 審査で入金を止める（制裁のリストとの一致など）→ 9:00 の締めでまとめる → 銀行に依頼する | 依頼の直前に、止める理由を 1 件ずつ見る。あれば取り消し、残高に戻す（[payouts-and-reconciliation.md](payouts-and-reconciliation.md) の 4.2 節の 2） |
| 片方の理由が終わると、もう片方の停止も消える | リスクの審査で止める → 口座を変え、同じ欄が「口座の変更」で上書きされる → 3 日が過ぎ、欄が空になる → 審査が続いているのに、入金が作られ、送られる | 理由を 1 件 1 行で持ち、付けた処理が自分の行だけを外す（同 2 節） |
| 入り込んだ人の口座へ送られる | 口座を変える → 3 日が過ぎる → 入金を作る → 持ち主が気づき、止めて、前の口座に戻す → 止める理由が全部なくなる → 残っていた入金を、行に書いた口座へ送る | 依頼の直前に、行の口座が今も入金先かを見る（同 4.2 節の 2） |

- **直しは、3 つとも必要だった。** 締めの時に見るだけでは、まとめてから依頼するまでの間に止めた入金が送られた。欄を 1 つのままにすると、先の理由を残しても、後の理由で上書きしても、片方が消えた。
- **引き受けるもの**：入金を作った後に口座を変えた加盟店は、その入金が取り消され、次の支払日まで待つ。手動の入金は、頼み直す。
- **残る制限**：銀行に依頼した後の停止は、組戻しを頼むしかない。戻るとは限らない。

**後から直した 1 つ**（同じ日。DOC-463）：はじめは、止める理由を種類ごとの印の集まりで持つ形にした。ほかの題材の見直しで、これでは足りないと分かった。審査 A で止める → 審査 B でも止める（同じ種類なので、印は 1 つのまま）→ A が「問題なし」で終わり、印を外す → B が続いているのに、入金が送られる。3 日の間に口座を 2 回変えたときも同じで、1 回目の 3 日が過ぎると、2 回目の停止も消えた。1 件 1 行に変えた。同じ形が `disabled_reason` にもあったので、値は残っている理由から毎回求め、拒否をなくせるのはその審査への異議だけにした（[merchant-onboarding.md](merchant-onboarding.md) の 8 節）。

**もう 1 つ足した**（同じ日。DOC-510）：理由を 1 件 1 行にしても、読む順を決めないと、また片方が消えた。`disabled_reason` を求める時も同じである。審査 A と審査 B が同時に終わる → どちらも、相手がまだ開いていると思って値を書く → 理由がないのに止まったままになる。対象の行をロックしてから、残っている理由を全部読む形にした。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：外した人が、古い招待で戻る穴の見直し

アカウントのメンバーは、招待でだけ入る。外したメンバーが、別の招待で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 外したメンバーが、戻ってくる（DOC-580） | 招待が 2 通出る（メールアドレスが 2 つある、または、入った後にもう 1 通送られた）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外した時刻より前に作った招待では、戻れないようにする（[auth-and-keys.md](auth-and-keys.md) の 4 節） |

- **比べるのは、行を書く文の中でする。** 先に見てから書くと、見た後に外された人が戻った。
- **引き受けるもの**：外した人を戻すには、新しい招待が要る。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
