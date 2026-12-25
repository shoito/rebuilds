---
status: proposed
date: 2026-12-23
---

# ADR-0069: AWS のアカウントを、乗っ取られた時の被害の広さで分ける

## Context

[ADR-0001](0001-platform-and-stack.md) は、署名の境界を別のアカウントに置くと決めた。ほかにも、`prod` と一緒に乗っ取られては困るものがある。端末証明書の発行、取得したファイル、監視、操作の記録である。

用途と鍵の境界で分ける形は [Coinbase の ADR-0071](../../../coinbase/docs/decisions/0071-aws-accounts-network-and-egress.md) にある。

## Options

1. 本番と署名の境界の 2 つだけに分ける
2. 被害の広さが違うものごとに分ける
3. テナントごとに分ける

## Decision

2 を採用する。

| アカウント | 置くもの | `prod` から届く経路 |
| --- | --- | --- |
| `management` | 組織の管理、SCP、人の入口 | なし |
| `security`・`log-archive` | 操作の記録、署名の記録、監査ログの複製。消せない | 書くだけ |
| `shared` | コンテナの保管、CI の 1 つ目のビルド、画面 | 読むだけ |
| `dev`・`staging` | 開発と検証 | なし |
| `prod` | 受け口、処理、相関、管理、配布、Aurora、MSK、S3 | — |
| `signing-prod` | 署名鍵、`content-signer`、`command-signer`、連番と上限の DB | 署名の依頼の API だけ |
| `build-verify` | センサーの 2 つ目のビルド（[ADR-0059](0059-release-signing-requires-build-evidence.md)） | なし |
| `signing-nonprod` | 試験の鍵 | なし |
| `identity` | 端末証明書を発行する CA の鍵 | 発行の依頼の API だけ |
| `samples-prod` | 取得したファイル（[ADR-0061](0061-quarantined-files-stay-on-device.md)） | 状態の読み取りだけ |
| `watch` | 監視用端末とテナントの制御（[ADR-0067](0067-watch-account-and-mutual-heartbeats.md)） | ハートビートだけ |
| `lab` | 検証の端末の部屋の操作（[ADR-0071](0071-physical-device-lab.md)） | R0 の健康の結果だけ |

- **SCP**：東京と大阪の外での作成と書き込みを禁じる（NFR-015）。署名鍵の削除と、`log-archive` の消去も禁じる。
- **ネットワーク**：`signing-prod` と `identity` はインターネットへの経路を持たない。PrivateLink の API 1 つだけで受ける。
- **エージェント**は `dev` に書け、`staging` を読める。ほかには経路を持たない（[ADR-0013](0013-agent-boundaries-and-defensive-only.md)）。

3 を選ばない理由：30 社で 30 の構成を保つことになる。テナントは [ADR-0011](0011-device-identity-and-tenant-isolation.md) の型と DB で分ける。

## Consequences

- 良くなること：
  - `prod` を乗っ取られても、偽の署名、偽の端末証明書、記録の消去にはそれぞれ別の突破が必要
- 引き受けるコスト：
  - アカウントが 14 になり、権限の設定と費用の見通しが複雑になる
  - アカウントをまたぐ呼び出しが増え、隔離の命令の速さ（NFR-008）に効く。計測で確認する

## Confirmation

- 毎日、`prod` のロールで、上の表にない経路を試し、すべて拒否される
- SCP の試験：ほかのリージョンへの書き込み、鍵の削除が拒否される
