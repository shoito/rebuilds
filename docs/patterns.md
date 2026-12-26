# 題材をまたぐパターンの索引

同じ設計の問題がいくつもの題材に形を変えて出てくる。この文書は、テーマごとに「どの題材のどの文書から読むとよいか」をまとめた索引である。設計そのものは各題材の文書と ADR にあり、ここでは説明し直さない。

- 「最初に読む」は、そのテーマが題材の主な論点になっていて、いちばん詳しく書いてある題材。
- 「資料」は前提知識の資料（GitHub Pages）の節、「ADR」は設計の決定。
- どの題材にも共通する土台（RLS、UUIDv7、outbox、冪等、フラグ）は、先に [共通の前提知識](https://shoito.github.io/rebuilds/docs/primer/index.html) を読む。
- 設計がどんな順番で壊れるかは、[壊れる順番の型](breaking.md) にまとめた。

## 読む順番

目的に合わせて、題材を次の順に読むと、前の題材の知識が次の題材の前提になる。

| 目的 | 読む順番 | 身につくこと |
| --- | --- | --- |
| はじめの一歩 | [Slack](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html) → [Stripe](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html) → [GitHub](https://shoito.github.io/rebuilds/systems/github/docs/primer/index.html) | outbox と配信、冪等と台帳、権限とイベントの配信。どの題材にも出る土台 |
| お金 | [Stripe](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html) → [メルカリ](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html) → [Airbnb](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html) → [Shopify](https://shoito.github.io/rebuilds/systems/shopify/docs/primer/index.html) → [Coinbase](https://shoito.github.io/rebuilds/systems/coinbase/docs/primer/index.html) | 複式簿記の台帳、預かりと決着、結果の分からない決済、売り越しの防止、顧客の資産の分別管理と鍵 |
| 共同編集と同期 | [Figma](https://shoito.github.io/rebuilds/systems/figma/docs/primer/index.html) → [Notion](https://shoito.github.io/rebuilds/systems/notion/docs/primer/index.html) → [Linear](https://shoito.github.io/rebuilds/systems/linear/docs/primer/index.html) → [Dropbox](https://shoito.github.io/rebuilds/systems/dropbox/docs/primer/index.html) → [Kindle](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html) → [Google カレンダー](https://shoito.github.io/rebuilds/systems/google-calendar/docs/primer/index.html) | 権威サーバー、CRDT、ローカルファースト、ファイルの衝突、差分同期トークン、中身が変わっても文字で指す位置 |
| 大量のイベント | [X](https://shoito.github.io/rebuilds/systems/x/docs/primer/index.html) → [Datadog](https://shoito.github.io/rebuilds/systems/datadog/docs/primer/index.html) → [YouTube](https://shoito.github.io/rebuilds/systems/youtube/docs/primer/index.html) | ファンアウト、数の集計、時系列の保存、取り込みの割り当て、配信 |
| 業務のプラットフォーム | [Salesforce](https://shoito.github.io/rebuilds/systems/salesforce/docs/primer/index.html) → [ServiceNow](https://shoito.github.io/rebuilds/systems/servicenow/docs/primer/index.html) → [Workday](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html) | メタデータ駆動、ワークフローと SLA、有効日付、給与計算 |
| リアルタイムと位置 | [Slack](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html) → [Zoom](https://shoito.github.io/rebuilds/systems/zoom/docs/primer/index.html) → [Uber](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html) | 常時接続、メディアの中継、位置の索引とマッチング |
| 信頼と安全 | [Auth0](https://shoito.github.io/rebuilds/systems/auth0/docs/primer/index.html) → [Bitwarden](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html) → [Netskope](https://shoito.github.io/rebuilds/systems/netskope/docs/primer/index.html) → [CrowdStrike](https://shoito.github.io/rebuilds/systems/crowdstrike/docs/primer/index.html) → [Browser Run](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html) → [App Store](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html) → [Gmail](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html) → [X](https://shoito.github.io/rebuilds/systems/x/docs/primer/index.html) → [メルカリ](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html) | 認証と攻撃の防御、社員の通信の検査と、障害時に通すか止めるかの判断、業務を止めないように更新する端末の保護、送信者認証と迷惑メール対策、モデレーション、不正対策、公開後のアプリを端末で段階的に止めて戻す仕組み、乗っ取られる前提のブラウザの隔離と、だまされた AI の権限を外から絞るゲート、サーバーが開けられない保管庫と、それでも守れないもの |
| 落ちても壊れない | [Dropbox](https://shoito.github.io/rebuilds/systems/dropbox/docs/primer/index.html) → [VS Code](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html) → [Datadog](https://shoito.github.io/rebuilds/systems/datadog/docs/primer/index.html) → [UNIX 系 OS](https://shoito.github.io/rebuilds/systems/unix-like/docs/primer/index.html) | 壊れずに届くファイルの同期、保存していない編集の復元と安全な保存、追記だけの記録と再生、電源断に耐えるジャーナルとフラッシュの順序 |

## ロールから探す

AI エージェントの観点（任せないこと、誤りを止める仕組み、確認ループと eval）は [agents.md](agents.md) にまとめている。

PM・Dev・QA・Ops のそれぞれが、特に手本にできる題材。各題材の資料の最初の節「この題材から学べること」に、ロールごとの学びと、読む設計文書（PM は intent と roadmap、Dev は architecture と ADR、QA は quality、Ops は runbooks）をまとめている。

| ロール | 題材 | 学べること |
| --- | --- | --- |
| PM | [Slack](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html#learn) | spec・plan・quality が揃った変更の実例。価値を 3 つに絞り、未読数を近似と割り切る |
| PM | [メルカリ](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html#learn) | 法令の結論を待つ値を設定に切り出し、結論まで本番で有効にしない |
| PM | [Uber](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html#learn) | 制度の線引き（運送の主体）から範囲を決め、法令の論点が片付くまで、フラグと記録で本番に出せないようにする |
| PM | [Workday](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html#learn) | 誤り 0 件のゴールデンデータと 3 か月の並行稼働を切り替えの判定にする |
| Dev | [Airbnb](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html#learn) | 日付の範囲の排他制約で、同じ夜を二度売らないことを DB が拒む |
| Dev | [Shopify](https://shoito.github.io/rebuilds/systems/shopify/docs/primer/index.html#learn) | ホットな在庫の行を分け、注文をちょうど 1 回にし、他人のコードをサンドボックスで動かす |
| Dev | [GitHub](https://shoito.github.io/rebuilds/systems/github/docs/primer/index.html#learn) | 3 つの複製の合意で、成功を返した push を失わない |
| Dev | [Notion](https://shoito.github.io/rebuilds/systems/notion/docs/primer/index.html#learn) | テキストは CRDT、構造はサーバーの順序と使い分け、最初から論理シャードを持つ |
| QA | [Linear](https://shoito.github.io/rebuilds/systems/linear/docs/primer/index.html#learn) | 本物の同期のコードを決定的なシミュレーターで毎晩 20 万の列に通す |
| QA | [Stripe](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html#learn) | お金の不変条件を性質にし、コネクタの障害注入と照合で確かめ続ける |
| QA | [Workday](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html#learn) | 給与の期待値を、実装と独立したゴールデンデータセットで持つ |
| QA | [Auth0](https://shoito.github.io/rebuilds/systems/auth0/docs/primer/index.html#learn) | RFC から異常系のテストを作り、通してはいけないリクエストを先に決める |
| Ops | [Datadog](https://shoito.github.io/rebuilds/systems/datadog/docs/primer/index.html#learn) | 監視のサービス自身を、別のアカウントの自己監視とデッドマンスイッチで監視する |
| Ops | [Zoom](https://shoito.github.io/rebuilds/systems/zoom/docs/primer/index.html#learn) | 音声と映像の体感品質を、回線が劣化した状態での数値で SLO にする |
| Ops | [Gmail](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html#learn) | 送信の評判、IP のブロックリスト、迷惑メールの急増を運用の手順で扱う |
| Ops | [Google カレンダー](https://shoito.github.io/rebuilds/systems/google-calendar/docs/primer/index.html#learn) | tz データベースの改正のように、期限付きで外から来る変更に運用で対応する |

## テーマ別

### 台帳（複式簿記）

お金や在庫を「残高の列の書き換え」ではなく「追記だけの仕訳の和」で持つ。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Stripe**（最初に読む） | 勘定科目、ホットな口座の分割 | [資料](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html#ledger)・[ADR-0003](../systems/stripe/docs/decisions/0003-double-entry-ledger.md)・[ADR-0016](../systems/stripe/docs/decisions/0016-hot-accounts-and-ledger-sharding.md) |
| メルカリ | 預かりと売上金、ポイントのロット | [資料](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html#escrow)・[ADR-0003](../systems/mercari/docs/decisions/0003-escrow-and-double-entry-ledger.md)・[ADR-0039](../systems/mercari/docs/decisions/0039-points-as-separate-lot-accounts.md) |
| Airbnb | 予約ごとの預かりの決着、為替 | [資料](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html#money)・[ADR-0005](../systems/airbnb/docs/decisions/0005-payments-hold-capture-and-ledger.md)・[ADR-0046](../systems/airbnb/docs/decisions/0046-chart-of-accounts-and-journal-types.md) |
| Shopify | 在庫の移動の台帳 | [ADR-0023](../systems/shopify/docs/decisions/0023-inventory-movements-ledger-and-reconciliation.md) |
| Uber・YouTube | 精算と照合、収益の分配と丸め | [Uber ADR-0025](../systems/uber/docs/decisions/0025-ledger-settlement-and-reconciliation.md)・[YouTube ADR-0057](../systems/youtube/docs/decisions/0057-revenue-ledger-share-calculation-and-rounding.md) |
| Workday | 有給の付与の台帳、給与の仕訳の書き出し | [ADR-0024](../systems/workday/docs/decisions/0024-annual-leave-grant-ledger.md)・[ADR-0037](../systems/workday/docs/decisions/0037-payroll-journal-export.md) |
| Coinbase | 注文の拘束、確定前の入金を出金させない制限、同じブロック高での台帳とチェーンの照合 | [資料](https://shoito.github.io/rebuilds/systems/coinbase/docs/primer/index.html#holds)・[ADR-0005](../systems/coinbase/docs/decisions/0005-ledger-balances-and-trade-settlement.md)・[ADR-0029](../systems/coinbase/docs/decisions/0029-hold-kinds-and-withdrawal-restrictions.md)・[ADR-0031](../systems/coinbase/docs/decisions/0031-point-in-time-reconciliation-with-in-flight.md) |
| App Store | 売上を開発者の取り分・手数料・税に分け、料率を注文に記録し、締めた後の返金は次の支払額から差し引く | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#ledger)・[ADR-0009](../systems/app-store/docs/decisions/0009-money-ledger-tax-and-payouts.md)・[ADR-0071](../systems/app-store/docs/decisions/0071-monthly-close-and-payout-run.md) |

### ステートマシン

状態と遷移を決定表で決め、遷移関数を 1 か所に置き、期限で自動に進める。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Stripe**（最初に読む） | 結果が分からない状態、3DS の待ち | [資料](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html#payment-intent)・[ADR-0010](../systems/stripe/docs/decisions/0010-payment-intent-state-machine.md) |
| メルカリ | 取引の期限、自動完了 | [資料](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html#states)・[ADR-0002](../systems/mercari/docs/decisions/0002-transaction-state-machine-and-single-purchase.md) |
| Airbnb | 予約、仮押さえ、リクエストの期限 | [ADR-0004](../systems/airbnb/docs/decisions/0004-booking-state-machine-and-holds.md) |
| Shopify | 1 回のチェックアウトから注文を 1 件だけ作ること | [ADR-0005](../systems/shopify/docs/decisions/0005-checkout-state-machine-and-exactly-once-orders.md) |
| ServiceNow | インシデント・変更・問題のライフサイクル | [資料](https://shoito.github.io/rebuilds/systems/servicenow/docs/primer/index.html#change)・[ADR-0022](../systems/servicenow/docs/decisions/0022-process-state-machines.md) |
| Uber | 乗車の状態 | [資料](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html#states) |
| Datadog・YouTube・X | モニターの状態、異議の期限、フォローの状態 | [Datadog ADR-0041](../systems/datadog/docs/decisions/0041-monitor-state-machine.md)・[YouTube ADR-0048](../systems/youtube/docs/decisions/0048-claim-dispute-appeal-state-machine-and-deadlines.md)・[X ADR-0011](../systems/x/docs/decisions/0011-graph-edge-state-machine-and-locking.md) |
| Coinbase | 出金と入金の状態（承認・署名・確定・巻き戻り） | [資料](https://shoito.github.io/rebuilds/systems/coinbase/docs/primer/index.html#withdrawals)・[ADR-0042](../systems/coinbase/docs/decisions/0042-withdrawal-transition-table.md)・[ADR-0039](../systems/coinbase/docs/decisions/0039-deposit-state-machine-and-withdrawal-lock.md) |
| Netskope | 部品が止まったときに通すか止めるか（止まった部品 × 通信の種類 × テナントの型の決定表） | [資料](https://shoito.github.io/rebuilds/systems/netskope/docs/primer/index.html#fail-table)・[ADR-0004](../systems/netskope/docs/decisions/0004-fail-open-and-fail-closed.md)・[ADR-0063](../systems/netskope/docs/decisions/0063-failure-table-rows-and-override-precedence.md) |
| VS Code | 拡張の公開の状態（公開・保留・却下・取り下げ・停止）と、証拠だけで進む遷移 | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#supply-chain)・[ADR-0007](../systems/vscode/docs/decisions/0007-extension-registry-supply-chain.md) |
| App Store | 審査の決定を、ビルドのハッシュと掲載情報の組に結ぶ | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#exact-build)・[ADR-0004](../systems/app-store/docs/decisions/0004-review-pipeline-and-human-decisions.md)・[ADR-0005](../systems/app-store/docs/decisions/0005-app-build-version-metadata-model.md) |
| Browser Run | ブラウザの操作権は 1 人だけが持ち、番号の古い命令は拒否する。期限が切れたら、誰も操作権を持たない | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#handoff)・[ADR-0008](../systems/browser-run/docs/decisions/0008-live-view-and-control-lock.md) |
| Bitwarden | 待機期間と取り消しの機会を設けた、保管庫の回復 | [資料](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html#recovery)・[ADR-0035](../systems/bitwarden/docs/decisions/0035-recovery-waits-and-sealed-vault.md) |
| CrowdStrike | 新しいバージョンを試す前に記録を残し、失敗したら端末が自動で前のバージョンに戻る復旧 | [資料](https://shoito.github.io/rebuilds/systems/crowdstrike/docs/primer/index.html#recover)・[ADR-0005](../systems/crowdstrike/docs/decisions/0005-last-known-good-self-recovery.md)・[ADR-0022](../systems/crowdstrike/docs/decisions/0022-recovery-state-record.md) |

### 一回性とホットな行（売り越し・二重予約の防止）

同じものを二度売らないことを DB の制約で保証し、集中する行の待ちを減らす。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Shopify**（最初に読む） | フラッシュセールの在庫、行の分割 | [資料](https://shoito.github.io/rebuilds/systems/shopify/docs/primer/index.html#hot-rows)・[ADR-0004](../systems/shopify/docs/decisions/0004-inventory-reservation-model.md)・[ADR-0020](../systems/shopify/docs/decisions/0020-inventory-slot-counters-and-reservation-sweep.md) |
| メルカリ | 一品の購入、集中する出品 | [資料](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html#single-purchase)・[ADR-0026](../systems/mercari/docs/decisions/0026-hot-listing-purchase-admission.md) |
| Airbnb | 日付の範囲の排他制約 | [資料](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html#exclusion)・[ADR-0002](../systems/airbnb/docs/decisions/0002-availability-representation-and-double-booking.md)・[ADR-0036](../systems/airbnb/docs/decisions/0036-hot-date-admission-and-hold-limits.md) |
| Stripe | ホットな口座 | [ADR-0016](../systems/stripe/docs/decisions/0016-hot-accounts-and-ledger-sharding.md) |
| App Store | 定期購入の同じ期間の請求は 1 回。結果が不明なら、もう一度請求せず照会で決める | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#subscriptions)・[ADR-0051](../systems/app-store/docs/decisions/0051-orders-attempts-and-unknown-results.md)・[ADR-0008](../systems/app-store/docs/decisions/0008-subscription-lifecycle.md) |
| Browser Run | 1 回だけ使える承認と、10 分間・1 ホストに限った許可 | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#injection)・[ADR-0043](../systems/browser-run/docs/decisions/0043-forced-approval-flow-and-grants.md) |

### ファンアウト

1 つのイベントを多くの受け手に配る。書き込み時に配るか、読み取り時に集めるか。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **X**（最初に読む） | 書き込み時と読み取り時の使い分け、フォロワーの多い有名人の扱い | [資料](https://shoito.github.io/rebuilds/systems/x/docs/primer/index.html#fanout)・[ADR-0003](../systems/x/docs/decisions/0003-timeline-fanout-hybrid.md)・[ADR-0015](../systems/x/docs/decisions/0015-fanout-pipeline-and-burst-control.md) |
| Slack | チャンネルへの常時接続での配信 | [資料](https://shoito.github.io/rebuilds/systems/slack/docs/primer/index.html#realtime)・[ADR-0003](../systems/slack/docs/decisions/0003-redis-pubsub-for-fanout.md) |
| YouTube | ライブのチャット、登録の通知の間隔 | [ADR-0032](../systems/youtube/docs/decisions/0032-chat-sequencer-and-batched-fanout.md)・[ADR-0054](../systems/youtube/docs/decisions/0054-notification-fanout-pacing-and-coalescing.md) |
| GitHub・Figma・メルカリ | 通知、在席、保存した検索の通知 | [GitHub ADR-0016](../systems/github/docs/decisions/0016-notification-fanout.md)・[Figma ADR-0011](../systems/figma/docs/decisions/0011-presence-and-fan-out.md)・[メルカリ ADR-0064](../systems/mercari/docs/decisions/0064-fanout-batching-quiet-hours-and-caps.md) |

### 共同編集と同期

複数の端末が同じデータを変え、食い違いを解く。

| 題材 | 方式 | 入口 |
| --- | --- | --- |
| **Figma**（最初に読む） | 中央の権威サーバー、プロパティごとの後勝ち | [資料](https://shoito.github.io/rebuilds/systems/figma/docs/primer/index.html#collab)・[ADR-0002](../systems/figma/docs/decisions/0002-central-authoritative-multiplayer.md) |
| Notion | テキストの CRDT とサーバーが決める構造 | [資料](https://shoito.github.io/rebuilds/systems/notion/docs/primer/index.html#text-crdt)・[ADR-0010](../systems/notion/docs/decisions/0010-text-crdt-with-server-ordered-structure.md) |
| Linear | ローカルファースト、同期 ID と差分 | [資料](https://shoito.github.io/rebuilds/systems/linear/docs/primer/index.html#localfirst)・[ADR-0002](../systems/linear/docs/decisions/0002-sync-model.md)・[ADR-0007](../systems/linear/docs/decisions/0007-sync-actions-and-range-proof-deltas.md) |
| Dropbox | 3 つの木とファイルの衝突 | [資料](https://shoito.github.io/rebuilds/systems/dropbox/docs/primer/index.html#sync)・[ADR-0006](../systems/dropbox/docs/decisions/0006-sync-conflict-model.md) |
| Google カレンダー・Gmail | 変更の記録と同期トークン、JMAP と IMAP | [Google カレンダー ADR-0005](../systems/google-calendar/docs/decisions/0005-change-log-and-sync-tokens.md)・[Gmail ADR-0006](../systems/gmail/docs/decisions/0006-sync-protocol-jmap-imap-and-modseq.md) |
| VS Code | 書き手は 1 つ、ほかはバージョン付きの提案。遅れて届いた応答を、種類ごとに使う・ずらす・捨てる | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#stale)・[ADR-0002](../systems/vscode/docs/decisions/0002-text-buffer-and-versioning.md)・[ADR-0009](../systems/vscode/docs/decisions/0009-lsp-versioned-requests-and-stale-results.md) |
| Bitwarden | 中身を読めないサーバーの上で、端末が値ごとに競合を合わせ、マニフェストで巻き戻しに気づく | [資料](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html#conflicts)・[ADR-0007](../systems/bitwarden/docs/decisions/0007-encrypted-sync-and-conflicts.md)・[ADR-0027](../systems/bitwarden/docs/decisions/0027-history-trash-and-long-offline.md) |
| Kindle | 「最後に読んだ所」と「いちばん先」を分け、読んだ時刻で決める。メモの衝突は両方残す | [資料](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html#two-devices)・[ADR-0004](../systems/kindle/docs/decisions/0004-reading-state-sync.md)・[ADR-0041](../systems/kindle/docs/decisions/0041-annotation-merge-by-base-revision.md) |

### 時間

有効日付、繰り返し、タイムゾーン、夏時間、tz データベースの更新。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Workday**（有効日付） | 過去と未来の訂正、取消 | [資料](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html#effective)・[ADR-0002](../systems/workday/docs/decisions/0002-effective-dated-data-model.md) |
| **Google カレンダー**（繰り返しとタイムゾーン） | 繰り返しの展開、例外、夏時間 | [資料](https://shoito.github.io/rebuilds/systems/google-calendar/docs/primer/index.html#recurrence)・[ADR-0003](../systems/google-calendar/docs/decisions/0003-recurrence-storage-and-expansion.md)・[ADR-0008](../systems/google-calendar/docs/decisions/0008-recurrence-expansion-semantics.md) |
| Airbnb | 物件の現地の日付、tz の更新 | [ADR-0019](../systems/airbnb/docs/decisions/0019-tzdb-update-and-time-zone-recompute.md) |
| ServiceNow | 業務時間での SLA の計時 | [資料](https://shoito.github.io/rebuilds/systems/servicenow/docs/primer/index.html#sla) |
| App Store | 定期購入の更新日を、起点から契約の地域の暦で数える（月末の扱い） | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#subscriptions)・[ADR-0057](../systems/app-store/docs/decisions/0057-billing-anchor-and-contract-time-zone.md) |
| Browser Run | 使った時間を、借りた側でなく、ホストの単調時計で測る | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#metering)・[ADR-0012](../systems/browser-run/docs/decisions/0012-metering-quotas-and-fairness.md) |

### シャーディングとセル

テナントや文書を DB・スタックに割り当て、動かす。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Notion**（最初に読む） | ワークスペースのシャード、止めない再シャーディング | [資料](https://shoito.github.io/rebuilds/systems/notion/docs/primer/index.html#sharding)・[ADR-0003](../systems/notion/docs/decisions/0003-workspace-sharding.md)・[ADR-0028](../systems/notion/docs/decisions/0028-zero-downtime-resharding.md) |
| Shopify | ポッドとショップの移動 | [資料](https://shoito.github.io/rebuilds/systems/shopify/docs/primer/index.html#pods)・[ADR-0002](../systems/shopify/docs/decisions/0002-pods-and-shop-placement.md) |
| Slack・Stripe・ServiceNow・Datadog | セルの構成、テナントの移動 | [Slack ADR-0023](../systems/slack/docs/decisions/0023-cell-based-architecture.md)・[Stripe ADR-0031](../systems/stripe/docs/decisions/0031-active-active-cells.md)・[ServiceNow ADR-0056](../systems/servicenow/docs/decisions/0056-dedicated-cells-and-tenant-moves.md)・[Datadog ADR-0003](../systems/datadog/docs/decisions/0003-tenancy-cells-and-isolation.md) |
| Uber | 都市のセル、地理の索引の分割 | [ADR-0039](../systems/uber/docs/decisions/0039-city-cells-and-osaka-warm-standby.md)・[ADR-0011](../systems/uber/docs/decisions/0011-geo-index-sharding-lease-and-rebuild.md) |

### レート制限と公平性

1 つのテナント・利用者が、他の人の分を使い切らないようにする。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Salesforce**（最初に読む） | ガバナ制限：1 つのトランザクションの上限 | [資料](https://shoito.github.io/rebuilds/systems/salesforce/docs/primer/index.html#limits)・[ADR-0005](../systems/salesforce/docs/decisions/0005-tenancy-and-governor-limits.md) |
| Slack・Stripe・X | API の上限、トークンバケット | [Slack ADR-0029](../systems/slack/docs/decisions/0029-rate-limiting.md)・[Stripe ADR-0009](../systems/stripe/docs/decisions/0009-rate-limiting.md)・[X ADR-0047](../systems/x/docs/decisions/0047-rate-limit-token-buckets.md) |
| Auth0 | 攻撃を防ぐための、試行回数の数え方 | [資料](https://shoito.github.io/rebuilds/systems/auth0/docs/primer/index.html#attack)・[ADR-0024](../systems/auth0/docs/decisions/0024-attack-protection-counters-and-enforcement.md) |
| Datadog | 取り込みの割り当て、ノイジーネイバー | [ADR-0012](../systems/datadog/docs/decisions/0012-intake-quota-coordination.md) |
| Netskope | 共有プロキシでの、テナントごとの保証分と、空きを借りられる上限 | [資料](https://shoito.github.io/rebuilds/systems/netskope/docs/primer/index.html#tenants)・[ADR-0061](../systems/netskope/docs/decisions/0061-weighted-fair-limits-per-tenant.md) |
| VS Code | 1 つの拡張が時間を使いすぎたときの、譲らせ方と打ち切り | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#wasm)・[ADR-0006](../systems/vscode/docs/decisions/0006-extension-isolation-permissions-and-api.md)・[ADR-0040](../systems/vscode/docs/decisions/0040-extension-call-model-and-backpressure.md) |
| Browser Run | クロールの速さを、相手のホストごとに、全テナントの合計で数える | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#crawler)・[ADR-0011](../systems/browser-run/docs/decisions/0011-crawler-identity-and-politeness.md) |
| CrowdStrike | 自動隔離の台数の上限を管理画面ではなく、命令に署名する側で数える | [資料](https://shoito.github.io/rebuilds/systems/crowdstrike/docs/primer/index.html#isolate)・[ADR-0008](../systems/crowdstrike/docs/decisions/0008-response-automation-and-blast-limits.md)・[ADR-0046](../systems/crowdstrike/docs/decisions/0046-blast-limit-ledger-in-command-signer.md) |

### 数を数える

視聴回数・いいね・参照数を、まず概算ですばやく出し、後で正確な数に確定させる。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **YouTube**（最初に読む） | 視聴回数の 2 段の確定 | [資料](https://shoito.github.io/rebuilds/systems/youtube/docs/primer/index.html#views)・[ADR-0007](../systems/youtube/docs/decisions/0007-two-phase-view-counting.md) |
| X | 数の集計と照合、表示回数の近似 | [資料](https://shoito.github.io/rebuilds/systems/x/docs/primer/index.html#counters)・[ADR-0023](../systems/x/docs/decisions/0023-counter-aggregation-and-reconciliation.md) |
| Dropbox | ブロックの参照数と GC | [資料](https://shoito.github.io/rebuilds/systems/dropbox/docs/primer/index.html#gc)・[ADR-0019](../systems/dropbox/docs/decisions/0019-block-refcount-and-gc-protocol.md) |
| Datadog | 課金のためのホストの数え方 | [ADR-0054](../systems/datadog/docs/decisions/0054-metering-units-and-host-counting.md) |
| VS Code | 少ない台数での段階的な配布の判定と、「判定できない」という結果 | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#small-sample)・[ADR-0070](../systems/vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md) |
| App Store | 7 日間の段階的なリリースと、クラッシュ率の信頼下限で判定する自動の一時停止 | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#delivery)・[ADR-0039](../systems/app-store/docs/decisions/0039-phased-release-states-and-auto-pause.md) |
| Kindle | 文字の量で区切った標準ページを、1 会員・1 作品で生涯 1 回だけ数える | [資料](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html#payout)・[ADR-0008](../systems/kindle/docs/decisions/0008-subscription-reading-and-payout.md)・[ADR-0058](../systems/kindle/docs/decisions/0058-lifetime-count-at-close.md) |

### 検索と権限

索引は元のデータより遅れるコピーなので、食い違うことがある。見えてはいけないものを結果に出さない。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **GitHub**（最初に読む） | コード検索と権限の絞り込み | [ADR-0014](../systems/github/docs/decisions/0014-code-search-engine.md)・[ADR-0015](../systems/github/docs/decisions/0015-search-permission-filtering.md) |
| Dropbox・Notion・Salesforce | 共有の権限での絞り込み | [Dropbox ADR-0034](../systems/dropbox/docs/decisions/0034-search-index-and-permission-filter.md)・[Notion ADR-0023](../systems/notion/docs/decisions/0023-search-engine-and-permission-filtering.md)・[Salesforce ADR-0032](../systems/salesforce/docs/decisions/0032-search-permission-post-filter.md) |
| Notion・GitHub・Dropbox | 索引を DB と一致させ続ける。文書の一部だけを更新しない、遅れたレプリカの値で書かない、削除のトゥームストーンを残す | [Notion ADR-0023](../systems/notion/docs/decisions/0023-search-engine-and-permission-filtering.md)・[GitHub ADR-0015](../systems/github/docs/decisions/0015-search-permission-filtering.md)・[Dropbox ADR-0034](../systems/dropbox/docs/decisions/0034-search-index-and-permission-filter.md) |
| メルカリ・X | 日本語の解析 | [メルカリ ADR-0018](../systems/mercari/docs/decisions/0018-search-index-layout-and-japanese-analysis.md)・[X ADR-0025](../systems/x/docs/decisions/0025-search-engine-and-japanese-analysis.md) |
| Airbnb | 日付の範囲の空室で絞る 2 段の検索 | [資料](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html#search)・[ADR-0003](../systems/airbnb/docs/decisions/0003-search-for-date-range-availability.md) |
| Bitwarden | 権限の境目をサーバーの判定でなく、コレクションの鍵で作る | [資料](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html#sharing)・[ADR-0005](../systems/bitwarden/docs/decisions/0005-organization-sharing-and-key-verification.md)・[ADR-0030](../systems/bitwarden/docs/decisions/0030-collection-access-list-and-groups.md) |

### 鍵、保管庫、監査ログ

秘密のデータはエンベロープ暗号化で保護し、運用者が読むときは理由と記録を残す。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Workday**（最初に読む） | マイナンバーの保管庫、利用目的を限定する API、ハッシュチェーンの監査ログ | [資料](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html#mynumber)・[ADR-0046](../systems/workday/docs/decisions/0046-purpose-bound-vault-api-and-access-log.md)・[ADR-0048](../systems/workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) |
| Stripe | カード情報の保管庫と鍵の階層 | [資料](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html#pci)・[ADR-0019](../systems/stripe/docs/decisions/0019-vault-encryption-and-key-hierarchy.md) |
| Auth0 | 署名鍵の階層と入れ替え | [資料](https://shoito.github.io/rebuilds/systems/auth0/docs/primer/index.html#keys)・[ADR-0045](../systems/auth0/docs/decisions/0045-kms-key-hierarchy.md)・[ADR-0046](../systems/auth0/docs/decisions/0046-signing-key-lifecycle.md) |
| メルカリ・Airbnb | 住所の保管庫、運用者の開示と監査 | [メルカリ ADR-0070](../systems/mercari/docs/decisions/0070-operator-access-vault-reveal-and-audit.md)・[Airbnb ADR-0074](../systems/airbnb/docs/decisions/0074-operator-access-reveal-and-audit-chain.md) |
| Zoom | エンドツーエンドの暗号化 | [資料](https://shoito.github.io/rebuilds/systems/zoom/docs/primer/index.html#e2ee)・[ADR-0004](../systems/zoom/docs/decisions/0004-encryption-and-e2ee.md) |
| Coinbase | コールドの鍵の分け方、署名の方針の決定表、承認者の鍵 | [資料](https://shoito.github.io/rebuilds/systems/coinbase/docs/primer/index.html#signing)・[ADR-0034](../systems/coinbase/docs/decisions/0034-cold-key-quorum-and-locations.md)・[ADR-0035](../systems/coinbase/docs/decisions/0035-signing-policy-bundle-and-decision-table.md)・[ADR-0036](../systems/coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md) |
| Netskope | テナントごとの発行 CA の鍵を HSM に置き、リーフ証明書を前もって作る | [資料](https://shoito.github.io/rebuilds/systems/netskope/docs/primer/index.html#tls)・[ADR-0005](../systems/netskope/docs/decisions/0005-tls-interception-and-tenant-ca.md)・[ADR-0028](../systems/netskope/docs/decisions/0028-hsm-layout-and-tenant-ca-lifecycle.md) |
| VS Code | 拡張のマニフェストの署名を、役割ごとの鍵に分ける（TUF） | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#supply-chain)・[ADR-0065](../systems/vscode/docs/decisions/0065-tuf-roles-and-evidence-based-online-signing.md) |
| App Store | 開発者とストアの 2 段の署名、用途ごとの鍵、証拠を自分で読んでから署名する部品 | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#signing)・[ADR-0003](../systems/app-store/docs/decisions/0003-trust-chain-and-key-custody.md)・[ADR-0033](../systems/app-store/docs/decisions/0033-signing-evidence-and-daily-ledger.md) |
| Browser Run | AI には秘密の名前だけを渡し、保管庫が条件を確かめ直してから差し込む | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#secrets)・[ADR-0007](../systems/browser-run/docs/decisions/0007-secrets-out-of-context-logs-and-recordings.md)・[ADR-0060](../systems/browser-run/docs/decisions/0060-secret-vault-double-check-and-value-path.md) |
| Browser Run | 信頼できる欄とできない欄を分けた操作の記録 | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#records)・[ADR-0009](../systems/browser-run/docs/decisions/0009-recording-format-masking-retention.md)・[ADR-0069](../systems/browser-run/docs/decisions/0069-operation-record-writing-and-gaps.md) |
| Bitwarden | 端末で作った鍵を、ロックを開く手段ごとに暗号化し、サーバーには暗号化した鍵だけを預ける | [資料](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html#wrap-once)・[ADR-0002](../systems/bitwarden/docs/decisions/0002-key-hierarchy-and-server-knowledge.md) |
| Bitwarden | パスワードの推測に必要な秘密を別のアカウントに離す | [資料](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html#theft-one)・[ADR-0003](../systems/bitwarden/docs/decisions/0003-login-with-opaque-and-kdf.md)・[ADR-0075](../systems/bitwarden/docs/decisions/0075-operator-access-and-split-of-secrets.md) |
| Kindle | 本の鍵を端末の鍵でラップし、買った本の許可に期限を付けない | [資料](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html#licence)・[ADR-0006](../systems/kindle/docs/decisions/0006-licence-and-rights-protection.md) |
| CrowdStrike | 承認に結び付けた端末への命令を、別のアカウントが確かめ直してから署名する | [資料](https://shoito.github.io/rebuilds/systems/crowdstrike/docs/primer/index.html#commands)・[ADR-0009](../systems/crowdstrike/docs/decisions/0009-typed-signed-remote-commands.md)・[ADR-0051](../systems/crowdstrike/docs/decisions/0051-approval-request-shows-what-is-signed.md) |
| Dropbox | ハッシュしか保存しない招待のトークンを、メールを送る処理が作れるようにする（招待の ID と鍵から作る） | [stores.md の 5.2 節](../systems/dropbox/docs/architecture/data-model/stores.md)・[security.md の 5.3 節](../systems/dropbox/docs/architecture/security.md) |

### Webhook の署名と配信

外へ送るイベントを署名し、再送し、相手の遅さや悪意から本体を守る。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Stripe**（最初に読む） | 署名、隔離した配信 | [資料](https://shoito.github.io/rebuilds/systems/stripe/docs/primer/index.html#webhooks)・[ADR-0025](../systems/stripe/docs/decisions/0025-webhook-signing-and-isolated-delivery.md) |
| GitHub・Zoom・Shopify | 署名、Standard Webhooks、中身の預かり | [GitHub ADR-0022](../systems/github/docs/decisions/0022-webhook-signing-and-delivery.md)・[Zoom ADR-0044](../systems/zoom/docs/decisions/0044-signed-webhooks-standard-webhooks.md)・[Shopify ADR-0061](../systems/shopify/docs/decisions/0061-webhook-delivery-and-signing.md) |
| Salesforce | 外への呼び出しと SSRF の防御 | [ADR-0035](../systems/salesforce/docs/decisions/0035-webhooks-outbound-calls-and-ssrf-guard.md) |
| Shopify | 受ける側：決済の通知の inbox と照会 | [ADR-0036](../systems/shopify/docs/decisions/0036-payment-webhook-inbox-and-inquiry-schedule.md) |

### 乱用・不正・モデレーション

ML の出力は判断材料にとどめ、決めるのは規則と人。措置には、根拠と異議申し立ての手段を残す。

| 題材 | 何が難しいか | 入口 |
| --- | --- | --- |
| **Gmail**（最初に読む） | 迷惑メールの選別と通信の秘密 | [資料](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html#filtering)・[ADR-0008](../systems/gmail/docs/decisions/0008-spam-pipeline-boundary-and-secrecy.md) |
| X・YouTube | 措置のモデル、スパムとボット、年齢と子ども | [X ADR-0038](../systems/x/docs/decisions/0038-moderation-action-model.md)・[X ADR-0040](../systems/x/docs/decisions/0040-spam-and-bot-defense.md)・[YouTube ADR-0052](../systems/youtube/docs/decisions/0052-moderation-actions-age-kids-and-promotion.md) |
| メルカリ・Airbnb | T&S の段階と ML の境界 | [メルカリ ADR-0009](../systems/mercari/docs/decisions/0009-trust-and-safety-pipeline-boundary.md)・[Airbnb ADR-0009](../systems/airbnb/docs/decisions/0009-trust-and-safety-and-ml-boundary.md) |
| Stripe | 不正の規則のエンジン | [ADR-0021](../systems/stripe/docs/decisions/0021-fraud-rules-engine.md) |
| Datadog・Zoom・Slack・Auth0 | 止める理由を 1 件ずつ持ち、状態を求める | [Datadog の解約](../systems/datadog/docs/architecture/security.md)（5.3 節）・[Zoom のアカウント](../systems/zoom/docs/architecture/accounts-and-admin.md)（3.4 節）・[Slack の表](../systems/slack/docs/architecture/data-model/identity.md)（`workspaces`・`operator_stops`）・[Auth0 のテナント](../systems/auth0/docs/architecture/tenants-and-applications.md)（3.4 節） |
| Coinbase・メルカリ・App Store・Gmail | 乗っ取られたアカウントを止め、本人に返す順番 | [Coinbase の口座](../systems/coinbase/docs/architecture/kyc-and-accounts.md)（5.4 節）・[メルカリの端末](../systems/mercari/docs/architecture/accounts-and-devices.md)（7.3 節）・[App Store のサインイン](../systems/app-store/docs/architecture/accounts-and-sign-in.md)（6.4 節）・[Gmail の安全](../systems/gmail/docs/architecture/accounts-and-security.md)（7 節） |
| Dropbox・GitHub | 共有リンクの乱用、信用しない内容の隔離 | [Dropbox ADR-0028](../systems/dropbox/docs/decisions/0028-shared-link-abuse-controls.md)・[GitHub ADR-0013](../systems/github/docs/decisions/0013-untrusted-content-domain-isolation.md) |
| VS Code | 他人の拡張の公開前の検査、待ち時間、公開後の停止 | [資料](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html#supply-chain)・[ADR-0007](../systems/vscode/docs/decisions/0007-extension-registry-supply-chain.md)・[ADR-0064](../systems/vscode/docs/decisions/0064-publication-scan-and-human-review.md) |
| App Store | 公開した後の停止の段階と戻し、必ず人が決める却下 | [資料](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html#stop-levels)・[ADR-0002](../systems/app-store/docs/decisions/0002-stopping-apps-after-release.md)・[ADR-0004](../systems/app-store/docs/decisions/0004-review-pipeline-and-human-decisions.md) |
| Browser Run | クローラーの名乗りと robots.txt の順守（無効にする設定はない）、サイトの持ち主からの申し出の窓口 | [資料](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html#crawler)・[ADR-0011](../systems/browser-run/docs/decisions/0011-crawler-identity-and-politeness.md) |
| Kindle | 1 会員が動かせる額を不正の検出に頼らず、計算式そのもので上限に収める | [資料](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html#payout)・[ADR-0059](../systems/kindle/docs/decisions/0059-common-share-and-unfunded-reading.md) |

## 題材に固有の論点

次の論点は、ほかの題材に同じ形では出てこない。その題材の資料から読む。

| 論点 | 題材 |
| --- | --- |
| Git のオブジェクトの保存と複製、merge queue | [GitHub](https://shoito.github.io/rebuilds/systems/github/docs/primer/index.html) |
| メディアの中継（SFU）と帯域推定 | [Zoom](https://shoito.github.io/rebuilds/systems/zoom/docs/primer/index.html) |
| 地理の格子とマッチング | [Uber](https://shoito.github.io/rebuilds/systems/uber/docs/primer/index.html) |
| 時系列 DB とスケッチ、テールサンプリング | [Datadog](https://shoito.github.io/rebuilds/systems/datadog/docs/primer/index.html) |
| 変換のラダー、ABR、ライブ、著作物の照合 | [YouTube](https://shoito.github.io/rebuilds/systems/youtube/docs/primer/index.html) |
| SMTP、SPF・DKIM・DMARC、送信の評判 | [Gmail](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html) |
| メタデータ駆動の実行、共有の再計算 | [Salesforce](https://shoito.github.io/rebuilds/systems/salesforce/docs/primer/index.html) |
| CMDB の識別と照合 | [ServiceNow](https://shoito.github.io/rebuilds/systems/servicenow/docs/primer/index.html) |
| 日本の給与計算、源泉徴収、社会保険 | [Workday](https://shoito.github.io/rebuilds/systems/workday/docs/primer/index.html) |
| 民泊の 180 日の上限、宿泊者名簿 | [Airbnb](https://shoito.github.io/rebuilds/systems/airbnb/docs/primer/index.html) |
| 匿名配送 | [メルカリ](https://shoito.github.io/rebuilds/systems/mercari/docs/primer/index.html) |
| テーマの言語、WASM の拡張のサンドボックス | [Shopify](https://shoito.github.io/rebuilds/systems/shopify/docs/primer/index.html) |
| 描画のエンジン（WebGL / WASM） | [Figma](https://shoito.github.io/rebuilds/systems/figma/docs/primer/index.html) |
| 板とマッチングエンジン（sequencer と再生）、ホット・コールドのウォレットと署名の方針、チェーンの確定とリオーグ | [Coinbase](https://shoito.github.io/rebuilds/systems/coinbase/docs/primer/index.html) |
| 社員の通信の途中に入るプロキシ、TLS の復号と復号しない規則、端末からの通り道と PoP、インラインの CASB と DLP | [Netskope](https://shoito.github.io/rebuilds/systems/netskope/docs/primer/index.html) |
| 打鍵の経路で何も待たない予算、開いたフォルダーの信頼、保存していない編集の復元、2 つ並べて自分で戻る更新、AI による編集のバックアップと、コマンドの許可 | [VS Code](https://shoito.github.io/rebuilds/systems/vscode/docs/primer/index.html) |
| 公開後に端末で止める段階と、止めるのと同じ速さの解除、停止が届かない端末と、前のバージョンに戻らない端末の数え方、ハッシュに結ぶ承認、払ったことと使えることの分離、保護者の承認、ほかのストアに開く安全だけの審査 | [App Store](https://shoito.github.io/rebuilds/systems/app-store/docs/primer/index.html) |
| どの層が破られたら何が残るかの表、1 回で捨てる VM とウォームプールの台数、外へ出る唯一の経路、だまされた AI に対して止められるものと止められないもの、AI に見せない秘密の差し込み、人への引き渡し、CDP の命令の許可の表 | [Browser Run](https://shoito.github.io/rebuilds/systems/browser-run/docs/primer/index.html) |
| サーバーに知られることの表、保存場所ごとの、盗まれたときに渡るもの、公開鍵の指紋の照合、退職時の鍵の世代と変えるべきパスワード、運用者が戻せない回復、オリジンの決定表、狙い撃ちの Web を防げないこと | [Bitwarden](https://shoito.github.io/rebuilds/systems/bitwarden/docs/primer/index.html) |
| 文字で指す位置と改訂の対応表、どの端末でも同じ行になる整数の組版、捨てた文字を台帳に残して抜けを防ぐ変換、見開きの指定、電子ペーパーの残像の予算、販売と利用を分けた取り下げの表、消した後に残るもの | [Kindle](https://shoito.github.io/rebuilds/systems/kindle/docs/primer/index.html) |
| 報告が途絶えたことで端末の異常を見つけるリング配布、未適用の端末との比較、カーネルの外で動くセンサー、データとして配る検知規則、クラウドに頼らない自力での復旧 | [CrowdStrike](https://shoito.github.io/rebuilds/systems/crowdstrike/docs/primer/index.html) |
| カーネルとユーザーの境界、仮想記憶とコピーオンライト、ジャーナルによる電源断への耐性、POSIX の適合と Linux との差分テスト | [UNIX 系 OS](https://shoito.github.io/rebuilds/systems/unix-like/docs/primer/index.html) |

## この索引を直すとき

- 題材を足したら、その題材の主な論点を、上のテーマの表か「題材に固有の論点」に足す。
- 「最初に読む」は、そのテーマを題材の主な論点として扱い、資料に節を持つ題材にする。
- 「ロールから探す」は、各題材の資料の「この題材から学べること」のうち、ほかの題材より特に手本になるものを選ぶ。1 ロール 4 題材までにする。
