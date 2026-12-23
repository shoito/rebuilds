---
status: proposed
date: 2026-12-23
---

# ADR-0043: RP ID を確かめる者と clientData を作る者を、口ごとに決める

## Context

パスキーが偽のサイトで働かないのは、誰かが「この送り元は、この RP ID を名乗ってよい」と確かめるからである。普通はブラウザが行う。預かる側に回ると、口によって、確かめる者が変わる。取り違えると、誰も確かめない穴ができる。

- Android の文書は、アプリからの呼び出しでは OS が RP ID を確かめず、提供者に任せていると書く。提供者は Digital Asset Links を確かめ、合わなければ `SecurityError` で断る。許可の一覧にあるブラウザの場合は、RP ID の照らし直しを省くよう求める。関連する送り元の正しい要求を断ってしまうためである（[Credential providers](https://developer.android.com/identity/sign-in/credential-provider)、2026-12-23 に確認）。
- iOS の提供者に渡るのは、RP ID を含む識別の情報と、`clientDataHash` である（[ASPasskeyCredentialRequest](https://developer.apple.com/documentation/authenticationservices/aspasskeycredentialrequest)、同日に確認）。送り元そのものは渡らない。OS がどこまで確かめるかは、読んだページに書かれていない（**未検証**）。
- 関連する送り元の検査の手順は、[WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/#sctn-related-origins) の 5.11 節にある。

## Options

1. **口ごとの表（DT-PK-001）を正とし、確かめる者を 1 つに決める**
2. どの口でも、本システムが送り元と RP ID を照らし直す
3. どの口でも、呼び出し元の言うことを信じる

## Decision

1 を採用する。表は [passkeys.md](../architecture/passkeys.md) の 4.2 節に置く。要点は次のとおり。

| 口 | RP ID を確かめる者 | clientData を作る者 |
| --- | --- | --- |
| ブラウザの拡張 | `vault-core`。ホストと同じか、登録可能な接尾辞だけ | `vault-core`。送り元は `sender.origin` |
| Android、許可の一覧のブラウザ | そのブラウザ。こちらは、呼び出し元の署名を確かめる | そのブラウザ。こちらは渡されたハッシュに署名する |
| Android、アプリ | こちら。Digital Asset Links と、アプリの署名の証明書 | こちら。送り元は証明書のハッシュの形 |
| iOS | OS | OS。こちらは渡されたハッシュに署名する |

- 許可の一覧は、アプリに組み込む。パッケージ名だけでなく、署名の証明書の指紋で持つ。サーバーや第三者の置き場所から、動いている間に取らない。リリースごとに見直す。
- Digital Asset Links は、端末が RP のホストから直接取る。本システムのサーバーも、第三者の検索の API も通さない。どのアプリでログインするかを学ばせないためである。取れなければ断る。この通信は、宛先が相手のサイトで前もって決まらないので、[ADR-0072](0072-external-destination-register.md) の台帳に「例外の行」として載せる。
- **拡張では、関連する送り元を S1 で扱わない。** ブラウザに返す（[ADR-0042](0042-extension-passkey-interception.md)）。試験のサイト 200 のうち、これが原因の失敗が 2% を超えたら、5.11.1 節の手順を足す（仮の値）。
- どの口でも、RP ID は、保管した時の RP ID と完全に同じでなければ署名しない。
- **本製品の RP ID は、どの口でも断る**（ADR-0008）。
- 2 は、関連する送り元を使う正しいサイトを Android で壊す。iOS では、照らす材料がない。3 は、任意のアプリが銀行の RP ID を名乗れる。

## Consequences

- 良くなること：確かめる者のいない口がない。
- 引き受けるコスト：OS とブラウザの検査を信じる部分が残る。悪い OS と、改造したブラウザからは守れない。

## Confirmation

- 表駆動：DT-PK-001 の全行を、実機と `site-sim` で回す。
- 拒否の側：一覧にない署名のブラウザが送り元を名乗る、Digital Asset Links のないアプリ、別の証明書で署名した同じパッケージ名のアプリ。
- `passkey-origin-poc`（E7 の前）：iOS で、関連づけのないアプリの要求が提供者に届くかを実機で確かめる。届くなら、アプリからの要求に確認の画面を足す。
