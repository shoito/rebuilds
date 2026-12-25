---
status: accepted
date: 2026-09-27
---

# ADR-0004: 既定は DTLS-SRTP のホップごとの暗号化にし、選べる E2EE は SFrame と MLS で作る

## Context

WebRTC のメディアは、必ず DTLS-SRTP で暗号化される（[RFC 8827](https://www.rfc-editor.org/rfc/rfc8827)）。ただし、SFU は参加者ごとに DTLS を終端するので、サーバーの上ではメディアが平文になる。これは、次の機能に必要である。

- クラウド録画（サーバーで合成する）
- ライブ字幕と文字起こし（サーバーで音声を認識する）
- 電話からの参加（SIP の音声との変換）
- 後の AI の要約

一方で、機密の会議では「サーバーの運営者も内容を見られない」ことが求められる。

本家 Zoom は、選べる E2EE を提供している。

- 設計は公開の白書にある（[zoom-e2e-whitepaper](https://github.com/zoom/zoom-e2e-whitepaper)、最新は v4.7、2025-06-24。2026-09-27 に確認）。参加者のうち 1 人（リーダー）が会議の鍵を配り、AES-GCM で暗号化する。
- E2EE の会議では、AI の機能、クラウド録画、会議の前後のチャット、ライブ配信、ライブの文字起こし、投票、アプリ、ホワイトボードなどが使えない。参加者は 1,000 人まで（[End-to-end encryption for meetings](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065408)、2026-09-27 に確認）。

標準の部品は次のとおり（いずれも 2026-09-27 に確認）。

- **SFrame**（[RFC 9605](https://www.rfc-editor.org/rfc/rfc9605)、2024-08）：エンコードした後のフレーム全体を暗号化する。SFU は、転送の判断に必要なメタデータ（RTP のヘッダーと拡張）だけを読める。
- **MLS**（[RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html)、2023-07）：2 人から数千人のグループの鍵を、前方秘匿性と侵害後の安全性を保って更新する。メッセージを配る Delivery Service（DS）は、ほぼ信頼しない前提で設計されている。資格情報を検証する Authentication Service（AS）は信頼する前提。
- **Encoded Transform**（[WebRTC Encoded Transform](https://www.w3.org/TR/webrtc-encoded-transform/)、Working Draft）：ブラウザで、エンコードした後のフレームを JavaScript か SFrame の変換に通す API。`RTCRtpScriptTransform` は Chrome・Edge 141、Firefox 117、Safari 15.4 から使える（[caniuse](https://caniuse.com/mdn-api_rtcrtpscripttransform)。[ADR-0021](0021-web-client-browser-support.md)）。組み込みの `SFrameTransform` の対応はブラウザごとに違う（[ADR-0028](0028-sframe-encoded-transform-and-dependency-descriptor.md)）。
- **OpenMLS**（[openmls](https://github.com/openmls/openmls)）：RFC 9420 の Rust の実装。MIT。WebAssembly にできる。

## Options

1. **既定はホップごとの暗号化（DTLS-SRTP）。E2EE は会議ごとに選べ、SFrame と MLS で作る**
2. **すべての会議を E2EE にする**
3. **E2EE は作るが、鍵の配布は本家に似た独自の方式（リーダーが配る）にする**
4. **E2EE を作らない**

## Decision

1 を採用する。

- **既定の会議は、DTLS-SRTP でホップごとに暗号化する。** 通信は常に暗号化されるが、Media Node・Recorder・Transcriber はメディアを扱える。利用者の画面では「暗号化（標準）」と表示し、E2EE と混同させない。サーバーで平文のメディアを扱う範囲は、通信の秘密の整理（intent.md の L2）に従う。
- **E2EE は、主催者が会議ごとに選ぶ。** 組織の管理者が許可したときだけ選べる。
  - メディアは SFrame で暗号化する。Web では Encoded Transform を使う。SFrame の鍵は、MLS のグループのシークレットから導く（エクスポーター）。
  - 鍵管理は MLS で行う。サーバー（シグナリング）は DS の役を務め、MLS のメッセージを順序付けて配るだけにする。参加者の資格情報は、本システムのアカウントの端末ごとの署名鍵で作り、AS の役は本システムが持つ。
  - 参加・退出のたびに MLS のグループを更新し、新しい鍵に切り替える。退出（Meeting Actor が `Left` か `Removed` を確定した時。切断の猶予の 60 秒間は、まだ退出ではない）から 2 秒以内に切り替える（NFR-008、[ADR-0029](0029-mls-delivery-and-authentication-service.md)）。
  - 参加者は、MLS のエポックから導いた「会議のセキュリティのコード」を画面で見て、互いに読み上げて確認できる。AS（本システム）が偽の参加者を作る攻撃は、このコードの照合で見つける前提にする。
  - 会議の中のチャットも、MLS のアプリケーションのメッセージとして暗号化し、シグナリングの `e2ee.app` で送る。Actor は暗号文を中身を見ずに `chat_seq` で順序付けて配り、取りこぼしを埋めるために Valkey には暗号文だけを置く。個別のメッセージは、MLS のグループの全員が復号できるため、E2EE の会議では使えなくする（[ADR-0036](0036-in-meeting-chat-ordering-and-retention.md)）。
- **E2EE の会議では、サーバーで内容を扱う機能を動かさない。** クラウド録画、ライブ字幕と文字起こし、電話からの参加、AI の機能。主催者が E2EE を選ぶ画面で、使えなくなる機能を示す。端末の上での録画（ローカル録画）は、後の Epic で検討する。
- **E2EE の会議の参加者の上限**は、S1 で 100 人（通常の会議と同じ）。MLS の更新の遅れを計測してから、上限を上げる。
- **Encoded Transform に対応しないブラウザは、E2EE の会議に入れない。** 入れない理由を画面に示す。
- 2 は、録画・字幕・電話からの参加という、企業の会議の主な機能を失う。
- 3 は、本家に近いが、鍵の配布の安全性を自分で証明する必要がある。標準の MLS は、形式的な分析と実装が揃っている。
- 4 は、機密の会議の要求に応えられない。

## Consequences

- 良くなること：
  - 既定の会議では、録画・字幕などの機能を制限なく使える。
  - E2EE の会議では、サーバーの運営者と Media Node の侵害から、メディアとチャットの内容を守れる。
  - 暗号の方式が標準（RFC 9605、RFC 9420）で、実装（OpenMLS）も既存のものを使える。
- 引き受けるコスト：
  - E2EE の会議では、SFU は RTP のヘッダーと拡張だけで転送を判断する。mediasoup は VP8 のキーフレームと層をペイロードの先頭で判定するので、フレーム全体を暗号化する SFrame では判定できなくなる。そこで、送り手に Dependency Descriptor を平文のヘッダー拡張で送らせ、mediasoup に VP8・VP9 でも DD からキーフレームと層を判断する処理を追加する（[ADR-0028](0028-sframe-encoded-transform-and-dependency-descriptor.md)）。RED と同じく、mediasoup のフォークの差分になる。
  - 参加者の出入りが激しい会議では、MLS の更新が頻繁になる。更新をまとめる工夫が必要である。
  - 参加者の一覧（誰が会議にいるか）のメタデータは、サーバーに見える。
  - ブラウザの対応の差で、E2EE の会議に入れない参加者が出る。

## Confirmation

- 結合試験：E2EE の会議で、Media Node が受け取る RTP のペイロードを保存し、復号できないこと（SFrame の形で、鍵がサーバー側のどこにもないこと）を確認する。
- プロパティベーステスト：任意の参加・退出の列で、退出した参加者の鍵では、退出後のエポックのフレームを復号できない。
- 試験：E2EE の会議で、録画・字幕・電話からの参加を始めるリクエストが、サーバーで拒否される。
- レビュー：E2EE の鍵、MLS のシークレット、SFrame の鍵を、ログ・トレース・メトリクスに出していないこと。
