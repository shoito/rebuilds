# Runbooks: UNIX 系 OS

運用の入口。この題材に本番のサービスはない。運用は、リリースのバージョンを作って配ること、夜ごとの試験結果を監視すること、利用者（読み手と開発者）から報告されたパニックとディスクの破損に対応することである。

- Owner: Ops
- 最終確認日：2026-12-19

## 1. SLI と SLO

| SLI | 測り方 | SLO | 消費したときの対応 |
| --- | --- | --- | --- |
| CI の起動の成功率 | PR ごとの QEMU の起動試験の成功 / 実行（試験のコードの失敗を除く） | 99.5%（28 日） | 不安定な試験を特定し、直すまで新しい機能の PR を止める |
| 夜ごとの適合性テストの合格率 | 対象の表の試験の合格 / 実行 | 100%（後退 0） | 後退した日の変更を特定し、直すか戻す |
| 夜ごとの電源断の注入の不整合 | 不整合・消失の件数 / 10 万回 | 0 | [disaster-recovery.md](disaster-recovery.md) の調査の手順で原因を特定する。直るまでファイルシステムの変更を止める |
| 夜ごとのファジングの新しいパニック | 新しく見つかった、パニックする入力の数 | 0（見つかったら 7 日以内に直す） | [kernel-panic-triage.md](kernel-panic-triage.md) |
| リリース前の長時間負荷試験 | 24 時間のパニック・空きページの減り続け・ゾンビの残り | どれも 0 | リリースしない |
| 試験の不安定の率 | 同じバージョンでの再実行で結果が変わった試験 / 全試験 | 0.5% 未満（NFR-010） | 不安定な試験を隔離の一覧に入れ、14 日以内に直す（隔離は失敗として数える）。一覧に載った試験は、直すまでの持ち主を決める（[conformance-and-testing](../architecture/conformance-and-testing.md) の 4.3 節） |
| 夜ごとの差分テストの説明のない差 | 「説明のある差」の表にない差の数 | 0（REQ-CONF-002） | 後退した日の変更を特定し、直すか戻す。表に追加して通さない（[roadmap.md](../roadmap.md) の「エージェントに任せないこと」） |
| `crash.txt` が完全に残った割合 | 夜ごとの試験の失敗のうち、`crash.txt` が切れずに残った数 / 失敗数 | 100%（NFR-011） | 欠けた実行を [kernel-panic-triage.md](kernel-panic-triage.md) で調べ、記録の出し方を直す（[observability](../architecture/observability.md) の 11.3 節） |
| 再現できるビルドの比較 | 夜ごとに、同じコミットから別の実行環境で作った `kernel.img`・`rootfs.img` の SHA-256 が一致した率 | 100%（NFR-013、PROP-DEL-001） | 違いの出たファイルを特定し、直るまでリリースしない（[delivery](../architecture/delivery.md)） |
| QEMU の計測の後退（候補） | 同じ CI の実行環境での、前回の計測の値との比 | 20% を超える悪化 0 | 悪化した変更を特定する。判定は Virtualization.framework の値だけで行う（[capacity](../architecture/capacity.md) の 4.2 節） |

## 2. 上限と容量のパラメーター

上限と容量の値の正本は、[capacity.md](../architecture/capacity.md) の 6 節の表（カーネルの `limits` の表と同じ値。ADR-0171）にある。同じ値を 2 か所に書かないため、ここには値をコピーしない。

capacity の表にまだない値：

| パラメーター | 既定 | 決めた所 |
| --- | --- | --- |

## 3. リリースとロールバック

- リリースは、カーネルのイメージ、ディスクイメージ、ランチャーの 3 つに同じバージョン番号を付けて出す（delivery の領域）。
- リリース前に、手元の MacBook Pro の Virtualization.framework で、2 つの場の試験と長時間負荷試験を動かし、記録を添える（ADR-0004）。
- ロールバックは、前のバージョンのイメージで起動し直すこと。ディスク上の形式のバージョンが変わったリリースでは、前のバージョンで読めないので、リリースの記録に「前のバージョンに戻すには、前のバージョンの `mkfs` で作り直す」と書く。

手順は [deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

| アラート・場面 | 手順 |
| --- | --- |
| リリースの作成、リリースの取り下げ | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 電源断の注入の不整合、利用者のディスクの破損の報告、起動のときの読み出し専用でのマウント | [disaster-recovery.md](disaster-recovery.md) |
| 隔離の侵害（境界のファジング）、利用者のデータの消失の報告、セキュリティの脆弱性報告 | [incident-response.md](incident-response.md) |
| パニック（CI、夜ごと、利用者の報告）、何も表示されずに止まる、ランチャーの終了コード 3・4・124 | [kernel-panic-triage.md](kernel-panic-triage.md) |
| 長時間負荷試験の異常の記録（予備のページが 16 枚を切った、メモリ不足で `SIGKILL`、同じ待機チャネルで 60 秒以上眠る、ゾンビのたまり、セカンダリコアが起きない、スピンロックを 1 秒以上回り続けた、シェルの動かし直しが止まった） | [kernel-panic-triage.md](kernel-panic-triage.md) の「記録ごとの手がかり」 |
| ブロックのリクエストの時間上限、`IOERR` | [disaster-recovery.md](disaster-recovery.md) |

計画のもの（まだない）：

| 手順 | 作る時期 |
| --- | --- |
| 適合性テストの後退への対応。試験結果に添える「呼ばれた未実装の番号の一覧」の読み方を含める（[syscalls-and-abi](../architecture/syscalls-and-abi.md) の 11 節） | E10 |
| 2 つの場の差による起動の失敗への対応 | E1 の `ci-qemu-parity-poc` の後 |
| ネットワークがつながらないときの確認方法（ランチャーの NAT、DHCP、ARP の表）（[networking](../architecture/networking.md) の 12 節） | S2 |

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| 夜ごとの試験結果の確認 | 毎日 | Ops |
| 試験の隔離一覧の見直し | 毎週 | QA |
| Rust のツールチェーン、QEMU、macOS のバージョンの確認 | 毎月 | Dev |
| 「説明のある差」の表の見直し | リリースごと | QA |
