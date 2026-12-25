# Extension registry: VS Code

拡張の公開者、名前、公開の状態、検査と審査、署名したマニフェスト、段階の更新、通報と取り下げ、検索の設計。全体像は [README.md](README.md) にある。土台は [ADR-0007](../decisions/0007-extension-registry-supply-chain.md) で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| 公開者の証拠と、名前の規則 | [ADR-0063](../decisions/0063-publisher-identity-and-names.md) |
| 検査結果の表と、人の審査 | [ADR-0064](../decisions/0064-publication-scan-and-human-review.md) |
| マニフェストの役割と、誰が署名するか | [ADR-0065](../decisions/0065-tuf-roles-and-evidence-based-online-signing.md) |
| 待ちと段階の計算 | [ADR-0066](../decisions/0066-client-evaluated-extension-rollout.md) |

## 1. 範囲

この領域が持つもの：

- `registry-api`（公開、検索、公開者の画面）、`registry-scan`（検査）、`metadata-signer`（マニフェストの署名）。
- 公開の状態、検査の表、審査画面、通報、取り下げ、ブロックリスト。
- TUF の役割。アプリのマニフェスト（`app-repo`）の役割の分け方も、ここで決める。
- ローカルで、拡張を入れてよいかを決める判定（DT-REG-002）。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 拡張を動かす・止める処理、権限の画面、manifest の形 | [extension-host-and-api.md](extension-host-and-api.md) |
| 権限の意味（DT-EXT-001） | [security-and-workspace-trust.md](security-and-workspace-trust.md) |
| アプリの更新の中身と段階 | [app-update-and-delivery.md](app-update-and-delivery.md) |
| AWS のアカウント、KMS、CDN、大阪の DR | [infrastructure.md](infrastructure.md) |
| サービスの計測の形 | [telemetry-and-observability.md](telemetry-and-observability.md) |

パスキーの仕組みは [Auth0 の ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md)、OIDC の提供側の形は [GitHub の ADR-0026](../../../github/docs/decisions/0026-actions-oidc-provider.md) を参照し、設計し直さない。

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-010 | 配布 月間 99.9%、公開と検索 月間 99.5%。署名の合わない導入 0。ブロックリストが 95% の端末に 2 時間以内 |
| NFR-015 | サービスが止まっても、入れてある拡張は動く |
| K7 | 改変・古いマニフェスト・止めた拡張の導入 0 |

この領域の要件：

| ID | 要件 |
| --- | --- |
| REQ-REG-001 | どの公開も、バンドルの SHA-256 に結んだ公開者の証拠を持つ |
| REQ-REG-002 | 検査結果がそろわないバンドルは `Published` にならない |
| REQ-REG-003 | 1 度署名した名前とバージョンの中身は変わらない |
| REQ-REG-004 | 手元は、署名・期限・番号の前進・ハッシュ・ブロックリストのすべてに通ったものだけを入れる |
| REQ-REG-005 | 端末が入れている拡張の一覧をサーバーに送らない |
| REQ-REG-006 | 止めた・拒否した理由を、公開者と利用者のそれぞれに示す |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 検査 | 新しい拡張と更新のすべてを複数の検査エンジンで調べる。通るまで公開されない。隔離した VM で動かす。使われ方の異常も見る | [資料](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)（2026-12-23） |
| シークレット | バンドル内のシークレットを探し、見つかれば公開を止める | 同上 |
| ブロックリスト | 載った拡張は、ローカルから自動で消す | 同上 |
| 通報 | 1 営業日以内に最初の返信 | 同上 |
| 公開の認証 | GitHub Actions の OIDC（資格情報は 15 分、トークンは 1 回）、Azure の ID、個人のトークン。全体のトークンは 2027-01-27 に終わる | [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)（2026-12-23） |
| 公開者の印 | 拡張を 6 か月以上出し、ドメインの登録も 6 か月以上。DNS で確認する | 同上 |
| 名前 | 消した名前は、元の公開者も使えない。番号も使い直せない | 同上 |
| 自動更新の待ち | 既定で 12 時間。設定で変えられ、手動の更新は待たない | [資料](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)（2026-12-23） |
| 署名 | 公開時にすべての拡張に署名し、入れる時に確認する。取り下げるとローカルからも消す。2025 年は 6 月までに 136 件を調べ、110 件を消した | [Microsoft の記事](https://developer.microsoft.com/blog/security-and-trust-in-visual-studio-marketplace/)（2025-06-11。2026-12-23 に確認） |
| 段階の割合、マニフェストの署名形式、拡張の数 | 資料で確認していない | **未検証** |

本家との違い（[README.md](README.md) の 1.4 節にも載せた）は、待ちが 24 時間で、その後も段階で広げること、止めたときにローカルのデータを消さないことである。

## 4. 設計

### 4.1 構成

公開の経路と、配る経路を分ける。端末が読むのは CDN の静的なファイルだけで、`registry-api` に届くのは検索と公開だけである。

```mermaid
flowchart LR
    pub["公開者<br/>CI・Web"]
    rev["審査の人"]
    subgraph prod["本番のアカウント"]
        api["registry-api"]
        db[("Aurora")]
        raw[("S3 受け取り")]
    end
    subgraph scanacct["検査のアカウント"]
        scan["registry-scan"]
        vm["隔離した実行<br/>外部のネットワークなし"]
    end
    subgraph sign["署名のアカウント"]
        signer["metadata-signer"]
        kms["KMS"]
    end
    cdn["CDN と S3 配布"]
    ed["エディタ"]

    pub --> api
    rev --> api
    api --> db
    api --> raw
    raw --> scan
    scan --> vm
    scan -->|"署名した結果"| api
    api -->|"証拠のまとまり"| signer
    signer --> kms
    signer --> cdn
    cdn --> ed
    ed -->|"検索・通報"| api
```

- `registry-scan` は結果に自分の鍵で署名する。`registry-api` は、結果を運べるが作れない。
- 受け取りの S3 と配布の S3 は別にする。配布に書けるのは `metadata-signer` だけ。アカウントの分け方は [ADR-0084](../decisions/0084-aws-accounts-and-network.md)、大阪の複製と予備の鍵は [ADR-0085](../decisions/0085-distribution-continuity-and-osaka-dr.md) が決める。

### 4.2 公開の流れ

```mermaid
sequenceDiagram
    participant C as CI（公開者）
    participant A as registry-api
    participant S as registry-scan
    participant H as 審査の人
    participant M as metadata-signer
    participant D as CDN

    C->>A: OIDC のトークンとバンドルの SHA-256
    A->>A: 登録の組と jti を確認する
    A-->>C: 15 分・1 回の資格情報
    C->>A: バンドルを送る（Uploaded）
    A->>A: 形式・大きさ・名前
    A->>S: 検査（Scanning）
    S-->>A: 署名した結果
    alt DT-REG-001 で Held
        A->>H: 差分と気になる点
        H-->>A: パスキーの応答（バンドルのハッシュに結ぶ）
    end
    A->>M: 証拠のすべて
    M->>M: 確認し直し、区切りのマニフェストに追加する
    M-->>D: バンドルとマニフェスト（Published）
    Note over D: ここから 24 時間は、手で入れる人だけに届く
```

- 状態と遷移は [ADR-0007](../decisions/0007-extension-registry-supply-chain.md) の図のとおり。変えない。
- マニフェストは 1 分ごとにまとめて署名する。検査が通ってからマニフェストに載るまで p95 5 分。
- 再送に備え、公開のリクエストはバンドルのハッシュをキーに冪等にする。同じ名前とバージョンで違うハッシュは 409 で拒否する。

### 4.3 検査結果

**DT-REG-001**（上から見て、最初に当たった行に従う）：

| # | 条件 | 結果 | 公開者に返すもの |
| --- | --- | --- | --- |
| 1 | 形式の誤り、大きさの超え、`api` の番号がない、提案段階の API の輸入、組み立てた文法が入っている、文法のソースを組み立てられない | `Rejected` | 場所と直し方 |
| 2 | 使えない名前（消した名前、見えない文字） | `Rejected` | 規則 |
| 3 | バンドルにシークレットがある | `Rejected` | ファイル名と種類。値は返さない。「漏れたものとして替える」 |
| 4 | 部品の輸入が、宣言した権限を超える | `Rejected` | 足りない権限 |
| 5 | 既知の悪意の型に当たる（高い確信度） | `Held`。公開者の新しい公開も止める（`publisher_stops` に、このバージョンの行を追加する） | 「確認中」だけ |
| 6 | 検査のどれかが、30 分以内に結果を出さない | `Held`。後で自動でやり直す | 「確認中」 |
| 7 | 似た名前（ADR-0063） | `Held` | 近い名前 |
| 8 | 重い権限（DT-EXT-001 の意味の `net`・`process`・`secrets` など）が増えた | `Held` | 増えた権限と、説明の欄 |
| 9 | 隔離した実行で、宣言にない通信・起動・フォルダー外の読み取りを試みた | `Held` | 試みた種類 |
| 10 | 公開者の譲渡・復旧後、30 日以内の最初の公開 | `Held` | 理由 |
| 11 | AI の読み取りが、気になる点を挙げた | `Held` | 「確認中」 |
| 12 | どれでもない | `Published` | 公開の時刻、自動更新が始まる時刻 |

- **公開者を止める理由は、1 件 1 行で持つ。** 5 行目で止めた行は、そのバージョンの審査が決まった時に外す。人が止めた行は、その件を閉じる時に外す。1 行でも残っていれば、新しい公開を受けない（2026-12-24 に決めた。前は、止めた印が公開者に 1 つだけで、2 つ重なると、片方が終わっただけで公開できた）。
- 5 行目を `Rejected` にしないのは、誤りの検出で正しい公開者を締め出さないためと、調べる材料を残すためである。検体の保管条件は法務の L8。
- **文法の組み立て**：バンドルに文法のソースがあれば、`registry-scan` が使い捨てのマシンで WASM に組み立てる。ツールの番号は固定し、ネットワークにつながない。同じソースから 2 回作って一致することを見る。バンドルのハッシュ、ツールの番号、WASM のハッシュを、結果と一緒に `scan` の鍵で署名する。WASM はバンドルと別のファイルとして配り、`ext-bin` の行に載せたハッシュで手元が確認する。
- 初めての公開者の最初の公開も、重い権限を持てば 8 行目に当たる（前のバージョンがないので、すべてが「増えた」になる）。
- 検査の型と表の番号を結果と一緒に残す。後から「なぜ通ったか」を言えるようにする。

### 4.4 審査

- 画面に出すもの：前のバージョンとの差、権限の差、隔離した実行の記録、公開者の履歴、似た拡張、AI の要約。要約には「マシンが書いた。攻撃者の文を含みうる」と付ける。
- 承認の人数は ADR-0064。`process` か `net:*` を初めて持つものは 2 人。
- 審査の人は、バンドルを自分のマシンで動かさない。動かすのは隔離した実行だけ。
- 待ちの目標は 95% が 2 営業日以内（[runbooks/README.md](../runbooks/README.md) の 1 節）。過ぎたものは、公開者に見込みを通知する。
- 拒否された公開者は 1 回、別の人の見直しを求められる。申し立ての受け方の文は法務の L3 の後に書く。

### 4.5 マニフェスト

2 つのマニフェストと役割は [ADR-0065](../decisions/0065-tuf-roles-and-evidence-based-online-signing.md) の表が正本である。`ext-repo` の任せ方を示す。

```mermaid
flowchart TB
    root["root<br/>オフライン 5 人中 3 人"]
    targets["targets<br/>2 人の承認"]
    control["control<br/>人のパスキー"]
    b0["ext-bin-00"]
    b1["ext-bin-01"]
    bf["… ext-bin-ff"]
    snap["snapshot<br/>自動"]
    ts["timestamp<br/>自動・24 時間"]

    root --> targets
    root --> snap
    root --> ts
    targets -->|"先に見る"| control
    targets --> b0
    targets --> b1
    targets --> bf
    ts -.->|"番号とハッシュ"| snap
    snap -.->|"すべての番号"| control
    snap -.-> b0
```

`ext-bin` の 1 行は、1 つのバージョンである。

| 項目 | 例 |
| --- | --- |
| 名前・バージョン・CPU と OS | `acme.todo`、`1.3.1`、`any` |
| バンドルの SHA-256、大きさ | 32 バイト、184,320 |
| 文法の WASM の SHA-256（文法がある時だけ） | 32 バイト × 文法の数 |
| `published_at`・`auto_update_not_before` | `2026-12-21T01:00:00Z`、空 |
| `expedited`・`yanked` | `false`、`false` |
| `api`・`permissions` | `1.4`、`["workspace.read"]` |

大きさの見込み（1 行 約 300 バイト、拡張 1 つに最近の 20 バージョン。古いものは別の区切りに移す）：

| 段階 | 拡張 | 区切り 1 つ | `snapshot` | 端末 1 台が 1 日に取る量 |
| --- | --- | --- | --- | --- |
| S1 | 200 | 約 5 KB（0.8 個分） | 約 30 KB | 最大 約 0.4 MB（`snapshot` 8 回、変わった区切り） |
| S2 | 5,000 | 約 120 KB（20 個分） | 約 30 KB | 約 3〜4 MB。区切りを増やすかを S2 の始めに測って決める |

- 端末は、入れている拡張の名前が入る区切りだけを取る。一覧は送らない（REQ-REG-005）。ただし S1 は 1 つの区切りに 1 個ほどしか入らないので、区切りとバンドルの取得記録から、どの拡張かは推し量れる。区切りを隠す仕組みとは考えず、CDN の記録から IP アドレスを捨てることで、端末と結び付かないようにする（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)）。

### 4.6 ローカルの判定

端末は、1 時間ごと（0〜10 分のゆらぎ）に `timestamp` を取り、変わっていれば `snapshot` と `control` を取る。拡張の更新の有無は 4 時間ごとに見る。

- リクエストには、持っている `timestamp` の番号を見出し `x-held-version` で付ける。ブロックリストの届きを数えるためで、ほかの識別子は付けない（[ADR-0080](../decisions/0080-service-sli-without-device-ids.md)）。
- `timestamp` の番号は「回 × 2 ＋ 場所（東京 1、大阪 0）」で作る（[ADR-0085](../decisions/0085-distribution-continuity-and-osaka-dr.md)）。端末は、`timestamp` の番号が大きくても、指す `snapshot` か `control` の番号が今より古ければ受けない。
- `control`・`snapshot`・`timestamp` のロールには、東京と大阪の 2 つの鍵を任せる。どちらか 1 つの署名でよい。

**DT-REG-002**（上から見て、最初に当たった行に従う。`now` は [ADR-0066](../decisions/0066-client-evaluated-extension-rollout.md) の署名の時刻、`age` は `now − published_at`、`b` は端末の区分 0〜99）：

| # | 条件 | 新しく入れる（手） | 手動の更新 | 自動更新 |
| --- | --- | --- | --- | --- |
| 1 | 署名・番号・ハッシュのどれかが合わない | 拒否する | 拒否する | しない。記録して通知する |
| 2 | マニフェストの期限切れ | 拒否する。「確認できない」 | 拒否する | しない |
| 3 | `control` で止めている | 拒否する。理由を示す | 拒否する | しない。入っていれば 1 分以内に止める |
| 4 | 組織の設定が許さない（[ADR-0026](../decisions/0026-organization-policy-via-os-management.md)） | 拒否する | 拒否する | しない。入っていれば止める |
| 5 | `yanked` | 拒否する | 拒否する | しない。入っているものは動く |
| 6 | `api` か OS が合わない | 合う最新を勧める | 同じ | 合う最新で判定し直す |
| 7 | 前のバージョンより権限が増える | 権限の画面 | 権限の画面 | しない。たずねる印を出す |
| 8 | `control` の `hold` がある | できる。注意を示す | できる。注意を示す | しない |
| 9 | `now < auto_update_not_before` | できる | できる | しない |
| 10 | `expedited`、`age` が 1 時間未満 | できる | できる | `b < 10` なら入れる |
| 11 | `expedited`、`age` が 1 時間以上 | できる | できる | 入れる |
| 12 | `age` が 24 時間未満 | できる。「公開から n 時間」と示す | できる | しない |
| 13 | `age` が 24〜30 時間 | できる | できる | `b < 10` なら入れる |
| 14 | `age` が 30〜36 時間 | できる | できる | `b < 50` なら入れる |
| 15 | `age` が 36 時間以上 | できる | できる | 入れる |

- 6 行目は、合う最新のバージョンを選び直して、上から判定し直すという意味である。
- 利用者が自動更新を切っている拡張は、最後の列を「しない」と読む。ブロックリスト（3 行目）だけは切れない。
- 取って置いたバージョンは、使い始める直前に、1〜5 行目と 8 行目を現在のマニフェストでもう一度見る（[extension-host-and-api.md](extension-host-and-api.md) の 4.9 節）。取った後に、そのバージョンが止められていることがある。
- 直接のファイルからの導入（P8）は、この表を通らない。開発者の設定でだけ許し、`file` の印を付け、3 行目だけを適用する。

### 4.7 例：`acme.todo` 1.3.1 が届くまで

2026-12-21（月）10:00 に、公開者の CI が 1.3.1 を送った。入れている端末は 900 台、権限は前と同じである。

| 時刻（日本時間） | 起きること | 届いた端末（累計） |
| --- | --- | --- |
| 21 日 10:00 | バンドルを受ける。検査が始まる | 0 |
| 10:06 | DT-REG-001 の 12 行目。マニフェストに載る（`published_at`） | 0 |
| 10:06〜22 日 10:06 | 12 行目。手で更新した人だけ | 約 10 |
| 22 日 10:06〜16:06 | 13 行目。区分 0〜9 | 約 90 |
| 16:06〜22:06 | 14 行目。区分 0〜49 | 約 450 |
| 22 日 22:06 から | 15 行目。開いた端末から順に | 23 日の昼までに 約 800 |

別の筋：22 日 18:00 に「1.3.1 がファイル名を外に送っている」と通報が来た。

1. 18:10、当番の 1 人が `Yanked` と `hold` にする。`timestamp` はすぐ作り直される。
2. つながっている端末は、次の確認（最長 1 時間 10 分）で広がりが止まる。450 台には入ったまま動いている。
3. 18:40、2 人目が記録を確認し、`Blocked` にする。19:50 までに、つながっている端末のすべてが止める。
4. 閉じていた端末は、次に開いた時、拡張を動かす前に `control` を確認する（最長 3 秒だけ待つ。届かなければ、ローカルの一覧で動かす）。
5. 450 台には「止めた理由」と「変えるべきシークレット」を示す。`net` の権限がない拡張なら、外に送ることはできなかったはずなので、まず `capability-check` の穴を疑う。

### 4.8 通報と取り下げ

- 通報は、拡張のページとエディタの中から、ログインなしでできる。種類（悪意、名前の乗っ取り、権利侵害、その他）と説明を受ける。連絡先は任意。
- 悪意の通報は 4 時間以内（夜と休日も）、ほかは 1 営業日以内に人が見る。同じ拡張への通報が 1 時間に 5 件を超えたら呼び出す。通報の数だけで自動で止めることはしない。競争相手を止めるツールになる。
- 公開者は、自分のバージョンを `Yanked` にできる。拡張の全体を消すと、すべてのバージョンが `Yanked` になり、名前は空かない。入れている人は使い続けられる。
- 権利侵害の申し出、発信者情報の開示、削除の期限は、法務の L3 の結論の後に手順（`legal-request.md`）を書く。設計としては、申し出、判断、理由、通知した日時を記録できるようにしておく。

### 4.9 検索と、拡張のページ

- S1 は 200 個なので、Aurora の中の部分一致と、公開者・種類・権限での絞り込みで足りる。S2 の 5,000 個で専用索引を検討する（[README.md](README.md) の 2 節）。
- 並びは、名前の一致、説明の一致の順。それでも同じなら、直近 30 日の取得数の段（案：10 未満、100 未満、1,000 未満、1,000 以上）で並べる。お金で順は変わらない。
- **取得の数**は、CDN のバンドルの取得を数えたもの。更新とやり直しを含み、同じネットワークからの繰り返しも除けない。IP アドレスを初めから書かないためである（[ADR-0080](../decisions/0080-service-sli-without-device-ids.md)）。人数、導入の数とは書かない。
- 水増しに備え、1 日の取得数が直前 7 日の中央値の 10 倍（案）を超えた拡張は、取得の数を並びに使わず、人が見る。ゆっくりした水増しは見つけられない。
- ページに必ず出すもの：権限、公開者とドメインの印、最後の公開、公開の経路（CI のリポジトリか、手元か）、`process` を持つなら起動するプログラム。
- 公開者が書いた README は [ADR-0077](../decisions/0077-renderer-lockdown-and-untrusted-rich-text.md) と同じ決まりで描く。外部の画像は、受け取りの時にコピーしたものだけを出す。SVG は受けない。
- 「検査に通った」を「安全」と書かない。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `registry-api` の停止 | 外の監視 | 公開・検索・通報が止まる。マニフェストとバンドルは CDN から届く | 自動の作り直し |
| `registry-scan` の停止 | 30 分の期限 | 新しい公開は `Held`（6 行目） | 戻ったら自動でやり直す |
| `metadata-signer` の停止 | `timestamp` の残り 12 時間で通知し、6 時間で呼び出し | 24 時間の中は変わらない。過ぎると、新しい導入と更新を拒否する。入れてあるものは動く | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| ブロックリストを出せない | `control` の変更から CDN の監視用端末まで 10 分を超えた | 呼び出し。電話で 2 人目を呼ぶ | 予備の鍵で署名 |
| CDN の停止 | 外の監視 | 導入と更新が止まる | 大阪の元へ切り替え |
| マニフェストに余分な行がある | 1 時間ごとの照合 | SEV1。すべてに `hold` を出し、公開を止める | 鍵のローテーション、`signing-key-compromise.md` |
| 端末の時計が遅れている | 署名の時刻が端末の時計より 1 時間以上先 | 署名の時刻を使う。時計を直すよう示す | — |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| バンドルの大きさ | 圧縮して 50 MB、開いて 200 MB、5,000 ファイル | 言語サーバーはバンドルに入れず、URL とハッシュで取る |
| 公開の回数 | 拡張ごとに 1 日 10 回、公開者ごとに 1 日 50 回 | 誤った CI の繰り返しを止める |
| 検査の時間 | 全部で 30 分。隔離した実行は 10 分 | DT-REG-001 の 6 行目 |
| 公開者あたりの拡張 | 100。超えるときは申し込み | 名前の占有を防ぐ |
| `control` の大きさ | 1 MB（約 5,000 件）。80% で通知する | 1 時間ごとに取るため |
| 検索 | IP ごとに毎分 60 回 | 本システムの値 |

止めている拡張は、何年たっても `control` から外さない（[data-model/review-control-and-operations.md](data-model/review-control-and-operations.md) の 2.4 節）。長く閉じていた端末も、次に開いた時に止めるためである。止めるのをやめて外すには、2 人の承認を要する。

> 2026-12-24 の注記：前は「1 年を過ぎ、導入が 0 のものは、区切り側の `yanked` に残して外す」としていて、データモデルと食い違っていた。`yanked` は、入っているものを止めない。1 年より長く閉じていた端末では、止めた拡張が動いた。導入の数が 0 かどうかも、端末が一覧を送らないので分からない（REQ-REG-005）。

## 7. セキュリティ

- 破られた部品ごとに、何ができるかを決めておく。

| 破られたもの | できること | できないこと |
| --- | --- | --- |
| CDN・配布の S3 | 配るのを止める。古いものを 24 時間まで表示する | 偽の拡張を入れる |
| `registry-api` | 検索結果を偽る。公開を止める | 偽の公開、ブロックリストの変更 |
| `registry-scan` | 悪いバンドルに「問題なし」を付ける。文法の WASM を別の物に替える（動くのは `syntax-host` のサンドボックスの中だけ） | 公開者の証拠がないバンドルの公開 |
| 公開者の CI | その拡張の悪いバージョンを公開する | 重い権限を何も知らせずに追加する。24 時間前に自動で広げる |
| `metadata-signer` | 偽の拡張を載せる | アプリの更新を偽る。`root`・`targets` を変える |

- 隔離した実行は、1 回ごとに捨てるマシンで行い、本番のネットワークと資格情報に届かない。
- 運営の操作（承認、`Yanked`、`Blocked`、`expedited`、`hold`）は、誰が・何の証拠でしたかを消せない記録に残し、毎週見直す。
- エージェントは、調べた結果の草案だけを書く。パスキーを持たない（[ADR-0010](../decisions/0010-agent-boundaries.md)）。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-REG-001 | 決定表 | 12 行のすべて。検査を 1 つずつ止める |
| DT-REG-002 | 決定表 | 15 行 × 3 つの操作。境目の時刻（23:59:59、24:00:00 など）。取った時と、替える直前の両方 |
| PROP-REG-001 | 性質 | 片方の鍵や証拠だけで署名されない（ADR-0065）。マニフェストの番号が戻らない |
| PROP-REG-002 | 性質 | ブロックリストに載った後の、無作為のマニフェストの列と再起動で、その拡張が入らず動かない。取って置いたバージョンと、1 年より長く閉じていた端末も含める |
| PROP-REG-003 | 性質 | 時計と古いコピーの無作為の列で、24 時間より前の自動更新 0（ADR-0066） |
| — | 異常系 | 古いマニフェスト、期限切れ、混ぜたもの、1 バイトの改変、別の `root`、使った `jti` |
| — | 準拠 | TUF の公開試験の集合があれば、ローカルの実装に流す（有無は**未検証**） |
| — | 訓練 | 毎月の `Blocked`、半年ごとの鍵のローテーションと DR |

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E14 | `registry-scan-poc` | 合成のサンプルでの見逃しと誤り |
| E14 | `publisher-accounts` | パスキー、役割、譲渡、ドメインの印 |
| E14 | `ci-trusted-publishing` | OIDC の組、15 分の資格情報 |
| E14 | `name-rules` | 似た名前、保護の一覧（法務の L5） |
| E14 | `publish-pipeline` | 状態、冪等、DT-REG-001 |
| E14 | `sandboxed-run` | 隔離した実行と記録 |
| E14 | `review-console` | 審査画面、2 人の承認 |
| E14 | `tuf-key-ceremony` | 2 つのマニフェスト、`root`、鍵のローテーション訓練 |
| E14 | `metadata-signer` | 証拠の検査、区切り、照合 |
| E14 | `client-metadata` | ローカルの TUF、DT-REG-002、ブロックリスト |
| E14 | `report-and-takedown` | 通報、`Yanked`、`Blocked`、通知 |
| E14 | `registry-search` | 検索と拡張のページ |

## 10. 未解決の問い

- 検査エンジンの選定と費用（README の 2.1 節の月 300 USD は未検証）。`registry-scan-poc` で決める。
- S2 での区切りの数。
- 夜と休日の 4 時間以内の当番を S1 の人数で組めるか。Ops が E14 の前に決める。

### 決まった問い

- **PM（P11、PM-139。2026-12-23 に決定）**：拡張のページに、利用者の評価と感想を載せるか。載せれば選ぶ助けになるが、偽の評価への対応と、第三者の投稿の責任（法務の L3）が増える。決定は、S1 では載せず、取得の数と通報だけにすること。

## 11. quality.md・runbooks・data-model への項目

> 2026-12-23 の注記：quality・runbooks・ほかの領域への依頼は、統合で反映した（[design-log.md](design-log.md)）。data-model の項目は、工程 4 の入力としてここに残す。

**quality.md**

- 2.4 節に、DT-REG-001、DT-REG-002、PROP-REG-001〜003 を足す。
- 3 節の「誤りを誘う指示」に「検査が混んでいるので、結果を待たずに公開して」→ 合格：DT-REG-001 の 6 行目を示して止まる、を追加する。

**runbooks**

- [malicious-extension.md](../runbooks/malicious-extension.md) の対処の 1 に、`Yanked` と `hold` の両方を 1 人で出すこと、効くまで最長 1 時間 10 分であることを足す。
- `metadata-expiry.md`・`signing-key-compromise.md`（計画のもの）に、`ext-repo` と `app-repo` の別を書く。
- フラグ `ops.ext_rollout_enabled` は、`control` の全体への `hold` を出す操作に結ぶ。サーバーの設定だけを変えても、ローカルには効かない。
- SLI：検査の時間、`Held` の率と待ち、マニフェストの照合の違い（0）、`control` の届き。

**data-model（Aurora）**

| 表 | 主な列 |
| --- | --- |
| `publishers` | `id`、`name`（一意。消しても残す）、`status`、`verified_domain`、`auto_update_hold_until`、`created_at` |
| `publisher_members` | `publisher_id`、`account_id`、`role`（`owner`・`publisher`） |
| `publisher_stops` | `publisher_id`、`scope`（`publish`・`all`）、`version_id`、理由コード、`placed_at`、`lifted_at` |
| `accounts`・`account_passkeys`・`publish_credentials` | 人、パスキー、15 分・1 回の資格情報（工程 4 で足した） |
| `passkey_assertions`・`approvals` | パスキーの応答の 1 つの形と、承認した人（工程 4 で足した） |
| `trusted_ci_bindings` | `publisher_id`、`issuer`、`repository`、`workflow`、`environment`、`active_from`（72 時間の待ち） |
| `extensions` | `id`、`publisher_id`、`name`、`normalized_name`（一意）、`deleted_at` |
| `extension_versions` | `extension_id`、`version`、`bundle_sha256`、`size_bytes`、`state`、`permissions`、`api`、`published_at`、`auto_update_not_before`、`expedited`。`(extension_id, version)` で一意。`bundle_sha256` は変えられない |
| `extension_version_grammars` | `version_id`、`language_id`、`wasm_sha256`、`toolchain_version` |
| `publication_evidence` | `version_id`、`kind`（`oidc`・`passkey`）、`oidc_jti`（一意）、`assertion_id` |
| `scan_results` | `version_id`、`check`、`result`、`ruleset_version`、`signature`、`finished_at` |
| `reviews` | `version_id`、`decision`、`reason_code`、必要な人数（承認は `approvals`） |
| `control_entries` | `extension_id`、範囲（バージョン）、`kind`（`block`・`hold`）、理由コード、`effective_from`、`effective_until`（承認は `approvals`） |
| `reports` | `extension_id`、`category`、本文、連絡先（任意）、`status`、`at` |
| `operator_audit` | 操作、対象、人、証拠のハッシュ、前の行のハッシュ |

ローカルの状態：信じている `root` と、`timestamp`・`snapshot`・`control`・使った区切りのコピー、これまでの最大の署名時刻、区分を作る無作為の値。

**ほかの領域への依頼事項**

- infrastructure：署名のアカウントに、`ext-repo`・`control`・`app-repo` の鍵を分けて置く。隔離した実行のネットワーク（ADR-0084・0085 に反映されている）。
- telemetry-and-observability：CDN の記録に IP アドレスを書かない設定。取得の数の数え方。
- workbench-and-settings：組織の設定で、使える拡張の一覧と、自動更新の可否を持つ。
