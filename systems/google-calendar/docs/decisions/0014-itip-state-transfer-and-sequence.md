---
status: accepted
date: 2026-10-04
---

# ADR-0014: 内部の iTIP のメッセージは受け手に表示してよい形の予定オブジェクトの全体を運び、新旧を `(SEQUENCE, 主催者のバージョン)` で決める。`SEQUENCE` は RFC 5546 の 2.1.4 節の項目に場所と参加者の削除を追加して上げ、日時が変わったら出欠を `needs_action` に戻し、戻す前の `SEQUENCE` への返事は捨てる

## Context

[ADR-0006](0006-organizer-and-attendee-copies.md) は、参加者ごとにコピーを持ち、主催者のコピーを正にし、内部の iTIP のメッセージ（`REQUEST`・`CANCEL`・`REPLY`）で配ると決めた。新旧は `(SEQUENCE, DTSTAMP)` で判定する。

細部が決まっていない。

- **メッセージの中身**：iTIP は、変えた回だけの `REQUEST`（`RECURRENCE-ID` 付き）も、系列全体も送れる。差分を送ると、1 通が欠けたときにコピーが戻らない。
- **同点**：`DTSTAMP` は時計の時刻で、複数の Writer の時計のずれや、同じミリ秒の変更で同点や逆転が起きうる。
- **`SEQUENCE` を上げる変更**：RFC 5546 の 2.1.4 節は、DTSTART・DTEND・DURATION・DUE・RRULE・RDATE・EXDATE・STATUS の変更で上げることを求める（MUST）。[ADR-0006](0006-organizer-and-attendee-copies.md) の一覧は、場所と参加者の削除を含み、STATUS と DURATION を書いていない。
- **出欠を戻すか**：日時が変われば、前の返事は前の日時に対するものである。本家が戻すかは確認できなかった（未検証。[Events resource](https://developers.google.com/workspace/calendar/api/v3/reference/events)、2026-10-04 に確認）。
- **遅れた返事**：日時を変えた後に、前の日時への返事が届く。

## Options

メッセージの中身：

1. **予定オブジェクトの全体（状態の転送）**
2. 変えた部分だけ（差分）

出欠を戻すか：

- a. **日時・規則変更で、主催者以外の人の出欠を `needs_action` に戻す**
- b. 戻さない

## Decision

1 と a を採用する。詳細は [invitations-and-itip.md](../architecture/invitations-and-itip.md) の 5・6 節。

- 内部の `REQUEST` は、受け手に表示してよい形（`can_see_other_guests` を適用したもの）の予定オブジェクトの全体を運ぶ。回だけの参加者には、その回だけを運ぶ。256 KiB を超えたら S3 に置く。
- 内部の新旧は `(SEQUENCE, 主催者のバージョン)` で決める。主催者のバージョンは変更ごとに 1 ずつ増え、時計に左右されない。外部とのやりとりは RFC 5546 の 2.1.5 節の `(SEQUENCE, DTSTAMP)` に従い、回のメッセージは系列の `SEQUENCE` より小さければ捨てる。
- `SEQUENCE` を上げる：DTSTART・DTEND・DURATION・TZID・RRULE・RDATE・EXDATE・STATUS（RFC 5546 の 2.1.4 節）、LOCATION と参加者の削除（[ADR-0006](0006-organizer-and-attendee-copies.md)）。タイトル・説明・参加者の追加・出欠・tzdb の計算し直しでは上げない。
- DTSTART・DTEND・DURATION・TZID・RRULE・RDATE の変更では、主催者以外の人の参加者の出欠を `needs_action` に戻し、`reset_sequence` を記録する。会議室は排他制約で決め直す。`REQUEST` の受け手の行に `reset_sequence`（系列と回ごと）を入れ、受け手のコピーは、それより小さい `SEQUENCE` にした自分の返事を `needs_action` に戻す。回の返事は、系列の値とも比べる。系列の変更では、回ごとの行も戻す。
- 返事は、参加者と回ごとに `(reply_sequence, reply_dtstamp)` の新しいものが勝つ。`reply_sequence < reset_sequence` の返事は捨て、最新の `REQUEST` を再送する。
  - 系列の返事は、それより古い回ごとの返事を上書きする。ただし、`reset_sequence` がその返事の `SEQUENCE` より大きい回の行は残す。系列の返事より古い回の返事は捨てる。
  - 主催者のコピーにもうない回への返事は捨てる。上書きを作らない。

> 2026-12-24 の注記：初めは、返事の届いた回に上書きがなければ作り、系列の返事で古い回の行をすべて消し、受け手のコピーは「出欠を戻す変更」の `REQUEST` が届いた時にだけ出欠を戻すとしていた。取り消しと入れ違いに届いた返事で、取り消した回がよみがえった。動かす前の系列への承諾が、動いた回の新しい日時への承諾になった。後の `REQUEST` が日時を変えた `REQUEST` を追い越すと、参加者は返事を求められなかった（使い捨てのモデルで確認した）。

- 適用方法の全体を決定表 DT-ITIP-001 にする。

### 他の案を選ばなかった理由

- **2（差分）**：1 通の欠落でコピーが戻らず、照合ジョブまで食い違いが残る。入れ替わりで差分を適用する順が崩れる。
- **b（戻さない）**：10:00 に承諾した人が、15:00 に動いた後も承諾に見え、主催者は来ない人を数える。

## Consequences

- 良くなること：
  - 重複・入れ替わり・欠落があっても、最後に届いた新しいメッセージでコピーが収束する。照合ジョブも同じメッセージを再送するだけでよい。
  - 時計のずれで新旧を誤らない。
  - 遅れて届いた前の日時への返事が、新しい日時の出欠として効かない。
- 引き受けるコスト：
  - 大きな系列（上書きが多い）のメッセージが大きい。S3 に置く分の遅れがある。
  - 日時の変更のたびに、参加者に返事のやり直しを求める。画面で「前は承諾していた」を示して、返事を軽くする（clients.md）。
  - STATUS と DURATION を `SEQUENCE` の対象に追加した。統合工程で [ADR-0006](0006-organizer-and-attendee-copies.md) の一覧もこの ADR に揃えた（2026-10-04）。

## Confirmation

- 表駆動テスト：DT-ITIP-001（適用方法）、DT-ITIP-002（`SEQUENCE` と出欠を戻す）。
- プロパティベーステスト（配送のシミュレーター）：PROP-ITIP-001（収束）、PROP-ITIP-002（返事は 1 回だけ効く）、PROP-ITIP-003（古いメッセージは効かない）、PROP-ITIP-007（返事と変更の行き違い）。
- 相互運用試験：日時の変更後、外部のカレンダーが出欠を戻すかを記録する。
