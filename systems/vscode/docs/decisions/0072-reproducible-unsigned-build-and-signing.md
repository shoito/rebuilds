---
status: proposed
date: 2026-12-23
---

# ADR-0072: 2 か所で作って一致した成果物だけを署名の境界で署名する

## Context

[ADR-0011](0011-app-update-and-rollback.md) は、署名を別のアカウントに置き、2 人の承認で動かす（[Dropbox の ADR-0052](../../../dropbox/docs/decisions/0052-client-signing-staged-rollout-and-minimum-version.md) を引き継ぐ）。しかし、承認する人は、150 MB の成果物がレビューしたソースから作られたかを目で確認できない。CI のマシンが 1 台破られれば、正しい手順で悪いものに署名する。

OS の側の条件もある。Windows のコード署名の証明書は、2026-03-01 から最長 460 日になった（[DigiCert](https://knowledge.digicert.com/alerts/code-signing-certificates-459-day-validity)）。EV の証明書でも SmartScreen の警告はすぐには消えず、同じ名義で署名し続けて評判を積む（[Microsoft の資料](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)）。macOS は Developer ID の署名と公証が必要である（[Apple の案内](https://support.apple.com/en-us/102445)）。いずれも 2026-12-23 に確認。

## Options

1. **同じソースから、別々の 2 か所で未署名の成果物を作り、一致したら署名する**
2. CI の 1 か所で作り、来歴の証明（provenance）だけを付ける
3. 署名の境界の中で作る

## Decision

1 を採用する。

- 2 か所は、CI の自前のマシン（A）と、`release-build` の資格情報だけを持つ別の場所のマシン（B。Windows は使い捨て、Mac は署名用部屋の実機）にする。管理する資格情報を分ける。アカウントは [ADR-0084](0084-aws-accounts-and-network.md)、マシンは [ADR-0086](0086-macos-and-windows-ci-environments.md) に従う。
- 一致を求めるのは、自分で作る部分（Rust のコア、`launcher`、画面のバンドル、同梱の表）。CEF など上流の作り済みのものは、リポジトリに固定したハッシュとの一致を見る（[ADR-0071](0071-cef-branch-tracking-and-urgent-updates.md)）。
- 時刻、パス、並びの順を固定する。OS の署名は後から付くので、比べるのは**署名前**のファイルである。署名付きのものは、署名を除いた比べ方を公開する（考え方は [Reproducible Builds の資料](https://reproducible-builds.org/docs/embedded-signatures/)。2026-12-23 に確認）。
- 署名の順は、一致の確認、2 人の承認、OS の署名、公証、マニフェスト（`app-repo`）の `targets` の署名。承認画面には、前のリリースからの変更、依存の差、試験結果、2 か所のハッシュを出す。
- Windows の証明書は EV を選ばない。名義を変えず、期限の 90 日前に更新する。署名鍵は書き出せない署名サービスに置く。Microsoft の署名サービスは、コアの外部のツールなので使える（[ADR-0001](0001-stack-process-model-and-original-parts.md)）が、どの業者にするかは、[ADR-0086](0086-macos-and-windows-ci-environments.md) の条件で決める。
- 一致しないときは署名しない。緊急のセキュリティ修正だけは、差がどこかを 2 人が確認して理由を書けば進められる。例外は次の通常のリリースまでに直す。

2 を採らない理由：来歴の証明は、破られた CI も正しく作れる。3 は、署名鍵の隣で、依存の多い作り込みの手順を動かすことになる。

## Consequences

- 良くなること：1 か所の侵害では、偽のアプリに署名できない。外の人も、同じソースから確認する経路ができる（ソースを公開するかは法務の L4・L6 と関わり、決めていない）。
- 引き受けるコスト：macOS と Windows の作るマシンが 2 組必要である。一致を壊す依存を直し続ける。
- 2 か所が同じ悪い依存を取れば、一致してしまう。依存関係の固定と、新しい依存の人の確認で受ける。

## Confirmation

- 毎晩、A と B で作り、違いが出たら次の日のうちに直す。Rust と画面のバンドルが、両方の OS で一致するかは**未検証**で、E15 の最初に確認する。
- 片方の成果物を 1 バイト変え、署名が動かないことを試す。
- 署名の記録と、公開した成果物のハッシュを毎日照合する。
