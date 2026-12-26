# CDP gateway: Browser Run

借り手とブラウザの間で、CDP のすべてのメッセージを読む中継の設計。全体像は [README.md](README.md) にある。土台は [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md) で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| 命令の表の構造、効果、新しいバージョンの扱い | [ADR-0035](../decisions/0035-cdp-command-table-and-effects.md) |
| 1 つのセッションの持ち主と、CDP のセッションの番号 | [ADR-0036](../decisions/0036-single-owner-gateway-and-virtual-cdp-sessions.md) |
| 見るだけの接続と、引き渡しの間の命令 | [ADR-0037](../decisions/0037-read-connections-and-commands-during-handoff.md) |
| クライアントが必ず送る命令の受け方 | [ADR-0038](../decisions/0038-commands-that-clients-always-send.md) |

## 1. 範囲

この領域が持つもの：WebSocket のエンドポイント、メッセージの解析、命令の表（DT-CDP-001）、引数の規則、CDP のセッションの付け替え、流量、`<Brand>.*` の命令とイベント名の一覧。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 操作権の移り方、引き渡しの手順、画面の配信 | [live-view-and-handoff.md](live-view-and-handoff.md)（DT-CTL-001） |
| シークレットを差し込む条件と手順 | [secrets.md](secrets.md)（DT-SEC-001） |
| 送信先の判定 | [egress-control.md](egress-control.md)（DT-EGR-001）。CDP の `Fetch` は守りに数えない |
| ファイルの番号と、VM の中のパス | [files.md](files.md) |
| 接続トークンの形式と取り消し | [tenancy-and-access.md](tenancy-and-access.md)（[ADR-0081](../decisions/0081-session-connect-token.md)） |
| リクエストの署名の中身 | [crawler.md](crawler.md)（[ADR-0076](../decisions/0076-bot-signature-scope-and-key-directories.md)） |
| 操作記録の保管 | [recording.md](recording.md) |

**ADR-0002 の段階の表との関係**：この領域が効くのは段 1 までである。「入力後のシークレット」「Cookie と画面」の行で、借り手の口とログに出る量を減らす。VM の中の root を取られた段 2 では、ブラウザは表を無視できる。その段階で守るのは、microVM と `egress-proxy` である。表の行は変えない。

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-004 | 追加する往復の遅れを p99 5 ms にする |
| NFR-005 | 引き取ってから p99 200 ms で、自動の命令を止める |
| NFR-009 | 新しい Chromium を、命令の分類を待たずに出せるようにする |
| NFR-012 | CDP の本文をログにも記録にも書かない |
| NFR-015 | コントロールプレーンが落ちても、再接続できる |
| 守るべき振る舞い | 人が操作権を持つ間、状態を変える命令を VM に届けない |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| つなぎ方 | `wss` のエンドポイントでブラウザを借りる形と、`session_id` を付けて既存のものにつなぐ形。タブごとのエンドポイントもある | [CDP](https://developers.cloudflare.com/browser-run/cdp/) |
| タブの一覧 | HTTP の `json/list`・`new`・`close` | 同上 |
| 見るだけ | 接続のヘッダーの `{"mode":"readonly"}` で、読むだけの命令に絞る | 同上 |
| 見るだけとクライアント | Puppeteer と Playwright は、見るだけの接続を操れない | [Live View](https://developers.cloudflare.com/browser-run/features/live-view/) |
| 独自の命令 | 引き渡しとライブビューのための領域を持つ | [Human in the Loop](https://developers.cloudflare.com/browser-run/features/human-in-the-loop/) |
| 止めている命令、読むだけの命令の一覧 | 見つからなかった | **未検証** |
| メッセージの大きさ、流量上限 | 見つからなかった | **未検証** |

クライアントと Chromium の側で確認したこと：

| 事実 | 出典 |
| --- | --- |
| CDP の定義には、ブラウザの 53 領域 600 命令と、JavaScript の 6 領域 82 命令がある | [devtools-protocol](https://github.com/ChromeDevTools/devtools-protocol) の tip-of-tree |
| 管では、メッセージを NUL で区切る。Chromium が受ける 1 件の上限は 100 MiB | Chromium の `devtools_pipe_handler.cc` |
| Puppeteer 26.3.0 の中心の部分は 154 命令、Playwright 1.66.1 の Chromium の部分は 117 命令を使う。合わせて 171 | 公開のソースから数えた |
| Playwright の `newContext()` は、いつも `Browser.setDownloadBehavior` を送る | 同上 |

## 4. 設計

### 4.1 1 つのメッセージが通る経路

次の図は、借り手の命令が VM に届くまでの判定を示す。どの箱も、拒否したら必ず理由を返す。

```mermaid
flowchart LR
  c["借り手の<br/>WebSocket"] --> p["解析<br/>（大きさ、深さ、形）"]
  p --> s["番号の付け替え<br/>（この接続の物か）"]
  s --> t["命令の表<br/>（DT-CDP-001）"]
  t --> k["操作権と接続の種類<br/>（DT-CDP-002）"]
  k --> a["引数の規則<br/>（4.4）"]
  a --> r["操作の記録<br/>（名前、型、長さ）"]
  r --> v["VM の管"]
  sys["本システムの<br/>CDP のセッション"] --> v
  v --> b["イベントと答えの<br/>選り分け（4.6）"]
  b --> c
```

- 解析：JSON の深さは 64 まで、`id`・`method`・`params`・`sessionId` のほかの項目を持つものは拒否する。同じ名前の項目が 2 つあれば拒否する。中継とブラウザで、読み方が違うことを防ぐためである。
- 通すときは、受けた文字列をそのまま渡さない。解析した値から JSON を作り直す。
- 知らない引数は拒否する。引数の型は、定義から作った型で確認する。

### 4.2 持ち主と CDP のセッション

次の図は、2 つ目の接続が別の中継に届き、その後に持ち主が落ちたときの流れを示す。

```mermaid
sequenceDiagram
  participant C2 as 借り手（2 つ目の接続）
  participant G2 as 中継 B
  participant G1 as 中継 A（持ち主）
  participant H as host-agent
  participant V as Chromium
  G1->>H: 持ちたい（link_seq 7 を得た）
  G1->>V: attachToBrowserTarget
  V-->>G1: 本物の番号 X1
  C2->>G2: つなぐ（トークン）
  G2->>H: 持ちたい
  H-->>G2: 持ち主は中継 A
  G2->>G1: WebSocket をそのまま運ぶ
  G1->>V: attachToBrowserTarget
  V-->>G1: 本物の番号 X2（2 つ目の接続だけの物）
  Note over G1: 中継 A が落ちる
  H->>H: 6 秒、生存の確認がない。経路を切る
  C2->>G2: 再接続する
  G2->>H: 持ちたい
  H-->>G2: link_seq 8
  G2->>V: 残った X1・X2 を切り離す
  Note over C2,G2: 状態は借り手が作り直す（ADR-0004）
```

- 借り手に表示する番号は仮のもので、中継の中の表で本物に直す。表はメモリにだけ置く。
- `Page.enable` や `Fetch.enable` は、接続ごとの CDP のセッションに閉じる。1 つの接続が切れたら、中継がそのセッションを切り離すので、`Fetch` で止めたリクエストは残らない。
- 1 つのブラウザの中の `browserContext` とタブは、同じセッションの接続の間で共有する。テナントの境界ではない。
- 本システムのセッションは 4 つまで：ライブビュー、画面の記録、署名の差し込み、シークレットと人の入力。
- 署名の `Fetch` と、借り手の `Fetch` が同じリクエストを止めたときに、どちらが先かは**未検証**である。`cdp-compat-poc` で確認する。署名は、最後に追加できる順でなければならない。

### 4.3 命令の表（DT-CDP-001）

表は、確認した定義の 59 領域・682 命令のすべてを覆う。読み方は次のとおり。

- 「例外」にない命令は、その行の既定になる。この読み方は、確認した 682 命令だけに使う。新しく増えた命令は、既定にせず `block` にする（[ADR-0035](../decisions/0035-cdp-command-table-and-effects.md)）。開発リポジトリの表は、1 命令 1 行に展開して固定する。
- `get*` のような書き方より、名前を書いた例外が勝つ。
- 効果の意味は [ADR-0035](../decisions/0035-cdp-command-table-and-effects.md)。「止める」と「本システム」の行に効果はない。
- 内訳は、通す 533、確認する 24、本システム 6、止める 119。4.3.1 節の暫定の扱いは、効果と引数だけを狭めるので、この数は変わらない。

| 領域 | 命令の数 | 既定 | 既定の効果 | 例外 |
| --- | --- | --- | --- | --- |
| `Accessibility` | 8 | 通す | `read` | 通す・`conn`：`enable`、`disable` |
| `Ads` | 2 | 止める | — | — |
| `Animation` | 10 | 通す | `write` | 通す・`conn`：`enable`、`disable`<br/>通す・`read`：`getCurrentTime`、`getPlaybackRate`、`resolveAnimation` |
| `Audits` | 4 | 通す | `read` | 通す・`conn`：`enable`、`disable` |
| `Autofill` | 4 | 止める | — | — |
| `BackgroundService` | 4 | 止める | — | — |
| `BluetoothEmulation` | 16 | 止める | — | — |
| `Browser` | 21 | 止める | — | 通す・`read`：`getVersion`、`getWindowBounds`、`getWindowForTarget`、`getGlobalPrivacyControl`<br/>通す・`write`：`setWindowBounds`、`setContentsSize`、`resetPermissions`、`setGlobalPrivacyControl`、`cancelDownload`<br/>確認する・`write`：`grantPermissions`、`setPermission`、`setDownloadBehavior`、`close` |
| `CSS` | 40 | 通す | `write` | 通す・`conn`：`enable`、`disable`<br/>通す・`read`：`get*`、`collectClassNames`、`resolveValues`、`startRuleUsageTracking`、`stopRuleUsageTracking`、`takeCoverageDelta`、`trackComputedStyleUpdates`、`trackComputedStyleUpdatesForNode`、`takeComputedStyleUpdates` |
| `CacheStorage` | 5 | 通す | `write` | 通す・`secret_read`：`request*` |
| `Cast` | 6 | 止める | — | — |
| `CrashReportContext` | 1 | 止める | — | — |
| `DOM` | 57 | 通す | `write` | 通す・`conn`：`enable`、`disable`、`setInspectedNode`、`setNodeStackTracesEnabled`、`discardSearchResults`<br/>通す・`secret_read`（仮）：`getDocument`、`getFlattenedDocument`、`getOuterHTML`、`getAttributes`、`describeNode`、`performSearch`<br/>通す・`read`：`get*`、`collectClassNamesFromSubtree`、`pushNodeByPathToFrontend`、`pushNodesByBackendIdsToFrontend`、`querySelector`、`querySelectorAll`、`requestChildNodes`、`requestNode`、`resolveNode`<br/>確認する・`write`：`setFileInputFiles`<br/>止める：`getFileInfo` |
| `DOMDebugger` | 10 | 通す | `write` | 通す・`read`：`getEventListeners` |
| `DOMSnapshot` | 4 | 通す | `secret_read` | 通す・`conn`：`enable`、`disable` |
| `DOMStorage` | 6 | 通す | `write` | 通す・`conn`：`disable`<br/>通す・`secret_read`：`enable`（仮）、`getDOMStorageItems` |
| `DeviceAccess` | 4 | 止める | — | — |
| `DeviceOrientation` | 2 | 通す | `write` | — |
| `DigitalCredentials` | 1 | 止める | — | — |
| `Emulation` | 48 | 通す | `write` | 通す・`read`：`canEmulate`、`getOverriddenSensorInformation`、`getScreenInfos`<br/>確認する・`write`：`setUserAgentOverride`<br/>止める：`setAutomationOverride`、`setNavigatorOverrides` |
| `EventBreakpoints` | 3 | 通す | `write` | — |
| `Extensions` | 8 | 止める | — | — |
| `FedCm` | 7 | 通す | `write` | — |
| `Fetch` | 9 | 通す | `write` | 確認する・`write`：`enable`、`continueRequest`<br/>通す・`secret_read`：`getResponseBody`、`takeResponseBodyAsStream` |
| `FileSystem` | 1 | 止める | — | — |
| `FindInPage` | 4 | 通す | `write` | — |
| `HeadlessExperimental` | 3 | 止める | — | — |
| `IO` | 3 | 確認する | `secret_read` | 確認する・`conn`：`close` |
| `IndexedDB` | 9 | 通す | `write` | 通す・`conn`：`enable`、`disable`<br/>通す・`secret_read`：`request*`、`getMetadata` |
| `Input` | 13 | 通す | `write` | 確認する・`write`：`dispatchDragEvent` |
| `Inspector` | 2 | 通す | `conn` | — |
| `LayerTree` | 9 | 通す | `read` | 通す・`conn`：`enable`、`disable` |
| `Log` | 5 | 通す | `conn` | — |
| `Media` | 2 | 通す | `conn` | — |
| `Memory` | 11 | 止める | — | 通す・`read`：`getDOMCounters` |
| `Network` | 35 | 通す | `write` | 通す・`conn`：`disable`、`configureDurableMessages`、`setAttachDebugStack`、`enableReportingApi`、`enableDeviceBoundSessions`<br/>通す・`secret_read`：`enable`、`getAllCookies`、`getCookies`、`getResponseBody`、`getRequestPostData`、`searchInResponseBody`、`streamResourceContent`<br/>通す・`read`：`canClearBrowserCache`、`canClearBrowserCookies`、`canEmulateNetworkConditions`、`getCertificate`、`getSecurityIsolationStatus`、`fetchSchemefulSite`<br/>確認する・`write`：`setExtraHTTPHeaders`、`setUserAgentOverride`、`loadNetworkResource` |
| `Overlay` | 31 | 通す | `write` | 通す・`conn`：`enable`、`disable`<br/>通す・`read`：`get*` |
| `PWA` | 7 | 止める | — | — |
| `Page` | 68 | 通す | `write` | 通す・`conn`：`enable`、`disable`、`setLifecycleEventsEnabled`<br/>通す・`secret_read`（仮）：`getResourceContent`、`searchInResource`、`captureSnapshot`<br/>通す・`read`：`get*`、`captureScreenshot`、`printToPDF`<br/>確認する・`write`：`navigate`、`handleFileChooser`<br/>本システム：`setDownloadBehavior`、`startScreencast`、`stopScreencast`、`screencastFrameAck`、`startScreenRecording`、`stopScreenRecording`<br/>止める：`crash`、`getSpellCheckCustomDictionary`、`setAdBlockingEnabled`、`produceCompilationCache`、`addCompilationCache`、`clearCompilationCache`、`setSPCTransactionMode`、`setRPHRegistrationMode`、`generateTestReport` |
| `Performance` | 4 | 通す | `conn` | 通す・`read`：`getMetrics` |
| `PerformanceTimeline` | 1 | 通す | `conn` | — |
| `Preload` | 2 | 通す | `conn` | — |
| `Security` | 5 | 止める | — | 通す・`conn`：`enable`、`disable` |
| `ServiceWorker` | 12 | 通す | `write` | 通す・`conn`：`enable`、`disable` |
| `SmartCardEmulation` | 12 | 止める | — | — |
| `Storage` | 27 | 通す | `write` | 通す・`conn`：`track*`、`untrack*`、`setStorageBucketTracking`、`setPrivateVerificationTokensTracking`<br/>通す・`secret_read`：`getCookies`、`getTrustTokens`、`getPrivateVerificationTokens`<br/>通す・`read`：`getStorageKey`、`getStorageKeyForFrame`、`getUsageAndQuota`、`getPrivateVerificationTokensIssuerConfigs`<br/>止める：`runBounceTrackingMitigations` |
| `SystemInfo` | 4 | 止める | — | — |
| `Target` | 20 | 通す | `write` | 通す・`read`：`getBrowserContexts`、`getTargetInfo`、`getTargets`<br/>確認する・`conn`：`attachToTarget`、`attachToBrowserTarget`、`setAutoAttach`、`autoAttachRelated`<br/>通す・`conn`：`detachFromTarget`、`setDiscoverTargets`<br/>確認する・`write`：`createBrowserContext`、`createTarget`<br/>止める：`exposeDevToolsProtocol`、`setRemoteLocations`、`sendMessageToTarget`、`getDevToolsTarget`、`openDevTools` |
| `Tethering` | 2 | 止める | — | — |
| `Tracing` | 8 | 通す | `secret_read` | 確認する・`secret_read`：`start`<br/>通す・`read`：`getCategories`、`getTrackEventDescriptor`<br/>止める：`requestMemoryDump` |
| `WebAudio` | 3 | 通す | `conn` | — |
| `WebAuthn` | 13 | 通す | `write` | 通す・`secret_read`：`getCredential`、`getCredentials` |
| `WebMCP` | 4 | 止める | — | — |
| `Console` | 3 | 通す | `conn` | — |
| `Debugger` | 34 | 通す | `write` | 通す・`read`：`get*`、`disassembleWasmModule`、`nextWasmDisassemblyChunk`、`searchInContent` |
| `HeapProfiler` | 12 | 通す | `secret_read` | 通す・`conn`：`enable`、`disable`<br/>通す・`write`：`collectGarbage` |
| `Profiler` | 9 | 通す | `conn` | — |
| `Runtime` | 23 | 通す | `write` | 通す・`conn`：`enable`、`disable`、`discardConsoleEntries`、`releaseObject`、`releaseObjectGroup`、`runIfWaitingForDebugger`、`setAsyncCallStackDepth`、`setCustomObjectFormatterEnabled`、`setMaxCallStackSizeToCapture`<br/>通す・`read`：`getIsolateId`、`getHeapUsage`、`getExceptionDetails`、`globalLexicalScopeNames` |
| `Schema` | 1 | 通す | `read` | — |

止める理由は、次の 5 つに分かれる。

| 理由 | 領域と命令 |
| --- | --- |
| ホストと構成の情報を出す、または変える | `SystemInfo`、`Memory`、`Browser.getBrowserCommandLine`・`getHistogram(s)`、`Tethering`、`Target.setRemoteLocations` |
| 保護を外す、ブラウザを壊す | `Security.setIgnoreCertificateErrors`・`setOverrideCertificateErrors`・`handleCertificateError`、`Browser.crash`・`crashGpuProcess`、`Page.crash` |
| 表の判定を通らない経路を作る | `Target.exposeDevToolsProtocol`・`sendMessageToTarget`・`openDevTools`・`getDevToolsTarget` |
| VM の中のパスやファイルを扱う | `DOM.getFileInfo`、`FileSystem`、`Extensions`、`PWA` |
| 使う人がまだいない、または画面のない環境で意味がない | `BluetoothEmulation`、`SmartCardEmulation`、`Cast`、`DeviceAccess`、`Autofill`、`DigitalCredentials`、`BackgroundService`、`HeadlessExperimental`、`Ads`、`CrashReportContext`、`WebMCP`（E14 まで） |

- 最後の行は、危ないと分かったから止めるのではない。要望が出たら、`cdp-gateway` の持ち主が効果を付け、セキュリティの承認で通す。
- `Emulation.setAutomationOverride` と `setNavigatorOverrides` は止める。自動操作であることを隠す経路になる（bot 対策を回避しない。[intent.md](../intent.md)）。
- 通す命令の中にも、Cookie や通信の中身を読めるものがある。表はテナントの境界ではない。ADR-0005 の 3 つの目的（ホストの情報を守る、本システムの設定を守る、使わない機能を閉じる）のためにある。

#### 4.3.1 分類の見直し

許す側のうち、危険が大きいと読んだ次の 5 つを狭い側に倒す（2026-12-26 に決定）。命令の定義の説明を読んだだけで、実機では試していない。**下の見直しの順 1〜3 をセキュリティが承認するまで、本番でこの中継を開けない。** 承認していない間は、社内の検証環境だけで使う。

| # | 命令 | 心配 | 扱い |
| --- | --- | --- | --- |
| 1 | `Network.setExtraHTTPHeaders`、`Fetch.continueRequest` のヘッダー | `User-Agent` と `Sec-CH-UA*` を上書きすると、名乗りの語を外せる恐れがある | 現在の値と同じなら通し、違えば拒否する。抜けていれば現在の値を足す（4.4 節） |
| 2 | `Tracing.start` | `perfettoConfig` を渡すと、固定した種類の一覧が使われない | `perfettoConfig` と `traceConfig` を拒否する（4.4 節） |
| 3 | `DOMStorage.enable` | イベントが、localStorage の値を運ぶ | `conn` から `secret_read` に |
| 4 | `DOM` の `getDocument`・`getFlattenedDocument`・`getOuterHTML`・`getAttributes`・`describeNode`・`performSearch` | 隠した欄の値（CSRF の値など）を読める | `read` から `secret_read` に |
| 5 | `Page` の `getResourceContent`・`searchInResource`・`captureSnapshot` | `Network.getResponseBody` と同じ種類の中身を返す | `read` から `secret_read` に |

- 1 の理由（DOC-094）：リクエストヘッダーをすべてコピーして再送する書き方のクライアントでは、値を変えていなくても、すべてを拒否するとリクエストが止まる恐れがある（未検証）。値を何も知らせずに戻すと、書いた人が気づけないので、違う値は拒否する。ヘッダーの名前は大文字と小文字を分けずに比べる。この扱いは 2026-12-23 に決めた。
- 失うもの：見るだけの接続（`read`）では、DOM とページの中身を取れなくなる。画面の画像は見られる。
- まだふさいでいないもの：`DOM.requestChildNodes` や `Accessibility` の `get*` からも、似た値が読める恐れがある。下の見直しの順 2 で、人が見る。

次の 3 つは、まだ分類を変えない。下の見直しで、人が見て決める。

| # | 命令 | 心配 |
| --- | --- | --- |
| 6 | `Runtime`・`Log`・`Console`・`Audits` の `enable`、`Network.enableReportingApi`・`enableDeviceBoundSessions`、`Page.getNavigationHistory`・`getResourceTree` | イベントや答えに、引数や URL のクエリ文字列が載る |
| 7 | `WebAuthn.addVirtualAuthenticator`・`addCredential` | 仮の認証器に鍵を入れられる。「パスキーの鍵は VM に入れない」（[ADR-0061](../decisions/0061-totp-in-vault-and-human-only-factors.md)）と合わない恐れ。使う人が出るまで止める案がある |
| 8 | `FedCm.selectAccount`・`clickDialogButton`、`Page.setBypassCSP`・`addScriptToEvaluateOnNewDocument`、`Page.reload` の `scriptToEvaluateOnLoad`、`Fetch.fulfillRequest`・`continueWithAuth`、`Network.replayXHR`、`Overlay.setPausedInDebuggerMessage`、`Input.setIgnoreInputEvents` | 効果は `write` で合うが、重い。引き渡しの後に残る、送信を繰り返す、人の画面に偽の文字を出す、など。残す理由を 1 つずつ書く |

見直しの順番と、人が見る範囲は次のとおり。`conn` と `read` は扱いが同じ（4.5 節）なので、この 2 つの取り違えは追わない。

| 順 | 対象 | 見方 |
| --- | --- | --- |
| 1 | 「確認する」24 個の、すべての引数 | 人が全件 |
| 2 | `read` と `conn` のうち、答えかイベントで中身を返しうる領域：`DOM`、`Page`、`DOMStorage`、`Runtime`、`Log`、`Console`、`Audits`、`Network`、`Storage`、`Debugger`、`CSS`、`Accessibility` | 人が全件。上の 6 を含む |
| 3 | `write` のうち、上の 7 と 8 | 人が全件 |
| 4 | 残りの「通す」 | 合成のページでのサーバーの試験（ADR-0035 の Confirmation）と、人の抜き取り |
| 5 | 「止める」119 個 | 使えないという要望が出てから |

1〜3 はセキュリティが承認し、4 の試験は Dev が作る。

### 4.4 引数の規則

| 命令 | 規則 |
| --- | --- |
| `Page.navigate`、`Target.createTarget`、`Network.loadNetworkResource` | スキームは `http`・`https`・`data`・`blob` と `about:blank` だけ。`file`・`chrome`・`devtools`・`view-source`・`filesystem` は拒否する |
| `Target.createBrowserContext` | `proxyServer`・`proxyBypassList`・`originsWithUniversalNetworkAccess` があれば拒否する |
| `Target.attachToTarget`・`setAutoAttach`・`autoAttachRelated`・`attachToBrowserTarget` | `flatten` は `true` だけ。返る番号を仮の番号にし、接続の持ち物に追加する |
| `Emulation.setUserAgentOverride`・`Network.setUserAgentOverride` | 名乗りの語 `<Brand>Browser` を追加し直す。消した値は通らない（[ADR-0011](../decisions/0011-crawler-identity-and-politeness.md)）。`userAgentMetadata` の銘柄の一覧にも追加する |
| `Network.setExtraHTTPHeaders`、`Fetch.continueRequest` の `headers` | `Signature`・`Signature-Input`・`Signature-Agent`・`<brand>-*` を拒否する。`User-Agent` と `Sec-CH-UA*` は、その対象の現在の名乗りの値と同じなら通し、違うか重なっていれば理由を付けて拒否する。`Fetch.continueRequest` の一覧から抜けていれば、中継が現在の値を足す（4.3.1 節、DOC-094）。値は記録しない |
| `Fetch.continueRequest` の `url`、`Fetch.enable` の `patterns` | `url` のスキームは上の行と同じ。送信先の判定は `egress-proxy` がする |
| `DOM.setFileInputFiles`、`Page.handleFileChooser`、`Input.dispatchDragEvent` の `data.files` | `file:<番号>` だけ。[files.md](files.md) の規則で VM の中のパスに直す |
| `Browser.grantPermissions`・`setPermission` | 許すのは、位置、通知、クリップボードの書き込み、カメラ、マイク。カメラとマイクは、中身のないモデルが返る。ローカルの機器・ローカルのネットワーク・ファイルの許可は拒否する |
| `Browser.setDownloadBehavior`、`Browser.close` | [ADR-0038](../decisions/0038-commands-that-clients-always-send.md) |
| `IO.read`・`IO.resolveBlob`・`IO.close` | その接続が受け取った流れの番号だけ。1 回 4 MiB まで |
| `Tracing.start` | 種類（category）の一覧を固定する。`tracingBackend: system` は拒否する。`perfettoConfig` と `traceConfig` も拒否する（仮。4.3.1 節） |

- ページの JavaScript は、`Signature` という名前のヘッダーを自分の `fetch()` に付けられる。中継はこれを止めない。署名鍵がないので、正しい署名にはならない。
- `Page.navigate` で禁止したスキームも、ページの中からの移動は、Chromium の規則に任せる。

### 4.5 操作権・接続の種類・効果（DT-CDP-002）

DT-CDP-001 を通った後の判定である。操作権の移り方の正本は DT-CTL-001（[live-view-and-handoff.md](live-view-and-handoff.md)）で、この表は「どの効果の命令が通るか」だけを決める。

| 接続 | 操作権 | 引き渡しの種類 | `conn` | `read` | `secret_read` | `write` |
| --- | --- | --- | --- | --- | --- | --- |
| `operate` | `automation` | — | 通す | 通す | 通す | 通す |
| `operate` | `human` | 普通 | 通す | 通す | 通す | `control_held` |
| `operate` | `human` | 見えない | `control_held` | `control_held` | `control_held` | `control_held` |
| `operate` | なし（期限切れの後） | 普通だった | 通す | 通す | 通す | `control_held` |
| `operate` | なし（期限切れの後） | 見えないだった | `control_held` | `control_held` | `control_held` | `control_held` |
| `read` | どれでも（見えない間を除く） | — | 通す | 通す | `read_only` | `read_only` |
| `read` | `human` かなし | 見えない | `control_held` | `control_held` | `control_held` | `control_held` |

- 見えない引き渡しの間は、イベントも届けない（表の `control_held` は、イベントでは「捨てる」）。
- `<Brand>.*` の命令だけは、どの行でも受ける。引き取りの状態を尋ね、期限の後に操作権を戻すためである。
- 引き渡しが始まった時に、すでに VM へ送った命令の応答は、普通なら返し、見えないなら捨てて `control_held` を返す。

### 4.6 引き渡しの間に止まったものを進める（DT-CDP-003）

自動側が仕掛けたまま、人が操作権を取ることがある。中継が代わりに変更なしで進める。

| 止まっているもの | 中継がすること | 借り手に通知すること |
| --- | --- | --- |
| `Fetch.requestPaused`（リクエスト） | `continueRequest` を変更なしで送る | 普通：イベントに `<brand>_released: true` を付けて届ける。見えない：届けない |
| `Fetch.requestPaused`（応答の段階） | `continueResponse` を変更なしで送る | 同上 |
| `Fetch.authRequired` | `Default` で進める（ブラウザの既定の動きに任せる） | 同上 |
| `waitForDebuggerOnStart` で待つタブ | `Runtime.runIfWaitingForDebugger` を送る | 同上 |
| `Debugger.paused` | `Debugger.resume` を送り、引き渡しの間は止まらないようにする | 同上 |
| `Page.javascriptDialogOpening` | 進めない。人が画面で答える | 普通は届ける |
| `Page.fileChooserOpened`（横取りの設定が有効） | 横取りを切る。人の画面では「ファイルは選べない」と示す | 届けない |

- 見えない引き渡しが終わったら、中継は、借り手の CDP のセッションを付け直し、`<Brand>.handoffComplete` を送る。前の設定は消えている。

### 4.7 イベントと答えの選り分け

- イベントも許可リストで通す。命令が「止める」の領域のイベントは届けない。
- 次の項目は、届ける前に消す：`Browser.downloadProgress` の `filePath`、`DOM` のファイルのパス、`Target.targetInfo` のうち本システムのセッションの物。
- 応答本文は書き換えない（[ADR-0007](../decisions/0007-secrets-out-of-context-logs-and-recordings.md)）。差し込んだシークレットは、CDP を使えば読み返せる。
- 答えとイベントは、VM が作った値である。中継は、これで認可・送信先・課金を決めない。

### 4.8 `<Brand>.*` の名前の一覧

| 名前 | 種類 | 中身を決める領域 |
| --- | --- | --- |
| `typeSecret` | 命令 | secrets |
| `requestHandoff`、`resumeControl` | 命令 | live-view-and-handoff |
| `getSessionInfo` | 命令 | この領域。寿命の残り、接続の種類、操作権、有効な機能 |
| `handoffComplete` | イベント | live-view-and-handoff |
| `egressBlocked` | イベント | egress-control |
| `commandAdjusted` | イベント | この領域（ADR-0038） |
| `downloadReady`、`downloadBlocked` | イベント | files |
| `approvalRequired` | イベント | mcp-and-agent-safety |
| `sessionEnding` | イベント | session-lifecycle |

誤りは、CDP の誤りの形（番号 −32000）で返し、`data.reason` に理由を入れる：`<brand>.command_not_allowed`、`argument_not_allowed`、`control_held`、`read_only`、`unknown_session`、`message_too_large`、`secret_denied`、`needs_approval`。文には、使える代わりの方法を書く。

### 4.9 流量

| 向き | あふれたとき |
| --- | --- |
| 借り手 → VM | 1 つの接続で、応答を待つ命令は 1,000 まで。超えたら、その接続の読み取りを止める |
| VM → 借り手 | 接続ごとの送り待ちが 32 MiB に達したら、管の読み取りを止める。10 秒続けば、その接続を切る |
| VM → 借り手（人が操作権を持つ間） | 送り待ちが 32 MiB に達したら、その接続をすぐに切る |

- 管は 1 本なので、読み取りを止めると、同じセッションのほかの接続とライブビューも止まる。ほかのセッションには影響しない。
- 3 行目は、読まない借り手が人の画面を止めることを防ぐ。

次の図は、読まない借り手が切られるまでの時間を示す（VM から毎秒 8 MiB が出る場合）。

```mermaid
gantt
  title 読まない接続が切られるまで（横軸は秒）
  dateFormat s
  axisFormat %S
  section 送り待ち
  0 から 32 MiB へたまる :a, 0, 4s
  section 管の読み取り
  止める :b, 4, 10s
  section 接続
  切る（セッションは残る） :milestone, c, 14, 0s
```

### 4.10 互換

| クライアントの機能 | この設計での動き |
| --- | --- |
| Puppeteer・Playwright の接続、移動、入力、スクリーンショット、PDF、リクエストの横取り | 動く |
| `newContext()` のダウンロードの設定 | 直して受ける（ADR-0038） |
| `setInputFiles`・`uploadFile` にローカルのパスを渡す | 拒否する。`file:<番号>` を使う |
| 証明書の誤りを無視する設定 | 拒否する |
| `newContext` のプロキシの指定 | 拒否する |
| Playwright の動画、`Page.startScreencast` | 拒否する。画面の記録（[recording.md](recording.md)）を使う |
| 拡張機能、PWA、Bluetooth、WebMCP | 拒否する |
| 見るだけの接続での Puppeteer・Playwright | つなぐ時に拒否する。理由を接続の応答に書く |

- Playwright のパスの扱い（ローカルのパスかどうかの確認）は、`file:<番号>` をクライアントの中で拒否する恐れがある。Puppeteer は、絶対パスでない文字をローカルのパスに直す。`cdp-compat-poc` で確認し、動かなければ、`/uploads/<番号>` を同じ意味で受ける。
- 動くと約束するクライアントのバージョンの幅は、`cdp-compat-poc` で決める。約束した幅は、`cdp-compat` で毎日回す。

### 4.11 例：Playwright のスクリプトの途中で、人がログインする

借り手は、許可リスト `crm.example` のセッションに、Playwright でつなぐ。時刻は、つないでからの時間。

1. 0.00 秒：`Browser.getVersion`、`Target.setAutoAttach`（`flatten: true`）、`Target.getTargetInfo`。3 つとも通る。返る番号は、仮の `c1-1` である。
2. 0.02 秒：`Target.createBrowserContext` と `Browser.setDownloadBehavior`（`allowAndName`、`/tmp/pw-x`）。ダウンロードは無効なので、`deny` に直して通す。`commandAdjusted` が 1 回届く。
3. 0.10 秒：スクリプトが `page.route('**')` を呼び、`Fetch.enable` が通る。以後、すべてのリクエストが止まり、スクリプトが続きを送る。
4. 2.00 秒：`<Brand>.requestHandoff`（普通、10 分）。人が 40.00 秒に引き取る。
5. 40.05 秒：スクリプトの `Page.navigate` が届く。`write` なので `control_held` を返す。VM には届かない。
6. 41.00 秒：人が「次へ」を押し、23 のリクエストが出る。`Fetch` で 23 とも止まる。中継が変更なしで進める。1 つあたり、往復 1 回（同じ AZ で約 1 ms）が増える。
7. 41.30 秒：スクリプトが `Fetch.continueRequest` を送る。`write` なので拒否する。リクエストは、もう進んでいる。
8. 95.00 秒：人が返す。`handoffComplete` が届き、スクリプトの `Fetch` は、また効く。

6 の扱いがなければ、人の画面は 41.00 秒で固まる。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 中継のタスクが落ちる | 生存の確認 6 秒 | 持っていた接続が切れる。セッションは残る | 借り手が再接続し、別の中継が持つ |
| 中継の入れ替え | — | 10 分の drain。新しい接続を受けず、終わりに切る | 同上 |
| VM から壊れたメッセージ | 解析の失敗 | そのセッションだけを `browser_crashed` で閉じる | 借り手が新しく借りる |
| 借り手から壊れたメッセージ | 同上 | その接続を切る（1007）。セッションは残る | 再接続する |
| コントロールプレーンが落ちる | — | トークンで、再接続できる | — |
| 操作の記録を書けない | 送り待ちの長さ | [recording.md](recording.md) の規則に従う | — |
| `bot-signer` が落ちる | 時間切れ | [ADR-0076](../decisions/0076-bot-signature-scope-and-key-directories.md) のとおり、署名なしで送らない | 戻れば進む |
| 新しい Chromium で命令が変わった | 定義の差分 | ADR-0035 の表に従う | 人が分類する |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 1 つのセッションの接続 | 10 | 仮定。スクリプト、見る人、ツールの分 |
| 1 件の大きさ | 借り手から 8 MiB、ブラウザから 64 MiB | ADR-0005 |
| JSON の深さ | 64 | 仮定。`cdp-compat` で確認する |
| 応答を待つ命令 | 1 つの接続で 1,000 | 仮定 |
| 送り待ち | 32 MiB、10 秒 | ADR-0005 |
| 1 つのセッションのタブ | 50 | 仮定。2 GiB のメモリから |
| 借り手への ping | 10 秒ごと。25 秒、応答がなければ切る | [session-lifecycle.md](session-lifecycle.md) の「30 秒以内に気づく」と、負荷分散の 350 秒に合わせる |
| 持ち主の生存の確認 | 2 秒ごと、6 秒で切る | 3 回分 |

中継の台数の見込み（S1、仮定）：セッション 1,000 が毎秒 20 件ずつ送ると、行き 2 万件／秒。帰りはイベントを含めて 5 倍とし、10 万件／秒。1 タスク（4 vCPU）で 3 万件／秒なら、4 タスク。AZ を 1 つ失う分を足して 6 タスク。`cdp-overhead-poc` の名前で測ることを提案する（`cdp-compat-poc` に含めてもよい）。

## 7. セキュリティ

- 中継は、信頼しない入力を両側から受ける。Rust で書き、`unsafe` を禁じる。
- 中継が持つ権限は、`host-agent` の CDP のエンドポイント、`secret-vault` と `bot-signer` への問い合わせ、`session-service` への通知、記録の送信先だけ。Aurora と S3 に触れない。
- CDP の本文、URL のクエリ文字列、ヘッダーの値は、ログ・計測・誤りの報告に入れない。落ちたときのメモリのコピーも取らない。
- **守れないもの**：
  - 許可した命令で、ログインしたサイトを間違って操作すること。
  - 借り手が、CDP で自分のセッションの Cookie を読むこと。
  - Chromium の欠陥を突く引数（型は正しい）。破られた後は、microVM と `egress-proxy` が受ける。
- 隔離したホストの証明書の拒否リストは、`egress-proxy` と同じ署名した一覧を取りに行く。5 秒以内に新しい接続を拒否し、開いている中継も切る（[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)）。同じ一覧に、ホストから応答のないセッションも載る。終わったものと、番号の古い接続トークンを、同じように拒否して切る。一覧が 30 秒より古いか、まだ 1 つも受け取っていなければ、新しい中継を開かずに通知する。
- 命令の表と引数の規則は、フラグにしない。修正は中継の配備で出す。

## 8. テスト

| ID | 内容 |
| --- | --- |
| DT-CDP-001 | 定義のすべての命令が、4.3 節の 1 行に当たる。「止める」の命令が VM に 1 つも届かない |
| DT-CDP-002 | 4.5 節の全行 × 4 つの効果 |
| DT-CDP-003 | 4.6 節の全行。普通と見えない |
| PROP-CDP-001 | 任意の引数で、VM に渡る値が 4.4 節の規則を満たす |
| PROP-CDP-002 | 任意の並びで、答えとイベントが別の接続に届かない。別の接続番号を使う命令は拒否される |
| PROP-CDP-003 | 持ち主の交代の任意の並びで、2 つの中継の命令が同じ時に VM に届かない |
| PROP-CDP-004 | 任意の JSON を中継が読んだ結果と、作り直した JSON を Chromium の解析器が読んだ結果が同じ |

- ファジング：両側の解析器に毎晩 1 時間ずつ。落ちる、または 1 GiB を超える件数が 0。
- 互換：`cdp-compat` で、約束した幅のクライアントの、決めた操作をすべて回す。
- 障害注入：隔離の一覧を配り、5 秒で新旧の接続が切れる。応答のないホストのセッションも、同じように切れる。命令の途中で中継を止める。`Fetch` で止めたリクエストが、再接続した後に残らない。
- 外部のサイトは開かない。`site-sim` を使う。

## 9. Story の候補

| Epic | Story | 確認方法 |
| --- | --- | --- |
| E3-S1 | WebSocket と解析、JSON の作り直し | ファジング、PROP-CDP-004 |
| E3-S2 | 命令の表、効果、定義の差分から行を足すツール | DT-CDP-001。増えた命令の行が自動で追加される |
| E3-S3 | 引数の規則と、直して受ける命令 | PROP-CDP-001 |
| E3-S4 | 流量と切断 | 読まない接続が 14 秒で切れ、ほかのセッションの遅れが変わらない |
| E3-S5 | Puppeteer・Playwright の互換 | `cdp-compat` |
| E3-S6（追加） | 持ち主の決め方と、仮の番号 | PROP-CDP-002・003 |
| E3-S7（追加） | `read` の接続 | DT-CDP-002 の `read` の行 |
| E8（追加） | 引き渡しの間に止まったものを進める | DT-CDP-003 |

## 10. 未解決の問い

技術の問い（PoC で決める）：

- 接続ごとの CDP のセッションで、`Fetch` を有効にした 2 つのセッションが同じリクエストを止める順。
- Playwright が `file:<番号>` をクライアントの中で拒否しないか。
- 約束するクライアントのバージョンの幅。

### 未決の問い（intent へ）

- なし。

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：DT-CDP-002・003、PROP-CDP-002〜004。`unreviewed` のまま 14 日を過ぎた命令の数。
- **runbooks**：
  - 「新しい Chromium の命令の分類」：差分のツールの出力の読み方、効果の付け方、承認の相手。
  - 「1 つのクライアントが急に動かなくなった」：拒否した命令の名前の集計（本文なし）から、表と互換のどちらかを見分ける。
- **data-model**：Aurora の表は増やさない。
  - `host-agent` のメモリ：`link_seq`、持ち主の中継、最後の確認時刻。
  - 中継のメモリ：仮の番号の表、流れの番号の持ち主、操作権のコピー、送り待ち、主な文書のリクエストの方式（DT-CTL-003 が使う）、操作の行の番号と、送っていない行（4 MiB か 5 分まで。[ADR-0069](../decisions/0069-operation-record-writing-and-gaps.md)）。
  - リポジトリのデータ：命令の表（領域、命令、分類、効果、引数の規則、確認した Chromium のバージョン、`unreviewed`、追加した日）。
- **計測**：拒否した命令（領域、命令、理由）の数。引数の値は入れない。
