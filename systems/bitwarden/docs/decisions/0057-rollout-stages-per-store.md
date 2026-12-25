---
status: proposed
date: 2026-12-23
---

# ADR-0057: 段階的な公開をストアごとの仕組みに対応付け、Web は同時に 2 つまでにする

## Context

[ADR-0009](0009-client-integrity-and-distribution.md) の段階は、社内 → 1% → 10% → 50% → 100% で、暗号・形式・ログインに触れる変更は各段 72 時間以上である。しかし、段階の作り方はストアが決めている（どれも 2026-12-23 に確認）。

| 配り先 | できること |
| --- | --- |
| Chrome Web Store | 7 日の実の利用者が 10,000 人を超える項目だけ割合を選べる。割合を上げるのに審査は不要である（[Update](https://developer.chrome.com/docs/webstore/update)）。前のバージョンへのロールバックは、新しい番号で、審査なしに出る（[Rollback](https://developer.chrome.com/docs/webstore/rollback)） |
| Firefox（AMO） | 割合の公開を公式文書で見つけられなかった。Mozilla の意見の場に、これを求める要望がある（[Mozilla Connect](https://connect.mozilla.org/t5/ideas/gradual-roll-out-capabilities/idi-p/32129)、検索の要約で確認）。ないものとして設計する。巻き戻しは、直前の承認済みのものを新しい番号で出し直す（[Version rollback](https://extensionworkshop.com/documentation/publish/version-rollback/)） |
| App Store | 7 日で 1、2、5、10、20、50、100% の決まった段階。止めるのは合計 30 日まで。利用者は手動でいつでも取れる（[Phased release](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases)） |
| Google Play | 割合を選べ、止めて再開できる。受け取った人は、そのバージョンに残る（[Staged rollouts](https://support.google.com/googleplay/android-developer/answer/6346149)） |

Web には、別の難しさがある。段階的な公開は「人によって違うものを返す」ことで、狙い撃ちの攻撃と形が同じになる。

## Options

1. **ストアの段階を、72 時間の条件を満たすように止めながら使う。Web は、記録にある 2 つのバージョンまでを無作為に配る**
2. ストアの段階をそのまま使い、72 時間の条件を外す
3. Web を、アカウントの割合で段階に分ける

## Decision

1 を採用する。段階の対応は [client-release.md](../architecture/client-release.md) の 4.4 節の表を正とする。

- **App Store**：1%・10%・50% の日に止め、各 72 時間にしてから進める。止める日数は合計 6 日で、土日をまたぐ分を足しても 30 日の枠に収まる。
- **Firefox**：割合で分けられない前提で、Chrome が 50% で 72 時間を過ぎた後に出す。
- **Chrome**：10,000 人を超えるまでは、試験用の別の項目（社内と、募った 300 人）を先に出し、本体は 100% で出す。
- **Web**：同時に配るのは、前と新の 2 つまで。どちらになるかは、ページを開いた時の乱数だけで決める。配信側は、アカウント、Cookie、IP で分けない。両方とも公開の記録にあるので、外から見て、2 つのどれでもないものは異常と言える。
- 止めるのは自動、進めるのは人（2 人）。少ない件数での判定は [VS Code の ADR-0070](../../../vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md) を引き継ぎ、「止まらなかった」を「悪くない」と読まない。
- 緊急修正は、段階の時間を Ops と暗号担当の 2 人で縮められる。ビルドの一致、2 人の署名、公開の記録は縮めない。

2 は、暗号の誤りが見つかる前に全員へ届く。3 は、配信側がアカウントを知ることになり、「この人にはこれ」と返す仕組みを自分で作ってしまう。

## Consequences

- 良くなること：形式の誤りの広がりを、止められる段階で見つけられる。Web の配信に、人を選ぶ機能がない。
- 引き受けるコスト：暗号に触れる変更は、iOS で社内の段階の始めから 100% まで 17 日ほどかかる。Firefox の利用者は、修正も遅れて届く。
- 残存リスク：iOS は、段階と関係なく手動で取れる。Chrome の初めの時期は、本体の段階がない。

## Confirmation

- 表駆動：DT-REL-003 の止める条件。
- 構成の検査：Web の配信の設定に、アカウント・Cookie・IP・ヘッダーで出し分ける規則がない。
- 訓練：検証環境で 1% の段階に壊れた形式を混ぜ、次の段階に進まないことを確認する。
