---
status: proposed
date: 2026-12-23
---

# ADR-0028: 台帳はセッションの ID の範囲で日ごとに分け、冪等キーは枠と同じ DB に置く

## Context

- [ADR-0025](0025-one-session-ledger-for-all-kinds.md) は、閉じた行を日ごとの区画に分け、90 日で消すと決めた。どの列で分けるかは決めていない。
- 1 日に約 149 万行、90 日で約 1.3 億行になる。1 行ずつ消すと、書き込みと同じだけの負荷がかかる。
- PostgreSQL では、分けた表の主キーと一意制約に、パーティションキーを含めなければならない。`closed_at` や `created_at` で分けると、主キーは `(tenant_id, session_id)` だけにできない。ID だけで引く処理は、すべての区画を探す。
- 台帳に付く行（遷移の記録、方針）も、同じ時に消したい。
- 作る API の再試行で、枠を二重に取ってはならない（[metering-and-billing.md](../architecture/metering-and-billing.md) の DT-QTA-001）。枠は Aurora にある。

## Options

1. **UUIDv7 の `session_id` の範囲で日ごとに分ける。冪等キーは、枠と同じトランザクションで Aurora に書く**
2. `created_at` で分け、主キーに `created_at` を追加する。冪等キーは Valkey に置く
3. 分けずに、1 行ずつ消す

## Decision

1 を採用する。

- `session_id` は `session-service` が作る UUIDv7 にする。前の 48 ビットが作った時刻なので、日の境目の値で範囲を切れる。借り手やホストが決めた ID を受けない。
- `sessions`・`session_events`・`session_policies` を同じ境界で分ける。区画は、始まりから 92 日で外す。寿命の上限 6 時間を足しても、閉じてから 90 日を下回らない。外す前に、閉じていない行がないことと、保全の対象がコピーし終わったことを確認する。
- `quick_actions`・`extraction_calls` は `action_id`、`crawl_urls`・`crawl_results`・`crawl_job_hosts` は `job_id` で、同じ形にする。
- 台帳より長く残る行（`recordings`、`usage_records`、監査、`file_deliveries`）は、`sessions` に外部キーを張らない。
- 冪等キー（`idempotency_keys`）は、枠・台帳の行と同じトランザクションで書く。24 時間持つ。トークンは保存せず、2 回目には同じセッションの ID を返して、トークンは取り直させる。
- 1 回だけの操作の冪等キーは、[quick-actions.md](../architecture/quick-actions.md) のとおり Valkey に置く。結果を保管しない操作で、失っても結果が 2 回返るだけだからである。

### 採用しなかった理由

- 2 は、ID で引く時にすべての区画を探すか、呼ぶ側がいつも時刻を持ち歩くかになる。Valkey のキーは、枠の更新と別に失われるので、枠だけが二重に減ることがある。
- 3 は、消す負荷が書く負荷と同じになり、表の空きも戻りにくい。

## Consequences

- 良くなること：消すのは区画を外すだけで済む。ID から区画が決まるので、1 件の読み書きは 1 つの区画で終わる。
- 引き受けるコスト：
  - ID から、作った時刻が分かる。`session_id` はシークレットでも資格情報でもないので、受け入れる。
  - 保全の行は、区画を外す前に別の場所へコピーする手順が必要である。
  - 作るリクエストごとに 1 行増える（1 日 約 60 万行）。

## Confirmation

- 性質：任意の時刻に作った行は、その日の区画に入り、閉じてから 90 日間は読める。
- 性質：同じ鍵のリクエストを同時に何回送っても、`tenant_slots.used` は 1 しか増えない。
- 計画の検査：`session_id` で引く問い合わせが、1 つの区画だけを読むことを CI で確認する。
- 保全のある区画を外そうとして、止まることを確認する。
