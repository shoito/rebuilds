---
status: proposed
date: 2026-12-19
---

# ADR-0123: カーネルの乱数は virtio-rng で種を入れた ChaCha20 にする

## Context

カーネルは、`getrandom`、`/dev/urandom`・`/dev/random`、`execve` の補助の情報の `AT_RANDOM`（16 バイト）に、予測できない乱数を出す必要がある。

- S1 の装置に virtio-rng がある（ADR-0003）。装置から毎回読むと、システムコールのたびに装置との往復が要り、遅い。
- 起動の直後は、種（予測できないバイト）がまだない。弱い種で出した乱数は予測されうる。
- `getrandom` は、初期化まで眠り、`GRND_NONBLOCK` なら `EAGAIN` を返す。初期化の後の 256 バイト以下は全部を返し、中断されない（[getrandom(2)](https://man7.org/linux/man-pages/man2/getrandom.2.html)）。
- 暗号の関数は、カーネルの核の論点の一覧（AGENTS.md）にない。`no_std` の crate を使うことも、ADR-0001 の規則の中で選べる。

## Options

1. **ChaCha20 の生成器を 1 つ持ち、virtio-rng から起動の時に 64 バイト、その後 5 分か 1 MiB の出力ごとに 32 バイトの種を入れる。種が入るまで `getrandom` は眠る。ChaCha20 の関数は自前で書き、RFC 8439 の試験の値で確かめる。**
2. **1 と同じ形で、ChaCha20 の関数に `no_std` の crate を使う。**
3. **生成器を持たず、毎回 virtio-rng から読む。**

## Decision

1 を採用する。

- **生成器**：256 ビットの鍵と数を持つ ChaCha20。出力のたびに、出力の最初の 32 バイトで鍵を上書きし、後から前の出力を戻せないようにする。1 つのスピンロックで守り、割り込みの処理の中からは使わない。
- **種**：virtio-rng（起動の時に 64 バイト、その後 5 分か 1 MiB ごとに 32 バイト）。デバイスツリーの `chosen` の `rng-seed` があれば混ぜる（あるかは**未検証**）。時計の揺らぎは使わない。
- **種がないとき**：virtio-rng がなければ警告を記録し、`getrandom` は眠り続ける（`GRND_NONBLOCK` は `EAGAIN`）。弱い種で進まない。起動器は virtio-rng を常に付ける（ADR-0012）。
- **出口**：`getrandom`（`GRND_RANDOM` は種の後は同じ源）、`/dev/urandom`・`/dev/random`（種の前は眠る）、`AT_RANDOM`。
- **ChaCha20 の関数**：約 100 行の自前の実装にし、RFC 8439 の試験の値と、性質ベーステスト（同じ鍵と数から同じ出力）で確かめる。カーネルに暗号の crate を入れる依存の審査を省くため。

他の案を退けた理由：

- 2 は、検証された実装を使えるが、カーネルに入れる crate の審査（ADR-0001）とバージョンの追従が要る。ChaCha20 の関数は小さく、試験の値で正しさを確かめられるので、自前の負担は小さい。2 を選んでも、この ADR の残りの決定は変わらない。
- 3 は、作りが簡単だが、`getrandom` のたびに装置と往復して遅く、装置が遅いと全部の呼び手が待つ。

## Consequences

- 良くなること：
  - 乱数の出口が 1 つの生成器にまとまり、種の状態が分かる。
  - 種のない間に弱い乱数を出さない。
- 引き受けるコスト：
  - 自前の暗号の関数を保守する。試験の値と人のレビューで確かめる（[security.md](../architecture/security.md) の 7 節の監査の要所）。
  - virtio-rng がない場では、`getrandom` を呼ぶプログラムが止まる。起動器の設定の確かめの項目に足す。

## Confirmation

- RFC 8439 の試験の値をホストの試験で確かめる。
- REQ-SEC-008（種の前の `GRND_NONBLOCK` の `EAGAIN`、種の後の 256 バイトが全部返る）を VM で確かめる。
