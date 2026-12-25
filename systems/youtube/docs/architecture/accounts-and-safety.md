# Accounts and safety: YouTube

アカウントとチャンネル（1 つのアカウントに複数のチャンネル、ブランドのチャンネルと管理の役割）、認証と 2 要素、創作者のセッションの保護（セッションの盗み出し、ストリームキー）、年齢と見守りの体験（**法務の確認待ち：L3**）、創作者の確認の段、権利者の審査、違反の警告と strike とアカウントの状態、既知の違法なメディアに一致したときのアカウントの扱いを決める。

前提となる決定は次のとおり。

- テナントは 1 つ。チャンネルの管理の表は `channel_id` の FORCE RLS、本人だけの表は `owner_id` の FORCE RLS（[ADR-0009](../decisions/0009-single-tenant-and-playable.md)）
- 見える範囲は `playable()`（同じ ADR）。年齢・子ども向け・チャンネルの停止は `playable()` の入力
- ストリームキーの形式と保存（[ADR-0028](../decisions/0028-live-ingest-keys-backup-and-source-recording.md)）、配信停止（[ADR-0027](../decisions/0027-takedown-deny-list-within-60s.md)）
- 監査、保持、運用者のアクセス（[security.md](security.md)、[ADR-0063](../decisions/0063-operator-access-audit-retention-and-legal-hold.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0059](../decisions/0059-accounts-channels-and-roles.md) | アカウント（人）とチャンネル（公開の主体）を分け、1 つのアカウントは 50 までのチャンネルを持てる。チャンネルの権限は 7 つの役割（所有者、管理者、編集者、編集者（限定）、字幕の編集者、閲覧者、閲覧者（限定））の決定表 `can(actor, channel, action)` で決め、所有者は 1 人で移せない |
| [0060](../decisions/0060-authentication-2fa-and-creator-sessions.md) | 認証はパスキーを主にし、TOTP を代わりにする。SMS は回復だけ。登録者 1 万以上か収益化か配信の権限のあるチャンネルの所有者・管理者は 2 要素を必須にする。アクセストークン 15 分、リフレッシュトークンは回転と再利用の検出。重い操作は直近 10 分の 2 要素の再確認と、新しい端末から 24 時間の待ちを要する。回復と乗っ取りの疑いでセッションとストリームキーをすべて失効する |
| [0061](../decisions/0061-creator-tiers-strikes-and-account-standing.md) | 創作者の機能を 3 つの段（標準・中間・上級）に分け、中間は電話の確認、上級はチャンネルの履歴か身元の確認で開く。違反は最初は警告、その後は strike（90 日で失効、1 回目 7 日・2 回目 14 日の停止、90 日に 3 つで終了）にし、ガイドラインと著作権で別に数える。アカウントの状態は `account_standing` のステートマシンにし、効き目は `can()` と `playable()` に渡す |

## 1. 範囲

- 扱う：
  - アカウント、ログインの方式、2 要素、セッション、回復
  - チャンネル、ハンドル（一意の名前の規則は channels-subscriptions-and-notifications の領域）、役割と権限
  - 年齢の帯、年齢の確認状態、見守りのアカウント（枠だけ）
  - 創作者の確認の段（電話、チャンネルの履歴、身元）
  - 権利者の組織の審査
  - 違反の警告、strike、アカウントの状態、異議（アカウントの措置への）
  - 乗っ取りの検出と回復、ストリームキーの保護（アカウント側）
- 扱わない：
  - 動画・コメント・チャットの措置の判断（[comments-and-moderation.md](comments-and-moderation.md) の領域、[live-chat.md](live-chat.md)）
  - 著作権の削除の申出と反論の手続き（[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) の領域）
  - 登録と通知（[channels-subscriptions-and-notifications.md](channels-subscriptions-and-notifications.md) の領域）
  - 収益化の条件と支払いの本人確認（[monetization-and-payouts.md](monetization-and-payouts.md) の領域）
  - 鍵と監査の基盤（[security.md](security.md)）

## 2. 要件

| 要件 | 目標 | NFR・根拠 |
| --- | --- | --- |
| ログイン | ログインの API p99 500 ms（パスキーの確認を含む）。管理画面の月間 99.9% | NFR-010 |
| 役割の漏れ | 役割のない利用者が、チャンネルの未公開の動画・収益・分析・ストリームキーを読めない（0 件） | [quality.md](../quality.md) の 2.2.1 節 G、[ADR-0009](../decisions/0009-single-tenant-and-playable.md) |
| 乗っ取りの停止 | 所有者が「止める」を押してから、全セッションの失効・ストリームキーの失効・配信の切断まで 10 秒以内 | 本システムの値 |
| 措置の効き | アカウントの終了の決定から、チャンネルの全動画の新しい配信停止まで 60 秒以内 | NFR-014 |
| strike の正しさ | 90 日のウィンドウ・失効・停止の期間を決定表のとおりに適用する | 9 節 |
| 年齢 | 年齢制限の動画を、年齢の条件を満たさない閲覧者に出さない（0 件） | [quality.md](../quality.md) の 2.2.1 節 G |

## 3. 本家の仕様（確認したこと）

いずれも 2026-10-10 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| チャンネルの役割 | 所有者、管理者、編集者、編集者（限定）、字幕の編集者、閲覧者、閲覧者（限定）。所有者は所有を他の利用者に移せない。編集者はストリームキーを消せず再設定できない。閲覧者はストリームキーを見られない | [Manage channel permissions](https://support.google.com/youtube/answer/9481328) |
| 機能の段 | 標準（チャンネルを作る、ガイドラインの strike がない）、中間（電話の確認：15 分を超える動画、PC からのライブ、独自のサムネイル）、上級（十分なチャンネルの履歴か、身元・動画での確認：Content ID の異議、ライブの埋め込み、収益化の申し込み、説明のリンク、チャプター、チャンネルの追加など） | [Access features on YouTube](https://support.google.com/youtube/answer/9890437) |
| ガイドラインの strike | 最初の違反は通常は警告（任意の研修の後 90 日で失効）。1 回目の strike は 1 週間の投稿停止、同じ 90 日以内の 2 回目は 2 週間、3 回目はチャンネルの削除がありうる。各 strike は 90 日で失効。重い違反は警告なしで終了がある | [Community Guidelines strike basics](https://support.google.com/youtube/answer/2802032) |
| 著作権の strike | 90 日に 3 つで終了の対象。Copyright School を終えれば 90 日で失効。申立人の取り下げか反対通知で解ける。予約の削除の申出は 7 日以内に動画を消せば strike にならない | [Copyright strike basics](https://support.google.com/youtube/answer/2814000) |
| 見守りのアカウント | 13 歳未満（国による）の子どもに、保護者が内容の設定を選ぶ。設定の段階の名前と止まる機能はこのページになかった（**未検証**） | [Supervised experiences](https://support.google.com/youtube/answer/10314074) |
| 1 つのアカウントのチャンネルの数の上限、電話番号 1 つで確認できるチャンネルの数、異議の期限 | 公式資料で確認できなかった（**未検証**） | — |

- 本システムは本家の役割と段と strike の形に寄せる。本家に明記のない値（4.2 節の支払いの口座、4.3 節の所有者の不在、9.2 節の著作権の strike の停止の範囲）は、各節に「本システムの値」と書いた。

## 4. アカウントとチャンネル（ADR-0059）

### 4.1 形

```mermaid
flowchart LR
    A["アカウント（人）<br/>account_id、ログインの方式、年齢"] -->|1..50| M["チャンネルの役割<br/>channel_members"]
    M --> C1["チャンネル（個人）<br/>channel_id、ハンドル"]
    M --> C2["ブランドのチャンネル<br/>（企業・団体）"]
    B["別のアカウント（社員）"] -->|管理者・編集者| C2
    R["権利者の組織<br/>rights_owner_id"] -->|権利者の役割| A
```

- **アカウント**は人（ログインする主体）。本人だけの表（視聴履歴、登録、設定、通知）はアカウントに付く。
- **チャンネル**は公開の主体（動画、コメントの名前、ライブ、収益）。チャンネルには所有者がちょうど 1 人いる。アカウントは自分が所有者のチャンネルを 50 まで持てる（本システムの値。本家は**未検証**）。役割を持つチャンネルの数（他人のチャンネル）に上限は置かない。
- **ブランドのチャンネル**は、別のアカウントの社員に役割を配って運用する。チャンネルにパスワードはない（共有のアカウントを作らせない）。
- コメントとライブチャットは、アカウントではなく、選んだチャンネル名で書く（本家の仕様。名前の出方は [comments-and-moderation.md](comments-and-moderation.md) の領域）。
- **権利者**は別の主体（`rights_owners`）で、アカウントに権利者の役割（`ro_admin`・`ro_analyst`）を配る（[ADR-0009](../decisions/0009-single-tenant-and-playable.md) の権利者の RLS）。

### 4.2 役割と権限

`can(actor, channel, action)` は `packages/visibility` の隣の `packages/authz` の 1 か所に置き、Studio・管理の API・`live-ingest`（キーの発行）・`license-proxy`（所有者のプレビュー）はすべてこれを通す。RLS（`app.channel_ids`）は「役割を持つチャンネル」の境界で、役割ごとの細かい可否は `can()` が決める。

| 操作 | 所有者 | 管理者 | 編集者 | 編集者（限定） | 字幕の編集者 | 閲覧者 | 閲覧者（限定） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| チャンネルの削除 | ○（再確認） | — | — | — | — | — | — |
| 役割の付与・解除 | ○（再確認） | ○（再確認、所有者を除く） | — | — | — | — | — |
| チャンネル名・ハンドル | ○（再確認） | ○（再確認） | — | — | — | — | — |
| 動画のアップロード・公開 | ○ | ○ | ○ | ○ | — | — | — |
| 公開した動画の削除 | ○（再確認） | ○（再確認） | — | — | — | — | — |
| 下書きの削除 | ○ | ○ | ○ | ○ | — | — | — |
| ライブの管理（開始・終了・設定） | ○ | ○ | ○ | ○ | — | — | — |
| ストリームキーの表示 | ○（再確認） | ○（再確認） | ○（再確認） | ○（再確認） | — | — | — |
| ストリームキーの再発行・失効 | ○（再確認） | ○（再確認） | — | — | — | — | — |
| 字幕の追加・編集 | ○ | ○ | ○ | ○ | ○ | — | — |
| 分析 | ○ | ○ | ○ | ○ | — | ○ | ○ |
| 収益の数 | ○ | ○ | ○ | — | — | ○ | — |
| 支払いの口座・契約 | ○（再確認） | — | — | — | — | — | — |
| コメント・チャットのモデレーション | ○ | ○ | ○ | ○ | — | — | — |
| 照合の一致の異議 | ○ | ○ | ○ | ○ | — | — | — |

- 「再確認」は 5.3 節の直近 10 分の 2 要素。
- 支払いの口座と契約を所有者だけにするのは、収益の送信先の書き換えが乗っ取りの主な目的になるため（本家は管理者も広告の連携ができる。支払いの口座の扱いは本家で**未検証**）。

### 4.3 所有者の不在の扱い

- 所有者は移せない（本家に合わせる）。所有者のアカウントが削除・終了したチャンネルは、管理者がいれば「所有者なし」の状態で 90 日続け、その間に運用者のサポートの手続き（本人確認と組織の確認）で管理者の 1 人を所有者にできる（本システムの値。本家は**未検証**）。90 日後はチャンネルの削除経路へ。
- この扱いは本家と違う可能性がある。統合工程で [README.md](README.md) の 1.4 節に行を足した。

## 5. 認証とセッション（ADR-0060）

### 5.1 方式

| 方式 | 使い道 | 備考 |
| --- | --- | --- |
| パスキー（WebAuthn） | 主のログインと 2 要素の再確認 | [Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/)（2026-08-25 の W3C 勧告）。同期するパスキーと端末に縛るものの両方を受ける |
| メールとパスワード | ログイン（2 要素と組む） | パスワードは Argon2id、漏えいした一覧との照合 |
| 外部の IdP（OIDC） | ログイン | 主な OS とメールの事業者。2 要素は IdP の側に任せず、本システムの 2 要素の必須の条件は同じに適用する |
| TOTP | 2 要素 | シークレットは `kms-secrets` でラップする（[security.md](security.md) の 4.2 節） |
| SMS・音声の番号 | 回復と電話の確認（7 節）だけ | SIM の乗り換えの攻撃のため 2 要素に使わない |
| 回復コード | 回復 | 10 個、1 回だけ |

### 5.2 2 要素の必須の条件

次のどれかに当たるチャンネルの所有者と管理者は、2 要素（パスキーか TOTP）がないと Studio の重い操作ができない。当たってから 14 日の猶予の後に必須にする。

| 条件 | 理由 |
| --- | --- |
| 登録者 1 万以上 | 乗っ取りの価値が高い |
| 収益化している | 支払いの口座がある |
| ライブの権限（中間の段）を使ったことがある | ストリームキーの乗っ取り |
| 権利者の役割を持つ | 虚偽の申し立ての悪用（[security.md](security.md) の 3.6 節） |

### 5.3 セッション

| 項目 | 値 |
| --- | --- |
| アクセストークン | 15 分。不透明な値（サーバーで引く）。`api` は Valkey のキャッシュで引く |
| リフレッシュトークン | 30 日（使わなければ 14 日で切れる）。使うたびに回す。使用済みのトークンが再び届いたら、下の「更新の再送」に当たる場合を除き、再利用とみなしてその系列をすべて失効し、利用者に通知する |
| 端末に結び付け | アプリは OS の鍵の保管で作った鍵の署名を更新のリクエストに付ける。Web は cookie（`Secure`・`HttpOnly`・`SameSite=Lax`、`__Host-` の接頭辞） |
| 場所の急な変化 | 更新のリクエストの ASN・国が、その系列の直近と違い、かつ 2 時間で物理的に動けない距離なら、2 要素の再確認を求める |
| 再確認（step-up） | 重い操作（4.2 節の「再確認」）は直近 10 分の 2 要素 |
| 新しい端末の待ち | 新しい端末（その系列で初めての端末の鍵か cookie）から、支払いの口座、役割の付与、ストリームキーの表示、メールの変更は 24 時間できない。所有者に通知する（メールの変更は、前のアドレスにも。そこからも「止める」を押せる） |
| セッションの一覧 | 利用者は端末ごとのセッションを見て、個別に失効できる |

- **更新の再送**：使用済みのリフレッシュトークンが、同じ端末の鍵の署名付きでもう一度届き、次のトークンがまだ使われていない場合は、**最初と同じ応答**（次のリフレッシュトークンと、そのとき発行したアクセストークン）を返す。応答が通信の途中で失われると、アプリは前のトークンを再送するしかない。以前はこれを再利用とみなし、本人をログアウトさせていた。
  - **時間の制限は設けない。** 更新の直後にアプリが止まると、再送は何時間も後になる。署名には端末から取り出せない鍵が必要なので、トークンを複製しただけの人は応答を受け取れない。再送を受け付けるのは、次のトークンの期限までである。前のトークンの期限で打ち切ると、次のトークンがまだ有効なのに本人がログアウトする（同日、60 秒の制限をなくした）。
  - 次のトークンが使われた後に前のトークンが届いたら、これまでどおり取り消す。再送に対して別の新しいトークンは発行しない。発行すると系列が 2 本に分かれ、どちらかが不正に使われても検知できなくなる。
  - 判定は writer で行う。先に `sessions` の行を `FOR UPDATE` でロックし、終わっていないことを確認してから応答する。セッションを終える側も、先に同じ行を書く。どちらかがロックを取らないと、取り消しと同時に入れ替えたトークンが残る（ローカルの PostgreSQL 17 で確認した）。
  - 応答は、次のトークンの行に、前のトークンから導出した鍵で暗号化して保存する（`token_enc`）。鍵は保存しないので、DB の中身だけでは復号できない。次のトークンが使われたら消す。手順は Auth0 の題材の [authentication-flows.md](../../../auth0/docs/architecture/authentication-flows.md) の 7.2 節と同じである（時間の制限だけが違う）。
  - 再送が遅いと、応答に入っているアクセストークンの期限は切れている。応答は変えずに、残りの秒数だけをその都度計算して返す。切れていたら、アプリは続けてもう一度更新する。
  - アプリは、更新を同時に 1 つだけ行う。応答が届かなければ、同じトークンで再送する。待つのをやめたリクエストの応答は、後から届いても捨てる。端末の鍵の署名は、リクエストごとに作り直す。新しいトークンは、保存してから使う。
  - **端末の鍵の署名がない Web では、再送を受け付けるのは最初の使用から 60 秒以内に限る。** 制限がないと、cookie を複製した人が、何日も後に最新のトークンを受け取れてしまう。60 秒は再送しても延長しない。2 つのタブが同時に更新した時も、この範囲で同じ応答になる。
- **キャッシュ（`sess:`）の作り方と消し方**：キャッシュは 15 分生きる。終わったセッションのキャッシュが残ると、その間は止まらない。
  1. 鍵がない時だけ、自分の番号の「作りかけ」の印を 5 秒置く（`SET NX`）。置けなければ、`sessions` を引いて答え、キャッシュは作らない。
  2. writer から `sessions` を読む。reader は遅れていることがあるので、キャッシュを作る時には使わない。届いたアクセストークンは、`sessions.at_hash` と比べる。まだどのアカウントのものか分からないので、この読み出しは `identity` が行う（以前はハッシュを Valkey だけに持っていて、キャッシュが消えると確認しようがなかった）。
  3. 印がまだ自分のものなら、コピーに置き換える（Lua で比べて書く）。消えていたら、キャッシュを作らない。
  4. セッションを終える処理（ログアウト、端末ごとの失効、`locked`、再利用の検出）は、`sessions` と outbox の `sessions_revoked` を 1 つのトランザクションで書き、コミット後に鍵を消す。イベントを受けた処理が、もう一度消す。
- **コピーと合わないトークンも、拒否する前に `sessions` を確認する**。更新した直後は、コピーに前のトークンのハッシュが残っていることがある。コピーだけで拒否すると、受け取ったばかりのトークンが使えない。`sessions` と合えば、コピーを作り直す。
- **セッションを作る時は、同じトランザクションで、ロックと手段を見直す。** `accounts` の行を `FOR SHARE` で取り、`locked`・`recovering` でないことと、使った手段（パスキー、TOTP、外部の ID、メールアドレス）が今もこのアカウントのものであることを見てから、`sessions` と `refresh_tokens` に書く。ロックをかける側は、`accounts` の行を先に更新し、その後の文でセッションを終える。手段を確認した時に 1 回見るだけでは足りない。その後にロックがかかり、見直しが終わってロックが解けてから、セッションができることがある。
- セッションの盗み出し（マルウェアによる cookie の持ち出し）は、15 分のアクセストークンと更新の回転だけでは防げない。端末に結び付けた更新（アプリ）と、場所の急な変化の再確認と、重い操作の再確認と待ちの 3 つで被害を絞る。Web で cookie を端末の鍵に結び付ける仕組み（ブラウザの提供するもの）の採用は、ブラウザの対応を確認してから決める（**未検証**）。

> 2026-12-24 の注記：コピーの作り方と消し方の手順を追加した。前は、キャッシュがなければ `sessions` から作り直すとだけ書いていて、終わったセッションのキャッシュを誰が消すかがなかった。所有者が「止める」を押した後も、最長 15 分、止めたはずのセッションが使えた。鍵を 1 回消すだけでは、消す前に `sessions` を読んだリクエストが、古いコピーを書き戻した（使い捨てのモデルで確認した）。

### 5.4 回復と乗っ取り

```mermaid
stateDiagram-v2
    [*] --> normal
    normal --> suspected: 乗っ取りの疑い（再利用の検出、場所の急な変化の失敗の連続、重い操作の急増）
    normal --> recovering: 回復の手続き（回復コード、メール＋電話）
    suspected --> locked: 所有者の「止める」か自動判定
    recovering --> locked: 回復の開始
    locked --> safety_hold: 運用者の安全の保留（大きなチャンネル）
    locked --> normal: 下の 3 つの手順が終わり、ほかの止める理由もない
    safety_hold --> normal: 運用者が同じ手順を終え、ほかの止める理由もない
```

- **locked に入るとき**、同時に次を行う：全セッションとリフレッシュトークンの失効、所有するチャンネルと管理者のチャンネルのすべてのストリームキーの失効（配信の切断を含む）、支払いの口座変更の 7 日の凍結、パスワード再設定のリクエスト。
- **止める理由は、1 件ごとに別の行に持つ。** `account_locks` に、乗っ取り（`takeover`）と、10 節の件（`media_case`）を、1 件 1 行で書く。`accounts.state` は、閉じていない行が 1 つでもあれば `locked` になる。行を閉じられるのは、その理由を扱う手続きだけである。次の手順が閉じるのは `takeover` の行で、10 節の行は残る。
- **`locked` は、次の順に進めて、最後に解く。** 大きなチャンネルでは、`safety_hold` の中で運用者が同じ順に進める。
  1. **本人を確認する。** 使えるのは、知らない変更が始まった時（`account_locks.suspect_since`）より前からあるログイン手段か、身元の確認（7 節の事業者）だけ。手段は後からでも追加できるので、持っているだけでは本人の証拠にしない。
  2. **生きているものをすべて見せ、本人が「自分のもの」と言ったものだけを残す。** ログイン手段（パスキー、TOTP、外部の ID、メールアドレス、電話番号）、管理者と役割、支払いの口座、予約の公開、名前・ハンドル・説明のリンク、削除の依頼である。最近足されたものだけに絞らない。ログイン手段は、その場で使えたものだけを残す。残さなかったものは外し、支払いの口座は監査の記録にある前の口座へ戻す。回復コードは作り直す。
  3. **停止の行を閉じる。** 先に閉じると、見直しが終わるまでの間に、残っている手段でまた入られる。
- **物を追加する時も、見直す。** ログイン手段、役割、支払いの口座、予約の公開、削除の依頼を書くトランザクションは、`accounts` の行、使っているセッションの行の順に `FOR SHARE` で取り、セッションが生きていることを見てから書く。ロックがないことを見るだけでは、ロックが解けた後に届いた書き込みを通す。終わったセッションは生き返らないので、こちらを見る。
- **止まっている間は、後から動く作業も止める。** 支払い（25 日）、予約の公開（10 秒ごと）、30 日の猶予の後の削除は、1 件ごとに、動く直前に writer から所有者の `accounts.state` を読み、`locked`・`recovering` なら飛ばす。飛ばしたものは消さず、解けた後の作業が続ける。
- **この手順でも残るもの**：本人が気づくより、ずっと前から入っていた者は、手段だけでは見分けられない。疑いがあれば身元の確認で決める。すでに事業者へ依頼した送金は、本システムからは止められない。
- **安全の保留**（登録者 1 万以上）：公開・名前の変更・削除・配信・役割の変更を止める。運用者は監査の記録から前の状態（名前、ハンドル、説明のリンク、公開範囲、役割）を戻し、削除された動画を 30 日の猶予の中で戻す（[ADR-0013](../decisions/0013-original-retention-and-deletion-paths.md)）。保留は、元になった停止の行ごとに 1 つ持ち、1 つでも開いていれば続く。手順は `channel-takeover.md`（[security.md](security.md) の 14 節）。
- 回復の手続きで、電話番号を変えた直後の回復は 72 時間の待ちを置く（SIM の乗り換えの攻撃）。
- **計画外のリージョンの切り替えでは、直前の「止める」も失われる。** 直近 30 日に手段か口座を変えた所有者へもう一度通知し、72 時間の待ちは数え直す。支払いは 3 日待つ（[infrastructure.md](infrastructure.md) の 7.3 節）。

> 2026-12-24 の注記：前は、どの手段でもロックを解け、追加された手段・管理者・支払いの口座・予約の公開・削除の依頼が残った。支払いと予約の公開と削除ジョブはロックを見ていなかったので、本人が止めた後に、ほかの人の口座へ送られ、知らない動画が公開され、動画が消えた。また、`locked` は理由を 1 つしか表せず、10 節の件で止めたアカウントも、乗っ取りの回復の手続きで戻った（使い捨てのモデルで確認した）。

### 5.5 ストリームキーの保護（アカウント側）

[live-streaming.md](live-streaming.md) の 4.2 節と [security.md](security.md) の 3.1 節に加え、アカウント側で次を持つ。

- キーの表示は再確認後。表示した操作は監査に残し、所有者と管理者に通知する。
- 予約の配信ごとのキーを既定に勧める。チャンネルの既定のキー（使い回す）は、90 日使われなければ Studio で失効を勧める。
- 配信の開始場所（ASN・国）が直近 30 日と違えば通知（[security.md](security.md) の 3.1 節）。
- 中間の段（電話の確認）のないチャンネルは、キーを作れない。

## 6. 年齢と見守り（**法務の確認待ち：L3**）

### 6.1 年齢の帯と確認の状態

| 項目 | 値 |
| --- | --- |
| `age_band` | `unknown`（匿名・未入力）、`u13`、`13_17`、`18_plus` |
| `age_assurance` | `none`、`self_declared`（生年月日の入力）、`estimated`（外部の推定）、`verified`（外部の確認：身元の書類、クレジットカードなど） |
| 13 歳未満の扱い | 見守りのアカウント（6.2 節）だけ。見守りでない 13 歳未満のアカウントは作れない |

- `playable()` は `viewer.age_band` と `viewer.age_assurance` を入力に持つ（[ADR-0009](../decisions/0009-single-tenant-and-playable.md)）。年齢制限の動画の既定の条件は「ログインし、`18_plus` で、`age_assurance` が `self_declared` 以上」にし、`verified` を要するかは L3 の結論で決める。どちらの結論でも、`playable()` の決定表の 1 行の条件を変えるだけにする。
- 年齢の確認の事業者（身元の書類、推定）は口 `AgeAssuranceProvider` の後ろに置く。本システムは結果（帯、方法、時刻）だけを持ち、書類の画像を持たない（[security.md](security.md) の 6.1 節）。

### 6.2 見守りのアカウント

| 項目 | 13 歳未満（見守り） | 13〜17 歳 |
| --- | --- | --- |
| 作り方 | 保護者のアカウントが作り、`supervision_links` で結ぶ | 本人が作れる。保護者の結び付けは任意 |
| 内容の設定 | 保護者が 3 つの段（本システムの名前：`level_1`・`level_2`・`level_3`）から選ぶ。段ごとの対象の動画の決め方は L3 の後（本家の段の名前は**未検証**） | — |
| アップロード・ライブ・コメント・チャットの送信 | できない | アップロードの既定の公開範囲は L3 の後（本システムの既定案：限定公開） |
| おすすめ | 個人化しない並び（[ADR-0010](../decisions/0010-recommendation-boundary.md)） | 個人化するが、繰り返しの注意の仕組みは [recommendations.md](recommendations.md) の領域 |
| 個人に合わせた広告 | なし（`playable()` の `allow_with: no_personalized_ads`） | L3・L5 の後 |
| 視聴履歴 | 保護者が見られ、消せる | 本人だけ |

- 子ども向けの動画の印（創作者の申告）は [comments-and-moderation.md](comments-and-moderation.md) の領域。見守りのアカウントとは別の軸で、両方が `playable()` と `recommendations` に効く。
- 子ども向けの別のアプリは MVP の後（[intent.md](../intent.md)）。

## 7. 創作者の確認の段（ADR-0061）

| 段 | 開く条件 | 開く機能 |
| --- | --- | --- |
| 標準 | チャンネルを作る。有効なガイドラインの strike がない | 15 分までのアップロード、再生リスト |
| 中間 | 電話の確認（SMS か音声のコード） | 15 分を超えるアップロード（12 時間まで。[upload-and-ingest.md](upload-and-ingest.md) の 5.2 節）、ライブ、ストリームキー、独自のサムネイル |
| 上級 | (a) チャンネルの履歴：中間を開いて 60 日、有効な strike がなく、直近 90 日の確定の視聴が 1 以上、または (b) 身元の確認（外部の事業者、書類と顔の照合） | 照合の一致の異議の再審査への上げ、ライブの埋め込み、収益化の申し込み、説明のリンク、チャンネルの追加（2 つ目から）、チャプター |

- **電話の確認**：番号は HMAC（照合用）と暗号文（`kms-pii`）で持つ。1 つの番号で確認できるチャンネルは 1 年に 2 つまで（本システムの値。本家は**未検証**）。使い捨ての番号の一覧の照合はインターフェースの後ろ。
- **段の取り消し**：ガイドラインの strike が有効な間は、中間と上級の機能を止める（ライブとストリームキーを含む）。著作権の strike は、本家と同じく停止の対象をライブと公開に絞る（9.2 節）。
- 段は `creator_tiers` に持ち、`can()` が読む。

## 8. 権利者の審査

照合と方針の扱いは [copyright-matching.md](copyright-matching.md)・[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) の領域。この節は、組織を権利者として迎えるまでと、アカウントの状態の扱いを決める。

| 段 | 中身 |
| --- | --- |
| 申し込み | 組織名、法人の番号などの組織の確認の情報、扱う権利の種類（音楽の原盤・著作、映像、放送、ゲーム）、権利の根拠の資料、参照の量の見込み |
| 審査（運営の担当） | 組織の実在、権利の独占の根拠、過去の虚偽の申し立ての有無。エージェントは承認しない（[roadmap.md](../roadmap.md)） |
| 見習い（90 日） | 参照の登録は 1,000 時間まで。ブロックの方針は人の確認後にだけ効く。収益化・追跡はすぐ効く |
| 本承認 | 見習いの間の異議で取り消された一致の割合が 2% 以下 |
| 停止 | 誤りの多い権利者の方針の一時停止（運営の担当と法務の判断。[runbooks](../runbooks/README.md) の 4 節の `claims-anomaly.md`） |

- 権利者の管理者は 2 要素を必須にする（5.2 節）。
- 審査の基準と、虚偽の申し立てへの措置の公表は**法務の確認待ち：L1・L2**。

## 9. アカウントの状態と strike（ADR-0061）

### 9.1 種類と数え方

| 種類 | 出す側 | 数え方 |
| --- | --- | --- |
| ガイドラインの警告 | 動画・コメント・チャット・チャンネルの措置（[comments-and-moderation.md](comments-and-moderation.md)） | チャンネルに最初の 1 回。研修の完了から 90 日で失効。失効前に同じ方針で再び違反すれば strike |
| ガイドラインの strike | 同上 | 発行から 90 日で失効。有効な数で停止の段階を決める |
| 著作権の strike | 削除の申出に基づく削除（[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md)）。照合の一致（ブロック・収益化・追跡）は strike にしない | 発行から 90 日。研修（本システムの著作権の研修）を終えていれば失効。取り下げ・反対通知で解ける（手続きは**法務の確認待ち：L1・L2**） |
| 即時の終了 | 重い違反（児童の性的な搾取、暴力の扇動などの規則の一覧は [comments-and-moderation.md](comments-and-moderation.md)）、10 節の件 | 警告と strike を経ない。1 件ごとに `strikes` の行（`severe`）を持つ。失効しない |

- 入力は outbox のイベントで受ける：`guideline_violation`（[comments-and-moderation.md](comments-and-moderation.md)）、`copyright_strike_requested`・`copyright_strike_retracted`（[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) の 8.3 節）。この領域が `strikes` と `account_standing` に書き、イベントの ID で重複を捨てる。

### 9.2 効き目の決定表

| 有効な strike（同じ種類の 90 日以内） | ガイドライン | 著作権 |
| --- | --- | --- |
| 警告だけ | 制限なし | — |
| 1 | 7 日：アップロード、ライブ、予約の公開、プレミア公開、独自のサムネイル、投稿、再生リストの編集を止める。予約の公開の動画は非公開に戻す | 収益化の申し込みを止める。ライブは止めない（本家の明記がないため本システムの値） |
| 2 | 14 日：同上 | 同上 |
| 3 | チャンネルの終了の候補（運用者の確認後に終了。異議の期間を置く） | 同上 |

- 停止の期間は発行の時刻から数える。期間の後は自動で戻す。
- 即時の終了の行（`severe`）が 1 つでも残っていれば、strike の数によらず、3 の行と同じく終了の候補にする。
- 本家の値（[Community Guidelines strike basics](https://support.google.com/youtube/answer/2802032)、[Copyright strike basics](https://support.google.com/youtube/answer/2814000)、2026-10-10 に確認）に合わせた。終了前の異議の期間（本システムの案：30 日）と通知の文言は**法務の確認待ち：L1**。

### 9.3 アカウントの状態

```mermaid
stateDiagram-v2
    [*] --> good
    good --> warned: 警告
    warned --> good: 失効
    warned --> restricted: strike（ガイドライン）
    good --> restricted: strike（著作権、重いガイドライン）
    restricted --> restricted: 2 つ目の strike
    restricted --> good: 停止の期間の終わりと失効
    restricted --> termination_pending: 3 つ目の strike
    good --> termination_pending: 即時の終了の違反
    termination_pending --> terminated: 異議の期間の後、運用者の確認
    termination_pending --> restricted: 異議が通り、終了の理由が残らない
    terminated --> good: 終了の取り消し（異議の再審査）で、終了の理由が残らない
    terminated --> [*]
```

- `account_standing` はチャンネルごとに持つ（ガイドラインと著作権の両方の有効な数、停止の期限）。
- **状態は、残っている行から決め直す値である。** `strikes` の行が増えた時、失効した時、取り消した時に、`account_standing` の行を先に固定し（`FOR UPDATE`）、残っている行をすべて読んで、9.2 節の表で決める。前の状態を覚えておいて戻すことはしない。終了の異議を認める時も、どの行を取り消すかを選び、残った行で決める。`terminated` は、終了の理由が 1 つでも残る間は変わらない。
- **終了したチャンネル**：`playable()` が全動画に `deny`（`channel_terminated`）を返し、`delivery-blocker` がチャンネルの全動画の配信停止を出す（[ADR-0027](../decisions/0027-takedown-deny-list-within-60s.md)。1 日の措置の数の上限に注意。チャンネルの動画が 5,000 本を超えるときは、拒否キーを動画ごとに置かず、`playable()` のキャッシュと `origin-cache` の拒否で止め、拒否キーはチャンネルの直近 30 日に再生のあった動画だけに置く）。
- **関連するチャンネル**：終了したチャンネルの所有者のアカウントは、新しいチャンネルを作れない。同じ電話番号・支払いの口座で確認した他のチャンネルの扱い（本家は著作権で関連するチャンネルにも効く）は**法務の確認待ち：L1**。
- **異議**：アカウントの措置への異議は、終了と strike の各 1 回。審査は運営の担当（エージェントは草案まで）。

> 2026-12-24 の注記：前は、即時の終了に行がなく、状態だけを変えていた。3 つ目の strike で `termination_pending` の間に重い違反が見つかると、状態が変わらないので、どこにも書かれなかった。その strike の異議が通ると、チャンネルとすべての動画が戻った（使い捨てのモデルで確認した）。

## 10. 既知の違法なメディアに一致したとき（**法務の確認待ち：L3・L10**）

[upload-and-ingest.md](upload-and-ingest.md) の 5.3 節で、動画が `quarantined` になった後のアカウントの扱い。

1. アップロードしたチャンネルに、この件の行（`strikes` の `severe`）を追加して `termination_pending` にし、所有者のアカウントに、この件の行（`account_locks` の `media_case`）を追加して `locked` にする（創作者には一般の失敗だけを表示する）。この行は、乗っ取りの回復（5.4 節）でも、ほかの strike の異議でも閉じない。
2. 隔離のファイル、チャンネルの動画、アカウントの記録（ログイン記録、投稿の記録）に法的な保全を付ける（[security.md](security.md) の 6.4 節）。
3. 安全の審査の役割（2 人）が確認する（[security.md](security.md) の 8 節）。違うと分かったら、この件の 2 つの行を閉じ、元のファイルを隔離領域から戻して、`processing` からやり直す。
4. 報告の先、報告の期限、保全の期間、利用者へ通知するかは L3・L10 の結論で決める。結論までは「保全して止める」までを自動で行い、報告は法務の判断で行う。

## 11. 失敗と回復

| 失敗 | 起きること | 回復 |
| --- | --- | --- |
| セッションのキャッシュ（Valkey）の消失 | アクセストークンが引けない | Aurora の `sessions` から引き直し、`at_hash` と比べる（遅くなる）。コピーは 5.3 節の手順で作る。Valkey は失ってよい |
| SMS の事業者の停止 | 電話の確認と回復ができない | 音声の事業者へ切り替える。電話の確認待ちを Studio に出す |
| 身元の確認の事業者の停止 | 上級の段の身元の経路が止まる | チャンネルの履歴の経路は使える |
| `can()` のコピーの遅れ | 役割の解除が遅れて効く | 役割の解除は `channel_members` の行の削除と同じトランザクションで、全セッションのチャンネル一覧のコピーを無効にする（60 秒以内） |
| アカウントの終了の配信停止量 | 拒否キーの保存先があふれる | 9.3 節の動画の数の上限の扱い |
| 誤った自動判定（乗っ取りの疑い） | 所有者がログインできない | 5.4 節の手順で戻す（前からの手段があれば、その場で終わる）。誤りの率を見て判定の値を直す |

## 12. 上限

| 対象 | 値 |
| --- | --- |
| 1 アカウントの所有のチャンネル | 50 |
| 1 チャンネルの役割を持つアカウント | 100 |
| 1 つの電話番号の確認 | 1 年に 2 チャンネル |
| パスキー | 1 アカウント 20 |
| ログインの失敗 | アカウントあたり 15 分に 10 回で、再確認の段を上げる。IP あたり 1 分 20 回 |
| 回復コード | 10 個 |
| アクセストークン | 15 分 |
| リフレッシュトークン | 30 日（未使用 14 日） |
| 再確認の有効 | 10 分 |
| 新しい端末の待ち | 24 時間 |
| strike の失効 | 90 日 |
| 所有者なしの期間 | 90 日 |

## 13. data-model への項目

列・キー・索引の正本は [data-model.md](data-model.md) と [data-model/](data-model/) の各ファイルである。この節は提案の記録として残す（2026-10-10 のデータモデル工程）。

| 表・保存先 | 中身 | 主キー・索引 | 節 |
| --- | --- | --- | --- |
| `accounts`（本人だけの表） | `account_id`（UUIDv7）、`email_hmac`、`email_enc`、`password_hash`、`age_band`、`age_assurance`、`state`（`normal`・`suspected`・`locked`・`recovering`・`deleted`）、`mfa_required`、`created_at` | `(account_id)`、一意 `(email_hmac)` | 5、6 |
| `passkeys` | `account_id`、`credential_id`、`public_key`、`sign_count`、`transports`、`created_at`、`last_used_at` | `(credential_id)` | 5.1 |
| `totp_secrets` | `account_id`、`secret_wrapped`、`created_at` | `(account_id)` | 5.1 |
| `sessions` | `session_id`、`account_id`、`family_id`、`device_key_thumbprint`、`asn`、`country`、`created_at`、`last_seen_at`、`revoked_at`、`step_up_at` | `(session_id)`、`(account_id) WHERE revoked_at IS NULL` | 5.3 |
| `refresh_tokens` | `token_hash`、`family_id`、`rotated_at`、`used_at`、`token_enc` | `(token_hash)`、`(family_id)` | 5.3 |
| `channels`（公開の情報は RLS の外） | `channel_id`、`owner_account_id`、`kind`（`personal`・`brand`）、`state`、`created_at` | `(channel_id)`、`(owner_account_id)` | 4 |
| `channel_members`（チャンネルの表） | `channel_id`、`account_id`、`role`、`granted_by`、`granted_at` | `(channel_id, account_id)` | 4.2 |
| `creator_tiers`（チャンネルの表） | `channel_id`、`tier`、`phone_verified_at`、`history_eligible_at`、`id_verified_at` | `(channel_id)` | 7 |
| `phone_verifications` | `phone_hmac`、`phone_enc`、`channel_id`、`verified_at` | `(phone_hmac, verified_at)` | 7 |
| `id_verifications` | `account_id`、`provider`、`result`、`method`、`verified_at`（書類は持たない） | `(account_id)` | 6、7 |
| `supervision_links` | `parent_account_id`、`child_account_id`、`level`、`created_at` | `(child_account_id)` | 6.2 |
| `strikes`（チャンネルの表） | `strike_id`、`channel_id`、`kind`（`guidelines_warning`・`guidelines`・`copyright`）、`policy`、`source_action_id`、`issued_at`、`expires_at`、`resolved`（`expired`・`retracted`・`appeal_won`・`counter_notice`） | `(channel_id, kind, issued_at)` | 9 |
| `account_standing`（チャンネルの表） | `channel_id`、`state`、`active_guidelines`、`active_copyright`、`restricted_until`、`termination_due_at` | `(channel_id)` | 9.3 |
| `standing_appeals` | `appeal_id`、`channel_id`、`target`（`strike_id` か終了）、`state`、`decided_by`、`decided_at` | `(appeal_id)` | 9.3 |
| `rights_owner_applications` | `application_id`、`org_name`、`org_verification`、`rights_kinds[]`、`state`（`submitted`・`probation`・`approved`・`suspended`・`rejected`）、`reviewed_by`、`probation_until` | `(application_id)` | 8 |
| `rights_owners`・`rights_owner_members` | 権利者の組織（`public_name`、`state`、見習いの上限）と、アカウントに配る権利者の役割（`ro_admin`・`ro_analyst`）。`app.rights_owner_ids` の元 | `(rights_owner_id)`・`(rights_owner_id, account_id)` | 4.1、8 |
| `external_identities` | 外部の IdP（OIDC）の結び付け：`issuer`、`subject`、`account_id` | `(issuer, subject)` | 5.1 |
| `security_events`（本人だけの表） | `account_id`、`kind`（新しい端末、再確認、キーの表示、乗っ取りの疑い）、`at`、`asn` | `(account_id, at)` | 5 |
| `safety_holds` | `channel_id`、`reason`、`opened_by`、`opened_at`、`closed_at` | `(channel_id) WHERE closed_at IS NULL` | 5.4 |
| Valkey | `sess:{session_id}`（15 分）、`chm:{account_id}`（役割を持つチャンネルの一覧、60 秒） | — | 5.3、4.2 |
| outbox | 出す：`channel_terminated`、`account_locked`、`role_changed`、`stream_keys_revoked`。受ける：`guideline_violation`、`copyright_strike_requested`、`copyright_strike_retracted` | — | 5.4、9.1、9.3 |

- 電話番号・メールは照合用の HMAC と暗号文に分け、平文を持たない。ログに出さない（AGENTS.md）。

## 14. テストと性質

| ID | 性質・試験 |
| --- | --- |
| PROP-ACC-001 | 任意の役割の付与と解除の列と操作で、`can()` が許すのは 4.2 節の表の ○ だけで、「再確認」の操作は直近 10 分の 2 要素がなければ拒否する |
| PROP-ACC-002 | 任意のリフレッシュトークンの使用の列（応答が失われる、同時に 2 つ送る、間にセッションを終える場合を含む）で、次のトークンが使われた後に前のトークンが届いたら、その系列のすべてのトークンが失効する。Web では、最初の使用から 60 秒を過ぎた時も失効する。誰もトークンを複製していなければ、アプリの再送はどれだけ遅れても、Web の再送は 60 秒以内なら、ログアウトにならない。使えるリフレッシュトークンは、1 つの系列にいつも 1 つだけで、終えた後は 0 になる |
| PROP-ACC-003 | 任意の strike の発行・失効・取り下げと、即時の終了の行の追加・取り消しの列で、`account_standing` の状態・有効な数・停止の期限は、残っている行を 9.2 節の決定表に適用した結果と、90 日のウィンドウの再計算に一致する。2 つの変更が重なって走っても同じ |
| PROP-ACC-004 | `locked` に入ったとき、そのアカウントが所有者か管理者のチャンネルのストリームキーはすべて失効している |
| PROP-ACC-005 | 任意の年齢の帯と確認の状態で、年齢制限の動画を許すのは 6.1 節の条件を満たすときだけ（`playable()` の決定表の行と一致） |
| PROP-ACC-006 | 任意の止める理由の追加と取り消しの列（重なって走る場合を含む）で、アカウントが `locked` なのは、閉じていない `account_locks` の行が 1 つ以上ある時だけ |
| PROP-ACC-007 | ロックの前に追加された手段・役割・支払いの口座・予約の公開・削除依頼の任意の組で、ロックを解いた後に生きているのは、本人が残すと選んだものだけ。ロック中に、送金・予約の公開・猶予の後の削除は起きない。削除の依頼もメールの変更も本人に知らされないまま、猶予の後に消えることはない。リージョンの切り替えで取り消しを失っても、もう一度通知する前には消えない |
| PROP-ACC-008 | セッションの終わり、キャッシュの作成、`identity` の停止、Valkey のノードの交代の任意の順番で、`sessions_revoked` の処理後に、終わったセッションのキャッシュは残らない |
| PROP-ACC-009 | ログインと、手段・役割・口座の追加が、ロックとその解除に任意の順で重なっても、ロックを解いた後に使えるセッションは、本人が残した手段で作ったものだけ。後から届いた追加は書かれない |
| PROP-ACC-010 | Valkey のキャッシュの消失、トークンの更新、キャッシュの作成がどの順番で起きても、現在のアクセストークンは拒否されない。前のアクセストークンと、終わったセッショントークンは、キャッシュの期限（15 分）を過ぎれば通らない |
| DT-ACC-001 | 役割 × 操作の決定表（4.2 節）の全行 |
| DT-ACC-002 | strike の効き目の決定表（9.2 節）、警告と失効の境界（89・90・91 日） |
| DT-ACC-003 | 機能の段（7 節）× 機能 × strike の有無 |
| 漏れの経路 | 別のチャンネルの役割のない利用者・閲覧者（限定）で、収益・ストリームキー・未公開の動画が出ない（[quality.md](../quality.md) の 2.2.1 節 G） |
| E2E | 乗っ取りのシミュレーション：盗んだ cookie で別の ASN から重い操作 → 再確認で止まる。所有者の「止める」から 10 秒でキーが失効し配信が切れる。追加されたパスキーではロックが解けず、ロック中の 25 日に送金が出ない |

## 15. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E6 | `accounts-and-auth` | 5 節（ADR-0060、PROP-ACC-002）。記録の保持は法務：L10 |
| E6 | `channels-and-roles` | 4 節（ADR-0059、PROP-ACC-001、DT-ACC-001） |
| E6 | `creator-verification` | 7 節（ADR-0061、DT-ACC-003） |
| E6 | `account-recovery-and-takeover` | 5.4 節（PROP-ACC-004、PROP-ACC-009） |
| E8 | `rights-owner-onboarding` | 8 節。法務：L1・L2 |
| E9 | `strikes-and-standing` | 9 節（ADR-0061、PROP-ACC-003、DT-ACC-002）。法務：L1 |
| E9 | `age-and-supervision` | 6 節（PROP-ACC-005）。法務：L3 |
| E9 | `quarantine-account-handling` | 10 節。法務：L3・L10 |

## 16. 未解決の問い

### 決定（2026-10-10、既定案）

- **アカウントとチャンネル**：分ける。所有のチャンネル 50 まで。所有者は 1 人で移せない（ADR-0059）。
- **役割**：本家の 7 つ。支払いの口座は所有者だけ（ADR-0059）。
- **認証**：パスキーを主、TOTP を代わり、SMS は回復だけ（ADR-0060）。
- **2 要素の必須**：登録者 1 万以上・収益化・ライブ・権利者（ADR-0060）。
- **段と strike**：本家の 3 つの段と strike の形（ADR-0061）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 年齢の確認方法と、年齢制限の動画の条件（`self_declared` か `verified` か） | **法務の確認待ち：L3** |
| 見守りのアカウントの内容の段の決め方、13〜17 歳の既定 | **法務の確認待ち：L3** |
| 終了前の異議の期間、strike の通知の文言、関連するチャンネルへの効き | **法務の確認待ち：L1** |
| 繰り返しの侵害の扱い（著作権の strike の形を日本で持つか） | **法務の確認待ち：L1・L2**（[copyright-claims-and-disputes.md](copyright-claims-and-disputes.md) と合わせる） |
| 既知の違法なメディアの報告先と期限 | **法務の確認待ち：L3・L10** |
| ログイン記録の保持期間 | **法務の確認待ち：L10**（[security.md](security.md) の 6.1 節） |
| Web の cookie を端末の鍵に結び付けるブラウザの仕組みの採否 | ブラウザの対応を確認する（**未検証**） |
| 1 アカウントのチャンネルの数、1 つの電話番号のチャンネルの数の本家の値 | **未検証**。本システムの値を使う |

## 出典

いずれも 2026-10-10 に確認。

- YouTube Help, [Manage channel permissions](https://support.google.com/youtube/answer/9481328)
- YouTube Help, [Access features on YouTube](https://support.google.com/youtube/answer/9890437)
- YouTube Help, [Community Guidelines strike basics](https://support.google.com/youtube/answer/2802032)
- YouTube Help, [Copyright strike basics](https://support.google.com/youtube/answer/2814000)
- YouTube Help, [Supervised experiences on YouTube](https://support.google.com/youtube/answer/10314074)
- W3C, [Web Authentication: An API for accessing Public Key Credentials, Level 3](https://www.w3.org/TR/webauthn-3/)
