---
status: proposed
date: 2026-12-23
---

# ADR-0031: 監視の知らせは手がかりとし、実物を読んで決め、溢れたら走査し直す

## Context

フォルダーの中は、Git、ビルド、ほかのエディタも書く。変化を速く知りたいが、OS の知らせは正確でない。

- Windows の `ReadDirectoryChangesW` は、溜めが溢れると中身を全部捨てて 0 バイトを返す。ネットワークの上の共有では、溜めが 64 KB を超えると失敗する（[資料](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-readdirectorychangesw)）。
- macOS の FSEvents は、近い時刻の変化をまとめ、`MustScanSubDirs` の印で「この下を走査し直せ」と伝える（[Apple の資料](https://developer.apple.com/library/archive/documentation/Darwin/Conceptual/FSEvents_ProgGuide/UsingtheFSEventsFramework/UsingtheFSEventsFramework.html)。保管庫の古い資料）。
- 「一時ファイルに書いて置き換える」保存は、削除と作成に見える。

Dropbox の題材は、同じ問題に「知らせは手がかり、実物を見て決める、溢れたら走査」で答えた（[Dropbox の ADR-0015](../../../dropbox/docs/decisions/0015-local-change-observation-and-move-detection.md)）。エディタは違う点が 2 つある。開いている文書は数が少なく、速さと正しさの求めが高い。残りのファイルは一覧が合えばよい。

## Options

1. **1 つの監視を全部の利用者で分け合い、知らせを手がかりにして実物を読む。開いている文書だけは中身まで比べる**
2. 知らせの種類をそのまま信じる
3. 監視をやめ、窓が前に来た時と保存の時だけ確かめる

## Decision

1 を採用する。Dropbox の ADR-0015 の考え方を引き継ぎ、判定の表（[workspace-and-files.md](../architecture/workspace-and-files.md) の DT-WS-001）をエディタ用に決める。

- **監視は `workspace-host` に 1 つ。** ファイルの一覧、Git、言語サーバー、拡張は、この結果を購読する。拡張ごとの OS の監視を作らない。
- **まとめ**：最初の知らせから 100ms 待って 1 つのバッチにする。続く時も 500ms で区切る。
- **開いている文書は、指紋の内容のハッシュまで比べる。** ほかは、有無、種類、大きさ、時刻、ファイルの ID だけを見る。
- **溢れ**は失敗ではなく、普通の入力として扱う。該当する部分を走査し直す。開いている文書を先に確かめる。
- **移動**：消えたパスは 500ms 待つ。同じファイルの ID が別のパスに現れ、中身も同じなら、開いている文書はそのパスに付いて行く。Dropbox の 3 秒より短いのは、誤っても「削除」と出るだけで、同期の相手に広がらないからである。
- **監視できない場所**（対応しない共有など）：開いている文書を 5 秒ごと、見えているフォルダーを 30 秒ごとに見る。画面に「変化が遅れて出る」と示す。
- **正しさは監視に頼らない。** 上書きを防ぐのは、保存の時の指紋である（[ADR-0008](0008-durability-save-and-crash-recovery.md)）。

2 を採らない理由：溢れ、順の入れ替わり、置き換えの保存で、一覧と実物が食い違う。3 は、Git の切り替えの後に古い本文を見せ続け、言語サーバーにも変化を伝えられない。

## Consequences

- 良くなること：知らせを何割失っても、最後の状態が合う。監視の数が拡張の数で増えない。
- 引き受けるコスト：実物を読む分の I/O。大きな切り替えの後の走査。移動の見分けに 500ms かかる。

## Confirmation

- 性質（PROP-WS-002）：`fs-sim` で、任意の操作の列の知らせを、無作為に 1 割捨て、入れ替え、まとめる。静かになって走査が終わった後、一覧と開いている文書の状態が実物と一致する。
- DT-WS-001 の全行を、2 つの OS の実物で試す。溢れは、3,000 ファイルの切り替えを繰り返して起こす。
