---
status: proposed
date: 2026-12-23
---

# ADR-0021: 本文の書体は、明朝・ゴシック・UD の 3 つを同梱する

## Context

- どの端末でも同じ行にするには、同じ書体の同じバージョンが要る（[ADR-0003](0003-typesetting-engine.md)）。再配布できるライセンスの書体を選ぶ必要がある。
- 明朝は長い本文、ゴシックは見出しと画面の荒い端末、UD（読みやすさを目的にした書体）は文字を読みにくい読者に使う。
- 候補の公開の場所で、大きさとライセンスの文を見た（2026-12-23）。

| 候補 | ライセンス | 大きさ（標準・太字） |
| --- | --- | --- |
| Noto Serif JP（[noto-cjk](https://github.com/notofonts/noto-cjk) の SubsetOTF） | SIL Open Font License 1.1 | 6.21 MB・6.48 MB |
| Noto Sans JP（同じ場所の `Sans/LICENSE`） | SIL Open Font License 1.1。ソフトウェアへの同梱を認める（2026-12-23 に確認） | 4.53 MB・4.66 MB |
| BIZ UDGothic（[公開の場所](https://github.com/googlefonts/morisawa-biz-ud-gothic)） | SIL Open Font License 1.1 | 4.67 MB・4.64 MB |
| [Source Han Serif](https://github.com/adobe-fonts/source-han-serif) の JP の組 | SIL Open Font License 1.1。「Source」は予約された名前 | 6.21 MB・6.48 MB |

## Options

1. **Noto Serif JP、Noto Sans JP、BIZ UDGothic の標準と太字、合わせて 6 つを同梱する**
2. 明朝だけを同梱し、残りは必要なときに取る
3. 作者が本に埋め込んだ書体で組む

## Decision

1 を採用する。合計は約 31 MB で、ADR-0001 の見込み（数十 MB）に入る。同梱の前に、配るファイルに付いたライセンスの文を人がもう一度確かめる。

- 配られたファイルのまま使い、字の削りや改名をしない。ライセンスの文をアプリの中で読めるようにする。
- 6 つの組に `font_set_version` を付ける。1 つのアプリは 1 つの組だけを持つ。
- ない文字を探す順は、選んだ書体 → Noto Serif JP → Noto Sans JP に固定する。3 つのどれにもない文字は、公開の前に止まっている（ADR-0003）。`book-convert` は同じ組の「持っている文字の一覧」で検査する。
- 全角の字の送り幅は、書体の値を使わず、文字の大きさの 1 倍とする。約物は半角に空きを足す形で置く（JLReq 3.1.2）。書体を替えても、全角の文字だけの行は切れ目が変わらない。
- 作者が埋め込んだ書体は S1 では使わない。題字など見た目が要るものは画像にしてもらい、警告に出す。

2 は、最初に開く本で待つか、切れ目が後で変わる。3 は、本ごとに書体のライセンスを確かめる仕事と、信用しない書体のファイルを端末で開く危険が増える。

## Consequences

- 良くなること：回線がなくても、書体を替えられる。
- 引き受けるコスト：アプリが約 31 MB 大きくなる。作り込んだ見た目の本は、意図どおりにならない。
- 書体を新しくすると、欧文の混ざる行の切れ目が変わりうる。`font_set_version` が `layout_key` に入り、控えは作り直しになる。

## Confirmation

- 同梱のファイルのハッシュを、依存の一覧の検査で確かめる。3 つの書体のライセンスの文を、同梱の前に人が読んで記録する。
- 縦書きの字形（約物、小書きの仮名、長音）と、異体字の並びがそろっていることを `typeset-poc` で確かめる。足りなければ候補を替える。
