---
status: accepted
date: 2026-10-04
---

# ADR-0048: 公開 API は返した件数と書き込みの回数で使用量を計測し、プランの月の上限を Valkey で強制する。請求の連携と活動の Webhook は MVP の後

## Context

- MVP の公開 API は「使用量の計測」を含む（[intent.md](../intent.md)）。
- 本家は使用量に応じた課金（投稿の読み出し 1 件あたりの単価）と、月 300 万件の投稿の読み出しの上限を持つ（[intent.md](../intent.md) の出典、[Pricing](https://docs.x.com/x-api/getting-started/pricing)）。
- 請求には決済事業者と税の扱いが必要である。決済が絡む機能は MVP の後に回している（[intent.md](../intent.md) の MVP の後）。
- [architecture/README.md](../architecture/README.md) の 7 節は、api-and-rate-limits の範囲に Webhook を含めている。

## Options

使用量の計測：

1. **応答後に使用量イベントを Firehose へ流し、日ごとに集計する。月の上限は Valkey の数で強制する**
2. リクエストごとに Aurora に使用量の行を書く
3. 使用量に数えない（レート制限だけ）

範囲：

- a. **MVP は使用量の計測と上限まで。請求の連携と Webhook は MVP の後**
- b. MVP で請求まで

## Decision

1 と a を採用する。詳細は [api-and-rate-limits.md](../architecture/api-and-rate-limits.md) の 6・7 節。

- 単位：`post_read`（返した投稿の件数。`visible()` で落としたものと、`since_id` の重なりで前にも返したものは数えない。重なりは 2026-12-24 に足した）、`user_read`、`dm_read`、`write`。
- プラン：`free`、`payg`（開発者が決める上限）、`partner`（審査）。月の上限は `usage:{app}:{yyyymm}:{unit}` で強制し、超えたら `429`（`usage_cap_reached`）。
- 使用量イベントは失ってよい側に倒す（Aurora を通さない。[ADR-0005](0005-event-log-and-outbox.md) の閲覧と同じ考え方）。失う割合は Firehose の失敗数で測る。
- 活動の Webhook は、形（登録の確認、`<Brand>-Signature`、egress、送る前の `visible()`）だけを決め、着手は MVP の後。
- 2 を採らない理由：リクエストごとの行が正本の DB を圧迫する。
- 3 を採らない理由：MVP の範囲に反し、後の課金の根拠がなくなる。
- b を採らない理由：決済と税の扱いが MVP に入る。

## Consequences

- 良くなること：
  - 使用量の計測が正本の DB に触れない。上限の強制はリクエストの前の 1 回の読み出しで済む。
- 引き受けるコスト：
  - 使用量イベントを失うと、日ごとの集計が少なめに出る（請求を始める前に、失う割合を確認する）。
  - MVP の間、`payg` は上限だけで課金しない。
  - Webhook がない間、開発者はポーリングする（レート制限の量が増える）。

## Confirmation

- 結合テスト：`visible()` で落とした投稿を数えない。上限の到達で `429`。
- 本番：使用量の合計と、`public-api` の応答件数のメトリクスの差を日ごとに見る。
