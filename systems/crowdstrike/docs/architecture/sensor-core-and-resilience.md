# Sensor core and resilience: CrowdStrike

センサーの OS によらない部分。プロセスの構成、悪い更新からの自力の復旧、障害時の決定表、リソースの上限、ローカルの保管、改ざんへの備えの設計。全体像は [README.md](README.md) にある。OS ごとの層は [sensor-windows.md](sensor-windows.md) と [sensor-macos.md](sensor-macos.md) にある。

この領域は、題材の問い「**セキュリティツールが、自分では業務を止めないようにできるか**」に、端末側から答える。約束は 3 つ。

1. 新しいものを読む前に、必ず「今から読んでよいか」とクラウドに聞き、「これから試す」とディスクに書く。
2. センサーが困った時は、決定表に従い、端末の操作を通す。
3. どんな順番で落ちても、有限の回数で、決まった状態のどれかに着く。

## 1. 範囲

| 持つもの | 持たないもの（担当する領域） |
| --- | --- |
| `sensor-guard`、復旧の記録、状態遷移（DT-FAIL-002） | リング、席、正常稼働の報告の集計（`content-and-sensor-rollout.md`） |
| 障害の決定表（DT-FAIL-001）と `sensor-failure` | 対応の決定表（[response-and-isolation.md](response-and-isolation.md)） |
| リソースの段（DT-FAIL-003）、ローカルの保管、番号付け、`redact` を呼ぶ場所 | 受け口、重複排除、マスキングの規則の正本（[telemetry-pipeline-and-search.md](telemetry-pipeline-and-search.md)） |
| センサー自身の保護と、途切れを伝える信号 | 途切れの分け方と通知（[observability.md](observability.md)） |
| — | バンドルの形式と検証（[detection-content.md](detection-content.md)） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-002 | CPU の平均 1%、メモリ 200 MB、送信 1 日 5 MB。超えた時に減らす順番を持つ |
| NFR-003 | OS の停止 0。センサーの異常終了 1 万台・日あたり 1 件以下 |
| NFR-005 | 悪い更新を受けた端末の 99.9% が、起動から 5 分以内に人の手なしで戻る |
| NFR-010 | 送った数と保管した数の差 0.1% 以下。捨てたら数を残す |

intent の守るべき振る舞いのうち、「センサーが間に合わない・落ちた時の振る舞いは、決定表だけが決める」を持つ。

## 3. 本家の仕様（確認したこと）

| 項目 | 確認したこと | 出典（確認日 2026-12-23） |
| --- | --- | --- |
| 本家の自力の復旧、ローカルの保管、`safe_mode` に当たるもの | 公開ページで確認できなかった | **未検証** |
| 2024 年 7 月の障害の復旧 | 更新は 78 分で取り消された。止まった端末は、それだけでは戻らないものがあった | 前半は [intent.md](../intent.md) の出典。後半の台数と手順は**未検証** |
| Windows の Quick Machine Recovery | 起動を繰り返し失敗した端末を OS が復旧の環境から直す。最善の努力。組織が管理する端末では、クラウドでの修復が既定で切り | [Microsoft](https://learn.microsoft.com/en-us/windows/configuration/quick-machine-recovery/) |
| Windows の停止の記録 | イベント 41 で、OS の停止か電源断かを推定できるが、書かれないことがある | [Microsoft](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/event-id-41-restart) |
| Windows のサービスの再起動 | サービスが落ちた時の動作を回数ごとに決められる | [SERVICE_FAILURE_ACTIONS](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/ns-winsvc-service_failure_actionsw) |
| ディスクまで流すこと | Windows は `FlushFileBuffers`。macOS は `fcntl` の `F_FULLFSYNC` で、機器の中の一時的な記憶まで流すよう求める | [Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers)、macOS の `fcntl(2)` のマニュアル |

## 4. プロセスの構成

壊れやすいものと、復旧を決めるものを分ける（[ADR-0021](../decisions/0021-guard-starts-sensor-with-plan.md)）。図は、起動の計画が左から右へ渡り、合図が戻る様子を示す。

```mermaid
flowchart LR
    osx["OS のサービスの管理"]
    guard["sensor-guard<br/>復旧の記録・組の確かめ<br/>リソースの監視"]
    rec[("復旧の記録<br/>2 つの面")]
    slots[("組の保存先<br/>trial と<br/>last_known_good")]
    subgraph s["sensor"]
        host["OS の層"]
        core["核<br/>content-interp・detect-core<br/>sensor-failure"]
        spool[("ローカルの保管")]
        up["送信と命令の確かめ"]
    end
    cloud["device-gateway"]

    osx --> guard
    guard --> rec
    guard --> slots
    guard -->|"起動の計画"| host
    host -->|"5 秒ごとの合図"| guard
    host --> core
    core --> spool
    spool --> up
    up --> cloud
```

| `sensor-guard` が持つ | 持たない |
| --- | --- |
| どの組を読むか、`sensor` の起動と停止 | 規則の解釈、イベントの処理 |
| 組の署名とハッシュの確認 | クラウドとの通信（`sensor` に依頼する） |
| リソースと合図の監視 | 命令の確認 |

- **センサーが OS に「待て」と言えるのは、起動の計画を受け取った後だけ**である。
- `sensor-guard` は自分の更新の間も壊れうる。その時は、前の `sensor-guard` が戻す。OS が新しいものを直接起動して 10 分動くまで、前のものの登録を残す（[ADR-0021](../decisions/0021-guard-starts-sensor-with-plan.md)）。`sensor` と `sensor-guard` を同時に更新しない。

## 5. 自力の復旧

### 5.1 組と、復旧の記録

**組**は「センサー本体 1 つ ＋ バンドル 3 つ（`hash`・`behavior`・`exclusion`）」である。一度に変えるのは、そのうち 1 つだけ（[ADR-0022](../decisions/0022-recovery-state-record.md)）。センサーを替えると現在のバンドルを読めなくなる時だけは、そのセンサーが読めるバンドルも一緒に替え、センサー 1 つの変更として数える（選び方は [content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.1 節）。

```
RecoveryRecord {
  generation: u64,                    // +1 on every write
  mode: trial | last_known_good | safe_mode,
  lkg: SetId,
  trial: Option<{ set: SetId, changed: ArtifactId, attempts: 1 | 2 }>,  // kept while waiting to ask again
  refused: [ArtifactId],              // never loaded again
  short_runs: 0 | 1 | 2 | 3,          // runs of lkg in a row that ended before 10 minutes
  clean_stop: bool,                   // cleared at every start, before anything is loaded
  checksum,
}
```

- 面は `A` と `B` の 2 つ。古いほうに書き、ディスクまで流してから次に進む。書いている途中で切れても、もう片方が残る。
- `refused` は 200 件まで持つ。あふれたら、配布の終わった古い ID から消す。
- `clean_stop` は、起動するたびに読んだらすぐ消す。消した記録を流し終えるまで、何も読み込まない。残しておくと、その後の落ち方が、すべて「正常な終わり」に見える。
- `short_runs` は、`last_known_good` の組が 10 分動く前に落ちた回数を、続いた分だけ数える。10 分動いたら 0 に戻す。正常な終わりは数えない。

### 5.2 状態遷移（DT-FAIL-002）

表が正本で、図は要約である。

- 「失敗」は、確認が終わる前の、センサーの異常終了、30 秒の固まり、リソースの上限での再起動、OS の停止、電源断のどれか。**15 分動いても `apply_healthy` に応答がない時**も、失敗である。正常な電源切りと、計画した再起動は失敗ではない。
- 「前の組」は、`last_known_good` の組である。それがまだない時と、`safe_mode` から試した時（`short_runs` が 3 のまま）は、`safe_mode` を指し、次の状態も `safe_mode` になる。
- 「落ちた」は、OS の停止と電源断を含む。
- インストールパッケージに入れた最初の組だけは、`apply_intent` で聞かず、`apply_healthy` の応答も待たない。端末の登録がまだで、戻る組もないからである。

| 行 | 現在の状態 | イベント | すること（書いてから動く） | 次の状態 |
| --- | --- | --- | --- | --- |
| S01 | `last_known_good` | 新しい組が確認に通り、`refused` になく、`apply_intent` に「よい」と応答が来た | `attempts=1`（同じ組の再照会なら、残した回数）を書く → 流す → 応答から 1 分以内に読み込む。過ぎたら再照会する | `trial` |
| S02 | どれでも | 新しい組が確認に通らない、または `refused` にある | 読まずに捨て、理由を送る | 変わらない |
| S03 | `trial` | 10 分動き、不調がなく、`apply_healthy` に応答が来た | `lkg` を現在の組にし、`trial` を消し、`short_runs` を 0 に戻す。戻しなら `reverted` を送る | `last_known_good` |
| S04 | `trial`（`attempts=1`） | 失敗 | `attempts=2` を書く → 流す → 前の組を読む。まだ送っていない `apply_healthy` は捨てる。つながったら、理由を付けて再照会する | `last_known_good`（`trial` は残す） |
| S05 | `trial`（`attempts=2`） | 失敗 | `refused` に足し、`trial` を消す → 流す → 前の組を読む。`apply_healthy` は捨て、`trial_failed` を送る（最後の失敗が「応答がない」なら `trial_unanswered`） | `last_known_good` |
| S06 | `trial` | 正常な終わりの後の起動 | 回数は変えず、前の組を読む。再照会、10 分は最初から | `last_known_good`（`trial` は残す） |
| S07 | `trial` | 署名したロールバックの指示 | `trial` を消す（`refused` には足さない）→ 流す → 前の組を読む。その後、ロールバックを S01 で適用する。`reverted` は、ロールバックが S03 を通るまで送らない | `last_known_good` |
| S08 | `trial` | もう 1 つの新しい組が届いた。ロールバックを試している間の、別のロールバックも同じ | 待たせる。最も新しい 1 つだけを覚える | `trial` |
| S09 | `last_known_good` | 落ちた。10 分動く前に落ちたのは、続けて 2 回目まで | `short_runs` を書く → 流す → 5 秒、10 秒と間を空けて起動し直す | `last_known_good` |
| S10 | `last_known_good` | 10 分動く前に落ちたのが、続けて 3 回目 | `safe_mode` を書く → 流す → 規則なしで起動。至急の通知 | `safe_mode` |
| S11 | `safe_mode` | `refused` でない新しい組が届き、「よい」と応答が来た | S01 と同じ | `trial` |
| S12 | `safe_mode` | 6 時間たった | `short_runs` を 2 にし、`last_known_good` の組を 1 回試す | `last_known_good` |
| S13 | まだ一度も正しく動いていない（最初のインストール） | `trial` が 2 回失敗 | `refused` に足す | `safe_mode` |
| S14 | どれでも | 記録の 2 つの面がどちらも読めない | 新しい記録を作る | `safe_mode` |
| S15 | `last_known_good`・`safe_mode` | `apply_intent` の応答が「止まっている」 | 届いた組を捨て、残した `trial` も消す。`refused` には足さない | 変わらない |

```mermaid
stateDiagram-v2
    state "trial（1 回目）" as t1
    state "前の組で動き、再照会する" as ask
    state "trial（2 回目）" as t2
    [*] --> t1 : 最初の組
    last_known_good --> t1 : よい、の応答。印を書いてから
    t1 --> last_known_good : 10 分動き、応答が来た
    t1 --> ask : 失敗
    ask --> t2 : よい、の応答。印を書いてから
    ask --> last_known_good : 止まっている、の応答。捨てる
    t2 --> last_known_good : 10 分動き、応答が来た
    t2 --> last_known_good : 失敗。refused にして戻す
    t2 --> safe_mode : 戻る組がない
    last_known_good --> safe_mode : 10 分動く前に、続けて 3 回落ちた
    safe_mode --> t1 : 新しい組
    safe_mode --> last_known_good : 6 時間後に 1 回だけ
```

- **試す組は、どの読み込みの前にも聞く。** 席をもらったことや、ディスクに残った印だけでは読み込まない。電源を切っていた間に公開が止まると、起きた端末が、止めた中身を読んでしまうからである。応答は端末のメモリにだけ置き、1 分で切れる。眠っていた時間も数え、起動し直したら再照会する。応答がないか「後で」なら、現在の組で動き続け、つながるたびに聞く。応答の決まりは [content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.2 節にある。
- **`last_known_good` は聞かずに読む。** 起動のたびに聞くと、つながらない端末の保護が遅れるからである。そのため、「正しい組」にした後で電源を切り、その間に公開が止まると、次の起動では、止めた中身で動く。つながった時に、ロールバックの案内で戻る。
- **応答が来るまで、前の組を手放さない。** 更新で通信を切られた端末は、自分では元気に見える。そのまま「正しい組」にすると、直す手段が届かない。クラウド側の障害でも、同じように前の組に戻り、直ってから再照会する。
- **必ず着く理由**：1 つの組は 2 回までしか失敗できず、その後は `refused` で二度と読まれない。`last_known_good` は、10 分動く前に続けて 3 回落ちれば `safe_mode` になる。だから、新しい組が 1 つ届いた後の、立て続けの失敗は、多くて 5 回で終わる。
- `last_known_good` が何時間か後に落ち始めた時（時刻や特別な入力で起きる誤り）は、S09・S10 で受ける。端末は、さらに前の組を持たない。配布側のロールバックに頼る。10 分より長く動いてから落ちるのを繰り返す時も、同じである。
- **同時に試せるのは 1 つなので、公開が重なると、端末側で待ちが出る。** 1 つにつき 10 分である。

### 5.3 `safe_mode` で動くもの

| 動く | 動かない |
| --- | --- |
| 起動とプロセスの起動記録（待たせない種類だけ） | 規則の評価、検知 |
| ハートビート、クラウドへの接続、新しい組の受け取り | プロセスの停止、ファイルの隔離 |
| 現在の隔離の維持、解除の命令と解除コード | ほかの命令 |

- `safe_mode` は故障ではなく、**保護が弱まった端末**として扱う。理由によらず、テナントと Ops に通知する。
- `safe_mode` でも落ちるなら、再起動を 1 時間に 1 回に減らす。OS と社員の業務を優先する。

### 5.4 例：読み込みの途中で電源が切れる

端末 `D-0412`（R2 の 1 台）。現在の組は `C-1180`。新しい `behavior` のバンドル `C-1181` を適用する途中で、バッテリーが切れる。

```mermaid
sequenceDiagram
    participant R as rollout-service
    participant S as sensor
    participant G as sensor-guard
    participant K as ディスク（記録）

    R-->>S: C-1181 の案内と席
    S->>G: 受け取った C-1181 を渡す
    G->>G: 署名とハッシュを確認する
    S->>R: 09:12:00 apply_intent（今から読んでよいか）
    R-->>S: よい
    G->>K: 09:12:01 世代 118（trial、attempts=1）。流し終える
    G->>S: 09:12:02 C-1181 を読む計画
    Note over S: 09:12:03 32 MiB のうち 20 MiB を読んだ所で電源断
    Note over R: 09:27:00 apply_healthy が来ない。無応答に数える
    Note over G: 10:05:00 電源が入り、OS が起動する
    G->>K: 10:05:40 読む。世代 118、trial、正常な終わりの印なし
    G->>K: 世代 119（attempts=2、動かすのは last_known_good）。流し終える
    G->>S: C-1180 を読む計画
    S->>R: 10:05:50 apply_intent（2 回目。前の回は途中で切れた）
    R-->>S: よい
    G->>K: 世代 120（trial、attempts=2）。流し終える
    G->>S: 10:05:52 C-1181 を読む計画（2 回目）
    S->>R: 10:15:53 apply_healthy
    R-->>S: 受け取った
    G->>K: 世代 121（last_known_good は C-1181）
```

バンドルは悪くなかったので、2 回目で通る。もし 9:30 に公開が止まっていれば、10:05:50 の応答は「止まっている」になり、`C-1181` は読まれない（S15）。同じ端末で、切れる時点と原因を変えると、次のようになる。

| 切れた時点、または原因 | 次の起動で読める記録 | 結果 |
| --- | --- | --- |
| 世代 118 を書く前 | 世代 117（`last_known_good`、`C-1180`） | `C-1180` で動き、`C-1181` の案内を受け直す |
| 世代 118 を書いている途中 | 書きかけの面はチェックサムが合わない。もう片方の世代 117 を使う | 同上 |
| 世代 118 の後、読み込みの前か途中 | 世代 118 | `C-1180` で動きながら再照会し、2 回目を試す（上の図） |
| 確認の 7 分目に、社員が普通に電源を切る | 世代 119（`clean_stop`、`attempts` は 1 のまま） | 回数を増やさず、`C-1180` で動きながら再照会し、10 分を最初から |
| `C-1181` が悪く、読むたびに落ちる | 1 回目の失敗 → `attempts=2` → 再照会 → 2 回目の失敗 | 2 回目の失敗から 1 分以内に `C-1180` で動く。`C-1181` は `refused` |
| 世代 121 を書いている途中 | 世代 120（`trial`、`attempts=2`） | **正しい `C-1181` も `refused` になり、`C-1180` に戻る** |

- 最後の行は、引き受けた誤りである（ADR-0022）。保護は続き、次の公開で新しくなる。
- 悪いバンドルの行の時間：1 回目の失敗 → 5 秒待つ → `C-1180` で動き、再照会する → 2 回目の失敗 → 10 秒待つ → `C-1180`。OS ごと止まる誤りなら、これに起動 2 回分の時間が足される。NFR-005 の 5 分は、最後の起動から数える。
- 09:27 の無応答は、比較用の組にも同じ率で出るので、配布の判定では差し引かれる（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)）。

## 6. 障害の決定表（DT-FAIL-001）

この表が正本である。F01〜F08 は [ADR-0006](../decisions/0006-sensor-failure-decision-table.md) の 1〜8 行目で、値を変えていない。F09〜F12 は [ADR-0023](../decisions/0023-resource-limits-spool-and-failure-rows.md) で追加した。

| 行 | 起きたこと | 操作 | 既定 | `strict` の端末グループ | 理由コード |
| --- | --- | --- | --- | --- | --- |
| F01 | 評価が 100ms を超えた | プロセスの起動 | 通し、後から調べて悪ければ止める | 同じ | `eval_timeout` |
| F02 | 評価が 100ms を超えた | ファイルの操作 | 通す | 同じ | `eval_timeout` |
| F03 | センサーが落ちて再起動の途中 | すべて | 通す | 同じ | `sensor_restarting` |
| F04 | 規則のバンドルが読めない | すべて | 前の正しい規則で判定 | 同じ | なし（判定した） |
| F05 | `safe_mode` | すべて | 通す | 通し、テナントに至急の通知 | `safe_mode` |
| F06 | クラウドに届かない | すべて | 端末内の規則で判定 | 同じ | なし（判定した） |
| F07 | レピュテーションの一覧に載っていない | プロセスの起動 | 通し、後で問い合わせる | 初めて見る署名なしのものだけ止める | `reputation_unknown`（通した時だけ） |
| F08 | ローカルの記録があふれた | すべて | 通す。大事でない種類から捨て、数を残す | 同じ | なし（`events_dropped` に数える） |
| F09 | OS の待ち列があふれ、イベントを受け取れなかった | すべて | 通す。捨てた数を残す | 同じ | `os_queue_overflow` |
| F10 | OS の仕組みにつながれない（許可や登録がない） | すべて | 通す。`degraded` と通知する | 通し、テナントに至急の通知 | `os_source_unavailable` |
| F11 | センサーがリソースの上限を超え、起動し直す | すべて | 通す | 同じ | `resource_limit` |
| F12 | 1 つの規則が評価の予算を超えた（[ADR-0003](../decisions/0003-detection-content-as-typed-data.md)） | すべて | その規則は当たらないとし、残りの規則で判定 | 同じ | `rule_budget_exceeded` |

**OS ごとの当てはめ**：

| 行 | Windows | macOS |
| --- | --- | --- |
| F01 | OS は待っていない。操作はもう済んでいるので、後から調べて止める所だけが効く（[ADR-0015](../decisions/0015-windows-blocking-without-waiting.md)） | 100ms で応答をする（[ADR-0018](../decisions/0018-macos-auth-events-and-deadline.md)） |
| F02 | 同上 | S1 では待たせるファイルの種類がなく、起きない。追加した時のための行 |
| F03 | 止めるルールを OS が消す | 購読がなくなり、OS は聞かずに進む |
| F07 の `strict` | 選べない（PoC で確認するまで） | 選べる |

### 6.1 `sensor-failure` の crate

```
decide_on_failure(cause: FailureCause, op: OperationKind, group: GroupMode) -> Outcome
Outcome = AllowAndRecheck(Skip) | Allow(Skip) | JudgeWith(LastGoodRules | LocalRules | RemainingRules)
        | BlockIfUnsignedAndFirstSeen
```

- 入出力を持たない純粋な関数で、列挙は閉じている。行を追加するには、QA とテックリードの承認が必要である。
- `Allow` は理由コードなしに作れない。型で止める。
- 同時に起きた時の優先：F05 → F10 → F11 → F03 → F01 の順に、先に当たった行を使う。結果はどれも通すので、違うのは理由コードだけである。
- **隔離は、この表の対象ではない。** 隔離は決まった状態なので、センサーが落ちても続く（[ADR-0016](../decisions/0016-windows-isolation-filters.md)、[ADR-0047](../decisions/0047-isolation-as-desired-state-with-generation.md)）。

### 6.2 通したことの記録

- `enforcement_skipped` は、理由コード、操作の種類、数、始まりと終わりを持つ。F01 は 1 件ずつ、F03・F05・F09・F10・F11 は区間で書く。落ちている間は 1 件ずつ数えられないためである。
- 区間の始まりは、最後の合図の時刻にする。短く表示しない。
- 数はハートビートに載せる。1 台での急な増えは管理画面に、広い急な増えは Ops に通知する。

## 7. リソースの上限（DT-FAIL-003）

[ADR-0023](../decisions/0023-resource-limits-spool-and-failure-rows.md)。`sensor-guard` が 10 秒ごとに測る。複数に当たったら、重いほうの段階を使う。

| 段階 | 入る条件 | 減らすもの | 残すもの |
| --- | --- | --- | --- |
| `normal` | どれにも当たらない | なし | すべて |
| `reduced` | CPU の 1 分の平均が 5% 超、またはメモリ 200 MB 超 | 後からの調査を 1 つずつに。記録の圧縮と、普通の記録の送信を遅らせる | 判定、停止、検知の送信、記録 |
| `minimal` | CPU の 1 分の平均が 10% 超、または端末の空き容量 1 GB 未満 | 上に加え、ファイルと通信の記録を数だけにまとめる | 判定、停止、検知の送信、プロセスの記録 |
| 起動し直す | メモリ 300 MB 超 | F11。`trial` の間なら失敗に数える | — |

- 1 つ下の段に戻るのは、条件を外れて 5 分続いた時。行ったり来たりを防ぐ。
- **バッテリーで動く端末**では、後からの調査と圧縮を、電源につながるまで待つ。判定は変えない。
- 段階と、その時間はハートビートに載せる。`minimal` で減らした記録も `events_dropped` に数える。

## 8. ローカルの保管

| 段階 | 種類 | 送る順 | 消す順 |
| --- | --- | --- | --- |
| P1 | 検知 | 1（すぐ） | 最後。50 MB を専用に残す |
| P2 | 停止と命令の記録 | 2 | 4 |
| P3 | プロセス、ログオン | 3 | 3 |
| P4 | 通信 | 4 | 2 |
| P5 | ファイル、起動の設定 | 5 | 1（最初） |

- **番号**：`(device_id, stream_id, seq)`。検知と普通の記録は別の流れにする。番号は、マスクした後、保管に書く時に付ける（[ADR-0037](../decisions/0037-record-numbering-dedup-and-reconciliation.md)）。
- **消してよいもの**：クラウドが `stored_through` で返した番号まで。あふれる時は、`accepted` のものを先に消し、次に表の順で消す。捨てた範囲と理由を `stream_manifest` に書く。
- **マスクしてから書く。** マスクする前の値を、ディスクにも記録にも残さない（[ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md)）。
- **暗号化**：保管は、端末の OS が守る鍵で暗号化する。端末の外へ持ち出したファイルは読めない。
- **壊れ**：4 MiB の区切りごとにチェックサムを持つ。電源断で最後の区切りが壊れたら、読める所までを使い、残りを捨てた範囲として書く。すべて読めなければ、作り直して新しい `stream_id` にする。

### 8.1 例：20 時間つながらない端末

1 日 2 万件、1 件 500 バイトとする。20 時間なら、多くて 2 万件、10 MB ほどで、500 MB の上限の 2% である。つながった後は、P1 を先に送り、残りは受け口が許した速さで送る（[ADR-0068](../decisions/0068-fixed-peak-capacity-and-admission.md)）。毎秒 200 件は 1 台の上限で、許可がいつもこの値になるわけではない。毎秒 20 件を許されたなら、2 万件は約 17 分で終わる。再接続は 0〜10 分に散らす。

500 MB に先に達するのは、平常時の 16 倍を超える量が 72 時間続いた時である（10 MB × 3 日 ＝ 30 MB）。だから、**あふれは、ふつうは記録の異常の印**であり、そのものを通知する。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 新しい組で落ちる・固まる | `sensor-guard` | S04、S05 | 自動。`trial_failed` が 2 台で配布が止まる |
| 新しい組で、OS が止まる | 起動後の記録 | 同上 | 自動。OS が起動できることが前提 |
| 新しい組で、クラウドに届かなくなる。または、クラウド側が答えない | `apply_healthy` に 15 分応答がない | 同上。前の組に戻り、つながったら再照会する | 自動 |
| OS の起動そのものができない | クラウドの無応答 | 端末側では何もできない | OS の復旧の仕組みと、人の手順（[bad-update-on-endpoints.md](../runbooks/bad-update-on-endpoints.md)） |
| `sensor-guard` が落ちる | OS のサービスの管理 | `sensor` は動き続ける | OS が起動し直す |
| ディスクに書けない | 書き込みの失敗 | 新しい組を試さない。現在の組で判定を続ける。記録はメモリに 10 MB まで | 書けるようになれば自動 |
| 端末の時計が大きくずれた | クラウドの時刻との差 | 判定は続ける。記録に差を書く。命令の期限の扱いは [response-and-isolation.md](response-and-isolation.md) | 時計が直れば自動 |

## 10. 改ざんへの備え

[ADR-0024](../decisions/0024-self-protection-and-silence-signals.md)。ここには、何を守り、途切れにどう気づくかだけを書く。守り方の細部としきい値は、公開文書に書かない（[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)）。

**守るもの**：

| 対象 | 使う仕組み |
| --- | --- |
| `sensor-guard` と `sensor` のプロセス | OS の守られたサービス（Windows）、System Extension と MDM の指定（macOS） |
| 本体、バンドル、復旧の記録、隔離フラグ、ローカルの保管 | OS の権限。読み込む前の署名かチェックサムの確認 |
| 端末の鍵 | TPM か Secure Enclave の中から出さない（[ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)） |
| 設定と除外 | 署名付きのバンドルだけを受ける。端末側で変えられる設定を作らない |
| 取り外し | 署名した命令を求める |

**途切れに気づく信号**：

| 信号 | 端末が送るもの | クラウドが見るもの |
| --- | --- | --- |
| 生きているか | `sensor_heartbeat`（5 分ごと）、`going_offline` | 予告のない無応答。広がり |
| 記録が欠けていないか | `seq`、`stream_manifest` | 番号の間、申告との差 |
| 保護が弱まっていないか | 状態（`safe_mode`、`passive`、`degraded`、リソースの段階）、`enforcement_skipped` | 急な変化、同じ端末での重い検知との重なり |
| 中身が正しいか | 組の ID、起動した時の本体のハッシュ | 配ったものとの違い |

- 端末の申告は、乗っ取られれば偽れる。だから、番号の欠落のように、クラウドだけで分かる信号を併せて使う。
- **守れないこと**：OS のカーネルまで乗っ取った攻撃、端末を物理的に作り替える攻撃、端末が起動していない間のこと。この時も「静かになった」ことは残る。それが唯一の手がかりになりうる。

## 11. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 確認の時間 | 10 分。応答を待つのは 15 分まで | ADR-0005 |
| `apply_intent` の応答が効く時間 | 1 分（眠っていた時間も数える） | 同上 |
| 1 つの組の試行 | 2 回 | 同上 |
| `safe_mode` に入る回数 | 10 分動く前に落ちたのが、続けて 3 回 | 同上 |
| `safe_mode` からの試行 | 6 時間に 1 回 | ADR-0022 |
| 合図と固まりの判定 | 5 秒、30 秒 | ADR-0021 |
| 組の保存先 | 約 300 MB | ADR-0005 |
| ローカルの保管 | 72 時間か 500 MB | ADR-0010 |

ディスクは合わせて最大 約 800 MB になる。インストールの前に 1 GB の空きを確認する。

## 12. セキュリティと法務

- バンドル、本体、命令は、読む前に必ず署名を検証する。`sensor-guard` と `sensor` の両方が確認する。
- 停止の報告（クラッシュの記録）は、端末の中で、場所と種類だけに減らしてから送る。メモリの中身を送らない（[VS Code の ADR-0079](../../../vscode/docs/decisions/0079-crash-reports-reduced-on-device.md) の形）。
- **輸出管理（L6）**：センサーは、通信、ローカルの保管、署名の検証に暗号を使う。海外の事務所の端末へ配ることが、輸出の規律に当たるか、どの手続きが必要かは**法務の確認待ち**である。結論まで、配ってよい国を `legal.sensor_allowed_countries`（[regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md)）で日本だけにする。設計側では、使う暗号の種類と目的の一覧を公開のたびに作れるようにする。

## 13. テスト

| ID | 性質 |
| --- | --- |
| PROP-REC-001 | 任意の停止の列で、`refused` の組を読み込まない |
| PROP-REC-002 | 新しい組が 1 つ届いた後、失敗が 5 回続けば、必ず `safe_mode` か、動いている `last_known_good` にいる |
| PROP-REC-003 | 読み込みを始めた時、その組の `trial` の記録がディスクにある |
| PROP-REC-004 | 正常な終わりだけの列では、`attempts` が増えない |
| PROP-REC-005 | 記録の書き込みをどこで切っても、直前か直後の世代のどちらかが読める |
| PROP-REC-006 | 公開が止まった時かその後に、電源が切れていたか眠っていた端末は、止めた公開を新しく試さない。その公開をもう `last_known_good` にしていた端末は、つながればロールバックの案内を受ける |
| PROP-REC-007 | `apply_healthy` に応答をもらっていない組を、`last_known_good` にしない（インストールパッケージに入れた組を除く） |
| PROP-REC-008 | 10 分動く前に落ちるのが続けば、間隔と、途中の正常な終わりによらず、3 回で `safe_mode` になる |

- **表駆動**：DT-FAIL-001（12 行 × 操作 × 端末グループ）、DT-FAIL-002（15 行）、DT-FAIL-003。
- **`power-cut-sim`**：5.4 節の表のすべての時点と、書き込みの 1 バイトごと。10 万回で不正な状態 0。
- **実機**：わざと落ちる害のない組を適用し、99.9% が 5 分以内に戻る。クラウドにつながらない害のない組を適用し、前の組に戻ってつながる。電源の切り替えスイッチで本当に電源を切る。
- **注入**：評価を遅らせる、`sensor` を落とす、固める、ディスクを満杯にする、時計をずらす。
- **lint**：`sensor-failure` の外で許可・拒否を決める分岐、流す前の読み込みを落とす。

## 14. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E4 | `sensor-cost-poc` | 7 節と 8 節の値を実測で直す |
| E4 | `sensor-guard-and-trial` | 4 節、DT-FAIL-002、`power-cut-sim` |
| E4 | `safe-mode` | 5.3 節、出口、通知 |
| E4 | `sensor-failure-table` | DT-FAIL-001 と `enforcement_skipped` |
| E4 | `sensor-resource-levels` | DT-FAIL-003 |
| E4 | `on-device-spool` | 8 節（法務：L1・L7） |
| E4 | `redaction-crate` | 保管の前にマスクする（法務：L1） |
| E4 | `guard-self-update` | `sensor-guard` の更新とロールバック。最初に、2 つの登録と入れ替えを OS が許すかを実機で確認する |
| E4 | `sensor-self-protection` | 10 節（OS の層は E2・E3） |

## 15. 未解決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 | 決める人 |
| --- | --- | --- |
| `safe_mode` の端末を、テナントの設定で自動に隔離できるようにするか | しない。故障が業務の停止になる。通知だけにする | PM |
| 電源断が 2 回続いて拒否された正しい組を、もう一度試せるようにするか | しない。次の公開を待つ | PM、QA |
| L6 の結論まで、海外の事務所の端末をどう扱うか | 配らない。顧客に事前に伝える | 法務、PM |

## 16. quality.md・runbooks・data-model への項目

- **quality.md**：DT-FAIL-002・DT-FAIL-003、PROP-REC-001〜008。E4 の合否は今のまま（電源断 10 万回）。
- **runbooks**：`safe_mode` の端末の調べ方。`refused` のまま古い端末の一覧。
- **data-model**：
  - `device_health`（[observability.md](observability.md) の表）に追加する列：`lkg_set_id`、`trial_set_id`、`trial_attempts`、`resource_level`、`protection_level`。`sensor_mode` は復旧の記録の `mode` と同じ `last_known_good`（普段）・`trial`・`safe_mode` の値を取る。`passive` は `protection_level` の値にする
  - `sensor_recovery_events`：`device_id`、`kind`（`trial_failed`・`trial_unanswered`・`reverted`・`safe_mode_entered`・`safe_mode_left`）、`artifact_id`、`cause`、`occurred_at`
  - `enforcement_skips`：`device_id`、`reason`、`operation`、`count`、`started_at`、`ended_at`
  - `device_refused_artifacts`：`device_id`、`artifact_id`、`refused_at`
