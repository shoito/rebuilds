# Data model: login-keyservice の保存先

OPAQUE のシードと秘密鍵の保存先。RDB ではなく、`prod` と別の AWS アカウント（`login-keys`）にある。振る舞いは [login-and-sessions.md](../login-and-sessions.md) の 4.2 節、分ける理由は [ADR-0003](../../decisions/0003-login-with-opaque-and-kdf.md) と [ADR-0078](../../decisions/0078-accounts-network-and-separation-of-duties.md)。

**この保存先と DB の 2 つを同じ者が取ると、弱いマスターパスワードの推測が始まる。** この分け方の効き目は、まだ独立した暗号のレビューを受けていない（CR-11）。

## 1. つながり

`prod` から届くのは、計算の API 1 つだけである。

```mermaid
flowchart LR
    api["account-api（prod）"]
    db[("Aurora（prod）<br/>opaque_records")]
    subgraph lk["login-keys のアカウント"]
        task["login-keyservice のタスク<br/>メモリに開いたシードと、上限の表"]
        wrap["ラップした秘密の保存先<br/>東京と大阪"]
        kms["KMS の鍵<br/>マルチリージョン"]
    end
    media["ネットワーク外の媒体<br/>3 つ目のコピー"]

    api -->|"目隠しした値と登録の記録"| task
    api --> db
    wrap -->|"起動時だけ読む"| task
    kms -->|"起動時だけ開く"| task
    media -.->|"2 人の立ち会いで復元"| wrap
```

## 2. 保存するもの

`prod` のサーバーは、どれも読めない。「読めるもの」の列は、`login-keyservice` のタスクから見た区分である。

| もの | 形 | 置き場所 | 読めるもの | 寿命 |
| --- | --- | --- | --- | --- |
| `oprf_seed`（`seed_epoch` ごと） | 64 バイト。KMS の鍵でラップする | `login-keys` の東京と大阪。3 つ目は媒体 | タスクのメモリだけ | **周期で替えない**（[ADR-0074](../../decisions/0074-key-inventory-and-rotation.md)）。`seed_epoch` を参照する `opaque_records` が 0 になってから、14 日たったら消す |
| 鍵交換の秘密鍵 | 同上 | 同上 | 同上 | 同上 |
| 途中の状態を封印する鍵 | タスクが共有する AES-256-GCM の鍵 | `login-keys` の KMS でラップする。大阪とは分ける（仮） | 同上。起動時だけ開く | タスクの入れ替えの時に替え、新旧を 2 分以上重ねる（仮。間隔は未定）。暗号担当（CR-11）と Ops の確認待ち（DOC-079。[security.md](../security.md) の 6 節） |
| `seed_epoch` の一覧 | 番号、作った日、状態（`current`・`migrating`・`retired`） | 同上 | 秘密ではない | 消さない |
| 使用の記録 | 口の名前、結果、時間だけ | `log-archive` | 秘密ではない | 1 年（仮） |

- ラップした秘密を置く保存先（Secrets Manager か S3）は決まっていない。`login-keyservice-custody`（E3）で決める。
- 14 日は、バックアップの保持（[ADR-0080](../../decisions/0080-short-backup-retention.md)）に合わせる。戻した DB には、まだ移っていない人の登録がある。2026-12-24 に追加した。前は 0 になったらすぐ消すとしていて、戻した時に、その人たちの正しいマスターパスワードが使えなくなった。
- シードを読む API、書き出す口、値を画面に出すツールはない（[ADR-0075](../../decisions/0075-operator-access-and-split-of-secrets.md)）。
- **失うと、マスターパスワードで誰も開けなくなる。** 開いている端末、PRF のパスキー、回復コードは残る。

## 3. メモリだけにあるもの

| もの | 大きさ | 消える時 |
| --- | --- | --- |
| 開いたシードと秘密鍵 | 100 バイトほど | タスクの終わり |
| 識別子ごとの上限の表 | 100 万の識別子まで。1 件 32 バイトと置いて約 32 MB（仮） | タスクの終わり。あふれたら古いものから捨てる |
| 1 回の計算の途中の値 | — | 計算の終わり |

- 上限の表をメモリにだけ置くのは、`prod` の DB を取った者が数を戻せないようにするためである（ADR-0019）。タスクを起こし直すと数は 0 に戻る。
- タスク数が増えると、上限の合計も増える。4 つに固定する。

## 4. 届かないもの

- **メールアドレス**：ない人への偽の応答では、`account-api` が作った HMAC だけが届く。
- **マスターパスワード、`export_key`**：目隠しした値と、証明だけが届く。
- **AK のラップ済みの鍵、中身の暗号文、名簿**：経路がない。
- 登録の記録と `credential_id` は、計算のたびに届く。置かない。

## 5. 大阪

同じ鍵の素材の KMS の鍵で、大阪でも開く。待機ではなく、合成のアカウントで 5 分ごとに計算させる（[ADR-0079](../../decisions/0079-osaka-warm-standby-and-reopen-order.md)）。検証環境は別のシードを使う。
