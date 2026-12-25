---
status: proposed
date: 2026-12-23
---

# ADR-0073: 保存先の切り替えは launcher だけが書き、ほかは依頼するだけにする

## Context

[ADR-0069](0069-version-slots-and-fixed-launcher.md) は、`updater` が「切り替えるファイルを書くところまで」を受け持ち、ロールバックは `launcher` が決めるとした。「良い」の印は本体が書く。そのまま 1 つの `slots.json` にすると、3 つのプロセスが同じファイルを書く。

本体が落ちて `launcher` がロールバックを書く間も、`updater` は別のプロセスとして動いている。順が悪いと、`updater` の書き込みがロールバックの記録を消し、避けた番号でまた起動する。

## Options

1. **`slots.json` は `launcher` だけが書く。`updater` と本体は、自分だけが書く別のファイルに置く**
2. 1 つのファイルを OS のロックで順番に書く
3. `updater` を、`launcher` が起動した時だけ動かす

## Decision

1 を採用する。ADR-0069 の「切り替えるファイル」は、下の `staged.json` のことだと読む。

| ファイル | 書き込み元 | 中身 |
| --- | --- | --- |
| `slots.json` | `launcher` | `current`、`previous`、`avoided` |
| `staged.json` | `updater` | 置き終えた番号、バンドルのハッシュ、マニフェストの `avoid` |
| `good/<番号>` | 本体（`main`） | 「良い」の時刻。1 回だけ作り、書き換えない |
| `attempts.log` | `launcher` | 起動の試行と終わり方 |

- `launcher` は、次の起動の始めに `staged.json` を読む。`avoided` か `avoid` にある番号と、`current` 以下の番号は使わない。使うなら `slots.json` を置き換えで書く。`staged.json` は消さない。もう 1 度読んでも、同じ結果になる。
- `launcher` は通信をしない。読むのは、ローカルのこの 4 つと `versions/` だけである。
- `versions/<番号>/` は、`updater` が `incoming/` から名前を変えて置く。消すのも `updater` で、現在の番号が「良い」になった後に、1 つ前を消してから次を置く（ADR-0069 の「2 つまで」）。`previous` の保存先がなければ、`launcher` は「戻す先なし」として扱う。
- `slots.json` が読めなければ、`launcher` は `good/` の印がある最も新しい番号を選び、`avoided` を `attempts.log` の「戻した」の行から作り直す。前のコピーは使わない。戻す前の、避けるべき番号を指していることがあるからである。

2 を採らない理由：ロックを持ったまま止まったプロセスがあると、起動できない。3 は、使っている間に裏で取れず、起動が遅れる。

## Consequences

- 良くなること：どの順で止まっても、`slots.json` は前か後のどちらかで、ロールバックが消えない。
- 引き受けるコスト：読むファイルが増える。`launcher` のコードは少し増えるが、1,500 行の上限内に収める。

## Confirmation

- PROP-UPD-001 と PROP-UPD-002 に、`updater` の書き込みと `launcher` のロールバックを任意の順で混ぜた列を追加する。避けた番号での起動 0。
- 4 つのファイルを開いたプロセスの種類を記録し、表にない書き込み 0。
