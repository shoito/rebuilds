# Architecture: CrowdStrike

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材は、2 つの部分に分かれる。**センサー**は端末 6 万台で動き、記録し、見つけ、止める。**クラウド**は記録を集めてつなげ、規則と命令を配る。センサーは、クラウドが止まっても守り続ける（[ADR-0001](../decisions/0001-platform-and-stack.md)）。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部システムの関係。

```mermaid
flowchart TB
    emp["顧客の社員<br/>Windows・macOS の端末"]
    sec["顧客のセキュリティ担当"]
    it["顧客の情報システム部"]
    ops["本システムの運用者<br/>Ops・検知担当"]
    sys["本システム<br/>センサーとクラウド"]
    idp["テナントの IdP"]
    mdm["MDM<br/>センサーの配布と許可"]
    intel["レピュテーションの提供者"]
    siem["テナントの SIEM"]
    osv["OS の提供者<br/>署名と権利の審査"]

    emp -->|"記録と検知"| sys
    sys -->|"規則・更新・命令"| emp
    sec -->|"調査と承認"| sys
    it --> mdm
    mdm --> emp
    ops -->|"規則と配布"| sys
    idp --> sys
    sys -->|"ハッシュだけ"| intel
    sys --> siem
    osv --> sys
```

### 1.2 コンテナ

主なコンテナと呼び出し。監視と大阪の DR は、observability と infrastructure の領域で描く。

```mermaid
flowchart TB
    subgraph dev["端末"]
        sensor["sensor<br/>記録・検知・停止"]
        watch["sensor-guard<br/>監視と自力の復旧"]
    end
    subgraph cloud["クラウド（AWS 東京、DR は大阪）"]
        gw["device-gateway<br/>証明書とテナントの決定"]
        stream["MSK → event-processor<br/>確認・保管"]
        corr["correlator<br/>つなげてインシデントに"]
        store[("S3 の列の形と索引<br/>30 日の記録")]
        api["admin-api・管理画面"]
        roll["rollout-service<br/>リングと健康の判定"]
        cbuild["content-builder<br/>規則の翻訳と試験"]
        db[("Aurora<br/>テナント・端末・検知・監査")]
    end
    subgraph sign["署名の境界（別のアカウント）"]
        signer["content-signer・command-signer"]
    end

    sensor --> gw
    watch --> sensor
    gw --> stream
    stream --> corr
    stream --> store
    corr --> api
    api --> store
    api --> db
    api --> signer
    cbuild --> signer
    signer --> roll
    roll --> gw
```

| コンテナ | 責務 |
| --- | --- |
| `sensor` | OS のイベントを受け、マスクし、規則で判定し、止め、記録を送る。命令を確認して実行する（[ADR-0002](../decisions/0002-sensor-in-user-space-with-rust.md)、[ADR-0003](../decisions/0003-detection-content-as-typed-data.md)） |
| `sensor-guard` | 小さな別のプロセス。`trial` の印、ロールバック、`safe_mode`、センサーの再起動だけを持つ。規則を読まない（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)） |
| `device-gateway` | 端末証明書を検証し、`TenantContext` を作る。記録を受け、バンドルの案内と命令を渡す（[ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)） |
| `sensor-net` | macOS の通信の記録と隔離だけを行う、別の System Extension。図では `sensor` に含めた（[ADR-0019](../decisions/0019-macos-network-extension.md)） |
| `enrollment-service` | 登録のトークンと鍵の証明を確認し、端末証明書を出す（[ADR-0055](../decisions/0055-device-enrollment-with-two-hardware-keys.md)）。図では省いた |
| `event-processor` | 契約の確認、重複排除、保管、件数の照合 |
| `correlator` | 端末をまたぐ検知とインシデント。`content-interp` を使う（[ADR-0007](../decisions/0007-split-detection-between-sensor-and-cloud.md)） |
| `admin-api`・管理画面 | 調査、対応、承認、除外、配布の選択、監査、要約、SIEM への書き出し |
| `content-builder` | 規則の翻訳、契約の確認、試験、レピュテーションの一覧の組み立て |
| `rollout-service` | リングの割り当て、正常稼働の報告の集計、自動停止とロールバック（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)） |
| `content-signer`・`command-signer` | 承認と上限を確認してから署名する（[ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)、[ADR-0009](../decisions/0009-typed-signed-remote-commands.md)） |
| `silence-monitor` | ハートビートの途切れを広がりで見て、受け口の障害・更新・テナントの事情に分ける（[ADR-0066](../decisions/0066-silence-classified-from-heartbeats.md)）。図では省いた |
| `summary-worker` | AI の要約だけを作る。ほかの部品への経路を持たない（[ADR-0052](../decisions/0052-ai-summary-boundary.md)）。図では省いた |
| `intel-adapter` | レピュテーションの提供者の境界（[ADR-0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md)）。図では省いた |

原則は 6 つ。

- **センサーの誤りで OS を止めない。** カーネルに自前の処理を追加しない。
- **規則はデータだが、コードと同じ危なさで扱う。** 試し、リングで配り、戻す。
- **無応答は異常とみなす。** 正常だという報告が来た時だけ進む。
- **開け閉めと対応は、決定表だけが決める。**
- **強い操作の上限は、署名の境界で守る。** 画面や相関の乗っ取りで外せない。
- **端末から来た値は、攻撃者が書いたかもしれない。**

### 1.3 主要な流れ

**A. 悪い規則が 1% のリングで止まる**

業務で広く使うソフトの、ある組み合わせの端末で、センサーが落ちる規則を出してしまった場面。R2 の 600 台のうち 40 台（6.7%）が、その組み合わせである。1 分に 10 台が適用する。

```mermaid
sequenceDiagram
    participant B as content-builder
    participant S as content-signer
    participant R as rollout-service
    participant D as 端末（R2 の 600 席）
    participant G as sensor-guard
    participant O as Ops

    B->>S: バンドルとロールバック、試験の記録、2 人の承認
    S-->>R: 署名したバンドルと、署名したロールバック
    R->>R: R0 と R1 で正常稼働の報告がそろう
    R->>D: 12:00 R2 を開ける
    D->>R: apply_intent（今から読んでよいか）
    R-->>D: よい
    D->>D: 印を書いてから読み込む
    Note over D: 12:02 1 台目のセンサーが落ちる
    G->>G: 前の正しい組で動き、再照会してもう一度試す。また落ちたので戻す
    G->>R: 12:05 trial_failed（1 台目）
    G->>R: 12:07 trial_failed（2 台目）
    R->>R: 2 台で止める。残りの席を渡さない
    R->>D: 適用した約 70 台に、署名済みのロールバックを案内する
    R->>O: 呼び出し
```

1. 適用したのは約 70 台、落ちたのは約 5 台で止まる。残りの約 530 台と、R3 より先の 5 万 9 千台あまりには届かない。
2. 落ちた端末は、クラウドの案内を待たずに自分で戻る。ロールバックの案内は、落ちなかった端末を前の中身に戻すためにある。
3. 端末が固まって何も報告できない時は、無応答で止める。同じ例では、約 25 分、適用した端末 約 250 台で止まる。無応答は約 7% で、比較用の組の 0.4% より大きく高い。
4. いつも R2 で止まるわけではない。1% 以上の端末で起き、失敗の報告を残せる不具合なら、約 98% の見込みで R2 までに止まる。0.1% の不具合が R2 で止まるのは 12% である。

計算と時刻の根拠は、[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.3 節と 4.10 節にある。

**B. 端末で止め、クラウドでつなげ、隔離する**

```mermaid
sequenceDiagram
    participant S as sensor（端末 A）
    participant G as device-gateway
    participant C as correlator
    participant K as command-signer
    participant H as 担当者

    S->>S: 規則に当たる。プロセスを止める（1 秒以内）
    S->>G: 検知と、前後の記録
    G->>C: 端末 A の検知
    C->>C: 端末 B の似た動きとつなげる（60 秒以内）
    C->>K: 端末 A の隔離を求める（確信度 95、最大の段階）
    K->>K: 決定表と 1 時間の上限を確認して署名する
    K-->>S: 隔離の命令（gateway を通す）
    S-->>C: 隔離した
    C->>H: インシデント 1 件。端末 B の隔離は承認待ち
    H->>K: 端末 B の隔離を承認する
```

**C. つながらない端末が戻ってくる**

```mermaid
sequenceDiagram
    participant S as sensor
    participant L as ローカルの保管
    participant G as device-gateway
    participant C as correlator

    Note over S: 出張で 20 時間つながらない
    S->>S: 端末内の規則で判定と停止を続ける
    S->>L: 記録をためる（72 時間か 500 MB）
    S->>G: つながる。検知を先に送る
    G-->>S: 送ってよい速さを返す
    S->>G: 記録を、許された速さで古い順に送る
    G->>C: 起きた時刻で並べ直す
    C->>C: 過去のインシデントを判定し直す
```

### 1.4 本家の仕様（確認したこと）

いずれも 2026-12-23 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 更新の 2 つの種類 | Sensor Content（センサーのリリースに含まれる。機械学習のモデルを含む）と、Rapid Response Content（動きの判定の設定。コードの変更なしに配る） | [Preliminary PIR](https://www.crowdstrike.com/blog/falcon-content-update-preliminary-post-incident-report/) |
| センサーの更新の選択 | 最新（N）、1 つ前（N-1）、2 つ前（N-2）を選べる | 同上 |
| 2024-07-19 の障害 | 04:09 UTC に配布、05:27 UTC に取り消し。Windows のセンサー 7.11 以降。Mac と Linux は影響なし | [Technical Details](https://www.crowdstrike.com/blog/falcon-update-for-windows-hosts-technical-details/) |
| 影響の台数 | Microsoft の推定で 850 万台、Windows の 1% 未満 | [Microsoft](https://blogs.microsoft.com/blog/2024/07/20/helping-our-customers-through-the-crowdstrike-outage/) |
| 原因 | 検証の仕組みの欠陥で、問題のある設定が通り、解釈器が範囲外を読んだ | Preliminary PIR |
| 項目の数の違い | 定義は 21、渡した入力は 20 | [Root Cause Analysis](https://crowdstrike.com/wp-content/uploads/2024/08/Channel-File-291-Incident-Root-Cause-Analysis-08.06.2024.pdf)（検索の要約で確認した。本文は**未検証**） |
| 示された対策 | 試験の追加、検証の追加、解釈器の誤りの扱い、段階的な配布、顧客が時期を選べること、外部のレビュー | Preliminary PIR。実施の状況は**未検証** |
| 対応する OS | Windows、macOS、Linux | [価格のページ](https://www.crowdstrike.com/en-us/pricing/) |
| 価格 | 端末 1 台 年 59.99〜184.99 ドルの 3 つの段階 | 同上 |
| 端末の隔離 | 本家のクラウドと、設定した IP アドレスのほかの通信を切る。状態は `normal`、`containment_pending`、`contained`、`lift_containment_pending` の 4 つ | [Hosts の API](https://developer.crowdstrike.com/api-reference/collections/hosts/) |
| 隔離時に残す宛先 | IP アドレスの範囲、DNS、FQDN を一覧で許せる | [Terraform の資料（許可リスト）](https://developer.crowdstrike.com/cac/terraform/provider/host-setup-and-management/resources/network-containment-allowlist-rule/) |
| 遠隔の操作（Real Time Response） | 読む、対応する、管理者の 3 つの段階。管理者の段階はスクリプトを動かせる | [RTR の資料](https://developer.crowdstrike.com/foundry/logic-capabilities/rtr-scripts/) |
| 検知設定の更新を顧客が選ぶ方法 | `ga`・`ea`（早く受ける）・`pause`（止める）を選べる。遅らせる幅は 0〜72 時間。特定のものに固定できる。`system_critical` は止められない | [Terraform の資料（更新のポリシー）](https://developer.crowdstrike.com/cac/terraform/provider/content-update-policy/resources/content-update-policy/) |
| 一度に隔離できる台数、つながらない時の解除、端末の自力の復旧、ローカルの保管 | 公開ページで確認できなかった | **未検証** |

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 対象の OS | Windows、macOS、Linux | S1 は Windows 11 と macOS | MVP の範囲 |
| ウイルス対策 | 自社の防御を持つ | OS のものと並べて使う | 小さく始める（[ADR-0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md)） |
| Windows のカーネル | カーネルの部分を持つ（2024 年の障害の説明による。現在の構成は**未検証**） | ドライバーを作らない | 誤りで OS を止めない（[ADR-0002](../decisions/0002-sensor-in-user-space-with-rust.md)） |
| 規則の配布 | 当時は一度に配った。段階的な配布は対策として示された | 緊急でも 6 つのリングを通し、正常稼働の報告で進む | [ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md) |
| センサーの選択 | N、N-1、N-2 | 最新か 1 つ前 | 古いものとの契約の組み合わせを減らす（ADR-0003、ADR-0004） |
| 顧客が選ぶ更新の時期 | 遅らせは最大 72 時間。止める・固定するも選べる | 遅らせは最大 48 時間。すべてのリングを通った後から数える。止める・固定するはない | 古い規則のまま残る端末を作らない（[ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md)、P6） |
| 遠隔の操作 | スクリプトを動かせる段階がある | 型の決まった命令だけ。自由なシェルなし | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md) |

## 2. 規模の段階

| 段階 | テナント | 端末 | イベント | 記録の量 | 構成 |
| --- | --- | --- | --- | --- | --- |
| S1（MVP） | 30 | 6 万（Windows 5 万、macOS 1 万） | 1 日 12 億件。平均 3 万件/秒（業務時間）、最大 9 万件/秒 | 1 日 600 GB（圧縮で約 75 GB） | 東京、DR は大阪 |
| S2 | 300 | 60 万 | 1 日 120 億件、最大 90 万件/秒 | 1 日 6 TB | 記録の保管をセルに分ける。Linux を追加する |
| S3 | 3,000 | 500 万 | 1 日 1,000 億件、最大 750 万件/秒 | 1 日 50 TB | 海外のリージョン（L3・L6） |

- 本システムの想定である。1 台 1 日 2 万件、1 件 500 バイト。6 万台で 12 億件、600 GB。
- 業務時間の 9 時間に 8 割が来ると置く。12 億 × 0.8 ÷ 32,400 秒 ≒ 3 万件/秒。最大は朝の起動の集中で 3 倍と置いた。
- 1 台の送る量は 1 日 10 MB、圧縮で約 1.3 MB。
- 30 日の記録は、圧縮で約 2.3 TB。索引を追加して約 3.5 TB。
- 規則のバンドルは最大 32 MiB。差分で配り、普段は 1 台 1 日 1 MB 以下と見込む。

### 2.1 費用モデル

```
端末 1 台の月の原価 =（受け口と処理 ＋ 記録の保管と検索 ＋ DB ＋ 配布 ＋ レピュテーションの供給
                    ＋ 検証の端末の部屋 ＋ 監視と DR）÷ 端末数
```

| 部品（S1） | 月の見込み（USD） | 備考 |
| --- | --- | --- |
| `device-gateway`、`event-processor`、`correlator`（Fargate） | 約 8,000 | 最大 9 万件/秒 |
| MSK | 約 4,000 | 3 つのブローカー、保持 72 時間 |
| 記録の保管と検索 | 約 6,000 | 3.5 TB と検索の計算 |
| Aurora（東京と大阪） | 約 4,000 | |
| CloudFront と配布 | 約 500 | |
| KMS と署名の境界 | 約 500 | |
| 監視、DR、ログ | 約 4,000 | |
| レピュテーションの供給 | 約 9,000 | 1 台 0.15 USD と置いた |
| 検証の端末（60 台の償却と置き場所） | 約 4,000 | |
| 合計 | 約 40,000（1 台 約 0.67 USD） | ±50%。単価は**未検証**。K10 の目標は 0.8 USD |

- 生成 AI の要約と、人の時間は含まない。
- 次も含まない。**額は分かっていない**：Microsoft Virus Initiative の会員と第三者の試験の費用（毎年）、監視用実機 8 台、検証の部屋の予備 6 台、大阪に常に置く小さな MSK。どれも K10 の余り（月 約 8,000 USD）を減らす。
- 最も大きいのは、レピュテーションの供給と、イベントの処理である。どちらも台数に比例する。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 操作の遅れ | プロセスの起動に加わる遅延 p99 10ms、ファイルを開く操作 p99 1ms | `win-platform-poc`、`mac-platform-poc` で確認する |
| NFR-002 | 端末の重大度 | CPU の平均 1% 以下、1 分の平均の p99 5% 以下。メモリ 200 MB 以下。送信 1 日 5 MB 以下 | 4 コアの標準端末 |
| NFR-003 | 端末の安定 | センサーが原因の OS の停止 0。センサーの異常終了 1 万台・日あたり 1 件以下 | [ADR-0002](../decisions/0002-sensor-in-user-space-with-rust.md) |
| NFR-004 | 悪い更新の広がり | 1% 以上の端末で起き、失敗の報告を残せる不具合は、R2（1%、600 台）までに止まる（見込み 約 98%）。最後の端末が適用してから停止まで 30 分以内 | まれな不具合の見込みは [content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.3 節。残りは NFR-005 で抑える |
| NFR-005 | 自力の復旧 | 悪い更新を受けた端末の 99.9% が、起動から 5 分以内に人の手なしで戻る | [ADR-0005](../decisions/0005-last-known-good-self-recovery.md)。macOS の本体のロールバックの測り方は P14 |
| NFR-006 | 検知の速さ | 端末の中 p99 1 秒。クラウド p95 60 秒（つながっている端末） | [ADR-0007](../decisions/0007-split-detection-between-sensor-and-cloud.md) |
| NFR-007 | 誤り | 自動の対応の誤り 1,000 台あたり月 1 件以下。警告の誤り 1,000 台あたり週 5 件以下 | 管理者の判定による |
| NFR-008 | 隔離 | つながっている端末の隔離と解除 p95 30 秒 | [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md) |
| NFR-009 | 対応の上限 | 上限を超えた自動隔離 0 | 同上 |
| NFR-010 | 記録 | 端末が送った数と保管した数の差 0.1% 以下（日ごと）。検索できるまで p95 2 分 | 送った数に、端末が自分で捨てた数を含めない。捨てた数は別に表示する（[ADR-0037](../decisions/0037-record-numbering-dedup-and-reconciliation.md)） |
| NFR-011 | 可用性 | 受け口 月間 99.95%、管理画面と命令 99.9%、検索 99.5% | 止まっても端末の保護は続く |
| NFR-012 | テナント分離 | 別のテナントの記録・命令が見えた・届いた件数 0 | [ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md) |
| NFR-013 | 命令の正しさ | 署名・テナント・端末・期限を確認できない命令の実行 0 | [ADR-0009](../decisions/0009-typed-signed-remote-commands.md) |
| NFR-014 | 個人データ | 集めない種類と、マスクするべき値が、端末の外に出た件数 0（合成の試験） | [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)。L1・L2 |
| NFR-015 | データの所在 | テナントの記録を日本国外に保存した件数 0 | L3 |
| NFR-016 | 復旧 | クラウドのリージョン障害で RTO 4 時間、RPO 5 分。記録は端末から再送する | infrastructure の領域 |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| センサー | Rust。核の crate は OS に触らない | メモリの誤りを減らす（ADR-0001） | OS なしでコアを試せる |
| Windows の層 | Windows endpoint security platform、Windows Filtering Platform の利用者側の API | カーネルの外（ADR-0002） | 層を薄くし、モデルに差し替えられる |
| macOS の層 | Endpoint Security、Network Extension | 同上 | 同上 |
| 規則 | 型のあるデータと `content-interp` | 止まらない（ADR-0003） | 規則の草案を合成のイベントですぐ試せる |
| 契約 | Protocol Buffers と `event-contract` | センサーとクラウドの食い違いを防ぐ | 契約の破りがコンパイルで分かる |
| クラウドの言語 | TypeScript（Hono＋Zod）。相関のコアは Rust | 他の題材と同じ | 同じツールで検証できる |
| 記録の流れ | MSK → S3 の列の形と索引 | [Datadog の題材](../../../datadog/docs/architecture/README.md)の形 | 試験の型を使い回せる |
| DB | Aurora PostgreSQL 18、FORCE RLS | 他の題材と同じ | テナントの取り違えを DB が落とす |
| 署名 | 規則・命令・配布マニフェストは AWS KMS（別のアカウント）。センサーの実行ファイルは、加えて OS の提供者の署名の仕組み（KMS の外） | 権限の境界（ADR-0001）。OS の決まり（[ADR-0072](../decisions/0072-dual-build-and-os-vendor-signing-chain.md)） | エージェントの資格情報では呼べない |
| 試験 | proptest、cargo-fuzz、`rollout-sim`・`power-cut-sim`・`behavior-sim`・`intel-sim`、実機の部屋、Playwright | [quality.md](../quality.md) | 本物の攻撃のツールなしで確認できる |
| IaC・監視・フラグ | Terraform、OpenTelemetry、AppConfig | 他の題材と同じ | 同上 |

## 5. 主な決定

どれも `proposed`。領域ごとの ADR は 7 節の範囲で起票し、一覧は [decisions/README.md](../decisions/README.md) にある。0001〜0073 のうち 0025・0030・0035・0040・0062・0065 は使っていない（7 節の範囲の空き。0074 も空き）。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | クラウドは共通の基盤、センサーと検知のコアは Rust、署名は別のアカウント |
| [0002](../decisions/0002-sensor-in-user-space-with-rust.md) | ユーザー空間で動かし、ドライバーを作らない |
| [0003](../decisions/0003-detection-content-as-typed-data.md) | 規則は型と上限のあるデータ。止まらない解釈器で読む |
| [0004](../decisions/0004-ring-rollout-with-positive-health.md) | 6 つのリングで広げ、正常稼働の報告で進む。緊急でも飛ばさない |
| [0005](../decisions/0005-last-known-good-self-recovery.md) | 試す前に印を書き、失敗したら前の正しい組に戻る |
| [0006](../decisions/0006-sensor-failure-decision-table.md) | 障害時のフェイルオープン・クローズは決定表。既定は通す |
| [0007](../decisions/0007-split-detection-between-sensor-and-cloud.md) | すぐ止めるものは端末、つなげるものはクラウド。規則は 3 つの段階で育てる |
| [0008](../decisions/0008-response-automation-and-blast-limits.md) | 対応は決定表。自動隔離に台数の上限 |
| [0009](../decisions/0009-typed-signed-remote-commands.md) | 遠隔の操作は、署名した型の決まった命令だけ |
| [0010](../decisions/0010-telemetry-minimization-and-retention.md) | 種類ごとに集めるものを決め、端末の中でマスクする |
| [0011](../decisions/0011-device-identity-and-tenant-isolation.md) | 端末ごとの鍵で身元とテナントを決める |
| [0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md) | OS のウイルス対策と並べる。レピュテーションは境界の後ろ |
| [0013](../decisions/0013-agent-boundaries-and-defensive-only.md) | AI は草案と要約だけ。攻撃の手引きを書かない |

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Netskope | 端末証明書（[ADR-0054](../../../netskope/docs/decisions/0054-device-certificate-lifecycle.md)）、`TenantContext`（[ADR-0060](../../../netskope/docs/decisions/0060-tenant-context-capability-type.md)）、バンドルの署名と連番（[ADR-0034](../../../netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)）、管理者の役割と監査（[ADR-0039](../../../netskope/docs/decisions/0039-admin-roles-publish-approval-and-audit-chain.md)）、SCIM（[ADR-0053](../../../netskope/docs/decisions/0053-scim-intake-and-identity-delta.md)）、サポートの権限（[ADR-0059](../../../netskope/docs/decisions/0059-support-access-to-tenant-logs.md)） |
| Datadog | 記録の取り込み（[ADR-0002](../../../datadog/docs/decisions/0002-intake-log-on-msk.md)）、保管と検索（[ADR-0005](../../../datadog/docs/decisions/0005-log-storage-columnar-with-bloom.md)）、保持の段（[ADR-0009](../../../datadog/docs/decisions/0009-retention-tiers-on-s3.md)） |
| VS Code | アプリの更新とロールバック（[ADR-0011](../../../vscode/docs/decisions/0011-app-update-and-rollback.md)）、少ない台数での判定（[ADR-0070](../../../vscode/docs/decisions/0070-rollout-judgement-with-small-samples.md)）、停止の報告を端末で減らす（[ADR-0079](../../../vscode/docs/decisions/0079-crash-reports-reduced-on-device.md)） |
| Coinbase | 承認と署名の境界（[ADR-0036](../../../coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md)） |
| App Store | 配った後のアプリを止める段階とロールバック（[ADR-0002](../../../app-store/docs/decisions/0002-stopping-apps-after-release.md)） |
| Browser Run | AI への指示の紛れ込み（[ADR-0010](../../../browser-run/docs/decisions/0010-prompt-injection-and-approval-gates.md)） |

## 6. リスクと未解決事項

- **Windows の仕組みを使えないかもしれない（最も大きいリスク）**：Windows endpoint security platform（WESP）に登録できるのは、最初のリリースでは Microsoft Virus Initiative（MVI）の会員だけである。条件に、市販の製品が実時間の防御を持つことと、12 か月以内の第三者の試験の認定がある。まだ製品のない会社が、OS のウイルス対策と並べて使う製品（[ADR-0012](../decisions/0012-coexist-with-os-antivirus-and-intel-boundary.md)）で満たせるかは分かっていない。**並べて使う方針と、会員の条件は、ぶつかるおそれがある。** 6 万台のうち 5 万台が、この条件にかかっている。
  - `mvi-and-signing-readiness` で、E2 のどの作業よりも先に応答を得る。回答がそろうまで E2 の spec を承認しない（[ADR-0017](../decisions/0017-windows-protected-service-and-membership.md)）。
  - 入れない、または遅れる時は、macOS を先に出し、Windows は条件がそろうまで待つ（P9。2026-12-23 に決めた）。**近道としてカーネルのドライバーを作らない。**
  - 出典（2026-12-23）：[WESP の入口](https://learn.microsoft.com/en-us/windows/win32/wesp/windows-endpoint-security-platform-portal)、[MVI の条件](https://learn.microsoft.com/en-us/defender-xdr/virus-initiative-criteria)。
- **OS の仕組みで足りない**：会員になれても、必要なイベントや停止ができないかもしれない。[API の概要](https://learn.microsoft.com/en-us/windows/win32/wesp/wesp-api-overview)には、センサーの応答を OS が待つ動作が出てこない（このページはプレビューと書かれている）。`win-platform-poc` で確認する。足りなければ、対象か機能を減らすか、ADR-0002 を見直す。
- **珍しい組み合わせでの停止**：0.1% の端末でだけ起きる不具合が R2 で止まるのは 12% で、多くは R3 で止まる（98%）。その時は最大 6,000 台に届いている。壊れるのは約 6 台で、自力の復旧で戻す。
- **普段の無応答率が分からない**：何も配らない時の率が 1% を大きく超えると、普段の経路が R2 の入口で止まり続ける。E5 の前に `rollout-baseline-poc` で測る。
- **配布の遅れと保護の速さの引き合い**：安全に配るほど、新しい攻撃への対策が遅れる。緊急の経路と、クラウドの相関で補う。
- **誤って止める**：業務のソフトを止めれば、攻撃と同じ被害になる。`observe` の段階、上限、除外で抑える。
- **除外が抜け穴になる**：顧客が広い除外を置くと、そこが見えなくなる。幅の上限と期限を付ける（detection-content の領域）。
- **画面の乗っ取り**：承認の 2 人の仕組みと、署名の境界の上限で被害を抑える。
- **署名の境界の乗っ取り**：最悪の事故である。鍵のローテーションと、センサーに持たせる 2 つ目の信頼のルートで備える（security の領域）。
- **守れない種類**：OS のカーネルまで乗っ取った攻撃、端末の外だけで進む攻撃（盗んだ資格情報でのクラウドの利用）、センサーの入っていない端末。

### 残る未解決事項（2026-12-23）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L9） | [intent.md](../intent.md) |
| K10（1 台 月 0.8 USD）の見直し（P37） | E4 の前の `sensor-cost-poc` で計算し直し、GA の前に PM が決める |
| Windows の会員と署名の条件 | E2 の最初の `mvi-and-signing-readiness` |
| Windows の仕組みのイベント・停止・守られたサービス | その後の `win-platform-poc` |
| macOS の権利と、通信の隔離 | E3 の前の `mac-platform-poc` |
| 1 台の重さと記録の量 | E4 の前の `sensor-cost-poc` |
| 普段の無応答率 | E5 の前の `rollout-baseline-poc` |
| レピュテーションの提供者 | E7 の前の `intel-provider-poc` |

## 7. 領域の文書

領域の文書は 16 本、ほかにデータモデルがある。ADR は、表の番号の範囲内で採番する。どれも Dev が書き、「レビュー」のロールが確認する。工程ごとの経緯は [design-log.md](design-log.md) にある。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [sensor-windows.md](sensor-windows.md) | Windows で使う仕組み、イベントの対応表、停止の期限、通信の遮断、守られたサービス、署名と会員、インストール | 0014–0017 | QA、セキュリティ | E2 |
| [sensor-macos.md](sensor-macos.md) | Endpoint Security と Network Extension、権利、許可と MDM、期限の扱い、インストール | 0018–0020 | QA、セキュリティ | E3 |
| [sensor-core-and-resilience.md](sensor-core-and-resilience.md) | プロセスの構成、`sensor-guard`、`trial` と `last_known_good`、`safe_mode`、リソースの上限、ローカルの保管、改ざんへの備え、障害の決定表（法務の L6） | 0021–0025 | QA、Ops | E4 |
| [detection-content.md](detection-content.md) | 規則の形式、`event-contract`、コンパイラ、`content-interp`、バンドル、除外、規則の段階、レピュテーションの一覧と提供者（法務の L3） | 0026–0030 | 検知担当、QA | E5、E7 |
| [content-and-sensor-rollout.md](content-and-sensor-rollout.md) | リングの割り当て、正常稼働の報告、統計の判定、停止とロールバック、緊急の経路、顧客の選択、更新の配布方法 | 0031–0035 | QA、Ops、PM | E5 |
| [telemetry-pipeline-and-search.md](telemetry-pipeline-and-search.md) | 受け口、契約の確認、重複、保管と索引、検索、保持、件数の照合、マスキング（法務の L2・L7） | 0036–0040 | QA、Ops、法務 | E6 |
| [cloud-detection-and-incidents.md](cloud-detection-and-incidents.md) | 相関、インシデントのまとめ方、遅れて届く記録、確信度と重大度、誤りの判定の取り込み、通知 | 0041–0044 | 検知担当、QA | E7 |
| [response-and-isolation.md](response-and-isolation.md) | 対応の決定表、上限、命令の形と署名、隔離と解除コード、ファイルの隔離と取得（法務の L4・L5・L9） | 0045–0049 | QA、セキュリティ、法務 | E8 |
| [admin-console-and-investigation.md](admin-console-and-investigation.md) | 画面、プロセスのツリー、時系列、承認、SIEM への書き出し、AI の要約、社員への通知（法務の L1・L3） | 0050–0053 | PM、QA | E9、E10 |
| [identity-and-device-enrollment.md](identity-and-device-enrollment.md) | IdP と SCIM、役割、再認証、端末の登録と証明書、複製、退役、`TenantContext` | 0054–0057 | セキュリティ、QA | E11 |
| [security.md](security.md) | 脅威モデル、画面と署名の境界の乗っ取り、鍵の一覧と入れ替え、サプライチェーン、運用者の権限、検体の置き場所 | 0058–0062 | セキュリティ | E1、E14 |
| [regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) | 労務のモニタリング、個人情報、越境、検体、照会、障害の責任の枠組み（L1〜L9）、`legal.*` の一覧 | 0063–0065 | 法務 | E12 |
| [observability.md](observability.md) | センサーとクラウドの計測、SLI、監視用端末とテナント、自分のサービスの監視 | 0066–0067 | Ops | E1、E14 |
| [capacity.md](capacity.md) | 負荷モデル（朝の起動、長い停止後の再送、規則の配布）、部品ごとの必要量、費用、負荷試験 | 0068 | Ops | E14 |
| [infrastructure.md](infrastructure.md) | AWS のアカウントとネットワーク、署名の境界、大阪の DR、段階を上げる基準、検証の端末の部屋 | 0069–0071 | Ops、セキュリティ | E1、E13 |
| [delivery.md](delivery.md) | CI/CD、再現できるビルド、OS の提供者の署名、クラウドのデプロイ、フラグ、規則の公開手順 | 0072–0074 | QA、Ops | E1、E5 |
| [data-model.md](data-model.md)・[data-model/](data-model/) | データモデルの正本。規約、表の一覧（本番 81、署名の境界 12、`watch`・`lab` 2）、全体の ER 図、主な流れ、横断的な不変条件、Aurora の外の置き場所 | なし（各領域の ADR を参照する） | セキュリティ、QA | すべて |

## 8. Epic

計画は [roadmap.md](../roadmap.md) にある。E1〜E14 が MVP（S1）。
