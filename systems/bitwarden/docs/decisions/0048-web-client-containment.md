---
status: proposed
date: 2026-12-23
---

# ADR-0048: Web のクライアントは未送信の変更だけをローカルに置き、専用の Worker と CSP で囲む

## Context

Web のクライアントは、開くたびに配布元を信じる。その穴は防げないと [ADR-0009](0009-client-integrity-and-distribution.md) に書いた。ここで決めるのは、残りの危険を小さくすることである。すなわち、差し込まれたスクリプトと、共用の PC に残るものである。

## Options

1. **保管庫のコピーとラップ済みの鍵をローカルに保存せず、鍵は専用の Worker に閉じ、CSP と Trusted Types で差し込みを塞ぐ**
2. ブラウザの DB に、保管庫のコピーとローカルのラップ済みの鍵を置き、オフラインでも開けるようにする
3. Service Worker でクライアントを端末に固定し、更新を利用者に確認させる

## Decision

1 を採用する。

- **保存しない**：同期した暗号文、`local_wrap`、ほかのラップ済みの鍵を、IndexedDB・localStorage・HTTP の保存に置かない。Service Worker を登録しない。開くたびに取り直す。10,000 項目で約 14 MB になる（[sync-and-offline.md](../architecture/sync-and-offline.md) の 4.2 節の見込み）。
- **例外は未送信の変更だけ**：[ADR-0025](0025-local-store-and-locked-sync.md) の未送信の列は、IndexedDB に置く。`account_key` から導いた鍵で暗号化してあり、開くためのラップ済みの鍵は同じ PC に残らない。もう一度ログインすれば続きを送れる。送り終えたか、ログアウトで捨てたら消す。その間に別の端末で `account_rekey` をした時は、14 日以内にログインすれば開ける（[crypto-core.md](../architecture/crypto-core.md) の 4.7 節。2026-12-26 に決定）。開くための鍵の封印はサーバーにあり、同じ PC には残さない。
- **鍵**：`vault-core` は専用の Worker の中で動かし、画面とはメッセージで話す。画面へ渡すのは、いま表示する中身だけ。
- **CSP**：[web-client-and-extension.md](../architecture/web-client-and-extension.md) の 4.6 節の値を正とする。`script-src` は自分の配布元と WebAssembly だけ、`require-trusted-types-for 'script'`、`frame-ancestors 'none'`。
- **HTML を組み立てない**：メモを含め、項目の中身はどれも文字として出す。リンクは `https:` と `http:` だけを開き、利用者の操作を要する。
- **止まったとき**：Web はオフラインで使えない。拡張とアプリを案内する。
- 2 は、共用の PC に、ローカルで推測できるラップ済みの鍵を残す。3 は、保護になるように見えて、Service Worker 自体を同じ配布元が替えられる。利用者に確認する材料もない。

## Consequences

- 良くなること：タブを閉じれば、保管庫のコピーは共用の PC に残らない（OS の入れ替え領域を除く）。残りうるのは、開く手がかりのない未送信の暗号文だけ。
- 引き受けるコスト：開くたびにすべてを取るので、項目の多い利用者は待つ。NFR-004 の「止まってもローカルの保管庫は読める」は、Web には当たらない。画面と説明に書く。
- 残存リスク：Worker は、差し込まれたスクリプトが画面と同じ依頼しごとをするのを止めない。CSP が破れれば、解錠中の中身は読まれる。

## Confirmation

- 通しのテスト：ログアウト後、ブラウザの保存場所が空である。タブを閉じただけの後は、未送信の列のほかに何もない。
- CSP の違反を公開前の試験で 0 件にする。CSP を緩める変更は、CI で止めて人が見る。
- 差し込みの試験：すべての文字の項目に、HTML とスクリプトの断片を入れ、実行も要素の生成も起きない。
