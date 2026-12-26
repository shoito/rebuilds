# Namespaces and sharing: Dropbox

名前空間の種類とツリーへの載せ方（マウント）、共有フォルダーの招待・参加・退出・除外、役割（持ち主・編集・閲覧）、チームスペースとチームのフォルダー、チームの外への共有の方針、容量の数え方、持ち主の移し替えを決める。

前提となる決定は次のとおり。

- テナントと名前空間、`ns_mounts`、`ns_access`、`can()`、テナントをまたぐ経路 X1〜X6（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md)）
- ジャーナルの `mount`・`unmount`、カーソルの `mount_hash`（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）
- 衝突の決定表の行 12（役割が下がった・外されたときのローカルの変更。[ADR-0006](../decisions/0006-sync-conflict-model.md)）
- 重複排除の答えと、容量を論理の大きさで数えること（[ADR-0003](../decisions/0003-dedupe-scope-and-privacy.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0024](../decisions/0024-shared-folder-mounts-and-grants.md) | 共有フォルダーは 1 つの名前空間で、参加した人のルートに「マウントのノード」として載る。マウントのノードは普通のノードと同じ `name_key` の一意と移動の規則に従う。共有フォルダーの中に共有フォルダーを作らない。権限は `ns_grants`（利用者・グループ・チームに役割）で持ち、リクエストごとに `access_version` 付きで読める名前空間の集合を求める。既存のフォルダーの共有は、新しい名前空間への移動として行う |
| [0025](../decisions/0025-team-space-and-external-sharing-policy.md) | チームのメンバーのルートはチームスペース（`team_space`）で、最上位にチームのフォルダーと、本人だけに見える本人のフォルダー（`user_root`）をマウントする。最上位は管理者だけが変える。チームのフォルダー内の制限したフォルダーは別の名前空間で、親の権限を継ぐか継がないかを持つ（深さ 4 まで）。チームの外への共有の方針は、共有フォルダー・参加・共有リンクの 3 つで持ち、狭めたら超えた付与を無効にし、広げても自動で戻さない |
| [0026](../decisions/0026-membership-lifecycle-and-quota.md) | 自分で抜けるときと、外されるときを分ける。外されたら、まず読めなくし、その後に、持ち主が許した場合だけ外した時点のスナップショットを外された人のルートへ作る。容量は名前空間の持ち主のテナントだけに論理の大きさで数え、メンバーには数えない。持ち主の移し替えは同じテナントの中だけで、テナントをまたぐ移し替えはコピーで行う |

## 1. 範囲

- 扱う：
  - 名前空間の種類、利用者のツリーの組み立て、マウントのノード
  - 権限の付与（`ns_grants`）と、読める名前空間の集合の求め方
  - 共有フォルダーの作成・招待・参加・退出・外し・共有の解除
  - チームスペース、チームのフォルダー、制限したフォルダーと権限の継承
  - チームの外への共有の方針と、変更の効き方
  - 容量の数え方、持ち主の移し替え
  - 名前空間と共有の `can()` の決定表
- 扱わない：
  - 共有リンク（[shared-links.md](shared-links.md)）
  - 名前空間をまたぐ移動・コピーのバッチの仕組み（[metadata-and-journal.md](metadata-and-journal.md)）。この文書はいつ使うかを決める
  - 外されたときのローカルのファイルの扱い（[sync-engine.md](sync-engine.md)。[ADR-0006](../decisions/0006-sync-conflict-model.md) の行 12）
  - チーム・グループ・SCIM・管理の役割（[accounts-and-teams.md](accounts-and-teams.md)）
  - 監査ログの形式（[security.md](security.md)）

## 2. 要件

| 要件 | 目標 | NFR |
| --- | --- | --- |
| 漏れ | 外されたメンバー、閲覧の役割、他のテナントの人、制限したフォルダーの非メンバーに、読めない名前空間の名前・中身・有無が届いたイベント 0 件 | NFR-007、K7 |
| 取り消しの効き | 外す・方針で無効にするの確定から、その主体の新しいリクエストが拒否されるまで 5 秒以内（キャッシュの消し込みを含む） | NFR-007 |
| 参加の伝播 | 参加の確定から、参加した人のオンラインの端末に `mount` が届くまで p99 5 秒 | NFR-002 |
| 権限判定の速さ | 読める名前空間の集合の解決 p99 20ms（キャッシュに当たれば 2ms） | NFR-001 |
| 中身を失わない | 外された・閲覧に下がった人の手元の未送信の変更を失わない | NFR-004、[ADR-0006](../decisions/0006-sync-conflict-model.md) |
| 1 つの判定 | すべての経路が `can()` を通す | [ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) |

## 3. 本家の仕様（確認したこと）

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 名前空間 | API に名前空間の相対のパス（`ns:`）がある。内部の形は公開されていない | [HTTP API documentation](https://www.dropbox.com/developers/documentation/http/documentation)（2026-10-09 に確認） |
| 共有フォルダーの役割、入れ子の禁止、退出時のコピー | 公式資料で確認できなかった（**未検証**） | — |
| 共有フォルダーの容量の数え方、メンバーの上限 | 公式資料で確認できなかった（**未検証**。[intent.md](../intent.md) の「選定・計測で決めるもの」） | — |
| チームスペースの形、制限したフォルダー、権限の継承 | 公式資料で確認できなかった（**未検証**） | — |

本家の仕様を確認できなかったので、この文書の値はどれも本システムの決定である。本家と違うと確認できたら、[architecture/README.md](README.md) の 1.4 節に行を足す。

## 4. 名前空間とツリー

### 4.1 種類

| 種類 | 持ち主のテナント | 主な付与 | どこに載るか |
| --- | --- | --- | --- |
| `user_root` | 個人：本人のテナント。チームのメンバー：チームのテナント | 本人に `owner` | 個人：端末のツリーのルート。チームのメンバー：チームスペースの最上位（4.3 節） |
| `shared_folder` | 作った人のルートの持ち主のテナント | 作った人に `owner`、招いた人・グループに `editor`・`viewer` | 参加した人のルートか、本人のフォルダーの中 |
| `team_space` | チーム | チームの全員に `viewer`、管理者に `editor` | チームのメンバーの端末のツリーのルート |
| `team_folder` | チーム | グループ・利用者に `editor`・`viewer`。持ち主はチーム | チームスペースの最上位か、チームのフォルダーの中（制限したフォルダー） |

### 4.2 マウントのノード

ADR-0024。

- 名前空間のマウント先は、マウントする側の名前空間のノード（`kind='mount'`、`mount_ns_id`）として表す。`ns_mounts` はこのノードを引くビューにする（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) の名前空間の表の一覧の名前を残す。[data-model.md](data-model.md) の D-3）。
- マウントのノードは、普通のフォルダーと同じく `(ns_id, parent_id, name_key)` の一意に入る。名前の変更・移動は、マウントする側の名前空間の `upsert` としてジャーナルに載る（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）。マウントした名前空間の中は変わらない。
- 参加のときに同じ名前があれば、` (2)`・` (3)` を足した名前でマウントする。名前は参加した人ごとに違ってよい。
- 利用者のツリーは、ルートの名前空間から、マウントのノードを、その主体が読める名前空間だけたどって組み立てる。読めない名前空間のマウントのノードは、名前ごと返さない（4.3 節の他の人の本人のフォルダー）。
- 入れ子の規則：
  - `shared_folder` の中に `shared_folder` をマウントしない。共有フォルダーの中のフォルダーを共有しようとしたら 400 `nested_share`。
  - 共有フォルダーを含むフォルダーを共有しようとしたら 400 `contains_share`。
  - チームのフォルダー内の制限したフォルダー（`team_folder`）は、深さ 4 まで入れ子にできる。
  - 個人の `shared_folder` を、チームのフォルダーの中へ移せない（持ち主のテナントが違う。移したいときはコピー）。

### 4.3 チームのメンバーのツリー

ADR-0025。

```mermaid
flowchart TD
  TS["team_space（チームスペース）<br/>全員 viewer、管理者 editor"]
  TS --> H1["mount: 佐藤（user_root, 佐藤だけ owner）"]
  TS --> H2["mount: 鈴木（user_root, 鈴木だけ owner）"]
  TS --> F1["mount: 営業（team_folder）<br/>グループ 営業部 editor"]
  TS --> F2["mount: 全社共有（team_folder）<br/>チーム全員 viewer"]
  F1 --> R1["mount: 人事評価（team_folder, inherit=false）<br/>グループ 部長 editor"]
  H1 --> S1["mount: 取引先A（shared_folder, 他のテナント）"]
```

- チームのメンバーの `root_ns` はチームスペース。最上位には、本人のフォルダー（本人の `user_root`）と、読めるチームのフォルダーだけが見える。他のメンバーの本人のフォルダーのマウントのノードは、名前も返さない。
- 最上位は管理者だけが変えられる（チームスペースの `editor`）。メンバーが最上位にファイルを置こうとしたら 403。
- 本人のフォルダー名は、管理者が決めた表示名。本人は変えられない（チームスペースのノードのため）。
- チームのメンバーが他のテナントの共有フォルダーに参加したら、本人のフォルダーの中にマウントする。
- チームスペースは、チームのフォルダーとメンバー数のマウントのノードを持つ（3 万席で約 3 万のノード）。メンバーの追加・削除は、チームスペースのジャーナルに 1 行ずつ載る。読み取り側は、読めないマウントのノードの行を返さない。

### 4.4 制限したフォルダーと権限の継承

- チームのフォルダー内の一部の人だけのフォルダーは、別の `team_folder` の名前空間にし、`ns_grants.inherit` を持つ。
  - `inherit=true`：親の名前空間の付与に、自分の付与を足す（親で読める人は読める）。
  - `inherit=false`：自分の付与だけ（制限したフォルダー）。
- 親をたどるのは深さ 4 まで。読める名前空間の集合を求めるとき、継ぐ名前空間は親の付与を合わせて評価する（5.2 節）。
- 継承を `false` に変えたら、親だけで読めていた人は読めなくなる。外すのと同じに扱う（7 節）。

## 5. 権限の付与

### 5.1 付与

`ns_grants(tenant_id, ns_id, principal_type, principal_id, role, inherit, disabled_reason, granted_by, granted_at)`。

- `principal_type`：`user`・`group`・`team`（チームの全員）。
- `role`：`owner`・`editor`・`viewer`。`owner` は名前空間に 1 つ（`shared_folder` は利用者、`team_space`・`team_folder` はチーム）。
- `disabled_reason`：`external_policy`（方針で無効）など。無効の行は判定に使わない。アカウントの停止では書かない。役割は残し、`can()` が停止の主体を拒否する（[accounts-and-teams.md](accounts-and-teams.md) の 12 節）。
- `ns_access`（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) の RLS の外の表）は、`ns_grants` から作る「主体 → 名前空間、役割、持ち主のテナント」のコピーで、`packages/access` だけが書く。主体は `user`・`group`・`team` のまま持ち、利用者ごとに展開しない（グループ 1 つに 1 万人いても 1 行）。

### 5.2 読める名前空間の集合

ADR-0024。

```mermaid
flowchart TD
  A["actor"] --> G["actor の主体の集合<br/>user, 属するグループ（入れ子なし）, チーム"]
  G --> Q["ns_access から、主体の集合の行を引く"]
  Q --> I["inherit=true の名前空間は、親の行も評価（深さ 4）"]
  I --> M["名前空間ごとに役割の最大"]
  M --> P["チームの外への上限（6 節）で min"]
  P --> D["端末の状態（切り離された端末は空）"]
  D --> R["{ns_id → role} と access_version"]
```

- 結果を Valkey に `acc:<actor>:<access_version>` で 10 分持つ。`access_version` は、主体に関わる付与・グループ・方針・端末の変更で上げる番号（アカウントの行に持つ）。変更の確定で上げ、上げた後のリクエストは古いキャッシュを使わない（2 節の 5 秒）。
- `app.ns_ids` に入れるのは、この集合のうち、リクエストが触れる名前空間だけ（1,000 以下。[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md)）。
- カーソルの `mount_hash`（[ADR-0005](../decisions/0005-namespace-journal-and-cursors.md)）は、この集合のうち、利用者のツリーに載る名前空間と役割から作る。

### 5.3 `can()` の決定表

DT-NS-001。`R` は 5.2 節の役割（`none` を含む）。上の行から適用する。

| 操作 | 許す条件 |
| --- | --- |
| `read`（一覧、中身、プレビュー、検索結果） | `R ≥ viewer` |
| `write`（作成・変更・移動・名前の変更・削除） | `R ≥ editor`。`team_space` の最上位は管理者だけ |
| `restore`（ファイル・フォルダーの復元） | `R ≥ editor` |
| `rewind`（名前空間・フォルダーの巻き戻し） | `user_root`・`shared_folder`：`R = owner`。`team_folder`：`R ≥ editor` とチームの管理者（[versions-and-recovery.md](versions-and-recovery.md) と揃えた） |
| `invite`（利用者・グループを追加する） | `shared_folder`：`R ≥ editor` かつ名前空間の方針 `members_can_invite`（既定 `editor`）。`team_folder`：管理者 |
| `change_role`・`remove_member` | `shared_folder`：`R = owner`、または `editor` で方針 `editors_can_manage`（既定 なし）。`team_folder`：管理者 |
| `unshare`（共有の解除） | `R = owner` |
| `transfer_owner` | `R = owner`、相手は同じテナントの `editor`（9 節） |
| `leave` | `R ∈ {editor, viewer}`。`owner` は移し替えるか解除する。チームのフォルダーからは抜けられない（選択型同期でローカルから外す） |
| `create_link` | [shared-links.md](shared-links.md) の DT-LINK-001 |
| 外への招待 | 上の条件かつ 6 節の方針 |

- `packages/access` の外で役割の文字列を比べない（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) の lint）。

## 6. チームの外への共有の方針

ADR-0025。`team_policies` に持つ。値は本システムの既定。

| 設定 | 選択肢 | 既定 | 効く場所 |
| --- | --- | --- | --- |
| `external_share_out` | チームの名前空間に外の人を招ける・閲覧だけ招ける・招けない | 招ける | `invite`、付与の上限 |
| `external_join_in` | メンバーが外の共有フォルダーに参加できる・できない | できる | 招待の受け入れ |
| `external_links` | [shared-links.md](shared-links.md) の 6 節 | — | リンクの作成と解決 |
| `allow_keep_copy` | 外されたメンバー・抜けたメンバーがコピーを持てる | 持てない | 7 節 |
| `members_can_create_shared_folders` | メンバーが本人のフォルダーの中を共有できる | できる | `invite` |

- 「外の人」は、主体のテナントが名前空間の持ち主のテナントと違うこと。チームのメンバーでない個人のアカウントは外の人。
- **狭めたとき**：上限を超える `ns_grants` の行を `disabled_reason='external_policy'` にし、7 節の「外す」と同じ手順で `unmount` を書く。1,000 行ずつ流す。参加できなくなったメンバーの、外の共有フォルダーのマウントも同じく外す。
- **広げたとき**：無効にした行を自動で戻さない。持ち主が付け直す。何も知らせずに広がることを避けるため。
- 方針変更は監査ログに書く（[security.md](security.md)）。

## 7. 参加・退出・除外

ADR-0024・0026。

### 7.1 招待の状態

```mermaid
stateDiagram-v2
    [*] --> pending: invite
    pending --> accepted: invitee accepts
    pending --> declined: invitee declines
    pending --> revoked: inviter or owner revokes
    pending --> expired: 30 days
    pending --> blocked: policy forbids (either side)
    accepted --> [*]
```

- アカウントのないメールアドレスへの招待は、招待のトークン（`<brand>_inv_` の形、ハッシュで持つ。[data-model.md](data-model.md) の D-18）をメールで送り、アカウントを作って受けたときに有効にする。トークンは招待の ID から作るので、メールを送り直しても同じリンクになる。相手のアドレスは、メールを送り直せるように、招待が `pending` の間だけ暗号化して持つ。その後はハッシュだけを残す（[data-model/namespaces-and-membership.md](data-model/namespaces-and-membership.md) の 2.5 節）。
- **招待を受けられるのは、宛先の本人だけである**（2026-12-26 に決定）。リンクを転送された人が、本人の代わりに参加するのを防ぐ。
  - メールの招待は、ログインしているアカウントの確認済みのアドレスが、招待の宛先と同じ時だけ受けられる。違えば 403（`invitation_email_mismatch`）を返し、宛先のアドレスでログインするか、アカウントを作るよう案内する。
  - アカウントのある相手への招待は、そのアカウント（`invitee_account_id`）だけが受けられる。
  - 宛先が、本人が変更する前のアドレスなら、現在のアドレスあてに招待し直してもらうよう案内する（[accounts-and-teams.md](accounts-and-teams.md) の 5.6 節）。
  - 招待した人の名前とフォルダー名は、宛先の本人がログインした後にだけ表示する。招待のメールには、招待した人のメールアドレスだけを載せる（[data-model/stores.md](data-model/stores.md) の 3 節）。
- チームのフォルダーは招待を経ない。グループに付与すれば、メンバーのチームスペースに載る。
- 受け入れは、招かれた人のテナントのコンテキストで、本人のルートにマウントのノードを `mount` として書く（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) の X5）。

### 7.2 自分で抜ける・外される・共有の解除

| 操作 | 権限の順 | 手元（[sync-engine.md](sync-engine.md)） | コピー |
| --- | --- | --- | --- |
| 自分で抜ける（`leave`） | 本人の付与を消す → `access_version` を上げる → 本人のルートに `unmount` | 変えていないファイルは消す。ローカルで変えたファイルは「`<Brand>` に保存できなかった変更」へ（[ADR-0006](../decisions/0006-sync-conflict-model.md) の行 12） | 本人が「コピーを残す」を選び、方針（`allow_keep_copy`。個人の名前空間は常に可）が許せば、抜けた時点のスナップショットを本人のルートに作る |
| 外される（`remove_member`） | その人あての待っている招待を `revoked` にする → 付与を消す → `access_version` → `unmount`（X5） | 同上 | 持ち主が外すときに「コピーを残すことを許す」（既定 なし）を選び、方針が許したときだけ |
| 共有の解除（`unshare`） | 待っている招待をすべて `revoked` にする → すべての付与を消す（持ち主を除く）→ 各メンバーに `unmount` | 同上 | 持ち主が許したときだけ、各メンバーにコピー |
| 方針で無効 | 6 節 | 同上 | 作らない |

- **待っている招待を付与より先に切る。** 招待を切ることと付与を消すことは、1 つのトランザクションにする。招待は、アカウントあてと、確認済みのメールアドレスあての両方を切る。受けるほうは、`pending` の招待を 1 つの `UPDATE` で `accepted` にし、同じトランザクションで付与を書く。前は、外す前に送った別の招待や、共有を解く前の招待を受けると、また読めた（使い捨てのモデルで確認した）。
- **読めなくするのを先にする。** コピーは、読めなくした後に、`restore-runner` がシステムの作業として作る。外した時点の `ns_seq`（S）を記録し、S の時点のツリーをコピーする。コピーの作業は、持ち主の許可を監査ログに残す。
- コピーは、名前空間をまたぐコピーのバッチ（[metadata-and-journal.md](metadata-and-journal.md)）で作る。ブロックは、コピー先のテナントが違えば X1 でコピーする（コピーの時点で読めていた中身なので漏れない）。コピーはコピー先の容量に数える（8 節）。
- コピーを作らないとき、外された人の手元の変えていないファイルは消える。変えたファイルだけが残る。
- 持ち主は抜けられない。持ち主のアカウント削除は、共有の解除と同じに扱う（メンバーへのコピーは作らない）。チームのメンバーの退職は [accounts-and-teams.md](accounts-and-teams.md) で扱い、本人のフォルダーはチームに残る。

## 8. 容量

ADR-0026。

- 容量は**名前空間の持ち主のテナント**に、論理の大きさ（削除していないファイルの現在のリビジョンの大きさの和）で数える。メンバーの容量には数えない。
- バージョン履歴と削除したファイルは数えない（保持期間内の中身は、本システムの費用として持つ）。プランの約束の文言は法務の L6 の後。
- 数え方：
  - `packages/committer` が、commit ごとに名前空間の `logical_bytes` を差分で増減する（同じトランザクション）。
  - `quota` の Worker が 1 分ごとに、テナントが持つ名前空間の和を `tenant_usage` に書く。
  - commit は、大きさを増やす操作のとき、`tenant_usage.bytes + 今の commit の増分 ≤ 上限 + 余裕` を確認する。余裕は min(1 GiB, 上限の 1%)。1 分の遅れの間の超過をこの余裕で引き受ける。
  - 超えたら、大きさを増やす操作を 507 `owner_quota_exceeded` で拒否する。削除と、大きさの増えない変更は受ける。
- 共有フォルダーのメンバーが書いて持ち主の容量を超えたら、メンバーにも同じエラーを返す。持ち主の容量の正確な値はメンバーに表示しない。
- 重複排除で減った量は表示しない（[ADR-0003](../decisions/0003-dedupe-scope-and-privacy.md)）。

## 9. 持ち主の移し替え

ADR-0026。

- 名前空間の持ち主のテナントは、作ってから変えない。テナントの行（ブロックの S3 のキー、RLS の `tenant_id`）を書き換えないため。
- `transfer_owner` は、同じテナントの中の `editor` へだけ行う（個人のテナントは 1 人なので、個人の共有フォルダーは移せない）。
- テナントをまたいで持ち主を変えたいとき（個人から会社のチームへ移す）は、新しい名前空間へのコピー（7.2 節のコピーと同じバッチ）を作り、メンバーを付け直し、古い名前空間を解除する。画面では「移し替え（コピーを作る）」として示す。
- 個人のアカウントからチームへの移行（[accounts-and-teams.md](accounts-and-teams.md)）では、本人の `user_root` と本人が持つ共有フォルダーをこのコピーで移す。

## 10. 既存のフォルダーの共有

ADR-0024。

1. 利用者が自分のルートのフォルダー F を共有する。`can(actor, invite)` と 4.2 節の入れ子の規則を確認する。
2. 新しい `shared_folder` の名前空間 N を作り、F の子孫を N へ移す。名前空間をまたぐ移動のバッチ（[metadata-and-journal.md](metadata-and-journal.md)）を使い、`node_id` を保つ（[ADR-0008](../decisions/0008-node-identity-and-names.md)）。
3. F の場所にマウントのノードを置き、F のノードを消す（同じ `name_key` のため、同じトランザクションで入れ替える）。
4. 招待を送る。

- 10 万ファイルのフォルダーの共有は数分かかる。途中の状態を端末に表示しない形は [metadata-and-journal.md](metadata-and-journal.md) で決める。共有の操作状態（`preparing`・`ready`・`failed`）を画面に出す。
- 共有の解除は逆にしない（N の中身を F へ戻さない）。持ち主のルートのマウントのノードは残し、メンバーだけを外す。

## 11. 障害のときの振る舞い

| イベント | 起きること | 備え |
| --- | --- | --- |
| `access_version` の更新とキャッシュのずれ | 外した人のリクエストが最大 10 分通る | `access_version` をリクエストごとに DB（reader）から引き、キャッシュのキーに含める。引けないときは閉じる側に倒す（503） |
| X5 の `unmount` の書き込みの失敗 | 外された人の端末のツリーに、読めないマウントが残る | 付与を消した時点で読めない（`list/continue` は読めない名前空間を返さない）。`unmount` は outbox で再試行する |
| グループのコピーの遅れ（SCIM） | グループのメンバーの役割が古い | [accounts-and-teams.md](accounts-and-teams.md) の遅れの監視。`access_version` はコピーの更新でも上げる |
| コピーの作業の失敗 | 外された人にコピーができない | `restore-runner` の再試行。権限はすでに外しているので、漏れではない |
| 方針変更で大量の無効化 | 多くの端末の取り直し | 1,000 行ずつ流す。取り直しの集中は [ADR-0005](../decisions/0005-namespace-journal-and-cursors.md) のとおり引き受ける |
| `can()` の誤り（新しいバージョン） | 漏れ | 応答の監査で見つけ、前のイメージへ戻す。規則はフラグにしない（[runbooks](../runbooks/README.md) の 3 節）。SEV1 の候補 |

## 12. 上限

| 対象 | 値 | 超えたとき |
| --- | --- | --- |
| 共有フォルダーの直接の利用者の付与 | 5,000 | 400 `too_many_members`（グループを使うよう示す） |
| 1 名前空間のグループの付与 | 500 | 同上 |
| 利用者がマウントする名前空間 | 1,000 | 参加を 400 `too_many_mounts` |
| 制限したフォルダーの入れ子 | 深さ 4 | 400 |
| 待っている招待（1 名前空間） | 1,000 | 400 |
| 招待の送信（1 アカウント・1 日） | 500（悪用の対策） | 429 |
| 招待の期限 | 30 日 | `expired` |

## 13. data-model への項目

| 表 | 中身 | 主キー・索引 | 節 |
| --- | --- | --- | --- |
| `namespaces` に追加する列 | `kind`、`owner_principal`、`logical_bytes`、`share_state`（`preparing`・`ready`・`failed`）、`parent_ns_id`（継承の親）、`policy`（`members_can_invite`・`editors_can_manage`） | `(tenant_id, ns_id)` | 4.1、4.4、8、10 |
| `nodes` に追加する列 | `kind`（`file`・`folder`・`mount`）、`mount_ns_id` | 一意 `(ns_id, parent_id, name_key)` は変えない | 4.2 |
| `ns_grants`（名前空間の表） | 5.1 節 | `(tenant_id, ns_id, principal_type, principal_id)` | 5.1 |
| `ns_access`（RLS の外） | 主体、名前空間、役割、持ち主のテナント、`inherit`、無効の理由 | `(principal_type, principal_id, ns_id)`、`(ns_id)` | 5.1 |
| `accounts` に追加する列 | `access_version` | — | 5.2 |
| `ns_invites`（名前空間の表） | 招く人、相手（アカウントか、メールのハッシュと暗号文）、役割、状態、トークンのハッシュ、`mail-key` の ID、期限 | `(tenant_id, ns_id, invite_id)`、`(token_hash)` | 7.1 |
| `team_policies` に追加する列 | 6 節の設定 | `(tenant_id)` | 6 |
| `tenant_usage` | `bytes`、`computed_at` | `(tenant_id)` | 8 |
| `membership_copy_jobs`（テナントの表） | コピーの作業：元の名前空間、時点 `seq`、コピー先、許した人、状態 | `(tenant_id, job_id)` | 7.2、9 |
| Valkey | `acc:<actor>:<access_version>` | 期限 10 分 | 5.2 |

## 14. テスト

決定表：

- **DT-NS-001（`can()`）**：5.3 節の表 × 名前空間の種類 × 役割 × 内と外 × 方針。
- **DT-NS-002（読める名前空間の集合）**：5.2 節の流れ × 直接・グループ・チームの付与 × 継承の有無と深さ × 方針の上限 × 切り離された端末。
- **DT-NS-003（退出とコピー）**：7.2 節の表 × 方針 `allow_keep_copy` × 名前空間の種類。

プロパティベーステスト：

- **PROP-NS-001（外された後の漏れなし）**：任意の招待・参加・抜ける・外す・解除・方針変更・継承の変更の列の後、読めない主体への応答（一覧、`list/continue`、検索、プレビュー、ブロックの URL、Webhook）に、その名前空間の名前・中身・有無が出ない。外した人と、共有を解いた後の人は、その前に送った招待では戻れない（[ADR-0004](../decisions/0004-tenancy-namespaces-and-rls.md) の Confirmation、quality.md の 2.2.1 節 F）。
- **PROP-NS-002（他の人の本人のフォルダーが見えない）**：チームスペースのジャーナルを読む任意のメンバーに、他のメンバーのマウントのノードの行が返らない。
- **PROP-NS-003（役割の単調）**：付与を追加すると役割は下がらず、方針を狭めると上がらない。
- **PROP-NS-004（容量）**：任意の commit の列で、`logical_bytes` の和が、削除していないファイルの大きさの和と一致する。上限 + 余裕を超える確定がない。
- **PROP-NS-005（コピーは読めなくした後）**：外す操作の記録で、コピーの作業の開始が付与の削除の確定より後にある。コピーの中身は時点 S のツリーと一致する。

シミュレーター（quality.md の 2.2.1 節 A）：参加と退出、役割の変更の操作を生成器に追加する（すでにある項目の具体化）。

## 15. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E6 | `access-can` | 5 節（ADR-0024。DT-NS-001・002、PROP-NS-003） |
| E6 | `shared-folders` | 4.2 節、7 節、10 節（ADR-0024・0026。DT-NS-003、PROP-NS-001・005） |
| E6 | `team-space-and-folders` | 4.3・4.4 節（ADR-0025。PROP-NS-002） |
| E6 | `external-sharing-policy` | 6 節（ADR-0025） |
| E6 | `quota-accounting` | 8 節（ADR-0026。PROP-NS-004） |
| E6 | `ownership-transfer` | 9 節（新しい Story の提案） |
| E6 | `leak-path-tests` | 14 節の経路 |

## 16. 未解決の問い

### 決定

2026-10-09 の既定案。

- **マウント**：マウントのノードとしてマウントし、入れ子の共有フォルダーを禁ずる（ADR-0024）。
- **チームスペース**：最上位はチームのフォルダーと本人のフォルダー、管理者だけが変える（ADR-0025）。
- **権限の継承**：制限したフォルダーごとに `inherit` を持つ（ADR-0025）。
- **外への方針の既定**：招ける・参加できる・コピーを持てない（ADR-0025）。
- **容量**：持ち主のテナントだけに論理の大きさで数える（ADR-0026）。
- **コピー**：読めなくした後、持ち主・方針が許すときだけ（ADR-0026）。
- **持ち主の移し替え**：同じテナントの中だけ（ADR-0026）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 本家の容量の数え方、入れ子の規則、退出時のコピー | 公式資料で確認できなかった（**未検証**）。本家と違うと分かれば 1.4 節に行を足す |
| 容量を持ち主だけに数えると、無料の利用者が大きな共有フォルダーに書ける | 悪用の計測を E6 の試用で見る。多ければ、書いた人の容量にも数える案を ADR で検討 |
| 管理者がメンバーの本人のフォルダーを見る | **法務の確認待ち：L7**（[accounts-and-teams.md](accounts-and-teams.md)） |
| 退職したメンバーの本人のフォルダーの扱い | [accounts-and-teams.md](accounts-and-teams.md) |
| 大きなフォルダーの共有の途中の表示方法 | [metadata-and-journal.md](metadata-and-journal.md) |

## 出典

- Dropbox Developers, [HTTP API documentation](https://www.dropbox.com/developers/documentation/http/documentation)（2026-10-09 に確認）
