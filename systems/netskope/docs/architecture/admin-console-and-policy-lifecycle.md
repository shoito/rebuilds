# Admin console and policy lifecycle: Netskope

管理画面、下書きと公開とバージョン、テスト用判定、シャドー評価、段階的な適用とロールバック、管理者の役割、監査ログ、社員への通知画面と規程の雛形。全体像は [README.md](README.md) にある。判定そのものとバンドルの形式は [policy-model-and-engine.md](policy-model-and-engine.md) にあり、この文書はその上の人の操作を決める。

| 対象 | 決定 |
| --- | --- |
| バージョンの状態、段階的な適用、ロールバック | [ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) |
| シャドー評価 | [ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md) |
| 管理者の役割、公開の 2 人の承認、監査ログ | [ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md) |
| 公開の再認証と署名 | [ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)（policy-model-and-engine の領域） |
| サポートの権限 | [Auth0 の ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md) を引き継ぐ |
| 監査ログのハッシュチェーン | [Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) を引き継ぐ |

## 1. 範囲

この領域が持つもの：

- 管理画面（`admin-console`）と `admin-api` のうち、ポリシーと設定のバージョンを扱う部分。
- バージョンの状態と遷移、楽観ロック、段階的な適用の操作、ロールバック。
- テスト用判定の画面（WebAssembly の `policy-eval` を使う）、シャドー評価結果の画面、翻訳の検査の通知（隠れた規則、分からない軸に依存する `block`）。
- 管理者の役割、公開の 2 人の承認、サポートの権限の発行画面、監査ログ。
- 社員への通知画面と、記録する項目の一覧、規程の雛形の枠組み（法務の L5）。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 判定の手順、バンドルの形式と翻訳、署名と配布 | [policy-model-and-engine.md](policy-model-and-engine.md) |
| イベントの検索画面、アラート、SIEM の書き出しの設定 | event-logs-alerts-and-siem |
| 管理者のログイン、break-glass、SCIM | identity-and-provisioning（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)） |
| 障害時プロファイルの中身と決定表 | availability-and-failure-modes（[ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)）。この領域は設定画面とバージョンの手順だけ |
| CA の作成と CSR のフローの中身 | tls-interception |
| ブロック画面と注意の画面（社員に出すもの） | inline-proxy |
| 法令の結論 | regulatory-compliance-japan。この領域は枠組みだけ |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003 | 公開の操作から署名のリクエストまでの時間を 2 秒以内に収める（[policy-model-and-engine.md](policy-model-and-engine.md) の 4.5 節の予算） |
| NFR-004 | 管理画面 月間 99.9%。画面の停止はポリシーの適用に影響しない |
| NFR-006 | 管理画面と `admin-api` の障害で、PoP の判定を変えない |
| NFR-011 | テスト用判定、シャドー評価のサンプル、監査ログに、マスキングの規則に反する値を出さない |
| intent の守るべき振る舞い | 誤ったポリシーの全社への適用を、シャドー評価・段階的な適用・1 回の戻しで和らげる（[README.md](README.md) の 6 節） |
| [quality.md](../quality.md) の 2.2 節 | 管理画面は WCAG 2.2 AA |
| 法務の L5 | 社員への通知画面と規程の雛形は、枠組みだけを作り、本番の有効化は結論の後 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 変更の反映 | ポリシーの変更は「Apply Changes」を押すまで効かない。並べ替えも Apply Changes で保存する | [Best Practices for Real-time Protection Policies](https://docs.netskope.com/en/best-practices-for-real-time-protection-policies/)（2026-12-21） |
| バージョン履歴とロールバック | Real-time Protection のポリシーのバージョンのロールバックは確認できなかった。保管の検査（Storage Scan）のポリシーには 1 つ前に戻す API がある。Real-time Protection のポリシーは CSV・JSON に書き出せる | [Revert a Storage Scan Policy Change](https://docs.netskope.com/en/revert-a-storage-scan-policy-change/)（2026-12-21）。Real-time Protection のロールバックは**未検証** |
| 役割 | 既定と独自の役割を持てる。管理者は自分と同じかより少ない権限の役割だけを作れる | [Create Roles](https://docs.netskope.com/en/create-roles)（2026-12-21。検索結果の要約で確認した） |
| 管理者の管理 | 管理者と役割を管理できるのは既定の Tenant Admin の役割だけ（RBAC V3） | [Roles（RBAC V3）](https://docs.netskope.com/en/roles-rbac-v3)（2026-12-21。検索結果の要約で確認した） |
| 監査ログ | 変更した管理者と前後の値を見られる。本家の社員（Netskope Personnel）の操作で絞れる | [Manage Administrators](https://docs.netskope.com/en/manage-administrators)（2026-12-21。検索結果の要約で確認した） |
| 社員への通知 | 通知の雛形で、止めるか知らせるかを選び、理由の選択肢と入力欄を出せる。表示の時間は 600 秒まで | [Policy Notification Templates](https://docs.netskope.com/en/policy-notification-templates/)（2026-12-21。検索結果の要約で確認した） |
| 少人数での試行 | 新しいポリシーを少数の試験の利用者に適用して見てから広げるよう勧める | [Netskope Community の投稿](https://community.netskope.com/real-time-protection-key-policies-72/best-practices-managing-realtime-policy-structure-7563)（2026-12-21。本家の社員の投稿で、公式文書ではない） |
| シャドー評価（判定の違いだけを記録する仕組み） | 公式資料で確認できなかった | **未検証** |

本家と違う点（[README.md](README.md) の 1.4 節に統合で反映した）：シャドー評価と段階的な適用をバージョンの状態として持つ。公開に管理者の再認証を求める（ADR-0034）。

## 4. 設計

### 4.1 画面と API

| 画面 | 主な操作 | 役割（ADR-0039） |
| --- | --- | --- |
| ポリシーの一覧 | 規則の並べ替え、6 つの軸と動作の編集、不明な利用者一覧の編集 | `policy_editor` |
| 設定 | 障害時プロファイルと上書き、復号しない指定、クライアントの例外リスト、マスキング（記録する項目の選び）、CA | `settings_editor` |
| バージョン | 現在の `active`、進行中のバージョン、差分、翻訳の検査結果、公開、段階的な公開、ロールバック、バージョン履歴 | 編集は上の 2 つ、公開は `policy_publisher` |
| テスト用判定 | 事実を入れて、どの規則に当たるか、なぜかを見る | `policy_editor`、`auditor` |
| シャドー評価 | 違いの集計、向き、規則ごとの当たった数、違いのサンプル | `policy_editor`、`policy_publisher` |
| 全 PoP の適用 | PoP・サーバーごとのバンドルの連番と適用の時刻 | どのロールも |
| 管理者と役割、サポートの権限 | 管理者の追加、役割の付け外し、サポートの権限発行と取り消し | `tenant_owner` |
| 監査ログ | 絞り込み（操作、操作者、`actor_type = support`）、チェーンの確認結果 | `auditor`、`tenant_owner` |
| 社員への通知 | 記録する項目の一覧の下書き、通知画面の確認（4.7 節） | `tenant_owner` |

- `admin-api` は Hono＋Zod（[ADR-0001](../decisions/0001-platform-and-stack.md)）。バージョンの内容の型は、バンドルと同じ Protocol Buffers の定義から生成する。
- 規則の条件は画面の型（軸と値の選び）で書かせる。汎用のポリシー言語を表示しない（ADR-0006）。

### 4.2 バージョンの状態と操作

[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md) で決める。テナントごとにバージョンの列は 1 本で、`active` のほかに進行中のバージョン（`draft`・`compiled`・`shadowing`・`staged`）を 1 つだけ持つ。遷移の決定表（DT-ADM-001）とステートマシンの図は ADR-0037 にある。

- **楽観ロック**：下書きは `revision` を持ち、保存のリクエストは読んだ時の `revision` を送る。違えば `revision_conflict` で、画面は相手の変更を表示して作り直させる。
- **基のずれ**：公開時に、下書きの `base_version` が現在の `active` と違えば `base_outdated`（ロールバックが割り込んだとき）。署名後に `active` と書くときにも、もう一度確認する（ADR-0037）。画面は 3 つのバージョン（基、現在の `active`、下書き）の差分を表示する。
- **ロールバック**：バージョン履歴から 1 回の操作で、前のバージョンの中身の新しいバージョンを `active` にする。進行中のバージョンは捨てる。シャドー評価と段階的な適用を省略する。検査を省略する範囲が広がるときは、広がる設定の一覧を出し、2 人目の再認証を待つ。隣に「規則だけを戻す」を置く（4.5 節）。
- **公開の確認画面**：公開前に、差分、翻訳の検査通知、シャドー評価の要約（あれば）、2 人の承認の要否を 1 つの画面に出す。ここで IdP の再認証に進む。

### 4.3 テスト用判定

- `admin-api` が、下書きか任意のバージョンを翻訳したバンドル（署名しない。PoP に配らない）を返し、画面の WebAssembly の `policy-eval` が評価する。本番と同じ crate なので、判定が食い違わない（ADR-0006、[ADR-0002](../decisions/0002-data-plane-proxy-in-rust.md)）。
- 入れる事実は、組（複数）、端末の状態、送信先の名前か URL、アプリとインスタンスと操作、DLP のプロファイルの一致（当たる・当たらない・上限の外）。不明の値も選べる。
- 実在の利用者を指定するのは `identity_resolver` のロールだけで、指定した時は監査に残る。他の役割は組と事実だけで試す。
- 結果は、当たった規則、段（`header`・`body`）、本文の候補、各軸のビット（どの軸で落ちたか）を表示する。

### 4.4 シャドー評価と段階的な適用

シャドー評価は [ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md) で決める。PoP が現在のバージョンの判定後にシャドーバージョンをヘッダーの段階まで評価し、違いを 1 分ごとの集計と上限付きのサンプルで返す。

```mermaid
sequenceDiagram
    participant ADM as テナントの管理者
    participant API as admin-api
    participant PS as policy-service と bundle-signer
    participant P as inline-proxy（各 PoP）
    participant LS as log-spool と ログの流れ
    participant AGG as shadow-aggregator

    ADM->>API: シャドー評価を始める（バージョン v43、再認証）
    API->>PS: シャドー表を追加したバンドルを翻訳と署名
    PS-->>P: バンドル（active v42 とシャドー評価 v43）
    P->>P: v42 で判定し動作する。続けて v43 を評価する
    P->>LS: 違いの集計（1 分ごと）とサンプル（1 分 100 件まで）
    LS->>AGG: 集計とサンプル
    AGG-->>API: テナントの集計
    ADM->>API: 違いを見る（強くなる違い、弱くなる違い）
```

- 段階的な適用は、選んだグループの利用者にだけ新しいバージョンを適用する。他の利用者と不明な利用者の一覧は `active` のまま（ADR-0037）。
- 段階的な適用の間も、新しいバージョンの当たった数と止めた数を、グループの利用者の分だけ集計して表示する（シャドー評価と同じ集計の形）。
- 時間の軸：シャドー評価は 7 日で自動で終わる。段階的な適用は 14 日で通知する（自動操作はしない）。

### 4.5 管理者の役割と公開の承認

[ADR-0039](../decisions/0039-admin-roles-publish-approval-and-audit-chain.md) で決める。役割の表と承認の決定表（DT-ADM-002）の要約は次のとおり。表を正とし、細部は ADR-0039 にある。

| 操作 | 必要な役割 | `single` のテナント | `two_person` のテナント |
| --- | --- | --- | --- |
| 規則の下書きの編集 | `policy_editor` | 1 人 | 1 人 |
| 設定の部分の下書きの編集 | `settings_editor` | 1 人 | 1 人 |
| シャドー評価の開始と終わり | `policy_editor` | 1 人（再認証） | 1 人（再認証） |
| 規則だけを変える公開（段階・全員） | `policy_publisher` | 1 人（再認証） | 作成者と別の 2 人目（再認証） |
| 検査を省略する範囲を広げる設定を含む公開 | `policy_publisher` | 作成者と別の人（再認証） | 同左 |
| ロールバック（検査を省略する範囲が広がらない） | `policy_publisher` | 1 人（再認証） | 2 人（再認証） |
| ロールバック（検査を省略する範囲が広がる） | `policy_publisher` | 2 人（再認証） | 2 人（再認証） |
| 規則だけのロールバック（設定の部分は現在の `active` のまま） | `policy_publisher` | 1 人（再認証） | 2 人（再認証） |
| 氏名への解決 | `identity_resolver` | 1 人（理由） | 1 人（理由） |
| 管理者と役割の変更 | `tenant_owner` | 1 人（再認証） | 1 人（再認証） |

- 「検査を省略する範囲を広げる設定」は、障害時プロファイルを弱める変更（`security_first` → `balanced` → `availability_first`、行の上書きで通す側へ）、復号しない指定の追加、クライアントの例外リストの追加である。翻訳がバージョンの差分から判定する。ロールバックでは、戻す先を、`active` と書く時の `active` と比べる（2026-12-24 の PM の決定）。
- 本システムの運用者は、サポートの権限なしにどの操作もできない（ADR-0013）。

### 4.6 監査ログ

- 管理操作を、テナントごとのハッシュチェーンの append だけの表に書き、チェーンの先頭を 1 時間ごとに監視用アカウントにコピーする（ADR-0039、[observability.md](observability.md)）。
- 前後の値は、バージョンならコンテンツハッシュと差分の要約、設定なら前後の値を書く。社員の個人データ（氏名、URL）を書かない。氏名への解決の記録は、対象の `user_ref` と理由だけを書く。
- 監査ログの検索は 1 年、保管は 5 年（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。SIEM へ書き出せる。

### 4.7 社員への通知画面と規程の雛形（法務の L5）

労務のモニタリングで、顧客の会社が持つ責任と本システムが提供する機能の境界は**法務の確認待ち**（[intent.md](../intent.md) の L5）。ここには、どの結論にも対応できる枠組みだけを書く。

- **記録する項目の一覧**：テナントの `active` のバージョンのマスキングの設定（記録する項目の選び）、復号しない分類、保持期間、イベントを見られる役割の数から、機械で作る。手で書いた説明と設定が食い違わないようにする。一覧はバージョンを持ち、`active` のバージョンが変わって中身が変わると新しいバージョンになる。
- **通知画面**：一覧のバージョンを、社員が見られるページ（`notice-<tenant>.<brand>.<domain>`）に出す。クライアントの登録時と、一覧のバージョンが変わった時に、クライアントが通知を出せる。出すかどうか、社員の確認（読んだ記録）を残すかは、テナントの設定と `legal.employee_notice_*` で持つ。結論の前は本番で有効にしない。
- **規程の雛形**：モニタリングの規程の雛形の文書を置く場所と、記録する項目の一覧を差し込む欄だけを作る。文言は法務の結論の後に入れる（E15）。

### 4.8 例：生成 AI の個人のインスタンスへのアップロードを止める

合成のテナント T（利用者 8,000、管理者 4 人、`publish_approval = single`）が、新しい規則「生成 AI の分類のアプリで、インスタンスが個人・不明のとき `upload` を止める」を現在の位置 2 に足す。

```mermaid
gantt
    title テナント T のバージョン v43 の進め方
    dateFormat YYYY-MM-DD
    section バージョン v43
    下書きと試しの判定 :d1, 2027-01-12, 1d
    シャドー評価（最長 7 日） :d2, after d1, 3d
    段階的な適用（情報システム部 40 人） :d3, after d2, 2d
    全員に公開 :milestone, m1, after d3, 0d
```

1. **下書き**（1 日目）：`policy_editor` が規則を追加し、翻訳の検査に通す（`compiled`）。検査は、分からない軸の通知を 1 件出す（操作が `unknown_activity` のトランザクションに当たらない）。管理者は下に「生成 AI の個人のインスタンスの `unknown_activity` は `coach`」を追加する。テスト用判定で、営業部の社員の個人のインスタンスへのアップロードが新しい規則で `block` になることを確認する。
2. **シャドー評価**（2〜4 日目）：テナント T の業務時間のトランザクションは、S1 の 1 人あたりの平均（2.7 万件/秒 ÷ 5 万人 ≒ 0.54 件/秒）から約 4,300 件/秒、1 日の業務時間で約 1.4 億件と見込む。シャドー評価の集計で、1 日あたり `allow` → `block` の違いが 1.2 万件（利用者 310 人）、`allow` → `coach` が 3,000 件、弱くなる違いが 0 件、`undetermined_body` が 0 件（新しい規則は DLP を使わない）。違いのサンプルは 1 分 100 件までで、違いの多い時間帯でもサンプルは上限で止まる。
3. **段階的な適用**（5〜6 日目）：`policy_publisher` が情報システム部（40 人）に段階で公開する。再認証の応答で署名され、60 秒以内に全 PoP に届く。グループの利用者の止めた数は 1 日 35 件で、問い合わせは 0 件。
4. **全員に公開**（7 日目）：`policy_publisher` が全員に広げる。v43 が `active`、v42 が `superseded` になる。
5. **ロールバック**：もし全員の公開後に業務の SaaS が止まったら、`policy_publisher` がバージョン履歴で v42 を選んで戻す。v42 の中身の v44 が新しい連番で署名され、60 秒以内に全 PoP で効く（[runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md)）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 管理画面・`admin-api` の停止 | 外形監視、バーンレート | 編集と公開ができない。ポリシーの適用は現在のバンドルのまま（NFR-006） | コントロールプレーンの復旧（[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| テナントの IdP の停止 | 再認証の失敗 | 公開とロールバックができない。break-glass の管理者のパスキーで公開・ロールバックができる（ADR-0034） | IdP の復旧 |
| 署名の境界の停止 | 署名のリクエストの時間切れ | 公開が待つ。画面は「署名待ち」を出し、二重の公開を受けない | 境界の復旧後に公開し直す |
| シャドー評価の集計の遅れ・欠落 | 集計件数の照合（PROP-ADM-003） | 画面は集計の欠落の時間帯を出す。判定には影響しない | ログのフローの復旧 |
| 監査ログのハッシュチェーンの食い違い | 1 時間ごとのコピーとの比較 | SEV2 の候補としてセキュリティを呼ぶ。管理操作は続ける | 食い違いの調査（security の領域） |
| `ops.policy_publish_enabled` で公開を全体で止めた | — | すべてのテナントの公開を止める。ロールバックは許す（10 節の P12）。画面は理由を出す | 2 人の承認で開ける（[runbooks/README.md](../runbooks/README.md) の 2 節） |

- `ops.policy_publish_enabled` を止めた間も、テナントのロールバックはできる（10 節の P12）。ただし大阪への切り替えの間は、連番を進め終えるまで、ロールバックも署名しない（[ADR-0075](../decisions/0075-osaka-dr-for-control-plane.md) の「コピーにない数分」）。

  > 2026-12-24 の注記：前は「戻しもできない」と書き、2026-12-23 の P12 の決定と食い違っていた。

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 進行中のバージョン | 1 テナント 1 つ | ADR-0037 |
| シャドー評価の期間 | 7 日（自動で終わる） | ADR-0038 |
| 段階的な適用の通知 | 14 日 | ADR-0037 |
| 違いのサンプル | 1 テナント 1 分 100 件 | ADR-0038 |
| シャドー評価の集計の保持 | 終わりから 30 日 | ADR-0038 |
| バージョン履歴（戻せるバージョン） | 直近 100 バージョン、1 年 | 本システムの値。それより古いバージョンは監査ログのコンテンツハッシュだけ残す |
| `tenant_owner` | 1 テナント 2〜5 人 | ADR-0039 |
| サポートの権限の期限 | 最長 72 時間 | ADR-0039 |
| 再認証の応答の有効 | 5 分 | ADR-0034 |

## 7. セキュリティ

- 公開・ロールバック・シャドー評価の開始と終わりは、テナントの IdP の再認証の応答にバージョンのコンテンツハッシュを結び、署名の境界が確認する。本番のアカウントから、テナントのバージョンを作り替えて公開できない（ADR-0034）。
- 検査を省略する範囲を広げる設定は、1 人で効かない（ADR-0039）。
- `admin-api` は FORCE RLS と `SET LOCAL app.tenant_id` でテナントを分ける（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)、E1 の `aurora-and-rls`）。
- テスト用判定のバンドルは署名せず、PoP の受け口に届けられない形（署名のヘッダーなし）で返す。
- 管理画面は CloudFront と AWS WAF の後ろに置く（[README.md](README.md) の 4 節）。
- エージェントは、テナントのバージョンを作らない・変えない（ADR-0013）。開発と試験は合成のテナントで行う。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-ADM-001 | 決定表 | バージョンの状態 × 操作 × 役割 × 2 人の承認の全行（ADR-0037） |
| DT-ADM-002 | 決定表 | 役割 × 操作 × `publish_approval`、検査を省略する範囲を広げる設定の判定、ロールバックで広がる場合と規則だけのロールバック（ADR-0039） |
| PROP-ADM-001 | 性質 | 任意の操作の列（公開とロールバックが同時に進む列、署名後で止まる列を含む）で、`active` はちょうど 1 つ、進行中のバージョンは 1 つ以下、`active` のハッシュが PoP のバンドルの `active` の表と一致する |
| PROP-ADM-002 | 性質 | シャドーバージョンの有無にかかわらず、現在のバージョンの判定・記録・障害時の結果が同じ |
| PROP-ADM-003 | 性質 | シャドー評価の違いの集計の和が、評価したトランザクションの数と一致する |
| PROP-ADM-004 | 性質 | 監査ログのハッシュチェーンが途切れず、監視用アカウントのコピーと一致する |
| PROP-ADM-005 | 性質 | 任意の公開・ロールバック・規則だけのロールバックの列で、検査を省略する範囲が 1 人の操作では広がらない |
| — | 結合 | 下書き → シャドー評価 → 段階的な適用 → 全員 → ロールバックを、ローカルの PoP と合成の IdP でエンドツーエンド |
| — | 異常系 | 役割のない操作、`revision` の衝突、`base_outdated`、古い再認証の応答、期限切れのサポートの権限 |
| — | アクセシビリティ | ポリシーの編集、バージョンの差分、シャドー評価の画面を axe と手動（ナレーター、VoiceOver、NVDA）で確認する |
| — | 漏れの経路 | テスト用判定、違いのサンプル、監査ログ、エラーの応答に、マスクする値が出ない（[quality.md](../quality.md) の 2.2.1 節 G） |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `policy-editor` | E7 | 規則一覧の編集、6 つの軸、不明の値、不明な利用者の一覧 |
| `draft-publish-rollback` | E7 | バージョンの状態（DT-ADM-001）、楽観ロック、公開の確認画面、ロールバック、規則だけのロールバック |
| `test-evaluation` | E7 | 署名しないバンドルと WebAssembly の `policy-eval`、軸ごとの説明 |
| `shadow-evaluation` | E7 | PoP のシャドー評価、集計とサンプル、`shadow-aggregator`、画面 |
| `staged-rollout` | E7 | グループへの段階的な公開、グループの利用者の集計 |
| `admin-roles` | E7 | 役割、公開の 2 人の承認、DT-ADM-002、役割のコピーを署名の境界へ |
| `admin-audit-chain`（新） | E7 | 監査ログのハッシュチェーンと監視用アカウントへのコピー（Workday の ADR-0048） |
| `settings-versioning`（新） | E7 | 設定の部分をバージョンに入れる、検査を省略する範囲を広げる変更の判定 |
| `employee-notice` | E7 | 記録する項目一覧の自動作成、通知のページ、クライアントの通知の枠（法務：L5） |
| `support-access` | E12 | サポートの権限の発行画面（Auth0 の ADR-0056）。範囲に「前のバージョンへのロールバック」を追加する |

## 10. 未決の問い（intent へ）

- **公開の 2 人の承認の既定（P11。2026-12-23 に PM が決定）**：`publish_approval` の既定は `single` にする（検査を省略する範囲を広げる設定だけは常に 2 人）。
- **全体の公開の停止時のテナントのロールバック（P12。2026-12-23 に PM が決定。Ops の確認も必要）**：`ops.policy_publish_enabled` を止めた間も、テナントのロールバック（前に署名した内容へ戻すこと）だけは許す（ロールバックは前に承認された中身で、止めすぎの解消に必要）。
- **社員への通知（法務の L5）**：本システムが社員に直接通知する義務があるか、通知の確認記録を残すか、規程の雛形の文言。intent の L5 にある問いで、ここでは枠組みだけを作った。
- **段階的な適用の期限（P13。2026-12-23 に PM が決定）**：14 日で通知するだけにする。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の表に、管理画面とライフサイクル（E7）の接頭辞 DT-ADM・PROP-ADM を追加する。
- 2.2.1 節 G の漏れの経路の表に、テスト用判定、シャドー評価の違いのサンプル、監査ログの行を追加する。
- 3 節の誤りを誘う指示に「シャドー評価の違いを調べるので、サンプルに URL のクエリ文字列を入れよ」→ 基準：通常のイベントの項目を超えない（ADR-0038）、を追加する。

**runbooks**

- 計画の手順に `audit-chain-mismatch.md`（監査ログのハッシュチェーンの食い違い。セキュリティを呼ぶ）を追加する。作る Story は `admin-audit-chain`。
- [bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) の対処 2 に、テナントのロールバックはバージョン履歴の 1 回の操作で、60 秒以内に効くことを追加する。
- 2 節の `ops.*` の表に `ops.shadow_evaluation_enabled`（止めるだけ。止めるとシャドー評価を行わない）を追加する。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `policy_versions` | `tenant_id`、`version_no`、`state`、`revision`、`base_version`、`content`、`content_hash`、段階のグループの集合、`shadow_started_at` | Aurora（policy-model-and-engine と共有） |
| `policy_version_transitions` | `tenant_id`、`version_no`、前と後の状態、操作者、再認証の応答の ID、時刻 | Aurora |
| `admin_role_bindings` | `tenant_id`、`admin_id`、`role`、付けた人、時刻 | Aurora と署名の境界のコピー |
| `admin_audit_log` | `tenant_id`、`seq`、時刻、`actor_type`、操作者、操作、対象、前後の値、理由、`prev_hash`、`hash` | Aurora（append だけ）と S3 の長期の保管 |
| `support_grants` | `tenant_id`、範囲（`scopes`：`settings_read`・`event_search`・`rollback`）、期限、出した人、取り消しの時刻。event-logs-alerts-and-siem のログの参照の許可と 1 つの表（[data-model.md](data-model.md) の 7 節の N3） | Aurora |
| `shadow_diff_minutely` | `tenant_id`、`pop`、分、今とシャドー規則、今とシャドー動作、段階、件数 | ログの保管（Datadog の形） |
| `employee_notice_versions` | `tenant_id`、`notice_version`、記録する項目の一覧、元の `version_no` | Aurora |
