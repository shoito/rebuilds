# Runbooks: CrowdStrike

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材では、障害の重さの考え方がほかと違う。クラウドが止まっても、端末の守りは続く。反対に、クラウドが正常でも、配った更新が端末を止めていることがある。**配布の画面が静かな時ほど、元気の報告の数を見る。**

## 1. SLI と SLO

| SLI | SLO（S1） | 外れたときの扱い | 品質の判定に使う |
| --- | --- | --- | --- |
| センサーが関わる OS の停止 | 0（NFR-003） | 1 台でチケット（R0 なら 1 台で配布の停止）、2 台で配布の停止と呼び出し | ○ |
| センサーの異常終了 | 1 万台・日あたり 1 件以下（NFR-003） | 比べの組の 3 倍かつ 3 台以上で配布の停止と呼び出し | ○ |
| 沈黙の率の差 | R2 から後は 1 ポイント未満。R3 から後は偶然の幅（標準誤差）の 4 倍未満も。R0 は 0 台、R1 は 5 台未満（NFR-004、DT-ROL-001） | 自動で停止と戻し、呼び出し | ○ |
| `safe_mode` の端末 | 1 万台あたり 1 台未満 | 超えたら呼び出し | ○ |
| 端末の検知の速さ | p99 1 秒（NFR-006） | p99 が 3 秒でチケット | |
| クラウドの検知の速さ | p95 60 秒（NFR-006） | p95 が 5 分を 10 分続けたら呼び出し | |
| 隔離と解除 | p95 30 秒（NFR-008） | p95 が 5 分で呼び出し | |
| 上限を超えた自動の隔離、確かめに失敗した命令の実行 | 0（NFR-009、NFR-013） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 承認の記録のない署名 | 0 | 1 件で呼び出し（SEV1 の候補） | ○ |
| テナントの取り違え | 0（NFR-012） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 受け口の可用性 | 月間 99.95%（NFR-011） | バーンレート | |
| 管理画面と命令の可用性 | 月間 99.9%（NFR-011） | バーンレート | |
| 検索できるまで | p95 2 分（NFR-010） | p95 が 15 分でチケット | |
| 記録の欠け（端末が自分で捨てた数を除く） | 0.1% 以下（NFR-010） | 1% で呼び出し。翌朝は仮の値で、4 日後に確定する | ○ |

- SLO の窓は 30 日。エラーバジェットを使い切ったら、信頼性の作業を先にする。
- 受け口が止まっている間、端末は手元にためる。72 時間か 500 MB を超えると、大事でない種類から捨てる。
- 品質の判定に使う SLI が 5 分確かめられなければ、呼び出す。その間を「正常」と読まない（[observability.md](../architecture/observability.md)）。

## 2. 上限とフラグ

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| 輪の台数と待ち | ADR の表 | [ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md) | `ops.content_rollout_enabled`、`ops.sensor_rollout_enabled`（止めるだけ。当てた端末は戻らない） |
| 自動の隔離 | 60 分に 1% か 5 台、24 時間に 3% か 10 台（多いほう） | [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)、[ADR-0046](../decisions/0046-blast-limit-ledger-in-command-signer.md) | `ops.auto_isolation_enabled`（止めるだけ） |
| 命令 | 種類ごとの上限 | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md) | `ops.remote_commands_enabled`（止めるだけ。解除の命令は止めない） |
| 評判の取り込み | 平常の 10 倍で停止 | [ADR-0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md) | `ops.intel_ingest_enabled`（止めるだけ） |
| 人が承認した隔離 | 60 分に 10% か 20 台を超えたら、`tenant_owner` を含む 2 人と 15 分の待ち | ADR-0046 | — |
| 送り直しの速さ | 毎秒 9 万件から、今の記録の量を引いた残り | [ADR-0068](../decisions/0068-fixed-peak-capacity-and-admission.md) | 受け口が自動で決める |
| AI の要約 | テナントで 1 日 100 回 | [ADR-0052](../decisions/0052-ai-summary-boundary.md) | `ops.ai_summary_enabled`（止めるだけ） |
| 手元の保管 | 72 時間、500 MB | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) | — |

- 決定表、上限、輪の条件は、運用で変えない。
- `ops.*` を戻す操作は、2 人の承認にする。

## 3. リリースとロールバック

- **センサー**：月 1 回。6 つの輪を 3 週間かけて通す。待ちは R0 から順に 2・2・3・4・4 営業日で、合計 15 営業日。重い弱点を直す時だけ、2 人の承認で各輪 1 営業日（合計で最短 5 営業日）まで縮められる（[ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md)）。顧客は最新か 1 つ前を選ぶ。
- **検知の規則**：平日に毎日。普段の道は約 3 営業日。緊急の道は、R5 が開くまで 2 時間、最後の 2,000 台はその約 30 分後。検証の部屋の切り替えが要る時は、さらに最大 10 分（合わせて約 2 時間 30 分から 2 時間 40 分）。
- **クラウド**：検証 → 5% → 25% → 100%。
- **戻し**：規則とセンサーの戻しは、公開の時に 2 人が承認し、新しい連番で署名しておく。止まったら自動で配る。自動で止まらなければ、Ops の 1 人が「止めて戻す」を選ぶ（[ADR-0033](../decisions/0033-overlapping-releases-and-presigned-reverts.md)）。止まった輪の再開には、2 人の承認が要る。壊れた端末は自分で戻る（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)）。
- **凍結**：金曜の 15 時以降、祝日の前日、年末年始は、センサーと止める規則を新しく出さない。緊急の道は使える。
- 本番へのデプロイは、作成者と別の人が承認する。

## 4. アラートと手順

| アラート | 手順 |
| --- | --- |
| 配布の自動の停止、沈黙の率、OS の停止 | [bad-update-on-endpoints.md](bad-update-on-endpoints.md) |
| 誤った停止・隔離の急増、上限への到達 | [mass-false-positive.md](mass-false-positive.md) |
| 署名の境界・管理者の資格の漏れの疑い | [signing-or-console-compromise.md](signing-or-console-compromise.md) |
| デプロイの後の悪化 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 沈黙の急増（全体か 1 つのテナント）、見張りの心拍の途切れ、SLI が確かめられない | [device-silence.md](device-silence.md) |
| リージョンの障害 | [disaster-recovery.md](disaster-recovery.md) |
| そのほかの事故 | [incident-response.md](incident-response.md) |

手順のいらないアラート（チケットにして、担当が営業時間に調べる）：

| アラート | 担当 | 見るもの |
| --- | --- | --- |
| `contract_unknown`、`seq_conflict`、`remasked` | Dev | 新しいセンサーと受け口の契約、伏せ方の漏れ（[telemetry-pipeline-and-search.md](../architecture/telemetry-pipeline-and-search.md)）。`remasked` が続けば法務（L2）にも知らせる |
| `detection_lost` | Dev、検知の担当 | 1 件でも SEV2 として扱う |
| `rule_unknown` の急な増え、1 つの規則の上限への到達、珍しさの表の失敗 | 検知の担当 | 規則と契約のバージョン（[detection-content.md](../architecture/detection-content.md)、[cloud-detection-and-incidents.md](../architecture/cloud-detection-and-incidents.md)） |
| 受け口・処理・MSK の使用率、送り直しの残り | Ops | [capacity.md](../architecture/capacity.md) の 7 節 |

計画のもの（まだない）：`legal-request.md`（捜査機関等の照会。法務の確認待ち：L8 の結論の後に書く）。

## 5. 定期作業

| 作業 | 頻度 |
| --- | --- |
| 輪が止まる訓練 | 四半期 |
| 大阪への切り替えの訓練 | 半年 |
| 署名の鍵の入れ替えと、2 つの根の鍵を使う訓練 | 年 1 回 |
| 検証の部屋を緊急に R0 へ切り替える訓練 | 毎月 |
| 試しの呼び出し（本体と見張りの両方の道） | 毎週 |
| クラウドのイメージの作り直し | 毎週 |
| 署名の記録と承認の記録の照らし合わせ | 毎日（自動） |
| 運用者がテナントの記録を見た記録の照らし合わせ | 毎週 |
| 実機の部屋の機種の見直し（顧客の端末の分布と比べる） | 四半期 |
| 7 日来ない端末（`long_absent`）、`safe_mode`・`degraded` の端末、隔離したまま 7 日の端末の一覧の確かめ | 毎週（テナントへ自動で送る） |
| 新しい macOS と Windows の公開の前の、検証の部屋での確かめ | 公開のたび |
