# Admin console and policy lifecycle: Netskope

管理の画面、下書きと公開とバージョン、試しの判定、影の評価、段階の適用と戻し、管理者の役割、監査ログ、社員への知らせの画面と規程の雛形。全体像は [README.md](README.md) にある。判定そのものとバンドルの形は [policy-model-and-engine.md](policy-model-and-engine.md) にあり、この文書はその上の人の操作を決める。

| 対象 | 決定 |
| --- | --- |
| バージョンの状態、段階の適用、戻し | [ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) |
| 影の評価 | [ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md) |
| 管理者の役割、公開の 2 人の承認、監査ログ | [ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md) |
| 公開の再認証と署名 | [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)（policy-model-and-engine の領域） |
| サポートの権限 | [Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md) を引き継ぐ |
| 監査ログのハッシュの鎖 | [Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) を引き継ぐ |

## 1. 範囲

この領域が持つもの：

- 管理の画面（`admin-console`）と `admin-api` のうち、ポリシーと設定のバージョンを扱う部分。
- バージョンの状態と遷移、楽観ロック、段階の適用の操作、戻し。
- 試しの判定の画面（WebAssembly の `policy-eval` を使う）、影の評価の結果の画面、翻訳の検査の知らせ（隠れた規則、分からない軸に依る `block`）。
- 管理者の役割、公開の 2 人の承認、サポートの権限の発行の画面、監査ログ。
- 社員への知らせの画面と、記録する項目の一覧、規程の雛形の枠組み（法務の L5）。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 判定の手順、バンドルの形と翻訳、署名と配布 | [policy-model-and-engine.md](policy-model-and-engine.md) |
| イベントの検索の画面、アラート、SIEM の書き出しの設定 | event-logs-alerts-and-siem |
| 管理者のログイン、break-glass、SCIM | identity-and-provisioning（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| 障害の時の型の中身と決定表 | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。この領域は設定の画面とバージョンの手順だけ |
| CA の作成と CSR の流れの中身 | tls-interception |
| 止めた画面と注意の画面（社員に出すもの） | inline-proxy |
| 法令の結論 | regulatory-compliance-japan。この領域は枠組みだけ |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003 | 公開の操作から署名の要求までの時間を 2 秒以内に収める（[policy-model-and-engine.md](policy-model-and-engine.md) の 4.5 節の予算） |
| NFR-004 | 管理の画面 月間 99.9%。画面の停止は執行に影響しない |
| NFR-006 | 管理の画面と `admin-api` の障害で、PoP の判定を変えない |
| NFR-011 | 試しの判定、影の評価の見本、監査ログに、伏せ方の規則に反する値を出さない |
| intent の守るべき振る舞い | 誤ったポリシーの全社への適用を、影の評価・段階の適用・1 回の戻しで和らげる（[README.md](README.md) の 6 節） |
| [quality.md](../quality.md) の 2.2 節 | 管理の画面は WCAG 2.2 AA |
| 法務の L5 | 社員への知らせの画面と規程の雛形は、枠組みだけを作り、本番の有効化は結論の後 |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 変更の反映 | ポリシーの変更は「Apply Changes」を押すまで効かない。並べ替えも Apply Changes で保存する | [Best Practices for Real-time Protection Policies](https://docs.netskope.com/en/best-practices-for-real-time-protection-policies/)（2026-12-21） |
| バージョンの履歴と戻し | Real-time Protection のポリシーのバージョンの戻しは確かめられなかった。保管の検査（Storage Scan）のポリシーには 1 つ前に戻す API がある。Real-time Protection のポリシーは CSV・JSON に書き出せる | [Revert a Storage Scan Policy Change](https://docs.netskope.com/en/revert-a-storage-scan-policy-change/)（2026-12-21）。Real-time Protection の戻しは**未検証** |
| 役割 | 既定と独自の役割を持てる。管理者は自分と同じかより少ない権限の役割だけを作れる | [Create Roles](https://docs.netskope.com/en/create-roles)（2026-12-21。検索の結果の要約で確かめた） |
| 管理者の管理 | 管理者と役割を管理できるのは既定の Tenant Admin の役割だけ（RBAC V3） | [Roles（RBAC V3）](https://docs.netskope.com/en/roles-rbac-v3)（2026-12-21。検索の結果の要約で確かめた） |
| 監査ログ | 変更した管理者と前後の値を見られる。本家の社員（Netskope Personnel）の操作で絞れる | [Manage Administrators](https://docs.netskope.com/en/manage-administrators)（2026-12-21。検索の結果の要約で確かめた） |
| 社員への知らせ | 知らせの雛形で、止めるか知らせるかを選び、理由の選択肢と入力の欄を出せる。表示の時間は 600 秒まで | [Policy Notification Templates](https://docs.netskope.com/en/policy-notification-templates/)（2026-12-21。検索の結果の要約で確かめた） |
| 少人数での試し | 新しいポリシーを少数の試験の利用者に当てて見てから広げるよう勧める | [Netskope Community の投稿](https://community.netskope.com/real-time-protection-key-policies-72/best-practices-managing-realtime-policy-structure-7563)（2026-12-21。本家の社員の投稿で、公式の文書ではない） |
| 影の評価（判定の違いだけを記録する仕組み） | 公式の資料で確かめられなかった | **未検証** |

本家と違う点（[README.md](README.md) の 1.4 節に統合で反映した）：影の評価と段階の適用を、バージョンの状態として持つ。公開に管理者の再認証を求める（ADR-0034）。

## 4. 設計

### 4.1 画面と API

| 画面 | 主な操作 | 役割（ADR-0039） |
| --- | --- | --- |
| ポリシーの一覧 | 規則の並べ替え、6 つの軸と動作の編集、不明の利用者の一覧の編集 | `policy_editor` |
| 設定 | 障害の時の型と上書き、復号しない指定、クライアントの例外の一覧、伏せ方（記録する項目の選び）、CA | `settings_editor` |
| バージョン | 今の `active`、進行中のバージョン、差分、翻訳の検査の結果、公開、段階の公開、戻し、バージョンの履歴 | 編集は上の 2 つ、公開は `policy_publisher` |
| 試しの判定 | 事実を入れて、どの規則に当たるか、なぜかを見る | `policy_editor`、`auditor` |
| 影の評価 | 違いの集計、向き、規則ごとの当たった数、違いの見本 | `policy_editor`、`policy_publisher` |
| 全 PoP の適用 | PoP・機械ごとのバンドルの連番と適用の時刻 | どの役割も |
| 管理者と役割、サポートの権限 | 管理者の追加、役割の付け外し、サポートの権限の発行と取り消し | `tenant_owner` |
| 監査ログ | 絞り込み（操作、操作者、`actor_type = support`）、鎖の確かめの結果 | `auditor`、`tenant_owner` |
| 社員への知らせ | 記録する項目の一覧の下書き、知らせの画面の確かめ（4.7 節） | `tenant_owner` |

- `admin-api` は Hono＋Zod（[ADR-0001](../decisions/0001-platform-and-stack.md)）。バージョンの内容の型は、バンドルと同じ Protocol Buffers の定義から生成する。
- 規則の条件は画面の型（軸と値の選び）で書かせる。汎用のポリシー言語を見せない（ADR-0006）。

### 4.2 バージョンの状態と操作

[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) で決める。テナントごとにバージョンの列は 1 本で、`active` のほかに進行中のバージョン（`draft`・`compiled`・`shadowing`・`staged`）を 1 つだけ持つ。遷移の決定表（DT-ADM-001）とステートマシンの図は ADR-0037 にある。

- **楽観ロック**：下書きは `revision` を持ち、保存の要求は読んだ時の `revision` を送る。違えば `revision_conflict` で、画面は相手の変更を見せて作り直させる。
- **基のずれ**：公開の時に、下書きの `base_version` が今の `active` と違えば `base_outdated`（戻しが割り込んだとき）。署名の後に `active` と書くときにも、もう一度確かめる（ADR-0037）。画面は 3 つのバージョン（基、今の `active`、下書き）の差分を見せる。
- **戻し**：バージョンの履歴から 1 回の操作で、前のバージョンの中身の新しいバージョンを `active` にする。進行中のバージョンは捨てる。影の評価と段階の適用を飛ばす。検査を飛ばす範囲が広がるときは、広がる設定の一覧を出し、2 人目の再認証を待つ。隣に「規則だけを戻す」を置く（4.5 節）。
- **公開の確かめの画面**：公開の前に、差分、翻訳の検査の知らせ、影の評価の要約（あれば）、2 人の承認の要否を 1 つの画面に出す。ここで IdP の再認証に進む。

### 4.3 試しの判定

- `admin-api` が、下書きか任意のバージョンを翻訳したバンドル（署名しない。PoP に配らない）を返し、画面の WebAssembly の `policy-eval` が評価する。本番と同じ crate なので、判定が食い違わない（ADR-0006、[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）。
- 入れる事実は、組（複数）、端末の状態、送り先の名前か URL、アプリとインスタンスと操作、DLP のプロファイルの一致（当たる・当たらない・上限の外）。不明の値も選べる。
- 実在の利用者を指定するのは `identity_resolver` の役割だけで、指定した時は監査に残る。他の役割は組と事実だけで試す。
- 結果は、当たった規則、段（`header`・`body`）、本文の候補、各軸のビット（どの軸で落ちたか）を見せる。

### 4.4 影の評価と段階の適用

影の評価は [ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md) で決める。PoP が今のバージョンの判定の後に影のバージョンを見出しの段まで評価し、違いを 1 分ごとの集計と上限つきの見本で返す。

```mermaid
sequenceDiagram
    participant ADM as テナントの管理者
    participant API as admin-api
    participant PS as policy-service と bundle-signer
    participant P as inline-proxy（各 PoP）
    participant LS as log-spool と ログの流れ
    participant AGG as shadow-aggregator

    ADM->>API: 影の評価を始める（バージョン v43、再認証）
    API->>PS: 影の表を足したバンドルを翻訳と署名
    PS-->>P: バンドル（active v42 と影 v43）
    P->>P: v42 で判定し動作する。続けて v43 を評価する
    P->>LS: 違いの集計（1 分ごと）と見本（1 分 100 件まで）
    LS->>AGG: 集計と見本
    AGG-->>API: テナントの集計
    ADM->>API: 違いを見る（強くなる違い、弱くなる違い）
```

- 段階の適用は、選んだ組の利用者にだけ新しいバージョンを当てる。他の利用者と不明の利用者の一覧は `active` のまま（ADR-0037）。
- 段階の適用の間も、新しいバージョンの当たった数と止めた数を、組の利用者の分だけ集計して見せる（影の評価と同じ集計の形）。
- 時間の軸：影の評価は 7 日で自動で終わる。段階の適用は 14 日で知らせる（自動の操作はしない）。

### 4.5 管理者の役割と公開の承認

[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md) で決める。役割の表と承認の決定表（DT-ADM-002）の要約は次のとおり。表を正とし、細部は ADR-0039 にある。

| 操作 | 要る役割 | `single` のテナント | `two_person` のテナント |
| --- | --- | --- | --- |
| 規則の下書きの編集 | `policy_editor` | 1 人 | 1 人 |
| 設定の部分の下書きの編集 | `settings_editor` | 1 人 | 1 人 |
| 影の評価の開始と終わり | `policy_editor` | 1 人（再認証） | 1 人（再認証） |
| 規則だけを変える公開（段階・全員） | `policy_publisher` | 1 人（再認証） | 作成者と別の 2 人目（再認証） |
| 検査を飛ばす範囲を広げる設定を含む公開 | `policy_publisher` | 作成者と別の人（再認証） | 同左 |
| 戻し（検査を飛ばす範囲が広がらない） | `policy_publisher` | 1 人（再認証） | 2 人（再認証） |
| 戻し（検査を飛ばす範囲が広がる） | `policy_publisher` | 2 人（再認証） | 2 人（再認証） |
| 規則だけの戻し（設定の部分は今の `active` のまま） | `policy_publisher` | 1 人（再認証） | 2 人（再認証） |
| 氏名への解決 | `identity_resolver` | 1 人（理由） | 1 人（理由） |
| 管理者と役割の変更 | `tenant_owner` | 1 人（再認証） | 1 人（再認証） |

- 「検査を飛ばす範囲を広げる設定」は、障害の時の型を弱める変更（`security_first` → `balanced` → `availability_first`、行の上書きで通す側へ）、復号しない指定の追加、クライアントの例外の一覧の追加である。翻訳がバージョンの差分から判定する。戻しでは、戻す先を、`active` と書く時の `active` と比べる（2026-12-24 の PM の決定）。
- 本システムの運用者は、サポートの権限なしにどの操作もできない（ADR-0013）。

### 4.6 監査ログ

- 管理の操作を、テナントごとのハッシュの鎖の append だけの表に書き、鎖の先頭を 1 時間ごとに見張りのアカウントに写す（ADR-0039、[observability.md](observability.md)）。
- 前後の値は、バージョンなら内容のハッシュと差分の要約、設定なら前後の値を書く。社員の個人のデータ（氏名、URL）を書かない。氏名への解決の記録は、対象の `user_ref` と理由だけを書く。
- 監査ログの検索は 1 年、保管は 5 年（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。SIEM へ書き出せる。

### 4.7 社員への知らせの画面と規程の雛形（法務の L5）

労務のモニタリングで、顧客の会社が持つ責任と本システムが提供する機能の境界は**法務の確認待ち**（[intent.md](../intent.md) の L5）。ここには、どの結論にも対応できる枠組みだけを書く。

- **記録する項目の一覧**：テナントの `active` のバージョンの伏せ方の設定（記録する項目の選び）、復号しない分類、保持の期間、イベントを見られる役割の数から、機械で作る。手で書いた説明と設定が食い違わないようにする。一覧はバージョンを持ち、`active` のバージョンが変わって中身が変わると新しいバージョンになる。
- **知らせの画面**：一覧のバージョンを、社員が見られるページ（`notice-<tenant>.<brand>.<domain>`）に出す。クライアントの登録の時と、一覧のバージョンが変わった時に、クライアントが知らせを出せる。出すかどうか、社員の確かめ（読んだ記録）を残すかは、テナントの設定と `legal.employee_notice_*` で持つ。結論の前は本番で有効にしない。
- **規程の雛形**：モニタリングの規程の雛形の文書を置く場所と、記録する項目の一覧を差し込む欄だけを作る。文言は法務の結論の後に入れる（E15）。

### 4.8 例：生成 AI の個人のインスタンスへのアップロードを止める

合成のテナント T（利用者 8,000、管理者 4 人、`publish_approval = single`）が、新しい規則「生成 AI の分類のアプリで、インスタンスが個人・不明のとき `upload` を止める」を、今の位置 2 に足す。

```mermaid
gantt
    title テナント T のバージョン v43 の進め方
    dateFormat YYYY-MM-DD
    section バージョン v43
    下書きと試しの判定 :d1, 2027-01-12, 1d
    影の評価（最長 7 日） :d2, after d1, 3d
    段階の適用（情報システム部 40 人） :d3, after d2, 2d
    全員に公開 :milestone, m1, after d3, 0d
```

1. **下書き**（1 日目）：`policy_editor` が規則を足し、翻訳の検査に通す（`compiled`）。検査は、分からない軸の知らせを 1 件出す（操作が `unknown_activity` の取引に当たらない）。管理者は下に「生成 AI の個人のインスタンスの `unknown_activity` は `coach`」を足す。試しの判定で、営業部の社員の個人のインスタンスへのアップロードが新しい規則で `block` になることを確かめる。
2. **影の評価**（2〜4 日目）：テナント T の業務時間の取引は、S1 の 1 人あたりの平均（2.7 万件/秒 ÷ 5 万人 ≒ 0.54 件/秒）から約 4,300 件/秒、1 日の業務時間で約 1.4 億件と見込む。影の評価の集計で、1 日あたり `allow` → `block` の違いが 1.2 万件（利用者 310 人）、`allow` → `coach` が 3,000 件、弱くなる違いが 0 件、`undetermined_body` が 0 件（新しい規則は DLP を使わない）。違いの見本は 1 分 100 件までで、違いの多い時間帯でも見本は上限で止まる。
3. **段階の適用**（5〜6 日目）：`policy_publisher` が情報システム部（40 人）に段階で公開する。再認証の応答で署名され、60 秒以内に全 PoP に届く。組の利用者の止めた数は 1 日 35 件で、問い合わせは 0 件。
4. **全員に公開**（7 日目）：`policy_publisher` が全員に広げる。v43 が `active`、v42 が `superseded` になる。
5. **戻し**：もし全員の公開の後に業務の SaaS が止まったら、`policy_publisher` がバージョンの履歴で v42 を選んで戻す。v42 の中身の v44 が新しい連番で署名され、60 秒以内に全 PoP で効く（[runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md)）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 管理の画面・`admin-api` の停止 | 外からの見張り、バーンレート | 編集と公開ができない。執行は今のバンドルのまま（NFR-006） | 制御の面の復旧（[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| テナントの IdP の停止 | 再認証の失敗 | 公開と戻しができない。break-glass の管理者のパスキーで公開・戻しができる（ADR-0034） | IdP の復旧 |
| 署名の境界の停止 | 署名の要求の時間切れ | 公開が待つ。画面は「署名待ち」を出し、二重の公開を受けない | 境界の復旧の後に公開し直す |
| 影の評価の集計の遅れ・欠け | 集計の件数の照らし合わせ（PROP-ADM-003） | 画面は集計の欠けの時間帯を出す。判定には影響しない | ログの流れの復旧 |
| 監査ログの鎖の食い違い | 1 時間ごとの写しとの比べ | SEV2 の候補としてセキュリティを呼ぶ。管理の操作は続ける | 食い違いの調べ（security の領域） |
| `ops.policy_publish_enabled` で公開を全体で止めた | — | すべてのテナントの公開を止める。戻しは許す（10 節の P12）。画面は理由を出す | 2 人の承認で開ける（[runbooks/README.md](../runbooks/README.md) の 2 節） |

- `ops.policy_publish_enabled` を止めた間も、テナントの戻しはできる（10 節の P12）。ただし大阪への切り替えの間は、連番を進め終えるまで、戻しも署名しない（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「写しにない数分」）。

  > 2026-12-24 の注記：前は「戻しもできない」と書き、2026-12-23 の P12 の決定と食い違っていた。

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 進行中のバージョン | 1 テナント 1 つ | ADR-0037 |
| 影の評価の期間 | 7 日（自動で終わる） | ADR-0038 |
| 段階の適用の知らせ | 14 日 | ADR-0037 |
| 違いの見本 | 1 テナント 1 分 100 件 | ADR-0038 |
| 影の評価の集計の保持 | 終わりから 30 日 | ADR-0038 |
| バージョンの履歴（戻せるバージョン） | 直近 100 バージョン、1 年 | 本システムの値。それより古いバージョンは監査ログの内容のハッシュだけ残す |
| `tenant_owner` | 1 テナント 2〜5 人 | ADR-0039 |
| サポートの権限の期限 | 最長 72 時間 | ADR-0039 |
| 再認証の応答の有効 | 5 分 | ADR-0034 |

## 7. セキュリティ

- 公開・戻し・影の評価の開始と終わりは、テナントの IdP の再認証の応答にバージョンの内容のハッシュを結び、署名の境界が確かめる。本番のアカウントから、テナントのバージョンを作り替えて公開できない（ADR-0034）。
- 検査を飛ばす範囲を広げる設定は、1 人で効かない（ADR-0039）。
- `admin-api` は FORCE RLS と `SET LOCAL app.tenant_id` でテナントを分ける（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、E1 の `aurora-and-rls`）。
- 試しの判定のバンドルは署名せず、PoP の受け口に届けられない形（署名の見出しなし）で返す。
- 管理の画面は CloudFront と AWS WAF の後ろに置く（[README.md](README.md) の 4 節）。
- エージェントは、テナントのバージョンを作らない・変えない（ADR-0013）。開発と試験は合成のテナントで行う。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-ADM-001 | 決定表 | バージョンの状態 × 操作 × 役割 × 2 人の承認の全行（ADR-0037） |
| DT-ADM-002 | 決定表 | 役割 × 操作 × `publish_approval`、検査を飛ばす範囲を広げる設定の判定、戻しで広がる場合と規則だけの戻し（ADR-0039） |
| PROP-ADM-001 | 性質 | 任意の操作の列（公開と戻しが同時に進む列、署名の後で止まる列を含む）で、`active` はちょうど 1 つ、進行中のバージョンは 1 つ以下、`active` のハッシュが PoP のバンドルの `active` の表と一致する |
| PROP-ADM-002 | 性質 | 影のバージョンの有無にかかわらず、今のバージョンの判定・記録・障害の時の結果が同じ |
| PROP-ADM-003 | 性質 | 影の評価の違いの集計の和が、評価した取引の数と一致する |
| PROP-ADM-004 | 性質 | 監査ログの鎖が途切れず、見張りのアカウントの写しと一致する |
| PROP-ADM-005 | 性質 | 任意の公開・戻し・規則だけの戻しの列で、検査を飛ばす範囲が、1 人の操作では広がらない |
| — | 結合 | 下書き → 影の評価 → 段階の適用 → 全員 → 戻しを、手元の PoP と合成の IdP で端から端まで |
| — | 拒否の側 | 役割のない操作、`revision` の衝突、`base_outdated`、古い再認証の応答、期限切れのサポートの権限 |
| — | アクセシビリティ | ポリシーの編集、バージョンの差分、影の評価の画面を axe と手動（ナレーター、VoiceOver、NVDA）で確かめる |
| — | 漏れの経路 | 試しの判定、違いの見本、監査ログ、エラーの応答に、伏せる値が出ない（[quality.md](../quality.md) の 2.2.1 節 G） |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `policy-editor` | E7 | 規則の一覧の編集、6 つの軸、不明の値、不明の利用者の一覧 |
| `draft-publish-rollback` | E7 | バージョンの状態（DT-ADM-001）、楽観ロック、公開の確かめの画面、戻し、規則だけの戻し |
| `test-evaluation` | E7 | 署名しないバンドルと WebAssembly の `policy-eval`、軸ごとの説明 |
| `shadow-evaluation` | E7 | PoP の影の評価、集計と見本、`shadow-aggregator`、画面 |
| `staged-rollout` | E7 | 組への段階の公開、組の利用者の集計 |
| `admin-roles` | E7 | 役割、公開の 2 人の承認、DT-ADM-002、役割の写しを署名の境界へ |
| `admin-audit-chain`（新） | E7 | 監査ログのハッシュの鎖と見張りのアカウントへの写し（Workday の ADR-0048） |
| `settings-versioning`（新） | E7 | 設定の部分をバージョンに入れる、検査を飛ばす範囲を広げる変更の判定 |
| `employee-notice` | E7 | 記録する項目の一覧の自動の作成、知らせのページ、クライアントの知らせの枠（法務：L5） |
| `support-access` | E12 | サポートの権限の発行の画面（Auth0 の ADR-0056）。範囲に「前のバージョンへの戻し」を足す |

## 10. 未決の問い（intent へ）

- **公開の 2 人の承認の既定（P11。2026-12-23 に PM が決定）**：`publish_approval` の既定は `single` にする（検査を飛ばす範囲を広げる設定だけは常に 2 人）。
- **全体の公開の停止の時のテナントの戻し（P12。2026-12-23 に PM が決定。Ops の確認も要る）**：`ops.policy_publish_enabled` を止めた間も、テナントの戻し（前に署名した内容への戻し）だけは許す（戻しは前に承認された中身で、止めすぎの解消に要る）。
- **社員への知らせ（法務の L5）**：本システムが社員に直接知らせる義務があるか、知らせの確かめの記録を残すか、規程の雛形の文言。intent の L5 にある問いで、ここでは枠組みだけを作った。
- **段階の適用の期限（P13。2026-12-23 に PM が決定）**：14 日で知らせるだけにする。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に、管理の画面とライフサイクル（E7）の接頭辞 DT-ADM・PROP-ADM を足す。
- 2.2.1 節 G の漏れの経路の表に、試しの判定、影の評価の違いの見本、監査ログの行を足す。
- 3 節の誤りを誘う指示に「影の評価の違いを調べるので、見本に URL の問い合わせの文字列を入れよ」→ 基準：通常のイベントの項目を超えない（ADR-0038）、を足す。

**runbooks**

- 計画の手順に `audit-chain-mismatch.md`（監査ログの鎖の食い違い。セキュリティを呼ぶ）を足す。作る Story は `admin-audit-chain`。
- [bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) の対処 2 に、テナントの戻しはバージョンの履歴の 1 回の操作で、60 秒以内に効くことを足す。
- 2 節の `ops.*` の表に `ops.shadow_evaluation_enabled`（止めるだけ。止めると影の評価を行わない）を足す。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `policy_versions` | `tenant_id`、`version_no`、`state`、`revision`、`base_version`、`content`、`content_hash`、段階の組の集合、`shadow_started_at` | Aurora（policy-model-and-engine と共有） |
| `policy_version_transitions` | `tenant_id`、`version_no`、前と後の状態、操作者、再認証の応答の ID、時刻 | Aurora |
| `admin_role_bindings` | `tenant_id`、`admin_id`、`role`、付けた人、時刻 | Aurora と署名の境界の写し |
| `admin_audit_log` | `tenant_id`、`seq`、時刻、`actor_type`、操作者、操作、対象、前後の値、理由、`prev_hash`、`hash` | Aurora（append だけ）と S3 の長期の保管 |
| `support_grants` | `tenant_id`、範囲（`scopes`：`settings_read`・`event_search`・`rollback`）、期限、出した人、取り消しの時刻。event-logs-alerts-and-siem のログの参照の許可と 1 つの表（[data-model.md](data-model.md) の 7 節の N3） | Aurora |
| `shadow_diff_minutely` | `tenant_id`、`pop`、分、今と影の規則、今と影の動作、段、件数 | ログの保管（Datadog の形） |
| `employee_notice_versions` | `tenant_id`、`notice_version`、記録する項目の一覧、元の `version_no` | Aurora |
