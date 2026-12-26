# Data model: 端末内

端末に残るものと、メモリだけにあるもの。同期の部分の形は [sync-and-offline.md](../sync-and-offline.md) の 4.10 節、施錠は [ADR-0010](../../decisions/0010-unlocked-state-and-lock.md)、スマートフォンの DB は [ADR-0051](../../decisions/0051-mobile-local-store-and-fill-index.md)。

書き込み元は、その端末のクライアントだけ。**サーバーは、どれも読み書きできない**（同期で渡したものを、端末が確認してから置く）。

## 1. 同期の保存先（拡張とスマートフォンに共通）

```mermaid
erDiagram
    local_items ||--o| base : "before the edit"
    local_items ||--o{ queue : "unsent edits"
    local_items ||--o| staged : "received while locked"
    headers ||--o{ local_items : "verified by"
    rosters ||--o{ headers : "who may sign"

    local_items {
        blob vault_id PK
        blob object_id PK
        int object_rev
        blob sealed_content
        blob sealed_item_key
        text accepted_state
    }
    base {
        blob object_id PK
        blob sealed_content
    }
    queue {
        blob op_id PK
        blob sealed_operation
    }
    staged {
        blob object_id PK
        blob sealed_content
    }
    headers {
        blob vault_id PK
        int manifest_rev PK
        blob header
    }
    rosters {
        blob document_hash PK
        blob document
    }
```

| 保存先 | 中身 | 端末のディスクを盗んだ者に見えるか |
| --- | --- | --- |
| `local_items` | 同期した暗号文とラップ済みの鍵、サーバーが受けた印（パスキーの BS の元） | 見えない。ID、番号、大きさは見える |
| `base` | 未送信の変更がある項目の、変更前の暗号文 | 同上 |
| `queue` | 未送信の変更。`ak/local-store` の鍵で封印する | 見えない。件数は見える |
| `staged` | 施錠の間に受けた変更。**未確認** | 見えない |
| `headers` | 確認したヘッダー 7 日ぶん。観測した最大の番号、`restore_epoch`、`last_verified_sync_at` | 見える。秘密を含まない |
| `rosters` | 名簿と権限の表 | **見える。** 同僚の ID、役割、照合の有無。名前とメールアドレスは入っていない |

- サーバーの表と名前が重なっていたローカルの `items` を `local_items` に改めた。
- `headers` の最大の番号は、上げるだけである。戻せる者は端末のファイルを書ける者で、保護の対象にしない。
- 組織の人の表示名とメールアドレスは、画面のためにサーバーから取り、メモリにだけ置く。

## 2. 端末ごとの値

| 値 | 拡張 | iOS・Android | 秘密か |
| --- | --- | --- | --- |
| `local_wrap`（AK の封印、塩、KDF の番号） | 保存の場所 | 共有の DB。さらに OS の鍵でラップする | **推測の材料** |
| `device_wrap`（AK の封印） | なし | 共有の DB | `device_unlock_key` がなければ開かない |
| `device_unlock_key` | なし | Keychain・Keystore。生体か端末のパスコード | **秘密** |
| `fill_index`（1 つの暗号文） | なし | 共有の場所のファイル | 暗号文 |
| セッションの秘密 | 保存の場所 | Keychain・Keystore | **秘密。** 得られるのは暗号文と「読める」列だけ |
| 既知の端末の印 | 保存の場所 | Keychain・Keystore | 知らない端末の枠を外せるだけ |
| `max_ak_epoch`、`max_ksf_id`、固定した自分の指紋 | 保存の場所 | 共有の DB | 秘密ではない |
| 登録の最後の通と包み（14 日） | `ak/local-store` で封印して保存の場所 | 同じく共有の DB | 暗号文。復旧で失った変更を再送する |
| `next_attempt_at`、最後の 426 の種類と時刻 | 保存の場所 | 共有の DB | 秘密ではない |
| 送る前の監査の申告（1,000 件） | `ak/local-store` で封印する | 同じ | 暗号文。`legal.org_client_events_enabled` の後だけ |
| `diagnostics`（200 件） | `ak/local-store` で封印する | 同じ | 暗号文。項目の ID を含む |
| `telemetry_consent`、外部へ送る同意 | 保存の場所 | 共有の DB | 秘密ではない |
| 施錠の時間などの設定 | 保存の場所 | 共有の DB | 秘密ではない |

- `ak/local-store` の下に追加した 3 つ（登録の最後の通、監査の申告、診断）は、新しいラベルを作らず、`local-record` の文脈に行の ID を入れて分ける。これでよいかは、暗号担当が確認する。

## 3. Web

置くのは、IndexedDB の未送信の列だけ（[ADR-0048](../../decisions/0048-web-client-containment.md)）。暗号文のコピー、`local_wrap`、名簿を置かない。セッションは `HttpOnly` のクッキー。

- だから、**Web はオフラインで開けない。** サーバーが止まると、Web だけの利用者は読めない。
- `max_ak_epoch` などの「前に見た値」も置かないので、**Web は開くたびに「初めての端末」である。** ADR-0002 の「新しい端末の最初のログインで分からないこと」が、毎回当てはまる。
- 未送信の列を開くラップ済みの鍵も、ここには残らない。閉じている間に別の端末で `account_rekey` をした時は、サーバーに 14 日残る封印（`web_store_key_wraps`）で開く（[crypto-core.md](../crypto-core.md) の 4.7 節）。どの鍵で開くかを選べるように、列には、作った時の端末の ID と `ak_epoch` を付ける。

## 4. メモリだけにあるもの

| もの | 消える時 |
| --- | --- |
| AK、`collection_key`、開いた `item_key` | 施錠。`vault-core` の中で上書きする |
| 復号した一覧、検索用索引 | 施錠 |
| 復号した 1 件の値 | 画面を離れた時、入力が終わった時 |
| `lock_deadline`、クリップボードに入れた値のハッシュ | 施錠、30 秒 |
| 入力の経路（接続、`origin`、`documentId`、祖先、期限） | 期限か、画面の移動 |

- 例外は `storage.session` の `account_key` と `lock_deadline` だけで、背後のページが止まるブラウザに限る。暗号担当の承認（CR-40。未承認）まで使わない（[ADR-0046](../../decisions/0046-extension-key-holding-context.md)）。
- 消し切れるとは言わない。JavaScript の文字列、入れ替え領域、WebAssembly のメモリのコピーに残りうる。

## 5. 端末を外した時

| 場面 | 消えるもの |
| --- | --- |
| 利用者がログアウトした | この文書のすべて。`queue` が残っていれば、先に通知する |
| 別の端末から外した、アカウントを消した | 次につながった時に、上と同じ。`queue` も消える。**つながらなければ消えない** |
| 別の端末でマスターパスワードを変えた、回復した。運用者がすべてのセッションを切った | 何も消さない。ログインし直した時に、`local_wrap` を新しいものに替える |
| コレクションの担当から外れた | 署名付きの権限の表で確認してから、そのコレクションの行と鍵 |
| 本システムがアカウントを止めた | 何も消さない。ローカルの保管庫は読める |
| 別の端末で `account_rekey` した | ログインし直した後の 1 回の書き込みで、`queue` をラップし直し、新しい `local_wrap`・`device_wrap`・`max_ak_epoch` を置き、古いラップ済みの鍵を消す |

> 2026-12-24 の注記：前は、ほかの端末でマスターパスワードを変えた時の行がなく、[login-and-sessions.md](../login-and-sessions.md) の 4.6 節は、手元を消すとしていた。`queue` にある、送る前のパスワードも消えた。
