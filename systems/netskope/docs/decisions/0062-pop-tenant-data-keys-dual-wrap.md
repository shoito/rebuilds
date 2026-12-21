---
status: proposed
date: 2026-12-21
---

# ADR-0062: PoP のテナントのデータの鍵を、KMS と PoP の HSM の両方で包む

## Context

[ADR-0007](0007-tenant-isolation-in-shared-proxy.md) は、テナントの秘密（DLP の索引、復号に要る情報）を PoP の永続のディスクに置くときは、テナントごとのデータの鍵で暗号化し、データの鍵は制御の面の KMS で包む、と決めた。

このままだと、制御の面（または PoP と AWS の専用線）が止まっている間に PoP の機械が再起動すると、データの鍵を開けられない。DLP の完全一致の索引、前もって作る葉の名前の回数（[ADR-0029](0029-leaf-certificate-cache-and-premint.md)）を読めず、その機械では DLP の完全一致の規則が働かなくなる。これは「制御の面の障害で執行を変えない」（[ADR-0004](0004-fail-open-and-fail-closed.md)、NFR-006）に反する。

一方、データの鍵を平文で PoP のディスクに置けば、機械の盗難でテナントの秘密が読める。

## Options

1. 制御の面の KMS でだけ包む（今の形）
2. **KMS で包んだものと、PoP の HSM の包みの鍵で包んだものの 2 つを持つ。起動の時は PoP の HSM で開け、KMS で包んだものは鍵の交換と PoP の作り直しに使う**
3. データの鍵を PoP の起動の時に制御の面から取り直し、メモリにだけ持つ（ディスクには暗号文だけ）

## Decision

2 を採用する。

- テナントごとのデータの鍵（AES-256）は、制御の面で作り、KMS の鍵（テナントごと。[Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md) の階層の形）で包む。これを `wrapped_by_kms` とする。
- PoP に配るときは、`pop-agent` が `wrapped_by_kms` を受け、制御の面の KMS で開ける権限を持たない。代わりに、制御の面の鍵の配布の部品（`policy-service` の一部）が、PoP の HSM の包みの公開鍵（PoP ごと、HSM の中で作り取り出せない）で包み直したもの `wrapped_by_pop_hsm` を作り、束と一緒に配る。
- PoP の機械は、起動の時に `wrapped_by_pop_hsm` を `pop-keyservice` に渡して HSM で開け、データの鍵をメモリにだけ持つ。制御の面が止まっていても起動できる。
- PoP の HSM の包みの鍵を交換・停止すると、その PoP の `wrapped_by_pop_hsm` は使えなくなる。制御の面が `wrapped_by_kms` から包み直して配る。
- データの鍵の交換は 1 年ごと。古い鍵で包んだ索引は、新しい索引の配布の後に消す。

### 他の案を選ばなかった理由

- **1（KMS だけ）**：鍵の置き場所が 1 つで分かりやすい。しかし、制御の面の障害の時に PoP の機械を再起動すると、DLP の一部が止まる。PoP の機械の故障や更新は、制御の面の障害と同じ時にも起こりうる。
- **3（毎回取り直す）**：PoP のディスクに包んだ鍵も置かない。しかし、1 と同じく、制御の面の障害の時に起動できない。

## Consequences

- 良くなること：
  - 制御の面の障害の時も、PoP の機械の再起動でテナントの秘密を開けられる。執行が変わらない。
  - 機械のディスクだけを盗んでも、HSM がなければ開けられない。
- 引き受けるコスト：
  - 包みの形が 2 つになり、鍵の交換の手順が増える（[tls-interception.md](../architecture/tls-interception.md) の HSM の運用と一緒に持つ）。
  - PoP の HSM が両方止まると、その PoP の機械は起動の時にデータの鍵を開けられない。HSM を 2 台にする（[ADR-0028](0028-hsm-layout-and-tenant-ca-lifecycle.md)）。

## Confirmation

- 障害の注入：制御の面への専用線を切った状態で、PoP の機械を再起動し、DLP の完全一致の規則と前もって作った葉が働く。
- 性質のテスト：テナント A のデータの鍵で、テナント B の索引を開けられない（PROP-TEN-3。[tenant-isolation.md](../architecture/tenant-isolation.md)）。
- 検査：PoP のディスクの上に、データの鍵の平文がないことを、機械の作り直しの手順の確かめで見る。
