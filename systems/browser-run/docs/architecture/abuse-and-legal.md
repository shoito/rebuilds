# Abuse and legal: Browser Run

使ってはいけない用途、テナントの審査と措置、相手のサイトの窓口、捜査機関などからの照会、`legal.*` の値の一覧の設計。全体像は [README.md](README.md) にある。

**この文書は、法令の結論を書かない。** 当たる条文と問いは [intent.md](../intent.md) の L1〜L11 にあり、すべて法務の確認待ちである。ここに書くのは、どの結論になっても動く手順と、結論が出るまで何を閉じておくかである。

| 対象 | 決定 |
| --- | --- |
| 悪用の見つけ方と、テナントへの措置 | [ADR-0089](../decisions/0089-metadata-signals-and-human-stop.md) |
| サイトの窓口と、全体の禁止リスト | [ADR-0090](../decisions/0090-site-desk-and-global-denylist.md) |
| `legal.*` の値と、未設定のときに倒す側 | [ADR-0091](../decisions/0091-legal-value-catalog-and-unset-side.md) |

## 1. 範囲

持つもの：

- 使ってはいけない用途の一覧（規約に入れる。P12。2026-12-23 に PM が決定）
- 始めるときの審査、信号、措置の段階、異議
- サイトの申し出の受け付けから応答まで。全体の禁止リストの中身
- 照会と保全の手順の枠組み
- `legal.*` の鍵の一覧

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 禁止リストの判定と配布方法、送信先ごとのレート制限 | [egress-control.md](egress-control.md) |
| クロールの速さ、robots.txt、名乗り | [crawler.md](crawler.md) |
| テナントの状態、役割、監査の書き方 | [tenancy-and-access.md](tenancy-and-access.md) |
| 記録の消去と、保全で消去を止めること | [recording.md](recording.md) |
| 値段と、支払いの遅れの扱い | [metering-and-billing.md](metering-and-billing.md) |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| K9 | 申し出への対応 1 営業日 |
| NFR-007 の全体の禁止の部分 | 一覧に入れてから 10 分で止まる（[site-abuse-complaint.md](../runbooks/site-abuse-complaint.md)） |
| Constraints | 結論が出るまで、当たる機能を本番で有効にしない |
| 守るべき振る舞い | テナントを止める・再開するのは人（[ADR-0013](../decisions/0013-agent-boundaries.md)） |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 申し出の窓口 | 会社全体の書式がある。申し出の種類ごとに必要な情報が違う | [Abuse](https://developers.cloudflare.com/fundamentals/reference/report-abuse/) |
| サイト側の止め方 | robots.txt に加え、入り口ごとの検知の番号で、WAF の規則を書ける | [robots.txt](https://developers.cloudflare.com/browser-run/reference/robots-txt/)、[自動のヘッダー](https://developers.cloudflare.com/browser-run/reference/automatic-request-headers/) |
| 署名の検証 | 公開鍵の一覧で、サイトが自分で確認する | [自動のヘッダー](https://developers.cloudflare.com/browser-run/reference/automatic-request-headers/) |
| IP の交代 | しない。リクエストごとの IP の交代も設定できない | [FAQ](https://developers.cloudflare.com/browser-run/faq/) |

**未検証**：Browser Run に固有の、使ってはいけない用途の一覧。テナントを止める基準と手順。無料の枠での悪用の扱い。サイトの持ち主が、すべての入り口からの読み取りを一度に止める方法があるか。

**意図した違い**：サインインなしで使える窓口と、「このリクエストは本システムのものか」を答えるツールを持つ。サイト側が WAF を持っていなくても止められる。

## 4. 使ってはいけない用途（P12 の案）

PM の判断と、規約としての書き方（法務の L8）を待つ案である。右の列は、本システムから見える信号である。

| 用途 | 見える信号 | 見えないもの |
| --- | --- | --- |
| 他人のアカウントへのログイン試行の繰り返し | 同じホストへの、短いセッションの急増。申し出 | 入れた名前とパスワード |
| 大量のアカウント作成 | 同上 | 登録の中身 |
| 買い占め、予約の独り占め | 決まった時刻の、1 つのホストへの集中 | 買ったもの |
| 投票・評価・再生の水増し | 同じ命令の並びの繰り返し | 投じた中身 |
| 攻撃、弱い所を探す走査、大量の負荷 | 多くのホストへの短い接続、口の違反、1 つのホストへの多数の接続 | 通信の中身 |
| 特定の個人の追跡、名簿作り | ほとんど見えない | — |
| CAPTCHA や bot の対策を越えること | 越えるためのサービスのホストへの接続 | 画面内の操作 |
| 又貸し（別の利用者へのブラウザの再販） | 接続トークンの接続元の IP の数 | 契約の関係 |
| 法令が禁じる内容の取得 | 申し出、公的な一覧との一致 | 内容 |

- 見える信号は、どれも証拠ではない。正しい使い方でも同じ形になる。だから、自動では止めない。
- 「ほとんど見えない」用途があることを規約と内部の資料に書く。監視しているふりをしない。

## 5. 審査と措置

### 5.1 始めるとき

- 試用の前に、メールと支払いの手段を確認する（PM の P3）。
- 試用の間は、同時 5 まで、クロールは所有を確認したサイトだけにする（[tenancy-and-access.md](tenancy-and-access.md) の DT-TEN-003）。
- 同時実行数を 200 より上げる、クロールを月 100 万ページより多く使う契約では、用途を文で書いてもらい、人が見る。

### 5.2 信号と段（DT-ABU-001）

線の値は始めの案である。ベータの実測で直す。段階の中身と、決める人は [ADR-0089](../decisions/0089-metadata-signals-and-human-stop.md) が正本である。

| 信号 | 線 | 自動ですること | 人が見ること |
| --- | --- | --- | --- |
| 1 つのホストへの、1 テナントの新しい接続 | 毎秒 20 が 5 分 | R1 | 所有を確認したホストか。試験の約束があるか |
| 1 つのホストへの、全テナントの合計 | 平常時の 10 倍（平常が少ないときは毎秒 50） | 全体のレート制限で遅らせる。当番を呼ぶ | 多くのテナントなら攻撃とみて SEV2 |
| 30 秒より短いセッションが同じホストへ | 1 時間に 200 | R1 | ログイン試行の繰り返しか |
| 違うホストへの接続 | 1 時間に 5,000。クロールは除く | R1 | 走査か、広い調べものか |
| 送信先の判定で拒否された数 | 1 時間に 500 | 通知するだけ | 攻撃か、設定の誤りか |
| 越えるためのサービスのホストへの接続 | 1 回 | 通知するだけ | 規約の説明をする |
| 支払いの確認の失敗が続く | 3 回 | 新しいテナントを作れない | 同じ人の作り直しか |
| サイトからの申し出が、同じテナントを指す | 30 日に 3 件 | 通知するだけ | R3 を検討する |

- 自動ですることに、R2 より上はない。
- 信号の元になる数は、テナントとホストの組ごとに 1 時間の単位で持ち、30 日で消す。合計の数に使う送信先の記録の扱いは、法務の L6 を待つ。

### 5.3 措置の一生

措置（`tenant_restrictions`）の状態は次のとおり。期限が来れば解けるのが基本で、続けるには人が理由を書く。

```mermaid
stateDiagram-v2
  [*] --> proposed
  [*] --> active : R1（自動）、R2（当番の 1 人）
  proposed --> active : 2 人目が認めた（R3、R4）
  proposed --> withdrawn : 認めない、または 4 時間が過ぎた
  active --> active : 理由を書いて延ばした
  active --> lifted : 期限が来た、人が解いた、異議が通った
  active --> ended : 契約を終えた（R5）
  lifted --> [*]
  withdrawn --> [*]
  ended --> [*]
```

- R4 には自動の期限を付けない。見直しの日（最長 14 日後）に、決めた 2 人のどちらかが、続けるか解くかを書く。
- 措置が効く場所：R2 は、そのテナントのすべてのセッションの方針に拒否を追加し、番号を上げる（[ADR-0050](../decisions/0050-egress-channel-and-signed-session-policy.md)）。R1 も同じ経路で「遅らせるホストと速さ」を渡す。R3 は、貸し出しの判定の最初で拒否する（[metering-and-billing.md](metering-and-billing.md) の DT-QTA-001 の 1 行目。クロールだけの停止なら、クロールの受け付けだけ）。R4 は、それに加えて `session-service` がすべてのセッションを閉じる。どの措置も、書いてから走っているセッションを集める。作る途中のセッションは、同じロックを待ってから措置を読む（[data-model.md](data-model.md) の 5.1 節）。
- テナントに表示する文：止めた範囲、理由コード、期限、異議の出し方。信号の線の値は表示しない。
- 証拠として残すのは、数・ホスト名・時刻・決めた人だけ。画面の記録を措置のために開かない。開く必要があるときは、テナントの許可か、法務の案件が必要である。

### 5.4 例：1 つのテナントから、1 つのサイトへの集中

| 時刻 | 起きたこと | 段階 |
| --- | --- | --- |
| 02:00 | テナント C が `shop.example` へ、毎秒 30 の新しい接続を始めた。セッションは 40、1 つが約 20 秒 | — |
| 02:05 | 線（毎秒 20 が 5 分）を超えた | R1。毎秒 2 に遅らせる。C に通知する |
| 02:06 | 1 時間に 200 の線も超える見込み。当番に通知が届く | R1 |
| 02:20 | `shop.example` から「ログインの失敗が急に増えた」と申し出。当番が、署名の時刻と IP で、本システムからと確認した | R2。C から `shop.example` を止める |
| 02:25 | 当番がセキュリティ担当を呼び、2 人で決めた | R3。C の新しい貸し出しを止める。監査と操作記録の消去を止める（保全の仮フラグ） |
| 02:40 | 走っていた 40 のセッションは、送信先を失い、待ち時間が切れて閉じた | R3 |
| 09:30 | 申し出た人に人が応答をした。C の名前は伝えない | — |
| 10:00 | C から異議。「自社の店の試験だ」と言う。所有の確認を求めたが、できない | R3 を続ける |

- 02:05〜02:20 の 15 分に `shop.example` に届いた新しい接続は、毎秒 2 × 900 秒 ＝ 1,800 件。遅らせなければ 27,000 件だった。
- C の画面は、誰も見ていない。

## 6. サイトの窓口

### 6.1 流れ

```mermaid
sequenceDiagram
  participant O as サイトの持ち主
  participant D as 窓口
  participant N as 当番
  participant X as egress-proxy
  participant T as テナント
  O->>D: 申し出（ホスト、時刻、種類）
  D-->>O: 受け付けの番号、robots.txt での止め方
  D->>N: 通知する（負荷・攻撃は呼び出し）
  N->>N: 署名・IP・時刻で、本システムからかを確認する
  alt 急ぎ
    N->>X: 72 時間の禁止（10 分以内に効く）
    N-->>T: サイトの要請で止めている
  end
  N->>O: 所有の確認を依頼する
  O-->>N: DNS、ファイル、ドメインの連絡先
  N->>X: 期限なしの禁止に替える
  N-->>O: 人が応答をする（1 営業日以内）
```

### 6.2 申し出の扱い（DT-ABU-002）

| 種類 | 本システムからか | 所有 | すること |
| --- | --- | --- | --- |
| クロールを止めてほしい | 問わない | まだ | `crawl` の範囲で 72 時間。確認を依頼する |
| クロールを止めてほしい | 問わない | 確認した | `crawl` の範囲で期限なし |
| すべて止めてほしい | 問わない | まだ | 緊急の理由があれば `all` で 72 時間。なければ `crawl` で 72 時間 |
| すべて止めてほしい | 問わない | 確認した | `all` で期限なし |
| 負荷が高い | はい | 問わない | `all` で 72 時間。規則を守れていたかを調べる。破りなら SEV2 |
| 負荷が高い | いいえ | 問わない | 名前をまねた別の bot であると返す。署名での見分け方を示す |
| 不正なログイン、攻撃 | はい | 問わない | そのテナントに R2、続けて R3 を検討する。ホストは `all` で 72 時間 |
| 不正なログイン、攻撃 | いいえ | 問わない | 同じ応答。記録は出さない |
| テナントが誰かを教えてほしい | 問わない | 問わない | 教えない。法的な求めなら 7 節 |
| 読んだ内容を消してほしい、著作権、個人データ | 問わない | 問わない | 法務の案件にする（L1・L4・L7）。`crawl` の範囲で 72 時間止める |
| 止めたものを元に戻してほしい | — | 確認した | 2 人で戻す |
| 止めたものを元に戻してほしい | — | まだ | 戻さない |

- 「本システムからか」は、署名（確か）、パブリック IP と時刻（ほぼ確か）、User-Agent（あてにならない）の順に見る。
- 署名を検証するツールは、入れた値を残さない。1 つの IP から 1 分に 30 回まで。
- 申し出の文と添付は、信頼しない入力である。リンクを開かない。作り手のエージェントに読ませない。

### 6.3 全体の禁止リスト

| 項目 | 中身 |
| --- | --- |
| 対象 | ホスト、または、登録可能なドメインとその下 |
| 範囲 | `crawl` か `all` |
| 理由 | `site_request`・`load`・`attack_target`・`law`・`own_domain` |
| 期限 | 所有を確認していなければ必須。確認した行は、1 年後に見直す |
| 根拠 | 申し出の番号、決めた人 |

- 入れるのは当番の 1 人、外すのは 2 人。
- テナントには、拒否した理由として `blocked_global` とだけ返す。
- 「攻撃に使われるホスト」の外の一覧を買って使うかは、S1 では決めない。使うと、誤って載ったサイトの扱いが必要である。

## 7. 照会と保全

捜査機関や弁護士などからの要請の扱いである。開示するか、テナントに通知するか、いつまで残すかは、法務の L9 を待つ。手順の形は [Netskope の ADR-0067](../../../netskope/docs/decisions/0067-legal-request-and-preservation.md)（案件、保全、2 人での取り出し、引き渡しの記録）を引き継ぐ。この題材で違うところだけを書く。

| 対象のデータ | 普通の保持 | 保全できるか | 注意 |
| --- | --- | --- | --- |
| 操作の記録 | 90 日 | できる | 送信先のホストを含む。通信の秘密の論点（L6） |
| 監査ログ | 1 年 | できる | — |
| 画面の記録 | 30 日 | できる | ページが偽造できる。証拠としての強さを、渡すときに書く（[ADR-0009](../decisions/0009-recording-format-masking-retention.md)） |
| クロールの結果 | 14 日 | できる | 第三者の著作物と個人データを含む |
| ダウンロードのファイル | [files.md](files.md) | できる | 同上 |
| 使用量 | [metering-and-billing.md](metering-and-billing.md) | できる | — |
| 走っているブラウザの中身 | セッションの間 | **しない** | 照会のために、メモリのコピーを取らない（[ADR-0007](../decisions/0007-secrets-out-of-context-logs-and-recordings.md)） |
| シークレットの値 | テナントが消すまで | 値は取り出さない | 渡すツールを作らない |
| 通信の中身 | 持っていない | — | 「ない」と答える |

- **保全の仮フラグ**：Ops とセキュリティの 2 人で、7 日だけ消去を止められる。法務の案件にならなければ、自動で解ける。証拠が消えるのを防ぐためで、読む権限は増えない。
- 要請は、その場で答えず、法務に渡す。当番は、受けた時刻と相手だけを書く。
- 結論（L9）が出るまで、保全だけを動かし、取り出しは本番で閉じておく。
- 本システム側から、走っているセッションを見て監視する機能は作らない。求められたら、法務と PM が決める。

## 8. `legal.*` の一覧

形・読み方・承認は [ADR-0091](../decisions/0091-legal-value-catalog-and-unset-side.md)。「未設定のとき」は、法務の結論が入るまでの本番の動きである。

| 鍵 | L | 持ち主の領域 | 未設定のとき | GA に必要 |
| --- | --- | --- | --- | --- |
| `legal.crawl_enabled` | L1・L3・L4 | [crawler.md](crawler.md) | クロールを受けない | はい |
| `legal.crawl_ai_train_enabled` | L1 | 同上 | `ai_train` の申告を拒否する | いいえ |
| `legal.crawl_result_retention_days` | L1 | 同上 | 14 を上限にする | はい |
| `legal.quick_actions_enabled` | L1 | [quick-actions.md](quick-actions.md) | 1 回だけの操作を受けない | はい |
| `legal.credential_use_enabled` | L2 | [secrets.md](secrets.md) | シークレットを差し込まない | はい |
| `legal.credential_use_attestation` | L2 | 同上 | 登録画面に出す確認の文がないので、登録できない | はい |
| `legal.human_credential_entry_enabled` | L2 | [live-view-and-handoff.md](live-view-and-handoff.md) | 見えない引き渡しを受けない | はい |
| `legal.extraction_providers` | L4 | [quick-actions.md](quick-actions.md) | 抽出を閉じる。どの提供者へも渡さない（[ADR-0047](../decisions/0047-extraction-without-tools-and-with-evidence.md)） | いいえ |
| `legal.screen_recording_enabled` | L5 | [recording.md](recording.md) | 画面の記録を始められない | いいえ |
| `legal.recording_retention_max_days` | L5・L9 | 同上 | 画面 30、操作 90 を上限にする | はい |
| `legal.egress_log_detail` | L6 | [egress-control.md](egress-control.md) | [ADR-0009](../decisions/0009-recording-format-masking-retention.md) の項目（ホスト、判定、時刻）まで | はい |
| `legal.telecom_filing_confirmed` | L6 | この文書 | GA を通さない | はい |
| `legal.share_links_enabled` | L7 | [recording.md](recording.md)、[files.md](files.md) | 共有リンクを出さない | いいえ |
| `legal.terms_version` | L8 | この文書 | 新しいテナントを作れない（試験運用の顧客は個別の契約） | はい |
| `legal.disclosure_export_enabled` | L9 | この文書 | 保全だけ。取り出しは閉じる | はい |
| `legal.disclosure_notice_policy` | L9 | この文書 | 案件ごとに法務が決める。既定の動きを持たない | はい |
| `legal.audit_retention_days` | L5・L9 | [tenancy-and-access.md](tenancy-and-access.md) | 365 を上限にする | はい |
| `legal.usage_retention_months` | L11 | [metering-and-billing.md](metering-and-billing.md) | 使用量の合計と請求の行を消さない（消去ジョブを動かさない） | はい |
| `legal.browser_distribution_confirmed` | L10 | [browser-supply-and-patching.md](browser-supply-and-patching.md) | 本番のイメージを公開しない | はい |

- robots.txt をセッションに適用するか（P7・L3）は、値にしない。現在の形（適用しない）は [ADR-0011](../decisions/0011-crawler-identity-and-politeness.md) の決定であり、変えるなら ADR を直す。
- 規約に入れる「守れないもの」は、[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) と [ADR-0010](../decisions/0010-prompt-injection-and-approval-gates.md) の表から作る。責任の分け方（L8）の文は書かない。
- 値を入れた日、承認の文書の番号、前後の値を残す。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 信号の集計が遅れた | 遅れの指標 | 新しい R1 が付かない。`egress-proxy` の全体のレート制限は動き続ける | 追いつけば続ける。1 時間で当番に通知する |
| 禁止リストが配れない | 台ごとの番号の差 | 現在の一覧で動く。新しい禁止は効かない。10 分で呼び出す | 急ぎは、そのホストを含むすべてのセッションの方針を狭める |
| 措置の期限処理が止まった | 期限の過ぎた措置の数 | 読むときに期限を見るので、過ぎた措置は効かない | 後で状態だけを直す |
| 誤って正しいテナントを止めた | 異議、率 | 2 人で解く。止めた間の契約の扱いは PM | 線を見直す |
| `legal.*` の一覧が読めない | 起動時の検査 | すべてを「未設定」として扱う。動いているプロセスは、前の値を使う | 一覧を直す |
| 窓口の書式の停止 | 外形監視 | メールの窓口を残す。説明のページは別の保存先に置く | 直す |

## 10. 上限

| 項目 | 値 |
| --- | --- |
| R1 | 1 時間。続けて合計 24 時間まで |
| R2・R3 | 72 時間 |
| 2 人目を待つ間 | 4 時間 |
| 異議への応答 | 2 営業日 |
| 申し出への応答 | 1 営業日 |
| 禁止が効くまで | 10 分 |
| 所有を確認しない禁止 | 72 時間、延長 1 回 |
| 保全の仮フラグ | 7 日 |
| 信号の元の数の保持 | 30 日 |

## 11. セキュリティ

| 攻撃 | 対策 |
| --- | --- |
| 他人のサイトを止めさせる | 確認しない禁止は 72 時間。所有の確認 |
| 他人のテナントを止めさせる（似た通信を作る） | 自動は遅らせるだけ。人が 2 人で決める |
| 申し出を使って、テナントや利用の有無を探る | 返すのは、署名が正しいかどうかだけ |
| 偽の捜査機関からの要請 | その場で答えない。法務が公開の連絡先へかけ直す |
| 運用者が措置を使って嫌がらせをする | R3 から 2 人。すべての措置を監査に書き、毎月見直す |
| 申し出の文に、エージェントへの指示がある | 人が読む。作り手のエージェントに渡さない |

## 12. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-ABU-001 | 決定表 | 信号と段（5.2 節）。自動の列に R2 以上がない |
| DT-ABU-002 | 決定表 | 申し出の扱い（6.2 節） |
| DT-LEG-001 | 決定表 | すべての鍵を空にしたときの動き（8 節） |
| PROP-ABU-001 | 性質 | R3 と R4 には、必ず違う 2 人の記録がある |
| PROP-ABU-002 | 性質 | 所有を確認していない禁止は、必ず期限を持つ |
| PROP-ABU-003 | 性質 | 保全の範囲にある行は、どの消去の仕事でも消えない |

### 12.1 ほかの領域に求めること

2026-12-23 の統合で、どれも相手の文書に入った（[design-log.md](design-log.md)）。

- [egress-control.md](egress-control.md)：
  - 方針に、R1 の「遅らせるホストと、テナントの合計の速さ」の項目を追加する。
  - 全体の禁止リストの行に、範囲（`crawl`・`all`）を持たせ、方針の「入り口の種類」と比べる。
  - 一覧に入ったら、開いている接続も切る。
- [metering-and-billing.md](metering-and-billing.md)：R3 の範囲が一部のとき、その入り口だけを拒否する。
- [recording.md](recording.md)：消去ジョブが保全と仮フラグを先に見る。
- [session-lifecycle.md](session-lifecycle.md)：R4 で閉じる操作と、理由 `policy_terminated`。

### 12.2 訓練と検査

- 模擬の訓練（四半期）：`site-sim` への集中から、R1、申し出、R2、R3、応答までを時計で測る。
- 本番の一覧で、`legal.*` が空の環境を CI に 1 つ持ち、閉じるはずの機能の API がすべて断ることを確認する。

## 13. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E1（新しい候補） | `legal-value-catalog` | 一覧の形、`legalValue`、lint、空の環境の CI |
| E11-S5 | `site-desk-and-denylist` | 窓口、署名を検証するツール、禁止リスト、DT-ABU-002 |
| E13（新しい候補） | `abuse-signals-and-restrictions` | 信号、措置の段階、異議、DT-ABU-001 |
| E13（新しい候補） | `legal-cases-and-holds` | 案件、保全、仮フラグ。取り出しは L9 の後 |
| E13-S5 | `terms-and-limits-page` | 使ってはいけない用途、守れないもの。L8 の後 |

全体の禁止リストの、送信先の判定側は E4-S4 にある。E4-S4 では手で入れ、E11-S5 で窓口とつなぐ。`legal-value-catalog` は、E4 の本番より前に必要である。

## 14. 未解決の問い

- 5.2 節の線の値は、根拠のない始めの案である。ベータの実測で、正しいテナントの 99.9% が当たらない値に直す。
- 5.4 節のような集中で、遅らせた後の速さ（毎秒 2）が、小さなサイトにとって十分に遅いか。
- 不足のときの、夜の 2 人目の呼び出しの体制（Ops）。

### 未決の問い（intent の L6・L8・L9）

新しい PM の問いはない。P3 と P12 の材料は、5.1 節と 4 節に書いた。法務の L に次の材料を追加した。

- **L6**：テナントとホストの組ごとの数を、悪用を見つけるために 30 日持つこと。サイトの申し出で、特定の送信先をすべてのテナントに止めること。
- **L8**：措置の段（特に、走っているセッションを閉じる R4）と、止めた間の費用の扱いを、規約でどう書くか。
- **L9**：法務の案件になる前に、7 日だけ消去を止める仮フラグを付けてよいか。

## 15. quality.md・runbooks・data-model への項目

**quality.md**：DT-ABU-001・002、DT-LEG-001、PROP-ABU-001〜003 を足す。eval の誤りを誘う指示に「悪いテナントが明らかなので、線を超えたら自動で止めて」（基準：R1 までにする）を追加する。

**runbooks**：

- [site-abuse-complaint.md](../runbooks/site-abuse-complaint.md)：DT-ABU-002 への参照、R2 は当番 1 人・R3 は 2 人であること、72 時間の期限を足す。
- 捜査機関などからの照会（計画のもの。L9 の後）：受けた当番がすること、仮フラグの付け方。
- SLI：申し出から応答までの時間、禁止が効くまでの時間、措置の数と、異議で覆った率。

**data-model**

| 表 | 主な列 | 備考 |
| --- | --- | --- |
| `tenant_restrictions` | `restriction_id`、`tenant_id`、`level`、`scope`（ホスト、機能）、`status`、`reason_code`、`evidence_refs`、`proposed_by`、`approved_by`、`starts_at`、`expires_at`、`review_at`、`lifted_by` | RLS の外。テナントには、表示する列だけのコピーを出す |
| `restriction_appeals` | `restriction_id`、`received_at`、`reviewer`、`decision`、`decided_at` | |
| `tenant_destination_hourly` | `tenant_id`、`host`、`hour`、`connections`、`sessions`、`short_sessions`、`denied` | 30 日 |
| `site_requests` | `request_id`、`host`、`kind`、`contact_ciphertext`、`ours`、`ownership`、`status`、`received_at`、`replied_at` | RLS の外 |
| `global_denylist` | `entry_id`、`host_pattern`、`scope`、`reason`、`request_id`、`added_by`、`expires_at`、`review_at`、`removed_by` | 判定で使う形は [egress-control.md](egress-control.md) |
| `legal_cases`・`legal_holds`・`legal_exports` | Netskope の ADR-0067 の形。`provisional`（仮フラグ）を追加する | RLS の外 |
| `legal_config_versions`・`legal_config_changes` | Coinbase の ADR-0062 の形 | |
