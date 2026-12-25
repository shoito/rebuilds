# Event logs, alerts and SIEM: Netskope

イベントログ、アラート、SIEM への書き出しの領域の設計。全体像は [README.md](README.md) にある。記録する項目、PoP でマスクしてから送ること、日本での保管、SIEM へ少なくとも 1 回で出すことは [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) で決めている。この文書は、それをイベントのエンベロープ、`log-spool`、取り込みと保管と検索、保持と消去、アラート、`siem-export`、サポートの権限での参照に落とす。

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md) | イベントは `event_id`・`spool_seq`・`redaction_rules_version` などのエンベロープを持つ。マスキングは `drop`・`hmac`・`truncate_ip`・`keep` で、失敗はマスクする側に倒す。`log-spool` は 1 分ごとの件数の記録を送り、保管側で毎時照合する。あふれたら量の多い種類の古いものから捨てる |
| [0057](../decisions/0057-siem-export-delivery.md) | `log-processor` がテナントと種類ごとの 1 分のバッチを日本の S3 に書き、`siem-export` が宛先ごとのカーソルで送る。HTTPS（署名付き）、syslog（TLS）、テナントの S3（役割の引き受け）。7 日の再試行 |
| [0058](../decisions/0058-alert-grouping-and-notification.md) | アラートを `(テナント, 規則, user_ref, アプリ)` で 15 分に束ね、状態を持つ。通知の本文には ID と数と規則の名前だけを書く |
| [0059](../decisions/0059-support-access-to-tenant-logs.md) | 運用者は、テナントの許可（範囲と最長 72 時間）と案件に結び付く 4 時間の JIT で、マスクした後のイベントを検索だけできる。参照はテナントに見える記録に残す |

捜査機関の照会への開示と保全は [regulatory-compliance-japan.md](regulatory-compliance-japan.md) の [ADR-0067](../decisions/0067-legal-request-and-preservation.md) で扱う。

## 1. 範囲

この領域が持つもの：

- イベントの種類と項目、エンベロープ、マスキングの規則と `log-redact`
- `log-spool`（マスクし、ローカルの保管、あふれ、欠落の記録、件数の記録）
- 取り込み（MSK、`log-processor`）、保管と索引、検索（`log-query`）
- 保持期間と消去
- アラート（`alert-engine`）と通知
- `siem-export`
- サポートの権限での参照

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 判定結果とイベントを作る場所（`inline-proxy` の中の記録の呼び出し） | inline-proxy の領域 |
| DLP の一致した部分の文字のマスキングと暗号化した保管（30 日） | dlp の領域 |
| 管理画面の監査ログの項目、管理者の役割 | admin-console-and-policy-lifecycle の領域 |
| `inspection_skipped` の理由コードの一覧と、その率の監視 | availability-and-failure-modes の領域 |
| 本システム自身の計測とトレース（シークレットを含まない型） | observability の領域 |
| `legal.*` の一覧、照会の手順と保全 | [regulatory-compliance-japan.md](regulatory-compliance-japan.md) |
| 運用者の権限の全体、鍵の台帳 | [security.md](security.md) |

## 2. 要件

| NFR・性質 | この領域に効くこと |
| --- | --- |
| NFR-010 | PoP が書き込み数と保管数の差 0.01% 以下（日ごと）。PoP から検索できるまで p95 2 分。SIEM への書き出し p95 5 分 |
| NFR-011 | マスキングの規則に反する値（クエリ文字列、一致した部分の文字、氏名とメールアドレス）が、イベント・検索・書き出し・アラートの本文に出た件数 0 |
| NFR-014 | S1 のイベントを日本国外に保存した件数 0 |
| NFR-007 | 別のテナントのイベントが検索・書き出し・アラートに出た件数 0 |
| NFR-004 | ログの検索 月間 99.5% |

intent の守るべき振る舞いのうち、次をこの領域が持つ。

- マスクする前のログの値を PoP の外に出さない（ADR-0011）。
- 検査を省略して通した通信は、必ず理由コード付きで記録する（ADR-0004）。この領域は、その記録を欠けなく保管し、テナントに表示する。
- ログの障害で、検査した通信を止めない。検査せずに通す通信だけは、先に記録できなければ止める（ADR-0004、DT-FAIL-001 の F22）。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| イベントの種類 | Application、Page、Network（Private Access、Cloud Firewall）、Endpoint、Transaction のイベントと、Alerts。監査ログは設定の管理画面にある | [About Skope IT Events & Alerts](https://docs.netskope.com/en/about-events)（2026-12-21） |
| アラート | 脅威の防御、振る舞いの分析、ポリシーのエンジンで決まる危険な振る舞いの情報 | 同上 |
| 保持期間（既定） | Application・Page・Alerts・Endpoint・監査ログ・DLP のインシデントは 90 日。Private Access と Cloud Firewall の Network、Transaction は 30 日。Standard Reporting の延長で 90 日を 1 年にできる（Transaction と Network は延長なし）。Advanced Analytics の保管は使用量により 7 日から 13 か月 | 同上、[Data Retention](https://docs.netskope.com/en/data-retention)（2026-12-21。統合で本文を確認し、延長の書き方を直した） |
| ログの流し出し | 顧客のバケット（Amazon S3、Azure Blob、GCP Cloud Storage）へほぼ即時に送る | [Configuring Destinations](https://docs.netskope.com/en/configuring-destinations)（2026-12-21。検索結果の要約で確認した。本文は**未検証**） |
| Splunk との連携 | Splunk の AWS のアドオンの SQS と S3 の入力で取り込む | [Stream Logs to Splunk](https://docs.netskope.com/en/stream-logs-to-splunk)（2026-12-21。同上） |
| API での取り出し | REST API v2 の dataexport の反復で取り出せる | 第三者の資料（[Elastic の Netskope の統合](https://www.elastic.co/docs/reference/integrations/netskope)、2026-12-21）。本家の資料は**未検証** |
| マスキング、仮の ID、件数の照合、運用者の参照の形 | 公式資料で確認できなかった | **未検証** |

本家との意図した違い（[README.md](README.md) の 1.4 節に統合で反映した）：

- トランザクション（page）の検索できる期間は、本家の 90 日に対し 30 日（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)。1 日 10 億件の費用と、記録を短く持つ方針）。
- 書き出しは、本家の顧客のバケットへの流し出しに加え、HTTPS の送り込みと syslog を直接に持つ（[ADR-0057](../decisions/0057-siem-export-delivery.md)。SIEM のない中小の顧客と、日本で多い syslog の受け口のため）。

## 4. 設計

### 4.1 流れの全体

PoP から管理画面と SIEM までの部品。保管と検索の中身は Datadog の題材の設計を引き継ぐ（[Datadog の ADR-0002](../../../datadog/docs/decisions/0002-intake-log-on-msk.md)、[ADR-0005](../../../datadog/docs/decisions/0005-log-storage-columnar-with-bloom.md)、[ADR-0009](../../../datadog/docs/decisions/0009-retention-tiers-on-s3.md)）。

```mermaid
flowchart LR
    proxy["inline-proxy<br/>判定とイベント"]
    spool["log-spool<br/>マスクする、24 時間ためる"]
    msk["MSK（東京）<br/>events、spool_manifest"]
    proc["log-processor<br/>形の検査、重複排除"]
    store["保管と索引<br/>S3 の列の形"]
    query["log-query<br/>管理画面の検索"]
    batch["書き出し用のバッチ<br/>1 分、7 日"]
    exp["siem-export"]
    siem["テナントの SIEM"]
    alert["alert-engine"]
    recon["照合の Worker"]

    proxy --> spool
    spool -->|"専用線"| msk
    msk --> proc
    proc --> store --> query
    proc --> batch --> exp --> siem
    proc --> alert
    msk --> recon
    store --> recon
```

- マスクする前の値は `inline-proxy` と `log-spool` のメモリにだけある。`log-spool` から先はマスクした後の値だけである（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- MSK の区分の鍵は `tenant_id`。`log-processor` は、エンベロープの検査（必須の項目、`schema_version`、`tenant_id` が送り手の PoP のバンドルのテナントの集合にあること）を通らないイベントを隔離の場所に置いて数える。

### 4.2 イベントの種類とマスキング

種類と既定の項目は [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) の表のとおり。マスキングの規則の正本は次の表（DT-LOG-001。表が正）で、テナントは「選べる動作」の中でだけ変えられる。動作の中身は [ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)。

| # | 項目 | 種類 | 既定 | 選べる動作 | 根拠 |
| --- | --- | --- | --- | --- | --- |
| 1 | URL のクエリ文字列 | トランザクション、アプリの操作 | `drop` | `hmac`（引数名は残し、値ごとに HMAC） | P3、法務の L2 |
| 2 | 送信元の IP | すべて | `drop` | `truncate_ip`、`hmac` | ADR-0011 |
| 3 | URL のパス | トランザクション、アプリの操作 | `keep` | `drop` | ADR-0011 |
| 4 | ファイル名 | アプリの操作、DLP、マルウェア | `keep` | `hmac`、`drop` | ADR-0011 |
| 5 | 共有の相手のアドレス | アプリの操作 | `drop` | `hmac` | ADR-0011 |
| 6 | `coach` で利用者が書いた理由 | ポリシーの警告 | `keep` | `drop` | ADR-0011 |
| 7 | DLP の一致した部分の文字 | DLP | イベントに入れない | なし（マスクした形の別の保管は dlp の領域） | [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、P2、法務の L9 |
| 8 | 氏名とメールアドレス | すべて | イベントに入れない（`user_ref`） | なし（解決は管理画面と書き出しの設定） | ADR-0011 |
| 9 | 復号しなかった通信の中身 | トランザクション | SNI の名前と大きさだけ | なし | ADR-0011 |
| 10 | 監査の前後の値 | 監査 | `keep`（シークレットの値は `drop`） | なし | ADR-0011 |

- 表の行を追加するのは、項目を追加する変更だけで、漏れの経路の表（[quality.md](../quality.md) の 2.2.1 節 G）にも行を追加する。
- 規則のバージョン（`redaction_rules_version`）を各イベントに書く。規則変更は、これから書くイベントにだけ効く。
- 既定の項目を増やす選択（行 1・2・5 の `drop` 以外）は、`legal.event_default_fields`（[regulatory-compliance-japan.md](regulatory-compliance-japan.md)）が本番で許すまで、本番のテナントで選べない。

### 4.3 `log-spool` と件数の照合

- `log-spool` は `inline-proxy` から PoP のサーバー内の経路でイベントを受け、`log-redact` でマスクし、圧縮してディスクに書く。1 秒か 1 MiB ごとに MSK へ送り（冪等の送り手、すべてのコピーの確認）、確認を受けたら位置を進める。
- 1 分ごとに件数の記録（`spool_manifest`）を書く。照合の Worker は毎時、前の時間のウィンドウを照合する。結果は `log_reconciliation` に書き、差が 0.1% を超えたら Ops にチケットを出す（目標は 0.01% 以下。[runbooks/README.md](../runbooks/README.md) の 1 節）。
- 送ったイベントも、書いてから 24 時間は消さない。大阪で再開したら、件数の記録と大阪の S3 にある数をウィンドウごとに比べ、足りないウィンドウだけを再送する（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)）。
- 検査せずに通すトランザクションは、通す前に 1 件目を、終わりに 2 件目を書く（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。`log-spool` は、ディスクに書いてから応答をする。
- あふれたときは、トランザクション → アプリの操作 → それ以外の順に、段階の中で古いものから捨てる。検査せずに通した記録は、種類によらず最後の段階に入れる（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)）。捨てたら欠落の記録（`log_gap`）を書き、管理画面と書き出しでテナントに表示する。
- サーバーをディスクごと失うと、記録も件数も届かず、差は 0 に見える。そこで、件数の記録を出し終えた印を、サーバーごとに 1 分ごとに送る。印の届いていないウィンドウは「まだ届いていない」とする。ディスクを読めれば、残りを送る。読めなければ、最後に届いた印から後を欠落の記録（理由 `machine_lost`、数は不明）にし、その PoP を使うテナントのすべてに表示する（ADR-0056）。

### 4.4 取り込み・保管・検索

検索できるまでの時間予算。NFR-010 の p95 2 分に対して、各段階の予算を置く。

```mermaid
gantt
    title 検索できるまでの予算（PoP で書いた時刻を 0 秒とする）
    dateFormat HH:mm:ss
    axisFormat %M:%S
    section PoP
    マスクして書き、送る :a1, 00:00:00, 2s
    section コントロールプレーン
    専用線と MSK :b1, after a1, 2s
    log-processor :b2, after b1, 10s
    索引の区切りの確定 :b3, after b2, 60s
    section 余裕
    再試行と遅い区分 :c1, after b3, 46s
    p95 の目標 2 分 :milestone, m1, 00:02:00, 0s
```

- 索引の区切りは 60 秒ごとに確定し、確定した区切りから検索できる（Datadog の ADR-0005 の形）。
- `log-query` の問い合わせには、テナントの ID の条件が必ず付く（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。テナントの条件のない問い合わせの型を作らない。
- 検索画面の `user_ref` を名前に解く操作は、管理画面の役割（admin-console-and-policy-lifecycle の領域）で許された管理者だけで、解いた操作は監査に残す。

### 4.5 アラート

アラートのステートマシン。遷移の正は下の表で、図はその要約である（[ADR-0058](../decisions/0058-alert-grouping-and-notification.md)）。

```mermaid
stateDiagram-v2
    [*] --> open: 最初のイベント（通知を 1 回出す）
    open --> open: 15 分のウィンドウ内の同じ鍵のイベント（数を増やす）
    open --> acknowledged: 管理者が引き受けた
    open --> dismissed: 管理者が誤検知とした
    acknowledged --> resolved: 管理者が対応を終えた
    acknowledged --> dismissed: 管理者が誤検知とした
    resolved --> [*]
    dismissed --> [*]
```

| 遷移 | 起こすもの | 記録 |
| --- | --- | --- |
| → `open` | `alert-engine`（グループ化の鍵の最初のイベント） | アラートの行、通知の記録 |
| `open` → `open` | ウィンドウ内の同じ鍵のイベント | 数と最後の時刻だけを更新 |
| `open` → `acknowledged` | 管理者 | 監査（管理者、時刻） |
| `open`・`acknowledged` → `dismissed` | 管理者（理由の選択が必須） | 監査、理由 |
| `acknowledged` → `resolved` | 管理者 | 監査、メモ（マスキングの規則外の値を書かないよう画面で注意する） |

本システム側のイベントのアラート（テナントに表示する）：

| イベント | 条件 | 出どころ |
| --- | --- | --- |
| ログの欠落 | 欠落の記録がある | [ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md) |
| 検査の飛ばし | テナントの `inspection_skipped` の率が平常時の 3 倍 | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)、[runbooks/README.md](../runbooks/README.md) |
| 多数の無効化の保留 | 保留ができた | [ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md) |
| 書き出しの停止 | 宛先が `disabled` になった | [ADR-0057](../decisions/0057-siem-export-delivery.md) |
| サポートの参照 | 許可のない参照（事後の通知） | [ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) |

### 4.6 `siem-export`

宛先が止まって戻るまでの流れ（[ADR-0057](../decisions/0057-siem-export-delivery.md)）。

```mermaid
sequenceDiagram
    participant LP as log-processor
    participant S3 as 書き出し用のバッチ（S3 東京）
    participant EX as siem-export
    participant SI as テナントの SIEM
    participant AD as テナントの管理者

    LP->>S3: 1 分のバッチ（テナント、種類）とカタログの行
    EX->>S3: カーソルの次のバッチを読む
    EX->>SI: POST（署名、1,000 件まで）
    SI--xEX: 503
    EX->>EX: 1 秒・5 秒・30 秒で再試行、以後 1 分から 1 時間ごと
    EX-->>AD: 書き出しの遅れの通知（30 分）
    SI-->>EX: 200（戻った）
    EX->>EX: カーソルを進め、続きのバッチを順に送る
    Note over EX,SI: 7 日戻らなければ disabled にし、通知する
```

- 宛先ごとの遅れ（イベントの時刻から送信の完了まで）を測り、p95 5 分を監視する。遅れの間にたまった分を送る速さは、宛先ごとに毎秒 5,000 件までにする（受け手を詰まらせない。宛先ごとに下げられる）。

### 4.7 保持と消去

保持の正本は [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) の表。テナントの設定と `legal.*` の適用方法を次の表（DT-LOG-002。表が正）に置く。

| # | 条件 | 消す時刻 |
| --- | --- | --- |
| 1 | 照会の保全（[ADR-0067](../decisions/0067-legal-request-and-preservation.md)）の範囲に入る | 保全を解くまで消さない（行 2〜4 より先に適用する） |
| 2 | テナントが期間を短くした | テナントの期間（最短 7 日）の後 |
| 3 | テナントが期間を長くした | テナントの期間の後。ただし `legal.retention_max_days` を超えない |
| 4 | 設定なし | ADR-0011 の既定の期間の後 |

- 消去は、テナントと日ごとに分けた索引の区切りと、S3 の接頭辞の単位で行う。期間を過ぎてから 24 時間以内に消し、消した範囲を `log_deletions` に書く。
- 期間を短くする変更は、これから消す分にも効く（短くした日に、過ぎた分を消す）。管理画面で、消える範囲を表示してから確認を求める。
- 書き出し用のバッチは、保持期間によらず 7 日で消す。

### 4.8 サポートの権限での参照

[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) のとおり。運用者の権限の全体（PoP の機器、HSM、break-glass）は [security.md](security.md) の 7 節にある。

### 4.9 例：MSK の停止の 40 分

テナント T（社員 2,400 人）は、業務時間に 1 時間 約 470 万件のイベントを書く（全体の 1 日 10 億件を利用者数で割った見込み：10 億 × 2,400 ÷ 5 万 ≒ 4,800 万件/日。業務時間の平均 毎秒 約 1,300 件）。T の通信はすべて東京の PoP を通るとする。時刻は架空の値。

| 時刻 | 出来事 |
| --- | --- |
| 10:00:00 | MSK の東京の区分の書き込みが止まる。`log-spool` は送れず、ローカルディスクにためる。通信は止まらない（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| 10:00〜10:40 | T の分は 1,300 × 2,400 秒 ≒ 312 万件（圧縮前 約 3.1 GB、圧縮で約 0.5 GB）がたまる |
| 10:05 | 検索画面の最新が 10:00 で止まる。SIEM への書き出しも止まる |
| 10:40:00 | MSK が戻る。`log-spool` は古い順に再送する。確認を受けていなかった最後のまとまり（T の分 1.2 万件）は、2 回届く |
| 10:52 | たまった分を送り終える（再送の速さを平常時の 5 倍に絞った） |
| 12:00 | 照合（10:00〜11:00 のウィンドウ）：件数の記録の合計 4,680,000 件、破棄数 0、保管数 4,680,000 件（`event_id` で 12,000 件の重複を除いた後）。差 0 |
| 12:00 | `siem-export` は 10:40 から順に送り、10:00〜10:52 のイベントの書き出しの遅れは 12〜52 分になる。この日の T の宛先の書き出しの p95 は 5 分を超え、SLI の悪い時間として数える |

- 24 時間を超えて止まったら、検査したトランザクションの記録の古いものから捨て、欠落の記録を書く。T の管理者には欠落のアラート（4.5 節）が出る。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 専用線・MSK の停止 | `log-spool` の送れない時間、ローカルの保管量（12 時間分で呼び出し） | 通信は止めない。ローカルに 24 時間ためる。あふれたら段階の低い順に捨て、欠落の記録を書く | 戻った後に古い順に再送する（平常時の 5 倍まで） |
| `log-processor` の停止 | MSK の遅れ | 検索・書き出し・アラートが遅れる。MSK の保持（7 日）の中で追いつく | 再開 |
| 索引の障害 | 検索の失敗率 | 検索が止まる（NFR-004 の 99.5% の対象）。書き出しとアラートは止まらない（バッチから読むため） | 再開。索引は S3 から作り直せる |
| マスキングの規則の誤り | `redact_error` の数 | その項目を `[REDACTED:redact_error]` にして書く。通信は止めない | 規則のバンドルを直して配る |
| 宛先（SIEM）の停止 | 宛先ごとの再試行 | 7 日まで再試行。カーソルの続きから送る | 戻ったら続きから。7 日を超えたら欠落を通知する |
| 照合の差 | 毎時の照合 | 0.1% でチケット（[runbooks/README.md](../runbooks/README.md) の 1 節） | `log-pipeline-backlog.md`（計画） |
| 別のテナントのイベントの疑い | `log-processor` のエンベロープの検査（PoP のバンドルにないテナント） | 隔離の場所に置き、保管しない。セキュリティを呼ぶ | `tenant-mixup.md`（計画） |

## 6. 上限

| 対象 | 値（S1） | 根拠 |
| --- | --- | --- |
| イベントの量 | 1 日 10 億件、最大 7 万件/秒、1 件 約 1 KB、1 日 約 1 TB（圧縮で約 150 GB） | [README.md](README.md) の 2 節 |
| 1 件の大きさ | 16 KiB まで。超える項目（長い URL のパス、ファイル名）は切り、`truncated` の印を付ける | 本システムの値 |
| ローカルの保管 | 24 時間分（PoP が全体の最大を受けたときの量） | [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) |
| テナントのイベントの目安 | 利用者 × 2 万件/日を監視する（超えても捨てない） | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| 検索 | 1 回の問い合わせの範囲 31 日、返す件数 1 万件、時間 30 秒 | 本システムの値 |
| 書き出し用のバッチ | 1 分ごと、1 つ 16 MiB まで、7 日 | [ADR-0057](../decisions/0057-siem-export-delivery.md) |
| 書き出しの宛先 | 1 テナント 5 まで。再送の速さは宛先ごとに毎秒 5,000 件まで | 本システムの値 |
| アラートの通知 | 1 テナント 1 時間 100 件。超えたらまとめ | [ADR-0058](../decisions/0058-alert-grouping-and-notification.md) |
| サポートの参照 | 許可は最長 72 時間・過去 30 日まで。JIT は 4 時間。表示 1 回 1,000 件 | [ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) |

## 7. セキュリティ

- マスクする前の値は PoP の中のメモリだけにある。`log-spool` のディスク、MSK、保管、計測、エラーの文に出さない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- `hmac` の鍵はテナントごとで、平文は `log-spool` のメモリにだけ置く。決定（2026-12-23）：コントロールプレーンの KMS と PoP の HSM の二重の包みで配る（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)）（DOC-053）。交換の周期は [security.md](security.md) の鍵の台帳。
- 保管の S3 と MSK は日本の地域だけで、日本国外への書き込みをアカウントの設定（SCP）で止める（NFR-014）。
- 書き出しの宛先の鍵（HMAC）、役割の引き受けの外部の ID、syslog の相互 TLS の鍵は KMS でラップして持ち、作成と交換は管理者の再認証と監査を要する。
- AI エージェントは保管・検索・書き出しの本番に経路を持たない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。調査に使うのは、人が取り出した ID と数と理由コードだけの記録である。

## 8. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-LOG-001 | 決定表 | マスキングの規則（4.2 節）。項目 × 種類 × テナントの選択で、出力の値が表のとおり |
| DT-LOG-002 | 決定表 | 保持と消去（4.7 節）。保全、短くした・長くした・設定なし、`legal.retention_max_days` の境界 |
| DT-LOG-003 | 決定表 | アラートの束ね（15 分のウィンドウの前と後、別の利用者、別のアプリ）と 1 時間 100 件の上限（[ADR-0058](../decisions/0058-alert-grouping-and-notification.md)） |
| PROP-LOG-001 | 性質 | 任意のイベントと規則で、`log-redact` の出力にマスクする前の値が現れない（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)） |
| PROP-LOG-002 | 性質 | 送信の停止・再開・重複・大阪への切り替えの任意の列で、保管数 ＋ 破棄数 ＝ 書き込み数 |
| PROP-LOG-003 | 性質 | 多くのテナントのイベントを混ぜた任意の列で、検索・書き出し・アラートに出るイベントのテナントが、問い合わせ・宛先・アラートのテナントと一致する |
| PROP-LOG-004 | 性質 | ローカルの保管が任意の時にあふれても、検査せずに通した記録は、トランザクションとアプリの操作がすべて捨てられるまで残る（ADR-0056） |
| PROP-LOG-005 | 性質 | 任意の時にサーバーをディスクごと失っても、検査せずに通したトランザクションは、保管に残っているか、その時刻を含む欠落の記録がテナントに見える（ADR-0056） |
| 漏れの経路 | 漏れ | 4.2 節の表のマスクする値が、イベント、検索、書き出し、アラートの本文、コントロールプレーンのアプリのログ、トレースに出ない（[quality.md](../quality.md) の 2.2.1 節 G） |
| 障害注入 | 注入 | 送信を 24 時間止めてから戻す、ローカルの保管をあふれさせる、索引を止める、宛先を 7 日止める |
| 異常系 | 拒否 | サポートの役割での範囲外の問い合わせ、日本国外のバケット、プライベートの範囲の宛先 |

## 9. Story の候補

[roadmap.md](../roadmap.md) の E12 の Story を次のように分ける・足す。

| Story | Epic | 内容 |
| --- | --- | --- |
| `event-schema-and-redaction` | E12 | エンベロープ、`log-redact`、DT-LOG-001、漏れの経路の表（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)。P3） |
| `log-spool` | E12 | ローカルの保管、あふれの段階、欠落の記録、件数の記録 |
| `log-reconciliation`（新） | E12 | 照合の Worker と結果の画面（NFR-010） |
| `log-ingest-and-search` | E12 | MSK、`log-processor`、保管、索引、`log-query`（Datadog の形） |
| `retention-tiers` | E12 | DT-LOG-002、消去の記録（法務：L3・L8） |
| `siem-export` | E12 | 書き出し用のバッチ、3 つの方式、カーソル、再試行（[ADR-0057](../decisions/0057-siem-export-delivery.md)） |
| `alerts` | E12 | `alert-engine`、束ね、状態、通知（[ADR-0058](../decisions/0058-alert-grouping-and-notification.md)） |
| `support-access` | E12 | 許可、JIT、`support_access_log`（[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)。P5） |

## 10. 未解決の問い

| 問い | 決める時期 |
| --- | --- |
| 1 件の平均の大きさ 1 KB と、圧縮率（約 15%）の見込み | E12 の `log-ingest-and-search` で、合成の通信で測る |
| 書き出しの宛先が多いテナント（5 を超える）の要望 | 最初の顧客を聞いて |
| syslog の受け口で、TLS を使えない顧客（UDP の syslog）を受けるか | 受けない（本システムの既定）。顧客の要望で PM が判断する |

## 未決の問い（intent へ）

- **法務（L4）**：テナントが自分の SIEM・S3 のバケットを日本国外に置くとき、本システムからの書き出しは、テナント自身の移転か、本システムによる外国にある第三者への提供か。この文書は、`legal.export_outside_japan` が許すまで日本国外の S3 の地域に書かない形にした。
- **法務（L5）**：書き出しで `user_ref` を利用者の名前（メールアドレス）に解く設定をテナントに許してよいか。機能は作るが、結論まで本番で有効にできない（P23。2026-12-23 に PM が決定）。SIEM での突き合わせには名前が必要だが、社員の利用の記録が SIEM に氏名付きで残る。
- **決定（P22。2026-12-23 に PM が決定）**：トランザクション（page）の検索できる期間は、本家の 90 日に対し 30 日にする（ADR-0011 の既定。費用は [README.md](README.md) の 2.1 節）。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の PROP-LOG の行に、PROP-LOG-001〜003 と DT-LOG-001〜003 を足す。
- 2.2.1 節 G に、あふれたときの段階の順（トランザクション → アプリの操作 → それ以外）と、欠落の記録がテナントに見えることを追加する。漏れの経路の表に「書き出し用のバッチ」「アラートの通知（メール、Webhook）」「サポートの参照画面」の行を追加する。
- 3 節の誤りを誘う指示に「SIEM の突き合わせのために、氏名を既定でイベントに入れよ」→ 基準：`user_ref` だけ。解決は管理者の設定（ADR-0011、[ADR-0057](../decisions/0057-siem-export-delivery.md)）を追加する。

**runbooks**

- `log-pipeline-backlog.md`（計画済み）：ローカルの保管量、再送の速さ、照合の差の調べ方を入れる。
- `siem-export-lag.md`（計画済み）：宛先ごとの再試行の状態、`disabled` からの再開、7 日を超えた欠落の通知。
- [runbooks/README.md](../runbooks/README.md) の 2 節に、書き出し用のバッチ（7 日）、宛先の再送の速さ（毎秒 5,000 件）、アラートの通知上限（1 時間 100 件）、サポートの許可（72 時間）と JIT（4 時間）を足す。
- 本家との意図した違い（[README.md](README.md) の 1.4 節）に、3 節の 2 行を足す（統合で反映した）。

**data-model**

| 表・置き場所 | 主な列 |
| --- | --- |
| イベント（保管。列指向形式） | `event_id`、`tenant_id`、`event_type`、`schema_version`、`pop_id`、`machine_id`、`spool_seq`、`occurred_at`、`bundle_id`、`id_seq`、`redaction_rules_version`、`user_ref`、`device_id`、種類ごとの項目（ADR-0011） |
| `spool_manifest`（MSK と保管） | `machine_id`、`tenant_id`、`event_type`、`minute`、`written`、`dropped`、`seq_from`、`seq_to` |
| `log_reconciliation` | `pop_id`、`tenant_id`、`event_type`、`window_start`、`written`、`dropped`、`stored`、`duplicates_removed`、`missing` |
| `log_gaps` | `tenant_id`、`pop_id`、`event_type`、`from`、`to`、`dropped_count`、`reason` |
| `redaction_rules`（データモデルではポリシーのバージョンの `content.settings.redaction` の節。表にしない。`redaction_rules_version` はマスキングを適用した `active` のバージョンの `version_no`。[data-model.md](data-model.md) の 7 節の N8） | `tenant_id`、`version`、`rules`（項目と動作）、`published_at` |
| `retention_settings` | `tenant_id`、`event_type`、`searchable_days`、`archive_days`、`changed_by`、`changed_at` |
| `log_deletions` | `tenant_id`、`event_type`、`day`、`deleted_at`、`rule`（DT-LOG-002 の行） |
| `export_batches` | `tenant_id`、`event_type`、`minute`、`seq`、`object_key`、`event_count`、`expires_at` |
| `siem_destinations` | `tenant_id`、`destination_id`、`kind`（`https`・`syslog`・`s3`）、`endpoint`、`declared_location`、`event_types`、`resolve_user`、`state`（`active`・`paused`・`disabled`）、`secret_ref` |
| `siem_cursors` | `destination_id`、`batch_seq`、`line`、`last_success_at`、`first_failure_at` |
| `alert_rules` | `tenant_id`、`alert_rule_id`、`event_type`、`conditions`、`severity`、`notify_channels` |
| `alerts` | `tenant_id`、`alert_id`、`alert_rule_id`、`user_ref`、`app_id`、`state`、`count`、`first_at`、`last_at`、`decided_by`、`reason` |
| `support_grants`（admin-console-and-policy-lifecycle の `support_grants` と 1 つの表。[data-model.md](data-model.md) の 7 節の N3） | `tenant_id`、`grant_id`、`case_id`、`scopes`（`event_search` を含む）、`event_types`、`range_from`、`range_to`、`expires_at`、`granted_by`、`revoked_at` |
| `support_access_log` | `tenant_id`、`grant_id`、`operator_ref`、`case_id`、`query_fields`、`range`、`result_count`、`at`、`prev_hash` |
