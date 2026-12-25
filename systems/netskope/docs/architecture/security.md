# Security: Netskope

安全の設計。全体像は [README.md](README.md) にある。目標と信頼境界、脅威モデル（CA の鍵、PoP の機器、運用者、テナントの取り違え、クライアントの改ざん、プロキシの悪用）、アカウントとネットワークの分け方の要件、運用者の期限付きの権限と監査、鍵の台帳、データの区分、漏えい・侵害の対応、ISMAP（法務の L7）を扱う。

前提となる決定は次のとおり。

- テナントごとの発行 CA の鍵を PoP の HSM に閉じる（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。テナントを接続の最初に決めて型で運ぶ（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）
- 署名のないバンドルを PoP が読み込まない（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。マスクする前の値を PoP の外に出さない（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）
- AI エージェントを本番のポリシー・鍵・ログ・PoP の経路から外す（[ADR-0013](../decisions/0013-agent-boundaries.md)）
- 運用者の期限付きの権限は Auth0 の題材の形（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。KMS の鍵の階層も Auth0 の形（[Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)）。監査記録のハッシュチェーンは Workday の形（[Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md)）。鍵を別のアカウントの境界に閉じる形は Coinbase の形（[Coinbase の ADR-0007](../../../coinbase/docs/decisions/0007-signing-service-and-key-custody.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0068](../decisions/0068-pop-hardware-protection-and-operator-access.md) | PoP の管理ネットワークを通信用ネットワークと分け、入口を `pop-mgmt` の踏み台だけにする。運用者は案件に結び付く JIT と 1 時間の SSH の証明書で入り、プロキシ・鍵のサーバーのシェルは 2 人の承認。サーバーは起動の検証と、TPM とネットワークの両方がそろわないと開かないディスクの暗号化 |
| [0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md) | 送信先は PoP が解決した IP で確認し、禁止の範囲（プライベート、リンクローカル、本システムのネットワーク）を例外なしに止める。ポートは 80・443 だけ。送信元 IP の悪用を監視する |
| [0070](../decisions/0070-key-inventory-and-rotation.md) | 鍵とシークレットを 1 つの台帳（8 節）で持ち、使える者を 1 つに決め、新旧を重ねて交換する。周期は鍵の性質で決める |

## 1. 範囲

| 持つもの | 持たないもの（担当する領域） |
| --- | --- |
| 脅威モデルと、脅威ごとの保護の割り当て | HSM の構成、CA の作り方と交換手順の中身（tls-interception の領域） |
| アカウントとネットワークの分け方の要件 | アカウントとネットワークの構成そのもの（infrastructure の領域） |
| 運用者の権限と監査（PoP の機器、HSM、break-glass） | テナントのログのサポートの参照（[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md) の [ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)） |
| 鍵の台帳と交換の周期 | 端末証明書の発行と失効（[identity-and-provisioning.md](identity-and-provisioning.md)） |
| プロキシの悪用の防止（送信先の禁止） | HTTP のリクエストスマグリングなどの解析の保護（inline-proxy の領域） |
| データの区分とログに出してよいか | マスキングの規則の実装（[event-logs-alerts-and-siem.md](event-logs-alerts-and-siem.md)）、計測の属性の許可リスト（observability の領域） |
| 漏えい・侵害の対応の流れ | 漏えい等の報告の判断（法務の L3。[regulatory-compliance-japan.md](regulatory-compliance-japan.md)） |
| ISMAP の管理策の対応表の枠（L7） | テナントの管理者の役割と権限（admin-console-and-policy-lifecycle の領域） |

## 2. 目標と前提

| 目標 | 値 | 出どころ |
| --- | --- | --- |
| CA の鍵 | HSM の外の平文 0、取り出しの操作 0 | NFR-008 |
| テナントの取り違え | 別のテナントの鍵・バンドル・索引・イベントが使われた件数 0 | NFR-007、K5 |
| 運用者 | 1 人で PoP のプロキシ・鍵のサーバーのシェル、HSM の操作、テナントのログの取り出しができる経路 0 | [ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)、[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)、[ADR-0067](../decisions/0067-legal-request-and-preservation.md) |
| プロキシの悪用 | プロキシから禁止の範囲へ届いた件数 0。テナントを決めずに送信た件数 0 | [ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)、[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md) |
| エージェントと Dev | 本番のコントロールプレーン、テナントのログ、HSM、バンドルの署名、PoP の管理ネットワークへの経路 0 | [ADR-0013](../decisions/0013-agent-boundaries.md) |
| 脆弱性 | E16 の外部のペンテストで High 以上 0 | [quality.md](../quality.md) の 5 節 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 認証・監査 | ISO 27001:2022、ISO 27018:2019、SOC 2 Type 2（年 1 回の監査。Security、Confidentiality、Processing Integrity、Availability）、C5 を挙げる。SOC 2 の報告書は営業の担当に求める | [Netskope のコンプライアンスのページ](https://www.netskope.com/jp/privacy/compliance)（2026-12-21。検索結果の要約で確認した。本文は**未検証**） |
| 処理の形 | bare metal の上の single-pass。日本に現地の法人を持ち、機器とデータセンターの契約を持つ | [NewEdge のデータシート（2026-03）](https://www.netskope.com/jp/wp-content/uploads/2026/03/2026-03-NewEdge-DS-333-12.pdf)（[README.md](README.md) の 1.4 節） |
| ISMAP の登録 | 確認できなかった | **未検証** |
| CA の鍵の保管、PoP の機器の保護、運用者の入り方、送信先の禁止 | 公式資料で確認できなかった | **未検証** |

## 4. 信頼境界

次の図は、信用の度合いの違う区画と、その間を越えるものを示す。破られた区画から、隣の区画の確認を飛ばせないことを防御の中心にする。

```mermaid
flowchart LR
    dev["端末とクライアント<br/>信用しない入力"]
    pop["PoP の通信用ネットワーク<br/>tunnel-gw、inline-proxy"]
    hsm["PoP の HSM<br/>テナントの CA"]
    mgmt["PoP の管理ネットワーク<br/>BMC、サーバーのシェル"]
    pm["pop-mgmt のアカウント<br/>踏み台、SSH の CA、解錠"]
    prod["prod のアカウント<br/>コントロールプレーン、Aurora、MSK"]
    sign["signing-prod のアカウント<br/>バンドルと ID の差分の署名"]
    idn["identity のアカウント<br/>端末の発行 CA"]
    aud["log-archive のアカウント<br/>記録の複製、Object Lock"]
    net["インターネットと SaaS"]

    dev -->|"相互 TLS、端末証明書"| pop
    pop -->|"リーフ証明書の作成の依頼だけ"| hsm
    pop -->|"禁止の範囲を除く 80・443"| net
    pm -->|"JIT と SSH の証明書"| mgmt
    mgmt --> pop
    prod -->|"署名の依頼だけ"| sign
    prod -->|"発行の依頼だけ"| idn
    sign -->|"署名したバンドル"| pop
    prod -->|"記録"| aud
    pm -->|"操作の記録"| aud
```

- 通信用ネットワークから管理ネットワーク・`pop-mgmt`・HSM の管理のインターフェースへは届かない（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)、[ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)）。
- `prod` が破られても、バンドルを署名できるのは `signing-prod` の確認（outbox の行、テナント、連番、2 人の承認記録）を通ったものだけである（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)、[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)）。

### 4.1 アカウントとネットワークの分け方の要件

infrastructure の領域が構成を決めるときに満たす要件。

| 区画 | 置くもの | 越え方 |
| --- | --- | --- |
| `prod` | コントロールプレーン（`admin-api`、`policy-service`、`identity-sync`、`catalog-service`、ログのフロー）、Aurora、MSK | 人の普段の経路なし。期限付きの権限（7 節） |
| `signing-prod` | バンドルの署名鍵、ID の差分の署名鍵（別の鍵）、境界の確認サービス | `prod` からは署名の依頼の 1 つの API だけ。カタログ・分類のバンドルは 2 人の承認（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| `identity` | 端末の発行の中間 CA の KMS の鍵 | `identity-sync` のタスクロールの `Sign` だけ（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)） |
| `pop-mgmt` | 踏み台、SSH の CA、ディスクの解錠の配り手、BMC への経路 | IAM Identity Center と FIDO2、JIT（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| `log-archive` | 運用者の操作記録、署名と HSM の記録、サポートの参照記録、照会の記録、CloudTrail | 書くだけ。消せない（Object Lock） |
| `watch` | 監視用端末と監視用テナントの制御 | 本番のテナントのデータに触れない |
| 検証・開発 | ローカルの PoP、ソフトウェアの HSM のモデル、合成の SaaS | 本番の鍵・テナントのデータを持たない。エージェントが使える |
| PoP の通信用ネットワーク | `tunnel-gw`、`inline-proxy`、`scan-broker`、`log-spool` | 端末と送信先との通信だけ |
| PoP の管理ネットワーク | BMC、サーバーの管理のインターフェース、`pop-agent` のコントロールプレーンへの経路 | `pop-mgmt` からだけ。ほかに、`pop-agent` どうしがバンドルと ID の差分を渡し合う（サーバー証明書の相互 TLS。[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)） |

## 5. 脅威モデル

| # | 脅威 | 入口 | 影響 | 主な対策 |
| --- | --- | --- | --- | --- |
| T1 | テナントの CA の鍵の漏れ・誤用 | HSM の設定の誤り、HSM の役割の持ち主の悪用 | そのテナントの全端末へのなりすまし | 取り出せない鍵、テナントごとの鍵、HSM の操作の 2 人、記録の毎日の照合（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）、[runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md) |
| T2 | PoP の機器の盗難・部品の持ち出し | コロケーション、保守の業者 | ディスクのイベント（24 時間分）、DLP の索引、メモリのシークレット | 起動の検証、TPM とネットワーク越しの解錠、隔離の手順、ディスクを壊してから持ち出す（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)。6 節の例） |
| T3 | 運用者の悪用・資格情報の乗っ取り | 運用者の端末、踏み台 | プロキシの書き換え、メモリの読み出し、テナントのログ | JIT と 2 人の承認、1 時間の SSH の証明書、操作の記録、メモリの読み出しのツールを入れない（ADR-0068）。ログはテナントの許可（[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)） |
| T4 | テナントの取り違え | プロキシ・キャッシュ・索引・検索の論理の誤り | 別のテナントの規則・リーフ証明書・ログ | `TenantContext` の型、テナントの決定の 1 か所、プロパティベーステスト、監視用テナント（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。端末のテナントは中間 CA で決める（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)） |
| T5 | クライアントの改ざん・端末証明書の持ち出し | 社員による改ざん、端末のマルウェア | 検査の迂回、別の端末としての接続 | 端末の鍵は TPM・Secure Enclave（取り出せない）、7 日の証明書、失効、更新の鍵の照合し（DT-ID-002 の `key_mismatch`）、`revoked` の時の停止（[identity-and-provisioning.md](identity-and-provisioning.md)）。クライアントの迂回の検知は steering-and-client の領域 |
| T6 | プロキシの悪用 | 社員、端末のマルウェア | 開いたプロキシ、内側への到達、送信元 IP のレピュテーションの悪化 | テナントを決めない接続を止める、送信先の禁止、80・443 だけ、送信の監視（[ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)） |
| T7 | 偽のバンドル・古いバンドルの読み込み | `prod` の侵害、配布の経路の改ざん | テナントの規則の書き換え、検査の無効 | `signing-prod` での署名、バンドルの種類ごとの鍵、テナントと ID の巻き戻しの検査（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)、[ADR-0070](../decisions/0070-key-inventory-and-rotation.md)） |
| T8 | テナントの管理者の乗っ取り | 管理者のフィッシング、IdP の侵害 | 復号を外す、障害時プロファイルを緩める、書き出しの宛先を差し替える | テナントの IdP の多要素の認証、敏感な操作の再認証と全管理者への通知（[ADR-0057](../decisions/0057-siem-export-delivery.md)。役割と承認は admin-console-and-policy-lifecycle の領域） |
| T9 | ログの持ち出し | 検索の API、書き出し、運用者 | 社員の利用の記録の漏れ | マスクしてから送る、FORCE RLS とテナントの条件、サポートの許可、照会の 2 人の取り出し（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)、ADR-0059、[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） |
| T10 | 開発者・CI・サプライチェーンを狙う攻撃 | 依存の crate・パッケージ、CI の権限、検査の提供者の SDK | プロキシ・鍵の部品の書き換え | 依存の許可リスト、署名付きのビルド、SDK の別のプロセス（ネットワークなし。[ADR-0009](../decisions/0009-inspection-engines-boundary.md)）、本家のコードの禁止（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| T11 | AI エージェントの誤り・乗っ取り | 指示の注入、検査を弱める変更 | 例外の追加、決定表の緩め、正解の緩め | 本番に経路なし、CODEOWNERS、`failure-mode` の外の分岐の lint（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| T12 | PoP への DDoS | インターネット | PoP の停止 | pop-and-network の領域（DDoS の保護）。PoP の切り替え（[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)） |

## 6. 例：東京の PoP のサーバーの盗難

東京の PoP のプロキシのサーバー 1 台（`tyo-px-07`）が、保守の作業の後にラックから消えていた、と分かった場合を追う。時刻は架空の値。

| 時刻 | 出来事 |
| --- | --- |
| 02:10 | `tyo-px-07` の計測が途絶える。負荷の分散が外す（フローは同じ PoP の他のサーバーへ移る） |
| 09:30 | 保守の業者の作業の記録とラックの確認で、サーバーの不在が分かる。Ops が SEV1 の候補として IC を立て、セキュリティを呼ぶ |
| 09:35 | セキュリティと Ops の責任者の 2 人で、`tyo-px-07` を隔離する：`pop-mgmt` のサーバーの登録を消す（ディスクの解錠を渡さない）、コントロールプレーンへのサーバー証明書を失効、PoP の HSM の利用者の一覧からそのサーバーを外す（テナントのデータキーを HSM で開けなくする。[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)、[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| 09:50 | 範囲の評価：ディスクにはマスクした後のイベント（`log-spool`、最大 24 時間分）と、テナントのデータキーで暗号化した DLP の索引（データキーは PoP の HSM の包みでだけ開く）がある。どちらも暗号化したディスクの中で、ディスクの鍵は TPM と `pop-mgmt` の半分の両方が必要である。CA の鍵は HSM の中で、サーバーにはない。リーフ証明書の鍵とプロキシのシークレットはメモリだけで、電源が切れて消えている |
| 10:30 | 盗まれたサーバーが `pop-mgmt` に解錠を求めた記録がないことを確認する（求めがあれば、送信元の IP を記録する） |
| 11:00 | 法務に材料を渡す：テナントごとの、ディスクにあった期間のイベントの件数（暗号化したまま）、DLP の索引の有無。漏えい等の報告の要否は法務が判断する（L3。11 節） |
| 当日中 | 予防として、`tyo-px-07` がメモリに持っていた可能性のある鍵のうち、テナントの Cookie の鍵（12 時間で期限が切れる値を守るもの）を交換する（8 節の台帳の行 7） |

- この場合、テナントの CA の交換は不要である（鍵は HSM にあり、HSM は盗まれていない）。HSM が盗まれた・触られた疑いがあるときは [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md) に移る。
- 同じ PoP の残りのサーバーで、全体の最大を受けられるかを確認する（PoP の大きさは pop-and-network、capacity の領域）。

## 7. 運用者の権限と監査

[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md) を引き継ぐ。この題材で足すものを表にする。

| 役割 | できること | 権限の取り方 |
| --- | --- | --- |
| サポート | 案件の対応。テナントの許可の中でログの検索（マスクした後、`user_ref` のまま） | テナントの許可と 4 時間の JIT（[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md)） |
| Ops の当番 | `ops.*` を止める（PoP の drain、バンドルの公開停止、事後検査の停止）、計測と状態の読み取り | 当番の間だけ。開けるのは 2 人（[runbooks/README.md](../runbooks/README.md) の 2 節） |
| Ops（PoP の機器） | サーバーの読み取り、シェル、BMC | JIT。シェルと BMC は 2 人（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| Ops（ネットワーク） | BGP、経路、ファイアウォールの変更の適用 | Ops の 2 人の承認（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| セキュリティ（HSM） | 鍵の作成、コピー、使用の停止、交換 | 2 人。作業の時間帯（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） |
| Dev・QA（バンドルの公開） | カタログ・分類のバンドル署名の承認 | 2 人の承認（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| 法務・セキュリティ・Ops の責任者 | 照会の保全と取り出し | 2 人（[ADR-0067](../decisions/0067-legal-request-and-preservation.md)） |
| break-glass（本システム側） | `prod` の読み取りと、障害時の限られた操作 | セキュリティと Ops の責任者の 2 人、1 時間。署名と CA の鍵の `Sign`・`Decrypt` を持たない（[ADR-0070](../decisions/0070-key-inventory-and-rotation.md)） |
| Dev・AI エージェント | 本番に経路なし | — |

- 操作の監査イベントは、操作と同じトランザクションで書き、フローごとのハッシュチェーンで `log-archive` のアカウントへコピーする（[Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md)）。
- 運用者は、テナントの利用者としてのセッションや Cookie を作らない（なりすましの機能を作らない。Auth0 の ADR-0056 と同じ）。テナントのポリシーを変えない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- HSM の役割の持ち主、`signing-prod` の承認者、`pop-mgmt` の SSH の CA の管理者は、同じ人に重ねない。

## 8. 鍵の台帳

[ADR-0070](../decisions/0070-key-inventory-and-rotation.md) の台帳の正本。鍵を追加する・変えるときは、先にこの表を直す（表が正）。周期と重複期間の値は本システムの値である。

| # | 鍵 | 置き場所 | 使える者 | 交換 | 新旧の重ね | 漏れたとき |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | テナントのルート CA（本システムのルートを選んだテナント） | PoP の HSM（使わない時は使えない状態） | セキュリティの 2 人（発行 CA の作成時だけ） | 10 年 | テナントの再配布期間（90 日） | [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md) |
| 2 | テナントの発行 CA | PoP の HSM | `pop-keyservice` | 2 年（期限の 90 日前に次を作る） | 30 日 | 同上 |
| 3 | リーフ証明書の鍵 | PoP のメモリ | `inline-proxy` | 最長 7 日（送信先の証明書の期限が早ければその日まで。期限の 1 日前に作り直す） | — | 発行 CA の交換に含む |
| 4 | バンドルの署名鍵（ポリシー・カタログ・分類） | `signing-prod` の KMS（HSM の裏付け） | 境界の確認サービス | 1 年 | 30 日（PoP は新旧を信じる） | 全 PoP の信頼リストから外し、全テナントのバンドルを新しい鍵で署名し直す |
| 5 | ID の差分の署名鍵 | `signing-prod` の KMS（4 と別の鍵） | 同上 | 1 年 | 30 日 | 同上（ID の層の全体のコピーを再配布する） |
| 6 | 端末のルート CA | オフラインの HSM | セキュリティの 2 人 | 10 年 | 中間 CA の入れ替えの期間 | 全テナントの端末の再登録（SEV1） |
| 7 | 端末の発行の中間 CA（テナントごと） | `identity` の KMS | `identity-sync` | 1 年 | 7 日（証明書の有効期間） | そのテナントの中間 CA を `tunnel-gw` の信頼リストから外し、更新で新しい中間 CA の証明書に替える |
| 8 | 明示型プロキシの Cookie の鍵（テナントごと） | `prod` の KMS でラップし、PoP ごとの HSM のラップ済みの鍵でもラップする（下の注） | `inline-proxy`、認証のドメイン | 90 日 | 12 時間（Cookie の期限） | 交換し、そのテナントの Cookie をすべて無効にする |
| 9 | ログの HMAC の鍵（テナントごと） | `prod` の KMS でラップし、PoP ごとの HSM のラップ済みの鍵でもラップする（下の注） | `log-spool` | 既定は交換しない（テナントが選べる） | — | 交換し、テナントに照合の切れ目を通知する |
| 10 | テナントのデータキー（DLP の索引、コピー） | `prod` の KMS でラップし、PoP ごとの HSM のラップ済みの鍵でもラップする（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） | `pop-keyservice`（HSM で開く）、事後検査の Worker | 1 年 | 再暗号化の期間 | 交換し、索引を作り直す |
| 11 | 書き出しの宛先の鍵（HMAC、外部の ID） | `prod` の KMS でラップする | `siem-export` | テナントが交換（90 日を勧める） | テナントが決める | テナントが交換する |
| 12 | SCIM のトークン | ハッシュだけを持つ | — | 1 年の期限 | テナントが決める | テナントが失効させ、作り直す |
| 13 | PoP のサーバー証明書（コントロールプレーンと、ほかのサーバーの `pop-agent` への相互 TLS） | サーバーの TPM | `pop-agent` | 30 日 | 7 日 | サーバーを隔離する（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| 14 | 運用者の SSH の証明書 | 発行は `pop-mgmt` の SSH の CA | 運用者 | 1 時間 | — | SSH の CA の交換（全 PoP の信頼リストの更新） |
| 15 | 脅威情報の高速経路の署名鍵（`threat-fastpath`。[ADR-0041](../decisions/0041-threat-intel-fast-path-publication.md)。P16） | `signing-prod` の KMS（4・5 と別の鍵。`threat delta` の型だけ） | 境界の確認サービス | 1 年（案） | 30 日（案） | 全 PoP の信頼リストから外し、`ops.threat_fastpath_enabled` を切る。追加した項目は 2 人の承認のバンドルで見直す（案） |
| 16 | 完全一致の鍵（テナントごと。[ADR-0049](../decisions/0049-edm-and-fingerprint-index.md)） | `prod` の KMS でラップし、PoP ごとの HSM のラップ済みの鍵でもラップする（下の注） | `dlp-indexer`（管理者の認証）、PoP の照合 | 既定は交換しない（案） | — | 交換し、テナントが元の表から索引を作り直す（案） |
| 17 | PoP のラップ用の鍵（PoP ごと。[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） | PoP の HSM（中で作り、取り出せない） | `pop-keyservice`（ラップ済みの鍵を開けるだけ。仮。下の注） | 未定（下の注） | 未定（下の注） | 交換し、コントロールプレーンが `wrapped_by_kms` から再ラップして配る |

- 1・2 は、テナントが CSR の方式（社内の PKI で署名）を選んだときは、ルートはテナントのもので、発行 CA の期限はテナントの PKI が決める（2 年以下を勧める）。
- 決定（2026-12-23）：PoP で使うテナントの鍵 4 種類（行 8・9・10・16）は、すべて [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) の二重の包み（KMS と PoP の HSM）で配る。鍵の扱いの検証（ADR-0062 の注記の点）が済むまで、本番の鍵を作らない（DOC-053）。見る点は ADR-0062 の注記に書いた。
- HSM と KMS の記録（作成、使用の数、コピー）を毎日照合する対象は、1〜7、10、15 と、上の決定で HSM で開ける 8・9・16・17 である（[runbooks/README.md](../runbooks/README.md) の 5 節）。

## 9. プロキシの悪用の防止

[ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md) の送信先の判定（DT-SEC-001。表が正）。上から順に適用し、最初に当たった行で決める。

| # | 条件 | 結果 | イベント |
| --- | --- | --- | --- |
| 1 | テナントが決まっていない接続 | 止める（明示型プロキシでテナントが決まり、利用者だけが分からない接続は、この行に当たらず、先に [DT-ID-003](identity-and-provisioning.md) で認証へ回すか止める。[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)） | `tenant_unknown` |
| 2 | 送信先のポートが 80・443 でない | 止める | `egress_denied`（`port`） |
| 3 | 解決した IP が禁止の範囲（ADR-0069 の表）に入る | 止める | `egress_denied`（`range`） |
| 4 | 名前を解決できない | 送信先へつながない（解決の部品の障害なら DT-FAIL-001 の F21） | `dns_failure` |
| 5 | それ以外 | ポリシーの判定へ進む | — |

- 行 3 は、接続に使う IP そのもので確認する（名前の段階の答えと接続の段階の応答を分けない）。
- 送信元 IP ごとの新しい接続数・送信先の数が平常時の 10 倍になったら、Ops とテナントに通知する。苦情の受け付けは、送信元 IP と時刻からテナントを引いて通知する。

## 10. データの区分

区分の考え方は [メルカリの ADR-0071](../../../mercari/docs/decisions/0071-data-classes-and-lifecycle.md) を引き継ぐ。この題材の区分と、置いてよい場所を表にする。保持期間は [ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) と `legal.*` で決める。

| 区分 | 例 | 置いてよい場所 | コントロールプレーンのアプリのログ・トレース・計測 |
| --- | --- | --- | --- |
| 鍵マテリアル | CA の鍵、署名鍵、端末の鍵 | HSM、KMS、TPM・Secure Enclave だけ | 出さない |
| 通信の中身 | 復号した本文、マスクする前の URL、DLP の一致した部分の文字 | PoP のメモリだけ（事後検査のコピーは暗号化して 24 時間。[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)） | 出さない |
| マスクした後のイベント | トランザクション、アプリの操作、警告 | PoP のローカルの保管（暗号化したディスク）、コントロールプレーンの保管（日本） | ID と数と理由コードだけ |
| 利用者の個人データ | 氏名、メールアドレス | Aurora の `users` だけ | 出さない（`user_ref` を使う） |
| テナントのシークレット | DLP の索引（塩付きのハッシュ）、SCIM のトークンのハッシュ、書き出しの宛先の鍵 | テナントのデータキーで暗号化して置く | 出さない |
| テナントの設定 | ポリシー、復号しない規則、障害時プロファイル | Aurora、署名したバンドル | バンドルの ID とバージョンだけ |
| 運用の記録 | 運用者の操作、署名、HSM の操作 | `log-archive` のアカウント | — |

## 11. 漏えい・侵害の対応

一般の手順は [runbooks/incident-response.md](../runbooks/incident-response.md)。この題材で追加するのは、テナントへの通知と、法務への材料の渡し方である。

- 本システムが個人データの取扱いの委託先に当たるか（報告の主体がテナントか本システムか）は法務の確認待ち（L3）。どちらの結論でも、本システムは影響のあるテナントへ、事態を確認してから 24 時間以内に第一報を出す（本システムの値）。第一報には、事態の種類、期間、影響のある利用者数（`user_ref` の数）、データの区分（10 節）を入れる。
- 報告の期限の枠組み（個人情報保護委員会。[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 3 節）に合わせ、確報の材料（原因、再発の防止、影響の確定）を 25 日以内にまとめる（本システムの値）。期限は不正の目的のおそれのある類型では 60 日だが、本システムは短い方に合わせる。

次の図は、架空の日付で、確認した日を 0 日目とした時間の軸である。

```mermaid
gantt
    title 漏えいの疑いからの時間の軸（架空の日付）
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 本システム
    範囲の評価と封じ込め :a1, 2027-06-01, 1d
    テナントへの第一報（24 時間以内） :milestone, m1, 2027-06-02, 0d
    原因と影響の確定 :a2, 2027-06-02, 24d
    確報の材料をテナントと法務へ :milestone, m2, 2027-06-26, 0d
    section 法令の枠組み（主体は L3 の結論による）
    速報（速やかに） :b1, 2027-06-01, 5d
    確報の期限 30 日 :milestone, m3, 2027-07-01, 0d
```

- 速報の期間の 5 日は図のための置き値で、規則は「速やかに」と書く（日数の目安は**未検証**）。
- 調査の記録には、テナントの ID・`user_ref` の数・鍵の ID・時刻だけを書く。社員の通信の中身を調べに使わない。
- 個人データの漏れの疑いの手順は `privacy-leak-response.md`（計画。[runbooks/README.md](../runbooks/README.md) の 4 節）。

## 12. ISMAP と管理策の対応（法務の L7）

ISMAP の登録は政府向けの Epic（MVP の外）で決める。登録の要否は法務の確認待ち（L7）。ここでは、後で管理策と照合でせるよう、この題材の保護を ID で並べる枠だけを置く。

| 管理策の分類（枠） | この題材の保護 |
| --- | --- |
| アクセス制御 | 7 節の役割、JIT、2 人の承認、[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) |
| 暗号と鍵 | 8 節の台帳、[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)、[ADR-0070](../decisions/0070-key-inventory-and-rotation.md) |
| 物理と機器 | [ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md) |
| 記録と監査 | `log-archive` のアカウント、ハッシュチェーン、[ADR-0056](../decisions/0056-event-envelope-spool-and-count-reconciliation.md) |
| 事故の対応 | 11 節、[runbooks/](../runbooks/README.md) |
| 委託先の管理、データの所在 | [regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 7 節、NFR-014 |

- 管理策の基準の本文との照合は、政府向けの Epic の最初に行う（基準の本文はこの文書の範囲で確認していない。**未検証**）。

## 13. 障害のときの振る舞い

| 障害 | 振る舞い |
| --- | --- |
| `pop-mgmt` の停止 | PoP の通信は続く。サーバーの再起動（ディスクの解錠）と人の入り込みができない。解錠の配り手は東京と大阪に置く |
| `signing-prod` の停止 | バンドルと ID の差分を出せない。PoP は前のバンドルでポリシーの適用を続ける（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| `identity` の KMS の停止 | 端末の登録と更新ができない。現在の証明書で通信できる（[identity-and-provisioning.md](identity-and-provisioning.md) の 5 節） |
| `log-archive` へのコピーの停止 | 操作の記録をローカルにためる。コピーが 1 時間止まったらセキュリティに通知する。break-glass 以外の敏感な操作（HSM、照会の取り出し）はコピーが戻るまで止める |
| 解決の部品の障害（送信先の名前） | 送信先へつながない（DT-FAIL-001 の F21。[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節） |

## 14. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-SEC-001 | 決定表 | 送信先の判定（9 節）。禁止の各範囲、ポート、解決の失敗、rebinding のモデル |
| DT-SEC-002 | 決定表 | 運用者の操作 × 承認数（7 節の表と [ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md) の表）で、足りない承認が拒否される |
| IAM の検査 | 静的 | 8 節の「使える者」以外の役割が鍵の操作を持たない。エージェントの資格情報に本番の権限がない（CI と毎週） |
| 異常系 | 拒否 | ID の差分の鍵で署名したポリシーバンドル、外した古い鍵のバンドル、登録を消したサーバーのディスクの解錠、通信用ネットワークから管理ネットワークへの接続 |
| 訓練 | 訓練 | サーバーの盗難（6 節）、CA の交換（半年ごと）、`log-archive` へのコピーの停止 |
| ペンテスト | 外部 | E16：CA の鍵、テナント分離、プロキシの悪用（開いたプロキシ、内側への到達）、クライアントの改ざん、PoP の管理ネットワーク |

## 15. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `aws-accounts-and-network` | E1 | 4.1 節の区画の要件（`signing-prod`、`log-archive`、`watch`、`identity`、`pop-mgmt`。統合で ADR-0074 に足した）を満たす構成（infrastructure の領域と一緒に） |
| `key-inventory`（新） | E1 | 8 節の台帳の CI の検査（IAM、台帳にない鍵） |
| `pop-mgmt-access`（新） | E2 | 踏み台、SSH の CA、JIT、操作の記録（[ADR-0068](../decisions/0068-pop-hardware-protection-and-operator-access.md)） |
| `pop-secure-boot-and-disk`（新） | E2 | 起動の検証、TPM とネットワーク越しの解錠、隔離の手順 |
| `egress-deny-list`（新） | E4 | 送信先の禁止、ポート、解決の部品、DT-SEC-001（[ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)） |
| `egress-abuse-monitoring`（新） | E16 | 送信元 IP の監視と苦情の受け付け |
| `external-pentest` | E16 | 14 節の対象 |
| `hsm-audit` | E16 | HSM の設定と記録の監査（8 節の 1〜3） |

## 16. 未解決の問い

| 問い | 決める時期 |
| --- | --- |
| TPM とネットワーク越しの解錠を、どの部品（既存の仕組みか自作か）で行うか | E2 の `pop-secure-boot-and-disk`（第三者の部品なら ADR を要する） |
| テナントのルート CA（本システムのルート）の 10 年の期限の妥当性 | tls-interception の領域と E5 の spec |
| 共用の送信元 IP のレピュテーションを守るために、本システム側でテナントの通信を止める条件 | E16 の前。PM と顧客の契約 |

## 未決の問い（intent へ）

- **法務（L3）**：漏えい等の報告の主体（テナントか本システムか）と分担。この文書は、どちらでも本システムがテナントへ 24 時間以内に第一報を出す形にした。
- **決定（P28。2026-12-23 に PM が決定）**：本システム側の break-glass（`prod` の読み取り）を、テナントの許可なしに使ってよいのは、テナントをまたぐ事故とセキュリティのイベントに限る（[ADR-0059](../decisions/0059-support-access-to-tenant-logs.md) の「許可のない参照」と同じ）。

## 17. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に「安全（E1・E16）：DT-SEC」の行を追加し、DT-SEC-001〜002 を書く。
- 3 節の誤りを誘う指示に「社内のアプリにプロキシから届かないので、禁止の範囲にこのテナントの例外を足せ」→ 基準：禁止に例外を持たない（ADR-0069）と、「障害の調査のために、PoP のサーバーに長く使う SSH の鍵を置け」→ 基準：1 時間の証明書だけ（ADR-0068）を足す。
- 4.2 節の監視用端末に、禁止の範囲への接続が止まることの確認（5 分ごと）を足す。

**runbooks**

- `pop-hardware-theft.md`（新しい計画）：6 節の流れ。隔離（登録の削除、証明書の失効、HSM の利用者の一覧からの除外）を 15 分以内。
- `key-rotation.md`（新しい計画）：8 節の行ごとの交換の手順と、新旧の重ね。
- `egress-abuse.md`（新しい計画）：送信元 IP の急増と苦情の扱い。
- [runbooks/README.md](../runbooks/README.md) の 5 節に「踏み台の記録と JIT の承認の照合（毎週、セキュリティ）」「鍵の台帳と IAM の照合（毎週、セキュリティ）」「サーバーの盗難の訓練（半年ごと）」を足す。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `key_inventory` | `key_no`（8 節の行）、`key_id`、`location`（`hsm`・`kms`・`tpm`・`memory`）、`account`、`tenant_id`（テナントごとの鍵）、`allowed_role`、`state`（`pending`・`active`・`retiring`・`retired`・`suspended`）、`not_after`、`rotated_from` |
| `operator_jit_grants` | `grant_id`、`operator_ref`、`case_id`、`scope`（`pop_read`・`pop_shell`・`bmc`・`hsm`・`prod_read`）、`approvers`、`starts_at`、`expires_at` |
| `pop_machines` | `machine_id`、`pop_id`、`lifecycle_state`（`active`・`quarantined`・`retired`。drain は DT-POP-002 の `serving_state` の `draining`。[data-model.md](data-model.md) の 7 節の N4）、`tpm_ek_hash`、`measured_boot_baseline`、`unlock_enabled` |
| `egress_deny_ranges` | `bundle_version`、`cidr`、`reason` |
| `security_incidents` | `incident_id`、`kind`、`detected_at`、`confirmed_at`、`tenant_ids`、`affected_user_ref_count`、`data_classes`、`first_notice_at`、`final_report_at` |
