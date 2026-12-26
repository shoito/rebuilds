# Sensor on Windows: CrowdStrike

Windows 11 の端末で、イベントを受け、止め、通信を隔離し、センサー自身を守る層の設計。全体像は [README.md](README.md) にある。OS によらない部分（起動順番、復旧、障害の決定表、ローカルの保管）は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) にある。

この領域の結論は 3 つ。

- **Windows は、センサーの応答を待たない。** 止めるものは、事前にルールで渡すか、見つけた後に止める（[ADR-0015](../decisions/0015-windows-blocking-without-waiting.md)）。
- **自前のドライバーは 1 つも作らない**（[ADR-0017](../decisions/0017-windows-protected-service-and-membership.md)）。
- **最大の危険は技術ではなく、会員の条件である。** E2 を始める前に確認する（同上）。

## 1. 範囲

| 持つもの | 持たないもの（担当する領域） |
| --- | --- |
| WESP・ETW・イベントログから `event-contract` への修正 | 規則の形式と評価（`detection-content.md`） |
| 止める経路の選び方（DT-WIN-001） | 対応を行うかの決定、上限（`response-and-isolation.md`） |
| WFP での隔離の入れ方と消し方 | 許可する通信の一覧、解除コードの形式（同上） |
| 守られたサービス、会員、署名の条件 | 署名の手順と CI（`delivery.md`） |
| インストールと取り外し | リングと配布（`content-and-sensor-rollout.md`）、端末の登録（`identity-and-device-enrollment.md`） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001 | プロセスの起動に加わる遅延 p99 10ms。事前に渡すルールの評価だけが追加される |
| NFR-003 | センサーが原因の OS の停止 0。ドライバーを持たない |
| NFR-006 | 見つけてから止めるまで p99 1 秒 |
| NFR-008 | 隔離と解除 p95 30 秒。このうち端末の中は 1 秒以内を目安にする |
| ADR-0010 | 「集める」の全種類を、どこから受けるかを決める |

## 3. 本家の仕様と、OS の仕組み（確認したこと）

| 項目 | 確認したこと | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 本家の Windows のセンサー | カーネルで動く部分を持つ（2024 年の障害の説明による）。現在の構成、WESP への移行の時期は**未検証** | [README.md](README.md) の 1.4 節 |
| WESP の対象 | Windows 11 の 25H2（ビルド 26200.9818）と 26H2（26300.9818）から | [WESP の入口](https://learn.microsoft.com/en-us/windows/win32/wesp/windows-endpoint-security-platform-portal) |
| WESP の状態 | ブログは「正式公開」、API の概要は「プレビュー。変わりうる」と書く。食い違うので、**変わる前提**で作る | [ブログ](https://blogs.windows.com/windowsexperience/2026/11/17/windows-security-at-ignite-2026-start-secure-protect-what-matters-prepare-for-ai/)、[API の概要](https://learn.microsoft.com/en-us/windows/win32/wesp/wesp-api-overview) |
| 登録の条件 | 最初のリリースでは MVI の会員だけ。WESP 用の種類の Artifact Signing での署名も必要 | WESP の入口 |
| MVI の条件 | 市販の製品に実時間の防御があること、実績、契約、12 か月以内の第三者の試験の認定など | [MVI の条件](https://learn.microsoft.com/en-us/defender-xdr/virus-initiative-criteria) |
| イベントの種類 | プロセス、スレッド、ファイル、レジストリ、ハンドル、ボリューム、起動時のドライバーなど。通信とログオンは表にない | API の概要 |
| 止め方 | ルールの動作として「ブロック」がある。使えるかはイベントと権限による。通知は非同期 | 同上 |
| 待ち列 | 上限に達すると新しい通知を捨てる。状態の変化を通知する | 同上 |
| 守られたサービス | 守られていないプロセスは、管理者でも、止める・書き込むことができない。更新は、サービスが自分で止まって行う。画面は持てない | [守られたサービス](https://learn.microsoft.com/en-us/windows/win32/services/protecting-anti-malware-services-) |
| WFP のフィルター | 利用者側の API で追加できる。永続のものは消すまで残る。トランザクションで入れ替えられる | [WFP のオブジェクトの管理](https://learn.microsoft.com/en-us/windows/win32/fwp/object-management) |
| ETW の欠落 | 受け手が遅い時などに、イベントが失われることがある | [ETW の概要](https://learn.microsoft.com/en-us/windows/win32/etw/about-event-tracing) |

## 4. 部品

Windows の層は薄くし、判定はすべてコアに置く。図は、イベントが左から入り、止める操作が右へ出る様子を示す。

```mermaid
flowchart LR
    subgraph os["Windows 11"]
        wesp["WESP"]
        etw["ETW と<br/>イベントログ"]
        wfp["WFP"]
    end
    subgraph pro["守られたプロセス"]
        guard["sensor-guard<br/>サービス"]
        src["EventSource<br/>契約の構成に直す"]
        core["核<br/>detect-core"]
        act["win-actions<br/>止める・隔離する"]
    end
    note["通知画面<br/>利用者のプロセス"]

    guard -->|"起動と監視"| core
    wesp -->|"通知"| src
    etw --> src
    src --> core
    core --> act
    act -->|"ルール"| wesp
    act -->|"隔離のフィルター"| wfp
    act -->|"一方向"| note
```

- `sensor-guard` は自動で起動するサービスである。`sensor` は、その子の守られたプロセスとして動く。だから、`sensor` は必ず `trial` の印を確認した後に起動する。
- OS は `sensor-guard` を起動の必須の部品として扱わない（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)）。
- `sensor-guard` の更新の途中だけ、前のものと新しいものの 2 つを、自動で起動するサービスとして登録する（[ADR-0021](../decisions/0021-guard-starts-sensor-with-plan.md)。守られたサービスでこの形が取れるかは**未検証**）。
- 通知画面は、受け取って表示するだけで、センサーに指示を返せない。

## 5. イベントの対応表

[ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) の「集める」の種類をどこから受けるか（[ADR-0014](../decisions/0014-windows-event-sources.md)）。

| 集める種類 | 受けるところ | 状態 |
| --- | --- | --- |
| プロセスの起動と終了、親子 | WESP のプロセスのイベント | 種類があることを確認した。引数、署名状態の項目は**未検証** |
| ファイルのハッシュ | 核で計算し、ファイルが変わるまで覚える | OS から受けられるかは**未検証** |
| 実行できるファイルの作成と変更 | WESP のファイルのイベント | 種類があることを確認した |
| 起動の設定変更 | WESP のレジストリのイベント | 同上 |
| センサーと OS の要のプロセスへの操作 | WESP のハンドルのイベント | 同上。使う範囲は PoC で決める |
| 通信の宛先と量、名前解決 | ETW | 提供元と項目は**未検証** |
| ログオンの成功と失敗、権限変更 | セキュリティのイベントログ（[4624](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4624) など） | ログオンの成功の項目を確認した。監査の設定が必要 |
| OS のウイルス対策の結果 | Microsoft Defender の記録 | 読み方は**未検証** |

- 文書のファイルを開く・読むイベントは、購読しない。量が多く、ADR-0010 で不要である。
- 監査の設定が足りない端末では、ログオンの記録が来ない。センサーは設定を勝手に変えず、足りないことをテナントに通知する。
- WESP のルールの段階で、不要なイベントを落とす。センサーに届く前に減らすほど軽い。

## 6. 止める（DT-WIN-001）

止めると決まった後に、どの経路を使うかの表である。止めるかどうかは決めない。

| 行 | 何に当たったか | WESP のルールで書けるか | 経路 | 止まる時 |
| --- | --- | --- | --- | --- |
| W01 | レピュテーションが `malicious` | 書ける | A：事前に渡す | 動く前 |
| W02 | レピュテーションが `malicious` | 書けない | B：見つけた後に止める | 見つけてから 1 秒以内 |
| W03 | `prevent` の段階の `behavior` の規則 | 1 つのイベントで決まり、書ける | A | 動く前 |
| W04 | `prevent` の段階の `behavior` の規則 | イベントの並びを見る、または書けない | B | 並びがそろってから 1 秒以内 |
| W05 | OS、センサー自身、外す一覧にあるもの | — | 止めない（ADR-0008） | — |

- 上から順ではなく、W05 を先に見る。
- 「書けるか」は、翻訳時に `content-builder` が決め、バンドルに書く。端末で判断しない。
- 経路 A のルールは、センサーがつながっている間だけ効く。センサーが落ちれば OS が消す。
- 端末内の上限（10 分に 20 回。[ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)）は、経路 A にも適用する。経路 A で止めた時も通知を受け、数える。

### 6.1 例：同じバンドルの規則が 2 つの経路で動く

合成の規則 2 つで追う。`T1` は「合成の印のハッシュを持つ実行ファイル」、`T2` は「合成のプロセス P が、60 秒以内に合成のイベント X と Y を起こす」。

```mermaid
sequenceDiagram
    participant U as 利用者のプロセス
    participant W as WESP（OS の側）
    participant S as sensor
    participant G as device-gateway

    Note over S,W: バンドルの読み込みの時に T1 のルールを渡す
    U->>W: T1 の実行ファイルを起動
    W-->>U: ブロック（センサーを待たない）
    W-)S: 止めたという通知
    S->>G: 検知（経路 A）
    U->>W: P を起動、イベント X
    W-)S: 通知
    U->>W: イベント Y（X の 12 秒後）
    W-)S: 通知（10ms 後）
    S->>S: 評価 0.2ms。T2 に当たる
    S->>U: P を止める（Y から 約 50ms 後）
    S->>G: 検知（経路 B）
```

- `T2` では、X と Y は起きた後である。止められるのは、その先の動きだけである。図の 10ms と 50ms は見込みで、PoC で測る。

## 7. 通信の隔離

[ADR-0016](../decisions/0016-windows-isolation-filters.md) の順番。印を先に書き、フィルターを後に入れる。

```mermaid
stateDiagram-v2
    [*] --> open
    open --> isolating : 隔離の命令を確認し、印を書いた
    isolating --> isolated : トランザクションの確定
    isolating --> open : 入れられない。印を消して失敗を通知する
    isolated --> releasing : 解除の命令か解除コード
    releasing --> open : フィルターを消し、印を消した
    isolated --> isolated : 再起動、safe_mode
```

- 途中で電源が切れたら、次の起動で、印の示す側に合わせる。`isolating` なら入れ直し、`releasing` なら消し直す。
- 隔離の結果は、許可する通信が通ることを確認してから「隔離した」と送る。通らなければ、自分で戻して失敗を送る。クラウドから解けない隔離を残さない。
- 隔離は、すでに張られた接続にも適用したい。WFP での効き方は**未検証**で、PoC で確認する。

## 8. インストールと取り外し

| 段階 | すること | 失敗したら |
| --- | --- | --- |
| 1 | OS のビルド、TPM、空き容量 1 GB を確認する | 入れずに理由コードで終わる |
| 2 | ファイルを置き、署名を検証する | 消して終わる |
| 3 | WESP に登録する（インストール時の 1 回だけ） | 戻して終わる |
| 4 | `sensor-guard` を、守られたサービスとして登録し、起動する | 登録を消し、戻して終わる |
| 5 | 端末の登録（[ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)） | 見つけるだけで動き、登録を試し続ける |

- 配るのは、テナントの MDM。再起動を求めずに済むかは**未検証**。
- 更新は、守られたサービスが自分で止まり、入れ替え、起動し直す。順番は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) にある。
- **取り外し**は、署名した命令（[ADR-0009](../decisions/0009-typed-signed-remote-commands.md) の「センサーを外す」）を受けた時に行う。ルール、待ち列、フィルター、サービス、登録、ローカルの保管をすべて消し、`uninstalled` を送る。

## 9. 障害のときの振る舞い

F09・F10 は、[sensor-core-and-resilience.md](sensor-core-and-resilience.md) の DT-FAIL-001 の行。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| WESP の待ち列があふれた | OS からの状態の通知 | 通す（F09）。捨てた範囲を記録する | 待ち列が下がれば自動 |
| WESP につながれない | 接続の失敗 | 通す（F10）。ほかの経路の記録は続ける。至急の通知 | 1 分ごとに試す |
| ETW の記録が止まる・欠ける | 失われた数の統計、10 分の無音 | 判定は続ける。欠落を記録する | セッションを作り直す |
| OS の更新で項目が変わった | 項目の型の確認 | その種類だけを捨てて数える。落ちない | センサーの更新 |
| WFP に入れられない | トランザクションの失敗 | 隔離の失敗を送る。人に渡す | 3 回まで試す |
| 他社の製品と奪い合う | 重大度の計測、隔離の確認失敗 | 顧客に組み合わせを通知する | 試験した一覧で案内 |

## 10. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| WESP の待ち列 | 32 MiB | ADR-0014 |
| 経路 A のルール | 1 台 2,000 個 | 暫定値。遅れと一緒に PoC で決める |
| 対象の OS | WESP のあるビルドだけ | P2。24H2 以前は受けない |

## 11. セキュリティ

- センサーとその設定を、守られたプロセスと、OS の権限で守る。守る対象と、記録が途切れた時の気づき方は [sensor-core-and-resilience.md](sensor-core-and-resilience.md) の 10 節にまとめた。
- イベントログや ETW から来た文字列も、信用しない入力である。長さの上限で切り、マスクしてから使う。
- **守れないこと**：OS のカーネルまで乗っ取った攻撃。センサーがまだ動いていない間の動きは、記録が薄い。

## 12. テスト

- **表駆動**：DT-WIN-001 の全行。
- **差し替え**：`EventSource` と `win-actions` をモデルに替え、OS なしでコアを通す。
- **実機**：対象の 2 つのバージョン × 機種。センサーの停止、待ち列のあふれ、OS の更新後の項目の確認。
- **隔離**：7 節のすべての遷移の途中で電源を切る。
- **止める試験**は、合成の印を持つ害のない実行ファイルと EICAR の文字列だけで行う。

### 12.1 `win-platform-poc` で答える問い

PoC は、まだ行っていない。

| # | 問い | 足りない時 |
| --- | --- | --- |
| 1 | 会員の条件と、会員になる前の試験の方法（ADR-0017 の 3 つの問い） | macOS を先に出し、Windows は待つ（P9）。ドライバーは作らない |
| 2 | 5 節の表の「未検証」の項目がそろうか | 種類を減らす。ADR-0010 の表と、顧客への説明を直す |
| 3 | プロセスの起動を止められるか。ルールで何を書けるか | 経路 B だけにする |
| 4 | 起動の遅れ（p99 10ms）と、経路 B の時間（p99 1 秒） | ルールの数を減らす |
| 5 | ELAM なしで守られたサービスになれるか | ADR-0002 の ELAM の案に戻る |
| 6 | センサーが落ちた時に、止めるルールが消えるか | ADR-0015 を見直す |

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E2 | `mvi-and-signing-readiness` | 会員と署名の 3 つの問いの回答（最初に始める） |
| E2 | `win-platform-poc` | 12.1 節 |
| E2 | `win-event-source` | WESP、ETW、イベントログと、契約の形への修正 |
| E2 | `win-auth-and-kill` | DT-WIN-001 の 2 つの経路 |
| E2 | `win-network-isolation` | 7 節 |
| E2 | `win-protected-service` | 守られたサービスと、子プロセス |
| E2 | `win-installer` | 8 節 |

## 14. 未解決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 | 決める人 |
| --- | --- | --- |
| MVI の会員になれない・遅れる時、S1 の Windows をどうするか | macOS を先に出し、Windows は条件がそろうまで待つ。ドライバーは作らない | PM |
| 対象を 25H2 の 2026 年 10 月の更新より後に限ってよいか（P2 の具体化） | 限る。最初の顧客に、対象のビルドの割合を聞く | PM |
| Windows で `strict` を選べない間、どう説明するか | 選べない理由を画面に出す。時期は `win-platform-poc` の後に書く | PM |

## 15. quality.md・runbooks・data-model への項目

- **quality.md**：DT-WIN の接頭辞。E2 の合否に「会員の回答の記録」「成果物にドライバー 0」。
- **runbooks**：センサーが起動できない、隔離中の端末の戻し方。
- **data-model**：`device_health.os_build`、`device_health.sensor_protected`（守られたサービスで動いているか）、`device_health.audit_policy_gap`、隔離の状態は [response-and-isolation.md](response-and-isolation.md) の `device_isolation` を使う。
