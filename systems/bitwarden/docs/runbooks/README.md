# Runbooks: Bitwarden

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材の障害は、ほかと重さの順が違う。止まっても、利用者は手元の保管庫を読める。いちばん重いのは、**悪いクライアントが配られること**、次が **`oprf_seed` の漏れと喪失**、その次が **DB の盗難**である。止める判断を早くしてよい。

## 1. SLI と SLO

窓は 30 日の移動の窓。計測の作りは、工程 2 の observability の領域で決める。

| SLI | 良いイベント | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 同期の可用性 | 同期の要求のうち、5xx と時間切れでないもの（409 は良いに数える） | 99.95% | 呼び出し |
| ログインの可用性 | 合成の利用者のログインと解錠の成功 | 99.95% | 呼び出し |
| 同期の応答 | 300 ms 以内（NFR-003） | 99% | チケット |
| 変更の伝わり | 別の端末に 5 秒以内（NFR-002） | 95% | チケット |
| 権限の停止 | 外した人への配布が 1 分以内に止まる（NFR-008） | 95% | 5 分を超えたら呼び出し |
| 大事な知らせ | 回復・端末の追加の知らせが 5 分以内に出る（NFR-009） | 99.9% | 送れなければ、回復の実行を止める |
| 配布物の一致 | 公開の記録と一致（NFR-011） | 100% | 1 件で呼び出し（SEV1 の候補） |
| 未知の検証の失敗 | 既知でない理由の復号・検証の失敗（NFR-012） | 0 件 | 1 件でチケット、10 件で呼び出し |
| 監査の鎖 | 1 日 1 回の検証の成功 | 100% | 呼び出し |

## 2. 上限とフラグ

| 対象 | 値（想定を含む） | 正本 |
| --- | --- | --- |
| 1 項目の大きさ | 64 KiB | [ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| 1 人の項目 | 10,000 | [architecture/README.md](../architecture/README.md) の 2 節 |
| 1 組織の人数／1 コレクションの項目 | 500／5,000 | [ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| ゴミ箱／削除の印 | 30 日／180 日 | [ADR-0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| ログインの試行 | Auth0 の題材の形 | [ADR-0003](../decisions/0003-login-with-opaque-and-kdf.md) |

Ops が使えるフラグ。どれも止めるだけに使い、戻すのは 2 人の承認にする。

| フラグ | 止めるもの | 止めている間 |
| --- | --- | --- |
| `ops.sync_writes_enabled` | 同期の書き込み | 端末は手元にためる |
| `ops.registration_enabled` | 新しい登録 | 既存の利用者は使える |
| `ops.org_recovery_enabled` | 組織の回復の実行 | 依頼は受けて待たせる |
| `ops.web_client_enabled` | Web のクライアントの配信 | 拡張とアプリは使える |
| `ops.device_approval_enabled` | 新しい端末の承認 | マスターパスワードで開ける |

検証の省略、KDF、`suite`、照合の規則のフラグはない。作らない。

## 3. リリース

- サーバー：検証環境 → 5% → 25% → 100%。サーバーは、2 つ前までのクライアントを受ける。
- クライアント：[ADR-0009](../decisions/0009-client-integrity-and-distribution.md) の段階。2 人の署名。暗号・形式・ログインに触れるものは各段 72 時間以上。
- 形式の変更：読めるバージョンを配り終えてから、書く番号を替える。
- 時間帯：平日 10〜16 時。金曜の午後、祝日の前日、年末年始は修正だけ。平日の 8〜10 時は、朝の山なので避ける。
- 手順：[deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

**作ったもの**

| アラート（重さ） | 手順 |
| --- | --- |
| すべての障害の一般の手順 | [incident-response.md](incident-response.md) |
| デプロイの後の悪化 | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 東京の停止、Aurora の写しの遅れ | [disaster-recovery.md](disaster-recovery.md) |
| 配布物の不一致、署名の記録にない公開（呼び出し、SEV1） | [client-release-compromise.md](client-release-compromise.md) |
| DB・バックアップの持ち出しの疑い（呼び出し、SEV1） | [vault-store-breach.md](vault-store-breach.md) |
| `oprf_seed` の喪失・漏れの疑い（呼び出し、SEV1） | [login-key-loss-or-compromise.md](login-key-loss-or-compromise.md) |

**計画のもの**

| アラート・場面 | 予定のファイル | 作る Epic |
| --- | --- | --- |
| 総当たりと、漏れた組のログインの試み | `credential-stuffing.md` | E3 |
| 未知の復号・検証の失敗の増加 | `decrypt-failure-spike.md` | E4 |
| 同期の取り直しの殺到 | `resync-storm.md` | E4 |
| 誤った送り元への入力の申告 | `misfill-report.md` | E7 |
| 外した人への配布が止まらない | `revocation-lag.md` | E8 |
| 組織の回復の濫用の疑い | `recovery-abuse.md` | E9 |
| ストアの公開の停止・審査の遅れ | `store-rejection.md` | E11 |
| 監査の鎖の食い違い | `audit-chain-mismatch.md` | E12 |
| 捜査機関などからの求め | `legal-request.md`（L4 の後） | E13 |

## 5. 定期作業

| 作業 | 頻度 | 担当 |
| --- | --- | --- |
| `oprf_seed` の復元の訓練（大阪、2 人） | 半年に 1 回 | Ops、暗号の担当 |
| クライアントの侵害の訓練 | 半年に 1 回 | Ops、Dev |
| 大阪への切り替えの訓練 | 半年に 1 回 | Ops |
| バックアップからの復元の確かめ | 月 1 回 | Ops |
| ストアの公開の権限と、2 人の承認者の見直し | 四半期 | Ops |
| ライブラリの脆弱性と、暗号の標準の動きの見直し | 月 1 回 | 暗号の担当 |
| KDF の値の見直し | 年 1 回 | 暗号の担当 |
| 外部の診断 | 年 1 回 | Ops、QA |
