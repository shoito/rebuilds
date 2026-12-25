# Data model: ローカルの更新と診断

2 つの保存先と切り替え、起動の試行、アプリのマニフェストのコピー、同意、性能の記録、異常終了の記録。振る舞いは [app-update-and-delivery.md](../app-update-and-delivery.md)・[telemetry-and-observability.md](../telemetry-and-observability.md)、方針は [ADR-0011](../../decisions/0011-app-update-and-rollback.md)・[ADR-0069](../../decisions/0069-version-slots-and-fixed-launcher.md)・[ADR-0073](../../decisions/0073-single-writer-for-slot-switching.md)・[ADR-0078](../../decisions/0078-telemetry-events-and-consent.md)。

- SQLite は使わない。`launcher` は小さく保ち、DB の部品に依存させない。
- 書き込み元は、ファイルごとに `launcher`・`updater`・`main`・`crash-reporter` のどれか 1 つである。

## 1. ER 図

```mermaid
erDiagram
    slots_json }o--|{ version_dir : "current and previous"
    staged_json |o--|| version_dir : "next"
    version_dir ||--o| good_mark : "started well"
    version_dir ||--o{ attempts_log : "tried"
    consent_json ||--o{ send_queue : "allows"
    crash_summary }o--|| consent_json : "sent only with consent"

    slots_json {
        int format
        text current_version
        text previous_version
        json avoided
    }
    staged_json {
        int format
        text version
        bytes bundle_sha256
    }
    version_dir {
        text version PK
    }
    good_mark {
        text version PK
        int good_at
    }
    attempts_log {
        int seq PK
        text version
        text outcome
    }
    consent_json {
        int format
        text telemetry_answer
        text crash_answer
    }
    send_queue {
        text file_name PK
        int day
    }
    crash_summary {
        text crash_id PK
        int occurred_at
    }
```

## 2. 更新

アプリの保存先 `<APP>`（利用者ごとの導入の場所）の下にある。利用者のデータの場所 `<DATA>` とは別で、バージョンを消してもデータは消えない。

| ファイル | 書き込み元 | 中身 | 書き方 | 上限と消す時 |
| --- | --- | --- | --- | --- |
| `slots.json` | `launcher` | `format`、`current`、`previous`、`avoided`（番号の一覧） | 置き換え | `avoided` は、`current` より古い番号を外す |
| `staged.json` | `updater` | `format`、番号、バンドルのハッシュ、マニフェストの `avoid`、結果を送り終えた試みの番号 `reported_attempt_seq` | 置き換え | 次の更新で上書き |
| `good/<番号>` | `main` | 「良い」の時刻 | 1 回だけ作り、流す | `versions/<番号>/` と一緒に `updater` が消す |
| `attempts.log` | `launcher` | 1 行に 1 つ：番号、始まり、OS の起動の ID、拡張なしか、終わり方、CRC | 追記。始まりを流してから本体を起こす | 最新 100 件。起動時に書き直す |
| `versions/<番号>/` | `updater` | 本体。2 つで約 1 GB | `incoming/` から名前を変える | 2 つまで。現在の番号が「良い」になった後、次を置く前に 1 つ前を消す |
| `incoming/` | `updater` | 取っている途中 | 番号ごと | 確認に落ちた物はすぐ。ほかは 7 日 |
| `tuf/app-repo/` | `updater` | 信じている `root`、最後のマニフェスト、最大の署名時刻 | [ext-repo](extensions-local.md) と同じ | 置き換え |

- `slots.json` が読めなければ、`good/` の印のある中で最も新しい `versions/` を起動し、`avoided` は `attempts.log` の「戻した」の行から作り直す。前のコピーは持たない。避けるべき番号を指していることがあるからである。
- `attempts.log` の末尾が壊れていれば、その 1 行だけを捨てる。1 回の試行を数え落とすと、ロールバックが 1 回遅れるだけで、逆向きの誤りにはならない。
- `slots.json` の形は、`launcher` が変わる時だけ変える。本体の形式の番号とは別である。
- 「良い」は 1 回の起動ごとではなく、番号ごとに 1 つの印とする。印のある番号が後で落ちても、自動では戻さない（ADR-0011）。

## 3. 計測と異常終了

`<DATA>/diagnostics/` の下にある。

| ファイル | 書き込み元 | 中身 | 上限と消す時 |
| --- | --- | --- | --- |
| `consent.json` | `main` | `format`、目的 2 つの答えと日付、表示した一覧の番号、識別子、作った日 | 識別子は 90 日で作り直し、拒否したらすぐ消す。壊れたら「答えていない」 |
| `queue/` | `main` | 送る前の計測 | 1 MB・7 日。拒否したらすぐ消す |
| `perf/<日>.bin` | `main` | 段階ごとの遅れの分布 | 20 MB・7 日 |
| `crash/<ID>.json` | `crash-reporter` | `CrashSummary`（ビルドの ID、アドレスの列、例外の種類） | 20 件・30 日 |
| `crash/tmp/` | `crash-reporter` | メモリのコピー | 要約の後すぐ、長くても 10 分。起動時にも消す |
| `logs/<プロセス>-<日>.log` | そのプロセス | 動きの記録。本文とパスを書かない（ADR-0013） | プロセスの種類ごとに 20 MB・7 日（[ADR-0034](../../decisions/0034-local-stores-one-writer-per-file.md)） |

- 更新の結果は、待ちを作らずに `updater` が送る。送れなければ、`attempts.log` から次の起動で 1 回だけ再送する。送り終えた所は `staged.json` に残す。端末の識別子は付けない（[ADR-0080](../../decisions/0080-service-sli-without-device-ids.md)）。
- `crash/<ID>.json` の `<ID>` はローカルだけの番号で、送る物に入れない。
