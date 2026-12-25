# Signing and keys: App Store

署名のエンベロープ、鍵の階層と交換、ルート鍵のキーセレモニー、`signing-service` が署名してよい条件、開発者の証明書、鍵の事故の設計。全体像は [README.md](README.md) にある。

チェーンの形と鍵の置き方は [ADR-0003](../decisions/0003-trust-chain-and-key-custody.md) で決めている。この文書は、方式とエンベロープ（[ADR-0031](../decisions/0031-hybrid-signature-envelope.md)）、期限と失効（[ADR-0032](../decisions/0032-expiry-revocation-and-trust-bundle.md)）、署名の証拠（[ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)）、開発者の証明書（[ADR-0034](../decisions/0034-developer-certificate-lifecycle.md)）を追加して、全体をつなぐ。

## 1. 範囲

持つもの：

- 鍵の階層、期間、交換の予定、ルート鍵のセレモニー
- 署名のエンベロープと方式、信頼バンドル
- `signing-service` の判定（DT-KEY-003）、記録、照合
- 開発者の証明書発行・更新・失効
- 鍵の事故の対応（DT-KEY-001 の実行の順）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| マニフェストの中身、チャンク | [distribution.md](distribution.md) |
| 端末での検証の順序、一覧の保管 | [device-contract.md](device-contract.md) |
| 停止リストの中身、承認の人数 | [enforcement.md](enforcement.md) |
| 領収と権利の証明の中身 | [purchases-and-entitlements.md](purchases-and-entitlements.md) |
| 開発者の本人確認 | [developer-accounts.md](developer-accounts.md) |
| AWS のアカウントの分け方、監査ログの置き場所 | [security-and-operations.md](security-and-operations.md) |

## 2. 要件

NFR-005（承認のないビルドへの署名 0 件）、NFR-014（全停止時も起動に影響 0）、NFR-016（停止リストの公開は RTO 30 分）、K3 が効く。

| ID | 要件 |
| --- | --- |
| REQ-KEY-001 | 端末は、2 つの方式の署名が両方正しいときだけ、エンベロープを受け入れる |
| REQ-KEY-002 | ある用途の鍵の署名を別の用途で受け入れない |
| REQ-KEY-003 | 鍵の期限と失効は、入っているアプリの起動を止めない |
| REQ-KEY-004 | `signing-service` は、DT-KEY-003 の証拠がそろわない依頼に署名しない |
| REQ-KEY-005 | すべての署名が記録に残り、毎日 3 者で照らされる。領収と権利の証明は、件数を 1 時間ごとに比べる（5.1 節） |
| REQ-KEY-006 | 中間の鍵が漏れたとき、ルート鍵のセレモニーを待たずに次の鍵へ移れる |
| REQ-KEY-007 | 開発者は、自分の証明書を自分で失効でき、すぐに提出に効く |

## 3. 本家の仕様（確認したこと）

確認日は 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| コード署名 | 実行できるコードはすべて、本家の発行した証明書での署名が必要である。証明書の前に、個人・組織の身元を確認する | [App code signing process](https://support.apple.com/guide/security/app-code-signing-process-sec7c917bf14/web) |
| 証明書の期限と失効（ストアのアプリ） | 会員が有効なら、公開中のアプリに影響しない。新しい提出ができなくなる。審査に出す前のバンドルは無効になりうる | [Certificates](https://developer.apple.com/support/certificates/) |
| 失効（組織内だけの配布） | 失効すると、そのアプリは動かなくなる。端末は失効の答えを 3〜7 日ためる | [社内のアプリの配布](https://support.apple.com/guide/deployment/distribute-proprietary-in-house-apps-depce7cefc4d/web) |
| ストア側の再署名、鍵の置き方、量子計算機への備え | 公開資料で確認できなかった | **未検証** |

本システムの「証明書の失効は提出だけに効く」は、本家のストアのアプリの扱いと同じである。

## 4. 鍵の階層

ルートが中間を、中間が中身を署名する。領収の鍵だけ、方式が 1 つである。

```mermaid
flowchart TB
    ra["根 A（オフライン）"]
    rb["根 B（オフライン・予備）"]
    tb["信頼バンドル"]
    vs["variant-signing"]
    sl["stoplist-signing（世代付き）"]
    rs["receipt-signing"]
    dc["developer-ca"]
    sg["store-registry-signing"]
    lst["ほかのストアの認可一覧"]
    mf["バリアントのマニフェスト"]
    hd["停止リストのヘッド"]
    rc["領収・権利の証明"]
    cert["開発者の証明書"]
    sub["提出するバンドル"]
    ra --> tb
    rb -.-> tb
    tb --> vs --> mf
    tb --> sl --> hd
    tb --> rs --> rc
    tb --> dc --> cert --> sub
    tb --> sg --> lst
```

- 認可一覧の中身と承認は [openness.md](openness.md) が決める。鍵の用途だけを、ここで追加した（ADR-0003 の表にはない）。
- 端末が信じるのは根 A と根 B だけ。間のものはすべて、受け取って確認する。
- 1 つの署名は 約 3.4 KB。90 MB のアプリのマニフェスト（約 2,750 チャンク、約 120 KB）に対しても小さい。

### 4.1 ルート鍵のセレモニー

保管と人数の考え方は [Coinbase の ADR-0034](../../../coinbase/docs/decisions/0034-cold-key-quorum-and-locations.md) と同じにする。この題材に固有のことだけを書く。

| 項目 | 値 |
| --- | --- |
| 人数 | 根ごとに 5 人のうち 3 人。根 A と根 B の持ち手を重ねない（合わせて 10 人） |
| 場所 | 根ごとに、東京 2・大阪 2・その他 1 |
| 立ち会い | 持ち手でないセキュリティの 1 人。録画する |
| 署名するもの | 信頼バンドルだけ。中間証明書はバンドルの中に入れる |
| 回数 | 1 年に 1 回と、事故時 |
| 根 B | 1 年に 1 回、テスト用の文に署名して使えることを確認する。普段のバンドルには使わない |

- 式では、バンドルの中身（鍵の番号、用途、期間、世代）を、つながらない画面に出し、2 人が事前に配った控えと読み合わせる。
- エージェントは、式のツールを書けるが、式の場に入らない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

### 4.2 交換の予定

中間の鍵は 2 年有効で、1 年目に署名に使い、2 年目は確認するためだけに残す。図は `variant-signing` の例である。

```mermaid
gantt
    title 中間の鍵の重なり（variant-signing）
    dateFormat YYYY-MM-DD
    axisFormat %Y-%m
    section 鍵 1
    署名に使う           :k1a, 2027-04-01, 365d
    確認するだけ         :k1b, after k1a, 365d
    section 鍵 2
    バンドルに入れて先に配る   :k2p, 2027-04-01, 365d
    署名に使う           :k2a, after k2p, 365d
    確認するだけ         :k2b, after k2a, 365d
    section 再署名
    配布中のマニフェストを鍵 2 で :rs, 2028-04-01, 30d
```

- 鍵 2 の証明書の期間は、使い始める日から 2 年に、先に配る 1 年を足した 3 年にする。**使う期間は 2 年**で、ADR-0003 の値と同じ意味である。
- `stoplist-signing` の世代は、東京と大阪の鍵で共通の番号にする。署名する地域を替える時は、配った最も新しいヘッドと世代を比べてから始める（[ADR-0032](../decisions/0032-expiry-revocation-and-trust-bundle.md)）。
- 再署名は、交換の月のうちに終える。残りの 11 か月は、失敗を直すための余りである。

### 4.3 例：年 1 回の交換

S1 で公開中のアプリ 5 万、1 アプリのマニフェストを平均 12（想定）とする。

1. 配布中のマニフェストは 5 万 × 12 ＝ 60 万。方式が 2 つなので、署名の呼び出しは 120 万回。
2. KMS の呼び出しを毎秒 100 回（想定。`signing-throughput-poc` で測る）に抑えると、120 万 ÷ 100 ＝ 12,000 秒 ＝ 約 3 時間 20 分。
3. 使っている端末の多いアプリから順に進める。1,000 マニフェストごとに、監視用端末で入れて確認する。
4. `variants` の行のエンベロープを新しい署名のものに替える。`releases` の参照先は変わらない。コンテンツハッシュは同じなので、端末に入っているアプリは更新しない。
5. 直前の 2 つのビルド（ロールバックのために残すもの）も続けて署名し直す。合わせて 約 10 時間で終わる。

漏れたときは、同じ手順を急いで行う。1〜4 の間、まだ署名し直していないアプリの新しい入手は止まる。入っているアプリは動く。

## 5. `signing-service`

承認の決定から署名までを示す。`signing-service` は、依頼の中身を証拠としては使わない。

```mermaid
sequenceDiagram
    participant R as review-service
    participant S as signing-service
    participant D as catalog の読み取り専用の口
    participant L as signing_ledger
    participant K as KMS
    participant C as マニフェストの保存先
    R->>S: 提出の ID、バリアントの番号
    S->>D: 承認、審査員の署名、出力のハッシュ
    S->>S: 名簿で署名を検証し、DT-KEY-003 を引く
    alt 証拠がそろう
        S->>L: 証拠のハッシュと署名する文を追記
        S->>K: 2 つの方式で署名
        K-->>S: 署名
        S->>S: 自分で検証してから渡す
        S->>C: エンベロープとマニフェスト
    else そろわない
        S-->>R: 理由コードで拒否する
        S->>L: 拒否したことを追記
    end
```

- 判定は [ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md) の DT-KEY-003 を正とする。
- `signing-service` は外からの入力を小さく保つ。受け取るのは ID だけで、バンドルもチャンクも開かない。マニフェストは `package-processor` の出力を読むだけにする。
- 同じ依頼（同じコンテンツハッシュ）が 2 回来たら、前の署名を返す。ML-DSA と ECDSA は同じ入力でも違う署名を作りうるので、記録したものを返す。
- `catalog` の承認は `review-service` が書くので、それだけを信じない。人の決定には審査員の鍵の署名が、自動承認には `package-processor` の環境の署名が必要である。
- 領収と権利の証明の署名は、最大で毎秒 約 350 件（購入と更新の 330 と、30 日ごとの出し直しの 20。[security-and-operations.md](security-and-operations.md) の 4.8 節）。KMS の上限に収まるかを `signing-throughput-poc` で測る。足りなければ、地域ごとの鍵を増やして分ける。

### 5.1 照合

2 つの間隔で照合する。場所はどちらも `security` のアカウントである（[ADR-0096](../decisions/0096-operator-access-and-audit-log.md)）。

- **5 分ごと**：3 者の件数だけを比べる。15 分の遅れを許し、差が残れば SEV1。
- **毎日 06:00（日本時間）**：前の日のすべてを、1 件ずつハッシュまで照合する。

見つかったものの扱いは、どちらも次の表による。領収と権利の証明の鍵だけは、この表に入れない。

> 決定（2026-12-23）：領収と権利の証明は `signing_ledger` に 1 件ずつ書かず、KMS の使用の回数を、`commerce` の取引と証明の発行数と、1 時間ごとに比べる。案と残る危険は [ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md)（DOC-064）。

| 見つかったもの | 意味 | すること |
| --- | --- | --- |
| KMS の記録にあり、`signing_ledger` にない | `signing-service` の外から鍵が使われた | SEV1。署名を止める |
| `signing_ledger` にあり、有効な承認がない | 証拠が後から消えたか、判定の誤り | SEV1 |
| 承認があり、48 時間たっても署名がない | 滞り | チケット |
| 片方の方式だけの署名 | 途中で落ちた | 自動でやり直し、数を記録 |

## 6. 開発者の証明書

規則は [ADR-0034](../decisions/0034-developer-certificate-lifecycle.md)。状態を示す。失効から戻る方法はない。

```mermaid
stateDiagram-v2
    [*] --> requested: リクエストを受け取る
    requested --> active: 本人確認と発行
    requested --> refused: 停止中・確認の失敗
    active --> expiring: 期限の 30 日前
    expiring --> expired: 期限
    active --> revoked: 本人・T&S・A6
    expiring --> revoked: 本人・T&S・A6
    expired --> [*]
    revoked --> [*]
    refused --> [*]
```

- 提出を受けられるのは `active` と `expiring` だけ。
- `expired` と `revoked` は、公開中のアプリと入っているアプリに効かない。端末で止めるのは停止リストの行だけである。

### 6.1 例：CI の鍵が漏れた

1. 6 月 10 日 09:00、ある開発者が、CI の設定が 6 月 8 日 20:00 から外に見えていたと気づき、証明書 C7 を失効する。`compromised_since` は 6 月 8 日 20:00。
2. その後の提出は 3 件。1 件は審査の途中、1 件は承認済みで公開前、1 件（ビルド 412）は 6 月 9 日に公開し、段階は 1%。
3. 審査の途中のものは保留。公開前のものは A0 で止める。412 は案件になり、担当 1 人が A2 で配信を止める。
4. 開発者は、412 だけが自分のものでないと答える。段階が 1% なので、入った端末は 約 7,000 台。害が見つかれば A4 を 2 人で承認する。
5. 本人確認後、新しい証明書 C8 で、前の中身をビルド 413 として出し、緊急の審査を通す。

## 7. 鍵の事故の時間の目標

表の中身は DT-KEY-001（ADR-0003）を正とし、ここには時間と、使う経路だけを書く。

| 事故 | 最初の動き | 目標 | 使う経路 |
| --- | --- | --- | --- |
| 開発者の鍵の漏れ | 失効 | 押してから 1 分で提出に効く | `catalog` |
| `variant-signing` | 署名を止め、`key_revoke` を出す | 決めてから 1 時間 | 停止リスト |
| 同上 | 次の鍵で署名し直す | 使う端末の 90% が使うアプリを 4 時間、すべてを 24 時間 | 4.3 節の手順 |
| `stoplist-signing` | 次の鍵で世代を上げたコピーを出す | 決めてから 1 時間 | 停止リスト。届く速さは NFR-001 と同じ |
| `receipt-signing` | 次の鍵で証明を出し直す | 24 時間 | 端末の次の通信 |
| `developer-ca` | 発行を止め、次の鍵で全員の証明書を出し直す | 発行の再開まで 24 時間 | `developer-portal` |
| `store-registry-signing` | 失効し、次の鍵で一覧を出し直す | 24 時間。その間、ほかのストアからの新しい入手が止まる | 停止リストと認可の一覧 |
| ルートの片方 | もう片方で信頼バンドルを出し直す | 7 日 | CDN と OS の更新 |

- `signing-service` 自身が使われた疑いがあれば、鍵を替えても止まらない。先に経路を塞ぐ（[手順](../runbooks/signing-key-compromise.md)）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| KMS に届かない（東京） | 署名の失敗 | 新しい公開と停止リストの出し直しが止まる。入っているアプリは動く | 大阪の鍵で署名する。鍵は地域ごとに別のもので、どちらも信頼バンドルに入れておく |
| `catalog` の読み取りエンドポイントが止まる | 読み取りの失敗 | マニフェストには署名しない。停止リストは、承認の署名と名簿が手元にあれば出せる | 口の回復後に、待った依頼を順に処理 |
| `signing_ledger` に書けない | 書き込みの失敗 | 台帳に書くものには、何にも署名しない。領収と権利の証明は続ける（DOC-064） | 記録の回復を先にする |
| 片方の方式だけ失敗 | 呼び出しの結果 | エンベロープを作らない | 3 回やり直し、呼び出す |
| 端末が、署名した鍵を知らない | 端末の報告数 | 端末は最新の信頼バンドルを取り、ルートで確認してから、もう一度見る。それまでは前の一覧で決める | バンドルが CDN にあることを確認する |
| 信頼バンドルの番号が端末より小さい | 端末の報告数 | 端末は端末内のバンドルを使い続ける | 配ったバンドルの誤りを直し、大きい番号で出す |

- 停止リストの承認では `impact` を数え直す（[ADR-0047](../decisions/0047-enforcement-approval-payload.md)）。読み取りエンドポイントが止まっている間は、多いほう（1% 以上）とみなし、3 人の承認を求める。

## 9. 上限

| 対象 | 上限 |
| --- | --- |
| エンベロープの `statement` | 4 KB |
| 1 日のマニフェストの署名 | 平日の平均の 3 倍で止めて呼ぶ（交換の計画の分を除く） |
| 組織あたりの有効な証明書 | 5 |
| 証明書の発行 | 組織あたり 1 日 5 |
| 受け入れる中間の鍵 | 用途 × 地域ごとに、今と次と前の 3 つ |

## 10. セキュリティ

- `signing-service` に、普段から人が入れる口を置かない。`signing-prod` に入るのは、2 人の承認の JIT だけ（[security-and-operations.md](security-and-operations.md) の DT-OPS-002）。配備は 2 人の承認（[runbooks/README.md](../runbooks/README.md) の 3 節）。
- 名簿の変更、KMS の鍵の方針変更は、署名と同じ記録に残し、照合の対象にする。
- 鍵の利用の権限は、`signing-service` のロールだけに付ける。鍵管理の権限（削除・無効化）は別の役割で、2 人の承認が必要である。鍵の削除の待ちは 30 日にする。
- 残る危険：`review-service` と `package-processor` の両方への侵入で、リスクの低い更新と偽られること（ADR-0033）、`commerce-service` への侵入で偽の領収と権利の証明に署名させられること（同。セキュリティの確認待ち）、`signing-service` 自身への侵入。

## 11. テスト

- 表駆動：DT-KEY-001・DT-KEY-002・DT-KEY-003 の全行。
- 性質：PROP-KEY-001（承認のない署名がない）、PROP-KEY-002（片方の方式だけでは通らない）、PROP-KEY-003（古い世代の鍵で状態が動かない）。
- 順番：東京だけの鍵を替えてから大阪へ切り替え、東京へ戻す。バンドルが 2 つ古い端末に、現在の鍵一覧を渡す。どちらも、停止が届くこと。
- 異常系のベクトル：用途の取り違え、期限切れ、失効、4 KB を超える文、符号化の違い、署名の順の入れ替え。
- ファジング：エンベロープ、証明書、信頼バンドルの解析。
- 訓練：DT-KEY-001 の全行を半年ごと。交換は毎年、検証環境で先に通す。

## 12. Story の候補

| Epic | Story |
| --- | --- |
| E6 | `store-verify-device-poc`（2 方式の検証の時間も測る）、`root-hsm-pq-survey`、`signing-throughput-poc`、`signature-envelope`、`trust-bundle`、`root-key-ceremony`、`signing-service`（DT-KEY-003）、`signing-ledger-reconciliation`、`developer-certificates`、`key-rotation-drill` |
| E6 | `reviewer-decision-signatures`（審査の決定に、審査員の鍵の署名を付ける。[review-pipeline.md](review-pipeline.md) と共同） |

## 13. 未決の問い（intent へ）

新しい問いはない。輸出管理（L12）は、2 方式の暗号を含むクライアントにも関わる。

ほかの領域への依頼事項（2026-12-23 の統合で、受ける側の文書か ADR にあることを確認した）：

- `review-pipeline`：審査員の承認に鍵の署名を付ける。中身は、提出の ID、ビルドのハッシュ、掲載情報の改訂、`scope`、指針のバージョン、決定表のバージョン（[ADR-0026](../decisions/0026-submission-transitions-and-signed-decisions.md)）。
- `automated-analysis`・`review-pipeline`：自動承認に使う所見のハッシュと規則のバージョンの組に、`package-processor` の環境の鍵で署名する。
- `security-and-operations`：`signing-prod` の大阪側、CloudTrail の書き換えられない保管、名簿の変更の承認。
- `developer-accounts`：証明書の再発行前の、本人確認のやり直し。

## 14. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/signing.md](data-model/signing.md) に移した。下の表の案は、提案の記録である。

- quality.md：PROP-KEY-002・003、DT-KEY-002・003 を足す。2.2.1 の B に「2 方式の片方だけ」のベクトルを追加する。
- runbooks：`signing-key-compromise.md` に、世代 `epoch` を上げる手順と、7 節の時間の目標を足す。年 1 回の交換手順（`intermediate-key-rotation.md`）と、ルート鍵のセレモニーの手順（`root-ceremony.md`）を新しく作る。
- data-model：
  - `catalog`：`developer_certificates`（`certificate_id`, `developer_id`, `kind`, `public_key`, `status`, `not_after`, `revoked_at`, `compromised_since`）。決定の署名は、`review_decisions` の列（`signer_id`, `payload_hash`, `signature`）に置く
  - `signing-prod`：`signing_ledger`（追記だけ。`signing_seq`, `purpose`, `statement_hash`, `evidence_hash`, `result`, `prev_hash`）、`signer_registry`（`signer_id`, `role`, `public_key`, `valid_from`, `removed_at`）
  - 端末：信頼バンドル（番号、中間の鍵、方式の組）
