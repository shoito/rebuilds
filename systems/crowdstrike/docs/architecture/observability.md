# Observability: CrowdStrike

センサーとクラウドの計測、SLI の数え方、監視用端末とテナント、自分のサービスの監視の設計。全体像は [README.md](README.md) にある。SLO の値とアラートの重大度の正本は [runbooks/README.md](../runbooks/README.md) で、ここには数える仕組みを書く。

この題材の計測には、ほかにない難しさがある。**壊れた端末、止められた端末、つながらない端末は、どれも静かである。** 誤りの数だけを見ていると、最悪の時に画面が最も静かになる。この文書の中心は、静かさに気づくことである。

| 決定 | ADR |
| --- | --- |
| 端末の無応答を、別の経路のハートビートと予告の有無で分けて扱う | [0066](../decisions/0066-silence-classified-from-heartbeats.md) |
| 監視を別のアカウントに置き、監視の停止も異常として呼び出す | [0067](../decisions/0067-watch-account-and-mutual-heartbeats.md) |

## 1. 範囲

持つもの：ハートビートの形、無応答の分け方、SLI を数える場所、監視用端末とテナント、`watch`、計測に入れてよい項目。

| 持たないもの | 担当する領域 |
| --- | --- |
| リングの無応答の統計と、配布停止の判定 | `content-and-sensor-rollout.md` |
| 記録の件数の照合の計算 | `telemetry-pipeline-and-search.md` |
| テナントへの通知画面と送り方 | `admin-console-and-investigation.md`、`cloud-detection-and-incidents.md` |
| `watch` のアカウントのネットワーク | [infrastructure.md](infrastructure.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003、NFR-004 | OS の停止、異常終了、無応答を数える |
| NFR-006、NFR-008 | 監視用端末で、検知と隔離の時間をエンドツーエンドで測る |
| NFR-009、NFR-012、NFR-013 | 上限・テナント・命令の誤りを本体と別の経路で確認する |
| NFR-010 | 送った数と保管した数の差を受け取り、通知する |
| NFR-011 | 受け口・画面・検索の可用性を外から数える |
| REQ-OBS-001 | 品質の判定に使う SLI が 5 分確認できなければ呼び出す。その間を緑にしない |
| REQ-OBS-002 | 計測とログに、マスクする値、利用者の名前、ファイル名が出た件数 0 |
| REQ-OBS-003 | ハートビートは、記録の経路が詰まっても届く |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 端末の状態 | 端末の API に、最後に見た時刻（`last_seen`）、つながっているかを聞く操作、`reduced_functionality_mode` の項目がある。値の意味はページに書かれていない | [Hosts の API](https://developer.crowdstrike.com/api-reference/collections/hosts/)（2026-12-23。ページの途中まで確認した） |
| 障害時の使い方 | 2024 年 7 月の障害で、影響を受けた端末を探す画面を顧客に配った。ハートビートのイベントを使う | [配られた画面の説明](https://www.crowdstrike.com/wp-content/uploads/2024/07/Granular-status-dashboards-to-identify-Windows-hosts-impacted-by-content-issue-v8.6-updated.pdf)（検索結果の要約で確認した。2026-12-23） |
| 配布の中の監視の強化 | 対策として、段階的な配布の間の、センサーと端末の計測の強化を挙げた | [Preliminary PIR](https://www.crowdstrike.com/blog/falcon-content-update-preliminary-post-incident-report/)（[README.md](README.md) の 1.4 節） |
| ハートビートの間隔、無応答の扱い、SLI の数え方 | 公開ページで確認できなかった | **未検証** |

## 4. 全体の流れ

記録、ハートビート、監視の 3 つの経路を分ける。1 つが詰まっても、ほかの経路で気づける。

```mermaid
flowchart LR
    s["sensor"]
    gw["device-gateway"]
    q1["MSK<br/>記録"]
    q2["MSK device-health<br/>ハートビートと健康の報告"]
    sil["silence-monitor<br/>DT-OBS-001"]
    roll["rollout-service"]
    met["計測の保管<br/>AMP、CloudWatch"]
    al["本体の知らせ"]
    w["watch（大阪）<br/>監視用端末 8 台"]
    page["当番の呼び出し"]
    ten["テナントへの知らせ"]

    s --> gw
    gw --> q1
    gw --> q2
    q2 --> sil
    q2 --> roll
    sil --> ten
    sil --> met
    met --> al --> page
    met -->|"1 分ごとのハートビート"| w
    w -->|"公開の入口だけ"| gw
    w --> page
```

ツールは OpenTelemetry → CloudWatch・AMP・X-Ray と Managed Grafana で、ほかの題材と同じである（README の 4 節）。

### 4.1 計測に入れてよい項目

許可リストから作った項目だけを使う。形は [Netskope の ADR-0071](../../../netskope/docs/decisions/0071-pop-telemetry-path-and-schema.md) を引き継ぐ。

- 入れてよい：`tenant_id`（決めた計測だけ）、センサーとバンドルの番号、機種、OS の番号、理由コード、数、時間。
- 入れない：`user_ref`、利用者の名前、ファイル名と場所、引数、通信の宛先。
- `device_id` は計測のラベルにしない。1 台ごとの状態は DB の `device_health` に置く。

## 5. 無応答に気づく

### 5.1 ハートビート

`sensor_heartbeat` を 5 分ごとに送る。6 万台で毎秒約 200 件である。

| 項目 | 何が分かるか |
| --- | --- |
| 動きの段（`last_known_good`（普段）、`trial`、`safe_mode`） | 保護が弱まっている端末（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)） |
| センサー、バンドル、`trust-list`、設定の番号 | どの更新に偏っているか |
| イベント数（見た・送った・捨てた） | つながっているのに記録が減った端末 |
| `enforcement_skipped` と `rule_budget_exceeded` の数 | 止めるはずが通した数（[ADR-0006](../decisions/0006-sensor-failure-decision-table.md)） |
| 最後の再起動理由（普段、電源断、OS の停止、センサーの異常終了） | 戻ってきた端末に何が起きていたか |
| 隔離の状態 | クラウドの考えとの食い違い |

電源を切る・寝る時は、`going_offline` を最善の努力で送る。

1 台につき、最後に届いた値だけを `device_health` に持つ。届いた時刻の履歴は残さない。社員の勤務の様子を示しうるためである（[regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) の 7 節）。

### 5.2 1 台の状態

表 5.3 が扱いの正本で、図は 1 台の状態遷移の要約である。

```mermaid
stateDiagram-v2
    [*] --> online : 登録して最初のハートビート
    online --> offline_announced : going_offline
    online --> silent : 15 分、ハートビートがない
    offline_announced --> online : ハートビート
    silent --> online : ハートビートと、再起動の理由
    offline_announced --> long_absent : 7 日
    silent --> long_absent : 7 日
    long_absent --> online : ハートビート
    long_absent --> [*] : 退役
```

### 5.3 無応答の扱い（DT-OBS-001）

上から見て、最初に当たった行で決める。広いものから先に疑う。

| 行 | 見えたこと | まず疑うもの | 扱い |
| --- | --- | --- | --- |
| 1 | 多くのテナントが同時に静か。監視用端末もつながらない | 本システムの受け口 | 呼び出す。受け口の障害として扱う。行 3〜8 の通知は止める |
| 2 | 多くのテナントが同時に静か。監視用端末はつながる | ハートビートの経路、または広い回線の障害 | 呼び出す。記録の経路の件数と比べる |
| 3 | 同じセンサーかバンドルの番号の端末に偏る | 更新 | `rollout-service` の停止（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)）。自動で止まっていなければ、Ops が「止めて戻す」を選ぶ |
| 4 | 1 つのテナントで、予告のない無応答が急に増えた | テナントの回線・停電、または攻撃 | テナントに至急の通知。Ops に通知する |
| 5 | 隔離中の端末の、予告のない無応答 | 隔離の不具合、電源、または攻撃 | そのインシデントに書き足し、テナントに通知する |
| 6 | 直前に重い検知があった端末の、予告のない無応答 | 攻撃の続き、または電源 | 行 5 と同じ |
| 7 | ハートビートは届くが、記録が自分の普段より大きく減った | センサーの不具合、記録の経路、または攻撃 | テナントの一覧に出す。同じ番号に偏れば行 3 |
| 8 | そのほかの 1 台の無応答 | 電源を切った | 通知は出さず、管理画面の端末一覧に出す。7 日続けば、テナントの週の一覧にも出す |

- 「多く」「急に」「大きく」「直前」の値は、開発リポジトリの限られた場所に置く（ADR-0066、[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)）。`sensor-cost-poc` と R1 の計測で決める。
- 比べる相手は、過去 4 週の同じ曜日と時刻の中央値。祝日は日曜と比べる。
- 行 4〜7 の通知は「攻撃」と決めつけない。考えられる理由を並べる。

### 5.4 例：1 つの事務所の 620 台が同時に静かになる

水曜の 10:20。テナント A（2,000 台、この時 1,400 台が接続中）で、620 台のハートビートが途切れた。

```mermaid
sequenceDiagram
    participant D as テナント A の 620 台
    participant M as silence-monitor
    participant W as watch の監視用端末
    participant O as Ops
    participant T as テナント A の担当

    D->>M: 10:20 最後のハートビート。going_offline はない
    Note over M: 10:35 ハートビート 3 回分が来ない
    M->>W: 監視用端末はつながっているか
    W-->>M: 8 台ともつながる
    M->>M: ほかの 29 社は普段どおり。バンドルの偏りもない
    M->>T: 10:36 至急の通知（行 4）
    M->>O: 10:36 通知
    T-->>O: 10:45 事務所の回線の機器が止まっている
    D->>M: 11:00 戻る。再起動はしていない
    D->>M: ためた記録を再送する
```

| 問い | 答え | 根拠 |
| --- | --- | --- |
| 端末は守られていたか | 守られていた | 端末内の規則で動く（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 記録は失われたか | 0 件。1 台 約 1,200 件、合計 約 74 万件を後から送る | 40 分 × 60 秒 × 0.5 件/秒（README の 2 節の平均 3 万件/秒 ÷ 6 万台） |
| 更新の事故ではないと、なぜ言えるか | 同じバンドルの、ほかの端末が普段どおり。戻った端末の再起動理由がない | DT-OBS-001 の行 3 |
| 気づくまで | 16 分 | ハートビート 3 回分と、1 分の集計 |

もしこの 620 台が、同じバンドルを適用した直後なら、行 3 が先に当たり、リングが止まる。

## 6. SLI の数え方

runbooks の 1 節の SLI をどこで数えるか。「外」は `watch` が別の経路で確認するものである。

| SLI | 数える場所 | 数え方 | 外 |
| --- | --- | --- | --- |
| センサーが関わる OS の停止 | ハートビートの再起動理由 | OS の停止後に戻った端末数。人がセンサーの関わりを判定する。戻らない端末は無応答でしか見えない | |
| センサーの異常終了 | `sensor-guard` の記録（戻った後に届く） | 件数 ÷ 動いた端末の日数 | |
| 無応答率の差 | `rollout-service` | 適用した組 − 比較用の組 | 訓練 |
| `safe_mode` の端末 | ハートビート | 今その段階にある端末 ÷ 接続中の端末 | |
| 端末の検知の速さ | センサー | イベントの時刻から判定まで。端末内の巻き戻らない時計 | ○ |
| クラウドの検知の速さ | `correlator` | 受け口が受けた時刻からインシデントまで。端末の時計を使わない | ○ |
| 隔離と解除 | `command-signer` と端末の応答 | 承認（自動は依頼）から、端末の応答が届くまで | ○ |
| 上限を超えた自動隔離 | 署名の記録を数え直す | 署名の境界と別の実装で、毎時数える | ○ |
| 確認に失敗した命令の**実行** | 端末の実行記録と、署名の記録 | 署名の記録にない実行数。拒否した数は別に数える | ○ |
| テナントの取り違え | 監視用テナント A と B | 5 分ごとの確認の失敗 | ○ |
| 受け口の可用性 | `watch` | 1 分ごとのテストの成功 ÷ すべて | ○ |
| 管理画面と命令の可用性 | `watch` と入口の記録 | 誤り・時間切れでないリクエスト ÷ すべて | ○ |
| 検索できるまで | `watch` | 合成の記録を送ってから、検索に出るまで | ○ |
| 記録の欠落 | 照合結果 | 端末数と保管数の差（日ごと） | |

## 7. 監視

監視用端末は 8 台（東京・大阪 × Windows・macOS × テナント A・B）。R0 の部屋とは別に置く。

| 確認すること | 間隔 | 合格 | 外れた時 |
| --- | --- | --- | --- |
| 合成の場面 → 端末の検知 → インシデント → 通知 | 15 分 | すべての場面が出る | 2 回続けて呼び出し |
| 隔離 → 許可する通信だけが通る → 解除 | 1 時間 | 5 分以内に両方 | 1 回で呼び出し |
| A と B が互いに見えない | 5 分 | 見えた数 0 | 1 回で呼び出し（SEV1 の候補） |
| 別のテナントの命令を拒否する | 1 時間 | 拒否した | 1 回で呼び出し |
| 受け口・画面・検索 | 1 分 | 応答がある | runbooks の値 |

場面は `behavior-sim` の合成のイベントと、EICAR の試験の文字列だけを使う。

### 7.1 監視を監視する

| 止まったもの | 気づくもの | 気づくまで |
| --- | --- | --- |
| 本体の計測・通知 | `watch`（ハートビートが 5 分来ない） | 5 分 |
| `watch` | 本体（ハートビートが 5 分来ない） | 5 分 |
| 監視用端末の 1 台 | `watch`。片方の場所の 1 台が残る | 15 分 |
| 呼び出しの経路 | 毎週のテスト呼び出し | 最大 7 日 |
| 東京リージョン | `watch`（主は大阪） | 5 分 |

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 記録の MSK の区画が詰まる | 読み残しの量 | ハートビートは別の区画なので届く。無応答と数えない | 端末が後で再送する |
| `silence-monitor` が止まる | `watch` へのハートビート | 無応答を「確認できていない」とする。`rollout-service` は自分で判定を続ける | 止まった間のハートビートを読み直す |
| 端末の時計がずれている | 受け口の時刻との差 | 無応答は受け口の時刻で数える | テナントの一覧に出す |
| 計測の保管が止まる | `watch` | 呼び出す。端末の保護は変わらない | 直す |

## 9. 守れないこと

- 1 台が静かな時、電源断・回線・故障・攻撃のどれかを本システムだけで見分けること。
- センサーを入れていない端末に気づくこと。MDM の一覧との差で補う（`identity-and-device-enrollment.md`）。
- 乗っ取られた端末が送る、つじつまの合ったうそのハートビートを見抜くこと。
- 起動しない端末で、何が起きたかを知ること。無応答としてだけ見える。
- 本体、`watch`、呼び出しの提供者が同時に止まった時に気づくこと。

## 10. テスト

- DT-OBS-001：合成のハートビートの列で全行。行の順番の優先も確認する。
- 件数の少ない場面：深夜、祝日、10 台のテナントで、行 4 が騒がない。
- 障害注入：記録の区画だけ、ハートビートの区画だけ、`watch` だけを止める。
- 漏れの経路：合成のシークレットと名前を記録に入れ、計測・ログ・呼び出しの文に出ない（REQ-OBS-002）。
- 訓練：監視用端末 1 台の通信を毎週切り、15 分で数えられることを見る。

## 11. Story の候補

| Epic | Story |
| --- | --- |
| E1 | `telemetry-schema-allowlist`、`watch-account-and-heartbeats` |
| E4 | `sensor-heartbeat-and-going-offline` |
| E6 | `silence-monitor`（DT-OBS-001） |
| E9 | `quiet-devices-weekly-list` |
| E14 | `watch-devices-end-to-end`、`silence-threshold-tuning` |

## 12. 未決の問い（intent へ）

- 決定（P41）：1 台の無応答は、直前に重い検知がなければ通知しない（DT-OBS-001 の行 8）。毎日の電源切りで通知が埋まるのを避ける。
- 決定（P43）：監視用実機 8 台の費用は、費用の表に入っていないが、認める。額は E1 の始めに見積もる。
- 法務（L1）：最後につながった時刻は、社員の勤務の様子を示しうる。テナントの画面にどこまで出すか。

## 13. quality.md・runbooks・data-model への項目

- **quality.md**：接頭辞 DT-OBS、REQ-OBS。4.2 節の監視に、台数（8 台）と「別のテナントの命令を拒否する」を追加する。
- **runbooks**：4 節に「無応答の急増（1 つのテナント）」と「監視のハートビートが途切れた」を追加する。5 節に、毎週のテスト呼び出しを追加する。
- **data-model**：

| 表 | 主な列 |
| --- | --- |
| `device_health` | `tenant_id`、`device_id`、`presence_state`、`last_heartbeat_at`、`sensor_mode`、`sensor_version`、`bundle_ids`、`config_version`、`last_restart_reason` |
| `silence_events` | `silence_id`、`scope_kind`、`scope_id`、`rule_row`、`started_at`、`ended_at`、`device_count`、`notified_at` |
| `watch_checks` | `check_kind`、`site`、`ran_at`、`result`、`latency_ms`（`watch` に置く） |
