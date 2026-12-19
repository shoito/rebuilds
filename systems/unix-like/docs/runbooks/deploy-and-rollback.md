# Runbook: リリースと切り戻し

- Owner: Ops
- 対応するアラート: リリースの作成（定期作業）、リリースの取り下げ
- 最終確認日：2026-12-19

## 症状

- 新しいバージョンを出すとき。
- 出したバージョンに、パニック・データの消失・隔離の破れが見つかり、取り下げるとき。

## 影響

- 利用者は、配られたイメージを手元の VM で動かす。壊れたバージョンを配ると、利用者のディスクのイメージを壊しうる。
- 消費する SLO：リリースの前の長い負荷の試験（[README.md](README.md) の 1 節）。

## 確認

1. CI の最新の結果：PR ごとの試験と、直近 3 晩の夜ごとの試験（適合、差分、電源断の注入、ファジング）がすべて通っている。
2. 手元の MacBook Pro の Virtualization.framework で、起動の試験、適合の試験の全部、起動の時間（NFR-001）、24 時間の長い負荷の試験（NFR-004）を動かした記録がある。記録がないリリースを作らない（ADR-0004）。
3. ディスクの形のバージョン：前のバージョンから変わったか。変わったなら、前のバージョンのディスクのイメージを読めるか（移行の道具があるか）を確かめる。
4. 再現できるビルド：同じソースから、同じカーネルのイメージのハッシュになる（NFR-013）。
5. 第三者のライセンスの表示：イメージに入れた musl と試験の道具の表示が揃っている（法務の L3 の結論に従う）。
6. 2 つの場の設定（[delivery](../architecture/delivery.md) の 7.1 節）：`targets/vz.toml` のディスクの同期の方式が `full`、`targets/qemu.toml` が `cache=unsafe` でない。どちらにも virtio-rng の装置がある（ないと `getrandom` が眠り続ける。[security](../architecture/security.md)）。
7. `manifest.json`：全部のファイルの SHA-256 と `build_id` が入っている。基本のイメージと試験のイメージのハッシュ、musl のバージョンを記録する（[userland-and-libc](../architecture/userland-and-libc.md)）。
8. `kernel.elf` を保管した：リリースは無期限に保管し、クラッシュの記録の `build_id` から引ける（REQ-DEL-006、PROP-DEL-003）。
9. 計測の前の確認：手元の Mac を電源につなぎ、ほかの重い処理を止め、ディスクの同期の方式が `full` である（[capacity](../architecture/capacity.md) の 4.2 節）。

## 対処

リリース：

1. リリースの状態の表（[delivery](../architecture/delivery.md) の 5.3 節。`Candidate` → `HostVerified` → `Approved` → `Released`）の順で進める。カーネルのイメージ、ディスクのイメージ、起動器に同じバージョンの番号を付ける。
2. リリースの記録に、確認の 1〜9 の結果、既知の不具合、ディスクの形のバージョン、前のバージョンに戻す方法を書く。
3. 人（Ops）がリリースを判定する。エージェントは判定しない。

取り下げと切り戻し：

1. 壊れたバージョンの配布を止め、リリースの記録に取り下げの理由を書く。
2. 利用者に、前のバージョンのイメージで起動し直すよう知らせる。ディスクの形のバージョンが変わっていたら、前のバージョンの `fsck` で検査し、読めなければ前のバージョンの `mkfs` で作り直すよう知らせる。
3. 原因を [kernel-panic-triage.md](kernel-panic-triage.md) か [incident-response.md](incident-response.md) で調べる。

## エスカレーション

- データの消失か隔離の破れなら、[incident-response.md](incident-response.md) に移り、Dev のテックリードに知らせる。

## 事後

- 調査結果を開発リポジトリの `changes/` の新しい `intent.md` として起票する（Maintain 段）。
- 確認の項目で見落としたことを、ここに反映する。
