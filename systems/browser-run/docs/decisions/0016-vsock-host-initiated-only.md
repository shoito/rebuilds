---
status: proposed
date: 2026-12-23
---

# ADR-0016: vsock はホストの側からだけつなぎ、host-agent は CDP の中身を読まない

## Context

vsock は、VM とホストの間の 2 本の道の 1 本である。破られた VM が、ホストの部品へ直接に入力を送れる唯一の口でもある。

- Firecracker の vsock は、ホストの側では UNIX ソケットになる。ホストからつなぐときは、決まったソケットに口の番号を送る。VM からつなぐときは、口の番号の付いた別のソケットへ届く。ホストがそのソケットを用意していなければ、VM への返事は拒否になる（[vsock.md](https://github.com/firecracker-microvm/firecracker/blob/main/docs/vsock.md)、確認日 2026-12-23）。
- ホストの `host-agent` は、1 台の全部の VM を持つ。ここが壊れると、段 2 が段 3 になる。

## Options

1. **ホストからだけつなぐ。口は 3 つ。`host-agent` は CDP を運ぶだけで読まない**
2. 双方向につなぎ、VM から出来事を知らせる
3. `host-agent` が CDP を読み、`cdp-gateway` の仕事の一部を行う

## Decision

1 を採用する。

| 口 | 用途 | 枠の上限 | 使う側 |
| --- | --- | --- | --- |
| 1 | 制御：起動の確かめ、生存の確かめ、CDP の口の準備 | 64 KiB | `host-agent` |
| 2 | CDP。Chromium の管（`--remote-debugging-pipe`）とつなぐ | ブラウザから 64 MiB、借り手から 8 MiB（[ADR-0005](0005-cdp-gateway-and-command-allowlist.md)） | `cdp-gateway`（`host-agent` が運ぶ） |
| 3 | ファイルの出し入れ | 1 MiB ずつ、合計 1 GiB | `host-agent`（制御の面の側が取りに来る） |

- VM からつなぐ口のソケットは、1 つも作らない。
- 枠は「長さと中身」だけの形にする。`host-agent` は長さだけを確かめ、CDP の中身は `cdp-gateway` へそのまま渡す。JSON を読む部品を、ホストに置かない。
- 口 1 の返事は「申告」として扱う。準備ができたかの判断にだけ使い、時刻・件数・URL を課金や認可に使わない。
- 長さの違反、時間切れ、知らない種類の枠を受けたら、そのセッションだけを `browser_crashed` で閉じる。
- `guest-agent` は、Chromium を起動し、管と vsock をつなぎ、ファイルを読み書きするだけにする。設定の取得、自分の更新、外への通信をしない。

### 退けた理由

- 2 は、VM がいつでもホストの部品を動かせる。知らせが要る場面（ブラウザの異常終了）は、管が閉じたことで分かる。
- 3 は、信頼しない入力の解析を、150 のセッションが同居するホストに置く。

## Consequences

- 良くなること：ホストが VM から受ける入力の形が、長さの付いた枠だけになる。ファジングの対象が小さい。
- 引き受けるコスト：ホストは CDP の中身を知らないので、異常の調べは `cdp-gateway` の側の記録に頼る。

## Confirmation

- 枠の解析を `cargo-fuzz` で常時試す。`host-agent` の全部の crate で `unsafe` を禁じる。
- 性質（PROP-ISO-002）：任意のバイトの列を VM から送っても、`host-agent` は落ちず、ほかのセッションの状態が変わらない。
- VM の root から、口 1〜3 の外と、ホストへの接続を試し、全部が拒まれる。
