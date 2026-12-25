# Payments: Stripe

PaymentIntent・SetupIntent の状態遷移、確定（confirm）、3D セキュア、オーソリ・キャプチャ・取り消し、返金、コネクタの結果が分からないときの回復。決済手段とコネクタの中身は [payment-methods.md](payment-methods.md)、チャージバックは [disputes.md](disputes.md)、仕訳の口座は [ledger.md](ledger.md) にある。

決定：PaymentIntent を唯一の決済オブジェクトにする（[ADR-0010](../decisions/0010-payment-intent-state-machine.md)）。コネクタの結果不明の回復と振り分け（[ADR-0011](../decisions/0011-connector-abstraction-and-unknown-outcome.md)）。3D セキュア（[ADR-0012](../decisions/0012-3ds-via-connector.md)）。日本の非同期の決済手段（[ADR-0013](../decisions/0013-japan-async-payment-methods.md)）。コネクタからの通知の取り込み（[ADR-0014](../decisions/0014-connector-inbox.md)）。

## 1. 方針

- **本家の API の形と状態の名前をそのまま使う。** 状態は `requires_payment_method`、`requires_confirmation`、`requires_action`、`processing`、`requires_capture`、`succeeded`、`canceled` の 7 つ（[PaymentIntent object](https://docs.stripe.com/api/payment_intents/object)、[ライフサイクル](https://docs.stripe.com/payments/paymentintents/lifecycle)。2026-09-26 に確認）。加盟店が本家の SDK と文書で組み込めることを優先する。
- **1 つの PaymentIntent で、成功するオーソリは高々 1 回。** 試行（Charge）は何度でも作れるが、「送信中・結果不明・オーソリ済み」の試行は同時に 1 つまでにする。DB の部分一意制約で守る（8.1 節）。
- **結果が分からないうちは、次の試行をしない。** コネクタがタイムアウトしたら、照会と取り消しで結果を確定させてから、失敗として返す（7 節）。
- **送る前に、送ることを記録する。** 試行を `sent`、PaymentIntent を `processing` にしてコミットしてから、コネクタへ送る。送っている間は取り消しを受け付けない（3.1 節・4 節）。途中でプロセスが止まった試行は、あとから拾って結果を確認する（7.6 節）。
- **お金が動く遷移は、仕訳と同じトランザクションで書く**（[ADR-0003](../decisions/0003-double-entry-ledger.md)）。オーソリはお金を動かさないので仕訳を書かない。キャプチャ・返金・Dispute で書く（9 節）。
- **状態遷移は、下の表にあるものだけを許す。** 表にない遷移は、コードの 1 か所（遷移関数）で拒否する。

## 2. オブジェクト

| オブジェクト | ID | 役割 |
| --- | --- | --- |
| PaymentIntent | `pi_` | 1 回の支払いの意図。金額・通貨・状態・キャプチャの方式を持つ。加盟店が作り、確定し、キャプチャ・取り消しする |
| Charge | `ch_` | 確定 1 回ごとの試行。コネクタへのリクエストと結果、オーソリの期限、3D セキュアの結果、キャプチャ済みの額を持つ。API では読み取り専用（`latest_charge`） |
| Refund | `re_` | 返金。Charge に属する。1 つの支払いに複数作れる |
| SetupIntent | `seti_` | 課金せずに決済手段を保存する意図。3D セキュアで認証し、将来の加盟店起点の決済（MIT）に使えるようにする |
| SetupAttempt | `setatt_` | SetupIntent の確定 1 回ごとの試行 |
| PaymentMethod | `pm_` | 決済手段。カードはトークンと表示用の情報だけを持つ（[payment-methods.md](payment-methods.md)） |

- 本家の Charges API で直接課金する経路（`POST /v1/charges`）は作らない。Charge は PaymentIntent の中の試行としてだけ存在する（[ADR-0010](../decisions/0010-payment-intent-state-machine.md)）。
- テーブル：`payment_intents`、`charges`、`refunds`、`setup_intents`、`setup_attempts`、`connector_requests`（コネクタへのリクエストの記録。7 節）。すべて `account_id` と RLS を持つ（[ADR-0002](../decisions/0002-account-tenancy.md)）。ほかに受信箱 `connector_inbox`（RLS の例外）と振り分け `connector_routes`。列・索引の正本は [data-model/payments.md](data-model/payments.md)。

## 3. PaymentIntent の状態遷移

次の図は、3.1 節の遷移表を要約したものである。食い違ったら表を正とする。「試行中」は状態ではなく、試行（Charge）を作ってから送り始めるまで（振り分け、3DS の開始、不正検知）を表す。その間、`status` は変わらない。送り始めるときに `processing` にする。

```mermaid
stateDiagram-v2
    state "requires_payment_method" as rpm
    state "requires_confirmation" as rc
    state "試行中（Charge を作った。まだ送っていない）" as attempt
    state "requires_action<br/>（3DS・支払い待ち）" as ra
    state "processing<br/>（送信中・結果待ち）" as proc
    state "requires_capture<br/>（capture で processing へ）" as rcap
    state "succeeded" as succ
    state "canceled" as canc

    [*] --> rpm : 作成（payment_method なし）
    [*] --> rc : 作成（payment_method あり）
    rpm --> rc : 更新で payment_method を付ける（3.3 節）
    rpm --> attempt : confirm
    rc --> attempt : confirm
    ra --> rc : 更新で金額か決済手段を変える（3.3 節）
    attempt --> ra : 3DS のチャレンジ<br/>支払い番号・振込先の発行
    ra --> attempt : 3DS 成功
    ra --> rpm : 3DS 失敗・放棄<br/>コンビニの期限切れ
    ra --> succ : コンビニの入金の速報<br/>銀行振込の充当で残りが 0
    attempt --> rpm : 3DS 失敗、不正検知の段 2 が拒否<br/>送れるコネクタがない
    attempt --> proc : オーソリを送り始める
    proc --> rcap : 承認（manual）<br/>キャプチャを拒否された（manual）
    proc --> succ : 承認（automatic・automatic_async）<br/>キャプチャの受理
    proc --> rpm : 拒否、段 3 が拒否<br/>未処理と判明し、取り消しが確定<br/>次の試行を送らずに終えた<br/>キャプチャを拒否された（automatic）
    proc --> ra : 発行会社が 3DS を求めた
    rcap --> proc
    rcap --> canc : オーソリの期限切れ
    rpm --> canc : cancel
    rc --> canc : cancel
    ra --> canc : cancel（コンビニで支払い中でない）
    rcap --> canc : cancel
    succ --> [*]
    canc --> [*]
```

### 3.1 遷移表

「仕訳」の列は 9 節の仕訳の種類を指す。

| 現在の状態 | きっかけ | 条件 | 次の状態 | 仕訳 |
| --- | --- | --- | --- | --- |
| （なし） | 作成 | `payment_method` なし | `requires_payment_method` | なし |
| （なし） | 作成 | `payment_method` あり、`confirm` なし | `requires_confirmation` | なし |
| `requires_payment_method` | 更新 | `payment_method` を付ける（3.3 節） | `requires_confirmation` | なし |
| `requires_action` | 更新 | 金額か決済手段を変える（3.3 節）。進行中の試行（3DS・支払い番号）を無効にする | 決済手段があれば `requires_confirmation`、なければ `requires_payment_method` | なし |
| （なし）・`requires_payment_method`・`requires_confirmation` | confirm | 決済手段と金額の検証に通る | 試行（Charge）を作り、4 節の流れへ | なし |
| 試行中・`processing`（次の試行を送る前） | 不正検知の段 2（3DS の後・オーソリ前）が拒否 | コネクタへ送らない | `requires_payment_method`（`last_payment_error.decline_code = fraudulent` だが、顧客には `generic_decline` を表示する） | なし |
| 試行中 | 3DS が必要（チャレンジ） | カード | `requires_action`（`next_action.type = use_<brand>_sdk` か `redirect_to_url`） | なし |
| 試行中 | コンビニ・銀行振込の確定 | 支払い番号・振込先の発行に成功 | `requires_action`（`konbini_display_details` / `display_bank_transfer_instructions`） | なし |
| `requires_action`（3DS） | 3DS 成功・frictionless | | オーソリへ進む（試行中） | なし |
| 試行中・`requires_action`（3DS）・`processing`（次の試行を送る前） | 3DS 失敗・放棄 | チャレンジなしの失敗を含む | `requires_payment_method` | なし |
| 試行中 | カードのオーソリを送り始める | 試行が `pending_send` のまま | `processing`（試行を `sent` にするのと同じトランザクション。コミットしてから送る） | なし |
| 試行中・`processing` | 送れるコネクタがない | 試行がどれも `failed_before_send`（8.2 節） | `requires_payment_method`（`processing_error`） | なし |
| `processing`（次の試行を送る前） | 送る前にプロセスが止まった | 7.6 節が見つけ、その試行を `failed_before_send` にする | `requires_payment_method`（`processing_error`） | なし |
| `processing` | オーソリ承認 | `capture_method = manual` | `requires_capture` | なし |
| `processing` | オーソリ承認 | `capture_method = automatic` | キャプチャを続けて行い `succeeded` | キャプチャ |
| `processing` | オーソリ承認 | `capture_method = automatic_async` | `succeeded`（キャプチャは非同期。5.1 節） | キャプチャの完了時に書く |
| `processing` | オーソリ承認後、不正検知の段 3 が拒否 | オーソリを取り消す（void）。`void_requested_at` を書き、受理を待たずに戻す | `requires_payment_method`（段 2 の拒否と同じ） | なし |
| `processing` | オーソリ拒否 | | `requires_payment_method`（`last_payment_error` に拒否コード） | なし |
| `processing` | オーソリ拒否が `authentication_required` | 顧客がその場にいる取引（6.1 節） | 新しい試行を作り、3DS を始める。チャレンジが必要なら `requires_action`、不要なら `processing` のまま送る | なし |
| `processing` | コネクタの結果不明 | タイムアウト、送信後の 5xx、応答を待つプロセスの停止（7.6 節） | `processing` のまま（試行を `unknown` にする） | なし |
| 試行中・`requires_action`（3DS） | 計画外のリージョンの切り替え | カードの試行を送ったかが分からない（7.6 節） | `processing`（試行を `unknown` にする） | なし |
| `processing` | 照会で承認と判明 | 不正検知の段 3 も通す（7.4 節） | 承認と同じ遷移 | 同上 |
| `processing` | 照会で未処理と判明し、取り消しが確定 | | `requires_payment_method`（`processing_error`） | なし |
| `requires_action`（コンビニ） | 入金の速報 | | `succeeded` | 非同期の入金 |
| `requires_action`（コンビニ） | 期限切れ（期限＋猶予） | | `requires_payment_method` | なし |
| `requires_action`（銀行振込） | 入金を充当し、残りが 0 | | `succeeded` | 現金残高の充当 |
| `requires_action`（銀行振込） | 入金を充当し、残りが正 | | `requires_action` のまま（`amount_remaining` を減らす） | 現金残高の充当（一部） |
| `requires_capture` | capture | `amount_to_capture` ≦ `amount_capturable`、期限内 | `processing`（`capture_requested_at`・`amount_to_capture` を書くのと同じトランザクション。コミットしてから送る） | なし |
| `processing`（キャプチャを送った） | アクワイアラが受理 | | `succeeded`（残りは解放） | キャプチャ |
| `processing`（キャプチャを送った） | 拒否されたと確認した（7.5 節） | `capture_method = manual` | `requires_capture`（加盟店はやり直せる） | なし |
| `processing`（キャプチャを送った） | 拒否されたと確認した（7.5 節） | `capture_method = automatic`。オーソリを取り消す（void） | `requires_payment_method`（`processing_error`） | なし |
| `processing`（キャプチャを送った） | 結果不明 | 同じ参照番号・同じ額で再送する（7.5 節） | `processing` のまま | なし |
| `requires_capture` | オーソリの期限切れ | `capture_before` を過ぎた | `canceled`（残りを解放） | なし |
| `succeeded`・`canceled` のほか（カード） | 計画外のリージョンの切り替え後の照合（7.7 節） | 最後の取引がキャプチャ済み | `succeeded` | キャプチャ |
| 同上（`requires_capture` を除く） | 同上 | 最後の取引が拒否か取り消し済み | `requires_payment_method` | なし |
| `requires_capture` | 同上 | 最後の取引が取り消し済み | `canceled` | なし |
| `succeeded`・`canceled`・`requires_capture` のほか（カード） | 同上 | キャプチャを求められ、行にないオーソリが見つかった | `requires_capture`（続けてキャプチャの遷移へ） | なし |
| `requires_payment_method`・`requires_confirmation`・`requires_action`・`requires_capture` | cancel | コンビニで支払い中でない | `canceled` | なし（`requires_capture` はコネクタに取り消しを送る） |
| `succeeded`・`canceled` | 何でも | | 変わらない（終端） | — |

- 「`processing`（次の試行を送る前）」は、前の試行が終わり、次の試行がまだ `pending_send` の間を指す。発行会社に求められた 3DS（6.1 節）と、別のコネクタへの振り分け（8.2 節）で通る。
- 「`processing`（キャプチャを送った）」は、試行が `authorized` で、`capture_requested_at` がある間を指す。
- **`processing` のカードの PaymentIntent は取り消せない。** 送っている間に取り消しを受け付けると、後から承認が届いたとき、加盟店には取り消し済みと伝えたのに、顧客のカードの枠は押さえたままになる。待つのは、ふつうはコネクタの応答までの数秒である。本家も、`processing` の取り消しは一部の口座振替に限る（[Cancel a PaymentIntent](https://docs.stripe.com/api/payment_intents/cancel)）。
- **キャプチャを送っている間も、取り消しと期限切れを受け付けない。** 受け付けると、キャプチャが先に通ったとき、顧客は請求されるのに、加盟店には取り消し済みと伝わる。だから、手動のキャプチャも、送る前に `processing` にする。
- **送る前なら、取り消しも更新（3.3 節）も受け付ける。** まだ送っていない試行（`pending_send`）は `failed_before_send` にする。送る側は、送る直前に PaymentIntent の行を取り直し、試行が `pending_send` のままかを確認する（4 節の手順 7）。だから、取り消した支払いや、変える前の金額を送らない。
- 取り消しの理由は本家と同じ値を持つ。加盟店が指定できるのは `duplicate`・`fraudulent`・`requested_by_customer`・`abandoned`、システムが付けるのは `automatic`・`expired` など（[PaymentIntent object](https://docs.stripe.com/api/payment_intents/object)）。本家がシステムで付ける値は `failed_invoice`・`void_invoice`・`automatic`・`expired` と列挙されているが、どのイベントでどの値になるかは文書にない（2026-09-27 に確認）。オーソリの期限切れで付く値が `automatic` であることは**未検証**。本家のテスト環境でオーソリを失効させて確認する。
- `confirmation_method = manual`（`next_action` の後にサーバーで再び確定させる方式）は、S2 で足す。MVP は `automatic` だけ。

### 3.2 不変条件

`quality.md` の性質に載せる候補。

- 1 つの PaymentIntent で、`authorized`・`captured`（返金した後も含む）の Charge は高々 1 つ。取り消しを始めたもの（`void_requested_at` がある）は数えない。不正検知の段 3 で拒否した試行の取り消しを待つ間に、顧客が別のカードで支払えるようにするためである。
- 1 つの Charge で、キャプチャと取り消しを同時に進めない（`capture_requested_at` と `void_requested_at` は、どちらか一方だけ）。
- 1 つの PaymentIntent で、送信中（`pending_send`・`sent`・`unknown`）の Charge は高々 1 つ。
- カードの試行が `sent`・`unknown` のあいだ、PaymentIntent は `processing` にある。
- `processing` のカードの PaymentIntent には、終わっていない試行（送信中か、キャプチャの途中の `authorized`）がちょうど 1 つある。どの試行も終わったのに `processing` のまま、という行を残さない。
- `amount_received` ≦ `amount`。返金の合計 ≦ キャプチャ済みの額。
- `succeeded`・`canceled` から他の状態へ移らない。
- `succeeded` のカードの PaymentIntent には、キャプチャの仕訳がちょうど 1 つある（`automatic_async` は、キャプチャの完了後）。

### 3.3 更新できる項目

- `amount`・`currency`・`payment_method`・`capture_method` を変えられるのは、`requires_payment_method`・`requires_confirmation`・`requires_action` のときだけ。
- `requires_action` で金額や決済手段を変えると、進行中の試行（3DS・コンビニの支払い番号）を無効にし、`requires_payment_method` か `requires_confirmation` に戻す。コンビニでは、発行済みの支払い番号を取り消す（本家も更新で暗黙に取り消す。[コンビニ決済](https://docs.stripe.com/payments/konbini/accept-a-payment?payment-ui=direct-api)）。
- `metadata`・`description` はいつでも変えられる。

## 4. 確定（confirm）の流れ

`POST /v1/payment_intents/{id}/confirm`、または作成時の `confirm=true`。公開キーと `client_secret` によるブラウザからの確定も受ける（Elements・Checkout）。

1. **冪等と排他**：`Idempotency-Key` を確認する（[ADR-0004](../decisions/0004-idempotency.md)）。PaymentIntent の行を `SELECT ... FOR UPDATE` で取り、状態が confirm を受け付けるかを表で確認する。受け付けなければ 400（`payment_intent_unexpected_state`）。
2. **検証**：金額と通貨（12 節）、決済手段の種類が `payment_method_types` に含まれるか、PaymentMethod が同じ加盟店・同じ Customer のものか。
3. **不正検知（段 1）**：[fraud.md](fraud.md) の段 1 で、3DS を要求するかを決める。拒否の判定は、3DS の結果を使えるように手順 6 の後（段 2）と、手順 8 の前（段 3）で行う（fraud.md の 2 節）。
4. **試行を作る**：Charge を `pending_send` で INSERT し、コネクタの参照番号を割り当てる。ここでコミットする（送信前に記録を残す。7 節）。PaymentIntent の状態は、まだ変えない。
5. **振り分け**：どのコネクタに送るかを決める（8 節）。
6. **3D セキュア**（カード）：6 節。チャレンジが必要なら `requires_action` を返して終わる。認証の完了後、不正検知の段 2（拒否の判定。3DS の結果も使う）を行い、`block` なら Charge を失敗にしてコネクタへ送らずに返す（`outcome.type = blocked`）。それ以外はオーソリへ進む。
7. **オーソリ**：PaymentIntent の行を `FOR UPDATE` で取り直し、試行が `pending_send` のままかを確認する。取り消しや更新で変わっていれば、送らずに 400（`payment_intent_unexpected_state`）を返す。変わっていなければ、試行を `sent`、PaymentIntent を `processing` にして、1 つのトランザクションでコミットする。それから Connector Gateway（CDE）へ、PaymentMethod のトークンと参照番号で要求する。応答を待つ間、ロックは持たない（[rate-limiting.md](rate-limiting.md) の 3.3 節）。
8. **結果の反映**：承認なら、まず不正検知の段 3（発行会社の CVC・住所の照合結果を使うルール）を行い、`block` ならオーソリを取り消す（void）。結果に応じて 3.1 節の表で遷移し、仕訳を書き、outbox に Event を積む（[events-and-webhooks.md](events-and-webhooks.md)）。すべて 1 トランザクション。

次の図は、カードの確定の流れを手順の番号で示す。3D セキュアのチャレンジの後の流れは 6.2 節の図にある。

```mermaid
sequenceDiagram
    participant M as 加盟店・ブラウザ
    participant API as API
    participant F as Fraud
    participant CDE as Connector Gateway（CDE）
    participant C as コネクタ

    M->>API: confirm（Idempotency-Key）
    Note over API: 1. 冪等の確認、PaymentIntent を FOR UPDATE<br/>受け付けない状態なら 400
    Note over API: 2. 金額・通貨・決済手段の検証
    API->>F: 3. 段 1 のルールの評価
    F-->>API: 3DS の要否
    Note over API: 4. Charge を pending_send で INSERT し、コミット<br/>5. 振り分け（コネクタを決める）
    opt 6. 3D セキュア（6 節）
        API->>CDE: 認証の開始
        CDE->>C: 認証の開始（3DS Server）
        C-->>CDE: frictionless かチャレンジか
        CDE-->>API: 結果
        Note over API: チャレンジが必要なら requires_action を返して終わる
    end
    API->>F: 段 2：拒否の判定（3DS の結果も使う）
    F-->>API: allow・block・review
    Note over API: block なら Charge を失敗にし、コネクタへ送らずに返す
    Note over API: 7. PaymentIntent を取り直す。試行が pending_send のままなら、<br/>試行を sent、PaymentIntent を processing にしてコミット
    API->>CDE: オーソリ（トークン・参照番号）
    CDE->>C: オーソリ
    alt connector.authorize_timeout（既定 20 秒）以内に応答
        C-->>CDE: 承認・拒否
        CDE-->>API: 結果（カード番号を含めない）
        Note over API: 8. 段 3 の判定（block ならオーソリを取り消す）<br/>遷移・仕訳・outbox の Event を 1 トランザクションで書く
        API-->>M: 結果の PaymentIntent
    else 上限を超えた
        API-->>M: processing（結果は Webhook で通知する。7 節）
    end
```

- API の応答は、手順 8 の結果の PaymentIntent。コネクタの応答を待つ上限は `connector.authorize_timeout`（既定 20 秒。[capacity.md](capacity.md) のパラメーター）。超えたら `processing` を返し、結果は Webhook で通知する。
- 非同期の決済手段（コンビニ・銀行振込）は、手順 6・7 の代わりに支払い番号・振込先を発行し、`requires_action` を返す（[payment-methods.md](payment-methods.md)）。

## 5. キャプチャ

### 5.1 方式

| `capture_method` | 振る舞い | 本家 |
| --- | --- | --- |
| `automatic` | オーソリの承認に続けて同じリクエストの中でキャプチャし、`succeeded` を返す | [PaymentIntent object](https://docs.stripe.com/api/payment_intents/object) |
| `automatic_async` | オーソリの承認で `succeeded` を返し、キャプチャは後ろで行う。応答の時点では `balance_transaction` が `null` でよい | 最新のバージョンの既定（[非同期キャプチャー](https://docs.stripe.com/payments/payment-intents/asynchronous-capture)） |
| `manual` | オーソリだけ行い `requires_capture` で止める。加盟店が後で capture する | [支払い方法を保留する](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method) |

- 既定値は API のバージョンで決める（[api.md](api.md)）。最初のバージョンでは、本家の最新と同じ `automatic_async` にする。
- コネクタが「オーソリとキャプチャを 1 回で行う」リクエスト（即時売上）を持つなら、`automatic` はそれを使う。持たなければ、オーソリの直後にキャプチャを送る。どちらかはコネクタの対応機能で決まる（[payment-methods.md](payment-methods.md)）。
- `automatic_async` のキャプチャは、キュー（SQS）のワーカーが内部の冪等キー `capture:{charge_id}` で送る。失敗したら再試行し、キューの再試行上限を超えても、`sweeper` が DB の状態から積み直す（7.6 節）。オーソリの期限の 24 時間前になっても成功しなければ SEV2 とする。`succeeded` を返した後なので、失敗を加盟店に返す方法がない。
- コンビニ・銀行振込は手動キャプチャに対応しない（本家と同じ）。

### 5.2 オーソリの有効期限

- Charge に `capture_before` を持つ。値は「カードブランド × 取引の種類（CIT・MIT）× 通貨」の表と、コネクタの対応機能の小さい方で決める。
- 表の初期値は本家に合わせる（[支払い方法を保留する](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method)、2026-09-26 に確認）。

| ブランド | CIT | MIT |
| --- | --- | --- |
| Visa | 7 日 | 5 日（正確には 4 日 18 時間） |
| Mastercard・American Express・Discover | 7 日 | 7 日 |
| 日本の加盟店の JPY 取引（Visa・Mastercard・JCB・Diners Club・Discover） | 最長 30 日 | 最長 30 日 |

- 日本の 30 日は本家の文書と一致する（[支払い方法を保留する](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method)、2026-09-27 に確認）。ただし、接続するアクワイアラがそれを許すかに依存する（未検証。最初のコネクタとの契約で確認する）。許さなければ、コネクタの対応機能の値を使う。
- `capture_before` を過ぎた `requires_capture` は、定期ジョブが `canceled` にし、コネクタに取り消しを送る。本家もオーソリの失効で `canceled` にする。キャプチャを送っている間（`processing`）は取り消さない。拒否されて `requires_capture` に戻ったら、次の回で `canceled` にする。
- 本家の `automatic_delayed`（期限前の自動キャプチャ、プレビュー）は作らない。

### 5.3 一部のキャプチャ

- `amount_to_capture` で、オーソリ額より少なくキャプチャできる。残りは解放する（コネクタに一部取り消しを送るか、キャプチャの額で自然に解放されるかは、コネクタの対応機能による）。
- キャプチャは 1 回だけ。一部をキャプチャした後、残りを再びキャプチャすることはできない（本家と同じ）。複数回のキャプチャ（multicapture）とオーソリ額を超えるキャプチャ（overcapture）は作らない。
- capture のリクエストも冪等にする。`requires_capture` 以外の PaymentIntent への capture は 400。
- **送る前に、求められた額を `charges.amount_to_capture` に書き、PaymentIntent を `processing` にする**（`capture_requested_at` と同じトランザクション。コミットしてから送る）。再送と結果の反映は、この額で行う。残しておかないと、途中で止まった一部のキャプチャを、全額で再送してしまう。送っている間に来た別の capture と cancel は、`requires_capture` ではないので 400 になる。本家も、キャプチャの後は、決済手段によって `processing` か `succeeded` になるとしている（[ライフサイクル](https://docs.stripe.com/payments/paymentintents/lifecycle)、2026-12-23 に確認）。
- 拒否されたと確認したら（7.5 節）、方式で分ける。やり直すキャプチャは、参照番号を変える（7.2 節）。
  - `manual`：2 つの列を空に戻し、`requires_capture` に戻す。加盟店は、新しい冪等キーでやり直せる。
  - `automatic`：2 つの列を空に戻してオーソリを取り消し、`requires_payment_method`（`processing_error`）に戻す。
  - `automatic_async`：もう `succeeded` を返している。2 つの列を残し、再送を続ける（5.1 節）。

## 6. 3D セキュア

方式は [ADR-0012](../decisions/0012-3ds-via-connector.md)。EMV 3-D セキュア（3DS2）の 3DS Server は、コネクタ（決済代行）が提供するものを使い、自前で EMVCo の認定を取らない。

### 6.1 いつ要求するか

| 条件 | 3DS |
| --- | --- |
| 日本で発行されたカードの、顧客がその場にいる取引（CIT） | 要求する。日本のクレジットカード・セキュリティガイドラインが EC 加盟店に EMV 3-D セキュアの導入を求めているため。本家も、同ガイドラインが求める場合に自動で 3DS を起動する（[3D セキュアを使用して認証する](https://docs.stripe.com/payments/3d-secure/authentication-flow)） |
| 加盟店が `payment_method_options.card.request_three_d_secure = any / challenge` を指定 | 要求する（`challenge` はチャレンジを希望として伝える。最終的な流れはカード発行会社が決める） |
| 不正検知のルールがリクエスト | 要求する（[fraud.md](fraud.md)） |
| カード発行会社が再試行可能な拒否（`authentication_required`）を返した | 要求する。拒否された試行は `declined` で終え、同じリクエストの中で新しい試行（Charge）を作って、3DS の後にオーソリする。同じ試行で再送すると、参照番号も同じになり、接続先が重複として拒否するためである（7.2 節） |
| 加盟店起点の取引（MIT、`off_session = true`）で、事前に SetupIntent か `setup_future_usage` で認証済み | 要求しない。免除としてオーソリする |
| MIT で、発行会社が認証を要求した | `requires_payment_method`（`authentication_required`）で返す。加盟店は顧客を呼び戻して on-session で確定し直す |

- 現行のガイドラインは [クレジットカード・セキュリティガイドライン【6.1 版】](https://www.j-credit.or.jp/security/pdf/Creditcardsecurityguidelines_6.1_published.pdf)（2026 年 3 月。[資料の一覧](https://www.j-credit.or.jp/security/document/index.html)にこれより新しいバージョンはない。2026-09-27 に確認）。3DS は「5-2-2-2 不正利用対策 ① EC 加盟店の指針対策」にあり、EC 加盟店は EMV 3-D セキュアを導入し、原則として決済の都度に認証する。ただし、他の対策に応じて、カード番号の登録時だけの認証や、加盟店のリスクの判断による認証も認められ、導入しなくてよい取引は附属文書 14 で定める。「2025 年 3 月末までに原則すべての EC 加盟店に導入」という期限は 5.0 版の記述で、6.1 版では常設の指針対策である。本システムへの法的な当てはめは法務の確認（[intent.md](../intent.md)）。
- 加盟店が API で 3DS を無効にすることはできない（本家と同じ）。

### 6.2 流れ

1. Connector Gateway が、コネクタの 3DS Server に認証の開始を要求する（カード番号を使うので CDE の中で行う）。
2. 応答が frictionless（チャレンジ不要）なら、そのままオーソリへ進む。
3. チャレンジが必要なら、`requires_action` にし、`next_action` を返す。
   - `use_<brand>_sdk`（本家の `use_stripe_sdk` に当たる。名前はリポジトリ共通の ADR-0006 に従う）：Elements・Checkout が iframe（モーダル）でチャレンジを表示する。ブラウザの情報の収集（3DS Method）も Elements が行う。
   - `redirect_to_url`：加盟店が `return_url` を渡したとき。顧客をカード発行会社の画面へ移し、`return_url` に `payment_intent` と `payment_intent_client_secret` を付けて戻す。
4. 認証結果は、コネクタからの通知（[ADR-0014](../decisions/0014-connector-inbox.md)）か、ブラウザの戻りを合図にした照会で受け取る。どちらが先でも、同じ試行に 1 回だけ反映する。
5. 結果が認証成功（または `attempt_acknowledged` のように、ネットワークの規則上オーソリを続けてよい結果）ならオーソリへ進む。失敗なら `requires_payment_method` にする。
6. Charge の `payment_method_details.card.three_d_secure` に、結果・認証の流れ（frictionless / challenge）・ECI・バージョンを記録する。Dispute の証拠に自動で使う（[disputes.md](disputes.md)）。

次の図は、チャレンジが必要な場合の流れである。認証結果は、コネクタの通知とブラウザの戻りの 2 つの経路で届き、先に届いた方で 1 回だけ反映する。

```mermaid
sequenceDiagram
    participant B as ブラウザ（Elements・Checkout）
    participant API as API
    participant CDE as Connector Gateway（CDE）
    participant C as コネクタ（3DS Server）

    API->>CDE: 認証の開始
    CDE->>C: 認証の開始（カード番号を使う）
    C-->>CDE: チャレンジが必要
    CDE-->>API: チャレンジが必要
    API-->>B: requires_action（next_action）
    Note over B: チャレンジを iframe で表示するか、<br/>カード発行会社の画面へ移す（redirect_to_url）
    par 経路 1：コネクタの通知
        C->>API: 認証結果の通知（受信箱に記録し、ワーカーが反映。ADR-0014）
    and 経路 2：ブラウザの戻り
        B->>API: 戻り（return_url か Elements）
        API->>CDE: 認証結果の照会
        CDE->>C: 照会
        C-->>CDE: 認証結果
        CDE-->>API: 認証結果
    end
    Note over API: どちらが先でも、同じ試行に 1 回だけ反映する
    alt 認証成功・attempt_acknowledged
        Note over API: オーソリへ進む（4 節の手順 7）
    else 失敗
        Note over API: requires_payment_method
    end
    Note over API: Charge に three_d_secure の結果・流れ・ECI・バージョンを記録
```

- チャレンジの放棄：`requires_action` のまま一定時間（`three_ds.abandon_after`、既定 1 時間）たったら、試行を `failed_before_send` にし、`requires_payment_method` に戻す。PaymentIntent 自体は取り消さない。対象は、まだ送っていない試行だけである。3DS の後に送った試行は、PaymentIntent が `processing` なので入らない。結果は 7 節の照会で確認する。
- 3DS の成功はライアビリティシフトを保証しない（本家も明言している）。画面・文書で「保証」と書かない。

## 7. 結果不明（unknown outcome）の回復

最大の難所（[architecture/README.md](README.md) の 6 節）。方式は [ADR-0011](../decisions/0011-connector-abstraction-and-unknown-outcome.md)。

### 7.1 何が起きるか

オーソリのリクエストを送った後に、タイムアウト・接続の切断・コネクタの 5xx が起きると、アクワイアラ側でオーソリが通ったかが分からない。ここで「失敗」と返して顧客が別のカードで払い直すと、先のオーソリが実は通っていた場合に二重に請求する。「成功」と見なせば、お金を受け取っていない注文を発送させる。

### 7.2 試行（Charge）の内部状態

| 内部状態 | 意味 |
| --- | --- |
| `pending_send` | 参照番号を割り当て、DB に記録した。まだ送っていない（3DS の結果待ちと、コンビニ・銀行振込の支払い待ちを含む） |
| `sent` | 送信を始めた（応答待ち）。この状態をコミットしてから送る |
| `authorized` / `declined` | 結果が確定した |
| `failed_before_send` | オーソリのリクエストがコネクタに届いていないことが確実（下の箇条書き） |
| `unknown` | 送った可能性があり、結果が分からない |
| `reversed` | 取り消しを送り、アクワイアラが受理した。結果不明の後の取り消し（7.4 節）と、オーソリの取り消し（void）の両方 |
| `captured` / `partially_refunded` / `refunded` | キャプチャ後。返金の合計（`failed`・`canceled` を除く。10.1 節）がキャプチャ額より少なければ `partially_refunded`、等しければ `refunded` |

次の図は、7.3 節の判定規則と 7.4 節の回復ジョブで、試行の内部状態がどう移るかを示す。

```mermaid
stateDiagram-v2
    state "pending_send" as ps
    state "sent" as sent
    state "failed_before_send" as fbs
    state "authorized" as auth
    state "declined" as dec
    state "unknown" as unk
    state "reversed" as rev
    state "captured" as cap
    state "partially_refunded" as pref
    state "refunded" as ref

    [*] --> ps : 参照番号を割り当てて INSERT
    ps --> fbs : サーキットブレーカーが開いている<br/>3DS の失敗、段 2 の拒否、取り消し、更新<br/>送る前のプロセスの停止
    ps --> sent : 送信を始めた
    sent --> fbs : DNS・TCP・TLS の確立前に失敗
    sent --> auth : 応答があり、承認
    sent --> dec : 応答があり、拒否
    sent --> unk : 送信後のタイムアウト・切断・5xx・解釈の失敗<br/>応答を待つプロセスの停止
    unk --> auth : 照会で承認が見つかった
    unk --> dec : 照会で拒否が見つかった
    unk --> rev : 見つからず、取り消しが受理された<br/>照会で、取り消し済みと分かった
    auth --> rev : オーソリの取り消し（void）が受理された
    auth --> cap : キャプチャ
    cap --> pref : 返金の合計がキャプチャ額より少ない
    cap --> ref : 返金の合計がキャプチャ額と等しい
    pref --> pref : 返金の合計がまだキャプチャ額より少ない
    pref --> ref : 返金の合計がキャプチャ額と等しくなった
    ref --> pref : 返金が失敗・取り消しで終わり、合計が減った
    pref --> cap : 同上で、合計が 0 になった
```

- 図はカードの試行である。コンビニ・銀行振込の試行は、支払い待ちの間は `pending_send` のままで、入金を反映したときに `captured` になる。`sent`・`unknown` にはならない。
- `failed_before_send` に入る元は 2 つある。
  - `pending_send` から：送信を始めないと決まったとき。サーキットブレーカーが開いている、3DS の失敗・放棄、不正検知の段 2 の拒否、取り消しと更新（3.1 節）、送る前のプロセスの停止（7.6 節）。
  - `sent` から：DNS・TCP・TLS の接続の確立前に失敗したとき（リクエストのバイトがコネクタに届いていない）。接続の確立後の失敗は `unknown` にする（7.3 節）。
- 返金の合計は、返金を作るたびと、返金が `failed`・`canceled` で終わるたびに、10.1 節の検査と同じ数え方（`failed`・`canceled` を除く）で数え直す。返金が失敗・取り消しで終わって合計が減ったら、状態を戻す（`refunded` → `partially_refunded`、合計が 0 なら `captured`）（2026-10-25 に決めた）。キャプチャ額より少なければ `partially_refunded`、等しければ `refunded` にする。合計はキャプチャ額を超えない（10.1 節）。
- `sent`・`unknown` のあいだ、PaymentIntent は `processing` にある。照会も取り消しもできないときは `unknown` のまま待つ（7.4 節）。
- 参照番号は試行ごとに 1 つで、コネクタごとに一意。PaymentIntent の ID と試行の番号（`charges.attempt_no`）を入れる。決め方の正本は [ADR-0030](../decisions/0030-payments-disaster-recovery.md)。再送・照会・取り消しは、すべて同じ参照番号で行う（[ADR-0004](../decisions/0004-idempotency.md) のコネクタの層）。オーソリをもう一度求めるときは、新しい試行を作り、番号も変える。キャプチャも同じ番号で送る。拒否されてからやり直すときだけ、後ろにやり直しの回数（`charges.capture_no`）を付ける。同じ番号のままだと、前の拒否か「重複」が返り、やり直せない。通知と精算の明細は、コネクタがこの回数を除いて渡す。返金の参照番号は、返金の ID から決め、返金の行を作るときに書く。再送しても変わらない。
- `connector_requests` に、リクエストの種類・参照番号・送信の時刻・応答（生のコードを含む）を追記する。カード番号は含めない（CDE の中で組み立て、本体には結果だけを返す）。

### 7.3 判定の規則

| 起きたこと | 判定 | 次の手 |
| --- | --- | --- |
| サーキットブレーカーが開いている（`pending_send` から。送信を始めない） | `failed_before_send` | 別のコネクタへ振り分けてよい（8 節） |
| DNS・TCP・TLS の接続の確立前に失敗（`sent` から） | `failed_before_send` | 別のコネクタへ振り分けてよい（8 節） |
| 応答があり、承認 | `authorized` | 3.1 節の遷移 |
| 応答があり、拒否（カード発行会社・アクワイアラの明確な拒否） | `declined` | `requires_payment_method`（`authentication_required` は 6.1 節） |
| 応答があり、「重複」（同じ参照番号のリクエストをもう受け取っている） | `unknown` | 拒否とはみなさず、照会する。リージョンの切り替え後の再送で起こる（[infrastructure.md](infrastructure.md) の 5.4 節） |
| 送信後のタイムアウト、切断、5xx、応答の解釈に失敗 | `unknown` | PaymentIntent は `processing` のまま、回復ジョブに渡す |
| 応答を待つプロセスが止まった（`sent` のまま動かない） | `unknown` | 同上（7.6 節が見つける） |
| 送る前にプロセスが止まった（`pending_send` のまま動かない） | `failed_before_send` | 7.6 節 |

### 7.4 回復ジョブ

1. **照会**：参照番号でコネクタに取引の状態を問い合わせる。間隔は 5 秒・30 秒・2 分・10 分・1 時間（`unknown_outcome.inquiry_schedule`）。
2. **見つかった**：その結果（承認・拒否）を反映する。承認なら、不正検知の段 3 を通してから（[fraud.md](fraud.md) の 2 節）、`capture_method` に従って通常どおり進む。取り消し済みなら、こちらの送った取り消し（次の 3）が受理され、応答だけが失われている。`reversed` にし、PaymentIntent を `requires_payment_method`（`processing_error`）に戻す。
3. **見つからない**：コネクタの「処理済みなら必ず照会で見える」時間（対応機能の `inquiry_consistency_window`）を過ぎてから、同じ参照番号で取り消し（リバーサル）を送る。取り消しが受理されたら `reversed` にし、PaymentIntent を `requires_payment_method`（`decline_code = processing_error`）に戻す。取り消しにも「該当する取引がない」と返ったら、受理と同じに扱う。整合性の時間を過ぎているので、オーソリは処理されていない。そうしないと、`processing` のまま残る。後から処理されることがないかは、接続先の仕様で確認する（15 節）。
4. **照会も取り消しもできない**（コネクタの障害）：`processing` のまま待つ。顧客にも加盟店にも失敗と言わない。24 時間を超えたら SEV2 とし、runbook の `unknown-outcome-backlog.md`（E3 で作る。[runbooks/README.md](../runbooks/README.md)）の手順で、コネクタの窓口に参照番号で確認する。
5. **最後の防御**：コネクタの精算ファイルとの照合（[payouts-and-reconciliation.md](payouts-and-reconciliation.md)）で、こちらに成功の記録がない売上が見つかったら、ブレイクとして人が調べ、SEV2 とする（同じ文書の 5.3 節・5.4 節）。自動では取り消しも返金もしない。こちらが取り込み損ねただけの、正しい売上かもしれないからである。

次の図は、結果不明になってから、照会を繰り返し、取り消し（リバーサル）か SEV2 に至るまでを時刻の順に示す。

```mermaid
sequenceDiagram
    participant J as 回復ジョブ
    participant C as コネクタ
    participant O as 運用

    Note over J: Charge が unknown、PaymentIntent が processing
    loop 間隔 5 秒・30 秒・2 分・10 分・1 時間（unknown_outcome.inquiry_schedule）
        J->>C: 照会（同じ参照番号）
        C-->>J: 見つかった・見つからない
    end
    alt 見つかった
        Note over J: 承認・拒否を反映する。承認なら capture_method に従って進む。<br/>取り消し済みなら、下の「受理」と同じ
    else 見つからず、inquiry_consistency_window を過ぎた
        J->>C: 取り消し（リバーサル。同じ参照番号）
        C-->>J: 受理（「該当する取引がない」も同じに扱う）
        Note over J: Charge を reversed、PaymentIntent を<br/>requires_payment_method（processing_error）にする
    else 照会も取り消しもできない（コネクタの障害）
        Note over J: processing のまま待つ
        J->>O: 24 時間を超えたら SEV2（unknown-outcome-backlog.md）
    end
```

- `processing` の PaymentIntent への confirm・cancel は 400 で拒否する。加盟店は Webhook（`payment_intent.succeeded` / `payment_intent.payment_failed`。手動のキャプチャを送った後は `payment_intent.amount_capturable_updated` も）を待つ。
- ブラウザの Checkout・Elements は、`processing` のあいだ「処理中」を表示し、ポーリングする。
- 回復ジョブは、照会結果の反映も冪等にする（同じ結果が 2 回来ても 1 回だけ遷移する）。

### 7.5 キャプチャ・取り消し・返金の結果不明

オーソリ以外のリクエストも同じ規則で扱うが、お金の向きが違うので扱いを変える。

| リクエスト | 結果不明のときの扱い |
| --- | --- |
| キャプチャ | 同じ参照番号・同じ額（5.3 節）で再送する。**拒否する応答（「重複」を含む）だけでは、拒否されたと決めない。** 前に送ったものが通っていて、後のものだけが拒否されることがある。参照番号で照会し（再送した後は、整合性の時間を過ぎてから）、キャプチャ済みなら受理と同じに扱い、されていなければ拒否されたとする。受理と決まるまで仕訳を書かない。`automatic` と `manual` では、その間 PaymentIntent は `processing` のままで、同期の応答でも `processing` を返す |
| オーソリの取り消し | 再送してよい（取り消しは何度送っても結果が同じ）。「取り消し済み」「該当する取引がない」と返ったら、受理と同じに扱い、試行を `reversed` にする。PaymentIntent の状態は変えない。段 3 で拒否した後に、次の試行が進んでいることがあるからである |
| 返金 | 返金は `pending` のまま照会で確定させる。二重返金を防ぐため、確定前に別の参照番号で再送しない。届いたかが分からないあいだは、Dispute が来ても `failed` にしない。照会の整合性の時間を過ぎても見つからなければ、届いていない。進行中の Dispute があれば、再送せずに `failed`（`charge_for_pending_refund_disputed`）にし、仕訳を戻す。なければ、同じ参照番号で再送する（[disputes.md](disputes.md) の 5.3 節） |

照会のメッセージは、オーソリと返金で同じ形にし、対象の種類と ID を持たせる（`unknown_outcome.inquire`。[data-model/stores.md](data-model/stores.md) の 3.1 節）。キャプチャの照会には `capture_no` も入れ、現在の値と違えば捨てる。前のキャプチャへの答えで、やり直したキャプチャを拒否されたことにしないためである。

### 7.6 途中で止まった処理を拾う

プロセスが止まるか、キューの再試行上限（5 回）を超えると、誰も先へ進めない行が残る。`sweeper` が 1 分ごとに次の行を探し、`(account_id, id)` を SQS に積む。受け取ったワーカーは行を取り直し、まだ同じ状態のときだけ進める。リージョンの切り替えより前の行なら、進める前に照合する（7.7 節）。動かない時間は `updated_at` から数え、送って失敗したときも進める。接続先が止まっている間に、同じ行を積み続けないためである。

| 残っている行 | 動かない時間 | すること |
| --- | --- | --- |
| 試行が `sent` | 60 秒（`unknown_outcome.orphan_after`。リクエストの上限の 45 秒より長くする） | 応答を待つプロセスが止まり、CDE からの結果（`connector-results`）も届いていない。`unknown` にし、照会に回す（7.4 節） |
| 試行が `pending_send`（PaymentIntent が `requires_action` のものを除く） | 同じ 60 秒 | まだ送っていない。送る前に必ず `sent` をコミットするからである。`failed_before_send` にする。PaymentIntent が `processing`（次の試行を送る前）なら、`requires_payment_method`（`processing_error`）に戻す |
| 試行・返金が `unknown` | 前の照会から 1 時間 | 照会を積み直す |
| キャプチャか取り消しを始めた試行が `authorized` | 10 分 | 同じ冪等キー・同じ参照番号で積み直す。キャプチャの額は `amount_to_capture`（5.3 節） |
| 返金が `queued` | 10 分 | 同じ参照番号で積み直す |
| 返金が `sent` | 60 秒 | `unknown` にし、照会に回す |
| カードの有効性の確認の試行（`setup_attempts`）が `processing` | 60 秒 | 照会を積む（11 節）。結果が決まるまで、1 分ごとに積み直す |
| 少額のオーソリの取り消しが受理されていない（`setup_attempts` に `void_requested_at` があり、`voided_at` がない） | 10 分 | 同じ参照番号で取り消しを積み直す（11 節） |

- キャプチャ・取り消し・返金が 1 時間たっても終わらなければ、担当者を呼び出す。キャプチャは、オーソリの期限の 24 時間前になったら SEV2 とする（[observability.md](observability.md) の 5.2 節）。
- DLQ に移ったメッセージは、原因を調べるために残す。戻さない。積み直しは、いつも DB の状態から行う。例外は、CDE から結果と通知を運ぶ `connector-results` である。Dispute などの通知は、受信箱（`connector_inbox`）に書くまで、DB のどこにもない。1 件でも DLQ に入ったら担当者を呼び出し、原因を直してからキューへ戻す。同じ通知を 2 回受けても、反映は 1 回になる（[ADR-0014](../decisions/0014-connector-inbox.md)）。
- **`sweeper` が止まると、止まった決済を誰も拾わない。** 最後に一巡してからの時間を監視し、5 分を超えたら呼び出す（[observability.md](observability.md) の 5.2 節）。
- コンビニ・銀行振込の支払い待ち（`requires_action`）は拾わない。期限のジョブが扱う。支払い番号・振込先の発行の途中で止まった試行は、上の `pending_send` の行で終える。顧客に番号を表示していないので、支払われることはない。計画外のリージョンの切り替えでは、番号を表示した記録が失われていることがある。その入金は、期限切れの後の入金と同じに扱い、顧客に返す（[payment-methods.md](payment-methods.md) の 5.2 節）。
- **計画外のリージョンの切り替え後は、カードの `pending_send` も「送ったかもしれない」とみなす。** `sent` のコミットが、複製の前に失われていることがあるためである。3DS の結果待ちのものも含む。`sweeper` を動かす前に、すべて `unknown`（PaymentIntent は `processing`）にして照会に回す（[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)）。コンビニ・銀行振込の試行は変えない。変えると、支払い待ちの顧客が支払っても、入金を反映できなくなる。
- 送る前に `processing` にすることと、止まった試行を拾うことは、片方だけでは足りない。小さなモデルであり得る順番をすべて試すと、両方そろって初めて「請求されたのに、失敗か取り消しと伝わる」順番がなくなる（[lab/model.js](../../lab/model.js)）。

### 7.7 リージョンの切り替え後は、変える前に照合する

計画外の切り替えでは、最後の数秒の記録を失う。大阪に行が残っていても、東京で起きたことより古いことがある。東京でキャプチャが済んだ決済が、大阪では `requires_capture` に見える。そのまま取り消しを受けると、請求した決済を「取り消した」と伝えてしまう。

- **対象**：最後の計画外の切り替え（`ops.last_failover_at`）より前に作られ、まだ `succeeded`・`canceled` でないカードの PaymentIntent。
- **時期**：切り替え後、その行を最初に変える前に 1 度だけ。加盟店のリクエスト（確定、更新、キャプチャ、取り消し、返金）でも、ジョブ（期限切れ、`sweeper`、結果不明の照会）でも同じ。照合したら `payment_intents.acquirer_checked_at` に時刻を書く。何日も後に届くリクエストがあるので、回復の作業が終わっても、この規則は外さない。
- **照会の範囲**：最後の試行の番号から順に、参照番号で照会する。使えるコネクタのすべてに聞き、3 つ続けて見つからなければ終える。1 つで終えてはいけない。送る前に終わった試行の番号は、アクワイアラに届いていないからである。
- **合わせ方**：見つかった最後の番号の取引をその決済の今とみなし、次の表で行を合わせてから、リクエストを受ける。それより前の番号にオーソリが残っていれば、取り消す（void）。次の試行には、見つかった最後の番号の次を使う。

| 見つかった最後の取引 | 行を合わせる |
| --- | --- |
| キャプチャ済み | `succeeded` にする。額はアクワイアラの額を使う。仕訳と Event も書く |
| 拒否 | `requires_payment_method` にする |
| 取り消し済み | `requires_capture` だったなら `canceled`、ほかは `requires_payment_method` にする |
| オーソリだけで、大阪の行にもその試行がある | 7.4 節の 2 と同じに反映する。行がもう `requires_capture` なら、そのまま |
| オーソリだけで、大阪の行にその試行がない | キャプチャのリクエストなら、その試行を作って進める。ほかのリクエストなら、取り消してから、次の番号で受ける。照会の応答からは、どのカードの承認かが分からないためである。作る試行のカードは、分からないままにする（[infrastructure.md](infrastructure.md) の 5.4 節の `missing_details`）。リクエストがなければ（ジョブのとき）、照合済みとせず、手作業の確認一覧に残す。加盟店に成功と伝えた後かもしれない（[infrastructure.md](infrastructure.md) の 5.4 節） |
| 見つからない | 合わせるものはない。`sent`・`unknown` の試行があれば、7.4 節の 3 に進む |

- 照会できないときと、切り替えから `inquiry_consistency_window` がたっていないときは、503 と `<Brand>-Should-Retry: true` を返す。照会の間に行が変わっていたら、応答を捨てて再照会する。古い応答を書くと、キャプチャ済みの決済を `requires_capture` に戻してしまう。
- 照合前の `GET` は、古い状態を返すことがある。
- 失った取引を見落としても、キャプチャ済みなら、翌日の精算ファイルとの照合で見つかる（7.4 節の 5）。
- どの順番でも「請求されたのに、失敗か取り消しと伝わる」「2 回請求する」「枠を押さえたまま忘れる」が起きないことを使い捨てのモデルで確認した。現在の番号だけを聞く形、見つからない番号で終える形、ジョブでは照合しない形は、どれも壊れた（[design-log.md](design-log.md)）。

## 8. 再試行とコネクタの振り分け

### 8.1 二重オーソリを防ぐ規則

1. 1 つの PaymentIntent で、送信中・結果不明の試行があるあいだは、新しい試行を作らない（3.2 節の不変条件）。取り消し（void）の受理を待つ試行は、これに当たらない。承認されたことは分かっていて、取り消しは何度でも再送できるからである（7.5 節）。
2. 別のコネクタへ振り分けてよいのは、前の試行がコネクタの都合（サーキットブレーカー、接続の確立前の失敗）で `failed_before_send` になったとき、または回復ジョブで `reversed` になったときだけ。
3. キャプチャ・取り消し・返金は、オーソリしたコネクタにだけ送る。そのコネクタが止まっていれば、回復を待ち、`sweeper` が積み直す（7.6 節）。
4. カード発行会社の拒否（`declined`）を自動で再送しない。加盟店・顧客が新しく confirm する。例外は `authentication_required` だけで、3DS の後に、同じコネクタへ新しい試行を送る（6.1 節）。

### 8.2 振り分け

- 加盟店ごとに、使えるコネクタの一覧と優先順を持つ（最初は 1 社。2 社目は S2 の候補）。
- カードブランド・通貨・対応機能（手動キャプチャ、30 日のオーソリ）で候補を絞り、優先順の先頭に送る。
- コネクタ × 操作ごとにサーキットブレーカーを持つ。直近 1 分で、送信前の失敗と結果不明の率が閾値（`connector.breaker_error_rate`、既定 20%）を超えたら開く。開いている間の新しいオーソリは `failed_before_send` として次の候補へ送る。前の試行を終えるのと、次の試行を作るのは、1 つのトランザクションで行う（`processing` なのに試行がない行を残さない。3.2 節）。30 秒ごとに少量だけ通して閉じるかを試す。
- 候補がすべて使えなければ、PaymentIntent を `requires_payment_method`（`processing_error`）で返す。顧客には「時間をおいて再試行」を表示する。
- 障害時の手順は runbook の `connector-outage.md`（E3 で Ops が作る。[runbooks/README.md](../runbooks/README.md)）に書く。

## 9. 仕訳

口座の名前と構成の正本は [ledger.md](ledger.md) の 2 節（[ADR-0015](../decisions/0015-chart-of-accounts-and-balance-transactions.md)）。ここでは、どの遷移でどの向きにお金を動かすかを示す。決済の手数料は、確定の仕訳の中で差し引き、別の仕訳にしない（ADR-0015）。金額はすべて PaymentIntent の通貨で、各仕訳の借方と貸方の合計は一致する。

| 仕訳の種類 | いつ | 借方 | 貸方 |
| --- | --- | --- | --- |
| （なし） | オーソリ、3DS、取り消し、オーソリの失効 | — | — |
| キャプチャ（決済手数料を含む 1 つの仕訳） | キャプチャが確定した | コネクタへの未収金（キャプチャ額） | 加盟店の保留中の残高（純額）、手数料収益（手数料） |
| 返金の作成（カード） | 利用可能な残高を確認し、コネクタへ送る時点（10.2 節） | 加盟店の利用可能な残高（返金額） | コネクタへの未収金（返金額） |
| 返金の作成（コンビニ・銀行振込で口座へ振り込む） | 同上 | 加盟店の利用可能な残高 | 顧客への返金の未払い（`refunds_payable`） |
| 返金の振込の完了 | 返金用銀行が振込を完了した | `refunds_payable` | 返金用預金（`bank_cash:refund`） |
| 返金の作成（銀行振込で現金残高へ戻す） | 同上 | 加盟店の利用可能な残高 | 顧客の現金残高（負債） |
| 返金の失敗・取り消し | 仕訳を書いた後の `failed` / `canceled` | 作成の仕訳の貸方の口座 | 加盟店の利用可能な残高（戻す） |
| 非同期の入金（手数料を含む） | コンビニの入金の速報 | 収納代行への未収金（`connector_receivable`） | 加盟店の保留中の残高（純額）、手数料収益 |
| 現金残高の受け入れ | 銀行振込の着金を明細で確認した | 振込専用口座の預金（`bank_cash`） | 顧客の現金残高（負債） |
| 現金残高の充当（手数料を含む） | 顧客の現金残高を PaymentIntent に充てた | 顧客の現金残高 | 加盟店の保留中の残高（純額）、手数料収益 |

- 返金の成功（コネクタの受理）では仕訳を書かない。未収金は作成の時点で減らしてあり、精算ファイルとの照合で確認する（[payouts-and-reconciliation.md](payouts-and-reconciliation.md)）。残高の不足で保留している返金（10.2 節）は、送る時点まで仕訳を書かない。
- 決済手数料は、返金しても戻さない（本家も元の取引の処理手数料を返さない。[支払いの返金とキャンセル](https://docs.stripe.com/refunds)）。手数料の料率と丸めは [ledger.md](ledger.md)。
- 保留中の残高が利用可能になる時期（入金サイクル）は [payouts-and-reconciliation.md](payouts-and-reconciliation.md)。
- Dispute の仕訳は [disputes.md](disputes.md)。

## 10. 返金

### 10.1 規則

- `POST /v1/refunds`（`payment_intent` か `charge`、省略時は全額、`amount` で一部、`reason`）。1 つの支払いに複数の返金を作れる。合計はキャプチャ済みの額を超えない（本家と同じ。[支払いの返金とキャンセル](https://docs.stripe.com/refunds)）。
- 超えるかの検査は、Charge の行を `FOR UPDATE` で取って、返金の合計（`failed`・`canceled` を除く）と比べる。並行する 2 つの返金で超えない。
- `requires_capture` の PaymentIntent は返金できない。取り消す（本家と同じ）。
- `Idempotency-Key` があれば、返金の ID もキーから決める（[data-model.md](data-model.md) の 3.1 節）。計画外のリージョンの切り替えで記録を失っても、再送が同じ返金になる。別の ID にすると、参照番号も変わり、一部返金を 2 回送ってしまう。キーのないリクエストは守れないので、返金には必ずキーを付けるよう案内する。
- 返金先は元の決済手段だけ。
- 進行中の Dispute（`needs_response`・`under_review`）がある支払いは返金できない。照会（`warning_*`）の段階は返金できる（[disputes.md](disputes.md)）。

### 10.2 状態

本家と同じ 5 つ：`pending`、`requires_action`、`succeeded`、`failed`、`canceled`。

| 現在の状態 | きっかけ | 次の状態 |
| --- | --- | --- |
| （なし） | 作成（カード） | `pending` |
| （なし） | 作成（コンビニ・銀行振込で、利用可能な残高が足りない） | `failed`（`insufficient_funds`）。口座情報の有無は見ない |
| （なし） | 作成（コンビニ・銀行振込で、残高が足り、顧客の口座情報がない） | `requires_action`（顧客に口座情報の入力を依頼） |
| （なし） | 作成（コンビニ・銀行振込で、残高が足り、顧客の口座情報がある） | `pending` |
| `requires_action` | 顧客が口座情報を入力 | `pending`（送る前に残高を確認し直す） |
| `pending`（送る前） | 確認し直した残高が足りない（コンビニ・銀行振込） | `failed`（`insufficient_funds`） |
| `requires_action` | 45 日たっても入力がない | `failed` |
| `requires_action` | 加盟店が取り消した | `canceled` |
| `pending`（まだ送っていない） | 進行中の Dispute が来た | `failed`（`charge_for_pending_refund_disputed`。[disputes.md](disputes.md) の 5.3 節） |
| `pending`（送った） | 照会で届いていないと分かり、進行中の Dispute がある（7.5 節） | `failed`（`charge_for_pending_refund_disputed`） |
| `pending` | コネクタ・銀行が受理した | `succeeded` |
| `pending` | コネクタ・銀行が拒否した | `failed`（`failure_reason`） |
| `succeeded` | 銀行から組み戻し（口座の誤りなど） | `requires_action`（口座情報を再び依頼）か `failed` |

コンビニ・銀行振込の返金は、作成の時点で先に残高を確認し、足りるときだけ口座情報を確認する（2026-10-25 に決めた）。残高が足りずに失敗する返金のために、顧客へ口座情報の入力を依頼しないためである。口座情報の入力を待つあいだに残高が減ることがあるので、入力後に `pending` で送る前にもう一度確認する。

次の図は、上の表と、下の「残高が足りないとき」の規則をまとめたものである。表を正とする。`awaiting_balance` は API では `pending` に見える内部の状態である。

```mermaid
stateDiagram-v2
    state "pending" as pending {
        state "awaiting_balance<br/>（仕訳も送信もしない）" as awaiting
        state "queued<br/>（仕訳を書いた。まだ送っていない）" as queued
        state "sent・unknown<br/>（コネクタへ送った）" as sending
        state chk <<choice>>
        [*] --> chk : 利用可能な残高を確認する
        chk --> queued : 足りる
        chk --> awaiting : カードで足りない
        awaiting --> queued : 残高が増えた後に確認し直し、足りた
        queued --> sending : 進行中の Dispute がないことを確認して送る
    }
    state create <<choice>>
    state "requires_action" as ra
    state "succeeded" as succ
    state "failed" as failed
    state "canceled" as canc

    [*] --> pending : 作成（カード）
    [*] --> create : 作成（コンビニ・銀行振込）<br/>先に残高を確認する
    create --> failed : 残高が足りない
    create --> ra : 残高が足り、口座情報がない
    create --> pending : 残高が足り、口座情報がある
    ra --> pending : 顧客が口座情報を入力
    chk --> failed : コンビニ・銀行振込で足りない
    ra --> failed : 45 日たっても入力がない
    ra --> canc : 加盟店が取り消した
    sending --> succ : コネクタ・銀行が受理した
    sending --> failed : コネクタ・銀行が拒否した<br/>届いておらず、進行中の Dispute がある
    queued --> failed : 進行中の Dispute が来た
    awaiting --> failed : refund.balance_hold_max（既定 30 日）を過ぎた<br/>進行中の Dispute が来た
    awaiting --> canc : 加盟店が取り消した
    succ --> ra : 組み戻し（口座情報を再び依頼）
    succ --> failed : 組み戻し
```

- コンビニの返金の 45 日は本家の値（[コンビニ決済](https://docs.stripe.com/payments/konbini/accept-a-payment?payment-ui=direct-api)）。
- 失敗理由は本家の値に寄せる：`declined`、`expired_or_canceled_card`、`insufficient_funds`、`lost_or_stolen_card`、`merchant_request`、`charge_for_pending_refund_disputed`、`unknown`。
- **残高が足りないときは本家に合わせる。** 本家は、返金を利用可能な残高（保留中を含まない）から引き、足りなければ「カードの返金は残高が足りるまで保留し、他の決済手段の返金は失敗にする」（[支払いの返金とキャンセル](https://docs.stripe.com/refunds)、2026-09-26 に確認）。
  - 作成の時点で、`merchant_available` の全スロットを `FOR UPDATE` で読んで確認する（[ADR-0016](../decisions/0016-hot-accounts-and-ledger-sharding.md)）。足りれば、9 節の仕訳を書いてからコネクタへ送る。
  - カードで足りなければ、Refund を `pending` のまま保留する（内部の状態 `awaiting_balance`）。仕訳もコネクタへの送信もしない。利用可能への移動（[ledger.md](ledger.md) の 5.2 節）など残高が増えた後に、古い順に確認し直す。保留が `refund.balance_hold_max`（既定 30 日。本家は日数を公開していないので本システムの値）を過ぎたら `failed`（`insufficient_funds`）にする。保留中は加盟店が取り消せる（`canceled`）。
  - コンビニ・銀行振込で足りなければ、すぐに `failed`（`insufficient_funds`）にする。作成の時点では口座情報より先に確認し、`requires_action` からの入力後は送る前に確認し直す（上の表）。
  - Dispute の引き落としは残高を確認せず、マイナスを許す（[disputes.md](disputes.md) の 5.1 節）。マイナスの回収は [ledger.md](ledger.md) の 4.5 節。

### 10.3 非同期

- 返金はコネクタへのリクエストをキュー（SQS）のワーカーで送る。API はすぐに `pending` の Refund を返す。
- ワーカーは、送る直前に Charge の行を取り直し、進行中の Dispute がないことを確認してから、返金を `sent` にしてコミットし、送る。Dispute があれば、送らずに `failed` にする（10.2 節の表）。
- 結果はコネクタの応答か通知（[ADR-0014](../decisions/0014-connector-inbox.md)）で確定する。Event は `refund.created`・`refund.updated`・`refund.failed`・`charge.refunded`。
- 返金の作成直後（キャプチャ前、または同日の締め前）なら、コネクタが売上の取り消しとして処理することがある。取り消しか返金かは Charge の `destination_details` 相当に記録する。

## 11. SetupIntent

状態は PaymentIntent から `requires_capture` を除いた 6 つ（[SetupIntent object](https://docs.stripe.com/api/setup_intents/object)）。

| 現在の状態 | きっかけ | 次の状態 |
| --- | --- | --- |
| （なし） | 作成 | `requires_payment_method` か `requires_confirmation` |
| `requires_payment_method`・`requires_confirmation` | confirm | 試行（SetupAttempt）を作る（確認中） |
| 確認中 | 3DS のチャレンジが必要 | `requires_action` |
| 確認中・`requires_action` | 3DS に失敗 | `requires_payment_method`（`last_setup_error`） |
| 確認中・`requires_action` | カードの有効性の確認を送り始める | `processing`（試行も `processing`。コミットしてから送る） |
| `processing` | 有効と分かった | `succeeded`（PaymentMethod を Customer に付ける） |
| `processing` | 拒否された | `requires_payment_method`（`last_setup_error`） |
| `processing` | 結果不明（応答を待つプロセスの停止を含む） | `processing` のまま。照会に回す（7.6 節） |
| `processing` | 照会で見つからず、整合性の時間を過ぎた | `requires_payment_method`（`last_setup_error` は `processing_error`） |
| `succeeded` と `processing` 以外 | cancel | `canceled`（理由は `abandoned`・`requested_by_customer`・`duplicate`） |

- カードの有効性の確認は、コネクタの口座確認（0 円オーソリ、なければ少額のオーソリと即時の取り消し）で行う。どちらを使うかはコネクタの対応機能による。
- `usage` は `off_session`（既定）か `on_session`。`off_session` の成功時に、以後の MIT で使うネットワークの取引 ID をトークンと一緒に CDE に保存する。
- SetupIntent は仕訳を書かない（少額のオーソリは取り消すので、お金は動かない）。
- **途中で止まっても、必ず先へ進める。** `processing` のままの試行があると、一意制約で次の試行を作れず、顧客はカードを保存できない。Checkout で保存していたなら、Session も期限切れにできない。`sweeper` が 60 秒で見つけ、参照番号で照会する（7.6 節）。
  - 見つかったら、その結果を反映する。`off_session` で、照会の応答にネットワークの取引 ID がなければ、`succeeded` にせず、見つからなかったときと同じに終える。そのまま保存すると、後の MIT が拒否されやすくなる。
  - 見つからないまま整合性の時間（7.4 節）を過ぎたら、試行を `failed` にし、SetupIntent を戻す。顧客は、もう一度やり直せる。
- **少額のオーソリの取り消しは、受理されるまで送る。** 有効と分かったときも、見つからずに終えるときも、結果と同じトランザクションで `setup_attempts.void_requested_at` を書き、同じ参照番号で取り消しを送る。カードの保存は、受理を待たずに終える。受理されたら `voided_at` を書く。書いておかないと、応答を失った取り消しを誰も再送せず、顧客のカードの枠が数日残る。
- 日本の非同期の決済手段（コンビニ・銀行振込）は SetupIntent に対応しない（本家と同じ）。

## 12. 金額と通貨

- 金額は通貨ごとの最小単位の整数（[ADR-0001](../decisions/0001-platform-and-stack.md)）。JPY は小数なしの通貨で、500 円は `500`（[サポートされている通貨](https://docs.stripe.com/currencies)）。
- **MVP で受け付ける通貨は JPY だけ。** 精算も入金も JPY なので、両替が起きない。USD などの取引通貨と両替は S2 で足す（そのときに ledger.md の通貨の口座を広げる）。
- 最小額と最大額は本家に合わせる。

| 決済手段 | 最小 | 最大 |
| --- | --- | --- |
| カード（JPY） | 50 円 | 99,999,999 円（日本の JCB・Diners Club・Discover は 8 桁が上限。他ブランドもそろえる） |
| コンビニ | 120 円 | 300,000 円 |
| 銀行振込 | 50 円 | 99,999,999 円（本家は、カード以外の決済手段の上限を一般に 8 桁としている。[対応通貨](https://docs.stripe.com/currencies)、2026-09-27 に確認。銀行振込に固有の上限は明記がないので、提携銀行の制限と合わせて確認する） |

- 金額は JSON の数値で出し、`Number.MAX_SAFE_INTEGER` 以内であることを検証する（ADR-0001）。
- 手数料・一部返金・一部キャプチャの計算は `packages/money` だけで行う。

## 13. Event

状態の変化ごとに、本家と同じ名前の Event を outbox に積む（[events-and-webhooks.md](events-and-webhooks.md)）。

- PaymentIntent：`payment_intent.created`、`.requires_action`、`.processing`、`.amount_capturable_updated`、`.succeeded`、`.payment_failed`、`.canceled`、`.partially_funded`
- Charge：`charge.succeeded`、`.failed`、`.captured`、`.updated`、`.refunded`
- Refund：`refund.created`、`.updated`、`.failed`
- SetupIntent：`setup_intent.created`、`.requires_action`、`.succeeded`、`.setup_failed`、`.canceled`

**カードのオーソリやキャプチャを送り始めて `processing` になったときは、Event を出さない。** ふつうは数秒で次の状態に移り、加盟店がすることがないためである。`payment_intent.processing` は、結果が分からなくなったとき（試行が `unknown` になった、`automatic` か `manual` のキャプチャの結果が不明になった）に 1 回だけ出す。本家は、この Event を結果が遅れて分かる決済手段のものと説明し、カードで出るかは書いていない（[支払いステータスの更新](https://docs.stripe.com/payments/payment-intents/verifying-status)、2026-12-23 に確認）。

**手動のキャプチャを拒否されて `requires_capture` に戻したら、`.amount_capturable_updated` を出す。** 加盟店には、もう `processing` と返していることがある。通知しないと、やり直せることに気づかないまま、オーソリの期限が切れる。

## 14. S2・S3 で変わること

- S2：2 社目のカードのコネクタと、承認率・コストによる振り分け。`confirmation_method = manual`。JPY 以外の通貨と両替。ネットワークトークン（[payment-methods.md](payment-methods.md)）。
- S3：セル構成で、PaymentIntent とその Charge・Refund を同じセルに置く。結果不明の回復ジョブもセルごとに動かす。

## 15. 未検証の事項（持ち越し）

| 事項 | いつ・どう確認するか |
| --- | --- |
| オーソリの失効で付く `cancellation_reason` の値（既定案は `automatic`） | E3 の `auth-expiry` の Story で、本家のテスト環境で `capture_before` を過ぎた PaymentIntent を観察する |
| 日本の JPY 取引で 30 日のオーソリを、接続するアクワイアラが許すか | E3 の接続先の選定（契約・仕様書） |
| 日本のクレジットカード・セキュリティガイドラインのバージョンと、3DS を求める範囲 | 解消。現行は 6.1 版で、範囲は ADR-0012 のまま確定した（ADR-0012 の 2026-09-27・2026-09-28 の注記）。法的な位置づけは [intent.md](../intent.md) の「法務の確認待ち」（L2） |
| 銀行振込の最大額（既定案は 99,999,999 円） | E8 の提携銀行の選定 |
| コネクタの照会 API の整合性の時間 | E3 の接続先の選定と、テスト環境での計測 |
| 整合性の時間の後に、照会でも取り消しでも「該当する取引がない」と返ったリクエストが、後から処理されることがないか | E3 の接続先の選定（仕様書）と、テスト環境での確認 |
| 本家で、カードのオーソリを送っている間の PaymentIntent がどの状態に見えるか。その間の取り消しを受け付けるか | E3 の `unknown-outcome-recovery` の Story で、本家のテスト環境を観察する。違っても、送っている間は取り消しを受け付けない |
| 照会の応答に、キャプチャ済みかどうかと、その額が含まれるか（7.5 節。含まれなければ、拒否されたキャプチャの結果は、翌日の精算ファイルまで決まらない） | E3 の接続先の選定（仕様書）と、テスト環境での確認 |
| 本家が、手動のキャプチャを拒否されたときに出す Event | E3 の `unknown-outcome-recovery` の Story で、本家のテスト環境を観察する。違っても `payment_intent.amount_capturable_updated` を出す |
| 照会の応答に、ネットワークの取引 ID が含まれるか（11 節。含まれなければ、応答を失った SetupIntent は必ずやり直しになる） | E3 の接続先の選定（仕様書）と、テスト環境での確認 |
| 返金の保留の期限（`refund.balance_hold_max`、既定 30 日）が本家と大きく違わないか | E3 の `refunds` の Story で、本家のテスト環境の振る舞いを観察する。違っても本システムの値を使う |
