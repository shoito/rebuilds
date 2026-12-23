---
status: proposed
date: 2026-12-23
---

# ADR-0071: AWS のアカウントの分け方と、アカウントをまたぐ経路

## Context

この題材には、隣り合わせにしたくないものが 4 つある。

- **信用しない入稿のファイル。** 1 日 500 件を開く（[ADR-0005](0005-book-package-and-conversion.md)）。
- **本の鍵と署名の鍵。** 漏れたら、作品を暗号化し直す（[ADR-0006](0006-licence-and-rights-protection.md)）。
- **発売の前の原稿。** 平文で届く。鍵を盗まなくても、置き場を読めば中身が分かる。
- **個人の読書の記録。** 運用者も読まない（[ADR-0012](0012-reading-history-privacy.md)）。

ADR-0006 は署名の鍵を別のアカウントに置くと決め、[ADR-0025](0025-conversion-sandbox-and-sealer.md) は入稿を開く役と鍵を使う役を分けた。それぞれをどのアカウントに置き、間にどの経路を開けるかは決めていない。

## Options

1. **危険の種類ごとにアカウントを分け、間の経路を表で決める**
2. 本番を 1 つにし、鍵だけを分ける
3. サービスごとにアカウントを分ける

## Decision

1 を採用する。経路を表にして、ない経路を拒む形は [app-store の ADR-0095](../../../app-store/docs/decisions/0095-aws-accounts-and-trust-boundaries.md) を引き継ぐ。

| アカウント | 中身 |
| --- | --- |
| `prod` | API、`account-service`、`licence-service`、`catalog-service`、`reading-ledger`、Aurora、配信のパッケージの S3、CDN |
| `keys-prod` | 本の鍵を包む鍵、ライセンスの署名の鍵、目録の署名の鍵（KMS）。東京と大阪 |
| `convert-prod` | 入稿の元の置き場、途中の平文、`book-convert` のサンドボックス、`package-sealer` |
| `log-archive` | 監査とログの消せない写し |
| `security` | 監査の照らし合わせ、エージェントの資格の棚卸し |
| `watch` | 見張りのアカウントと端末（[ADR-0079](0079-independent-watch-and-unverified-state.md)） |
| `shared` | CI、成果物の置き場 |
| `dev`、`staging`、`keys-nonprod` | 開発と検証。鍵は本番と別で、作り方は同じ |

経路の表（DT-ACC。正本）。表にない組は、SCP とリソースのポリシーで拒む。

| 行 | から | へ | 中身 | 約束 |
| --- | --- | --- | --- | --- |
| A1 | 作者の端末 | `convert-prod` の受け取りの置き場 | 入稿のファイル | 1 時間の署名つきの URL で書くだけ。読めない |
| A2 | `prod` の進行役 | `convert-prod` | 「この入稿を変換せよ」 | 待ち行列。ID とハッシュだけ |
| A3 | `book-convert` | 同じアカウントの途中の置き場 | 部分、画像、警告 | 1 件分の署名つきの URL だけ。ネットワークなし、鍵なし |
| A4 | `package-sealer` | `keys-prod` | 本の鍵の作成と利用、目録の署名 | この役割だけ。本の ID を文脈に付ける。ライセンスの署名の鍵は使えない |
| A5 | `package-sealer` | `prod` の配信の置き場、待ち行列 | 暗号化した部分、目録、包んだ鍵 | 書くだけ。上書きできない |
| A6 | `licence-service` | `keys-prod` | 本の鍵の包みを開く、ライセンスに署名する | この役割だけ。本の ID を文脈に付ける。目録の署名の鍵は使えない |
| A7 | すべて | `log-archive` | 監査とログ | 書くだけ。消せない |
| A8 | `prod`・`convert-prod`・`keys-prod` | `watch` | 心拍（件数と時刻だけ） | 送るだけ |
| A9 | `log-archive` | `security` | 照らし合わせの入力 | 読むだけ |
| A10 | `prod` の審査の画面 | `convert-prod` | 審査の 1 件のプレビュー | 1 件ずつ、5 分の URL。[ADR-0072](0072-operator-permissions-and-audit.md) の権限が要る |

- `prod` から外へ出てよいのは、決済の知らせの受け口、振り込みの指図、メール、プッシュの仕事だけ。送り先の名前を一覧で決める。
- 使うリージョンは東京と大阪だけ。CDN の設定に要る us-east-1 には、読書の記録を置かない（NFR-016）。

### 他の案を選ばなかった理由

- **2**：入稿のファイルがサンドボックスを抜けると、購入と読書の記録の DB と同じアカウントにいる。
- **3**：サービスの数だけ outbox と権限がアカウントをまたぐ。S1 の人数では例外が増え、かえって守れない。

## Consequences

- 良くなること：サンドボックスが破られても、届くのはその 1 件の入稿と出力だけになる。
- 引き受けるコスト：`convert-prod` に、発売の前の平文が集まる。ここに人が入る権限を、1 件ずつの見せる操作に限る。
- 残る危険：`licence-service` が侵害されると、KMS を通して本の鍵を開けられる。普段との差の見張りで気づく（[security.md](../architecture/security.md) の 4.2 節）。

## Confirmation

- PROP-SEC-001：DT-ACC にない組の通信は、どの役割からも通らない。CI の権限の検査と、毎週の本番の試しで確かめる。
- 外部のペンテスト（E16）の範囲に、サンドボックスからの脱出と、`package-sealer` の権限を入れる。
