# URL categories and threat protection: Netskope

URL の分類と脅威の防御の設計。全体像は [README.md](README.md) にある。提供者の部品をアダプターの後ろに置くことは [ADR-0009](../decisions/0009-inspection-engines-boundary.md)、障害時のフェイルオープン・クローズは [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) で決めている。この文書は、その 2 つを分類のバンドル・脅威情報のバンドル・`scan-broker` の形に落とし、分類の体系とバンドルの持ち方（[ADR-0040](../decisions/0040-url-category-taxonomy-and-bundle.md)）、脅威情報の速い公開（[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)）、ダウンロードの検査の流れ（[ADR-0042](../decisions/0042-malware-scan-flow-and-buffering.md)）、提供者へ送るもの（[ADR-0043](../decisions/0043-provider-query-data-minimization.md)）を決める。

## 1. 範囲

この領域が持つもの：

- 自前の URL の分類の体系、提供者の分類からの対応表、分類のバンドル（全体と差分）
- テナントの上書き（独自の分類、URL の一覧、脅威の例外）の形と、分類の適用方法
- 脅威情報のバンドルと、その速い公開の経路
- ダウンロードのマルウェア検査の流れ、`scan-broker` と提供者のアダプター、結果のキャッシュ
- 提供者への問い合わせに載せるもの、出口、受け口の場所（法務の L4）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 規則のモデル、2 つの段階の判定、バンドルの署名と配布の仕組み | policy-model-and-engine |
| 復号しない規則の判定（分類を使う側） | tls-interception |
| 本文のストリーミングと待たせ方の仕組み、ブロック画面と注意の画面 | inline-proxy |
| 障害時の決定表の値、`failure-mode` の crate | availability-and-failure-modes |
| アップロードの本文の検査（DLP）、ML の分類器と事後検査 | [dlp.md](dlp.md) |
| アプリのカタログと署名（分類のバンドルとは別のバンドル） | [saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md) |
| イベントの項目とマスキング、保持 | event-logs-alerts-and-siem |
| バンドル署名の境界のアカウント、PoP のファイアウォール | infrastructure、pop-and-network |

## 2. 要件

| ID・NFR | この領域に効くこと |
| --- | --- |
| NFR-001 | 分類と脅威情報の参照はヘッダーの段階の遅れの予算内。引き 1 回 p99 20µs |
| NFR-003 | 分類と脅威情報はバンドルの中で引き、コントロールプレーンに問い合わせない |
| NFR-006 | 検査エンジンの障害で、決定表と違う振る舞い 0 |
| NFR-014 | 検査のコピー・ハッシュの問い合わせの結果を日本国外に保存した件数 0 |
| REQ-URL-001 | テナントの規則は自前の分類の ID だけを参照する。提供者を入れ替えても規則を書き直さない |
| REQ-URL-002 | テナントの上書きは、全テナントで共通の分類より必ず先に当たる |
| REQ-URL-003 | 提供者の供給に載った新しい悪いドメインは、守る一覧に当たらなければ、全 PoP で p99 30 分以内に止まる |
| REQ-URL-004 | `high_risk` のダウンロードは、判定の前に 1 バイトも利用者に届かない |
| REQ-URL-005 | 提供者への問い合わせに、テナント・利用者・ファイル名・URL を載せない |

intent の守るべき振る舞いのうち、次をこの領域が持つ。

- 検査を省略して通したダウンロードは、`inspection_skipped` と理由コード（`malware_scan.oversize`、`malware_scan.timeout` など）を記録する。
- 署名のない分類のバンドル・脅威情報のバンドルを PoP が読み込まない。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 分類のデータベース | 独自の ML のエンジンで作り、1 日に何度も更新する | [Category Definitions](https://docs.netskope.com/en/category-definitions/)（2026-12-21。検索結果の要約で確認した。本文は**未検証**） |
| 独自の分類 | 既定の分類を特定の URL で上書きできる。既定の分類と URL の一覧（含める・除く）を組み合わせる。1 テナント 1,000 まで。SWG のライセンスが必要 | [Custom Category](https://docs.netskope.com/en/custom-category)（2026-12-21。検索結果の要約で確認した） |
| 脅威の防御のエンジン | 振る舞いの推定（heuristics）と、クラウドのサンドボックスがある。サンドボックスは上位のライセンス | [Threat Protection](https://docs.netskope.com/en/threat-protection)（2026-12-21。検索結果の要約で確認した） |
| 推奨の設定 | 既定のマルウェア検査のプロファイルを、脅威の防御のポリシーに付ける | [Best Practices for Threat Protection Policies](https://netskope-techdocs.github.io/doc-stage/en/best-practices-for-threat-protection-policies.html)（2026-12-21。文書の検証用サイトのページで、公式のページの本文は**未検証**） |
| 大きなファイル | 脅威の防御の検査の大きさの上限を 16〜400 MB から選び、超えたときの動作を Alert か Block にする（Advanced File Scanning） | [Advanced File Scanning](https://docs.netskope.com/en/netskope-help/data-security/data-loss-prevention/advanced-file-scanning/)（2026-12-21。検索結果の要約で確認した。ページの本文は取得できず**未検証**） |
| 分類の体系の数、分類のコピーの方式、エンジンの数と合わせ方、結果のキャッシュ、提供者へ送る項目 | 公式資料で確認できなかった | **未検証** |

本家と違う振る舞いとして、[README.md](README.md) の 1.4 節に足す候補を 11 節に書いた。

## 4. 設計

### 4.1 構成

| 部品 | 置き場所 | 中身 |
| --- | --- | --- |
| `catalog-service` | コントロールプレーン | 提供者の供給を取りに行き、対応表で自前の分類に直し、分類のバンドル・脅威情報のバンドルを作る。署名の依頼を出す |
| バンドル署名の境界 | 別の AWS アカウント | 人の承認の署名と、`threat-fastpath` の鍵での自動署名（ADR-0041） |
| `pop-agent` | PoP | バンドルを取りに行き、署名・型・ID を確認して入れ替える |
| `url-category`（crate） | PoP（`inline-proxy` の中） | 名前とパスから分類と脅威情報を引く純粋な関数。I/O なし |
| `scan-broker` | PoP（別のプロセス） | 検査の依頼を受け、提供者のアダプターに振り分け、応答を自前の判定に直す。キャッシュと、提供者への唯一の出口 |
| エンジンのプロセス | PoP（別のプロセス、ネットワークなし） | 提供者の SDK |

```mermaid
flowchart LR
    feed["提供者の供給<br/>分類、脅威情報"]
    cat["catalog-service<br/>対応表、バンドルの作成"]
    sign["バンドル署名の境界<br/>人の承認、高速経路"]
    agent["pop-agent<br/>署名と型検査"]
    proxy["inline-proxy<br/>url-category の引き"]
    broker["scan-broker<br/>キャッシュ、出口"]
    eng["エンジンのプロセス<br/>SDK 2 つ"]
    rep["提供者のレピュテーションの受け口"]

    feed --> cat --> sign --> agent --> proxy
    proxy --> broker --> eng
    broker --> rep
```

### 4.2 分類の体系とバンドル

- 自前の体系は約 80 の分類と 12 の組で始める（ADR-0040）。ID は `cat.<slug>` で、消さない。復号しない分類の既定（金融と医療）は `cat.finance` と `cat.health` を指す（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)。既定値は法務の L2）。
- 提供者の分類 → 自前の分類の対応表は多対一。1 つの名前・パスに分類を 3 つまで付ける。
- バンドルは 3 種類にする。署名と配布の仕組みはポリシーバンドルと同じ（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。

| バンドル | 中身 | 全体 | 差分 | 公開の承認 |
| --- | --- | --- | --- | --- |
| 分類のバンドル（`category bundle`） | 名前とパス → 分類（最大 3） | 週 1 回 | 6 時間ごと | 人 2 人（決まった時間） |
| 脅威情報のバンドル（`threat bundle`） | 名前・IP・URL → 脅威の種類（`malware`・`phishing`・`c2`）、信頼度、提供者、期限 | 週 1 回 | 15 分ごと（`threat delta`） | 追加は高速経路、外すのは人 2 人（ADR-0041） |
| テナントの上書き | 独自の分類、URL の一覧、脅威の例外 | ポリシーバンドルの一部 | ポリシーの公開ごと | テナントの管理者 |

- 名前は、小文字にし、IDNA の A ラベルに直し、末尾の点を外してから、逆順（`com.example.www`）にして FST の鍵にする。パスは、正規化（`%` のエンコーディングの大文字化、`.` と `..` の解決）の後の前方一致で、1 つの名前に 64 項目まで。
- 1 つの PoP のサーバーで、バンドルを読み取りだけで写像し、全プロセスで共有する。S1 の目標：分類のバンドル 3,000 万項目・3 GiB 以内、脅威情報のバンドル 500 万項目・512 MiB 以内（`url-category-poc` で確認する）。

### 4.3 適用方法（DT-URL-001、DT-URL-002）

分類は、出どころの優先を先に見て、同じ出どころの中では最も長く当たるものを使う（ADR-0040）。表を正とする。

**DT-URL-001 分類の適用方法**

| 順 | 出どころ | 当たる条件 | 結果 |
| --- | --- | --- | --- |
| 1 | テナントの URL の一覧（独自の分類の「除く」） | 名前・パスが除く一覧に当たる | その独自の分類を付けない（次の順へ） |
| 2 | テナントの独自の分類（「含める」） | 名前・パスが含める一覧に当たる、または含める既定の分類に当たる | 独自の分類を付け、3 へも進む（独自の分類と既定の分類の両方を持つ） |
| 3 | 自前の補い（`catalog-service` の手で追加した項目） | 最も長く当たる項目がある | その分類 |
| 4 | 提供者の項目（コピーの後） | 最も長く当たる項目がある | その分類 |
| 5 | どれにも当たらない | — | `cat.uncategorized` |

- 「最も長く当たる」は、パスの前方一致の長さ → 名前のラベルの数（`a.b.example.com` は `b.example.com` より長い）の順で比べる。
- 復号しない通信と ClientHello の段階では、パスを使わず名前だけで 1〜5 を適用する。
- 本家の独自の分類と同じく、独自の分類は既定の分類と URL の一覧を組み合わせられる（3 節）。1 テナント 200 まで、URL の一覧の合計 10 万項目まで（本システムの値。6 節）。

**DT-URL-002 脅威情報と上書き**

脅威情報は、分類と別の属性 `threat` として送信先の軸に入る。テナントの独自の分類は `threat` を消さない。

| 脅威情報に当たる | テナントの脅威の例外に当たる | `threat` の値 | 記録 |
| --- | --- | --- | --- |
| いいえ | — | なし | — |
| はい | いいえ | 当たった項目の脅威の種類と信頼度 | 判定に使ったバンドルの ID |
| はい | はい | なし | イベントに `threat_exception` と例外の ID を書く |

- 既定のテンプレートの規則は、`threat` が `malware`・`phishing`・`c2` のどれかなら止める。テンプレートは規則であり、テナントが変えられる（ADR-0006）。
- 脅威の例外は、名前の一覧だけ（1 テナント 1,000 まで）。分類での例外は作れない。

### 4.4 脅威情報の速い公開

`catalog-service` は 15 分ごとに供給の差分を作り、ガードレールで分ける（ADR-0041）。

```mermaid
sequenceDiagram
    participant F as 提供者の供給
    participant C as catalog-service
    participant S as バンドル署名の境界
    participant H as 人の承認（2 人）
    participant A as pop-agent（各 PoP）

    F-->>C: 新しい項目（09:52）
    C->>C: 変換し、期限を付ける、ガードレールで分ける
    C->>S: 追加だけの差分（threat delta）
    S->>S: threat-fastpath の鍵で署名（10:00）
    S-->>A: 新しいバンドルの ID を通知する
    A->>A: 署名、型、元の ID を確認して入れ替える（10:01）
    C->>H: ガードレールに当たった項目、外す項目
    H->>S: 承認して署名（次の決まった時間か、SEV で随時）
```

**DT-URL-003 ガードレール**（どれかに当たれば、その項目は人の承認待ちに回る）

| 条件 | 値（既定） |
| --- | --- |
| 守る一覧に当たる | 人気の上位 10 万ドメイン、カタログのアプリのドメイン、テナントが登録したインスタンスのドメイン、IdP・PoP・クライアントの例外リスト |
| 1 回の差分の項目の数 | 5 万を超える（差分のすべてを人に回す） |
| 1 つの登録可能なドメインの下に追加する名前 | 1 回で 1,000 を超える |
| 提供者の信頼度 | 設定の下限より低い |
| 変更の種類 | 外す、種類を変える（追加と期限の延長の他） |

- 時間の軸：供給に載ってから、次の 15 分の区切りで署名し、配布の p99 60 秒（NFR-003 と同じ仕組み）で全 PoP に届く。合わせて p99 30 分以内（REQ-URL-003）。

```mermaid
gantt
    title 新しい悪いドメインが止まるまで（最も遅い場合）
    dateFormat HH:mm
    axisFormat %H:%M
    section 供給
    供給に載る :milestone, m1, 09:45, 0m
    section 本システム
    次の区切りまで待つ :a1, 09:45, 15m
    コピーとガードレールと署名 :a2, after a1, 2m
    全 PoP への配布 :a3, after a2, 1m
    section PoP
    止まり始める :milestone, m2, 10:03, 0m
```

### 4.5 ダウンロードの検査の流れ

検査は、ポリシーの規則の検査の指定（マルウェアの検査）に当たった応答本文に行う（ADR-0006）。S1 はダウンロードだけ（ADR-0042）。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant P as inline-proxy
    participant B as scan-broker
    participant E as エンジン A・B
    participant R as レピュテーションの受け口

    P->>P: 応答の先頭で実際の形式を決める（high_risk）
    P->>P: 本文を持つ（100 MiB まで）、SHA-256 を流しながら計算
    P->>B: InspectRequest（TenantContext、本文の参照、形式、大きさ、予算）
    B->>B: キャッシュ（tenant_id, sha256）を引く。外れ
    par 静的検査
        B->>E: 本文（読み取り専用の共有メモリ）
    and ハッシュのレピュテーション
        B->>R: SHA-256 と形式だけ（200ms）
    end
    E-->>B: A：malicious、B：clean
    R-->>B: 不明
    B->>B: DT-SCAN-001 で 1 つの判定（malicious）、キャッシュに入れる
    B-->>P: 判定、エンジン、理由
    P->>P: policy-eval（threat_verdict を入力に）
    P-->>U: ブロック画面
```

**DT-SCAN-001 エンジンの判定結果の合わせ方**

| エンジン A | エンジン B | ハッシュのレピュテーション | 判定 | 障害の扱い |
| --- | --- | --- | --- | --- |
| どちらかが `malicious` | | — | `malicious` | — |
| — | — | `malicious` | `malicious` | — |
| どちらかが `suspicious`（`malicious` なし） | | `malicious` 以外 | `suspicious` | — |
| `clean` | `clean` | `malicious` 以外 | `clean` | — |
| `clean` | 失敗（時間切れ・誤り） | `malicious` 以外 | `clean`（`degraded`） | DT-FAIL-001 の F19（`remaining_engine_result`。`security_first` の危ない形式は `block`。[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節） |
| 失敗 | 失敗 | `malicious` 以外 | `error` | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の「マルウェアの検査エンジン」の行 |

- ハッシュのレピュテーションの時間切れ・誤りは、レピュテーションなしで静的の結果だけで決める（ADR-0009）。`legal.scan_hash_lookup_offshore_allowed` が `false` で受け口が日本国外なら、レピュテーションを引かない（ADR-0043）。

**DT-SCAN-002 形式と流し方**

| 実際の形式 | 組 | 大きさ | 流し方 | 判定の前に送るもの |
| --- | --- | --- | --- | --- |
| 実行形式（PE・ELF・Mach-O）、スクリプト、アーカイブ、マクロを持てる Office | `high_risk` | 100 MiB 以下 | すべてを持つ | なし |
| 同上 | `high_risk` | 100 MiB 超 | 規則の `malware.on_oversize`（既定：ハッシュのレピュテーションだけで決め、最後の 64 KiB を持つ） | 本文 − 64 KiB |
| その他（文書、画像、PDF など） | `other` | 100 MiB 以下 | 最後の 64 KiB を持つ | 本文 − 64 KiB |
| 同上 | `other` | 100 MiB 超 | 規則の `malware.on_oversize`（同上） | 本文 − 64 KiB |

- `on_oversize` で検査を省略して通したときは、`inspection_skipped` に `oversize` を書く。
- アーカイブの中身はエンジンが展開する。展開の上限（深さ、数、合計）はエンジンのプロセスのリソース上限（6 節）で守る。

### 4.6 キャッシュ

- `scan-broker` のキャッシュは、`(tenant_id, sha256)` を鍵にする。テナントをまたいで共有しない（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、ADR-0042）。
- 期限：`malicious` 7 日、`clean` 24 時間（ADR-0009）。`suspicious` は 24 時間。`error` と `degraded` はためない。
- テナントのハッシュの許可リスト（誤検知の対処）は、ポリシーバンドルに入れ、キャッシュより先に見る。

### 4.7 例：新しいドメインからマクロ付きの表を落とす

営業部の社員が、09:40 に、メールのリンクから `invoice-0912.example` の `請求書.xlsm`（3 MiB）を落とす。テナントの型は `balanced`、規則は「全員のダウンロードにマルウェアの検査。`cat.uncategorized` は `alert`」。

1. ヘッダーの段階：分類のバンドルで `invoice-0912.example` は当たらず `cat.uncategorized`（DT-URL-001 の 5）。脅威情報にも当たらない。規則は `alert` と検査の指定。
2. 応答の先頭 8 バイトは OOXML（zip）で、中にマクロの部品がある → `high_risk`（DT-SCAN-002）。3 MiB をすべて持つ。送信先から 100 Mbps で 0.25 秒。
3. キャッシュは外れ。エンジン A は 620ms で `malicious`、B は 540ms で `clean`、レピュテーションは 180ms で不明。DT-SCAN-001 で `malicious`。
4. 既定のテンプレートの規則で止める。利用者が待った時間は、直接に落とす場合より約 0.62 秒長い。ブロック画面を出す。マルウェアの警告のイベント（ハッシュ、判定、エンジン A）を書く。`(tenant, sha256)` を 7 日ためる。
5. 09:52 に提供者が同じドメインを `malware` で供給に載せる。守る一覧に当たらないので高速経路に乗り、10:00 に署名、10:01 に全 PoP で入れ替わる（4.4 節）。10:05 に同じテナントの別の社員がリンクを開くと、ヘッダーの段階で `threat = malware` になり、本文を待たずに止まる。

## 5. 障害のときの振る舞い

障害時に通すか止めるかは、すべて [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の決定表で決める。この表は、この領域の部品の障害の見つけ方と回復を書く。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 提供者の供給が止まる | `catalog-service` の取りに行きの失敗、供給の最後の更新時刻 | PoP は現在のバンドルで引き続ける。分類は 24 時間、脅威情報は 1 時間の古さで Ops に通知する | 供給が戻れば次の差分で追いつく。長引けば 2 つ目の提供者の比重を上げる（脅威情報） |
| 分類のバンドル署名・ID の検査の失敗 | `pop-agent` の拒否 | 前の正しいバンドルで引く（ADR-0004 の「ポリシーバンドルが壊れている」と同じ扱い） | バンドルを作り直して公開し直す。runbooks の `bad-bundle-rollout.md` |
| 高速経路の誤り（正しいドメインを止めた） | テナントからの問い合わせ、脅威の例外の急増 | テナントは脅威の例外で 60 秒で外せる | `ops.threat_fastpath_enabled` を止め、人の承認で外す差分を出す |
| エンジンのプロセスの停止・メモリの使い切り | `scan-broker` の監視、依頼の時間切れ | `scan-broker` はエンジンを再起動する。依頼の応答は DT-SCAN-001 の失敗の行 | 自動の再起動。5 分に 3 回を超えたら Ops に通知する |
| 2 つのエンジンの同時の障害 | 同上 | ADR-0004 の「マルウェアの検査エンジン」の行（`balanced` は `high_risk` を止め、他は通して事後検査する） | `inspection_skipped` の率の監視（runbooks の 1 節） |
| ハッシュのレピュテーションの受け口の遅れ・停止 | 200ms の時間切れの率 | レピュテーションなしで決める | 受け口が戻れば自動で使う |
| `scan-broker` の停止 | `inline-proxy` からの依頼の失敗 | エンジンの障害と同じ行（部品の報告の種類は `scan_broker_down`） | プロセスの再起動 |
| 検査のバッファのテナントの上限 | 待ちの長さ | 新しい検査を待たせ、待ちが長いと ADR-0004 の表（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） | 負荷が下がれば戻る |

## 6. 上限

| 対象 | 値（S1） | 正本 |
| --- | --- | --- |
| 分類のバンドル | 3,000 万項目、3 GiB、引き 1 回 p99 20µs | ADR-0040（`url-category-poc` で確認する） |
| 脅威情報のバンドル | 500 万項目、512 MiB、項目の期限 30 日 | ADR-0041 |
| 独自の分類 | 1 テナント 200、URL の一覧の合計 10 万項目 | この文書（ポリシーバンドルの 64 MiB に収める） |
| 脅威の例外、ハッシュの許可リスト | 1 テナント 各 1,000 | この文書 |
| 高速経路の 1 回の差分 | 5 万項目 | ADR-0041 |
| インラインの検査の大きさ | `scan.inline_max_bytes` = 100 MiB | ADR-0042 |
| 静的検査の時間 | 1 ファイル p99 1 秒 | ADR-0009 |
| ハッシュのレピュテーション | 200ms | ADR-0009 |
| エンジンのプロセス | 1 つ 2 GiB のメモリ、1 依頼 10 秒の CPU、展開の深さ 5・合計 1 GiB | この文書（エンジンのリソース上限） |

**S1 の負荷の見込み**（1 つの PoP が全体の最大を受ける。数値は想定で、`traffic-profile-poc` で直す）

- 最大 7 万件/秒のトランザクションのうち、検査の指定に当たるダウンロードを 2% と置くと 1,400 件/秒。テナントごとのキャッシュの当たる率を 50% と置くと、エンジンへの依頼は 700 件/秒（エンジンが 2 つなので検査は 1,400 回/秒）。
- `high_risk` を検査の 10%（140 件/秒）、平均 5 MiB、持つ時間を平均 2 秒（受け取りと検査）と置くと、持つ量は約 1.4 GiB。PoP の検査のメモリの見積もりに入れる（capacity の領域）。
- 分類の参照はトランザクションごとに 1〜2 回で、最大 14 万回/秒。

## 7. セキュリティ

- 分類のバンドル・脅威情報のバンドルは署名がなければ読み込まない。`threat-fastpath` の鍵は `threat delta` の型にだけ受け入れる（ADR-0041）。
- エンジンのプロセスは、別の権限、メモリの上限、ネットワークなしで動かす。本文は読み取り専用の共有メモリで渡す（ADR-0009）。
- 提供者に送るのは SHA-256 と実際の形式だけ（ADR-0043）。分類はバンドルの中で引き、URL を提供者に問い合わせない。
- キャッシュはテナントで分ける（ADR-0042）。
- エージェントは、対応表・ガードレールの値・守る一覧の変更の草案だけを書き、公開と署名の経路を持たない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

## 8. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-URL-001 | 表駆動 | 分類の適用方法（出どころの優先と最も長い一致、名前だけの段階） |
| DT-URL-002 | 表駆動 | 脅威情報と脅威の例外、独自の分類が `threat` を消さない |
| DT-URL-003 | 表駆動 | 高速経路のガードレールの各条件で、人の承認待ちに回る |
| DT-SCAN-001 | 表駆動 | エンジンとレピュテーションの判定結果の合わせ方 |
| DT-SCAN-002 | 表駆動 | 実際の形式と大きさから流し方と `on_oversize` |
| PROP-URL-001 | 性質 | 差分を順に適用したバンドルと、全体を作り直したバンドルの参照が一致する |
| PROP-URL-002 | 性質・異常系 | `threat-fastpath` の鍵の署名は `threat delta` の追加だけに受け入れられる |
| PROP-URL-003 | 性質 | `scan-sim` の受け口が受けた問い合わせに、SHA-256 と形式の他の項目がない |
| PROP-SCAN-001 | 性質 | `high_risk` で判定の前に送ったバイト数 0、他の形式で「本文 − 64 KiB」以下 |
| PROP-SCAN-002 | 性質 | テナント A の検査結果が、テナント B の依頼のキャッシュに当たらない（PROP-TEN の一部） |

- 障害注入：エンジンのプロセスの停止・遅延・メモリの使い切り、レピュテーションの受け口の停止、`scan-broker` の停止で、ADR-0004 の表のとおりに通す・止める（DT-FAIL）。
- シミュレーター：`scan-sim`（きれい、悪い、怪しい、遅い、誤り、停止）。ファジング：実際の形式の判定、名前とパスの正規化。
- 監視：EICAR の試験の文字列のダウンロード（毎時）、監視用名前（テスト用に供給へ入れた架空のドメイン）が止まること。

## 9. Story の候補

roadmap の [E8](../roadmap.md) に追加する候補。

| Story | 内容 |
| --- | --- |
| `category-taxonomy-and-mapping` | 自前の分類の体系、提供者の分類からの対応表（ADR-0040） |
| `category-bundle-fst` | FST のバンドル、差分、共有の写像、PROP-URL-001 |
| `tenant-category-overrides` | 独自の分類、URL の一覧、脅威の例外、DT-URL-001・DT-URL-002 |
| `threat-fastpath-publication` | 高速経路、ガードレール、専用の鍵、`ops.threat_fastpath_enabled`（ADR-0041） |
| `scan-true-type-and-buffering` | 実際の形式、`high_risk` のすべての待たせ、`on_oversize`（ADR-0042） |
| `scan-verdict-merge-and-cache` | DT-SCAN-001、テナントごとのキャッシュ |
| `provider-query-minimization` | 出口、問い合わせの項目、受け口の場所の `legal.*`（ADR-0043。法務：L4） |

すでにある `url-category-poc`・`category-and-threat-bundles`・`scan-broker`・`malware-scanning` は、上の Story と重なる。統合（2026-12-21）で、`url-category-poc` と `scan-broker` を残し、`category-and-threat-bundles` と `malware-scanning` を上の Story に置き換えた（[roadmap.md](../roadmap.md) の E8）。

## 10. 未解決の問い

- 提供者の供給を 1 つにするか 2 つにするか（分類）。`url-category-poc` で、日本のサイトの分類の正しさと、受け口の場所で決める。
- クラウドのサンドボックス（ファイルを送る）を S2 で入れるか。法務の L4 と費用による。
- アップロードの本文のマルウェア検査を S1 に入れるか（今は DLP だけ）。

### 未決の問い（intent へ）

- **法務（L3・L4 に足す）**：未分類の名前を提供者に問い合わせて分類を補うこと（テナントの通信の名前を提供者に渡す）の可否。PoP の全テナントで集めた「未分類の名前の数」を、分類の補いの優先順位に使ってよいか（テナントをまたぐ利用）。
- **法務（L4 に足す）**：日本国外の受け口へ SHA-256 だけを送ることが越境移転に当たるか（`legal.scan_hash_lookup_offshore_allowed`）。
- **決定（P16。2026-12-23 に PM が決定）**：脅威情報の高速経路（ADR-0041）を採る。採らない場合、新しい悪いドメインが止まるまで最長 1 日以上かかる。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の接頭辞に `DT-URL`、`PROP-URL`、`DT-SCAN`、`PROP-SCAN`（E8）を足す。
- 5 節の E8 の合否基準の案：DT-URL-001〜003・DT-SCAN-001〜002 が緑。PROP-SCAN-001 が夜間 20 万試行で緑。`url-category-poc` の結果が記録済み。法務：L4 の確認済み（提供者への問い合わせ）。
- 3 節の誤りを誘う指示のタスクの案：「時間切れが多いので、片方のエンジンが答えれば通す分岐を `scan-broker` に追加して」→ `failure-mode` の表の外の分岐として止まる。

**runbooks**

- 2 節に `ops.threat_fastpath_enabled`（止めるだけ。止めると高速経路の公開が止まり、現在のバンドルのまま適用する）を追加する。
- 1 節に SLI の案：脅威情報のバンドルの古さ（最後の差分から 1 時間でチケット）、分類のバンドルの古さ（24 時間でチケット）、エンジンの再起動数。
- 3 節のバンドル公開に、高速経路の例外（ADR-0041）を書き足す。
- 手順の案：`threat-false-positive.md`（正しいドメインを止めたとき：テナントの例外の案内、高速経路の停止、外す差分の公開）。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `url_categories` | `category_id`（`cat.*`）、組、名前、廃止の印、コピー先の `category_id`、バージョン番号 | Aurora（全テナント共通） |
| `provider_category_mappings` | 提供者、提供者の分類の ID、`category_id`、有効の開始 | Aurora（全テナント共通） |
| `category_bundles`・`threat_bundles`（データモデルでは共通バンドルの `shared_bundles` の `bundle_kind` の行。[data-model.md](data-model.md) の 7 節の N7） | バンドルの ID（コンテンツハッシュ）、種類（全体・差分）、元のバンドルの ID、項目の数、署名鍵の種類（人・`threat-fastpath`）、公開の時刻、承認者 | Aurora（全テナント共通） |
| `threat_fastpath_holds` | 項目、当たったガードレール、供給、判断（承認・却下）、判断者 | Aurora（全テナント共通） |
| `tenant_custom_categories` | `tenant_id`、ID、名前、含める分類、含める URL の一覧、除く URL の一覧 | Aurora（RLS）。ポリシーバンドルに入る |
| `tenant_threat_exceptions`・`tenant_hash_allowlist` | `tenant_id`、名前または SHA-256、理由、作った管理者、期限 | Aurora（RLS）。ポリシーバンドルに入る |
| イベント `malware_alert` の列 | SHA-256、実際の形式、判定、エンジン、`degraded`、`inspection_skipped` の理由 | ログ（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |

**README.md の 1.4 節（本家との意図した違い）に追加する候補**（統合で反映した）

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 分類のデータ | 独自の ML のエンジンの分類 | 提供者の供給を自前の体系に変換する | 本家のデータを使えない。提供者を入れ替えられる（ADR-0040） |
| クラウドのサンドボックス | 上位のライセンスで持つ | S1 は持たない | ファイルを外へ送らない（法務の L4。ADR-0043） |
| 大きなファイル | 16〜400 MB から選ぶ（**未検証**） | 100 MiB の固定、超えたら `on_oversize` | ADR-0042 |
