# Decisions: Browser Run

Browser Run の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | コントロールプレーンは共通の AWS 基盤、ブラウザは東京のベアメタルに置く | proposed |
| [0002](0002-microvm-isolation-and-threat-model.md) | 1 セッションに 1 つの microVM を割り当て、ブラウザは破られる前提で守る | proposed |
| [0003](0003-single-use-vms-and-warm-pool.md) | VM は 1 回で捨て、ウォームプールの未使用の VM の数で待ち時間を抑える | proposed |
| [0004](0004-session-lifecycle-drain-and-patching.md) | セッションは動かさず、6 時間の寿命と drain で新しいブラウザへ替える | proposed |
| [0005](0005-cdp-gateway-and-command-allowlist.md) | CDP は VM の外の中継で読み、許可リストにある命令だけを通す | proposed |
| [0006](0006-egress-proxy-and-ssrf.md) | ブラウザの通信は VM の外のプロキシだけを通し、送信先をそこで決める | proposed |
| [0007](0007-secrets-out-of-context-logs-and-recordings.md) | シークレットは参照で渡し、文脈・ログ・記録に値を出さない | proposed |
| [0008](0008-live-view-and-control-lock.md) | 操作権は 1 つだけにし、人が持つ間は自動操作を中継で止める | proposed |
| [0009](0009-recording-format-masking-retention.md) | 記録を「操作の記録」と「画面の記録」に分け、信頼の度合いを変える | proposed |
| [0010](0010-prompt-injection-and-approval-gates.md) | 悪意のある指示は見抜けない前提で、外のゲートと人の承認で被害を絞る | proposed |
| [0011](0011-crawler-identity-and-politeness.md) | クローラーは署名で名乗り、全テナントの合計でホストごとに速さを守る | proposed |
| [0012](0012-metering-quotas-and-fairness.md) | 使用量はホストの単調時計で測り、同時実行数は台帳のトランザクションで数える | proposed |
| [0013](0013-agent-boundaries.md) | 作り手のエージェントを、本番の VM・シークレット・記録・ゲートの値から外す | proposed |
| [0014](0014-vm-devices-and-scratch-disk.md) | VM の装置を最小構成に固定し、書き込みの層は VM ごとの鍵で暗号化する | proposed |
| [0015](0015-vm-network-without-routing.md) | VM のネットワークには経路を作らず、ホストの中継のポート 1 つだけを見せる | proposed |
| [0016](0016-vsock-host-initiated-only.md) | vsock はホスト側からだけつなぎ、host-agent は CDP の中身を読まない | proposed |
| [0017](0017-host-identity-and-quarantine.md) | ホストには短い証明書だけを渡し、外すときは 3 つの相手が拒否する「隔離」にする | proposed |
| [0020](0020-pool-target-and-waiting.md) | ウォームプールの数は「使える分と起動中の分の合計」で保ち、待ちは台帳の予約の順にする | proposed |
| [0021](0021-host-selection-and-az-balance.md) | ホストは、条件で絞ってから、AZ の偏りと空きで選ぶ | proposed |
| [0022](0022-count-destroying-vms-in-capacity.md) | 容量には壊している途中の VM も数え、AZ を失ったらクロールの分で受ける | proposed |
| [0023](0023-conditions-for-snapshot-start.md) | スナップショットからの起動は、5 つの条件を満たすまで使わない | proposed |
| [0025](0025-one-session-ledger-for-all-kinds.md) | 3 種類の貸し出しを 1 つの台帳で扱い、遷移を 1 つの関数に閉じる | proposed |
| [0026](0026-timers-run-on-host.md) | 待ち時間と寿命はホストの単調時計で数え、コントロールプレーンが止まっても閉じる | proposed |
| [0027](0027-fleet-api-direction-and-host-loss.md) | 割り当てはコントロールプレーンからホストへ直接に依頼し、失われた判断は 3 つの証拠でする | proposed |
| [0028](0028-session-keyed-partitions-and-durable-idempotency.md) | 台帳はセッションの ID の範囲で日ごとに分け、冪等キーは枠と同じ DB に置く | proposed |
| [0030](0030-guest-image-as-separate-artifact.md) | ゲストのイメージを独立の成果物として作り、1 台のホストには 1 世代だけを載せる | proposed |
| [0031](0031-chromium-source-build.md) | Chromium は公開の stable のタグから、改造せずに自分でビルドする | proposed |
| [0032](0032-browser-launch-configuration.md) | ブラウザの起動設定を 1 つに固定し、保護を外す設定を CI で禁じる | proposed |
| [0033](0033-patch-clock-and-rollback-rules.md) | 修正の時計は公開の時刻から始め、欠陥のある世代へは戻さない | proposed |
| [0035](0035-cdp-command-table-and-effects.md) | CDP の命令を 4 つの分類と 4 つの効果で表に書く | proposed |
| [0036](0036-single-owner-gateway-and-virtual-cdp-sessions.md) | 1 つのセッションを 1 つの中継が持ち、CDP のセッションの番号を仮のものにする | proposed |
| [0037](0037-read-connections-and-commands-during-handoff.md) | 見るだけの接続と引き渡しの間の命令を効果で絞る | proposed |
| [0038](0038-commands-that-clients-always-send.md) | クライアントが必ず送る命令は、直して受け、効かないことを通知する | proposed |
| [0041](0041-mcp-tools-and-access-profiles.md) | MCP のツールは少ない操作だけにし、許可の範囲は人が登録した設定から選ばせる | proposed |
| [0042](0042-snapshot-form-and-stable-refs.md) | snapshot は見える要素だけのツリーにし、参照を使う前に確認し直す | proposed |
| [0043](0043-forced-approval-flow-and-grants.md) | 強制の承認は、待たせずにすぐ拒否し、対象を 1 つに限った許可を出す | proposed |
| [0046](0046-synchronous-quick-actions-and-one-retry.md) | 1 回だけの操作は同期で返し、ページを開く前の失敗だけやり直す | proposed |
| [0047](0047-extraction-without-tools-and-with-evidence.md) | 構造化の抽出は、ツールを持たないモデルに文字だけを渡し、根拠を確認する | proposed |
| [0048](0048-result-cache-off-by-default.md) | 1 回だけの操作の結果は既定でコピーせず、コピーするときもテナントと資格情報で分ける | proposed |
| [0050](0050-egress-channel-and-signed-session-policy.md) | VM の通信は host-agent が包み、署名した方針を添えて送る | proposed |
| [0051](0051-egress-proxy-process-split-and-resolver.md) | egress-proxy をつなぐ部分と管理の部分に分け、名前は自前で引く | proposed |
| [0052](0052-allowlist-patterns-and-exceptions.md) | 許可リストは名前と下位の 2 つの形だけで書き、例外は承認で追加する | proposed |
| [0053](0053-egress-ip-pools-and-affinity.md) | 送信元 IP を用途で分け、セッションの間は替えない | proposed |
| [0056](0056-file-service-and-quarantine-before-delivery.md) | ファイルは VM の外の file-service が取りに行き、検査が済むまで渡さない | proposed |
| [0057](0057-file-ids-retention-and-delivery-domain.md) | ファイルは番号で扱い、24 時間で消し、別のドメインから渡す | proposed |
| [0059](0059-node-bound-secret-injection.md) | シークレットは入力欄に結んで差し込み、欄の種類も確認する | proposed |
| [0060](0060-secret-vault-double-check-and-value-path.md) | secret-vault も条件を確認し、値は使う時にだけ出す | proposed |
| [0061](0061-totp-in-vault-and-human-only-factors.md) | 時刻のワンタイムコードは保管庫で作り、ほかの本人確認は人に渡す | proposed |
| [0062](0062-secret-fingerprints-for-scrubbing.md) | マスクする側には値でなく、セッションごとの指紋を渡す | proposed |
| [0064](0064-live-view-ticket-redemption.md) | ライブビューのリンクは、人が押した時に 1 回だけ引き換える | proposed |
| [0065](0065-control-transfer-barrier.md) | 操作権は 1 つの処理で移し、途中の命令を片付けてから人に渡す | proposed |
| [0066](0066-invisible-handoff-cleaning-and-return.md) | 見えない引き渡しは、借り手の接続を外して掃除し、返す前に欄を消す | proposed |
| [0067](0067-live-view-stream-and-text-input.md) | 画面は最新の 1 枚だけを送り、文字は人側で変換して確定した分を送る | proposed |
| [0069](0069-operation-record-writing-and-gaps.md) | 操作の記録は番号を付けてバッチで書き、欠落は欠落として見せる | proposed |
| [0070](0070-screen-recording-capture-and-masking.md) | 画面の記録は隔離した世界で採り、入力の値を長さごとマスクする | proposed |
| [0071](0071-recording-keys-erasure-and-hold.md) | 記録は 1 つずつの鍵で暗号化し、保全を確認するジョブだけが消す | proposed |
| [0072](0072-replay-isolation-and-labels.md) | 再生は別のドメインで動かし、画面の記録には信頼できない印を付ける | proposed |
| [0074](0074-crawl-host-lane-and-fair-turns.md) | クロールの順番をホストごとの台帳で数え、テナントの間で交代に回す | proposed |
| [0075](0075-robots-interpretation-and-usage-preferences.md) | robots.txt は RFC 9309 より厳しい側で読み、用途の申告を必須にする | proposed |
| [0076](0076-bot-signature-scope-and-key-directories.md) | 署名はリクエストごとに作ってパスまで覆い、クロールとほかで鍵を分ける | proposed |
| [0077](0077-site-ownership-and-owner-lane.md) | 所有を確認したホストには別の列を用意し、普通の列の規則を変えない | proposed |
| [0080](0080-restricted-keys-with-ceilings.md) | API キーは範囲と上限付きの 1 種類にし、キーの上限を超える貸し出しをさせない | proposed |
| [0081](0081-session-connect-token.md) | つなぐ資格情報は 1 つのセッションだけの署名付きのトークンにし、DB なしで確認する | proposed |
| [0082](0082-audit-before-granting.md) | 監査は許す部品が許す前に書き、止める操作では後から書く | proposed |
| [0083](0083-row-retention-where-undecided.md) | 期間の決まっていない行は、証拠は 1 年、使い終わったものは 90 日で消す | proposed |
| [0084](0084-usage-records-from-cumulative-heartbeats.md) | 使用量の行を累計のハートビートから組み立て、終わった日に入れる | proposed |
| [0085](0085-usage-close-reconciliation-and-corrections.md) | 使用量は 2 つの物差しで照合してから締め、後の訂正は減らす向きだけにする | proposed |
| [0086](0086-price-structure-hours-and-contracted-concurrency.md) | 価格体系は、ブラウザ時間の従量と、契約した同時実行数にする | proposed |
| [0087](0087-admission-order-kind-slots-and-shortage-tiers.md) | 種類ごとに同時実行数を持ち、不足のときは 3 段で保証分を守る | proposed |
| [0089](0089-metadata-signals-and-human-stop.md) | 悪用は外から見える数だけで見つけ、自動は遅らせるまで、止めるのは人にする | proposed |
| [0090](0090-site-desk-and-global-denylist.md) | サイトの窓口は確認する前に短く止め、確認した後に長く止める | proposed |
| [0091](0091-legal-value-catalog-and-unset-side.md) | legal.* の値は一覧で持ち、未設定なら機能を開けない側に倒す | proposed |
| [0093](0093-accounts-and-one-way-network.md) | ホストを別のアカウントに置き、信頼する側からだけつなぐ | proposed |
| [0094](0094-host-replacement-with-surge-and-join-checks.md) | ホストは先に追加してから空け、参加の検査に通ったものだけに貸す | proposed |
| [0095](0095-osaka-standby-without-browser-hosts.md) | 大阪には台帳と鍵とイメージをコピーし、東京が戻っても勝手に戻さない | proposed |
| [0099](0099-telemetry-allowlist-and-pull-from-hosts.md) | 計測に出す項目を許可リストで縛り、ホストの計測は取りに行く | proposed |
| [0100](0100-independent-watch-and-session-canaries.md) | 監視を別のアカウントに置き、普通の借り手と同じ経路で攻撃する | proposed |
| [0101](0101-staged-rollout-with-automatic-rollback.md) | 段階ごとに現在のバージョンと並べて比べ、外れたら自動で戻す | proposed |
| [0102](0102-semantic-diff-for-loosening-changes.md) | 保護を緩める差分は、規則の意味を計算して見つける | proposed |
<!-- adr-index:end -->
