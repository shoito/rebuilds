---
status: proposed
date: 2026-12-19
---

# ADR-0142: カーネルの数の持ち方と表示方法

## Context

NFR-004 の長時間負荷試験は、空きページの減り続けとゾンビの残りを見る。テストツールは、ユーザーのプロセスから数を読む必要がある。ファイルシステムの領域は、最小の `/proc` として `/proc/meminfo`（`MemTotal`・`MemFree`）を持つと決めた（[filesystem.md](../architecture/filesystem.md) の 4.6 節）。パニックを調べるときにも、割り込みの回数や装置の異常の数が手がかりになる（NFR-011）。

数を加えるのは、割り込み処理を含むどの文脈でもありうる。メモリの順序の規則では、数の計測は `Relaxed` でよい（[concurrency-and-smp.md](../architecture/concurrency-and-smp.md) の 4.3）。

## Options

1. **コアごとの 64 ビット数を固定の一覧で持ち、読むときに追加する。`/proc/counters`（本システムの決め事）、クラッシュの記録、試験の終わりの出力で表示する。**
2. **Linux と同じ書式の `/proc/stat`・`/proc/vmstat`・`/proc/interrupts` を作る。**
3. **数をログのリングバッファに定期的に書くだけにする。**

## Decision

1 を採用する。

- **持ち方**：コアごとの 64 ビットの値。加えるときは自分のコアの値だけを `Relaxed` のアトミックな加算で触る。読むときにすべてのコアを足す。値の種類（空きページ数など、増えも減りもするもの）は、持ち主の領域が 1 か所で更新し、同じ規則で読む。
- **一覧**：[observability.md](../architecture/observability.md) の 6 節の表を正とし、固定にする。追加するときは表に行を追加する。`irq.<INTID>` は使われた INTID だけ出す。
- **表示方法**：
  - `/proc/counters`：1 行に `名前 値`。読み出しだけ。Linux にないファイルで、名前に本家の OS の名前を使わない。
  - クラッシュの記録の `counter.*` の行（ADR-0141）。
  - 試験時（`test=`）の電源の切断直前に、すべての数を記録に書く。
- **使い方**：長時間負荷試験は、`/proc/meminfo` と `/proc/counters` を 60 秒ごとに読み、`mem.pages_free` の傾きと `proc.zombies` を判定に使う（[conformance-and-testing.md](../architecture/conformance-and-testing.md)）。

他の案を採用しなかった理由：

- 2 は、既存のツール（`vmstat` など）が読めるが、ADR-0005 は `/proc` のすべては合わせないと決めた。書式を Linux に合わせると、合わない項目の扱いを決め続けることになる。
- 3 は、作るのが簡単だが、テストツールが記録の行を解析することになり、頻度の抑えで欠ける。

## Consequences

- 良くなること：
  - 数を加える側が速く、どの文脈からでも加えられる。
  - テストツールが 1 つのファイルを読むだけで、NFR-004 を判定できる。
- 引き受けるコスト：
  - `/proc/counters` は本システムだけのファイルで、Linux との差分テストでは比べない。
  - 読む時点の値は、コアごとの値を足す間に動くので、厳密な瞬間の値ではない。判定は傾き（60 秒ごとの並び）で行う。
  - [filesystem.md](../architecture/filesystem.md) の最小の `/proc` の表に、`/proc/counters` の行を追加する必要がある。

## Confirmation

- PROP-OBS-004（コアごとの数の和は、加えた回数の和と一致する）をホストのプロパティベーステストで確認する。
- VM の試験：fork と exit を 1,000 回繰り返した後に、`proc.forks` が 1,000 増え、`proc.zombies` が 0 に戻ることを `/proc/counters` で確認する。
