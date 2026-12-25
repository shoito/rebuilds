# Response and isolation: CrowdStrike

見つけた後に、何を誰の判断で、どこまで行うかの設計。全体像は [README.md](README.md) にある。原則は [ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)（対応表と上限）と [ADR-0009](../decisions/0009-typed-signed-remote-commands.md)（型の決まった命令）で決めている。この文書は、それを実装できる表・台帳・状態に落とす。

中心の考えは 3 つである。

- **可否は `response-table` の crate だけが決める**（[ADR-0045](../decisions/0045-response-decision-table-and-approval-counting.md)）。
- **台数は、署名の境界の台帳で、署名前に数える**（[ADR-0046](../decisions/0046-blast-limit-ledger-in-command-signer.md)）。
- **隔離は「命令」ではなく「あるべき状態」で持つ**（[ADR-0047](../decisions/0047-isolation-as-desired-state-with-generation.md)）。

## 1. 範囲

この領域が持つもの：対応の決定表（DT-RESP）、命令の種類と検証（DT-CMD）、台数の台帳、隔離の状態と解除コード、ファイルの隔離と取得。

| 持たないもの | 担当する領域 |
| --- | --- |
| 確信度と重大度の付け方、インシデント | `cloud-detection-and-incidents.md` |
| 規則の段階、除外 | `detection-content.md` |
| 通信を遮断する OS の仕組み | `sensor-windows.md`、`sensor-macos.md` |
| `safe_mode`、障害の決定表 | `sensor-core-and-resilience.md` |
| 承認画面、社員への通知 | [admin-console-and-investigation.md](admin-console-and-investigation.md) |
| 役割、承認の鍵、端末の鍵 | [identity-and-device-enrollment.md](identity-and-device-enrollment.md) |
| 署名鍵のローテーション、検体の置き場所 | `security.md` |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-006 | 端末内の停止 p99 1 秒 |
| NFR-007 | 自動の対応の誤り 1,000 台あたり月 1 件以下 |
| NFR-008 | つながっている端末の隔離と解除 p95 30 秒 |
| NFR-009 | 上限を超えた自動隔離 0 |
| NFR-012、NFR-013 | 別のテナントへの命令 0。確認できない命令の実行 0 |
| REQ-RESP-001 | 人が最後に認めた決定が、端末の最後の状態になる |
| REQ-RESP-002 | 隔離した端末は、再起動しても隔離されたままで、解除を受けられる |

## 3. 本家の仕様（確認したこと）

いずれも 2026-12-23 に確認。Microsoft の行は、同じ種類の製品の公開の仕様として、比べるために載せる。

| 項目 | 確認したこと | 出典 |
| --- | --- | --- |
| 本家の隔離 | 本家のクラウドと、設定で決めた IP のほかへの通信を止める。解除で元に戻る | [Hosts の API](https://developer.crowdstrike.com/api-reference/collections/hosts/) |
| 本家の隔離状態 | `normal`、`containment_pending`、`contained`、`lift_containment_pending` | 同上 |
| 本家が許可する通信 | IP の範囲、DNS のサーバー、名前（FQDN）の 3 種類 | [許可リスト](https://developer.crowdstrike.com/cac/terraform/provider/host-setup-and-management/resources/network-containment-allowlist-rule/) |
| 本家の遠隔の操作 | 読むだけ、対応、管理の 3 つの段階。管理の段階はスクリプトを動かせる | [RTR scripts](https://developer.crowdstrike.com/foundry/logic-capabilities/rtr-scripts/) |
| 本家の一度の台数の上限、つながらない時の解除 | 公開ページで確認できなかった | **未検証** |
| Microsoft の隔離 | つながらない端末には最大 3 日試す。隔離は 7 日で自動で解ける | [Defender for Endpoint](https://learn.microsoft.com/en-us/defender-endpoint/respond-machine-alerts) |

**意図した違い**：本家の管理の段階と違い、スクリプトを動かす命令を持たない（ADR-0009）。Microsoft と違い、日数で自動の解除をしない。人が確認する前に、まだ危ない端末が戻るのを避けるためである。

## 4. 対応の決定表

どの表も、上から見て最初に当たった行を使う。

### 4.1 プロセスとファイル（DT-RESP-001、センサーが決める）

| 行 | 条件 | プロセス | ファイル | 記録と通知 |
| --- | --- | --- | --- | --- |
| R01 | 対象が守る一覧（OS、センサー自身）にある | 止めない | 移さない | `protected_target`。担当者に警告 |
| R02 | `safe_mode` | 止めない | 移さない | 起動の記録だけ（[ADR-0005](../decisions/0005-last-known-good-self-recovery.md)） |
| R03 | 規則の段階が `observe` | 止めない | 移さない | 数えるだけ |
| R04 | 除外に当たる | 止めない | 移さない | `excluded` と除外の ID |
| R05 | 規則の段階が `detect` | 止めない | 移さない | 警告 |
| R06 | テナントが見つけるだけの期間（P3） | 止めない | 移さない | 警告と `would_prevent` |
| R07 | `prevent` だが、この端末で 10 分に 20 回止めた後 | 止めない | 移さない | `rule_storm`。その規則をこの端末で `detect` に下げる |
| R08 | `prevent`。ファイルが上限を超えるか、移せない。または `legal.sample_handling_mode` が `none`（L5 の結論まで） | 止める | その場所のまま起動を止める | `quarantine_skipped` |
| R09 | `prevent` | 止める | 隔離する | 停止と隔離。社員に通知する |

- R07 で下げた規則は、新しいバンドルが届くか、担当者が戻すまで下げたままにする。
- 評価が間に合わない時は、[ADR-0006](../decisions/0006-sensor-failure-decision-table.md) の表が先に決める。後から悪いと分かったら、この表に入る。

### 4.2 端末の自動隔離（DT-RESP-002、`command-signer` が決める）

`correlator` は、端末ごとに `response_request`（`confidence`、`severity`、`event_age`、`evidence_ids` など）を出すだけである。

| 行 | 条件 | 結果 |
| --- | --- | --- |
| I01 | すでに `isolated` を望んでいる | 新しい命令を出さない。根拠だけを追加する |
| I02 | 確信度が 90 未満、または重大度が `critical` でない | 提案（人が決める） |
| I03 | `ops.auto_isolation_enabled` がオフ | 提案 |
| I04 | 見つけるだけの期間、または端末グループで自動が有効でない | 提案 |
| I05 | 重要な端末 | 提案（2 人の承認が必要） |
| I06 | 根拠が別の端末の申告だけ | 提案 |
| I07 | 起きてから 1 時間を超えた検知 | 提案 |
| I08 | 人が解除してから 24 時間以内 | 提案。`human_release_recent` |
| I09 | 端末がつながっていない | 待つ。つながったら、もう一度この表の上から見る |
| I10 | 60 分か 24 時間の上限に達している | 隔離しない。`auto_limit_reached` で至急の通知 |
| I11 | そのほか | 台帳に書き、署名する |

- I10 で止まった依頼は、ウィンドウが空いても自動では動かさない。人が決める。
- I09 で待つ依頼も、起きてから 1 時間を超えれば I07 に当たり、提案になる。

### 4.3 人の依頼（DT-RESP-003、`command-signer` が決める）

「合計」は、そのテナントの直近 60 分の台数に、今回の台数を足したものである。

| 行 | 依頼 | 条件 | 承認 |
| --- | --- | --- | --- |
| H01 | すべて | 役割がない、鍵が有効でない、応答が中身と合わない | 拒否する |
| H02 | 隔離 | 承認した人数にかかわらず、合計が N の 10% か 20 台の多いほうを超える | `tenant_owner` を含む 2 人と、15 分の待ち |
| H03 | 隔離 | 重要な端末を含む | 2 人 |
| H04 | 隔離 | 1 人の承認の合計が 10 台を超える | 2 人 |
| H05 | 隔離 | そのほか | 1 人 |
| H06 | 解除、解除コード | 合計が 10 台を超える | 2 人 |
| H07 | 解除、解除コード | そのほか（重要な端末を含む） | 1 人 |

- 依頼した人も 1 人と数える（ADR-0045）。
- H02 の合計には、1 人と 2 人の承認の両方を入れる。自動隔離は入れない。

## 5. 命令

### 5.1 種類（DT-CMD-001）

一覧にない種類は、センサーが拒否する。種類を追加するには、センサーの更新とセキュリティの承認が必要である。

| 種類 | 引数の型 | 承認 | 上限 |
| --- | --- | --- | --- |
| `list_processes`、`list_connections`、`list_autoruns` | なし | 1 人 | 1 回 100 台 |
| `kill_process` | プロセスの ID、起動の時刻、ハッシュ | 1 人。10 台を超えたら 2 人 | 60 分の合計で数える |
| `quarantine_file` | `file_ref`、ハッシュ | 同上 | 同上 |
| `restore_file` | 隔離の ID | 同上。レピュテーションが `malicious` なら 2 人 | 同上 |
| `isolate_device`、`release_isolation` | `isolation_gen` | DT-RESP-002・003 | 6 節 |
| `collect_file` | `file_ref`、理由 | 2 人 | 1 つ 100 MB、1 日 20 個 |
| `set_protection_mode` | `detect_only` か `prevent` | 弱める時は 2 人 | 1 回 10 台、60 分に 10 台 |
| `uninstall_sensor` | なし | 2 人 | 1 回 10 台、60 分に 10 台 |

- プロセスは ID だけで指さない。番号は使い回されるので、起動の時刻とハッシュが合う時だけ止める。
- 「1 回 10 台」を分けて出しても、60 分の合計で同じ扱いになる。

### 5.2 命令の形

| 項目 | 決める人 | 承認のハッシュに入るか |
| --- | --- | --- |
| 種類、テナント、端末、引数、`isolation_gen`、理由 | 依頼した人 | 入る |
| 承認が続く長さ（隔離と解除は 72 時間、ほかは 30 分） | 境界 | 入る |
| 承認が切れる時刻（最後の承認に長さを足したもの） | 境界 | 入らない。承認時に決まり、台帳に残す |
| 承認の応答（自動の時は、当たった表の行） | 承認した人 | — |
| `seq_gen`、`seq_no`、署名の時刻、期限（10 分） | 境界 | 入らない |

### 5.3 署名前の検証（DT-CMD-002）

| 順 | 確認すること | 合わない時 |
| --- | --- | --- |
| 1 | 呼んだ部品が、その依頼を出してよいか（`correlator` は自動隔離だけ） | `caller_not_allowed` |
| 2 | 端末が、そのテナントの有効な端末か（境界のコピーで見る） | `device_not_in_tenant` |
| 3 | 種類と引数の型 | `invalid_argument` |
| 4 | 承認の応答、役割、人数、期限 | `approval_invalid` |
| 5 | `isolation_gen` が現在の世代か（隔離と解除） | `stale_generation` |
| 6 | DT-RESP-002・003 と台帳の上限 | `limit_reached`、または提案 |
| 7 | 台帳と連番を確定してから署名する | 署名に失敗しても、数を戻さない |

### 5.4 センサー側の検証（DT-CMD-003）

`command-verify` が上から確認する。1 つでも合わなければ実行せず、理由をクラウドに通知する。

| 順 | 確認すること | 合わない時 |
| --- | --- | --- |
| 1 | 信頼リストにある鍵の署名か | `bad_signature` |
| 2 | 自分のテナントか | `wrong_tenant` |
| 3 | 自分の `device_id` か | `wrong_device` |
| 4 | 同じ連番・同じ中身を前に受けたか | もう一度は実行せず、前の結果を返す |
| 5 | （`key_order`、`seq_gen`、`seq_no`）が、受けた最も新しいものより新しいか（`key_order` は `security.md` の鍵の順番） | `stale_sequence` |
| 6 | 期限内か | `expired` |
| 7 | 知っている種類で、引数の型が合うか | `unknown_command`、`invalid_argument` |
| 8 | `safe_mode` で受けてよい種類か（解除だけ） | `not_allowed_in_safe_mode` |
| 9 | 連番をディスクに書けたか | `storage_failed`。実行しない |

- **時刻**：端末の時計がクラウドと 5 分を超えてずれていたら、つながった時に受けた時刻と、そこからの経過時間で期限を見る。
- **実行の途中で落ちた時**：起動後に `outcome_unknown` を返す。隔離と解除は、現在の状態を見て続きを行う。プロセスの停止は、自動ではやり直さない。
- 引数を、文字列としてシェルやほかのプログラムに渡さない（ADR-0009）。

## 6. 台数の上限

### 6.1 台帳

`command-signer` は、署名前に台帳へ 1 行を書く。項目は、テナント、端末、種類、承認の形（自動・1 人・2 人）、時刻、依頼の ID である。上限値と N の決め方は ADR-0046 が正本である。

```mermaid
flowchart LR
    req["依頼<br/>correlator か管理画面"]
    lock["テナントのロックを取る"]
    cnt["直近 60 分と 24 時間の<br/>端末数を数える"]
    ok{"上限内か"}
    led[("台帳に書く")]
    sign["KMS で署名"]
    hold["署名しない<br/>至急の知らせ"]

    req --> lock --> cnt --> ok
    ok -->|"中"| led --> sign
    ok -->|"超える"| hold
```

### 6.2 例：端末 1,000 台のテナント

N は 1,000。自動は 60 分に 10 台、24 時間に 30 台。1 人の承認は 60 分に 10 台。H02 の境目は 100 台である。担当者は佐藤さんと鈴木さんの 2 人。

10:00 に、一般の社員の端末から攻撃が広がり、14 台が確信度 90 以上・`critical` になった。12 台は自動を有効にした組、2 台は重要な端末である。

| 時刻 | 起きたこと | 当たる行 | 自動の数（60 分／24 時間） |
| --- | --- | --- | --- |
| 10:01〜10:05 | D01〜D10 を自動で隔離する | I11 | 10／10 |
| 10:05 | D12 は出張中でつながっていない。待つ | I09 | 10／10 |
| 10:06 | D11 の依頼。上限なので隔離しない。2 人に至急の通知 | I10 | 10／10 |
| 10:06 | D13、D14 は重要な端末。提案になる | I05 | 10／10 |
| 10:09 | 佐藤さんが D11 を承認する（1 人の承認の 1 台目） | H05 | 10／10 |
| 10:12 | 佐藤さんと鈴木さんが D13、D14 を承認する | H03 | 10／10 |
| 10:40 | D12 がつながる。直近 60 分は 10 台のままなので隔離せず、通知する | I10 | 10／10 |
| 10:43 | 佐藤さんが D12 を承認する（1 人の承認の 2 台目） | H05 | 10／10 |
| 11:10 | 新しく D15 が当たる。前の 10 台は 60 分の外に出た。自動で隔離する | I11 | 1／11 |

同じテナントで、**誤った規則**が 10 分に 300 台へ当たった場合は、次のようになる。

1. 最初の 10 台（1%）だけが隔離され、290 台は隔離されずに通知になる。
2. 担当者と Ops が [mass-false-positive.md](../runbooks/mass-false-positive.md) に入る。10 台の解除は、1 人の承認で済む。
3. 誰も気づかなくても、その日の自動隔離は 30 台（3%）で止まる。

**画面の全権が奪われた**場合も、承認の鍵がなければ隔離は 0 台である。1 人分の鍵まで奪われても、60 分に 10 台である。

## 7. 隔離の状態

### 7.1 遷移（DT-RESP-005）

クラウドから見た 1 台の状態。表が正本で、図はその要約である。

| 現在の状態 | 起きたこと | 次の状態 |
| --- | --- | --- |
| `normal` | 隔離が認められた。端末はつながっている | `isolating` |
| `normal` | 隔離が認められた。端末はつながっていない | `waiting_device` |
| `waiting_device` | つながった。承認から 72 時間以内 | `isolating`（新しく署名する） |
| `waiting_device` | 72 時間を過ぎた | `needs_review` |
| `waiting_device` | 解除が認められた。この世代の隔離に、まだ署名していない | `normal`（命令は不要） |
| `waiting_device` | 解除が認められた。前に署名して、応答だけがない | `releasing`（端末が隔離しているかもしれない） |
| `isolating` | 端末が「隔離した」と返した | `isolated` |
| `isolating` | 10 分の期限が切れた | `waiting_device` |
| `isolating` | 端末が「かけられない」と返した | `needs_review`。至急の通知 |
| `isolating` | 解除が認められた | `releasing` |
| `isolated` | 解除が認められた | `releasing` |
| `isolated` | 解除コードを使ったと通知してきた | `normal`。世代を 1 つ増やす |
| `isolated` | 再起動、センサーの再起動、`safe_mode` | `isolated` のまま |
| `releasing` | 端末が「解除した」と返した | `normal` |
| `releasing` | 期限が切れた | 次につながった時に署名し直す。72 時間で `needs_review` |
| `releasing` | 新しい隔離が認められた | `isolating` |
| `needs_review` | 人が隔離か解除を決めた | `isolating` か `releasing`。つながっていなければ待つ |

```mermaid
stateDiagram-v2
    [*] --> normal
    normal --> isolating: 隔離を認めた
    normal --> waiting_device: 認めたが、つながらない
    waiting_device --> isolating: つながった
    waiting_device --> normal: 解除（未署名）
    waiting_device --> releasing: 解除（署名済み）
    waiting_device --> needs_review: 72 時間
    isolating --> isolated: 端末が返した
    isolating --> waiting_device: 期限切れ
    isolating --> needs_review: かけられない
    isolating --> releasing: 解除を認めた
    isolated --> releasing: 解除を認めた
    isolated --> normal: 解除コード
    isolated --> isolated: 再起動
    releasing --> normal: 端末が返した
    releasing --> isolating: 新しい隔離
    releasing --> needs_review: 72 時間
    needs_review --> isolating: 人が決めた
    needs_review --> releasing: 人が決めた
```

### 7.2 端末内の動き

- **隔離中も許す通信**：本システムのクラウド（受け口）、DNS と DHCP、テナントが決めた 5 つまでの宛先（ADR-0008）。隔離中は、バンドル、センサー、ロールバックも受け口から受ける（[infrastructure.md](infrastructure.md) の 4.2 節）。宛先の変更は 2 人の承認にし、隔離中の端末にはすぐに適用しない。
- **かける順**：状態をディスクに書く → OS に遮断を設定する → 許可する通信でクラウドに届くか確認する → 応答をする。かけた直後に許可する通信が通らなければ、自分で戻して「かけられない」と返す（7.1 節で `needs_review`）。いったん `isolated` になった後は、クラウドに届かなくなっても隔離を続ける。
- **再起動**：遮断の設定は OS に残る形で入れる。Windows の Windows Filtering Platform には、消すまで残る設定がある（[Microsoft の文書](https://learn.microsoft.com/en-us/windows/win32/fwp/object-management)。2026-12-23 確認）。macOS で起動の直後から効くかは**未検証**で、`mac-platform-poc` で確認する。
- **食い違い**：起動した時に、ディスクの状態と OS の設定が違えば、ディスクの状態に合わせて通知する。
- **`safe_mode`**：隔離は続く。解除の命令と解除コードだけを受ける（ADR-0047）。
- **時間予算**（p95 の目標）：承認から署名 3 秒、端末まで 5 秒、確認と設定 7 秒、応答 5 秒。合計 20 秒で、NFR-008 の 30 秒に対して 10 秒の余裕を置く。

### 7.3 つながらない端末

命令は 10 分で切れるが、あるべき状態は残る。つながった時に新しい命令に署名する。

```mermaid
sequenceDiagram
    participant H as 担当者
    participant K as command-signer
    participant G as device-gateway
    participant S as sensor

    H->>K: 隔離を承認する（世代 6 を見ている）
    K->>K: あるべき状態を隔離、世代を 7 にする
    K->>G: 端末はつながっているか
    G-->>K: いない
    Note over K: 署名しない。waiting_device
    Note over S: 20 時間後につながる
    S->>G: 接続
    G->>K: 端末がつながった
    K->>K: 72 時間以内。台帳に書く
    K-->>S: 隔離（世代 7、期限 10 分、新しい連番）
    S->>S: 確認し、ディスクに書き、遮断する
    S-->>K: 隔離した（世代 7）
```

### 7.4 隔離と解除が行き違った時（DT-RESP-004）

決めるのは、届いた順ではなく、境界が認めた順である。

| 行 | 場面 | 結果 |
| --- | --- | --- |
| X01 | 人が解除した直後に、古い材料の自動隔離が来る | 世代が違うので拒否する。24 時間は提案だけ |
| X02 | 2 人が同時に隔離と解除を出す | 先に認められたほうが世代を進める。後のほうは `stale_generation`。現在の状態を表示し、選び直してもらう |
| X03 | 隔離（連番 50）の後に解除（連番 51）を認めた。届く順が逆になる | 端末は 51 を受け、後から来た 50 を `stale_sequence` で拒否する。最後は `normal` |
| X04 | 解除（連番 51）の後に隔離（連番 52）を認めた | 届く順によらず、最後は `isolated` |
| X05 | 解除コードを使った。クラウドの世代は、コードを出した時のまま | クラウドも `normal` に直す |
| X06 | 解除コードを使った後につながったが、その間に人が新しい隔離を認めていた | 新しい隔離に署名して送る |
| X07 | 大阪への切り替え後、クラウドと端末の状態が違う | 端末の状態を現在の事実とし、`needs_review` にする |

X01 と X03 を時刻の順に示す。

```mermaid
sequenceDiagram
    participant C as correlator
    participant H as 担当者
    participant K as command-signer
    participant S as sensor

    Note over S: 隔離中（世代 7、連番 50）
    H->>K: 解除を承認する（世代 7）
    K->>K: あるべき状態を normal、世代 8
    C->>K: 自動隔離を求める（世代 7 の材料）
    K-->>C: stale_generation。提案にする
    K-->>S: 解除（世代 8、連番 51）
    S->>S: 解除する
    Note over S: 再送の連番 50 が遅れて届く
    S-->>K: stale_sequence。状態は normal のまま
```

### 7.5 解除コード

クラウドに届かない端末を電話で戻す（[ADR-0048](../decisions/0048-offline-one-time-release-code.md)）。

```mermaid
sequenceDiagram
    participant E as 社員
    participant S as sensor
    participant H as 担当者
    participant K as command-signer

    S->>E: 隔離の画面に、確認の文字 10 文字を出す
    E->>H: 電話で、受付の番号と確認の文字を伝える
    H->>H: 自社の決まりで、本人かを確認する
    H->>K: 1 台の解除コードを求める（再認証）
    K->>K: DT-RESP-003 を見て、記録する
    K-->>H: コード 16 文字
    H->>E: 読み上げる
    E->>S: コードを打つ
    S->>S: 確認し、確認の文字を消してから解除する
    S-->>K: つながったら、使ったことを通知する
```

## 8. ファイルの隔離と取得

[ADR-0049](../decisions/0049-file-quarantine-and-single-file-collection.md) のとおり。止めたファイルは、端末の中で暗号化して移し、30 日間は元に戻せる。クラウドへ送るのは、インシデントの記録にあるファイル 1 つを、2 人が承認した時だけである。

- `legal.sample_handling_mode` が `none` の間は、ファイルを移さず、その場所のまま起動を止める（R08）。`legal.file_collection_enabled` が許すまで、`command-signer` は `collect_file` に署名しない。
- 隔離、取得、保管が法令の上でどう扱われるかは、**法務の確認待ち（L4・L5）** である。結論まで、`file-quarantine` と `file-collection` の spec を承認しない。
- 誤った隔離で業務が止まった時の責任の範囲は、**法務の確認待ち（L9）** である。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `command-signer` が止まる | 監視の隔離失敗 | 新しい隔離と解除ができない。端末内の停止は続く。隔離中の端末は隔離のまま | 戻った後、あるべき状態から続ける |
| 台帳に書けない | 書き込みの失敗 | 署名しない | 同上 |
| `correlator` が止まる | 遅れの指標 | 自動隔離が出ない。人の隔離はできる | 遅れて届いた検知は I07 で提案になる |
| 応答が来ない | 60 秒 | 同じ命令を期限まで再送する。センサーは 2 度実行しない | 期限の後は `waiting_device` |
| 隔離中に証明書が切れる | つながりの拒否 | 命令が届かない | 解除コード |
| 大阪への切り替え | 運用の記録 | 1 時間は自動隔離をしない。`seq_gen` を上げる | 端末の状態と照合する（X07） |

`ops.remote_commands_enabled` を切っても、解除の命令と解除コードは止めない（[runbooks/README.md](../runbooks/README.md)）。

## 10. 守れないこと

- **上限を超える速い広がり**では、人が決めるまで残りの端末は隔離されない。
- **許可する通信の先**が乗っ取られていれば、隔離した端末からもそこへ届く。許可する通信は少なくする。
- **OS のカーネルまで乗っ取られた端末**では、隔離が続いている保証がない。ネットワーク機器側での切り離しを手順書で勧める。
- **承認する 2 人の鍵が両方とも奪われた**場合は、上限内の被害が出る。
- **止めたプロセスの作業中のデータ**は戻らない。

## 11. テスト

- **DT-RESP-001〜005、DT-CMD-001〜003**：全行を表駆動で流す。DT-CMD-003 は、1 つずつ壊した命令をすべて拒否する。
- **PROP-RESP-001**：任意の依頼・再送・時刻の列で、どのウィンドウでも上限を超えない（ADR-0046）。
- **PROP-RESP-002**：分けて出しても、1 人の承認の隔離が 60 分に 10 台を超えない。
- **PROP-RESP-003**：順番の入れ替え・重複・遅れを混ぜても、端末の最後の状態が最も新しい世代に合う。
- **電源断**：隔離と解除、ファイルの移動のすべての時点で電源を切る（`power-cut-sim`）。
- **実機**：隔離中に許可する通信だけが通る。再起動の直後も同じである。その経路だけで、新しいバンドルとロールバックを受けて適用できる。
- **監視**：1 時間に 1 回、監視用端末で隔離と解除を行い、時間を測る。

## 12. Story の候補

| Epic | Story |
| --- | --- |
| E8 | `response-table`（DT-RESP の crate）、`signer-limit-ledger`、`command-kinds-and-verify`（DT-CMD）、`isolation-desired-state`、`reconnect-resign`、`offline-release-code`、`isolation-survives-reboot`、`large-isolation-delay`、`file-quarantine`（法務：L5）、`file-collection`（法務：L4・L5） |
| E2、E3 | `win-network-isolation`、`mac-network-isolation` に、再起動後も続くことの確認を追加する |

## 13. 未決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 |
| --- | --- |
| 自動隔離に、24 時間の上限（3% か 10 台）を足してよいか | 追加する。ゆっくり広がる誤りを止める |
| とても大きな隔離（10% か 20 台を超える）に、15 分の待ちを置くか | 置く。待つ間に管理者が取り消せる |
| 担当者が 1 人の会社で、2 人の承認をどうするか | 本システムの運用者は代わりにならない。契約時に 2 人目を求める |
| 隔離を日数で自動で解くか | 解かない。7 日ごとに通知する |

## 14. quality.md・runbooks・data-model への項目

- **quality.md**：PROP-RESP-001〜003。1 節のリスク 3・4 に、行き違い（DT-RESP-004）を足す。
- **runbooks**：[mass-false-positive.md](../runbooks/mass-false-positive.md) に、`auto_limit_reached` の通知と解除コードの配布方法。「隔離したまま 7 日」と `needs_review` の一覧の見直し。
- **data-model（本番側）**：`response_requests`（`incident_id`、`device_id`、`confidence`、`severity`、`event_age`、`evidence_ids`、`result_row`）、`device_isolation`（`device_id`、`state`、`isolation_gen`、`reported_gen`、`approved_until`）、`commands`（`kind`、`seq_gen`、`seq_no`、`expires_at`、`outcome`、`reason_code`）、`quarantined_files`（`quarantine_id`、`sha256`、`expires_at`、`restored_at`）、`collected_files`（`security.md` の表に `file_ref`、`reason` を追加する）。
- **data-model（署名の境界側）**：`signer_limit_ledger`（`tenant_id`、`device_id`、`kind`、`approval_mode`、`counted_at`、`request_id`）、`signer_isolation_desired`（`device_id`、`desired`、`isolation_gen`）、`signer_tenant_policy`（自動の端末グループ、重要な端末、契約の台数）、`signer_device_registry`、`release_code_issues`。
