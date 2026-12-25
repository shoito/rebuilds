---
status: proposed
date: 2026-12-23
---

# ADR-0001: 組版のコアは Rust で 1 つだけ作り、サーバーは共通の基盤に置く

## Context

- この題材の中心は、本の組版（文字を行とページに並べること）、位置の表し方、本の権利である。どれも端末の上で動く。サーバーが止まっても、端末内の本は読めなければならない。
- 同じ本を、スマートフォン、タブレット、電子ペーパーの端末、投稿者のプレビューの 4 か所で組む。組版を OS ごとに書くと、改行の位置が端末ごとに変わり、直した誤りが別の端末に残る。
- 本家の製品・形式・エンジンを核に使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- 購入・決済・台帳は、すでにほかの題材で設計した。ここでは作り直さない。

## Options

1. **核（組版・位置・ページの数え方・パッケージの読み書き）を Rust の crate で 1 つ作り、各 OS は薄い画面だけを持つ。サーバーは TypeScript と AWS 東京の共通基盤**
2. OS の組版（TextKit、Android の `StaticLayout`）を使い、OS ごとに調整する
3. WebView とブラウザの組版（CSS）を使う
4. サーバーで組んで、画像として配る

## Decision

1 を採用する。

- **2 を採らない理由**：縦書きとルビの対応が OS ごとに違う。OS の更新で改行が変わり、同じ入力で同じ結果になることを保証できない。
- **3 を採らない理由**：縦書き・ルビは書けるが、端末のブラウザのバージョンで結果が変わる。電子ペーパーの端末では、ブラウザのメモリと再描画の量が重い。何文字目が何行目にあるかを取り出す処理も遅い。
- **4 を採らない理由**：文字の大きさごとに作り直しが必要である。オフラインで大きさを変えられず、読み上げと検索もできない。

### 部品の分類

コアは自作する。汎用部品は、本家と関係のない者が作ったものだけを使う。

| 部品 | 分類 | 選んだもの | 理由 |
| --- | --- | --- | --- |
| 改行、行の調整、ルビ、縦中横、ページの分割 | **核（自作）** | `typeset-core` | この題材の主な論点（[ADR-0003](0003-typesetting-engine.md)） |
| 位置の表し方、改訂の対応表 | **核（自作）** | `book-position` | 同上（[ADR-0002](0002-position-model.md)） |
| 本のパッケージの形式と読み書き | **核（自作）** | `book-package` | 同上（[ADR-0005](0005-book-package-and-conversion.md)） |
| 読んだ量の数え方 | **核（自作）** | `read-meter` | 支払いの根拠（[ADR-0008](0008-subscription-reading-and-payout.md)） |
| 使える・使えないの判定 | **核（自作）** | `licence-policy` | 権利の論点（[ADR-0006](0006-licence-and-rights-protection.md)） |
| 読む画面の状態 | **核（自作）** | `reader-session` | 位置を更新する条件を、OS ごとに書かない（ADR-0030） |
| 文字の形の選択（シェーピング） | 汎用 | HarfBuzz の系統の Rust の実装 | OpenType の仕様に従う部品で、長く使われている |
| 文字の輪郭の塗り | 汎用 | Rust のフォントの描画の crate（`swash` を第 1 の候補） | 改行の位置に影響しない |
| 文字の性質の表 | 公開の標準データ | Unicode（[UAX #14](https://www.unicode.org/reports/tr14/)、[UAX #50](https://www.unicode.org/reports/tr50/)） | 表だけを使い、日本語の規則は自作の表で上書きする |
| 画像の復号と符号化 | 汎用 | JPEG・PNG・AVIF のライブラリ。復号の部品はアプリに同梱する | OS の対応に頼らず、JPEG の控えを作らない（[ADR-0034](0034-image-variants-and-codecs.md)） |
| 本文の書体 | 第三者のデータ | Noto Serif JP、Noto Sans JP、BIZ UDGothic。バージョンを固定して同梱する（[ADR-0021](0021-bundled-body-fonts.md)） | OS の書体は端末ごとに違い、改行が変わる |
| 暗号 | 汎用と OS | OS の鍵の保管（Secure Enclave、Android Keystore）と、監査を受けたライブラリ。AES-256-GCM、HPKE（RFC 9180）、COSE（RFC 9052）、ハッシュ | 暗号は自作しない（[ADR-0026](0026-package-parts-manifest-and-part-keys.md)、[ADR-0045](0045-licence-document-and-signed-stop-notices.md)） |
| EPUB の検査 | 汎用 | EPUBCheck（Java の実行環境が必要である。サンドボックスの中だけに置く） | 標準への適合の検査。変換は自作する |
| ZIP と XML の読み取り | 汎用 | Rust の crate。上限（大きさ、深さ、数）は自分側で掛ける | 入稿の元を開く（[ADR-0025](0025-conversion-sandbox-and-sealer.md)） |
| 圧縮と、マニフェストの並べ方 | 汎用 | Zstandard、CBOR（RFC 8949） | パッケージの部分とマニフェスト（ADR-0026） |
| 端末の保管 | 汎用 | SQLite | `user.sqlite` と `cache.sqlite`（[ADR-0029](0029-device-storage-by-recoverability.md)） |
| Rust と Swift・Kotlin の境目 | 汎用 | UniFFI | 境目のコードを手で書かない（[ADR-0030](0030-reader-session-in-core.md)） |
| 形態素解析、辞書のデータ | 第三者 | 解析は sudachi.rs と SudachiDict。辞書は JMdict と ejdict-hand。国語辞典は契約で決める（P20） | 語の区切りと辞書に使う（[ADR-0063](0063-word-boundaries-computed-at-conversion.md)、[ADR-0064](0064-dictionary-packs-and-licences.md)） |
| 読み上げの声 | OS と第三者 | OS の声。アダプターの後ろに置く | [ADR-0011](0011-speech-and-accessibility.md) |

### サーバー

- TypeScript（Hono＋Zod）、Aurora PostgreSQL 18、S3、CloudFront、SQS、AWS 東京。大阪に複製を置く。ほかの題材と同じ形である。
- 変換の Worker は Rust（`book-convert`）。信用しないファイルを開くので、ネットワークのないサンドボックスで動かす（[Dropbox の ADR-0032](../../../dropbox/docs/decisions/0032-sandboxed-preview-pipeline.md) の形）。
- 購入は、決済側の「購入が成立した」という通知を受けて、本の権利（entitlement）を作るところから始める。決済の状態は [Stripe の ADR-0010](../../../stripe/docs/decisions/0010-payment-intent-state-machine.md)、預かりと台帳は [Stripe の ADR-0003](../../../stripe/docs/decisions/0003-double-entry-ledger.md) を引き継ぐ。

> 2026-12-23 の注記：領域の設計で決まった部品（ZIP・XML、Zstandard、CBOR、COSE、SQLite、UniFFI、同梱の復号の部品、書体、解析と辞書、`reader-session`）を表に追加した。

## Consequences

- 良くなること：改行の規則の誤りを 1 か所で直せる。投稿者がプレビューで見たものと、読者の画面が同じ規則で組まれる。
- 引き受けるコスト：組版を自分で作る量が大きい。Rust と Swift・Kotlin の境目の保守が必要である。同梱する書体で、アプリが数十 MB 大きくなる。
- WebAssembly に翻訳した核の速さは、端末の本来の速さより遅い。プレビューだけに使うので許す。

## Confirmation

- 依存関係の一覧の検査で、本家が作った部品と、上の表にない部品が入っていないことを確認する。
- `typeset-core`・`book-position`・`read-meter`・`licence-policy` が I/O と時計に依存しないことを、crate の依存関係の検査で確認する。
- `typeset-poc`（E3 の前）で、基準端末 3 種類での速さを測る。
