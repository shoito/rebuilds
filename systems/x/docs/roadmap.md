# Roadmap: X

## 進め方の原則

- **最初に walking skeleton を通す。** E1〜E5 で、`tid`・投稿の書き込み・outbox・Kinesis・Fanout Worker・Valkey のキャッシュ・`visible()`・ホームの読み出しをエンドツーエンドで通し、2 人の利用者でフォローして投稿が届き、ブロックで消えるところまで作ってから、機能を広げる。`visible()` の 1 つの関数（[ADR-0004](decisions/0004-single-tenant-and-visibility.md)）、冪等のコンシューマー（[ADR-0005](decisions/0005-event-log-and-outbox.md)）、キャッシュの作り直し（[ADR-0003](decisions/0003-timeline-fanout-hybrid.md)）は、最初から本物の形で作る。後から追加すると直せないため。
- **PoC を先に済ませる。** 次の PoC は、それぞれの Epic の Story の spec を承認する前に結果を記録する。
  - E5 の前：fan-out の閾値とキャッシュの形（`fanout-poc`。ソート済みセットか詰めた列か、閾値 1 万での書き込み量、瞬間的なピークの平準化）。
  - E6 の前：閲覧数の取り込み（`view-count-poc`。Kinesis の費用、集計の誤差）。
  - E9 の前：日本語の検索（`search-poc`。kuromoji と N-gram、索引の大きさ、p99）。
- **規則は 1 つのコードに。** 見える範囲は `packages/visibility`、文字数は `packages/text`、ID は `packages/tid`、ランキングの段階は `packages/ranking` にだけ書く。
- **契約を先に固定する。** イベントの形式（流れと鍵）、`tid` の形、`visible()` の決定表、公開 API の形は、人間がレビューして確定する。エージェントは勝手に変えない。
- **法務の確認待ちの Story は、spec を承認しない。** 設計と、法務によらない Story は進めてよい（[intent.md](intent.md) の「法務の確認待ち」L1〜L12）。下の表で「法務：L*」と書いた Story が当たる。
- **1 変更 1 PR を目安に、差分を小さくする。** アプリは段階的に配布し、ランキングの変更は A/B で広げる。

## Epic

PM が持つ。変更の一覧はここに書かず、各変更の `spec.md` の frontmatter（`epic`）から集計する（[process.md](../../../docs/process.md) の「粒度」）。各 Epic の品質の重点と合否基準は [quality.md](quality.md) の 5 節にある。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS・Terraform・CI、Aurora と本人だけの表の RLS、`packages/tid`、outbox と Relay と Kinesis、フラグ、可観測性、監査ログ、大阪の最小構成 | 設計中 |
| E2 アカウントとプロフィール | 登録、ログイン、セッション、プロフィール、ハンドル、鍵アカウント、Web とアプリの骨格 | 未着手（登録の年齢は法務：L5） |
| E3 投稿 | 書き込みの経路、文字数、返信・引用・リポスト、返信の制限、削除と後始末、`visible()` の骨格 | 未着手 |
| E4 フォローの関係 | フォロー・申請・承認・ブロック・ミュート、2 つの表、数のキャッシュ、上限 | 未着手 |
| E5 ホームのタイムライン | fan-out、プル、キャッシュの作り直し、プロフィールの一覧、会話の表示 | 未着手（前に fan-out の PoC） |
| E6 エンゲージメントとカウンター | いいね・リポスト・ブックマーク、数のキャッシュと照合、閲覧数 | 未着手（前に閲覧数の PoC） |
| E7 メディア | アップロード、画像・動画の変換、配信、センシティブフラグ、措置での配信停止 | 未着手（著作権の申出は法務：L6） |
| E8 通知 | 通知の行、まとめ、既読、設定、プッシュ、メール | 未着手（プッシュの事業者は法務：L4、要約のメールは法務：L11） |
| E9 検索とトレンド | 日本語の全文検索、利用者の検索、ハッシュタグ、トレンド | 未着手（前に検索の PoC） |
| E10 おすすめ | パイプライン、候補の源、規則のスコア、固い絞り込み、ミキシング、代わりの並び、オフライン評価と A/B | 未着手（履歴の利用は法務：L4） |
| E11 トラスト＆セーフティ | 通報、措置、作業画面、スパムとボット、ハッシュ照合、異議、申出の窓口と期限、開示、法執行の窓口 | 未着手（法務：L1・L2・L7・L9） |
| E12 DM | 会話、メッセージ、既読、申請、Gateway、保存の暗号化 | 未着手（中身の解析は法務：L3） |
| E13 公開 API とレート制限 | OAuth、API、レート制限、使用量の計測 | 未着手 |
| E14 本番の準備と GA の判定 | 負荷試験、DR の訓練、見える範囲の監査、SLO とアラート、外部のペンテスト、データのライフサイクル、GA の判定 | 未着手（法務：L1・L8 ほか） |
| E15 みんなで作る注記（MVP の後） | 評価者の合意で付ける注記 | 未着手（MVP の後） |
| E16 リストとコミュニティ（MVP の後） | タイムラインの別の源 | 未着手（MVP の後） |
| E17 投稿の編集（MVP の後） | バージョン、引用・検索・通知への反映 | 未着手（MVP の後） |
| E18 DM の暗号化（MVP の後） | エンドツーエンドの暗号化、鍵管理 | 未着手（MVP の後。法務：L3） |
| E19 学習済みのモデルのランキング（MVP の後、S2） | 学習の基盤、特徴の保存、モデルのランク、埋め込みの取り出し（S3） | 未着手（MVP の後） |
| E20 長文・購読・音声の配信・広告（MVP の後） | 収益と配信の拡張 | 未着手（MVP の後） |

E1〜E14 が MVP（S1）。領域の文書の「Story の候補」は、この番号で書く。

## Story

各 Story は、着手するときに `changes/YYMMDD-<slug>/` として起票する。ここは計画で、進み具合は各変更の `spec.md` の frontmatter で見る。順序は Epic の中での目安で、依存があるものを先に置いた。統合工程で、各領域の文書の「Story の候補」をこの表に集めた。中身の詳細は、各行の領域の文書にある。

### E1 基盤

| Story | 内容 |
| --- | --- |
| `dev-repo-bootstrap` | X の再構築の開発リポジトリを作り、`changes/`・`specs/`・開発向けの `AGENTS.md`、CODEOWNERS（`packages/visibility`・`packages/tid`・`packages/ranking` はテックリード）を置く（リポジトリ共通の ADR-0005） |
| `aws-accounts-and-network` | アカウント、SCP、VPC、VPC エンドポイント |
| `edge-and-waf` | CloudFront、WAF（Bot Control）、メディアの配信のドメイン |
| `ecs-services-skeleton` | サービスの骨格、Service Connect、タスクのロール |
| `terraform-root-modules` | ルートモジュールとポリシー検査 |
| `aurora-and-owner-rls` | Aurora、本人だけの表の RLS と検査（[ADR-0004](decisions/0004-single-tenant-and-visibility.md)） |
| `tid-generator` | `packages/tid`、生成器の貸し出し、リージョンの範囲、時計の監視（[ADR-0002](decisions/0002-post-ids-and-ordering.md)） |
| `outbox-relay-kinesis` | outbox の表、Relay、Kinesis の流れと鍵、コンシューマーの位置（[ADR-0005](decisions/0005-event-log-and-outbox.md)） |
| `ci-pipeline-baseline` | PR のゲート、テストの緩和の検出、本家の実装の依存関係の検査 |
| `flags-appconfig` | フラグ `release.*`・`ops.*`・`experiment.*` と、決めた値 `policy.*`・`retention.*`・`legal.*`・`ts.*`（[delivery.md](architecture/delivery.md) の 3 節） |
| `otel-baseline` | 計装、中身を出さない規則と走査 |
| `audit-log` | 監査ログ（運用者のアクセス、T&S の読み出しの理由） |
| `osaka-warm-standby` | 大阪の最小構成、Global Database |
| `quota-requests` | 6 節の確認と申請（[capacity.md](architecture/capacity.md)） |
| `kinesis-warm-throughput` | 5.3 節のウォームスループット（[capacity.md](architecture/capacity.md)） |
| `original-impl-guard` | 2.1 節の本家の実装の検査（[delivery.md](architecture/delivery.md)） |
| `event-contracts` | 7.2 節の共通のヘッダーと互換の検査（`outbox-relay-kinesis` と共同）（[delivery.md](architecture/delivery.md)） |
| `valkey-clusters` | 5 節の 4 クラスタ（[infrastructure.md](architecture/infrastructure.md)） |
| `stream-consumer-lib` | 6.4 節の `packages/stream-consumer`（`outbox-relay-kinesis` の後）（[infrastructure.md](architecture/infrastructure.md)） |
| `log-redaction` | 2.1 節の走査（security と共同）（[observability.md](architecture/observability.md)） |
| `kms-key-layout` | 5.2 節の鍵とキーポリシー（[security.md](architecture/security.md)） |
| `pii-field-encryption` | 5.3 節（`packages/crypto`）。E2 の前（[security.md](architecture/security.md)） |

### E2 アカウントとプロフィール

| Story | 内容 |
| --- | --- |
| `auth-signup-login` | 電話番号・メールの OTP、パスキー、Google・Apple。法務：L5（年齢） |
| `sessions-and-devices` | セッション（書いた後の確認を含む）、端末の一覧、ログイン記録（保持は法務：L2） |
| `profile-and-handle` | プロフィール、ハンドルの規則と変更 |
| `protected-account` | 鍵アカウントの切り替え |
| `web-app-shell` | Web（React、PWA）の骨格 |
| `mobile-app-shell` | iOS・Android（React Native）の骨格、配布 |
| `contact-change-hold` | 6.3 節の保留と取り消しのリンク（[accounts-and-auth.md](architecture/accounts-and-auth.md)） |
| `account-states` | 8 節の状態と遷移、`deactivated` の猶予（[accounts-and-auth.md](architecture/accounts-and-auth.md)） |
| `age-band` | 9 節の枠組み。法務：L5（[accounts-and-auth.md](architecture/accounts-and-auth.md)） |
| `user-action-limits` | 5.3 節の利用者の行動のバケットを App API に先に入れる（E3・E4 の書き込みの前）（[api-and-rate-limits.md](architecture/api-and-rate-limits.md)） |
| `mobile-release-train` | 4.2・4.3 節、Maestro の E2E（[delivery.md](architecture/delivery.md)） |
| `ota-update-server` | 5 節。署名鍵（[delivery.md](architecture/delivery.md)） |
| `min-client-version` | 6 節（[delivery.md](architecture/delivery.md)） |
| `rum-ingest` | 3 節（[observability.md](architecture/observability.md)） |

### E3 投稿

| Story | 内容 |
| --- | --- |
| `text-weighted-count` | `packages/text`：重み付きの文字数、URL の 23、サンプル集（クライアントとサーバーで共有） |
| `post-write-path` | 投稿の検証と書き込み、`tid`、outbox |
| `visibility-core` | `packages/visibility` と決定表、`Visible<Post>` の型 |
| `replies-and-threads` | 返信、スレッド、会話の ID |
| `quote-and-repost` | 引用、リポスト |
| `reply-restrictions` | 返信できる人の制限 |
| `post-delete-cleanup` | 削除と後始末（キャッシュ、索引、メディア）。保持は法務：L8 |
| `short-links` | 短縮 URL（`<brand>.<short-tld>`）と、リンクの安全の確認 |
| `link-cards` | リンクのカードの題名と説明、`worker-egress`（[posts-and-ids.md](architecture/posts-and-ids.md) の 4.7 節、[infrastructure.md](architecture/infrastructure.md) の 2.4 節）。`release.link_cards` の裏に置く。法務：L6 |
| `composer` | 6 節：文字数、IME、メディアの添付、ALT（[clients.md](architecture/clients.md)） |
| `offline-post-queue` | 4.3 節（posts-and-ids の冪等の受け口と共同）（[clients.md](architecture/clients.md)） |
| `public-url-ssr-lite` | 9 節（[clients.md](architecture/clients.md)） |
| `reply-quote-count-events` | 返信・引用の数のイベントを投稿の書き込みに追加する（[posts-and-ids.md](architecture/posts-and-ids.md) と共同）（[engagement-and-counters.md](architecture/engagement-and-counters.md)） |
| `post-state-cache` | 6 節の `ps:`・`as:`、`ps_put` の Function（[posts-and-ids.md](architecture/posts-and-ids.md)） |

### E4 フォローの関係

| Story | 内容 |
| --- | --- |
| `follow-tables` | `following`・`followers`、同じトランザクション、outbox（[ADR-0007](decisions/0007-follow-graph-storage.md)） |
| `follow-requests` | 鍵アカウントへの申請と承認 |
| `blocks-and-mutes` | ブロック、ミュート（アカウント、語）、閲覧者の集合のキャッシュ |
| `follow-counters` | フォロー・フォロワー数のキャッシュと照合 |
| `follow-limits` | フォローの上限、大量のフォロー・解除の検出 |
| `follow-lists` | 一覧のページング |
| `viewer-sets-cache` | 6 節のコピー、バージョンの規則、修復の仕事（ADR-0012）（[follow-graph.md](architecture/follow-graph.md)） |

### E5 ホームのタイムライン

| Story | 内容 |
| --- | --- |
| `fanout-poc` | PoC：キャッシュの形、閾値、書き込み量、瞬間的なピーク。E5 の前 |
| `fanout-worker` | 振り分け役、フォロワーのページ、SQS、アクティブな利用者だけへの書き込み |
| `author-recent-cache` | 作者の最近の投稿、プルの作者の一覧 |
| `home-following-read` | キャッシュとプルの合わせ、`visible()`、ページング、新着のウィンドウ |
| `timeline-rebuild` | 作り直し、single flight、Valkey の喪失と昇格後の直近 5 分の読み直し |
| `timeline-cleanup` | 削除・解除・ブロックの後始末、新しいフォローの補充 |
| `profile-timeline` | プロフィールの投稿一覧 |
| `conversation-view` | 会話の表示、返信の並べ方 |
| `fanout-synthetic-monitor` | 合成監視の組（プッシュ・プルの作者、監視用フォロワー） |
| `home-client-cache` | 3.2・4 節：ホームのローカルコピー、新着、オフラインの表示（[clients.md](architecture/clients.md)） |
| `timeline-list-rendering` | 5 節、固定の端末での計測（ADR-0050）（[clients.md](architecture/clients.md)） |
| `freshness-metrics` | 4.1・4.3 節（[observability.md](architecture/observability.md)） |
| `timeline-replica-functions` | 4.1 節の形と Functions（ADR-0014）（[timeline-fanout.md](architecture/timeline-fanout.md)） |
| `fanout-burst-control` | 5.4 節の瞬間的なピーク（[timeline-fanout.md](architecture/timeline-fanout.md)） |
| `fanout-simulator` | 14.2 節の決定的な模擬と PROP-TL-001〜005（[timeline-fanout.md](architecture/timeline-fanout.md)） |

### E6 エンゲージメントとカウンター

| Story | 内容 |
| --- | --- |
| `view-count-poc` | PoC：閲覧の取り込みの費用と誤差。E6 の前 |
| `likes-reposts-bookmarks` | 関係の表と書き込み |
| `counter-aggregator` | 数のキャッシュ、`engagement` の鍵の部分ごとの連番で冪等に足す（[ADR-0023](decisions/0023-counter-aggregation-and-reconciliation.md)） |
| `counter-writeback-reconcile` | 書き戻しと照合ジョブ |
| `view-ingest` | Ingest、閲覧の流れ、集計、減らない表示 |
| `view-event-client` | 7 節（engagement-and-counters の閲覧の規則と共同）（[clients.md](architecture/clients.md)） |
| `count-format` | 6 節の `formatCount` と楽観的表示（[engagement-and-counters.md](architecture/engagement-and-counters.md)） |

### E7 メディア

| Story | 内容 |
| --- | --- |
| `media-upload` | 分割のアップロード、`tid` |
| `image-processing` | 画像の変換、代替のテキスト |
| `link-card-images` | リンクのカードの画像（[media.md](architecture/media.md) の 4.4 節） |
| `video-transcode` | MediaConvert、HLS |
| `media-delivery-and-takedown` | 配信のドメイン、CDN、措置での停止（60 秒） |
| `sensitive-media` | センシティブフラグと設定。法務：L5 |

### E8 通知

| Story | 内容 |
| --- | --- |
| `notification-rows` | イベントから通知の行、まとめ、既読 |
| `push-delivery` | APNs・FCM。法務：L4 |
| `email-delivery` | メールの要約。法務：L11 |
| `notification-settings` | 設定、品質のフィルター |
| `push-client` | 8 節（notifications と共同）。法務：L4（[clients.md](architecture/clients.md)） |
| `notification-read-state` | 7 節の既読、未読数、Gateway への配信（ADR-0031）（[notifications.md](architecture/notifications.md)） |

### E9 検索とトレンド

| Story | 内容 |
| --- | --- |
| `search-poc` | PoC：日本語の索引、大きさ、p99。E9 の前 |
| `search-indexer` | 索引の更新、粗い絞り込みの印 |
| `post-search` | 投稿の検索、返す前の `visible()` |
| `user-search` | 利用者の検索 |
| `trends` | ウィンドウごとの数、急上昇の検出、スパムと措置の除外 |
| `search-normalization` | `normalizeForSearch` とサンプル集（5.1 節）（[search-and-trends.md](architecture/search-and-trends.md)） |
| `search-reindex` | バージョンを変える作り直しの手順（7.5 節）（[search-and-trends.md](architecture/search-and-trends.md)） |
| `trends-manipulation-defense` | 重み、集団と貼り付けの検出、`trend_overrides`、T&S の待ち行列（9.5 節）（[search-and-trends.md](architecture/search-and-trends.md)） |
| `trends-regional` | 地方の地域。法務：L4（IP アドレスからの推定）（[search-and-trends.md](architecture/search-and-trends.md)） |

### E10 おすすめ

| Story | 内容 |
| --- | --- |
| `ranking-pipeline` | `packages/ranking` の段階のインターフェース、時間予算、代わりの並び |
| `candidate-sources-s1` | フォロー中、フォロー中の人の行動、話題、2 ホップ先 |
| `heuristic-scorer` | 手で決めた式、AppConfig の重み |
| `ranking-guardrails` | 固い絞り込みとガードレールの指標 |
| `ranking-offline-eval` | データレイクでの再生の評価と CI |
| `ranking-ab` | A/B の割り当てと集計 |
| `ranking-reasons` | 理由の記録と表示。法務：L4 |
| `ranking-features-s1` | 特徴の定義、キャッシュ、平滑化、関係の強さ（7 節）（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |
| `ranking-mixer-and-paging` | ミキシング、`rk:` の並び、続きのページ（4.2・10 節）（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |
| `ranking-user-controls` | 「興味がない」などの操作、個人化しない設定。法務：L4（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |

### E11 トラスト＆セーフティ

| Story | 内容 |
| --- | --- |
| `moderation-actions` | 措置の記録と適用方法、取り消し、利用者への通知 |
| `reports-intake` | 通報の受け付けと優先度 |
| `moderation-console` | 作業画面と待ち行列、読み出しの理由の記録 |
| `spam-rules` | 行動の規則、登録時の確認、分類の結果の取り込み |
| `media-hash-matching` | 有害なメディアのハッシュ照合 |
| `appeals` | 異議の申立て |
| `legal-takedown-intake` | 削除の申出の窓口と期限の管理。法務：L1 |
| `disclosure-requests` | 発信者情報の開示請求への対応、保全。法務：L2 |
| `law-enforcement-portal` | 法執行の窓口。法務：L7 |
| `transparency-report` | 運用の状況の公表と報告の集計。法務：L1 |
| `ts-reader-access` | 6.3 節の理由の必須と範囲（`moderation-console` と共同）（[security.md](architecture/security.md)） |
| `legal-holds` | 7.3 節。法務：L2・L7（[security.md](architecture/security.md)） |
| `automated-enforcement` | 規則の措置、`interim_reduce`、規則のバージョン（6.4 節）（[trust-and-safety.md](architecture/trust-and-safety.md)） |
| `account-risk-score` | リスクスコア、スコアによる扱い、測り方（8.3・8.4 節）（[trust-and-safety.md](architecture/trust-and-safety.md)） |

### E12 DM

| Story | 内容 |
| --- | --- |
| `dm-conversations` | 会話、参加者、RLS |
| `dm-messages` | メッセージ、`tid`、既読 |
| `dm-requests-and-blocks` | 申請、ブロックとの関係 |
| `realtime-gateway` | WebSocket、配信 |
| `dm-media` | DM のメディア。照合は法務：L3 |
| `dm-reports` | 通報と証拠のコピー（10 節）。法務：L3（[direct-messages.md](architecture/direct-messages.md)） |
| `dm-abuse-signals` | 中身を使わない迷惑の抑止（9 節）。法務：L3（[direct-messages.md](architecture/direct-messages.md)） |

### E13 公開 API とレート制限

| Story | 内容 |
| --- | --- |
| `oauth-apps` | OAuth 2.0（PKCE）、アプリ、トークンの形式（`<brand>_`） |
| `public-api-v1` | 投稿・利用者・タイムライン・検索・DM の API |
| `rate-limits` | 利用者・アプリ・IP のバケット、ヘッダー |
| `usage-metering` | 使用量の計測 |
| `oauth-consent-screen` | 10 節（api-and-rate-limits の `oauth-apps` と共同）（[accounts-and-auth.md](architecture/accounts-and-auth.md)） |
| `openapi-and-sdk` | 3.1 節の OpenAPI の生成と TypeScript の SDK（[api-and-rate-limits.md](architecture/api-and-rate-limits.md)） |

### E14 本番の準備と GA の判定

| Story | 内容 |
| --- | --- |
| `load-tests` | 投稿・読み出し・fan-out・閲覧・瞬間的なピーク |
| `fault-injection` | Valkey・Kinesis・Aurora・Fanout Worker |
| `dr-drill` | DR の訓練（[quality.md](quality.md) の 2.4 節） |
| `region-switch-replay` | 切り替えで失った削除・ブロック・鍵を、端末から再送する（[clients.md](architecture/clients.md) の 4.5 節） |
| `visibility-audit` | 見える範囲の抜き取りの監査 |
| `slo-dashboards-alerts` | SLI、ダッシュボード、アラート、runbook の URL の検査 |
| `runbooks-e14` | [runbooks/README.md](runbooks/README.md) の 4 節の手順がそろっていることの確認 |
| `data-lifecycle` | 保持期間のジョブ、アカウントの削除。法務：L8 |
| `external-pentest` | 外部のペンテスト |
| `ga-readiness-review` | GA の判定（[quality.md](quality.md) の 5 節の E14 の行） |
| `account-deletion-pipeline` | 8.2 節から security の 7.2 節へ（security の `data-lifecycle` と共同）。法務：L8（[accounts-and-auth.md](architecture/accounts-and-auth.md)） |
| `load-shedding-controls` | 7 節の削る順の仕組みと自動の規則（[capacity.md](architecture/capacity.md)） |
| `accessibility-audit` | 10 節の手動確認（[clients.md](architecture/clients.md)） |
| `compat-nightly` | 2.2 節の 12 週前のバージョンとの互換（[delivery.md](architecture/delivery.md)） |
| `dr-failover-workflow` | 7.3・7.6 節のワークフロー（Valkey を空にする、コンシューマーの読み始め、`fanout:pull_any` と `ar:` の先の作成、outbox の再送、検索の復元）（[infrastructure.md](architecture/infrastructure.md)） |
| `cost-baseline` | 13 節の確定（[infrastructure.md](architecture/infrastructure.md)） |
| `account-takeover-response` | 8 節（accounts-and-auth の `contact-change-hold` の後）（[security.md](architecture/security.md)） |
| `data-export` | 本人のデータの書き出しのカタログ・ジョブ・渡し方（[security.md](architecture/security.md) の 7.5 節、[ADR-0064](decisions/0064-personal-data-export-scope-and-format.md)）。MVP（E14）に入れる（2026-10-25 の PM の判断）。法務：L12 |

### E15〜E20（MVP の後）

Story は、着手するときに `intent.md` から起票する。

領域の文書が挙げた候補：

| Epic | Story | 内容 |
| --- | --- | --- |
| E18 | `dm-e2ee` | エンドツーエンドの暗号化（11 節）。法務：L3（[direct-messages.md](architecture/direct-messages.md)） |
| E19 | `embedding-retrieval` | 2 つの塔と近傍の探索（S3）（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |
| E19 | `ranking-gbdt-heavy` | 行動ごとの勾配ブースティングと ONNX の推論（8.3 節）（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |
| E19 | `ranking-training-platform` | SageMaker、Step Functions、モデルの登録、特徴の一致の試験、PSI（13 節）（[ranking-and-recommendation.md](architecture/ranking-and-recommendation.md)） |

## エージェントに任せないこと

- **契約（イベントの形式、`tid` の形、`visible()` の決定表、公開 API の形）の確定**：配った後や、ログに書いた後に変えるコストが最も高い。
- **fan-out の閾値、ランキングのガードレールの閾値の変更**：値は Dev と QA が決める。
- **ランキングの変更を 100% に広げる判断**：PM が A/B の結果で決める。
- **T&S の個別の措置の判断と、法令の申出への回答**：人が判断する。エージェントは整理と草案まで。
- **DR の切り替えの判断**：IC と Ops の責任者。
- **法務の判断**（L1〜L12）。

## 延期リスト

MVP の後に検討する。E15〜E20 に入れなかったもの。

- 分散型の SNS のプロトコルとの連合（[intent.md](intent.md) の Non-goals）。
- 予約の投稿（下書きは MVP に含める）。
- Web のプッシュ（[clients.md](architecture/clients.md) の 15 節）。
- DM の送信の取り消し（[direct-messages.md](architecture/direct-messages.md) の 17 節）。
- 海外の利用者向けの拡大（多言語、海外のリージョン）。S3 で検討する。
- S2 の構成（Aurora の機能ごとの分割と鍵での分割）と S3 の構成（キャッシュの記憶の階層、東京と大阪の両方での読み出し）。infrastructure の領域で計画する。
