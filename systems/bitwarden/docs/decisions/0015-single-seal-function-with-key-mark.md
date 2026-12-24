---
status: proposed
date: 2026-12-23
---

# ADR-0015: 共通鍵の封の形と、鍵の印の導き方

## Context

[ADR-0004](0004-ciphertext-format-and-crypto-agility.md) は AES-256-GCM を選び、「鍵を毎回替えるので 96 ビットの nonce で足りる」とした。これは `item_key` では正しい。しかし、**包みの鍵（`personal_wrap_key`、`collection_key`）は毎回替わらない。** 1 つの鍵で、何年も、多くの端末が、項目を書くたびに包む。

- GCM は、同じ鍵で nonce が重なると守りを失う。乱数の nonce を使うとき、1 つの鍵での暗号化は 2^32 回以下に制限される（[NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final) の 8.2.2 節と 8.3 節）。COSE の文書は、もっと控えめな 2^24.5 回も挙げる（[RFC 9053](https://www.rfc-editor.org/rfc/rfc9053) の 4.1.1 節）。
- 5,000 項目のコレクションで、全項目が毎日 1 回書かれると、10 年で約 1,825 万回（約 2^24.1）になる。控えめな目安の近くまで来る。
- GCM は、鍵への束縛（key commitment）を保証しない（[RFC 9771](https://www.rfc-editor.org/rfc/rfc9771) の 4.3.3 節）。ADR-0004 は、HKDF で導く「鍵の印」を包みに付けると決めたが、導き方は決めていない。

公開の前例がある。AWS Encryption SDK の束縛つきの方式（04 78、05 78）は、データの鍵と、メッセージごとの 256 ビットの乱数を HKDF に入れ、暗号の鍵と 32 バイトの束縛の値を別々に導く（[Algorithms reference](https://docs.aws.amazon.com/encryption-sdk/latest/developer-guide/algorithms-reference.html)）。確認日はどれも 2026-12-23。

## Options

1. **封ごとに 256 ビットの塩を作り、HKDF で「封の鍵」と「鍵の印」を導く。項目の中身にも包みにも同じ関数を使う**
2. 包みの鍵をそのまま GCM に使い、印だけを別に導く。書いた回数を数え、上限で世代を上げる
3. nonce の重なりに強い方式（AES-GCM-SIV、[RFC 8452](https://www.rfc-editor.org/rfc/rfc8452)）に替える

## Decision

1 を採用する。共通鍵で封をする口は `seal`・`open` の 1 組だけにする。

1. 塩 `s` を 32 バイトの乱数で作る。
2. `封の鍵 = HKDF-SHA-256(salt = s, IKM = 渡された鍵, info = ラベル seal/key)`、`鍵の印 = HKDF-SHA-256(salt = s, IKM = 渡された鍵, info = ラベル seal/mark)`。どちらも 32 バイト（[RFC 5869](https://www.rfc-editor.org/rfc/rfc5869) の 2 節）。
3. 12 バイトの乱数の nonce で、`COSE_Encrypt0` を作る（RFC 9052 の 5.2 節）。塩と印は、保護された見出しに入れる。`Enc_structure` に入るので、GCM の検査もかかる。
4. 開く側は、印を定数時間で比べ、違えば復号せずに止める。その後に GCM で開く。

- 1 つの封の鍵は 1 回しか使わない。上の回数の上限は、包みの鍵に当たらなくなる。
- 封の全部に同じ形を使う。「包みには印があり、中身にはない」という分岐を作らない。ADR-0004 が求める範囲より広い。
- 塩はサーバーが書き換えられる値である。書き換えると印が合わず、開かない。塩を攻撃者が選べる場合の扱い（RFC 5869 の 3.4 節）は、レビューで確かめる。

2 は、多くの端末にまたがる回数を、信用できないサーバーに数えさせることになる。3 は、鍵への束縛を持たないことは変わらず、`suite` を変える理由にならない。

**この組み合わせは前例に似せたが、同じではない**（ハッシュの関数、`info` の中身、包みと中身の両方に使うこと）。だから、安全だと書かずに、レビューの必須の項目にする。

## Consequences

- 良くなること：包みの鍵を使い続けても、nonce の重なりを心配しなくてよい。試すべき形が 1 つになる。
- 引き受けるコスト：1 つの封に、見出しと印で約 115 バイトが足される（[crypto-core.md](../architecture/crypto-core.md) の 4.5 節）。項目 1 件で封は 2 つ。HKDF の計算が増えるが、Argon2id に比べて小さい見込み（想定。`suite-1-format` で計る）。

## Confirmation

- PROP-FMT-001〜003（crypto-core.md の 8 節）。違う鍵で作った印が一致しないことを含む。
- 固定のベクトル：印だけを変えた例、塩だけを変えた例、印が合って GCM が合わない例。どれも決まった理由のコードで止まる。
- 暗号のレビュー：CR-02、CR-03。
