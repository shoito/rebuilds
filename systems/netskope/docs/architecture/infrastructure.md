# Infrastructure: Netskope

コントロールプレーンの AWS のアカウントとネットワーク、PoP と AWS の専用線、バンドル署名の境界のアカウント、大阪の DR、段階を上げる基準、海外の PoP の設計。全体像は [README.md](README.md) にある。土台は Coinbase の [infrastructure.md](../../../coinbase/docs/architecture/infrastructure.md) と Slack の [infrastructure.md](../../../slack/docs/architecture/infrastructure.md) で、この題材に固有の事情（自前の PoP と AWS の間の経路、バンドル署名の境界、データプレーンがコントロールプレーンに頼らないこと）だけを追加する。

| 対象 | 決定 |
| --- | --- |
| コントロールプレーンは AWS 東京、データプレーンは東京と大阪のコロケーション | [ADR-0001](../decisions/0001-platform-and-stack.md) |
| アカウント、バンドル署名の境界の基盤、PoP と AWS の専用線と予備の VPN | [ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md) |
| 大阪の小さな待機と、イベントの PoP からの再送 | [ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) |
| 海外の PoP の置き方（S2、`decide_after`） | [ADR-0076](../decisions/0076-overseas-pop-placement.md) |
| PoP のテナントのデータキーのラップの方法 | [ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md) |
| IaC（Terraform） | Slack の [ADR-0020](../../../slack/docs/decisions/0020-infrastructure-as-code-with-terraform.md) を引き継ぐ。PoP の機器は Ansible と宣言の構成（pop-and-network の領域） |

PoP の中の機器の構成、AS と IP のブロック、回線と peering、PoP と PoP の間の経路は pop-and-network の領域、台数と単価は capacity の領域、CI とデプロイは delivery の領域にある。

## 1. 範囲

この領域が持つもの：AWS のアカウントと SCP、コントロールプレーンの VPC とサブネット、入口（CloudFront、WAF）、PoP と AWS の専用線と予備の VPN、バンドル署名の境界のアカウントと `bundle-signer` の保存先、大阪の待機と DR の構成、環境、段階を上げる基準、海外の PoP の置き方の枠。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| PoP の機器、PoP の中のネットワーク、AS と IP のブロック、回線、peering、PoP の間の経路 | pop-and-network |
| HSM の構成と CA の鍵 | [tls-interception.md](tls-interception.md) |
| ログの取り込みと保管と検索の構成（MSK の区画、索引） | event-logs-alerts-and-siem（Datadog の引き継ぎ） |
| 台数、インスタンスの型、単価 | capacity |
| デプロイの方式、バンドルの公開手順 | delivery |
| SLI の計測とアラートの実装 | observability |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-004（可用性） | 管理画面 月間 99.9%、ログの検索 月間 99.5%。コントロールプレーンは東京の 3 つの AZ にまたがる |
| NFR-006（障害時の振る舞い） | コントロールプレーンと専用線の障害で、データプレーンのポリシーの適用が変わらない。PoP はコントロールプレーンに通信の 1 件ごとに問い合わせない |
| NFR-010（ログ） | PoP から検索できるまで p95 2 分。専用線の帯域と、障害からの追いつき |
| NFR-014（データの所在） | 東京と大阪の外のリージョンへの書き込みを SCP で止める |
| 復旧の目標 | コントロールプレーンのリージョン障害で RTO 4 時間・RPO 5 分（[runbooks/README.md](../runbooks/README.md) の 1 節） |
| 法務の L4・L6 | 海外の PoP（S2）の置き方の枠を持ち、結論を待つ（[ADR-0076](../decisions/0076-overseas-pop-placement.md)） |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| データプレーンの置き場所 | インラインの通信の処理（クラウドのファイアウォール、SWG、CASB、ZTNA）は自社の NewEdge に置く。経路、peering、データセンターの場所は自社で決める | [AWS の事例：Netskope](https://aws.amazon.com/solutions/case-studies/netskope-case-study/)（2026-12-21） |
| AWS に置くもの | 分析のデータ（S3 の Apache Iceberg の表、Redshift）、数百の EKS のクラスタ、MSK のイベントのフロー。NewEdge と AWS は Direct Connect と Transit Gateway でつなぐ | 同上 |
| ネットワークの大きさ | 125 以上のデータセンター、81 の地域 | 同上（[README.md](README.md) の 1.4 節のデータシートは 120 以上・80 以上） |
| 国内での処理 | 送信、処理、保管、後処理のメタデータを国内に閉じる構成（約 20 か国。日本は記事に挙がっていない） | [Help Net Security（2026-05-29）](https://www.helpnetsecurity.com/2026/05/29/netskope-newedge-network-enhancements/)（2026-12-21） |
| コントロールプレーン（管理画面、ポリシー）の置き場所、DR の目標、バンドルの署名の仕組み | 公式資料で確認できなかった | **未検証** |

本家と違う振る舞いを選んだものはない。データプレーンを自前の場所に、分析とイベントのフローを AWS に置く形は、本家の事例の形と同じ向きである。

## 4. 設計

### 4.1 アカウント

用途と鍵の境界で分ける。表の正本は [ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md) にある。

```mermaid
flowchart TB
    mgmt["management<br/>Organizations、SCP、Identity Center"]
    sec["security と log-archive"]
    shared["shared<br/>ECR、CI の起点、Grafana"]
    nonprod["dev、staging<br/>ローカルの PoP の組"]
    prod["prod<br/>コントロールプレーン（東京と大阪）"]
    sig["signing-prod<br/>バンドルの署名鍵と bundle-signer"]
    signp["signing-nonprod<br/>試験の署名鍵"]
    watch["watch<br/>監視用端末、監視用テナント<br/>主は大阪"]
    idn["identity<br/>端末の発行 CA の鍵"]
    pmg["pop-mgmt<br/>踏み台、SSH の CA、解錠"]

    mgmt --> sec
    mgmt --> shared
    mgmt --> nonprod
    mgmt --> prod
    mgmt --> sig
    mgmt --> signp
    mgmt --> watch
    mgmt --> idn
    mgmt --> pmg
    prod -->|"PrivateLink、署名の依頼だけ"| sig
```

- 人の権限は期限付きの割り当てだけ（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。`signing-prod` は署名の承認者だけが入れる。
- AI エージェントは `prod`・`signing-*`・`watch` と PoP の管理ネットワークに経路を持たない。`dev` で書き、`staging` は読むだけ（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- SCP：東京（ap-northeast-1）と大阪（ap-northeast-3）の外のリージョンでのリソースの作成と書き込みを、グローバルなサービスの必要な分を除いて禁止する（NFR-014）。

### 4.2 コントロールプレーンのネットワーク

`prod` の VPC は、東京の 3 つの AZ にまたがる。大阪にも同じ形の VPC を置き、平常時は Aurora のセカンダリとコピーだけが動く（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)）。

```mermaid
flowchart LR
    adm["テナントの管理者"]
    edge["CloudFront、WAF、ALB"]
    app["app<br/>Fargate（admin-api、policy-service、<br/>identity-sync、catalog-service、log-query）"]
    stream["stream<br/>MSK、log-processor、siem-export"]
    data[("data<br/>Aurora、S3")]
    tgw["Transit Gateway"]
    pops["PoP（専用線）"]
    ep["endpoint<br/>VPC エンドポイント、PrivateLink"]
    sig["signing-prod"]
    out["提供者の出口<br/>FQDN の許可リスト"]

    adm --> edge --> app
    app --> data
    stream --> data
    pops --> tgw
    tgw --> app
    tgw --> stream
    app --> ep --> sig
    app --> out
```

| 経路 | 宛先 | 入口・出口 | 備考 |
| --- | --- | --- | --- |
| 管理画面と API | `admin.<brand>.<domain>` | CloudFront → WAF → ALB | テナントごとのレート制限 |
| SCIM の受け口 | `scim.<brand>.<domain>` | 同上 | テナントの IdP から（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| PoP から（バンドルの取得、`pop-agent` の報告） | `policy-service` | Transit Gateway → 内部の ALB | 相互 TLS（PoP ごとの証明書） |
| PoP から（イベント） | MSK | Transit Gateway → MSK の内部の受け口 | 相互 TLS。`log-spool` が圧縮して送る |
| バンドルの署名 | `signing-prod` | PrivateLink | `policy-service`・`catalog-service` のロールだけ |
| 提供者（URL の分類の供給、ML の分類器） | 提供者の API | NAT と FQDN の許可リスト | url-categories-and-threat-protection の領域 |
| テナントの SIEM | テナントの受け口 | `siem-export` の NAT（固定の IP） | テナントが許可リストに入れられるよう、東京と大阪の IP を最初から公開する |

- `data` と `stream` のサブネットは、インターネットへの経路を持たない。
- PoP からコントロールプレーンへの通信は、Transit Gateway の経路表で `app` と `stream` の受け口にだけ届く。PoP から `data` には届かない。

### 4.3 PoP と AWS の経路

各 PoP から専用線を 2 本（10 Gbps ずつ、別の接続場所）、Direct Connect Gateway を経て、東京と大阪の Transit Gateway の両方へつなぐ。予備に、インターネットの上の Site-to-Site VPN を各 PoP から東京へ張る（[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)）。

| 状態 | 使う経路 | 流すもの |
| --- | --- | --- |
| 平常 | 専用線 2 本（東京へ） | すべて |
| 専用線の 1 本の障害 | 残る 1 本 | すべて（4.5 節のとおり 1 本で足りる） |
| 専用線の 2 本の障害 | 予備の VPN | イベント、バンドルの取得、`pop-agent` の報告。計測は間引く。「事後検査」のコピーは止め、障害時の決定表に従う |
| コントロールプレーンの大阪への切り替え | 専用線 2 本（大阪へ） | すべて。PoP の側の物理の経路は変えない |

- 予備の VPN へ移るのは BGP の経路の重みによる自動切り替え。戻りも自動。
- 経路の変更（BGP の設定、経路の重み）は Ops の 2 人の承認で適用する（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

### 4.4 バンドル署名の境界

バンドルの署名は `signing-prod` の `bundle-signer` だけが行う。署名前に何を確認するか（テナントのポリシーバンドルは管理者の再認証の応答と再翻訳の一致、カタログと分類と信頼リストのバンドルは本システムの 2 人の承認）と、連番と配布は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)（policy-model-and-engine の領域）が決める。この領域は保存先を持つ（[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md)）。

| 保存先 | 中身 |
| --- | --- |
| アカウント | `signing-prod`（本番）、`signing-nonprod`（試験）。入れるのは署名の承認者だけ |
| 経路 | `prod` の `policy-service`・`catalog-service`・`identity-sync` から PrivateLink の署名の依頼の API だけ |
| 署名鍵 | KMS の非対称鍵（ECDSA P-256）。バンドルの種類ごとに分ける（ポリシーと共通バンドル、ID の差分、`threat-fastpath`。[ADR-0070](../decisions/0070-key-inventory-and-rotation.md)）。東京を主、大阪にコピー（同じ鍵マテリアル）。使用の権限は `bundle-signer` のロールだけ |
| 境界内の表 | テナントごとの連番 `bundle_seq`、管理者の役割のコピー（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）。境界の中の DB に置き、大阪へコピーする。大阪で使い始めるときは、署名前に連番を 100 万進める（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)） |
| 記録 | 署名の記録を `log-archive` へ送る。毎週見直す（[runbooks/README.md](../runbooks/README.md) の定期作業） |

### 4.5 帯域の見積もり

専用線 1 本（10 Gbps）で、S1 の最大と障害からの追いつきを運べるかを見る。数値は [architecture/README.md](README.md) の 2 節の見込みから出す。

| 流れ（1 つの PoP がすべてを受けるとき） | 量 | 計算 |
| --- | --- | --- |
| イベント（業務時間の最大、圧縮前） | 約 560 Mbps | 7 万件/秒 × 1 KB × 8 |
| イベント（圧縮後） | 約 84 Mbps | 1 日 1 TB が 150 GB になる比（0.15）を適用した |
| バンドルのすべての取り直し（PoP の作り直し） | 約 1.9 GiB | 30 テナント × 64 MiB（バンドルの上限。[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。1 Gbps で約 16 秒 |
| 「事後検査」のコピー | 最大 1 Gbps を割り当てる | 量は dlp の領域で見積もる。割り当てを超えたコピーは送信を待たせる |
| 計測とトレース | 100 Mbps 以下 | observability の領域で見積もる |
| 合計（平常時の最大） | 約 1.2 Gbps | 専用線 1 本の約 12% |

- 平常時の最大でも専用線 1 本の 2 割に届かないので、1 本の障害でもフローは変わらない。予備の VPN（インターネット、1 Gbps の契約を置いた）でも、イベント（圧縮後 84 Mbps）とバンドルの取得は運べる。
- イベントは `log-spool` が圧縮して送る（event-logs-alerts-and-siem の領域で圧縮の方式を決める）。

### 4.6 大阪の DR

コントロールプレーンを大阪の小さな待機で再開する（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)）。手順の正本は [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)。

| もの | 大阪での持ち方 | RPO |
| --- | --- | --- |
| Aurora | Aurora Global Database のセカンダリ | 5 分以内 |
| 署名の境界の DB | 大阪へのレプリケーション。昇格後、署名前に連番を進める | コピーの遅れの分 |
| イベント（保管済み） | S3 のリージョンをまたぐコピー。遅れた分は PoP の `log-spool` から再送する | 0（PoP の 24 時間の中なら） |
| イベント（まだ S3 にないもの） | PoP の `log-spool` から再送する | 0（PoP の 24 時間の中なら） |
| バンドルの署名鍵、テナントのデータキー | KMS のコピーの鍵 | 0 |
| バンドル（公開済み）、コンテナの画像 | S3・ECR のコピー | 0 |
| Fargate のサービス | 0 台で定義しておく | — |

RTO 4 時間予算（本システムの値。訓練で測る）：

```mermaid
gantt
    title コントロールプレーンのリージョン障害から再開まで
    dateFormat HH:mm
    axisFormat %H:%M
    section 判断
    障害の確認と切り替えの判断 :d1, 00:00, 60m
    section 切り替え
    Aurora と境界の DB の昇格、連番を進める、ops の停止 :s1, after d1, 15m
    大阪の Fargate の台数を上げる :s2, after s1, 30m
    pop-agent と log-spool と管理画面の名前を大阪へ :s3, after s2, 15m
    section 再開
    バンドルの公開、SCIM、端末の登録を再開する :r1, after s3, 15m
    イベントの再送と索引の作り直し :r2, after s3, 90m
    検索と SIEM への書き出しを再開する :milestone, r3, after r2, 0m
```

- 判断の 60 分は、runbook の「障害が 1 時間を超える見込み」に合わせる。バンドル公開の再開まで 2 時間 15 分、検索の再開まで 3 時間 30 分で、30 分を余裕にする。
- この間、社員の通信には影響しない。PoP は最後のバンドルでポリシーの適用を続け、端末証明書は 7 日の有効期間内でつながり続ける（[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)）。
- 東京へ戻すのは、平日の昼に同じ手順で行う。

### 4.7 例：コントロールプレーンの 20 時間の停止からの追いつき

東京のリージョン障害で、コントロールプレーンが 20 時間止まった（判断の遅れで、大阪への切り替えをしなかった場合）。PoP は 2 つとも動き続けた。

| 項目 | 値 | 計算・根拠 |
| --- | --- | --- |
| `log-spool` にたまったイベント（2 つの PoP の合計） | 約 8.3 億件、圧縮後 約 125 GB | 1 日 10 億件・150 GB の 20 ÷ 24 |
| 捨てたイベント | 0 | 24 時間の中（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| 再送の帯域 | PoP ごとに 2 Gbps に絞る | 専用線 1 本の 20%。平常時のフロー（約 1.2 Gbps）と合わせて 1 本の 3 割強 |
| 送り終えるまで | 約 4.2 分 | 125 GB × 8 ÷（2 Gbps × 2 つの PoP）= 250 秒 |
| 取り込み側 | MSK と `log-processor` の速さで決まる | 取り込みの追いつきの速さは event-logs-alerts-and-siem の領域が決める |
| 欠落の照合 | PoP の書き込み数と保管数の差 0.01% 以下（NFR-010） | 時間のウィンドウごとに照らす |

- 20 時間は runbook の「PoP のローカルの保管が 20 時間分を超えたら、ログの欠落の見込みを顧客に通知するかを PM と決める」の境界に当たる。この場面では 24 時間に届く前に戻ったので、欠落は出ない。
- 再送の帯域を絞るのは、平常時のフロー（バンドルの通知と取得、計測）を遅らせないためである。

### 4.8 環境とデータ

| 環境 | アカウント | PoP | 署名 | データ |
| --- | --- | --- | --- | --- |
| local | — | ローカルの PoP の組（コンテナ、ソフトウェアの HSM のモデル） | 試験の鍵 | 生成 |
| dev | `dev` | 同上 | `signing-nonprod` | 生成 |
| staging | `staging` | 検証の PoP（本番と同じ機器の 1 組。HSM の検証の機） | `signing-nonprod` | 生成（S1 を縮めた比率）。負荷・障害注入・DR の訓練 |
| prod | `prod`、`signing-prod`、`watch` | 東京と大阪の PoP | `signing-prod` | 本番 |

- 本番の CA の鍵、顧客の通信、本家から取り出したデータを、本番の外に出さない（AGENTS.md）。
- 検証の PoP の置き場所（東京の PoP のラックの中か、別の場所か）は pop-and-network の領域が決める。

### 4.9 段階を上げる基準

次のどれかに当たり、戻らない見込みになったら、次の段階への移行を始める（目安は本システムの値。PoP の機器の手配に数か月かかるので、上限の手前で始める。[ADR-0001](../decisions/0001-platform-and-stack.md)）。

| 指標 | S1 → S2 を始める目安 | S2 → S3 を始める目安 |
| --- | --- | --- |
| テナント | 24（S1 の 80%） | 240 |
| 保護する利用者 | 4 万 | 40 万 |
| 1 つの PoP の最大の流量 | 15 Gbps（S1 の 25 Gbps の 60%）を 2 週続けて超える | PoP の数あたりで同じ比 |
| HTTP のトランザクションの最大 | 4.2 万件/秒 | 42 万件/秒 |
| リーフ証明書の作成（HSM の署名）の最大 | 300 件/秒（500 件/秒の 60%） | 同じ比 |
| 専用線の 1 本の使用率（最大の 5 分） | 40% | 40%（本数を増やしてから） |
| Aurora の writer の CPU（最大の p95） | 60% | 60%（分け方を見直してから） |
| 海外の事務所の社員の割合 | 10% を超え、遅れの苦情が続く | — |

- S2 で行うこと：国内の PoP を 4 つにし、海外の PoP を追加する（[ADR-0076](../decisions/0076-overseas-pop-placement.md)、法務の L4・L6）、大きなテナントの専用の組（[tenant-isolation.md](tenant-isolation.md) の 4.8 節）、専用線の本数を増やす、大阪の Aurora のセカンダリを writer と同じ大きさにする。
- S3 で見直すこと：エニーキャストの入口（pop-and-network の領域）、ログの保管のセル（[Datadog の ADR-0003](../../../datadog/docs/decisions/0003-tenancy-cells-and-isolation.md)）、コントロールプレーンの地域ごとの分け（[ADR-0076](../decisions/0076-overseas-pop-placement.md) の 2 の案）。それぞれ段階を上げる時に ADR を書く。

### 4.10 海外の PoP（S2）

[ADR-0076](../decisions/0076-overseas-pop-placement.md) は `decide_after`（S2 の手配を始めるとき）で、推奨の形だけを書いている。

- 海外の PoP も日本のコントロールプレーンに従える。バンドルと署名鍵は日本と同じ。
- テナントは、海外の PoP の利用を国ごとに有効にする（既定は無効）。テナントの CA の鍵は、有効にした国の PoP の HSM へだけコピーする（法務の L6）。
- イベントは日本へ送って置く（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。海外の PoP のローカルの 24 時間の保管と、「事後検査」のコピーの扱いは法務の L4 に従う。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 専用線の 1 本 | BGP のセッションの断、回線の計測 | 残る 1 本で全量 | 回線の事業者の修理 |
| 専用線の 2 本 | 同上 | 予備の VPN でイベントとバンドルの取得。「事後検査」のコピーは止め、障害時の決定表に従う | 同上。VPN の使用が 4 時間を超えたら Ops の責任者に上げる |
| 専用線と VPN の両方 | `pop-agent` の報告の途絶、`watch` のハートビート | データプレーンは最後のバンドルでポリシーの適用を続ける。イベントは `log-spool` にためる（24 時間） | 経路の回復後に再送する（4.7 節） |
| 東京の 1 つの AZ | AWS の Health Dashboard、ALB の健康の検査 | 残る 2 つの AZ で動く。Aurora は別の AZ へ切り替わる | 自動 |
| 東京リージョン | 同上、`watch`（主は大阪） | データプレーンは影響なし。1 時間を超える見込みで大阪へ切り替える | [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)、4.6 節 |
| `bundle-signer` の停止 | 署名の失敗率 | 新しいバンドルを公開できない。PoP は前のバンドルで動き続ける（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)） | `bundle-signer` の再起動。大阪の `bundle-signer` へ切り替え（最初の署名前に、連番を 100 万進める。[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md)） |
| KMS の東京の障害 | 署名とデータキーの操作失敗 | バンドルの公開が止まる。PoP は HSM でラップしたデータキーで動き続ける（[ADR-0062](../decisions/0062-pop-tenant-data-keys-dual-wrap.md)） | 大阪の複製の鍵を使う |

## 6. 上限

| 項目 | 既定（S1） | 根拠 |
| --- | --- | --- |
| 専用線 | PoP ごとに 10 Gbps × 2 本 | [architecture/README.md](README.md) の 2.1 節、[ADR-0074](../decisions/0074-aws-accounts-network-and-direct-connect.md) |
| 予備の VPN | PoP ごとに 1 Gbps の契約（インターネット） | この文書（本システムの値） |
| 再送の帯域 | PoP ごとに 2 Gbps | 4.7 節 |
| 「事後検査」のコピーの割り当て | PoP ごとに 1 Gbps | 4.5 節 |
| RTO・RPO（コントロールプレーンのリージョン） | 4 時間・5 分 | [runbooks/README.md](../runbooks/README.md) の 1 節 |
| リージョン | 東京と大阪だけ（SCP） | NFR-014 |

## 7. セキュリティ

- **バンドルの署名鍵**：`signing-prod` に分け、`prod` からは署名の依頼の API だけ。署名前の確認は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) に従い、`prod` が乗っ取られてもテナントの IdP の応答なしにはテナントのバンドルを署名させられない（4.4 節）。
- **PoP からコントロールプレーンへの入り込み**：Transit Gateway の経路表で、PoP から `app` と `stream` の受け口にだけ届く。PoP の証明書での相互 TLS。
- **データの所在**：SCP で東京と大阪の外への書き込みを止める。提供者への送信は FQDN の許可リストと、テナントの設定（既定はハッシュだけ。[ADR-0009](../decisions/0009-inspection-engines-boundary.md)）。
- **エージェントの経路**：`prod`・`signing-*`・`watch`・PoP の管理ネットワークにエージェントの資格情報を入れない。IAM の検査を CI に置く（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- **ネットワークの変更**：BGP と経路の重みの変更は Ops の 2 人の承認。エージェントは差分の草案だけ。

## 8. テスト

- DR の訓練（半年ごと）：4.6 節の手順を `staging` と本番の予定の作業で行い、RTO と RPO を測る。イベントの再送で欠けと重複（ID で除けないもの）が 0。
- 障害注入（`staging`）：専用線を 1 本ずつ、次に 2 本とも切り、予備の VPN への切り替えと、イベントとバンドル取得の継続を確認する。専用線と VPN の両方を切り、データプレーンのポリシーの適用が変わらないこと（NFR-006、[quality.md](../quality.md) の 2.2.1 節 A）。
- 異常系のテスト：`policy-service`・`catalog-service` の外の役割から、署名の依頼の API に届かない。確認の中身の異常系のテストは policy-model-and-engine の領域（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）。
- IAM と SCP の検査（CI）：エージェントと `prod` のロールに `signing-prod` の鍵の使用権限がない。東京と大阪の外でのリソースの作成が拒否される。
- 帯域：負荷試験（[quality.md](../quality.md) の 2.2.1 節 H）の間、専用線の使用率を測り、4.5 節の見積もりと比べる。

## 9. Story の候補

| Story | 内容 | ADR |
| --- | --- | --- |
| `aws-accounts-and-network` | 4.1 節のアカウント、SCP、4.2 節のネットワーク | 0074 |
| `bundle-signing-boundary` | `signing-prod` のアカウント、PrivateLink の経路、KMS の署名鍵と大阪の複製、署名の記録の `log-archive` への送信（確認の中身は E6 の `bundle-signer-tenant-policy`） | 0074、0034 |
| `direct-connect` | 各 PoP の専用線 2 本、Direct Connect Gateway、東京と大阪の Transit Gateway | 0074 |
| `backup-vpn` | 各 PoP の予備の VPN、BGP の経路の重み、間引きの設定 | 0074 |
| `control-plane-dr` | 大阪の小さな待機、Aurora Global Database、KMS と ECR と S3 のコピー、0 台の Fargate、連番を進める手順、PoP が知る無効化の受け取り、管理者の確認画面 | 0075 |
| `log-spool-resend` | `log-spool` の 24 時間の保管、件数の記録と大阪の S3 の数の比較、足りないウィンドウの再送、帯域の上限 | 0075 |
| `dr-drill` | 半年ごとの訓練、RTO・RPO の計測 | 0075 |

roadmap の E1 の `aws-accounts-and-network`・`bundle-signing-boundary`、E2 の `direct-connect`、E14 の `control-plane-dr`、E16 の `dr-drill` に対応し、`backup-vpn`・`log-spool-resend` を追加する。

## 10. 未解決の問い

| 問い | いつ・どう決めるか |
| --- | --- |
| [ADR-0013](../decisions/0013-agent-boundaries.md) の 34 行目は、本番のポリシーバンドルの署名を「2 人の人の承認でだけ」とし、NFR-003（公開から適用まで p99 60 秒）・[ADR-0006](../decisions/0006-policy-model-and-compilation.md) の 54 行目（`policy-service` の署名鍵で署名）と読み方が分かれる。テナントのポリシーバンドルの確認は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) が決め、この領域はそれに従う | 統合で ADR-0013 と ADR-0006 の文言を ADR-0034 に揃えた（2026-12-21、[design-log.md](design-log.md)）。2026-12-23 に、この解釈に決めた（DOC-044） |
| 予備の VPN の契約の帯域、専用線の単価 | `pop-cost-poc`（E2） |
| 「事後検査」のコピーの量 | dlp の領域の見積もり |
| 取り込み側の追いつきの速さ（MSK、`log-processor`） | event-logs-alerts-and-siem の領域 |
| 検証の PoP の置き場所 | pop-and-network の領域 |
| 本家のコントロールプレーンの置き場所と DR の目標 | 公式資料で確認できなかった（**未検証**） |

## 11. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.1 節 A に、専用線の 1 本・2 本・予備の VPN を含む全経路の停止の障害注入を追加する。
- IAM（エージェントと `prod` のロールに `signing-prod` の権限がない）と SCP の検査を CI のゲートにする。

### runbooks

- [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) の「対処」に、4.6 節の順序（`ops.*` で公開を止めたまま台数を上げる、`bundle-signer` の大阪への切り替え、イベントの再送開始の位置確認）と、RTO の予算の表を追加する。専用線は「大阪の PoP から大阪リージョン」ではなく、両方の PoP の専用線から大阪の Transit Gateway へ届く形（4.3 節）に直す。
- 専用線の障害の対応（1 本、2 本、予備の VPN の使用が 4 時間を超えたとき）を新しい runbook の候補にする（`direct-connect-outage.md`）。
- [runbooks/README.md](../runbooks/README.md) のアラートに、予備の VPN への切り替え、署名の失敗率、`log-spool` の再送の遅れを追加する。

### data-model

| 表・置き場所 | 主な列 |
| --- | --- |
| Aurora `log_ingest_positions` | `pop_id`、時間のウィンドウ、S3 に書き終えた最後のイベントの位置、`updated_at` |
| `log-archive` 署名の記録（データモデルでは署名の境界の `bundle_signing_records` のコピー。[data-model.md](data-model.md) の 7 節の N5） | `bundle_id`（コンテンツハッシュ）、種類（ポリシー・カタログ・分類・信頼リスト）、`tenant_id`（ポリシーだけ）、`bundle_seq`、署名鍵の ID、`signed_at`（表の正本は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) の側） |

## 未決の問い（intent へ）

- なし（海外の PoP の論点は既存の法務の L4・L6 と PM の P6 で扱う）。
