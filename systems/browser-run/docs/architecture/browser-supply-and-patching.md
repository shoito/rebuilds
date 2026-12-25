# Browser supply and patching: Browser Run

Chromium の取り込み、ゲストのイメージ、フォント、起動の設定、カナリア、修正の期限、古さの指標の設計。全体像は [README.md](README.md) にある。修正の期限（24 時間・72 時間・7 日）は [ADR-0004](../decisions/0004-session-lifecycle-drain-and-patching.md) で決めている。この文書は、それをイメージの作り（[ADR-0030](../decisions/0030-guest-image-as-separate-artifact.md)）、手に入れ方（[ADR-0031](../decisions/0031-chromium-source-build.md)）、起動の設定（[ADR-0032](../decisions/0032-browser-launch-configuration.md)）、時計と戻し方（[ADR-0033](../decisions/0033-patch-clock-and-rollback-rules.md)）に落とす。

## 1. 範囲

この領域が持つもの：

- Chromium の新しいバージョンの監視と、取り込み、ビルド
- ゲストのイメージの中身と署名、フォント
- ブラウザの起動設定
- 修正期限の適用方法（DT-PATCH-001）、戻し方（DT-PATCH-002）、古さの指標

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 増えた CDP の命令の分類、クライアントの互換性の幅 | [cdp-gateway.md](cdp-gateway.md)（[ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md)） |
| AMI、ホストを追加して空ける手順、1 周の時間 | [infrastructure.md](infrastructure.md)（[ADR-0094](../decisions/0094-host-replacement-with-surge-and-join-checks.md)） |
| カナリアで比べる数と、止める条件 | [observability-and-release.md](observability-and-release.md)（[ADR-0101](../decisions/0101-staged-rollout-with-automatic-rollback.md)） |
| 緊急の手順 | [runbooks/browser-emergency-patch.md](../runbooks/browser-emergency-patch.md) |
| Firecracker とホストのカーネルの修正 | [isolation.md](isolation.md)、[infrastructure.md](infrastructure.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-009 | 公開からすべてのセッションに行き渡るまで：悪用 24 時間、セキュリティ 72 時間、普通 7 日 |
| K5、K8 | 24 時間の実績、支える組み合わせの互換 100% |
| L10 | Chromium のバイナリ、動画のエンコード、フォントの条件。E5 の承認を止める |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| ブラウザのバージョン | 変更の記録に「既定のブラウザを Chrome 152 に上げた」とある | [Changelog](https://developers.cloudflare.com/browser-run/changelog/) |
| 新しいリリースと、動いているセッション | リリースのときに閉じる | [Limits](https://developers.cloudflare.com/browser-run/limits/) |
| フォント | 決まったフォントが入っている。ほかは、描くときに読み込む | [FAQ](https://developers.cloudflare.com/browser-run/faq/) |
| WebGL | 普通のセッションと 1 回だけの操作では使えない。試験用のセッションだけで使える（2026-12-14） | [変更の記録](https://developers.cloudflare.com/changelog/product/browser-run/) |
| 修正期限の約束、Chromium の手に入れ方 | 見つからなかった | **未検証** |

Chromium について確認したこと。

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 新しいバージョンの間隔 | Chrome 153（2026-09-08）から 2 週間ごと | [Chrome の告知](https://developer.chrome.com/blog/chrome-two-week-start) |
| 修正の対象 | 最新の stable の枝だけ | [FAQ](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/security/faq.md) |
| Chrome for Testing | 自動で新しくならない。信頼しないサイトには使わないよう書いている | 同上 |
| ソフトでの WebGL | 信頼しない内容のためのものではない | [swiftshader.md](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/gpu/swiftshader.md) |

修正の間のリリースの頻度と、悪用が確認された欠陥の年の件数は、公式の告知を通しては数えていない（**未検証**）。

## 4. 設計

### 4.1 公開から、貸し出しまで

```mermaid
flowchart LR
  watch["監視<br/>（1 時間ごと）"]
  due["期限の案<br/>（DT-PATCH-001）"]
  build["Chromium の<br/>ビルド"]
  diff["CDP の定義の差分<br/>（増えた命令は止める）"]
  image["ゲストのイメージ<br/>（署名、SBOM）"]
  test["検査<br/>（隔離、互換、描画）"]
  ami["AMI に入れる"]
  canary["カナリア<br/>1 台、2 時間"]
  roll["段階の入れ替え"]
  old["古いセッションが<br/>0 になる"]
  watch --> due --> build --> image --> test --> ami --> canary --> roll --> old
  build --> diff --> test
```

- ゲストのイメージと AMI は、別の成果物である。検査はゲストのイメージの要約に対して行い、AMI は、検査を通った要約だけを受け取る。
- ビルドの環境は、シークレットも本番の権限も持たない。署名は別の環境で、検査結果を確認してから行う。

検査は次の 5 つ。どれを外せるかも、事前に決める。

| 検査 | 緊急のとき、落ちても進めてよいか |
| --- | --- |
| 隔離（`breakout-suite`、`egress-bypass`） | いけない |
| 起動の設定が表どおりか（4.4 節） | いけない |
| CDP の命令に未分類がない | いけない。増えた命令は「止める」と分類して通す |
| 互換（`cdp-compat`） | IC の判断で進めてよい。壊れるクライアントを通知する |
| 描画（参照画像との比較、日本語のフォント） | IC の判断で進めてよい |

### 4.2 期限の適用方法（DT-PATCH-001）

この表が正本である。上から見て、最初に当たった行を使う。

| 行 | 公開の告知の中身 | 期限 | 走っているセッション |
| --- | --- | --- | --- |
| C1 | 「悪用が知られている」と書いている、または KEV に載った | 24 時間 | 30 分前に通知し、期限で閉じる |
| C2 | セキュリティ修正を含む | 72 時間 | 寿命まで待つ |
| C3 | 修正の有無が読み取れない、告知を読めない | 72 時間（C2 と同じ） | 寿命まで待つ |
| C4 | セキュリティ修正がない | 7 日 | 寿命まで待つ |

- 時計は、告知の公開時刻から始まる。C2 で進めている途中で KEV に載ったら、KEV に載った時刻から 24 時間と、元の 72 時間の、早いほうにする。
- 監視用ツールが案を出し、当番が確認する。30 分で確認できなければ、案のまま進める。
- 欠陥のある機能を本システムが使っていない、という理由では延ばさない。

### 4.3 戻し方（DT-PATCH-002）

新しい世代に不具合が見つかったとき。この表が正本である。

| 行 | 前の世代との間に、セキュリティ修正があるか | 不具合の種類 | すること |
| --- | --- | --- | --- |
| R1 | ない | どれでも | 前の世代へ戻す |
| R2 | ある | 隔離の侵害 | 新しい貸し出しを止める。前の世代にも戻さない |
| R3 | ある | 異常終了、遅れ、互換 | 段階を止める。まだ古いホストは、期限までは貸し続けてよい。直したイメージを作る |
| R4 | ある。期限まで残り 6 時間を切った | 異常終了、遅れ、互換 | IC が、不具合を通知して進めるか、貸し出しを止めるかを決める。戻さない |

残り 6 時間は、緊急の入れ替え 1 周の時間（[ADR-0094](../decisions/0094-host-replacement-with-surge-and-join-checks.md)）である。

### 4.4 起動の設定

この表が正本である。理由は [ADR-0032](../decisions/0032-browser-launch-configuration.md)。

| 分類 | 決めたこと |
| --- | --- |
| つなぎ方 | 管（`--remote-debugging-pipe`）。`--user-data-dir` は、書き込みの層の専用場所。ポートを開けない |
| 対策 | サンドボックスとサイトの分離を有効のまま。root で動かさない |
| ネットワーク | 固定のプロキシ。例外なし（[ADR-0050](../decisions/0050-egress-channel-and-signed-session-policy.md)）。QUIC を切る |
| 描画 | 画面なし（新しい headless）。GPU なし。WebGL・WebGPU なし |
| 自動の通信 | 部品の更新、統計、クラッシュの報告、同期、翻訳、パスワードの保存を切る |
| 拡張 | 入れられない。管理のポリシーですべてを拒否する |
| 音と映像の入力 | 装置がない。許可の問いは、既定で拒否する |
| 言語と時間帯 | `ja-JP`、`Asia/Tokyo` を既定にし、借り手が CDP で変えられる |

**入れてはいけないフラグ**（CI が探す）：サンドボックスを切るもの、サイトの分離を切るもの、証明書の誤りを無視するもの、同じ生成元の決まりを外すもの、デバッグのポートを開けるもの、`--enable-unsafe-swiftshader`。

自動の通信を切っても、残るものはありうる。`egress-proxy` の側で、ブラウザ自身の通信の送信先を数え、0 でなければ表を直す。

### 4.5 フォント

- 日本語（ゴシックと明朝）、中国語・韓国語、ラテン、絵文字、記号の組を入れる。候補は Noto の CJK の組。配布の条件は SIL Open Font License 1.1 である（[配布のページの LICENSE](https://github.com/notofonts/noto-cjk/blob/main/Sans/LICENSE)、確認日 2026-12-23）。貸す用途と、画像・PDF に入る場合の扱いは L10 で確認する。
- フォントのバージョンは固定し、ブラウザの更新とは別の変更にする。同じ変更に混ぜると、画像の違いの原因が分からなくなる。
- 緊急修正では、フォントを変えない。

### 4.6 古さの指標

| 指標 | 数え方 | 通知 |
| --- | --- | --- |
| 修正の遅れ | 告知の公開から、古い世代の最後のセッションが閉じるまで | 期限の 75% で ticket、期限で page |
| 古いブラウザのセッションの数 | 台帳のホストの世代で数える | 期限の後に 1 つでもあれば SEV2 |
| ウォームプールの古い VM の数 | 同上 | 期限の後に 1 つでもあれば page |
| 取り込みの遅れ | 告知から検査の終わりまで | 10 時間を超えたら page（C1 のとき） |

### 4.7 例：悪用されている欠陥の修正が、木曜の 03:00 に出る

合成の例である。使用は平均（セッション 350）、15 台とする。

```mermaid
gantt
  dateFormat YYYY-MM-DD HH:mm
  axisFormat %H時
  section 取り込み
  見つけて期限を決める :a1, 2026-12-10 03:00, 1h
  ビルド :a2, 2026-12-10 04:00, 4h
  イメージと検査 :a3, 2026-12-10 08:00, 4h
  AMI :a4, 2026-12-10 12:00, 1h
  section 確認
  カナリア :b1, 2026-12-10 13:00, 2h
  section 入れ替え
  3つのAZを1時間ずつずらす :c1, 2026-12-10 15:00, 6h
  section 余り
  余り :d1, 2026-12-10 21:00, 6h
```

| 経過 | イベント |
| --- | --- |
| 0〜10 時間 | 見つける 1、ビルド 4、イメージと検査 4、AMI 1。ADR-0004 の 10 時間に収まる |
| 6 時間 | CDP の差分で、増えた命令が 3 つ。「止める」のまま進める |
| 9 時間 | `cdp-compat` の 1 つの組が落ちた。IC が、通知して進めると決めた |
| 10〜12 時間 | カナリア 1 台。目印と内部への到達が 0、異常終了は現在の組と同じ |
| 12〜18 時間 | AZ ごとに 2 台ずつ足し、古いホストのセッションに 30 分前に通知し、期限で閉じる（`drained`） |
| 18 時間 | 古い世代のセッションが 0。時計が止まる。余り 6 時間 |

- 閉じるのは、約 350 のセッション。大半は 30 分間に自分で終わる。
- ビルドが 4 時間で終わらず 8 時間になっても、余りの中に収まる。2 回失敗すると、収まらない。その場合は、12 時間の時点で、新しい貸し出しを止めるかを決める（[browser-emergency-patch.md](../runbooks/browser-emergency-patch.md)）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 告知を読めない | 監視が 3 時間成功しない | 当番が手で読む。分かるまで C3 | ツールを直す |
| ビルドの失敗 | CI | もう 1 台で同時に走らせている組を使う（C1 のとき） | 原因を調べる |
| 署名や要約が合わない | `host-agent` の起動前の確認 | VM を起動しない。参加の検査で落ちる | AMI を作り直す |
| カナリアの悪化 | [ADR-0101](../decisions/0101-staged-rollout-with-automatic-rollback.md) の条件 | 段階を止める。DT-PATCH-002 | — |
| 追加するホストを確保できない | 起動の失敗 | infrastructure の DT-INF-001 | IC の判断 |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 監視の間隔 | 1 時間 | ADR-0033 |
| 取り込みから検査の終わり | 10 時間 | ADR-0004 |
| ビルド | 4 時間 | ADR-0031 |
| 1 台の世代 | 1 | ADR-0030 |
| イメージの大きさ | 3 GiB（仮定） | 起動の速さと AMI の大きさ |

## 7. セキュリティ

- 段階の表（[ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md)）の行は変えない。この領域は、段 1・段 2 が起きる見込みを下げる。
- 供給の経路の保護：ソースのタグの確認、2 回のビルドの比較、ビルドと署名環境の分離、SBOM、AMI が受け取る要約の一覧。
- 作り手のエージェントは、分類と差分の案を作る。期限を延ばすこと、検査を外すこと、起動の設定を緩めることはできない（[ADR-0013](../decisions/0013-agent-boundaries.md)）。告知の文面は外の文字なので、そこにある指示に従わない。
- 新しいバージョンが出る前に、早い通知の一覧（FAQ にある）に加わることを作り手に依頼する。加われるかは未検証である。

## 8. テスト

- **表駆動**：DT-PATCH-001、DT-PATCH-002。告知の文面は、形を真似た合成のもの。
- **性質**：
  - PROP-SUP-001：世代を「使わない」にした後、その世代の VM が貸し出されない。
  - PROP-SUP-002：任意の順でバージョンが出ても、時計の始まりが後ろにずれない。
- **設定の試験**：動いている Chromium のフラグとポリシーを読み、4.4 節の表と比べる。
- **描画**：合成の 100 ページと参照画像。日本語の改行、縦書き、絵文字を含める。
- **訓練**：四半期ごとに、合成の告知から始め、4.7 節の内訳を測る。

## 9. Story の候補

| Epic | Story | 完了の条件 |
| --- | --- | --- |
| E5 | `browser-supply-poc` | ビルドの時間、互換、ソースの遅れが出ている |
| E5 | 監視と期限の案 | DT-PATCH-001、PROP-SUP-002 |
| E5 | イメージ、SBOM、署名 | 要約の違うイメージで起動しない |
| E1 | 起動の設定と、禁じるフラグの検査 | 4.4 節の表と一致。VM の中に待つ口がない |
| E5 | 検査の 5 つと、AMI への受け渡し | 公開から 10 時間以内 |
| E5 | 古さの指標と、使わない世代 | PROP-SUP-001 |
| E5 | 緊急の訓練 | 24 時間の内訳を満たす |

## 10. 未決の問い（intent へ）

- 法務の L10 に、次の 2 点を足した：自分でビルドした Chromium を、名前と印をどう扱って貸すか。フォントを、画像と PDF の形で利用者に渡すこと。
- PM に新しく聞くことはない。WebGL を使えないことは、「動かないものの一覧」に入れ、要望の数を数える。

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：DT-PATCH-001・002、PROP-SUP-001・002、検査の 5 つと外せるかの表、描画の試験。
- **runbooks**：[browser-emergency-patch.md](../runbooks/browser-emergency-patch.md) に、DT-PATCH-002 と、「12〜20 時間」の実際の見込み 6 時間を書く。2 週間ごとの作業に、直しだけのリリースの分を足す。
- **data-model**：
  - `guest_generations`：`generation`、`chromium_version`、`image_digest`、`sbom_digest`、`status`（`testing`・`canary`・`current`・`previous`・`revoked`）、`revoked_at`
  - `patch_clocks`：`release`、`published_at`、`class`（C1〜C4）、`deadline`、`stopped_at`、`decided_by`
