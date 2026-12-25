# Data model: 配信と端末

バリアント、マニフェスト、パック、段階的なリリース、端末の契約のバージョン。端末のローカルの状態。振る舞いは [distribution.md](../distribution.md) と [device-contract.md](../device-contract.md)。

- マニフェストとパックの中身は S3 と CDN にあり、表は「どれが、どのビルドの、どの署名のものか」だけを持つ。
- 端末のローカルの状態を、サーバーの表にコピーしない（3 節）。

## 1. ER 図

```mermaid
erDiagram
    builds ||--o{ variants : "作る"
    variants ||--o{ manifests : "署名し直しごと"
    manifests ||--o{ manifest_packs : "使う"
    packs ||--o{ manifest_packs : "使われる"
    apps ||--o{ rollouts : "公開 1 回ごと"
    builds ||--o{ rollouts : "配る"
    rollouts ||--o{ rollout_events : "経過"
    releases |o--o| rollouts : "現在の段階"
    manifests |o--o| signing_ledger : "署名の記録"

    builds {
        uuid build_id PK
        uuid app_id FK
        bigint build_number
        bytea sha256
    }
    variants {
        uuid build_id PK, FK
        text variant_id PK
        bytea content_root
    }
    manifests {
        bytea manifest_hash PK
        uuid build_id FK
        text variant_id FK
        bigint signing_seq
    }
    manifest_packs {
        bytea manifest_hash PK, FK
        bytea pack_hash PK, FK
    }
    packs {
        bytea pack_hash PK
        uuid app_id FK
        timestamptz unreferenced_since
    }
    apps {
        uuid app_id PK
        text bundle_identifier
        text kind
        text state
    }
    rollouts {
        uuid rollout_id PK
        uuid app_id FK
        text state
        integer phase
    }
    rollout_events {
        uuid rollout_id PK, FK
        integer event_no PK
        text cause
    }
    releases {
        uuid app_id PK, FK
        uuid current_rollout_id FK
        char_array countries
    }
    signing_ledger {
        bigint signing_seq PK
        text purpose
        text subject_ref
        bytea evidence_hash
        bytea statement_hash
        text result
    }
```

## 2. 表

見出しの下の行は、置き場所、書き込み元、区分（[data-model.md](../data-model.md) の 3.5 節）、量（S1、想定）、保持である。`created_at` はすべての表にあり、下の表では省く。

### 2.1 `variants`

端末の種類ごとに分けたもの。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 1.2 万行/日。公開中 60 万。保持：取り下げの後 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `build_id` | `uuid` | 不可 | 主キー。外部キー |
| `variant_id` | `text` | 不可 | 主キー |
| `conditions` | `jsonb` | 不可 | 画面の密度、言語、CPU の組 |
| `size_bytes` | `bigint` | 不可 |  |
| `splitter_version` | `text` | 不可 | 分け方の規則のバージョン |
| `content_root` | `bytea` | 不可 | ファイルとチャンクの一覧のハッシュ。署名し直しても変わらない |

### 2.2 `manifests`

署名したマニフェスト。署名し直すたびに 1 行足す。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：public。
- 量：約 1.2 万行/日と、鍵のローテーションのときの 60 万。保持：取り下げの後 1 年。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `manifest_hash` | `bytea` | 不可 | 主キー。署名した文のハッシュ |
| `build_id` | `uuid` | 不可 | 外部キー |
| `variant_id` | `text` | 不可 | 外部キー |
| `envelope_key` | `text` | 不可 | 署名のエンベロープ（S3・CDN） |
| `key_generation` | `text` | 不可 | 中間の鍵の ID |
| `signing_seq` | `bigint` | 不可 | 別のクラスタの ID（外部キーなし）。`signing_ledger` の番号 |
| `decision_ids` | `uuid[]` | 不可 | マニフェストに載せた決定の ID |
| `developer_name` | `text` | 不可 | マニフェストに載せた表示名 |
| `superseded_at` | `timestamptz` | 可 |  |

- 部分一意：`(build_id, variant_id) WHERE superseded_at IS NULL`。
- `content_root` が `variants` と同じことを `signing-service` が確認する。

### 2.3 `packs`

チャンクのパック。8 MiB まで。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 600 万行。保持：参照がなくなって 30 日。S3 のバージョンでさらに 30 日。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `pack_hash` | `bytea` | 不可 | 主キー |
| `app_id` | `uuid` | 不可 | 外部キー。アプリをまたいで共有しない |
| `size_bytes` | `integer` | 不可 |  |
| `unreferenced_since` | `timestamptz` | 可 | 掃除の処理が付ける |

- 索引：`(unreferenced_since) WHERE unreferenced_since IS NOT NULL`。

### 2.4 `manifest_packs`

マニフェストとパックの対応。参照を数える元。

- 置き場所：`catalog`。書き込み元：`review-service`（取り込み）。区分：submission。
- 量：約 6,000 万行（マニフェスト 60 万 × 約 100）。保持：マニフェストと同じ。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `manifest_hash` | `bytea` | 不可 | 主キー。外部キー |
| `pack_hash` | `bytea` | 不可 | 主キー。外部キー |

- 索引：`(pack_hash)`。
- 参照数を列に持たない。掃除は、この表に行がないことを 2 回確認する（[ADR-0040](../../decisions/0040-pack-retention-and-sweep.md)）。

### 2.5 `rollouts`

段階的なリリース。公開 1 回ごとに 1 行。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：business。
- 量：約 1,000 行/日。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | 不可 | 主キー。端末の抽選に使う番号 |
| `app_id` | `uuid` | 不可 | 外部キー |
| `build_id` | `uuid` | 不可 | 外部キー |
| `revision_id` | `uuid` | 不可 | 外部キー。`version_revisions.revision_id` |
| `state` | `text` | 不可 | `scheduled`・`phasing`・`paused`・`completed`・`halted`・`superseded` |
| `phase` | `integer` | 不可 | 0〜7。割合は 1・2・5・10・20・50・100% |
| `phase_started_at` | `timestamptz` | 可 | 段階の 24 時間は、A2〜A6 が 1 つでも効いていた時間を引いて数える。その時間は `enforcement_events` から出す |
| `paused_total` | `interval` | 不可 | 30 日まで（CHECK）。A2〜A6 が効いていた時間は入れない |
| `can_expand_all` | `boolean` | 不可 |  |
| `row_version` | `bigint` | 不可 |  |

- 部分一意：`(app_id) WHERE state IN ('scheduled','phasing','paused')`。

### 2.6 `rollout_events`

段階の遷移。追記だけ。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：business。
- 量：約 5,000 行/日。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `rollout_id` | `uuid` | 不可 | 主キー。外部キー |
| `event_no` | `integer` | 不可 | 主キー |
| `from_state`・`to_state` | `text` | 不可 |  |
| `phase` | `integer` | 不可 |  |
| `cause` | `text` | 不可 | `schedule`・`developer`・`auto_pause`・`enforcement`（A0 だけ。A2〜A6 は状態を変えない） |
| `metrics` | `jsonb` | 可 | 自動で止めたときの、異常終了の率と台数 |
| `occurred_at` | `timestamptz` | 不可 |  |

### 2.7 `device_contract_versions`

端末の契約のバージョンと、保守の期限。

- 置き場所：`catalog`。書き込み元：`developer-portal`。区分：public。
- 量：年に 1〜2 行。保持：消さない。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `contract_version` | `integer` | 不可 | 主キー |
| `released_at` | `timestamptz` | 不可 |  |
| `stoplist_support_until` | `date` | 不可 | 出してから 5 年 |
| `manifest_support_until` | `date` | 不可 | 出してから 2 年 |

## 3. 端末のローカルの状態

サーバーの正本ではない。消えたら作り直すか、作り直せないものは「安全な側」に倒す。個人とアプリの組は、ここから外へ送らない。

| 状態 | 書き込み元 | 中身 | 保持・上限 | 失ったとき |
| --- | --- | --- | --- | --- |
| 信頼バンドル | `install-agent` | バンドルの番号、中間の鍵、方式の組。番号は戻さない | 最新 | 出荷の時のバンドルに戻り、すぐに最新を取り直す。知らない鍵の一覧を受けた時も取り直す |
| 停止リストのコピー 2 つ | `install-agent` | 世代、連番、行。書き終えたほうへ切り替える | 16 MB × 2 | 取り直す。取れない間は新しい入手だけ止める |
| `launch-index` | `install-agent` | 入っているアプリに当たる行だけ。`launch-guard` が読む | 入っているアプリの数 | 一覧から作り直す |
| アプリごとの最大のビルド番号 | `install-agent` | `app_id` → 番号 | 消した後 400 日 | サーバーの公開中の番号を下限にする |
| 入れたマニフェスト | `install-agent` | マニフェスト、エンベロープ、決定の ID、入れた元のストアの ID | 入っている間 | 入れ直す |
| 取得の途中の状態、端末内のチャンクの索引 | `install-agent` | 取ったチャンクの一覧 | 7 日 | すべてを取り直す |
| `device_ref` | `install-agent` | 段階的なリリースの抽選に使う乱数。**外へ出さない** | 初期化まで | 作り直す。段階の順が変わるだけ |
| ほかのストアの認可一覧 | `install-agent` | 一覧と連番。連番は戻さない | 最新 | 取り直す |
| 権利の証明 | クライアント | アプリごとの証明。有効 30 日 | 期限まで | サーバーから取り直す |
| 見たことのある最大のサーバーの時刻、機器の鍵の指紋 | クライアント | 時計を戻しても期限が延びないようにする | 初期化まで | 次の通信で得る |
| 終わっていない `purchase_intent_id`、見た価格の `price_rev` | クライアント | 二重の購入を防ぐ | 注文が閉じるまで | サーバーの「開いている注文」で戻る |
| `reach_token` | クライアント | 停止の届いた数のための乱数 | 30 日ごとに作り直す。前のものが終わったことを後から別に送る（[ADR-0048](../../decisions/0048-stop-reach-measurement.md)） | 作り直す。前の行は 35 日で消える |
| `usage_ticket`、直近 14 日に開いた日の数 | クライアント | 使われ方の 1 ビットを返すためのチケット | 35 日（入手から 28 日後、7 日以内にばらして送る） | 数えないだけ |
| 送っていない仮の印、最後に取った通知の文言 | クライアント | 別の経路に、つながらずに入ったとき | 送るまで | 印のない取引として報告される |
| 評価を依頼した日時 | クライアント | サーバーへ送らない | 365 日 | もう一度聞くことがある |
| 取得と更新の記録 | クライアント | 問い合わせの時に本人が見て送る | 7 日 | 調べられない |

## 4. 決めたこと

- `rollouts` の主キーを `rollout_id` にした（元の案は `id`、ADR-0006・0039 では `release_id`）。
- **`manifests` を `variants` から分けた。** 鍵のローテーションと譲渡では、同じ中身のマニフェストに署名し直す。`variants` の列 `manifest_hash` だけでは、前の署名がどの記録に基づくかを失う。
