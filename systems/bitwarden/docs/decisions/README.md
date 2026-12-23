# Decisions: Bitwarden

Bitwarden の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 共通の基盤に載せ、暗号の処理は端末の Rust の 1 つの核に閉じる | proposed |
| [0002](0002-key-hierarchy-and-server-knowledge.md) | アカウントの鍵を端末で作り、サーバーには包んだ鍵だけを預ける | proposed |
| [0003](0003-login-with-opaque-and-kdf.md) | ログインは OPAQUE で行い、引き伸ばしは端末の Argon2id で行う | proposed |
| [0004](0004-ciphertext-format-and-crypto-agility.md) | 暗号文は COSE の形で文脈に結び、方式は番号の組で替える | proposed |
| [0005](0005-organization-sharing-and-key-verification.md) | 共有はコレクションごとの鍵を人ごとに包み、相手の公開鍵を確かめる | proposed |
| [0006](0006-recovery-without-operator-access.md) | 回復は利用者の回復コードと組織の回復の鍵で行い、運用者は回復できない | proposed |
| [0007](0007-encrypted-sync-and-conflicts.md) | 項目ごとに暗号文を同期し、認証した目録で戻しと欠けを見つける | proposed |
| [0008](0008-autofill-and-passkey-origin.md) | 自動入力とパスキーは、送り元を確かめ、利用者の操作でだけ動かす | proposed |
| [0009](0009-client-integrity-and-distribution.md) | クライアントは再現できるビルドと 2 人の署名で配り、Web の残る穴を明記する | proposed |
| [0010](0010-unlocked-state-and-lock.md) | 解錠の鍵はメモリにだけ置き、自動で施錠し、生体は OS の鍵の保管を使う | proposed |
| [0011](0011-breached-password-check.md) | 漏えいの照合は、端末からハッシュの先頭だけを直接に問い合わせる | proposed |
| [0012](0012-organization-admin-and-audit.md) | 組織の監査は中身を持たず、サーバーが見た事実と端末の申告を分ける | proposed |
| [0013](0013-agent-boundaries.md) | 作るエージェントは暗号・回復・署名を決めず、使うエージェントには鍵を渡さない | proposed |
<!-- adr-index:end -->
