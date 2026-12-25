# Gmail

個人と組織のメールのサービスを、「自前の MTA（受信の MX、スプール、送信の IP プールとレピュテーション）」「SPF・DKIM・DMARC・ARC の認証」「規則・レピュテーション・分類器・添付と URL の検査を重ねた迷惑メールの選別」「S3 の blob とメタデータに分けたメールの保存、ラベルとスレッド」「日本語の全文検索」「JMAP と IMAP の同期と、変更の記録（modseq）」として作り直す設計。日本を最初の市場にする。

> 初めて読むときは、先に[前提知識の資料](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html)（図解付き）を読むと入りやすい。用語は資料の用語集で引ける。

| 文書 | 内容 |
| --- | --- |
| [docs/](docs/README.md) | 設計ドキュメントの入口 |
