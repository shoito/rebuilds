---
status: proposed
date: 2026-12-23
---

# ADR-0029: tree-sitter を汎用の部品として使い、置き換えの境界を置く

## Context

[ADR-0001](0001-stack-process-model-and-original-parts.md) は、tree-sitter を第三者の部品として使うとし、GitHub との関係を選定の確定の前に確かめるとした。本家を運営する組織は Microsoft で、GitHub はその傘下にある。「変わった所だけの構文の色」は、この題材の核の 1 つである。

確かめたこと（2026-12-23）：

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 著作権の表示と条件 | Max Brunsfeld、2018 年。MIT | [LICENSE](https://raw.githubusercontent.com/tree-sitter/tree-sitter/master/LICENSE) |
| 始まり | GitHub が、自社のエディタ Atom のために作り始めた | [Wikipedia](https://en.wikipedia.org/wiki/Tree-sitter_(parser_generator))（二次の資料） |
| 本家での使用 | 本家のリリースノートに、tree-sitter による色の修正が 1 件ある。範囲は分からない | [1.101](https://code.visualstudio.com/updates/v1_101) |
| 今の管理者と Microsoft の関わり | 確かめていない | **未検証** |

## Options

1. **使う。本家の製品のために作られた実装ではない汎用の部品と分類し、境界で包む**
2. 使わず、変わった所だけを直せる解析の生成器を自作する
3. 行ごとの正規表現の文法を、自作の部品で動かす

## Decision

1 を提案する。確定は人のレビューで行う。

- [リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) が禁じるのは、本家か運営の組織が作った「製品の本体・エンジン・ランタイム」を核に使うことである。tree-sitter は、本家と別の製品のために始まり、個人の著作権の表示を持ち、多くのエディタが使う。ただし、始まりが GitHub であるため、**境界の例である**。黙って通さず、ここに書いて承認を求める。
- この題材が自分で設計するのは、打鍵から切り離した解析の進め方、写し、期限、層の重ね方、色の番号である。解析の表の計算だけを部品に任せる。
- `syntax-host` の中に `SyntaxEngine` の境界を置く。入力はスナップショットと変更、出力は変わった範囲と名前の付いた範囲だけ。tree-sitter の型を、`syntax-host` の外と、拡張の API に出さない。
- 退けられたら 2 に替える。その場合、最初の 15 の言語を 5 つに減らす。

2 は、15 の言語の文法を書き直すことになり、MVP の論点が文法の生成器に移る。3 は、行をまたぐ構造が分からず、折りたたみと選択の拡大に使えない。

## Consequences

- 良くなること：既にある文法を使える。替える時に直す場所が 1 つに収まる。
- 引き受けるコスト：分類が退けられる危険を負う。文法ごとの条件の確認（法務の L4）が要る。

## Confirmation

- 人（Dev のテックリード）が、上の表の未検証の行を一次の資料で確かめてから `accepted` にする。
- 依存の検査：tree-sitter の crate を使えるのは `syntax-host` だけ。拡張の API の型に名前が出ない。
