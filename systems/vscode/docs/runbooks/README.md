# Runbooks: VS Code

Ops が持つ運用の文書。**SLO の値とアラートの一覧の正本はこの文書**で、品質の判定の基準は [quality.md](../quality.md) の 4 節にある。

この題材の運用は、2 つの点で SaaS と違う。サービスが止まっても、利用者の編集は続く。反対に、出してしまった悪い更新と悪い拡張は、利用者の機械に残り、こちらから入って直せない。このため、止まることより、**誤ったものを配ること**を重く見る。迷ったら配布を止める。

## 1. SLI と SLO

| SLI | 良いイベント（数える場所） | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 配布の可用性 | 外の見張りが、目録・拡張・更新を取れた割合（CDN） | 月間 99.9%（NFR-010） | 1 時間のバーンレート 14.4 倍で呼び出し |
| 公開と検索の可用性 | `registry-api` の 5xx 以外の割合 | 月間 99.5%（NFR-010） | 同じ条件でチケット |
| 目録の新しさ | timestamp の期限までの残り | いつも 12 時間以上 | 12 時間でチケット、6 時間で呼び出し |
| 止める一覧の届き | 止めてから 2 時間以内に新しい一覧を取った端末（日ごとの端末のうち） | 95%（NFR-010） | チケット。[malicious-extension.md](malicious-extension.md) |
| 署名の合わない導入 | 見張りの端末での、改変した見本の導入の成功 | 0（K7） | 1 件で呼び出し（SEV1） |
| 更新の成功 | 更新の結果の知らせのうち、成功 | 99.5% | 段階の配布を止める |
| 自動の戻し | 新しいバージョンのうち、戻した端末 | 0.05% 未満 | 段階の配布を止める。[bad-app-update.md](bad-app-update.md) |
| 異常終了のない利用 | 同意した端末の、異常終了のない日の割合 | 99.5% | 前の 1.5 倍で段階を止める |
| 打鍵の処理の時間 | 同意した端末の p95（端末の種類ごと） | 前のバージョンの 1.2 倍以内 | 段階を止める |
| 急ぎの安全の修正 | Chromium の重大な修正の公開から、自分のリリースまで | 7 日以内（NFR-011） | 5 日で呼び出し |
| 審査の待ち | `Held` の拡張が、人の判断を受けるまで | 95% が 2 営業日以内 | チケット |

更新の成功と戻しは、更新の結果の知らせで数える。異常終了と打鍵は同意した端末だけなので、偏りがある（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)）。

## 2. 上限とフラグ

| 対象 | 値 | 正本 | 運用で変えてよいもの |
| --- | --- | --- | --- |
| 拡張の資源の上限 | メモリ 128 MB、呼び出し 5 秒、CPU 20% | [ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md) | — |
| 拡張の自動の更新 | 24 時間の待ち、10% → 50% → 100% | [ADR-0007](../decisions/0007-extension-registry-supply-chain.md) | `ops.ext_rollout_enabled`（止めるだけ） |
| 新しい公開の受け付け | — | 同上 | `ops.publish_enabled`（止めるだけ） |
| アプリの段階の配布 | 1% → 10% → 50% → 100% | [ADR-0011](../decisions/0011-app-update-and-rollback.md) | `ops.app_rollout_enabled`（止めるだけ）。進めるのは 2 人の承認 |
| 計測の受け口 | — | [ADR-0013](../decisions/0013-telemetry-and-privacy.md) | `ops.telemetry_intake_enabled`（止めるだけ） |

止めたものを戻す操作は、2 人の承認を要する。止める一覧から外すことも同じ。

## 3. リリース

- アプリ：4 週ごと。平日の 10〜15 時に段階を進める。金曜、祝日の前日、年末年始は進めない。急ぎの安全の修正は例外で、いつでも出す。
- レジストリ：検証 → 5% → 25% → 100%。平日の 10〜17 時。
- 目録の timestamp：自動で 1 時間ごとに署名し直す。ほかの役割の署名は人の承認。
- 詳しい手順は [deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

| アラート（重さ） | 手順 |
| --- | --- |
| すべての障害の一般の手順、SEV の決め方 | [incident-response.md](incident-response.md) |
| リリース、サービスの切り戻し | [deploy-and-rollback.md](deploy-and-rollback.md) |
| リージョンの障害、DB と目録の復旧 | [disaster-recovery.md](disaster-recovery.md) |
| 起動の失敗・異常終了・遅れの悪化（段階の配布が止まった）（page） | [bad-app-update.md](bad-app-update.md) |
| 悪意のある拡張の通報、公開者の乗っ取り（page） | [malicious-extension.md](malicious-extension.md) |

計画のもの（E17 までに作る）：

| アラート | 手順（予定） | 作る Epic |
| --- | --- | --- |
| 署名の鍵の漏れの疑い、root の鍵の入れ替え | `signing-key-compromise.md` | E14 |
| 目録の期限切れが近い | `metadata-expiry.md` | E14 |
| Chromium・Wasmtime の重大な脆弱性 | `upstream-vulnerability.md` | E15 |
| 編集の消失の報告 | `data-loss-report.md` | E6 |
| 計測に秘密が混じった疑い | `telemetry-leak.md` | E17 |
| 削除の申し出、捜査機関の照会 | `legal-request.md`（法務の L3 の後） | E14 |

## 5. 定期作業

| 作業 | 頻度 | 持ち主 |
| --- | --- | --- |
| 止める一覧の訓練（試験用の拡張） | 毎月 | Ops |
| 審査の判断と取り下げの記録の見直し | 毎週 | セキュリティ、PM |
| 上流（CEF、Wasmtime、tree-sitter の文法、crate）の脆弱性の確認 | 毎日（自動）、判断は人 | Dev |
| エージェントの資格の権限の棚卸し | 毎週 | セキュリティ |
| 計測の実物の抜き取りの確認（秘密がないか） | 毎月 | セキュリティ |
| root の鍵の持ち主と保管の確認 | 半年ごと | セキュリティ |
| DB と目録の復元の訓練 | 半年ごと | Ops |
| 基準の機械の較正（光のセンサー） | リリースの候補ごと | QA |
| 費用の見直し | 毎月 | Ops、PM |
