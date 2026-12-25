# Data model: App Store

データモデルの正本。規約、置き場所、表の一覧、全体の ER 図、主な流れ、横断的な不変条件、この工程で決めたことを置く。領域ごとの列・キー・索引・制約と ER 図は [data-model/](data-model/) の 17 のファイルに置く。

- **列・制約・索引・置き場所の定義の正本は、このファイルと `data-model/`** である。領域の文書は振る舞いの正本で、末尾の「data-model への項目」の表は提案の記録として残す。食い違えば、こちらに合わせる。ただし、ADR の決定と違うときは ADR が勝つ。
- 実装の変更（開発リポジトリの `changes/`）で形を変えるときは、同じ時にここも変える。
- 量は S1（端末 1,000 万、公開アプリ 5 万。[README.md](README.md) の 2 節）の**想定**である。E10・E11・E18 の試験で置き換える。
- 保持期間は草案で、値の正本は `legal.retention` である。値がない区分は、消すジョブを動かさない（[ADR-0099](../decisions/0099-data-classes-and-retention.md)）。
- 2026-12-23 に作った。Dev（テックリード）の承認を待つ草案である。

## 1. ファイルの構成

| ファイル | 領域 | 表の数 |
| --- | --- | --- |
| [developers-and-transfers.md](data-model/developers-and-transfers.md) | 開発者、確認、役割、招待、契約、制限、持ち主の期間、譲渡 | 14 |
| [apps-and-submissions.md](data-model/apps-and-submissions.md) | アプリ、ビルド、掲載情報、提出、公開、売る物 | 13 |
| [analysis.md](data-model/analysis.md) | 検査、所見、似たアプリ、見直し | 8 |
| [review.md](data-model/review.md) | 決定と署名、指針、例、二重審査、異議 | 11 |
| [signing.md](data-model/signing.md) | 証明書、署名の記録、名簿 | 3 |
| [distribution-and-device.md](data-model/distribution-and-device.md) | バリアント、マニフェスト、パック、段階的なリリース。端末のローカルの状態 | 7 |
| [enforcement.md](data-model/enforcement.md) | 案件、措置、承認、停止リスト、届いた数 | 10 |
| [purchases-and-entitlements.md](data-model/purchases-and-entitlements.md) | 注文、試行、取引、権利、`commerce` のコピー | 13 |
| [subscriptions.md](data-model/subscriptions.md) | 契約、期間、変更、止める印 | 8 |
| [refunds-and-notifications.md](data-model/refunds-and-notifications.md) | 返金、チャージバック、開発者への通知 | 8 |
| [accounts-and-family.md](data-model/accounts-and-family.md) | アカウントと保管庫、年齢区分、家族、承認 | 10 |
| [sign-in.md](data-model/sign-in.md) | パスキー、セッション、復旧、待ちの印。買い手と開発者 | 11 |
| [pricing-and-ledger.md](data-model/pricing-and-ledger.md) | 価格、料率、税、仕訳、残高、照合 | 17 |
| [payouts.md](data-model/payouts.md) | 締め、支払い、保留、源泉、明細 | 11 |
| [openness-and-compliance.md](data-model/openness-and-compliance.md) | ほかのストア、別の経路の印と報告、`legal.*`、報告、公的機関の求め | 18 |
| [search-and-ratings.md](data-model/search-and-ratings.md) | 検索、ランキング、評価、不正の対策 | 18 |
| [security-and-operations.md](data-model/security-and-operations.md) | 監査、権限、照合、保全、outbox。クラスタ外の置き場所 | 8 |

合計：Aurora の物理の表は 191（`catalog` 105、`commerce` 51、`ledger` 35）。3 つのクラスタに同じ形で置く 4 表は、それぞれに数えた。ほかに `signing-prod` 2、`security` 2、届いた数の保存先 1。

## 2. 置き場所

| 置き場所 | 中身 | 書き込み元 | 大阪での形 |
| --- | --- | --- | --- |
| Aurora `catalog`（`prod`） | 開発者、アプリ、審査、措置、配信、検索、評価、価格 | 領域のサービス。表ごとに 1 つ（3.1 節） | Global Database のセカンダリ。遅れの強制なし。停止リストは、配った一覧から戻す |
| Aurora `commerce`（`prod`） | アカウント、注文、権利、定期購入、返金、家族、通知 | `commerce-service` だけ | 同上。遅れ 20 秒で呼び出す。失った注文は提供者の一覧と端末の証明から戻す |
| Aurora `ledger`（`prod`） | 仕訳、残高、料率と税、締め、支払い、別の経路の報告（`partner_data`） | `ledger-service` だけ | 同上。`rds.global_db_rpo` を 60 秒に強制 |
| `signing-prod` のアカウント | `signing_ledger`、`signer_registry`、中間の鍵（HSM） | `signing-service` だけ | 専用の小さな Aurora PostgreSQL（`prod` と共有しない）。Global Database のセカンダリを大阪に置き、1 分ごとに両方の地域の消せない S3 にコピーする |
| `security` のアカウント | 照合の実行と差 | `security-reconciler` だけ。`prod` から書けない | S3 にコピーする |
| `log-archive` のアカウント（S3、Object Lock） | 監査ログ、署名の記録、CloudTrail、古い仕訳 | 追記の役割だけ | 両方の地域 |
| `analysis-prod`・`dynamic-analysis` の S3 | 元のバンドル、作り直したファイル、所見の根拠、録画 | `package-processor`、動的な検査 | 元のバンドルだけをコピーする |
| `prod` の S3 と CDN 2 社 | マニフェスト、パック、停止リスト、信頼バンドル、認可の一覧、画像 | 署名のあるものは `signing-service` | 両方の地域に書いてから公開する |
| 届いた数の保存先（`stop_reach`）。検索用と分けた専用の Valkey | 端末の乱数と、一覧の連番 | `storefront-api` | 持たない。失えば数え直す。割合は 1 時間ごとに `catalog` の `stop_reach_hourly` に残す |
| OpenSearch、Valkey | 検索用索引、店に出してよいかの印 | `search-indexer`、措置の処理 | 空から `catalog` で作り直す。東京へ戻る時も同じ |
| SNS・SQS | outbox のイベント | relay | 再送する |
| AppConfig と Git | `release.*`・`ops.*`・`legal.*`、データの区分の表 | 承認の付いた変更 | 両方の地域 |
| `watch` のアカウント（主は大阪） | ハートビートと監視の結果 | 監視用端末 | 東京によらない |
| 端末 | 信頼バンドル、停止リスト、`launch-index`、入れたマニフェスト、権利の証明など 16 種類 | `install-agent`、クライアント | [distribution-and-device.md](data-model/distribution-and-device.md) の 3 節 |
| 提供者 | 本人確認書類、カードと口座番号 | 提供者 | 本システムは参照番号だけを持つ |

持たないもの：買い手の名前・連絡先の `catalog`・`ledger`・outbox・ログへのコピー、カードと口座番号、本人確認書類の画像、端末に入っているアプリの一覧、停止がどの端末で効いたか、外の決済に進んだのが誰か。

## 3. 規約

### 3.1 表の一覧

書き込み元は 1 つの表に 1 つである。例外は `submissions` だけで、コピーの列は `developer-portal`、状態の列は `review-service` が書く（列ごとの権限で分ける）。区分は 3.5 節。詳しい列は、リンク先のファイルの 2 節にある。

**`catalog`**

| 表 | 書き込み元 | 区分 | 量（S1） | 保持 | 詳細 |
| --- | --- | --- | --- | --- | --- |
| `developers` | `developer-portal` | public・vault | 約 5 万行（公開アプリと同じ桁。想定） | 契約の終わりから `legal.retention` | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `developer_verifications` | `developer-portal` | vault | 約 1.5 万行/年（新規 100 件/日のうち確認まで進むものと、年 1 回の再確認） | `developers` と同じ | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `identity_links` | `developer-portal` | vault | 約 20 万行 | `developers` と同じ。止めた開発者の行は残す | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `portal_users` | `developer-portal` | vault | 約 10 万行 | 最後の所属が終わってから 1 年（想定） | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `portal_passkeys` | `developer-portal` | vault | 約 15 万行 | 外してから 18 か月 | [sign-in](data-model/sign-in.md) |
| `portal_sessions` | `developer-portal` | secret | 約 30 万行 | 終わってから 90 日 | [sign-in](data-model/sign-in.md) |
| `portal_recovery_codes` | `developer-portal` | secret | 約 100 万行 | 使った・作り直した日から 90 日 | [sign-in](data-model/sign-in.md) |
| `portal_recovery_requests` | `developer-portal` | vault | 約 3,000 行/年（想定） | 18 か月 | [sign-in](data-model/sign-in.md) |
| `portal_challenges` | `developer-portal` | secret | 約 3 万行/日（想定） | 24 時間 | [sign-in](data-model/sign-in.md) |
| `developer_members` | `developer-portal` | vault | 約 15 万行 | 外れてから 18 か月 | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `developer_invitations` | `developer-portal` | vault | 約 2 万行/年（想定） | 終わってから 90 日（想定） | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `agreement_versions` | `developer-portal` | public | 年に数行 | 消さない | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `agreement_acceptances` | `developer-portal` | vault | 約 5 万行/年 | 契約の終わりから `legal.retention` | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `developer_restrictions` | `developer-portal` | submission | 年に数百行 | 消さない（決定の記録） | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `developer_api_keys` | `developer-portal` | secret | 約 1 万行 | 失効から 1 年 | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `developer_org_events` | `developer-portal` | audit | 約 200 万行/年 | 18 か月（想定） | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `app_ownership_periods` | `developer-portal` | public | 約 6 万行 | 消さない | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `app_transfers` | `developer-portal` | submission | 年に数百行 | 消さない | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `apps` | `developer-portal` | public | 約 10 万行（公開 5 万） | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `builds` | `developer-portal` | submission | 約 100 万行/年（提出 3 万/月と、提出しないビルド） | 行は消さない。バンドルの保持は 3 節 | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `versions` | `developer-portal` | public | 約 40 万行/年 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `version_revisions` | `developer-portal` | submission | 約 40 万行/年 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `listing_revisions` | `developer-portal` | public | 約 200 万行/年 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `listing_snapshots` | `developer-portal` | public | 約 40 万行/年 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `products` | `developer-portal` | public | 約 30 万行（1 アプリ 1,000 まで） | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `product_revisions` | `developer-portal` | public | 約 60 万行/年 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `subscription_groups` | `developer-portal` | public | 約 1 万行 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `submissions` | `developer-portal` | submission | 1,000 行/日 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `remote_behaviors` | `developer-portal` | submission | 1 提出に平均 3 行、200 行まで | `submissions` と同じ | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `releases` | `developer-portal` | business | 約 5 万行 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `change_class_versions` | `developer-portal` | public | 年に数行 | 消さない | [apps-and-submissions](data-model/apps-and-submissions.md) |
| `analysis_runs` | `review-service`（取り込み） | submission | 約 3,700 行/日（提出 1,000 × 静的・動的と、見直し 1,686 本） | 消さない | [analysis](data-model/analysis.md) |
| `findings` | `review-service`（取り込み） | submission | 約 18 万行/日（1 回に 50 項目と置く） | 消さない | [analysis](data-model/analysis.md) |
| `finding_attestations` | `review-service`（取り込み） | submission | `analysis_runs` と同じ | 消さない | [analysis](data-model/analysis.md) |
| `variant_digests` | `review-service`（取り込み） | submission | 約 1.2 万行/日（ビルドに 12） | マニフェストと同じ | [analysis](data-model/analysis.md) |
| `behaviour_profiles` | `review-service`（取り込み） | submission | 約 2,700 行/日 | アプリの公開の間と 1 年 | [analysis](data-model/analysis.md) |
| `similarity_fingerprints` | `review-service`（取り込み） | submission | 約 150 万行 | アプリの公開の間と 1 年 | [analysis](data-model/analysis.md) |
| `recheck_selections` | `review-service`（取り込み） | submission | 1,686 行/日 | 3 年（想定） | [analysis](data-model/analysis.md) |
| `malware_signatures` | `review-service`（取り込み） | submission | 約 10 万行 | 消さない | [analysis](data-model/analysis.md) |
| `review_events` | `review-service` | submission | 約 8,000 行/日 | 消さない | [review](data-model/review.md) |
| `review_decisions` | `review-service` | submission | 約 1,900 行/日（1 提出に `scope` が 2 つ） | 消さない | [review](data-model/review.md) |
| `decision_annotations` | `review-service` | submission | 年に数千行 | 消さない | [review](data-model/review.md) |
| `review_evidence` | `review-service` | submission | 約 3,000 行/日。1 件 20 枚まで | 決定から 1 年 | [review](data-model/review.md) |
| `guideline_clauses` | `review-service` | public | 約 200 行 × バージョン | 消さない | [review](data-model/review.md) |
| `precedents` | `review-service` | submission | 約 2,000 行 | 消さない | [review](data-model/review.md) |
| `second_reviews` | `review-service` | submission | 約 900 行/月 | 消さない | [review](data-model/review.md) |
| `appeals` | `review-service` | submission | 約 300 行/月（想定） | 消さない | [review](data-model/review.md) |
| `appeal_events` | `review-service` | submission | 約 1,500 行/月 | 消さない | [review](data-model/review.md) |
| `reviewer_profiles` | `review-service` | vault | 約 150 行 | 役割を離れてから 7 年 | [review](data-model/review.md) |
| `deferred_issues` | `review-service` | submission | 年に数百行 | 消さない | [review](data-model/review.md) |
| `developer_certificates` | `developer-portal` | public | 約 10 万行 | 失効から 7 年 | [signing](data-model/signing.md) |
| `variants` | `review-service`（取り込み） | submission | 約 1.2 万行/日。公開中 60 万 | 取り下げの後 1 年 | [distribution-and-device](data-model/distribution-and-device.md) |
| `manifests` | `review-service`（取り込み） | public | 約 1.2 万行/日と、鍵のローテーションのときの 60 万 | 取り下げの後 1 年 | [distribution-and-device](data-model/distribution-and-device.md) |
| `packs` | `review-service`（取り込み） | submission | 約 600 万行 | 参照がなくなって 30 日。S3 のバージョンでさらに 30 日 | [distribution-and-device](data-model/distribution-and-device.md) |
| `manifest_packs` | `review-service`（取り込み） | submission | 約 6,000 万行（マニフェスト 60 万 × 約 100） | マニフェストと同じ | [distribution-and-device](data-model/distribution-and-device.md) |
| `rollouts` | `developer-portal` | business | 約 1,000 行/日 | 消さない | [distribution-and-device](data-model/distribution-and-device.md) |
| `rollout_events` | `developer-portal` | business | 約 5,000 行/日 | 消さない | [distribution-and-device](data-model/distribution-and-device.md) |
| `device_contract_versions` | `developer-portal` | public | 年に 1〜2 行 | 消さない | [distribution-and-device](data-model/distribution-and-device.md) |
| `enforcement_cases` | `enforcement-service` | linkage | 約 300 行/月（想定） | 消さない。バンドルは閉じてから 3 年 | [enforcement](data-model/enforcement.md) |
| `enforcement_actions` | `enforcement-service` | submission | 約 600 行/月 | 消さない | [enforcement](data-model/enforcement.md) |
| `enforcement_events` | `enforcement-service` | submission | 約 3,000 行/月 | 消さない | [enforcement](data-model/enforcement.md) |
| `enforcement_approvals` | `enforcement-service` | audit | 約 100 行/月 | 7 年より長く、措置と同じだけ持つ | [enforcement](data-model/enforcement.md) |
| `stoplist_rows` | `enforcement-service` | public | 年 500 行（A4〜A6）。5 年で 2,500 行 | 消さない | [enforcement](data-model/enforcement.md) |
| `stoplist_publications` | `enforcement-service` | public | 年に約 1,000 行 | 消さない | [enforcement](data-model/enforcement.md) |
| `enforcement_notices` | `enforcement-service` | submission | 約 2,000 行/月 | 消さない | [enforcement](data-model/enforcement.md) |
| `app_impact_stats` | `enforcement-service` | telemetry | 約 20 万行 | 35 日 | [enforcement](data-model/enforcement.md) |
| `stop_reach_hourly` | `enforcement-service` | telemetry | 24 行/日 × 見ている連番の数 | 13 か月（案） | [enforcement](data-model/enforcement.md) |
| `price_points` | `developer-portal` | public | 国ごとに 約 300 行（日本は 276 段） | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `price_schedules` | `developer-portal` | business・public | 約 30 万行 × 国。S1 は日本だけ | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `distribution_targets` | `review-service` | submission | 1 提出に平均 1.2 行 | 提出と同じ | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `alternative_stores` | `review-service` | public | 数十行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `alternative_store_events` | `review-service` | audit | 年に数十行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `store_registry_lists` | `review-service` | public | 年に数十行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `legal_config_changes` | 運用者の画面 | audit | 年に数百行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `disclosure_items` | 運用者の画面 | public | 約 60 行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `disclosure_texts` | 運用者の画面 | public | 事項 × 言語 × バージョン | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `policy_changes` | 運用者の画面 | public | 年に数十行 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `report_metric_defs` | 運用者の画面 | public | 約 40 行 × バージョン | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `report_metrics` | 運用者の画面 | public | 約 500 行/月 | 消さない | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `authority_requests` | 運用者の画面 | vault | 年に数十行（想定） | `legal.retention` | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `authority_decisions` | 運用者の画面 | vault | 依頼に 1〜3 行 | 記録は `legal.retention`。渡したコピーは 90 日 | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `app_search_state` | `search-service` | public | 約 5 万行 | アプリがある間 | [search-and-ratings](data-model/search-and-ratings.md) |
| `generic_terms` | `search-service` | public | 5,000 行まで | 消さない | [search-and-ratings](data-model/search-and-ratings.md) |
| `ranking_weight_versions` | `search-service` | public | 年に数十行 | 消さない | [search-and-ratings](data-model/search-and-ratings.md) |
| `chart_runs` | `search-service` | public | 約 1,500 行/日（30 分類 × 2 種類 × 24） | 13 か月（想定） | [search-and-ratings](data-model/search-and-ratings.md) |
| `chart_entries` | `search-service` | public | 約 30 万行/日 | `chart_runs` と同じ | [search-and-ratings](data-model/search-and-ratings.md) |
| `usage_tickets` | `search-service` | telemetry | 約 140 万行/日（新しい入手に 1 枚） | 60 日（想定） | [search-and-ratings](data-model/search-and-ratings.md) |
| `search_history` | `search-service` | subject | 約 430 万行/日。90 日で 約 3.9 億行 | 90 日 | [search-and-ratings](data-model/search-and-ratings.md) |
| `ratings` | `review-writer` | linkage | 約 1.5 万行/日 | 本人が消すか、退会まで | [search-and-ratings](data-model/search-and-ratings.md) |
| `reviews` | `review-writer` | public | 約 5,000 行/日（想定） | 消した・取り下げた文は 1 年 | [search-and-ratings](data-model/search-and-ratings.md) |
| `review_replies` | `review-writer` | public | 約 1,000 行/日 | レビューと同じ | [search-and-ratings](data-model/search-and-ratings.md) |
| `review_reports` | `review-writer` | linkage | 約 500 行/日 | 1 年 | [search-and-ratings](data-model/search-and-ratings.md) |
| `review_removal_appeals` | `review-writer` | linkage | 月に数百行 | 1 年 | [search-and-ratings](data-model/search-and-ratings.md) |
| `rating_resets` | `review-writer` | public | 年に数千行 | 消さない | [search-and-ratings](data-model/search-and-ratings.md) |
| `rating_aggregates` | `review-writer` | public | 約 5 万行 | 最新 | [search-and-ratings](data-model/search-and-ratings.md) |
| `integrity_events` | `integrity-service` | linkage | 約 145 万行/日。35 日で 約 5,100 万行 | `catalog` に 35 日、S3（Parquet）に 13 か月 | [search-and-ratings](data-model/search-and-ratings.md) |
| `integrity_decisions` | `integrity-service` | linkage | 約 150 万行/日 | イベントと同じ | [search-and-ratings](data-model/search-and-ratings.md) |
| `count_runs` | `integrity-service` | public | 月に数回 | 消さない | [search-and-ratings](data-model/search-and-ratings.md) |
| `integrity_actions` | `integrity-service` | submission | 月に数百行 | 消さない | [search-and-ratings](data-model/search-and-ratings.md) |
| `operator_roles` | 運用者の画面 | audit | 約 300 行 | 外してから 7 年 | [security-and-operations](data-model/security-and-operations.md) |
| `jit_grants` | 運用者の画面 | audit | 約 3,000 行/月（想定） | 7 年 | [security-and-operations](data-model/security-and-operations.md) |

**`commerce`**

| 表 | 書き込み元 | 区分 | 量（S1） | 保持 | 詳細 |
| --- | --- | --- | --- | --- | --- |
| `account_passkeys` | `commerce-service` | subject | 約 1,300 万行（想定） | 外してから 90 日 | [sign-in](data-model/sign-in.md) |
| `account_sessions` | `commerce-service` | secret | 約 1,500 万行（想定） | 終わってから 90 日 | [sign-in](data-model/sign-in.md) |
| `account_recovery_codes` | `commerce-service` | secret | 約 1 億行（1 人 10 個） | 使った・作り直した日から 90 日 | [sign-in](data-model/sign-in.md) |
| `account_recovery_requests` | `commerce-service` | subject | 約 20 万行/年（想定） | 終わってから 1 年 | [sign-in](data-model/sign-in.md) |
| `account_holds` | `commerce-service` | subject | 約 30 万行/年（想定） | 終わってから 1 年 | [sign-in](data-model/sign-in.md) |
| `signin_challenges` | `commerce-service` | secret | 約 10 万行/日（想定） | 24 時間 | [sign-in](data-model/sign-in.md) |
| `account_ref_mappings` | `commerce-service` | linkage | 譲渡 1 回につき有効な買い手の数 | 90 日 | [developers-and-transfers](data-model/developers-and-transfers.md) |
| `purchase_intents` | `commerce-service` | linkage | 約 1,200 万行/月 | 90 日（想定。注文は別に残る） | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `orders` | `commerce-service` | linkage・money | 約 1,010 万行/月（都度 500 万、更新 約 510 万）。最大 300 件/秒 | `legal.retention`（税と会計の期間） | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `payment_attempts` | `commerce-service` | money | 約 1,200 万行/月 | `orders` と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `transactions` | `commerce-service` | linkage | 約 1,010 万行/月 | `orders` と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `entitlement_events` | `commerce-service` | linkage | 約 143 万行/日（無料の入手）と、有料の最大 約 33 万行/日。1 年 最大 約 6.4 億行 | `legal.retention`。退会後も番号だけで残す | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `entitlements` | `commerce-service` | linkage | 約 5 億行/年ずつ増える | 退会まで。退会後は使えない形で残す | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `app_account_refs` | `commerce-service` | linkage | 約 1 億行 | 退会まで | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `entitlement_proofs` | `commerce-service` | linkage | 約 5,000 万行（端末 1 台に買い物のあるアプリ 5 つ） | 90 日使われなければ消す（想定） | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `product_copies` | `commerce-service` | public | 約 30 万行 | 元と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `price_copies` | `commerce-service` | business・public | 約 30 万行 × 改訂 | 元と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `app_sale_copies` | `commerce-service` | public | 約 5 万行 | 元と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `app_ownership_copies` | `commerce-service` | public | 約 6 万行 | 消さない | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `money_rule_copies` | `commerce-service` | public | 約 10 万行 | 元と同じ | [purchases-and-entitlements](data-model/purchases-and-entitlements.md) |
| `subscriptions` | `commerce-service` | linkage | 有効 500 万行。1 年に 約 500 万行ずつ増える（想定） | `legal.retention` | [subscriptions](data-model/subscriptions.md) |
| `subscription_periods` | `commerce-service` | linkage | 約 510 万行/月 | `orders` と同じ | [subscriptions](data-model/subscriptions.md) |
| `subscription_anchors` | `commerce-service` | linkage | 契約に平均 1.2 行 | 契約と同じ | [subscriptions](data-model/subscriptions.md) |
| `subscription_events` | `commerce-service` | linkage | 約 600 万行/月 | 契約と同じ | [subscriptions](data-model/subscriptions.md) |
| `subscription_changes` | `commerce-service` | linkage | 約 10 万行 | 効いたら消す | [subscriptions](data-model/subscriptions.md) |
| `billing_holds` | `commerce-service` | linkage | ふだん数千行。A5・A6 で最大はそのアプリの契約の数 | 契約と同じ | [subscriptions](data-model/subscriptions.md) |
| `price_consents` | `commerce-service` | linkage | 値上げのたびに契約の数 | 契約と同じ | [subscriptions](data-model/subscriptions.md) |
| `offer_redemptions` | `commerce-service` | linkage | 約 50 万行/月 | 契約と同じ | [subscriptions](data-model/subscriptions.md) |
| `refund_cases` | `commerce-service` | linkage | 約 10 万行/月（申請率 1%）。人の見直し 2 万 | `orders` と同じ | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `refund_case_events` | `commerce-service` | linkage | 約 40 万行/月 | 案件と同じ | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `refunds` | `commerce-service` | money | 約 10 万行/月 | `orders` と同じ | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `chargebacks` | `commerce-service` | money | 約 2,000 行/月（想定） | `orders` と同じ | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `app_event_counters` | `commerce-service` | public | 約 5 万行 | アプリと同じ | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `developer_events` | `commerce-service` | linkage | 平均 10 件/秒。1 日 約 86 万行、180 日で 約 1.6 億行 | 180 日 | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `event_endpoints` | `commerce-service` | secret | 約 1 万行 | 消してから 90 日 | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `event_deliveries` | `commerce-service` | telemetry | 約 100 万行/日 | 30 日 | [refunds-and-notifications](data-model/refunds-and-notifications.md) |
| `accounts` | `commerce-service` | subject | 約 1,000 万行（端末と同じ桁） | 退会後は `closed` の行だけを `legal.retention` まで残す | [accounts-and-family](data-model/accounts-and-family.md) |
| `account_vault` | `commerce-service` | vault | 約 1,000 万行 | 退会で消す。保全フラグがあれば残す | [accounts-and-family](data-model/accounts-and-family.md) |
| `account_age_bands` | `commerce-service` | subject | 約 1,000 万行 | 退会まで | [accounts-and-family](data-model/accounts-and-family.md) |
| `families` | `commerce-service` | subject | 約 100 万行（想定） | 閉じてから 1 年（想定） | [accounts-and-family](data-model/accounts-and-family.md) |
| `family_members` | `commerce-service` | subject | 約 300 万行 | 抜けてから 1 年（想定。365 日に 2 回の数え方に使う） | [accounts-and-family](data-model/accounts-and-family.md) |
| `share_settings` | `commerce-service` | subject | 約 300 万行 | 退会まで | [accounts-and-family](data-model/accounts-and-family.md) |
| `entitlement_shares` | `commerce-service` | linkage | 約 500 万行（想定） | 権利と同じ | [accounts-and-family](data-model/accounts-and-family.md) |
| `approval_requests` | `commerce-service` | linkage | 約 100 万行/月（想定） | 注文と同じ。注文にならなければ 90 日 | [accounts-and-family](data-model/accounts-and-family.md) |
| `guardian_app_consents` | `commerce-service` | linkage | 約 500 万行（想定） | 子どもが 18 歳になるか、退会まで | [accounts-and-family](data-model/accounts-and-family.md) |
| `minor_cancellation_cases` | `commerce-service` | linkage | 約 1,000 行/月（想定） | `orders` と同じ | [accounts-and-family](data-model/accounts-and-family.md) |
| `route_tokens` | `commerce-service` | public | 約 30 万行/月（想定） | 13 か月。仮の印で届かないものは 30 日 | [openness-and-compliance](data-model/openness-and-compliance.md) |

**`ledger`**

| 表 | 書き込み元 | 区分 | 量（S1） | 保持 | 詳細 |
| --- | --- | --- | --- | --- | --- |
| `fx_rates` | `ledger-service` | public | 約 1 万行/年 | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `ledger_accounts` | `ledger-service` | money | 約 2.5 万行（開発者 × 通貨 × 種類） | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `commission_schedule` | `ledger-service` | public | 数百行 | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `developer_commission_classes` | `ledger-service` | money | 約 1 万行/年 | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `tax_rule_versions` | `ledger-service` | public | 数十行 | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `developer_tax_profiles` | `ledger-service` | money | 約 6,000 行と、変更の行 | `legal.retention` | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `journal_keys` | `ledger-service` | money | 約 1,100 万行/月 | 仕訳と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `journals` | `ledger-service` | money | 約 1,100 万行/月 | 13 か月後に S3 へコピーし、消す時期は `legal.retention` | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `journal_lines` | `ledger-service` | money | 約 4,000 万行/月、約 6 GB/月。最大 約 1,200 行/秒 | `journals` と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `account_balances` | `ledger-service` | money | 約 2 万行 | 口座と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `ledger_daily_totals` | `ledger-service` | money | 約 30 行/日 | 仕訳と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `ledger_rejects` | `ledger-service` | money | ふだん 0 | 仕訳と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `recon_breaks` | `ledger-service` | money | 月に数百行 | 仕訳と同じ | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `tax_documents` | `ledger-service` | money | 約 1,010 万行/月 | `legal.retention` | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `app_ownership_copies` | `ledger-service` | public | 約 6 万行 | 消さない | [pricing-and-ledger](data-model/pricing-and-ledger.md) |
| `close_periods` | `ledger-service` | money | 12 行/年 | 消さない | [payouts](data-model/payouts.md) |
| `payout_batches` | `ledger-service` | money | 月に 1〜3 行 | 消さない | [payouts](data-model/payouts.md) |
| `payout_approvals` | `ledger-service` | audit | 1 つの一括に 2 行 | 消さない | [payouts](data-model/payouts.md) |
| `payouts` | `ledger-service` | money | 約 5,000 行/月 | 消さない | [payouts](data-model/payouts.md) |
| `payout_events` | `ledger-service` | money | 約 2 万行/月 | 消さない | [payouts](data-model/payouts.md) |
| `payout_holds` | `ledger-service` | money | 月に数百行 | 消さない | [payouts](data-model/payouts.md) |
| `payout_accounts` | `ledger-service` | vault | 約 6,000 行 | 契約の終わりから `legal.retention` | [payouts](data-model/payouts.md) |
| `withholding_rules` | `ledger-service` | public | 数百行 | 消さない | [payouts](data-model/payouts.md) |
| `treaty_documents` | `ledger-service` | vault | 数百行 | `legal.retention` | [payouts](data-model/payouts.md) |
| `developer_statements` | `ledger-service` | money | 約 5,000 行/月 | 消さない | [payouts](data-model/payouts.md) |
| `business_days` | `ledger-service` | public | 約 120 行/年 | 消さない | [payouts](data-model/payouts.md) |
| `reported_transactions`（`partner_data`） | `ledger-service` | money | 約 5 万行/月（想定） | `legal.retention` | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `route_invoices`（`partner_data`） | `ledger-service` | money | 開発者 × 月 | `legal.retention` | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `route_invoice_lines`（`partner_data`） | `ledger-service` | money | 約 5 万行/月 | 請求と同じ | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `route_arrears`（`partner_data`） | `ledger-service` | money | 数十行 | `legal.retention` | [openness-and-compliance](data-model/openness-and-compliance.md) |
| `route_audits`（`partner_data`） | `ledger-service` | money | 四半期に数件 | 資料は 180 日。結果の行は `legal.retention` | [openness-and-compliance](data-model/openness-and-compliance.md) |

**3 つのクラスタに同じ形で置くもの**

| 表 | 書き込み元 | 区分 | 量（S1） | 保持 | 詳細 |
| --- | --- | --- | --- | --- | --- |
| `audit_events` | 操作をしたサービス | audit | 約 10 万行/月（3 つの合計。想定） | 7 年。`log-archive` へ 1 分ごとにコピーする | [security-and-operations](data-model/security-and-operations.md) |
| `audit_heads` | 操作をしたサービス | audit | クラスタに 1 行 | 最新 | [security-and-operations](data-model/security-and-operations.md) |
| `legal_holds` | 操作をしたサービス | audit | 数百行（想定） | 外してから 7 年 | [security-and-operations](data-model/security-and-operations.md) |
| `outbox` | 操作をしたサービス | 中身による | 最大 約 1,000 行/秒（`commerce`） | 送ってから 7 日 | [security-and-operations](data-model/security-and-operations.md) |

**Aurora の外**

| 表 | 書き込み元 | 区分 | 量（S1） | 保持 | 詳細 |
| --- | --- | --- | --- | --- | --- |
| `signing_ledger` | `signing-service`（置き場所は `signing-prod`） | audit | 約 1.3 万行/日（マニフェスト 1.2 万、停止のヘッドの 1 時間ごとの出し直し、証明書など）。領収と権利の証明を除く | 7 年。東京と大阪の S3 にコピーする | [signing](data-model/signing.md) |
| `signer_registry` | `signing-service`（置き場所は `signing-prod`） | audit | 約 200 行 | 7 年 | [signing](data-model/signing.md) |
| `stop_reach` | `storefront-api`（置き場所は 届いた数の保存先） | telemetry | 約 1,000 万行（端末 1 台に 1 行を上書き） | 35 日 | [enforcement](data-model/enforcement.md) |
| `reconciliation_runs` | `security-reconciler`（置き場所は `security`） | audit | 件数が 5 分ごと（288 行/日 × 種類）、全件が毎日 | 7 年 | [security-and-operations](data-model/security-and-operations.md) |
| `reconciliation_breaks` | `security-reconciler`（置き場所は `security`） | audit | ふだん 0 | 7 年 | [security-and-operations](data-model/security-and-operations.md) |

「書き込み元」の `運用者の画面` は、コンテナ `operator-console` である（[README.md](README.md) の 1.2 節）。

### 3.2 ID と名前

| 対象 | 形 |
| --- | --- |
| 行の ID | UUIDv7。列名は `<もの>_id`。`id` だけの名前は使わない |
| 推測されてはならない番号 | `app_account_ref`、`token_id`（別の経路の印）、`reach_token`、`usage_ticket`、`device_ref` は乱数（UUIDv4 か 256 ビット）。時刻を含む UUIDv7 を使わない |
| 中身で決まるもの | `sha256`、`snapshot_hash`、`manifest_hash`、`pack_hash`。`bytea` の 32 バイト |
| 公開の順番 | `(epoch, seq)`（停止リスト）、`list_seq`（認可の一覧）、`signing_seq`（署名の記録）、`app_seq`（アプリごとの通知）、`build_number`（アプリの中）。どれも進むだけ |
| 運用者・審査員 | 社内の認証の ID（`text`）。`operator_id`・`signer_id`・`reviewer_id` |
| 状態の値 | `text` と CHECK。英小文字と下線 |
| コピーの表 | `_copies` で終える。`source_version` を必ず持つ |

- 開発者（個人か組織）の列は、どの表でも `developer_id`。`org_id` は使わない。
- 本家の名前を表・列・値に使わない。

### 3.3 見える範囲と RLS

| 範囲 | 表 | 守り方 |
| --- | --- | --- |
| 開発者 | `catalog` の `developer_id` を持つ表と、`app_id` を持つ提出・公開・異議・措置の通知の表 | `FORCE ROW LEVEL SECURITY`。`developer-portal` が `SET LOCAL app.developer_id` を入れる。`app_id` の表は、`app_owner_at(app_id, now())` が一致する行だけ。入れなければ 0 行 |
| 開発者（購入の分） | 直接に読める表はない | `commerce` の関数だけ。自分の `developer_id` の取引・契約・通知を `app_account_ref` で返す。5 人に満たない集計は隠す |
| 開発者（お金） | `ledger` の自分の口座、支払い、明細、請求 | FORCE RLS（`developer_id`） |
| 買い手 | `commerce` の自分の行、`catalog` の自分の評価と検索履歴 | `SET LOCAL app.account_id` と FORCE RLS。家族の管理者は、子どもの分を関数で読む |
| 審査員・T&S・CS・経理・法務 | 役割ごと | 役割のビューと JIT の権限（DT-OPS-002） |
| 署名 | `catalog` の専用ビュー | 読むだけ。`review_decisions`、`finding_attestations`、`variants`、`developer_certificates`、`enforcement_*`、`app_impact_stats`、`app_transfers` |
| 関数だけ | `vault.account_vault`、`identity_links`、スキーマ `signin` の 6 表、`portal_recovery_codes`・`portal_challenges` | `SELECT` をどのロールにも与えない |

**開発者に表示しない列。** `ratings.account_id`、`orders.account_id`・`payer_account_id`・年齢区分、`refund_cases.buyer_note_enc`、`review_removal_appeals`、`search_history`、[accounts-and-family.md](data-model/accounts-and-family.md) のすべての表。開発者の API の応答の型に、これらの名前が現れたら CI で落とす。

### 3.4 クラスタ間のコピー

クラスタをまたぐ外部キーとトランザクションはない。outbox でコピー、受け手は `source_version` の古いものを捨てる。どのコピーも、遅れたときに**売らない・支払わない**側に倒す。ただし、起動は止めない。

| 正本 | コピー | 遅れの目標 | 遅れたとき、番号が飛んだとき |
| --- | --- | --- | --- |
| `catalog` `product_revisions`・`price_schedules` | `commerce` `product_copies`・`price_copies` | 5 分 | 端末の `price_rev` と違えば `price_changed`。古い価格で請求しない |
| `catalog` の措置と能力 | `commerce` `app_sale_copies`、`billing_holds` | 5 分 | 遅れの間に売れた分は、措置の案件で返金する。15 分で呼び出す |
| `catalog` `app_ownership_periods` | `commerce`・`ledger` `app_ownership_copies` | `effective_at` の前に届く。24 時間以上ある | 受け取りがなければ、譲渡を 24 時間延ばす。期間の行がない時刻は、`commerce` は売らず、`ledger` は `ledger_rejects` に置く |
| `ledger` `commission_schedule`・`tax_rule_versions`・開発者の区分 | `commerce` `money_rule_copies` | 有効日の 24 時間前まで | 呼び出す。有効な行がなければ買えない |
| `commerce` `orders`・`refunds`・`chargebacks` | `ledger` `journals` | 1 分。15 分を超えた欠落は出し直す | 照合が 5 分ごとに探す。月の締めは、欠落が 0 になるまで待つ |
| `ledger` の支払い・残高 | `catalog` へのコピーは作らない | — | 開発者の画面は `ledger-service` の API を読む |
| `commerce` の初めての入手 | `catalog` `integrity_events` | 1 時間の回に間に合う | ランキングは前の回を出し続ける |
| `commerce` の支払った人の数 | `catalog` `app_impact_stats` | 1 日 | `impact` を多いほうに読む |
| `commerce` `accounts` の退会 | `catalog` `ratings`・`search_history` | 24 時間 | 毎日の照合で消し残りを探す |
| `catalog` の承認 | `signing-prod` はコピーを持たず、ビューを読む | その場 | 読めなければマニフェストに署名しない。停止リストは、承認の署名と端末内の名簿で出せる |
| `catalog` の停止リスト | CDN と端末 | オンラインの端末の 95% に 15 分 | 端末は、持っている最後の一覧で動く |

### 3.5 データの区分と暗号化

区分は [security-and-operations.md](security-and-operations.md) の 4.6 節の 10。マニフェストの「区分」の列は、表の中のいちばん重いものを先に書く。

- `secret`・`vault` の列は、アプリ側で AES-256-GCM の鍵で暗号化する。列名は `_enc` で終わる。鍵は KMS の `vault` の鍵でラップし、アカウントか開発者ごとに分ける。
- 照合するための値は HMAC にし、`_hash` で終わる名前にする。鍵のバージョンを持つ。
- `linkage`（人とアプリの組）を置く表は、購入と権利、評価、番号を隠した不正のイベント、案件の 4 つの種類だけ。ほかの表に `account_id` と `app_id` を並べると CI で落とす。
- 開発者の業務の設定（公開前の価格、段階的なリリースなど）は `business` である。outbox は、運ぶ中身のいちばん重い区分を引き継ぐ。`topic` ごとに `data_class_registry` に登録する（ADR-0099）。

### 3.6 時刻

- すべて `timestamptz`（UTC）。日・月の単位は日本時間で切り、`date` か `yyyymm`（整数）で持つ。
- お金と持ち主は、処理した時刻ではなく**イベントの時刻**で引く（`orders` の作成、`paid_at`、`journals.occurred_at`）。
- 契約の期間だけは、契約の `billing_time_zone` の暦で数える。

### 3.7 お金と率

- 額は、通貨の最小単位の `bigint`。円は 1 円。浮動小数点数を使わない。
- 率はベーシスポイントの整数（`rate_bps`）。為替は `numeric(20,10)`。
- 端数の決まりは [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) の 6.2 節。計算は `packages/money-rules` の 1 か所で行う。

### 3.8 分割・保持・削除

| 分け方 | 表 |
| --- | --- |
| 日ごと。古い区切りを外す | `integrity_events`・`integrity_decisions`（35 日）、`search_history`（90 日）、`developer_events`（180 日）、`event_deliveries`（30 日）、`outbox`（7 日） |
| 月ごと | `journals`・`journal_lines`（13 か月後に S3 へ）、`audit_events`（7 年）、`developer_org_events`（18 か月）、`findings`、`chart_entries` |
| `account_id` のハッシュで 64 | `entitlement_events`、`entitlements` |
| 冪等キーのハッシュで 16 | `journal_keys` |
| 分けない | そのほか。`orders` は、一意制約のために S1 では分けない |

- **ソフトデリートを一般に使わない。** 終わりは状態か `…_at` の列で表す。
- 追記だけの表（`review_decisions`、`…_events`、`entitlement_events`、`journals`・`journal_lines`、`…_approvals`、`audit_events` など）は、どのロールにも `UPDATE`・`DELETE` を与えない。
- 消すのは `retention-sweeper` だけ。`legal.retention` の値と `legal_holds` を同じトランザクションで見る。値がないか、印を引けなければ消さない。
- 退会では `vault` の行と鍵を消し、`subject` の行を消す。購入と台帳は、期間の終わりまで番号だけで残す（[ADR-0100](../decisions/0100-account-rows-and-vault-schema.md)）。

### 3.9 outbox と冪等

- イベントは、元の変更と同じトランザクションで `outbox` に書く。
- 受け手の冪等キー：`journal_keys`、`entitlement_events` の `cause_id`、`subscription_events` の `cause_id`、コピーの `source_version`。
- 外の提供者を呼ぶ前に、参照番号の行を書く（`payment_attempts`、`refunds`、`payouts`）。結果が分からなければ、同じ番号で照会する。

## 4. 全体の ER 図

領域をまたぐ関係だけを示す。列は書かない。点線は、クラスタかアカウントをまたぎ、外部キーがないことを示す。

```mermaid
erDiagram
    developers ||--o{ app_ownership_periods : "持つ"
    apps ||--o{ app_ownership_periods : "持ち主"
    apps ||--o{ submissions : "提出"
    submissions ||--o{ review_decisions : "決定"
    review_decisions ||..o{ signing_ledger : "証拠"
    manifests }o..|| signing_ledger : "署名"
    apps ||--o{ enforcement_actions : "措置"
    enforcement_actions ||--o{ stoplist_rows : "一覧の行"
    stoplist_publications ||--o{ stoplist_rows : "公開"
    stoplist_publications |o..|| signing_ledger : "署名"
    apps ||..o{ orders : "買われる"
    accounts ||--|{ account_passkeys : "サインイン"
    accounts ||--o{ account_holds : "待ち"
    accounts ||--o{ orders : "買う"
    accounts ||--o{ entitlements : "使える"
    orders ||..o{ journals : "記帳"
    developers ||..o{ payouts : "支払う"
```

## 5. 主な流れ

### 5.1 審査の決定から端末まで

| 順 | 置き場所 | 書くもの | 書き込み元 |
| --- | --- | --- | --- |
| 1 | `catalog` | `submissions`（コピー）、`builds` | `developer-portal` |
| 2 | `catalog` | `analysis_runs`・`findings`・`finding_attestations`・`variants` | `review-service`（取り込み） |
| 3 | `catalog` | `review_decisions`（署名付き）、`review_events`、`version_revisions` の決定の ID | `review-service` |
| 4 | `signing-prod` | `signing_ledger`。証拠のハッシュと、署名する文のハッシュ | `signing-service` |
| 5 | S3・`catalog` | エンベロープ、`manifests`（`signing_seq`・`decision_ids`） | `signing-service` が置き、`review-service` が行を書く |
| 6 | `catalog` | `releases`・`rollouts` | `developer-portal` |
| 7 | 端末 | 入れたマニフェストとエンベロープ | `install-agent` |

```mermaid
sequenceDiagram
    participant R as review-service
    participant D as catalog
    participant S as signing-service
    participant L as signing_ledger
    participant C as S3・CDN
    participant T as 端末
    R->>D: 決定と審査員の署名（1 つの行）
    R->>S: 提出の ID
    S->>D: 専用ビューで決定・所見・バリアントを読む
    S->>S: 自分の名簿で署名を検証する
    S->>L: 証拠と文のハッシュ（書けなければ止まる）
    S->>C: 署名したマニフェスト
    S-->>R: signing_seq
    R->>D: manifests の行
    T->>C: マニフェストを取り、署名を検証して入れる
```

たどり方：端末のマニフェストの決定の ID → `review_decisions` → `payload_hash` と署名 → `signer_registry`。逆に、`signing_ledger.evidence_refs` から決定へ戻れる。

### 5.2 停止の承認から端末まで

段階ごとの鍵は [enforcement.md](data-model/enforcement.md) の 3 節にある。

```mermaid
sequenceDiagram
    participant O as 承認者
    participant E as enforcement-service
    participant D as catalog
    participant S as signing-service
    participant C as CDN
    participant T as 端末
    participant K as security の照合
    O->>E: rows_hash への署名（人数の分）
    E->>D: enforcement_approvals・stoplist_rows の案
    E->>S: action_id
    S->>D: 承認を読み、impact を数え直す
    S->>S: 名簿で確認し、signing_ledger に書く
    S-->>E: signing_seq と署名したヘッド
    E->>D: stoplist_publications の (epoch, seq)
    E->>C: 監視の後に全体へ公開
    T->>C: ヘッドと差分を取り、launch-index を作る
    T->>E: 連番だけを返す（stop_reach）
    K->>K: 承認・署名の記録・KMS の記録を比べる
```

`stop_reach` へのリクエストは `storefront-api` が受ける。図では省いた。

### 5.3 購入から開発者への支払いまで

| 順 | クラスタ | 1 つのトランザクションで書くもの |
| --- | --- | --- |
| 1 | `commerce` | `purchase_intents`、`orders`（`pending`、コピーの列）、`payment_attempts` |
| 2 | `commerce` | 試行 `succeeded`、注文 `paid`、`transactions`、`entitlement_events`・`entitlements`、`outbox` |
| 3 | `ledger` | `journal_keys`、`journals`・`journal_lines`、`account_balances` |
| 4 | `ledger` | 締め：`month_closed` の仕訳、`close_periods` |
| 5 | `ledger` | `payout_batches`・`payout_approvals`、`payouts`、`payout_submitted` の仕訳 |

1,100 円の買い切り（国内の開発者、率は仮の 20%）では、`orders` は 1,100・100・200・20・880。`journal_lines` は、借方 `psp_receivable` 1,100、貸方 `developer_pending` 880・`commission_revenue` 200・`tax_payable:commission` 20 で、和が等しい。売上の消費税 100 は開発者の取り分に含む。

### 5.4 アプリの譲渡

```mermaid
sequenceDiagram
    participant P as developer-portal
    participant G as catalog
    participant M as commerce
    participant L as ledger
    P->>G: app_transfers を scheduled、期間の 2 行、outbox
    G-->>M: 期間のコピー（source_version）
    G-->>L: 期間のコピー（source_version）
    M-->>G: commerce_ack_at
    L-->>G: ledger_ack_at
    alt effective_at までに両方がそろった
        P->>G: completed
        M->>M: account_ref_mappings を 1 回作る
    else そろわない
        P->>G: effective_at を 24 時間延ばし、期間の行を書き直す
    end
```

期間の行を先の時刻で書くので、`effective_at` を延ばすときは、まだ始まっていない行だけを書き直し、`source_version` を上げる。始まった行は直さない。

延ばす処理は、`effective_at` の 1 時間前に行う。届いていないクラスタが古い時刻で切り替わることはない。届いているほうのクラスタに新しい時刻が届くまでの間に注文があれば、`ledger` の検算で見つかる。

### 5.5 退会

依頼されたら、`accounts.close_requested_at` を書き、本人に通知する。通知を送れてから 24 時間は、取り消せる（[accounts-and-sign-in.md](accounts-and-sign-in.md) の 5.1 節）。24 時間後に、`accounts` の行をロックし、依頼が残っていて、`takeover_lock` がないことを見てから、次を行う（前は、待つことをここに書いていなかった）。

1. `commerce`：`accounts` を `closed` に、`vault.account_vault` の行とデータ鍵、スキーマ `signin` の行を消す。家族を抜け、契約の更新を切る。outbox `account.closed`。
2. `catalog`：`ratings`・`search_history` を消し、`rating_aggregates` を次の回で直す。
3. `ledger`：何もしない。買い手の番号を持たないからである。
4. 24 時間後に、消し残りを照合する。`legal_holds` の付いた行は残し、読めなくする。

## 6. 横断的な不変条件

| # | 不変条件 | 守る場所 | 確認方法 |
| --- | --- | --- | --- |
| I1 | 仕訳ごと・通貨ごとに、借方の和 ＝ 貸方の和。行は書き換えない | 制約トリガー、権限 | 性質テスト。毎晩、全口座の和が 0 |
| I2 | 同じ元のイベントから、仕訳は 1 つ | `journal_keys` の主キー | 同じ通知を 2 回送る |
| I3 | `paid` の注文には、15 分の内に `order_paid` の仕訳が 1 つある | 5 分ごとの照合 | 注文と台帳の件数と額 |
| I4 | 注文の返した額 ≦ 支払った額。仕訳の累計の戻しも同じ | `orders` の CHECK、累計の式 | 性質テスト（部分の返金 20 回） |
| I5 | 開いている注文は、アカウントと商品に 1 つ。開いている試行は、注文に 1 つ | 部分一意 | 並行テスト |
| I6 | `entitlements` は `entitlement_events` の畳み込みと同じ | `applyEntitlementEvent()` | 毎日、1% を畳み込み直す |
| I7 | 人の決定には署名がある。却下と新しいアプリの承認は人の決定だけ | `review_decisions` の CHECK とトリガー | 署名のない行を入れて拒否される |
| I8 | 公開中の組には、無効にされていない `baseline` と `listing` の承認があり、ハッシュが一致する | `publishRelease()` | 毎時、全部の `releases` を調べる |
| I9 | `manifests` と `stoplist_publications` の `signing_seq` は、`signing_ledger` の `signed` の行を指す。切り替えで失った行は、`original_signing_seq` が同じ `recovered` の行で見る | `signing-service` | 5 分ごとの件数、毎日の全件（`reconciliation_runs`） |
| I10 | 停止リストの `(epoch, seq)` は進むだけ。終わっていない公開は 1 つだけ。効いている行と、いま公開する措置の行のすべてのハッシュ ＝ `snapshot_hash` | `publishStoplist()`、部分一意、`stoplist-ref` | 公開のたびに 2 つの実装で比べる |
| I11 | A4〜A6 の行には、決まった人数の、期限内の承認の署名がある | `enforcement-service` と `signing-service` の両方 | 承認のない依頼を毎月入れて拒否される |
| I12 | アプリの持ち主は、どの時刻にも 1 人 | 排他制約、期間の関数 | 毎日、すき間と重なりを調べる |
| I13 | `orders.developer_id` ＝ 注文を作った時刻の持ち主 | コピーの検算 | `ledger` の受け取りで比べ、違えば `ledger_rejects` |
| I14 | 未成年の注文には、保護者の承認がある。承認は 1 回だけ使える | `orders` の CHECK と一意 | 毎日の照合（K10） |
| I15 | `account_id` と `app_id` を並べて持つのは、3.5 節の 4 つの種類の表だけ。`ledger` に買い手の番号はない | CI（`data_class_registry`） | 列名の検査、ログの走査 |
| I16 | 開発者に返すものに、`account_id`・名前・連絡先がない | 応答の型、RLS | 合成の人の値を流して探す（DT-PRV-001） |
| I17 | 開いている支払いは、開発者と通貨に 1 つ。作った人は承認しない | 部分一意、トリガー | 並行テスト |
| I18 | 保全フラグの付いた行は消えない | `retention-sweeper` | 印を付けて、期限の後も残ることを見る |
| I19 | 監査ログのハッシュチェーンが切れていない | `audit_heads`、`log-archive` | 1 分ごとのコピーの先頭を `watch` が見る |
| I20 | 復旧の待ちの間に、止めた操作（DT-ACC-003・005）が成り立たない。復旧で `entitlements` の行は変わらない | `account_holds` を同じトランザクションで読む | PROP-ACC-001・002 |

## 7. この工程で決めたこと

N1〜N8 は [design-log.md](design-log.md) の「次の工程で名前と正本を揃えるもの」の 8 つへの答えである。

| # | 決めたこと |
| --- | --- |
| N1 | `releases` は `catalog` の 1 つの表で、アプリに 1 行。`current_rollout_id`・`previous_revision_id` を追加した。段階の抽選の番号は `rollouts.rollout_id`（ADR-0006・0039 の `release_id` を直した） |
| N2 | `submissions` は 1 つの表。コピーの列は作った後に変えず、状態の列は `review-service` だけが書く（列ごとの権限） |
| N3 | 決定の署名は `review_decisions` の列に置く。`review_decision_signatures` は作らない |
| N4 | `orders` は `commerce` の 1 つの表。定期購入、家族、価格と税、法令、持ち主のコピーをすべて持つ |
| N5 | `org_id` は `developer_id` に揃えた |
| N6 | 開発者の異議は `appeals` の 1 つの表。対象は、審査の決定、措置、アカウントの制限、順位の措置の 4 つ。買い手が出すレビューの文の異議だけは `review_removal_appeals` に分けた |
| N7 | `app_ownership_periods` は `catalog` が正本。コピーの表は `app_ownership_copies`。遅れの扱いは 3.4 節 |
| N8 | `audit_events`・`legal_holds`・`outbox` は、3 つのクラスタに同じ形で置く |
| N9 | 停止リストの行を `stoplist_rows` に、署名したマニフェストを `manifests` に分けた。承認から端末までを 1 行ずつたどるためである |
| N10 | 仕訳の冪等キーを `journal_keys` に分けた。月で分けた表では、月をまたぐ一意を守れない |
| N11 | 買い手のアカウントと保管庫は `commerce` に置く。新しい [ADR-0100](../decisions/0100-account-rows-and-vault-schema.md)（`proposed`） |
| N12 | 主キーの名前を `<もの>_id` に揃えた：`rollout_id`、`case_id`、`action_id`、`certificate_id`、`integrity_action_id` |

領域の文書になかった表：`portal_users`、`developer_api_keys`、`developer_org_events`、`products`、`subscription_groups`、`finding_attestations`、`appeal_events`、`manifests`、`stoplist_rows`、`app_impact_stats`、`entitlement_proofs`、`product_copies`、`price_copies`、`app_sale_copies`、`app_ownership_copies`、`money_rule_copies`、`subscription_events`、`refund_case_events`、`app_event_counters`、`accounts`、`account_vault`、`guardian_app_consents`、`ledger_accounts`、`journal_keys`、`ledger_daily_totals`、`review_removal_appeals`、`rating_aggregates`、`audit_heads`、`reconciliation_breaks`。理由は各ファイルの「決めたこと」にある。

## 8. 段階ごとの変化

| 段階 | 変えるもの |
| --- | --- |
| S1 | この文書の構造 |
| S2 | `orders` と `entitlements` を分け直す（量は 10 倍）。古い `entitlement_events` を安い置き場所へ移す。保管庫を別のクラスタに分けるかを見直す |
| S3 | `commerce` をアカウントで、`ledger` を開発者で、複数のクラスタに分ける。国ごとの `storefront` の置き場所 |

## 9. 持ち越し

- `signing-prod` の Aurora と `stop_reach` の Valkey の大きさと費用。保存先は 2026-12-23 に決めた（2 節。DOC-066）。`stop_reach` が 約 3.3 万件/秒の上書きを受けられるかは、`stop-propagation-poc` で測る（**未検証**）。
- サインインの表の保持の値（[sign-in.md](data-model/sign-in.md)）。L9 の結論の後に `legal.retention` へ入れる。
- 想定で置いた保持：`purchase_intents` 90 日、`usage_tickets` 60 日、`recheck_selections` 3 年、`chart_runs` 13 か月、`families` 1 年、`entitlement_proofs` 90 日。法務の結論の後に `legal.retention` へ入れる。

## 10. 領域の文書・ADR との食い違い

| # | 食い違い | この文書での扱い |
| --- | --- | --- |
| G1 | [ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md) は、署名前に必ず `signing_ledger` に書くとするが、署名してよい条件の表に、領収と権利の証明の行がない。最大 約 350 件/秒で、ほかの署名の平均の 約 2,300 倍（平均どうしでは 約 150 倍） | 決定（2026-12-23）：表に入れず、`purpose` の値にも置かない。件数を 1 時間ごとに比べる（ADR-0033）（DOC-064） |
| G2 | [ADR-0052](../decisions/0052-entitlement-lines-and-folding.md) の `(source_type, source_id, cause_id)` の一意は、アカウントで分けた表では、そのままの形で張れない | `account_id` を追加した。`source_id` からアカウントが 1 つに決まるので、意味は変わらない |
| G3 | [ADR-0099](../decisions/0099-data-classes-and-retention.md) は、すべての表に区分を求めるが、9 つの区分に、開発者の業務の設定や outbox に当たるものがない | 解いた（2026-12-23。DOC-065）。`business` を追加し、`outbox` は中身の区分を引き継ぐ |
| G4 | スキーマの名前が `partner-data`（openness の文書と ADR）だった。引用しない SQL の識別子にできない | `partner_data` に揃えた |
