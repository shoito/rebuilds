---
status: proposed
decide_after: snapshot-uniqueness-poc と warm-start-poc が終わったとき
date: 2026-12-23
---

# ADR-0023: スナップショットからの起動は、5 つの条件を満たすまで使わない

## Context

[ADR-0003](0003-single-use-vms-and-warm-pool.md) は、普通に起動した VM を使い、スナップショットは検証後に別の ADR で決めるとした。ここで、採用の条件を先に決める。結果を見てから条件を緩めないためである。

確認したこと（Firecracker の [snapshot-support](https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md) と [random-for-clones](https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/random-for-clones.md)、確認日 2026-12-23）。

- 同じスナップショットを 2 回以上使うと、固有のはずの値が重なりうる。
- VM の世代の印（VMGenID）は、Linux 5.18 から、カーネルの乱数のシードを作り直すきっかけになる。利用者空間のライブラリが持つ乱数の状態は、これでは直らない。
- スナップショットのファイルは、ホストと同じだけ信頼される入力として扱われる。自分で作ったものだけを復元するよう勧めている。

## Options

1. **条件を先に決め、満たすまで普通に起動する**
2. OS だけが起動した時点（Chromium の前）のスナップショットを使う
3. Chromium まで起動した時点のスナップショットを使う

## Decision

1 を採用する。条件を満たしたら、2 を先に試し、3 はその次にする。乱数と ID の多くは、Chromium が起動するときに作られるからである。

| # | 条件 | 確認方法 |
| --- | --- | --- |
| 1 | 同じスナップショットから作った 1,000 の VM で、乱数・ブラウザの ID・TLS の一時鍵・CDP の ID が 1 つも重ならない | `snapshot-uniqueness-poc` |
| 2 | 時計が正しい時刻から始まる | 同上 |
| 3 | スナップショットに、テナントのデータとシークレットが入らない。作る場所は、貸し出しのホストではない | 作り方の確認、署名 |
| 4 | 隔離の試験（`breakout-suite`）が、普通の起動と同じ結果になる | すべての行を流す |
| 5 | 普通の起動の補充が 2 秒を超える、またはウォームプールの費用が全体の 15% を超える | `warm-start-poc`、費用の実績 |

5 は「必要か」の条件である。普通の起動で足りるなら、1〜4 を満たしても使わない。

### 採用しなかった理由

- 3 を最初に選ぶと、Chromium の中の乱数の状態をすべて調べる必要がある。2 週間ごとの新しいバージョンのたびに、調べ直しになる。

## Consequences

- 良くなること：速さのために、固有の値の重なりを見逃すことがない。
- 引き受けるコスト：補充の時間が 2 秒より長いと分かったとき、すぐには切り替えられない。その間は、ウォームプールの数を増やして受ける（[ADR-0020](0020-pool-target-and-waiting.md)）。

## Confirmation

- `VmSpec`（[ADR-0014](0014-vm-devices-and-scratch-disk.md)）に、スナップショットの項目がない。追加するには、この ADR を置き換える ADR が必要である。
