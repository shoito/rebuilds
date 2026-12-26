# Architecture: Datadog

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。データモデルの正本（規約、ER 図、表の一覧、ファイルの形式、Aurora の外の置き場所、横断的な不変条件）は [data-model.md](data-model.md) と [data-model/](data-model/)。品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/datadog/docs/primer/index.html#glossary)の用語集にある。

## 1. 全体構成

### 1.1 コンテキスト

```
 利用者のシステム（ホスト、コンテナ、Kubernetes、サーバーレス、アプリ）
  <brand>-agent、OpenTelemetry の SDK と Collector、HTTP の API の送り手
      │ HTTPS（OTLP/HTTP、OTLP/gRPC、メトリクス・ログの API）。<Brand>-Api-Key
      ▼
┌──── 本システム（intake・otlp・api・app.<brand>.<domain>）────────────────────────────────┐
│  取り込み、メトリクス（TSDB とクエリ）、ログ（パイプライン、保存と検索）、トレース（組み立て、     │
│  サービスマップ）、モニターとアラート、ダッシュボード、SLO とインシデント、組織と権限、利用量の計測  │
└───────────────────────────────────────────────────────────────────────────┘
   ▲ Web の画面（運用の担当者、開発者）  ▲ 公開 API（アプリケーションキー）  │ 外向き
   │ SSO（SAML・OIDC）、SCIM               │ Terraform のプロバイダー         ▼
 利用者の組織の人                        利用者の自動化                     通知（メール、チャット、汎用の Webhook、
                                                                             オンコールのサービス）、課金のシステムへの利用量
```

### 1.2 コンテナ

```mermaid
flowchart TB
    src["利用者の環境<br/>agent、OpenTelemetry の SDK・Collector"]
    edge["エッジ<br/>NLB・CloudFront＋WAF"]
    gw["intake-gateway"]
    msk[("取り込みのログ（Amazon MSK）<br/>metrics、logs-raw → logs、spans、<br/>usage、derived-partials")]
    data["データプレーンのコンシューマー<br/>metrics-ingester、log-processor、log-indexer、<br/>trace-assembler、compactor、<br/>derived-metrics-aggregator"]
    q["query-engine"]
    ev["monitor-evaluator（slo-calculator）"]
    api["api・web-bff"]
    notif["relay（outbox）・notifier・<br/>notifier-egress"]
    meter["usage-aggregator"]
    s3[("S3（東京）")]
    aurora[("Aurora PostgreSQL")]
    valkey[("Valkey")]
    osaka[("大阪：S3 のコピー、<br/>Aurora Global Database")]

    src --> edge
    edge --> gw
    gw --> msk
    msk --> data
    data --> msk
    data --> s3
    data --> aurora
    q --> data
    q --> s3
    q --> valkey
    ev --> q
    ev --> aurora
    api --> q
    api --> aurora
    aurora --> notif
    msk --> meter
    meter --> aurora
    s3 -.-> osaka
    aurora -.-> osaka
```

すべてのコンテナと呼び出しの図は [infrastructure.md](infrastructure.md) の 14 節にある。

| コンテナ | 責務 |
| --- | --- |
| `<brand>-agent` | 利用者のホストで動く。ホスト・プロセス・コンテナ（Docker・containerd・Kubernetes の kubelet）のメトリクス、ファイルとコンテナのログの追跡、StatsD（タグの拡張）と OTLP の受け口。送れないときはディスクの待ち行列（既定 2 GB）にため、待って再送する。Rust の 1 つのバイナリ（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| `intake-gateway` | キーの確認、OTLP・StatsD・本システムの API の形式を内部の形式（Protobuf）に変換、タグの正規化と系列キーの計算、受け付けのウィンドウの確認、テナントの割り当て、MSK への書き込みの確定後に 202。状態を持たない（[ADR-0002](../decisions/0002-intake-log-on-msk.md)、[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)） |
| MSK | 取り込みのログ。信号ごとのトピック、テナントごとのパーティションの組（シャッフルシャーディング）。保持 24 時間。データプレーンの WAL（[ADR-0002](../decisions/0002-intake-log-on-msk.md)） |
| `metrics-ingester` | パーティションを受け持ち、直近約 2 時間（ブロックの書き出しまで最大で約 2 時間 15 分）をメモリのヘッドに持つ。系列の索引、カーディナリティの上限、1 時間のブロックを S3 へ書き出し、1 分・1 時間のロールアップを同時に作る。シャードごとに 2 つのレプリカ（[ADR-0004](../decisions/0004-tsdb-storage-engine.md)、[ADR-0006](../decisions/0006-cardinality-policy.md)） |
| `log-processor` | パイプライン（解析、付け替え、PII のマスク）、索引への振り分け（除外のフィルター、1 日の上限）、ログから作るメトリクス。結果を `logs` のトピックへ |
| `log-indexer` | 処理したログを列指向のセグメントにして S3 に置き、カタログ（Aurora）に載せる。セグメントごとにブルームフィルターと列の統計を持つ。アーカイブにも書く（[ADR-0005](../decisions/0005-log-storage-columnar-with-bloom.md)） |
| `trace-assembler` | `trace_id` でパーティションを分けたスパンをトレースごとにまとめ、テールサンプリングで残すものを決める。残したトレースを S3 へ。すべてのスパンから RED メトリクスとサービスマップの辺を作り、`metrics` のトピックへ（traces-and-sampling の領域） |
| `compactor` | 小さなセグメントとブロックのコンパクション、保持の層の移行（[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)）、保持期限の削除 |
| `query-engine` | クエリの IR の計画、時間とシャードへのファンアウトの展開、保存側での部分集計、マージ、結果のキャッシュ。テナントごとの公平なキュー（[ADR-0007](../decisions/0007-query-language.md)） |
| `monitor-evaluator` | モニターをシャードに分け、評価の時刻ごとに、取り込みのウォーターマークを待ってクエリを実行し、グループごとの状態を遷移させる。遷移を Aurora と outbox に書く（[ADR-0008](../decisions/0008-monitor-evaluation-model.md)）。同じバイナリ・同じシャードで `slo-calculator` が SLO の時の行を作る（[ADR-0049](../decisions/0049-slo-computation-and-burn-rate.md)） |
| `derived-metrics-aggregator` | ログから作るメトリクス、RED メトリクス、サービスマップの辺の部分の値を `derived-partials` から系列ごとに再集約し、1 系列を 1 つの書き手で `metrics` へ書く（[ADR-0032](../decisions/0032-index-routing-and-derived-metrics.md)、[ADR-0039](../decisions/0039-red-metrics-and-service-map-before-sampling.md)） |
| `live-tail`、`rehydrator`、`deletion-worker`、`limits-coordinator` | ライブテール（`logs` から画面へ）、アーカイブからのリハイドレート、削除請求と解約の消去、カーディナリティの持ち分の再配分（[logs-pipeline.md](logs-pipeline.md)、[ADR-0035](../decisions/0035-log-rehydration-jobs.md)、[ADR-0036](../decisions/0036-personal-data-deletion-tombstones.md)、[ADR-0017](../decisions/0017-cardinality-admission-via-control-records.md)） |
| `api`・`web-bff` | 管理プレーン。組織、利用者、役割、キー、モニター・ダッシュボード・SLO・インシデントの定義、利用量の表示。TypeScript・Hono |
| `relay`・`notifier`・`notifier-egress` | outbox を読み、通知（メール、チャット、Webhook、オンコールのサービス）を送る。重ねずに少なくとも 1 回。利用者の決める宛先へは、鍵も内部への経路も持たない `notifier-egress`（Lambda）が、専用の egress から送る（[ADR-0058](../decisions/0058-untrusted-senders-egress-and-operator-access.md)） |
| `usage-aggregator` | 取り込みの段階の利用量を時間ごとにまとめる（usage-and-billing の領域） |
| Aurora | 管理プレーンの正本（組織、利用者、定義、状態遷移、利用量）、ログのセグメントのカタログ。FORCE RLS |
| S3 | データプレーンの正本（ブロック、セグメント、トレース、アーカイブ、評価の記録）。大阪へ CRR |
| Valkey | クエリの結果のキャッシュ、キーの確認のキャッシュ、割り当ての調整。失ってよい |

原則は 6 つ。

- **取り込みのログを背骨にする。** 取り込みは MSK に書いて確定したら 202 を返す。保存・索引・組み立て・計測は MSK を読むコンシューマーで、互いに待たない。コンシューマーが遅れても、利用者への応答は遅れない。読み直しで同じ結果になるように作る（[ADR-0002](../decisions/0002-intake-log-on-msk.md)）。
- **時間で区切り、不変のファイルにする。** メトリクスは 1 時間のブロック、ログとトレースは数十秒〜数分のセグメントにして S3 に置き、書き換えない。コンパクションと保持は新しいファイルを書いて古いものを消す（[ADR-0004](../decisions/0004-tsdb-storage-engine.md)、[ADR-0005](../decisions/0005-log-storage-columnar-with-bloom.md)、[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)）。
- **計算をデータの近くへ押す。** クエリは保存側で絞り込みと部分の集計を行い、合わせる側には集計の途中の値（合計・個数・最小・最大、スケッチ）だけを返す。
- **テナントはすべての鍵の先頭に。** MSK のパーティションの組、系列キー、S3 のパス、キャッシュのキー、評価のシャードは `tenant_id` を持つ。割り当てと公平なキューを、取り込み・保存・クエリ・評価の各段階に置く（[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)）。
- **1 つのクエリの言語、1 つのエンジン。** 画面、API、モニター、SLO、ダッシュボードは同じ IR を同じエンジンで実行する（[ADR-0007](../decisions/0007-query-language.md)）。
- **評価は決定的に、ウォーターマークを見て。** モニターは取り込みのウォーターマークで「データがそろった」ことを確認してから評価し、入力のコピーを残して再生できるようにする（[ADR-0008](../decisions/0008-monitor-evaluation-model.md)）。

### 1.3 主要な流れ

**A. メトリクスを受け取り、クエリに出す**

1. エージェントが 15 秒ごとに集めた点をまとめ、`intake.<brand>.<domain>` へ送る（圧縮した本文、`<Brand>-Api-Key`）。
2. `intake-gateway` がキーを確認し（メモリのキャッシュ、60 秒）、テナントを決める。タグを正規化し（小文字の鍵、値の長さの上限、並べ替え）、系列キー（`tenant_id`、指標名、並べたタグの 128 ビットのハッシュ）を計算する。受け付けのウィンドウ（過去 1 時間・未来 10 分）の外の点を拒否して数える。
3. テナントのトークンバケットで量を確認する。超えたら 429 と `Retry-After` を返す（エージェントはディスクにためて待つ）。
4. テナントのパーティションの組から、系列キーのハッシュでパーティションを選び、MSK に書く。`acks=all` の確定後に 202 を返す（[ADR-0002](../decisions/0002-intake-log-on-msk.md)）。
5. `metrics-ingester`（2 つのレプリカ）がパーティションを読み、系列の索引を引く。新しい系列ならカーディナリティの上限を確認する（[ADR-0006](../decisions/0006-cardinality-policy.md)）。点をヘッドのチャンクに圧縮して追加する。この時点でクエリに出る。
6. 1 時間の区切りから 70 分たつと（遅れのウィンドウ 60 分＋猶予 10 分。パーティションごとに 0〜5 分ずらす）、レプリカの片方（リースの持ち主）がその時間のブロック（生データポイント、1 分・1 時間のロールアップ、系列の索引）を S3 に書き、ブロックの一覧（マニフェスト）とオフセットを確定する（[ADR-0004](../decisions/0004-tsdb-storage-engine.md)）。

**B. ダッシュボードのクエリ**

1. 画面がウィジェットのクエリ（`avg:system.cpu.user{env:prod} by {host}` の形）を送る。`web-bff` が IR にコンパイルし、役割のデータのアクセスの制限を AND で追加する（[ADR-0007](../decisions/0007-query-language.md)）。
2. `query-engine` がウィンドウを時間で分ける。直近 2 時間はインジェスター、それより前は S3 のブロック（ウィンドウが長ければロールアップの層）から読む計画を作る。
3. 各保存側で、系列の索引でタグの条件を絞り、時間集計（例：60 秒ごとの平均）と、グループのタグによる空間集計の途中の値を作って返す。
4. 合わせる側が途中の値を合わせ、式と関数を適用する。直近 2 時間より前の部分の結果は、時間の区切りに合わせて Valkey にキャッシュする。

**C. モニターを評価して通知する**

1. `monitor-evaluator` のシャードが、受け持つモニターの評価時刻 t（1 分ごと）に、取り込みのウォーターマーク（全パーティションで t＋評価の遅らせ までの取り込みが反映済み）を待つ。
2. 同じ形のクエリをまとめて実行し、グループ（例：`host`）ごとの値を得る。ステートマシン（OK・警告・アラート・データなし）に適用し、回復の閾値・連続の回数・フラッピングの規則で遷移を決める（[ADR-0008](../decisions/0008-monitor-evaluation-model.md)）。
3. 遷移があれば、遷移・入力のコピーの位置・通知の依頼を、Aurora の 1 つのトランザクションで書く（outbox）。`notifier` がチャネルへ送る。重ねないための鍵は（モニター、グループ、遷移の番号）。

**D. ログを受け取り、検索する**

1. ログは `logs-raw` に入り、`log-processor` が組織のパイプライン（解析、付け替え、PII のマスク）を適用する。マスクの前の値は、この段階の外へ出さない。
2. 索引の規則（索引ごとのフィルター、除外のフィルター、1 日の上限）で、索引に入れるかを決める。すべてのログはアーカイブへ流れる。ログから作るメトリクスは、索引に入れるかに関わらず数える。
3. `log-indexer` が 10 秒か 64 MiB ごとに列指向のセグメントを S3 に置き、カタログに載せる。検索はカタログで時刻と索引を絞り、ブルームフィルターでセグメントを絞ってから、列を読む（[ADR-0005](../decisions/0005-log-storage-columnar-with-bloom.md)）。

**E. トレースを組み立てる**

1. スパンは `trace_id` でパーティションを選ぶので、1 つのトレースのスパンは 1 つの `trace-assembler` に集まる。
2. すべてのスパンから、サービス・リソースごとの RED メトリクスと、サービス間の辺（呼び出しの数、エラー、所要時間）を数え、`metrics` のトピックへ送る。ヘッドサンプリングで間引かれたスパンは、重み（採択の確率の逆数）で数える。
3. 最後のスパンから 30 秒（最大 5 分）たったトレースを完成とみなし、テールサンプリングの規則（エラー、遅いもの、まれなもの、テナントの予算内の確率の採択）で残すかを決める。残したトレースを S3 のセグメントに置く（traces-and-sampling の領域）。

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| サイト | 9 つ。日本は AP1 | [Datadog Sites](https://docs.datadoghq.com/getting_started/site/) |
| カスタムメトリクスの数え方 | 指標名とタグの値の組で 1 つ。時間ごとの数の月の平均。分布は組ごとに 5 つ、パーセンタイルでさらに 5 つ | [Custom Metrics Billing](https://docs.datadoghq.com/account_management/billing/custom_metrics/) |
| 受け付けのウィンドウ | メトリクスは未来 10 分・過去 1 時間。ログは過去 18 時間。同じ時刻とタグの組は最後の値 | [Submit metrics](https://docs.datadoghq.com/api/latest/metrics/submit-metrics.md)、[Send logs](https://docs.datadoghq.com/api/latest/logs/send-logs.md)、[Historical Metrics Ingestion](https://docs.datadoghq.com/metrics/custom_metrics/historical_metrics/) |
| 保持 | メトリクス 15 か月。索引に入れたスパン 15 日か 30 日。ログはプラン | [Data collection, resolution and retention](https://docs.datadoghq.com/developers/guide/data-collection-resolution-retention/) |
| 時系列の保存 | Rust の LSM。Kafka のパーティションごとの取り込み、シャードごとの単一スレッド、段階の圧縮、ファイルごとの時刻とブルームフィルター。Gorilla に倣った圧縮から SIMD のコーデックへ。系列の索引は別のサービス | [Rust timeseries engine](https://www.datadoghq.com/blog/engineering/rust-timeseries-engine/) |
| イベント（ログ）の保存 | オブジェクトストレージの上の列指向。書き込み・圧縮・読み出しを分け、Kafka から読む | [Introducing Husky](https://www.datadoghq.com/blog/engineering/introducing-husky/) |
| 分布 | 相対誤差を保証する、合わせられるスケッチ | [DDSketch](https://www.datadoghq.com/blog/engineering/computing-accurate-percentiles-with-ddsketch/) |
| ログの索引とアーカイブ | 索引ごとの除外のフィルター・保持・1 日の上限。索引に入らなくてもアーカイブとログからのメトリクスへ流れる。アーカイブからのリハイドレート | [Log Indexes](https://docs.datadoghq.com/logs/log_configuration/indexes/)、[Rehydrating](https://docs.datadoghq.com/logs/log_configuration/rehydrating/) |
| トレースのサンプリング | エージェントのヘッドサンプリング（1 秒 10 トレース）、エラーとまれなもののサンプラー。APM のメトリクスはサンプリングの前から | [Ingestion Mechanisms](https://docs.datadoghq.com/tracing/trace_pipeline/ingestion_mechanisms/)、[Ingestion Controls](https://docs.datadoghq.com/tracing/trace_pipeline/ingestion_controls/) |
| モニター | 評価ウィンドウ、評価の遅らせ（最大 24 時間）、データなしの扱いの選択肢、マルチアラート、回復の閾値 | [Monitor Configuration](https://docs.datadoghq.com/monitors/configuration/) |
| キー | API キーは組織の単位、既定 50 本。アプリケーションキーは利用者に属しスコープを持つ | [API and Application Keys](https://docs.datadoghq.com/account_management/api-app-keys/) |
| ログのモニター | 索引に入ったログだけを評価する（本システムも同じ。違いではない） | [Log Monitor](https://docs.datadoghq.com/monitors/types/log/) |
| 共有のダッシュボード | 公開・招待・埋め込みの共有。見る人に作った人の権限でデータを表示する | [Shared Dashboards](https://docs.datadoghq.com/dashboards/sharing/shared_dashboards/) |
| 複合モニター | 子 10 まで。マルチアラートの子は共通のグループを、タグの鍵ではなく値で合わせる | [Composite Monitor](https://docs.datadoghq.com/monitors/types/composite/) |
| トレースの保持 | 保持のフィルターで残したスパンは 15 日、多様性のサンプリングで残したものは 30 日 | [Trace Retention](https://docs.datadoghq.com/tracing/trace_pipeline/trace_retention/) |
| ホストの数え方 | 時間ごとに数え、月の時間の上位 1% を除いた中の最大で請求する | [Billing](https://docs.datadoghq.com/account_management/billing/) |
| テールサンプリング、SLA、内部のクエリの計画の形 | 公式資料で確認できなかった（**未検証**） | — |

いずれも 2026-10-09 に確認。この設計は振る舞いを参考にするが、本家のコード・エージェント・内部の形式は使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 分布のスケッチ | DDSketch（本家の設計） | OpenTelemetry の指数ヒストグラム（底 2、スケールで分解能を決める）を保存とクエリの形式にする | OTLP の分布をそのまま受けて変換の誤差を足さない。相対誤差とマージしやすさは同じ性質を持つ（distributions-and-sketches の領域で ADR にする） |
| トレースの SDK | 本家の言語ごとのトレーサー | 持たない。OpenTelemetry の SDK と Collector を使う | 作る量をコアに集める。標準に合わせる |
| トレースのサンプリング | エージェントのヘッドサンプリングが主（テールは未検証） | ヘッドに加え、サーバーでテールサンプリングを行う | エラーと遅いトレースを確実に残す（traces-and-sampling の領域） |
| アーカイブの置き場所 | 利用者のクラウドのバケット | MVP は本システムの S3（東京）。利用者のバケットは MVP の後 | 書き込み権限の設計を後にする。データの所在を国内に固める（法務の L2） |
| データの所在 | AP1 は日本。他のサイトもある | すべて日本（東京、DR は大阪） | 日本を最初の市場にする |
| ヘッダーとキー | 本家の名前を含む | `<Brand>-Api-Key`、`<brand>_ik_` | リポジトリ共通の ADR-0006 |
| 分布のカスタムメトリクスの数え方 | 組ごとに 5。パーセンタイルを有効にするとさらに 5 | 1 系列を 5 と数え、パーセンタイルで足さない | 指数ヒストグラム 1 つで全パーセンタイルが出て、原価が変わらない（[ADR-0054](../decisions/0054-metering-units-and-host-counting.md)） |
| StatsD の `h`・`ms` | エージェントで集計し、平均・個数・最大・中央値・95 パーセンタイルの gauge にする | 分布（指数ヒストグラム）にする | サーバーで任意のパーセンタイルを正しく合わせられる。本家の仕様は [Metric Types](https://docs.datadoghq.com/metrics/types/)（[ADR-0029](../decisions/0029-distribution-ingest-conversions.md)、[intake-and-agent.md](intake-and-agent.md) の 4.3 節） |
| 本システムが止まったことの通知 | **未検証** | 公表のページに加え、選んだ組織のオンコールのサービスへハートビートを送る | モニターが見ていないことは、鳴らないので気づけない（[notifications-and-integrations.md](notifications-and-integrations.md) の 7.7 節） |
| 公開のダッシュボードの共有 | 公開・招待・埋め込みを持つ | 持たない。組織内のリンクだけ | 法務の L1・L2・L7・L9 の後に別の ADR で決める（[ADR-0048](../decisions/0048-dashboard-sharing-scope.md)） |
| ダッシュボードを描く権限 | 共有のダッシュボードは作った人の権限で表示する | 見る人の権限（データのアクセスの制限）で描く | 制限を回り込む経路を作らない（[ADR-0048](../decisions/0048-dashboard-sharing-scope.md)） |
| 複合モニターのグループの対応付け | タグの値で合わせる | タグの鍵と値の組で合わせる | 違う意味のタグの値が偶然一致して誤って合わさるのを防ぐ（[ADR-0044](../decisions/0044-composite-monitors.md)） |
| トレースの保持 | 15 日（保持のフィルター）と 30 日（多様性のサンプリング） | 15 日の 1 つ | サーバーのテールサンプリングで残すものを決めるので、保持を分けない（[traces-and-sampling.md](traces-and-sampling.md) の 17 節） |
| エージェントでのスパンの間引き | エージェントがヘッドサンプリングで間引く | MVP では間引かない。SDK のヘッドサンプリング（`ot=th`）とサーバーのテールサンプリングだけ | RED メトリクスをサンプリングの前のすべてのスパンから数える（[ADR-0039](../decisions/0039-red-metrics-and-service-map-before-sampling.md)） |
| 招待のリンクの期限 | 48 時間 | 7 日 | 休日をはさんでも受け入れられるようにする。ほかの題材と同じ長さ（[tenancy-and-rbac.md](tenancy-and-rbac.md) の 7.4 節） |
| SSO の初回のログインで付ける役割の既定 | 標準（変えられる） | 読み取り（変えられる） | 小さい権限から始める（同 7.2 節） |
| SSO でログインした後の、ほかの組織への切り替え | **未検証** | できない。切り替える先の組織の方法でログインし直す | IdP が示したアドレスを、ほかの組織への入口にしない（同 7.1 節） |

## 2. 規模の段階

| 段階 | 組織 | 監視するホスト | 有効な系列 | 取り込む点 | ログ | スパン | モニター（グループ） | クエリ | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 1,000 | 5 万 | 1 億 | 平均 500 万点/秒、ピーク 1,000 万点/秒 | 取り込み 50 TB/日（ピーク 1.5 GB/秒）、索引 10 TB/日 | 取り込み 200 万/秒、保持 10% | 50 万（グループ 1,000 万） | ピーク 3,000 件/秒（うちモニター 2,000） | 東京の 1 リージョン・3 AZ に 1 つのセル。MSK 1 クラスタ。大阪に管理プレーンのウォームスタンバイと S3 のコピー |
| S2 | 1 万 | 50 万 | 10 億 | 平均 5,000 万点/秒、ピーク 1 億点/秒 | 500 TB/日、索引 100 TB/日 | 2,000 万/秒 | 500 万（1 億） | 3 万件/秒 | 東京に 4〜8 つのセル。大きな組織は専用セル。セルの割り当ての表を全体で持つ |
| S3 | 5 万 | 300 万 | 60 億 | 平均 3 億点/秒、ピーク 6 億点/秒 | 3 PB/日、索引 500 TB/日 | 1 億/秒 | 3,000 万（6 億） | 20 万件/秒 | 東京に数十のセル。海外のリージョン（組織をリージョンに固定） |

- 数値は本システムの想定。本家の利用者数、取り込みの量は、公開資料で確認しなかった（**未検証**）。
- 点の量は、ホストあたり 1,500 系列（システム、コンテナ、統合のメトリクス）を 15 秒ごと、カスタムメトリクスと RED メトリクスを足して見込んだ。有効な系列は、直近 1 時間に点のあった系列。
- ログは組織あたり平均 50 GB/日、索引に入れる割合を 20% と見込んだ。スパンはリクエストあたり 20 スパンの平均。
- モニターは組織あたり 500、グループは 1 モニターあたり平均 20。
- S1 の保存（S3）は、メトリクスの生データポイント 1 点あたり平均 1.5 バイト（`tsdb-codec-poc` で確認する）で 1 日 0.65 TB、ログのセグメント（圧縮で 1/8）で 1 日 1.25 TB の索引と 6.25 TB のアーカイブを見込む。
- 段階を上げる基準は [infrastructure.md](infrastructure.md) の 10 節、負荷と費用モデルは [capacity.md](capacity.md) にある。

### 2.1 費用モデル

利用量の単位（ホスト、カスタムメトリクス 100 系列、ログの取り込み 1 GB、索引 100 万件、スパン 1 GB）ごとの原価を次の和で見る。単価は capacity の領域で、AWS の東京の公開の価格から入れる。

```
原価 = 取り込み（ゲートウェイの CPU、NLB・CloudFront の転送、MSK のブローカーと保存）
     ＋ データプレーンの計算（インジェスターのメモリと NVMe、プロセッサー、組み立て、コンパクション）
     ＋ S3（層ごとの保存、PUT・GET のリクエスト、大阪へのレプリケーション）
     ＋ クエリ（ファンアウトの展開の計算、S3 の範囲の読み出し、キャッシュ）
     ＋ 評価（モニターのクエリ）
     ＋ 管理プレーン（Aurora、Valkey、Fargate）
```

- 最も大きいのは、インジェスターのメモリ（有効な系列に比例）と MSK（取り込みの量に比例）と見込む。系列の上限（[ADR-0006](../decisions/0006-cardinality-policy.md)）と、ログの索引の選び方が、原価の制御の主な手段になる。
- S1 の予算の暫定値（本システムの想定）は、カスタムメトリクス 100 系列・月あたり 0.5 USD、ログの取り込み 1 GB あたり 0.10 USD、索引 100 万件・15 日あたり 0.4 USD。PoC の計測と公開の価格で置き換える。
- ログの取り込みは、最初の暫定値 0.03 USD に対し、公開の価格で見積もった原価が 0.100 USD（[usage-and-billing.md](usage-and-billing.md) の 9 節）だった。下げる手のすべてを採っても 0.06〜0.07 USD にとどまる。統合工程で、設計を変えずに予算を 0.10 USD に仮に上げた（PM の判断待ち。[design-log.md](design-log.md) の「2026-10-09：統合」）。
- 月の原価の見積もり（S1、本番）は約 36.9 万 USD（±50%。[capacity.md](capacity.md) の 6 節）。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 取り込みの応答 | 受け付け（202）p99 300ms（本文 500 KB まで）。割り当ての超過は 429 と `Retry-After` で即時に返す | [ADR-0002](../decisions/0002-intake-log-on-msk.md) |
| NFR-002 | クエリに出るまで | 202 から、メトリクス p95 10 秒・p99 30 秒。ログ p95 20 秒・p99 60 秒。トレース（完成の判断の後）p95 90 秒。RED メトリクス p99 60 秒 | 本システムのウォーターマークの計測 |
| NFR-003 | クエリの速さ | メトリクス：1 時間のウィンドウ・結果 1,000 系列以下 p99 1 秒、1 日 p99 2 秒、15 か月（1 時間のロールアップ）p99 5 秒。ログ：15 分の検索 p95 1 秒、24 時間 p95 5 秒、ファセットの集計 p95 3 秒。トレース：ID で引く p99 1 秒 | [ADR-0007](../decisions/0007-query-language.md) |
| NFR-004 | モニターの評価 | 評価の予定時刻（＋評価の遅らせ）から評価の完了まで p99 30 秒。遷移から通知の送信まで p95 10 秒。本システムの遅れでの誤ったデータなしの通知 0 件 | [ADR-0008](../decisions/0008-monitor-evaluation-model.md) |
| NFR-005 | 耐久性 | 202 を返したデータの消失 0。AZ の障害で RPO 0。リージョン障害で、管理プレーン RPO 1 分・RTO 1 時間。テレメトリーは RPO 30 分（S3 のコピー）、取り込みの再開 RTO 1 時間、過去のデータのクエリ RTO 4 時間 | [ADR-0002](../decisions/0002-intake-log-on-msk.md)、[ADR-0009](../decisions/0009-retention-tiers-on-s3.md) |
| NFR-006 | 可用性 | 取り込み 月間 99.95%。クエリと画面 月間 99.9%。モニターの評価と通知 月間 99.95% | 本家の SLA は公式資料で確認しなかった（**未検証**） |
| NFR-007 | 分離 | 他の組織・データのアクセスの制限外のデータが届いたイベント 0 件。割り当ての 10 倍を送るテナントがいる間も、他のテナントの NFR-002 と NFR-003 を満たす | [ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md) |
| NFR-008 | 遅れたデータ | メトリクスは過去 1 時間・未来 10 分、ログは過去 18 時間まで受け、ウィンドウ内の遅れた点はロールアップを含めて正しく集計に入る。ウィンドウの外は拒否し、拒否した数を指標で表示する | [ADR-0004](../decisions/0004-tsdb-storage-engine.md) |
| NFR-009 | カーディナリティ | 組織ごとの有効な系列の上限（既定は契約の量の 2 倍）、指標ごとの上限（既定 10 万）、新しい系列の作成 1 万/秒（組織）。超過はオーバーフロー系列に数え、5 分以内に利用者に通知する | [ADR-0006](../decisions/0006-cardinality-policy.md) |
| NFR-010 | 集計の正しさ | 圧縮は値をビットで同じに戻す。ロールアップの合計・個数・最小・最大は正確。パーセンタイルの相対誤差 1.1% 以内（スケール 5 を保てる値の範囲内） | [quality.md](../quality.md) |
| NFR-011 | ダッシュボード | 20 ウィジェットのダッシュボードの最初の表示 p95 2 秒。ライブの更新は 1 時間以下のウィンドウで 30 秒ごと。同じ組織の同じクエリは 1 回の実行にまとめる | dashboards の領域 |
| NFR-012 | 利用量 | 参照の数え方との差 0.1% 以内。時間ごとの利用量が 2 時間以内に画面と API に出る | usage-and-billing の領域 |
| NFR-013 | エージェントの負荷 | 1,000 系列・ログ 1 MB/秒のホストで、CPU 1 コアの 2% 未満、メモリ 150 MB 以下。送れない間はディスクに 2 GB までためる | intake-and-agent の領域 |

## 4. 技術スタック

| 層 | 選定 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 管理プレーンの言語 | TypeScript（Hono＋Zod） | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| データプレーンの言語 | Rust（取り込み、インジェスター、ログの処理と保存、組み立て、クエリ、評価）。非同期は Tokio、シャードごとの単一スレッド | [ADR-0001](../decisions/0001-platform-and-stack.md)。共通の基盤からの外れ | Rust を持つ分、エージェントの eval に Rust のタスクを入れる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| エージェント | Rust の 1 つのバイナリ（Linux・Windows、コンテナイメージ、Kubernetes の DaemonSet） | [ADR-0001](../decisions/0001-platform-and-stack.md) | Rust を持つ分、エージェントの eval に Rust のタスクを入れる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 取り込みのログ | Amazon MSK（Kafka のプロトコル）。3 AZ、複製 3、`min.insync.replicas=2` | [ADR-0002](../decisions/0002-intake-log-on-msk.md)。共通の基盤（SQS・SNS）からの外れ | — |
| 取り込みの形式 | OTLP（gRPC・HTTP、Protobuf）、StatsD（タグの拡張）、本システムの JSON の API。内部は Protobuf | intake-and-agent、otlp-and-api-keys の領域 | — |
| 時系列の保存 | 自前の TSDB（ヘッドとブロック、`codec_id` 1 は Gorilla の形、ロールアップ）。S3 とインスタンスの NVMe のキャッシュ | [ADR-0004](../decisions/0004-tsdb-storage-engine.md) | — |
| ログ・トレースの保存 | 自前の列指向のセグメント（zstd、辞書、ブルームフィルター）を S3 に。カタログは Aurora | [ADR-0005](../decisions/0005-log-storage-columnar-with-bloom.md) | — |
| 分布 | 指数ヒストグラム（OpenTelemetry の形、最大 512 の区間、既定のスケール 5） | distributions-and-sketches の領域 | — |
| 管理の DB | Aurora PostgreSQL 18、FORCE RLS と `SET LOCAL`、ID は UUIDv7、outbox | [ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md) | — |
| キャッシュ | ElastiCache Valkey | 他の題材と同じ。失ってよい部品 | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 非同期（管理プレーン） | transactional outbox → SNS・SQS | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 実行基盤 | 管理プレーンと状態を持たない部品は ECS Fargate。状態を持つデータプレーン（インジェスター、インデクサー、組み立て、クエリの読み手）は ECS の EC2 のキャパシティープロバイダー（NVMe を持つインスタンス） | [ADR-0001](../decisions/0001-platform-and-stack.md)。共通の基盤からの外れ | — |
| オブジェクトストレージ | S3（SSE-KMS とバケットキー、保持の層、大阪への CRR） | [ADR-0009](../decisions/0009-retention-tiers-on-s3.md) | — |
| IaC | Terraform | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 自己監視 | OpenTelemetry（ADOT）→ 別の AWS アカウント（大阪）の AMP・CloudWatch・Grafana（OSS を Fargate で。Amazon Managed Grafana は大阪にない）。呼び出しは AMP・CloudWatch のアラームとオンコールのサービスの直接の連携 | [runbooks/](../runbooks/README.md) の 5 節、[observability.md](observability.md)、[ADR-0062](../decisions/0062-independent-self-monitoring-path.md) | — |
| フラグ | AWS AppConfig | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| Web の画面 | React（TypeScript）、グラフは Canvas の自前の描画 | dashboards の領域 | — |
| テスト | Rust の `cargo test`・proptest・cargo-fuzz、Vitest・fast-check、自前の参照実装と再生の枠、自前の負荷の生成器、Testcontainers（PostgreSQL 18、Valkey、Kafka）、LocalStack、Playwright | [quality.md](../quality.md) | — |

## 5. 主な決定

どれも `accepted`。0001〜0009 は最初の設計の起票で、下の表に置く。0010〜0066 は領域の文書の工程で起票した（0013・0023・0027 は空き）。各領域の ADR は 7 節の各文書の冒頭の表にあり、状態の一覧は [decisions/README.md](../decisions/README.md)。統合工程で、決定を覆した・具体にした ADR に日付入りの注記を追加した（[design-log.md](design-log.md) の「2026-10-09：統合」）。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 管理プレーンは共通の基盤（TypeScript・Hono、Aurora、Fargate）を引き継ぎ、データプレーン（取り込み、保存、クエリ、評価）とエージェントは Rust で書く。状態を持つデータプレーンは ECS の EC2（NVMe）で動かす |
| [0002](../decisions/0002-intake-log-on-msk.md) | 取り込みのログに Amazon MSK を使い、MSK の確定後に 202 を返す。信号ごとのトピック、テナントごとのパーティションの組、保持 24 時間。MSK はデータプレーンの WAL で、コンシューマーは読み直しで同じ結果になるように作る |
| [0003](../decisions/0003-tenancy-cells-and-isolation.md) | 組織をテナントにし、共有セルに置く（大きな組織は専用セル）。データキーの先頭に `tenant_id`、管理の DB は FORCE RLS。取り込み・保存・クエリ・評価の各段階に、割り当て、シャッフルシャーディング、重み付きの公平なキューを置く |
| [0004](../decisions/0004-tsdb-storage-engine.md) | 自前の TSDB：系列キーは 128 ビットのハッシュ、直近 2 時間をメモリのヘッドに持ち、1 時間の不変のブロックを S3 に書く。`codec_id` 1 は時刻の差分の差分と値の XOR。ブロックの書き出しで 1 分・1 時間のロールアップ（合計・個数・最小・最大・最後、ヒストグラム）を作る。遅れのウィンドウは 1 時間 |
| [0005](../decisions/0005-log-storage-columnar-with-bloom.md) | ログとトレースは、転置索引ではなく、列指向のセグメントとブルームフィルター（語と日本語の 2-gram）で保存・検索する。セグメントは S3、カタログは Aurora。索引とアーカイブを分ける |
| [0006](../decisions/0006-cardinality-policy.md) | 組織・指標ごとの有効な系列の上限と、新しい系列の作成のレート制限を、インジェスターで強制する。超過はオーバーフロー系列に数えて通知する。組織は指標ごとに、クエリに残すタグを選べる |
| [0007](../decisions/0007-query-language.md) | 自前のメトリクスのクエリの言語（`集計:指標{条件} by {タグ}`、関数、式）と、ログ・トレースの検索の文法を持ち、すべてを型付きの IR にコンパイルして 1 つのエンジンで実行する。PromQL は MVP の後 |
| [0008](../decisions/0008-monitor-evaluation-model.md) | モニターは、シャードに分けた評価器が、決まった時刻に取り込みのウォーターマークを待ってクエリで評価する（流れの中の評価はしない）。グループごとのステートマシンで、遷移と入力のコピーを残し、再生で同じ結果になる |
| [0009](../decisions/0009-retention-tiers-on-s3.md) | 保持の層：ホット（メモリ・NVMe）、ウォーム（S3 Standard）、コールド（S3 Glacier Instant Retrieval のアーカイブ）。メトリクスは生 15 日・1 分 63 日・1 時間 15 か月。ログの索引は 3・7・15・30 日、アーカイブは 1 年。保持はブロック・セグメントの単位で消す |

領域ごとの ADR は、7 節の番号の範囲で起票する。リポジトリ共通の決定（開発プロセス、ブランチモデル、本家の名前・接頭辞を使わない規則の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)、本家の実装を核に使わない規則の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

## 6. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **静かな値の誤り**：圧縮・コンパクション・ロールアップの誤りは、エラーにならずにグラフの値を変える。利用者は誤った値で判断し、アラートが鳴らない。参照実装との比較、ブロックごとのチェックサムと統計の照合、監視用系列で抑える（[ADR-0004](../decisions/0004-tsdb-storage-engine.md)、[quality.md](../quality.md)）。
- **カーディナリティの爆発**：利用者がリクエストの ID をタグに入れると、インジェスターのメモリが尽き、同じシャードの他のテナントが巻き込まれる。系列の作成のレート制限、テナントごとのメモリの割り当て、オーバーフロー系列で抑える（[ADR-0006](../decisions/0006-cardinality-policy.md)）。
- **取り込みの崩壊**：障害のときに全テナントの量が同時に増える。MSK の書き込みの上限に当たると、全員の取り込みが止まる。割り当て、優先度での間引き（エージェントの待ち行列に返す）、MSK の余裕（ピークの 2 倍）で抑える（[ADR-0002](../decisions/0002-intake-log-on-msk.md)、[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)）。
- **誤ったアラートと鳴らないアラート**：本システムの遅れ・インジェスターの再起動・遅れたデータで、データなしや閾値の誤った判定が出る。ウォーターマークを待つ評価、不完全の扱い、再生の試験で抑える（[ADR-0008](../decisions/0008-monitor-evaluation-model.md)）。
- **重いクエリ**：長いウィンドウ・多くの系列のクエリが、クエリの読み手と S3 の読み出しを使い切る。費用の見積もりでの受け付け、テナントごとの並行の上限、ロールアップの層の自動選択で抑える（[ADR-0007](../decisions/0007-query-language.md)）。
- **テナントの漏れ**：結果のキャッシュのキー、タグの値の補完、サービスマップ、ログのファセットの候補から、他の組織や制限外のデータが漏れる。鍵の先頭の `tenant_id` とデータのアクセスの制限の IR への付加を、すべての経路で同じにする（[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)）。
- **PII のマスクの漏れ**：パイプラインの規則の前の段（`logs-raw`）やエラーのログに、マスクの前の値が残る。`logs-raw` の保持を短くし（24 時間）、処理の外へ出さない（logs-pipeline の領域）。
- **自己監視の循環**：本システムが止まると、本システムで本システムを監視していれば気づけない。別のアカウントの独立した経路で監視し、外形監視でエンドツーエンドで確認する（[runbooks/](../runbooks/README.md) の 5 節）。
- **テールサンプリングのメモリ**：完成を待つトレースをメモリに持つ。長いトレース・大きな急増であふれる。完成の待ちの上限、トレースあたりのスパンの上限、あふれたら確率の採択に落とす（traces-and-sampling の領域）。
- **法令**：法務の確認待ちの事項がある（[intent.md](../intent.md) の「法務の確認待ち」の L1〜L10）。結論が出るまで、そこに挙げた Epic の spec を承認しない。

### 残る未解決事項

法務、計測・PoC・選定・確認で決めるもの。

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L10） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない。PII のマスクの既定は L1、通知の本文のログの抜粋と国外部の宛先は L2、ログの機械の読み取りは L3、削除の期限は L5、監査ログの保持は L6、SLA・超過の文言は L7、公開の共有と画面の合わせ方は L1・L2・L7・L9、他のツールの形式を読む移行の変換器は L10 |
| ログの取り込みの値段と単位、アーカイブの DR を選べる設定にするか | PM。E13 の `cost-baseline` の前（[design-log.md](design-log.md) の「2026-10-09：統合」の「ログの取り込みの原価」） |
| MSK のブローカーの構成、パーティションの数、Express のトランザクションとラックアウェアな読み出しの量での遅れと費用 | E2 の前の `msk-throughput-poc` |
| 時系列のコーデックの比較（Gorilla の形と ALP など）、`codec_id` 16 の大きさ | E3 の前の `tsdb-codec-poc` |
| インジェスターの系列あたりのメモリ、ヘッドの要約の CPU | E3 の前の `ingester-memory-poc` |
| ブルームフィルターの誤検出率、日本語の 2-gram、アーカイブの圧縮率 | E5 の前の `log-bloom-poc` |
| テールサンプリングの待ちとメモリ | E6 の前の `tail-sampling-memory-poc` |
| NLB の TLS のリスナーを通した gRPC のエンドツーエンド | E1 の `edge-and-intake-endpoints`（**未検証**） |
| タグで絞った S3 の複製と保存クラス、大阪の明示的な削除 | E1 の `s3-buckets-baseline`（実の S3 で確認する） |
| 大阪で EC2 のグループを起こせる容量（AZ ごと、予約の要否） | E1 の `osaka-warm-standby`（**未検証**） |
| オンコールのサービスの選定とハートビートの機能、大阪でのトレースの置き場所、AMP の保持と単価 | E1 の `self-monitoring-baseline`（**未検証**） |
| 未検証の単価（Aurora、ネットワーク、自己監視、S3 のリクエスト数、`r7gd.2xlarge`） | E13 の `cost-baseline` |
| 売りすぎの比（1.5 倍） | PM と Ops。E13 の後 |
| S2 のセルの分け方、カタログの Aurora の分け方 | S2 の前に別の ADR |
| `monitor_transitions` の量（90 日で 約 13 億行）と Aurora の容量、ブロックの統計の区画の範囲の GET の遅れ、ファイルの形式の大きさの効き | E3・E4・E5・E7 の PoC と負荷試験（[data-model.md](data-model.md) の 9 節） |
| 本家の振る舞いで未確認のもの（テールサンプリング、SLA、内部のクエリの計画、上限超過の振る舞い、ログの取り込みのバイトの数え方、Webhook の署名と再試行、重なるデータセットの合わせ方、インシデントの状態） | 公式資料で確認できなかった。未検証のまま、本システムの値を使う |

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

各領域の文書は 2026-10-09 にそろい、統合工程で食い違いを解いた。領域の担当は、下の表の番号の範囲内で ADR を採番する（範囲外に出るときは、この表を先に更新する）。持ち主は、どれも Dev が書き、下の「レビュー」の列のロールが確認する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [intake-and-agent.md](intake-and-agent.md) | エージェント（収集、ログの追跡、StatsD、OTLP の受け口、ディスクの待ち行列、更新と配布）、`intake-gateway`（形式の変換、正規化、受け付けのウィンドウ、バックプレッシャー、429・503 の返し方）、テナントの割り当ての調整 | 0010–0012（使った番号。0013 は空き） | QA、Ops | E2 |
| [otlp-and-api-keys.md](otlp-and-api-keys.md) | OTLP の受け口（gRPC・HTTP、リソースの属性とタグの対応、意味の規約）、取り込みのキーとアプリケーションキー（形式、ハッシュでの保存、スコープ、失効の伝わり、シークレットスキャン） | 0014–0015 | セキュリティ | E2 |
| [metrics-model-and-cardinality.md](metrics-model-and-cardinality.md) | 指標の種類（gauge・count・rate・分布）、名前とタグの規則、系列キー、単位、カーディナリティの上限とオーバーフロー、クエリに残すタグの選択 | 0016–0018 | QA | E3、E4 |
| [tsdb-storage-engine.md](tsdb-storage-engine.md) | ヘッド、チャンクとコーデック、ブロックの形式、系列の索引、ブロックの書き出しとリース、ロールアップ、コンパクション、遅れたデータ、レプリカと再生、照合 | 0019–0022（使った番号。0023 は空き） | QA、Ops | E3 |
| [metrics-query-engine.md](metrics-query-engine.md) | クエリの言語、IR、計画、ファンアウトの展開、部分の集計、時間の揃え、補間、カウンターの戻り、関数と式、結果のキャッシュ、費用の見積もりと受け付け | 0024–0026（使った番号。0027 は空き） | QA | E4 |
| [distributions-and-sketches.md](distributions-and-sketches.md) | 指数ヒストグラム、スケールとマージ、パーセンタイルの誤差、ロールアップでの扱い、OTLP と StatsD の分布の受け方 | 0028–0029 | QA | E4 |
| [logs-pipeline.md](logs-pipeline.md) | パイプラインの規則（解析、付け替え、属性の型）、PII のマスク（検出の種類、日本の番号の形式）、索引の振り分け、除外のフィルター、1 日の上限、ログから作るメトリクス、ライブテール | 0030–0032 | セキュリティ、QA | E5 |
| [log-storage-and-search.md](log-storage-and-search.md) | セグメントの形式、ブルームフィルター、カタログ、コンパクション、検索の文法、ファセット、保持、アーカイブ、リハイドレート、削除請求（法務の L5） | 0033–0036 | QA、Ops | E5 |
| [traces-and-sampling.md](traces-and-sampling.md) | スパンのモデル、W3C Trace Context、ヘッドとテールサンプリング、組み立て、トレースの保存、サービスマップ、RED メトリクス、トレースとログの結び付け | 0037–0040 | QA | E6 |
| [monitors-and-alerting.md](monitors-and-alerting.md) | モニターの種類、評価ウィンドウと頻度、ステートマシン、データなし、マルチアラート、回復の閾値とフラッピング、ミュートとダウンタイム、評価のシャードと再生 | 0041–0044 | QA、Ops | E7 |
| [notifications-and-integrations.md](notifications-and-integrations.md) | 通知のチャネル、本文の雛形と変数、重ねない仕組み、再試行、Webhook の署名、オンコールのサービスとの連携（解決の同期）、egress | 0045–0046 | セキュリティ、Ops | E8 |
| [dashboards.md](dashboards.md) | ウィジェット、テンプレートの変数、クエリの束ね、ライブの更新、キャッシュ、共有、画面の描画 | 0047–0048、0068 | QA | E9 |
| [slos-and-incidents.md](slos-and-incidents.md) | SLO の種類、エラーバジェット、バーンレートのアラート、インシデントの宣言・重大度・タイムライン・振り返り | 0049–0050 | QA | E10 |
| [tenancy-and-rbac.md](tenancy-and-rbac.md) | 組織、利用者、チーム、招待とパスワードの再設定、役割と権限、独自の役割、SSO・SCIM、データのアクセスの制限、監査ログ、サービスアカウント | 0051–0053 | セキュリティ | E11 |
| [usage-and-billing.md](usage-and-billing.md) | 利用量の単位と数え方（ホスト、カスタムメトリクス、ログ、スパン）、計測の経路、時間ごとの集計、上限と通知、課金のシステムへの受け渡し | 0054–0055 | QA、PM | E12 |
| [security.md](security.md) | 脅威モデル、キーとシークレット、暗号化と鍵、PII の扱い、通信の制限、監査、開示請求の手順（法務の L1・L5・L6） | 0056–0058、0067 | セキュリティ | E1、E11、E13 |
| [data-model.md](data-model.md)、[data-model/](data-model/) | データモデルの正本：規約、ER 図、表の一覧（列・キー・索引・CHECK・RLS・パーティション・保持・量）、ファイルの形式（`TSB1`・`codec_id` 1・16・`TSC1`・`LSEG`・`tidx`）、Aurora の外の置き場所、横断的な不変条件 | なし（各領域の ADR を参照する） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計工程ごとの「決定」の記録（経緯） | なし | — | — |
| [infrastructure.md](infrastructure.md) | AWS のアカウントとネットワーク、セル構成と割り当て、EC2 のキャパシティー、MSK の構成、egress、DR（大阪）、段階を上げる基準 | 0059–0061 | Ops | E1、E13 |
| [observability.md](observability.md) | 自己監視（別のアカウントの経路、監視用系列とモニター、ウォーターマークの計測）、SLI、ドッグフーディングの範囲 | 0062–0063 | Ops | E1、E13 |
| [capacity.md](capacity.md) | 負荷モデル（点・ログ・スパン・クエリ・評価）、部品ごとの必要量、費用モデル、負荷試験 | 0064 | Ops | E13 |
| [delivery.md](delivery.md) | CI/CD、データプレーンの段階のデプロイ（シャードごと、レプリカを片方ずつ）、形式のバージョンの更新順序、エージェントの配布、フラグ、スキーマ変更 | 0065–0066 | QA、Ops | E1、E2、E13 |

- 次に採番する ADR は 0069。0067（組織のデータの書き出し）と 0068（他のツールからの移行）は、security と dashboards の範囲が尽きていたため、次の番号をそれぞれの行に追加した。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E13 が MVP（S1）。各 Epic の品質の重点と合否基準は [quality.md](../quality.md) の 5 節にある。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS・Terraform・CI、Aurora と RLS、MSK、ECS（Fargate と EC2）、S3、フラグ、自己監視の独立した経路、監査ログ、大阪の最小構成 |
| E2 | 取り込み：`intake-gateway`、キー、OTLP、割り当てとバックプレッシャー、エージェント |
| E3 | 時系列の保存：系列の索引、ヘッド、コーデック、ブロック、ロールアップ、コンパクション、保持の層 |
| E4 | メトリクスのクエリ：クエリの言語と IR、エンジン、分布、カーディナリティの制御 |
| E5 | ログ：パイプライン、PII のマスク、保存と検索、ライブテール、アーカイブとリハイドレート |
| E6 | トレース：組み立て、テールサンプリング、サービスマップ、RED メトリクス |
| E7 | モニター：評価のエンジン、ステートマシン、データなし、マルチアラート、フラッピング、再生 |
| E8 | 通知と連携 |
| E9 | ダッシュボード |
| E10 | SLO とインシデント |
| E11 | 組織・権限・データのアクセスの制限・監査 |
| E12 | 利用量の計測 |
| E13 | 本番の準備と GA の判定：負荷試験、ノイジーネイバーの試験、DR の訓練、外部のペンテスト |
| E14 以降（MVP の後） | RUM、合成監視、異常検知、PromQL の互換、利用者のバケットへのアーカイブ、履歴のメトリクス、海外のリージョン |
