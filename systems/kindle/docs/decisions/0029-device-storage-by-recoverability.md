---
status: proposed
date: 2026-12-23
---

# ADR-0029: 端末の保管を、失えないものと作り直せるものに分ける

## Context

- 端末の保管は、オフラインで読むための正本である。中身は、暗号化した本、ライセンス、位置、メモ、まだ送っていない記録、改ページ位置のキャッシュに分かれる。失ったときの重さが違う。
- メモは、送る前に消えると取り戻せない。改ページ位置のキャッシュは、消えても作り直せる。
- SQLite の WAL モードは、`synchronous=NORMAL` だと、電源が落ちたときに確定した取引が戻ることがある。`FULL` では残る（[SQLite の説明](https://www.sqlite.org/pragma.html)、2026-12-23 に確認）。
- OS は、アプリの保管を利用者のクラウドへコピーし、別の端末へ戻すことがある。端末の鍵は取り出せない設定なので（[ADR-0006](0006-licence-and-rights-protection.md)）、戻した先ではライセンスを開けない。端末の ID と通し番号（[ADR-0004](0004-reading-state-sync.md)）が 2 台で重なる。

## Options

1. **失えない DB、作り直せる DB、本の部分のファイルの 3 つに分け、OS のコピーから外す**
2. 1 つの DB にすべてを入れる
3. OS のコピーに任せ、戻したときに直す

## Decision

1 を採用する。

| 保存先 | 中身 | 書き方 |
| --- | --- | --- |
| `user.sqlite` | 本棚、ライセンス、位置、メモ、未送信の記録、設定 | WAL、`synchronous=FULL`。画面に「保存した」と出すのは確定後 |
| `cache.sqlite` | 改ページ位置のキャッシュ、表紙の一覧、取得の途中の記録 | WAL、`synchronous=NORMAL`。壊れたら消して作り直す |
| `parts/<hash>` | 暗号化した本の部分。ハッシュが名前 | 別の名前で書き、ハッシュを確認してから名前を変える |

- 解いた本文、絵にしたページ、検索語を、ファイルにも `cache.sqlite` にも書かない。メモリだけに置く。
- どの保存先も OS のファイルの保護をかける（iOS は [completeUntilFirstUserAuthentication](https://developer.apple.com/documentation/foundation/fileprotectiontype/completeuntilfirstuserauthentication)、Android は OS の標準の暗号化）。
- どの保存先も OS のクラウドのコピーと端末間の移動から外す（iOS は [isExcludedFromBackup](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup)、Android は [getNoBackupFilesDir](https://developer.android.com/identity/data/autobackup)）。新しい端末は、登録して同期で受け取る。
- 端末の鍵がないのに `user.sqlite` があるときは、新しい端末として登録し直す。メモと未送信の記録は、新しい端末の ID で再送する。
- SQLite を汎用部品として使う。ADR-0001 の分類の表に 1 行足す必要がある。

2 は、控えの破損がメモを巻き込む。3 は、戻した先で本が開けず、端末の ID が重なって位置の記録が混ざる。

## Consequences

- 良くなること：控えを気にせず消せる。端末が替わっても、記録が混ざらない。
- 引き受けるコスト：同期を止めた読者（[ADR-0012](0012-reading-history-privacy.md)）のメモは、端末をなくすと戻らない。止める画面で、そのことを事前に伝える。
- `FULL` の書き込みは遅い。位置の書き込みは、次の画面を出した後に行う。

## Confirmation

- PROP-READ-001：書き込みの任意の点で電源を落としても、「保存した」と出したメモが残る。
- `cache.sqlite` を消した後、位置・メモ・本が変わらない。
- 漏れの経路の表に、3 つの保存先の「本文の文字」の行を追加する。`user.sqlite` に入ってよい本文は、`Anchor` の控えと、読者が選んだ文だけ。
