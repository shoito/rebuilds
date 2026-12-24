# Runbook: パニックの調べ方

- Owner: Ops
- 対応するアラート: パニック（CI、夜ごとの試験、利用者の報告）、何も表示されずに止まる、起動器の終了の符号 3・4・124、長い負荷の試験の異常の記録
- 最終確認日：2026-12-19

## 症状

- コンソールにパニックの記録（理由、レジスタ、呼び出しの経路、最後のログ）が出て止まった。
- 起動器が時間の上限（終了の符号 124）で終わり、コンソールに何も出ていないか、途中で出力が止まっている。
- デバッグのビルドで、ロックの順序の検査が違反を見つけて止めた。
- 起動器が終了の符号 4（パニックの印を見た）か 3（試験の形なのに `exit` の行がないまま電源が切れた）で終わった（[conformance-and-testing](../architecture/conformance-and-testing.md) の 10.2 節、ADR-0163）。

## 影響

- 試験が通らない。利用者の VM が止まる。
- 消費する SLO：CI の起動の成功の率、夜ごとのファジングの新しいパニック。

## 確認

1. 記録を集める：起動器の実行のディレクトリ（コンソールの全出力、終わり方、`results.jsonl`、`crash.txt`）、バージョン、起動の引数、VM の設定（CPU の数、メモリ）。起動器の終了の符号で入口を分ける：4（パニックの印）は下の 2 へ、3 は試験の形なのに `exit` の行がないまま電源が切れたので、コンソールの記録の最後と init の記録を見る、124（時間の上限）は下の 3 へ。
   - `crash.txt` の `build_id` から、同じ `build_id` の `kernel.elf` を引き、番地をシンボルに変換する。起動器か QEMU の包みが作った `crash.symbolized.txt` があれば、それを使う（[delivery](../architecture/delivery.md) の REQ-DEL-006。リリースは無期限、CI の実行は 30 日保管）。
2. パニックの記録があれば：`crash.symbolized.txt` の `reason`（理由）、`frame.N`（呼び出しの経路）、`locks`（持っていたロック）、`other.cpuN`（ほかのコアの状態）を読み、どのモジュールで止まったかを見る（[observability](../architecture/observability.md) の 5.3 節）。理由がページの不在なら、`ESR_EL1`・`FAR_EL1` を見る。
   - `far_el1` がユーザーの空間で、`elr_el1` が `__copy_user` の外なら、回復の表に載っていない場所でユーザーの番地を読み書きした誤りである（`UserPtr` を通していない。[syscalls-and-abi](../architecture/syscalls-and-abi.md)、ADR-0011）。
   - 理由が「init が終わった」なら、init の最後の記録と終了の状態を見る（[terminals-and-shell](../architecture/terminals-and-shell.md)）。
   - 解析の crate（デバイスツリー、ELF、ディスクの形、起動の引数）の中のパニックは、REQ-SEC-005 の違反である。入力をファジングの見本に足してから直す（[security](../architecture/security.md)）。
   - 装置が `Broken` になった記録があれば、装置、照合の違反の種類、番号、長さを読む（[devices-and-drivers](../architecture/devices-and-drivers.md) の 14 節）。
3. 何も表示されないなら：止まったのがコンソールの準備より前かを疑う。QEMU で同じイメージを gdb の接続つきで動かし、止まった番地と、`boot_stage` の語と、メモリの中の記録のリングの中身を読む（ADR-0003、[observability](../architecture/observability.md) の 4 節）。
   - 記録のリングの `boot.stage=N` の最後の値を読み、[boot-and-platform](../architecture/boot-and-platform.md) の 4.1 節の段の表で、どの段で止まったかを引く。
   - 副のコアが来ないなら、起動器の CPU の数、起動の引数の `maxcpus`、PSCI の `CPU_ON` の戻りの値を確かめる（[boot-and-platform](../architecture/boot-and-platform.md) の 6.1 節）。
   - `getrandom` で眠り続けているなら、起動器の設定に virtio-rng の装置があるかを確かめる（[security](../architecture/security.md)）。
   - Virtualization.framework でだけ止まるなら、2 つの場の差の表（[delivery](../architecture/delivery.md) の 7.2 節）を見る。
4. ロックの順序の違反なら：記録の、持っていたロックの一覧と、取ろうとしたロックの順位を、`lock_order` の表と照らす。
5. 再現：同じバージョン、同じ設定、同じ試験の種で、QEMU で再現する。再現しなければ、CPU の数を変えて繰り返す（競合を疑う）。

### 記録ごとの手がかり

長い負荷の試験や夜ごとの試験で、パニックの前に出る記録の調べ方。

| 記録 | 調べ方 | 出典 |
| --- | --- | --- |
| 予備のページが 16 枚を切った、メモリ不足で `SIGKILL` | 長い負荷の試験で出たら、空きのページの数の推移を見て、漏れを疑う | [memory](../architecture/memory.md) の 11 節 |
| 同じ印で 60 秒以上眠る、ゾンビが溜まる | 眠っている印と、その印を最後に起こした者を記録から引く | [processes-and-scheduling](../architecture/processes-and-scheduling.md) の 11 節 |
| プロセスが `SIGKILL` で終わらない | 中断できない眠りの待ちの印と、保留の集合を記録から読む | [signals](../architecture/signals.md) の 11 節 |
| 副のコアが起きない | 上の 3 の「副のコアが来ない」と同じ確認をする | [concurrency-and-smp](../architecture/concurrency-and-smp.md) の 11 節 |
| スピンロックを 1 秒以上回り続けた | 見張りの記録の、回っているロックの名前と持ち主のコアを読み、順序の誤りを探す。デバッグのビルドで再現する | [concurrency-and-smp](../architecture/concurrency-and-smp.md) の 5 節 |
| シェルの動かし直しが止まった | イメージの `/bin/sh` があり、実行できるかを確かめる | [terminals-and-shell](../architecture/terminals-and-shell.md) の 11 節 |

## 対処

1. 被害を止める：CI なら、原因の変更を特定して戻す（直すのに 1 日を越えるとき）。利用者なら、前のバージョンで起動し直すよう知らせる（[deploy-and-rollback.md](deploy-and-rollback.md)）。
2. 原因を直し、再現の試験（試験の ID に要件の ID を含める）を足す。
3. 隔離の破れかデータの消失につながるものは、[incident-response.md](incident-response.md) に移る。

## エスカレーション

- 再現できないパニックが 2 回以上起きたら、Dev のテックリードに知らせ、記録の項目を増やすか検討する。

## 事後

- 調査結果を開発リポジトリの `changes/` の新しい `intent.md` として起票する（Maintain 段）。
- 記録が足りずに原因が分からなかったら、observability の領域に記録の項目を足す。数は [observability](../architecture/observability.md) の 6 節の数の表に、クラッシュの記録の行は 5.3 節の書式に足す。
