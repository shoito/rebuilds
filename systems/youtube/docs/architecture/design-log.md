# Design log: YouTube

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-10-10：既定案

PM の方針（本家に寄せ、判断が要るところは推奨の既定案で進める）により、最初の設計で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。どれも領域の文書の工程と E1〜E15 の PoC・試験で覆りうる。

- **変換の指揮**：自前（Rust の段のステートマシンと SQS の作業の配り）。MediaConvert・Step Functions に任せない。指揮とラダーは題材の核である（[ADR-0002](../decisions/0002-upload-and-pipeline-orchestration.md)）。
- **ラダー**：動画ごと（per-title）。複雑さの試しの符号化（区間 6 つ）と VMAF の目標で段を決める。場面ごと（per-shot）の最適化は MVP の後（[ADR-0003](../decisions/0003-codecs-and-per-title-ladder.md)）。
- **コーデック**：H.264 と AV1。VP9 は作らない。AV1 は人気のしきい値の後（[ADR-0003](../decisions/0003-codecs-and-per-title-ladder.md)）。
- **CPU と GPU**：VOD は CPU のソフトウェアの符号化（同じビットでの画質を優先）を Spot で。ライブは GPU（NVENC。遅延と密度を優先）（[ADR-0003](../decisions/0003-codecs-and-per-title-ladder.md)）。
- **音声**：AAC-LC 128 kbps（全端末）と HE-AAC 48 kbps（低い段）。Opus は MVP の後。音量の正規化（ラウドネス）は再生の側の値で持つ（transcoding-pipeline の領域）。
- **字幕**：手動の字幕（WebVTT・SRT の読み込み）と、日本語・英語の自動の字幕（VOD だけ）。ASR のエンジンは Adapter の裏で `asr-engine-poc` の後に決める（transcoding-pipeline の領域）。
- **サムネイルとチャプター**：場面の切り替えから自動の候補 3 枚、手動のサムネイル。シークの縮小の画像（スプライトと WebVTT の索引）。チャプターは説明の時刻の行から作る。自動のチャプターは MVP の後（transcoding-pipeline の領域）。
- **パッケージ**：CMAF の fMP4、レンディションごとに 1 つのファイルとバイトの範囲。HLS と DASH を要求の時に作る（[ADR-0004](../decisions/0004-cmaf-packaging-and-drm-scope.md)）。
- **ABR**：Web と Android は自前の ABR。開始は回線の推定（スループット）で、安定してからはバッファの量で決める（バッファに基づく形を主にする）。iOS は AVPlayer に任せ、マニフェストの段の上限で制御する（playback-and-abr の領域）。
- **DRM**：メンバー限定の動画だけ。公開の動画は暗号化しない（[ADR-0004](../decisions/0004-cmaf-packaging-and-drm-scope.md)）。
- **CDN**：S1 は CloudFront。S2 から複数の CDN（[ADR-0005](../decisions/0005-cdn-and-origin-strategy.md)）。
- **ライブ**：RTMPS と SRT、LL-HLS、DVR 12 時間、アーカイブは最後の 12 時間。WHIP と超低遅延は MVP の後（[ADR-0006](../decisions/0006-live-ingest-and-latency.md)）。
- **ライブチャット**：WebSocket の Gateway と Valkey での扇形の配り。大きな配信は 1 秒ごとにまとめて送り、送信の速さの上限（低速モード）と「上位のチャット」の絞り込みを持つ。チャットのリプレイは配信の時刻のずれで VOD に合わせる（live-chat の領域）。
- **視聴回数**：2 段（仮と確定）。公開の数は再生の開始で数え（本家の 2026-08-24 からの形に寄せる）、収益は 30 秒以上のエンゲージ ビューで数える（30 秒は本システムの値）（[ADR-0007](../decisions/0007-two-phase-view-counting.md)）。
- **指紋**：自前。音声のピークの組、映像の知覚ハッシュ。学習した埋め込みは S2 で足す（[ADR-0008](../decisions/0008-fingerprinting-and-match-engine.md)）。
- **照合の方針の重なり**：ブロック ＞ 収益化 ＞ 追跡。収益化の一致が複数あれば、一致の区間の長さで分ける（copyright-claims-and-disputes の領域）。
- **異議**：権利者は 30 日で応える。応えなければ一致を外す（本家と同じ値と確かめた。[ADR-0048](../decisions/0048-claim-dispute-appeal-state-machine-and-deadlines.md)）。削除の申出・反論の通知の手続きは法務の L1・L2 の後（copyright-claims-and-disputes の領域）。
- **おすすめ**：自前の段のパイプライン。S1 は規則と軽いスコア、S2 から学習済みのモデル（[ADR-0010](../decisions/0010-recommendation-boundary.md)）。
- **検索**：OpenSearch（kuromoji と N-gram）。題・説明・字幕・チャンネルの名前（search の領域）。
- **広告**：MVP は外部の広告サーバー（VAST 4・VMAP）。本システムは広告の枠（再生の前・途中・後）、表示の計測、無効なトラフィックの除外（視聴の検証と同じ規則）を持つ。広告の販売と入札は持たない（monetization-and-payouts の領域）。
- **収益化**：広告の収益の分配、メンバーシップ（チャンネルの月額）、メンバー限定の動画。分配の率は契約の値として持ち、既定は本家と同じ広告 55%・メンバーシップ 70%（[ADR-0057](../decisions/0057-revenue-ledger-share-calculation-and-rounding.md)）。支払いは Stripe に似た決済の事業者の送金の機能で月ごと（monetization-and-payouts の領域。法務の L7）。
- **本家の名前**：識別子は `<Brand>`・`<brand>`（リポジトリ共通の ADR-0006）。

## 2026-10-10：統合

領域の文書の間の食い違いを、統合の工程で次のとおり解いた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」に残した。最初の設計の ADR は直接直し、決定を覆した・具体にしたところに日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。

- **AV1 の損益の計算**（[ADR-0003](../decisions/0003-codecs-and-per-title-ladder.md) の注記）：2.1 節の「10 分の動画で約 1,500 回」は、1 時間の動画の符号化の費用を 10 分の動画に当てた誤りだった。正しくは約 480 回（[ADR-0016](../decisions/0016-av1-promotion-rule-and-cost.md)）。しきい値 1,000 回は変えない。
- **NFR-002 の AV1 の 6 時間**：元のファイルが Deep Archive にある古い動画は、戻し（標準で 12 時間以内）が終わった時から数える（3 節、ADR-0016）。
- **S1 の配信のピーク**（[ADR-0069](../decisions/0069-load-model-headroom-and-load-tests.md)）：0.3 Tbps は平常のピーク。20 万人の LL-HLS の配信（0.6 Tbps）は上乗せのピークとし、催しの日の全体を 0.9 Tbps と見込む。2 節の表と注に書いた。[capacity.md](capacity.md) と [infrastructure.md](infrastructure.md) の 3.3 節の「不整合」の持ち越しはこれで閉じた。
- **LL-HLS の要求と CDN の上限**（[ADR-0064](../decisions/0064-accounts-network-and-edge-distributions.md)）：低遅延の視聴者 1 人 6 件/秒、20 万人で 120 万件/秒。ディストリビューションを 3 つに分けて上限を申請する（`live` は 250 万件/秒）。[live-streaming.md](live-streaming.md) の 6.5 節の「200 万件/秒の申請」を 250 万件/秒に揃えた。
- **部分 1 秒の案**：持ち越し。`ll-hls-poc` で 1 視聴時間の要求の費用が転送の費用を超えたら、部分を 1 秒にする ADR を起票する。そのとき遅延の予算は p95 約 7.3 秒になり NFR-005（p95 6 秒）を外れるので、PM の合意が要る（下の残る未解決事項）。
- **配信の費用**（2.1 節）：公開の価格は予算の約 3.2 倍。選択肢 A〜D を数で並べ、推奨の既定を「A（約定の値引き）を主に D（バイトを減らす）を並べ、実効の単価 0.03 USD/GB を超えたら PM が D の目標か B の前倒しを決める」にした。仮の決定で、PM の判断待ち。
- **ライブのアーカイブ**（[ADR-0031](../decisions/0031-dvr-storage-and-live-to-vod.md)・[ADR-0013](../decisions/0013-original-retention-and-deletion-paths.md) の注記）：平均 400 配信を全部作り直すと、保存が 1 年で約 21 PB、変換が 1 日 約 1,500 USD 増え、2 節の 3.4 PB に入っていなかった。推奨の既定（仮、PM と Dev の判断待ち）：(a) S1 の平均の配信の数 400 を 2 節に明記した。(b) VOD のラダーの作り直しは、配信の終わりから 7 日で確定の視聴が 100 回を超えたアーカイブ、登録者 10 万以上のチャンネル、AV1 の条件に当たったものだけにする。(c) 作り直さないアーカイブは DVR の世代 1（ライブのラダー、2 秒のセグメント）をそのまま VOD にし、30 日の後に 720p・360p と音声だけに間引き、元の流れを「保持の期限」の経路で消す。保存は 1 年で約 7 PB、作り直しの変換は約 1/10 になる見込み（[capacity.md](capacity.md) の 2.3 節）。間引きは本家との意図した違いに足した（1.4 節）。
- **単位あたりの原価**（2.1 節）：変換 0.27 USD（0.20 から）、ライブの GPU 0.24 USD（0.20 から）、保存の最初の 30 日 0.11 USD（0.10 から）、90 日の後 0.028 USD に、[infrastructure.md](infrastructure.md) の 11 節と [capacity.md](capacity.md) の 6 節の値を揃えた。S1 の本番の月の原価は約 103 万 USD（±50%）。
- **NFR-009 の再生の再開**（[ADR-0066](../decisions/0066-osaka-dr-stage-up-and-multi-cdn-timing.md) の注記）：RTO 2 時間は熱い集まりで満たし、外の動画は作り直しを待つ、という解釈を NFR の表に仮として書いた。PM・QA の判断待ち。
- **領域の間の提案の採否**：
  - ライブのプレイリストに `EXT-X-PROGRAM-DATE-TIME` を入れる：**採る**。実ユーザーの遅延の推定（心拍の `lat_ms`）に要り、タグの追加は `mf` を上げる変更として出す（[ADR-0030](../decisions/0030-ll-hls-parameters-and-live-origin.md) の注記、[live-streaming.md](live-streaming.md) の 6.3 節）。
  - マニフェストの URL に `mf` を入れる：**採る**。`/t/{token}/m/{mf}/{video_id}/{caps}/...` にし、[packaging-and-drm.md](packaging-and-drm.md) の 4.4・5.3・5.4 節の URL と相対のパスを直した（[ADR-0020](../decisions/0020-manifest-generation-and-capability-classes.md) の注記、[ADR-0071](../decisions/0071-encoder-pinning-reencode-and-manifest-format-versions.md)）。
  - 見張りの再生を数に入れ、確定で除く：**採る**。仮の数の遅れを本物の経路で測るため。`view-rules` に B08（見張りの印のセッションを 1 時間と 1 日の確定で除く）を足した。収益と人気は 1 日の確定だけを使うので、見張りの再生は入らない（[ADR-0035](../decisions/0035-view-rules-catalog-and-public-count-composition.md) の注記）。
  - 熱い動画の桶を S1 から大きな催しに使う：**採る**。仕組み（`video_id#bucket`）を E7 で作り、予想の視聴が 5 万を超える予定の配信は催しの準備で前もって桶にする。1 つの消費者の処理の速さが**未検証**で、作る費用が小さいため（[ADR-0034](../decisions/0034-watch-event-envelope-and-ingest.md) の注記）。
  - 再生できるまでを 8〜12 分の動画の帯で測る：**採る**。runbooks の 1 節の SLI の定義に書いた（値は変えない）。QA の合意は残る未解決事項に置いた（[ADR-0067](../decisions/0067-sli-sources-and-computation.md)）。
  - 漏れの経路の表に「運用者の審査の画面」の行を足す：**採る**（[quality.md](../quality.md) の 2.2.1 節 G、[ADR-0063](../decisions/0063-operator-access-audit-retention-and-legal-hold.md)）。
- **1.2 節のコンテナ**：`live-origin`、`license-proxy`、`delivery-blocker`、`chat-sequencer`、`ad-decision`、`view-rules` のクレート、CloudFront のリアルタイムのログだけの Kinesis（[ADR-0001](../decisions/0001-platform-and-stack.md) の注記）を図と表に足した。
- **本家との意図した違い**（1.4 節）：ライブのアーカイブの最後の 12 時間と間引き、履歴を止めた利用者のホーム、サーバーの側の VAST の要求、所有者のいないチャンネル、支払いの口座、2 要素の必須、ASCII のハンドル、Web だけのメンバーシップ、反論の通知の既定の無効、再審査の条件、視聴回数の細部を足した。分配の率 55%・70%、異議の 30 日・7 日、strike、役割、履歴の停止は公式の資料で確かめ、未検証を外した（[intent.md](../intent.md) も直した）。
- **アップロードのチェックサム**（[ADR-0002](../decisions/0002-upload-and-pipeline-orchestration.md) の注記、[AGENTS.md](../../AGENTS.md)）：「部分ごとに `Content-MD5`」を、ADR-0011 の「CRC64NVME の全体のチェックサムを必須にし、部分の署名にチェックサムを含める形は `presigned-part-checksum-poc` で確かめる」に言い直した。
- **strike と役割の持ち主**：[accounts-and-safety.md](accounts-and-safety.md)（ADR-0059〜0061）が持つ。[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) の 8.3 節は strike を出す・外す時機だけにし、失効と効き目の行を消して 9 節へのリンクにした。[comments-and-moderation.md](comments-and-moderation.md) はリンクだけで、重なる表はない。
- **照合の索引の分片**（[ADR-0044](../decisions/0044-reference-index-shards-and-generations.md) の注記）：分片は鍵の剰余の 8 つ（論理）。S1 は 1 台に 4 つの分片を載せ、`r7g.8xlarge` 2 台 × 2 つの AZ ＋ 予備 1 にした（[capacity.md](capacity.md) の 4 節、[infrastructure.md](infrastructure.md) の 4.2 節）。「16 台級」は S2 の形とした。
- **再審査の条件**（[ADR-0048](../decisions/0048-claim-dispute-appeal-state-machine-and-deadlines.md) の注記）：「有効な違反の記録がない」を、領域の文書の「上級の機能の段にある」に揃えた（上級の段は有効な strike がないことを含む。ADR-0061）。
- **音声**：intent の MVP の「Opus」を外した（Opus は MVP の後。[ADR-0017](../decisions/0017-audio-loudness-and-asr-adapter.md)）。
- **検証の工程での直し（2026-10-10）**：公式の資料を取得し直して、次を確かめ・直した。
  - HLS：RFC 8216（2017、Informational）。LL-HLS を含む改訂は draft-pantos-hls-rfc8216bis-22（2026-05-01）で、IETF の独立の投稿の Internet-Draft（Informational を目指す。RFC ではない）。プロトコルのバージョン 13 を記す。LL-HLS のタグに要る `EXT-X-VERSION` の値は確かめた範囲になく、**未検証**のまま `ll-hls-poc` で決める。
  - CMAF（ISO/IEC 23000-19）、DASH（ISO/IEC 23009-1）、CENC `cbcs`（ISO/IEC 23001-7）：規格の本文は有料で確かめていない（**未検証**のまま）。
  - CloudFront：ディストリビューションごとに転送 150 Gbps・要求 25 万件/秒（引き上げ可。定額の料金の計画のディストリビューションには当たらない）、KeyValueStore は鍵 512 バイト・値 1 KB・1 つ 5 MB・関数に 1 つ、関数 10 KB、無効化はパスか tag で 1 秒 150 件、ステージングのディストリビューション 20、同じ VPC オリジンに 50 のディストリビューション、VPC オリジンはアカウントに 25（確認のみ）。
  - VPC オリジン：TLS のリスナーの NLB は使えない、NLB にはセキュリティグループが要る、東京は `apne1-az3` を除く（確認のみ）。
  - S3：マルチパートは 10,000 部分、1 部分 5 MiB〜5 GiB、オブジェクト 48.8 TiB、`ListParts` 1,000。全体のチェックサムは CRC64NVME・CRC32・CRC32C だけで、CRC64NVME は全体だけ（部分の合成はない）（確認のみ）。部分の署名つきの URL にチェックサムを含める形の文書の記述はなく、**未検証**のまま `presigned-part-checksum-poc` で確かめる。
  - Deep Archive の戻し：標準 12 時間以内（Batch Operations で 9〜12 時間）、大量 48 時間以内、戻しの要求は 1 秒 1,000 件、1 日 1〜2 PB（確認のみ）。
  - EC2：`g6.2xlarge`（L4 × 1、8 vCPU、32 GiB）は東京で提供されている（AWS の 2024-09 の発表）。`im4gn.4xlarge`（16 vCPU、64 GiB、7.5 TB、25 Gbps）は東京の公開の価格表に行がある。AZ ごとの提供と在庫は**未検証**で、E1 で `describe-instance-type-offerings` と ODCR の試しで確かめる。
  - 本家：分配の率 55%・70%（[Revenue shares](https://support.google.com/youtube/answer/72902)）、視聴回数を 2026-08-24 から再生の開始で数えること、12 時間を超えるライブは記録されないことがある（どの部分かは書かれていない）を確かめた。
  - 法令：情報流通プラットフォーム対処法は 2025-04-01 施行。総務省は 2025-04-30 に Google LLC の YouTube を大規模特定電気通信役務提供者に指定した。著作権法（昭和 45 年法律第 48 号）の 30 条の 4（享受を目的としない利用）と 32 条（引用）の見出しを確かめた。本システムへの当てはめは**法務の確認待ち**（L1・L8）のまま。
- **品質と運用**：
  - 各領域の文書の「テスト」「quality.md・runbooks・data-model への項目」の提案を反映した。[quality.md](../quality.md) に、性質と決定表の一覧（2.2.2 節）、漏れの経路の表の行、DR・負荷・決定性の重点、Epic の合否基準を足した。
  - runbooks の手順を、作ったもの（[incident-response.md](../runbooks/incident-response.md)、[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[cdn-incident.md](../runbooks/cdn-incident.md)、[viral-spike.md](../runbooks/viral-spike.md)、[takedown-propagation.md](../runbooks/takedown-propagation.md)、[live-incident.md](../runbooks/live-incident.md)）と計画のものに分けて一覧にした。
  - データモデルの正本は [data-model.md](data-model.md)。全部の ER はデータモデルの工程で作った（下の「決定（2026-10-10、データモデル）」）。
  - 領域の文書が足した Story（約 50 件）を [roadmap.md](../roadmap.md) に足した。
- **数値の正本**：
  - SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限は各 ADR と runbooks の 2 節。
  - ラダーは [ADR-0003](../decisions/0003-codecs-and-per-title-ladder.md)（段の上限）と [ADR-0015](../decisions/0015-per-title-ladder-convex-hull.md)（選び方）、ライブのラダーは [live-streaming.md](live-streaming.md) の 6.1 節。セグメントは VOD 4 秒・GOP 2 秒・区切り 10 GOP（[ADR-0004](../decisions/0004-cmaf-packaging-and-drm-scope.md)・[ADR-0018](../decisions/0018-encode-worker-pools-and-spot-interruption.md)）、ライブは 2 秒・部分 0.5 秒（[ADR-0030](../decisions/0030-ll-hls-parameters-and-live-origin.md)）。遅延の予算は [live-streaming.md](live-streaming.md) の 6.4 節。
  - 視聴回数の層と時刻（仮 p95 60 秒、1 時間の確定は時間の終わりから 70 分、1 日の確定は翌日 JST 6:00）と規則は [ADR-0035](../decisions/0035-view-rules-catalog-and-public-count-composition.md)。
  - 指紋の母数は [ADR-0043](../decisions/0043-fingerprint-v1-hash-formats.md)〜[0045](../decisions/0045-offset-voting-verification-and-distortion-variants.md)。
  - 負荷と費用のモデルは [capacity.md](capacity.md)、単位あたりの原価は [infrastructure.md](infrastructure.md) の 11 節。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-10-10：データモデル

データモデルの工程（[data-model.md](data-model.md) の 7 節、D-1〜D-39）のうち、アーキテクチャに関わるものを推奨の案で決めた。ADR の決定は変えていない。どれも開発リポジトリの最初の spec の前に覆りうる。

- **DB とロール**（D-1・D-4）：Aurora の DB は 1 つ（`app`）で、領域ごとの 12 のスキーマとサービスごとのロールにする。システムのロール（パイプライン、台帳、照合など）は `BYPASSRLS` を持たず、表ごとの `TO <role> USING (true)` のポリシーで全行を読む。運用者が RLS を外す役割は作らない（[ADR-0009](../decisions/0009-single-tenant-and-playable.md)、[ADR-0063](../decisions/0063-operator-access-audit-retention-and-legal-hold.md) の範囲の具体）。
- **`videos` の RLS**（D-5）：「公開の行」（`state = 'published'`）と「持ち主のチャンネル」の 2 つのポリシーにし、見える範囲の細部は `playable()` が決める。ADR-0009 の「公開の動画の情報は RLS の外、未公開の動画の情報はチャンネルの表」を 1 つの表で満たす。
- **ID の形**（D-3）：DB は `uuid`、S3・CDN・Valkey・KeyValueStore・トークンは 32 文字の 16 進（経路の形）、画面と API の URL は 22 文字の base64url（`/w/{vid}`・`/c/{cid}`・`/@{handle}`）。
- **ライブの URL**（D-30）：`/l/{video_id}/…` にする（`stream_id` でなく）。エッジのトークンの署名と拒否の鍵 `b:{video_id}` をライブにも効かせるため。[live-streaming.md](live-streaming.md) の 6.7 節を直した。
- **outbox**（D-15）：全領域で 1 つの `ops.outbox`（日の分割）。`relay` は SNS の `domain-events` に話題の属性つきで送り、消費者は `inbox_events` で重複を除く。封筒は `v` 1。
- **ファイルとトークンの形**（D-11・D-12・D-13）：指紋 `FPA1`・`FPV1`、索引の世代 `FIX1`（リトルエンディアン）と `index_generations`、再生のトークンの文字列 `v1.{kid}.{payload}.{sig}`、アクセス・更新のトークンの接頭辞 `<brand>_at_`・`<brand>_rt_`（[data-model/formats.md](data-model/formats.md)）。
- **置き場所**（D-25）：`<records-bucket>`（`kms-pii`）を足し、明細・台帳の写し・申し込みの資料・通報の証拠・法的な書き出しを置く（[infrastructure.md](infrastructure.md) の 6.1 節に行を足した）。

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「本当に見られた再生は、1 回だけ数える。数があとから減るのは、本物でなかったと分かった時だけで、そのときは支払いも同じだけ減る。数えなかった再生に支払わず、数えた再生の分は必ず支払う。確定と呼んだ数は、知らせずに変えない。止めた動画は 1 分以内にどこでも止まり、勝手には戻らない。許された動画は、また再生できる。完了と答えたアップロードは、失わない」である。この約束がどの順番で壊れるかだけを探して、視聴の受け口と確定、収益の台帳と支払い、申し立ての預かり、配信の停止、アップロード、アカウント、検索、メモリーの上の写し、リージョンの切り替えの文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

仮の数と確定の数を分けること、収益を確定の数だけから作ること、措置を記録してから効かせること、見える範囲を `playable()` の 1 か所で決めること、元のファイルを決まった経路の外で消さないことは、正しかった。穴は、1 つの日、1 つの理由、1 つの置き場だけを見て決めた所にあった。

- **境目をまたぐ**（下の表の 1・3・4 行目）。0 時の前後に届く出来事、計上してから月を締めるまで、案件が終わってから計上するまで。
- **覚えている場所が 2 つある**（2・5・7〜10 行目）。端末と受け口、本システムと銀行、DB と S3・エッジ・索引・メモリー。片方だけが忘れる。
- **止める理由が 2 つある**（6・11・12 行目）。片方を外す時に、もう片方を見ていなかった。

文書のままだと、次の 12 が壊れた。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 1 回の視聴を 2 つの日で数え、2 回支払う（DOC-495） | 大みそかの 23:50 に見始める → 出来事は届いたが、「受けた」の答えが端末に届かない → 0 時の後に、端末が同じ出来事を送り直す → 1 日目の確定が 1 回、2 日目の確定も 1 回数える → 両方の日の分を支払う。または、書き出しが遅れたまま 6:00 に確定する：その視聴は、どの日にも入らない | 受けた日に足し、1 つの再生（`sid`）は前の 2 日と合わせて 1 回だけ数える。数えるかどうかは、最初の日に 1 回だけ決める。前の日の確定と、書き出しがそろうのを待ってから始める（[view-counting-and-analytics.md](view-counting-and-analytics.md) の 5.2 節、[ADR-0007](../decisions/0007-two-phase-view-counting.md)、[monetization-and-payouts.md](monetization-and-payouts.md) の 4.4 節） |
| 「受けた」と答えた視聴が、どこにも残らない（DOC-496） | MSK に書けない → 受け口が自分のディスクに貯め、202 を返す → 端末は出来事を捨てる → 受け口が入れ替わり、ディスクごと消える。または、電波のない所で見て、12 時間後に送る → トークンの期限（10 時間）で断るが、202 を返す | 202 は、MSK が受けた後にだけ返す。書けなければ 503 を返し、端末が持ち続ける。再生を始めてから 30 時間まで受ける（[view-counting-and-analytics.md](view-counting-and-analytics.md) の 4.2 節、[ADR-0034](../decisions/0034-watch-event-envelope-and-ingest.md)） |
| 視聴の数は減ったのに、支払いは減らない（DOC-497） | 1 日の確定で数え、3 日後に計上する → 月を締める前に、本物でなかった視聴が見つかり、数を作り直す → 差の仕訳を書くのは「締めた月」だけなので、計上した額がそのまま支払われる。除きすぎを戻した時は、増えた分が支払われない | 確定の行は書き換えず、差を足す。月を締めたかどうかで分けず、今の有効な広告の表示から出した額と、計上した額の差だけを仕訳にする（[view-counting-and-analytics.md](view-counting-and-analytics.md) の 5.5 節、[monetization-and-payouts.md](monetization-and-payouts.md) の 7.1・7.5 節、[ADR-0057](../decisions/0057-revenue-ledger-share-calculation-and-rounding.md)） |
| 異議の最後の 3 日分の収益が、だれにも支払われない（DOC-498） | 申し立てに異議が出る：その間の収益を預かる → 異議が終わり、預かりを 1 回で全部移す → 最後の 3 日分の広告が、後から計上されて預かりに入る → もう移す作業がない | 毎日の作業が、終わった申し立ての預かりに残りがあれば、全部移す（[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) の 6.3 節、[ADR-0047](../decisions/0047-claim-policies-territory-overlap-and-per-second-split.md)） |
| 失敗した支払いが 2 回出る。または、いつまでも届かない（DOC-499） | 支払いが失敗する → 図のとおり、同じ行をもう一度送る予定に戻す。本文のとおり、額も `payable` に戻す → 同じ行と、翌月の行の両方が送られる。額を戻さず、同じ鍵で送り直すだけにすると、事業者は前の「失敗」を返し続ける | 失敗か組戻しになった行は、そこで終わり。額を 1 回だけ `payable` に戻し、翌月の行が新しい鍵で送る（[monetization-and-payouts.md](monetization-and-payouts.md) の 8.2 節、[ADR-0058](../decisions/0058-payouts-via-provider-and-tax-profile.md)） |
| 2 つの理由で止めた動画が、片方を外すと再生できる（DOC-500） | 照合のブロックで止まる → 同じ動画に措置が出る → 申し立てが取り下げられる：拒否の鍵を外す → 措置が残っているのに再生できる。または、遅れて戻った「止める」の出来事が、取り消しの後に鍵を置く → 許した動画が再生できない。または、1 つの国だけで止める：鍵を置かないので、その国でも、渡したトークンで最長 6 時間再生できる | 出来事は合図としてだけ使い、止める元を全部読み直して決める。置き場の ETag を先に読み、それを条件に書く。鍵の値に、止める地域を入れる。`origin-cache` は、1 分ごとに全部の一覧を読み直す（[cdn-and-delivery.md](cdn-and-delivery.md) の 10 節、[ADR-0027](../decisions/0027-takedown-deny-list-within-60s.md)） |
| 完了と答えた動画が、37 日後に消える（DOC-501） | アップロードを始める：行が大阪に写る → 全部の部分がそろい、完了と答える → 直後に東京が落ちる：大阪の行は「アップロード中」のまま → 7 日後に期限切れになる → 30 日後に、元のファイルを消す | 期限切れにする前に、S3 に元のファイルがないことを見る。切り替えの後は、S3 とカタログの突き合わせが終わるまで、期限の掃除と消去を動かさない（[upload-and-ingest.md](upload-and-ingest.md) の 4.4 節、[ADR-0011](../decisions/0011-upload-session-protocol-and-checksums.md)、[infrastructure.md](infrastructure.md) の 7.3 節） |
| 切り替えると、止めた動画が 7 日後に戻る。同じ支払いを 2 回送る（DOC-502） | 動画を止める：拒否の鍵がエッジに置かれる → 1 分以内に東京が落ちる：措置の行は大阪にない → 鍵は 7 日で外れる。または、止める出来事を東京のキューに渡した直後に落ちる：大阪の `relay` は、渡した印のある行を送らない。または、事業者に支払いを頼んだ直後に落ちる：大阪では、まだ頼んでいないように見える | 昇格の後に、拒否の鍵、S3、事業者の送金、視聴の出来事を DB と突き合わせ、終わるまで、外す・消す・送る・確定する作業を動かさない。元のない鍵は消さず、確かめ待ちの止めにする。渡した出来事も、1 日分を送り直す（[infrastructure.md](infrastructure.md) の 7.3 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)、[ADR-0066](../decisions/0066-osaka-dr-stage-up-and-multi-cdn-timing.md)） |
| ブロックが外れた動画が、検索に出ない。止めた動画の文書が、索引に戻る（DOC-503） | 照合のブロックが外れる：文書の番号は、`videos` の列が変わった時しか上がらない → 同じ番号の書き込みは捨てられる → 検索に出ないまま。または、止めた動画の文書を消す → 1 分を過ぎて、遅れた書き込みが届く：索引は、消した文書の番号をもう覚えていない → 文書が戻る | 文書に入る値は、どの表で変わっても番号を上げる。番号と中身を 1 つのスナップショットで読み、古ければ writer から読む。文書は消さずに、消えた印を 7 日残す。作り直しの間は、両方の索引に書く（[search.md](search.md) の 9 節、[ADR-0041](../decisions/0041-search-index-layout-and-caption-chunks.md)） |
| 終わったチャンネルの動画が、7 日後にまた見える。終わったセッションが、まだ使える（DOC-504） | チャンネルを終了する：写し（`pv:`）の番号は上がらない → 「見せてよい」の写しが残る → 短い止めの印が 7 日で切れる。または、「止める」を押す → 押す前に `sessions` を読んだ要求が、写しを書き戻す → 最長 15 分使える | 写しに入る値は、どの表で変わっても番号を上げる。写しは writer から作る。セッションの写しは「作りかけ」の印を置いてから作り、終わったら 2 回消す。切り替えの後は空から始める（[data-model/stores.md](data-model/stores.md) の 1 節、[accounts-and-safety.md](accounts-and-safety.md) の 5.3 節、[ADR-0009](../decisions/0009-single-tenant-and-playable.md)、[ADR-0060](../decisions/0060-authentication-2fa-and-creator-sessions.md)） |
| 取り戻したアカウントに、ほかの人の足したものが残る（DOC-505） | 本人が「止める」を押す → 2 要素を設定し直すと、錠が解ける → 足されていた管理者、支払いの口座、予約の公開は生きている → 25 日に、ほかの人の口座へ送る。錠の間も、支払いと予約の公開と削除の作業は動いていた | 本人を前からの手段か身元の確認で確かめる。生きているものを全部見せ、残すものを選び終えてから、最後に解く。作業は、動く直前に錠を見る（[accounts-and-safety.md](accounts-and-safety.md) の 5.4 節、[monetization-and-payouts.md](monetization-and-payouts.md) の 8.2 節、[ADR-0060](../decisions/0060-authentication-2fa-and-creator-sessions.md)） |
| 1 つの状態が 2 つの理由を表し、片方を外すと全部が解ける（DOC-506） | アカウントが乗っ取りの疑いで `locked` になる → 別の件でも止める：もう `locked` なので、どこにも書かれない → 本人の手続きが終わる → 別の件が残っているのに開く。strike と即時の終了、収益化を止める 3 つの理由も同じ。動画の措置は逆に、取り消しても `state` が `removed` のまま戻らない | 理由を、1 件ごとに別の行で持つ。対象の行を固定してから、残っている行を全部読み、状態を決め直す。措置は、動画の `state` を変えない（[accounts-and-safety.md](accounts-and-safety.md) の 5.4・9.3 節、[monetization-and-payouts.md](monetization-and-payouts.md) の 3 節、[comments-and-moderation.md](comments-and-moderation.md) の 7.3 節、[ADR-0052](../decisions/0052-moderation-actions-age-kids-and-promotion.md)、[ADR-0061](../decisions/0061-creator-tiers-strikes-and-account-standing.md)） |

ページを作る間に、もう 1 つ見つけて直した。すぐ出す仮の数だけが、数えた `sid` を覚えていなかった。遅れて送り直された出来事で、公開の数が、次の 1 時間の確定まで 1 つ多く出た（DOC-542）。支払いには関わらない。数えた `sid` を、出来事を受ける時間（30 時間）だけ覚える。

- **採らなかった案**：
  - 視聴を、見た日に足す。遅れて届いたら、その日の確定をやり直す。支払った後で、確定の数が変わった。
  - 受け口のディスクに貯めたまま、期限だけを 30 時間に延ばす。受け口が入れ替わると、まだ消えた。
  - 作り直しの差を、計上した額と比べずに仕訳にする。計上する前の日を作り直すと、計上も新しい数で行うので、差を 2 回引いた。
  - 計上する時に申し立てが終わったかを見て、相手に直接積む。見てから書くまでの間に結末が出ると、預かりに残った。
  - 預かりを毎日移すが、鍵は申し立てと結末のままにする。2 回目からは「もう移した」とみなされ、残った。
  - 支払いを試すたびに、新しい鍵で送る。失敗の後の行と、翌月の行の両方が出ていった。
  - 外す時に、ほかの止めの行があるかだけを見る。見た後に入った止めの鍵を消した。
  - 元のない拒否の鍵を、消さずに置くだけにする。7 日で外れ、また再生できた。
  - S3 に届かないことを、「ファイルがない」とみなす。切り替えの直後に期限切れにした。
  - 止める理由を、種類ごとに 1 つだけ覚える。同じ種類の措置が 2 件あると、1 件の取り消しで両方が消えた。
  - 理由を 1 件 1 行にするが、対象の行を固定しない。重なった変更の片方が、古い一覧から状態を書いた。
- **あわせて直した食い違い**：
  - MSK の `watch-events` の保持（7 日と 3 日）と、トピックの分割の数が、文書ごとに違っていた。正本の [data-model/stores.md](data-model/stores.md) の 4.2 節に合わせた。出来事の Parquet の量（約 0.1 PB）は、件数と 1 件の大きさに合わず、約 2.4 TB に直した。
  - 公開の数の例の時刻を、確定の時機（時間の終わりから 70 分後）に合わせて 12:10 にした。
  - `view_adjustments` は 13 か月で消え、確定の行（25 か月）より先になくなった。25 か月にそろえ、同じ日を 2 回作り直せるよう、キーに番号を足した。
  - 時間と日の表の CHECK（エンゲージ ビュー ≤ 視聴）は、境目をまたぐ再生で成り立たないので外した。
  - 隔離した動画を、誤りと分かった時に戻す道が、状態の図になかった。コメントの状態の図は、措置への異議が通ると、創作者が消したコメントも公開に戻していた。
  - 所有者のいないチャンネルは、CHECK のために、削除にも終了にもできなかった。
  - 毎日の条件の計算が、審査中と停止中の収益化の状態も書き換えると読めた。
- **残る制限**：
  - 30 時間を超えて続く再生は、それより後を数えない。
  - 数えるかどうかは、最初の日に決めたら、作り直しまで変えない。後から分かったことは、作り直しで直す。
  - 拒否の鍵を置く前に東京が落ちた措置と、失った取り消しは、どこにも残らない。決めた人に、決め直しを頼む。
  - 本人が気づくより、ずっと前から入っていた人は、手段だけでは見分けられない。もう事業者に頼んだ送金は、止められない。

「視聴回数は、なぜあとから減ることがあるのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、規則の中身（どの視聴を除くか）、表示の 3 つの層の入れ替え、月の締めと計上が同時に走る場合、照合の区間ごとの分配、ライブの視聴とチャット、チャットの締め出しの写し、DB の分離のレベルと時計のずれである。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

錠がかかる時に途中だったログインと追加が、錠を解いた後に何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 外したはずのパスキーで、錠が解けた後に入られる（DOC-559） | 乗っ取った者がパスキーを確かめる → 本人が錠をかけ、全セッションが終わる → 本人が見直し、そのパスキーを外す → 錠が解ける → 途中だったログインが、セッションを作る | セッションを作るトランザクションが、`accounts` の行を取り、錠がないことと、パスキーがまだあることを見る（[accounts-and-safety.md](accounts-and-safety.md) の 5.3 節） |
| 選ばなかった役割や口座が、錠が解けた後に足される（DOC-559） | 役割を足す要求が来る（セッションは生きている）→ 錠がかかり、全セッションが終わる → 本人が見直す → 錠が解ける → 役割が書かれる | 書くトランザクションが、使っているセッションの行を取り、生きていることを見る（同 5.3 節） |

- **片方を見るだけでは、足りなかった。** 錠だけを見ると、錠が解けた後に届いたものを通す。最後に全セッションを終えるだけでは、その後にできるセッションが残る。
- **引き受けるもの**：ログインと、手段・役割・口座の追加で、行のロックが 1 つか 2 つ増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：アカウントの削除を、本人に知らせる

削除には 30 日の猶予がある。待つのは、頼んだのが本人でなかった時に、取り返せるようにするためである。ところが、依頼があったことを、だれにも知らせていなかった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない削除で、チャンネルも動画も消える（DOC-572） | 乗っ取った者がアカウントの削除を依頼する → 30 日たつ → 消える | 依頼の時と、消す 3 日前に、メールとサインインしている端末へ知らせる。「止める」で錠がかかる（[security.md](security.md) の 6.3 節、[accounts-and-safety.md](accounts-and-safety.md) の 5.4 節） |

- **メールの変更も、前のアドレスに知らせる。** 先に自分のアドレスに替えられると、削除の知らせは、乗っ取った者にだけ届く。
- **残る制限**：30 日の間、メールも端末も見ない人は、気づけない。
- **引き受けるもの**：知らせが、削除の依頼のたびに 2 回増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：視聴の記録の写しと、公開しない値

人の判断を待っていた 2 件を、PM が決めた。

| 何が起きるか | 決めたこと |
| --- | --- |
| 東京が戻らないと、最大約 30 時間分の視聴を数えられない。送り直された視聴は、もう一度数える（DOC-508） | 視聴の出来事と 1 日の判定の結果を、大阪へ写す。東京を待たずに日を締める。失った分は支払わず、その時間を創作者に知らせる（[infrastructure.md](infrastructure.md) の 7.2・7.3 節） |
| 視聴を数えない規則の値が、公開の文書に載っている（DOC-509） | 公開の文書には、種類と目的だけを残す。値は、開発リポジトリの非公開の設定に置く（[view-counting-and-analytics.md](view-counting-and-analytics.md) の 5.1 節） |

- **案に足したこと**：
  - 写しは、ファイルが 1 つずつ、決まらない順で届く。届いたものをそのまま読むと、始まりだけが届いた視聴を、半端に数えた。書き出しの回ごとに一覧を付け、そろった回だけを使う。
  - 締めた日の判定の結果が届いていないと、送り直された視聴を、もう一度数えた。その日の出来事から作り直して、前に数えた分を引く。
  - 日を締めた後に、残りの写しが届くことがある。東京の分が後から読めた時も同じ。作り直しで足し、足した分は支払う。
  - 案は「直近 3 日分」だった。朝の 6 時の確定は、3 日と 6 時間前からの出来事を使う。5 日持つことにした。
  - 前に載せていた値は、本番では使わない。文書から外しても、前のバージョンは公開の履歴に残る。
- **残る制限**：
  - 東京が戻らなければ、5 日より前の日は、規則を変えても作り直せない。
  - 失った時間の広告の収入が、広告サーバーから入ることがある。どう扱うかは、契約の文言と一緒に、法務が見る（L7）。
- **引き受けるもの**：月に約 3 USD と、書き出しの一覧。

起こりうる順番は、使い捨てのモデルで全部試した（写しなしは 56 通りのうち 52、届いたものをそのまま読むと 26,789 通りのうち 11,589 で壊れ、今の形は 27,795 通りで壊れなかった）。モデルは AI エージェントが書いたもので、人のレビューは受けていない。
