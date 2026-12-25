---
status: proposed
date: 2026-12-23
---

# ADR-0005: CDP は VM の外の中継で読み、許可リストにある命令だけを通す

## Context

- 既存の Puppeteer と Playwright は、CDP（Chrome DevTools Protocol）を WebSocket で話す。借り手の書き換えを減らすには、CDP をそのまま受けるのがよい。
- CDP は、ローカルの開発者のために作られた。最新の定義（tip-of-tree）には、ブラウザ側で 53 の領域と 600 の命令、JavaScript 側で 6 の領域と 82 の命令がある（[devtools-protocol の定義](https://github.com/ChromeDevTools/devtools-protocol)、確認日 2026-12-23）。その中には、ポートを開く、ファイルのパスを渡す、拡張を読み込む、証明書の誤りを無視する、といった命令がある。
- Chromium は、デバッグのポートを開いたブラウザを、守る対象に入れていない（[セキュリティの FAQ](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/security/faq.md)、確認日 2026-12-23）。
- Chromium の新しいバージョンのたびに、命令は増え、変わり、消える。
- 本家が、どの CDP の命令を止めているかの一覧は、公開文書に見つからなかった（未検証）。

## Options

1. **VM の外の `cdp-gateway` がすべてのメッセージを読み、許可リストで通す**
2. 止める命令の一覧（拒否リスト）で通す
3. 中継せず、WebSocket を VM へそのまま流す
4. CDP を出さず、自前の API だけにする

## Decision

1 を採用する。AI エージェント向けの MCP サーバーも、同じ `cdp-gateway` の借り手として作る。

### 何のための一覧か

**許可リストは、テナントの境界ではない。** 境界は VM の隔離である（[ADR-0002](0002-microvm-isolation-and-threat-model.md)）。`Runtime.evaluate` を許す以上、借り手はブラウザを破ろうとできる。一覧の目的は次の 3 つに限る。

1. 本システムが決めた約束（送信先の制御、ダウンロードの置き場所、記録、名乗り）を、命令 1 つで外されないようにする。
2. ホストやブラウザの構成を読み取る、意味のない攻撃の入口を減らす。
3. 借り手ごとの権限（読むだけ、操作できる）を実現する。

### 分類

| 分類 | 例 | 扱い |
| --- | --- | --- |
| 普通の操作 | `Page.navigate`、`Runtime.evaluate`、`Input.*`、`DOM.*` の多く、`Page.captureScreenshot`、`Page.printToPDF` | 通す |
| 引数を確認する・書き換える | `Target.createBrowserContext`（プロキシの指定を拒否する）、`DOM.setFileInputFiles`（アップロード済みのファイルの ID だけを受け、パスに直す）、`Emulation.setUserAgentOverride`（識別の語を消せない） | 直してから通す |
| クライアントが必ず送る | `Browser.setDownloadBehavior`、`Browser.close` | 誤りにせずに受ける。前者は、置き場所の指定を捨てて直してから通す。後者は VM に送らず、セッションを閉じる（[ADR-0038](0038-commands-that-clients-always-send.md)） |
| 本システムが使う | `Page.setDownloadBehavior`、`Page.startScreencast`、記録のためのスクリプト | 借り手には止める。同じことは API で行う |
| ホストと構成に触れる | `Browser.getBrowserCommandLine`、`Browser.executeBrowserCommand`、`SystemInfo.*`、`Tethering.*`、`Extensions.*`、`PWA.*`、`DeviceAccess.*`、`FileSystem.*` | 止める |
| 保護を外す | `Security.setIgnoreCertificateErrors`、`Target.exposeDevToolsProtocol`、`Target.setRemoteLocations`、`Browser.crash` | 止める |
| 一覧にない | 新しいバージョンで増えた命令 | **止める** |

> 2026-12-23 の注記：はじめは `Browser.setDownloadBehavior` を止める側に置いていた。Puppeteer と Playwright がつなぐときに送るので、直して通す形に変えた。守る約束（置き場所を借り手が決められない）は変わらない。

止めた命令には、CDP の誤りとして `<brand>.command_not_allowed` を返す。何も知らせずに捨てない。命令ごとの表の正本は、領域の文書（`cdp-gateway.md`）に置く。

### 新しいバージョンへの追従

- 許可リストは、Chromium のバージョンごとに生成した定義と組にする。新しいバージョンの定義との差分を CI が作る。増えた命令は、表に `unreviewed`（未確認。止める）の行として入る。行があれば新しいブラウザを出せる。止めたまま出し、人が後から分類する（[ADR-0035](0035-cdp-command-table-and-effects.md)）。
- 利用者のクライアント（Puppeteer、Playwright）のサポートするバージョンの幅を決め、その組み合わせの互換性テストを通す。幅は `cdp-compat-poc` で決める。

### 流量

- 1 つのメッセージは、借り手からは 8 MiB、ブラウザからは 64 MiB まで。
- 借り手への送信が 32 MiB たまったら、VM からの読み取りを止める。10 秒続いたら接続を切る。セッションは残る。
- VM からの CDP は、信頼しない入力として解析する。壊れたメッセージでは、そのセッションだけを閉じる。

### MCP

- 遠隔の MCP サーバー（HTTP）を出す。認可は OAuth で、詳細は [Slack の MCP の設計](../../../slack/docs/architecture/mcp.md)を引き継ぐ。
- ツールは、CDP をそのまま出さず、`navigate`・`click`・`type`・`snapshot`・`screenshot`・`request_human` のような少ない数にする。一覧の正本は [mcp-and-agent-safety.md](../architecture/mcp-and-agent-safety.md) に置く。`type` はシークレットの参照を受けられる（[ADR-0007](0007-secrets-out-of-context-logs-and-recordings.md)）。
- ツールの結果のうち、ページから来た文字には「信頼しない内容」の印を付ける（[ADR-0010](0010-prompt-injection-and-approval-gates.md)）。

### 採用しなかった理由

- 2 は、新しい命令が何も知らせずに通る。
- 3 は、操作権、秘密の差し込み、操作の記録を VM の外で行えない。
- 4 は、既存のコードが動かない。

## Consequences

- 良くなること：操作の記録・操作権・秘密の差し込みを同じ 1 か所で行える。VM が破られても、この部品は残る。
- 引き受けるコスト：
  - すべてのメッセージを読む分の遅れと CPU がかかる。目標は p99 5 ms（NFR-004）。
  - 2 週間ごとに、命令の分類の作業が出る。
  - 一部の Puppeteer・Playwright の機能は動かない。動かないものの一覧を公開する。

## Confirmation

- 定義のすべての命令が、分類の表のどれかに当たる（DT-CDP-001）。行のない命令が 1 つでもあれば、新しいブラウザを出せない。`unreviewed` の行は「ある」に数える。
- 止める命令をすべて送り、通らないことを確認する。引数の書き換えは、プロパティベーステストで確認する（PROP-CDP-001）。
- `cdp-gateway` のメッセージの解析を常時ファジングする。
