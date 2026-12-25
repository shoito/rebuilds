---
status: proposed
date: 2026-12-23
---

# ADR-0060: secret-vault も条件を確認し、値は使う時にだけ出す

## Context

差し込みの条件を `cdp-gateway` だけが確認すると、`cdp-gateway` の誤り 1 つで、全テナントのシークレットが出る。`cdp-gateway` は、信頼しない入力をいちばん多く読む部品である。

値が通る場所も決める必要がある。登録のときは管理画面から、使うときは VM までである。

## Options

1. **`secret-vault` が、自分の DB のコピーだけを見て同じ条件をもう一度確認する。値は 1 回ごとに出す**
2. `cdp-gateway` を信じ、名前を言われたら値を返す
3. セッションの始めに、宣言したシークレットをすべて `cdp-gateway` に渡す

## Decision

1 を採用する。

### 2 重の確認

- `secret-vault` は、別のアカウントに置かれ、`prod` の DB を読めない（[ADR-0093](0093-accounts-and-one-way-network.md)）。そこで `session-service` が、セッションを作るときに、宣言したシークレット・許可リスト・期限を `secret-vault` に登録する。閉じるときと、方針を狭めたときも通知する。この登録は `session-service` の資格情報だけができ、`cdp-gateway` にはできない。
- `secret-vault` は、この登録と自分の DB で、次の条件を確認する。セッションが生きている、シークレットを宣言している、方針が `list` でシークレットのホストを含む、シークレットが有効である、求められたオリジンが使ってよいホストに合う、承認が必要なら、署名した許可がある、の 6 つ。
- 欄の種類と操作権は、`cdp-gateway` しか知らない。これは `cdp-gateway` が確認する。オリジンも、`cdp-gateway` が言う値である。
- `secret-vault` は、1 つのセッションの 1 つのシークレットを 10 分に 5 回まで出す。超えたら拒否し、通知する。

### 値の経路

| 場面 | 値を見る部品 | 見ない部品 |
| --- | --- | --- |
| 登録 | 人のブラウザ、`secret-vault` | `api`。登録画面は、`secret-vault` のエンドポイントへ直接送る |
| 保管 | — | `secret-vault` の DB には暗号文だけを置く |
| 使う | `secret-vault`、`cdp-gateway`、`host-agent`、VM | 借り手、`mcp-server`、`recording-writer`、`live-view` |

- 鍵の形式は [Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md) を引き継ぐ。テナントごとのデータキーを KMS でラップする。暗号化コンテキストは `purpose=session-secret`、`tenant_id`、`version` とする。`secret_id` は、値を暗号化するときの付随のデータ（AAD）に入れる。ラップ済みの鍵を解けるのは `secret-vault` のロールだけにする。
- `cdp-gateway` は、値をメモリにだけ置き、送ったら上書きして捨てる。コピーを持たない。次に使うときは、もう一度頼む。
- `cdp-gateway` と `secret-vault` は、メモリのコピー（core dump）を取らない。

### 採用しなかった理由

- 2 は、確認が 1 段になる。
- 3 は、使わないシークレットまで、長い時間メモリに残る。

## Consequences

- 良くなること：`cdp-gateway` が破られても、出せるのは、生きているセッションが宣言したシークレットだけである。
- 引き受けるコスト：
  - シークレットを使うセッションの作成に、登録の往復が 1 回増える。登録できなければ、セッションを作らない。
  - 差し込みのたびに、往復が 1 回増える。目安は p95 50 ms。
  - `secret-vault` が止まると、差し込めない。値を直接渡す経路には切り替えない。
  - `secret-vault` は TypeScript で書く（[README](../architecture/README.md) の 1.2 節）。文字列は確実には消せない。値を `Buffer` で扱い、応答後に上書きする。

## Confirmation

- `cdp-gateway` の資格情報で、条件を 1 つずつ外して依頼し、すべて断られる（異常系のテスト）。
- `api` のログとリクエストの記録に、登録した目印の値が 0 件。
