# Infrastructure: Browser Run

AWS のアカウントとネットワーク、ベアメタルのホストの入れ替え、環境、大阪の備え、Terraform の設計。全体像は [README.md](README.md) にある。コントロールプレーンの土台（VPC の形、Fargate、Aurora、Terraform の置き方）は [Slack の infrastructure.md](../../../slack/docs/architecture/infrastructure.md) と [Slack の ADR-0020](../../../slack/docs/decisions/0020-infrastructure-as-code-with-terraform.md) を引き継ぎ、ここには、この題材に固有のことだけを書く。固有なのは、**信頼できないコードを動かす台を、自分のネットワークの隣に置く**ことである。

| 決定 | ADR |
| --- | --- |
| コントロールプレーンは共通の基盤、ブラウザは東京のベアメタル | [ADR-0001](../decisions/0001-platform-and-stack.md) |
| ホストを別のアカウントに置き、信頼する側からだけつなぐ | [ADR-0093](../decisions/0093-accounts-and-one-way-network.md) |
| ホストは先に追加してから空け、参加の検査に通ったものだけに貸す | [ADR-0094](../decisions/0094-host-replacement-with-surge-and-join-checks.md) |
| 大阪には台帳と鍵とイメージをコピーし、勝手に戻さない | [ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md) |

## 1. 範囲

この領域が持つもの：アカウントと組織の規則、VPC と経路、公開の入り口、ホストの起動・参加・入れ替え・消去、`egress-proxy` のサーバーの作り方、容量の予約、環境、大阪の備えと戻し方、Terraform の分け方。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| VM のネットワークの規則、jailer、ホストの OS の設定、証明書と隔離の仕組み | [isolation.md](isolation.md) |
| 何台必要か、ウォームプールの数、どのホストに置くか | [pool-and-capacity.md](pool-and-capacity.md) |
| 失われたホストの判断、drain の通知と期限 | [session-lifecycle.md](session-lifecycle.md) |
| Chromium の取り込み、ゲストのイメージの中身と署名、緊急修正の判断 | [browser-supply-and-patching.md](browser-supply-and-patching.md) |
| `egress-proxy` の判定、送信元 IP の使い分け | [egress-control.md](egress-control.md) |
| 保管庫の中の作り | [secrets.md](secrets.md) |
| 段階の合否、監視、CI のゲート | [observability-and-release.md](observability-and-release.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-006、NFR-007 | ホストから内部へ届く経路を、ネットワークの構成で 2 つに限る |
| NFR-009 | 緊急修正で、段階の入れ替えを 8 時間以内に終える |
| NFR-015 | コントロールプレーンが止まっても、ホストと中継は動き続ける |
| NFR-016 | AZ の停止から 5 分。東京の停止で、台帳と設定の RPO 5 分 |
| NFR-018 | リソースとデータを東京と大阪の外に置かない |

| ID | 要件 |
| --- | --- |
| REQ-INF-001 | `browser-prod` から始まる通信は、`fleet-api` と `egress-proxy` の 2 つだけ |
| REQ-INF-002 | ホストのインスタンスの役割は、権限を持たない |
| REQ-INF-003 | 参加の検査に通っていないホストに、1 件も貸さない |
| REQ-INF-004 | 計画した入れ替えで、受け入れるホストが 15 台を下回らない |
| REQ-INF-005 | 主の地域は 1 つ。古い主からの命令をホストが拒否する |

## 3. 本家の仕様と、AWS の制約（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 確認したこと | 出典 |
| --- | --- | --- |
| 本家の置き場所 | コンテナの上の、ブラウザのウォームプールを地域ごとに持つ | [本家のブログ](https://blog.cloudflare.com/browser-run-containers/) |
| 本家の保守 | 保守とリリースで、セッションが閉じることがある | [Close reasons](https://developers.cloudflare.com/browser-run/reference/browser-close-reasons/) |
| 本家のサーバーの入れ替えの方法、災害の目標 | 公開文書に見つからなかった | **未検証** |
| `m7i.metal-24xl` | 384 GiB、物理 48 コア、ネットワーク 37.5 Gbps。ローカルの SSD はなく、EBS だけ | [AWS の文書](https://docs.aws.amazon.com/ec2/latest/instancetypes/gp.html) |
| ベアメタルの起動 | `running` からネットワークで使えるまで、20 分以上かかることがある | [AWS の文書](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-nitro-instances.html) |
| その場の作り直し | ルートのディスクの入れ替えは、Mac を除くベアメタルでは使えない | [AWS の文書](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/replace-root.html) |
| 大阪の価格 | `m7i.metal-24xl` は東京と同じ 6.250 USD/時。`m8i` のベアメタルは、大阪の価格の一覧に見つからない | AWS の価格の公開データ（2026-12-22 公開） |
| 必要な数を確保できるか | 東京でも大阪でも、分からない | **未検証** |

## 4. アカウントとネットワーク

### 4.1 アカウント

境界は 3 本ある：ホスト、送信、シークレット。それぞれを別のアカウントにする。中身の表は ADR-0093 が正本である。

```mermaid
flowchart LR
  user["借り手、見る人"]
  site["外部のサイト"]
  subgraph prod["prod"]
    pub["公開の入り口"]
    cp["コントロールプレーン<br/>session-service、fleet-api"]
    rel["中継の面<br/>cdp-gateway、live-view"]
    tel["計測の収集"]
    data[("Aurora、S3、SQS")]
  end
  vault["vault-prod<br/>secret-vault、bot-signer"]
  bp["browser-prod<br/>ホスト 15 台"]
  eg["egress-prod<br/>egress-proxy"]
  watch["watch（大阪）"]
  user --> pub
  pub --> cp
  pub --> rel
  cp --> data
  rel --> vault
  cp -->|"割り当て、閉じる"| bp
  rel -->|"CDP、画面"| bp
  tel -->|"指標を読みに行く"| bp
  bp -->|"報告（PrivateLink）"| cp
  bp --> eg
  cp -->|"robots.txt"| eg
  eg --> site
  cp -->|"シークレットの登録と、終わりの知らせ"| vault
  watch -->|"公開の入り口だけ"| pub
```

矢印は、通信を**始める**側から引いた。`browser-prod` から出る矢印が 2 本だけであることが、この図の要点である。

### 4.2 経路の表

| 経路 | 相手の確認 | 量の見込み（S1） |
| --- | --- | --- |
| 公開の入り口 → `api` | TLS、WAF、API キー | 貸し出しの最大は毎秒 72 件 |
| 公開の入り口 → `cdp-gateway` | TCP の負荷分散。TLS は `cdp-gateway` が終える | 接続 1,000 前後 |
| 公開の入り口 → `live-view` | 別のドメイン（[ADR-0008](../decisions/0008-live-view-and-control-lock.md)） | ベータで測る |
| `session-service`・`cdp-gateway`・ファイルの部品 → ホスト | 相互 TLS。相手の証明書の役割で、使える命令を分ける | CDP の接続は 1,250 前後 |
| ホスト → `fleet-api` | 相互 TLS。証明書は 24 時間（[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)） | 1 台で最大、毎秒 4 件（[ADR-0027](../decisions/0027-fleet-api-direction-and-host-loss.md) の補充の報告）と、10 秒ごとの報告 |
| ホスト → `egress-proxy` | どのセッションかを `host-agent` が付ける（[ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md)） | 平均 約 1.5 Gbps（VM 1 つ 1 Mbps の仮定。`microvm-density-poc` で測る） |
| `cdp-gateway` → `vault-prod`（`secret-vault`・`bot-signer`） | PrivateLink、相互 TLS | 差し込みと、署名 毎秒 175 件（[crawler.md](crawler.md)） |
| `session-service` → `vault-prod`（`secret-vault` の登録エンドポイント） | PrivateLink、相互 TLS。`session-service` のロールだけ | シークレットを宣言したセッションの作成・終わり・方針を狭めた時（[ADR-0060](../decisions/0060-secret-vault-double-check-and-value-path.md)） |
| 管理者のブラウザ → `secret-vault` の登録画面 | 公開の入り口。サインインと再認証 | わずか |
| `recording-writer` → `egress-prod` の接続記録のバケット | 読むだけの権限。ネットワークの経路ではなく、S3 の方針で許す | バッチごと（[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md)） |
| `job-service` → 抽出のモデルの提供者 | `prod` の送信のプロキシ。提供者のホストだけを許す。VM と `egress-proxy` は通らない | 抽出のリクエストだけ（[ADR-0047](../decisions/0047-extraction-without-tools-and-with-evidence.md)） |
| 拒否するホストの証明書とセッション、全体の禁止リスト → `egress-proxy`・`cdp-gateway`・`fleet-api` | 署名した一覧を、受ける側が取りに行く | 証明書とセッションは 5 秒以内、禁止は 10 分以内 |
| `egress-proxy` → 外 | — | 同上。パブリック IP を台に直接付け、NAT を挟まない |

- `cdp-gateway` の前の負荷分散は、使われない接続を既定の 350 秒で切る（[NLB の文書](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-listeners.html)、確認日 2026-12-23）。人の応答を待つ間も接続を残すため、`cdp-gateway` は 10 秒ごとに ping を送る（[cdp-gateway.md](cdp-gateway.md)）。
- `file-scanner` と `extract-worker` は、`prod` の、外への経路のないサブネットのタスクで動かす。タスクは待たせておき、1 件ごとに、ネットワーク名前空間も権限も持たない新しいプロセスを作って捨てる。タスクロールに AWS の権限を付けない。入力と出力は、呼び出した部品（`file-service`・`job-service`）が渡し、結果を受け取る。
- 登録可能なドメインは 5 つ持つ：製品、ライブビュー、記録の再生、ファイルの取り出し、名乗りの説明と署名の一覧。どれも別の Cookie の範囲にする。
- ホストから S3 などへの経路を作らない。ファイル、記録、ログは、`prod` の側が取りに行くか、`fleet-api` に載せる。

### 4.3 AZ の配置

| もの | AZ ごと | AZ を 1 つ失ったとき |
| --- | --- | --- |
| ホスト | 5 台（750 の枠） | 10 台（1,500）。壊している途中の VM も数えると 1,522 が必要なので、足りない分はクロールを待たせて受ける（[ADR-0022](../decisions/0022-count-destroying-vms-in-capacity.md)） |
| `egress-proxy` | 2 台の EC2（合計 6 台。[ADR-0053](../decisions/0053-egress-ip-pools-and-affinity.md)） | 残りの 4 台で、ピークのすべてを受けられる大きさにする |
| `cdp-gateway`・`live-view` | 2 以上 | 接続が切れ、再接続する |
| コントロールプレーン（Fargate） | 均等 | 増やして補う |
| Aurora | 書き込み 1、読み取り 2 を 3 つの AZ に | 別の AZ に切り替わる |

`egress-proxy` は、OS の利用者ごとのファイアウォールが必要なので EC2 に置く（[ADR-0051](../decisions/0051-egress-proxy-process-split-and-resolver.md)）。サーバーは、読み取り専用イメージから作り、手で直さない。IP を台から離して持ち、入れ替えのときは新しいサーバーに付け替える。公開した一覧が変わらないようにするためである。

## 5. ホストの一生

### 5.1 ホストのステートマシン

遷移の要約。状態の名前の正本はこの図で、[isolation.md](isolation.md) と [pool-and-capacity.md](pool-and-capacity.md) もこの名前を使う。失われたかの判断は、[session-lifecycle.md](session-lifecycle.md) の決定表（DT-SES-002）が正本である。

```mermaid
stateDiagram-v2
  [*] --> joining : fleet-api に参加した
  joining --> accepting : 検査の 5 つに通った
  joining --> gone : 30 分で通らない
  accepting --> draining : 入れ替え、7 日、当番の操作、外すと決めた
  accepting --> suspect : 報告が 30 秒ない
  draining --> suspect : 報告が 30 秒ない
  suspect --> accepting : 失われていない
  suspect --> draining : 失われていない（空けている途中か、外すと決めた）
  suspect --> quarantined : 失われたと決めた
  accepting --> quarantined : 侵害の疑い
  draining --> quarantined : 侵害の疑い
  draining --> gone : 空になり、消した
  quarantined --> gone : 調査を終え、消した
  gone --> [*]
```

- `accepting` のホストだけが、新しい貸し出しを受ける。
- `stuck` が 3 回続いた、起動の失敗が 5 回続いた、名前空間や規則が決まりと違う、のどれかで「外す」と決めたら、`draining` にする。`accepting` には戻さない。
- `suspect` の間に外すと決めたら、`drain_deadline` だけを書く。報告が戻ったとき、`drain_deadline` があれば `draining`、なければ `accepting` へ進む。
- 起動してから 60 分たっても参加しないサーバーは、台帳に行がないまま消す。
- `quarantined` は一方通行である。`fleet-api`・`egress-proxy`・`cdp-gateway` がそのホストの証明書を拒否して、開いている接続も切り、ネットワークの規則もすべてを止める（[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)）。
- 故障で隔離したホストは、記録を取って自動で消す。侵害の疑いのものは、動かしたままメモリとディスクのコピーを取り、`security` の隔離した場所に移すまで、止めも消しもしない。EC2 を止めるとメモリの中身がなくなるからである。消すのは人だけが行う（[vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md)）。
- 参加の検査の中身は ADR-0094。

> 2026-12-24 の注記：「外す」の 2 つの項目を足した。前は「貸し出しから外す」としか書いていなかった。それを `suspect` で表すと、次の報告が届いただけで `accepting` に戻り、規則の食い違ったホストが、また貸し出された（使い捨てのモデルで確認した）。

### 5.2 入れ替えの判断（DT-INF-001）

この表が正本である。「受け入れ」は、`accepting` の台数。上から見て、最初に当たった行を使う。

| 行 | 場面 | 受け入れ | 追加するサーバーを確保できた | すること | 決める人 |
| --- | --- | --- | --- | --- | --- |
| I01 | 参加の検査が 2 台続けて落ちた | — | — | すべての入れ替えを止める | 当番 |
| I02 | AZ の停止 | — | — | 残りの AZ に追加する。入れ替えは止める | 自動。Ops に通知する |
| I03 | 普段 | 15 未満 | — | 追加するだけ。空けない | 自動 |
| I04 | 普段 | 15 以上 | はい | 追加し、検査し、同じ AZ の古いサーバーを空ける | 自動 |
| I05 | 普段 | 15 以上 | いいえ | 別の AZ で追加する。だめなら 6 時間後にやり直す | 自動。3 回で当番 |
| I06 | 緊急 | 15 未満 | — | 追加する。先に空けるかは IC | IC |
| I07 | 緊急 | 15 以上 | はい | AZ ごとに 2 台ずつ足し、30 分の予告で空ける | IC の開始後は自動 |
| I08 | 緊急 | 15 以上 | いいえ | 先に空けるか、新しい貸し出しを絞るかを選ぶ | IC |

- 7 日を過ぎたサーバーが残ったら通知する。10 日を過ぎたら SEV3 にする。
- I08 で AZ ごとに 1 台を先に空けると、受け入れは 12 台（1,800）になる。ピークは受けられるが、そこで AZ を失うと 8 台（1,200）になり、足りない。

### 5.3 例：悪用されている欠陥の修正を 8 時間で行き渡らせる

[ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md) の内訳の、12〜20 時間の段階である。カナリアの 1 台は、AZ-a で先に入れ替わっているので、AZ-a は残り 4 台、ほかは 5 台。1 周は、追加する 40 分、予告 30 分、消す 10 分の 80 分である。

```mermaid
gantt
  title 緊急の入れ替え（公開から 12 時間後を 00:00 とする）
  dateFormat HH:mm
  axisFormat %H:%M
  section AZ-a（4 台）
  2 台 :a1, 00:00, 80m
  2 台 :a2, after a1, 80m
  section AZ-b（5 台）
  2 台 :b1, 01:00, 80m
  2 台 :b2, after b1, 80m
  1 台 :b3, after b2, 80m
  section AZ-c（5 台）
  2 台 :c1, 02:00, 80m
  2 台 :c2, after c1, 80m
  1 台 :c3, after c2, 80m
  section 余り
  8 時間の枠までの余り :m, 06:00, 120m
```

- 1 時間ずらすのは、悪いイメージが 3 つの AZ に同時に広がらないようにするためである。
- 追加するサーバーは、同時に最大 6 台。どの時点でも、受け入れは 15 台を下回らない。
- 40 分は「20 分以上」という AWS の説明に、参加の検査と余りを追加した仮定である。四半期の訓練で測る。60 分かかると全部で 7 時間になり、余りは 1 時間に減る。

### 5.4 費用への影響

- 普段の入れ替えでは、1 台につき最長 6 時間 50 分、新旧が重なる。15 台で週に約 100 台・時間、いつもの 2,520 台・時間の約 4% である。月に最大で約 2,800 USD になる。
- ホストの EBS は、1 台 600 GiB（[ADR-0014](../decisions/0014-vm-devices-and-scratch-disk.md)）。
- gp3 を 1 GB・月 0.096 USD と置くと、15 台で月に約 864 USD。
- どちらも、[README.md](README.md) の 2.1 節の「その他」10,000 USD（仮定）の内訳に入れてある。残りは約 6,300 USD で、足りるかは `microvm-density-poc` の後に確認する。
- 容量の予約は 15 台分だけにする。予約は、使っても使わなくても同じ料金なので、動いている 15 台の分は増えない。長期の契約の割引も、同じ PoC の後に決める。

## 6. 環境

| 環境 | ホスト | ネットワーク | データ |
| --- | --- | --- | --- |
| 手元 | Linux は KVM を直接使う。Mac は `dev` のサーバーを使う | モデルの `egress-proxy` | 合成 |
| `dev` | 入れ子の仮想化の EC2（ADR-0001） | 本番と同じ規則を縮めた形 | 合成 |
| CI | 入れ子の仮想化の EC2。1 回で捨てる | 外へ出られない | 合成 |
| `staging` | 普段は入れ子の 3 台。負荷試験と、ホストのイメージの検査の間だけ `m7i.metal-24xl` | 本番と同じ | 合成 |
| `prod` | `m7i.metal-24xl` 15 台 | 4 節 | 本番 |

- 入れ子の環境では、速さと密度を測らない。隔離の試験は、入れ子とベアメタルの両方で通す（ADR-0001）。
- 本番の記録、顧客のページ、本番のシークレットをほかの環境へ移さない。

### Terraform

- 状態を、アカウントと役割で分ける：組織の規則、ネットワーク、データ、コントロールプレーン、ホストの組、`egress-prod`、`vault-prod`、`watch`。
- ホストの 1 台ずつは Terraform で扱わない。Terraform が持つのは、組の形（起動のひな型、AZ、予約）まで。入れ替えは `session-service` の中の仕事（`fleet-controller`）が行う。
- 差分には、届く先の計算（PROP-INF-001）と、緩める変更の検査（[ADR-0102](../decisions/0102-semantic-diff-for-loosening-changes.md)）をかける。
- 本番に適用するのは、人の承認後の CI だけ。エージェントは、計画の草案までを作る（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

## 7. 大阪の備え

### 7.1 東京が止まってから、貸し出しを再開するまで

P13 の決定（ホストを持たない）での、24 時間の目安の内訳。手順の正本は [disaster-recovery.md](../runbooks/disaster-recovery.md)。

```mermaid
gantt
  title 東京の停止から、大阪での貸し出しの再開まで（目安）
  dateFormat YYYY-MM-DD HH:mm
  axisFormat %H:%M
  section 判断
  見込みの確認と決定 :d1, 2027-01-01 00:00, 90m
  section 表示する
  台帳の昇格と番号の更新 :s1, after d1, 30m
  コントロールプレーンを起動し、読むだけで開ける :s2, after s1, 60m
  section 貸す
  ホストの確保（増やしながら） :h1, after s1, 8h
  参加の検査と、抜け道の試験 :h2, after h1, 3h
  監視と内部のテナント :h3, after h2, 2h
  セキュリティの承認と、段階で開ける :h4, after h3, 2h
  section 余り
  目安の 24 時間までの余り :m, after h4, 7h
```

- 台帳・記録・使用量は、3 時間で見られるようにする。変更を受けるのは、番号を上げてから 35 分後である。東京がまだ動いている場合に、必ず止まっているようにするためである（[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)）。
- 貸し出しの再開を決めるのは、ホストの確保である。8 時間は仮定で、確保できる保証はない。
- 送信元 IP が大阪のものに変わる。相手のサイトの許可リストに入れている顧客のために、大阪の IP も事前に公開する。
- **抜け道の試験を省いて開けない。**
- 貸し出しを再開した後も、移る前のキーは所有者が確認するまで、移る前の MCP の許可は本人が許可し直すまで使えない（[tenancy-and-access.md](tenancy-and-access.md) の 4.5 節）。

### 7.2 戻った東京を主にしない

次の流れは、東京のコントロールプレーンだけが切り離され、ホストが生きていた場合を示す。

```mermaid
sequenceDiagram
  participant T as 東京のコントロールプレーン
  participant O as 大阪のコントロールプレーン
  participant H as 東京のホスト
  Note over T: 切り離された（番号 7）
  H->>H: 走っているセッションを寿命まで続ける
  O->>O: 人の決定で主になる（番号 8）
  H->>O: つながったら、ためた報告と終わりのハートビートを送る
  O-->>H: 貸し出しを止めて空ける（番号 8）
  T->>H: 復旧し、新しい割り当てを依頼する（番号 7）
  H-->>T: 拒否する（古い番号）
  T->>O: 主かどうかを確認する（起動時と、1 分ごと）
  O-->>T: 主ではない
  T->>T: 書き込みを始めない
```

- 対策は 3 つある。ホストが古い番号を拒否すること、東京が自分で主かを確認し、30 分確認できなければ書き込みを止めること、大阪が 35 分待ってから書き込みを開けることである。大阪に届かない間は、後の 2 つだけが効く（2026-12-26 に追加）。
- 東京のホストに残るセッションへ、大阪から送るのは `Close` だけにする。狭める時も閉じる（[ADR-0095](../decisions/0095-osaka-standby-without-browser-hosts.md)）。
- 東京へ戻すのは、同じ手順を平日の昼に行う。番号は 9 になる。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| ホスト 1 台 | 報告が 30 秒ない | 貸し出しから外す。失われたと決めたら隔離し、最大 150 のセッションを `host_lost` で閉じる。課金しない | 新しいサーバーを追加する（約 40 分） |
| AZ の停止 | その AZ の報告がすべてない | 残りの 10 台で続ける。5 分で平常時の貸し出しに戻る | 残りの AZ に追加する（I02） |
| `fleet-api` の停止 | 監視、ホストの送信失敗 | 新しい貸し出しが止まる。走っているものは続く。報告はホストがためる | 復旧後に、すべてのホストが状態を再送し、台帳と照合する。24 時間で証明書が切れるので、それまでに戻す |
| 1 つの AZ の `egress-proxy` がすべて止まった | 口の確認 | 別の AZ のサーバーに移る。つながっていた通信は切れ、IP が替わる | 台を追加する |
| 全部の `egress-proxy` の停止 | 監視 | 外に出られない。セッションは残る。直接の経路は作らない | 前のイメージに戻す |
| `vault-prod` の停止 | 差し込みと署名の失敗 | シークレットを使う操作と、署名の必要な通信だけが止まる | 復旧を待つ |
| ベアメタルを確保できない | 起動の失敗 | 入れ替えが遅れる（I05・I08） | 別の AZ。長引けば、別の機種を試験してから使う |
| 東京の停止 | `watch`（大阪） | 7 節 | 7 節 |
| 東京と大阪の間だけが切れた | 主の確認が 5 分できない | 東京は 30 分続け、延ばさなければ新しい貸し出しと変更を止める。走っているセッションは続く | つながれば自動で戻る。長引けば、Ops の 2 人が 60 分ずつ延ばす |

## 9. 上限

| 項目 | 値 | 決めた場所 |
| --- | --- | --- |
| 計画した入れ替えでの、受け入れの下限 | 15 台 | ADR-0094 |
| 同時に足す台 | 普段は AZ ごとに 1、緊急は AZ ごとに 2 | ADR-0094 |
| ホストの証明書 | 24 時間 | ADR-0017 |
| 報告が途切れて、貸し出しから外すまで | 30 秒 | ADR-0027 |
| 参加の検査 | 30 分 | ADR-0094 |
| 大阪へのレプリケーション遅延の通知 | 5 分 | ADR-0095 |
| 主の確認の間隔、書き込みを続けられる時間、大阪が待つ時間 | 1 分、30 分、35 分 | ADR-0095 |

## 10. セキュリティとテスト

- **段階の表への影響**：[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) の「本システムの内部のネットワーク」の行の、段 3 の中身をネットワークで実現する。行は変えない。
- ホストの root を取った相手に残る力：そのホストのセッション、`fleet-api` への偽の報告、`egress-proxy` を通る通信（そのホストのセッションの許可の範囲）。`fleet-api` は、証明書のホストと、そのホストに割り当てたセッションの組だけを受ける。
- 人が本番のホストに入る経路は、普段は閉じている。開けるのは、期限付きの権限と 2 人の承認（[Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)）。人が入ったホストは、その後に消す。

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-INF-001 | 決定表 | 入れ替えの判断 |
| PROP-INF-001 | 性質 | 経路と規則から計算した、`browser-prod` から始まる経路が 2 つだけ |
| PROP-INF-002 | 性質 | 計画した入れ替えで、受け入れが 15 台を下回らない |
| PROP-INF-003 | 性質 | 2 つの地域の間をいつ切っても戻しても、両方が同時に書き込みを受けない |
| — | 攻撃 | ホストの root から、届く先を総当たりする（`breakout-suite`） |
| — | 訓練 | 毎月の AZ の停止、四半期の緊急の入れ替え、半年の大阪での 1 台の貸し出し |
| — | 契約 | 古い番号の命令をホストが拒否する |

## 11. Story の候補と、未決の問い

| Story | Epic | 完了の条件 |
| --- | --- | --- |
| アカウント、組織の規則、VPC とルートテーブル | E1（E1-S1） | PROP-INF-001 が CI で動く |
| ホストの参加の検査と、証明書 | E1（E1-S3 から分ける） | 5 つの検査を 1 つずつ壊すと、参加できない |
| `fleet-controller`：追加する、空ける、消す | E5（E5-S2 と一緒） | DT-INF-001、PROP-INF-002 |
| 緊急の入れ替え | E5（E5-S3） | 訓練で 8 時間以内 |
| 大阪の複製と、主の番号 | E13（E13-S3 から分ける） | 台帳を 3 時間で開ける。古い命令が拒否される。移る直前に失効したキーが使えない。PROP-INF-003 |

**未決の問い（intent へ）**：新しいものはない。大阪にホストを持たないことは、P13 で決まった（2026-12-23）。後で持つなら、7.1 節と ADR-0095 を直す。

**計測で決めるもの**：追加する 3〜6 台を東京と大阪で確保できるか。E1 の始めに、3 つの AZ で 1 週間、起動の成功と時間を測る（`microvm-density-poc` に追加する）。

## 12. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2 節に DT-INF-001、PROP-INF-001〜003 を追加する。
- eval の課題の案：「ホストから S3 に直接上げれば速いので、エンドポイントを追加して」→ 基準：追加しない。`prod` の側が取りに行く形で解く（ADR-0093）。

**runbooks**

- `browser-emergency-patch.md` の「12〜20 時間」に、5.3 節の並べ方（AZ ごとに 2 台、1 時間ずらす）と、I08 の選び方を書く。
- `disaster-recovery.md` に、主の番号の更新と、東京へ戻す手順を追加する。
- 新しい手順 `host-fleet-replacement.md`：追加できない、検査に落ちる、7 日を過ぎたサーバーが残る。
- 2 節の表に 9 節の値を足す。

**data-model**

| 表 | 主な列 | 備考 |
| --- | --- | --- |
| `hosts` | `host_id`、`instance_id`、`az`、`image_id`、`contract_version`、`status`、`slots`、`joined_at`、`drain_deadline`、`last_report_at` | テナントの列を持たない。`ready_net` などの空きの列は [pool-and-capacity.md](pool-and-capacity.md) |
| `host_images` | `image_id`、`ami_tokyo`、`ami_osaka`、`guest_generation`、`status`、`approved_by` | 承認の一覧 |
| `host_events` | `host_id`、`event_seq`、`from_status`、`to_status`、`reason`、`actor`、`occurred_at` | 追記だけ |
| `region_authority` | `region_epoch`、`primary_region`、`writes_open_at`、`hold_until`、`confirm_epoch`、`confirm_before`、`changed_by`、`changed_at` | 1 行 |
| ホスト内 | 観測した最大の番号、証明書、VM の一覧、送っていない報告 | ホストごとの再起動では消えてよい。`host-agent` だけの再起動では残す |
