# Runbooks: CrowdStrike

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材では、障害の重さの考え方がほかと違う。クラウドが止まっても、端末の守りは続く。反対に、クラウドが正常でも、配った更新が端末を止めていることがある。**配布の画面が静かな時ほど、元気の報告の数を見る。**

## 1. SLI と SLO

| SLI | SLO（S1） | 外れたときの扱い | 品質の判定に使う |
| --- | --- | --- | --- |
| センサーが関わる OS の停止 | 0（NFR-003） | 1 台でチケット、2 台で配布の停止と呼び出し | ○ |
| センサーの異常終了 | 1 万台・日あたり 1 件以下（NFR-003） | 比べの組の 3 倍で配布の停止と呼び出し | ○ |
| 沈黙の率の差 | 1 ポイント未満（NFR-004） | 自動で停止と戻し、呼び出し | ○ |
| `safe_mode` の端末 | 1 万台あたり 1 台未満 | 超えたら呼び出し | ○ |
| 端末の検知の速さ | p99 1 秒（NFR-006） | p99 が 3 秒でチケット | |
| クラウドの検知の速さ | p95 60 秒（NFR-006） | p95 が 5 分を 10 分続けたら呼び出し | |
| 隔離と解除 | p95 30 秒（NFR-008） | p95 が 5 分で呼び出し | |
| 上限を超えた自動の隔離、確かめに失敗した命令の実行 | 0（NFR-009、NFR-013） | 1 件で呼び出し（SEV1 の候補） | ○ |
| テナントの取り違え | 0（NFR-012） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 受け口の可用性 | 月間 99.95%（NFR-011） | バーンレート | |
| 管理画面と命令の可用性 | 月間 99.9%（NFR-011） | バーンレート | |
| 検索できるまで | p95 2 分（NFR-010） | p95 が 15 分でチケット | |
| 記録の欠け | 0.1% 以下（NFR-010） | 1% で呼び出し | ○ |

- SLO の窓は 30 日。エラーバジェットを使い切ったら、信頼性の作業を先にする。
- 受け口が止まっている間、端末は手元にためる。72 時間を超えると記録が欠ける。

## 2. 上限とフラグ

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| 輪の台数と待ち | ADR の表 | [ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md) | `ops.content_rollout_enabled`、`ops.sensor_rollout_enabled`（止めるだけ） |
| 自動の隔離 | 1 時間に 1% か 5 台 | [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md) | `ops.auto_isolation_enabled`（止めるだけ） |
| 命令 | 種類ごとの上限 | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md) | `ops.remote_commands_enabled`（止めるだけ。解除の命令は止めない） |
| 評判の取り込み | 平常の 10 倍で停止 | [ADR-0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md) | `ops.intel_ingest_enabled`（止めるだけ） |
| 手元の保管 | 72 時間、500 MB | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) | — |

- 決定表、上限、輪の条件は、運用で変えない。
- `ops.*` を戻す操作は、2 人の承認にする。

## 3. リリースとロールバック

- **センサー**：月 1 回。6 つの輪を 3 週間かけて通す。顧客は最新か 1 つ前を選ぶ。
- **検知の規則**：平日に毎日。普段の道は約 3 営業日、緊急の道は 2 時間。
- **クラウド**：検証 → 5% → 25% → 100%。
- **戻し**：規則とセンサーは、前の正しいものを新しい連番で署名し直して配る。壊れた端末は自分で戻る（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)）。
- **凍結**：金曜の 15 時以降、祝日の前日、年末年始は、センサーと止める規則を新しく出さない。緊急の道は使える。
- 本番へのデプロイは、作成者と別の人が承認する。

## 4. アラートと手順

| アラート | 手順 |
| --- | --- |
| 配布の自動の停止、沈黙の率、OS の停止 | [bad-update-on-endpoints.md](bad-update-on-endpoints.md) |
| 誤った停止・隔離の急増、上限への到達 | [mass-false-positive.md](mass-false-positive.md) |
| 署名の境界・管理者の資格の漏れの疑い | [signing-or-console-compromise.md](signing-or-console-compromise.md) |
| デプロイの後の悪化 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| リージョンの障害 | [disaster-recovery.md](disaster-recovery.md) |
| そのほかの事故 | [incident-response.md](incident-response.md) |

## 5. 定期作業

| 作業 | 頻度 |
| --- | --- |
| 輪が止まる訓練 | 四半期 |
| 大阪への切り替えの訓練 | 半年 |
| 署名の鍵の入れ替えの訓練 | 年 1 回 |
| 実機の部屋の機種の見直し（顧客の端末の分布と比べる） | 四半期 |
| 7 日来ない端末の一覧の確かめ | 毎週（テナントへ自動で送る） |
