# App catalog and submission: App Store

アプリ・ビルド・バージョン・掲載情報・リリースのモデル、提出の受け取り、再審査の区分、サーバーで変わる中身の申告を決める。全体像は [README.md](README.md) にある。土台は [ADR-0005](../decisions/0005-app-build-version-metadata-model.md) である。

| 対象 | 決定 |
| --- | --- |
| 提出のコピーと、公開するものを指す仕組み | [ADR-0018](../decisions/0018-submission-snapshots-and-live-pointer.md) |
| 再審査の区分の決め方 | [ADR-0019](../decisions/0019-derived-change-class.md) |
| サーバーで変わる中身の申告 | [ADR-0020](../decisions/0020-declared-remote-behaviour.md) |

## 1. 範囲

この領域が持つもの：カタログのモデル、バンドルの受け取り、提出のコピー、再審査の区分の表、公開してよいかの条件、前のものへのロールバック方の決まり、中身の申告。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| バンドルを開くこと、所見、コードと見る線 | [automated-analysis.md](automated-analysis.md) |
| 審査の遷移と決定 | [review-pipeline.md](review-pipeline.md) |
| マニフェスト、バリアント、段階の割合、CDN | [distribution.md](distribution.md) |
| 端末でのビルド番号の確認 | [device-contract.md](device-contract.md) |
| 価格の段階と幅、値上げの同意 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md)、[subscriptions.md](subscriptions.md) |
| 誰が提出できるか | [developer-accounts.md](developer-accounts.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003（配信停止を 5 分以内） | 公開中のものを、参照先 1 つで決める |
| NFR-005（承認のないビルドへの署名 0 件） | 承認をコピーのハッシュに結ぶ |
| NFR-006（審査の時間） | 審査の不要な変更を R0 で待たせない |
| NFR-017（アクセシビリティ） | 掲載情報の画像に、代わりの文の欄を持つ |

## 3. 本家の仕様（確認したこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 同時の提出 | 端末の種類ごとに最大 2 つ。アプリのバージョンを含むもの 1 つと、含まないもの 1 つ | [Overview of submitting for review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/overview-of-submitting-for-review/) |
| 提出の中身 | バージョンのほか、アプリ内の購入、定期購入、催し、商品の画面の別の形などを一緒に出せる。1 つが落ちても、外して残りを進められる | 同上、[App Review](https://developer.apple.com/distribute/app-review/) |
| 待っている間の編集 | 一部の情報は直せる。スクリーンショットは直せない | [App and submission statuses](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-submission-statuses/) |
| ビルドの見分け方 | バンドルの識別子とバージョン番号で結び、ビルドの文字列で一意に見分ける | [Upload builds](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) |
| 大きさの上限 | 展開した後で 4 GB | [Maximum build file sizes](https://developer.apple.com/help/app-store-connect/reference/app-uploads/maximum-build-file-sizes/) |
| 隠した機能 | 指針の 2.5.19 が、隠した・眠っている・書いていない機能を禁じる | [Guidelines](https://developer.apple.com/app-store/review/guidelines/) |
| 更新のないアプリ | 3 年更新がなく入手も少ないアプリに、90 日以内の更新を求める | [Respond to an app removal](https://developer.apple.com/help/app-review/safe-and-trusted-store/app-removals) |
| 前のバージョンへのロールバック、掲載情報の改訂の内部の持ち方 | — | **未検証** |

## 4. モデル

### 4.1 表の関係

承認したものから公開中のものまでが、どうつながるかを示す。列は 14 節に書く。

```mermaid
erDiagram
    apps ||--o{ builds : "持つ"
    apps ||--o{ versions : "持つ"
    apps ||--o{ listing_revisions : "言語ごと"
    listing_snapshots }o--o{ listing_revisions : "並べる"
    submissions }o--|| listing_snapshots : "固定する"
    submissions }o--o| builds : "固定する"
    versions ||--o{ version_revisions : "追加するだけ"
    version_revisions }o--|| builds : "指す"
    version_revisions }o--|| listing_snapshots : "指す"
    version_revisions }o--|| review_decisions : "根拠"
    releases }o--|| version_revisions : "live_revision_id"
```

- `apps.app_id` は、譲渡しても変わらない。バンドル内の識別子とは 1 対 1 に結び、消したアプリの識別子も再び使わない。
- `builds` は、受け取ったバンドルの SHA-256、ビルドの番号、ツールのバージョン、バンドルから読んだ権限と部品の一覧を持つ。行を直さない。
- **ビルドの番号**は、アプリの中で前に進むだけの整数である。受け取りの時に、これまでに受けた最大より大きいことを確認する。却下や取り下げになった番号も使い直さない。
- `releases` は国ごとに持たない。対象の国の一覧を持ち、国ごとの違いは「出す・出さない」だけにする。

### 4.2 バンドルの受け取り

信用しないファイルがどこで初めて開かれるかを示す。`developer-portal` はバンドルの中を見ない。

```mermaid
sequenceDiagram
    participant D as 開発者・CI
    participant P as developer-portal
    participant S as S3 の受け口
    participant K as package-processor
    participant R as review-service
    D->>P: 送る準備（大きさ、SHA-256、ビルドの番号）
    P->>P: submit が開いているか、番号が進むか
    P-->>D: 分けて送るための URL（1 時間）
    D->>S: バンドルを分けて送る
    D->>P: 送り終わった
    P->>K: outbox で依頼
    K->>S: 読んで SHA-256 と開発者の署名を検証する
    K->>P: ビルドの事実（権限、部品、大きさ）
    D->>P: 掲載情報と申告を付けて提出
    P->>R: コピーを固定して submitted
```

- 受け口のファイルは、コンテンツハッシュが合った時に、書き換えのできない保存先へ移す。合わなければ 24 時間で消す。
- 同じ SHA-256 の 2 度目の受け取りは、前の結果を返す。
- 提出は `Idempotency-Key` を受ける。

## 5. 再審査の区分（DT-APP-001）

ADR-0005 の表を全項目に広げた。この表が正本である。比べる相手は、最後に承認を通った組にする。

| 項目 | 級 | 注 |
| --- | --- | --- |
| 価格の段（決めた幅の中） | R0 | 幅は `pricing-tax-and-ledger` の領域。値上げの同意は別にかかる |
| 価格の段（幅を超える） | R1 | 誤りと、だます価格を見る |
| 売る国を減らす | R0 | |
| 売る国を増やす | R1 | 国ごとの年齢区分と、必要な許可を見る |
| 段階の割合、公開の日時 | R0 | |
| 宣伝の一文 | R0 | 機械の検査だけ。禁じた言葉に当たれば R1 |
| 問い合わせ先の URL | R0 | 週に 1 回、つながるかを見る |
| プライバシーの方針の URL | R1 | |
| 名前、開発者の表示名、アイコン | R1 | 似たアプリの検査（[automated-analysis.md](automated-analysis.md)）を必ず通す |
| 説明、スクリーンショット、動画、分類、検索の言葉 | R1 | |
| 新しい言語の掲載情報 | R1 | |
| 年齢区分 | R1 | 下げる変更は、人が必ず見る（DT-REV-003） |
| データの扱いの表示 | R1 | |
| 売る物の名前・説明・画像 | R1 | |
| いまある種類の、新しい売る物 | R1 | |
| 新しい種類の購入、定期購入の新しいまとまり | R2 | |
| 支払いの経路の追加（`payment_route`） | R2 | [ADR-0010](../decisions/0010-open-distribution-and-payment-routes.md) |
| 中身の申告の行を直す・減らす | R1 | |
| 中身の申告に、新しい種類の行を追加する | R2 | |
| 新しいビルド | R2 | 権限が増えなくても R2。危険が低ければ自動承認の条件（DT-REV-003）に進む |
| 持ち主の譲渡 | R2 | [ADR-0016](../decisions/0016-app-transfer-and-ownership-periods.md) |
| 表にない項目 | R2 | 担当に通知する |

- 全体の区分は、変わった項目のいちばん重いものにする。
- **R2 は「人が必ず見る」という意味ではない。** すべての検査を通す、という意味である。人が見るかは DT-REV-003 が決める。
- 級の決め方のバージョンは `change_class_versions` に置き、提出にコピーする。

## 6. 公開してよいか（DT-APP-002）

`live_revision_id` を替える前に、毎回すべてを確認する。1 つでも欠ければ替えない。

| 番号 | 条件 | 欠けたとき |
| --- | --- | --- |
| P1 | 指す `version_revisions` に有効な承認がある。ビルドとコピーのハッシュが決定と一致する | 止めて、呼び出し（SEV1） |
| P2 | 開発者の `publish` が開いている（DT-DEV-001） | 理由を画面に出す |
| P3 | アプリ全体に `release_pause`・A3・A5・A6 が効いていない。出すビルドそのものに A2・A4 が効いていない | 理由を画面に出す。悪いビルドに A2・A4 が効いていても、**直した別のビルドは出せる**。A1 の間も更新は出せる |
| P4 | すべてのバリアントのマニフェストに署名があり、指すパックが公開の場所にある（[ADR-0040](../decisions/0040-pack-retention-and-sweep.md)） | 待つ。30 分で呼び出し |
| P5 | 決定の `scope` が経路に合う。このストアに載せるには `baseline` と `listing` の両方 | 載せない |
| P6 | 対象の国が、承認された国内にある | その国だけ外す |
| P7 | 開発者の決めた日時が来ている | 待つ |
| P8 | 一緒に出す売る物が承認されている | 開発者が外して出すか待つかを選ぶ |
| P9 | `legal.*` の値がないために閉じているものに当たらない（[compliance-japan.md](compliance-japan.md)。例：L12 の間の、暗号の申告が「あり」の提出） | 閉じていることを提出前に示す |

- 条件の確認と参照先の替えは、`catalog` の 1 つのトランザクションで行う。`releases` の行をロックし、`row_version` で同時の操作を 1 つにする。
- 承認を後から無効にするときは、同じトランザクションで、参照先を前の有効な組へ替えるか、A1 の行を足す。無効な組が見えている間を作らない（PROP-APP-001）。
- 何を端末に渡すかは、この参照先と、効いている措置を重ねて決める（[distribution.md](distribution.md) の DT-DLV-002、[ADR-0038](../decisions/0038-release-pointer-and-manifest-access.md)）。措置は、参照先を書き換えない。
- 替えたことは outbox で、`storefront-api`・検索・配信へ送る。

## 7. 前のものへのロールバック（DT-APP-003）

公開中の組は、審査なしで前へ戻せる（ADR-0005）。ただし、端末は今より小さい番号のビルドを入れない（DC-4、[ADR-0042](../decisions/0042-privileged-install-agent-and-verify-order.md)）。解除の効く範囲は次のとおりで、A2 も同じ限りを持つ。

| 戻すもの | 新しく入れる端末 | すでに新しいビルドの入った端末 | 審査 |
| --- | --- | --- | --- |
| 掲載情報だけ | すぐ前の掲載情報になる | 同じ | 不要（承認済みの組） |
| サーバーで切り替える機能 | 開発者が切る | 同じ | 不要（申告済みのもの） |
| ビルド（参照先を前へ） | 前のビルドが入る | **変わらない。前のビルドは入らない** | 不要（承認済みの組） |
| ビルド（前の中身に、大きい番号を付けて出し直す） | 直ったビルドが入る | 更新で直る | R2。番号のほかが前の承認済みのビルドと同じなら、DT-REV-003 の M0 で早く通す |

- 画面は、ビルドを戻す操作前に「すでに更新した約 N 台は直りません」と数を示し、出し直しの手順を続けて出す。
- 出し直しが前と同じ中身かは、`content_tree_hash` で比べる。番号・署名・作った日時を除いた、バンドル内のファイルのハッシュのツリーである。
- 戻すと、新しいビルドの入った端末は、公開中のものより大きい番号を持つ。更新の確認では「更新なし」と答える。
- 参照先をすぐに前へ戻せるのは、直前の 2 つの公開したビルドまでである（ADR-0040）。それより前は、原本からパックを作り直す。
- 新しいビルドが危険で、更新を待てないときは、A4 を使う（[ADR-0002](../decisions/0002-stopping-apps-after-release.md)）。

## 8. サーバーで変わる中身の申告

型は [ADR-0020](../decisions/0020-declared-remote-behaviour.md) にある。申告が、審査と公開後の見直しでどう使われるかを示す。

```mermaid
flowchart LR
    dec["申告 remote_behaviors"]
    pkg["バンドルから読んだ切り替えと通信の先"]
    gap["申告の欠落の疑い"]
    rev["審査員。すべてを開けて見る"]
    prof["振る舞いの記録"]
    re["公開後の見直し"]
    case["案件"]
    dec --> gap
    pkg --> gap
    gap --> rev
    dec --> rev
    rev --> prof
    prof --> re
    dec --> re
    re -->|"申告の外の変化"| case
```

- 審査用アカウントと切り替えの手順は、提出の必須の項目にする。動かなければ `needs_info` で尋ねる。
- 審査用アカウントのパスワードは、暗号化して持つ。担当の審査員と動的な検査だけが読める。決定の 30 日後に消す。
- 申告に書いたことは、許されるとは限らない。指針に反するものを申告しても、却下になる。

## 9. 例：審査中に、スクリーンショットだけを直す

公開中は、ビルド 41 と掲載情報のコピー L7。

| 時刻 | イベント | 公開中 |
| --- | --- | --- |
| 月 10:00 | ビルド 42 と L8（説明を変えた）を提出。級は R2 | 41 + L7 |
| 月 15:00 | スクリーンショットの誤字を直したい。L7 を元に L9 を作り、掲載情報だけの提出を出す。級は R1 | 41 + L7 |
| 月 15:05 | もう 1 つ掲載情報だけの提出を出そうとする。同じ種類が開いているので受けない | 41 + L7 |
| 火 9:00 | L9 が承認。公開中の `version` に `rev` 2（41 + L9）を足し、参照先を替える | 41 + **L9** |
| 火 14:00 | 42 + L8 が承認 | 41 + L9 |
| 火 14:01 | 公開を押す。「L9 で直したスクリーンショットが、L8 では直っていない」と出る | 41 + L9 |
| 火 14:05 | 開発者は L8 に L9 の修正を足した L10 を作り、42 への掲載情報だけの提出を出す。前の種類の提出は閉じているので受ける | 41 + L9 |
| 火 18:00 | 42 + L10 が承認。公開する | **42 + L10** |

- 42 + L9 という組は、一度も公開されない。誰も見ていないからである。
- 掲載情報だけの提出は、公開中の `version` のほか、承認が済んで公開を待つ `version` にも出せる。どちらも「掲載情報だけ」の 1 枠を使う。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| バンドルの送信が途中で切れる | 送り終わりの合図がない | 24 時間は続きから送れる | その後は消す |
| `package-processor` が遅れる | 依頼から 30 分 | ビルドは「処理中」のまま。提出は受けない | 待ち行列が進む。原本は残る |
| 参照先を替えた後、outbox が遅れる | 遅れ 1 分 | 店の画面は前のまま。マニフェストの渡し方は `releases` を直接に読むので、停止は遅れない | 再送 |
| 署名が終わらない | P4 が 30 分 | 公開しない。前のものが見え続ける | 呼び出し。[signing-and-keys.md](signing-and-keys.md) |
| `catalog` の障害 | 監視 | 提出と公開は止まる。入手と更新は、CDN とキャッシュで続く | フェイルオーバー |

## 11. 上限とセキュリティ

| 対象 | 値（想定） |
| --- | --- |
| バンドルの大きさ（展開した後） | 4 GB（本家と同じ） |
| 1 つのアプリに送れるビルド | 1 日 50 |
| 掲載情報の言語 | 40 |
| 検索の言葉 | 1 言語に 100 文字 |
| スクリーンショット | 1 言語・1 つの端末の大きさに 10 枚 |
| 売る物 | 1 アプリに 1,000 |
| 申告の行 | 1 アプリに 200 |
| 原本を持つ期間 | [security-and-operations.md](security-and-operations.md) の 4.6 節の表（正本は `legal.retention`） |

- バンドルの処理が済むと、提出の画面に、前のビルドからの更新の大きさの見積もりと、原因の大きいファイルの上位 5 つを出す（[distribution.md](distribution.md) の 4.1 節）。
- 名前は、検索と同じ `appNameKey()` で鍵にし、提出時に、公開中の名前と似すぎていないかを見る（[search-and-ranking.md](search-and-ranking.md)）。
- 掲載情報の文字は、制御の文字と、向きを変える文字を除いてから保存する。画像と動画は、`package-processor` と同じ場所で開き、作り直したものだけを画面に出す。
- 公開前のビルドと掲載情報は、開発者の組織と審査の担当だけが読める。公開前の情報を見た記録を残す。
- バンドルに混ざった鍵やパスワードを見つけたら、開発者に通知する。中身はログに書かない。
- 輸出管理のための暗号の申告（どの方式を何に使うか）は、提出の項目として持つ。該当の判定はしない（法務の L12）。

## 12. テスト

- 決定表：DT-APP-001（全項目と 2 つの組み合わせ）、DT-APP-002（条件を 1 つずつ欠けさせる）、DT-APP-003。
- 性質：
  - PROP-APP-001（ADR-0005）：見えている組には、必ず有効な承認がある。
  - PROP-APP-002：提出後、コピーのコンテンツハッシュは変わらない。
  - PROP-APP-003：R0 を何回重ねても、最後に審査した組との差分は R0 の項目だけである。
  - PROP-APP-004：項目を足しても、級は軽くならない。
  - PROP-APP-005：受け取ったビルドの番号は、アプリの中で必ず増える。
- 並行：公開・取り下げ・承認の無効・停止を同じアプリに同時に行う。
- 9 節の例をそのまま結合テストにする。

## 13. Story の候補と未解決の問い

| Epic | Story | 受け入れの要点 |
| --- | --- | --- |
| E3 | `app-build-version-model` | 4.1 節の表、PROP-APP-001・002・005 |
| E3 | `submission-upload` | 4.2 節の流れ、途中で切れた送信の続き |
| E3 | `listing-revisions` | コピー、9 節の例 |
| E3 | `re-review-class-table` | DT-APP-001、送る前の表示 |
| E3 | `server-side-content-declaration` | 5 つの型、審査用アカウント |
| E3 | `publish-gate-and-live-pointer` | DT-APP-002、同時の操作 |
| E3 | `rollback-and-republish` | DT-APP-003、直らない台数の表示 |

### 未決の問い（intent へ）

- なし。L12 は、すでに intent にある。

### この領域で決めるもの

| 項目 | 決め方 | 期限 |
| --- | --- | --- |
| R0 の宣伝の一文の、禁じた言葉の一覧 | T&S と、`review-triage-poc` の結果 | E3 の承認前 |
| 長く更新のないアプリの扱い | 公開後の見直し（[automated-analysis.md](automated-analysis.md)）で、動かないアプリの数を測ってから | S2 の計画 |

## 14. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/apps-and-submissions.md](data-model/apps-and-submissions.md) に移した。下の表の案は、提案の記録である。

**quality.md**

- E3 の合否基準に「DT-APP-001〜003 が緑、PROP-APP-001〜005 が緑、9 節の例が通る」を追加する。
- テストデータの `app-factory` に、番号だけを変えたバンドル（`content_tree_hash` が同じもの）を追加する。

**runbooks**

- [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) に、開発者のアプリのロールバックは対象外で、DT-APP-003 を見ることを追加する。
- SLI に「公開を押してから、店の画面が替わるまで（p95 60 秒）」を足す。

**data-model**（`catalog`）

| 表 | 主な列 |
| --- | --- |
| `apps` | `app_id`、バンドルの識別子、種類、状態 |
| `builds` | `build_id`、`app_id`、番号、`sha256`、`content_tree_hash`、証明書の ID、権限、部品、ツールのバージョン |
| `versions`・`version_revisions` | 表示する番号／`rev`、`build_id`、`listing_snapshot_id`、決定の ID、無効の日時 |
| `listing_revisions`・`listing_snapshots` | 言語、改訂、項目、画像のハッシュ／改訂の一覧、ハッシュ |
| `submissions` | 種類（`version`・`listing_only`・`transfer`）、コピーの各 ID、`change_class`、表のバージョン、状態（review-pipeline）、`row_version`。開いているものに `(app_id, 種類)` の一意制約 |
| `remote_behaviors` | `submission_id`、種類、項目、審査への渡し方 |
| `releases` | `app_id`、`live_revision_id`、国の一覧、日時、`row_version`。`current_rollout_id`・`previous_revision_id`。段階は `rollouts`（`distribution` の領域） |
| `product_revisions` | `product_id`、改訂、種類、名前、価格の段階、承認の決定の ID |
