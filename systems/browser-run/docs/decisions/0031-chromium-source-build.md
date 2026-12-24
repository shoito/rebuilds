---
status: proposed
decide_after: browser-supply-poc が終わり、法務の L10 の結論が出たとき
date: 2026-12-23
---

# ADR-0031: Chromium は公開の stable のタグから、改造せずに自分でビルドする

## Context

どこからブラウザを手に入れるかは、直しの速さと、配布の条件（法務の L10）で決まる。

確かめたこと（2026-12-23）。

- Chrome for Testing は、stable を含む 4 つの段の Linux のバイナリを、機械で読める一覧つきで配る（[配布の説明](https://github.com/GoogleChromeLabs/chrome-for-testing)）。一方、Chromium のセキュリティの FAQ は、Chrome for Testing は自動で新しくならず直しが入っていないことがあるので、信頼しないサイトを開くのに使わないよう書いている（[FAQ](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/security/faq.md)）。
- 同じ FAQ は、直しを入れるのは最新の stable の枝だけで、Chromium を組み込む側が、何をどうビルドしたかに責任を持つ、としている。Chromium を元にした製品の作り手は、早い知らせの一覧に加わることを頼める。
- Linux でのビルドは、空き 100 GB 以上、16 GB を超えるメモリを勧めている（[ビルドの手順](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/linux/build_instructions.md)）。配布の用の設定での時間は、書かれていない（未検証）。

## Options

1. **公開の stable のタグから、改造せずに自分でビルドする**
2. Chrome for Testing のバイナリを使う
3. Linux のディストリビューションの Chromium のパッケージを使う

## Decision

1 を採用する見込みで、`browser-supply-poc` と L10 の後に確定する。

- ソースは、公開の stable のタグ。差分を当てない。ビルドの設定（`gn args`）だけを自分で持ち、その一覧を公開の設定とともに記録する。
- 動画の符号化のうち、使用の条件の確認が要るもの（H.264、AAC など）は、L10 の結論まで含めない。
- ビルドは、秘密も本番の権限も持たない専用の環境で行い、2 回のビルドの結果を比べる。違いの説明できないものは出さない。
- 目標は、公開から検査の終わりまで 10 時間。ビルドに使えるのは 4 時間までとする。

### PoC の終わりの条件

| 測ること | 1 を選ぶ条件 |
| --- | --- |
| ビルドの時間（96 vCPU の機械 1 台） | 4 時間以下 |
| タグの公開と、Chrome の告知の時間の差 | 告知から 2 時間以内にソースが手に入る |
| 互換（`cdp-compat`） | 公開のバイナリと同じ結果 |

満たせなければ 3 を選ぶ。そのときは、パッケージが出るまでの遅れを測り、NFR-009 の 24 時間に入るかを確かめる。

### 退けた理由

- 2 は、Chromium の作り手自身が、信頼しないサイトに使わないよう書いている。常に最新を取れば直しの遅れは小さくできるが、示された用途から外れる。使用の条件の確認も要る。`cdp-compat` の比べる相手としてだけ使う。
- 3 は、出るまでの時間を相手が決める。今の遅れは未検証である。

## Consequences

- 良くなること：直しを待つ相手が、Chromium の公開だけになる。
- 引き受けるコスト：
  - 週に 1 回ほどのビルドと、ビルドの環境の維持。
  - 動画の一部が再生できないサイトがある。動かないものの一覧に書く。

## Confirmation

- イメージの SBOM に、Chromium のタグ、`gn args`、ビルドの要約がある。タグと違うソースなら、CI が止める。
- 四半期の訓練で、公開からイメージまでの時間を測る。
