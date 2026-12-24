---
status: proposed
date: 2026-12-23
---

# ADR-0068: 請求は決済の代行に任せ、S1 は組織の契約を Web だけで売る

## Context

お金を受ける仕組みは、この題材の核ではない。一方、決済の画面は外部のスクリプトを持ち込みやすく、保管庫の画面と同じ場所に置けば、マスターパスワードを打つページに他社のコードが入る。

売り方には、ストアの規則が効く（2026-12-23 に確認）。

- App Store の審査の指針 3.1.3(b) は、ほかの場所で買った機能をアプリで使わせてよいが、同じものをアプリ内の購入でも買えることを条件にする。3.1.3(c) は、組織へ直接に売るアプリについて、組織が買った契約の利用を認める。個人・家族への販売はアプリ内の購入を使う（[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)）。
- 日本の App Store では、別の決済と外部へのリンクも選べるが、アプリ内の購入も一緒に出すことと、手数料、月ごとの報告が条件になる（[Changes to iOS in Japan](https://developer.apple.com/support/app-distribution-in-japan/)）。
- Google Play も、サブスクリプションに Play の請求を求める。（[Payments](https://support.google.com/googleplay/android-developer/answer/9858738)）。日本には、Web の支払いのページへ移すしくみがあるが、Play の請求も並べて出すことが条件である。このしくみは 2026-09-30 に新しい受け付けを終え、2027-03-31 の後は別のしくみ（billing choice）へ移る（[External payments in Japan](https://support.google.com/googleplay/android-developer/answer/16787536)）。どちらも、アプリで売る場合の話で、S1 はアプリで売らない。

## Options

売る場所：

1. **S1 は組織の `team` だけを Web で売る。アプリでは何も売らず、購入へ案内しない**
2. 個人・家族の有料のプランも、Web とアプリ内の購入の両方で売る
3. 全部をアプリ内の購入にする

請求の持ち主：

- a. **定期の請求、カード、再試行、請求書は決済の代行。こちらは契約の状態と席だけを持つ**
- b. 自分で請求の計算と再試行を持つ

## Decision

1 と a を採用する。

- 支払いの画面は、**決済の代行が持つページへ移る形**にする。保管庫のホスト、拡張、アプリに、代行のスクリプトを入れない（[ADR-0009](0009-client-integrity-and-distribution.md)）。カード番号は、こちらのどこも通らない。
- 契約の画面は、保管庫と別のホスト `billing.<brand>.<domain>` に置く。そこでは解錠しない。
- 代行に渡すのは、組織の内部の番号、請求先の名前とメール、席の数、期間だけ。メンバーの一覧、メールアドレス、項目の数を渡さない。
- 代行からの知らせは [Shopify の ADR-0036](../../../shopify/docs/decisions/0036-payment-webhook-inbox-and-inquiry-schedule.md) の形で受ける。知らせの中身を信じず、照会した結果で状態を変える。毎日、全契約を照らし合わせる。
- 支払いの方法は、カード（月・年）と、年払いの請求書（銀行振込）。日本の中小企業が会社のカードを持たないことに備える。
- 消費税の丸めと、請求書の不変の文書は、Shopify の題材（[ADR-0017](../../../shopify/docs/decisions/0017-consumption-tax-calculation-and-rounding.md)、[ADR-0018](../../../shopify/docs/decisions/0018-invoice-documents-and-receipts.md)）の考え方を引き継ぐ。代行の請求書が日本の要件を満たすかは、税務の確認が要る。
- 2 は後の段で足す。その時のために、契約に `billing_source`（`provider`・`app_store`・`play`）の列を持つ。アプリ内の購入の側の仕組みは [App Store の subscriptions.md](../../../app-store/docs/architecture/subscriptions.md) にある。
- 無料の個人のアプリと組織の契約を 1 つのアプリで扱う形が 3.1.3(c) に当たるかは、審査で決まる（**未検証**）。E6 の始めに Apple へ問い合わせる。通らないときは 2 を早める。

3 は、組織の請求書払いと席の増減に合わない。b は、この題材の価値にならない。

## Consequences

- 良くなること：保管庫の画面に、他社のコードが入らない。カードの情報を持たない。
- 引き受けるコスト：iOS のアプリに契約の入口を出せず、「どこで払うのか」の問い合わせが来る。代行の停止中は、契約の変更ができない。

## Confirmation

- 構成の検査：保管庫のホスト、拡張、アプリの成果物に、代行のドメインとスクリプトがない。
- 送る項目の許可の一覧：代行への要求の項目を、表と照らす。
- 結合テスト：知らせの重複、順の入れ替わり、欠けの後に、照会の結果と状態が一致する。
