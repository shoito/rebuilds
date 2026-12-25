# Data model: 暗号文の内部構造

項目の `sealed_content` の中に入るものの形。**サーバーは、この文書の列を 1 つも読めない。** ここに書くのは、クライアント 4 種類が同じ形で読み書きするためである。封印の形は [crypto-core.md](../crypto-core.md) の 4.4 節。

- 中身は CBOR。詰めを追加して 1 KiB の段階にそろえてから封印する。
- 知らない項目名は捨てずに残し、書き戻す。古いクライアントが、新しい項目を消さないためである。
- **ここの値を、同じ名前で API や表に出さない。** サーバーの列を追加する変更は、[ADR-0002](../../decisions/0002-key-hierarchy-and-server-knowledge.md) の表と一緒に出す。

## 1. 項目の種類

種類も暗号文の中にある。サーバーから見ると、どれも同じ `vault_items` の 1 行である。

```mermaid
flowchart TB
    obj["vault_items の 1 行<br/>サーバーには区別できない"]
    obj --> user["利用者の項目"]
    obj --> sys["本システムが使う項目"]
    user --> login["ログイン・カード・個人情報・メモ"]
    user --> keep["競合コピー"]
    sys --> ps["個人の保管庫：<br/>設定、確認した公開鍵、<br/>フォルダー、検査結果"]
    sys --> os["settings のコレクション：<br/>同等のドメインの組"]
    sys --> oa["admin のコレクション：<br/>グループ、コレクションの名前、<br/>変えるべき一覧、監査ログのハッシュチェーンの先頭"]
    sys --> cs["各コレクション：<br/>そのコレクションの名前"]
```

## 2. 利用者の項目

共通：

| 名前 | 中身 | 決めた文書 |
| --- | --- | --- |
| `type` | 種類 | この工程 |
| `name`、`notes`、`folder_id`、`favorite` | | 同 |
| `username`、`password`、`password_changed_at` | `password_changed_at` は端末の時刻 | [import-export-and-health.md](../import-export-and-health.md) |
| `urls[]` | 値、追加した時刻 | [autofill.md](../autofill.md) |
| `trusted_apps[]` | パッケージ名、証明書の指紋、認めた時刻 | 同 |
| `totp` | **サイトの** TOTP のシークレット、方式、桁、秒 | [web-client-and-extension.md](../web-client-and-extension.md) |
| `passkeys[]` | 下の表。5 つまで | [passkeys.md](../passkeys.md) |
| `replaced[]` | 普通に変えた前の値。10 件 | [ADR-0027](../../decisions/0027-history-trash-and-long-offline.md) |
| `conflict[]` | 競合で採用されなかった値。10 件に数えない。利用者が確認するまで消さない | 同 |
| `draft` | 生成した値の下書き。生成の時刻、入れたホスト | [ADR-0040](../../decisions/0040-save-prompt-and-draft-first.md) |
| `trashed_at` | ゴミ箱に入れた時刻 | ADR-0027 |
| `import_id`、`imported_from` | 取り込みの印 | import-export-and-health.md |

`passkeys[]` の 1 件：`credential_id`、`rp_id`、`rp_name`、`user_handle`、`user_name`、`display_name`、`private_key`、`discoverable`、`created_at`、`last_used_at`、`site_says_unused`。

- `private_key` は、`vault-core` から外へ返す口がない。
- 競合の時は、項目の中の値ごとに統合する（DT-SYNC-001）。`passkeys[]` は、違う鍵なら両方を残す。
- 1 項目 64 KiB まで。収まらない時は `replaced` の古いものから消し、それでも収まらなければ `conflict` を「競合コピー」の項目へ移す。

## 3. 本システムが使う項目

| 項目 | 置き場所 | 中身 | 読める人 |
| --- | --- | --- | --- |
| 個人の設定 | 個人の保管庫 | `equivalent_hosts`、`never_save_hosts`、`fill_disabled_hosts` | 本人 |
| 確認した公開鍵 | 個人の保管庫 | アカウントの ID、指紋、確認した時刻と方法。組織の起点の指紋も | 本人。**ここに置くので、サーバーが後から指紋をすり替えると気づける** |
| フォルダー | 個人の保管庫 | フォルダーの ID と名前 | 本人 |
| 検査結果（`health_results`） | 調べた人の個人保管庫。**組織の項目の結果もここ** | 項目の ID、調べた日、結果。1 つの項目に 1,500 件 | 本人 |
| 組織の設定 | `settings` のコレクション | `equivalent_hosts`。マニフェストに管理者の署名 | すべてのメンバー |
| 管理用バックアップ | `admin` のコレクション | グループ、コレクションの名前のバックアップ、変えるべきパスワードの一覧と済んだ印、監査ログのハッシュチェーンの先頭 | 所有者と管理者 |
| コレクションの名前 | 各コレクション | 名前、説明 | そのコレクションを開ける人 |

- 検査結果がまとめて 1 つの項目に入るので、「どの項目が漏えいしていたか」を、サーバーは更新時刻からも適用できない（[ADR-0061](../../decisions/0061-health-results-in-system-items.md)）。
- 管理用バックアップは、監査の画面で ID を名前に変換するのにも使う。

## 4. 書き出しのファイル

利用者のディスクに出るファイル。形は import-export-and-health.md の 4.3 節（[ADR-0060](../../decisions/0060-portable-encrypted-export.md)）。

| 部分 | 区分 |
| --- | --- |
| ヘッダー：形式の番号、`suite`、KDF の番号、塩、書き出しの ID、部分の数、作った日 | 平文 |
| 部分 1…n | 暗号文。書き出しのパスワードから Argon2id で開く |

- **サーバーの保護が 1 つも効かない。** シードも、回数の上限も、2 段階認証も関わらない。ファイルを手に入れた者は、ローカルで推測できる。対策は、書き出しのパスワードの強さだけである。
- 平文の書き出し（P22）は、何の保護もない。
