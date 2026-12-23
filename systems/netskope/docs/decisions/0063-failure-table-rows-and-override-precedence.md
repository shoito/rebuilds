---
status: proposed
date: 2026-12-21
---

# ADR-0063: 障害の決定表の行の形と、上書きの解決の順を決める

## Context

[ADR-0004](0004-fail-open-and-fail-closed.md) で、障害の時の開け閉めを部品 × トラフィックの種類の決定表と 3 つの型で決め、テナントが行ごとに上書きできるとした。実装の前に、次を決める。

- 表の 1 行を何で引くか（鍵）と、結果に何が入るか。
- 上書きが重なったとき（事務所の中と外、端末の組）にどれが勝つか。
- どの行を上書きできないか。上書きで選べる結果の範囲。
- ADR-0004 の表にない部品の障害（PoP の過負荷、テナントの検査の待ちのあふれ、「後で調べる」の写しを送れない、キャプティブポータル）をどの行で扱うか。

決め方が曖昧だと、`decide_on_failure` の実装ごとに解釈が分かれ、表どおりの振る舞い（NFR-006）を確かめられない。

## Options

上書きの解決：

1. **後に書いた上書きが勝つ**（管理の画面の並びの順）
2. **より狭い範囲の上書きが勝つ**（端末の組と場所の両方 ＞ 端末の組だけ ＞ 場所だけ ＞ 型の既定）
3. **最も厳しい結果が勝つ**（止める ＞ 通す）

ADR-0004 にない障害：

- a. 部品のコードが、近い行を自分で選ぶ
- b. **表に行を足し、足した行を明示する**

## Decision

2 と b を採用する。

### 行の鍵と結果

- 鍵：`(component, traffic_class)`。`component` と `traffic_class` は閉じた列挙で、`failure-mode` の crate が持つ。列挙に足すには、表に行を足す変更（spec の承認、QA とテックリードの承認。[ADR-0013](0013-agent-boundaries.md)）が要る。
- 結果（`FailureOutcome`）：`switch_pop`、`pass_direct`、`exceptions_only`、`block`、`pass_without_decrypt`、`pass_scan_later`、`pass_without_copy`、`static_result_only`、`unknown_user_rule`、`last_good_bundle`、`spool_locally`、`shed_to_other_pop`、`same_as_row(<行>)`。`pass_*` と `pass_direct` は、必ず `inspection_skipped` の理由のコード（[ADR-0065](0065-inspection-skipped-reasons-and-monitoring.md)）を返す。理由のコードなしに通す結果は型で作れない。
- 表の全体（ADR-0004 の行と、この ADR で足した行）は [availability-and-failure-modes.md](../architecture/availability-and-failure-modes.md) の DT-FAIL-001 が正本である。ADR-0004 の表の行の値は変えない。

### 上書き

- 上書きの範囲は `location`（`office`・`remote`。[ADR-0015](0015-network-location-and-captive-portal.md)）と `device_group`（`managed`・`unmanaged`）。
- 解決の順（DT-FAIL-002 が正本）：`device_group` と `location` の両方を指定した上書き ＞ `device_group` だけ ＞ `location` だけ ＞ テナントの型の既定。同じ範囲の上書きは 1 つしか作れない（管理の画面と DB の一意の制約）。
- 行ごとに、上書きで選べる結果の一覧を表に持つ。一覧の外の結果は、管理の画面で選べず、バンドルの翻訳でも拒む。
- **上書きできない行**：制御の面の障害（執行を変えない）、ログの送り出し（止めない）、ポリシーのバンドルの署名の失敗（前の正しいバンドル）、1 つの PoP の停止（次の PoP）、PoP の過負荷（他の PoP へ）。どれも型によらず同じ結果である（ADR-0004 の原則）。

### 足した行

| 行 | 結果（3 つの型で同じ） | 根拠 |
| --- | --- | --- |
| PoP の過負荷（機械の CPU・メモリ・流れの数が上限） | 新しい流れを断り、他の機械・他の PoP へ（`shed_to_other_pop`）。通す・止めるの判断にしない | [ADR-0064](0064-component-failure-detection-and-load-shedding.md) |
| テナントの検査の待ちのあふれ（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)） | その検査の部品の「時間切れ」の行と同じ（`same_as_row`）。理由のコードは `queue_full` | ADR-0007 の「待ちが長いと表に従う」 |
| 「後で調べる」の写しを送れない（制御の面に届かない、`ops.async_scan_enabled` が止まっている） | 写しなしで通す（`pass_without_copy`）。`inspection_skipped` を書く。写しを PoP に長くためない | [ADR-0008](0008-dlp-inline-and-async-boundary.md) の「写しを持てないとき」 |
| キャプティブポータルの中（クライアント） | 窓の間だけ、ポータルへの通信を直接に通す（`pass_direct`） | [ADR-0015](0015-network-location-and-captive-portal.md) |
| ハッシュの評判の問い合わせ（時間切れ・誤り） | 静的の検査の結果で決める（`static_result_only`）。検査は飛ばしていないので `inspection_skipped` を書かない | [ADR-0009](0009-inspection-engines-boundary.md) |

- 他の領域が、自分の部品の障害の行を足すときは、その領域の ADR で値を決め、DT-FAIL-001 に行を足す（tls-interception の失効の情報、identity-and-provisioning の IdP の障害、dlp の索引の読み込みの失敗など）。

> 2026-12-21 の注記：統合で DT-FAIL-001 に F18〜F21（失効の応答、マルウェアの検査のエンジンの片方だけの失敗、`policy-eval` の想定外の誤り、名前の解決の部品の障害）を足し、結果の列挙に `remaining_engine_result`（残りのエンジンの判定で決め、`degraded` を記録する。F19）を足した。4 行とも上書きできない。値の確かめは [availability-and-failure-modes.md](../architecture/availability-and-failure-modes.md) の 4.2 節にある。
>
> 2026-12-23 の注記：F20 は `block` で決めた。F19 は `balanced` と `availability_first` を `remaining_engine_result`、`security_first` の危ない形式（F05 の種類）だけを `block` に決めた。原因に `circuit_open` も含める（DOC-047）。DLP の索引のバンドルが PoP に届いていないときは、行を足さず、`dlp_inline` の原因 `index_pending` として F07・F08 に当てる（DOC-048）。
>
> 2026-12-24 の注記：F22（検査せずに通す記録を手元に書けない）を足した。型によらず `block` で、上書きできない。検査せずに通すことが、ほかの行か規則の指定（`on_oversize` など）で決まった後に引く行である。鍵の部品は `skip_record`、結果の列挙は増えない（[ADR-0065](0065-inspection-skipped-reasons-and-monitoring.md)）。

### 他の案を選ばなかった理由

- **1（後勝ち）**：並びの順で結果が変わり、管理者が気づかずに弱い上書きを後ろに置く。
- **3（厳しい方が勝つ）**：`availability_first` を選んだテナントが、事務所の中だけを通す上書きを作れない。上書きの意味がなくなる。
- **a（部品が近い行を選ぶ）**：ADR-0004 が禁じた「部品のコードが開け閉めを決める」になる。

## Consequences

- 良くなること：
  - 同じ入力に、同じ結果が 1 つに決まる。表駆動のテストで全組み合わせを確かめられる。
  - 理由のコードのない「通す」を、型で作れない。
- 引き受けるコスト：
  - 列挙を足すたびに、表・テスト・管理の画面・バンドルの形の変更が要る。
  - 足した行の 1 つ（写しを送れない）では、「後で調べる」はずの通信を調べないまま通す。`inspection_skipped` の見張りで気づく。

## Confirmation

- 表駆動のテスト（DT-FAIL-001、DT-FAIL-002）：行 × 型 × 上書きの全組み合わせを `decide_on_failure` に流し、期待する結果と一致する。期待する値は QA が持つ。
- 性質（PROP-FAIL-001）：任意の上書きの集合で、結果が 1 つに決まり、上書きできない行の結果は上書きで変わらない（型ごとの値は DT-FAIL-001 のとおり）。`pass_*` の結果には必ず理由のコードがある。
- lint：`failure-mode` の外で `FailureOutcome` を作らない。
