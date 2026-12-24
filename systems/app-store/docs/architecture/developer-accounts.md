# Developer accounts: App Store

開発者の登録、本人と組織の確認、役割、契約への同意、アプリの譲渡、アカウントの制限を決める。全体像は [README.md](README.md) にある。

| 対象 | 決定 |
| --- | --- |
| 確認の結果と「できること」、アカウントの制限 | [ADR-0014](../decisions/0014-developer-identity-capabilities-and-restrictions.md) |
| 組織の役割、重い操作、CI の資格 | [ADR-0015](../decisions/0015-organisation-roles-and-sensitive-operations.md) |
| アプリの譲渡と持ち主の期間 | [ADR-0016](../decisions/0016-app-transfer-and-ownership-periods.md) |

## 1. 範囲

この領域が持つもの：開発者（個人・組織）の登録と確認、組織の中の役割、契約のバージョンと同意、アカウントの制限と異議、アプリの譲渡。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 開発者の証明書の形、発行の署名、失効の配り方 | [signing-and-keys.md](signing-and-keys.md) |
| 端末での停止（A4〜A6）、A1〜A3 の行の作り方 | [enforcement.md](enforcement.md) |
| 口座の確認、支払いの保留と最低の額、源泉徴収 | [developer-payouts.md](developer-payouts.md) |
| 手数料の率と、小規模の開発者の区分の計算 | [pricing-tax-and-ledger.md](pricing-tax-and-ledger.md) |
| サインインの手段、セッション、復旧の手順 | [accounts-and-sign-in.md](accounts-and-sign-in.md) |
| ほかのストアの運営者の登録 | [openness.md](openness.md) |
| 販売者の表示の事項 | [compliance-japan.md](compliance-japan.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-005（承認のないビルドへの署名 0 件） | 提出できる人と、証明書を申し込める人を絞る |
| NFR-013（台帳の釣り合い） | 譲渡の前後で、売上の持ち主を 1 つに決める |
| NFR-018（番号を突き合わせられない） | 譲渡の対応表の範囲を、そのアプリの有効な買い手に限る |
| intent の「開発者に、買った人の名前と連絡先を渡さない」 | 対応表に番号だけを入れる |
| intent の「停止は利用者のデータを消さない」 | アカウントの制限と、端末の停止を分ける |

## 3. 本家の形（確かめたこと）

確認日はすべて 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 個人の登録 | 二要素の認証、成人であること、法律上の氏名。氏名が販売者の名前として店に出る | [Become a member](https://developer.apple.com/programs/enroll/) |
| 組織の登録 | 法人であること、D-U-N-S の番号、契約を結ぶ権限、組織のドメインのメール、公開のサイト | 同上 |
| 料金 | 年 99 ドル。非営利・教育機関・政府は免除を頼める | 同上 |
| 役割 | Account Holder、Admin、App Manager、Developer、Finance、Marketing、Sales、Customer Support。契約に同意できるのは Account Holder だけ | [Roles and access](https://developer.apple.com/help/account/access/roles/) |
| 契約の更新 | 期日までに同意しないと、証明書や提出の道具を十分に使えなくなる | 同上 |
| 譲渡 | 両方の Account Holder が行う。60 日以内に受ける。完了まで最大 2 営業日。評価と識別子は残る | [Overview](https://developer.apple.com/help/app-store-connect/transfer-an-app/overview-of-app-transfer/)、[Accept](https://developer.apple.com/help/app-store-connect/transfer-an-app/accept-an-app-transfer/) |
| 譲渡の条件 | 1 度は公開したこと。審査中でないこと。最新の契約に両方が同意していること | [Criteria](https://developer.apple.com/help/app-store-connect/transfer-an-app/app-transfer-criteria/) |
| 規模（2025 年） | 終わらせた開発者のアカウント 193,035（うち不正 192,702）、異議 10,127、戻したもの 499 | [透明性の報告](https://www.apple.com/legal/app-store/transparency/2025/) |
| 拒んだ登録（2025 年） | 13.8 万件を超える | [不正の対策の発表](https://www.apple.com/newsroom/2026/05/the-app-store-stopped-over-2-point-2-billion-usd-in-fraudulent-transactions-in-2025/) |
| 止めた開発者の再登録の見つけ方、譲渡の後の売上の分け方の細部 | — | **未検証** |
| 法人番号の公表 | 国税庁が、番号から名前と所在地を引ける Web-API を出している | [法人番号公表サイト](https://www.houjin-bangou.nta.go.jp/webapi/) |

本家との意図した違い：

- 契約の期日を過ぎても、公開中のアプリの配信を止めない。本家の細部は未検証。
- 復旧と新しい証明書の後に、72 時間の待ちを置く。

## 4. 登録と確認

### 4.1 登録の状態

確認そのものの進み方を示す。「何ができるか」は、この状態だけでなく 4.2 節の表で決まる。

```mermaid
stateDiagram-v2
    [*] --> started
    started --> verifying: 情報を送る
    verifying --> verified: 提供者と照合が合う
    verifying --> needs_input: 足りない・合わない
    needs_input --> verifying: 直して送る
    verifying --> manual_review: 重なり・疑い
    manual_review --> verified: 担当が認める
    manual_review --> refused: 担当が拒む
    verified --> verifying: 名前や代表者が変わる・1 年ごと
    refused --> [*]
```

- **個人**：本人確認の提供者で氏名・住所・生年月日を確かめる。販売者として氏名と住所のどこまでを出すかは、法務の L6 を待つ。
- **組織**：法人番号で名前と所在地を引く。申し込んだ人の本人確認と、契約を結ぶ権限の確認（代表者への確認の連絡）を行う。国外の組織は、提供者の企業の照会を使う。
- 個人事業主は、個人として登録する。屋号は、開発者の名前の横に出す補足とし、氏名の代わりにはしない（L6 の結論に従う）。
- 1 年ごとの再確認は、開発者の証明書（1 年。[ADR-0003](../decisions/0003-trust-chain-and-key-custody.md)）の更新と同じ日に行う。60 日前から知らせる。
- 証明書の失効の後の再発行は、本人の確認をもう一度してから行う（[ADR-0034](../decisions/0034-developer-certificate-lifecycle.md)）。漏れたのが鍵だけか、アカウントごとかが、失効の時点では分からないためである。
- 拒むときは、理由の区分と、次にできることを知らせる。重なりの相手のアカウントは明かさない。
- 学生・非営利の区分は、料金の免除（PM の P12）のために持つ。確認の強さは下げない。

### 4.2 できること（DT-DEV-001）

`evaluateDeveloperCapabilities()` の表である。当たる行をすべて集め、どれか 1 つの行で「×」なら、その欄を閉じる。どの行にも当たらなければ、すべて開く。

| 番号 | 事実 | `submit` | `publish` | `maintain` | `sell` | `payout` |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | 一度も `verified` になっていない | × | × | × | × | × |
| F2 | 最初の開発者契約に同意していない | × | × | × | × | × |
| F3 | 契約の新しいバージョンの同意の期日を過ぎた | × | × | ○ | ○ | ○ |
| F4 | 再確認の期日を 30 日過ぎた | × | × | ○ | ○ | × |
| F5 | 課金の契約・税の情報・口座のどれかがない | ○ | ○ | ○ | × | × |
| F6 | 有効な開発者の証明書がない | × | ○ | ○ | ○ | ○ |
| F7 | 登録の料金が切れて 60 日を過ぎた（P12 で取ると決めたとき） | × | × | ○ | ○ | ○ |
| F8 | 復旧・持ち主の交代から 72 時間以内 | ○ | × | ○ | ○ | × |
| F9 | `submission_hold` | × | × | ○ | ○ | ○ |
| F10 | `account_suspended` | × | × | × | × | × |
| F11 | `account_terminated` | × | × | × | × | × |

- F8 の「復旧」は、`owner` の復旧である。ほかの人の復旧では、その人だけが 72 時間、公開と 5 節の ◎ の操作をできない（[accounts-and-sign-in.md](accounts-and-sign-in.md) の DT-ACC-006）。
- `payout` の「×」は「払わないと決めた」ではなく「保留を求める」である。保留の扱いと期間は、[developer-payouts.md](developer-payouts.md) が決める。
- `maintain` が閉じると、アプリごとに A1 の行を置く。再取得を止める A3 と、端末で止める A4〜A6 は、別に決める。
- F3・F4・F7 で `submit` が閉じていても、**安全の直し**は出せる。T&S の担当が、案件に結んでそのアプリの提出を 1 件だけ開ける。穴のあるアプリを、事務の都合で放っておかないためである。
- F9〜F11 に、この道は使えない。
- 判定は、提出・公開・購入・締めのそれぞれの時に行う。結果をキャッシュした列は画面だけに使う。`commerce` と `ledger` には、変化の出来事を outbox で送る。

### 4.3 契約のバージョン

- 契約は `agreement_versions`（種類、バージョン、本文のハッシュ、有効の日、同意の期日）に置く。種類は、開発者契約・課金の契約・ほかのストアでの配布の契約である。
- 知らせの日数は [compliance-japan.md](compliance-japan.md) の DT-LGL-002（有効の日の 30 日前）に従い、同意の期日は有効の日の 60 日後にする（想定）。画面に、前のバージョンとの差分を出す。
- 同意は `owner` だけができる。だれが、いつ、どの本文に同意したかを `agreement_acceptances` に足し、消さない。

## 5. 役割と重い操作（DT-DEV-002）

○ はできる、◎ はパスキーの追加の確かめが要る、— はできない。

| 操作 | `owner` | `admin` | `developer` | `finance` | `support` | CI の資格 |
| --- | --- | --- | --- | --- | --- | --- |
| 契約への同意 | ◎ | — | — | — | — | — |
| アプリの譲渡、`owner` の交代 | ◎ | — | — | — | — | — |
| 人の招待、役割の変更 | ◎ | ◎ | — | — | — | — |
| 証明書の発行と取り消し | ◎ 2 人 | ◎ 2 人 | — | — | — | — |
| ビルドを送る | ○ | ○ | ○ | — | — | ○ |
| 掲載情報の編集 | ○ | ○ | ○ | — | — | ○ |
| 審査への提出、取り下げ | ○ | ○ | ○ | — | — | ○ |
| 公開、段階のリリースの操作 | ○ | ○ | — | — | — | — |
| 段階のリリースの一時の停止 | ○ | ○ | ○ | — | — | — |
| 価格の変更（1 つずつ） | ○ | ○ | — | — | — | — |
| 価格の一括の変更 | ◎ | ◎ | — | — | — | — |
| 支払い口座の変更 | ◎ 2 人 | ◎ 2 人 | — | ◎ 申し込みだけ | — | — |
| 売上と明細を見る | ○ | ○ | — | ○ | — | — |
| レビューへの返信、番号での照会 | ○ | ○ | — | — | ○ | — |
| 異議の申し立て | ○ | ○ | — | — | — | — |

- 「2 人」は、`owner` と `admin` を合わせて 2 人以上いる組織だけに当てる。1 人の組織では、1 人の確かめと、登録した連絡先への知らせにする。証明書の取り消しは急ぐので、1 人でできる。
- 止める向きの操作（一時の停止、証明書の取り消し）は、役割を広く、手順を軽くする。広げる向きの操作は逆にする。
- **サーバーの API の鍵**：開発者のサーバーが、通知の履歴と取引を引くための鍵（[refunds-and-notifications.md](refunds-and-notifications.md)）。`owner` と `admin` が発行し、できるのは自分のアプリの分を読むことと、渡した報告だけ。提出・公開・価格・口座の API は受けない。期間は 1 年で、2 本を重ねて交換する。
- CI がバンドルに付ける署名は、`ci` の種類の証明書で行う（ADR-0034）。CI の資格だけ、証明書だけでは、提出できない。
- 役割の変更、重い操作、CI の資格の発行は、組織の監査ログに残す。`owner` と `admin` が見られ、18 か月持つ（想定）。

## 6. アカウントの制限（DT-DEV-003）

| 段 | 自動でよいか | 決める人 | 前もって知らせるか | 端末に入っているアプリ |
| --- | --- | --- | --- | --- |
| `submission_hold` | 鍵の漏れの届け出、乗っ取りの疑いだけ。72 時間で切れる | T&S の担当 1 人 | 効かせてすぐ知らせる | 変わらない |
| `account_suspended` | よくない | T&S とセキュリティの責任者の 2 人 | 14 日前。利用者に害があるときは同時 | 変わらない |
| `account_terminated` | よくない | 上の 2 人と事業の責任者の 3 人 | 30 日前（[compliance-japan.md](compliance-japan.md) の知らせの表）。安全の理由のときは同時 | 変わらない。止めるなら別に A6 |

- 制限は `developer_restrictions` に足し、外すときも行を足す。理由の区分、根拠、決めた人、戻す条件を必ず持つ。
- `account_suspended` は、アプリの一覧を期間の表から書き出し、`enforcement_actions` に A1 を 1 本ずつ足す。制限を外すときは、この制限で足した行だけを外す。別の理由の停止は残す。
- 定期購入の新しい請求を止めるかは、[enforcement.md](enforcement.md) の `purchase_stop` で決める。
- 異議は 1 回、30 日以内。決めた人と別の責任者が、3 営業日以内に最初の答えを返す。形は[メルカリの ADR-0052](../../../mercari/docs/decisions/0052-review-cases-queues-and-appeals.md) に揃える。
- 止めた後の再登録は `identity_links` で見つける。共有の端末や家族、同じ会社の別の組織もあるので、重なりだけで拒まない。

## 7. アプリの譲渡

### 7.1 状態と条件（DT-DEV-004）

譲渡の進み方を示す。正本は図の後の表である。

```mermaid
stateDiagram-v2
    [*] --> requested: 渡す側の owner
    requested --> accepted: 受ける側の owner
    requested --> cancelled: 取り消し・30 日
    accepted --> reviewing: 条件を確かめる
    reviewing --> scheduled: 審査員が承認
    reviewing --> cancelled: 認めない・取り消し
    scheduled --> completed: 有効の時刻
    scheduled --> cancelled: 有効の時刻の前
    completed --> [*]
    cancelled --> [*]
```

| 今 | 出来事 | 条件 | 次 |
| --- | --- | --- | --- |
| — | 渡す側の `owner` が頼む | 1 度は公開した。開いている提出・措置の案件・異議がない。両方に `submission_hold` 以上の制限がない | `requested` |
| `requested` | 受ける側の `owner` が受ける | 両方が最新の契約に同意。受ける側の `submit` が開いている。有料のアプリなら `sell` も開いている | `accepted` |
| `requested` | 30 日たつ、どちらかが取り消す | — | `cancelled` |
| `accepted` | Worker が、条件を確かめ直す | 上の条件が今も成り立つ | `reviewing` |
| `reviewing` | 審査員が承認 | 公開中の組、受ける側の名前、権利の書類 | `scheduled`。`effective_at` は 24 時間以上先 |
| `reviewing` | 審査員が認めない、どちらかが取り消す | 理由と条の番号 | `cancelled` |
| `scheduled` | どちらかが取り消す、新しい措置の案件が開く | `effective_at` の前 | `cancelled` |
| `scheduled` | `effective_at` が来る | `commerce`・`ledger` の受け取りがある。なければ 24 時間延ばす | `completed` |

- `accepted` から `completed` まで、価格のほかは変えられない。安全の直しが要るときは、譲渡を取り消してから出す。
- `completed` の後に、元へ戻す道はない。戻すには逆向きの譲渡を頼む。
- 渡す側の証明書で署名した公開中のビルドは、そのまま配る。目録の開発者の表示名は、受ける側に替えて署名し直す（[ADR-0033](../decisions/0033-signing-evidence-and-daily-ledger.md) の「アプリの譲渡での署名し直し」）。次のバンドルからは、受ける側の証明書で署名する。
- 利用者には、次の更新の画面と商品の画面に「販売者が変わった」と 90 日出す。定期購入の契約者には、有効の時刻の前に知らせる（文面と同意の要否は L6）。

### 7.2 流れ

3 つのクラスタが、同じ時刻を境に切り替わることを示す。

```mermaid
sequenceDiagram
    participant A as 渡す側
    participant B as 受ける側
    participant P as developer-portal
    participant R as 審査員
    participant M as commerce・ledger
    A->>P: 譲渡を頼む（パスキー）
    B->>P: 受ける（パスキー）
    P->>R: 公開中の組と、新しい持ち主の審査
    R->>P: 承認
    P->>P: 期間の行を、先の時刻で書く
    P->>M: outbox で期間を配る
    M-->>P: 受け取り
    Note over P,M: effective_at。どの系も出来事の時刻で持ち主を引く
    P->>B: 番号の対応表（有効な買い手だけ）
```

### 7.3 例：定期購入のあるアプリの譲渡

有効な契約が 2,000 件、月 600 円（税込み）のアプリを、A 社が B 社へ譲る。時刻は日本時間。

| 日時 | 出来事 | 入る勘定 |
| --- | --- | --- |
| 3/10 10:00 | A 社が頼む。3/12 に B 社が受ける | — |
| 3/13 15:00 | 審査員が承認。`effective_at` を 4/1 00:00 に置く | — |
| 3/13 15:01 | `commerce` と `ledger` が、期間の行を受け取る | — |
| 3/31 23:59:58 | 利用者 X の更新 600 円 | A 社 |
| 4/1 00:00:03 | 利用者 Y の更新 600 円 | B 社 |
| 4/1 09:00 | B 社が対応表を取る。2,000 行、`old_ref` と `new_ref` だけ | — |
| 4/5 | X が 3/31 の 600 円の返金を受ける | **A 社**の勘定から引く |
| 4/20 | A 社に A6。A 社の残りの 3 つのアプリが対象になり、譲ったアプリは止まらない | — |
| 6/30 | 対応表の期限が切れる。自動の承認も、ここまで使わない | — |

- 4/5 の返金の時に、A 社の残高が足りないことがある。A 社が売るのをやめるなら、最後の支払いから返金の見込みを 60 日残す（[developer-payouts.md](developer-payouts.md) の DT-PAY-001 の 6 行目）。

## 8. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 本人確認の提供者が止まる | 呼び出しの失敗の率 | 新しい登録は `verifying` で待つ。再確認の期日は、止まっていた日数だけ延ばす | 戻ったら送り直す。2 社目のアダプターに替える |
| `commerce` に期間が届かない | 受け取りの遅れ | `effective_at` を 24 時間延ばし、両方に知らせる | outbox の送り直し |
| できることの変化が `commerce` に遅れる | outbox の遅れ | 前の判定で動く。制限（F10・F11）は A1 の行が先に効くので、入手は止まる | 送り直しの後、間の注文を調べる |
| `owner` と連絡がつかない（死亡、離職） | 本人以外の申し立て | 組織は、代表者の確認で `owner` を替える。個人は、権利を継いだ人の書類を法務が見る | 復旧と同じ 72 時間の待ち |

## 9. 上限

| 対象 | 値（想定） | 理由 |
| --- | --- | --- |
| 1 つの組織の人 | 500 | それ以上は申し出で上げる |
| 有効な開発者の証明書 | [ADR-0034](../decisions/0034-developer-certificate-lifecycle.md) の値（5） | 正本は signing-and-keys |
| CI の資格の期限 | 15 分 | [ADR-0015](../decisions/0015-organisation-roles-and-sensitive-operations.md) |
| サーバーの API の鍵 | 1 組織に 10、期間 1 年 | 5 節 |
| 1 人が `owner` になれる組織 | 5 | 使い捨ての登録を減らす |
| 登録の申し込み | S1 で 1 日 100 件、うち人が見るもの 10% | 確認の担当 1〜2 人で見られる |

## 10. セキュリティ

- 書類の画像を持たない。持つのは、結果・提供者の番号・日時・突き合わせのハッシュだけ。ハッシュの鍵は KMS に置き、アプリの DB から逆に引けないようにする。
- 組織の表は FORCE RLS で組織ごとに分ける。`identity_links` は、確認の担当の役割だけが読む。
- 復旧は、いちばん弱い入口になる。メールだけで復旧できる道を作らない。確認をやり直し、72 時間の待ちを置く。手順は [accounts-and-sign-in.md](accounts-and-sign-in.md) の 9 節。
- 招待のリンクは 7 日で切れ、1 回だけ使える。
- **外した人は、外す前に送った招待では戻れない。** 招待は、1 人に 2 通出ていることがある。`developer_members` の行を書く文の条件で、`removed_at` と招待を作った時刻を比べ、外したほうが後なら受け付けない。先に見るだけだと、見た後に外された人が戻る（2026-12-24 に足した。使い捨てのモデルで確かめた）。
- 問い合わせの窓口の人は、役割も口座も変えられない。

## 11. テスト

- 決定表：DT-DEV-001（事実の全組み合わせ 2 の 11 乗を機械で回す）、DT-DEV-002、DT-DEV-003、DT-DEV-004。
- 性質：
  - PROP-DEV-001：制限の行がなく、一度 `verified` になり最初の契約に同意した開発者の `maintain` は、いつも開いている。
  - PROP-DEV-002：事実を 1 つ直して、できることが減ることはない。
  - PROP-DEV-003：復旧から 72 時間は、公開と口座の変更が成り立たない（担当の解除を除く）。
  - PROP-DEV-004：どの時刻でも、アプリの持ち主はちょうど 1 人である。
  - PROP-DEV-005：お金が入る勘定は、元の注文の時刻の持ち主だけで決まる。
  - PROP-DEV-006：前の持ち主への A6 で、譲ったアプリは止まらない。
  - PROP-DEV-007：招待（1 人に 2 通を含む）と外すことをどの順で混ぜても、外した人は、その後に送った招待を受けるまで、組織に戻らない。
- 障害の注入：譲渡の有効の時刻をまたいで、outbox を止める・二重に送る・順を入れ替える。

## 12. Story の候補

| Epic | Story | 受け入れの要点 |
| --- | --- | --- |
| E2 | `developer-enrolment-and-identity` | 個人・法人・国外の法人の 3 つの道、DT-DEV-001 |
| E2 | `organisation-roles` | DT-DEV-002、重い操作、招待（PROP-DEV-007）、監査ログ |
| E2 | `agreement-versions` | 期日の後も配信が続く |
| E2 | `app-transfer` | DT-DEV-004、7.3 の例 |
| E2 | `developer-restrictions-and-appeal` | DT-DEV-003、外したときに別の停止が残る |
| E2 | `account-recovery-cooldown` | PROP-DEV-003 |
| E2 | `ci-submission-credentials` | 期限切れ・別のアプリ・公開の拒否 |

## 13. 未解決の問い

### 未決の問い（intent へ）

- **L6 に足した**：譲渡で定期購入の販売者が替わるときの、契約者への知らせと同意。
- **L9 に足した**：譲渡の時に、買い手の番号の対応表を受ける側へ渡すことの位置づけ。

どちらも結論が出るまで、`app-transfer` の spec を承認しない。PM の判断を新しく求めるものはない。

### ほかの領域への求め（2026-12-23 の統合で、受ける側にあることを確かめた）

- `developer-payouts`：`payout` が閉じたときの保留と、譲渡の後の 60 日の返金の見込み。DT-PAY-001 の 5 行目と 6 行目が、これを受けている。
- `enforcement`：A6 の行へ展開するとき、`app_ownership_periods` から除くアプリを引く（[ADR-0046](../decisions/0046-stoplist-format-head-and-heartbeat.md) と揃っている）。
- `security-and-operations`：DT-OPS-002 に、アカウントの制限の 3 段の行がある。人数の正本は DT-DEV-003。

### この領域で決めるもの

| 項目 | 決め方 | 期限 |
| --- | --- | --- |
| 本人確認の提供者（個人・企業の照会） | 見積もりと、対応する国 | E2 の前 |
| 契約への同意の 60 日 | 法務の確認 | E2 の承認の前 |

## 14. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/developers-and-transfers.md](data-model/developers-and-transfers.md) に移した。下の表の案は、提案の記録である。

**quality.md**

- 単体と表駆動の欄に、DT-DEV-001〜004 と PROP-DEV-001〜007 を足す。
- E2 の合否の基準に「7.3 の例の全行が、`ledger` の合成の締めと一致する」を足す。
- E2 の法務の欄に L9 を足す。

**runbooks**

- 計画の手順に `developer-account-takeover.md`（乗っ取りの疑い：`submission_hold`、証明書の取り消し、口座の保留、出たビルドの確かめ）を足す。
- 定期作業に、`identity_links` の重なりの待ち行列の見直し（毎日）を足す。

**data-model**（`catalog`）

| 表 | 主な列 |
| --- | --- |
| `developers` | `developer_id`、種類（個人・組織）、表示名、法人番号、国、区分（学生・非営利） |
| `developer_verifications` | `developer_id`、状態、提供者、提供者の番号、確かめた日時、次の期日 |
| `identity_links` | ハッシュの種類、ハッシュ、`developer_id`（確認の担当だけが読む） |
| `developer_members` | `developer_id`、`user_id`、役割、アプリの範囲、最後に使った日時 |
| `developer_invitations` | `developer_id`、招待先、役割、アプリの範囲、トークンのハッシュ、期限（2026-12-24 に足した） |
| `agreement_versions`・`agreement_acceptances` | 種類、バージョン、本文のハッシュ、期日／同意した人、日時 |
| `developer_restrictions` | 段、理由、根拠、決めた人の一覧、始まりと終わり |
| `app_ownership_periods` | `app_id`、`developer_id`、`valid_from`、`valid_to`（排他の制約。`commerce`・`ledger` に写し） |
| `app_transfers` | 状態、渡す側、受ける側、`effective_at`、審査の決定の ID |
| `account_ref_mappings`（`commerce`） | `transfer_id`、`old_ref`、`new_ref`、期限 |
