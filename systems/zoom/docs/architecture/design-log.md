# Design log: Zoom

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-27：既定案

PM の方針（既定案で進め、問いにしない）により、統合の工程で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」（L1〜L8）に残した。

- **ADR と intent の状態**：基盤の ADR（0001〜0005）と intent.md を、他の題材と同じく `accepted` にした。先に次を直した。
  - ADR-0001：S1 は AWS で始める。Edge（コロケーション・ベアメタル）の構築は、ピークの送出が 4 週続けて 10 Gbps を超えたら始める（ADR-0050）。損益の分かれ目は約 8〜10 Gbps で、S1 の途中で越えうる。大阪には c7gn・c8gn がないので c6gn を使う（ADR-0049）。S1 の送出を容量の前提の 75 Gbps に直した。
  - ADR-0002：Node の間の pipe は producer のすべての層を運ぶ。Node をまたいで受け手ごとに層を絞ることは S3 の課題にした。RED は mediasoup のフォークが要る（ADR-0017）。100 人を超える会議の音声は ADR-0057。
  - ADR-0003：デスクトップとモバイルの方式を ADR-0023・0024 に揃え、`RTCRtpScriptTransform` の対応を ADR-0021 に揃えた。
  - ADR-0004：E2EE はペイロードからの VP8 のキーフレームと層の判定を壊すので、mediasoup に VP8・VP9 の Dependency Descriptor の判断を足す（ADR-0028）。「退出」の定義と、E2EE のチャット（`e2ee.app`、`chat_seq`、Valkey には暗号文だけ、個別のメッセージは使えない）を書いた。
  - ADR-0005：別の Media Node へ移るには新しい transport が要り、ICE restart ではない（[media-server-sfu.md](media-server-sfu.md) の 9.3 節）。シグナリングのバージョンの受け方を N−1（Web）・N−2（アプリ）にした。
- **新しい ADR**：
  - [ADR-0057](../decisions/0057-audio-slots-for-large-meetings.md)：100 人を超える会議は、受け手ごとに 3 つの音声の枠。`DirectTransport`・`PipeTransport` の上の枠の切り替えの転送器。E7 の `audio-slot-forwarder-poc` の後に E10 で作る。
  - [ADR-0058](../decisions/0058-tenant-tables-with-force-rls.md)：組織に属する表は `org_id` と FORCE RLS（他の題材と同じ）。API の認可はその上に重ねる（[data-model.md](data-model.md) の持ち越しだった）。
- **容量の前提**：下り 2.5 Mbps で容量を見積もり、1.5 Mbps は期待の平均として残す。E2 のベータで測る。[README.md](README.md) の 2 節、[capacity.md](capacity.md)、[infrastructure.md](infrastructure.md) の 12 節（費用は両方を並べた）を直し、ADR-0053 に注記した。
- **NFR**：
  - NFR-001 は電話からの参加者を対象の外にした。電話の参加者の目標は [quality.md](../quality.md) に別に置く（p95 400ms、E14 で確かめる）。
  - NFR-008 の「退出」は、Actor が `Left`（切断の猶予の後の `Left(dropped)` を含む）か `Removed` を確定した時とした（下の「決定（2026-09-27、推奨案で確定）」で確定）。
- **`ip_prefix_hash` の pepper**：30 日ごとに替えるが、前の pepper を 30 日残して両方で照合する。`meeting_removals` に pepper のバージョンを持つ（[meeting-security.md](meeting-security.md) の 10 節、ADR-0032 の注記）。
- **IPv6 と DDoS**：防御のモード（`under_attack`）の Node は IPv6 の候補を出さない（[network-traversal.md](network-traversal.md) の 9 節、[security.md](security.md) の 8.3 節、ADR-0045 の注記）。
- **シグナリングのバージョン**：Web は N−1、アプリは N−2 まで受け、`min_client_version` より古いものは強制の更新（ADR-0008・0056 の注記、[delivery.md](delivery.md) の 5.3 節）。
- **シグナリングのスキーマ**：他の領域が足した `chat.*`、`reaction.*`、`consent.give`、`host.suspend`・`host.readmit`・`host.admit_all`・`host.to_waiting`・`host.invite`・`host.lower_hands`、`hello.client.features`、`client.kind = "phone"`、録画・字幕・E2EE・品質のメッセージを、[signaling-and-meetings.md](signaling-and-meetings.md) の 6.2 節に集めた。主催者の操作の決定表（9.2 節）にも行を足した。
- **E2EE のチャット**：[e2ee.md](e2ee.md) と [chat-and-reactions.md](chat-and-reactions.md) を揃えた。`e2ee.app` に `chat_seq`・`ch_seq` を付けて配る。Valkey には取りこぼしを埋めるための暗号文だけを置く。個別のメッセージとファイルは使えない。e2ee.md の 12 節に行を足した。
- **データモデル**：`meeting_participations` に codecs と clients が別々に提案した列を 1 つにまとめた。監査ログ 3 系統のハッシュの連鎖の列、outbox を 1 つの表にすること、保持の削除のジョブを 1 つにすることを決めた（[data-model.md](data-model.md) の 11 節）。
- **Epic**：E1〜E12 が MVP（S1）。公開 API と Webhook を E11（旧 E12）、運用と GA の準備を E12 にした。アプリは E13（旧 E11）、電話からの参加は E14、ウェビナーは E15、ブレイクアウトルームは E16（いずれも MVP の後）。`org-user-model`・`identity-better-auth` を E2 へ（E2 のベータの主催者のログインに要る）、`phone-join-rate-limits` を E14 へ移した（[roadmap.md](../roadmap.md)）。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。品質の閾値は [quality.md](../quality.md)。シグナリングの上限は [signaling-and-meetings.md](signaling-and-meetings.md) の 6.3 節、参加の流量は [meeting-security.md](meeting-security.md) の 8.2 節、1 台の上限と台数は [capacity.md](capacity.md) の 3・5 節、費用は [infrastructure.md](infrastructure.md) の 12 節、K8 の目標は capacity.md の 6 節、保持の期間は [security.md](security.md) の 9 節。
- 本家の名前は識別子に使わない（`<brand>`・`<Brand>`。リポジトリ共通の ADR-0006）。
- 領域ごとの決定は、各文書の「未解決の問い」の「決定」の節にある。

## 2026-09-27：確認の工程

「未検証」の項目を一次の資料で確かめ、決着したものは出典と確認日を付けた。PoC や計測が要るものは「未検証」のまま、確かめる Story を書いた。設計を変えたものは次のとおり（ADR は注記を付けた）。

- **RED は distance 1**：libwebrtc は冗長を 1 つしか作らず、Web のページから増やせない。ADR-0017 の distance 2 を取り消し、受け手ごとに残すか剥がすかだけにした。上りは最大約 2 倍、1 本は約 90 kbps（[codecs-and-bandwidth-adaptation.md](codecs-and-bandwidth-adaptation.md) の 4 節、[capacity.md](capacity.md) の 2 節）。
- **mediasoup は音声を下りの割り当てに入れない**：映像が推定の全部を使いうるので、音声の分を残す方法を E4 の `downlink-allocation` で決める。`priority` は重みの周回で、「高い順に満たす」ではない（codecs の 6.3・6.4 節）。
- **Transcribe は大阪に無い**：大阪への切り替えの間は字幕と文字起こしを止める（ADR-0026・0050、[infrastructure.md](infrastructure.md) の 8.3 節、[disaster-recovery.md](../runbooks/disaster-recovery.md)）。
- **大阪の TURN は c6gn.8xlarge**：大阪に c8gn がない（infrastructure の 5・12 節）。
- **Firehose の既定の上限**：東京は 1 ストリーム 1 MiB/秒で、品質の記録（約 6 MB/秒）に足りない。まとめて送り、上限を引き上げる（[capacity.md](capacity.md) の 5.4 節）。
- **KMS の Ed25519**：参加のトークンの署名を Ed25519 に決め、E2EE の外部の送り手の鍵を KMS へ移した（ADR-0047、鍵は 6 つ）。
- **TURN の TLS の証明書**：ACM の書き出せる公開の証明書を使う。ワイルドカードの制約から名前を `<region>-<az>-<nn>.turn.<brand>.<domain>` に改めた（[security.md](security.md) の 5 節、[network-traversal.md](network-traversal.md)）。
- **Shield Advanced の EIP の保護**：事象の報告は保護から 15 分以上たってから。攻撃のときに加える決定は保ち、最初の 15 分以上は Shield Standard と防御のモードで耐える（ADR-0045 の注記）。
- **SLO の窓**：28 日から 30 日に改めた（他の題材と同じ。[runbooks/README.md](../runbooks/README.md) の 1 節、ADR-0052 の注記）。
- **公開 API**：E11 を MVP に残し、intent.md の MVP に足した（下の「決定」で確定）。
- **K8**：S1 を AWS で容量の前提のまま動かすと届かないこと、達成が Edge の判断に掛かることを明記した。目標の値は残した（ADR-0053 の注記。下の「決定」で確定）。
- **Edge の運用の体制**：リスクに足し、Edge の閾値の手前に判断の点（2 週続けて 5 Gbps）を置いた（ADR-0050 の注記。体制の形は下の「決定」で確定）。

持ち越し（計測・PoC・法務で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| 下りの平均（1.5 Mbps か 2.5 Mbps か）、表示のしかたとカメラの割合、TURN を通る参加者の割合 | E2 のベータで `qos-report-pipeline` の要約から測る |
| 1 台の Media Node の上限（consumer、pps、送出、CPU）、c8gn と c8g の比較 | E7 の `load-l0-l2` |
| 音声の枠の転送器の性能と聞こえ方（`DirectTransport` か別のプロセスか） | E7 の `audio-slot-forwarder-poc` |
| RED の効果（FEC だけ・distance 1 ＋ FEC）、mediasoup の帯域の割り当てで音声の分を残す方法（mediasoup は音声を割り当てに入れない） | E4 の `red-forwarding`・`downlink-allocation` |
| `mos_est` の係数（`Ie`・`Bpl`）と ViSQOL の差 | E4 の `mos-est-calibration` |
| E2EE の depacketizer・Safari の DD・SVC の層ごとのフレーム | E9 の `e2ee-poc-transform` |
| Transcribe の日本語の CER・遅れ | E8 の前の `asr-evaluation-set` |
| BYOIP の範囲の入手の時間と費用 | E1 の `byoip-onboarding` の前（Ops） |
| Shield Advanced の EIP の保護を攻撃のときに加えた直後の緩和の振る舞い | E7 の `shield-advanced-onboarding`（SRT への問い合わせ） |
| CloudFront の WebSocket の長い接続 | E2 の `signaling-via-cloudfront` |
| Safari の VP9・AV1・DD・VP8 の simulcast、Firefox・Safari の RED | E2 の `browser-capability-probe` |
| mediasoup で音声の分を下りの推定から残す方法 | E4 の `downlink-allocation` |
| 法務の確認（L1〜L8） | [intent.md](../intent.md) の表の「承認を止める spec」の前 |

## 2026-09-27：推奨案で確定

利用者の指示（「判断が要るところは推奨案でよい」）により、残っていた法務以外の判断を推奨案で確定した。法務の確認（L1〜L8）と、その結論に掛かるものは決めていない。計測や PoC が要るものは、上の持ち越しの表に残した。

| 項目 | 決定 | 理由 | 文書 |
| --- | --- | --- | --- |
| 公開 API と Webhook（E11） | MVP に含める | 基盤の Epic の草案が公開 API を MVP に入れていた | [intent.md](../intent.md)、[roadmap.md](../roadmap.md) |
| NFR-008 の「退出」 | Actor が `Left`（`Left(dropped)` を含む）か `Removed` を確定した時 | 鍵の更新の起点を、状態の正本の 1 か所に置ける | [README.md](README.md) の 3 節、[e2ee.md](e2ee.md)、[ADR-0029](../decisions/0029-mls-delivery-and-authentication-service.md) |
| K8 の目標 | S1 0.20 円、S2 0.07 円を保つ。S1 を AWS の下り 2.5 Mbps で動かすと届かないことは受け入れる。閾値（4 週続けて 10 Gbps）で Edge の構築を始める | 目標を下げると、費用の大半を決める Edge の判断の基準が消える | [capacity.md](capacity.md) の 6 節、[infrastructure.md](infrastructure.md) の 12 節、[ADR-0053](../decisions/0053-capacity-model-cost-target-and-load-bots.md) |
| Edge の運用の体制 | 最初はリモートハンドを持つコロケーションの事業者と、IP transit・BGP の運用を任せる事業者を使う。社内にネットワークの SRE の当番を作り、閾値の前に 2 人を採用する。5 Gbps の判断の点で、この形で進めるかを決める | 採用には時間がかかる。委託で始めれば閾値に間に合い、社内の当番へ移せる | [README.md](README.md) の 6 節、[infrastructure.md](infrastructure.md) の 11 節、[ADR-0050](../decisions/0050-disaster-recovery-and-edge-migration.md) |
| SLO（30 日の窓）の値 | [runbooks/README.md](../runbooks/README.md) の 1 節の値で確定 | K2〜K4 と NFR に直接つながり、他の題材と窓が揃う | [ADR-0052](../decisions/0052-media-slis-and-mos-estimation.md)、[observability.md](observability.md) |
| 災害復旧の目標 | RTO 1 時間、RPO 1 分 | 大阪で新しい会議を受ける形で、訓練で確かめられる | [ADR-0050](../decisions/0050-disaster-recovery-and-edge-migration.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md) |
| RED | distance 1 | ブラウザは冗長を 1 つしか送らない | [ADR-0017](../decisions/0017-opus-dtx-fec-red.md) |
| E2EE の外部の送り手の鍵 | KMS へ移す（鍵は 6 つ） | KMS が Ed25519 に対応し、e2ee.md の移す条件を満たした | [ADR-0047](../decisions/0047-keys-and-operator-access-to-media.md) |
| TURN の名前 | `<region>-<az>-<nn>.turn.<brand>.<domain>` | ACM のワイルドカードの証明書は、いちばん左のラベル全体にしか使えない | [network-traversal.md](network-traversal.md)、[security.md](security.md) の 5 節 |
| Firehose の上限 | 書き込みをまとめ、上限の引き上げを申請する | 東京の既定（1 MiB/秒）では S1 のピークに足りない | [capacity.md](capacity.md) の 5.4 節 |
| 組織の表の分離 | FORCE RLS（ADR-0058） | 他の題材と同じ。API の認可の漏れを DB で止める | [ADR-0058](../decisions/0058-tenant-tables-with-force-rls.md)、[data-model.md](data-model.md) |
| QA の閾値 | 電話の参加者の遅れ p95 400ms、仮想背景の IoU 0.90、画面共有の OCR 95%、`loss-20-burst` の MOS 2.6 | 根拠のある既定で、実測は記録して別の変更で見直せる | [quality.md](../quality.md) |
| 仮想背景の基準の端末 | 4 年前の中位のノート PC。E5 の着手で QA が機種を 1 台固定する | 利用者の端末の下の方で性能を守る | [clients.md](clients.md) の 14 節 |
| 待合室を省く条件 | 身元だけ。参加の鍵を持つ人にも省かせない | 参加の URL が漏れても、荒らしを待合室で止められる | [meeting-security.md](meeting-security.md) の 13 節、[signaling-and-meetings.md](signaling-and-meetings.md) の 16 節 |
| ユーザーの組織 | 1 人は 1 つの組織だけ。複数の組織は MVP の後 | 権限と設定の解決が単純になる | [accounts-and-admin.md](accounts-and-admin.md) の 11 節、[ADR-0038](../decisions/0038-organizations-users-roles-and-sso.md) |
| 契約のない組織の上限 | 同時の会議 1 つ、1 会議 100 人、1 回 60 分 | ボットで Media Node を使い切る濫用を抑える | [security.md](security.md) の 8.1 節 |
| サポートによる組織のデータの参照 | 組織の `owner`・`admin` が、対象と期限（最長 7 日）を決めて許可し、監査に残す | 運用者は組織の許可なしに内容を見ない（ADR-0047） | [security.md](security.md) の 7 節 |
| 組織ごとの品質の SLA | 約束しない | 品質は組織の回線にも左右される | [observability.md](observability.md) の 10 節 |
| 電話 | 事業者は 1 社で始める。0ABJ は使わない。案内は日本語だけ | E14 の範囲を小さく保つ。0ABJ は取得の条件が重い | [telephony.md](telephony.md) の 11 節、[ADR-0041](../decisions/0041-pstn-via-carrier-sip-trunk-and-own-gateway.md)、[ADR-0042](../decisions/0042-dial-in-numbers-ivr-and-dial-out-limits.md) |
| MVP の後に回すもの | 1:1 の 1080p、複数の画面共有、チャットの装飾、「この回以降を変える」、ダウンロードを許さない共有の HLS、E2EE の長期の鍵・送り手ごとの署名・個別のメッセージ、API の会議の中の操作、組織ごとのレート制限の引き上げ、鍵の最小・最大、複数のグループ、分けた管理のロール、デスクトップの Linux 版 | roadmap.md の延期の一覧と揃える。MVP の範囲を守る | 各領域の文書の「決定」、[roadmap.md](../roadmap.md) の延期の一覧 |
| ネットワークの経路 | ポートの範囲は 256 のまま。WebSocket を通さないプロキシの代わりの経路は作らない | 公開の規則を単純に保つ | [network-traversal.md](network-traversal.md) の 14 節 |
| 各領域の「決定」 | 各文書の「未解決の問い」の「決定」を、そのまま確定 | 統合と確認の工程で矛盾を直してある | [README.md](README.md) の 7 節の各文書 |

法務の確認を待つもの（決めていない）：L1〜L8 のすべてと、それに掛かる次のもの。録画の同意の扱い（L3）、録画・字幕でサーバーが内容に触れる範囲（L2）、外部の音声認識の事業者と大阪への切り替えの間の字幕（L6）、会議の後のチャットの保持の既定（L6）、保持の期間（L2・L4・L6・L8）、報告の添付（L2）、捜査機関への対応（L4）、電話の事業の区分・番号・緊急通報・050 の品質の条件と電話の事業者の選定（L1・L7）、外部送信の公表（L5）、仮想背景のモデルのファイルの利用の条件、DPA とサブプロセッサー（L8）。

## 2026-09-28：データモデルの統合、推奨案で確定

利用者の依頼（各題材のデータモデルを十分に設計し、ER 図を付ける）により、[data-model.md](data-model.md) を正本として完成させた（68 表、ER 図 13 個。領域ごとに [data-model/](data-model/identity.md) へ分けた）。判断が要るところは推奨案で決めた。ADR の決定の中身は変えていない。

| 項目 | 決定 | 理由 | 文書 |
| --- | --- | --- | --- |
| 内部の ID の型 | DB は `uuid` 型で 128 ビットの時刻順の ID（ULID）を持つ。外の形は接頭辞＋ Crockford base32 | ID の範囲でパーティションを切れる | [data-model.md](data-model.md) の 2.2 節 |
| Better Auth の利用者の表 | `global.auth_users` に置き、`app.users` と同じ ID で 1 対 1 | ログインの前は組織が分からない。ユーザーは組織に属する（ADR-0038・0058） | 同 11.2 節の 2 |
| PMI の作り直し | 同じ `meetings` の行の番号を替える | ban と設定を引き継ぐ | 同 11.2 節の 3 |
| Webhook の受け口と配送の記録 | アプリの持ち主の組織に属する | 送り直すのはアプリの持ち主。`webhook_*` はテナントの表のまま（ADR-0058） | 同 11.2 節の 4 |
| 監査ログの連鎖の単位 | 組織の監査と会議の監査は組織ごと、プラットフォームの監査は 1 本 | 全組織の書き込みを 1 つの行ロックに集めない | 同 11.2 節の 5 |
| `media-prod` の部品と Aurora | Composer・Recorder の結果は SQS `recording-events` で Worker が書く | `prod` の Aurora は `media-prod` を許さない（ADR-0048） | 同 11.2 節の 6 |
| Valkey を失った後の `epoch` | リースを取るときに Aurora と Gateway から下限を渡し、Media Node の `stale_epoch` の応答の最大値で取り直す | `epoch` が減らない前提（ADR-0007）を Valkey の喪失の後も保つ | 同 11.2 節の 16、ADR-0007 の注記 |
| 録画のある開催の保持 | 録画・文字起こしが残る間は、開催と同意の行を残す | 同意の証拠が録画より先に消えない | 同 11.2 節の 7 |
| 設定の項目の名前 | `settingsRegistry` の名前を正にし、短い呼び名との対応の表を置く | 領域の文書を大きく書き換えずに揃う | 同 7 節 |

持ち越し（[data-model.md](data-model.md) の 10 節）：保持の期間（法務）、すぐの会議の行をいつ消すか（PM、E6）、Better Auth の OAuth のプラグインの表（E11）、E2EE の AS の証明書を出す主体（e2ee.md と ADR-0047 の書き方の違い。E9 で Dev が揃える）。

## 2026-12-24：壊れる順番を探す見直し

芯の約束は「1 人の回線が悪い時、粗い映像になるのはその人だけである。ほかの全員は、それまでと同じに見えて聞こえる。回線が戻れば、その人の映像も戻る。運営のサーバーが 1 台止まっても、会議は少し後に続く。出た人と、出された人には、その後のことは何も見えず、聞こえない。主催者が決めたこと（ミュート、待合室、退出、終わり）は、1 回だけ、必ず効く。知らないうちに録られる人はいない。パスコードも待合室も通らずに、会議に入れる人はいない」である。この約束がどの順番で壊れるかだけを探して、層の選び方、Media Node の障害、主催者の操作、Actor の交代、会議の終わり、参加の検査、録画、E2EE の文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番を全部試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

品質の違う映像を重ねて送り、サーバーが受け手ごとに選ぶことは、正しかった。操作の順番を Meeting Actor の 1 か所で決めることも、制御の側が止まってもメディアを止めないことも、正しかった。穴は、2 つの部品の間にあった。画面に「した」と出してから、Media Node、Recorder、鍵のグループで本当にそうなるまでの間である。その間に Actor が替わるか、指示が失われると、画面と中身が食い違ったまま残った。もう 1 つは、今は使われていないものを「要らない」、返事がないものを「壊れた」と決める所である。文書のままだと、約束の壊れ方が 8 つあった。表の最後の行は、1 つの状態に 2 つの理由が重なる所を、合わせて調べて見つけたものである。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 回線が細くなった人の映像が止まる。回線が戻っても、粗いまま戻らない（DOC-531） | 全員が 720p を受けている → 180p をだれも受けないまま 5 秒たつ：送り手に、180p を止めさせる → 1 人の回線が細る：移る先の 180p がなく、映像が止まる。または、180p を受けている人の回線が途中まで戻る：だれも受けていない 360p が止まっていて、粗いまま残る。または、層を替えるためのキーフレームの要求が、2 回続けて失われる：mediasoup はもう求めないので、太い映像が細い回線に流れ続ける | 送り手は、全部の受け手の上限の層までを全部送り、それより上の層だけを止める。上限は会議の状態として持ち、つなぎ直しと Actor の交代の後に合わせ直す。層が替わるまで、1 秒ごとに求める。上げる時は、収まるいちばん上の層まで 1 回で上げる（[codecs-and-bandwidth-adaptation.md](codecs-and-bandwidth-adaptation.md) の 5.2・5.4・6.3 節、[media-server-sfu.md](media-server-sfu.md) の 5.5・7 節、[ADR-0011](../decisions/0011-forwarding-and-layer-selection.md)、[ADR-0019](../decisions/0019-bandwidth-estimation-and-layer-allocation.md)） |
| 1 人の回線が悪いだけで、関係のない会議まで途切れる（DOC-532） | 会議に 1 人だけでいる人（または、同じ会社の 2 人）の回線が悪くなる → その会議の Actor が、動いている Media Node を障害とみなす → Assignment Service が、その Node を `dead` にする → 同じ Node のほかの会議も、全部が付け替わる | その Node で受けている人の半分を超える人が報告した時だけ、障害とみなす。心拍の欠落では、新しい会議を置くのを止めるだけにする（[media-server-sfu.md](media-server-sfu.md) の 9.1 節、[ADR-0013](../decisions/0013-media-node-failover-and-reattach.md)） |
| 画面は「退出」「ミュート」なのに、音声が流れ続ける（DOC-533） | 主催者が 1 人を退出させる：全員の画面から消える → Media Node に指示を出す前に、Actor Host が止まる → 次の Actor が引き継ぐ：指示を出し直さないので、出された人は聞き続ける。または、ミュートの指示が失われる。または、ミュート、解除、ミュートと続けた時に、遅れた「解除」が最後に届く | 指示に順番の番号を付け、答えが来るまで 1 秒ごとに繰り返す。引き継いだ Actor は、Media Node を会議の状態に合わせ直す（[signaling-and-meetings.md](signaling-and-meetings.md) の 5.4・10.2 節、[media-server-sfu.md](media-server-sfu.md) の 4.2 節、[ADR-0009](../decisions/0009-host-controls-enforcement.md)） |
| 終えた会議が続く。だれもいない会議が終わらない。次の開催に、前の開催の人とチャットが出る（DOC-534） | 主催者が、全員の会議を終える → Actor Host が止まる → 次の Actor が、少し前のスナップショットから会議を続ける。または、最後の人が出る → Actor Host が止まる：次の Actor を頼む人がいないので、終わりが記録されず、録画の合成も始まらない。または、終わりを Aurora に書く → Actor Host が止まる → 同じ会議をもう一度開く：残ったスナップショットとチャットから始まる。前の開催を見た Gateway は、新しい差分を古いものとして捨てる | 終わりも、知らせる前に Aurora に書く。Worker が 1 分ごとに、持ち主のいない開催を探し、Actor に取らせる。スナップショット、チャット、Gateway が覚える `epoch` は、開催ごとに分ける（[signaling-and-meetings.md](signaling-and-meetings.md) の 5.1・5.3・10.2 節、[chat-and-reactions.md](chat-and-reactions.md) の 3.6 節、[ADR-0007](../decisions/0007-meeting-actor-lease-and-epoch.md)） |
| 待合室もパスコードも通らない人が、会議に入る（DOC-535） | パスコードのない会議で、主催者が待合室を切る → リンクだけを持つ人が入る：最後の検査は「待合室がなければ、必ずパスコードがある」と決めていて、確かめない。または、参加のトークンを受け取る → 主催者がパスコードを変える → 前のパスコードで受け取ったトークンで入る | 待合室のない時は、示したパスコードか参加の鍵を、入る瞬間に今の値と比べる。合わない人と、パスコードのない会議の人は、待合室に入れる（[meeting-security.md](meeting-security.md) の 3.2 節の 9 行目、[ADR-0031](../decisions/0031-waiting-room-and-passcode-rules.md)） |
| 画面は「一時停止中」か、何も出ていないのに、録られている（DOC-536） | 主催者が録画を一時停止する：全員の画面が「一時停止中」になる → Recorder への指示の前に、Actor Host が止まる（または、指示が失われる）：Recorder は書き続ける。または、前に同意した人の WebSocket だけが切れている間に、録画を再開する：その人の画面に表示が出る前に、声を録る。逆に、録画を始める指示が失われると、「録画中」なのに録れていない | 録るより先に表示を点け、録るのをやめた後に消す。始める時は、表示を出したと知らせてきた人の分だけを録る。止める時は、Recorder が止めたと答えてから、画面を変える。引き継いだ Actor は、配る前に Recorder に尋ねる（[recording-and-transcription.md](recording-and-transcription.md) の 7.1・7.3 節、[ADR-0027](../decisions/0027-capture-consent-and-indicators.md)） |
| E2EE の会議で、退出した人が鍵のグループに残る（DOC-537） | 1 人が退出する：Actor が、その人を外す提案を出す → ちょうど参加した人のコミットが、先に通る：提案は、出した時のエポックでしか使えない → だれも出し直さない。Actor Host が止まった時も同じ。または、コミットを配った直後に Actor Host が止まる：次の Actor が 1 つ前のエポックから続け、グループが 2 つに割れる。どの場合も、メディアの転送は Media Node が止めている。外れているのは、サーバーが侵害された時の守りである | コミットのたびと、引き継いだ時に、グループの名簿と会議にいる人を比べ、いない人が残っていれば、提案を出し直す。エポックと GroupInfo は、コミットを配る前に Valkey に書く（[e2ee.md](e2ee.md) の 6.3・6.4 節、[ADR-0029](../decisions/0029-mls-delivery-and-authentication-service.md)） |
| 止める理由が 2 つある時、1 つを解くと使える（DOC-538） | 組織の管理者が、1 人を止める → 運営も、報告を受けて同じ人を止める：理由の列は 1 つなので、片方が消える → 管理者が解く：運営の決定が残っているのに、使える。組織、公開 API のアプリ、端末の ban も、同じ形で壊れた。主催の停止は、その人が別の組織へ移ると消えた。失敗が続いて止まった Webhook の宛先は、開き直すと URL の確認を飛ばした | 運営が止める決定は、`operator_stops` に 1 件 1 行で置く。使えるかどうかは、管理者の印と、解いていない行から決める。端末の ban も、決定ごとに 1 行にする。Webhook の宛先は、開く時に確認からやり直す（[data-model/safety.md](data-model/safety.md)、[accounts-and-admin.md](accounts-and-admin.md) の 3.4 節、[api-and-webhooks.md](api-and-webhooks.md) の 7.3 節、[ADR-0032](../decisions/0032-removal-ban-suspend-and-reports.md)） |

- **採らなかった案**：
  - いちばん下の層だけは止めない。映像は止まらないが、途中の層が止まっていると、回線が戻った人が粗いまま残った。
  - 受け手が要る時に、止めた層を送り手に戻させる。約束は守れるが、頼みが Media Node、Actor、送り手と回る。制御の側が止まっている間に回線が細ると、映像も止まる。
  - どの層も止めない。約束は守れるが、送り手の上りと CPU を減らせない。
  - Media Node の障害を、心拍だけで決める。心拍と報告の両方を求める。会議ごとに決める。どれも、動いている Node から会議を移すか、音声を運んでいない Node に会議を残した。
  - 会議の `epoch` の鍵を、終わった後も Valkey に残す。順番は守れるが、Valkey を失うと同じ穴に戻る。
  - パスコードがなければ、待合室を切る操作を断る。設定の変更と互いに見合わせても、前に出したトークンが残るので、足りなかった。
  - つながっている人だけを録る。つながっていても、表示がまだ画面に出ていない間がある。
  - 自分が付けた理由だけを解けるようにする。理由の列を、管理者と運営で 1 つずつにする。運営の決定が 2 件ある時に、1 件を解くと使えた。
- **あわせて直した食い違い**：
  - 心拍が欠けただけの時の扱い。[media-server-sfu.md](media-server-sfu.md) の 9.1 節と ADR-0013 の Decision は付け替えるとし、同じ ADR の「採らない理由」と Confirmation、同じ文書の 12.2 節、[quality.md](../quality.md) は付け替えないとしていた。付け替えない方に揃えた。
  - 録画の流れの図（[recording-and-transcription.md](recording-and-transcription.md) の 4.3 節）は「会議のすべての producer」を録るとし、7.2 節は同意した人だけとしていた。7.2 節に揃えた。
  - 退出で使う、参加者の接続を閉じる呼び出し（`transport.close`）が、Media Node の API の表になかったので足した。
  - 持ち主のいない開催の後始末は、[data-model/meeting-runtime.md](data-model/meeting-runtime.md) が Worker の仕事としていたが、見つけ方を決めていなかった。決める時に、探すのは自分のリージョンの開催だけにした。待機の大阪からは、東京で動いている会議が、どれも持ち主のいない開催に見えるためである。
  - 東京の障害の後に入り直す先は、[ADR-0050](../decisions/0050-disaster-recovery-and-edge-migration.md) では大阪の新しい開催だが、開いたままの東京の開催を閉じる手順がなかった。閉じないと、新しい開催を作れない。[disaster-recovery.md](../runbooks/disaster-recovery.md) の B に足した。
- **人の判断か、実機での測定を待つもの**：
  - 会議の途中で録画を始めた時に、まだ同意していない、話している最中の人をどう扱うか（L3）。どちらでも、その人は録らない（[recording-and-transcription.md](recording-and-transcription.md) の 7.2 節）。
  - 回線が戻ってから 10 秒以内に元の層へ戻すこと（`bw-step-down`）と、同じ映像を上げる間隔を 10 秒あけること（PROP-BWE-002）が、両立するか。推定が数秒で伸びれば両立する。E4 の `downlink-allocation` で測る。
  - 東京へ戻す時に、大阪で動いている会議を閉じてよいかは、2026-12-24 に PM が決めた（この文書の最後の節）。
- **残る制限**：
  - Assignment Service が落ちている間に、会議の半分を超える人の回線が同時に悪くなると、動いている Media Node から、その会議だけが付け替わる。
  - E2EE の会議に人が次々に入る間は、退出した人を外すコミットが何度も負けうる。2 秒に収まるかは、E9 の `e2ee-rekey-on-leave` で測る。

「一人の回線が悪くても、なぜ全員の映像は乱れないのか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確かめた。モデルに入れていないのは、帯域の推定の速さ、Valkey の切り替えで最後の書き込みが失われる場合（同じ `epoch` が 2 回出る、エポックの記録が 1 つ戻る）、`svc` から `simulcast` への切り替え、付け替えの途中の再接続、500ms 前のスナップショットから戻したミュート、Stream を失った後の `chat_seq` である。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、組織の削除に当てた。

停止は、前から `operator_stops` に 1 件 1 行で持っていて、削除の求めとも別である。ただ、猶予が過ぎた組織を消すジョブは、停止を見ていなかった（DOC-555）。奪われた `owner` のアカウントから削除を求められると、調べている間に、会議の記録と録画が消える。停止が残る間は消さず、解く前に、求めを `owner` に確かめることにした（[accounts-and-admin.md](accounts-and-admin.md) の 8 節）。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：削除した人の戻り道の見直し

`admin` が削除した人が、ほかの道で戻らないかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| `admin` が削除した人が、戻ってくる（DOC-576） | `admin` がユーザーを削除する → メールアドレスも SSO の身元も消える → その人が、会社の IdP でログインする → 新しい `member` ができる | 削除した後も、メールアドレスの HMAC と SSO の身元を残し、`admin` の招待でだけ戻す（[accounts-and-admin.md](accounts-and-admin.md) の 3.4 節） |

- **戻る道は、2 つあった。** SSO のログインのほかに、確かめたドメインのメールアドレスでの登録（`domain_capture` の `auto`）でも入れた。同じ印を、両方で見る。
- **書いた後に、もう一度見る。** 先に見てから作るだけだと、見た後に外された人を、作り直した。
- **招待にも、古いものがある。** 招待を送る → 使わないまま、会社のログインで入る → 管理者が外す → 前の招待を開くと、戻れた。外した後に送った招待だけを受ける。
- **引き受けるもの**：S1 は、会社の IdP が止めたことを知れない。雇い直した人にも、招待が要る。小さな印が、組織が SSO か `domain_capture` を使う間、残る。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：リージョンを計画して移す時の、会議の閉じ方

大阪から東京へ戻す時と、年 1 回の本番の切り替えで、動いている会議をどうするかを、PM が決めた（DOC-541）。夜間に告知し、障害の時と同じに閉じて、移った先の新しい開催に入り直してもらう（[disaster-recovery.md](../runbooks/disaster-recovery.md) の G）。

- **案に足したこと**：
  - 閉じるのは、DB を移す前にする。後にすると、閉じるまでの間、主催者が人を退出させられず、入り直す人も、古い開催が残っていて入れなかった。
  - 受付は、参加の API だけでなく、Actor でも止める。前にトークンを受け取った人が、閉じたばかりの会議をまた開いた。
  - 録画の合成の頼みが outbox に残っていないことを、移す前に確かめる。残ったまま移すと、合成する部品のない大阪が受け取り、録画ができなかった。
  - 告知は 7 日前、30 分前、5 分前にする。参加できない時間の目標は 30 分にする。どちらも仮の値である。
- **引き受けるもの**：夜間に会議をしている人は、1 回入り直す。会議の間のチャット、待合室、ロックは引き継がない。
- **残る制限**：大阪で受けている間に録画ができるかは、文書に書かれていなかった（DOC-582）。下の「2026-12-24：大阪で受けている間の録画」で決めた。

起こりうる順番は、使い捨てのモデルで全部試した。会議が終わるのを待つ形は 143 通りのうち 111 で壊れ、今の形は 748 通りで壊れなかった。モデルは AI エージェントが書いたもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、だれも気づかないまま、続きが進む（DOC-589、DOC-587）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消した組織の削除が、そのまま行われる | 30 日の終わりが近い → `owner` が取り消す → 東京が止まり、取り消しは大阪に届かない → だれも見ないうちに期限が来て、消える | `owner` へもう一度知らせ、7 日たつまで、消す仕事を動かさない |
| 担当が止めたアカウントや会議の主催が、また使える | 担当が止める → 東京が止まる → 大阪が受け付けを開ける → 会議を開く | 開ける前に、決めた担当に聞いて入れ直す。対象ごとに、最後の決定だけを当てる |
| 止めた人が戻ったことを、だれも知らない | 管理者が利用者を止める → 東京が止まる → 元に戻っているのに、したつもりでいる | 失った時刻の範囲を知らせ、もう一度確かめてもらう |

- **待ちの間は閉じているものでも、安全ではなかった。** だれかが見れば気づくが、猶予の最後に取り消した時は、見る前に消える。
- **もう一度知らせるだけでは、足りなかった。** 知らせを読む前に、消す仕事が動く。
- **した順に全部やり直すと、壊れた。** 担当が止めてから解いたものを、また止める。最後の決定だけを当てる。
- **残る制限**
  - 知らせを 7 日の間にだれも読まなければ、消える。7 日は、この見直しで置いた値である。
  - 自動で掛かった停止には、入れ直す担当がいない。同じ動きがあれば、また掛かる。
  - 知らせてから本人が直すまでの間は、外したものが使える。狭める操作を別の記録にも書く形（[Linear の ADR-0058](../../../linear/docs/decisions/0058-dr-permission-narrowing-journal.md)）にすれば短くなるが、費用と遅れが増えるので、Dev の判断に残した（DOC-588）。
- **引き受けるもの**：計画外の切り替えの後、組織の削除が、最長 7 日延びる。

起こりうる順番は、題材に共通の使い捨てのモデルで全部試した。猶予の最後の取り消しは、前の形で 17 通りのうち 3、知らせるだけで 53 通りのうち 7 で壊れ、直した形は 45 通りで壊れなかった。停止と、外した人は、66 通りのうち 15 で壊れ、直した形は 73 通りで壊れなかった。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：大阪で受けている間の録画

大阪で受けている間にクラウド録画ができるかを、文書は書いていなかった（DOC-582）。録画の部品とバケットは、東京にしかない。PM が、使えないと書き、画面でも始められなくすることに決めた。その形を試すと、ほかにも穴があった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 「録画中」と出て全員が同意したのに、何も残らない（DOC-582） | 大阪で受ける → 主催者が録画を始める → 全員に、表示と同意の画面が出る → 録る部品がないので、3 回試して止まる | 始める前に断る。ボタンを押せない形にし、理由を出す（[recording-and-transcription.md](recording-and-transcription.md) の 4.2 節の 3 行目） |
| 自動の録画の会議が、録画されないまま終わる（DOC-582） | 予定に自動の録画を付ける → 大阪で会議が始まる → 断られる → ボタンを押した人がいないので、だれも気づかない | 録画していないことを、主催者と共同主催者に知らせる |
| 合成を待つ録画が、いつまでもできない（DOC-590） | 録画中か、合成を待つ間に、東京が止まる → 大阪の Worker が、合成の頼みを、だれも読まない待ち行列へ渡す → 東京へ戻しても、頼みは送った後なので、動かない | 頼みを outbox に残す。東京へ戻した後に、合成を頼み直す（[disaster-recovery.md](../runbooks/disaster-recovery.md) の B の 3 と G の 7） |

- **ボタンを押せなくするだけでは、足りなかった。** 自動の録画は、ボタンを通らない。
- **人が切り替えるフラグも、壊れた。** 大阪へ移した後に入れ忘れると、1 行目と同じになる。東京へ戻した後に外し忘れると、録れるのに断る。Actor が、自分のリージョンの設定で決める。
- **「残りが 0 件になるまで待つ」が、東京へ戻す時には終わらなかった。** 前の回に G へ足した確かめである。大阪では合成が進まないので、待っても 0 件にならない。東京から大阪へ移す時だけにした。
- **案に足したこと**：止まった録画を、東京へ戻した後に合成する。[ADR-0050](../decisions/0050-disaster-recovery-and-edge-migration.md) は「失う」としていたが、上げ終わった区切りは東京の S3 に残っている。
- **残る制限**
  - 上げ終わる前の区切りは失う。東京の S3 が失われた時は、録画も失う。
  - 計画外の切り替えでは、自動の録画を付けた主催者に、前もって知らせられない。会議を開いた時に分かる。
- **引き受けるもの**：大阪で受けている間は、録画の要る会議を開けない。

起こりうる順番は、使い捨てのモデル 2 つで全部試した。録画を始める側は、前の形で 15 通りのうち 2、ボタンだけの形で 15 通りのうち 1、人が切り替えるフラグで 44 通りのうち 10 で壊れ、今の形は 15 通りで壊れなかった。合成を待つ側は、前の形で 25 通りのうち 11 で壊れ、今の形は 30 通りで壊れなかった。字幕は録画と同じ表を使うので、別には試していない。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
