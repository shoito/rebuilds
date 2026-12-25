# インフラと容量: Kindle

[全体像](README.md) の 7 節で「インフラと容量」に割り当てた領域の設計。AWS の構成、CDN、0 時の発売の負荷、読者での分割、費用モデル、大阪への切り替え、段階を上げる基準を決める。

この題材の負荷には、形のはっきりしたピークが 2 つある。大きいのは漫画の配信で、費用のいちばん大きな部分を占める。鋭いのは 0 時の発売で、1 分で終わる。事前に配ることで、2 つのピークを重ねない（[ADR-0006](../decisions/0006-licence-and-rights-protection.md)）。

## 1. 範囲

**持つ**：リージョンとクラスタの構成、CDN、発売の瞬間の台数と通す順、分割、費用モデル、大阪の待機、段階を上げる基準。

**持たない**：

| 任せるもの | 担当する領域 |
| --- | --- |
| ライセンスの署名方式、発売時刻の判定、端末が待つ秒数の扱い | [licensing-and-protection.md](licensing-and-protection.md) |
| 端末側の、画像の先読みと通信量 | [fixed-layout-and-manga.md](fixed-layout-and-manga.md)、[reader-app.md](reader-app.md) |
| 変換のサンドボックスと、作り直しの広げ方 | [book-package-and-conversion.md](book-package-and-conversion.md) |
| AWS のアカウントの分け方 | [security.md](security.md) |
| SLI の計り方、段階的な配布 | [observability-and-delivery.md](observability-and-delivery.md) |

## 2. 要件

| ID | 要件 | もと |
| --- | --- | --- |
| REQ-INF-001 | 0 時からの 1 分で 5 万件のライセンス、最大 1,500 件/秒、p95 1 秒。AZ を 1 つ失っても同じ | NFR-008 |
| REQ-INF-002 | ライセンスとダウンロードは月 99.95%、同期と本棚は 99.9%、投稿は 99.5% | NFR-007 |
| REQ-INF-003 | 東京の障害で RTO 4 時間、RPO 5 分 | NFR-017 |
| REQ-INF-004 | 公開中の本は、東京を失っても配れる | NFR-010、NFR-017 |
| REQ-INF-005 | 読者 1 人あたり月 0.06 USD 以下 | K10、P13 |
| REQ-INF-006 | 個人の記録と本文を日本国外に保存しない（CDN の一時的なコピーを除く） | NFR-016 |
| REQ-INF-007 | 同期と計測は、表の構造を変えずに読者で分けられる | [全体像](README.md) の 2 節 |

## 3. 本家の仕様（確認したこと）

本家の構成、発売の瞬間の仕組み、DR は、公式資料で見つけていない（**未検証**）。設計の前提にした AWS の値だけを書く。確認日はどれも 2026-12-23。

| 分かったこと | 設計への影響 | 出典 |
| --- | --- | --- |
| KMS の楕円曲線の署名は 1 秒 1,000 件、対称鍵は東京で 2 万件、大阪で 1 万件。引き上げを申請できる。別のアカウントの鍵を使うと、呼んだ側で数える | 最大 1,500 件/秒は既定を超える | [KMS の上限](https://docs.aws.amazon.com/kms/latest/developerguide/requests-per-second.html) |
| CloudFront は 1 つの配信で 150 Gbps、1 秒 25 万件が既定の上限 | S1 の最大 16 Gbps は十分に収まる | [CloudFront の上限](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html) |
| S3 のコピー（RTC）は 99.9% を 15 分以内 | DB の RPO 5 分より長い | [S3 RTC](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-time-control.html) |
| Aurora Global Database のレプリケーション遅延はふつう秒。上限を強制すると、超えたとき東京の書き込みが止まる | `metering` だけに上限を置く | [Aurora の説明](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html) |
| CloudFront の日本の転送は、最初の 1 TB が無料、10 TB まで 0.114、次の 40 TB が 0.089、次の 100 TB が 0.086、次の 350 TB が 0.084 USD/GB。HTTPS のリクエストは 1,000 万件まで無料、後は 1 万件で 0.012 USD | 4.7 節の配信費用 | [CloudFront の料金](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/) |

## 4. 設計

### 4.1 構成

東京がふだんの場所で、大阪は小さな待機である。鍵、変換、監視用アカウントは図から省いた（[security.md](security.md) の 4.2 節）。

```mermaid
flowchart TB
  dev["端末"] --> cf["CloudFront<br/>署名付き Cookie、WAF"]
  subgraph tokyo["東京"]
    api["reader-api、account-service、<br/>licence-service、catalog-service（Fargate、3 AZ）"]
    rights[("Aurora rights")]
    reading[("Aurora reading")]
    led["reading-ledger"]
    metering[("Aurora metering")]
    s3t[("S3 パッケージ")]
  end
  subgraph osaka["大阪（待機）"]
    apio["同じ API（各 2 タスク）"]
    dbo[("Aurora のコピー 3 つ")]
    s3o[("S3 のコピー")]
  end
  cf -->|"API"| api
  cf -->|"本"| s3t
  cf -.->|"東京が 5xx のとき"| s3o
  api --> rights
  api --> reading
  api -->|"SQS"| led
  led --> metering
  rights -.-> dbo
  s3t -.-> s3o
  apio --- dbo
```

- **Aurora は目的ごとに 3 つ**（[ADR-0074](../decisions/0074-aurora-clusters-by-purpose.md)）。`reading` と `metering` のコピーの線は図から省いた。
- **Redis（Valkey）は、作り直せるものだけ。** 流量制限、位置の通知の配り先。止まっても、位置の正本は `reading` にある。
- **CDN の配信は 2 つに分ける。** 本の部分（長く持つ。中身で名前が決まる）と、API（持たない）。マニフェストと対応表は本側に置き、5 分だけ持つ。
- 本の部分の名前はハッシュなので、上書きも、CDN のコピーを消す作業も不要である。

### 4.2 サービスの台数（S1）

1 タスクは 1 vCPU・2 GB。ふだんの台数は、3 つの AZ のうち 1 つを失っても、その時刻の最大を受けられる数にした。1 タスクの処理数は想定で、負荷試験で直す。

| サービス | ふだん | 最大の場面 | そのときの台数 |
| --- | --- | --- | --- |
| `licence-service` | 6 | 0 時、最大 1,500 件/秒 | 18 |
| `reader-api`（本棚、同期） | 9 | 夜、位置 800 件/秒 | 9 |
| `catalog-service` | 6 | 0 時のマニフェストのリクエスト | 9 |
| `reading-ledger` | 6 | 夜、締め | 12（締めの日だけ） |
| `account-service` | 3 | 夜のサインイン | 3 |
| `author-portal` | 3 | 平日の昼 | 3 |
| outbox の送信、照合 | 3 | 毎日 3 時 | 3 |
| 合計 | 36 | | |

`account-service` の 3 台は 2026-12-23 に追加した（[ADR-0082](../decisions/0082-reader-sign-in-and-staged-recovery.md)）。費用の表には、元の表の 1 タスクあたりの額（1,450 ÷ 39 ＝ 約 37 USD）で、月 約 110 USD を足した（2026-12-23 に決めた。DOC-102）。

`book-convert` は待ち行列の長さで 0〜20 に増減し、この表に入れない。作り直しは `ops.rebuild_rate`（1 分 10 件）で抑える。

### 4.3 発売の瞬間

正本は [ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md)。時刻を追うと次のようになる。

```mermaid
gantt
  title 0 時の発売の 1 日（5 万件の予約）
  dateFormat YYYY-MM-DD HH:mm
  axisFormat %H:%M
  section 配信
  事前の配布（7 割の端末）       :a1, 2026-12-23 00:00, 24h
  残りの端末のダウンロード           :a2, 2026-12-24 00:00, 30m
  section 台数
  18 タスクに増やす                  :b1, 2026-12-23 23:30, 90m
  section 変更
  凍結                               :c1, 2026-12-23 23:00, 2h
  section ライセンス
  0 時のピーク                           :crit, d1, 2026-12-24 00:00, 1m
  裏の端末の遅れた分                 :d2, 2026-12-24 00:01, 4m
```

増やす作業は 23:00 からの凍結の中で行うので、台数の変更だけは凍結の例外とし、内容の決まった 1 つの処理だけに許す。

- 台数は 21:00 に、その日の予約数から決めて Ops へ表示する。23:30 に増え終わらなければ呼び出す。
- **事前の配布が 7 割に届かない日**（夕方に予約を始めた本など）は、残りのダウンロードが 0 時に集まる。すべてが残っても最大 53 Gbps で、CloudFront の既定の上限の 35% に収まる。
- 0 時の本の部分は、CDN の拠点に事前に置かない。最初の 1 人が取るとオリジンから入る。拠点をまとめる層（Origin Shield）を東京に置き、S3 へのリクエストを減らす。

### 4.4 例：0 時の漫画の新刊

予約 5 万件、1 冊 80 MB。事前に取れた端末が 3.5 万台、取れていない端末が 1.5 万台とする。

| 時刻 | 起きること | 数 |
| --- | --- | --- |
| 前の日の 24 時間 | 3.5 万台が裏で取る | 2.8 TB。ならすと約 0.26 Gbps |
| 23:30 | `licence-service` を 18 タスクに増やす | 1 タスク 150 件/秒で 2,700 件/秒 |
| 0:00:00 | 端末が 0〜60 秒に散って求める。待つ人の多くは、すぐに押す | 最大 1,500 件/秒 |
| 0:00:05 | 1 つの AZ が落ちる | 12 タスク、1,800 件/秒。まだ足りる |
| 同じ時 | KMS の署名が 1,500 件/秒。引き上げ済みの上限 3,000 件/秒の 50% | 後回しにしない |
| 0:00:30 | 予約のない人が 2 万人、続けて買う | 余力 1,800 件/秒の 80% を超える |
| 0:00:31 | DT-ADM の順 4（裏の端末）に「90 秒後」を返す | 待つ人は 1 秒以内のまま |
| 0:01 | 5 万件の大半が開ける | — |
| 0:00〜0:10 | 1.5 万台が残りを取る | 1.2 TB。ならすと約 16 Gbps |
| 1:00 | 6 タスクに戻す | — |

**KMS の引き上げが通っていない日**は、余力を 900 件/秒として動かす。5 万件は 50,000 ÷ 900 ＝ 約 56 秒かかる。待つ人が先に通るので、p95 1 秒を守れる見込みだが、裏の端末は最大 3 分遅れる。

**事前に配っていなければ**、0 時に 5 万 × 80 MB ＝ 4 TB が集まり、10 分で配ると 53 Gbps になる。鍵は 1 秒で届いても、読めるのは数分後になる。

### 4.5 大阪への切り替え

正本は [ADR-0076](../decisions/0076-osaka-standby-and-publish-after-copy.md)、手順は [disaster-recovery.md](../runbooks/disaster-recovery.md)。切り替えは自動にせず、Ops が決める。読書は続いていて、誤って切り替えたときの二重の書き手のほうが害が大きいからである。

```mermaid
sequenceDiagram
  participant O as Ops
  participant T as 東京
  participant K as 大阪
  participant D as 端末
  participant P as 決済側
  O->>T: 変換、締め、取り下げを止める（届けば）
  O->>K: rights の昇格、licence-service を増やす
  O->>K: 24 時間以内の発売の日時を log-archive と照合する
  O->>K: reading の昇格、reader-api、catalog-service
  O->>D: DNS を大阪へ
  D->>K: 最後に受け取られた番号の後を再送する
  K->>P: 最後の 10 分の購入と返金を照合する
  O->>K: 監視用の本が通ってから、発売を再開
```

**どこまで失うか**

| データ | 東京を失った時に失う量 | 埋まるまで |
| --- | --- | --- |
| 位置、メモ | ふつう数秒 | 次に端末がつながったとき |
| 購入 | ふつう数秒 | 決済側と照合した後（目標 1 時間） |
| 公開中の本のファイル | 0（コピーを待って公開したため） | — |
| 公開の途中の本 | 15 分ほど | 変換し直す |
| 発売の日時、取り下げ | ふつう数秒 | 人が確認する |

東京へ戻すときは、東京を大阪の複製として作り直してから、同じ手順を逆に行う。

### 4.6 段階を上げる

基準の正本は [ADR-0077](../decisions/0077-stage-up-criteria-and-reader-shards.md)。段階ごとに変わるものだけを並べる。

| もの | S1 | S2 | S3 |
| --- | --- | --- | --- |
| `rights` | 1 クラスタ | 1 クラスタとリードレプリカ | 読者側をセルに分ける |
| `reading` | 1 クラスタ | 4 クラスタ（256 組） | セルごと |
| `metering` | 1 クラスタ | 2 クラスタ | セルごと |
| CDN | 1 社 | 2 社（月 500 TB か 90 Gbps の見込みで） | 2 社、契約の値段 |
| ライセンスの署名 | KMS で 1 件ずつ | 別の方式を比べ直す（[ADR-0045](../decisions/0045-licence-document-and-signed-stop-notices.md)） | 同じ |

### 4.7 費用モデル

S1 の 1 か月、730 時間、1 USD は 1 USD のまま（円にしない）。CloudFront は料金のページで確認した。**そのほかの東京と大阪の単価は、読めるページに出ておらず、AWS の料金の表のファイルにある値なので、未検証とする。**

| 部品 | 計算 | 月（USD） | 単価 |
| --- | --- | --- | --- |
| 配信（転送） | 9 TB × 114 ＋ 40 TB × 89 ＋ 56 TB × 86（1 TB あたり） | 約 9,400 | 確認した |
| 配信（リクエスト） | 漫画 130 万件 × 190 ＋ 文字 70 万件 × 20 ＝ 2.61 億件。無料の分を引く | 約 300 | 確認した |
| 保管 | 22.6 TB を東京と大阪に | 約 900 | 未検証 |
| Fargate | 東京 36 タスク、大阪 6 タスク、0 時の増強 | 約 1,560 | 未検証 |
| Aurora（東京） | 3 クラスタ、6 台 | 約 3,400 | 未検証 |
| Aurora（大阪） | 3 台 | 約 1,000 | 未検証 |
| Aurora の保管と I/O | 量の想定 | 約 600 | 未検証 |
| Valkey、KMS、SQS | — | 約 350 | 未検証 |
| NAT、ロードバランサー、内側の接続口 | 量の想定 | 約 500 | 未検証 |
| 変換 | 500 件/日。4 割が漫画で 1 件 0.45 vCPU 時間、文字の本はほぼ 0。平均 約 0.01 | 約 150 | 未検証 |
| 監視とログ | 全体像の値 | 約 2,500 | 未検証 |
| 外部の部品（メール、プッシュ、辞書ほか） | 全体像の値 | 約 3,000 | 未検証 |
| **合計** | | **約 2.37 万** | |

23,660 ÷ 50 万人 ＝ **約 0.047 USD**。[README.md](README.md) の 2.1 節も同じ値にそろえた。目標の 0.06 USD に対して 2 割の余りがある。

- Aurora を 1 つにまとめると、月 約 1,500 USD 安い見込みである（[ADR-0074](../decisions/0074-aurora-clusters-by-purpose.md)）。1 人 0.003 USD を、漏れと障害の範囲を分けるために支払う。
- 全作品の作り直しは、画像も作り直すと 1 回 約 1,000 USD（漫画 4 万作品 × 0.45 vCPU 時間）。月に 1 回までなら目標に収まる。画像の設定が変わらない直しでは、画像の部分を使い回すので、ずっと小さい。
- **外れやすいのは配信である。** 漫画を読む人が想定の 1.5 倍になると、配信が約 4,800 USD 増え、1 人 約 0.057 USD になる。目標にほぼ届くので、`delivery-cost-poc` で 1 冊の大きさと、1 人が取る冊数を先に確認する。
- CloudFront には月の決まった額の契約もある。この量で使えるかは確認していない（**未検証**）。`delivery-cost-poc` で AWS に聞く。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 1 つの AZ | 健康の確認 | 残りの 2 つで受ける | 自動 |
| `rights` の書き手の交代 | 接続の失敗 | 数十秒、購入とライセンスが失敗する。端末は待って求め直す。端末内の本は読める | 自動 |
| `reading` が止まる | 可用性 | 位置とメモは端末にたまる。ライセンスは続く | 端末が再送する |
| `metering` が止まる、コピーの遅れで書けない | 待ち行列の長さ | 読んだ量は待ち行列と端末にたまる | 番号の順に取り込む |
| CloudFront の障害 | 監視、5xx | 端末内の本は読める。新しいダウンロードは待つ | S1 は待つ。S2 からは 2 つ目へ |
| S3（東京） | 5xx | 大阪の S3 から配る | 自動 |
| KMS（東京） | 署名の失敗 | 新しいライセンスが出ない。1 時間を超える見込みなら、`licence-service` だけを大阪の鍵へ向ける | 東京へ戻す |
| 大阪へのレプリケーションが止まる | 遅れ | 60 秒でチケット、300 秒で呼び出し。新しい本の公開を待たせる | Ops 2 人の承認で東京だけの公開を許す |
| 東京の全体 | 複数の監視 | 4.5 節 | 4 時間以内 |
| 台数を増やせない（23:30） | 23:35 の台数 | DT-ADM の余力を現在の台数に合わせて下げる | 0 時までに手で増やす |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| `licence-service` | 6〜40 タスク | 0 時に 4 倍の外れ |
| KMS の楕円曲線の署名 | 3,000 件/秒（申請。東京と大阪） | 最大 1,500 件/秒の 2 倍 |
| 1 台の端末の同時の取得 | 6 本 | 端末とオリジンの両方を守る |
| 署名付き Cookie | 24 時間、パッケージの場所ごと | 漏れたときの量 |
| 1 アカウントのダウンロード | 1 日 200 冊。超えたら 1 時間待つ | 新しい端末への入れ直しを許す |
| `rds.global_db_rpo` | `metering` だけ 300 秒 | ADR-0076 |

「1 日 200 冊」を超える読者には、拒否せず「続きは 1 時間後に取ります」と出す。

## 7. セキュリティ

- 本の S3 は CloudFront からだけ読める。バケットは公開しない。
- WAF は、止めたリクエストだけを残す。残す項目は [ADR-0078](../decisions/0078-telemetry-types-without-reading.md) に従う。
- **費用への攻撃**：署名付き Cookie と、1 アカウントの上限で抑える。1 日の配信が前の週の平均の 2 倍（約 7 TB）を超えたら呼び出す。
- 大阪の待機にも、東京と同じ SCP と権限を適用する。切り替えた日だけ緩い、という状態を作らない。
- 個人の記録は us-east-1 に置かない。CloudFront の設定と証明書だけがそこにある。

## 8. テスト

| ID | 確認すること | 方法 |
| --- | --- | --- |
| DT-ADM | 5 行 × 余力（50%、80%、100%、120%） | 表駆動 |
| PROP-INF-001 | 発売前にラップ済みの鍵を開く呼び出しが 0 | 任意の時刻、混み具合、時計のずれ |
| PROP-INF-002 | 東京を失っても、公開中の本の部分と鍵が大阪にそろう | コピーの遅れを 0〜15 分で変える模擬 |
| PROP-INF-003 | 発売の日時の変更を失っても、早く開かない | 切り替えの時刻を任意に置く模擬 |
| 負荷 | 5 万件・最大 1,500 件/秒、AZ を 1 つ失う、予約の 3 倍 | `midnight-release-load-test` |
| 障害注入 | 5 節の全行 | 四半期ごと、検証環境 |
| 訓練 | 0 時をまたぐ大阪への切り替え | 半年ごと |

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E1 | `aws-accounts-and-network`（既存） | 3 AZ のネットワーク、大阪のネットワーク |
| E1 | `aurora-three-clusters` | ADR-0074、`reader_shard` の列 |
| E2 | `publish-after-osaka-copy` | 公開の条件（ADR-0076） |
| E7 | `release-prescale-and-admission` | ADR-0075、KMS の上限の申請 |
| E16 | `delivery-cost-poc`（既存） | 1 冊の大きさ、冊数、単価、月額の契約 |
| E16 | `midnight-release-load-test`、`dr-drill`（既存） | 8 節 |

## 10. 未決の問い（intent へ）

- P13（目標 0.06 USD。intent に反映済み）：現在の見積もりは約 0.047 USD。漫画が 1.5 倍でほぼ目標に届く。`delivery-cost-poc` の後に、漫画の割合ごとの目標にするかを見直す。新しい番号は不要である。

## 11. quality.md・runbooks・data-model への項目

2026-12-23 に、quality.md・runbooks・roadmap へ取り込んだ。data-model の項目は [design-log.md](design-log.md) の末尾に集めた。

- **quality.md**：DT-ADM、PROP-INF-001〜003 を足す。発売の負荷試験に「KMS の既定の上限のまま」の場面を追加する。
- **runbooks**：`midnight-release-surge.md`（計画のもの）に、DT-ADM と、台数が増えないときの下げ方を書く。`disaster-recovery.md` に、24 時間以内の発売の日時の照合を足す。凍結の例外（23:30 の台数の変更）を 3 節に足す。
- **data-model**：3 つのクラスタの割り当て、`reader_shard`（0〜255）、`builds.osaka_ready_at`（コピーがそろった時刻）、`release_schedules.confirmed_after_failover_at`。
