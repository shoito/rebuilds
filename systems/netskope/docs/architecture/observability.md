# Observability: Netskope

PoP とコントロールプレーンの計測、SLI の数え方（追加遅延、切り替え、適用の時間、欠落）、正しさの監視、監視用端末と合成のアカウント、シークレットを含まない計測の型。全体像は [README.md](README.md) にある。ツールは OpenTelemetry → CloudWatch・AMP・X-Ray、Managed Grafana で横断する（README の 4 節）。**SLO の値とアラート一覧の正本は Ops の [runbooks/README.md](../runbooks/README.md)** で、ここにはそれを数える仕組みを書く。値を変えるときは runbooks を先に変える。

| 対象 | 決定 |
| --- | --- |
| PoP の計測の経路と、項目の許可リスト | [ADR-0071](../decisions/0071-pop-telemetry-path-and-schema.md) |
| 監視の別のアカウントとハートビート | [ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md) |
| 同じ形の先例 | [Coinbase の observability.md](../../../coinbase/docs/architecture/observability.md)、[Coinbase の ADR-0068](../../../coinbase/docs/decisions/0068-correctness-monitors-and-independent-watch.md)、[ADR-0069](../../../coinbase/docs/decisions/0069-telemetry-schema-without-secrets.md) |
| SLO とバーンレートの計算 | [Datadog の ADR-0049](../../../datadog/docs/decisions/0049-slo-computation-and-burn-rate.md) の設計を引き継ぐ |

## 1. 範囲

この領域が持つもの：

- 計装の共通部品（`crates/telemetry`、`packages/telemetry`）と、項目の許可リスト。
- PoP の `pop-otel` とローカルの保管、専用線の上の送信。
- runbooks の 1 節の SLI をどこで、どの指標で数えるか。
- 正しさの監視の結果（障害時の表との違い、照合）を指標とハートビートにする仕組み。
- 監視（`canary`）：監視用端末、監視用テナント、合成のアカウント、`watch` のアカウントのデッドマンスイッチ。
- アラートの条件の実装と、手順の URL の注釈の検査。ダッシュボード。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| SLO の値、アラートの重大度、手順の中身 | [runbooks/](../runbooks/README.md)（Ops） |
| テナントのイベントの記録、マスキング、保管、件数の照合の計算 | event-logs-alerts-and-siem（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。この領域は結果を受け取って数える |
| 障害時の決定表と `decide_on_failure` | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| HSM の記録の照合の計算 | tls-interception、security |
| 監視用テナントの作り方と分離の性質 | tenant-isolation（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） |
| `watch` のアカウントの作り方とネットワーク | infrastructure |
| 負荷モデルと計測のディスクの量 | capacity |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-001 | 追加遅延を PoP の中でトランザクションごとに測り、監視用端末で直接の経路と比べる（4.3 節） |
| NFR-002、NFR-003 | 本文の検査の遅れ、判定の遅れ、公開から適用までを測る |
| NFR-004、NFR-005 | データプレーンと PoP の可用性を監視用端末で数え、切り替えの時間を測る |
| NFR-006 | 障害時の表との違いを、記録した入力から別の実装で数え直す（4.4 節） |
| NFR-007、NFR-009 | 監視用テナントと監視用端末で、取り違えと復号しない規則の破りを 5 分ごとに確認する |
| NFR-010、NFR-012、NFR-015 | ログの欠落、SIEM の遅れ、ID の反映、識別の正しさの結果を数える |
| NFR-011 | 計測の経路にマスクする値を出さない（ADR-0071） |
| NFR-013 | テナントごとの追加遅延を数える |
| intent の K1〜K9 | 外形監視の結果を成功基準の測り方にする |
| AGENTS.md | エージェントは本番の計測・ログ・トレースに経路を持たない（[ADR-0013](../decisions/0013-agent-boundaries.md)） |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 公開状況のページ | Trust Portal は、顧客でなくても見られる公開状況のページで、データセンターごとの状況とネットワークの地図を出す | [Redefining Transparency: Netskope Trust Portal 2.0 and DEM](https://www.netskope.com/blog/redefining-transparency-netskope-trust-portal-2-0-and-dem)（2026-12-21。検索結果の要約で確認した） |
| データセンターごとの通知 | 障害と予定の保守を、データセンターの単位（例：BNE1、IAD2）で通知する | [trust.netskope.com](https://trust.netskope.com/)（2026-12-21。検索結果の要約で確認した） |
| 利用者の体感の監視 | Digital Experience Management（DEM）という製品を持つ | 同上（ブログ）。中身は**未検証** |
| 内部の計測ツール、SLI の数え方、アラートの条件 | 公式資料で確認できなかった | **未検証** |

本家の計測の設計は参考にしない。公開状況のページを PoP の単位で出す形は、顧客への通知（[runbooks/README.md](../runbooks/README.md) の 4 節の「状況のページ」）の参考にする。

## 4. 設計

### 4.1 全体の流れ

PoP の各サーバーで計測を集め、専用線でコントロールプレーンに送る。正しさのハートビートは、本体の経路と別に `watch` へ送る。

```mermaid
flowchart LR
    svc["PoP のサービス<br/>tunnel-gw、inline-proxy ほか"]
    otel["pop-otel<br/>ローカルに 24 時間ためる"]
    lprom[("PoP のローカルの Prometheus<br/>24 時間")]
    cp["コントロールプレーンのサービス<br/>Fargate"]
    adot["ADOT Collector"]
    amp[("AMP 東京")]
    cwl[("CloudWatch Logs<br/>アプリのログ")]
    xray[("X-Ray")]
    graf["Managed Grafana"]
    am["Alertmanager"]
    watch["watch のアカウント<br/>canary、ハートビート、呼び出し"]
    page["当番の呼び出し"]

    svc --> otel
    otel --> lprom
    otel -->|"専用線"| amp
    otel -->|"専用線"| cwl
    otel -->|"専用線"| xray
    cp --> adot --> amp
    adot --> cwl
    amp --> graf
    amp --> am --> page
    otel -->|"ハートビート"| watch
    cp -->|"ハートビート"| watch
    watch --> page
```

- テナントのイベント（`log-spool` → MSK）は、この図の外の経路で、計測と混ぜない（ADR-0071）。
- 計測の経路が専用線の障害で止まっても、PoP のポリシーの適用は変わらない。`pop-otel` が 24 時間ためて再送する。

### 4.2 計装と項目

[ADR-0071](../decisions/0071-pop-telemetry-path-and-schema.md) で決める。

- ログの項目、メトリクスのラベル、スパンの属性は、許可リストから生成した定数だけを使う。マスクする値は専用の型に入れ、ロガーとスパンの関数に渡すと型検査で落ちる。
- ラベルは `pop`、`machine`、`service`、`component`、`reason_code`、`outcome`、`stage`、`profile`、`app_id`、`category_id`、`tenant_id` だけ。`tenant_id` は `tenant_` で始まる決めたメトリクスにだけ付ける。
- データプレーンのトレースは、トランザクションの 1 万件に 1 件と、追加遅延が 20ms を超えたトランザクションの 100 件に 1 件だけ。
- 時計：サーバーの時刻は PTP か NTP で合わせる。1 つのサーバー内の時間は単調な時計で測る。サーバーをまたぐ時間（公開から適用まで）は、コントロールプレーンの時計だけで測る（4.3 節）。

### 4.3 SLI の計測

runbooks の 1 節の SLI ごとに、数える場所と指標を決める。

| SLI（runbooks） | 数える場所 | 指標と計算 |
| --- | --- | --- |
| データプレーンの可用性 | `watch` の監視用端末 | 5 分ごとのテスト用のうち、どれかの PoP で判定を受けて応答したもの ÷ すべて。ブロック画面も良いイベント |
| PoP の可用性 | 同上（PoP を指定した試し） | PoP ごとのテストの成功 ÷ すべて |
| 追加遅延 | `inline-proxy` | トランザクションごとに（送信先へヘッダーを送った時刻 − 利用者のヘッダーを受けた時刻）＋（利用者へレスポンスヘッダーを送った時刻 − 送信先のレスポンスヘッダーを受けた時刻）。本文の段階に回ったトランザクションは除く。`tenant_added_latency` のヒストグラム。監視用端末は、直接の経路との差も測る |
| TLS のハンドシェイクの追加（NFR-001） | `inline-proxy` | 利用者側のハンドシェイクの時間から、並べて行う送信先のハンドシェイクの待ちを引いたもの |
| 本文の検査の遅れ | `inline-proxy` | 10 MiB 以下のアップロードで、本文の最後を受けてから本文の段階の判定までの時間 |
| 判定の遅れ（NFR-003） | `inline-proxy` | `policy-eval` のヘッダーの段階の呼び出しの時間（シャドー評価を含む） |
| PoP の切り替え | 監視用端末と `client-sim` の訓練 | クライアントがフローの切れを見てから、別の PoP のフローを開くまで（クライアントの報告） |
| ポリシーの適用 | `policy-service` | 署名の時刻から、最後のサーバーの適用の報告をコントロールプレーンが受けた時刻まで（コントロールプレーンの時計だけ。報告の間隔 10 秒を含む上限値） |
| バンドルの古さ | `pop-agent` | サーバーとテナントごとの、最後に知らせか問い合わせが成功してからの時間 |
| 障害時の振る舞い | ログのフローの `failure-audit`（4.4 節） | 障害のイベントのうち、記録した入力から数え直した結果と、実際の結果が違う数 |
| `inspection_skipped` の率 | `inline-proxy` | 部品と理由コードごとの、検査を省略して通したトランザクション ÷ トランザクション。「平常」は過去 4 週の同じ曜日と時間の中央値 |
| テナントの取り違え | `watch` の監視用テナント | 5 分ごとの確認失敗の数 |
| 復号しない規則 | `watch` の監視用端末 | 復号しないテスト用送信先で、テナントの CA の証明書が出た数 |
| CA の鍵 | 照合結果（tls-interception、security の領域） | 毎日の食い違いの数をハートビートで受ける |
| ログの欠落 | 照合結果（event-logs-alerts-and-siem の領域） | PoP の書き込み数と保管数の差 ÷ 書き込み数（日ごと）。ローカルの保管の時間も受ける |
| SIEM への書き出し | `siem-export` | イベントの時刻から、テナントの受け口の受け取りの応答まで |
| ID の反映 | `watch` の監視用テナント | SCIM の無効化を送った時刻から、その端末が止まった時刻まで（1 時間ごと） |
| 識別の正しさ | `watch` の合成のアカウント | 上位 50 アプリのテスト用のうち、アプリ・操作・インスタンスが期待どおりだった数 ÷ すべて |
| 管理画面の可用性 | ALB と `admin-api` | 5xx・時間切れでないリクエスト ÷ すべて |

- 数えないもの（ポリシーで止めたリクエスト、送信先の障害、予定の drain）は、runbooks の 1 節のとおりに `outcome` のラベルで分けて除く。送信先の 5xx と時間切れの率は別の指標で見て、急増を経路の問題の兆しとして扱う。
- 補助の指標（SLO を持たない）：本文の候補になったトランザクションの割合（[ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md)）、不明の値で決まったトランザクションの割合（[ADR-0035](../decisions/0035-unknown-values-and-unknown-user-rules.md)）、バンドルの通知が届かず問い合わせで拾った割合（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）、シャドー評価を飛ばした数（[ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md)）、テナントごとのリソースの上限への到達（ADR-0007）。どれもテナントごと。

### 4.4 正しさの監視

品質の判定に使う SLI は、本体の計測とは別の実装か別の経路で確認する。

- **障害時の表との違い**：`inline-proxy` は、障害のイベントごとに、`decide_on_failure` の入力（部品、トラフィックの種類、型、上書き）と結果をイベントに書く（`inspection_skipped` の記録と同じ行）。ログのフローの `failure-audit` が、spec の決定表のファイルから生成した TypeScript の判定で入力を数え直し、結果が違う数を出す。同じ表から生成した 2 つの実装（Rust と TypeScript）の食い違いも、この数に出る。
- **照合**：ログの件数（毎時）、HSM と PoP の記録（毎日）、監査ログのハッシュチェーンの先頭（毎時。[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)）は、それぞれの領域が計算し、結果を指標とハートビートにする。
- **ハートビート**：上の結果と、品質の判定に使う SLI を、1 分ごとに `watch` へ送る（[ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md)）。5 分届かなければ「確認できていない」として呼び出す。確認できない間を緑として扱わない。

### 4.5 外形監視（`canary`）

[ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md) で決める。監視は `watch` のアカウントにあり、本体の公開の入口（`gslb.<brand>.<domain>`、`gateway-<pop>.<brand>.<domain>`、監視用テナントの `proxy-<tenant>.<brand>.<domain>`）だけを通る。監視は事務所の IP の外にあるので、名前のない `proxy.<brand>.<domain>` では止まる（DT-TEN-001）。

```mermaid
sequenceDiagram
    participant W as watch（スケジューラ）
    participant D as 監視用端末（自宅の回線）
    participant P as PoP 東京
    participant S as テスト用送信先（本システムのドメイン）
    participant N as watch の SNS

    W->>D: テストの組を始める（5 分ごと）
    D->>P: 復号する送信先へ（監視用テナント A）
    P->>S: 送信先へ
    P-->>D: 応答（リーフ証明書の発行 CA は A の CA）
    D->>P: 復号しない送信先へ
    P-->>D: 応答（証明書は送信先の本物）
    D->>P: 架空のマイナンバーをアップロード
    P-->>D: ブロック画面
    D-->>W: 結果（判定、遅れ、PoP、CA の指紋）
    W->>W: 期待と比べる
    W->>N: 外れたら呼び出し
```

- 監視用端末の結果は、データプレーンの可用性、PoP の可用性、追加遅延（利用者側）、テナントの取り違え、復号しない規則、K1・K3・K5・K6 の測り方になる。
- 監視用テナントの規則とテスト用送信先の設定も、バージョンと公開の手順を通す（[admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md)）。

### 4.6 ログ、保持、読める人

| 流れ | 中身 | 保持 | 読める人 |
| --- | --- | --- | --- |
| アプリのログ（PoP・コントロールプレーン） | 許可リストの項目だけ。トランザクションの 1 件ごとの記録は書かない | 30 日 | Ops、Dev（本番は期限付きの権限。[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)） |
| メトリクス | 4.2 節のラベル | AMP 150 日、手元 24 時間 | Ops、Dev、QA |
| トレース | サンプルだけ | 30 日 | Ops、Dev |
| `watch` の結果 | テストの結果、ハートビート | 1 年 | Ops、QA、セキュリティ |

- テナントのイベントはこの表に入らない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
- エージェントは本番のどのフローにも経路を持たない。調査には、人が取り出した、ID と数と理由コードだけの記録を渡す（[quality.md](../quality.md) の 4.3 節）。

### 4.7 アラートの実装

- アラートの条件は Prometheus の規則として開発リポジトリに置き、runbooks の 1 節の SLI と同じ名前を使う。バーンレートは 1 時間と 6 時間のウィンドウ（runbooks の値）。
- すべてのアラートは、対応する手順の URL の注釈を持つ。CI は、注釈の URL が runbooks の手順のファイルか、runbooks の 4 節の計画の表の予定のファイル名に当たることを確認する。
- `watch` のアラート（取り違え、復号しない規則、ハートビートの欠落、データプレーンの可用性）は、本体の Alertmanager を通らずに呼び出す。

### 4.8 例：8 MiB のアップロードのトランザクションを測る

[policy-model-and-engine.md](policy-model-and-engine.md) の 4.7 節のトランザクション（個人の Dropbox への 8 MiB のアップロード、本文の段階で `block`）を計測側から追う。時刻は `inline-proxy` のサーバーの単調な時計（ms）。

| 時刻 | 出来事 | 数える指標 |
| --- | --- | --- |
| 0.00 | 利用者のヘッダーを受ける（復号後） | — |
| 0.15 | アプリと操作の見分けが終わる | — |
| 0.23 | ヘッダーの段階の判定（80µs、シャドー評価なし）。本文の候補 1 | 判定の遅れ 80µs |
| 1.90 | 送信先へヘッダーを送る（本文は待たせる） | — |
| 2,600 | 本文の最後を受ける（利用者の回線で 8 MiB） | — |
| 2,910 | 本文の段階の判定（照合 310ms） | 本文の検査の遅れ 310ms（p95 500ms の中） |
| 2,912 | ブロック画面を返し、送信先への接続を切る | — |

- このトランザクションは本文の段階に回ったので、追加遅延の SLI（ヘッダーの段階まで）には入れない。本文の検査の遅れのヒストグラムに 310ms で入る。
- 同じトランザクションが会社のインスタンスなら、ヘッダーの段階で決まり、追加遅延は 1.90ms ＋ 応答側の時間で、追加遅延のヒストグラムに入る。
- `tenant_added_latency` と本文の検査の遅れには、テナント T の `tenant_id` が付く。送信先の名前、ファイル名、`user_ref` はどの指標にも付かない。判定の記録（規則の ID、段階）はイベント側に書く。

### 4.9 ダッシュボード

| ダッシュボード | 見る人 | 中身 |
| --- | --- | --- |
| データプレーンの概況 | 当番 | PoP ごとの可用性、追加遅延、フローの数、`inspection_skipped`、バンドルの古さ |
| PoP の詳細 | Ops | サーバーごとの CPU・メモリ・接続、HSM の作成の数、検査エンジン、ローカルの保管 |
| 正しさ | QA、セキュリティ | 品質の判定に使う SLI、ハートビートの状態、`watch` の結果 |
| テナント | Ops、サポート | テナントごとの追加遅延、リソースの上限への到達、本文の候補の割合、不明の値の割合 |
| コントロールプレーン | Ops | 管理画面、公開から適用まで、ID の反映、SIEM の遅れ |

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 専用線の障害で計測を送れない | `pop-otel` の送信の失敗 | ローカルに 24 時間ためる。PoP のローカルの Prometheus で見る。ポリシーの適用は変えない | 戻ったら再送する |
| `pop-otel` の停止 | サーバーのハートビート | 計測の欠落。サービスは止めない | サーバーの再起動 |
| AMP・Grafana の障害 | コントロールプレーンの監視 | 本体のアラートが止まりうる。`watch` の監視とハートビートは別の経路で動く | AWS の復旧 |
| ハートビートが 5 分届かない | `watch` | 「確認できていない」として呼び出す | 送り手の調査 |
| 監視用端末の回線の障害 | `watch` の端末のハートビート | その端末の結果を可用性の計算から外し、通知する（端末 1 つの障害でデータプレーンの停止としない） | 回線の復旧 |
| `failure-audit` の停止 | ハートビート | 「確認できていない」 | 起動し直し、その間のイベントを数え直す |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| ローカルの計測の保管 | サーバーごとに 24 時間 | ADR-0071 |
| `tenant_id` を付けるメトリクス | 20 まで | ADR-0071 |
| データプレーンのトレースのサンプル | 1 万件に 1 件、遅いトランザクションは 100 件に 1 件 | ADR-0071 |
| 監視用端末のテスト | 5 分ごと | [quality.md](../quality.md) の 4.2 節 |
| ハートビートの間隔と欠落の判定 | 1 分、5 分 | ADR-0072 |
| メトリクスの保持 | AMP 150 日 | 本システムの値 |

## 7. セキュリティ

- 計測の経路にマスクする値を出さない。許可リストと型検査で守る（ADR-0071）。
- `watch` は本体から変えられず、テナントのデータに経路を持たない（ADR-0072）。
- PoP のローカルの Prometheus は、PoP の管理ネットワークからだけ届く。
- 監視用テナントの端末証明書と合成のアカウントの資格情報は `watch` の中のシークレットの保管に置き、本体のアカウントに置かない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| PROP-OBS-001 | 性質 | 任意のトランザクションの事実（マスクする値を含む）で、計装が出すログの項目・ラベル・属性が許可リストの中にあり、マスクする値を含まない |
| PROP-OBS-002 | 性質 | 任意の障害のイベントの列で、`failure-audit` の数え直しと `decide_on_failure` の結果が一致する（違うイベントを混ぜたときだけ数が増える） |
| DT-OBS-001 | 決定表 | SLI ごとの「数えないもの」の分け（ポリシーで止めた、送信先の障害、予定の drain）が `outcome` のラベルどおりになる |
| — | lint | 一覧にない項目、マスクする値の型を渡すコード（ADR-0071） |
| — | 障害注入 | 専用線を 6 時間切る、ハートビートを止める、監視用テナントの誤りを検証の PoP に入れる（ADR-0072） |
| — | CI | アラートの注釈の URL の検査 |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `telemetry-schema`（新） | E1 | 許可リスト、`crates/telemetry`・`packages/telemetry`、型検査と lint（ADR-0071） |
| `pop-telemetry-pipeline`（新） | E2 | `pop-otel`、ローカルの保管とローカルの Prometheus、専用線の上の送信 |
| `sli-instrumentation`（新） | E4 | 追加遅延、ハンドシェイク、本文の検査、判定の遅れのヒストグラム（E6・E10 の指標を含む） |
| `watch-account-and-heartbeats`（新） | E1 | `watch` のアカウント、ハートビートの受け口、デッドマンスイッチ、直接の呼び出し（ADR-0072） |
| `client-sim-and-canary-devices` | E3 | 監視用端末の置き場所とテストの組 |
| `canary-tenants` | E13 | 監視用テナント A・B と `watch` からの確認 |
| `failure-audit`（新） | E14 | 障害のイベントの数え直し（PROP-OBS-002） |
| `alerts-and-dashboards`（新） | E16 | アラートの規則、注釈の検査、ダッシュボード |

## 10. 未決の問い（intent へ）

- **海外の事務所の想定の監視用端末（P29。2026-12-23 に PM が決定）**：海外の事務所を開くまで置かない。開くのは、法務の L4・L6 の結論の後である（P6）。
- **状況のページ単位（P25。2026-12-23 に PM が決定。Ops の確認も必要）**：顧客向けの状況のページは、PoP の単位（東京・大阪）で出す。
- **監視用端末の家庭の回線（Ops）**：家庭の回線を本システムで契約するか、社員の協力の端末を使うか。社員の協力の端末は個人の通信と混ざるので、推奨は本システムの契約。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に、可観測性の PROP-OBS・DT-OBS を追加する。
- 2.2.1 節 G の漏れの経路の表に、メトリクス、アプリのログ、トレース、`watch` の結果の行を追加する。
- 4.1 節の判定基準の表の注に、ハートビートの欠落の間は「確認できていない」として判定しないことを追加する。

**runbooks**

- 1 節に「ハートビートの欠落（`watch`）」を追加する：5 分で呼び出し（品質の判定に使う）。
- 1 節の「追加遅延」の注に、本文の段階に回ったトランザクションを除くこと、「ポリシーの適用」の注にコントロールプレーンの時計での上限値であることを足す。
- 4 節の計画の手順に `telemetry-gap.md`（専用線の障害中の計測の見方、ローカルの Prometheus への入り方）を追加する。作る Story は `pop-telemetry-pipeline`。
- 5 節の定期作業に「`watch` の監視用端末とテスト用送信先の棚卸し（毎月、Ops）」を追加する。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `canary_results` | 時刻、監視用端末、PoP、テストの種類、期待、結果、遅れ、CA の指紋 | `watch` のアカウント |
| `heartbeats` | SLI の名前、ウィンドウ、件数、最後に確認した時刻、送り手のバージョン | `watch` のアカウント |
| `failure_audit_mismatches` | 時刻、PoP、部品、トラフィックの種類、型、上書き、実際の結果、数え直しの結果 | ログの保管（ID と理由コードだけ） |
