# Runbook: 制御の面の災害の復旧

- Owner: Ops
- 対応するアラート: 制御の面の東京のリージョンの障害、Aurora の大阪への写しの遅れ、MSK の障害
- 最終確認日: 2026-12-21

方針は [README.md](README.md) の 1 節（RTO 4 時間・RPO 5 分）。構成と RTO の予算の詳細は [infrastructure.md](../architecture/infrastructure.md) の 4.6 節（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)）。PoP の障害は [pop-failover.md](pop-failover.md) を使う。

## 症状

- 制御の面（管理の画面、`policy-service`、`identity-sync`、ログの流れ）が東京で応答しない。AWS の Health Dashboard に東京のリージョンの障害が出ている。
- Aurora の大阪への写しの遅れが 5 分を超えた。

## 影響

- **社員の通信には影響しない。** PoP は最後のバンドルで執行を続ける（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。
- 止まるもの：ポリシーの公開、目録のバンドルの公開、SCIM の取り込み（無効化の反映が遅れる。NFR-012 を消費する）、端末の登録と証明書の更新、ログの検索、SIEM への書き出し（PoP の手元に 24 時間ためる）。
- 端末の証明書の有効期間（7 日）の中なら、端末は PoP につながり続ける。

## 確認

1. PoP のバンドルの古さの指標と、見張りの端末の判定が正常か（データプレーンが影響を受けていないこと）。
2. 東京の障害の範囲（AWS の Health Dashboard、各サービスの指標）。
3. 大阪の Aurora の写しの遅れと、最後の写しの時刻（RPO の見積もり）。
4. PoP の `log-spool` の手元の保管の量（24 時間の上限までの残り）。

## 対処

1. **データプレーンを守る。** PoP のバンドルと設定を変えない。バンドルの古さのアラートは、制御の面の障害の間は抑える（チケットは残す。古さの知らせの時間は [availability-and-failure-modes.md](../architecture/availability-and-failure-modes.md) の 4.6 節：バンドルと ID の差分 15 分、目録のバンドル 24 時間）。
2. 障害が 1 時間を超える見込みなら、IC と Ops の責任者が大阪への切り替えを判断する。
3. 切り替え（順序は infrastructure.md の 4.6 節の RTO の予算の表のとおり）：
   1. `ops.policy_publish_enabled`・`ops.catalog_publish_enabled` で公開を止めたまま、Aurora と署名の境界の DB の大阪の写しを、書き込みに昇格する。
   2. **まだ何も署名しないうちに**、`bundle_seq_counters` のすべての行の `last_seq` に 100 万を足す。2 人で確かめる。止めている間もテナントの戻しは許しているので、`bundle-signer` を動かす前に行う（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「写しにない数分」）。
   3. 大阪の Fargate の台数を上げる。`bundle-signer` を大阪の写しの鍵（同じ鍵の材料。PoP の信頼の一覧は変えない）で動かす。
   4. `pop-agent` と `log-spool` の送り先と、管理の画面の DNS を大阪に向ける。専用線は、両方の PoP の専用線から Direct Connect Gateway を経て大阪の Transit Gateway へ届く経路を使う（PoP の側の経路は変えない。[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)）。
   5. テナントごとに、`resumed_from` を書いた ID の全体の写しを配る。PoP から渡された無効化と失効が DB に入ったことを確かめる。
   6. `log-spool` から直近 24 時間の件数の記録を受け、大阪の S3 にある数と窓ごとに比べ、足りない窓の送り直しを始める（`log_ingest_positions` の位置では決めない）。
   7. 公開を開ける（作成者と別の 2 人の承認）。テナントの最初の公開の前に、管理者が、最後に公開したものが写しにあるかを画面で確かめる。
4. テナントの管理者に、IdP での全員の同期のやり直しを頼む。SCIM は IdP から送られてくるもので、本システムからは取りに行けない。画面で、同期で一度も届かなかった有効な利用者がいないか、管理者に確かめてもらう。済んでいないテナントを一覧で見る。

   > 2026-12-24 の注記：前は、連番を写しの続きから進め、送り直しを写しの最後の位置から始め、SCIM は「IdP の側の再送と全件の取り込みで追いつく」とだけ書いていた。だれが始めるかがなく、始めないと、退職した人が入れるままだった（使い捨てのモデルで確かめた。順番は ADR-0075 の同じ日の注記）。

5. 制御の面の停止が 24 時間を超えたら、端末の証明書の期限（7 日）を確かめる。切れ始める端末が出る時刻を見積もり、PM とテナントへの知らせを決める（availability-and-failure-modes.md の 4.6 節）。
6. 東京が戻ったら、平日の昼に、大阪から東京へ同じ手順で戻す（連番を進めるところも同じ）。東京に残った古い DB は使わず、大阪の写しから作り直す。大阪の書き込みを止め、写しが追いついてから切り替える。

## エスカレーション

- 切り替えの判断は IC と Ops の責任者。
- PoP の手元の保管が 20 時間分を超えたら、ログの欠けが出る見込みを顧客に知らせるかを PM と決める。

## 事後

- 切り替えの所要時間と、失ったデータ（RPO）を記録し、`changes/` の `intent.md` に起票する。
- 半年ごとの訓練（[README.md](README.md) の 5 節）に、足りなかった手順を反映する。
