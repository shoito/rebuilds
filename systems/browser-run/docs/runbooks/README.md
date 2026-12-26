# Runbooks: Browser Run

- Owner: Ops
- Status: draft
- Date: 2026-12-23

SLO、上限、リリース、アラートと手順の正本。品質の判定は [quality.md](../quality.md) の 4 節。

## 1. SLI と SLO

| SLI | SLO（月） | 測り方 |
| --- | --- | --- |
| セッションを作る API の成功（429 を除く） | 99.9% | 本番のリクエストと監視 |
| 作るリクエストから CDP が使えるまで | p95 1.0 秒、p99 3 秒 | 本番の計測 |
| 1 回だけの操作の成功（相手のサイトの誤りを除く） | 99.5% | 本番のリクエスト |
| `cdp-gateway` が追加する往復の遅れ | p99 5 ms | 中継の中の計測 |
| 本システムの理由で失われたセッション | 0.1% 以下 | 終わりの理由（`host_lost`、`internal_error`） |
| ライブビューの画面の遅れ | p95 500 ms | 監視 |
| VM の破棄 | p99 10 秒 | `host-agent` |
| 古いブラウザのセッション | 期限外 0 | バージョンごとの数 |
| 使用量の差 | 多い側（ホストの時間が台帳を超える）0.1% 以下、説明できない差 0.1% 以下。ホストごとに見る | 毎日の照合（[metering-and-billing.md](../architecture/metering-and-billing.md)） |

分子・分母と、外すものは [observability-and-release.md](../architecture/observability-and-release.md) の 4.2 節が正本である。

次の 4 つは SLO ではなく、1 件でも SEV1 か SEV2 にする：前のセッションの目印、内部への到達、シークレットの漏れ、人が持つ間の自動操作。

目標を置かずに見る指標（ベータの後に目標を決める）：

| 指標 | 何の印か |
| --- | --- |
| ウォームプールの VM の待ちの p95、VM を壊す時間の平均 | 容量の前提（[pool-and-capacity.md](../architecture/pool-and-capacity.md)） |
| 理由ごとの終わりの数、`suspect` のホストの数、`idle` から再接続した率 | 接続と報告の具合 |
| 接続トークンの誤りの率、失効が効くまでの時間 | 資格情報の扱い |
| 秘密の差し込みの拒否（`field_mismatch`・`origin_mismatch`） | 悪意のある指示のしるし |
| 引き取りから自動操作が止まるまでの時間、掃除の失敗率 | 操作権 |
| 操作記録の欠落の数、受け取りの遅れ | 記録 |
| クロールの `blocked` の率（ホストごと）、`bot-signer` の誤りの率 | 評判 |
| 申し出から応答まで、禁止が効くまでの時間、措置が異議で覆った率 | 相手のサイト |
| 監視の「不明」の率 | 監視そのもの |

**災害**：AZ の停止は、5 分で新しい貸し出しが平常に戻る。東京の停止は、台帳と設定が RPO 5 分、見るだけの再開が 3 時間、貸し出しの再開が 24 時間の目安（PM の P13）。走っているセッションは、どちらでも失われる。東京を失って移った後は、移る前のキーは所有者が確認するまで、MCP の許可は本人が許可し直すまで使えない。

## 2. 上限とパラメーター

| パラメーター | S1 の値 | 決めた場所 |
| --- | --- | --- |
| 1 台のセッション | 150 | [architecture/README.md](../architecture/README.md) の 2 節 |
| ホスト | 15 台（3 AZ × 5） | 同上 |
| ウォームプールの VM | 150（1 台 10）。45〜60 分で作り直す | [ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md) |
| 待ち時間 | 既定 60 秒、上限 20 分 | [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md) |
| 寿命 | 6 時間。10 分前と 1 分前に予告 | 同上 |
| メッセージ | 借り手から 8 MiB、ブラウザから 64 MiB | [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md) |
| 引き渡しの期限 | 既定 10 分。指定は 1〜10 分（DOC-070）。延長を足して 60 分まで | [ADR-0008](../decisions/0008-live-view-and-control-lock.md) |
| ライブビューのリンク | 5 分、1 回 | 同上 |
| 同時実行数（テナントの既定） | 50 | [intent.md](../intent.md) の P16 |
| クロールの間隔 | ホストごとに 1 秒、同時 1（全テナントの合計） | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) |
| クロールの、送信先の IP ごとの新しい接続 | 毎秒 10（全テナントの合計） | 同上 |
| 不足の段階 | 空きが 20% を切ると段 1、10% を切ると段 2 | [ADR-0087](../decisions/0087-admission-order-kind-slots-and-shortage-tiers.md) |
| 同時実行数（1 回だけの操作、クロール） | 20、10 | 同上 |
| 送信先の一覧、例外の許可 | 許可と拒否を 200 ずつ。許可は同時に 10、1 つ 10 分 | [egress-control.md](../architecture/egress-control.md) の 6 節 |
| 1 つのセッションの接続 | 256 | 同上 |
| ファイル | ダウンロード 1 GiB、アップロード 256 MiB。24 時間で消す | [files.md](../architecture/files.md) の 6 節 |
| 隔離の行き渡り、ホストの証明書 | 5 秒、24 時間 | [ADR-0017](../decisions/0017-host-identity-and-quarantine.md) |
| 報告が途切れたホスト | 30 秒で貸し出しから外す | [ADR-0027](../decisions/0027-fleet-api-direction-and-host-loss.md) |
| 緊急の入れ替えで、同時に足す台 | AZ ごとに 2 | [ADR-0094](../decisions/0094-host-replacement-with-surge-and-join-checks.md) |
| 操作の記録が書けないとき | 5 分か 4 MiB で、自動の `write` と `secret_read` を止める | [ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md) |
| ホストの入れ替え | 7 日 | [ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) |

## 3. リリースとロールバック

| 対象 | 出し方 | 戻し方 | セッションへの影響 |
| --- | --- | --- | --- |
| コントロールプレーン | 段階のデプロイ（5%、50%、100%） | 前のイメージ | なし |
| `cdp-gateway`・`live-view` | 1 台ずつ、接続を 10 分で空ける | 前のイメージ | 接続が切れる。再接続できる |
| `egress-proxy` | AZ ごと。前後の判定を比べる | 前のイメージ | 接続が切れる |
| ホストのイメージ・Chromium | カナリア 1 台で 2 時間、その後 AZ ごと | 前のイメージ。**欠陥のあるブラウザには戻さない** | drain。最長 6 時間 |
| CDP の表、送信先の禁止の範囲 | コードとして出す | 狭めるのは速く、広げるのは承認付き | なし |
| フラグ | `ops.*` は止めるだけ。開けるのは 2 人の承認で、自分の理由だけを外す。ほかの理由が残れば、閉じたままになる | — | — |

- 主な `ops.*`：`ops.session_create_enabled`、`ops.crawl_enabled`、`ops.quick_actions_enabled`、`ops.secret_injection_enabled`、`ops.recording_enabled`、`ops.file_delivery_enabled`（ファイルを渡すことだけを止める）、`ops.host_drain.<host>`。
- 主な `release.*`：`release.file-downloads`、`release.file-uploads`、`release.quick-action-cache`。60 日で消す。

### 3.1 凍結

- 金曜の 15 時以降と、祝日の前日は、ホストとブラウザを出さない。緊急修正は除く。
- SEV1・SEV2 の間は、修正のほかは出さない。
- 可用性の予算を使い切ったら、信頼性の修正だけを出す。

詳しくは [deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

### 作ったもの

| アラート | 重大度 | 手順 |
| --- | --- | --- |
| 個別の手順のない page | page | [incident-response.md](incident-response.md) |
| 前のセッションの目印、VM の外への system call の異常、ホストの改ざんの検知 | page | [vm-escape-suspicion.md](vm-escape-suspicion.md) |
| 監視が内部のアドレスに届いた | page | [vm-escape-suspicion.md](vm-escape-suspicion.md) |
| 悪用されている Chromium の欠陥の告知、古いブラウザの期限外 | page | [browser-emergency-patch.md](browser-emergency-patch.md) |
| 送信先ごとの合計の急増、サイトからの申し出 | ticket（急増は page） | [site-abuse-complaint.md](site-abuse-complaint.md) |
| カナリアの悪化、異常終了の率 | page | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 東京か AZ の停止、Aurora のレプリケーション遅延 | page | [disaster-recovery.md](disaster-recovery.md) |
| 東京と大阪の間の、主の確認が 5 分できない | page | [disaster-recovery.md](disaster-recovery.md) |

### 計画のもの

実装の前には、判断の順と、してはいけないことだけを決めておく。手順の本文は、対応する Epic の Story で書く。

| 手順 | 鳴るとき | 始めの切り分けと、してはいけないこと | Epic |
| --- | --- | --- | --- |
| `capacity-shortage.md` | 段 1・段 2 が 10 分続く | 補充が遅い、台数が足りない、1 つの世代の失敗、のどれか。VM を使い回さない | E2 |
| `hosts-not-reporting.md` | 60 秒以上報告のないホストがあり、DT-SES-002 の L3 か L5 に当たる | ホストの故障か、`fleet-api` の側か（[session-lifecycle.md](../architecture/session-lifecycle.md) の DT-SES-002）。コントロールプレーンの停止でセッションを閉じない | E2 |
| `host-fleet-replacement.md` | 追加できない、参加の検査に落ちる、7 日を過ぎたサーバー、`stuck` の VM が続く | DT-INF-001 を引く。検査を外して参加させない | E5 |
| `egress-proxy-stop.md` | 6 台とも失敗、禁止リストの古さが 10 分、記録の詰まり | 直接の経路を作らない | E4 |
| `cdp-command-review.md` | 新しい Chromium の命令の分類、1 つのクライアントが急に動かない | 拒否した命令の名前だけを見る。急ぎを理由に通さない | E3 |
| `quick-action-failures.md` | 1 回だけの操作の失敗、抽出のモデルの提供者の停止 | `error.type` の内訳。提供者をその場で替えない（L4） | E6 |
| `secret-leak.md` | 差し込みの拒否の急増、漏れの疑い、`secret-vault` の停止 | 値を直接渡す経路に切り替えない | E7 |
| `file-scan-backlog.md` | 検査の待ちが 30 分を超える、悪いファイルが見つかる | 検査を省略して渡さない | E7 |
| `control-lock-breach.md` | 人が持つ間に自動の命令が通った、`live-view` の停止 | SEV2。引き渡しを止める | E8 |
| `recording-failure.md` | 記録が書けない、消し残し、記録にシークレットが見つかった | 自動操作（`write` と `secret_read`）が止まる 5 分より前に気づく。保管が止まると、すべてのセッションがほぼ同時に止まる。記録なしで続ける設定を作らない | E9 |
| `approval-surge.md` | 承認依頼の急増、承認が通らない | どのホストか、同じページか。自動承認を追加しない | E10 |
| `signing-key-leak.md` | `bot-signer` の鍵、接続トークンの鍵、API キーの漏れ | 一覧から外し、新しい鍵を追加する。外した後も 1 時間は通りうる | E6 |
| `usage-reconciliation.md` | 締めが `held` になった | ホスト、種類、理由の順に絞る。許可の幅を広げて通さない。打ち消しは 2 人 | E12 |
| `watch-unknown.md` | 監視の「不明」が 3 回、ハートビートが 5 分ない | 監視側か、本番側か。「不明」を合格と読まない | E1 |
| `secret-in-telemetry.md` | 毎日の抜き取りで、シークレットの形式が見つかった | SEV1 の候補。先に読む権限を閉じ、コピーを数える | E1 |
| `legal-inquiry.md` | 捜査機関などからの照会 | 当番は、受けた時刻と相手だけを書く。中身は法務の L9 の後 | E13 |

## 5. 定期作業

| 頻度 | 作業 |
| --- | --- |
| 毎日 | 使用量の照合、記録の消去の確認（大阪の複製を含む）、ファイルの一覧と台帳の照合、本番の主体の一覧の確認 |
| 毎週 | ホストの入れ替えの進捗、許す側への差分の 1 週間分の合計の見直し、相手のサイトに止められた率 |
| 2 週間ごと | 新しい Chromium の命令の分類と、段階の入れ替え |
| 毎月 | 負荷試験、AZ の停止の訓練、上限の見直し |
| 四半期 | 緊急修正の訓練、段 2・段 3 の想定の訓練（メモリのコピーを含む）、申し出への対応の訓練 |
| 半年 | 台帳の復元訓練、`bot-signer` の鍵の交換の見直し（交換は 90 日ごと） |
| 毎年 | 外部のペンテスト |
