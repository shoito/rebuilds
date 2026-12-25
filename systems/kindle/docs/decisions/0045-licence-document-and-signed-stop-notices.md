---
status: proposed
date: 2026-12-23
---

# ADR-0045: ライセンスも停止の通知も、署名した文書で渡す

## Context

- [ADR-0006](0006-licence-and-rights-protection.md) は、本の鍵を端末の公開鍵で包み（HPKE）、署名したライセンスで配ると決めた。文書の構造、署名の方式、止めるときの伝え方が残っている。
- 本を止める通知が「本棚の一覧にない」「権利の API が 404 を返した」で伝わると、サーバーの小さな不具合で、買った本が一斉に読めなくなる。
- 端末の安全な保管が共通に扱える曲線は P-256 である（[Apple の SecureEnclave](https://developer.apple.com/documentation/cryptokit/secureenclave)、[Android Keystore](https://developer.android.com/privacy-and-security/keystore) の StrongBox の一覧。2026-12-23 に確認）。HPKE は DHKEM(P-256, HKDF-SHA256) を定める（[RFC 9180](https://www.rfc-editor.org/rfc/rfc9180) の 7.1 節、同日に確認）。
- KMS の楕円曲線の署名上限は、既定で 1 秒 1,000 回で、引き上げを依頼できる（[Request quotas](https://docs.aws.amazon.com/kms/latest/developerguide/requests-per-second.html)、同日に確認）。発売の瞬間は最大 1,500 件/秒である（NFR-008）。

## Options

1. **ライセンスと停止の通知を同じ署名形式の文書にする。KMS で直に署名する**
2. ライセンスだけに署名し、停止は本棚の応答で伝える
3. KMS で証明した短い期間の鍵を `licence-service` のメモリに持ち、それで署名する

## Decision

1 を採用する。

- 文書は CBOR で書き、COSE の `COSE_Sign1`（[RFC 9052](https://www.rfc-editor.org/rfc/rfc9052)）で署名する。方式は ECDSA P-256。ラップ済みの鍵は HPKE の Base モード、P-256、HKDF-SHA256、AES-256-GCM。
- HPKE の `info` に、文書のバージョン、アカウント、端末、版、`content_rev`、鍵の世代を入れる。別の端末・別の本に移したラップ済みの鍵は開かない。
- 1 つの文書に最大 200 冊を入れられる。新しい端末で 500 冊を戻すとき、署名は 3 回で済む。
- 購入の項目は、期限の欄を**持てない**型にする。読み放題の項目は、期限の欄がないと作れない。
- **止めるときも署名した文書（`stop`）を渡す。** 端末は、正しい署名の `stop` を受けたときだけ、買った本を開けない状態にする。本棚の応答の欠落、404、5xx、時間切れでは止めない。
- `stop` は版、範囲、理由コード、停止フラグか取り消しの ID、日付を持つ。戻すときは新しいライセンスを渡す。本ごとの文書の番号が大きいほうが勝つ。
- 端末は、アプリに入れた公開鍵の一覧（現在の鍵と次の鍵）で確認する。署名鍵のローテーションは [Auth0 の ADR-0046](../../../auth0/docs/decisions/0046-signing-key-lifecycle.md) の「次の鍵を先に配る」形にする。
- KMS の上限の引き上げ（1 秒 3,000 回）と、通らないときの動きは [ADR-0075](0075-release-surge-prescale-and-admission.md) に従う。

2 は、配信の不具合が「読めない」に直結する。3 は、署名シークレット側がメモリに出る。S1 のピーク（最大 1,500 件/秒）には 1 で足りる。S2（最大 1 万件/秒）では足りない見込みなので、S2 の準備の始めに 3 を改めて比べ、別の ADR にする。文書は鍵の ID とバージョンを持つので、端末の読み方を先に配れる。

## Consequences

- 良くなること：買った本が読めなくなる原因が、署名した文書の 1 つに絞られる。毎日の照合で数えられる。
- 引き受けるコスト：`stop` が届かない端末では読めたままになる（ADR-0006 で引き受けたもの）。
- 発売の瞬間が KMS の 1 つの上限に頼る。

## Confirmation

- PROP-LIC：任意の失敗の応答と、`stop` でない任意の文書の列で、買った本の「開ける」が「開けない」に変わらない。
- 1 バイト変えた文書、別の端末の文書、別の本の包みで開けない。
- 文書の古い 3 つのバージョンを、新しいアプリが読める試験を CI に置く。
- Secure Enclave と TEE の鍵で HPKE を開けることを、`device-registration` の最初に実機で確認する（この組み合わせの資料は確認していない。**未検証**）。
