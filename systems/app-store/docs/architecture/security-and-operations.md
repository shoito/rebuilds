# Security and operations: App Store

AWS のアカウント、信用の境界、運用者の権限、監査ログ、観測、容量、CI/CD、大阪への切り替え、データの保持の設計。全体像は [README.md](README.md) にある。基盤は [ADR-0001](../decisions/0001-platform-and-stack.md) で決めた。この文書は、アカウントと経路（[ADR-0095](../decisions/0095-aws-accounts-and-trust-boundaries.md)）、権限と監査（[ADR-0096](../decisions/0096-operator-access-and-audit-log.md)）、見張り（[ADR-0097](../decisions/0097-independent-watch-account.md)）、大阪（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)）、データの区分（[ADR-0099](../decisions/0099-data-classes-and-retention.md)）に落とす。

## 1. 範囲

持つもの：

- アカウント、ネットワーク、アカウントをまたぐ経路
- 運用者の役割と権限の表、監査ログ、承認と署名の照合
- SLI の測り方、見張り、呼び出し
- 部品ごとの容量の見積もりと、規模の段階を上げる基準
- ストア自身のコードの、ビルドから本番までの道
- 大阪への切り替えの順序、データの区分と保持

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 鍵の式、用途、交換、方式 | `signing-and-keys` |
| 提出されたファイルを開く環境の中の作り | `automated-analysis` |
| 停止の段、承認の人数、一覧の形、連番の規則 | `enforcement`、[ADR-0002](../decisions/0002-stopping-apps-after-release.md) |
| CDN の振り分け、公開の日の転送 | `distribution` |
| 端末の側の検証と記録 | `device-contract` |
| `legal.*` の目録と、公的機関の求め | `compliance-japan`（[ADR-0091](../decisions/0091-legal-config-catalog.md)・[0093](../decisions/0093-public-authority-requests.md)） |
| SLO の値、アラートの手順 | [runbooks/README.md](../runbooks/README.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001・002・004 | 停止と戻しの届き方、対象の外が止まらないことを、本番の外から測る |
| NFR-005 | 承認のない署名 0 件。毎日の照合 |
| NFR-009 | 購入の可用性 月 99.95% |
| NFR-014 | ストアが全部止まっても、入っているアプリに影響 0 |
| NFR-016 | 台帳 RPO 1 分（設定で守る）、購入 RPO 1 分（目標。設定では守らない）、どちらも RTO 1 時間、停止の一覧 RTO 30 分、審査 RTO 8 時間 |
| NFR-018 | 開発者に渡す番号を突き合わせられない |

| ID | 要件 |
| --- | --- |
| REQ-OPS-1 | アカウントをまたぐ経路は、DT-OPS-1 の行だけにする |
| REQ-OPS-2 | 運用者の操作は、DT-OPS-2 の組だけができ、案件と理由がある |
| REQ-OPS-3 | 監査の行のない変更がない。監査の行は、書いた後に変えられない |
| REQ-OPS-4 | 承認のない署名に、20 分以内に気づく |
| REQ-OPS-5 | エージェントの身分から、本番・署名・承認・支払いに経路がない |
| REQ-OPS-6 | 人とアプリの組を、決めた 4 つの場所の外に置かない |
| REQ-OPS-7 | 停止の経路は、購入・審査・検索の負荷と障害から独立に動く |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 運用の基盤、アカウントの分け方、中の人の権限 | 公式の資料で確かめられなかった | **未検証** |
| 審査の人の仕事の見直し | 審査員の仕事は監査され、見つかった問題を機械と人の審査に戻すと書く | [DSA の危険の評価の報告（2024-12）](https://www.apple.com/legal/dsa/20241212_app-store_risk-assessment-report_non-confidential.pdf)（欧州向け） |
| 障害と切り替え、可用性の目標 | 公式の資料で確かめられなかった | **未検証** |

この領域は本家を手本にせず、他の題材の設計と、[README.md](README.md) の NFR から作る。

## 4. 設計

### 4.1 アカウントと信用の境界（ADR-0095）

経路の表（DT-OPS-1）は ADR-0095 が正本である。図は要約で、矢印は書き込みか呼び出しの向きを示す。

```mermaid
flowchart LR
    dev["開発者"] -->|"束を書くだけ"| ana["analysis-prod・dynamic-analysis<br/>隔離の置き場・検査"]
    prod["prod<br/>サービスと DB"] -->|"調べる合図"| ana
    ana -->|"所見とチャンク"| prod
    prod -->|"署名の依頼"| sign["signing-prod<br/>HSM"]
    sign -->|"承認の記録を読む"| prod
    sign -->|"署名した目録と一覧"| cdn["S3・CDN 2 社"]
    prod --> log["log-archive<br/>消せない写し"]
    sign --> log
    log --> sec["security<br/>承認と署名の照合"]
    prod -->|"心拍"| watch["watch<br/>見張り"]
    cdn --> watch
    cdn --> device["端末"]
```

- **停止の経路の独立（REQ-OPS-7）**：`enforcement-service` は、`review-service` と別のタスク、別の DB の接続の枠（`catalog` の接続の 10%）、別の待ち行列を持つ。審査の画面の負荷で、停止の承認が待たされない。
- 停止の経路が使う部品は、`enforcement-service`、`catalog`、`signing-service`（署名の記録の Aurora を含む）、S3、CDN の 5 つだけにする。Valkey、OpenSearch、`commerce`、AppConfig が止まっても動く。

### 4.2 脅威

| 脅威 | 届くと困るもの | 主な守り | 残るもの |
| --- | --- | --- | --- |
| 悪い提出が、解析の環境を抜ける | 署名、DB | 別のアカウント、所見の待ち行列だけの経路 | 偽の所見で自動の承認が通る。10% の見直しで補う |
| `prod` のサービスの侵害 | 偽のアプリへの署名 | 署名の側が、人のパスキーの署名を自分で確かめる。照合は外 | 自動の承認の経路（人の署名がない更新） |
| 中の人の買収・乗っ取り | 購入の記録、停止、支払い | JIT、2 人、1 日の上限、役割の組の禁止 | 2 人の共謀。毎週の見直しで探す |
| 供給網（依存、ビルドの道具） | `store-verify`、`signing-service` | 依存の固定、再現できるビルド、2 つの系での照合（4.7 節） | 上流の悪い更新を取り込む危険 |
| 開発者のアカウントの乗っ取り | 悪い更新の提出 | パスキー、開発者の鍵の署名、審査 | 鍵も同時に盗まれた場合 |
| 停止の仕組みの悪用 | 全端末のアプリ | A4 以上の承認、見張りの端末、`enforcement` の対象の確かめ | 正しい手順での思い違い |
| エージェントへの仕込み | 審査と運用の判断 | 読むだけの権限、経路がない（[ADR-0013](../decisions/0013-agent-boundaries.md)） | 下書きが人の判断を誘う |

`review-service` が侵害されると、危険の低い更新と偽る道が残る。`signing-service` は、人が承認した前のビルドがあること、決定表のバージョンが同じこと、1 日の量が平日の平均の 3 倍を超えないことを自分で確かめる（[ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)）。10% の後からの見直しは、`review-service` の外で抜き取る対象を選ぶ。

### 4.3 運用者の権限（DT-OPS-2）

「常設」は、ログインすれば使えるもの。「JIT」は、案件に結び、2 時間で切れるもの。空欄はできない。人数が他の ADR で決まっているものは、その ADR が正本である。

| 操作 | だれが | 権限 | 人数 | 条件 |
| --- | --- | --- | --- | --- |
| 提出の審査と決定 | 審査員 | 常設（割り当てられた提出だけ） | 1（[ADR-0004](../decisions/0004-review-pipeline-and-human-decisions.md)） | 購入と利用者の情報は見えない |
| A0〜A3、I1、I2 | T&S の担当 | 常設 | 1 | 案件が要る |
| A4〜A6 と戻し | T&S・セキュリティ・事業の責任者 | 常設の承認の役割 | 2〜3（ADR-0002） | パスキーの署名 |
| 開発者のアカウントの制限：`submission_hold` | T&S の担当 | 常設 | 1（DT-DEV-3 が正本。下の 2 行も同じ） | 案件が要る。端末のアプリは止まらない |
| 同：`account_suspended` | T&S とセキュリティの責任者 | 常設の承認の役割 | 2 | パスキーの署名 |
| 同：`account_terminated` | T&S・セキュリティ・事業の責任者 | 常設の承認の役割 | 3 | パスキーの署名 |
| 公開の凍結の間に、安全の直しを 1 件だけ出す | IC と T&S の責任者 | JIT | 2 | その提出の ID だけに効く |
| 買い手の復旧の争い（`takeover_lock`）を決める | T&S の担当 | JIT | 1 | 書類の確かめの結果が要る。待ちは短くできない（DT-ACC-4） |
| 1 人の購入の記録を見る | CS、T&S の担当 | JIT | 1 | 本人の問い合わせか案件。1 人 1 日 80 件まで |
| 名前・連絡先を見る | CS の責任者、法務 | JIT | 2 | 1 件ずつ。委託先はできない |
| `actor_ref` を元に戻す | T&S の責任者 | JIT | 2 | 不正の案件だけ |
| 返金の承認 | CS、経理 | 常設（額の上限つき） | 額による | 正本は `refunds-and-notifications` |
| 支払いの一括の承認、手での仕訳 | 経理 | 常設の承認の役割 | 2（作る人と別） | 正本は `developer-payouts`、`pricing-tax-and-ledger` |
| `ops.*` で止める | Ops の当番 | 常設 | 1 | 止めるだけ |
| `ops.*` を元に戻す | Ops | 常設 | 2 | 作った人と別 |
| `legal.*` を変える | 法務、PM | 常設の承認の役割 | 2 | 正本は ADR-0091 |
| 本番の DB を読む | Ops、Dev | JIT（break-glass、4 時間） | 2 | `actor_ref` の鍵と金庫は届かない |
| 本番の DB を直に書く | — | — | — | できない。レビューを通したスクリプトを CI から流す |
| `signing-prod` に入る | セキュリティ | JIT（4 時間） | 2（セキュリティの責任者を含む） | 鍵の操作は `signing-and-keys` の式だけ |
| 署名する人の名簿の変更 | セキュリティ | JIT | 2 | 足した人は 24 時間後から有効（ADR-0033） |
| 監査ログを読む | セキュリティ、内部監査 | 常設 | 1 | 読んだことも記録する |
| エージェントの実行の身分 | — | — | — | この表のどの操作もできない |

- **同じ人が同時に持てない組**：審査員と T&S の責任者、T&S の責任者とセキュリティの責任者、支払いを作る人と承認する人、Dev と、承認の役割のすべて。
- 運用の画面（`operator-console`）は、社の端末とパスキーだけで開ける。買い手と開発者のサインイン（[accounts-and-sign-in.md](accounts-and-sign-in.md)）とは、別の認証を使う。画面には、見ている人の番号の透かしを入れる。
- 使った JIT の権限は、翌営業日に、その人の上長でない人が 10% を抜き取って見る。

### 4.4 監査と照合（ADR-0096）

承認のない署名を見つけるまでの流れを示す。

```mermaid
sequenceDiagram
    participant P as prod（承認の記録）
    participant S as signing-prod
    participant H as HSM の使用の記録
    participant L as log-archive
    participant C as security（照合）
    participant O as 当番
    P->>L: 承認の行（1 分ごと）
    S->>L: 署名の行（1 分ごと）
    H->>L: 使用の回数
    C->>L: 5 分ごとに 3 つの件数を比べる
    alt 差が 15 分を超えて残る
        C->>O: SEV1 の呼び出し
        O->>S: 署名を止める（signing-key-compromise の手順）
    else 差がない
        C->>C: 毎日、1 件ずつハッシュまで照合
    end
```

- 比べるのは、目録と停止の一覧の署名。領収の署名（量が多く、人の承認がない）は、`commerce` の取引と証明の発行の数と 1 時間ごとに比べる。`signing_ledger` には 1 件ずつ書かない（仮の扱い（2026-12-23）。確認：Dev（セキュリティ）（DOC-064）。案と残る危険は [ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)）。
- 監査ログの例：「2026-12-01 10:02、運用者 `op_31`、案件 `case_9f2`、操作 `purchase.view`、承認者なし」。アカウントもアプリも書かない（ADR-0096）。

### 4.5 観測と見張り（ADR-0097）

SLO の値は [runbooks/README.md](../runbooks/README.md) の 1 節が正本である。ここでは、どこで測るかを決める。

| SLI | 測る場所 | 測り方 |
| --- | --- | --- |
| 停止の届き方 | 端末の報告（数だけ）と、`watch` の実機 | 一覧を取った端末の数。割合の分母は ADR-0048 |
| 対象の外が止まらない | `watch` の実機 | よく使われるアプリの起動、5 分ごと（ADR-0097） |
| 停止の一覧の新しさ | `watch` | CDN 2 社の連番と、`signing-prod` の最後の連番 |
| 取得と更新の成功 | 端末の報告 | 結果のコードの数。アカウントとアプリの組なし |
| 購入の可用性、購入の後の権利 | `watch` の見張りの購入、`commerce` | 合成と、5 分ごとの照合 |
| 台帳、定期購入、審査の時間 | `prod` | 照合と、期限の列の遅れ |
| 承認と署名の照合 | `security` | 4.4 節 |

- 停止の届いた割合の分母と、端末の数え方（`reach_token`）は、[ADR-0048](../decisions/0048-stop-reach-measurement.md) が正本である。
- ログの欄は許可の一覧で決める。アプリの ID を書く欄と、アカウントを書く欄は、同じ種類の行に置けない（ADR-0099）。トレースの属性も同じ。
- A4〜A6 の承認者の当番は、T&S とセキュリティの 2 系統を呼び出しの仕組みに入れる（人数は P11）。OS のプッシュの提供者との契約には、DC-6 の 1 日の回数と、障害の知らせを入れる。
- 呼び出しは、`prod` のアラートと、`watch` からの直接の 2 つの道を持つ。

### 4.6 データの区分と保持（ADR-0099）

期間は、法務の結論の前の草案である。値の正本は `legal.retention` で、値がない区分は消す仕事を動かさない。

| 区分 | 例 | 置き場所 | ログに出す | 保持（草案） |
| --- | --- | --- | --- | --- |
| `secret` | 鍵、API の秘密 | HSM、KMS、Secrets Manager | 出さない | 使う間 |
| `vault` | 開発者の本人確認の結果、銀行の口座、利用者の連絡先 | 暗号化した列。書類の画像は本人確認の提供者に置く | 出さない | 契約の終わりから法令の期間（L3・L9） |
| `linkage` | 購入、権利、評価、不正の出来事 | `commerce`、`catalog`、S3（番号を隠す） | 出さない | 購入は税と会計の期間、不正の出来事は 13 か月、評価は消されるまで |
| `subject` | 検索の履歴、年齢の区分、家族 | `catalog`、`commerce` | 出さない | 検索の履歴 90 日、ほかは退会まで |
| `submission` | 公開前の束、審査の記録、動的な検査の録画 | `analysis-prod`、審査の S3 | ID だけ | 下の表 |
| `business` | 開発者の業務の設定：公開前の価格と予定、段階のリリース、公開の日時、役割 | `catalog`、`commerce` | ID だけ | 契約の終わりから `legal.retention` |
| `money` | 注文の額、仕訳、支払い | `commerce`、`ledger` | ID と額 | `legal.retention` |
| `audit` | 運用者の操作、署名の記録 | `log-archive` | — | 7 年 |
| `telemetry` | ログ、メトリクス、CDN の記録 | CloudWatch、S3 | — | ログ 30 日と S3 で 1 年、CDN の記録 7 日、異常な終了 90 日 |
| `public` | 掲載情報、公開したレビュー、目録 | どこでも | 出してよい | 公開の間と 1 年 |

- outbox は独立の区分を持たず、運ぶ中身のいちばん重い区分を引き継ぐ。`topic` ごとに登録する（ADR-0099）。

**開発者の元の束の保持**（[ADR-0040](../decisions/0040-pack-retention-and-sweep.md) からの求め）：

| 束 | 保持（草案） |
| --- | --- |
| 公開したビルドの元の束 | 公開している間と、アプリを取り下げてから 1 年 |
| 却下・取り下げの提出の束、動的な検査の録画 | 決定から 1 年（異議と、例の集まりのため） |
| A4〜A6 で止めたビルドの束 | 証拠として、案件が閉じてから 3 年 |
| 審査の決定の行（束のハッシュを含む） | 消さない |

- `reach_token` の記録（`stop_reach`）は、アカウント・アプリの列を持たせず、`catalog` と別の専用の Valkey に 35 日だけ置く（ADR-0048）。
- KMS と HSM の使用の記録（CloudTrail）は、東京と大阪の両方から `log-archive` の消せない S3 へ写し、`audit` の期間を当てる。
- 保全の印（案件、公的機関の求め、争い）の付いた行は消さない。
- 端末の手元に、取得と更新の記録を 7 日分だけ置く。問い合わせの時に、本人が見て送る。

### 4.7 ストア自身のビルドから本番まで

ブランチと変更の規則は、リポジトリ共通の [ADR-0002](../../../../docs/decisions/0002-trunk-based-development.md) と [process.md](../../../../docs/process.md)、段の割合は [runbooks/README.md](../runbooks/README.md) の 3 節に従う。

| 道 | 対象 | 承認 | 特別な確かめ |
| --- | --- | --- | --- |
| 通常 | `prod` のサービス | レビュー 1 人（決めたパスは CODEOWNERS） | 5% → 25% → 100% |
| 厳しい | `signing-service`、`store-verify`、端末のクライアント、停止の一覧を作るコード | 2 人（1 人はセキュリティ） | 2 つの別の系でビルドし、ハッシュが同じ。`signing-service` は新旧を 24 時間並べる |
| 隔離 | `package-processor`、動的な検査の道具 | 1 人 | `prod` と別の配備の役割。古いものと同じ束から同じハッシュ |
| 表 | 決定表、料率、税、規則、重み | 表ごとの持ち主（人） | バージョンと日付を足すだけ。過去の行を変えない |
| 基盤 | Terraform | Ops と、境界に触れるときはセキュリティ | DT-OPS-1 の外の経路を作る計画を拒む |

- CI から AWS へは、短い期限の OIDC の役割で入る。CI は `signing-prod` の配備の役割を持たない。`signing-prod` は、署名の付いた成果物を自分で取りに行き、2 人の承認を確かめて入れる。
- 依存は固定し、7 日より新しい公開のものを自動で取り込まない（安全の直しは人が認めて早める）。本家の SDK を禁止の一覧で落とす（ADR-0001）。
- エージェントは、変更を書けるが、マージの承認と本番への配備の役割を持たない。

### 4.8 容量（S1）

[README.md](README.md) の 2 節の値から作る。すべて**想定**で、E18 の `load-and-dr-drill` で置き換える。

| 部品 | 最大の負荷 | 計算 |
| --- | --- | --- |
| 停止の一覧の取得 | 平均 700 件/秒。停止の公開の直後は、15 分の平均で 約 1.1 万件/秒、**最大の 5 分で 約 3.3 万件/秒** | CDN で受ける。1,000 万台 ÷ 900 秒と、1,000 万台 ÷ 300 秒（[enforcement.md](enforcement.md) の 5.1 節）。約束と試験は最大で行う。原本の S3 には CDN の外れだけが届く |
| 商品の頁と一覧 | 約 2,500 件/秒 | 1 台が週 3 回、1 回に 10 件。1 日 約 4,300 万件、最大は平均の 5 倍 |
| 検索 | 250 件/秒 | [search-and-ranking.md](search-and-ranking.md) の 6 節 |
| 購入 | 300 件/秒 | README の 2 節 |
| 無料の入手 | 約 250 件/秒 | 1 日 約 430 万回の平均 約 50 件/秒の 5 倍 |
| 定期購入の更新 | 約 23 件/秒 | 月初の 50 万件を 6 時間 |
| 領収と権利の証明の署名 | 約 350 件/秒 | 購入と更新の最大の和 約 330 と、権利の証明の 30 日ごとの出し直し 平均 約 20。HSM の上限は `signing-throughput-poc` で確かめる |
| 提出の検査 | 1 時間に 約 125 件 | 1 日 1,000 件の半分が、4 時間に集まる |

- `commerce` の書き込み：購入 1 件で、注文、試行 2、権利の出来事、今の権利、outbox 2 の 7 行と置く。300 × 7 ＝ 約 2,100 行/秒。無料の入手を 4 行とすると 250 × 4 ＝ 1,000 行/秒。合わせて 約 3,100 行/秒。
- `ledger` の増え方：都度 500 万と更新 約 510 万の 約 1,010 万件/月。1 件 3〜4 行で 月 約 4,000 万行（[pricing-tax-and-ledger.md](pricing-tax-and-ledger.md)）、1 行 150 バイトと置いて 約 6 GB/月。
- いちばん増える表は、初めての入手の権利の出来事（1 日 約 143 万、1 年 約 5.2 億行）である。パーティションの分け方は `purchases-and-entitlements` の領域が決める。
- 1 つの AZ を失っても最大を受けられる数を常に置くのは、購入と停止の経路だけ。ほかは自動で増やす。
- 大きな予約の公開の日は、無料の入手が 10 倍（約 2,500 件/秒）になると見て、前の日に台数を足す。

段階を上げる基準。どれかに 2 週続けて当たり、戻らない見込みなら、次の段階の計画を始める。

| 指標 | S1 → S2 を始める目安 |
| --- | --- |
| 月に使う端末 | 600 万（S1 の 60%） |
| `commerce` の writer の CPU（最大の p95） | 60% |
| 購入の最大 | 180 件/秒 |
| 提出 | 1 日 600 件 |
| 指定の基準（法務の L1） | 月平均の利用者 2,000 万人。準備に 1 年かかると見る |

### 4.9 例：停止の案件の最中に、東京が止まる

10:00 に東京のリージョンが止まる。悪いアプリの A4 の案件が開いていて、9:58 に連番 4,812 の一覧を公開したばかりである。大阪の `catalog` は、9:57 までの行（連番 4,811 まで）を持っている。

```mermaid
gantt
    dateFormat HH:mm
    axisFormat %H:%M
    section 判断
    呼び出しと東京の確かめ :a, 10:00, 10m
    停止の経路だけの切り替えを決める :milestone, b, 10:10, 0m
    section 停止の経路
    東京の署名の役割を塞ぐ :c, 10:10, 3m
    catalog の昇格 :d, after c, 7m
    連番の決定と欠けた行の書き戻し :e, after d, 5m
    見張りの端末で確かめる :f, after e, 5m
    section 購入
    ledger と commerce の昇格 :g, 10:20, 10m
    提供者との照合と再開 :h, after g, 25m
```

1. 10:20 に、大阪の DB の最後は 4,811、S3 の大阪は 4,811、CDN 2 社は 4,812。最大は 4,812（見張りに先に配った頭も同じ）なので、次は **5,812** から始める。DB だけを見れば 4,812 を付け直し、すでに 4,812 を持つ端末が新しい停止を捨てるところだった。
2. CDN の 4,812 の署名を確かめ、DB にない 1 行を `recovered` で書き戻す。元の承認者 2 人に確かめてもらう。
3. 10:30 に、5,812 が見張りの端末に届く。NFR-016 の 30 分に入る。
4. 購入は 10:55 に再開する。写しの遅れの間に提供者で成功した請求は、照合で注文を作り直すか返金する。
5. この間、端末では、入っているアプリも買った物も使えている。4,812 で止めたアプリは止まったままである。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 1 つの AZ | 健康の確認 | 購入と停止は残りの AZ で最大を受ける。ほかは増えるまで遅い | 自動 |
| 東京のリージョン | `watch`（大阪）の合成監視 | 端末は動き続ける。4.9 節 | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| 大阪との写しの遅れ | 20 秒で呼び出し | 60 秒を超えると台帳の書き込みが止まり、outbox に溜まる。購入は続く | 遅れが消えれば自動で追いつく |
| `signing-prod`（東京）の停止 | 心拍 | 新しい公開と停止が止まる。領収の署名は待たせ、権利は使える | 大阪の署名に替える |
| `log-archive` に書けない | 写しの遅れ 5 分 | DB の監査の行は書き続ける。照合は「確かめられていない」 | 追いつく |
| `watch` の停止 | `prod` からの逆向きの確かめ | 本番は続ける。承認の画面に、届いたかを確かめられないと出す | 見張りを直す |
| AppConfig が使えない | 取得の失敗 | 最後の値で動く。`legal.*` に値がないものは閉じたまま | 自動 |
| 照合の差（承認と署名） | 5 分ごと | SEV1。署名を止める | [signing-key-compromise.md](../runbooks/signing-key-compromise.md) |
| CI の停止・侵害 | 監査 | 配備を止める。`signing-prod` は自分で取りに行くので、押し込まれない | 道具を作り直す |

## 6. 上限

| 対象 | 値 |
| --- | --- |
| JIT の権限 | 2 時間。本番の DB と `signing-prod` は 4 時間 |
| CS が 1 日に開ける購入の記録 | 1 人 80 件。1 時間に 30 件でセキュリティに知らせる |
| 名前・連絡先を見る | 1 人 1 日 20 件 |
| 照合の遅れ | 件数 15 分、全部 1 日 |
| 使うリージョン | 東京と大阪 |
| 見張りの実機 | 200 台（[enforcement.md](enforcement.md) が正本） |

## 7. セキュリティ

境界は 4.1 節、脅威は 4.2 節、権限は 4.3 節に書いた。ほかに次を行う。

- 外部のペンテストを GA の前と年 1 回。範囲は、開発者の画面、端末のクライアント、`analysis-prod` からの脱出、`signing-service` の API。
- 外の研究者からの知らせの窓口を持ち、受け取りの返事を 3 営業日以内に出す。悪いアプリの知らせは、`enforcement` の案件にする。
- 漏えいの届け出の要否と期限は、法務の L9 の結論に従う。

## 8. テスト

- 決定表：DT-OPS-1（ADR-0095）、DT-OPS-2 の全行と、表にない組の拒否。
- 性質：

| ID | 性質 |
| --- | --- |
| PROP-OPS-1 | DT-OPS-1 にないアカウントの組の通信は、どの役割からも通らない |
| PROP-OPS-2 | 任意の操作の列で、監査の行のない変更がなく、鎖が切れない |
| PROP-OPS-3 | 任意の時点と写しの遅れで東京を切っても、公開した一覧の連番は重ならず、行が消えない |
| PROP-OPS-4 | 人とアプリの組が、決めた 4 つの場所の外に出ない |

- 障害の注入（検証の環境）：東京の切り離し、AZ の停止、`log-archive` の拒否、心拍の停止、承認のない署名 1 件。
- エージェントの身分で、DT-OPS-2 の全操作を毎日試し、すべて拒まれる。
- 負荷：購入 300 件/秒と停止の公開を同時に行い、停止の経路の速さが変わらないこと。

## 9. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E1 | `aws-accounts-and-network` | ADR-0095、DT-OPS-1 の IAM の検査 |
| E1 | `operator-access-and-audit-log` | DT-OPS-2、JIT、監査の鎖 |
| E1 | `agent-identity-deny-tests` | 毎日の拒否の試験 |
| E1 | `data-class-registry-and-log-allowlist` | 区分の CI、組の走査 |
| E1 | `watch-account-and-heartbeats` | 見張りの土台。実機は E8・E9 で足す |
| E6 | `signing-ledger-reconciliation` | `signing-and-keys` の Story に、`security` のアカウントでの 5 分ごとの件数の照合を足す |
| E6 | `reproducible-build-for-verify-and-signing` | 2 つの系でのビルド |
| E9 | `stop-path-failover` | `catalog` の先の昇格、連番の決定、欠けた行の書き戻し |
| E18 | `load-and-dr-drill` | 停止の案件を開いたままの切り替え、購入の復元 |
| E18 | `retention-sweeper` | `legal.retention` の後 |

## 10. 未決の問い（intent へ）

新しい PM の判断待ちはない。次は、今ある問いに含めた（[intent.md](../intent.md)）。

- L9：保持の期間（4.6 節の草案）と、漏えいの届け出。
- P11（2026-12-23 に決定）：承認の責任者は、2 系統・各 4 人の輪番にし、4.3 節の「同じ人が同時に持てない組」を満たす。

## 11. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/security-and-operations.md](data-model/security-and-operations.md) に移した。下の表の案は、提案の記録である。

- **quality.md**：性質に PROP-OPS、表駆動に DT-OPS を足す。E1 の合否に「DT-OPS-1 の外の経路が 0」、E18 に「停止の案件を開いたままの切り替えで 30 分」を足す。
- **runbooks**：
  - [disaster-recovery.md](../runbooks/disaster-recovery.md) の順は、ADR-0098 に合わせて `catalog` → `ledger` → `commerce` にした。連番を決める手順と、欠けた行の書き戻しも入れた。
  - 新しい手順：`watch-heartbeat-lost.md`、`audit-chain-broken.md`、`linkage-found-in-logs.md`。
  - 定期作業：JIT の権限の抜き取り（毎日）、役割の組の見直し（四半期）、承認のない署名の注入（毎月）。
- **data-model**：

| 表 | クラスタ | 主な列 |
| --- | --- | --- |
| `audit_events` | 3 つすべて | `seq`、`occurred_at`、`operator_id`、`case_id`、`operation`、`approver_ids`、`reason_code`、`prev_hash`、`hash` |
| `jit_grants` | `catalog` | `grant_id`、`operator_id`、`case_id`、`operation`、`approved_by`、`expires_at` |
| `operator_roles` | `catalog` | `operator_id`、`role`、`granted_by`。同時に持てない組を制約で拒む |
| `reconciliation_runs` | `security` のアカウント | `kind`、`window`、`approvals_count`、`ledger_count`、`kms_count`、`result` |
| `data_class_registry` | リポジトリの表（CI が読む） | 表・欄・ログの種類ごとの区分と期間 |

- **端末の手元の状態**：取得と更新の記録、7 日分。
