---
status: proposed
date: 2026-12-19
---

# ADR-0051: カーネルの失敗を 1 つの型で表し境界で errno に変換する

## Context

システムコールは、失敗を x0 の `-errno` で返す（ADR-0005）。カーネルの中では、失敗は多くの層（VFS、ファイルシステム、メモリ、ドライバ）から上がってくる。

- 層ごとに別のエラーの型を持つと、コピー方法が場所ごとに違い、同じ失敗が別の `errno` になる。
- 眠っている間にシグナルで起こされたときは、再開するか `EINTR` にするかを、シグナルの検査（届けるハンドラと `SA_RESTART`）を見てから決める必要がある（[signals.md](../architecture/signals.md)）。処理の関数の時点では決められない。
- その途中の印がユーザーに漏れると、テストツールが知らない値を受け取る。

## Options

1. **カーネル内の失敗を `KError` の 1 つの型にする。`Errno(Errno)` と、内部だけの再開の印（`RestartIfSaRestart`、`RestartIfNoHandler`）を持つ。入口でだけ `-errno` に変換し、再開の印はシグナルの検査が変える。**
2. **カーネルの中でも、最初から `-errno` の整数で返す。再開は、Linux のように範囲外の特別な値で表す。**
3. **層ごとのエラーの型を持ち、入口で変換する。**

## Decision

1 を採用する。

- **`Errno`**：Linux の AArch64 の `errno` の値を持つ列挙。値の出典は ADR-0052 の正解の表と同じく、Linux の上で測って確認する（番号の書き起こし方は L2）。
- **再開の印**：
  - `RestartIfSaRestart`：ハンドラを呼ばなかったか、呼んだハンドラが `SA_RESTART` を持てば再開。`SA_RESTART` のないハンドラを呼んだら `EINTR`（`read`、`write`、`wait4` など）。
  - `RestartIfNoHandler`：ハンドラを呼ばなかった（停止と再開、無視されたシグナル）なら利用者に表示せずに再開。ハンドラを呼んだら `SA_RESTART` があっても `EINTR`（`nanosleep`、`pause`、`rt_sigsuspend`）。`nanosleep` は再開のときに残りの時間で眠り直す。
  - どちらを返すかは `syscall_table` の `restart` の項目（ADR-0050。`Restartable` → `RestartIfSaRestart`、`NoRestart` → `RestartIfNoHandler`）から入口が決める。処理の関数は「中断された」とだけ返す。
- **コピーする場所**：入口（`syscall::dispatch`）とシグナルの検査だけ。EL0 に戻る直前に再開の印が残っていたら、デバッグビルドはパニック、リリースのビルドは `-EINTR` にして記録する。
- **`?` の演算子**：下の層の型（ディスク上の形式の crate のエラーなど）は、`From` で `KError` に変換する。変換表を 1 つのファイルに置く。

他の案を採用しなかった理由：

- 2 は、Linux の形に近いが、整数のままでは「内部の印」と「ユーザーに表示する値」を型で区別できず、漏れを止められない。
- 3 は、層ごとの情報が残るが、コピー方法が散らばり、同じ失敗が場所で違う `errno` になりやすい。

## Consequences

- 良くなること：
  - 再開の印がユーザーに漏れないことを型と 1 か所の検査で守れる。
  - `errno` の変換表が 1 つなので、差分テストで違いが出たときに直す場所が決まる。
- 引き受けるコスト：
  - 下の層の詳しい理由（どのブロックが読めなかったか）は、`errno` に変換すると消える。記録（observability の領域）に残してからコピーする。

## Confirmation

- 性質 PROP-SYS-002（どの戻りも 0 以上か、-4095〜-1 で `Errno` にある値）を境界のファジングで確認する。
- DT-SIG-003（[signals.md](../architecture/signals.md)）の全行を、VM のシステムコールの試験で確認する。
