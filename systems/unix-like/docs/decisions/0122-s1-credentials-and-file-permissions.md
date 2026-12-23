---
status: proposed
date: 2026-12-19
---

# ADR-0122: S1 は資格と権限の検査を持ち、利用者の切り替えは S2 にする

## Context

S1 は 1 人の利用者で、権限は一部とした（[intent.md](../intent.md)、[quality.md](../quality.md) の 2.2.3 の「権限：一部（S2 で全部）」）。複数の利用者とログインは S2 である。

一方で、S1 の対象の表には `getuid`、`geteuid`、`chmod`、`chown`、`umask`、`access` がある。全部のプロセスが uid 0 なら、権限の検査はいつも許すので、`access` や `chmod` の効果を試験で確かめられない。

「一部」の範囲を決める必要がある。

## Options

1. **S1 は全部のプロセスを uid 0 にし、権限のビットは保存して返すだけにする。**
2. **S1 は資格（実・実効・保存の uid・gid）と権限の検査を全部作る。init とシェルは uid 0 で動き、試験は `setuid` で一般の利用者に降りて確かめる。補助のグループ、set-user-ID の `execve` での効果、ログインは S2。**
3. **S1 からログインと複数の利用者を作る。**

## Decision

2 を採用する（範囲は P1。2026-12-23 に PM が決定。[security.md](../architecture/security.md) の 10 節）。

- **資格**：実・実効・保存の uid と gid。プロセスの表の「まとまりのもの」（ADR-0007）。fork で引き継ぎ、`execve` で保存の uid・gid を実効の値にする。
- **特権**：実効の uid が 0。ケイパビリティは持たない。
- **権限の検査**：ファイルの読み・書き・実行・探索は DT-SEC-001、`kill` は DT-SEC-002、`chmod`・`chown`・`setuid`・`setgid` は DT-SEC-003。検査の関数は 1 つの crate に置き、ホストで模型と比べる。
- **`chown`**：持ち主の変更は特権だけ（`_POSIX_CHOWN_RESTRICTED`）。
- **`umask`**：既定 022。
- **持たないもの（S2）**：補助のグループ（`getgroups` は 0 個）、set-user-ID・set-group-ID のビットの `execve` での効果（ビットは保存し、`stat` で返す）、`setreuid`・`setresuid` の一部、ログイン。
- **最初の利用者**：init とシェルは uid 0、gid 0。ディスクのイメージのファイルの持ち主は `mkfs` が決める（userland-and-libc の領域）。

他の案を退けた理由：

- 1 は、作業が最も少ないが、権限のまとまりの適合の試験と、DT-SEC-001 を VM で確かめられない。S2 で検査を足すときに、全部の経路を後から直すことになる。
- 3 は、S2 の範囲（ログイン、利用者の管理、パスワードの扱い）を前倒しする。S1 の論点ではない。

## Consequences

- 良くなること：
  - 権限の検査の経路が S1 から全部のシステムコールに通り、S2 では利用者の切り替えを足すだけになる。
  - `setuid` で降りた試験で、権限のまとまりの適合の試験を動かせる。
- 引き受けるコスト：
  - set-user-ID の `execve` がないので、一度降りたプロセスは uid 0 に戻れない。試験の道具は、降りる前に必要な準備を済ませる。
  - [quality.md](../quality.md) の 2.2.3 の権限のまとまりの書き方を、この範囲に合わせて直す必要がある。

## Confirmation

- 性質 PROP-SEC-003（権限の関数と模型の一致）と PROP-SEC-004（`setuid` の列の後の uid の範囲）をホストで確かめる。
- DT-SEC-001〜003 の全行を、`setuid` で降りた試験のプログラムで VM で確かめる。
