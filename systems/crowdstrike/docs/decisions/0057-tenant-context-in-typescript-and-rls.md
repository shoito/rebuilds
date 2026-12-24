---
status: proposed
date: 2026-12-23
---

# ADR-0057: TypeScript の TenantContext を 3 つの入口だけで作り、DB とも結ぶ

## Context

[ADR-0011](0011-device-identity-and-tenant-isolation.md) は、受け口で `TenantContext` を作り、以後は型で運ぶと決めた。形は [Netskope の ADR-0060](../../../netskope/docs/decisions/0060-tenant-context-capability-type.md) を引き継ぐ。ただし、あちらは Rust で、こちらのクラウドの多くは TypeScript である。TypeScript の型は実行の時に消えるので、型の印だけでは、`as` で偽物を作れる。

## Options

1. 型の印（branded type）だけで区別する
2. テナントの ID を、文字列のまま引数で渡す
3. 外から作れないクラスにし、実行の時にも確かめ、DB の行の制限と結ぶ

## Decision

3 を採用する。

- **`tenant-context` のパッケージ**：`TenantContext` は、`#` の付いた非公開の項目を持つクラスにする。作る関数は 3 つだけ公開する。使う側は、受け取った値が本物かを、非公開の項目で実行の時にも確かめる。
- **3 つの入口**（DT-TEN-001 が正本）
  - 端末：`device-gateway` が自分で確かめた証明書の中間 CA から
  - 管理者：確かめたセッションから。URL や本文のテナントの ID は使わない
  - 流れの中：`device-gateway` だけが書ける MSK の見出しから
- **TLS を自分で終える**：手前の部品が付けた HTTP の見出しで、証明書を受け取らない。
- **DB**：`withTenant(ctx, fn)` の中でだけ問い合わせられる。トランザクションごとに `SET LOCAL` でテナントを入れ、FORCE RLS が確かめる。入っていなければ 0 行になる。
- **記録の検索、S3 の場所、キャッシュの鍵**も、`TenantContext` を受け取る関数からだけ組み立てる。
- **全テナントを回す処理**（保持の削除など）は、テナントの一覧から 1 つずつ `TenantContext` を作る専用の入口（`forEachTenant`）を通す。HTTP の処理からは呼べない。
- `correlator` の Rust の核は、Netskope と同じ型を使う。

## Consequences

- 良くなること：
  - 取り違えを、型・実行の時・DB の 3 か所で止める
  - 決め方が 1 つの表に集まる
- 引き受けるコスト：
  - Rust のように、コンパイルだけでは守りきれない。lint と実行の時の確かめを足す
  - 集計の処理が、テナントごとの繰り返しになり遅くなる

## Confirmation

- 性質（PROP-TEN-001）：2 つ以上のテナントを混ぜた列で、記録・検索・命令・書き出しが混ざらない
- `as` で作った偽の `TenantContext` が、実行の時に落ちる
- `SET LOCAL` を忘れた問い合わせが 0 行を返す
- lint：`withTenant` の外の DB の接続と、`tenant_id` の文字列を受け取る公開の関数を落とす
