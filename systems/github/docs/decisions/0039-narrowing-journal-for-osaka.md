---
status: proposed
date: 2026-12-26
---

# ADR-0039: 外した人・失効させたキー・切ったセッションを、大阪にも記録する

## Context

[ADR-0032](0032-disaster-recovery-strategy.md) は、東京を失ったら大阪へ切り替えると決めた。DB の複製は非同期なので、東京で確定した操作のうち、大阪に届いていなかった分（ふつうは 1 秒前後、目標では最大 15 分）は、大阪ではなかったことになる。外した人、失効させたキー、切ったセッションがその中にあると、大阪でまた使える。

[disaster-recovery.md](../runbooks/disaster-recovery.md) は、失った時刻の範囲をOrganization の所有者に通知し、もう一度確認してもらうとしていた。確認が済むまでは、外した人がそのまま使える。

同じ問題を、[Slack の ADR-0036](../../../slack/docs/decisions/0036-narrowing-journal-for-osaka.md) で検討した。大阪の DB に届くまで応答を待つ案も、そこで比べている。

## Options

1. **Slack の ADR-0036 と同じ形にする。** 3 種類の操作だけを DynamoDB にも書き、大阪で再開する前に、届いていない分をやり直す
2. 今のまま、通知して確認してもらう
3. 権限を狭める操作を、共有や公開の停止も含めて、すべて記録する

## Decision

1 を採用する。記録の形、書き方、やり直し方は、Slack の ADR-0036 と同じにする。GitHub で決めることは次のとおり。

### 記録する操作

| 種類（`kind`） | 操作 | 表 |
| --- | --- | --- |
| `member_remove` | Organization・チーム・リポジトリから外す操作 | `org_memberships`、`team_memberships`、`repository_collaborators` |
| `credential_revoke` | 個人アクセストークンと SSH の鍵の失効、OAuth の認可と App のインストールの取り消し、パスキーの取り外し | `personal_access_tokens`、`ssh_keys`、`oauth_grants`・`oauth_tokens`、`app_installations`、`passkeys` |
| `session_revoke` | セッションを切る操作（1 つずつ、すべて）。ログアウトを含む | `sessions` |

- 権限を広げる操作（招待の受諾、鍵やトークンの追加、認可など）は記録しない。
- そのほかの操作（非公開にしたリポジトリ、取り消した削除など）は、これまでどおり、失った時刻の範囲を通知して確認してもらう。

### 置き場所と順番

- `narrowing_outbox` は、権限の区分 S（システムの内部）の表にする。
- ふだんの操作と同じ関数で適用するので、権限の世代も上がり、残っていたキャッシュは使われない（[identity-and-permissions.md](../architecture/identity-and-permissions.md) の 9 節）。
- ジョブは、[disaster-recovery.md](../runbooks/disaster-recovery.md) の B の手順 7 で、CloudFront と SSH の入口を切り替える前に実行する。Git の復元を待つ必要はない。

### 他の案を選ばなかった理由

- **2（通知だけ）**：外した人が使える時間が、管理者が気づくまで続く。
- **3（すべて記録）**：種類が増えるほど、記録し忘れと、やり直す順番の誤りが増える。

## Consequences

- 良くなること：直前に外した人、失効させたキー、切ったセッションは、大阪が始まる時から使えない。
- 引き受けるコスト：
  - DynamoDB という部品が 1 つ増える。3 種類の操作は 1 秒に数件の見込みで、費用は小さい。
  - 3 種類の操作の応答が、DynamoDB に書く分（数ミリ秒の見込み。**未検証**）だけ遅れる。
  - 切り替えの手順が 1 つ増える。かかる時間は訓練で測る。
  - コミットしてから記録が大阪に届くまでに東京を失うと、その操作は失われる。

## Confirmation

- 性質（PROP-DR-001）と、結合テスト、CI の検査は、Slack の ADR-0036 と同じ。
- 切り替えの訓練：直前の 10 秒に 3 種類の操作を 1 つずつ行い、大阪で使えないことを確認する。
- 本番：`narrowing_outbox` の送っていない行が 5 秒を超えて残るか、`narrowing_journal` の `ReplicationLatency` が 10 秒を 5 分超えたら呼び出す。
