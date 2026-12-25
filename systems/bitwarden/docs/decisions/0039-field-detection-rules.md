---
status: proposed
date: 2026-12-23
---

# ADR-0039: 入力欄は、端末内の一般の規則と、組み込みの補助の辞書で見つける

## Context

入力欄の見つけ方は、サイトごとに壊れ続ける（[ADR-0008](0008-autofill-and-passkey-origin.md)）。成功の目標は、試験のサイト 200 で 95% 以上である（NFR-010）。

直し方を間違えると、保護が緩む。「このサイトだけ別の判定」を追加するうちに、オリジンの判定まで例外が増える。遠くから辞書を配れば早く直せるが、配る者が入力先を変えられる。

HTML の標準は、`autocomplete` に `username`・`current-password`・`new-password`・`one-time-code` を持つ（[HTML Standard](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill)、2026-12-23 に確認）。付けていないサイトも多い。

## Options

1. **一般の規則を基本にし、うまくいかないサイトは、欄の位置だけを書いた辞書を拡張に組み込む**
2. 辞書をサーバーから配り、毎日替える
3. ページの中身を学習したモデルか、外の言語モデルに見せて推定する

## Decision

1 を採用する。

- 一般の規則は、`autocomplete` → 入力欄の型 → 名前とラベルの語（日本語と英語）→ 並び、の順に見る。決まりは [autofill.md](../architecture/autofill.md) の DT-FILL-FIELD を正とする。
- **辞書が書けるのは、欄の場所と役割だけ。** オリジン、フレーム、見えているか、の判定は書けない。辞書で指した欄も、DT-FILL と DT-FILL-FIELD の検査を通る。型で縛る。
- 辞書は拡張とアプリのリリースに入れ、署名と段階的な公開（[ADR-0009](0009-client-integrity-and-distribution.md)）を通す。
- 失敗の申告は、利用者が送ると決めたときだけ受ける。サイトのホストを含むので、送る前に中身を表示する。自動の計測には、サイトを入れない（[quality.md](../quality.md) の 4.1 節）。
- 2 は、辞書を配る者が入力欄を選べる。「保護をサーバーから変えられない」という原則（[architecture/README.md](../architecture/README.md) の 1.2 節）にも反する。
- 3 は、開いているページを外へ送るか、理由の説明できない判定を端末に入れることになる。

## Consequences

- 良くなること：見つけ方をどれだけ直しても、オリジンの判定は変わらない。
- 引き受けるコスト：サイトの作り替えで壊れてから直るまでに、ストアの審査と段階的な公開の日数がかかる。その間は値のコピーで補う。

## Confirmation

- 型検査：辞書の構造に、オリジンと判定の項目がない。
- 性質（PROP-FILL-004）：任意の辞書で、DT-FILL の結果が変わらない。
- 通しのテスト：試験のサイト 200 と、`site-sim` の動的な欄・偽の欄。
