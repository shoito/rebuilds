# Roadmap: App Store

## 進め方の原則

- **止める力を先に、広げる力を後に。** E9（公開後の措置）が訓練を通るまで、外の開発者のアプリを公開しない。
- **細い 1 本を最初に通す（walking skeleton）。** 合成のアプリを提出 → 人の承認 → 署名 → 1 台の端末 → A4 で停止 → 戻し、まで通す。購入はその後に追加する。
- **PoC を先にする。** 転送量、端末の検証の速さ、停止の届き方は、想定のまま本体を作らない。
- **契約を先に固定する。** 端末との契約（DC-1〜DC-9）、マニフェスト、停止リストの形式は、一度端末に載ると直しにくい。E8 の前に形を固める。
- **規則は 1 つのコードに置く。** 遷移、権利、署名の検証、料率は、それぞれ 1 か所だけが決める。
- **法務待ちの Story は承認しない。** 作っておけるのは、`legal.*` が空なら閉じる形までである。

## Epic

PM が持つ。変更の一覧は、各変更の `spec.md` の frontmatter（`epic`）から集計する。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 | 基盤 | 未着手 |
| E2 | 開発者の登録 | 未着手 |
| E3 | アプリと提出 | 未着手 |
| E4 | 自動の解析 | 未着手 |
| E5 | 審査 | 未着手 |
| E6 | 署名と鍵 | 未着手 |
| E7 | 配信 | 未着手 |
| E8 | 端末の契約とクライアント | 未着手 |
| E9 | 公開後の措置 | 未着手 |
| E10 | 購入と権利 | 未着手 |
| E11 | 価格・税・台帳 | 未着手 |
| E12 | 定期購入 | 未着手 |
| E13 | 返金と通知 | 未着手 |
| E14 | 家族と未成年 | 未着手 |
| E15 | 開発者への支払い | 未着手 |
| E16 | 検索・順位・レビュー | 未着手 |
| E17 | 開いた経路 | 未着手 |
| E18 | 法令の対応と GA の判定 | 未着手 |

E19 以降（MVP の後）：検索の広告、編集の特集、企業の中だけの配布、試験の配布、ゲームの機能、別のストアの運営。

### Epic の依存

アプリの流れの依存を示す。E1 はすべての前提、E18 はすべての後なので省いた。

```mermaid
flowchart LR
    e2["E2 開発者"] --> e3["E3 提出"]
    e3 --> e4["E4 自動の解析"]
    e4 --> e5["E5 審査"]
    e5 --> e6["E6 署名"]
    e6 --> e7["E7 配信"]
    e6 --> e8["E8 端末"]
    e7 --> e9["E9 措置"]
    e8 --> e9
    e9 --> e16["E16 検索・レビュー"]
```

お金の流れの依存を示す。E11 は、E10 の最初の注文より前に、仕訳の型だけを決めておく。

```mermaid
flowchart LR
    e8["E8 端末"] --> e10["E10 購入と権利"]
    e11["E11 価格・税・台帳"] --> e10
    e10 --> e12["E12 定期購入"]
    e10 --> e13["E13 返金と通知"]
    e10 --> e14["E14 家族と未成年"]
    e11 --> e15["E15 支払い"]
    e13 --> e15
    e14 --> e17["E17 開いた経路"]
    e15 --> e17
```

### Story

領域の文書の Story の節をまとめたもの。中身と受け入れの要点は各文書にある。行の中の順は、作る順の案である。

| Epic | Story |
| --- | --- |
| E1 | `aws-accounts-and-network`、`aurora-three-clusters-and-rls`、`outbox-and-inbox`、`operator-access-and-audit-log`、`flags-and-legal-config`、`agent-identity-deny-tests`、`data-class-registry-and-log-allowlist`、`watch-account-and-heartbeats` |
| E2 | `portal-passkeys-and-sessions`、`developer-enrolment-and-identity`、`organisation-roles`、`agreement-versions`、`app-transfer`、`developer-restrictions-and-appeal`、`account-recovery-cooldown`、`ci-submission-credentials` |
| E3 | `app-build-version-model`、`submission-upload`、`listing-revisions`、`re-review-class-table`、`server-side-content-declaration`、`publish-gate-and-live-pointer`、`rollback-and-republish` |
| E4 | `package-processor-sandbox`、`static-checks`、`downloaded-code-rules`、`dynamic-analysis-farm`、`similar-app-detection`、`finding-evaluation-suite`、`post-release-recheck` |
| E5 | `review-triage-poc`、`submission-state-machine`、`review-queue-and-clocks`、`reviewer-console`、`guideline-versions-and-precedents`、`double-review-sampling`、`expedite-and-appeal`、`auto-approval-shadow` |
| E6 | `store-verify-device-poc`、`root-hsm-pq-survey`、`signing-throughput-poc`、`signature-envelope`、`trust-bundle`、`root-key-ceremony`、`signing-service`、`reviewer-decision-signatures`、`developer-certificates`、`signing-ledger-reconciliation`、`reproducible-build-for-verify-and-signing`、`key-rotation-drill` |
| E7 | `delta-ratio-poc`、`cdn-price-poc`、`variant-builder`、`chunk-store-and-manifest`、`pack-builder`、`release-pointer-and-url`、`two-cdn-routing`、`phased-release`、`crash-rate-auto-pause`、`preload-and-update-pacing`、`pack-sweep`、`update-size-report` |
| E8 | `pre-swap-query-poc`（最初に行う）、`device-contract-suite`、`install-agent-verify-order`、`buyer-passkeys-and-sessions`、`client-install-and-update`、`atomic-swap-and-recovery`、`client-stoplist-check`、`launch-paths-inventory`、`disabled-app-screen`、`contract-version-negotiation`、`rating-prompt-quota`、`client-accessibility` |
| E9 | `stop-propagation-poc`、`enforcement-actions-and-approval`、`approval-screen-and-impact`、`stoplist-publisher`、`stoplist-head-heartbeat`、`canary-fleet`、`stop-reach-dashboard`、`stop-reversal`、`stop-path-failover`、`monthly-stop-drill`、`user-and-developer-notices`、`enforcement-appeal-intake` |
| E10 | `order-and-payment-attempt`、`disclosure-catalogue`、`payment-inquiry-and-late-success`、`entitlement-events`、`delivery-confirmation`、`signed-transactions`、`app-account-ref`、`offline-entitlement`、`restore-purchases`、`buyer-recovery-and-holds`、`buyer-recovery-rate-survey` |
| E11 | `ledger-journals`、`price-tiers-and-fx`、`commission-schedule`、`tax-rule-table`、`cumulative-partial-refunds`、`monthly-commission-tax`、`tax-documents`、`reconciliation` |
| E12 | `renewal-peak-poc`、`billing-calendar-and-anchors`、`subscription-state-machine`、`grace-and-billing-retry`、`plan-change`、`billing-holds-and-extension`、`price-increase-consent`、`introductory-offers` |
| E13 | `refund-rules-and-queue`、`refund-execution-and-inquiry`、`developer-usage-report`、`chargebacks`、`server-notifications`、`notification-history-api` |
| E14 | `family-group-and-sharing`、`ask-guardian`、`age-band`、`coming-of-age-handover`、`minor-cancellation-case`、`guardian-app-permission`、`guardian-gate`、`child-account-recovery` |
| E15 | `monthly-close`、`payout-batch-and-approval`、`payout-holds`、`negative-balance-and-writeoff`、`developer-statements`、`withholding`、`held-funds-daily-report` |
| E16 | `search-index-and-ranking`、`storefront-visibility`、`charts`、`usage-ticket`、`ranking-explanation-page`、`ratings-and-reviews`、`review-moderation-queue`、`integrity-scoring-and-recount`、`displayed-rating-and-reset`、`integrity-actions` |
| E17 | `self-preference-review`、`baseline-review-scope`、`payment-routes`、`route-notices`、`reported-transactions`、`route-invoices-and-arrears`、`route-audits`、`alternative-store-registry`、`alternative-store-safety-stop` |
| E18 | `legal-catalog`、`policy-change-notices`、`retention-sweeper`、`transparency-report`、`public-authority-requests`、`load-and-dr-drill`、`external-pentest`、`ga-decision` |

Epic をまたぐ前後のうち、見落としやすいもの：

- `disclosure-catalogue`（表示の事項）は、L6 の対応だが E10 に置く。最初の購入画面と、E12 の申し込みの画面が使う。
- `reviewer-decision-signatures` は、E5 の審査画面と E6 の `signing-service` の両方を変える。E6 に置き、`submission-state-machine` の後に作る。
- `billing-holds-and-extension` は、E9 の A5・A6 を有料のアプリに使う前に必要である。
- `portal-passkeys-and-sessions` は `organisation-roles` より、`buyer-passkeys-and-sessions` は `client-install-and-update` より前に必要である。`child-account-recovery` は L7 の結論の後に開く。
- `guardian-gate`（E14）は、E17 の `payment-routes` より前に必要である。
- `usage-ticket` は L9、`tax-documents` は L5、`withholding` は L13、`similar-app-detection` は L15 の結論の後に開く。
- 手数料率の行（`commission_schedule`）は、L1 の結論の後に PM が決めてから本番に入れる（P4）。入れるまで、有料のアプリとアイテムは売れない。
- `auto-approval-shadow` は、シャドー評価の 3 か月を含む。評価が通るまで、結果は記録だけにする（P2）。
- L3・L13 の結論が遅れたときは、国内の開発者だけの有料の販売と、国外の開発者の無料のアプリで先に公開する（P13。2026-12-23 に PM が決定）。

## エージェントに任せないこと

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 却下、新しいアプリの承認、異議の決定 | 開発者の事業を止める・利用者を危険にさらす | 人の決定の行がない遷移を DB の制約で拒否する |
| 端末での停止と、その解除 | 何千万台に一度に及ぶ | `signing-service` が、人のパスキーの承認を自分で確認する |
| 署名鍵とルート鍵のセレモニー | 漏れれば全端末に及ぶ | 別のアカウント。エージェントの身分に経路がない |
| 手数料率、税の規則、`legal.*` | 契約と法令 | 表の変更に PM・経理・法務の承認 |
| 支払いの一括の承認、手での仕訳 | お金が外に出る | 作る人と承認する人を分ける |
| 決定表と性質の承認 | 実装の都合で緩む | QA の承認。CODEOWNERS |

## 後回しにしたもの

| もの | 理由 | 見直す時 |
| --- | --- | --- |
| ほかのストアの受け入れを開くこと | L1 と P6 の結論が必要である。基準の審査は MVP で作る | L1 の後 |
| 2 つのバージョンの間のパッチ | チャンクで足りるかを先に測る | `delta-ratio-poc` の後 |
| 学習した順位のモデル | 説明できる式を先に出す | S2 |
| 海外の市場 | 税と法令の表が増える。形は国ごとに持てる | S2 の計画 |
| 12 か月の約束がある月払い | 解約と未成年の取り消しが絡む | E12 の後 |
| 検索の広告 | 自然の順位の信用を先に作る | E19 |
