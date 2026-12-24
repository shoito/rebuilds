# Client release: Bitwarden

クライアントを、作り、確かめ、署名し、配り、止めるまでの設計。全体像は [README.md](README.md) にある。配布の守りの骨格と、Web の残る穴は [ADR-0009](../decisions/0009-client-integrity-and-distribution.md) で決めている。この文書は、それを手順と判定の表に落とす。

悪いクライアントは、暗号の守りを全部外す（[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) の攻撃者の表）。だから、この領域の目標は 2 つになる。**1 人や 1 つの環境の侵害では配れないこと**と、**配ってしまったら早く分かること**である。

| ADR | 決定 |
| --- | --- |
| [0055](../decisions/0055-dual-build-comparison-and-signing-gate.md) | 署名の前の成果物を 2 か所で比べ、一致しなければ例外なく止める |
| [0056](../decisions/0056-public-release-log.md) | 自分の公開の記録を持ち、Rekor に固定する。記録が先、公開が後 |
| [0057](../decisions/0057-rollout-stages-per-store.md) | 段をストアごとの仕組みに写す。Web は同時に 2 つまでを無作為に配る |
| [0058](../decisions/0058-minimum-and-blocked-client-versions.md) | 古いものは読み出しだけ、悪いものは全部拒む。手元の保管庫はいつも開ける |

## 1. 範囲

| 持つもの | 持たないもの（任せる領域） |
| --- | --- |
| ビルドの比べ、署名の関門、公開の記録 | 依存の選び方、`vault-core` の中身（[crypto-core.md](crypto-core.md)） |
| ストアごとの段、止める条件、戻し | 拡張の権限と CSP の中身（[web-client-and-extension.md](web-client-and-extension.md)） |
| Web の配信と、配布物の照合の要件 | `client-release` のアカウントの構成、CDN の設定（[infrastructure.md](infrastructure.md)） |
| 最低のバージョンと、止める一覧 | 形式の番号を替える判断（[ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md)） |
| 止める条件に使う数の名前 | 数の集め方と SLO（[observability.md](observability.md)） |
| | 鍵の台帳、人の組の分け方（[security.md](security.md)） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-011 | 配布物の 100% が公開の記録と一致し、違いを 10 分以内に知る |
| NFR-005 | 悪いリリースによるパスワードの喪失 0 件 |
| NFR-012 | 復号と検証の失敗の増えで、段を止める |
| [intent](../intent.md) | 守れないことを、守れるように書かない |
| [ADR-0013](../decisions/0013-agent-boundaries.md) | エージェントは署名と公開に経路を持たない |

## 3. 本家の形（確かめたこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 保守する範囲 | クライアントは今と 2 つ前までの大きなバージョンを保守する。サーバーとは前後 2 つまで互換にする | [Software Release Support](https://bitwarden.com/help/bitwarden-software-release-support/)（2026-12-23） |
| 古いクライアント | 一般にはログインを止めない。利用者のデータを壊す恐れがあるときだけ、そのアカウントに限って拒む | [Version Compatibility](https://contributing.bitwarden.com/contributing/version-compatibility/)（2026-12-23） |
| 変更の確認 | 全部の変更を、書いた人でないメンバーが見る | [Security FAQs](https://bitwarden.com/help/security-faqs/)（2026-12-23） |
| 段階の公開、2 か所のビルド、公開の追記の記録 | 公式の文書で見つけられなかった | **未検証** |

ストアの側の仕組みは [ADR-0057](../decisions/0057-rollout-stages-per-store.md) の表にある。

## 4. 設計

### 4.1 流れ

ソースから利用者までの流れを示す。署名は、2 つの環境の一致と 2 人の承認がそろうまで動かない。

```mermaid
sequenceDiagram
    autonumber
    participant CI as CI（ビルド A）
    participant B as client-release（ビルド B）
    participant G as 署名の関門
    participant P as 承認する 2 人
    participant L as 公開の記録と Rekor
    participant S as ストアと Web の配信
    participant W as watch

    CI->>G: 成果物 A のハッシュの一覧
    B->>B: 同じコミットから、別の資格で作る
    B->>G: 成果物 B のハッシュの一覧
    G->>G: DT-REL-001 を判定する
    G->>P: 変更、依存の差、試験の結果、ハッシュ
    P-->>G: ハッシュに結んだパスキーの応答（2 人）
    G->>G: KMS の鍵で署名する
    G->>L: 記録を足す
    L-->>G: 受け取りの証明
    G->>S: 最初の段へ出す
    loop 5 分ごと
        W->>S: 配っている物を取る
        W->>L: 記録と比べる
    end
```

- 関門と鍵は `client-release` のアカウントにあり、本番の API のアカウントから届かない。
- B の資格を CI は持たない。A が破られても、B と一致しない。
- `release` の組の人は、本番の DB と `login-keys` に届かない（[ADR-0075](../decisions/0075-operator-access-and-split-of-secrets.md)）。

### 4.2 署名の関門（DT-REL-001）

表が正本である。上から見て、最初に当たった行で決める。

| # | 状況 | 結果 |
| --- | --- | --- |
| 1 | コミットが保護したブランチになく、2 人のレビューの記録もない | 止める |
| 2 | 外部の暗号のレビューが要る変更（[quality.md](../quality.md) の 2.1 節）で、記録がない | 止める |
| 3 | `vault-core` の成果物が A と B で 1 バイトでも違う | 止める。例外なし |
| 4 | ほかの成果物が違い、差が例外の一覧にない、または期限が切れている | 止める |
| 5 | 公開から 7 日たっていない依存を含む | 止める。脆弱性の修正だけは、暗号の担当と Ops の承認で進める |
| 6 | 固定のベクトルが、4 つの端末の成果物のどれかで失敗 | 止める |
| 7 | 承認が 2 人に足りない、同じ人、変更を書いた人だけ、ハッシュが違う | 止める |
| 8 | 公開の記録か Rekor に入れられない | 署名した物を外へ出さずに待つ |
| 9 | 上のどれでもない | 署名し、最初の段へ |

緊急の修正でも、この表は変わらない。縮められるのは、段の時間だけである。

### 4.3 配り先ごとの署名と照合

| 対象 | 署名 | 外から比べられるもの | 比べられないもの |
| --- | --- | --- | --- |
| Web | なし（TLS と SRI） | 全ファイルと、CSP などの見出し | 特定の 1 人にだけ返した物 |
| Chrome | 自分の RSA の鍵（Verified CRX Uploads）。KMS に置く | ストアから取った物の中身 | — |
| Firefox | Mozilla が署名する。ソースと手順も渡す | 署名のファイルを除いた中身 | — |
| Safari の拡張 | iOS・macOS のアプリに含める。Apple の署名 | — | 配られた物と手元のビルド（**未検証**） |
| iOS | Apple の署名 | 公開したハッシュと、審査へ出した物 | 同上 |
| Android | Play のアプリの署名（Google が鍵を持つ）と、自分の code transparency の鍵 | DEX とネイティブのライブラリ（`vault-core` を含む） | 資源、マニフェスト |

- Web の `index.html` は、中のスクリプトの SRI を持つ根になる。名前にハッシュを入れられないので、`no-cache` で配り、`watch` が 5 分ごとに見る。
- 比べられない列は、利用者向けの説明にも同じように書く。
- Chrome のストアの資格は、公開の API の鍵と人のアカウントに分かれる。どちらかを奪われても、自分の RSA の鍵の署名がなければ受け付けられない。

### 4.4 段（ADR-0057）

暗号・形式・ログインに触れる変更の段。表が正本で、図は iOS の例である。それ以外の変更は、各段 24 時間以上にする。

| 段 | Chrome（10,000 人を超えた後） | Firefox | App Store | Google Play | Web |
| --- | --- | --- | --- | --- | --- |
| 社内 72 時間 | 試験用の別の項目 | 一覧に出さない配り方 | TestFlight | 内部テスト | 社内のホスト |
| 1% 72 時間 | 1% | 待つ | 1 日目で止める | 1% | 新を 1% の乱数で |
| 10% 72 時間 | 10% | 待つ | 4 日目で止める（2%・5% は各 1 日で通る） | 10% | 10% |
| 50% 72 時間 | 50% | 待つ | 6 日目で止める（20% は 1 日で通る） | 50% | 50% |
| 100% | 100% | 100% で出す | 7 日目 | 100% | 100%。前のものを配信から外す |

iOS で、2027-03-01（月）にストアの段を始めた例。止める日数は 2 日 × 3 回に、10% が土曜に始まらないように止める 2 日を足した 8 日で、合計 30 日の枠に収まる。社内の段の始めから 100% まで 17 日かかる。

```mermaid
gantt
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section 社内
    TestFlight 72 時間 :a0, 2027-02-26, 3d
    section App Store
    1%（2 日止める） :a1, 2027-03-01, 3d
    2% :a2, 2027-03-04, 1d
    5%（土日は止める） :a3, 2027-03-05, 3d
    10%（2 日止める） :a4, 2027-03-08, 3d
    20% :a5, 2027-03-11, 1d
    50%（2 日止める） :a6, 2027-03-12, 3d
    100% :a7, 2027-03-15, 2d
```

段の状態。`withdrawn` は、悪いと分かったものだけに使う。

```mermaid
stateDiagram-v2
    [*] --> candidate
    candidate --> recorded : DT-REL-001 の 9 行目
    recorded --> rolling : 最初の段へ
    rolling --> rolling : 2 人が次の段へ進める
    rolling --> halted : DT-REL-003 で自動に止まる
    halted --> rolling : 原因が別と 2 人が認める
    halted --> superseded : 前のコードを新しい番号で出す
    rolling --> complete : 100%
    complete --> superseded : 次のリリース
    rolling --> withdrawn : 悪いもの
    complete --> withdrawn : 悪いもの
    halted --> withdrawn : 悪いもの
```

**戻し**：基本は、前のコードを新しい番号でビルドし直し、4.1 節の流れで出す（[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)）。Chrome には、直前のバージョンを審査なしに出し直すストアの機能がある（[ADR-0057](../decisions/0057-rollout-stages-per-store.md)）。審査を待てない時だけ、次の条件で使う。

- 2 人の承認と、公開の記録への `rollback` の追記を先に行う。
- 直前のバージョンが公開の記録にあり、いま保存されている形式を読める。読む側を先に配る決まり（ADR-0058）があるので、普通は満たす。
- ストアが番号を替えるので、照合は「マニフェストのバージョン以外が、記録と同じ」で見る。Chrome の自分の RSA の鍵の署名が、この戻しでどう扱われるかは**未検証**。E11 で試す。

### 4.5 止める条件（DT-REL-003）とバージョンの判定（DT-REL-002）

止める条件。1 行でも当たれば自動で止める。

| 数（observability が集める） | 止める条件 |
| --- | --- |
| 配布物の不一致 | 1 件。段だけでなく配信を止め、[client-release-compromise.md](../runbooks/client-release-compromise.md) へ |
| 新しいバージョンで書いた項目の、復号・検証の失敗 | 既知でない理由が 1 件 |
| 誤った送り元への入力の申告、パスワードの喪失の申告 | 1 件 |
| 起動の失敗、解錠の失敗（パスワードの誤りを除く） | 同じ期間の前のバージョンの 2 倍、かつ 5 件以上 |
| 解錠の時間 | p95 が前の 1.2 倍、かつ双方 300 台以上 |
| 計測を送る端末の数 | 段の見込みの半分より少ない。止めずに、次の段へ進まない |

計測は同意した利用者からだけ届く。送り方は [ADR-0083](../decisions/0083-client-telemetry-counts-to-watch.md) が決める。偽の報告でも段は止まりうるが、止まる側なので受け入れる。件数が足りない間は「判定できない」と出し、緑にしない。

サーバーがクライアントのバージョンで決めること。上から最初に当たった行で決める。

| # | 申告されたバージョン | ログイン | 同期の読み出し | 書き込み・共有・回復 | 応答 |
| --- | --- | --- | --- | --- | --- |
| 1 | `client.blocked_versions` にある | 拒む | 拒む | 拒む | 426 `client_blocked` |
| 2 | 申告がない、形が違う | 拒む | 拒む | 拒む | 400 |
| 3 | `client.min_version` より古い | 受ける | 受ける | 拒む | 426 `client_too_old` |
| 4 | 今のリリースより 2 つ前まで | 受ける | 受ける | 受ける | — |
| 5 | 公開の記録にない新しい番号 | 拒む | 拒む | 拒む | 426 `client_blocked`。`watch` に知らせる |

- どの行でも、端末は手元の保管庫を開き、自動入力し、書き出せる。ただし 1 行目に当たる悪いコードが何をするかは、保証できない。
- 書き込みを拒まれても、セッションを切ること、端末を無効にすることは受ける。守りを強める操作だからである。
- 4 行目は `min_version` を 2 つ前より新しくしないことで保つ。

### 4.6 例：形式の誤りが 1% の段で見つかる

`suite` は同じまま、詰めの長さの計算を変えたリリース 2027.3.0 を出す。iOS の利用者は 150,000 人と置く（想定）。

1. 計測に同意している人を 30% と置く（想定）。固定のベクトルは緑だった。誤りは、項目が 31 KiB を超える時だけに起き、ベクトルにその例がなかった。
2. 3 月 1 日、1% の段で、自動の更新を入れている最大 1,500 人に届く。31 KiB を超える項目を持つ人は 0.1% と置く。1 人以上に当たる確率は、1 − 0.999^1,500 で約 78%。ただし、計測を送るのは同意した 450 人だけなので、計測で分かる確率は 1 − 0.999^450 で約 36% になる。
3. この例では、運よく見つかったとする。3 月 2 日 14:05、同意した 1 人の端末が `E_PAD` を 1 件送る。原因の分かっている失敗ではないので、14:10 に段が止まる。App Store の段も API で止める。
4. 書いた端末の手元には、書く前の中身が履歴に残っている（[ADR-0007](../decisions/0007-encrypted-sync-and-conflicts.md)）。サーバーでは直さない（[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md)）。
5. 直した 2027.3.1 を、2 つの環境で作り、2 人で署名し、記録してから出す。段は、2 人の合意で 1% を 24 時間に縮める。
6. 31、32、33 KiB の例を固定のベクトルに足す。

**1% の段で見つからない場合の方が多い。** 次の 10% の段（15,000 人、同意した 4,500 人）では約 99% で見つかる。その時までに、10% の人へ届いている。1% の段は、薄い不具合を必ず見つける道具ではない。ベクトルと外部のレビューが先にある理由である。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| A と B が一致しない | 関門 | 署名しない | 差を調べて直す |
| Rekor の停止 | 記録の失敗 | 公開を待つ。止める操作は続けられる | 戻ったら記録して出す |
| ストアの審査で拒まれる、遅れる | ストアの知らせ | ほかの対象は進める。サーバーは古い形を受け続ける | `store-rejection.md`（計画） |
| ストアの資格を奪われる | 覚えのない公開、`watch` の不一致 | 配布を止め、資格を作り直す | [client-release-compromise.md](../runbooks/client-release-compromise.md) |
| Web の配信の停止 | 合成監視 | 拡張とアプリは使える。古いページを別の場所から配らない | 配信の復旧 |
| `watch` が止まる | 見張りの見張り | 段を進めない | 復旧の後に、抜けた時間の配布物を調べる |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 同時に配る Web のバージョン | 2 | ADR-0057 |
| App Store で段を止める日数 | 合計 30 日 | ストアの決まり |
| サーバーが受けるバージョン | 今と 2 つ前まで | [runbooks/README.md](../runbooks/README.md) の 3 節 |
| 最低のバージョンを上げる前の知らせ | 30 日 | ADR-0058 |
| ビルドの例外の一覧の期限 | 90 日（仮） | ADR-0055 |

## 7. セキュリティ

- 残る穴を、[ADR-0009](../decisions/0009-client-integrity-and-distribution.md) の表のとおりに書く。特に、Web の狙い撃ちは防げない。
- 公開の記録は、中の人を守る道具でもある。覚えのない署名は、自分たちにも見える。
- 悪いクライアントは番号を偽れる。DT-REL-002 を、侵害を止める道具として説明しない。
- 更新の案内から外部の URL を開かない（ADR-0058）。

## 8. テスト

- 表駆動：DT-REL-001、DT-REL-002、DT-REL-003 の全行。
- PROP-REL-001：配信に載る全ファイルが、公開の記録のどれか 1 件に含まれる。
- PROP-REL-002：任意の段の操作の列で、`recorded` を通らずに `rolling` になる道がない。
- PROP-REL-003：任意の 426 の応答の列で、手元の保管庫と、送っていない変更が残る。
- 障害の注入：Rekor の停止、B のビルドの改ざん、KMS の拒否、審査の遅れ。
- 訓練：侵害の訓練（半年に 1 回）。

## 9. Story の候補

| Story | Epic |
| --- | --- |
| `repro-build-poc`：一致する範囲と、例外の一覧 | E2 の前 |
| `dual-build-and-sign`：2 か所のビルドと DT-REL-001 | E11 |
| `release-transparency-log`：公開の記録と Rekor | E11 |
| `android-code-transparency`：鍵と、確かめ方の説明 | E11 |
| `store-publishing`：段、止める条件、状態 | E11 |
| `web-two-version-delivery`：乱数だけの配り分け | E11 |
| `served-asset-watch`：5 分ごとの照合 | E11 |
| `minimum-client-version`：DT-REL-002 と、読み出しだけの画面 | E11（読み出しだけの画面は E4） |

## 10. 未解決の問い

- Edge のストアを使うか。割合の公開は、更新の手順のページ（[Update an extension](https://learn.microsoft.com/microsoft-edge/extensions/update/update-extension)）に見つからず**未検証**。
- iOS の配布物を、外の人が比べられる方法。見つからなければ、その旨を説明に書く。
- 拡張の試験用の項目に募る 300 人の集め方。E11 で決める。

### 未決の問い（intent へ）

なし。ソースは公開する（P16。2026-12-23 に PM が決定）。公開しないと、公開の記録の「ソースのコミット」を外から確かめられない。公開の時期は、法務の L3・L8 の結論の後にする。

## 11. quality.md・runbooks・data-model への項目

- quality.md：DT-REL-001〜003、PROP-REL-001〜003。PR のたびのビルドの比べ。4.1 節の「検証の失敗」を、書いたバージョンごとに見る。
- runbooks：`store-rejection.md` に、止める枠（30 日）の残りの扱い。README の 2 節に `client.min_version` と `client.blocked_versions`。
- data-model：
  - `client_releases`：対象、バージョン、状態、段、始めた時刻、公開の記録の連番
  - `release_log_entries`：連番、前のハッシュ、中身、Rekor の番号（`client-release` のアカウント）
  - `client_version_policy`：最低、止める一覧、理由、承認した 2 人
  - 端末の中：最後に受けた 426 の種類と時刻
