---
status: accepted
date: 2026-09-28
---

# ADR-0040: 連携のインストールは管理者のグループのモデルにシークレットなしで持ち、シークレットは KMS の専用の鍵でラップした暗号文をサーバーだけの表に置く。GitHub のインストールのトークンはメモリだけに持ち、顧客の指定するホストへは egress の経路から送る

## Context

連携には、次のシークレットが必要である。

- プラットフォームで 1 つ：GitHub App の秘密鍵と Webhook のシークレット、Slack の署名シークレットとクライアントシークレット。
- インストールごと：Slack のボットのトークンとリフレッシュトークン（12 時間で入れ替わる）、GitLab の顧客のトークン、GitLab の Webhook の署名鍵。
- 短命：GitHub のインストールのトークン（1 時間。[Generating an installation access token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)、2026-09-28 に確認）。

同期のモデルは、差分で管理者のクライアントへ届き、IndexedDB に残る。シークレットをモデルに入れると、端末にシークレットが残る。GitLab のセルフホストは顧客が指定するので、内部への SSRF の踏み台になりうる。

## Options

シークレットの置き場所：

1. **Aurora のサーバーだけの表に、KMS の専用の鍵でラップした DEK と AES-256-GCM の暗号文（AAD にワークスペースとインストール）**
2. インストールごとに Secrets Manager のシークレットを作る
3. モデルのフィールドに暗号文で入れる

送信の経路：

- a. **決まった相手（GitHub・gitlab.com・Slack）は許可リストの NAT、顧客の指定するホストは egress の専用経路**
- b. すべて同じ NAT

## Decision

1 と a を採用する。詳細は [integrations.md](../architecture/integrations.md) の 6 節。

- `IntegrationInstallation` は `role:admin` のグループのモデル。シークレットもハッシュも持たない。
- `integration_secrets` はモデルにしない（差分に載らない）。RLS の対象で、DB のロール `integrations` だけが読む。KMS の鍵 `<brand>-integration-secrets` の `kms:Decrypt` は、連携の Worker と受け口のタスクのロールだけに与える。
- GitHub のインストールのトークンは保存せず、Worker のメモリで 50 分使う。
- 利用者の外部のアカウントの結び付けで得た利用者のトークンは、ID を読んだら捨てる。
- GitLab のトークンは入れた後に画面に出さず、Webhook の署名鍵は作った時に 1 回だけ示す。
- 自前の GitLab のホストへの送信は、egress のサブネットの `worker-egress` に任せる。トークンの復号と記録は連携の Worker が行い、`worker-egress` には、認証のヘッダーまで付けたリクエストを渡す。`worker-egress` は、名前解決後の IP の検査と、リダイレクトの拒否を行う（[infrastructure.md](../architecture/infrastructure.md) の 2.4 節。[api-and-webhooks.md](../architecture/api-and-webhooks.md) の Webhook の送信と同じ部品。分担は 2026-12-26 に追加）。
- 2 を採らない理由：インストールの数（S1 で数千）だけシークレットができ、費用と Secrets Manager の API の流量の管理が重い。ワークスペースの削除で消し漏れやすい。
- 3 を採らない理由：暗号文でも端末に残り、鍵管理の誤り 1 つで漏れる。
- b を採らない理由：顧客の指定するホストへのリクエストが、本体の VPC エンドポイントや DB に届く経路を持つ。

## Consequences

- 良くなること：
  - シークレットが端末・差分・ログに出ない。ワークスペースの削除で行ごと消える。
  - SSRF の影響が egress の経路に閉じる。
- 引き受けるコスト：
  - 受け口（Slack のモーダル）でトークンの復号が要り、KMS の呼び出しが増える。5 分のコピーで抑える。
  - 暗号のラッパーのコードを自分で持つ（[security.md](../architecture/security.md) の 5 節の共通部品にする）。

## Confirmation

- マイグレーションの検査：`integration_secrets` の `SELECT` の権限が `integrations` のロールだけにある。
- Terraform のポリシー検査：KMS の鍵のポリシーの `kms:Decrypt` の主体。
- 静的な検査：モデルの定義に `secret`・`token` を含む名前のフィールドがない。
- ログの走査で、トークンの形式（`xoxb-`、`glpat-` など外部の形）の文字列が出ていない。
