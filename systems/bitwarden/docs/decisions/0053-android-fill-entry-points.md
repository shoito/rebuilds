---
status: proposed
date: 2026-12-23
---

# ADR-0053: Android は自動入力サービスと Credential Manager を使い、ユーザー補助を使わない

## Context

Android には、パスワードを入れる口が 3 つある。

- **Credential Manager の提供者**（Android 14 以上）：アプリが API で依頼する。パスキーはここだけ。
- **自動入力サービス**：画面の構造から入力欄に値を入れる。API を使わないアプリと、ブラウザのページで必要である。
- **ユーザー補助**：画面のすべてを読める。本家は、通知の一覧からの入力に使う。Android 17 の高度な保護を入れた端末では、使えなくなると書いている（[Autofill from Android App](https://bitwarden.com/help/auto-fill-android/)、2026-12-23 に確認）。

ページのオリジンは、ブラウザのアプリが画面の構造の中で伝える。どのアプリも、好きなドメインを名乗れる。Android の文書は、名乗ったドメインとアプリの結びつきを Digital Asset Links で確認し、確認できなければ警告して確認を取ること、有名なブラウザは署名の証明書を検証した上で許可リストに置けることを書く（[AutofillService](https://developer.android.com/reference/android/service/autofill/AutofillService) の Web security、同日に確認）。

本家は、一部のブラウザで、悪いページの隠れた iframe に入力されうると注意している（上のヘルプ）。

## Options

1. **自動入力サービスと Credential Manager だけを使う。オリジンは、アプリの署名で信じるかを決める**
2. 1 にユーザー補助を追加し、対応しないアプリでも入れられるようにする
3. Credential Manager だけにする

## Decision

1 を採用する。

- 判定は、`origin-match` の DT-FILL-APP（[autofill.md](../architecture/autofill.md) の 4.3 節）で行う。
- **ブラウザの許可リスト**は、パッケージ名と署名の証明書の指紋の組で、アプリに組み込む。[ADR-0043](0043-rp-id-and-client-data-responsibility.md) と同じ一覧を使う。
- 一覧に載せる条件：フレームごとのオリジンを伝え、見えない欄に入力しないことを、`site-sim` で確認したブラウザ。確認できないものは載せない。
- 一覧にないアプリが名乗ったドメインは、主張として扱う。Digital Asset Links で確認できなければ、アプリ名とドメインを並べて確認する。
- **互換の動き（compatibility mode）は使わない。** 画面の URL の欄の文字をオリジンとして読むことになる。
- パッケージ名だけの一致では入れない。初めて入れた時の署名の証明書を項目に残し、変わったら確認する。
- 2 は、本製品に、利用者の画面のすべてを読む権限を持たせる。3 は、まだ API を使わない多くのアプリとページで入らない。

## Consequences

- 良くなること：保管庫のアプリが、画面のすべてを読む権限を持たない。
- 引き受けるコスト：自動入力の API に対応していない古いアプリでは、値のコピーになる。

## Confirmation

- マニフェストの検査：ユーザー補助のサービスと、互換の動きの指定がない。
- 実機：許可リストの各ブラウザで、入れ子の iframe、隠れた欄、名乗りの違う WebView を回す。
- 異常系：同じパッケージ名で署名の違うアプリ。
