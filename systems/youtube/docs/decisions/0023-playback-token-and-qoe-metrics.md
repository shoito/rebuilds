---
status: accepted
date: 2026-10-10
---

# ADR-0023: 再生の API は Ed25519 の再生トークン（10 時間）と HMAC のエッジのトークン（6 時間）を返す。QoE は `play_intent` から `first_frame` までを開始時間とし、再バッファの割合は開始とシークの待ちを除いて数え、イベントは `watch-events` に載せる

## Context

- [ADR-0007](0007-two-phase-view-counting.md) は、再生の API が出した再生トークン（`video_id`、視聴者、端末の識別子のハッシュ、時刻、署名、10 時間）をイベントに付けると決めた。[ADR-0005](0005-cdn-and-origin-strategy.md) は、セグメントとマニフェストを 6 時間の署名付きの URL で配り、エッジで確認すると決めた。
- 再生トークンは `event-collector`・`license-proxy`・`api` が確認する。エッジのトークンは CDN のエッジ関数が確認する。エッジ関数で使える暗号の種類は限られる（HMAC は使えると見込み、公開鍵の署名は**未検証**）。
- NFR-003・NFR-004 の指標（開始時間、再バッファの割合）は、定義の細部（広告、シーク、開始前の離脱）で値が大きく変わる。定義を先に決めないと、計測と目標がずれる。

## Options

トークン：

1. **2 つ（再生トークンは Ed25519、エッジのトークンは HMAC）**
2. 1 つ（HMAC）をすべてで使う
3. 1 つ（Ed25519）をすべてで使う

QoE のイベントの流れ：

- a. **`watch-events` に載せ、視聴の計測と同じ流れで集める**
- b. 別の計測の口と流れを持つ

## Decision

1 と a を採用する。詳細は [playback-and-abr.md](../architecture/playback-and-abr.md) の 4・7 節。

- 再生トークン：`v`・`u`・`d`・`caps`・`rg`・`drm`・`sid`・`iat`・`exp`（10 時間）。Ed25519 の鍵は 2 つを並べて回す。ヘッダーは `<Brand>-Playback-Token`。
- エッジのトークン：`video_id`・`caps`・許す地域・`exp`（6 時間）・鍵の番号。HMAC-SHA256。形は [ADR-0025](0025-edge-token-signing-and-cache-keys.md)。
- エッジのトークンの期限の 10 分前に、プレイヤーは再生の API を呼び直す（`playable()` を再び通る）。
- イベント：`play_intent`、`first_frame`（ADR-0007 の `play_start` を兼ねる）、`start_failure`、`rebuffer`、ハートビートの段ごとの秒数を足す。
- 指標の定義：
  - 開始時間 = `first_frame − play_intent`（再生前の広告を除く）
  - 開始の失敗 = `start_failure` ÷ `play_intent`（30 秒より前の離脱は別に数える）
  - 再バッファの割合 = Σ 止まった時間 ÷（Σ 再生 ＋ Σ 止まった時間）、開始とシークの待ちを除く
  - 平均の VMAF = 再生した秒ごとの段の VMAF の時間の加重平均（電話はスマートフォンのモデル）

### 他の案を選ばなかった理由

- **2（HMAC だけ）**：エッジ・`event-collector`・`license-proxy` のすべてに同じ秘密鍵を配る。どこか 1 つの漏れで、すべてのトークンを作れる。
- **3（Ed25519 だけ）**：エッジ関数で確認できる保証がない（**未検証**）。確認できたら 1 つにまとめる ADR を書く。
- **b（別の流れ）**：同じ再生トークン・端末の識別子・IP アドレスの粗くし方を、2 つの経路で別に持つことになる。

## Consequences

- 良くなること：
  - 秘密鍵はエッジの HMAC の鍵だけで、範囲は配信の URL に限られる。
  - QoE と視聴の計測が同じイベントから作られ、CDN・ISP・端末の切り口がそろう。
- 引き受けるコスト：
  - 2 つのトークンの鍵の回しを運用する。
  - `watch-events` の量が QoE のイベントの分だけ増える（ハートビートに値を足す形にして、件数は増やさない）。

## Confirmation

- プロパティベーステスト：PROP-QOE-001（イベントの順序によらず集計が同じ）。
- 表駆動テスト：DT-QOE-001（指標の定義）。
- 結合テスト：改ざん・別の `video_id` のトークンが、`event-collector`・`license-proxy`・エッジで拒否される。期限切れのトークンが `license-proxy` とエッジで拒否される。

> 2026-12-24 の注記：前は、`event-collector` も期限切れのトークンを拒否するとしていた。端末がためたイベントの再送は 30 時間まで受ける（[ADR-0034](0034-watch-event-envelope-and-ingest.md)）ので、`event-collector` だけは、期限でなく `sid` の作成からの時間で締め切る。
