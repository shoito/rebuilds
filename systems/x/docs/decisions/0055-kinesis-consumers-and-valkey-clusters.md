---
status: accepted
date: 2026-10-04
---

# ADR-0055: Kinesis のコンシューマーは自前の TypeScript の読み手にし、遅れに厳しいコンシューマーは拡張ファンアウトで読む。シャードの担当と位置は Aurora に持つ。Valkey は用途で 4 つのクラスタに分ける

## Context

- [ADR-0005](0005-event-log-and-outbox.md) は、イベントログを Kinesis Data Streams にし、消費の部品（KCL か自前の読み手か）を infrastructure の領域に任せた。
- `posts` の流れには 8 つ前後のコンシューマーがいる（fan-out、通知、カウンター、検索、キャッシュの後始末、T&S、トレンド、データレイク）。
- Kinesis の共有の読み出しは、1 シャードあたり 1 秒 5 回・2 MB/秒をすべてのコンシューマーで分け合う。拡張ファンアウトは、コンシューマーごとに 1 シャード 2 MB/秒で、1 つの流れに 20 まで（オンデマンドの Standard）（[Quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)、2026-10-04 に確認）。
- KCL は Java の実装で、Node.js からは別のプロセス（MultiLangDaemon）を通すことになる。
- Valkey には、タイムラインのキャッシュ、投稿の状態と閲覧者の集合、カウンター、セッションとレート制限、pub/sub を置く。キャッシュの喪失の影響と負荷の形が違う。

## Options

コンシューマー：

1. **自前の読み手（`packages/stream-consumer`）。遅れに厳しいコンシューマーは拡張ファンアウト、他は共有の読み出し。担当と位置は Aurora**
2. KCL（MultiLangDaemon）
3. Lambda のイベントソースの対応付け

Valkey：

- a. **用途で 4 つのクラスタ（`vk-timeline`、`vk-cache`、`vk-counters`、`vk-edge`）**
- b. 1 つの大きなクラスタ

## Decision

1 と a を採用する。詳細は [infrastructure.md](../architecture/infrastructure.md) の 5・6 節。

- 拡張ファンアウトで読むのは、NFR-002・NFR-008・NFR-009 に関わるコンシューマー（`fanout-router`、`notification-builder`、`counter-aggregator`、`search-indexer`、`timeline-maint`、`ts-stream`）。1 つの流れで最大 6 で、上限 20 の中。
- 担当は `stream_leases`（期限 20 秒、5 秒ごとに延ばす、`FOR UPDATE SKIP LOCKED`）。`shard_id` はリージョンをヘッダーに付ける。子のシャードは親のシャードを読み終えてから読む。
- 位置：すべて Aurora の `stream_checkpoints` に持つ。DB に書くコンシューマーは結果と同じトランザクション。Valkey に書くコンシューマー（`counter-aggregator`）は、投稿ごとのキャッシュに部分ごとの最後の連番を持って冪等に追加し（[ADR-0023](0023-counter-aggregation-and-reconciliation.md)）、追加し終えた後に位置を書く。閲覧数だけは、数えすぎないよう位置を先に書く（[ADR-0024](0024-view-counts-ingest-and-approximation.md)）。SQS に仕事を作るコンシューマーは仕事を作った後。
- Valkey：`vk-timeline`（キャッシュ、`ar:`、`pl:`）、`vk-cache`（投稿の状態、閲覧者の集合、特徴）、`vk-counters`（数のキャッシュと部分ごとの最後の連番）、`vk-edge`（セッション、トークン、レート制限、pub/sub）。キャッシュの 2 つは `volatile-lru`、数と edge は `noeviction`。
- `vk-timeline` と `vk-cache` の primary が変わったら、直近 5 分のイベントをもう一度処理する（[infrastructure.md](../architecture/infrastructure.md) の 7.2 節）。
- 2 を採らない理由：Java のプロセスを各タスクに同居させ、TypeScript との間の通信の手順を運用することになる。位置の保存を結果と同じトランザクションにできない。
- 3 を採らない理由：Valkey と Aurora の接続を同時実行数だけ持つ。結果と位置を同じアトミックな書き込みにできない。
- b を採らない理由：fan-out の書き込みの殺到が、セッションの確認とレート制限を遅らせる。キャッシュの喪失の訓練を用途ごとに分けて行えない。

## Consequences

- 良くなること：
  - コンシューマーが独立に遅れ、`posts` の流れのコンシューマーを増やしても fan-out が遅れない。
  - 位置と結果の原子性を、コンシューマーごとの書き込み先に合わせて保てる。
  - キャッシュの喪失の影響が用途ごとに閉じる。
- 引き受けるコスト：
  - 自前の読み手の正しさ（担当の奪い合い、シャードの分割・統合の順序）を試験で確認する必要がある。
  - 拡張ファンアウトの費用（コンシューマー×シャードの時間と読んだ量）。
  - Valkey のクラスタが 4 つになり、運用の対象が増える。

## Confirmation

- プロパティベーステスト：PROP-INFRA-001（シャードの分割・統合と再起動で、同じ鍵のイベントを確定の順に処理する）。
- 結合テスト：2 タスクでの担当の奪い合いと期限切れ、位置と結果の原子性。
- 障害注入：各 Valkey のクラスタの喪失。

## 注記

> 2026-10-04 の注記：統合工程で、Valkey に書くコンシューマーの位置を「結果と同じ `MULTI`」から、Aurora の `stream_checkpoints` と投稿ごとの連番の形に直した。Valkey のクラスタでは別のスロットの鍵を 1 つの `MULTI` で書けないため（[ADR-0005](0005-event-log-and-outbox.md) の注記、[ADR-0023](0023-counter-aggregation-and-reconciliation.md)）。Consequences の「結果と位置を同じアトミックな書き込み」は、DB に書くコンシューマーについての記述として読む。

> 2026-12-24 の注記：3 点を直した。(1) コンシューマー `author-recent` をやめ、作者の最近の投稿は `fanout-router` が書く。別のコンシューマーだと、プッシュが `ar:` より先に済み、その間に作り直したキャッシュから投稿が抜けた（[ADR-0015](0015-fanout-pipeline-and-burst-control.md)）。(2) `shard_id` にリージョンを付けた。前はシャードの ID だけで、大阪へ切り替えると、複製された東京の位置が大阪の流れの位置として使われた。(3) 昇格後の読み直しを追加した。前は、昇格で消えた最後の書き込みに触れていなかった。
