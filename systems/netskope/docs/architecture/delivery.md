# Delivery: Netskope

CI/CD、PoP への段階の出し方（PoP ごと・機械ごと・drain）、バンドルの公開の手順、クライアントの段階の配布、制御の面のデプロイ、フラグ。全体像は [README.md](README.md) にある。**リリースとロールバックの方針、時間帯と凍結の正本は Ops の [runbooks/README.md](../runbooks/README.md) の 3 節**で、ここにはそれを実現する仕組みを書く。

| 対象 | 決定 |
| --- | --- |
| PoP のリリースの単位、段、drain、自動のロールバック | [ADR-0077](../decisions/0077-pop-release-image-rings-and-auto-rollback.md) |
| 契約の互換の窓、共通のバンドルの段 | [ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md) |
| クライアントの系列と段階の配布 | [ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)（steering-and-client の領域） |
| テナントのポリシーのバンドルの公開 | [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)、[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) |
| 同じ形の先例 | [Coinbase の delivery.md](../../../coinbase/docs/architecture/delivery.md)、[Coinbase の ADR-0075](../../../coinbase/docs/decisions/0075-signed-config-bundles-for-policies-and-rules.md)（署名した設定のバンドル） |

## 1. 範囲

この領域が持つもの：

- 開発リポジトリの CI（TypeScript と Rust、参照の実装と模型、拒否の側、漏れの経路）と、守る物の CODEOWNERS。
- 成果物の作り方と署名（PoP のイメージ、制御の面のコンテナのイメージ、クライアントの包み、共通のバンドル）。
- PoP のイメージの段の出し方と自動のロールバック、制御の面のデプロイ、DB のスキーマの変更。
- 契約のバージョンの互換の窓。
- 共通のバンドル（目録・分類・脅威の情報・送り先の検証の根の一覧）の公開の手順と段。
- フラグ（`release.*`・`ops.*`・`legal.*`）の置き場所と扱い。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| テナントのポリシーのバンドルの公開の操作 | [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md)。本システムの側は出し方を変えない |
| クライアントの系列、段、入れ替えの時の扱い | steering-and-client（[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)） |
| 共通のバンドルの公開の頻度と、中身の回帰の試験 | saas-app-catalog-and-inline-casb、url-categories-and-threat-protection、tls-interception |
| PoP のネットワーク（BGP、回線）と HSM の変更の手順 | pop-and-network、tls-interception、infrastructure |
| 時間帯と凍結の値、SLO | [runbooks/README.md](../runbooks/README.md) |
| PoP の機械の数と、入れ替えの間に要る量 | capacity |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-004 | PoP の入れ替えで可用性を落とさない。入れ替えは機械ごとの drain で行う（予定の作業は数えないが、利用者の通信は止めない） |
| NFR-006 | デプロイの途中でも障害の時の振る舞いが決定表どおり。自動のロールバックの条件に「表との違い」を入れる |
| NFR-007、NFR-009 | 見張りのテナントと復号しない規則の見張りの失敗で、1 件で戻す |
| NFR-010 | ログの欠けを自動のロールバックの条件に入れる |
| runbooks の 3 節 | デプロイとリリースを分ける。判定・識別・照合・障害の時の規則をフラグにしない。PoP の段の順、2 つの PoP を同じ日に入れ替えない |
| [ADR-0013](../decisions/0013-agent-boundaries.md) | エージェントは本番に経路を持たず、バンドルを署名させられない。本番へのデプロイは Ops が承認する（作成者と別の人） |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| クライアントのリリース | 月ごとのリリースと「golden release」があり、golden release の間の変更をまとめて公開する（例：141.0.0 と 144.0.0 の間） | [Golden Release Updates between 141.0.0 and 144.0.0](https://docs.netskope.com/en/golden-release-updates-between-141-0-0-and-144-0-0)（2026-12-21。検索の結果の要約で確かめた） |
| クライアントの固定 | クライアントの構成で、特定のバージョン（hotfix のバージョンを含む）に自動で上げる設定がある | 同上 |
| 段階の配布の勧め | 検証の組と試しの組を最新の golden release に、全体を特定の golden release にする、という段の形を勧める | [Netskope Community の投稿](https://community.netskope.com/next-gen-swg-2/a-best-practice-guide-to-netskope-client-version-management-and-rollbacks-8060)（2026-12-21。公式の文書ではない） |
| データセンターの保守の知らせ | データセンターごとに予定の保守を公開の状況のページで知らせる | [trust.netskope.com](https://trust.netskope.com/)（2026-12-21。検索の結果の要約で確かめた） |
| データプレーンのデプロイの方式、段、ロールバック | 公式の資料で確かめられなかった | **未検証** |

本家のデプロイの方式は参考にしない。クライアントの系列（月ごとと長く保守するもの）の形は ADR-0018 が受けている。

## 4. 設計

### 4.1 変更からマージまで

開発リポジトリの流れは、ルートの [docs/process.md](../../../../docs/process.md) と [quality.md](../quality.md) の 2.3 節の確認ループに従う。

| 区分 | 場所 | CODEOWNERS（承認） |
| --- | --- | --- |
| 守る物の crate | `crates/failure-mode`、`crates/policy-eval`、`crates/tenant-context`、`crates/log-redact` | Dev のテックリードと QA（[roadmap.md](../roadmap.md) の `dev-repo-bootstrap`） |
| 契約 | `proto/`（バンドル、イベント、流れ、計測の許可の一覧） | Dev のテックリード |
| テストの正解 | `policy-ref`、`dlp-ref`、決定表の期待する値、DLP の試験のベクトル、署名の回帰の例、漏れの経路の表 | QA |
| アラートと SLI の規則 | `ops/alerts/` | Ops |
| 共通のバンドルの中身 | `catalog/`、`categories/` | それぞれの領域の Dev と QA |
| その他 | — | 作成者と別の Dev |

- エージェントは PR を作り、確認ループを回すが、承認しない。
- `main` へ直接 push しない。ブランチは変更ごとに切る（ルートの AGENTS.md）。

### 4.2 CI

| 段 | 中身 | いつ |
| --- | --- | --- |
| 速い検査 | lint、型、`cargo fmt`、`clippy -D warnings`、依存の禁止の一覧（プロキシの製品の crate）、`unsafe` の禁止、計測の項目の lint（[ADR-0071](../decisions/0071-pop-telemetry-path-and-schema.md)） | PR |
| 単体と表駆動 | Vitest、cargo test、DT-FAIL・DT-TLS・DT-DLP・DT-APP・DT-POL・DT-ADM | PR |
| 性質と参照の比べ | proptest・fast-check、`policy-ref`・`dlp-ref`（各 2,000 試行） | PR。夜間は各 20 万試行 |
| 拒否の側と漏れ | TLS・HTTP・証明書・バンドルの拒否、漏れの経路の表 | PR |
| 契約の互換 | 受け手の N と N−1 に作り手の見本を流す（DT-DEL-002、ADR-0078） | `proto/` に触れた PR |
| テストの緩和の検出 | テストの削除・skip・期待する値の緩和を見つける | PR |
| 結合 | 手元の PoP（コンテナの組）、`client-sim`・`scan-sim`・`saas-sim`、Testcontainers | PR（変わった範囲）、夜間（全部） |
| 障害の注入、互換、負荷（縮めた規模）、ファジング | [quality.md](../quality.md) の 2.2 節 | 夜間 |
| アラートの注釈 | すべてのアラートが手順の URL を持つ（[observability.md](observability.md) の 4.7 節） | `ops/alerts/` に触れた PR |

- 性質・参照の比べ・障害の注入の失敗は、再実行で緑にしない。縮めたシードを回帰に足してから直す（quality.md の 2.3 節）。

### 4.3 成果物と署名

| 成果物 | 作り方 | 署名 | 置き場所 |
| --- | --- | --- | --- |
| PoP のイメージ | `main` のコミットから再現できる形で作る。OS、5 つの Rust のサービス、`scan-broker` と提供者の SDK、`pop-otel`、機械の設定 | コードの署名の鍵（署名の境界。人の承認で鍵を使う） | 成果物の保管（東京）から専用線で PoP の手元の保管へ |
| 制御の面のコンテナのイメージ | 同じコミットから | コンテナの署名 | ECR（東京、写しは大阪） |
| クライアントの包み | ADR-0018 | OS の提供者の署名と、本システムのコードの署名の鍵 | 配布の CDN |
| 共通のバンドル | `catalog-service` が `main` の中身から作る | バンドルの署名の鍵（2 人の承認。ADR-0013） | バンドルの保管 |
| テナントのポリシーのバンドル | `policy-service`（管理者の公開） | バンドルの署名の鍵（管理者の再認証。ADR-0034） | 同上 |

- 依存の部品の一覧（SBOM）を成果物ごとに作り、提供者の SDK のバージョンを含める。
- エージェントの資格は、署名の境界のどの鍵も使えない（ADR-0013）。

### 4.4 デプロイの経路

```mermaid
flowchart LR
    pr["PR とマージ"]
    ci["CI と成果物の作成"]
    art[("成果物の保管<br/>署名つき")]
    cpv["制御の面 検証"]
    cpp["制御の面 本番<br/>5%・25%・100%"]
    r0["R0 検証の PoP"]
    r1["R1 本番の 1 台<br/>見張りの端末だけ"]
    r2["R2 同じ 1 台<br/>通常の通信"]
    r3["R3 その PoP の残り<br/>25% ずつ"]
    r4["R4 もう 1 つの PoP<br/>翌営業日以降"]
    cl["クライアント<br/>ADR-0018 の段"]

    pr --> ci --> art
    art --> cpv --> cpp
    art --> r0 --> r1 --> r2 --> r3 --> r4
    art --> cl
```

- 制御の面と PoP とクライアントは、別々に出す。互いの順序は契約の互換の窓（4.6 節）で決まる。
- どの経路も、本番への段は Ops が承認する（作成者と別の人）。

### 4.5 PoP のイメージの入れ替え

[ADR-0077](../decisions/0077-pop-release-image-rings-and-auto-rollback.md) で決める。リリースの単位は署名した 1 つの不変のイメージで、機械を drain してから A/B の区画で切り替える。各段の進め方を下の決定表（DT-DEL-001）で決める。表を正とする。

| # | 段 | 条件 | 次 |
| --- | --- | --- | --- |
| 1 | R0 | 結合・障害の注入・互換の試験が緑 | Ops の承認で R1 |
| 2 | R1 | 30 分、見張りの試しの全件が期待どおり | R2 |
| 3 | R2 | 30 分、自動のロールバックの条件（ADR-0077 の表）に当たらない | R3 |
| 4 | R3 | 組ごとに 10 分の比べで条件に当たらない | 次の組。最後の組の後に PoP の全体で 30 分 |
| 5 | R3 の最後 | 30 分、条件に当たらない | R4 を翌営業日以降に予約 |
| 6 | どれでも | 条件に当たる | その段の新しいイメージの機械を前の区画に戻し、止める。[runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 7 | どれでも | 時間帯の終わり（23 時）までに操作を終えられない | 今の段で止め、混ざった状態のまま次の時間帯に続ける（契約の互換の窓の中） |
| 8 | どれでも | 凍結の期間（[runbooks/README.md](../runbooks/README.md) の 3.1 節） | 始めない。修正だけ、作成者と別の Ops の承認で進める |

機械の drain の流れは次のとおり。

```mermaid
sequenceDiagram
    participant D as deploy-orchestrator
    participant LB as PoP の中の負荷の分散
    participant M as 機械 M1
    participant C as クライアント

    D->>LB: M1 を外す（新しい流れを送らない）
    C->>LB: 新しい流れ
    LB->>C: 別の機械へ
    Note over M: 今の流れは最長 10 分で終わるのを待つ
    D->>M: 残りの流れを切る
    C->>LB: 切れた流れを開き直す（同じ PoP の別の機械）
    D->>M: B の区画に新しいイメージを書き、切り替えて起動
    M->>M: 署名を確かめ、バンドルを取り、受け入れの検査
    D->>LB: M1 を戻す
```

- 新しいイメージの機械は、バンドル（ポリシー、ID の差分、共通のバンドル）を取り終えて受け入れの検査に通るまで受け入れに戻らない（[policy-model-and-engine.md](policy-model-and-engine.md) の 5 節）。

### 4.6 契約の互換

[ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md) で決める。契約ごとにメジャーのバージョンを持ち、受け手は N と N−1 を受け、作り手は動いている最も古い受け手に合わせて作る。メジャーを上げる変更は 2 回のリリースにまたがる。

```mermaid
sequenceDiagram
    participant CP as policy-service（作り手）
    participant T as PoP 東京
    participant O as PoP 大阪

    Note over CP,O: 形のメジャー 3 で作り、両 PoP が 3 を読む
    T->>T: リリース 1：3 と 4 を読むイメージに入れ替え（火曜）
    O->>O: リリース 1 に入れ替え（水曜）
    CP->>CP: 全機械の報告で最も古い受け手が 4 を読めると確かめる
    CP->>CP: メジャー 4 で作り始める
    T->>T: リリース 2：4 と 5 を読む（3 の受け取りを消す）
```

### 4.7 バンドルの公開

| バンドル | 公開する人 | 承認と署名 | 段 | 戻し |
| --- | --- | --- | --- | --- |
| テナントのポリシーのバンドル | テナントの管理者 | 管理者の再認証（ADR-0034） | テナントの組への段階の適用（ADR-0037） | バージョンの履歴から 1 回の操作 |
| ID の差分 | `identity-sync`（自動） | 境界が出どころを確かめて自動（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） | なし | なし（IdP を写す） |
| 目録・分類・脅威の情報・根の一覧（共通のバンドル） | 本システムの Dev | 2 人の承認（ADR-0013）。平日 12〜13 時（runbooks の 3.1 節） | 検証の PoP → 本番の見張りのテナント（`t_canary`）→ 30 分後に全テナント（`t_all`）（ADR-0078） | 前の中身を新しい連番で署名し直す |

- 共通のバンドルの公開の前に、それぞれの領域の回帰の試験（署名の回帰の例、分類の比べ）を CI で通す。
- `ops.catalog_publish_enabled` と `ops.policy_publish_enabled` は止めるだけで、止めると今のバンドルのまま執行する（runbooks の 2 節）。

### 4.8 制御の面のデプロイとスキーマ

- Fargate のサービスは、検証 → 本番の 5% → 25% → 100% の重みで出す（runbooks の 3 節）。各段の自動のロールバックの条件は、管理の画面の 5xx と遅れ、`policy-service` の翻訳の失敗の率、公開から適用までの時間、`siem-export` の遅れ。
- DB のスキーマの変更は、広げる段（列・表を足す、新旧の両方を書く）と縮める段（古いものを消す）を別のリリースに分ける。マイグレーションは広げる段だけを戻さずに済む形にし、前のバージョンが今の DB で動く（runbooks の 3 節）。
- 制御の面の停止はデータプレーンの執行に影響しないので、制御の面のデプロイは PoP の時間帯と独立に、平日 10〜17 時に行う（runbooks の 3.1 節）。

### 4.9 フラグ

| 種類 | 置き場所 | 読み手 | 扱い |
| --- | --- | --- | --- |
| `release.*`（kebab-case） | AWS AppConfig | 制御の面、`pop-agent` | 未完成の振る舞いを隠す。100% の後 30 日で消す。判定・識別・照合・障害の時の規則には使わない |
| `ops.*`（snake_case） | AWS AppConfig | 制御の面、`pop-agent`、`gslb` | 止めるだけ。開けるのは作成者と別の 2 人の承認（runbooks の 2 節） |
| `legal.*` | AWS AppConfig（法務の結論を入れる値） | 制御の面、バンドルの翻訳 | 結論の前は本番で無効。変更は法務の承認 |

- PoP の側は、`pop-agent` が AppConfig の値を取りに行き、手元にためる。取れないときは最後の値で動く（制御の面の障害で執行を変えない。ADR-0004）。
- フラグの値を判定に使うのは、`ops.*` の止める操作（drain、公開の停止、後での検査の停止、影の評価の停止）だけにする。

### 4.10 例：PoP のイメージ `pop-2027.03.2` の入れ替え

東京の PoP のプロキシの機械を 8 台（M1〜M8）と仮に置く（台数は capacity の領域で決める）。火曜の 20 時に始める。

| 時刻 | 段 | 操作と判定 |
| --- | --- | --- |
| 20:00〜20:12 | R1 の準備 | M1 を drain（流れの 98% が 6 分で終わり、残りを 10 分で切る）。B の区画に書いて起動、バンドルを取り受け入れの検査 |
| 20:12〜20:42 | R1 | M1 は見張りの端末だけを受ける。見張りの試し 6 回 × 端末 5 台の全件が期待どおり |
| 20:42〜21:12 | R2 | M1 に通常の通信。古い機械（M2〜M8）と比べて、足す遅れの p99 は 3.1ms（古い機械 3.0ms、1.2 倍の内）、再起動 0、`inspection_skipped` は同じ率、ログの欠け 0 |
| 21:12〜21:34 | R3 の組 1（M2、M3） | drain と切り替え 12 分、比べ 10 分 |
| 21:34〜21:56 | R3 の組 2（M4、M5） | 同上 |
| 21:56〜22:18 | R3 の組 3（M6、M7） | 同上 |
| 22:18〜22:40 | R3 の組 4（M8） | 同上。操作は 23 時の前に終わる |
| 22:40〜23:10 | R3 の最後 | PoP の全体で 30 分、新しいイメージだけで条件に当たらない |
| 水曜 20:00〜 | R4 | 大阪の PoP で R1〜R3 を繰り返す |

- 同時に外す機械は 2 台（25%）まで。20 時台の東京の PoP の通信は、残りの 6 台で受けられることを capacity の見込みで確かめてから始める。
- もし R2 で M1 の `inspection_skipped`（DLP の内側の検査）の率が古い機械の 2.4 倍になったら、M1 を A の区画に戻し、ここで止める。大阪には出さない。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 自動のロールバックの条件に当たる | `deploy-orchestrator` の比べ | その段の新しいイメージの機械を前の区画に戻し、止める | [runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 前の区画でも起動しない | 機械の受け入れの検査 | 機械を受け入れから外したままにする（PoP の残りで受ける） | 機械の入れ替え（pop-and-network の領域） |
| `deploy-orchestrator` の停止 | 心拍 | 段の途中で止まる。混ざった状態のまま執行は続く（契約の互換の窓の中） | 起動し直して続ける |
| 専用線の障害で成果物を取れない | 機械の取得の失敗 | 入れ替えを始めない | 復旧の後に始める |
| 共通のバンドルの誤り（見張りのテナントで見つかる） | 見張りの失敗、当たらない率 | `t_all` の前に戻しのバンドルを出す。`ops.catalog_publish_enabled` を止める | [runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) |
| 署名の境界の停止 | 署名の要求の失敗 | 成果物とバンドルの公開が止まる。執行は今のまま | 境界の復旧 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 同時に外す機械 | PoP の 25% まで | ADR-0077 |
| drain の期限 | 10 分 | ADR-0077 |
| 2 つの PoP の入れ替え | 同じ日にしない | runbooks の 3 節 |
| 契約の受け手が読むメジャー | N と N−1 | ADR-0078 |
| SIEM の書き出しの古い形の終わり | 6 か月前に知らせる | ADR-0078 |
| 共通のバンドルの `t_canary` と `t_all` の間 | 30 分（既定） | ADR-0078 |
| `release.*` の寿命 | 100% の後 30 日 | runbooks の 3 節 |

## 7. セキュリティ

- 成果物とバンドルは署名の境界の鍵で署名し、機械とクライアントと PoP は署名を確かめてから使う。エージェントはどの鍵も使えない（ADR-0013）。
- 本番へのデプロイは Ops が承認し、作成者は承認できない。凍結の中の修正は、作成者と別の Ops の承認（runbooks の 3 節）。
- 守る物の crate、契約、テストの正解の変更は、CODEOWNERS の承認を要する（4.1 節）。
- PoP の機械は、PoP の管理ネットワークからだけ成果物を受け取る。`deploy-orchestrator` は PoP の管理ネットワークの中で動き、エージェントは経路を持たない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-DEL-001 | 決定表 | 4.5 節の段の進め方の全行。検証の PoP で、各条件を注入して前の区画に戻ることを確かめる |
| DT-DEL-002 | 契約の試験 | 受け手の N と N−1 に作り手の見本を流し、同じ判定と記録になる（ADR-0078） |
| PROP-DEL-001 | 性質 | 任意の段の進め方で、同時に外す機械が 25% を超えず、2 つの PoP が同じ日に入れ替わらない |
| PROP-DEL-002 | 性質 | 共通のバンドルの段：見張りのテナントは `t_canary`、他は `t_all` から新しいバンドル。戻しのバンドルで前の中身に戻る |
| — | 訓練 | 毎月の PoP の drain と切り替えの訓練に、イメージの戻しを含める（runbooks の 5 節） |
| — | CI | 作り手が、動いている最も古い受け手より新しいメジャーで作ろうとしたら拒む |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `ci-pipeline-baseline` | E1 | 4.2 節の CI の段、テストの緩和の検出、CODEOWNERS |
| `artifact-signing`（新） | E1 | 成果物の署名（コードの署名の鍵を署名の境界に）、SBOM |
| `pop-image-build`（新） | E2 | PoP のイメージの再現できる作り方、A/B の区画 |
| `pop-deploy-orchestrator`（新） | E16 | 段の進め方（DT-DEL-001）、機械の drain、比べの判定、自動のロールバック |
| `contract-compat`（新） | E1 | 契約のメジャー、N と N−1 の受け手、作り手の検査（DT-DEL-002） |
| `shared-bundle-rings`（新） | E9 | 共通のバンドルの `t_canary`・`t_all`、戻しのバンドル（PROP-DEL-002） |
| `control-plane-deploy`（新） | E1 | Fargate の重みの段、自動のロールバック、広げる段と縮める段のマイグレーション |
| `flags-and-legal-config` | E1 | AppConfig のフラグ、`pop-agent` の手元の写し |

## 10. 未決の問い（intent へ）

- **PoP の機械の台数と入れ替えの組の大きさ（Ops・capacity）**：25% ずつの入れ替えで、時間帯の中に PoP の全台を終えられるかは、機械の台数で決まる。capacity の領域の結果で見直す。
- **共通のバンドルの段の時間（Dev・QA）**：脅威の情報（悪いドメイン）のバンドルにも 30 分の段を当てるか。url-categories-and-threat-protection の領域で決める。
- **SIEM の書き出しの古い形の保守の期間（P24。2026-12-23 に PM が決定）**：6 か月で始める。顧客の SIEM の変更の周期で確かめる。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に、デリバリーの DT-DEL・PROP-DEL を足す。
- 2.2 節のレベルの表に「契約の互換（受け手の N と N−1）」の行を足す。

**runbooks**

- 3 節の「自動のロールバックの条件」に、閾値（ADR-0077 の表：古い機械の 1.2 倍か 20ms、2 倍、0.01%、見張りと再起動と表との違いは 1 件）を足すか、この文書へのリンクを足す。
- 3 節の「PoP への段階の出し方」に、R3 は 25% ずつ、1 組 10 分の比べ、最後に PoP の全体で 30 分と足す。drain の期限 10 分を足す。
- 3 節の「バンドルの公開」に、共通のバンドルの `t_canary`・`t_all` と戻しのバンドルを足す。
- [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) の対処 2 に、A/B の区画での戻しを足す。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `pop_releases` | イメージのバージョン、コミット、署名、SBOM の参照、作った時刻 | 成果物の保管と Aurora |
| `pop_rollouts` | イメージのバージョン、PoP、段、機械の組、始めと終わり、判定、承認者 | Aurora |
| `pop_machines`（旧 `machine_images`。pop-and-network と security の機械の表と 1 つにした。[data-model.md](data-model.md) の 7 節の N4） | `pop_id`、`machine_id`、A と B の区画のイメージ、使っている区画 | Aurora（`pop-agent` の報告） |
| `contract_versions` | 契約、メジャー、作り手が今作るメジャー、受け手の最も古いメジャー | Aurora |
| `shared_bundles` | 種類、`bundle_seq`、内容のハッシュ、`t_canary`、`t_all`、承認者 2 人 | Aurora とバンドルの保管 |
