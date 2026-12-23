# Design log: Dropbox

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-09：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも E1〜E13 の PoC・試験で覆りうる。その後の領域の工程と統合の工程での変更は、下の「統合」の節にある。

- **分割**：内容で区切る（ギアのハッシュの分割、最小 1 MiB・平均 4 MiB・最大 16 MiB）。固定の 4 MiB より実装は増えるが、途中への挿入・削除のある大きなファイル（動画の編集の素材、仮想のディスク、データベースのファイル）で送る量が減る（[ADR-0002](../decisions/0002-chunking-and-block-addressing.md)）。
- **重複排除**：テナントの中だけ。テナントをまたぐと、保存の量は減るが、他人のファイルの有無が漏れる（[ADR-0003](../decisions/0003-dedupe-scope-and-privacy.md)）。
- **ファイルの上限**：2 TiB（本家と同じ）。
- **LAN 同期**：MVP では持たない。端末どうしの認証と鍵、チームのネットワークの方針、File Provider との両立を設計する必要があり、まずサーバーとの同期の正しさを確かめる。E14 で扱う（本家は macOS の File Provider 版で使えないとしている。[LAN sync overview](https://help.dropbox.com/sync/lan-sync-overview)、2026-10-09 に確認）。
- **検索の範囲**：MVP は名前（すべてのプラン）と本文（チームのプラン：テキスト、PDF の文字の層、Office の文書）。画像と走査した PDF の日本語の OCR は E15 へ延ばす。精度と費用を測ってから決める（search の領域で ADR にする）。
- **オンラインのみのファイル**：macOS は File Provider（replicated の拡張）、Windows は Cloud Files API に従う。カーネルの拡張は作らない。既定は「新しい端末ではオンラインのみ」で、利用者が「オフラインで使う」を選ぶ（file-system-integration の領域で ADR にする）。
- **選択型の同期**：フォルダーの単位で手元に置かないことを選べる。オンラインのみのファイルと両立し、手元に置かないフォルダーは木にも出さない（sync-engine の領域）。
- **競合のコピーの名前**：`<名前> (<端末の名前> の競合コピー <YYYY-MM-DD>).<拡張子>`。英語の設定では `<name> (conflicted copy from <device> <YYYY-MM-DD>).<ext>`。本家は利用者の名前を入れるが、本システムは端末の名前を入れる（同じ人の 2 台の衝突が多いため）。文言は法務の L10 の後に確定する（[ADR-0006](../decisions/0006-sync-conflict-model.md)）。
- **共有リンク**：閲覧だけ（編集のリンクは持たない）。パスワード・期限・ダウンロードの禁止は有料のプラン（本家の可否のプランは [Link expiration and passwords](https://help.dropbox.com/share/link-expiration) で確かめた。2026-10-09）。チームの方針で「チームの中だけ」「パスワードを必須」を強制できる（shared-links の領域）。
- **バージョンの保持の期間**：本家と同じ区分の既定（無料・個人の有料 30 日、チームの標準 180 日、チームの上位 365 日）。約束の文言は法務の L6・L8 の後（versions-and-recovery の領域）。
- **カメラのアップロード**：写真のライブラリの新しい項目を、OS の写真の ID と内容のハッシュで重ねずに上げる。元の形式（HEIC など）のまま上げ、変換はプレビューだけで行う（mobile-and-camera-upload の領域）。
- **端末への合図**：WebSocket で「名前空間の番号が進んだ」だけを送る。WebSocket が使えない環境では 60 秒ごとの確かめと long-poll に落とす（api-and-webhooks の領域）。
- **暗号化**：S3 は SSE-KMS とバケットキー。顧客の鍵（BYOK）とエンドツーエンドの暗号化は MVP の後（E16）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

## 2026-10-09：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。最初の設計の ADR は直接直し、決定を覆したところに日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **削除の条件**：ファイルの削除は `base_rev` と `base_node_ver`、フォルダーの削除は `base_node_ver` と `base_seq`（その後に子孫が変われば 409 `subtree_changed`）。[ADR-0006](../decisions/0006-sync-conflict-model.md) を [ADR-0021](../decisions/0021-committer-operations-and-conditions.md) に揃えた。
- **ジャーナル**（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) の注記）：
  - `op` に利用者に返さない `purge` を足した。
  - 列に `node_ver`・`deleted_reason`・`moved_to_ns`・`moved_to_seq`・`moved_from_ns`・`subtree_listing`・`batch_id`・`job_id` を足した。
  - `epoch` は全体の 1 つの値（`platform_state`）で、DR の切り替えと運用者の DB の時点への戻しでだけ上げる。利用者の復元と巻き戻しでは上げない。
  - 保持は、カーソルの最後の利用から 90 日と、日の分割の 92 日。`floor_seq` は特別な場合（テナントの削除、名前空間の作り直し、手での修復）だけに上げる。
- **macOS の手元の変化**：File Provider の拡張の呼び出しだけを使い、FSEvents は使わない（[ADR-0015](../decisions/0015-local-change-observation-and-move-detection.md)）。1.3 節 A、[intent.md](../intent.md)、[roadmap.md](../roadmap.md)（`fs-watcher-macos` を `fs-observer-macos` に）を直した。
- **commit が受けるブロック**：索引で `live` なだけでは受けず、`have`・`copy`・`granted` のどれかに限る。ハッシュを知るだけで他人の中身を得る穴を塞ぐ（[ADR-0018](../decisions/0018-upload-sessions-and-block-grants.md)。[ADR-0007](../decisions/0007-block-storage-layout-on-s3.md) の注記）。
- **プレビューの隔離**：サムネイルの p95 2 秒と隔離の意図を両方満たす 1 つの形にした（[ADR-0032](../decisions/0032-sandboxed-preview-pipeline.md)・[ADR-0047](../decisions/0047-accounts-network-ingress-and-service-placement.md) の注記、[security.md](security.md) の 3.4 節、[infrastructure.md](infrastructure.md) の 2.1 節）。
  - タスクの SQS の権限は、自分のジョブの待ち行列の受信・削除・見えない時間の変更と、結果の待ち行列 `sandbox-results` への送信だけ。S3・DB・KMS の権限は持たない。
  - タスクは 50 ジョブか 10 分で入れ替える。新しいタスクが受け始めてから古いタスクを止め、20% の余裕の台数を持つ。
  - 出力の検査と作り直しは sandbox の中の監督が行う。オーケストレーターは大きさ・種類・SHA-256 だけを確かめる。
- **ハッシュの照合を逃れる申告**：違法なコンテンツのハッシュの照合は、クライアントの申告の `content_sha256` を使わない。`content-scanner` が sandbox の中で検証済みのブロックをつないで計算した `verified_sha256` を使う。申告と違えば `integrity_mismatch` にし、範囲に入る経路では検査の前に配らない（[ADR-0046](../decisions/0046-content-scanning-framework.md) の注記）。範囲（L1・L2）は法務の確認待ちのまま。
- **マウントのノード**：`nodes.kind`（`file`・`folder`・`mount`）と `mount_ns_id` を、[metadata-and-journal.md](metadata-and-journal.md) のデータモデルに足した（[ADR-0024](../decisions/0024-shared-folder-mounts-and-grants.md)）。
- **`incoming` のキー**：`u/<upload_id>/<n>` のまま、`upload_id` を 128 ビットの乱数にして接頭辞の偏りを避ける（[ADR-0007](../decisions/0007-block-storage-layout-on-s3.md)、[capacity.md](capacity.md) の 4.1 節、[block-storage.md](block-storage.md) の 4.2 節）。
- **サーバーで組み立てるダウンロード**：フォルダーの ZIP（E7 の `web-download`、共有リンク）と 1 つの URL のダウンロードは、Worker の `export-builder` が S3 から S3 の `exports` へ組み立て、`content.<brand>usercontent.<domain>/x/...` の署名つき URL で返す。10,000 ファイル・20 GiB まで。要求を受けるサービスは中身を通さない（[ADR-0054](../decisions/0054-server-assembled-downloads.md)。[ADR-0001](../decisions/0001-platform-and-stack.md)・[ADR-0038](../decisions/0038-public-api-shape-and-change-feeds.md) の注記）。
- **DR の後の取り直し**：「失った commit を見た端末だけ」に絞る改良は採らず、テックリードの判断に残した。失った commit を自分で確定した端末は、カーソルの位置が切り替えの番号以下でも Synced を失った `rev` へ進めており、取り直しをしないと手元の中身を古い中身で置き換えうるため（[capacity.md](capacity.md) の 3.3 節）。それまでは全端末の取り直しを 2 時間の窓に散らす（[ADR-0051](../decisions/0051-load-shaping-uploads-signals-and-reconnects.md)）。
- **本家との意図した違い**：1.4 節に、共有リンクの `members`、Webhook 専用の秘密、Webhook の 24 時間の再試行、すべてのアプリの PKCE、サポートの外の OS での読み出しだけ、巻き戻しのプラン、管理者のアクセスの形（法務の L7 の確認待ち）を足した。
- **署名つき URL の期限**：PUT の 15 分がモバイルの背景の送信に足りるかは持ち越し（`mobile-background-upload-poc`。[ADR-0007](../decisions/0007-block-storage-layout-on-s3.md) の 1 の手順）。
- **費用と規模**：S1 の前提（アカウント 50 万、物理 13 PB、配信 3.9 PB/月）は README・capacity・infrastructure・ADR で同じ。本番の月の費用は約 79 万 USD で、保存と配信が 89%。保存の約 32 USD/TB は 2.1 節の仮の予算（30〜45 USD）の中にある（2.1 節に書き足した）。CRR の RTC の SLA は転送の既定の割り当て 1 Gbps を超える間は当たらないので、引き上げを E1 で申請する（[capacity.md](capacity.md) の 4.1 節）。
- **名前の揃え**：
  - 共有リンクのトークンの接頭辞を `<brand>_sl_` にした（他の `<brand>_at_`・`<brand>_rt_`・`<brand>_whsec_`・`<brand>_inv_`・`<brand>_scim_` と同じ形）。
  - 照合の結果の表を `integrity_audit_runs` にした（block-storage の `blocks_audit_runs` を直した）。ログでブロックを指す `block_id` を `blocks` の列に足した。
  - プランの保持の期間の表を `tenant_retention_settings` にした（versions-and-recovery の `retention_policies` が、security のデータの種類ごとの `retention_policies` と名前がぶつかっていた）。
  - `epoch` は `namespaces` の列にせず、`platform_state` に持つ。
- **数値の揃え**：
  - 消しすぎの止めは「5 分の窓で 1,000 ファイルか木の 10%」（[ADR-0006](../decisions/0006-sync-conflict-model.md)・[security.md](security.md)・[runbooks/README.md](../runbooks/README.md) を [sync-engine.md](sync-engine.md) の 10 節に揃えた）。
  - NFR-010 の取り直しの理由は「期限切れ・`floor_seq` より古い・`epoch`」で、載せた名前空間の変更では取り直しにしない。
  - 名前空間をまたぐバッチは 2,000 ノードずつ（capacity を直した）。
  - DR の中身の確かめの量は 40 万〜160 万個・数十秒〜2 分（infrastructure を直した）。
  - commit は冪等のキーを持たない（infrastructure の 6.2 節の「冪等」を直した）。
- **検証の工程での直し（2026-10-09）**：公式の資料を取得し直して、次を確かめ・直した。
  - 本家のファイルの上限は 2,199,019,061,248 バイト（2 TiB より 4 MiB 少ない）。
  - LAN 同期は暗号化した HTTPS の直接の接続で中身だけを送り、File Provider 版の macOS では使えない。
  - Webhook は 10 分に 35 回を超える失敗かつ失敗の率 4.5% 超で止まる。
  - 共有リンクのパスワード・期限・ダウンロードの禁止の可否のプラン（7 つ）を確かめた（「一部だけ確かめた」を外した）。
  - Rewind は Basic で使えず、チームは既定で管理者だけ。
  - S3 の RTC は 99.9% を 15 分以内に写し、1 Gbps の割り当てを超える間は SLA の外。
  - Intelligent-Tiering は 128 KB 未満を監視せず、常に高頻度の層に置く。
  - CopyObject は 2025-10-29 から `If-None-Match` を受ける（block-storage の未検証を外した）。
  - CloudFront の OAC は SSE-KMS のオブジェクトを読める（鍵の方針で配信に復号を許す）。
  - Aurora PostgreSQL 17.5 以降のクラスタの上限は 256 TiB、表は 32 TiB。
  - Cloud Files API は Windows 10 1709 から、`cldflt.sys` は NTFS だけ、取り出しの方針は「アプリと提供者の大きいほう」。
  - 情報流通プラットフォーム対処法は 2025-04-01 の施行、電気通信事業法の外部送信規律は 2023-06-16 の施行（法務の論点の前提として [intent.md](../intent.md) の出典に足した。結論は出さない）。
  - 事前署名の URL でチェックサムの指定を強制できるかは、AWS の公式の資料で確かめられなかった（**未検証**のまま `presigned-upload-poc`）。
  - 本家のフォルダーの ZIP の上限（20 GB か 250 GB、10,000 ファイル）は公式のページを取得できず**未検証**。
- **品質と運用**：
  - 各領域の文書の「quality.md・runbooks・data-model への項目」を反映した。
  - [quality.md](../quality.md) に Epic ごとの決定表と性質の一覧（2.2.2 節）、漏れの経路の表の行、DR の訓練の合格基準、互換と端末の群れの試験を足した。
  - runbooks の手順を、作ったもの（[incident-response.md](../runbooks/incident-response.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[mass-change-response.md](../runbooks/mass-change-response.md)）と計画のものに分けて一覧にした。
  - 表と置き場所の索引は [data-model.md](data-model.md)。
- **数値の正本**：
  - SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。
  - 上限は各 ADR と runbooks の 2 節。
  - 保持の期間は [security.md](security.md) の 8.1 節と `retention_policies`。
  - 負荷と費用のモデルは [capacity.md](capacity.md)、単価は [infrastructure.md](infrastructure.md) の 10 節。
  - 表と置き場所は [data-model.md](data-model.md)。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-09：データモデル

データモデルの完全版を [data-model.md](data-model.md) と [data-model/](data-model/) に作り、形（表・列・キー・索引・分割・保持）の正本をそこへ移した。領域の文書の「data-model への項目」は提案の記録として残す。名前・列・置き場所の決まっていなかったところは、推奨の案で決めた（[data-model.md](data-model.md) の 7 節の D-1〜D-27）。ADR の決定は変えていない。主なものは次のとおり。

- **スキーマ**：`public`（名前空間の表、テナントの表、RLS の外の登録簿）、`auth`（Better Auth と端末）、`maint`（保守、SLI、照合、テナントの消去の進み）の 3 つ（D-1・D-13）。
- **ノードの種類**：正本は `nodes.kind`。`is_folder` は生成の列にし、ジャーナルと置き場所のバージョンにも `kind`・`mount_ns_id` を持つ。`ns_mounts` は `nodes` のビュー（D-2・D-3。前の索引で持ち越していた 2 つを解いた）。
- **`name_key_next` の埋め**：ジャーナルに載せない。`committer_maint` のロールがこの列だけを書く。ぶつかる名前の解き方は普通の commit で載せる（D-4。[delivery.md](delivery.md) の 6.3 節の持ち越しを解いた）。
- **`node_versions` の分割**：月ではなく `ns_id` のハッシュで 64（今のバージョンが期限で消えないため。D-5）。
- **足した表**：`outbox`（D-10）、`export_jobs`（`files/export/status` のため。D-11）、`block_packs`（S2 の詰め直しの判定。D-12）。Better Auth の表の名前を `external_identities`・`verifications`・`passkeys` に決めた。
- **ジャーナルの列**：`on_behalf_of` を足した（管理者のアクセス。D-9）。
- **テナントをまたぐ読み出しの関数**：ログインの入口のドメインの解決 `auth_resolve_domain()`（ADR-0004 の「メールアドレスからアカウントの解決」に含める）、共有の招待の受け入れの `ns_invite_resolve()`（X5 に含める）、受け手のテナントへの通知の行の作成（X3 に含める）を決めた（D-20〜D-22）。ADR-0004 の一覧に 2026-10-09 の注記として足した（経路は増やしていない）。
- **S2 のディレクトリのクラスタ**：ADR-0049 の一覧に加えて、`oauth_*`・`webhook_deliveries`・`abuse_reports`・`plan_features`・`retention_policies`・`tenants` を置く（D-23）。
- **名前の揃え**：グループは入れ子にしない（namespaces-and-sharing を直した。D-17）。共有フォルダーの招待のトークンも `<brand>_inv_`（D-18）。端末の列は `client_version`（desktop-client を直した。D-19）。テナント・名前空間の表の主キーの先頭に `tenant_id`（`locked_subtrees`・`rewind_skips` を直した。D-14）。
- 直した領域の文書の一覧は [data-model.md](data-model.md) の 7 節にある。

持ち越し（法務、計測・PoC・選定・確認で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L10） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない。中身を機械で読む処理（プレビュー、本文の索引、検査、`export-builder`）の範囲は L1、ハッシュの照合の範囲は L2、管理者のアクセスの形は L7 |
| 分割の母数と重複の率 | E2 の前の `chunking-dedupe-poc` |
| 事前署名の URL でのチェックサムの強制、写しの速さと費用、Transfer Acceleration の要否 | E2 の前の `presigned-upload-poc`（**未検証**） |
| モバイルの背景の送信で PUT の URL（15 分）が切れる頻度 | E10 の `mobile-background-upload-poc`。多ければモバイルの背景の URL の期限を延ばす ADR を起票する |
| 1 名前空間の書き込みの上限（1 秒 200 件）、Aurora の writer の大きさ | E3 の前の `namespace-write-throughput-poc` |
| DR の後の取り直しを、失った commit を見た端末だけに絞るか | テックリード。E13 の `dr-reset-slotting` の前に、commit の応答の番号の申告と名前空間ごとの取り直しをシミュレーターで確かめる |
| CRR の転送の割り当て（20 Gbps）、双方向の CRR がループしないこと、`content` のオリジンのフェイルオーバーと SSE-KMS・OAC の組み合わせ | E1 の `s3-buckets-baseline`・`edge-and-waf`（**未検証**） |
| 小さなブロックのパック | S2 の前の `small-block-pack-poc`（[ADR-0020](../decisions/0020-small-block-packing-for-s2.md)） |
| 検索の基盤の大きさ、Kuromoji・ICU の使用、S2 の分け方 | E9 の前の `search-sizing-poc` |
| macOS の File Provider の replicated の拡張の振る舞い、Windows とのプレースホルダーの差 | E5 の前の `placeholder-platform-survey`（**未検証**） |
| sandbox のプロセスの隔離の強さ（Fargate の制約）、ジョブごとの microVM へ移るか | E9 の `preview-sandbox` と E13 の外部のペンテスト（**未検証**） |
| 名前空間をまたぐ移動の間の待ち（最大 30 分）が受け入れられるか | E3 の負荷試験と社内の試用 |
| 層の割合、CloudFront の個別の価格 | E13 の `cost-baseline` |
| 巻き戻しをすべてのプランに出すか（本家は Basic で使えない） | PM（価格と合わせて） |
| S2 のテナントの移し方 | S2 の着手の前に別の ADR |
| データモデルの持ち越し（`node_versions` の量、`delivery_samples` の抜き取りの率、抽出したテキストの 90 日の後、`abuse_reports` の連絡先） | [data-model.md](data-model.md) の 9 節。Dev・Ops・法務（L2・L3） |
| 本家の振る舞いで未確認のもの（重複排除の範囲、共有フォルダーの容量の数え方と入れ子、SLA、API のアップロードのセッションの上限、フォルダーの ZIP の上限、内部のジャーナル） | 公式の資料で確かめられなかった。未検証のまま、本システムの値を使う |

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「保存したものは、黙って消えない」である。2 台の端末が、同じファイルやフォルダーを編集し、移し、消す。オフラインのこともある。それでも、保存した中身はどこかに残り、どの端末も同じ木になる。この約束がどの順番で壊れるかだけを探して、文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

文書のままだと、次の 8 つが壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 上げ終わった編集が、端末からも消える（DOC-194） | A が保存して送る → 大阪に写る前に東京が止まり、大阪に切り替わる → A が木を読み直し、手元を編集の前の中身に置き換える | 端末は、失われたものをサーバーに聞いて上げ直す（[sync-engine.md](sync-engine.md) の 7.4 節）。番号が使い直されるので、移動と削除は `epoch` も条件にする（[metadata-and-journal.md](metadata-and-journal.md) の 4.2 節）。カメラの写真と、大阪にないブロックも上げ直せるようにする |
| 置き換える直前に保存したものが消える（DOC-195） | 手元が変わっていないことを確かめる → 人が保存する → 新しい中身を置く | 元のファイルを退避してから比べる。先にあるものを上書きしない（[sync-engine.md](sync-engine.md) の 7.1 節） |
| だれも消していないフォルダーが、ほかの端末から消える（DOC-196） | 走査がフォルダー a を読む → 人が F を b から a へ移す → 走査が b を読み、F は消えたと判断する | 走査で見なかったものは、走査の間のイベントを当て、もう一度そのパスを見てから消す（[file-system-integration.md](file-system-integration.md) の 4.3 節） |
| 決定表に当たる行がなく、同期が止まるか、ファイルが木から消える（DOC-197） | A が X を編集し、B が X を移す。A が F の名前を変え、B が F を消す。A が X を F の `y` へ移し、B も F に `y` を作る | 中身と置き場所を、別々に決定表に当てる。10・11 は、作成と移動のどの組にも当てる。消えたものの戻し方を、消え方ごとに決める（[sync-engine.md](sync-engine.md) の 6.2 節） |
| フォルダーの削除が、だれも見ていないものを巻き込む（DOC-198） | A が F を消して送る → B が、F の外にあった Y を F へ移す。または、A が F を消す → B が足したものを読む → 読んだ後の番号で削除を送る | 外から入ったものと、この端末に出していないものも「中に残っているもの」に数える。条件の番号は、計画した時のものを使う（同上） |
| 確定したファイルのブロックが S3 にない（DOC-199） | `block-verifier` が S3 を確かめる → GC が同じブロックを消す → `block-verifier` が `live` と書く | 確かめる前に `pin_until` を延ばす。週に 1 回の在庫の突き合わせは、直接消さずに GC に任せる（[block-storage.md](block-storage.md) の 4.2・6 節） |
| 復元したフォルダーの中が欠ける（DOC-200） | 期限の処理が、消したフォルダーの中を一部だけ消す → 利用者がフォルダーを復元する | 消し始める前に根へ印を付け、戻せなくする（[versions-and-recovery.md](versions-and-recovery.md) の 4.3 節） |
| 巻き戻しても戻らない。同僚の変更が消える（DOC-201） | フォルダーごと消す → 消す前へ巻き戻す。または、巻き戻しの途中で、同僚が編集する | 見えていないものも比べる。始まりの後の変更と、対象から外した変更は、そのまま残す（同 6.2 節） |

- **穴の多くは、見た時と動く時の間にあった。** 置き換え、走査、フォルダーの削除、ブロックの検証、期限の処理、巻き戻しは、どれも「確かめてから動く」と書いてあった。その間に変わったものを、数えていなかった。
- **「確定した」は、切り替えの後には当てにならない。** 端末は、一度確定したものを、サーバーがずっと覚えている前提で計画していた。
- **採らなかった案**：
  - 切り替えの後、失われたものをいつも新しいファイルとして上げる。中身は残るが、だれともぶつかっていないのに、同じファイルが 2 つ並ぶ。
  - 切り替えの後、一覧にない共有フォルダーの新しいファイルをすべて残す。外された人の手元に、ほかの人のファイルまで残る。この端末が上げたものだけを残す。
  - 失い始めた時刻（`lost_since`）を、最後の切り替えの 1 つだけ持つ。1 回目の切り替えから戻っていない端末の編集が、2 回目の後に消える。
  - 期限の処理が、1,000 件ごとに期限を確かめ直す。一部が消えたフォルダーを、まだ戻せてしまう。

残していた 3 つ（DOC-202〜204）は、2026-12-24 に決めた。途中で見つけた穴も、1 つ直した。木の一覧のほかは、使い捨てのモデルで、文書のままだと壊れ、直すとどの順番でも壊れないことを確かめた。

- **大きなファイルの一覧**：1,024 ブロックを超えるファイルの一覧を、いつ消すかを書いていなかった。一覧もブロックとして置き、ブロックと同じ手順で数えて消す（[block-storage.md](block-storage.md) の 4.4 節）。
- **切り替えの直前に置いたブロック**：一覧の扱いを決める途中で見つけた。端末がブロックを送り、検証が済む → 大阪に写る前に切り替わる → 端末が続きから確定する、の順で、だれも読めないファイルが確定した。切り替えの後は、まだ確定していないアップロードと、テナントをまたぐ移動の写しも確かめる。欠けた一覧は、アップロードのセッションの行から作り直す（[infrastructure.md](infrastructure.md) の 6.4 節）。
- **同期しない項目が残るフォルダー**：手元から消すフォルダーの中に、同期しない項目（長すぎる名前のファイルなど）が残るときの扱いを書いていなかった。フォルダーは、中が空のときだけ消す。残るものは手元に置き、サーバーには作らない（[sync-engine.md](sync-engine.md) の 9.3 節）。
- **木の一覧の 1 ページ**：文書によって 1,000 件と 2,000 件に分かれていた。2,000 件にそろえ、見積もりを直した（[capacity.md](capacity.md) の 3.3 節）。

ここで採らなかった案は、次の 2 つ。

- 一覧を専用のバケットに残し、別の表で数える。ブロックを守る手順を、もう一組作って守り続けることになる。
- 切り替えの後、欠けた一覧を端末に送らせる。Web から上げたファイルは、中身が全部届いていても、一覧がないだけで失われる。

2 台の編集のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、3 台以上の端末、File Provider と Cloud Files の実際の動き、10 分を超えて開いたままのアプリの書き込み、1 時間を超えて止まった後に続きをする GC、途中で止まって続きをする `dr-content-check`、手元に中身のない（オンラインのみの）ファイル、巻き戻しの 1 回の commit の間に重なる 2 つ以上の変更である。

## 2026-12-24：検索の索引の見直し

Notion の検索で、索引の一部だけを書き換えた後に、次の更新が捨てられる穴が見つかった（[Notion の ADR-0023](../../../notion/docs/decisions/0023-search-engine-and-permission-filtering.md) の注記）。同じ形の穴がないかを、名前の索引と本文の索引で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| フォルダーの中だけを検索しても、移す直前に保存したファイルが出ない。移すたびに、中のファイルが本文で見つからなくなる（DOC-309） | ファイルを保存する → indexer が読む → フォルダーを移す → indexer が文書を書く（まだ検索に見えない）→ 子孫の一括の書き換えは、見つけない → 前の祖先のまま残る。本文の文書では、`_source` に本文がないので、祖先だけを書き換えると本文が消える | 子孫を Aurora から一覧し、文書を丸ごと書く。本文は、今のリビジョンのテキストがそろっているときだけ書く（[search.md](search.md) の 6 節、[ADR-0034](../decisions/0034-search-index-and-permission-filter.md)） |
| フォルダーを消すと、似た名前の生きているファイルが、検索に出なくなる（DOC-310） | フォルダーを消す → ジャーナルにはフォルダーの 1 行しかないので、中のファイルの文書は索引に残る → 照会は候補を 400 件までしか引かず、消したファイルで埋まる | フォルダーの削除と復元でも、子孫を一覧して書き直す。見えないファイルには削除の印を書く（同 6 節） |
| 共有フォルダーへ移したファイルが、どの検索にも出ない（DOC-311） | よく使う名前空間（番号が大きい）から、作ったばかりの共有フォルダー（番号が小さい）へ移す → 元の名前空間の削除を、大きい番号で当てる → 移動先の書き込みが「古い」として捨てられる | 文書の ID を `{ns_id}:{node_id}` にする。番号は、名前空間ごとに数えるため（同 4.1・6 節） |
| 消したファイルの本文が、索引に戻る。抽出に失敗すると、もうファイルにない文字で当たり続ける（DOC-312） | ファイルを消す → 文書を消す → 60 秒がたち、OpenSearch が文書の番号を忘れる → 消す前に読んだ、抽出の終わりの書き込みが届く → 文書が戻る。または、保存する → 新しいリビジョンの抽出に失敗する → 前のリビジョンの文字が残る | 文書を消さずに、削除の印を書き、7 日後に消す。抽出に失敗したときも、印を書く（同 6 節） |

- 索引に戻った文書は、検索の結果には出ない。返す前に Aurora で確かめ直すからである。しかし、消したはずの本文が、索引に残り続ける。
- **採らなかった案**：
  - 本文の文書を書くときに、手元にあるテキスト（前のリビジョンのもの）を使う。後から届く今のリビジョンが捨てられる順番があった。`external_gte` にしても残った。
  - 文書をすぐに消す。子孫の書き換えを別の待ち行列で進めると、消した文書が戻る順番があった。
- **残る制限**：フォルダーを移す・消す・戻すたびに、子孫の文書を Aurora と S3 から読み直す。時間と費用は `search-sizing-poc` で測る（**未検証**）。

**後から直した 1 つ**（同じ日。使い捨てのモデルで確かめた）：大阪へ切り替えると、前からあるファイルが検索に出なかった（DOC-334）。索引を大阪へどう写すかを、どの文書も決めていなかった。索引は空で始まるのに、どこまで入れたかの印（`index_checkpoints`）は Aurora と一緒に写るので、「入れ終えた」と読まれる。東京へ戻した時も、東京に残った索引には、大阪の間の変更が入っていないのに、印は「入れ終えた」になっている。どちらの時も、新しい番号の索引で作り直す（[search.md](search.md) の 7 節）。検索を何時間で戻すかは、PM と Ops の判断を待つ（DOC-335）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なり、フォルダーごと名前空間をまたぐ移動の、写す途中である。

## 2026-12-24：Valkey に置いた番号と待ち行列の見直し

Valkey に置いた物は、失ってよい写しのはずだった。しかし、失った時に「何もなかった」と読まれる物が 3 つあった。Valkey の主が替わると、全部ではなく、最後の書き込みだけが消えることがある。その時は、失ったことにも気づけない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 変更が 1 つ、端末に永久に届かない（DOC-368） | 購読の多いフォルダーで変更が起き、末尾の写しに足す → Valkey の主が替わり、その行だけが消える → 次の変更の行を足す → 端末が写しから読む。1 つ前を飛ばして先へ進み、二度と取りに来ない | 行の番号がカーソルの位置から続いているときだけ使う。抜けていれば DB を読む（[capacity.md](capacity.md) の 3.1 節） |
| 保存したファイルが、ほかの端末に最大 1 日届かない（DOC-368） | 変更が起き、最新の番号と合図を流す → Valkey の主が替わり、番号が 1 つ前に戻る。合図も消える → 60 秒ごとの確かめに「変わっていない」と答え続ける | カーソルごとに、10 分に 1 回は DB を読む（同じ節） |
| 「変わった」の知らせがアプリに届かない（DOC-369） | 知らせを待つアカウントを Valkey に置く → Valkey を失う。または、送っている間に同じアカウントがまた変わり、送り終えた時に一緒に消す | 認可の行に番号を 2 つ持つ（[api-and-webhooks.md](api-and-webhooks.md) の 9.4 節） |

- **採らなかった案**：知らせを待つ行を作り、送り終えたら消す。送っている間の変更が、行と一緒に消える順番が残った。

起こりうる順番は、使い捨てのモデルで全部試した。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
