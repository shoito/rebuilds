# Data model: クライアントと経路制御

クライアントの設定、事務所の目印、クライアントのリリース。端末のローカルの状態。振る舞いは [steering-and-client.md](../steering-and-client.md)。方針は [ADR-0003](../../decisions/0003-steering-tunnel-and-pop-selection.md)・[ADR-0015](../../decisions/0015-network-location-and-captive-portal.md)・[ADR-0018](../../decisions/0018-client-update-channels-and-rollout.md)・[ADR-0065](../../decisions/0065-inspection-skipped-reasons-and-monitoring.md)。

- `client_configs`・`office_markers` は `admin-api` が書き、クライアントは登録と証明書の更新時に `identity-sync` から受け取る（ポリシーバンドルを通らない）。クライアントの例外リストはポリシーのバージョンの `settings.client_exceptions` にある（[policy-and-bundles.md](policy-and-bundles.md) の 2.1.1）。
- 端末そのものの行（`devices`）は [identity-and-devices.md](identity-and-devices.md) の 2.7 節。

## 1. ER 図

```mermaid
erDiagram
    tenants ||--|| client_configs : "configures"
    tenants ||--o{ office_markers : "up to 3"
    client_releases ||--o{ client_configs : "pinned_version"
    client_releases ||--o{ devices : "client_version"

    client_configs {
        uuid tenant_id PK
        int portal_window_minutes
        text update_channel
        text pinned_version
        int version
    }
    office_markers {
        uuid tenant_id PK
        uuid marker_id PK
        text kind
        text name
    }
    client_releases {
        text version PK
        text channel
        text stage
    }
    devices {
        uuid device_id PK
        text client_version
    }
    tenants {
        uuid tenant_id PK
    }
```

## 2. 表

### 2.1 `client_configs`

テナントのクライアントの設定。区分 C。1 テナント 1 行。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL | 主キー |
| `portal_window_minutes` | `integer` | NOT NULL | 既定 5。`CHECK (BETWEEN 1 AND 10)`（ADR-0015） |
| `update_channel` | `text` | NOT NULL | `stable`（既定）・`early` |
| `pinned_version` | `text` | NULL | 固定のバージョン。保守する最新の 3 つのどれか（ADR-0018） |
| `version` | `integer` | NOT NULL | 変更ごとに 1 上げる。クライアントは現在の値と比べて取り直す |
| `updated_by`・`updated_at` | | NOT NULL | |

### 2.2 `office_markers`

事務所の目印。区分 C。1 テナント 3 行まで（トリガー）。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `tenant_id`・`marker_id` | `uuid` | NOT NULL | 主キー |
| `kind` | `text` | NOT NULL | `dns`・`https` |
| `name` | `text` | NOT NULL | 社内の名前・宛先 |
| `expected_ip_ranges` | `cidr[]` | NULL | `dns` のとき NOT NULL |
| `spki_sha256` | `bytea[]` | NULL | `https` のとき NOT NULL、3 つまで |

### 2.3 `client_releases`

クライアントのリリースと段（社内 → 監視 → `early` → `stable` の 10%・50%・100%）。区分 M。共通の表。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `version` | `text` | NOT NULL | 主キー |
| `channel` | `text` | NOT NULL | `stable`・`early` |
| `stage` | `text` | NOT NULL | `internal`・`canary`・`early`・`stable_10`・`stable_50`・`stable_100` |
| `stage_started_at` | `timestamptz` | NOT NULL | 次の段階まで 24 時間以上 |
| `signed_at` | `timestamptz` | NOT NULL | 境界の別の鍵での署名 |
| `halted_at` | `timestamptz` | NULL | 自動で止める条件（前のバージョンの 2 倍） |
| `halt_reason` | `text` | NULL | |

## 3. 端末内

| もの | 置き場所 | 中身 | 消え方 |
| --- | --- | --- | --- |
| 端末の鍵 | TPM・Secure Enclave（許したテナントだけソフトウェア） | 登録時に作る。取り出せない | 再登録で替える |
| 端末証明書 | OS の証明書の保管 | 7 日。残り 2 日で更新（[ADR-0054](../../decisions/0054-device-certificate-lifecycle.md)） | 期限 |
| 設定と例外リストのコピー | クライアントのディスク（端末の鍵で暗号化） | `client_configs`、`office_markers`、例外リスト、PoP の候補の最後の答え | 新しい値で置き換え |
| PoP を通さずに通した接続の記録 | 同上 | つなぐ前に書く 1 件（時刻、送信先の名前（なければ IP）、理由 `client_steering.no_pop`・`client_steering.captive_portal`）と、終わりに書く 1 件（大きさ）。URL のパスと中身は持たない | PoP に届いたら送り、`log-spool` がディスクに書いたと答えたら消す。7 日か 10 万件であふれたら古いものから捨て、破棄数を残す（ADR-0065） |
| 拒否された印 | 同上 | 拒否された理由と時刻（`revoked`。ADR-0054） | 再登録。再起動では消えない |
| 端末の状態報告 | メモリ | 5 項目を 15 分ごととネットワークの変化のたびに集め、端末の鍵で署名（[ADR-0017](../../decisions/0017-device-posture-reporting-and-freshness.md)） | フローを開く時に送る |
| ポータルのウィンドウの回数 | メモリ | ネットワークごとの最後にウィンドウを開いた時刻（1 時間に 1 回） | 再起動で消える |
