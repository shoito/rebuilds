---
status: proposed
date: 2026-12-19
---

# ADR-0051: カーネルの失敗を 1 つの型で表し境界で errno に写す

## Context

システムコールは、失敗を x0 の `-errno` で返す（ADR-0005）。カーネルの中では、失敗は多くの層（VFS、ファイルシステム、メモリ、ドライバ）から上がってくる。

- 層ごとに別のエラーの型を持つと、写し方が場所ごとに違い、同じ失敗が別の `errno` になる。
- 眠っている間にシグナルで起こされたときは、再開するか `EINTR` にするかを、シグナルの検査（届けるハンドラと `SA_RESTART`）を見てから決める必要がある（[signals.md](../architecture/signals.md)）。処理の関数の時点では決められない。
- その途中の印がユーザーに漏れると、試験の道具が知らない値を受け取る。

## Options

1. **カーネルの中の失敗を `KError` の 1 つの型にする。`Errno(Errno)` と、内部だけの再開の印（`RestartIfSaRestart`、`RestartIfNoHandler`）を持つ。入口でだけ `-errno` に写し、再開の印はシグナルの検査が変える。**
2. **カーネルの中でも、最初から `-errno` の整数で返す。再開は、Linux のように範囲の外の特別な値で表す。**
3. **層ごとのエラーの型を持ち、入口で写す。**

## Decision

1 を採用する。

- **`Errno`**：Linux の AArch64 の `errno` の値を持つ列挙。値の出典は ADR-0052 の正解の表と同じく、Linux の上で測って確かめる（番号の書き起こし方は L2）。
- **再開の印**：
  - `RestartIfSaRestart`：ハンドラを呼ばなかったか、呼んだハンドラが `SA_RESTART` を持てば再開。`SA_RESTART` のないハンドラを呼んだら `EINTR`（`read`、`write`、`wait4` など）。
  - `RestartIfNoHandler`：ハンドラを呼ばなかった（停止と再開、無視されたシグナル）なら利用者に見せずに再開。ハンドラを呼んだら `SA_RESTART` があっても `EINTR`（`nanosleep`、`pause`、`rt_sigsuspend`）。`nanosleep` は再開のときに残りの時間で眠り直す。
  - どちらを返すかは `syscall_table` の `restart` の項目（ADR-0050。`Restartable` → `RestartIfSaRestart`、`NoRestart` → `RestartIfNoHandler`）から入口が決める。処理の関数は「中断された」とだけ返す。
- **写す場所**：入口（`syscall::dispatch`）とシグナルの検査だけ。EL0 に戻る直前に再開の印が残っていたら、デバッグのビルドはパニック、リリースのビルドは `-EINTR` にして記録する。
- **`?` の演算子**：下の層の型（ディスクの形の crate のエラーなど）は、`From` で `KError` に写す。写し方の表を 1 つのファイルに置く。

他の案を退けた理由：

- 2 は、Linux の形に近いが、整数のままでは「内部の印」と「ユーザーに見せる値」を型で区別できず、漏れを止められない。
- 3 は、層ごとの情報が残るが、写し方が散らばり、同じ失敗が場所で違う `errno` になりやすい。

## Consequences

- 良くなること：
  - 再開の印がユーザーに漏れないことを、型と 1 か所の検査で守れる。
  - `errno` の写し方の表が 1 つなので、差分の試験で違いが出たときに直す場所が決まる。
- 引き受けるコスト：
  - 下の層の詳しい理由（どのブロックが読めなかったか）は、`errno` に写すと消える。記録（observability の領域）に残してから写す。

## Confirmation

- 性質 PROP-SYS-002（どの戻りも 0 以上か、-4095〜-1 で `Errno` にある値）を、境界のファジングで確かめる。
- DT-SIG-003（[signals.md](../architecture/signals.md)）の全行を、VM のシステムコールの試験で確かめる。
