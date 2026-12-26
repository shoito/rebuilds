# Roadmap: Netskope

## 進め方の原則

- **最初に walking skeleton を通す。** E1・E2・E3・E4・E5・E6・E11・E12 の最小の部分で、テナントの作成 → IdP の連携（合成の IdP）→ 端末の登録と証明書 → クライアントのフロー（ローカルの PoP）→ TLS の復号（試験の CA）→ 1 つの規則（ある URL の分類を止める）の判定 → ブロック画面 → イベントの記録 → SIEM への書き出し（試験の受け口）、をエンドツーエンドで通す。障害時の決定表（E14）の `failure-mode` の crate は、walking skeleton の時点で入れ、以後の部品は最初から表に障害を報告する。
- **PoC を先に済ませる。** 次の PoC は、それぞれの Epic の Story の spec を承認する前に結果を記録する。
  - E2 の前：コロケーション・回線・機器・HSM の見積もり（`pop-cost-poc`）。
  - E4 の前：プロキシの 1 台あたりの性能（`proxy-throughput-poc`）。
  - E5 の前：HSM の機種とリーフ証明書の作成の性能（`tls-mint-poc`）。
  - E8 の前：URL の分類と検査エンジンの比較（`url-category-poc`）。
  - E3 の中：最初の顧客の通信の種類（`traffic-profile-poc`）。
- **規則は 1 つのコードに。** 障害時のフェイルオープン・クローズは `crates/failure-mode`、ポリシーの判定は `crates/policy-eval`、アプリの識別は `crates/app-id`、DLP の照合は `crates/dlp-match`、マスキングは `crates/log-redact`、テナントの決定は `crates/tenant-context` にだけ書く。
- **契約を先に固定する。** ポリシーバンドルの形式、カタログのバンドルの形式、イベントの形式、障害時の決定表、復号しない規則の決定表、検査のアダプターの契約、クライアントと PoP のフローの形を、それぞれの Epic の最初の Story で固め、QA の承認を受けてから実装を広げる。
- **法務の確認待ちの Story は、spec を承認しない。** 設計と、法務によらない Story は進めてよい（[intent.md](intent.md) の「法務の確認待ち」L1〜L9）。下の表で「法務：L*」と書いた Story が当たる。
- **監視を早く置く。** 監視用端末と監視用テナントを E3 と E13 で作り、ローカルの PoP と検証の PoP で、以後ずっと流し続ける。

## Epic

PM が持つ。変更の一覧はここに書かず、各変更の `spec.md` の frontmatter（`epic`）から集計する（[process.md](../../../docs/process.md) の「粒度」）。各 Epic の品質の重点と合否基準は [quality.md](quality.md) の 5 節にある。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS・Terraform・CI（TypeScript と Rust、参照実装とモデルの枠）、Aurora と RLS、outbox、フラグ（`release.*`・`ops.*`・`legal.*`）、監査ログ、管理画面の骨格、バンドル署名の境界のアカウント | 未着手 |
| E2 PoP とネットワーク | コロケーション、機器、AS と IP のブロック、回線と peering、専用線、`gslb`、送信元 IP、HSM の設置 | 未着手（前に `pop-cost-poc`。法務：L1） |
| E3 経路制御とクライアント | Windows と macOS のクライアント、フローと戻り、PoP の選択と切り替え、例外リスト、PAC と明示型プロキシ、端末の状態 | 未着手（海外の事務所は、法務：L4・L6 の結論の後に開く。P6） |
| E4 インラインのプロキシ | 接続、HTTP の両側、本文のストリーミング、ブロック画面と注意の画面、互換性テスト | 未着手（前に `proxy-throughput-poc`） |
| E5 TLS の復号 | テナントの CA、HSM、リーフ証明書、送信先の検証、復号しない規則 | 未着手（前に `tls-mint-poc`。復号の既定は法務：L2） |
| E6 ポリシーエンジン | 規則のモデル、バンドルの翻訳と署名と配布、`policy-eval`・`policy-ref` | 未着手 |
| E7 管理画面とポリシーのライフサイクル | 下書きと公開、テスト用判定、シャドー評価、段階的な適用、役割、社員への通知画面 | 未着手（通知画面は法務：L5） |
| E8 URL の分類と脅威の防御 | 分類と脅威情報のバンドル、マルウェアの検査、`scan-broker` | 未着手（前に `url-category-poc`。提供者へ送るものは法務：L4） |
| E9 SaaS のアプリの識別とインラインの CASB | カタログ、署名、インスタンスの登録、操作の制御 | 未着手（カタログの改善への通信の利用は法務：L3） |
| E10 DLP | プロファイル、照合、完全一致と指紋、上限の扱い、事後検査 | 未着手（マイナンバーは法務：L9。P2） |
| E11 ID と取り込み | SAML・OIDC、SCIM、端末証明書、明示型プロキシの認証 | 未着手（P7） |
| E12 イベントログ、アラート、SIEM | マスキング、取り込み、検索、保持、書き出し、サポートの権限 | 未着手（法務：L3・L5・L8。P3・P5） |
| E13 テナント分離 | `TenantContext`、リソースの上限と公平な待ち、監視用テナント | 未着手 |
| E14 障害時の振る舞いと DR | 決定表、型と上書き、障害注入、大阪の DR | 未着手（P1） |
| E15 日本の法令の対応 | 法務の結論の反映、`legal.*` の一覧、規程の雛形、照会の手順 | 未着手（法務：L1〜L6・L8・L9） |
| E16 本番の準備と GA の判定 | 朝のピークの負荷試験、DR の訓練、外部のペンテスト、HSM の監査、GA の判定 | 未着手（GA の判定は法務：L1・L2・L3） |
| E17 海外の PoP（MVP の後） | シンガポール、米国の西海岸。ログの置き場所 | 未着手（MVP の後。法務：L4・L6） |
| E18 ZTNA（MVP の後） | 社内のアプリへの接続、コネクタ | 未着手（MVP の後） |
| E19 API の CASB（MVP の後） | SaaS の API で保管済みのファイルを調べる | 未着手（MVP の後。法務：L3） |
| E20 QUIC の復号とブラウザの隔離（MVP の後） | HTTP/3 の復号、RBI | 未着手（MVP の後） |
| E21 クラウドのファイアウォールと SD-WAN（MVP の後） | TCP・UDP の全ポート、拠点の接続 | 未着手（MVP の後） |
| E22 UEBA（MVP の後） | 振る舞いの分析、内部者のリスクの点数 | 未着手（MVP の後。法務：L5） |

E1〜E16 が MVP（S1）。領域の文書の「Story の候補」は、この番号で書く。

### Epic の依存

E1 はすべての Epic の前にある（図では省く）。矢印は「この Epic が終わる（主な Story が出る）と、次の Epic の主な Story を始められる」を示す。

```mermaid
flowchart LR
    E2["E2 PoP とネットワーク"]
    E3["E3 経路制御とクライアント"]
    E4["E4 インラインのプロキシ"]
    E5["E5 TLS の復号"]
    E6["E6 ポリシーエンジン"]
    E7["E7 管理画面"]
    E8["E8 URL と脅威"]
    E9["E9 アプリの識別と CASB"]
    E10["E10 DLP"]
    E11["E11 ID と取り込み"]
    E12["E12 ログと SIEM"]
    E13["E13 テナント分離"]
    E14["E14 障害時と DR"]
    E15["E15 日本の法令"]
    E16["E16 本番の準備と GA"]

    E2 --> E3
    E2 --> E4
    E11 --> E3
    E4 --> E5
    E13 --> E4
    E6 --> E7
    E4 --> E6
    E5 --> E9
    E6 --> E9
    E5 --> E8
    E6 --> E8
    E9 --> E10
    E4 --> E12
    E8 --> E14
    E10 --> E14
    E12 --> E15
    E7 --> E15
    E3 --> E16
    E14 --> E16
    E15 --> E16
```

- E13 のテナントの型（`TenantContext`）は、E4 のプロキシの最初の Story より前に固める。後から追加すると、すべての関数の引数を直すことになる。
- E14 の `failure-mode` の crate は walking skeleton で最小構成を入れ、表の全行は E8・E10 の部品がそろってから埋める。

## Story

各 Story は、着手するときに `changes/YYMMDD-<slug>/` として起票する。ここは計画で、進み具合は各変更の `spec.md` の frontmatter で見る。順序は Epic の中での目安で、依存があるものを先に置いた。工程 2 の領域の文書の Story の候補は、統合（2026-12-21）でこの表に入れた。

### E1 基盤

| Story | 内容 |
| --- | --- |
| `dev-repo-bootstrap` | 開発リポジトリ、`changes/`・`specs/`・開発向けの `AGENTS.md`、CODEOWNERS（`crates/failure-mode`・`crates/policy-eval`・`crates/tenant-context`・`crates/log-redact` はテックリードと QA） |
| `aws-accounts-and-network` | アカウント（`prod`、検証、`signing-prod`、`watch`、`identity`、`pop-mgmt`、`log-archive`）、SCP（日本国外への書き込みの禁止）、コントロールプレーンのネットワーク（ADR-0074） |
| `aurora-and-rls` | Aurora、FORCE RLS、`SET LOCAL app.tenant_id` |
| `ci-pipeline-baseline` | TypeScript と Rust、参照実装とモデルの枠、依存の禁止リスト、`unsafe` の禁止、テストの緩和の検出、CI の段（delivery.md の 4.2 節） |
| `artifact-signing` | 成果物の署名（コードの署名鍵を署名の境界に）、SBOM（ADR-0077） |
| `contract-compat` | 契約のメジャー、N と N−1 の受け手、作り手の検査、DT-DEL-002（ADR-0078） |
| `control-plane-deploy` | Fargate の重みの段階、自動ロールバック、広げる段階と縮める段階のマイグレーション |
| `flags-and-legal-config` | AppConfig のフラグ、`legal.*` のカタログの形式と本番の無効の既定、`pop-agent` のローカルのコピー（ADR-0066） |
| `bundle-signing-boundary` | `signing-prod` の保存先：PrivateLink の経路、バンドルの種類ごとの KMS の署名鍵と大阪の複製、署名の記録の `log-archive` への送信（ADR-0074。確認の中身は E6 の `bundle-signer-tenant-policy`） |
| `key-inventory` | 鍵の台帳の CI の検査（IAM、台帳にない鍵。ADR-0070） |
| `telemetry-schema` | 計測の許可リスト、`crates/telemetry`・`packages/telemetry`、型検査と lint（ADR-0071） |
| `watch-account-and-heartbeats` | `watch` のアカウント、ハートビートの受け口、デッドマンスイッチ、直接の呼び出し（ADR-0072） |
| `admin-console-skeleton` | 管理画面の骨格、監査ログ |

### E2 PoP とネットワーク

| Story | 内容 |
| --- | --- |
| `pop-cost-poc` | コロケーション・回線・機器・スクラビングサービス・HSM の見積もり（ADR-0001。capacity.md の 8 節の単価）。結果で、利用者 1 人あたりの原価を計算し直す（P31） |
| `asn-and-ip-block` | AS 番号、IPv4 の /22、IPv6、ROA、経路の広告の方針 |
| `pop-hardware-baseline` | `pop-node` の構成、経路の機器の ECMP（resilient hashing）とポートの範囲での振り分けの確認（ADR-0019、ADR-0021） |
| `pop-image-build` | PoP のイメージの再現できる作り方、A/B の区画（ADR-0077） |
| `pop-node-drain` | サーバーの状態（DT-POP-002）、`GOAWAY`、広告の取り下げ |
| `pop-transit-and-peering` | 回線 2 つ、IX、主な SaaS との peering |
| `ddos-defense` | ACL、接続のレート制限、スクラビングサービスの契約と迂回の訓練（ADR-0022） |
| `direct-connect` | 各 PoP の専用線 2 本、Direct Connect Gateway、東京と大阪の Transit Gateway（ADR-0074） |
| `backup-vpn` | 各 PoP の予備の VPN、BGP の経路の重み、間引きの設定（ADR-0074） |
| `gslb-service` | DT-POP-001、外からの確認、自己申告、drain の通知（ADR-0020） |
| `egress-ip-pools` | 共用と専用、ハッシュ、ポートの範囲、一意制約、公開の一覧（ADR-0021。P10） |
| `pop-mgmt-access` | 踏み台、SSH の CA、JIT、操作の記録（ADR-0068） |
| `pop-secure-boot-and-disk` | 起動の検証、TPM とネットワーク越しの解錠、隔離の手順（ADR-0068） |
| `pop-telemetry-pipeline` | `pop-otel`、ローカルの保管とローカルの Prometheus、専用線の上の送信（ADR-0071） |

### E3 経路制御とクライアント

| Story | 内容 |
| --- | --- |
| `client-core-crate` | 共通の Rust の部分、フロー、ステートマシン（DT-STEER-004）、生死の監視（ADR-0003、ADR-0016） |
| `client-windows` | WFP の振り向け、カーネルの部品の署名（ADR-0014） |
| `client-macos` | `NETransparentProxyProvider`、MDM の構成の雛形（ADR-0014） |
| `pop-selection-and-failover` | 候補、遅れの測定、切り替えの時間、前回の一覧（ADR-0003、ADR-0016） |
| `client-exceptions` | DT-STEER-001、名前の対応、UDP/443 の遮断、RFC 1918 |
| `network-location-and-captive-portal` | DT-STEER-002、場所の目印、キャプティブポータルのウィンドウ（ADR-0015。P9） |
| `device-posture` | DT-STEER-003、MDM のアダプター（ADR-0017） |
| `client-skip-records` | クライアントのローカルの `inspection_skipped` の記録と送信（ADR-0065。法務：L5） |
| `client-update-channel` | 系列、段階、署名、自動で止める条件（ADR-0018。海外の事務所への配布は法務：L6） |
| `revoked-client-state` | クライアントの `revoked` の状態と `device_revoked` の応答の検証（ADR-0054、DT-FAIL-001 の F18） |
| `pac-and-explicit-proxy` | テナントごとの PAC の生成と明示型プロキシの入口（steering-and-client.md の 4.8 節、ADR-0055） |
| `client-sim-and-canary-devices` | `client-sim`、監視用端末の置き場所とテストの組（ADR-0072） |
| `traffic-profile-poc` | 最初の顧客の通信の種類（規模の段階の数値を直す） |

### E4 インラインのプロキシ

| Story | 内容 |
| --- | --- |
| `proxy-throughput-poc` | 1 台あたりの Gbps、新しい TLS の接続/秒、p99。`tunnel-gw` と同じサーバーに置いたときの CPU の分け方（ADR-0002、ADR-0023）。結果で、利用者 1 人あたりの原価を計算し直す（P31） |
| `proxy-handoff` | PROXY protocol v2 のヘッダーと `HandoffContext`、相手のプロセスの確認、PROP-PRX-001（ADR-0023） |
| `proxy-http-core` | HTTP/1.1・HTTP/2 の両側、トランザクションの組み立て、DT-PRX-001 |
| `proxy-body-streaming` | 本文のコピーと最後の部分の待たせ方、PROP-PRX-002（ADR-0024） |
| `upstream-pool-and-resolver` | 名前解決、送信先の池、内側への接続の拒否、PROP-PRX-003（ADR-0025） |
| `egress-deny-list` | 送信先の禁止の範囲、ポート、解決の部品、DT-SEC-001（ADR-0069、DT-FAIL-001 の F21） |
| `block-and-coach-pages` | ブロック画面と注意の画面、出し分け、`coach` の許可、DT-PRX-002、アクセシビリティ（ADR-0026） |
| `proxy-negative-and-fuzz` | 厳しい解析、リクエストスマグリングの型、HTTP/2 の攻撃の型、DT-PRX-003、PROP-PRX-004、ファジング（ADR-0027） |
| `browser-compat-suite` | 実際のブラウザでの互換性テスト、互換性の一覧への追加の手順（ADR-0027） |
| `sli-instrumentation` | 追加遅延、ハンドシェイク、本文の検査、判定の遅れのヒストグラム（E6・E10 の指標を含む。ADR-0071） |

### E5 TLS の復号

| Story | 内容 |
| --- | --- |
| `tls-mint-poc` | HSM の機種、1 台の署名の性能（合格の線は ECDSA P-256 で続けて 833 件/秒以上）とそのときの遅れ、区画と鍵の数の上限（ADR-0005、ADR-0028、ADR-0073） |
| `hsm-pair-and-replication` | PoP ごとの 2 台、4 台へのコピー、HSM の操作の役割、毎日の記録の照合（ADR-0028） |
| `tenant-ca-provisioning` | ルートと CSR のフロー、DT-TLS-004、CA の制約の確認、主体の名前（ADR-0005、ADR-0028） |
| `leaf-cert-cache` | リーフ証明書の中身、2 段のキャッシュ、事前の作成、PROP-TLS-001・002（ADR-0029） |
| `upstream-cert-validation` | DT-TLS-003、`trust bundle`、失効の集合、テナントの私的な CA、PROP-TLS-003（ADR-0030） |
| `do-not-decrypt-rules` | DT-TLS-001・002、相互 TLS の記録、ECH の外側の名前、PROP-TLS-004（ADR-0031。法務：L2） |
| `quic-block` | UDP/443 の遮断と TCP への戻り（クライアント側は E3 の `client-exceptions`） |
| `tenant-ca-rotation-drill` | 世代の交換と停止の訓練（[runbooks/tenant-ca-compromise.md](runbooks/tenant-ca-compromise.md)。ADR-0028） |

### E6 ポリシーエンジン

| Story | 内容 |
| --- | --- |
| `policy-model-contract` | 規則のモデル、軸と不明の値、調べきれない本文の扱いの 3 つの項目、バンドルの形式の Protocol Buffers（ADR-0006、ADR-0033、ADR-0035） |
| `policy-eval-and-ref` | `policy-eval` の 2 つの段階、`policy-ref`、PROP-POL-001・002・005（ADR-0032） |
| `policy-compiler` | 翻訳、ビット集合と圧縮の選び、翻訳の検査、隠れた規則の通知 |
| `bundle-distribution` | `bundle-distributor`、通知と問い合わせ、`pop-agent` の確認と入れ替え、適用の報告（ADR-0034） |
| `bundle-signer-tenant-policy` | 再認証の応答の確認、再翻訳、`bundle_seq`（ADR-0034。E1 の `bundle-signing-boundary` の上） |
| `publish-reauth-poc` | Entra ID・Okta・SAML の IdP で、再認証の応答にバージョンのコンテンツハッシュを結べるか（ADR-0034） |
| `unknown-user-rules` | 不明な利用者の一覧、`disabled` の停止、DT-POL-002（ADR-0035。`disabled` の停止は P14。QA の確認も必要） |
| `policy-compile-poc` | S2 の大きなテナント（規則 1 万、グループ 5 万、名前 5 万）での翻訳の時間とバンドルの大きさ |

### E7 管理画面とポリシーのライフサイクル

| Story | 内容 |
| --- | --- |
| `policy-editor` | 規則一覧の編集、6 つの軸、不明の値、不明な利用者の一覧 |
| `draft-publish-rollback` | バージョンの状態（DT-ADM-001）、楽観ロック、公開の確認画面、ロールバック（ADR-0037） |
| `test-evaluation` | 署名しないバンドルと WebAssembly の `policy-eval`、軸ごとの説明 |
| `shadow-evaluation` | PoP のシャドー評価、集計とサンプル、`shadow-aggregator`、画面（ADR-0038） |
| `staged-rollout` | グループへの段階的な公開、グループの利用者の集計（P13） |
| `admin-roles` | 役割、公開の 2 人の承認、DT-ADM-002、役割のコピーを署名の境界へ（ADR-0039。P11） |
| `admin-audit-chain` | 監査ログのハッシュチェーンと監視用アカウントへのコピー（ADR-0039） |
| `settings-versioning` | 設定の部分をバージョンに入れる、検査を省略する範囲を広げる変更の判定 |
| `employee-notice` | 記録する項目一覧の自動作成、通知のページ、クライアントの通知の枠（法務：L5） |

### E8 URL の分類と脅威の防御

`category-and-threat-bundles` と `malware-scanning` は、統合で下の Story に分けた。

| Story | 内容 |
| --- | --- |
| `url-category-poc` | 提供者の分類の質と検査エンジンの比較（ADR-0009） |
| `category-taxonomy-and-mapping` | 自前の分類の体系、提供者の分類からの対応表（ADR-0040） |
| `category-bundle-fst` | FST のバンドル、差分、共有の写像、PROP-URL-001（ADR-0040） |
| `tenant-category-overrides` | 独自の分類、URL の一覧、脅威の例外、DT-URL-001・002 |
| `threat-fastpath-publication` | 高速経路、ガードレール、専用の鍵、`ops.threat_fastpath_enabled`（ADR-0041。P16） |
| `scan-broker` | 検査の契約、アダプター、別のプロセス、`scan-sim`（ADR-0009） |
| `scan-true-type-and-buffering` | 実際の形式、`high_risk` のすべての待たせ、`malware.on_oversize`（ADR-0042） |
| `scan-verdict-merge-and-cache` | DT-SCAN-001、テナントごとのキャッシュ、片方のエンジンの失敗（DT-FAIL-001 の F19） |
| `provider-query-minimization` | 出口、問い合わせの項目、受け口の場所の `legal.*`（ADR-0043。法務：L4） |

### E9 SaaS のアプリの識別とインラインの CASB

`app-catalog`・`app-signatures-and-app-id`・`instance-registration`・`catalog-publish-and-monitor` は、統合で下の Story に分けた。

| Story | 内容 |
| --- | --- |
| `app-risk-score` | カタログ、属性、出典と確認日、点数の式と段階、再確認の一覧（ADR-0044。P17） |
| `signature-format-and-compiler` | 署名の形式、`body_json` の拒否、カタログのバンドルの翻訳（ADR-0045） |
| `app-id-crate` | 評価の順、上限、PROP-APP-001・003 |
| `instance-classification` | DT-APP-002、会社のインスタンスの登録 |
| `tenant-restriction-headers` | ヘッダーの定義、挿入と上書き、復号しない名前の通知（ADR-0046） |
| `top50-activity-signatures` | 上位 50 アプリの操作の署名 |
| `catalog-release-pipeline` | バージョンの遷移、シャドー評価、2 人の承認、SEV での公開（ADR-0047） |
| `shared-bundle-rings` | 共通バンドルの `t_canary`・`t_all`、ロールバックのバンドル、PROP-DEL-002（ADR-0078） |
| `catalog-miss-rate-monitor` | 不一致率、合成のアカウント（法務：L3） |

### E10 DLP

`dlp-profiles-and-patterns`・`content-extraction`・`edm-and-fingerprints`・`oversize-and-async-scan`・`dlp-incident-records` は、統合で下の Story に分けた。

| Story | 内容 |
| --- | --- |
| `dlp-normalize-and-patterns` | 正規化、型の照合の段階、しきい値、`dlp-ref`（ADR-0048。マイナンバーは法務：L9） |
| `dlp-dictionaries` | 辞書と Aho-Corasick |
| `extract-worker` | 別のプロセス、形式、流しの zip、上限、ファジング（ADR-0050） |
| `unscannable-handling` | `dlp.on_oversize`・`dlp.on_unscannable`、DT-DLP-002（ADR-0008、ADR-0050。P18） |
| `dlp-indexer-tool` | テナント側のツール、鍵の受け渡し、配布（ADR-0049） |
| `edm-and-fingerprint-match` | 索引のバンドル、照合、`dlp-index-poc`（ADR-0049。法務：L9） |
| `async-scan-worker` | コピー、Worker、ML の提供者のアダプター（法務：L4） |
| `dlp-incident-and-redaction` | インシデントの記録、マスクした文脈、`legal.dlp_match_snippet_allowed`（P2、法務：L9） |
| `dlp-false-positive` | 例外、社員の報告、進んだ率の表示（ADR-0051） |
| `my-number-legal-gate` | `legal.dlp_mynumber_profile_enabled` とバンドルの翻訳でプロファイルを外す（regulatory-compliance-japan.md の 4.3 節。法務：L9） |

### E11 ID と取り込み

| Story | 内容 |
| --- | --- |
| `idp-federation` | 管理者のログインと端末の登録のログイン（Auth0 の企業の接続を引き継ぐ） |
| `scim-endpoint` | SCIM の受け口、`user_ref`、トークンの管理（ADR-0012、ADR-0053。P20） |
| `scim-full-resync-check` | Entra ID と Okta で、全員の同期をやり直したときに何が届くかの試験。届かないものがあれば、IdP の名簿と比べる画面を作る（ADR-0075） |
| `identity-delta-distribution` | ID の差分、境界での自動署名、`pop-agent` の適用方法、全体のコピー（ADR-0053） |
| `mass-deprovision-hold` | 多数の無効化の保留と管理者の確認（DT-ID-001） |
| `device-enrollment-certs` | 発行の中間 CA、登録、更新、失効、`tunnel-gw` の信頼リスト（ADR-0054） |
| `explicit-proxy-auth` | PAC の `HTTPS` の型の確認、転送と Cookie、IP の結び付け、利用者が決まらない通信の停止（DT-ID-003）（ADR-0055。P7） |
| `admin-break-glass` | テナントの break-glass |

### E12 イベントログ、アラート、SIEM

| Story | 内容 |
| --- | --- |
| `event-schema-and-redaction` | エンベロープ、`log-redact`、DT-LOG-001、漏れの経路の表（ADR-0011、ADR-0056。P3） |
| `log-spool` | PoP での伏せとローカルの保管、あふれの段階、欠落の記録、件数の記録（ADR-0056） |
| `log-reconciliation` | 照合の Worker と結果の画面（NFR-010） |
| `log-ingest-and-search` | MSK、`log-processor`、保管、索引、`log-query`（Datadog の形） |
| `retention-tiers` | DT-LOG-002、消去の記録（法務：L3・L8。P22） |
| `siem-export` | 書き出し用のバッチ、3 つの方式、カーソル、再試行（ADR-0057。名前に解く設定は、法務の L5 の結論まで有効にできない。P23） |
| `alerts` | `alert-engine`、束ね、状態、通知（ADR-0058） |
| `support-access` | 許可、JIT、`support_access_log`、範囲に「前のバージョンへのロールバック」（ADR-0059。P5） |

### E13 テナント分離

| Story | 内容 |
| --- | --- |
| `tenant-context-type` | `TenantContext`・`TenantMap`・`TenantScoped`、作る関数の 2 つの入口、compile-fail のテスト、PROP-TEN-001（ADR-0007、ADR-0060） |
| `tenant-entry-evidence` | DT-TEN-001、事務所の IP の範囲の除外の制約、`tenant_evidence_conflict`、PROP-TEN-005（ADR-0060） |
| `per-tenant-resource-limits` | 保証分と借用の上限、DRR、端末ごとの上限、DT-TEN-002、PROP-TEN-004（ADR-0007、ADR-0061） |
| `pop-tenant-data-keys` | `wrapped_by_kms` と `wrapped_by_pop_hsm`、起動時の開け方、PROP-TEN-003（ADR-0062） |
| `tenant-isolation-property-suite` | PROP-TEN-002 の生成器と、分けるものの一覧のすべての表 |
| `canary-tenants` | 監視用テナント A と B、5 分ごとの確認（ADR-0072） |

### E14 障害時の振る舞いと DR

| Story | 内容 |
| --- | --- |
| `failure-mode-crate` | `decide_on_failure`、`FailureOutcome`、`SkipReason`、DT-FAIL-001・002（ADR-0004、ADR-0063） |
| `failure-profiles-and-overrides` | 3 つの型、上書きの範囲と選べる結果、管理画面（P1） |
| `circuit-breakers-and-shedding` | 時間予算、サーキットブレーカー（DT-FAIL-003）、過負荷の `GOAWAY`（ADR-0064） |
| `skip-reasons-and-monitoring` | 理由コード、通す前の記録（F22）、監視、テナントの画面、古さの通知（ADR-0065。画面は理由コードごと。P27） |
| `fault-injection-suite` | DT-FAIL-001 の F01〜F22 の障害注入 |
| `failure-audit` | 障害のイベントの数え直し（PROP-OBS-002） |
| `control-plane-dr` | 大阪の小さな待機、Aurora Global Database、KMS と ECR と S3 のコピー、0 台の Fargate、連番を進める手順、PoP が知る無効化の受け取り、管理者の確認画面（ADR-0075） |
| `log-spool-resend` | `log-spool` の 24 時間の保管、件数の記録と大阪の S3 の数の比較、足りないウィンドウの再送、帯域の上限（ADR-0075） |

### E15 日本の法令の対応

| Story | 内容 |
| --- | --- |
| `legal-catalog-netskope` | regulatory-compliance-japan.md の 4.2 節の 16 の鍵、`when_unset`、DT-LEGAL-001、バンドルへの載せ方（ADR-0066） |
| `telecom-business-assessment` | L1 の材料（契約の構成、事故の記録の項目）を法務に渡す（法務：L1） |
| `secrecy-and-consent-design` | 通信の秘密と同意の形の反映（法務：L2） |
| `privacy-and-cross-border` | 委託と越境の台帳、L3・L4 の結論の反映（法務：L3・L4） |
| `export-control` | 暗号の輸出の該非、配布の国の一覧（法務：L6） |
| `legal-request-procedure` | 案件、保全、`legal-export`、DT-LEGAL-002（ADR-0067。法務：L8） |

### E16 本番の準備と GA の判定

| Story | 内容 |
| --- | --- |
| `load-test-morning-peak` | 朝のピークとサーバーの故障（capacity.md の LT-1・LT-2。quality.md の 2.2.1 節 H） |
| `load-test-pop-failover-storm` | PoP の停止時の張り直し（LT-3） |
| `load-test-ddos-and-noisy-tenant` | 接続の洪水とノイジーネイバー（LT-4・LT-5） |
| `load-test-update-day` | 大きな更新の配布（LT-6。5 日に分けた形で NFR を守る。P30） |
| `pop-deploy-orchestrator` | 段階の進め方（DT-DEL-001）、サーバーの drain、比較の判定、自動ロールバック（ADR-0077） |
| `alerts-and-dashboards` | アラートの規則、注釈の検査、ダッシュボード（ADR-0071） |
| `egress-abuse-monitoring` | 送信元 IP の監視と苦情の受け付け（ADR-0069） |
| `dr-drill` | PoP の停止とコントロールプレーンの DR の訓練、RTO・RPO の計測（ADR-0075） |
| `external-pentest` | 外部のペンテスト（CA の鍵、テナント分離、プロキシの悪用、クライアント。security.md の 14 節） |
| `hsm-audit` | HSM の設定と記録の監査 |
| `cost-baseline` | 費用の実績と単価の確認（capacity.md の 8 節） |
| `runbooks-e16` | 計画の手順の作成と訓練（[runbooks/README.md](runbooks/README.md) の 4 節） |

## エージェントに任せないこと

どれも、間違えたときに気づきにくいか、後から直すコストが高いか、人の責任で決めるべきものである。エージェントは草案を書き、実装し、確認ループを回すが、次は決めない。仕組みの詳細は [ADR-0013](decisions/0013-agent-boundaries.md) にある。

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 契約（バンドルの形式、イベントの形式、検査のアダプターの契約、フローの形）の変更 | PoP・クライアント・コントロールプレーンのすべてに及び、古いバージョンと混ざる | 契約のファイルは CODEOWNERS でテックリードの承認を要する |
| テストの正解（`policy-ref`、`dlp-ref`、決定表の期待する値、DLP のテストベクトル、署名の回帰の例、漏れの経路の表）の変更 | エージェントが自分のテストを通すために正解を緩めうる | 正解のファイルは QA の承認を要する。テストの削除・skip・期待する値の緩和を CI で見つける |
| 障害時の決定表と型の既定、復号しない規則の既定 | 一度の誤りで、障害のたびに検査なしで通すか全社を止める | QA とテックリードの承認。`failure-mode` の外の通す分岐を lint で落とす |
| 本番のポリシーバンドル・カタログのバンドル・分類のバンドル公開 | 60 秒で全 PoP に届く | バンドルの署名は別のアカウントの境界で、バンドルの種類ごとの根拠を確認してからだけ行う。共通バンドル（カタログ、分類、脅威情報）は本システムの 2 人の承認、テナントのバンドルはテナントの管理者の再認証（[ADR-0034](decisions/0034-bundle-signing-sequence-and-distribution.md)）。PoP は署名のないバンドルを読み込まない |
| テナントのポリシーの作成・変更 | テナントの管理者のもの | テナントが許したサポートの権限なしに変えられない（DB の権限と監査） |
| CA の鍵と HSM の操作 | 漏れればテナントの全端末へのなりすまし | HSM の役割は人の 2 人だけ。HSM の記録を毎日照合する |
| PoP の BGP・経路・ファイアウォールの変更の適用 | 誤れば PoP のすべての通信を落とす | Ops の 2 人の承認で適用する。エージェントは差分の草案だけ |
| テナントのログ・通信の中身の参照 | 通信の秘密と個人データ | エージェントの資格情報を本番のコントロールプレーンに入れない |
| 法務の判断（L1〜L9）と PM の判断（P1〜P31） | 解釈と範囲は人が決める | 法務の確認待ちの Story の spec は承認しない |
| PoC と負荷試験結果の解釈 | 数字は出せるが、構成と採否は判断である | PoC の結果は Dev・QA・PM がレビューして記録する |

## 後回しにしたもの

MVP の後に検討する。E17〜E22 に入れなかったもの。着手するときに `intent.md` から起票する。

- **iOS と Android のクライアントの全機能**（S1 の後半に基本の経路制御だけ。steering-and-client の領域）。
- **顧客の既存の検査装置（ICAP）への接続**（url-categories-and-threat-protection の領域）。
- **サンドボックスでの実行（サンドボックス）**（[ADR-0009](decisions/0009-inspection-engines-boundary.md)）。
- **大きなテナントの専用プロキシの組（S2）**（[ADR-0007](decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- **エニーキャストの入口（S3）**（[ADR-0003](decisions/0003-steering-tunnel-and-pop-selection.md)）。
- **ダウンロードの DLP**（[ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)）。
- **ISMAP の登録**（法務の L7）。
