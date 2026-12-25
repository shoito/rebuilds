# Runbook: PoP の停止と切り替え

- Owner: Ops
- 対応するアラート: PoP の停止（page）、PoP の劣化（追加遅延・プロキシの再起動の急増）、切り替えの遅れ
- 最終確認日: 2026-12-21

方針は [ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)（切り替え）と [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)（どの PoP にも届かないとき）。構成の詳細は [pop-and-network.md](../architecture/pop-and-network.md)、容量は [capacity.md](../architecture/capacity.md)。

## 症状

- PoP の監視用リクエストが失敗している。`gslb` が PoP を不健康と判定した。
- PoP の追加遅延の p99 が上がり続ける、プロキシのプロセスの再起動が増える、回線の使用率が上限に近い。
- 監視用端末の切り替えが 30 秒を超えた。

## 影響

- 停止した PoP のフローは切れ、クライアントは次の候補へ移る（p95 10 秒・p99 30 秒。NFR-005）。移るまでの間、その社員の通信は止まる。
- S1 は 2 つの PoP がそれぞれ全体の最大を受けられる大きさなので、1 つの停止では容量は足りる。
- 両方の PoP が止まると、テナントの型に従う：`balanced` と `availability_first` の端末は直接に通し（検査なし）、`security_first` の端末は例外リストだけを通す。

## 確認

1. 停止か劣化か：監視用リクエスト、サーバーごとの健康、回線と BGP の状態、HSM の健康。
2. 残りの PoP の余裕（回線の使用率、CPU、接続数）。全体を受けられるか。換算の使用率（[capacity.md](../architecture/capacity.md) の 7 節）と、張り直しのピークの間の `shedding` のサーバーの数を見る。
3. クライアントが実際に移っているか（PoP ごとのフローの数の推移、監視用端末）。端末ごとの切り替えの回数の多い端末（回線の悪い端末）は外して見る。
4. 直近の変更（PoP のデプロイ、ネットワークの変更、HSM の操作）。

## 対処

1. **劣化なら drain する。** `ops.pop_drain.<pop>` で、その PoP への新しいフローを止め、既存のフローは終わるまで残す。クライアントは新しいフローから別の PoP を使う。
2. **停止なら**、`gslb` がその PoP を候補から外していることを確認する。外れていなければ手で外す。サーバーの `shedding` が PoP の半分を超えたときに `gslb` が `degraded` にしていることも確認する（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)）。
   HSM が 2 台とも止まった（PoP は動いている）ときは `gslb` は PoP を外さない。キャッシュの外れのリーフ証明書が DT-FAIL-001 の F03・F04 になり続けるなら、drain で別の PoP へ移すかを判断する（[availability-and-failure-modes.md](../architecture/availability-and-failure-modes.md) の 4.8 節）。
3. 残りの PoP の余裕が 20% を切ったら、`inspection_skipped` の率と追加遅延を見ながら、リソースの上限の一時的な調整を検討する（[README.md](README.md) の 2 節。7 日で戻す）。
4. 原因を取り除く：直近の変更なら戻す（[deploy-and-rollback.md](deploy-and-rollback.md)）。機器・回線の故障なら、コロケーションの作業の依頼と回線の事業者への連絡。サーバーのディスクを読めれば、替える前に、残っている記録を送る。読めなければ、そのサーバーを「失った」と登録し、欠落の記録を出す（[event-logs-alerts-and-siem.md](../architecture/event-logs-alerts-and-siem.md) の 4.3 節）。
5. 戻すとき：その PoP の監視が 30 分続けて緑になり、全サーバーのバンドルと ID の層の連番がもう一方の PoP と揃ってから、drain を解く（作成者と別の 2 人の承認）。一度にすべてのフローを戻さず、`gslb` の重みで段階に戻す。

## エスカレーション

- 両方の PoP が停止した、または残りの PoP の余裕が足りない：IC を立て、SEV1 にする。顧客に状況のページで通知する。`security_first` のテナントの業務が止まっていることを PM に伝える。
- BGP・回線の障害は、ネットワークの担当と回線の事業者。

## 事後

- 切り替えの時間の実績（監視用端末）と、移れなかったクライアントの数を記録し、`changes/` の `intent.md` に起票する。
- 毎月の drain の訓練（[README.md](README.md) の 5 節）に反映する。
