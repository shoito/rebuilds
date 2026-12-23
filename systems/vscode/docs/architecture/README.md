# Architecture: VS Code

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。品質の戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材は 2 つの部分からなる。**アプリ**は利用者の Mac と Windows で動き、正本（ファイル）も手元にある。**サービス**は、拡張のレジストリ、更新の配布、計測の受け口だけを持つ。サービスが全部止まっても、編集、保存、検索、入れてある拡張、端末、Git は動き続ける。

## 1. 全体構成

### 1.1 コンテキスト

エディタと、使う人・外のシステムの関係。中のプロセスは 1.2 節に描く。

```mermaid
flowchart TB
    dev["開発者"]
    author["拡張の作者"]
    ops["レジストリの運営"]
    app["エディタ<br/>macOS・Windows"]
    svc["サービス（AWS 東京）<br/>レジストリ・更新・計測の受け口"]
    files["手元のファイルと Git のリポジトリ"]
    tools["手元のプログラム<br/>言語サーバー・シェル・Git"]
    ai["AI の提供者<br/>利用者の契約"]
    githost["Git のホスティング"]

    dev --> app
    app <--> files
    app <--> tools
    app -->|"利用者が送ると決めた本文"| ai
    tools --> githost
    app <-->|"拡張・更新・同意した計測"| svc
    author --> svc
    ops --> svc
```

### 1.2 コンテナ

アプリのプロセスと、その間の呼び出し。太い矢印が打鍵の経路で、`renderer` と `main` の間だけで閉じる。`launcher`、`updater`、`crash-reporter`、CEF の GPU などの補助のプロセスは省いた。

```mermaid
flowchart TB
    subgraph ui["画面の側"]
        rend["renderer（窓ごと）<br/>CEF のサンドボックス。描画と入力"]
        main["main（Rust）<br/>編集の核・窓・コマンド"]
        syn["syntax-host<br/>構文の木と色"]
        rec[("復元の記録<br/>手元のディスク")]
    end

    subgraph ex["実行の側（ワークスペースごと）"]
        ws["workspace-host<br/>ファイル・監視・検索・Git"]
        ext["extension-host（最大 2）<br/>拡張の WASM"]
        lsp["言語サーバー"]
        pty["pty-host<br/>端末とコマンド"]
        agent["agent-host<br/>AI の番と提供者"]
    end

    disk[("ワークスペースの<br/>ファイル")]
    reg["サービス<br/>CDN・レジストリ"]
    ai["AI の提供者"]

    rend <==>|"打鍵の経路"| main
    main -.->|"写し"| syn
    main -->|"専用のスレッド"| rec
    main <-->|"exec-protocol（待たない）"| ws
    ws <--> ext
    ws <--> lsp
    ws <--> pty
    ws <--> agent
    ws <--> disk
    ws -->|"拡張の取得"| reg
    agent --> ai
```

| 部品 | 責務 |
| --- | --- |
| `renderer` | 見える行の描画、入力と IME、読み上げ用の本文、画面の部品（[ADR-0004](../decisions/0004-rendering-ime-and-accessibility.md)） |
| `main` | 本文とバージョン、取り消し、カーソル、キーの割り当て、設定、復元の記録、子のプロセスの見張り（`supervisor`）、秘密の受け渡し（`secret-broker`）（[ADR-0002](../decisions/0002-text-buffer-and-versioning.md)、[ADR-0008](../decisions/0008-durability-save-and-crash-recovery.md)） |
| `syntax-host` | 変わった所だけの構文の解析と色 |
| `workspace-host` | ファイル、監視、検索、保存、Git のコマンド、言語サーバーの管理。信頼（`trust-gate`）・起動（`spawn-guard`）・拡張の権限（`capability-check`）・AI の許可（`agent-policy`）の判断と、AI の控え（[ADR-0005](../decisions/0005-workspace-trust.md)、[ADR-0009](../decisions/0009-lsp-versioned-requests-and-stale-results.md)、[ADR-0057](../decisions/0057-agent-turn-and-approval-ticket.md)、[ADR-0058](../decisions/0058-checkpoint-store-and-revert.md)） |
| `extension-host` | 拡張の隔離と資源の上限。ワークスペースごとに最大 2 つで、`process` を持つ拡張を分ける（[ADR-0006](../decisions/0006-extension-isolation-permissions-and-api.md)、[ADR-0043](../decisions/0043-separate-host-for-process-capable-extensions.md)） |
| `pty-host` | 端末と、AI が頼んだコマンドの実行 |
| `agent-host` | AI の番、文脈、提供者との通信。操作は `workspace-host` に頼む（[ADR-0012](../decisions/0012-ai-agent-edits-and-commands.md)、[ADR-0057](../decisions/0057-agent-turn-and-approval-ticket.md)） |
| `launcher`・`updater`・`crash-reporter` | 起動と自動の戻し、更新の取得、異常終了の記録の縮め（[ADR-0069](../decisions/0069-version-slots-and-fixed-launcher.md)、[ADR-0079](../decisions/0079-crash-reports-reduced-on-device.md)） |
| `registry-api`・`registry-scan` | 公開者、公開の状態、検査、審査の画面（[ADR-0007](../decisions/0007-extension-registry-supply-chain.md)） |
| `metadata-signer` | 目録の署名の境界。別の AWS アカウント。証拠と人のパスキーを自分で確かめてから署名する（[ADR-0065](../decisions/0065-tuf-roles-and-evidence-based-online-signing.md)） |
| CDN（CloudFront + S3） | 目録、拡張、アプリの更新の配布 |
| `telemetry-intake` | 同意した計測の受け口（[ADR-0013](../decisions/0013-telemetry-and-privacy.md)） |
| `watch` | 外からの見張りと、段階の配布の判定。大阪の別のアカウント（[ADR-0084](../decisions/0084-aws-accounts-and-network.md)） |

原則は 5 つ。

- **打鍵の経路では何も待たない。** ほかの全部は、後から届くバージョンつきの提案である（[ADR-0003](../decisions/0003-keystroke-path-and-latency-budget.md)）。
- **落ちてよいものを、落ちてはいけないものから離す。** 本文を持つのは `main` だけで、その `main` が落ちても記録から戻す（[ADR-0001](../decisions/0001-stack-process-model-and-original-parts.md)）。
- **できることは、表とデータで決める。** 信頼、権限、AI の許可は、それぞれ 1 つの表だけが判断する。
- **ディスクは、いつも誰かが先に書いているかもしれない。** 書く前に指紋を比べる（[ADR-0008](../decisions/0008-durability-save-and-crash-recovery.md)）。
- **画面の側は、OS のパスとプロセスに触れない。** 遠くの機械に移せるものは、最初から境界の向こうに置く（[ADR-0001](../decisions/0001-stack-process-model-and-original-parts.md)）。

### 1.3 主要な流れ

**A. 1 文字打つ**

1 万行の TypeScript に `a` を打つ。8ms の間に終わるのは「描画の提出」までで、色、診断、補完は後から別々に届く。

```mermaid
sequenceDiagram
    participant R as renderer
    participant M as main（編集のスレッド）
    participant S as syntax-host
    participant W as workspace-host
    participant L as 言語サーバー

    R->>M: InputEvent（t = 0.5ms）
    M->>M: 割り当ての解決、version 41 から 42（t = 2ms）
    M-->>R: 変わった 1 行の差分。色は前のまま（t = 3ms）
    R->>R: DOM の更新と描画の提出（t = 7ms）
    M-)S: version 42 の差分
    M-)W: version 42 の差分
    M-)M: 復元の記録へ（200ms の後、別のスレッド）
    S--)M: version 42 の色（約 10ms の後）
    M--)R: 色だけの差分
    W-)L: 変更の通知と補完の要求（version 42）
    Note over R,M: 利用者が次の文字を打ち、version 43 になる
    L--)W: version 42 への補完（約 80ms の後）
    W--)M: 結果（version 42）
    M->>M: 続きの文字なので、手元で絞り込んで使う
```

- 言語サーバーが 5 秒固まっても、上の 4 行目までは変わらない。
- version 42 への「整形」が届いたときは、当てずに捨てる（[ADR-0009](../decisions/0009-lsp-versioned-requests-and-stale-results.md) の表）。

**B. 未保存の編集がある時に、Git が同じファイルを書き換える**

利用者が `app.ts` を 3 行直して保存していない。端末で `git switch` を実行した。

```mermaid
sequenceDiagram
    participant U as 利用者
    participant M as main
    participant W as workspace-host
    participant D as ディスク

    D--)W: 監視の知らせ（app.ts）
    W->>D: 指紋を読む
    W--)M: 外から変わった（新しい指紋と内容）
    M->>M: 未保存の変更がある。何も当てない
    M-->>U: 競合の印
    U->>M: 保存する
    M->>W: 保存（前の指紋を付ける）
    W->>D: 指紋を比べる
    W-->>M: 指紋が違う。書かない
    M-->>U: 比べる画面（自分・ディスク・元）
    U->>M: 取り込んで保存
    M->>W: 保存（新しい指紋を付ける）
    W->>D: 一時ファイル、流す、置き換え
    W-->>M: 保存した（新しい指紋）
```

- 監視の知らせが失われても、保存の時の指紋で同じ所に着く。監視は速さのため、指紋が正しさのためにある。

**C. 乗っ取られた拡張を止める**

公開者のアカウントが盗まれ、悪意のある 2.4.1 が公開された。

```mermaid
sequenceDiagram
    participant A as 攻撃者
    participant R as registry-api
    participant S as metadata-signer
    participant C as CDN
    participant E as エディタ
    participant O as 運営

    A->>R: 2.4.1 を公開（通信の権限を足した）
    R->>R: 検査。重い権限が増えたので Held
    O->>R: 誤って承認する（パスキー）
    R->>S: 目録の更新
    S-->>C: 署名した目録
    Note over E,C: 自動の更新は 24 時間待つ。権限が増えたので、待った後も利用者にたずねる
    O->>R: 通報を受けて Blocked（6 時間の後）
    R->>S: 止める一覧
    S-->>C: 署名した一覧
    E->>C: 1 時間ごとの確認
    C-->>E: 2.4.1 を止める
    E->>E: 入れていた人の拡張を止め、理由を示す
```

- この例で 2.4.1 が入るのは、6 時間の間に手で入れた人だけである。

### 1.4 本家の形（確かめたこと）

いずれも 2026-12-23 に確認。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 本文の構造 | 行の配列から、赤黒木で並べた piece table（piece tree）へ 2018 年に置き換えた | [ブログ](https://code.visualstudio.com/blogs/2018/03/23/text-buffer-reimplementation) |
| プロセス | Electron の main、窓ごとの renderer（サンドボックス）、窓ごとの extension host、shared process（監視と端末の親）。2022 年の記事で、今の形は**未検証** | [ブログ](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox) |
| 拡張の置き場所 | 手元、Web、遠くの 3 種類の extension host。起動・画面の操作を遅らせず、画面を変えさせないことが目的 | [Extension Host](https://code.visualstudio.com/api/advanced-topics/extension-host) |
| 拡張の権限 | エディタと同じ。公開者を信頼するかを初回にたずねる | [資料](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security) |
| レジストリ | 複数の検査のエンジン、隔離した VM での実行、秘密の検査、署名（入れる時に確かめる）、止める一覧と自動の削除 | 同上、[Microsoft の記事](https://developer.microsoft.com/blog/security-and-trust-in-visual-studio-marketplace/)（2025-06-11） |
| API の互換 | 壊さないよう最大限の努力をする。試しの API は Insiders だけ | [資料](https://code.visualstudio.com/api/advanced-topics/using-proposed-api) |
| 信頼 | 知らないフォルダーは制限モード。エージェント、端末、タスク、デバッグなどを止める。空の窓は既定で信頼 | [資料](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust) |
| 未保存の編集 | 既定で覚えて戻す。自動の保存は既定で切 | [資料](https://code.visualstudio.com/docs/editing/codebasics) |
| 更新 | macOS と Windows は自動。Linux は OS の仕組み。拡張も既定で自動で、公開から 12 時間待つ（設定で変えられる） | [FAQ](https://code.visualstudio.com/docs/supporting/FAQ)、[拡張の資料](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace) |
| 日本語などの入力 | 1.101（2025 年 5 月）から、EditContext を既定で使う | [1.101](https://code.visualstudio.com/updates/v1_101) |
| 打鍵への割り込み | 拡張は `type` のコマンドを上書きできる | [vim-sample](https://github.com/microsoft/vscode-extension-samples/blob/main/vim-sample/README.md) |
| AI の編集 | 先に保存してから、残す・戻す。依頼の前に控え。控えはコマンドと外への影響を戻さない | [資料](https://code.visualstudio.com/docs/agents/run/review-code-edits) |
| 打鍵の遅れの予算、レジストリの規模、段階の配布の割合、計測の既定の段階、利用者の数 | 公式の資料で見つからない | **未検証** |

**本家との意図した違い**：

| 項目 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 本文の場所 | 画面のプロセスの JavaScript | `main` の Rust の不変の rope | ほかのプロセスとスレッドが、止めずに読める（ADR-0002） |
| 土台 | Electron | Rust と CEF | 本家の土台を核に使わない（ADR-0001） |
| 拡張の実行系 | Node.js と WebWorker | WASM の部品だけ | 権限を何もない所から足す（ADR-0006） |
| 拡張の権限 | エディタと同じ | 宣言して、使う時に確かめる | 同上 |
| 拡張の画面 | HTML の画面も描ける | S1 は宣言の部品だけ | 攻撃の面と、見た目・読み上げのばらつきを抑える（P6） |
| 打鍵への割り込み | `type` のコマンドを上書きできる | 作らない | 中心の約束を守る（ADR-0003） |
| 起動の時の有効化 | `*` で必ず動かせる | ない | 起動の時間が拡張の数で延びない（ADR-0006） |
| 拡張の自動の更新 | 公開から 12 時間待つ。段階の割合は**未検証** | 24 時間待ち、その後 10% → 50% → 100% と広げる | 乗っ取りの被害を狭める（ADR-0007） |
| 空の窓の信頼 | 既定で信頼 | 制限 | 1 つのファイルを開いただけで実行を許さない（ADR-0005） |
| 計測 | 設定で止める | 同意した人だけ | 開発者の信頼（ADR-0013、P3） |
| AI のコマンドの許し | 型の規則で自動の許しを作れる。全部を許す段もある | 全文の一致と、この会話の間だけ。「全部許す」を持たない | 先頭の一致は抜け道が多い（ADR-0012） |
| AI のコマンドのサンドボックス | 既定は切。入れても通信は既定で開いている | 既定で入れ、通信を断つ | 許した 1 行の先を抑える（ADR-0059） |
| AI のコマンドが変えたファイル | 控えは戻さない | Git が知る範囲で、同じ一覧で見せて戻せる | 何が変わったかを 1 か所で見る（ADR-0058） |
| 折り返しとキーの解決の場所 | **未検証** | `main` | 本文と同じバージョンで決める（ADR-0019、ADR-0021） |
| 構文の木 | 画面のスレッドで少しずつ（2017 年の記事） | 別のプロセス | 文法の欠陥を打鍵から離す（ADR-0027） |
| 文字コード | 読めない文字の扱いは**未検証** | 開く時に往復を確かめ、戻らなければ読み取り専用 | 変えていない所を壊さない（ADR-0017） |
| Git で捨てた変更 | ゴミ箱に入らず、戻せる保証はない | 7 日の控えから戻せる | 戻せない操作を減らす（ADR-0055） |
| 端末の列の解釈、起動し直した後の出力 | 解釈の場所は**未検証**。前の出力を戻せる | `pty-host` で解釈し、出力は戻さない | 出力は信用しない入力で、秘密も含む（ADR-0049） |
| 信頼の重なり | 親の信頼が子に効き、子だけは外せない | 子だけを制限にでき、同じパスの別のフォルダーにはたずね直す | 置き換えで信頼を盗ませない（ADR-0074） |
| 説明の文の画像とコマンドのリンク | 出せる | 動かさない | 外への漏れと、押させる罠を防ぐ（ADR-0077） |
| 補完 | 確定の文字で決まる。答えた組で止まることがある | 確定の文字は既定で切。答えた全部を合わせる | 意図しない確定を減らす（ADR-0046、ADR-0047） |
| 設定の重ね方 | 言語ごとの値が、層をまたいで勝つ | 同じ層の中でだけ勝つ。表の値を混ぜない | 効いている値を説明できる（ADR-0024） |
| 1 つの窓のフォルダー | 複数を開ける | 1 つだけ | 信頼と設定の持ち主を 1 つにする（ADR-0025） |
| 組織の設定 | 決めた項目を、組織の値で上書きする | 狭める項目だけ | 同意と許しを、他人が代わりに与えない（ADR-0026） |
| 表示の言語 | 言語の拡張を入れ、再起動する | 日本語と英語を同梱し、その場で替える | 最初から使える |
| 計測の識別子 | ネットワークの部品の番号のハッシュを使う | 無作為の数だけ | 端末を追えないようにする（ADR-0013） |
| 失う編集の量、保存の比べ | 値は書かれていない（**未検証**） | 上限を値で約束し、いつも中身のハッシュで比べる | 約束を試験できる形にする（ADR-0008、ADR-0036） |

## 2. 規模の段階

利用者の数はサービスの負荷を、手元の大きさはアプリの負荷を決める。2 つは別に育つ。

**サービス**：

| 段階 | 月の端末 | 日の端末 | 拡張の数 | 拡張の取得 | 送り出し | 要求 | 計測 | 構成 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1（MVP） | 3 万 | 1 万 | 200 | 月 180 万回 | 月 約 11 TB | 平均 1.4 件/秒、最大 15 件/秒 | 日 60 万件 | 東京の 1 リージョン。配布は CDN と S3 |
| S2 | 50 万 | 17 万 | 5,000 | 月 3,000 万回 | 月 約 100 TB（差分の配布つき。差分が全体の 4〜5 割の大きさとした） | 最大 250 件/秒 | 日 1,000 万件 | 差分の配布、検索の専用の索引、審査の人を増やす |
| S3 | 500 万 | 170 万 | 5 万 | 月 3 億回 | 月 約 1 PB | 最大 2,500 件/秒 | 日 1 億件 | 複数の CDN、大阪の DR から東京と大阪の両方で受ける形へ |

- すべて本システムの想定である。1 人 30 個の拡張、拡張 1 つ月 2 回の更新、1 回 1 MB、アプリの更新 月 2 回・1 回 150 MB と置いた（CEF の最小の配布だけで、圧縮して 106〜143 MB ある。[CEF の配布](https://cef-builds.spotifycdn.com/index.html)）。拡張：3 万 × 30 × 2 ＝ 180 万回・1.8 TB。アプリ：3 万 × 2 × 150 MB ＝ 9 TB。新しい導入（月 3,000 台）で約 0.5 TB。
- 要求は、日の端末 1 万 × 12 回（止める一覧 8、拡張の目録 2、アプリの目録 2）＝ 日 12 万回。ほとんどを CDN が返し、`registry-api` には検索と公開だけが届く。
- 計測は、同意 3 割 × 1 万 × 200 件。大きさは `cef-update-poc` と `ext-runtime-poc` で直す。

**手元**：

| 段階 | 1 つのファイル | フォルダーのファイル | 入れた拡張（同時に動く） | カーソル | 開いた文書 | 言語サーバー |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | 50 MB まで全機能、512 MB まで限定 | 10 万（合計 2 GB） | 50（20） | 1 万 | 100 | 4 |
| S2 | 512 MB まで全機能の一部 | 50 万 | 100（40） | 1 万 | 300 | 8 |
| S3 | 数 GB を読み取り専用で | 200 万（部分の索引） | 200（80） | 1 万 | 1,000 | 16 |

- 上限を超えたら、固まらずに、何を切ったかを示す。手元の大きさは `large-workspace-poc` で確かめる。

### 2.1 費用のモデル

手元の計算は利用者の機械が払う。サービスの費用は、送り出しでほぼ決まる。

```
月の原価 = 送り出し（アプリの大きさ × 更新の回数 × 端末 ＋ 拡張）
         ＋ レジストリ（Fargate・Aurora の最小の構成）
         ＋ 検査（公開の回数 × 隔離した実行の時間）＋ 審査の人の時間
         ＋ 計測の保管 ＋ 署名・公証の費用
```

| 部品（S1） | 月の見込み（USD） | 備考 |
| --- | --- | --- |
| 送り出し 約 11.3 TB | 約 1,140 | 最初の 1 TB は無料、次の 9 TB は 1 GB 0.114 USD（[料金](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)）で約 1,030。10 TB を超え 50 TB までは 0.089 USD（AWS の価格の API、2026-12-23）で、1.3 TB 分が約 115 |
| `registry-api`・`registry-scan`（Fargate） | 約 400 | **未検証** |
| Aurora | 約 300 | **未検証** |
| 検査のエンジンと隔離した実行 | 約 300 | 月 400 回の公開。**未検証** |
| 計測とログ | 約 200 | **未検証** |
| KMS、WAF、監視など | 約 150 | **未検証** |
| OS の署名と公証の契約 | 約 50 | **未検証** |
| 合計 | 約 2,540（端末 1 台 約 0.085 USD） | ±50%。審査の人の時間と、下の CI は含まない |
| （別枠）CI | 約 3,300 | 非公開のリポジトリで GitHub の用意した機械を使う場合。macOS が 8 割（[infrastructure.md](infrastructure.md) の 4.7 節）。実機 9 台（予備を含む）と署名用の部屋の費用は見積もっていない。リポジトリを公開にすれば標準の機械は無料になるが、S1 は非公開で始める（P14。2026-12-23 に PM が決定） |

- 送り出しの 8 割はアプリの更新である。CEF を選んだ費用がここに出る。S2 では差分の配布を前提にする。
- AI の費用は、利用者と提供者の間にある（P4）。中継して売るなら、この表は桁が変わる。

## 3. 非機能要件

**基準の機械**（どちらも 60 Hz の画面、電源につなぐ、ほかのアプリは閉じる）：

| 名前 | 構成 |
| --- | --- |
| `ref-mac` | MacBook Air（M2、8 コア、16 GB、SSD）、macOS の 1 つ前のメジャーバージョン |
| `ref-win` | ノート PC（Core i5-1235U 級、16 GB、NVMe の SSD）、Windows 11、既定のウイルス対策を有効 |

**標準の負荷**：1 万行の TypeScript と日本語の Markdown を開き、拡張 20 個、言語サーバー 2 つ、端末に毎秒 10 MB の出力、Git の状態の更新が動いている。

数値は、測る前の仮定である。「確かめる」の PoC で直す。

| ID | 項目 | S1 の目標 | 測り方 | 確かめる |
| --- | --- | --- | --- | --- |
| NFR-001 | 打鍵 | 標準の負荷で、処理の時間（`renderer` が受けてから。CEF の画面のスレッドを通る段 0 は含まない）p95 8ms・p99 16ms。画面に出るまで p95 33ms・p99 50ms | 段ごとの印。1 回の試験で 1,000 打 × 10 回。リリースの前は光のセンサーで較正 | `keystroke-latency-poc` |
| NFR-002 | 拡張の影響 | 毒の拡張を足した時の、打鍵の処理の p99 の悪化 1ms 以内 | 拡張なしと交互に測る | 同上 |
| NFR-003 | 起動 | 文書 5 つを戻し、打てるまで p95 1.5 秒（OS の起動の直後）、0.7 秒（2 回目） | プロセスの開始から、最初の打鍵が描かれるまで。各 50 回 | `ui-shell-poc` |
| NFR-004 | メモリと待機 | 1 窓・10 万ファイル・拡張なしで全プロセスの合計 700 MB。拡張 20 個で足す分 600 MB。操作のない時の CPU 平均 1% 以下 | OS の計測。30 分の後 | `ui-shell-poc`、`ext-runtime-poc` |
| NFR-005 | 失わない | ADR-0008 の表の上限を超える消失 0（[ADR-0035](../decisions/0035-recovery-log-format-and-base.md) の 1 つの例外を除く）。黙った上書き 0 | 異常終了の注入 10 万回、競合の表 | `durability-poc` |
| NFR-006 | 大きなファイル | 50 MB の最初の画面 p95 1 秒。512 MB は限定で 3 秒。打鍵は NFR-001 のまま | 合成のファイル | `text-buffer-poc` |
| NFR-007 | フォルダー全体の検索 | 10 万ファイル・2 GB で、最初の結果 p95 500ms、全部 5 秒（OS のキャッシュなし） | 固定のリポジトリと 20 の検索の語 | `large-workspace-poc` |
| NFR-008 | 拡張の隔離 | 権限の外の操作 0。`extension-host` の異常終了から戻るまで p95 3 秒。その間の編集の停止 0 | 拒否の側の試験、停止の注入 | `ext-runtime-poc` |
| NFR-009 | 言語機能 | 古い書き換えの適用 0。サーバーの停止で編集が止まる時間 0 | `lsp-sim` | — |
| NFR-010 | レジストリ | 配布（CDN）月間 99.9%、公開と検索 月間 99.5%。署名の合わない導入 0。止める一覧が、つながった端末の 95% に 2 時間以内 | 外からの見張り、訓練。届きは要求の割合で数える（[ADR-0080](../decisions/0080-service-sli-without-device-ids.md)） | `registry-scan-poc` |
| NFR-011 | 更新 | 起動しない見本からの戻し 100%。Chromium の重大な修正の公開から 7 日以内に出し、14 日で動いている端末の 90% | リリースの試験、目録の取得の集計 | `cef-update-poc` |
| NFR-012 | AI の編集 | 許しのない操作 0。戻しのバイト単位の一致 100%。人の編集の消失 0 | 注入の試験、性質ベーステスト | `agent-sandbox-poc` |
| NFR-013 | 秘密 | 本文・パス・打った文字が、計測・異常終了の記録・ログの送信に出た件数 0 | 見張りの文字列 | — |
| NFR-014 | 入力と読み上げ | WCAG 2.2 AA。IME の文字の欠け・二重 0。主な操作が VoiceOver・NVDA・Narrator でできる | 自動の再生と手の試験 | `ime-a11y-poc` |
| NFR-015 | サービスなし | 全サービスを止めて、編集・保存・検索・端末・Git・入れた拡張が動く | ネットワークを切った端から端までの試験 | — |

## 4. 技術スタック

| 層 | 選んだもの | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 核 | Rust。純粋な crate（`text-buffer`、`edit-core`、`keymap`、`view-diff`、`recovery-log`、`lsp-client`、`trust-gate`、`agent-policy`） | GC の停止がない。スナップショットをスレッドで安全に渡せる（ADR-0001） | 画面も OS もなしに、数秒で性質ベーステストを回せる。競合をコンパイラが止める |
| 画面 | TypeScript と、CEF の上の DOM。画面の部品は小さな自作のもの | 2 つの OS で同じエンジン。IME と読み上げ（ADR-0004） | 学習のデータが多い。DOM の写しで、画面の違いを文字で確かめられる |
| 画面と核の間 | `ui-protocol`。Rust の型から TypeScript の型を生成 | 往復を 1 回に保つ | 食い違いが型の誤りになる |
| 画面の側と実行の側の間 | `exec-protocol`。Protocol Buffers、機能の交渉つき | リモート開発の備え（ADR-0001） | 遅れと切断を注入した模型で試せる |
| 構文の色 | tree-sitter。文法の字句の処理を WASM で動かす（第三者の部品と認め、替えられる境界で包む。[ADR-0029](../decisions/0029-tree-sitter-provenance-and-engine-boundary.md)） | 変わった所だけ解析できる。文法の誤りが `main` を落とさない | 文法ごとの見本と期待の色を、機械で比べられる |
| 拡張 | Wasmtime、Component Model、WIT（ADR-0006） | 何も渡さない所から始まる | API の正本が 1 つの型の定義で、差分を機械で検査できる |
| 検索 | Rust の `ignore`・`regex`・`grep-searcher` などの crate | 第三者の汎用の部品。速く、別のプログラムを起動しない | 結果を素朴な実装と比べられる |
| Git | 利用者の機械の Git をコマンドで使う | 設定、認証、hook の振る舞いが端末と同じになる。詳細は git の領域 | 同じ操作を端末で再現して調べられる |
| 端末 | macOS は pty、Windows は ConPTY。画面の解釈は自作 | OS の入口だけを使う（ADR-0001） | 制御の列の記録を、再生して比べられる |
| サービス | TypeScript（Hono + Zod）、Aurora PostgreSQL、S3、CloudFront、Fargate | ほかの題材と同じ | 題材をまたいで、同じ道具で検証できる |
| 署名 | TUF の形の目録、AWS KMS とオフラインの root の鍵 | 巻き戻しと凍結を防ぐ（ADR-0007） | 公開の仕様から、拒否の側の試験を作れる |
| フラグ | アプリは同梱の `release.*`、サービスは AWS AppConfig | アプリの振る舞いを、裏で変えない | どのバージョンで何が動くかが、番号だけで決まる |
| テスト | proptest、cargo-fuzz、loom、`lsp-sim`・`fs-sim`・`ext-sim`、Playwright（開発の道具だけ） | [quality.md](../quality.md) | 外のプログラムなしに、遅れと異常終了を再現できる |

## 5. 主な決定

0014 以降の ADR は、領域ごとに各文書の頭に並べた。どれも `proposed`（2026-12-23。人の承認を待つ）。一覧は [decisions/README.md](../decisions/README.md) にある。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-stack-process-model-and-original-parts.md) | Rust の核と、CEF の上の Web の画面。役割ごとのプロセスに分け、画面の側と実行の側の境界を引く。Microsoft の部品を、使う・使わないに分類する |
| [0002](../decisions/0002-text-buffer-and-versioning.md) | 本文は自作の不変の rope。中は UTF-8 の位置、LSP の境界だけ UTF-16。書くのは 1 つのスレッドで、ほかはバージョンつきで頼む |
| [0003](../decisions/0003-keystroke-path-and-latency-budget.md) | 打鍵の経路は 6 段・8ms。手前の段 0（CEF の画面のスレッド）も見張る。拡張・LSP・ディスク・ネットワーク・構文の解析を待たない。割り込みの API を作らない |
| [0004](../decisions/0004-rendering-ime-and-accessibility.md) | 見える行だけを DOM で描く。入力は EditContext。読み上げに同じ本文を渡す |
| [0005](../decisions/0005-workspace-trust.md) | 信頼するまで、フォルダーの中身が決める実行を全部止める |
| [0006](../decisions/0006-extension-isolation-permissions-and-api.md) | 拡張は WASM の部品。権限は宣言制、資源に上限。API は足すだけで、大きい番号を 3 年並べる |
| [0007](../decisions/0007-extension-registry-supply-chain.md) | 自前のレジストリ。TUF の形の署名、公開の前の検査、24 時間の待ちと段階の更新、止める一覧 |
| [0008](../decisions/0008-durability-save-and-crash-recovery.md) | 変更の追記の記録で復元する。保存は指紋を比べて置き換え。外の変更を黙って上書きしない |
| [0009](../decisions/0009-lsp-versioned-requests-and-stale-results.md) | LSP の結果は、種類ごとの表で、使う・ずらす・捨てる。古い書き換えは当てない |
| [0010](../decisions/0010-agent-boundaries.md) | 作り手の AI エージェントを、署名・公開・取り下げ・安全の表・予算の値から外す。人の承認が要る署名と、証拠で自動の署名を表で分ける |
| [0011](../decisions/0011-app-update-and-rollback.md) | 段階の自動更新。起動できなければ、手元の 1 つ前に自動で戻す。Chromium の重大な修正は 7 日以内 |
| [0012](../decisions/0012-ai-agent-edits-and-commands.md) | AI の編集は、控えを取って当て、後から見せて戻せる。コマンドは毎回許しを得てサンドボックスで動かす |
| [0013](../decisions/0013-telemetry-and-privacy.md) | 計測は同意した人だけ。自由な文字列を送れない型にする |

関係する他の題材の設計（参照するだけで、設計し直さない）：

| 題材 | 参照するもの |
| --- | --- |
| Linear | 打鍵の経路の測り方（[ADR-0018](../../../linear/docs/decisions/0018-render-path-and-latency-budget.md)）、キーの割り当てと IME（[ADR-0017](../../../linear/docs/decisions/0017-keymap-command-menu-and-ime.md)）、遅れの CI の関門（[ADR-0055](../../../linear/docs/decisions/0055-ci-gates-latency-convergence-ime.md)） |
| Figma | 拡張をサンドボックスで動かす別の形（[ADR-0037](../../../figma/docs/decisions/0037-plugin-sandbox-quickjs-wasm.md)）、隠した textarea での入力（[ADR-0017](../../../figma/docs/decisions/0017-text-input-via-hidden-textarea.md)。`TextInputBridge` の予備） |
| Shopify | Wasmtime の上限（[ADR-0008](../../../shopify/docs/decisions/0008-extension-sandbox-wasm.md)）、API の番号の寿命（[ADR-0076](../../../shopify/docs/decisions/0076-api-runtime-version-lifecycles.md)） |
| Dropbox | デスクトップのアプリの署名と段階の配布（[ADR-0052](../../../dropbox/docs/decisions/0052-client-signing-staged-rollout-and-minimum-version.md)）、手元の変化の見つけ方（[ADR-0015](../../../dropbox/docs/decisions/0015-local-change-observation-and-move-detection.md)） |
| UNIX 系 OS | 追記の記録と再生、電源断の注入（[ADR-0008](../../../unix-like/docs/decisions/0008-own-filesystem-with-metadata-journal.md)）、端末の行の規律（[ADR-0091](../../../unix-like/docs/decisions/0091-line-discipline-in-interrupt-context.md)） |
| GitHub | OIDC による短い期限の資格（[ADR-0026](../../../github/docs/decisions/0026-actions-oidc-provider.md)） |
| Auth0 | パスキー（[ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md)）、秘密を含まない計測の型（[ADR-0061](../../../auth0/docs/decisions/0061-secret-free-telemetry.md)） |
| Netskope | 署名の境界を別のアカウントに置く形（[ADR-0034](../../../netskope/docs/decisions/0034-bundle-signing-sequence-and-distribution.md)） |

## 6. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **予算が合わない。** 画面と核の往復と DOM の更新で、8ms を超えるおそれがある。最初に `keystroke-latency-poc` で測る。だめなら、本文の一部を画面の側に置くか、描画を替える。
- **CEF に縛られる。** 配布の大きさ、脆弱性の修正の追いかけ、Rust の結び付けの保守。`ui-protocol` で画面を切り離し、替えられるようにする。
- **拡張が集まらない。** 本家の拡張が使えず、WASM の作者は少ない。MVP の言語機能を、第三者の言語サーバーをつなぐ小さな拡張だけで成り立たせる。
- **重い権限が普通になる。** 言語サーバーを入れる拡張は、必ず `process` を持つ。利用者が慣れて、読まずに許す。公式の検査の厚さと、表示の言葉で抑えるが、残る。
- **信頼した後は守れない。** 端末、言語サーバーは、利用者の権限で動く。
- **AI の確認の疲れ。** 毎回の確認は、いずれ読まれなくなる。許した割合と考えた時間を（同意した人で）測り、P5 で見直す。
- **異常終了の悪化に気付くのが遅れる。** S1 の台数では、異常終了が 1.5 倍になっても、段階の配布の数字では半分しか見つからない（[ADR-0070](../decisions/0070-rollout-judgement-with-small-samples.md)）。社内の 48 時間と、初めて見る異常終了の組で補う。
- **2 つの OS の差。** ファイルの名前の大小、パスの長さ、ロック、監視の知らせ、端末。Windows で開いているファイルは置き換えられないことがある。各領域で表にする。
- **LSP の外の拡張の仕様。** 言語サーバーの多くは、本家に向けた独自の項目を持つ。標準の範囲だけでは機能が欠ける言語がある。

### 残る未解決事項（2026-12-23）

| 項目 | いつ・どう決めるか |
| --- | --- |
| 法務の確認待ち（L1〜L8） | [intent.md](../intent.md)。結論まで、挙げた spec を承認しない |
| PM の判断待ち（P1〜P14） | [intent.md](../intent.md)。関係する Epic の spec の前 |
| 打鍵の予算、画面の土台、本文の構造 | E1 の PoC（`keystroke-latency-poc`、`ui-shell-poc`、`text-buffer-poc`） |
| EditContext か、隠した textarea か | E4 の前の `ime-a11y-poc` |
| TypeScript の拡張が実用になるか | E9 の前の `ext-runtime-poc` |
| AI のコマンドのサンドボックスの作り方（特に macOS） | E16 の前の `agent-sandbox-poc` |
| tree-sitter の文法ごとの条件 | 法務の確認待ち（L4）。結論まで E8 の spec を始めない（ADR-0029） |
| ビルド B と署名の Mac を置く場所 | Ops。E15 の前。それまでは ADR-0086 の仮の扱い（[open-decisions](../../../../docs/open-decisions.md) の DOC-057） |

## 7. 領域の文書

下の表の 1 行ごとに 1 つの文書がある。ADR は、下の表の番号の範囲の中で採番する（範囲の外に出るときは、この表を先に更新する）。0018・0023・0044・0062・0068 は空きで、その領域の追加に使う。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [editor-core.md](editor-core.md) | rope の節と葉、`Transaction`、取り消しの単位と履歴、複数のカーソル、印、写しの配り方、文字コードと改行、文書の中の検索 | 0014–0018 | QA | E3 |
| [rendering-and-input.md](rendering-and-input.md) | 見える行の描画、折り返し、`ui-protocol`、EditContext と IME、読み上げ、キーの割り当て、差分の画面 | 0019–0023 | QA | E4 |
| [workbench-and-settings.md](workbench-and-settings.md) | プロセスの起動と見張り（`supervisor`）、窓と区画、コマンドの一覧、設定の層と安全の印、組織の設定、キーの設定、表示の言語、画面の状態の保存 | 0024–0026 | PM、QA | E2 |
| [syntax-highlighting.md](syntax-highlighting.md) | tree-sitter の文法の WASM、変わった所だけの解析、色の対応、入れ子の言語、期限と大きな行、意味の色との重ね方 | 0027–0029 | QA | E8 |
| [workspace-and-files.md](workspace-and-files.md) | `workspace-host`、`exec-protocol`、ファイルの一覧と操作、監視と溢れ、除外、名前の大小と長さ、フォルダー全体の検索と置き換え | 0030–0034 | QA | E5、E7 |
| [durability-and-recovery.md](durability-and-recovery.md) | 復元の記録の形、`safe-save`、指紋、競合の表と画面、ネットワークのドライブ、閉じ方と戻し方 | 0035–0038 | QA、Ops | E6 |
| [extension-host-and-api.md](extension-host-and-api.md) | WIT の API、有効化、資源の上限、宣言の画面、秘密と状態の保存、拡張の SDK とデバッグ、互換の試験 | 0039–0044 | QA、PM | E9 |
| [language-features.md](language-features.md) | `lsp-client`、サーバーの起動と監視、種類ごとの表、補完の画面と順位、診断の一覧、複数のサーバーの重なり | 0045–0048 | QA | E11 |
| [terminal.md](terminal.md) | pty と ConPTY、制御の列の解釈、画面の描画、大量の出力の抑え、履歴、シェルとの連携、リンクの安全 | 0049–0052 | QA、セキュリティ | E12 |
| [git.md](git.md) | Git のコマンドの使い方、状態の更新、差分とステージ、競合の画面、認証の受け渡し、危ない設定の抑え | 0053–0056 | QA、セキュリティ | E13 |
| [ai-agent-editing.md](ai-agent-editing.md) | 番のステートマシン、道具、`agent-policy`、控え、確認の画面、コマンドのサンドボックス、提供者のアダプター、注入の試験（法務の L7） | 0057–0062 | QA、セキュリティ、PM、法務 | E16 |
| [extension-registry.md](extension-registry.md) | 公開者と認証、名前の規則、公開の状態、検査、審査、TUF の役割と鍵、段階の更新、通報と取り下げ、検索（法務の L3・L5・L8） | 0063–0068 | セキュリティ、Ops、法務 | E14 |
| [app-update-and-delivery.md](app-update-and-delivery.md) | `updater`、起動の確かめと戻し、段階、OS の署名と公証、CEF の更新、差分の配布（S2）、CI/CD、再現できるビルド、同梱物の表示（法務の L4・L6） | 0069–0073 | Ops、QA、法務 | E15 |
| [security-and-workspace-trust.md](security-and-workspace-trust.md) | 脅威モデル、`trust-gate`、`spawn-guard`、権限の表、資格の保管、`renderer` のサンドボックスと CSP、鍵の台帳、脆弱性の報告 | 0074–0077 | セキュリティ | E10 |
| [telemetry-and-observability.md](telemetry-and-observability.md) | `telemetry-schema`、同意、異常終了の記録、手元の性能の記録、サービスの計測、拡張の負荷の表示（法務の L1・L2） | 0078–0080 | Ops、法務 | E17 |
| [performance-and-capacity.md](performance-and-capacity.md) | 基準の機械と実物の計測、標準の負荷、CI の関門、メモリの内訳、手元の上限の表、サービスの容量と費用 | 0081–0083 | QA、Ops | E1、E17 |
| [infrastructure.md](infrastructure.md) | AWS のアカウントとネットワーク、署名の境界、CDN、DR（大阪）、段階を上げる基準、macOS と Windows の CI の実行環境 | 0084–0086 | Ops、セキュリティ | E1、E14 |
| [testing-and-simulation.md](testing-and-simulation.md) | `lsp-sim`・`fs-sim`・`ext-sim`、異常終了の注入、IME の再生、画面の試験、手の試験の表、エージェントの確認ループの道具 | 0087–0089 | QA | E1 |
| [data-model.md](data-model.md)・[data-model/](data-model/) | データモデルの正本：手元の置き場と書く者、復元の記録、控え、レジストリの Aurora、署名の境界、計測 | なし（決めたことは 0034・0067・0073） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計の工程ごとの「決定」の記録。工程 4 に渡すデータモデルの項目の一覧 | なし | なし | なし |

- 範囲を決めたときに、`decisions/` に 0014 以降の番号がないことを確かめた（2026-12-23）。
- 後の Epic（リモート開発、DAP など）の ADR は 0090 から採番する。

## 8. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。E1〜E17 が MVP（S1）。

| Epic | 目的 |
| --- | --- |
| E1 | 計測と試験の土台：基準の機械、打鍵の計測、模型、2 つの OS の CI、最初の PoC |
| E2 | 殻：CEF、プロセスの管理、窓、コマンド、設定 |
| E3 | 編集の核：本文、取り消し、複数のカーソル |
| E4 | 描画・入力・IME・読み上げ |
| E5 | ワークスペース：ファイル、監視、`exec-protocol` |
| E6 | 失わない編集：復元の記録、保存、競合、控えの置き場 |
| E7 | フォルダー全体の検索と置き換え |
| E8 | 構文の色 |
| E9 | 拡張のホストと API |
| E10 | 信頼と安全 |
| E11 | 言語機能（LSP） |
| E12 | 統合の端末 |
| E13 | Git の基本の操作 |
| E14 | 拡張のレジストリ |
| E15 | アプリの更新と配布 |
| E16 | AI エージェントの編集 |
| E17 | 計測と S1 の判定 |
| 後の Epic | E18 リモート開発、E19 デバッガー、E20 ノートブック、E21 実時間の共同編集、E22 ブラウザ、E23 設定の同期 |
