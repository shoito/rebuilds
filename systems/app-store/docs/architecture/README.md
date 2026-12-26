# 全体アーキテクチャ

第三者の作ったスマートフォンのアプリを審査し、署名し、配り、売るストアの全体の設計。日本を最初の市場にする。端末の OS は設計せず、OS に求めることを契約（1.5 節）として書く。

領域ごとの細部は 7 節の文書で決める。領域間の食い違いをどう解いたかは [design-log.md](design-log.md) にある。数字のうち「想定」と書いたものは、実測ではなく仮に置いた値で、確認する PoC を [intent.md](../intent.md) に書いた。

## 1. 全体構成

### 1.1 システムコンテキスト

誰が、何のためにこのシステムとつながるかを示す。

```mermaid
flowchart LR
    dev["開発者"]
    user["利用者・家族"]
    rev["審査員・T&S・運用者"]
    store["App Store"]
    device["端末の OS とストアのクライアント"]
    psp["決済プロバイダー"]
    bank["銀行・送金の提供者"]
    kyc["本人確認の提供者"]
    alt["ほかのストア"]
    devsrv["開発者のサーバー"]
    dev -->|"提出・価格・設定"| store
    user --> device
    device -->|"検索・取得・購入"| store
    store -->|"アプリ・停止リスト"| device
    rev -->|"審査・措置"| store
    store --> psp
    store -->|"支払い"| bank
    store --> kyc
    alt -->|"基準の審査依頼"| store
    store -->|"署名した通知"| devsrv
```

### 1.2 コンテナ

主な部品と、信用の境界を示す。矢印は、呼ぶ向きである。枠は AWS のアカウントで、監視（`watch`）・監査（`security`、`log-archive`）と、下の表にある細かい部品は省いた。

```mermaid
flowchart TB
    client["端末のクライアントと<br/>install-agent"]
    cdn["CDN 2 社"]
    subgraph prod["prod"]
        portal["developer-portal"]
        storeapi["storefront-api"]
        review["review-service"]
        enforce["enforcement-service"]
        commerce["commerce-service"]
        ledger["ledger-service"]
        search["search-service・<br/>integrity-service"]
        dbc[("Aurora catalog")]
        dbm[("Aurora commerce・ledger")]
    end
    subgraph analysis["analysis-prod・dynamic-analysis"]
        pkg["package-processor・<br/>動的な検査"]
    end
    subgraph signing["signing-prod"]
        sign["signing-service"]
    end
    portal --> dbc
    portal -->|"調べる合図"| pkg
    pkg -->|"所見とハッシュ"| review
    review --> dbc
    review -->|"承認後"| sign
    enforce -->|"承認の記録"| sign
    enforce --> dbc
    sign -->|"マニフェスト・停止リスト"| cdn
    client --> cdn
    client --> storeapi
    storeapi --> commerce
    storeapi --> search
    commerce --> dbm
    commerce --> ledger
    ledger --> dbm
```

| コンテナ | 役割 | 実行基盤 |
| --- | --- | --- |
| `developer-portal` | 開発者のサインイン、登録、組織と役割、提出、掲載情報、価格、売上の画面と API | Fargate（TypeScript） |
| `package-processor` | バンドルの検査、バリアントの作成、チャンクの分割。信用しないファイルを開く唯一の場所 | 別アカウント `analysis-prod`。1 件ごとに捨てる Fargate のタスク（Rust） |
| `findings-attestor` | 所見に署名する。バンドルを開かない | `analysis-prod` |
| 動的な検査 | アプリを実機とエミュレーターで動かし、振る舞いを記録する | 別アカウント `dynamic-analysis` の端末のグループ |
| `review-service` | 審査のステートマシン、待ち行列、審査員の画面、異議 | Fargate |
| `enforcement-service` | 公開後の措置、承認、停止リストの組み立て | Fargate。審査と別に配備する |
| `signing-service` | マニフェスト・停止リスト・領収・開発者の証明書・ほかのストアの認可一覧・信頼バンドルへの署名。証拠を自分で確認する | 別アカウント `signing-prod`、HSM |
| `storefront-api` | 端末のクライアント向けの API。商品の画面、更新の有無、マニフェストの URL | Fargate |
| `commerce-service` | 買い手のサインインと復旧、注文、権利、定期購入、返金、家族、開発者への通知 | Fargate |
| `ledger-service` | 台帳、手数料、税、締め、支払い | Fargate |
| `search-service`（`search-indexer` を含む） | 索引、検索、順位、ランキング | Fargate、OpenSearch、Valkey |
| `integrity-service`・`review-writer` | 数えるかどうかの判断、数え直し、評価とレビュー | Fargate |
| `operator-console` | ストアの中の人の画面と API。役割、JIT の権限、CS・T&S・法務の操作（[security-and-operations.md](security-and-operations.md) の 4.3 節） | Fargate。社の端末からだけ届く |
| Aurora `catalog`・`commerce`・`ledger` | 3 つのクラスタ。1.2 の図では後の 2 つをまとめた | Aurora PostgreSQL 18 |
| S3・CDN | バンドルの原本、チャンク、マニフェスト、停止リスト | 東京と大阪の S3、CDN 2 社 |
| `install-agent`・`launch-guard` | 端末での検証と入れ替え、起動前の確認 | 端末の OS の特権の部分（[device-contract.md](device-contract.md)） |
| 監視用端末、合成監視、ハートビートの受け手 | 本番の外から正しさを見る | 別アカウント `watch`（主は大阪） |
| 承認と署名の照合、監査ログ | 本番の侵害だけでは隠せない形で照合する | 別アカウント `security`・`log-archive` |

アカウントのすべてと、またいでよい経路（DT-OPS-001）は [ADR-0095](../decisions/0095-aws-accounts-and-trust-boundaries.md) が正である。

原則は 5 つ。

1. **端末は、ストアのルートの署名だけを信じる。** CDN、途中のネットワーク、開発者の言い分を信じない（[ADR-0003](../decisions/0003-trust-chain-and-key-custody.md)）。
2. **止める力は段階に分け、強い段ほど人を増やす。** 端末での停止を自動で適用しない（[ADR-0002](../decisions/0002-stopping-apps-after-release.md)）。
3. **ストアが止まっても、入っているアプリと購入済みアイテムは使える。** 端末の確認は手元で終わらせる（[ADR-0007](../decisions/0007-purchase-and-entitlement-model.md)）。
4. **お金の正本は台帳、使える権利の正本は権利のイベント。** 片方からもう片方を推し量らない。
5. **法令と率は表とフラグに置く。** 結論が変わっても、コードを書き直さない（[ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md)）。

### 1.3 主要な流れ

**提出から端末に入るまで。** 審査の決定と署名を別の部品が行い、署名側が記録を確認し直す。

```mermaid
sequenceDiagram
    participant D as 開発者
    participant P as developer-portal
    participant K as package-processor
    participant R as review-service
    participant S as signing-service
    participant C as CDN
    participant T as 端末
    D->>P: 開発者の鍵で署名したバンドルを提出
    P->>K: 隔離した環境で検査・分割
    K-->>R: 所見、バリアントのハッシュ
    R->>R: 自動検査と人の審査
    R->>S: 承認した提出の ID
    S->>S: 承認の記録とハッシュを自分で照合
    S->>C: 署名したマニフェストとチャンク
    T->>C: マニフェストと停止リスト、足りないチャンク
    T->>T: 署名・ハッシュ・番号を確認して入れ替え
```

**公開後で悪いアプリを止めるまで。** 担当 1 人の決定で広がりを先に止め、端末での停止（A4）は責任者 2 人の承認を待つ。

```mermaid
sequenceDiagram
    participant W as 監視・通報
    participant E as enforcement-service
    participant O as T&S とセキュリティの責任者
    participant S as signing-service
    participant C as CDN
    participant T as 端末
    W->>E: 案件（根拠付き）
    E->>O: 担当と責任者を呼び出す
    O->>E: 担当 1 人が A1・A3 を命じ、入手と配信を止める
    O->>E: 2 人がパスキーで承認
    E->>S: 停止の行と承認の記録
    S->>C: 連番を進めた停止リスト
    C-->>T: プッシュの合図、または 4 時間ごとの取得
    T->>T: 署名と連番を確認し、起動を止めて理由を示す
    T-->>E: 効いた数だけを報告
```

**購入から権利まで。** 結果が分からないときは、新しい請求を作らずに照会する。

```mermaid
sequenceDiagram
    participant T as 端末
    participant M as commerce-service
    participant X as 決済プロバイダー
    participant L as ledger-service
    participant V as 開発者のサーバー
    T->>M: purchase_intent_id で購入
    M->>M: 価格・年齢・保護者の承認を確認し、試行を書く
    M->>X: 請求
    X-->>M: 成功（不明なら照会を続ける）
    M->>M: 注文と権利と outbox を 1 つの確定で書く
    M-->>T: 署名した取引の証明
    M->>L: 仕訳
    M->>V: 署名した通知
```

### 1.4 本家の仕様（確認したこと）

確認日は 2026-12-23。出典は [intent.md](../intent.md) の末尾にまとめた。

| 論点 | 本家の公開の情報 |
| --- | --- |
| 規模（2025 年） | アプリ 約 217 万、審査した提出 約 910 万、却下 約 209 万、外したアプリ 約 16.7 万。週の平均で、訪れる利用者 約 8.9 億、新しいダウンロード 約 9.3 億、再ダウンロード 約 20.5 億、自動更新 約 466 億 |
| 審査 | 提出の 50% 以上を 24 時間以内、90% を 48 時間以内。緊急の審査、却下 1 件に異議 1 回。**欧州向けの報告（2024-12、2025-11）は、すべてのアプリとすべての更新を、自動検査後に人が審査すると書く**。審査の専門の人は 500 人以上。日本の提出についての同じ記述は見つけていない |
| 公開後 | 2025 年に、承認後に中身をすり替えた 約 5.9 万のアプリを外した。日本のページは、既知のマルウェアが見つかればアプリの起動を止め、新しいインストールを取り消すと書く |
| 署名 | 実行できるコードはすべて、本家の発行した証明書での署名が必要である。証明書の前に身元を確認する |
| 配信 | 端末の種類ごとに必要な部分だけを配る。段階的なリリースは 7 日（1・2・5・10・20・50・100%）、合計 30 日まで止められる。手での更新は段階の対象外。同じページに、前のバージョンへ戻す機能の記述はない |
| 定期購入 | 猶予は 3・16・28 日、請求の試行は 60 日。上位への変更はすぐ、下位は次の更新から。家族は最大 5 人 |
| 領収 | 署名した取引（JWS）を端末で確認する。サーバーへの通知は 5 回まで再送する |
| 日本の料率 | ストアの課金 26%、別の決済 21%、外へのリンク 15%（7 日以内）、ほかのストア 5%。小規模などの低い率は別にある |
| 支払い | 会計月の終わりから 45 日以内。最低の額は、日本円の口座で 0.02 ドル、表にない口座で 40 ドル |
| 順位 | 欧州向けの報告（2025-11）は、上位の一覧を「直近 約 24 時間のダウンロードの多さ」で選ぶと書く |

- **未検証**：今の iOS で、ストアから入れたアプリを端末で止める仕組みの細部、更新の差分の作り方、再署名の細部、鍵の置き方、日本の提出での自動と人の分担、順位の重み。推測で「本家はこうしている」と書かない。

本家との意図した違い：

| 論点 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 端末での停止 | 段階と権限の細部は公開されていない | A0〜A6 の段階、人数、到達率、戻し方を決めて公開する | 開発者と利用者が止められ方を事前に分かるようにする |
| 更新の審査 | 欧州向けの報告では、すべての更新を人が見る（日本は未検証） | リスクの低い更新は自動で承認し、10% を後から人が見る（P2。シャドー評価を 3 か月通してから） | 人の時間を、新しいアプリと危険な変更に使う |
| 却下 | 欧州向けの報告では、違反を見つけた審査員が却下する | 却下は必ず人が決め、条の番号と根拠を付ける | 事業を止める決定だから |
| 段階的なリリースの停止が 30 日を超えたとき | 未検証 | `halted` にし、参照先を前へ戻す | 忘れたころに全員へ届くのを防ぐ |
| ランキング | 直近 約 24 時間のダウンロード（欧州向けの報告） | 直近 7 日を、新しいものほど重く足す。売上の一覧は作らない | 1 日だけの集中と、支払いの経路の損得を避ける |
| 値上げの同意 | 50% と 約 5 ドルを超えるときなど | 値のない国では、すべての値上げで同意を求める（P8） | 何も知らせずにいることを同意とみなさない |
| 日本の価格の段階 | 国ごとの多くの段階 | 276 段。為替での見直しは四半期に 1 回 | 桁の誤りを段階の表で止める |
| 支払いの期日と最低の額 | 45 日以内、0.02 ドル | 翌月の末日まで、国内は 1,000 円（想定） | 資金繰り。振込の費用をストアが持つ |
| 手数料の未払い | 売上との相殺、更新と配信停止がありうる | その経路を閉じるだけ | セキュリティ修正をお金の争いで止めない |
| 13 歳未満の別の決済 | 保護者のゲートの後なら可 | 出さない（P10） | 額と返金をストアが確認できない |
| 返金の断り | 公開資料にない | 規則は認めるだけ。拒否するのは人 | 理由と決めた人を示す |
| つながらない端末の証明の期限 | 細部は未検証 | 買い切りは期限が切れても使える。定期購入は終わり＋3 日。公開する | 買った人が事前に分かる |
| 順位 | 使う要素だけを公開 | 要素と効き方の大きさの順を公開。重みは出さない | 説明と、操作への強さの釣り合い |
| 審査の範囲 | 基準の審査と掲載の審査がある（日本） | 同じ考えで、決定に `scope` を持たせる | 1 つの記録で両方を説明する |
| 停止の照合 | 未検証 | 端末が一覧のすべてを取って手元で照合する | 入れているアプリを集めない |

### 1.5 端末との契約

OS を設計しない代わりに、次を OS に求める。依頼が通らないときに失うものも書く。細部は `device-contract` の領域で決める。

| 番号 | OS に求めること | ないときに失うもの |
| --- | --- | --- |
| DC-1 | ストアのルート（2 つ）を、書き換えられない場所に持つ | 署名のすべて |
| DC-2 | 署名の検証に通らないものを、入れない・起動しない | 偽のアプリを防げない |
| DC-3 | 全体を確認した後に、1 回の操作で入れ替える。失敗したら前のものが残る | 途中で切れるとアプリが壊れる |
| DC-4 | 同じアプリの、今より小さい番号のビルドを入れない。最大の番号は、アプリを消した後も 400 日持つ | 脆弱性のある古いビルドに戻される |
| DC-5 | 起動前に、端末内の停止リストを見る。一覧は、アプリと利用者から書き換えられない | A4〜A6 が成り立たない |
| DC-6 | 停止の合図を**優先の経路**で届け、定期実行の枠を `install-agent` に与える | 停止が 4 時間より遅れる。ふつうの裏のプッシュは遅れや間引きがありうるので、15 分の目標を約束できない |
| DC-7 | 権利の証明を端末に結ぶための、機器の鍵を与える | 証明を別の端末にコピーできる |
| DC-8 | アプリごとにデータと権限を分ける | 1 つの悪いアプリの被害が端末の全体に及ぶ |
| DC-9 | 年齢区分と家族の設定をクライアントに伝える | 未成年の承認を抜けられる |

- OS が改造されている端末では、DC-1〜DC-9 のどれも約束できない。止められる端末の割合には、これを含めない。
- **DC-4 があるので、A2 とバージョンのロールバックは、すでに更新した端末に効かない。** 直すには大きい番号のビルドを出し、待てなければ A4 で起動を止める（[ADR-0002](../decisions/0002-stopping-apps-after-release.md)、DT-APP-003）。DC-4 に例外の印を作らない理由は [ADR-0042](../decisions/0042-privileged-install-agent-and-verify-order.md) にある。
- DC-9 の年齢区分と家族は、ストアの記録を正とする。OS が別に持つ場合の合わせ方は、OS の提供者に確認する（6 節）。

## 2. 規模の段階

| 項目 | S1（日本で開始） | S2 | S3 |
| --- | --- | --- | --- |
| 月に使う端末 | 1,000 万 | 5,000 万 | 3 億 |
| 公開中のアプリ | 5 万 | 30 万 | 150 万 |
| 提出（1 日） | 1,000 | 5,000 | 2 万 |
| 更新（1 日） | 約 2,900 万 | 約 1.4 億 | 約 8.6 億 |
| 入手と再取得（1 日） | 約 430 万 | 約 2,100 万 | 約 1.3 億 |
| 転送（1 か月） | 約 37 PB | 約 190 PB | 約 1.1 EB |
| 転送の最大 | 約 1 Tbps | 約 5 Tbps | 約 30 Tbps |
| 有効な定期購入 | 500 万 | 2,500 万 | 1.5 億 |
| 定期購入の更新（1 日） | 約 17 万（月初 約 50 万） | 約 83 万 | 約 500 万 |
| 都度の購入（1 か月） | 500 万 | 2,500 万 | 1.5 億 |
| 購入の最大（1 秒） | 300 | 1,500 | 9,000 |
| 売上（税込み、1 か月） | 約 80 億円 | 約 400 億円 | 約 2,400 億円 |

S1 の計算。どれも**想定**である。

- **更新**：1 台あたり週 20 回。1,000 万 × 20 ÷ 7 ＝ 約 2,900 万。本家は週 466 億回 ÷ 訪れる利用者 8.9 億 ＝ 約 52 回だが、1 人が複数の端末を持つことと、入れているアプリの数の違いを見込んで低く置いた。52 回なら転送は約 2 倍になる。
- **入手**：1 台あたり週 3 回（新しい 1、再取得 2）。本家は（9.3 ＋ 20.5）億 ÷ 8.9 億 ＝ 約 3.3 回。
- **転送**：更新は平均 30 MB（差分の後）、入手は平均 90 MB。2,900 万 × 30 MB × 30 日 ＝ 約 26 PB、430 万 × 90 MB × 30 日 ＝ 約 11.6 PB。
- **最大**：1 日の更新 約 860 TB を夜の 6 時間に寄せると平均 約 320 Gbps。その 3 倍を見て 1 Tbps。
- **売上**：定期購入 500 万 × 600 円 ＝ 30 億円、都度の購入 500 万 × 1,000 円 ＝ 50 億円。1 台あたり月 800 円。
- **停止リスト**：ふだんは 1,000 万台が 4 時間ごとに取り、平均 約 700 回/秒。停止を出した後は、15 分で 1,000 万台が取ると**平均 約 1.1 万回/秒**、合図の直後の 5 分に集中すると見た**最大 約 3.3 万回/秒**（1 台 10 KB で 約 2.7 Gbps）。平均は 15 分の目標に必要な速さ、最大は CDN との契約と負荷試験に使う大きさである。

### 2.1 費用モデル

S1 の 1 か月。1 ドル 150 円、単価はすべて想定で、見積もりを取っていない。

| 項目 | 計算 | 約 |
| --- | --- | --- |
| CDN | 37 PB × 1.5 円/GB | 5,600 万円 |
| 決済プロバイダー | 80 億円 × 3% | 2.4 億円 |
| 審査員 | 下の計算の 104 人 × 80 万円 | 8,300 万円 |
| 動的な検査の端末 | 実機 300 台と置き場所 | 1,000 万円 |
| AWS（計算、DB、検索、S3、ログ） | — | 3,500 万円 |
| HSM と署名のアカウント | 2 地域。署名の記録の Aurora は含まない（見積もっていない） | 400 万円 |
| 合計 | | 約 4.3 億円 |

- 手数料の収入は、税抜きの売上 約 73 億円に、仮の率 20% をかけて 約 14.5 億円（率は PM の P4）。この表に、開発の人件費、T&S、問い合わせ、返金の損は入っていない。
- **審査員**：提出 1 か月 3 万件。1 件 30 分、1 人が月に 120 時間を審査に使うと置く。二重審査と異議で 15% を足す。
  - 自動承認あり（全体の 40%、その 10% を後から人が見る）：（1.8 万 ＋ 0.12 万）× 0.5 時間 × 1.15 ÷ 120 ＝ 約 92 人。これは仕事の量と人の時間がちょうど釣り合う数で、**余裕がない**。
  - 曜日と週の揺れ、緊急の集中を入れた待ち行列の試算では、人が見た分のうち 48 時間以内に終わる割合は、92 人で 28%、96 人で 64%、100 人で 89%、**104 人で 96%**、108 人で 98% だった（1 年を 20 回。提出の揺れの大きさも想定）。人の分だけで 90% を守れる最小として 104 人を置く。
  - 自動承認なし：3 万 × 0.5 × 1.15 ÷ 120 ＝ 約 144 人。同じ余裕（13%）を足して 約 163 人。差の 約 59 人（約 4,700 万円）が、P2 で自動承認を選んだ理由である。
  - すべてが想定で、`review-triage-poc` とシャドー評価の 3 か月で置き換える。
- 費用のうち変わりやすいのは、CDN の単価と、更新 1 回の転送量である。差分がまったく効かず平均 90 MB になれば、転送は 約 89 PB、CDN は 約 1.3 億円になる。
- 入手が無料のアプリの配信費用も、有料の売上の手数料で賄う形になる。

## 3. 非機能要件

| 番号 | 要件 | 目標（S1） | 確認方法 |
| --- | --- | --- | --- |
| NFR-001 | 停止（A4〜A6）の届く速さ | 承認から、オンラインの端末の 95% に 15 分、99% に 60 分。すべての端末の 90% に 24 時間。続けて出した停止は、前の停止を待つ分（1 つに 約 7 分）だけ遅れてよい | 毎月の訓練、`stop-propagation-poc` |
| NFR-002 | 停止の解除の速さ | NFR-001 と同じ | 同上 |
| NFR-003 | 配信停止（A1〜A3）の速さ | 決定から 5 分以内に、新しいマニフェストを渡さない | 合成監視 |
| NFR-004 | 誤った停止 | 対象でないアプリの停止 0 件 | 監視用端末、性質 PROP-ENF-002 |
| NFR-005 | 承認のないビルドへの署名 | 0 件。起きたら 約 20 分で気づく | 件数を 5 分ごと、1 件ずつのすべてを毎日照合する（[ADR-0096](../decisions/0096-operator-access-and-audit-log.md)）。性質 PROP-KEY-001 |
| NFR-006 | 審査の時間 | 50% を 24 時間以内、90% を 48 時間以内（全体）。中の目標として、人が見た分だけでも 90% を 48 時間以内 | 「ストアの時間」（開発者の応答を待つ時間を除く）で測る。自動の分と人の分を分けて公開する（[ADR-0028](../decisions/0028-review-queue-order-and-assignment.md)） |
| NFR-007 | 取得と更新の成功率 | 99.5% 以上（端末の空き不足を除く） | クライアントの計測 |
| NFR-008 | ストアの画面と検索 | p95 300 ms（サーバー側） | 計測 |
| NFR-009 | 購入の可用性 | 月 99.95% | 合成監視 |
| NFR-010 | 購入の確定の速さ | p95 3 秒（提供者を含む） | 計測 |
| NFR-011 | 二重請求 | 0 件 | 性質 PROP-ENT-001・PROP-SUB-001、日ごとの照合 |
| NFR-012 | 定期購入の更新の遅れ | 期間の終わりまでに 99.9% を試みる | `next_action_at` の遅れ |
| NFR-013 | 台帳の貸借の一致 | 差 0 円。説明のつかない差を 1 営業日以内に調べ始める | 5 分ごと・日ごとの照合 |
| NFR-014 | ストアの全停止時 | 入っているアプリの起動と、購入済みアイテムの利用に影響 0 | 障害注入 |
| NFR-015 | 開発者への通知 | 最初の送信 p95 60 秒 | 計測 |
| NFR-016 | 災害 | 台帳は RPO 1 分（設定で守る）。購入は RPO 1 分を目標にする（下の注）。どちらも RTO 1 時間。停止リストの公開は、行の消失 0・RTO 30 分。審査は RTO 8 時間 | 半年ごとの大阪への切り替え |
| NFR-017 | アクセシビリティ | ストア・開発者・審査員の画面が WCAG 2.2 AA | 自動検査と手動 |
| NFR-018 | 個人情報 | 開発者に渡す番号を、開発者の間で突き合わせられない | 性質 PROP-PRV-001 |

- 3 つの DB で RPO の守り方が違う（[ADR-0098](../decisions/0098-osaka-recovery-with-stop-path-first.md)）。`ledger` は、複製が 60 秒遅れたら書き込みを止める。`commerce` は止めない。大阪とのネットワークの障害だけで購入が止まるのを避けるためで、遅れが 20 秒を超えたら呼び出す。失った注文は、提供者の請求一覧、端末が持つ取引の証明、開発者への通知の記録から戻す。購入の 1 分を設定で強制しないことは、2026-12-23 に受け入れると決めた（DOC-060）。60 秒の遅れで失うのは、最大で 300 件/秒 × 60 ＝ 18,000 件、平均の約 3.9 件/秒なら 約 234 件である。`catalog` も止めないが、停止の行は、配った一覧と `signing_ledger` から戻す。

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| API・Worker | TypeScript、Hono、Zod、Fargate | 他の題材と同じ | 型とスキーマで誤りが早く出る |
| バンドルの処理・検証・署名 | Rust | メモリの安全。端末と同じ crate を使える | `cargo test` とテストベクトルで、合否がはっきりする |
| DB | Aurora PostgreSQL 18（3 クラスタ） | 条件付きの更新、一意制約、RLS | 不変条件を制約で書ける |
| 待ち行列 | SQS、outbox | 二重と順序の入れ替えを前提にできる | 他の題材の型を使える |
| 検索 | OpenSearch、Sudachi | 日本語の名前の表記の揺れ | 順位の検索クエリのセットで確認できる |
| 配信 | S3、CDN 2 社 | 1 社の障害で修正を配れなくしない | マニフェストとハッシュで正しさを機械で確認する |
| 鍵 | `signing-prod` の KMS・HSM | 取り出せない鍵 | エージェントの身分から届かない |
| フラグ | AppConfig（`release.*`、`ops.*`、`legal.*`） | 法令の値を日付で切り替える | 変更が 1 か所に集まる |
| 観測 | OpenTelemetry、CloudWatch、S3 | 他の題材と同じ | 検索できる形のログ |
| IaC | Terraform | 他の題材と同じ | 差分を CI で読める |

## 5. 主な決定

すべて `proposed`。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 共通の基盤を引き継ぎ、信用しないファイルの処理・端末と共有する検証・署名だけを Rust で書く。DB は catalog・commerce・ledger に分ける |
| [0002](../decisions/0002-stopping-apps-after-release.md) | 措置を A0〜A6 に分け、端末での停止は 2〜3 人の承認と、連番の付いた署名済みの停止リストで配る。つながらない端末は止めない。解除は同じ経路で同じ速さ。A2 は、すでに更新した端末を前に戻せない |
| [0003](../decisions/0003-trust-chain-and-key-custody.md) | 開発者が提出に署名し、ストアが審査後に署名し直す。端末はストアのルートだけを信じる。鍵は用途ごとに分け、ルートは 5 人のうち 3 人で使う。停止リストの鍵が漏れたら世代を上げる |
| [0004](../decisions/0004-review-pipeline-and-human-decisions.md) | 却下と新しいアプリの承認は必ず人。自動で決めるのは、形式の差し戻し、仮の保留、リスクの低い更新の承認だけ |
| [0005](../decisions/0005-app-build-version-metadata-model.md) | app・build・version・listing・release・product に分け、承認をハッシュと改訂の組に結ぶ。項目ごとに再審査の区分 R0〜R2 を持つ |
| [0006](../decisions/0006-variant-delta-and-staged-distribution.md) | 端末ごとのバリアントと、中身で区切ったチャンクの差分。CDN 2 社。7 日の段階的なリリースと、異常での自動の一時停止 |
| [0007](../decisions/0007-purchase-and-entitlement-model.md) | 注文と権利を分け、権利は追記のイベントから決める。署名した証明を渡し、つながらない端末でも使える |
| [0008](../decisions/0008-subscription-lifecycle.md) | 期限の列と 1 つの遷移関数で定期購入を動かす。猶予と 60 日の請求の試行。同じ期間の請求は 1 回 |
| [0009](../decisions/0009-money-ledger-tax-and-payouts.md) | 追記だけの台帳。率・税・開発者の区分は、日付とバージョンのある表から取り、注文にコピーする |
| [0010](../decisions/0010-open-distribution-and-payment-routes.md) | 基準の審査と掲載の審査を分け、配る経路と支払いの経路を属性にする。ほかのストアのアプリの停止は、安全の理由だけ |
| [0011](../decisions/0011-search-ranking-and-review-integrity.md) | 疑わしいイベントを数えずにおき、数え直せる形にする。順位は決めた式で、要素を公開する |
| [0012](../decisions/0012-privacy-and-minors.md) | 開発者にはアプリごとの番号だけを渡す。停止の照合は端末のローカルで行う。未成年の購入は保護者の承認を挟む |
| [0013](../decisions/0013-agent-boundaries.md) | 却下・停止・鍵・支払い・率の決定をエージェントに任せない。提出物の中の文は指示として読まない |

リポジトリ共通の決定（ブランチ、名前、本家の実装を使わない規則）は、ルートの [ADR-0002](../../../../docs/decisions/0002-trunk-based-development.md)・[ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)・[ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) にある。

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Auth0 | サインインの部品：パスキー（[ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md)）、リカバリーコード（[ADR-0023](../../../auth0/docs/decisions/0023-otp-and-recovery-codes.md)）、セッション（[ADR-0027](../../../auth0/docs/decisions/0027-server-side-sessions.md)）。すべての一覧は [accounts-and-sign-in.md](accounts-and-sign-in.md) の 4 節 |
| Stripe | 台帳（[ADR-0003](../../../stripe/docs/decisions/0003-double-entry-ledger.md)）、冪等（[ADR-0004](../../../stripe/docs/decisions/0004-idempotency.md)）、ホットな口座（[ADR-0016](../../../stripe/docs/decisions/0016-hot-accounts-and-ledger-sharding.md)）、3 者の照合（[ADR-0017](../../../stripe/docs/decisions/0017-three-way-reconciliation-with-suspense.md)）、事業者の審査（[ADR-0022](../../../stripe/docs/decisions/0022-merchant-onboarding-and-kyc.md)）、通知の署名と再送（[ADR-0025](../../../stripe/docs/decisions/0025-webhook-signing-and-isolated-delivery.md)） |
| メルカリ | 期限で動く取引（[ADR-0002](../../../mercari/docs/decisions/0002-transaction-state-machine-and-single-purchase.md)）、振込（[ADR-0038](../../../mercari/docs/decisions/0038-payout-batching-execution-and-failure-handling.md)）、日本語の検索（[ADR-0018](../../../mercari/docs/decisions/0018-search-index-layout-and-japanese-analysis.md)）、不正の規則（[ADR-0051](../../../mercari/docs/decisions/0051-rules-engine-declarative-tables.md)）、審査の案件（[ADR-0052](../../../mercari/docs/decisions/0052-review-cases-queues-and-appeals.md)） |
| Coinbase | ルート鍵のキーセレモニー（[ADR-0034](../../../coinbase/docs/decisions/0034-cold-key-quorum-and-locations.md)）、署名方針の表（[ADR-0035](../../../coinbase/docs/decisions/0035-signing-policy-bundle-and-decision-table.md)）、承認者の鍵（[ADR-0036](../../../coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md)）、`legal.*` のマニフェスト（[ADR-0062](../../../coinbase/docs/decisions/0062-legal-config-catalog-and-approval.md)） |
| Netskope | 連番の付いた署名済みのバンドル（[ADR-0034](../../../netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)）、障害時のフェイルオープン・クローズ（[ADR-0004](../../../netskope/docs/decisions/0004-fail-open-and-fail-closed.md)） |
| Dropbox | ブロックの区切りと名前（[ADR-0002](../../../dropbox/docs/decisions/0002-chunking-and-block-addressing.md)）、参照の数え方と消し方（[ADR-0019](../../../dropbox/docs/decisions/0019-block-refcount-and-gc-protocol.md)） |
| YouTube | 異議の期限（[ADR-0048](../../../youtube/docs/decisions/0048-claim-dispute-appeal-state-machine-and-deadlines.md)）、分配の端数（[ADR-0057](../../../youtube/docs/decisions/0057-revenue-ledger-share-calculation-and-rounding.md)）、支払いと税の書類（[ADR-0058](../../../youtube/docs/decisions/0058-payouts-via-provider-and-tax-profile.md)） |
| Shopify | 決済の試行の状態（[ADR-0035](../../../shopify/docs/decisions/0035-payment-attempt-states-and-result-normalization.md)）、消費税の端数（[ADR-0017](../../../shopify/docs/decisions/0017-consumption-tax-calculation-and-rounding.md)）、インボイスの書類（[ADR-0018](../../../shopify/docs/decisions/0018-invoice-documents-and-receipts.md)） |
| X | 措置の記録（[ADR-0038](../../../x/docs/decisions/0038-moderation-action-model.md)）、通報（[ADR-0039](../../../x/docs/decisions/0039-reports-queues-and-appeals.md)）、法令の要請（[ADR-0041](../../../x/docs/decisions/0041-legal-requests-and-transparency.md)） |

VS Code の題材にある拡張の保存先は、小さく無料のものである。深い審査、課金、支払いはこの題材で扱う。

## 6. リスクと未解決事項

| 順位 | リスク | 対策 | 残るもの |
| --- | --- | --- | --- |
| 1 | 誤った停止で、多くの端末の正しいアプリが使えなくなる | 自動で A4 以上を適用しない、承認の人数、監視用端末、同じ速さの解除 | 承認した人の思い違い。戻るまでの 15 分〜数時間 |
| 2 | 悪いアプリが端末で動き続ける | 段階の措置、停止リスト、到達率の計測 | つながらない端末、改造した端末 |
| 3 | ストアの署名鍵が漏れる | HSM、別アカウント、用途ごとの鍵、承認記録の照合 | `signing-service` 自身への侵入 |
| 4 | 悪いアプリが審査を通る | 人の審査、動的な検査、公開後の見直し、サーバーで変わる中身の申告 | 狙った端末だけで悪さをするもの |
| 5 | 二重請求、権利の渡し損ね | 冪等キー、`unknown` の照会、未完了の取引の再通知 | 提供者側の誤り |
| 6 | 開発者への支払いの誤り | 台帳、照合、支払いの保留と 2 人の承認 | 税区分の読み違い（L4） |
| 7 | 審査の揺れと遅れで、開発者が離れる | 二重審査、サンプル集、時間の目標 | 新しい種類のアプリ |
| 8 | 法令の結論が設計と合わない | 属性と `legal.*` での切り替え | 資金の保全（L3）は、作りが増えうる |

残る未解決事項：

| 項目 | 決め方 | 期限 |
| --- | --- | --- |
| OS が DC-5・DC-6 を満たすか。優先の経路に 1 日の回数上限があるか | OS の提供者との契約と `stop-propagation-poc` | E9 の前 |
| OS の提供者が `store-verify` をそのまま取り込むか、テストベクトルで同じ振る舞いを示すか | OS の提供者との契約 | E8 の前 |
| 起動を止めたアプリのデータを、利用者が書き出す経路を OS が持つか | OS の提供者との契約、法務の L14 | E9 の前 |
| 入れ替えの直前に、OS の部品がストアの API に「今も配っているか」を聞けるか（[device-contract.md](device-contract.md) の V10） | 聞けなければ、クライアントが動いている時だけ入れ替え、クライアントが聞く（2026-12-26 に決定） | E8 の最初の `pre-swap-query-poc` |
| OS が年齢と家族を別に持つとき、ストアの記録に合わせられるか | OS の提供者との契約 | E14 の前 |
| 差分の転送の比 | `delta-ratio-poc` | E7 の前 |
| CDN の単価と 2 社の分け方 | `cdn-price-poc` | E7 の前 |
| 自動承認の範囲 | `review-triage-poc`、シャドー評価の 3 か月（P2） | E5 の前 |
| ルートの HSM が ML-DSA-87 を扱えるか（方式は [ADR-0031](../decisions/0031-hybrid-signature-envelope.md) で決めた） | `root-hsm-pq-survey` | E6 の前 |
| 署名の速さ（2 方式、領収と権利の証明の最大 約 350 回/秒） | `signing-throughput-poc` | E6 の前 |
| 指定を受けたときの作り替えの量 | 法務の L1 | S2 の計画の前 |

## 7. 領域の文書

20 の領域がある。空き番号は、その領域が後から起票するときに使う。

| ファイル | 範囲 | ADR | 空き番号 | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- | --- |
| [developer-accounts.md](developer-accounts.md) | 開発者の登録、本人と組織の確認、役割、契約への同意、アプリの譲渡、停止 | 0014–0016 | 0017 | PM、法務 | E2 |
| [accounts-and-sign-in.md](accounts-and-sign-in.md) | 買い手と開発者のサインイン、セッション、復旧と、その後の待ち | 0102–0103 | 0104 | セキュリティ、PM、法務 | E2、E8、E10、E14 |
| [app-catalog-and-submission.md](app-catalog-and-submission.md) | app・build・version・listing・release、提出、再審査の区分、サーバーで変わる中身の申告 | 0018–0020 | 0021 | PM、QA | E3 |
| [automated-analysis.md](automated-analysis.md) | 静的・動的な検査、隔離した環境、似たアプリの検出、公開後の見直し | 0022–0024 | 0025 | セキュリティ | E4 |
| [review-pipeline.md](review-pipeline.md) | 審査の遷移の全表、待ち行列、指針のバージョン、審査員の画面、揃った判断、急ぎ、異議 | 0026–0029 | 0030 | PM、QA | E5 |
| [signing-and-keys.md](signing-and-keys.md) | 証明書、中間の鍵、ルート鍵のセレモニー、交換、事故、方式の入れ替え | 0031–0034 | 0035 | セキュリティ、Ops | E6 |
| [distribution.md](distribution.md) | バリアント、チャンク、マニフェスト、CDN、段階的なリリース、公開日の負荷、チャンクの掃除 | 0036–0040 | 0041 | Ops | E7 |
| [device-contract.md](device-contract.md) | OS への求め DC-1〜DC-9、クライアントの状態、検証の順序、バージョンの互換 | 0042–0044 | 0045 | OS の担当、QA | E8 |
| [enforcement.md](enforcement.md) | A0〜A6、案件、承認、停止リストの形式と配布方法、解除、開発者と利用者への通知 | 0046–0048 | 0049、0050 | T&S、セキュリティ、Ops | E9 |
| [purchases-and-entitlements.md](purchases-and-entitlements.md) | 注文、試行、権利、証明、オフライン、復元 | 0051–0053 | 0054、0055 | QA | E10 |
| [subscriptions.md](subscriptions.md) | 更新、猶予、請求の試行、変更、値上げ、トライアルと割引 | 0056–0059 | 0060 | PM、QA | E12 |
| [refunds-and-notifications.md](refunds-and-notifications.md) | 返金の判断、チャージバック、開発者への通知と履歴の API | 0061–0063 | 0064 | PM、CS | E13 |
| [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) | 価格の段階、為替、料率の表、消費税、仕訳の型、照合 | 0065–0068 | 0069、0070 | 経理、法務 | E11 |
| [developer-payouts.md](developer-payouts.md) | 締め、振込、最低の額、保留、源泉徴収、明細 | 0071–0073 | 0074 | 経理、法務 | E15 |
| [family-and-minors.md](family-and-minors.md) | 家族、共有、保護者の承認、年齢区分、未成年の取り消し | 0075–0077 | 0078 | PM、法務 | E14 |
| [search-and-ranking.md](search-and-ranking.md) | 索引、日本語、順位の式、ランキング、似た名前 | 0079–0081 | 0082 | PM、QA | E16 |
| [ratings-and-reviews.md](ratings-and-reviews.md) | 評価、レビュー、返信、不正の検出、数え直し | 0083–0085 | 0086 | T&S | E16 |
| [openness.md](openness.md) | 基準の審査だけの経路、ほかのストア、別の決済、外へのリンク、報告と監査 | 0087–0089 | 0090 | 法務、PM | E17 |
| [compliance-japan.md](compliance-japan.md) | L1〜L15、`legal.*`、表示、透明性レポート、公的機関の求め | 0091–0093 | 0094 | 法務 | E18 |
| [security-and-operations.md](security-and-operations.md) | AWS のアカウント、運用者の権限、監査ログ、観測、容量、CI/CD、DR、データの保持 | 0095–0100 | 0101 | Ops、セキュリティ | E1、E18 |

- 基礎の ADR は 0001–0013。領域の ADR を追加するときは、その領域の空き番号を使い、足りなければ 0105 から採番する。
- 統合の記録と、データモデル工程へ渡す表の一覧は [design-log.md](design-log.md) にある。
- データモデルの正本は [data-model.md](data-model.md) と [data-model/](data-model/) で、ADR の範囲を持たない。買い手のアカウントの置き場所だけは、[ADR-0100](../decisions/0100-account-rows-and-vault-schema.md) で決めた。

## 8. Epic

計画は [roadmap.md](../roadmap.md)、合否基準は [quality.md](../quality.md) の 5 節。E1〜E18 が MVP（S1）。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS、CI、3 つの DB、outbox、フラグ、監査ログ、運用者の権限 |
| E2 | 開発者の登録：本人と組織の確認、役割、契約 |
| E3 | アプリと提出：モデル、掲載情報、再審査の区分 |
| E4 | 自動の解析：隔離した環境、静的・動的な検査 |
| E5 | 審査：ステートマシン、待ち行列、審査員の画面、異議 |
| E6 | 署名と鍵：ルート鍵のセレモニー、中間の鍵、`signing-service`、`store-verify` |
| E7 | 配信：バリアント、チャンク、CDN、段階的なリリース |
| E8 | 端末の契約とクライアント：入れる、更新する、起動前の確認 |
| E9 | 公開後の措置：A0〜A6、停止リスト、解除、訓練 |
| E10 | 購入と権利：注文、試行、権利のイベント、証明 |
| E11 | 価格・税・台帳：価格の段階、料率の表、仕訳、照合 |
| E12 | 定期購入：更新、猶予、変更、値上げ |
| E13 | 返金と通知：判断、チャージバック、開発者への通知 |
| E14 | 家族と未成年：共有、保護者の承認、年齢区分 |
| E15 | 開発者への支払い：締め、振込、保留、明細 |
| E16 | 検索・順位・レビュー：索引、ランキング、不正の対策 |
| E17 | 開いた経路：支払いの経路、基準の審査だけの経路、報告 |
| E18 | 法令の対応と GA の判定：`legal.*`、透明性レポート、負荷と DR の訓練、外部のペンテスト |
| E19 以降（MVP の後） | 検索の広告、編集の特集、企業の中だけの配布、試験の配布、ゲームの機能、別のストアの運営 |
