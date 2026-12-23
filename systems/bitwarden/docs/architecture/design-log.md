# Design log: Bitwarden

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

## 2026-12-23：統合

18 の領域の文書を 5 つに分けて並行で書き、突き合わせた。ADR はどれも `proposed` のままで、決定の意味が変わる ADR には `2026-12-23 の注記` を足した。**独立した暗号のレビュー、PoC、承認は、どれも行っていない。** 守りについての 2 つの記述が食い違う時は、慎重なほうを採った。

### 解いたもの

守りの説明：

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 抜けた人から「抜けた後に書いた項目」を守ると書いていたが、鍵の世代を切り替えるまでの項目は、古い鍵で開く | 守られるのは**切り替えの後**に書いた項目だけ | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| 「サーバーが知ること」の表に、読める 2 段階のログインの TOTP の秘密、登録の記録、権限の段、照合済みか、渡した範囲がない | 足した | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[vault-store-breach.md](../runbooks/vault-store-breach.md) |
| 新しい端末の最初のログインで見分けられないものが、攻撃者の表にない | 節を足した：古い包み、下げられた KDF の番号、古い目録 | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[README.md](README.md) の 6 節 |
| 開く手段に「端末の鍵の組」 | 置き続ける包みにせず、承認の時の 1 回だけの受け渡し（ADR-0021） | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| nonce の理由が、長く使う包みの鍵に当たらない | 封ごとの塩から鍵を導く。鍵の印は全部の封に付ける（ADR-0015） | [ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| 鍵を JavaScript に出さない（ADR-0001）と、`storage.session` に置く（ADR-0010） | 置くのは、背後のページが止まるブラウザだけの例外。暗号の担当の承認（CR-40）まで使わない | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0010](../decisions/0010-unlocked-state-and-lock.md)、[web-client-and-extension.md](web-client-and-extension.md) |
| 預かるパスキーの BS をいつも真にする | サーバーが受けた後だけ真（ADR-0044） | [ADR-0008](../decisions/0008-autofill-and-passkey-origin.md) |
| クリップボードは 30 秒で消える | 消せない場面を書いた | [ADR-0010](../decisions/0010-unlocked-state-and-lock.md) |
| NFR-004「止まっても読める」が Web に当たらない | 拡張とアプリだけと書いた | [README.md](README.md) の 1.2 節、3 節 |
| NFR-012「100% 記録」と「同意した端末だけ」 | 100% は端末の中。サーバーへ届くのは同意した端末の件数だけで、0 件は証明ではない | [README.md](README.md) の 3 節、[quality.md](../quality.md) の 4.1 節 |
| 外部のレビューで見る点が、文書に散っていた | 表 CR を 1 か所に集めた。CR-31〜40 を足し、どれも「未実施」とした。E4・E5・E6・E10 でも、対象の行のレビューまで出さない | [crypto-core.md](crypto-core.md) の 7.1 節、[quality.md](../quality.md) の 2.1 節 |

設計と値：

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 抜けた人の仕事用（`work`）を引き継ぐ手順が、どの文書にもない | DT-REC-003 を作った：2 人の承認、名指しの 1 人、新しい世代で渡す | [recovery.md](recovery.md) の 4.6 節、[ADR-0006](../decisions/0006-recovery-without-operator-access.md)、[ADR-0036](../decisions/0036-organization-recovery-flow-and-key.md) |
| 鍵の世代を上げる人が「管理者」 | そのコレクションの `manage` の人（ADR-0032） | [ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md)、NFR-008 |
| 漏えいの検査の結果を、項目の中に置く | まとめた別の項目に置く（ADR-0061） | [ADR-0011](../decisions/0011-breached-password-check.md) |
| 同等のドメインの組の置き場所（署名つきの方針か、`settings` か） | `settings` のコレクションの項目。サイトの名前をサーバーに見せない | [ADR-0041](../decisions/0041-equivalent-domains-by-owner.md)、[autofill.md](autofill.md) |
| Digital Asset Links の取得が、外部へ送る先の台帳に載らない | 例外の行を足した。入力の失敗の申告の行も足した | [ADR-0072](../decisions/0072-external-destination-register.md)、[ADR-0043](../decisions/0043-rp-id-and-client-data-responsibility.md)、[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 5 節 |
| セッションが「短い期限と回転」か、長い期限か | ADR-0022 の長い期限とやり直し | [security.md](security.md) |
| 組織の回復を売り物の区別にするか | 守りと回復は分けて売らない。`feature.org_recovery` をなくした | [billing-and-plans.md](billing-and-plans.md) の 4.1 節、[ADR-0067](../decisions/0067-plans-entitlements-and-seats.md) |
| 1 項目「約 1 KiB」と、送る・置く 1,317 バイト | 1,317 バイトで計算し直した。項目だけで約 50 GB、DB の全体で約 125 GB、10,000 項目で約 14 MB | [README.md](README.md) の 2 節、[capacity.md](capacity.md) の 7.1 節、[mobile-clients.md](mobile-clients.md) |
| 定期の確かめが 10 分か 30 分か。AZ の停止で 500 件/s | 30 分。つなぎ直しは「変わったか」の 1 ビットで省く | [capacity.md](capacity.md)、[sync-and-offline.md](sync-and-offline.md) の 4.6 節 |
| 理由のコード `manifest_conflict`、`pad_length_invalid` が、どの表にもない | サーバーの 409 は `base_rev_stale`、詰めの誤りは `E_PAD`。表 ERR と DT-SYNC-002 の対応を 1 か所に書いた | [observability.md](observability.md)、[client-release.md](client-release.md)、[crypto-core.md](crypto-core.md) の 4.8 節 |
| 喪失の性質「今の値か履歴にある」が、履歴 10 件と合わない | PROP-SYNC-001 の文にした | [quality.md](../quality.md) の 2.2.1 節 B |
| 項目の ID を、異常の報告に入れてよいか | 自動の計測には入れない。本人が送る診断だけ、本人が選べば入る | [quality.md](../quality.md) の 3 節、[observability.md](observability.md) |
| 切り替えの手順が、失った操作を「監査から」拾う。マスターパスワードの変更を失う場合がない | `narrowing_journal` から拾う。古い登録を止めてから開ける。バックアップからの全体の復元も同じ手順に入れた | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| `ops.org_recovery_enabled` が、依頼を受けるかどうか | 依頼は受けて待たせ、実行を止める | [recovery.md](recovery.md)、[runbooks/README.md](../runbooks/README.md) |
| 負荷試験の L1〜L5 が、法務の L とログインの表の行と同じ名前 | LT-1〜LT-5 | [capacity.md](capacity.md)、ADR-0085、ADR-0086 |
| `vault_delivered` の記録が E12 | E8 の `member-removal` で始める | [roadmap.md](../roadmap.md) |
| 図にない部品（`sync-stream`、`narrowing_journal`、`backup`、`log-archive`） | 足した | [README.md](README.md) の 1.2 節 |
| 本家との違いが、領域の文書に散っていた | 25 行を足した | [README.md](README.md) の 1.4 節 |

領域の文書の Story の候補は [roadmap.md](../roadmap.md) に、試験・基準・誤りを誘う指示は [quality.md](../quality.md) に、上限・フラグ・計画の手順・定期の作業は [runbooks/README.md](../runbooks/README.md) に取り込んだ。新しい手順のファイルは作っていない。

### 判断に回したもの

- PM：[intent.md](../intent.md) の P17〜P26 と、P1・P2・P10・P11・P16 への追記。
- 法務：L10、L11 と、L1・L2 への追記。
- 暗号の担当と外部の専門家：[crypto-core.md](crypto-core.md) の表 CR の全部。特に、設計を統合の中で足した CR-37（仕事用の引き継ぎ）と、例外の CR-40。
- ADR の注記は、承認の時に本文と一緒に読んでもらう。

**結果（2026-12-23）**

| 項目 | 扱い |
| --- | --- |
| 仕事用の引き継ぎと、組織の回復の包み直し（CR-37） | 仮の扱い（2026-12-23）：実行を出さず、依頼を待たせ、保管庫は `held` のまま残す。署名の案を 3 つの場合に分けて [recovery.md](recovery.md) の DT-REC-004 に書いた。暗号の担当・外部のレビューの確認待ち（DOC-075、DOC-093） |
| `storage.session` の例外（CR-40） | 仮の扱い（2026-12-23）：使わない。鍵を持つ所が止まったら施錠する。暗号の担当の確認待ち（DOC-076） |
| ADR-0002・0004・0005 の注記 | 仮の扱い（2026-12-23）：狭いほうの説明を正とする。暗号の担当の確認待ち（DOC-077） |
| ADR-0008・0011・0041・0072 の注記（パスキーの BS、検査の結果の置き場、同等のドメインの置き場、Digital Asset Links） | 決定：今の注記の読みで確定した。外部への送信の扱いは、法務の確認待ち（L2）（DOC-078） |
| ログインの途中の状態を封じる鍵 | 仮の扱い（2026-12-23）：起動の時だけ開く鍵として台帳に足す。暗号の担当（CR-11）と Ops の確認待ち（DOC-079） |
| `account_ref` の鍵の置き場 | 決定：`prod` の Secrets Manager（DOC-080） |
| 3 つの台帳の置き場 | 決定：`security` のアカウント。`authority_requests` を見てよい人と保持は、法務の確認待ち（L4）（DOC-081） |
| 監査のセグメントの間隔 | 決定：5 分。1,000 件で早く閉じる（DOC-082） |

### 事実の確認（2026-12-23）

| 項目 | 結果 |
| --- | --- |
| 本家の白書（暗号の形、KDF、項目の鍵、ML-DSA-44、変更の履歴） | 最後まで読み、確かめた |
| 本家の価格、監査、パスキーでのログイン、Shared folders、指紋の語句、バックアップ 7 日、クリップボード 5 分、施錠の「しない」、組織の回復のプラン、新しい端末の確認の外し方、JSON とパスキー、状態のページ | 確かめた |
| HPKE の新しい文書、耐量子の組、key transparency、NIST SP 800-38D の改訂 | 確かめた。どれも、`suite` 1 を今すぐ変える理由にはならない |
| 拡張の RP ID（Chrome 122、Firefox 150） | MDN で確かめた。Safari は**未検証** |
| 範囲の API、`Origin` | HIBP と MDN で確かめた。`Origin` から本製品の利用者だと伝わりうることを台帳に書いた |
| Google Play の日本での別の決済 | 確かめ、ADR-0068 を直した |
| 悪意のあるサーバーの研究（3 製品、25 件） | 発表のページの要旨で確かめた。攻撃の番号と対策の細目は PDF だけにあり、**未検証** |
| Firefox の割合の公開 | 見つからない。割合なしで設計した |
| `documentId` の対応のバージョン、Firefox の CSV の列、Edge の割合の公開、iOS の拡張のメモリの上限、AWS の単価 | **未検証**。PoC で確かめる |
| 輸出管理の Q&A（経済産業省）、漏えいの報告の規則の見直し、最終の確認の画面のガイドライン、CRYPTREC のリストの中身 | **未検証**。ページが取得を断ったか、PDF だけにある。法務と暗号の担当が原本で確かめる |

### 持ち越し

- 仮の値（待ち、期限、上限、性能）は、各 PoC で測るまで仮のまま。
- 台帳の「国」と「相手の名称」、決済の代行、Edge のストアは、選定の後に埋める。
- データモデルの工程で、下の項目を表にする。

### データモデルの工程への項目

各領域の文書の最後の節に、列まで書いてある。ここは、もれを見つけるための一覧である。

| 領域 | サーバーの表 | 端末の手元・暗号文の中 |
| --- | --- | --- |
| [crypto-core.md](crypto-core.md) | `key_wraps`、`identities`、`accounts` の `ak_epoch`・`suite_write`、`account_rekey_drafts`、項目の `suite`・`format`・`sealed_content`・`sealed_item_key`・`object_rev`・`key_epoch` | `max_ak_epoch`、`local_wrap`、固定した自分の指紋 |
| [login-and-sessions.md](login-and-sessions.md) | `opaque_records`、`login_attempts`、`login_counters`、`devices`、`sessions`、`login_passkeys`、`two_step_methods`、`device_requests` | セッションの秘密、端末の印、`max_ksf_id`、登録の最後の通（14 日） |
| [sync-and-offline.md](sync-and-offline.md) | `vaults`、`vault_items`、`item_key_wraps`、`manifest_headers`、`manifest_buckets`、`manifest_tables`、`sync_restore_state` | `items`、`base`、`queue`、`staged`、`headers`、`rosters` |
| [organizations-and-sharing.md](organizations-and-sharing.md) | `organizations`、`org_rosters`、`org_members`、`org_invitations`、`collections`、`collection_acls`、`collection_key_wraps`、`rekey_drafts` | — |
| [recovery.md](recovery.md) | `recovery_codes`、`recovery_requests`、`recovery_notices`、`sealed_vaults`、`org_recovery_keys`、`org_recovery_key_boxes`、`org_recovery_requests`、`work_handover_requests` | — |
| [autofill.md](autofill.md) | なし | `urls`、`trusted_apps`、`draft`、`equivalent_hosts`、`never_save_hosts`、`fill_disabled_hosts`。拡張のメモリの通り道 |
| [passkeys.md](passkeys.md) | なし | `passkeys[]`、サーバーが受けた印、索引（`rp_id`、`credential_id`） |
| [web-client-and-extension.md](web-client-and-extension.md) | なし | 拡張の保存の場所、メモリの鍵と `lock_deadline`、Web の未送信の列、`totp` |
| [mobile-clients.md](mobile-clients.md) | なし | 共有の DB、`device_wrap`、`fill_index`、`device_unlock_key` |
| [client-release.md](client-release.md) | `client_releases`、`release_log_entries`、`client_version_policy` | 最後の 426 の種類と時刻 |
| [import-export-and-health.md](import-export-and-health.md) | なし | `import_id`、`imported_from`、`password_changed_at`、`health_results`、書き出しのファイルの形 |
| [admin-and-audit.md](admin-and-audit.md) | `org_audit_events`、`org_audit_segments`、`org_policy_documents`、`support_cases` | 送る前の申告の列、鎖の先頭の控え |
| [billing-and-plans.md](billing-and-plans.md) | `org_contracts`、`org_contract_transitions`、`org_seat_periods`、`org_entitlements`、`billing_webhook_inbox`、`contract_notices` | — |
| [regulatory-compliance-japan.md](regulatory-compliance-japan.md) | `legal_config_values`、`legal_config_changes`、`authority_requests`（`security` のアカウント）、`preservation_holds` | 送信ごとの同意。`external_destinations` はコードと同じ場所 |
| [security.md](security.md) | `privileged_access_grants`、`vulnerability_reports`（どちらも `security` のアカウント） | `key_ledger` はコードと同じ場所 |
| [infrastructure.md](infrastructure.md) | `narrowing_journal`（DynamoDB）、`narrowing_outbox` | — |
| [observability.md](observability.md) | `telemetry_daily`（`watch`）、`log_ref_keys` | `diagnostics`、`telemetry_consent` |
| [capacity.md](capacity.md) | `rate_counters`、`service_state.shed_level` | `last_verified_sync_at`、`next_attempt_at` |

名前と形をそろえるもの：

- 項目の表：crypto-core は `items` の中に鍵の封を置き、sync-and-offline は `vault_items` と `item_key_wraps` に分ける。鍵の世代を替える時に中身を書き直さないので、分ける形を先に検討する。
- `key_wraps`（アカウントの鍵）、`item_key_wraps`、`collection_key_wraps` の列の名前（`sealed` か `wrap` か）。
- 端末の手元の `items` と、サーバーの表の名前の重なり。
- `sync_restore_state` の `reason` の列は、sync-and-offline に既にある。上げるのは infrastructure のワークフロー。
- `support_cases` と `privileged_access_grants` は、案件の番号で結ぶ。
- `vault_items.created_seq` を落とさない。「渡した」の範囲から項目を出すのに要る。
- `accounts` の全部の列は、どの文書にもまとまっていない。
- 消す時：アカウントの作り直し、組織の 180 日、保全の印のある行、封じた保管庫の 90 日の順と優先を、1 か所に書く。

## 2026-12-23：データモデル

上の一覧を表にし、[data-model.md](data-model.md) と [data-model/](data-model/) の 13 のファイルに書いた。`prod` の Aurora の表は 63。ADR はどれも `proposed` のままで、**独立した暗号のレビューも、PoC も行っていない。**

### 最初に決めた 4 つ

| 項目 | 結論 | 場所 |
| --- | --- | --- |
| 項目の表の名前と形 | `vault_items`（中身）と `item_key_wraps`（包み、1 項目に 1 行）。端末の手元は `local_items` | [ADR-0028](../decisions/0028-content-and-key-wrap-in-separate-rows.md) |
| 包んだ鍵の列の名前 | 共通鍵の封は `sealed_*`、公開鍵の箱は `*_box`、サーバーが開けるものは `kms_sealed_*` | [data-model.md](data-model.md) の 3.1 節 |
| `accounts` の全部の列 | 18 列。領域の文書になかったもの（2 つ目のメールアドレス、削除の求め、止めた時刻など）を足した | [accounts-and-keys.md](data-model/accounts-and-keys.md) の 2 節 |
| 消す順と優先 | 保全、取り消しの待ち、知らせ、期限の順に見る。配布の停止、包み、中身、平文の順に消す | [ADR-0073](../decisions/0073-deletion-order-and-precedence.md) |

### 名前をそろえたもの

| 前 | 後 | 理由 |
| --- | --- | --- |
| `collection_key_wraps` | `collection_key_boxes` | 公開鍵の箱なので |
| `account_rekey_drafts` と `rekey_drafts` | `rekey_drafts`・`rekey_draft_items` | 同じ仕事を 1 つの形で |
| `collection_acl`、`admin_vault` | `collection_acls`、`collections.kind` の `admin` | ADR-0030 だけが違う名前だった |
| `org_recovery_keys.key_epoch` | `recovery_epoch` | コレクションの世代と紛らわしい |
| `login_passkeys.credential_id` | `passkey_credential_id` | OPAQUE の `credential_id` と紛らわしい |
| `sealed_state`、`sealed_secret` | `keyservice_sealed_state`、`kms_sealed_secret` | 端末だけが開ける封と区別する |
| `organizations.plan_id`、`login_passkeys.has_wrap`、`collections.key_epoch` | 置かない | ほかの表と二重だった |

足した表：`public_identities`、`email_challenges`、`two_step_backup_codes`、`account_change_markers`、`collection_access`、`vault_delivery_marks`、`support_actions`、`org_billing_contacts`、`billing_checkouts`、`outbox`、`deletion_jobs`。どれも、領域の文書に振る舞いがあり、置く場所がなかったものである。

### 直した値と説明

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 「サーバーが知ること」の表に、列に現れるものが載っていない | 足した：表示の名前、2 つ目のメールアドレス、請求先、端末の名前、知らせの宛先、鍵の世代、削除の印、コレクションの種類、方針の残り、端末の申告 | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[vault-store-breach.md](../runbooks/vault-store-breach.md) |
| 弱いメンバー 1 人から組織の中身が開くことと、Web が開くたびに「新しい端末」と同じであることが、書かれていない | 足した | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| 10,000 項目が約 12 MB（ADR-0048）と約 14 MB（sync-and-offline） | 約 14 MB | [ADR-0048](../decisions/0048-web-client-containment.md) |
| 復旧のやり直しの対象に、組織の削除と、封じた保管庫を早く消す求めがない | 足した | [ADR-0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md) |
| `recovery_codes` が「`account_id` で一意」だと、作り直しの間の 2 つを置けない | 部分的な一意を 2 つ | [recovery.md](data-model/recovery.md) の 2 節 |
| DB の合計が約 125 GB | 表の形が決まり、約 150 GB の見込み（後で、監査のセグメントを 5 分ごとにして約 140 GB）。前の計算は残した | [capacity.md](capacity.md) の 7.1 節 |

### 判断に回したもの

- 決まっていなかった保持の期間は、[ADR-0081](../decisions/0081-row-retention-where-undecided.md) に仮の値を置いた。
- 残した論点は [data-model.md](data-model.md) の 9 節の G1〜G8。このうち G4（アカウントの削除に待ちを置くか）は、2026-12-23 に PM が、取り消せる 72 時間を置くと決めた。
- 端末の手元で `ak/local-store` の用途を 3 つ足した（登録の最後の通、監査の申告、診断）。暗号の担当が確かめる。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- 食い違い DOC-075・076・077・079・093 は、仮の扱いで設計を進めると決めた。どれも、出さないか、狭いほうに倒す扱いである。
- **待ちのまま**：上の 5 件の暗号のレビュー（CR-02・03・11・13・33・36・37・40）と、P27（価格の額。推奨がない。→ 下の節で決めた）。レビューが終わるまで、関係する Epic を受け入れない決まりは変えていない。

## 2026-12-23：有料のプランの価格（P27）

PM が、推奨の案のとおりに決めた。1 人 月 600 円、年払いは 6,000 円（どちらも税抜）で始める。試しの組織の声と費用の実測を見て、売り始める前に確定する。根拠と計算は [billing-and-plans.md](billing-and-plans.md) にある。
