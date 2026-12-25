# Telemetry pipeline and search: CrowdStrike

端末の記録を受け、確認し、重複を除き、保管し、検索させるまでの設計。全体像は [README.md](README.md) にある。集めるものとマスキングの原則は [ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) で決めている。この文書は、それを受け口の経路（[ADR-0036](../decisions/0036-intake-lanes-and-partitions.md)）、番号と照合（[ADR-0037](../decisions/0037-record-numbering-dedup-and-reconciliation.md)）、時刻と遅れ（[ADR-0038](../decisions/0038-event-time-and-late-arrival.md)）、保管と検索と証拠（[ADR-0039](../decisions/0039-event-storage-search-and-evidence.md)）に落とす。

この領域の中心の問いは、**最長 72 時間遅れ、順番も入れ替わって届く記録を、1 回ずつ保管し、欠けたら必ず気づけるか**である。

## 1. 範囲

持つもの：`device-gateway` の記録の受け口、`event-processor`、記録の保管と索引、検索、保持、件数の照合、クラウド側でのマスキングの確認、証拠のコピー。

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 端末のローカルの保管、番号を付ける処理、`redact` の規則 | `sensor-core-and-resilience.md` |
| `event-contract` の形とバージョン | `detection-content.md` |
| 端末証明書、`TenantContext`、量の上限を数える仕組み | `identity-and-device-enrollment.md` |
| 記録をつなげる検知 | [cloud-detection-and-incidents.md](cloud-detection-and-incidents.md) |
| 正常稼働の報告、端末の無応答の見つけ方 | `observability.md`、`content-and-sensor-rollout.md` |
| 検索画面、SIEM への書き出し | `admin-console-and-investigation.md` |
| 部品の数と費用 | [capacity.md](capacity.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-010 | 端末が送った数と保管した数の差 0.1% 以下（日ごと）。検索できるまで p95 2 分 |
| NFR-006 | クラウドの検知 p95 60 秒。この領域は、相関に渡すまでに 20 秒を使う |
| NFR-011 | 受け口 月間 99.95%、検索 99.5% |
| NFR-012 | 別のテナントの記録が見えた件数 0 |
| NFR-014 | 集めない種類とマスクするべき値が、端末の外に出た件数 0 |
| NFR-015、NFR-016 | 日本国外に置かない。リージョン障害後は端末から再送する |

この領域の要件（ID は `REQ-TEL-*`）：

| ID | 要件 |
| --- | --- |
| REQ-TEL-001 | 同じ `(device_id, stream_id, seq)` の記録は、検索結果に 1 回だけ出る |
| REQ-TEL-002 | 端末は、`stored_through` の応答が来るまで記録を消さない。消した時は数と理由を残す |
| REQ-TEL-003 | 72 時間までの遅れの記録は、検索と相関の両方に入る |
| REQ-TEL-004 | 再送の最中も、検知とリアルタイムの記録は目標の時間に収まる |
| REQ-TEL-005 | 検索結果が途中までの時、必ずそう書く |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 記録をさかのぼれる期間 | Falcon Insight は最大 90 日 | [Falcon Insight の資料](https://www.crowdstrike.com/wp-content/uploads/2021/12/falcon-insight-data-sheet-verizon.pdf)（2021 年の資料。2026-12-23）。現在の既定は**未検証** |
| 検索の速さ | 5 秒以内に答えると説明する | 同上。条件は**未検証** |
| 記録の書き出し | Falcon Data Replicator が、端末の記録を顧客へ渡す。最低 7 日持ち、調整できる | [データシート](https://www.crowdstrike.com/wp-content/uploads/2022/06/crowdstrike-falcon-data-replicator-data-sheet.pdf)（2022 年の資料。2026-12-23） |
| 重複排除の方法、遅れの扱い、欠落の通知方法 | 公開ページで確認できなかった | **未検証** |

本家との違い：本システムの検索は 30 日（P7）で、本家の資料の 90 日より短い。費用と、集めるものを減らす方針のためである。

## 4. 設計

### 4.1 流れと経路

```mermaid
flowchart LR
    s["sensor<br/>番号を付けて手元に書く"]
    g["device-gateway<br/>証明書・契約・上限"]
    t1["detections"]
    t2["events-live"]
    t3["events-backlog"]
    p["event-processor<br/>重複・時刻・伏せ残し"]
    s3[("S3<br/>30 日の記録")]
    au[("Aurora<br/>ファイルの一覧と<br/>番号の範囲")]
    ci["correlation-input"]
    q["検索"]

    s --> g
    g --> t1 --> p
    g --> t2 --> p
    g --> t3 --> p
    p --> s3
    p --> au
    p --> ci
    s3 --> q
    au --> q
```

- 3 つの経路の同じ番号の分割は、いつも同じ `event-processor` が読む。1 台の端末の番号の範囲を 1 か所だけが更新する。
- 担当が入れ替わった時に古い担当が書かないように、確定時に `owner_epoch` を確認する。番号が古ければ書けない。
- 検知は、ファイルの書き出しを待たずに `correlation-input` へ渡す。

時間予算（p95）：

| 段階 | 検索まで | 相関まで |
| --- | --- | --- |
| 端末が集めて送る | 15 秒 | 15 秒（検知はすぐ） |
| 受け口と MSK | 2 秒 | 2 秒 |
| 確認と重複排除 | 3 秒 | 3 秒 |
| ファイルの書き出し（30 秒ごと）と一覧 | 35 秒 | — |
| 合計 | 55 秒（目標 2 分） | 20 秒（目標 60 秒のうち） |

### 4.2 受けた記録の扱い（DT-TEL-001）

上から見て、最初に当たった行で決める。この表が正本である。

| 行 | 条件 | 扱い | 端末への応答 | 数えるもの |
| --- | --- | --- | --- | --- |
| 1 | 契約のバージョンを受け口が知らない | 受け取らない。端末に持たせておく | 後でもう一度 | `contract_unknown`（すぐ通知する） |
| 2 | 検知でなく、端末かテナントの量の上限を超えた | 受け取らない | 待ち時間 | `rate_deferred` |
| 3 | 項目の数・型・大きさが契約に合わない | その 1 件だけ捨てる | `accepted` | `rejected_contract` |
| 4 | 届いた番号の範囲に、すでにある | 捨てる | `accepted` | `duplicate` |
| 5 | `event_time` が 30 日より前 | 捨てる | `accepted` | `too_old` |
| 6 | マスクするべき形の値が残っている | 伏せ直してから入れる | `accepted` | `remasked`（すぐ通知する） |
| 7 | そのほか | 入れる | `accepted` | `stored` |

- 行 1 は、クラウドのデプロイの順の誤りで起きる。捨てずに端末へ残すので、直せば戻る。
- 行 2 は、検知には適用しない。検知は後の記録の分を前借りする（ADR-0036）。
- 行 3 と行 5 で捨てた数は、4.4 節の「拒否した数」に入れる。
- 行 3 は、端末が送った中身をログに書かない。契約のバージョンと、合わなかった項目の番号だけを残す。
- 行 6 が当たった時点で、値はもう端末の外に出ている。**NFR-014 の違反として数える。** 伏せ直しは広がりを抑える 2 つ目の網で、正しさは端末の `redact` が持つ。

### 4.3 時刻の決め方（DT-TEL-002）

端末は、接続時に自分の時計を送る。受け口は、自分の時計との差を測る。

| 行 | 条件 | `event_time` | `time_quality` |
| --- | --- | --- | --- |
| 1 | 差が 5 秒以内 | 端末の時計のまま | `exact` |
| 2 | 差が 5 秒を超え、記録と同じ起動の間に差を測れた | 起動からの経過を使って直す | `corrected` |
| 3 | 差が 5 秒を超え、記録の起動の間に差を測れていない | 端末の時計のまま | `uncertain` |
| 4 | 1〜3 の結果が、受けた時刻より 5 分以上先 | 受けた時刻 | `uncertain` |

- 1〜3 のどれかで決めた後、4 を適用する。
- 端末の時計の値と、受けた時刻は、直した後も残す。画面では、`uncertain` の記録に「時刻は確かでない」と出す。

### 4.4 番号、応答、照合

端末は、`accepted` と `stored_through` の 2 つの応答を分けて扱う。リージョン障害で効くのは 2 つ目である。次の図は、東京が止まる直前に受け取った記録が戻る流れを示す。

```mermaid
sequenceDiagram
    participant S as sensor
    participant T as 東京の受け口
    participant P as 東京の event-processor
    participant O as 大阪の複製
    participant G as 大阪の受け口

    S->>T: seq 1 から 900
    T-->>S: accepted 900
    P->>O: S3 と DB のコピー（800 まで）
    T-->>S: stored_through 800
    Note over S: 800 までを消す。801 から 900 は持つ
    Note over T: 東京が止まる
    S->>G: 再接続する
    G-->>S: stored_through 800
    S->>G: seq 801 から再送する
    Note over G: 範囲はコピーから戻る。重複は出ない
```

- `stored_through` は、大阪の DB にある確定の記録と、その記録が指すファイルの両方がそろった番号までにする。S3 のコピーは、S3 Replication Time Control で 99.9% が 15 分以内に届く（[AWS の文書](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-time-control.html)、2026-12-23 に確認）。
- 一覧にないファイルは、大阪では使わずに消す。端末から再送した方を正とする。

端末 × 日ごとの照合結果は、次の表で決める（DT-TEL-003）。欠け ＝ 作った数 − 捨てた数 − 拒否した数 − 保管した数 − まだ届いていない数。検知の流れと記録の流れは、別々に数える。

| 行 | 条件 | 結果 | すること |
| --- | --- | --- | --- |
| 1 | 端末がつながっておらず、申告が届いていない | `pending` | 待つ。4 日後に行 2 へ |
| 2 | つながっているのに申告が 24 時間ない、または 4 日たっても届かない | `manifest_missing` | テナントの「静かな端末」の一覧に出す |
| 3 | 欠落が負（保管した数の方が多い） | `overcount` | 端末の申告がおかしい。セキュリティの調査へ |
| 4 | 同じ番号で中身の違う記録が来た | `seq_conflict` | 先に入れた方を残す。セキュリティの調査へ |
| 5 | 検知の流れの欠落が 1 件以上 | `detection_lost` | すぐ調べる |
| 6 | 欠落が作った数の 0.1% を超える | `lost` | 端末ごとに調べる |
| 7 | 欠落が 0.1% 以下で、捨てた数が 1 件以上 | `device_dropped` | テナントに、いつ何を捨てたかを表示する |
| 8 | そのほか | `ok` | — |

- 上の行を優先する。NFR-010 の値は、全端末の欠落の合計 ÷ 作った数の合計で出す。端末が捨てた数は含めず、並べて出す。

### 4.5 例：20 時間つながらなかった端末

端末 A は、月曜の 18:00 から火曜の 14:00 までつながらなかった。その間に 12,000 件の記録（`seq` 40,001〜52,000）と、火曜 09:12 の検知 1 件を手元に書いた。

```mermaid
sequenceDiagram
    participant S as sensor（端末 A）
    participant G as device-gateway
    participant P as event-processor
    participant C as correlator

    S->>G: 14:00 つながる。09:12 の検知
    G->>P: detections
    P->>C: 検知（遅れ 4 時間 48 分）
    S->>G: 52,001 からのリアルタイムの記録
    S->>G: 再送を求める（12,000 件）
    G-->>S: 毎秒 20 件まで
    loop 約 10 分
        S->>G: 古い順に 100 件ずつ
        G-->>S: accepted
    end
    Note over S,G: 45,001 から 46,000 の応答が失われ、もう一度送る
    P->>P: 1,000 件を重複として捨てる
    P->>C: 相関に必要な種類だけ渡す
```

| 数えるもの | 件数 |
| --- | --- |
| 作った数（申告） | 12,000 |
| 受け口に届いた数 | 13,000 |
| 重複として捨てた数（行 4） | 1,000 |
| 契約に合わず拒否した数（行 3） | 2 |
| 保管した数 | 11,998 |
| 欠落 | 12,000 − 0 − 2 − 11,998 − 0 ＝ 0 |

- 番号の範囲は、再送の前は「1〜40,000」と「52,001〜」の 2 つ、終わると 1 つになる。拒否した 2 件も「届いた番号」に入れるので、抜けは残らない。
- 過去の 20 時間ぶんの枠（月曜 18 時〜火曜 13 時）に、新しいファイルが追加される。検索画面には「この時間の記録は、後から増えた」と出る。

### 4.6 保管のファイル

ファイルの一覧（`event_segments`）の状態は次のとおり。検索は `active` だけを読む。

```mermaid
stateDiagram-v2
    [*] --> active: S3 に置き、一覧と読んだ位置を同時に確定
    active --> replaced: まとめ直しで新しいファイルに代わる
    active --> expiring: 30 日を過ぎる、または解約
    replaced --> deleted: 1 時間後（読みかけの検索を待つ）
    expiring --> deleted: 東京と大阪の両方から消す
    deleted --> [*]
```

- 置き場所：`<tenant_id>/events/<event_time の日>/<時>/<ファイル>`。
- コンパクションでは、新しいファイルを `active` にする変更と、元を `replaced` にする変更を、1 つのトランザクションで行う。
- 平均では、1 つのテナントの 1 時間が圧縮で約 100 MB になる（1 日 75 GB ÷ 30 テナント ÷ 24 時間）。
- コンパクションは、並べ替えと索引の作り直しだけをする。中身を変えない。

### 4.7 検索

1. `TenantContext` から、テナントと期間でファイルの一覧を引く。
2. ファイルの末尾の統計と索引で、当たりえないものを外す。
3. 残った部分だけを読み、条件を正確に確認する。
4. 合わせて返す。上限に届いたら「途中まで」の印と、読めた期間を付ける。

- 索引は、絞るためだけに使う。索引で「ある」と出ても、中身を読んで確認する。
- 画面から来た言葉は、型のある条件に直してから渡す。検索の文を文字列でつなげない。
- 誰が、何を、いつ検索したかを監査に残す。社員の行動を調べる力があるためである（L1）。
- 進め方は [Datadog の ADR-0034](../../../datadog/docs/decisions/0034-log-search-execution-plan.md) を引き継ぐ。

### 4.8 保持と消去

| もの | 保持 | 消し方 |
| --- | --- | --- |
| MSK の中の記録 | 72 時間 | 自動 |
| 記録（S3） | 30 日（P7） | 1 時間の枠ごと |
| 証拠のコピー（`evidence`） | 作らない（`legal.evidence_copy_enabled` が未設定の間）。有効にした後は 1 年（案。L2・L8） | 検知と一緒に |
| 番号の範囲、照合結果 | 90 日 | 日ごと |
| 解約したテナントのすべて | 期限は法務の確認待ち（L2） | テナントの置き場所ごと |

- 照会への対応で消去を止める仕組みは `regulatory-and-privacy-japan.md` が決める（法務の確認待ち：L8）。
- 通信の宛先の記録の扱いは、法務の確認待ち（L7）。種類ごとに保管を切れるように、種類を列に持つ。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 受け口が止まる | 外形監視 | 端末がためる。端末の検知と停止は続く | 送ってよい量の中で再送する（[ADR-0068](../decisions/0068-fixed-peak-capacity-and-admission.md)） |
| MSK に書けない | 書き込みの失敗率 | `accepted` を返さない | 端末が再送する |
| `event-processor` が落ちる | 読む位置の遅れ | 別の担当が最後の確定から読み直す | 範囲も同じ確定から戻るので、重複しない |
| S3 か Aurora に書けない | 確定の失敗 | 位置を進めない。検知だけは相関へ渡す | MSK の 72 時間以内に追いつく |
| 大阪へのレプリケーションが遅れる | `stored_through` の遅れ | 端末が長く持つ。東京の検索は変わらない | 追いつけば進む |
| 検索だけが止まる | 検索の失敗率 | 検知と隔離は続く | — |
| 72 時間を超える停止 | 受け口の停止の時間 | 端末が ADR-0010 の順に捨て、数を残す | 捨てた分は戻らない |

## 6. 上限

| 項目 | 値 | 超えた時 |
| --- | --- | --- |
| 1 台の量、1 つのテナントの量 | ADR-0011 | 端末に待たせる |
| 1 件の大きさ | 16 KB | DT-TEL-001 の行 3 |
| 1 つの流れの範囲の数 | 1,000 | 端末に、抜けを古い順に埋めるか、捨てたと申告するよう求める |
| 検索 1 回 | 20 GB、30 秒、1 万件のうち先に達したもの | 「途中まで」 |
| 検索の本数 | テナントごとに同時に走るのは 4 つ。受け付けは 1 人 3 本、テナントで 10 本 | 順番を待つ。10 本を超えたら拒否する |
| 証拠のコピー | 検知 1 件に 1,000 件 | 検知に近い順に残し、あふれた数を書く |

## 7. セキュリティ

- **端末の本文にあるテナント名を使わない。** 契約にその項目を作らない。
- 検索の部品は、テナントの置き場所だけを読める短い権限を検索ごとに受け取る。一覧の誤りと S3 の権限の、2 か所で止める。
- 記録の中の文字列は、攻撃者が書いたかもしれない。画面・書き出し・AI に渡す時も、データとして扱う。
- S3 と MSK は AWS KMS の鍵で暗号化する。運用者が記録を見る経路は `security.md` が決める。

### 守れないこと

- 乗っ取られた端末が、つじつまの合ううその記録を送ること。記録は端末の申告である。
- センサーが受け取れなかったイベントの欠落。番号は、センサーが書いたものにしか付かない。
- 端末がつながらないまま失われた時の、ローカルの記録。
- 形の決まらないシークレットの値の伏せ残し。

## 8. テスト

- **表駆動**：DT-TEL-001〜003 の全行。
- **性質**（PROP-TEL、PROP-TEN）：

| ID | 性質 |
| --- | --- |
| PROP-TEL-001 | 任意の重複・入れ替わり・72 時間までの遅れ・処理停止の列で、保管した記録の集合が、1 回ずつ順番に流した時と一致する |
| PROP-TEL-002 | 任意の 1 件を途中で消すと、照合の欠落が 1 増える |
| PROP-TEL-003 | 端末が消した番号は、大阪の複製から必ず読める。または、捨てたと申告されている |
| PROP-TEL-004 | 索引で絞った検索と、すべてを読む検索結果が一致する |
| PROP-TEN-010 | 2 つ以上のテナントを混ぜた列で、検索・証拠・照合が混ざらない |

- **障害注入**：確定の前後で `event-processor` を止める。担当を 2 つ同時に動かし、古い方が書けない。応答を捨てる。
- **漏洩テスト**：合成のシークレットを入れ、DT-TEL-001 の行 6 に届く前に端末でマスクされていることを確認する。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E6 | `device-gateway` | 契約、上限、3 つの経路、2 段の応答 |
| E6 | `event-processor` | 番号の範囲、時刻、確定、`owner_epoch` |
| E6 | `columnar-store-and-search` | ファイルの形式、索引、コンパクション、検索の上限 |
| E6 | `retention-tiers` | 30 日の消去、解約の消去（法務：L2） |
| E6 | `loss-reconciliation` | `stream_manifest`、DT-TEL-003、テナントへの表示 |
| E6 | `evidence-copy`（新しい候補） | 証拠のコピーと 1 年の保持（法務：L2・L8） |
| E6 | `cloud-redaction-check`（新しい候補） | DT-TEL-001 の行 6 と通知 |
| E13 | `resend-after-outage` | `stored_through`、大阪への切り替え後の再送 |

## 10. 未決の問い（intent へ）

PM の問いは、2026-12-23 にいったん推奨どおりに決めた（[intent.md](../intent.md) の「PM の確認済みの決定」）。残るのは、法務の結論と計測を待つものである。

| 問い | 決定か推奨 | 決める人 |
| --- | --- | --- |
| 検知の前後の記録を、30 日を超えて 1 年残してよいか | 残す。検知 1 件に 1,000 件まで。社員向けの一覧に書く。結論までは切っておく | PM、法務（L2・L8） |
| 端末が捨てた数と欠けた数をテナントに表示するか | 表示する。隠すと、調査の漏れに気づけない | PM |
| テナントが検索の記録（誰が誰を調べたか）を見られるか | 見られる。監査の役割だけ | PM、法務（L1） |

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：DT-TEL-001〜003、PROP-TEL-001〜004、PROP-TEN-010 を 2.2 節と 2.2.1 節の G に追加する。接頭辞 `DT-TEL`・`PROP-TEL`・`REQ-TEL` は新しい。
- **runbooks**：`detection_lost`・`remasked`・`contract_unknown`・`seq_conflict` のアラート。照合の確定が 4 日後になること。
- **data-model（Aurora）**：

| 表 | 主な列 |
| --- | --- |
| `event_streams` | `tenant_id`、`device_id`、`stream_id`、`kind`、`partition_no`、`accepted_ranges`、`stored_through` |
| `partition_checkpoints` | `partition_no`、`owner_epoch`、トピックごとの位置、範囲のコピーの場所 |
| `event_segments` | `tenant_id`、`segment_id`、`hour_start`、`state`、`object_key`、`row_count`、`checksum`、`replicated_at` |
| `stream_manifests` | `tenant_id`、`device_id`、`stream_id`、`hour_start`、`seq_from`、`seq_to`、`generated`、`dropped_ranges` |
| `loss_reconciliations` | `tenant_id`、`device_id`、`day`、`result`、`missing`、`dropped`、`rejected`、`finalized_at` |
| `evidence` | `tenant_id`、`detection_id`、`object_key`、`event_count`、`truncated_count`、`expires_at` |

- `accepted_ranges` の作業中の値は `event-processor` の手元に置き、分割ごとに S3 へまとめてコピーする。`event_streams` の列は、画面と照合のための値で、1 時間ごとに書く。
- **MSK のトピック**：`detections`、`events-live`、`events-backlog`、`correlation-input`（どれも 96 に分ける）。ハートビートと健康の報告は `device-health`（12 に分ける。[observability.md](observability.md)）。
