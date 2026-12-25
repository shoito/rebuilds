# Roadmap: Kindle

## 進め方の原則

- **最初に walking skeleton を通す。** 自作の短い本 1 冊で、投稿 → 変換 → パッケージ → 購入の通知（模擬）→ 端末の登録とライセンス → 縦書きで 1 章を読む → 位置の同期 → 別の大きさの画面で同じ文字から開く、をエンドツーエンドで通す。
- **位置と正本の文字列を先に固定する。** `Anchor` と Book IR の契約を、E2・E5 の最初の Story で固める。後から変えると、全読者のしおりと全作品を作り直すことになる。
- **PoC を先に済ませる。** `typeset-poc`（E3 の前）、`conversion-poc`（E2 の前）、`std-page-poc`（E5 の前）、`manga-image-poc`（E10 の前）、`epaper-poc`（E11 の前）、`payout-sim-poc`（E12 の前）、`delivery-cost-poc`（E16 の前）。結果を記録するまで、その Epic の値を確定しない。
- **規則は 1 つのコードに。** 組版は `typeset-core`、位置と対応表は `book-position`、開いてよいかは `licence-policy`、読んだ量は `read-meter`、分け方は `payout-core` にだけ書く。
- **正解を実装より先に作る。** 座標の表、改訂の期待する段階、取り下げの表、`payout-ref` は、対応する実装の Story の前に QA が受け入れる。
- **法務の確認待ちの Story は、spec を承認しない。** 設計と、法務によらない Story は進めてよい（[intent.md](intent.md) の L1〜L15）。下の表で「法務：L*」と書いた Story が当たる。
- **監視を早く置く。** 監視用の本とアカウントを E6・E7 で作り、以後ずっと流し続ける。

## Epic

PM が持つ。変更の一覧はここに書かず、各変更の `spec.md` の frontmatter（`epic`）から集計する（[process.md](../../../docs/process.md) の「粒度」）。各 Epic の品質の重点と合否基準は [quality.md](quality.md) の 5 節にある。

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS・CI（TypeScript と Rust、4 つの環境）、Aurora、outbox、フラグ、監査ログ、鍵のアカウント | 未着手 |
| E2 変換とパッケージ | 入稿の検査、Book IR、暗号化したパッケージ、変換の修正の広げ方 | 未着手（前に `conversion-poc`） |
| E3 組版のエンジン | 縦書き、ルビ、禁則、縦中横、外字、ページの分割、正解の集合 | 未着手（前に `typeset-poc`） |
| E4 読むアプリ | iOS と Android の読む画面、端末の保管、オフライン、設定 | 未着手（ブラウザで読む機能は P10） |
| E5 位置 | `Anchor`、対応表、標準ページ、紙のページ | 未着手（前に `std-page-poc`） |
| E6 本棚と同期 | 本棚、続きから、いちばん先、しおり、ハイライト、メモ、書き出し | 未着手（書き出しは法務：L3） |
| E7 ライセンスと権利の保護 | 端末の登録、鍵、予約と発売、なくした端末 | 未着手（法務：L2・L11・L12。P1・P5・P8・P17・P22・P23） |
| E8 改訂と取り下げ | 改訂の配布、理由ごとの扱い、承認、復元 | 未着手（法務：L1・L11・L14。P2・P9） |
| E9 投稿と作品の管理 | 作者と出版社の画面、権利の確認、値段、試し読み、審査 | 未着手（法務：L1・L6・L7・L10・L12・L13。P7・P12・P15・P18・P19） |
| E10 漫画と固定レイアウト | 見開き、画像の組、先読み | 未着手（前に `manga-image-poc`） |
| E11 電子ペーパー | 画面の対応機能の表、再描画、電力消費 | 未着手（前に `epaper-poc`。P11・P21） |
| E12 読み放題と支払い | 会員、計測、分け方、不正、締め、明細 | 未着手（前に `payout-sim-poc`。法務：L7・L8・L9・L10。P3・P4・P14・P15・P16） |
| E13 検索と辞書 | 本の中の検索、本棚の検索、辞書 | 未着手（辞書パックは法務：L15。P20） |
| E14 読み上げとアクセシビリティ | OS の読み上げソフト、「聞く」、表示の調整 | 未着手（法務：L4・L5。P6） |
| E15 読書の記録と日本の法令 | 保管と期間、本人の操作、`legal.*`、表示 | 未着手（法務：L9・L10・L12） |
| E16 本番の準備と GA の判定 | 発売の瞬間の負荷、DR の訓練、ペンテスト、K1〜K10 | 未着手（前に `delivery-cost-poc`。GA は法務：L1・L2・L9・L11） |
| E17 オーディオブック（MVP の後） | 人の朗読、本文との位置の対応 | 未着手 |
| E18 図書館の貸し出し（MVP の後） | 貸し出しの数と期間、図書館側の画面 | 未着手 |
| E19 会社と学校（MVP の後） | まとめての購入、割り当て、教材 | 未着手 |
| E20 専用端末（MVP の後） | 機器と OS | 未着手 |
| E21 交流の機能（MVP の後） | 公開のハイライト、読書会 | 未着手 |

E1〜E16 が MVP（S1）。領域の文書の「Story の候補」は、この番号で書く。

### Epic の依存

E1 はすべての Epic の前にある（図では省く）。矢印は「この Epic の主な Story が出ると、次の Epic の主な Story を始められる」を示す。

```mermaid
flowchart LR
    E2["E2 変換とパッケージ"]
    E3["E3 組版"]
    E4["E4 読むアプリ"]
    E5["E5 位置"]
    E6["E6 本棚と同期"]
    E7["E7 ライセンス"]
    E8["E8 改訂と取り下げ"]
    E9["E9 投稿と作品"]
    E10["E10 漫画"]
    E11["E11 電子ペーパー"]
    E12["E12 読み放題"]
    E13["E13 検索と辞書"]
    E14["E14 読み上げ"]
    E15["E15 記録と法令"]
    E16["E16 本番の準備"]

    E2 --> E3
    E2 --> E5
    E2 --> E9
    E3 --> E4
    E5 --> E4
    E4 --> E6
    E4 --> E10
    E4 --> E11
    E4 --> E13
    E4 --> E14
    E2 --> E7
    E7 --> E8
    E5 --> E8
    E6 --> E12
    E7 --> E12
    E12 --> E15
    E8 --> E16
    E15 --> E16
```

- 図では、E9・E10・E11・E13・E14 から E16 への線を省いた。どれも GA の前に終える。
- E2 の Book IR と E5 の `Anchor` は、互いに相手を前提にする。最初の Story は 2 つを合わせて 1 つの契約として書く。

## Story

各 Story は、着手するときに `changes/YYMMDD-<slug>/` として起票する。順序は Epic の中での目安で、依存があるものを先に置いた。中身は、領域の文書の「Story の候補」の節にある。

### E1 基盤

| Story | 内容 |
| --- | --- |
| `dev-repo-bootstrap` | 開発リポジトリ、`changes/`・`specs/`、CODEOWNERS（正解、`payout-core`、`licence-policy` は QA とテックリード） |
| `aws-accounts-and-network` | 本番・検証・鍵・変換・監視・監査ログの複製のアカウントと、経路の表（ADR-0071）、東京 3 AZ と大阪のネットワーク |
| `aurora-three-clusters` | `rights`・`reading`・`metering` と大阪の複製、`reader_shard` の列（ADR-0074） |
| `operator-access-and-audit` | DT-OPS の枠、案件に結んだ権限、監査ログの複製とチェーン（ADR-0072） |
| `telemetry-types-and-gate` | 6 つの計測の型、受け口、CDN のログの項目（ADR-0078） |
| `watch-account-and-heartbeats` | 監視用アカウントとハートビート、「確認できていない」の扱い（ADR-0079） |
| `core-crates-on-four-targets` | 空のコアを iOS・Android・WebAssembly・端末 C の CPU で動かす CI |
| `ci-pipeline-baseline` | 依存関係の一覧、正解とエンジンの同時の変更の検出、テストの緩和の検出 |
| `flags-and-legal-config` | AppConfig、`legal.*` の一覧と、本番で無効の既定 |

### E2 変換とパッケージ

| Story | 内容 |
| --- | --- |
| `conversion-poc` | 実際の EPUB と DOCX の警告と停止の割合 |
| `book-ir-and-anchor-contract` | Book IR、正本の文字列、段落の ID、`Anchor` の契約（ADR-0002、ADR-0005） |
| `source-text-ledger` | 変換と別の文字の取り出しと、照合の帳簿（ADR-0024） |
| `convert-sandbox` | ネットワークのないサンドボックス、上限、ウイルスの検査 |
| `epub-reflow-conversion` | EPUB 3 のリフロー、文字の照合 |
| `docx-conversion` | DOCX の見出し・ルビ・縦中横・画像 |
| `intake-checks` | DT-INTAKE と DT-CHECK、作者へ返す形 |
| `image-bundle-conversion` | 画像のまとまり、名前の順の確認 |
| `words-analysis` | 語の解析、解析器と辞書のバージョンの固定（ADR-0063） |
| `package-and-encryption` | 部分の分け方、マニフェストの形式、差分 |
| `package-sealer` | 部分鍵、暗号化、マニフェストの署名（ADR-0026） |
| `converter-rollout` | サンプルの比較、人の承認、全作品への展開 |
| `rebuild-pipeline` | サンプルの選び方、速さの調整、差し戻し（ADR-0027） |
| `publish-after-osaka-copy` | 部分と鍵が大阪にそろってから公開する（ADR-0076） |

### E3 組版のエンジン

| Story | 内容 |
| --- | --- |
| `typeset-poc` | 基準端末での速さ |
| `golden-set` | 座標の正解セットと、差の画面（QA） |
| `line-breaking-and-justification` | 禁則と行の調整 |
| `vertical-and-tatechuyoko` | 縦書き、文字の向き、縦中横 |
| `ruby-layout` | 3 種類のルビ |
| `pagination-and-first-page` | ページの分割、仮の 1 枚、改ページ位置のキャッシュ |
| `gaiji-and-fonts` | 外字、書体の組の同梱（ADR-0021） |
| `page-mask-rendering` | 文字の濃さの面 |

### E4 読むアプリ

| Story | 内容 |
| --- | --- |
| `reader-session-core` | 読む画面の状態と、位置を更新する条件（ADR-0030） |
| `reader-screen-ios`・`reader-screen-android` | 読む画面、めくり、選択 |
| `device-store` | 暗号化した本、位置、メモの保管。古いバージョンからの移行 |
| `reading-settings` | 大きさ、余白、書体、色、縦と横 |
| `partial-download` | 最初の章だけで開く、すべてを持っておく |
| `build-pickup` | 変換し直した部分の受け取りと入れ替え（ADR-0027） |
| `storage-management` | 空きの通知、端末から外す |
| `old-app-support` | 古いアプリの受け方、更新の試験（ADR-0031） |
| `staged-rollout-gates` | DT-STAGE、DT-REL、店の配布の自動停止（ADR-0081） |

### E5 位置

| Story | 内容 |
| --- | --- |
| `std-page-poc` | 標準ページの重み |
| `anchor-core` | `Anchor` の計算、設定変更で動かない性質 |
| `revision-map` | 段落の引き継ぎ、対応表、4 つの段階 |
| `direct-revision-maps` | 読者が残る過去の内容のそれぞれから、最新への表（ADR-0016） |
| `revision-corpus` | 改訂のテストセットと、期待する段（QA） |
| `std-page-boundaries` | 重み、境目の一覧、改訂の後の引き継ぎ（ADR-0017） |
| `page-numbers` | 紙のページ、標準ページ、章の残り |

### E6 本棚と同期

| Story | 内容 |
| --- | --- |
| `sync-sim` | 決定的な模擬（QA） |
| `per-reader-sequence` | `change_seq`、差分と取り直し（ADR-0040） |
| `library` | 買った本の一覧、並べ替え、隠す |
| `reading-position-sync` | 最後、いちばん先、読み返しの回（ADR-0004） |
| `highlights-and-notes` | しおり、ハイライト、メモ、ぶつかり |
| `reread-rounds` | 読み返しの回、読み直しの問い（ADR-0039） |
| `annotation-reconciliation` | 件数とハッシュの照合 |
| `sync-canary-two-devices` | 監視の 2 台の、10 分ごとの読み書き |
| `annotation-export` | 書き出し、コピー、共有（法務：L3） |

### E7 ライセンスと権利の保護

| Story | 内容 |
| --- | --- |
| `reader-sign-in` | 読者のアカウント、パスキー、電子ペーパーのコード。`device-registration` より前 |
| `device-registration` | 端末の鍵、台数、外す（P1） |
| `licence-issuance` | ライセンスの形式、署名、ラップ済みの鍵（法務：L2） |
| `entitlement-from-purchase` | 購入の成立と取り消しの通知を受ける。毎日の照合 |
| `licence-open-policy` | DT-LICOPEN、進むだけの時刻、サーバーなしの試験（ADR-0047） |
| `signed-stop-notices` | 署名した `stop`、番号の大小、偽の応答試験（ADR-0045） |
| `licence-key-rotation` | 署名鍵と、本の鍵の世代 |
| `key-usage-reconciliation` | DT-KEYUSE |
| `preorder-and-release-time` | 事前の配布、発売時刻 |
| `release-prescale-and-admission` | 23:30 の台数の変更、DT-ADM、KMS の上限の申請（ADR-0075） |
| `midnight-canary-book` | 0 時に発売する監視用の本 |
| `unprotected-download` | 「保護なし」の本の、ファイルの受け取り（P17） |
| `lost-device` | なくした端末、次の接続での消去 |
| `reader-recovery` | 回復の強さ、72 時間の待ち、争い、仮の枠（法務：L12。P22） |
| `account-closing` | 退会。7 日の待ち、通知し、取り消し、`reader.closed`（法務：L9）。`reader-recovery` の後 |
| `sign-out-and-shared-device` | サインアウトで消す、未送信のメモ、別の読者（P23）。E6 の同期の後 |
| `service-end-plan` | サービスの終わりの約束と手順（法務：L11。P8） |

### E8 改訂と取り下げ

| Story | 内容 |
| --- | --- |
| `revision-kind` | 差の計測、DT-REVKIND（ADR-0049） |
| `revision-delivery` | 訂正と変更の配布、変わった所の一覧（P2） |
| `revision-staged-rollout` | 段階的な配布、`lost` での自動停止 |
| `daily-revision-canary` | 毎日改訂する監視用の本 |
| `purchased-revision-choice` | 買った時の内容を読み続ける |
| `withdrawal-states` | W1〜W7 の表、読者への表示方法（法務：L1・L14） |
| `withdrawal-guards` | DT-WDGUARD：承認、24 時間の待ち、上限、W6 の遮断、復元（ADR-0051） |
| `withdrawal-notices` | 読者への通知、返金の依頼（P9） |
| `withdrawal-drill` | 誤った取り下げの訓練と、復元の時間の計測 |
| `rights-claims` | 申し立ての受け付け（法務：L14） |

### E9 投稿と作品の管理

| Story | 内容 |
| --- | --- |
| `author-accounts` | 作者と出版社のアカウント、支払い先 |
| `author-step-up-and-holds` | DT-ATO：重い操作の再認証と待ち（ADR-0073） |
| `rights-declaration` | 権利の申告と確認（法務：L1） |
| `submission-and-preview` | 入稿、警告、プレビュー |
| `listing-snapshots` | 提出のコピー、公開の参照先、DT-PUB（ADR-0052） |
| `text-fingerprint` | 本文の重なりの印 |
| `accessibility-labels` | 読み上げに使えるかの表示 |
| `pricing-and-sale-page` | 値段、税の表示、商品の画面（法務：L6・L7・L10・L12） |
| `preorder-lock` | 72 時間前の確定、延期（E7 の `preorder-and-release-time` と合わせる） |
| `samples` | 試し読みの範囲とパッケージ（P12） |
| `review-queue` | 公開前の審査、年齢区分（法務：L13。P7・P19） |
| `publisher-bulk-intake` | 出版社のまとめての入稿 |
| `store-search` | 売り場の検索の最小構成（P18） |

### E10 漫画と固定レイアウト

| Story | 内容 |
| --- | --- |
| `manga-image-poc` | ピクセル・形・大きさ |
| `fixed-layout-ir` | ページの印、Book IR での形 |
| `spread-groups` | 印の案、DT-SPREAD、プレビューでの確認（ADR-0033） |
| `image-variants` | 4 つの画像の組、圧縮の設定 |
| `bundled-avif-decoder` | 復号の部品の同梱、ファジング、更新の手順（ADR-0034） |
| `manga-reader` | 見開きの表示、向きの切り替え |
| `manga-prefetch` | 取る順、回線のシミュレーター（ADR-0035） |
| `manga-zoom` | 拡大と、代わりの操作 |
| `manga-transcripts` | 作者の書き起こしを受けて読む |

### E11 電子ペーパー

| Story | 内容 |
| --- | --- |
| `epaper-poc` | 再描画の時間、残像、電力消費、機種の候補 |
| `refresh-plan` | DT-REFRESH と、跡の点の計算（ADR-0037。P21） |
| `display-caps-distribution` | 対応機能の表の署名と配布、載っていない端末（ADR-0036） |
| `epaper-reader` | 動きのない画面、事前の組み |
| `epaper-tones` | 16 階調、模様、漫画の階調 |
| `epaper-power` | 起きる理由の制限 |
| `device-lab` | 実機の台、監視の 4 台 |
| `device-admission` | DT-DEVICE、機種の状態（ADR-0038。P11） |
| `epaper-direct-update` | 店を持たない機種の更新 |

### E12 読み放題と支払い

| Story | 内容 |
| --- | --- |
| `payout-sim-poc` | 分け方と係数の比較（P3・P4） |
| `payout-ref` | 独立の実装（QA） |
| `subscription-membership` | 会員の状態、30 日の期限（法務：L10） |
| `read-meter` | 端末での計測、まとめての送信（法務：L9） |
| `reading-ledger` | 仮の集計、生涯に 1 回の印 |
| `payout-core` | 分け方、丸め、共通の分 |
| `reading-fraud-rules` | 規則、保留、異議 |
| `ebook-royalties` | 売れた本の取り分の率の表（法務：L7。P15） |
| `monthly-close` | 締め、承認、台帳への書き込み（法務：L7・L8） |
| `author-statements` | 明細、異議、持ち越し（法務：L7・L8） |

### E13 検索と辞書

| Story | 内容 |
| --- | --- |
| `search-normalisation` | DT-NORM、元の番号への逆変換 |
| `in-book-search` | 端末内の走査、結果の一覧（ADR-0062） |
| `library-search` | 本棚の検索 |
| `dict-pack` | パックの形式、作り直し、更新、出典の画面（法務：L15） |
| `dictionary-lookup` | DT-DICT、候補の一覧、オフライン |
| `kokugo-dictionary` | 国語辞典のパック（P20） |

### E14 読み上げとアクセシビリティ

| Story | 内容 |
| --- | --- |
| `screen-reader-path` | OS の読み上げソフトへ全文を渡す |
| `speech-spans` | 読みの一覧と、正本の文字の範囲の対応（ADR-0065） |
| `listen-mode` | アプリの「聞く」、読みの決め方（法務：L4。P6） |
| `display-adjustments` | 行間、字間、色、拡大 |
| `accessible-text-provision` | 購入者への電子データの提供（法務：L5） |

### E15 読書の記録と日本の法令

| Story | 内容 |
| --- | --- |
| `legal-catalogue` | `legal.*` の一覧と、値がないときの振る舞い（ADR-0070）。E9 と E12 の前に置く |
| `history-stores-and-retention` | 目的ごとの保管と期間（法務：L9） |
| `my-reading-data` | 見る、書き出す、消す、隠す |
| `author-stats-threshold` | 20 人の下限 |
| `consumer-law-notices` | 購入と入会の画面表示（法務：L2・L9・L10・L11） |
| `reader-recovery-survey` | 回復の数、弱い回復の割合、枠が満杯の人の割合を測る |
| `minor-purchase` | 未成年者の購入（法務：L12・L13） |
| `authority-requests` | 当局の照会（法務：L9） |

### E16 本番の準備と GA の判定

| Story | 内容 |
| --- | --- |
| `delivery-cost-poc` | 配信の単価と、事前に配る割合 |
| `midnight-release-load-test` | 発売の瞬間 |
| `dr-drill` | 大阪への切り替え |
| `sync-failover-drill` | 切り替え後の、位置とメモの埋め直し |
| `external-pentest` | 鍵、投稿、作者のアカウント |
| `runbooks-e16` | 計画の手順の作成と訓練 |
| `ga-decision` | K1〜K10 の判定（法務：L1・L2・L9・L11） |

## エージェントに任せないこと

どれも、間違えたときに気づきにくいか、戻せないか、人の責任で決めるべきものである。仕組みの詳細は [ADR-0013](decisions/0013-agent-boundaries.md) にある。

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 買った人の利用を止める操作 | 読者の本が開けなくなる | API がエージェントの資格情報を受けない。24 時間の待ち、人数の上限 |
| 組版の正解、対応の期待する段階の更新 | 退行を正解にしてしまう | QA の承認。エンジンの変更と同じ PR なら CI が止める |
| 支払いの式・係数・締め | 全作者の収入 | PM・Dev・QA の承認、`payout-ref` との全件の比較 |
| 標準ページの重み | 支払いと進み具合が動く | 重みにバージョンを付け、公開済みの本は前のまま |
| 鍵の操作 | 漏れると、本を作り直す | KMS の権限に入れない |
| `Anchor`・Book IR・ライセンスの契約の変更 | 全端末・全作品に及び、古いアプリが残る | テックリードと QA の承認、古い 3 つのバージョンとの互換性テスト |
| 変換結果の全作品への展開 | 10 万作品の文が抜けうる | サンプルの差を人が見る |
| 投稿の審査の結論、作者の停止 | 表現と収入 | 根拠の候補だけを出す |
| 個人の読書の記録の参照 | 個人の内側の情報 | 本番の資格情報を持たない |
| 法務の判断（L1〜L15）と PM の判断（P1〜P23） | 解釈と範囲は人が決める | 確認待ちの spec を承認しない |
| PoC の結果の解釈 | 数字の採否は判断である | Dev・QA・PM がレビューして記録する |

## 後回しにしたもの

MVP の後に検討する。E17〜E21 に入れなかったもの。着手するときに `intent.md` から起票する。

- **ブラウザで読む機能**（P10。[ADR-0032](decisions/0032-no-browser-reading-in-s1.md)）。
- **PDF の入稿**（[ADR-0005](decisions/0005-book-package-and-conversion.md)）。
- **漫画のコマごとの表示、文字の書き起こしの自動の下書き**（[ADR-0009](decisions/0009-fixed-layout-and-manga.md)）。
- **複雑な表と数式の組版**（[ADR-0003](decisions/0003-typesetting-engine.md)）。
- **おすすめの並び**（[ADR-0012](decisions/0012-reading-history-privacy.md)。読書の記録を使う目的が増える）。
- **サーバーで作る自然な声**（[ADR-0011](decisions/0011-speech-and-accessibility.md)）。
- **家族での本の共有、贈り物**（ライセンスの単位が変わる。L2・L11）。
- **成人向けの区分**（P7、L13）。
