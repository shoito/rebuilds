# Data model: ほかの置き場と、盗まれた時に渡るもの

`prod` の Aurora の外にある置き場と、置き場ごとに「盗んだ者が何を得るか」。`login-keyservice` は [login-keyservice.md](login-keyservice.md)、`narrowing_journal` は [operations.md](operations.md) の 3 節、端末は [device-stores.md](device-stores.md)。

**この文書の「開かない」は、設計どおりに作れた時の見込みである。独立した暗号のレビューは、まだ 1 度も行っていない**（[crypto-core.md](../crypto-core.md) の 7.1 節）。守りの正本は [ADR-0002](../../decisions/0002-key-hierarchy-and-server-knowledge.md) の攻撃者の表で、食い違えばそちらが正である。

## 1. 置き場の地図

```mermaid
flowchart LR
    subgraph prod["prod"]
        aurora[("Aurora")]
        kms["KMS と Secrets"]
        logs["アプリの記録、WAF の記録"]
    end
    subgraph keys["login-keys"]
        seed["包んだ種"]
    end
    subgraph bak["backup"]
        snap["日次の写し 14 日"]
    end
    subgraph arc["log-archive"]
        audit["監査のセグメント<br/>運用者の操作"]
    end
    subgraph wat["watch"]
        tel["計測の件数、照合の結果"]
    end
    subgraph rel["client-release"]
        rlog["公開の記録、署名の鍵"]
    end
    ddb["narrowing_journal"]
    ledger["security<br/>案件・権限・弱点の台帳"]

    aurora -->|"1 日 1 回"| snap
    aurora -->|"5 分ごと"| audit
    aurora -->|"狭める操作"| ddb
```

## 2. 置き場の目録

| 置き場 | アカウント | 書く者 | 中身と形 | 保持 | S1 の量 |
| --- | --- | --- | --- | --- | --- |
| Aurora の時点の復元 | `prod` | 自動 | DB の全部 | 14 日 | — |
| 日次の写し（東京、大阪） | `backup` | 自動。`prod` は消せない | DB の全部。`backup` の KMS の鍵 | 14 日。早く消せない | 1 日に DB 1 つ分。差分の大きさは PoC で測る |
| 監査のセグメント | `log-archive` | `worker`（置くだけ） | 5 分ごと（1,000 件で早く閉じる）の行の列、前のハッシュ。S3 Object Lock | 既定 1 年、最長 7 年（P10） | 1 年で約 164 GB（圧縮の前） |
| 運用者の操作、CloudTrail | `log-archive` | 自動 | 誰が何の権限を使ったか | 1 年（仮） | — |
| アプリの記録 | `prod` | Collector | 許可の一覧の項目だけ。人は月ごとの印（`account_ref`） | 30 日 | — |
| トレース | `prod` | Collector | 同上。5% | 7 日 | — |
| WAF の記録 | `prod` | 自動 | **IP の全部**と、要求の行 | 7 日 | — |
| 記録の印の鍵（`log_ref_keys`） | `prod` の Secrets Manager | 自動 | 月ごとの HMAC の鍵 | その月の最後の記録が消えるまで | 2〜3 個 |
| `telemetry_daily` | `watch` | 計測の受け口 | 日、クライアント、バージョン、OS、指標、件数。**アカウントも項目の ID もない** | 400 日 | 1 日数万行の見込み |
| 照合の結果、心拍 | `watch` | `watch` | 配布物のハッシュ、鎖の検証 | 400 日（仮） | — |
| `client_releases` | `client-release` | 署名の関門 | `release_id`、対象、バージョン、`state`、`stage`、`started_at`、`log_seq` | 消さない | 1 年に数百行 |
| `release_log_entries` | `client-release`、公開の S3、Rekor | 署名の関門 | `seq`、`prev_hash`、`content`、`rekor_index`、署名。**公開するもの** | 消さない | 同上 |
| クライアントの配布物 | `client-release` | 署名の関門 | Web の画面のファイル、拡張、アプリ | 公開の間 | — |
| 署名の鍵、監査を固定する鍵、サービスの資格 | KMS、Secrets Manager | — | [security.md](../security.md) の表 KEY | 同表 | — |
| キュー（SQS） | `prod` | `worker` | ID だけ。メールの中身は `outbox` に置く | 4 日（仮） | — |
| `external_destinations`、`key_ledger` | コードと同じ場所 | PR | 台帳 | 履歴に残る | — |

次の 3 つの台帳は、`security` のアカウントに置く（2026-12-23 に決めた。DOC-081）。表、役割、鍵は 1 つずつ分け、変更はどれも `log-archive` の消せない保管へ写す。`data` の組は触れない。

| 台帳 | 列 | `prod` の DB に置かない理由 | 書ける人 |
| --- | --- | --- | --- |
| `authority_requests` | `case_id`、`received_at`、`requester`、`legal_basis`、`scope`、`decision`、`user_notice_decision`、`extracted_hash`、`closed_at` | 誰が求められたかを、DB の読み取りの権限を持つ人に見せない | 法務の役だけ。見てよい人と保持の長さは、法務の確認待ち（L4） |
| `privileged_access_grants` | `grant_id`、`operator_id`、`team`、`permission`、`case_ref`、`approved_by_1`、`approved_by_2`、`state`、`started_at`、`ended_at`、`rows_read`、`reviewed_by` | 権限の持ち主が、自分の記録を書き換えられないようにする | 権限を出す仕組みと、見直す人。権限を受けた本人は書けない |
| `vulnerability_reports` | `report_id`、`received_at`、`severity`、`attacker_row`、`fixed_in_release`、`published_at` | 直す前の弱点が、DB の写しから漏れないようにする | 暗号とセキュリティの担当だけ |

`support_cases` と `privileged_access_grants` は、案件の番号で結ぶ。

割り当ての管理者は `security` に入れるので、自分の権限の記録に触れる恐れが残る。`log-archive` の写しと照らして見つける。`log-archive` そのものは状態を更新できず、`watch` は見張りの独立を崩し、専用のアカウントは少人数で保つ物が増えるので、置き場にしなかった。

## 3. 1 つだけを盗まれた時

| 盗まれた置き場 | 読まれるもの | 開かないもの | その次に危ないこと |
| --- | --- | --- | --- |
| Aurora | 「読める」の列の全部：メールアドレス、端末の名前、最後の IP、組織の名前と名簿、誰がどのコレクションを開けるか、項目の数と時刻と大きさの段、契約と請求先、方針 | 項目の中身と名前。`export_key`。2 段階のログインの種（KMS の封） | **組織とその管理者の一覧がそろう。** 名指しの偽のメールに使われる。後で種が漏れると、この写しのまま推測が始まる |
| `backup` の写し | 同上。14 日前までに消した人と、替える前の包みも | 同上 | 替えたマスターパスワードの、替える前の登録の記録も入っている |
| 封じた保管庫（Aurora の中） | 今の保管庫と同じ | 今の保管庫と同じ強さ | **前のマスターパスワードが弱ければ、そちらから開く。** 作り直しで強くしても、90 日は前の弱さが残る |
| `login-keys` の包んだ種 | 何も。KMS の復号の権限がなければ、ただの列 | 全部 | — |
| 開いた種（KMS の権限ごと） | 種と OPAQUE の秘密鍵 | 登録の記録がないので、推測を始められない | DB の写しが後で漏れれば推測が始まる。サーバーのふりもできる |
| `narrowing_journal` | 誰が抜けた・手段を替えたの ID と時刻 | ほかの全部 | — |
| `log-archive` | 組織ごとの、人と項目の ID と時刻、/24 のネットワーク。社員の働く時間が分かる | 名前と中身 | Aurora と合わせると、誰の行かが分かる |
| `security` の台帳 | 誰について開示を求められたか、運用者の権限の記録、直す前の弱点 | 利用者の中身 | 直す前の弱点が攻撃に使われる |
| `prod` の記録、WAF | IP、時刻、月ごとの印 | 誰かの名前。印の鍵が別なら結べない | — |
| `watch` | バージョンごとの件数 | 人の区別 | 書き換えられると、検知が止まる |
| `client-release` の署名の鍵 | 保存された中身は何も | — | **盗んだ物でなく、次に配る物が危ない。** 悪い更新を動かした利用者は全部を失う |
| KMS の権限（`prod`） | 単独では何も | 全部 | DB と合わせると、2 段階のログインの種と、送る前のコードが読める |

## 4. 組で盗まれた時

| 組 | 起きること | 残る守り |
| --- | --- | --- |
| Aurora ＋ `prod` の KMS | 上の Aurora の行に、2 段階のログインの種が加わる。マスターパスワードの推測は、まだ始まらない | 種の分離 |
| **Aurora（か写し）＋ 開いた種** | **マスターパスワードの推測が、手元で始まる。** 1 回ごとに Argon2id（64 MiB）を強いるが、回数の上限はない。弱いものから開き、その人の個人の保管庫と、開けるコレクションと、預けたサイトのパスキーと TOTP の種が全部読まれる。封じた保管庫も同じ | 推測できない強さのマスターパスワード。マスターパスワードを使わず、パスキーか回復コードだけで開くアカウント |
| 上に加えて `prod` の KMS | **2 段階のログインは、この場面で何も守らない。** 手元で推測する者は、ログインをしない。種が読めるので、生きているアカウントにもログインできる | 同上 |
| Aurora ＋ `log-archive` ＋ 記録 | 誰が、いつ、どのネットワークから、どの項目の ID を使ったかの全部 | 中身と名前 |
| **保存されたもの全部**（端末を除く） | 上の全部。加えて、これから配るクライアントと応答も操れる立場になる | 更新も応答も受け取っていない端末の、推測できない強さの保管庫だけ。**動いているサーバーと配布まで取られたら、保存の守りの話ではなくなる** |

弱い 1 人が当たると、組織へ広がる道がある。

```mermaid
flowchart TB
    db["Aurora の写し"] --> guess
    seed["開いた種"] --> guess["手元での推測<br/>Argon2id"]
    guess -->|"弱いマスターパスワード"| ak["その人の AK"]
    ak --> pv["個人の保管庫"]
    ak --> sk["その人の秘密鍵"]
    sk --> ck["開けるコレクションの鍵"]
    sk -->|"回復の管理者なら"| rk["組織の回復の鍵"]
    rk --> allc["組織の全部のコレクション"]
```

- 回復の管理者を 2 人以上置く（[ADR-0036](../../decisions/0036-organization-recovery-flow-and-key.md)）と、この道の入口も 2 つ以上になる。だから管理者には、方針で長いマスターパスワードかパスキーを求める意味が大きい。
- 鍵を替えても、盗まれた写しには効かない。サイトのパスワードを変えることだけが効く。変えるのは、`account_rekey` の後にする（[vault-store-breach.md](../../runbooks/vault-store-breach.md) の対処 5）。

## 5. 端末を盗まれた時

| 状態 | 読まれるもの | 守り |
| --- | --- | --- |
| Web を閉じた PC | 未送信の列（暗号文）だけ。`local_wrap` がないので推測の材料もない | クッキーが残っていれば、期限までの間、暗号文と「読める」列を取れる |
| 施錠した拡張 | 名簿、項目の数。暗号文 | **マスターパスワードの推測を、手元で始められる。** 種も回数の上限も関わらない。Argon2id の速さだけが守る |
| 施錠したスマートフォン | OS の保護が先にある。破れても暗号文 | `local_wrap` は OS の鍵でも包む。生体と端末のパスコードの回数は OS が守る |
| 解錠した端末、マルウェア | **全部** | なし |
| 書き出したファイル | 暗号化したものは、手元で推測できる。平文のものは全部 | 書き出しのパスワードの強さ |
