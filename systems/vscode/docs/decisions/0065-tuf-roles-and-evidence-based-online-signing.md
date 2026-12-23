---
status: proposed
date: 2026-12-23
---

# ADR-0065: 拡張とアプリの目録を分け、拡張の目録は証拠を確かめて自動で署名する

## Context

[ADR-0007](0007-extension-registry-supply-chain.md) は TUF の形の目録を、[ADR-0011](0011-app-update-and-rollback.md) は同じ形をアプリに使うと決めた。役割の分け方と、だれの承認で署名するかが残る。

食い違う求めがある。検査に通った拡張は、人を待たずに `Published` になる（ADR-0007 の状態の図）。一方、[ADR-0010](0010-agent-boundaries.md) はアプリと目録の署名を 2 人の承認だけで動かし、[runbooks/README.md](../runbooks/README.md) の 3 節は timestamp の外の署名を人の承認とする。月 400 回、多い日は 20 回の公開を毎回 2 人で署名すれば、読まずに押す。

TUF の仕様は、手元が信じて入れるファイルの役割に、つながった鍵を使わないことを求める（[仕様](https://theupdateframework.github.io/specification/latest/)）。PyPI の PEP 458 は、速い公開のために、つながった鍵の役割に任せ、その代わりに残る危険を書いている（[PEP 458](https://peps.python.org/pep-0458/)。どちらも 2026-12-23 に確認）。

## Options

1. **目録を 2 つに分ける。アプリは 2 人の承認。拡張は、つながらない `targets` が、証拠を確かめる署名の役割に任せる**
2. 目録は 1 つ。全部を 2 人の承認で署名する
3. 目録は 1 つ。全部を自動で署名する

## Decision

1 を採用する。

- **アプリの目録**（`app-repo`）と**拡張の目録**（`ext-repo`）は、root の鍵の組も別にする。拡張の側の鍵が全部漏れても、アプリの更新は偽れない。
- 拡張の役割は次のとおり。期限が過ぎた目録では、新しく入れず、更新しない。

| 役割 | 鍵と承認 | 期限 | 中身 |
| --- | --- | --- | --- |
| `root` | オフライン、5 人のうち 3 人 | 1 年 | 役割の鍵 |
| `targets` | 署名の境界の鍵。2 人の承認 | 90 日 | 下の 2 つへの任せ方だけ。拡張を直接載せない |
| `ext-bin-00`〜`ff` | `metadata-signer` の鍵。**証拠の検査** | 14 日 | 拡張のバージョン、ハッシュ、公開の時刻、権限 |
| `control` | 同じ境界の別の鍵。**人のパスキーの検査** | 7 日 | 止める一覧、広がりの一時停止 |
| `snapshot` | 自動 | 7 日 | 全部の役割のバージョン |
| `timestamp` | 自動。1 時間ごとと、`control` の変更の直後 | 24 時間 | `snapshot` のバージョンと、署名の時刻 |

- **証拠の検査**：`metadata-signer` は、本番と別のアカウントにあり、次の全部を自分で確かめる。公開者の証拠が束のハッシュに結ばれている（[ADR-0063](0063-publisher-identity-and-names.md)）。`registry-scan` の署名の付いた結果が DT-REG-001 で `Published` になる。`Held` だったものは、審査の人のパスキーの応答がある（[ADR-0064](0064-publication-scan-and-human-review.md)）。同じ名前とバージョンを前に署名していない。
- `Blocked` にする・外すは別の 2 人、`Yanked` と広がりの停止は 1 人のパスキーの応答を、変更の中身のハッシュに結んで求める。応答を署名の側で確かめる形は [Netskope の ADR-0034](../../../netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md) を引き継ぐ。
- アプリの目録は、`targets` を 2 人の承認で署名する。`snapshot` と `timestamp` は自動。段階を進めることも `targets` の変更なので、2 人の承認になる。
- 256 の区切りは、名前のハッシュで分ける。1 つの公開で変わるのは 1 つの区切りと `snapshot` だけになる。

2 を採らない理由：承認が形だけになる。3 は、拡張の側の侵害がアプリに及ぶ。

## Consequences

- 良くなること：`registry-api` か `registry-scan` の片方が破られても、偽の拡張は載らない。人の承認は、重い判断にだけ残る。
- 引き受けるコスト：`metadata-signer` 自体が破られれば、偽の拡張を載せられる。24 時間の待ちと、外の見張り（目録と DB の照らし合わせ）で見つけ、`targets` を作り直して鍵を替える。
- ADR-0010 の 1 行目と runbooks の 3 節の「人の承認」は、アプリの目録と、`targets`・`root` に当てる、と読む。文の直しは統合で行う。

## Confirmation

- 拒否の側の試験（PROP-REG-001）：`registry-api` の権限だけ、`registry-scan` の鍵だけで、署名 0。
- 1 時間ごとに、目録の全部の行と、DB・証拠を照らし合わせる。余分な行 1 件で呼び出す。
- 鍵の入れ替えの訓練を、半年ごとに試験用の目録で行う。
