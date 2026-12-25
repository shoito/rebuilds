---
status: proposed
date: 2026-12-23
---

# ADR-0016: vsock はホスト側からだけつなぎ、host-agent は CDP の中身を読まない

## Context

vsock は、VM とホストの間の 2 本の経路の 1 本である。破られた VM が、ホストの部品へ直接に入力を送れる唯一のエンドポイントでもある。

- Firecracker の vsock は、ホスト側では UNIX ソケットになる。ホストからつなぐときは、決まったソケットにポートの番号を送る。VM からつなぐときは、ポートの番号の付いた別のソケットへ届く。ホストがそのソケットを用意していなければ、VM への応答は拒否になる（[vsock.md](https://github.com/firecracker-microvm/firecracker/blob/main/docs/vsock.md)、確認日 2026-12-23）。
- ホストの `host-agent` は、1 台の全部の VM を持つ。ここが壊れると、段 2 が段 3 になる。

## Options

1. **ホストからだけつなぐ。口は 3 つ。`host-agent` は CDP を運ぶだけで読まない**
2. 双方向につなぎ、VM からイベントを通知する
3. `host-agent` が CDP を読み、`cdp-gateway` のジョブの一部を行う

## Decision

1 を採用する。

| ポート | 用途 | 枠の上限 | 使う側 |
| --- | --- | --- | --- |
| 1 | 制御：起動の確認、生存の確認、CDP のエンドポイントの準備 | 64 KiB | `host-agent` |
| 2 | CDP。Chromium の管（`--remote-debugging-pipe`）とつなぐ | ブラウザから 64 MiB、借り手から 8 MiB（[ADR-0005](0005-cdp-gateway-and-command-allowlist.md)） | `cdp-gateway`（`host-agent` が運ぶ） |
| 3 | ファイルの出し入れ | 1 MiB ずつ、合計 1 GiB | `host-agent`（コントロールプレーン側が取りに来る） |

- VM からつなぐポートのソケットは、1 つも作らない。
- 枠は「長さと中身」だけの形にする。`host-agent` は長さだけを確認し、CDP の中身は `cdp-gateway` へそのまま渡す。JSON を読む部品をホストに置かない。
- ポート 1 の応答は「申告」として扱う。準備ができたかの判断にだけ使い、時刻・件数・URL を課金や認可に使わない。
- 長さの違反、時間切れ、知らない種類の枠を受けたら、そのセッションだけを `browser_crashed` で閉じる。
- `guest-agent` は、Chromium を起動し、管と vsock をつなぎ、ファイルを読み書きするだけにする。設定の取得、自分の更新、外への通信をしない。

### 採用しなかった理由

- 2 は、VM がいつでもホストの部品を動かせる。通知が必要な場面（ブラウザの異常終了）は、管が閉じたことで分かる。
- 3 は、信頼しない入力の解析を、150 のセッションが同居するホストに置く。

## Consequences

- 良くなること：ホストが VM から受ける入力形式が、長さの付いた枠だけになる。ファジングの対象が小さい。
- 引き受けるコスト：ホストは CDP の中身を知らないので、異常の調査は `cdp-gateway` の側の記録に頼る。

## Confirmation

- 枠の解析を `cargo-fuzz` で常時試す。`host-agent` の全部の crate で `unsafe` を禁じる。
- 性質（PROP-ISO-002）：任意のバイト列を VM から送っても、`host-agent` は落ちず、ほかのセッションの状態が変わらない。
- VM の root から、ポート 1〜3 の外と、ホストへの接続を試し、すべてが拒否される。
