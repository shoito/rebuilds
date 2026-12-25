# Decisions: Netskope

Netskope の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの設計と、領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | コントロールプレーンは共通の基盤、データプレーンは自前の PoP に置く | proposed |
| [0002](0002-data-plane-proxy-in-rust.md) | データプレーンのプロキシを Rust で自作し、汎用の crate を使う | proposed |
| [0003](0003-steering-tunnel-and-pop-selection.md) | 通信を HTTP/3 の上のフローで PoP に運び、GSLB と遅れで PoP を選ぶ | proposed |
| [0004](0004-fail-open-and-fail-closed.md) | 障害時のフェイルオープン・クローズを、部品とトラフィックの種類の決定表で決める | proposed |
| [0005](0005-tls-interception-and-tenant-ca.md) | TLS をテナントごとの CA で復号し、鍵を HSM に閉じる | proposed |
| [0006](0006-policy-model-and-compilation.md) | ポリシーを 1 つのモデルで書き、PoP 向けの形に翻訳して配る | proposed |
| [0007](0007-tenant-isolation-in-shared-proxy.md) | 共有のプロキシで、テナントの鍵・メモリ・ログを分け、ノイジーネイバーを抑える | proposed |
| [0008](0008-dlp-inline-and-async-boundary.md) | DLP は上限内を内側で調べ、上限の外は規則の指定で扱う | proposed |
| [0009](0009-inspection-engines-boundary.md) | マルウェアの検査と ML の分類器を提供者の境界の後ろに置く | proposed |
| [0010](0010-saas-app-and-activity-identification.md) | SaaS のアプリ・インスタンス・操作を、自前のカタログと署名で見分ける | proposed |
| [0011](0011-event-logs-privacy-and-retention.md) | イベントログは記録する項目とマスキングを決め、日本に置いて SIEM へ出す | proposed |
| [0012](0012-identity-federation-and-user-binding.md) | テナントの IdP に任せ、端末証明書で通信を利用者に結ぶ | proposed |
| [0013](0013-agent-boundaries.md) | AI エージェントを本番のポリシー・鍵・ログ・PoP の経路から外す | proposed |
| [0014](0014-client-traffic-capture-per-os.md) | 端末の通信を OS の接続ごとの仕組みで捕まえる | proposed |
| [0015](0015-network-location-and-captive-portal.md) | 事務所の中の判定とキャプティブポータルの扱い | proposed |
| [0016](0016-tunnel-liveness-and-reconnect-timers.md) | フローの生死の監視と切り替えの時間を決める | proposed |
| [0017](0017-device-posture-reporting-and-freshness.md) | 端末の状態を報告と MDM の照合で持ち、古さを決める | proposed |
| [0018](0018-client-update-channels-and-rollout.md) | クライアントの更新を、MDM の導入と署名付きの自己更新の段階で配る | proposed |
| [0019](0019-pop-node-layout-and-ecmp-drain.md) | PoP のサーバーは同じ構成にし、ECMP と経路の取り下げで分散と drain を行う | proposed |
| [0020](0020-gslb-health-and-candidates.md) | gslb の健康の判定と候補の返し方を決める | proposed |
| [0021](0021-egress-ip-pools-and-stickiness.md) | 送信元 IP を PoP ごとの範囲から、利用者ごとに固定して選ぶ | proposed |
| [0022](0022-transit-peering-and-ddos-defense.md) | 回線を 2 つの事業者と IX で持ち、DDoS は入口の制限と外の洗浄で守る | proposed |
| [0023](0023-tunnel-gw-to-proxy-handoff.md) | tunnel-gw から inline-proxy へ接続を同じサーバーの中で渡す | proposed |
| [0024](0024-body-buffering-in-memory-with-hold.md) | 本文の検査のコピーをメモリだけに持ち、最後の部分を待たせる | proposed |
| [0025](0025-upstream-connection-pool-and-destination.md) | 送信先は PoP が名前から引き、接続はテナントごとに使い回す | proposed |
| [0026](0026-block-and-coach-response-delivery.md) | ブロック画面と注意の画面をリクエストの種類で出し分け、許可を PoP に持つ | proposed |
| [0027](0027-strict-http-parsing-and-compat-exceptions.md) | HTTP を厳しく解析し、互換性の問題は復号しない規則で逃がす | proposed |
| [0028](0028-hsm-layout-and-tenant-ca-lifecycle.md) | PoP ごとに HSM を 2 台置き、テナントの CA を状態で管理する | proposed |
| [0029](0029-leaf-certificate-cache-and-premint.md) | リーフ証明書を 2 段でため、前日の上位の名前を事前に作る | proposed |
| [0030](0030-upstream-trust-store-and-revocation.md) | 送信先の信頼リストと失効の情報をバンドルで配り、PoP から問い合わせない | proposed |
| [0031](0031-name-resolution-and-do-not-decrypt-order.md) | 接続の名前の決め方と、復号しない規則を適用する順序 | proposed |
| [0032](0032-two-stage-evaluation-and-body-candidates.md) | ヘッダーの段階と本文の段階を、最初に当たる規則の意味のまま分ける | proposed |
| [0033](0033-policy-bundle-layout-and-rule-bitsets.md) | バンドルを、軸の値ごとの規則のビット集合で組む | proposed |
| [0034](0034-bundle-signing-sequence-and-distribution.md) | テナントのバンドルを管理者の再認証で署名し、連番で巻き戻しを止める | proposed |
| [0035](0035-unknown-values-and-unknown-user-rules.md) | 分からない値を明示的な値にし、不明な利用者を別の一覧で判定する | proposed |
| [0036](0036-policy-version-content-snapshots-referenced-objects.md) | ポリシーのバージョンの内容に、規則が参照するテナントの部品のコピーを入れる | proposed |
| [0037](0037-policy-version-lifecycle-and-staged-rollout.md) | ポリシーのバージョンを 1 本の列で進め、段階的な適用と戻しも新しいバージョンにする | proposed |
| [0038](0038-shadow-evaluation-on-pop.md) | シャドー評価は PoP でヘッダーの段階まで行い、違いを集計で返す | proposed |
| [0039](0039-admin-roles-publish-approval-and-audit-chain.md) | 管理者の役割を操作で分け、監査ログをハッシュチェーンで残す | proposed |
| [0040](0040-url-category-taxonomy-and-bundle.md) | URL の分類を自前の体系で持ち、提供者の分類を変換してバンドルにする | proposed |
| [0041](0041-threat-intel-fast-path-publication.md) | 脅威情報の止める側の差分だけを、サーバーの検査で速く公開する | proposed |
| [0042](0042-malware-scan-flow-and-buffering.md) | ダウンロードのマルウェア検査で、危ない形式はすべてを待たせる | proposed |
| [0043](0043-provider-query-data-minimization.md) | 検査の提供者への問い合わせはハッシュだけにし、出口を 1 つにする | proposed |
| [0044](0044-app-risk-score-formula.md) | アプリのリスクの点数を、出典付きの属性の重みの和で出す | proposed |
| [0045](0045-app-signature-format-and-header-stage.md) | アプリの署名はヘッダーの段階で操作を決め、本文は記録の項目にだけ使う | proposed |
| [0046](0046-instance-classification-and-tenant-restriction-headers.md) | インスタンスをリクエストごとに見分け、見分けられないものは SaaS のヘッダーで補う | proposed |
| [0047](0047-catalog-release-shadow-and-miss-rate.md) | カタログのバンドルを回帰とシャドー評価を経て出し、不一致率で変化を見つける | proposed |
| [0048](0048-dlp-pattern-matching-stages.md) | 型の照合を、正規化・候補・チェックディジット・近くの語・数の段階で決める | proposed |
| [0049](0049-edm-and-fingerprint-index.md) | 完全一致と指紋の索引を、テナント側で鍵付きハッシュにして作る | proposed |
| [0050](0050-text-extraction-worker-and-unscannable.md) | 文字の取り出しを別のプロセスで行い、調べられない本文を規則で扱う | proposed |
| [0051](0051-dlp-false-positive-handling.md) | DLP の誤検知は、期限付きの狭い例外と社員の報告で扱う | proposed |
| [0053](0053-scim-intake-and-identity-delta.md) | SCIM の取り込みと、ID の差分を PoP へ配る形 | proposed |
| [0054](0054-device-certificate-lifecycle.md) | 端末証明書の発行 CA と、更新・失効の形 | proposed |
| [0055](0055-explicit-proxy-authentication.md) | 明示型プロキシで、テナントと利用者を決める形 | proposed |
| [0056](0056-event-envelope-spool-and-count-reconciliation.md) | イベントのエンベロープ、log-spool のマスキングと、件数の照合 | proposed |
| [0057](0057-siem-export-delivery.md) | siem-export の配信の形 | proposed |
| [0058](0058-alert-grouping-and-notification.md) | アラートのまとめ方と、通知の本文に書くもの | proposed |
| [0059](0059-support-access-to-tenant-logs.md) | サポートの権限でテナントのログを見る形 | proposed |
| [0060](0060-tenant-context-capability-type.md) | TenantContext を作れる場所を 1 つにし、テナントの表を型で引かせる | proposed |
| [0061](0061-weighted-fair-limits-per-tenant.md) | テナントのリソースを保証分と借用の上限で分ける | proposed |
| [0062](0062-pop-tenant-data-keys-dual-wrap.md) | PoP のテナントのデータキーを、KMS と PoP の HSM の両方でラップする | proposed |
| [0063](0063-failure-table-rows-and-override-precedence.md) | 障害の決定表の行の形式と、上書きの解決の順を決める | proposed |
| [0064](0064-component-failure-detection-and-load-shedding.md) | 部品の障害を時間予算とサーキットブレーカーで見つけ、過負荷は他へ移す | proposed |
| [0065](0065-inspection-skipped-reasons-and-monitoring.md) | inspection_skipped の理由コードと、監視と、古さの通知を決める | proposed |
| [0066](0066-legal-config-catalog-and-privacy-side-defaults.md) | legal.* のカタログと、未設定の時に倒す側 | proposed |
| [0067](0067-legal-request-and-preservation.md) | 捜査機関等の照会への対応と、ログの保全の形 | proposed |
| [0068](0068-pop-hardware-protection-and-operator-access.md) | PoP の機器の保護と、運用者の入り方 | proposed |
| [0069](0069-proxy-egress-deny-and-abuse-prevention.md) | プロキシの送信先の禁止と、悪用の防止 | proposed |
| [0070](0070-key-inventory-and-rotation.md) | 鍵とシークレットの台帳と、交換の周期 | proposed |
| [0071](0071-pop-telemetry-path-and-schema.md) | PoP の計測をローカルにためて専用線で送り、項目を許可リストで縛る | proposed |
| [0072](0072-canaries-in-watch-account-and-heartbeats.md) | 監視を別のアカウントに置き、正しさの SLI をハートビートで確認する | proposed |
| [0073](0073-pop-sized-for-full-peak-with-n-plus-one.md) | 各 PoP を、全体の最大をサーバー 1 台の故障で使用率 60% 以下で受ける大きさにする | proposed |
| [0074](0074-aws-accounts-network-and-direct-connect.md) | AWS のアカウントを分け、PoP とは専用線と予備の VPN でつなぐ | proposed |
| [0075](0075-osaka-dr-for-control-plane.md) | コントロールプレーンを大阪の待機で再開し、イベントは PoP から再送する | proposed |
| [0076](0076-overseas-pop-placement.md) | 海外の PoP は日本のコントロールプレーンに従え、鍵とログを国で絞る | proposed |
| [0077](0077-pop-release-image-rings-and-auto-rollback.md) | PoP は不変のイメージを段階で入れ替え、比較の判定で自動に戻す | proposed |
| [0078](0078-contract-compat-window-and-shared-bundle-rings.md) | 契約は 2 つのメジャーのウィンドウで互換性を保ち、共通バンドルはテナントの組で段階に適用する | proposed |
<!-- adr-index:end -->
