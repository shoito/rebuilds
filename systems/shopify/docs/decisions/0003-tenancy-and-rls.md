---
status: accepted
date: 2026-10-10
---

# ADR-0003: ショップをテナントにし、ポッドの DB の全表に `shop_id` と FORCE RLS を置く。`shop_id` はホスト名・トークン・セッションからだけ決める。ポッドの中で、ショップごとの同時実行とレート制限を置く

## Context

1 つのポッドには、S1 で 1.25 万のショップが同居する（[ADR-0002](0002-pods-and-shop-placement.md)）。ショップのデータ（商品、在庫、注文、買い手の住所）が他のショップに 1 件でも出れば漏えいである。

- データの出口は多い：ストアフロントの HTML、Storefront API、Admin API、管理画面、Webhook、検索、エッジキャッシュ、書き出し、メールの通知。
- 主体も多い：買い手、スタッフ（複数のショップに属しうる）、アプリ（ショップごとに入れられ、スコープを持つ）、社内のサポート。
- 同じポッドの 1 つのショップのフラッシュセールや、アプリの重いクエリで、他のショップが遅くなってはならない（NFR-008）。

## Options

1. **ポッドの DB の全表に `shop_id` を持たせ、FORCE RLS と `SET LOCAL app.shop_id` で絞る**
2. ショップごとに PostgreSQL のスキーマを分ける
3. アプリの層の条件（`WHERE shop_id = ?`）だけで絞る

## Decision

1 を採用する。

### 表と RLS

- ポッドの DB の表は、`shop_id`（UUIDv7）を持ち、主キーと索引の先頭に置く。`FORCE ROW LEVEL SECURITY` を設定し、ポリシーは `shop_id = current_setting('app.shop_id')::uuid` だけにする。
- アプリは、リクエスト・ジョブごとにトランザクションを開き、最初に `SET LOCAL app.shop_id` を実行する。接続のプールで値が残らないように、`SET` ではなく `SET LOCAL` だけを使う。
- アプリの DB のロールは、表の持ち主でなく、`BYPASSRLS` を持たない。
- **RLS の外の表**はポッドの DB では次だけにし、ショップのデータの列を持たせない。
  - `shop_freeze`（移し替えの停止フラグ）
  - outbox の読み出しの位置
  - スキーマの移行記録

> 2026-10-10 の注記：統合工程で、RLS の外の表に次を追加した。どれもショップのデータの列（商品・注文・買い手の値）を持たない。
> - 移し替えの表：`shop_relocations`（中継のウィンドウ）、`shop_move_progress`（適用した LSN）（[ADR-0012](0012-shop-mover-logical-decoding-and-cutover.md)）
> - 全体のコピー（`*_replica`。`app_definitions_replica`、`plan_limits_replica`、言語・通貨の表）と、全体の参照のデータのコピー（`tax_rates`、`postal_codes`、`carrier_profiles`、`product_categories`）（P5。[ADR-0010](0010-shop-routing-hot-set-and-custom-domains.md)）
> - `data_keys`（列の暗号のデータキー。KMS でラップしたもの）（[ADR-0066](0066-encryption-and-key-layout.md)）
- 全体の Aurora は、ショップのデータを持たない。ショップの表（`shops`）、スタッフのアカウント、アプリの登録は、それぞれの所有者の条件で RLS を付ける（領域の文書で書く）。

### `shop_id` の決め方

| 入口 | 決め方 |
| --- | --- |
| ストアフロント、Storefront API、チェックアウト | ホスト名 → `shop-directory`（エッジのヘッダーをポッドで検証し、ポッドの DB の `domains` で引き直す） |
| Admin API | アクセストークン → 導入（installation）の行 → `shop_id`。URL のショップと一致しなければ 401 |
| 管理画面 | スタッフのセッション＋選んだショップ。スタッフがそのショップに属することを確認する |
| 提供者・運送会社の Webhook | URL のショップの ID と、署名の検証に使う、そのショップのシークレット |
| ジョブ | ジョブのメッセージの `shop_id`（outbox で書いたもの）。ジョブは 1 つのショップだけを扱う |

- リクエスト本文、GraphQL の引数、クエリ文字列に `shop_id` を書いても使わない。グローバル ID（`gid://<brand>/Order/...`）は、RLS の中でだけ引く。

### ショップをまたぐ処理

ポッドの中でショップをまたぐ処理は、次だけにし、専用の DB のロールを通す。一覧にない経路を追加するときは、先にこの ADR を直す。

- X1：システムの作業（引き当ての期限の掃除、決済の照合、保持の削除）。ショップを 1 つずつ `SET LOCAL` して回す
- X2：`relay` の outbox の読み出し
- X3：`shop-mover` の読み出し（[ADR-0002](0002-pods-and-shop-placement.md)）

> 2026-10-10 の注記：データモデル工程で、X1 の作業が仕事のあるショップを見つけるための「発見の索引」を、「`shop_id` を索引の先頭に置く」の例外として許した（[data-model.md](../architecture/data-model.md) の 3.4 節、D-6）。
> - 例外にする表と索引は次だけ：`reservations (expires_at) WHERE state = 'reserved'`、`checkouts (submitted_at) WHERE state IN ('payment_pending','refund_required')`、`payment_webhook_inbox (received_at) WHERE processed_at IS NULL`、`payment_inquiries (next_at)`、`product_publications (publish_at) WHERE publish_at > created_at`、`refunds (updated_at) WHERE state IN ('requested','unknown')`、`webhook_deliveries (enqueued_at) WHERE state = 'pending'`、`shipments (last_tracked_at) WHERE delivered_at IS NULL AND tracking_number IS NOT NULL`、`invoice_registrations (next_check_at)`、`flash_sales (starts_at) WHERE state IN ('registered','prepared','queueing')`、`checkout_submissions (expires_at)`、`reconcile_findings (state, found_at) WHERE state = 'open'`。
> - これらの索引は、`sys` の `SECURITY DEFINER` の関数（持ち主は移行のロール、X1 のロールにだけ実行権限）からだけ使う。関数はショップの ID の集合だけを返し、行の中身を返さない。作業はショップごとに `SET LOCAL app.shop_id` して本体を読む。
> - CI はこの一覧の外の `shop_id` を先頭にしない索引を拒否する。表を追加するときは、先にこの注記を直す。
>
> 2026-12-25 の注記：上の関数の持ち主を、移行のロールから、専用ロール `tenant_resolver`（ログインなし、`BYPASSRLS` なし）に変えた。移行のロールは表の持ち主でもあり、`FORCE` のために関数の中でも RLS が効くので、`app.shop_id` のない所ではエラーになる（[data-model.md](../architecture/data-model.md) の 3.4 節）。
>
> 2026-12-25 の注記：ショップの行をすべて消す作業（閉店と、移し替えの後の片付け）に、専用ロール `shop_eraser` を追加した（X1）。消せるのは、移し替えの印があるか、`deleting` のショップの行だけである。`shop_mover`（X3）には、印がある間に適用するためのポリシーを付けた。関数には `search_path` を付け、`EXECUTE` を `PUBLIC` から外す（同じ文書の 3.3・3.4 節）。

### ポッドの中のノイジーネイバーの抑え

| 対象 | 仕組み |
| --- | --- |
| ストアフロント | エッジキャッシュ。元へのリクエストはショップごとのトークンバケット（プランから）。超えたら古いキャッシュを返す（`stale-if-error`） |
| チェックアウト | ショップごとの同時実行の上限（既定 50、隔離ポッドでは 500）と、作成のレート制限。待合室と組む（flash-sales-and-queueing の領域） |
| Admin API | アプリとショップの組ごとの費用のバケット（[ADR-0009](0009-admin-api-graphql-and-cost-limits.md)）と、ショップごとの全アプリの合計の上限 |
| DB | ショップごとの DB の接続の同時実行数の上限（アプリの層のセマフォ）、文の時間切れ（ストアフロント 2 秒、Admin API 10 秒、ジョブ 60 秒） |
| ジョブ | ショップごとの公平なキュー（SQS のメッセージ グループ、ショップごとの同時実行数の上限） |
| Webhook | ショップとアプリごとの送信のレート制限 |

### 他の案を選ばなかった理由

- **2（スキーマ）**：ポッドあたり 1 万を超えるスキーマは、移行の時間とカタログの大きさで運用できない。
- **3（アプリの条件だけ）**：条件の書き忘れが 1 件で漏えいになる。エージェントが書くコードの量を考えると、DB で止める層が必要である。

## Consequences

- 良くなること：
  - 条件の書き忘れが DB で止まる。
  - 他の題材と同じ形で、エージェントが扱いやすい。
- 引き受けるコスト：
  - すべての索引の先頭に `shop_id` を置くので、索引が大きくなる。
  - エッジキャッシュ・検索・Valkey は RLS で守れない。鍵の先頭のショップと試験で守る（storefront-api-and-caching、search-and-recommendations の領域）。

## Confirmation

- 結合テスト：ポッドの DB のすべての表に `FORCE ROW LEVEL SECURITY` とポリシーがあることをスキーマの検査で確認する。RLS の外の表の一覧を CI が上の一覧と照合する。
- プロパティベーステスト：任意の 2 つのショップのデータと操作の列で、ショップ A の主体（買い手、スタッフ、アプリ）の応答・Webhook・検索・キャッシュに、ショップ B の値が出ない（漏れの経路の表、[quality.md](../quality.md) の 2.2.1 節 G）。
- lint：`SET`（`LOCAL` なし）の `app.shop_id` を禁止する。リクエスト本文・GraphQL の引数から `shop_id` を読むコードを禁止する。
- 負荷試験：同じポッドの 1 ショップに割り当ての 10 倍をかけ、他のショップの NFR-001・NFR-003 を確認する（E18）。
