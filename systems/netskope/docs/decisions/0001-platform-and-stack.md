---
status: proposed
date: 2026-12-21
---

# ADR-0001: コントロールプレーンは共通の基盤、データプレーンは自前の PoP に置く

## Context

rebuilds の他の題材で、次の基盤を決めている。

- AWS（東京、DR は大阪。ECS Fargate、Aurora PostgreSQL 18、ElastiCache Valkey、SQS・SNS、S3・CloudFront）
- TypeScript（Hono＋Zod）
- Terraform、OpenTelemetry、AWS AppConfig のフィーチャーフラグ、トランクベース開発
- FORCE RLS と `SET LOCAL`、UUIDv7、transactional outbox

この題材は、性質の違う 2 つの部分に分かれる。

- **コントロールプレーン（control plane）**：管理画面、ポリシーの編集とバージョン、ID の取り込み（SCIM）、アプリのカタログ、ログの保管と検索、SIEM への書き出し。ほかの題材と同じ業務のアプリケーションである。
- **データプレーン（data plane）**：社員の Web と SaaS の通信を、すべていったん受けて中身を調べ、ポリシーを適用して送り出す。S1 で最大 25 Gbps、7 万件/秒の HTTP のトランザクションを、追加遅延 p99 20ms（NFR-001）で通す。止まると、顧客の会社の社員がインターネットを使えなくなる（[ADR-0004](0004-fail-open-and-fail-closed.md)）。

データプレーンの量は、費用の構造を決める。プロキシは、利用者への応答（ダウンロード）をすべて自分から送り出す。S1 の 1 PB/月をパブリッククラウドから送り出すと、データ転送の料金だけで月 数万 USD になる（[architecture/README.md](../architecture/README.md) の 2.1 節。単価は**未検証**）。本家は、自社の機器と自社が借りたデータセンターで、すべての場所にすべての機能を置く（bare metal、single-pass。[architecture/README.md](../architecture/README.md) の 1.4 節）。

## Options

データプレーンの置き場所：

1. **パブリッククラウド（AWS の東京と大阪リージョン）の EC2**
2. **自社で借りるデータセンター（コロケーション）の自前のサーバー**。コントロールプレーンとは専用線（Direct Connect）でつなぐ
3. 1 で始め、S2 で 2 に移る

コントロールプレーン：

- a. **共通の基盤（AWS 東京、TypeScript、Aurora）を引き継ぐ**
- b. データプレーンと同じ場所と言語にそろえる

## Decision

2 と a を採用する。

| 部分 | 置き場所 | 言語・実行基盤 |
| --- | --- | --- |
| コントロールプレーン（`admin-api`、`policy-service`、`identity-sync`、`catalog-service`、`log-query`、`siem-export`、Worker） | AWS 東京（DR は大阪） | TypeScript、Fargate、Aurora、MSK |
| データプレーン（`tunnel-gw`、`inline-proxy`、`pop-keyservice`、`pop-agent`、`log-spool`） | 東京と大阪の PoP（コロケーション） | Rust（[ADR-0002](0002-data-plane-proxy-in-rust.md)）、自前のサーバー |
| 検査エンジン（マルウェアの検査、ML の分類器） | PoP の中の別のプロセス | 提供者の SDK（[ADR-0009](0009-inspection-engines-boundary.md)） |

- PoP は、どの PoP もすべての機能を持つ（ある機能のために別の PoP へ回さない）。S1 は東京と大阪に 1 つずつ置き、どちらも全体の最大の流量を 1 つで受けられる大きさにする。
- PoP の送信元 IP は、自前の AS 番号と IP アドレスのブロックから出す。テナント専用送信元 IP（[ADR-0003](0003-steering-tunnel-and-pop-selection.md)）と、SaaS との直接接続（peering）のために必要である。
- データプレーンは、コントロールプレーンが止まっても、最後に受け取ったポリシー・証明書・ID の対応で動き続ける。コントロールプレーンに、通信の 1 件ごとの問い合わせをしない（[ADR-0004](0004-fail-open-and-fail-closed.md)、[ADR-0006](0006-policy-model-and-compilation.md)）。
- TypeScript と Rust の間の契約（コンパイルしたポリシーバンドル、イベントの形式、PoP の設定）は Protocol Buffers で 1 か所に書き、両方の型を生成する。
- Rust のサービスはデータプレーンの 5 つに限る。新しい Rust のサービスは ADR を要する。

### 他の案を選ばなかった理由

- **1（クラウド）**：始めるのは速いが、データ転送の料金が S1 で売上の大きな割合になる見込みである。テナント専用の IP を自前のブロックから出しにくく、SaaS との直接接続も選べない。CPU と NIC の選び方（TLS の処理の多さ）にも制約がある。
- **3（クラウドで始めて移る）**：PoP の運用（機器、回線、BGP）を後から学ぶことになり、移るときに IP が変わる。顧客の SaaS の許可リスト（送信元 IP）を作り直させることになる。
- **b**：管理画面や検索まで Rust で書くと、他の題材とツールがそろわず、エージェントの検証の型を使い回せない。

## Consequences

- 良くなること：
  - データ転送の費用を、回線の契約（帯域の単価）に変えられる。
  - テナント専用の IP と、SaaS との直接接続を自分で持てる。
  - コントロールプレーンは、他の題材と同じツールでエージェントと人が検証できる。
- 引き受けるコスト：
  - 機器の調達、ラックと電源、回線、BGP、機器の故障の対応という、他の題材にない運用を持つ（infrastructure、pop-and-network の領域）。小さなチームには重い。
  - PoP を追加するたびに、機器の手配の時間（数か月）がかかる。S2 の海外の PoP は早めに手配する。
  - 費用の見積もりの単価（回線、コロケーション、機器）は**未検証**。E2 の前の `pop-cost-poc` で見積もりを取る。

## Confirmation

- 依存関係の検査（CI）：本家のコード・SDK・公開のライブラリを依存で禁止する。データプレーンの crate の依存を許可リストに限る。
- 試験：コントロールプレーンを止めた状態で、PoP が 24 時間、ポリシーを変えずに通信を通し続けることを障害注入で確認する（[quality.md](../quality.md)）。
- Rust のサービスの数をレビューで 5 つに保つ。
