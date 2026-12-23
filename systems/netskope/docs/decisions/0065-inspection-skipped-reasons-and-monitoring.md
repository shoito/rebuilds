---
status: proposed
date: 2026-12-21
---

# ADR-0065: inspection_skipped の理由のコードと、見張りと、古さの知らせを決める

## Context

検査を飛ばして通した取引は、必ず `inspection_skipped` と理由のコードを記録する（[ADR-0004](0004-fail-open-and-fail-closed.md)、AGENTS.md）。理由のコードの形、記録の置き場所（PoP とクライアント）、見張りの仕方を決める。

- PoP の外で検査を飛ばす経路がある：どの PoP にも届かないときの直接の通信（`balanced`・`availability_first`）、キャプティブポータルの窓（[ADR-0015](0015-network-location-and-captive-portal.md)）。クライアントが記録しなければ、黙って通す経路になる。
- 理由のコードが自由な文字列だと、部品ごとに揺れ、集計と見張りができない。
- 制御の面の障害の間、PoP は古いバンドルで執行を続け、15 分で Ops に知らせる（ADR-0004）。何の古さを見るかを決めていない。

## Options

1. 理由を自由な文字列で書く
2. **理由を `(component, cause)` の閉じた列挙の組で書き、クライアントの直接の通信もクライアントが記録して後で送る**
3. クライアントの直接の通信は件数だけを数える

## Decision

2 を採用する。

### 理由のコード

- 形：`<component>.<cause>`。
  - `component`：`leaf_cert`、`malware_scan`、`dlp_inline`、`async_copy`、`client_steering`
  - `cause`：`timeout`、`error`、`circuit_open`、`queue_full`、`index_pending`、`oversize`、`disabled`、`unreachable`、`no_pop`、`captive_portal`
- 組の一覧（使ってよい組）は `failure-mode` の crate が持ち、DT-FAIL-001 の各行が返す組と一致させる。一覧の外の組は型で作れない（[ADR-0063](0063-failure-table-rows-and-override-precedence.md)）。
- イベントの項目は [ADR-0011](0011-event-logs-privacy-and-retention.md) の取引の項目に、`inspection_skipped`（真偽）と `skip_reason`（上の組）と `failure_profile`（型）を足す。伏せ方は ADR-0011 と同じ。

### クライアントの記録

- クライアントは、PoP を通さずに通した接続（`client_steering.no_pop`、`client_steering.captive_portal`）を、時刻、送り先の名前（なければ IP）、大きさ、理由で手元に記録する。URL の道と中身は記録しない（見えないため）。
- 手元の記録は 7 日か 10 万件まで（端末の鍵で暗号化）。あふれたら古いものから捨て、捨てた数を残す。PoP に届いたら流れで送り、PoP の `log-spool` が他のイベントと同じく伏せてから送る。
- 例外の一覧に当たった直接の通信は、検査の対象外として決めたものなので `inspection_skipped` にしない。件数だけを数える（[ADR-0014](0014-client-traffic-capture-per-os.md)）。

### 見張り

- `inspection_skipped` の率を、`(PoP, component, テナント)` ごとに 5 分の窓で数え、過去 7 日の同じ曜日・時間の値を平常とする。平常の 3 倍でチケット、10 倍で呼び出し（[runbooks/README.md](../runbooks/README.md) の 1 節）。
- テナントは、管理の画面で、理由のコードごとの件数と、サーキットブレーカーの開いた時間を見られる。利用者ごとの表示は、法務の L5 の結論の後に決める（P27。2026-12-23 に PM が決定）。SIEM への書き出しにも含める。

### 古さの知らせ

| 見るもの | 知らせ | 執行 |
| --- | --- | --- |
| ポリシーのバンドル（最後の知らせからの時間） | 15 分で Ops にチケット | 変えない（ADR-0004） |
| 目録のバンドル・分類のバンドル | 24 時間でチケット（公開は平日に 1 回） | 変えない |
| ID の差分（利用者と組、端末の失効） | 15 分でチケット。NFR-012（p95 5 分）を外れることを Ops とテナントに知らせる | 変えない |
| 端末の証明書の更新（`identity-sync` に届かない） | 制御の面の停止が 24 時間を超えたら呼び出し | 端末の証明書は 7 日で切れる（[ADR-0012](0012-identity-federation-and-user-binding.md)）。切れた端末は PoP に入れず、「どの PoP にも届かない」の行になる |

### 他の案を選ばなかった理由

- **1**：集計と見張りができない。エージェントが新しい理由の文字列を足して、新しい通す経路を作れる。
- **3**：どの送り先へ検査なしで出たかが分からず、後で調べられない。

## Consequences

- 良くなること：
  - 検査を飛ばした通信は、PoP でもクライアントでも、決まった形で記録に残る。
  - 古さの知らせで、制御の面の障害の影響（取り消しの遅れなど）を前もって見える。
- 引き受けるコスト：
  - クライアントの手元の記録は、PoP に届くまで送れない。届かない時間が長いと捨てる。
  - 端末の証明書の期限（7 日）は、制御の面の長い停止で切れる。制御の面の RTO 4 時間（[runbooks/README.md](../runbooks/README.md) の 1 節）で、この場合を避ける。

## Confirmation

- 性質（PROP-FAIL-003）：`decide_on_failure` が通す結果を返したとき、イベントに `inspection_skipped` と一覧の中の理由のコードが必ずある。
- 障害の注入：PoP を両方止めて `balanced` の端末で通信し、PoP が戻った後に、クライアントの記録がイベントとして保管に届く。
- 漏れの経路の表（[quality.md](../quality.md) の 2.2.1 節 G）に、クライアントの手元の記録の行を足す。
