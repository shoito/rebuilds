# Data model: 計測・更新の結果・CI

サーバーに届く計測、異常終了、更新の結果、記号の表、CDN の記録の集計、監視用端末の結果、CI の測定。振る舞いは [telemetry-and-observability.md](../telemetry-and-observability.md)・[performance-and-capacity.md](../performance-and-capacity.md)、方針は [ADR-0013](../../decisions/0013-telemetry-and-privacy.md)・[ADR-0078](../../decisions/0078-telemetry-events-and-consent.md)・[ADR-0080](../../decisions/0080-service-sli-without-device-ids.md)・[ADR-0081](../../decisions/0081-latency-marks-and-paired-gate.md)・[ADR-0084](../../decisions/0084-aws-accounts-and-network.md)。

- 2 節は `telemetry` のアカウントの S3 と Athena。RDB ではない。書くのは `telemetry-intake` と、1 時間ごとの集計だけである。
- **`update_results` は Aurora に置かない。** 受け口は `telemetry` にあり、`telemetry` は `prod` と経路を持たない（ADR-0084）。

## 1. ER 図

線は、同じ値で結べることを示す。外部キーはない。

```mermaid
erDiagram
    events ||--o{ metric_rollups : "hourly"
    crashes ||--o{ metric_rollups : "hourly"
    update_result_events ||--o{ update_results : "hourly"
    symbol_files ||--o{ crashes : "build id"
    cdn_metadata_counts ||--o{ update_results : "silence check"
    perf_runs }o--|| ci_machines : "ran on"

    events {
        date day
        text item
        text pseudonym
    }
    crashes {
        date day
        text build_id FK
        text signature
    }
    metric_rollups {
        date day PK
        text app_version PK
        text item PK
        int bucket PK
    }
    update_result_events {
        timestamp received_hour
        text version
        text result
    }
    update_results {
        timestamp hour PK
        text version PK
        text result PK
        bigint count
    }
    symbol_files {
        text build_id PK
        text component PK
        date delete_on
    }
    cdn_metadata_counts {
        timestamp hour PK
        bigint held_version PK
        bigint count
    }
    perf_runs {
        text run_id PK
        text machine FK
        text scene
    }
    ci_machines {
        text name PK
    }
```

## 2. `telemetry` の S3 と集計

| 名前 | 列 | 分け方 | 量（S1） | 消す時 |
| --- | --- | --- | --- | --- |
| `events` | 日、一覧の番号、識別子（負荷の項目 `ext_load` には付けない）、アプリの番号、OS、マシンの等級、項目、値 | 日。Parquet | 日 60 万件・約 180 MB（圧縮前） | 90 日 |
| `crashes` | 日、組（アドレスの列から作る `signature`）、ビルドの ID、アドレスの列、例外の種類 | 日 | 日 数十件（見込み） | 90 日 |
| `update_result_events` | 受けた時（1 時間に丸める）、番号、前の番号、OS、CPU、結果、理由コード | 日 | 月 6 万件（3 万台 × 2 回） | 90 日 |
| `metric_rollups` | 日、番号、OS、等級、項目、区間、回数、端末数 | 月 | 日 数千行 | 13 か月 |
| `update_results` | 時、番号、前の番号、OS、CPU、結果、理由コード、数 | 月 | 日 数百行 | 13 か月 |
| `symbol_files` | ビルドの ID、部品、置き場所、消す日 | — | 月 2 リリース × 約 10 部品 | 出してから 13 か月 |

- 更新の結果には、端末の識別子、IP アドレス、受けた細かい時刻、GPU の種類を付けない。同意のある計測と同じリクエストで送らないので、識別子と結べない。同じ端末の 2 つの通知は、2 と数える。
- 拡張の負荷は、20 台に満たないものを集計の表に書かない。
- 消去は S3 の期限の設定で行う。漏れが見つかった日は、その日の生のものと集計を消して作り直す。
- `metric_rollups.端末の数` は、識別子の異なりを数えた後の数だけを持つ。

## 3. CDN の記録（`prod`）

元の行は、時刻、番号、OS、CPU、結果だけ。IP アドレスは書かない。バンドル取得の行は 24 時間で消す。

| 集計 | 列 | 使う所 | 消す時 |
| --- | --- | --- | --- |
| `cdn_metadata_counts` | 時、マニフェスト、持っている番号、数 | ブロックリストの届き、バージョンの広がり | 13 か月 |
| `cdn_app_download_counts` | 時、アプリの番号、OS、CPU、終えた数 | 無応答の計算 | 13 か月 |
| `extension_download_counts` | [拡張と公開](extensions-and-publication.md) の 2.7 節 | 拡張のページ | 13 か月 |

- マニフェストのリクエストの元の行は、集計の後 7 日で消す（この工程の案。ブロックリストの届きを数え直すため）。
- 無応答の計算は、`prod` の取得の数と `telemetry` の `update_results` の両方が必要である。2 つのアカウントの間に経路がないので、どちらも集計を `watch` に書き、そこで計算する（4 節。ADR-0084）。

## 4. `watch`（大阪）

`probe_results`：時刻、監視用端末名、試み（`control_drill`・`tampered_sample`・`update`・`heartbeat`）、番号、結果、かかった時間。自社の 4 台だけなので、端末名を持ってよい。13 か月。

段階的な配布の判定（ADR-0084）のために、次の 2 つも持つ。どちらも 13 か月。

| 名前 | 列 | 書き込み元 |
| --- | --- | --- |
| `rollout_inputs` | 時、元（`prod`・`telemetry`）、番号、OS、CPU、項目（取得の数、更新の結果、同意した端末数、異常終了、キー入力の分布）、値、届いた時刻 | `prod` と `telemetry` の集計。書くだけで、読めない |
| `rollout_judgements` | 時、番号、段階、DT-UPD-004 の行、計算に使った値、欠けた入力、依頼した署名の依頼番号。100% の 7 日後の検定の結果もここに置く | `watch` の判定の部品。追加するだけ |

- 端末の識別子と、生の計測は入れない。

## 5. CI と、リポジトリ内のファイル

| 名前 | 保存先 | 書き込み元 | 中身 | 消す時 |
| --- | --- | --- | --- | --- |
| `perf_runs` | `nonprod` の S3 | 性能のゲート | 実行の ID、コミット、マシン、OS、場面、組の番号、段階ごとの p50・p95・p99、較正の値、無効の理由 | 13 か月 |
| `light_sensor_runs` | リリースの記録（S3） | 測った人 | 日時、マシン、アプリの番号、測った人、200 打の値、較正 | 消さない |
| `injection_runs` | `nonprod` の S3 | 異常終了の注入 | シード、止めた点、結果 | 失敗は 1 年。成功は回数だけを 90 日 |
| `ci_machines` | IaC の定義 | PR | 名前、型番、OS の番号、役割、入れ直した日 | マシンを外した時。Git の履歴に残る |
| 文法の一覧 | アプリのリポジトリ | PR | 言語の ID、出どころ、コミット、条件、WASM の SHA-256、ツールの番号、入れ子の設定 | 同上 |
| `budgets.toml`、`licenses.json`、手動試験の表 | アプリのリポジトリ | PR | 予算の値、同梱物の表示、試験結果 | 同上 |

- 測り直した PR は、両方の行を残す。無効の行も消さず、`invalid_reason` を入れる。
- アプリに入れる文法は、この一覧が正本である。拡張の文法は `extension_version_grammars` が正本で、列の意味を揃えた。
