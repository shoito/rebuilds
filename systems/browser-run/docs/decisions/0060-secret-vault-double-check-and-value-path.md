---
status: proposed
date: 2026-12-23
---

# ADR-0060: secret-vault も条件を確かめ、値は使う時にだけ出す

## Context

差し込みの条件を `cdp-gateway` だけが確かめると、`cdp-gateway` の誤り 1 つで、全テナントの秘密が出る。`cdp-gateway` は、信頼しない入力をいちばん多く読む部品である。

値が通る場所も決める必要がある。登録のときは管理の画面から、使うときは VM までである。

## Options

1. **`secret-vault` が、自分の DB の写しだけを見て同じ条件をもう一度確かめる。値は 1 回ごとに出す**
2. `cdp-gateway` を信じ、名前を言われたら値を返す
3. セッションの始めに、宣言した秘密を全部 `cdp-gateway` に渡す

## Decision

1 を採用する。

### 2 重の確かめ

- `secret-vault` は、別のアカウントに置かれ、`prod` の DB を読めない（[ADR-0093](0093-accounts-and-one-way-network.md)）。そこで `session-service` が、セッションを作るときに、宣言した秘密・許可の一覧・期限を `secret-vault` に登録する。閉じるときと、方針を狭めたときも知らせる。この登録は `session-service` の資格だけができ、`cdp-gateway` にはできない。
- `secret-vault` は、この登録と自分の DB で、次の条件を確かめる。セッションが生きている、秘密を宣言している、方針が `list` で秘密のホストを含む、秘密が有効である、求められたオリジンが使ってよいホストに合う、承認が要るなら、署名した許しがある、の 6 つ。
- 欄の種類と操作権は、`cdp-gateway` しか知らない。これは `cdp-gateway` が確かめる。オリジンも、`cdp-gateway` が言う値である。
- `secret-vault` は、1 つのセッションの 1 つの秘密を、10 分に 5 回まで出す。超えたら断り、知らせる。

### 値の道

| 場面 | 値を見る部品 | 見ない部品 |
| --- | --- | --- |
| 登録 | 人のブラウザ、`secret-vault` | `api`。登録の画面は、`secret-vault` の口へ直接送る |
| 保管 | — | `secret-vault` の DB には暗号文だけを置く |
| 使う | `secret-vault`、`cdp-gateway`、`host-agent`、VM | 借り手、`mcp-server`、`recording-writer`、`live-view` |

- 鍵の形は [Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md) を引き継ぐ。テナントごとのデータの鍵を KMS で包む。暗号化の文脈は `purpose=session-secret`、`tenant_id`、`version` とする。`secret_id` は、値を暗号化するときの付随のデータ（AAD）に入れる。包みを解けるのは `secret-vault` のロールだけにする。
- `cdp-gateway` は、値をメモリーにだけ置き、送ったら上書きして捨てる。写しを持たない。次に使うときは、もう一度頼む。
- `cdp-gateway` と `secret-vault` は、メモリーの写し（core dump）を取らない。

### 退けた理由

- 2 は、確かめが 1 段になる。
- 3 は、使わない秘密まで、長い時間メモリーに残る。

## Consequences

- 良くなること：`cdp-gateway` が破られても、出せるのは、生きているセッションが宣言した秘密だけである。
- 引き受けるコスト：
  - 秘密を使うセッションの作成に、登録の往復が 1 回増える。登録できなければ、セッションを作らない。
  - 差し込みのたびに、往復が 1 回増える。目安は p95 50 ms。
  - `secret-vault` が止まると、差し込めない。値を直接渡す道には切り替えない。
  - `secret-vault` は TypeScript で書く（[README](../architecture/README.md) の 1.2 節）。文字列は確実には消せない。値を `Buffer` で扱い、応答の後に上書きする。

## Confirmation

- `cdp-gateway` の資格で、条件を 1 つずつ外して頼み、全部断られる（拒否の側のテスト）。
- `api` のログと要求の記録に、登録した目印の値が 0 件。
