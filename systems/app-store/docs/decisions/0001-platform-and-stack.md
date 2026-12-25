---
status: proposed
date: 2026-12-23
---

# ADR-0001: 基盤と技術の選び方

## Context

rebuilds の他の題材で、次の基盤を決めている。AWS（東京、DR は大阪。ECS Fargate、Aurora PostgreSQL 18、ElastiCache Valkey、SQS・SNS、S3・CloudFront）、TypeScript（Hono＋Zod）、Terraform、OpenTelemetry、AWS AppConfig のフラグ、FORCE RLS と `SET LOCAL`、UUIDv7、transactional outbox である。

この題材には、性質の違う 4 つのジョブがある。

- **業務のアプリケーション**：開発者の登録、審査待ち行列、購入、定期購入、台帳、支払い。他の題材と同じ形で作れる。
- **信用しない実行ファイルの処理**：第三者が作ったアプリを開き、調べ、端末の種類ごとに分け、差分を作る。壊れたファイルと悪意のあるファイルが毎日来る。
- **署名**：ストアの署名鍵が漏れれば、何でも「審査を通ったアプリ」に表示できる。
- **大きな配信**：S1 で月 約 37 PB、最大 約 1 Tbps を配る（[architecture/README.md](../architecture/README.md) の 2 節の想定）。

端末側でも、署名・差分・停止リストを確認するコードが必要である。サーバー側と端末側で確認方法が食い違うと、正しいアプリが入らないか、偽のアプリが入る。

## Options

1. **共通の基盤を引き継ぎ、信用しないファイルの処理と、端末と共有する検証だけを Rust で書く**
2. すべてを TypeScript で書く
3. すべてを Rust で書く

## Decision

1 を採用する。

| 部分 | 言語・実行基盤 |
| --- | --- |
| `developer-portal`、`review-service`、`enforcement-service`、`commerce-service`、`ledger-service`、`storefront-api`、`search-service`、Worker | TypeScript、Fargate |
| `package-processor`（検査、バリアントの作成、チャンクの分割） | Rust。ネットワークを持たない使い捨ての隔離した環境で動かす |
| `crates/store-verify`（マニフェスト・署名・停止リスト・領収の検証） | Rust。サーバーの試験と端末のクライアントが同じ crate を使う |
| `signing-service` | 別の AWS アカウント（`signing-prod`）の KMS と HSM。小さな Rust のサービス |
| 動的な検査 | 隔離したアカウントの実機とエミュレーターのグループ |
| 配信 | S3 を原本にし、CDN を 2 社以上使う（[ADR-0006](0006-variant-delta-and-staged-distribution.md)） |

- Aurora は 3 つのクラスタに分ける。`catalog`（開発者、アプリ、審査、措置）、`commerce`（購入、権利、定期購入）、`ledger`（台帳、支払い）。間は outbox でつなぐ。
- 審査と購入を別のクラスタにするのは、審査の負荷や移行の失敗で購入を止めないためである。
- 決済プロバイダー、本人確認の提供者、マルウェア検査の供給はアダプターの後ろに置く。カード番号には触れない（[メルカリの ADR-0005](../../../mercari/docs/decisions/0005-payments-via-providers-and-capture-at-purchase.md) の形）。
- 本家とその運営者の製品・SDK・ライブラリ・検査のデータを使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。端末の OS は設計しない。OS に求めることは [architecture/README.md](../architecture/README.md) の 1.5 節の契約に書く。

### 他の案を選ばなかった理由

- **2**：第三者の実行ファイルの解析は、メモリの安全と時間・大きさの上限が必要である。端末のクライアントと検証のコードを共有できない。
- **3**：審査画面や台帳まで Rust にすると、他の題材のツールと試験の型を使い回せない。

## Consequences

- 良くなること：
  - 検証の規則が 1 つの crate に集まり、サーバーと端末の食い違いを試験で見つけられる。
  - 信用しないファイルを開く部品が、鍵にも本番の DB にも届かない。
- 引き受けるコスト：
  - 言語が 2 つになる。Rust を書くのは、上の 3 つ（`package-processor`、`store-verify`、`signing-service`）に限る。
  - クラスタの間は数秒遅れる。購入と権利は同じクラスタに置き、遅れを利用者に表示しない。

## Confirmation

- 依存関係の検査（CI）：本家の SDK・ライブラリを禁止リストで落とす。
- `package-processor` の環境から、外部のネットワーク・KMS・Aurora に届かないことを CI と毎週の試験で確認する。
- テストベクトル（正しい・壊れた・偽のマニフェストと署名）を、サーバーと端末の両方のビルドの `store-verify` に流し、結果が一致する。
