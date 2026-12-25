---
status: proposed
date: 2026-12-21
---

# ADR-0070: 鍵とシークレットの台帳と、交換の周期

## Context

この題材は、性質の違う鍵を多く持つ。テナントの TLS の発行 CA（PoP の HSM。[ADR-0005](0005-tls-interception-and-tenant-ca.md)）、バンドルの署名鍵（署名の境界。[ADR-0006](0006-policy-model-and-compilation.md)、[ADR-0013](0013-agent-boundaries.md)）、ID の差分の署名鍵（[ADR-0053](0053-scim-intake-and-identity-delta.md)）、端末の発行 CA（[ADR-0054](0054-device-certificate-lifecycle.md)）、明示型プロキシの Cookie の鍵（[ADR-0055](0055-explicit-proxy-authentication.md)）、ログの HMAC の鍵（[ADR-0056](0056-event-envelope-spool-and-count-reconciliation.md)）、書き出しの宛先の鍵（[ADR-0057](0057-siem-export-delivery.md)）、テナントのデータキー（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)、[ADR-0062](0062-pop-tenant-data-keys-dual-wrap.md)）。

- 鍵ごとに、置き場所・使える者・交換の周期・漏れたときの手順が決まっていないと、交換の時に別の鍵と取り違えたり、漏れたときの範囲を説明できなかったりする。
- KMS の鍵の階層と入れ替えの形は Auth0 の題材にある（[Auth0 の ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)、[ADR-0046](../../../auth0/docs/decisions/0046-signing-key-lifecycle.md)）。
- テナントの TLS の CA の交換は、テナントの端末へのルート証明書の再配布を伴うことがあり、テナントの作業になる。

## Options

1. **鍵の台帳を 1 つの表で持ち（置き場所、使える役割、交換の周期、新旧の重ね、漏れたときの手順）、台帳の外の鍵を作らない。交換は新旧を重ねる形にする**
2. 鍵ごとに、使う領域の文書と ADR に書く
3. すべての鍵を同じ周期（1 年）で交換する

## Decision

1 を採用する。台帳の正本は [security.md](../architecture/security.md) の 8 節の表で、鍵を追加する・変えるときは先に台帳を直す。

- **使える者を 1 つにする**：どの鍵も、使える役割（サービスのタスクロールか、人の 2 人の組）を 1 つに決める。break-glass の役割も、署名と CA の鍵の `Sign`・`Decrypt` を持たない（Auth0 の ADR-0056 と同じ）。
- **鍵を分ける**：バンドルの署名鍵と ID の差分の署名鍵は別にする（ID の差分は人の承認なしに署名するため。[ADR-0053](0053-scim-intake-and-identity-delta.md)）。PoP は、バンドルの種類ごとに信じる鍵を分け、ID の差分の鍵で署名したポリシーバンドル・カタログのバンドルを受けない。
- **新旧を重ねる**：署名鍵は、新しい鍵を先に PoP と端末の信頼リストに入れ、行き渡ってから署名を切り替え、古い鍵を一定の期間（台帳の「重ね」）の後に外す。
- **周期は鍵の性質で決める**：リーフ証明書のように短く使う鍵は短く、ルート CA のように再配布が重い鍵は長く、HMAC のように交換で照合が切れる鍵は既定で交換しない（漏れの疑いで交換）。周期の値は台帳に書く。
- **漏れたとき**：台帳の行ごとに、範囲（どのテナント、どの PoP）と手順の文書を書く。テナントの TLS の CA は [runbooks/tenant-ca-compromise.md](../runbooks/tenant-ca-compromise.md)。
- 3 を選ばないのは、テナントのルート CA を毎年替えると、テナントに毎年の再配布を求めることになり、HMAC の鍵を毎年替えると 1 年をまたいだ照合ができなくなるためである。2 を選ばないのは、交換と漏れの手順が文書に散らばり、鍵の数と置き場所を数えられないためである。

## Consequences

- 良くなること：
  - 鍵の数、置き場所、使える者を 1 つの表で数えられ、HSM・KMS の記録の照合（[runbooks/README.md](../runbooks/README.md) の 5 節）の対象がはっきりする。
  - 漏れたときの範囲を行ごとに事前に説明できる。
- 引き受けるコスト：
  - 新しい鍵を作る変更は、台帳の更新とセキュリティの承認を要する。
  - 新旧を重ねる間、PoP と端末は 2 つの鍵を信じる。

## Confirmation

- IAM の検査（CI と毎週）：台帳の「使える者」以外の役割が、KMS の鍵の `Sign`・`Decrypt`・`GenerateDataKey` を持たない。台帳にない KMS の鍵・HSM の鍵がない。
- 異常系のテスト：ID の差分の鍵で署名したポリシーバンドルを `pop-agent` が読み込まない。外した古い鍵で署名したバンドルを読み込まない。
- 訓練：半年に 1 回、監視用テナントで CA の交換を通す（[runbooks/README.md](../runbooks/README.md) の 5 節の「CA の交換の訓練」）。
