---
status: proposed
date: 2026-12-23
---

# ADR-0014: 導出のラベルと文脈の符号化

## Context

[ADR-0002](0002-key-hierarchy-and-server-knowledge.md) は鍵を HKDF で用途ごとに分け、[ADR-0004](0004-ciphertext-format-and-crypto-agility.md) は暗号文を文脈に結ぶと決めた。どちらも、最後はバイト列になる。文字列をただつなぐと、`ab` と `c`、`a` と `bc` が同じになり、別の用途が同じ鍵や同じ付帯情報を持ちうる。2026 年の研究の攻撃の多くは、鍵の使い分けの不足から来ている（ADR-0002 の論文の 5.1 節の「Full key separation」）。

- HKDF の `info` は、導いた鍵を用途と文脈に結ぶためにある（[RFC 5869](https://www.rfc-editor.org/rfc/rfc5869) の 3.2 節）。
- COSE は、付帯情報のもとになる `Enc_structure` を CBOR で組み、アプリの文脈を `external_aad` に入れる（[RFC 9052](https://www.rfc-editor.org/rfc/rfc9052) の 4.3 節と 5.3 節。符号化の制限は 9 節）。
- CBOR には、同じ値が必ず同じバイト列になる符号化の決まりがある（[RFC 8949](https://www.rfc-editor.org/rfc/rfc8949) の 4.2.1 節）。

確認日はどれも 2026-12-23。

## Options

1. **ラベルと文脈を、決定的な CBOR の配列にし、すべてを 1 つの一覧で持つ**
2. 区切りの文字を入れて、文字列をつなぐ
3. 用途ごとに、書く人がその場で決める

## Decision

1 を採用する。

- **HKDF の `info`** は、配列 `["vault-kdf/1", suite, ラベル, 文脈…]` を RFC 8949 の 4.2.1 節の形で符号化したものにする。文脈の数と型は、ラベルごとに固定する。
- **COSE の `external_aad`** は、配列 `["vault-ctx/1", format, suite, purpose, account_id か org_id, vault_id, object_id, object_rev, key_epoch]` にする。当てはまらない項目は `null` を置き、数を変えない。
- 一覧の正本は [crypto-core.md](../architecture/crypto-core.md) の 4.2 節（ラベル）と 4.3 節（文脈）。`vault-crypto` の中の列挙型で持ち、任意の文字列を受ける口を作らない。
- 1 つのラベルは、1 つの用途だけに使う。使わなくなったラベルは、欠番にして再利用しない。
- **定数に製品名を入れない。** 名前が変わると、すべての暗号文が開けなくなる。
- 復号側は、受け取ったバイト列を直して読まない。決定的な形でない CBOR、重なったキー、知らないヘッダーは拒否する。

2 は、値の中に区切りの文字が入ったときの扱いを自分で決めることになる。3 は、重なりに誰も気づかない。

## Consequences

- 良くなること：用途の重なりを、一覧を見るだけで確認できる。外部のレビューに渡す範囲がはっきりする。
- 引き受けるコスト：ラベルを 1 つ足すたびに、暗号担当の承認が必要である（[ADR-0013](0013-agent-boundaries.md)）。

## Confirmation

- PROP-KEY-002：一覧の任意の 2 つの異なる（ラベル、文脈）で、`info` のバイト列が異なる。
- 固定のベクトル：すべてのラベルと purpose を 1 つずつ。
- CI：`vault-crypto` の外から HKDF を呼ぶ変更、ラベルを文字列で渡す変更を落とす。
- 暗号のレビュー：CR-01（[crypto-core.md](../architecture/crypto-core.md) の 7.1 節）。
