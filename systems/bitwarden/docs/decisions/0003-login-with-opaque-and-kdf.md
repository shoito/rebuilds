---
status: proposed
date: 2026-12-23
---

# ADR-0003: ログインは OPAQUE で行い、引き伸ばしは端末の Argon2id で行う

## Context

ログインには、パスワードを知っていることの証明が必要である。しかし、サーバーがパスワードか、それと同じ力を持つ値を受け取ると、その値を見た者が推測の材料を得る。

- 本家は、マスターキーからさらに導いた値（master password hash）をサーバーに送り、サーバーは保存した値と比べる。保存時は、KMS の鍵で列を暗号化する。KDF は、2026-11 より前のアカウントが PBKDF2 の 600,000 回、以後が Argon2id の 6 回・32 MiB（[白書](https://bitwarden.com/help/bitwarden-security-white-paper/)、2026-12-23 に確認）。
- OPAQUE（[RFC 9807](https://www.rfc-editor.org/rfc/rfc9807)）は、登録時もサーバーにパスワードを表示しない認証の方式である。ログインの成功で、端末だけが `export_key` を得る。サーバーはこの値を知らない。
- Argon2id の推奨は、RFC 9106 の 1 番目が 2 GiB・1 回・4 レーン、2 番目が 64 MiB・3 回・4 レーン（[RFC 9106](https://www.rfc-editor.org/rfc/rfc9106)）。OWASP の最小は 19 MiB・2 回・1 レーン（[Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)）。
- 本家のヘルプは、iOS で 64 MiB を超えると自動入力の時に警告が出るとしている（[KDF algorithms](https://bitwarden.com/help/kdf-algorithms/)）。
- 上の研究の攻撃には、サーバーが KDF の回数を下げて返し、端末がそれに従うものがある（[ADR-0002](0002-key-hierarchy-and-server-knowledge.md) の論文の BW07、LP04）。

## Options

ログイン：

1. **OPAQUE（RFC 9807）**
2. 導いたハッシュを送り、サーバーで比べる
3. パスキーだけにし、マスターパスワードを持たない

KDF：

- a. **Argon2id、64 MiB・3 回・4 レーン（RFC 9106 の 2 番目）を初期値にし、実機の計測で決める**
- b. Argon2id の 2 GiB（RFC 9807 の推奨の構成と同じ）
- c. PBKDF2

## Decision

1 と a を採用する。

- **構成**：RFC 9807 の推奨のうち、ristretto255・SHA-512・HKDF-SHA-512・HMAC-SHA-512 を使い、鍵の引き伸ばしの Argon2id のメモリだけを a の値に下げる。推奨の構成からの変更なので、暗号のレビューの対象に明記する。
- **OPRF のシード（`oprf_seed`）とサーバーの秘密鍵は、`login-keyservice` だけが持つ。** 別の AWS アカウントに置き、KMS でラップし、起動時にだけメモリに開く。登録の記録は Aurora に置く。DB だけを盗んだ者は、推測したパスワードから `export_key` を計算できない。RFC 9807 の 10.11 節は、シードが隠されていなければローカルの辞書攻撃を受けうること、サーバーが侵害されれば辞書攻撃は避けられないこと、それを避けるには複数のサーバーでの OPRF の分担が必要なことを書く。シードを別に置くことの効果は、この裏返しとして暗号のレビューで確認する。複数のサーバーでの分担は S2 以降の候補に残す。
- **`export_key` から AK を開く鍵を導く。** ログインのパスワード計算と、保管庫を開く計算が 1 回で済む。`export_key` を外へ出さず、HKDF のラベルを分ける。
- **順序**：OPAQUE → 2 段階認証 → ラップした AK を返す。2 段階認証は、サーバーがラップ済みの鍵を渡すかを決めるもので、暗号の保護には数えない。方式と回復コードの扱いは Auth0 の題材を引き継ぐ（[ADR-0021](../../../auth0/docs/decisions/0021-authenticator-model-and-assurance-levels.md)、[ADR-0023](../../../auth0/docs/decisions/0023-otp-and-recovery-codes.md)）。
- **推測の制限**：試行の数え方は [Auth0 の ADR-0024](../../../auth0/docs/decisions/0024-attack-protection-counters-and-enforcement.md) の形。存在しないアカウントには、RFC 9807 の 6.3.2.2 節の偽の応答を返す。
- **オフラインの解錠**：OPAQUE はサーバーが必要である。オフラインでは、端末にだけ置く包み（`local_wrap`：端末ごとの乱数を塩にした Argon2id）で開く（[ADR-0010](0010-unlocked-state-and-lock.md)）。
- **マスターパスワードの条件**：15 文字以上、組み合わせの規則は課さず、漏えいの一覧と照合する。15 文字は、単独で使うパスワードへの NIST SP 800-63B-4 のリクエストと同じ値である（[SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)）。値は 2026-12-23 に PM が決定（P8）。

### 強さを替えるとき

| 場面 | 端末の振る舞い |
| --- | --- |
| サーバーが返した構成の番号が、端末に組み込んだ許可リストにない | 計算せずに止め、警告する |
| 許可リストにあるが、現在の既定より弱い | ログインの成功後に、登録をやり直し、AK をラップし直す。2 つを 1 つのトランザクションで入れ替える |
| 廃止した構成のまま長く使われていないアカウント | 移行だけを行う画面で受け、普段の画面では開かない |
| 端末のメモリが足りず計算できない | 弱い構成に下げない。パスキーか、別の端末の承認を案内する |

- 2 は、サーバーがログインのたびに推測の材料を受け取る。実装は簡単だが、「サーバーは学ばない」と言えない。
- 3 は、S1 の利用者の端末で PRF がそろわない。
- b は、スマートフォンの自動入力の中で動かない見込みである。c はメモリの負荷がなく、専用機器での推測に弱い。

## Consequences

- 良くなること：サーバーと、TLS を終端する途中の機器に、パスワードの材料が渡らない。DB だけの盗難に、オフラインでの推測を許さない。
- 引き受けるコスト：
  - **`oprf_seed` を失うと、マスターパスワードで誰も開けなくなる。** 大阪へのコピーと、2 人での復元の訓練が必要である（[runbooks/login-key-loss-or-compromise.md](../runbooks/login-key-loss-or-compromise.md)）。
  - シードを替えるには、利用者ごとの登録のやり直しが要り、次のログインまで古いシードを残す。
  - 端末の計算の時間が増える。

## Confirmation

- RFC 9807 と RFC 9106 のテストベクトル。
- 異常系のテスト：許可リストにない構成、弱い構成への下げ、偽のサーバーの鍵、途中で切れた移行。
- `kdf-device-poc`（E2 の前）：基準端末 5 種類で、WebAssembly とネイティブの時間とメモリを測り、a の値を確定する。目標は NFR-001。
- 漏れのテスト：`account-api` と `login-keyservice` の記録に、パスワード、`export_key`、OPAQUE の途中の値が出ない。
