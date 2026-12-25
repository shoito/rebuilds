---
status: proposed
date: 2026-12-21
---

# ADR-0074: AWS のアカウントを分け、PoP とは専用線と予備の VPN でつなぐ

## Context

コントロールプレーンは AWS 東京（DR は大阪）に置き、データプレーンは東京と大阪のコロケーションの PoP に置く（[ADR-0001](0001-platform-and-stack.md)）。PoP と AWS は専用線でつなぐ（[architecture/README.md](../architecture/README.md) の 2 節）。決めることは次のとおり。

- AWS のアカウントの分け方。特に、バンドルの署名鍵を置く境界のアカウント（[ADR-0006](0006-policy-model-and-compilation.md)、[ADR-0013](0013-agent-boundaries.md)、roadmap の `bundle-signing-boundary`）と、監視用アカウント。
- PoP と AWS の間の経路と、その経路が切れたときの予備。
- 日本国外にデータを書かないこと（NFR-014）を、アカウントの段階で止める方法。

PoP からコントロールプレーンへ流れるものは、イベント（1 日 10 億件、圧縮で約 150 GB）、バンドルの取得、計測、`pop-agent` の報告である。コントロールプレーンから PoP へは、バンドルの通知とラップ済みの鍵（[ADR-0062](0062-pop-tenant-data-keys-dual-wrap.md)）が流れる。

## Options

アカウント：

1. 本番を 1 つのアカウントにまとめる
2. **用途と鍵の境界で分ける（Coinbase の [ADR-0071](../../../coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) の形）。バンドル署名の境界を別のアカウントにする**

PoP との経路：

- a. インターネットの上の VPN だけ
- b. **各 PoP から専用線を 2 本（10 Gbps ずつ、別の接続場所）、Direct Connect Gateway から東京と大阪の Transit Gateway へ。予備に、インターネットの上の Site-to-Site VPN を各 PoP に置く**

## Decision

2 と b を採用する。

### アカウント

| アカウント | 中身 | 誰が入れるか |
| --- | --- | --- |
| `management` | Organizations、SCP、Identity Center | セキュリティの 2 人 |
| `security`・`log-archive` | CloudTrail、Config、GuardDuty の集約、監査の記録 | セキュリティ |
| `shared` | ECR（東京と大阪へコピーする）、CI の起点、Grafana | Dev、Ops |
| `dev`・`staging` | 開発と検証。ローカルの PoP の組（[quality.md](../quality.md) の 2.4 節）、試験の署名鍵 | Dev、QA、エージェント（`staging` は読むだけ） |
| `prod` | コントロールプレーン（Fargate、Aurora、MSK、S3、ログの検索）。東京と大阪リージョン | Ops（期限付きの権限） |
| `signing-prod` | バンドルの署名鍵（KMS の非対称鍵、東京と大阪にコピーする）と、署名の依頼を受ける小さなサービス | 署名の承認者（人）。`prod` からは署名の依頼の API だけ |
| `signing-nonprod` | 試験の署名鍵 | Dev、QA |
| `watch` | 監視用端末の集約、監視用テナントの確認、外からのハートビート（主は大阪） | Ops |
| `identity` | 端末の発行の中間 CA の KMS の鍵（テナントごと） | `identity-sync` のタスクロールの `Sign` だけ（[ADR-0054](0054-device-certificate-lifecycle.md)） |
| `pop-mgmt` | PoP の管理ネットワークの踏み台、SSH の CA、ディスクの解錠の配り手、BMC への経路 | 運用者の JIT（[ADR-0068](0068-pop-hardware-protection-and-operator-access.md)） |

- 人の権限は期限付きの割り当てだけ（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。AI エージェントは `prod`・`signing-*`・`watch` と PoP の管理ネットワークに経路を持たない（[ADR-0013](0013-agent-boundaries.md)）。
- SCP：東京（ap-northeast-1）と大阪（ap-northeast-3）の外のリージョンでのリソースの作成と書き込みを、グローバルなサービスの必要な分を除いて禁止する（NFR-014、roadmap の `aws-accounts-and-network`）。

### バンドル署名の境界

- `signing-prod` に、バンドルの署名鍵と、署名の依頼を確認する `bundle-signer` を置く。何を確認してから署名するか（テナントのポリシーバンドルは、テナントの管理者の再認証の応答と再翻訳の一致。カタログと分類のバンドルは本システムの 2 人の承認）は [ADR-0034](0034-bundle-signing-sequence-and-distribution.md) が決める。この ADR は保存先（アカウント、経路、鍵の置き場所）だけを持つ。
- `prod` から `signing-prod` へは、PrivateLink の署名の依頼の API だけが届く。依頼を出せるのは `policy-service`・`catalog-service`・`identity-sync`（ID の差分。[ADR-0053](0053-scim-intake-and-identity-delta.md)）の役割だけで、エージェントの資格情報では依頼を作れない。
- 署名鍵は KMS の非対称鍵（ECDSA P-256）で、東京を主、大阪に複製を置く（同じ鍵マテリアル。[ADR-0075](0075-osaka-dr-for-control-plane.md)）。鍵はバンドルの種類ごとに分ける（ポリシーと共通バンドルの鍵、ID の差分の鍵、脅威情報の高速経路の鍵 `threat-fastpath`。[ADR-0070](0070-key-inventory-and-rotation.md)、[ADR-0041](0041-threat-intel-fast-path-publication.md)）。PoP は種類ごとに信じる公開鍵を分け、ほかの種類の鍵の署名を受けない。東京と大阪の複製は同じ鍵マテリアルなので、DR で PoP の信頼リストを変えない。鍵の使用権限は `bundle-signer` のロールだけ。

> 2026-12-21 の注記：統合で 2 点を改めた。(1) アカウントの表に、security の領域が必要な `identity`（端末の発行 CA）と `pop-mgmt`（踏み台、SSH の CA、解錠）を追加した。(2) 「PoP は 1 つの公開鍵を信じればよい」を、バンドルの種類ごとの鍵（ADR-0070）に直した。「1 つ」は東京と大阪の複製が同じ鍵マテリアルである意味だった。

### PoP と AWS の経路

各 PoP から、専用線で両方のリージョンへ届く。予備の VPN は東京へだけ張る。

```mermaid
flowchart LR
    pop["PoP（東京・大阪）"]
    dx["専用線 10 Gbps × 2<br/>別の接続場所"]
    vpn["Site-to-Site VPN<br/>予備、インターネット"]
    dxgw["Direct Connect Gateway"]
    tgwt["Transit Gateway（東京）"]
    tgwo["Transit Gateway（大阪）"]
    vpct["prod の VPC（東京）"]
    vpco["prod の VPC（大阪、DR）"]

    pop --> dx --> dxgw
    pop --> vpn --> tgwt
    dxgw --> tgwt --> vpct
    dxgw --> tgwo --> vpco
```

- 各 PoP の専用線 2 本は、別の接続場所に引く。どちらの PoP の専用線からも、東京と大阪の両方のリージョンに届く（DR の時に PoP の側の経路を変えずに済む）。
- 平常時は東京へだけ流す。予備の VPN は、専用線が 2 本とも切れたときだけ BGP の経路の重みで使う。VPN の上はイベントとバンドルの取得だけにし、計測は間引く。
- PoP と PoP の間の経路（HSM のコピー、[ADR-0028](0028-hsm-layout-and-tenant-ca-lifecycle.md)）は pop-and-network の領域が持ち、この経路を使わない。
- 経路の変更は Ops の 2 人の承認で適用する（[ADR-0013](0013-agent-boundaries.md)）。

### 他の案を選ばなかった理由

- **1（本番を 1 つ）**：作りは簡単。しかし、`prod` の権限を得た者（人、侵害された部品）がバンドルの署名鍵を使えてしまい、全 PoP に好きなバンドルを入れられる。署名鍵は CA の鍵に次いで重い鍵なので、境界を分ける。
- **a（VPN だけ）**：費用は小さい。しかし、イベントの量（業務時間の最大で圧縮前に約 560 Mbps、[infrastructure.md](../architecture/infrastructure.md) の 4.5 節）と、コントロールプレーンの障害からの戻りの追いつきを、インターネットの品質に頼ることになる。

## Consequences

- 良くなること：
  - バンドルの署名鍵が `prod` の権限から離れる。
  - 専用線の 1 本の障害でも、PoP とコントロールプレーンのフローは変わらない。2 本とも切れても、予備の VPN でイベントとバンドルの取得が続く。
  - 日本国外への書き込みを SCP で止める。
- 引き受けるコスト：
  - アカウントの数と、アカウントをまたぐ権限の設定が増える。
  - 専用線 4 本の費用（2.1 節の約 0.5 万 USD/月。**未検証**）。

## Confirmation

- IAM の検査（CI）：エージェントと `prod` のロールに、`signing-prod` の鍵の使用権限がないこと。
- 異常系のテスト：`policy-service`・`catalog-service` の外の役割からの署名の依頼が、`signing-prod` の `bundle-signer` に届かない（確認の中身の異常系のテストは [ADR-0034](0034-bundle-signing-sequence-and-distribution.md)）。
- 障害注入（`staging`）：専用線を 1 本ずつ、次に 2 本とも切り、イベントの送信とバンドルの取得が続く。
- SCP の検査：東京と大阪の外での S3 のバケットの作成が拒否される。
