---
status: proposed
date: 2026-12-21
---

# ADR-0017: 端末の状態を報告と MDM の照合で持ち、古さを決める

## Context

ポリシーの軸の 1 つは「端末の状態」（会社の端末か、OS の更新、ディスクの暗号化、MDM への登録）である（[ADR-0006](0006-policy-model-and-compilation.md)、[ADR-0012](0012-identity-federation-and-user-binding.md)）。端末の状態を、誰が、いつ、どれだけ確かめて PoP の判定に渡すかを決める。

- クライアントの報告だけでは、改ざんしたクライアントが「良い状態」を名乗れる。
- MDM の API は、テナントごとに提供者が違い、反映が遅い（数十分〜数時間）。API が止まることもある。
- PoP は制御の面に通信の 1 件ごとの問い合わせをしない（[ADR-0001](0001-platform-and-stack.md)）。

## Options

1. **クライアントの報告だけを使う**
2. **MDM の API の値だけを使う**
3. **クライアントの報告を流れの最初に使い、MDM の API の値で後から照らす。食い違いと古さは「不明」に落とす**

## Decision

3 を採用する。

- クライアントは、端末の状態（`managed`、`os_patch_level`、`disk_encrypted`、`mdm_enrolled`、`client_version`）を 15 分ごととネットワークの変化のたびに集め、端末の鍵（TPM・Secure Enclave）で署名して、流れを開くときに PoP へ渡す。PoP の `tunnel-gw` は署名を端末の証明書で確かめ、`TenantContext` と一緒に接続に付ける（[ADR-0007](0007-tenant-isolation-in-shared-proxy.md)）。
- 報告が 60 分より古い（スリープの後など）とき、各項目を `unknown` とする。
- `identity-sync`（制御の面）は、テナントが MDM の API をつないだ場合、1 時間ごとに端末の一覧と状態を取り、クライアントの報告と照らす。食い違った項目は、次の ID の差分で「この端末のこの項目は `unknown`」として PoP に配り、一致に戻れば上書きを消す差分を配る（利用者と組の差分と同じ流れ。[ADR-0053](0053-scim-intake-and-identity-delta.md)）。
- **一覧がおかしい時の守り**（2026-12-23 に決めた。DOC-100。表は [identity-and-provisioning.md](../architecture/identity-and-provisioning.md) の DT-ID-004）：空の一覧、急に減った一覧、API の誤りは、取得の失敗とみなして照合に使わない。多くの端末が一度に食い違ったら、保留して管理者に確かめる。
- ポリシーの条件は、各項目について `true`・`false`・`unknown` の 3 つを持つ。`unknown` をどう扱うかは規則が決める（既定の雛形は「会社の端末の条件で `unknown` は当たらない」）。
- 端末の状態の確かめは、端末の検査（EDR）ではない（intent の Non-goals）。

### 他の案を選ばなかった理由

- **1**：改ざんしたクライアントの報告をそのまま信じる。端末の鍵の署名で「その端末のクライアントが言った」までは分かるが、中身の正しさは分からない。
- **2**：API の反映の遅れと停止が、そのまま PoP の判定に出る。MDM をつながないテナントでは何も使えない。

## Consequences

- 良くなること：
  - 流れの最初に、制御の面に問い合わせずに端末の状態を使える。
  - 改ざんしたクライアントの報告は、MDM をつないだテナントでは 1 時間以内に `unknown` に落ちる。
- 引き受けるコスト：
  - MDM をつながないテナントでは、報告の正しさを確かめられない。管理の画面にそう表示する。
  - MDM の提供者ごとのアダプターが要る（S1 は Intune と Jamf から。**未検証**の選定）。

## Confirmation

- 表駆動のテスト（DT-STEER-003）：報告の有無・古さ・署名の正誤・MDM との食い違いで、各項目が `true`・`false`・`unknown` のどれになるかが表のとおり。
- 性質（PROP-STEER-002）：署名の合わない報告、別の端末の証明書で署名した報告は、すべての項目が `unknown` になる。
