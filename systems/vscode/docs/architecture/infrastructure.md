# Infrastructure: VS Code

AWS のアカウントとネットワーク、署名の境界の基盤、CDN、大阪の DR、段階を上げる基準、macOS と Windows の CI の実行環境。全体像は [README.md](README.md) にある。基盤は [Stripe の ADR-0001](../../../stripe/docs/decisions/0001-platform-and-stack.md) と同じで、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| アカウントの分け方とつなぎ方 | [ADR-0084](../decisions/0084-aws-accounts-and-network.md) |
| 配布を続ける仕組みと、大阪の DR | [ADR-0085](../decisions/0085-distribution-continuity-and-osaka-dr.md) |
| CI、遅れの計測、ビルド、署名のマシン | [ADR-0086](../decisions/0086-macos-and-windows-ci-environments.md) |

この題材のサービスは小さい。しかし、出したものが利用者のマシンで動く。設計の重さは、量ではなく、**誰が署名に届くか**と、**止まった時に安全の通知が届くか**に置く。

## 1. 範囲

この領域が持つもの：AWS のアカウントと SCP、VPC、入口と CDN、署名の境界の基盤（アカウント、経路、鍵の置き場所）、大阪の複製と切り替えの構成、環境、段階を上げる基準、CI の実行環境。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| マニフェストの役割、期限、署名前に確認する証拠、検査の中身 | [extension-registry.md](extension-registry.md)（[ADR-0065](../decisions/0065-tuf-roles-and-evidence-based-online-signing.md)） |
| リリースの手順、2 か所のビルドの比較、OS の署名の順 | [app-update-and-delivery.md](app-update-and-delivery.md)（[ADR-0072](../decisions/0072-reproducible-unsigned-build-and-signing.md)） |
| 基準のマシンでの測り方とゲート、サービスの容量と費用 | [performance-and-capacity.md](performance-and-capacity.md) |
| SLI の数え方、`telemetry-intake` の中身 | [telemetry-and-observability.md](telemetry-and-observability.md) |
| 鍵の台帳 | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| 復旧手順の正本 | [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) |

## 2. 要件

| ID | 要件 | 元 |
| --- | --- | --- |
| REQ-INF-001 | 配布 月間 99.9%、公開と検索 月間 99.5% | NFR-010 |
| REQ-INF-002 | リージョン障害で、配布 RTO 1 時間・RPO 15 分、公開 RTO 8 時間・RPO 5 分、計測 RTO 3 日・RPO 24 時間 | runbooks |
| REQ-INF-003 | リージョン障害の間も、ブロックリストを 1 時間以内に出せる | K7 |
| REQ-INF-004 | 署名鍵に、エージェント、`prod`、CI の役割から届かない | [ADR-0010](../decisions/0010-agent-boundaries.md) |
| REQ-INF-005 | 本番のデータを、東京と大阪の外のリージョンに書かない | ADR-0013 |
| REQ-INF-006 | 全サービスが止まっても、アプリの機能は変わらない | NFR-015 |
| REQ-INF-007 | PR のコードが動くマシンに、署名と本番のシークレットがない | ADR-0086 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 配布リクエストの先 | 更新と拡張のレジストリに、アプリが直接つなぐ。計測を切っても、これらの通信は残る | [計測の資料](https://code.visualstudio.com/docs/configure/telemetry)（2026-12-23） |
| リージョンの構成、DR の目標、署名の環境、CI の台数 | 公式資料で確認していない | **未検証** |

土台の事実（いずれも 2026-12-23 に確認）：

| 項目 | 中身 | 出典 |
| --- | --- | --- |
| CloudFront の元の切り替え | GET・HEAD・OPTIONS だけ。既定ではつなぐのに 10 秒を 3 回試す | [CloudFront の資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/high_availability_origin_failover.html) |
| DB のインスタンスのない二次 | 保管だけの費用でコピーし続ける。Aurora PostgreSQL は、そのまま切り替えて後からインスタンスを作れる | [Aurora の資料](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-attach.console.headless.html) |
| EC2 Mac | 専用マシンを最短 24 時間確保する。**東京にあるのは Intel の `mac1` だけ**で、Apple のチップの型はない | [EC2 Mac の資料](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-mac-instances.html)、[リージョンごとの型](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-regions.html) |
| CDN の中間の保存と元の組 | Origin Shield は元の組と一緒に使える | [Origin Shield の資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html) |
| CDN の記録の列 | 標準のログ（v2）は、書く列を選べる。IP アドレスを書かずに済む | [ログの資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html) |
| CI の単価 | 1 分あたり macOS（3・4 コア）0.062、Windows（2 コア）0.010、Linux（2 コア）0.006 USD。公開リポジトリでは標準のマシンは無料 | [GitHub の料金](https://docs.github.com/en/billing/reference/actions-runner-pricing)、[課金の説明](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |
| GitHub の用意したマシン | macOS arm64 は 3 コア・7 GB で、入れ子の仮想化ができない | [GitHub の資料](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) |

## 4. 設計

### 4.1 アカウントと信頼の向き

表の正本は ADR-0084 にある。図は、何が何に届くかだけを示す。`management`・`security`・`nonprod` は省いた。

```mermaid
flowchart LR
    ci["CI<br/>GitHub と自前の実機"]
    shared["shared<br/>成果物と画像"]
    rb["release-build<br/>ビルド B と verify-mac"]
    prod["prod<br/>レジストリと配布"]
    scan["scan<br/>隔離した実行"]
    sign["signing-prod<br/>マニフェストとアプリの署名"]
    tele["telemetry<br/>受け口と記号の表"]
    watch["watch（大阪）<br/>監視と段階の判定"]
    human["署名の承認者"]

    ci -->|"未署名の成果物"| shared
    rb -->|"ハッシュ"| sign
    shared -->|"読むだけ"| sign
    prod -->|"署名の依頼だけ"| sign
    prod -->|"検査する中身"| scan
    scan -->|"署名した結果"| prod
    human -->|"パスキーの承認"| sign
    sign -->|"署名したもの"| prod
    watch -->|"公開の入口から"| prod
    prod -->|"取得の数"| watch
    tele -->|"更新結果の集計"| watch
    watch -->|"承認ずみの 0 にするだけ"| sign
```

- `signing-prod` から外へ出る経路は、配布の S3 への書き込み、KMS、OS の事業者の公証、認証局の署名サービスだけである。FQDN の一覧で絞る。
- `scan` の結果は、`scan` の鍵で署名する。`prod` は運ぶだけで、書き換えると `metadata-signer` の検査（ADR-0065）で落ちる。
- `telemetry` に入る矢印はない。外から入るのは端末からの通知だけで、出るのは `watch` への集計だけである。
- 段階的な配布の判定は `watch` で行う（ADR-0084）。`prod` と `telemetry` は `watch` の S3 に書くだけで、読めない。

### 4.2 入口とネットワーク

名前は用途ごとに分ける。1 つの名前の設定の誤りが、ほかに及ばないためである。

| 名前 | 中身 | 元 | 記録 |
| --- | --- | --- | --- |
| `dist.<domain>` | マニフェスト、ブロックリスト、拡張、アプリの更新 | S3（東京、大阪） | 番号・OS・CPU・結果だけ（[ADR-0080](../decisions/0080-service-sli-without-device-ids.md)） |
| `registry.<domain>` | 検索、公開者の画面、公開の API | ALB → Fargate | 検索語を残さない |
| `review.<domain>` | 審査と運営の画面 | 同上。運営のパスキー | すべての操作を監査へ |
| `telemetry.<domain>` | 計測、異常終了、更新の結果の受け口 | ALB → Fargate（`telemetry`） | 残さない |

- 更新の結果は同意に関係なく受ける（ADR-0013）ので、計測と別の経路にする。`ops.telemetry_intake_enabled` を切っても、更新の結果は受け続ける。
- `prod` の VPC は 2 つの AZ に、公開・アプリ・データの 3 段のサブネットを持つ。データの段階は外への経路を持たない。
- CDN の保存の時間：中身の名前にハッシュが付くもの（拡張、更新、番号付きのマニフェスト）は 1 年。`timestamp` は 60 秒。ブロックリストは `timestamp` から番号でたどるので、別の期限を持たない。
- 同じものへの同時のリクエストは、CDN の中間の保存（Origin Shield）で 1 つにまとめてから元へ送る。元の組と一緒に使えることは資料で確認した。切り替え時の動きは、E14 の訓練で見る。

### 4.3 署名の境界の基盤

| 鍵 | 置き場所 | 動かす条件 |
| --- | --- | --- |
| `app-repo`・`ext-repo` の `root` | AWS の外、オフライン（ADR-0007） | 5 人のうち 3 人 |
| `app-repo` の `targets` | `signing-prod` の KMS（東京） | 2 人のパスキー |
| `ext-repo` の `targets` | 同上 | 2 人のパスキー |
| `ext-bin-*` | 同上 | 証拠の検査（ADR-0065） |
| `control` | 同上、別の鍵。大阪に別の鍵 | 人のパスキー検査 |
| `snapshot`・`timestamp` | 同上。大阪に別の鍵 | 自動 |
| macOS の Developer ID | KMS の書き出せない鍵（**未検証**）か、キーチェーン | 2 人 |
| Windows のコード署名 | 認証局の署名サービス | 2 人 |

- 「配布の割合を 0 にするだけ」の `targets` は、段階を始める前に 2 人が承認し、`signing-prod` に置いておく（app-update-and-delivery の求め）。出せるのは止める操作だけで、割合を上げる変更は毎回承認する。依頼できるのは、`watch` の判定と Ops の 1 人である。
- 署名の部品は、画面も SSH も持たない。変更は、署名の承認者 2 人が認めた IaC だけで行う。
- 使った記録は `security` に送り、1 時間ごとに、公開したマニフェストと突き合わせる。記録にない署名が 1 件で呼び出す。

### 4.4 配布のコピーと順

`metadata-signer` がマニフェストを出す時の順。大阪の `timestamp` を最後に書くことが、正しさの要である。

```mermaid
sequenceDiagram
    participant R as registry-api
    participant S as metadata-signer
    participant T as S3（東京）
    participant O as S3（大阪）
    participant C as CDN

    R->>T: 拡張の中身
    T--)O: S3 のコピー（目標 15 分以内）
    R->>S: 署名の依頼（回 2,605）
    S->>T: 番号付きのマニフェスト
    S->>T: timestamp（番号 5,211）
    C->>T: 端末の要求に応じて取る
    S->>O: 番号付きのマニフェスト
    loop 中身が揃うまで 1 分ごと
        S->>O: 指すものがすべてあるか
    end
    S->>O: timestamp（番号 5,210）
    Note over O: 揃わない間は、前の回の組のまま
```

- 大阪の `timestamp` は、中身が揃わなくても 1 時間ごとに出し直す。その時は、前の番号の組を指したまま、新しい番号と期限を付ける。このため、東京と大阪の `timestamp` は別の番号の列になる。
- 端末は、大きい番号だけを受ける。東京と大阪の列が混ざると、片方がいつも古く見える。そこで番号は「回の番号 × 2 ＋ 場所（東京 1、大阪 0）」にし、同じ回では東京が必ず大きくなるようにする。大阪の組は遅れることはあっても、`snapshot` の番号が前より小さければ端末が拒否するだけで、現在のマニフェストは残る。
- 大阪への遅れが 15 分を超えたら通知する。

### 4.5 リージョン障害からの再開

配布は自動、署名と公開は人が決める。

**DT-INF-001**（障害ごとの切り替え。上から見て、当たった行をすべて行う）：

| 起きたこと | 配布 | `snapshot`・`timestamp`・`control` の署名 | 公開と DB | 判断する人 |
| --- | --- | --- | --- | --- |
| 東京の S3 だけ | 自動で大阪の元 | 東京のまま。大阪の S3 に書く | 止める（中身を置けない） | なし（自動） |
| 東京の `signing-prod`・KMS だけ | 東京のまま | 30 分で戻らなければ大阪 | 止める | Ops と署名の承認者 |
| 東京の Aurora だけ | 東京のまま | 東京のまま。`control` は出せる | 止めて、時点の復元か昇格 | Ops |
| 東京リージョン | 自動で大阪の元 | 大阪 | 1 時間を超える見込みなら昇格 | Ops の責任者 |
| CloudFront の広い障害 | S1 では手がない。端末は現在のマニフェストで待つ | 続ける | 続ける | Ops が通知する |

公開までの 8 時間の割り当て（この文書の見込み。訓練で測る）：

```mermaid
gantt
    title 東京のリージョン障害から、公開の再開まで
    dateFormat HH:mm
    axisFormat %H:%M
    section 配布
    元の切り替え（自動） :a1, 00:00, 5m
    大阪で署名を始める :a2, 00:15, 45m
    section 公開
    障害の見きわめと判断 :b1, 00:00, 60m
    DB の昇格とインスタンスの作成 :b2, after b1, 45m
    マニフェストと DB の照合 :b3, after b2, 90m
    サービスの起動と試験公開 :b4, after b3, 45m
    余裕 :b5, after b4, 240m
```

- 大阪で署名を始める 45 分は、東京の役割を外す、最後の番号を確認する、1,000 回分を足して最初の署名をする、監視用端末で確認する、の 4 つである。`timestamp` の期限は 24 時間なので、23 時間の余裕がある。急ぐ理由は、ブロックリストを出せるようにするため（REQ-INF-003）である。
- 大阪の計算のリソースは、画像と定義だけを置き、台数 0 にしておく。
- 東京へ戻すのは、平日の昼に同じ順で行う。

### 4.6 例：東京の障害の 40 分後に、悪い拡張の通報が来た

| 時刻 | イベント |
| --- | --- |
| 10:00 | 東京の S3 と ALB が答えなくなる。最後の回は 2,605。東京の番号は 5,211、大阪は 5,210 |
| 10:00 | 端末のリクエストは、つなぐ 3 秒 × 2 回の後に大阪へ移る。遅れは最大 6 秒ほど |
| 10:04 | `watch` が呼び出す。Ops が 4.5 節の 4 行目を選ぶ |
| 10:20 | 署名の承認者が東京の `metadata-signer` のロールを外す |
| 10:40 | 公開者の乗っ取りの通報。拡張 `acme.tools` 3.1.0 |
| 10:50 | 大阪で最初の署名。回は 2,605 ＋ 1,000 ＝ 3,605、番号は 7,210 |
| 10:58 | 運営の 2 人のパスキーで、`control` に 3.1.0 を載せる。大阪の `control` の鍵で署名。回は 3,606、番号は 7,212 |
| 11:58 まで | つながっている端末が 1 時間ごとの確認で受け、1 分以内に止める |
| 14:30 | 東京が戻る。東京の古い処理が 5,213 を出そうとしても、役割がないので署名できない。出たとしても、7,212 を見た端末は受けない |

- DB は止まったままだが、ブロックリストは出せた。`control` の署名は DB を読まない。昇格後に、DB の側をマニフェストに合わせる（runbook の手順 4）。
- 通報から署名まで 18 分、端末の停止まで最長 78 分で、2 時間（NFR-010）に入る。

### 4.7 CI の実行環境

どのジョブがどのマシンで動くか。シークレットがあるのは、いちばん下だけである。

| 仕事 | マシン | 1 回の目安 | いつ |
| --- | --- | --- | --- |
| 純粋な crate、性質、レジストリ | GitHub の Linux | 6 分 × 2 並び | PR ごと |
| プロセスをまたぐ試験、画面 | GitHub の macOS と Windows | 各 10 分 × 3 並び | PR ごと |
| キー入力のゲート | `ref-mac`、`ref-win` | 約 18 分（2 場面。[performance-and-capacity.md](performance-and-capacity.md) の 4.2 節） | 経路に触れる PR |
| 異常終了の注入、電源断の再生 | GitHub の macOS と Windows | 各 21 分 × 8 並び（[ADR-0088](../decisions/0088-crash-and-power-loss-injection.md)） | 夜ごと |
| ビルド A と B の比較 | `build-mac`・`build-win` と、`verify-mac`・`release-build` の Windows | 各 60 分 | 夜ごと、リリース |
| 更新の試験 | 使い捨ての仮想マシン | 各 40 分 | リリースの候補ごと |
| 署名、公証、マニフェスト | `sign-mac` と `signing-prod` | 60 分 | リリース |

- 量の見込み：1 日 30 件の PR、1 件 2 回の実行で、macOS と Windows がそれぞれ 30 × 2 × 30 分 ＝ 1,800 分/日。夜ごとは各 168 分。費用は、非公開リポジトリなら月 約 3,300 USD になる。PR の分が月 22 日で各 39,600 分（macOS 約 2,455、Windows 約 396）、夜ごとが各 5,040 分（約 312 と 50）、Linux が約 95 USD である。サービスの費用（月 約 2,540 USD）より大きい。公開リポジトリにすれば標準のマシンは無料になるが、公開するかは L4・L6 と PM の判断による。README の 2.1 節に、別の行で載せた。
- キー入力のゲート：経路に触れる PR を 1 日 15 件・1.5 回とすると、15 × 1.5 × 18 分 ＝ 約 405 分（6.8 時間）。1 台で足りるが、昼に重なると待つ。経路の PR が 1 日 30 本を超えるか、待ちが 30 分を超える日が続いたら、台数を足す。
- CEF を自分で作る仕事（緊急の修正で、上流の作り済みを待てない時）は、ビルド A と B のマシンで行う。ふだんのビルドより大きなディスクとメモリが必要である。大きさと時間は `cef-update-poc` で測る（**未検証**）。
- 自前のマシンは、外からつながせず、自分から GitHub へ取りに行く。専用ネットワークに置き、社内のネットワークと AWS には届かない。
- GitHub Actions と、GitHub の用意したマシンは、コアの外部ツールとして使う（[ADR-0001](../decisions/0001-stack-process-model-and-original-parts.md) の分類の表）。

### 4.8 環境

| 環境 | 置き場所 | 署名 | データ |
| --- | --- | --- | --- |
| 手元 | 開発者のマシン。レジストリはコンテナ | 試験の鍵（ファイル） | 合成 |
| 検証 | `nonprod` の東京と大阪 | 試験の KMS の鍵。別の root | 合成の拡張 200、公開者 50 |
| 本番 | `prod`・`signing-prod`・`scan`・`telemetry` | 本番の鍵 | 本番 |

- 検証のアプリは、検証の root だけを信じるビルドにする。本番のアプリに検証の鍵を入れない。
- 本番の公開者のデータを検証へコピーしない。

### 4.9 段階を上げる基準

次のどれかが 2 週続き、戻らない見込みなら、次の段階の準備を始める。値は README の 2 節の S1 の想定の約 8 割である。

| 指標 | S1 → S2 | S2 → S3 |
| --- | --- | --- |
| 月の端末 | 2.4 万 | 40 万 |
| データ転送 | 月 9 TB | 月 80 TB |
| 拡張の数 | 160 | 4,000 |
| リクエストの最大 | 12 件/秒 | 200 件/秒 |
| 計測 | 日 48 万件 | 日 800 万件 |
| Aurora の CPU（最大の時の p95） | 60% | 60% |
| `Held` の 2 営業日の超過 | 5% を 4 週 | 5% を 4 週 |

- S2 でまずすること：差分の配布（データ転送の 8 割がアプリの更新なので、これが最も効く）、検索専用索引、大阪の DB のインスタンスを置いたままにする、審査の人を増やす。
- S3 で見直すこと：2 つ目の CDN（4.5 節の最後の行に手を作る）、公開を東京と大阪の両方で受ける形。どちらもその時に ADR を書く。

## 5. 障害のときの振る舞い

リージョンの単位は DT-INF-001。ほかは次のとおり。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 1 つの AZ | ALB の健康の検査 | 残りの AZ で続ける。Aurora は別の AZ へ | 自動 |
| `scan` が止まった | 待ち行列の長さ | 公開は `Scanning` のまま待つ。通したことにしない | 起動し直す |
| 大阪へのレプリケーション遅延 | 15 分 | 配布は続く。RPO を守れないことを通知する | 原因を直す |
| GitHub の障害 | 仕事が始まらない | マージしない。緊急の修正は `ref-*` で最小の試験（ADR-0086） | 復旧後にすべてを回す |
| 基準のマシンの故障 | 較正のずれ、無応答 | もう 1 台に替える。基準値を取り直す | 交換 |
| `watch` か、判定の入力が止まった | ハートビート 10 分、入力が 2 時間来ない（案） | 自動では止めない。段階を進めない | 戻った後に、欠けた時間から計算し直す |
| ビルド B か署名の Mac が壊れた（1 台ずつしかない） | 夜ごとの比較の失敗、リリース前の試験 | 通常のリリースは待つ。緊急の修正は、B については ADR-0072 の例外。署名の Mac は代わりがないので、同じ型の予備を、署名用の部屋とは別の場所（大阪）に置く（ADR-0086） | 予備に替え、OS を入れ直す |
| 認証局の署名サービスの停止 | 署名の失敗 | リリースを待つ。マニフェストとブロックリストは影響なし | 事業者の復旧 |

## 6. 上限

| 項目 | S1 の値 |
| --- | --- |
| 拡張 1 つの中身 | 50 MB（入口で拒否する。値の正本は extension-registry） |
| `registry-api` | 2〜6 台 |
| `scan` の同時実行 | 5。1 回 10 分 |
| 署名の依頼 | 1 分 10 件。超えたら待たせて通知する |
| 本番の権限の割り当て | 1 回 4 時間まで |

## 7. セキュリティ

- 攻撃の経路ごとの結果：

| 破られたもの | できること | できないこと |
| --- | --- | --- |
| PR のコード | GitHub のマシンで動く | シークレットを取る、`ref-*` を選ぶ、署名を依頼する |
| ビルド A のマシン 1 台 | 未署名の成果物を変える | 署名を得る（B と合わない） |
| `prod` | 公開を止める、古い組を返す、偽の依頼を出す | 証拠のない拡張に署名を得る、アプリの更新を作る |
| `scan` | 偽の「通過」に署名する | 公開者の証拠を作る、DB を読む |
| `watch` | 配布を 0 にする、判定を黙らせる、偽の呼び出しを出す | 割合を上げる、`avoid` を変える、計測の生のものを読む |
| CDN か DNS | 止める、古い組を返す | 端末に受けさせる（番号と期限） |
| `signing-prod` | 拡張のマニフェストを偽る。2 人のパスキーがなければアプリは偽れない | root を替える |

- 最後の行が最も重い。入れる人を署名の承認者に絞り、記録の突き合わせ（4.3 節）で 1 時間以内に見つける。手順は `signing-key-compromise.md`（計画）。
- `scan` に置く検体の保管条件は**法務の確認待ち**（L8）。結論まで、`Held` と `Blocked` の中身は審査に必要な間だけ置き、コピーしない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-INF-001 | 決定表 | 検証環境で、1〜4 行目を起こす。半年ごとにすべて |
| PROP-INF-001 | 性質 | コピーの任意の遅れと順で、大阪の `timestamp` が指すものが大阪にすべてある |
| PROP-INF-002 | 性質 | 東京と大阪の署名と切り替えの任意の列で、端末が受けたマニフェストの番号が戻らず、止めた拡張が一覧から消えない |
| — | 異常系 | 4.1 節の図にない向きのすべての組で、つながらない・権限がない |
| — | 訓練 | 半年ごとに、4.5 節を通しで行い、時間を測る |
| — | 設定の検査 | SCP、CDN の記録の列、公開の S3 が元の役割からだけ読めること、`ref-*` の選び方 |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `two-os-ci` | E1 | GitHub のマシンでの試験、並び、シークレットのない設定の検査 |
| `reference-machine-runners` | E1 | `ref-*` 4 台、ネットワーク、作り直し、フォークの PR の停止 |
| `aws-accounts-and-network` | E14 | アカウント、SCP、VPC、入口、IaC |
| `distribution-edge` | E14 | `dist`、保存の時間、元の組、記録の列 |
| `osaka-mirror-and-dr` | E14 | コピーの順、大阪の鍵、二次の DB、訓練 |
| `signing-boundary` | E14 | `signing-prod`、KMS、経路、記録の突き合わせ |
| `scan-isolation` | E14 | `scan` のネットワーク、使い捨ての実行、偽の受け手 |
| `release-build-pair` | E15 | ビルド A・B のマシン、`release-build` |
| `os-signing-environment` | E15 | 署名用の部屋の選定（最初に行う）、`sign-mac` と `verify-mac`、認証局のサービスの選定、KMS での Developer ID の確認 |

## 10. 未決の問い（intent へ）

新しい PM の問いはない。署名用部屋の決まりは ADR-0086 にある（2026-12-26 に決定）。実際の場所と、入れる人の名簿は、E15 の `os-signing-environment` の最初に Ops が選ぶ。認証局の署名サービスは、E15 の前に、Ops とセキュリティが見積もりを取って選ぶ（条件は ADR-0086）。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への依頼は、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**

- 2.4 節に、DT-INF-001、PROP-INF-001・002 を足す。

**runbooks**

- `disaster-recovery.md`：手順の 2 は自動になったので「切り替わったことを確認する」に直す。手順の 3 に、「東京の `metadata-signer` のロールを先に外す」「回の番号に 1,000 を足す」「`control` も大阪の鍵で出せる」を追加する。
- アラートの候補：大阪へのレプリケーション遅延 15 分（チケット、60 分で page）、記録にない署名 1 件（page、SEV1）、`ref-*` の待ち 30 分（チケット）、本番の権限の使用（記録）。
- 定期作業：ビルド機と `ref-*` の OS の入れ直し（毎週）、GitHub なしの緊急修正の訓練（半年ごと）。

**data-model**

| 置き場所 | 項目 |
| --- | --- |
| `metadata_publications`（`signing-prod`） | 回の番号、場所、役割、マニフェストの番号、ハッシュ、鍵の ID、署名の時刻、東京と大阪に書いた時刻 |
| `signing_requests`（同上） | 依頼の ID、種類、証拠のハッシュ、承認者、結果 |
| `trusted_credentials`・`trusted_ci_bindings_replica`・`signed_bundle_index`・`preapproved_changes`（`signing-prod`） | 証拠を確認する公開鍵と CI の組、前に署名したバンドル、「割合を 0 にするだけ」の変更（[ADR-0067](../decisions/0067-signer-held-credentials-for-evidence.md)） |
| `ci_machines`（IaC の定義） | 名前、型番、OS の番号、役割、入れ直した日 |

**ほかの領域への依頼事項**

- extension-registry：`timestamp` の番号を、4.4 節の「回 × 2 ＋ 場所」で作れるようにする。端末は、番号が大きくても、指す `snapshot` が今より古ければ受けない。`control` のロールに、東京と大阪の 2 つの鍵を任せる。
- app-update-and-delivery：`app-repo` の `snapshot`・`timestamp` にも、同じ形を使う。ビルド B は `release-build` に置く。
- performance-and-capacity：GitHub の macOS・Windows の時間を、費用の表に足す（README の 2.1 節に、別の行で載せた）。
