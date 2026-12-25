# Runbooks: Kindle

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。**SLO の値とアラート一覧の正本はこの文書** で、値を変えるときは、ここを先に直す。

この題材では、サーバーが止まっても、端末内の本は読める。だから、急ぐ障害は「止まった」より「間違えた」のほうに多い。買った本が開けなくなる、発売前に開く、文が抜けた本が配られる、支払いが違う。**迷ったら、広げるのを止める。** 改訂・変換の結果・取り下げ・支払いは、どれも止めても読者は読み続けられる。

## 1. SLI と SLO

| SLI | 良いイベント（数える場所） | SLO（S1） | 許容範囲を外れたときの扱い | 品質の判定に使う |
| --- | --- | --- | --- | --- |
| ライセンスとダウンロードの可用性 | リクエストのうち、5xx・時間切れでないもの（権利がない応答は良いイベント） | **月間 99.95%**（NFR-007） | 1 時間のバーンレート 14.4 倍で呼び出し | |
| 発売の瞬間 | 0 時からの 10 分の、ライセンスの応答が 1 秒以内 | **p95 1 秒**（NFR-008） | 5 秒を 1 分超えたら呼び出し | |
| 発売時刻 | 発売前に鍵を渡した件数 | **0**（NFR-008） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 買った本 | 購入の記録があるのに、有効なライセンスを出せない件数（毎日の照合） | **0**（NFR-010、K7） | 1 件でチケット、10 件か同じ本で 2 件で呼び出し | ○ |
| 同期と本棚の可用性 | リクエストのうち、5xx・時間切れでないもの | **月間 99.9%**（NFR-007） | バーンレート | |
| 同期の遅れ | 監視の 2 台で、送ってから位置が届くまで 5 秒以内（開いたまま置いた端末の 30 秒・10 分の間隔は含めない） | **p95 5 秒**（NFR-006） | p95 が 60 秒を 10 分超えたらチケット | |
| メモの保全 | 端末とサーバーの件数の食い違い（消す操作を除く） | **0**（NFR-006、K6） | 1 件でチケット（SEV2） | ○ |
| 本を開く・めくる | 記録を許した端末で、目標の時間以内（NFR-001・002）。電子ペーパーは `page` と `full` を分ける | **p95 が目標以内** | 1.2 倍を超えたら段階的な配布を止める | ○ |
| 位置の移動の誤り | `exact` で移したのに、控えの文字（`quote`）が合わない件数 | **0**（NFR-005） | 1 件でその対応表の配布を止める | ○ |
| 組めない文字 | 画面に「〓」が出た件数 | **0**（NFR-004） | 1 件でチケット。本の入稿と書体の組を調べる | ○ |
| 端末の DB の移行 | アプリの更新で、保管の形の移行に失敗した端末 | **0** | 1 件で段階的な配布を止める（DT-REL の R1） | ○ |
| 改訂の対応 | 訂正の改訂で `lost` になった割合 | **0.5% 未満**（NFR-005） | 超えた改訂の配布を自動で止める | ○ |
| 変換の時間 | 文字の本 10 分以内、漫画 30 分以内 | **p95**（NFR-012） | 待ちが 2 時間を超えたらチケット | |
| 変換の文字の抜け | 理由のない差 | **0**（NFR-012） | 1 件で変換の公開を止める | ○ |
| 支払い | 数え直しとの差、翌月 15 日の確定 | **0 円・遅れ 0**（NFR-011、K8） | 差があれば締めを止める | ○ |
| 読んだ量の受け取り | 端末が送った数と、集計数の差（日ごと） | **0.01% 以下** | 0.1% でチケット | ○ |
| 読書の記録の漏れ | 監視用の語が、ログ・作者の画面・通知に出た件数 | **0**（NFR-013） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 本人の削除依頼 | 受けてから 24 時間を過ぎて残っている求め | **0** | 1 件でチケット、48 時間で呼び出し | ○ |
| 有効な権利のない販売 | 契約の期日を過ぎて売っている版 | **0** | 1 件で呼び出し | ○ |
| 読み上げのツリー | 読み上げソフトに渡す文が空のページの割合 | **0.1% 未満**（NFR-014） | 超えたら段階的な配布を止める | ○ |
| 投稿画面の可用性 | リクエストのうち、5xx・時間切れでないもの | **月間 99.5%**（NFR-007） | チケット | |

- SLO のウィンドウは 30 日のローリングウィンドウ。エラーバジェットを使い切ったら、信頼性の作業を機能より先にする。
- 端末内の買った本を読むことは、サーバーの SLO に数えない。サーバーに頼っていないことを試験で確認する。
- 復旧の目標：東京のリージョン障害で RTO 4 時間・RPO 5 分（NFR-017）。
- 「品質の判定に使う」に○がある指標は、定義を変えるときに QA と合意する。
- 本家のサービスの SLO は、公式資料で見つけていない（**未検証**）。

## 2. 上限と、運用で変えるもの

値の正本は各 ADR にある。Ops が運用で変えてよいのは、右の列だけで、変えたら記録を残す。

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| 端末の台数 | 10 台、外す操作は 30 日に 5 台 | [ADR-0006](../decisions/0006-licence-and-rights-protection.md) | サポートが 1 人ずつ、外す回数を足す |
| 取り下げの上限 | 買った人に響く停止（W3〜W5）は 1 時間に 10 冊。100 人超は追加の承認。24 時間の待ちは W4（裁判所の命令を除く）。W6 は 1 時間に 100 件か、同じ版で 20 件で遮断 | [revisions-and-withdrawals.md](../architecture/revisions-and-withdrawals.md) の DT-WDGUARD | `ops.withdrawal_enabled`（止めるだけ。買った人の利用の停止をすべて止める） |
| 改訂の配布 | 訂正は自動 | [ADR-0007](../decisions/0007-revision-and-withdrawal.md) | `ops.revision_delivery_enabled`（止めるだけ。全体か、1 作品） |
| 変換の公開 | 検査を通ったものだけ | [ADR-0005](../decisions/0005-book-package-and-conversion.md) | `ops.conversion_publish_enabled`（止めるだけ） |
| 作り直しの速さ | 1 分 10 件 | [architecture/README.md](../architecture/README.md) の 2 節 | `ops.rebuild_rate`（下げるだけ） |
| 事前の配布 | 発売の 24 時間前から | ADR-0006 | `ops.predelivery_enabled` |
| 支払いの確定 | 翌月 15 日 | [ADR-0008](../decisions/0008-subscription-reading-and-payout.md) | `ops.monthly_close_enabled`（止めるだけ） |
| 新しい公開 | DT-PUB を満たすもの | [publisher-portal-and-catalog.md](../architecture/publisher-portal-and-catalog.md) | `ops.new_publish_enabled`（止めるだけ） |
| 規則だけで通す審査 | DT-REVIEW | 同上 | `ops.auto_review_enabled`（止めるだけ。止めると人へ回る） |
| メールだけの回復 | 1 日 3 回 | [ADR-0082](../decisions/0082-reader-sign-in-and-staged-recovery.md) | `ops.weak_recovery_enabled`（止めるだけ。リカバリーコードの回復は続く） |
| 読み放題の新しい貸し出し | 同時に 20 冊 | [subscription-and-payouts.md](../architecture/subscription-and-payouts.md) | `ops.new_loans_enabled`（止めるだけ。借りている本は読める） |
| 新しいライセンスを出すアプリの下限 | 直近の 3 つのバージョン | [ADR-0031](../decisions/0031-old-app-versions-and-local-books.md) | `ops.min_licence_app_version`（上げるだけ。端末内の買った本は読める） |
| 作者に表示する数 | 20 人以上 | [ADR-0069](../decisions/0069-author-statistics-buckets.md) | `ops.author_stats_enabled`（止めるだけ） |
| 期間で消す仕事 | `legal.retention` | [ADR-0068](../decisions/0068-reading-stores-and-monthly-pseudonyms.md) | `ops.retention_jobs_enabled`（止めるだけ。本人の削除依頼は止まらない） |
| アプリの「聞く」 | 作者の設定 | [ADR-0011](../decisions/0011-speech-and-accessibility.md) | `ops.listen_enabled`（止めるだけ。OS の読み上げソフトには効かない） |

- 止めたものを開ける操作は、作成者と別の 2 人の承認を要する。
- 式、係数、標準ページの重み、組版の規則は、運用で変えない。

## 3. リリースとロールバック

- **デプロイとリリースを分ける。** デプロイは Ops が承認し、リリースは PM が判断する。`release.*` は 100% の後 30 日で消す。
- **サーバー**：検証 → 5% → 25% → 100%。前のバージョンが現在の DB で動く形だけを出す。
- **アプリ**：社内と監視用端末 → 1% → 10% → 50% → 100% の 4 つの点で判定する。Android は割合を選べる。iOS の店の割合は 7 日で 1・2・5・10・20・50・100% と決まっていて選べないので、1%・10%・50% の日に止めて見る。止められるのは合わせて 30 日まで。手で更新した人は割合の外で増える。止める条件と、店ごとの当てはめは DT-STAGE と DT-REL（[ADR-0081](../decisions/0081-staged-rollout-per-artifact-and-store.md)）。店の審査があるので、すぐには戻せない。前のバージョンの読み方で開けない保管の形を書かない。サーバーは直近の 3 つのバージョンを受ける。
- **組版のエンジン**：アプリと一緒に出す。改行が変わるエンジンは、1% の段階で「位置が見える割合」と速さを 3 日見る。
- **変換のプログラム**：サンプル 2,000 作品の差を人が見る → 新しい入稿だけ → 1% の作品の作り直し → 全作品。前の `build_id` を 90 日残し、マニフェストを差し戻せる。
- **凍結**：毎日 23 時〜1 時（発売の瞬間）、支払いの締めの 11〜15 日は `reading-ledger` を変えない。例外は、事前に承認した台数の変更（`licence-service` の 23:30 の増設と 1:00 の縮小。[ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md)）と、止める・戻す操作だけ。金曜の 15 時以降、連休の前日、年末年始は修正だけ。

## 4. アラートと手順

手順の文書は [templates/runbook.md](../../../../docs/templates/runbook.md) から作る。共通の 3 本と、この題材に固有の 3 本がある。

**作ったもの**

| アラート（重大度） | 手順 |
| --- | --- |
| すべての障害の一般の手順、SEV の決め方 | [incident-response.md](incident-response.md) |
| デプロイ後の悪化、アプリの新しいバージョンの不具合 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 東京のリージョン障害、Aurora のレプリケーション遅延 | [disaster-recovery.md](disaster-recovery.md) |
| 買った本が開けない、誤った取り下げ（page、SEV1 の候補） | [mistaken-withdrawal.md](mistaken-withdrawal.md) |
| 理由のない文字の差、改訂の後の `lost` の急増（page） | [bad-conversion-rollout.md](bad-conversion-rollout.md) |
| 本の鍵・署名鍵の漏れの疑い、発売前の開封（page、SEV1 の候補） | [book-key-leak.md](book-key-leak.md) |

**計画のもの**

| アラート（重大度） | 手順（予定のファイル名） | 作る Story |
| --- | --- | --- |
| 発売の瞬間のライセンスの遅れ（page） | `midnight-release-surge.md` | `midnight-release-load-test` |
| メモの件数の食い違い、位置が戻る | `sync-divergence.md` | `highlights-and-notes` |
| 支払いの数え直しとの差、締めの遅れ（page） | `payout-close-mismatch.md` | `monthly-close` |
| 読んだ量の急な増加、不正の急増 | `reading-fraud-wave.md` | `reading-fraud-rules` |
| 読書の記録の漏れの疑い（page、SEV1 の候補） | `reading-history-leak.md`（報告の要否は法務：L9） | `history-stores-and-retention` |
| アプリの配布の自動停止（DT-REL） | `rollout-halted.md` | `staged-rollout-gates` |
| 監視の結果が「確認できていない」 | `watch-unverified.md` | `watch-account-and-heartbeats` |
| 読者の回復の申請の急な増加、乗っ取りの急増 | `reader-account-takeover.md` | `reader-recovery` |
| 作者のアカウントの乗っ取りの疑い（page） | `author-account-takeover.md`（振り込みの停止は法務：L8） | `author-step-up-and-holds` |
| 運用者の資格情報の漏れの疑い（page、SEV1 の候補） | `operator-credential-leak.md` | `operator-access-and-audit` |
| 誤った値段で売った | `wrong-price.md` | `pricing-and-sale-page` |
| 電子ペーパーの対応機能の表の誤り、機種の見合わせ | `display-caps-rollback.md` | `display-caps-distribution` |
| 変換の待ちの増加、サンドボックスの異常 | `conversion-backlog.md` | `convert-sandbox` |
| 権利侵害の申し立て、裁判所の命令 | `rights-claim-handling.md`（法務の L14 の後に確定） | `rights-claims` |
| サービスの終わりの手順 | `service-end.md`（法務の L11 の後に確定） | `service-end-plan` |

- すべてのアラートは、対応する手順の URL を注釈に持つ。
- 計画の手順に入れること：
  - `midnight-release-surge.md`：DT-ADM の順、台数が増えないときの余力の下げ方、時計の誤差で外れた機械の見方。
  - `reader-account-takeover.md`：`ops.weak_recovery_enabled` の止め方、`takeover_lock` の争いの決め方（DT-OPS の O14）と、外す前の見直しの手伝い方、端末内の本が開くことの確認、メモを見られたかの調べ方（報告の要否は法務：L9）、大阪へ切り替えた時の待ちの置き直し。
  - `author-account-takeover.md`：作者の止めた操作を再開する順（DT-OPS の O15。本人確認、残す物の見直し、開ける）、公開された改訂の戻し方、振り込みの止め方。
  - `sync-divergence.md`：件数の違いとハッシュの違いを分ける。運用者は中身を見られないので、本人の端末の記録を渡してもらう。
  - `payout-close-mismatch.md`・`reading-fraud-wave.md`：合計が合わない場合と、1 日の印の数が前の 28 日の平均の 5 倍を超えた場合。
  - `reading-history-leak.md`：どの保管が漏れると何が分かるかの表（[privacy-and-regulatory-japan.md](../architecture/privacy-and-regulatory-japan.md) の 4.5 節）と、報告の日数。
  - `conversion-backlog.md`：待ちの順（新しい入稿が先）、`failed` の調べ方。
  - `rights-claim-handling.md`：DT-CLAIM の順、発売の前後の 2 人の確認、30 日を超えた案件。
- 計画の手順を作るまでは、[incident-response.md](incident-response.md) で対応する。

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| 購入とライセンス、メモの件数の照合の確認 | 毎日 | Ops |
| 翌日の発売の一覧と、事前の配布の進み具合 | 毎日 | Ops |
| 20 作品を開いて、組版と変換を目で確認する | 毎週 | QA |
| 取り下げの操作の記録、サポートの権限の使用の見直し | 毎週 | 権利担当、セキュリティ |
| エージェントの資格情報の棚卸し | 毎週 | セキュリティ |
| 支払いの締め | 毎月 11〜15 日 | Ops、QA、PM |
| 費用の見直し（読者 1 人あたり、配信量） | 毎月 | Ops、PM |
| 辞書パックの作り直しと公開 | 毎月 | Dev |
| 鍵の使われ方（DT-KEYUSE）、監視（DT-WATCH）、止める条件（DT-REL）を合成の記録で起こす | 毎月 | セキュリティ、Ops |
| 電子ペーパーの OS の更新を先に入れた台の確認 | 更新のたび | QA |
| 新しい OS の公開前の、読み上げソフトでの手動の確認 | OS の公開前 | QA |
| バックアップから戻した後の、消し直しの試験 | 四半期ごと | Ops |
| 誤った取り下げを戻す訓練、大阪への切り替えの訓練 | 半年ごと | Ops |
| 署名鍵のローテーション訓練 | 半年ごと | セキュリティ |
