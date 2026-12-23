---
status: proposed
date: 2026-12-23
---

# ADR-0083: 期間の決まっていない行は、証は 1 年、使い終わった印は 90 日で消す

## Context

- 記録、使用量、監査、ファイル、クロールの結果の保持は、ほかの ADR で決まっている。
- 次の行は、いつ消すかがどこにも書かれていない：承認、ライブビューの印、引き渡し、処置と異議、サイトの申し出、外したキーとメンバー、消えたホスト、秘密の取り出しの監査。
- 決めないままにすると、行は残り続ける。サイトの申し出には、本システムの利用者でない人の連絡先が入る。
- 期間の法令上の要否は、法務の L5・L8・L9 の確認待ちである。

## Options

1. **行を「証」「使い終わった印」「人が書いた文と連絡先」の 3 つに分け、1 年・90 日・もっと短い期間で消す**
2. 全部を監査ログと同じ 1 年にする
3. 法務の結論まで消さない

## Decision

1 を採用する。値は始めの値で、法務の L5・L8・L9 の後に確定する。

| 組 | 期間 | 行 |
| --- | --- | --- |
| 証 | 終わりから 1 年 | `platform_audit_events`、`secret_releases`、`vault_audit_events`、`tenant_restrictions`、`restriction_appeals`、`site_requests`（連絡先を除く）、外した `global_denylist`、`api_keys`、`members`、`support_grants`、`mcp_grants`、`hosts`、`host_events`、`ops_flag_events`、`file_deliveries` |
| 使い終わった印 | 90 日（台帳と同じ） | `approvals`、`egress_grants`、`live_tickets`、`viewer_sessions`、`replay_tickets`、`handoffs`、`session_files`、`files` の行、`crawl_jobs`、`site_verifications` |
| 人が書いた文 | 7 日 | `approvals.agent_reason`、`handoffs.request_text` |
| 申し出た人の連絡先 | 答えてから 90 日 | `site_requests.contact_ciphertext` |

- 監査ログの期間（`legal.audit_retention_days`）を変えたら、「証」の期間も同じ値に合わせる。
- テナントが `closed` になったら、上の期間を待たずに消す。残すのは、使用量と請求（L11）、監査（1 年）、記録を消した証（1 年）、処置（1 年）、保全の対象、名前を空にした `tenants` の行だけである。
- 規則のデータの変更（`rule_changes`）、イメージと世代の一覧、`legal.*` の変更の記録は消さない。個人のデータを含まず、行も少ない。
- 照会と保全の行は、L9 の結論まで消さない。
- 消す仕事は、どの行でも先に `legal_holds` を読む。

### 退けた理由

- 2 は、エージェントや人が書いた文を、調べに要らない期間まで持つ。
- 3 は、外の人の連絡先を、目的が終わった後も持ち続ける。

## Consequences

- 良くなること：全部の表に、消える時がある。連絡先は、証より先に消える。
- 引き受けるコスト：
  - 90 日を過ぎた引き渡しや承認の細かい経緯は、監査ログの行からしか分からない。
  - 法務の結論で期間が変われば、消す仕事の値を直す。

## Confirmation

- CI のスキーマの検査で、保持の期間を書いていない表を拒む。
- 毎日、期間を過ぎた行の数を表ごとに数える。0 でなければ知らせる。
- `closed` のテナントの行を全部の表で数え、残してよい表のほかが 0 であることを確かめる。
