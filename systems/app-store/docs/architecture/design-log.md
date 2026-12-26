# Design log: App Store

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

19 の領域の文書を 5 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。ADR はどれも `proposed` のままで、決定の意味が変わる土台の ADR には `2026-12-23 の注記` を追加した。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| A2（配信の取り下げ）と公開の戻しで「前の正しいビルドへ戻る」と読めたが、端末は小さい番号のビルドを入れない（DC-4） | ロールバックが効くのは、まだ更新していない端末だけ。更新した端末は、大きい番号の直したビルドか A4 で直す。DC-4 に例外は作らない | [ADR-0002](../decisions/0002-stopping-apps-after-release.md)、[ADR-0005](../decisions/0005-app-build-version-metadata-model.md)、[README.md](README.md) の 1.5 節、[intent.md](../intent.md)、[app-catalog-and-submission.md](app-catalog-and-submission.md) の 7 節、[malicious-app-stop.md](../runbooks/malicious-app-stop.md)、[mistaken-stop.md](../runbooks/mistaken-stop.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| A2・A3 に「自動の仮の措置」が含まれるか、読みが割れた | A1〜A3 は、既知のマルウェアとの完全一致のときだけ、24 時間の仮の措置を自動で置ける。起動は止めない。A4〜A6 は自動にしない | [ADR-0002](../decisions/0002-stopping-apps-after-release.md) |
| 開発者のアカウントだけを止める段階が DT-ENF-001 にない | アカウントの制限は DT-DEV-003 が正本。DT-ENF-001 は端末と配信の措置だけを持つ | [ADR-0002](../decisions/0002-stopping-apps-after-release.md)、[ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md)、[security-and-operations.md](security-and-operations.md) の DT-OPS-002 |
| 停止リストの鍵が漏れたときの手が「連番を飛ばす」だった | 世代（`epoch`）を上げた全体のコピーを、先に配ってある次の鍵で出す | [ADR-0003](../decisions/0003-trust-chain-and-key-custody.md)、[signing-key-compromise.md](../runbooks/signing-key-compromise.md)、[AGENTS.md](../../AGENTS.md) |
| 中間の鍵の「2 年」が、使う期間か証明書の期限か | 使う期間が 2 年、証明書は 3 年（先に配る 1 年を足す） | [ADR-0003](../decisions/0003-trust-chain-and-key-custody.md) |
| ほかのストアの認可一覧に署名する鍵が、鍵の表になかった | `store-registry-signing` を追加した。マニフェストには配布先（`distribution_targets`）を載せ、端末は V6a で確認する | [ADR-0003](../decisions/0003-trust-chain-and-key-custody.md)、[openness.md](openness.md) の 12 節、[signing-key-compromise.md](../runbooks/signing-key-compromise.md) |
| 承認と署名の照合が「毎日」（ADR-0033、runbooks）と「5 分ごと」（ADR-0096） | 件数は 5 分ごと、1 件ずつのすべては毎日。どちらも `security` のアカウントで行う | [README.md](README.md) の NFR-005、[signing-and-keys.md](signing-and-keys.md) の 5.1 節、[quality.md](../quality.md) の 4 節、[runbooks/README.md](../runbooks/README.md) |
| 停止の公開直後の取得が 約 1.1 万件/秒と 約 3.3 万件/秒 | 前者は 15 分の平均、後者は最大の 5 分。CDN の約束と試験は 3.3 万で行う | [README.md](README.md) の 2 節、[enforcement.md](enforcement.md) の 5.1 節、[security-and-operations.md](security-and-operations.md) の 4.8 節、[runbooks/README.md](../runbooks/README.md) |
| 大阪への切り替えの順が `ledger` → `commerce` → `catalog`（runbook）と `catalog` が先（ADR-0098） | `catalog` と署名（停止の経路）→ `ledger` → `commerce`。次の連番は、配った最大 + 1,000 | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| NFR-016 の「購入の RPO 1 分」を `commerce` の設定は守らない | 設定で守るのは `ledger` だけ。`commerce` は目標とし、20 秒の遅れで呼び出し、失った注文は提供者の一覧と端末の証明から戻す | [README.md](README.md) の NFR-016、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[purchases-and-entitlements.md](purchases-and-entitlements.md) の 4.6 節 |
| 審査員 92 人では、余裕が 0 で NFR-006 を満たせない | 104 人（想定）で見積もる。自動承認なしは 約 163 人 | [README.md](README.md) の 2.1 節、[review-pipeline.md](review-pipeline.md) の 5.2 節、[ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md)、[ADR-0027](../decisions/0027-auto-approval-conditions.md)、[intent.md](../intent.md) の P2 |
| 13 歳未満の別の決済に、ADR-0010 はゲートを置き、ADR-0012 は出さない | 出さない。本家はゲートの後で認めるので、P10 と L1 で確認する | [ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md)、[intent.md](../intent.md) |
| 「有効な権利が 1 つだけ」と、家族を抜けた後の 7 日に自分で買えることが両立しない | 1 つだけの制約は、自分で手に入れた行だけに適用する | [ADR-0007](../decisions/0007-purchase-and-entitlement-model.md) |
| 契約の期間の計算が UTC か、契約の地域の暦か。60 日を失敗の日から数えるか | 保存は UTC、計算は地域の暦。60 日は期間の終わりから数える。措置だけで `revoked` にしない | [ADR-0008](../decisions/0008-subscription-lifecycle.md) |
| 自動で認める返金が「二重請求と措置だけ」 | 計算で決まる返しと、閉じた注文の遅れた成功を追加した | [ADR-0009](../decisions/0009-money-ledger-tax-and-payouts.md) |
| チャージバックで、開いた時に開発者の口座から引く（DT-RFN-002）か、負けた時か（台帳の 8.1 節） | 負けた時だけ。開いている間は `suspense:chargeback` に置く | [refunds-and-notifications.md](refunds-and-notifications.md) の DT-RFN-002、[ADR-0062](../decisions/0062-chargebacks-and-entitlements.md) |
| 「名前の完全一致はいつも先頭」では、一般の語を名前に取った者が検索を占める | 一般の語だけの名前は、式で並べる | [ADR-0011](../decisions/0011-search-ranking-and-review-integrity.md) |
| 起動の合図を 1 件ごとに数えると、「端末のアプリは集計だけ」と両立しない | アカウントと結ばないチケットで、28 日後に 1 ビットだけ | [ADR-0011](../decisions/0011-search-ranking-and-review-integrity.md)、[device-contract.md](device-contract.md) の 10 節 |
| 譲渡の対応表が PROP-PRV-001（開発者をまたいで同じ人と分からない）に反する | 譲渡したそのアプリの分だけを例外とした | [ADR-0012](../decisions/0012-privacy-and-minors.md) |
| 段階的なリリースの自動停止、チャンクの大きさ、URL の期限が ADR-0006 と領域で違う | 領域の値（下限での判定、パック 8 MiB、4 分）に揃えた | [ADR-0006](../decisions/0006-variant-delta-and-staged-distribution.md) |
| A4 の後、直したビルドが出ないことを、定期購入側が知るイベントがない | 7 日で `enforcement.unresolved` を送る | [enforcement.md](enforcement.md) の 6.1 節、[subscriptions.md](subscriptions.md) の 4 節 |
| 審査の決定の署名の Story の名前が 2 つ | `reviewer-decision-signatures` にまとめ、E6 に置いた | [signing-and-keys.md](signing-and-keys.md)、[roadmap.md](../roadmap.md) |
| `disclosure-catalogue` が E18 で、最初の購入画面に間に合わない | E10 に移した | [compliance-japan.md](compliance-japan.md)、[roadmap.md](../roadmap.md) |
| `legal.*` の鍵の名前が案のまま | 全文書の `legal.*` を照合し、compliance-japan の 3 節の表を正とした | [compliance-japan.md](compliance-japan.md)、[subscriptions.md](subscriptions.md)、[refunds-and-notifications.md](refunds-and-notifications.md)、[family-and-minors.md](family-and-minors.md) |
| DC-9 で、OS とストアのどちらの家族の記録を正とするか | ストアの記録 | [device-contract.md](device-contract.md)、[family-and-minors.md](family-and-minors.md) |
| 全体図に、AWS のアカウントの境界と監視がなかった | 境界と部品を追加した | [README.md](README.md) の 1.2 節 |

領域の文書の末尾にあった項目は、次のとおり取り込んだ。

- [quality.md](../quality.md)：性質と決定表の一覧、2.2.1 節の重点（H を追加した）、4 節の判定基準、5 節の Epic ごとの合否。
- [runbooks/README.md](../runbooks/README.md)：SLI、上限と `ops.*`、計画の手順と中身、定期作業。新しい手順の文書は作らず、計画に入れた。既存の 5 本を直した。
- [roadmap.md](../roadmap.md)：Story をすべて Epic の表に入れ、Epic をまたぐ前後を書いた。
- 領域どうしの依頼は、受ける側にあるかを確認し、なかったものを追加した（更新の大きさの見積もり、再発行前の本人確認、見直しの対象の選択、`reach_token` と CloudTrail の置き場所、DT-OPS-002 の 4 行）。

### 判断に回したもの

- PM：P2・P3・P4・P8・P9・P10・P11 の中身を広げ、P13（国内の開発者だけで先に公開するか）と P14（法務の夜間・休日の連絡先）を足した（[intent.md](../intent.md)）。
- 法務：L1・L5・L6・L7・L8・L9・L11・L13・L14・L15 に、領域で見つけた問いを追加した（同上）。
- Dev・QA・Ops：更新した端末が前へ戻らない限り（[ADR-0005](../decisions/0005-app-build-version-metadata-model.md)、[ADR-0042](../decisions/0042-privileged-install-agent-and-verify-order.md)）、自動の仮の措置の範囲（[ADR-0002](../decisions/0002-stopping-apps-after-release.md)）、`commerce` の RPO を設定で守らないこと（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)）を、統合で揃えた読みとして承認するか。
  - 結果（2026-12-23）：3 つとも現在の設計のままと決めた（DOC-058・059・060）。番号を下げる例外は作らない。自動の仮の措置は、完全一致だけ、A1〜A3、24 時間、起動は止めない。購入の RPO 1 分は目標とし、設定で強制しない。
- OS の提供者：[README.md](README.md) の 6 節の 4 つの項目。

### 事実の確認（2026-12-23）

| 項目 | 結果 | 直した文書 |
| --- | --- | --- |
| 審査での人の分担 | 欧州向けの DSA の危険の評価の報告（2024-12、2025-11）は、すべてのアプリと更新が人の審査を受け、審査の担当は 500 人を超えると書く。日本でも同じかは**未検証** | [README.md](README.md) の 1.4 節、[review-pipeline.md](review-pipeline.md) の 3 節 |
| 2025 年の透明性レポートの数（審査 9,100,620、却下 2,093,244、外したアプリ 166,899、異議 26,305、戻し 423 など） | 確認した。変更なし | — |
| 日本での料率、7 日の時間、年齢の決まり、報告 15 日、支払い 30 日 | 確認した。変更なし | — |
| ランキングのウィンドウ | 同じ報告（2025-11）は、およそ過去 24 時間のダウンロードの多さと書く。要素の重みは**未検証** | [search-and-ranking.md](search-and-ranking.md) の 3 節 |
| 別の決済の監査 | 監査の権利は開発者の使用許諾の契約による。範囲と頻度は**未検証** | [openness.md](openness.md) の 3 節 |
| 段階的なリリース、請求の猶予、値上げの同意、支払い期限と最低の額、通知の再送 | 確認した。支払いの最低の額だけ書き方を直した | [README.md](README.md) の 1.4 節 |
| 2020 年の誤った失効 | 二次資料が複数ある。本家の一次の発表は見つからず、**未検証**のまま | [intent.md](../intent.md) の出典 |
| 特定商取引法 施行規則 第 23 条第 1 項、消費税法施行令 第 70 条の 12 と国税庁の Q&A 問 48 | 本文を読み、「未検証」を外した | [compliance-japan.md](compliance-japan.md) の 5.1 節、[intent.md](../intent.md) |
| 資金移動業者に関する内閣府令 | 第 1 条の 2 を要約で読んだ。事業者が受け取るときに関わる 第 1 条の 3 は**未検証** | [intent.md](../intent.md) |
| ステルスマーケティングの告示 | 消費者庁の説明を読んだ。告示と運用基準の本文は**未検証** | [intent.md](../intent.md) |
| Aurora の地域をまたぐレプリケーション遅延と、RPO の強制の下限 | AWS の文書で確認した（1 秒未満、20 秒） | [ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md) |
| ML-DSA に対応した HSM | 製品はある。オフラインのルートでの ML-DSA-87 は**未検証** | [ADR-0031](../decisions/0031-hybrid-signature-envelope.md) |
| カードの再請求の回数上限 | 二次資料どうしが食い違う。**未検証**のまま | [ADR-0058](../decisions/0058-renewal-spread-and-retry-schedule.md) |
| 起動を止める仕組みの細部、返金の期間と規則、チャージバックの扱い、異議の応答期限 | 公式資料で確認できず、**未検証**のまま | — |

審査員の数の試算は、同じ式でもう一度流し、48 時間以内の割合が 92 人で 28%、100 人で 89%、104 人で 96% になることを確認した。入力はどれも想定である。

### 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L15）、PM の判断待ち（P1〜P14） | [intent.md](../intent.md)。結論まで、そこに挙げた spec を承認しない |
| 想定の値 | [intent.md](../intent.md) の PoC の表 |
| データモデルの正本 | 次の工程 |
| 前提知識の資料 | その次の工程 |

### データモデル工程への項目

領域の文書の「data-model への項目」をここに集める。列の案は各領域の文書の末尾の節にある。

| 領域 | 表・置き場所 |
| --- | --- |
| [developer-accounts.md](developer-accounts.md) | `catalog`：`developers`、`developer_verifications`、`identity_links`、`developer_members`、`agreement_versions`・`agreement_acceptances`、`developer_restrictions`、`app_ownership_periods`、`app_transfers`。`commerce`：`account_ref_mappings` |
| [app-catalog-and-submission.md](app-catalog-and-submission.md) | `catalog`：`apps`、`builds`、`versions`・`version_revisions`、`listing_revisions`・`listing_snapshots`、`submissions`、`remote_behaviors`、`releases`、`product_revisions` |
| [automated-analysis.md](automated-analysis.md) | `catalog`：`analysis_runs`、`findings`、`variant_digests`、`behaviour_profiles`、`similarity_fingerprints`、`recheck_selections`、`malware_signatures` |
| [review-pipeline.md](review-pipeline.md) | `catalog`：`submissions`（状態の列）、`review_events`、`review_decisions`、`decision_annotations`、`review_evidence`、`guideline_clauses`、`precedents`、`second_reviews`、`appeals`、`reviewer_profiles`、`deferred_issues` |
| [signing-and-keys.md](signing-and-keys.md) | `catalog`：`developer_certificates`、`review_decision_signatures`。`signing-prod`：`signing_ledger`、`signer_registry`。端末：信頼バンドル（番号、中間の鍵、方式の組） |
| [distribution.md](distribution.md) | `catalog`：`variants`、`packs`、`manifest_packs`、`releases`、`rollouts`、`rollout_events`。端末：`device_ref`、取得の途中の状態、端末内のチャンクの索引 |
| [device-contract.md](device-contract.md) | `catalog`：`device_contract_versions`。端末：信頼バンドル、一覧の 2 つのコピー、`launch-index`、アプリごとの最大の番号、入れたマニフェスト、取得の途中の状態 |
| [enforcement.md](enforcement.md) | `catalog`：`enforcement_cases`、`enforcement_actions`、`enforcement_events`、`enforcement_approvals`、`stoplist_publications`、`enforcement_notices`。別の置き場所：`stop_reach` |
| [purchases-and-entitlements.md](purchases-and-entitlements.md) | `commerce`：`purchase_intents`、`orders`、`payment_attempts`、`transactions`、`entitlement_events`、`entitlements`、`app_account_refs`。端末：アプリごとの権利の証明、見たことのある最大のサーバーの時刻、機器の鍵の指紋、終わっていない `purchase_intent_id` |
| [subscriptions.md](subscriptions.md) | `commerce`：`subscriptions`、`subscription_periods`、`subscription_anchors`、`subscription_changes`、`billing_holds`、`price_consents`、`offer_redemptions`、`orders`（追加する列） |
| [refunds-and-notifications.md](refunds-and-notifications.md) | `commerce`：`refund_cases`、`refunds`、`chargebacks`、`developer_events`、`event_endpoints`、`event_deliveries` |
| [family-and-minors.md](family-and-minors.md) | `commerce`：`families`、`family_members`、`share_settings`、`entitlement_shares`、`approval_requests`、`orders`（追加する列）、`account_age_bands`、`minor_cancellation_cases` |
| [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) | `catalog`：`price_points`、`price_schedules`。`ledger`：`fx_rates`、`commission_schedule`、`developer_commission_classes`、`tax_rule_versions`、`developer_tax_profiles`、`journals`・`journal_lines`、`account_balances`、`ledger_rejects`、`recon_breaks`、`tax_documents`。`commerce`：`orders` のコピー。端末：見た価格の `price_rev` だけ |
| [developer-payouts.md](developer-payouts.md) | `ledger`：`close_periods`、`payout_batches`、`payout_approvals`、`payouts`、`payout_events`、`payout_holds`、`payout_accounts`、`withholding_rules`、`treaty_documents`、`developer_statements`、`business_days` |
| [openness.md](openness.md) | `catalog`：`distribution_targets`、`alternative_stores`・`alternative_store_events`、`store_registry_lists`。`commerce`：`route_tokens`。`ledger`（`partner-data` のスキーマ）：`reported_transactions`、`route_invoices`・`route_invoice_lines`、`route_arrears`、`route_audits`。端末：最後に取った通知の文言、送っていない仮の印、認可の一覧と連番 |
| [compliance-japan.md](compliance-japan.md) | 設定の置き場所（Git と AppConfig）：`legal` のマニフェスト。`catalog`：`legal_config_changes`、`disclosure_items`・`disclosure_texts`、`policy_changes`、`report_metric_defs`・`report_metrics`。`commerce`：注文・契約の列。`catalog`（読める役割を分ける）：`authority_requests`・`authority_decisions`。各クラスタ：`legal_holds` |
| [search-and-ranking.md](search-and-ranking.md) | `catalog`：`app_search_state`、`generic_terms`、`ranking_weight_versions`、`chart_runs`、`chart_entries`、`usage_tickets`、`search_history`。端末：`usage_ticket`、直近 14 日に開いた日の数（アプリごと。送るのは 1 ビットだけ） |
| [ratings-and-reviews.md](ratings-and-reviews.md) | `catalog`：`ratings`、`reviews`、`review_replies`、`review_reports`、`rating_resets`、`integrity_events`、`integrity_decisions`、`count_runs`、`integrity_actions`。端末：評価を依頼した日時（365 日の分）。サーバーには送らない |
| [security-and-operations.md](security-and-operations.md) | 3 つすべて：`audit_events`。`catalog`：`jit_grants`、`operator_roles`。`security` のアカウント：`reconciliation_runs`。リポジトリの表（CI が読む）：`data_class_registry`。端末：取得と更新の記録、7 日分 |

次の工程で名前と正本を揃えるもの：

- `releases`：[app-catalog-and-submission.md](app-catalog-and-submission.md) が正本。[distribution.md](distribution.md) の 2 つの列を足して 1 つにする。
- `submissions`：[app-catalog-and-submission.md](app-catalog-and-submission.md) のコピーの列と、[review-pipeline.md](review-pipeline.md) の状態の列を 1 つの表にする。
- 決定の署名：[review-pipeline.md](review-pipeline.md) の `review_decisions` の署名の列と、[signing-and-keys.md](signing-and-keys.md) の `review_decision_signatures` のどちらに置くか。
- `orders`：[purchases-and-entitlements.md](purchases-and-entitlements.md) が正本。定期購入、年齢区分、料率と税、表示の文のバージョンの列を追加する。
- `developer_certificates` の `org_id` と、ほかの表の `developer_id`：同じものなら `developer_id` に揃える。
- 異議：審査の `appeals`、措置の異議、アカウントの制限の異議を 1 つの表にするか分けるか。
- `app_ownership_periods`：`catalog` を正本とし、`commerce` と `ledger` にコピーする。コピーの遅れの扱いを決める。
- `audit_events` と `legal_holds`：3 つのクラスタに同じ形で置く。

## 2026-12-23：データモデル

工程 4 で [data-model.md](data-model.md) と [data-model/](data-model/) の 16 のファイルを作った。Aurora の物理の表 179（`catalog` 99、`commerce` 45、`ledger` 35）と、`signing-prod` の 2 表、`security` の 2 表、停止の届いた数の保存先、端末のローカルの 16 種類の状態、S3・検索・設定の置き場所を書いた。どれも Dev（テックリード）の承認を待つ草案である。

### 8 つの項目への答え

上の「次の工程で名前と正本を揃えるもの」に答えた。

| 項目 | 答え | 直した文書 |
| --- | --- | --- |
| `releases` | `catalog` の 1 つの表。アプリに 1 行で、`current_rollout_id`・`previous_revision_id` を持つ | app-catalog-and-submission |
| `submissions` | コピーと状態の列を 1 つの表に。書ける列を役割で分ける | review-pipeline |
| 決定の署名 | `review_decisions` の列。`review_decision_signatures` は作らない。人の決定に署名がない行を CHECK で拒否するため | signing-and-keys |
| `orders` | `commerce` の 1 つの表に、定期購入・家族・価格と税・法令・持ち主のコピーの列を集めた | — |
| `org_id` | `developer_id` と同じもの。`developer_id` に揃えた | signing-and-keys |
| 異議 | 開発者の異議は `appeals` の 1 つの表（対象は 4 種類）。買い手が出すレビューの文の異議は、開発者の読む表に混ぜず `review_removal_appeals` に分けた | review-pipeline |
| `app_ownership_periods` | 正本は `catalog`。`commerce`・`ledger` のコピーは `app_ownership_copies`。`effective_at` の前に受け取りを確認し、なければ 24 時間延ばす。期間の行がなければ、`commerce` は売らず、`ledger` は `ledger_rejects` に置く | — |
| `audit_events`・`legal_holds` | 3 つのクラスタに同じ形。`outbox` も同じ | — |

### 名前を揃えたもの

- `release_id` → `rollout_id`（ADR-0006・0039）。`rollouts`・`enforcement_cases`・`enforcement_actions`・`developer_certificates` の `id` → `rollout_id`・`case_id`・`action_id`・`certificate_id`。
- `integrity_actions.action_id` → `integrity_action_id`。`signing_ledger.seq` → `signing_seq`。支払いの表の `period` → `yyyymm`。スキーマの `partner-data` → `partner_data`（openness、ADR-0089）。
- `reconciliation_runs` の `left_count`・`right_count` → `approvals_count`・`ledger_count`・`kms_count`。

どれも名前だけの変更で、決定は変えていない。

### 新しく決めたこと

- 買い手のアカウントの行と、連絡先・生年月日の保管庫の置き場所を [ADR-0100](../decisions/0100-account-rows-and-vault-schema.md)（`proposed`）にした。
- 承認から端末までを 1 行ずつたどれるように、`manifests`・`stoplist_rows`・`finding_attestations` を追加した。
- 仕訳の冪等キーを `journal_keys` に分けた。月で分けた表に、月をまたぐ一意制約は張れない。
- 領域の文書に名前のなかった表のすべては、[data-model.md](data-model.md) の 7 節にある。

### 持ち越し

- サインインの領域、運用者の画面のコンテナの名前（[data-model.md](data-model.md) の 9 節）。
- 領収と権利の証明を `signing_ledger` に書くか（同じく 10 節の G1）。暫定の扱いを ADR-0033 に書いた。確認：Dev（セキュリティ）（DOC-064）。

持ち越しのうち、次の 3 つは 2026-12-23 に決まった。

- サインインの領域とコンテナの名前（DOC-067）：下の「2026-12-23：サインインの領域」の節。
- データの区分（DOC-065）：`business` を追加し、outbox は中身の区分を引き継ぐ（ADR-0099）。
- 保存先（DOC-066）：署名の記録と名簿は専用の Aurora PostgreSQL、`stop_reach` は専用の Valkey。`catalog` に `stop_reach_hourly` を追加した。ADR-0098 の失う量「0」も直した。

## 2026-12-23：サインインの領域

受け持つ文書のなかった、買い手と開発者のサインインと復旧を [accounts-and-sign-in.md](accounts-and-sign-in.md) に書いた（DOC-067）。Auth0 の題材との違いだけを書いてある。

| 決めたこと | 置き場所 |
| --- | --- |
| サインインの部品を引き継ぎ、買い手と開発者で番号・表・鍵を分ける | [ADR-0102](../decisions/0102-own-sign-in-for-buyers-and-developers.md) |
| 復旧した人に、購入済みアイテムはすぐ戻し、お金・家族・公開は 72 時間（案）待つ | [ADR-0103](../decisions/0103-recovery-strength-and-staged-return.md) |
| 表を 11 足した（`commerce` 6、`catalog` 5）。Aurora の物理の表は 190 になった。`portal_users.passkeys` は表に分けた | [data-model/sign-in.md](data-model/sign-in.md) |
| 運用者の画面のコンテナを `operator-console` と名付けた | [README.md](README.md) の 1.2 節 |

ほかの領域と合わせたこと：

- DT-DEV-001 の F8 の「復旧」は、誰の復旧かを書いていなかった。組織全体を止めるのは `owner` の復旧だけとし、ほかの人の復旧は、その人の操作だけを止める。`admin` 1 人の電話の故障で、500 人の組織の公開が止まらないようにするためである。
- 家族の管理操作には 24 時間の取り消しの間がある。復旧の 72 時間とは重ねず、72 時間が過ぎてから申し込めることにした。

残したもの：子どもの復旧と保護者の確認（L7）、書類での確認と保持期間（L9）、弱い復旧後の購入の停止（P15）。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- **決めたもの**：P1（設計では `<brand>` のまま進める。名前そのものは公開前に決める）、DOC-064（領収と権利の証明は件数で比べる）、DOC-091（仮の措置の段階の選び方）。
- **受け入れた危険**：数が合う形の領収の偽造は、件数の比較では見つからない。強める案は [ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md) に残した。
- **待ちのまま**：P4（手数料率）。L1 の結論の後に決める。→ 2026-12-26 に、この扱いのまま決めた（下の「残っていた確認待ちを決める」）。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「悪いと分かったアプリは、すぐに広がらなくなる。人が承認した後は、つながるすべての端末で動かなくなり、利用者は何もしなくてよい。電源を切っていた端末にも、戻った時に停止が届き、一度持った停止を忘れない。誤った停止は、同じ端末に同じ速さで戻る。1 つの判断の誤りや、1 つの通知の欠落で、正しいアプリは止まらない。決める人には、残りの台数の本当の数を表示する」である。この約束がどの順番で壊れるかだけを探して、措置、停止リスト、鍵、配信、端末との契約、検索、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

起動を止めるのを人の承認だけにすること、番号の付いた署名済みの一覧を端末が取りに来ること、つながらない端末を止めないことは、正しかった。穴は、一覧の外側にあった。一覧に載らない軽い段（A0〜A3）、一覧を作る元の DB、2 つの公開の重なり、鍵の世代、入れ替えを待つ更新は、一覧と同じ強さでは守られていなかった。文書のままだと、約束の壊れ方が 9 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 戻した停止が、大阪へ切り替えた後にまた効く（DOC-351） | 停止を出す → 停止を戻す：どちらの一覧も全体に出る → 大阪の DB には、停止の分だけがコピーされる → 東京が止まる → 大阪が、DB の行に、配った一覧にだけある行を追加して最初の一覧を出す：外した記録がないので、使えるように戻したアプリが、すべての端末でまた止まる | 最初の一覧は、全体に出た最も新しい一覧と、番号だけを変えて同じ中身にする。DB をそれに合わせる。承認が済んで出ていなかったものは、その後に出す（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)、[ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)、[security-and-operations.md](security-and-operations.md) の 4.9 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| 棚から外したアプリが、切り替えた後にまた配られる（DOC-352） | 担当が A3 を付ける：画面には「効いている」と出る → 大阪にコピーされる前に東京が止まる → 大阪が配信を始める → 端末が取りに来る。A0〜A3 は停止リストに載らないので、一覧からは戻せず、誰も気づかない | 画面は、大阪にコピーされるまで「東京だけ」と出す。大阪が配信を再開する前に、T&S の当番が、直前の 1 時間の通知を大阪の画面と比べ、足りない操作をもう一度行う（[enforcement.md](enforcement.md) の 6.1 節、[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| 承認した停止が端末に届かない。または、監視で落ちた停止が全体に出る（DOC-353） | 停止 a を監視用端末に出す → その間に、停止 b も監視に出す：b の一覧に a の行がない → b、a の順に全体へ出る：端末は、番号の小さい a を受け取らない。または、毎時の出し直しがヘッドを読む → 新しいヘッドが出る → 読んだ古いヘッドを置く。または、2 人目の署名が 30 分より遅れる：1 人目は付け直せず、停止を出せない | 公開は 1 つずつにし、戻しだけを先に通す。ヘッドを、前の番号のヘッドで上書きしない。途中で止まった公開は、1 分ごとの処理が続ける。切れた署名は、同じ人が付け直せる（[enforcement.md](enforcement.md) の 4.2・6.2 節、[data-model/enforcement.md](data-model/enforcement.md) の 2.4〜2.6 節、[ADR-0046](../decisions/0046-stoplist-format-head-and-heartbeat.md)、[ADR-0047](../decisions/0047-enforcement-approval-payload.md)） |
| つながっている端末に、停止が届かなくなる（DOC-354） | 東京が一覧の鍵を替える → 東京が止まる → 大阪が、前の世代の鍵で停止を出す：端末は「古い世代」としてすべて拒否する。または、長く電源を切っていた端末がつながる：現在の鍵を知らないので、新しい一覧を「署名が合わない」と拒否し続ける | 世代番号を東京と大阪で共通にし、署名を始める前に、配った最も新しいヘッドの世代と比べる。端末は、知らない鍵に出会ったら、最新の信頼バンドルを取り、ルートで確認してから見直す（[ADR-0032](../decisions/0032-expiry-revocation-and-trust-bundle.md)、[ADR-0002](../decisions/0002-stopping-apps-after-release.md) の DT-ENF-002、[signing-and-keys.md](signing-and-keys.md) の 4.2・8 節、[device-contract.md](device-contract.md) の 6.1・9 節） |
| 配るのをやめたビルドが、何時間も後に端末へ入る（DOC-355） | 端末が更新を聞き、マニフェストを受け取る → 担当が A3 を付ける → 5 分を過ぎる → 取得が終わる → 入れ替える：最後の確認（V10）は停止リストだけを見るが、A1〜A3 は一覧にない | 入れ替えの直前に、同じ問い合わせをもう一度する。答えは 4 分だけ使い、つながらなければ替えずに待つ。OS への新しい依頼で、**未検証**（[ADR-0038](../decisions/0038-release-pointer-and-manifest-access.md)、[device-contract.md](device-contract.md) の 5・6 節、[distribution.md](distribution.md) の 5 節） |
| 強い停止を戻すと、正しかった軽い停止まで消える（DOC-356） | A3 で広がりを止める → A5 で起動も止める：A3 は「置き換えられた」になる → A5 は行き過ぎだったので戻す：何も残らず、悪いアプリがまた配られる | 措置は 1 つずつ効き、1 つずつ外す。軽い段階に緩めるときは、追加することと外すことを 1 つのトランザクションで行う（[enforcement.md](enforcement.md) の 4.2・7 節、[mistaken-stop.md](../runbooks/mistaken-stop.md)） |
| 誤った停止を外しても、正しいビルドが配られない（DOC-357） | A2 を付ける：段階的なリリースが `halted` で終わる → 誤りと分かり、A2 を外す：終わったリリースは戻らず、前のビルドを配り続ける | 措置は段階の状態を変えない。効いている間は時計を止め、外れたら残りの時間から続ける（[distribution.md](distribution.md) の 6 節、[ADR-0039](../decisions/0039-phased-release-states-and-auto-pause.md)） |
| 決める人に表示する数が、実際と違う（DOC-358） | すべての端末に届く → 端末が `reach_token` を作り直す：前の行が「届いていない端末」として 30 日残り、割合は 約 51% と出る。または、端末が電源を切ったまま 30 日を過ぎる：行が消え、「残り 0 台」になる。または、公開した当日に止める：ビルドの集計がまだなく、端末の 1% を超える停止が 2 人の承認で通る | 作り直した端末は、前の行の終わりを後から別に通知する。30 日のウィンドウから出た端末は「分からない：多くて N 台」と出す。集計のそろわないビルドは、アプリ全体で数える（[ADR-0048](../decisions/0048-stop-reach-measurement.md)、[ADR-0047](../decisions/0047-enforcement-approval-payload.md)、[enforcement.md](enforcement.md) の 9 節） |
| 止めたアプリが、検索にまた出る。変えた名前が、検索に出ないままになる（DOC-359） | 大阪へ切り替える → アプリを止める → 東京へ戻る：東京の Valkey に残った「出してよい」のキャッシュで、また出る。または、名前を変え、索引に入る → 東京が止まる：DB は変更を失い、番号も戻る。索引のコピーに残った文書は番号が大きいので、後の正しい書き込みを拒否する。または、2 つの処理が同じアプリを読む：先に読んだほうが後から大きい番号を取り、古い中身で上書きする | 索引はコピーから戻さず、空から `catalog` で作る。東京へ戻る時も同じ。番号を先に上げてから、書き込み側の DB を読む。Valkey のキャッシュは 30 秒で捨てる（[ADR-0079](../decisions/0079-search-index-per-storefront.md)、[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)、[search-and-ranking.md](search-and-ranking.md) の 4.1・5 節） |

- **採らなかった案**：
  - 切り替え後は、配った最も新しい一覧だけを正とし、DB の残りを捨てる。承認が済み、まだ全体に出ていなかった停止が消えた。
  - A0〜A3 を S3 にも書く。正が 2 つになり、どちらが正しいかの問題がふだんから生じる。`catalog` に RPO の強制を付ける案は、大阪とのネットワークの障害で、停止を書けなくする。
  - 公開を並べて進め、後の一覧に前の行も入れる。監視で落ちた停止が次の一覧で全体に出た。
  - 入れ替えの直前に、停止リストだけを取り直す。A1〜A3 は一覧にないので、同じ穴が残った。A1〜A3 を一覧に載せる案は、一覧の行に 2 人の承認が必要なので、1 人で出せる速い段階ではなくなる。
  - 取得が終わった時に、1 回だけ聞く。アプリがバックグラウンドに回るのを待つ間に止めたものが入った。
  - 措置の間も、段階の時計を進める。誰も受け取っていない間に段階が進み、外したとたんに全員へ届いた。
  - 隠したアプリの文書を索引に印として残す。戻らない番号と Valkey のキャッシュがあれば、消しても壊れなかったので、決まりを追加していない。
- **あわせて直した食い違い**：
  - 一覧を何から作るかが、[enforcement.md](enforcement.md)（効いている措置）と [data-model/enforcement.md](data-model/enforcement.md)（外していない行のすべて）で違った。効いている措置と、いま公開する 1 つに揃えた。
  - A4・A5・A6 に「A2・A3 を必ず合わせる」とあり、行を別に追加すると読めた。配信は DT-DLV-002 がその段階を直接に読むので、行を追加しない。片方だけを戻し忘れることがなくなる（同 6.1 節）。
  - 鍵を替えた後の最初のヘッドは、DT-KEY-003 のどの行にも当たらず、`signing-service` が拒否すると読めた。鍵が漏れた時の手順（[signing-key-compromise.md](../runbooks/signing-key-compromise.md)）が止まるので、行を追加した（[ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)）。
  - PROP-RNK-005 は、止めたアプリが検索に「どれだけ古くても出ない」と書き、SLI は 60 秒だった。60 秒を過ぎたら出ない、に揃えた。
  - 停止の届いた数の保存先（`stop_reach`）が東京に残っていると、戻った後の割合に前の行が混ざる。空から数え直す（[disaster-recovery.md](../runbooks/disaster-recovery.md)）。
- **残る制限**：
  - 停止を続けて 2 つ出すと、2 つ目は最大 約 7 分待つ。15 分で 95%（NFR-001）に入らないことがある。2026-12-24 に PM が受け入れると決めた（DOC-360）。毎月の訓練で、2 つ続けて止める時間を測る。3 つ以上なら、その数だけ延びる。
  - A0〜A3 は、当番が比べて、足りない操作をもう一度行うまで、大阪に戻らない。
  - 長く電源を切っていた端末は、戻ってから一覧が届くまでの 約 20 秒、止めたアプリを開ける。起動前に通信を待たない（REQ-DVC-004）ためである。2026-12-24 に PM が、このままにすると決めた（DOC-361）。
  - 端末の一覧の置き場所が 2 つとも読めなくなると、取り直すまで、停止を忘れる。前からの決定（[ADR-0043](../decisions/0043-stoplist-storage-and-launch-guard.md)）による。
  - 入れ替えの直前の問い合わせを OS に求められるかは、実機で確認していない。

「審査を通ったアプリが後から悪さをしたら、何億台からどう止めるか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、`launch-index` を書いた後、動いているアプリを終わらせる前に `install-agent` が落ちる場合、OS の更新で契約の番号が上がり、無視していた行が読めるようになる場合、CDN の 2 社が違うヘッドを返す場合、購入側への `enforcement.applied`・`enforcement.reversed` が逆の順に届く場合、戻した時に前のビルドのパックが掃除されている場合、ルート鍵のセレモニー、審査待ち行列、返金である。

## 2026-12-24：乗っ取られたアカウントを返す順番の見直し

「これは私ではない」で止めたアカウントを、本人に返す手順を、6 つの題材（Airbnb、App Store、Coinbase、Gmail、Kindle、メルカリ）でまとめて見直した。この題材では、次の順番で壊れた（DOC-446）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 盗んだ人がロックを外す | コードを作り直し、メールアドレスを変える → 本人が「これは私ではない」を押す（`takeover_lock`）→ 盗んだ人が、新しいコードとアドレスで強い復旧をする → ロックが外れる | ロックを外せるのは、ロックが付く 72 時間より前からあって、今も使える手段だけ（[accounts-and-sign-in.md](accounts-and-sign-in.md) の 6.4 節） |
| 本人がロックを外した後に、また入られる | パスキーを追加する → 本人がロックを付ける → 本人が前からのパスキーで外す → 追加されたパスキーで、また入る | 生きている手段をすべて見せ、残すものを選んでから、最後に外す（同） |
| 本人と盗んだ人が外し合う | 盗んだ人が 72 時間より前から入っている → ロックが付く → 盗んだ人が前からの手段で外す → 本人がまた付ける → また外す | 30 日に 2 回目のロックは、人が R4 の結果を見て外す（同） |

- **修正はどれも必要だった。** 手段の古さだけを見ても、本人が外した後に、追加されたパスキーが残った。残すものを選ばせても、2 回目のロックを人が見ないと、前から入っていた人が勝つ順番が残った。
- **採らなかった案**：外されたパスキーと、作り直される前のコードも、前からのものなら数える。入り込んだ人に手段をすべて外された本人には便利だが、本人が外した、盗まれた電話のパスキーでもロックが外れた。担当の確認があるので、数えなくても、本人は戻れる。
- **引き受けるもの**：本人が、手段・支払い・家族の一覧を見直す手間。前からの手段をすべて外されていた人のロックと、30 日に 2 回目のロックは、担当が見るまで外れない（早くて 7 日）。購入済みアイテムは、その間も使える。
- **残る制限**：ロックが付くまでの購入は守れない（同 10.4 節）。電話と、コードの紙と、受信箱を一度に取られ、本人が片方しか使えなくしていなければ、残りの手段でロックを外される。

起こりうる順番は、使い捨てのモデルですべて試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：ロックや退会をまたぐ、書きかけのリクエストの見直し

この題材では、ロック中も、本人と入り込んだ人の 2 人ともサインインしたままにする。その間に書かれたものが、ロックが外れた後に何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 選ばなかったパスキーが、ロックが外れた後に使える（DOC-566） | 入り込んだ人が、新しいパスキーを依頼する（ロックはまだない）→ 本人がロックをかける → 本人が一覧を見る → パスキーが書かれる → 選ばなかった物を外し、ロックを外す | 書く時に、ロックとセッションの両方を見る。外すのは、表示した一覧の残りではなく、その時に生きている、選ばれていない物のすべて（[accounts-and-sign-in.md](accounts-and-sign-in.md) の 6.4 節） |

- **片方を見るだけでは、足りなかった。** ロックだけを見ると、ロックが外れた後に届いたものを通す。セッションだけを見て、表示した一覧の残りだけを外すと、一覧を見ている間に書かれたものが残る。
- **支払いの手段は、決済プロバイダー側にある。** 同じトランザクションでは書けないので、追加した結果を受けた時に見て、合わなければ外す。
- **引き受けるもの**：手段を追加する時に、行ロックが 2 つ増える。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：退会の通知と、前のアドレスの見直し

重要な変更は、今と前のアドレスに通知していた。通知する操作に漏れがないかと、「前のアドレス」がどれを指すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 依頼していない退会で、買ったものが消える（DOC-572） | 乗っ取った者が退会を依頼する → 24 時間たつ → 消える。手段の変更は通知するのに、退会は通知しない | 依頼した時に、全端末と、今と前のアドレスへ通知する。「これは私ではない」で `takeover_lock` が付く（[accounts-and-sign-in.md](accounts-and-sign-in.md) の 5.1 節） |
| 本人に通知が届かず、戻る経路もなくなる（DOC-577） | 乗っ取った者がアドレスを変える → もう一度変える → 「前のアドレス」が、乗っ取った者の 1 つ目のアドレスになる | 30 日以内に変えたアドレスを、すべて残す（同 5.1 節と 6.2 節） |
| 開発者の組織から外した人が、戻ってくる（DOC-580） | 招待が 2 通出る（管理者が 2 人いる）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 外した時刻より前に作った招待では、戻れないようにする（[developer-accounts.md](developer-accounts.md) の 10 節） |

- **1 つだけ残す案は、どちらを選んでも足りなかった。** 最後の 1 つだと、続けて 2 回替えられた時に、本人の連絡先が残らない。最初の 1 つだと、本人が自分で替えた後に、ほかの人に替えられた時に残らない。
- **すべて残すだけでも、足りなかった。** 見直しの後も、乗っ取った者の連絡先が「前の連絡先」として残り、通知にも、本人確認にも使えた。見直しで残さなかったものは、ここからも消す。
- **残る制限**：24 時間の間、今と前のどのアドレスも端末も見ない人は、気づけない。
- **あわせて追加したもの**：招待は「7 日、1 回だけ」と決めていたのに、置き場所がなかった。`developer_invitations` を追加した（DOC-581）。
- **引き受けるもの**：変えたアドレスを暗号化して 30 日持つ。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-584、DOC-586、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したはずの退会が行われる | 依頼した通知が届く → 本人が取り消す → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、消える | 通知した印を空にし、もう一度通知し、24 時間を数え直す |
| 取り消した回復がそのまま進んで終わる | 回復が始まる → 本人が前の手段で取り消す → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、依頼した側が入る | 買い手も開発者も、もう一度通知し、待ちを数え直す |
| 開発者が止めた口座へ、支払いが出る | 待ちが終わる → 開発者が通知に「違う」と答え、担当が保留を付ける → 東京が止まり、大阪に届かない → 大阪が支払う | 直近 30 日に変えた口座をもう一度通知し、3 日待ってから支払いを再開する |
| 外したパスキーや担当者が戻ったことを誰も知らない | 買い手や開発者がパスキーと担当者を外す → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を通知し、もう一度確認してもらう |
| 担当がロックを外した買い手のアカウントに、また入られる（DOC-591） | 担当が争いのロックの見直しをする → 追加されたパスキーを消し、ロックを外す → 東京が止まる → 大阪で、消したパスキーが使える | サインインを受ける前に、担当に聞いてロックを入れ直す。外したロックも、もう一度付けて見直す |

- **進んでいる待ちだけをやり直すのでは、足りなかった。** 待ちが終わった直後に止めた分も失われる。もう終わった待ちも、直近 30 日の分はやり直す。
- 取り消した時も、通知した印を空にする。残すと、もう一度頼んだ時に、通知しないまま消える。
- **退会の依頼時刻を持つ列がなかった。** 24 時間の待ちは DT-ACC-001 にだけあり、データモデルと ADR-0100 は、求めるとすぐに消す形だった。表に合わせ、`close_requested_at` と `close_notified_at` を追加した。
- **残る制限**
  - 直前に依頼した削除は、依頼したこと自体が失われる。アカウントは残るので、本人が気づいて、もう一度頼むしかない。
  - 通知してから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）→ 2026-12-26 に決めた。この題材は通知のままにする。別の記録を置くのは、人のデータを組織で分け合う 6 つの題材だけである（[Slack の ADR-0036](../../../slack/docs/decisions/0036-narrowing-journal-for-osaka.md)）。
- **引き受けるもの**：計画外の切り替え後、退会は最長 24 時間、復旧は待ちの長さだけ、余分に待つ。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。取り消した削除は 29 通りのうち 3 で壊れ、直した形は 41 通りで壊れなかった。止めた口座への支払いは 22 通りのうち 3 で壊れ、直した形は 43 通りで壊れなかった。回復待ちは、削除の待ちと同じ形なので、別には試していない。買い手のロックは 22 通りのうち 3 で壊れ、直した形は 19 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 2 件を、推奨のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の PM-082、DOC-362）。

| 問い | 決めたこと |
| --- | --- |
| 手数料率と、小規模の開発者の低い率（PM-082） | 率は、法務の L1 の結論の後に決める。それまで本番の率の表は空で、誰も買えない。文字だけの案内にはかけない（[pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) の 5 節） |
| 入れ替えの直前に、OS の部品がストアの API に聞けるか分からない（DOC-362） | E8 の最初に実機で測る。聞けなければ、クライアントが動いている時だけ替え、クライアントが聞く（[device-contract.md](device-contract.md) の 6.1 節） |

- **案に追加したこと**：クライアントが聞く形では、答えのハッシュと時刻を `install-agent` が確認する。停止リストは、これまでどおり `install-agent` が自分で取る。
- **引き受けるもの**：クライアントが聞く形では、クライアントを開かない人の更新が遅れる。
- **確認が残っているもの**：法務の L1 と、実機での試験は、まだ行っていない。

文書を読んで決めた。モデルは作っていない。見直しは AI エージェントによるもので、人のレビューは受けていない。
