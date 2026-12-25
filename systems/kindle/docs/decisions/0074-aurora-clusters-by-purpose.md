---
status: proposed
date: 2026-12-23
---

# ADR-0074: 目的ごとに 3 つの Aurora に分ける

## Context

- [ADR-0012](0012-reading-history-privacy.md) は、同期と支払いで保管を分けると決めた。同じ DB の別の表か、別の DB かは決めていない。
- 負荷のピークが違う。ライセンスは 0 時の 1 分（最大 1,500 件/秒）、同期は夜のピーク（最大 800 件/秒）、支払いは毎月 11〜15 日の締めである。0 時は、夜のピークの終わりと重なりうる。
- 可用性の目標も違う。ライセンスは月 99.95%、同期は 99.9%（NFR-007）。
- S2 では、同期と計測を読者で分割する（[architecture/README.md](../architecture/README.md) の 2 節）。作品とライセンスは分割しない。

## Options

1. **目的ごとに 3 つのクラスタ：`rights`、`reading`、`metering`**
2. 1 つのクラスタの中でスキーマを分ける
3. サービスごとにクラスタを分ける

## Decision

1 を採用する。大きさは想定で、負荷試験で直す。

| クラスタ | 中身 | 東京（S1） | 大阪 |
| --- | --- | --- | --- |
| `rights` | 作品、内容のバージョン、購入の権利、会員、端末、ライセンス、取り下げ、作者のアカウント | `db.r8g.2xlarge` × 2 | `db.r8g.xlarge` × 1 |
| `reading` | 位置、ハイライト、メモ、本棚の並び | `db.r8g.xlarge` × 2 | `db.r8g.large` × 1 |
| `metering` | 読んだ範囲、生涯に 1 回の印、月の集計、支払いの根拠 | `db.r8g.large` × 2（締めの間は `xlarge`） | `db.r8g.large` × 1 |

- **`metering` に、ほかのクラスタの読者の ID を置かない。** 月ごとの仮の ID と会員との対応は、`metering` の外に置く（ADR-0012）。「生涯に 1 回の印」は会員を知る必要があるので、支払いの保管の中だけで通じる会員の番号を使う。番号の作り方と、対応を `rights` の別のスキーマに置くことは [ADR-0068](0068-reading-stores-and-monthly-pseudonyms.md) が決めた。
- クラスタをまたぐ結合と外部キーを作らない。またぐ通知は outbox と SQS で送り、受ける側は冪等にする。
- `reading` が止まっても、ライセンスとダウンロードは動く。`metering` が止まっても、読むことと同期は動き、読んだ量は端末にたまる。
- 読者で分けるときの単位（`reader_shard`）は、S1 から `reading` と `metering` の行に入れる（[ADR-0077](0077-stage-up-criteria-and-reader-shards.md)）。

### 他の案を選ばなかった理由

- **2**：0 時のライセンスのピークと、同期のピークと、締めの集計が、同じ書き手の CPU を取り合う。1 つの資格情報の漏れで、すべての目的の記録に届く。
- **3**：作品・購入・ライセンスは、1 つのトランザクションで確認したい（買った本に必ずライセンスを出せること。NFR-010）。分けると食い違いが生まれる。

## Consequences

- 良くなること：漏れと障害の範囲が目的ごとに閉じる。S2 の分割を同期と計測だけで始められる。
- 引き受けるコスト：クラスタの固定の費用が増える（[infrastructure-and-capacity.md](../architecture/infrastructure-and-capacity.md) の 4.7 節）。
- 本棚は、`rights` の権利から outbox で作るコピー（`library_items`。[ADR-0040](0040-state-based-sync-with-per-reader-sequence.md)）を `reading` に持つ。買ってから本棚に出るまで、数秒遅れることがある。買った直後の画面は `rights` から出す。

## Confirmation

- 依存関係の検査で、1 つの処理が 2 つのクラスタを書かないことを確認する。
- 障害注入：`reading` を止めて 0 時の負荷を流し、NFR-008 を満たす。
- `metering` のすべての列を走査し、`rights` の読者の ID が現れない。
