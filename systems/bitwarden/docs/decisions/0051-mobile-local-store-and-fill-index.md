---
status: proposed
date: 2026-12-23
---

# ADR-0051: スマートフォンのローカル DB は暗号文のまま持ち、入力用索引を暗号化して添える

## Context

スマートフォンでは、本体のアプリのほかに、OS の自動入力の拡張が動く。iOS では別のプロセスで、メモリの上限が本体よりずっと小さい（[App Extension Programming Guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionCreation.html)、2026-12-23 に確認。具体的な値は公式文書で見つけられず**未検証**）。

項目の URL は暗号文の中にあり、開くまで分からない。候補を出すのに、上限の 10,000 項目をすべて開くと、遅く、メモリも使う。

iOS には、候補をキーボードの上に出すための OS の置き場所がある（[ASCredentialIdentityStore](https://developer.apple.com/documentation/authenticationservices/ascredentialidentitystore)、同日に確認）。登録するのは、サイトの識別子と利用者名である。どちらも、本システムが暗号化して守っている中身に当たる。

## Options

1. **暗号文の DB と、暗号化した小さな索引を共有の場所に置く。OS の置き場所には登録しない**
2. 開いた中身を OS の置き場所へ登録し、キーボードに候補を出す
3. 拡張が毎回、全項目を開く

## Decision

1 を採用する。

- **DB**：SQLite に、サーバーから受けた暗号文とラップ済みの鍵をそのまま置く。平文の列は、サーバーも知っている項目（ID、番号、時刻、大きさ）だけにする。DB 全体の暗号化は重ねない。対策は、項目の暗号と OS のファイルの保護で足りる。
- **索引**：ホスト、項目の ID、保管庫の ID、パスキーの RP ID と資格情報の ID だけを持つ。利用者名と項目名は、候補に当たった項目を開いて得る。AK から導いた専用の鍵で、1 つのチャンクとして暗号化する。導出のラベルは [crypto-core.md](../architecture/crypto-core.md) が持つ。
- 索引は、作り直せるバックアップである。壊れたら捨てて、本体のアプリで作り直す。索引に当たっても、DT-FILL-APP の判定は、開いた項目の URL でもう一度行う。
- **バックアップに入れない**：iCloud と Google のバックアップ、端末どうしの移行から外す。新しい端末は、ログインして取り直す。Android は `allowBackup=false` だけでは端末どうしの移行が止まらない（[Auto Backup](https://developer.android.com/identity/data/autobackup)、同日に確認）ので、`dataExtractionRules` でも外す。
- **書き込み元**：同期の結果を書くのは本体だけ。拡張は、未送信の列に追加するだけにする。
- **OS の置き場所**：S1 では使わない。使うと、サイトと利用者名の一覧が保管庫の外に出る。施錠しても残る。候補を選ぶのに 1 回多く触る代わりに、これを避ける。入れるかは PM に確認する（[mobile-clients.md](../architecture/mobile-clients.md) の 10 節）。
- 3 は、項目の多い利用者で遅くなり、落ちる。

## Consequences

- 良くなること：拡張が開くのは、索引 1 つと、選んだ項目だけになる。
- 引き受けるコスト：iOS で、キーボードの上に利用者名が出ない。索引と項目の食い違いを直す処理が必要である。
- 自動入力の拡張が OS に消されても、未送信の列に書き終えたものは残る。

## Confirmation

- 計測：10,000 項目で、拡張の起動から候補まで p95 700 ms、メモリの最大が PoC で決めた上限の 60% 以下。
- 検査：OS の置き場所、バックアップのコピー、移行後の端末に、サイト名と利用者名がない。
- 性質（PROP-MOB-001）：任意の古い・壊れた索引で、候補の判定が索引なしの判定より緩くならない。
