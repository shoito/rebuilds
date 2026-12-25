# Architecture: Gmail

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（7 節の 22 本。2026-10-10 にそろい、統合工程で食い違いを解いた）。データモデルの正本（表の一覧、ER 図、形式、不変条件）は [data-model.md](data-model.md) と [data-model/](data-model/)。品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/gmail/docs/primer/index.html#glossary)の用語集にある。

## 1. 全体構成

### 1.1 コンテキスト

```
 外部の MTA（他社のメールのサービス、組織のメールのサーバー、送信事業者）
      │ SMTP（25、STARTTLS）                                    ▲ SMTP（25、STARTTLS、MTA-STS）
      ▼                                                          │
┌──── 本システム（mx・smtp・imap・jmap・app.<brand>.<domain>）─────────────────────────────────────┐
│  受信の MX とスプール、送信者の認証、迷惑メールの選別、メールの保存（blob とメタデータ）、               │
│  ラベルとスレッド、検索、同期（JMAP・IMAP・プッシュ）、送信の MTA とレピュテーション、組織、保持と保留 │
└─────────────────────────────────────────────────────────────────────────────────┘
   ▲ Web・アプリ（JMAP、EventSource）  ▲ 第三者のアプリ（IMAP、SMTP の submission、OAuth）  │ 外向き
   │ SSO（SAML・OIDC）                  │                                                     ▼
 個人と組織の利用者、組織の管理者      既存のメールのアプリ                       APNs・FCM、DNS、外部のレピュテーションのデータ、
                                                                                    DMARC・TLS-RPT の報告の送信先
```

### 1.2 コンテナ

```mermaid
flowchart TB
    extmta["外部の MTA・MX"]
    clients["Web・アプリ・IMAP のクライアント"]
    apns["APNs・FCM"]
    edge["エッジ<br/>NLB（BYOIP の固定の IP）、CloudFront＋WAF"]
    mx["mx-edge"]
    pipe["inbound-pipeline<br/>（spam-scorer、content-scanner）"]
    access["jmap-api、imap-server・submission"]
    send["送信<br/>outbound-gate（spam-scorer）、mta-out"]
    ms["mailstore・blob-packer"]
    fanout["変更の配り<br/>relay（outbox）、search-indexer・search-node、<br/>push-gateway・push-notifier"]
    mgmt["accounts・admin-api"]
    spool[("S3 spool＋SQS")]
    blobs[("S3 blobs")]
    aurora[("Aurora<br/>メールボックスのシャード、directory")]
    osaka[("大阪：副 MX、S3 のコピー、<br/>Aurora Global Database")]

    extmta --> edge
    edge --> mx
    mx --> spool
    spool --> pipe
    pipe --> ms
    ms --> blobs
    ms --> aurora
    aurora --> fanout
    fanout --> clients
    fanout --> apns
    clients --> edge
    edge --> access
    access --> ms
    access --> fanout
    access --> send
    send --> ms
    send --> extmta
    mx --> aurora
    pipe --> aurora
    mgmt --> aurora
    blobs -.-> osaka
    aurora -.-> osaka
```

すべてのコンテナと呼び出しの図は [infrastructure.md](infrastructure.md) の 16 節にある。

| コンテナ | 責務 |
| --- | --- |
| `mx-edge` | 受信の SMTP（25）。接続のレピュテーションとレート制限、EHLO・STARTTLS、MAIL FROM の SPF の評価の開始、RCPT TO の宛先と容量の確認、DATA の終わりの同期的な検査（DKIM・DMARC・ARC、既知のマルウェアのハッシュ、確信の高い規則）、スプールへの確定後の 250（[ADR-0002](../decisions/0002-accept-then-filter.md)） |
| S3 spool・SQS | 受け付けた生のメッセージ（S3）と、配送の依頼（SQS。接続の層で `inbound-delivery` と `inbound-delivery-low` に分ける）。250 の前に両方を確定する。掃除ジョブが、依頼の欠けたスプールを拾い直す（[ADR-0011](../decisions/0011-spool-commit-and-sweeper.md)） |
| `inbound-pipeline` | MIME の解析、選別の判定（`spam-scorer`・`content-scanner`）、受け手ごとの組織の規則・利用者のフィルター・転送・不在通知、`mailstore` への配送。`(spool_id, account_id)` で冪等 |
| `spam-scorer` | 規則、送信元のレピュテーション（IP、ドメイン、認証済みの識別子）、内容の分類器の推論。受信と送信の両方で使う（[ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)） |
| `content-scanner` | 添付の静的な検査（署名とハッシュ、入れ子の書庫、マクロ、実行形式）と URL の取り出しとレピュテーション。ネットワークを持たない隔離したタスク |
| `mailstore` | メールボックスの状態の唯一の書き手。配送、ラベル、既読、スレッド、削除、容量。`modseq` を進め、change log と outbox を同じトランザクションで書く。blob の書き込みと読み出し（[ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md)、[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)） |
| `blob-packer` | 1 日を過ぎた小さな blob を、パックのオブジェクトに詰め直す。生きている割合の低いパックをコンパクション、参照 0 の blob を消す |
| `search-indexer`・`search-node` | outbox からメッセージを読み、アカウントごとの索引のセグメントを作って S3 に置く。`search-node` はアカウントの範囲を受け持ち、NVMe にキャッシュして検索する（[ADR-0009](../decisions/0009-search-index-design.md)） |
| `jmap-api` | Web とアプリの API（JMAP の Core と Mail に本システムの拡張）。読み出しは `mailstore` と `search-node`、変更は `mailstore`、送信は `outbound-gate` へ |
| `push-gateway`・`push-notifier` | EventSource・WebSocket で接続中のクライアントへ状態の変化を送る。モバイルへ APNs・FCM で送る（中身は既定で持たない。法務の L3） |
| `imap-server`・`submission` | IMAP4rev2（993、CONDSTORE・QRESYNC、IDLE、OAuth）と SMTP の submission（465・587）。どちらも `mailstore`・`outbound-gate` の利用者 |
| `outbound-gate` | 送信を取り消せる時間と予約送信の解放、アカウントの送信上限、送信の内容の選別、乗っ取りの疑いでの保留、DKIM の署名、IP プールの選択。中の宛先は `mailstore` に直接配る |
| `mta-out` | 宛先のドメインごとの待ち行列と接続、MX の解決、MTA-STS、速さの調整（相手の 421・451 で絞る）、再試行とバックオフ（最大 5 日）、DSN。BYOIP の IP を持つ EC2 で動く |
| `accounts`・`admin-api` | アカウント、サインイン、セッション、OAuth の認可サーバー、組織、ドメイン、アドレス、グループ、配送の規則、保持と保留、eDiscovery、監査ログ |
| Aurora（directory） | アカウント、組織、ドメイン、アドレスの解決、規則、OAuth のクライアント。リージョンで 1 つ。FORCE RLS |
| Aurora（メールボックスのシャード） | メッセージ、ラベルの所属、スレッド、change log、IMAP の UID、下書き、送信の依頼。アカウントで分けた複数のクラスタ。FORCE RLS（[ADR-0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md)） |
| S3 | スプール、blob とパック、索引のセグメント、報告。SSE-KMS と blob ごとの鍵。大阪へ CRR |
| Valkey | 接続と送信元のレピュテーションのカウント、宛先の確認のキャッシュ、レート制限、セッション。失ってよい |

原則は 6 つ。

- **確定してから 250。** 受信も送信も、耐久の置き場所（S3 と SQS、Aurora）に確定してから「受け付けた」と返す。受け付けた後は、配送か DSN のどちらかで必ず終わらせる（[ADR-0002](../decisions/0002-accept-then-filter.md)）。
- **SMTP の時点では安く確かなものだけ拒否する。** 中身を深く見る判定は受け付けた後に行い、迷惑メールフォルダーか隔離に入れる。受け付けた後に送り返さない（[ADR-0002](../decisions/0002-accept-then-filter.md)）。
- **中身は blob、状態はメタデータ。** 生のメッセージは不変の blob（S3）に置き、ラベル・既読・スレッドはメタデータ（Aurora）に置く。状態変更は blob に触れない（[ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md)）。
- **状態の書き手は 1 つ、変更は記録に。** メールボックスの変更は `mailstore` だけが書き、`modseq` と change log を同じトランザクションで残す。JMAP・IMAP・プッシュ・検索は、change log から追いつく（[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)）。
- **アカウントで分ける。** メールボックスのシャード、索引、キャッシュのキーは `account_id` を先頭に持つ。シャードはアカウントの単位で動かす（[ADR-0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md)）。
- **機械だけが中身を見る。** 選別・索引・スレッド化は機械で行い、人の目に中身を出す経路を作らない。学習には特徴と同意のある報告だけを使う（[ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)）。

### 1.3 主要な流れ

**A. 外部からメールを受け取り、受信箱に出す**

1. 送り手の MTA が `mx1.<brand>.<domain>`（東京、優先度 10。大阪の副 MX は `mx2`、優先度 20）へ接続する。`mx-edge` は、接続元の IP のレピュテーション（Valkey のカウントと、レピュテーションのサービスの値）と、IP・/24・ASN ごとの接続の速さを確認する。悪いレピュテーションは 554 で切り、レピュテーションの分からない IP の急な量は 421 で絞る。
2. EHLO、STARTTLS（TLS 1.2 以上）。MAIL FROM を受けたら SPF の評価を非同期で始める（RFC 7208、DNS の照会は 10 回まで）。
3. RCPT TO ごとに、アドレスを directory のキャッシュで解決する。ない宛先は 550 5.1.1、容量超過は 452 4.2.2、停止したアカウントは 550 5.2.1。1 つのトランザクションの宛先は 100 まで。
4. DATA を受ける（SIZE は 50 MiB）。終わりに同期的な検査（予算 10 秒）：DKIM の署名の検証、DMARC の評価（`p=reject` でアライメントがなければ 550 5.7.26 の候補）、ARC の検査、既知のマルウェアのハッシュ、確信の高い規則。ここで拒否するものは、送り手に 5xx を返し、バックスキャッターを作らない。
5. 生のメッセージと、エンベロープ（MAIL FROM、宛先）、接続の情報、認証結果を S3 のスプールに置き、SQS に配送の依頼を載せる（レピュテーションの分からない・疑わしい層の接続は `inbound-delivery-low` へ）。両方が確定したら `250 2.0.0 OK <spool_id>`。どちらかが失敗したら 451 4.3.0（[ADR-0002](../decisions/0002-accept-then-filter.md)）。
6. `inbound-pipeline` が依頼を受け、MIME を解析し、`spam-scorer`・`content-scanner` に判定を求める。判定は「受信箱」「迷惑メール」「隔離（組織）」「マルウェアとして添付を止める」のどれか。
7. 受け手ごとに、組織の配送規則、利用者のフィルター、転送、不在通知を適用し、`mailstore.deliver(spool_id, account_id, verdict, labels)` を呼ぶ。`mailstore` は blob を書き（同じ配送の受け手の間で 1 つ）、メタデータ・ラベル・スレッド・`modseq`・change log・outbox を受け手のシャードの 1 つのトランザクションで書く。`(spool_id, account_id)` がすでにあれば何もしない。
8. relay が outbox を読み、`push-gateway`（接続中のクライアントと IMAP の IDLE）、`push-notifier`（モバイル）、`search-indexer` へ流す。

**B. 利用者が送る**

1. クライアントが JMAP で下書きを保存し（`Email/set`）、送信を依頼する（`EmailSubmission/set`）。`mailstore` は送信の依頼を `release_at`（今＋送信を取り消せる時間、または予約の時刻）で保存し、受け付けを返す。この時点でメッセージは「送信済み」のラベルを持たない。
2. ウィンドウ内の取り消しは、依頼を消して下書きに戻す。
3. `release_at` で `outbound-gate` が依頼を取り、アカウントの送信上限、送信の内容の選別（`spam-scorer` の送信側の判定）、乗っ取りの疑いを確認する。疑いがあれば保留にして本人に通知する。
4. 通れば、DKIM で署名し（本システムのドメインか組織のドメインの鍵）、送信済みのラベルを付ける。本システム内の宛先は `mailstore` に直接配る（同じ blob）。外部の宛先は、宛先のドメインごとの配送の依頼にして `mta-out` の待ち行列に載せる。
5. `mta-out` は MX を解決し、MTA-STS の方針を確認し（`enforce` なら証明書の検証が通らなければ送らない）、ドメインごとの接続と速さで送る。4xx はバックオフして再試行し（最大 5 日）、5xx か期限切れで DSN を作って送り手の受信箱に配る。

**C. 状態の変化をクライアントへ届ける**

1. どの変更も、`mailstore` がアカウントの `modseq` を 1 つ進め、change log に（`modseq`、種類、メッセージ・スレッド・ラベルの ID）を書く。
2. `push-gateway` は、アカウントの接続中のクライアントへ JMAP の `StateChange` を、IMAP の IDLE のセッションへ通知を送る。中身は送らない。
3. クライアントは `Email/changes`（JMAP）か `QRESYNC`・`CHANGEDSINCE`（IMAP）で、ローカルの状態からの差分を取る。change log の保持（既定 30 日）より古い状態からは、全体の取り直しを求める（[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)）。

**D. 検索する**

1. `jmap-api` が検索の文字列（`from:sato has:attachment 請求書 before:2026/09/01`）を検索の IR に変換する。同じ IR を、利用者のフィルターの評価にも使う。
2. アカウントを受け持つ `search-node` が、本文の語（日本語は 2-gram、英語は語）で候補を絞り、変わらない属性（差出人、日付、大きさ、添付の有無、添付の名前）を doc values で判定する。
3. 変わる状態（ラベル、既読、スター）は、change log から追う、アカウントごとの状態のビットマップで判定する。日付の新しい順に ID を返し、`jmap-api` が `mailstore` から中身を取る（[ADR-0009](../decisions/0009-search-index-design.md)）。

**E. 利用者が迷惑メールを報告する**

1. 利用者が「迷惑メールを報告」を押すと、`mailstore` がラベルを迷惑メールへ変え、報告のイベントを outbox に書く。
2. レピュテーションのサービスは、送信元の IP、認証済みのドメイン、URL のドメイン、中身の指紋（ハッシュ）を特徴として数える。中身そのものは使わない。
3. 利用者が「サンプルを提出する」に同意したときだけ、そのメッセージのコピーを、報告のサンプルの置き場所（操作する人を限り、監査を残す）にコピーする（[ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)）。

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 送信者への要件 | 2024-02-01 から。全員に SPF か DKIM、PTR、TLS、迷惑メールの率 0.3% 未満。1 日 5,000 通超は SPF・DKIM・DMARC、From のアライメント、一括配信停止 | [Email sender guidelines](https://support.google.com/a/answer/81126) |
| 添付の大きさ | 個人は 25 MB | [Attachment size limits](https://support.google.com/mail/answer/6584) |
| 送信の上限 | 個人は 1 日 500 通・1 通の宛先 500。Workspace は 1 日 2,000 通、1 日の宛先 10,000、外部 3,000 | [Sending limits](https://support.google.com/mail/answer/22839)、[Workspace sending limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace) |
| 予約送信 | 100 通まで | [Schedule emails](https://support.google.com/mail/answer/9214606) |
| IMAP の量 | 1 日に読み出し 2,500 MB、書き込み 500 MB（Workspace） | [Gmail bandwidth limits](https://knowledge.workspace.google.com/admin/gmail/gmail-bandwidth-limits) |
| サインイン | アプリ パスワードを持つ（2 段階の確認のアカウント。組織のアカウントなどでは出ない）。2 段階の確認番号を SMS・電話で送れる。パスキーは使えるまで最大 7 日かかることがある | [App passwords](https://support.google.com/accounts/answer/185833)、[2-Step Verification](https://support.google.com/accounts/answer/185839)、[Passkeys](https://support.google.com/accounts/answer/13548313) |
| 容量 | 無料は 15 GB を Drive・Photos と共有。迷惑メールとゴミ箱も数える | [How storage works](https://support.google.com/googleone/answer/9312312) |
| 会話（スレッド） | 件名が変わると分かれる。100 通を超えると分かれる。自動通知は 1 週間の中でまとめることがある | [Group emails into conversations](https://support.google.com/mail/answer/5900) |
| ラベル | フォルダーと違い、本人にだけ見える | [Create labels](https://support.google.com/mail/answer/118708) |
| 検索の演算子 | `from:`、`has:attachment`、`before:`、`older_than:`、`label:`、`in:`、`is:`、`larger:`、`AROUND` など | [Search operators](https://support.google.com/mail/answer/7190) |
| 元に戻す送信 | 5・10・20・30 秒から選ぶ | [Undo sending](https://support.google.com/mail/answer/2819488) |
| 不在通知 | 同じ差出人へは原則 1 回、4 日後に再び。迷惑メールとメーリングリストには返さない | [Automatic replies](https://support.google.com/mail/answer/25922) |
| IMAP | 常に有効（個人、2025 年 1 月から）。同時接続 15。ラベルをメールボックスとして扱う独自の拡張 | [Add Gmail to another client](https://support.google.com/mail/answer/7126229)、[IMAP Extensions](https://developers.google.com/workspace/gmail/imap/imap-extensions) |
| BIMI | VMC か CMC、DMARC の `quarantine` か `reject` と `pct=100` | [Set up BIMI](https://knowledge.workspace.google.com/admin/security/set-up-bimi) |
| 機密モード | 期限、取り消し、転送の禁止、SMS の確認の番号。スクリーンショットは防げない | [Confidential mode](https://support.google.com/mail/answer/7674059) |
| 選別の質 | 迷惑メール・フィッシング・マルウェアの 99.9% 超を止める（2020 年の記事） | [Google Cloud Blog](https://cloud.google.com/blog/products/identity-security/protecting-against-cyber-threats-during-covid-19-and-beyond) |
| 内部の選別の仕組み、スレッド化の詳しい規則、受信の大きさの上限、保存形式、同期の内部の API、ゴミ箱の保持の日数、元に戻す送信の既定の秒数、SLA | 公式資料で確認できなかった（**未検証**） | — |

いずれも 2026-10-10 に確認。この設計は振る舞いを参考にするが、本家のコード・内部の形式は使わない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| クライアントの API | 独自の Web の API と REST の API。IMAP は独自の拡張（`X-GM-*`） | JMAP（RFC 8620・8621）を Web・アプリ・第三者の API にする。IMAP は標準の拡張（OBJECTID、CONDSTORE・QRESYNC）だけ | 公開の標準で、ラベル（複数のメールボックスへの所属）とスレッドを表せる。独自の拡張の名前は使えない（リポジトリ共通の ADR-0006、[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)） |
| 容量 | 15 GB を他のサービスと共有 | 15 GB をメールだけで数える | 他のサービスを持たない |
| 機密モード | ある | MVP では持たない | スクリーンショットを防げず、誤った安心を与える。SMS の確認は法務の L3 |
| URL の書き換え | 書き換えるかは**未検証** | 本文の URL を書き換えない。開くときに Web とアプリでレピュテーションを確認する | 本文を変えると DKIM と転送が壊れ、通信の中身への介入が増える（法務の L1） |
| 予約送信の上限 | 100 通（[Schedule emails](https://support.google.com/mail/answer/9214606)。統合工程で公式資料で確認した） | 100 通、1 年先まで（JMAP の `maxDelayedSend` は 366 日） | 本家の値に寄せる。1 年は本システムの既定（[ADR-0049](../decisions/0049-timed-jobs-vacation-and-scheduled-send.md)） |
| IMAP の読み出しの量 | 1 日 2,500 MB（Workspace） | 1 時間 2.5 GB・1 日 20 GB（書き込みは 1 時間 1 GB） | 初回の同期（平均 2 GB、大きなアカウント 15 GB）を 1 日で終えられるようにする。暴走は 1 時間の上限で抑える。E17 の負荷試験後に見直す（[ADR-0059](../decisions/0059-api-rate-limits-and-third-party-push.md)） |
| 一括配信停止のボタン | ボタンを出す条件は**未検証** | `List-Unsubscribe-Post` があり、DKIM の署名がその欄を含んで通り、その DKIM のドメインが From に揃うときだけ出す | アライメントのない署名で、第三者の URL を利用者の代わりに叩かせない（[sender-authentication.md](sender-authentication.md) の 10 節。法務の L2 の (d)） |
| 送信の上限の数え方 | 本システム内の宛先を数えるかは**未検証** | 中の宛先も数える | 乗っ取られたアカウントの中への大量の送信もレピュテーションと負荷を壊す（[ADR-0021](../decisions/0021-sending-limits-and-compromised-account-detection.md)。E7 の spec で PM が確認する） |
| IMAP・submission の認証 | アプリ パスワードを持つ | アプリ パスワードを作らない。OAuth（`OAUTHBEARER`・`XOAUTH2`）と、入力の限られた機器の端末の認可フロー（RFC 8628）だけ | 長く使えるシークレットの値を作らず、失効と危険度の判定を適用する（[ADR-0055](../decisions/0055-sign-in-methods-sessions-and-protocol-auth.md)） |
| SMS・電話 | 2 段階の確認と回復に使える | 使わない（パスキー・セキュリティキー・TOTP・回復コード・回復のメール） | SIM の乗っ取りに弱い。SMS の事業者は法務の L3（[ADR-0055](../decisions/0055-sign-in-methods-sessions-and-protocol-auth.md)、[ADR-0056](../decisions/0056-sign-in-risk-and-account-recovery.md)） |
| パスキーが使えるまでの待ち | 最大 7 日かかることがある | 待ちを置かない | 登録時に本人確認を済ませる（[accounts-and-security.md](accounts-and-security.md) の 5.1 節） |
| プッシュ通知の中身 | 通知の中身の扱いは**未検証** | 差出人・件名を入れず、端末が取りに来て通知を作る | APNs・FCM は国外の事業者（法務の L3・L5。[ADR-0045](../decisions/0045-push-payload-without-content.md)） |
| 第三者のアプリの確認前の上限 | 上限はあるが、数は資料にない | 100 人 | 本システムの値（[ADR-0058](../decisions/0058-oauth-scopes-and-app-verification.md)） |
| データの所在 | 多くの国 | すべて日本（東京、DR は大阪） | 日本を最初の市場にする |
| 識別子 | 本家の名前を含む | `<brand>`・`<Brand>` | リポジトリ共通の ADR-0006 |

## 2. 規模の段階

| 段階 | アカウント | 受信（受け付け） | 受信の申し出（SMTP の時点の拒否を含む） | 送信 | 保存（物理） | メタデータ | 同時接続 | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 100 万（個人 80 万、組織 2,000・20 万人） | 6,000 万通/日（平均 700/秒、ピーク 2,500/秒） | 1.5 億通/日 | 300 万通/日（ピーク 150/秒）。外へ 200 万 | 1.5 PB（3 年後。論理 2 PB） | メッセージの行 270 億（メタデータ 約 78 TB、3 年後）、Aurora 8 シャードで始める | IMAP 20 万、Web のプッシュ 10 万、モバイルの端末 150 万 | 東京の 1 リージョン・3 AZ。大阪に副 MX、S3 のコピー、Aurora Global Database |
| S2 | 1,000 万 | 6 億通/日（ピーク 2.5 万/秒） | 15 億通/日 | 3,000 万通/日 | 15 PB | 2,700 億、80 シャード | IMAP 200 万、プッシュ 100 万 | 東京でシャードとプールを増やす。送信の IP プールを /24 の単位で増やす |
| S3 | 1 億 | 60 億通/日（ピーク 25 万/秒） | 150 億通/日 | 3 億通/日 | 150 PB | 2.7 兆、800 シャード | IMAP 2,000 万、プッシュ 1,000 万 | 複数のリージョン（アカウントをリージョンに固定）、セル構成 |

- 数値は本システムの想定。本家の利用者数、送受信の量は、公開資料で確認しなかった（**未検証**）。
- アカウントあたり 1 日 60 通の受け付け（迷惑メールフォルダーに入るものを含む）、申し出の 6 割を SMTP の時点で拒否すると見込んだ。送信は 1 日 3 通。
- 保存は、アカウントあたり平均 2 GB（3 年後）、1 通あたり平均 75 KB で、1 アカウント 2.7 万通。圧縮で文字の部分が 1/3 になり、添付（もとから圧縮済み）は変わらないとして、物理は論理の 0.75 倍。同じ配送の受け手の間の共有は、個人では 5%、組織では 20% の節約と見込む（`blob-pack-poc` で確認する）。
- メッセージの行は、データモデルの列から見積もって索引を含めて 1 行 約 2.3 KB。所属とスレッドの表を追加して、3 年後のメタデータは 約 78 TB（1 シャード 約 10 TB）になる（[data-model.md](data-model.md) の D-22。最初の見積もりの「1 行 600 バイトで 16 TB」を直した）。8 シャードで始めると、段階を上げる準備の基準（1 シャード 2.5 TB、[ADR-0065](../decisions/0065-stage-up-criteria-and-cells.md)）を 1 年目の後半に超える。シャード数と行を小さくする手段は未解決で、`mailbox-shard-poc` で測ってから決める（6 節の残る未解決事項）。
- 検索用索引は、文字の部分の 3 割（1 アカウント 100 MB）で S1 は 100 TB。直近 30 日に使ったアカウント（2 割）を NVMe に置く。
- 段階を上げる基準は infrastructure の領域、負荷と費用モデルは capacity の領域で決める。

### 2.1 費用モデル

アカウントあたり・月の原価を次の和で見る。単価は capacity の領域で、AWS の東京の公開の価格から入れる。

```
原価 = 受信（mx-edge の EC2、NLB、S3 のスプールの PUT、SQS、選別の CPU）
     ＋ 送信（outbound-gate、mta-out の EC2、BYOIP の IP の保持）
     ＋ 保存（S3 の blob とパック、PUT・GET のリクエスト、大阪へのレプリケーション、Aurora のシャード）
     ＋ 検索（索引の作成、S3 の索引、search-node の NVMe とメモリ）
     ＋ 同期（jmap-api、push、imap-server の接続）
     ＋ 管理プレーン（Aurora の directory、Valkey、Fargate）
```

- 最も大きいのは、保存（アカウントの容量に比例）と、受信の選別（申し出の量に比例し、迷惑メールが多いほど増える）と見込む。SMTP の時点で安く拒否すること（[ADR-0002](../decisions/0002-accept-then-filter.md)）と、小さな blob のパック（[ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md)）が、原価の制御の主な手段になる。
- S1 の仮の予算（本システムの想定）は、個人のアカウントあたり月 0.15 USD（容量 2 GB）。
- capacity の領域の見積もり（AWS の東京の公開の価格）は、削減の前で 1 年目 0.19 USD・3 年目 0.21 USD（±40%）で、予算を 3〜4 割超えた。統合工程で、下げる手段を数で比べ、推奨の既定案を A（S3 の PUT の削減）＋B（予約の割引）＋C（JMAP をエッジの外で受ける）にした（1 年目 約 0.135 USD、3 年目 約 0.156 USD）。その後のデータモデル工程で、メタデータを 16 TB から 約 78 TB に見直し、Aurora の保存（東京と大阪）が 1 年目 月 約 1.3 万 USD、3 年目 月 約 3.3 万 USD 増えた。削減の前は 1 年目 0.20・3 年目 0.24 USD、A＋B＋C の後は 1 年目 約 0.148 USD・3 年目 約 0.189 USD になる。**仮の決定で、PM の判断待ち**（行を小さくする手段の効果を `mailbox-shard-poc` で測り、`cost-baseline` の実績と合わせて予算を直すかを決める）。数は [capacity.md](capacity.md) の 8・8.1 節。

## 3. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 受信の遅れ | 250 から受信箱（クライアントに見える）まで p50 2 秒・p95 10 秒・p99 30 秒。迷惑メールフォルダーも同じ | [ADR-0002](../decisions/0002-accept-then-filter.md) |
| NFR-002 | 送信の遅れ | 送信の受け付けの応答 p99 500ms。ウィンドウ（元に戻す送信）の後、外部の MX への最初の試行まで p95 5 秒・p99 30 秒。本システム内の宛先の受信箱まで p95 5 秒 | outbound-smtp-and-reputation の領域 |
| NFR-003 | SMTP の応答 | 220 の挨拶 p99 100ms。DATA の終わりの 250 は、1 MiB まで p99 2 秒、50 MiB まで p99 10 秒 | inbound-smtp の領域 |
| NFR-004 | 耐久性 | 250・送信の受け付けの後の消失 0。AZ の障害で RPO 0。リージョン障害で、メタデータ RPO 1 分、blob とスプール RPO 15 分、受信の受け付けの再開 RTO 0（大阪の副 MX）、配送と閲覧の再開 RTO 1 時間 | [ADR-0002](../decisions/0002-accept-then-filter.md)、[ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md) |
| NFR-005 | 検索 | 10 万通までのアカウントで p95 300ms・p99 1 秒。新しいメールが検索に出るまで p95 10 秒・p99 60 秒 | [ADR-0009](../decisions/0009-search-index-design.md) |
| NFR-006 | 同期 | 変更から接続中のクライアント（JMAP、IMAP の IDLE）への通知 p95 2 秒・p99 5 秒。モバイルのプッシュの依頼（APNs・FCM への受け渡し）p95 5 秒。すべての変更を受けた後、どのクライアントの状態もサーバーと一致する | [ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md) |
| NFR-007 | 可用性 | MX の受け付け 月間 99.99%（大阪の副 MX を含む）。Web・JMAP・IMAP 月間 99.9%。送信の受け付け 月間 99.95% | 本家の SLA は公式資料で確認しなかった（**未検証**） |
| NFR-008 | 選別の捕捉 | 迷惑メールの捕捉の率 99.9% 以上、フィッシング 99.5% 以上（評価セット）。既知のマルウェアの添付の到達 0。受信箱に届いた迷惑メールへの利用者の報告率 0.05% 以下 | [ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)、[quality.md](../quality.md) |
| NFR-009 | 選別の誤り | 正規のメールの誤判定（迷惑メールフォルダー・隔離へ）0.05% 以下。本人がやりとりしたことのある相手からのメールでは 0.005% 以下 | 同上 |
| NFR-010 | 分離 | 他のアカウント・組織のメール（中身、件名、有無）が見えたイベント 0 件 | [ADR-0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md) |
| NFR-011 | 大きさと上限 | 送信 25 MiB（添付の合計、本家に合わせる）、受信 50 MiB（SMTP の SIZE）、容量の既定 15 GB、個人の送信 1 日 500 通・1 通の宛先 500、組織の送信は本家の Workspace の値 | intent.md の出典 |
| NFR-012 | 送信のレピュテーション | 共有の IP プールで、外部のフィードバックループの苦情率 0.1% 未満。主な公開のブロックリストへの掲載 月 0 時間を目標、掲載から 4 時間以内に原因の停止と解除の申請 | outbound-smtp-and-reputation の領域、[runbooks/](../runbooks/README.md) |
| NFR-013 | Web の表示 | 受信箱の最初の表示 p95 1.5 秒。スレッドを開く p95 500ms。操作（既読、アーカイブ、ラベル）の画面の反映 100ms 以内（楽観的更新） | web-client の領域 |
| NFR-014 | IMAP | `SELECT`（QRESYNC 付き）p99 1 秒（10 万通のメールボックス）。同時接続はアカウントあたり 15（本家に合わせる） | client-sync-and-protocols の領域 |
| NFR-015 | 消去 | 利用者の完全な削除・ゴミ箱の期限の後、保留のないメッセージを決めた期限内で読めなくする（暗号の鍵の破棄は 24 時間以内）。物理の消去期限は法務の L6 で決める | [ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md) |

## 4. 技術スタック

| 層 | 選定 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 管理プレーンの言語 | TypeScript（Hono＋Zod）：`jmap-api`、`push-*`、`accounts`、`admin-api`、`relay` | 他の題材と同じ（[ADR-0001](../decisions/0001-platform-and-stack.md)） | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| メールの面と保存の言語 | Rust（Tokio）：`mx-edge`、`inbound-pipeline`、`spam-scorer`、`content-scanner`、`outbound-gate`、`mta-out`、`imap-server`、`mailstore`、`blob-packer`、`search-*` | [ADR-0001](../decisions/0001-platform-and-stack.md)。共通の基盤からの外れ | Rust を持つ分、エージェントの eval に Rust のタスクを入れる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| SMTP・MIME | SMTP のステートマシン・待ち行列・配送は自前。コマンドの構文の層と MIME の解析は汎用ライブラリ（候補は PoC で選ぶ）を自前の上限の層でラップする | [ADR-0001](../decisions/0001-platform-and-stack.md) | — |
| 認証 | SPF・DKIM・DMARC・ARC の評価と署名は自前。暗号（RSA、Ed25519）と DNS の解決は汎用ライブラリ。DNSSEC を検証する再帰の解決は Route 53 Resolver | sender-authentication の領域 | — |
| 選別 | ルールエンジンとレピュテーションは自前。分類器の推論は ONNX Runtime（汎用実行系）。学習は Python（オフライン、隔離したアカウント）。マルウェア署名の検出は汎用エンジン（ClamAV の類）と YARA の形の規則 | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md) | — |
| 配送の待ち行列 | S3 のスプール＋SQS（標準。受信は層で 2 つ）。送信は SQS の遅延と再送 | 他の題材と同じ部品（[ADR-0002](../decisions/0002-accept-then-filter.md)、[ADR-0011](../decisions/0011-spool-commit-and-sweeper.md)） | — |
| メッセージの保存 | S3 の blob（zstd のフレーム、blob ごとのデータキー）と、パックのオブジェクト | [ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md) | — |
| メタデータ | Aurora PostgreSQL 18。directory は 1 つ、メールボックスはアカウントで分けたシャード。FORCE RLS と `SET LOCAL`、UUIDv7、outbox | [ADR-0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md) | — |
| 検索 | 自前の索引（アカウントごとのセグメント、2-gram と語、doc values、状態のビットマップ）。S3 と NVMe のキャッシュ | [ADR-0009](../decisions/0009-search-index-design.md) | — |
| 同期 | JMAP（Core・Mail・WebSocket・EventSource）、IMAP4rev2（CONDSTORE・QRESYNC・IDLE・OBJECTID・MOVE・SPECIAL-USE）、SMTP の submission（465・587）。認証は OAuth（`OAUTHBEARER`） | [ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md) | — |
| キャッシュ | ElastiCache Valkey | 他の題材と同じ。失ってよい部品 | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 非同期（管理プレーン） | transactional outbox → SNS・SQS | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 実行基盤 | 状態を持たない部品は ECS Fargate。固定の IP の必要な `mx-edge`・`mta-out` と、NVMe の必要な `search-node` は ECS の EC2 のキャパシティープロバイダー | [ADR-0001](../decisions/0001-platform-and-stack.md)。共通の基盤からの外れ | — |
| IP | 自社の IP の範囲を BYOIP で持ち込み、受信の MX と送信のプールに使う。IPv4 と IPv6、正引きと逆引きを揃える | [ADR-0001](../decisions/0001-platform-and-stack.md) | — |
| オブジェクトストレージ | S3（SSE-KMS とバケットキー、大阪への CRR と RTC） | [ADR-0003](../decisions/0003-message-storage-layout-and-dedupe.md) | — |
| IaC | Terraform | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 観測 | OpenTelemetry → CloudWatch・AMP・Managed Grafana。外形監視（監視用メールの送受） | observability の領域 | — |
| フラグ | AWS AppConfig | 他の題材と同じ | 管理プレーンは他の題材と同じツールで、エージェントと人が検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| Web | React（TypeScript）、JMAP のクライアントのライブラリは自前 | web-client の領域 | — |
| モバイル | iOS（Swift）・Android（Kotlin）。オフラインの DB と JMAP の同期の層を各 OS で持つ | mobile-and-push の領域 | — |
| テスト | `cargo test`・proptest・cargo-fuzz、Vitest・fast-check、自前の SMTP の相手のシミュレーター（`smtp-peer-sim`）、認証のテストベクトル、選別の評価の枠、同期の収束のモデル、Testcontainers（PostgreSQL 18、Valkey）、LocalStack（S3・SQS）、Playwright | [quality.md](../quality.md) | — |

## 5. 主な決定

どれも `accepted`。0001〜0009 は最初の設計の起票で、下の表に置く。0010〜0070 は領域の文書の工程で起票した（0035・0038・0042 は割り当ての範囲の空きで、使っていない）。各領域の ADR は 7 節の各文書の冒頭の表にあり、状態の一覧は [decisions/README.md](../decisions/README.md)。統合工程で、決定を覆した・具体にした ADR に日付入りの注記を追加した（[design-log.md](design-log.md) の「2026-10-10：統合」）。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 管理プレーンは共通の基盤（TypeScript・Hono、Aurora、Fargate）を引き継ぎ、MTA・選別・保存・検索・IMAP は Rust で書く。メールの送受信に SES を使わず、BYOIP の IP を持つ自前の MTA を EC2 で動かす。汎用部品は一覧の範囲で使う |
| [0002](../decisions/0002-accept-then-filter.md) | SMTP の時点では、接続のレピュテーション・宛先・容量・認証の失敗・既知のマルウェアのような安く確かなものだけを拒否する。中身の選別は、スプールと待ち行列に確定して 250 を返した後に行い、迷惑メールフォルダーか隔離に入れる。受け付けた後に迷惑メールを送り返さない。グレーリストは使わない |
| [0003](../decisions/0003-message-storage-layout-and-dedupe.md) | 生のメッセージを不変の blob として S3 に置き、状態はメタデータに置く。blob は同じ配送の受け手の間でだけ共有し、受け手ごとのヘッダーは別に持つ。zstd のフレームで圧縮し、blob ごとのデータキーで暗号化する。小さな blob は 1 日後にパックへ詰め直す。消去は鍵の破棄と参照のカウント（統合工程で、返すバイトを ADR-0032 の「配信形式」に読み替える注記を追加した） |
| [0004](../decisions/0004-labels-as-primary-mailbox-model.md) | メールボックスのモデルはラベルを正とする。メッセージは複数のラベルを持ち、受信箱・送信済み・下書き・迷惑メール・ゴミ箱もシステムのラベルにする。迷惑メールとゴミ箱は他のラベルと排他にする。フォルダーは表示方法で、IMAP ではラベルをメールボックスとして見せる |
| [0005](../decisions/0005-threading-algorithm.md) | スレッドはアカウントごとに作る。`References`・`In-Reply-To` の Message-ID のつながり（届いていない親を仮のノードにした素集合）と、正規化した件名の一致で合わせる。参照のないメールは同じ差出人・同じ件名・7 日以内に合わせる。100 通で新しいスレッドにする。統合はあるが、自動で分けない（統合工程で、統合で移るメッセージは JMAP で消して作り直す形にする注記を追加した。ADR-0034） |
| [0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md) | Web・アプリ・第三者の API は JMAP（RFC 8620・8621）に本システムの拡張を追加して使い、既存のアプリには IMAP4rev2（CONDSTORE・QRESYNC）を出す。独自の同期の API は作らない。両方を、アカウントごとの `modseq` と change log の上に作る（統合工程で、役 `all` の仮想のメールボックスと、FUTURERELEASE とサーバーが追加するウィンドウの注記を追加した。ADR-0041） |
| [0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md) | テナントは組織、個人のアカウントは 1 人の個人テナントとする。メールボックスの表はアカウントの単位で Aurora のシャードに置き、`tenant_id`・`account_id` で FORCE RLS にする。配送は受け手の文脈で書く。テナントをまたぐ経路は一覧にして専用ロールを通す（統合工程で、X4 に時刻のジョブを含め、X9・X10 を足した。ADR-0061） |
| [0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md) | 選別のパイプラインは、接続の情報・中身から作った特徴・中身そのものを分け、中身そのものは選別の処理の中だけで機械が読む。人が中身を見るのは同意のある報告だけ。学習は特徴と同意のある報告で行う。選別は利用者の同意の仕組みの上で既定で有効にし、範囲と変え方を示す（法務の L1 の結論で調整する） |
| [0009](../decisions/0009-search-index-design.md) | 検索用索引は自前で、アカウントごとの不変のセグメント（日本語は 2-gram、英語は語、NFKC と大文字小文字の畳み込み）を S3 に置き、`search-node` がアカウントの範囲を受け持って NVMe にキャッシュする。変わる状態（ラベル、既読）は索引に入れず、change log から追う状態のビットマップで判定する |

領域ごとの ADR は、7 節の番号の範囲で起票する。リポジトリ共通の決定（開発プロセス、ブランチモデル、本家の名前・接頭辞を使わない規則の [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md)、本家の実装を核に使わない規則の [ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

## 6. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **受け付けたメールの消失**：250 の後、配送前に、スプールの欠落・待ち行列の欠落・配送の誤りで消える。利用者は気づけず、送り手は届いたと思う。250 の前の確定、スプールの掃除、監視用メールの照合で抑える（[ADR-0002](../decisions/0002-accept-then-filter.md)）。
- **送信の IP のレピュテーションの崩れ**：乗っ取られたアカウント・迷惑な利用者の送信で、共有の IP が公開のブロックリストに載り、全員のメールが外部に届かなくなる。AWS の IP の範囲はもともとレピュテーションが低いと見込む（**未検証**）。BYOIP の自社の範囲、プールの分け方、送信の選別、アカウントの送信上限と保留で抑える（outbound-smtp-and-reputation の領域）。
- **選別の誤り**：正規のメール（取引先、本人確認、請求）を迷惑メールにすると、利用者は気づかず損をする。迷惑メールを受信箱に入れると、フィッシングの被害になる。評価セット、段階的なモデルのリリース方法、誤判定の報告の監視で抑える（[ADR-0008](../decisions/0008-spam-pipeline-boundary-and-secrecy.md)）。
- **通信の秘密**：選別・索引・送信の選別が、法務の結論で範囲や同意の形を変えることになる。同意の設定と範囲の限定を、最初から設定で切り替えられる形にする（法務の L1）。
- **壊れたメールと悪意のあるメール**：日本の旧来の文字コードの壊れたメール、巨大な入れ子、圧縮の爆弾、解析の誤りで、表示が崩れ、選別をすり抜け、処理が止まる。上限の層、ファジング、隔離したタスクで抑える（message-parsing-and-storage、attachment-and-url-scanning の領域）。
- **同期のずれ**：Web・アプリ・IMAP の状態がずれる。IMAP の UID と `modseq` の誤りは、既存のアプリにメールの重複や消失として見える。唯一の書き手と change log、収束のプロパティベーステストで抑える（[ADR-0006](../decisions/0006-sync-protocol-jmap-imap-and-modseq.md)）。
- **メタデータの量**：メッセージの行が S1 で 270 億になる。シャードの偏り（大きなアカウント、組織の共有の受信箱）と、シャードの移し替えが運用の負担になる（[ADR-0007](../decisions/0007-tenancy-accounts-orgs-and-rls.md)、`mailbox-shard-poc`）。
- **スレッドの乗っ取り**：攻撃者が既存のスレッドの Message-ID を `References` に入れ、フィッシングを本物の会話の中に表示する。件名の一致の条件と、認証失敗の表示で抑える（[ADR-0005](../decisions/0005-threading-algorithm.md)）。
- **アカウントの乗っ取り**：パスワードの使い回しとフィッシングで乗っ取られ、転送の規則を仕込まれ、メールを抜かれる。パスキー、危険度での確認、転送先の確認、規則変更の通知で抑える（accounts-and-security の領域）。
- **法令**：法務の確認待ちの事項がある（[intent.md](../intent.md) の「法務の確認待ち」の L1〜L10）。結論が出るまで、そこに挙げた Epic の spec を承認しない。

### 残る未解決事項（2026-10-10）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L10） | [intent.md](../intent.md) の「法務の確認待ち」。結論まで、そこに挙げた Story の spec を承認しない |
| スプールを 2 つのリージョンへ同期で確定するか（リージョンの喪失でも受け付けたメールを失わない。[ADR-0011](../decisions/0011-spool-commit-and-sweeper.md) の変更になる） | E17 の DR の訓練の後に、250 の遅れと費用を測って Dev と PM が決める |
| 費用の推奨の既定案（A＋B＋C）の採否、3 年目の予算（0.15 か 0.16 USD） | PM。`cost-baseline` の実績で数を置き換える |
| JMAP をエッジの外で受ける構成（C）の確認と、1.2 節の図の修正 | E8 の前に Dev と Ops |
| 配送の記録（`delivery_log`）の書き込みの費用（置き場所は受け手のシャードに決めた。D-1） | `mailbox-shard-poc` と E1 で Dev と Ops |
| メタデータの量（3 年後 約 78 TB、1 シャード 約 10 TB。D-22。capacity.md と 2 節は直した）に対するシャード数と行を小さくする手段 | E4 の前の `mailbox-shard-poc` で測り、Dev と Ops が減らす手段（抜粋を短く、プレフィックスとヘッダーの要約をまとめて縮める）とシャード数を決める。費用の差は PM へ |
| 受信と送信の 1 台あたりの量、BYOIP の手続き、ポート 25 の申請（**未検証**） | E2 の前の `mx-throughput-poc`、E1 の `ip-ranges-and-byoip` |
| MIME の解析のライブラリ、blob のパック、メールボックスのシャードの大きさ | E4 の前の `mime-parser-poc`・`blob-pack-poc`・`mailbox-shard-poc` |
| 内容の分類器の形、選別の寄与と閾値の値 | E6 の前の `spam-classifier-poc` と、E6 の中の評価セットとシャドー評価 |
| 日本語の索引（2-gram と形態素の併用） | E10 の前の `search-index-poc` |
| 送信の上限で中の宛先を数えること | E7 の spec で PM |
| IMAP の読み出しの上限（本家より緩い） | E17 の負荷試験後 |
| 予約の割引の率、大阪の S3 の単価、観測とネットワークの費用（**未検証**） | `cost-baseline` |
| 本家の振る舞いで未確認のもの（選別の仕組み、スレッド化の詳しい規則、受信の上限、ゴミ箱の日数、元に戻す送信の既定、SLA） | 公式資料で確認できなかった。本システムの値を使う |

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 7. 領域の文書

各領域の文書は 2026-10-10 にそろい、統合工程で食い違いを解いた。領域の担当は、下の表の番号の範囲内で ADR を採番する（範囲外に出るときは、この表を先に更新する）。持ち主は、どれも Dev が書き、下の「レビュー」の列のロールが確認する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [inbound-smtp.md](inbound-smtp.md) | MX の層、接続のレピュテーションとレート制限、一時的な制限、STARTTLS・MTA-STS・TLS-RPT、宛先の確認、DATA の終わりの同期的な検査、スプールと待ち行列、重複の抑え、大阪の副 MX、DSN の受け取り | [0010](../decisions/0010-inbound-connection-tiers-and-rate-limits.md)、[0011](../decisions/0011-spool-commit-and-sweeper.md)、[0012](../decisions/0012-inbound-tls-mta-sts-and-tls-rpt.md)、[0013](../decisions/0013-recipient-validation-and-transaction-splitting.md) | QA、Ops | E2 |
| [sender-authentication.md](sender-authentication.md) | SPF・DKIM・DMARC・ARC の検査、`Authentication-Results`、DKIM の署名と鍵のローテーション、ARC シール、DMARC の集計の報告の送受、BIMI の記録、送信者の要件（RFC 8058） | [0014](../decisions/0014-auth-evaluation-and-authentication-results.md)、[0015](../decisions/0015-dmarc-policy-and-organizational-domain.md)、[0016](../decisions/0016-dkim-signing-keys-and-rotation.md)、[0017](../decisions/0017-arc-sealing-trusted-sealers-and-dmarc-reports.md) | セキュリティ、QA | E3 |
| [outbound-smtp-and-reputation.md](outbound-smtp-and-reputation.md) | 投稿の受け付け、IP プールとウォームアップ、宛先のドメインごとの速さの調整、再試行とバックオフ、DSN の生成、フィードバックループ、ブロックリストの監視、アカウントの送信上限と乗っ取りの検知、SRS | [0018](../decisions/0018-outbound-ip-pools-and-warmup.md)、[0019](../decisions/0019-mta-out-queues-throttling-and-retries.md)、[0020](../decisions/0020-bounces-dsn-srs-and-feedback-loops.md)、[0021](../decisions/0021-sending-limits-and-compromised-account-detection.md) | Ops、セキュリティ | E7 |
| [spam-and-abuse-filtering.md](spam-and-abuse-filtering.md) | 多層パイプライン（規則、レピュテーション、分類器）、判定と理由コード、利用者の報告、隔離、組織の許可リスト・拒否リスト、学習とモデルのリリース方法、評価セット、脅威情報の共有（法務の L10） | [0022](../decisions/0022-verdict-score-composition-and-overrides.md)、[0023](../decisions/0023-reputation-store-and-report-weighting.md)、[0024](../decisions/0024-feedback-training-data-and-model-release.md)、[0025](../decisions/0025-org-quarantine-and-allow-block-lists.md) | QA、セキュリティ | E6 |
| [attachment-and-url-scanning.md](attachment-and-url-scanning.md) | 添付の静的な検査（署名、ハッシュ、入れ子の書庫、マクロ、実行形式）、隔離したタスク、URL の取り出しとレピュテーション、開くときの確認、外部画像の代理、動的な解析（MVP の後） | [0026](../decisions/0026-static-attachment-scanning-sandbox.md)、[0027](../decisions/0027-url-reputation-and-click-time-checks.md)、[0028](../decisions/0028-external-image-proxy.md) | セキュリティ | E6、E9 |
| [message-parsing-and-storage.md](message-parsing-and-storage.md) | RFC 5322・MIME の解析と上限、日本の旧来の文字コード、携帯の事業者のアドレス、blob とパックの形式、圧縮と暗号化、参照の数えと GC、容量、消去 | [0029](../decisions/0029-mime-parsing-limits-and-charsets.md)、[0030](../decisions/0030-blob-format-v1-and-envelope-keys.md)、[0031](../decisions/0031-blob-references-gc-and-quota.md)、[0032](../decisions/0032-served-view-edits.md) | QA、Ops | E4 |
| [mailbox-model-labels-and-threads.md](mailbox-model-labels-and-threads.md) | システムと利用者のラベル、排他の規則、アーカイブ、ミュート・スヌーズ、スレッド化の規則と件名の正規化、スレッドの合わせ、決定表 | [0033](../decisions/0033-label-operations-decision-table.md)、[0034](../decisions/0034-threading-implementation-and-merge.md) | QA | E5 |
| [search.md](search.md) | 検索の文法と IR、演算子、単語分割と正規化、セグメントの形式、`search-node` の受け持ち、状態のビットマップ、候補の表示、索引の作り直し | [0036](../decisions/0036-search-language-and-ir.md)、[0037](../decisions/0037-segment-format-and-query-execution.md) | QA、Ops | E10 |
| [client-sync-and-protocols.md](client-sync-and-protocols.md) | change log と `modseq`、JMAP の拡張（ラベル、スレッド、送信）、IMAP4rev2 の対応（UID、CONDSTORE・QRESYNC、特別なメールボックス）、submission、収束の性質 | [0039](../decisions/0039-change-log-states-and-jmap-changes.md)、[0040](../decisions/0040-imap-label-mailbox-mapping.md)、[0041](../decisions/0041-jmap-extensions-and-mailbox-mapping.md) | QA | E8、E11 |
| [web-client.md](web-client.md) | 画面の構成、オフラインと楽観的更新、作成と下書き、元に戻す送信、HTML メールの安全な描画、配信停止のボタン、画面の計測（法務の L8） | [0043](../decisions/0043-web-offline-cache-and-optimistic-updates.md)、[0044](../decisions/0044-safe-html-rendering.md) | QA、セキュリティ | E9 |
| [mobile-and-push.md](mobile-and-push.md) | iOS・Android のオフラインの DB と同期、プッシュの経路と中身（法務の L3）、通知のまとめ、端末の管理 | [0045](../decisions/0045-push-payload-without-content.md)、[0046](../decisions/0046-mobile-offline-scope-and-device-management.md) | QA、Ops | E8、E16 |
| [filters-forwarding-and-automation.md](filters-forwarding-and-automation.md) | フィルターの条件（検索の IR）と動作、確認付きの転送、SRS と ARC、不在通知、予約送信、元に戻す送信、スヌーズ | [0047](../decisions/0047-user-filter-evaluation.md)、[0048](../decisions/0048-verified-forwarding.md)、[0049](../decisions/0049-timed-jobs-vacation-and-scheduled-send.md) | QA | E12 |
| [organizations-domains-and-routing.md](organizations-domains-and-routing.md) | 組織と組織単位、独自ドメインの確認、DNS の案内、別名とグループ、配送の規則（分けた配送、送信のゲートウェイ、全受け）、管理の役割、SSO | [0050](../decisions/0050-custom-domain-verification-and-dns-checks.md)、[0051](../decisions/0051-address-groups-expansion-and-loop-prevention.md)、[0052](../decisions/0052-org-routing-rules-evaluation.md) | セキュリティ、PM | E14 |
| [retention-and-ediscovery.md](retention-and-ediscovery.md) | 保持の規則、保留、横断の検索と書き出し、担当の役割と監査、退職者のメールの扱い、捜査機関への対応の枠（法務の L4） | [0053](../decisions/0053-retention-rules-holds-and-preservation.md)、[0054](../decisions/0054-ediscovery-matters-search-export-and-audit.md) | セキュリティ、PM | E15 |
| [accounts-and-security.md](accounts-and-security.md) | アカウントの作成、サインイン（パスキー、2 段階）、危険度での確認、セッション、回復、乗っ取りの検知と対応、第三者のアプリの OAuth と同意、活動の表示 | [0055](../decisions/0055-sign-in-methods-sessions-and-protocol-auth.md)、[0056](../decisions/0056-sign-in-risk-and-account-recovery.md)、[0057](../decisions/0057-account-takeover-response.md) | セキュリティ | E13 |
| [api-and-integrations.md](api-and-integrations.md) | 第三者向けの JMAP と IMAP の公開、OAuth のスコープ、レート制限、アプリの確認、公開の REST API（MVP の後） | [0058](../decisions/0058-oauth-scopes-and-app-verification.md)、[0059](../decisions/0059-api-rate-limits-and-third-party-push.md) | セキュリティ | E8、E11、E13 |
| [security.md](security.md) | 脅威モデル、暗号化と鍵（blob ごとの鍵、KMS）、運用者のアクセスの禁止と例外、報告のサンプルの置き場所、監査、開示請求（法務の L1・L4・L6） | [0060](../decisions/0060-key-hierarchy-and-crypto-erasure.md)、[0061](../decisions/0061-operator-access-cross-tenant-paths-and-audit.md)、[0062](../decisions/0062-generic-components-additions-and-supply-chain.md) | セキュリティ | E1、E13、E17 |
| [data-model.md](data-model.md) | データモデルの正本：規約（ID、テナントと RLS、X1〜X10、区分 C1〜C3、形式のバージョン、分割と保持、暗号化）、全体の ER 図、受信の流れ、横断的な不変条件。表の一覧と ER 図は [data-model/](data-model/) の 16 本（115 表、ER 図 17） | なし（各領域の ADR を参照する） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計工程ごとの「決定」の記録（経緯） | なし | — | — |
| [infrastructure.md](infrastructure.md) | AWS のアカウントとネットワーク、BYOIP と逆引き、ポート 25 の送信、EC2 のキャパシティー、シャードの配置と移し替え、DR（大阪の副 MX、切り替え）、段階を上げる基準 | [0063](../decisions/0063-network-byoip-ranges-and-egress.md)、[0064](../decisions/0064-storage-classes-and-region-replication.md)、[0065](../decisions/0065-stage-up-criteria-and-cells.md) | Ops | E1、E17 |
| [observability.md](observability.md) | SLI の計測、監視用メール（外部の監視用アカウントとの送受）、到達性の監視（ブロックリスト、外部の受信箱への届き方）、利用者の中身を含めない計測の規則 | [0066](../decisions/0066-sli-measurement-and-mail-canary.md)、[0067](../decisions/0067-content-free-telemetry-schema.md) | Ops | E1、E17 |
| [capacity.md](capacity.md) | 負荷モデル（受信の申し出、迷惑メールの割合、送信、同期、検索）、部品ごとの必要量、費用モデル、負荷試験 | [0068](../decisions/0068-capacity-model-and-headroom.md) | Ops | E17 |
| [delivery.md](delivery.md) | CI/CD、MTA の段階のデプロイ（接続の排出）、分類モデルの段階的なリリース方法（シャドー判定）、形式のバージョンの更新順序、モバイルの配布、フラグ、スキーマ変更 | [0069](../decisions/0069-mta-drain-and-shard-schema-waves.md)、[0070](../decisions/0070-format-versions-and-model-rollout.md) | QA、Ops | E1、E6、E17 |

- 0035・0038・0042 は範囲の空きで、使っていない。次に採番する ADR は 0071。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E17 が MVP（S1）。各 Epic の品質の重点と合否基準は [quality.md](../quality.md) の 5 節にある。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS・Terraform・CI、BYOIP とネットワーク、Aurora（directory とシャード）と RLS、S3・SQS、ECS（Fargate と EC2）、フラグ、観測と監視用メール、監査ログ、大阪の最小構成 |
| E2 | 受信の SMTP：`mx-edge`、接続のレピュテーション、宛先の確認、スプールと待ち行列、TLS と MTA-STS、副 MX |
| E3 | 送信者の認証：SPF・DKIM・DMARC・ARC の検査、DKIM の署名、DMARC の報告 |
| E4 | メールの保存：MIME の解析、blob とパック、`mailstore` の配送、容量、消去 |
| E5 | ラベルとスレッド |
| E6 | 迷惑メール・フィッシング・マルウェアの選別：規則、レピュテーション、分類器、添付と URL の検査、報告、隔離 |
| E7 | 送信の SMTP とレピュテーション：`outbound-gate`、`mta-out`、IP プール、DSN、フィードバックループ、乗っ取りの検知 |
| E8 | 同期の API（JMAP）とプッシュ |
| E9 | Web のクライアント |
| E10 | 検索 |
| E11 | IMAP と submission |
| E12 | フィルター・転送・自動化 |
| E13 | アカウントと安全（サインイン、乗っ取りの対応、OAuth のアプリ） |
| E14 | 組織（ドメイン、別名とグループ、配送の規則、管理の監査、SSO） |
| E15 | 保持と eDiscovery |
| E16 | モバイルアプリ |
| E17 | 本番の準備と GA の判定：負荷試験、到達性の試験、DR の訓練、外部のペンテスト |
| E18 以降（MVP の後） | POP3 と取り込み、S/MIME、添付の動的な解析、BIMI と送信の DANE、受信箱の分類、誤送信の対策、公開の REST API と送信者向けのレピュテーションの画面、海外のリージョン |
