# Files: Browser Run

ブラウザが落としたファイルを取り出し、借り手のファイルをページに渡す経路の設計。全体像は [README.md](README.md) にある。土台は [ADR-0006](../decisions/0006-egress-proxy-and-ssrf.md) で、この文書は次を決める。

| 対象 | 決定 |
| --- | --- |
| 取り出しの経路、隔離と検査 | [ADR-0056](../decisions/0056-file-service-and-quarantine-before-delivery.md) |
| 番号、保持、渡し方 | [ADR-0057](../decisions/0057-file-ids-retention-and-delivery-domain.md) |

## 1. 範囲

この領域が持つもの：`file-service` と `file-scanner`、ファイルの状態、番号と VM の中のパスの対応、保管と消去、渡し方。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| VM の中の置き場所（1 GiB）と、vsock のポート 3 | [isolation.md](isolation.md)、[ADR-0014](../decisions/0014-vm-devices-and-scratch-disk.md)、[ADR-0016](../decisions/0016-vsock-host-initiated-only.md) |
| CDP の命令の引数の書き換え | [cdp-gateway.md](cdp-gateway.md) の 4.4 節。規則の中身はこの文書 |
| 取り出しとアップロードの承認 | [mcp-and-agent-safety.md](mcp-and-agent-safety.md)（DT-APR-001） |
| 画面の記録、クロールの結果の保管 | [recording.md](recording.md)、[crawler.md](crawler.md) |
| 通信の中身を読む検査（DLP） | 作らない（intent の Non-goals） |

**ADR-0002 の段階の表との関係**：「Cookie と画面」と同じく、セッションの中のファイルは、段 2 ですべて読まれる。段 3 では、そのホストのセッションのファイルが読まれる。`file-service` は「内部のネットワーク」の行を保つために、ホストから保管の場所への経路を作らない。表の行は変えない。

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-008 | ファイルのために、VM の破棄を延ばさない |
| NFR-012 | ファイル名と中身をログに書かない |
| NFR-013 | 期限から 24 時間以内に消す（記録と同じ規則を適用する） |
| NFR-018 | 日本国内に置く |
| roadmap E7-S4 | 検査前に取り出せない |

## 3. 本家の仕様（確認したこと）

確認日は 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| ダウンロードとアップロードの扱い、保管、検査 | [CDP](https://developers.cloudflare.com/browser-run/cdp/)、[Limits](https://developers.cloudflare.com/browser-run/limits/)、[FAQ](https://developers.cloudflare.com/browser-run/faq/) を見たが、書かれていない | **未検証** |

CDP の側で確認したこと（[devtools-protocol](https://github.com/ChromeDevTools/devtools-protocol)、確認日 2026-12-23）：

| 事実 | 設計への影響 |
| --- | --- |
| `DOM.getFileInfo` は、ファイルの VM の中のパスを返す | 止める |
| `Browser.downloadProgress` の `filePath` に、パスが入る | 消す |
| パスを受け取る命令が 3 つある（`DOM.setFileInputFiles`、`Page.handleFileChooser`、`Input.dispatchDragEvent`） | 3 つとも番号に替える |
| Playwright は、ファイルの欄にパスの一覧を渡す | 番号をパスの代わりに渡せる形にする |

## 4. 設計

### 4.1 部品と経路

次の図は、ファイルが通る経路を示す。ホストから S3 への矢印がないことが要点である。

```mermaid
flowchart LR
  subgraph bp["browser-prod（S3 への道なし）"]
    vm["microVM<br/>置き場所 1 GiB"]
    ha["host-agent"]
  end
  subgraph pr["prod"]
    fs["file-service"]
    q["S3 隔離"]
    sc["file-scanner<br/>（ネットワークなし、1 件ごとに捨てる）"]
    ok["S3 渡せる物"]
  end
  dl["別のドメインの配信"]
  u["借り手"]
  ha <-->|"vsock ポート 3"| vm
  fs -->|"取りに行く、入れに行く"| ha
  fs --> q
  sc -->|"結果だけ"| fs
  q --> sc
  fs --> ok
  ok --> dl
  dl --> u
  u -->|"アップロード"| fs
```

- `file-service` が始める側である。`host-agent` は、担当のセッションの口だけを開く。
- `file-scanner` は、S3 の読み取り権限も持たない。`file-service` が、1 件の中身だけを渡す。
- README の部品の表に、`file-service` と `file-scanner` を追加するよう求める（11 節）。

### 4.2 ダウンロード

次の図は、終わったダウンロードが渡せるようになるまでを示す。

```mermaid
sequenceDiagram
  participant V as Chromium
  participant G as cdp-gateway
  participant F as file-service
  participant H as host-agent
  participant K as file-scanner
  participant C as 借り手
  V-->>G: downloadProgress（completed、guid、パス）
  G->>F: 終わった（セッション、guid）
  G-->>C: 同じイベント。パスを消した
  F->>H: guid の中身を読みたい
  H->>V: ポート 3 で読む
  V-->>F: 1 MiB ずつ
  F->>F: 大きさと SHA-256 を計算し、隔離に置く
  F->>K: 検査
  alt きれい
    K-->>F: clean、種類
    F-->>C: downloadReady（file:<番号>、大きさ）
  else 悪い、検査できない
    K-->>F: 理由
    F-->>C: downloadBlocked（理由）
  end
  C->>F: 取り出したい（承認が必要なら DT-APR-001）
  F-->>C: 別のドメインの URL（5 分）
```

- ブラウザの置き場所の設定は、`Browser.setDownloadBehavior` の `allowAndName` で、本システムが決める。ファイル名は guid になる。
- 元の名前は、`downloadWillBegin` の申告を使う。無害にして保存し、画面では「サイトが付けた名前」と示す。
- `blob:` と `data:` のダウンロードも、同じ経路を通る。送信先の判定を通らないが、中身はすでに VM の中にある。
- 置き場所が 1 GiB に達したら、ブラウザの書き込みが失敗する。`downloadBlocked`（`session_quota`）を送る。取り終えたファイルを VM から消し、場所を空ける。

### 4.3 ダウンロードの状態

```mermaid
stateDiagram-v2
  [*] --> transferring: 終わりを知った
  transferring --> scanning: 隔離に置いた
  transferring --> lost: VM が先に消えた、読めない
  transferring --> rejected: 1 件の上限を超えた
  scanning --> available: きれい
  scanning --> blocked: 悪い
  scanning --> unscannable: 検査できない
  unscannable --> available: 設定が「警告付きで渡す」
  available --> expired: 保持期限、または取り出したら消す
  blocked --> expired: 24 時間
  unscannable --> expired: 24 時間
  expired --> [*]
  rejected --> [*]
  lost --> [*]
```

- 状態を動かすのは `file-service` だけである。
- `lost` は、セッションの終わりの直前に終わったダウンロードで起きる。避けたい借り手は、`downloadReady` を待ってから閉じる。`session_close` の応答に、取り切れなかった数を入れる。

### 4.4 検査結果と、できること（DT-FILE-001）

| 検査結果 | 設定 | 取り出し | アップロードで VM に入れる |
| --- | --- | --- | --- |
| 検査前・途中 | — | 409 | 409 |
| `clean` | — | できる（DT-APR-001 を通れば） | できる（DT-APR-001 を通れば） |
| `malicious` | — | できない（403） | できない（403） |
| `unscannable`（暗号化した圧縮、上限を超える展開、壊れている） | `block`（既定） | できない（403） | できない（403） |
| `unscannable` | `allow_with_warning` | できる。応答に理由を付ける | できる。同じ |
| `clean` だったが、後で定義が変わり `malicious` | — | できない。取り出した人に通知する | できない |

- `malicious` を、テナントの設定で通すことはできない。
- 結果を「安全」と書かない。「既知の悪いものは見つからなかった」と示す。

### 4.5 アップロード

1. 借り手が `POST /v1/files` で送る。`file-service` が大きさと SHA-256 を計算し、検査する。
2. セッションを作るとき、または途中で、ファイルをセッションに付ける（`sessions/{id}/files`）。付けられるのは、同じテナントの、`available` のファイルだけ。
3. スクリプトか MCP が、`file:<番号>` で欄に入れる。
4. 中継は、付いているか、承認が必要か（DT-APR-001）を確認し、`file-service` に VM へ入れさせる。終わったら、VM の中のパスに直した命令を通す。

VM の中のパスは `/uploads/<番号>/<無害にした名前>` である。サイトには、最後の名前だけが見える。

- 途中で付けられるのは、人か API キーだけ。MCP のツールには、付ける操作がない。エージェントは、付いている物の中から選ぶだけである。
- ダウンロードしたファイルを、同じセッションのアップロードに使うのは、既定で拒否する。許可した 2 つのサイトの間で、データを運ぶ経路になるからである。接続の設定で許せる。
- **VM に入れたファイルは、許可したホストのどこへでも送られうる。** 欄を持つサイトと、送る先のサイトは、ページが決める。承認の許可に書くホストは「入れるときの欄のホスト」で、送信先の保証ではない。画面にもそう書く。

### 4.6 名前を無害にする規則

| 対象 | 規則 |
| --- | --- |
| パスの区切り（`/`、`\`）、NUL、制御の文字 | `_` に替える |
| 向きを変える文字、幅のない文字 | 取る |
| 先頭の `.`、末尾の空白と `.` | 取る |
| 長さ | UTF-8 で 200 バイトまで。拡張子を残して切る |
| 空になった | `file` |
| Unicode の正規化 | NFC |

- 拡張子と、検査で分かった種類が違えば、`type_mismatch: true` を付ける。名前は直さない。

### 4.7 保管と消去

| 項目 | 規則 |
| --- | --- |
| 場所 | 東京の S3。隔離と、渡せる物で、バケットを分ける |
| 暗号化 | テナントの鍵でラップする（[Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)） |
| 保持 | 作ってから既定 24 時間。1 時間〜7 日。アップロードも同じ |
| 消す | 期限の後、1 時間ごとのジョブが消す。24 時間以内に終える |
| 大阪へのレプリケーション | しない。短い保持なので、東京が失われたら失う |
| 法的な保全 | [abuse-and-legal.md](abuse-and-legal.md) の規則に従う |

### 4.8 例：請求書の PDF を取り出す

接続の設定 `billing-read`：許可は `portal.example`、ダウンロードは有効、取り出しは `approve`、保持は 24 時間。

| 時刻 | 起きること |
| --- | --- |
| 14:00:00 | MCP で「請求書」を `click`。`downloadWillBegin`：名前は `請求書_2026-11.pdf`、申告の大きさは 1,843,200 バイト |
| 14:00:02 | `completed`。`file-service` が取りに行く |
| 14:00:03 | 実際は 1,843,200 バイト、SHA-256 は `9c1f…`。隔離に置く |
| 14:00:05 | `clean`、種類は PDF。`file:f_7Qk2` が `available`。15 日 14:00:03 まで |
| 14:00:06 | `download_get(f_7Qk2)`。`needs_approval`（`apr_9`） |
| 14:03:00 | 担当の人が承認する。対象は `f_7Qk2` と `9c1f…` |
| 14:03:04 | やり直す。URL が返る。14:08:04 まで |
| 14:03:06 | エージェントが取り出す。`Content-Disposition: attachment` |
| 翌日 14:00:03 | 期限。15:00 のジョブが消す |

14:00:02 にセッションを閉じていれば、VM は 10 秒で消える。1.8 MB は間に合う見込みだが、900 MB なら間に合わず、`lost` になる（ポート 3 を毎秒 200 MB と仮定して 4.5 秒。置く時間を足すと、ぎりぎりである）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `file-service` のタスクが落ちる | 健康の確認 | 途中の取り出しを別のタスクが始めからやり直す。VM が消えていれば `lost` | 自動 |
| `file-scanner` がすべて落ちる | 待ちの長さ | `scanning` のまま待つ。通さない | 戻れば進む。30 分を超えたら警報 |
| 検査の定義が古い | 定義の時刻 | 24 時間を超えたら警報。検査は続ける | 定義の更新 |
| S3 に書けない | 誤り | 3 回やり直し、だめなら `lost` | — |
| 破られた VM が、終わらない中身を返す | 1 件の上限、時間 | 1 件 1 GiB か 60 秒で切り、`rejected` | — |
| 展開すると巨大になる圧縮 | 展開の上限 | `unscannable` | — |
| ホストが落ちる | ハートビート | そのセッションの取り出し中は `lost`。隔離に置いた物は残る | — |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| VM の中の置き場所 | 1 GiB（ダウンロードとアップロードの合計） | ADR-0014 |
| 1 件 | ダウンロード 1 GiB、アップロード 256 MiB | 前者は置き場所の大きさ。後者は仮定 |
| 1 つのセッション | 100 件、合計 5 GiB（取り出して消した分を含む） | 仮定 |
| テナントの保管 | 50 GiB | 仮定。24 時間の保持なので、日ごとの量に当たる |
| 展開 | 深さ 3、10,000 件、合計 2 GiB、30 秒 | 仮定。Dropbox の ADR-0046 の枠に、短い時間を割り当てる |
| 渡す URL | 5 分 | GitHub の ADR-0013 の考え |

置き場所の費用（S1、仮定）：1 日 2 万件 × 5 MB ＝ 100 GB。24 時間の保持なら、いつも約 100〜200 GB で、月に数 USD。費用は、検査の CPU が主になる。

## 7. セキュリティ

- VM が返す名前・大きさ・種類・guid は、どれも申告である。保管場所の名前は、`file-service` が作った番号だけで決める。
- `file-scanner` は、悪い中身を開く部品である。破られても、持っているのはその 1 件だけになるよう、1 件ごとに捨てる。
- 取り出しの URL を持つ人は、5 分間、サインインなしで取り出せる。URL はログに書かない。取り出しは監査に残す。
- **止まらないもの**：許可したサイトの間で、画面の文字としてデータをコピーすること。新しい種類の悪いファイル。
- `legal.file_retention_days` は作らない。保持の上限 7 日は、短い側の値である。L の結論が「残せ」となったら見直す。

## 8. テスト

| ID | 内容 |
| --- | --- |
| DT-FILE-001 | 4.4 節の全行 |
| PROP-FILE-001 | 任意の検査結果・停止・同時のリクエストで、`available` でない中身が返らない |
| PROP-FILE-002 | 3 つの命令に任意の文字列を渡し、VM に渡るパスが、そのセッションに付けたファイルだけになる |
| PROP-FILE-003 | 任意の名前で、無害にした結果が 4.6 節を満たし、2 回かけても変わらない |

- 攻撃（`breakout-suite`）：破られたブラウザの役が、`../`、偽の大きさ、終わらない中身、ほかのセッションの guid を返す。
- 検査のサンプルは、害のない試験用の印（EICAR）を使う。本物の悪いファイルをリポジトリに置かない。
- 障害注入：取り出しの途中でセッションを閉じる。`lost` になり、破棄が 10 秒を守る。
- 照合：毎日、S3 の一覧と台帳を比べる。片方だけにある物が 0。

## 9. Story の候補

E7-S4（ダウンロードとアップロード、検査）は大きいので、次に分けた（[roadmap.md](../roadmap.md) に反映した）。

| Epic | Story | 確認方法 |
| --- | --- | --- |
| E7-S4a | ダウンロードの取り出しと隔離 | 攻撃の行、破棄 10 秒 |
| E7-S4b | `file-scanner` と状態 | DT-FILE-001、PROP-FILE-001 |
| E7-S4c | アップロードの登録と、番号での指定 | PROP-FILE-002・003 |
| E7-S4d | 別のドメインでの受け渡しと、消去 | ヘッダーの試験、照合 |
| E10（追加） | 取り出しとアップロードの承認 | DT-APR-001 のファイルの行 |

フラグ：`release.file-downloads`、`release.file-uploads`。止めるときは `ops.file_delivery_enabled`（渡すことだけを止める）。

## 10. 未解決の問い

- ポート 3 の速さ。CDP と同じ vsock を使うので、大きなファイルが操作を遅らせないか。`microvm-density-poc` で、200 MB の取り出しの間の CDP の遅れを測る。遅れるなら、ポート 3 の速さを絞る。
- 検査の部品に何を使うか（公開のエンジンか、商用か）。Dropbox の ADR-0046 と同じ部品を始めの案とする。

### 未決の問い（intent へ）

- なし（P11 と L7 に含まれる）。

## 11. quality.md・runbooks・data-model への項目

- **README への項目**：部品の表に `file-service`（TypeScript、信頼する。中身は信頼しない）と `file-scanner`（ネットワークなし、信頼しない中身を開く）を追加する。
- **quality.md**：DT-FILE-001、PROP-FILE-001〜003。
- **runbooks**：
  - 「検査の待ちが伸びた」：通すように切り替える手段はない。台数を増やす。
  - 「悪いファイルが見つかった」：テナントへの通知、同じ SHA-256 の取り出しの確認、[abuse-and-legal.md](abuse-and-legal.md) への引き継ぎ。
- **data-model（Aurora）**：
  - `files`（`tenant_id`、`file_id`、`direction`、`source_session_id`、`display_name`、`declared_type`、`detected_type`、`size`、`sha256`、`status`、`scan_reason`、`scanner_version`、`s3_key`、`wrapped_key`、`key_version`、`created_at`、`expires_at`、`deleted_at`）。`display_name` は、消すときに空にする
  - `session_files`（`session_id`、`file_id`、`attached_by`、`attached_at`、`used_at`、`target_host`）
  - `file_deliveries`（`file_id`、`principal`、`approval_id`、`issued_at`、`expires_at`）。監査の行
- **ローカルの状態**：VM の中の `/downloads/<guid>` と `/uploads/<番号>/`。VM と一緒に消える。
