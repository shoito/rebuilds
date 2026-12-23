# AGENTS.md — Browser Run

AI のエージェントと自動化のコードに、クラウドの上のブラウザを貸すサービスの再構築の設計。リポジトリ共通のルールはルートの [AGENTS.md](../../AGENTS.md) にある。このリポジトリには設計だけを置き、実装は Browser Run の再構築の開発リポジトリで行う（[リポジトリ共通の ADR-0005](../../docs/decisions/0005-design-record-repository.md)）。

この題材には「エージェント」が 2 種類いる。**作り手のエージェント**（この文書の読み手）と、**借り手のエージェント**（貸したブラウザを使う、顧客のもの）である。文書では、どちらかが分かるように書く。

## 最初に読むもの

- [docs/intent.md](docs/intent.md) — 何を、なぜ作るか。法務の確認待ち（L1〜L11）と PM の判断待ち（P1〜P24）
- [docs/architecture/README.md](docs/architecture/README.md) — 全体像、流れ、規模、領域の計画
- 触る領域の文書（`docs/architecture/` の 18 本。一覧は architecture/README.md の 7 節）と、統合の記録 [design-log.md](docs/architecture/design-log.md)
- [docs/decisions/](docs/decisions/README.md) — ADR。特に 0002（破られた段の表）、0006（送り先）、0007（秘密）、0008（操作権）、0013（エージェントの境界）
- [docs/quality.md](docs/quality.md)・[docs/roadmap.md](docs/roadmap.md)・[docs/runbooks/](docs/runbooks/README.md)

## この題材に固有の規則（開発リポジトリで守る）

### 本家の実装と名前

- 本家の運営者の製品（Workers、Durable Objects、Containers、workerd、R2 など）と、本家が配る Puppeteer・Playwright の派生を、核にも依存にも使わない（ADR-0001、[リポジトリ共通の ADR-0007](../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。
- Chromium は、改造せずに使う第三者の部品である。エンジンを直して問題を解かない（ADR-0001）。
- 名前は `<Brand>`・`<brand>` で書く（[リポジトリ共通の ADR-0006](../../docs/decisions/0006-brand-neutral-identifiers.md)）。

### VM の中を信じない

- VM から来た値（URL、オリジン、時刻、件数、心拍）で、課金・認可・送り先を決めない（ADR-0002、ADR-0012）。
- VM を使い回さない。同じテナントでも、同じ利用者でも使い回さない。例外は、クロールの同じジョブの同じオリジンだけ（ADR-0003）。
- VM の中に、長く使う資格情報と署名の鍵を置かない。メタデータの経路を開けない（ADR-0002、ADR-0011）。
- VM と外の道は、vsock と `egress-proxy` への網の 2 本だけ。UDP を通さない。足すには ADR が要る（ADR-0006）。
- vsock・CDP・`CONNECT`・robots.txt は、信頼しない入力として、大きさと深さと時間の上限を守って解析する。核の crate で `unsafe` を使わない。

### 中継と関門

- CDP の命令は、表にあるものだけを通す。サイトやクライアントが動かないことを理由に、表を広げない（ADR-0005）。
- 送り先の判定は `egress-proxy` だけに書く。CDP の `Fetch` での検査を、守りとして数えない（ADR-0006）。
- `egress-proxy` が止まったら、通さない。直接の経路を作らない（ADR-0006）。
- 人が操作権を持つ間、状態を変える命令を VM に届けない。見えない引き渡しでは、読むだけの命令とイベントも届けない（ADR-0008）。
- 承認の API は、人のサインインだけを受ける。MCP の道具や API キーで承認できるようにしない（ADR-0010）。
- 「プロンプトインジェクションを防ぐ」「安全なブラウザ」と書かない。何が止まり、何が止まらないかを書く（ADR-0010）。

### 秘密と個人のデータ

- CDP と MCP の本文、URL の問い合わせの文字列、見出しの値、秘密の値を、ログ・トレース・エラーに書かない（ADR-0007）。
- 新しい出口（ログ、応答、知らせ、記録）を足したら、漏れの経路の表に行を足す。
- 画面の記録は、ページが偽造できる。監査の根拠にするのは、操作の記録だけ（ADR-0009）。
- 顧客の記録・画面・ページの文字を、作り手のエージェントに読ませない（ADR-0013）。

### 相手のサイト

- クロールの速さは、全テナントの合計で数える。テナントごとの数にしない（ADR-0011）。
- 名乗りを消す設定、IP を替えて制限を避ける機能、CAPTCHA と bot の対策を越える機能を作らない（ADR-0011）。
- 試験で外のサイトを開かない。`site-sim` を使う。

### 上限と課金

- テナントの上限は 429、本システムの不足は 503。混ぜない（ADR-0012）。
- 終わりが分からないときは、最後の心拍までで締める。多く請求する側に倒さない（ADR-0012）。

### 運用

- 作り手のエージェントは、本番に経路を持たない（ADR-0013）。
- 許可の一覧・送り先の判定・操作権・伏せ方の規則をフラグにしない。
- フラグの名前：`release.*` は kebab-case、`ops.*` は snake_case（止めるだけに使い、開けるのは 2 人の承認）、`legal.*` は法務の結論を入れる値。
- 法的に未決の値を、コードに決め打ちしない。法務の結論が出るまで、本番の値を有効にしない。

## このリポジトリでの規則

- ADR を追加・更新したら、`docs/decisions/README.md` の一覧を `npm run adr-index` で生成し直す。
- 領域の文書で ADR を起票するときは、[architecture/README.md](docs/architecture/README.md) の 7 節の番号の範囲の中で採番する。
- 本家の振る舞い・数値を書くときは、出典と確認日を付ける。確かめられないものは「未検証」と書く。違う振る舞いを選んだら、architecture/README.md の 1.4 節の表に行を足す。
- 新しい機能を足す設計では、ADR-0002 の段の表のどの行に触れるかを書く。
- 他の題材の設計を参照し、設計し直さない（architecture/README.md の 5 節）。
- 法令に関わる項目は、枠組みだけを書き、結論を書かない。intent.md の L の番号を付ける。
