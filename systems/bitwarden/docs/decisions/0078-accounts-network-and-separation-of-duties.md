---
status: proposed
date: 2026-12-23
---

# ADR-0078: AWS のアカウント、ドメイン、API の入口の分け方

## Context

[ADR-0002](0002-key-hierarchy-and-server-knowledge.md) の攻撃者の表は、「DB だけを盗む」と「サーバーを丸ごと盗む」を分けている。DB だけなら、マスターパスワードの推測をローカルで試せない。`login-keyservice` のシードも一緒に漏れると、推測が始まる。

この差は、暗号の式だけでは生まれない。**DB に触れる人と役割が、シードにも触れられるなら、2 つの行は同じになる。** 同じことが配布にも言える。[ADR-0009](0009-client-integrity-and-distribution.md) は、Web のクライアントを API と別のアカウントから配ると決めた。しかし、ドメイン名の向き先を変えられる人は、配信の権限がなくても、利用者を自分のページへ送れる。

入口の置き方も決める必要がある。API の前に CDN を置くと、TLS を終える場所が増え、接続元の IP の記録が増える。暗号文は利用者ごとに違うので、CDN にためる利点はない。

## Options

アカウント：

1. **壊れたときに失うものごとに分ける（`prod`、`login-keys`、`client-release`、`watch`、`backup`）。どのアカウントも、人の組の 1 つにだけ属させる**
2. 1 つの本番のアカウントの中で、IAM ロールだけで分ける

API の入口：

- a. **東京の ALB と、リージョンの WAF で直接に受ける。CloudFront は Web のクライアントの配信だけに使う**
- b. API も CloudFront の後ろに置く

## Decision

1 と a を採用する。

### アカウント

| アカウント | 中身 | 失うと起きること |
| --- | --- | --- |
| `management` | Organizations、SCP、人のログイン（Identity Center） | すべて。ワークロードを置かない |
| `security`・`log-archive` | 検知のツール、CloudTrail、監査ログの複製（消せない保管）。`security` には、開示の求め・期限付きの権限・弱点の報告の台帳 | 記録の信用。依頼を受けた人と、直す前の弱点 |
| `shared` | サーバーのイメージ、CI の起点、画面（Grafana） | サーバーのコード |
| `prod` | API 3 種類、`worker`、Aurora | 平文で持つ項目。中身は読めない |
| `login-keys` | `login-keyservice`、シードをラップする KMS の鍵 | DB と合わさると、推測が始まる |
| `client-release` | 署名鍵、Web の配信、**製品のドメインの親のゾーンと証明書の発行** | 悪いクライアントを動かした利用者のすべて |
| `watch` | 合成監視、照合、端末の計測の受け口 | 気づく力 |
| `backup` | 鍵をかけた保管庫（[ADR-0080](0080-short-backup-retention.md)） | 戻す力、古い包み |
| `dev`・`staging` の組 | 本番と同じ分け方。シードと署名鍵は別に作る | — |

- `prod` から `login-keys` へは、PrivateLink の先の計算の API 1 つだけに届く。逆向きの経路はない。API の中身は [login-and-sessions.md](../architecture/login-and-sessions.md) が持つ。
- **親のゾーンを `client-release` に置く。** `prod` には `api.<brand>.<domain>` のゾーンだけを渡す。`prod` を取った者が、Web のクライアントのホストを別の場所へ向けられない。CAA で証明書の発行元を絞り、発行の記録（Certificate Transparency）を `watch` が見る。
- ドメイン登録の業者の管理画面は、`release` の 2 人の承認で変える。

### 人の組との対応

人の分け方の正本は [ADR-0075](0075-operator-access-and-split-of-secrets.md) と DT-SEC-001（[security.md](../architecture/security.md)）である。ここでは、アカウントがどの組に属するかだけを決める。

| 組（ADR-0075） | 触れるアカウント |
| --- | --- |
| `data` | `prod`、`backup` の復元 |
| `login-keys` | `login-keys` |
| `release` | `client-release`（親のゾーンと、ドメイン登録の業者を含む） |
| 割り当ての管理 | `management`、`security`（台帳の表を除く） |
| 法務、暗号とセキュリティ担当 | `security` の中の、自分の台帳の表だけ |

- **`backup` を `data` の側に置く。** 古い DB も、シードと合わされば推測の材料になる。`login-keys` の人には渡さない。
- `watch` の変更は、`data` と `release` のどちらの人も 1 人ではできない。配った者が監視を黙らせないためである。
- サーバーのデプロイの役割は、`prod` のデータを読めない。
- エージェントは、`dev` と `staging` の外に役割を持たない（[ADR-0013](0013-agent-boundaries.md)）。

> 2026-12-23 の注記：`authority_requests`・`privileged_access_grants`・`vulnerability_reports` を `security` に置くと決めた。表・役割・鍵を分け、変更は `log-archive` にコピーする。割り当ての管理者は役割を作り替えられるので、自分の記録に触れる恐れは残り、コピーと照合して見つける（DOC-081。[stores.md](../architecture/data-model/stores.md) の 2 節）。

### 残存リスク

- `management` の持ち主は、組織のすべてのアカウントに入り直せる。物理の鍵を 2 人が分けて持ち、使うと全員に通知する。それでも 2 人が組めば破れる。
- AWS 自身は信じている。

ほかを採らない理由：

- 2 は、1 つの権限の誤りで、DB とシードの両方に届く。
- b は、TLS を終える場所が 1 つ増える。CloudFront に付ける WAF とその記録の置き場所が日本国外になる見込みで（**未検証**）、IP を含む記録の場所（NFR-015）の説明が難しくなる。DDoS への強さは b が上なので、攻撃を受けて足りなければ見直す。

## Consequences

- 良くなること：「DB だけを盗む」という行が、実際に起きる侵害の形になる。ドメイン名からの偽の配布を、`prod` の侵害だけでは始められない。
- 引き受けるコスト：アカウントが増え、Terraform の状態と、跨ぐ権限の保守が増える。
- API は東京の入口 1 つなので、CDN に頼る攻撃への備えを持たない。

## Confirmation

- 経路の表（DT-INF-001、[infrastructure.md](../architecture/infrastructure.md) の 4 節）を Terraform の計画から作り直し、一致を CI で確認する。人の割り当ては DT-SEC-001 で確認する。
- 役割の検査：`prod` のロールに、`login-keys`・`client-release`・`backup` のロールを引き受ける権限がない。`data` のサブネットから外への経路がない。
- `watch`：親のゾーンの記録と、新しく発行された証明書を 5 分ごとに見て、Terraform の状態と違えば呼び出す。
