# Inline proxy: Netskope

PoP の `inline-proxy` の設計。接続の受け付け、HTTP/1.1・HTTP/2 の両側、取引の組み立て、本文の流しと待たせ方、送り先への接続とプール、止めた画面と注意の画面、互換の問題の扱い、資源の上限を持つ。全体像は [README.md](README.md) にある。

| 対象 | 決定 |
| --- | --- |
| Rust で自作し、汎用の crate だけを使う。判定は純粋な crate | [ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md) |
| `tunnel-gw` からの接続の受け渡し | [ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md) |
| 本文の検査の写しと、最後の部分の待たせ方 | [ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md) |
| 送り先の決め方と接続の池 | [ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md) |
| 止めた画面と注意の画面の出し分け、`coach` の許し | [ADR-0026](../decisions/0026-block-and-coach-response-delivery.md) |
| HTTP の厳しい解析と、互換の問題の逃がし方 | [ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md) |
| TLS の終端と復号の判断 | [tls-interception.md](tls-interception.md)、[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md) |
| テナントの決定と資源の上限 | [tenant-isolation.md](tenant-isolation.md)、[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |

## 1. 範囲

この領域が持つもの：

- `tunnel-gw` から受けた接続の受け付けと、接続のステートマシン
- 利用者の側と送り先の側の HTTP/1.1・HTTP/2、取引（要求と応答の 1 組）の組み立て
- 判定の段（見出しの段と本文の段）への取引の渡し方と、判定の結果の執行
- 本文の流し、検査の写し、最後の部分の待たせ方
- 送り先の名前の解決、送り先への接続とその池
- 止めた画面、注意の画面、`coach` の許し
- HTTP の解析の上限と拒むもの、互換の問題の逃がし方
- 接続と取引の資源の上限（テナントごとの値は tenant-isolation の領域）

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| クライアントの流れ・明示のプロキシの終端、端末の証明書の検証 | steering-and-client（`tunnel-gw`） |
| TLS の終端、葉の証明書、送り先の証明書の検証、復号しない規則 | [tls-interception.md](tls-interception.md) |
| テナントの決め方、`TenantContext`、テナントごとの上限と公平な待ち | [tenant-isolation.md](tenant-isolation.md) |
| 規則の評価（`policy-eval`）とバンドルの形 | policy-model-and-engine |
| アプリと操作の識別（`app-id`） | saas-app-catalog-and-inline-casb |
| DLP の照合、文字の取り出し、`on_oversize` | dlp |
| マルウェアの検査と `scan-broker` | url-categories-and-threat-protection |
| 障害の時に通すか止めるか（`decide_on_failure`） | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| イベントの項目と伏せ方、`log-spool` | event-logs-alerts-and-siem（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |
| PoP の機械の構成と台数 | pop-and-network、capacity |

## 2. 要件

| NFR | この領域に効くこと |
| --- | --- |
| NFR-001 | 見出しの段までに足す遅れ p99 20ms・p50 3ms。受け渡し、解析、判定の呼び出し、送り先の接続の使い回しの合計 |
| NFR-002 | 10 MiB 以下のアップロードの DLP の内側の検査 p95 500ms、20 MiB で p99 2 秒。本文の待たせ方がこの時間を増やさない |
| NFR-006 | 障害の時に、`inline-proxy` が自分で通す・止めるを決めない。障害を報告し、`decide_on_failure` の結果を執行する |
| NFR-007 | 接続の池、`coach` の許し、検査の写しがテナントをまたがない |
| NFR-013 | 1 テナントの 10 倍の負荷で、他のテナントの p99 の悪化 10% 以内。HTTP/2 の攻撃の型を接続の段で止める |

intent の守るべき振る舞いのうち、この領域が執行に関わるもの：

- 検査を飛ばして通した通信は、必ず理由のコードつきで記録する（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。
- 伏せる前のログの値を PoP の外に出さない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。`inline-proxy` は伏せる前の値を `log-spool` にだけ渡す。

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| HTTP/2 | リアルタイムの保護が HTTP/2 に対応した。送り先が HTTP/2 に対応していれば HTTP/2 を使い、なければ HTTP/1.1 に戻る。有効にするにはサポートへの依頼が要る | Dell の支援のページに写された [Netskope 84.2.0 のリリースノート](https://dell.com/support/kbdoc/en-lv/000186046/netskope-version-84-2-0-release-notes)（2026-12-21）。本家の文書の本文は**未検証** |
| TLS 1.3 | HTTP/2 と TLS 1.3 に対応するとする | [Improving web security user experience with HTTP/2](https://netskope.com/blog/improving-web-security-user-experience-with-http-2)（2026-12-21） |
| 利用者への通知 | 通知の型に Block と User Alert がある。理由の入力（Justify Usage、誤検知の報告）、自由な文の欄、時間切れの記録、URL への転送を設定できる | [Policy Notification Templates](https://docs.netskope.com/en/policy-notification-templates/)（2026-12-21。検索の結果の要約で確かめた。本文は**未検証**） |
| 復号しない接続へのポリシー | Do Not Decrypt に当たった接続にも、限られた文脈でリアルタイムの保護のポリシーを当てる。止めたとき、利用者には通知が出ない | [Add a Policy for SSL Decryption](https://docs.netskope.com/en/add-a-policy-for-ssl-decryption-2/)（2026-12-21） |
| プロキシの実装、解析の上限、接続の使い回し、本文の待たせ方 | 公式の資料で確かめられなかった | **未検証** |

本家と違う振る舞いを選んだものはない。止めた画面を要求の種類で出し分ける形（[ADR-0026](../decisions/0026-block-and-coach-response-delivery.md)）は、本家の振る舞いが**未検証**なので、本家との違いとは書かない。

## 4. 設計

### 4.1 構成

`inline-proxy` は 1 つの Rust のプロセスで、PoP の機械ごとに 1 つ動く。判定と識別と照合は I/O のない crate に置き、`inline-proxy` から呼ぶ（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）。

| crate | 中身 | I/O |
| --- | --- | --- |
| `proxy-core` | 接続のステートマシン、取引の組み立て、本文の流しと写し、送り先の池、止めた画面の出し分け | あり（`tokio`、`hyper`・`h2`、`rustls`） |
| `http-guard` | HTTP の解析の上限と拒む規則（[ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md)）。`hyper`・`h2` の前と後で当てる | なし |
| `tenant-context` | `TenantContext` と `TenantMap`（[ADR-0060](../decisions/0060-tenant-context-capability-type.md)） | なし |
| `policy-eval`・`app-id`・`dlp-match`・`failure-mode` | 判定、識別、照合、障害の時の決定表 | なし |
| `proxy-sim` | 送り先と利用者の模型。拒否の側のテストと互換の試験の再現に使う | 試験だけ |

- 実行系は `tokio` の複数のスレッドの実行系にする。接続ごとに 1 つの非同期の処理を持つ。
- `inline-proxy` は、`pop-keyservice`（葉の証明書）、`scan-broker`（マルウェアの検査）、`log-spool`（イベント）、`tunnel-gw`（クライアントへの通知）と、同じ機械か PoP の中の相互 TLS で話す。制御の面には話さない（[ADR-0001](../decisions/0001-platform-and-stack.md)）。

### 4.2 接続のステートマシン

利用者の TCP の接続 1 本の状態。遷移の正本は下の決定表 DT-PRX-001 で、図はその要約である。

```mermaid
stateDiagram-v2
    [*] --> accepted
    accepted --> bound: 見出しを読み TenantContext を作った
    accepted --> rejected: 見出しの誤り・テナントなし
    bound --> hello: TLS の ClientHello を読んだ
    bound --> plain_http: 平文の HTTP（ポート 80）
    hello --> tunneled: 復号しない
    hello --> decrypting: 復号する（葉の証明書で握手）
    hello --> rejected: 止める（SNI の段）
    decrypting --> http: 利用者と送り先の握手が済んだ
    decrypting --> rejected: 葉を作れず止める・送り先の検証の失敗
    plain_http --> http
    http --> closing: どちらかが閉じた・GOAWAY・上限
    tunneled --> closing: どちらかが閉じた
    closing --> [*]
    rejected --> [*]
```

DT-PRX-001（接続の遷移）：

| 今の状態 | 出来事 | 条件 | 次の状態 | すること |
| --- | --- | --- | --- | --- |
| `accepted` | 見出しを読んだ | 相手のプロセスの確かめに通り、`tenant_id` がバンドルにある | `bound` | `TenantContext` を作る（[ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md)） |
| `accepted` | 見出しを読んだ | 上の外 | `rejected` | どの規則も当てずに閉じる。PoP の計測にだけ数える |
| `bound` | 最初のバイト | TLS の ClientHello | `hello` | ClientHello を解析する（大きさの上限 16 KiB） |
| `bound` | 最初のバイト | HTTP/1.1 の要求の行 | `plain_http` | — |
| `bound` | 最初のバイト | どちらでもない | `rejected` | イベント（`protocol_unknown`）。IP の段の判定は当てない |
| `hello` | 名前と復号の判断 | 復号しない（[ADR-0031](../decisions/0031-name-resolution-and-do-not-decrypt-order.md)） | `tunneled` | SNI の段の判定。許せば送り先へバイトをそのまま中継する |
| `hello` | 名前と復号の判断 | SNI の段の判定が `block` | `rejected` | TLS を張らずに閉じ、クライアントに通知（[ADR-0026](../decisions/0026-block-and-coach-response-delivery.md)） |
| `hello` | 名前と復号の判断 | 復号する | `decrypting` | 送り先と握手して証明書を検証し、葉を得て利用者と握手する |
| `decrypting` | 握手の結果 | 両側の握手が済んだ | `http` | ALPN で HTTP/2 か HTTP/1.1 を選ぶ |
| `decrypting` | 握手の結果 | 葉を作れない | 決定表の結果 | 本文の検査が要る規則に当たりうるかを `policy-eval` に聞いて、障害を報告し、`decide_on_failure` の結果（止める、または `tunneled` に移って SNI の段の判定）に従う |
| `decrypting` | 握手の結果 | 送り先の検証の失敗 | `rejected` か `http` | 既定は止めた画面のために利用者と握手してから 403。テナントが「それでも進む」を許した分類なら注意の画面（[ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md)） |
| `http`・`tunneled` | 閉じる・上限 | — | `closing` | 送り先と利用者の両方を閉じ、取引の途中ならイベントに `aborted` を書く |

- 復号した接続の送り先との握手を、利用者との握手より先に行うのは、葉の SAN を送り先の本物の証明書から写すためである（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。送り先の握手の時間は、TLS の握手の追加 p99 30ms（NFR-001）に入る。送り先への接続が池にあれば（[ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md)）、その証明書を使い、握手を省く。

### 4.3 取引の組み立てと判定の段

1 つの取引は、要求の見出し → 見出しの段の判定 →（本文の段）→ 応答の見出し → 応答の本文の順に進む。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant P as inline-proxy
    participant E as policy-eval・app-id
    participant D as dlp-match
    participant S as 送り先

    U->>P: 要求の見出し
    P->>P: http-guard の検査
    P->>E: 見出しの段（TenantContext、名前、方法、道、見出し）
    E-->>P: allow・block・coach・本文の段へ
    P->>S: 要求の見出し（allow と本文の段）
    U->>P: 本文
    P->>S: 本文（最後の 64 KiB は待たせる）
    P->>D: 写しを照合する（本文の段のときだけ）
    D-->>P: 一致の結果
    P->>E: 本文の段（一致の結果）
    E-->>P: allow・block
    P->>S: 最後の 64 KiB と終わりの印（allow のとき）
    S-->>P: 応答
    P-->>U: 応答（ダウンロードの検査は scan-broker を経る）
```

- 見出しの段で `allow`・`block`・`coach` が決まった取引は、本文を待たない。本文の段に回るのは、DLP のプロファイルを条件に含む規則が候補に残ったときだけである（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。
- HTTP/2 の接続では、流れごとに独立した取引として扱う。1 本の流れの本文の段が、同じ接続の他の流れを止めない。
- 応答の本文（ダウンロード）の検査は、S1 ではマルウェアの検査だけ（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）。検査の要るダウンロードは、`scan-broker` の結果まで最後の部分を待たせる。待たせ方はアップロードと同じ（[ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md)）。
- 検査した取引は、終わりに 1 件のイベントを `log-spool` へ渡す。検査せずに通す取引は、通す前にも 1 件を渡し、ディスクに書いたという返事を待ってから通す（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)。2026-12-24 に足した）。項目は event-logs-alerts-and-siem の領域が決める。

### 4.4 本文の流しと待たせ方

本文の段に回った取引だけ、検査の写しを持つ（[ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md)）。

- 写しは 64 KiB の塊で、テナントの検査のバッファの池から取る。上限は 1 つの本文 20 MiB（`dlp.inline_max_bytes`）。
- 送り先へは受けた順に流し、最後の 64 KiB と本文の終わりの印だけを判定まで待たせる。
- `block` なら、HTTP/1.1 は送り先への接続を閉じ、HTTP/2 は `RST_STREAM`（`CANCEL`）を送る。
- 池が空なら 500ms 待ち、取れなければ `dlp_inline.queue_full` を報告する（DT-FAIL-001 の F14）。
- 写しも待たせる部分もディスクに書かない。

### 4.5 送り先への接続

送り先は、判定に使った名前を PoP の名前の解決で引いて決める（[ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md)）。

| 場面 | 引く名前 | つなぐ先 |
| --- | --- | --- |
| 復号した接続の要求 | `Host`（HTTP/2 は `:authority`） | 名前を引いた IP |
| 復号しない接続 | SNI → CONNECT の名前 → `dns_name` | 名前を引いた IP |
| 名前のない接続 | — | 元の送り先の IP（IP の段の判定） |
| 引いた先が PoP の管理ネットワーク・RFC 1918・リンクローカル・PoP 自身 | — | つながずに止める |

- 接続の池の鍵は `(tenant_id, 送り出しの IP の組, 名前, ポート, ALPN, 信頼の型)`。テナントをまたいで使い回さない。テナントの中では利用者をまたいで使い回し、NTLM・Negotiate の認証を受けた接続は利用者の接続に固定する。
- 送り出しの IP の組（共用か専用か）は、テナントのバンドルの設定にあり、pop-and-network の領域が IP を割り当てる（[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)）。
- SaaS のテナントの制限の見出しを足す設定（[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)）は、見出しの段の判定の結果として、送り先への要求に足す。

### 4.6 止めた画面と注意の画面

要求の種類で出し分ける。正本は DT-PRX-002 で、[ADR-0026](../decisions/0026-block-and-coach-response-delivery.md) の表と同じものを、ここで ID を付けて持つ。

DT-PRX-002（利用者への応答）：

| 要求の種類 | 判定の段 | 動作 | 応答 | `coach` の許し |
| --- | --- | --- | --- | --- |
| 画面の移動 | 見出し | `block` | 403 と止めた画面 | — |
| 画面の移動 | 見出し | `coach`（利用者が分かる） | 302 で注意の画面へ | 理由を書いたら作る（既定 60 分） |
| 画面の移動 | 見出し | `coach`（利用者が分からない） | 403 と止めた画面 | 作らない |
| 画面の中の要求・API | 見出し | `block`・`coach` | 403 と短い本文。クライアントに通知 | 作らない |
| どれでも | 本文 | `block` | 送り先を止め、403 と短い本文。クライアントに通知 | — |
| 復号しない接続 | SNI | `block`・`coach` | TLS を張らずに閉じる。クライアントに通知 | 作らない |
| 画面の移動 | 見出し | 許しのある `(tenant, user, app, rule)` への `coach` | 送り先へ通す | 期限まで使う |

- 「画面の移動」は `Sec-Fetch-Mode: navigate`、または `Sec-Fetch-*` がなく `Accept` が `text/html` を先に含む要求とする。
- 止めた画面と注意の画面は `notify.<brand>.<domain>` の名前で `inline-proxy` が出す。テナントの言葉（規則の名前、問い合わせ先、理由の欄の説明）はバンドルで配る。
- 画面は WCAG 2.2 AA（[quality.md](../quality.md) の 2.2 節）。止めた画面には、規則の名前、アプリ、時刻、問い合わせ先、取引の ID（問い合わせの時に伝える短い ID）を出す。URL の問い合わせの文字列は出さない。

### 4.7 HTTP の厳しい解析

RFC 9110・9112・9113 に沿って厳しく受け、あいまいなものは拒む。互換の問題は、解析を緩めずに復号しない規則で逃がす（[ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md)）。

- 拒むものと数の上限は ADR-0027 の表が正本。要点は、`Content-Length` と `Transfer-Encoding` の両方、見出しの折り返し、HTTP/2 の接続に固有の見出し、見出しの合計 64 KiB 超え、同時の流れ 100 本超え、取り消しの連打（1 秒に 200 本超え）。
- 拒んだ取引はイベントに `http_malformed` と下位の種類を書く。テナントごとの数を見張り、急に増えたら攻撃か互換の問題の兆しとして調べる。

### 4.8 障害の報告

`inline-proxy` は、部品の障害を `failure-mode` の型で報告し、`decide_on_failure` の結果を執行する（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。自分で通す・止めるの分岐を書かない。

| 報告する障害 | 起きる所 | 時間の予算 |
| --- | --- | --- |
| `leaf_cert.timeout`・`leaf_cert.error`（F03・F04） | `pop-keyservice` が葉を返せない（HSM の障害、時間切れ） | 葉の取得 50ms（[tls-interception.md](tls-interception.md) の 6 節） |
| `dlp_inline.timeout`・`dlp_inline.error`（F07・F08） | 本文の段の照合の時間切れ・誤り | 1 つの本文 2 秒 |
| `dlp_inline.queue_full`（F14） | 写しの池が空 | 池の待ち 500ms |
| `malware_scan.timeout`・`malware_scan.error`（F05・F06）、`malware_scan.queue_full`（F14） | `scan-broker` の時間切れ・誤り・待ちのあふれ | 1 ファイル 1 秒（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)） |
| 利用者が分からない（F09） | 見出しに `user_ref` がない・対応が古い | — |
| ログの送り出し（F11） | 検査した取引のイベントを、`log-spool` が受けられない | 通信は止めない（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| 検査せずに通す記録を書けない（F22） | `log-spool` が、ディスクに書いたと返さない | 100ms |

- 決定表の結果が「通して後で調べる」なら、本文の写しを dlp の領域の経路へ渡し、写しを持てなければイベントに `inspection_skipped` と理由のコードを書く。写しはプロセスのメモリにあるので、渡し終える前に止まると失う。失ったことは、dlp の領域の照らし合わせで見つける（[dlp.md](dlp.md) の 4.7 節）。

### 4.9 例：個人の Dropbox への 8 MiB のアップロードを止める

[README.md](README.md) の 1.3 節の流れ A を、`inline-proxy` の中の時刻で追う。テナント T（利用者 2,000 人）の営業部の社員が、自宅の回線（上り 50 Mbps）から、マイナンバーを 120 件含む 8 MiB の xlsx を、個人の Dropbox に画面の中の要求（XHR）でアップロードする。接続は既に復号済みで、送り先への接続は池にある。

```mermaid
sequenceDiagram
    participant U as 社員のブラウザ
    participant P as inline-proxy
    participant D as dlp-match
    participant S as Dropbox

    Note over U,P: 0ms 要求の見出しが届く
    P->>P: 0.2ms 見出しの段。個人のインスタンスへの upload、DLP の規則が候補に残る
    P->>S: 0.3ms 見出しを送る
    U->>P: 0〜1,342ms 本文 8 MiB（50 Mbps）
    P->>S: 本文を流す（最後の 64 KiB を除く）
    P->>D: 写し 8 MiB を照合する
    Note over P: 1,342ms 終わりの印を受ける。最後の 64 KiB は待たせたまま
    D-->>P: 1,650ms マイナンバーの一致 120 件
    P->>P: 1,650ms 本文の段の判定 block
    P->>S: RST_STREAM（最後の 64 KiB と終わりの印は送らない）
    P-->>U: 403 と短い本文。クライアントに通知
    P->>P: DLP のインシデントのイベント（一致の文字は書かない）
```

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 本文が届く時間 | 8 MiB × 8 ÷ 50 Mbps ≒ 1.34 秒 | 回線の速さ。PoP の外の時間 |
| 見出しの段の判定 | 0.2ms | NFR-003（p99 200µs） |
| 最後のバイトから判定まで | 308ms | NFR-002 の 10 MiB 以下 p95 500ms の中（この文書の測り方の解釈は 10 節） |
| 写しのメモリ | 8 MiB（64 KiB の塊 128 個）をテナント T の池から | [ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md) |
| 送り先に届いた本文 | 8 MiB − 64 KiB。終わりの印は届かない | 送り先は不完全なアップロードとして捨てる見込み（上位の SaaS の振る舞いを互換の試験で確かめる） |
| 利用者に見えるもの | XHR への 403。ブラウザの画面には出ず、クライアントの通知に規則の名前が出る | DT-PRX-002 の 5 行目 |

- 同じ操作が会社のインスタンス（テナントが登録したチームの ID）なら、見出しの段で DLP の規則が候補に残らず、本文の段に回らない。写しは取らない。
- 同じ 8 MiB を照合している間にテナント T の池が空だったら、500ms 待ち、取れなければ `dlp_inline.queue_full` を報告する。`balanced` の型では、承認していない送り先へのアップロードなので止める（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表）。

## 5. 障害のときの振る舞い

通すか止めるかは、すべて [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表で決まる。ここは `inline-proxy` 自身の障害と、その検知と回復を書く。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `inline-proxy` のプロセスの停止 | `tunnel-gw` のソケットの接続の失敗、PoP の健康の検査 | その機械の接続は切れる。`tunnel-gw` は同じ機械の新しい流れを受けず、PoP の中の負荷の分散が別の機械へ送る（pop-and-network の領域） | 自動で再起動。バンドルと葉の 1 段目は空から始まり、2 段目から埋まる |
| `tunnel-gw` の停止 | `inline-proxy` への受け渡しが止まる | その機械の新しい流れが来ない。`inline-proxy` の既存の接続は続く | 自動で再起動 |
| `pop-keyservice` の停止 | 葉の取得の失敗 | 1 段目にない葉は `leaf_cert.error` を報告 | PoP の 2 つ目の `pop-keyservice` へ切り替え（[tls-interception.md](tls-interception.md)） |
| `scan-broker` の停止 | 依頼の失敗 | `malware_scan.error` を報告 | `scan-broker` の再起動（url-categories-and-threat-protection の領域） |
| `log-spool` が受けない | 書き込みの失敗・待ち | 検査した通信は止めない。プロセスの中に 30 秒分ためて渡し直し、あふれたら捨てた数を数える。検査せずに通す通信は、F22 で止める | `log-spool` の回復の後に渡し直す |
| 送り先の障害（接続できない、時間切れ） | 接続の失敗 | 502・504 と短い本文。イベントに理由 | — |
| メモリの不足の兆し（池の使用率 90%） | 計測 | 新しい本文の段の取引が池を待つ（[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md)） | 負荷の分散で機械を足す（capacity の領域） |

## 6. 上限

| 項目 | 既定（S1） | 根拠 |
| --- | --- | --- |
| 1 つの PoP の同時の接続（利用者の側） | 約 100 万本の見込み（業務時間の端末 4 万 × 1 台 25 本） | 本システムの見込み。`traffic-profile-poc` と `proxy-throughput-poc` で直す |
| 1 台の端末の同時の接続 | 1,000 | [ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| ClientHello の大きさ | 16 KiB | 本システムの値 |
| 要求と応答の見出し | 合計 64 KiB、200 個 | [ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md) |
| HTTP/2 の同時の流れ（利用者の側の接続ごと） | 100 | 同上 |
| HTTP/2 の取り消し | 1 本の接続で 1 秒に 200 本まで | 同上 |
| 本文の検査の写し | 1 つの本文 20 MiB、64 KiB の塊 | [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、[ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md) |
| 最後の部分の待たせ | 64 KiB と終わりの印 | [ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md) |
| 送り先の接続の池 | 池ごとに 64 本、遊んでいる接続は 60 秒で閉じる | [ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md) |
| 送り先への接続の時間切れ | 接続 5 秒、TLS の握手 10 秒、応答の見出し 60 秒 | 本システムの値。互換の試験で直す |
| 遊んでいる利用者の接続 | HTTP/1.1 は 60 秒、HTTP/2 は 300 秒（`GOAWAY`） | 本システムの値 |
| `coach` の許し | 既定 60 分（5〜480 分） | [ADR-0026](../decisions/0026-block-and-coach-response-delivery.md) |

## 7. セキュリティ

- **要求の密輸と解析の誤り**：厳しい解析、拒否の側のテスト、ファジングで閉じる（[ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md)）。核の crate で `unsafe` を禁止する（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）。
- **判定のすり抜け**：SNI と IP、SNI と `Host` の食い違い、domain fronting を、名前から送り先を引くことで閉じる（[ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md)）。
- **PoP の内側への入り込み**：引いた送り先が PoP の管理ネットワークや私的な範囲なら、つながない。
- **テナントの取り違え**：受け渡しの相手のプロセスを OS で確かめ、`TenantContext` を作る場所を 1 つにする（[ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md)、[ADR-0060](../decisions/0060-tenant-context-capability-type.md)）。接続の池と `coach` の許しの鍵にテナントを含める。
- **テナントの秘密の残り**：本文の写しをディスク・スワップ・コアダンプに出さない。プロセスの system call を seccomp で絞る。
- **止めた画面の悪用**：`notify.<brand>.<domain>` の画面は、テナントの言葉をバンドルからだけ取り、要求の値（URL、問い合わせの文字列）を画面に出さない（反射の XSS を作らない）。
- **伏せる前の値**：`inline-proxy` は伏せる前の値を `log-spool` にだけ渡し、自分の計測とトレースには、テナントの ID・取引の ID・数・理由のコードだけを書く（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。

## 8. テスト

性質（PROP-PRX）：

| ID | 性質 |
| --- | --- |
| PROP-PRX-001 | 任意の接続の列で、接続の状態は DT-PRX-001 の遷移だけを通る。`rejected` で閉じた接続には、どの規則も当たらず、送り先への接続を作らない |
| PROP-PRX-002 | 任意の本文の分け方（塊の大きさ、chunked、HTTP/2 の DATA の枠）で、本文の段の判定の前に、本文の終わりの印と最後の 64 KiB が送り先に出ない |
| PROP-PRX-003 | 任意のテナントと要求の列で、送り先の接続の池のテナントと送り出しの IP が、要求の `TenantContext` と一致する |
| PROP-PRX-004 | 任意の HTTP/1.1・HTTP/2 の入力で、`inline-proxy` と送り先の模型の要求の区切りの解釈が一致するか、`inline-proxy` が拒む（密輸の型の集まりを含む） |
| PROP-PRX-005 | 見出しの段で決まった取引の判定は、本文の内容で変わらない。本文の段に回った取引だけ写しを持つ |

決定表（DT-PRX）：

| ID | 表 |
| --- | --- |
| DT-PRX-001 | 接続の遷移（4.2 節） |
| DT-PRX-002 | 利用者への応答と `coach` の許し（4.6 節） |
| DT-PRX-003 | 拒む HTTP の入力と上限（[ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md) の表） |

- 試験のベクトル：4.9 節の例、HTTP/1.1 の `Content-Length` と chunked の本文、HTTP/2 の DATA の枠の分け方、NTLM の送り先、SNI と `Host` の食い違い。期待する値は QA が持つ。
- 障害の注入：`pop-keyservice`・`scan-broker`・`log-spool` の停止、テナントの池の使い切り、送り先の時間切れ。結果が [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表の行と一致する（DT-FAIL）。
- 互換の試験：Playwright で、主なブラウザと上位の SaaS の操作（アップロード、ダウンロード、共有、ログイン）が復号の下で動く。壊れたものは互換の一覧か修正の Story にする。
- 負荷：朝のピーク（25 Gbps、7 万件/秒、新しい TLS の接続 2 万件/秒）で NFR-001・NFR-002 を満たす（[quality.md](../quality.md) の 2.2.1 節 H）。

## 9. Story の候補

| Story | 内容 | ADR |
| --- | --- | --- |
| `proxy-throughput-poc` | 1 台あたりの Gbps、新しい TLS の接続/秒、p99。`tunnel-gw` と同じ機械に置いたときの CPU の分け方 | 0002、0023 |
| `proxy-handoff` | PROXY protocol v2 の見出しと `HandoffContext`、相手のプロセスの確かめ、PROP-PRX-001 | 0023 |
| `proxy-http-core` | HTTP/1.1・HTTP/2 の両側、取引の組み立て、DT-PRX-001 | 0002 |
| `proxy-body-streaming` | 本文の写しと最後の部分の待たせ方、PROP-PRX-002 | 0024 |
| `upstream-pool-and-resolver` | 名前の解決、送り先の池、内側への接続の拒否、PROP-PRX-003 | 0025 |
| `block-and-coach-pages` | 止めた画面と注意の画面、出し分け、`coach` の許し、DT-PRX-002、アクセシビリティ | 0026 |
| `proxy-negative-and-fuzz` | 厳しい解析、密輸の型、HTTP/2 の攻撃の型、DT-PRX-003、PROP-PRX-004、ファジング | 0027 |
| `browser-compat-suite` | 実際のブラウザでの互換の試験、互換の一覧への追加の手順 | 0027 |

roadmap の E4 の `proxy-throughput-poc`・`proxy-http-core`・`proxy-body-streaming`・`block-and-coach-pages`・`proxy-negative-and-fuzz`・`browser-compat-suite` に対応し、`proxy-handoff`・`upstream-pool-and-resolver` を足す。

## 10. 未解決の問い

| 問い | いつ・どう決めるか |
| --- | --- |
| NFR-002 の「DLP の内側の検査 p95 500ms」をどこから測るか。この文書は「本文の最後のバイトを受けてから判定まで」と読んだ | 統合で README の NFR-002 にこの測り方を書いた（dlp・observability と同じ。2026-12-21）。QA の承認を待つ |
| `tunnel-gw` と `inline-proxy` を同じ機械に置いたときの CPU の分け方と、1 台の性能 | `proxy-throughput-poc` |
| 1 つの PoP の同時の接続の数（6 節の 100 万本は見込み） | `traffic-profile-poc` |
| 止めたときに送り先に残る不完全な本文の扱い（上位の SaaS ごと） | `browser-compat-suite` と saas-app-catalog-and-inline-casb の領域 |
| クライアントの通知の出し方（OS の通知、頻度の抑え） | steering-and-client の領域 |
| 本家の解析の上限、接続の使い回し、通知の出し分け | 公式の資料で確かめられなかった（**未検証**） |

## 11. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.2 節に PROP-PRX・DT-PRX の接頭辞を足し、8 節の表のとおりに ID を付ける（E4）。
- 2.2.1 節 H の互換に、止めた後に送り先に残る本文の確かめ（上位の SaaS）を足す。
- 2.2 節の拒否の側のテストに、要求の密輸の型の集まり（CL.TE、TE.CL、TE.TE、HTTP/2 から HTTP/1.1 への変換）と HTTP/2 の取り消しの連打を足す。
- `inline-proxy` の system call の許可の一覧（seccomp）と、本文をファイルに書く呼び出しがないことを CI の関門にする。

### runbooks

- [runbooks/README.md](../runbooks/README.md) のアラートに、`http_malformed` のテナントごとの急増（攻撃か互換の問題の兆し）と、テナントの検査のバッファの池の使用率 90% を足す。
- 互換の問題の問い合わせの手順（再現の記録、互換の一覧への追加の spec、テナントへの知らせ）を新しい runbook の候補にする（`compat-exception.md`）。

### data-model

| 表・置き場所 | 主な列 |
| --- | --- |
| バンドル（Protocol Buffers）`HandoffContext` | `tenant_id`、`entry`、`user_ref`、`device_id`、`posture`、`orig_dst`、`dns_name`、`cert_serial`、`cert_not_after` |
| バンドル テナントの通知の設定 | `tenant_id`、言葉（規則の名前の表示、問い合わせ先、理由の欄の説明）、`coach` の許しの期限（規則ごと） |
| 目録のバンドル 互換のための復号しない一覧 | 名前、理由のコード、再現の記録の ID、追加した spec |
| イベント（取引）に足す項目 | `transaction_id`、`http_malformed` の下位の種類、`aborted`、`coach` の理由と許しの期限、送り出しの IP の組 |

## 未決の問い（intent へ）

- なし（PM・法務の判断を要する新しい問いはない）。
