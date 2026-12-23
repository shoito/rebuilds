# Data model: 暗号文の中の形

項目の `sealed_content` の中に入るものの形。**サーバーは、この文書の列を 1 つも読めない。** ここに書くのは、クライアント 4 種が同じ形で読み書きするためである。封の形は [crypto-core.md](../crypto-core.md) の 4.4 節。

- 中身は CBOR。詰めを足して 1 KiB の段にそろえてから封じる。
- 知らない項目名は捨てずに残し、書き戻す。古いクライアントが、新しい項目を消さないためである。
- **ここの値を、同じ名前で API や表に出さない。** サーバーの列を足す変更は、[ADR-0002](../../decisions/0002-key-hierarchy-and-server-knowledge.md) の表と一緒に出す。

## 1. 項目の種類

種類も暗号文の中にある。サーバーから見ると、どれも同じ `vault_items` の 1 行である。

```mermaid
flowchart TB
    obj["vault_items の 1 行<br/>サーバーには区別できない"]
    obj --> user["利用者の項目"]
    obj --> sys["本システムが使う項目"]
    user --> login["ログイン・カード・個人の情報・メモ"]
    user --> keep["競合の控え"]
    sys --> ps["個人の保管庫：<br/>設定、確かめた公開鍵、<br/>フォルダ、検査の結果"]
    sys --> os["settings のコレクション：<br/>同等のドメインの組"]
    sys --> oa["admin のコレクション：<br/>グループ、コレクションの名前、<br/>変えるべき一覧、監査の鎖の先頭"]
    sys --> cs["各コレクション：<br/>そのコレクションの名前"]
```

## 2. 利用者の項目

共通：

| 名前 | 中身 | 決めた文書 |
| --- | --- | --- |
| `type` | 種類 | この工程 |
| `name`、`notes`、`folder_id`、`favorite` | | 同 |
| `username`、`password`、`password_changed_at` | `password_changed_at` は端末の時刻 | [import-export-and-health.md](../import-export-and-health.md) |
| `urls[]` | 値、足した時刻 | [autofill.md](../autofill.md) |
| `trusted_apps[]` | パッケージ名、証明書の指紋、認めた時刻 | 同 |
| `totp` | **サイトの** TOTP の種、方式、桁、秒 | [web-client-and-extension.md](../web-client-and-extension.md) |
| `passkeys[]` | 下の表。5 つまで | [passkeys.md](../passkeys.md) |
| `replaced[]` | 普通に変えた前の値。10 件 | [ADR-0027](../../decisions/0027-history-trash-and-long-offline.md) |
| `conflict[]` | 競合で負けた値。10 件に数えない。利用者が確かめるまで消さない | 同 |
| `draft` | 生成した値の下書き。生成の時刻、入れたホスト | [ADR-0040](../../decisions/0040-save-prompt-and-draft-first.md) |
| `trashed_at` | ゴミ箱に入れた時刻 | ADR-0027 |
| `import_id`、`imported_from` | 取り込みの印 | import-export-and-health.md |

`passkeys[]` の 1 件：`credential_id`、`rp_id`、`rp_name`、`user_handle`、`user_name`、`display_name`、`private_key`、`discoverable`、`created_at`、`last_used_at`、`site_says_unused`。

- `private_key` は、`vault-core` から外へ返す口がない。
- 競合の時は、項目の中の値ごとに統合する（DT-SYNC-001）。`passkeys[]` は、違う鍵なら両方を残す。
- 1 項目 64 KiB まで。収まらない時は `replaced` の古いものから消し、それでも収まらなければ `conflict` を「競合の控え」の項目へ移す。

## 3. 本システムが使う項目

| 項目 | 置き場所 | 中身 | 読める人 |
| --- | --- | --- | --- |
| 個人の設定 | 個人の保管庫 | `equivalent_hosts`、`never_save_hosts`、`fill_disabled_hosts` | 本人 |
| 確かめた公開鍵 | 個人の保管庫 | アカウントの ID、指紋、確かめた時刻と方法。組織の起点の指紋も | 本人。**ここに置くので、サーバーが後から指紋をすり替えると気づける** |
| フォルダ | 個人の保管庫 | フォルダの ID と名前 | 本人 |
| 検査の結果（`health_results`） | 調べた人の個人の保管庫。**組織の項目の結果もここ** | 項目の ID、調べた日、結果。1 つの項目に 1,500 件 | 本人 |
| 組織の設定 | `settings` のコレクション | `equivalent_hosts`。目録に管理者の署名 | 全部のメンバー |
| 管理用の控え | `admin` のコレクション | グループ、コレクションの名前の控え、変えるべきパスワードの一覧と済んだ印、監査の鎖の先頭 | 所有者と管理者 |
| コレクションの名前 | 各コレクション | 名前、説明 | そのコレクションを開ける人 |

- 検査の結果がまとめて 1 つの項目に入るので、「どの項目が漏えいしていたか」を、サーバーは更新の時刻からも当てられない（[ADR-0061](../../decisions/0061-health-results-in-system-items.md)）。
- 管理用の控えは、監査の画面で名前を当てるのにも使う。

## 4. 書き出しのファイル

利用者のディスクに出るファイル。形は import-export-and-health.md の 4.3 節（[ADR-0060](../../decisions/0060-portable-encrypted-export.md)）。

| 部分 | 区分 |
| --- | --- |
| 見出し：形式の番号、`suite`、KDF の番号、塩、書き出しの ID、部分の数、作った日 | 平文 |
| 部分 1…n | 暗号文。書き出しのパスワードから Argon2id で開く |

- **サーバーの守りが 1 つも効かない。** 種も、回数の上限も、2 段階のログインも関わらない。ファイルを手に入れた者は、手元で推測できる。守りは、書き出しのパスワードの強さだけである。
- 平文の書き出し（P22）は、何の守りもない。
