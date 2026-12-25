---
status: proposed
date: 2026-12-21
---

# ADR-0050: 文字の取り出しを別のプロセスで行い、調べられない本文を規則で扱う

## Context

DLP は、Office・PDF・テキスト・圧縮の形式から文字を取り出してから照合する（[ADR-0008](0008-dlp-inline-and-async-boundary.md)）。アップロードのファイルは信用しない入力で、壊れた入力でプロセスを落とさない（AGENTS.md）。

- PDF と Office の解析は複雑で、展開の爆弾（小さな圧縮が巨大に広がる）や、深い入れ子で時間とメモリを使い切りうる。
- 大きさの上限の外は、規則の `on_oversize` で扱うと決めた（ADR-0008）。しかし、上限内でも調べられない本文がある：パスワードで暗号化した zip や Office、S1 で扱わない形式（古い OLE の Office、7z、RAR）。
- 検査の時間切れと誤りは [ADR-0004](0004-fail-open-and-fail-closed.md) の表に従う。暗号化や扱わない形式は、障害ではなく本文の性質である。

## Options

取り出しの場所：

1. **`inline-proxy` と別のプロセス（`extract-worker`。ネットワークなし、メモリと CPU の上限付き）で、Rust の安全なコードで取り出す**
2. `inline-proxy` のプロセスの中で取り出す
3. 第三者の文字の取り出しの製品を使う

調べられない本文：

- a. **規則に `on_unscannable` を追加し、理由コードごとに扱う。既定は `on_oversize` と同じ**
- b. `on_oversize` にまとめる
- c. 障害として ADR-0004 の表で扱う

## Decision

1 と a を採用する。

- `extract-worker` は PoP のサーバーごとのプロセスの組で、`inline-proxy` から本文を流しで受け、取り出した文字（と表の形式ではセルの行と列）を返す。プロセスは別の権限、ネットワークなし、1 つ 512 MiB のメモリ、1 本文 2 秒の CPU（ADR-0008 の時間予算）で動く。依頼の待ち行列はテナントごとの重み付き公平キューイング（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。
- S1 で取り出す形式：テキストの類（txt、csv、json、xml、html）、OOXML（docx、xlsx、pptx）、ODF、PDF（文字の層だけ）、zip・gzip・tar。OOXML と zip は、ファイルの終わりの目次を待たず、各項目の先頭のヘッダーから流しで読む。読めない作りのとき（大きさを後ろに書く形式で圧縮していない項目）だけ、上限内で本文を持ってから読む。
- コードは Rust の安全なコードだけにし、`unsafe` を使わない汎用の crate（zip、XML の解析など）だけを使う。
- 上限（ADR-0008 の値に足す）：1 項目の展開の比 100 倍まで、取り出した文字 2,000 万字まで、PDF 2,000 ページまで。
- 調べられない本文の理由コードと、どの指定で扱うかは DT-DLP-002 で決める。`oversize`・`too_deep`・`too_many_files`・`expansion_ratio`・`text_limit` は `on_oversize`、`encrypted`・`unsupported_format`・`corrupt` は `on_unscannable`、時間切れと `extract-worker` の誤りは ADR-0004 の表。
- `encrypted` だけは、導入から 14 日を `alert` で通し、その後に止める（P18。2026-12-23 に PM が決定。[dlp.md](../architecture/dlp.md) の 4.5 節）。
- `on_unscannable` の既定は `on_oversize` と同じ（承認していない送信先へは `block`、承認した会社のインスタンスへは `allow_and_scan_later`）。ただし `encrypted` は事後検査しても中身が読めないので、`allow_and_scan_later` を `allow` と `inspection_skipped`（理由 `encrypted`）に読み替える。

規則のモデルに `on_unscannable` の項目が増える。規則のモデルの正本（policy-model-and-engine の領域）に追加することを求める。統合で `dlp.on_unscannable` として [policy-model-and-engine.md](../architecture/policy-model-and-engine.md) の 4.1 節と [ADR-0006](0006-policy-model-and-compilation.md) に追加した（2026-12-21）。

## Consequences

- 良くなること：
  - 解析の欠陥とメモリの使い切りが、プロキシのプロセスに及ばない。
  - 暗号化したファイルで DLP を逃れる経路を、規則の上で明示して扱える（既定は承認していない送信先へは止める）。
- 悪くなること、引き受けるコスト：
  - 古い OLE の Office と 7z・RAR は S1 では調べられず、`on_unscannable` に落ちる。業務で多ければ、承認していない送信先への送信が止まる。
  - 本文をプロセスの間で渡す分の複写の費用がかかる。
  - 規則の項目が 1 つ増え、管理画面とシャドー評価に追加する必要がある。

## Confirmation

- 表駆動テスト：DT-DLP-002 の全行（理由コード × 送信先の種類 × 指定）。
- ファジング：各形式の取り出しを cargo-fuzz で常時回す。展開の爆弾、深い入れ子、壊れた PDF で `extract-worker` が上限で止まり、`inline-proxy` が落ちない。
- プロパティベーステスト：調べられない本文が、`on_oversize`・`on_unscannable`・ADR-0004 の表のどれかで扱われ、何も知らせずに通る件数 0（PROP-DLP-001）。
