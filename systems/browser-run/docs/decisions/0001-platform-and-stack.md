---
status: proposed
date: 2026-12-23
---

# ADR-0001: コントロールプレーンは共通の AWS 基盤、ブラウザは東京のベアメタルに置く

## Context

ブラウザを貸すサービスには、性質の違う 2 つの部分がある。

- **コントロールプレーン**：テナント、API キー、セッションの台帳、使用量、管理画面。他の題材と同じ形で足りる。
- **ブラウザの面**：信頼できないページを開く Chromium を同時に千以上動かす。[ADR-0002](0002-microvm-isolation-and-threat-model.md) は、セッションごとの microVM を求める。microVM は KVM を使うので、KVM を使えるサーバーが必要である。

確認したこと（2026-12-23）。

- AWS は、M7i・M8i・C8i・R8i などの仮想の EC2 で入れ子の仮想化を使える。追加の料金はない。性能と遅れに敏感な用途では、ベアメタルとの比較を勧めている（[AWS の文書](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/amazon-ec2-nested-virtualization.html)）。
- Firecracker の文書は、本番のホストにベアメタルを勧め、入れ子の仮想化の上は十分に試験していないと書いている（[prod-host-setup](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md)）。
- 東京の Linux のオンデマンドの価格は、`m7i.metal-24xl`（96 vCPU、384 GiB）が 6.250 USD/時、`m8i.24xlarge`（96 vCPU、384 GiB）が 6.562 USD/時。vCPU あたりの価格は、ベアメタルと仮想でほぼ同じである（AWS の価格の公開データ）。

また、リポジトリ共通の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) は、題材の核に本家の実装を使うことを禁じる。何が核で、何が第三者の部品かを先に決める必要がある。

## Options

1. **コントロールプレーンは AWS 東京の共通基盤、ブラウザの面は EC2 のベアメタルに Firecracker**
2. ブラウザの面を、入れ子の仮想化を使う仮想の EC2 に置く
3. ブラウザの面を Fargate か Lambda に置く
4. ブラウザの面を、借りたデータセンターの自前のサーバーに置く
5. 本家と同じ事業者のコンテナの製品に置く

## Decision

1 を採用する。2 は小さな環境（開発、検証）で使う。4 は S3 で比べ直す。

### 置き場所と言語

| 部分 | 決めたこと |
| --- | --- |
| コントロールプレーン | TypeScript（Hono、Zod）を ECS Fargate に置く。Aurora PostgreSQL 18（RLS）、ElastiCache（Valkey）、SQS、S3、KMS。Terraform で作る |
| ブラウザのホスト | EC2 `m7i.metal-24xl` を 3 つの AZ に置く。Firecracker と jailer。SMT・KSM・swap を切る（Firecracker の文書の勧め） |
| 自前のデータプレーン | Rust（`tokio`、`hyper`、`rustls`）。`host-agent`・`guest-agent`・`cdp-gateway`・`egress-proxy`・`live-view` |
| ブラウザ | Chromium の公開の stable を改造せずに使う |

### コアと第三者の部品の分け方

| 区分 | もの | 扱い |
| --- | --- | --- |
| **核（自前で作る）** | 貸し出し、隔離の組み立て、プール、CDP の中継と許可リスト、ライブビューと操作権、記録、送信先の制御、クロール、計測 | 本家の実装・コード・製品を使わない |
| **第三者の部品** | Chromium | 本家の運営者とは別の組織（The Chromium Projects、Google ほか）が作る。この題材の問いは「ブラウザをどう作るか」ではなく「信頼できないブラウザをどう貸すか」なので、核ではない |
| **第三者の部品** | Firecracker（AWS のオープンソース）、`rrweb`（記録の形式）、OS、AWS のサービス | 汎用部品として使う |
| **使わない** | 本家の運営者の製品（Workers、Durable Objects、Containers、workerd、R2、D1、Queues、Kitesurf など）、本家が配る Puppeteer・Playwright の派生 | コアにも依存にも使わない |

Chromium を第三者の部品にする判断は、この題材だけのものである。ブラウザそのものをコアとする題材では、同じ判断はできない。以前に検討した「Chrome」の題材は、ブラウザが核だったので取り下げた。本家が 2026 年に出した自前のエンジン（Kitesurf）も、この題材では作らない（[intent.md](../intent.md) の Non-goals）。

### 採用しなかった理由

- 2 は、1 台を小さくできるが、AWS も Firecracker も本番ではベアメタルの検討を勧めている。価格の差もない。
- 3 は、KVM を利用者に渡さない。隔離を事業者に任せる形になり、VM の寿命・ネットワーク・計測を自分で決められない。
- 4 は、S1 の台数（15 台）では、運用の人手に見合わない。
- 5 は、ADR-0007 に反する。

## Consequences

- 良くなること：
  - コントロールプレーンは、他の題材の設計（RLS、outbox、フラグ、監査ログ）をそのまま使える。
  - ホストの OS、ネットワーク、VM の寿命をすべて自分で決められる。
- 引き受けるコスト：
  - ベアメタルは起動が遅い（分の単位。時間は `microvm-density-poc` で測る）。急な増加は、台数の余りで受ける。
  - S1 では台数の余りが大きく、ブラウザ時間あたりの費用が本家の公開の価格を上回る（[architecture/README.md](../architecture/README.md) の 2.1 節。PM の P1）。
  - `m7i.metal-24xl` を東京の 3 つの AZ で必要な数だけ確保できるかは、未検証である。

## Confirmation

- `microvm-density-poc`：1 台に 150 の VM を置き、実際のページで CPU とメモリと遅れを測る。150 に届かなければ台数と費用を見直す。
- 依存関係の一覧（SBOM）に、本家の運営者の製品と派生の部品がないことを CI で確認する。
- 入れ子の仮想化の環境とベアメタルで、同じ隔離の試験が通る。
