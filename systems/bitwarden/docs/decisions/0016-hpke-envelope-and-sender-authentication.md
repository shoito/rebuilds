---
status: proposed
date: 2026-12-23
---

# ADR-0016: 公開鍵でのラップの形と、送り手の確認方法

## Context

公開鍵でラップする場面は 3 つある。`collection_key` をメンバーに渡す、組織の回復の鍵を回復の管理者に渡す、新しい端末に `account_key` を渡す。

HPKE の基本の形（Base）は、受け取る側の公開鍵を知る者なら**誰でも**作れる。サーバーも公開鍵を知る。研究は、これを使って攻撃者の鍵を利用者に使わせる攻撃を示した（[ADR-0002](0002-key-hierarchy-and-server-knowledge.md) の論文の BW02、BW08、BW09）。だから「誰が包んだか」を別に確認する。

- HPKE は、AuthEncap を使う形を持つが、受け取る側の秘密鍵が漏れると送り手の確認が崩れると書く。対策の 1 つに、`(enc, ct)` への署名を挙げる（[RFC 9180](https://www.rfc-editor.org/rfc/rfc9180) の 9.1.1 節）。
- 事前に共有した秘密を使う形（PSK）は、送り手がその秘密を持つことを確認できる。秘密には 32 バイト以上のエントロピーが必要である（同 5.1.2 節、9.5 節）。
- RFC 9180 を置き換える文書（draft-ietf-hpke-hpke-06）は、RFC Editor の列にある。**Auth と AuthPSK の形をなくしている**（[Datatracker](https://datatracker.ietf.org/doc/draft-ietf-hpke-hpke/)）。
- HPKE を COSE に入れる仕様（draft-ietf-cose-hpke-27）は、まだ Internet-Draft である（[Datatracker](https://datatracker.ietf.org/doc/draft-ietf-cose-hpke/)）。

確認日はどれも 2026-12-23。

## Options

1. **Base の封に、送り手の Ed25519 の署名を付ける。新しい端末への受け渡しだけは PSK の形を使う**
2. HPKE の Auth の形を使う
3. COSE-HPKE の Internet-Draft に従う

## Decision

1 を採用する。

| 場面 | HPKE の形 | 送り手の確認 |
| --- | --- | --- |
| `collection_key` をメンバーと回復の公開鍵へ | Base（RFC 9180 の 5.1.1 節、6.1 節） | 渡す人の `COSE_Sign1`。署名した人が名簿にいることを確認する（[ADR-0005](0005-organization-sharing-and-key-verification.md)） |
| 回復の秘密鍵を回復の管理者へ | Base | 同上 |
| `account_key` を新しい端末へ | PSK（同 5.1.2 節） | QR コードで渡した 32 バイトの秘密（[ADR-0021](0021-device-approval-with-qr-and-psk.md)） |

- **形**：`hpke_box = [format, suite, enc, ct]` を決定的な CBOR にし、`COSE_Sign1`（RFC 9052 の 4.2 節と 4.4 節）の中身にする。COSE の HPKE 用の番号は使わない。仕様が RFC になっても、中身の保護は変わらないので急いで移らない。
- **文脈**は HPKE の `info` に入れ、`aad` は空にする。1 回の封印の API では片方だけを使わせるべきだとされる（RFC 9180 の 8.1 節）。`info` には、受け取る人の公開鍵の指紋と、渡す人の ID を含める。署名の `external_aad` にも同じ文脈を入れる。
- 署名は、COSE の番号 -19（Ed25519。[RFC 9864](https://www.rfc-editor.org/rfc/rfc9864)）で示す。曲線を鍵側に任せる古い番号 -8 は使わない。
- 受け取る側の順は、署名と署名した人の資格情報 → HPKE の復号、の順にする。
- 利用者の暗号用の鍵（X25519）と署名用の鍵（Ed25519）は、別々の乱数から作る。片方からもう片方を作らない。
- `account_key` を、公開鍵でラップしてサーバーに置き続けない。QR の受け渡しは 1 回で消す。

2 は、上の弱点に加え、次の仕様でなくなる。3 は、動いている仕様に、何年も残る暗号文の形式を合わせることになる。

## Consequences

- 良くなること：サーバーが作ったラップ済みの鍵は、どの場面でも開く前に止まる。
- 引き受けるコスト：署名した人の名簿の確認に、ラップ済みの鍵の正しさが依存する。名簿の誤りは [organizations-and-sharing.md](../architecture/organizations-and-sharing.md) の範囲で扱う。
- HPKE のラップ済みの鍵には前方の秘匿がない（RFC 9180 の 9.7.4 節）。秘密鍵が漏れれば、過去のラップ済みの鍵も開く。

## Confirmation

- PROP-FMT-004：任意の包みで、渡す人・受け取る人・世代・組織のどれを替えても開かない。
- `evil-server`：サーバーが Base で作ったラップ済みの鍵と、別の人の署名を付け直したラップ済みの鍵を拒否する。
- 標準のベクトル：RFC 9180 の付録 A には、X25519 と AES-256-GCM の組がない（2026-12-23 に確認）。部品ごとの近い組（A.1）に加え、選んだ組のベクトルを `vault-ref` の別の実装と突き合わせて作る。
- 暗号のレビュー：CR-04、CR-05。RFC 9180 の置き換えが出たら、差を見直す。
