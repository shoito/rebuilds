---
status: proposed
date: 2026-12-23
---

# ADR-0084: 署名・検体の実行・計測を、レジストリと別の AWS アカウントに置く

## Context

サービスは小さい。最大 15 件/秒、月 約 2,540 USD である（[architecture/README.md](../architecture/README.md) の 2 節）。1 つのアカウントでも動く。しかし、中にあるものの危なさが違う。

- 署名の鍵が奪われれば、全部の利用者の機械で偽の更新が動く。
- `registry-scan` は、悪意があるかもしれない拡張を実際に動かす。
- 計測は、公開者のアカウントと結んではならない（[ADR-0013](0013-telemetry-and-privacy.md)）。

[ADR-0010](0010-agent-boundaries.md) は、署名の鍵を別のアカウントに置くと決めた。残りの分け方を決める。

## Options

1. **危なさの境で分ける（本番のレジストリ、署名、リリースのビルド、検体の実行、計測、見張り）**
2. 本番と署名の 2 つだけに分ける
3. サービスごとに 1 つずつ分ける

## Decision

1 を採用する。形は Netskope の [ADR-0074](../../../netskope/docs/decisions/0074-aws-accounts-network-and-direct-connect.md) と Coinbase の [ADR-0071](../../../coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) を引き継ぎ、この題材に要るものだけにする。

| アカウント | 中身 | 入れる人 |
| --- | --- | --- |
| `management` | Organizations、SCP | セキュリティの 2 人 |
| `security` | 監査の記録の保管、検知の集約 | セキュリティ |
| `shared` | コンテナの画像、未署名の成果物、Terraform の状態 | Dev、Ops |
| `nonprod` | 開発と検証。試験の署名の鍵 | Dev、QA、エージェント（検証は読むだけ） |
| `prod` | `registry-api`、Aurora、配布の S3、CloudFront | Ops（期限つき） |
| `scan` | `registry-scan` の隔離した実行 | セキュリティ、審査の担当 |
| `signing-prod` | `metadata-signer`、アプリの署名の道具と鍵 | 署名の承認者。人の承認の要る署名は 2 人で |
| `release-build` | 2 か所目の未署名のビルド（[ADR-0072](0072-reproducible-unsigned-build-and-signing.md) の B）。使い捨ての Windows と、鍵の部屋の Mac が引き受ける役割 | Dev のリリースの担当（期限つき） |
| `telemetry` | `telemetry-intake`、生の計測、記号の表 | Dev の決めた人（期限つき、読むだけ） |
| `watch` | 外からの見張り、見張りの端末の結果（大阪） | Ops |

- **つなぎ方**：VPC どうしをつながない。`prod` から `signing-prod` へは、署名の依頼の API だけが PrivateLink で届く。`scan` へは、検査する中身を S3 に置き、結果の符号だけを待ち行列で返す。`telemetry` は `prod` と経路を持たない。
- `release-build` は `signing-prod` と分ける。依存の多いビルドを、署名の鍵の隣で動かさないためである。成果物のハッシュだけを渡す。
- `scan` の実行の場所は 1 回ごとに捨てる。外への通信は、記録だけして応えを返す偽の受け手につなぎ、本物のインターネットへ出さない。
- SCP で、東京と大阪の外での資源の作成を止める（グローバルなサービスを除く）。
- root の署名の鍵は AWS に置かない（[ADR-0007](0007-extension-registry-supply-chain.md)）。
- IaC は Terraform（Slack の [ADR-0020](../../../slack/docs/decisions/0020-infrastructure-as-code-with-terraform.md)）。運用者の権限は期限つき（Auth0 の [ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。

2 を採らない理由：検体が砂場を破ると、公開者の DB と同じアカウントに出る。3 を採らない理由：少ない人数で保守するには数が多く、境界の意味が薄まる。

## Consequences

- 良くなること：`prod`・`scan`・`telemetry` のどれか 1 つを破られても、署名の鍵には届かない。計測と公開者を結ぶ権限を、誰も普段は持たない。
- 引き受けるコスト：アカウントが 10 になる。検査の結果の受け渡しが非同期になる。`prod` を破った者は、偽の署名の依頼を出せる。依頼の証拠の確かめは [ADR-0065](0065-tuf-roles-and-evidence-based-online-signing.md) が持つ。

## Confirmation

- 拒否の側の試験：エージェント、`prod`、`scan` の役割で、署名の鍵の直接の使用と計測の読み取りを試し、`scan` とエージェントの役割で、公開者の DB の読み取りを試す。全部が拒まれる。
- `scan` の中から、`prod` の名前、メタデータの口、外の IP へつなぐ見本を動かし、届いた数 0。
