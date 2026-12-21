# Intent: Netskope を AI エージェント主体で再構築する

- Author: shoito
- Status: draft（2026-12-21 に土台の設計を書いた。領域の文書、統合と検証の工程はこれから。PM の受理を待つ）
- Date: 2026-12-21

## Problem

会社の社員が、Web と SaaS を事務所の外から使うのが普通になった。会社は、社員の通信を守るために、次のところで困る。

- **事務所の防火壁を通らない。** 自宅や出張先の社員の通信は、事務所の防火壁とプロキシを通らずに、直接インターネットと SaaS へ出る。VPN で事務所に戻す形は、遅く、事務所の回線が詰まる。
- **中身が見えない。** Web と SaaS の通信のほとんどは TLS で暗号化されている。送り先の名前しか見えず、何をアップロードしたか、どの操作をしたかが分からない。
- **会社の SaaS と個人の SaaS が同じ名前で来る。** 会社の Dropbox と、社員の個人の Dropbox は同じドメインに来る。ドメインで止めれば業務が止まり、許せば個人のアカウントへの持ち出しを止められない。
- **持ち出しに気づけない。** マイナンバーや顧客の一覧を含むファイルが、承認していない送り先へ出ても、後から分からない。
- **障害の時に、どちらに倒れるか決まっていない。** 検査の仕組みが止まると、全社のインターネットが止まるか、検査なしで通るかのどちらかになる。どちらになるかが、製品の作りと設定の偶然で決まる。
- **社員の通信を見ることの線引きが難しい。** 社員の通信を復号して記録することは、通信の秘密、個人情報、労務の規程にかかわる。何を見て、何を記録しないかを、会社が社員に説明できる形で持つ必要がある。

本家 Netskope は、社員と Web・SaaS の間に置くクラウドのプロキシ（SSE：セキュリティサービスエッジ）を提供する。SWG（Web のゲートウェイ）、CASB（SaaS の可視化と制御）、DLP、ZTNA（Private Access）を 1 つのポリシーと 1 つのクライアントで扱う。自社のデータセンターの網（NewEdge）を 120 以上のデータセンター・80 以上の地域に持ち、東京と大阪・神戸に全機能のデータセンターを置く。2025 年 9 月に米国の Nasdaq に上場した（出典は末尾）。この題材では、日本の企業を最初の顧客として、小さなチームと AI エージェントで、どこまで作り直せるかを確かめる。核（インラインのプロキシ、TLS の復号、ポリシーの判定、アプリと操作の識別、DLP の照合、障害の時の振る舞い）は自分で設計する（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

## Proposed outcome

日本の企業（数十のテナント、社員 5 万人）の社員の Web と SaaS の通信を、東京と大阪の PoP で受け、TLS を復号して調べ、テナントのポリシーに従って通すか止める SSE を作る。次の 7 つの価値を満たす。

1. **どこからでも同じ守り**：会社の端末は、事務所でも自宅でも、同じポリシーで守られる。足す遅れ p99 20ms（NFR-001）。
2. **中身で決める**：TLS を復号し、アプリ・インスタンス・操作・データの粒度で、業務を止めずに持ち出しを止める（NFR-002、NFR-003）。
3. **障害の時の振る舞いが決まっている**：部品ごとの開け閉めが表で決まり、顧客が選べる。制御の面の障害で執行が変わらない（NFR-006）。
4. **止まらない**：データプレーン 月間 99.99%。1 つの PoP が止まっても 30 秒以内に別の PoP へ移る（NFR-004、NFR-005）。
5. **テナントが混ざらない**：鍵・ポリシー・ログが他のテナントに漏れた件数 0（NFR-007、NFR-008）。
6. **社員に説明できる記録**：記録する項目と伏せ方が決まっていて、私的な分類は復号しない（NFR-009、NFR-011）。
7. **顧客の SIEM につながる**：イベントを 5 分以内にテナントの SIEM へ出す（NFR-010）。

### MVP（S1）に含める

- **通り道（steering）**：端末のクライアント（Windows、macOS。iOS・Android は S1 の後半）、HTTP/3 の上の流れと HTTP/2 への戻り、PoP の選び方と切り替え、PAC と明示のプロキシ、例外の一覧、テナント専用の送り出しの IP（[ADR-0003](decisions/0003-steering-tunnel-and-pop-selection.md)）。
- **SWG**：インラインの HTTP(S) のプロキシ、テナントごとの CA での TLS の復号、復号しない規則（証明書を固定したアプリ、金融と医療の分類）、URL の分類、マルウェアの検査（提供者のエンジンの境界）（[ADR-0002](decisions/0002-data-plane-proxy-in-rust.md)、[ADR-0005](decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0009](decisions/0009-inspection-engines-boundary.md)）。
- **インラインの CASB**：SaaS のアプリ・インスタンス・操作の識別と制御（例：個人の Dropbox へのアップロードを止め、会社のものは許す）（[ADR-0010](decisions/0010-saas-app-and-activity-identification.md)）。
- **DLP**：型の照合（マイナンバー、カード番号）、辞書、完全一致、文書の指紋。ML の分類器は境界の後ろで、後での検査だけ（[ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)）。
- **ポリシーエンジン**：利用者・組 × 端末の状態 × アプリ × 操作 × データ × 送り先の 1 つのモデル、低い遅れでの判定、管理の画面、バージョン、影の評価、段階の適用（[ADR-0006](decisions/0006-policy-model-and-compilation.md)）。
- **ID**：テナントの IdP（SAML、OIDC）と SCIM の取り込み、端末の証明書（[ADR-0012](decisions/0012-identity-federation-and-user-binding.md)）。
- **ログ**：イベント、アラート、テナントの SIEM への書き出し、保持（[ADR-0011](decisions/0011-event-logs-privacy-and-retention.md)）。
- **多テナント**：共有のデータプレーンと、厳しいテナントの隔離（[ADR-0007](decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- **障害の時の振る舞い**：決定表と 3 つの型（[ADR-0004](decisions/0004-fail-open-and-fail-closed.md)）。

### MVP の後の Epic で扱う

- **S2**：海外の PoP（シンガポール、米国の西海岸）と国内の PoP の追加、ZTNA（社内のアプリへの接続）、API の CASB（SaaS の API で保管済みのファイルを調べる）、QUIC の復号、iOS・Android のクライアントの全機能
- **S3**：ブラウザの隔離（RBI）、クラウドの防火壁（TCP・UDP の全ポート）、SD-WAN、利用者の振る舞いの分析（UEBA、内部の者のリスクの点数）、エニーキャストの入口、政府向けの ISMAP（法務の L7）

### 守るべき振る舞い

- 制御の面が止まっても、PoP は最後のポリシーで執行を続ける。障害の時の開け閉めは決定表だけが決める（ADR-0004）。
- 復号しない規則に当たる通信を復号しない。規則は接続の最初に当てる（ADR-0005）。
- テナントをまたいで、CA・葉の証明書・ポリシー・DLP の索引・ログを使わない（ADR-0007）。
- 検査を飛ばして通した通信は、必ず理由のコードつきで記録する（ADR-0004）。
- 伏せる前のログの値を PoP の外に出さない（ADR-0011）。
- CA の秘密鍵を HSM の外に出さない（ADR-0005）。
- 署名のないポリシーの束を PoP が読み込まない（ADR-0006）。

### 成功の基準

S1 の判定（E16）で、次をすべて満たす。

| 基準 | 値 | 測り方 |
| --- | --- | --- |
| K1 足す遅れ | 見出しの段まで p99 20ms・p50 3ms | PoP の中の計測と、見張りの端末の直接との比べ |
| K2 本文の検査 | 10 MiB のアップロードの DLP p95 500ms | 負荷の試験と本番の計測 |
| K3 切り替え | PoP の停止から別の PoP へ p95 10 秒・p99 30 秒 | 見張りの端末、DR の訓練 |
| K4 障害の時の振る舞い | 表と違う振る舞い 0 | 部品ごとの障害の注入（全行） |
| K5 テナントの隔離 | 取り違え 0 | 性質のテストと見張りのテナント |
| K6 復号しない規則 | 対象の復号 0 | 表駆動のテストと本番の監査 |
| K7 識別 | 上位 50 アプリのアップロードとログインの見分けの正しさ 99% | 見張りの合成のアカウント |
| K8 ログ | 欠け 0.01% 以下、SIEM への書き出し p95 5 分 | PoP と保管の照らし合わせ |
| K9 ID | SCIM の無効化から反映まで p95 5 分 | 見張りのテナント |
| K10 原価 | 保護する利用者 1 人の月の原価 3 USD 以下（[architecture/README.md](architecture/README.md) の 2.1 節） | 費用の実績 |

## Affected users and systems

| 利用者・システム | 関わり方 |
| --- | --- |
| 顧客の会社の社員（保護する利用者） | 端末のクライアントか PAC で、通信が PoP を通る。止めた画面と注意の画面を見る |
| 顧客の情報システム部・セキュリティの担当（テナントの管理者） | ポリシーを書き、ログとアラートを見て、SIEM へ出す。CA を端末に配る |
| 顧客の監査・法務・人事 | モニタリングの規程と、記録する項目の説明に使う |
| 本システムの運用者（Ops、サポート） | PoP と制御の面を運用する。テナントのログは許された時だけ見る |
| テナントの IdP（Entra ID、Okta など） | SAML・OIDC のログイン、SCIM の取り込み |
| 端末の管理の仕組み（MDM） | クライアントと CA の証明書の配布、端末の状態 |
| SaaS とインターネット | 送り先。テナント専用の送り出しの IP を許可の一覧に入れる |
| 検査の提供者（マルウェア、URL の分類、脅威の情報、ML） | 境界の後ろの部品 |
| 顧客の SIEM | イベントの受け手 |

## Constraints

- **場所**：PoP は東京と大阪（コロケーション）。制御の面は AWS 東京、DR は大阪（[ADR-0001](decisions/0001-platform-and-stack.md)）。S1 のログと内容の写しは日本の外に置かない（NFR-014）。
- **本家の実装**：本家のコード・SDK・アプリの目録・点数・署名を使わない（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。識別子に本家の名前を使わない（[リポジトリ共通の ADR-0006](../../../docs/decisions/0006-brand-neutral-identifiers.md)）。
- **標準**：TLS 1.2・1.3、HTTP/1.1・HTTP/2・HTTP/3、SAML 2.0、OIDC、SCIM 2.0、ICAP、PAC。
- **端末**：Windows と macOS の対象のバージョンは steering-and-client の領域で決める。端末の鍵は TPM・Secure Enclave。
- **法令**：通信の秘密、個人情報、労務のモニタリング、暗号の輸出の論点は、法務の結論を待つ（下の L1〜L9）。結論まで、関係する Story の spec を承認しない。
- **予算**：S1 の月の原価の目標は、保護する利用者 1 人 3 USD 以下（K10）。単価は**未検証**。

## Non-goals

- **社員の端末そのものの守り（EDR、ウイルス対策のソフト）。** 端末の状態は条件に使うが、端末の検査はしない。
- **電子メールの検査。** メールの選別は Gmail の題材の論点で、ここでは扱わない。
- **TCP の 80・443 以外の通信の制御。** S3 のクラウドの防火壁まで扱わない。
- **個人の利用者向けの製品。** 顧客は会社だけ。
- **本家の目録の網羅。** 目録は日本の企業でよく使うアプリから始める。
- **社員の振る舞いの点数付け（UEBA）。** 労務の論点が重く、S3 まで扱わない。

## Open questions

### 法務の確認待ち

設計はどの結論にも対応できる形にするが、結論は出さない。**下の表の「承認を止める spec」は、確認が済むまで PM・QA が承認しない。** どれも「法務の確認待ち」である。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | 電気通信事業法：本システムが、他人の通信を媒介する電気通信事業に当たるか。当たるなら登録か届出のどちらが要るか。顧客の会社の社員の通信を、顧客の委託で中継することの位置づけ。テナント専用の送り出しの IP、海外の事務所の通信の中継で変わるか | pop-and-network、regulatory-compliance-japan の領域、[ADR-0001](decisions/0001-platform-and-stack.md) | GA の判定（E16） |
| L2 | 通信の秘密：TLS の復号、中身の検査、記録が、電気通信事業法の通信の秘密（第 4 条）に触れるか。触れるなら、誰の同意（顧客の会社か、社員一人ひとりか、通信の相手方か）がどの形で要るか。正当業務行為として扱える範囲。復号しない分類の既定（金融、医療）の妥当性 | [ADR-0005](decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0011](decisions/0011-event-logs-privacy-and-retention.md)、tls-interception の領域 | E5 の復号の既定の有効化、E12 の記録の既定、GA |
| L3 | 個人情報保護法：本システムは顧客の個人データの取扱いの委託先か。社員の利用の記録の利用目的。テナントの通信から作る統計・脅威の情報・アプリの目録の改善に、テナントをまたいで使ってよいか。安全管理措置と、漏えい等の報告の分担 | [ADR-0011](decisions/0011-event-logs-privacy-and-retention.md)、event-logs-alerts-and-siem、security の領域 | E12 の保持の既定、E9 の目録の改善の仕組み |
| L4 | 越境移転：S2 の海外の PoP で日本の社員の通信を処理すること、海外の事務所の社員の通信を日本で処理・保管すること（現地の法令を含む）、検査の提供者のクラウドへハッシュやファイルを送ることの扱い | [ADR-0009](decisions/0009-inspection-engines-boundary.md)、[ADR-0011](decisions/0011-event-logs-privacy-and-retention.md)、infrastructure の領域 | E8 の提供者への問い合わせの既定、S2 の海外の PoP |
| L5 | 労務上のモニタリング：社員の通信の監視について、顧客の会社が持つ責任（規程、目的の特定、社員への周知、労働組合との協議）と、本システムが提供する機能（社員への知らせの画面、記録する項目の一覧、規程の雛形）の境界。本システムが社員に直接知らせる義務があるか | admin-console-and-policy-lifecycle、event-logs-alerts-and-siem の領域 | E7 の知らせの画面、E12 の記録の既定 |
| L6 | 暗号の輸出管理：外為法の下で、暗号の機能を持つクライアントとプロキシのソフトウェア、HSM を含む機器を海外の事務所・海外の PoP へ持ち出すことの該非の判定と手続き | steering-and-client、infrastructure の領域 | S2 の海外の PoP、海外の事務所へのクライアントの配布 |
| L7 | ISMAP：政府の機関を顧客にするときの登録の要否と、要る管理策（後の Epic） | security の領域 | 政府向けの Epic（MVP の外） |
| L8 | 捜査機関等からの照会・差押え：テナントのログの開示の求めへの対応の手順、顧客への知らせ、ログの保持の期間との関係 | event-logs-alerts-and-siem、regulatory-compliance-japan の領域 | E12 の保持の上限、`legal-request` の手順 |
| L9 | 番号法：DLP がマイナンバーを含む通信を見つけ、一致の記録を残すことが、特定個人情報の収集・保管に当たるか。一致した部分の文字を伏せた形で持つこと（[ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)）の可否 | [ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)、dlp の領域 | E10 のマイナンバーのプロファイルの有効化 |

### PM の判断待ち

| # | 問い | 推奨 | 置き場所 |
| --- | --- | --- | --- |
| P1 | 障害の時の型の既定 | `balanced`（本文の検査が要る通信だけ止め、他は通す） | [ADR-0004](decisions/0004-fail-open-and-fail-closed.md) |
| P2 | DLP の一致した部分の文字を既定で記録するか | 記録しない。テナントが伏せた形で有効にできる | [ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md) |
| P3 | URL の問い合わせの文字列を既定で記録するか | 記録しない。テナントが伏せた形で有効にできる | [ADR-0011](decisions/0011-event-logs-privacy-and-retention.md) |
| P4 | PoP を S1 からコロケーションに置くか、クラウドで始めるか | S1 からコロケーション | [ADR-0001](decisions/0001-platform-and-stack.md) |
| P5 | 本システムの運用者がテナントのログを見るのに、テナントの許可を要るか | 要る（期限つきのサポートの権限） | [ADR-0011](decisions/0011-event-logs-privacy-and-retention.md) |
| P6 | 海外の事務所の社員を S1 で受けるか | 受ける。日本の PoP を通す（遅れは増える） | [ADR-0003](decisions/0003-steering-tunnel-and-pop-selection.md) |
| P7 | 管理されていない端末（個人の端末）を S1 で受けるか | PAC と明示のプロキシで、ブラウザの通信だけ受ける | [ADR-0012](decisions/0012-identity-federation-and-user-binding.md) |

### 選定・計測で決めるもの（法務以外）

- プロキシの 1 台あたりの性能（Gbps、新しい TLS の接続/秒、p99）：E4 の前の `proxy-throughput-poc`（[ADR-0002](decisions/0002-data-plane-proxy-in-rust.md)）。
- HSM の葉の証明書の作成の性能と、HSM の機種：E5 の前の `tls-mint-poc`（[ADR-0005](decisions/0005-tls-interception-and-tenant-ca.md)）。
- コロケーション、回線、機器の見積もり：E2 の前の `pop-cost-poc`（[ADR-0001](decisions/0001-platform-and-stack.md)）。
- 社員 1 人あたりの通る量と、取引の大きさの分布：E3 の `traffic-profile-poc`（[architecture/README.md](architecture/README.md) の 2 節）。
- 大きなテナントでのポリシーの翻訳の時間と束の大きさ：E6 の `policy-compile-poc`（[ADR-0006](decisions/0006-policy-model-and-compilation.md)）。
- DLP の完全一致の索引の PoP のメモリ：E10 の `dlp-index-poc`（[ADR-0008](decisions/0008-dlp-inline-and-async-boundary.md)）。
- マルウェアの検査のエンジンと URL の分類の提供者：E8 の前の `url-category-poc` と検体の比べ（[ADR-0009](decisions/0009-inspection-engines-boundary.md)）。

## 出典

いずれも 2026-12-21 に確認。

- Netskope, [NewEdge のデータシート（2026-03、333-12）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)：120 以上のデータセンター・80 以上の地域、どのデータセンターも全機能を持つ。bare metal の上の single-pass の処理。全機能のデータセンターの地図に TOKYO と OSAKA-KOBE。顧客専用の送り出しの IP をデータセンターごとに割り当てる。日本に現地の法人を持ち、機器とデータセンターの契約を持つ。
- Netskope Docs, [Netskope Client Network Configuration](https://docs.netskope.com/en/netskope-client-network-configuration)：トンネルは TCP/443 の TLS と UDP/443 の DTLS。GSLB の API が送り元の IP の位置から近いデータセンターを既定で 10 返し、クライアントが RTT を測って選ぶ。GSLB に届かなければ DNS over HTTPS、次に端末の DNS に戻る。
- Netskope Docs, [Creating a Steering Configuration](https://docs.netskope.com/en/creating-a-steering-configuration)：Fail Close はトンネルを張れないときに通信を止める。ドメイン・IP・証明書の固定の例外は通し、分類の例外は止める。クライアントの 136.0.0 から事務所の中と外で別に設定できる。RFC 1918 は既定で外す。
- Netskope Docs, [Certificate Pinned Applications](https://docs.netskope.com/en/certificate-pinned-applications)：既定の証明書を固定したアプリは、既定で通り道から外す。管理者が独自のアプリを足せる（検索の結果の要約で確かめた。本文は**未検証**）。
- Netskope Docs, [Cloud Confidence Index](https://docs.netskope.com/en/cloud-confidence-index/)：アプリを 0〜100 で点数付けし、5 つの段（Poor〜Excellent）に分ける（検索の結果の要約で確かめた）。
- Netskope, [Dedicated Egress IP のデータシート（2024-11）](https://www.netskope.com/wp-content/uploads/2023/01/2024-11-Dedicated-Egress-IPs-DS-617-5.pdf)：データプレーンごとに最低 2 つの専用の IP を割り当てる（検索の結果の要約で確かめた。本文は**未検証**）。
- SecurityWeek, [Netskope Raises Over $908 Million in IPO](https://www.securityweek.com/netskope-raises-over-908-million-in-ipo/)：2025 年 9 月 18 日に Nasdaq（NTSK）で取引を始めた。顧客の数（4,300 以上）は Renaissance Capital の報道による二次の資料で、**未検証**。
- e-Gov 法令検索, [電気通信事業法](https://laws.e-gov.go.jp/law/359AC0000000086)：第 4 条（通信の秘密の保護）、第 9 条（登録）、第 16 条（届出）。本システムへの当てはめは**法務の確認待ち**（L1・L2）。
- 総務省, [電気通信事業参入マニュアル［追補版］（令和 5 年 1 月 30 日改定）](https://www.soumu.go.jp/main_content/000477428.pdf)：電気通信事業の該当性の考え方と事例。当てはめは L1。
- e-Gov 法令検索, [個人情報の保護に関する法律](https://laws.e-gov.go.jp/law/415AC0000000057)：委託（第 27 条第 5 項第 1 号）、外国にある第三者への提供（第 28 条）。当てはめは L3・L4。
- 個人情報保護委員会, [「個人情報の保護に関する法律についてのガイドライン」に関する Q&A](https://www.ppc.go.jp/personalinfo/faq/APPI_QA/)：従業者のモニタリングの留意点（目的の特定、規程、周知、責任者）を含む。該当する問いの番号と本システムへの当てはめは**法務の確認待ち**（L5）。
- e-Gov 法令検索, [外国為替及び外国貿易法](https://laws.e-gov.go.jp/law/324AC0000000228)：暗号の機能を持つ貨物・技術の輸出の管理。該非の判定は L6。
- e-Gov 法令検索, [行政手続における特定の個人を識別するための番号の利用等に関する法律](https://laws.e-gov.go.jp/law/425AC0000000027)：特定個人情報の収集・保管の制限（第 20 条）。DLP の一致の記録への当てはめは L9。
- ISMAP, [政府情報システムのためのセキュリティ評価制度](https://www.ismap.go.jp/)：L7（後の Epic）。
