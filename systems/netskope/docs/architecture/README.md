# Architecture: Netskope

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。データモデルの正本は [data-model.md](data-model.md)、品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材は、2 つの面に分かれる。**データプレーン**は東京と大阪の PoP で社員の通信を受けて調べる部分、**コントロールプレーン**は AWS 東京で管理画面・ポリシー・ID・ログを持つ部分である。データプレーンは、コントロールプレーンが止まっても動き続ける（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部システムの関係。中身の部品は 1.2 節に描く。

```mermaid
flowchart TB
    emp["顧客の社員<br/>会社の端末・事務所・自宅"]
    adm["テナントの管理者<br/>情報システム部・セキュリティ"]
    ops["本システムの運用者<br/>Ops・サポート"]
    sys["本システム<br/>PoP（東京・大阪）とコントロールプレーン"]
    net["インターネットと SaaS"]
    idp["テナントの IdP<br/>SAML・OIDC・SCIM"]
    mdm["端末の管理の仕組み（MDM）<br/>クライアントと CA の配布"]
    prov["検査の提供者<br/>マルウェア、URL の分類、脅威情報、ML"]
    siem["テナントの SIEM"]

    emp -->|"通信（クライアント・PAC）"| sys
    sys -->|"検査後に送り出す"| net
    adm --> sys
    ops --> sys
    idp --> sys
    mdm --> emp
    sys <--> prov
    sys --> siem
```

### 1.2 コンテナ

主要なコンテナと、その間の呼び出し。PoP の中の機器の構成と、大阪の DR は pop-and-network と infrastructure の領域で描く。

```mermaid
flowchart TB
    dev["端末<br/>クライアント・PAC・明示型プロキシ"]
    gslb["gslb<br/>PoP の候補と健康"]
    net["インターネットと SaaS"]

    subgraph pop["PoP（東京・大阪。自前のサーバー）"]
        tgw["tunnel-gw<br/>HTTP/3・HTTP/2 の終端、明示型プロキシ"]
        proxy["inline-proxy（Rust）<br/>復号、識別、判定、DLP"]
        keys["pop-keyservice＋HSM<br/>テナントの CA、リーフ証明書"]
        scan["scan-broker<br/>マルウェアの検査エンジン"]
        agent["pop-agent<br/>バンドルの取得と署名の検査"]
        spool["log-spool<br/>マスクしてローカルにためる"]
    end

    subgraph cp["コントロールプレーン（AWS 東京、DR は大阪）"]
        api["admin-api・管理画面<br/>ポリシー、設定、監査"]
        pol["policy-service<br/>翻訳、署名、配布"]
        ids["identity-sync<br/>IdP、SCIM、端末証明書"]
        cat["catalog-service<br/>アプリのカタログ、URL の分類"]
        logs["ログの流れ<br/>MSK、保管、検索、siem-export"]
        db[("Aurora<br/>テナント、ポリシー、利用者")]
    end

    signer["bundle-signer<br/>バンドル署名の境界（別のアカウント）"]

    dev --> gslb
    dev --> tgw --> proxy
    proxy --> keys
    proxy --> scan
    proxy --> net
    proxy --> spool --> logs
    agent --> proxy
    pol --> signer
    ids --> signer
    pol --> agent
    cat --> pol
    ids --> pol
    api --> db
    pol --> db
    ids --> db
```

| コンテナ | 責務 |
| --- | --- |
| 端末のクライアント（`<brand>-client`） | TCP の 80・443 の接続を捕まえ、フローとして PoP に運ぶ。PoP の選択と切り替え、例外リスト、端末証明書、端末の状態報告（[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)、[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| `gslb` | 送信元の位置と PoP の健康から、PoP の候補を返す。コントロールプレーンと別に、両方の PoP で動く |
| `tunnel-gw` | HTTP/3 と HTTP/2 のフローの終端、端末証明書の検証とテナントの決定、明示型プロキシと PAC の入口、利用者の認証への転送 |
| `inline-proxy` | TLS の終端と復号の判断、HTTP のトランザクションの組み立て、アプリと操作の識別、ポリシーの判定、DLP の照合、検査の依頼、送信先への接続と証明書の検証、ブロック画面と注意の画面、イベントの記録（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)） |
| `pop-keyservice`＋HSM | テナントごとの発行 CA の鍵（HSM の中）、リーフ証明書の作成とキャッシュ（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| `scan-broker` | 検査の依頼を提供者のアダプターに振り分け、自前の判定に直す。提供者の SDK は別のプロセス（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)） |
| `pop-agent` | ポリシーバンドル・カタログのバンドル・ID の差分を取りに行き、署名を検証して `inline-proxy` に入れ替えさせる。現在のバンドルの ID を報告する（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)） |
| `log-spool` | イベントをマスクしてからローカルディスクに 24 時間ためて、コントロールプレーンへ送る（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |
| `admin-api`・管理画面 | テナントの管理者の入口。ポリシーの下書きと公開、テスト用判定、シャドー評価結果、設定（障害時プロファイル、復号しない規則、送信元 IP、CA）、監査ログ |
| `policy-service` | ポリシーのバージョンを PoP 向けのバンドルに翻訳し、`bundle-signer` に署名させて配る。全 PoP の適用を表示する |
| `bundle-signer` | 別の AWS アカウント（`signing-prod`）の署名の境界。バンドルの種類ごとの根拠（テナントの管理者の再認証、本システムの 2 人の承認、outbox の出どころ）を確認してから署名し、連番を付ける（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)、[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)） |
| `identity-sync` | SAML・OIDC のログイン（Auth0 の企業の接続の形）、SCIM の受け口、端末証明書の発行と失効（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| `catalog-service` | アプリのカタログと署名、URL の分類と脅威情報の供給をバンドルにする。公開は人の承認（[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)、[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| ログの流れ | MSK、`log-processor`、列指向形式の保管（S3）と索引、`log-query`（検索）、`siem-export`、アラート、事後検査の Worker（DLP のコピー、ML） |
| Aurora | テナント、ポリシーのバージョン、利用者とグループ、端末、設定、監査ログ。FORCE RLS |

原則は 5 つ。

- **データプレーンはコントロールプレーンに問い合わせない。** 通信の 1 件ごとの判定は、PoP の中のメモリだけで行う。コントロールプレーンの障害でポリシーの適用は変わらない（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)、[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。
- **障害時のフェイルオープン・クローズは、決定表だけが決める。** 部品のコードは障害を報告するだけで、通すか止めるかを決めない（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。
- **テナントは接続の最初に決め、型で運ぶ。** 鍵、ポリシー、索引、ログは、すべてテナントの型を通して引く（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- **復号しないと決めたものは、復号する前に決める。** 復号しない規則は ClientHello の段階で適用する（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。
- **記録はマスクしてから外に出す。** マスクする前の値は PoP の外に出さない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。

### 1.3 主要な流れ

**A. 個人の Dropbox へのアップロードを止める**

営業部の社員が、自宅から会社の端末で、マイナンバーを含む表を個人の Dropbox にアップロードしようとする。テナントの規則は「承認していないインスタンスへのアップロードで、マイナンバーのプロファイルに当たれば止める。会社のインスタンスは許す」。

```mermaid
sequenceDiagram
    participant C as クライアント
    participant G as tunnel-gw
    participant P as inline-proxy
    participant K as pop-keyservice
    participant D as Dropbox

    C->>G: フローを開く（端末証明書、宛先、名前）
    G->>P: 接続（TenantContext、利用者、端末の状態）
    P->>P: 復号しない規則を確認する（当たらない）
    P->>K: リーフ証明書（テナント、名前）
    K-->>P: キャッシュから返す
    P->>D: 送信先へ TLS、証明書を検証する
    C->>P: POST アップロード（ヘッダー）
    P->>P: アプリと操作とインスタンスを見分ける（個人のインスタンス）
    P->>P: ヘッダーの段階の判定。DLP の規則が候補に残る
    C->>P: 本文（8 MiB の xlsx）
    P->>P: 文字を取り出し、マイナンバーの型を照合する（一致 120 件）
    P-->>C: ブロック画面（規則の名前、問い合わせ先）
    P->>P: DLP のインシデントを記録（一致の文字は記録しない）
```

1. 本文は流しながら照合し、送信先へは最後の部分を持ったまま待たせる。止めると決めたら、送信先への接続を切り、利用者にブロック画面を返す（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）。
2. 同じ操作が会社のインスタンス（テナントが登録したチームの ID）なら、規則に当たらず通る。インスタンスの見分けは、アプリの署名がリクエストから取り出したチームの ID による（[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)）。
3. 本文が 20 MiB を超えれば、規則の `on_oversize` の指定（既定は承認していない送信先へは止める）に従う。検査が時間切れなら [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表に従う。

**B. ポリシーの公開と配布**

```mermaid
sequenceDiagram
    participant A as テナントの管理者
    participant API as admin-api
    participant PS as policy-service
    participant BS as bundle-signer（署名の境界）
    participant AG as pop-agent（各 PoP）
    participant P as inline-proxy

    A->>API: 下書きを公開する（シャドー評価結果を確認した後、IdP で再認証）
    API->>PS: 新しいバージョン（テナント、バージョン番号、再認証の応答）
    PS->>PS: バンドルに翻訳し、policy-ref との比較の検査を通す
    PS->>BS: バージョンの内容、バンドル、再認証の応答
    BS->>BS: 応答を確認し、翻訳し直して一致を確認し、連番を付けて署名する
    BS-->>PS: 署名したバンドル（コンテンツハッシュが ID）
    PS-->>AG: 新しいバンドルの ID と連番を通知する
    AG->>PS: バンドルを取りに行く（専用線の上の HTTPS）
    AG->>AG: 署名、テナント、連番の巻き戻しを確認する
    AG->>P: バンドルを入れ替える（新しい接続とトランザクションから効く）
    AG-->>PS: 現在のバンドルの ID を報告する
    PS-->>API: 全 PoP の適用（p99 60 秒）
```

1. 署名が合わない・連番が今以下のバンドルは読み込まず、前のバンドルでポリシーの適用を続け、Ops に通知する。署名の根拠と連番は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) にある。
2. 段階的な適用は、バンドルの中に「新しいバージョンを適用する組」を持たせて行う。全員に広げるのは次の公開である。

**C. PoP の停止とクライアントの切り替え**

```mermaid
sequenceDiagram
    participant C as クライアント
    participant GS as gslb
    participant T as PoP 東京
    participant O as PoP 大阪

    C->>GS: 候補を問い合わせる
    GS-->>C: 東京、大阪
    C->>T: 遅れを測る（4ms）
    C->>O: 遅れを測る（11ms）
    C->>T: フローを開く（HTTP/3）
    T--xC: PoP の停止（フローが切れる）
    C->>O: 次の候補へ移る（p95 10 秒）
    O-->>C: フローを開けた
    Note over C,O: どの PoP にも届かないときは、障害時プロファイルに従う
```

1. 東京の PoP が出て行ってほしい（drain）を通知したときは、新しいフローから大阪へ移し、既存のフローは終わるまで東京に残す（予定の作業）。
2. どの PoP にも届かないとき、`balanced` と `availability_first` は直接に通す。`security_first` は例外リストだけを通す（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| ネットワークの大きさ | NewEdge は 120 以上のデータセンター・80 以上の地域。どのデータセンターも全機能を持つ | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf) |
| 日本の場所 | 全機能のデータセンターの地図に TOKYO と OSAKA-KOBE がある（各都市の数は書かれていない） | 同上 |
| 処理の形 | bare metal の上の single-pass の処理、1 つのポリシーでの検査 | 同上 |
| 機器の持ち方 | 日本に現地の法人があり、機器とデータセンターの契約を持つ | 同上 |
| トンネル | TCP/443 の TLS と UDP/443 の DTLS | [Netskope Client Network Configuration](https://docs.netskope.com/en/netskope-client-network-configuration) |
| PoP の選び方 | GSLB の API が送信元の IP の位置から近いデータセンターを既定で 10 返し、クライアントが RTT を測って選ぶ。GSLB に届かなければ DNS over HTTPS、次に端末の DNS | 同上 |
| Fail Close | トンネルを張れないときに止める。ドメイン・IP・証明書ピンニングの例外は通し、分類の例外は止める。事務所の内外で別に設定できる。RFC 1918 は既定で外す | [Creating a Steering Configuration](https://docs.netskope.com/en/creating-a-steering-configuration) |
| 証明書を固定したアプリ | 既定で検査の経路から外す。管理者が独自のアプリを作り、例外に追加できる | [Certificate Pinned Applications](https://docs.netskope.com/en/certificate-pinned-applications)（統合で本文を確認した） |
| アプリの評価 | 0〜100 の点数と 5 つの段（Poor、Low、Medium、High、Excellent。Cloud Confidence Index） | [Cloud Confidence Index](https://docs.netskope.com/en/cloud-confidence-index/)（統合で本文を確認した） |
| 専用送信元 IP | データセンターごとに顧客専用の IP を割り当てる。テナントに固有の固定の IP で、日本を含む地域ごとのライセンスがある。データセンターあたりの数は**未検証** | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)、[Dedicated Egress IP のデータシート（2024-11）](https://www.netskope.com/wp-content/uploads/2023/01/2024-11-Dedicated-Egress-IPs-DS-617-5.pdf)（統合で本文を確認した） |
| プロキシの実装、言語、CA の鍵の保管、ポリシーの評価方式、障害時の部品ごとの振る舞い（Fail Close の外） | 公式資料で確認できなかった | **未検証** |
| 遅れと可用性の SLA の値 | 検索結果の要約に、インラインのサービスの可用性 99.999%、処理の遅れが復号したトランザクション 50ms 未満・復号しないトランザクション 10ms 未満（月の 95 パーセンタイル）の記述がある。ページの本文は取り出せず（スクリプトで描くページ）、契約の文書も確認できなかった | [NewEdge のページ](https://www.netskope.com/netskope-one/newedge)、[2021-09 の発表](https://www.netskope.com/press-releases/netskope-sets-new-industry-benchmarks-for-cloud-security-performance)。値は**未検証**（[pop-and-network.md](pop-and-network.md) の 3 節） |

いずれも 2026-12-21 に確認。この設計は振る舞いを参考にするが、本家のコード・データ・カタログ・ライブラリは使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| トンネル | 独自の枠を TLS・DTLS の上に載せる（枠の形は**未検証**） | HTTP/3 の上の接続ごとのフロー、HTTP/2 への戻り | 公開の標準だけで作る（[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)） |
| 障害時 | クライアントの Fail Close の設定（部品ごとの振る舞いは**未検証**） | 部品 × トラフィックの種類の決定表と 3 つの型 | 障害時の振る舞いを事前に説明できる形にする（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| 規模 | 120 以上のデータセンター | S1 は東京と大阪の 2 つ | MVP の範囲（intent） |
| アプリのカタログ | 数万のアプリと独自の点数 | 自前のカタログ（S1 は約 300）と公開した式の点数 | 本家のカタログを使えない（リポジトリ共通の ADR-0007）。理由を顧客が確認できる（[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)） |
| QUIC | **未検証** | S1 は復号せず、TCP に戻させる | 復号の仕組みを TCP に絞る（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| 名前 | 本家の名前を含むドメインとクライアント | `<brand>-client`、`gateway-<pop>.<brand>.<domain>` | リポジトリ共通の ADR-0006 |
| 遅れの測り直し（クライアント） | セッションの間に測り直さない（**未検証**） | ネットワークの変化のたび、1 時間ごと、切り替え後に測り直す | 近い PoP が戻ったら戻す（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)、[steering-and-client.md](steering-and-client.md) の 3 節） |
| GSLB に届かないとき | DNS over HTTPS、次に端末の DNS | 前回の候補の一覧、次に PoP の固定の名前を DNS で引く | [ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md) |
| CA の秘密鍵の取り込み | 顧客の CA の秘密鍵を取り込める | 受けない。本システムのルートか CSR だけ | 顧客の社内のルート鍵の漏れの範囲を広げない（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、[tls-interception.md](tls-interception.md) の 3 節） |
| 既定の CA | 本家の共通のルートと中間の CA | テナントごとのルートか、テナントの PKI の CSR | 1 つの鍵の漏れを 1 つのテナントに閉じる（ADR-0005） |
| 顧客側の HSM | KMIP で顧客の HSM が署名する形がある | 持たない（後の Epic でも受けない。P19。2026-12-23 に PM が決定） | データプレーンは外に問い合わせない（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| DLP の規則の勝ち方 | DLP の「Alert and Continue」がある | 1 つの一覧で最初に当たった規則が勝つ | 結果を予想できる形に揃える（[ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md)） |
| 当たらないときの既定 | 既定で許す | テナントが選ぶ（既定は許して記録） | [ADR-0006](../decisions/0006-policy-model-and-compilation.md) |
| 公開の形 | **未検証** | シャドー評価と段階的な適用をバージョンの状態として持ち、公開に管理者の再認証を求める | [ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md)、[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) |
| URL の分類のデータ | 独自の ML のエンジンの分類 | 提供者の供給を自前の体系に変換する | 本家のデータを使えない。提供者を入れ替えられる（[ADR-0040](../decisions/0040-url-category-taxonomy-and-bundle.md)） |
| クラウドのサンドボックス | 上位のライセンスで持つ | S1 は持たない | ファイルを外へ送らない（法務の L4。[ADR-0043](../decisions/0043-provider-query-data-minimization.md)） |
| 大きなファイルのマルウェア検査 | 16〜400 MB から選ぶ（**未検証**） | 100 MiB の固定、超えたら `malware.on_oversize` | [ADR-0042](../decisions/0042-malware-scan-flow-and-buffering.md) |
| アプリの点数の式 | CSA の指針から取った基準、0〜100 | 9 つの公開の属性の重みの和、0〜100。未確認は 0 点 | 式と出典を顧客が確認できる（[ADR-0044](../decisions/0044-app-risk-score-formula.md)） |
| 操作の見分け | 本文の扱いは**未検証** | 操作とインスタンスは URL とヘッダーだけで決める | 2 つの段階の判定を守る（[ADR-0045](../decisions/0045-app-signature-format-and-header-stage.md)） |
| 完全一致の索引 | 各項目を SHA-256 にして上げる | テナントの鍵の HMAC-SHA256（先頭 64 ビット）をテナント側で作る | 値の数の少ない列の総当たりを防ぐ（[ADR-0049](../decisions/0049-edm-and-fingerprint-index.md)） |
| 暗号化したファイル | **未検証** | 規則の `dlp.on_unscannable` で扱う（既定は承認していない送信先へ止める） | 何も知らせずに通さない（[ADR-0050](../decisions/0050-text-extraction-worker-and-unscannable.md)） |
| 明示型プロキシの利用者 | 送信元の IP の結び付けが既定で有効 | 既定で無効。Cookie だけで結ぶ | 事務所の NAT での取り違えを避ける（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)） |
| トランザクション（page）の検索の期間 | 30 日（Transaction）・90 日（Page などの多く） | 30 日（P22） | 1 日 10 億件の費用と、記録を短く持つ方針（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の 3 節） |
| 書き出しの方式 | 顧客のバケットへの流し出し | それに加え、HTTPS の送り込みと syslog を直接に持つ | SIEM のない中小の顧客と、日本で多い syslog の受け口のため（[ADR-0057](../decisions/0057-siem-export-delivery.md)） |

## 2. 規模の段階

| 段階 | テナント | 保護する利用者 | 通る量 | 最大の流量 | HTTP のトランザクション | イベント | PoP | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 30 | 5 万（端末 6 万） | 1 PB/月 | 25 Gbps（全体） | 平均 2.7 万件/秒（業務時間）、最大 7 万件/秒 | 10 億件/日 | 東京、大阪 | どちらの PoP も全体の最大を 1 つで受ける。コントロールプレーンは AWS 東京、DR は大阪。PoP と AWS は専用線 |
| S2 | 300 | 50 万 | 10 PB/月 | 250 Gbps | 最大 70 万件/秒 | 100 億件/日 | 国内 4、シンガポール、米国の西海岸 | 海外の PoP（法務の L4・L6）。大きなテナントの専用の組。ZTNA と API の CASB を追加する |
| S3 | 2,000 | 300 万 | 60 PB/月 | 1.5 Tbps | 最大 400 万件/秒 | 600 億件/日 | 15 | エニーキャストの入口。ログの保管をセルに分ける（[Datadog の ADR-0003](../../../datadog/docs/decisions/0003-tenancy-cells-and-isolation.md) の形） |

- 数値は本システムの想定である。社員 1 人の通る量は月 20 GB と置いた（会議の音声と映像は例外リストで直接に出し、数えない）。業務時間（平日 9 時間 × 22 日）の平均は 1 人 約 0.22 Mbps、5 万人で約 11 Gbps。最大は平均の 2.3 倍（朝と昼の後のピーク）で 25 Gbps と置いた。`traffic-profile-poc` で、最初の顧客の通信の種類から直す。OS と Office の大きな更新を 6 万台が同じ日に受けると、4 時間で平均 約 33 Gbps になり、この最大を超える（[capacity.md](capacity.md) の 4 節）。テナントの MDM で 5 日以上に分けてもらい、例外と容量の追加はしない（[intent.md](../intent.md) の P30。2026-12-23 に PM が決定）。本システムのクライアントの更新は、例外リストで PoP を通らない（[steering-and-client.md](steering-and-client.md) の DT-STEER-001 の 5）。
- HTTP のトランザクションは、1 件の平均の応答を 50 KB と置き、11 Gbps ÷ 400 kbit ≒ 2.7 万件/秒。最大は 7 万件/秒。新しい TLS の接続はトランザクションの約 3 割で、最大 2 万件/秒。リーフ証明書の作成（キャッシュの外れ）は最大 500 件/秒と見込む。
- イベントはトランザクションごとに 1 件として、業務時間の平均 2.7 万件/秒 × 9 時間 ≒ 8.7 億件に、時間外を足して 1 日 10 億件。1 件 約 1 KB で 1 日 約 1 TB、圧縮で約 150 GB。
- 同時のフロー（トンネルの接続）は、端末 6 万のうち業務時間に約 4 万。
- ポリシーの規則は 1 テナント 2,000 まで、グループは 1 万まで（S1）。

### 2.1 費用モデル

保護する利用者 1 人の月の原価を次の和で見る。単価と内訳の正本は [capacity.md](capacity.md) の 8 節で、下の表はその要約である。

```
利用者あたりの月の原価 = PoP（機器の償却 ＋ ラックと電源 ＋ 回線と peering ＋ HSM）÷ 利用者数
                      ＋ 専用線（PoP と AWS）÷ 利用者数
                      ＋ コントロールプレーン（Fargate、Aurora、MSK）÷ 利用者数
                      ＋ ログ（取り込み、索引、30〜90 日の検索、1 年の保管）× 利用者あたりのイベント
                      ＋ 検査の提供者の料金（マルウェアの検査、URL の分類、脅威情報、ML）
                      ＋ サポートと運用の人の時間
固定の原価 = 2 つの PoP の最小構成（全体の最大を 1 つで受ける）＋ HSM の組 ＋ 外部の監査とペンテスト
```

| 部品（S1） | 月の見込み（USD） | 備考 |
| --- | --- | --- |
| PoP 2 つ（機器の償却 48 か月、ラック 4 本ずつ、回線 25 Gbps の契約、peering、スクラビングサービスの待機、HSM） | 約 6.6 万 | 1 つ 約 3.3 万（capacity.md の 8 節の内訳）。単価は**未検証**（`pop-cost-poc`） |
| 専用線（PoP と AWS 東京、各 10 Gbps を 2 本） | 約 0.5 万 | **未検証** |
| コントロールプレーン（Fargate、Aurora、MSK） | 約 1.5 万 | |
| ログ（1 日 10 億件、索引と 30〜90 日の検索、1 年の保管） | 約 2 万 | [Datadog の題材](../../../datadog/docs/architecture/README.md)の保管の形で見積もる |
| 検査の提供者 | 約 4 万 | 利用者あたり 0.8 USD と置いた。**未検証**（選定の後に入れる） |
| 合計 | 約 14.6 万（利用者 1 人 約 2.9 USD） | ±50%。K10 の目標は 3 USD 以下で、差は小さい。2 つの PoC の結果で計算し直す（P31） |

- 比較：同じ 1 PB/月をパブリッククラウド（AWS 東京）から送り出すと、データ転送の料金だけで月 約 8 万 USD になる見込み（公開の段階の料金からの概算。**未検証**）。PoP をコロケーションに置く理由である（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- 最も大きいのは、PoP の固定の原価（S1 では利用者が少なく割高）と検査の提供者の料金である。S2 で PoP あたりの利用者が増えると、利用者あたりの PoP の原価は下がる。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 追加遅延 | ヘッダーの段階までに PoP で加わる遅延 p99 20ms・p50 3ms（復号を含み、リーフ証明書がキャッシュにあるとき）。TLS のハンドシェイクの追加 p99 30ms | [ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)。`proxy-throughput-poc` で確認する |
| NFR-002 | 本文の検査 | 10 MiB 以下のアップロードの DLP の内側の検査 p95 500ms、20 MiB で p99 2 秒。PoP が本文の最後のバイトを受けてから本文の段階の判定までを測る（流しながらの照合は受け取りと重なるので数えない） | [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、[dlp.md](dlp.md) の 2 節、[observability.md](observability.md) の SLI |
| NFR-003 | ポリシー | ヘッダーの段階の判定 p99 200µs。公開から全 PoP での適用まで p99 60 秒 | [ADR-0006](../decisions/0006-policy-model-and-compilation.md) |
| NFR-004 | 可用性 | データプレーン（どれかの PoP で受けられる）月間 99.99%。1 つの PoP 月間 99.9%。管理画面 月間 99.9%。ログの検索 月間 99.5%。予定の作業（drain での移行）は数えない | 本家の SLA の値（99.999% の記述）は**未検証**（1.4 節）。本システムは自前の PoP 2 つで 99.99% を目標にする |
| NFR-005 | PoP の切り替え | PoP の停止から別の PoP のフローを開くまで p95 10 秒・p99 30 秒 | [ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md) |
| NFR-006 | 障害時の振る舞い | 決定表と違う振る舞い 0。コントロールプレーンの障害でポリシーの適用が変わった件数 0 | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) |
| NFR-007 | テナント分離 | 別のテナントのポリシー・リーフ証明書・DLP の索引・イベントが使われた・見えた件数 0 | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| NFR-008 | 鍵 | CA の秘密鍵の HSM の外の平文 0。CA の鍵の取り出しの操作 0 | [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md) |
| NFR-009 | 復号しない規則 | 復号しない規則に当たる通信を復号した件数 0 | [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)。法務の L2 |
| NFR-010 | ログ | PoP が書き込み数と保管数の差 0.01% 以下（日ごと）。PoP から検索できるまで p95 2 分。SIEM への書き出し p95 5 分 | [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) |
| NFR-011 | 個人データ | マスキングの規則に反する値（クエリ文字列、一致した部分の文字、氏名とメールアドレス）がイベント・検索・書き出しに出た件数 0 | [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) |
| NFR-012 | ID の取り消し | SCIM の無効化から、端末証明書の失効と PoP の判定への反映まで p95 5 分 | [ADR-0012](../decisions/0012-identity-federation-and-user-binding.md) |
| NFR-013 | ノイジーネイバー | 1 テナントの平常時の 10 倍の負荷で、他のテナントの追加遅延の p99 の悪化 10% 以内 | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| NFR-014 | データの所在 | S1 のイベント・DLP のコピー・検査のコピーを日本国外に保存した件数 0 | [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)。法務の L4 |
| NFR-015 | 識別 | 上位 50 アプリのアップロードとログインの見分けの正しさ 99%（監視の合成のアカウント） | [ADR-0010](../decisions/0010-saas-app-and-activity-identification.md) |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 言語（コントロールプレーン） | TypeScript（Hono＋Zod）。ドメインごとのパッケージを持つ 1 つのコードベース | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 題材をまたいで、エージェントと人が同じツールで検証できる |
| 言語（データプレーン） | Rust。`inline-proxy`、`tunnel-gw`、`pop-keyservice`、`pop-agent`、`log-spool`。判定は純粋な crate（`policy-eval`、`app-id`、`dlp-match`、`failure-mode`） | GC の停止がなく遅れの裾を抑えられる。メモリの安全でテナント間の漏れの種類を減らす（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)） | コンパイルが遅く往復が増える。代わりに判定を I/O のない crate に閉じ、プロパティベーステストと参照実装で誤りを機械で落とす。`unsafe` を禁止して、エージェントが危ない近道を取れないようにする |
| データプレーンの土台 | `tokio`、`hyper`・`h2`、`rustls`、`quinn`（HTTP/3）、`aho-corasick`・`regex` | 汎用部品。核（復号の判断、判定、検査の段階）は自作（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)） | 学習データが多い crate で、例と文書が多い |
| PoP の置き場所 | 東京と大阪のコロケーション、自前のサーバー、自前の AS と IP のブロック、HSM | データ転送の費用、専用の IP、peering（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 機器の設定は Ansible と宣言の構成で書き、差分をレビューできるようにする（変更の適用は人。[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| クライアント | Windows（ネットワークのドライバの層）、macOS（Network Extension）。共通の部分は Rust | OS の通信を捕まえる仕組みは OS ごと（steering-and-client の領域） | 共通の部分を Rust の 1 つの crate にし、OS の部分を薄くする。`client-sim` で OS なしで試せる |
| DB | Aurora PostgreSQL 18。FORCE RLS と `SET LOCAL`、UUIDv7、transactional outbox | 他の題材と同じ | テナントの取り違えを DB が落とす |
| ログ | MSK → `log-processor` → S3 の列の形と索引（Datadog の題材の設計） | 1 日 10 億件の取り込みと検索（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） | Datadog の題材の設計と試験の型を使い回せる |
| 契約 | Protocol Buffers（バンドル、イベント、PoP の設定）。バンドルの評価の crate を WebAssembly にして管理画面のテスト用判定でも使う | 判定の食い違いをなくす（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)） | 型が両方の言語で生成され、契約の破りをコンパイルで落とす |
| 検査の提供者 | マルウェアの検査の SDK 2 つ、URL の分類と脅威情報の供給、ML の分類器。どれもアダプターの後ろ | [ADR-0009](../decisions/0009-inspection-engines-boundary.md) | `scan-sim` で提供者なしにエンドツーエンドで試せる |
| エッジ（コントロールプレーン） | CloudFront、AWS WAF | 他の題材と同じ | 同上 |
| IaC | Terraform（AWS）、Ansible と宣言の構成（PoP） | infrastructure の領域 | 差分をレビューできる |
| 可観測性 | OpenTelemetry → CloudWatch・AMP・Managed Grafana。PoP の計測は専用線で送る | observability の領域 | 同上 |
| フラグ | AWS AppConfig（`release.*`、`ops.*`、`legal.*`） | 他の題材と同じ | 同上 |
| テスト | Vitest・fast-check、Rust の proptest と cargo-fuzz、参照実装（`policy-ref`、`dlp-ref`）、`client-sim`・`scan-sim`・`saas-sim`（合成の SaaS）、実際のブラウザでの互換性テスト（Playwright）、TLS と HTTP の異常系のテスト、負荷の生成器 | [quality.md](../quality.md) | 正しさを、実装と別の参照・モデル・異常系のテストで確認する |

## 5. 主な決定

どれも `proposed`（2026-12-21。人の承認を待つ）。0001〜0013 は最初の設計の起票で、下の表に置く。領域ごとの ADR（0014〜0078）は 7 節の番号の範囲で起票し、一覧は [decisions/README.md](../decisions/README.md) にある。範囲の空きは 0052（dlp）で、次にその領域で起票するときに使う。0036 はデータモデル工程で使った（[ADR-0036](../decisions/0036-policy-version-content-snapshots-referenced-objects.md)）。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | コントロールプレーンは共通の基盤（AWS 東京、TypeScript、Aurora）を引き継ぎ、データプレーンは東京と大阪のコロケーションの自前のサーバーに Rust で置く |
| [0002](../decisions/0002-data-plane-proxy-in-rust.md) | インラインのプロキシは Rust で自作し、汎用の crate だけを使う。Envoy・nginx などを土台にしない。判定は純粋な crate に分ける |
| [0003](../decisions/0003-steering-tunnel-and-pop-selection.md) | 端末の TCP の接続を HTTP/3 の上のフローで運び、HTTP/2 に戻る。GSLB の候補から遅れで PoP を選ぶ。PAC と明示型プロキシ、テナント専用送信元 IP |
| [0004](../decisions/0004-fail-open-and-fail-closed.md) | 障害時のフェイルオープン・クローズを、部品 × トラフィックの種類の決定表と 3 つの型（`availability_first`・`balanced`・`security_first`）で決める。コントロールプレーンの障害でポリシーの適用を変えない。ログの障害で止めるのは、検査せずに通す記録を書けない通信だけ |
| [0005](../decisions/0005-tls-interception-and-tenant-ca.md) | テナントごとの発行 CA の鍵を PoP の HSM に閉じ、リーフ証明書を PoP で作ってためる。復号しない規則を接続の最初に適用する。S1 は QUIC を復号しない |
| [0006](../decisions/0006-policy-model-and-compilation.md) | 6 つの軸の順序付きの規則の一覧を、PoP 向けの署名付きのバンドルに翻訳して配る。ヘッダーの段階と本文の段階、シャドー評価、段階的な適用 |
| [0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) | 共有のプロキシで、テナントを接続の最初に決めて型で運び、鍵・キャッシュ・索引・ログを分け、リソースの上限と公平な待ちでノイジーネイバーを抑える |
| [0008](../decisions/0008-dlp-inline-and-async-boundary.md) | DLP は 20 MiB・2 秒の上限内を軽い方法で内側で調べ、上限の外は規則の `on_oversize` で扱う。ML は事後検査だけ |
| [0009](../decisions/0009-inspection-engines-boundary.md) | マルウェアの検査・URL の分類・脅威情報・ML は提供者のアダプターの後ろに置き、判定と障害の扱いは自前で持つ |
| [0010](../decisions/0010-saas-app-and-activity-identification.md) | 自前のアプリのカタログと、データとして書いた署名で、アプリ・インスタンス・操作を見分ける。カタログのバンドルは人が公開する |
| [0011](../decisions/0011-event-logs-privacy-and-retention.md) | 記録する項目を種類ごとに決め、PoP でマスクしてから送る。保管は日本、SIEM へ少なくとも 1 回で出す |
| [0012](../decisions/0012-identity-federation-and-user-binding.md) | テナントの IdP と SCIM に任せ、端末ごとの証明書で通信を利用者に結ぶ。クライアントのない場合はプロキシの認証 |
| [0013](../decisions/0013-agent-boundaries.md) | AI エージェントを、本番のバンドル公開、CA の鍵、障害時プロファイル、テナントのログ、PoP の経路から外す |

リポジトリ共通の決定（開発プロセス、ブランチモデル、本家の名前・接頭辞を使わない規則の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)、本家の実装を核に使わない規則の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Auth0 | 企業の接続（SAML・OIDC）（[ADR-0017](../../../auth0/docs/decisions/0017-enterprise-connections.md)）、テナント分離（[ADR-0002](../../../auth0/docs/decisions/0002-tenancy-and-isolation.md)）、KMS の鍵の階層（[ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)）、ログの流し出し（[ADR-0044](../../../auth0/docs/decisions/0044-log-stream-delivery.md)）、運用者の期限付きの権限（[ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）、RFC からの異常系のテスト（[ADR-0053](../../../auth0/docs/decisions/0053-rfc9700-checklist-and-negative-tests.md)） |
| Datadog | ログの取り込みと保管と検索（[ADR-0002](../../../datadog/docs/decisions/0002-intake-log-on-msk.md)、[ADR-0005](../../../datadog/docs/decisions/0005-log-storage-columnar-with-bloom.md)、[ADR-0009](../../../datadog/docs/decisions/0009-retention-tiers-on-s3.md)）、送信前の個人データの伏せ（[ADR-0031](../../../datadog/docs/decisions/0031-pii-scrubbing-before-routing.md)）、SSO と SCIM（[ADR-0052](../../../datadog/docs/decisions/0052-identity-sso-scim-keys-and-audit-trail.md)） |
| Gmail | 機械で中身を読む選別と通信の秘密の整理（[ADR-0008](../../../gmail/docs/decisions/0008-spam-pipeline-boundary-and-secrecy.md)） |
| Dropbox | チームの SSO と SCIM（[ADR-0042](../../../dropbox/docs/decisions/0042-teams-sso-scim-and-plans.md)） |
| Coinbase | 外部の提供者をアダプターの後ろに置き、障害の既定を表で持つ形（[ADR-0011](../../../coinbase/docs/decisions/0011-external-providers-boundary.md)）、鍵を別のアカウントの境界に閉じる形（[ADR-0007](../../../coinbase/docs/decisions/0007-signing-service-and-key-custody.md)） |
| Workday | マイナンバーの扱いの形（[my-number-vault.md](../../../workday/docs/architecture/my-number-vault.md)）。DLP の一致の記録で参照する（法務の L9） |

## 6. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **CA の鍵の漏れ**：HSM の設定の誤り、PoP の機器の盗難、運用者の悪用で、テナントの CA の鍵が漏れると、そのテナントの全端末になりすませる。HSM の取り出せない設定、テナントごとの鍵、HSM の操作の 2 人の役割、毎日の記録の照合で抑える。漏れたときの CA の交換の手順を持つ（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、runbooks の `tenant-ca-compromise.md`）。
- **プロキシの欠陥によるテナントの漏れ**：同じプロセスにいる以上、論理の誤りで別のテナントのバンドルやリーフ証明書を使いうる。型、プロパティベーステスト、監視用テナントで抑える（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- **誤ったポリシーの全社への適用**：管理者の誤った規則が 60 秒で全社員に効き、業務を止めるか持ち出しを許す。シャドー評価、段階的な適用、1 回の操作での戻しで和らげる（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。
- **障害時の思いがけない振る舞い**：部品のコードが表の外で通す・止めるを決める。`failure-mode` の 1 か所と lint と障害注入で抑える（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。
- **SaaS の変更での見分けの誤り**：提供者の通信の種類が変わると、操作やインスタンスを見分けられず、止めるべきものが通る。当たらないリクエスト率の監視と、合成のアカウントの監視で早く見つける（[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)）。
- **互換性の問題**：復号で壊れるアプリ（証明書ピンニング、相互 TLS、独自の TLS の実装）、HTTP の奇妙な実装。復号しない規則と互換性テストのセットで抑えるが、顧客ごとの問い合わせは続く。
- **PoP の運用の重さ**：機器の故障、回線の障害、BGP の誤り。2 つの PoP がそれぞれ全体を受けられる大きさにし、drain の手順と、ネットワークの変更の 2 人の承認で抑える（infrastructure、pop-and-network の領域）。
- **法令の結論**：通信の秘密（L2）、従業員のモニタリング（L5）、マイナンバー（L9）の結論で、復号と記録の既定が変わりうる。既定を設定（テナントの設定と `legal.*`）で持ち、コードの書き直しを減らす。
- **提供者への依存**：検査エンジンと分類の供給の停止・終了。アダプターと、2 つの提供者の組み合わせと、決定表の既定で抑える（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)）。

### 残る未解決事項（2026-12-21）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L9） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| 利用者 1 人あたりの原価の計算し直し（P31） | `pop-cost-poc`（E2 の前）と `proxy-throughput-poc`（E4 の前）の結果を記録するとき |
| プロキシの 1 台あたりの性能 | E4 の前の `proxy-throughput-poc`（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)） |
| HSM の機種とリーフ証明書の作成の性能 | E5 の前の `tls-mint-poc`（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| コロケーション・回線・機器の単価 | E2 の前の `pop-cost-poc`（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 社員 1 人の通る量とトランザクションの形式 | E3 の `traffic-profile-poc`（2 節の数値を直す） |
| 検査の提供者と URL の分類の質 | E8 の前の `url-category-poc` |
| QUIC の復号、ECH の扱い | tls-interception の領域。HTTP/3 の利用が増えた段階 |
| 本家の振る舞いで未確認のもの（プロキシの実装、CA の鍵の保管、部品ごとの障害時の振る舞い、SLA の値） | 公式資料で確認できなかった。本システムの値を使う |

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

工程 2 で、下の表の 1 行ごとに 1 つの文書を書いた。領域の担当は、下の表の番号の範囲内で ADR を採番する（範囲外に出るときは、この表を先に更新する）。持ち主は、どれも Dev が書き、「レビュー」の列のロールが確認する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [steering-and-client.md](steering-and-client.md) | クライアントの通信の捕まえ方（OS ごと）、フローの形と HTTP/2 への戻り、例外リスト、キャプティブポータル、端末の登録と証明書の更新、端末の状態、クライアントの更新と配布、PAC と明示型プロキシ（法務の L6） | 0014–0018 | QA、Ops | E3 |
| [pop-and-network.md](pop-and-network.md) | PoP の機器の構成（プロキシ、検査、鍵、ログ）、PoP の中の負荷の分散、`gslb` と健康、drain、AS と IP のブロック、送信元 IP（共用と専用）、peering と回線、DDoS の保護、エニーキャスト（S3）（法務の L1） | 0019–0022 | Ops、セキュリティ | E2 |
| [inline-proxy.md](inline-proxy.md) | 接続の受け付け、HTTP/1.1・HTTP/2 の両側、トランザクションの組み立て、本文のストリーミングと待たせ方、送信先への接続とプール、ブロック画面と注意の画面、互換性の問題の扱い、リソースの上限 | 0023–0027 | QA | E4 |
| [tls-interception.md](tls-interception.md) | テナントの CA の作り方（ルートと CSR）、HSM の構成とコピー、リーフ証明書の作成とキャッシュと事前の作成、送信先の証明書検証と信頼リスト、復号しない規則、証明書ピンニング、相互 TLS、QUIC と ECH（法務の L2） | 0028–0031 | セキュリティ、QA、法務 | E5 |
| [policy-model-and-engine.md](policy-model-and-engine.md) | 規則のモデルと動作、2 つの段階の判定、バンドルの形式と翻訳、`policy-eval` と `policy-ref`、バンドルの署名と配布、遅れの予算、不明な利用者の規則 | 0032–0036 | QA | E6 |
| [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md) | 管理画面、下書きと公開とバージョン、テスト用判定、シャドー評価、段階的な適用とロールバック、管理者の役割、監査ログ、社員への通知画面と規程の雛形（法務の L5） | 0037–0039 | PM、QA、法務 | E7 |
| [url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) | URL の分類の体系と供給、テナントの上書き、脅威情報、マルウェアの検査の流れ、`scan-broker` と提供者のアダプター、結果のキャッシュ、提供者への送るもの（法務の L4） | 0040–0043 | QA、セキュリティ、法務 | E8 |
| [saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md) | アプリのカタログと属性、リスクの点数の式、署名の書き方と `app-id`、インスタンスの見分けと登録、テナント制限ヘッダー、署名の回帰の試験と公開、不一致率の監視（法務の L3） | 0044–0047 | QA、PM | E9 |
| [dlp.md](dlp.md) | プロファイルと型（マイナンバー、カード番号ほか）、辞書、完全一致と指紋の索引、文字の取り出し、上限と `on_oversize`、事後検査と ML、一致の記録とマスキング、誤検知の扱い（法務の L9） | 0048–0052 | QA、法務 | E10 |
| [identity-and-provisioning.md](identity-and-provisioning.md) | SAML・OIDC（Auth0 の引き継ぎ）、SCIM の受け口と差分の配布、無効化の反映、端末証明書の発行と失効、明示型プロキシの認証、管理者の break-glass | 0053–0055 | セキュリティ、QA | E11 |
| [event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) | イベントの種類と項目、マスキングの規則、`log-spool`、取り込みと保管と検索（Datadog の引き継ぎ）、保持、アラート、`siem-export` の方式、サポートの権限での参照（法務の L3・L5・L8） | 0056–0059 | QA、Ops、法務 | E12 |
| [tenant-isolation.md](tenant-isolation.md) | テナントの決定、`TenantContext`、鍵とキャッシュと索引の分け方、リソースの上限と公平な待ち、コントロールプレーンの RLS、大きなテナントの専用の組（S2）、監視用テナント | 0060–0062 | セキュリティ、QA | E13 |
| [availability-and-failure-modes.md](availability-and-failure-modes.md) | 決定表と 3 つの型と上書き、`failure-mode` の crate、部品ごとの障害の見つけ方、コントロールプレーンの障害時の古さの扱い、PoP の切り替え、`inspection_skipped` の記録と監視 | 0063–0065 | QA、Ops、PM | E14 |
| [regulatory-compliance-japan.md](regulatory-compliance-japan.md) | 電気通信事業法と通信の秘密（L1・L2）、個人情報と越境（L3・L4）、労務のモニタリングの境界（L5）、輸出管理（L6）、捜査機関の照会（L8）、番号法（L9）、`legal.*` の値の一覧 | 0066–0067 | 法務 | E15 |
| [security.md](security.md) | 脅威モデル（CA の鍵、PoP の機器、運用者、テナントの取り違え、クライアントの改ざん、プロキシの悪用）、アカウントとネットワークの分け方、運用者の期限付きの権限と監査、漏えいの対応、ISMAP（L7） | 0068–0070 | セキュリティ | E1、E16 |
| [observability.md](observability.md) | PoP とコントロールプレーンの計測、SLI（追加遅延、切り替え、適用の時間、欠落）、監視用端末と合成のアカウント、シークレットを含まない計測の型 | 0071–0072 | Ops | E1、E16 |
| [capacity.md](capacity.md) | 負荷モデル（朝のピーク、大きな更新の配布、攻撃の通信）、PoP の部品ごとの必要量、費用モデルと単価、負荷試験 | 0073 | Ops | E16 |
| [infrastructure.md](infrastructure.md) | コントロールプレーンの AWS のアカウントとネットワーク、PoP と AWS の専用線、バンドル署名の境界のアカウント、DR（大阪）、段階を上げる基準、海外の PoP（法務の L4・L6） | 0074–0076 | Ops、セキュリティ | E1、E16 |
| [delivery.md](delivery.md) | CI/CD、PoP への段階的なリリース方法（PoP ごと・サーバーごと・drain）、バンドルの公開手順、クライアントの段階的な配布、コントロールプレーンのデプロイ、フラグ | 0077–0078 | QA、Ops | E1、E16 |
| [data-model.md](data-model.md)・[data-model/](data-model/) | データモデルの正本（工程 4）。規約、表の一覧、ER 図、主な流れ、横断的な不変条件、Aurora の外の置き場所 | なし（各領域の ADR を参照する。0036 は policy-model-and-engine の範囲で起票した） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計工程ごとの「決定」の記録（工程 3 から） | なし | なし | なし |

- 範囲の空きは 5 節に書いた（0052）。次に採番する ADR は、各領域の範囲の空いた番号か、範囲を広げた後の番号である。
- 範囲を決めたときに、`decisions/` に 0014 以降の番号がないことを確認した（2026-12-21）。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E16 が MVP（S1）。各 Epic の品質の重点と合否基準は [quality.md](../quality.md) の 5 節にある。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS・Terraform・CI（TypeScript と Rust、参照実装とモデルの枠）、Aurora と RLS、outbox、フラグ、監査ログ、管理画面の骨格、バンドル署名の境界のアカウント |
| E2 | PoP とネットワーク：コロケーション、機器、AS と IP のブロック、回線と peering、専用線、`gslb`、送信元 IP、HSM の設置 |
| E3 | 経路制御とクライアント：Windows と macOS のクライアント、フローと戻り、PoP の選択と切り替え、例外リスト、PAC と明示型プロキシ、端末の状態 |
| E4 | インラインのプロキシ：接続、HTTP の両側、本文のストリーミング、ブロック画面、互換性テスト |
| E5 | TLS の復号：テナントの CA、HSM、リーフ証明書、送信先の検証、復号しない規則 |
| E6 | ポリシーエンジン：規則のモデル、バンドルの翻訳と署名と配布、`policy-eval`・`policy-ref` |
| E7 | 管理画面とポリシーのライフサイクル：下書きと公開、テスト用判定、シャドー評価、段階的な適用、役割、社員への通知 |
| E8 | URL の分類と脅威の防御：分類と脅威情報のバンドル、マルウェアの検査、`scan-broker` |
| E9 | SaaS のアプリの識別とインラインの CASB：カタログ、署名、インスタンス、操作の制御 |
| E10 | DLP：プロファイル、照合、完全一致と指紋、上限の扱い、事後検査 |
| E11 | ID と取り込み：SAML・OIDC、SCIM、端末証明書、明示型プロキシの認証 |
| E12 | イベントログ、アラート、SIEM：マスキング、取り込み、検索、保持、書き出し |
| E13 | テナント分離：`TenantContext`、リソースの上限、監視用テナント |
| E14 | 障害時の振る舞いと DR：決定表、型と上書き、障害注入、大阪の DR |
| E15 | 日本の法令の対応：法務の結論の反映、`legal.*`、規程の雛形、照会の手順 |
| E16 | 本番の準備と GA の判定：負荷試験、DR の訓練、外部のペンテスト、HSM の監査 |
| E17 以降（MVP の後） | 海外の PoP、ZTNA、API の CASB、QUIC の復号、ブラウザの隔離、クラウドのファイアウォール、SD-WAN、UEBA、ISMAP |
