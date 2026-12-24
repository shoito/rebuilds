---
status: proposed
date: 2026-12-23
---

# ADR-0056: ファイルは VM の外の file-service が取りに行き、検査が済むまで渡さない

## Context

- [ADR-0006](0006-egress-proxy-and-ssrf.md) は、ダウンロードを VM の中に置き、`host-agent` が取り出し、検査してから S3 に置くと決めた。
- ホストには、S3 への道も権限もない（[ADR-0093](0093-accounts-and-one-way-network.md)）。`cdp-gateway` に大きなファイルを運ばせると、操作の遅れ（NFR-004）に響く。
- VM の中のファイルの名前・大きさ・種類は、申告である（[ADR-0002](0002-microvm-isolation-and-threat-model.md)）。
- VM は、終わりから p99 10 秒で壊す（NFR-008）。

## Options

1. **新しい部品 `file-service` が、`host-agent` の口から取りに行く。隔離の場所に置き、検査してから渡す**
2. `host-agent` に、1 つのファイルだけの署名つきの URL を渡し、S3 に置かせる
3. 検査を待たずに渡し、後から知らせる

## Decision

1 を採用する。

- `file-service` は、制御の面の Fargate に置く。`prod` の中継のサブネットから `host-agent` につなぐ。`host-agent` は、vsock の口 3（[ADR-0016](0016-vsock-host-initiated-only.md)）で読み書きするだけである。
- **ダウンロードが終わったら、すぐに取りに行く。** セッションの終わりを待たない。終わるときに取り切れていないものは `lost` にする。VM の破棄を延ばさない。
- 大きさと SHA-256 は、`file-service` が運びながら計算する。申告より大きければ、上限で切って捨てる。
- 隔離のバケットに置き、`file-scanner`（ネットワークなし、DB と KMS の権限なし、1 件ごとに捨てる）で検査する。枠は [Dropbox の ADR-0046](../../../dropbox/docs/decisions/0046-content-scanning-framework.md) を引き継ぐ。
- `available` になるまで、中身を返す API は 409 を返す。`file-scanner` が止まっていれば、待ったままにする。通さない。
- アップロードのファイルも、同じ検査を通ってから VM に入る。
- 検査できないもの（暗号化した圧縮など）は `unscannable` で、既定では渡さない。管理者は、接続の設定ごとに、警告つきで渡すことを選べる。

### 退けた理由

- 2 は、ADR-0093 が閉じた「ホストから AWS の API への道」を開け直す。
- 3 は、悪いファイルが先に渡る。エージェントは警告を読まない。

## Consequences

- 良くなること：破られた VM とホストは、保管の場所に触れない。
- 引き受けるコスト：部品が 2 つ増える。取り出せるまで、検査の分だけ待つ。検査は既知のものしか見つけないので、「安全なファイル」とは書かない。

## Confirmation

- 任意の検査の結果と停止の並びで、`available` でないファイルの中身が返らない（PROP-FILE-001）。
- `file-scanner` を止め、取り出しが 0 件で、復旧の後に進むことを確かめる。
- 破られたブラウザの役が、嘘の大きさ・終わらないファイル・`../` を含む名前を返しても、上限で止まり、ほかのセッションの物に触れない。
