# Roadmap: Bitwarden

## 進め方の原則

- **細い 1 本を先に通す。** E1〜E4 の最小構成で「登録 → 1 項目を保存 → 別の端末で開く」を通してから広げる。細い 1 本でも、暗号の形式は本物を使う。後から替えると、全項目の書き直しになる。
- **計測してから値を決める。** `kdf-device-poc`、`crypto-library-review`、`repro-build-poc` を E2 の前に終える。
- **形式と導出のラベルを先に固める。** E2 の最初の Story で固定のベクトルを作り、外部の設計のレビューを受けてから、ほかの Epic が使う。
- **悪意のある相手を本物より先に作る。** `evil-server` は E2 と同時、`site-sim` は E7 の前に作る。
- **外部のレビューを日程に入れる。** E2・E3 をまとめて 1 回、E8・E9 をまとめて 1 回。委託先を E1 で決める。見る点は [crypto-core.md](architecture/crypto-core.md) の 7.1 節の表 CR にまとめてあり、どれも未実施である。E4・E5・E6・E10 にも、行ごとのレビューが終わるまで出さない機能がある。
- **法務の確認が必要な Story は、確認まで承認しない。** 設計と試験の準備は進める。
- **未完成の機能は `release.*` の裏に置く。** ただし、検証の省略や弱い方式をフラグにしない。

## Epic

| Epic | 名前 | 価値 | 状態 |
| --- | --- | --- | --- |
| E1 | 基盤と細い 1 本 | エンドツーエンドで、暗号文だけが通る | 未着手 |
| E2 | `vault-core` | 鍵と形式を 1 つのコアに持つ | 未着手（前に PoC 3 つ） |
| E3 | ログインと端末 | サーバーにパスワードを渡さずに入れる | 未着手 |
| E4 | 同期とオフライン | 電波がなくても使え、失わない | 未着手 |
| E5 | Web とブラウザの拡張 | PC で毎日使える | 未着手 |
| E6 | iOS と Android | スマートフォンで使える | 未着手 |
| E7 | 自動入力とパスキー | 正しい相手にだけ、早く入れる | 未着手 |
| E8 | 組織と共有 | 担当の範囲で共有し、抜けた後を守る | 未着手 |
| E9 | 回復 | 忘れても戻れる経路と、戻れない範囲 | 未着手 |
| E10 | 取り込み・書き出しと健康の検査 | 移ってこられ、出ていける。危ないパスワードが分かる | 未着手（L2、L9） |
| E11 | クライアントの完全性と配布 | 配った物が、公開したソースのものだと確認できる | 未着手（L3） |
| E12 | 組織の管理、監査、契約 | 会社が管理し、支払える | 未着手（L1、L6、L7） |
| E13 | 公開の準備 | 公開してよいと判断できる | 未着手 |

MVP の後：

| Epic | 名前 | 今決めてあること |
| --- | --- | --- |
| E14 | 緊急時のアクセス | 相手の公開鍵の確認は E8 と同じ。L5 の後 |
| E15 | 期限付きの送付 | 鍵は URL の `#` の後ろに置き、サーバーに送らない形を候補にする |
| E16 | AI エージェントへの貸し出し | [ADR-0013](decisions/0013-agent-boundaries.md) の境界。`use_item` と `reveal_item` を分けてある |
| E17 | 開発者向けの秘密の管理 | 人の保管庫と鍵の階層を分ける |
| E18 | セルフホスト | `login-keyservice` のシードの保護を、顧客が持つ形の設計が必要 |

## Epic の依存

```mermaid
flowchart LR
    e1["E1 基盤と細い 1 本"]
    e2["E2 vault-core"]
    e3["E3 ログインと端末"]
    e4["E4 同期"]
    e5["E5 Web と拡張"]
    e6["E6 iOS・Android"]
    e7["E7 自動入力とパスキー"]
    e8["E8 組織と共有"]
    e9["E9 回復"]
    e10["E10 取り込みと検査"]
    e11["E11 配布の完全性"]
    e12["E12 管理・監査・契約"]
    e13["E13 公開の準備"]

    e1 --> e2
    e2 --> e3
    e2 --> e4
    e3 --> e5
    e4 --> e5
    e4 --> e6
    e5 --> e7
    e6 --> e7
    e4 --> e8
    e8 --> e9
    e5 --> e10
    e1 --> e11
    e8 --> e12
    e7 --> e13
    e9 --> e13
```

E3 は E6 にも必要である。E10・E11・E12 も E13 の前に終える（図では省いた）。

## Story

Story は草案である。Issue にする時に、PM が範囲を決め直す。

### E1 基盤と細い 1 本

| Story | 内容 |
| --- | --- |
| `account-separation` | 本番、`login-keys`、`client-release`、`watch` の AWS アカウントと権限 |
| `walking-skeleton` | Web で 1 項目を保存し、別のブラウザで開く。形式は E2 の仮のもの |
| `allowed-fields-check` | サーバーへ送る項目の許可リストと、CI の検査 |
| `crypto-review-contract` | 外部暗号のレビューの委託先、範囲、日程 |
| `cost-baseline-poc` | S1 の費用 |
| `jit-access`・`key-ledger-check` | 運用者の期限付きの権限と、鍵の台帳の突き合わせ（枠。仕上げは E13） |
| `domain-ownership`・`backup-vault`・`server-delivery` | 親のドメイン、消せないコピー、サーバーのイメージの署名と段階 |
| `content-free-logging`・`watch-heartbeats` | 記録の許可リスト、ハートビートと、`watch` からの呼び出し |
| `legal-config-catalog`・`destination-register` | `legal.*` の一覧と、外部へ送る先の台帳 |

### E2 `vault-core`

| Story | 内容 |
| --- | --- |
| `kdf-device-poc`・`crypto-library-review`・`repro-build-poc` | 前提の計測と選定 |
| `suite-1-format` | 形式、付帯情報、導出のラベル、固定のベクトル |
| `account-key-wraps` | AK と、手段ごとの包み |
| `vault-ref` | 別の言語の素直な実装 |
| `evil-server-base` | 暗号文と方式の嘘 |
| `core-bindings` | WebAssembly、Swift、Kotlin のバインディング |
| `external-review-1` | E2・E3 の外部のレビューと、指摘の対応 |
| `hpke-box-and-sign` | 公開鍵でのラップと署名（ADR-0016） |
| `crypto-review-package` | 表 CR、鍵の図、表 LBL・CTX をまとめた依頼書 |
| `marker-scan` | 目印の値と走査 |

### E3 ログインと端末

| Story | 内容 |
| --- | --- |
| `opaque-login` | 登録とログイン、偽の応答、試行の制限 |
| `login-keyservice-custody` | シードの作成、東京と大阪、2 人の復元、訓練。途中の状態を封印する鍵の入れ替えと、復号の数の照合も試す |
| `kdf-upgrade` | ログイン時の値の引き上げ |
| `two-step-login` | TOTP、パスキー、回復コード |
| `passkey-unlock` | PRF での解錠と、対応しないときの案内 |
| `device-approval` | 新しい端末を登録済みの端末で承認する |
| `opaque-load-poc` | ピークと攻撃の時の処理 |
| `account-rekey` | 侵害の疑いの時の入れ替え（ADR-0017）。閉じた Web の画面に残る未送信の変更も、14 日は開ける |
| `device-sessions-and-step-up` | 端末の一覧と、保護を弱める操作のやり直し（ADR-0022） |
| `password-change-and-resend` | 変更、ほかの端末を切る、復旧後の再送 |
| `keyservice-delivery`・`kms-usage-reconciliation` | `login-keyservice` の別の経路と、復号と起動の照合 |
| `login-lanes`・`synthetic-users` | 知っている端末の枠と、合成の利用者 |

### E4 同期とオフライン

| Story | 内容 |
| --- | --- |
| `manifest-poc` | マニフェストの大きさと 409 の率 |
| `item-sync` | 項目の読み書き、連番、通知 |
| `vault-manifest` | マニフェストの認証、巻き戻しと欠落の検出 |
| `offline-queue-and-merge` | 待たせる列、DT-SYNC-001 |
| `sync-simulator` | 決定的なシミュレーターと、悪意のある応答 |
| `restore-epoch` | 復旧後の再送 |
| `item-history-and-trash` | 履歴 10 件、ゴミ箱、削除マーカー |
| `locked-sync` | 施錠中の保留と送信（ADR-0025） |
| `narrowing-journal` | 狭める操作のコピー、やり直し、印の lint（ADR-0079） |
| `lying-proxy` | 本番の嘘つきの中継（ADR-0084）。E8 で公開鍵の場面を追加する |
| `resync-spreading`・`load-shedding`・`account-limits` | 散らし、拒否する順、上限 |
| `rls-and-object-binding` | 認可と PROP-SEC-001。E8 で組織の分を足す |
| 読み出しだけの画面 | 古いクライアントの表示（`minimum-client-version` の一部） |

### E5 Web とブラウザの拡張

| Story | 内容 |
| --- | --- |
| `extension-memory-poc` | 背後の処理での鍵の置き方 |
| `vault-ui` | 一覧、検索（端末の中）、編集、生成 |
| `lock-and-reauth` | 自動の施錠、操作のやり直し |
| `extension-isolation` | 権限、メッセージの検査、オリジンの扱い |
| `web-csp-and-origin` | 別のホスト、CSP、SRI |
| `password-generator`・`totp-codes`・`clipboard-clearing` | 生成、TOTP（P12 の後）、クリップボード |
| `client-diagnostics` | ローカルの診断と、同意した件数の送信（L2） |

### E6 iOS と Android

| Story | 内容 |
| --- | --- |
| `mobile-vault` | 閲覧と編集、ローカル DB |
| `biometric-unlock` | Keychain と Keystore |
| `autofill-extension-shell` | 自動入力の拡張の枠と、メモリ上限の確認 |
| `content-free-push` | 中身のない通知 |
| `mobile-screen-privacy` | 画面の覆い、コピーの防止、クリップボード |
| `store-billing-inquiry` | アプリの中での契約の扱いを Apple に問い合わせる |

### E7 自動入力とパスキー

| Story | 内容 |
| --- | --- |
| `site-sim` | 偽サイトと入力欄の一式 |
| `origin-match` | DT-FILL と公開接尾辞の一覧 |
| `extension-fill` | ツールバーのポップアップ、右クリック、ショートカット |
| `save-and-update-prompt` | 保存と更新の提案（ページの外） |
| `mobile-fill` | iOS と Android の自動入力、アプリの結びつけ |
| `passkey-provider` | 拡張、iOS、Android のパスキーの登録と署名 |
| `fill-channel-poc`・`passkey-origin-poc` | 経路の作りと、結びつきのないアプリのリクエスト。`extension-fill` と `passkey-provider` の前 |
| `field-detection`・`card-and-identity-fill` | 入力欄の見つけ方、カードと個人情報 |
| `equivalent-hosts` | 個人の組。組織の組は E12 |
| `browser-allowlist` | Android のブラウザの許可リスト |
| `passkey-core`・`passkey-durable-registration`・`passkey-lifecycle-ui` | 署名のコア、保存してから返す順番、消す時の案内 |

### E8 組織と共有

| Story | 内容 |
| --- | --- |
| `collection-rekey-poc` | 上限の確認 |
| `signed-member-list` | 名簿の署名チェーン |
| `fingerprint-verification` | 指紋の照合と固定、未確認の表示 |
| `collection-keys` | 包みと世代 |
| `member-removal` | 配布の停止、鍵の更新、変えるべきパスワードの一覧。監査の `vault_delivered` の記録も、E12 を待たずにここで始める（後から追加すると、前に渡した分が分からない） |
| `evil-server-sharing` | 公開鍵と名簿の嘘 |
| `collection-access-list` | 権限の表と署名（ADR-0030） |
| `groups-in-admin-vault` | 管理用コレクションと、グループの展開 |
| `item-move` | 個人と組織間の移動（DT-SHARE-004） |

### E9 回復

| Story | 内容 |
| --- | --- |
| `recovery-code` | 作成、印刷、使用、作り直し。**最初の外部の利用者より前に必要**ので、E9 の残りを待たない |
| `org-recovery-key` | 回復の鍵、仕事用コレクション |
| `org-recovery-flow` | 依頼、2 人の承認、通知、作り直しと再ラップ。`manage` の人が残る時だけ最後まで進める（DT-REC-004 の行 1） |
| `external-review-2` | E8・E9 の外部のレビュー |
| `recovery-waits` | 24・72 時間の待ち、取り消し、通知（ADR-0035） |
| `account-reset-and-sealed-vault` | 作り直しと、封印した保管庫の 90 日 |
| `work-handover` | 脱退した人の仕事用を `held` で残し、引き継ぎの依頼を受けて待たせる（DT-REC-003 の `requested` まで） |
| `recovery-yearly-check` | 30 日後と 1 年ごとの、回復コードの確認 |
| `work-handover-execute` | **まだ出せない。** 承認して、開いて渡す（DT-REC-003 の残りと、DT-REC-004 の行 2・3）。CR-37 のレビューの後に始める。ほかの Story は、これを待たない（DOC-075、DOC-093） |

### E10 取り込み・書き出しと健康の検査

| Story | 内容 |
| --- | --- |
| `import-csv-json` | 主な製品とブラウザ。解析は端末の中 |
| `encrypted-export` | パスワード付きの書き出しと、平文の警告（P22）。E10 の中で先に作る |
| `breach-check` | 範囲の問い合わせと同意（L2、L9） |
| `weak-and-reused` | 端末の中での検査 |
| `import-more-formats` | LastPass、Dashlane、Safari、Firefox、欄を選ぶ画面 |

### E11 クライアントの完全性と配布

| Story | 内容 |
| --- | --- |
| `dual-build-and-sign` | 2 つの環境のビルド、2 人の署名 |
| `release-transparency-log` | 公開の追記の記録と、候補の比較 |
| `store-publishing` | 各ストアの公開と段階 |
| `served-asset-watch` | 配っている物の照合 |
| `minimum-client-version` | 古いクライアントの読み出しだけ |
| `web-two-version-delivery` | 同時に 2 つまで、乱数だけの配り分け |
| `android-code-transparency` | Android の成果物の外からの確認 |

### E12 組織の管理、監査、契約

| Story | 内容 |
| --- | --- |
| `org-policies` | 組織の方針と、守る主体の表示 |
| `audit-events` | 3 種類のイベント、チェーン、書き出し |
| `plans-and-billing` | プラン、席、決済代行（L6、L7） |
| `operator-console` | 中身のない運用者の画面 |
| `audit-console-and-export` | ID を名前に変換する画面、書き出し、チェーンのバックアップ |
| `seat-counting`・`restricted-mode`・`billing-reconciliation` | 席の数え方、支払いが止まった時、毎日の照合 |
| `final-confirmation-screen` | 申し込みの最終の画面（L7 の後） |

### E13 公開の準備

| Story | 内容 |
| --- | --- |
| `morning-unlock-poc`・`load-and-dr-drill` | 朝のピーク、大阪への切り替え |
| `external-pentest` | K1・K2 を含む外部の診断 |
| `security-explanation` | 攻撃者の表に合わせた、利用者向けの説明 |
| `legal-sign-off` | L1〜L11 の結論の反映 |
| `slo-dashboards` | SLI の画面と、消費の速さでの通知 |
| `breach-evidence-pack`・`authority-request-tool` | 法務へ渡す材料（L1）、開示の求めの台帳（L4 の後） |
| `vulnerability-intake` | `security.txt`、窓口、方針の文（L10）。**試験公開より先に作る** |
| `go-no-go` | 公開の判断 |

## エージェントに任せないこと

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 方式の組、形式、導出のラベル、KDF の値の決定 | 誤りが動きの試験に出ない。直すのに全項目の書き直しが必要 | 暗号担当の承認、固定のベクトル、外部のレビュー |
| 外部暗号のレビューの指摘の判断 | 「問題ない」と書くのは簡単 | 指摘ごとに、担当と理由を ADR に残す |
| 回復の方針と、回復できる人の範囲 | 中身へ入る扉を決める | PM と暗号担当の承認 |
| クライアントの署名と公開 | 悪い 1 回で、動かした全員の中身を失う | 鍵に経路がない。2 人の承認 |
| `oprf_seed` の作成・復元・廃棄 | 失えば誰も開けず、漏れれば推測が始まる | 2 人の立ち会い、別のアカウント |
| 決定表の期待値、`evil-server` の場面の変更 | 正解を緩めれば、何でも緑になる | 対象のパスの承認者を QA に固定 |
| 守れないことの説明文の最終承認 | 言い過ぎも、怖がらせ過ぎも、判断を誤らせる | PM と暗号担当 |
| 法務の結論、開示の求めへの回答 | 個別の判断 | 法務 |

## 後回しにしたもの

- 公開鍵の公開記録、耐量子の方式の組、OPRF の秘密の分担（[architecture/README.md](architecture/README.md) の 2 節）
- SSO と SCIM（P6）、ページ内の候補の画面（P3）、ファイルの添付（P13）、第 2 の秘密（P14）
- デスクトップの専用アプリ、コマンドラインのツール
- パスキーと認証情報の、製品の間の直接の受け渡し（CXP。仕様が固まってから）
- 関連するオリジンのパスキー（`related-origins`。試験のサイトの失敗が 2% を超えたら）、家族向けのプラン（`family-plan`、P11）
