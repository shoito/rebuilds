---
status: proposed
date: 2026-12-23
---

# ADR-0095: AWS のアカウントの分け方と、アカウントをまたぐ経路

## Context

[ADR-0001](0001-platform-and-stack.md) と [ADR-0003](0003-trust-chain-and-key-custody.md) は、署名を別のアカウント `signing-prod` に置き、動的な検査を隔離したアカウントに置くと決めた。残りのアカウントと、アカウントの間に開けてよい経路は決めていない。

この題材には、ほかの題材より危険な隣り合わせがある。

- **他人の作った、悪意のありうるプログラム**を毎日 1,000 件動かす。
- **全端末が信じる署名鍵**を持つ。
- カード番号は持たないが、誰が何を買ったかと、開発者の銀行口座を持つ。

1 つの侵害が、次の場所へ歩いて行けない形にする。

## Options

1. **危険の種類ごとにアカウントを分け、間の経路を一覧で決める**
2. 本番を 1 つにし、署名だけを分ける
3. サービスごとにアカウントを分ける

## Decision

1 を採用する。組織の構成（管理、セキュリティ、ログの保管、共有）は [Coinbase の ADR-0071](../../../coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) を引き継ぐ。

| アカウント | 中身 |
| --- | --- |
| `management`、`security`、`log-archive`、`shared` | 引き継ぐ形のとおり。`security` に、承認と署名の照合を置く（[ADR-0096](0096-operator-access-and-audit-log.md)） |
| `prod` | ストアのサービス、3 つの Aurora、Valkey（検索用と、届いた数用の 2 つ）、OpenSearch、公開のバンドルの S3 |
| `signing-prod` | HSM、KMS、`signing-service`、署名の記録と名簿の専用の Aurora。東京と大阪 |
| `analysis-prod` | 提出を受ける S3（隔離領域）、`package-processor`（[ADR-0022](0022-single-use-analysis-sandboxes.md)） |
| `dynamic-analysis` | 動的な検査のエミュレーターと実機の群（同上） |
| `watch` | 監視用端末、合成監視、ハートビートの受け手（[ADR-0097](0097-independent-watch-account.md)） |
| `dev`、`staging`、`signing-nonprod`、`analysis-nonprod` | 開発と検証。試験のルートと鍵は、本番の端末が信じないもの |

アカウントをまたぐ経路は、次の表のものだけにする（DT-OPS-001）。表にない経路は、SCP とリソースのポリシーで拒否する。

| 行 | から | へ | 中身 | 向きの約束 |
| --- | --- | --- | --- | --- |
| 1 | 開発者の端末 | `analysis-prod` の隔離領域 | 提出のバンドル | 期限 1 時間の署名付きの URL で書くだけ。読めない |
| 2 | `prod` | `analysis-prod`、`dynamic-analysis` | 「このバンドルを調べよ」の合図 | 待ち行列。提出の ID とハッシュだけ |
| 3 | `analysis-prod`、`dynamic-analysis` | `prod` | 所見、ハッシュ、作ったチャンク（`dynamic-analysis` は所見だけ） | 待ち行列と、書くだけの S3。`prod` は形を検査し、ファイルを開かない。所見の署名鍵（`findings-attestor`）は `analysis-prod` の KMS に置き、バンドルを開くタスクから届かない |
| 4 | `prod` | `signing-prod` | 署名の依頼（提出・措置・取引・証明書の申請の ID） | PrivateLink の 1 つの API。呼べるのは `review-service`・`enforcement-service`・`commerce-service`・`developer-portal` のロールだけで、役割ごとに使える鍵の用途が 1 つ |
| 5 | `signing-prod` | `prod` | 承認の記録とハッシュの読み取り | `catalog` の読み出しの専用のビューだけ |
| 6 | `signing-prod` | `prod` の S3 | 署名したマニフェスト・停止リスト | 書くだけ。上書きできない |
| 7 | すべて | `log-archive` | 監査とログ | 書くだけ。消せない |
| 8 | すべて | `watch` | ハートビート | 待ち行列に送るだけ |
| 9 | `log-archive` | `security` | 照合の入力 | 読むだけ |

- `analysis-prod` から `signing-prod`・`log-archive` の読み取り・インターネットへの経路はない。`dynamic-analysis` だけは、記録する出口を通して外と通信する（ADR-0022）。**`prod` のネットワークは通さない。**
- `prod` から外へ出てよいのは、決済、本人確認、銀行、プッシュ、開発者への通知の 5 つの Worker だけ。名前の許可リストを通す。開発者への通知は宛先が自由なので、別のサブネットと IP に分け、内側の番号への通信を拒否する（[Stripe の ADR-0025](../../../stripe/docs/decisions/0025-webhook-signing-and-isolated-delivery.md)）。
- 使うリージョンは東京と大阪だけ。

### 他の案を選ばなかった理由

- **2**：悪い提出が解析の環境を抜けると、購入の DB と同じアカウントにいる。
- **3**：20 の領域の数だけ、outbox と権限がアカウントをまたぐ。S1 の人数では守り切れず、例外が増える。

## Consequences

- 良くなること：
  - 解析の環境が破られても、届くのは所見の待ち行列だけである。偽の所見は書けるが、承認と署名には人の決定の行が必要である（新しいアプリ）。
- 引き受けるコスト：
  - **リスクの低い更新の自動承認**は所見だけで決まる。解析の環境の侵害で、偽の所見から自動承認が通りうる。所見に、隔離領域のハッシュと、処理した環境の使い捨ての番号を付け、10% の見直しは別の時期に作った環境でやり直す。
  - 経路 5 の DB の行だけでは署名しない。必要な証拠は [ADR-0033](0033-signing-evidence-and-daily-ledger.md) の DT-KEY-003 が決め、名簿は `signing-prod` の中に持つ。自動承認には人の署名がなく、`review-service` への侵入が残る危険になる。

## Confirmation

- 表駆動：DT-OPS-001 の各行が通り、表にない組（アカウント × アカウント）が拒否されることを、CI の IAM の検査と、毎週の本番のテストで確認する（PROP-OPS-001）。
- 外部のペンテスト（E18）の範囲に、`analysis-prod` からの脱出を入れる。
