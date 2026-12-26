# Architecture: Figma

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く。ファイルの一覧と ADR の番号の範囲は 8 節にある。品質は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md)、データモデルの正本（表・列・キー・ER 図・プロパティの番号）は [data-model.md](data-model.md) と [data-model/](data-model/identity.md) の下にある。用語は[前提知識の資料](https://shoito.github.io/rebuilds/systems/figma/docs/primer/index.html#glossary)の用語集にある。

## 1. 全体構成

### 1.1 コンテキスト

```
 デザイナー・開発者・PM（ブラウザ）          共有リンクで見る外部の人
            │                                       │
            ▼                                       ▼
 ┌─────────────────────────── Figma の再構築 ───────────────────────────┐
 │  エディタ（WASM のエンジン＋UI）・ファイルの一覧・コメント・共有       │
 └──────────────────────────────────────────────────────────────────────┘
        │                │                 │                  │
        ▼                ▼                 ▼                  ▼
   メールの送信     決済（プランの課金）  フォントの提供元     IdP（SAML・OIDC。MVP の範囲外）
```

### 1.2 コンテナ

ブラウザからの 3 つの経路（API、WebSocket、CDN）と、その先のコンテナと置き場所を示す。

```mermaid
flowchart TB
    subgraph browser["ブラウザ"]
        shell["UI のシェル（TypeScript・React）<br/>ツールバー、パネル、ファイルの一覧、コメント"]
        engine["エンジン（Rust → WASM）<br/>ドキュメントのモデル、レイアウト、<br/>描画（WebGPU / WebGL2）"]
    end
    api["API（Hono）"]
    aurora[("Aurora<br/>メタデータ、RLS")]
    realtime["Realtime<br/>メタデータの購読"]
    gw["Multiplayer Gateway<br/>接続・チケット・配信"]
    router["Router<br/>ファイル → Document Server の割り当て<br/>正本は DynamoDB の割り当てとタスクの生存、<br/>Valkey にキャッシュ"]
    ds["Document Server<br/>Rust。ファイルごとに 1 つの持ち主"]
    journal[("Journal（DynamoDB）")]
    s3[("S3<br/>チェックポイント・画像")]
    cf["CloudFront<br/>files・assets の &lt;brand&gt;usercontent"]
    sqs["SQS"]
    worker["Worker<br/>通知、掃除、検索用索引"]
    render["Render Worker<br/>書き出し・サムネイル<br/>Rust の描画をネイティブで"]

    browser -->|"HTTPS（API）"| api
    browser -->|"WebSocket（変更・在席）"| gw
    browser -->|"HTTPS（チャンク・画像・フォント。署名付き URL）"| cf
    api --- aurora
    api --- realtime
    aurora -->|"無効化の outbox"| realtime
    gw -->|"割り当てを問い合わせる"| router
    gw --> ds
    ds -->|"変更の追記（フェンス付き）"| journal
    ds -->|"定期的に"| s3
    s3 --> cf
    api --> sqs
    sqs --> worker
    sqs --> render
```

| コンテナ | 責務 |
| --- | --- |
| UI のシェル | React のパネルと画面。エンジンとは生成した型のコマンドと、フレームに 1 回のトピックごとのスナップショットでやり取りする（[ADR-0016](../decisions/0016-shell-engine-boundary.md)）。キャンバスの描画はしない |
| エンジン（WASM） | ドキュメントのモデル、変更の適用と合わせ直し（rebase）、レイアウト、ヒットテスト、描画。サーバーと同じ `doc-model` の crate を使う |
| API | 認証、組織・チーム・プロジェクト・ファイルのメタデータ、判定関数と権限チケットの発行（[ADR-0030](../decisions/0030-single-policy-engine-and-signed-capabilities.md)）、共有、コメント、バージョンの一覧 |
| Realtime | ファイルの一覧・コメント・権限などメタデータの変更を購読で配る（本家の LiveGraph に相当。[LiveGraph](https://www.figma.com/blog/livegraph-real-time-data-fetching-at-figma/)、2021-10-14。[ADR-0028](../decisions/0028-realtime-metadata-subscriptions.md)） |
| Multiplayer Gateway | WebSocket の終端、権限チケットの検証、Router に問い合わせて Document Server へ中継、Gateway ごとに 1 回届く配信を接続へ分ける（[ADR-0009](../decisions/0009-multiplayer-wire-protocol.md)、[ADR-0011](../decisions/0011-presence-and-fan-out.md)） |
| Document Server | 1 ファイルを 1 つのタスク（file actor）がメモリに持ち、変更に `seq` を振り、検証し、ジャーナルに書き、配る（[ADR-0002](../decisions/0002-central-authoritative-multiplayer.md)、[ADR-0003](../decisions/0003-journal-and-checkpoints.md)） |
| Router | ファイルと Document Server の対応を、ファイルごとの割り当て（`file_leases`、`epoch`）とタスクごとの生存（`ds_liveness`）で管理する。手放さずに落ちたファイルを回復ジョブで拾う（[ADR-0005](../decisions/0005-tenancy-and-document-routing.md)、[ADR-0047](../decisions/0047-router-task-liveness-and-file-assignment.md)） |
| Journal | 確定した変更の追記のログ。チェックポイントより後の変更を持つ。フェンスの項目で古い持ち主の書き込みを止める（[ADR-0024](../decisions/0024-journal-items-and-fencing.md)） |
| S3・CloudFront | チェックポイント（マニフェストとコンテンツハッシュで名付けたページのチャンク）、画像、フォント、書き出しの結果。ブラウザは S3 を直接読まず、判定の後に出す署名付き URL で CloudFront から読む（[ADR-0025](../decisions/0025-content-addressed-checkpoints-and-loading.md)、[ADR-0035](../decisions/0035-content-addressed-images.md)） |
| Worker・Render Worker | 通知、掃除、完全な削除、検索用索引。Render Worker は書き出しとサムネイルを、エンジンの Rust のコードをネイティブ（CPU の lavapipe）で動かして描く（[ADR-0034](../decisions/0034-export-rendering-split.md)） |

原則は 4 つ。

- **ファイルごとに持ち主は 1 つ。** 1 つのファイルの変更順序は、そのファイルを持つ Document Server だけが決める。CRDT は使わない（[ADR-0002](../decisions/0002-central-authoritative-multiplayer.md)）。
- **確定前に永続化する。** 変更は、ジャーナルに書いてから確定を返し、配る（[ADR-0003](../decisions/0003-journal-and-checkpoints.md)）。
- **同じ規則を 1 つのコードで。** 変更の適用・検証・レイアウト・描画は Rust の crate にまとめ、ブラウザ（WASM）とサーバー（ネイティブ）で同じコードを使う。一致は CI で確認する（[ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0054](../decisions/0054-wasm-native-parity-and-bundle-budgets.md)）。
- **ファイルの中身とメタデータを分ける。** ファイルの中身（ノードのツリー）はマルチプレイヤーの経路で扱い、Aurora には置かない。Aurora はメタデータ（組織、権限、コメント、バージョンの一覧）の正本で、RLS で組織を分ける（[ADR-0005](../decisions/0005-tenancy-and-document-routing.md)）。本家も、ファイル内の同時編集はマルチプレイヤー、ファイルをまたぐデータは LiveGraph と Postgres に分けている（同上の LiveGraph の記事）。

### 1.3 本家の仕様（確認したこと）

領域の文書の 2 節で確認したことの要約。確認日はすべて 2026-09-27。括弧の中の日付は記事の公開日。細部は各領域の文書にある。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 規模 | ジャーナルは 1 日 22 億件を超える変更を受け、95% を約 600ms 以内に保存する | [Making multiplayer more reliable](https://www.figma.com/blog/making-multiplayer-more-reliable/)（2022-10-20。[file-storage-and-history.md](file-storage-and-history.md) の 2 節） |
| 権威と競合 | ファイルごとのサーバーのプロセスが権威。OT は使わず、CRDT の考え方を借りる。オブジェクトのプロパティごとに、サーバーに最後に届いた値が勝つ | [How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)（2019-10-16。[multiplayer.md](multiplayer.md) の 2 節） |
| 文書の構造 | `Map<ObjectID, Map<Property, Value>>` の 2 段の対応。ツリーは親の参照をプロパティで持つ。ID はクライアントごとの ID を含め、サーバーを待たずに作る | 同上（[document-model.md](document-model.md) の 2 節） |
| 並び | 0 と 1 の間の分数を任意精度の文字列で持つ | [Realtime editing of ordered sequences](https://www.figma.com/blog/realtime-editing-of-ordered-sequences/)（2017-03-06。同上） |
| 1 ファイルの人数 | 編集と閲覧の合計 500 人、編集 200 人、カーソルの表示 200 人まで | [How many people can be in a file at once?](https://help.figma.com/hc/en-us/articles/1500006775761-How-many-people-can-be-in-a-file-at-once)（[multiplayer.md](multiplayer.md) の 2 節） |
| ジャーナルと二重の持ち主 | DynamoDB。変更にファイルごとの連番を振り、約 0.5 秒ごとにまとめて書く。書き込みは lock UUID が一致する条件付き。以前のチェックポイントは 30〜60 秒ごとのファイル全体 | [Making multiplayer more reliable](https://www.figma.com/blog/making-multiplayer-more-reliable/)（[file-storage-and-history.md](file-storage-and-history.md) の 2 節） |
| バージョン履歴 | 自動のバージョンは 30 分ごと。Starter と下書きは 30 日、有料プランはすべて。復元しても履歴を消さない | [View a file's version history](https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history)（同上） |
| 描画 | WebGL の上の自前のタイルの描画エンジン。C++ を WASM にして読み込みが 3 倍速くなった。WebGPU で始め、互換性テストに失敗したら WebGL に戻る | [Building a professional design tool on the web](https://www.figma.com/blog/building-a-professional-design-tool-on-the-web/)（2015-12-07）、[Figma is powered by WebAssembly](https://www.figma.com/blog/webassembly-cut-figmas-load-time-by-3x/)（2017-06-08）、[Figma rendering: Powered by WebGPU](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)（[rendering-engine.md](rendering-engine.md) の 2 節） |
| メモリ | タブあたり 2 GB を上限にする。ページとレイヤーを必要なときに読む | [Reduce memory usage in files](https://help.figma.com/hc/en-us/articles/360040528173-Reduce-memory-usage-in-files)（同上） |
| 権限 | 組織 → ワークスペース → チーム → フォルダー → ファイル。水準は所有者・編集・閲覧。判定は allow / deny（deny が勝つ）のポリシーの DSL | [Guide to sharing and permissions](https://help.figma.com/hc/en-us/articles/1500007609322-Guide-to-sharing-and-permissions)、[How we rolled out our own permissions DSL at Figma](https://www.figma.com/blog/how-we-rolled-out-our-own-permissions-dsl-at-figma/)（[permissions-and-sharing.md](permissions-and-sharing.md) の 2 節） |
| ファイル外のデータ | コメントや利用者は、Postgres の上の LiveGraph で配る | [LiveGraph](https://www.figma.com/blog/livegraph-real-time-data-fetching-at-figma/)（2021-10-14。[multiplayer.md](multiplayer.md) の 2 節） |
| プラグイン | QuickJS を WASM にしたサンドボックスでメインスレッドに動く。UI とブラウザの API は iframe で使う | [An update on plugin security](https://www.figma.com/blog/an-update-on-plugin-security/)（2019-10-02。[plugins.md](plugins.md) の 2 節） |

本家の送受信形式、在席の送り方、ファイルの直列化の形式は公開されていない（**未検証**）。

本家との意図した違い：

- 変更は約 20ms ごとの group commit でジャーナルに書き、書いてから確定を返す（[ADR-0003](../decisions/0003-journal-and-checkpoints.md)）。チェックポイントは変わったページだけを書く（[ADR-0025](../decisions/0025-content-addressed-checkpoints-and-loading.md)）。
- 描画とマルチプレイヤーのサーバーは Rust で書き、ブラウザ（WASM）とサーバーで同じ crate を使う（[ADR-0001](../decisions/0001-platform-and-stack.md)）。
- タブのメモリの目標を 1.5 GB にする（4 節の NFR-004）。
- 既存のデザインツールのファイル（本家の形式を含む）は読み込まない。スライド、Web サイトの公開、AI による生成は範囲外（intent の「やらないこと」）。

## 2. 主要フロー

### 2.1 編集の確定

1. クライアントのエンジンが、変更を自分のモデルに適用し、すぐに描画する。未確定の変更として持つ。
2. 変更を WebSocket で送る（続く操作は 20Hz にまとめる）。Gateway が Document Server へ中継する。
3. Document Server は、権限（編集できる接続か）とツリーの不変条件（循環がない）を確認し、`seq` を振ってメモリのモデルに適用する。
4. 約 20ms ごとに、たまった変更をまとめてジャーナルに書く（group commit）。条件は、フェンスの項目の `epoch` が自分のものと等しいことと、その `seq` の項目がまだないことの 2 つで、1 つのトランザクションで確認する（[ADR-0024](../decisions/0024-journal-items-and-fencing.md)）。
5. 書けたら、送り手に確定（`Ack`）を返し、他のクライアントに配る（Gateway ごとに 1 回）。
6. 他のクライアントは、未確定の自分の変更と同じプロパティへのサーバーの変更を、確定するまで画面に出さない（ちらつきを防ぐ。本家と同じ）。

次の図は、1〜6 の流れを、送り手のクライアント A と、同じファイルを開いている他のクライアント B について示す。

```mermaid
sequenceDiagram
  participant A as クライアント A（送り手）
  participant GW as Gateway
  participant DS as Document Server
  participant J as ジャーナル
  participant B as クライアント B
  A->>A: 変更を自分のモデルに適用し、すぐに描画する（未確定）
  A->>GW: 変更（WebSocket。続く操作は 20Hz にまとめる）
  GW->>DS: 中継
  DS->>DS: 権限とツリーの不変条件を確認し、seq を振ってメモリのモデルに適用する
  Note over DS: 約 20ms ごとに、たまった変更をまとめる（group commit）
  DS->>J: 書き込み。フェンスの epoch が自分のものであることと、その seq の項目がまだないことを、1 つのトランザクションで確認する
  J-->>DS: 書けた
  DS->>GW: Ack と、確定した変更（Gateway ごとに 1 回）
  GW-->>A: Ack
  GW-->>B: 確定した変更
  Note over B: 未確定の自分の変更と同じプロパティへの変更は、確定するまで画面に出さない
```

### 2.2 ファイルを開く

1. クライアントは API から権限チケット（60 秒・1 回だけ）を受け取り、WebSocket の最初のメッセージで送る。Gateway はチケットを確認し、Router にファイルの持ち主を問い合わせる。持ち主がなければ、Router が Document Server を割り当てる。
2. 持ち主がまだ読み込んでいなければ、Document Server は、ジャーナルのフェンスを上げてから、S3 から最新のチェックポイントを読み、ジャーナルからそれより後の変更を適用する。
3. Document Server は、ファイルの中身を送らない。**計画（`LoadPlan`：マニフェストの内容とチャンクごとの署名付き URL）と、チェックポイントより後の確定した変更（tail）だけを送る**（[ADR-0025](../decisions/0025-content-addressed-checkpoints-and-loading.md)）。
4. クライアントは、チャンクを端末のキャッシュ（IndexedDB）か CloudFront から読む。現在のページを先に読み、tail を適用して操作できるようにし、他のページは裏で読む（本家も、ページとレイヤーを必要なときに読む。[Reduce memory usage in files](https://help.figma.com/hc/en-us/articles/360040528173-Reduce-memory-usage-in-files)、2026-09-27 に確認）。以後は変更を WebSocket で受ける。
5. 数百人が同時に開いても、チャンクは CloudFront から配られ、Document Server の送信は tail だけになる。

次の図は、1〜4 の流れを示す。

```mermaid
sequenceDiagram
  participant C as クライアント
  participant API as API
  participant GW as Gateway
  participant R as Router
  participant DS as Document Server
  participant J as ジャーナル
  participant S3 as S3
  participant CF as 端末のキャッシュ・CloudFront
  C->>API: 権限チケットを受け取る（60 秒・1 回だけ）
  C->>GW: WebSocket の最初のメッセージでチケットを送る
  GW->>GW: チケットを確認する
  GW->>R: ファイルの持ち主を問い合わせる
  opt 持ち主がない
    R->>DS: Document Server を割り当てる
  end
  opt 持ち主がまだ読み込んでいない
    DS->>J: フェンスを上げる
    DS->>S3: 最新のチェックポイントを読む
    DS->>J: それより後の変更を読んで適用する
  end
  DS-->>C: LoadPlan（マニフェストの内容とチャンクごとの署名付き URL）と tail（Gateway 経由）
  C->>CF: チャンクを読む（現在のページを先に）
  C->>C: tail を適用して操作できるようにする。他のページは裏で読む
```

### 2.3 Document Server の障害

1. 持ち主のタスクの生存の記録（10 秒の期限）が切れると、猶予 2 秒後に、Router は別の Document Server に `epoch` を 1 つ上げて割り当てる（[ADR-0047](../decisions/0047-router-task-liveness-and-file-assignment.md)）。誰も開かないファイルは、回復ジョブが 5 分以内に拾う。
2. 新しい持ち主は、フェンスを上げ、2.2 の 2 と同じ手順で、最後に確定した `seq` まで戻す。古い持ち主が生きていても、フェンスで書き込みが止まる。
3. クライアントは再接続し（最初は 0〜5 秒の乱数の待ち）、確定していない自分の変更を再送する。重複は `(session_id, client_seq)` で除く。持ち主が変わったので、API のチケットを取り直す。持ち主が変わらない再接続（Gateway の喪失・入れ替え）は、Gateway が出した 60 秒の再開トークンで入り、API を通らない（[permissions-and-sharing.md](permissions-and-sharing.md) の 5.5 節）。
4. デプロイでは、Document Server はファイルを渡してから止まる（ドレイン。[ADR-0046](../decisions/0046-multiplayer-compute-on-fargate-with-drain.md)）。ファイルごとの中断は 1〜2 秒の見込み。

次の図は、1〜3 の流れを、持ち主が変わる場合について示す。

```mermaid
sequenceDiagram
  participant Old as 古い持ち主
  participant R as Router
  participant New as 新しい持ち主
  participant J as ジャーナル
  participant S3 as S3
  participant C as クライアント
  participant API as API
  participant GW as Gateway
  Note over Old,R: 生存の記録（10 秒の期限）が切れる
  R->>R: 猶予 2 秒
  R->>New: epoch を 1 つ上げて割り当てる
  New->>J: フェンスを上げる
  New->>S3: 最新のチェックポイントを読む
  New->>J: それより後の変更を適用し、最後に確定した seq まで戻す
  Old-xJ: 書き込み（生きていても、フェンスで止まる）
  C->>API: チケットを取り直す（持ち主が変わったため）
  C->>GW: 再接続（最初は 0〜5 秒の乱数の待ち）
  GW->>New: 中継
  C->>New: 確定していない自分の変更を再送する
  New->>New: 重複は (session_id, client_seq) で除く
```

持ち主が変わらない再接続（Gateway の喪失・入れ替え）では、API を通らず、Gateway が出した 60 秒の再開トークンで入る。誰も開かないファイルは、回復ジョブが 5 分以内に拾う。

## 3. 規模の段階

| 段階 | 利用者（月間） | 同時に開いたファイル | 同時接続 | 確定する変更（日） | 構成 |
| --- | --- | --- | --- | --- | --- |
| S1（MVP） | 10 万 | 1 万 | 5 万 | 5,000 万 | 1 リージョン（東京）・3 AZ。Aurora の writer 1 台＋reader。Document Server は `ds-standard` 12＋`ds-large` 3 タスク。大阪に縮小したウォームスタンバイ |
| S2 | 100 万 | 10 万 | 50 万 | 5 億 | メタデータを縦に分ける（コメント・通知を別のクラスタへ）。Document Server を AZ ごとのグループに分ける。Realtime の無効化を WAL から作る |
| S3 | 1,000 万 | 100 万 | 500 万 | 50 億 | メタデータを `org_id`・`file_id` で横に分ける（シャード）。セル構成。大阪でも編集を受ける |

- 本家の規模の目安：ジャーナルは 1 日に 22 億件を超える変更を受ける（[Making multiplayer more reliable](https://www.figma.com/blog/making-multiplayer-more-reliable/)、2022-10-20、2026-09-27 に確認）。段階 S3 の値は、これより 1 桁大きく見積もって余裕を持たせた。
- 数値の根拠と部品ごとの必要量は [capacity.md](capacity.md)、台数と段階を上げる目安は [infrastructure.md](infrastructure.md) の 8・9 節にある。どれも E12 の負荷試験前の初期見積もり。

### 3.1 費用モデル

月間の利用者 1 人と、確定する変更 100 万件の原価を、次の和で見る。部品は 1.2 節のコンテナによる。

```
利用者の月の原価 = Document Server（ファイルをメモリに持つ時間。Fargate）
                 ＋ Gateway・Router・API・Realtime（Fargate）
                 ＋ CloudFront・S3（チャンク、WASM、画像、フォントの配信と保存）
                 ＋ Aurora・Valkey（メタデータ）
                 ＋ Render Worker（書き出し・サムネイル）
確定する変更 100 万件の原価 = DynamoDB のジャーナル（書き込み、大阪への複製、TTL の削除の複製）
                            ＋ チェックポイントの S3 への書き込み
```

- S1 の本番の月額は約 48,000 USD（±50%）と見積もった（[infrastructure.md](infrastructure.md) の 11 節）。月間の利用者 10 万人で割ると、1 人あたり約 0.48 USD になる。
- 大きく効くのは DynamoDB のジャーナル（約 13,500 USD。[capacity.md](capacity.md) の 4.3 節）と CloudFront（約 4,000 USD。同 6 節）で、Document Server の計算（約 7,700 USD）が続く。ジャーナルは同じ鍵のまとめの効き目、CloudFront は端末のキャッシュの当たりの率で決まる。
- Fargate・DynamoDB・CloudFront の単価は AWS の東京の公開の価格で確認した。他の単価は**未検証**で、E12 の負荷試験と試用期間の実測で置き換える（[infrastructure.md](infrastructure.md) の 11 節）。

## 4. 非機能要件

| ID | 項目 | S1 の目標 | 備考 |
| --- | --- | --- | --- |
| NFR-001 | 同時編集の反映 | 入力から、同じファイルを開いた他の人の画面まで p99 250ms 以内（同じリージョン） | ジャーナルの書き込み（group commit）を含む。区間の予算は [multiplayer.md](multiplayer.md) の 8 節。書き込みの予算の段階に入ったファイルは対象外にし、p99 1 秒を別に見る（[ADR-0052](../decisions/0052-journal-throughput-and-hot-file-budget.md)） |
| NFR-002 | 自分の入力の反映 | 入力から自分の画面まで 1 フレーム（16.7ms）以内。サーバーを待たない | 段階の予算は [rendering-engine.md](rendering-engine.md) の 15 節 |
| NFR-003 | 大きなファイルを開く時間 | 10 万ノードの参照ファイルで、最初のページが操作できるまで p75 5 秒以内（キャッシュなし）、2 秒以内（キャッシュあり） | 参照の端末は [quality.md](../quality.md) の 2.4 節 |
| NFR-004 | メモリ | 10 万ノードの参照ファイルで、タブのメモリ（CPU の側：WASM の線形メモリ＋JS のヒープ）1.5 GB 以内。80% で警告を出す。GPU の側（タイル・画像・アトラス）はエンジンのカウントで別に 720 MB 以内 | 本家はタブあたり 2 GB を上限にしている（[Reduce memory usage in files](https://help.figma.com/hc/en-us/articles/360040528173-Reduce-memory-usage-in-files)、2026-09-27 に確認）。内訳は rendering-engine.md の 11 節（`Doc` は 200 MiB） |
| NFR-005 | フレームレート | 10 万ノードの参照ファイルのパン・ズームで、フレーム時間 p95 16.7ms 以内（60fps） | |
| NFR-006 | 耐久性 | 確定を返した編集は失わない（プロセス・ホスト・AZ の障害）。確定前に失われうる範囲は、再送で回復する | 本家の目標は「失うのは 1 秒未満」（同上の Making multiplayer more reliable） |
| NFR-007 | Document Server の障害からの回復 | 持ち主のプロセスが落ちてから、別の持ち主で編集を再開できるまで p95 15 秒以内 | 内訳は infrastructure.md の 5.4 節 |
| NFR-008 | 可用性 | 編集（ファイルを開き、変更が確定する）の月間 99.95%。メタデータの API は 99.9% | SLI は [ADR-0050](../decisions/0050-editing-slis-and-slos.md)、値の正本は [runbooks/README.md](../runbooks/README.md) |
| NFR-009 | 復旧（リージョン障害） | RPO 1 分以内、RTO 1 時間以内（大阪） | リージョンの喪失では NFR-006 の例外として 1 分までの損失を許す。失った範囲はバージョンとして取り戻す（[ADR-0048](../decisions/0048-osaka-dr-with-journal-generations.md)） |
| NFR-010 | テナント分離 | 他の組織のファイル・メタデータ、権限のないファイルの中身（サムネイルを含む）が見えるイベントは 0 件 | 経路の一覧は [permissions-and-sharing.md](permissions-and-sharing.md) の 11 節 |

## 5. 技術スタック

| 層 | 選定 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| エンジン | Rust → WASM（`wasm32-unknown-unknown`）。ドキュメントのモデル・レイアウト・描画 | [ADR-0001](../decisions/0001-platform-and-stack.md)。本家は C++ と Emscripten | ビルドの仕組みは、CMake と Emscripten の設定より Cargo のほうがエージェントにとって扱いやすい（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| GPU | 1 つのビルドに WebGPU と WebGL2。WebGPU で始め、失敗したら WebGL2 へ。自前の GPU の抽象の下に wgpu | [ADR-0004](../decisions/0004-gpu-rendering-in-wasm.md)、[ADR-0014](../decisions/0014-gpu-backend-selection-and-fallback.md) | — |
| テキスト | HarfRust・Skrifa・ICU4X | [ADR-0015](../decisions/0015-text-shaping-and-glyph-rendering.md) | — |
| UI のシェル | TypeScript、React | 他の題材と同じ | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| マルチプレイヤー | Rust（tokio）の Document Server。Gateway・Router も Rust | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0002](../decisions/0002-central-authoritative-multiplayer.md) | — |
| API・Worker | TypeScript、Hono＋Zod | 他の題材と同じ | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| メタデータ | Aurora PostgreSQL 18。共有スキーマと `FORCE ROW LEVEL SECURITY` | [ADR-0005](../decisions/0005-tenancy-and-document-routing.md) | — |
| ジャーナル・割り当て | DynamoDB（条件付きの書き込み、`TransactWriteItems`、グローバルテーブル） | [ADR-0003](../decisions/0003-journal-and-checkpoints.md)、[ADR-0024](../decisions/0024-journal-items-and-fencing.md)、[ADR-0047](../decisions/0047-router-task-liveness-and-file-assignment.md) | — |
| キャッシュ・配信 | ElastiCache（Valkey。pub/sub はクラスタモードを使わない） | 他の題材と同じ。[infrastructure.md](infrastructure.md) の 6 節 | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| ファイル・配布 | S3、CloudFront | [ADR-0025](../decisions/0025-content-addressed-checkpoints-and-loading.md) | — |
| サーバーの描画 | ネイティブの同じ crate、wgpu の Vulkan を Mesa の lavapipe（CPU）で | [ADR-0014](../decisions/0014-gpu-backend-selection-and-fallback.md)、[ADR-0034](../decisions/0034-export-rendering-split.md) | — |
| 非同期 | transactional outbox → SQS | 他の題材と同じ | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| 実行基盤 | AWS 東京（3 AZ）、大阪を DR。ECS Fargate（Rust のサービスは ARM64、Render Worker は x86-64） | [ADR-0001](../decisions/0001-platform-and-stack.md)、[ADR-0046](../decisions/0046-multiplayer-compute-on-fargate-with-drain.md) | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |
| IaC・可観測性 | Terraform、OpenTelemetry | 他の題材と同じ | 題材をまたいで、エージェントと人が同じツールで検証できる（[ADR-0001](../decisions/0001-platform-and-stack.md)） |

## 6. 主な決定

どれも `accepted`（0001〜0005 と intent.md は、統合工程の修正を適用してから 2026-09-27 に `proposed`・`draft` から改めた）。状態の一覧は [decisions/README.md](../decisions/README.md)。

| ADR | 決定 |
| --- | --- |
| [0001](../decisions/0001-platform-and-stack.md) | 基盤は他の題材を引き継ぎ、エンジンとマルチプレイヤーのサーバーは Rust で書く |
| [0002](../decisions/0002-central-authoritative-multiplayer.md) | 同時編集は、ファイルごとの中央のサーバーが順序を決める。プロパティ単位の LWW、分数インデックス、循環の拒否 |
| [0003](../decisions/0003-journal-and-checkpoints.md) | ファイルはメモリに持ち、確定前にジャーナルへ書き、定期的に S3 へチェックポイントを書く |
| [0004](../decisions/0004-gpu-rendering-in-wasm.md) | 描画は WASM の中の自前のエンジンで、WebGL2 を必須、WebGPU を使えるときに使う |
| [0005](../decisions/0005-tenancy-and-document-routing.md) | メタデータは共有スキーマと FORCE RLS で組織を分け、ファイルは Router の割り当てで Document Server へ振り分ける |
| [0006](../decisions/0006-node-types-and-property-table.md) | ノードの種類とプロパティを 1 つの表で定義し、競合の単位・検証・持ち主の領域を表に書く |
| [0007](../decisions/0007-node-ids-and-tree-invariants.md) | ノードの ID は `(session_id, local_id)`。`session_id` はジャーナルに記録してから渡し、ツリーの不変条件は `doc-model` の検証器だけで確認する |
| [0008](../decisions/0008-canonical-binary-serialization.md) | 変更・チェックポイント・通信は、表から生成する自前のスキーマ付きバイナリ（タグ付き・正準形）で表し、ページ単位に分けて zstd で圧縮する |
| [0009](../decisions/0009-multiplayer-wire-protocol.md) | 送受信は WebSocket の上の二値のメッセージ。`ChangeSet` ごとの `client_seq` で重複を除き、ジャーナルに書いた後に `Committed` を Gateway ごとに 1 回配る |
| [0010](../decisions/0010-ordering-keys-and-cycle-rejection.md) | 並びの鍵は base-62 の可変長の文字列。重なりと長さはサーバーが振り直し、複数のノードの挿入には乱数の接頭辞を付け、循環を作る変更は `ChangeSet` ごと拒否する |
| [0011](../decisions/0011-presence-and-fan-out.md) | 在席とカーソルはジャーナルに書かず、Document Server がファイルごとにまとめて Gateway ごとに配る。1 ファイルの参加は 500 人、編集は 200 人まで |
| [0012](../decisions/0012-multiplayer-undo-redo.md) | Undo は自分の変更を打ち消す新しい変更として送る。他の人が後から上書きした値は戻さず、Redo の項目は Undo を実行した時点の値で作る |
| [0013](../decisions/0013-scene-graph-and-tile-rendering.md) | 描画用シーングラフを別に持ち、256 px のタイルに描いてキャッシュする。パスは CPU で線分にし、GPU で面積のカバレッジを求めてアンチエイリアスする |
| [0014](../decisions/0014-gpu-backend-selection-and-fallback.md) | 1 つのビルドに WebGPU と WebGL2 を入れ、WebGPU で始めて、失敗したらキャンバスを作り直して WebGL2 に移る。サーバーは lavapipe の上の wgpu で同じコードを動かす |
| [0015](../decisions/0015-text-shaping-and-glyph-rendering.md) | テキストは HarfRust・Skrifa・ICU4X で整形し、48 px 以下はグリフのアトラス、超えたらパスで描く。グリフのないときの和文のフォールバックはファイルの設定で決める |
| [0016](../decisions/0016-shell-engine-boundary.md) | エンジンと React は同じメインスレッドで動かし、生成した型のコマンドと、フレームに 1 回のトピックごとのスナップショットでやり取りする |
| [0017](../decisions/0017-text-input-via-hidden-textarea.md) | キャンバスの上のテキストの入力は、全ブラウザで隠した textarea で受ける。EditContext は Firefox・Safari の対応を待つ |
| [0018](../decisions/0018-vector-networks-and-boolean-operations.md) | ベクターネットワークの編集は編集した人が計算して全体を書く。ブール演算の結果は保存せず、i_overlay の整数の演算で求め、平坦化だけ iCurve で曲線を残す |
| [0019](../decisions/0019-auto-layout-engine-and-layout-persistence.md) | オートレイアウトは自前の flexbox に近い計算にし、Taffy を差分テストの参照にする。結果は derived_layout に保存するが、画面はローカルの計算で出し、食い違いは修復の担当が直す。制約は親の大きさを変えた人が適用する |
| [0020](../decisions/0020-deterministic-layout-arithmetic.md) | レイアウトとテキストの測定は f64 の四則と min・max だけで、順序を固定して計算する。標準の超越関数・FMA・並列を使わない。結果を変える変更は ADR を要する |
| [0021](../decisions/0021-derived-instances-and-override-keys.md) | インスタンスの中身は保存せず導出する。上書きは元のノードの ID の経路 × プロパティをキーにし、1 項目ずつ LWW にする |
| [0022](../decisions/0022-component-properties-and-variants-by-id.md) | コンポーネントのプロパティとバリアントは ID で束ねる。名前での対応は、切り替えと入れ替えでの上書きの引き継ぎにだけ使う |
| [0023](../decisions/0023-library-snapshots-imported-into-files.md) | ライブラリは公開時点の不変のスナップショットで配り、使う側のファイルにコピーを取り込む。ファイルをまたぐ生の参照はしない |
| [0024](../decisions/0024-journal-items-and-fencing.md) | ジャーナルは `seq` の範囲の group commit で、フェンスの `epoch` を確認する `TransactWriteItems` と `ClientRequestToken` で書く。大きな変更は S3 に置き、TTL の漏れは回復ジョブで拾う |
| [0025](../decisions/0025-content-addressed-checkpoints-and-loading.md) | チェックポイントはマニフェストとコンテンツハッシュで名付けたページのチャンクにし、変わったページだけを書く。クライアントは署名付き URL で CloudFront からチャンクを読んで端末にキャッシュし、その後の変更だけを Document Server から受け取る |
| [0026](../decisions/0026-version-history-restore-and-deletion.md) | バージョンはチェックポイントに印を付けたもので、復元は差分を 1 つの変更として適用して履歴を消さない。削除はゴミ箱と完全な削除の 2 段で、完全な削除はジョブで S3・ジャーナル・バージョンを消す |
| [0027](../decisions/0027-comments-anchored-to-nodes-in-metadata.md) | コメントは Aurora に置き、ノードの ID と相対位置で固定する。通知は送る時点で受け手を判定し直し、メールは受け手とファイルごとにまとめる |
| [0028](../decisions/0028-realtime-metadata-subscriptions.md) | メタデータのリアルタイムの更新は、トリガーで書く無効化の outbox と、単純な問い合わせへの分解・再取得の購読層で配る |
| [0029](../decisions/0029-hierarchy-roles-seats-and-link-access.md) | 階層は組織・チーム・プロジェクト・ファイル。水準は全順序で、上位で与えた水準を下位で下げない。ファイルの「招待した人だけ」は上位の一般アクセスを遮る。シートは上限として重ねる |
| [0030](../decisions/0030-single-policy-engine-and-signed-capabilities.md) | 判定関数は API の TypeScript に 1 つだけ置き、ポリシーは JSON で表せる allow / deny の規則で書く。Gateway は API が発行する署名付きの権限チケットで判断する |
| [0031](../decisions/0031-org-acl-version-and-connection-revalidation.md) | 実効権限は組織の acl_version をキーにキャッシュする。長く続く接続は、acl.changed と 5 分ごとの再検証で判定し直し、下げる・切る |
| [0032](../decisions/0032-name-search-in-aurora.md) | MVP の名前の検索は Aurora の中で行う。組織の行を部分一致で絞り、候補を読めうるリソースの集合で絞り、判定関数で読み直す |
| [0033](../decisions/0033-content-search-from-checkpoints.md) | MVP の後の中身の検索は、Worker がチェックポイントからノードの名前とテキストを取り出し、OpenSearch に索引する。権限はリソースの連鎖を文書に持たせて問い合わせの時点で絞り、判定関数で読み直す |
| [0034](../decisions/0034-export-rendering-split.md) | 画面からの書き出しはクライアントのエンジンで描き、サムネイル・API・大きな一括書き出しはネイティブのエンジンの Render Worker で描く |
| [0035](../decisions/0035-content-addressed-images.md) | 画像は組織ごとに中身の SHA-256 で重複を除き、クライアントで正規化してから署名付き PUT で上げ、別ドメインの CDN から短命の署名付き URL で配る |
| [0036](../decisions/0036-font-sources-and-licensing.md) | フォントの出どころは同梱のオープンなフォント・組織のフォント・端末のフォントの 3 つにし、サーバーの描画と PDF への埋め込みはライセンスの確かなものに限る |
| [0037](../decisions/0037-plugin-sandbox-quickjs-wasm.md) | プラグインのコードは QuickJS を WASM にした専用インスタンスでメインスレッドに動かし、UI と通信は別のオリジンの null origin の iframe に置く |
| [0038](../decisions/0038-plugin-api-and-capabilities.md) | プラグインの API は動かした人の権限の中で動き、manifest で宣言した権限と通信先だけを許し、書き込みは通常の変更（ChangeSet）にする |
| [0039](../decisions/0039-plugin-distribution-and-review.md) | 組織内のプラグインは審査なしで配り、公開のプラグインは初回と権限の拡大で人が審査する。バージョンは不変に保存し、停止のスイッチを持つ。ウィジェットは別の ADR にする |
| [0040](../decisions/0040-public-rest-api-surface.md) | 公開 API は別のサービスにし、利用者の権限とスコープの積で動かす。ファイルの中身は Rust の読み取り専用サービスが返し、中身の書き込みは出さない。トークンは PKCE 必須の OAuth 2.1 と期限必須の個人のトークン |
| [0041](../decisions/0041-webhook-delivery.md) | Webhook は中身を含まない HMAC で署名したイベントを配送時点の権限で判定し、隔離した egress から少なくとも 1 回送る |
| [0042](../decisions/0042-api-versioning-and-rate-limits.md) | 公開 API のバージョンは URL の大きなバージョンにし、ノードの JSON はプロパティの表から生成して表の列で公開を決める。レート制限は操作の重さの tier とピクセルの予算で数える |
| [0043](../decisions/0043-authentication-sessions-and-org-sso.md) | 認証とセッションは Slack の ADR-0012 を引き継ぎ、組織の SAML SSO はメンバーにだけかける。長く続く接続は、セッションの取り消しでも切る |
| [0044](../decisions/0044-encryption-keys-and-client-cache.md) | 保存時の暗号化はデータの種類ごとの KMS の鍵（マルチリージョン）で行い、組織ごとの鍵は MVP で持たない。端末のキャッシュは暗号化せず、組織の方針で止められるようにする |
| [0045](../decisions/0045-audit-log-and-data-lifecycle.md) | 監査ログは操作と同じトランザクションで書いて改ざんできない保管へ送り、組織の管理者に表示する。削除は東京と大阪の両方で、バックアップの期限を最終期限にする |
| [0046](../decisions/0046-multiplayer-compute-on-fargate-with-drain.md) | Gateway と Document Server は ECS Fargate（ARM64）で動かし、Document Server はタスクの保護と自前のドレインでファイルを渡してから止める。WebSocket は CloudFront と ALB で受ける |
| [0047](../decisions/0047-router-task-liveness-and-file-assignment.md) | Router は、タスクごとの生存の記録と、ファイルごとの割り当ての記録を分けて持つ。手放しの記録、回復ジョブ、削除済みの割り当てで、ADR-0024 の前提を満たす |
| [0048](../decisions/0048-osaka-dr-with-journal-generations.md) | 大阪への災害復旧は、DynamoDB のグローバルテーブル（MREC）・S3 の複製・Aurora の Global Database と縮小したウォームスタンバイで行い、切り替えのたびに「世代」を上げてジャーナルとチェックポイントの置き場所を分ける |
| [0049](../decisions/0049-client-telemetry-without-content.md) | クライアントの計測（フレーム時間・メモリ・WASM の異常終了）は、ブラウザの中で集計してから、中身を含まない形で自前の受け口へ送る |
| [0050](../decisions/0050-editing-slis-and-slos.md) | 編集の SLO は「開ける」と「確定する」の 2 つのイベントの SLI で数え、反映の遅延は合成のボットで、回復の時間は Router の記録で測る |
| [0051](../decisions/0051-document-server-memory-admission.md) | Document Server は、ファイルごとのメモリを見積もって受け入れを決め、タスクのメモリの 75% を上限にする。大きなファイルは別のグループに置く |
| [0052](../decisions/0052-journal-throughput-and-hot-file-budget.md) | ジャーナルの表はオンデマンドで事前にウォームアップし、1 ファイルの書き込みは予算で抑える。予算を超えそうなファイルは、まとめの間隔を段階的に広げる |
| [0053](../decisions/0053-client-server-version-skew.md) | クライアントとサーバーのバージョンは、送受信形式のバージョン・スキーマの互換性の一覧・最低のビルドの 3 つで照合する。再読み込みは、穏やかなものと強いものを分ける |
| [0054](../decisions/0054-wasm-native-parity-and-bundle-budgets.md) | WASM とネイティブの一致を、同じ入力の列から作った正準形のバイト列で PR ごとに確認し、WASM の大きさと描画の性能に予算を置いて CI で止める |
| [0055](../decisions/0055-staged-rollout-and-schema-changes.md) | クライアントのビルドは組織の割合で段階的に出し、適用の規則を変えるフラグはファイルごとに Document Server が決めて配る。プロパティの表の変更は「サーバー → クライアント → 書き込みの解禁」の 3 段で出す |

領域ごとの ADR は、8 節の番号の範囲で起票する。範囲を使い切ったら 0057 以降から振る。リポジトリ共通の決定（本家の名前・接頭辞・ドメインを使わない [ADR-0006](../../../../docs/decisions/0006-brand-neutral-identifiers.md) など）は、ルートの [docs/decisions/](../../../../docs/decisions/README.md) にある。

## 7. リスクと未解決事項

品質の面のリスクの順位と対策は [quality.md](../quality.md) の 1 節にある。ここは設計の面のリスクを書く。

- **巨大なファイル**：10 万ノードを超えるファイルでの、開く時間・メモリ・フレームレート。WASM の 32 ビットのメモリ空間（最大 4 GB。Safari が memory64 に対応していない）の中で収める。ページ単位の読み込み、画像の縮小版、キャッシュの追い出しと安全な描画の状態で抑える。HAMT の読み取りの速さと 1 ノードあたりのメモリは E2 の前の PoC で確認する（NFR-003〜005）。
- **収束の破れ**：クライアントとサーバーで同じ変更の結果が違うと、画面が収束しない。`doc-model`・`layout` の一致の CI（[ADR-0054](../decisions/0054-wasm-native-parity-and-bundle-budgets.md)）、レイアウトの決定性の規則（[ADR-0020](../decisions/0020-deterministic-layout-arithmetic.md)）、バージョンの照合（[ADR-0053](../decisions/0053-client-server-version-skew.md)）、ファイルごとの文書のフラグ（[ADR-0055](../decisions/0055-staged-rollout-and-schema-changes.md)）で抑える。
- **二重の持ち主と確定の損失**：ネットワークの分断や停止で、2 つの Document Server が同じファイルを持つと、変更が分かれうる。割り当ての `epoch` とジャーナルのフェンス（[ADR-0024](../decisions/0024-journal-items-and-fencing.md)、[ADR-0047](../decisions/0047-router-task-liveness-and-file-assignment.md)）で片方だけが確定できるようにする。回復ジョブが止まると、ジャーナルの TTL（30 日）で編集を失う危険がある。監視とアラームで守る。
- **Document Server のホットスポット**：1 つのファイルに数百人が同時に入ると、1 つのプロセスとジャーナルの 1 つのパーティションに集中する。参加の上限（500 人・編集 200 人。[ADR-0011](../decisions/0011-presence-and-fan-out.md)）、Gateway ごとに 1 回の配信、書き込みの予算の段（[ADR-0052](../decisions/0052-journal-throughput-and-hot-file-budget.md)）、チャンクの CDN での配信（ADR-0025）で抑える。500 人を超える需要は S2 の前に配信のツリーを ADR にする。
- **WebGPU と WebGL2 の両立**：wgpu の「両方を有効にすると WebGL に戻らない」不具合（[gfx-rs/wgpu#6166](https://github.com/gfx-rs/wgpu/issues/6166)）は [gfx-rs/wgpu#6371](https://github.com/gfx-rs/wgpu/pull/6371) で解決した（2026-09-27 に確認）。キャンバスを作り直しての切り替えの時間、両方を入れた WASM の大きさ（5 MB）、wgpu の WebGL2 の経路で R16F の加算のブレンドが使えるか（WebGL2 の仕様では `EXT_color_buffer_float` で使える。[rendering-engine.md](rendering-engine.md) の 7 節）は **未検証** で、E2 の前の `gpu-backend-poc` で確認する。満たさなければ 2 つのビルドを配る（[ADR-0014](../decisions/0014-gpu-backend-selection-and-fallback.md) の退路）。
- **サーバーの描画の性能**：Fargate に GPU がないので、Render Worker は CPU の lavapipe で描く。10 万ノードのサムネイルを p95 10 秒で描けるかは **未検証**（E10 の `render-worker-core` の PoC）。lavapipe は Vulkan 1.3 の適合を得ている（rendering-engine.md の 12 節）。足りなければ GPU のインスタンスを別の ADR で検討する。
- **キャンバスの上の日本語の入力**：自前で描画するため、IME の変換中の表示と候補のウィンドウの位置を、隠した `textarea` で扱う（[ADR-0017](../decisions/0017-text-input-via-hidden-textarea.md)）。見えなくし方と、ブラウザ・IME ごとのイベントの順序は E4 の前の PoC で確認する。
- **フォント**：和文のフォントは大きく（1 書体で数 MB）、読み込みの時間とメモリに効く。ライセンスは法務の確認待ち（[intent.md](../intent.md) の L1）。
- **クライアントとサーバーのバージョンの食い違い**：エンジンの WASM はタブに何時間も残る。接続時に 3 つのバージョン（`protocol_version`、`schema_hash` の互換性の一覧、`min_client_build`）で照合し、互換の外だけ強制再読み込みにする（[ADR-0053](../decisions/0053-client-server-version-skew.md)）。
- **大阪への切り替え**：グローバルテーブルは非同期で項目ごとに最後の書き込みが勝つ。切り替えのたびに世代を上げてキーを分け、失った範囲をバージョンとして取り戻す（[ADR-0048](../decisions/0048-osaka-dr-with-journal-generations.md)）。RTO の内訳と、障害中に東京のレプリカを外せるかは DR の訓練で確認する。
- **法務**：フォント、権利侵害の申し立て、公開のリンク、削除の期間、漏洩の報告、本家への寄せ方は、法務の確認待ち（[intent.md](../intent.md) の L1〜L6）。結論が出るまで、該当する Story の spec を承認しない。

### 残る未解決事項

持ち越し（計測・PoC で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| DynamoDB のトランザクションの書き込みの p99（40ms の予算）、フェンスの `ConditionCheck` の単位の種類 | E3 の前の PoC |
| 1 つのビルドでの WebGPU と WebGL2 の切り替え、WASM の大きさ、wgpu の WebGL2 の経路での R16F の加算のブレンド | E2 の前の `gpu-backend-poc`（ADR-0014） |
| HAMT をクライアントでも使うか、10 万ノードの `Doc` のメモリ | E2 の前の PoC |
| `textarea` の見えなくし方、ブラウザ・IME ごとのイベントの順序 | E4 の前の PoC（ADR-0017） |
| レイアウトの全体の計算の時間（10 万ノードで 300 ms）、本家との細部の一致 | E5 の前の計測、E5 で 50 の場面を比べる |
| 見積もりの係数（メモリ＝圧縮前のチェックポイント × 3）、ファイルの大きさの分布 | E7 の計測、試用期間 |
| lavapipe での書き出しの時間 | E10 の `render-worker-core` の PoC |
| CloudFront の署名とキャッシュの振る舞い | 資料で確認した（[export-and-assets.md](export-and-assets.md) の 6.4 節）。`image-sign-endpoint` の結合テストで実際の配信でも確認する |
| CloudFront の応答の期限が WebSocket に効くか、接続の長さの上限 | E3 の `gateway-edge-websocket` の PoC（8 時間）。Fargate の退役は保護を待たない前提にした（資料は保護の対象を縮小とデプロイに限る。[infrastructure.md](infrastructure.md) の 3 節） |
| RTO の内訳、障害中にグローバルテーブルから東京のレプリカを外せるか | E12 の DR の訓練 |
| 費用の単価 | E12 の前に、AWS の料金の計算ツールで置き換える |
| 参照画像のテストの許容の値 | E2 で端末ごとの差を測って決め直す（[rendering-engine.md](rendering-engine.md) の 16.1 節） |

残したもの：

- 法務の確認待ち（[intent.md](../intent.md) の L1〜L6）と、その結論に依存する項目：フォントの配布と埋め込み（L1）、権利侵害の申し立て（L2）、公開のリンクの扱い（L3）、削除とバックアップの期間・監査のアーカイブの 7 年（L4）、漏洩の報告（L5）、本家の UI・ショートカットへの寄せ方（L6）、クライアントの計測の利用規約への書き方。
- 計測・PoC で決めるもの（上の「持ち越し」の表と、各文書の「持ち越し」）。参照画像の許容の値は、E2 で決め直す。
- 利用者の声や将来の条件で見直すもの（未確定の変更の IndexedDB への保存、Undo の履歴のタブをまたぐ保存、500 人を超えるファイル、ShadowRealm など）。どれも現在の決定があり、見直しの条件だけを書いている。

決めた経緯（工程ごとの「決定」の記録）は [design-log.md](design-log.md) にある。

## 8. 領域の文書

持ち主は、どれも Dev が書き、「レビュー」の列のロールが確認する。ADR は下の範囲内で採番する。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [document-model.md](document-model.md) | ノードの種類、プロパティの表、ID、ツリーの不変条件、変更の操作、直列化の形式、大きさの上限 | 0006〜0008 | QA | E3 |
| [multiplayer.md](multiplayer.md) | 送受信、確定、LWW、分数インデックス、循環の拒否、合わせ直し、再接続、Undo、在席とカーソル、人が集まるファイル | 0009〜0012 | QA | E3 |
| [rendering-engine.md](rendering-engine.md) | シーングラフ、タイル、GPU の抽象とバックエンド、パスの描画、エフェクト、テキストの描画、画像、メモリ、サーバーの描画 | 0013〜0015 | QA | E1、E2、E4 |
| [editor-and-tools.md](editor-and-tools.md) | UI のシェルとエンジンの境界、選択・変形・スナップ、ペンとベクターネットワーク、ブール演算、テキストの編集と IME、ショートカット、アクセシビリティ | 0016〜0018 | QA | E2、E4 |
| [layout.md](layout.md) | 制約、オートレイアウト、テキストの折り返し、結果の保存と修復、決定性、増分の再計算 | 0019〜0020 | QA | E5 |
| [components-and-libraries.md](components-and-libraries.md) | コンポーネント、インスタンスと上書き、バリアント、プロパティ。ライブラリ（E13） | 0021〜0023 | QA | E6、E13 |
| [file-storage-and-history.md](file-storage-and-history.md) | ジャーナル、チェックポイント、読み込み、回復、バージョン履歴、復元、複製、削除 | 0024〜0026 | QA、Ops | E7 |
| [comments-and-notifications.md](comments-and-notifications.md) | コメント、メンション、通知、Realtime | 0027〜0028 | QA | E8 |
| [permissions-and-sharing.md](permissions-and-sharing.md) | 階層、役割、シート、招待、ゲスト、共有リンク、判定関数、取り消し | 0029〜0031 | QA、セキュリティ | E9 |
| [search.md](search.md) | 名前の検索。中身の検索（延期） | 0032〜0033 | QA | E11 |
| [export-and-assets.md](export-and-assets.md) | 書き出し、Render Worker、画像、フォント、サムネイル、外部の画像の取り込み | 0034〜0036 | QA、セキュリティ | E10 |
| [plugins.md](plugins.md) | プラグインのサンドボックス、API、配布と審査（E14） | 0037〜0039 | セキュリティ | E14 |
| [api-and-webhooks.md](api-and-webhooks.md) | 公開の REST API、トークン、Webhook（E15） | 0040〜0042 | QA、セキュリティ | E15 |
| [security.md](security.md) | 信頼境界、脅威モデル、認証、暗号化、監査ログ、データのライフサイクル、不正利用 | 0043〜0045 | セキュリティ | E1、E9、E12 |
| [infrastructure.md](infrastructure.md) | AWS の構成、Gateway と Document Server の置き方、Router、冗長化と DR、段階の移行、費用 | 0046〜0048、範囲の外：0056 | Ops | E1、E3、E12 |
| [observability.md](observability.md) | ログ、メトリクス、トレース、クライアントの計測、SLI、アラート、合成監視 | 0049〜0050 | Ops | E1〜E3、E12 |
| [capacity.md](capacity.md) | 負荷モデル、部品ごとの必要量、パラメーター、負荷試験 L1〜L10 | 0051〜0052 | Ops | E3、E12 |
| [delivery.md](delivery.md) | CI/CD、WASM とネイティブの一致、バージョンの照合、段階的なリリース、プロパティの表の変更 | 0053〜0055 | QA、Ops | E1〜E3 |
| [data-model.md](data-model.md) | データモデルの正本。規約、ER 図、表の索引、横断的な不変条件。領域ごとの定義は [data-model/](data-model/identity.md) の下 | なし（各領域の ADR を参照する） | QA | 全 Epic |
| [design-log.md](design-log.md) | 設計工程ごとの決定の記録（既定案、推奨案で確定、データモデルの設計） | なし | — | — |

## 9. Epic

Epic と Story の計画は [roadmap.md](../roadmap.md) にある（PM が持つ）。領域の文書の Story の候補は、この番号で書く。

| Epic | 中身 |
| --- | --- |
| E1 基盤とビルド | AWS・Terraform・CI（Rust・WASM・一致・大きさ）、Aurora と RLS、DynamoDB と S3、GPU の抽象と参照画像の枠、シェルとエンジンの橋、認証の骨格、可観測性 |
| E2 描画エンジンと大きなファイル | シーングラフ、タイル、パスの描画、塗りと線、バックエンドの選択、画像、メモリ、性能の CI、キャンバスの入力と基本の図形 |
| E3 ドキュメントのモデルとマルチプレイヤー | プロパティの表と生成、操作と検証、正準形、Gateway・Document Server・Router、確定と配信、合わせ直し、再接続、在席、Undo、バージョンの照合、ドレイン |
| E4 ベクターとテキストの編集 | ペンとベクターネットワーク、ブール演算、テキストの整形と編集、IME、エフェクト・ブレンド・マスク、パネル、ショートカット、クリップボード、画像のアップロード |
| E5 フレームとオートレイアウト | 制約、オートレイアウト、`derived_layout` の保存と修復、増分の再計算、Taffy との差分テスト |
| E6 コンポーネントとバリアント | インスタンスの導出と上書き、入れ子と入れ替え、バリアント、コンポーネントのプロパティ、デタッチと反映 |
| E7 保存とバージョン履歴 | ジャーナルと group commit、フェンスと回復、チェックポイント、読み込み、回復ジョブ、掃除、バージョン履歴、復元、複製、ゴミ箱と完全な削除 |
| E8 コメントと通知 | コメントとスレッド、固定、メンション、アプリ内とメールの通知、Realtime の購読 |
| E9 チーム・権限・共有 | 役割と継承、判定関数とポリシー、招待とゲスト、一般アクセスとリンク、シート、取り消し、監査ログ、漏洩テスト |
| E10 書き出しとアセット | 書き出し（PNG・JPG・SVG・PDF）、Render Worker、画像の取り込みと配信、フォント、サムネイル、外部の画像の取り込み |
| E11 ファイルの一覧と検索 | ファイルブラウザ、最近のファイル、名前の検索 |
| E12 運用と GA の準備 | 負荷試験、DR（大阪と世代）、合成監視とアラート、侵入試験、取り下げの手順、GA の判定。組織の SSO（GA の判定の外） |
| E13 ライブラリ（MVP の後） | 公開、取り込み、更新の通知と受け入れ |
| E14 プラグイン（MVP の後） | QuickJS のサンドボックス、API、UI の iframe、配布と審査、停止のスイッチ |
| E15 公開 API と Webhook（MVP の後） | `api.<domain>`、file-read、トークン、レート制限、Webhook |
