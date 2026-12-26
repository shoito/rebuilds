# Data model: ホストとゲストのイメージ

ベアメタルのホスト、証明書、イメージ、ゲストの世代、修正の時計、地域の番号。振る舞いは [infrastructure.md](../infrastructure.md)・[isolation.md](../isolation.md)・[pool-and-capacity.md](../pool-and-capacity.md)・[browser-supply-and-patching.md](../browser-supply-and-patching.md)、方針は [ADR-0017](../../decisions/0017-host-identity-and-quarantine.md)・[ADR-0020](../../decisions/0020-pool-target-and-waiting.md)・[ADR-0021](../../decisions/0021-host-selection-and-az-balance.md)・[ADR-0030](../../decisions/0030-guest-image-as-separate-artifact.md)・[ADR-0033](../../decisions/0033-patch-clock-and-rollback-rules.md)・[ADR-0094](../../decisions/0094-host-replacement-with-surge-and-join-checks.md)・[ADR-0095](../../decisions/0095-osaka-standby-without-browser-hosts.md)。

- どの表もテナントの列を持たない。RLS の例外リストに載せる（[data-model.md](../data-model.md) の 3.3 節）。
- 書き込み元は `session-service`（中の `fleet-api` と `fleet-controller`）だけである。ホストは報告を送るだけで、行を書けない。
- VM の 1 つずつは、表に持たない。`host-agent` のローカルの `vm_table` にあり、5 分ごとに台帳と照合する。

## 1. ER 図

```mermaid
erDiagram
    host_images ||--o{ hosts : "boots"
    guest_generations ||--o{ host_images : "embedded in"
    guest_generations ||--o{ patch_clocks : "stops"
    hosts ||--o{ host_certs : "issued"
    hosts ||--o{ host_events : "explains"
    host_images {
        uuid image_id PK
        text guest_generation
        text status
    }
    hosts {
        uuid host_id PK
        text az
        text status
    }
    guest_generations {
        text generation PK
        text status
    }
    patch_clocks {
        uuid clock_id PK
        text class
        timestamptz deadline
    }
    host_certs {
        text cert_serial PK
        uuid host_id
        timestamptz not_after
    }
    host_events {
        uuid host_id PK
        integer event_seq PK
        text to_status
    }
    region_authority {
        boolean singleton PK
        integer region_epoch
    }
```

## 2. 表

### 2.1 `hosts`

ホスト 1 台に 1 行。4 つの領域の列を 1 つに合わせた。

- 書き込み元：`session-service`。見える範囲：運用。区分 M。
- 保持：`gone` から 1 年。S1 の量：動いている 15 行。7 日で入れ替えるので、年に約 800 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `host_id` | `uuid` | NOT NULL | 主キー |
| `instance_id` | `text` | NOT NULL | クラウドのサーバーの ID。一意 |
| `az` | `text` | NOT NULL | `ap-northeast-1a` など |
| `image_id` | `uuid` | NOT NULL | → `host_images` |
| `guest_generation` | `text` | NOT NULL | 起動した世代。セッションのブラウザの世代は、ここから決める（[ADR-0030](../../decisions/0030-guest-image-as-separate-artifact.md)） |
| `contract_version` | `integer` | NOT NULL | `host-agent` の契約（[ADR-0101](../../decisions/0101-staged-rollout-with-automatic-rollback.md)） |
| `status` | `text` | NOT NULL | `joining`・`accepting`・`draining`・`suspect`・`quarantined`・`gone` |
| `boot_id` | `uuid` | NULL | 起動ごとの番号。古い番号の報告を捨てる |
| `last_report_seq` | `bigint` | NOT NULL | `(host_id, boot_id, seq)` で重複を捨てる |
| `last_report_at` | `timestamptz` | NULL | 受け取った時刻（コントロールプレーンの時計）。30 秒で `suspect` |
| `slots` | `integer` | NOT NULL | 150 |
| `pool_target` | `integer` | NOT NULL | ウォームプールの目標。始めは 10、AZ を失ったら 15 |
| `ready_net` | `integer` | NOT NULL | 予約で減り、補充で増える。**負になってよい**。負の分が待ちの数（[ADR-0020](../../decisions/0020-pool-target-and-waiting.md)） |
| `used` | `integer` | NOT NULL | 使っている VM |
| `destroying` | `integer` | NOT NULL | 壊している途中と `stuck`。空きに数えない（[ADR-0022](../../decisions/0022-count-destroying-vms-in-capacity.md)） |
| `cpu_pressure` | `numeric(5,2)` | NULL | PSI の 10 秒の平均（%）。20 を超えたら外す |
| `joined_at`・`drain_deadline`・`quarantined_at`・`gone_at` | `timestamptz` | NULL | `drain_deadline` は、`suspect` の間でも書く。値があれば、`accepting` に戻さない |
| `quarantine_reason` | `text` | NULL | `lost`・`suspected_compromise`・`operator` |

- `CHECK (used >= 0 AND destroying >= 0 AND used <= slots)`。
- `quarantined` から `gone` のほかへ移る更新をトリガーで拒否する。
- 索引：`(az, ready_net DESC) WHERE status = 'accepting'`。選ぶときは `SKIP LOCKED`（[ADR-0021](../../decisions/0021-host-selection-and-az-balance.md)）。
- `used`・`destroying`・`ready_net`・`cpu_pressure` は、ホストの申告で上書きする。破られたホストは嘘をつけるが、変わるのは「そのホストに置くか」だけで、課金・認可・送信先には使わない。
- 使用の割合と不足の段階は、この表の合計から 5 秒ごとに計算する。履歴は指標に置き、表に持たない。

### 2.2 `host_certs`

ホストに出した証明書のシリアル番号。更新の間は、1 台に有効なものが 2 枚ある。

- 書き込み元：`session-service`。見える範囲：運用。区分 A。
- 保持：期限から 30 日。S1 の量：1 日 30 行（12 時間ごとの更新）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `cert_serial` | `text` | NOT NULL | 主キー |
| `host_id` | `uuid` | NOT NULL | → `hosts` |
| `issued_at` | `timestamptz` | NOT NULL | |
| `not_after` | `timestamptz` | NOT NULL | 出してから 24 時間 |
| `revoked_at` | `timestamptz` | NULL | 隔離で、そのホストの**期限の前のすべて**に同時に書く |

- 拒否リストは `revoked_at IS NOT NULL AND not_after > now()` の行と、`sessions.host_pending_since` が 5 秒より前の行（[sessions-and-ledger.md](sessions-and-ledger.md) の 2.1 節）から作り、署名して 5 秒以内に配る。
- 秘密鍵は持たない。ホスト内だけにある。

### 2.3 `host_events`

ホストの遷移の記録。追記だけ。

- 書き込み元：`session-service`。見える範囲：運用。区分 A。
- 保持：`hosts` と同じ。S1 の量：年に数千行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `host_id` | `uuid` | NOT NULL | 主キー |
| `event_seq` | `integer` | NOT NULL | 主キー |
| `from_status` | `text` | NULL | |
| `to_status` | `text` | NOT NULL | |
| `reason` | `text` | NOT NULL | |
| `evidence` | `jsonb` | NULL | 報告、中継からの届き方、クラウドの状態の 3 つ（DT-SES-002） |
| `actor` | `text` | NOT NULL | `system`・`operator:<参照>` |
| `occurred_at` | `timestamptz` | NOT NULL | |

### 2.4 `host_images`

承認したホストのイメージ（AMI）の一覧。参加の検査が見る。

- 書き込み元：`session-service`（承認は CI の後の人）。見える範囲：運用。区分 C。
- 保持：消さない。S1 の量：年に約 60 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `image_id` | `uuid` | NOT NULL | 主キー |
| `ami_tokyo`・`ami_osaka` | `text` | NULL | 大阪の複製は出すたびに作る |
| `guest_generation` | `text` | NOT NULL | → `guest_generations`。1 つだけ含む |
| `status` | `text` | NOT NULL | `testing`・`canary`・`approved`・`retired` |
| `approved_by` | `text` | NULL | |
| `created_at` | `timestamptz` | NOT NULL | |

### 2.5 `guest_generations`

ゲストのイメージの世代。OS、Chromium、フォントを含む（[ADR-0030](../../decisions/0030-guest-image-as-separate-artifact.md)）。

- 書き込み元：`session-service`。見える範囲：運用。区分 C。
- 保持：消さない。S1 の量：年に約 50 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `generation` | `text` | NOT NULL | 主キー。世代番号 |
| `chromium_version` | `text` | NOT NULL | |
| `image_digest` | `bytea` | NOT NULL | 32 バイト。`host-agent` が起動前に確認する |
| `sbom_digest` | `bytea` | NOT NULL | |
| `status` | `text` | NOT NULL | `testing`・`canary`・`current`・`previous`・`revoked` |
| `revoked_at` | `timestamptz` | NULL | |

- 一意：`(status) WHERE status = 'current'`。
- 使わないと決めた世代の一覧は `status = 'revoked'` の行である。別の表を作らない。

### 2.6 `patch_clocks`

修正の時計。公開の時刻から、最後の古いセッションが閉じるまで（[ADR-0033](../../decisions/0033-patch-clock-and-rollback-rules.md)）。

- 書き込み元：`session-service`（案は監視用ツール、決めるのは当番）。見える範囲：運用。区分 A。
- 保持：消さない。S1 の量：年に約 50 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `clock_id` | `uuid` | NOT NULL | 主キー |
| `release` | `text` | NOT NULL | Chrome の公開のバージョン |
| `published_at` | `timestamptz` | NOT NULL | 時計の始まり |
| `class` | `text` | NOT NULL | `C1`〜`C4`（DT-PATCH-001） |
| `deadline` | `timestamptz` | NOT NULL | 短くすることだけができる。トリガーで守る |
| `fixed_generation` | `text` | NULL | → `guest_generations`。修正を含む最初の世代 |
| `decided_by` | `text` | NULL | NULL は案のまま進めている |
| `stopped_at` | `timestamptz` | NULL | 古い世代の最後のセッションが閉じた時刻 |

### 2.7 `region_authority`

どの地域が主か。1 行だけ（[ADR-0095](../../decisions/0095-osaka-standby-without-browser-hosts.md)）。

- 書き込み元：人の操作（`session-service` の専用エンドポイント、2 人）。見える範囲：運用。区分 C。
- 保持：消さない。S1 の量：1 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `singleton` | `boolean` | NOT NULL | 主キー。`CHECK (singleton)` |
| `region_epoch` | `integer` | NOT NULL | 主を替えるたびに 1 増える。`fleet-api` の命令に付ける |
| `writes_open_at` | `timestamptz` | NOT NULL | この時刻まで、書き込みを受けない。計画外の切り替えでは、番号を上げてから 35 分後。戻す時と訓練では、番号を上げた時刻 |
| `hold_until` | `timestamptz` | NULL | 主の確認ができない間も、書き込みを続けてよい時刻。Ops の 2 人が 60 分ずつ延ばす |
| `confirm_epoch` | `integer` | NOT NULL | コピーが欠けたまま主を替えた、最後の `region_epoch`。なければ 0。戻す時と訓練では変えない |
| `confirm_before` | `timestamptz` | NULL | その時刻。これより前に作ったキーは、所有者が確認するまで使えない。これより前の MCP の許可は、本人が許可し直すまで使えない |
| `primary_region` | `text` | NOT NULL | `ap-northeast-1`・`ap-northeast-3` |
| `changed_by` | `text[]` | NOT NULL | |
| `changed_at` | `timestamptz` | NOT NULL | |
