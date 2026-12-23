# Intent: Bitwarden を AI エージェント主体で再構築する

- Author: shoito
- Status: draft
- Date: 2026-12-23

## Problem

人が使うパスワードは増え続け、覚えられない。そこで、使い回す、短くする、表計算のファイルに書く、チャットで送る。1 つのサイトから漏れたパスワードで、別のサイトに入られる。会社では、退職した人が共有のパスワードを知ったまま残る。

パスワード管理はこれを解くが、新しい問いを作る。全部のパスワードを 1 つのサービスに預けるなら、そのサービスが盗まれたとき、作った会社の中の人が悪いとき、何が起きるのか。中心の問いはこれである。

**サーバーが丸ごと盗まれたら、パスワードはどこまで守れるか。**

答えは「端末で暗号化しているから」だけでは足りない。2026 年の研究は、サーバーが嘘をつくことまで考えると、広く使われる製品にも、中身が読まれる・書き換えられる道があったことを示した（[USENIX Security 2026 の発表のページ](https://www.usenix.org/conference/usenixsecurity26/presentation/scarlata)、2026-12-23 に要旨を確認）。公開鍵のすり替え、暗号文の入れ替え、回復の道、古い方式への対応が、その道になった。

そして、この題材では**守れないこと**を正しく言うことも、設計の一部である。弱いマスターパスワード、解錠した端末、悪いクライアントの配布は、暗号だけでは守れない。

## Proposed outcome

日本の個人と中小企業を最初の顧客に、次の価値を届ける。

- **読めない**：サーバーは、パスワード、URL、項目の名前を知らない。運用者も回復できない。
- **すり替えさせない**：サーバーが古い状態・別の項目・別の人の鍵を返したら、端末が気づく。気づけない場合は、どの場合かを書く。
- **失わない**：オフラインで直しても、2 台で同時に直しても、パスワードが黙って消えない。
- **間違った相手に渡さない**：偽のサイトには入力しない。
- **会社で使える**：担当の範囲で共有し、抜けた人の後に何を変えるべきかが分かる。

### MVP（S1）に含める

- 個人の保管庫：ログイン情報、カード、個人の情報、メモ。パスワードの生成、履歴
- クライアント：Web、ブラウザの拡張、iOS、Android
- 端末どうしの同期。オフラインの閲覧と編集
- 自動入力（ブラウザ、スマートフォン）
- パスキー：サイトのパスキーを預かって使う。本製品へのログインにもパスキーを使う
- 組織と共有：コレクション、役割、招待、脱退
- 回復：個人の回復コード、組織の回復
- 2 段階のログイン
- 取り込み（主な製品とブラウザの CSV）と書き出し
- 組織の監査の記録
- 漏えいしたパスワードの照合

### MVP の後の Epic で扱う

- 自分のサーバーで動かす形（セルフホスト）
- 開発者向けの秘密の管理
- 緊急時のアクセス（前もって決めた相手への引き渡し）
- 期限つきの送付
- AI エージェントへの認証情報の貸し出し。**境界だけは今決める**（[ADR-0013](decisions/0013-agent-boundaries.md)）：エージェントは、使った結果、パスキーの署名、短い期限のトークンだけを受け取り、鍵とパスワードの値を受け取らない

### 守るべき振る舞い

- 平文の中身、鍵、マスターパスワードを、サーバー・記録・問い合わせの画面へ送らない。
- 検証に失敗した暗号文・鍵・目録を、黙って受けない。警告し、手元の状態を保つ。
- 競合で負けたパスワードを捨てない。
- 利用者の操作なしに入力しない。送り元が合わないフレームに入力しない。
- 回復、端末の追加、ログインの手段の変更を、必ず本人に知らせる。
- 守れないことを、守れるように書かない。

### 成功の基準

| ID | 基準 | 目標 | いつ |
| --- | --- | --- | --- |
| K1 | 本番の DB の写しを渡した外部の診断で、中身が 1 件も読めない | 0 件（強さの条件を満たす試験のアカウント） | 公開の前、以後は年 1 回 |
| K2 | `evil-server` の攻撃（論文の分類を含む）を、端末が拒むか、文書に「守れない」と書いてある | 100% | E2 以後、リリースごと |
| K3 | 同期・競合・移行によるパスワードの喪失 | 0 件 | 公開後ずっと |
| K4 | 誤った送り元への入力 | 0 件 | 公開後ずっと |
| K5 | 登録した人が 7 日以内に取り込むか、10 件以上を保存し、2 台目をつなぐ | 40%（仮） | 公開 3 か月後 |
| K6 | 登録の時に回復コードの保管を確かめた割合 | 80%（仮） | 公開 3 か月後 |
| K7 | 組織で、抜けた人が開けたパスワードを 30 日以内に変えた割合 | 60%（仮） | 公開 6 か月後 |

K5 は、端末の匿名の集計と、サーバーから見える数だけで測る。中身を見て測らない。

## Affected users and systems

- 個人の利用者、家族の端末
- 組織のメンバー、管理者、回復の管理者
- 本システムの運用者とサポート（中身は読めない）
- ログイン先のサイトとアプリ
- ブラウザの拡張のストア、App Store、Google Play
- 漏えいの一覧の提供者（Pwned Passwords）、決済の代行、APNs・FCM、メールの配信

## Constraints

- 本家のサーバー、クライアント、SDK、暗号のライブラリを核に使わず、ソースを写さない。公開の白書とヘルプは、事実の出典として引く（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- 暗号の部品と手順を発明しない。公開の標準と汎用のライブラリを組み合わせ、出典を付ける。
- **独立した暗号のレビューが終わるまで、暗号に関わる実装を受け入れない**（[ADR-0001](decisions/0001-platform-and-stack.md)、[quality.md](quality.md)）。
- KDF などの値は、出典か、名前の付いた PoC を持つ。
- 利用者のデータは日本国内に置く。
- 識別子は `<Brand>`・`<brand>` で書く（[リポジトリ共通の ADR-0006](../../../docs/decisions/0006-brand-neutral-identifiers.md)）。

## Non-goals

- 本家とのデータや API の互換。取り込みは、利用者が書き出したファイルだけで行う
- デスクトップの専用アプリ、コマンドラインの道具（S1）
- 解錠した端末のマルウェアへの守り
- 運用者による回復、中身の検索、なりすましでのサポート
- 社員の行動を細かく見張る機能
- 組織の外の人との、アカウントなしの共有（期限つきの送付は後の Epic）

## Open questions

### 法務の確認待ち

結論を書かない。一次情報から確かめられたことだけを書く。確認日は 2026-12-23。

| # | 問い | 確かめたこと | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- | --- |
| L1 | 預かる暗号文は、当社にとって個人データか。漏えいの時の報告はどうなるか。組織との関係は委託か（令和 8 年の改正の、委託先の義務の免除が当たるか、組織との契約に何を書くかを含む）。社員の行動の記録をどう扱うか | ガイドライン（通則編）は、個人に関する情報を、暗号化などで秘匿化されているかを問わないとする。高度な暗号化等の措置が講じられたデータの漏えいは報告を要しないとする。Q&A 6-19 は、評価された方式の適切な実装と、鍵の管理（鍵を分ける、遠くから消す、第三者が使えない、のいずれか）を挙げる。Q&A 7-53 は、クラウドの事業者が個人データを取り扱わない場合を述べる。令和 8 年の改正の中身と施行の日は**未検証** | 0002〜0004、0012、[runbooks/vault-store-breach.md](runbooks/vault-store-breach.md) | E3、E8、E12、公開 |
| L2 | 漏えいの照合、決済、計測、アプリとサイトの結びつきの確かめ（Digital Asset Links）、入力の失敗の申告で、利用者の端末から外部へ送る情報の通知・公表が要るか | 電気通信事業法 27 条の 12 は、対象の事業者に、送る情報の内容と送り先などを通知するか、容易に知りうる状態に置くことを求める | 0011 | E10 |
| L3 | 暗号の機能を持つソフトの配布（海外のストア、海外の利用者、ソースの公開）に、輸出の許可や手続きが要るか | 外為法 25 条、貿易外省令 9 条 2 項 9 号（公知の技術の扱い）がある。経済産業省の Q&A は取得できず**未検証** | 0001、0009 | E11、公開 |
| L4 | 捜査機関などから、復号できないデータの提出や協力を求められたとき、何を出し、どう答えるか | 現行の刑事訴訟法に、電磁的記録提供命令（102 条の 2、218 条）と、協力の求め（111 条の 2）の規定がある | 0002、0006、0009 | E13 |
| L5 | 利用者が死亡したとき、相続人の求めにどう応じるか。アカウントと中身は相続の対象か | 民法 896 条は、一身専属のものを除き、財産上の権利義務を承継するとする | 0006、緊急時のアクセス | E9、E13 |
| L6 | 未成年の契約と、保護者の関わり | 民法 5 条は、未成年者の法律行為に、原則として法定代理人の同意を求める | 登録、契約 | E12 |
| L7 | 継続の課金の表示、申し込みの最終確認の画面、解約の導線 | 特定商取引法 11 条・12 条の 6、取消しの 15 条の 4 | 契約 | E12 |
| L8 | 使うライブラリのライセンス、本家の名称と商標、公開のソースを見た人の関わり方 | 本家のサーバーは AGPL 3.0、クライアントは GPL 3.0 が基本で、一部は別のライセンス。商標はライセンスの対象外で、許可が要ると書く | 0001、名称 | E1、公開 |
| L9 | 端末から海外の相手（漏えいの一覧、push、ストア）へ渡る情報は、外国の第三者への提供に当たるか | 個人情報保護法 28 条 | 0011、知らせ | E10 |
| L10 | 脆弱性を調べて報告した人の法的な扱いを、受付の方針にどう書けるか（不正アクセス禁止法、本家と同じ形の約束の可否） | 確かめていない | [ADR-0076](decisions/0076-vulnerability-intake-and-disclosure.md) | E13（`vulnerability-intake`） |
| L11 | 請求書と帳簿の保存の求めを、決済の代行の書類で満たせるか（税務の確認） | 確かめていない | [ADR-0068](decisions/0068-payment-provider-and-sales-channels.md) | E12 |

### PM の判断待ち

| # | 問い | 推奨 | 置き場所 |
| --- | --- | --- | --- |
| P27 | 有料のプランの価格の額（P11 は売る範囲だけを決めた） | 推奨なし。費用の見込みと試しの組織の声を見て、売り始める前に決める | [billing-and-plans.md](architecture/billing-and-plans.md) |

### PM の確認済みの決定

2026-12-23 に、どれも推奨のとおりに決めた。番号は判断待ちのときのまま使う。

| # | 問い | 決定 | 置き場所 |
| --- | --- | --- | --- |
| P1 | 組織の回復で、個人の保管庫を対象から外すか（本家は利用者の鍵を戻せる） | 外す。仕事用のコレクションを分ける。抜けた人の仕事用は、2 人の承認と本人への知らせで、名指しの 1 人に渡せるようにする。渡すまで、期限で勝手に消さない。引き継ぎの実行は、CR-37 のレビューが済むまで出さない（DOC-075） | [ADR-0006](decisions/0006-recovery-without-operator-access.md)、[recovery.md](architecture/recovery.md) の 4.4 節・4.6 節 |
| P2 | 一般のメンバーの指紋の照合を必須にするか | 管理者と回復の鍵は必須、一般は勧めて「未確認」を表示。未確認が 20% を超えた組織には、警告を出し続ける | [ADR-0005](decisions/0005-organization-sharing-and-key-verification.md) |
| P3 | ページの中に候補を出す画面を S1 で入れないか | 入れない | [ADR-0008](decisions/0008-autofill-and-passkey-origin.md) |
| P4 | Web のクライアントでの解錠を、既定で許すか | 個人は許して説明する。組織は管理者が止められる | [ADR-0009](decisions/0009-client-integrity-and-distribution.md) |
| P5 | 回復コードの作成を飛ばせるか | 飛ばせるが、戻せないことへの同意を求める | [ADR-0006](decisions/0006-recovery-without-operator-access.md) |
| P6 | 組織の SSO と SCIM を MVP に入れるか（依頼の MVP の一覧にない） | 入れない。鍵の形だけ用意する | [ADR-0002](decisions/0002-key-hierarchy-and-server-knowledge.md) |
| P7 | 自動の施錠の既定と上限 | 拡張 15 分・上限 4 時間、スマートフォン 1 分・上限 15 分 | [ADR-0010](decisions/0010-unlocked-state-and-lock.md) |
| P8 | マスターパスワードの最小の長さ | 15 文字。組み合わせの規則なし | [ADR-0003](decisions/0003-login-with-opaque-and-kdf.md) |
| P9 | 漏えいの照合を既定で入れるか | 切り。初めて使う時に説明して選ぶ | [ADR-0011](decisions/0011-breached-password-check.md) |
| P10 | 監査の保持の期間 | 既定 1 年、最長 7 年。量の見込みは 90 日で約 41 GB、1 年で約 164 GB（1 人 1 日 30 件の仮定）。90 日より古いものは S3 に置く | [ADR-0012](decisions/0012-organization-admin-and-audit.md)、[capacity.md](architecture/capacity.md) の 7.1 節 |
| P11 | プランと価格、無料の範囲 | 個人の無料は端末の数を絞らない。共有と監査を有料に。個人・家族の有料のプランは S1 で売らない。守りと組織の回復は分けて売らない（有料のプランに含める）。価格の額は P27 | [billing-and-plans.md](architecture/billing-and-plans.md) の 4.1 節 |
| P12 | サイトの TOTP の種を、パスワードと同じ保管庫に入れてよいか | 許す。2 つの要素が 1 か所になることを説明する | [web-client-and-extension.md](architecture/web-client-and-extension.md) |
| P13 | ファイルの添付を S1 に入れるか | 入れない。1 項目 64 KiB まで | [ADR-0004](decisions/0004-ciphertext-format-and-crypto-agility.md) |
| P14 | マスターパスワードに加える第 2 の秘密を持たせるか | S1 は持たせず、強さの条件とパスキーで補う。S2 で選べる形を検討 | [ADR-0002](decisions/0002-key-hierarchy-and-server-knowledge.md) |
| P15 | 対応する OS とブラウザの下限 | iOS 17、Android 14（自動入力だけなら下げる余地あり）、主なブラウザの直近 2 つ | [ADR-0008](decisions/0008-autofill-and-passkey-origin.md) |
| P16 | クライアントのソースを公開するか | 公開を推す。再現できるビルドを外から確かめるのに要る。公開しないと、公開の記録に書いたコミットも外から確かめられない。L3・L8 の結論まで `legal.source_publication_allowed` は `false` のままにし、結論で見直す | [ADR-0009](decisions/0009-client-integrity-and-distribution.md) |
| P17 | 2 段階のログインを設定しない人に、新しい端末のメールの確認を外す設定を認めるか（本家は認める） | 認めない。使い回したパスワード 1 つで入られる | [login-and-sessions.md](architecture/login-and-sessions.md) の 10 節 |
| P18 | マスターパスワードは分かるが、2 つ目の要素・回復コード・開ける端末を全部失った人を、メールと 72 時間の待ちで通すか | 通さない。2 段階のログインの設定の時に、回復コードの確かめを求める | [recovery.md](architecture/recovery.md) の 10 節 |
| P19 | 作り直しの後に、前の保管庫を封じて 90 日残すことを、規約と画面に書くか | 書く。早く消せることも書く | [recovery.md](architecture/recovery.md) の 10 節 |
| P20 | 組織の書き出しの禁止を、個人の保管庫に効かせないか（本家は個人にも効く） | 効かせない | [ADR-0063](decisions/0063-signed-policies-that-only-tighten.md) |
| P21 | 監査を外のシステム（SIEM）が取りに来る API を S1 に入れるか | 入れない。ファイルの書き出しで始める | [admin-and-audit.md](architecture/admin-and-audit.md) の 10 節 |
| P22 | 平文の書き出しを S1 で出すか | 警告つきで出す。出さないと、ほかの製品へ移れない | [import-export-and-health.md](architecture/import-export-and-health.md) の 10 節 |
| P23 | PC で、預かったパスキーを使うたびに本人の確かめを求め続けるか | S1 は求め続け、使うのをやめた割合を見る。確かめたと偽る案は採らない | [passkeys.md](architecture/passkeys.md) の 10 節 |
| P24 | iOS のキーボードの上に、利用者名の候補を出すか | S1 では出さない。サイトと利用者名の一覧が、保管庫の外に残る | [mobile-clients.md](architecture/mobile-clients.md) の 10 節 |
| P25 | 払わない組織の共有の項目を、いつ消すか | 180 日と 3 回の知らせの後 | [ADR-0069](decisions/0069-behaviour-after-payment-stops.md) |
| P26 | 運用に最低 7 人を置けるか | 置く。足りなければ公開を遅らせる。兼ねると、1 人の乗っ取りで DB と種の両方が漏れる | [ADR-0075](decisions/0075-operator-access-and-split-of-secrets.md) |

### 選定・計測で決めるもの（法務以外）

| 名前 | 決めること | 期限 |
| --- | --- | --- |
| `kdf-device-poc` | Argon2id の値、本体での解錠の時間（iOS の自動入力の拡張では動かさない） | E2 の前 |
| `crypto-library-review` | 使うライブラリと、保守・監査の記録 | E2 の前 |
| `repro-build-poc` | 再現できる成果物の範囲 | E2 の前 |
| `extension-memory-poc` | 拡張の背後の処理での鍵の置き方 | E5 の前 |
| `manifest-poc` | 目録の大きさ、409 の率 | E4 |
| `autofill-extension-shell` | iOS の自動入力の拡張のメモリの上限と、索引の大きさ | E6 |
| `fill-channel-poc` | ブラウザごとの、文書に結んだ通り道の動き（`documentId` の対応を含む） | E7 の `extension-fill` の前 |
| `passkey-origin-poc` | iOS と Android で、結びつきのないアプリの要求が届くか | E7 の `passkey-provider` の前 |
| `collection-rekey-poc` | 組織の上限、鍵の更新の時間 | E8 の前 |
| `opaque-load-poc` | ログインの処理の量と、攻撃時の費用 | E3 |
| `morning-unlock-poc` | 朝のピークの形 | E4 |
| `cost-baseline-poc` | S1 の費用 | E1 |
| 外部の暗号のレビュー | 委託先、範囲、費用 | E1 で契約 |

## 出典

確認日はすべて 2026-12-23。

- 本家：[Security White Paper](https://bitwarden.com/help/bitwarden-security-white-paper/)、[architecture/README.md](architecture/README.md) の 1.4 節の各ページ、[サーバーのライセンスの説明](https://github.com/bitwarden/server/blob/main/LICENSE_FAQ.md)、[商標の指針](https://github.com/bitwarden/server/blob/main/TRADEMARK_GUIDELINES.md)
- 研究：[Scarlata ほか、USENIX Security 2026](https://www.usenix.org/conference/usenixsecurity26/presentation/scarlata)（確かめたのは要旨。本文の細目は PDF だけにあるので**未検証**）、[DOM-based Extension Clickjacking](https://marektoth.com/blog/dom-based-extension-clickjacking/)
- 標準：[RFC 9106](https://www.rfc-editor.org/rfc/rfc9106)、[RFC 9807](https://www.rfc-editor.org/rfc/rfc9807)、[RFC 9180](https://www.rfc-editor.org/rfc/rfc9180)（置き換える文書の [draft-ietf-hpke-hpke-06](https://datatracker.ietf.org/doc/draft-ietf-hpke-hpke/) が RFC Editor の列にある）、[RFC 9052](https://www.rfc-editor.org/rfc/rfc9052)、[RFC 9771](https://www.rfc-editor.org/rfc/rfc9771)、[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)、[WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/)、[CXF 1.0](https://fidoalliance.org/specs/cx/cxf-v1.0-ps-20250814.html)、[CRYPTREC 暗号リスト](https://www.cryptrec.go.jp/list.html)
- 法令：[個人情報保護法](https://laws.e-gov.go.jp/law/415AC0000000057)、[ガイドライン（通則編）](https://www.ppc.go.jp/personalinfo/legal/guidelines_tsusoku/)、[個人情報保護委員会の Q&A](https://www.ppc.go.jp/personalinfo/faq/APPI_QA/)、[電気通信事業法](https://laws.e-gov.go.jp/law/359AC0000000086)、[総務省の外部送信規律のページ](https://www.soumu.go.jp/main_sosiki/joho_tsusin/d_syohi/gaibusoushin_kiritsu.html)、[外為法](https://laws.e-gov.go.jp/law/324AC0000000228)、[貿易外省令](https://laws.e-gov.go.jp/law/410M50000400008)、[刑事訴訟法](https://laws.e-gov.go.jp/law/323AC0000000131)、[民法](https://laws.e-gov.go.jp/law/129AC0000000089)、[特定商取引法](https://laws.e-gov.go.jp/law/351AC0000000057)
- **未検証**：漏えいの報告の規則を改める動きと令和 8 年の改正の細目（個人情報保護委員会の資料が PDF だけにあり、Web のページで確かめられない）、輸出管理の Q&A（経済産業省のページが取得を断った）
