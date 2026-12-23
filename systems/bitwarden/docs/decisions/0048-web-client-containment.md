---
status: proposed
date: 2026-12-23
---

# ADR-0048: Web のクライアントは未送信の変更だけを手元に置き、専用の Worker と CSP で囲む

## Context

Web のクライアントは、開くたびに配布元を信じる。その穴は防げないと [ADR-0009](0009-client-integrity-and-distribution.md) に書いた。ここで決めるのは、残りの危険を小さくすることである。すなわち、差し込まれたスクリプトと、共用の PC に残るものである。

## Options

1. **保管庫の写しと包みを手元に保存せず、鍵は専用の Worker に閉じ、CSP と Trusted Types で差し込みを塞ぐ**
2. ブラウザの DB に、保管庫の写しと手元の包みを置き、オフラインでも開けるようにする
3. Service Worker でクライアントを端末に固定し、更新を利用者に確かめさせる

## Decision

1 を採用する。

- **保存しない**：同期した暗号文、`local_wrap`、ほかの包みを、IndexedDB・localStorage・HTTP の保存に置かない。Service Worker を登録しない。開くたびに取り直す。10,000 項目で約 14 MB になる（[sync-and-offline.md](../architecture/sync-and-offline.md) の 4.2 節の見込み）。
- **例外は未送信の変更だけ**：[ADR-0025](0025-local-store-and-locked-sync.md) の未送信の列は、IndexedDB に置く。`account_key` から導いた鍵で暗号化してあり、開くための包みは同じ PC に残らない。もう一度ログインすれば続きを送れる。送り終えたか、ログアウトで捨てたら消す。ただし、その間に別の端末で `account_rekey` をすると、開ける鍵がもうない（[crypto-core.md](../architecture/crypto-core.md) の 4.7 節）。2026-12-24 に書き足した。前は、いつでも送れると読めた。
- **鍵**：`vault-core` は専用の Worker の中で動かし、画面とはメッセージで話す。画面へ渡すのは、いま表示する中身だけ。
- **CSP**：[web-client-and-extension.md](../architecture/web-client-and-extension.md) の 4.6 節の値を正とする。`script-src` は自分の配布元と WebAssembly だけ、`require-trusted-types-for 'script'`、`frame-ancestors 'none'`。
- **HTML を組み立てない**：メモを含め、項目の中身はどれも文字として出す。リンクは `https:` と `http:` だけを開き、利用者の操作を要る。
- **止まったとき**：Web はオフラインで使えない。拡張とアプリを案内する。
- 2 は、共用の PC に、手元で推測できる包みを残す。3 は、守りになるように見えて、Service Worker 自体を同じ配布元が替えられる。利用者に確かめる材料もない。

## Consequences

- 良くなること：タブを閉じれば、保管庫の写しは共用の PC に残らない（OS の入れ替え領域を除く）。残りうるのは、開く手がかりのない未送信の暗号文だけ。
- 引き受けるコスト：開くたびに全部を取るので、項目の多い利用者は待つ。NFR-004 の「止まっても手元の保管庫は読める」は、Web には当たらない。画面と説明に書く。
- 残る穴：Worker は、差し込まれたスクリプトが画面と同じ頼みごとをするのを止めない。CSP が破れれば、解錠中の中身は読まれる。

## Confirmation

- 通しのテスト：ログアウトの後、ブラウザの保存の場所が空である。タブを閉じただけの後は、未送信の列のほかに何もない。
- CSP の違反を、公開の前の試験で 0 件にする。CSP を緩める変更は、CI で止めて人が見る。
- 差し込みの試験：全部の文字の項目に、HTML とスクリプトの断片を入れ、実行も要素の生成も起きない。
