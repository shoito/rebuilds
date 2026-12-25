---
status: proposed
date: 2026-12-21
---

# ADR-0066: legal.* のカタログと、未設定の時に倒す側

## Context

法的に未決の値（復号しない分類の既定、記録する項目の既定、保持期間、マイナンバーの一致の記録など）は、テナントの設定と `legal.*` で持ち、法務の結論（[intent.md](../intent.md) の L1〜L9）が出るまで本番の値を有効にしない（AGENTS.md、[ADR-0005](0005-tls-interception-and-tenant-ca.md)、[ADR-0008](0008-dlp-inline-and-async-boundary.md)、[ADR-0011](0011-event-logs-privacy-and-retention.md)）。

- `legal.*` の値を、L 番号・持ち主・未設定の時の振る舞い・有効期間・承認の記録を持つ一覧（カタログ）で持ち、`legalValue(key, at)` だけで読む形は Coinbase の題材にある（[Coinbase の ADR-0062](../../../coinbase/docs/decisions/0062-legal-config-catalog-and-approval.md)）。フラグの分類と法令のゲートは Uber の題材にある（[Uber の ADR-0043](../../../uber/docs/decisions/0043-flag-taxonomy-legal-gates-and-safety-defaults.md)）。
- この題材で決める必要があるのは、**未設定の時にどちらへ倒すか**である。Coinbase は「止める側・緩めない側、保持は消さない側」にした。この題材の法令の論点は、通信の秘密・個人情報・労務のモニタリング（L2・L3・L5・L9）が中心で、倒す向きが違う。たとえば「記録を消さない」は、社員の利用の記録を長く持つ側になる。
- 一方で、未設定を理由にセキュリティの判定を緩めてはいけない（検査を省略して何も知らせずに通す経路を作らない。[ADR-0004](0004-fail-open-and-fail-closed.md)）。

## Options

1. **Coinbase の ADR-0062 のカタログと手順を引き継ぎ、未設定の時は「復号しない・記録しない・外へ送らない・期間は ADR の既定を上限にする」側に倒す。ただし判定は緩めない（復号できない・送れないことによる結果は [ADR-0004](0004-fail-open-and-fail-closed.md) と各領域の規則に従う）**
2. Coinbase と同じく、未設定の時は止める側・消さない側に倒す
3. カタログを持たず、各領域がテナントの設定の既定として値を持つ

## Decision

1 を採用する。

- カタログの列（`key`、`schema`、`l_ref`、`owner_area`、`dev_default`、`prod_value`、`when_unset`、`effective_from`・`effective_to`、`approval_ref`、`ga_required`）、`legalValue(key, at)` の読み方、承認の手順、lint は Coinbase の ADR-0062 を引き継ぐ。承認は法務（CODEOWNERS）で、エージェントは `prod_value` と `approval_ref` を決めない（[ADR-0013](0013-agent-boundaries.md)）。
- `when_unset` は次の順に倒す。

| 種類 | 未設定の時 |
| --- | --- |
| 復号に関わる値 | 復号しない側（復号しない分類を広く、テナントが外せない） |
| 記録する項目 | 記録しない側（ADR-0011 の既定から増やせない） |
| 保持期間 | ADR の既定の期間を上限にする（延ばせない）。照会の保全（[ADR-0067](0067-legal-request-and-preservation.md)）は消去より先に適用する |
| 日本国外・提供者・テナントをまたぐ使い道 | 送らない・使わない |
| 社員への通知 | 文言が法務の結論による通知画面は本番で出さない。そのかわり、復号を有効にする鍵も未設定なので、通知前に復号が始まらない |
| 事業の登録・届出、輸出の判定 | GA・その国への持ち出しを通さない |

- 判定は緩めない：未設定のために復号できない通信で、本文の検査が必要な規則に当たったものは、[ADR-0004](0004-fail-open-and-fail-closed.md) のリーフ証明書を作れないときと同じ扱い（`balanced` では止める）にはしない。未設定は障害ではなく、復号しない規則に当たったのと同じに扱い、SNI の段階の判定と、テナントが復号しない規則に付けた動作（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）で決める。どちらで決めたかをイベントに書く。
- 一覧（鍵、L 番号、持ち主、未設定の時）は [regulatory-compliance-japan.md](../architecture/regulatory-compliance-japan.md) の 4 節。各値の使い方は持ち主の領域が書く。
- GA の判定（E16 の `ga-decision`）は、`ga_required` の鍵の本番の値が揃っていなければ通さない。
- **試験運用の顧客も同じ所で止める**（P26。2026-12-23 に PM が決定）：事業の登録・届出（L1）、記録する項目、保持期間、復号と社員への周知の同意の形（L2・L3・L5）の本番の値が揃うまで、顧客のテナントの通信を受けない。GA だけを止めると、GA の前の試験運用顧客の通信を、結論のないまま中継・記録してしまう。条件の行は [regulatory-compliance-japan.md](../architecture/regulatory-compliance-japan.md) の 4.2 節。
- 2 を選ばないのは、「記録を消さない」「止める」がこの題材では社員の私的な情報を長く持つ・業務を止める側になり、法務の論点（L2・L3・L5）の向きと合わないためである。3 を選ばないのは、未設定の時の振る舞いと承認の記録を機械で確認できないためである（Coinbase の ADR-0062 の理由と同じ）。

## Consequences

- 良くなること：
  - 法務の結論の前に、本番環境で社内の試験を動かしても、社員の私的な通信の復号と記録が既定より広がらない。
  - 未設定を理由に、何も知らせずに検査を省略する経路ができない（どちらで決めたかが記録に残る）。
  - カタログと手順を他の題材から引き継げる。
- 引き受けるコスト：
  - 顧客に試してもらう時期が、法務の結論より後になる。社内の試験でも、結論までは復号の範囲が狭く、DLP とインラインの CASB の効果が弱い。
  - 保持期間を延ばせないので、長い保持を望む顧客は結論まで待つ。

## Confirmation

- 決定表（DT-LEGAL-001）：カタログのすべての鍵の `when_unset` を、本番の空の値で `legalValue` に流し、4 節の表のとおりの値になる。
- lint：コードの `legal.` の参照はカタログの鍵だけ。法令の値の数の定数をコードに書かない（Coinbase の ADR-0062 と同じ）。
- 設定の検査（[quality.md](../quality.md) の 5 節の E15）：`legal.*` の組み合わせで、復号しない規則の破り（NFR-009）と記録の漏れ（NFR-011）が 0。
