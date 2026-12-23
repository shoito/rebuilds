# Runbooks: App Store

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材の運用には、2 つの逆の急ぎがある。悪いアプリを早く止めることと、誤って止めたものを早く戻すこと。どちらも、承認の人数を減らして急がない。前もって当番と手順を用意して急ぐ。

## 1. SLI と SLO

| SLI | 良いイベント | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 停止の届き方 | 承認から 15 分・60 分以内に一覧を取ったオンラインの端末 | 95%・99%（NFR-001） | 訓練で外れたらチケット、実際の措置で外れたら呼び出し |
| 停止の一覧の新しさ | CDN の一覧が、最後の公開と同じ連番 | 5 分以内 | 10 分で呼び出し |
| 取得と更新の成功 | 端末の取得・更新のうち成功したもの（空き不足を除く） | 99.5%（NFR-007） | バーンレート |
| 購入の可用性 | 見張りの購入の成功 | 月 99.95%（NFR-009） | バーンレート |
| 購入の後の権利 | 払った後 5 分以内に権利がある | 99.99%（K6） | 10 件で呼び出し |
| 定期購入の遅れ | `next_action_at` から 1 時間以内に処理 | 99.9%（NFR-012） | 遅れ 1 時間で呼び出し |
| 台帳の釣り合い | 5 分ごとの照合の差 | 0 円（NFR-013） | 1 件で呼び出し |
| 審査の時間 | 48 時間以内に決めた提出 | 90%（NFR-006） | 毎日の報告、80% でチケット |
| 承認と署名の照合 | 署名したビルドのうち、有効な承認があるもの | 100%（NFR-005） | 1 件で呼び出し（SEV1） |
| 開発者への通知 | 60 秒以内の最初の送信 | 95%（NFR-015） | 10 分の遅れでチケット |

- 窓は 30 日の移動の窓。エラーバジェットを使い切ったら、信頼性の作業を先にする。
- 「オンラインの端末」は、承認の後の 60 分の間に、ストアへ 1 回でも通信した端末とする。つながらない端末の数は別に示し、割合から隠さない。

## 2. 上限と容量のパラメーター

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| 停止の一覧の取得 | 4 時間ごと（ずらしあり） | [ADR-0002](../decisions/0002-stopping-apps-after-release.md) | なし |
| 自動の更新の量 | 夜の 6 時間でばらす | [ADR-0006](../decisions/0006-variant-delta-and-staged-distribution.md) | `ops.background_update_rate`（下げるだけ） |
| 段階のリリース | 7 日、停止は合計 30 日 | 同上 | 開発者が操作する |
| CDN の振り分け | 2 社 | 同上 | `ops.cdn_drain_<n>`（1 社を外す） |
| 更新の請求の試み | 60 日 | [ADR-0008](../decisions/0008-subscription-lifecycle.md) | `ops.renewal_charging_enabled`（止めるだけ。止めている間は `grace` と同じく使える） |
| 新しい購入 | — | [ADR-0007](../decisions/0007-purchase-and-entitlement-model.md) | `ops.purchases_enabled`（止めるだけ） |
| 自動の承認 | 条件は決定表 | [ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md) | `ops.auto_approval_enabled`（止めるだけ。人の待ち行列に回る） |
| 支払いの一括 | 月 1 回 | [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) | `ops.payouts_enabled`（止めるだけ） |

- `ops.*` を元に戻すときは、作った人と別の人の承認が要る。

## 3. リリースとロールバック

- **ストア自身のデプロイと、開発者のアプリのリリースは別のもの。** この節は前者だけを扱う。
- サービス：検証 → 5% → 25% → 100%。各段で 15 分、指標を比べる。
- `store-verify` と端末のクライアント：社内 → 1% → 10% → 50% → 100%。各段 24 時間。検証の規則を厳しくする変更は、古い目録がすべて通ることを先に確かめる。
- `signing-service`：2 人の承認。前のものを並べて動かし、同じ入力に同じ判断をすることを 24 時間確かめてから替える。
- 決定表・料率・税の表：バージョンと有効の日付を付けて足す。過去のバージョンを変えない。
- DB の変更は、広げる → 移す → 縮めるの順。詳しくは [deploy-and-rollback.md](deploy-and-rollback.md)。

### 3.1 デプロイの時間帯と凍結

| 対象 | 時間帯 | 凍結（直しだけ） |
| --- | --- | --- |
| 購入・台帳・定期購入 | 平日 10〜16 時 | 月末の 2 日前から月初の 3 日、締めと支払いの日 |
| 審査・開発者の画面 | 平日 10〜17 時 | 年末年始 |
| クライアント | 平日 10〜15 時 | 祝日の前日、大きな OS の公開の週 |
| 署名・停止の一覧 | 平日 10〜15 時 | 停止の案件が開いている間 |

## 4. アラートと手順

**作ったもの**

| アラート | 手順 |
| --- | --- |
| すべての障害の一般の手順 | [incident-response.md](incident-response.md) |
| デプロイの後の悪化 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| リージョンの障害 | [disaster-recovery.md](disaster-recovery.md) |
| 公開したアプリの悪い振る舞いの疑い | [malicious-app-stop.md](malicious-app-stop.md) |
| 誤った停止の疑い | [mistaken-stop.md](mistaken-stop.md) |
| 署名の鍵の漏れの疑い、承認のない署名 | [signing-key-compromise.md](signing-key-compromise.md) |

**計画のもの**

| アラート | 手順（予定の名前） | 作る Story |
| --- | --- | --- |
| 定期購入の処理の遅れ | `renewal-backlog.md` | `subscription-state-machine` |
| 台帳の差、提供者との差 | `ledger-mismatch.md` | `reconciliation` |
| 決済の提供者の障害、`unknown` の増加 | `psp-outage.md` | `order-and-payment-attempt` |
| 支払いの失敗、口座の乗っ取りの疑い | `payout-failure.md` | `payout-batch-and-approval` |
| CDN 1 社の障害、公開の日の混雑 | `cdn-outage.md` | `two-cdn-routing` |
| 審査の待ち行列の増加 | `review-backlog.md` | `reviewer-console` |
| 隔離した環境からの通信 | `sandbox-escape.md` | `package-processor-sandbox` |
| 評価と順位の操作の波 | `ranking-manipulation.md` | `integrity-scoring-and-recount` |
| 公的機関の求め | `public-authority-request.md`（法務の L14 の後） | `public-authority-requests` |

- 計画の手順ができるまでは、[incident-response.md](incident-response.md) で対応する。

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| 承認と署名の照合の確認 | 毎日 | セキュリティ |
| 台帳と提供者・銀行の照合の確認 | 毎日 | 経理 |
| 二重の審査の食い違いの見直し | 毎週 | 審査の責任者 |
| 措置と承認者の記録の見直し | 毎週 | T&S、セキュリティ |
| 停止と戻しの訓練（見張りのアプリ） | 毎月 | Ops |
| 当番の呼び出しの訓練（夜間、30 分以内に 2 人） | 四半期ごと | Ops |
| 鍵の事故の訓練（DT-KEY-1）、大阪への切り替え | 半年ごと | セキュリティ、Ops |
| 根の鍵の保管の確認 | 1 年ごと | セキュリティ |
| 中間の鍵の交換 | 1 年ごと | セキュリティ |
| 費用の見直し（転送、審査員） | 毎月 | Ops、PM |
