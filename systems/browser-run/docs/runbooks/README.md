# Runbooks: Browser Run

- Owner: Ops
- Status: draft
- Date: 2026-12-23

SLO、上限、リリース、アラートと手順の正本。品質の判定は [quality.md](../quality.md) の 4 節。

## 1. SLI と SLO

| SLI | SLO（月） | 測り方 |
| --- | --- | --- |
| セッションを作る API の成功（429 を除く） | 99.9% | 本番の要求と見張り |
| 作る要求から CDP が使えるまで | p95 1.0 秒、p99 3 秒 | 本番の計測 |
| 1 回だけの操作の成功（相手のサイトの誤りを除く） | 99.5% | 本番の要求 |
| `cdp-gateway` が足す往復の遅れ | p99 5 ms | 中継の中の計測 |
| 本システムの理由で失われたセッション | 0.1% 以下 | 終わりの理由（`host_lost`、`internal_error`） |
| ライブビューの画面の遅れ | p95 500 ms | 見張り |
| VM の破棄 | p99 10 秒 | `host-agent` |
| 古いブラウザのセッション | 期限の外 0 | バージョンごとの数 |
| 使用量の差 | 0.1% 以下 | 毎日の照らし合わせ |

次の 4 つは SLO ではなく、1 件でも SEV1 か SEV2 にする：前のセッションの目印、内部への到達、秘密の漏れ、人が持つ間の自動の操作。

**災害**：AZ の停止は、5 分で新しい貸し出しが平常に戻る。東京の停止は、台帳と設定が RPO 5 分、貸し出しの再開が 24 時間の目安（PM の P13）。走っているセッションは、どちらでも失われる。

## 2. 上限とパラメーター

| パラメーター | S1 の値 | 決めた場所 |
| --- | --- | --- |
| 1 台のセッション | 150 | [architecture/README.md](../architecture/README.md) の 2 節 |
| ホスト | 15 台（3 AZ × 5） | 同上 |
| 温める VM | 150。60 分で作り直す | [ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md) |
| 待つ時間 | 既定 60 秒、上限 20 分 | [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md) |
| 寿命 | 6 時間。10 分前と 1 分前に予告 | 同上 |
| メッセージ | 借り手から 8 MiB、ブラウザから 64 MiB | [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md) |
| 引き渡しの期限 | 既定 10 分、上限 60 分 | [ADR-0008](../decisions/0008-live-view-and-control-lock.md) |
| ライブビューのリンク | 5 分、1 回 | 同上 |
| 同時の数（テナントの既定） | 50 | [intent.md](../intent.md) の P16 |
| クロールの間隔 | オリジンごとに 1 秒、同時 1（全テナントの合計） | [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) |
| ホストの入れ替え | 7 日 | [ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) |

## 3. リリースとロールバック

| 対象 | 出し方 | 戻し方 | セッションへの影響 |
| --- | --- | --- | --- |
| 制御の面 | 段のデプロイ（5%、50%、100%） | 前のイメージ | なし |
| `cdp-gateway`・`live-view` | 1 台ずつ、接続を 10 分で空ける | 前のイメージ | 接続が切れる。つなぎ直せる |
| `egress-proxy` | AZ ごと。前後の判定を比べる | 前のイメージ | 接続が切れる |
| ホストのイメージ・Chromium | カナリア 1 台で 2 時間、その後 AZ ごと | 前のイメージ。**欠陥のあるブラウザには戻さない** | drain。最長 6 時間 |
| CDP の表、送り先の禁止の範囲 | コードとして出す | 狭めるのは速く、広げるのは承認つき | なし |
| フラグ | `ops.*` は止めるだけ。開けるのは 2 人の承認 | — | — |

- 主な `ops.*`：`ops.session_create_enabled`、`ops.crawl_enabled`、`ops.quick_actions_enabled`、`ops.secret_injection_enabled`、`ops.recording_enabled`、`ops.host_drain.<host>`。

### 3.1 凍結

- 金曜の 15 時以降と、祝日の前日は、ホストとブラウザを出さない。緊急の直しは除く。
- SEV1・SEV2 の間は、直しのほかは出さない。
- 可用性の予算を使い切ったら、信頼性の直しだけを出す。

詳しくは [deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

### 作ったもの

| アラート | 重さ | 手順 |
| --- | --- | --- |
| 個別の手順のない page | page | [incident-response.md](incident-response.md) |
| 前のセッションの目印、VM の外への system call の異常、ホストの改ざんの検知 | page | [vm-escape-suspicion.md](vm-escape-suspicion.md) |
| 見張りが内部のアドレスに届いた | page | [vm-escape-suspicion.md](vm-escape-suspicion.md) |
| 悪用されている Chromium の欠陥の告知、古いブラウザの期限の外 | page | [browser-emergency-patch.md](browser-emergency-patch.md) |
| 送り先ごとの合計の急増、サイトからの申し出 | ticket（急増は page） | [site-abuse-complaint.md](site-abuse-complaint.md) |
| カナリアの悪化、異常終了の率 | page | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 東京か AZ の停止、Aurora の写しの遅れ | page | [disaster-recovery.md](disaster-recovery.md) |

### 計画のもの

工程 2 の領域の文書とともに書く：プールの枯れ（503 の増加）、`egress-proxy` の停止、使用量の差、秘密の漏れの疑い、操作権の破り、記録の消し残し、署名の鍵の漏れ、捜査機関などからの照会（法務の L9 の後）。

## 5. 定期作業

| 頻度 | 作業 |
| --- | --- |
| 毎日 | 使用量の照らし合わせ、記録の消去の確かめ、本番の主体の一覧の確かめ |
| 毎週 | ホストの入れ替えの進み、許す側への差分の見直し、相手のサイトに止められた率 |
| 2 週間ごと | 新しい Chromium の命令の分類と、段の入れ替え |
| 毎月 | 負荷の試験、AZ の停止の訓練、上限の見直し |
| 四半期 | 緊急の直しの訓練、段 2・段 3 の想定の訓練、申し出への対応の訓練 |
| 半年 | 台帳の復元の訓練、`bot-signer` の鍵の交換の見直し（交換は 90 日ごと） |
| 毎年 | 外部のペンテスト |
