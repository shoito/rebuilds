---
status: accepted
date: 2026-10-10
---

# ADR-0042: 運送会社のイベントを 5 段の順位と 5 つの例外に変換し、配送の行の `max_rank` より高いイベントだけで進める。順位 1 以上のイベントは引き受けを含むとみなし、取引には `carrier_accepted` を先に渡す。照会は受け付けと引き受けの後 6 時間ごと、自動完了の 24 時間前にも 1 回。取り消し後の引き受けは例外として運用へ

## Context

- [ADR-0006](0006-shipping-orchestration-via-carriers.md) は、正規のイベントと順位（`label_created` 0 < `accepted` 1 < `in_transit` 2 < `out_for_delivery` 3 < `delivered` 4）、例外（`returned_to_sender`、`lost`、`damaged`、`held_at_office`）、inbox、6 時間ごとの照会、匿名配送は `accepted` を `shipped` の条件にすることを決めた。
- Webhook は遅れ、順序が入れ替わる。`accepted` の通知が欠け、`in_transit` や `delivered` が先に届くことがある。`accepted` だけを条件にすると、品が届いているのに取引が `paid` のまま止まる。
- 遅れて届いた `accepted` の時刻は、`auto_receive_at`（発送の 9 日後の 13 時）の基準を早めうる。
- 取引の取り消しと、売り手の持ち込み（引き受け）が競合しうる。
- 自動完了の直前に、配達済みや例外を取りこぼしていると、買い手の受け取りの前に売上金が動く。
- 受け取りの拒否（`refused`）を例外リストが持っていない。

## Options

1. **順位 1 以上のイベントは引き受けを含むとみなして補う。期限は前に動かさない。例外は順位の外で運用へ**
2. 本物の `accepted` が届くまで待つ（照会で取りに行く）
3. 売り手の発送通知で `shipped` にし、運送会社のイベントで確認する

## Decision

1 を採用する。詳細と例は [shipping-integrations.md](../architecture/shipping-integrations.md) の 5・6 節。

- 順位は ADR-0006 のとおり。例外に `refused` を追加した（5 つ）。例外は順位の外で、記録して運用の待ち行列に入れ、`shipped`・`delivered` の取引には `carrier_exception` を渡す。`delivered` の後の例外は記録だけにする。

> 2026-10-10 の注記：統合工程で、ADR-0006 の本文と Confirmation、[quality.md](../quality.md) の 2.2.1 節 D、[security.md](../architecture/security.md) の 3.2 節をこの読み方に揃えた。

- `max_rank` が 0 のときに順位 2〜4 のイベントが来たら、`accepted` を補い（`implied = true`、時刻はもとのイベントの時刻）、取引に `carrier_accepted` を先に渡す。ADR-0006 の「`accepted` のない匿名配送は `shipped` にならない」を「順位 1 以上の運送会社のイベントのない配送は `shipped` にならない」と読む。売り手の操作だけでは補わない。
- 後から届いた本物の `accepted` は記録し、画面の発送日を直してよいが、`auto_receive_at` を前に動かさない（[ADR-0025](0025-transaction-decision-table-and-deadline-pause.md)）。
- 例外のイベントも引き受けを含む。`max_rank` が 0 なら `accepted` を補い、`carrier_accepted`、`carrier_exception` の順に渡す。
- 取引へのイベントは、取引の応答を得るまで渡し続ける。inbox の行は、応答を得てから `processed` にする。冪等キーは `<carrier_inbox_id>:<取引への事象>`。
- 照会：受け付けの後と引き受けの後 6 時間ごと。加えて、QR の期間の終わりの後に 1 回、取引の `auto_receive_at` の 24 時間前に 1 回。引き受けから 30 日で止め、運用へ。Webhook のある運送会社は 12 時間まで伸ばせる。
- 取り消し後に順位 1 以上のイベントが来たら、取引には渡さず、配送を `exception`（`shipped_after_cancel`）にして運用へ。発送前の取り消しは先に受け付けを閉じるので、来るのは、閉じた QR を運送会社が引き受けたときだけになる（[ADR-0027](0027-cancellation-rules-and-listing-restoration.md)）。

> 2026-12-23 の注記：例外、取引への渡し方、QR の期間の終わりの照会の 3 つを足した。前は、(1) 配送の行を進めた後、取引へ渡す前に処理が止まると、やり直しでは順位が上がらず、取引は `paid` のまま残った。(2) 差出人への戻りが引き受けより先に届くと、取引は例外を断り、後の引き受けだけで `shipped` になって、品が戻った売り手に代金が渡った。(3) 最後の照会後に渡した荷物の Webhook が欠けると、引き受けが分からなかった。どれも使い捨てのモデルで確認した。

### 他の案を選ばなかった理由

- **2**：照会の間隔（6 時間）の分、配達済みの品の取引が `paid` に止まり、NFR-013（p95 60 秒）を守れない。
- **3**：偽の発送（運送会社に渡さずに発送の通知）を許す。ADR-0006 の決定に反する。

## Consequences

- 良くなること：
  - 欠けた `accepted` で取引が止まらない。偽の発送の保護は、運送会社のイベントを条件にすることで保つ。
  - 遅れたイベントで期限が早まらない。
- 引き受けるコスト：
  - 補った引き受けの時刻は本物より遅いことがあり、自動完了が少し遅れる（買い手に有利な向き）。
  - 自動完了前の照会で、1 取引 1 回の照会が増える。

## Confirmation

- プロパティベーステスト：PROP-SHP-001（前にだけ進む）、PROP-SHP-002（偽の発送なし）、PROP-SHP-003（収束）、PROP-SHP-005（期限を早めない）を `carrier-sim` で。
- 表駆動テスト：運送会社ごとの対応表、例外の扱い。
- 競合の試験：取り消しと引き受けの同時、自動完了の期限と `lost` の同時。
