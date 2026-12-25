# Architecture: Kindle

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。工程ごとに直したことと、データモデルに渡す項目は [design-log.md](design-log.md) にある。データモデルの正本は `data-model.md`、品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材の答えは 1 行で書ける。**場所を画面ではなく本文の文字で覚え、画面はその文字から毎回組み直す**（[ADR-0002](../decisions/0002-position-model.md)、[ADR-0003](../decisions/0003-typesetting-engine.md)）。本を読む仕事は端末がする。サーバーは、本を配り、端末の間をつなぎ、権利とお金を記録する。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部システムの関係。中身の部品は 1.2 節に描く。

```mermaid
flowchart TB
    reader["読者<br/>スマートフォン・タブレット・電子ペーパー"]
    author["個人の作者"]
    pub["出版社"]
    claim["権利を主張する人"]
    ops["本システムの運用者<br/>Ops・権利担当・サポート"]
    sys["本システム<br/>配る・つなぐ・権利を記録する"]
    pay["購入と決済の仕組み<br/>ほかの題材の設計を引き継ぐ"]
    bank["振り込みの事業者"]
    os["端末の OS<br/>鍵の保管、読み上げの声"]

    reader --> sys
    author -->|"投稿"| sys
    pub -->|"入稿"| sys
    claim -->|"申し立て"| sys
    ops --> sys
    pay -->|"購入の成立・取り消し"| sys
    sys -->|"支払いの指図"| bank
    reader --- os
```

### 1.2 コンテナ

主要なコンテナと、その間の呼び出し。

```mermaid
flowchart TB
    subgraph dev["読者の端末"]
        app["reader-app<br/>画面（Swift・Kotlin）"]
        core["読む核（Rust）<br/>reader-session、typeset-core、<br/>book-position、book-package、<br/>licence-policy、read-meter"]
        local[("端末の保管<br/>暗号化した本、位置、メモ")]
    end

    portal["author-portal<br/>投稿・プレビュー・売上"]

    subgraph srv["サーバー（AWS 東京、DR は大阪）"]
        api["reader-api<br/>本棚、同期、辞書の配布"]
        lic["licence-service<br/>端末の登録、ライセンス"]
        cat["catalog-service<br/>作品、設定、改訂、取り下げ"]
        meter["reading-ledger<br/>読んだ量、月の締め"]
        s3[("S3<br/>入稿の元、パッケージ")]
        rdb[("Aurora rights<br/>作品、権利、端末")]
        sdb[("Aurora reading<br/>位置、メモ、本棚のコピー")]
        mdb[("Aurora metering<br/>読んだ量、印")]
    end

    subgraph cv["変換の専用アカウント"]
        conv["book-convert<br/>ネットワークのないサンドボックス（Rust）"]
        seal["package-sealer<br/>暗号化とマニフェストの署名"]
    end

    cdn["CDN"]
    kms["鍵の専用アカウント<br/>KMS"]

    app --> core
    core --> local
    app --> api
    app --> lic
    app -->|"暗号化した部分"| cdn
    cdn --> s3
    portal --> cat
    cat --> conv
    conv -->|"平文の部分"| seal
    seal --> s3
    seal --> kms
    lic --> kms
    api --> meter
    lic --> rdb
    cat --> rdb
    api --> sdb
    meter --> mdb
```

Aurora は目的ごとに 3 つのクラスタに分ける（[ADR-0074](../decisions/0074-aurora-clusters-by-purpose.md)）。クラスタをまたぐ知らせ（本棚のコピーなど）は outbox と SQS で送る。ほかに、監視（`watch`）、監査ログの複製（`log-archive`）、セキュリティ（`security`）のアカウントを分ける。図では省いた（[ADR-0071](../decisions/0071-accounts-and-one-way-paths.md)）。

| コンテナ | 責務 |
| --- | --- |
| `reader-app` | 本棚、読む画面、選択、メモ、設定。画面だけを持ち、規則はコアに置く |
| 読む核 | 読む画面の状態（`reader-session`）、組版（`typeset-core`）、位置と対応表（`book-position`）、開いてよいかの判定（`licence-policy`）、読んだ量（`read-meter`）、パッケージの読み取り（`book-package`）。I/O と時計を持たない |
| 端末の保管 | 暗号化した本、ライセンス、位置、メモ、改ページ位置のキャッシュ。オフラインで読むための正本 |
| `reader-api` | 本棚、位置とメモの同期、読んだ量の受け取り、辞書の配布 |
| `account-service` | 読者のアカウント、サインイン、回復、待ちの印（[ADR-0082](../decisions/0082-reader-sign-in-and-staged-recovery.md)）。本の鍵に届かない |
| `licence-service` | 端末の登録、ライセンスの発行と署名、発売時刻の判定（[ADR-0006](../decisions/0006-licence-and-rights-protection.md)） |
| `catalog-service` | 作品と版、値段と設定、試し読み、改訂、取り下げの状態（[ADR-0007](../decisions/0007-revision-and-withdrawal.md)） |
| `book-convert` | 入稿の検査、Book IR への変換、画像の組、対応表。ネットワークのないサンドボックスで動き、鍵を持たない（[ADR-0005](../decisions/0005-book-package-and-conversion.md)、[ADR-0025](../decisions/0025-conversion-sandbox-and-sealer.md)） |
| `package-sealer` | 部分鍵を作り、部分を暗号化し、マニフェストに署名する。入稿のファイルを開かない（[ADR-0026](../decisions/0026-package-parts-manifest-and-part-keys.md)） |
| `reading-ledger` | 読んだ量の仮の集計、不正の印、月の締め、作者への支払いの根拠（[ADR-0008](../decisions/0008-subscription-reading-and-payout.md)） |
| `author-portal` | 投稿、警告の表示、プレビュー（WebAssembly の `typeset-core`）、売上と読まれた量 |
| CDN と S3 | 暗号化した部分を配る。鍵は配らない |

原則は 5 つ。

- **場所は文字で持つ。** しおり、同期、検索、読み上げ、支払いは、同じ `Anchor` を使う。画面のページの番号を保存しない（ADR-0002）。
- **読むことはサーバーに頼らない。** 買った本は、サーバーが止まっても開ける（ADR-0006）。
- **同じ入力から同じ行。** 組版の結果は `layout_key` だけで決まる。端末の OS と CPU で変えない（ADR-0003）。
- **読者のものを何も知らせずに消さない。** 本・メモ・位置を止める・変えるときは、理由を表示し、戻せる形にする（ADR-0004、ADR-0007）。
- **読書の記録は目的の外へ出さない。** 同期・支払いで保管を分け、作者には合計だけを渡す（[ADR-0012](../decisions/0012-reading-history-privacy.md)）。

### 1.3 主要な流れ

**A. 電車のスマートフォンから、家の電子ペーパーの端末へ**

スマートフォンで、縦書き・文字の大きさ「中」で `pos` 48,210 まで読んだ。家の端末は文字が大きく、1 画面の字の数が違う。

```mermaid
sequenceDiagram
    participant P as スマートフォン
    participant A as reader-api
    participant E as 電子ペーパーの端末
    participant K as 端末のコア

    P->>P: ページをめくる。先頭の文字は pos 48,210
    P->>A: 位置（Anchor、read、端末の通し番号、何秒前か）
    A->>A: 時刻を直し、resume と furthest を計算する
    E->>A: 本を開く。変更の続きの番号を送る
    A-->>E: resume は pos 48,210（スマートフォン）
    E->>E: 未送信の read がないので、何も知らせずに移る
    E->>K: Anchor と画面の設定を渡す
    K->>K: 章の改ページ位置のキャッシュを引く。なければ仮の 1 枚を組む
    K-->>E: 48,210 を含むページと、その行の座標
    E->>E: 行に短い印を出し「戻る」を 10 秒出す
```

1. 家の端末の 1 画面は、スマートフォンの画面と切れ目が違う。同じなのは「48,210 の文字が見えること」である。
2. 家の端末で文字の大きさを変えても、位置は 48,210 のまま動かない。次にめくったときに初めて変わる。
3. 家の端末がオフラインで読んでいたら、何も知らせずに移らずに聞く（[ADR-0004](../decisions/0004-reading-state-sync.md) の表）。

**B. 人気の漫画が 0 時に発売される**

```mermaid
sequenceDiagram
    participant R as 端末
    participant C as CDN
    participant L as licence-service
    participant K as KMS

    Note over R,C: 発売の前日
    R->>C: 予約した本の暗号化した部分を取る
    C-->>R: 約 80 MB（鍵はない）
    Note over R,L: 0 時 0 分
    R->>L: ライセンスを求める（端末の証明、本）
    L->>L: 権利・端末・発売時刻を確認する（サーバーの時計）
    L->>K: 本のラップ済みの鍵を開く（1 回だけ。短い間メモリに持つ）
    L-->>R: 端末の公開鍵でラップした鍵と、署名したライセンス
    R->>R: 開く（追加の通信なし）
```

1. 端末は 0 時からの 60 秒以内に、ばらした時刻に求める。開くのを待っている読者は、画面を開いた時にすぐ求める。混んでいる間は、裏で求める端末にだけ 30〜180 秒後を指定する（[ADR-0075](../decisions/0075-release-surge-prescale-and-admission.md) の DT-ADM）。
2. 事前に受け取っていない端末は、最初の章だけを取って開く。
3. 発売前に求めた端末には、鍵を渡さず、発売時刻と待つ秒数だけを返す。

**C. 作者が、第 3 章の誤字を直す**

```mermaid
sequenceDiagram
    participant W as 作者
    participant C as catalog-service
    participant V as book-convert
    participant R as 読者の端末

    W->>C: 直した EPUB を出す（申告は「訂正」）
    C->>V: 変換の仕事
    V->>V: 検査、Book IR、前の内容との差
    V->>V: 段落の ID を引き継ぎ、対応表を作る
    V-->>C: 差 12 文字、lost 0 件、警告 0 件
    C-->>W: プレビューと、変わった所の一覧
    W->>C: 公開する
    C-->>R: 新しい content_rev の通知
    R->>R: 本を閉じたら、変わった章と対応表だけを取る
    R->>R: しおりとハイライトを対応表で移す
```

1. 差が大きければ、申告が「訂正」でも「変更」として扱い、読者に選んでもらう（[ADR-0007](../decisions/0007-revision-and-withdrawal.md)）。
2. 対応表はサーバーで 1 回だけ作る。全端末が同じ結果になる。

### 1.4 本家の仕様（確認したこと）

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 入稿の形 | DOC・DOCX、KPF、EPUB、HTML、RTF、TXT、PDF（9 言語。日本語はない） | [対応する形](https://kdp.amazon.com/en_US/help/topic/G200634390) |
| 組版の機能 | リフローの本で、語の間、字の詰め、文字の大きさに応じた割り付けなど。日本語は対象の言語にある。すべてを受け取る前に読み始められる | [Enhanced Typesetting](https://kdp.amazon.com/en_US/help/topic/G202087570) |
| 紙のページの番号 | 作者が EPUB に印を付け、最も近い紙の版の ISBN を書く | [Text Guidelines](https://kdp.amazon.com/en_US/help/topic/GH4DRT75GWWAGBTU) |
| 改訂の配布 | 大きな誤りの修正を購入者へ自動で届ける。位置・ハイライト・しおり・メモを保つ。読者は自動更新を切れる | [更新の知らせ](https://kdp.amazon.com/en_US/help/topic/G200966010) |
| 新しい版 | ページ数が 10% を超えて変わる修正は、新しい版として出す | [原稿の更新](https://kdp.amazon.com/en_US/help/topic/G202176900) |
| 権利の保護 | 作者が本ごとに選び、後で変えられる。2026-01-20 から、保護なしの本は買った人が EPUB・PDF を受け取れる。後で保護を付けると、前に買った人も受け取れなくなる（受け取り済みのファイルはそのまま） | [DRM](https://kdp.amazon.com/en_US/help/topic/GDDXGH9VR22ACM8U) |
| 使える端末数 | 本ごとに決まった数まで。規約のページに数は書かれていない（数は**未検証**） | [規約のコピー](https://digprjsurvey.amazon.com/csad/help/node/201014950) |
| 購入の性質 | 販売ではなく許諾と書く | 同上 |
| 読み放題の数え方 | 標準化したページ。会員が初めて読んだページだけ。画像も数える。1 作品・1 会員で 3,000 ページまで。借りるたびに 3,000 ページまで数えるとも書かれ、2 つのページの関係ははっきりしない | [KENP](https://kdp.amazon.com/en_US/help/topic/G5HHMLVVEW48MQYW)、初めてだけは [Royalties in Kindle+](https://kdp.amazon.com/en_US/help/topic/G201541130) |
| 読み放題の貸し出し | 一度に 20 冊まで。返す期限はない。名前は Kindle Unlimited から Kindle+ に変わった | [案内](https://www.aboutamazon.com/news/devices/what-is-kindle-unlimited) |
| 読み放題の支払い | 月ごとの基金を、全体に占める割合で分ける。翌月 15 日ごろに確定。支払いは月の終わりから約 60 日後（[支払いの時期](https://kdp.amazon.com/en_US/help/topic/GK2MKZUL6U3SFBPZ)）。読むことへの見返りを約束する宣伝を禁じる | [Royalties in Kindle+](https://kdp.amazon.com/en_US/help/topic/G201541130) |
| 固定レイアウト | 左右の印を対にする。既定で 2,880 × 1,800 のピクセルを勧める | [固定レイアウト](https://kdp.amazon.co.jp/ja_JP/help/topic/G9GSTY4LTRT39D4Z) |
| 予約 | 2026-09-02 以降に作る予約は 18 か月先まで。規約の本文は 365 日のまま | [Pre-order](https://kdp.amazon.com/en_US/help/topic/G201499380) |
| 試し読み | 電子の本は 10%。割合は変えられない | [Reading sample](https://kdp.amazon.com/en_US/help/topic/G200644250) |
| 作者の取り下げ | これから先の販売だけに効く。前に買った人には響かず、再ダウンロードも続く | [KDP の規約](https://kdp.amazon.com/terms-and-conditions) 5.1.4 項・5.5 項 |
| 遠隔の削除 | 2009 年に、権利のない本を端末から消し、和解で一方的な削除をしないと約束した（報道による二次資料） | [phys.org](https://phys.org/news/2009-10-amazon-deleted-orwell.html) |
| 同期 | 最後に読んだページ、しおり、ハイライト、メモ。「いちばん先」と「最後」の使い分けは確認できなかった（**未検証**） | [同期の案内](https://www.amazon.com/gp/help/customer/display.html?nodeId=GDCAMDFMC2LZP6BR)（要約だけ） |
| 位置の内部の形、組版の作り、暗号の方式 | 公式資料で確認していない | **未検証** |

いずれも 2026-12-23 に確認。この設計は振る舞いを参考にするが、本家の形式・ツール・コードは使わない。

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由・根拠 |
| --- | --- | --- | --- |
| 読み放題の分け方 | 全体で 1 つの基金 | 会員ごとの会費を、その人が読んだ量で分ける（P3） | 不正の利得に上限ができる（[ADR-0008](../decisions/0008-subscription-reading-and-payout.md)） |
| 1 作品の上限 | 3,000 ページ | 置かない | 会員ごとの分け方では、会員ごとの枠が上限になる（[ADR-0059](../decisions/0059-common-share-and-unfunded-reading.md)） |
| 読み返しの位置 | **未検証** | 「最後」と「いちばん先」を分け、自動で移るのは「最後」だけ | 読み返しで終わりへ飛ばない（[ADR-0004](../decisions/0004-reading-state-sync.md)） |
| 改訂 | 修正は自動 | 訂正は自動、変更は読者が選ぶ。買った時の内容も選べる | 買ったものが何も知らせずに変わらない（[ADR-0007](../decisions/0007-revision-and-withdrawal.md)） |
| 端末数 | 本ごと | アカウントの登録の台数だけ | 読者に数を 1 つだけ説明する（[ADR-0006](../decisions/0006-licence-and-rights-protection.md)） |
| PDF の入稿 | 9 言語で受ける | 受けない | 文字の順とルビを確かに取り出せない（[ADR-0005](../decisions/0005-book-package-and-conversion.md)） |
| 標準ページ | 標準の書式で組んで数える | 文字の重みで数える | 組版のエンジンを直しても数が動かない（[ADR-0017](../decisions/0017-standard-page-boundaries-and-carry-over.md)） |
| 振り込みの日 | 月の終わりから約 60 日後 | 翌月 25 日（確定の 10 日後） | 早く支払う。日は L8 の結論で変わりうる（[subscription-and-payouts.md](subscription-and-payouts.md)） |
| 専売 | 作者の読み放題への参加に専売を求める | 求めない（P14） | 同上 |
| 保護なしの本に後で保護を付ける | 前に買った人も、ファイルを受け取れなくなる | 前に買った人の受け取りは続ける | 買った時の条件を後から変えない（[licensing-and-protection.md](licensing-and-protection.md)、P17） |
| 予約 | 18 か月先まで | 180 日先まで | 長い予約は、値段と発売日の変更が増える（[publisher-portal-and-catalog.md](publisher-portal-and-catalog.md)） |
| 試し読みの量 | 10%。変えられない | 10%。作者が 5〜20% で選べる（P12） | [ADR-0055](../decisions/0055-sample-package-boundary.md) |
| 同期を切った間のメモ | 入れ直したときに失われることがある。書き出しができない | 端末に残し、入れ直すと送る。切っていても書き出せる | 読者のものを何も知らせずに消さない（[library-and-sync.md](library-and-sync.md)） |
| 相手のいない見開きのページ | 中央に置く | 印の付いた側に置き、反対側を空ける | 紙の本の並びと合わせる（[ADR-0033](../decisions/0033-spread-groups-computed-at-conversion.md)） |
| 名前 | 本家の名前を含む | `<brand>` | リポジトリ共通の ADR-0006 |

## 2. 規模の段階

| 段階 | 読者（月） | 作品 | ダウンロード | 発売の瞬間（0 時からの 1 分） | 位置の更新（最大） | 数える標準ページ（読み放題） | 変換の仕事 | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 50 万（日に 20 万） | 10 万（文字 6 万、漫画 4 万） | 月 200 万件、106 TB | 5 万ライセンス（平均 833 件/秒、最大 1,500 件/秒） | 800 件/秒 | 600 万/日 | 500 件/日 | 東京の 1 リージョン・3 AZ。大阪にコピー |
| S2 | 500 万 | 100 万 | 月 2,000 万件、1.1 PB | 30 万ライセンス（最大 1 万件/秒） | 8,000 件/秒 | 6,000 万/日 | 3,000 件/日 | 同期と計測の表を読者で分割。CDN を 2 つに |
| S3 | 3,000 万 | 500 万 | 月 1.2 億件、6.4 PB | 100 万ライセンス（最大 4 万件/秒） | 4.8 万件/秒 | 3.6 億/日 | 1 万件/日 | 読者のセル。国外の市場 |

どれも本システムの想定で、本家の値ではない。確認する PoC を右に書く。

| 想定 | 計算 | 確認するもの |
| --- | --- | --- |
| ダウンロード | 1 人が月 3 冊を手に入れ、1.33 台で受ける。50 万 × 3 × 1.33 ≒ 200 万件 | `delivery-cost-poc` |
| 1 冊の大きさ | 漫画 80 MB、文字の本 3 MB。件数の 65% が漫画で、平均 約 53 MB | `manga-image-poc` |
| 発売の瞬間 | 予約 5 万人。7 割は事前に受け取り済み。残り 1.5 万件 × 80 MB を 10 分で配ると、約 16 Gbps | `delivery-cost-poc` |
| 事前に配らない場合 | 5 万件 × 80 MB ＝ 4 TB。10 分で配ると約 53 Gbps | 比較のための計算 |
| 位置の更新 | 1 日 1 人 40 分。読んでいる間は 30 秒ごとにまとめて送る。20 万 × 80 ＝ 1,600 万件/日、平均 185 件/秒。夜のピークは平均の約 4 倍 | S1 の試験公開 |
| 標準ページ | 会員 10 万、日に 4 万人が読む。1 人 150 ページ（小説は 40 分で約 48、漫画は約 320） | `std-page-poc` |
| 変換 | 新しい作品 200 件、改訂 300 件。ほかに、変換の修正での全作品の作り直しを 7 日で終える（1 分 10 件） | `conversion-poc` |

### 2.1 費用モデル

月に使う読者 1 人の月の原価を次の和で見る。

```
原価 = 配信（ダウンロードの量 × 転送の単価）
     ＋ 保管（入稿の元 ＋ 画像の組 ＋ 大阪の複製）
     ＋ サーバー（API、Aurora、キュー）
     ＋ 変換（仕事の数 × 1 件の CPU の時間）
     ＋ 監視とログ
     ＋ 外部の部品（不正の調査、サポートのツール）
```

| 部品（S1） | 月の見込み（USD） | 前提 |
| --- | --- | --- |
| 配信 106 TB | 約 9,700 | 転送 約 9,400、リクエスト 約 300。CloudFront の料金のページで確認した（2026-12-23） |
| 保管 約 23 TB と大阪の複製 | 約 900 | 漫画 1 作品 550 MB、文字の本 10 MB |
| サーバー | 約 7,400 | Fargate 約 1,560、Aurora 3 クラスタと大阪 約 5,000、Valkey・KMS・SQS・ネットワーク 約 850。**未検証** |
| 変換 | 約 150 | 1 件 平均 約 0.01 USD（漫画は 1 件 0.45 vCPU 時間）。**未検証** |
| 監視とログ | 約 2,500 | |
| 外部の部品 | 約 3,000 | |
| 合計 | **約 2.37 万（1 人 約 0.047 USD）** | ±50%。K10 の目標は 0.06 USD |

- 確認した単価は CloudFront だけである。ほかの AWS の単価は、読めるページに値がなく**未検証**のまま残る。内訳の正本は [infrastructure-and-capacity.md](infrastructure-and-capacity.md) の 4.7 節。
- Aurora を 1 つにまとめると月 約 1,500 USD 安い見込みだが、漏れと障害の範囲を分けるために 3 つにする（[ADR-0074](../decisions/0074-aurora-clusters-by-purpose.md)）。
- 漫画を読む量が想定の 1.5 倍になると、1 人 約 0.057 USD で、目標にほぼ届く（P13）。
- いちばん大きいのは配信で、その 98% は漫画である。画像を 2 割小さくすると、1 人の原価が約 0.004 USD 下がる。
- 作者への支払い、決済の手数料、サポートの人の時間、書体のライセンスは含めない。

## 3. 非機能要件

基準端末を 3 つ決める。A：発売から 3 年の中位のスマートフォン。B：中位のタブレット。C：1.5 GHz 級の 4 コアと 2 GB のメモリの電子ペーパーの端末。機種の名前は `typeset-poc` と `epaper-poc` で決める。

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | ページめくり | A・B：p95 50 ms。C：`page` のめくりで p95 450 ms、`full` のめくりで p95 900 ms（画面の再描画を含む。分け方は P21） | 次のページを事前に組む（[ADR-0010](../decisions/0010-epaper-rendering.md)、[ADR-0037](../decisions/0037-refresh-plan-and-ghost-budget.md)） |
| NFR-002 | 本を開く | 端末内の本：A・B p95 500 ms、C p95 1.5 秒。端末内にない本の最初の画面：10 Mbps で文字の本 p95 2 秒、漫画 p95 3 秒 | 部分ごとに開ける（[ADR-0005](../decisions/0005-book-package-and-conversion.md)） |
| NFR-003 | 組み直し | 文字の大きさを変えて最初の画面まで：A・B p95 150 ms、C p95 700 ms。3 万字の章を組み終えるまで：A 50 ms、C 500 ms | [ADR-0003](../decisions/0003-typesetting-engine.md) |
| NFR-004 | 同じ行 | 正解セットで、4 つの環境（iOS、Android、WebAssembly、端末 C）の座標の違い 0 | [ADR-0003](../decisions/0003-typesetting-engine.md) |
| NFR-005 | 位置 | 開いた画面に `Anchor` の文字がある割合 100%。訂正の改訂で `exact` か `moved` が 99.5% 以上 | [ADR-0002](../decisions/0002-position-model.md) |
| NFR-006 | 同期 | 両方の端末がつながっているとき、前の端末が送ってから、別の端末に届くまで p95 5 秒。前の端末は、本を閉じる・アプリを裏に回す・画面を消すとすぐ送る。開いたまま置いた端末からは、スマートフォンで最大 30 秒前、電子ペーパーで最大 10 分前の位置が届く。失われたハイライトとメモ 0 | [ADR-0004](../decisions/0004-reading-state-sync.md) |
| NFR-007 | 可用性 | 端末内の買った本：サーバーに依存しない。ライセンスとダウンロード 月間 99.95%。同期・本棚 99.9%。投稿の画面 99.5% | |
| NFR-008 | 発売の瞬間 | 0 時からの 1 分で 5 万件、最大 1,500 件/秒、p95 1 秒。0 時より前に鍵を渡した件数 0 | [ADR-0006](../decisions/0006-licence-and-rights-protection.md) |
| NFR-009 | 権利の保護 | 権利のない端末へのライセンス 0。本の鍵の平文がログ・保管に出た件数 0 | [ADR-0006](../decisions/0006-licence-and-rights-protection.md) |
| NFR-010 | 買った本 | 誤って読めなくなった購入 0。誤って止めた本を戻すまで 1 時間 | [ADR-0007](../decisions/0007-revision-and-withdrawal.md) |
| NFR-011 | 支払い | 独立の数え直しとの差 0 円。翌月 15 日に確定。1 会員が動かす額がその人の枠を超えた件数 0。枠は、自分の分配分と、共通の分から足す同じ額の和で、会費（税抜き）を超えない | [ADR-0008](../decisions/0008-subscription-reading-and-payout.md)、[ADR-0059](../decisions/0059-common-share-and-unfunded-reading.md) |
| NFR-012 | 変換 | 文字の本 p95 10 分、漫画 p95 30 分。理由のない文字の抜け 0 | [ADR-0005](../decisions/0005-book-package-and-conversion.md) |
| NFR-013 | 読書の記録 | 作者の画面・ログ・通知・分析に、個人の読書の記録が出た件数 0 | [ADR-0012](../decisions/0012-reading-history-privacy.md) |
| NFR-014 | アクセシビリティ | WCAG 2.2 AA。作者の設定にかかわらず、OS の読み上げソフトで全文を読める | [ADR-0011](../decisions/0011-speech-and-accessibility.md) |
| NFR-015 | 電力消費（端末 C） | 1 回のめくりで CPU が起きている時間 500 ms 以下 | [ADR-0010](../decisions/0010-epaper-rendering.md) |
| NFR-016 | データの所在 | 読書の記録・本文を日本国外に保存した件数 0（CDN の一時的なコピーを除く） | L9 |
| NFR-017 | 災害からの復旧 | RTO 4 時間、RPO 5 分 | 端末のローカルの記録で、同期の抜けを埋め直す |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 読む核 | Rust（`reader-session`、`typeset-core`、`book-position`、`book-package`、`licence-policy`、`read-meter`） | 4 つの環境で同じ結果にする（[ADR-0001](../decisions/0001-platform-and-stack.md)） | I/O のない純粋な関数で、プロパティベーステストと座標の比較で誤りを機械で落とせる |
| 文字の形・輪郭 | HarfBuzz の系統の Rust の実装、Rust の描画の crate | 汎用部品 | 文書と例が多い。改行の規則と混ざらない |
| 書体 | Noto Serif JP、Noto Sans JP、BIZ UDGothic（バージョンを固定。[ADR-0021](../decisions/0021-bundled-body-fonts.md)） | OS の書体に頼らない | 正解の画像が OS の更新で変わらない |
| スマートフォン・タブレット | Swift（SwiftUI）、Kotlin（Jetpack Compose） | OS の読み上げソフトと鍵の保管に直につなぐ | 画面を薄くし、規則を書く場所をなくす |
| 電子ペーパー | Android のアプリと、`DisplayCaps` のアダプター | 端末の OS は設計しない（[ADR-0010](../decisions/0010-epaper-rendering.md)） | 再描画の計画を画面なしで試せる |
| 投稿の画面 | TypeScript（React）、WebAssembly のコア | 読者と同じ組版でプレビューする | ほかの題材と同じツール |
| サーバー | TypeScript（Hono＋Zod）、Fargate | ほかの題材と同じ | 型と契約テストを使い回せる |
| 変換 | Rust の Worker、EPUBCheck、ネットワークのないサンドボックス | 信用しないファイルを開く（[ADR-0005](../decisions/0005-book-package-and-conversion.md)） | 同じ入稿から同じ結果になるので、差で退行が分かる |
| DB | Aurora PostgreSQL 18 を 3 クラスタ（`rights`、`reading`、`metering`）、UUIDv7、outbox | 負荷のピークと漏れの範囲を目的ごとに分ける（[ADR-0074](../decisions/0074-aurora-clusters-by-purpose.md)） | 制約で二重の権利と二重カウントを落とす |
| 保管と配信 | S3、CloudFront | 暗号化した部分を配る | コンテンツハッシュの名前で、作り直しを比べられる |
| 鍵 | KMS（別のアカウント）、端末の安全な保管 | [ADR-0006](../decisions/0006-licence-and-rights-protection.md) | エージェントの資格情報を届かせない |
| フラグ | AWS AppConfig（`release.*`、`ops.*`、`legal.*`） | ほかの題材と同じ | 未決の値をコードに書かない |
| テスト | proptest、fast-check、cargo-fuzz、`sync-sim`、`payout-ref`、座標の比較、Playwright、実機の台 | [quality.md](../quality.md) | 正解を実装の外に置く |

## 5. 主な決定

どれも `proposed`（2026-12-23。人の承認を待つ）。下は題材全体にかかわる 13 件で、領域ごとの ADR（0014 以降）は 7 節の表と [decisions/](../decisions/README.md) の一覧にある。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 読むコアを Rust で 1 つ作り、OS ごとの画面を薄くする。サーバーは共通の基盤 |
| [0002](../decisions/0002-position-model.md) | 位置を、段落の ID と文字の番号と前後の控えで指す。改訂はサーバーの対応表で移す。ページは、紙・標準・画面の 3 つに分ける |
| [0003](../decisions/0003-typesetting-engine.md) | 組版を自作し、整数の計算と同梱の書体で同じ行を保証する。開きたい場所を先に出し、裏で切れ目を決める |
| [0004](../decisions/0004-reading-state-sync.md) | 「最後に読んだ所」と「いちばん先」を分ける。メモは追加の集合にし、ぶつかったら両方を残す |
| [0005](../decisions/0005-book-package-and-conversion.md) | 入稿を Book IR に直し、部分ごとに暗号化したパッケージで配る。文字の抜けがあれば止める |
| [0006](../decisions/0006-licence-and-rights-protection.md) | 端末ごとのライセンス。買った本は期限なし、読み放題は 30 日。発売前に暗号化した本を配る |
| [0007](../decisions/0007-revision-and-withdrawal.md) | 販売の停止と、買った人の利用の停止を分ける。理由ごとの表と、24 時間の待ちと人数の上限 |
| [0008](../decisions/0008-subscription-reading-and-payout.md) | 標準ページで生涯に 1 回だけ数え、会員ごとの会費を分ける。独立の数え直しの後に確定する |
| [0009](../decisions/0009-fixed-layout-and-manga.md) | 漫画は画像の列。見開きの組は本側で決め、端末は推測しない |
| [0010](../decisions/0010-epaper-rendering.md) | 電子ペーパーは画面の対応機能の表で扱い、再描画の種類と回数を決める |
| [0011](../decisions/0011-speech-and-accessibility.md) | 作者が止められるのはアプリの「聞く」だけ。OS の読み上げソフトは止めない |
| [0012](../decisions/0012-reading-history-privacy.md) | 読書の記録を目的ごとに分け、作者には 20 人以上の合計だけを表示する |
| [0013](../decisions/0013-agent-boundaries.md) | AI エージェントを、取り下げ・支払いの式・鍵・組版の正解の更新から外す |

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Stripe | 決済の状態（[ADR-0010](../../../stripe/docs/decisions/0010-payment-intent-state-machine.md)）、台帳（[ADR-0003](../../../stripe/docs/decisions/0003-double-entry-ledger.md)）、振り込み（[ADR-0018](../../../stripe/docs/decisions/0018-payout-execution-via-banking-partner.md)） |
| メルカリ | 日本の決済事業者（[ADR-0005](../../../mercari/docs/decisions/0005-payments-via-providers-and-capture-at-purchase.md)）、未成年者（[ADR-0068](../../../mercari/docs/decisions/0068-account-deletion-and-minors.md)）、日本語の検索（[ADR-0018](../../../mercari/docs/decisions/0018-search-index-layout-and-japanese-analysis.md)） |
| Shopify | チェックアウト（[ADR-0005](../../../shopify/docs/decisions/0005-checkout-state-machine-and-exactly-once-orders.md)）、消費税の計算（[ADR-0017](../../../shopify/docs/decisions/0017-consumption-tax-calculation-and-rounding.md)）、返金（[ADR-0043](../../../shopify/docs/decisions/0043-refund-calculation-from-unit-allocations.md)） |
| YouTube | 2 段の確定（[ADR-0007](../../../youtube/docs/decisions/0007-two-phase-view-counting.md)）、分配と丸め（[ADR-0057](../../../youtube/docs/decisions/0057-revenue-ledger-share-calculation-and-rounding.md)）、鍵の階層（[ADR-0021](../../../youtube/docs/decisions/0021-drm-key-hierarchy-and-license-proxy.md)）、変換のジョブの貸し出し（[ADR-0014](../../../youtube/docs/decisions/0014-pipeline-task-leases-and-idempotent-outputs.md)） |
| Linear・Dropbox | 差分同期（[ADR-0002](../../../linear/docs/decisions/0002-sync-model.md)）、同期の模擬（[ADR-0010](../../../linear/docs/decisions/0010-deterministic-sync-simulator.md)）、競合コピー（[ADR-0006](../../../dropbox/docs/decisions/0006-sync-conflict-model.md)）、サンドボックス（[ADR-0032](../../../dropbox/docs/decisions/0032-sandboxed-preview-pipeline.md)） |
| Auth0 | 読者のサインインの部品（一覧は [reader-accounts.md](reader-accounts.md) の 4 節）、パスキー（[ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md)）、入力の手段の少ない端末のログイン（[ADR-0009](../../../auth0/docs/decisions/0009-device-authorization-grant.md)）、鍵の階層（[ADR-0045](../../../auth0/docs/decisions/0045-kms-key-hierarchy.md)）、運用者の権限（[ADR-0056](../../../auth0/docs/decisions/0056-operator-access.md)） |
| App Store | 定期購読の状態（[ADR-0008](../../../app-store/docs/decisions/0008-subscription-lifecycle.md)）、アプリ内の別の支払いと外へのリンク（[ADR-0010](../../../app-store/docs/decisions/0010-open-distribution-and-payment-routes.md)）、開発者の身元（[ADR-0014](../../../app-store/docs/decisions/0014-developer-identity-capabilities-and-restrictions.md)）、保護者の承認（[ADR-0076](../../../app-store/docs/decisions/0076-guardian-approval-bound-to-purchase.md)）、当局の照会（[ADR-0093](../../../app-store/docs/decisions/0093-public-authority-requests.md)） |

## 6. リスクと未解決事項

品質の面のリスクは [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **変換の誤りが全作品に広がる**：正本の文字列が変わると、全読者のしおりがずれる。文字列の一致の検査と、サンプルの比較と、人の承認で抑える（ADR-0005）。
- **組版のエンジンの作り込みの量**：JLReq の例外は多い。S1 で受ける組み方を決め、外れるものは画像で表示する。`typeset-poc` で早く測る。
- **正解の更新で退行が隠れる**：差が出たときに正解を書き換えるのがいちばん楽である。エンジンの変更と正解の変更を分ける（ADR-0013）。
- **読み放題の分け方の説明**：会員ごとの分け方は、1 ページの単価が一定にならない。作者の画面の説明と、P3 の判断が必要である。
- **なくした端末の本**：つながらない端末の買った本は止められない。引き受ける（ADR-0006）。
- **機種の多い電子ペーパー**：再描画の方法が公開されていない機種がある。S1 は 2 機種に絞る（P11）。
- **アプリの店の規則**：アプリの中で本を売るときの決まりと手数料は、OS の店の規則による。S1 は Web で買う形を基本にし、アプリは買った本を読むだけにする。確認したこと（2026-12-23）：
  - iOS：本は「リーダー」のアプリの対象に入り、前に買った本を開ける。アカウントの作成と管理のための外へのリンクには、許可の申請が必要である（[審査の指針](https://developer.apple.com/app-store/review/guidelines/) 3.1.3(a)）。
  - 日本の iOS：別の支払いや、購入のページへのリンクも選べるが、店の課金を並べて出すことと、手数料（外への案内から 7 日以内の売上の 15% など）が付く（[日本での配布](https://developer.apple.com/support/app-distribution-in-japan/)）。リーダーのアプリへの当てはめは書かれていない（**未検証**）。
  - 日本の Android：外の支払いのプログラムは 2026-09-30 に新しい登録を止め、2027-03-31 に終わる。後継は選べる課金のプログラム（[案内](https://support.google.com/googleplay/android-developer/answer/16787536?hl=en)）。
  - 店側の設計は [App Store の ADR-0010](../../../app-store/docs/decisions/0010-open-distribution-and-payment-routes.md) にある。
- **読者のアカウントの回復**：受信箱を取られた人では、前からの端末がなければ、72 時間後に本もメモも渡る。待ちと知らせで抑える（[reader-accounts.md](reader-accounts.md)）。
- **法令の結論**：L1（契約の終わりの後の再ダウンロード）、L11（「買う」の意味）、L14（買った人の利用を止める条件）で、ライセンスと取り下げの表が変わりうる。表の値を設定で持つ。

### 残る未解決事項（2026-12-23）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L15） | [intent.md](../intent.md) の表。結論まで、そこに挙げた spec を承認しない |
| PM の判断待ち（P1〜P23） | 同上。関係する Epic の spec の前 |
| 基準端末の機種と、組む速さ | `typeset-poc`、`epaper-poc` |
| 標準ページの重みの見直し | `std-page-poc` |
| 漫画の画像の大きさ、配信の単価 | `manga-image-poc`、`delivery-cost-poc` |
| 国語辞典の契約 | P20。解析と、和英・英和のデータは決めた（ADR-0063、ADR-0064） |
| 端末の安全な保管の鍵で HPKE を開けるか | `device-registration` の最初に実機で確認する |
| CloudFront 以外の AWS の単価、本家の未検証の項目 | [design-log.md](design-log.md) の「事実の確認」に残りを挙げた |

## 7. 領域の文書

下の表の 1 行ごとに 1 つの文書がある（2026-12-23）。ADR を追加するときは、下の表の番号の範囲内で採番する（範囲外に出るときは、この表を先に更新する）。持ち主は、どれも Dev が書き、「レビュー」の列のロールが確認する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [position-model.md](position-model.md) | `Anchor`、正本の文字列、段落の ID の引き継ぎ、対応表の作り方と段階、標準ページの重み、紙のページ、進み具合 | 0014–0017 | QA | E5 |
| [typesetting-engine.md](typesetting-engine.md) | 改行と行の調整、ルビ、縦中横、文字の向き、外字、書体の選定、ページの分割、仮の 1 枚、改ページ位置のキャッシュ、正解の集合 | 0018–0023 | QA | E3 |
| [book-package-and-conversion.md](book-package-and-conversion.md) | 受ける形、Book IR、検査の表、サンドボックス、パッケージの部分とマニフェスト、変換の修正の広げ方、差分の配布 | 0024–0028 | QA、セキュリティ | E2 |
| [reader-app.md](reader-app.md) | 読む画面、選択、設定、先読みと控え、端末の保管、オフライン、アプリの配布と古いバージョンの扱い（P10） | 0029–0032 | QA、PM | E4 |
| [fixed-layout-and-manga.md](fixed-layout-and-manga.md) | 見開きの印、画像の組と画質、先読み、拡大、回線ごとの振る舞い | 0033–0035 | QA | E10 |
| [epaper.md](epaper.md) | `DisplayCaps`、再描画の計画、電力消費、受ける機種の確認、実機の台（P11・P21） | 0036–0038 | QA | E11 |
| [library-and-sync.md](library-and-sync.md) | 本棚、位置の同期、読み返しの回、ハイライトとメモ、書き出し、続きの番号、時刻の修正（L3） | 0039–0043 | QA | E6 |
| [licensing-and-protection.md](licensing-and-protection.md) | 端末の登録、ライセンスの形式と署名、鍵の階層、予約と発売時刻、読み放題の期限、なくした端末、サービスの終わり（L2・L11、P1・P5・P8・P17） | 0044–0048 | セキュリティ、法務 | E7 |
| [revisions-and-withdrawals.md](revisions-and-withdrawals.md) | 改訂の種類、買った時の内容の選択、取り下げの表の実装、承認と上限、読者への通知、申し立ての受け付け（L14、P2・P9） | 0049–0051 | PM、法務、Ops | E8 |
| [publisher-portal-and-catalog.md](publisher-portal-and-catalog.md) | 作者と出版社のアカウント、権利の確認、作品の情報、値段、発売日、試し読み、審査、年齢区分、まとめての入稿、売り場の検索の最小構成（L1・L6・L7・L10・L13、P7・P12・P15・P18・P19） | 0052–0056 | PM、法務 | E9 |
| [subscription-and-payouts.md](subscription-and-payouts.md) | 会員の状態、`read-meter`、仮の集計、生涯に 1 回の印、分け方と丸め、不正、締め、明細、異議（L7・L8、P3・P4・P14・P16） | 0057–0061 | QA、PM、法務 | E12 |
| [search-and-dictionary.md](search-and-dictionary.md) | 端末内の検索用索引、表記のゆれ、本棚の検索、辞書のデータと引き方、語の区切り（L15、P20） | 0062–0064 | QA | E13 |
| [speech-and-accessibility.md](speech-and-accessibility.md) | OS の読み上げソフト、「聞く」、読みの決め方、声のアダプター、表示の調整、漫画の書き起こし、電子データの提供（L4・L5、P6） | 0065–0067 | QA、法務 | E14 |
| [privacy-and-regulatory-japan.md](privacy-and-regulatory-japan.md) | 読書の記録の保管と期間、人数の下限、本人の操作、照会、特定商取引法と景品表示法の表示、未成年者、`legal.*` の値の一覧（L9・L10・L12） | 0068–0070 | 法務、PM | E15 |
| [security.md](security.md) | 脅威モデル（鍵、入稿のファイル、作者のアカウントの乗っ取り、不正な読書、運用者）、アカウントの分け方、監査ログ、運用者の権限 | 0071–0073 | セキュリティ | E1、E16 |
| [infrastructure-and-capacity.md](infrastructure-and-capacity.md) | AWS の構成、CDN、発売の瞬間の負荷、読者での分割、費用モデルと単価、大阪の DR、段階を上げる基準（P13） | 0074–0077 | Ops | E1、E16 |
| [observability-and-delivery.md](observability-and-delivery.md) | SLI と計測、秘密と本文を含まない計測の型、監視用アカウントと端末、CI のゲート、アプリとエンジンの段階的な配布、フラグ | 0078–0081 | Ops、QA | E1、E16 |
| [reader-accounts.md](reader-accounts.md) | 読者のアカウント、サインイン、回復と待ち、サインアウト、共有端末（L12、P22・P23） | 0082–0084 | セキュリティ、PM、法務 | E7、E15 |
| [data-model.md](data-model.md)・[data-model/](data-model/) | データモデルの正本：表と、表でない保存先、書き込み元、消した後に残るもの、不変条件 | なし | QA | 全 Epic |
| [design-log.md](design-log.md) | 工程ごとの「決定」の記録（工程 3 から） | なし | なし | なし |

- 領域は 18 ある。使わなかった番号（0022、0023、0028、0043、0056、0084）は空きとして残す。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E16 が MVP（S1）。

| Epic | 目的 |
| --- | --- |
| E1 | 基盤：AWS、CI、Rust のコアの枠、Aurora、フラグ、監査ログ |
| E2 | 変換とパッケージ：入稿の検査、Book IR、暗号化したパッケージ |
| E3 | 組版のエンジン：縦書き、ルビ、禁則、ページの分割、正解の集合 |
| E4 | 読むアプリ：iOS と Android の読む画面、端末の保管、オフライン |
| E5 | 位置：`Anchor`、対応表、標準ページ、紙のページ |
| E6 | 本棚と同期：続きから、いちばん先、しおり、ハイライト、メモ |
| E7 | ライセンスと権利の保護：端末の登録、鍵、予約と発売、なくした端末 |
| E8 | 改訂と取り下げ：改訂の配布、理由ごとの扱い、復元 |
| E9 | 投稿と作品の管理：作者と出版社の画面、権利の確認、値段、試し読み、審査 |
| E10 | 漫画と固定レイアウト：見開き、画像の組、先読み |
| E11 | 電子ペーパー：画面の対応機能の表、再描画、電力消費 |
| E12 | 読み放題と支払い：計測、分け方、不正、締め |
| E13 | 検索と辞書 |
| E14 | 読み上げとアクセシビリティ |
| E15 | 読書の記録と日本の法令：保管、本人の操作、`legal.*` |
| E16 | 本番の準備と GA の判定：発売の瞬間の負荷、DR、ペンテスト |
| E17 以降（MVP の後） | オーディオブック、図書館の貸し出し、会社と学校、専用端末、交流の機能 |
