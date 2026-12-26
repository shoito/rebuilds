# Regulatory and privacy Japan: CrowdStrike

日本の法令への対応の枠組み。L1〜L9（[intent.md](../intent.md)）について、設計が用意する選択肢、結論で変わる値、決まるまでの安全な既定を書く。全体像は [README.md](README.md) にある。

**この文書は、法令の解釈の結論を書かない。** L1〜L9 はどれも**法務の確認待ち**である。書くのは、どの結論が出ても動く仕組みと、結論が出るまで動かさないものである。

| 決定 | ADR |
| --- | --- |
| 未決の値を `legal.*` の一覧で持ち、決まるまで集めない・送らない側に倒す | [0063](../decisions/0063-legal-config-catalog-with-minimal-collection.md) |
| 照会を案件で扱い、保管済みの記録だけを、範囲と期限を決めて保全する | [0064](../decisions/0064-legal-request-case-and-scoped-hold.md) |

## 1. 範囲

持つもの：L1〜L9 の枠組み、`legal.*` の一覧と読み方、人が使う端末のゲート、照会の手順と保全。

| 持たないもの | 担当する領域 |
| --- | --- |
| 集める項目とマスキングの実装、保持の消去 | `telemetry-pipeline-and-search.md` |
| 社員への通知画面と、集めるものの一覧の画面 | `admin-console-and-investigation.md` |
| 隔離と取得の動き | `response-and-isolation.md`、[security.md](security.md) |
| レピュテーションの提供者への問い合わせ | `detection-content.md` |
| 漏えい・侵害の技術の対応 | [security.md](security.md)、[runbooks/](../runbooks/README.md) |

## 2. 要件

| 要件 | 値 |
| --- | --- |
| NFR-014 | 集めない種類と、マスクするべき値が、端末の外に出た件数 0 |
| NFR-015 | テナントの記録を日本国外に保存した件数 0 |
| REQ-LEGAL-001 | 承認の記録のない `legal.*` の値が、本番で効いた件数 0 |
| REQ-LEGAL-002 | 未設定の鍵が、4.2 節と違う値を返した件数 0 |
| REQ-LEGAL-003 | ゲートの値がそろう前に、人が使う端末が登録された件数 0 |
| REQ-LEGAL-004 | 照会を理由に、端末へ送られた命令 0 |

## 3. 制度の形と本家（確認したこと）

本システムへの当てはめは、すべて法務の確認待ちである。

| 項目 | 確認したこと | 出典（確認日） |
| --- | --- | --- |
| 従業者のモニタリング | 個人情報保護委員会の Q&A 5-7 が、目的の特定と明示、責任者と権限、ルールの策定と徹底、運用の確認を留意点に挙げる。重要な事項を定める時は、労働組合等への通知と、必要に応じた協議が望ましいとする | [Q5-7](https://www.ppc.go.jp/all_faq_index/faq1-q5-7/)（2026-12-23） |
| 個人情報保護法 | 委託、外国にある第三者への提供、漏えい等の報告の規定がある | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/415AC0000000057)（[Netskope の題材](../../../netskope/docs/architecture/regulatory-compliance-japan.md)の 3 節で確認。2026-12-21） |
| 不正指令電磁的記録に関する罪 | 刑法第 168 条の 2 と第 168 条の 3 に、作成・提供・取得・保管などの規定がある | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/140AC0000000045)（検索結果の要約で確認した。条文の本文は**未検証**。2026-12-23） |
| 通信の秘密 | 電気通信事業法に規定がある | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/359AC0000000086)（Netskope の題材で確認。2026-12-21） |
| 暗号の輸出 | 外為法に、貨物と技術の輸出管理の規定がある | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/324AC0000000228)（同上） |
| 本家のクラウドの場所 | センサーの設定の文書が挙げる値は `us-1`、`us-2`、`us-3`、`eu-1`、`us-gov-1`、`us-gov-2`。日本の値はない | [falcon_configure](https://developer.crowdstrike.com/falcon-sensor/ansible/roles/falcon-configure/)（2026-12-23）。日本の顧客の記録の置き場所は**未検証** |
| 本家の認証 | Trust Center の一覧に ISMAP はない | [Trust Center](https://trust.crowdstrike.com/)（2026-12-23）。登録の有無は**未検証** |

## 4. `legal.*` の一覧

### 4.1 読み方

列と承認の手順は [Coinbase の ADR-0062](../../../coinbase/docs/decisions/0062-legal-config-catalog-and-approval.md) を引き継ぐ。値は法務が承認し、`legalValue(key, at)` だけで読む。センサーが使う値は、署名した設定として配る。センサーは、設定がない時も、下の「未設定の時」で動く。

### 4.2 一覧（DT-LEGAL-001）

この表が正本である。「ゲート」は、人が使う端末を登録する前に必要なもの（登）と、GA の前に必要なもの（G）を示す。登はすべて G でもある。

| # | 鍵 | L | 持ち主の領域 | 未設定の時（本番） | ゲート |
| --- | --- | --- | --- | --- | --- |
| 1 | `legal.telemetry_upload_enabled` | L1・L2 | telemetry-pipeline-and-search | 送らない。端末内の検知と停止は動く | 登 |
| 2 | `legal.event_default_fields` | L1・L2 | 同上 | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) の表から増やせない | 登 |
| 3 | `legal.network_event_upload_enabled` | L7 | 同上 | 通信の宛先と名前を端末の外へ送らない | 登 |
| 4 | `legal.retention_max_days` | L2・L8 | 同上 | ADR-0010 の期間を上限にし、延ばせない | 登 |
| 5 | `legal.employee_notice_text` | L1 | admin-console-and-investigation | 文がないので、行 1 も有効にできない | 登 |
| 6 | `legal.byod_allowed` | L1 | identity-and-device-enrollment | 許さない。会社の持ち物の印がない端末の登録を拒否する | — |
| 7 | `legal.remote_action_notice_mode` | L1・L4 | admin-console-and-investigation | 操作対象の端末に必ず通知を出す。通知の文が決まるまで、ファイルの取得は使えない | 登 |
| 8 | `legal.file_collection_enabled` | L4・L5 | response-and-isolation | 許さない。`command-signer` が署名しない | — |
| 9 | `legal.sample_handling_mode` | L5 | response-and-isolation、security | `none`。隔離の保管も取得もしない。プロセスは止める | G |
| 10 | `legal.cross_tenant_data_use` | L2 | detection-content、cloud-detection-and-incidents | テナントをまたいで使わない。試験は合成のデータだけ | 登 |
| 11 | `legal.intel_lookup_offshore_allowed` | L3 | detection-content | 許さない。手元の一覧にないものは `unknown` | — |
| 12 | `legal.ai_summary_enabled` | L3 | admin-console-and-investigation | 許さない。要約の画面を出さない | — |
| 13 | `legal.sensor_allowed_countries` | L3・L6 | identity-and-device-enrollment | 日本だけ。海外の事務所の端末を登録しない | — |
| 14 | `legal.breach_report_roles` | L2 | この領域 | ゲートを通さない（誰が報告するかが決まらない） | 登 |
| 15 | `legal.law_enforcement_notice_policy` | L8 | この領域 | `notify`（テナントに通知する） | G |
| 16 | `legal.incident_liability_terms` | L9 | この領域 | GA を通さない | G |
| 17 | `legal.collected_file_retention_days` | L4・L5 | response-and-isolation、security | 行 8 を有効にできない。案は 30 日 | — |
| 18 | `legal.evidence_copy_enabled` | L2・L8 | telemetry-pipeline-and-search | 検知の前後の記録の 1 年のコピーを作らない（[ADR-0039](../decisions/0039-event-storage-search-and-evidence.md)）。記録は 30 日で消える | — |

- 行 10 は、リングの健康の報告（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)）と、規則の誤りの率（[ADR-0007](../decisions/0007-split-detection-between-sensor-and-cloud.md)）にも関わる。どちらもテナントをまたいで数える。L2 の問いに含めて確認する。
- 行 11 が「許さない」の間、[ADR-0006](../decisions/0006-sensor-failure-decision-table.md) の行 7（レピュテーションの一覧に載っていない）が増える。既定は通すので、業務は止まらない。

### 4.3 結論とゲートの関係

結論の日は決まっていないので、日付ではなく依存で示す。

```mermaid
flowchart LR
    La["L1 モニタリング"]
    Lb["L2 個人情報"]
    Lg["L7 通信の秘密"]
    Lc["L3 越境"]
    Ld["L4 取得と操作"]
    Le["L5 検体"]
    Lf["L6 輸出"]
    Lh["L8 照会"]
    Li["L9 責任"]
    gate["人が使う端末の登録<br/>R1 と顧客の試し"]
    pilot["90 日の試験運用（E14）"]
    ga["GA の判定"]
    opt["切ったまま GA できる機能<br/>取得・国外のレピュテーション・要約・海外"]

    La --> gate
    Lb --> gate
    Lg --> gate
    Ld --> gate
    gate --> pilot --> ga
    Le --> ga
    Lh --> ga
    Li --> ga
    Lc --> opt
    Ld --> opt
    Le --> opt
    Lf --> opt
```

- L4 は、操作の通知（行 7）が登録前に、取得（行 8）は後でもよい。
- 90 日の試験運用は登録後に始まる。したがって、L1・L2・L4 の通知の部分・L7 の結論は、**GA の 90 日以上前**に必要である。
- L5 が出ない間は、隔離と取得が切れたままなので、対応の一部を試せない。

## 5. 論点ごとの枠組み

「用意するもの」は、どの結論でも使えるように作る。

| L | 用意するもの | 結論で変わるもの |
| --- | --- | --- |
| L1 労務のモニタリング | 集めるものの一覧の画面、社員への通知、規程の雛形の置き場所、周知を済ませたというテナントの表明の記録、`user_ref` と名前の分離、閲覧の記録 | 文の中身、表明の形、私物の端末の可否 |
| L2 個人情報 | 取り扱いの台帳、テナントごとの消去と返却、漏えいの範囲を端末と期間で出すツール、閲覧の記録 | 委託か否か、テナントをまたぐ統計の可否、報告の分担 |
| L3 越境 | 外へ送る項目の許可リスト、送信先の国の台帳、機能ごとの切り替え | 許す提供者と国、同意や説明の形 |
| L4 取得と操作 | 2 人の承認、理由の記入、対象の端末への通知、取得の件数上限 | 取得の可否、通知の時期と文 |
| L5 検体 | 端末内の隔離、別のアカウント、読める者の限定、期間 | 保管と取得の可否、期間、渡し方 |
| L6 輸出管理 | 配ってよい国の一覧、センサーの暗号の部品一覧、配った先の記録 | 国の一覧、届け出の要否 |
| L7 通信の秘密 | 通信の記録だけを切る設定、宛先の名前を伏せる設定 | 記録の可否、項目、同意の形 |
| L8 照会 | 案件、範囲を決めた保全、2 人の取り出し、通知の記録（6 節） | 応じるか、通知するか、いつ通知するか |
| L9 障害の責任 | 事故の証拠の一式（7 節） | 契約の文、通知の期限 |

## 6. 照会と保全（L8）

```mermaid
stateDiagram-v2
    [*] --> received : 照会を受けた
    received --> held : 法務が範囲を決め 2 人が承認
    received --> closed : 応じない、テナントへ回す
    held --> exported : 法務が開示を決め 2 人で取り出す
    held --> closed : 開示しない、期限が切れた
    exported --> closed : 引き渡しを記録
    closed --> [*] : 保全を外す
```

保全と消去の判定（DT-LEGAL-002）。

| 行 | 保全の範囲内か | 保全の期限 | いつもの保持期間 | 結果 |
| --- | --- | --- | --- | --- |
| 1 | 中 | 前 | 問わない | 残す |
| 2 | 中 | 過ぎた・外した | 前 | 残す |
| 3 | 中 | 過ぎた・外した | 過ぎた | 次の日の消去で消す |
| 4 | 外 | — | 前 | 残す |
| 5 | 外 | — | 過ぎた | 消す |

- **保全するのは、範囲の行だけのコピーである**（2026-12-26 に決定）。1 つのファイルに多くの端末の記録が入るので、ファイルごと残すと、範囲外の社員の記録も残る。表の「残す」はコピーのことで、元のファイルは行 5 のとおりに消す。
  - コピーは別のバケットに置き、専用の鍵で暗号化する。元のファイルごとに、ハッシュ、コピーした行数、時刻を一覧（`legal_holds.manifest_object_key`）に書く。範囲の行が 0 件のファイルも載せる。
  - **一覧に載るまで、範囲の時間に当たる元のファイルを消さない。** 承認が期限の直前でも、コピーの途中で消えないようにするためである。
  - 端末にたまっていた記録は、後から届くことがある。保全の期限まで、毎日の消去の前に範囲の行を探し直し、新しい行を追加する。
  - 範囲の行だけのコピーを証拠として認めるかは、L8 の問いである。
- 保全は既定 90 日。延ばす時は承認し直す（[ADR-0064](../decisions/0064-legal-request-case-and-scoped-hold.md)）。
- **対象は保管済みの記録だけ**である。照会を理由に、端末から新しく取らない。
- 期限の 14 日前に、法務に通知する。

### 6.1 例：1 人の利用者の記録の保全

3 月 10 日に、テナント A の 1 人の利用者について照会が来た。3 月 12 日に法務が範囲を決めた。

| 項目 | 値 | 計算 |
| --- | --- | --- |
| 範囲 | `user_ref` 1 つ、端末 1 台、2 月 20 日〜3 月 10 日 | 19 日分 |
| 件数と量 | 38 万件、190 MB | 2 万件 × 19 日、1 件 500 バイト（[README.md](README.md) の 2 節） |
| 失ったもの | なし | 2 月 20 日の記録の期限は 3 月 22 日。12 日に保全したので間に合った |
| 保全の期限 | 6 月 10 日 | 3 月 12 日から 90 日 |
| ほかの社員の記録 | 30 日で消える | 範囲外 |

照会を受けてから法務が決めるまでの間も、記録は消えていく。`received` の間に期限が来る記録があれば、件数と日付を法務に出す。先に仮の保全をしてよいかは L8 の問いである。

## 7. 障害の責任のための証拠（L9）

責任の範囲は設計が決めない。設計は、後から事実を確認できる証拠を残す。更新の事故や誤った隔離時に、テナントごとに次を出せるようにする。

| 証拠 | 出どころ |
| --- | --- |
| どの端末が、何を、いつ適用したか | `apply_intent`、`apply_healthy` |
| 更新で止まった端末と、自分で戻った時刻 | 公開の席の結果（`rollout_seats`）と、復旧の履歴（`sensor_recovery_events`） |
| どのリングで、何台で止めたか | `rollout-service` の記録 |
| 隔離の理由、承認した人、解除の時刻 | 監査の記録 |
| テナントが選んだ設定（遅らせる幅、自動隔離、除外） | 設定変更の記録 |

この一式は監査と同じ期間（3 年の案）残す。L9 の結論で変える。

**端末ごとのハートビートの履歴は残さない**（2026-12-26 に決定）。5 分ごとの記録を 3 年残すと、社員がいつ端末を使っていたかが分かってしまう。そのため、更新と関係なく止まった時刻と、人の手で直した端末が戻った時刻は、証拠として出せない。出せないことを、契約前に顧客へ説明する（L9）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 一覧を読めない | 読み取りの失敗 | 「未設定の時」の値で動く | 前のバージョンの一覧に戻す |
| 値の期限が切れた | 30 日前から通知する | 「未設定の時」の値に戻る | 法務が承認し直す |
| センサーが設定を受けていない | ハートビートの設定の番号 | 記録を送らない。検知と停止は動く | 設定を再配布する |
| 範囲の行をコピーできない | 案件の処理失敗 | その範囲の消去を止め、呼び出す | 直してから消去を再開する |

## 9. 守れないこと

- 顧客の会社が規程や周知を実際に済ませたかの確認。表明を記録するだけである。
- マスクする規則で見分けられない、形の決まらないシークレット（ADR-0010）。
- テナントが書き出した後の記録の扱い。
- 端末にだけ残る情報の保全。

## 10. テスト

- DT-LEGAL-001：18 の鍵をすべて空にして読み、表と同じになる。1 つずつ値を入れた組も流す。
- DT-LEGAL-002：全行。期限の当日と、消去の処理が途中で止まった場合を含む。コピーの途中で元のファイルの期限が来ても、範囲の行が欠けない。範囲外の行は、コピーに 1 行も入らない。
- ゲート：「登」の鍵を 1 つずつ欠き、社員の端末の登録を拒否すること。R0 の端末は登録できること。
- 漏れの経路：行 1 と行 3 が未設定の端末から、記録と宛先が 1 件も出ない。
- lint：一覧にない鍵と、法令に関わる定数を落とす。

## 11. Story の候補

| Epic | Story |
| --- | --- |
| E12 | `legal-config-catalog`（既存）、`human-device-intake-gate`、`legal-config-to-sensor` |
| E12 | `legal-request-procedure`（既存。法務：L8）、`scoped-legal-hold` |
| E12 | `tenant-attestation-records`（法務：L1）、`incident-evidence-export`（法務：L9） |
| E4 | `sensor-defaults-to-no-upload`（法務：L1・L7） |

## 12. 未決の問い（intent へ）

- 決定（P40）：自社の社員のリング（R1）も、顧客の試験運用と同じゲートで止める（ADR-0063）。
- 決定（P44）：L1・L2・L7 と L4 の通知の結論の期日を、GA の 90 日以上前として法務に求める。日付は、GA の予定が決まってから置く。
- 法務（L2）：リングの健康の報告と規則の誤りの率を、テナントをまたいで数えることは、L2 の「統計」に当たるか。
- 法務（L7）：端末の中だけで通信の宛先を判定に使い、外に送らない場合も、確認の対象か。
- 法務（L8）：範囲が決まる前の、仮の保全をしてよいか。
- 法務（L1）：自社の社員の端末について、自社に必要な規程と周知。

## 13. quality.md・runbooks・data-model への項目

- **quality.md**：接頭辞 DT-LEGAL、REQ-LEGAL。5 節の E12 の合否に、ゲートの試験を追加する。
- **runbooks**：照会の手順（`legal-request.md`。L8 の後に作る）。`incident-response.md` に、証拠の一式の出し方を追加する。
- **data-model**：

| 表 | 主な列 |
| --- | --- |
| `legal_config_values` | `key`、`l_ref`、`value`、`effective_from`、`effective_to`、`approval_ref`、`catalog_version` |
| `tenant_attestations` | `tenant_id`、`kind`、`text_version`、`attested_by`、`attested_at` |
| `legal_requests` | `request_id`、`received_at`、`tenant_id`、`state`、`decision_ref`、`notice_decision` |
| `legal_holds` | `hold_id`、`request_id`、`tenant_id`、`scope`、`expires_at`、`approved_by` |
| `overseas_transfers` | `purpose`、`provider`、`country`、`fields`、`legal_key` |
