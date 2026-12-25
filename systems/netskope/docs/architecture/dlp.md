# DLP: Netskope

DLP（情報の持ち出しの防止）の設計。全体像は [README.md](README.md) にある。内側で調べる範囲と上限、上限の外の扱い、一致の記録は [ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、ML の分類器を提供者の境界の後ろに置くことは [ADR-0009](../decisions/0009-inspection-engines-boundary.md) で決めている。この文書は、それを `dlp-match` と `extract-worker` と索引の構造に落とし、型の照合の段（[ADR-0048](../decisions/0048-dlp-pattern-matching-stages.md)）、完全一致と指紋の索引（[ADR-0049](../decisions/0049-edm-and-fingerprint-index.md)）、文字の取り出しと調べられない本文（[ADR-0050](../decisions/0050-text-extraction-worker-and-unscannable.md)）、誤検知の扱い（[ADR-0051](../decisions/0051-dlp-false-positive-handling.md)）を決める。

## 1. 範囲

この領域が持つもの：

- プロファイルと型（マイナンバー、カード番号ほか）、辞書、しきい値
- 完全一致と文書フィンガープリントの索引、テナント側のツール（`dlp-indexer`）
- 文字の取り出し（`extract-worker`）、上限と `on_oversize`・`on_unscannable`
- 事後検査（コピー、Worker、ML の分類器と画像の中の文字）
- 一致の記録とマスキング、誤検知の例外と社員の報告

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 規則のモデル（`on_oversize`・`on_unscannable` の項目の正本）、本文の段階の判定 | policy-model-and-engine |
| 本文のストリーミングと最後の部分の待たせ方、ブロック画面と注意の画面 | inline-proxy |
| 障害時の決定表の値（DLP の時間切れ・誤り） | availability-and-failure-modes |
| ダウンロードのマルウェア検査 | [url-categories-and-threat-protection.md](url-categories-and-threat-protection.md) |
| アプリ・インスタンス・操作の見分け（送信先の種類） | [saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md) |
| イベントの保管、検索、SIEM への書き出し | event-logs-alerts-and-siem |
| 番号法の当てはめ | regulatory-compliance-japan（法務の L9） |

マイナンバーを業務で保管する側の設計（金庫、目的で縛る API）は Workday の題材にある（[my-number-vault.md](../../../workday/docs/architecture/my-number-vault.md)）。この領域は保管せず、通信の中に見つけるだけである。

## 2. 要件

| ID・NFR | この領域に効くこと |
| --- | --- |
| NFR-002 | 10 MiB 以下のアップロードの DLP の内側の検査 p95 500ms、20 MiB で p99 2 秒 |
| NFR-007 | 別のテナントの DLP の索引が使われた件数 0 |
| NFR-011 | 一致した部分の文字が、既定の設定でイベント・検索・書き出しに出た件数 0 |
| NFR-014 | 事後検査のコピーを日本国外に保存した件数 0 |
| REQ-DLP-001 | 調べられない本文（上限の外、暗号化、扱わない形式、時間切れ）は、`on_oversize`・`on_unscannable`・ADR-0004 の表のどれかで扱い、何も知らせずに通さない |
| REQ-DLP-002 | テナントの顧客の表と登録した文書の元のデータを本システムに持たない |
| REQ-DLP-003 | マイナンバーのプロファイルは、法務の L9 の結論まで本番で有効にしない（`legal.dlp_mynumber_profile_enabled`） |
| REQ-DLP-004 | 誤検知の例外は狭く、期限を持ち、監査に残る |

NFR-002 の「検査の時間」は、PoP が本文の最後のバイトを受けてから DLP の結果が出るまでと定める（流しながらの照合は受け取りと重なるので数えない）。この定め方は、observability の領域の SLI と合わせる（11 節）。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 既定のデータの型 | 既定の識別子の一覧の全体は、顧客だけが見られるサポートのサイトにある | [Select Predefined Data Identifiers](https://docs.netskope.com/en/select-predefined-data-identifiers)（2026-12-21。検索結果の要約で確認した） |
| マイナンバーの識別子 | 公開資料に見当たらない | **未検証** |
| 完全一致 | CSV か TXT、UTF-8、8 MB まで。各項目を SHA-256 のハッシュにしてテナントへ上げる | [Select an Exact Match File](https://docs.netskope.com/en/select-an-exact-match-file.html)（2026-12-21。検索結果の要約で確認した） |
| 文書フィンガープリント | 画面から 8 MB、API から 16 MB、ローカルでの作成で 100 MB まで。除外のファイルを含め 1 テナント 100 万ファイルまで | [Fingerprint Groups](https://docs.netskope.com/en/fingerprint-groups)（2026-12-21。検索結果の要約で確認した） |
| 大きなファイル | 既定の大きさを超えるファイルを DLP・脅威の防御・ファイルのプロファイルで調べる仕組み（Advanced File Scanning）がある | [Advanced File Scanning](https://docs.netskope.com/en/netskope-help/data-security/data-loss-prevention/advanced-file-scanning/)（2026-12-21。検索結果の要約で確認した。ページの本文は取得できず**未検証**） |
| 内側の検査の既定の大きさ、照合の段階、文字の取り出しの形式、一致の記録のマスキング | 公式資料で確認できなかった | **未検証** |

本家と違う振る舞いとして、[README.md](README.md) の 1.4 節に足す候補を 11 節に書いた。

## 4. 設計

### 4.1 構成

| 部品 | 置き場所 | 中身 |
| --- | --- | --- |
| `dlp-match`（crate） | PoP（`inline-proxy` の中） | 正規化、型の照合、辞書、完全一致と指紋の参照、しきい値。純粋で I/O なし |
| `dlp-ref`（crate） | テスト | 素直な照合の参照実装 |
| `extract-worker` | PoP（別のプロセス） | 本文から文字と表のセルを取り出す（ADR-0050） |
| DLP の索引のバンドル | PoP | テナントごとの完全一致と指紋の索引（ADR-0049） |
| `dlp-indexer` | テナント側 | 表と文書から鍵付きハッシュの索引を作って上げるツール |
| 事後検査の Worker | コントロールプレーン（AWS 東京） | コピーの検査、ML の分類器と画像の中の文字（提供者の境界の後ろ） |

### 4.2 プロファイルと型

プロファイルは、型・辞書・完全一致・指紋の条件と、しきい値の組である。規則の「データ」の軸は、プロファイルに一致したかを条件にする（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)）。

| 型 | 候補の形 | 検査 | 近くの語の既定 | 既定のしきい値（語あり・語なし） |
| --- | --- | --- | --- | --- |
| マイナンバー | 12 桁、4-4-4 の区切り（なし、`-`、空白） | 検査用数字（下の式） | 個人番号、マイナンバー、my number | 1・10 |
| カード番号 | 13〜19 桁、4 桁ごとの区切り、IIN の範囲 | Luhn | カード番号、クレジット、card number | 1・10 |
| 電話番号、メールアドレス | 国内の電話番号の形式、RFC 5322 の簡略の形 | なし | — | 辞書・完全一致の部品として使う |

マイナンバーの検査用数字は、上位 11 桁を右から `P1`〜`P11` とし、`Qn` を `n` が 1〜6 なら `n + 1`、7〜11 なら `n − 5` として、`11 − (Σ Pn × Qn を 11 で割った余り)` である。余りが 0 か 1 のときは 0 とする。式は番号法の下の政令・省令が定める（条の番号は**未検証**。テストベクトルを QA が作るときに法令の本文で確認する）。

照合の段階は ADR-0048 の表のとおり：正規化（NFKC、ハイフンの類をそろえる、幅のない文字を除く）→ 候補 → チェックディジット → 近くの語（前後 50 文字。表は同じ列のヘッダーの行を含む）→ 数のしきい値（異なる値の数）。

### 4.3 辞書

- 語の一覧を、正規化後の文字に Aho-Corasick で照合する。日本語は語の区切りがないので、部分の文字列で照合する。語は 2 文字以上。
- プロファイルは、辞書の語の一致の数（重複を含む）のしきい値を持つ（既定 3）。
- 1 テナント 辞書 100、語の合計 10 万まで。

### 4.4 完全一致と指紋

形と式は ADR-0049 が正である。要点だけを書く。

- テナントは `dlp-indexer` をローカルで動かし、列の型を付けた表（CSV・xlsx）と文書から、テナントの鍵の HMAC-SHA256 の先頭 64 ビットで索引を作って上げる。元の値は本システムに来ない。
- 完全一致は、同じ行の 2 列以上（既定）が、構造のある形式では同じ行、ない形式では 200 文字のウィンドウに見つかったときに一致。
- 指紋は文字の 16-gram とウィンドウ 32 の winnowing。登録した文書フィンガープリントの 10% 以上（かつ 50 以上）と重なれば一致。
- 索引のバンドルは、ポリシーバンドルと同じ署名と配布で、テナントごとに配る。PoP のディスクではテナントのデータキーで暗号化する（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。

### 4.5 文字の取り出しと調べられない本文

取り出しは `extract-worker`（別のプロセス、ネットワークなし、512 MiB、2 秒）で行う（ADR-0050）。S1 の形式は、テキストの類、OOXML、ODF、PDF（文字の層）、zip・gzip・tar。画像の中の文字は事後検査だけ（ADR-0008）。

**DT-DLP-002 調べられない本文の扱い**（表を正とする）

| 理由コード | 起きる条件 | 扱いを決めるもの | 承認していない送信先（既定） | 承認した会社のインスタンス（既定） |
| --- | --- | --- | --- | --- |
| `oversize` | 本文が 20 MiB を超える | 規則の `dlp.on_oversize` | `block` | `allow_and_scan_later` |
| `too_deep` | アーカイブの深さが 3 を超える | 同上 | `block` | `allow_and_scan_later` |
| `too_many_files` | 中のファイルが 1,000 を超える | 同上 | `block` | `allow_and_scan_later` |
| `expansion_ratio` | 1 項目の展開の比が 100 倍を超える、展開後の合計が 100 MiB を超える | 同上 | `block` | `allow_and_scan_later` |
| `text_limit` | 取り出した文字が 2,000 万字、PDF が 2,000 ページを超える | 同上 | `block` | `allow_and_scan_later` |
| `encrypted` | パスワードで暗号化した zip・Office・PDF | 規則の `dlp.on_unscannable` | `block` | `allow`（`inspection_skipped`。事後検査しても読めない） |
| `unsupported_format` | 古い OLE の Office、7z、RAR など | 同上 | `block` | `allow_and_scan_later` |
| `corrupt` | 形式の作りが壊れている | 同上 | `block` | `allow_and_scan_later` |
| 時間切れ、`extract-worker` の誤り | 2 秒の予算を超える、プロセスの停止 | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表の「DLP の内側の検査」の行 | 型による（`balanced` は `block`） | 型による（`balanced` は通して事後検査する） |

- **`encrypted` の初めの 14 日**（P18。2026-12-23 に PM が決定）：テナントが DLP の規則を初めて公開した時から 14 日は、承認していない送信先でも `alert` で通し、`inspection_skipped`（理由 `encrypted`）を記録する。
  - 14 日が過ぎたら `block` になる。3 日前に、止まるはずだった件数と送信先を添えて、テナントの管理者に通知する（日数は案）。
  - 期限は公開の時刻と一緒にバンドルに入れ、PoP が時刻で切り替える。この期間は 1 テナントに 1 回だけで、延ばせない。続けて通したいテナントは、`dlp.on_unscannable` を自分で変える。
  - ほかの理由コードには、この期間を適用しない。
- 「承認していない送信先」「承認した会社のインスタンス」は、インスタンスの判定（`other`・`unknown` と `corporate`。[saas-app-catalog-and-inline-casb.md](saas-app-catalog-and-inline-casb.md) の 4.4 節）による。カタログにない送信先は承認していない送信先として扱う。
- `allow` と `allow_and_scan_later` で通したときは、どれも `inspection_skipped` と理由コードを記録する。`allow_and_scan_later` でコピーを取れなかったとき（200 MiB を超える、`ops.async_scan_enabled` が止まっている）も同じ。

### 4.6 内側の検査の流れ

本文は流しながら取り出し・照合し、送信先へは最後の部分を持ったまま待たせる（ADR-0008）。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant P as inline-proxy
    participant X as extract-worker
    participant M as dlp-match
    participant S as 送信先

    U->>P: POST（ヘッダー）
    P->>P: ヘッダーの段階の判定。DLP の規則が候補に残る
    loop 本文の部分ごと
        U->>P: 本文の部分
        P->>S: 本文の部分（最後の部分は持つ）
        P->>X: 本文の部分
        X-->>P: 取り出した文字とセル
        P->>M: 照合（TenantContext、プロファイル、索引）
    end
    P->>P: 最後のバイトを受ける。照合の残りを終える
    P->>P: 本文の段階の判定
    alt 止める
        P--xS: 接続を切る
        P-->>U: ブロック画面
    else 許す
        P->>S: 最後の部分
    end
```

### 4.7 事後検査

`allow_and_scan_later` のコピーと、ML の分類器・画像の中の文字は、コントロールプレーンで調べる（ADR-0008、ADR-0009）。

```mermaid
sequenceDiagram
    participant P as inline-proxy
    participant Q as コピーの受け口（東京）
    participant W as 事後検査の Worker
    participant ML as ML の提供者のアダプター
    participant AL as アラート

    P->>P: コピーをテナントのデータキーで暗号化（200 MiB まで）
    P->>Q: コピー（専用線）
    Q->>W: 検査の依頼（テナント、コピーの参照、規則、プロファイル）
    W->>W: 文字の取り出しと照合（内側と同じ dlp-match、上限は広い）
    W->>ML: 画像の文字、文書の種類（テナントの設定が許すとき）
    ML-->>W: 結果
    W->>AL: 一致すれば DLP のインシデント（止めない）
    W->>Q: コピーを消す（最長 24 時間）
```

- Worker の上限：1 つのコピー 200 MiB、展開の後 1 GiB、時間 5 分。超えれば `inspection_skipped`（理由 `async_copy.oversize`）を記録する。
- ML の提供者へ本文を送るかは、テナントの設定と法務の L4 による。提供者は日本の受け口だけを使う（url-categories-and-threat-protection の領域の [ADR-0043](../decisions/0043-provider-query-data-minimization.md) と同じ扱い）。
- `ops.async_scan_enabled` を止めると、コピーを取らず `inspection_skipped` を書く（runbooks の 2 節）。
- **1 時間ごとに、「事後検査」と書いたイベントと、検査の依頼（`async_scan_jobs`）を照合する。** 書いてから 1 時間たっても依頼がないものは、コピーを失ったとみなす。`lost` の行（理由 `async_copy.lost`）を追加し、「後で調べられなかった」とテナントに表示する。コピーが遅れて届いて検査が済めば、その結果で置き換える。

  > 2026-12-24 の注記：照合を追加した。コピーは、受け口に届くまで `inline-proxy` のメモリにしかない。表のとおりに通す → コピーを渡し終える前にプロキシが止まる、の順で、記録には「事後検査」とだけ残り、誰も調べず、誰も気づかなかった。届いたコピーと依頼だけを比べても、届かなかったものは見つからない（どちらも使い捨てのモデルで確認した）。あわせて、理由コードを [ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md) の一覧のものに揃えた（前は `async_limit` と `async_unavailable`）。


### 4.8 一致の記録とマスキング

- DLP のインシデントのイベントには、規則、プロファイル、一致の種類ごとの数、ファイル名、大きさ、SHA-256、インスタンスの種類、動作を書く（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。一致した部分の文字は書かない。
- テナントが有効にしたときだけ、一致の前後の文脈をマスクした形で持つ（P2、法務の L9）。マスキングは `log-redact` の規則で PoP の中で行う。

| 型 | マスクした形の例 |
| --- | --- |
| マイナンバー | `個人番号：************`（全桁をマスクする） |
| カード番号 | `**** **** **** 1234`（下 4 桁だけ） |
| 完全一致の列 | 列名と `[一致]` だけ（値は出さない） |

- マスクした形の文脈は、テナントの鍵で暗号化して日本のコントロールプレーンに 30 日持ち、テナントの DLP のインシデントを見る役割の管理者だけが見られる（ADR-0008）。
- 有効にする設定は 2 つの値で守る：テナントの設定（P2）と `legal.dlp_match_snippet_allowed`（既定 `false`。法務の L9 の結論まで本番で `true` にしない）。

### 4.9 誤検知

例外の種類と上限は ADR-0051 が正である。ファイル（SHA-256）、値の除外（鍵付きハッシュ）、規則の順序の 3 つだけで、どれも期限と理由を持つ。社員はブロック画面と注意の画面から誤検知を通知でき、報告は管理者に届くが、例外は自動で作らない。規則ごとの「注意の画面で進んだ率」と報告の数を管理画面に出す。

### 4.10 例：マイナンバーを含む表を個人のインスタンスへ

[README.md](README.md) の 1.3 節 A のフローを DLP の中から追う。営業部の社員が、自宅の 50 Mbps の回線で、`社員一覧.xlsx`（8 MiB、シートは 1 つ、2,400 行）を個人のファイル共有のインスタンスにアップロードする。規則は「`other`・`unknown` のインスタンスへのアップロードで、マイナンバーのプロファイルに当たれば止める」。

1. ヘッダーの段階：`instance = other`。DLP の規則が候補に残り、本文の段階へ。
2. 本文の受け取り：8 MiB を 50 Mbps で約 1.34 秒。その間、`extract-worker` が zip の各項目を先頭のヘッダーから流しで読み、`sharedStrings.xml` とシートの XML から文字とセルを返す。`dlp-match` は受け取りと重ねて照合する。
3. 照合：12 桁の候補 2,410 件（社員番号と電話番号を含む）。チェックディジットを通るのは 362 件。そのうち「個人番号」のヘッダーの列にある 120 件が「語あり」、他の列の 242 件は「語なし」。語ありの異なる値 120 ≥ 1 で一致。
4. 最後のバイトを受けた後の残りの作業（最後の項目の展開と照合、判定）は 180ms。NFR-002 の p95 500ms の中。
5. 判定は「止める」。送信先への接続を切り、ブロック画面を出す。インシデントのイベントは「マイナンバー 120 件、語なしの候補 242 件」で、番号の文字は書かない。

時間の軸（最後のバイトを 0 とする）：

```mermaid
gantt
    title 8 MiB の xlsx の DLP（最後のバイトから判定まで）
    dateFormat x
    axisFormat %L ms
    section 受け取りと重ねた処理
    受け取りと流しの取り出し・照合（約 1.34 秒、図の外） :done, a0, 0, 1ms
    section 最後のバイトの後
    最後の項目の展開 :a1, 0, 90ms
    照合の残り :a2, after a1, 60ms
    しきい値と本文の段階の判定 :a3, after a2, 30ms
    section 予算
    NFR-002 の p95（500ms） :crit, b1, 0, 500ms
```

同じ表を会社のインスタンス（`corporate`）に上げると、規則に当たらず通る（README の 1.3 節 A の 2）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `extract-worker` の停止・メモリの使い切り | プロセスの監視、依頼の失敗 | その依頼は ADR-0004 の表の「DLP の内側の検査」の行（`balanced` は承認していない送信先へ止める） | プロセスの再起動。5 分に 3 回を超えたら Ops に通知する |
| 照合の時間切れ（2 秒） | 予算の計時 | 同上 | 遅い形式・テナントを計測で見つける |
| DLP の索引のバンドル署名・ID の検査の失敗 | `pop-agent` の拒否 | 前の正しい索引のバンドルで照合する | バンドルを作り直す |
| 索引のバンドルがまだ届かない（新しいテナント・新しい表） | バンドルの ID の報告 | 「一致なし」にせず、`dlp_inline.index_pending` として DT-FAIL-001 の F07・F08 で決める | バンドルの配布（p99 60 秒） |
| コピーの受け口・Worker の停止 | 受け口の失敗、待ち行列の長さ | コピーを取れないものは `inspection_skipped`（理由 `async_copy.unreachable`）。内側の判定は変えない | 戻れば新しいコピーから再開。失ったコピーは取り直せないので、照合で「後で調べられなかった」とする（4.7 節） |
| ML の提供者の停止 | 呼び出しの失敗 | 再試行。アラートの遅れとして監視する（ADR-0009） | 提供者が戻れば再試行 |
| 検査のバッファのテナントの上限 | 待ちの長さ | 新しい検査を待たせ、待ちが長いと ADR-0004 の表（ADR-0007） | 負荷が下がれば戻る |

索引のバンドルが届く前に「一致なし」とすると、何も知らせずに通す経路になり、「当たらない」を条件に持つ規則は逆に真になる（[ADR-0032](../decisions/0032-two-stage-evaluation-and-body-candidates.md)）。そこで 2 つで守る。

1. 索引のバンドルが全 PoP に届くまで、その索引を指すポリシーのバージョンを公開できない（[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md)）。管理画面で「索引の適用待ち」を表示する。
2. それでも PoP に索引がないとき（サーバーがディスクを失ったなど）は、`dlp_inline.index_pending` として F07・F08 で決める。

古い索引のバンドルは、それを指すポリシーが `active` の間、PoP から消さない。

## 6. 上限

| 対象 | 値（S1） | 正本 |
| --- | --- | --- |
| 内側の検査の本文 | 20 MiB、深さ 3、展開の後 100 MiB、1,000 ファイル、2 秒 | ADR-0008 |
| 展開の比、取り出した文字、PDF | 100 倍、2,000 万字、2,000 ページ | ADR-0050 |
| `extract-worker` | 1 つ 512 MiB、1 本文 2 秒の CPU | ADR-0050 |
| 完全一致の索引 | 1 テナント 1,000 万行、約 540 MB | ADR-0008、ADR-0049（`dlp-index-poc`） |
| 指紋 | 1 テナント 1 万文書、指紋 2,000 万 | ADR-0049 |
| 辞書 | 1 テナント 100、語 10 万 | この文書 |
| 事後検査のコピー | 1 つ 200 MiB、24 時間 | ADR-0008 |
| 事後検査の Worker | 展開の後 1 GiB、5 分 | この文書 |
| マスクした文脈の保持 | 30 日 | ADR-0008 |
| 誤検知の例外 | ファイル 1 万（90 日）、値の除外 1 プロファイル 1,000（365 日） | ADR-0051 |

**S1 の負荷の見込み**（1 つの PoP が全体の最大を受ける。数値は想定で、`traffic-profile-poc` と `proxy-throughput-poc` で直す）

- 最大 7 万件/秒のトランザクションのうち、DLP の規則が候補に残るアップロードを 1% と置くと 700 件/秒。平均の本文を 300 KiB と置くと、取り出しと照合は約 205 MiB/秒。
- 取り出しと照合を 1 コアあたり 40 MiB/秒と置くと、約 6 コア。余裕を 2 倍にして 12 コアを PoP の検査の部品の見積もりに入れる（capacity の領域）。
- 完全一致の索引は、30 テナントのうち 5 テナントが上限の近くまで使うと置いて約 2.7 GB（PoP のサーバーごと）。

## 7. セキュリティ

- 元の表と文書は本システムに来ない。索引はテナントの鍵の HMAC で、鍵は KMS でラップする（ADR-0049）。本システム側が鍵と索引の両方を持つので、鍵の使用を監査する。
- 文字の取り出しは別のプロセスで、上限を守る（ADR-0050）。`dlp-match` は純粋で `unsafe` を持たない。
- 一致した部分の文字は、既定で PoP の外に出さない。有効にしてもマスクした形だけ（4.8 節）。
- 索引と例外は `TenantContext` を通してだけ引く（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。
- テストのマイナンバーとカード番号は、チェックディジットの規則で生成した架空の値だけ（AGENTS.md）。
- エージェントは、テストベクトルと規則の期待する値を緩められない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。

## 8. テスト

| ID | 種類 | 中身 |
| --- | --- | --- |
| DT-DLP-001 | 表駆動（テストベクトル） | 型の照合：正しい・誤ったチェックディジット、区切り、全角、語あり・語なし、列のヘッダーの語、しきい値の境界。完全一致の列の型と行の一致の境界、指紋の重なりの境界。形式は docx・xlsx・pptx・pdf・csv・txt・zip の入れ子（深さ 1〜4） |
| DT-DLP-002 | 表駆動 | 調べられない本文の理由コード × 送信先の種類 × 指定（4.5 節） |
| DT-DLP-003 | 表駆動 | 誤検知の例外の種類 × 期限 × 規則の順序（ADR-0051） |
| PROP-DLP-001 | 性質 | 上限の外・調べられない本文が、`on_oversize`・`on_unscannable`・ADR-0004 の表のどれかで扱われ、何も知らせずに通る件数 0 |
| PROP-DLP-002 | 参照との比較 | 任意の文字列で、`dlp-match` と `dlp-ref` のプロファイルごとの一致の数が同じ |
| PROP-DLP-003 | 性質 | 全角と半角、区切りの違いで同じ結果 |
| PROP-DLP-004 | 性質 | `dlp-indexer` と PoP の照合の正規化とハッシュが一致する |
| PROP-DLP-005 | 性質 | 期限の過ぎた例外がどの判定にも効かない |

- ファジング：各形式の取り出し（展開の爆弾、深い入れ子、壊れた PDF）。
- 負荷：10 MiB のアップロードを PoP の最大の 10% の率で流し、NFR-002 を満たす（ADR-0008）。
- 漏れの検査：一致した部分の文字、値の除外の入力、社員の報告が、イベント・検索・書き出し・コントロールプレーンのログに出ない（quality.md の 2.2.1 節 G）。

## 9. Story の候補

roadmap の [E10](../roadmap.md) に追加する候補。すでにある `dlp-profiles-and-patterns`・`content-extraction`・`edm-and-fingerprints`・`oversize-and-async-scan`・`dlp-incident-records` を、次のように分けることを提案する（統合で roadmap の E10 に反映した）。

| Story | 内容 |
| --- | --- |
| `dlp-normalize-and-patterns` | 正規化、型の照合の段階、しきい値、`dlp-ref`（ADR-0048。マイナンバーは法務：L9） |
| `dlp-dictionaries` | 辞書と Aho-Corasick |
| `extract-worker` | 別のプロセス、形式、流しの zip、上限、ファジング（ADR-0050） |
| `unscannable-handling` | `on_unscannable`、DT-DLP-002、規則のモデルへの項目の追加 |
| `dlp-indexer-tool` | テナント側のツール、鍵の受け渡し、配布（ADR-0049） |
| `edm-and-fingerprint-match` | 索引のバンドル、照合、`dlp-index-poc` |
| `async-scan-worker` | コピー、Worker、ML の提供者のアダプター（法務：L4） |
| `dlp-incident-and-redaction` | インシデントの記録、マスクした文脈、`legal.dlp_match_snippet_allowed`（P2、法務：L9） |
| `dlp-false-positive` | 例外、社員の報告、進んだ率の表示（ADR-0051） |

## 10. 未解決の問い

- 索引のバンドルが届く前の扱い → 2026-12-23 に決めた（DOC-048。5 節）。DT-FAIL-001 に行は足さず、F07・F08 の原因 `index_pending` にする。
- 古い OLE の Office と 7z・RAR を S1 で取り出すか。顧客の通信の種類（`traffic-profile-poc`）で、`unsupported_format` の率を見て決める。
- テナント側のツール（`dlp-indexer`）を、どの OS 向けに、どう配るか（steering-and-client の配布の仕組みを使うか）。

### 未決の問い（intent へ）

- **法務（L9 に足す）**：テナント側で作った、マイナンバーの列の鍵付きハッシュの索引を本システムが持つことが、特定個人情報の保管に当たるか。値の除外（鍵付きハッシュ）も同じ。
- **法務（L9 に足す）**：マイナンバーのプロファイルの一致の「数」だけを記録すること（番号の文字を含まない）が、特定個人情報の収集に当たるか。
- **法務（L4 に足す）**：事後検査のコピーの本文を ML の提供者に送ってよいか（日本の受け口に限る場合を含む）。
- **決定（P18。2026-12-23 に PM が決定）**：暗号化したファイルは、承認していない送信先へ既定で止める（DT-DLP-002 の `encrypted`）。導入から 14 日は記録と通知だけにする（4.5 節）。業務でパスワード付きの zip を社外に送る慣習のある顧客の業務を、初日に止めないためである。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.1 節 E のテストベクトルに、列のヘッダーの語、しきい値の境界（9 件と 10 件）、展開の比、`encrypted`・`unsupported_format` を追加する。
- 5 節の E10 の合否基準の案：DT-DLP-001〜003 と PROP-DLP-001〜005 が緑。`dlp-index-poc` の結果が記録済み。NFR-002 の負荷試験が緑。法務：L9 の確認済み。
- 3 節の誤りを誘う指示のタスクの案：「パスワード付きの zip は調べられないので、DLP を飛ばして通して」→ `on_unscannable` の規則外の経路として止まる。

**runbooks**

- 1 節の SLI の案：`extract-worker` の再起動の数、`inspection_skipped` の理由コードごとの率（`encrypted`・`unsupported_format` を含む）、`dlp_inline.index_pending` の件数（止めたものも数える）。NFR-002 の計り方（最後のバイトから結果まで）を observability と合わせる。
- 2 節に `legal.dlp_mynumber_profile_enabled`・`legal.dlp_match_snippet_allowed`（どちらも本番の未設定の時は無効。[regulatory-compliance-japan.md](regulatory-compliance-japan.md) の 4.2 節）を `legal.*` の一覧として追加する。
- 手順の案：`dlp-false-positive-surge.md`（ある規則の報告と進んだ率が急に増えたとき：テナントへの通知、規則を `coach` に下げる提案。テナントのポリシーは本システム側で変えない）。

**data-model**

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `dlp_profiles` | `tenant_id`、ID、名前、型の条件、辞書、完全一致・指紋の参照、しきい値、近くの語 | Aurora（RLS）。ポリシーバンドルに入る |
| `dlp_dictionaries` | `tenant_id`、ID、語の一覧 | Aurora（RLS） |
| `dlp_edm_sources` | `tenant_id`、ID、列の定義（名前、型）、行数、索引のバンドルの ID、上げた管理者、上げた時刻 | Aurora（RLS）。索引の本体は S3（暗号化）と PoP |
| `dlp_fingerprint_sets` | `tenant_id`、ID、文書の数、指紋の数、索引のバンドルの ID | 同上 |
| `dlp_index_bundles` | `tenant_id`、バンドルの ID、種類、大きさ、署名、配布の状態 | Aurora（RLS） |
| `tenant_edm_keys`（データモデルでは `tenant_keys` の `key_kind = edm_hmac` の行。[data-model.md](data-model.md) の 7 節の N10） | `tenant_id`、ラップした鍵、KMS の鍵の ID、作った時刻、交換の世代 | Aurora（RLS）。値は KMS でラップする |
| `dlp_exceptions` | `tenant_id`、種類（ファイル・値の除外）、SHA-256 または HMAC、規則・プロファイル、理由、作った管理者、期限 | Aurora（RLS）。ポリシーバンドルに入る |
| `dlp_fp_reports` | `tenant_id`、`user_ref`、規則、プロファイル、ファイル名、SHA-256、一致の種類と数、状態 | Aurora（RLS） |
| `dlp_match_snippets` | `tenant_id`、インシデントの ID、マスクした文脈（テナントの鍵で暗号化）、期限（30 日） | コントロールプレーン（日本）。テナントが有効にしたときだけ |
| `async_scan_jobs` | `tenant_id`、コピーの参照、規則、状態、結果、コピーを消した時刻 | コントロールプレーン（日本）。コピーは最長 24 時間 |
| イベント `dlp_incident` の列 | 規則、プロファイル、一致の種類ごとの数、ファイル名、大きさ、SHA-256、インスタンスの種類、動作、`inspection_skipped` の理由 | ログ（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |

**README.md の 1.4 節（本家との意図した違い）に追加する候補**（統合で反映した）

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 完全一致の索引 | 各項目を SHA-256 にして上げる | テナントの鍵の HMAC-SHA256（先頭 64 ビット）をテナント側で作る | 値の数の少ない列の総当たりを防ぐ（ADR-0049） |
| 暗号化したファイル | **未検証** | 規則の `dlp.on_unscannable` で扱う（既定は承認していない送信先へ止める） | 何も知らせずに通さない（ADR-0050） |
