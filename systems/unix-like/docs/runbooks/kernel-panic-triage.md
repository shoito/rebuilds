# Runbook: パニックの調べ方

- Owner: Ops
- 対応するアラート: パニック（CI、夜ごとの試験、利用者の報告）、何も表示されずに止まる、ランチャーの終了コード 3・4・124、長時間負荷試験の異常の記録
- 最終確認日：2026-12-19

## 症状

- コンソールにパニックの記録（理由、レジスタ、呼び出しの経路、最後のログ）が出て止まった。
- ランチャーが時間の上限（終了コード 124）で終わり、コンソールに何も出ていないか、途中で出力が止まっている。
- デバッグビルドで、ロックの順序の検査が違反を見つけて止めた。
- ランチャーが終了コード 4（パニックマーカーを見た）か 3（試験の形なのに `exit` の行がないまま電源が切れた）で終わった（[conformance-and-testing](../architecture/conformance-and-testing.md) の 10.2 節、ADR-0163）。

## 影響

- 試験が通らない。利用者の VM が止まる。
- 消費する SLO：CI の起動の成功率、夜ごとのファジングの新しいパニック。

## 確認

1. 記録を集める：ランチャーの実行のディレクトリ（コンソールの全出力、終わり方、`results.jsonl`、`crash.txt`）、バージョン、起動引数、VM の設定（CPU の数、メモリ）。ランチャーの終了コードで入口を分ける：4（パニックマーカー）は下の 2 へ、3 は試験の形なのに `exit` の行がないまま電源が切れたので、コンソールの記録の最後と init の記録を見る、124（時間の上限）は下の 3 へ。
   - `crash.txt` の `build_id` から、同じ `build_id` の `kernel.elf` を引き、アドレスをシンボルに変換する。ランチャーか QEMU のラッパーが作った `crash.symbolized.txt` があれば、それを使う（[delivery](../architecture/delivery.md) の REQ-DEL-006。リリースは無期限、CI の実行は 30 日保管）。
2. パニックの記録があれば：`crash.symbolized.txt` の `reason`（理由）、`frame.N`（呼び出しの経路）、`locks`（持っていたロック）、`other.cpuN`（ほかのコアの状態）を読み、どのモジュールで止まったかを見る（[observability](../architecture/observability.md) の 5.3 節）。理由がページフォルトなら、`ESR_EL1`・`FAR_EL1` を見る。
   - `far_el1` がユーザー空間で、`elr_el1` が `__copy_user` の外なら、回復の表に載っていない場所でユーザーのアドレスを読み書きした誤りである（`UserPtr` を通していない。[syscalls-and-abi](../architecture/syscalls-and-abi.md)、ADR-0011）。
   - 理由が「init が終わった」なら、init の最後の記録と終了の状態を見る（[terminals-and-shell](../architecture/terminals-and-shell.md)）。
   - 解析の crate（デバイスツリー、ELF、ディスク上の形式、起動引数）の中のパニックは、REQ-SEC-005 の違反である。入力をファジングのコーパスに追加してから直す（[security](../architecture/security.md)）。
   - 装置が `Broken` になった記録があれば、装置、照合の違反の種類、番号、長さを読む（[devices-and-drivers](../architecture/devices-and-drivers.md) の 14 節）。
3. 何も表示されないなら：止まったのがコンソールの準備より前かを疑う。QEMU で同じイメージを gdb の接続付きで動かし、止まったアドレスと、`boot_stage` の語と、メモリ内のログのリングバッファの中身を読む（ADR-0003、[observability](../architecture/observability.md) の 4 節）。
   - ログのリングバッファの `boot.stage=N` の最後の値を読み、[boot-and-platform](../architecture/boot-and-platform.md) の 4.1 節の段の表で、どの段で止まったかを引く。
   - セカンダリコアが来ないなら、ランチャーの CPU の数、起動引数の `maxcpus`、PSCI の `CPU_ON` の戻り値を確認する（[boot-and-platform](../architecture/boot-and-platform.md) の 6.1 節）。
   - `getrandom` で眠り続けているなら、ランチャーの設定に virtio-rng の装置があるかを確認する（[security](../architecture/security.md)）。
   - Virtualization.framework でだけ止まるなら、2 つの場の差の表（[delivery](../architecture/delivery.md) の 7.2 節）を見る。
4. ロックの順序の違反なら：記録の、持っていたロックの一覧と、取ろうとしたロックの順位を、`lock_order` の表と照合する。
5. 再現：同じバージョン、同じ設定、同じ試験のシードで、QEMU で再現する。再現しなければ、CPU の数を変えて繰り返す（競合を疑う）。

### 記録ごとの手がかり

長時間負荷試験や夜ごとの試験で、パニックの前に出る記録の調べ方。

| 記録 | 調べ方 | 出典 |
| --- | --- | --- |
| 予備のページが 16 枚を切った、メモリ不足で `SIGKILL` | 長時間負荷試験で出たら、空きのページ数の推移を見て、漏れを疑う | [memory](../architecture/memory.md) の 11 節 |
| 同じ待機チャネルで 60 秒以上眠る、ゾンビがたまる | 眠っている待機チャネルと、その印を最後に起こした者を記録から引く | [processes-and-scheduling](../architecture/processes-and-scheduling.md) の 11 節 |
| プロセスが `SIGKILL` で終わらない | 中断できないスリープの待機チャネルと、保留の集合を記録から読む | [signals](../architecture/signals.md) の 11 節 |
| セカンダリコアが起きない | 上の 3 の「セカンダリコアが来ない」と同じ確認をする | [concurrency-and-smp](../architecture/concurrency-and-smp.md) の 11 節 |
| スピンロックを 1 秒以上回り続けた | 監視の記録の、回っているロックの名前と持ちプライマリコアを読み、順序の誤りを探す。デバッグビルドで再現する | [concurrency-and-smp](../architecture/concurrency-and-smp.md) の 5 節 |
| シェルの動かし直しが止まった | イメージの `/bin/sh` があり、実行できるかを確認する | [terminals-and-shell](../architecture/terminals-and-shell.md) の 11 節 |

## 対処

1. 被害を止める：CI なら、原因の変更を特定して戻す（直すのに 1 日を越えるとき）。利用者なら、前のバージョンで起動し直すよう通知する（[deploy-and-rollback.md](deploy-and-rollback.md)）。
2. 原因を直し、再現の試験（試験の ID に要件の ID を含める）を追加する。
3. 隔離の侵害かデータの消失につながるものは、[incident-response.md](incident-response.md) に移る。

## エスカレーション

- 再現できないパニックが 2 回以上起きたら、Dev のテックリードに通知し、記録の項目を増やすか検討する。

## 事後

- 調査結果を開発リポジトリの `changes/` の新しい `intent.md` として起票する（Maintain 段階）。
- 記録が足りずに原因が分からなかったら、observability の領域に記録の項目を追加する。数は [observability](../architecture/observability.md) の 6 節の数の表に、クラッシュの記録の行は 5.3 節の書式に足す。
