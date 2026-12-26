# Design log: Bitwarden

設計工程ごとに決めたことの記録。現在の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に追加する。

## 2026-12-23：統合

18 の領域の文書を 5 つに分けて並行で書き、突き合わせた。ADR はどれも `proposed` のままで、決定の意味が変わる ADR には `2026-12-23 の注記` を追加した。**独立した暗号のレビュー、PoC、承認は、どれも行っていない。** 保護についての 2 つの記述が食い違う時は、慎重なほうを採った。

### 解いたもの

保護の説明：

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 脱退した人から「抜けた後に書いた項目」を守ると書いていたが、鍵の世代を切り替えるまでの項目は、古い鍵で開く | 守られるのは**切り替え後**に書いた項目だけ | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| 「サーバーが知ること」の表に、読める 2 段階認証の TOTP の秘密、登録の記録、権限の段階、照合済みか、渡した範囲がない | 追加した | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[vault-store-breach.md](../runbooks/vault-store-breach.md) |
| 新しい端末の最初のログインで見分けられないものが、攻撃者の表にない | 節を追加した：古い包み、下げられた KDF の番号、古いマニフェスト | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[README.md](README.md) の 6 節 |
| 開く手段に「端末の鍵ペア」 | 置き続けるラップ済みの鍵にせず、承認時の 1 回だけの受け渡し（ADR-0021） | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| nonce の理由が、長く使うラップ用の鍵に当たらない | 封ごとの塩から鍵を導く。鍵の印はすべての封に付ける（ADR-0015） | [ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| 鍵を JavaScript に出さない（ADR-0001）と、`storage.session` に置く（ADR-0010） | 置くのは、背後のページが止まるブラウザだけの例外。暗号担当の承認（CR-40）まで使わない | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0010](../decisions/0010-unlocked-state-and-lock.md)、[web-client-and-extension.md](web-client-and-extension.md) |
| 預かるパスキーの BS をいつも真にする | サーバーが受けた後だけ真（ADR-0044） | [ADR-0008](../decisions/0008-autofill-and-passkey-origin.md) |
| クリップボードは 30 秒で消える | 消せない場面を書いた | [ADR-0010](../decisions/0010-unlocked-state-and-lock.md) |
| NFR-004「止まっても読める」が Web に当たらない | 拡張とアプリだけと書いた | [README.md](README.md) の 1.2 節、3 節 |
| NFR-012「100% 記録」と「同意した端末だけ」 | 100% は端末の中。サーバーへ届くのは同意した端末の件数だけで、0 件は証明ではない | [README.md](README.md) の 3 節、[quality.md](../quality.md) の 4.1 節 |
| 外部のレビューで見る点が、文書に散っていた | 表 CR を 1 か所に集めた。CR-31〜40 を足し、どれも「未実施」とした。E4・E5・E6・E10 でも、対象の行のレビューまで出さない | [crypto-core.md](crypto-core.md) の 7.1 節、[quality.md](../quality.md) の 2.1 節 |

設計と値：

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 脱退した人の仕事用（`work`）を引き継ぐ手順が、どの文書にもない | DT-REC-003 を作った：2 人の承認、名指しの 1 人、新しい世代で渡す | [recovery.md](recovery.md) の 4.6 節、[ADR-0006](../decisions/0006-recovery-without-operator-access.md)、[ADR-0036](../decisions/0036-organization-recovery-flow-and-key.md) |
| 鍵の世代を上げる人が「管理者」 | そのコレクションの `manage` の人（ADR-0032） | [ADR-0005](../decisions/0005-organization-sharing-and-key-verification.md)、NFR-008 |
| 漏えいの検査結果を項目の中に置く | まとめた別の項目に置く（ADR-0061） | [ADR-0011](../decisions/0011-breached-password-check.md) |
| 同等のドメインの組の置き場所（署名付きの方針か、`settings` か） | `settings` のコレクションの項目。サイトの名前をサーバーに見せない | [ADR-0041](../decisions/0041-equivalent-domains-by-owner.md)、[autofill.md](autofill.md) |
| Digital Asset Links の取得が、外部へ送る先の台帳に載らない | 例外の行を追加した。入力失敗の申告の行も追加した | [ADR-0072](../decisions/0072-external-destination-register.md)、[ADR-0043](../decisions/0043-rp-id-and-client-data-responsibility.md)、[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 5 節 |
| セッションが「短い期限と回転」か、長い期限か | ADR-0022 の長い期限とやり直し | [security.md](security.md) |
| 組織の回復を売り物の区別にするか | 保護と回復は分けて売らない。`feature.org_recovery` をなくした | [billing-and-plans.md](billing-and-plans.md) の 4.1 節、[ADR-0067](../decisions/0067-plans-entitlements-and-seats.md) |
| 1 項目「約 1 KiB」と、送る・置く 1,317 バイト | 1,317 バイトで計算し直した。項目だけで約 50 GB、DB の全体で約 125 GB、10,000 項目で約 14 MB | [README.md](README.md) の 2 節、[capacity.md](capacity.md) の 7.1 節、[mobile-clients.md](mobile-clients.md) |
| 定期確認が 10 分か 30 分か。AZ の停止で 500 件/s | 30 分。再接続は「変わったか」の 1 ビットで省く | [capacity.md](capacity.md)、[sync-and-offline.md](sync-and-offline.md) の 4.6 節 |
| 理由コード `manifest_conflict`、`pad_length_invalid` が、どの表にもない | サーバーの 409 は `base_rev_stale`、詰めの誤りは `E_PAD`。表 ERR と DT-SYNC-002 の対応を 1 か所に書いた | [observability.md](observability.md)、[client-release.md](client-release.md)、[crypto-core.md](crypto-core.md) の 4.8 節 |
| 喪失の性質「現在の値か履歴にある」が、履歴 10 件と合わない | PROP-SYNC-001 の文にした | [quality.md](../quality.md) の 2.2.1 節 B |
| 項目の ID を異常の報告に入れてよいか | 自動の計測には入れない。本人が送る診断だけ、本人が選べば入る | [quality.md](../quality.md) の 3 節、[observability.md](observability.md) |
| 切り替えの手順が、失った操作を「監査から」拾う。マスターパスワードの変更を失う場合がない | `narrowing_journal` から拾う。古い登録を止めてから開ける。バックアップからの全体の復元も同じ手順に入れた | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| `ops.org_recovery_enabled` が、依頼を受けるかどうか | 依頼は受けて待たせ、実行を止める | [recovery.md](recovery.md)、[runbooks/README.md](../runbooks/README.md) |
| 負荷試験の L1〜L5 が、法務の L とログインの表の行と同じ名前 | LT-1〜LT-5 | [capacity.md](capacity.md)、ADR-0085、ADR-0086 |
| `vault_delivered` の記録が E12 | E8 の `member-removal` で始める | [roadmap.md](../roadmap.md) |
| 図にない部品（`sync-stream`、`narrowing_journal`、`backup`、`log-archive`） | 追加した | [README.md](README.md) の 1.2 節 |
| 本家との違いが、領域の文書に散っていた | 25 行を足した | [README.md](README.md) の 1.4 節 |

領域の文書の Story の候補は [roadmap.md](../roadmap.md) に、試験・基準・誤りを誘う指示は [quality.md](../quality.md) に、上限・フラグ・計画の手順・定期作業は [runbooks/README.md](../runbooks/README.md) に取り込んだ。新しい手順のファイルは作っていない。

### 判断に回したもの

- PM：[intent.md](../intent.md) の P17〜P26 と、P1・P2・P10・P11・P16 への追記。
- 法務：L10、L11 と、L1・L2 への追記。
- 暗号担当と外部の専門家：[crypto-core.md](crypto-core.md) の表 CR のすべて。特に、設計を統合の中で追加した CR-37（仕事用の引き継ぎ）と、例外の CR-40。
- ADR の注記は、承認時に本文と一緒に読んでもらう。

**結果（2026-12-23）**

| 項目 | 扱い |
| --- | --- |
| 仕事用の引き継ぎと、組織の回復の再ラップ（CR-37） | 暫定の扱い（2026-12-23）：実行を出さず、依頼を待たせ、保管庫は `held` のまま残す。署名の案を 3 つの場合に分けて [recovery.md](recovery.md) の DT-REC-004 に書いた。暗号担当・外部のレビューの確認待ち（DOC-075、DOC-093）→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」） |
| `storage.session` の例外（CR-40） | 暫定の扱い（2026-12-23）：使わない。鍵を持つ所が止まったら施錠する。暗号担当の確認待ち（DOC-076）→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」） |
| ADR-0002・0004・0005 の注記 | 暫定の扱い（2026-12-23）：狭いほうの説明を正とする。暗号担当の確認待ち（DOC-077）→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」） |
| ADR-0008・0011・0041・0072 の注記（パスキーの BS、検査結果の保存先、同等のドメインの保存先、Digital Asset Links） | 決定：現在の注記の読みで確定した。外部への送信の扱いは、法務の確認待ち（L2）（DOC-078） |
| ログインの途中の状態を封印する鍵 | 暫定の扱い（2026-12-23）：起動時だけ開く鍵として台帳に追加する。暗号担当（CR-11）と Ops の確認待ち（DOC-079）→ 2026-12-26 に決めた（下の「残っていた確認待ちを決める」） |
| `account_ref` の鍵の保存先 | 決定：`prod` の Secrets Manager（DOC-080） |
| 3 つの台帳の保存先 | 決定：`security` のアカウント。`authority_requests` を見てよい人と保持は、法務の確認待ち（L4）（DOC-081） |
| 監査のセグメントの間隔 | 決定：5 分。1,000 件で早く閉じる（DOC-082） |

### 事実の確認（2026-12-23）

| 項目 | 結果 |
| --- | --- |
| 本家の白書（暗号の形式、KDF、項目の鍵、ML-DSA-44、変更履歴） | 最後まで読み、確認した |
| 本家の価格、監査、パスキーでのログイン、Shared folders、指紋の語句、バックアップ 7 日、クリップボード 5 分、施錠の「しない」、組織の回復のプラン、新しい端末の確認の外し方、JSON とパスキー、状態のページ | 確認した |
| HPKE の新しい文書、耐量子の組、key transparency、NIST SP 800-38D の改訂 | 確認した。どれも、`suite` 1 を今すぐ変える理由にはならない |
| 拡張の RP ID（Chrome 122、Firefox 150） | MDN で確認した。Safari は**未検証** |
| 範囲の API、`Origin` | HIBP と MDN で確認した。`Origin` から本製品の利用者だと伝わりうることを台帳に書いた |
| Google Play の日本での別の決済 | 確認し、ADR-0068 を直した |
| 悪意のあるサーバーの研究（3 製品、25 件） | 発表のページの要旨で確認した。攻撃の番号と対策の細目は PDF だけにあり、**未検証** |
| Firefox の割合の公開 | 見つからない。割合なしで設計した |
| `documentId` の対応のバージョン、Firefox の CSV の列、Edge の割合の公開、iOS の拡張のメモリ上限、AWS の単価 | **未検証**。PoC で確認する |
| 輸出管理の Q&A（経済産業省）、漏えいの報告の規則の見直し、最終確認画面のガイドライン、CRYPTREC のリストの中身 | **未検証**。ページが取得を拒否したか、PDF だけにある。法務と暗号担当が原本で確認する |

### 持ち越し

- 暫定値（待ち、期限、上限、性能）は、各 PoC で測るまで仮のまま。
- 台帳の「国」と「相手の名称」、決済代行、Edge のストアは、選定の後に埋める。
- データモデル工程で、下の項目を表にする。

### データモデル工程への項目

各領域の文書の最後の節に、列まで書いてある。ここは、もれを見つけるための一覧である。

| 領域 | サーバーの表 | 端末内・暗号文の中 |
| --- | --- | --- |
| [crypto-core.md](crypto-core.md) | `key_wraps`、`identities`、`accounts` の `ak_epoch`・`suite_write`、`account_rekey_drafts`、項目の `suite`・`format`・`sealed_content`・`sealed_item_key`・`object_rev`・`key_epoch` | `max_ak_epoch`、`local_wrap`、固定した自分の指紋 |
| [login-and-sessions.md](login-and-sessions.md) | `opaque_records`、`login_attempts`、`login_counters`、`devices`、`sessions`、`login_passkeys`、`two_step_methods`、`device_requests` | セッションの秘密、端末の印、`max_ksf_id`、登録の最後の通（14 日） |
| [sync-and-offline.md](sync-and-offline.md) | `vaults`、`vault_items`、`item_key_wraps`、`manifest_headers`、`manifest_buckets`、`manifest_tables`、`sync_restore_state` | `items`、`base`、`queue`、`staged`、`headers`、`rosters` |
| [organizations-and-sharing.md](organizations-and-sharing.md) | `organizations`、`org_rosters`、`org_members`、`org_invitations`、`collections`、`collection_acls`、`collection_key_wraps`、`rekey_drafts` | — |
| [recovery.md](recovery.md) | `recovery_codes`、`recovery_requests`、`recovery_notices`、`sealed_vaults`、`org_recovery_keys`、`org_recovery_key_boxes`、`org_recovery_requests`、`work_handover_requests` | — |
| [autofill.md](autofill.md) | なし | `urls`、`trusted_apps`、`draft`、`equivalent_hosts`、`never_save_hosts`、`fill_disabled_hosts`。拡張のメモリの経路 |
| [passkeys.md](passkeys.md) | なし | `passkeys[]`、サーバーが受けた印、索引（`rp_id`、`credential_id`） |
| [web-client-and-extension.md](web-client-and-extension.md) | なし | 拡張の保存場所、メモリの鍵と `lock_deadline`、Web の未送信の列、`totp` |
| [mobile-clients.md](mobile-clients.md) | なし | 共有の DB、`device_wrap`、`fill_index`、`device_unlock_key` |
| [client-release.md](client-release.md) | `client_releases`、`release_log_entries`、`client_version_policy` | 最後の 426 の種類と時刻 |
| [import-export-and-health.md](import-export-and-health.md) | なし | `import_id`、`imported_from`、`password_changed_at`、`health_results`、書き出しのファイルの形式 |
| [admin-and-audit.md](admin-and-audit.md) | `org_audit_events`、`org_audit_segments`、`org_policy_documents`、`support_cases` | 送る前の申告の列、チェーンの先頭のバックアップ |
| [billing-and-plans.md](billing-and-plans.md) | `org_contracts`、`org_contract_transitions`、`org_seat_periods`、`org_entitlements`、`billing_webhook_inbox`、`contract_notices` | — |
| [regulatory-compliance-japan.md](regulatory-compliance-japan.md) | `legal_config_values`、`legal_config_changes`、`authority_requests`（`security` のアカウント）、`preservation_holds` | 送信ごとの同意。`external_destinations` はコードと同じ場所 |
| [security.md](security.md) | `privileged_access_grants`、`vulnerability_reports`（どちらも `security` のアカウント） | `key_ledger` はコードと同じ場所 |
| [infrastructure.md](infrastructure.md) | `narrowing_journal`（DynamoDB）、`narrowing_outbox` | — |
| [observability.md](observability.md) | `telemetry_daily`（`watch`）、`log_ref_keys` | `diagnostics`、`telemetry_consent` |
| [capacity.md](capacity.md) | `rate_counters`、`service_state.shed_level` | `last_verified_sync_at`、`next_attempt_at` |

名前と形をそろえるもの：

- 項目の表：crypto-core は `items` の中に鍵の封印を置き、sync-and-offline は `vault_items` と `item_key_wraps` に分ける。鍵の世代を替える時に中身を書き直さないので、分ける形を先に検討する。
- `key_wraps`（アカウントの鍵）、`item_key_wraps`、`collection_key_wraps` の列名（`sealed` か `wrap` か）。
- 端末のローカルの `items` と、サーバーの表名の重なり。
- `sync_restore_state` の `reason` の列は、sync-and-offline にすでにある。上げるのは infrastructure のワークフロー。
- `support_cases` と `privileged_access_grants` は、案件番号で結ぶ。
- `vault_items.created_seq` を落とさない。「渡した」の範囲から項目を出すのに必要である。
- `accounts` のすべての列は、どの文書にもまとまっていない。
- 消す時：アカウントの作り直し、組織の 180 日、保全フラグのある行、封印した保管庫の 90 日の順と優先を 1 か所に書く。

## 2026-12-23：データモデル

上の一覧を表にし、[data-model.md](data-model.md) と [data-model/](data-model/) の 13 のファイルに書いた。`prod` の Aurora の表は 63。ADR はどれも `proposed` のままで、**独立した暗号のレビューも、PoC も行っていない。**

### 最初に決めた 4 つ

| 項目 | 結論 | 場所 |
| --- | --- | --- |
| 項目の表名と形 | `vault_items`（中身）と `item_key_wraps`（包み、1 項目に 1 行）。端末内は `local_items` | [ADR-0028](../decisions/0028-content-and-key-wrap-in-separate-rows.md) |
| ラップした鍵の列名 | 共通鍵の封印は `sealed_*`、公開鍵の箱は `*_box`、サーバーが開けるものは `kms_sealed_*` | [data-model.md](data-model.md) の 3.1 節 |
| `accounts` のすべての列 | 18 列。領域の文書になかったもの（2 つ目のメールアドレス、削除の依頼、止めた時刻など）を足した | [accounts-and-keys.md](data-model/accounts-and-keys.md) の 2 節 |
| 消す順と優先 | 保全、取り消しの待ち、通知、期限の順に見る。配布の停止、包み、中身、平文の順に消す | [ADR-0073](../decisions/0073-deletion-order-and-precedence.md) |

### 名前をそろえたもの

| 前 | 後 | 理由 |
| --- | --- | --- |
| `collection_key_wraps` | `collection_key_boxes` | 公開鍵の箱なので |
| `account_rekey_drafts` と `rekey_drafts` | `rekey_drafts`・`rekey_draft_items` | 同じ仕事を 1 つの形で |
| `collection_acl`、`admin_vault` | `collection_acls`、`collections.kind` の `admin` | ADR-0030 だけが違う名前だった |
| `org_recovery_keys.key_epoch` | `recovery_epoch` | コレクションの世代と紛らわしい |
| `login_passkeys.credential_id` | `passkey_credential_id` | OPAQUE の `credential_id` と紛らわしい |
| `sealed_state`、`sealed_secret` | `keyservice_sealed_state`、`kms_sealed_secret` | 端末だけが開ける封印と区別する |
| `organizations.plan_id`、`login_passkeys.has_wrap`、`collections.key_epoch` | 置かない | ほかの表と二重だった |

追加した表：`public_identities`、`email_challenges`、`two_step_backup_codes`、`account_change_markers`、`collection_access`、`vault_delivery_marks`、`support_actions`、`org_billing_contacts`、`billing_checkouts`、`outbox`、`deletion_jobs`。どれも、領域の文書に振る舞いがあり、置く場所がなかったものである。

### 直した値と説明

| 食い違い | 結論 | 直した文書 |
| --- | --- | --- |
| 「サーバーが知ること」の表に、列に現れるものが載っていない | 追加した：表示名、2 つ目のメールアドレス、請求先、端末名、通知の宛先、鍵の世代、削除マーカー、コレクションの種類、方針の残り、端末の申告 | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[vault-store-breach.md](../runbooks/vault-store-breach.md) |
| 弱いメンバー 1 人から組織の中身が開くことと、Web が開くたびに「新しい端末」と同じであることが、書かれていない | 追加した | [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| 10,000 項目が約 12 MB（ADR-0048）と約 14 MB（sync-and-offline） | 約 14 MB | [ADR-0048](../decisions/0048-web-client-containment.md) |
| 復旧のやり直しの対象に、組織の削除と、封印した保管庫の早期削除依頼がない | 追加した | [ADR-0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md) |
| `recovery_codes` が「`account_id` で一意」だと、作り直しの間の 2 つを置けない | 部分的な一意を 2 つ | [recovery.md](data-model/recovery.md) の 2 節 |
| DB の合計が約 125 GB | 表の構造が決まり、約 150 GB の見込み（後で、監査のセグメントを 5 分ごとにして約 140 GB）。前の計算は残した | [capacity.md](capacity.md) の 7.1 節 |

### 判断に回したもの

- 決まっていなかった保持期間は、[ADR-0081](../decisions/0081-row-retention-where-undecided.md) に暫定値を置いた。
- 残した論点は [data-model.md](data-model.md) の 9 節の G1〜G8。このうち G4（アカウントの削除に待ちを置くか）は、2026-12-23 に PM が、取り消せる 72 時間を置くと決めた。
- 端末のローカルで `ak/local-store` の用途を 3 つ足した（登録の最後の通、監査の申告、診断）。暗号担当が確認する。

## 2026-12-23：待ちの項目を推奨で進める

PM が、待ちの項目をいったん推奨どおりに進めると決めた。検証や法務の結論で前提が変われば見直す。ADR は `proposed` のままである。

- 食い違い DOC-075・076・077・079・093 は、暫定の扱いで設計を進めると決めた。どれも、出さないか、狭いほうに倒す扱いである。
- **待ちのまま**：上の 5 件の暗号のレビュー（CR-02・03・11・13・33・36・37・40）と、P27（価格の額。推奨がない。→ 下の節で決めた）。レビューが終わるまで、関係する Epic を受け入れない決まりは変えていない。→ 2026-12-26 に、5 件の扱いを設計にした。レビューは、まだ行っていない。

## 2026-12-23：有料プランの価格（P27）

PM が、推奨案のとおりに決めた。1 人 月 600 円、年払いは 6,000 円（どちらも税抜）で始める。試験運用組織の声と費用の実測を見て、売り始める前に確定する。根拠と計算は [billing-and-plans.md](billing-and-plans.md) にある。

## 2026-12-24：壊れる順番を探す見直し

中心となる約束は「自分のパスワードを開けるのは、自分だけである。預かる会社にも、サーバーを丸ごと盗んだ人にも開けない（マスターパスワードが推測しやすい時を除く）。1 台でマスターパスワードや鍵を替えても、どの端末でも開け、保存したパスワードは 1 つもなくならない。忘れても、紙の回復コードで開く。共有から外した人は、その後に書いたものを読めない。変えても守れないものは、そう伝える」である。この約束がどの順番で壊れるかだけを探して、鍵、ログイン、同期、共有、回復、復旧の文書を読み直した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

盗まれたコピーの守り方（鍵は端末で作り、ラップ済みの鍵だけを預け、推測に必要な秘密を離す）は、正しかった。穴は、本人が何かを替えた直後にあった。替えた端末とサーバーは新しくなるが、圏外の端末、紙、ほかの人の名簿、バックアップは、まだ替える前のままである。文書のままだと、約束が壊れる順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 圏外のスマートフォンで保存したパスワードが、届く前に消える（DOC-378） | スマートフォンが圏外で保存する → パソコンでマスターパスワードを変える → スマートフォンがつながる：セッションを切られた端末は、手元をすべて消す。または、`account_rekey` の後にログインし直し、新しい `ak_epoch` だけを覚えて止まる：自分の古いラップ済みの鍵を拒否し、変更が開かない。または、外した端末が 30 日より後につながる：「消せ」と答える行がもうない | サーバーの応答で手元を消すのは、端末を外した時と、アカウントを消した時だけにする。ほかの端末は、ログインし直してから送る。再ラップはローカルの 1 回の書き込みにし、外した端末の行は、消し終えたと伝わるまで残す（[login-and-sessions.md](login-and-sessions.md) の 4.6 節、[crypto-core.md](crypto-core.md) の 4.7 節、[ADR-0022](../decisions/0022-device-sessions-and-step-up.md)、[ADR-0081](../decisions/0081-row-retention-where-undecided.md)） |
| `account_rekey` をした人のコレクションが、誰にも開けなくなる（DOC-379） | 仕事用を持つ人が `account_rekey` をする：古い秘密鍵を消す → 所有者が照合して名簿に書く → 仕事用は本人しか開けないので、ラップし直せる人がいない。所有者が 1 人の組織では、名簿に書ける人もいない | 古い公開鍵ペアを、新しい AK で封印し直して残し、前の箱を開くのに使う。所有者は、自分の新しい指紋を古い鍵で署名して名簿に書ける。名簿に書ける人がほかにいない時は、`manage` の人が照合する（[crypto-core.md](crypto-core.md) の 4.7 節、[organizations-and-sharing.md](organizations-and-sharing.md) の 4.3 節、[ADR-0017](../decisions/0017-account-rekey-replaces-identity.md)、[ADR-0029](../decisions/0029-signed-roster-chain.md)） |
| 変えた後に、古いマスターパスワードで入れて、新しいものでは入れない（DOC-380） | 1 台目が、古いパスワードで KDF の引き上げを始める → 2 台目がマスターパスワードを変える → 1 台目の引き上げが届き、上書きする。または、古いパスワードでのログインが途中まで進む → 変更が届く → 残りの通や 2 つ目の要素で、ログインが通る | 登録を置き換える時と、ログインの 3 通目の後に、始めた時の `credential_id` を現在の登録と比べる。確認の途中のセッションも切る（[login-and-sessions.md](login-and-sessions.md) の 4.2・4.3・4.6 節、[data-model/login-and-sessions.md](data-model/login-and-sessions.md)） |
| DB が少し前に戻ると、替える前のパスワードで入れて、今のものでは入れない（DOC-381） | `account_rekey` をする → 変更がコピーされる前に、大阪へ切り替える：`narrowing_journal` にこの操作の記録がない。入れ替えた端末は、前より小さい `ak_epoch` を拒否するので、同期もできない | `account_rekey` も、新しい番号と一緒に記録する。失った時は、古い登録を止め（消さない）、開ける端末で、記録より大きい番号でやり直す。済むまで、個人保管庫の追記は受けない。登録の再送は、現在の登録が止められている間だけ受ける（[ADR-0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md)、[ADR-0026](../decisions/0026-resend-after-restore-epoch.md)、[disaster-recovery.md](../runbooks/disaster-recovery.md)） |
| 紙の回復コードが、知らないうちに使えなくなる（DOC-382） | `account_rekey` をする → 新しい回復コードを表示する前に、アプリが止まる：ローカルの紙は、もう何も開かない | 新しいコードを書き取って確認してから、切り替える。復旧で作り直しを失った時は、開けるコードがないと伝える（[crypto-core.md](crypto-core.md) の 4.7 節、[recovery.md](recovery.md) の 4.1・5 節） |
| 人を外すと、正しい権限の表が拒否され、コレクションが開かない（DOC-383） | 1 人を名簿から外す：権限の表にはまだ載っているので、Web と新しい端末が「名簿にいない人」として拒否する。または、1 人を外す → 管理者の端末が次の世代を下書きする → 2 人目を外す → 切り替わる：どの端末も拒否し、続けられる人がいない | 現在の名簿になくても、名簿のチェーンに載っていた人なら、表を受け入れる。その人へのラップ済みの鍵は作らず、「鍵のローテーション待ち」を出す（[organizations-and-sharing.md](organizations-and-sharing.md) の 4.3 節の行 9・9b、[ADR-0030](../decisions/0030-collection-access-list-and-groups.md)） |
| バックアップから戻すと、正しいマスターパスワードで開かない（DOC-384） | シードを新しくする → 全員が移る → 古いシードを消す → DB を 1 日前へ戻す：まだ移っていない人の登録が戻る | 古いシードは、使う登録がなくなってから 14 日（バックアップの保持）は消さない（[data-model/login-keyservice.md](data-model/login-keyservice.md)、[login-key-loss-or-compromise.md](../runbooks/login-key-loss-or-compromise.md)） |
| 鍵を替えた後に、他人の始めた回復が終わる（DOC-385） | 他人が、見つけた紙で回復を依頼する → 本人が通知に気づき、マスターパスワードを変える → 72 時間が過ぎる → 回復が終わる | マスターパスワードの変更、回復コードの作り直し、`account_rekey` で、進んでいる依頼も取り消す（[recovery.md](recovery.md) の 4.3 節、[ADR-0035](../decisions/0035-recovery-waits-and-sealed-vault.md)） |

ページを作る間に、もう 1 つ見つけた（DOC-415）。すべて盗まれた後に、利用者へ依頼する 3 つのことの順番が手順書になかった。マスターパスワードを変える → サイトのパスワードを変えて保存する → `account_rekey` をする → バックアップごと、もう一度盗まれる、の順で、1 回目のコピーを開けた人が新しい値も読める。マスターパスワード → `account_rekey` → サイトの順に依頼することにした（[vault-store-breach.md](../runbooks/vault-store-breach.md) の対処 4・5）。

- **採らなかった案**：
  - 送っていない変更のない端末だけに、手元を消させる。変更が残っているかをサーバーは知らない。
  - 古いラップ済みの鍵をサーバーに残し、圏外だった端末がそのまま続けられるようにする。変更後に盗まれたコピーが、古いマスターパスワードで開く。
  - 失った `account_rekey` を復旧後に再送する。端末が、前より小さい番号を受け入れる例外をいくつも持つことになる。やり直すほうが、規則が増えない。
  - 失った `account_rekey` の時に、古い登録とラップ済みの鍵を消す。入れ替えた端末をなくした人が、前の手段で開く経路もなくなった。
  - 世代を切り替える時に、名簿をもう一度比べる。権限の表の受け入れを直せば、不要だった。
- **あわせて直した食い違い**：
  - PROP-KEY-003 は、`account_rekey` の後の書き込みが、古い鍵では開かないと書いていた。コレクションでは、世代が上がるまで成り立たない。
  - 回復の例では、落としたスマートフォンが、外していないのに消えることになっていた。終わりの画面で外す（[recovery.md](recovery.md) の 4.5 節）。
  - アカウントの削除後に、つながった端末へ「消せ」と答える行を、残すものの表に追加した（[ADR-0073](../decisions/0073-deletion-order-and-precedence.md)）。
- **残る制限**：
  - 盗まれたコピーは、その日のマスターパスワードの強さでしか守られない。後から変えても、コピーには効かない。バックアップには、変える前のラップ済みの鍵が 14 日残る。
  - 圏外の端末では、ログインし直すまで、古いマスターパスワードで開く。外した端末も、つながるまで消えない。
  - 復旧で `account_rekey` を失い、入れ替えた端末もなくした人は、アカウントを作り直し、封印した保管庫を前の手段で開く（[recovery.md](recovery.md) の R9）。
  - Web の閉じた画面に残る未送信の変更は、別の端末で `account_rekey` をすると、開けなくなる。残すには鍵の新しい用途が必要なので、暗号担当の判断を待つ。→ 2026-12-26 に決めた。
  - `manage` を持っていた人が抜けた後に署名した権限の表を、端末は、抜ける前のものと見分けられない。見分け方は、暗号担当とレビュー（CR-36）の判断を待つ。→ 2026-12-26 に決めた。

「サーバーが丸ごと盗まれたら、パスワードはどこまで守れるか」のモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは、使い捨てのモデルで確認した。モデルに入れていないのは、一部の項目を開けない端末での `account_rekey`、`narrowing_journal` そのものを失った場合、復旧後の KDF の番号、名簿の署名が最後まで行われない脱退、端末の保存場所が本当に 1 回で書けるかである。

## 2026-12-24：止める理由が 2 つ重なった時の見直し

止める理由を 1 つの値で持つと、2 つ重なった時に片方が消える。Stripe の入金で見つけたこの型を、サポートが止めるアカウントと組織に適用した。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 侵害を疑って止めたアカウントが開く（DOC-550） | 奪った者が削除を求める → サポートが止める → 依頼が取り消され、`active` に戻る | 止めた 1 件を戻す 1 件で終わらせる。`status` は、残っている理由から求める（[data-model/accounts-and-keys.md](data-model/accounts-and-keys.md) の 2 節、[data-model/audit-and-support.md](data-model/audit-and-support.md) の 5 節） |
| 止めている間に、保管庫が消える（DOC-550） | 奪った者が削除を求める → サポートが止める → 72 時間が過ぎる | 優先順に「サポートが止めている間は消さない」を追加する（[ADR-0073](../decisions/0073-deletion-order-and-precedence.md)） |

- **先にロックし、それから読む。** 残っている理由を読んでから行をロックすると、読んだ後に追加された理由を見落とす。
- **消去は停止を待つ。** 乗っ取った者が削除を依頼したのかもしれないからである。待つだけでは足りなかった。停止を解いた直後に、残っていた依頼で消えた。そこで、解く前に、依頼を持ち主に確認する。
- **引き受けるもの**：止めている間は、削除の依頼に応じる時期が延びる。それでよいかは、法務の確認待ち（L1）に含めた。

起こりうる順番は、使い捨てのモデルですべて試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：切り替えの直前に押された、取り消しと停止

東京が急に止まると、最後の数秒から 1 分の書き込みは、大阪に届かない。その中に「やめる」「止める」が入っていると、誰も気づかないまま、続きが進む（DOC-584、DOC-586）。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 取り消したはずの削除（アカウント、組織、封印した保管庫）が、行われる | 依頼した通知が届く → 本人が取り消す → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、消える | もう一度通知し、72 時間を数え直す |
| 取り消した回復がそのまま進んで終わる | 回復が始まる → 本人が端末かメールから取り消す → 東京が止まり、取り消しは大阪に届かない → 待ちが終わり、依頼した側が入る | 記録（`narrowing_journal`）をやり直した後、残った待ちはもう一度通知し、初めから数え直す |
| 担当が止めたアカウントや組織に、また暗号文が配られる（DOC-593） | 侵害を疑って、担当が止める → 東京が止まる → 大阪が受け付けを再開する → 配る | 開ける前に、決めた担当に聞いて入れ直す |

- **狭める操作の記録に、削除の求めだけがあり、取り消しがなかった。** やり直すと、取り消した依頼が生き返った。依頼と取り消しの両方を入れ、対象ごとに、最後の 1 つだけを適用する。
- **それだけでも足りなかった。** 記録の複製も遅れるので、直前の取り消しは記録からも失われる。だから、通知し直して、72 時間を数え直す。
- 回復待ちは、前は「切り替えの長さだけ延ばす」としていた。延ばしても、失った取り消しは戻らない。
- **残る制限**：直前に依頼した削除は、依頼したこと自体が失われる。アカウントは残るので、本人が気づいて、もう一度頼むしかない。
- **引き受けるもの**：計画外の切り替え後、削除と回復が最長 72 時間延びる。

起こりうる順番は、題材に共通の使い捨てのモデルですべて試した。取り消した削除は、求めだけの記録では 204 通りのうち 73 で壊れ、直した形は 839 通りで壊れなかった。回復待ちは、削除の待ちと同じ形なので、別には試していない。担当の停止も、ほかの題材と同じ形なので、試していない。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：招待のメールのリンク

招待のリンクを、`org-api` から `worker` へどう渡すかを書いた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-626）。[data-model/organizations.md](data-model/organizations.md) の 5 節にある。仕組みはすでにあった。`outbox` は、一度だけのリンクを KMS の鍵で封印して持ち、送ったら消す。招待の表の説明に、それを使うことが書かれていなかった。

サポートは、招待のメールをもう一度送れる（[admin-and-audit.md](admin-and-audit.md) の 4.5 節）。その時は新しいトークンを作るので、前に届いたリンクは使えなくなる。

文書を読んで見つけた。見直しは AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-26：残っていた確認待ちを決める

確認待ちの 7 件を、案のとおりに決めた（[open-decisions.md](../../../../docs/open-decisions.md) の DOC-075、076、077、079、093、386、387）。**暗号のレビューは、まだ 1 つも行っていない。** 決めたのは、設計と、レビューまで出さないものの範囲である。

| 問い | 決めたこと |
| --- | --- |
| 閉じた Web の画面に残る未送信の変更が、`account_rekey` で開けなくなる（DOC-386） | Web の端末ごとの `ak/local-store` の鍵だけを、新しい AK で封印して 14 日残す（[crypto-core.md](crypto-core.md) の 4.7 節） |
| 抜けた人が署名した権限の表を、抜ける前のものと見分けられない（DOC-387） | 受け入れて読むが、残る `manage` の人が見直して署名し直すまで、新しい世代の鍵を配らない（[organizations-and-sharing.md](organizations-and-sharing.md) の DT-SHARE-001 の行 9a、4.6 節） |
| 仕事用の引き継ぎと、組織の回復の再ラップ（DOC-075、093） | CR-37 のレビューが済むまで、実行を出さない。依頼は待たせ、保管庫は `held` のまま残す（[recovery.md](recovery.md)） |
| `storage.session` に鍵を置く例外（DOC-076） | 使わない。鍵を持つ所が止まったら施錠する（[ADR-0046](../decisions/0046-extension-key-holding-context.md)） |
| ADR-0002・0004・0005 の注記の読み（DOC-077） | 狭いほうの説明を正とする |
| ログインの途中の状態を封印する鍵（DOC-079） | 起動時だけ開く鍵として台帳に載せる（[ADR-0074](../decisions/0074-key-inventory-and-rotation.md)） |

- **案から変えたこと**：DOC-386 の案は、古い AK を新しい AK で封じて残す形だった。必要なのは未送信の列を開く鍵だけなので、AK は残さず、端末ごとに導いた鍵だけを残す。
- **案に追加したこと**：
  - 続けて入れ替えても消えないように、残す鍵は AK の世代ごとに持つ。入れ替えの途中で別のブラウザがログインしたら、切り替えをやり直す。
  - 権限の表の見直しは、公開鍵を替えた人が署名した表にも当てはめる。替える前の鍵が漏れていることがあるためである。
- **採らなかった案**：署名した人が今も名簿にいることを、権限の表の条件にする。正しい表まで拒否し、誰も続けられなくなる。
- **引き受けるもの**：表の見直しは人の手間になる。見直しが終わるまで、抜けた人は、持っている鍵で新しい書き込みを開けうる。
- **確認が残っているもの**：CR-02・03・06・11・13・33・36・37・40 のレビュー。関係する Epic は、済むまで受け入れない。

DOC-386 は、使い捨てのモデルで、入れ替え 2 回、保存 2 回、ログイン 3 回までのすべての順番を試した。残さない形は 5,834 通りのうち 718 で、開けない変更が出た。端末ごとに最後の鍵だけを残す形は 8,123 通りのうち 347 で、世代ごとに残すだけの形は 8,588 通りのうち 142 で、まだ残った。端末の一覧も比べる形では、13,933 通りで 1 つも出なかった。モデルに入れていないのは、14 日の期限と、サーバーが行を隠すことである。ほかは、文書を読んで決めた。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。
