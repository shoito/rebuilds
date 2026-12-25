---
status: proposed
date: 2026-12-23
---

# ADR-0026: 審査の遷移の書き方と、人の決定の証拠

## Context

[ADR-0004](0004-review-pipeline-and-human-decisions.md) は、遷移を `transitionSubmission()` の 1 か所だけが書くと決めた。残っているのは次の点である。

- 審査員が画面を開いたまま帰る。2 人が同じ提出を決める。開発者が取り下げた瞬間に、審査員が承認する。
- 開発者が質問に答えないまま、何か月も残る。
- 「却下には必ず人」を、コードの約束だけで守ると、1 つの不具合で破れる。
- `signing-service` は、審査の承認を自分で確認する（[ADR-0003](0003-trust-chain-and-key-custody.md)）。しかし、読む相手が `review-service` の書いた行だけなら、`review-service` を乗っ取れば承認を偽れる。

## Options

1. **バージョン付きの条件の更新、期限のある担当、DB の制約に加えて、人の決定にパスキーの署名を付ける**
2. 行のチェーンと DB の制約だけ
3. 外のワークフローの製品に、状態を持たせる

## Decision

1 を採用する。

- 遷移は `UPDATE ... WHERE id = ? AND state = ? AND row_version = ?` で書く。同じトランザクションで `review_events` と outbox に追加する。0 行なら、読み直して画面に示す。遷移の全行は [review-pipeline.md](../architecture/review-pipeline.md) の DT-REV-001 が正本である。
- **担当は期限付きで割り当てる。** 期限は 45 分で、画面を操作している間は延びる。切れたら待ち行列の元の場所に戻し、書きかけの所見は残す。
- 期限は `next_action_at` に書き、Worker が進める。形は[メルカリの ADR-0002](../../../mercari/docs/decisions/0002-transaction-state-machine-and-single-purchase.md) と同じ。`needs_info` は 14 日で、`withdrawn`（応答なし）に移す。却下とは数えない。
- **DB の制約**：`rejected` の決定の行は、決めた人の ID、条、根拠がないと入らない。新しいアプリの `approved` は、決めた人の ID がないと入らない。
- **人の決定の署名**：審査員が決めるとき、提出の ID、ビルドのハッシュ、`listing_snapshot` のハッシュ、`scope`、結果、指針と決定表のバージョンを正規形にし、そのハッシュにパスキーで署名する。`signing-service` は、審査員の公開鍵の一覧を自分で持ち、承認の署名を検証する。形は [Coinbase の ADR-0036](../../../coinbase/docs/decisions/0036-approver-keys-and-approval-payload.md) に揃える。
- 自動承認には、人の署名がない。`signing-service` が代わりに求める証拠は、[ADR-0033](0033-signing-evidence-and-daily-ledger.md) の DT-KEY-003 が正本である（所見への解析の環境の署名、人が承認した前のビルド、同じ決定表のバージョンなど）。新しいアプリに自動承認が付いていれば、署名を拒否する。

### 他の案を選ばなかった理由

- **2**：`review-service` か `catalog` に書ける者が、審査を通ったことにできる。
- **3**：遷移表が製品の設定に入り、試験と差分のレビューがしにくい。審査は題材の核である。

## Consequences

- 良くなること：人が見た中身と、署名されるものが、同じハッシュで結ばれる。
- 引き受けるコスト：
  - 決定のたびにパスキーの操作が必要である。1 人が 1 日に決めるのは 12 件ほど（月 120 時間、1 件 30 分）なので、負担は小さい。
  - 自動承認は、人の署名ほど強く守れない。乗っ取られたときの範囲は、既存のアプリの更新に限られる。

## Confirmation

- 表駆動：DT-REV-001 の全行と、表にない組み合わせがすべて拒否されること。
- 性質：PROP-REV-001・PROP-REV-002（ADR-0004）。同じ提出に、決定は高々 1 つ（PROP-REV-003）。決定した提出のハッシュは、審査員が署名したハッシュと一致する（PROP-REV-004）。
- 異常系：別の提出の署名、外れた審査員の鍵、書き換えたハッシュ、新しいアプリの自動承認を `signing-service` に送って落とす。
