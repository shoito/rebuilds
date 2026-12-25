# TLS interception: Netskope

TLS の復号の設計。テナントの CA の作り方（ルートと CSR）、HSM の構成とコピー、リーフ証明書の作成とキャッシュと事前の作成、送信先の証明書検証と信頼リスト、復号しない規則、証明書ピンニング、相互 TLS、QUIC と ECH を持つ。全体像は [README.md](README.md) にある。

| 対象 | 決定 |
| --- | --- |
| テナントごとの CA、鍵を HSM に閉じる、復号しない規則を接続の最初に適用する、S1 は QUIC を復号しない | [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md) |
| HSM の台数とテナントの分け方、テナントの CA の状態 | [ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) |
| リーフ証明書の中身、2 段のキャッシュ、事前の作成 | [ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) |
| 送信先の信頼リスト、失効の情報、テナントの私的な CA | [ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md) |
| 接続の名前の決め方、復号しない規則を適用する順序、ECH、相互 TLS | [ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md) |
| PoP のテナントのデータキーのラップの方法 | [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)（[tenant-isolation.md](tenant-isolation.md)） |

## 1. 範囲

この領域が持つもの：

- テナントの発行 CA の作成（本システムのルート、テナントの PKI での CSR）、配布の状態、交換、停止
- PoP の HSM の構成、鍵のコピー、HSM の操作の役割
- `pop-keyservice`：リーフ証明書の作成、2 段目のキャッシュ、事前の作成
- 送信先の証明書検証、信頼リストのバンドル（`trust bundle`）、失効の情報、テナントの私的な CA
- 接続の名前の決め方と、復号しない規則（証明書ピンニング、復号しない分類、テナントの指定、相互 TLS、互換）を適用する順序
- QUIC と ECH の扱い

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| TLS の後の HTTP、接続のステートマシン、ブロック画面 | [inline-proxy.md](inline-proxy.md) |
| `TenantContext` とテナントの決め方 | [tenant-isolation.md](tenant-isolation.md) |
| リーフ証明書を作れないときに通すか止めるか | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表） |
| 証明書を固定したアプリのカタログの中身、分類の体系 | saas-app-catalog-and-inline-casb、url-categories-and-threat-protection |
| 端末への CA の配布（MDM）、クライアントの QUIC の遮断 | steering-and-client |
| PoP の間の経路、HSM の設置場所 | pop-and-network |
| 復号と記録の法的な扱い（法務の L2） | regulatory-compliance-japan |
| CA の鍵の漏れの対応の手順 | [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md)、security |

## 2. 要件

| NFR | この領域に効くこと |
| --- | --- |
| NFR-001 | TLS のハンドシェイクの追加 p99 30ms。リーフ証明書がキャッシュにあるときの追加遅延 p99 20ms |
| NFR-007 | 別のテナントのリーフ証明書が使われた・見えた件数 0 |
| NFR-008 | CA の秘密鍵の HSM の外の平文 0。CA の鍵の取り出しの操作 0 |
| NFR-009 | 復号しない規則に当たる通信を復号した件数 0（法務の L2） |
| NFR-006 | コントロールプレーンの障害で、復号の振る舞い（信頼リスト、失効の情報、復号しない規則）が変わらない |

intent の守るべき振る舞いのうち、次の 3 つをこの領域が持つ。

- 復号しない規則に当たる通信を復号しない。規則は接続の最初に適用する。
- CA の秘密鍵を HSM の外に出さない。
- テナントをまたいで CA・リーフ証明書を使わない。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 発行 CA の選び方 | 既定は本家のルートと中間の CA（クライアントがルートを自動で入れる）。契約で、本家が出す CSR に顧客の CA が署名する形と、顧客の CA の連鎖と秘密鍵を取り込む形（BYOK）を選べる。顧客側の HSM（KMIP）で署名する形もある | [Certificates](https://docs.netskope.com/en/certificates)（2026-12-21） |
| CSR の鍵 | CSR の形では、鍵の方式と長さを変えられない。例は RSA 2048 | 同上 |
| 有効にできる証明書 | 復号に使える証明書の組は一度に 1 つ | 同上 |
| 信頼できない送信先 | 既定で、信頼できない証明書の送信先への接続を止める。顧客は信頼する CA を足せ、追加した CA はそのテナントにだけ効く。以前は全体の設定で許すしかなかった | 同上 |
| 復号の規則 | 動作は Do Not Decrypt と Decrypt。条件は送信元と送信先の場所、分類、ドメイン（SNI）、利用者とグループ、アプリ、入口の種類、OS。条件の間は「かつ」、条件の中は「いずれか」。規則は順序を持つ | [Add a Policy for SSL Decryption](https://docs.netskope.com/en/add-a-policy-for-ssl-decryption-2/)（2026-12-21） |
| 復号しない分類の既定 | 上のページには既定の分類が書かれていない | **未検証** |
| 証明書を固定したアプリ | 既定で検査の経路から外す。管理者が独自のアプリを追加できる | [architecture/README.md](README.md) の 1.4 節（本文は**未検証**） |
| QUIC | クライアントが、Windows と macOS の Chrome・Edge・Firefox の QUIC を止め、HTTPS に戻させる | Netskope Community の [A "QUIC" Primer](https://community.netskope.com/next-gen-swg-2/a-quic-primer-to-how-netskope-handles-the-quick-udp-internet-connections-protocol-928)（2026-12-21。2023 年の利用者の投稿で、公式文書ではない。**未検証**） |
| リーフ証明書の有効期間、CA の鍵の保管方式（顧客の HSM の形を除く）、失効の確認方法、ECH の扱い | 公式資料で確認できなかった | **未検証** |

**本家との意図した違い**（[README.md](README.md) の 1.4 節の表に統合で反映した）：

| 項目 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| CA の秘密鍵の取り込み | 顧客の CA の秘密鍵を取り込める（BYOK） | 受けない。本システムのルートか CSR だけ | 顧客の社内のルート鍵が本システムに来ると、漏れの範囲が顧客の社内のすべてに広がる（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| 既定の CA | 本家の共通のルートと中間の CA | テナントごとのルート（本システムが作る）か、テナントの PKI の CSR | 1 つの鍵の漏れを 1 つのテナントに閉じる（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| 顧客側の HSM | KMIP で顧客の HSM が署名する形がある | S1 では持たない | リーフ証明書の作成ごとに顧客のネットワークへ問い合わせることになり、[ADR-0001](../decisions/0001-platform-and-stack.md) の「データプレーンは外に問い合わせない」に反する（10 節） |

## 4. 設計

### 4.1 構成

PoP の中の部品と、コントロールプレーンの部品の関係。

```mermaid
flowchart LR
    proxy["inline-proxy<br/>1 段目のキャッシュ"]
    ks1["pop-keyservice 1<br/>2 段目のキャッシュ"]
    ks2["pop-keyservice 2"]
    hsm1["HSM 1"]
    hsm2["HSM 2"]
    other["もう一方の PoP の HSM 2 台"]
    agent["pop-agent<br/>trust bundle、バンドル"]
    cat["catalog-service<br/>信頼リスト、CRL"]
    api["admin-api<br/>CA の依頼、CSR"]

    proxy --> ks1
    proxy --> ks2
    ks1 --> hsm1
    ks1 --> hsm2
    ks2 --> hsm1
    ks2 --> hsm2
    hsm1 -.->|"鍵をラップしたままコピーする"| other
    cat --> agent --> proxy
    api --> ks1
```

- `pop-keyservice` は PoP に 2 つ置き、どちらも両方の HSM を使う（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)）。`inline-proxy` は、キャッシュのキー `(tenant_id, SAN の組のハッシュ)` のハッシュで 2 つに振り分け（2 段目に同じリーフ証明書を 2 つ持たない）、片方が止まればもう片方を使う。
- `pop-keyservice` の HSM の役割は、テナントの CA の鍵では「署名」だけ。決定（2026-12-23）：PoP のラップ用の鍵では「ラップ済みの鍵を開ける」だけの別の役割を使う（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)）（DOC-053）。鍵の作成・コピー・停止・廃棄は、人の 2 人の役割で HSM を操作する（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 信頼リストと失効の情報は `catalog-service` がバンドルにし、`pop-agent` が署名を検証して入れ替える（[ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md)）。

### 4.2 テナントの CA の状態

テナントの CA の世代ごとの状態。遷移の正本は DT-TLS-004 で、図はその要約である。

```mermaid
stateDiagram-v2
    [*] --> requested
    requested --> key_ready: HSM で鍵を作り 4 台にコピーした
    key_ready --> awaiting_signature: CSR の方式
    key_ready --> distributing: 本システムのルートの方式
    awaiting_signature --> distributing: 署名された証明書を受けた
    distributing --> active: テナントが配り終えたと宣言
    active --> rotating: 次の世代を配り始めた
    rotating --> retired: 次の世代が active になった
    retired --> [*]
```

DT-TLS-004（CA の世代の遷移）：

| 現在の状態 | 出来事 | 条件 | 次の状態 | 復号 |
| --- | --- | --- | --- | --- |
| `requested` | 鍵の作成 | 2 人の承認、4 台にコピーし終えた | `key_ready` | しない |
| `key_ready` | 方式 | CSR | `awaiting_signature` | しない |
| `key_ready` | 方式 | 本システムのルート | `distributing` | テナントが選んだ組だけ |
| `awaiting_signature` | 証明書の受け取り | 公開鍵が HSM の鍵と一致し、CA の制約（`basicConstraints` の CA、`pathLen` 0、鍵の用途）を満たす | `distributing` | テナントが選んだ組だけ |
| `awaiting_signature` | 証明書の受け取り | 上の外 | `awaiting_signature` | しない。管理画面に理由 |
| `distributing` | 配り終えた宣言 | テナントの管理者の操作 | `active` | する |
| `active` | 交換の開始 | 期限の 90 日前、または管理者の操作 | `rotating`（古い世代） | する（古い世代） |
| `rotating` | 次の世代が `active` | 疑いが残っていても進む | `retired` | 次の世代でする |
| `distributing`・`active`・`rotating` | 停止（漏れの疑い） | セキュリティの 1 人の操作 | 変わらない。疑いの行を 1 つ足す | しない（決定表の「リーフ証明書を作れない」） |
| 同上。疑いの行がある | 疑いを 1 つ晴らす | 2 人の承認。自分の事件の行だけ | 変わらない | 疑いが残っていれば、しない。1 つもなければ、上の行のとおり |

- **世代の進みと、漏れの疑いを、1 つの状態に重ねない。** 疑いは、事件 1 つに 1 行で `tenant_ca_suspicions` に持つ。鍵を使えるのは、疑いの行が 1 つも残っていない世代だけである。
- 疑いの行を追加すると、そのテナントの 1 段目と 2 段目のリーフ証明書を捨てる（[runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md)）。
- `retired` の鍵は HSM で使えない状態にし、調査の期間（90 日）の後に 2 人の操作で廃棄する。

> 2026-12-24 の注記：前は、停止を `suspended` という状態で持っていた。疑いが 2 件重なると、1 件が晴れただけで鍵が使えた。止めている間に次の世代へ移ると、戻した時に、使える世代が 2 つになる順番もあった（使い捨てのモデルで確認した）。

### 4.3 CA の作り方

テナントの管理者が CSR の方式を選んだときのフロー。

```mermaid
sequenceDiagram
    participant A as テナントの管理者
    participant API as admin-api
    participant O as HSM の役割の持ち主（2 人）
    participant K as pop-keyservice と HSM
    participant PKI as テナントの社内の PKI

    A->>API: CA の依頼（方式は CSR）
    API->>O: 鍵の作成依頼（テナント、世代）
    O->>K: 承認して鍵を作る（P-256、取り出せない、署名だけ）
    K->>K: 4 台にコピーする
    K-->>API: CSR（公開鍵と主体の名前）
    API-->>A: CSR を渡す
    A->>PKI: CSR に署名する
    PKI-->>A: 発行 CA の証明書と連鎖
    A->>API: 証明書を上げる
    API->>API: 公開鍵の一致と CA の制約を確認する
    API->>K: 証明書をバンドルで配る（distributing）
```

- 本システムのルートの方式では、CSR の代わりに、テナントごとのルート鍵も HSM で作り、ルートで発行 CA に署名する。ルート鍵はふだん使わない（発行 CA の交換の時だけ、2 人の操作で使う）。ルート証明書は 10 年、発行 CA は 2 年（本システムの値）。
- 主体の名前には `<Brand>` を使い、テナント名を入れる（例：`<Brand> Tenant Issuing CA - <tenant>`。[リポジトリ共通の ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)）。
- 鍵の作成依頼は、HSM の操作の時間（平日 10〜15 時。[runbooks/README.md](../runbooks/README.md)）に処理する。新しいテナントの始まりは、依頼から最長 1 営業日かかる。

### 4.4 リーフ証明書の作成とキャッシュ

[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) の形。

- 中身：SAN は送信先の本物の証明書からコピーする。`notAfter` は「作った時刻 ＋ 7 日」と送信先の証明書の `notAfter` の早いほう。鍵は ECDSA P-256 をメモリで作る。
- 2 段のキャッシュ：`inline-proxy` の 1 段目（テナントごとに 2 万件）と `pop-keyservice` の 2 段目（テナントごとに 10 万件）。鍵は `(tenant_id, SAN の組のハッシュ)`。
- リーフ証明書の取得の時間予算は 50ms（1 段目に外れてからリーフ証明書を受け取るまで）。超えたら `leaf_cert.timeout` を報告する（[inline-proxy.md](inline-proxy.md) の 4.8 節）。
- 事前の作成：テナントごとに前日の上位 5,000 の名前を毎日 05 時に作り直す。

### 4.5 送信先の証明書検証

[ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md) の形。DT-TLS-003 が正本。

DT-TLS-003（送信先の証明書）：

| 確認すること | 失敗の理由コード | 既定 | テナントが変えられること |
| --- | --- | --- | --- |
| 期限（`notBefore`・`notAfter`） | `cert_expired` | 止める | 分類ごとに「それでも進む」を有効にできる |
| 名前（SAN が接続の名前を含む） | `cert_name_mismatch` | 止める | 同上 |
| 信頼チェーン（`trust bundle` かテナントが追加した CA） | `cert_untrusted` | 止める | 信頼する CA を追加できる（そのテナントだけ） |
| 失効（失効の集合、添えた OCSP の応答） | `cert_revoked` | 止める | 変えられない |
| 鍵と署名の強さ（RSA 2048 以上、SHA-1 以下でない） | `cert_weak` | 止める | 変えられない |
| 失効の集合の古さ 48 時間超え | — | 古い集合で検証を続け、Ops に通知する | — |

- 検証に失敗した送信先には、通常のリーフ証明書を作らない（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。例外は、ブロック画面のためのリーフ証明書と、「それでも進む」で使うリーフ証明書である（決定、2026-12-23。DOC-098）。
  - SAN は接続の名前だけ。送信先の証明書の SAN はコピーしない。
  - 期限は、作った時刻から 1 時間（案）。送信先の証明書の期限は見ない。期限切れの送信先では、早いほうを取るとリーフ証明書も期限切れになり、画面を出せないためである。
  - 通常の 2 段のキャッシュに入れない。鍵を `(tenant_id, 接続の名前, 検証に失敗)` にした別の表に置く。送信先が直れば、次の接続から通常のリーフ証明書になる。
  - 作る数にテナントごとの上限を置く。名前を変え続ける接続で、HSM の署名を使い切らせない。上限を超えたら、画面を出さずに接続を切る。

### 4.6 名前と復号しない規則

[ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md) の形。名前の決め方は DT-TLS-002、適用する順序は DT-TLS-001 が正本。

DT-TLS-002（接続の名前）：

| CONNECT の名前 | `dns_name` | SNI | 接続の名前 | 復号しない規則を引く名前 | 記録 |
| --- | --- | --- | --- | --- | --- |
| あり | どれでも | 同じ・なし | CONNECT の名前 | CONNECT の名前 | — |
| あり | どれでも | 違う | CONNECT の名前 | CONNECT の名前と SNI の両方 | `name_mismatch` |
| なし | あり | 同じ・なし | `dns_name` | `dns_name` | — |
| なし | あり | 違う | `dns_name` | `dns_name` と SNI の両方 | `name_mismatch` |
| なし | なし | ECH の外側の名前 | 分からない | — （復号しない） | `name_unknown` |
| なし | なし | ふつうの名前 | SNI | SNI | — |
| なし | なし | なし | なし | — （復号しない。IP の段階） | `name_unknown` |

DT-TLS-001（復号しない規則を適用する順序。上から最初に当たった行で決まる）：

| 順 | 条件 | 結果 | 理由コード |
| --- | --- | --- | --- |
| 1 | テナントを決められない | どの規則も適用せずに止める | `tenant_unknown` |
| 2 | 名前が分からない（DT-TLS-002） | 復号しない | `name_unknown` |
| 3 | 証明書を固定したアプリのカタログ、互換性のための復号しない一覧 | 復号しない（テナントが固定のアプリを止めるなら SNI の段階で止める） | `pinned_app`・`compat` |
| 4 | テナントの復号しない指定（名前、宛先） | 復号しない | `tenant_bypass` |
| 5 | 復号しない分類（既定は金融と医療。法務の L2） | 復号しない | `category_bypass` |
| 6 | 相互 TLS の記録（4.7 節） | 復号しない | `mutual_tls` |
| 7 | 上のどれでもない | 復号する | — |

- 復号しない接続には SNI の段階のポリシーだけを適用し、イベントには SNI の名前と大きさと理由コードだけを書く（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- 「必ず復号する」の指定は持たない（[ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md)）。
- 復号しない分類の既定値は `legal.*` と同じく、法務の結論（L2）まで本番で有効にしない値として持つ（AGENTS.md）。

### 4.7 相互 TLS

- 復号して送信先とハンドシェイクしたとき、送信先が `CertificateRequest` を送ってきたら、その接続を失敗として閉じ、`(tenant_id, 名前)` を相互 TLS の記録（PoP のメモリ、24 時間）に入れる。次の接続から DT-TLS-001 の 6 で復号しない。
- 記録は PoP の中の `pop-keyservice` が持ち、同じ PoP の `inline-proxy` に配る。PoP の間では共有しない。
- テナントは、知っている名前を事前に復号しない指定（DT-TLS-001 の 4）に入れられる。

### 4.8 QUIC と ECH

- QUIC：S1 では復号しない。クライアントが UDP/443 の送信先への通信を止め、ブラウザを TCP の HTTP/2 に戻させる（steering-and-client の領域）。PoP は利用者の UDP/443 を受けない。HTTP/3 の利用の割合を監視し、復号を始めるかは別の ADR（`decide_after`）で決める。
- ECH：外側の名前しか見えない接続は、DT-TLS-002 で「分からない」になり、復号しない。カタログのバンドルに「ECH の外側の名前の一覧」を持つ。`name_unknown` の率を監視し、増えたら、クライアントでの DNS の HTTPS の記録の扱い（ECH の設定の取り除き）を steering-and-client の領域で検討する。

### 4.9 例：朝のピークのリーフ証明書の作成

月曜の 08:50〜09:10、東京の PoP がすべての通信を受けている（大阪は保守で drain 中）。S1 の最大の新しい TLS の接続 2 万件/秒が来る。

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 事前の作成（同じ日の 05:00） | 30 テナント × 5,000 名前 = 15 万件。500 件/秒で 300 秒（HSM 1 台の処理能力 833 件/秒を使い切れば約 180 秒） | [ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) |
| 2 段目の大きさ | 30 テナント × 10 万件 × 約 2 KiB ≒ 6 GiB（`pop-keyservice` 1 つあたり） | 同上 |
| 新しい TLS の接続のうち復号するもの | 2 万件/秒のうち、復号しない規則に当たらないもの | DT-TLS-001 |
| HSM での作成（2 段目にも外れたもの） | 最大 500 件/秒（2.5%） | [architecture/README.md](README.md) の 2 節 |

テナント T（利用者 2,000 人）の社員が、09:01 に 2 つの名前へつなぐ。

1. `files.example-saas.jp`：前日の上位 5,000 に入っていた。`inline-proxy` のサーバー 3 は再起動の直後で 1 段目にないが、2 段目にある。リーフ証明書の取得 2ms、TLS のハンドシェイクの追加は送信先のハンドシェイクを含めて 18ms（NFR-001 の 30ms の中）。
2. `new-vendor.example.co.jp`：テナント T では初めての名前。2 段目にもない。`pop-keyservice` が P-256 の鍵をメモリで作り、HSM 1 で署名する。HSM の署名の時間は `tls-mint-poc` で測る値で、ここでは 10ms と置いた（**未検証**）。リーフ証明書の取得 14ms、ハンドシェイクの追加 27ms。
3. 09:05 に HSM 1 が故障した。`pop-keyservice` は HSM 2 だけで署名を続ける。HSM 2 は 1 台で 500 件/秒を使用率 60% 以下で受ける機種（約 833 件/秒以上）を選んでいる（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)）。テナント T のリーフ証明書の作成は、DRR の重み（2,000 ÷ 50,000 = 4%）で保証された 20 件/秒を下回らない（[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md)）。
4. 仮に HSM が 2 台とも止まったら：2 段目にある名前（事前に作った 15 万件を含む）は復号を続ける。2 段目にない名前は `leaf_cert.error` になり、`balanced` の型では、本文の検査が必要な規則に当たりうるなら止め、他は復号せずに SNI の段階の判定で通す（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表）。通したものは `inspection_skipped` を記録する。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| HSM の 1 台の停止 | `pop-keyservice` の署名の失敗、HSM の健康の検査 | 残る 1 台で署名する | HSM の交換と鍵のコピーし直し（2 人の操作） |
| HSM の 2 台の停止 | 同上 | 2 段目と 1 段目にあるリーフ証明書で復号を続ける。ない名前は `leaf_cert.error`（DT-FAIL-001 の F03・F04） | 1 台でも戻れば作成を再開。PoP の drain を Ops が判断（[runbooks/pop-failover.md](../runbooks/pop-failover.md)） |
| `pop-keyservice` の 1 つの停止 | `inline-proxy` の取得の失敗 | もう 1 つの `pop-keyservice` を使う | 自動で再起動。2 段目は事前の作成の名前から埋め直す |
| リーフ証明書の取得の時間切れ（50ms） | `inline-proxy` の時間予算 | `leaf_cert.timeout`（DT-FAIL-001 の F03・F04） | — |
| `trust bundle` の配布の停止（コントロールプレーンの障害） | バンドルの古さ | 古い一覧と失効の集合で検証を続ける。48 時間で Ops に通知する | コントロールプレーンの回復後に入れ替え |
| CA の鍵の漏れの疑い | HSM の記録の照合、外からの報告 | そのテナントの CA を止める（疑いの行を追加する） | [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md) |
| テナントの CA の証明書の期限切れ（CSR の方式で交換が遅れた） | 期限の 90・30・7 日前の通知 | 期限の後はリーフ証明書を作れない（`leaf_cert.error` と同じ扱い）。端末はリーフ証明書を信じない | テナントの PKI で新しい CSR に署名 |

## 6. 上限

| 項目 | 既定（S1） | 根拠 |
| --- | --- | --- |
| HSM の台数 | PoP ごとに 2 台（全 4 台がすべての鍵を持つ） | [ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) |
| リーフ証明書の作成（HSM の署名） | PoP ごとに最大 500 件/秒。1 台で使用率 60% 以下で受ける機種（約 833 件/秒以上） | [architecture/README.md](README.md) の 2 節、`tls-mint-poc` |
| テナントのリーフ証明書の作成の借用の上限 | PoP の作成の能力の 20% | [ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| 1 段目のキャッシュ | テナントごとに 2 万件（1 つのサーバーで最大 60 万件、約 1.2 GiB） | [ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) |
| 2 段目のキャッシュ | テナントごとに 10 万件 | 同上 |
| 事前の作成 | テナントごとに 5,000 名前 | 同上 |
| リーフ証明書の取得の時間予算 | 50ms | この文書 |
| リーフ証明書の有効期間 | 7 日と送信先の証明書の期限の早いほう | [ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) |
| 発行 CA とルート CA の期限（本システムのルートの方式） | 発行 CA 2 年、根 10 年 | この文書（本システムの値） |
| 相互 TLS の記録 | 24 時間 | [ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md) |
| 失効の集合の更新 | 6 時間ごと。48 時間の古さで通知する | [ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md) |

## 7. セキュリティ

- **CA の鍵の漏れ**：鍵は HSM の中で作り、取り出せない・署名だけの属性にする。`pop-keyservice` は、CA の鍵には署名用のロールだけを持つ。鍵の作成・コピー・停止・廃棄は人の 2 人（[ADR-0013](../decisions/0013-agent-boundaries.md)）。HSM の記録を毎日照合する（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)）。
- **別のテナントの鍵での署名**：署名の直前に、鍵のラベルの `tenant_id` と `TenantContext` を照合する。キャッシュのキーにテナントを含める（PROP-TLS-001）。
- **偽の送信先**：厳しい検証、失効の集合、弱い鍵の拒否（[ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md)）。検証に失敗した送信先の SAN をコピーしたリーフ証明書を作らない。
- **CSR の方式での誤った証明書**：上げられた証明書の公開鍵が HSM の鍵と一致し、CA の制約を満たすことを確認する（DT-TLS-004）。
- **私的な通信の誤った復号**：名前の食い違いと ECH は復号しない側に倒す（[ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md)）。
- **リーフ証明書の秘密鍵**：メモリだけに置き、`pop-keyservice` と `inline-proxy` の間は相互 TLS。ディスクに書かない。事前の作成の名前の回数は、テナントのデータキーで暗号化する（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)）。

## 8. テスト

性質（PROP-TLS）：

| ID | 性質 |
| --- | --- |
| PROP-TLS-001 | 任意のテナントと接続の列（キャッシュの追い出し、HSM の再接続、`pop-keyservice` の切り替えを混ぜる）で、利用者に表示したリーフ証明書の発行 CA と、署名に使った鍵のラベルのテナントが、接続の `TenantContext` と一致する |
| PROP-TLS-002 | 検証に通った送信先への任意の作成の列で、リーフ証明書の `notAfter` は「作った時刻 ＋ 7 日」と送信先の証明書の `notAfter` の早いほうを超えない。リーフ証明書の SAN は検証に通った送信先の証明書の SAN と同じ |
| PROP-TLS-003 | テナントが追加した信頼する CA は、そのテナントの接続の検証にだけ使われる |
| PROP-TLS-004 | 任意の名前の組（CONNECT・`dns_name`・SNI）で、どれか 1 つの名前が復号しない規則に当たれば、その接続を復号せず、リーフ証明書を作らない |

決定表（DT-TLS）：

| ID | 表 |
| --- | --- |
| DT-TLS-001 | 復号しない規則を適用する順序（4.6 節） |
| DT-TLS-002 | 接続の名前の決め方（4.6 節） |
| DT-TLS-003 | 送信先の証明書検証（4.5 節） |
| DT-TLS-004 | テナントの CA の世代の遷移（4.2 節） |

- 異常系のテスト：期限切れ、名前の違い、自己署名、失効、弱い鍵の送信先の証明書。CA の制約を満たさない CSR の応答（`basicConstraints` がない、公開鍵が違う）。
- 障害注入：HSM の 1 台・2 台の停止、`pop-keyservice` の停止、リーフ証明書の取得の時間切れ。結果が [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表と一致する。
- 試験の CA と鍵はソフトウェアの鍵（試験だけ）で、本番と同じ発行の部品を使う（[quality.md](../quality.md) の 2.4 節）。本番の CA の鍵を試験に使わない。
- 負荷：朝のピークで HSM の署名が 500 件/秒以下、TLS のハンドシェイクの追加 p99 30ms。

## 9. Story の候補

| Story | 内容 | ADR |
| --- | --- | --- |
| `tls-mint-poc` | HSM の機種、1 台の署名の性能（合格の線は ECDSA P-256 で続けて 833 件/秒以上）とそのときの遅れ、区画と鍵の数の上限 | 0005、0028、0073 |
| `hsm-pair-and-replication` | PoP ごとの 2 台、4 台へのコピー、HSM の操作の役割、毎日の記録の照合 | 0028 |
| `tenant-ca-provisioning` | ルートと CSR のフロー、DT-TLS-004、CA の制約の確認、主体の名前 | 0005、0028 |
| `leaf-cert-cache` | リーフ証明書の中身、2 段のキャッシュ、事前の作成、PROP-TLS-001・PROP-TLS-002 | 0029 |
| `upstream-cert-validation` | DT-TLS-003、`trust bundle`、失効の集合、テナントの私的な CA、PROP-TLS-003 | 0030 |
| `do-not-decrypt-rules` | DT-TLS-001・DT-TLS-002、相互 TLS の記録、ECH の外側の名前、PROP-TLS-004（法務：L2） | 0031 |
| `quic-block` | UDP/443 の遮断と TCP への戻り（クライアント側は steering-and-client） | 0005 |
| `tenant-ca-rotation-drill` | 世代の交換と停止の訓練（[runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md)） | 0028 |

roadmap の E5 の `tls-mint-poc`・`tenant-ca-provisioning`・`leaf-cert-cache`・`upstream-cert-validation`・`do-not-decrypt-rules`・`quic-block` に対応し、`hsm-pair-and-replication`・`tenant-ca-rotation-drill` を追加する。

## 10. 未解決の問い

| 問い | いつ・どう決めるか |
| --- | --- |
| [ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md) の 43 行目は、リーフ証明書の有効期間を「7 日」と「送信先の証明書からコピーする」の両方で書いている。[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) は早いほうを取ると読んだ | 統合で ADR-0005 の文言を ADR-0029 の読みに揃えた（2026-12-21）。2026-12-23 に、この解釈に決めた（DOC-046） |
| HSM の機種、署名の遅れ、1 つの区画に置ける鍵の数 | `tls-mint-poc` |
| 顧客側の HSM（KMIP）で署名する形を後の Epic で受けるか | PM（下の「未決の問い」） |
| ECH の割合が増えたときの扱い（クライアントでの ECH の設定の取り除き） | steering-and-client の領域。`name_unknown` の率を見て |
| QUIC の復号を始める時点 | HTTP/3 の利用の割合を見て、別の ADR（`decide_after`） |
| 本家のリーフ証明書の有効期間、失効の確認方法、ECH の扱い、復号しない分類の既定 | 公式資料で確認できなかった（**未検証**） |

## 11. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.2 節の PROP-TLS・DT-TLS に、8 節の ID（PROP-TLS-001〜004、DT-TLS-001〜004）を付ける。
- 2.2.1 節 C に、名前の食い違い（DT-TLS-002）、ECH の外側の名前、相互 TLS の記録、CSR の応答の異常系のテストを追加する。
- 2.2.1 節 A の障害注入に、HSM の 1 台と 2 台の停止、`pop-keyservice` の 1 つの停止を分けて足す。

### runbooks

- [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md) の「新しい CA を作る」に、DT-TLS-004 の状態（疑いの行 → 新しい世代の `requested`）と、4 台の HSM へのコピーの確認を追加する。
- HSM の故障の対応（1 台の交換と鍵の再コピー、2 台の停止時の drain の判断）を新しい runbook の候補にする（`hsm-failure.md`）。
- [runbooks/README.md](../runbooks/README.md) のアラートに、`trust bundle` の古さ 48 時間、`name_unknown`・`name_mismatch` の率、テナントの CA の期限の 30・7 日前を足す。

### data-model

| 表・置き場所 | 主な列 |
| --- | --- |
| Aurora `tenant_cas` | `tenant_id`、`generation`、`method`（`brand_root`・`csr`）、`state`（DT-TLS-004）、`hsm_key_label`、`csr_pem`、`cert_pem`、`chain_pem`、`not_after`、`approved_by`（2 人）、`state_changed_at` |
| Aurora `tenant_ca_suspicions` | `tenant_id`、`suspicion_id`、`generation`、`source_ref`、`raised_by`、`raised_at`、`cleared_by`（2 人）、`cleared_at` |
| Aurora `tenant_trusted_cas` | `tenant_id`、`cert_pem`、`crl_url`、`added_by`、`added_at` |
| `tenant_tls_bypass`（データモデルではポリシーのバージョンの `content.settings.tls_bypass` の節。表にしない。[data-model.md](data-model.md) の 7 節の N8） | `tenant_id`、種類（名前、宛先、分類）、値、`added_by` |
| バンドル `trust bundle` | バージョン、ルートの一覧、失効の集合（発行者、番号）、ECH の外側の名前の一覧、互換性のための復号しない一覧、署名 |
| HSM の記録の照合 | `pop_id`、日付、`tenant_id`、署名の数（HSM と `pop-keyservice`）、取り出しの試行数、食い違い |

## 未決の問い（intent へ）

- **決定（P19。2026-12-23 に PM が決定）**：顧客側の HSM（KMIP）で署名する形は、後の Epic でも受けない。CSR の方式で顧客の PKI につなぐ。本家にはある（3 節）。受けると、リーフ証明書の作成ごとに顧客のネットワークへ問い合わせることになり、データプレーンの独立（[ADR-0001](../decisions/0001-platform-and-stack.md)）と遅れ（NFR-001）に反する。推奨は「受けない。CSR の方式で顧客の PKI を使う」。
