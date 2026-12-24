# Runbooks: VS Code

Ops が持つ運用の文書。**SLO の値とアラートの一覧の正本はこの文書**で、品質の判定の基準は [quality.md](../quality.md) の 4 節にある。

この題材の運用は、2 つの点で SaaS と違う。サービスが止まっても、利用者の編集は続く。反対に、出してしまった悪い更新と悪い拡張は、利用者の機械に残り、こちらから入って直せない。このため、止まることより、**誤ったものを配ること**を重く見る。迷ったら配布を止める。

## 1. SLI と SLO

| SLI | 良いイベント（数える場所） | SLO（S1） | 外れたとき |
| --- | --- | --- | --- |
| 配布の可用性 | 外の見張りが、目録・拡張・更新を取れた割合（CDN） | 月間 99.9%（NFR-010） | 1 時間のバーンレート 14.4 倍で呼び出し |
| 公開と検索の可用性 | `registry-api` の 5xx 以外の割合 | 月間 99.5%（NFR-010） | 同じ条件でチケット |
| 目録の新しさ | timestamp の期限までの残り | いつも 12 時間以上 | 12 時間でチケット、6 時間で呼び出し |
| 止める一覧の届き | 止めた時刻の 2 時間後からの 1 時間に来た要求のうち、持っている番号が、止めた番号以上のもの（[ADR-0080](../decisions/0080-service-sli-without-device-ids.md)）。台数ではなく要求の割合で、低めに出る | 95%（NFR-010） | チケット。[malicious-extension.md](malicious-extension.md) |
| 署名の合わない導入 | 見張りの端末での、改変した見本の導入の成功 | 0（K7） | 1 件で呼び出し（SEV1） |
| 更新の成功 | 更新の結果の知らせのうち、成功 | 99.5% | 段階を進めない。起動の失敗が 0.1% を超えたら止める |
| 自動の戻し | 新しいバージョンのうち、戻した端末 | 0.05% 未満 | 段階の配布を止める。[bad-app-update.md](bad-app-update.md) |
| 異常終了のない利用 | 同意した端末の、異常終了のない日の割合 | 99.5% | 前の 1.5 倍を超えたら段階を止める。ただし S1 の台数では偶然でも止まり（3 段のどこかで約 35%）、本当に 1.5 倍でも半分は止まらない。100% の 7 日後に、1 回の検定で確かめ直す。止まらないことを「良い」と読まない（[ADR-0070](../decisions/0070-rollout-judgement-with-small-samples.md)） |
| 打鍵の処理の時間 | 同意した端末の p95（端末の種類ごと） | 前のバージョンの 1.2 倍以内 | 段階を止める。両側に 300 台ない時は「判定できない」 |
| 急ぎの安全の修正 | Chromium の重大な修正の公開から、自分のリリースまで | 7 日以内（NFR-011） | 5 日で呼び出し |
| 審査の待ち | `Held` の拡張が、人の判断を受けるまで | 95% が 2 営業日以内 | チケット |

目標を置かずに見る値：検査の時間、`Held` の率、大阪への写しの遅れ、更新の結果の沈黙の差。

更新の成功と戻しは、更新の結果の知らせで数える。異常終了と打鍵は同意した端末だけなので、偏りがある（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)）。

## 2. 上限とフラグ

| 対象 | 値 | 正本 | 運用で変えてよいもの |
| --- | --- | --- | --- |
| 拡張の資源の上限 | メモリ 128 MB、1 回の呼び出しの計算 5 秒、CPU 20% | [ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md) | — |
| 拡張の自動の更新 | 24 時間の待ち、10% → 50% → 100% | [ADR-0007](../decisions/0007-extension-registry-supply-chain.md) | `ops.ext_rollout_enabled`（止めるだけ）。**切ると、`control` に全体の `hold` を書いて署名する。** 1 人のパスキーが要り、端末に効くまで最長 1 時間 10 分。サーバーの設定だけを変えても端末には届かない |
| 新しい公開の受け付け | — | 同上 | `ops.publish_enabled`（止めるだけ） |
| アプリの段階の配布 | 1% → 10% → 50% → 100% | [ADR-0011](../decisions/0011-app-update-and-rollback.md) | `ops.app_rollout_enabled`（止めるだけ）。切ると、前もって 2 人が承認した「割合を 0 にする」目録を出す。取り終えて `Staged` になった端末は止まらず、止めるには `avoid` に載せる（2 人の承認）。進めるのも 2 人の承認 |
| 計測の受け口 | — | [ADR-0013](../decisions/0013-telemetry-and-privacy.md) | `ops.telemetry_intake_enabled`（止めるだけ） |

止めたものを戻す操作は、2 人の承認を要する。止める一覧から外すことも同じ。

## 3. リリース

- アプリ：4 週ごと。平日の 10〜15 時に段階を進める。金曜、祝日の前日、年末年始は進めない。急ぎの安全の修正は例外で、いつでも出す。
- レジストリ：検証 → 5% → 25% → 100%。平日の 10〜17 時。
- 目録の署名は、役割ごとに動かし方が違う。正本は [ADR-0010](../decisions/0010-agent-boundaries.md) の「署名の種類」の表。

| 署名 | 動かし方 |
| --- | --- |
| `root` | オフラインで 5 人のうち 3 人 |
| アプリの OS の署名と `targets`、拡張の `targets` | 2 人の承認 |
| `control` の `Blocked`、`hold`・`Yanked` を外すこと | 2 人のパスキー |
| `hold`、`Yanked`、`expedited` | 1 人のパスキー |
| `ext-bin-*`（検査に通った拡張） | 自動。`metadata-signer` が証拠の全部を確かめた時だけ。`Held` だったものは審査の人のパスキーも要る |
| `snapshot`・`timestamp` | 自動。1 時間ごとと、変更の直後 |

- 詳しい手順は [deploy-and-rollback.md](deploy-and-rollback.md)。

## 4. アラートと手順

| アラート（重さ） | 手順 |
| --- | --- |
| すべての障害の一般の手順、SEV の決め方 | [incident-response.md](incident-response.md) |
| リリース、サービスの切り戻し | [deploy-and-rollback.md](deploy-and-rollback.md) |
| リージョンの障害、DB と目録の復旧 | [disaster-recovery.md](disaster-recovery.md) |
| 起動の失敗・異常終了・遅れの悪化（段階の配布が止まった）（page） | [bad-app-update.md](bad-app-update.md) |
| 悪意のある拡張の通報、公開者の乗っ取り（page） | [malicious-extension.md](malicious-extension.md) |
| 記録にない署名 1 件、目録と DB・証拠の違い 1 件（page、SEV1） | 全体に `hold` を出し、公開を止める。[incident-response.md](incident-response.md)、できた後は `signing-key-compromise.md` |
| 止める一覧の変更が、10 分たっても CDN に出ない（page） | [disaster-recovery.md](disaster-recovery.md) の手順 3 |
| 大阪への写しの遅れ 15 分（チケット）、60 分（page） | [disaster-recovery.md](disaster-recovery.md) |
| `watch` の心拍の途絶 10 分（page） | 別の経路で呼び出す。見張りが戻るまで段階を進めない |
| 更新の結果の沈黙の差 5 ポイント（チケット） | 段階を進めずに調べる。[bad-app-update.md](bad-app-update.md) |
| 計測の受け口の型の誤り 1%、集計の遅れ 3 時間（チケット） | アプリか一覧の誤りを直す |
| 同じ拡張への通報が 1 時間に 5 件（page） | [malicious-extension.md](malicious-extension.md) |
| `ref-*` の待ち 30 分（チケット） | 台数と重なりを見る（QA） |

計画のもの（E17 までに作る）：

| アラート | 手順（予定） | 作る Epic |
| --- | --- | --- |
| 署名の鍵の漏れの疑い、root の鍵の入れ替え | `signing-key-compromise.md`。`ext-repo` と `app-repo`、東京と大阪の鍵の別を書く | E14 |
| 目録の期限切れが近い | `metadata-expiry.md`。2 つの目録の別を書く | E14 |
| Chromium・Wasmtime・`js-runtime`・文法の重大な脆弱性 | `upstream-vulnerability.md`。DT-UPD-003 で分ける。文法 1 つを止める手順（同梱は急ぎの更新、拡張は止める一覧）、`renderer` の乗っ取りが確認の画面の偽造につながることを書く | E15 |
| 編集の消失の報告 | `data-loss-report.md`。アプリを閉じずに `recovery/` を写してもらう。`quarantine` を見る。中身は送ってもらわず、記録の形（長さと種類）だけから再現の列を作る。写しの照合の失敗の数を見る。1 件でも確かなら段階を止める | E6 |
| 計測に秘密が混じった疑い | `telemetry-leak.md`。生のものの消去と、集計の作り直しの順を書く | E17 |
| AI が許しのない操作をしたという報告 | `agent-escape-report.md`。手元の記録を利用者が選んで送る手順、急ぎの更新で AI を切る判断 | E16 |
| 脆弱性の報告を受けた | `vulnerability-report.md` | E17 |
| 組織の設定で拡張や AI が止まったという問い合わせ | `policy-support.md`。最初に `policy status` の出力を見る | E15 |
| 基準の機械が使えず、打鍵の関門が動かない | `latency-gate-broken.md` | E1 |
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
| 基準の機械の較正（光のセンサー） | リリースの候補ごと。OS の更新の前後では、同じビルドを測る | QA |
| ビルドの機械と `ref-*` の OS の入れ直し | 毎週 | Dev、QA |
| CEF の枝の支えの残りの日数の確認 | 毎週（自動） | Dev |
| コード署名の証明書の更新 | 期限の 90 日前 | Ops |
| CEF を自分で作る訓練、段階の停止の訓練 | 3 か月ごと | Dev、Ops |
| 急ぎの更新の訓練、GitHub の機械なしで作る訓練 | 半年ごと | Dev、Ops |
| 大阪の元への切り替えの確かめ（検証の環境） | 3 か月ごと | Ops |
| 目録の鍵の入れ替えの訓練（試験用の目録） | 半年ごと | セキュリティ |
| AI の提供者の応答の形の変化（夜ごとの試験の失敗）への対応 | 起きた時 | Dev |
| 費用の見直し | 毎月 | Ops、PM |
