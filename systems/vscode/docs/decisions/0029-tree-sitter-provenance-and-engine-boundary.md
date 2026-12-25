---
status: proposed
date: 2026-12-23
---

# ADR-0029: tree-sitter を汎用部品として使い、置き換えの境界を置く

## Context

[ADR-0001](0001-stack-process-model-and-original-parts.md) は、tree-sitter を第三者の部品として使うとし、GitHub との関係を選定の確定前に確認するとした。本家を運営する組織は Microsoft で、GitHub はその傘下にある。「変わった所だけの構文の色」は、この題材の核の 1 つである。

確認したこと（2026-12-23）：

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 著作権の表示と条件 | Max Brunsfeld、2018 年。MIT | [LICENSE](https://raw.githubusercontent.com/tree-sitter/tree-sitter/master/LICENSE) |
| 始まり | GitHub が、自社のエディタ Atom のために作り始めた | [Wikipedia](https://en.wikipedia.org/wiki/Tree-sitter_(parser_generator))（二次資料） |
| リポジトリの始まり | 2013 年 11 月に作られ、初期のコミットは Max Brunsfeld が個人の住所で行っている | [リポジトリ](https://github.com/tree-sitter/tree-sitter) |
| 現在の持ち主 | GitHub の組織 `tree-sitter`。Microsoft や GitHub の組織の下にはない。製品の作者の欄は Max Brunsfeld と Amaan Qureshi | [組織](https://github.com/tree-sitter)、[Cargo.toml](https://github.com/tree-sitter/tree-sitter/blob/master/Cargo.toml) |
| 現在の保守の人 | 公開の組織の人は 6 人。主な貢献者を含め、公開の自己紹介に Microsoft の所属はない。GitHub の所属を書く人が、組織に 1 人と、貢献の少ない側に 1 人いる | [組織の人](https://github.com/orgs/tree-sitter/people)、[貢献者](https://github.com/tree-sitter/tree-sitter/graphs/contributors) |
| Microsoft の関わり | 所有・保守を示す資料は見つからない。「ない」ことの証明ではない。Microsoft は、WASM に組み立てた `@vscode/tree-sitter-wasm` を別に配る | 同上 |
| 本家での使用 | 1.97（2025 年 1 月）で、TypeScript だけのテスト用設定として入れた。1.101 に色の修正がある。現在の既定と範囲は**未検証** | [1.97](https://code.visualstudio.com/updates/v1_97)、[1.101](https://code.visualstudio.com/updates/v1_101) |

## Options

1. **使う。本家の製品のために作られた実装ではない汎用部品と分類し、境界でラップする**
2. 使わず、変わった所だけを直せる解析の生成器を自作する
3. 行ごとの正規表現の文法を自作の部品で動かす

## Decision

1 を採用する。tree-sitter を第三者の汎用部品と認め、`SyntaxEngine` の境界で替えられることを条件にする。

> 2026-12-23 の注記：初めは「提案し、人が分類を決める」としていた。上の表の事実（始まりに GitHub が関わったとされること、本家も試験的に使うことを含む）を踏まえ、第三者の部品と認めると決めた（DOC-055）。文法ごとのライセンスは**法務の確認待ち（L4）**で、結論まで E8 の spec を始めない。

- [リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) が禁じるのは、本家か運営の組織が作った「製品の本体・エンジン・ランタイム」を核に使うことである。tree-sitter は、本家と別の製品のために始まり、個人の著作権の表示を持ち、多くのエディタが使う。ただし、始まりに GitHub が関わったとされ、本家も試験的に使っているため、**境界の例である**。何も知らせずに通さず、分類の根拠をここに残す。
- この題材が自分で設計するのは、キー入力から切り離した解析の進め方、コピー、期限、層の重ね方、色の番号である。解析の表の計算だけを部品に任せる。
- Microsoft の配る `@vscode/tree-sitter-wasm` は使わず、上流のソースから自分で組み立てる。
- `syntax-host` の中に `SyntaxEngine` の境界を置く。入力はスナップショットと変更、出力は変わった範囲と名前の付いた範囲だけ。tree-sitter の型を、`syntax-host` の外と、拡張の API に出さない。
- 後で事実が変わり、使えなくなったら 2 に替える。その場合、最初の 15 の言語を 5 つに減らす。

2 は、15 の言語の文法を書き直すことになり、MVP の論点が文法の生成器に移る。3 は、行をまたぐ構造が分からず、折りたたみと選択の拡大に使えない。

## Consequences

- 良くなること：すでにある文法を使える。替える時に直す場所が 1 つに収まる。
- 引き受けるコスト：コアに近い解析の計算を他人の部品に頼る。所有や条件が変われば、替える費用を負う。文法ごとの条件の確認（法務の L4）が必要である。

## Confirmation

- 文法ごとの条件について法務の L4 の結論が出るまで、E8 の spec を始めない。
- 依存関係の検査：tree-sitter の crate を使えるのは `syntax-host` だけ。拡張の API の型に名前が出ない。
