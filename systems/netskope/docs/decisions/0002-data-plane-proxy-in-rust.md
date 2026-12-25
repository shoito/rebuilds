---
status: proposed
date: 2026-12-21
---

# ADR-0002: データプレーンのプロキシを Rust で自作し、汎用の crate を使う

## Context

インラインのプロキシ（`inline-proxy`）は、この題材の核である。社員の HTTP(S) の通信を受け、TLS を終端して中身を復号し（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）、アプリと操作を見分け（[ADR-0010](0010-saas-app-and-activity-identification.md)）、ポリシーを判定し（[ADR-0006](0006-policy-model-and-compilation.md)）、本文を DLP とマルウェアの検査に回し（[ADR-0008](0008-dlp-inline-and-async-boundary.md)、[ADR-0009](0009-inspection-engines-boundary.md)）、結果に従って送り出すか止める。

求められることは次のとおり。

- S1 で 1 つの PoP が最大 25 Gbps、7 万件/秒の HTTP のトランザクション、2 万件/秒の新しい TLS の接続を受ける。追加遅延 p99 20ms（NFR-001）。
- HTTP/1.1・HTTP/2 を、利用者側と送信先側の両方で話す。HTTP/3（QUIC）は S1 では止めて TCP に戻させる（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）。
- 1 つのプロセスで多くのテナントの通信を扱う。メモリの誤り（境界外の読み書き、解放後の使用）は、別のテナントの通信や鍵の漏れになる（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。
- 本文をすべてためずに、流しながら調べる（大きなファイル、長い応答）。
- [リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) は本家の実装の再利用だけを禁じる。第三者の汎用部品は使ってよい。ただし、題材の核を第三者の製品に任せると、コアを設計したことにならない。

## Options

1. **Envoy を土台にし、フィルター（C++ か WebAssembly）で判定と検査を追加する**
2. **nginx・OpenResty（Lua）を土台にする**
3. **Squid などの既存の転送のプロキシと ICAP の検査の組み合わせ**
4. **Go で自作する**（`net/http`、`crypto/tls`）
5. **Rust で自作し、汎用の crate（非同期の実行系、HTTP の解析、TLS）を使う**

## Decision

5 を採用する。

- 自作するもの（核）：接続の受け付けとテナントの決定、TLS の終端と復号の判断、HTTP のトランザクションの組み立て、アプリと操作の識別、ポリシーの判定、本文の流しながらの検査の段階、応答の差し替え（ブロック画面、注意の画面）、送信先への接続とその証明書の検証、イベントの記録。
- 使ってよい汎用の crate：非同期の実行系（`tokio`）、HTTP の符号化と解析（`hyper`、`h2`）、TLS（`rustls`。暗号の部品は監査を受けた汎用のもの）、正規表現と複数の文字列の照合（`regex`、`aho-corasick`）、Protocol Buffers、OpenTelemetry。どれも本家と関係がない。
- 暗号を自作しない。署名と鍵の生成は TLS の crate と HSM に任せる（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）。
- `unsafe` を核の crate で禁じる（`#![forbid(unsafe_code)]`）。例外は、性能のために測って必要だと分かった箇所だけで、ADR と `// SAFETY:` の説明を要する。
- 判定と識別は、I/O のない純粋な crate（`policy-eval`、`app-id`、`dlp-match`）に分け、`inline-proxy` から呼ぶ。同じ crate をコントロールプレーンの「テスト用判定」（ポリシーの画面で、あるリクエストがどの規則に当たるかを表示する）でも使う（WebAssembly に変換して TypeScript から呼ぶ）。

### 他の案を選ばなかった理由

- **1（Envoy）**：性能と HTTP の網羅は最も成熟している。しかし、この題材の主な論点（TLS の復号の判断、ポリシーの判定、本文の検査の段階、障害時の振る舞い）がフィルターの追記になり、接続の扱い・バッファ・再試行といった振る舞いの大部分を Envoy の設定に任せることになる。テナントごとのリソースの上限（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）も、Envoy の外から細かく制御しにくい。C++ の拡張はメモリの誤りの面で 5 より危ない。
- **2（nginx・OpenResty）**：転送のプロキシ（CONNECT と TLS の復号）が主な用途ではなく、HTTP/2 の上流の扱いも弱い。Lua で書いた判定は型がなく、エージェントの誤りをサーバーで捕まえにくい。
- **3（Squid と ICAP）**：古い形で、HTTP/2 と性能の面で S1 の目標に届かない見込みである。コアがほぼ既製品になる。
- **4（Go）**：コンパイルとテストが速く、エージェントの修正の往復が短い。しかし GC の停止が遅れの裾に出る。大量の接続のバッファの持ち方を細かく制御しにくい。Rust の所有権は、テナントの境界をまたぐ参照の誤りを型で止めやすい。
- **5 の代償**：コンパイルが遅く、修正の往復が増える。HTTP と TLS の細部（不正なリクエスト、送信先の奇妙な応答）を自分で受けることになる。これを、純粋な crate に判定を閉じること、HTTP の不正な入力のファジング、RFC から作った異常系のテスト（[Auth0 の ADR-0053](../../../auth0/docs/decisions/0053-rfc9700-checklist-and-negative-tests.md) の形）、実際のブラウザでの互換性テストで引き受ける。

## Consequences

- 良くなること：
  - 核の振る舞い（どこで止め、何を記録し、障害時にどう倒れるか）を、すべて自分のコードと決定表で持てる。
  - メモリの安全を言語で支え、テナント間の漏れの種類を減らせる。
  - 判定の crate を、PoP と管理画面で同じものにできる（判定の食い違いがない）。
- 引き受けるコスト：
  - HTTP の互換性の問題（壊れたサーバー、独自のヘッダー、大きな応答）を自分で直し続ける。互換性テストの集合を持つ（[quality.md](../quality.md)）。
  - Rust を書けるレビューの人が必要である。
  - 性能が目標に届くかは `proxy-throughput-poc` で確認する（E4 の前）。届かなければ、この ADR を見直す。

## Confirmation

- 依存関係の検査：データプレーンの crate の依存を許可リストに限る。Envoy・nginx などのプロキシの製品を依存に入れない。
- lint：核の crate で `unsafe` を禁止する。`policy-eval`・`app-id`・`dlp-match` で I/O・時計・乱数を禁止する。
- `proxy-throughput-poc` の結果（1 台あたりの Gbps、新しい TLS の接続/秒、p99）を記録してから、E4 の Story の spec を承認する。
