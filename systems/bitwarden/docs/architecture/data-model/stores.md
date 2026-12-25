# Data model: ほかの保存先と、盗まれた時に渡るもの

`prod` の Aurora の外にある保存先と、保存先ごとに「盗んだ者が何を得るか」。`login-keyservice` は [login-keyservice.md](login-keyservice.md)、`narrowing_journal` は [operations.md](operations.md) の 3 節、端末は [device-stores.md](device-stores.md)。

**この文書の「開かない」は、設計どおりに作れた時の見込みである。独立した暗号のレビューは、まだ 1 度も行っていない**（[crypto-core.md](../crypto-core.md) の 7.1 節）。保護の正本は [ADR-0002](../../decisions/0002-key-hierarchy-and-server-knowledge.md) の攻撃者の表で、食い違えばそちらが正である。

## 1. 保存先の地図

```mermaid
flowchart LR
    subgraph prod["prod"]
        aurora[("Aurora")]
        kms["KMS と Secrets"]
        logs["アプリの記録、WAF の記録"]
    end
    subgraph keys["login-keys"]
        seed["包んだシード"]
    end
    subgraph bak["backup"]
        snap["日次のコピー 14 日"]
    end
    subgraph arc["log-archive"]
        audit["監査のセグメント<br/>運用者の操作"]
    end
    subgraph wat["watch"]
        tel["計測の件数、照合結果"]
    end
    subgraph rel["client-release"]
        rlog["公開の記録、署名鍵"]
    end
    ddb["narrowing_journal"]
    ledger["security<br/>案件・権限・弱点の台帳"]

    aurora -->|"1 日 1 回"| snap
    aurora -->|"5 分ごと"| audit
    aurora -->|"狭める操作"| ddb
```

## 2. 保存先のマニフェスト

| 保存先 | アカウント | 書き込み元 | 中身と形 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- |
| Aurora の時点の復元 | `prod` | 自動 | DB のすべて | 14 日 | — |
| 日次のコピー（東京、大阪） | `backup` | 自動。`prod` は消せない | DB のすべて。`backup` の KMS の鍵 | 14 日。早く消せない | 1 日に DB 1 つ分。差分の大きさは PoC で測る |
| 監査のセグメント | `log-archive` | `worker`（置くだけ） | 5 分ごと（1,000 件で早く閉じる）の行の列、前のハッシュ。S3 Object Lock | 既定 1 年、最長 7 年（P10） | 1 年で約 164 GB（圧縮前） |
| 運用者の操作、CloudTrail | `log-archive` | 自動 | 誰が何の権限を使ったか | 1 年（仮） | — |
| アプリの記録 | `prod` | Collector | 許可リストの項目だけ。人は月ごとの印（`account_ref`） | 30 日 | — |
| トレース | `prod` | Collector | 同上。5% | 7 日 | — |
| WAF の記録 | `prod` | 自動 | **IP のすべて**と、リクエストの行 | 7 日 | — |
| 記録の印の鍵（`log_ref_keys`） | `prod` の Secrets Manager | 自動 | 月ごとの HMAC の鍵 | その月の最後の記録が消えるまで | 2〜3 個 |
| `telemetry_daily` | `watch` | 計測の受け口 | 日、クライアント、バージョン、OS、指標、件数。**アカウントも項目の ID もない** | 400 日 | 1 日数万行の見込み |
| 照合結果、ハートビート | `watch` | `watch` | 配布物のハッシュ、チェーンの検証 | 400 日（仮） | — |
| `client_releases` | `client-release` | 署名のゲート | `release_id`、対象、バージョン、`state`、`stage`、`started_at`、`log_seq` | 消さない | 1 年に数百行 |
| `release_log_entries` | `client-release`、公開の S3、Rekor | 署名のゲート | `seq`、`prev_hash`、`content`、`rekor_index`、署名。**公開するもの** | 消さない | 同上 |
| クライアントの配布物 | `client-release` | 署名のゲート | Web の画面のファイル、拡張、アプリ | 公開の間 | — |
| 署名鍵、監査を固定する鍵、サービスの資格情報 | KMS、Secrets Manager | — | [security.md](../security.md) の表 KEY | 同表 | — |
| キュー（SQS） | `prod` | `worker` | ID だけ。メールの中身は `outbox` に置く | 4 日（仮） | — |
| `external_destinations`、`key_ledger` | コードと同じ場所 | PR | 台帳 | 履歴に残る | — |

次の 3 つの台帳は、`security` のアカウントに置く（2026-12-23 に決めた。DOC-081）。表、役割、鍵は 1 つずつ分け、変更はどれも `log-archive` の消せない保管へコピーする。`data` の組は触れない。

| 台帳 | 列 | `prod` の DB に置かない理由 | 書ける人 |
| --- | --- | --- | --- |
| `authority_requests` | `case_id`、`received_at`、`requester`、`legal_basis`、`scope`、`decision`、`user_notice_decision`、`extracted_hash`、`closed_at` | 誰が求められたかを、DB の読み取り権限を持つ人に表示しない | 法務の役だけ。見てよい人と保持の長さは、法務の確認待ち（L4） |
| `privileged_access_grants` | `grant_id`、`operator_id`、`team`、`permission`、`case_ref`、`approved_by_1`、`approved_by_2`、`state`、`started_at`、`ended_at`、`rows_read`、`reviewed_by` | 権限の持ち主が、自分の記録を書き換えられないようにする | 権限を出す仕組みと、見直す人。権限を受けた本人は書けない |
| `vulnerability_reports` | `report_id`、`received_at`、`severity`、`attacker_row`、`fixed_in_release`、`published_at` | 直す前の弱点が、DB のコピーから漏れないようにする | 暗号とセキュリティ担当だけ |

`support_cases` と `privileged_access_grants` は、案件番号で結ぶ。

割り当ての管理者は `security` に入れるので、自分の権限の記録に触れる恐れが残る。`log-archive` のコピーと照合して見つける。`log-archive` そのものは状態を更新できず、`watch` は監視の独立を崩し、専用アカウントは少人数で保つ物が増えるので、保存先にしなかった。

## 3. 1 つだけを盗まれた時

| 盗まれた保存先 | 読まれるもの | 開かないもの | その次に危ないこと |
| --- | --- | --- | --- |
| Aurora | 「読める」の列のすべて：メールアドレス、端末名、最後の IP、組織名と名簿、誰がどのコレクションを開けるか、項目の数と時刻と大きさの段階、契約と請求先、方針 | 項目の中身と名前。`export_key`。2 段階認証のシークレット（KMS の封印） | **組織とその管理者の一覧がそろう。** 名指しの偽のメールに使われる。後でシードが漏れると、このコピーのまま推測が始まる |
| `backup` のコピー | 同上。14 日前までに消した人と、替える前のラップ済みの鍵も | 同上 | 替えたマスターパスワードの、替える前の登録記録も入っている |
| 封印した保管庫（Aurora の中） | 現在の保管庫と同じ | 現在の保管庫と同じ強さ | **前のマスターパスワードが弱ければ、そちらから開く。** 作り直しで強くしても、90 日は前の弱さが残る |
| `login-keys` の包んだシード | 何も。KMS の復号の権限がなければ、ただの列 | すべて | — |
| 開いたシード（KMS の権限ごと） | シードと OPAQUE の秘密鍵 | 登録の記録がないので、推測を始められない | DB のコピーが後で漏れれば推測が始まる。サーバーのふりもできる |
| `narrowing_journal` | 誰が抜けた・手段を替えたの ID と時刻 | ほかのすべて | — |
| `log-archive` | 組織ごとの、人と項目の ID と時刻、/24 のネットワーク。社員の働く時間が分かる | 名前と中身 | Aurora と合わせると、誰の行かが分かる |
| `security` の台帳 | 誰について開示を求められたか、運用者の権限の記録、直す前の弱点 | 利用者の中身 | 直す前の弱点が攻撃に使われる |
| `prod` の記録、WAF | IP、時刻、月ごとの印 | 誰かの名前。印の鍵が別なら結べない | — |
| `watch` | バージョンごとの件数 | 人の区別 | 書き換えられると、検知が止まる |
| `client-release` の署名鍵 | 保存された中身は何も | — | **盗んだ物でなく、次に配る物が危ない。** 悪い更新を動かした利用者はすべてを失う |
| KMS の権限（`prod`） | 単独では何も | すべて | DB と合わせると、2 段階認証のシークレットと、送る前のコードが読める |

## 4. 組で盗まれた時

| 組 | 起きること | 残る対策 |
| --- | --- | --- |
| Aurora ＋ `prod` の KMS | 上の Aurora の行に、2 段階認証のシークレットが加わる。マスターパスワードの推測は、まだ始まらない | シードの分離 |
| **Aurora（かコピー）＋ 開いたシード** | **マスターパスワードの推測がローカルで始まる。** 1 回ごとに Argon2id（64 MiB）を強いるが、回数の上限はない。弱いものから開き、その人の個人保管庫と、開けるコレクションと、預けたサイトのパスキーと TOTP のシークレットがすべて読まれる。封印した保管庫も同じ | 推測できない強さのマスターパスワード。マスターパスワードを使わず、パスキーか回復コードだけで開くアカウント |
| 上に加えて `prod` の KMS | **2 段階認証は、この場面で何も守らない。** ローカルで推測する者は、ログインをしない。シードが読めるので、生きているアカウントにもログインできる | 同上 |
| Aurora ＋ `log-archive` ＋ 記録 | 誰が、いつ、どのネットワークから、どの項目の ID を使ったかのすべて | 中身と名前 |
| **保存されたものすべて**（端末を除く） | 上のすべて。加えて、これから配るクライアントと応答も操れる立場になる | 更新も応答も受け取っていない端末の、推測できない強さの保管庫だけ。**動いているサーバーと配布まで取られたら、保存の保護の話ではなくなる** |

弱い 1 人が当たると、組織へ広がる方法がある。

```mermaid
flowchart TB
    db["Aurora のコピー"] --> guess
    seed["開いたシード"] --> guess["ローカルでの推測<br/>Argon2id"]
    guess -->|"弱いマスターパスワード"| ak["その人の AK"]
    ak --> pv["個人の保管庫"]
    ak --> sk["その人の秘密鍵"]
    sk --> ck["開けるコレクションの鍵"]
    sk -->|"回復の管理者なら"| rk["組織の回復の鍵"]
    rk --> allc["組織のすべてのコレクション"]
```

- 回復の管理者を 2 人以上置く（[ADR-0036](../../decisions/0036-organization-recovery-flow-and-key.md)）と、この経路の入口も 2 つ以上になる。だから管理者には、方針で長いマスターパスワードかパスキーを求める意味が大きい。
- 鍵を替えても、盗まれたコピーには効かない。サイトのパスワードを変えることだけが効く。変えるのは、`account_rekey` の後にする（[vault-store-breach.md](../../runbooks/vault-store-breach.md) の対処 5）。

## 5. 端末を盗まれた時

| 状態 | 読まれるもの | 対策 |
| --- | --- | --- |
| Web を閉じた PC | 未送信の列（暗号文）だけ。`local_wrap` がないので推測の材料もない | クッキーが残っていれば、期限までの間、暗号文と「読める」列を取れる |
| 施錠した拡張 | 名簿、項目の数。暗号文 | **マスターパスワードの推測をローカルで始められる。** シードも回数の上限も関わらない。Argon2id の速さだけが守る |
| 施錠したスマートフォン | OS の保護が先にある。破れても暗号文 | `local_wrap` は OS の鍵でもラップする。生体と端末のパスコードの回数は OS が守る |
| 解錠した端末、マルウェア | **すべて** | なし |
| 書き出したファイル | 暗号化したものは、ローカルで推測できる。平文のものはすべて | 書き出しのパスワードの強さ |
