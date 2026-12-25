# Bitwarden の設計ドキュメント

| 文書 | 内容 | 持ち主 |
| --- | --- | --- |
| [intent.md](intent.md) | 何をなぜ作るか。成功基準。法務の確認待ち（L1〜L11）と PM の決定（P1〜P27。待ちはない） | PM |
| [architecture/README.md](architecture/README.md) | 全体像、本家の仕様と違い、規模と費用、非機能要件、領域の一覧 | Dev |
| [architecture/crypto-core.md](architecture/crypto-core.md) | 鍵の導出、暗号文の形式、方式の入れ替え。**外部のレビューで見る点（表 CR）と、その状態** | 暗号担当 |
| [architecture/login-and-sessions.md](architecture/login-and-sessions.md) | OPAQUE、`login-keyservice`、2 段階認証、端末の承認、セッション | 暗号担当、Dev |
| [architecture/sync-and-offline.md](architecture/sync-and-offline.md) | マニフェスト、オフライン、競合の統合、復旧後の再送 | Dev、QA |
| [architecture/organizations-and-sharing.md](architecture/organizations-and-sharing.md) | 名簿、コレクション、指紋の照合、脱退した人 | 暗号担当、PM |
| [architecture/recovery.md](architecture/recovery.md) | 回復コード、組織の回復、脱退した人の仕事用の引き継ぎ | PM、暗号担当 |
| [architecture/autofill.md](architecture/autofill.md) | オリジンの判定、入力欄、保存の提案 | Dev、QA |
| [architecture/passkeys.md](architecture/passkeys.md) | 預かるパスキーの登録と署名 | Dev、QA |
| [architecture/web-client-and-extension.md](architecture/web-client-and-extension.md) | 画面、拡張の分離、施錠、生成、TOTP | Dev、QA |
| [architecture/mobile-clients.md](architecture/mobile-clients.md) | iOS・Android の作り、生体、ローカル DB | Dev、QA |
| [architecture/client-release.md](architecture/client-release.md) | 再現できるビルド、署名、公開の記録、段階的な公開 | Ops、Dev |
| [architecture/import-export-and-health.md](architecture/import-export-and-health.md) | 取り込み、書き出し、漏えいと使い回しの検査 | Dev、QA |
| [architecture/admin-and-audit.md](architecture/admin-and-audit.md) | 組織の方針、監査、サポートの画面 | PM、Ops |
| [architecture/billing-and-plans.md](architecture/billing-and-plans.md) | プラン、席、支払いが止まった時 | PM、Dev |
| [architecture/regulatory-compliance-japan.md](architecture/regulatory-compliance-japan.md) | 法務の論点、`legal.*`、外部へ送る先の台帳 | 法務、PM |
| [architecture/security.md](architecture/security.md) | 信頼境界、運用者の権限、鍵の台帳、脆弱性の受付 | Ops、暗号担当 |
| [architecture/infrastructure.md](architecture/infrastructure.md) | アカウント、大阪への切り替え、バックアップ、CI/CD | Ops、Dev |
| [architecture/observability.md](architecture/observability.md) | 中身を含まない計測、合成監視、SLI | Ops、QA |
| [architecture/capacity.md](architecture/capacity.md) | ピークと殺到、拒否する順、保存量、費用 | Ops、Dev |
| [architecture/data-model.md](architecture/data-model.md)・[architecture/data-model/](architecture/data-model/) | データモデル：列ごとの「サーバーが読めるか」、規約、マニフェスト、ER 図、流れ、不変条件、盗まれた時に渡るもの | Dev、暗号担当 |
| [architecture/design-log.md](architecture/design-log.md) | 設計の経緯：解いた食い違い、事実の確認、データモデルで決めたこと | Dev |
| [decisions/](decisions/) | ADR | Dev、暗号担当 |
| [quality.md](quality.md) | リスク、外部暗号のレビューのゲート、`evil-server`、テスト計画 | QA |
| [roadmap.md](roadmap.md) | 進め方の原則、Epic と Story、依存の図、エージェントに任せないこと | PM |
| [runbooks/](runbooks/README.md) | SLO、上限、リリース、障害と侵害への手順 | Ops |
| [primer/index.html](primer/index.html) | 前提知識の資料（[リポジトリ共通の ADR-0008](../../../docs/decisions/0008-primers-on-github-pages.md)） | Dev |
