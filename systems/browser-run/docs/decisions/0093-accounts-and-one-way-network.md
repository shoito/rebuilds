---
status: proposed
date: 2026-12-23
---

# ADR-0093: ホストを別のアカウントに置き、信頼する側からだけつなぐ

## Context

[ADR-0002](0002-microvm-isolation-and-threat-model.md) の表は、VM からホストへ抜けられた段 3 で「ホストから届くのは `fleet-api` と `egress-proxy` だけ」とした。[ADR-0006](0006-egress-proxy-and-ssrf.md) は、`egress-proxy` を、内部への経路を持たない専用の VPC に置くとした。これを、AWS のアカウントとネットワークの構成に落とす。

ホストには、ほかにも出入りするものがある：CDP の中継、計測、ログ、ダウンロードしたファイル、VM のイメージ。1 つずつホストから外へ経路を追加すると、段 3 で届く先が増える。

## Options

1. **ホストと送信を別のアカウントに置き、ホストから始める通信を 2 つに限る。ほかは信頼する側が取りに行く**
2. 1 つの本番のアカウントの中で、VPC だけを分ける
3. ホストに S3・CloudWatch・ECR などの VPC エンドポイントを与える

## Decision

1 を採用する。

### アカウント

| アカウント | 中身 |
| --- | --- |
| `management`・`security`・`log-archive`・`shared` | 他の題材と同じ（[Auth0 の ADR-0057](../../../auth0/docs/decisions/0057-accounts-network-and-path-separation.md)）。`security` に、証拠のコピーを置く隔離した場所を持つ |
| `dev`・`staging` | 開発と検証。合成のデータだけ |
| `prod` | コントロールプレーンと中継の面（`cdp-gateway`、`live-view`）、Aurora、S3、SQS |
| `vault-prod` | `secret-vault` と `bot-signer`、その KMS の鍵。`prod` からは PrivateLink の API だけ |
| `browser-prod` | ホストの VPC。インターネットへの経路を持たない |
| `egress-prod` | `egress-proxy` の VPC。インターネットへ出る。`prod`・`vault-prod` への経路を持たない |
| `watch` | 監視（[ADR-0100](0100-independent-watch-and-session-canaries.md)）。主は大阪 |

### ネットワークの向き

| 始める側 | 相手 | 経路 | 用途 |
| --- | --- | --- | --- |
| ホスト | `fleet-api` | PrivateLink | 参加、報告、ハートビート、絞ったログ |
| ホスト | `egress-proxy` | VPC の間の接続。`egress-proxy` のポートだけ | VM の通信 |
| `session-service`（`prod`） | ホスト | VPC の間の接続。`host-agent` の命令のポートだけ | 割り当て、方針の更新、閉じる命令（[ADR-0027](0027-fleet-api-direction-and-host-loss.md)） |
| `prod` の中継のサブネットとファイルの部品 | ホスト | 同上 | CDP、画面、ファイルの取り出しと差し入れ（[ADR-0056](0056-file-service-and-quarantine-before-delivery.md)） |
| `prod` の計測のサブネット | ホスト | VPC の間の接続。計測用のポートだけ | 指標の収集 |
| `robots-fetcher`（`prod`） | `egress-proxy` | VPC の間の接続。`egress-proxy` のポートだけ | robots.txt とサイトマップの読み取り（[ADR-0075](0075-robots-interpretation-and-usage-preferences.md)） |

- ホストから `prod` へ届く経路は PrivateLink だけ。`browser-prod` の経路表に `prod` を入れるが、セキュリティグループは、`prod` の側から始まる接続だけを許す。
- ホストから S3・ECR・KMS・CloudWatch への経路を作らない。VM の部品（カーネル、イメージ、Chromium）は、ホストの AMI にすべて入れる。ファイルと記録は、`prod` の側が取りに行き、S3 に置く。
- ホストのインスタンスの役割には、権限を 1 つも付けない。
- `egress-prod` から `browser-prod` と `prod` へ始める接続も作らない。`egress-proxy` の管理のプロセスは、AWS の公開の口だけを使う（[ADR-0051](0051-egress-proxy-process-split-and-resolver.md)）。
- 組織の規則（SCP）で、東京と大阪の外にリソースを作れないようにする。

### 採用しなかった理由

- 2 は、1 つの IAM の誤りで境界が消える。経路の誤りも、同じ VPC の接続設定の中で起きる。
- 3 は、作るのが最も簡単で、多くの例がある。だが、段 3 の相手に、AWS の API へつながる口を渡す。S3 のエンドポイントは、持ち出しの経路にもなる。

## Consequences

- 良くなること：段 3 の表の行がネットワークの設定で確認できる。ホストの資格情報を盗んでも、使える AWS の権限がない。
- 引き受けるコスト：
  - AMI が大きくなり、部品 1 つの修正でも、AMI を作り直して入れ替える。
  - ファイルとログの取り出しを、`prod` の側に作る必要がある。
  - アカウントと、Terraform の状態が増える。

## Confirmation

- PROP-INF-001：経路表・セキュリティグループ・エンドポイントの方針から届く先を計算し、`browser-prod` から始まる経路が、上の表の 2 つだけである。Terraform の差分ごとに確認する。
- `breakout-suite` に、ホストの root から届く先を調べる試験を入れる。
- ホストの役割に権限が付いたら、CI と毎日の確認で落とす。
