---
status: proposed
date: 2026-12-23
---

# ADR-0008: 自動入力とパスキーは、送り元を確かめ、利用者の操作でだけ動かす

## Context

保管庫がどれだけ固くても、偽のサイトにパスワードを入力すれば終わる。自動入力は、利用者より正確に URL を見比べられる一方、間違えれば、利用者が何もしないうちに渡してしまう。

- 本家は、ページを開いた時の自動入力を既定で切り、信用しない iframe では無効にするか警告する（[Autofill](https://bitwarden.com/help/auto-fill-browser/)、2026-12-23 に確認）。URL の照合の既定は「ベースドメイン」で、ホスト、前方一致、完全一致なども選べる（[URI match detection](https://bitwarden.com/help/uri-match-detection/)、同日に確認）。
- 拡張がページの中に出す画面は、ページから操作できる。研究者は、拡張の部品を透明にして重ね、1 回のクリックで値を取り出す手口を、11 製品の既定の設定で示した。ログインの情報は、多くの製品で既定ではサブドメインでも出るので、サブドメインの弱点とも組み合わさる。同じ記事は、ページの外の別の窓で出す形が最も安全だとする（[DOM-based Extension Clickjacking](https://marektoth.com/blog/dom-based-extension-clickjacking/)、同日に確認）。
- 拡張の content script は、ページの JavaScript とは分かれた世界で動くが、DOM は共有する（[Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)、同日に確認）。
- パスキーは、送り元（origin）と結びつくので偽のサイトでは働かない。ただし、保管する側が送り元を正しく渡すことが前提である。

## Options

入力の起こし方：

1. **利用者の操作のたびに、拡張の持つ画面（ツールバーの窓、右クリック、ショートカット）で入力する**
2. ページの入力欄の隣に、候補を出す（本家のインラインのメニュー）
3. ページを開いた時に自動で入力する

照合の既定：

- a. **候補は登録可能なドメイン（公開接尾辞の一覧）で探し、1 回の操作で入力するのはホストが同じときだけ**
- b. 登録可能なドメインが同じなら入力する

パスキーの鍵：

- x. **秘密鍵を項目として暗号化し、端末どうしで同期する**
- y. 端末の安全な領域に置き、同期しない

## Decision

1・a・x を採用する。

### 入力の判定（DT-FILL）

判定は `vault-core` の `origin-match` だけが行い、4 つの端末で同じ表を使う。下の表は考え方で、組み合わせを足した表の正本は [autofill.md](../architecture/autofill.md) の 4.2 節にある。

| 状況 | 結果 |
| --- | --- |
| 保存したホストと同じ、https、一番上のフレーム | 利用者の操作 1 回で入力 |
| 登録可能なドメインは同じで、ホストが違う | 候補に出し、両方のホストを見せて確認する |
| 保存した URL が https で、今が http | 入力しない |
| iframe で、フレームの送り元が保存と一致し、一番上とは違う | 送り元の名前を見せて確認する |
| iframe で、フレームの送り元が保存と一致しない | 入力しない。一番上が一致していても同じ |
| `sandbox` で送り元がない、`data:`、`about:blank` の偽装 | 入力しない |
| 見えない入力欄（大きさ、透明度、画面の外） | その欄に入れない |
| 国際化ドメインで、文字の種類が混ざる | 符号化したホストを見せて確認する |
| 会社が束ねた同等のドメイン | 利用者か組織が登録した組だけ、同じホストとして扱う |

- 送り元は、ブラウザが拡張に渡す送り手の情報（タブとフレーム）から取る。ページや content script が言う URL を使わない。
- content script には、入力する 1 件の値だけを、送り元をもう一度確かめてから渡す。鍵、一覧、ほかの項目を渡さない。
- **ページの DOM に、値を選ぶ画面を置かない。** 2 はクリックの乗っ取りの的になる。利用者には 2 が便利だが、S1 では入れない（P3。2026-12-23 に PM が決定）。
- 「使うだけ」の項目でも、入力した値はページから読める。
- 公開接尾辞の一覧（[publicsuffix.org](https://publicsuffix.org/)）は `vault-core` に組み込み、リリースごとに更新する。

### スマートフォン

- iOS は認証情報の提供の拡張（[ASCredentialProviderViewController](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller)）、Android は Credential Manager の提供者（[Credential providers](https://developer.android.com/identity/sign-in/credential-provider)、Android 14 以上）。
- Android では、呼び出したアプリの署名と、サイト側の Digital Asset Links を提供者が確かめる。ブラウザが代わりに送り元を伝えるのは、許可の一覧にある署名のアプリだけから受ける（同文書、2026-12-23 に確認）。
- アプリ向けの入力は、OS が結びつけを示したときだけ 1 回の操作にし、それ以外は警告つきの確認にする。

### パスキー

- 鍵の組は ES256（[WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/)）で、端末で作り、秘密鍵は項目の暗号文の中にだけ置く。同期する鍵なので、バックアップの可否の印（BE）を真にする。状態の印（BS）は、サーバーが暗号文を受けた後にだけ真にする（[ADR-0044](0044-passkey-registration-durability.md)）。署名の数え上げは 0 のままにする。認証器の証明（attestation）は「なし」。
- 登録と認証のたびに、利用者の操作と本人の確かめ（生体か解錠のやり直し）を求め、行ったときだけ UV の印を立てる。
- RP ID は送り元から確かめる。1 つの項目に複数のパスキーを許す（本家は 1 項目に 1 つ。[Storing passkeys](https://bitwarden.com/help/storing-passkeys/)、同日に確認）。
- 秘密鍵は、画面、コピー、履歴に出さない。書き出しは、暗号化した形だけで行う。別の製品との受け渡しは、[CXF 1.0](https://fidoalliance.org/specs/cx/cxf-v1.0-ps-20250814.html)（Proposed Standard）の形にそろえ、受け渡しの手順の CXP は仕様が固まってから入れる。
- 組織のコレクションで共有したパスキーは、抜けた人も写しを持ちうる。相手のサイトで登録を消すことを、[ADR-0005](0005-organization-sharing-and-key-verification.md) の「変えるべきパスワード」に含める。
- **本製品のログインに使うパスキーは、本製品の保管庫に入れさせない。** 締め出しになる。
- y は、端末の喪失で鍵を失い、共有もできない。端末の外に出ない鍵がほしい利用者には、OS か物理の鍵を勧める。
- 3 は、利用者が見ていない間に、差し込まれたスクリプトへ渡る。b は、`user.example.com` のように利用者が作れるサブドメインで漏れる。

> 2026-12-23 の注記：BS を「いつも真」から「サーバーが受けた後に真」に直した。受ける前に端末を失うと鍵が戻らないのに、サイトへ「控えがある」と伝えることになるためである。

## Consequences

- 良くなること：偽サイトとクリックの乗っ取りに、画面の作りと照合の表で備えられる。
- 引き受けるコスト：操作が本家より 1 回多い。サブドメインを多く使うサイトで確認が増える。入力欄の見つけ方は、サイトごとに壊れ続ける。
- 残る穴：正しいサイトに差し込まれた悪いスクリプトは、入力した値を読める。

## Confirmation

- 表駆動：DT-FILL の全行を、偽サイトの試験の一式（`site-sim`：入れ子の iframe、似たドメイン、http、透明の重ね、途中の遷移）で、実際の Chrome・Firefox・Safari・iOS・Android に対して回す。
- 性質のテスト（PROP-FILL-001）：任意の保存した URL とフレームの組で、フレームの送り元が一致しないとき、値が content script に渡らない。
- 通しのテスト：使われるサイト 200 の入力の成功の率（NFR-010）。本物のアカウントは使わない。
- WebAuthn の適合の試験：`site-sim` の RP で、登録と認証、UV、RP ID の拒否。
