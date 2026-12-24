# Runbooks: Bitwarden

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。

この題材の障害は、ほかと重さの順が違う。止まっても、利用者は手元の保管庫を読める。いちばん重いのは、**悪いクライアントが配られること**、次が **`oprf_seed` の漏れと喪失**、その次が **DB の盗難**である。止める判断を早くしてよい。

## 1. SLI と SLO

窓は 30 日の移動の窓。計測の作りは [observability.md](../architecture/observability.md) の 5 節にある。

| SLI | 良いイベント | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 同期の可用性 | 同期の要求のうち、5xx と時間切れでないもの（409 は良いに数える） | 99.95% | 呼び出し |
| ログインの可用性 | 合成の利用者のログインと解錠の成功 | 99.95% | 呼び出し |
| 同期の応答 | 300 ms 以内（NFR-003） | 99% | チケット |
| 変更の伝わり | 別の端末に 5 秒以内（NFR-002） | 95% | チケット |
| 権限の停止 | 外した人への配布が 1 分以内に止まる（NFR-008） | 95% | 5 分を超えたら呼び出し |
| 大事な知らせ | 回復・端末の追加の知らせが 5 分以内に出る（NFR-009） | 99.9% | 送れなければ、回復の実行を止める |
| 配布物の一致 | 公開の記録と一致（NFR-011） | 100% | 1 件で呼び出し（SEV1 の候補） |
| 未知の検証の失敗 | 既知でない理由の復号・検証の失敗（NFR-012）。同じネットワークから 1 日 1 件に数え、1 台の故障や嘘の申告で膨らませない。届くのは同意した端末の分だけ | 0 件 | 1 件でチケット、10 件で呼び出し |
| 監査の鎖 | 1 日 1 回の検証の成功 | 100% | 呼び出し |

## 2. 上限とフラグ

| 対象 | 値（想定を含む） | 正本 |
| --- | --- | --- |
| 1 項目の大きさ | 64 KiB | [ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| 1 人の項目 | 10,000 | [architecture/README.md](../architecture/README.md) の 2 節 |
| 1 組織の人数／1 コレクションの項目 | 500／5,000 | [ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| ゴミ箱／削除の印 | 30 日／180 日 | [ADR-0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| 履歴 | 直近 10 件。競合で負けた値は別 | [ADR-0027](../decisions/0027-history-trash-and-long-offline.md) |
| ログインの試行 | 識別子ごと。知っている端末と、知らない端末で枠を分ける | [ADR-0019](../decisions/0019-opaque-identifiers-and-keyservice-limits.md)、[ADR-0086](../decisions/0086-shedding-order-and-login-lanes.md) |
| 1 アカウントの同期／書き込み／知らせの接続 | 1 分 60 回／1 分 30 回／10 本（仮） | [capacity.md](../architecture/capacity.md) の 8 節 |
| 復旧の後の取り直しの幅／継ぎ足しの受け口 | 30 分、最大 90 分／14 日 | [ADR-0085](../decisions/0085-resync-spreading-and-admission.md)、[ADR-0026](../decisions/0026-resend-after-restore-epoch.md) |
| 運用者の期限つきの権限／問い合わせの行 | 1 時間／1 回 1,000 行、1 時間 20,000 行（仮） | [security.md](../architecture/security.md) の 10 節 |

Ops が使えるフラグ。どれも止めるだけに使い、戻すのは 2 人の承認にする。

| フラグ | 止めるもの | 止めている間 |
| --- | --- | --- |
| `ops.sync_writes_enabled` | 同期の書き込み | 端末は手元にためる |
| `ops.registration_enabled` | 新しい登録 | 既存の利用者は使える |
| `ops.org_recovery_enabled` | 組織の回復と、仕事用の引き継ぎの実行（引き継ぎの実行は、まだ出していない。DOC-075） | 依頼は受けて待たせる。取り消しはできる |
| `ops.web_client_enabled` | Web のクライアントの配信 | 拡張とアプリは使える |
| `ops.device_approval_enabled` | 新しい端末の承認 | マスターパスワードで開ける |
| `ops.billing_enforcement_enabled` | 契約の状態による制限 | 払っていない組織も、制限なしで使える |

クライアントのバージョンの 2 つの値は、フラグでなく方針として持つ。2 人の承認で変える（[ADR-0058](../decisions/0058-minimum-and-blocked-client-versions.md)）。

| 値 | 効くこと |
| --- | --- |
| `client.min_version` | 古いものを読み出しだけにする。30 日前に知らせる |
| `client.blocked_versions` | 悪いものを全部拒む。安全の理由だけに使う |

検証の省略、KDF、`suite`、照合の規則のフラグはない。作らない。

## 3. リリース

- サーバー：検証環境 → 5% → 25% → 100%。サーバーは、2 つ前までのクライアントを受ける。
- クライアント：[ADR-0009](../decisions/0009-client-integrity-and-distribution.md) の段階を、ストアごとに写す（[ADR-0057](../decisions/0057-rollout-stages-per-store.md)）。2 人の署名。暗号・形式・ログインに触れるものは 72 時間以上。App Store では 1・10・50% の段だけ止められる。Firefox は割合の公開がないので、Chrome の 50% の後に 100% で出す。
- 形式の変更：読めるバージョンを配り終えてから、書く番号を替える。
- 時間帯：平日 10〜16 時。金曜の午後、祝日の前日、年末年始は修正だけ。平日の 8〜10 時は、朝のピークなので避ける。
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
| 決済の代行の停止、契約の状態の食い違い | `billing-provider-outage.md` | E12 |
| `watch` の停止（監視がないまま動いている） | `watch-stopped.md` | E1 |
| 運用者の端末か権限の乗っ取り | `operator-compromise.md` | E13 |
| 外部からの脆弱性の報告 | `vulnerability-report.md` | E13 の前。試しの公開より先 |
| 捜査機関などからの求め | `legal-request.md`（L4 の後） | E13 |

Pwned Passwords の停止には、手順を作らない。端末の画面に「調べられなかった」と出すだけで、ほかの機能に影響しない。

計画の手順に必ず入れること：

- `credential-stuffing.md`：知らない端末の枠の埋まり方、成功の率、メールの確認の失敗から攻撃を見分ける。新しい端末の締め出しへの答え。
- `decrypt-failure-spike.md`：最初に、`watch` の嘘つきの中継の結果と、クライアントのバージョンを見る。理由のコード（[crypto-core.md](../architecture/crypto-core.md) の表 ERR と DT-SYNC-002）ごとに疑うものと、公開を止める基準。
- `resync-storm.md`：段と、きっかけ（切り替え、デプロイ、バージョン）を見る。書き込みを戻した後は 0〜10 分、復旧の後は 30〜90 分で散らす。台数を増やすのは、DB の余りを見てから。
- `misfill-report.md`：受けるのは、DT-FILL の行の番号、入力の口、バージョンまで。ホストは、本人が送ると決めた時だけ。
- `revocation-lag.md`：配布の停止の遅れ、接続の残り、鍵の入れ替え待ち。
- `recovery-abuse.md`：作り直し、組織の回復、仕事用の引き継ぎの急な増え、取り消しの率。取り消しと知らせは止めない。
- `store-rejection.md`：App Store で止められる日数（合計 30 日）の残りの扱い。
- `audit-chain-mismatch.md`：範囲の固定、復旧の差との見分け、組織への知らせ。
- サポートの答え方：「戻せません」の伝え方、作り直しの前に聞くこと、なりすましの申し出、パスキーで締め出された人（控えの印、ゴミ箱、別の端末、サイトの別の入り方の順）。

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
| 運用の鍵の台帳と実物の突き合わせ | 四半期 | Ops、暗号の担当 |
| 運用者の組（`data`・`login-keys`・`release`）の割り当ての見直し | 四半期 | 割り当ての管理の担当 |
| ドメインの登録の業者の権限の見直し | 四半期 | Ops |
| なりすましの電話への答え方の訓練 | 半年に 1 回 | サポート、Ops |
| 公開接尾辞の一覧、入力欄の補助の辞書、許可の一覧のブラウザの更新 | リリースごと | Dev、QA |
| OS の大きな更新の試用版で、`site-sim` と実機の一式 | 年 1 回 | QA |
| 解錠の回数と、施錠への苦情（P7 の材料。同意した利用者の件数だけ） | 月 1 回 | PM |
| `legal.*` のカタログの見直し | 四半期と、改正の公布の時 | 法務、PM |
