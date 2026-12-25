# Infrastructure: Bitwarden

AWS のアカウント、入口と経路、部品の置き場所、大阪の DR、バックアップ、サーバーの CI/CD、段階を上げる基準の設計。全体像は [README.md](README.md) にある。

この領域が答える問いは、「**DB だけを盗む**という侵害を、本当に DB だけで終わらせるには、何を分ければよいか」である。

| 対象 | 決定 |
| --- | --- |
| アカウント、ドメイン、API の入口 | [ADR-0078](../decisions/0078-accounts-network-and-separation-of-duties.md) |
| 大阪の待機と、開ける順序 | [ADR-0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md) |
| バックアップの保持 | [ADR-0080](../decisions/0080-short-backup-retention.md) |
| 基盤の選択 | [ADR-0001](../decisions/0001-platform-and-stack.md) |
| Terraform、止めないデプロイと移行 | Slack の [ADR-0020](../../../slack/docs/decisions/0020-infrastructure-as-code-with-terraform.md)・[ADR-0022](../../../slack/docs/decisions/0022-zero-downtime-deploy-and-migrations.md) を引き継ぐ |

## 1. 範囲

この領域が持つもの：AWS のアカウント、ネットワークの経路、ドメインの持ち主、部品の置き場所、大阪への切り替えの順序、バックアップ、サーバーのイメージの作り方と出し方、環境、段階を上げる基準。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| シードの作り方と 2 人の復元、`login-keyservice` の API、セッション | [login-and-sessions.md](login-and-sessions.md) |
| `restore_epoch` を見た端末の動き、再送 | [sync-and-offline.md](sync-and-offline.md) |
| クライアントのビルド、署名、Web の配信の中身 | [client-release.md](client-release.md) |
| 脅威の一覧、鍵の台帳、人の組の分け方（DT-SEC-001）、脆弱性の受付 | [security.md](security.md) |
| 監査ログのハッシュチェーンと保持 | [admin-and-audit.md](admin-and-audit.md) |
| 台数、負荷、費用 | [capacity.md](capacity.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-004（99.95%） | 3 つの AZ に置く。止まってもローカルで読める |
| NFR-007（RPO 5 分、RTO 1 時間） | 大阪の小さく動く待機と、固定の順序（5 節） |
| NFR-008（権限の停止 1 分） | 切り替え後も、外した人を戻さない（5.2 節） |
| NFR-015（日本国内） | 東京と大阪だけに置く。外へ渡るものを 3.2 節に並べる |
| ADR-0002 の攻撃者の表 | DB とシードを、同じ人・同じ役割で触れなくする（4 節） |

## 3. 本家の仕様（確認したこと）

確認日は 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 置き場所 | Microsoft Azure の、米国か EU。利用者が選ぶ | [Data storage](https://bitwarden.com/help/data-storage/) |
| バックアップ | 災害のための時点の復元だけ。保持は 7 日に限り、長い保持をしない | 同上 |
| 保存時の暗号化 | DB の透過的な暗号化に加え、ラップした鍵とパスワードのハッシュをアプリでも暗号化する | 同上 |
| アカウントの分け方、DR の目標、切り替えの順序 | 公式文書で見つけられなかった | **未検証** |

### 3.1 本家との意図した違い

| 違い | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 置き場所 | 米国か EU | 東京、DR は大阪 | 最初の顧客が日本 |
| バックアップの保持 | 7 日 | 14 日 | 年末年始の休みを越える（ADR-0080） |

### 3.2 日本国外へ渡るもの

| 相手 | 渡るもの | 送る側 |
| --- | --- | --- |
| 漏えいの一覧 | ハッシュの先頭 5 文字、端末の IP | 端末（L9） |
| APNs・FCM | 中身のない通知と、宛先の印 | `worker`（L9） |
| ストア、Web の配信（CloudFront） | クライアントの取得リクエストと IP | 端末 |
| 公開の記録 | 成果物のハッシュ | `client-release` |

暗号文、ラップした鍵、名簿はどれにも渡さない。

## 4. アカウントと経路

矢印は、届いてよい向きだけを描く。描いていない経路は拒否する。

```mermaid
flowchart LR
    client["端末のクライアント"]
    subgraph rel["client-release"]
        zone["親のゾーン、証明書"]
        web["Web の配信<br/>CloudFront と S3"]
    end
    subgraph prod["prod（東京）"]
        alb["ALB と WAF<br/>api のホスト"]
        app["app のサブネット<br/>API 3 種類、worker"]
        data[("data のサブネット<br/>Aurora")]
        nat["NAT<br/>許可した宛先だけ"]
    end
    subgraph keys["login-keys"]
        ks["login-keyservice"]
    end
    subgraph wat["watch（主は大阪）"]
        probe["合成監視と照合"]
        tel["端末の計測の受け口"]
    end
    bak[("backup<br/>鍵をかけた保管庫")]

    client -->|"画面のファイル"| web
    client -->|"暗号文"| alb
    client -->|"件数だけ"| tel
    alb --> app
    app --> data
    app -->|"計算の API 1 つ"| ks
    app --> nat
    data -->|"日次のコピー"| bak
    probe --> alb
    probe --> web
```

`zone` は、`api.<brand>.<domain>` のゾーンだけを `prod` に渡す。

| オリジン | 宛先 | 許す | 守るもの |
| --- | --- | --- | --- |
| インターネット | `prod` の ALB | ○ | TLS、WAF |
| `app` | `data` | ○ | 役割ごとの DB の利用者、RLS |
| `account-api` | `login-keys` | ○。PrivateLink | 役割と、計算の API だけ |
| `sync-api`、`org-api`、`worker` | `login-keys` | × | セキュリティグループと役割 |
| `worker` | メール、APNs・FCM、決済代行 | ○ | 宛先の名前の許可リスト |
| `data` | インターネット | × | 経路がない |
| `login-keys` | インターネット、`prod` | × | KMS の口だけを持つ |
| `prod` | `client-release`、`backup` の削除 | × | SCP |

この表（DT-INF-001）を正とし、Terraform の計画から作り直した表と比べる。

- 通知（SSE）は同じ ALB で受ける。ALB は、何も流れない接続を既定で 60 秒で切る（[ALB の文書](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html)、2026-12-23 に確認）。サーバーは 25 秒ごとに空の行を送る。
- ALB の記録はリクエストの行を含むので、秘密をクエリに置かない規則を API の契約の検査で守る。

### 4.1 部品の置き場所

| 部品 | 東京 | 大阪 |
| --- | --- | --- |
| `account-api`・`org-api`・`worker` | 3 AZ | 最小のタスク。書き込みは閉じる |
| `sync-api`（リクエスト）、`sync-stream`（通知の接続） | 3 AZ。サービスを分ける | 同上 |
| `login-keyservice` | 2 AZ 以上に常に置く | 2 AZ。合成のアカウントで動かし続ける |
| Aurora | 書き込み 1、読み取り 1 | 二次の読み取り 1 |
| `narrowing_journal`（DynamoDB） | 書く | コピー |
| 監査ログの複製、`watch` | 監査ログの複製 | `watch` の主と、監査ログの複製 |

`sync-stream` は `sync-api` と同じコードで、起動の形だけを変える。接続を持ち続けるタスクと、短いリクエストのタスクでは、増やし方と入れ替え方が違うためである。

### 4.2 AZ の障害

| 部品 | 動き |
| --- | --- |
| API、`login-keyservice` | 残る AZ で受ける。足りない分は起こし直す |
| Aurora | 読み取り側が書き込みに昇格する。その間の書き込みは 503 で、端末がローカルに待たせる |
| 通知の接続 | 3 分の 1 が切れ、60 秒に散って再接続する（[ADR-0085](../decisions/0085-resync-spreading-and-admission.md)） |

`restore_epoch` は上げない。Aurora の同じリージョン内の昇格では、確定した書き込みは残る。

## 5. 大阪への切り替え

手順の正本は [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)、順序の決定は ADR-0079 にある。

```mermaid
sequenceDiagram
    autonumber
    participant IC as インシデントコマンダーと Ops の責任者
    participant T as 東京
    participant K as login-keyservice（大阪）
    participant D as 大阪の DB
    participant J as narrowing_journal（大阪）
    participant C as 端末

    IC->>T: 書き込みを止める（届けば）
    IC->>K: 合成のアカウントで計算させる
    K-->>IC: 成功
    IC->>D: 昇格する
    IC->>D: restore_epoch を上げる
    IC->>J: 失った範囲の狭める操作を取り出す
    J-->>D: 外す、無効にする、取り消す
    IC->>D: 読み出しを開け、合成の利用者で確認する
    IC->>D: 書き込みを再開する
    C->>D: 新しい restore_epoch を見て、マニフェストを比べる
    C->>D: ローカルのほうが新しい項目を再送する
```

### 5.1 1 時間予算

本システムの目標で、訓練で測る。

```mermaid
gantt
    title 東京の停止から大阪で書き込みを受けるまで
    dateFormat HH:mm
    axisFormat %H:%M
    section 判断
    確認と切り替えの判断 :a1, 00:00, 30m
    section 切り替え
    鍵の確認と DB の昇格 :b1, after a1, 10m
    restore_epoch と狭める操作 :b2, after b1, 7m
    合成の利用者と読み出し :b3, after b2, 5m
    書き込みを再開する :b4, after b3, 3m
    section 余裕
    余裕 :c1, after b4, 5m
```

判断の 30 分は、runbook の「30 分で決まらなければ切り替えを選ぶ」に合わせた。

### 5.2 例：10 時 12 分に東京が止まる

木曜の 10:12:00 に東京のすべてが止まった。DB のレプリケーション遅延は 2.4 秒、`narrowing_journal` の遅れは 0.6 秒だった。書き込みは、この時間帯に 1 秒 10 件とする（[capacity.md](capacity.md) の 4 節の見込み）。

| 時刻 | イベント | 大阪の DB | 戻り方 |
| --- | --- | --- | --- |
| 10:11:57.9 | A さんが銀行のパスワードを直した | ない | A さんの端末が新しい `restore_epoch` を見て再送する |
| 10:11:58.5 | 管理者が B さんを組織から外した | **ない。B さんは組織にいる** | 記録には届いている。書き込みを再開する前にやり直す |
| 10:11:59.0 | C さんがマスターパスワードを変えた | 古い登録のまま | 記録から「古い登録を止める」印を付ける。C さんの PC が、ローカルに残した登録を再送する |
| 10:11:59.8 | 管理者が D さんを外した | ない | **記録にも届いていない。** サーバーの上では D さんは組織に残る |

- 失った書き込みは、2.4 秒 × 10 件で約 24 件。項目の変更は端末から戻る。
- 10:55 に書き込みを再開した。B さんの端末は 10:55 より前に大阪につながらず、つながった時には外れている。
- D さんの分は、サーバーだけでは分からない。直前の 5 分に管理者の操作があった組織へ、「外した人を確認してください」と通知する。新しい名簿は署名付きで端末に残っているので、管理者かほかのメンバーの端末がつながった時に追記される（[ADR-0026](../decisions/0026-resend-after-restore-epoch.md)）。そこで D さんへの配布が止まる。
- D さんが 10:55 から追記までの間に受け取れるのは、外される前から開けたコレクションの項目である。その間の「暗号文を渡した」を `server` の監査に残し、「変えるべきパスワード」に含める。
- 追記の受け口は、`restore_epoch` を上げてから 14 日開けておく（ADR-0026）。

## 6. バックアップ

ADR-0080。保持は 14 日で、`backup` のアカウントに置く。

| コピー | 頻度 | 保持 | 開ける鍵 |
| --- | --- | --- | --- |
| Aurora の時点の復元 | 連続 | 14 日 | `prod` |
| 日次のコピー（東京、大阪） | 1 日 | 14 日。期限の前に消せない | `backup` |
| 監査ログの複製 | 5 分 | admin-and-audit の領域が決める | `log-archive` |
| 包んだシード | 作った時 | login-and-sessions の領域が決める | `login-keys` |

時点へ戻すのは、DB の全体だけである。1 人の利用者だけを戻す手順は作らない。

## 7. サーバーの CI/CD

クライアントの署名と公開は client-release の領域が持つ。ここはサーバーだけを扱う。

```mermaid
flowchart LR
    pr["変更<br/>人かエージェント"]
    ci["CI<br/>試験、許可リストの検査"]
    img["イメージ<br/>shared の ECR、署名"]
    stg["staging<br/>evil-server と結合テスト"]
    ok["Ops の承認"]
    c5["5%"]
    c25["25%"]
    c100["100%、大阪"]

    pr --> ci --> img --> stg --> ok --> c5 --> c25 --> c100
```

| 対象 | 承認 | 違い |
| --- | --- | --- |
| API、`worker` | Dev 1 人、Ops 1 人 | 各段 15 分以上。SLI が悪ければ自動で戻す |
| DB の移行 | 上に加え、Dev の 2 人目 | 追加するだけの変更を先に出し、消す変更は 2 リリース後 |
| `login-keyservice` | 暗号担当と Ops の 2 人 | 別の経路。`shared` の CI は届かず、`login-keys` が署名を検証して取りに行く。大阪を先に出し、24 時間おいて東京 |
| Terraform | Ops 2 人（`login-keys`、`client-release`、`backup`） | 計画の結果を見てから適用する |

- CI は長く使える鍵を持たず、短い期限の権限を借りる。`prod` のデプロイの役割は、データを読めない。
- サーバーは、2 つ前までのクライアントを受ける（runbooks の 3 節）。古いクライアントのリクエストの例を契約テストに残す。
- 朝の 8〜10 時には出さない。

### 7.1 環境

| 環境 | 分け方 | データ |
| --- | --- | --- |
| 手元 | コンテナ | 合成 |
| `dev` | 1 つのアカウント | 合成 |
| `staging` | 本番と同じ組（`login-keys`、`client-release`、`watch`、`backup`） | 合成。負荷試験時だけ S1 の量 |
| `prod` | 4 節 | 本番。コピーを外へ出さない |

## 8. 段階を上げる基準

次のどれかが 2 週続いたら、次の段階の準備を始める。

| 指標 | S1 → S2 | S2 → S3 |
| --- | --- | --- |
| 個人のアカウント | 160,000 | 1,200,000 |
| 同期のピーク | 210 件/s（目標の 70%） | 1,700 件/s |
| Aurora の書き込み側の CPU（ピークの p95） | 60% | 分けた後も 60% |
| 項目の総数 | — | 4 億（分割は 5 億で始める） |
| 通知の接続 | 70,000 | 560,000 |

- S2 で行うこと：読み取りを 2 台にする。大阪の二次を東京と同じ大きさにする。DB の分割の設計を始める。
- パーティションキーは保管庫の ID にする見込み。1 回の書き込みが 1 つの保管庫に閉じるためである（[ADR-0007](../decisions/0007-encrypted-sync-and-conflicts.md)）。決めるのは S2 の ADR。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 1 つの AZ | ヘルスチェック | 4.2 節 | 自動 |
| 東京のすべて | `watch` の合成監視 | ローカルで読める。5 節 | 人の判断 |
| `login-keys` への経路 | ログインの失敗 | 新しいログインだけが止まる。同期は続く | 経路を戻す。大阪の計算へ向けるかは Ops |
| 大阪へのレプリケーション遅延 | 遅れが 60 秒を超える | 東京は止めない | 5 分を超えたら呼び出し（RPO を破る） |
| `narrowing_journal` に書けない | 書き込みの失敗 | 操作は通し、DB のバックアップから再送する | バックアップが 1 分残ったら呼び出し |
| 親のゾーンの書き換え | `watch` の照合 | 悪い配布と同じに扱う | [client-release-compromise.md](../runbooks/client-release-compromise.md) |
| `backup` へのコピーの失敗 | 日次の確認 | 本番は続く | 24 時間で呼び出し |

## 10. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| バックアップの保持 | 14 日 | ADR-0080 |
| `narrowing_journal` の保持 | 35 日 | ADR-0079 |
| 大阪へのレプリケーション遅延 | 60 秒でチケット、5 分で呼び出し | NFR-007 |
| 通知の接続の空の行 | 25 秒ごと | ALB の既定の 60 秒 |

## 11. セキュリティ

- `prod` の侵害で失うのは、平文で持つ項目と、応答を書き換える力である。中身とシードは残る。ただし、`account-api` を取った者は、シードを使う計算を 1 回ずつ依頼できる。そのため、試行の制限は `login-keyservice` の側にもある（[ADR-0019](../decisions/0019-opaque-identifiers-and-keyservice-limits.md)）。
- `shared` の侵害では、悪いサーバーのコードが出る。端末から見れば「嘘をつくサーバー」で、ADR-0002 の表の行に当たる。クライアントには届かない。
- 本番のデータを読む役割は、[ADR-0075](../decisions/0075-operator-access-and-split-of-secrets.md) に従って借り、使った記録を `log-archive` に残す。

## 12. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-INF-001 | 決定表 | 経路の許す・拒否する（4 節） |
| PROP-INF-001 | 性質 | 任意の操作の列とコピーの遅れで、届いた狭める操作は、書き込みを再開する前にすべて効く |
| PROP-INF-002 | 性質 | 順序の表の任意の段階で止めてやり直しても、同じ状態になる。`restore_epoch` は 1 回だけ上がる |
| — | 障害注入 | AZ、`login-keys` への経路、DynamoDB の書き込み、NAT の停止（staging、月 1 回） |
| — | 訓練 | 大阪への切り替え（半年に 1 回）、シードとバックアップを別の人が戻す訓練 |

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E1 | `account-separation`（既存） | ADR-0078 の表、SCP、DT-INF-001 の検査を足す |
| E1 | `domain-ownership` | 親のゾーン、CAA、証明書の監視 |
| E1 | `backup-vault` | `backup` のアカウント、14 日、月 1 回の復元 |
| E1 | `server-delivery` | イメージの署名、段階、自動ロールバック |
| E3 | `keyservice-delivery` | `login-keyservice` の別の経路 |
| E4 | `narrowing-journal` | 記録、バックアップ、やり直し、狭める操作の印の lint |
| E13 | `load-and-dr-drill`（既存） | 5 節のワークフロー、順の飛ばしの拒否、5.2 節の場面 |

## 14. 未決の問い（intent へ）

新しい PM の問いはない。

## 15. quality.md・runbooks・data-model への項目

**quality.md**：DT-INF-001、PROP-INF-001・002。E13 の終わりの条件に「切り替えの直前に外した人へ、暗号文が届かない」。

**runbooks**：

- disaster-recovery.md：「別にコピーしている監査」を `narrowing_journal` と書き直す。対処の 3 と 4 の間に、マスターパスワードの変更の扱いを追加する。直前の 5 分に操作した組織への通知。
- 新しい手順：バックアップからの全体の復元（`restore_epoch` を上げる）。
- 5 節の定期作業：ドメイン登録の業者の権限の見直し（四半期）。

**data-model**：

| 表・列 | 中身 |
| --- | --- |
| `narrowing_journal`（DynamoDB） | `scope_id`、`committed_at` と操作の ID、`kind`、`target_id`、`ak_epoch`（`account_rekey` の時だけ） |
| `narrowing_outbox` | バックアップ。`operation_id`、`kind`、`target_id`、`shipped_at` |
| `sync_restore_state` | sync-and-offline の領域が持つ。上げるのはこの領域のワークフロー。理由の列を追加するよう求める |
| 端末内 | 直前の登録の最後の通と包み（長さは login-and-sessions の領域） |
