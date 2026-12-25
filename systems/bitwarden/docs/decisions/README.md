# Decisions: Bitwarden

Bitwarden の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 共通の基盤に載せ、暗号の処理は端末の Rust の 1 つのコアに閉じる | proposed |
| [0002](0002-key-hierarchy-and-server-knowledge.md) | アカウントの鍵を端末で作り、サーバーにはラップした鍵だけを預ける | proposed |
| [0003](0003-login-with-opaque-and-kdf.md) | ログインは OPAQUE で行い、引き伸ばしは端末の Argon2id で行う | proposed |
| [0004](0004-ciphertext-format-and-crypto-agility.md) | 暗号文は COSE の形で文脈に結び、方式は番号の組で替える | proposed |
| [0005](0005-organization-sharing-and-key-verification.md) | 共有はコレクションごとの鍵を人ごとにラップし、相手の公開鍵を確認する | proposed |
| [0006](0006-recovery-without-operator-access.md) | 回復は利用者の回復コードと組織の回復の鍵で行い、運用者は回復できない | proposed |
| [0007](0007-encrypted-sync-and-conflicts.md) | 項目ごとに暗号文を同期し、認証したマニフェストで巻き戻しと欠落を検出する | proposed |
| [0008](0008-autofill-and-passkey-origin.md) | 自動入力とパスキーは、オリジンを確認し、利用者の操作でだけ動かす | proposed |
| [0009](0009-client-integrity-and-distribution.md) | クライアントは再現できるビルドと 2 人の署名で配り、Web の残存リスクを明記する | proposed |
| [0010](0010-unlocked-state-and-lock.md) | 解錠の鍵はメモリにだけ置き、自動で施錠し、生体は OS の鍵の保管を使う | proposed |
| [0011](0011-breached-password-check.md) | 漏えいの照合は、端末からハッシュの先頭だけを直接に問い合わせる | proposed |
| [0012](0012-organization-admin-and-audit.md) | 組織の監査は中身を持たず、サーバーが見た事実と端末の申告を分ける | proposed |
| [0013](0013-agent-boundaries.md) | 作るエージェントは暗号・回復・署名を決めず、使うエージェントには鍵を渡さない | proposed |
| [0014](0014-derivation-labels-and-context-encoding.md) | 導出のラベルと文脈の符号化 | proposed |
| [0015](0015-single-seal-function-with-key-mark.md) | 共通鍵の封印の形と、鍵の印の導き方 | proposed |
| [0016](0016-hpke-envelope-and-sender-authentication.md) | 公開鍵でのラップの形と、送り手の確認方法 | proposed |
| [0017](0017-account-rekey-replaces-identity.md) | アカウントの鍵のローテーション範囲 | proposed |
| [0019](0019-opaque-identifiers-and-keyservice-limits.md) | OPAQUE の識別子と、login-keyservice の中の試行の上限 | proposed |
| [0020](0020-passkey-unlock-with-prf.md) | パスキーの PRF を使う解錠 | proposed |
| [0021](0021-device-approval-with-qr-and-psk.md) | 新しい端末の承認での鍵の渡し方 | proposed |
| [0022](0022-device-sessions-and-step-up.md) | 端末のセッションと、認証のやり直し | proposed |
| [0024](0024-manifest-header-chain-and-buckets.md) | マニフェストをヘッダー・組の表・組の 3 段に分け、ヘッダーのチェーンを 180 日残す | proposed |
| [0025](0025-local-store-and-locked-sync.md) | 未送信の変更は暗号化して先にローカルへ保存し、施錠中は確認せずに取り置く | proposed |
| [0026](0026-resend-after-restore-epoch.md) | 復旧後は、ローカルのヘッダーのチェーンをそのまま追記して戻す | proposed |
| [0027](0027-history-trash-and-long-offline.md) | 履歴・ゴミ箱は中身の中に持ち、競合の採用されなかった値は利用者が見るまで残す | proposed |
| [0028](0028-content-and-key-wrap-in-separate-rows.md) | 項目の中身とラップ済みの鍵を別の行に置き、端末が作る ID に時刻を入れない | proposed |
| [0029](0029-signed-roster-chain.md) | 名簿は全体を毎回書き、変更できる役割が署名したチェーンにする | proposed |
| [0030](0030-collection-access-list-and-groups.md) | コレクションの権限の表に署名し、グループは端末が人へ展開する | proposed |
| [0031](0031-invitation-and-fingerprint-entry.md) | 指紋は「一致した」を押させず、聞いた数字を入れさせる | proposed |
| [0032](0032-member-removal-and-staged-rekey.md) | 脱退は名簿で締め、鍵の世代は下書きを作って 1 回で切り替える | proposed |
| [0034](0034-recovery-code-encoding-and-derivation.md) | 回復コードの形式と導出 | proposed |
| [0035](0035-recovery-waits-and-sealed-vault.md) | 回復待ちと、作り直しの前の保管庫の扱い | proposed |
| [0036](0036-organization-recovery-flow-and-key.md) | 組織の回復の流れと、回復の鍵のローテーション | proposed |
| [0038](0038-fill-channel-bound-to-document.md) | 入力の値は、文書に結び付けた経路で渡す | proposed |
| [0039](0039-field-detection-rules.md) | 入力欄は、端末内の一般の規則と、組み込みの補助の辞書で見つける | proposed |
| [0040](0040-save-prompt-and-draft-first.md) | 保存の提案は拡張の画面で行い、生成した値は入力前に下書きにする | proposed |
| [0041](0041-equivalent-domains-by-owner.md) | 同等のドメインは、利用者か組織の管理者が登録した組だけを使う | proposed |
| [0042](0042-extension-passkey-interception.md) | 拡張のパスキーは、ページの呼び出しを中継して受け、範囲外はブラウザに返す | proposed |
| [0043](0043-rp-id-and-client-data-responsibility.md) | RP ID を確認する者と clientData を作る者を口ごとに決める | proposed |
| [0044](0044-passkey-registration-durability.md) | パスキーは保存してから返し、バックアップの印はサーバーが受けた時に立てる | proposed |
| [0046](0046-extension-key-holding-context.md) | 拡張の鍵は、Chrome では offscreen の文書、ほかでは背後のページが持つ | proposed |
| [0047](0047-extension-permissions-and-isolation.md) | 拡張は https のページに小さな部品だけを常駐させ、ページ側の部品を信用しない | proposed |
| [0048](0048-web-client-containment.md) | Web のクライアントは未送信の変更だけをローカルに置き、専用の Worker と CSP で囲む | proposed |
| [0049](0049-generator-and-totp.md) | 生成は vault-core の一様な乱数で行い、TOTP のシークレットは項目の中に置く | proposed |
| [0051](0051-mobile-local-store-and-fill-index.md) | スマートフォンのローカル DB は暗号文のまま持ち、入力用索引を暗号化して添える | proposed |
| [0052](0052-autofill-extension-unlock-by-os-key.md) | 自動入力の拡張は OS の鍵の保管で解錠し、拡張の中で Argon2id を動かさない | proposed |
| [0053](0053-android-fill-entry-points.md) | Android は自動入力サービスと Credential Manager を使い、ユーザー補助を使わない | proposed |
| [0055](0055-dual-build-comparison-and-signing-gate.md) | 2 か所のビルドを署名前で比べ、一致したものだけを署名する | proposed |
| [0056](0056-public-release-log.md) | リリースの公開記録を自分で持ち、第三者の追記の記録に固定する | proposed |
| [0057](0057-rollout-stages-per-store.md) | 段階的な公開をストアごとの仕組みに対応付け、Web は同時に 2 つまでにする | proposed |
| [0058](0058-minimum-and-blocked-client-versions.md) | 古いクライアントは読み出しだけにし、悪いバージョンはすべて拒否する | proposed |
| [0059](0059-import-by-preview-and-rerun.md) | 取り込みは端末で解き、確認後に入れ、やり直しで増えない | proposed |
| [0060](0060-portable-encrypted-export.md) | 暗号化した書き出しは、本サービスがなくても開ける形にする | proposed |
| [0061](0061-health-results-in-system-items.md) | 健康の検査結果は、まとめた項目に置き、元の項目を書き換えない | proposed |
| [0063](0063-signed-policies-that-only-tighten.md) | 組織の方針は所有者が署名し、保護を強める向きにだけ適用する | proposed |
| [0064](0064-audit-event-shape-and-delivery-ranges.md) | 監査は種類の欄を必ず持ち、「渡した」は範囲で 1 行にまとめる | proposed |
| [0065](0065-support-console-without-takeover-actions.md) | サポートの画面から、乗っ取りに使える操作を外す | proposed |
| [0067](0067-plans-entitlements-and-seats.md) | プランは組織の機能だけを分け、席は参加した人の期間の最大で数える | proposed |
| [0068](0068-payment-provider-and-sales-channels.md) | 請求は決済代行に任せ、S1 は組織の契約を Web だけで売る | proposed |
| [0069](0069-behaviour-after-payment-stops.md) | 支払いが止まっても、閲覧・更新・書き出し・保護のための操作は続けられる | proposed |
| [0070](0070-legal-config-catalog.md) | 法務の結論は `legal.*` のカタログで持ち、未設定なら送らない・売らない側にする | proposed |
| [0071](0071-authority-requests-and-preservation.md) | 開示の求めは案件で受け、持っているものの範囲だけを 2 人で取り出す | proposed |
| [0072](0072-external-destination-register.md) | 外部へ送る情報を 1 つの台帳で持ち、画面と通信の検査に同じものを使う | proposed |
| [0073](0073-deletion-order-and-precedence.md) | 消す時は、保全・取り消しの待ち・期限の順に見て、ラップ済みの鍵から先に消す | proposed |
| [0074](0074-key-inventory-and-rotation.md) | 運用の鍵を 1 つの台帳で持ち、鍵ごとに失った時と漏れた時を決める | proposed |
| [0075](0075-operator-access-and-split-of-secrets.md) | 運用者は常設の権限を持たず、DB とシードに同じ人が届かないようにする | proposed |
| [0076](0076-vulnerability-intake-and-disclosure.md) | 脆弱性の報告を公開の窓口で受け、直した後に守れなかったことも公表する | proposed |
| [0078](0078-accounts-network-and-separation-of-duties.md) | AWS のアカウント、ドメイン、API の入口の分け方 | proposed |
| [0079](0079-osaka-warm-standby-and-reopen-order.md) | 大阪への切り替えの形と、書き込みを再開するまでの順序 | proposed |
| [0080](0080-short-backup-retention.md) | DB のバックアップの保持の長さと、置き場所 | proposed |
| [0081](0081-row-retention-where-undecided.md) | 期間の決まっていない行は、使い終わったら短く消し、争いに必要な行は 1 年残す | proposed |
| [0082](0082-content-free-server-telemetry.md) | サーバーの記録に載せる項目と、利用者の印 | proposed |
| [0083](0083-client-telemetry-counts-to-watch.md) | 端末の計測の中身と、受け取る場所 | proposed |
| [0084](0084-watch-canaries-and-lying-proxy.md) | 外形監視の作りと、保護が機能していることの確認方法 | proposed |
| [0085](0085-resync-spreading-and-admission.md) | 取り直しの殺到の散らし方と、受け入れの枠 | proposed |
| [0086](0086-shedding-order-and-login-lanes.md) | 過負荷の時に拒否する順と、ログインの枠 | proposed |
<!-- adr-index:end -->
