# Runbooks: App Store

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材の運用には、2 つの逆の急ぎがある。悪いアプリを早く止めることと、誤って止めたものを早く戻すこと。どちらも、承認の人数を減らして急がない。事前に当番と手順を用意して急ぐ。

## 1. SLI と SLO

| SLI | 良いイベント | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 停止の届き方 | 承認から 15 分・60 分以内に一覧を取ったオンラインの端末 | 95%・99%（NFR-001） | 訓練で外れたらチケット、実際の措置で外れたら呼び出し |
| 停止リストの新しさ | CDN の一覧が最後の公開と同じ連番 | 5 分以内 | 10 分で呼び出し |
| 停止リストのヘッドの古さ | ヘッドの `issued_at` からの時間（1 時間ごとに出し直す） | 2 時間以内 | 呼び出し。24 時間を超えると、全端末で新しい入手が止まる |
| 取得と更新の成功 | 端末の取得・更新のうち成功したもの（空き不足を除く） | 99.5%（NFR-007） | バーンレート |
| 購入の可用性 | 監視用購入の成功 | 月 99.95%（NFR-009） | バーンレート |
| 購入後の権利 | 支払った後 5 分以内に権利がある | 99.99%（K6） | 10 件で呼び出し |
| 結果の分からない請求 | `unknown` の最も古い経過時間 | 24 時間以内 | 24 時間で呼び出し。72 時間で人が確認する |
| 止める印の残り | `billing_holds` が 7 日を超えた契約（措置とチャージバックの印を除く） | 0 件 | チケット |
| 返金の決定 | 2 営業日以内に決めた案件 | 95% | 待ち行列の報告、`refund-surge` |
| 定期購入の遅れ | `next_action_at` から 1 時間以内に処理 | 99.9%（NFR-012） | 遅れ 1 時間で呼び出し |
| 台帳の貸借の一致 | 5 分ごとの照合の差 | 0 円（NFR-013） | 1 件で呼び出し |
| 審査の時間 | 「ストアの時間」で 48 時間以内に決めた提出。全体と、人が見た分を分けて出す | どちらも 90%（NFR-006） | 毎日の報告、80% でチケット |
| 自動検査 | 2 時間以内にすべて終わった提出。`inconclusive` の割合も並べる | 99% | チケット |
| 公開の反映 | 公開を押してから、店の画面が替わるまで | p95 60 秒 | 10 分の遅れでチケット |
| 検索 | 検索の可用性と、措置から結果に出なくなるまで | 99.9%、p99 60 秒 | 呼び出し |
| 承認と署名の照合 | 署名したもののうち、有効な承認があるもの。件数は 5 分ごと、すべては毎日 | 100%（NFR-005） | 1 件で呼び出し（SEV1） |
| 開発者への通知 | 60 秒以内の最初の送信 | 95%（NFR-015） | 10 分の遅れでチケット |
| 開発者への支払い | 期日までに着金した開発者。見直しの日を過ぎた保留は 0 件 | 99.9%（K7） | その日のうちに経理が見る |

- ウィンドウは 30 日のローリングウィンドウ。エラーバジェットを使い切ったら、信頼性の作業を先にする。
- 「オンラインの端末」は、承認後の 60 分間に、ストアへ 1 回でも通信した端末とする。つながらない端末数は別に示し、割合から隠さない。

## 2. 上限と容量のパラメーター

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| 停止リストの取得 | 4 時間ごと（ずらしあり） | [ADR-0002](../decisions/0002-stopping-apps-after-release.md) | なし |
| 自動更新の量 | 夜の 6 時間でばらす | [ADR-0006](../decisions/0006-variant-delta-and-staged-distribution.md) | `ops.background_update_rate`（下げるだけ） |
| 段階的なリリース | 7 日、停止は合計 30 日 | 同上 | 開発者が操作する |
| CDN の振り分け | 2 社 | 同上 | `ops.cdn_drain_<n>`（1 社を外す） |
| 更新の請求の試行 | 60 日 | [ADR-0008](../decisions/0008-subscription-lifecycle.md) | `ops.renewal_charging_enabled`（止めるだけ。止めている間は `grace` と同じく使える） |
| 新しい購入 | — | [ADR-0007](../decisions/0007-purchase-and-entitlement-model.md) | `ops.purchases_enabled`（止めるだけ） |
| 自動承認 | 条件は決定表 | [ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md) | `ops.auto_approval_enabled`（止めるだけ。人の待ち行列に回る） |
| 支払いの一括 | 月 1 回 | [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) | `ops.payouts_enabled`（止めるだけ） |
| メールだけの復旧 | 1 アカウントに 1 日 3 回 | [ADR-0103](../decisions/0103-recovery-strength-and-staged-return.md) | `ops.weak_recovery_enabled`（止めるだけ。リカバリーコードの復旧は続く） |
| 自動の返金 | 条件は DT-RFN-001 | [ADR-0061](../decisions/0061-refund-cases-and-automatic-lines.md) | `ops.auto_refund_enabled`（止めるだけ。人の待ち行列に回る） |
| 別の決済・外へのリンクの印 | — | [ADR-0088](../decisions/0088-payment-route-tokens-and-notices.md) | `ops.route_tokens_enabled`（新しい印を止めるだけ） |
| パックの掃除 | 1 回に全体の 5% まで | [ADR-0040](../decisions/0040-pack-retention-and-sweep.md) | `ops.pack_sweep_enabled`（止めるだけ） |
| ランキングの公開 | 1 時間ごと | [ADR-0081](../decisions/0081-charts-window-and-contribution-caps.md) | `ops.chart_publish_enabled`（止めるだけ。最後の正しい回を出す） |
| 不正の規則 | 規則のバンドル | [ADR-0083](../decisions/0083-integrity-events-decisions-and-recount.md) | `ops.integrity_rule_disabled`（規則を 1 つずつ止めるだけ。止めた後に数え直す） |
| 停止リストの取得量 | 最大 約 3.3 万回/秒、約 2.7 Gbps（S1、想定） | [architecture/README.md](../architecture/README.md) の 2 節 | なし。CDN との契約の大きさに入れる |

- `ops.*` を元に戻すときは、作った人と別の人の承認が必要である。

## 3. リリースとロールバック

- **ストア自身のデプロイと、開発者のアプリのリリースは別のもの。** この節は前者だけを扱う。
- サービス：検証 → 5% → 25% → 100%。各段階で 15 分、指標を比べる。
- `store-verify` と端末のクライアント：社内 → 1% → 10% → 50% → 100%。各段 24 時間。検証の規則を厳しくする変更は、古いマニフェストがすべて通ることを先に確認する。
- `signing-service`：2 人の承認。前のものを並べて動かし、同じ入力に同じ判断をすることを 24 時間確認してから替える。
- 決定表・料率・税の表：バージョンと有効の日付を付けて足す。過去のバージョンを変えない。
- DB の変更は、広げる → 移す → 縮めるの順。詳しくは [deploy-and-rollback.md](deploy-and-rollback.md)。

### 3.1 デプロイの時間帯と凍結

| 対象 | 時間帯 | 凍結（直しだけ） |
| --- | --- | --- |
| 購入・台帳・定期購入 | 平日 10〜16 時 | 月末の 2 日前から月初の 3 日、締めと支払いの日 |
| 審査・開発者の画面 | 平日 10〜17 時 | 年末年始 |
| クライアント | 平日 10〜15 時 | 祝日の前日、大きな OS の公開の週 |
| 署名・停止リスト | 平日 10〜15 時 | 停止の案件が開いている間 |

## 4. アラートと手順

**作ったもの**

| アラート | 手順 |
| --- | --- |
| すべての障害の一般の手順 | [incident-response.md](incident-response.md) |
| デプロイ後の悪化 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| リージョン障害 | [disaster-recovery.md](disaster-recovery.md) |
| 公開したアプリの悪い振る舞いの疑い | [malicious-app-stop.md](malicious-app-stop.md) |
| 誤った停止の疑い | [mistaken-stop.md](mistaken-stop.md) |
| 署名鍵の漏れの疑い、承認のない署名 | [signing-key-compromise.md](signing-key-compromise.md) |

**計画のもの**

| アラート | 手順（予定の名前） | 作る Story |
| --- | --- | --- |
| 定期購入の処理の遅れ | `renewal-backlog.md` | `subscription-state-machine` |
| 台帳の差、提供者との差 | `ledger-mismatch.md` | `reconciliation` |
| 決済プロバイダーの障害、`unknown` の増加 | `psp-outage.md` | `order-and-payment-attempt` |
| 支払いの失敗、口座の乗っ取りの疑い | `payout-failure.md` | `payout-batch-and-approval` |
| CDN 1 社の障害、公開日の混雑 | `cdn-outage.md` | `two-cdn-routing` |
| 審査待ち行列の増加 | `review-backlog.md` | `reviewer-console` |
| 隔離した環境からの通信 | `sandbox-escape.md` | `package-processor-sandbox` |
| 評価と順位の操作の急増 | `ranking-manipulation.md` | `integrity-scoring-and-recount` |
| 公的機関の求め | `public-authority-request.md`（法務の L14 の後） | `public-authority-requests` |
| 停止リストのヘッドが古い | `stoplist-head-stale.md` | `stoplist-head-heartbeat` |
| 端末が正しいアプリを拒否する報告の急増 | `verify-regression.md` | `install-agent-verify-order` |
| パックの掃除の誤り | `pack-restore.md` | `pack-sweep` |
| 監視のハートビートが止まった | `watch-heartbeat-lost.md` | `watch-account-and-heartbeats` |
| 監査ログのハッシュチェーンが切れた | `audit-chain-broken.md` | `operator-access-and-audit-log` |
| 人とアプリの組がログにある | `linkage-found-in-logs.md` | `data-class-registry-and-log-allowlist` |
| 審査員の鍵の漏れの疑い | `reviewer-key-compromise.md` | `reviewer-decision-signatures` |
| 開発者のアカウントの乗っ取りの疑い | `developer-account-takeover.md` | `developer-restrictions-and-appeal` |
| 買い手の復旧の申請の急な増加、乗っ取りの急増 | `buyer-account-takeover.md` | `buyer-recovery-and-holds` |
| マルウェアの型の誤り | `malware-signature-false-positive.md` | `static-checks` |
| 返金の申請の急増 | `refund-surge.md` | `refund-rules-and-queue` |
| 承認のない未成年の請求（K10） | `minor-charge-without-approval.md` | `ask-guardian` |
| ほかのストアの認可の停止 | `alternative-store-suspension.md`（L1・P6 の後） | `alternative-store-registry` |

計画のジョブ手順（アラートではない）：中間の鍵の年 1 回の交換 `intermediate-key-rotation.md`（`key-rotation-drill`）、ルート鍵のセレモニー `root-ceremony.md`（`root-key-ceremony`）。

計画の手順に入れること：

| 手順 | 入れること |
| --- | --- |
| `renewal-backlog.md` | `ops.renewal_charging_enabled` の切り方と戻し方、期間の終わりの早い順の追いつき、当日の件数の照合 |
| `ledger-mismatch.md` | `ledger_rejects` の見方、シャドー計算の差、締めを止める手順 |
| `psp-outage.md` | `unknown` の数の見方、72 時間の人の確認、購入の受け付けの停止と再開 |
| `payout-failure.md` | 提供者の停止、途中で落ちた一括、口座の乗っ取り、期日の遅れの通知 |
| `buyer-account-takeover.md` | `ops.weak_recovery_enabled` の止め方、`takeover_lock` の争いの決め方と、外す前の見直しの手伝い方（DT-ACC-004）、購入済みアイテムを止めないことの確認、返金へのつなぎ、東京から大阪へ切り替えた時の待ちの置き直し |
| `developer-account-takeover.md` | `submission_hold`、証明書の取り消し、口座の保留、出たバージョンの確認、復旧の手順（DT-ACC-006）と緊急の修正での本人の確認方法 |
| `cdn-outage.md` | DT-DLV-003、1 社を外す・10% ずつ戻す |
| `review-backlog.md` | 緊急の受け付けの止め方、待ち時間の公開、人の追加し方。自動承認の条件を緩めない |
| `sandbox-escape.md` | ハッシュの作り直し、署名の止め方 |
| `ranking-manipulation.md` | 急な増えが正しい反応かの見方（公開したビルド、障害、報道）、前の回との比較で止まったときの確認 |
| `public-authority-request.md` | 代表の番号へのかけ直し、停止と情報の 2 つに分ける手順、緊急の 2 人、拒否の方法 |

- 計画の手順ができるまでは、[incident-response.md](incident-response.md) で対応する。

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| 承認と署名の照合の確認 | 毎日 | セキュリティ |
| JIT の権限の抜き取り | 毎日 | セキュリティ |
| `identity_links` の重なりの待ち行列 | 毎日 | T&S |
| 未成年の注文と承認の照合の確認（K10） | 毎日 | CS |
| 台帳と提供者・銀行の照合の確認 | 毎日 | 経理 |
| 二重審査の食い違いの見直し | 毎週 | 審査の責任者 |
| 措置と承認者の記録の見直し | 毎週 | T&S、セキュリティ |
| 異議の取り消しの率と、条ごとの食い違い | 毎週 | 審査の責任者 |
| 率・税の行の 90 日先の検査の確認 | 毎週 | 経理 |
| `legal.*` の空の鍵一覧 | 毎週 | 法務、PM |
| 締めと支払いの一括、別の決済の手数料の請求 | 毎月 | 経理 |
| 国外の売上の年の合計の確認 | 毎月 | 経理 |
| 透明性レポートの月の数の確定 | 毎月 | 法務、QA |
| 数えなかった評価の抜き取り、星ごとの消した率の見直し | 毎月 | T&S |
| 審査員の公開鍵の一覧の棚卸し | 毎月 | セキュリティ |
| 承認のない署名の注入（検証環境） | 毎月 | セキュリティ |
| 役割の組の見直し | 四半期ごと | セキュリティ |
| 別の決済の報告の監査、自社と他社の審査の比較 | 四半期ごと | 法務、監査担当 |
| 偽の公的機関の求めの訓練 | 半年ごと | 法務 |
| 翌年の営業日の表 | 毎年 10 月 | 経理 |
| 停止と解除の訓練（監視用アプリ。2 つ続けて止める場合も測る） | 毎月 | Ops |
| 当番の呼び出しの訓練（夜間、30 分以内に 2 人） | 四半期ごと | Ops |
| 鍵の事故の訓練（DT-KEY-001）、大阪への切り替え | 半年ごと | セキュリティ、Ops |
| ルート鍵の保管の確認 | 1 年ごと | セキュリティ |
| 中間の鍵のローテーション | 1 年ごと | セキュリティ |
| 費用の見直し（転送、審査員） | 毎月 | Ops、PM |
