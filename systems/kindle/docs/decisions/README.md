# Decisions: Kindle

Kindle の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの設計と、領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 組版の核は Rust で 1 つだけ作り、サーバーは共通の基盤に置く | proposed |
| [0002](0002-position-model.md) | 本の中の位置を、画面ではなく本文の文字で指す | proposed |
| [0003](0003-typesetting-engine.md) | 組版エンジンを自作し、同じ入力から同じ行を作る | proposed |
| [0004](0004-reading-state-sync.md) | 「最後に読んだ所」と「いちばん先」を分けて同期する | proposed |
| [0005](0005-book-package-and-conversion.md) | 入稿を 1 つの中間の形に直し、部分ごとに開けるパッケージで配る | proposed |
| [0006](0006-licence-and-rights-protection.md) | 端末ごとのライセンスで本を開き、買った本に期限を付けない | proposed |
| [0007](0007-revision-and-withdrawal.md) | 売ることを止めても、買った人の本は消さない | proposed |
| [0008](0008-subscription-reading-and-payout.md) | 読み放題は「読んだ標準ページ」で数え、会員ごとの会費を分ける | proposed |
| [0009](0009-fixed-layout-and-manga.md) | 漫画は画像の列として持ち、見開きの組は本の側で決める | proposed |
| [0010](0010-epaper-rendering.md) | 電子ペーパーは画面の能力の表で扱い、描き直しの回数を抑える | proposed |
| [0011](0011-speech-and-accessibility.md) | 作者の読み上げの設定は、読み上げソフトを止めない | proposed |
| [0012](0012-reading-history-privacy.md) | 読書の記録は目的ごとに分け、作者には合計だけを見せる | proposed |
| [0013](0013-agent-boundaries.md) | 取り下げ・支払いの式・鍵・組版の正解を AI エージェントに任せない | proposed |
<!-- adr-index:end -->
