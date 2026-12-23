---
status: proposed
date: 2026-12-23
---

# ADR-0001: 組版の核は Rust で 1 つだけ作り、サーバーは共通の基盤に置く

## Context

- この題材の中心は、本の組版（文字を行とページに並べること）、位置の表し方、本の権利である。どれも端末の上で動く。サーバーが止まっても、手元の本は読めなければならない。
- 同じ本を、スマートフォン、タブレット、電子ペーパーの端末、投稿者のプレビューの 4 か所で組む。組版を OS ごとに書くと、改行の位置が端末ごとに変わり、直した誤りが別の端末に残る。
- 本家の製品・形式・エンジンを核に使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- 購入・決済・台帳は、すでにほかの題材で設計した。ここでは作り直さない。

## Options

1. **核（組版・位置・ページの数え方・パッケージの読み書き）を Rust の crate で 1 つ作り、各 OS は薄い画面だけを持つ。サーバーは TypeScript と AWS 東京の共通の基盤**
2. OS の組版（TextKit、Android の `StaticLayout`）を使い、OS ごとに調整する
3. WebView とブラウザの組版（CSS）を使う
4. サーバーで組んで、画像として配る

## Decision

1 を採用する。

- **2 を採らない理由**：縦書きとルビの対応が OS ごとに違う。OS の更新で改行が変わり、同じ入力で同じ結果になることを保証できない。
- **3 を採らない理由**：縦書き・ルビは書けるが、端末のブラウザのバージョンで結果が変わる。電子ペーパーの端末では、ブラウザのメモリと描き直しの量が重い。何文字目が何行目にあるかを取り出す処理も遅い。
- **4 を採らない理由**：文字の大きさごとに作り直しが要る。オフラインで大きさを変えられず、読み上げと検索もできない。

### 部品の分類

核は自作する。汎用の部品は、本家と関係のない者が作ったものだけを使う。

| 部品 | 分類 | 選んだもの | 理由 |
| --- | --- | --- | --- |
| 改行、行の調整、ルビ、縦中横、ページの分割 | **核（自作）** | `typeset-core` | この題材の主な論点（[ADR-0003](0003-typesetting-engine.md)） |
| 位置の表し方、改訂の対応表 | **核（自作）** | `book-position` | 同上（[ADR-0002](0002-position-model.md)） |
| 本のパッケージの形と読み書き | **核（自作）** | `book-package` | 同上（[ADR-0005](0005-book-package-and-conversion.md)） |
| 読んだ量の数え方 | **核（自作）** | `read-meter` | 支払いの根拠（[ADR-0008](0008-subscription-reading-and-payout.md)） |
| 使える・使えないの判定 | **核（自作）** | `licence-policy` | 権利の論点（[ADR-0006](0006-licence-and-rights-protection.md)） |
| 文字の形の選択（シェーピング） | 汎用 | HarfBuzz の系統の Rust の実装 | OpenType の仕様に従う部品で、長く使われている |
| 文字の輪郭の塗り | 汎用 | Rust のフォントの描画の crate（`swash` を第 1 の候補） | 改行の位置に影響しない |
| 文字の性質の表 | 公開の標準のデータ | Unicode（[UAX #14](https://www.unicode.org/reports/tr14/)、[UAX #50](https://www.unicode.org/reports/tr50/)） | 表だけを使い、日本語の規則は自作の表で上書きする |
| 画像の復号 | 汎用 | JPEG・PNG・AVIF の復号のライブラリ | 核ではない |
| 本文の書体 | 第三者のデータ | 再配布できるライセンスの明朝とゴシックを、バージョンを固定して同梱する | OS の書体は端末ごとに違い、改行が変わる |
| 暗号 | 汎用と OS | OS の鍵の保管（Secure Enclave、Android Keystore）と、監査を受けたライブラリ | 暗号は自作しない |
| EPUB の検査 | 汎用 | EPUBCheck | 標準への適合の検査。変換は自作する |
| 形態素解析、辞書のデータ | 第三者 | search-and-dictionary の領域で選ぶ | 検索と辞書に使う |
| 読み上げの声 | OS と第三者 | OS の声。アダプターの後ろに置く | [ADR-0011](0011-speech-and-accessibility.md) |

### サーバー

- TypeScript（Hono＋Zod）、Aurora PostgreSQL 18、S3、CloudFront、SQS、AWS 東京。大阪に写しを置く。ほかの題材と同じ形である。
- 変換の Worker は Rust（`book-convert`）。信用しないファイルを開くので、網のない砂場で動かす（[Dropbox の ADR-0032](../../../dropbox/docs/decisions/0032-sandboxed-preview-pipeline.md) の形）。
- 購入は、決済の側の「購入が成立した」という知らせを受けて、本の権利（entitlement）を作るところから始める。決済の状態は [Stripe の ADR-0010](../../../stripe/docs/decisions/0010-payment-intent-state-machine.md)、預かりと台帳は [Stripe の ADR-0003](../../../stripe/docs/decisions/0003-double-entry-ledger.md) を引き継ぐ。

## Consequences

- 良くなること：改行の規則の誤りを 1 か所で直せる。投稿者がプレビューで見たものと、読者の画面が同じ規則で組まれる。
- 引き受けるコスト：組版を自分で作る量が大きい。Rust と Swift・Kotlin の境目の保守が要る。同梱する書体で、アプリが数十 MB 大きくなる。
- WebAssembly に翻訳した核の速さは、端末の本来の速さより遅い。プレビューだけに使うので許す。

## Confirmation

- 依存の一覧の検査で、本家が作った部品と、上の表にない部品が入っていないことを確かめる。
- `typeset-core`・`book-position`・`read-meter`・`licence-policy` が I/O と時計に依存しないことを、crate の依存の検査で確かめる。
- `typeset-poc`（E3 の前）で、基準の端末 3 種での速さを測る。
