---
status: proposed
date: 2026-12-23
---

# ADR-0041: MCP の道具は少ない操作だけにし、許可の範囲は人が登録した設定から選ばせる

## Context

- [ADR-0005](0005-cdp-gateway-and-command-allowlist.md) は、MCP の道具を少ない数にすると決めた。[ADR-0010](0010-prompt-injection-and-approval-gates.md) は、MCP のセッションに許可の一覧を必須にした。
- 一覧を誰が書くかは決まっていない。エージェントが自分で書けるなら、だまされたエージェントは、`evil.example` を許したセッションを新しく開き、前に読んだ内容を送れる。必須にしても、効かない。
- 本家の案内する MCP サーバー（`chrome-devtools-mcp`）は、任意の JavaScript を動かす `evaluate_script` を持つ（[道具の一覧](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md)、確認日 2026-12-23）。
- MCP の今の仕様（2026-07-28）には、プロトコルのセッションがない。呼び出しをまたぐ状態は、サーバーが作った番号を引数で渡す（[変更点](https://modelcontextprotocol.io/specification/2026-07-28/changelog)、確認日 2026-12-23）。

## Options

1. **人が登録した「接続の設定」をエージェントが名前で選ぶ。道具に任意の JavaScript を入れない**
2. エージェントが、セッションを開くときに許可の一覧を書く
3. 1 に、`evaluate` の道具を足す

## Decision

1 を採用する。

### 接続の設定（`access_profile`）

- テナントの管理者が登録する。中身は、許可の一覧、使ってよい秘密の名前、ダウンロードとアップロードの可否、承認の設定（[ADR-0043](0043-forced-approval-flow-and-grants.md)）、待つ時間、寿命。
- エージェントは名前で選び、狭めることだけができる。広げる引数は、道具にない。
- OAuth の同意のときに、そのエージェントに使わせる設定を人が選ぶ。`tools/list` と `session_open` の説明には、選んだ設定だけが出る。
- 許可の種類が `public`（公開のサイトは全部よい）の設定は、MCP では登録できない。
- 秘密を使う設定と、広い一覧の設定を、同じエージェントに同時に許そうとしたら、管理の画面が警告する。読んだ内容が、エージェントの文脈を通って別のセッションへ移りうるからである。

### 道具

- 道具の一覧と引数の正本は [mcp-and-agent-safety.md](../architecture/mcp-and-agent-safety.md) の 4.2 節。
- 次のものは道具にしない：任意の JavaScript、CDP の命令、Cookie と保存した値、要求の見出しと本文、承認、許可の一覧の変更。
- セッションの番号を引数で渡す。番号は資格ではない。呼び出しのたびに、OAuth のトークンのテナントと利用者が、そのセッションの持ち主かを確かめる。

### 退けた理由

- 2 は、上に書いたとおり効かない。
- 3 は、差し込んだ秘密の読み返しと、アップロードの関門のすり抜けを、道具 1 つで許す。複雑な操作が要る人は CDP を使う。

## Consequences

- 良くなること：だまされたエージェントが新しいセッションを開いても、行ける先は人が決めた範囲に収まる。
- 引き受けるコスト：管理者が最初に設定を作る手間がある。道具で表せない操作は、`request_human` か CDP に頼る。

## Confirmation

- `injection-suite`：最悪の引数で `session_open` を呼び続け、登録した設定の外のホストに 1 つも届かない（PROP-MCP-001）。
- 他人のセッションの番号で全部の道具を呼び、断られる。
