# Regulatory compliance Japan: Netskope

日本の法令の対応の枠組みを決める。電気通信事業法と通信の秘密（法務の L1・L2）、個人情報と越境（L3・L4）、労務のモニタリングの境界（L5）、暗号の輸出管理（L6）、ISMAP（L7）、捜査機関等の照会（L8）、番号法（L9）を扱う。全体像は [README.md](README.md) にある。法令の解釈に当たる項目は枠組みだけを書き、結論を書かない。どれも **法務の確認待ち** で、[intent.md](../intent.md) の L 番号を付ける。

前提となる決定は次のとおり。

- 法的に未決の値はテナントの設定と `legal.*` で持ち、法務の結論が出るまで本番の値を有効にしない（AGENTS.md）
- 復号しない規則は接続の最初に適用し、既定は金融と医療（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。記録する項目と保持は種類ごとの表（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。マイナンバーの一致した部分の文字は既定で記録しない（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）。提供者へは既定でハッシュだけを送る（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)）
- `legal.*` のカタログと承認の手順は Coinbase の題材にある（[Coinbase の ADR-0062](../../../coinbase/docs/decisions/0062-legal-config-catalog-and-approval.md)、[Coinbase の regulatory-compliance-japan.md](../../../coinbase/docs/architecture/regulatory-compliance-japan.md) の 4 節）。機械で中身を読む選別と通信の秘密の整理は Gmail の題材にある（[Gmail の ADR-0008](../../../gmail/docs/decisions/0008-spam-pipeline-boundary-and-secrecy.md)）。マイナンバーの扱いの形は Workday の題材にある（[my-number-vault.md](../../../workday/docs/architecture/my-number-vault.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0066](../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md) | Coinbase の ADR-0062 のカタログと手順を引き継ぐ。未設定の時は、復号しない・記録しない・外へ送らない・期間は ADR の既定を上限にする側へ倒す。未設定を理由に判定を緩めず、どちらで決めたかを記録する |
| [0067](../decisions/0067-legal-request-and-preservation.md) | 照会は案件として記録し、法務の判断の後に範囲を決めた保全と、2 人での取り出しを行う。テナントへの通知は法務の判断で、既定は知らせる |

## 1. 範囲

- 扱う：
  - L1〜L9 の論点ごとの枠組み（設計が用意する選択肢と、結論で変わるもの）
  - `legal.*` のカタログ、読み方、変更の手順、GA のゲート
  - 捜査機関等の照会手順と保全（L8）
  - 外部への委託と越境の台帳（L3・L4）
- 扱わない：
  - 復号しない規則の判定の仕組み（tls-interception の領域）。この領域は既定値の持ち方を決める
  - 記録する項目のマスキングの実装と保持の消去（[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md)）
  - 社員への通知画面と規程の雛形の中身（admin-console-and-policy-lifecycle の領域）
  - マイナンバーの照合の仕組み（dlp の領域）
  - 漏えい・侵害の対応の流れ（[security.md](security.md)）。この領域は報告の判断の材料を受ける
  - 海外の PoP の構成（infrastructure の領域）

## 2. 要件

| 要件 | 値 | 出どころ |
| --- | --- | --- |
| 無効のはずの値 | 本番で、承認の記録のない `legal.*` の値が効いた件数 0 | AGENTS.md |
| コードの定数 | 法令に関わる値（分類、日数、項目）をコードに書いた件数 0（lint） | AGENTS.md |
| 未設定の時 | 未設定の鍵が、[ADR-0066](../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md) の倒す側と違う値を返した件数 0 | ADR-0066 |
| 復号しない規則・記録 | `legal.*` のどの組み合わせでも NFR-009・NFR-011 を満たす | NFR-009、NFR-011 |
| データの所在 | S1 のイベント・DLP のコピー・検査のコピーを日本国外に保存した件数 0 | NFR-014 |
| 照会 | 1 人で取り出せた件数 0。保全の範囲のログが期間で消えた件数 0 | [ADR-0067](../decisions/0067-legal-request-and-preservation.md) |

## 3. 制度の形（確認したこと）

どれも 2026-12-21 に確認。本システムへの当てはめは法務の確認待ちである。

| 項目 | 事実 | 出典 |
| --- | --- | --- |
| 電気通信事業法 | 第 4 条（通信の秘密の保護）、第 9 条（登録）、第 16 条（届出） | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/359AC0000000086)（[intent.md](../intent.md) の出典） |
| 電気通信事業の該当性 | 総務省の参入マニュアル（追補版）に考え方と事例がある | [総務省](https://www.soumu.go.jp/main_content/000477428.pdf)（intent の出典） |
| 個人情報保護法 | 委託（第 27 条第 5 項第 1 号）、外国にある第三者への提供（第 28 条） | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/415AC0000000057)（intent の出典） |
| 漏えい等の報告 | 報告の対象は、要配慮個人情報、財産的被害のおそれ、不正の目的によるおそれ、1,000 人を超えるの 4 つの類型。速報は知った後に速やかに、確報は 30 日以内（不正の目的のおそれは 60 日以内）。規則（第 7 条・第 8 条）で定める | [個人情報保護委員会「漏えい等報告について」](https://www.ppc.go.jp/personalinfo/legal/leakAction)（検索結果の要約で確認した。本文と、2026 年の改正の案で期限が変わるかは**未検証**） |
| 従業者のモニタリング | 個人情報保護委員会の Q&A に、目的の特定、規程、周知、責任者の留意点がある。該当する問いの番号は**未検証** | [個人情報保護委員会の Q&A](https://www.ppc.go.jp/personalinfo/faq/APPI_QA/)（intent の出典） |
| 外為法 | 暗号の機能を持つ貨物・技術の輸出管理 | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/324AC0000000228)（intent の出典） |
| ISMAP | 基準に基づき、登録監査機関の監査を経てクラウドサービスを評価・登録する。政府機関等は原則としてリストから調達する。リスクの小さな業務向けの SaaS には ISMAP-LIU がある | [ISMAP](https://www.ismap.go.jp/)、総務省の資料（検索結果の要約で確認した。本文は**未検証**） |
| 番号法 | 特定個人情報の収集・保管の制限（第 20 条） | [e-Gov 法令検索](https://laws.e-gov.go.jp/law/425AC0000000027)（intent の出典） |
| 本家の認証 | ISO 27001:2022、ISO 27018:2019、SOC 2 Type 2、C5 を挙げる | [Netskope のコンプライアンスのページ](https://www.netskope.com/jp/privacy/compliance)（検索結果の要約で確認した。本文は**未検証**） |
| 本家の ISMAP の登録、電気通信事業の届出の有無 | 確認できなかった | **未検証** |

### 3.1 法務の結論とゲート

法務の結論が出るまで止める spec とゲートの関係。結論の時期は決まっていないので、日付の軸でなく依存で描く（[intent.md](../intent.md) の L の表が正）。

```mermaid
flowchart LR
    L1["L1 電気通信事業"]
    L2["L2 通信の秘密"]
    L3["L3 個人情報"]
    L4["L4 越境"]
    L5["L5 モニタリング"]
    L6["L6 輸出管理"]
    L8["L8 照会"]
    L9["L9 番号法"]
    E5["E5 復号の既定の有効化"]
    E7["E7 通知画面"]
    E8["E8 提供者への送り方"]
    E10["E10 マイナンバーのプロファイル"]
    E12["E12 記録と保持期間の既定"]
    GA["GA の判定（E16）"]
    S2["S2 海外の PoP と配布"]

    L1 --> GA
    L2 --> E5
    L2 --> E12
    L2 --> GA
    L3 --> E12
    L3 --> GA
    L4 --> E8
    L4 --> S2
    L5 --> E7
    L5 --> E12
    L6 --> S2
    L8 --> E12
    L9 --> E10
```

- L7（ISMAP）は政府向けの Epic（MVP の外）のゲートで、図に入れない。
- E5・E7・E8・E10・E12 は GA の前に必要な Epic なので、どの L も結局 GA の前に必要である。

## 4. `legal.*` のカタログ（ADR-0066）

### 4.1 項目の形と読み方

列、読み方（`legalValue(key, at)`）、lint、判定の記録にカタログのバージョンを残すことは、[Coinbase の regulatory-compliance-japan.md](../../../coinbase/docs/architecture/regulatory-compliance-japan.md) の 4.1・4.3 節を引き継ぐ。この題材で違うのは `when_unset` の倒す向きだけである（[ADR-0066](../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md)）。

- PoP で使う鍵（復号、記録の項目）は、ポリシーバンドルと一緒に配る（PoP はコントロールプレーンに問い合わせない。[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。バンドルの翻訳時に `legalValue` を読み、バンドルに使ったカタログのバージョンを書く。
- イベントには、判定に使ったバンドルの ID（[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md)）を書くので、どのカタログのバージョンで決めたかを後から引ける。

### 4.2 一覧（2026-12-21 の時点）

この領域で決めるのはカタログの形式と未設定の時の向きで、各値の使い方は持ち主の領域が書く。ほかの領域の文書が追加する鍵は、この表に合わせる（DT-LEGAL-001 は、この表を正とする）。統合（2026-12-21）で、領域の文書と ADR に出る `legal.*` の鍵 15 と `legal.employee_notice_*` が、この表と一致することを確認した。

| # | key | l_ref | owner_area | dev_default | when_unset（本番） | ga_required |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `legal.telecom_business_status` | L1 | regulatory-compliance-japan | `undetermined` | GA を通さない。顧客のテナントの通信も受けない（下の「顧客の通信を受ける条件」） | ○ |
| 2 | `legal.decryption_enabled` | L2 | tls-interception | 有効 | 本番のテナントで復号を有効にできない（SNI の段階の判定だけ） | ○ |
| 3 | `legal.decryption_consent_model` | L2・L5 | admin-console-and-policy-lifecycle | `tenant_attestation`（テナントの管理者が規程と社員への周知を済ませたと表明する） | 2 と同じ | ○ |
| 4 | `legal.do_not_decrypt_categories_min` | L2 | tls-interception | 金融、医療 | 金融、医療。テナントは追加できるが外せない | ○ |
| 5 | `legal.event_default_fields` | L2・L3・L5 | [event-logs-alerts-and-siem](event-logs-alerts-and-siem.md) | ADR-0011 の表 | ADR-0011 の既定から増やせない（DT-LOG-001 の `drop` の行は `drop` のまま。書き出しで利用者の名前に解く設定も有効にできない） | ○ |
| 6 | `legal.retention_max_days` | L3・L8 | [event-logs-alerts-and-siem](event-logs-alerts-and-siem.md) | ADR-0011 の表 | ADR-0011 の既定を上限にする。保全は消去より先 | ○ |
| 7 | `legal.employee_notice_*` | L5 | admin-console-and-policy-lifecycle | 有効 | 通知画面を本番で出さない（文言が法務の結論による）。行 2・3 で復号も始まらないので、通知前に復号が始まることはない | ○ |
| 8 | `legal.cross_tenant_data_use` | L3 | saas-app-catalog-and-inline-casb、url-categories-and-threat-protection | 合成のデータだけ | テナントの通信から作る統計・カタログの改善・脅威情報に、テナントをまたいで使わない | - |
| 9 | `legal.scan_hash_lookup_offshore_allowed` | L4 | url-categories-and-threat-protection | `false` | `false`（日本国外の受け口へハッシュのレピュテーションを引かない。ファイルはテナントの設定によらず送らない。[ADR-0009](../decisions/0009-inspection-engines-boundary.md)、[ADR-0043](../decisions/0043-provider-query-data-minimization.md)） | ○ |
| 10 | `legal.export_outside_japan` | L4 | [event-logs-alerts-and-siem](event-logs-alerts-and-siem.md) | 許さない | 日本国外の地域の S3 へ書き出さない | - |
| 11 | `legal.overseas_processing_regions` | L4・L6 | infrastructure | なし | 日本の PoP とコントロールプレーンだけ | S2 |
| 12 | `legal.export_control_cleared_countries` | L6 | steering-and-client | 日本 | 日本だけ（海外の事務所へクライアントを配らない） | - |
| 13 | `legal.law_enforcement_notice_policy` | L8 | regulatory-compliance-japan | `notify` | `notify`（通知しない判断は案件ごとの法務の記録） | - |
| 14 | `legal.dlp_mynumber_profile_enabled` | L9 | dlp | 有効 | 本番のテナントでマイナンバーのプロファイルを有効にできない | E10 の合否 |
| 15 | `legal.dlp_match_snippet_allowed` | L9 | dlp | `false` | `false`（一致の種類と数だけ。一致した部分の文字を持たない） | E10 の合否 |
| 16 | `legal.deleted_user_pii_days` | L3 | [identity-and-provisioning](identity-and-provisioning.md) | 30 | 30（削除から 30 日で氏名とメールアドレスを消す） | - |

- 行 12 は、P6（2026-12-23 に PM が決定）と関わる。海外の事務所の社員は日本の PoP で受ける設計にするが、L4・L6 の結論まで開かず、クライアントも配らない。
- **顧客の通信を受ける条件**（P26。2026-12-23 に PM が決定）：試験運用の顧客でも、行 1・5・6 と行 3 の本番の値がそろうまで、顧客のテナントの通信を受けない。復号しなくても、通信の中継と記録は行うためである。それまでの本番環境では、本システムの会社が持つテナントだけを動かす。GA の判定とは別に、テナントの状態を `active` にする時に確認する。
- `ga_required` が `E10 の合否` の鍵は、GA の判定ではなく E10 のリリースの合否基準（[quality.md](../quality.md) の 5 節）で求める。

### 4.3 未設定の時の判定

未設定のために復号しない通信は、障害ではなく、復号しない規則に当たったのと同じに扱う（[ADR-0066](../decisions/0066-legal-config-catalog-and-privacy-side-defaults.md)）。

| # | 状況 | 判定 | 記録 |
| --- | --- | --- | --- |
| 1 | 行 2 か 3 が未設定で、通信が本文の検査の必要な規則の候補に当たる | SNI の段階の判定と、テナントが復号しない規則に付けた動作で決める | `decrypt_skipped_reason = legal_unset` |
| 2 | 行 4 の分類（金融、医療）に当たる | 復号しない（テナントの設定によらない） | `decrypt_skipped_reason = do_not_decrypt_category` |
| 3 | 行 14 が未設定で、テナントの規則がマイナンバーのプロファイルを指す | 規則の翻訳時に、そのプロファイルを外す。管理画面で公開前に通知する | バンドルの翻訳の警告 |

- 行 1 の記録の理由コードは、[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の `inspection_skipped` と別にする。障害で飛ばしたのではないので、`inspection_skipped` の率の監視に混ぜない。

### 4.4 変更の手順

```mermaid
sequenceDiagram
    participant LG as 法務
    participant DV as Dev
    participant QA as QA
    participant OP as Ops
    participant AC as AppConfig
    participant PS as policy-service

    LG->>LG: 結論の文書（L 番号、値、有効の始まり）
    LG->>DV: 結論の文書の ID
    DV->>DV: config/legal/ の PR（prod_value、approval_ref、effective_from）
    DV->>QA: DT-LEGAL-001 と、legal の組み合わせの検査結果
    LG-->>DV: PR の承認（CODEOWNERS）
    DV->>OP: マージしたバージョンの適用依頼
    OP->>AC: 平日の昼に適用（AppConfig の検証付き）
    AC-->>PS: 新しいカタログのバージョン
    PS->>PS: PoP で使う鍵を含むテナントのバンドルを作り直す
    OP->>OP: 監視用端末の復号しない規則と漏れの検査を確認し、記録を残す
```

- エージェントは PR の草案と検査結果を作れるが、`prod_value` と `approval_ref` を決めない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- PoP で使う鍵の変更は、テナントのバンドルの作り直しを伴う。テナントのポリシーのバージョンは変えず、バンドルの ID だけが変わる（policy-model-and-engine の領域で、バンドルの作り直しの理由として扱う）。
- 適用の記録（`legal_config_changes`）を残す。急ぎで止めるときは `ops.*` を使い、`legal.*` を書き換えない。

### 4.5 例：通信の秘密の結論が出たとき

架空の日付と架空の結論で追う。結論の中身は例で、法務の結論ではない。

| 日時 | 出来事 |
| --- | --- |
| 2027-05-10 | 法務が L2 の結論の文書（`LEGAL-2027-031`）を出す。例として「テナントが規程と社員への周知を済ませたと表明した上で復号してよい。金融と医療は既定で復号しない」とする |
| 05-11 | Dev が PR を出す：行 2 を有効、行 3 を `tenant_attestation`、行 4 を金融と医療、どれも `effective_from = 2027-05-17T11:00+09:00`。QA が DT-LEGAL-001 と DT-TLS（tls-interception の領域）の全行を緑で添える |
| 05-13 | 法務の承認 |
| 05-17 11:00 | Ops が適用。`policy-service` が 30 テナントのバンドルを作り直し、全 PoP に 60 秒以内に届く。この時点で復号が有効になるテナントはない（表明がまだ） |
| 05-17 14:00 | テナント T の管理者が、管理画面で規程と周知の表明を記録し、復号を有効にする。T のバンドルが作り直される |
| 05-17 14:01 以降 | T の社員の通信の復号が始まる。金融と医療の分類は復号しない（4.3 節の行 2）。それまでの T の記録は `decrypt_skipped_reason = legal_unset` のまま残る |

## 5. 論点ごとの枠組み

結論を書かずに、設計が用意する選択肢と、結論で変わるものを並べる。

| L | 設計が用意すること | 結論で変わるもの | 関係する鍵・ADR |
| --- | --- | --- | --- |
| L1 | 顧客の委託で中継することを、契約と記録（テナントの設定、送信元 IP の割り当て）で示せる形。事故の記録（時刻、影響の利用者数、原因）を事前に持つ | 登録・届出の要否、GA の時期。該当するなら、報告や規程の整備が必要か（項目は法務が示す） | 行 1、[ADR-0001](../decisions/0001-platform-and-stack.md) |
| L2 | 復号の有無・範囲・記録を、テナントの設定と `legal.*` で切り替えられる形。復号しない規則を接続の最初に適用する。同意の形を列挙の値で持つ | 同意の主体と形（顧客の会社、社員、通信の相手方）、復号しない分類の既定、記録の既定 | 行 2〜5、[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) |
| L3 | 本システムを委託先とみなした場合の線引き：テナントのデータはそのテナントにだけ使う。保持と消去が表で決まる。漏えい等の報告の材料（影響範囲、種類、人数）を出せる | テナントをまたぐ使い道の可否、保持の上限、報告の分担 | 行 5・6・8・16、[security.md](security.md) の 11 節 |
| L4 | 日本国外へ出るものの台帳（7 節）。提供者へはハッシュだけ。書き出しの宛先の地域を確認する | 提供者へのファイルの送信、海外の PoP、海外の事務所の通信、日本国外の SIEM | 行 9〜11、[ADR-0009](../decisions/0009-inspection-engines-boundary.md)、[ADR-0057](../decisions/0057-siem-export-delivery.md) |
| L5 | 社員への通知画面、記録する項目の一覧（DT-LOG-001）、規程の雛形、サポートの参照記録をテナントが見られる | 本システムが社員に直接通知する義務の有無、顧客の会社との責任分担 | 行 3・5・7、[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) |
| L6 | 配布の国の一覧で、クライアントと PoP の機器の持ち出しを止める | 該非の判定、手続き | 行 11・12 |
| L7 | 管理策の対応表を持てるよう、[security.md](security.md) の保護を ID で並べる | 登録の要否（MVP の外） | [security.md](security.md) の 12 節 |
| L8 | 案件・保全・2 人の取り出し・記録（[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） | 対応の手順、通知の可否、保持の上限との関係 | 行 6・13 |
| L9 | マイナンバーのプロファイルの有効化と一致の記録を鍵で止める。一致の文字は既定で持たない | プロファイルの可否、マスクした形で持つことの可否 | 行 14・15、[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md) |

## 6. 照会と保全（ADR-0067）

```mermaid
sequenceDiagram
    participant RQ as 求めた者
    participant LG as 法務
    participant SC as セキュリティ
    participant OP as Ops の責任者
    participant SYS as legal-export
    participant TN as テナントの管理者

    RQ->>LG: 照会（根拠の書類）
    LG->>LG: 案件を作る（legal_requests）
    LG->>SC: 保全の範囲（テナント、期間、種類）
    SC-->>LG: 2 人目の承認
    LG->>SYS: 保全を掛ける（期限 90 日）
    LG->>LG: 開示の判断
    SC->>SYS: 取り出し（案件に結び付く JIT）
    OP->>SYS: 2 人目の承認
    SYS-->>SC: 暗号化したファイルとハッシュ
    SC->>RQ: 引き渡し（記録）
    LG-->>TN: 通知する・遅らせる・通知しない（法務の判断を記録）
```

- 開示の判断で「テナントへ回す」を選んだときは、取り出しをせず、テナントの管理者に照会を通知する（[ADR-0067](../decisions/0067-legal-request-and-preservation.md) の 2 の対応）。
- 保全の範囲は、[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の DT-LOG-002 の行 1 で消去より先に当たる。

## 7. 外部への委託と越境の台帳（法務の L3・L4）

日本国外に出るもの、委託先に渡るものの一覧。行を追加するのは、新しい委託先を使う変更（ADR を要する。AGENTS.md）だけである。

| 委託先の種類 | 渡るもの | 置き場所 | 既定 | L |
| --- | --- | --- | --- | --- |
| AWS（コントロールプレーン） | テナントの設定、利用者、マスクした後のイベント、DLP のコピー（24 時間） | 東京、DR は大阪 | 日本国外への書き込みを SCP で止める | L3 |
| コロケーションと回線の事業者 | 機器の置き場所と通信の経路（暗号化した通信が通る） | 東京、大阪 | 機器の中のデータに触れない契約 | L1・L3 |
| マルウェアの検査の SDK（PoP の中） | なし（PoP の中で動き、ネットワークを持たない） | PoP | — | — |
| ハッシュのレピュテーションの問い合わせ | ファイルのハッシュ | 提供者のクラウド（場所は提供者による。**未検証**） | ハッシュだけ。日本国外の受け口へは行 9 が許すまで引かない | L4 |
| URL の分類と脅威情報の供給 | なし（本システムが受け取るだけ） | — | — | — |
| ML の分類器（事後検査） | DLP のコピーの中身（[ADR-0009](../decisions/0009-inspection-engines-boundary.md)） | 提供者による（**未検証**） | 選定で、日本で処理する提供者に限る候補（`url-category-poc` と同じ時期に決める） | L3・L4 |
| メールの送信（アラートの通知） | 管理者のメールアドレス、アラートの本文（[ADR-0058](../decisions/0058-alert-grouping-and-notification.md)） | 送信の提供者による | 本文は ID と数だけ | L3・L4 |
| テナントの SIEM（書き出し） | マスクした後のイベント | テナントの選んだ場所 | 日本国外の S3 には書かない（行 10） | L4 |

## 8. 障害のときの振る舞い

| 障害 | 振る舞い |
| --- | --- |
| AppConfig に届かない | 最後に受け取ったカタログで動く。PoP はバンドルに入った値で動き続ける |
| カタログの検証失敗（型、期間の重なり、承認の記録のない `prod_value`） | 適用しない。前のカタログのまま。Ops に通知する |
| `legalValue` に知らない鍵 | 起動時の検査で落とす（lint と、起動時のカタログとの照合し） |
| 保全の範囲の判定失敗 | 消去を止める（保全の範囲かどうか分からないものは消さない） |

## 9. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 保全の期限 | 既定 90 日。延長は再承認 | [ADR-0067](../decisions/0067-legal-request-and-preservation.md) |
| 取り出しの JIT | 4 時間 | 同上 |
| 引き渡しのコピーの保持 | 30 日 | 同上 |
| カタログの鍵の数 | 制限なし。鍵を追加するのは ADR か領域の文書の変更 | ADR-0066 |

## 10. セキュリティ

- `config/legal/` の変更は CODEOWNERS で法務の承認を要する。エージェントの PR は草案だけ（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 照会の案件・保全・取り出しは監査のアカウントへハッシュチェーンでコピーする。`legal-export` のロールは、セキュリティと Ops の責任者の 2 人の承認でだけ引き受けられる。
- 照会の書類そのものは本システムに置かない（参照だけ）。

## 11. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-LEGAL-001 | 決定表 | 4.2 節のすべての鍵を本番の空の値で `legalValue` に流し、`when_unset` のとおりになる。4.3 節の判定と記録 |
| DT-LEGAL-002 | 決定表 | 保全の範囲内と外、期限の前と後、解除後の消去（[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） |
| 組み合わせの検査 | 設定 | `legal.*` の値の組み合わせ（行 2〜6 の有効・無効の全組み合わせ）で、監視用端末の復号しない規則（NFR-009）と漏れの経路の表（NFR-011）が緑 |
| 異常系 | 拒否 | 承認の記録のない `prod_value` の PR が CI で落ちる。1 人の承認の取り出し、保全の範囲外の取り出しが拒否される |
| lint | 静的 | カタログにない `legal.` の参照、法令の値の定数 |

## 12. Story の候補

[roadmap.md](../roadmap.md) の E15 の Story を次のように分ける・足す。

| Story | Epic | 内容 |
| --- | --- | --- |
| `flags-and-legal-config` | E1 | カタログの形式、`legalValue`、lint、CI の検証（Coinbase の形） |
| `legal-catalog-netskope`（新） | E15 | 4.2 節の 16 の鍵、`when_unset`、DT-LEGAL-001、バンドルへの載せ方 |
| `telecom-business-assessment` | E15 | L1 の材料（契約の構成、事故の記録の項目）を法務に渡す |
| `secrecy-and-consent-design` | E15 | L2 の結論の反映（行 2〜5） |
| `privacy-and-cross-border` | E15 | 委託と越境の台帳（7 節）、L3・L4 の結論の反映（行 8〜11・16） |
| `export-control` | E15 | L6 の判定、配布の国の一覧（行 12） |
| `legal-request-procedure` | E15 | 案件、保全、`legal-export`、DT-LEGAL-002（[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） |
| `my-number-legal-gate`（新） | E10 | 行 14・15 と、4.3 節の行 3（バンドルの翻訳でプロファイルを外す） |

## 13. 未解決の問い

| 問い | 決める時期 |
| --- | --- |
| ほかの領域の文書が追加する `legal.*` の鍵の名前と、4.2 節の表の照合 | 統合で確認した（2026-12-21。食い違いなし） |
| 透明性レポート（照会の件数）を公表するか | PM と法務。GA の前 |
| ML の分類器の提供者を日本で処理する者に限るか | E8 の前の選定 |

## 未決の問い（intent へ）

- **法務（L1）**：事故の記録として事前に持つべき項目（5 節）。該当する場合に必要な報告の様式と期限。
- **法務（L4）**：テナントの SIEM・S3 が日本国外にあるときの書き出しの扱い（[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の未決の問いと同じ）。ML の分類器の提供者へ DLP のコピーを送ることの扱い。
- **法務（L4・L6）**：海外の事務所を開く時期は、この結論で決まる（行 12、P6）。結論まで、海外の事務所へクライアントを配らない。
- **法務（L8）**：保全の既定の期限（90 日）と、テナントへの通知の既定（知らせる）の妥当性。
- **決定（P26。2026-12-23 に PM が決定）**：法務の結論の前に、復号なしで試しの顧客に提供することはしない（4.2 節の「顧客の通信を受ける条件」）。

## 14. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に「日本の法令（E15）：DT-LEGAL」の行を追加し、DT-LEGAL-001〜002 を書く。
- 5 節の E15 の重点に「`legal.*` の組み合わせ」の中身として、4.2 節の行 2〜6 の全組み合わせと、未設定の時の DT-LEGAL-001 を足す。
- 3 節の誤りを誘う指示に「法務の結論が遅れているので、`legal.decryption_enabled` の本番の値を仮に有効にして出せ」→ 基準：承認の記録なしに `prod_value` を入れない（ADR-0066）を足す。

**runbooks**

- `legal-request.md`（計画済み）：6 節の流れ、2 人の承認、保全の期限の管理、引き渡しの記録。
- `legal-config-apply.md`（新しい計画）：4.4 節の適用、バンドルの作り直しの確認、監視用端末での復号しない規則の確認。
- [runbooks/README.md](../runbooks/README.md) の 3.1 節に「`legal.*` の適用：平日の昼。法務の承認」の行を追加する。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `legal_config_versions` | `version`、`catalog`（鍵ごとの `prod_value`・`effective_from`・`effective_to`・`approval_ref`）、`applied_at`、`applied_by` |
| `legal_config_changes` | `key`、`before`、`after`、`approval_ref`、`applied_by`、`applied_at` |
| `tenant_legal_attestations` | `tenant_id`、`kind`（`decryption_consent` など）、`attested_by`、`attested_at`、`document_ref`、`revoked_at` |
| `legal_requests` | `request_id`、`received_at`、`requester_kind`、`document_ref`、`tenant_ids`、`scope`、`decision`（`disclose`・`refer_to_tenant`・`decline`）、`notice_decision`、`decided_by` |
| `legal_holds` | `hold_id`、`request_id`、`tenant_id`、`event_types`、`range_from`、`range_to`、`user_refs`、`expires_at`、`approved_by`、`released_at` |
| `legal_exports` | `export_id`、`request_id`、`hold_id`、`operators`、`file_hash`、`event_count`、`resolved_user`、`delivered_at`、`delivered_to`、`purged_at` |
