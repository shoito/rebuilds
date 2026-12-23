# Runbooks: Netskope

Ops が持つ運用の文書。品質の判定基準は [quality.md](../quality.md) の 4 節にある。SLI の計測とアラートの条件の実装は [observability.md](../architecture/observability.md) にある。**SLO の値とアラートの一覧の正本はこの文書** で、値を変えるときは、ここを先に直す。

この題材は、顧客の会社の社員の通信の通り道の真ん中にいる。止まれば、数万人の社員がインターネットと SaaS を使えなくなる。しかし、別のテナントの規則や証明書が使われること、CA の鍵の漏れ、復号してはいけない通信の復号は、止まるより悪い。**障害の時に通すか止めるかは、その場で判断しない。** [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の決定表とテナントの型に従う。当番が止めてよいのは、決まった `ops.*` のフラグだけである。

## 1. SLI と SLO

| SLI | 良いイベント（数える場所） | SLO（S1） | 許容範囲を外れたときの扱い | 品質の判定に使う |
| --- | --- | --- | --- | --- |
| データプレーンの可用性 | 見張りの端末の要求のうち、どれかの PoP で判定を受けて応答したもの（止めた画面も良いイベント） | **月間 99.99%**（NFR-004） | 1 時間のバーンレート 14.4 倍・6 時間で 6 倍で呼び出し | |
| PoP の可用性 | PoP ごとの見張りの要求の成功 | **月間 99.9%** | PoP の停止は 1 分で呼び出し。[pop-failover.md](pop-failover.md) | |
| 足す遅れ | 見出しの段までに PoP が足す遅れが 20ms 以内 | **p99 20ms**（NFR-001） | p99 が 50ms を 10 分超えたら呼び出し | |
| 本文の検査の遅れ | 10 MiB 以下のアップロードの DLP が 500ms 以内 | **p95 500ms**（NFR-002） | p95 が 2 秒を 10 分超えたらチケット | |
| PoP の切り替え | 見張りの端末が別の PoP の流れを開くまで 10 秒以内 | **p95 10 秒・p99 30 秒**（NFR-005） | 訓練と実際の事象で外れたらチケット | |
| ポリシーの適用 | 公開から全 PoP での適用まで 60 秒以内 | **p99 60 秒**（NFR-003） | 1 つの PoP が 5 分を超えて古いバンドルのままならチケット、15 分で呼び出し | |
| バンドルの古さ | 制御の面から最後にバンドルの知らせを受けてからの時間 | **15 分以内** | 15 分でチケット（執行は続く。[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） | |
| 障害の時の振る舞い | 部品の障害の事象のうち、決定表どおりに通した・止めたもの | **表との違い 0**（NFR-006、K4） | 1 件でチケット（SEV2） | ○ |
| `inspection_skipped` の率 | 部品ごとの、検査を飛ばして通した取引の割合 | **平常の 3 倍未満** | 3 倍でチケット、10 倍で呼び出し | ○ |
| テナントの取り違え | 見張りのテナントの確かめの失敗 | **0**（NFR-007、K5） | 1 件で呼び出し（SEV1 の候補） | ○ |
| 復号しない規則 | 見張りの端末の復号しない送り先が復号された件数 | **0**（NFR-009、K6） | 1 件で呼び出し（SEV1 の候補） | ○ |
| CA の鍵 | HSM の記録と PoP の記録の食い違い、取り出しの操作 | **0**（NFR-008） | 1 件で呼び出し（SEV1 の候補）。[tenant-ca-compromise.md](tenant-ca-compromise.md) | ○ |
| ログの欠け | PoP が書いた数と保管した数の差（日ごと） | **0.01% 以下**（NFR-010、K8） | 0.1% でチケット、PoP の手元の保管が 12 時間分を超えたら呼び出し | ○ |
| SIEM への書き出し | イベントの発生から書き出しまで 5 分以内 | **p95 5 分**（NFR-010） | p95 が 30 分を超えたらチケット | |
| ID の反映 | SCIM の無効化から PoP の判定への反映まで 5 分以内 | **p95 5 分**（NFR-012、K9） | 30 分を超えたらチケット | ○ |
| 識別の正しさ | 合成のアカウントの上位 50 アプリの見分け | **99%**（NFR-015、K7） | 下回ったらチケット | ○ |
| 管理の画面の可用性 | 管理の画面の要求のうち、5xx・時間切れでないもの | **月間 99.9%**（NFR-004） | バーンレート | |
| 心拍の欠け | `watch` のアカウントが受ける、各 SLI の送り手の心拍（[ADR-0072](../decisions/0072-canaries-in-watch-account-and-heartbeats.md)） | **欠け 0** | 5 分で呼び出し | ○ |

- SLO の窓は 30 日の移動の窓（報告は暦の月）。エラーバジェットを使い切ったら、信頼性の作業を機能より先にする。デプロイの前に残りを確かめる。
- **数えないもの**：ポリシーで止めた要求（止めた画面は正しい応答）、送り先の障害（送り先の 5xx・時間切れ。ただし率の急な上がりは本システムの経路の問題の兆しとして見る）、予定の作業での drain。
- 「足す遅れ」は本文の段に回った取引を除く（本文の段は「本文の検査の遅れ」で数える）。「本文の検査の遅れ」は、PoP が本文の最後のバイトを受けてから本文の段の判定までを測る（NFR-002。[architecture/README.md](../architecture/README.md) の 4 節）。「ポリシーの適用」の 60 秒は制御の面の時計での上限の値で、知らせが届かず問い合わせで拾った割合を補助の指標として見る。
- 「品質の判定に使う」に○がある指標は、QA が品質の判定基準に使う（[quality.md](../quality.md) の 4.1 節）。定義を変えるときは QA と合意する。
- 復旧の目標：1 つの PoP の障害は、クライアントの切り替え（p99 30 秒）。制御の面のリージョンの障害は、データプレーンに影響せず、制御の面を大阪で再開する RTO 4 時間・RPO 5 分（その間、ポリシーの公開と検索は止まる）。
- 本家のサービスの SLA の値は、公式の資料で確かめられなかった（**未検証**。[architecture/README.md](../architecture/README.md) の 1.4 節）。

**SLI の候補**（工程 2 の領域の文書が足したもの。計測は [observability.md](../architecture/observability.md)。SLO と閾値は、本番の前に Ops と QA が決める）：

| 領域 | 候補 |
| --- | --- |
| 通り道とクライアント | 捕まえ損ね（見張りの端末）、名前なしの流れの率、端末ごとの切り替えの回数 |
| PoP とネットワーク | 機械ごとの流れの偏り、`gslb` の外からの確かめの成功率、送り出しの IP の送り先ごとの同時の接続 |
| URL と脅威 | 脅威の情報のバンドルの古さ（最後の差分から 1 時間でチケット）、分類のバンドルの古さ（24 時間でチケット）、エンジンの再起動の数 |
| アプリの識別 | 当たらない率の判定の件数、影の評価で止まった件数 |
| DLP | `extract-worker` の再起動の数、`inspection_skipped` の理由のコードごとの率（`encrypted`・`unsupported_format` を含む）、`dlp_inline.index_pending` の件数（止めたものも数える） |
| 障害の時 | サーキットブレーカーの開いた時間（部品・PoP ごと）、バンドルと ID の古さ、記録を書けずに止めた件数（`skip_record_failed`）、後で調べられなかった件数（`async_copy.lost`） |

## 2. 上限と容量のパラメーター

値の正本は、各 ADR と領域の文書にある。Ops が運用で変えてよいのは、下の「運用で変えるもの」だけで、変えたら記録を残す。

| 対象 | 値 | 正本 | 運用で変えるもの |
| --- | --- | --- | --- |
| DLP の内側の上限 | 20 MiB、深さ 3、展開の後 100 MiB、1,000 ファイル、2 秒 | [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md) | — （テナントの規則の値。Dev と QA の承認） |
| 後での検査の写し | 1 つ 200 MiB まで、保持 24 時間 | 同上 | — |
| 葉の証明書 | 有効期間は、作成から 7 日と送り先の証明書の期限の早い方。期限の 1 日前に作り直す | [ADR-0029](../decisions/0029-leaf-certificate-cache-and-premint.md) | — |
| ポリシーのバンドル | 1 テナント 64 MiB まで | [ADR-0006](../decisions/0006-policy-model-and-compilation.md) | — |
| テナントごとの資源の上限 | 同時の接続の借りの上限は `min(利用者 × 200, R_conn × 25%)`、1 台の端末 1,000、検査のバッファは 20% | [ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、[ADR-0061](../decisions/0061-weighted-fair-limits-per-tenant.md) | 一時的に広げるだけ（記録を残し、7 日で戻す） |
| PoP の機械 | `pop-node` 10 台（S1。ADR-0073 の 60% と ＋1 台）、HSM 2 台 | [capacity.md](../architecture/capacity.md)、[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md) | — |
| `log-spool` の保管 | 24 時間 | [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) | — |
| 端末の証明書 | 有効 7 日 | [ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)、[ADR-0054](../decisions/0054-device-certificate-lifecycle.md) | — |
| 明示のプロキシの認証の Cookie（`<brand>_pa`） | 期限 12 時間 | [ADR-0055](../decisions/0055-explicit-proxy-authentication.md) | — |
| 端末の登録の符号 | 5 分 | [identity-and-provisioning.md](../architecture/identity-and-provisioning.md) | — |
| SIEM への書き出し | 書き出し用のバッチ 7 日、宛先の送り直し 毎秒 5,000 件 | [ADR-0057](../decisions/0057-siem-export-delivery.md) | — |
| アラートの知らせ | 1 時間 100 件まで（超えたら束ねる） | [ADR-0058](../decisions/0058-alert-grouping-and-notification.md) | — |
| サポートの権限 | 許可は最長 72 時間、JIT は 4 時間 | [ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) | — |
| PoP の受け入れ | — | — | `ops.pop_drain.<pop>`（新しい流れを別の PoP へ移す。戻すのは 2 人の承認） |
| 目録のバンドルの公開 | — | — | `ops.catalog_publish_enabled`（止めるだけ。止めると前のバンドルのまま） |
| ポリシーのバンドルの公開 | — | — | `ops.policy_publish_enabled`（止めるだけ。全テナントの公開を止め、今のバンドルのまま執行する） |
| 後での検査 | — | — | `ops.async_scan_enabled`（止めるだけ。止めると「通して後で調べる」の写しを取らず `inspection_skipped` を書く） |
| 影の評価 | — | — | `ops.shadow_evaluation_enabled`（止めるだけ。止めると影の評価を行わない。執行は変わらない） |
| 脅威の情報の速い経路 | — | — | `ops.threat_fastpath_enabled`（止めるだけ。止めると速い経路の公開が止まり、今のバンドルのまま執行する。[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)） |

- 障害の時の型・決定表・復号しない規則は、Ops が運用で変えない。テナントの型はテナントの管理者が変える。
- `ops.*` を開ける（止めたものを戻す）操作は、作成者と別の 2 人の承認を要する（AGENTS.md）。

## 3. リリースとロールバック

- **デプロイとリリースを分ける。** デプロイは Ops が承認し、リリース（フラグを広げる）は PM が判断する。未完成の振る舞いは `release.*` のフラグの裏に置く。`release.*` は 100% の後 30 日で消す。
- **判定・識別・照合・障害の時の規則をフラグにしない。** コードと、バージョンの付いたバンドルとして出し、本番の見張りと影の評価で見る。
- **PoP への段階の出し方**（[ADR-0077](../decisions/0077-pop-release-image-rings-and-auto-rollback.md)）：R0 検証の PoP → R1 本番の 1 台（drain してから入れ替え、見張りの端末だけを通す。30 分）→ R2 同じ 1 台に通常の通信（30 分）→ R3 その PoP の残りの機械を 25% ずつ（1 組ごとに 10 分比べ、最後の組の後に PoP の全体で 30 分）→ R4 もう 1 つの PoP（翌営業日以降）。機械の drain は今の流れを最長 10 分待つ。2 つの PoP を同じ日に入れ替えない。
- **自動のロールバックの条件**（閾値は ADR-0077）：足す遅れの p99 が古い機械の 1.2 倍か 20ms を超える、`inspection_skipped` の率が古い機械の 2 倍、ログの欠けが 0.01% を超える、プロセスの再起動 1 回、見張りのテナント・復号しない規則の見張りの失敗 1 件、障害の時の表との違い 1 件。
- **バンドルの公開**（目録・分類のバンドル）：毎日の決まった時間に、2 人の承認で署名し、検証の PoP → 本番の PoP の順に出す。本番では、見張りのテナントに `t_canary`、全テナントに `t_all`（既定は 30 分後）から当て、`t_all` の前に誤りを見つけたら戻しのバンドルを出す（[ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md)）。SEV のときは決まった時間の外でも公開してよい（[ADR-0047](../decisions/0047-catalog-release-shadow-and-miss-rate.md)）。
- **脅威の情報の速い経路**：悪いドメインの追加だけは、ガードレールの中で自動の署名で出す例外がある（[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)。P16）。
- **ポリシーのバンドル**：テナントの管理者が公開し、`bundle-signer` は管理者の IdP の再認証の応答を確かめてから署名する（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）。本システムの側は出し方を変えない。ID の差分は境界が自動で署名する（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)）。
- **クライアント**：社内の端末 → 見張りの端末 → テナントの選んだ早期の組 → 全員。テナントは配布の速さを選べる。
- **制御の面**（Fargate）：検証 → 5% → 25% → 100%。
- **ロールバック**：まずフラグで戻す。PoP は機械を drain してから、前のイメージの区画（A/B）で起動し直す。バンドルは前のバンドルの中身を新しい連番で署名し直して出す（連番は前に進む。ADR-0034）。マイグレーションは広げる段だけなので、前のバージョンが今の DB で動く。
- 本番へのデプロイは Ops が承認する（作成者と別の人）。

### 3.1 デプロイの時間帯と凍結

| 対象 | 時間帯 | 凍結（修正だけ） |
| --- | --- | --- |
| 制御の面（管理の画面、検索、ID） | 平日 10〜17 時 | 金曜 15 時以降、日本の祝日の前日、年末年始、エラーバジェットを使い切っている間 |
| PoP のプロキシと鍵の部品 | 平日 20〜23 時（業務の通信の少ない時間） | 同上。加えて月末と月初の 2 営業日、顧客の大きな行事（決算の締め）を知らされた日 |
| 目録・分類のバンドル | 平日 12〜13 時 | 同上 |
| PoP のネットワーク（BGP、回線） | 平日 21〜23 時。Ops の 2 人の承認 | 同上 |
| HSM の操作 | 平日 10〜15 時。セキュリティと Ops の承認 | 同上 |
| `legal.*` の適用 | 平日の昼。法務の承認（[regulatory-compliance-japan.md](../architecture/regulatory-compliance-japan.md) の 4.4 節） | 同上 |

- 上の時間帯と凍結は本システムの既定である。本家の運用の値ではない。

## 4. アラートと手順

手順の文書は [templates/runbook.md](../../../../docs/templates/runbook.md) から作る。工程 1 で、共通の 3 本と、この題材に固有の 3 本を作った。残りは計画で、「作る Story」の列の [roadmap.md](../roadmap.md) の Story の完了の条件に含める（E16 の `runbooks-e16` で揃える）。

**作ったもの**

| アラート（重さ） | 手順 |
| --- | --- |
| すべての障害の一般の手順、SEV の決め方、連絡 | [incident-response.md](incident-response.md) |
| デプロイ中の自動ロールバック、手のロールバック | [deploy-and-rollback.md](deploy-and-rollback.md) |
| 制御の面のリージョンの障害、Aurora の写しの遅れ | [disaster-recovery.md](disaster-recovery.md) |
| PoP の停止、PoP の劣化、切り替えの遅れ（page） | [pop-failover.md](pop-failover.md) |
| CA の鍵の漏れの疑い、HSM の記録の食い違い（page、SEV1） | [tenant-ca-compromise.md](tenant-ca-compromise.md) |
| 誤ったポリシー・目録のバンドルによる止めすぎ・通しすぎ（page） | [bad-bundle-rollout.md](bad-bundle-rollout.md) |

**計画のもの**

| アラート（重さ） | 手順（予定のファイル名） | 作る Story |
| --- | --- | --- |
| 検査のエンジンの障害、`inspection_skipped` の急増、サーキットブレーカーの開き（page）。HSM の停止のときの drain の判断（[availability-and-failure-modes.md](../architecture/availability-and-failure-modes.md) の 4.8 節）を含む | `inspection-engine-outage.md` | `scan-broker` |
| テナントの取り違えの疑い、見張りのテナントの確かめの失敗（page、SEV1 の候補）。どの PoP か、どの性質か、drain の判断。調べに通信の中身を使わない | `tenant-mixup.md`（tenant-isolation の領域が `tenant-mixup-suspected.md` と呼んだもの） | `canary-tenants` |
| 復号しない規則の破り（page、SEV1 の候補） | `do-not-decrypt-breach.md` | `do-not-decrypt-rules` |
| ログの欠け、手元の保管の増加 | `log-pipeline-backlog.md` | `log-spool` |
| SIEM への書き出しの遅れ | `siem-export-lag.md` | `siem-export` |
| 回線・BGP の障害、DDoS | `network-incident.md` | `pop-transit-and-peering` |
| クライアントの更新の不具合（端末の通信が出ない） | `client-rollout-failure.md` | `client-windows`、`client-macos` |
| SaaS の変更による見分けの失敗 | `app-signature-drift.md` | `catalog-miss-rate-monitor` |
| 個人のデータの漏れの疑い（page、SEV1 の候補） | `privacy-leak-response.md`（漏えい等の報告の判断は法務：L3） | `event-schema-and-redaction` |
| 捜査機関からの照会 | `legal-request.md`（法務の L8 の後に確定） | `legal-request-procedure` |
| 互換の問題の問い合わせ（再現の記録、互換の一覧への追加、テナントへの知らせ） | `compat-exception.md` | `browser-compat-suite` |
| HSM の故障（1 台の交換と鍵の写し直し、2 台の停止の時の drain の判断） | `hsm-failure.md` | `hsm-pair-and-replication` |
| `bundle-signer` の停止、署名の失敗の率の上がり（公開の全停止。執行は続く） | `bundle-signer-outage.md` | `bundle-signer-tenant-policy` |
| 監査ログの鎖の食い違い（セキュリティを呼ぶ） | `audit-chain-mismatch.md` | `admin-audit-chain` |
| 正しいドメインを止めた（テナントの例外の案内、速い経路の停止、外す差分の公開） | `threat-false-positive.md` | `threat-fastpath-publication` |
| SaaS の変更で操作の見分けが壊れた（影響のアプリの特定、`unknown` の規則の案内、SEV での署名の直し、戻し） | `app-signature-drift.md` に含める（app-catalog の領域が `catalog-signature-breakage.md` と呼んだもの） | `catalog-miss-rate-monitor` |
| DLP の規則の報告と進んだ率の急増（テナントへの知らせ、`coach` に下げる提案。テナントのポリシーは変えない） | `dlp-false-positive-surge.md` | `dlp-false-positive` |
| 無効化の反映の遅れ（30 分）、署名の境界の待ち、連番の飛びの多発 | `identity-sync-backlog.md` | `identity-delta-distribution` |
| 多数の無効化の保留（テナントへの連絡と 24 時間の期限） | `mass-deprovision-hold.md` | `mass-deprovision-hold` |
| `legal.*` の適用（バンドルの作り直しの確かめ、見張りの端末での復号しない規則の確かめ） | `legal-config-apply.md` | `legal-catalog-netskope` |
| PoP の機械の盗難（隔離を 15 分以内） | `pop-hardware-theft.md` | `pop-secure-boot-and-disk` |
| 鍵の交換（行ごとの手順と新旧の重ね） | `key-rotation.md` | `key-inventory` |
| 送り出しの IP の急増と苦情 | `egress-abuse.md` | `egress-abuse-monitoring` |
| 専用線の障害の間の計測の見方 | `telemetry-gap.md` | `pop-telemetry-pipeline` |
| 専用線の障害（1 本、2 本、予備の VPN の使用が 4 時間を超えたとき） | `direct-connect-outage.md` | `backup-vpn` |

各手順に入れる中身（領域の文書から）：

- `client-rollout-failure.md`：段の自動で止める条件、端末が前のバージョンに戻ったことの確かめ、OS の更新で捕まえが壊れたときの急ぎの修正の流れ（[steering-and-client.md](../architecture/steering-and-client.md)）。
- `network-incident.md`：回線の事業者 1 つの停止、経路の広告の誤り、洗浄のサービスへの迂回と戻し（[pop-and-network.md](../architecture/pop-and-network.md)）。
- `log-pipeline-backlog.md`：手元の保管の量、送り直しの速さ、照らし合わせの差の調べ方。`siem-export-lag.md`：宛先ごとの再試行の状態、`disabled` からの再開、7 日を超えた欠けの知らせ（[event-logs-alerts-and-siem.md](../architecture/event-logs-alerts-and-siem.md)）。
- `legal-request.md`：[regulatory-compliance-japan.md](../architecture/regulatory-compliance-japan.md) の 6 節の流れ、2 人の承認、保全の期限の管理、引き渡しの記録。

**アラートの候補**（領域の文書が足したもの。重さと閾値の正本は、作るときにこの節に書く）：`http_malformed` のテナントごとの急増、テナントの検査のバッファの池の使用率 90%、`trust bundle` の古さ 48 時間、`name_unknown`・`name_mismatch` の率、テナントの CA の期限の 30・7 日前、テナントの借りの量の急増、端末ごとの上限での拒否の急増、予備の VPN への切り替え、署名の失敗の率、`log-spool` の送り直しの遅れ。

- すべてのアラートは、対応する手順の URL を注釈に持つ（CI で検査する。observability の領域）。
- 計画の手順を作るまでは、[incident-response.md](incident-response.md) の一般の手順で対応する。顧客への障害の知らせは、状況のページと管理の画面のお知らせで行う。
- テナントの取り違え・CA の鍵・復号しない規則の事象は、セキュリティの担当を必ず呼ぶ。

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| HSM の記録と PoP の記録の照らし合わせの結果の確認 | 毎日 | セキュリティ |
| PoP と保管のイベントの件数の照らし合わせの確認 | 毎日 | Ops |
| 目録・分類のバンドルの公開（2 人の承認） | 平日 | Dev、QA |
| `inspection_skipped` の率と障害の時の事象の見直し | 毎週 | Ops、QA |
| バンドルの署名、HSM の操作、サポートの権限の使用の記録の見直し | 毎週 | セキュリティ |
| エージェントの資格の権限の棚卸し | 毎週 | セキュリティ |
| 合成のアカウントの見分けの結果と、当たらない率の見直し | 毎週 | Dev |
| PoP の drain と切り替えの訓練（1 つの PoP を止める） | 毎月 | Ops |
| 制御の面の DR の訓練（大阪） | 半年ごと | Ops |
| CA の交換の訓練（見張りのテナントで） | 半年ごと | セキュリティ、Ops |
| 費用の見直し（利用者あたりの原価） | 毎月 | Ops、PM |
| PoP ごとの最大の時の使用率と換算の使用率の確認（[capacity.md](../architecture/capacity.md) の 7 節） | 毎月 | Ops |
| 洗浄のサービスへの迂回の訓練 | 四半期ごと | Ops |
| ROA と経路の広告の照合 | 毎週 | Ops |
| 送り出しの IP の評判の確認 | 毎週 | Ops |
| 踏み台の記録と JIT の承認の照らし合わせ | 毎週 | セキュリティ |
| 鍵の台帳と IAM の照らし合わせ | 毎週 | セキュリティ |
| PoP の機械の盗難の訓練 | 半年ごと | セキュリティ、Ops |
| `watch` の見張りの端末と試しの送り先の棚卸し | 毎月 | Ops |
