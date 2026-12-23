---
status: proposed
date: 2026-12-21
---

# ADR-0060: TenantContext を作れる場所を 1 つにし、テナントの表を型で引かせる

## Context

[ADR-0007](0007-tenant-isolation-in-shared-proxy.md) は、テナントを接続の最初の 1 か所で決め、`TenantContext` で運び、バンドル・葉の証明書・DLP の索引・イベントを `TenantContext` を受け取る関数からだけ引く、と決めた。テナントの ID を数や文字列で受け取る関数を作らない。この ADR は、それを Rust の型と crate でどう守らせるかと、テナントの決め方の規則を決める。

- データプレーンの Rust のサービスは 5 つあり（[ADR-0001](0001-platform-and-stack.md)）、テナントの情報を持つのは `tunnel-gw`、`inline-proxy`、`pop-keyservice`、`pop-agent`、`log-spool` のすべてである。
- エージェントが書くコードで、「便利だから」とテナントの ID を `u128` や文字列で渡す関数が足されやすい。レビューだけでは見落とす。
- テナントの決め方の証拠は 3 つある：端末の証明書、明示のプロキシの名前、事務所の送り元の IP（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)、[ADR-0012](0012-identity-federation-and-user-binding.md)）。2 つの証拠が別のテナントを指すことがある（テナント A の社員が、テナント B の事務所のネットワークから明示のプロキシを使う）。

## Options

1. テナントの ID の新しい型（`TenantId`）を作り、どこでも渡せるようにする
2. **`tenant-context` の crate に `TenantContext` を置き、作る関数を 1 つにする。テナントごとの表は `TenantMap<T>` にし、`&TenantContext` でだけ引ける。`TenantId` の中身は crate の外から作れない**
3. テナントごとに別のプロセスにする（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md) で退けた）

## Decision

2 を採用する。

### 型

- `TenantContext` は、テナントの ID、入口の種類、利用者（あれば）、端末（あれば）、端末の状態、接続を受けた時のバンドルの参照を持つ。`Clone` は許すが、外から組み立てる関数（`new`、`From`、`Deserialize`）を持たない。
- 作る関数は 2 つの入口だけにする。
  - `tunnel-gw`：`TenantContext::from_entry_evidence(...)`。下の決定表に従って証拠からテナントを決める。
  - `inline-proxy`：`TenantContext::from_handoff(...)`。[ADR-0023](0023-tunnel-gw-to-proxy-handoff.md) の見出しから作る。相手のプロセスの確かめに通ったソケットからだけ呼べる型を引数にとる。
- `pop-keyservice` と `log-spool` は、`inline-proxy` からの依頼の中の、署名つきでない ID を信じない。依頼は PoP の中の相互 TLS の接続で、`TenantContext` から作った依頼の型（`TenantScoped<Req>`）だけで送る。受け手は、自分の表を `TenantScoped` のテナントで引く。
- テナントごとの表は `TenantMap<T>` にする。`get(&TenantContext) -> Option<&T>` だけを持ち、テナントをまたいで回す関数（`iter`）は、数を数える関数（件数、メモリの量）にだけ使える別の型にする。
- `TenantId` の中身（UUID）を取り出す関数は、イベントを書く `log-spool` の符号化と、バンドルの署名の照合の 2 か所だけに許す（`pub(crate)` と、clippy の `disallowed-methods`）。

### テナントの決め方（DT-TEN-001 が正本）

| 入口 | 証拠 | 決めるテナント | 利用者 |
| --- | --- | --- | --- |
| クライアントの流れ | 有効な端末の証明書 | 証明書のテナント | 証明書の利用者 |
| クライアントの流れ | 失効・期限切れ・バンドルにない証明書 | 決めない（流れを拒む） | — |
| 明示のプロキシ | プロキシの名前（TLS の SNI の `proxy-<tenant>.<brand>.<domain>`） | 名前のテナント（送り元の IP のテナントと違っても名前を優先する） | Cookie の利用者。なければ認証へ転送する（[ADR-0055](0055-explicit-proxy-authentication.md)） |
| 明示のプロキシ | 名前はあるが、どのテナントのものでもない（解約したテナントの名前など） | 決めない（止める。事務所の IP に落とさない） | — |
| 明示のプロキシ | 名前なし、送り元の IP が登録した事務所の範囲 | 事務所の IP のテナント | 同上 |
| 明示のプロキシ | 名前なし、登録した範囲の外 | 決めない（どのテナントの規則も当てずに止める） | — |

- プロキシの名前と送り元の IP が別のテナントを指したときは、イベントに `tenant_evidence_conflict` と書く（テナントの取り違えではないが、見張る）。

> 2026-12-21 の注記：統合で、明示のプロキシの行を [ADR-0055](0055-explicit-proxy-authentication.md) に揃えた。初めは「有効な認証（Cookie・`Proxy-Authorization`）」を証拠にし、範囲の外の CONNECT に 407 を返すとしていた。ADR-0055 はパスワードを受けず（`Proxy-Authorization` を使わない）、テナントをプロキシの名前で決めてから、復号の後の転送で利用者の Cookie を付ける。Cookie はテナントが決まった後でなければ付けられないので、名前も事務所の IP もない接続は止める。
>
> 2026-12-23 の注記：「名前 → 事務所の IP → 止める」の順に決めた（DOC-045）。どのテナントのものでもない名前の行を足した。
- 事務所の送り元の IP の範囲は、全テナントで重ならないことを DB の除外の制約で守る（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。

### 他の案を選ばなかった理由

- **1（`TenantId` を渡す）**：型の取り違え（利用者の ID を渡す）は止まるが、どこかで読んだ別のテナントの ID を渡すことは止まらない。テナントの表を引く関数が `TenantId` を受け取れる限り、取り違えは型で止まらない。
- **3（テナントごとのプロセス）**：分けは最も強いが、[ADR-0007](0007-tenant-isolation-in-shared-proxy.md) のとおり費用が合わない。

## Consequences

- 良くなること：
  - テナントの表を引くには、決め方の規則を通った `TenantContext` が要る。取り違えの経路がコンパイルで止まる。
  - テナントの決め方が 1 つの表と 1 つの関数に集まり、性質のテストの的が絞れる。
- 引き受けるコスト：
  - 運用の道具（PoP の中のテナントごとの状態の表示）も、`TenantContext` か数を数える型を経る必要があり、書くのが面倒になる。
  - `tenant-context` の crate の変更は、テックリードと QA の承認を要する（roadmap の `dev-repo-bootstrap` の CODEOWNERS）。

## Confirmation

- コンパイルの検査：`TenantMap::get` に `TenantContext` 以外を渡すコード、`TenantContext` を組み立てるコードがコンパイルに通らないことを、通らないはずのコードの例（compile-fail のテスト）で確かめる。
- lint：`TenantId` の中身を取り出す関数の呼び出しを、許した 2 か所の外で禁止する（clippy の `disallowed-methods`）。
- 表駆動のテスト（DT-TEN-001）：表の全行と、証拠の組み合わせ（証明書と事務所の IP、認証と別のテナントの事務所の IP）。
- 性質のテスト（PROP-TEN-001・PROP-TEN-002。[tenant-isolation.md](../architecture/tenant-isolation.md)）。
