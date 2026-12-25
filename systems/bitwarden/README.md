# Bitwarden

Bitwarden（パスワードマネージャー）を、AI エージェントが主体で再構築するならどう設計するか。日本の個人と中小企業を最初の顧客にし、サーバーが中身を読めない保管庫を、Web・ブラウザの拡張・スマートフォンで同期して使う。

- 中心の問い：サーバーが丸ごと盗まれたら、パスワードはどこまで守れるか
- 状態：基礎、18 の領域の文書、統合まで書いた。ADR はどれも `proposed`。データモデルはこれから
- 注意：この設計は、独立した暗号のレビューを受けていない。受けるまで、実装を受け入れない

主な論点：

1. 鍵の階層と、サーバーが知ること・知らないこと（[ADR-0002](docs/decisions/0002-key-hierarchy-and-server-knowledge.md)）
2. サーバーにパスワードを渡さないログイン（[ADR-0003](docs/decisions/0003-login-with-opaque-and-kdf.md)）
3. 嘘をつくサーバーに気づく暗号文とマニフェスト（[ADR-0004](docs/decisions/0004-ciphertext-format-and-crypto-agility.md)、[ADR-0007](docs/decisions/0007-encrypted-sync-and-conflicts.md)）
4. 共有の鍵、相手の公開鍵の確認、脱退した人（[ADR-0005](docs/decisions/0005-organization-sharing-and-key-verification.md)）
5. 運用者が読めないままの回復（[ADR-0006](docs/decisions/0006-recovery-without-operator-access.md)）
6. 偽のサイトに入力しない自動入力とパスキー（[ADR-0008](docs/decisions/0008-autofill-and-passkey-origin.md)）
7. クライアントを配る者への信用と、残存リスク（[ADR-0009](docs/decisions/0009-client-integrity-and-distribution.md)）

| 文書 | 内容 |
| --- | --- |
| [docs/](docs/README.md) | 文書の一覧 |
| [docs/intent.md](docs/intent.md) | 何をなぜ作るか |
| [docs/architecture/README.md](docs/architecture/README.md) | 全体像 |
| [AGENTS.md](AGENTS.md) | エージェントが守る規則 |
