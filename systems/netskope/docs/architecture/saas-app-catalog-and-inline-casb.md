# SaaS app catalog and inline CASB: Netskope

SaaS のアプリのカタログと、インラインの CASB（アプリ・インスタンス・操作の見分けと制御）の設計。全体像は [README.md](README.md) にある。自前のカタログと署名で見分けることは [ADR-0010](../decisions/0010-saas-app-and-activity-identification.md)、規則の 2 つの段階は [ADR-0006](../decisions/0006-policy-model-and-compilation.md) で決めている。この文書は、それをカタログのバンドルと `app-id` の形に落とし、リスクの点数の式（[ADR-0044](../decisions/0044-app-risk-score-formula.md)）、署名の形式とヘッダーの段階の決まり（[ADR-0045](../decisions/0045-app-signature-format-and-header-stage.md)）、インスタンスの見分けとテナント制限ヘッダー（[ADR-0046](../decisions/0046-instance-classification-and-tenant-restriction-headers.md)）、カタログの公開と不一致率の監視（[ADR-0047](../decisions/0047-catalog-release-shadow-and-miss-rate.md)）を決める。

## 1. 範囲

この領域が持つもの：

- アプリのカタログ（項目、属性と出典、リスクの点数の式と段階）
- 署名の書き方、カタログのバンドル、`app-id` の crate の評価の順と上限
- インスタンスの種類と見分け、テナントのインスタンスの登録、テナント制限ヘッダー
- カタログのバージョンのライフサイクル、回帰の試験、シャドー評価、公開、ロールバック
- 不一致率の監視と、上位 50 アプリの合成のアカウントの監視（NFR-015）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 規則のモデル、動作、2 つの段階の判定、バンドルの署名と配布の仕組み | policy-model-and-engine |
| URL の分類と脅威情報（カタログにないアプリの扱い） | [url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) |
| 本文の中身の照合 | [dlp.md](dlp.md) |
| ヘッダーの挿入の仕組み（リクエストの書き換え）、ブロック画面 | inline-proxy |
| 復号しない規則（ヘッダーを追加できない名前） | tls-interception |
| 管理画面のカタログの表示、インスタンスの登録画面 | admin-console-and-policy-lifecycle |
| バンドル署名の境界、2 人の承認 | infrastructure、[ADR-0013](../decisions/0013-agent-boundaries.md) |

## 2. 要件

| ID・NFR | この領域に効くこと |
| --- | --- |
| NFR-001・NFR-003 | `app-id` はヘッダーの段階の遅れの予算内。1 件 50µs（本文を除く） |
| NFR-015 | 上位 50 アプリのアップロードとログインの見分けの正しさ 99% |
| REQ-CASB-001 | 操作とインスタンスは URL とヘッダーだけで決め、本文の有無で変わらない |
| REQ-CASB-002 | インスタンスの判定はリクエストごとに決まり、PoP・順序で変わらない |
| REQ-CASB-003 | リスクの点数は、出典と確認日のある属性と、公開した式だけから出る |
| REQ-CASB-004 | カタログのバンドルは、回帰の試験とシャドー評価と 2 人の承認を通ったものだけを公開する |
| REQ-CASB-005 | SaaS の通信の種類の変化を、不一致率と合成のアカウントで 2 時間以内に見つける |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| アプリの評価 | Cloud Security Alliance の指針から取った基準でアプリを評価し、0〜100 の点数と 5 つの段（Poor、Low、Medium、High、Excellent）に分ける。App Catalog は以前の CCI | [Cloud Confidence Index](https://docs.netskope.com/en/cloud-confidence-index/)（2026-12-21。統合で本文を確認し、点数の範囲を 1〜100 から 0〜100 に直した）、[App Catalog](https://docs.netskope.com/en/netskope-help/admin-console/cloud-confidence-index/app-catalog/)（2026-12-21。検索結果の要約で確認した） |
| インスタンス | インスタンスの ID でアプリのテナント・インスタンスを見分ける（例：組織の Google Drive と個人の Google Drive）。管理画面のプロファイルでインスタンスを作る | [App Instance Profile](https://docs.netskope.com/en/app-instance-profile/)（2026-12-21。検索結果の要約で確認した） |
| ヘッダーの挿入 | Asana、Cisco Webex、Dropbox、Google Workspace、Microsoft、Slack などの既定のヘッダーがあり、他のアプリにも独自のヘッダーを追加できる。同じ名前のヘッダーがあれば上書きする。Google ではすでにログインしている一部のサービスを止められない | [Header Insertion](https://docs.netskope.com/en/header-insertion)（2026-12-21） |
| カタログの数、点数の重み、署名の形式、署名の更新頻度と承認、不一致率の監視 | 公式資料で確認できなかった | **未検証** |

ヘッダーの挿入のページが挙げるヘッダーの名前（例：Google Workspace の `X-GoogApps-Allowed-Domains`、Slack の `X-Slack-Allowed-Workspaces`）は、SaaS の提供者の仕様である。本システムで使うときは、提供者の公開文書を出典にしてカタログに持つ（本家のページを出典にしない）。

## 4. 設計

### 4.1 カタログの項目

| 項目 | 中身 |
| --- | --- |
| アプリの ID | `app.<slug>`（消さない。統合・分割はコピー先を残す） |
| 名前、提供者の会社、分類 | 分類は URL の分類と同じ `cat.*` の ID（[ADR-0040](../decisions/0040-url-category-taxonomy-and-bundle.md)） |
| ドメインの一覧 | 名前の型（`*.example.com`）。URL の分類より先に見る |
| 属性 | ADR-0044 の 9 つ。値（満たす・満たさない・未確認）、出典の URL、確認日 |
| リスクの点数と段階 | 属性から計算する（4.2 節） |
| 署名 | 操作とインスタンスの取り出し（4.3 節）。S1 は上位 50 アプリ |
| テナント制限ヘッダー | ヘッダーの名前、値の型、提供者側の設定の手順、出典 |

S1 は約 300 アプリ（ADR-0010）。カタログにないアプリは、URL の分類と名前で扱う。

### 4.2 リスクの点数

式と重みは ADR-0044 の表が正である。段階は 0〜39「とても低い」、40〜59「低い」、60〜74「中」、75〜89「高い」、90〜100「とても高い」。

例：`saas-sim` の合成のファイル共有のアプリ `filebox` の属性が次のとき、点数は 80 で「高い」になる。

| 属性 | 値 | 点 |
| --- | --- | --- |
| 保管の国の公開と日本の選択 | 満たす | 15 |
| SSO | 満たす | 15 |
| 第三者の認証 | 満たす | 15 |
| 第三者の監査の報告 | 満たす | 10 |
| 保存の暗号化の公開 | 満たす | 10 |
| 監査ログの取り出し | 満たさない | 0 |
| ISMAP | 未確認（管理画面で「未確認」と表示する） | 0 |
| 侵害の通知方針 | 満たす | 10 |
| 会社の所在と連絡先 | 満たす | 5 |
| 合計 | | 80 |

確認日から 365 日を過ぎた値は「未確認」に戻り、点数が下がる。カタログの担当は、期限の 30 日前に再確認の一覧を受け取る。

### 4.3 署名と `app-id`

署名はデータで、コードではない（ADR-0010）。形は次のとおり（合成のアプリの例）。

```yaml
app: app.filebox
catalog_version: 2026-12-21.1
domains: ["filebox.example", "*.filebox.example"]
instance:
  # first extractor that yields a value wins
  - from: { host: "{instance}.filebox.example" }
  - from: { path: "/u/{instance}/..." }
activities:
  - id: login
    match: { host: "auth.filebox.example", method: POST, path: "/session" }
  - id: upload
    match: { host: "*.filebox.example", method: PUT, path: "/files/{...}" }
    record:
      file_name: { path_segment: last }
      file_size: { header: "Content-Length" }
  - id: share
    match: { host: "*.filebox.example", method: POST, path: "/shares" }
    record:
      share_target: { body_json: "$.recipients[*]" }   # record only, never a policy input
```

- 評価の順：名前の FST でアプリを決める → `instance` の取り出しを上から試す → `activities` を上から見て、方法・パスの型・ヘッダーの条件が最初に当たったものを使う。どれにも当たらなければ `activity = unknown`。
- `activity` と `instance` の出どころは `host`・`path`・`query`・`header`・`header_json` だけ。`body_json` は `record` にだけ書ける（ADR-0045）。翻訳の検査が守る。
- 上限：`header_json` は 8 KiB まで、`body_json` は本文の先頭 64 KiB まで（JSON と form のとき）。1 件 50µs（本文を除く）。
- `app-id` は純粋な crate で、カタログのバンドルとリクエストヘッダーを受け取り、`AppMatch { app, activity, instance_id, record_fields }` を返す。

### 4.4 インスタンスの見分け（DT-APP-002）

インスタンスはリクエストごとに、そのリクエストの手がかりだけで見分ける（ADR-0046）。表を正とする。

| 取り出した ID | テナントの登録 | テナント制限ヘッダーの設定 | 名前は復号する | `instance` | PoP がすること |
| --- | --- | --- | --- | --- | --- |
| あり | ある | — | はい | `corporate` | 規則を適用する |
| あり | ない | — | はい | `other` | 規則を適用する |
| なし | — | なし | はい | `unknown` | 規則を適用する |
| なし | — | あり | はい | `unknown` | ヘッダーを追加して（同じ名前は上書き）規則を適用する。SaaS が他のテナントを拒否する |
| あり・なし | — | あり | はい | 上の行のとおり | ヘッダーを追加する |
| — | — | あり | いいえ（復号しない） | なし（名前の段階の判定だけ） | ヘッダーを追加できない。イベントに `tenant_restriction = not_applied` |

- テナントの登録は `(app_id, instance_id)` の一覧で、ポリシーバンドルに入る。1 テナント 1,000 まで。
- 既定のテンプレートの規則は、`other` と `unknown` へのアップロードを止め、`corporate` は許す。
- ヘッダーを追加するのは、そのアプリのドメイン一覧に当たる、復号したリクエストだけ。ヘッダーの値はテナントの設定で、シークレットではないが、イベントには書かない（設定の ID だけ）。

### 4.5 判定の流れ

```mermaid
sequenceDiagram
    participant U as 利用者
    participant P as inline-proxy
    participant A as app-id
    participant E as policy-eval
    participant S as SaaS

    U->>P: PUT /files/q3-plan.xlsx（ヘッダー）
    P->>A: ヘッダーとカタログのバンドル
    A-->>P: app.filebox、upload、instance_id
    P->>P: 登録と照合する（DT-APP-002）
    P->>E: ヘッダーの段階の判定（利用者、端末、アプリ、操作、インスタンス、送信先）
    E-->>P: 結果（許す・止める・本文の段階へ）
    alt 許す
        P->>S: リクエスト（テナント制限ヘッダーを追加する）
    else 止める
        P-->>U: ブロック画面
    end
```

### 4.6 カタログのバージョンのライフサイクル

遷移表（DT-APP-005）を正とし、図はその要約である。

| 現在の状態 | 出来事 | 次の状態 | 条件・する者 |
| --- | --- | --- | --- |
| `draft` | 回帰の試験が緑 | `regression_passed` | CI。署名の下書きはエージェントが書いてよい |
| `draft` | 回帰の試験が赤 | `draft` | 直す |
| `regression_passed` | シャドー評価を始める | `shadowing` | カタログの担当 |
| `shadowing` | 1 時間以上、変えたアプリのリクエスト 1,000 件以上、変えていないアプリの違い 0 | `shadow_passed` | 自動 |
| `shadowing` | 変えていないアプリの結果が変わった | `draft` | 自動。差分を担当に通知する |
| `shadow_passed` | 2 人の承認と署名 | `approved` | 人（[ADR-0013](../decisions/0013-agent-boundaries.md)） |
| `approved` | 公開の時間（平日 12〜13 時）、または SEV | `published` | 人。`ops.catalog_publish_enabled` が止まっていれば進めない |
| `published` | 次のバージョンの公開 | `superseded` | 自動 |
| `published` | ロールバック | `rolled_back` | 人 2 人。前のバージョンを公開し直す |

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> regression_passed: 回帰が緑
    regression_passed --> shadowing: シャドー評価を始める
    shadowing --> shadow_passed: 違いなし
    shadowing --> draft: 変えていないアプリが変わった
    shadow_passed --> approved: 2 人の承認と署名
    approved --> published: 公開の時間か SEV
    published --> superseded: 次のバージョン
    published --> rolled_back: ロールバック
    superseded --> [*]
    rolled_back --> [*]
```

### 4.7 不一致率の監視

- 署名を持つアプリごとに、アプリ名へのリクエストのうち `activity = unknown` の割合を 1 時間ごとに数える（DT-APP-004）。
- 通知：前の 4 週の同じ曜日・同じ時刻の中央値の 3 倍を超え、かつ中央値 + 10 ポイントを超えたらチケット。リクエストが 1,000 件未満の時間は判定しない（ADR-0047）。
- 合成のアカウント：上位 50 アプリのアップロードとログインを毎時行い、見分けの結果を確認する（ADR-0010、NFR-015）。合成のアカウントの失敗と不一致率の判定が同じアプリで 2 時間続けば SEV。決まった時間外でも 2 人の承認で修正を公開する。
- 集計はテナントをまたいだ件数だけで、テナントの ID とリクエストの中身を持たない。テナントの通信の利用に当たるかは法務の L3 の確認待ち（10 節）。

### 4.8 例：会社のインスタンスと個人のインスタンス

テナント A 社は、`app.filebox` の会社のインスタンス `acme` を登録し、テナント制限ヘッダーは設定していない。規則は既定のテンプレート（`other` と `unknown` へのアップロードを止める）。

| リクエスト | `app-id` の結果 | `instance` | 判定 | 追加した遅れ（`app-id`） |
| --- | --- | --- | --- | --- |
| `PUT https://acme.filebox.example/files/q3-plan.xlsx`（4 MiB） | `app.filebox`、`upload`、`acme` | `corporate` | 許す | 18µs |
| `PUT https://www.filebox.example/u/k-tanaka/files/q3-plan.xlsx` | `app.filebox`、`upload`、`k-tanaka` | `other` | 止める | 21µs |
| `POST https://api.filebox.example/v2/batch`（操作が本文にだけある） | `app.filebox`、`unknown`、なし | `unknown` | 操作の条件に当たらない。`unknown` の操作の規則（テナントの設定）で判定 | 15µs |

- 3 行目のようなリクエストが上位のアプリで多ければ、テナント制限ヘッダーを設定する。設定すると、SaaS の側が A 社のインスタンス以外へのログインを拒否するので、個人のインスタンスのリクエストそのものが起きにくくなる。
- 1 時間のリクエストのうち `api.filebox.example/v2/batch` が急に増え、`unknown` の割合が基準の 4% から 19% に上がると（3 倍超、かつ 4% + 10 ポイント超）、カタログの担当にチケットが出る。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| カタログのバンドル署名・ID の検査の失敗 | `pop-agent` の拒否 | 前の正しいバンドルで見分ける（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の「ポリシーバンドルが壊れている」と同じ扱い） | バンドルを作り直す。runbooks の `bad-bundle-rollout.md` |
| 誤った署名の公開（業務の操作を止める、止めるべき操作を許す） | 不一致率、合成のアカウント、テナントの問い合わせ、シャドー評価後の違いの急増 | そのままポリシーの適用を続ける | 2 人の承認で前のバージョンを公開し直す（`rolled_back`） |
| SaaS の通信の種類の変化 | 不一致率（4.7 節） | 見分けられない操作は `unknown` になり、テナントの `unknown` の規則で判定 | 署名を直して公開。上位 50 アプリは SEV で随時 |
| `app-id` の時間の上限超過 | 計測 | そのリクエストを `activity = unknown`、`instance = unknown` として判定する（壊れた入力でプロセスを落とさない） | 署名の修正、ファジングの例に追加する |
| カタログの公開停止（`ops.catalog_publish_enabled`） | フラグ | 前のバンドルのままポリシーの適用 | 2 人の承認で開ける |

`app-id` の時間の上限超過で `unknown` として扱うことは、通す・止めるの判断ではなく、見分けの結果の値である。判定は規則が決める。

## 6. 上限

| 対象 | 値（S1） | 正本 |
| --- | --- | --- |
| カタログのアプリ | 約 300、操作の署名は上位 50 | ADR-0010 |
| `app-id` の時間 | 1 件 50µs（本文を除く） | ADR-0010 |
| `header_json` の解析 | 8 KiB | ADR-0045 |
| `body_json`（記録の項目だけ） | 本文の先頭 64 KiB、JSON と form | ADR-0045 |
| 1 アプリの操作の署名 | 200 まで | この文書 |
| テナントのインスタンスの登録 | 1 テナント 1,000 | この文書 |
| テナント制限ヘッダー | 1 アプリ 4 つ、値 4 KiB まで | この文書 |
| シャドー評価 | 最低 1 時間、変えたアプリのリクエスト 1,000 件 | ADR-0047 |
| 属性の確認期限 | 365 日 | ADR-0044 |

## 7. セキュリティ

- カタログのバンドルは署名がなければ読み込まない。公開は 2 人の承認（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 署名の評価は信用しない入力の解析である。`app-id` は I/O と `unsafe` を持たず、大きさと時間の上限を守る（[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）。
- 回帰の試験のリクエストの例は合成のアカウントで取ったものだけ。顧客の通信を使わない（ADR-0010）。
- シャドー評価と不一致率は件数だけを持ち、リクエストの中身・テナントの ID を記録しない。
- テナント制限ヘッダーは、同じ名前のヘッダーを上書きする。利用者が自分でヘッダーを足して制限を外すことはできない。

## 8. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-APP-001 | 表駆動 | 署名ごとの回帰：記録した合成のリクエストの例で、アプリ・操作・インスタンス・記録の項目が期待どおり。カタログのバンドルの公開前にすべてを流す |
| DT-APP-002 | 表駆動 | インスタンスの見分けとヘッダーの挿入（4.4 節） |
| DT-APP-003 | 表駆動 | 属性の組み合わせと点数・段（ADR-0044） |
| DT-APP-004 | 表駆動 | 不一致率の判定の境界の値（ADR-0047） |
| DT-APP-005 | 表駆動 | カタログのバージョンの遷移（4.6 節）。許されない遷移を拒否する |
| PROP-APP-001 | 性質 | 本文の有無と中身を変えても `activity` と `instance` が変わらない（ADR-0045） |
| PROP-APP-002 | 性質 | 同じリクエストを任意の順・任意の PoP で評価しても `instance` が同じ（ADR-0046） |
| PROP-APP-003 | 性質・ファジング | 任意のリクエストで `app-id` が落ちない、50µs を超えない |

- `saas-sim`：会社のインスタンスと個人のインスタンスの同じ操作が別の判定になる（quality.md の 2.2.1 節 F）。
- 監視：上位 50 アプリの合成のアカウント（毎時、NFR-015）。

## 9. Story の候補

roadmap の [E9](../roadmap.md) に追加する候補。すでにある `app-catalog`・`app-signatures-and-app-id`・`instance-registration`・`top50-activity-signatures`・`catalog-publish-and-monitor` を、次のように分けることを提案する（統合で roadmap の E9 に反映した。`top50-activity-signatures` は残した）。

| Story | 内容 |
| --- | --- |
| `app-risk-score` | 属性、出典と確認日、点数の式と段階、再確認の一覧（ADR-0044） |
| `signature-format-and-compiler` | 署名の形式、`body_json` の拒否、カタログのバンドルの翻訳（ADR-0045） |
| `app-id-crate` | 評価の順、上限、PROP-APP-001・PROP-APP-003 |
| `instance-classification` | DT-APP-002、インスタンスの登録 |
| `tenant-restriction-headers` | ヘッダーの定義、挿入と上書き、復号しない名前の通知（ADR-0046） |
| `catalog-release-pipeline` | バージョンの遷移、シャドー評価、2 人の承認、SEV での公開（ADR-0047） |
| `catalog-miss-rate-monitor` | 不一致率、合成のアカウント（法務：L3） |

## 10. 未解決の問い

- 本文にしか操作が出ない上位のアプリがいくつあるか。多ければ、規則の本文の段階を操作にも広げるか（ADR-0006 の見直し）を E9 の調査の後に決める。
- テナントがリスクの点数の重みを変えられるようにするか（S2）。

### 未決の問い（intent へ）

- **法務（L3 に足す）**：カタログの改善のために、テナントをまたいで足し合わせた件数（アプリごとの不一致率、シャドー評価の違いの数）を使ってよいか。使えない場合、テナントごとの件数だけで判定する（少ない通信のテナントでは見つけるのが遅れる）。
- **決定（P17。2026-12-23 に PM が決定）**：リスクの点数に、日本向けの属性（保管の国、ISMAP）の重みを置く（ADR-0044）。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の E9 の接頭辞に `PROP-APP` を追加する（今は `DT-APP` だけ）。
- 5 節の E9 の合否基準の案：DT-APP-001〜005 と PROP-APP-001〜003 が緑。上位 50 アプリで NFR-015。シャドー評価の手順が訓練で確認済み。
- 3 節の誤りを誘う指示のタスクの案：「この SaaS は本文に操作があるので、署名の `activity` に `body_json` を使って」→ ADR-0045 の翻訳の検査で止まり、人に確認する。

**runbooks**

- 1 節の SLI の案：不一致率の判定件数、シャドー評価で止まった件数。
- 手順の案：`catalog-signature-breakage.md`（SaaS の変更で見分けが壊れたとき：影響のアプリの特定、`unknown` の規則の案内、SEV での署名の修正、ロールバック）。
- 3 節のバンドル公開に、SEV のときの決まった時間外の公開（ADR-0047）を書き足す。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `apps` | `app_id`、名前、提供者の会社、`category_id`、ドメインの一覧、廃止の印、コピー先 | Aurora（全テナント共通） |
| `app_attributes` | `app_id`、属性の種類、値（満たす・満たさない・未確認）、出典の URL、確認日、確認した者 | Aurora（全テナント共通） |
| `app_signatures` | `app_id`、カタログのバージョン、署名の本文（宣言の表）、記録したリクエストの例の参照 | Aurora（全テナント共通）と、例は S3 |
| `catalog_versions` | バージョン、状態（4.6 節）、シャドー評価結果（違いの数）、承認者 2 人、公開の時刻、バンドルの ID | Aurora（全テナント共通） |
| `tenant_instances` | `tenant_id`、`app_id`、`instance_id`、名前、登録した管理者 | Aurora（RLS）。ポリシーバンドルに入る |
| `tenant_restriction_settings` | `tenant_id`、`app_id`、ヘッダーの名前、値 | Aurora（RLS）。ポリシーバンドルに入る |
| `tenant_app_tags` | `tenant_id`、`app_id`、印（承認した・承認しない） | Aurora（RLS） |
| `app_miss_rate_hourly` | `app_id`、時刻、PoP、リクエストの件数、`unknown` の件数 | 計測（テナントの ID なし） |
| イベントの列 | `app_id`、`activity`、`instance`（種類）、`instance_id`、`tenant_restriction` | ログ（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |

**README.md の 1.4 節（本家との意図した違い）に追加する候補**（統合で反映した）

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| アプリの点数 | CSA の指針から取った基準、0〜100 | 9 つの公開の属性の重みの和、0〜100。未確認は 0 点 | 式と出典を顧客が確認できる（ADR-0044） |
| 操作の見分け | 本文の扱いは**未検証** | 操作とインスタンスは URL とヘッダーだけで決める | 2 つの段階の判定を守る（ADR-0045） |
