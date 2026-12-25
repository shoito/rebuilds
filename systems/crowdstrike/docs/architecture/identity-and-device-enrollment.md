# Identity and device enrollment: CrowdStrike

「誰が操作しているか」「どの端末か」「どのテナントか」を決める設計。3 つのどれを取り違えても、他社の端末を操作する事故になる。全体像は [README.md](README.md) にある。原則は [ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md) で決めている。

IdP との連携、SCIM、証明書の CA は、Netskope の題材の設計を引き継ぎ、ここでは違いだけを書く。

## 1. 範囲

この領域が持つもの：管理者のログインと役割、再認証と承認の鍵、端末の登録・証明書・失効・複製・退役、`TenantContext` の作り方。

| 持たないもの | 担当する領域 |
| --- | --- |
| 承認の人数と上限 | [response-and-isolation.md](response-and-isolation.md) |
| 承認画面 | [admin-console-and-investigation.md](admin-console-and-investigation.md) |
| CA と署名鍵の一覧、入れ替え、運用者の権限 | `security.md` |
| センサーの配布と MDM の設定 | `sensor-windows.md`、`sensor-macos.md` |
| 記録のパーティションキー | `telemetry-pipeline-and-search.md` |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-012 | 別のテナントの記録・命令が見えた・届いた件数 0 |
| NFR-013 | 命令の相手を、端末の ID とテナントの両方で確認できる |
| REQ-ID-001 | SCIM の無効化から、管理者のセッションと承認の鍵が使えなくなるまで p95 5 分 |
| REQ-ID-002 | 端末の失効から、つながりが切れるまで 60 秒以内 |
| REQ-ID-003 | 1 つの `device_id` に、有効な鍵が 2 つ付かない |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-23 に確認。

| 項目 | 確認したこと | 出典 |
| --- | --- | --- |
| 本家の登録トークン | 必須にするかを選べる。期限なしにもできる。有効なトークンの数の上限を決められる | [Installation Tokens の API](https://developer.crowdstrike.com/api-reference/collections/installation-tokens/) |
| 本家の端末の鍵、複製の見つけ方 | 公式資料で確認できなかった | **未検証** |
| TPM の証明 | 証明書を求める者の鍵が TPM の中にあることを CA に示せる。TPM は固有の鍵（EK）を持つ。EK の証明書がない TPM もある。Microsoft の CA の機能では RSA の鍵だけが対象 | [TPM Key Attestation](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/component-updates/tpm-key-attestation) |
| Secure Enclave | P-256 の署名と鍵の共有ができる | [CryptoKit](https://developer.apple.com/documentation/cryptokit/secureenclave/p256) |

**意図した違い**：トークンに必ず期限（最長 30 日）と台数の上限を付ける。

## 4. 管理者

### 4.1 ログインと取り込み

- ログインはテナントの IdP（SAML、OIDC）。利用者は IdP の不変の ID で結び、メールアドレスでは結ばない（[Netskope の ADR-0012](../../../netskope/docs/decisions/0012-identity-federation-and-user-binding.md)）。
- 取り込みは SCIM（[Netskope の ADR-0053](../../../netskope/docs/decisions/0053-scim-intake-and-identity-delta.md)）。多数の無効化を保留する決まりも引き継ぐ。ただし、**管理者の無効化は保留しない**。強い権限を先に止める。
- この題材には PoP がないので、ID の差分の配布は使わない。クラウドは DB の状態を直接見る。
- セッションは 8 時間、操作がなければ 30 分で切る。

### 4.2 役割（DT-ID-001）

役割は 7 つに固定する（[ADR-0054](../decisions/0054-fixed-roles-and-signer-bound-passkeys.md)）。○ はできる、◎ は再認証が必要、空欄はできない。

| 操作 | `tenant_owner` | `responder` | `investigator` | `device_admin` | `protection_admin` | `identity_resolver` | `auditor` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| インシデントと記録を見る | ○ | ○ | ○ | | | | |
| 端末の一覧と状態を見る | ○ | ○ | ○ | ○ | ○ | | ○ |
| 命令を依頼し、承認する | ◎ | ◎ | | | | | |
| 解除コードを出す | ◎ | ◎ | | | | | |
| 登録のトークンを作る、退役 | ◎ | | | ◎ | | | |
| 更新の時期を選ぶ | ○ | | | ○ | | | |
| 除外を依頼する | ○ | ○ | | | ○ | | |
| 除外を承認する、自動隔離と重要な端末を変える | ◎ | | | | ◎ | | |
| 端末を、保護の設定が同じ組の間で移す | ◎ | | | ◎ | ◎ | | |
| 端末を、保護の設定が違う端末グループへ移す（2 人の承認） | ◎ | | | | ◎ | | |
| `user_ref` を氏名に直す | | | | | | ◎ | |
| 書き出し先、AI の要約の設定 | ◎ | | | | | | |
| 管理者、役割、承認の鍵を変える | ◎ | | | | | | |
| 監査の記録を見る | ○ | | | | | | ○ |

- 氏名を見る人と、記録を見る人は、初めは別にする。兼ねる時は役割を 2 つ付け、監査に残る。
- 保護の設定とは、組の単位で決める、自動隔離、`strict`、除外である。設定の違う端末グループへ移すのは、その端末の設定を変えるのと同じである。だから 2 人の承認を求め、境界は応答がなければ組を変えない（[ADR-0045](../decisions/0045-response-decision-table-and-approval-counting.md)）。新しく登録した端末は、自動隔離も除外もない組に入る。
- `protection_admin` の承認も、`responder` と同じ手順で登録した鍵で行う（[ADR-0054](../decisions/0054-fixed-roles-and-signer-bound-passkeys.md)）。
- `uninstall_sensor` と `set_protection_mode` の命令は、「命令」の行に入る。
- 監査の記録は、テナントごとのハッシュチェーンにする（[Netskope の ADR-0039](../../../netskope/docs/decisions/0039-admin-roles-publish-approval-and-audit-chain.md)）。

### 4.3 承認の鍵

IdP を奪った者がすぐに命令を出せないようにする。

```mermaid
sequenceDiagram
    participant N as 新しい承認者
    participant A as admin-api
    participant O as 別の tenant_owner
    participant K as command-signer

    N->>A: ログインし、パスキーを作る
    A->>O: 承認の依頼
    O->>A: 新しい人・役割・公開鍵を見て、鍵で承認する
    A->>K: 公開鍵、役割、承認の応答
    K->>K: 承認の応答を確認してコピーに入れる
    K-->>N: 24 時間後に使える
    A->>O: 全管理者に通知する
```

- 紛失した鍵は、本人か `tenant_owner` がすぐに止められる。新しい鍵は、同じ手順で追加する。
- `tenant_owner` の全員が鍵を失った場合は、契約時に決めた責任者の確認と、本システムの 2 人の承認で、最初の登録をやり直す。72 時間の待ちを置き、全管理者に通知する。計画外のリージョンの切り替え後は、もう一度通知し、数え直す（[disaster-recovery.md](../runbooks/disaster-recovery.md) の対処 3）。

## 5. 端末

### 5.1 登録

```mermaid
sequenceDiagram
    participant M as MDM
    participant S as sensor
    participant E as enrollment-service
    participant C as 端末の CA（identity のアカウント）
    participant G as device-gateway

    M->>S: インストールと、登録のトークン
    S->>S: TPM か Secure Enclave で auth_key と seal_key を作る
    S->>E: トークン、2 つの公開鍵、鍵の証明、OS の情報
    E->>E: DT-ID-002 で確認する
    E->>C: 証明書を求める（新しい device_id）
    C-->>E: 90 日の証明書
    E-->>S: 証明書、テナントの設定
    S->>S: トークンを消す
    S->>G: 相互 TLS でつながる
```

トークンが決めるのは、登録先のテナントだけである。端末の身元は、ハードウェアの中の鍵で決まる（[ADR-0055](../decisions/0055-device-enrollment-with-two-hardware-keys.md)）。

**登録の判定（DT-ID-002）**。上から見て、最初に当たった行を使う。

| 行 | 条件 | 結果 |
| --- | --- | --- |
| 1 | トークンがない、期限切れ、取り消し済み、台数の上限 | 拒否する |
| 2 | テナントが停止か解約 | 拒否する |
| 3 | 記録を集める前に必要な `legal.*` の値がそろっていない、許した国外、または会社の持ち物と申告されていないトークン | 拒否する（L1・L3・L6） |
| 4 | ハードウェアの鍵を作れない（TPM がない、仮想の端末） | 拒否する。S1 の対象外 |
| 5 | 鍵の証明が合わない | 拒否し、担当者に通知する |
| 6 | 契約の台数の 110% を超える | 拒否し、`device_admin` に通知する |
| 7 | 鍵の証明を確認する方法がない | 登録する。`hardware_unverified` の印 |
| 8 | MDM とつないだテナントで、MDM の一覧にない | 登録する。`unconfirmed` |
| 9 | そのほか | 登録する。`active` |

3 行目の値の一覧は `regulatory-and-privacy-japan.md` が正本で、人が使わない R0 の検証の端末には適用しない。会社の持ち物であることと使う国は、トークンを作る `device_admin` が申告する。Mac は、MDM で許可を配れるテナントでだけ受ける（[ADR-0020](../decisions/0020-macos-mdm-and-extension-lifecycle.md)）。7 行目の端末も、8 行目の条件を見て `unconfirmed` か `active` を決める。

### 5.2 端末の状態

```mermaid
stateDiagram-v2
    [*] --> unconfirmed: MDM の一覧にない
    [*] --> active: 登録
    unconfirmed --> active: 管理者か MDM が確認した
    unconfirmed --> revoked: 覚えのない端末
    active --> long_absent: 7 日つながらない
    long_absent --> active: つながった
    long_absent --> expired: 証明書が切れた
    active --> revoked: 紛失、鍵の漏れの疑い
    long_absent --> revoked: 紛失
    active --> replaced: 同じマシンの登録のやり直し
    long_absent --> replaced: 同上
    expired --> replaced: 同上
    active --> retired: センサーを外した
    expired --> retired: 退役
    revoked --> retired: 退役
    replaced --> [*]
    retired --> [*]
```

- `long_absent` は「長く来ていない」であり「正常」ではない。一覧の上に出し、テナントに通知する。15 分の途切れを表す `silent` は、[observability.md](observability.md) の 5.2 節の別の状態である。
- `revoked` と `expired` の端末も、センサーは端末内の規則で守り続ける。クラウドと話せないだけである。

### 5.3 証明書の更新と失効

発行は [Netskope の ADR-0054](../../../netskope/docs/decisions/0054-device-certificate-lifecycle.md) の形で、テナントごとの中間 CA を使う。

| 項目 | Netskope | この題材 | 理由 |
| --- | --- | --- | --- |
| 有効期間 | 7 日 | 90 日 | 長く電源の入らない端末がある |
| 更新を始める時 | 残り 2 日 | 発行から 30 日 | 60 日の余裕を持つ |
| 失効を見る所 | PoP の手元の一覧 | `device-gateway` の一覧（60 秒以内） | つなぐ先が東京だけで、一覧を近くに置ける |
| 証明書の中の利用者 | 入れる | 入れない | 1 台を複数の人が使う |
| 失効した端末の通信 | 例外だけを通す | 変えない | 通信を止めるのは隔離の役目で、失効とは別 |

失効リストの行は、その証明書の期限まで持つ。6 万台で年に 1 割を失効と置くと、90 日で約 1,500 行である。

### 5.4 登録のやり直しと複製（DT-ID-003）

登録のたびに、新しい `device_id` を出す（[ADR-0056](../decisions/0056-reenrollment-clones-and-retirement.md)）。「前の端末」は、同じテナントの中だけで探す。

| 行 | ハードウェアの身元 | 前の端末 | 結果 |
| --- | --- | --- | --- |
| C01 | 同じ | `active`、`long_absent`、`expired` | 前を `replaced` にする。履歴をつなぎ、隔離のあるべき状態を引き継ぐ |
| C02 | 同じ | `revoked` | `unconfirmed` で登録し、担当者に通知する。隔離のあるべき状態を引き継ぐ |
| C03 | 同じ | `retired` | 新しい端末として登録する。履歴は参照だけ |
| C04 | 違う | センサーが前の `device_id` を申告し、前が `active` か `long_absent` | 複製とみなす。別の端末として登録し、`clone_suspected` を通知する。前の端末は変えない |
| C05 | 違う | 申告なし | 新しい端末 |
| C06 | 分からない（`hardware_unverified`） | 端末名が隔離中の端末と同じ | 新しい端末として登録し、`isolated_name_reused` を至急で通知する |
| C07 | 分からない | そのほか | 新しい端末 |

- C01 と C02 で引き継ぐ隔離は、新しい被害ではないので、自動の台数に数えない。`command-signer` は、境界のコピーにある 2 つの端末のつながりを確認してから署名する。
- 前の `device_id` の申告は手がかりにすぎない。申告だけで、前の端末の状態を変えない。
- 別のテナントに同じマシンがあるかは調べない。調べると、他社の情報を漏らすことになる。

### 5.5 例：イメージから 30 台を展開した

1. テナントの情報システム部が、センサーを入れて登録まで済ませた端末（`device_id` は P）のイメージを 30 台に展開した。
2. 30 台のディスクには P の証明書がある。しかし、鍵は元の端末の TPM の中にあり、30 台からは開けない。
3. 30 台は証明書を使わず、登録をやり直す。イメージには登録のトークンが残っていない（登録後に消す）ので、MDM がトークンを配るまで待つ。その間も、端末内の規則で守る。
4. 09:00 に MDM がトークンを配る。30 台がそれぞれ新しい `device_id` を得る。元の端末 P はそのまま動く（C04）。
5. 通知は 1 台ずつではなく、「P から複製した端末 30 台を登録しました」の 1 件にまとめる。

元の端末になりすました端末は 0 台で、P への命令が 30 台に効くこともない。

### 5.6 退役と紛失

| 場面 | 順番 |
| --- | --- |
| 手元にある（返却、廃棄、売却） | 隔離中なら先に決める → `uninstall_sensor`（2 人）→ 外したことを受ける → 失効 → `retired` |
| 紛失、盗難 | 隔離をあるべき状態にするかを決める → 隔離を選んだら、つながって隔離したことを受けてから失効。選ばなければ、すぐに失効 |
| つながらないまま廃棄した | 失効 → `retired`。センサーは端末に残る |

- 紛失した端末をすぐに失効にすると、隔離の命令も届かなくなる。どちらを選ぶかを画面で説明する。
- 退役の後も、保持期間内の記録は残す。

### 5.7 利用者を記録に結ぶ

端末証明書は、利用者を示さない。OS のログオンのイベントから、`os_account_links` で `user_ref` に結ぶ。

- 会社の ID のアカウントは、OS が持つ不変の ID と SCIM の利用者を照合する。
- 端末だけのアカウントは、氏名に結ばず `local:<番号>` のような仮の ID にする。
- どちらの OS で、どの ID を取れるかは**未検証**で、2 つの platform の PoC で確認する。

## 6. `TenantContext`

テナントを決める所を 3 つの入口に限り、以後は型と DB の行の制限で運ぶ（[ADR-0057](../decisions/0057-tenant-context-in-typescript-and-rls.md)。元の形は [Netskope の ADR-0060](../../../netskope/docs/decisions/0060-tenant-context-capability-type.md)）。

**テナントの決め方（DT-TEN-001）**

| 入口 | 証拠 | テナント |
| --- | --- | --- |
| 端末のつながり | 有効な証明書。検証に使えた中間 CA と、証明書の中のテナントが同じ | 中間 CA のテナント |
| 端末のつながり | 2 つが違う | 決めない。切り、SEV1 の候補として通知する |
| 端末のつながり | 失効、期限切れ、知らない中間 CA | 決めない。切る |
| 端末の登録 | 有効なトークン | トークンのテナント。登録の処理だけに使える |
| 管理者 | 有効なセッション | セッションのテナント。URL や本文と違えば拒否する |
| サポートの閲覧 | テナントの許可と、期限内の権限 | 許可したテナント。読むだけ |
| 流れの中（MSK） | `device-gateway` だけが書けるヘッダー | ヘッダーのテナント |
| どれでもない | — | 決めない。DB は 0 行を返す |

端末が本文に書いたテナントの ID は、どの入口でも証拠にしない。違っていれば数えて通知する。

## 7. 障害のときの振る舞い

| 障害 | 振る舞い | 回復 |
| --- | --- | --- |
| テナントの IdP が止まる | 現在のセッションは期限まで続く。非常用の入口で、調査・隔離・解除ができる | IdP が戻る |
| SCIM が届かない | 前の状態で続ける。24 時間届かなければ通知する | 届いた時に全体を照合する |
| 登録の受け口が止まる | 新しい端末は登録できない。登録済みの端末は変わらない | 端末が間をあけて再試行する |
| CA が止まる | 更新できない。60 日の余裕がある | 毎日試す |
| 失効リストが古い | 5 分を超えたら通知する。最後の一覧で受け続ける | 一覧が戻る |
| 端末の TPM が壊れた、消された | 鍵を開けない。登録をやり直す（C04 か C05） | MDM がトークンを配る |

失効リストが古い時に端末をすべて拒否すると、記録と解除の命令が一度に止まる。そのため、受け続けるほうを選ぶ。

## 8. 上限

- 登録：テナントごとに毎秒 5 台、全体で毎秒 50 台。1,000 台の会社なら約 3 分半で終わる。
- トークン：テナントに 10 個、最長 30 日。台数の上限は、作る時に必ず入れる。
- `tenant_owner` 2〜5 人、非常用の入口 2 人、承認の鍵 1 人 2 つまで。
- 証明書の更新：6 万台が 30 日ごとで、1 日約 2,000 件。端末ごとに時刻をずらす。

## 9. 守れないこと

- 端末の管理の権限を奪った者は、その端末名で、うその記録を送れる。1 台の申告だけで別の端末を動かさないことで、被害をその 1 台にとどめる。
- 登録のトークンが漏れれば、覚えのない端末がテナントに追加されうる。`unconfirmed` と台数の上限で抑える。
- テナントの管理者が 2 人とも奪われた場合は、役割と鍵の保護は効かない。上限と通知が残る。

## 10. テスト

- **DT-ID-001〜003、DT-TEN-001**：全行を表駆動で流す。
- **PROP-TEN-001**：2 つ以上のテナントを混ぜた列で、記録・検索・命令・書き出しが混ざらない。
- **PROP-TEN-002**：登録・複製・入れ直し・失効・退役の任意の列で、1 つの `device_id` に有効な鍵が 2 つ付かない。
- **PROP-TEN-003**：隔離中のマシンの入れ直しで、人の解除なしに `normal` にならない（ハードウェアの身元が分かる場合）。
- **IdP の乗っ取りの想定**：IdP の全権を渡し、24 時間以内に署名された命令が 0。
- **監視**：2 つの監視用テナントで、互いのものが見えないことを 5 分ごとに確認する。

## 11. Story の候補

| Epic | Story |
| --- | --- |
| E11 | `idp-and-scim`、`roles-and-step-up`、`approver-passkeys-in-signer`、`break-glass-admins`、`enrollment-tokens`、`device-enrollment`、`hardware-key-attestation`、`mdm-reconciliation`、`cert-renewal-and-revocation`、`clone-detection`、`reenrollment-inherits-isolation`、`device-retirement`、`os-account-links` |
| E1 | `tenant-context-package`、`aurora-and-rls` |

## 12. 未決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 |
| --- | --- |
| 担当者が 1 人の会社を受けるか | 受けるが、承認の鍵を持つ人を 2 人求める |
| MDM のない会社を受けるか | Windows の端末だけを受け、新しい端末の一覧を毎日確認してもらう。Mac は受けない（ADR-0020） |
| 私物の端末を登録できるか | L1 の結論まで受けない（`legal.byod_allowed`） |
| Mac で、マシンの身元と鍵の証明を得られるか | `mac-platform-poc` に追加する |

## 13. quality.md・runbooks・data-model への項目

- **quality.md**：PROP-TEN-001〜003。IdP の乗っ取りの想定を外部のレビューに追加する。
- **runbooks**：[signing-or-console-compromise.md](../runbooks/signing-or-console-compromise.md) に、承認の鍵停止と 24 時間の待ち。登録のトークンの漏れの手順。`isolated_name_reused` の確認。
- **data-model**：`admins`、`admin_roles`、`approver_credentials`（`public_key`、`usable_from`、`revoked_at`）、`break_glass_admins`、`enrollment_tokens`（`token_hash`、`company_owned`、`country`、`max_devices`、`used`、`expires_at`）、`devices`（`device_id`、`state`、`hardware_ref`、`hardware_verified`、`replaced_by`、`is_critical`。最後のハートビートは `device_health.last_heartbeat_at`）、`device_certificates`（`serial`、`not_after`、`revoked_at`。公開鍵の `auth_public_key`・`seal_public_key` は `devices`）、`os_account_links`、`users`、`groups`、`support_grants`。
