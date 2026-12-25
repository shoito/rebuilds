# Decisions: Kindle

Kindle の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの設計と、領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計、0014 以降は領域の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 組版のコアは Rust で 1 つだけ作り、サーバーは共通の基盤に置く | proposed |
| [0002](0002-position-model.md) | 本の中の位置を、画面ではなく本文の文字で指す | proposed |
| [0003](0003-typesetting-engine.md) | 組版エンジンを自作し、同じ入力から同じ行を作る | proposed |
| [0004](0004-reading-state-sync.md) | 「最後に読んだ所」と「いちばん先」を分けて同期する | proposed |
| [0005](0005-book-package-and-conversion.md) | 入稿を 1 つの中間の形に直し、部分ごとに開けるパッケージで配る | proposed |
| [0006](0006-licence-and-rights-protection.md) | 端末ごとのライセンスで本を開き、買った本に期限を付けない | proposed |
| [0007](0007-revision-and-withdrawal.md) | 売ることを止めても、買った人の本は消さない | proposed |
| [0008](0008-subscription-reading-and-payout.md) | 読み放題は「読んだ標準ページ」で数え、会員ごとの会費を分ける | proposed |
| [0009](0009-fixed-layout-and-manga.md) | 漫画は画像の列として持ち、見開きの組は本側で決める | proposed |
| [0010](0010-epaper-rendering.md) | 電子ペーパーは画面の対応機能の表で扱い、再描画の回数を抑える | proposed |
| [0011](0011-speech-and-accessibility.md) | 作者の読み上げの設定は、読み上げソフトを止めない | proposed |
| [0012](0012-reading-history-privacy.md) | 読書の記録は目的ごとに分け、作者には合計だけを表示する | proposed |
| [0013](0013-agent-boundaries.md) | 取り下げ・支払いの式・鍵・組版の正解を AI エージェントに任せない | proposed |
| [0014](0014-canonical-text-and-block-boundaries.md) | 正本の文字列の作り方と、まとまりの区切りの固定 | proposed |
| [0015](0015-block-identity-and-character-mapping.md) | 段落の ID の引き継ぎと、文字ごとの対応の作り方 | proposed |
| [0016](0016-direct-maps-from-every-live-revision.md) | 過去の各バージョンから最新への対応表を直接作る | proposed |
| [0017](0017-standard-page-boundaries-and-carry-over.md) | 標準ページの境目の決め方と、改訂の前後の対応 | proposed |
| [0018](0018-greedy-line-breaking-with-push-in-first.md) | 改行は行ごとに決め、詰めるほうを先に試す | proposed |
| [0019](0019-ruby-placement-and-overhang.md) | ルビは親文字の中央にそろえ、仮名にだけ掛ける | proposed |
| [0020](0020-provisional-page-and-break-cache.md) | 仮の 1 枚は段落の先頭から行を組み、改ページ位置のキャッシュは位置だけを持つ | proposed |
| [0021](0021-bundled-body-fonts.md) | 本文の書体は、明朝・ゴシック・UD の 3 つを同梱する | proposed |
| [0024](0024-book-ir-and-dropped-text-ledger.md) | Book IR の 2 つの層と、捨てた文字の帳簿 | proposed |
| [0025](0025-conversion-sandbox-and-sealer.md) | 入稿を開く役と、鍵を使う役を分ける | proposed |
| [0026](0026-package-parts-manifest-and-part-keys.md) | 部分ごとの鍵を本の鍵でラップし、改訂で同じ部分を使い回す | proposed |
| [0027](0027-rebuild-rollout-and-device-pickup.md) | 変換の修正を変わるものの種類ごとに広げる | proposed |
| [0029](0029-device-storage-by-recoverability.md) | 端末の保管を、失えないものと作り直せるものに分ける | proposed |
| [0030](0030-reader-session-in-core.md) | 読む画面の状態はコアが持ち、OS の側は絵と入力だけを扱う | proposed |
| [0031](0031-old-app-versions-and-local-books.md) | 古いアプリでも、端末内の本は開ける | proposed |
| [0032](0032-no-browser-reading-in-s1.md) | S1 ではブラウザで本を読めないことにする | proposed |
| [0033](0033-spread-groups-computed-at-conversion.md) | 見開きの組は変換で決め、空きはページとして数えない | proposed |
| [0034](0034-image-variants-and-codecs.md) | 漫画の画像を 4 つの組で事前に作る | proposed |
| [0035](0035-image-prefetch-and-network-behaviour.md) | 漫画の先読みは、組を単位に順位を付けて取る | proposed |
| [0036](0036-display-caps-table-and-unknown-devices.md) | 画面の対応機能の表は署名して配り、知らない端末では控えめに動く | proposed |
| [0037](0037-refresh-plan-and-ghost-budget.md) | 再描画の種類を残像の予算から決める | proposed |
| [0038](0038-epaper-device-admission.md) | 電子ペーパーの機種は、実機のゲートを通ったものだけを「対応」と書く | proposed |
| [0039](0039-position-records-and-reread-rounds.md) | 位置は端末ごとの 2 点で持ち、読み返しの回で区切る | proposed |
| [0040](0040-state-based-sync-with-per-reader-sequence.md) | 差分同期は、読者ごとの番号を各行に付けて行う | proposed |
| [0041](0041-annotation-merge-by-base-revision.md) | メモのぶつかりは「どの状態を見て直したか」で見分ける | proposed |
| [0042](0042-annotation-export-on-device.md) | メモの書き出しは端末で作り、引用の量を設定で決める | proposed |
| [0044](0044-entitlements-separate-from-licences.md) | 権利はサーバーの記録、ライセンスは端末の控えとして分ける | proposed |
| [0045](0045-licence-document-and-signed-stop-notices.md) | ライセンスも停止の通知も、署名した文書で渡す | proposed |
| [0046](0046-device-registration-and-slots.md) | 端末の枠は登録中の端末だけで数え、作り直しを 1 台と見る | proposed |
| [0047](0047-release-judgement-and-trusted-time.md) | 発売はサーバーの 2 か所で判定し、読み放題の期限は進むだけの時刻で見る | proposed |
| [0048](0048-loans-separate-and-erasable.md) | 借りた本は買った権利と別の表に置き、終わった分を消せるようにする | proposed |
| [0049](0049-revision-kind-from-measured-diff.md) | 改訂の種類は、作者の申告と測った差の重いほうで決める | proposed |
| [0050](0050-availability-holds-per-reason.md) | 取り下げは理由ごとの停止フラグで表し、いちばん厳しい印に従う | proposed |
| [0051](0051-withdrawal-approval-wait-and-limits.md) | 買った人に響く操作は、承認・待ち・上限の順に通す | proposed |
| [0052](0052-listing-release-snapshots.md) | 公開は、審査した組のコピーを指す | proposed |
| [0053](0053-rights-grants-and-evidence.md) | 投稿者の権利を、範囲と期間のある記録で持つ | proposed |
| [0054](0054-price-schedule-and-pricing-model.md) | 値段は日時のある表で持ち、決める人を契約の値にする | proposed |
| [0055](0055-sample-package-boundary.md) | 試し読みは標準ページで測り、段落の切れ目で終える | proposed |
| [0057](0057-membership-fee-by-calendar-month.md) | 会費を暦月に日の数で割り当てる | proposed |
| [0058](0058-lifetime-count-at-close.md) | 「生涯で 1 回」は、届いた順でなく締めの時に決める | proposed |
| [0059](0059-common-share-and-unfunded-reading.md) | 共通の分は、読んだ量でなく読んだ会員の数で分ける | proposed |
| [0060](0060-holds-close-and-adjustments.md) | 保留は額を取り分けて持ち、締めた月を書き換えない | proposed |
| [0061](0061-close-order-across-clusters.md) | 締めは `metering` を先に確定し、`rights` の状態を後から進める | proposed |
| [0062](0062-in-book-search-by-scanning.md) | 本の中の検索は、そろえた文字列を端から走査する | proposed |
| [0063](0063-word-boundaries-computed-at-conversion.md) | 語の区切りと読みは変換のときに作り、本に付ける | proposed |
| [0064](0064-dictionary-packs-and-licences.md) | 辞書は種類ごとの別のパックで配り、ライセンスの違うデータを混ぜない | proposed |
| [0065](0065-speech-spans-over-canonical-text.md) | 読み上げの文は、正本の範囲に結び付けた差し替えで作る | proposed |
| [0066](0066-screen-reader-virtual-elements.md) | 読み上げソフトには、段落ごとの見えない要素で本文を渡す | proposed |
| [0067](0067-accessible-text-requests.md) | 購入者への電子データは求めごとの案件で渡す | proposed |
| [0068](0068-reading-stores-and-monthly-pseudonyms.md) | 読書の記録を 4 つの保管に分け、月ごとの乱数の ID でつなぐ | proposed |
| [0069](0069-author-statistics-buckets.md) | 作者の統計は、引き算で少人数に戻せない区切りで出す | proposed |
| [0070](0070-legal-catalogue-and-notices.md) | 法務の値と画面の表示を、欠けたら閉じるマニフェストで持つ | proposed |
| [0071](0071-accounts-and-one-way-paths.md) | AWS のアカウントの分け方と、アカウントをまたぐ経路 | proposed |
| [0072](0072-operator-permissions-and-audit.md) | 運用者の権限と、読書を映さない監査ログ | proposed |
| [0073](0073-author-account-takeover.md) | 作者のアカウントの乗っ取りへの、追加の確認と待ち | proposed |
| [0074](0074-aurora-clusters-by-purpose.md) | 目的ごとに 3 つの Aurora に分ける | proposed |
| [0075](0075-release-surge-prescale-and-admission.md) | 発売の瞬間は、予約数で事前に増やし、待つ人を先に通す | proposed |
| [0076](0076-osaka-standby-and-publish-after-copy.md) | 大阪の待機の形と、コピーがそろってからの公開 | proposed |
| [0077](0077-stage-up-criteria-and-reader-shards.md) | 段階を上げる基準、読者での分割、2 つ目の CDN | proposed |
| [0078](0078-telemetry-types-without-reading.md) | 計測は 6 つの型だけにし、人と本を同じ行に書かない | proposed |
| [0079](0079-independent-watch-and-unverified-state.md) | 別のアカウントの監視と、「確認できていない」の扱い | proposed |
| [0080](0080-ci-gates-by-changed-path.md) | 触れた場所ごとの CI のゲートと、正解の変更の分け方 | proposed |
| [0081](0081-staged-rollout-per-artifact-and-store.md) | 段階的な配布を出すものと店ごとに決める | proposed |
| [0082](0082-reader-sign-in-and-staged-recovery.md) | 読者のサインインを専用部品に置き、回復した人に、買った本はすぐ、メモとお金は 72 時間待って渡す | proposed |
| [0083](0083-one-reader-per-device-and-temporary-slot.md) | 1 台の端末の読者は 1 人とし、サインアウトで本と記録を消す。回復待ちの間だけ、仮の枠を 1 つ使える | proposed |
<!-- adr-index:end -->
