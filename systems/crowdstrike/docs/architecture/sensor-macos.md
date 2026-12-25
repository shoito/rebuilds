# Sensor on macOS: CrowdStrike

macOS の端末で、イベントを受け、起動前に判定し、通信を記録・隔離する層の設計。全体像は [README.md](README.md) にある。OS によらない部分は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) にある。

macOS は Windows と違い、プロセスの起動前に、**センサーの応答を待つ**。だから、この領域の中心は、応答を遅らせないことである。

## 1. 範囲

| 持つもの | 持たないもの（担当する領域） |
| --- | --- |
| ES と Network Extension から `event-contract` への修正 | 規則の形式と評価（`detection-content.md`） |
| AUTH の期限の扱い（DT-MAC-001） | 時間切れの時に通すかの決定（[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の DT-FAIL-001） |
| 通信の隔離の入れ方 | 許可する通信の一覧、解除コード（`response-and-isolation.md`） |
| 権利、許可、MDM の雛形、インストール | 署名と公証の手順（`delivery.md`） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001 | 起動に加わる遅延 p99 10ms、ファイルを開く操作 p99 1ms |
| NFR-003 | センサーが原因の OS の停止 0。端末を固めない |
| NFR-005 | 前の正しい組に 5 分以内に戻る。macOS の本体のロールバックは PoC しだい（[ADR-0020](../decisions/0020-macos-mdm-and-extension-lifecycle.md)） |
| NFR-006 | 端末内の停止 p99 1 秒 |

## 3. 本家の仕様と、OS の仕組み（確認したこと）

出典の「ヘッダー」は、macOS 27 の SDK の `ESClient.h`・`ESMessage.h`・`ESTypes.h` と、`EndpointSecurity(7)` のマニュアル。いずれも 2026-12-23 に確認。

| 項目 | 確認したこと | 出典 |
| --- | --- | --- |
| 本家の macOS のセンサー | macOS に対応する。中の構成は**未検証** | [README.md](README.md) の 1.4 節 |
| 権利 | `com.apple.developer.endpoint-security.client` を Apple に求める | [Apple](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.endpoint-security.client) |
| 許可 | ディスクの全体の読み取りの許可が必要である。なければ接続できない | [es_new_client](https://developer.apple.com/documentation/endpointsecurity/es_new_client%28_:_:%29) |
| 期限 | 過ぎると、センサーが終わらされる・起動し直されることがある。繰り返すと接続を拒否されうる | [deadline](https://developer.apple.com/documentation/endpointsecurity/es_message_t/deadline) |
| 期限を過ぎた時の扱い | 終わらせる（既定）、拒否する、通す。選べるのは macOS 27.0 から | [es_set_deadline_miss_mode](https://developer.apple.com/documentation/endpointsecurity/es_set_deadline_miss_mode%28_:_:%29)、ヘッダー |
| 期限の長さ | 値は文書にない。**未検証** | — |
| 通知の欠落 | イベントに番号が付き、間が空けば、OS が捨てた数が分かる | ヘッダー |
| 応答の記憶 | 覚えさせると、次から AUTH は来ない。NOTIFY は来る。ファイルが変わると消える | ヘッダー |
| 起動の設定、ログオン | NOTIFY の種類がある | ヘッダー |
| 通信の接続 | ES に、IP の通信の種類が見当たらない。内容のフィルターで、新しい接続ごとに判定できる | ヘッダー、[NEFilterDataProvider](https://developer.apple.com/documentation/networkextension/nefilterdataprovider) |
| MDM | 拡張を社員の操作なしに許せる。macOS 15 から、外せない指定ができる | [SystemExtensions](https://developer.apple.com/documentation/devicemanagement/systemextensions) |
| 配布方法 | App Store か、公証 | [System Extensions](https://developer.apple.com/documentation/systemextensions) |

## 4. 部品

拡張を 2 つに分け、監視を別に置く。`sensor`、`sensor-net`、`sensor-guard` は別のプロセスで、1 つが落ちても、ほかは動く。

```mermaid
flowchart TB
    subgraph os["macOS"]
        es["Endpoint Security"]
        ne["Network Extension"]
    end
    subgraph ext1["sensor（System Extension）"]
        auth["es-auth<br/>起動の判定だけ"]
        notify["es-notify<br/>記録だけ"]
        reply["応答の係<br/>100ms の時計"]
        core["核<br/>detect-core"]
    end
    subgraph ext2["sensor-net（System Extension）"]
        flow["宛先の記録と隔離"]
    end
    guard["sensor-guard<br/>LaunchDaemon"]

    es -->|"AUTH_EXEC"| auth
    es -->|"NOTIFY"| notify
    auth --> reply
    auth --> core
    core -->|"判定"| reply
    reply -->|"通す・拒否する"| es
    notify --> core
    ne --> flow
    flow -->|"宛先だけ"| core
    guard -->|"起動の計画"| core
    guard -->|"隔離フラグ"| flow
```

- 拡張を始めるのは OS なので、`sensor-guard` が先に動くとは限らない。`sensor` は、始まった時に `sensor-guard` へ**起動の計画**（どの組を読むか）を聞く。2 秒で応答がなければ、`passive` で動き、再照会する。計画なしに規則を読まない。
- `passive` は、待たせるイベントを購読せず、規則も読まない。OS を待たせる力を持たない動き方である。

## 5. イベントの対応表

| 集める種類（[ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)） | 受けるところ | 待たせるか |
| --- | --- | --- |
| プロセスの起動 | `AUTH_EXEC` と `NOTIFY_EXEC` | 待たせる。S1 でこれだけ |
| プロセスの終了 | `NOTIFY_EXIT` | — |
| 実行できるファイルの作成と変更 | `NOTIFY` のファイルの種類 | — |
| 起動の設定変更 | `NOTIFY` の起動項目の追加と削除 | — |
| ログオン、認証、権限変更 | `NOTIFY` の種類 | — |
| 通信の宛先と量 | `sensor-net` | すぐに通す |
| XProtect の結果 | `NOTIFY` の種類（中の項目は**未検証**） | — |

- 文書を開く・読むイベントは購読しない。
- 種類のある・なしは macOS のバージョンで違う。ない種類は、端末の `source_coverage` に出し、「記録なし」を「何もなかった」と表示しない。

## 6. 期限の扱い（DT-MAC-001）

[ADR-0018](../decisions/0018-macos-auth-events-and-deadline.md) の決め方。`T` は「100ms」と「渡された期限までの時間の半分」の短いほう。障害の行の「通す」は DT-FAIL-001 の結果を呼ぶだけで、この層では決めない。

| 行 | 起きたこと | 応答 | OS に覚えさせるか | 後ですること |
| --- | --- | --- | --- | --- |
| M01 | `T` の前に評価が終わり、当たらない。OS の署名のあるファイル | 通す | 覚えさせる | — |
| M02 | `T` の前に評価が終わり、当たらない。そのほかのファイル | 通す | 覚えさせない | — |
| M03 | `T` の前に評価が終わり、`prevent` に当たる | 拒否する | 覚えさせない | 検知を送る |
| M04 | `T` に達した（ハッシュ計算の途中を含む） | DT-FAIL-001 の F01（通す） | 覚えさせない | 評価を続け、悪ければプロセスを止める |

ハッシュの計算は、大きなファイルで時間がかかる。だから、実行できるファイルが書かれた時（NOTIFY）に先に計算し、起動時は覚えた値を使う。

### 6.1 例：評価が固まった起動

評価の処理が 10 秒固まった場面を追う。渡された期限は、仮に 15 秒と置く（実際の値は未検証）。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant M as macOS
    participant R as 応答の係
    participant E as 評価の係

    U->>M: アプリを開く（0ms）
    M->>R: AUTH_EXEC（期限 15 秒）
    R->>E: 評価を依頼する（1ms）
    Note over E: 10 秒固まる
    R->>R: 100ms に達した
    R->>M: 通す（覚えさせない）
    M-->>U: アプリが開く（約 100ms）
    R->>R: enforcement_skipped（eval_timeout）
    E-->>R: 10 秒後に「悪い」
    R->>M: プロセスを止める
    Note over R: 検知を送る
```

- 社員から見れば、0.1 秒の遅れで開き、10 秒後に閉じる。通知に理由が出る。
- 応答の処理が分かれていなければ、最長 15 秒アプリが開かず、古い macOS ではセンサーが終わらされうる。
- `eval_timeout` が 1 台で 1 時間に 10 回を超えたら、`sensor-guard` に「不調」と伝える。`trial` の間なら、確認に通らない。

## 7. 通信の記録と隔離

`sensor-net` の状態（[ADR-0019](../decisions/0019-macos-network-extension.md)）。

```mermaid
stateDiagram-v2
    [*] --> starting
    starting --> observing : 印は隔離なし
    starting --> isolated : 印は隔離
    observing --> isolated : 印を書き、設定を替えた
    isolated --> observing : 解除を確認し、設定と印を戻した
    observing --> starting : 落ちて再起動
    isolated --> starting : 落ちて再起動
```

- `observing` は、すべての接続にすぐ「通す」と返し、宛先だけを `sensor` に渡す。`sensor` が受け取れない時は捨てて数える。通信を待たせない。
- `isolated` は、許可する通信だけを通す。`sensor-net` が落ちている間の扱いは**未検証**である。
- 隔離の後に、許可する通信が通ることを確認してから「隔離した」と送る。

## 8. 許可とインストール

テナントの MDM が、許可を先に、アプリを後に配る。逆にすると、社員に許可の画面が出る。

```mermaid
sequenceDiagram
    participant A as 情報システム部
    participant D as MDM
    participant P as 端末の macOS
    participant S as sensor
    participant C as クラウド

    A->>D: 雛形の設定とアプリを登録
    D->>P: 1. 許可の設定
    D->>P: 2. アプリ（公証ずみ）
    P->>S: 拡張を始める
    S->>S: 許可を 1 つずつ確認する
    alt すべてある
        S->>C: 登録、protection は full
    else 足りない
        S->>C: 登録、protection は degraded と足りない種類
        C->>A: 一覧に出す
    end
```

| 設定 | 何のため |
| --- | --- |
| System Extension の許可と、外せない指定 | 拡張を始める |
| ディスクの全体の読み取り | ES につなぐ |
| 内容のフィルター | `sensor-net` を動かす |
| バックグラウンドで動く項目の管理 | `sensor-guard` を動かし続ける |

どれが欠けても、足りない種類を付けて `degraded` とし、テナントの一覧に出す。扱いは DT-FAIL-001 の F10 に従う。

- 許可の設定が MDM から外れた端末は、`degraded` としてすぐに画面に出す。
- **更新**：新しい拡張に替わる間、短い記録の切れ目ができる。始まりと終わりを `source_gap` として送る。
- **正規の取り外し**は、署名した命令（[ADR-0009](../decisions/0009-typed-signed-remote-commands.md)）と、テナントの管理者の手順で行う。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 評価が遅い | 自分の時計 | M04 | 自動。続けば不調 |
| 応答の処理も固まった | `sensor-guard` への合図が 30 秒来ない | macOS 27 以上は OS が 1 秒で通す。それより前は、OS か `sensor-guard` が終わらせる | DT-FAIL-002 |
| OS がイベントを捨てた | 番号の間 | 通す（F09）。捨てた数を記録 | 自動 |
| 許可がなくなった | 接続の失敗、許可の種類ごとの確認 | 通す（F10）。`degraded` | MDM で再配布する |
| `sensor-net` が落ちた | `sensor-guard` | 検知と停止は続く | OS が始め直す |
| 新しい macOS で種類が変わった | ベータの macOS での毎週の試験 | ない種類は購読しない | センサーの更新 |

## 10. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 自分の応答期限 | 100ms | [ADR-0006](../decisions/0006-sensor-failure-decision-table.md) |
| OS に渡す期限（macOS 27 以上） | 1 秒 | ADR-0018 |
| 起動の計画を待つ時間 | 2 秒 | 暫定値。PoC で決める |
| 待たせる種類 | 1 つ（`AUTH_EXEC`） | ADR-0018 |

## 11. セキュリティ

- 拡張は、OS の保護と MDM の指定で、外しにくくする。守る対象と、途切れた時の気づき方は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 10 節。
- `sensor`、`sensor-net`、`sensor-guard` の間の通信は、相手の署名とチームの ID を確認してから受ける。
- **守れないこと**：OS のカーネルまで乗っ取った攻撃。センサーが動いていない間の動き。

## 12. テスト

- **表駆動**：DT-MAC-001 の全行 × 3 つの macOS。
- **注入**：評価を 50ms・150ms・10 秒止める。応答の処理を止める。拡張を落とす。
- **量**：大きなソフトのビルドのように、短いプロセスが多い業務で、NFR-001 を測る。
- **許可**：8 節の表の設定を 1 つずつ外す。
- 止める試験は、合成の印を持つ害のない実行ファイルと EICAR の文字列だけで行う。

### 12.1 `mac-platform-poc` で答える問い

PoC は、まだ行っていない。

| # | 問い | 足りない時 |
| --- | --- | --- |
| 1 | ES の権利がもらえるか、何日かかるか | E3 を始めない |
| 2 | `sensor-net` が落ちた時、通信は続くか | ADR-0019 をやめ、通信の記録を外す |
| 3 | 前のバージョンの拡張に、社員の操作なしで戻せるか | ADR-0020 の `passive` までにする |
| 4 | 渡される期限の実際の長さ（3 つの macOS） | 100ms を見直す |
| 5 | 起動に加わる遅延（p99 10ms） | 覚えさせる範囲を広げる |

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E3 | `mac-entitlement-request` | 権利の申請（最初に始める） |
| E3 | `mac-platform-poc` | 12.1 節 |
| E3 | `mac-event-source` | 5 節と `source_coverage` |
| E3 | `mac-auth-and-kill` | DT-MAC-001 と応答の係 |
| E3 | `mac-network-isolation` | `sensor-net` |
| E3 | `mac-installer-and-mdm` | 雛形、許可の確認、`degraded` |
| E3 | `mac-extension-revert` | 前のバージョンへのロールバック |

## 14. 未解決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 | 決める人 |
| --- | --- | --- |
| MDM のない Mac を受けるか | 受けない（ADR-0020） | PM |
| 直近 3 つの macOS を保つか、27 以上に絞るか | 3 つを保つ。2 つ目の防御の有無は説明する | PM |
| 本体のロールバックが自動でできない時、NFR-005 と K3 を macOS でどう測るか | 規則のバンドルのロールバックだけを対象にし、本体は `passive` までの時間で測る | PM、QA |

## 15. quality.md・runbooks・data-model への項目

- **quality.md**：DT-MAC の接頭辞。E3 の合否に「起動を待たせる印がない」「許可の欠落が 5 分以内に出る」。
- **runbooks**：許可の再配布、`degraded` の一覧の見方、新しい macOS の公開前の確認。
- **data-model**：`device_health.protection_level`（`full`・`degraded`・`passive`）、`device_health.missing_permissions`、`device_health.source_coverage`、`source_gaps`（`device_id`、`source`、`started_at`、`ended_at`、`reason`）。
