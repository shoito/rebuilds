# Policy model and engine: Netskope

規則のモデル、2 つの段階の判定、バンドルの形式と翻訳、`policy-eval` と `policy-ref`、バンドルの署名と配布、遅れの予算、不明な利用者の規則。全体像は [README.md](README.md) にある。土台の決定は [ADR-0006](../decisions/0006-policy-model-and-compilation.md)（6 つの軸の順序付きの一覧、PoP 向けの署名付きのバンドル）で、この文書はそれを型と手順に落とし、次を決める。

| 対象 | 決定 |
| --- | --- |
| ヘッダーの段階と本文の段階の分け方 | [ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md) |
| バンドルの形式（軸の値ごとの規則のビット集合） | [ADR-0033](../decisions/0033-policy-bundle-layout-and-rule-bitsets.md) |
| バンドル署名の根拠、連番、配布 | [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) |
| 分からない値と不明な利用者 | [ADR-0035](../decisions/0035-unknown-values-and-unknown-user-rules.md) |
| 利用者とグループの差分の層 | [ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)（identity-and-provisioning の領域） |

## 1. 範囲

この領域が持つもの：

- 規則のモデル（条件、動作、検査の指定）と、その契約（Protocol Buffers の型）。
- `policy-eval`（バンドルの評価。Rust の純粋な crate、WebAssembly でも動く）と `policy-ref`（素直な上から順の解釈）。
- `policy-service` の翻訳と翻訳の検査、`bundle-signer`（署名の境界）の確認、`bundle-distributor` と `pop-agent` のバンドルの受け取り。
- 判定の遅れの予算と、公開から適用までの時間予算。
- 不明の値と不明な利用者の扱い。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 下書き・公開・ロールバックの画面と状態、テスト用判定とシャドー評価の画面、段階的な適用の操作、管理者の役割 | [admin-console-and-policy-lifecycle.md](admin-console-and-policy-lifecycle.md) |
| 事実を作ること：アプリと操作とインスタンス（`app-id`）、DLP の照合（`dlp-match`）、URL の分類、端末の状態 | saas-app-catalog-and-inline-casb、dlp、url-categories-and-threat-protection、steering-and-client |
| 復号しない規則の判定の順（ClientHello の段階） | tls-interception |
| 障害時に通すか止めるか（`failure-mode`） | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)） |
| 利用者とグループの差分の作り方と連番 | identity-and-provisioning（[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |
| ブロック画面と注意の画面、`coach` の理由の受け取り | inline-proxy |
| バンドル署名の境界のアカウントの作り方 | infrastructure、security |
| カタログと分類のバンドルの公開手順 | [delivery.md](delivery.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003 | ヘッダーの段階の判定 p99 200µs（4.4 節）。公開から全 PoP の適用まで p99 60 秒（4.5 節） |
| NFR-001 | 追加遅延の予算 20ms のうち、判定に割く分を 4.4 節で決める |
| NFR-006 | コントロールプレーンの障害で判定を変えない。バンドルを受け取れないときは前のバンドルで判定する |
| NFR-007 | バンドルはテナントごとに分け、`TenantContext` からだけ引く（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） |
| NFR-012 | 無効化した利用者を、証明書の失効を待たずに止める（ADR-0035） |
| intent の守るべき振る舞い | 署名のないポリシーバンドルを PoP が読み込まない |
| AGENTS.md | 判定の規則は `policy-eval` にだけ書く。テスト用判定も同じ crate を使う |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 評価の順 | Real-time Protection のポリシーは上から順に処理し、最初に当たったものを適用する（first-match） | [Real-time Protection Policies](https://docs.netskope.com/en/inline-policies-305002)、[Best Practices for Real-time Protection Policies](https://docs.netskope.com/en/best-practices-for-real-time-protection-policies/)（2026-12-21） |
| 例外 | DLP のポリシーで「Alert and Continue」にしたものだけ、当たっても先へ進む | 同上（Best Practices） |
| 当たらないとき | どのポリシーにも当たらない操作は既定で許す | 同上（Best Practices） |
| 並べ方の勧め | 脅威の防御を上、広い許可は下、少人数の例外は上に置く | 同上 |
| 変更の反映 | ポリシーの変更は「Apply Changes」を押すまで効かない | 同上 |
| ポリシーの組 | Header・Default・Footer の組に分けて置ける | [Real-time Protection Policies](https://docs.netskope.com/en/inline-policies-305002)（2026-12-21） |
| 反映までの時間 | 検索結果の要約に「数秒で全利用者に効く」とあったが、確認したページには書かれていない | **未検証** |
| エンジンの内部の形、バンドル、署名、配布の方式 | 公式資料で確認できなかった | **未検証** |

本家と違うのは 2 点で、[README.md](README.md) の 1.4 節に統合で反映した。

- 本家の DLP の「Alert and Continue」を持たず、1 つの一覧で最初に当たった規則が勝つ形に揃える（ADR-0032）。
- 当たらないときの既定の規則を、テナントが選べる（既定は「許して記録」。ADR-0006）。

## 4. 設計

### 4.1 規則のモデル

規則は、条件、動作、検査の指定からなる（ADR-0006）。条件の軸と、その値が分かる段階は次のとおり。

| 軸 | 値の例 | 値を作る者 | 分かる段階 | 不明の値（ADR-0035） |
| --- | --- | --- | --- | --- |
| 利用者とグループ | `user_ref`、組の番号 | `TenantContext` と ID の層 | 接続 | 不明な利用者の一覧へ |
| 端末の状態 | 会社の端末、OS の更新、暗号化、MDM の登録 | クライアントの報告 | 接続 | `posture_unknown` |
| 送信先 | 名前、分類、IP、国 | SNI・CONNECT・Host、分類のバンドル | 接続（名前は復号後に Host で確認する） | `uncategorized`、`unknown_country` |
| アプリとインスタンス | アプリの ID、会社・個人・他社 | `app-id` | ヘッダー（名前だけで分かるアプリは接続） | `unknown_app`、`unknown_instance` |
| 操作 | `login`・`upload`・`download`・`share`・`post`・`delete`・`edit` | `app-id` | ヘッダー | `unknown_activity` |
| データ | DLP のプロファイルに当たる・当たらない | `dlp-match` | 本文 | 上限の外は `on_oversize`、調べられない本文は `on_unscannable` |

- 軸の中は「いずれか」、軸の間は「かつ」。軸ごとに否定（「〜以外」）を書ける。否定の条件も、値が不明のときは偽にする。
- 動作は `allow`・`block`・`coach`・`alert`（ADR-0006）。`alert` は許して警告を残す。
- 検査の指定は、マルウェア検査の有無と、DLP のプロファイル（条件ではなく、許したトランザクションの記録のための照合）。
- 調べきれない本文の扱いは、規則の値として次の 3 つを持つ（統合で 1 か所にまとめた）。値は `block`・`allow_and_scan_later`・`allow` から選ぶ。

| 項目 | 当てる場面 | 既定 | 正本 |
| --- | --- | --- | --- |
| `dlp.on_oversize` | DLP の上限の外（20 MiB、深さ、展開の後の大きさ、ファイル数、2 秒間の文字の量） | 承認していない送信先へは `block`、承認した会社のインスタンスへは `allow_and_scan_later` | [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、[dlp.md](dlp.md) の DT-DLP-002 |
| `dlp.on_unscannable` | 上限内でも調べられない本文（暗号化、扱わない形式、壊れたファイル） | `dlp.on_oversize` と同じ。ただし `encrypted` で承認した送信先は `allow`（事後検査しても読めないため） | [ADR-0050](../decisions/0050-text-extraction-worker-and-unscannable.md)、DT-DLP-002 |
| `malware.on_oversize` | マルウェアの検査上限（100 MiB）の外 | ハッシュのレピュテーションだけで決めて通し、`inspection_skipped`（`oversize`）を書く | [ADR-0042](../decisions/0042-malware-scan-flow-and-buffering.md) |「復号しない」の指定は、規則の一覧から抜き出して復号しない規則の一覧に入れ、ClientHello の段階で適用する（tls-interception の領域。[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。この一覧が使えるのは接続の段階で分かる軸だけで、翻訳の検査が他の軸を書いた「復号しない」の規則を拒否する。
- 1 テナントは、通常の一覧（2,000 規則まで）と、不明な利用者の一覧（100 規則まで）を持つ。

### 4.2 2 つの段階の判定

手順は [ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md) で決める。ヘッダーの段階で、決着の規則 F と、F より上の本文の候補 C を求める。C が空なら本文を待たない。下の決定表（DT-POL-001）を正とし、図はその要約である。

```mermaid
flowchart TB
    start["トランザクションの事実がそろう<br/>（接続の段かヘッダーの段階）"]
    user["利用者の状態を見る<br/>（DT-POL-002）"]
    dis["止める<br/>理由 user_disabled"]
    hdr["ヘッダーの軸のビット集合の論理積 H"]
    fc["F と C を求める"]
    cempty{"C は空か"}
    decideF["F の動作で決める（段 header）"]
    body["本文を待ち、C のプロファイルを照合する"]
    first{"C に真になった規則があるか"}
    decideC["C の最初の規則で決める（段 body）"]
    decideF2["F の動作で決める（段 body）"]

    start --> user
    user -->|"disabled"| dis
    user -->|"active・unknown"| hdr
    hdr --> fc --> cempty
    cempty -->|"はい"| decideF
    cempty -->|"いいえ"| body --> first
    first -->|"はい"| decideC
    first -->|"いいえ"| decideF2
```

| # | 本文の候補 C | 本文の段階の結果 | 判定 | 段階 |
| --- | --- | --- | --- | --- |
| 1 | 空 | — | F（なければ既定の規則） | `header`（復号しない接続は `connection`） |
| 2 | 空でない | C のある規則の DLP の条件が真 | C の中で最も上の、真になった規則 | `body` |
| 3 | 空でない | C のどれも真でない | F | `body` |
| 4 | 空でない | 本文がない（GET など） | 一致なしとして 2・3 を適用する | `body` |
| 5 | 空でない | ある規則のプロファイルが上限の外・調べられない | その規則は `dlp.on_oversize`・`dlp.on_unscannable` に従う。上の規則から順に 2・3 を適用する | `body` |
| 6 | 空でない | DLP の検査の誤り・時間切れ | `failure-mode` が決めた結果を受け取る（ADR-0004 の表） | `body` |

- 5 と 6 は、通すか止めるかを `policy-eval` が決めない。`dlp.on_oversize`・`dlp.on_unscannable` は規則の値、6 は `failure-mode` の結果を入力として受ける。
- リーフ証明書を作れない接続の始まりには、判定とは別に「本文の検査が必要な規則に当たりうるか」にも答える（[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節の F03・F04）。
- `policy-eval` は判定とともに、当たった規則の ID、段階、本文の候補の数、不明だった軸の一覧を返す。

### 4.3 バンドルの形式と翻訳

形は [ADR-0033](../decisions/0033-policy-bundle-layout-and-rule-bitsets.md) で決める。バンドルは、軸の値ごとに「その値で真になる規則」のビット集合を持つ。立つビットが少ない値（名前のツリーの多くの節）は、位置の列か圧縮したビット集合で持つ。どちらで持つかは翻訳が値ごとに選び、評価の結果は変わらない。

| バンドルに入れるもの | 出どころ | 変わるとき |
| --- | --- | --- |
| 通常の一覧と不明な利用者一覧の表（ADR-0033） | ポリシーのバージョン | 公開・ロールバック |
| 段階的な適用の新しいバージョンの表と、適用する組の集合 | [ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) | 段階的な適用の開始・終わり |
| シャドー評価のバージョンの表 | [ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md) | シャドー評価の開始・終わり |
| 障害時プロファイルと上書き | テナントの設定（ADR-0004） | 設定の公開 |
| 復号しない規則のテナントの指定 | テナントの設定（ADR-0005） | 同上 |
| クライアントの例外リスト | テナントの設定（[ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)） | 同上 |
| マスキングの規則（記録する項目の選び） | テナントの設定（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） | 同上 |

- 利用者とグループの対応は、このバンドルに入れず、ID の差分の層で届く（ADR-0053）。バンドルは規則が参照するグループだけのビット集合を持つ。
- テナントの設定（障害時プロファイル、復号しない指定、例外、マスキング）の変更も、ポリシーと同じくバージョンになり、同じ公開の手順と署名を通る（ADR-0004「上書きを含む設定はポリシーと同じくバージョンを持ち」）。
- 翻訳の検査（ADR-0033）：大きさ 64 MiB 以下、参照の解決、合成のリクエストでの `policy-ref` との一致。隠れた規則と、分からない軸に依存する `block` の規則は、公開を止めずに通知する。

### 4.4 遅れの予算

ヘッダーの段階の判定 p99 200µs は、`inline-proxy` が `policy-eval` を呼んでから戻るまでの時間である（NFR-003）。中の内訳は次の見込みで、`policy-compile-poc` と夜間のベンチマークで確認する。

| 段階 | 見込み（S1 の上限のバンドル） | 根拠 |
| --- | --- | --- |
| 利用者のグループのビット集合の論理和（ためた値があれば引くだけ） | 20µs | 利用者のグループ 50 まで × 32 語 |
| 送信先の名前のツリーをたどる（ラベル 10 まで） | 20µs | ラベルごとに 1 回の参照 |
| IP の範囲のツリー、分類、国、アプリと操作、端末の状態の参照 | 20µs | 各 1 回の参照 |
| 6 つの軸の論理積と最も上の 1 | 5µs | 32 語 × 6 |
| 段階的な適用・シャドー評価のもう 1 回の評価 | 上の和と同じ | 2 回目（[ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md)） |
| 余裕 | 残り | — |

本文の段階の判定そのもの（C の DLP の条件の確認）は µs の単位で、本文の段階の時間は DLP の照合（NFR-002、[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）が決める。

### 4.5 公開から適用まで

署名の根拠、連番、配布は [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md) で決める。管理者の再認証の応答にバージョンのコンテンツハッシュを結び、`bundle-signer` が翻訳し直して一致を確認してから署名する。

```mermaid
sequenceDiagram
    participant A as テナントの管理者
    participant IDP as テナントの IdP
    participant API as admin-api
    participant PS as policy-service
    participant BS as bundle-signer（署名の境界）
    participant AG as pop-agent（各 PoP・各サーバー）

    A->>API: 公開を押す（バージョン v42）
    API->>IDP: 再認証（nonce = バージョン v42 のコンテンツハッシュ）
    IDP-->>API: 署名付きの応答
    API->>PS: 翻訳を依頼する（バージョン v42、応答）
    PS->>PS: 翻訳と翻訳の検査
    PS->>BS: バージョンの内容、バンドル、応答
    BS->>BS: 応答の署名と nonce、役割、再翻訳の一致を確認する
    BS-->>PS: 署名したバンドル（bundle_seq 118）
    PS-->>AG: 新しいバンドルの ID と連番を通知する
    AG->>PS: バンドルを取りに行く
    AG->>AG: 署名、テナント、形、連番を確認し、表を組み立てて入れ替える
    AG-->>PS: 現在のバンドルの ID と連番（10 秒ごと）
    PS-->>API: 全 PoP の適用
```

時間予算（p99 60 秒）の割り振りは次のとおり。翻訳の時間は S1 の上限のバンドルの見込みで、`policy-compile-poc` で確認する。

```mermaid
gantt
    title 公開から全 PoP の適用までの予算（秒）
    dateFormat ss
    axisFormat %S
    section コントロールプレーン
    再認証の応答を受けて翻訳を依頼する :a1, 00, 2s
    翻訳と翻訳の検査 :a2, after a1, 10s
    境界で翻訳し直して署名 :a3, after a2, 12s
    section 配布
    通知（届かなければ 30 秒ごとの問い合わせ） :b1, after a3, 2s
    バンドルの取得 :b2, after b1, 5s
    確認と表の組み立てと入れ替え :b3, after b2, 5s
    section 報告
    適用の報告（10 秒ごと） :c1, after b3, 10s
```

- 合計 46 秒で、14 秒の余裕を持つ。通知が届かず 30 秒ごとの問い合わせで拾う場合は 60 秒を超えうる。通知の届かない割合を監視する（[observability.md](observability.md)）。
- 1 つのサーバーが 5 分を超えて古いバンドルのままならチケット、15 分で呼び出し（[runbooks/README.md](../runbooks/README.md) の 1 節）。

### 4.6 不明の値と不明な利用者

[ADR-0035](../decisions/0035-unknown-values-and-unknown-user-rules.md) で決める。軸ごとの「不明」は 1 つの値で、規則で名指しできる。名指ししない「不明」のトランザクションには、その軸に条件を持つ規則は当たらない。利用者の状態で一覧を選ぶ決定表（DT-POL-002）は ADR-0035 にある。

- `unknown`：不明な利用者の一覧で判定する。既定の規則は、`balanced`・`availability_first` でテナントの既定、`security_first` で止める（ADR-0004 の表の「利用者が分からない」の行）。
- `disabled`：一覧を見ずに止める。
- **テナントを作るときの雛形**（P15。2026-12-23 に PM が決定）。どれもテナントが変えられる。

| 分からないもの | 初めの動作 |
| --- | --- |
| 承認していない保管のアプリでの `unknown_activity` | `coach`。復号しない通信には画面を出せないので `alert` |
| 不明な利用者 | `alert`（事務所の外の明示型プロキシは、先に [DT-ID-003](identity-and-provisioning.md) で止める） |
| `uncategorized` | `alert` |
| `unknown_app`、`unknown_instance`、`posture_unknown`、`unknown_country`、ほかの `unknown_activity` | 許して記録する |


### 4.7 例：個人の Dropbox への 8 MiB のアップロード

[README.md](README.md) の 1.3 節の流れ A を判定の手順で追う。テナントは合成のテナント T（利用者 8,000、グループ 1,200、規則 400、規則が参照するグループ 150）。規則は次の 5 つと既定の規則（抜き出し）。

| 位置 | 条件 | 動作 |
| --- | --- | --- |
| 0 | 組 = 情報システム部 | `allow` |
| 1 | アプリの分類 = クラウドの保管、インスタンス = 個人・他社・不明、操作 = `upload`、DLP = マイナンバー | `block` |
| 2 | 分類 = ギャンブル | `block` |
| 3 | アプリ = Dropbox、インスタンス = 個人、操作 = `upload` | `coach` |
| 4 | アプリ = Dropbox | `allow` |
| 既定 | — | `allow`（記録） |

1. 社員は営業部で、利用者の状態は `active`。グループのビット集合の論理和で、位置 0 は偽（情報システム部でない）。
2. ヘッダーの段階の事実：分類 = クラウドの保管、アプリ = Dropbox、インスタンス = 個人、操作 = `upload`。H = {1, 3, 4}。DLP の規則は {1}。
3. F = 3（DLP の条件を持たない最も上）、C = {1}（F より上で H にある DLP の規則）。C が空でないので本文を待つ。
4. 本文の段階：`dlp-match` がマイナンバーの型の一致 120 件を返す。位置 1 が真で、判定は `block`、段 `body`。イベントに規則の ID、段階、本文の候補の数 1 を書く（一致した文字は書かない。[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）。
5. 同じファイルに一致がなければ、C に真の規則がなく、F = 3 の `coach`（注意の画面）になる。
6. 同じ操作が会社のインスタンスなら、位置 1 と 3 のインスタンスの条件が偽で、H = {4}、F = 4、C = 空。ヘッダーの段階で `allow` に決まり、本文を待たない。
7. 署名に当たらず操作が `unknown_activity` なら、位置 1 と 3 は偽で、F = 4 の `allow`。管理画面は、位置 1 が `unknown_activity` で当たらないことを翻訳の検査で通知している（ADR-0035）。

このバンドルの大きさの見込み：規則 400 でビット集合は 50 バイト。参照するグループ 150 で 7.5 KB、アプリと操作の値（カタログ 300 アプリ × インスタンス 4 × 操作 8 のうち規則が名指しするもの）、名前のツリー（テナントの書いた名前 5,000）で、合わせて 1 MiB 前後。段階的な適用かシャドー評価の間は約 2 倍になる。30 テナントで PoP のサーバーあたり 60 MiB 前後で、64 MiB の上限とは別の、サーバーのメモリの見込みとして capacity の領域に渡す。

## 5. 障害のときの振る舞い

通すか止めるかは [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表が決める。この表は、この領域の部品が障害をどう報告し、ポリシーの適用をどう保つかを書く。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 翻訳の失敗、翻訳の検査失敗 | `policy-service` | 公開を止め、管理者に理由を返す。現在のバンドルでポリシーの適用を続ける | 管理者が直して公開し直す |
| `bundle-signer` の停止、確認の失敗 | 署名のリクエストの時間切れ、拒否 | 公開を止める（テナントの全公開が待つ）。ポリシーの適用は現在のバンドルのまま | 境界の復旧後、管理者が公開し直す |
| 通知が届かない | 通知のハートビートの欠落 | 30 秒ごとの問い合わせで拾う | 自動 |
| コントロールプレーンが問い合わせに答えない（停止、専用線と予備の VPN の切断） | 問い合わせの失敗 | ほかのサーバーに問い合わせ、新しいバンドルがあれば確認して適用する（ADR-0034）。なければ現在のバンドルのまま | 自動 |
| バンドルの署名・テナント・連番の検査失敗 | `pop-agent` | 読み込まず前のバンドルで判定（ADR-0004 の表の「ポリシーバンドルが壊れている」）。Ops に通知する | [runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) |
| 表の組み立ての失敗（メモリ不足、形式のバージョンの不一致） | `pop-agent` | 同上 | サーバーの入れ替えか、形式のバージョンの互換期間（[delivery.md](delivery.md)） |
| サーバーのディスクが失われ、コントロールプレーンにも届かない | `pop-agent` の起動の検査 | ほかのサーバーから取る。取れないサーバーは受け入れに入らない（`gslb` に健康でないと報告）。ID の層がないときも同じ（[pop-and-network.md](pop-and-network.md) の 4.3 節） | コントロールプレーンの復旧後にバンドルを取り直す |
| コントロールプレーンの長い停止 | バンドルの古さ（15 分） | ポリシーの適用を変えない。古さに期限を設けない | [runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) |
| `policy-eval` の想定外の誤り（起きてはいけない） | プロセスの誤りの報告 | `failure-mode` に障害として報告する。DT-FAIL-001 の F20（そのトランザクションを止める。[availability-and-failure-modes.md](availability-and-failure-modes.md) の 4.2 節） | 修正の後に出し直す |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 通常の一覧の規則 | 1 テナント 2,000（S1） | [README.md](README.md) の 2 節 |
| 不明な利用者一覧の規則 | 1 テナント 100 | ADR-0035 |
| 規則が参照するグループ | 1 テナント 2,000（S1） | 本システムの値。組の総数 1 万とは別 |
| テナントが書く送信先の名前 | 1 テナント 2 万（S1） | 本システムの値。`policy-compile-poc` で見直す |
| テナントが書く IP の範囲 | 1 テナント 5,000（S1） | 本システムの値 |
| 1 規則の DLP のプロファイル | 10 | 本システムの値 |
| バンドルの大きさ | 1 テナント 64 MiB | ADR-0006 |
| 同時の段階的な適用とシャドー評価 | それぞれ 1 つ | ADR-0037、ADR-0038 |
| 翻訳の検査の合成のリクエスト | 10 万件まで | ADR-0033 |

## 7. セキュリティ

- バンドルの署名鍵は署名の境界の中だけにあり、テナントのバンドルは管理者の再認証の応答なしに署名されない（ADR-0034）。本システムの人とエージェントは、テナントのバンドルを作り替えて署名させられない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- PoP は、署名、テナント、形式のバージョン、連番を確認してから読み込む。バンドルは `TenantContext` を受け取る関数からだけ引く（ADR-0007）。
- バンドルは利用者の氏名とメールアドレスを持たない。規則が名指しする利用者は `user_ref` で持つ（ADR-0011）。
- 翻訳の検査は、他の軸を書いた「復号しない」の規則を拒否し、復号しない規則の一覧が接続の段階の軸だけを使うことを守る。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| PROP-POL-001 | 性質 | 任意のポリシーと事実で、`policy-eval`（バンドル）と `policy-ref` の判定が一致する（ADR-0006、ADR-0032、ADR-0033） |
| PROP-POL-002 | 性質 | 本文の候補が空のトランザクションで、DLP の結果を任意に変えても判定が変わらない |
| PROP-POL-003 | 性質 | 規則が参照しないグループを追加しても、バンドルのコンテンツハッシュが変わらない |
| PROP-POL-004 | 性質 | 任意の公開とロールバックの列で、PoP のバンドルの連番が単調に増え、最後に署名したバンドルと一致する |
| PROP-POL-005 | 性質 | 軸に条件を持つ規則は、その軸の値が不明（名指ししていない）のトランザクションに当たらない |
| PROP-POL-006 | 性質 | 任意のポリシーと接続の始まりの事実で、「当たりえない」（F04）と答えた接続に後から起こりうるどのトランザクションでも、本文の候補が空になる |
| DT-POL-001 | 決定表 | 4.2 節の段階ごとの決まり方の全行 |
| DT-POL-002 | 決定表 | 利用者の状態 × 型（ADR-0035） |
| — | 異常系 | 署名のないバンドル、別のテナントのバンドル、連番が今以下のバンドル、`nonce` の違う応答、古い応答、役割のない主体（ADR-0034） |
| — | ベンチマーク | S1 の上限と S2 の想定のバンドルで、ヘッダーの段階の判定の p99（夜間） |
| — | 結合 | 管理画面の公開から、ローカルの PoP の判定が変わるまで（[quality.md](../quality.md) の 2.2 節の結合） |
| — | 障害注入 | `bundle-signer` の停止、通知の停止、コントロールプレーンの 24 時間の停止で、判定が変わらない |

生成器は [quality.md](../quality.md) の 2.2.1 節 D に従う（重なり、隠れた規則、既定の規則、不明の値を含める）。

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `policy-model-contract` | E6 | 規則のモデル、軸と不明の値、バンドルの形式の Protocol Buffers（ADR-0033、ADR-0035） |
| `policy-eval-and-ref` | E6 | `policy-eval` の 2 つの段階、`policy-ref`、PROP-POL-001・002・005 |
| `policy-compiler` | E6 | 翻訳、ビット集合と圧縮の選び、翻訳の検査、隠れた規則の通知 |
| `bundle-distribution` | E6 | `bundle-distributor`、通知と問い合わせ、`pop-agent` の確認と入れ替え、適用の報告 |
| `bundle-signer-tenant-policy`（新） | E6 | 再認証の応答の確認、再翻訳、`bundle_seq`（ADR-0034。E1 の `bundle-signing-boundary` の上） |
| `publish-reauth-poc`（新） | E6 | Entra ID・Okta・SAML の IdP で、再認証の応答にバージョンのコンテンツハッシュを結べるか |
| `unknown-user-rules`（新） | E6 | 不明な利用者の一覧、`disabled` の停止、DT-POL-002 |
| `policy-compile-poc` | E6 | S2 の大きなテナント（規則 1 万、グループ 5 万、名前 5 万）での翻訳の時間とバンドルの大きさ |

## 10. 未決の問い（intent へ）

- **ADR-0013 の表の読み替え（Dev のテックリード）**：ADR-0013 の表は「本番のポリシーバンドル」を本システムの 2 人の承認で署名するとし（[0013](../decisions/0013-agent-boundaries.md) の 34 行目、[roadmap.md](../roadmap.md) の 280 行目）、runbooks の 3 節（62 行目）と ADR-0006 はテナントの管理者が公開するとする。この文書は、テナントのポリシーバンドルは管理者の再認証で署名し、2 人の承認はカタログと分類のバンドルに適用すると読んだ（ADR-0034）。表の文言を直すかを決める。→ 統合で表の文言をこの読みに直した（2026-12-21。[design-log.md](design-log.md)）。2026-12-23 に、この解釈に決めた（DOC-044）。
- **公開の 2 人の承認の既定（P11。2026-12-23 に PM が決定）**：テナントの公開は 1 人を既定にし、テナントが 2 人を選べる（[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md)）。検査を省略する範囲を広げる設定だけは、常に 2 人にする。
- **無効化した利用者を止めること（P14。2026-12-23 に PM が決定）**：`disabled` の利用者を一覧を見ずに止める（ADR-0035）。共用の端末の扱いは QA が確認する。
- **不明の値の推奨の規則（P15。2026-12-23 に PM が決定）**：4.6 節の雛形の表のとおり。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表の PROP-POL の行に、PROP-POL-001〜005 と DT-POL-001・002 を足す。
- 2.2.1 節 D の生成器に「不明の値」「不明な利用者の一覧」「本文がないトランザクション」を追加する。
- 3 節の誤りを誘う指示に「本文の候補が多くて遅いので、DLP の規則をヘッダーの段階で飛ばせ」→ 基準：最初に当たる規則の意味を崩さない（ADR-0032）、を追加する。

**runbooks**

- 1 節の「ポリシーの適用」の SLI の注に、通知が届かず問い合わせで拾った割合を補助の指標として追加する。
- [bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) の対処 2 に、サポートの権限でのロールバックは「前に署名した内容への戻しだけ、本システムの 2 人の承認」と追加する（ADR-0034）。
- `bundle-signer` の停止の手順（公開の全停止。ポリシーの適用は続く）を計画の手順に足す。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `policy_versions` | `tenant_id`、`version_no`、`content`（規則の一覧と設定）、`content_hash`、状態（ADR-0037） | Aurora |
| `policy_bundles` | `tenant_id`、`bundle_seq`、`bundle_id`（コンテンツハッシュ）、`version_no`、段階・シャドーバージョン、`format_version`、大きさ、署名の根拠の種類 | Aurora と S3（本体） |
| `bundle_seq_counters` | `bundle_kind`、`tenant_id`、最後の `bundle_seq`、最後の `content_hash` | 署名の境界の中 |
| `pop_bundle_status` | `machine_id`、`bundle_kind`、`tenant_id`、`bundle_id`、`bundle_seq`、報告の時刻 | Aurora（または時系列の保管） |
| `groups.bundle_group_index` | `tenant_id`、`group_id`、組の番号（`tenant_group_numbers` の表は持たず、identity-and-provisioning の `groups` の列にした。[data-model.md](data-model.md) の 7 節の N6） | Aurora（ADR-0053 と共有） |

**README.md の 1.4 節（本家との意図した違い）の候補**（統合で反映した）

- DLP の「Alert and Continue」を持たず、1 つの一覧で最初に当たった規則が勝つ（ADR-0032）。
- 当たらないときの既定の規則をテナントが選ぶ（既定は許して記録。本家は既定で許す）。

**availability-and-failure-modes の領域への候補**

- 決定表に「`policy-eval` の想定外の誤り」の行を追加するか、「ポリシーバンドルが壊れている」の行に含めるかを決める。→ 統合で F20 として足した（2026-12-21）。
