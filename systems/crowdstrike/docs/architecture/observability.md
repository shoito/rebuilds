# Observability: CrowdStrike

センサーとクラウドの計測、SLI の数え方、見張りの端末とテナント、自分のサービスの見張りの設計。全体像は [README.md](README.md) にある。SLO の値とアラートの重さの正本は [runbooks/README.md](../runbooks/README.md) で、ここには数える仕組みを書く。

この題材の計測には、ほかにない難しさがある。**壊れた端末、止められた端末、つながらない端末は、どれも静かである。** 誤りの数だけを見ていると、最悪の時に画面が最も静かになる。この文書の中心は、静かさに気づくことである。

| 決定 | ADR |
| --- | --- |
| 端末の沈黙を、別の道の心拍と断りの有無で分けて扱う | [0066](../decisions/0066-silence-classified-from-heartbeats.md) |
| 見張りを別のアカウントに置き、見張りの停止も異常として呼び出す | [0067](../decisions/0067-watch-account-and-mutual-heartbeats.md) |

## 1. 範囲

持つもの：心拍の形、沈黙の分け方、SLI を数える場所、見張りの端末とテナント、`watch`、計測に入れてよい項目。

| 持たないもの | 任せる領域 |
| --- | --- |
| 輪の沈黙の統計と、配布の停止の判定 | `content-and-sensor-rollout.md` |
| 記録の件数の照らし合わせの計算 | `telemetry-pipeline-and-search.md` |
| テナントへの知らせの画面と送り方 | `admin-console-and-investigation.md`、`cloud-detection-and-incidents.md` |
| `watch` のアカウントのネットワーク | [infrastructure.md](infrastructure.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003、NFR-004 | OS の停止、異常終了、沈黙を数える |
| NFR-006、NFR-008 | 見張りの端末で、検知と隔離の時間を端から端まで測る |
| NFR-009、NFR-012、NFR-013 | 上限・テナント・命令の誤りを、本体と別の道で確かめる |
| NFR-010 | 送った数と保管した数の差を受け取り、知らせる |
| NFR-011 | 受け口・画面・検索の可用性を、外から数える |
| REQ-OBS-001 | 品質の判定に使う SLI が 5 分確かめられなければ呼び出す。その間を緑にしない |
| REQ-OBS-002 | 計測とログに、伏せる値、利用者の名前、ファイルの名前が出た件数 0 |
| REQ-OBS-003 | 心拍は、記録の道が詰まっても届く |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 端末の状態 | 端末の API に、最後に見た時刻（`last_seen`）、つながっているかを聞く操作、`reduced_functionality_mode` の項目がある。値の意味はページに書かれていない | [Hosts の API](https://developer.crowdstrike.com/api-reference/collections/hosts/)（2026-12-23。ページの途中まで確かめた） |
| 障害の時の使い方 | 2024 年 7 月の障害で、影響を受けた端末を探す画面を顧客に配った。心拍の出来事を使う | [配られた画面の説明](https://www.crowdstrike.com/wp-content/uploads/2024/07/Granular-status-dashboards-to-identify-Windows-hosts-impacted-by-content-issue-v8.6-updated.pdf)（検索の結果の要約で確かめた。2026-12-23） |
| 配布の中の監視の強化 | 対策として、段階の配布の間の、センサーと端末の計測の強化を挙げた | [Preliminary PIR](https://www.crowdstrike.com/blog/falcon-content-update-preliminary-post-incident-report/)（[README.md](README.md) の 1.4 節） |
| 心拍の間隔、沈黙の扱い、SLI の数え方 | 公開のページで確かめられなかった | **未検証** |

## 4. 全体の流れ

記録、心拍、見張りの 3 つの道を分ける。1 つが詰まっても、ほかの道で気づける。

```mermaid
flowchart LR
    s["sensor"]
    gw["device-gateway"]
    q1["MSK<br/>記録"]
    q2["MSK device-health<br/>心拍と健康の報告"]
    sil["silence-monitor<br/>DT-OBS-001"]
    roll["rollout-service"]
    met["計測の保管<br/>AMP、CloudWatch"]
    al["本体の知らせ"]
    w["watch（大阪）<br/>見張りの端末 8 台"]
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
    met -->|"1 分ごとの心拍"| w
    w -->|"公開の入口だけ"| gw
    w --> page
```

道具は OpenTelemetry → CloudWatch・AMP・X-Ray と Managed Grafana で、ほかの題材と同じである（README の 4 節）。

### 4.1 計測に入れてよい項目

許可の一覧から作った項目だけを使う。形は [Netskope の ADR-0071](../../../netskope/docs/decisions/0071-pop-telemetry-path-and-schema.md) を引き継ぐ。

- 入れてよい：`tenant_id`（決めた計測だけ）、センサーとバンドルの番号、機種、OS の番号、理由のコード、数、時間。
- 入れない：`user_ref`、利用者の名前、ファイルの名前と場所、引数、通信の宛先。
- `device_id` は計測のラベルにしない。1 台ごとの状態は DB の `device_health` に置く。

## 5. 沈黙に気づく

### 5.1 心拍

`sensor_heartbeat` を 5 分ごとに送る。6 万台で毎秒約 200 件である。

| 項目 | 何が分かるか |
| --- | --- |
| 動きの段（`last_known_good`（普段）、`trial`、`safe_mode`） | 守りが弱まっている端末（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)） |
| センサー、バンドル、`trust-list`、設定の番号 | どの更新に偏っているか |
| 出来事の数（見た・送った・捨てた） | つながっているのに記録が減った端末 |
| `enforcement_skipped` と `rule_budget_exceeded` の数 | 止めるはずが通した数（[ADR-0006](../decisions/0006-sensor-failure-decision-table.md)） |
| 最後の再起動の理由（普段、電源断、OS の停止、センサーの異常終了） | 戻ってきた端末に、何が起きていたか |
| 隔離の状態 | クラウドの考えとの食い違い |

電源を切る・寝る時は、`going_offline` を最善の努力で送る。

### 5.2 1 台の状態

表 5.3 が扱いの正本で、図は 1 台の状態の移り方の要約である。

```mermaid
stateDiagram-v2
    [*] --> online : 登録して最初の心拍
    online --> offline_announced : going_offline
    online --> silent : 15 分、心拍がない
    offline_announced --> online : 心拍
    silent --> online : 心拍と、再起動の理由
    offline_announced --> long_absent : 7 日
    silent --> long_absent : 7 日
    long_absent --> online : 心拍
    long_absent --> [*] : 退役
```

### 5.3 沈黙の扱い（DT-OBS-001）

上から見て、最初に当たった行で決める。広いものから先に疑う。

| 行 | 見えたこと | まず疑うもの | 扱い |
| --- | --- | --- | --- |
| 1 | 多くのテナントが同時に静か。見張りの端末もつながらない | 本システムの受け口 | 呼び出す。受け口の障害として扱う。行 3〜8 の知らせは止める |
| 2 | 多くのテナントが同時に静か。見張りの端末はつながる | 心拍の道、または広い回線の障害 | 呼び出す。記録の道の件数と比べる |
| 3 | 同じセンサーかバンドルの番号の端末に偏る | 更新 | `rollout-service` の停止（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)）。自動で止まっていなければ、Ops が「止めて戻す」を選ぶ |
| 4 | 1 つのテナントで、断りのない沈黙が急に増えた | テナントの回線・停電、または攻撃 | テナントに至急の知らせ。Ops に知らせる |
| 5 | 隔離中の端末の、断りのない沈黙 | 隔離の不具合、電源、または攻撃 | そのインシデントに書き足し、テナントに知らせる |
| 6 | 直前に重い検知があった端末の、断りのない沈黙 | 攻撃の続き、または電源 | 行 5 と同じ |
| 7 | 心拍は届くが、記録が自分の普段より大きく減った | センサーの不具合、記録の道、または攻撃 | テナントの一覧に出す。同じ番号に偏れば行 3 |
| 8 | そのほかの 1 台の沈黙 | 電源を切った | 知らせは出さず、管理画面の端末の一覧に出す。7 日続けば、テナントの週の一覧にも出す |

- 「多く」「急に」「大きく」「直前」の値は、開発リポジトリの限られた場所に置く（ADR-0066、[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)）。`sensor-cost-poc` と R1 の計測で決める。
- 比べる相手は、過去 4 週の同じ曜日と時刻の中央値。祝日は、日曜と比べる。
- 行 4〜7 の知らせは「攻撃」と決めつけない。考えられる理由を並べる。

### 5.4 例：1 つの事務所の 620 台が同時に静かになる

水曜の 10:20。テナント A（2,000 台、この時 1,400 台が接続中）で、620 台の心拍が途切れた。

```mermaid
sequenceDiagram
    participant D as テナント A の 620 台
    participant M as silence-monitor
    participant W as watch の見張りの端末
    participant O as Ops
    participant T as テナント A の担当

    D->>M: 10:20 最後の心拍。going_offline はない
    Note over M: 10:35 心拍 3 回分が来ない
    M->>W: 見張りの端末はつながっているか
    W-->>M: 8 台ともつながる
    M->>M: ほかの 29 社は普段どおり。バンドルの偏りもない
    M->>T: 10:36 至急の知らせ（行 4）
    M->>O: 10:36 知らせ
    T-->>O: 10:45 事務所の回線の機器が止まっている
    D->>M: 11:00 戻る。再起動はしていない
    D->>M: ためた記録を送り直す
```

| 問い | 答え | 根拠 |
| --- | --- | --- |
| 端末は守られていたか | 守られていた | 手元の規則で動く（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 記録は失われたか | 0 件。1 台 約 1,200 件、合計 約 74 万件を後から送る | 40 分 × 60 秒 × 0.5 件/秒（README の 2 節の平均 3 万件/秒 ÷ 6 万台） |
| 更新の事故ではないと、なぜ言えるか | 同じバンドルの、ほかの端末が普段どおり。戻った端末の再起動の理由がない | DT-OBS-001 の行 3 |
| 気づくまで | 16 分 | 心拍 3 回分と、1 分の集計 |

もしこの 620 台が、同じバンドルを当てた直後なら、行 3 が先に当たり、輪が止まる。

## 6. SLI の数え方

runbooks の 1 節の SLI を、どこで数えるか。「外」は `watch` が別の道で確かめるものである。

| SLI | 数える場所 | 数え方 | 外 |
| --- | --- | --- | --- |
| センサーが関わる OS の停止 | 心拍の再起動の理由 | OS の停止の後に戻った端末の数。人がセンサーの関わりを判定する。戻らない端末は沈黙でしか見えない | |
| センサーの異常終了 | `sensor-guard` の記録（戻った後に届く） | 件数 ÷ 動いた端末の日数 | |
| 沈黙の率の差 | `rollout-service` | 当てた組 − 比べの組 | 訓練 |
| `safe_mode` の端末 | 心拍 | 今その段にある端末 ÷ 接続中の端末 | |
| 端末の検知の速さ | センサー | 出来事の時刻から判定まで。端末の中の巻き戻らない時計 | ○ |
| クラウドの検知の速さ | `correlator` | 受け口が受けた時刻からインシデントまで。端末の時計を使わない | ○ |
| 隔離と解除 | `command-signer` と端末の返事 | 承認（自動は依頼）から、端末の返事が届くまで | ○ |
| 上限を超えた自動の隔離 | 署名の記録を数え直す | 署名の境界と別の実装で、毎時数える | ○ |
| 確かめに失敗した命令の**実行** | 端末の実行の記録と、署名の記録 | 署名の記録にない実行の数。拒んだ数は別に数える | ○ |
| テナントの取り違え | 見張りのテナント A と B | 5 分ごとの確かめの失敗 | ○ |
| 受け口の可用性 | `watch` | 1 分ごとの試しの成功 ÷ 全部 | ○ |
| 管理画面と命令の可用性 | `watch` と入口の記録 | 誤り・時間切れでない要求 ÷ 全部 | ○ |
| 検索できるまで | `watch` | 合成の記録を送ってから、検索に出るまで | ○ |
| 記録の欠け | 照らし合わせの結果 | 端末の数と保管の数の差（日ごと） | |

## 7. 見張り

見張りの端末は 8 台（東京・大阪 × Windows・macOS × テナント A・B）。R0 の部屋とは別に置く。

| 確かめること | 間隔 | 合格 | 外れた時 |
| --- | --- | --- | --- |
| 合成の場面 → 端末の検知 → インシデント → 知らせ | 15 分 | すべての場面が出る | 2 回続けて呼び出し |
| 隔離 → 残す道だけが通る → 解除 | 1 時間 | 5 分以内に両方 | 1 回で呼び出し |
| A と B が互いに見えない | 5 分 | 見えた数 0 | 1 回で呼び出し（SEV1 の候補） |
| 別のテナントの命令を拒む | 1 時間 | 拒んだ | 1 回で呼び出し |
| 受け口・画面・検索 | 1 分 | 応答がある | runbooks の値 |

場面は `behavior-sim` の合成の出来事と、EICAR の試験の文字列だけを使う。

### 7.1 見張りを見張る

| 止まったもの | 気づくもの | 気づくまで |
| --- | --- | --- |
| 本体の計測・知らせ | `watch`（心拍が 5 分来ない） | 5 分 |
| `watch` | 本体（心拍が 5 分来ない） | 5 分 |
| 見張りの端末の 1 台 | `watch`。片方の場所の 1 台が残る | 15 分 |
| 呼び出しの道 | 毎週の試しの呼び出し | 最大 7 日 |
| 東京のリージョン | `watch`（主は大阪） | 5 分 |

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 記録の MSK の区画が詰まる | 読み残しの量 | 心拍は別の区画なので届く。沈黙と数えない | 端末が後で送り直す |
| `silence-monitor` が止まる | `watch` への心拍 | 沈黙を「確かめられていない」とする。`rollout-service` は自分で判定を続ける | 止まった間の心拍を読み直す |
| 端末の時計がずれている | 受け口の時刻との差 | 沈黙は受け口の時刻で数える | テナントの一覧に出す |
| 計測の保管が止まる | `watch` | 呼び出す。端末の守りは変わらない | 直す |

## 9. 守れないこと

- 1 台が静かな時、電源断・回線・故障・攻撃のどれかを、本システムだけで見分けること。
- センサーを入れていない端末に気づくこと。MDM の一覧との差で補う（`identity-and-device-enrollment.md`）。
- 乗っ取られた端末が送る、つじつまの合ったうその心拍を見抜くこと。
- 起動しない端末で、何が起きたかを知ること。沈黙としてだけ見える。
- 本体、`watch`、呼び出しの提供者が同時に止まった時に気づくこと。

## 10. テスト

- DT-OBS-001：合成の心拍の列で全行。行の順番の優先も確かめる。
- 件数の少ない場面：深夜、祝日、10 台のテナントで、行 4 が騒がない。
- 障害の注入：記録の区画だけ、心拍の区画だけ、`watch` だけを止める。
- 漏れの経路：合成の秘密と名前を記録に入れ、計測・ログ・呼び出しの文に出ない（REQ-OBS-002）。
- 訓練：見張りの端末 1 台の通信を毎週切り、15 分で数えられることを見る。

## 11. Story の候補

| Epic | Story |
| --- | --- |
| E1 | `telemetry-schema-allowlist`、`watch-account-and-heartbeats` |
| E4 | `sensor-heartbeat-and-going-offline` |
| E6 | `silence-monitor`（DT-OBS-001） |
| E9 | `quiet-devices-weekly-list` |
| E14 | `watch-devices-end-to-end`、`silence-threshold-tuning` |

## 12. 未決の問い（intent へ）

- 決定（P41）：1 台の沈黙は、直前に重い検知がなければ知らせない（DT-OBS-001 の行 8）。毎日の電源切りで知らせが埋まるのを避ける。
- 決定（P43）：見張りの実機 8 台の費用は、費用の表に入っていないが、認める。額は E1 の始めに見積もる。
- 法務（L1）：最後につながった時刻は、社員の勤務の様子を示しうる。テナントの画面にどこまで出すか。

## 13. quality.md・runbooks・data-model への項目

- **quality.md**：接頭辞 DT-OBS、REQ-OBS。4.2 節の見張りに、台数（8 台）と「別のテナントの命令を拒む」を足す。
- **runbooks**：4 節に「沈黙の急増（1 つのテナント）」と「見張りの心拍が途切れた」を足す。5 節に、毎週の試しの呼び出しを足す。
- **data-model**：

| 表 | 主な列 |
| --- | --- |
| `device_health` | `tenant_id`、`device_id`、`presence_state`、`last_heartbeat_at`、`sensor_mode`、`sensor_version`、`bundle_ids`、`config_version`、`last_restart_reason` |
| `silence_events` | `silence_id`、`scope_kind`、`scope_id`、`rule_row`、`started_at`、`ended_at`、`device_count`、`notified_at` |
| `watch_checks` | `check_kind`、`site`、`ran_at`、`result`、`latency_ms`（`watch` に置く） |
