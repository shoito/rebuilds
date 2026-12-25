# Delivery: Netskope

CI/CD、PoP への段階的なリリース方法（PoP ごと・サーバーごと・drain）、バンドルの公開手順、クライアントの段階的な配布、コントロールプレーンのデプロイ、フラグ。全体像は [README.md](README.md) にある。**リリースとロールバックの方針、時間帯と凍結の正本は Ops の [runbooks/README.md](../runbooks/README.md) の 3 節**で、ここにはそれを実現する仕組みを書く。

| 対象 | 決定 |
| --- | --- |
| PoP のリリースの単位、段階、drain、自動ロールバック | [ADR-0077](../decisions/0077-pop-release-image-rings-and-auto-rollback.md) |
| 契約の互換期間、共通バンドルの段階 | [ADR-0078](../decisions/0078-contract-compat-window-and-shared-bundle-rings.md) |
| クライアントの系列と段階的な配布 | [ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)（steering-and-client の領域） |
| テナントのポリシーバンドルの公開 | [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)、[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) |
| 同じ形の先例 | [Coinbase の delivery.md](../../../coinbase/docs/architecture/delivery.md)、[Coinbase の ADR-0075](../../../coinbase/docs/decisions/0075-signed-config-bundles-for-policies-and-rules.md)（署名した設定のバンドル） |

## 1. 範囲

この領域が持つもの：

- 開発リポジトリの CI（TypeScript と Rust、参照実装とモデル、異常系、漏れの経路）と、保護対象の CODEOWNERS。
- 成果物の作り方と署名（PoP のイメージ、コントロールプレーンのコンテナイメージ、クライアントのラップ済みの鍵、共通バンドル）。
- PoP のイメージの段階的なリリース方法と自動ロールバック、コントロールプレーンのデプロイ、DB のスキーマ変更。
- 契約のバージョンの互換期間。
- 共通バンドル（カタログ・分類・脅威情報・送信先の検証のルートの一覧）の公開の手順と段階。
- フラグ（`release.*`・`ops.*`・`legal.*`）の置き場所と扱い。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| テナントのポリシーバンドルの公開の操作 | [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md)。本システム側は出し方を変えない |
| クライアントの系列、段階、入れ替えの時の扱い | steering-and-client（[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)） |
| 共通バンドルの公開頻度と、中身の回帰の試験 | saas-app-catalog-and-inline-casb、url-categories-and-threat-protection、tls-interception |
| PoP のネットワーク（BGP、回線）と HSM の変更の手順 | pop-and-network、tls-interception、infrastructure |
| 時間帯と凍結の値、SLO | [runbooks/README.md](../runbooks/README.md) |
| PoP のサーバーの数と、入れ替えの間に必要な量 | capacity |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-004 | PoP の入れ替えで可用性を落とさない。入れ替えはサーバーごとの drain で行う（予定の作業は数えないが、利用者の通信は止めない） |
| NFR-006 | デプロイの途中でも障害時の振る舞いが決定表どおり。自動ロールバックの条件に「表との違い」を入れる |
| NFR-007、NFR-009 | 監視用テナントと復号しない規則の監視失敗で、1 件で戻す |
| NFR-010 | ログの欠落を自動ロールバックの条件に入れる |
| runbooks の 3 節 | デプロイとリリースを分ける。判定・識別・照合・障害時の規則をフラグにしない。PoP の段階の順、2 つの PoP を同じ日に入れ替えない |
| [ADR-0013](../decisions/0013-agent-boundaries.md) | エージェントは本番に経路を持たず、バンドルを署名させられない。本番へのデプロイは Ops が承認する（作成者と別の人） |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| クライアントのリリース | 月ごとのリリースと「golden release」があり、golden release の間の変更をまとめて公開する（例：141.0.0 と 144.0.0 の間） | [Golden Release Updates between 141.0.0 and 144.0.0](https://docs.netskope.com/en/golden-release-updates-between-141-0-0-and-144-0-0)（2026-12-21。検索結果の要約で確認した） |
| クライアントの固定 | クライアントの構成で、特定のバージョン（hotfix のバージョンを含む）に自動で上げる設定がある | 同上 |
| 段階的な配布の勧め | 検証の組とテストの組を最新の golden release に、全体を特定の golden release にする、という段階の形を勧める | [Netskope Community の投稿](https://community.netskope.com/next-gen-swg-2/a-best-practice-guide-to-netskope-client-version-management-and-rollbacks-8060)（2026-12-21。公式文書ではない） |
| データセンターの保守の通知 | データセンターごとに予定の保守を公開状況のページで通知する | [trust.netskope.com](https://trust.netskope.com/)（2026-12-21。検索結果の要約で確認した） |
| データプレーンのデプロイ方式、段階、ロールバック | 公式資料で確認できなかった | **未検証** |

本家のデプロイ方式は参考にしない。クライアントの系列（月ごとと長く保守するもの）の形は ADR-0018 が受けている。

## 4. 設計

### 4.1 変更からマージまで

開発リポジトリのフローは、ルートの [docs/process.md](../../../../docs/process.md) と [quality.md](../quality.md) の 2.3 節の確認ループに従う。

| 区分 | 場所 | CODEOWNERS（承認） |
| --- | --- | --- |
| 保護対象の crate | `crates/failure-mode`、`crates/policy-eval`、`crates/tenant-context`、`crates/log-redact` | Dev のテックリードと QA（[roadmap.md](../roadmap.md) の `dev-repo-bootstrap`） |
| 契約 | `proto/`（バンドル、イベント、フロー、計測の許可リスト） | Dev のテックリード |
| テストの正解 | `policy-ref`、`dlp-ref`、決定表の期待する値、DLP のテストベクトル、署名の回帰の例、漏れの経路の表 | QA |
| アラートと SLI の規則 | `ops/alerts/` | Ops |
| 共通バンドルの中身 | `catalog/`、`categories/` | それぞれの領域の Dev と QA |
| その他 | — | 作成者と別の Dev |

- エージェントは PR を作り、確認ループを回すが、承認しない。
- `main` へ直接 push しない。ブランチは変更ごとに切る（ルートの AGENTS.md）。

### 4.2 CI

| 段階 | 中身 | いつ |
| --- | --- | --- |
| 速い検査 | lint、型、`cargo fmt`、`clippy -D warnings`、依存の禁止リスト（プロキシの製品の crate）、`unsafe` の禁止、計測の項目の lint（[ADR-0071](../decisions/0071-pop-telemetry-path-and-schema.md)） | PR |
| 単体と表駆動 | Vitest、cargo test、DT-FAIL・DT-TLS・DT-DLP・DT-APP・DT-POL・DT-ADM | PR |
| 性質と参照の比較 | proptest・fast-check、`policy-ref`・`dlp-ref`（各 2,000 試行） | PR。夜間は各 20 万試行 |
| 異常系と漏れ | TLS・HTTP・証明書・バンドルの拒否、漏れの経路の表 | PR |
| 契約の互換 | 受け手の N と N−1 に作り手のサンプルを流す（DT-DEL-002、ADR-0078） | `proto/` に触れた PR |
| テストの緩和の検出 | テストの削除・skip・期待する値の緩和を見つける | PR |
| 結合 | ローカルの PoP（コンテナの組）、`client-sim`・`scan-sim`・`saas-sim`、Testcontainers | PR（変わった範囲）、夜間（すべて） |
| 障害注入、互換、負荷（縮めた規模）、ファジング | [quality.md](../quality.md) の 2.2 節 | 夜間 |
| アラートの注釈 | すべてのアラートが手順の URL を持つ（[observability.md](observability.md) の 4.7 節） | `ops/alerts/` に触れた PR |

- 性質・参照の比較・障害注入の失敗は、再実行で緑にしない。縮めたシードを回帰に追加してから直す（quality.md の 2.3 節）。

### 4.3 成果物と署名

| 成果物 | 作り方 | 署名 | 置き場所 |
| --- | --- | --- | --- |
| PoP のイメージ | `main` のコミットから再現できる形で作る。OS、5 つの Rust のサービス、`scan-broker` と提供者の SDK、`pop-otel`、サーバーの設定 | コードの署名鍵（署名の境界。人の承認で鍵を使う） | 成果物の保管（東京）から専用線で PoP のローカルの保管へ |
| コントロールプレーンのコンテナイメージ | 同じコミットから | コンテナの署名 | ECR（東京、コピーは大阪） |
| クライアントの包み | ADR-0018 | OS の提供者の署名と、本システムのコードの署名鍵 | 配布の CDN |
| 共通バンドル | `catalog-service` が `main` の中身から作る | バンドルの署名鍵（2 人の承認。ADR-0013） | バンドルの保管 |
| テナントのポリシーバンドル | `policy-service`（管理者の公開） | バンドルの署名鍵（管理者の再認証。ADR-0034） | 同上 |

- 依存の部品一覧（SBOM）を成果物ごとに作り、提供者の SDK のバージョンを含める。
- エージェントの資格情報は、署名の境界のどの鍵も使えない（ADR-0013）。

### 4.4 デプロイの経路

```mermaid
flowchart LR
    pr["PR とマージ"]
    ci["CI と成果物の作成"]
    art[("成果物の保管<br/>署名付き")]
    cpv["コントロールプレーン 検証"]
    cpp["コントロールプレーン 本番<br/>5%・25%・100%"]
    r0["R0 検証の PoP"]
    r1["R1 本番の 1 台<br/>監視用の端末だけ"]
    r2["R2 同じ 1 台<br/>通常の通信"]
    r3["R3 その PoP の残り<br/>25% ずつ"]
    r4["R4 もう 1 つの PoP<br/>翌営業日以降"]
    cl["クライアント<br/>ADR-0018 の段"]

    pr --> ci --> art
    art --> cpv --> cpp
    art --> r0 --> r1 --> r2 --> r3 --> r4
    art --> cl
```

- コントロールプレーンと PoP とクライアントは、別々に出す。互いの順序は契約の互換期間（4.6 節）で決まる。
- どの経路も、本番への段階は Ops が承認する（作成者と別の人）。

### 4.5 PoP のイメージの入れ替え

[ADR-0077](../decisions/0077-pop-release-image-rings-and-auto-rollback.md) で決める。リリースの単位は署名した 1 つの不変のイメージで、サーバーを drain してから A/B の区画で切り替える。各段階の進め方を下の決定表（DT-DEL-001）で決める。表を正とする。

| # | 段階 | 条件 | 次 |
| --- | --- | --- | --- |
| 1 | R0 | 結合・障害注入・互換性テストが緑 | Ops の承認で R1 |
| 2 | R1 | 30 分、監視テストの全件が期待どおり | R2 |
| 3 | R2 | 30 分、自動ロールバックの条件（ADR-0077 の表）に当たらない | R3 |
| 4 | R3 | 組ごとに 10 分の比較で条件に当たらない | 次の組。最後の組の後に PoP の全体で 30 分 |
| 5 | R3 の最後 | 30 分、条件に当たらない | R4 を翌営業日以降に予約 |
| 6 | どれでも | 条件に当たる | その段階の新しいイメージのサーバーを前の区画に戻し、止める。[runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 7 | どれでも | 時間帯の終わり（23 時）までに操作を終えられない | 現在の段階で止め、混ざった状態のまま次の時間帯に続ける（契約の互換期間の中） |
| 8 | どれでも | 凍結の期間（[runbooks/README.md](../runbooks/README.md) の 3.1 節） | 始めない。修正だけ、作成者と別の Ops の承認で進める |

サーバーの drain のフローは次のとおり。

```mermaid
sequenceDiagram
    participant D as deploy-orchestrator
    participant LB as PoP の中の負荷の分散
    participant M as サーバー M1
    participant C as クライアント

    D->>LB: M1 を外す（新しいフローを送らない）
    C->>LB: 新しいフロー
    LB->>C: 別のサーバーへ
    Note over M: 既存のフローは最長 10 分で終わるのを待つ
    D->>M: 残りのフローを切る
    C->>LB: 切れたフローを開き直す（同じ PoP の別のサーバー）
    D->>M: B の区画に新しいイメージを書き、切り替えて起動
    M->>M: 署名を検証し、バンドルを取り、受け入れの検査
    D->>LB: M1 を戻す
```

- 新しいイメージのサーバーは、バンドル（ポリシー、ID の差分、共通バンドル）を取り終えて受け入れの検査に通るまで受け入れに戻らない（[policy-model-and-engine.md](policy-model-and-engine.md) の 5 節）。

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
    CP->>CP: 全サーバーの報告で最も古い受け手が 4 を読めると確認する
    CP->>CP: メジャー 4 で作り始める
    T->>T: リリース 2：4 と 5 を読む（3 の受け取りを消す）
```

### 4.7 バンドルの公開

| バンドル | 公開する人 | 承認と署名 | 段階 | ロールバック |
| --- | --- | --- | --- | --- |
| テナントのポリシーバンドル | テナントの管理者 | 管理者の再認証（ADR-0034） | テナントのグループへの段階的な適用（ADR-0037） | バージョン履歴から 1 回の操作 |
| ID の差分 | `identity-sync`（自動） | 境界が出どころを確認して自動（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） | なし | なし（IdP をコピーする） |
| カタログ・分類・脅威情報・ルートの一覧（共通バンドル） | 本システムの Dev | 2 人の承認（ADR-0013）。平日 12〜13 時（runbooks の 3.1 節） | 検証の PoP → 本番の監視用テナント（`t_canary`）→ 30 分後に全テナント（`t_all`）（ADR-0078） | 前の中身を新しい連番で署名し直す |

- 共通バンドルの公開前に、それぞれの領域の回帰の試験（署名の回帰の例、分類の比較）を CI で通す。
- `ops.catalog_publish_enabled` と `ops.policy_publish_enabled` は止めるだけで、止めると現在のバンドルのまま適用する（runbooks の 2 節）。

### 4.8 コントロールプレーンのデプロイとスキーマ

- Fargate のサービスは、検証 → 本番の 5% → 25% → 100% の重みで出す（runbooks の 3 節）。各段階の自動ロールバックの条件は、管理画面の 5xx と遅れ、`policy-service` の翻訳の失敗率、公開から適用までの時間、`siem-export` の遅れ。
- DB のスキーマ変更は、広げる段（列・表を追加する、新旧の両方を書く）と縮める段（古いものを消す）を別のリリースに分ける。マイグレーションは広げる段階だけを戻さずに済む形にし、前のバージョンが現在の DB で動く（runbooks の 3 節）。
- コントロールプレーンの停止はデータプレーンのポリシーの適用に影響しないので、コントロールプレーンのデプロイは PoP の時間帯と独立に、平日 10〜17 時に行う（runbooks の 3.1 節）。

### 4.9 フラグ

| 種類 | 置き場所 | 読み手 | 扱い |
| --- | --- | --- | --- |
| `release.*`（kebab-case） | AWS AppConfig | コントロールプレーン、`pop-agent` | 未完成の振る舞いを隠す。100% の後 30 日で消す。判定・識別・照合・障害時の規則には使わない |
| `ops.*`（snake_case） | AWS AppConfig | コントロールプレーン、`pop-agent`、`gslb` | 止めるだけ。開けるのは作成者と別の 2 人の承認（runbooks の 2 節） |
| `legal.*` | AWS AppConfig（法務の結論を入れる値） | コントロールプレーン、バンドルの翻訳 | 結論の前は本番で無効。変更は法務の承認 |

- PoP の側は、`pop-agent` が AppConfig の値を取りに行き、ローカルにためる。取れないときは最後の値で動く（コントロールプレーンの障害でポリシーの適用を変えない。ADR-0004）。
- フラグの値を判定に使うのは、`ops.*` の止める操作（drain、公開の停止、事後検査の停止、シャドー評価の停止）だけにする。

### 4.10 例：PoP のイメージ `pop-2027.03.2` の入れ替え

東京の PoP のプロキシのサーバーを 8 台（M1〜M8）と仮に置く（台数は capacity の領域で決める）。火曜の 20 時に始める。

| 時刻 | 段階 | 操作と判定 |
| --- | --- | --- |
| 20:00〜20:12 | R1 の準備 | M1 を drain（フローの 98% が 6 分で終わり、残りを 10 分で切る）。B の区画に書いて起動、バンドルを取り受け入れの検査 |
| 20:12〜20:42 | R1 | M1 は監視用の端末だけを受ける。監視の試し 6 回 × 端末 5 台の全件が期待どおり |
| 20:42〜21:12 | R2 | M1 に通常の通信。古いサーバー（M2〜M8）と比べて、追加遅延の p99 は 3.1ms（古いサーバー 3.0ms、1.2 倍の内）、再起動 0、`inspection_skipped` は同じ率、ログの欠落 0 |
| 21:12〜21:34 | R3 の組 1（M2、M3） | drain と切り替え 12 分、比べ 10 分 |
| 21:34〜21:56 | R3 の組 2（M4、M5） | 同上 |
| 21:56〜22:18 | R3 の組 3（M6、M7） | 同上 |
| 22:18〜22:40 | R3 の組 4（M8） | 同上。操作は 23 時の前に終わる |
| 22:40〜23:10 | R3 の最後 | PoP の全体で 30 分、新しいイメージだけで条件に当たらない |
| 水曜 20:00〜 | R4 | 大阪の PoP で R1〜R3 を繰り返す |

- 同時に外すサーバーは 2 台（25%）まで。20 時台の東京の PoP の通信は、残りの 6 台で受けられることを capacity の見込みで確認してから始める。
- もし R2 で M1 の `inspection_skipped`（DLP の内側の検査）の率が古いサーバーの 2.4 倍になったら、M1 を A の区画に戻し、ここで止める。大阪には出さない。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 自動ロールバックの条件に当たる | `deploy-orchestrator` の比較 | その段階の新しいイメージのサーバーを前の区画に戻し、止める | [runbooks/deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 前の区画でも起動しない | サーバーの受け入れの検査 | サーバーを受け入れから外したままにする（PoP の残りで受ける） | サーバーの入れ替え（pop-and-network の領域） |
| `deploy-orchestrator` の停止 | ハートビート | 段階の途中で止まる。混ざった状態のままポリシーの適用は続く（契約の互換期間の中） | 起動し直して続ける |
| 専用線の障害で成果物を取れない | サーバーの取得失敗 | 入れ替えを始めない | 復旧後に始める |
| 共通バンドルの誤り（監視用テナントで見つかる） | 監視の失敗、不一致率 | `t_all` の前にロールバック用のバンドルを出す。`ops.catalog_publish_enabled` を止める | [runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) |
| 署名の境界の停止 | 署名リクエストの失敗 | 成果物とバンドルの公開が止まる。ポリシーの適用は今のまま | 境界の復旧 |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 同時に外すサーバー | PoP の 25% まで | ADR-0077 |
| drain の期限 | 10 分 | ADR-0077 |
| 2 つの PoP の入れ替え | 同じ日にしない | runbooks の 3 節 |
| 契約の受け手が読むメジャー | N と N−1 | ADR-0078 |
| SIEM の書き出しの古い形の終わり | 6 か月前に通知する | ADR-0078 |
| 共通バンドルの `t_canary` と `t_all` の間 | 30 分（既定） | ADR-0078 |
| `release.*` の寿命 | 100% の後 30 日 | runbooks の 3 節 |

## 7. セキュリティ

- 成果物とバンドルは署名の境界の鍵で署名し、サーバーとクライアントと PoP は署名を検証してから使う。エージェントはどの鍵も使えない（ADR-0013）。
- 本番へのデプロイは Ops が承認し、作成者は承認できない。凍結の中の修正は、作成者と別の Ops の承認（runbooks の 3 節）。
- 保護対象の crate、契約、テストの正解の変更は、CODEOWNERS の承認を要する（4.1 節）。
- PoP のサーバーは、PoP の管理ネットワークからだけ成果物を受け取る。`deploy-orchestrator` は PoP の管理ネットワークの中で動き、エージェントは経路を持たない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-DEL-001 | 決定表 | 4.5 節の段階の進め方の全行。検証の PoP で、各条件を注入して前の区画に戻ることを確認する |
| DT-DEL-002 | 契約テスト | 受け手の N と N−1 に作り手のサンプルを流し、同じ判定と記録になる（ADR-0078） |
| PROP-DEL-001 | 性質 | 任意の段階の進め方で、同時に外すサーバーが 25% を超えず、2 つの PoP が同じ日に入れ替わらない |
| PROP-DEL-002 | 性質 | 共通バンドルの段階：監視用テナントは `t_canary`、他は `t_all` から新しいバンドル。ロールバックのバンドルで前の中身に戻る |
| — | 訓練 | 毎月の PoP の drain と切り替えの訓練に、イメージのロールバックを含める（runbooks の 5 節） |
| — | CI | 作り手が、動いている最も古い受け手より新しいメジャーで作ろうとしたら拒否する |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `ci-pipeline-baseline` | E1 | 4.2 節の CI の段階、テストの緩和の検出、CODEOWNERS |
| `artifact-signing`（新） | E1 | 成果物の署名（コードの署名鍵を署名の境界に）、SBOM |
| `pop-image-build`（新） | E2 | PoP のイメージの再現できる作り方、A/B の区画 |
| `pop-deploy-orchestrator`（新） | E16 | 段階の進め方（DT-DEL-001）、サーバーの drain、比較の判定、自動ロールバック |
| `contract-compat`（新） | E1 | 契約のメジャー、N と N−1 の受け手、作り手の検査（DT-DEL-002） |
| `shared-bundle-rings`（新） | E9 | 共通バンドルの `t_canary`・`t_all`、ロールバックのバンドル（PROP-DEL-002） |
| `control-plane-deploy`（新） | E1 | Fargate の重みの段階、自動ロールバック、広げる段階と縮める段階のマイグレーション |
| `flags-and-legal-config` | E1 | AppConfig のフラグ、`pop-agent` のローカルのコピー |

## 10. 未決の問い（intent へ）

- **PoP のサーバーの台数と入れ替えの組の大きさ（Ops・capacity）**：25% ずつの入れ替えで、時間帯の中に PoP の全台を終えられるかは、サーバーの台数で決まる。capacity の領域の結果で見直す。
- **共通バンドルの段階の時間（Dev・QA）**：脅威情報（悪いドメイン）のバンドルにも 30 分の段階を適用するか。url-categories-and-threat-protection の領域で決める。
- **SIEM の書き出しの古い形の保守の期間（P24。2026-12-23 に PM が決定）**：6 か月で始める。顧客の SIEM の変更の周期で確認する。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に、デリバリーの DT-DEL・PROP-DEL を追加する。
- 2.2 節のレベルの表に「契約の互換（受け手の N と N−1）」の行を足す。

**runbooks**

- 3 節の「自動ロールバックの条件」に、閾値（ADR-0077 の表：古いサーバーの 1.2 倍か 20ms、2 倍、0.01%、監視と再起動と表との違いは 1 件）を足すか、この文書へのリンクを追加する。
- 3 節の「PoP への段階的なリリース方法」に、R3 は 25% ずつ、1 組 10 分の比較、最後に PoP の全体で 30 分と足す。drain の期限 10 分を足す。
- 3 節の「バンドルの公開」に、共通バンドルの `t_canary`・`t_all` とロールバックのバンドルを追加する。
- [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) の対処 2 に、A/B の区画でのロールバックを追加する。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `pop_releases` | イメージのバージョン、コミット、署名、SBOM の参照、作った時刻 | 成果物の保管と Aurora |
| `pop_rollouts` | イメージのバージョン、PoP、段階、サーバーの組、始めと終わり、判定、承認者 | Aurora |
| `pop_machines`（旧 `machine_images`。pop-and-network と security のサーバーの表と 1 つにした。[data-model.md](data-model.md) の 7 節の N4） | `pop_id`、`machine_id`、A と B の区画のイメージ、使っている区画 | Aurora（`pop-agent` の報告） |
| `contract_versions` | 契約、メジャー、作り手が今作るメジャー、受け手の最も古いメジャー | Aurora |
| `shared_bundles` | 種類、`bundle_seq`、コンテンツハッシュ、`t_canary`、`t_all`、承認者 2 人 | Aurora とバンドルの保管 |
