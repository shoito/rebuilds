---
status: proposed
date: 2026-12-21
---

# ADR-0075: 制御の面を大阪の待機で再開し、イベントは PoP から送り直す

## Context

制御の面のリージョンの障害の目標は RTO 4 時間・RPO 5 分で、その間データプレーンは最後のバンドルで執行を続ける（[runbooks/README.md](../runbooks/README.md) の 1 節、[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0004](0004-fail-open-and-fail-closed.md)）。この ADR は、大阪に何をどれだけ用意し、どう再開するかを決める。

- 制御の面のデータは、テナント・ポリシー・利用者の Aurora、イベントの流れ（MSK、S3、索引）、バンドルの署名の鍵、テナントのデータの鍵（KMS）である。
- PoP の `log-spool` は、イベントを手元に 24 時間ためる（[ADR-0004](0004-fail-open-and-fail-closed.md)、[ADR-0011](0011-event-logs-privacy-and-retention.md)）。
- 端末の証明書の有効期間は 7 日で、制御の面が止まっても 7 日の間は PoP につながり続ける（[ADR-0012](0012-identity-federation-and-user-binding.md)）。

## Options

1. **パイロットライト**：大阪には写しのデータだけを置き、計算の資源は障害の時に作る
2. **小さな待機**：大阪に Aurora の二次と、0 台に絞った Fargate のサービス、写した鍵と画像を置き、障害の時に台数を上げる
3. 両方のリージョンで常に動かす（アクティブ・アクティブ）

## Decision

2 を採用する。

| もの | 大阪での持ち方 | 失いうる量（RPO） |
| --- | --- | --- |
| Aurora（テナント、ポリシー、利用者、監査） | Aurora Global Database の二次。障害の時に昇格する | 5 分以内（写しの遅れが 5 分を超えたら知らせる） |
| イベント（保管済み） | S3 のリージョンをまたぐ写し（[ADR-0011](0011-event-logs-privacy-and-retention.md) の大阪の写し） | 写しの遅れの分 |
| イベント（MSK の中、まだ S3 にないもの） | 写さない。PoP の `log-spool` から送り直す（下） | 0（PoP の 24 時間の中なら） |
| バンドルの署名の鍵 | `signing-prod` の KMS の写しの鍵（同じ鍵の材料。[ADR-0074](0074-aws-accounts-network-and-direct-connect.md)） | 0 |
| テナントのデータの鍵 | KMS の写しの鍵。PoP は HSM で包んだものでも開けられる（[ADR-0062](0062-pop-tenant-data-keys-dual-wrap.md)） | 0 |
| バンドル（公開済み） | S3 の写し。PoP は手元のバンドルで動き続ける | 0 |
| コンテナの画像 | ECR の大阪への写し | 0 |
| 計算の資源 | Fargate のサービスを 0 台で定義しておく。Terraform の状態は両方のリージョンから読める | — |

### イベントの送り直し

- `log-spool` は、送ったイベントも 24 時間は消さずに持つ（送った位置と、保管の確かめの位置を別に持つ）。
- `log-processor` は、S3 に書き終えたイベントの位置（PoP ごと、時間の窓ごと）を Aurora に書く。大阪で再開したら、`log-spool` は Aurora の写しにある最後の位置の後から送り直す。重複はイベントの一意の ID で除く（[ADR-0011](0011-event-logs-privacy-and-retention.md)）。
- 障害が 24 時間を超えると、`log-spool` があふれた分を捨て、捨てた数を欠けの記録に残す（[ADR-0004](0004-fail-open-and-fail-closed.md)）。

### 再開の順序

PoP のバンドルと設定は変えずに、制御の面だけを大阪で起こす。順序の正本は [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) で、構成は [infrastructure.md](../architecture/infrastructure.md) の 4.6 節にある。

1. 判断（最大 60 分。障害の見込みが 1 時間を超えるとき）。
2. Aurora の二次を昇格し、`ops.*` で公開の操作を止めたまま、大阪の Fargate の台数を上げる。
3. `pop-agent`・`log-spool` の送り先と、管理の画面の名前を大阪へ向ける。
4. バンドルの公開、SCIM の受け口、端末の登録を開ける（2 人の承認）。
5. イベントの送り直しと索引の作り直しを待って、検索と SIEM への書き出しを開ける。

### 他の案を選ばなかった理由

- **1（パイロットライト）**：費用は最も小さい。しかし、MSK・検索の索引・Fargate のサービスを障害の時に作ることになり、作るのに失敗する場面が増える。4 時間の中に、作る時間と確かめる時間の両方を入れる余裕が小さい。
- **3（アクティブ・アクティブ）**：RTO は短い。しかし、ポリシーの公開の順序（バンドルの ID の巻き戻しの検査）とテナントの設定の書き込みを、2 つのリージョンで食い違わないようにする仕組みが要る。データプレーンが制御の面の障害で影響を受けない以上、制御の面の数時間の停止は、ポリシーの公開と検索が止まるだけで済む。

## Consequences

- 良くなること：
  - 社員の通信に影響を出さずに、制御の面を 4 時間で戻せる。
  - イベントは、PoP の 24 時間の手元の保管で、MSK の写しなしに失わずに済む。
- 引き受けるコスト：
  - 大阪の Aurora の二次と、写しの費用。
  - 再開の手順が長く、半年ごとの訓練が要る（[runbooks/README.md](../runbooks/README.md) の 5 節）。

## Confirmation

- DR の訓練（半年ごと、`staging` と本番の予定の作業）：大阪の再開までの時間と、失ったデータを測る。RTO 4 時間・RPO 5 分の中。
- 障害の注入：MSK を止めて `log-spool` から送り直し、イベントの欠けと重複が 0（重複は ID で除けること）。
- 計測：Aurora の写しの遅れ、S3 の写しの遅れ、`log-spool` の手元の量を見張る。
