# Design log: Kindle

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

17 の領域の文書を 5 つに分けて並行で書き、突き合わせた。解いたものと、判断に回したものを残す。ADR はどれも `proposed` のままで、決定の意味が変わる土台の ADR には `2026-12-23 の注記` を追加した。

### 解いたもの

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 改行を変える設定のうち、禁則の強さ・字間・段数が `layout_key` にない | 3 つを足した。同じ `layout_key` なら同じ行になる | [ADR-0003](../decisions/0003-typesetting-engine.md)、[typesetting-engine.md](typesetting-engine.md) |
| 部品の表に、ADR が使う部品（SQLite、UniFFI、COSE、HPKE、書体、辞書など）がない | 表に行を追加した。表にない部品は使わない規則は変えない | [ADR-0001](../decisions/0001-platform-and-stack.md) |
| 全体図で、変換の部品が暗号化もする | 変換は `book-convert`、暗号化は `package-sealer`。鍵を持つ側と、信用しない入稿を開く側を分ける | [README.md](README.md) の 1.2 節、[ADR-0005](../decisions/0005-book-package-and-conversion.md) |
| 改訂で変わった部分だけを取る（ADR-0005）ことと、`content_rev` ごとの鍵で部分を直に暗号化する（ADR-0006）ことが両立しない | 部分ごとの鍵で暗号化し、その鍵を本の鍵でラップする。ライセンスが渡すのは本の鍵 1 つのまま | [ADR-0005](../decisions/0005-book-package-and-conversion.md)、[ADR-0006](../decisions/0006-licence-and-rights-protection.md)、[ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md) |
| AVIF を読めない端末に JPEG を出すか。相手のいないページに空白を追加するか | 復号の部品をアプリに同梱し、JPEG は作らない。空白のページは追加せず、数えない空きの枠にする | [ADR-0009](../decisions/0009-fixed-layout-and-manga.md) |
| 試し読みに鍵やライセンスがあるか（3 通りの記述） | どちらもない。暗号化しない部分と、署名したマニフェストとハッシュで届ける | [ADR-0006](../decisions/0006-licence-and-rights-protection.md)、[ADR-0055](../decisions/0055-sample-package-boundary.md)、[book-package-and-conversion.md](book-package-and-conversion.md)、[publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) |
| 同期を切る設定が、位置だけか、メモも含むか | 位置・ハイライト・メモ・しおりをまとめて 1 つ | [ADR-0012](../decisions/0012-reading-history-privacy.md)、[library-and-sync.md](library-and-sync.md) |
| NFR-006 の時間は守れても、読者が何を見るかが書かれていない | 別の端末で開いた時の見え方を場面ごとの表にした | [library-and-sync.md](library-and-sync.md)、[README.md](README.md) |
| 100 人を超える取り下げの承認の人数が、DT-WDGUARD と運用者の表で違う | 人数の正本は DT-WDGUARD。運用者の表の O1 は、それに従う | [security.md](security.md)、[ADR-0051](../decisions/0051-withdrawal-approval-wait-and-limits.md) |
| W3 の「すぐに」が、申し立てが届いた時か、形を確認した時か | 権利担当が形を確認した時。販売の停止は 1 人で効き、100 人を超えるときは、再ダウンロードの停止だけ 1 人の承認を足す。待ち時間はない。順の当否は L14 | [ADR-0007](../decisions/0007-revision-and-withdrawal.md)、[revisions-and-withdrawals.md](revisions-and-withdrawals.md) |
| 共通の分を「全会員の量で分ける」と、「1 会員が動かす額は分配分まで」が両立しない（例では 1 会員が約 7,417 円を動かせる） | 読んだ会員に同じ額ずつ足し、枠は会費を超えない。NFR-011 も枠で書いた。採用は PM の P3 | [ADR-0008](../decisions/0008-subscription-reading-and-payout.md)、[ADR-0059](../decisions/0059-common-share-and-unfunded-reading.md)、[README.md](README.md)、[AGENTS.md](../../AGENTS.md) |
| 読書の記録を消した後も、生涯で 1 回だけ数える印が残る | ADR-0012 の「消える」の例外と書き、読者に表示する文に、残る項目と期間を入れた。許されるかは L9 | [ADR-0012](../decisions/0012-reading-history-privacy.md)、[ADR-0068](../decisions/0068-reading-stores-and-monthly-pseudonyms.md)、[privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md) |
| 電子ペーパーの p95 450 ms に、全体の再描画を含むと満たせない | `page` と `full` を分けた形で書き、PM の P21 にした | [ADR-0010](../decisions/0010-epaper-rendering.md)、[ADR-0037](../decisions/0037-refresh-plan-and-ghost-budget.md)、[epaper.md](epaper.md)、[quality.md](../quality.md) |
| Aurora のクラスタが 1 つ（全体図）か 3 つか。費用も違う | 3 つ（`rights`・`reading`・`metering`）。月 約 2.35 万 USD、1 人 約 0.047 USD | [README.md](README.md) の 1.2・2.1 節 |
| 変換の費用 1 件 約 0.005 USD は、漫画（0.45 vCPU 時間）には低い | 平均 約 0.01 USD、月 約 150 USD。単価は**未検証** | [infrastructure-and-capacity.md](infrastructure-and-capacity.md)、[README.md](README.md) |
| アプリの配布の 1% → 10% → 50% → 100% は、iOS の店で選べない | iOS は店の決まった 7 日の割合のまま進め、1%・10%・50% の日に止めて判定する。条件は DT-STAGE | [runbooks/README.md](../runbooks/README.md)、[ADR-0081](../decisions/0081-staged-rollout-per-artifact-and-store.md) |
| 23 時〜1 時の凍結と、23:30 の台数の変更 | 予定に載った台数の変更だけを凍結の例外とした | [runbooks/README.md](../runbooks/README.md)、[ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md) |
| 鍵の世代を上げる承認が、Security 2 人（runbook）か Security と Ops（DT-OPS） | Security 1 人と Ops 1 人。DT-OPS を正とした | [book-key-leak.md](../runbooks/book-key-leak.md) |
| 監査期間の鍵が `legal.audit_retention` と `legal.retention` の 2 つ | `legal.retention` の `retention.audit` だけにした。計測の型ごとの期間の行も追加した | [privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md)、[ADR-0072](../decisions/0072-operator-permissions-and-audit.md) |
| 「止める・直してほしい・通知」の表名が DT-INTAKE と DT-CHECK | DT-CHECK。DT-INTAKE は、受ける形の表 | [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) |
| 後から書かれた App Store の題材への参照がない | App Store の題材の、審査・段階的なリリース・権利の所へリンクした | [README.md](README.md)、[intent.md](../intent.md) |

領域の文書の末尾にあった項目は、次のとおり取り込んだ。

- [quality.md](../quality.md)：性質と決定表の一覧、端末の計測の分け方、エージェントの評価の題材、Epic ごとの合否。
- [runbooks/README.md](../runbooks/README.md)：SLI、`ops.*`、計画の手順、定期作業。既存の手順も直した（鍵の漏れ、誤った取り下げ、災害復旧、配布とロールバック）。
- [roadmap.md](../roadmap.md)：Story を Epic の表に入れ、L と P による待ちを書いた。
- 領域どうしの依頼：電子ペーパーの機種の表の読み上げの列、`listen_allowed_at_purchase`、「保護なし」の本のファイル、改訂の差の測定値、`payout_hold_until` と監視用会員の扱い、消した時の `sync_epoch`、辞書の `legal.*` を、受ける側に追加した。

### 判断に回したもの

- PM：P3・P4・P9・P10・P13 の中身を広げ、P15（売れた本の取り分）、P16（体験と返金の負担）、P17（保護なしの本のファイル）、P18（売り場の検索）、P19（AI の申告の表示）、P20（国語辞典の契約）、P21（電子ペーパーの目標）を追加した（[intent.md](../intent.md)）。
- 法務：L1・L3・L4・L5・L8・L9・L10・L11・L13・L14 に、領域で見つけた問いを追加し、L15（辞書のデータの利用の許諾）を追加した（同上）。
- Dev（テックリード）：読者のサインインとアカウントの回復を設計する領域がない。[README.md](README.md) の 6 節に書いた。
  - 結果（2026-12-23）：領域を足した。[reader-accounts.md](reader-accounts.md)（DOC-083）。

### 事実の確認（2026-12-23）

| 項目 | 結果 | 直した文書 |
| --- | --- | --- |
| 読み放題で、初めて読んだページだけを数える | 確認した。書いてあるのは上限のページではなく、支払いのページ（G201541130） | [README.md](README.md) の 1.4 節 |
| 作者が取り下げた後も、買った人は再ダウンロードできる | 確認した（KDP の規約 5.1.4・5.5）。未検証を外した | [README.md](README.md) の 1.4 節、[revisions-and-withdrawals.md](revisions-and-withdrawals.md) |
| 作者が後から保護の設定を変えたとき | 確認した。前に買った人のファイルの受け取りにも及ぶ。本システムは前の購入に及ぼさない | [README.md](README.md) の 1.4 節 |
| 1 作品 3,000 ページの上限、15 日ごろの確定、約 60 日後の支払い、試し読み 10%、読み放題の 20 冊、日本の価格の幅 | 確認した。値の変更なし | — |
| 予約の期間 | 規約は 365 日、案内のページは 18 か月（こちらは公式のページ検索の要約）。両方を書いた | [README.md](README.md) の 1.4 節 |
| 本は売らず、使う許可を与える（ストアの規約） | 確認した。登録できる端末数は書かれていない | [README.md](README.md) の 1.4 節 |
| iOS の段階的なリリース、読むアプリの規則、日本での別の決済と手数料、Google Play の日本の外部の決済の終わりの予定 | 確認した | [README.md](README.md) の 5 節 |
| KMS の署名の上限、CloudFront の単価と上限 | 確認した。ほかの AWS の単価は**未検証** | [infrastructure-and-capacity.md](infrastructure-and-capacity.md) |
| Noto Sans JP の利用の許諾 | SIL OFL 1.1。同梱できる | [ADR-0021](../decisions/0021-bundled-body-fonts.md) |

次は、公式のページで確認できず、**未検証**のまま残した。

- 本家：1 冊を同時に入れられる端末数、位置の「いちばん先」と「最後」の同期、ハイライトの書き出しの上限、電子ペーパーの再描画設定、読み上げを止める設定、内部の構成。
- 標準と API：JIS X 4051（有償）、`UIAccessibilityReadingContent`、日本語 WordNet の条件。
- 日本の文書：電子商取引の準則の本文（目次と要約だけ）、消費者庁の指針の本文、文科省の報告、都道府県の条例が及ぶ範囲。

### 持ち越し

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L15）、PM の判断待ち（P1〜P21） | [intent.md](../intent.md)。結論まで、そこに挙げた spec を承認しない |
| 読者のサインインとアカウントの回復 | 2026-12-23 に領域を足した（[reader-accounts.md](reader-accounts.md)） |
| 想定の値（1 タスクの処理数、漫画の割合、分ける率など） | [intent.md](../intent.md) の PoC の表 |
| S2 のライセンスの署名方式 | S2 の準備の始めに ADR を起票する（[licensing-and-protection.md](licensing-and-protection.md)） |
| データモデルの正本 | 次の工程 |
| 前提知識の資料 | その次の工程 |

### データモデル工程への項目

領域の文書の「data-model への項目」をここに集める。列の案は各領域の文書の末尾の節にある。

| 領域 | 表・置き場所 |
| --- | --- |
| [position-model.md](position-model.md) | `rights`：`content_revs`、`revision_maps`、`editions`（追加する列：次の `block_id` の番号、`weight_version`）。パッケージ：`pos-table` の部分 |
| [typesetting-engine.md](typesetting-engine.md) | 端末：`page_breaks`（`engine_version`、`font_set_version`、`layout_key`） |
| [book-package-and-conversion.md](book-package-and-conversion.md) | `rights`：`submissions`、`conversion_jobs`、`conversion_findings`、`text_ledger`、`builds`（`font_set_version` を含む）、`package_parts`、`build_parts`、`rebuild_campaigns` |
| [reader-app.md](reader-app.md) | 端末 `user.sqlite`：`library_items`、`licences`、`positions`、`annotations`、`outbox`、`reading_ranges`、`settings`、`store_meta`。端末 `cache.sqlite`：`page_breaks`、`downloads`、`covers`。`parts/<hash>` |
| [fixed-layout-and-manga.md](fixed-layout-and-manga.md) | `rights`：`fixed_pages`、`spread_groups`、画像の `variant` |
| [epaper.md](epaper.md) | `rights`：`display_caps`、`device_admissions`。端末：再描画の回数 |
| [library-and-sync.md](library-and-sync.md) | `reading`：`reader_sync`、`reading_positions`、`reading_state`、`annotations`、`annotation_ops`、`library_items`。端末：`sync_cursor`、`outbox`、`recently_removed`、`device_hidden` |
| [licensing-and-protection.md](licensing-and-protection.md) | `rights`：`entitlements`（`listen_allowed_at_purchase` を含む）、`devices`、`device_events`、`licence_entries`、`book_keys`、`licence_signing_keys`。端末：`licences`、`trusted_time`、`device_identity` |
| [revisions-and-withdrawals.md](revisions-and-withdrawals.md) | `rights`：`content_revisions`、`availability_holds`、`withdrawal_operations`、`withdrawal_approvals`、`withdrawal_notices`、`rights_claims`。`reading`：`revision_choices` |
| [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) | `rights`：`works`、`editions`、`listing_releases`、`metadata_revisions`、`rights_grants`、`price_schedules`、`royalty_schedules`、`review_decisions`、`intake_batches`・`intake_rows`、`text_fingerprints`、`author_accounts`・`author_members`、`recovery_requests` |
| [subscription-and-payouts.md](subscription-and-payouts.md) | `rights`：`membership_periods`、`loans`、`month_closes`。`metering`（`store_meter`）：`meter_records`、`month_allotments`、`payout_lines`、`payout_totals`、`payout_holds`、`payout_adjustments`。`metering`（`store_marks`）：`read_marks`。端末：`meter_queue` |
| [search-and-dictionary.md](search-and-dictionary.md) | `rights`：`dict_sources`、`dict_packs`。パッケージ：`search`・`words` の部分 |
| [speech-and-accessibility.md](speech-and-accessibility.md) | `rights`：`edition_accessibility`、`listen_permissions`、`reading_corrections`、`accessible_text_requests`。パッケージ：`speech`・`transcript` の部分 |
| [privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md) | `rights`（`store_link`）：`payout_member_numbers`、`meter_pseudonyms`（支払いから除く印を含む）。`reading`（`store_sync`）：`reading_month_copies`。`rights`：`erase_requests`、`author_stat_buckets`、`legal_values`、`disclosure_texts`、`order_disclosures`、`authority_requests` |
| [security.md](security.md) | `rights`：`operator_case`、`operator_grant`、`approval`、`audit_entry`、`author_sensitive_change`、`payout_hold_until`（列） |
| [infrastructure-and-capacity.md](infrastructure-and-capacity.md) | 3 つのクラスタへの割り当て、`reader_shard`（0〜255）、`content_revision.osaka_ready_at`、`release_schedule.confirmed_after_failover` |
| [observability-and-delivery.md](observability-and-delivery.md) | 計測の 6 つの型（`telemetry_*`）、`reconciliation_run`、`rollout` |

次の工程で名前と正本を揃えるもの：

- `meter_queue` と `reading_ranges`：端末の同じ表。どちらかの名前にする。
- `positions`（端末）と `reading_positions`（サーバー）：同じ記録の 2 つの置き場所。名前を揃えるか決める。
- `content_revs`・`content_revisions`・`content_revision`：1 つの表にし、位置・取り下げ・大阪の複製の列を集める。
- `loans` と `entitlements`（`kind = loan`）：借りた本の期限の正本をどちらに置くか。
- `editions`：位置と作品の情報の 2 つの領域が列を追加する。`release_schedule` と `editions.release_at` のどちらを発売時刻の正本にするか。
- `withdrawal_approvals` と `approval`：承認の署名を 1 つの表にするか。
- ラップした部分鍵を、`package_parts` とマニフェストのどちらに置くか。
- `store_link`：`rights` のクラスタに置き、緊急の読み取り用のロールから除く（[ADR-0072](../decisions/0072-operator-permissions-and-audit.md)）。読める役割を表に書く。
- `month_closes` は `rights`、金額の表は `metering`：締めの状態と金額が、クラスタをまたぐときの順を決める。
- `reader_shard`：どの表に持たせるか（[ADR-0077](../decisions/0077-stage-up-criteria-and-reader-shards.md)）。
- 表名の単数と複数（`operator_case` と `entitlements`）。複数に揃える。

## 2026-12-23：データモデル

[data-model.md](data-model.md) と [data-model/](data-model/) の 12 のファイルを書いた。上の「次の工程で名前と正本を揃えるもの」の 11 項目は、すべて決めた。

### 11 項目の結論

| 項目 | 結論 |
| --- | --- |
| `meter_queue` と `reading_ranges` | `meter_queue` |
| `positions` と `reading_positions` | 端末もサーバーも `reading_positions` |
| `content_revs`・`content_revisions`・`content_revision` | `content_revisions` の 1 つ。大阪の複製の時刻だけは、変換の結果ごとなので `builds.osaka_ready_at`。停止フラグとライセンスの列の `content_revs` は、範囲の値として残した |
| `loans` と `entitlements` | `loans` が正本。期限は `licence_entries.valid_until` だけ（[ADR-0048](../decisions/0048-loans-separate-and-erasable.md)） |
| `release_schedule` と `editions.release_at` | `release_schedules` が正本。追記だけ |
| `withdrawal_approvals` と `approval` | `approvals` の 1 つ |
| ラップした部分鍵 | 署名したマニフェストの中だけ |
| `store_link` | `rights` の別のスキーマ・役割・鍵。緊急の読み取りから外す |
| 締めの順 | `metering` を先に確定する（[ADR-0061](../decisions/0061-close-order-across-clusters.md)） |
| `reader_shard` | `reading` のすべての読者の行と、`metering` の 5 つの表 |
| 単数と複数 | 複数 |

### ほかに変えた名前

| 前 | 後 | 理由 |
| --- | --- | --- |
| `reader_sync`、`reading_state` | `reader_sync_states`、`reading_states` | 複数に揃えた |
| `operator_case`、`operator_grant`、`audit_entry`、`author_sensitive_change`、`reconciliation_run`、`rollout` | それぞれの複数形 | 同上 |
| `text_ledger`、`edition_accessibility` | `text_ledger_entries`、`edition_accessibility_reports` | 同上 |
| `recovery_requests` | `author_recovery_requests` | 読者のアカウントの回復と取り違えない |
| `cipher_sha256` | `part_sha256` | 試し読みの部分は暗号文ではない |
| `sample_bps`、`rate_bps` | `sample_bp`、`rate_bp` | 万分率の列の終わりを揃えた |

### 直した食い違い

- 落とした文字の理由コード：2 つの文書が互いに相手を正本としていた。[book-package-and-conversion.md](book-package-and-conversion.md) の 4.2 節を正とし、[position-model.md](position-model.md) の名前を合わせた。
- 記録を消した後に大阪へ切り替わると、つながっていなかった端末が古い記録を送り戻す穴があった。`reader_sync_states.erased_epoch` で塞いだ。
- 監視用会員の「支払いから除く」印を月の行から会員の行へ移した。
- 消す操作の表（DT-ERASE）に、終わった貸し出しの行を追加した。
- 本人あての月のコピーを `rights` の `outbox` に通すと、緊急の読み取りで読んだ量が見える。締めの作業がキューへ直接送る形にした。

### 残したもの

「（案）」と書いた保持期間と、本文の重なりの印の間引きは暫定値である。[data-model.md](data-model.md) の 9 節に集めた。

## 2026-12-23：読者のアカウントの領域

受け持つ文書のなかった、読者のサインインと回復を [reader-accounts.md](reader-accounts.md) に書いた（DOC-083）。Auth0 の題材との違いだけを書いてある。

| 決めたこと | 置き場所 |
| --- | --- |
| 部品 `account-service` を追加した。回復した人に、買った本はすぐ、メモとお金は 72 時間（案）待って渡す | [ADR-0082](../decisions/0082-reader-sign-in-and-staged-recovery.md) |
| 1 台の端末の読者は 1 人。サインアウトで本と記録を消す。回復待ちの間だけ、仮の枠を 1 つ使える | [ADR-0083](../decisions/0083-one-reader-per-device-and-temporary-slot.md) |
| 表を 8 つ足した（`rights` のスキーマ `signin`）。サーバーの表は 96 種類になった | [data-model/reader-accounts.md](data-model/reader-accounts.md) |

ほかの領域と合わせたこと：

- 端末の枠：「外す・なくしたはいつでもできる」「10 台を超えない」と、回復待ちがぶつかった。待ちの間は外せないことにし、満杯の人のために仮の枠を追加した（DT-REGDEV の R12〜R14、ADR-0046）。
- 争いのロックは、前からあった DT-LIC の C3（`account_locked`）に適用した。新しいライセンスは出ない。
- 運用者の表に O14 を足した。
- `account-service` の 3 台は、費用の表にまだ入れていない（[infrastructure-and-capacity.md](infrastructure-and-capacity.md) の 4.2 節）。

残したもの：子どもの回復（L12）、保持期間（L9）、待ちとサインアウトの既定（P22・P23）、費用の計算のやり直し。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「どの端末で開いても、最後に読んだ所から続けられる。遅れて届いた記録で前に戻らない。書いたメモは、何も知らせずに消えない」である。この約束がどの順番で壊れるかだけを探して、同期、消す操作、切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

位置をページの番号ではなく文字の場所で持つこと、「最後」と「いちばん先」を分けること、受け取った時刻から経過時間を引くことは、正しかった。穴は、その前提がなくなる場面にあった。再起動すると経過時間が切れ、大阪へ切り替えると番号が戻り、記録を消すと比べる相手がなくなる。文書のままだと、約束が壊れる順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 最後に読んだ所ではなく、前に読んだ所が開く（DOC-252） | 時計の進んだ電子ペーパーで読む（つながらない）→ スマートフォンで読む → 電子ペーパーを再起動する → つながる：古い記録が「今」になる。時計が遅れていると、電子ペーパーで最後に読んだ所が負ける | 端末の時計を使わない。記録した時に分かっていたサーバーの時刻を送る。それも分からなければ、時刻を範囲で持ち、本を開いたときに聞く（[library-and-sync.md](library-and-sync.md) の 4.2・4.3・4.5 節、[ADR-0004](../decisions/0004-reading-state-sync.md)、[ADR-0039](../decisions/0039-position-records-and-reread-rounds.md)） |
| 自分の前の本文が「別の端末で書いたメモ」になる。消したメモの戻り方が、届く順で違う（DOC-253） | スマートフォンでメモを 2 回直す → まとめて送る → 電子ペーパーが受け取る。または、1 台が消し、2 台が別々に直す | 値ごとに、書いた操作の ID を持つ。操作は、画面に出ていた値のうち、置き換えるものを名指しする（同 5.2 節、[ADR-0041](../decisions/0041-annotation-merge-by-base-revision.md)） |
| 大阪への切り替え後、書いた本文が消える（DOC-254） | 電子ペーパーの修正をタブレットが受け取り、続けて直す → それが大阪にコピーされる前に切り替わり、`rev` が戻る → 3 台が再送する：見ていない本文を見たものとして上書きする | 番号を比べない。上の名指しだけで決める（同上） |
| 直した本文が、切り替え後に前へ戻る（DOC-255） | スマートフォンで直して送る → 電源を 1 日切る → 大阪へ切り替わる（その修正はコピーされていない）→ つながる：24 時間で捨てた後なので、再送できない | 受け付けから 24 時間たち、その後に同じ `sync_epoch` の応答を受けるまで、端末内に残す（同 6.2 節、[ADR-0040](../decisions/0040-state-based-sync-with-per-reader-sequence.md)） |
| 最後に読んだ端末まで、前の位置へ動く（DOC-256） | スマートフォンで読んで送る → 大阪へ切り替わる → 本を開く → その後で、記録の再送が終わる | 再送が終わるまでは、端末内の位置を出す（同 4.5 節の O1） |
| 同期を入れ直すと、新しい本文が古い本文に押しのけられ、消したメモが戻る（DOC-257） | 電子ペーパーの同期を切る → スマートフォンでメモを直す（または消す）→ 電子ペーパーの同期を入れる：端末内のすべてのメモを新しい操作として送る | 切っている間の変更だけを、その時の時刻と名指しのまま送る（同 6.4 節） |
| 消した記録が戻る（DOC-258） | 1 冊の記録を消す → つながっていなかった端末が、その本の前の位置を送る。または、すべての記録を消す → 大阪にコピーされる前に切り替わる | 1 冊には、消した時刻の印を 180 日（仮。L9）残す（同 6.2 節の Z6）。切り替え後は、終わった依頼をもう一度行う（[disaster-recovery.md](../runbooks/disaster-recovery.md) の 5） |
| 残すと選んだメモが消える（DOC-259） | 電子ペーパーでメモを書く（つながらない）→ スマートフォンで「すべての記録」を消す。メモは残すほうを選ぶ → 電子ペーパーがつながる：未送信のメモも消す | 消すのは、求めた時刻より前の位置だけにする。メモは「メモも消す」を選んだときだけ消す（同 6.2 節の Z4、[privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md) の 4.2 節） |

- **聞くのは、本当に分からない時だけになる。** 記録した時のサーバーの時刻を一緒に書いておくと、聞く順番は、162 通りのうち 30 から 6 に減った。それでも残るのは、再起動してから 1 度も同期せずに読み、送る前にもう一度再起動した場合である。
- **採らなかった案**：
  - 端末の時計とサーバーの時刻の差を、つながった時に測って使う。その時に OS が時計を直すと、差が変わり、同じ壊れ方をした。
  - 時刻が分からない記録を、いちばん早い時刻で比べるだけにする。聞かないので、最後に読んだ所が開かない順番が残った（162 通りのうち 4）。
  - `rev` を `sync_epoch` と組にして比べる。3 台で直すと、まだ本文が消えた。
  - 自分の端末の変更は、ぶつかりに数えない。条件を 3 つ足せば切り替えのない場合は成り立ったが、切り替え後に壊れた。
  - `alternates` から 1 つを選ぶ操作を、「ほかを消す」とする。2 台で別々に選ぶと、本文のないメモができた。
- あわせて、表に行のなかった場面を追加した。ないメモを消す、消したメモや今あるメモに「追加する」が届く（DT-ANNOT の A3・A12・A13）。1 冊だけを取り直したときに、端末にだけあるメモは「最近消したメモ」へ移す（library-and-sync.md の 6.3 節）。
- **残る制限**：
  - 1 台で 2 回以上直したメモを、別の端末で消すと、残る本文の数が、届く順で変わることがある。本文は失われない。
  - 大阪への切り替えで失われた数分の間に、1 台が直し、もう 1 台がそれを見て消したメモは、戻ることがある。

文字の大きさの違う 2 台で、続きの位置を決めるモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、4 台以上の端末、改訂の前と後の内容を別の端末で読んでいる場合、読み返しの回、色と本文を 1 回で直す操作、10 個を超える `alternates`、1 つの応答が 500 行で分かれる途中の失敗、90 日と 180 日の掃除である。

## 2026-12-24：乗っ取られたアカウントを返す順番の見直し

「これは私ではない」で止めたアカウントを、本人に返す手順を、6 つの題材（Airbnb、App Store、Coinbase、Gmail、Kindle、メルカリ）でまとめて見直した。読者のアカウントと、作者のアカウントの両方で壊れた（DOC-447）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 読者：入り込んだ人がロックを外す | コードを作り直し、メールアドレスを変える → 本人が「これは私ではない」を押す → 入り込んだ人が、新しいコードとアドレスで強い回復をする → ロックが外れ、位置もメモも読まれる | ロックを外せるのは、ロックが付く 72 時間より前からあって、今も使える手段だけ。それがない人のロックと、30 日に 2 回目のロックは、担当が外す（[reader-accounts.md](reader-accounts.md) の 6.3 節） |
| 読者：本人が外した後に、また入られる | パスキーを追加する → 本人がロックを付け、前からのパスキーで外す → 追加されたパスキーで、また入る | 残すものを選んでから、最後に外す（同） |
| 作者：止めた操作を、誰が開けるかが決まっていない | 作者が「これは私ではない」を押し、T1〜T6 が止まる → 運用者の操作の表（DT-OPS）に、開ける行がない。パスキーで開ける作りにすると、入り込んだ人が、追加したパスキーで開く | 担当が、本人を確認し、残すものを一緒に見直してから開ける（DT-OPS の O15、[ADR-0073](../decisions/0073-author-account-takeover.md)） |
| 作者：押した後に、振り込みが送られる | 口座が変わって 7 日が過ぎる → 振り込みの指図を作る → 作者が「これは私ではない」を押す → 指図を送る | 送る直前に、止める印と口座をもう一度見る（同） |

- **修正はどれも必要だった。** 担当が開けるだけでは、追加されたパスキーと担当者が残った。開けた後に消すと、その間に入られた。最近のものだけを消すと、前から入られていた時に残った。
- **端末は自動では外さない。** 入り込んだ人が登録した端末も、本人が「なくした」にするまで残る。本人の端末を外すと、端末内の本が消えるためである。
- **引き受けるもの**：作者は、担当が確認し終えるまで、本の修正も値段の変更もできない。販売は続く。

起こりうる順番は、使い捨てのモデルですべて試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：ロックや退会をまたぐ、書きかけのリクエストの見直し

この題材では、ロック中も、本人と入り込んだ人の 2 人ともサインインしたままにする。その間に書かれたものが、ロックが外れた後に何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| ロックの前に許可された番号で、ロックが外れた後に端末が登録される（DOC-561） | 入り込んだ人が電子ペーパーの番号を許可する → 本人がロックをかける → 本人が見直す → ロックが外れる → 端末が番号を使う | ロックを付ける時に、許可した番号も取り消す。ロック中は、新しい番号を許可しない（[reader-accounts.md](reader-accounts.md) の 6.3 節） |
| 選ばなかったパスキーが、ロックが外れた後に使える（DOC-566） | 入り込んだ人が、新しいパスキーを依頼する（ロックはまだない）→ 本人がロックをかける → 本人が一覧を見る → パスキーが書かれる → 選ばなかった物を外し、ロックを外す | 書く時に、ロックとセッションの両方を見る。外すのは、表示した一覧の残りではなく、その時に生きている、選ばれていない物のすべて（同 6.3 節） |

- **片方を見るだけでは、足りなかった。** ロックだけを見ると、ロックが外れた後に届いたものを通す。セッションだけを見て、表示した一覧の残りだけを外すと、一覧を見ている間に書かれたものが残る。
- **支払いの手段は、決済側にある。** 同じトランザクションでは書けないので、追加した結果を受けた時に見て、合わなければ外す。
- **引き受けるもの**：ロックの直前に許可した番号は、本人のものでも入れ直しになる。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：前のアドレスの見直し

重要な変更は、今と前のメールに通知していた。「前のメール」がどれを指すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 本人に通知が届かず、戻る経路もなくなる（DOC-577） | 入り込んだ者がメールを変える → もう一度変える → 「前のメール」が、入り込んだ者の 1 つ目のアドレスになる → 本人は、通知も、V1 のコードも受けられない | 30 日以内に変えたアドレスを、すべて残す（[reader-accounts.md](reader-accounts.md) の 5 節と 6.1 節） |

- **1 つだけ残す案は、どちらを選んでも足りなかった。** 最後の 1 つだと、続けて 2 回替えられた時に、本人のアドレスが残らない。最初の 1 つだと、本人が自分で替えた後に、ほかの人に替えられた時に残らない。
- **すべて残すだけでも、足りなかった。** 見直しの後も、入り込んだ者のアドレスが「前のアドレス」として残り、通知にも、本人確認にも使えた。見直しで残さなかったものは、ここからも消す。
- **決めずに残したもの**：退会の待ち（DOC-573）は、同じ日に PM が決めた（この文書の最後の節）。
- **引き受けるもの**：変えたアドレスを暗号化して 30 日持つ。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：退会の待ち

退会は、求めるとすぐに消えた。入り込んだ人が求めると、本人は買った本をすべて失った（DOC-573）。PM が、始める前に 7 日待つことに決めた（[reader-accounts.md](reader-accounts.md) の 5 節）。始まった後の復元は作らない。

- **案に追加したこと**：
  - 「これは私ではない」は、いまあるロック（`takeover_lock`）につなぐ。ロック中は始めず、ロックを外す前の見直しで、待っている求めも表示する。待つだけだと、ロックを外した直後に消えた。
  - 前の日の通知を送れていない間は、始めない。
  - リージョンを切り替えた後は、前の日の通知を再送する。取り消した直後に東京を失うと、取り消しが大阪に届かず、何も知らせずに消えた。「すべてを消す」の 24 時間の待ちにも同じ抜けがあったので、あわせて直した。
  - 読み放題の会員は、求めた時に次の会費を止める。待つ間に更新の日が来ると、やめると決めた人から会費を取ることになるためである。
  - 退会を作る Story がなかったので、`account-closing` を追加した。
- **残る制限**：端末も、今と前のメールも 7 日見ない人は、気づけない。
- **引き受けるもの**：本当に退会したい人も、7 日待つ。読書の記録だけなら、待つ間に「すべてを消す」で先に消せる。

起こりうる順番は、GitHub・Notion と共通の使い捨てのモデルですべて試した。止めている間は始めず、外す前に求めを見直す形は、621 通りで壊れなかった。見直さない形は、803 通りのうち 116 で壊れた。切り替えの直前の取り消しは、通知し直さないと 33 通りのうち 3 で壊れ、通知し直すと 37 通りで壊れなかった。会費の止め方は、モデルに入れていない。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-586、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消した回復がそのまま進んで終わる | 回復が始まる → 読者が前のパスキーで取り消す → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、依頼した側が入る | もう一度通知し、待ち（7 日か 72 時間）を数え直す |
| 作者が止めた口座へ、振り込まれる | 待ちが終わる → 作者が「これは私ではない」を押す → 東京が止まり、大阪に届かない → 大阪が振り込む | 直近 30 日の変更をもう一度通知し、7 日を数え直す |
| 担当が止めた読者や作者が、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを再開する → 本を買い、値段を変える | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを適用する |
| 「なくした」にした端末が戻ったことを誰も知らない | 読者が端末を「なくした」にする → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を通知し、もう一度確認してもらう |

- **進んでいる待ちだけをやり直すのでは、足りなかった。** 待ちが終わった直後に止めた分も失われる。もう終わった待ちも、直近 30 日の分はやり直す。
- **した順にすべてやり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを適用する。
- **乗っ取りの疑いで読者に付けたロックは、最後の決定だけでも足りなかった**（DOC-591）。止める → 見直して、追加されたパスキーを外す → 解く → 東京が止まる、の順で、外したパスキーが大阪で戻り、また入られる。解いた後でも、もう一度止めて見直す。最後の決定だけを適用する形は 27 通りのうち 8 で壊れ、直した形は 19 通りで壊れなかった。
- **残る制限**
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 通知してから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）→ 2026-12-26 に決めた。この題材は通知のままにする。別の記録を置くのは、人のデータを組織で分け合う 6 つの題材だけである（[Slack の ADR-0036](../../../slack/docs/decisions/0036-narrowing-journal-for-osaka.md)）。
- **引き受けるもの**：計画外の切り替え後、弱い回復と、口座を変えた作者への振り込みが、最長 7 日延びる。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。止めた口座への支払いは 22 通りのうち 3 で壊れ、直した形は 43 通りで壊れなかった。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。回復待ちは、削除の待ちと同じ形なので、別には試していない。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
