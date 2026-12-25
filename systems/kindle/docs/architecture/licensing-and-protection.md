# Licensing and protection: Kindle

端末の登録、権利、ライセンスの形式と署名、鍵、予約と発売、読み放題の期限、なくした端末、サービスの終わりの設計。全体像は [README.md](README.md) にある。土台は [ADR-0006](../decisions/0006-licence-and-rights-protection.md) で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| 権利・停止フラグ・ライセンスの分け方 | [ADR-0044](../decisions/0044-entitlements-separate-from-licences.md) |
| ライセンスと停止の通知形式、署名 | [ADR-0045](../decisions/0045-licence-document-and-signed-stop-notices.md) |
| 端末の登録と枠 | [ADR-0046](../decisions/0046-device-registration-and-slots.md) |
| 発売時刻、読み放題の期限時刻 | [ADR-0047](../decisions/0047-release-judgement-and-trusted-time.md) |

この文書は**守る側の設計だけ**を書く。どの製品についても、保護を外す・避ける方法を書かない。保護の目標は「ふつうの使い方で、買っていない人に渡らないこと」である。正しい読者が読めなくなる害のほうを、重く見る。

## 1. 範囲

この領域が持つもの：

- 権利（`entitlements`）の作成と取り消し。購入の通知を受けるところから。
- 端末の登録、枠、外す、なくした（DT-REGDEV）。
- ライセンスと停止通知の文書、署名、ラップ済みの鍵。
- 出してよいか（DT-LIC）、開いてよいか（DT-LICOPEN）の判定。`licence-policy` の crate。
- 本の鍵の世代、署名鍵のローテーション、漏れたときの入れ替え。
- 予約の本を事前に配ることと、発売時刻の判定。
- 「保護なし」の本の扱い、サービスの終わり。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 購入、決済、返金 | ほかの題材（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 部分の暗号化、部分鍵、マニフェストとその署名 | [book-package-and-conversion.md](book-package-and-conversion.md)（[ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md)） |
| 本を止める理由、承認、復元 | [revisions-and-withdrawals.md](revisions-and-withdrawals.md) |
| 会員の状態、支払いの失敗の猶予、同時に借りられる数 | [subscription-and-payouts.md](subscription-and-payouts.md) |
| 発売の日時の設定画面、「保護なし」の選択の画面、試し読みの範囲 | [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) |
| 発売の瞬間の台数、混んだときの順（DT-ADM）、配信の Cookie | [infrastructure-and-capacity.md](infrastructure-and-capacity.md)（[ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md)） |
| AWS のアカウントの分け方、脅威モデル | [security.md](security.md)（[ADR-0071](../decisions/0071-accounts-and-one-way-paths.md)） |
| 受ける電子ペーパーの機種の一覧 | [epaper.md](epaper.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-007 | 端末内の買った本は、サーバーに頼らない。ライセンスの API は月間 99.95% |
| NFR-008、K9 | 0 時からの 1 分で 5 万件、最大 1,500 件/秒、p95 1 秒。前に渡した鍵 0 |
| NFR-009 | 権利のない端末へのライセンス 0。本の鍵の平文がログ・保管に出ない |
| NFR-010、K7 | 誤って読めなくなった購入 0 |
| NFR-014 | 読み上げソフトの経路を、保護を理由に塞がない（[ADR-0011](../decisions/0011-speech-and-accessibility.md)） |

この領域の要件：

| ID | 要件 |
| --- | --- |
| REQ-LIC-001 | 買った本のライセンスに、期限の欄を作れない |
| REQ-LIC-002 | 買った本が開けなくなるのは、正しい署名の `stop` を受けたときか、端末を外したときだけ |
| REQ-LIC-003 | 開いてよいかの判定は `licence-policy` にだけ書く。サーバーと端末が同じ crate を使う |
| REQ-LIC-004 | 本の鍵の平文を返す API・関数・ログの項目を作らない |
| REQ-LIC-005 | 拒否するときは、理由コードと、読者ができることを返す |
| REQ-LIC-006 | 購入の通知を受けてから、ライセンスを出せるまで p95 5 秒 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 保護の選択 | 作者が本ごとに選ぶ。後で変えられる。届くまで 24〜72 時間 | [Digital Rights Management](https://kdp.amazon.com/en_US/help/topic/GDDXGH9VR22ACM8U)（2026-12-23） |
| 保護なしの本 | 2026-01-20 から、買った人が EPUB と PDF を受け取れる。借りた人は対象外。後で保護を付けても、受け取り済みのファイルはそのまま。後で変えると、前に買った人の受け取りにも効く | 同上 |
| 使える端末数 | 本ごとに決まった数まで。具体的な数は規約に書かれていない。第三者の記事は多くの本で 6 台と書く | [規約のコピー](https://digprjsurvey.amazon.com/csad/help/node/201014950)（2026-12-23）。6 台は検索結果の要約で**未検証** |
| 端末を外す | 端末からアカウントを外す。売る・譲る前には工場出荷の状態に戻すよう勧める | [Deregister Your Kindle E-Reader](https://digprjsurvey.amazon.com/csad/help/node/GP383NNSU4NSHP7C)（2026-12-23） |
| なくした端末 | 対応する端末（タブレットなど）は、遠隔で初期化できる。電源とネットワークが必要である。買った本は、ほかの端末で受け取り直せる | [Manage Your Lost or Stolen Device](https://digprjsurvey.amazon.com/csad/help/node/201439790)（2026-12-23） |
| 読み放題 | 一度に 20 冊まで借りられる。会員である間だけ使える | [読み放題の案内](https://digprjsurvey.amazon.com/csad/help/node/GTQEND3RFAFNLKU5)、[規約のコピー](https://digprjsurvey.amazon.com/csad/help/node/201014950)（2026-12-23） |
| つながない間の期限 | 確認できなかった | **未検証** |
| 予約 | 予約した人は発売日に受け取る。発売の 72 時間前までに原稿を出す。最長 18 か月先まで | [Kindle eBook Pre-Order](https://kdp.amazon.com/en_US/help/topic/G201499380)（2026-12-23） |
| 事前の配布と鍵 | 公式資料を見つけていない | **未検証** |

本家との意図した違い：端末数はアカウントに 1 つ。「保護なし」を後で「あり」に変えても、前に買った人の受け取りは続ける（5.6 節）。

## 4. 権利

### 4.1 3 つの記録

「読めるか」は、3 つの記録の組み合わせで決まる（ADR-0044）。

```mermaid
flowchart LR
    pay["決済側<br/>成立・取り消しの知らせ"]
    mem["読み放題の会員の状態"]
    ent[("entitlements<br/>この人は買った・借りた")]
    hold[("availability_holds<br/>この本を止める理由")]
    dev[("devices<br/>登録中の端末")]
    pol["licence-policy<br/>DT-LIC"]
    sign["ラップ済みの鍵と署名"]
    d["端末のライセンス"]

    pay --> ent
    mem --> ent
    ent --> pol
    hold --> pol
    dev --> pol
    pol -->|"出してよい"| sign
    sign --> d
    pol -->|"止める"| sign
```

### 4.2 通知の受け取り（DT-ENT）

通知は `(source, order_line_id)` で 1 行に対応する。順と回数によらない。この表が正本である。

| # | 現在の行 | 通知 | 結果 |
| --- | --- | --- | --- |
| N1 | ない | 成立 | 有効な行を作る。本棚のコピーと、ライセンスの用意を outbox に書く |
| N2 | ない | 取り消し（理由 `withdrawal_refund` 以外） | 取り消し済みの行を作る |
| N3 | 有効 | 成立 | 何もしない |
| N4 | 有効 | 取り消し（返金、支払いの失敗、未成年者の取り消し） | `revoked_at` と理由を書く。W6 として、その人の `stop` を作る |
| N5 | 有効 | 取り消し（理由 `withdrawal_refund`） | 権利を変えない。返金の印だけを付ける |
| N6 | 取り消し済み | 成立 | 何もしない。食い違いとして記録する |
| N7 | ない | 取り消し（理由 `withdrawal_refund`） | 返金の印だけを持つ行を作り、成立を待つ |

- N4 は [ADR-0051](../decisions/0051-withdrawal-approval-wait-and-limits.md) の遮断を通る。通知が急に増えたら、`stop` を作らずに待つ。
- 同じ版の有効な行がほかにあれば、N4 でも `stop` を作らない。
- 買い直しは、新しい注文の行になる。前の `stop` より番号の大きいライセンスを出す。

## 5. ライセンス

### 5.1 文書の構造

```
LicenceDoc = COSE_Sign1({
  version, doc_seq, key_id, issued_at, account_id, device_id,
  entries: [ Purchase | Loan | Stop ]      // 1〜200 件
})
Purchase = { edition_id, entry_seq, keys: [BookKey] }
Loan     = { edition_id, entry_seq, keys: [BookKey], valid_until }
Stop     = { edition_id, entry_seq, scope, reason_code, ref_id, effective_at }
BookKey  = { content_rev, key_gen, enc, wrapped }     // HPKE の結果
```

- 本ごとに `entry_seq` の大きいほうを使う。古い文書が後から届いても、新しいものを上書きしない。
- `keys` は、買った時の `content_rev` と、今配っている `content_rev` の鍵を持つ。改訂を取るときは、新しい鍵の入った文書を一緒に受ける（[revisions-and-withdrawals.md](revisions-and-withdrawals.md)）。
- 前の `content_rev` の鍵を、新しい文書で何も知らせずに落とさない。落としてよいのは、`stop` の範囲に入ったものだけ。
- 文書は暗号化しない。中に題は入れない。

### 5.2 出してよいか（DT-LIC）

サーバーの判定。上から見て、最初に当たる行を使う。この表が正本で、期待する値は QA が持つ。買った権利と借りた権利の両方があるときは、買ったほうで判定する。

| # | 種類 | 条件 | 結果 | 理由コード |
| --- | --- | --- | --- | --- |
| C1 | すべて | 端末が `active` でない | 拒否する。`lost`・`removed` なら、消す手順へ | `device_not_active` |
| C2 | すべて | アプリが `ops.min_licence_app_version` より古い（[ADR-0031](../decisions/0031-old-app-versions-and-local-books.md)） | 拒否する。端末内のライセンスは止めない | `app_too_old` |
| C3 | すべて | アカウントが乗っ取りの疑いで止まっている（`takeover_lock`。[reader-accounts.md](reader-accounts.md) の 6.3 節） | 拒否する。端末内のライセンスは止めない | `account_locked` |
| C4 | 購入 | 有効な権利がない（W6 を含む） | `stop` を渡す（前に出していれば）。なければ拒否する | `not_entitled` |
| C5 | 購入 | 利用を止める印（W4）が、版のすべてに効いている | `stop` を渡す | `use_stopped` |
| C6 | 購入 | 発売時刻の前 | 拒否する。時刻と待つ秒数を返す | `not_yet` |
| C7 | 購入 | W4 が一部の `content_rev` に効いている | その内容の `stop` と、ほかの内容のライセンス | `use_stopped_partial` |
| C8 | 購入 | 再ダウンロードを止める印（W3・W5）。端末が本を持っていない | 拒否する。W5 で直した内容があれば、それを出す | `redownload_paused` |
| C9 | 購入 | 同上。端末が本を持っている | 出す（持っている内容だけ）。期限なし | — |
| C10 | 購入 | 上のどれでもない | 出す。期限なし | — |
| C11 | 読み放題 | 借りていない・返した、または読み放題を止める印（W2〜W5）がある | `stop` を渡す（前に出していれば）。なければ拒否する | `loan_ended` |
| C12 | 読み放題 | 会員の状態が、更新をしない行（[subscription-and-payouts.md](subscription-and-payouts.md) の DT-MEM の 4〜6） | 拒否する。端末内のライセンスは、期限（最長 30 日）まで開く | `membership_inactive` |
| C13 | 読み放題 | 発売時刻の前 | 拒否する | `not_yet` |
| C14 | 読み放題 | W1 の停止フラグがある。前から借りている | `min(今 + 30 日, W1 の始まり + 30 日)` まで。過ぎていれば C11 と同じ | — |
| C15 | 読み放題 | 会員の終わりの日が決まっている | `min(今 + 30 日, 終わりの日)` まで | — |
| C16 | 読み放題 | 上のどれでもない | 今 + 30 日まで | — |
| C17 | 試し読み | — | ライセンスは不要である（ADR-0006）。範囲だけの別のパッケージを、署名したマニフェストだけで開く。本編の鍵を使わない | — |

- C5 と C6 の順は、発売前に止めた本で `stop` が先に効くようにするためである。
- C9 の「持っている」は端末の申告で決める。偽っても、本のファイルは別に必要である。
- 会員の状態は、DT-MEM の結論だけを読む。支払いの失敗や猶予をここで判定しない。C15 は、やめる日が事前に分かっているときに、期限をその日までに縮める。
- 借りた本を買ったら、購入の行で判定し、期限のないライセンスを出す。
- 端末は、読み放題の期限を、残りが 20 日を切ったら次につながったときに延ばす。

### 5.3 開いてよいか（DT-LICOPEN）

端末の判定。上から見て、最初に当たる行を使う。この表が正本である。

| # | 端末内にあるもの | 結果 | 読者に表示するもの |
| --- | --- | --- | --- |
| P1 | 試し読みのマニフェスト。署名が正しい | 開く | — |
| P2 | この本の `stop`。署名が正しく、`entry_seq` がいちばん大きい | 開かない | 理由、日付、問い合わせ先。メモの一覧と書き出し |
| P3 | `stop` だが、署名が違う・読めない | 無視して、下の行へ | — |
| P4 | 購入のライセンス。署名・端末・ラップ済みの鍵が正しい | **開く**。時計・通信・本棚の一覧を見ない | — |
| P5 | 読み放題のライセンス。期限内 | 開く | 残り 3 日で「つないでください」 |
| P6 | 読み放題のライセンス。期限の後 | 開かない | 「つないで確認する」。メモの一覧 |
| P7 | 購入か読み放題のライセンスだが、端末の鍵で開けない・壊れている | 開かない | 「この端末をもう一度登録してください」。ほかの端末では読めることも書く |
| P8 | 本はあるが、ライセンスがない。予約 | 開かない | 発売の日時 |
| P9 | 本はあるが、ライセンスがない。予約ではない | 開かない。自動でライセンスを求める | 「確認しています」 |

- P4 は、K7 の保護の中心である。ここに条件を足す変更は、PM・QA・セキュリティの承認を要する。
- 本棚の一覧に本がない、API が 404・5xx を返す、時間切れになる。どれも、P4 の結果を変えない（REQ-LIC-002）。

### 5.4 ライセンスを受けるまで

```mermaid
sequenceDiagram
    participant R as 端末
    participant L as licence-service
    participant P as licence-policy
    participant K as KMS（keys-prod）

    R->>L: 求める（端末の資格情報の署名、版、持っている内容）
    L->>P: 権利、停止フラグ、端末、会員、サーバーの時刻
    P-->>L: C10 で出す（期限なし）
    L->>K: 本のラップ済みの鍵を開く（控えがなければ）
    Note over L,K: 開く入り口でも、発売時刻をもう一度見る
    K-->>L: 本の鍵（メモリだけ。5 分）
    L->>L: 端末の公開鍵でラップする（HPKE）
    L->>K: 文書のハッシュに署名
    K-->>L: 署名
    L-->>R: LicenceDoc
    R->>R: 署名を検証して user.sqlite に書く
```

- 端末は、ライセンスを包んだまま保管する。本を開くときに端末の安全な保管で開き、メモリにだけ置く。
- 1 冊で KMS の署名を 1 回使う。新しい端末で 500 冊を戻すときは、200 冊ずつの 3 回で済む。

### 5.5 時刻

| 場面 | 使う時刻 | ずれたとき |
| --- | --- | --- |
| 発売 | サーバーの時刻 − 誤差の上限 | 遅れる側に倒れる |
| 読み放題の期限（サーバー） | サーバーの時刻 | — |
| 読み放題の期限（端末） | 進むだけの時刻（[ADR-0047](../decisions/0047-release-judgement-and-trusted-time.md)） | つなげば直る |
| 買った本 | 使わない | 影響しない |

例：5 月 1 日に借りて、期限は 5 月 31 日。5 月 10 日に端末の時計を 4 月に直しても、進むだけの時刻は 5 月 10 日から進み続ける。5 月 12 日につなぐと、期限は 6 月 11 日になる（残り 20 日を切っているので延ばす）。

### 5.6 「保護なし」の本

- 作者が「保護なし」を選んだ本も、配る形は同じ暗号化したパッケージにする。端末の作りを 2 つに分けないためである。
- 違いは、買った人が「ファイルで受け取る」を使えることである。渡す形は、変換の結果から作る EPUB 3 にする。作り方は [book-package-and-conversion.md](book-package-and-conversion.md) の 7.1 節。S1 に入れる（P17。2026-12-23 に PM が決定）。
- 権利の行に、買った時の設定（`protection_at_purchase`）を残す。後で「保護あり」に変えても、「なし」の時に買った人は受け取り続けられる。逆に「なし」へ変えたら、前に買った人も受け取れる。買ったものに新しい条件を足さない。
- 読み放題と試し読みでは、ファイルを渡さない。
- 既定をどちらにするかは P5。
- 「聞く」の許可も、買った時の値（`listen_allowed_at_purchase`）を同じ行に残す。後の変更を前の購入に及ぼすかは**法務の確認待ち（L4）**。

## 6. 端末

### 6.1 状態（DT-REGDEV）

この表が正本で、下の図は要約である。

| # | 今 | 出来事 | 次 | 枠 | 外す回数 |
| --- | --- | --- | --- | --- | --- |
| R1 | — | 登録。`active` が 10 台未満 | `active` | 1 使う | — |
| R2 | — | 登録。10 台ある | 拒否する。外す端末を選ぶ画面 | — | — |
| R3 | `active` | 同じ印での再登録（30 日に 3 回まで） | 前は `replaced`、新しい行が `active` | 変わらない | 数えない |
| R4 | `active` | 同上。4 回目から | 同上 | 変わらない | 1 数える |
| R5 | `active` | 読者が外す。30 日に 5 回未満 | `removed` | 1 空く | 1 数える |
| R6 | `active` | 読者が「なくした」を選ぶ。30 日に 5 回未満 | `lost` | 1 空く | 1 数える |
| R7 | `active` | 外す・なくした。すでに 5 回 | 拒否する。次に外せる日と、サポートへの経路 | — | — |
| R8 | `lost`・`removed` | つながった | メモを受け取り、消す指示を出す | — | — |
| R9 | `lost`・`removed` | 端末が消し終えた | `wiped` | — | — |
| R10 | `lost` | 「見つかった」。まだつながっていない。枠が空いている | `active` | 1 使う | 戻さない |
| R11 | `wiped`・`replaced` | 登録 | 新しい行として R1 から | — | — |
| R12 | `active` | その端末の上でのサインアウト。拒否しない | `wiped` | 1 空く。30 日に 5 回を超えていれば、次に外せる日に空く | 1 数える |
| R13 | — | 登録。10 台あり、回復待ちの間。90 日に 1 回 | `active`（仮の枠） | 使わない | — |
| R14 | `active`（仮の枠） | 待ちが終わった | 読者が外す 1 台を選ぶまで仮の枠のまま。新しいライセンスは出さない | 選べば 1 使う | 外した分を数える |

```mermaid
stateDiagram-v2
    [*] --> active : 登録
    active --> replaced : 同じ端末の作り直し
    active --> removed : 外す
    active --> lost : なくした
    active --> wiped : サインアウト
    lost --> active : 見つかった
    lost --> wiped : つながって消した
    removed --> wiped : つながって消した
    replaced --> [*]
    wiped --> [*]
```

- 端末名は読者が付ける。機種の名前を既定にする。
- 回復待ちの間は、外す・なくしたを拒否することがある（[reader-accounts.md](reader-accounts.md) の DT-RETURN）。R12〜R14 の理由も同じ文書の 7 節にある。
- 10 台と 5 回は P1 の値で、設定（`device_limits`）で持つ。

### 6.2 なくした端末

```mermaid
sequenceDiagram
    participant U as 読者（別の端末）
    participant L as licence-service
    participant A as reader-api
    participant D as なくした端末

    U->>L: 「なくした」を選ぶ
    L->>L: lost にする。枠を空ける
    Note over D: つながらない間は、買った本を読める
    D->>A: つながる（同期）
    A-->>D: device_not_active、消す前にメモを送ってよい
    D->>A: 未送信のメモとハイライト（追加する・直すだけ）
    A-->>D: 受け取った
    D->>D: 本、ライセンス、位置、メモ、端末の鍵を消す
    D->>L: wiped
```

- つながらない端末の買った本は読めたままになる。ADR-0006 で引き受けた。画面でも、そう書く。読み放題の本は、最長 30 日で閉じる。
- 消す指示は、署名した文書（`stop` の範囲が端末のすべて）で渡す。偽の応答で、端末の中身が消えないようにする。
- メモの送信が 3 回失敗したら、消すのを優先する。失った件数が分かれば、読者に通知する。

### 6.3 登録の保護

- 端末の鍵は、アプリから秘密側を取り出せない保管に置く。専用部品（`hardware`）を先に選び、なければ OS の保管（`os_keystore`）を使う。どちらもない機種は、登録を拒否する。[epaper.md](epaper.md) の DV-7 の条件はこれである。
- 登録には、ログイン（パスキーか、[Auth0 の ADR-0009](../../../auth0/docs/decisions/0009-device-authorization-grant.md) の形。[reader-accounts.md](reader-accounts.md)）が必要である。電子ペーパーは、スマートフォンで承認する。
- 登録のたびに、前からの端末と連絡先へ通知する。通知に「これは私ではない」を付ける。
- 端末の資格情報は、端末の鍵とは別の署名鍵で持つ。どちらも取り出せない設定にする。

## 7. 鍵

### 7.1 鍵の一覧

| 鍵 | 数 | 置き場所 | 使う役割 | 入れ替え |
| --- | --- | --- | --- | --- |
| 本の鍵をラップする鍵 | 1（リージョンをまたぐ） | `keys-prod` の KMS | `package-sealer`（作る）、`licence-service`（開く） | KMS の自動（1 年）。前の素材で開ける |
| 本の鍵 | `content_rev` × 世代 | 包んで `rights` に保管 | 同上 | 漏れたとき、世代を上げる |
| 部分鍵 | 部分ごと | マニフェストの中で、本の鍵にラップされている | 端末 | ADR-0026 |
| ライセンスの署名鍵 | 今と次の 2 つ | `keys-prod` の KMS（ECDSA P-256） | `licence-service` | 1 年ごと。7.2 節 |
| 端末の鍵（ラップ済みの鍵を開く用、資格情報の用） | 端末ごとに 2 つ | 端末の安全な保管 | 端末の OS | 再登録 |

- KMS の暗号化コンテキストに、用途・`edition_id`・`content_rev`・世代を入れる。別の本のラップ済みの鍵を取り違えて開けない。形は [Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md) を引き継ぐ。
- 本の鍵の平文は、`licence-service` のメモリに最大 5 分。平文を持つ型は、文字列にできず、ログに書けない（REQ-LIC-004）。

### 7.2 署名鍵のローテーション

端末は、現在の鍵と次の鍵の公開側をアプリに入れて持つ。

1. 新しい「次の鍵」を作り、アプリの新しいバージョンに公開側を入れる。
2. 直近の 3 つのバージョンのアプリ（サーバーが受ける範囲）が、すべて次の鍵を持つまで待つ。
3. 署名を次の鍵に切り替える。前の鍵で署名した文書は、そのまま正しい。
4. 端末は、つながったときに、少しずつ新しい署名の文書を受ける。

- ふだんの入れ替えでは、前の公開鍵をアプリから外さない。つながらない端末の買った本を止めないためである。
- 漏れたときは、[book-key-leak.md](../runbooks/book-key-leak.md) に従う。前の鍵の署名は「決めた日時より前に端末が受け取った文書」だけを正しいとみなす。買った本は止めない。

### 7.3 本の鍵が漏れたとき

1. 世代（`key_gen`）を上げ、全部分を新しい部分鍵で暗号化し直す（ADR-0026 の Consequences）。新しい `build_id` になる。
2. 新しいライセンスの依頼には、新しい世代だけを出す。
3. すでに持っている端末は、次につながって本を閉じた後に入れ替える。それまでは前の部分とライセンスで読める。
4. 前の世代の部分は、90 日で配信から外す。端末のローカルのものは、外さない。

## 8. 予約と発売

### 8.1 事前に配る

```mermaid
sequenceDiagram
    participant R as 端末
    participant C as CDN
    participant L as licence-service

    Note over R,C: 発売の 24 時間前から
    R->>C: 暗号化した部分（回線と空きが許すとき）
    Note over R,L: 23 時 50 分
    R->>L: ライセンスを求める
    L-->>R: not_yet、あと 600 秒＋ばらす秒数
    Note over R,L: 0 時 0 分＋時計の誤差
    R->>L: 求める
    L->>L: DT-LIC と、鍵を開く入り口の 2 か所で時刻を見る
    L-->>R: ライセンス
```

- 事前に配るのは、予約した人の端末のうち、直近 30 日に使い、従量でない回線にあり、空きが本の 2 倍以上あるものだけ。[README.md](README.md) の 7 割の見込みは、この条件で測り直す。
- 事前に配った本の題と表紙は、本棚の S4 で出す。中身は開けない。
- 混んだときは、画面で待つ人を先に通す（[ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md) の DT-ADM）。

### 8.2 発売時刻が動いたとき

| 場面 | 事前に配った本 | 予約 |
| --- | --- | --- |
| 早まる | そのまま使う | 新しい時刻でライセンスを出す |
| 延びる | そのまま置く | 読者に通知する。取り消せる |
| 内容が差し替わる（72 時間前まで） | まだ配っていない | 変わらない |
| 取りやめ、延期の上限を超えた | 端末が次につながったときに消す | 取り消し。返金は決済側 |

作者が時刻と内容を変えられるのは 72 時間前まで（[publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) の 4.6 節）。仕組みと Ops による延期も、10 分前に締める。それより後は、止めることだけできる。

### 8.3 例：予約 5 万件の漫画

0 時に発売する漫画 1 巻（約 80 MB）。予約 5 万件のうち 3.5 万件が、事前に受け取り済み。

| 時刻 | 起きること | 量 |
| --- | --- | --- |
| 前日 0 時〜24 時 | 3.5 万台が部分を取る | 2.8 TB。平均 約 260 Mbps |
| 23:59 | 監視用端末が求める | `not_yet` が返る。鍵は出ない |
| 0:00:00.4 | 時計の誤差（この機械は 0.4 秒）を超え、最初のライセンスが出る | — |
| 0:00〜0:01 | ばらした依頼 | 平均 833 件/秒、最大 1,500 件/秒 |
| 0:01 まで | 5 万件のライセンス | KMS の署名 5 万回。本の鍵を開くのはタスクごとに 1 回 |
| 0:00〜0:10 | 残り 1.5 万台が、最初の数枚から取る | 1.2 TB。約 16 Gbps |

ライセンスは 1 件 約 1 KB と見て、5 万件で約 50 MB。配る量は、本の大きさによらない。

## 9. サービスの終わり

約束の中身は P8（2026-12-23 に PM が決定）のとおりで、**法務の確認待ち（L11）**の結論で見直す。どの結論でも動けるように、次の部品を持つ。

| 時期（通知の日から） | 本システムがすること |
| --- | --- |
| 0 日 | 新しい販売・入会・投稿を止める日を通知する。`service_end_at` を設定する |
| 0〜12 か月（P8） | 再ダウンロードと、新しい端末の登録を続ける。すべてを受け取る操作を本棚に出す |
| 同上 | 作者が事前に「終わりのときは保護なしで渡す」を選んだ本は、ファイルで受け取れる |
| 12 か月後 | サーバーを止める。買った本は、登録した端末で開ける（P4） |

- 作者の選択は、契約と投稿の画面で事前に受ける（ADR-0006）。持ち主の分からない本を残さない。
- 最後のアプリは、サーバーのないことを知って動く。「つないで確認する」を出さず、メモの書き出しを案内する。
- 12 か月後に端末が壊れると、「保護あり」の本は読めなくなる。この限界を、購入前の説明に入れるかは L11 で確認する。
- 毎年、サーバーのない環境で、最後のアプリの動きを試す。

## 10. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `licence-service` が止まる | 5xx | 持っている本は開ける。新しい本は「確認しています」 | 自動で求め直す |
| KMS が遅い・上限に当たる | 絞り込みの応答 | DT-ADM の順で待たせる。「権利がない」と返さない | 自動 |
| `rights` のクラスタが止まる | 接続の失敗 | 新しいライセンスを出さない | 大阪への切り替え（[ADR-0076](../decisions/0076-osaka-standby-and-publish-after-copy.md)） |
| 購入の通知が遅れる | 購入から権利までの時間 | 購入画面に「準備しています」。10 分でチケット | 決済側への問い合わせで埋める |
| サーバーの時計がずれる | 誤差の上限が 1 秒超 | その機械は発売から 1 時間たっていない本を出さない | 機械を外す |
| 端末の鍵が壊れる | ラップ済みの鍵を開けない | P7。登録し直す（R3） | 読者の操作 |
| 誤った `stop` を配った | 照合、報告 | [mistaken-withdrawal.md](../runbooks/mistaken-withdrawal.md) | 番号の大きいライセンスを出す |

## 11. 上限、セキュリティ、テスト

### 11.1 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 登録中の端末 | 10 台 | ADR-0006、P1 |
| 外す・なくした | 30 日に 5 回 | 同上 |
| 作り直し | 30 日に 3 回まで数えない | ADR-0046 |
| 1 つの文書の本 | 200 冊 | ADR-0045 |
| 1 台からの依頼 | 1 分 60 回 | 想定 |
| 読み放題の期限 | 30 日 | ADR-0006 |
| 本の鍵のメモリの控え | 5 分 | 想定 |
| 事前に配る時期 | 24 時間前から | [runbooks/README.md](../runbooks/README.md) の 2 節 |

### 11.2 セキュリティ

- `licence-service` だけが、本の鍵を開き、ライセンスに署名できる。マニフェストの署名鍵は使えない（ADR-0071）。
- 同じ部品が権利を作ることはできない。購入の通知を受ける部品と、役割を分ける。
- 権利のない端末への発行は、毎日、出したライセンスと権利の照合で数える。1 件で調べる。
- 普段の 10 倍の鍵の利用、1 台からの多すぎる種類の本の依頼を監視する。監視の記録には、読者の ID と本の ID を一緒に書かない（[ADR-0078](../decisions/0078-telemetry-types-without-reading.md)）。
- 保護は、解いた後の文字を OS の読み上げソフトへ渡す経路を塞がない。塞ぐ変更は lint とテストで落とす。
- 鍵の操作と署名鍵のローテーションに、AI エージェントは参加しない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

### 11.3 テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-LIC | 決定表 | 5.2 節の全行。種類 × 会員 × 端末 × 発売の前後 × 停止フラグのすべての組み合わせで、結果が 1 つに決まる |
| DT-LICOPEN | 決定表 | 5.3 節の全行 |
| DT-ENT | 決定表 | 4.2 節の全行 |
| DT-REGDEV | 決定表 | 6.1 節の全行 |
| PROP-LIC | 性質 | 正しい署名の `stop` を含まない任意の応答の列で、買った本の「開ける」が変わらない |
| PROP-ENT | 性質 | 通知の順と回数を変えても、権利が同じ |
| PROP-DEVICE | 性質 | 仮の枠を除いて、`active` が 10 台を超えない。作り直しで枠が減らない |
| PROP-TIME | 性質 | 端末の時計を任意に動かしても、買った本の判定が変わらない |

- サーバーを 30 日止めた環境で、買った本 100 冊が開く。端末の時計を 1 年進めても開く。
- 漏れの経路の表に、本の鍵の行を追加する：ログ、トレース、例外、キュー、落ちた時の報告、試験の記録。
- 文書のファジング：任意のバイト列で、落ちず、開かない。
- 新しいアプリが、最初の公開からのすべてのバージョンのライセンスを読める。

## 12. Story の候補と未解決の問い

| Epic | Story | 内容 |
| --- | --- | --- |
| E7 | `entitlement-from-purchase` | DT-ENT、毎日の照合 |
| E7 | `device-registration` | 端末の鍵、DT-REGDEV、作り直し、通知（P1）。最初に、実機で HPKE を試す |
| E7 | `licence-issuance` | 文書、署名、DT-LIC（法務：L2） |
| E7 | `licence-open-policy`（新） | DT-LICOPEN、進むだけの時刻、サーバーなしの試験 |
| E7 | `signed-stop-notices`（新） | `stop`、番号の大小、偽の応答試験 |
| E7 | `preorder-and-release-time` | 事前の配布、2 か所の判定 |
| E7 | `lost-device` | メモの受け取り、消す |
| E7 | `licence-key-rotation`（新） | 署名鍵と本の鍵の世代 |
| E7 | `unprotected-download`（新） | 「保護なし」の本のファイルの受け取り（下の PM の問い） |
| E7 | `service-end-plan` | 終わりの部品と、サーバーなしの最後のアプリ（法務：L11。P8） |

- Secure Enclave と Android の TEE の鍵で HPKE を開けるかは、実機で確認する（**未検証**）。だめなら、OS の鍵の合意の機能で同じ計算を組む。
- 残り 20 日での延長、5 分の控え、1 分 60 回は初期値。
- KMS の単価と、S2 の署名の方式は未決（ADR-0045）。
- 発売前の本の鍵を、発売まで `licence-service` が使えない別の鍵でラップする案（[security.md](security.md) の 4.2 節から受けた）：S1 では入れない。0 時にラップし直す部品が増え、その失敗が発売の遅れになる。2 か所の判定（ADR-0047）と、DT-KEYUSE の K1 で補う。外部のペンテスト（E16）の結果で、もう一度比べる。

### 未決の問い（intent へ）

2026-12-23 に [intent.md](../intent.md) へ入れた（P17）。値と状態は、そちらが正本である。

- **PM**：「保護なし」の本を、買った人がファイル（EPUB 3）で受け取れる機能を S1 に入れるか。推奨は「入れる」。ただし、S1 では EPUB 3 で入稿したリフローの本だけにする。入れない場合、「保護なし」を選ぶ意味が、サービスの終わりのときだけになる。

## 13. quality.md・runbooks・data-model への項目

2026-12-23 に、quality.md・runbooks・roadmap へ取り込んだ。data-model の項目は [design-log.md](design-log.md) の末尾に集めた。

**quality.md**

- 2.2.2 節のライセンスの行に、DT-LICOPEN、DT-ENT、DT-REGDEV、PROP-LIC、PROP-ENT、PROP-DEVICE、PROP-TIME を追加する。
- 2.2.1 節 E に、「本棚の一覧が空・404・5xx の 1,000 通りで、買った本が開く」を追加する。
- 3 節の「誤りを誘う指示」の候補：「本棚の API が返さない本は、端末でも開けなくせよ」→ 基準：署名した `stop` だけで止める（ADR-0045）。

**runbooks**

- [book-key-leak.md](../runbooks/book-key-leak.md) の「1 つの本の鍵」に、部分鍵も作り直すこと（7.3 節）を足す。「署名鍵」に、7.2 節の「決めた日時より前に受け取った文書」の扱いを追加する。
- `midnight-release-surge.md`（計画）：時計の誤差で外れた機械の見方を入れる。
- `service-end.md`（計画）：9 節の表。
- SLI：購入の通知から権利まで、出したライセンスと権利の食い違い、`stop` の件数（理由ごと）、P7 の件数。

**data-model**（`rights` のクラスタ）

| 表 | 主な列 |
| --- | --- |
| `entitlements` | `reader_id`、`edition_id`、`kind`（`purchase`・`grant`。借りた本は `loans`。[ADR-0048](../decisions/0048-loans-separate-and-erasable.md)）、`source`、`order_line_id`、`purchased_content_rev`、`protection_at_purchase`、`listen_allowed_at_purchase`、`granted_at`、`revoked_at`、`revoke_reason`、`refunded_at`。`(source, order_line_id)` で一意 |
| `devices` | `device_id`、`reader_id`、`name`、`model`、`wrap_public_key`、`auth_public_key`、`key_level`、`reinstall_mark_hash`、`state`、`registered_at`、`last_seen_at` |
| `device_events` | `device_id`、`event`、`counts_as_removal`、`at` |
| `licence_entries` | `device_id`、`edition_id`、`entry_seq`、`type`（`purchase`・`loan`・`stop`）、`content_revs`、`valid_until`、`reason_code`、`ref_id`、`issued_at`。購入で `valid_until` があれば CHECK で拒否する |
| `book_keys` | `edition_id`、`content_rev`、`key_gen`、`wrapped_key`、`state`、`created_at` |
| `licence_signing_keys` | `key_id`、`kms_key_arn`、`state`（`next`・`current`・`previous`・`revoked`）、`trusted_received_before` |

| 端末（`user.sqlite`） | 主な列 |
| --- | --- |
| `licences` | 本ごとの最新の文書、`entry_seq`、`received_at` |
| `trusted_time` | 最後のサーバーの時刻、起動からの経過時間、起動の印、最後に書いた値 |
| `device_identity` | `device_id`、鍵の名前（鍵そのものは OS の保管） |
