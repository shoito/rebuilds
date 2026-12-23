---
status: proposed
date: 2026-12-23
---

# ADR-0086: 機能の試験は借りた機械、遅れの計測は自前の実機、署名は別の機械で行う

## Context

変更のほとんどは、macOS と Windows の両方で確かめないとマージできない（AGENTS.md）。CI の機械には、互いに合わない求めがある。

- **機能の試験**：毎回きれいで、数を増やせること。
- **遅れの計測**：毎回同じ機械で、隣の負荷がないこと（[ADR-0003](0003-keystroke-path-and-latency-budget.md)）。基準の機械は `ref-mac` と `ref-win` である。
- **リリースのビルド**：2 か所の別々の機械で作り、一致を見る（[ADR-0072](0072-reproducible-unsigned-build-and-signing.md)）。
- **署名と公証**：エージェントと PR のコードが触れないこと（[ADR-0010](0010-agent-boundaries.md)）。

## Options

1. **用途ごとに機械を分ける。機能は GitHub の用意した機械、遅れは自前の実機、署名は `signing-prod` の中**
2. 全部を自前の実機で行う
3. 全部を AWS で行う（Mac は EC2 Mac）

## Decision

1 を採用する。

| 用途 | 機械 | 秘密 | 動かせるもの |
| --- | --- | --- | --- |
| 機能の試験、夜ごとの注入、PR のビルド | GitHub の用意した macOS（arm64、3 コア、7 GB）と Windows（公開の倉庫では 4 コア、16 GB。非公開では 2 コア、8 GB） | 持たない | 全部の PR |
| 遅れの計測 | `ref-mac` 2 台、`ref-win` 2 台。社内の鍵のかかる場所、専用の網 | 持たない | 本体の倉庫の PR だけ。フォークの PR は、メンテナーが中身を見て印を付けてから |
| リリースのビルド A | 自前の `build-mac`・`build-win` 各 1 台 | 持たない | マージの済んだ `main` とリリースの枝だけ |
| リリースのビルド B | 鍵の部屋の実機 `verify-mac` 1 台と、`release-build` のアカウントの使い捨ての Windows | 持たない | 同じ |
| 署名、公証 | 鍵の部屋の実機 `sign-mac` 1 台と、`signing-prod` の Windows。リリースの時だけ電源を入れる・確保する | 署名を頼む資格だけ。鍵は書き出せない置き場 | 決めた手順だけ。PR のコードと試験は動かさない |

- 機械の仕様は [GitHub の資料](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) による。arm64 の macOS では、入れ子の仮想化が使えない。コンテナの要る試験（レジストリ、Aurora）は Linux で行う。
- 遅れの計測の 2 台のうち 1 台が関門、もう 1 台が夜ごとと予備である。較正と合否の決め方は [ADR-0081](0081-latency-marks-and-paired-gate.md) が持つ。1 本の PR で約 18 分使う。
- **Mac は EC2 を使わず、鍵の部屋に置く実機にする。** 東京の EC2 Mac は Intel の `mac1` だけで、Apple のチップの型がない（[リージョンごとの型の一覧](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html)。2026-12-23 に確認）。S1 で配るのは arm64 で（P12。2026-12-23 に PM が決定）、東京と大阪の外に資源を作らない決まり（[ADR-0084](0084-aws-accounts-and-network.md)）もある。
- **2 か所の独立**：`build-mac`（A）と `verify-mac`（B）は、部屋、管理する人、網、OS を入れる元を分ける。A の側の人は、鍵の部屋に 1 人で入れない。どちらも仕事のたびに OS の利用者を作り直し、毎週 OS を入れ直す。B の機械は `release-build` の役割だけを、短い期限で引き受ける。
- `sign-mac` は `signing-prod` の役割だけを引き受け、ふだんは電源を切る。使うには 2 人が要る。B とは別の機械にする。依存の多いビルドを、署名の資格の隣で動かさないためである。
- 東京に Apple のチップの型が出たら、B と署名を EC2 Mac に移すかを見直す。EC2 Mac は、最短 24 時間の確保が要る（[EC2 Mac の資料](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-mac-instances.html)）。

> 2026-12-23 の注記：初めは B と署名を EC2 Mac に置き、東京に型がなければ実機とする、と書いていた。型がないことを確かめたので、実機を今の結論にした。どこに置くか、だれが鍵を持つかは Ops の判断を待つ。

- **署名の鍵**：Windows は、認証局が持つ、鍵を書き出せない署名のサービスを使う。選ぶ条件は、ハッシュだけを送ること、`signing-prod` の短い資格で頼めること、使うたびの記録、日本の法人が契約できること。どの業者かは、E15 の前に見積もりを取って決める。macOS の Developer ID は、KMS の書き出せない鍵で署名できるかを `cef-update-poc` と合わせて確かめる（**未検証**）。できなければ、リリースの時だけ鍵束を開く形にし、2 人で行う。
- 未署名の成果物は、ハッシュと、作った場所の証明を付けて `shared` に置く。署名の前の確かめは ADR-0072 に従う。
- `ref-*` の機械は、毎回の試験で新しい OS の利用者を作り、終わったら消す。毎週、OS を入れ直す。

2 を採らない理由：きれいな状態を保つ仕事と、混む時の台数の両方を自分で持つ。1 台の Mac で動かせる仮想の macOS は、使用の条件で 2 つまでである（[macOS Tahoe の使用許諾](https://www.apple.com/legal/sla/docs/macOSTahoe.pdf)の 2B。2026-12-23 に確認）。3 を採らない理由：Mac の 24 時間の確保が、数分の PR の試験に合わない。基準の機械とも型が違う。

## Consequences

- 良くなること：PR のコードが動く機械に、署名と本番の秘密が 1 つもない。遅れの数字が、隣の仕事で揺れない。
- 引き受けるコスト：実機 8 台（`ref-*` 4、`build-*` 2、`verify-mac`、`sign-mac`）と、署名の Mac の予備 1 台の世話、鍵の部屋。CI の費用は月 約 3,300 USD（[infrastructure.md](../architecture/infrastructure.md) の 4.7 節）。GitHub が止まると、機能の試験が止まる。その間はマージしない。急ぎの安全の修正のために、`ref-*` の機械で最小の試験を回す手順を持つ。

## Confirmation

- CI の設定の検査：署名の役割を引き受けられる仕事が、`signing-prod` の手順だけであること。フォークの PR から `ref-*` を選べないこと。
- 半年ごとに、GitHub の機械なしで急ぎの修正を作る訓練を行う。
