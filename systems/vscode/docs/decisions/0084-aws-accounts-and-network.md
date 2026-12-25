---
status: proposed
date: 2026-12-23
---

# ADR-0084: 署名・検体の実行・計測を、レジストリと別の AWS アカウントに置く

## Context

サービスは小さい。最大 15 件/秒、月 約 2,540 USD である（[architecture/README.md](../architecture/README.md) の 2 節）。1 つのアカウントでも動く。しかし、中にあるものの危なさが違う。

- 署名鍵が奪われれば、すべての利用者のマシンで偽の更新が動く。
- `registry-scan` は、悪意があるかもしれない拡張を実際に動かす。
- 計測は、公開者のアカウントと結んではならない（[ADR-0013](0013-telemetry-and-privacy.md)）。

[ADR-0010](0010-agent-boundaries.md) は、署名鍵を別のアカウントに置くと決めた。残りの分け方を決める。

## Options

1. **危なさの境界で分ける（本番のレジストリ、署名、リリースのビルド、検体の実行、計測、監視）**
2. 本番と署名の 2 つだけに分ける
3. サービスごとに 1 つずつ分ける

## Decision

1 を採用する。形は Netskope の [ADR-0074](../../../netskope/docs/decisions/0074-aws-accounts-network-and-direct-connect.md) と Coinbase の [ADR-0071](../../../coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) を引き継ぎ、この題材に必要なものだけにする。

| アカウント | 中身 | 入れる人 |
| --- | --- | --- |
| `management` | Organizations、SCP | セキュリティの 2 人 |
| `security` | 監査記録の保管、検知の集約 | セキュリティ |
| `shared` | コンテナの画像、未署名の成果物、Terraform の状態 | Dev、Ops |
| `nonprod` | 開発と検証。試験の署名鍵 | Dev、QA、エージェント（検証は読むだけ） |
| `prod` | `registry-api`、Aurora、配布の S3、CloudFront | Ops（期限付き） |
| `scan` | `registry-scan` の隔離した実行 | セキュリティ、審査の担当 |
| `signing-prod` | `metadata-signer`、アプリの署名ツールと鍵 | 署名の承認者。人の承認の必要な署名は 2 人で |
| `release-build` | 2 か所目の未署名のビルド（[ADR-0072](0072-reproducible-unsigned-build-and-signing.md) の B）。使い捨ての Windows と、署名用の部屋の Mac が引き受ける役割 | Dev のリリースの担当（期限付き） |
| `telemetry` | `telemetry-intake`、生の計測、記号の表 | Dev の決めた人（期限付き、読むだけ） |
| `watch` | 外形監視、監視用端末の結果、段階的な配布の判定（大阪） | Ops |

- **つなぎ方**：VPC どうしをつながない。`prod` から `signing-prod` へは、署名の依頼の API だけが PrivateLink で届く。`scan` へは、検査する中身を S3 に置き、結果コードだけを待ち行列で返す。`telemetry` は `prod` と経路を持たない。
- **段階的な配布の判定は `watch` に置く。** `prod` は CDN の取得の数を、`telemetry` は更新の結果と同意した計測の集計を、1 時間ごとに `watch` の S3 へ書く。どちらも一方向で、読み返せない。生の計測は渡さない。`watch` が `signing-prod` に依頼できるのは、2 人が事前に承認した「割合を 0 にするだけ」の適用だけで、`metadata-signer` が現在の `targets` との差を確認する。入力が欠けたら自動では止めず、「次へ進めない」にする。

> 2026-12-23 の注記：判定に必要な 3 つの入力を合わせる場所がなかったので、`watch` に決めた（DOC-061）。`telemetry` の集計を `prod` に渡す案は、`prod` を破った者が停止を隠せるので採らない。人が 2 つの画面を合わせる案は、夜間に止まらない。

- `release-build` は `signing-prod` と分ける。依存の多いビルドを、署名鍵の隣で動かさないためである。成果物のハッシュだけを渡す。
- `scan` の実行の場所は 1 回ごとに捨てる。外への通信は、記録だけして応えを返す偽の受け手につなぎ、本物のインターネットへ出さない。
- SCP で、東京と大阪の外でのリソースの作成を止める（グローバルなサービスを除く）。
- root の署名鍵は AWS に置かない（[ADR-0007](0007-extension-registry-supply-chain.md)）。
- IaC は Terraform（Slack の [ADR-0020](../../../slack/docs/decisions/0020-infrastructure-as-code-with-terraform.md)）。運用者の権限は期限付き（Auth0 の [ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。

2 を採らない理由：検体がサンドボックスを破ると、公開者の DB と同じアカウントに出る。3 を採らない理由：少ない人数で保守するには数が多く、境界の意味が薄まる。

## Consequences

- 良くなること：`prod`・`scan`・`telemetry` のどれか 1 つを破られても、署名鍵には届かない。計測と公開者を結ぶ権限を誰も普段は持たない。
- 引き受けるコスト：アカウントが 10 になる。検査結果の受け渡しが非同期になる。`prod` を破った者は、偽の署名依頼を出せる。依頼の証拠の確認は [ADR-0065](0065-tuf-roles-and-evidence-based-online-signing.md) が持つ。`watch` への経路が 2 本、`watch` から署名への経路が 1 本増える。集計を待つので、自動停止は最大で約 1 時間遅れる。`watch` を破った者は、配布を 0 にすることと、判定を黙らせることができる。広げることはできない。

## Confirmation

- 異常系の試験：エージェント、`prod`、`scan` のロールで、署名鍵の直接の使用と計測の読み取りを試し、`scan` とエージェントの役割で、公開者の DB の読み取りを試す。すべてが拒否される。`watch` のロールで、割合を上げる変更、`avoid` の変更、承認のない変更を依頼し、すべてが拒否される。`prod` と `telemetry` のロールで `watch` の S3 を読めない。
- `scan` の中から、`prod` の名前、メタデータのエンドポイント、外の IP へつなぐサンプルを動かし、届いた数 0。
