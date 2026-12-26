# Intent: CrowdStrike を AI エージェント主体で再構築する

- Author: shoito
- Status: draft（2026-12-23 に土台、16 の領域の文書、統合と事実の確認、データモデル、前提知識の資料までを書いた。PM の受理を待つ）
- Date: 2026-12-23

## Problem

会社の端末は、攻撃の入口になる。会社は次のところで困る。

- **ファイルを調べるだけでは足りない。** 盗んだ資格情報や、OS に元からあるツールを使う攻撃では、怪しいファイルが残らないことがある。端末で何が起きたかの順番を見ないと分からない。
- **気づいた時には、記録がない。** 端末の記録は短い間に消える。いつ、どの端末から始まり、どこまで広がったかを後から調べられない。
- **止めるのが遅い。** 攻撃は速く進む。人が画面を見て、端末を探して、ネットワークから外すまでの間に広がる。
- **止めすぎると業務が止まる。** 誤って業務のソフトを止めたり、多くの端末を一度に隔離したりすれば、セキュリティツールが攻撃と同じ被害を出す。
- **セキュリティツールそのものが、大きな弱点になる。** センサーは全端末の深いところで動き、しかも頻繁に更新される。更新を 1 つ誤れば、全社の端末が同時に動かなくなる。管理画面を乗っ取られれば、全端末を操作される。
- **守るツールを、OS のカーネルの外で作る条件が厳しい。** カーネルの外で動かすための Windows の新しい仕組みは、今は Microsoft の会員だけが使える。新しい会社の製品が入れるかは、分かっていない（P9）。

更新の誤りは、実際に起きた。2024 年 7 月 19 日 04:09（UTC）に、本家が Windows 向けの検知の設定を更新し、端末が青い画面で止まった。更新は 78 分後の 05:27 に取り消されたが、Microsoft の推定で約 850 万台が影響を受けた。原因は、検証の仕組みの欠陥を通った設定を、センサーが範囲外まで読んだことだった（出典は末尾）。

この題材の中心の問いは、**端末の深いところで動くセキュリティツールが、攻撃を数秒で止めながら、自分では業務を止めないようにできるか**である。日本の企業を最初の顧客として、小さなチームと AI エージェントで、どこまで作り直せるかを確認する。

## Proposed outcome

日本の企業 30 社の、Windows 11 と macOS の端末 6 万台に入れる EDR を作る。次の 6 つの価値を満たす。

1. **端末を壊さない**：センサーが原因の OS の停止 0。1% 以上の端末で起き、失敗の報告を残せる悪い規則は、全体の 1% のリングまでに止まる（見込み 約 98%）。まれなものは、端末の自力の復旧で害を抑える（NFR-003、NFR-004、NFR-005）。
2. **壊れても自分で戻る**：悪い更新を受けた端末が、人の手なしで前の正しい状態に戻る（NFR-005）。
3. **すぐ止める**：端末の中で決まるものは 1 秒以内、クラウドでつなげて見つけるものは 60 秒以内（NFR-006）。
4. **止めすぎない**：自動の対応の誤りと、一度に隔離する台数に上限がある（NFR-007、NFR-009）。
5. **後から調べられる**：端末をまたいだ 30 日の記録を、数分の遅れで検索できる（NFR-010）。
6. **強い権限が悪用されにくい**：画面を乗っ取られても、任意のコードを端末で動かせない（NFR-013）。

### MVP（S1）に含める

- **センサー**：Windows 11 と macOS。プロセス、ファイル、通信の宛先、ログオン、設定変更の記録。つながらない時の検知とローカルの保管（[ADR-0002](decisions/0002-sensor-in-user-space-with-rust.md)）。
- **検知**：端末内の規則とレピュテーションの照合、クラウドでの相関。1 つの攻撃を 1 つのインシデントにまとめる（[ADR-0007](decisions/0007-split-detection-between-sensor-and-cloud.md)）。
- **対応**：プロセスを止める、ファイルを隔離して戻す、端末をネットワークから隔離して戻す（[ADR-0008](decisions/0008-response-automation-and-blast-limits.md)）。
- **調査**：プロセスのツリー、時系列、端末をまたぐ検索、型の決まった遠隔の操作（[ADR-0009](decisions/0009-typed-signed-remote-commands.md)）。
- **配布**：センサーと検知ルールの段階的な配布、自動停止、端末の自力の復旧（[ADR-0004](decisions/0004-ring-rollout-with-positive-health.md)、[ADR-0005](decisions/0005-last-known-good-self-recovery.md)）。
- **管理**：テナントの IdP でのログイン、役割、承認、監査、端末の登録、除外の設定、SIEM への書き出し。
- **AI**：警告の要約と、調査の報告の下書き。AI は対応を実行しない（[ADR-0013](decisions/0013-agent-boundaries-and-defensive-only.md)）。

### MVP の後の Epic で扱う

- **S2**：Linux のサーバー、自前の機械学習のモデル、既存のウイルス対策の置き換え、USB の機器の制御、パートナーの会社による代行の画面
- **S3**：コンテナ、スマートフォン、ID の保護、弱点の管理、海外のリージョン

### 守るべき振る舞い

- どの更新も、リングを飛ばして全端末に届かない（ADR-0004）。
- 正常だという報告が来ない端末が増えたら、次のリングへ進まない（ADR-0004）。
- センサーが間に合わない・落ちた時の振る舞いは、決定表だけが決める（ADR-0006）。
- 自動隔離は、テナントごとの上限を超えない（ADR-0008）。
- センサーは、署名・テナント・端末・期限を確認できない命令を実行しない（ADR-0009）。
- キー入力、画面、ファイルの中身を集めない（ADR-0010）。

### 成功基準

S1 の判定（E14）で、次をすべて満たす。

| 基準 | 値 | 測り方 |
| --- | --- | --- |
| K1 端末を壊さない | センサーが原因の OS の停止 0（E14 の前の 90 日） | 端末の停止記録と、人の調査 |
| K2 悪い更新の広がり | わざと壊した規則が 1% のリングで止まる。最後の端末が適用してから停止まで 30 分以内 | 訓練（四半期ごと）。全端末で壊れる中身を使う。まれな不具合の見込みは [content-and-sensor-rollout.md](architecture/content-and-sensor-rollout.md) の 4.3 節 |
| K3 自力の復旧 | 訓練の端末の 99.9% が、起動から 5 分以内に人の手なしで戻る | 検証の端末での反復の試験 |
| K4 重大度 | CPU の平均 1% 以下、メモリ 200 MB 以下、プロセスの起動の遅れ p99 10ms | 標準業務の試験と、本番の端末の計測 |
| K5 速さ | 端末内の停止 p99 1 秒、クラウドの検知 p95 60 秒 | `behavior-sim` と監視用端末 |
| K6 見つける力 | 決めた場面の組の 90% 以上でインシデントになる | 合成の場面の組（中身は公開しない） |
| K7 誤り | 自動の対応の誤り 1,000 台あたり月 1 件以下 | 管理者の判定記録 |
| K8 隔離 | つながっている端末の隔離と解除 p95 30 秒。上限を超えた自動隔離 0 | 監視用端末、プロパティベーステスト |
| K9 権限 | 署名のない・別のテナントの命令の実行 0 | 異常系のテスト、外部のペンテスト |
| K10 原価 | 端末 1 台の月の原価 0.8 USD 以下 | 費用の実績 |

## Affected users and systems

| 利用者・システム | 関わり方 |
| --- | --- |
| 顧客の社員 | 端末にセンサーが入る。止めた時の通知と、隔離の通知を見る |
| 顧客のセキュリティ担当 | 警告を調べ、対応を承認する。1〜3 人で兼任の会社が多いと想定する |
| 顧客の情報システム部 | センサーを配り、更新の時期を選ぶ |
| 顧客の監査・法務・人事 | 集める記録の説明と、社員への周知に使う |
| 本システムの運用者（Ops） | 配布と基盤を運用する。テナントの記録は許された時だけ見る |
| 検知担当（Detection） | 検知ルールを書き、誤りを直す |
| テナントの IdP・MDM・SIEM | ログイン、センサーの配布と許可、警告の受け手 |
| OS の提供者（Microsoft、Apple） | センサーが使う仕組みと、署名・権利の審査 |
| 脅威情報の提供者 | レピュテーションの供給（アダプターの後ろ） |

## Constraints

- **OS（Windows）**：Windows の端末保護の仕組み（Windows endpoint security platform、WESP）は、2026-11-17 の Microsoft の記事では正式公開とされる（API の概要のページはプレビューと書く）。使えるのは、ビルド 26200.9818 以降と 26300.9818 以降である。**最初のリリースで登録できるのは、Microsoft Virus Initiative（MVI）の会員だけ**である。会員には、市販の製品が実時間の防御を持つことと、12 か月以内の第三者の試験の認定が必要である。S1 の 6 万台のうち 5 万台が、この条件にかかっている（P9）。
- **OS（macOS）**：Endpoint Security は、Apple に求めて得る権利（entitlement）が必要である。
- **場所**：クラウドは AWS 東京、DR は大阪。S1 の記録は日本国外に置かない（NFR-015）。
- **本家の実装**：コード、規則、脅威情報を使わない。
- **法令**：社員の端末の監視、個人情報、越境、検体の取り扱いは、法務の結論を待つ（L1〜L9）。結論まで、関係する Story の spec を承認しない。
- **予算**：端末 1 台の月の原価 0.8 USD 以下（K10）。単価は**未検証**。

## Non-goals

- **攻撃のツールを作ること、攻撃の手順を公開すること。**
- **24 時間の監視の代行。** 画面と通知を提供し、人の監視は顧客か、その委託先が行う。
- **すべての攻撃を止める約束。** 止められない種類があることを事前に説明する。
- **社員の働きぶりの監視。** 使った時間や見たページの集計は作らない。
- **通信の中身の検査。** [Netskope の題材](../../netskope/docs/intent.md)の論点である。
- **一般の消費者向けの製品。**

## Open questions

### 法務の確認待ち

枠組みだけを書く。結論は出さない。「工程 2 で足した問い」は、領域の文書が出した具体的な問いを、統合（2026-12-23）で集めたもの。「承認を止める spec」は、確認が済むまで承認しない。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | 労務上のモニタリング：社員の端末の記録について、顧客の会社の責任（規程、目的の特定、周知、労働組合との協議）と、本システムが用意する機能の境界。私物の端末を対象にしてよいか。工程 2 で足した問い：最後につながった時刻をテナントの画面にどこまで出すか、テナントの監査の役割が検索の記録を見ること、自社の社員の端末（R1）に自社で必要な規程と周知 | [ADR-0010](decisions/0010-telemetry-minimization-and-retention.md) | E4 の記録の既定の有効化、E9 の通知。人が使う端末の登録（R1 と顧客の試験運用） |
| L2 | 個人情報保護法：本システムは個人データの取扱いの委託先か。テナントをまたいだ統計と、検知の改善への利用。安全管理措置、漏えい等の報告の分担、保持期間。工程 2 で足した問い：リングの健康の報告・規則の誤りの率・判定の数を、テナントをまたいで数えること、検知担当が `observe` の当たりを見ること、検知の前後の記録を 1 年残すこと（結論まで切っておく。[ADR-0039](decisions/0039-event-storage-search-and-evidence.md)）、解約したテナントの記録を消す期限 | [ADR-0010](decisions/0010-telemetry-minimization-and-retention.md)、[ADR-0011](decisions/0011-device-identity-and-tenant-isolation.md) | E6 の本番の取り込み、`evidence-copy`。人が使う端末の登録 |
| L3 | 越境：ハッシュや宛先の名前を外国の提供者に問い合わせること、生成 AI に渡すこと、海外の事務所の端末の記録を日本に置くこと。工程 2 で足した問い：テナントの SIEM が日本国外にある時に、検知と監査を書き出すこと | [ADR-0012](decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md)、[ADR-0013](decisions/0013-agent-boundaries-and-defensive-only.md) | E7 のレピュテーションの問い合わせ、E10 の要約 |
| L4 | 遠隔でのファイルの取得と端末の操作：社員の私的なファイルが混ざる時の扱い、承認と記録の形式。工程 2 で足した問い：取得したファイルを 30 日保管すること、テナントへの渡し方、対象の社員への通知 | [ADR-0009](decisions/0009-typed-signed-remote-commands.md) | E8 のファイルの取得。通知の部分は、人が使う端末の登録 |
| L5 | 検体の取り扱い：不正指令電磁的記録に関する刑法の規定の下で、疑わしいファイルを隔離・取得・保管・解析すること。工程 2 で足した問い：取得したファイルを別のアカウントに 30 日置き、テナントへ渡すこと | [response-and-isolation.md](architecture/response-and-isolation.md)、[ADR-0061](decisions/0061-quarantined-files-stay-on-device.md) | E8 の隔離と取得 |
| L6 | 輸出管理：暗号の機能を持つセンサーを海外の事務所の端末へ配ること。工程 2 で足した問い：東京の受け口だけで、海外の事務所の端末を受けること | [sensor-core-and-resilience.md](architecture/sensor-core-and-resilience.md)、[infrastructure.md](architecture/infrastructure.md) | 海外の事務所への配布 |
| L7 | 通信の秘密：端末の通信の宛先と名前の記録が、電気通信事業法の規律に触れるか。工程 2 で足した問い：宛先を端末内の判定にだけ使い、外へ送らない場合も対象か、種類ごとに切れるようにすることで足りるか | [ADR-0010](decisions/0010-telemetry-minimization-and-retention.md) | E4 の通信の記録。人が使う端末の登録 |
| L8 | 捜査機関等からの照会：テナントの記録の開示の求めへの対応、顧客への通知、保全。工程 2 で足した問い：範囲が決まる前に仮の保全をすること、検知の前後の記録を 1 年残すこと。2026-12-26 に追加した問い：元のファイルを期限どおりに消し、範囲の行だけのコピーを保全とすること | [regulatory-and-privacy-japan.md](architecture/regulatory-and-privacy-japan.md)、[ADR-0064](decisions/0064-legal-request-case-and-scoped-hold.md) | 照会の手順 |
| L9 | 障害の責任：センサーの更新や誤った隔離で顧客の業務が止まった時の、契約上の責任の範囲と、顧客への説明。工程 2 で足した問い：R2・R3 に先に選ばれることの説明、署名の境界の作り直しで約 6 時間新しい隔離ができないこと、誤った隔離の扱い。2026-12-26 に追加した問い：端末ごとのハートビートの履歴を残さず、公開の席の結果と復旧の履歴だけを事故の証拠にすること | [ADR-0004](decisions/0004-ring-rollout-with-positive-health.md)、[ADR-0008](decisions/0008-response-automation-and-blast-limits.md) | GA の判定 |

### PM の判断待ち

今は、ない。

### PM の確認済みの決定

2026-12-23 に、いったん推奨どおりに決めた（P37 だけは 2026-12-26）。PoC、計測、法務の結論で前提が変われば、見直す。番号は判断待ちのときのまま使う。

- L の番号が付いた決定は、その結論が出るまで本番で有効にしない（P8、P17、P24、P29、P34、P35、P40）。
- 決めたのは製品の範囲と既定である。ADR は `proposed` のままで、承認は別に必要である。

| # | 問い | 決定 | 置き場所 |
| --- | --- | --- | --- |
| P1 | S1 で、OS に元からあるウイルス対策を置き換えるか、並べて使うか | 並べて使う。ファイルの検査は OS に任せ、動きの検知と調査に集中する | [ADR-0012](decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md) |
| P2 | Windows 10 と、新しい仕組みのない Windows 11 を受けるか | 受けない。カーネルのドライバーを作らずに済む端末だけを対象にする | [ADR-0002](decisions/0002-sensor-in-user-space-with-rust.md) |
| P3 | 新しいテナントを、止める設定で始めるか、見つけるだけで始めるか | 14 日は見つけるだけにし、誤りを直してから止める設定にする | [ADR-0008](decisions/0008-response-automation-and-blast-limits.md) |
| P4 | 端末の自動隔離を既定で有効にするか | 既定は切り。テナントが端末の組ごとに有効にする | [ADR-0008](decisions/0008-response-automation-and-blast-limits.md) |
| P5 | 自由に命令を打てる遠隔のシェルを S1 で出すか | 出さない。型の決まった操作だけにする | [ADR-0009](decisions/0009-typed-signed-remote-commands.md) |
| P6 | 顧客が検知ルールの更新を遅らせられる幅 | 最大 48 時間。止めたままにはできない | [ADR-0004](decisions/0004-ring-rollout-with-positive-health.md) |
| P7 | 検索できる期間 | 30 日。警告とインシデントは 1 年 | [ADR-0010](decisions/0010-telemetry-minimization-and-retention.md) |
| P8 | AI の要約の既定 | 切り。L3 の結論の後に、テナントが有効にする | [ADR-0013](decisions/0013-agent-boundaries-and-defensive-only.md) |
| P9 | Microsoft Virus Initiative の会員になれない、または遅れる時、S1 の Windows（6 万台のうち 5 万台）をどうするか | macOS を先に出し、Windows は条件がそろうまで待つ。近道としてドライバーを作らない | [ADR-0017](decisions/0017-windows-protected-service-and-membership.md) |
| P10 | Windows の対象を、ビルド 26200.9818 以降と 26300.9818 以降に限ってよいか（P2 の具体化） | 限る。最初の顧客に、対象のビルドの割合を聞く | [sensor-windows.md](architecture/sensor-windows.md) |
| P11 | Windows で `strict`（初めて見る署名なしのものを止める）を選べない間、どう説明するか | 選べない理由を画面に出す。時期は `win-platform-poc` の後に書く | [ADR-0015](decisions/0015-windows-blocking-without-waiting.md) |
| P12 | MDM のない会社を受けるか | Windows の端末だけを受け、新しい端末の一覧を毎日確認してもらう。MDM のない Mac は受けない | [ADR-0020](decisions/0020-macos-mdm-and-extension-lifecycle.md)、[ADR-0055](decisions/0055-device-enrollment-with-two-hardware-keys.md) |
| P13 | 直近 3 つの macOS を対象に保つか、27 以上に絞るか | 3 つを保つ。古い 2 つに、期限を過ぎた時の 2 つ目の防御がないことを説明する | [ADR-0018](decisions/0018-macos-auth-events-and-deadline.md) |
| P14 | macOS で本体のロールバックが自動でできない時、NFR-005 と K3 をどう測るか（QA と決める） | 規則のバンドルのロールバックだけを 5 分以内の対象にし、本体は `passive` になるまでの時間で測る | [ADR-0020](decisions/0020-macos-mdm-and-extension-lifecycle.md) |
| P15 | `safe_mode` の端末を自動で隔離するか | しない。故障が業務の停止になる。通知だけにする | [sensor-core-and-resilience.md](architecture/sensor-core-and-resilience.md) |
| P16 | 電源断が 2 回続いて拒否された正しい組を、もう一度試すか（QA と決める） | 試さない。次の公開を待つ | [ADR-0022](decisions/0022-recovery-state-record.md) |
| P17 | L6 の結論まで、海外の事務所の端末をどう扱うか | 配らない。顧客に事前に伝える | [regulatory-and-privacy-japan.md](architecture/regulatory-and-privacy-japan.md) |
| P18 | 検知担当を何人置き、規則をどれだけの頻度で公開するか。`observe` の当たりをすべて判定できる人数が必要 | 平日に毎日を目標にする。判定が追いつかなければ、新しい規則の数を減らす | [detection-content.md](architecture/detection-content.md) |
| P19 | 担当者が 1 人の会社で、2 人の承認をどうするか | 受けるが、契約時に、承認の鍵を持つ 2 人目を求める。本システムの運用者は代わりにならない | [ADR-0045](decisions/0045-response-decision-table-and-approval-counting.md) |
| P20 | 自動隔離に、24 時間の上限（端末の 3% か 10 台の多いほう）を追加するか | 追加する。ゆっくり広がる誤りを止める。広い攻撃では、防御の妨げにもなる | [ADR-0046](decisions/0046-blast-limit-ledger-in-command-signer.md) |
| P21 | 人が承認した大きな隔離（60 分に 10% か 20 台の多いほうを超える）に、15 分の待ちを置くか | 置く。待つ間に取り消せる。ただし、本物の攻撃への対応も 15 分遅れる | [ADR-0046](decisions/0046-blast-limit-ledger-in-command-signer.md) |
| P22 | 隔離を日数で自動で解くか | 解かない。7 日ごとに担当者に通知する | [ADR-0047](decisions/0047-isolation-as-desired-state-with-generation.md) |
| P23 | 起きてから 1 時間を超えて届いた検知で、自動隔離をするか | しない。人の承認にする | [ADR-0045](decisions/0045-response-decision-table-and-approval-counting.md) |
| P24 | 生の記録を、テナントの SIEM へ書き出せるようにするか | S1 では出さない。費用と L3 の結論の後に決める | [admin-console-and-investigation.md](architecture/admin-console-and-investigation.md) |
| P25 | 夜間に自動隔離の上限へ達した時、誰に通知するか | テナントが決めた電話の当番。24 時間の監視の代行はしない | [admin-console-and-investigation.md](architecture/admin-console-and-investigation.md) |
| P26 | 止めた理由の種類を社員の画面に出すか | 出さない。受付の番号だけを出し、担当者が伝える | [ADR-0053](decisions/0053-employee-notices-with-fixed-wording.md) |
| P27 | 重大度が `medium` 以下のインシデントを、すぐ通知する設定を置くか | S1 では置かない。1 日 1 回のまとめに入れる | [ADR-0043](decisions/0043-incident-severity-and-notification.md) |
| P28 | 規則を遅らせるテナントで、緊急公開も遅らせるか | 既定は遅らせない。テナントが選べば遅らせる | [ADR-0034](decisions/0034-sensor-rings-and-customer-timing-choices.md) |
| P29 | R2・R3 に先に選ばれることを、顧客にどう説明するか（L9 も関わる） | 契約か説明文に書く。1 社あたりの割合の上限（5% と 15%）も示す | [ADR-0031](decisions/0031-ring-seats-and-stratified-selection.md) |
| P30 | 除外の期限を、既定 90 日、最長 180 日でよいか | この値にする。短いほど安全だが、担当の手間が増える | [ADR-0029](decisions/0029-scoped-and-expiring-exclusions.md) |
| P31 | 署名のない社内のソフトに、署名を付けることを導入の条件にするか | 条件にしない。付けることを勧める。付けなければ、更新のたびにハッシュの除外が必要 | [detection-content.md](architecture/detection-content.md) |
| P32 | センサーの深刻な脆弱性を直す時、リングの待ち（15 営業日）を縮めてよいか（Ops と決める） | リングと判定は同じにし、2 人の承認で、待ちを各リング 1 営業日まで縮められるようにする。（ADR-0034 に入れた） | [delivery.md](architecture/delivery.md) |
| P33 | 端末が捨てた記録の数と、欠けた数を、テナントに表示するか | 表示する。隠すと、調査の漏れに気づけない | [telemetry-pipeline-and-search.md](architecture/telemetry-pipeline-and-search.md) |
| P34 | 誰が誰の記録を検索したかを、テナントの監査の役割に表示するか（L1 も関わる） | 表示する。監査の役割だけ | [telemetry-pipeline-and-search.md](architecture/telemetry-pipeline-and-search.md) |
| P35 | 検知の前後の記録を、30 日を超えて 1 年残すか（L2・L8 の結論が先） | 残す。検知 1 件に 1,000 件まで。社員向けの一覧に書く。結論までは切っておく | [ADR-0039](decisions/0039-event-storage-search-and-evidence.md) |
| P36 | 1 つの AZ が朝の最大に止まった時、記録の遅れを認めるか（Ops と決める） | 認める。検知は守られる。認めないなら、受け口と処理を 1.5 倍にする | [capacity.md](architecture/capacity.md) |
| P37 | K10（1 台 月 0.8 USD）を見直すか | 今は変えない。E4 の前の `sensor-cost-poc` の結果で原価を計算し直し、E14 の `cost-actuals` の実績と合わせて、GA の前に PM が見直す。見直すまで、GA の判定をしない | [capacity.md](architecture/capacity.md) |
| P38 | テナントの管理者と連絡が取れない時も、運用者は隔離・解除をしない、でよいか | よい。緊急連絡先を 2 つ、契約時に求める | [ADR-0060](decisions/0060-operators-have-no-device-command-path.md) |
| P39 | 署名の境界を作り直す約 6 時間、新しい隔離ができないことを顧客に説明するか | 説明する | [security.md](architecture/security.md) |
| P40 | 自社の社員のリング（R1）も、顧客の試験運用と同じ法務のゲートで止めるか | 止める。社員の端末の記録という点で同じである | [ADR-0063](decisions/0063-legal-config-catalog-with-minimal-collection.md) |
| P41 | 1 台だけの無応答をテナントに通知するか | 通知しない。端末の一覧に出し、直前に重い検知があった時だけ通知する。毎日の電源切りで通知が埋まるのを避ける | [ADR-0066](decisions/0066-silence-classified-from-heartbeats.md) |
| P42 | 大阪へ切り替えた後の 1 時間、自動隔離を止めてよいか | 止める。上限の数え直しが済むまで、誤りを広げない | [ADR-0070](decisions/0070-osaka-standby-with-signing-generation.md) |
| P43 | 費用の表に入っていないもの（会員と第三者の試験、監視用実機 8 台、予備 6 台、大阪の小さな MSK）を認めるか | 認める。額は E1 と E2 の始めに見積もり、K10 と合わせて見直す | [architecture/README.md](architecture/README.md) |
| P44 | L1・L2・L7 と、L4 の通知の部分の結論に、期日を求めるか | 求める。90 日の試験運用の前に必要なので、GA の 90 日以上前にする | [regulatory-and-privacy-japan.md](architecture/regulatory-and-privacy-japan.md) |

### 選定・計測で決めるもの

- Windows の会員と署名の条件：`mvi-and-signing-readiness`（E2 の最初）。
- Windows の新しい仕組みで足りるか：`win-platform-poc`（その後、E2 の前）。
- macOS の権利の取得と、通信の隔離の可否：`mac-platform-poc`（E3 の前）。
- センサーの重さと、1 台あたりの記録の量：`sensor-cost-poc`（E4 の前）。
- 普段の無応答率：`rollout-baseline-poc`（E5 の前）。1% を大きく超えたら、普段の経路が R2 で止まり続けるので、リングの条件を決め直す。
- レピュテーションの提供者：`intel-provider-poc`（E7 の前）。

## 出典

いずれも 2026-12-23 に確認。

- 2024 年 7 月の障害：[Preliminary Post Incident Report](https://www.crowdstrike.com/blog/falcon-content-update-preliminary-post-incident-report/)、[Technical Details](https://www.crowdstrike.com/blog/falcon-update-for-windows-hosts-technical-details/)、[Root Cause Analysis](https://crowdstrike.com/wp-content/uploads/2024/08/Channel-File-291-Incident-Root-Cause-Analysis-08.06.2024.pdf)（PDF は見出しと検索の要約だけを確認した）
- 影響の台数：[Microsoft の記事](https://blogs.microsoft.com/blog/2024/07/20/helping-our-customers-through-the-crowdstrike-outage/)
- Windows の新しい仕組みの正式公開：[Windows Experience Blog（2026-11-17）](https://blogs.windows.com/windowsexperience/2026/11/17/windows-security-at-ignite-2026-start-secure-protect-what-matters-prepare-for-ai/)
- Windows の仕組みの条件：[WESP の入口](https://learn.microsoft.com/en-us/windows/win32/wesp/windows-endpoint-security-platform-portal)、[API の概要（プレビューと書かれている）](https://learn.microsoft.com/en-us/windows/win32/wesp/wesp-api-overview)、[MVI の条件](https://learn.microsoft.com/en-us/defender-xdr/virus-initiative-criteria)
- 段階的な配布の要求：[Windows Resiliency Initiative（2025-06-26）](https://blogs.windows.com/windowsexperience/2025/06/26/the-windows-resiliency-initiative-building-resilience-for-a-future-ready-enterprise/)
- macOS：[Endpoint Security](https://developer.apple.com/documentation/endpointsecurity)、[System Extensions](https://developer.apple.com/documentation/systemextensions)
