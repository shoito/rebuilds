---
status: proposed
date: 2026-12-23
---

# ADR-0001: 共通の基盤に載せ、暗号の処理は端末の Rust の 1 つのコアに閉じる

## Context

この題材は、サーバーが中身を読めないパスワード管理である。ほかの題材と違い、重要な処理（鍵の導出、暗号化、共有の鍵の確認、競合の統合、入力先の判定）は、すべて利用者の端末で動く。サーバーは、暗号文を預かって配る。

端末の種類は、Web、ブラウザの拡張、iOS、Android の 4 つである。同じ暗号の形式を 4 回書くと、1 つの書き間違いで「ある端末だけ読めない」「ある端末だけ検査が弱い」が起きる。

rebuilds のほかの題材では、AWS 東京（DR は大阪）、TypeScript、Aurora PostgreSQL、Terraform、OpenTelemetry、AppConfig を共通の基盤にしている（[Auth0 の ADR-0001](../../../auth0/docs/decisions/0001-platform-and-stack.md)）。

本家のサーバーとクライアントのソースは公開されている（[LICENSE_FAQ](https://github.com/bitwarden/server/blob/main/LICENSE_FAQ.md)、2026-12-23 に確認）。リポジトリ共通の ADR-0007 により、コアに使わない。

## Options

端末のコア：

1. **Rust の 1 つのコア（`vault-core`）を、Web と拡張には WebAssembly、iOS と Android にはネイティブのライブラリとして入れる**
2. 端末ごとに、その言語の標準暗号の API で書く
3. TypeScript の 1 つのコアを、スマートフォンでも WebView で動かす

サーバー：

- a. **共通の基盤（TypeScript、Fargate、Aurora）。ログインの鍵を持つ部品だけ Rust で別のアカウントに置く**
- b. すべてを Rust にする

## Decision

1 と a を採用する。

| 部分 | 言語と置き場所 | 持つもの |
| --- | --- | --- |
| `vault-core` | Rust。端末の中 | 鍵の導出と包み（`vault-crypto`）、暗号文の形式（`vault-format`）、同期と統合（`vault-sync`）、入力先の判定（`origin-match`）、取り込みと書き出し（`vault-port`） |
| Web・拡張の画面 | TypeScript | 画面だけ。鍵の値を JavaScript の変数に出さない（例外の候補が 1 つある。下の注記） |
| iOS・Android の画面 | Swift・Kotlin | 画面と、OS の鍵の保管・自動入力の口 |
| `account-api`・`sync-api`・`org-api`・Worker | TypeScript（Hono＋Zod）。AWS 東京 | 暗号文、バージョン番号、組織の名簿、監査の記録 |
| `login-keyservice` | Rust。別の AWS アカウント（`login-keys`） | ログインの計算に使う秘密（[ADR-0003](0003-login-with-opaque-and-kdf.md)） |
| Web のクライアントの配布 | 別の AWS アカウント（`client-release`）の静的な配信 | 署名した成果物だけ（[ADR-0009](0009-client-integrity-and-distribution.md)） |

- **暗号を自作しない。** 使うのは公開の標準（RFC、NIST、W3C、FIDO）と、広く使われる汎用のライブラリだけにする。候補は RustCrypto の `argon2`・`aes-gcm`・`hkdf`、`opaque-ke`、`hpke` の実装、`ed25519-dalek`、`coset`。採否は E2 の前の `crypto-library-review` で、保守、監査の記録、WebAssembly での動き、定数時間の扱いを見て決める。`opaque-ke` は RFC 9807 を実装し、2021-06 に NCC Group の監査を受けた旨が README にある（[facebook/opaque-ke](https://github.com/facebook/opaque-ke)、2026-12-23 に確認）。
- **独立した暗号のレビューを実装の受け入れの条件にする。** ADR-0002〜0006 の組み合わせ方は、この題材の設計である。部品が標準でも、組み合わせの誤りは起きる。社外の専門家のレビューが終わるまで、E2・E3・E8・E9 の実装を受け入れない（[quality.md](../quality.md) の 2.1 節）。
- **本家の SDK・暗号のライブラリ・画面のコードを、依存にも手本のコピーにもしない。** 公開の白書とヘルプは、事実の出典としてだけ使う。
- 2 は、4 つの実装の食い違いを試験で埋め続けることになる。
- 3 は、スマートフォンの自動入力の拡張（メモリの上限が厳しい）で WebView を動かせない見込みで、OS の鍵の保管とも遠い。
- b は、画面を持たない業務の API まで共通の型から外れる。

> 2026-12-23 の注記：「鍵を JavaScript に出さない」の例外になりうるのは、背後のページが途中で止まるブラウザでの `storage.session` だけである（[ADR-0046](0046-extension-key-holding-context.md)）。使うには、PoC の結果と、暗号担当の承認、外部のレビュー（[crypto-core.md](../architecture/crypto-core.md) の 7.1 節）が必要である。今は、使うと決めていない。

## Consequences

- 良くなること：
  - 暗号の形式と検査が 1 か所にあり、テストベクトルも 1 組で済む。
  - サーバーのコードに、中身を復号する経路がそもそもない。
- 引き受けるコスト：
  - WebAssembly の中の秘密は、メモリの消去を完全には保証できない（[ADR-0010](0010-unlocked-state-and-lock.md)）。
  - Rust のコアと 3 つの画面の言語の境界（バインディング）の保守が必要である。
  - 外部暗号のレビューの費用と待ちが入る。費用は見積もりを取るまで**未検証**。

## Confirmation

- 依存関係の検査：本家の組織が公開したパッケージが、依存関係の一覧に入ったら CI で落とす。`vault-core` の外での暗号の API の呼び出しを lint で落とす。
- テストベクトル：同じベクトルを 4 つの端末の成果物で流し、結果が一致する。
- レビューの記録：`crypto-review` の報告書と指摘の対応を開発リポジトリに残す。
