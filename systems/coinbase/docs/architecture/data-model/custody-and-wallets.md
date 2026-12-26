# Data model: 保管とウォレット

ウォレット（アドレスと段階）、段階の目標、ウォレットの間の移し替え、コールドのセレモニー、鍵の保持者。署名の境界の記録（方針のバンドル、承認者、署名の記録、宛先の登録、利用者のパスキーの公開鍵）も、形だけをここに置く。振る舞いは [custody-and-keys.md](../custody-and-keys.md)、方針は [ADR-0006](../../decisions/0006-wallet-tiers-and-cold-ratio.md)・[ADR-0007](../../decisions/0007-signing-service-and-key-custody.md)・[ADR-0034](../../decisions/0034-cold-key-quorum-and-locations.md)・[ADR-0035](../../decisions/0035-signing-policy-bundle-and-decision-table.md)・[ADR-0036](../../decisions/0036-approver-keys-and-approval-payload.md)・[ADR-0037](../../decisions/0037-transfer-routes-and-warm-target.md)・[ADR-0045](../../decisions/0045-allowlist-registration-recorded-in-boundary.md)。

- core の表は `wallet-orchestrator`・`rebalancer`・運用画面（セレモニーの記録）が書く。鍵マテリアルはどの表にもない（境界の中の HSM・MPC か、オフラインの機器だけ）。
- 署名の境界の記録は `custody-prod` のアカウントにあり、`prod` のアカウントから書き換えられない。core の表と食い違ったら、境界の記録を正とする。保存先（DB の種類）は `custody-signing-poc` の後に決める（[data-model.md](../data-model.md) の 9 節）。
- **名前**：署名方針の宛先の種類は、データモデルでは `tier_hot`・`tier_warm`・`tier_cold`（利用者用ウォレットの段階）・`house_wallet`（本システムの財産）・`user_allowlisted`・`other`（[data-model.md](../data-model.md) の 7 節の N2。ADR-0035 の本文の `house_hot`・`house_warm`・`house_cold` に当たる）。

## 1. ER 図

```mermaid
erDiagram
    wallet_targets ||--o{ wallets : "target per asset and tier"
    wallets ||--o{ internal_transfers : "from_wallet"
    wallets ||--o{ internal_transfers : "to_wallet"
    ceremonies ||--o{ internal_transfers : "cold signs"
    ceremonies ||--o{ wallets : "created cold key"
    key_holders }o--o{ ceremonies : "holders present"
    signing_policy_bundles ||--o{ signing_records : "rule decided"
    approvers }o--|| signing_policy_bundles : "listed in approvers bundle"
    boundary_destinations ||--o{ signing_records : "user_allowlisted"

    wallets {
        uuid wallet_id PK
        text property_class
        text tier
        text asset
        text address UK
        text status
    }
    wallet_targets {
        text asset PK
        text tier PK
        int version PK
        numeric target_ratio
    }
    internal_transfers {
        uuid transfer_id PK
        text route
        numeric amount
        text state
        text txid
    }
    ceremonies {
        uuid ceremony_id PK
        text kind
        text site
    }
    key_holders {
        uuid holder_id PK
        smallint key_slot
        text site
    }
    signing_policy_bundles {
        bytea bundle_id PK
        text kind
        int version
        text state
    }
    approvers {
        uuid approver_id PK
        text role
    }
    signing_records {
        uuid request_id PK
        bytea bundle_id
        text rule_no
        text txid
    }
    boundary_destinations {
        uuid account_id PK
        text asset PK
        text address PK
        timestamptz recorded_at
    }
```

## 2. 表（core）

### 2.1 `wallets`

本システムが管理するアドレスと、その段階と財産の区分。入金アドレス（利用者ごと）は [deposits.md](deposits.md) の `deposit_addresses` に置き、ここに入れない。定義元：[custody-and-keys.md](../custody-and-keys.md) の 4・14 節、[ADR-0005](../../decisions/0005-ledger-balances-and-trade-settlement.md)。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `wallet_id` | `uuid` | NOT NULL | |
| `property_class` | `text` | NOT NULL | `user`（利用者の財産。台帳の `wallet:<tier>:<asset>`）・`house`（本システムの財産。`house_wallet:<asset>`） |
| `purpose` | `text` | NOT NULL | `custody`・`house`・`performance_bond`（履行保証暗号資産。法務の L2）・`change`（BTC のお釣り）・`eth_lane`（[withdrawals.md](withdrawals.md) の `eth_lanes`） |
| `tier` | `text` | NOT NULL | `hot`・`warm`・`cold` |
| `asset` | `text` | NOT NULL | |
| `address` | `text` | NOT NULL | |
| `key_ref` | `text` | NOT NULL | 境界内の鍵の参照（HSM・MPC の鍵の ID か、コールドの鍵の組の ID）。鍵マテリアルでない |
| `status` | `text` | NOT NULL | `active`・`draining`（作り直しで残りを移している）・`retired` |
| `created_ceremony_id` | `uuid` | NULL | コールドの鍵を作ったセレモニー |
| `created_at` | `timestamptz` | NOT NULL | |

- キー：PK `(wallet_id)`。UK `(asset, address)`。
- CHECK：`purpose = 'performance_bond' <= (property_class = 'house' AND tier = 'cold')`。`(tier = 'cold') <= (created_ceremony_id IS NOT NULL)`。
- 段階ごと・資産ごとに別の鍵（別のアドレス）にする。利用者の財産と本システムの財産を同じアドレスに置かない（I17）。
- 本システムのウォレットの許可リスト（宛先として使ってよいアドレス）は、この表の `active` の行から作る署名付きのバンドルで境界に入れる（`kind = house_allowlist`。追加は 24 時間後に有効）。
- RLS：なし（`wallet-orchestrator`・`rebalancer`、読むのは `reconcilers`）。区分：C。保持：消さない（古いアドレスへの入金を監視する）。S1 の量：数十行。

### 2.2 `wallet_targets`

段階ごとの目標と補充の閾値。値はウォレットの方針の設定（署名付きのバンドル）から入れる。定義元：[ADR-0037](../../decisions/0037-transfer-routes-and-warm-target.md) の「目標と幅」、同 14 節。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `asset` | `text` | NOT NULL | |
| `tier` | `text` | NOT NULL | `hot`・`warm` |
| `version` | `integer` | NOT NULL | |
| `target_ratio` | `numeric(7,6)` | NOT NULL | 利用者の暗号資産に対する目標（ホット 0.01、ウォーム 0.02） |
| `refill_ratio` | `numeric(7,6)` | NULL | ホットの補充の閾値（目標の 0.5） |
| `min_transfer_ratio` | `numeric(7,6)` | NOT NULL | 移し替えの最小の額（その段階の目標の 0.1） |
| `effective_at` | `timestamptz` | NOT NULL | |

- キー：PK `(asset, tier, version)`。CHECK：`target_ratio > 0 AND target_ratio < 1`。
- `legal.hot_ratio_max`（AppConfig）はここに持たない。ネットワークにつながる額の分子は、ホット ＋ ウォーム ＋ 集約の前の入金アドレスの残高（[ADR-0006](../../decisions/0006-wallet-tiers-and-cold-ratio.md) の 2026-11-15 の注記）。
- RLS：なし（設定）。区分：M。保持：消さない。S1 の量：数行。

### 2.3 `internal_transfers`

ウォレットの間の移し替え。経路は [ADR-0037](../../decisions/0037-transfer-routes-and-warm-target.md) の表だけ。台帳の `internal_transfer` の仕訳は、ブロードキャストの時でなく確定時に書く。定義元：[custody-and-keys.md](../custody-and-keys.md) の 4.1・14 節。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `transfer_id` | `uuid` | NOT NULL | 冪等キー `transfer:<transfer_id>` |
| `route` | `text` | NOT NULL | `hot_to_cold`・`warm_to_cold`・`warm_to_hot`・`cold_to_warm`・`hot_to_house`（手数料の日次の移動と精算の `to_house`）・`house_to_hot`（精算の `to_user` だけ） |
| `asset` | `text` | NOT NULL | |
| `amount` | `numeric(38,0)` | NOT NULL | |
| `from_wallet_id`・`to_wallet_id` | `uuid` | NOT NULL | |
| `state` | `text` | NOT NULL | 既定案：`requested`・`approving`・`ceremony`・`signing`・`broadcast`・`completed`・`rejected`（値の一覧は custody-and-keys の領域が確認する） |
| `policy_rule_no` | `text` | NULL | DT-POL の行（P08〜P12、P16） |
| `settlement_batch_id` | `uuid` | NULL | 本システムの持ち分の精算（[reconciliation-and-trust.md](reconciliation-and-trust.md) の 2.3 節） |
| `ceremony_id` | `uuid` | NULL | `cold_to_warm` |
| `txid` | `text` | NULL | |
| `fee_paid` | `numeric(38,0)` | NULL | チェーンの手数料（`network_fee_expense`） |
| `journal_id` | `uuid` | NULL | 確定で書いた `internal_transfer` の仕訳 |
| `requested_by` | `text` | NOT NULL | `rebalancer` か運用者の ID |
| `created_at`・`completed_at` | `timestamptz` | — | |

- キー：PK `(transfer_id)`。CHECK：`amount > 0`。`(route = 'cold_to_warm') = (ceremony_id IS NOT NULL)`。`route <> 'house_to_hot' OR settlement_batch_id IS NOT NULL`。`from_wallet_id <> to_wallet_id`。UK `(settlement_batch_id) WHERE state <> 'rejected'` — 1 つのバッチを 2 回移さない。
- 索引：`(state) WHERE state NOT IN ('completed','rejected')` — 照合の途中の項目（移し元は減り、移し先は確定の記帳前）。
- 精算の `to_user`（本システムのウォレット → 利用者用ホット）は `house_to_hot` で移す（2026-12-26 に決定。[ADR-0037](../../decisions/0037-transfer-routes-and-warm-target.md)）。承認の期限が切れるか拒否された依頼は `rejected` にし、同じバッチで作り直す。
- RLS：なし。区分：F・C。保持：取引の記録と同じ。S1 の量：1 日 数十行（10 分ごとの判定のうち、最小の額を超えたものだけ）。

### 2.4 `ceremonies`

コールドのセレモニーの記録。録画とともに保存し、外部の監査で年 1 回確認する。定義元：同 5.2・14 節。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `ceremony_id` | `uuid` | NOT NULL | |
| `kind` | `text` | NOT NULL | `scheduled`（営業日に 1 回）・`adhoc`・`key_generation`・`holder_rotation` |
| `site` | `text` | NOT NULL | 保管の場所 |
| `holder_ids` | `uuid[]` | NOT NULL | 3 人以上 |
| `witness_id` | `uuid` | NOT NULL | 立会いの者 |
| `device_id` | `text` | NOT NULL | オフラインの機器の番号 |
| `request_ids` | `uuid[]` | NOT NULL | バンドルに入れた依頼（移し替え、出金） |
| `txids` | `text[]` | NULL | 署名した取引 |
| `recording_ref` | `text` | NOT NULL | 録画の置き場所 |
| `started_at`・`ended_at` | `timestamptz` | — | |

- キー：PK `(ceremony_id)`。CHECK：`cardinality(holder_ids) >= 3`。`NOT (witness_id = ANY (holder_ids))`。
- RLS：なし（運用画面）。区分：A。保持：消さない。S1 の量：年に 約 250 行。

### 2.5 `key_holders`

コールドの鍵の保持者。5 つの鍵（3-of-5）、場所は東京 2・大阪 2・その他 1、鍵ごとに主と副。定義元：[ADR-0034](../../decisions/0034-cold-key-quorum-and-locations.md)、同 5.1・14 節。

| 列 | 型 | NULL | 説明 |
| --- | --- | --- | --- |
| `holder_id` | `uuid` | NOT NULL | 社員の ID |
| `key_slot` | `smallint` | NOT NULL | 1〜5 |
| `site` | `text` | NOT NULL | |
| `primary_or_backup` | `text` | NOT NULL | `primary`・`backup` |
| `valid_from`・`valid_to` | `timestamptz` | — | |

- キー：PK `(holder_id, key_slot, valid_from)`。CHECK：`key_slot BETWEEN 1 AND 5`。
- 排他制約：同じ時点に、1 人が 2 つ以上の `key_slot` を持たない（`EXCLUDE USING gist (holder_id WITH =, tstzrange(valid_from, valid_to) WITH &&)`）。`(key_slot, primary_or_backup)` も期間で重ならない。
- RLS：なし。区分：A。保持：消さない。S1 の量：10 行と交代の履歴。

## 3. 署名の境界の記録（`custody-prod`）

保存先は未定で、ここは項目の形だけを決める。どれも境界内の部品だけが書き、監査のために別のアカウントにコピーする。どの記録も、東京と大阪の両方に書けてから応答を返す。各行に、書いた境界の世代（`epoch`）を持ち、古い世代からの書き込みは拒否する（[ADR-0076](../../decisions/0076-signature-on-record-in-both-regions-before-release.md)）。

| 記録 | 主な項目 | 書き込み元 | 定義元 |
| --- | --- | --- | --- |
| `signing_policy_bundles` | `bundle_id`（コンテンツハッシュ）、`kind`（`policy`・`approvers`・`house_allowlist`）、`version`、`prev_hash`、`state`（`drafted`・`signed`・`pending`・`active`・`retired`・`withdrawn`）、`signatures`、`effective_at`、`retired_at` | `policy-verifier` | [custody-and-keys.md](../custody-and-keys.md) の 6.3・14 節、[ADR-0075](../../decisions/0075-signed-config-bundles-for-policies-and-rules.md) |
| `approvers` | `approver_id`、`role`（運用・財務・コンプライアンス・セキュリティ）、`credential_public_keys`、`valid_from`、`valid_to`、`bundle_id` | `approval-verifier` | [ADR-0036](../../decisions/0036-approver-keys-and-approval-payload.md) |
| `signing_records` | `request_id`、`subject_id`（出金か移し替えの ID。置き換えと作り直しは、同じ `subject_id` に別の `request_id` を持つ）、`request_kind`（`user_withdrawal`・`replacement`・`recreation`・`internal_transfer`・`deposit_sweep`・`house_transfer`）、`account_id`（出金だけ）、`destination`、`bundle_id`、`rule_no`、`approver_ids`、`tx_digest`（受け付けた取引の要約）、`accepted_at`、`signed_tx`、`txid`、`asset`、`amount`、`fee`、`amount_jpy`（境界内の参照価格で計算し直した額）、`inputs_or_nonce`、`signed_at` | 署名記録の部品 | 同 6.1・14 節 |
| `boundary_destinations` | `account_id`、`asset`、`address`、`destination_kind`、登録時の利用者のパスキー署名、`recorded_at`（境界が受けた時刻）、`revoked_at` | `policy-verifier` | [ADR-0045](../../decisions/0045-allowlist-registration-recorded-in-boundary.md)、[withdrawals.md](../withdrawals.md) の 15 節 |
| `boundary_credentials` | `account_id`、`credential_id`、`public_key`、`recorded_at`、`revoked_at`、認証情報の変更イベント（TOTP の再設定、メール・電話番号の変更、回復）とその時刻 | 同上 | 同上 |
| `tripwire_events`（コピー） | [ops-and-observability.md](ops-and-observability.md) の 2.6 節と同じ項目。境界内の監視が自分で止めたもの | 境界内の監視 | [ADR-0066](../../decisions/0066-automatic-withdrawal-tripwires.md) |

- 境界は有効なバンドルを常に 1 つだけ持つ（[ADR-0035](../../decisions/0035-signing-policy-bundle-and-decision-table.md) の 2026-11-15 の注記）。`state = active` の行は `kind` ごとに 1 つ。
- `signing_records` は、signer に依頼する前に `tx_digest` と `accepted_at` を書き（受け付け）、署名後に `signed_tx` と `txid` を書く。`signed_tx` は、東京と大阪の両方に書けてから渡す。大阪への切り替えでは、この記録から出金の行と拘束を戻す。`account_id`・`destination`・`fee` はそのために持つ（ADR-0076）。
- `signing_records` の `request_id` は一意で、同じ依頼の ID に 2 度署名しない。同じ入力（BTC）・同じ nonce（ETH）に別の取引で署名しない（`nonce-and-utxo-guard`）。
- 自動署名の累計（口座の 24 時間 300 万円、ホットの自動の累計がホットの目標の 50%）は `signing_records` から数える。
- 72 時間と 24 時間の待ちは `recorded_at` で数える。境界の記録は個人データを含まない（ID、公開鍵、アドレス）。S1 で 30 万口座分。

## 4. 段階ごとの変化

- S2：資産が増え、`wallets` と `wallet_targets` が資産の数で増える。ETH のトークンを扱うとき、集約の手数料を送る経路（[ADR-0041](../../decisions/0041-eth-deposit-detection-and-sweep.md)）の `route` を追加する。
