# Roadmap: Netskope

## 進め方の原則

- **最初に walking skeleton を通す。** E1・E2・E3・E4・E5・E6・E11・E12 の最小の部分で、テナントの作成 → IdP の連携（合成の IdP）→ 端末の登録と証明書 → クライアントの流れ（手元の PoP）→ TLS の復号（試験の CA）→ 1 つの規則（ある URL の分類を止める）の判定 → 止めた画面 → イベントの記録 → SIEM への書き出し（試験の受け口）、を端から端まで通す。障害の時の決定表（E14）の `failure-mode` の crate は、walking skeleton の時点で入れ、以後の部品は最初から表に障害を報告する。
- **PoC を先に済ませる。** 次の PoC は、それぞれの Epic の Story の spec を承認する前に結果を記録する。
  - E2 の前：コロケーション・回線・機器・HSM の見積もり（`pop-cost-poc`）。
  - E4 の前：プロキシの 1 台あたりの性能（`proxy-throughput-poc`）。
  - E5 の前：HSM の機種と葉の証明書の作成の性能（`tls-mint-poc`）。
  - E8 の前：URL の分類と検査のエンジンの比べ（`url-category-poc`）。
  - E3 の中：最初の顧客の通信の形（`traffic-profile-poc`）。
- **規則は 1 つのコードに。** 障害の時の開け閉めは `crates/failure-mode`、ポリシーの判定は `crates/policy-eval`、アプリの識別は `crates/app-id`、DLP の照合は `crates/dlp-match`、伏せ方は `crates/log-redact`、テナントの決定は `crates/tenant-context` にだけ書く。
- **契約を先に固定する。** ポリシーの束の形、目録の束の形、イベントの形、障害の時の決定表、復号しない規則の決定表、検査のアダプターの契約、クライアントと PoP の流れの形を、それぞれの Epic の最初の Story で固め、QA の承認を受けてから実装を広げる。
- **法務の確認待ちの Story は、spec を承認しない。** 設計と、法務に依らない Story は進めてよい（[intent.md](intent.md) の「法務の確認待ち」L1〜L9）。下の表で「法務：L*」と書いた Story が当たる。
- **見張りを早く置く。** 見張りの端末と見張りのテナントを E3 と E13 で作り、手元の PoP と検証の PoP で、以後ずっと流し続ける。

## Epic

PM が持つ。変更の一覧はここに書かず、各変更の `spec.md` の frontmatter（`epic`）から集計する（[process.md](../../../docs/process.md) の「粒度」）。各 Epic の品質の重点と合否基準は [quality.md](quality.md) の 5 節にある。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS・Terraform・CI（TypeScript と Rust、参照の実装と模型の枠）、Aurora と RLS、outbox、フラグ（`release.*`・`ops.*`・`legal.*`）、監査ログ、管理の画面の骨格、束の署名の境界のアカウント | 未着手 |
| E2 PoP とネットワーク | コロケーション、機器、AS と IP のブロック、回線と peering、専用線、`gslb`、送り出しの IP、HSM の設置 | 未着手（前に `pop-cost-poc`。法務：L1） |
| E3 通り道とクライアント | Windows と macOS のクライアント、流れと戻り、PoP の選択と切り替え、例外の一覧、PAC と明示のプロキシ、端末の状態 | 未着手（海外の事務所は PM の判断待ち P6。配布は法務：L6） |
| E4 インラインのプロキシ | 接続、HTTP の両側、本文の流し、止めた画面と注意の画面、互換の試験 | 未着手（前に `proxy-throughput-poc`） |
| E5 TLS の復号 | テナントの CA、HSM、葉の証明書、送り先の検証、復号しない規則 | 未着手（前に `tls-mint-poc`。復号の既定は法務：L2） |
| E6 ポリシーエンジン | 規則のモデル、束の翻訳と署名と配布、`policy-eval`・`policy-ref` | 未着手 |
| E7 管理の画面とポリシーのライフサイクル | 下書きと公開、試しの判定、影の評価、段階の適用、役割、社員への知らせの画面 | 未着手（知らせの画面は法務：L5） |
| E8 URL の分類と脅威の防御 | 分類と脅威の情報の束、マルウェアの検査、`scan-broker` | 未着手（前に `url-category-poc`。提供者へ送るものは法務：L4） |
| E9 SaaS のアプリの識別とインラインの CASB | 目録、署名、インスタンスの登録、操作の制御 | 未着手（目録の改善への通信の利用は法務：L3） |
| E10 DLP | プロファイル、照合、完全一致と指紋、上限の扱い、後での検査 | 未着手（マイナンバーは法務：L9。一致の記録は PM の判断待ち P2） |
| E11 ID と取り込み | SAML・OIDC、SCIM、端末の証明書、明示のプロキシの認証 | 未着手（個人の端末は PM の判断待ち P7） |
| E12 イベントのログ、アラート、SIEM | 伏せ方、取り込み、検索、保持、書き出し、サポートの権限 | 未着手（法務：L3・L5・L8。PM の判断待ち P3・P5） |
| E13 テナントの隔離 | `TenantContext`、資源の上限と公平な待ち、見張りのテナント | 未着手 |
| E14 障害の時の振る舞いと DR | 決定表、型と上書き、障害の注入、大阪の DR | 未着手（型の既定は PM の判断待ち P1） |
| E15 日本の法令の対応 | 法務の結論の反映、`legal.*` の一覧、規程の雛形、照会の手順 | 未着手（法務：L1〜L6・L8・L9） |
| E16 本番の準備と GA の判定 | 朝の山の負荷の試験、DR の訓練、外部のペンテスト、HSM の監査、GA の判定 | 未着手（GA の判定は法務：L1・L2・L3） |
| E17 海外の PoP（MVP の後） | シンガポール、米国の西海岸。ログの置き場所 | 未着手（MVP の後。法務：L4・L6） |
| E18 ZTNA（MVP の後） | 社内のアプリへの接続、コネクタ | 未着手（MVP の後） |
| E19 API の CASB（MVP の後） | SaaS の API で保管済みのファイルを調べる | 未着手（MVP の後。法務：L3） |
| E20 QUIC の復号とブラウザの隔離（MVP の後） | HTTP/3 の復号、RBI | 未着手（MVP の後） |
| E21 クラウドの防火壁と SD-WAN（MVP の後） | TCP・UDP の全ポート、拠点の接続 | 未着手（MVP の後） |
| E22 UEBA（MVP の後） | 振る舞いの分析、内部の者のリスクの点数 | 未着手（MVP の後。法務：L5） |

E1〜E16 が MVP（S1）。領域の文書の「Story の候補」は、この番号で書く。

### Epic の依存

E1 はすべての Epic の前にある（図では省く）。矢印は「この Epic が終わる（主な Story が出る）と、次の Epic の主な Story を始められる」を示す。

```mermaid
flowchart LR
    E2["E2 PoP とネットワーク"]
    E3["E3 通り道とクライアント"]
    E4["E4 インラインのプロキシ"]
    E5["E5 TLS の復号"]
    E6["E6 ポリシーエンジン"]
    E7["E7 管理の画面"]
    E8["E8 URL と脅威"]
    E9["E9 アプリの識別と CASB"]
    E10["E10 DLP"]
    E11["E11 ID と取り込み"]
    E12["E12 ログと SIEM"]
    E13["E13 テナントの隔離"]
    E14["E14 障害の時と DR"]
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

- E13 のテナントの型（`TenantContext`）は、E4 のプロキシの最初の Story より前に固める。後から足すと、全部の関数の引数を直すことになる。
- E14 の `failure-mode` の crate は walking skeleton で最小の形を入れ、表の全行は E8・E10 の部品がそろってから埋める。

## Story

各 Story は、着手するときに `changes/YYMMDD-<slug>/` として起票する。ここは計画で、進み具合は各変更の `spec.md` の frontmatter で見る。順序は Epic の中での目安で、依存があるものを先に置いた。工程 2 の領域の文書で、Story の候補を足す。

### E1 基盤

| Story | 内容 |
| --- | --- |
| `dev-repo-bootstrap` | 開発リポジトリ、`changes/`・`specs/`・開発向けの `AGENTS.md`、CODEOWNERS（`crates/failure-mode`・`crates/policy-eval`・`crates/tenant-context`・`crates/log-redact` はテックリードと QA） |
| `aws-accounts-and-network` | アカウント（本番、検証、束の署名の境界、見張り）、SCP（日本の外への書き込みの禁止） |
| `aurora-and-rls` | Aurora、FORCE RLS、`SET LOCAL app.tenant_id` |
| `ci-pipeline-baseline` | TypeScript と Rust、参照の実装と模型の枠、依存の禁止の一覧、`unsafe` の禁止、テストの緩和の検出 |
| `flags-and-legal-config` | AppConfig のフラグ、`legal.*` の一覧と本番の無効の既定 |
| `bundle-signing-boundary` | 束の署名の鍵の別のアカウント、2 人の承認での署名（ADR-0006、ADR-0013） |
| `admin-console-skeleton` | 管理の画面の骨格、監査ログ |

### E2 PoP とネットワーク

| Story | 内容 |
| --- | --- |
| `pop-cost-poc` | コロケーション・回線・機器・HSM の見積もり（ADR-0001） |
| `asn-and-ip-block` | AS 番号と IP のブロックの取得、経路の広告の方針 |
| `pop-hardware-baseline` | 機器の構成と構成の管理、機器の故障の手順 |
| `pop-transit-and-peering` | 回線、IX、主な SaaS との接続 |
| `direct-connect` | PoP と AWS 東京の専用線 2 本 |
| `gslb-service` | 候補と健康、drain の知らせ（ADR-0003） |
| `egress-ip-pools` | 共用と専用の送り出しの IP、一意の制約、公開の一覧（ADR-0003） |

### E3 通り道とクライアント

| Story | 内容 |
| --- | --- |
| `client-core-crate` | 共通の Rust の部分、流れの形、HTTP/3 と HTTP/2 への戻り（ADR-0003） |
| `client-windows` | Windows の通信の捕まえ方と配布 |
| `client-macos` | macOS の Network Extension と配布 |
| `pop-selection-and-failover` | 候補、遅れの測定、切り替え、前回の一覧（ADR-0003） |
| `client-exceptions` | 例外の一覧、捕らわれのポータル、RFC 1918 |
| `pac-and-explicit-proxy` | PAC と明示のプロキシの入口 |
| `device-posture` | 端末の状態の報告と確かめ |
| `client-sim-and-canary-devices` | `client-sim` と見張りの端末 |
| `traffic-profile-poc` | 最初の顧客の通信の形（規模の段階の数値を直す） |

### E4 インラインのプロキシ

| Story | 内容 |
| --- | --- |
| `proxy-throughput-poc` | 1 台あたりの Gbps、新しい TLS の接続/秒、p99（ADR-0002） |
| `proxy-http-core` | HTTP/1.1・HTTP/2 の両側、取引の組み立て |
| `proxy-body-streaming` | 本文の流しと待たせ方 |
| `block-and-coach-pages` | 止めた画面と注意の画面（理由の入力）、アクセシビリティ |
| `proxy-negative-and-fuzz` | 拒否の側のテストとファジング |
| `browser-compat-suite` | 実際のブラウザでの互換の試験 |

### E5 TLS の復号

| Story | 内容 |
| --- | --- |
| `tls-mint-poc` | HSM の機種と葉の作成の性能（ADR-0005） |
| `tenant-ca-provisioning` | 根の作成と CSR の流れ、HSM の写し（ADR-0005） |
| `leaf-cert-cache` | 葉の作成、テナントごとのキャッシュ、前もっての作成 |
| `upstream-cert-validation` | 送り先の証明書の検証、信頼の一覧の束 |
| `do-not-decrypt-rules` | 証明書の固定、分類、テナントの指定、相互 TLS（法務：L2） |
| `quic-block` | UDP/443 の遮断と TCP への戻り |

### E6 ポリシーエンジン

| Story | 内容 |
| --- | --- |
| `policy-model-contract` | 規則のモデル、動作、束の形（ADR-0006） |
| `policy-eval-and-ref` | `policy-eval`、`policy-ref`、性質のテスト |
| `policy-compiler` | 翻訳、大きさの上限、隠れた規則の知らせ |
| `bundle-distribution` | 署名、知らせと取りに行き、`pop-agent`、適用の報告 |
| `policy-compile-poc` | 大きなテナントでの翻訳の時間と束の大きさ |

### E7 管理の画面とポリシーのライフサイクル

| Story | 内容 |
| --- | --- |
| `policy-editor` | 規則の編集の画面、6 つの軸 |
| `draft-publish-rollback` | 下書き、公開、バージョン、1 回の戻し |
| `test-evaluation` | 試しの判定（WebAssembly の `policy-eval`） |
| `shadow-evaluation` | 影の評価と、判定の違いの集計 |
| `staged-rollout` | 組への段階の適用 |
| `admin-roles` | 管理者の役割、監査 |
| `employee-notice` | 社員への知らせの画面、記録する項目の一覧、規程の雛形（法務：L5） |

### E8 URL の分類と脅威の防御

| Story | 内容 |
| --- | --- |
| `url-category-poc` | 提供者の分類の質と検査のエンジンの比べ（ADR-0009） |
| `category-and-threat-bundles` | 分類と脅威の情報の束、テナントの上書き |
| `scan-broker` | 検査の契約、アダプター、別のプロセス、`scan-sim` |
| `malware-scanning` | ダウンロードの検査、結果のキャッシュ、提供者へ送るもの（法務：L4） |

### E9 SaaS のアプリの識別とインラインの CASB

| Story | 内容 |
| --- | --- |
| `app-catalog` | 目録、属性と出典、リスクの点数の式（ADR-0010） |
| `app-signatures-and-app-id` | 署名の書き方、`app-id`、回帰の例 |
| `instance-registration` | 会社のインスタンスの登録、テナントの制限の見出し |
| `top50-activity-signatures` | 上位 50 アプリの操作の署名 |
| `catalog-publish-and-monitor` | 目録の束の公開（人の承認）、当たらない率の見張り、合成のアカウント |

### E10 DLP

| Story | 内容 |
| --- | --- |
| `dlp-profiles-and-patterns` | 型の照合（マイナンバー、カード番号ほか）、辞書（法務：L9） |
| `content-extraction` | 文字の取り出し、展開の上限 |
| `edm-and-fingerprints` | 完全一致と指紋の索引、`dlp-index-poc` |
| `oversize-and-async-scan` | `on_oversize`、写しと後での検査（ADR-0008） |
| `dlp-incident-records` | 一致の記録と伏せ方（PM の判断待ち P2） |

### E11 ID と取り込み

| Story | 内容 |
| --- | --- |
| `idp-federation` | SAML・OIDC（Auth0 の企業の接続を引き継ぐ） |
| `scim-endpoint` | SCIM の受け口、差分の配布、無効化の反映（ADR-0012） |
| `device-enrollment-certs` | 端末の登録、証明書の発行と更新と失効 |
| `explicit-proxy-auth` | 明示のプロキシの認証（PM の判断待ち P7） |
| `admin-break-glass` | 管理者の break-glass |

### E12 イベントのログ、アラート、SIEM

| Story | 内容 |
| --- | --- |
| `event-schema-and-redaction` | イベントの形、`log-redact`、漏れの経路の表（ADR-0011。PM の判断待ち P3） |
| `log-spool` | PoP での伏せと手元の保管、欠けの記録 |
| `log-ingest-and-search` | MSK、保管、索引、検索（Datadog の形） |
| `retention-tiers` | 保持の期間と長期の保管（法務：L3・L8） |
| `siem-export` | 送り込み、syslog、S3 のバケット |
| `alerts` | ポリシーの警告、DLP、マルウェアのアラート |
| `support-access` | サポートの期限つきの権限（PM の判断待ち P5） |

### E13 テナントの隔離

| Story | 内容 |
| --- | --- |
| `tenant-context-type` | `TenantContext` と、テナントの決定の 1 か所（ADR-0007） |
| `per-tenant-resource-limits` | 接続、バッファ、検査の依頼の上限と公平な待ち |
| `canary-tenants` | 見張りのテナント A と B |

### E14 障害の時の振る舞いと DR

| Story | 内容 |
| --- | --- |
| `failure-mode-crate` | `decide_on_failure`、決定表の契約（ADR-0004） |
| `failure-profiles-and-overrides` | 3 つの型、上書き、管理の画面（PM の判断待ち P1） |
| `fault-injection-suite` | 部品ごとの障害の注入 |
| `control-plane-dr` | 大阪の DR、制御の面の切り替え |

### E15 日本の法令の対応

| Story | 内容 |
| --- | --- |
| `telecom-business-assessment` | 電気通信事業の該当性と手続き（法務：L1） |
| `secrecy-and-consent-design` | 通信の秘密と同意の形の反映（法務：L2） |
| `privacy-and-cross-border` | 委託の契約、越境の整理（法務：L3・L4） |
| `export-control` | 暗号の輸出の該非（法務：L6） |
| `legal-request-procedure` | 捜査機関の照会の手順（法務：L8） |

### E16 本番の準備と GA の判定

| Story | 内容 |
| --- | --- |
| `load-test-morning-peak` | 朝の山の負荷の試験（quality.md の 2.2.1 節 H） |
| `dr-drill` | PoP の停止と制御の面の DR の訓練 |
| `external-pentest` | 外部のペンテスト（CA の鍵、テナントの分離、プロキシの悪用、クライアント） |
| `hsm-audit` | HSM の設定と記録の監査 |
| `cost-baseline` | 費用の実績と単価の確かめ |
| `runbooks-e16` | 計画の手順の作成と訓練 |
| `ga-decision` | GA の判定（法務：L1・L2・L3） |

## エージェントに任せないこと

どれも、間違えたときに気づきにくいか、後から直すコストが高いか、人の責任で決めるべきものである。エージェントは草案を書き、実装し、確認ループを回すが、次は決めない。仕組みの詳細は [ADR-0013](decisions/0013-agent-boundaries.md) にある。

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 契約（束の形、イベントの形、検査のアダプターの契約、流れの形）の変更 | PoP・クライアント・制御の面の全部に及び、古いバージョンと混ざる | 契約のファイルは CODEOWNERS でテックリードの承認を要する |
| テストの正解（`policy-ref`、`dlp-ref`、決定表の期待する値、DLP の試験のベクトル、署名の回帰の例、漏れの経路の表）の変更 | エージェントが自分のテストを通すために正解を緩めうる | 正解のファイルは QA の承認を要する。テストの削除・skip・期待する値の緩和を CI で見つける |
| 障害の時の決定表と型の既定、復号しない規則の既定 | 一度の誤りで、障害のたびに検査なしで通すか全社を止める | QA とテックリードの承認。`failure-mode` の外の通す分岐を lint で落とす |
| 本番のポリシーの束・目録の束・分類の束の公開 | 60 秒で全 PoP に届く | 束の署名は別のアカウントの境界で、2 人の人の承認でだけ行う。PoP は署名のない束を読み込まない |
| テナントのポリシーの作成・変更 | テナントの管理者のもの | テナントが許したサポートの権限なしに変えられない（DB の権限と監査） |
| CA の鍵と HSM の操作 | 漏れればテナントの全端末へのなりすまし | HSM の役割は人の 2 人だけ。HSM の記録を毎日照らす |
| PoP の BGP・経路・防火壁の変更の適用 | 誤れば PoP の全部の通信を落とす | Ops の 2 人の承認で適用する。エージェントは差分の草案だけ |
| テナントのログ・通信の中身の参照 | 通信の秘密と個人のデータ | エージェントの資格を本番の制御の面に入れない |
| 法務の判断（L1〜L9）と PM の判断（P1〜P7） | 解釈と範囲は人が決める | 法務の確認待ちの Story の spec は承認しない |
| PoC と負荷の試験の結果の解釈 | 数字は出せるが、構成と採否は判断である | PoC の結果は Dev・QA・PM がレビューして記録する |

## 後回しにしたもの

MVP の後に検討する。E17〜E22 に入れなかったもの。着手するときに `intent.md` から起票する。

- **iOS と Android のクライアントの全機能**（S1 の後半に基本の通り道だけ。steering-and-client の領域）。
- **顧客の既存の検査の箱（ICAP）への接続**（url-categories-and-threat-protection の領域）。
- **砂場での実行（サンドボックス）**（[ADR-0009](decisions/0009-inspection-engines-boundary.md)）。
- **大きなテナントの専用のプロキシの組（S2）**（[ADR-0007](decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- **エニーキャストの入口（S3）**（[ADR-0003](decisions/0003-steering-tunnel-and-pop-selection.md)）。
- **ダウンロードの DLP**（[ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)）。
- **ISMAP の登録**（法務の L7）。
