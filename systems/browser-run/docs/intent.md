# Intent: Browser Run を AI エージェント主体で再構築する

- Author: shoito
- Status: draft（2026-12-23 に基礎の設計を書いた。領域の文書と、統合・事実の確認も終えた。データモデルも書いた。PM の受理を待つ）
- Date: 2026-12-23

## Problem

AI のエージェントは、API のない仕事をブラウザで行うようになった。管理の画面を操作し、調べものをし、申し込みの前まで進める。自動化のコードも、画面の写しや PDF を作るためにブラウザを使う。作る側は、次のところで困る。

- **ブラウザの面倒を見るのが重い。** メモリを多く使い、固まり、残ったプロセスが積もる。Chrome は 2 週間ごとに新しくなり、古いままでは欠陥が残る。
- **信頼できないページを、自分のネットワークの中で開くことになる。** エージェントが開くページは、誰が書いたか分からない。ブラウザが乗っ取られれば、社内のネットワークやクラウドの資格情報に届く。
- **エージェントは、ページに書かれた指示に従うことがある。** 「この内容をここへ送れ」と書かれていれば、従いうる。ブラウザは壊れていないので、普通の守りでは止まらない。
- **ログインと承認で止まる。** 本人の確認や支払いには人が要る。パスワードをモデルに渡したくない。
- **何が起きたか分からない。** エージェントが、いつ、どこで、何をしたかを、後から示せない。
- **相手のサイトに迷惑をかける。** 名乗らず、間隔を空けずに読めば、相手の負荷になる。相手からは、見分けも、止めることもできない。

本家 Browser Run（以前の名前は Browser Rendering）は、クラウドのブラウザを CDP・Puppeteer・Playwright・MCP で貸す。1 回だけの操作、ライブビュー、人への引き渡し、記録、クロールも持つ（[公開の文書](https://developers.cloudflare.com/browser-run/)、確認日 2026-12-23）。

**この題材の問い**：AI に渡したブラウザが、悪いページに乗っ取られたら、何を守れるか。リポジトリのほかの題材の多くは、自分が書いたコードを動かす。この題材は、**信頼できないコードと、信頼できない借り手を、同じ機械の上に乗せる**。

## Proposed outcome

日本に置いたブラウザを、AI のエージェントと自動化のコードに貸すサービスを作る。次の 6 つの価値を満たす。

1. **すぐ使える**：頼んでから p95 1 秒でつながる（NFR-002）。既存の Puppeteer・Playwright が、接続の先を変えるだけで動く。
2. **乗っ取られても広がらない**：ブラウザ全体が破られても、ほかのテナントと内部のネットワークに届かない（NFR-006、NFR-007）。
3. **だまされても、被害が絞られる**：行ける先と、使える秘密が、モデルの外で決まる。
4. **人が入れる**：人が見て、引き取り、返せる。人のパスワードはエージェントに見えない。
5. **後から示せる**：何を命じ、どこへつないだかが、ブラウザの外に残る。
6. **相手のサイトに礼儀がある**：名乗り、robots.txt を守り、全テナントの合計で速さを抑える。

守れないものも、最初に書いて伝える。許可したサイトの中での間違った操作、許可したサイトへの持ち出し、入力した後の秘密の 3 つである（[ADR-0002](decisions/0002-microvm-isolation-and-threat-model.md)、[ADR-0010](decisions/0010-prompt-injection-and-approval-gates.md)）。

### MVP（S1）に含める

1. **セッションの貸し出し**：作る、つなぐ、つなぎ直す、待つ時間、延ばす、閉じる。リリースのときの扱い（[ADR-0004](decisions/0004-session-lifecycle-drain-and-patching.md)）。
2. **隔離**：ほかのテナントと内部のネットワークからの隔離、温めたブラウザのプール、使い回してよいもの（[ADR-0002](decisions/0002-microvm-isolation-and-threat-model.md)、[ADR-0003](decisions/0003-single-use-vms-and-warm-pool.md)）。
3. **入り口**：WebSocket の CDP と、エージェント向けの MCP サーバー。止める CDP の命令とその理由（[ADR-0005](decisions/0005-cdp-gateway-and-command-allowlist.md)）。
4. **1 回だけの操作**：スクリーンショット、PDF、HTML、Markdown、リンク、構造化の抽出。
5. **ライブビューと人の介入**：見る、引き取る（ログイン、承認）、返す（[ADR-0008](decisions/0008-live-view-and-control-lock.md)）。
6. **記録**：伏せ方つき（[ADR-0009](decisions/0009-recording-format-masking-retention.md)）。
7. **送り先の制御**：SSRF、内部のアドレス、テナントごとの許可と拒否、ダウンロードとアップロード（[ADR-0006](decisions/0006-egress-proxy-and-ssrf.md)）。
8. **クロール**：署名した名乗り（Web Bot Auth）、robots.txt、速さ、悪用の防止（[ADR-0011](decisions/0011-crawler-identity-and-politeness.md)）。
9. **計測と課金**：ブラウザ時間と同時の数、上限と 429（[ADR-0012](decisions/0012-metering-quotas-and-fairness.md)）。

### MVP の後の Epic で扱う

- WebMCP（E14）、保存して共有するログインのプロファイル（E15）、多くの地域（E16）、大規模な機種の模擬（E17）

### 守るべき振る舞い

- 1 つの VM を、2 つのセッションに使わない（ADR-0003）。
- VM の中から来た値で、課金・認可・送り先を決めない（ADR-0002）。
- VM からの通信は、`egress-proxy` だけを通る。止まったら通さない（ADR-0006）。
- 分類していない CDP の命令を通さない（ADR-0005）。
- 人が操作権を持つ間、自動の操作を VM に届けない（ADR-0008）。
- 秘密の値を、文脈・ログ・記録に出さない（ADR-0007）。
- 承認できるのは人だけ。返事がなければ拒む（ADR-0010）。
- 名乗りを消せない。CAPTCHA と bot の対策を越えようとしない（ADR-0011）。

### 成功の基準

S1 の判定（E13）で、次をすべて満たす。

| 基準 | 値 | 測り方 |
| --- | --- | --- |
| K1 隔離 | テナントの間の漏れ 0、VM の使い回し 0 | `breakout-suite`、外部のペンテスト、見張り |
| K2 送り先 | 内部と、許可の外への到達 0 | `egress-bypass` の集まり、見張り |
| K3 始まり | CDP が使えるまで p95 1.0 秒 | 見張りと本番の計測 |
| K4 貸し出しの成功 | 99.9%（429 を除く） | 本番の計測 |
| K5 直しの速さ | 悪用されている欠陥で 24 時間 | 訓練と実績 |
| K6 操作権 | 人が持つ間に届いた自動の操作 0 | 性質のテスト、本番の操作の記録 |
| K7 秘密 | ログ・文脈・記録への漏れ 0 | 漏れの経路の表 |
| K8 互換 | 支えると決めた Puppeteer・Playwright の組み合わせの試験が 100% 通る | `cdp-compat` の集まり |
| K9 クロール | 速さと robots.txt の破り 0。申し出への対応 1 営業日 | `site-sim`、本番の記録 |
| K10 使用量 | 台帳とホストの差 0.1% 以下、多すぎる請求 0 | 毎日の照らし合わせ |
| K11 費用 | 1 ブラウザ時間 0.20 USD 以下 | 費用の実績（[architecture/README.md](architecture/README.md) の 2.1 節） |

## Affected users and systems

| 誰・何 | かかわり |
| --- | --- |
| 作る人（テナントの開発者） | API・CDP・MCP でブラウザを借りる |
| AI のエージェント | MCP か CDP で操作する。借り手の権限の中で動く。承認はできない |
| 見る人・引き取る人 | テナントの利用者。ログインと承認を行う |
| テナントの管理者 | 許可の一覧、秘密、保持、上限を決める |
| 相手のサイトの持ち主 | 顧客ではない。robots.txt と窓口で意思を示す |
| ページに写っている人 | 顧客ではない。個人のデータが、記録や結果に入りうる |
| 外のシステム | 請求（使用量の行を渡す先。請求書と支払いの手段は P22）、サインイン（Auth0 の題材）、構造化の抽出のモデルの提供者 |

## Constraints

- S1 は東京の 1 つの地域。記録・ファイル・結果・ログを日本の中に置く。
- 本家の実装・製品を核に使わない（[リポジトリ共通の ADR-0007](../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。Chromium は、本家と別の組織が作る第三者の部品として使う（[ADR-0001](decisions/0001-platform-and-stack.md)）。
- 名前は `<Brand>` で書く（[リポジトリ共通の ADR-0006](../../../docs/decisions/0006-brand-neutral-identifiers.md)）。
- 法令の結論が出るまで、当たる機能を本番で有効にしない。値は `legal.*` で持つ。

## Non-goals

- **CAPTCHA と bot の対策を越えること。** 指紋を偽ること、住宅の回線の IP、IP を替えて制限を避けることを含む。後の Epic にも入れない。
- ブラウザのエンジンを作ること。本家は自前のエンジン（Kitesurf、ベータ）も出したが、この題材では作らない。
- エージェントそのもの（計画、モデルの選択）を作ること。
- 悪い指示を見抜けると約束すること。
- テナントの社内のネットワークにあるサイトへつなぐこと（MVP では行わない）。
- WebRTC を使うサイト（ビデオ会議など）を動かすこと（MVP では行わない）。

## Open questions

### 法務の確認待ち

設計はどの結論にも対応できる形にし、結論は書かない。「関係する条文」は、条文に何が書かれているかだけを示す。

| # | 問い | 関係する設計 | 承認を止める spec |
| --- | --- | --- | --- |
| L1 | 著作権法：クロールの結果、画面の写し、PDF を作り、14 日などの間置くことは、誰の複製（第 21 条）か。第 30 条の 4（享受を目的としない利用。ただし、権利者の利益を不当に害する場合を除く）と第 47 条の 5（情報の検索・解析の結果の提供に伴う軽微な利用）は、どの使い方に当たるか。政令の基準を満たすのは誰か。文化庁の考え方は、robots.txt で AI の学習のクローラーを制限する措置に触れている。使い道の申告（特に AI の学習）を受けてよいか、`Content-Signal` などの断りと、何も書かれていない場合をどう扱うか | [crawler.md](architecture/crawler.md)、[quick-actions.md](architecture/quick-actions.md) | E6・E11 の本番 |
| L2 | 不正アクセス禁止法：エージェントが、利用者のクレデンシャルでログインすること。第 2 条第 4 項第 1 号は、アクセス管理者がする場合と、アクセス管理者か利用権者の承諾を得てする場合を除いている。承諾をどう確かめ、残すか。第 4 条以下（クレデンシャルの取得・保管）との関係 | [ADR-0007](decisions/0007-secrets-out-of-context-logs-and-recordings.md) | E7・E8 の本番 |
| L3 | 相手のサイトの利用規約と、業務への影響：規約が自動の操作を禁じるときの、テナントと本システムの責任。負荷が、刑法第 233 条（偽計による業務の妨害）や第 234 条の 2（電子計算機の損壊等による業務の妨害）に問われる場面はあるか。robots.txt を当てない操作の範囲 | [ADR-0011](decisions/0011-crawler-identity-and-politeness.md) | E11 の本番 |
| L4 | 個人情報保護法（集めたもの）：クロールと抽出の結果に個人のデータが入るとき、本システムは委託先か。適正な取得と、要配慮個人情報の取得の制限（第 20 条）をどう満たすか。モデルの提供者へ渡すことは、第 27 条・第 28 条のどれに当たるか | [crawler.md](architecture/crawler.md)、P14 | E6 の抽出、E11 の本番 |
| L5 | 個人情報保護法（記録）：記録とライブビューに写る第三者の個人のデータの、利用の目的、安全管理（第 23 条）、保持の期間、漏えいの報告（第 26 条） | [ADR-0009](decisions/0009-recording-format-masking-retention.md) | E9 の本番 |
| L6 | 電気通信事業法：ブラウザを貸し、通信を中継することは、「他人の通信を媒介する」（第 2 条）に当たるか。登録・届出（第 9 条・第 16 条）と、通信の秘密（第 4 条）。送り先の名前を記録し、止めることとの関係。総務省の参入マニュアルは、内容を変えずに伝えることと、宛先を指定することの両方を満たすかで見分けている。悪用を見つけるために、テナントとホストの組ごとの数を 30 日持つことと、サイトの申し出で、ある送り先を全部のテナントに止めることの扱い | [ADR-0006](decisions/0006-egress-proxy-and-ssrf.md) | E4 の本番 |
| L7 | 情報流通プラットフォーム対処法：クロールの結果や記録の共有のリンクは、「不特定の者によって受信されることを目的とする」通信（第 2 条）に当たるか。当たる機能を作らない線をどこに引くか | [recording.md](architecture/recording.md)、[files.md](architecture/files.md) | 共有のリンクを出す Story |
| L8 | 責任の分け方：エージェントの間違った操作、規約の違反、相手のサイトの損害について、利用規約でテナントと本システムがどう分けるか。止める基準。走っているセッションを閉じる処置（R4）と、止めた間の費用を、規約でどう書くか | [abuse-and-legal.md](architecture/abuse-and-legal.md) | E13（GA） |
| L9 | 捜査機関などからの照会：記録と操作の記録の開示の求め、保全、テナントへの知らせ、保持の期間との関係。案件になる前に、7 日だけ消去を止める仮の印を付けてよいか | [ADR-0009](decisions/0009-recording-format-masking-retention.md) | E9 の本番 |
| L10 | 配布の条件：Chromium の公開のバイナリ、動画の符号化の方式、日本語のフォントを、貸す用途で使う条件。自分でビルドした Chromium の、名前と印の扱い。フォントが画像と PDF に入って利用者に渡ること（候補の Noto CJK の条件は SIL Open Font License 1.1） | [browser-supply-and-patching.md](architecture/browser-supply-and-patching.md) | E5 |
| L11 | 帳簿の保存：使用量の合計と請求の行を、何年残すか。税と会社の帳簿の法令との関係。値が決まるまでは消さない | [metering-and-billing.md](architecture/metering-and-billing.md) | E12 の請求の締め |

### PM の判断待ち

| # | 問い | 推奨 | 置き場所 |
| --- | --- | --- | --- |
| P24 | 請求の通貨を、円と米ドルのどちらにするか（P1 は額だけを決めた） | 推奨なし。請求の製品（P22）を選ぶ時に決める。円にすると、AWS の費用との差の為替を本システムが持つ | [metering-and-billing.md](architecture/metering-and-billing.md) |

### PM の確認済みの決定

2026-12-23 に、どれも推奨のとおりに決めた。番号は判断待ちのときのまま使う。

| # | 問い | 決定 | 置き場所 |
| --- | --- | --- | --- |
| P1 | 始めの価格。S1 の費用は 1 時間 約 0.18〜0.25 USD で、本家の公開の価格 0.09 USD を上回る | 日本の置き場所・許可の一覧・操作の記録を価値にし、0.25 USD 以上で始める。S2 で下げる。通貨は P24 | [architecture/README.md](architecture/README.md) の 2.1 節 |
| P2 | 寿命の上限 6 時間を受け入れるか | 受け入れる。長い仕事は、続きを作り直す手順を示す | [ADR-0004](decisions/0004-session-lifecycle-drain-and-patching.md) |
| P3 | 無料の枠を作るか | 作らない。支払いの手段を確かめた 14 日の試用にする（悪用を減らす） | [abuse-and-legal.md](architecture/abuse-and-legal.md) |
| P4 | サインインなしのライブビューのリンク | 既定で無効。管理者が有効にできる | [ADR-0008](decisions/0008-live-view-and-control-lock.md) |
| P5 | 引き渡しの既定を「見えない」にするか | する | 同上 |
| P6 | 保持：操作の記録 90 日（上限 1 年）、画面の記録 30 日、クロールの結果 14 日 | この値で始める。L5・L9 の結論で見直す | [ADR-0009](decisions/0009-recording-format-masking-retention.md) |
| P7 | robots.txt を、セッションと 1 回だけの操作に当てるか | 当てない。ただし、1 つの送り先への速さの上限は当てる。L3 の結論で見直す | [ADR-0011](decisions/0011-crawler-identity-and-politeness.md) |
| P8 | クロールの間隔 1 秒と、1 つのホストの 1 日 1 万ページ（全テナントの合計） | この値で始める | 同上 |
| P9 | 普通のセッションにも、名乗りの署名を付け、外せなくするか | 付ける。外せなくする | 同上 |
| P10 | 許可の一覧の既定：MCP と秘密では必須、ほかは「公開のサイトは全部よい」 | この線で始める | [ADR-0006](decisions/0006-egress-proxy-and-ssrf.md) |
| P11 | ダウンロードの既定 | 無効。セッションごとに有効にする | 同上 |
| P12 | 使ってはいけない用途の一覧（大量のアカウントの作成、買い占め、投票、個人の追跡など） | 一覧を作り、規約に入れる | [abuse-and-legal.md](architecture/abuse-and-legal.md) |
| P13 | 大阪に、ブラウザのホストを持つか（東京の停止のとき） | S1 は持たない。台帳の写しだけを置き、貸し出しの再開は 24 時間を目安にする | [architecture/README.md](architecture/README.md) の 3 節 |
| P14 | 構造化の抽出のモデル：本システムが選ぶか、テナントが選ぶか | 既定は日本の地域で動くモデル。テナントが自分の鍵で替えられる | [quick-actions.md](architecture/quick-actions.md) |
| P15 | 1 回だけの操作の結果の写し（本家は既定 5 秒） | 既定は写さない。有効にしてもテナントの中だけ | 同上 |
| P16 | テナントの同時の数の既定 | 50。申請で上げる | [ADR-0012](decisions/0012-metering-quotas-and-fairness.md) |
| P17 | S1 の本番の前に、外部のペンテストの合格を条件にするか | する（VM の root からの攻めを含める） | [roadmap.md](roadmap.md) の E13 |
| P18 | 人の返事を待つ間のブラウザ時間に課金するか | する。待つ期限と、かかる額を画面に出す | [ADR-0008](decisions/0008-live-view-and-control-lock.md) |
| P19 | MCP の接続で、秘密の差し込みに毎回の承認を求めるのを既定にするか（セキュリティと決める） | 既定は求めない（`auto`）。ホストと欄の種類の条件で送り先は縛れ、毎回の承認は押し疲れを生む。登録の画面で `approve` を選べる。セキュリティの確認も要る | [mcp-and-agent-safety.md](architecture/mcp-and-agent-safety.md) |
| P20 | テナントの IdP でのサインイン（SSO）を必須にする機能を、S1 に入れるか | 入れる。利用者の自動の出し入れ（SCIM）は S2 | [tenancy-and-access.md](architecture/tenancy-and-access.md) |
| P21 | 契約した同時の数に値を付けるか（P1 と一緒に決める） | 既定の 50 は含め、増やす分だけ月額にする | [metering-and-billing.md](architecture/metering-and-billing.md) |
| P22 | MVP の請求書と支払いを、何で行うか。Stripe の題材は、請求書とサブスクリプションを MVP の外に置いている | 外の請求の製品を、アダプターの後ろで使う。本システムは請求の行までを作る | 同上 |
| P23 | 構造化の抽出のモデルの費用を、ブラウザ時間の価格に含めるか（P1・P14 と一緒に決める） | 含めず、使った量で別に請求する | [quick-actions.md](architecture/quick-actions.md) |

### 選定・計測で決めるもの（法務以外）

| PoC | 決めること | 終わりの条件 |
| --- | --- | --- |
| `microvm-density-poc` | 1 台に置く数、VM の大きさ、ベアメタルの種類 | 代表の 50 ページで、CPU の待ちと遅れの曲線を出す |
| `warm-start-poc` | 補充の時間、温める数 | 起動から CDP の応答まで p95 2 秒以下か |
| `snapshot-uniqueness-poc` | スナップショットから作ってよいか | 乱数・ID・鍵が重ならないことを示せるか |
| `cdp-compat-poc` | 支えるクライアントの幅、許可の一覧の始めの形 | 公式の試験のうち、動かないものの一覧を出す |
| `egress-bypass-poc` | VM のネットワークの形 | 抜け道の一覧の全部が止まる |
| `browser-supply-poc` | 自分でビルドするか、公開のバイナリか | 公開から検査の終わりまで 10 時間以内にできるか |
| `live-view-latency-poc` | 画像か WebRTC か | p95 500 ms |
| `recording-fidelity-poc` | 画面の記録の形と負荷 | 再生の一致と、CPU の増え方 |
| `crawl-cost-poc` | 1 ページの占有、描画が要る割合 | 合成と、所有を確かめたサイトで測る |

## 出典

確認日はどれも 2026-12-23。本家の出典は [architecture/README.md](architecture/README.md) の 1.4 節にある。

- 著作権法 第 21 条・第 30 条の 4・第 47 条の 5：[e-Gov](https://laws.e-gov.go.jp/law/345AC0000000048)。文化庁「AI と著作権に関する考え方について」：[文化庁](https://www.bunka.go.jp/seisaku/chosakuken/aiandcopyright.html)
- 不正アクセス行為の禁止等に関する法律 第 2 条〜第 4 条：[e-Gov](https://laws.e-gov.go.jp/law/411AC0000000128)。説明：[警察庁](https://www.npa.go.jp/bureau/cyber/countermeasures/unauthorized-access.html)
- 刑法 第 233 条・第 234 条の 2：[e-Gov](https://laws.e-gov.go.jp/law/140AC0000000045)
- 個人情報の保護に関する法律 第 18 条〜第 28 条：[e-Gov](https://laws.e-gov.go.jp/law/415AC0000000057)。生成 AI の利用の注意喚起（2023-06-02）：[個人情報保護委員会](https://www.ppc.go.jp/news/press/2023/230602kouhou/)。この別添は、機械学習のために集める情報に要配慮個人情報が入らないようにする取り組みを、特定の事業者に求めたものである
- 電気通信事業法 第 2 条・第 4 条・第 9 条・第 16 条：[e-Gov](https://laws.e-gov.go.jp/law/359AC0000000086)。見分け方：総務省「[電気通信事業参入マニュアル［追補版］](https://www.soumu.go.jp/main_content/000477428.pdf)」（令和 5 年 1 月 30 日改定。総務省の[手続の案内](https://www.soumu.go.jp/menu_seisaku/ictseisaku/denkitsushin_suishin/tetsuzuki/index.html)が、2026-12-23 にも同じ PDF を示している）
- 特定電気通信による情報の流通によって発生する権利侵害等への対処に関する法律 第 2 条・第 3 条・第 20 条：[e-Gov](https://laws.e-gov.go.jp/law/413AC0000000137)
- [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html)（robots.txt）、[RFC 9421](https://www.rfc-editor.org/rfc/rfc9421.html)（HTTP の署名）
