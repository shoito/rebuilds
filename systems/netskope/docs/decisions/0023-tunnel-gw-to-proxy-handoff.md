---
status: proposed
date: 2026-12-21
---

# ADR-0023: tunnel-gw から inline-proxy へ接続を同じサーバーの中で渡す

## Context

`tunnel-gw` は、クライアントの HTTP/3・HTTP/2 のフロー、明示型プロキシの CONNECT、PAC の入口を終端し、端末証明書、明示型プロキシの名前と Cookie、事務所の送信元の IP からテナントと利用者を決める（[ADR-0003](0003-steering-tunnel-and-pop-selection.md)、[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)、[ADR-0012](0012-identity-federation-and-user-binding.md)）。`inline-proxy` は、そのフローの中身（利用者の TCP の接続 1 本分）を受けて、TLS の判断、HTTP、判定、検査を行う（[ADR-0002](0002-data-plane-proxy-in-rust.md)）。

2 つは別のサービスである（[ADR-0001](0001-platform-and-stack.md) の 5 つの Rust のサービス）。決める必要があるのは、`tunnel-gw` が決めたテナント・利用者・端末・元の送信先を、どの形で `inline-proxy` に渡すかである。

- 渡し方を誤ると、テナントの取り違えになる（NFR-007）。`inline-proxy` は、受け取った値を信じてテナントを決める。
- S1 の最大で、1 つの PoP が新しい接続 2 万件/秒を受ける（[architecture/README.md](../architecture/README.md) の 2 節）。受け渡しに加わる遅延は、NFR-001 の 20ms の予算内に収める。
- `tunnel-gw` はインターネットから QUIC を受ける部品で、`inline-proxy` は CA のリーフ証明書の鍵とテナントのバンドルを持つ部品である。片方の欠陥や停止を、もう片方に広げたくない。

## Options

1. **同じプロセスにする**（`tunnel-gw` を `inline-proxy` のライブラリにする）
2. **同じサーバーの Unix ドメインソケットで渡し、最初に PROXY protocol v2 のヘッダーと独自の TLV で文脈を付ける。相手のプロセスの利用者 ID を OS で確認する**
3. **PoP の中のネットワーク（TCP）で別のサーバーに渡し、文脈を署名付きのヘッダーにする**

## Decision

2 を採用する。

- `tunnel-gw` と `inline-proxy` は、PoP の同じサーバーに 1 つずつ置く（サーバーの構成は pop-and-network の領域が決めるが、この 2 つは同じサーバーに置くことを条件にする）。
- 渡し方：`tunnel-gw` は、利用者の TCP の接続 1 本ごとに、`inline-proxy` の Unix ドメインソケットへ 1 本の接続を開き、最初に PROXY protocol v2 のヘッダーを書く。その後は利用者のバイトをそのまま流す。
- ヘッダーの TLV（型は Protocol Buffers の `HandoffContext` で 1 か所に書く）：

| 項目 | 中身 |
| --- | --- |
| `tenant_id` | テナントの ID（UUID） |
| `entry` | 入口の種類：`client`（クライアントのフロー）、`explicit`（明示型プロキシ）、`office_ip`（事務所の送信元の IP だけで決めた） |
| `user_ref`・`device_id` | 決められたときだけ。決められなければ空（「不明な利用者」の規則。[ADR-0004](0004-fail-open-and-fail-closed.md)） |
| `posture` | 端末の状態のビット（steering-and-client の領域） |
| `orig_dst`・`dns_name` | 元の送信先の IP とポート、クライアントが捕まえたときの DNS の名前、明示型プロキシの CONNECT の名前 |
| `cert_serial`・`cert_not_after` | 端末証明書のシリアル番号と期限。失効の反映（NFR-012）を `inline-proxy` の長い接続にも適用する |

- 受け手の確認：`inline-proxy` は、ソケットの相手のプロセスの利用者 ID（Linux の `SO_PEERCRED`）が `tunnel-gw` の専用利用者であることを確認し、違えばヘッダーを読まずに切る。ソケットのファイルは `tunnel-gw` の利用者だけが書ける権限にする。
- ヘッダーが壊れている・`tenant_id` がない・PoP のバンドルにないテナントの接続は、どの規則も適用せずに切る（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md) の「テナントを決められない接続」）。
- `TenantContext` は、このヘッダーから 1 つの関数だけが作る（tenant-isolation の領域、[ADR-0060](0060-tenant-context-capability-type.md)）。

### 他の案を選ばなかった理由

- **1（同じプロセス）**：受け渡しの費用は最も小さい。しかし、インターネットに向いた QUIC の部品の欠陥（解析の誤り、リソースの使い切り）が、CA のリーフ証明書の鍵とテナントのバンドルを持つプロセスにそのまま及ぶ。再起動の単位も 1 つになり、片方の更新で両方の接続が切れる。
- **3（別のサーバーへ TCP）**：サーバーの数を別々に増やせる。しかし、文脈の署名と検証が接続ごとに要り、PoP の中のネットワークの障害がテナントの取り違えや遅れの裾になる。PoP の中のネットワークを信じる範囲が広がる。S1 の規模では、同じサーバーに置いてもサーバーの数で足りる見込みである（capacity の領域で確認する）。

## Consequences

- 良くなること：
  - 公開の標準（PROXY protocol v2）の形で、文脈の受け渡しを 1 か所の型に閉じられる。
  - `tunnel-gw` が落ちても、`inline-proxy` の他の接続と鍵の状態は残る。逆も同じ。
  - OS の利用者 ID とファイルの権限で、他のプロセスがテナントを名乗ることを止める。
- 引き受けるコスト：
  - 2 つを同じサーバーに置くので、サーバーごとの CPU を 2 つで分ける。比率は `proxy-throughput-poc` で決める。
  - 接続 1 本ごとに、サーバー内のソケットが 1 本増える。ファイル記述子の上限を 2 倍で見積もる。

## Confirmation

- 異常系のテスト：別の利用者 ID のプロセスからの接続、壊れたヘッダー、`tenant_id` のないヘッダー、バンドルにないテナントのヘッダーで、`inline-proxy` が規則を適用せずに切る。
- プロパティベーステスト（PROP-TEN-001。[tenant-isolation.md](../architecture/tenant-isolation.md)）：任意のヘッダーの列で、`TenantContext` のテナントがヘッダーの `tenant_id` と一致し、それ以外の経路で作られない。
- 計測：受け渡しの遅れ（ヘッダーを書いてから `inline-proxy` が読み終えるまで）を p99 で測り、0.5ms を超えたら通知する。
