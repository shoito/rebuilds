# Data model: 契約と席

組織の契約、遷移、席、使えるもの、決済代行とのつなぎ。振る舞いは [billing-and-plans.md](../billing-and-plans.md)。個人の無料のアカウントは、この領域に行を持たない。

書き込み元は `account-api` の契約の部分と `worker`。状態を変えるのは `transition_contract()` だけ。すべての列が「読める」。**カード番号と、代行の画面に入れた値は届かない**（[ADR-0068](../../decisions/0068-payment-provider-and-sales-channels.md)）。

## 1. ER 図

```mermaid
erDiagram
    organizations ||--|| org_contracts : "one contract"
    org_contracts ||--o{ org_contract_transitions : "append only"
    org_contracts ||--o{ org_seat_periods : "per period"
    org_contracts ||--o{ org_entitlements : "features and limits"
    org_contracts ||--|| org_billing_contacts : "invoice address"
    org_contracts ||--o{ billing_checkouts : "written before the call"
    org_contracts ||--o{ contract_notices : "to owners"

    organizations {
        uuid org_id PK
    }
    org_contracts {
        uuid org_id PK
        text plan
        text state
        text billing_source
        timestamptz restricted_at
    }
    org_contract_transitions {
        uuid transition_id PK
        text from_state
        text to_state
    }
    org_seat_periods {
        uuid org_id PK
        date period_start PK
        int seat_max
    }
    org_entitlements {
        uuid org_id PK
        text entitlement_key PK
        text value
    }
    org_billing_contacts {
        uuid org_id PK
        text email
    }
    billing_checkouts {
        uuid checkout_id PK
        text state
    }
    contract_notices {
        uuid notice_id PK
        text kind
        timestamptz sent_at
    }
    billing_webhook_inbox {
        text provider PK
        text provider_event_id PK
        timestamptz processed_at
    }
```

`billing_webhook_inbox` は、処理するまでどの組織のものか分からないので、線を引かない。

## 2. 契約

**`org_contracts`**

| 列 | 意味と制約 |
| --- | --- |
| `org_id` | 主キー |
| `plan` | `team`。`personal` は行を作らない |
| `state` | `trialing`・`active`・`past_due`・`restricted`・`ended`（DT-BILL-001） |
| `billing_source` | `provider`・`app_store`・`play`。S1 は `provider` だけ |
| `provider_customer_ref`、`provider_subscription_ref` | 代行の番号 |
| `period_start`、`period_end`、`interval` | 月か年。日付は日本時間で数える |
| `trial_ends_at`、`cancel_at_period_end` | |
| `seat_limit` | 管理者が置いた上限。任意 |
| `restricted_at` | 180 日を数える起点。`restricted` の時だけ。CHECK |
| `deletion_requested_at`、`deletion_requested_by` | 所有者の求め。14 日後に消す。どの所有者も取り消せる |
| `terms_version` | 同意した約款のバージョン（`legal.org_contract_terms_version`。L1） |
| `created_at`、`updated_at` | |

- 所有者の依頼の行を、`state` を変えずに持つ。待ちの間も、契約は現在の状態のまま動く。
- `ended` の後も行を残す。期間は法務と税務の確認待ち（L11）で、`ADR-0081` は決めていない。

**`org_contract_transitions`**：`transition_id`、`org_id`、`from_state`、`to_state`、`event`、`caused_by`（`worker`・`owner`・`ops`）、`evidence_ref`、`occurred_at`。追記だけ。

**`contract_notices`**：`notice_id`、`org_id`、`kind`（`before_deletion_60`・`_30`・`_7` など）、`recipient_role`、`sent_at`、`delivery_result`。`ended` へ進む関数は、`restricted_at` より後の 3 種類がそろい、どれも `bounced` でないことを確認する。

## 3. 席と使えるもの

**`org_seat_periods`**：主キー `(org_id, period_start)`。`period_end`、`seat_max`、`added_seats`（`jsonb`：追加した日と数）、`invoiced_at`。`seat_max` は期間内で下がらない。現在の席は `org_members` から数え、ここにはコピーしない。

**`org_entitlements`**：主キー `(org_id, entitlement_key)`。`value`、`override_reason_code`、`override_expires_at`、`updated_at`。

- `entitlement_key` に、保護のための操作の名前（回復、鍵のローテーション、外すこと、照合）を追加できない。CHECK の一覧にない（[ADR-0067](../../decisions/0067-plans-entitlements-and-seats.md)）。

## 4. 請求先と代行

**`org_billing_contacts`**：主キー `org_id`。`company_name`、`contact_name`、`email`、`postal_address`、`updated_at`。代行へ渡す項目と同じ（[ADR-0072](../../decisions/0072-external-destination-register.md)）。会社の担当者の個人データを含む。

**`billing_checkouts`**：`checkout_id`、`org_id`、`seats`、`interval`、`state`（`created`・`redirected`・`confirmed`・`failed`・`expired`）、`idempotency_key`、`provider_ref`、`created_at`、`finished_at`。代行を呼ぶ前に書く。30 日で消す（仮）。

**`billing_webhook_inbox`**：主キー `(provider, provider_event_id)`。`received_at`、`body`、`processed_at`、`result`。中身は信じず、照会のきっかけにだけ使う。処理から 90 日。

## 5. お金

- 金額は、円の整数（`bigint`、名前の終わりを `_yen`）で持つ。ただし S1 では、金額を持つ表がない。単価、税、請求書は代行が持ち、本システムは席数と期間だけを渡す。
- 請求書の控えを本システムも持つべきかは、`legal.invoice_document_source` の結論（L11）で決まる。必要なら、表を 1 つ足す。
