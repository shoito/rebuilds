---
status: proposed
date: 2026-12-19
---

# ADR-0151: リリースの成果物とバージョンの付け方

## Context

この題材が配るのは、カーネルのイメージ、ディスクのイメージ、起動器である。runbooks の deploy-and-rollback は、3 つに同じバージョンの番号を付け、リリースの記録に試験の結果とディスクの形のバージョンを書くと決めた。ADR-0004 は、Virtualization.framework での試験の記録がないリリースを作らないと決めた。ディスクの形には、カーネルとは別の形のバージョンがある（[filesystem.md](../architecture/filesystem.md) の ADR-0070）。

パニックを調べるには、クラッシュの記録の `build_id` から、シンボルを残した ELF を引ける必要がある（ADR-0141）。

## Options

1. **成果物は `kernel.img`・`kernel.elf`・`rootfs.img`・`manifest.json`・`NOTICE`。バージョンは `0.MINOR.PATCH` で全部に同じ番号を付け、ディスクの形のバージョンは別に目録へ書く。リリースは状態の表に沿って人が判定する。**
2. **カーネルとディスクのイメージに別々のバージョンを付ける。**
3. **日付のバージョン（`2026.12.19` など）を使う。**

## Decision

1 を採用する。

- **成果物**：`kernel.img`（見出しつきの生のイメージ）、`kernel.elf`（シンボルとデバッグ情報つき）、`rootfs.img`（基本のディスクのイメージ）、`manifest.json`（バージョン、コミット、各ファイルの SHA-256、`build_id`、ディスクの形のバージョン、ツールチェーンの固定の値、試験の結果の要約）、`NOTICE`（第三者の部品のライセンスの表示。形は法務の確認待ち：L3）。ファイル名に本家の名前を使わない。
- **保管**：リリースの成果物は無期限。CI の実行の `kernel.elf` と試験のディスクのイメージは 30 日。
- **バージョン**：`0.MINOR.PATCH`。ディスクの形のバージョン、システムコールの ABI に見える振る舞い、起動の引数、試験の結果の形が変わったら MINOR、それ以外は PATCH。S1 の判定まで `0.x`。Git のタグは `v0.MINOR.PATCH`。
- **同じ番号**：カーネル、ディスクのイメージ、起動器、目録に同じ番号を付ける。起動器は MINOR の違うイメージを渡されたら警告を出して続ける。
- **リリースの状態**：`Candidate` → `HostVerified` → `Approved` → `Released`（と `Rejected`・`Withdrawn`）。遷移は [delivery.md](../architecture/delivery.md) の 5.3 節の表（DT-DEL-001）にだけ従う。`HostVerified` は手元の Virtualization.framework の試験の記録が揃ったときだけ。`Approved` と `Released` と `Withdrawn` は人（Ops）が決める。

他の案を退けた理由：

- 2 は、片方だけを直すリリースができるが、利用者が組み合わせを間違え、調べる側もどの組で起きたかを追いにくい。
- 3 は、付け方に迷わないが、ディスクの形や ABI が変わったか（戻してよいか）を番号から読めない。

## Consequences

- 良くなること：
  - 利用者と調べる人が、1 つの番号と目録で、組み合わせと試験の結果を確かめられる。
  - `build_id` からいつでも `kernel.elf` を引ける。
- 引き受けるコスト：
  - ディスクのイメージだけの直しでも、カーネルを含めて番号を上げる。
  - `kernel.elf` を無期限に保管する場所が要る（1 リリースで数十 MiB の見込み）。

## Confirmation

- DT-DEL-001（リリースの状態）と DT-DEL-002（バージョンの上げ方）を、リリースの道具の試験で網羅する。
- PROP-DEL-002（公開したリリースには手元の試験の結果がある）と PROP-DEL-003（`build_id` から `kernel.elf` を引ける）を、リリースの道具が公開の前に確かめる。
