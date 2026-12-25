---
status: accepted
date: 2026-10-04
---

# ADR-0005: 確定した変更は outbox から Kinesis Data Streams のイベントログへ流す。閲覧数だけは Aurora を通さない

## Context

投稿・フォロー・いいね・措置のような確定した変更を多くの部品が受け取る。

| イベント | 受け取る部品 |
| --- | --- |
| 投稿の作成・削除 | fan-out、作者の最近の投稿、検索用索引、トレンド、通知（メンション・返信・引用）、カウンター（返信・引用の数）、T&S（スパムの規則）、データレイク |
| フォロー・解除・ブロック | キャッシュの後始末と補充、フォロワー数、通知、おすすめの特徴、T&S（大量のフォローの検出） |
| いいね・リポスト・ブックマーク | カウンター、通知、おすすめの特徴、トレンド、T&S |
| 措置 | キャッシュの後始末、検索用索引、CDN の無効化、通知、データレイク |
| 閲覧 | 表示数、おすすめの特徴、データレイク |

求められることは次のとおり。

- **DB と食い違わない**：確定した変更は必ず流れ、確定しなかった変更は流れない。
- **コンシューマーが独立**：検索用索引が遅れても、fan-out は遅れない。
- **やり直せる**：カウンターや検索用索引を壊したとき、イベントを最初から（保持の範囲で）読み直して作り直せる。
- **量**：S1 で閲覧のイベントが 1 日 5 億件（ピーク 2 万件/秒）、S3 で 1 日 600 億件（[architecture/README.md](../architecture/README.md) の 2 節）。
- 共通の基盤は、transactional outbox → SQS（必要なら SNS で分ける）である。

## Options

イベントログ：

1. **outbox → Relay → Kinesis Data Streams。** コンシューマーごとに読み終わりの位置を持つ。仕事の待ち行列（fan-out のバッチ、メディアの変換、プッシュの送信）は SQS
2. **outbox → SNS → コンシューマーごとの SQS**（共通の基盤のまま）
3. **outbox → Amazon MSK（Kafka）**
4. **Aurora の論理レプリケーション（変更の取り出し）を直接コンシューマーが読む**

閲覧数：

- a. **Aurora を通さず、クライアントのイベントを Ingest で束ねて Kinesis へ入れる。失ってよいイベントとして扱う**
- b. 閲覧も、他のイベントと同じく Aurora に書き、outbox から流す

## Decision

1 と a を採用する。

### イベントログ

- **outbox**：書き込みのサービス（Post、Graph、Engagement、T&S、Accounts）は、変更と同じ DB のトランザクションで `outbox` の表にイベントを書く。行は `(seq, event_id, stream, partition_key, type, payload, created_at)`。`event_id` は UUIDv7。
- **Relay**：`outbox` を `seq` の順に読み（`FOR UPDATE SKIP LOCKED` で担当を分ける）、Kinesis へ `PutRecords` で束ねて送る。送れた行には `sent_at` を立て、1 時間残してから 1 時間ごとの区画で落とす。DR で大阪の Relay が再送するため（[ADR-0056](0056-disaster-recovery-osaka.md)）。Relay は少なくとも 1 回届ける。
- **流れ（stream）と分ける鍵**：

  | 流れ | 鍵 | 主なイベント |
  | --- | --- | --- |
  | `posts` | 作者の ID | 作成、削除、措置の反映 |
  | `graph` | フォローする側の ID | フォロー、解除、申請、承認、ブロック、ミュート |
  | `engagement` | `"{post_id}:{user_id mod 8}"`（[ADR-0023](0023-counter-aggregation-and-reconciliation.md)） | いいね、取り消し、リポスト、ブックマーク、返信・引用の数のイベント |
  | `moderation` | 対象の ID | 措置、取り消し、異議の結果 |
  | `accounts` | 利用者の ID | 登録、鍵の切り替え、削除、凍結 |
  | `views` | 閲覧者のセッションのハッシュ（[ADR-0024](0024-view-counts-ingest-and-approximation.md)） | 閲覧のバッチ（Ingest から。下の「閲覧数」） |
  | `dm` | 会話の ID | DM のイベント。ID だけを運び、本文を含めない。Firehose でデータレイクへコピーしない（[ADR-0035](0035-dm-conversation-model-and-storage.md)） |
  | `audit` | 対象の ID | 監査イベント。コンシューマーは log-archive へコピーする `audit-sink` だけ（[ADR-0052](0052-audit-and-operator-access.md)） |

  同じ鍵のイベントは、同じシャードの中で順に並ぶ。鍵をまたぐ順序は保証しない。
- **Firehose へ直接書く記録**：確定した変更ではなく、失ってよい分析の記録は、Kinesis Data Streams を通さず、Firehose でデータレイクへ直接書く。ランキングの配信記録（`ranking-served`、[ADR-0020](0020-ranking-evaluation-experiments-and-transparency.md)）、公開 API の使用量計測（`api-usage`、[ADR-0048](0048-usage-plans-and-metering.md)）、見える範囲の抜き取りの監査（`visibility-audit`、[ADR-0059](0059-guardrail-and-audit-metrics.md)）、RUM（`rum`）が当たる。下の lint は Kinesis Data Streams への直接の書き込みを禁じるもので、これらには当たらない。
- **保持**：Kinesis は 7 日。長く持つ分は Firehose で S3 のデータレイクへコピーする（保持期間は法務の L8 の後に決める）。
- **コンシューマー**：コンシューマーごとに、シャードごとの読み終わりの位置を持つ。コンシューマーは **冪等** にする。
  - 結果を DB に書くコンシューマーは、`event_id` の一意制約で重複を落とす。
  - 結果を Valkey に書くコンシューマー（カウンター）は、投稿ごとのキャッシュに、分ける鍵の部分ごとの最後に適用した連番を持ち、連番が新しいときだけ足す（[ADR-0023](0023-counter-aggregation-and-reconciliation.md)）。シャードの読み終わりの位置は、追加し終えた後に Aurora の `stream_checkpoints` に書く。再起動で読み直しても、連番の比較で同じイベントを 2 回足さない。
  - 消費の部品は自前の TypeScript の読み手（`packages/stream-consumer`）にする（[ADR-0055](0055-kinesis-consumers-and-valkey-clusters.md)）。
- **仕事の待ち行列は SQS**：1 つのイベントから多くのジョブが生まれるもの（fan-out のフォロワーのページ、プッシュの送信、メディアの変換）は、コンシューマーが SQS に仕事を作り、Worker が処理する。仕事は再試行と死んだ仕事の行き先（DLQ）を持つ。

### カウンター（いいね・リポスト・返信・引用・ブックマーク）

- **正本は関係の表**（`likes(post_id, user_id)` など。一意制約で 1 人 1 回）である。
- **数はキャッシュ**：Counter Aggregator が `engagement`・`posts` の流れを読み、投稿ごとの数を Valkey に持つ。1 秒ぶんの増減を投稿ごとにまとめてから書く（人気の投稿の書き込みを減らす）。
- **書き戻し**：変わった投稿数を、60 秒ごとに Aurora の `post_counters` へ書き戻す。Valkey を失ったら、`post_counters` と、その時点からの流れの読み直しで戻す。
- **照合**：照合ジョブが、抜き取りの投稿（と、数の大きい投稿）で関係の表を数え直し、キャッシュとの差を記録して正本の値で上書きする（NFR-006）。
- 方式の細部（投稿ごとのキャッシュの形、殺到する投稿の分割）は engagement-and-counters の領域で決めた（[ADR-0023](0023-counter-aggregation-and-reconciliation.md)）。

### 閲覧数

- クライアントは、画面に出た投稿の ID を束ねて（既定 10 秒か 50 件ごと）Ingest に送る。何を「閲覧」とするか（画面に出た割合と時間）は engagement-and-counters の領域で決める。
- Ingest はセッションと端末を確認し、明らかな機械の送信を落とし、Kinesis の `views` の流れへ入れる。**Aurora を通さず、outbox も使わない。**
- 表示数は **概算** である。Ingest や流れの障害で失った閲覧は戻さない。誤差の目標は、データレイクの集計との差 2% 以内（NFR-006）。表示数は減らさない（新しい値が古い値より小さければ、古い値を出す）。
- b を採らない理由：S1 でも 1 日 5 億件の行を Aurora に書くことになり、投稿・フォローの書き込みと同じ DB を圧迫する。閲覧は、失っても利用者の資産を失わないイベントである。

### 他の案を選ばなかった理由

- **2（SNS → SQS）**：コンシューマーごとに待ち行列ができて独立には読めるが、読み終わったイベントは消え、やり直し（カウンターや索引の作り直し）ができない。閲覧の量（S3 で 1 日 600 億件）を、コンシューマーの数だけ複製して運ぶ費用も大きい。
- **3（MSK）**：Kafka は機能が豊かだが、ブローカーの台数・分割・バージョンの運用が重い。Kinesis のオンデマンドで足りる間は、管理の少ないほうを選ぶ。S3 で Kinesis の費用か上限が合わなくなったら、ADR を書いて見直す。
- **4（論理レプリケーションの直接の消費）**：DB の表の構造がイベントの形式になり、表を変えると全コンシューマーが壊れる。S2 で DB を分けたとき、流れが DB の数だけ分かれる。

## Consequences

- 良くなること：
  - DB とイベントが食い違わない。コンシューマーが独立に遅れ、独立にやり直せる。
  - 閲覧の大量のイベントが、正本の DB を圧迫しない。
- 引き受けるコスト：
  - 共通の基盤に、Kinesis の運用（シャード、コンシューマーの位置、保持）が加わる。
  - イベントの形式（スキーマ）をバージョンで管理する必要がある。コンシューマーは 1 つ前のバージョンを読めるようにする（delivery の領域）。
  - 鍵をまたぐ順序がない。たとえば、投稿の作成（`posts`）と、それへのいいね（`engagement`）が、コンシューマーに逆の順で届きうる。コンシューマーは、知らない投稿へのイベントを、短い時間だけ待つか、正本で確認する。
  - 表示数は正確でない。利用者と広告主（MVP の後）に、概算であることを示す。

## Confirmation

- 結合テスト：変更のトランザクションを途中で失敗させたとき、イベントが流れない。Relay を途中で止めて再起動したとき、イベントが欠けない（重複はよい）。
- プロパティベーステスト：任意の重複・再起動・順の入れ替えのあるイベントの列に対して、カウンターのキャッシュが、関係の表の数え直しと一致する。
- lint：書き込みのサービスから Kinesis Data Streams の `PutRecord(s)` を直接呼ぶことを禁止する（Relay と Ingest だけ）。
- 本番：outbox の最も古い行の年齢、コンシューマーごとの遅れ（`IteratorAge`）、照合ジョブの差、閲覧の取り込みの欠落（Ingest の受け付けと集計の差）を計測し、アラートにする。

## 注記

> 2026-10-04 の注記：統合工程で次を直した（[process.md](../../../../docs/process.md) の 9 節の例外）。
>
> - 「結果を Valkey に書くコンシューマーは、結果とシャードの位置を同じ `MULTI` で書く」を取り消した。Valkey のクラスタでは `MULTI` は同じスロットの鍵にしか使えず、投稿ごとの数とシャードの位置は別のスロットにあるため。代わりに、投稿ごとのキャッシュに部分ごとの最後の連番を持つ形にした（[ADR-0023](0023-counter-aggregation-and-reconciliation.md)）。位置は Aurora の `stream_checkpoints` に持つ（[ADR-0055](0055-kinesis-consumers-and-valkey-clusters.md)）。
> - 流れの表を直した。`engagement` の鍵を `"{post_id}:{user_id mod 8}"`（ADR-0023）、`views` の鍵を閲覧者のセッションのハッシュ（[ADR-0024](0024-view-counts-ingest-and-approximation.md)）にした。`dm`（ID だけ、データレイクへコピーしない。[ADR-0035](0035-dm-conversation-model-and-storage.md)）と `audit`（[ADR-0052](0052-audit-and-operator-access.md)）の流れを追加した。
> - Firehose へ直接書く記録（ランキングの配信記録、公開 API の使用量計測、見える範囲の抜き取りの監査、RUM）を追加した。
> - 「送れたら行を消す」を、送った行を 1 時間残す形に変えた（[ADR-0056](0056-disaster-recovery-osaka.md)）。
