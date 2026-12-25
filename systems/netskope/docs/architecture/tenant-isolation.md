# Tenant isolation: Netskope

テナント分離の設計。テナントの決定、`TenantContext`、鍵とキャッシュと索引の分け方、リソースの上限と公平な待ち、コントロールプレーンの RLS、大きなテナントの専用の組（S2）、監視用テナントを持つ。全体像は [README.md](README.md) にある。

| 対象 | 決定 |
| --- | --- |
| 共有のプロキシでテナントを接続の最初に決め、型で運び、鍵・キャッシュ・索引・ログを分け、リソースの上限と公平な待ちでノイジーネイバーを抑える | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| `TenantContext` を作れる場所を 1 つにし、テナントの表を型で引かせる。テナントの決め方の表 | [ADR-0060](../decisions/0060-tenant-context-capability-type.md) |
| リソースの保証分と借用の上限、DRR | [ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| PoP のテナントのデータキーを KMS と PoP の HSM の両方でラップする | [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) |
| `tunnel-gw` から `inline-proxy` への文脈の受け渡し | [ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md)（[inline-proxy.md](inline-proxy.md)） |
| HSM の中のテナントの鍵の分け方 | [ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)（[tls-interception.md](tls-interception.md)） |

## 1. 範囲

この領域が持つもの：

- テナントの決め方の規則（DT-TEN-001）と、決める場所
- `tenant-context` の crate：`TenantContext`、`TenantMap`、`TenantScoped`
- PoP の中で分けるもの（バンドル、リーフ証明書、DLP の索引、検査結果のキャッシュ、接続の池、`coach` の許可、イベント）の分け方の一覧
- テナントごとのリソースの保証分と借用の上限、DRR の待ち行列
- PoP のテナントのデータキーのラップの方法
- コントロールプレーンのテナントの分け方（RLS、ログの区画）の引き継ぎ
- 監視用テナント A と B
- 大きなテナントの専用の組（S2 で検討）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 端末証明書の発行と失効、明示型プロキシの認証方式 | identity-and-provisioning（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| HSM の構成と CA の状態 | [tls-interception.md](tls-interception.md) |
| 上限を超えた後に通すか止めるか | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| PoP ごとのリソースの量（`R_conn` などの値） | capacity |
| ログの保管と検索の区画の作り | event-logs-alerts-and-siem（Datadog の引き継ぎ） |
| 運用者のテナントのデータへの入り方 | security、event-logs-alerts-and-siem（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md) の形） |

## 2. 要件

| NFR | この領域に効くこと |
| --- | --- |
| NFR-007 | 別のテナントのポリシー・リーフ証明書・DLP の索引・イベントが使われた・見えた件数 0 |
| NFR-013 | 1 テナントの平常時の 10 倍の負荷で、他のテナントの追加遅延の p99 の悪化 10% 以内 |
| NFR-008 | テナントの CA の鍵を、他のテナントの接続の署名に使わない（鍵のラベルの照合） |
| NFR-006 | コントロールプレーンの障害時も、PoP のサーバーの再起動でテナントのシークレットを開けられる（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） |

intent の守るべき振る舞いのうち、「テナントをまたいで、CA・リーフ証明書・ポリシー・DLP の索引・ログを使わない」をこの領域が持つ。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 専用線の接続のテナントの分け | NewEdge Express Connect では、テナントの通信に 802.1Q の VLAN を付け、データセンターのテナントごとの VRF に結ぶ | [NewEdge Express Connect](https://docs.netskope.com/fr/newedge-express-connect)（2026-12-21。検索結果の要約で確認した。本文は**未検証**） |
| テナントの処理場所 | EU の中での処理を求める顧客は、テナントの通信を EU のデータセンターだけに通すよう絞れる | Netskope Community の [Let's Talk Data Plane Selection](https://community.netskope.com/t5/Next-Gen-SWG/Let-s-Talk-Data-Plane-Selection/td-p/2788)（2026-12-21。検索結果の要約。利用者の投稿で**未検証**） |
| 国内での処理 | 送信、処理、保管、後処理のメタデータを国内に閉じる構成を、約 20 か国の顧客が選べる（日本は記事に挙がっていない） | [Help Net Security（2026-05-29）](https://www.helpnetsecurity.com/2026/05/29/netskope-newedge-network-enhancements/)（2026-12-21） |
| テナントが追加した信頼する CA | 追加したテナントにだけ効く | [Certificates](https://docs.netskope.com/en/certificates)（2026-12-21） |
| データプレーンをテナントで共有するか、テナントごとに分けるか、リソース上限の方式 | 公式資料で確認できなかった | **未検証** |

本家と違う振る舞いを選んだものはない（本家の分け方が**未検証**のため）。

## 4. 設計

### 4.1 分けるものの一覧

PoP とコントロールプレーンで、テナントごとに分けるもの。新しい表やキャッシュを追加するときは、この表に行を追加してから実装する。

| もの | 置き場所 | 分け方 | 引き方 |
| --- | --- | --- | --- |
| ポリシーバンドル | `inline-proxy` のメモリ | テナントごとのバンドル（署名とテナントを確認して入れ替え。[ADR-0006](../decisions/0006-policy-model-and-compilation.md)） | `TenantMap<Bundle>` |
| 発行 CA の鍵 | HSM | 鍵のラベルに `tenant_id`。署名の直前に照合 | `TenantScoped<SignReq>`（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)） |
| リーフ証明書 | 1 段目・2 段目のメモリ | テナントごとの LRU の表 | `TenantMap<LeafCache>`（[ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md)） |
| DLP の完全一致・指紋の索引 | `inline-proxy` のメモリと PoP のディスク | テナントごとの表。ディスクはテナントのデータキーで暗号化 | `TenantMap<DlpIndex>`（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） |
| 検査結果のキャッシュ（ハッシュ） | `scan-broker` のメモリ | テナントごとの表（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） | `TenantScoped<ScanReq>` |
| 送信先の接続の池 | `inline-proxy` のメモリ | 池の鍵にテナントと送信元 IP | `TenantMap<Pool>`（[ADR-0025](../decisions/0025-upstream-connection-pool-and-destination.md)） |
| `coach` の許可 | `inline-proxy` のメモリ | `(tenant_id, user_ref, app_id, rule_id)` | `TenantMap<Grants>`（[ADR-0026](../decisions/0026-block-and-coach-response-delivery.md)） |
| 相互 TLS の記録、事前に作る名前の回数 | `pop-keyservice` | テナントごとの表 | `TenantMap` |
| 本文の検査のコピー | `inline-proxy` のメモリ | テナントの池から取る | 池の型が `TenantContext` を要する（[ADR-0024](../decisions/0024-body-buffering-in-memory-with-hold.md)） |
| イベント | `log-spool` → コントロールプレーン | `TenantContext` からだけテナントを付ける。コントロールプレーンではテナントの区画 | イベントの組み立ての型（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |
| テナントの設定・ポリシー・利用者 | Aurora | FORCE RLS と `SET LOCAL app.tenant_id` | [Auth0 の ADR-0002](../../../auth0/docs/decisions/0002-tenancy-and-isolation.md) の形 |
| 名前解決の結果 | `inline-proxy` のメモリ | 分けない（公開の情報） | — |
| カタログのバンドル、URL の分類のバンドル、信頼リストのバンドル | `inline-proxy` のメモリ | 分けない（全テナントで共通。[ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)） | — |

### 4.2 テナントの決定

テナントは、接続の最初の 1 か所（`tunnel-gw`）で決め、`inline-proxy` にはヘッダーで渡す（[ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md)）。決め方の正本は DT-TEN-001 で、[ADR-0060](../decisions/0060-tenant-context-capability-type.md) の表と同じものを、ここで ID を付けて持つ。

DT-TEN-001（テナントの決め方）：

| 入口 | 証拠 | 決めるテナント | 利用者 | 記録 |
| --- | --- | --- | --- | --- |
| クライアントのフロー | 有効な端末証明書 | 証明書のテナント | 証明書の利用者 | — |
| クライアントのフロー | 失効・期限切れ・バンドルにない証明書 | 決めない（フローを拒否する） | — | PoP の計測（テナントのイベントにはしない） |
| 明示型プロキシ | プロキシの名前（TLS の SNI の `proxy-<tenant>.<brand>.<domain>`） | 名前のテナント | `<brand>_pa` の Cookie の利用者。なければ [DT-ID-003](identity-and-provisioning.md)（復号後に認証へ転送し、転送できない通信は事務所の外では止める。[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)） | 送信元の IP が別のテナントの事務所なら `tenant_evidence_conflict` |
| 明示型プロキシ | 名前はあるが、どのテナントのものでもない（解約したテナント名など） | 決めない（止める。事務所の IP に落とさない） | — | PoP の計測（テナントのイベントにはしない） |
| 明示型プロキシ | 名前なし（PAC の `HTTPS` の型を使えないブラウザ。`proxy.<brand>.<domain>:8080`）、送信元の IP が登録した事務所の範囲 | 事務所の IP のテナント | 同上 | — |
| 明示型プロキシ | 名前なし、登録した範囲外 | 決めない（どのテナントの規則も適用せずに止める） | — | PoP の計測（テナントのイベントにはしない） |

- 事務所の送信元の IP の範囲は、全テナントで重ならないことを DB の除外の制約で守る（`tenant_office_ranges` の `cidr` に GiST の除外の制約。[Airbnb の日付の範囲の排他](../../../airbnb/docs/decisions/0002-availability-representation-and-double-booking.md)と同じ形）。
- 長い接続の途中で端末証明書が失効したら、`inline-proxy` はヘッダーの `cert_serial` をバンドルの失効リストと照合し、その接続の新しいトランザクションを止める（NFR-012）。

### 4.3 TenantContext の型

[ADR-0060](../decisions/0060-tenant-context-capability-type.md) の形。

- `TenantContext` を作る関数は、`tunnel-gw` の `from_entry_evidence` と、`inline-proxy` の `from_handoff` の 2 つだけ。外から組み立てる関数を持たない。
- テナントごとの表は `TenantMap<T>` で、`get(&TenantContext)` だけを持つ。全テナントを回すのは、数を数える型（件数、メモリの量）だけ。
- PoP の中の部品の間（`inline-proxy` → `pop-keyservice`・`scan-broker`・`log-spool`）の依頼は `TenantScoped<Req>` で送り、相互 TLS の上だけに流す。
- `TenantId` の中身を取り出すのは、イベントの符号化とバンドル署名の照合の 2 か所だけ（clippy の `disallowed-methods`）。
- `tenant-context` の crate の変更は、テックリードと QA の承認を要する（CODEOWNERS）。

### 4.4 リソースの上限と公平な待ち

[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) の形。超えたときの扱いの正本は DT-TEN-002。

DT-TEN-002（リソースの上限を超えたとき）：

| リソース | 保証分 | 借用の上限 | 超えたとき | 障害の報告 |
| --- | --- | --- | --- | --- |
| 同時接続 | `R_conn × w ÷ Σw` | `min(利用者の数 × 200, R_conn × 25%)` | 2 秒待たせ、超えた分を拒否する | なし（拒否した数を記録） |
| 1 台の端末の同時接続 | — | 1,000 | その端末の新しい接続を拒否する | なし（テナントに通知する） |
| 本文の検査のバッファ | `R_buf × w ÷ Σw` | `R_buf × 20%` | 500ms 待たせる | `dlp_inline.queue_full`（DT-FAIL-001 の F14） |
| 検査エンジンへの依頼 | DRR の重み `w` | `R_scan × 20%` | DRR の待ち行列で待つ | あふれたら `malware_scan.queue_full`（F14）、時間予算を超えたら `malware_scan.timeout`（F05・F06） |
| リーフ証明書の作成 | DRR の重み `w` | `R_mint × 20%`（毎秒） | 待つ | 50ms を超えたら `leaf_cert.timeout`（F03・F04） |
| 帯域 | — | 置かない | 監視で通知する | — |
| ログのイベント | — | 置かない（利用者数 × 2 万件/日を目安に監視する） | ローカルにためる | — |

- 重み `w` は契約の利用者数（最小 100）。`Σw` は、その PoP にフローが来ているテナントの和。契約の数はポリシーバンドルと一緒に配る。
- 保証分を超えて借りている分は、他のテナントが保証分を求めたときに、新しい依頼から返す。

### 4.5 PoP のテナントのデータキー

[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) の形。PoP のサーバーの起動時に、コントロールプレーンに頼らずにデータキーを開けるフロー。

```mermaid
sequenceDiagram
    participant PS as policy-service（コントロールプレーン）
    participant KMS as KMS（テナントの鍵）
    participant AG as pop-agent
    participant KS as pop-keyservice と HSM
    participant P as inline-proxy

    PS->>KMS: データキーを作りラップする（wrapped_by_kms）
    PS->>PS: PoP の HSM のラップ用公開鍵でラップし直す（wrapped_by_pop_hsm）
    PS-->>AG: バンドルと一緒に wrapped_by_pop_hsm を配る
    AG->>AG: PoP のディスクに置く
    Note over AG,P: サーバーの再起動（コントロールプレーンが止まっていてもよい）
    P->>KS: wrapped_by_pop_hsm を開ける依頼（TenantScoped）
    KS-->>P: データキー（メモリだけ）
    P->>P: DLP の索引を開けて読み込む
```

- PoP の HSM のラップ用の鍵は、PoP ごとに HSM の中で作り、取り出せない。交換・停止すると、コントロールプレーンが `wrapped_by_kms` から再ラップして配る。
- データキーのローテーションは 1 年ごと。

### 4.6 コントロールプレーン

コントロールプレーンのテナントの分け方は、他の題材の設計を引き継ぎ、ここでは設計し直さない。

- Aurora：FORCE RLS と `SET LOCAL app.tenant_id`、UUIDv7（[Auth0 の ADR-0002](../../../auth0/docs/decisions/0002-tenancy-and-isolation.md)、roadmap の `aurora-and-rls`）。
- ログの保管と検索：テナントの ID で分けた区画と、検索と書き出しの RLS（[Datadog の ADR-0003](../../../datadog/docs/decisions/0003-tenancy-cells-and-isolation.md)、[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- 管理画面の API のレート制限：テナントごと（[Salesforce の ADR-0005](../../../salesforce/docs/decisions/0005-tenancy-and-governor-limits.md) の考え方）。値は admin-console-and-policy-lifecycle の領域が決める。
- バンドルの署名：テナントのポリシーバンドルは、テナントの公開記録と照合してから署名する（[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)）。バンドルにはテナントの ID が入り、`pop-agent` はバンドルのテナントと、配られた先のテナントの表の行が一致することを確認する（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。

### 4.7 監視用テナント

本番に、監視用テナント `canary-a` と `canary-b` を置き、`watch` のアカウントの監視用端末から 5 分ごとに確認する（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。

```mermaid
sequenceDiagram
    participant WA as 監視用端末 A
    participant WB as 監視用端末 B
    participant P as PoP（東京・大阪）
    participant SIM as saas-sim の送信先

    WA->>P: canary-a の証明書でフローを開く
    P->>SIM: 確認の URL へ（canary-a の規則は block）
    P-->>WA: ブロック画面（canary-a の言葉）
    WA->>WA: リーフ証明書の発行 CA が canary-a の CA か
    WB->>P: canary-b の証明書で同じ URL
    P->>SIM: canary-b の規則は allow
    SIM-->>WB: 応答
    WB->>WB: リーフ証明書の発行 CA が canary-b の CA か
    Note over WA,WB: どれかが違えば page（NFR-007）
```

- 確認すること：互いの規則が当たらない、リーフ証明書の発行 CA が自分のテナントの CA、ブロック画面の言葉が自分のテナントのもの、イベントが自分のテナントの検索にだけ出る（監視用テナントの管理の API で確認する）。
- 監視用テナントの利用者は合成の利用者で、`saas-sim` だけに通す。本物の SaaS のアカウントは使わない（AGENTS.md）。
- 両方の PoP で確認する。監視用端末は PoP を指定してつなぐ。

### 4.8 大きなテナントの専用の組（S2 で検討）

[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) は、大きなテナントに専用プロキシの組を選べるようにすることを S2 で検討するとした。S1 では作らない。S2 で検討するときの形の候補だけを書く（ADR はそのときに起票する）。

- 専用の組は、PoP の中の `tunnel-gw`＋`inline-proxy` のサーバーの組をそのテナントだけに割り当てる。HSM はそのテナントだけ別の区画にする（[ADR-0028](../decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md)）。
- 割り当てと移動は、ServiceNow の専用セルとテナントの移動の形（[ServiceNow の ADR-0056](../../../servicenow/docs/decisions/0056-dedicated-cells-and-tenant-moves.md)）を参照する。
- コントロールプレーンとポリシーのモデルは共有のまま。

### 4.9 例：1 つのテナントの急増

月曜の 09:00、東京の PoP に 30 テナントすべてのフローが来ている（`Σw` = 50,000）。テナント X（契約の利用者 5,000 人、`w` = 5,000）で、大きなファイルの配布の誤りから、本文の検査依頼が平常時の 10 倍になった。PoP の値は例のために置いたもので、本番の値は capacity の領域が決める。

| 項目 | 値 |
| --- | --- |
| PoP の検査エンジンの同時の依頼 `R_scan` | 400（例の値） |
| X の保証分 | 400 × 5,000 ÷ 50,000 = 40 |
| X の借用の上限 | 400 × 20% = 80 |
| X の平常時の同時の依頼 | 25 → 急増で 250 を求める |
| 他の 29 テナントの平常時の同時の依頼の合計 | 225 |

1. X は 80 まで使い、残りの 170 は X の DRR の待ち行列で待つ。待ちが X の時間予算（1 ファイル 1 秒）を超えた依頼は `malware_scan.timeout` になり、X の型（`balanced`）の決定表で扱われる。実行形式のダウンロードなら止め、その他は通して後で調べ、`inspection_skipped` を書く。
2. 他の 29 テナントが使えるのは 400 − 80 = 320 で、平常時の 225 を超える。他のテナントの依頼は待ち行列で待たない。
3. 同時接続も同じ形で、X の借用の上限は `min(5,000 × 200, R_conn × 25%)`。`R_conn` を 100 万本とすれば 25 万本で、利用者数 × 200 = 100 万本より先に効く（[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) で追加した上限）。
4. 負荷試験で、この場面の他のテナントの p99 の悪化が 10% 以内（NFR-013）であることを確認する。CPU とネットワークの共有による悪化は、この表の外にあるので、試験で測る。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| ヘッダーのテナントがバンドルにない（新しいテナントのバンドルがまだ届かない） | `inline-proxy` の受け付け | どの規則も適用せずに閉じる | バンドルの到着。新しいテナントの開始手順で、バンドルの適用を確認してから端末の登録を再開する |
| 監視用テナントの確認失敗 | `watch` の 5 分ごとの確認 | page（SEV1 の候補）。テナントの取り違えの疑いとして、該当の PoP の drain を判断 | [runbooks/incident-response.md](../runbooks/incident-response.md) |
| PoP の HSM の 2 台の停止の中のサーバーの再起動 | データキーを開けられない | そのサーバーは DLP の完全一致の索引を読めない。DLP の規則の評価は `dlp_inline.error`（DT-FAIL-001 の F07・F08） | HSM の回復。負荷の分散で別のサーバーへ |
| コントロールプレーンの障害中のサーバーの再起動 | — | `wrapped_by_pop_hsm` で開けて動き続ける | — |
| 1 テナントの急増 | 借用の量の計測、上限で拒否した数 | DT-TEN-002 | 急増の原因をテナントと調べる |
| 事務所の IP の範囲の登録の重なり | DB の除外の制約 | 登録を拒否する | テナントの管理者が範囲を直す |

## 6. 上限

| 項目 | 既定（S1） | 根拠 |
| --- | --- | --- |
| テナント数 | 30（S2 300、S3 2,000） | [architecture/README.md](README.md) の 2 節 |
| 重み `w` の最小 | 100 | [ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| 同時接続の借用の上限 | `min(利用者の数 × 200, R_conn × 25%)` | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| 1 台の端末の同時接続 | 1,000 | [ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) |
| 検査のバッファ、検査の依頼、リーフ証明書の作成の借用の上限 | PoP のリソースの 20% | 同上 |
| 監視の確認間隔 | 5 分 | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| データキーのローテーション | 1 年 | [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) |

## 7. セキュリティ

- **テナントの取り違え**：`TenantContext` を作る場所を 2 つにし、テナントの表を型で引かせる（[ADR-0060](../decisions/0060-tenant-context-capability-type.md)）。受け渡しの相手のプロセスを OS で確認する（[ADR-0023](../decisions/0023-tunnel-gw-to-proxy-handoff.md)）。
- **テナントを名乗る**：事務所の IP の範囲は全テナントで重ならない。認証は IdP と端末証明書に任せる（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)）。
- **ノイジーネイバーと攻撃の通信**：保証分と借用の上限、端末ごとの上限（[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md)）。HTTP/2 の攻撃の型は接続の段階で止める（[ADR-0027](../decisions/0027-strict-http-parsing-and-compat-exceptions.md)）。
- **サーバーの盗難**：PoP のディスクのテナントのシークレットは、テナントのデータキーで暗号化し、データキーは PoP の HSM と KMS でラップする（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)）。
- **同じプロセスの欠陥**：Rust の安全な部分だけで書き（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）、プロパティベーステストと監視用テナントで確認し続ける。

## 8. テスト

性質（PROP-TEN）：

| ID | 性質 |
| --- | --- |
| PROP-TEN-001 | 任意の受け渡しのヘッダーの列で、`TenantContext` のテナントがヘッダーの `tenant_id` と一致し、`from_entry_evidence`・`from_handoff` の外で作られない |
| PROP-TEN-002 | 多くのテナントの接続（クライアント、明示型プロキシ、事務所の IP）を混ぜた任意の列で、判定に使ったバンドル・リーフ証明書の発行 CA・DLP の索引・検査結果のキャッシュ・接続の池・`coach` の許可・記録したイベントのテナントが、すべて接続のテナントと一致する。テナントを決められない接続はどの規則も適用せずに止まる |
| PROP-TEN-003 | テナント A のデータキーで、テナント B の索引を開けられない。`wrapped_by_pop_hsm` は、作った PoP の HSM でだけ開けられる |
| PROP-TEN-004 | 任意の依頼の列で、フローのあるテナントが受ける量は、長い区間で保証分以上。どのテナントも借用の上限を超えない |
| PROP-TEN-005 | 任意の証拠の組で、テナントの決定が DT-TEN-001 のとおりになる。プロキシの名前のある明示型プロキシは、送信元の IP のテナントに左右されない |

決定表（DT-TEN）：

| ID | 表 |
| --- | --- |
| DT-TEN-001 | テナントの決め方（4.2 節） |
| DT-TEN-002 | リソースの上限を超えたとき（4.4 節） |

- 生成器：テナント 2〜50、それぞれの CA・バンドル・DLP の索引・送信元の IP の範囲。接続を混ぜて並行に流し、バンドルの入れ替え、リーフ証明書のキャッシュの追い出し、HSM の再接続、サーバーの再起動を混ぜる（[quality.md](../quality.md) の 2.2.1 節 B）。
- コンパイルの検査：`TenantMap::get` に `TenantContext` 以外を渡すコードがコンパイルに通らない（compile-fail のテスト）。
- 負荷試験：4.9 節の場面（1 テナントの 10 倍）で NFR-013。
- 本番：監視用テナントの 5 分ごとの確認（4.7 節）。

## 9. Story の候補

| Story | 内容 | ADR |
| --- | --- | --- |
| `tenant-context-type` | `TenantContext`・`TenantMap`・`TenantScoped`、作る関数の 2 つの入口、compile-fail のテスト、PROP-TEN-001 | 0007、0060 |
| `tenant-entry-evidence` | DT-TEN-001、事務所の IP の範囲の除外の制約、`tenant_evidence_conflict`、PROP-TEN-005 | 0060 |
| `per-tenant-resource-limits` | 保証分と借用の上限、DRR、端末ごとの上限、DT-TEN-002、PROP-TEN-004 | 0007、0061 |
| `pop-tenant-data-keys` | `wrapped_by_kms` と `wrapped_by_pop_hsm`、起動時の開け方、PROP-TEN-003 | 0062 |
| `tenant-isolation-property-suite` | PROP-TEN-002 の生成器と、4.1 節の一覧のすべての表 | 0007 |
| `canary-tenants` | 監視用テナント A と B、5 分ごとの確認 | 0007 |

roadmap の E13 の `tenant-context-type`・`per-tenant-resource-limits`・`canary-tenants` に対応し、`tenant-entry-evidence`・`pop-tenant-data-keys`・`tenant-isolation-property-suite` を追加する。

## 10. 未解決の問い

| 問い | いつ・どう決めるか |
| --- | --- |
| PoP ごとのリソースの量（`R_conn`・`R_buf`・`R_scan`・`R_mint`） | capacity の領域、`proxy-throughput-poc` |
| [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) の「同時接続 = 利用者数 × 200」は、大きなテナントで PoP の全体を超えうる。[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) で `R_conn × 25%` の上限を追加した | Dev（テックリード）のレビュー |
| [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) の「データキーはコントロールプレーンの KMS でラップする」だけでは、コントロールプレーンの障害時の再起動で DLP の一部が止まる。[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) で PoP の HSM のラップ済みの鍵を追加した | Dev（テックリード）のレビュー |
| 大きなテナントの専用の組の形と、HSM の区画の数 | S2 の計画。`tls-mint-poc` で区画の上限を確認する |
| 本家のデータプレーンのテナントの分け方 | 公式資料で確認できなかった（**未検証**） |

## 11. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.2 節の PROP-TEN に、8 節の ID（PROP-TEN-001〜005、DT-TEN-001〜002）を付ける。
- 2.2.1 節 B の生成器に、サーバーの再起動と、コントロールプレーンへの専用線を切った状態での再起動（PROP-TEN-003）を足す。
- `tenant-context` の compile-fail のテストと、`TenantId` の中身の取り出しの lint を CI のゲートにする。
- 4.1 節の「分けるものの一覧」に行のない新しいテナントの表を、レビューで止める観点を 2.1 節に足す。

### runbooks

- [runbooks/README.md](../runbooks/README.md) のアラートに、監視用テナントの確認失敗（page、SEV1 の候補）、テナントの借用の量の急増、端末ごとの上限での拒否の急増を追加する。
- 監視用テナントの失敗の対応（どの PoP か、どの性質か、drain の判断、調査に通信の中身を使わない）を新しい runbook の候補にする（`tenant-mixup-suspected.md`）。

### data-model

| 表・置き場所 | 主な列 |
| --- | --- |
| Aurora `tenant_office_ranges` | `tenant_id`、`cidr`（全テナントで重ならない除外の制約）、`label`、`added_by` |
| Aurora `tenant_contracts` | `tenant_id`、`contracted_users`（重み `w`）、`effective_from` |
| Aurora `tenant_keys`（旧 `tenant_data_keys`。dlp の `tenant_edm_keys` と 1 つの表。[data-model.md](data-model.md) の 7 節の N10） | `tenant_id`、`key_kind`、`generation`、`wrapped_by_kms`、`kms_key_arn`、`created_at`、`retired_at` |
| Aurora `pop_wrapped_keys` | `tenant_id`、`key_kind`、`generation`、`pop_id`、`wrapped_by_pop_hsm`、`pop_hsm_key_label` |
| Aurora `canary_tenants` | `tenant_id`、役割（`a`・`b`）、確認の URL |
| バンドル テナントのリソースの設定 | `tenant_id`、`contracted_users`、端末ごとの上限 |
| イベントに追加する項目 | `tenant_evidence_conflict`、上限で拒否した理由コード |

## 未決の問い（intent へ）

- なし（PM・法務の判断を要する新しい問いはない）。
