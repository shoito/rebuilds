# Design log: Figma

設計の工程ごとに決めたことの記録。今の結論は [README.md](README.md) と各領域の文書と ADR にあり、ここはその経緯を残す。新しい記録は末尾に足す。

記録は README.md から本文のまま移したもので、本文の中の「1.4 節」「6 節」などの節の番号は、[README.md](README.md) の節を指す。

## 2026-09-27：既定案

PM の方針（本家に寄せる、既定案で進める）により、統合の工程で次のとおり決めた。法務の判断が要るものは決めず、[intent.md](../intent.md) の「法務の確認待ち」（L1〜L6）に残した。

- **ADR と intent の状態**：基盤の ADR（0001〜0005）と intent.md を、他の題材と同じく `accepted` にした。先に次を直した。
  - ADR-0002：ノードの ID の名前を ADR-0007 の `(session_id, local_id)` に揃え、鍵の振り直しの長さを ADR-0010（48 バイトで振り直し、上限 64 バイト）に揃えた。
  - ADR-0003：ジャーナルの書き込みの条件にフェンスの `epoch` を足し（ADR-0024）、TTL を「書いた時点から 30 日＋回復のジョブ」（ADR-0024・0047）にし、世代のキー（ADR-0048）を足した。
  - ADR-0004：wgpu#6166 は #6371 で解決、Vello GPU は WebGL2 に対応したが panic と wgpu の外の経路のため採らない、rustybuzz はアーカイブされ HarfRust を使う、サーバーの描画は Fargate に GPU がないので CPU（lavapipe）だけ、起動は WebGPU で始め WebGL2 に戻る（ADR-0014 と本家の記事）。
  - ADR-0005：ファイルごとのリースの延長を、ADR-0047 のタスクの生存＋ファイルの割り当てに置き換え、書き込みの条件にフェンスを足した。
  - 本題材の AGENTS.md のジャーナルの規則にフェンスを足した。
- **読み込みの経路**：チャンクは CloudFront から読み、Document Server は計画と tail だけを送る（ADR-0025。[README.md](README.md) の 2.2 節を直した）。
- **`derived_layout`**：画面はいつも手元の計算。保存された値を書くのは入力を変えた本人と修復の担当。サーバーは型と範囲だけを検証する。`derived` のプロパティは Undo の項目に入れない（ADR-0019、ADR-0012 の注記。document-model.md の 4.4・9.2 節、multiplayer.md の 10 節を直した）。Render Worker は保存されないインスタンスの中身だけを計算する（export-and-assets.md の 5.2 節を直した）。
- **メモリ**：10 万ノードの `Doc` は 200 MiB（document-model.md の 10 節を正とし、rendering-engine.md の 11 節の単位を揃えた）。
- **CDN の署名**：署名はキャッシュの鍵に含めない。署名付き URL は取得を許すもので、キャッシュのオブジェクトは中身のハッシュで名付け、パスに組織（`images/{org_id}/…`）かファイル（`files/{file_id}/…`）を含むので、組織をまたいで共有されない（permissions-and-sharing.md の 11 節を直した）。
- **S3 の削除**：削除とライフサイクルは大阪へ複製されないので、完全な削除・掃除・画像の mark-and-sweep を東京と大阪の両方で行う（ADR-0045。file-storage-and-history.md の 11.2 節、export-and-assets.md の 6.5 節を直した）。
- **バージョンの照合**：`schema_hash` の不一致で再読み込みにする規則を、ADR-0053 の 3 つのバージョンの照合に置き換えた（document-model.md の 8.4 節、multiplayer.md の 4.3 節）。
- **キーの世代**：ジャーナルの `{file_id}#g{n}` とマニフェストの `checkpoints/g{n}/` を file-storage-and-history.md の 4.1・5 節に足した。取り戻したバージョンは `salvage/g{n}/` に置く（[data-model.md](data-model.md) の 9.2 節）。
- **領域の間の提案**：`thumbnail_node`、`cjk_fallback_font`、レイアウトのプロパティ、`component_prop_values` などのコンポーネントのプロパティ、表の列 `public_api`・`api_name`・`api_since`・`public_plugin`、`ChangeSet` の `origin`、マニフェストの `features`、`Hello.protocol_version`、再接続の最初の 0〜5 秒の乱数の待ち、`file_versions.kind = dr_salvaged`、ファイルの `maintenance` の状態を取り込んだ（data-model.md の 9.2 節、[data-model/document.md](data-model/document.md)）。
- **呼び名**：本家は 2026-08-03 から「プロジェクト」を「フォルダー」に改名している。本システムは「プロジェクト」のまま進め、表とコードも `project` にする。画面の呼び名は下の「決定（2026-09-27、推奨案で確定）」で決めた（permissions-and-sharing.md の 15 節）。
- **Epic**：E1〜E12 が MVP、E13 ライブラリ、E14 プラグイン、E15 公開 API と Webhook。それ以外の MVP の後の機能は [roadmap.md](../roadmap.md) の延期の一覧。領域の文書の仮の Epic の番号を roadmap.md に揃えた（rendering-engine.md と editor-and-tools.md の E8・E9 の入れ替わり、「後」「後-P」「後-A」の置き換え）。組織の SAML SSO は ADR-0043 のとおり E12 に作るが、MVP の範囲の外で GA の判定に含めない。
- **数値の正本**：SLO とアラートは [runbooks/README.md](../runbooks/README.md) の 1・4 節。上限（ファイル・ノード）は document-model.md の 11 節、送受信の上限は multiplayer.md の 4.6 節、メモリの予算は rendering-engine.md の 11 節、容量のパラメーターは capacity.md の 10 節、保持の期間は security.md の 7 節。
- 領域ごとの決定は、各文書の「決定（2026-09-27、既定案）」の節にある。
- **仕上げの工程（2026-09-27）**：公式の資料で「未検証」を確かめ直し、統合の後に残った食い違いを直した。
  - 再接続の殺到：持ち主が変わらない再接続は、Gateway が出す 60 秒・1 回だけの再開のトークン（`session_id`・`file_id`・割り当ての `epoch` に束ねる）で入り、API のチケットを通らない（[permissions-and-sharing.md](permissions-and-sharing.md) の 5.5 節、ADR-0030 の注記）。
  - `files.team_id` の書き換え：ファイル・プロジェクトの移動と同じトランザクションで書き、`acl_version` を上げる（permissions-and-sharing.md の 9.3 節）。
  - 回復のジョブの割り当ての名前を `recover_then_release` に揃えた（ADR-0047、[infrastructure.md](infrastructure.md) の 5.1 節、[observability.md](observability.md)）。`ds-large` の閾値は ADR-0051 の見積もり 1.5 GiB を正とした（圧縮の前のチェックポイントでおよそ 500 MB）。ADR-0024・0026・0046 の「リース」を、タスクの生存とファイルの割り当てに直した。ADR-0034 に、Render Worker がインスタンスの中のレイアウトを計算することを書いた。
  - 資料で確かめて設計を変えたもの：ブレンドモードを 18 種に（本家の `LINEAR_BURN`・`LINEAR_DODGE`。[rendering-engine.md](rendering-engine.md) の 8.3 節）、`strokes_included_in_layout` の既定を true に（[layout.md](layout.md) の 2 節）、Render Worker の子のプロセスの通信の遮断を seccomp だけに（Fargate は `CAP_SYS_ADMIN` を与えない。[export-and-assets.md](export-and-assets.md) の 5.3 節）、CloudFront の WebSocket の経路で Gateway も 20 秒ごとに送る（[infrastructure.md](infrastructure.md) の 4 節）、Fargate の退役は保護を待たない前提に、署名の要る CDN の経路は `GET`・`HEAD` だけに（export-and-assets.md の 6.4 節）、DynamoDB の費用に TTL の削除の大阪への複製を足した（[capacity.md](capacity.md) の 4.3 節）。

持ち越し（計測・PoC で決めるもの）：

| 項目 | いつ・どう決めるか |
| --- | --- |
| DynamoDB のトランザクションの書き込みの p99（40ms の予算）、フェンスの `ConditionCheck` の単位の種類 | E3 の前の PoC |
| 1 つのビルドでの WebGPU と WebGL2 の切り替え、WASM の大きさ、wgpu の WebGL2 の経路での R16F の加算のブレンド | E2 の前の `gpu-backend-poc`（ADR-0014） |
| HAMT をクライアントでも使うか、10 万ノードの `Doc` のメモリ | E2 の前の PoC |
| `textarea` の見えなくし方、ブラウザ・IME ごとのイベントの順序 | E4 の前の PoC（ADR-0017） |
| レイアウトの全体の計算の時間（10 万ノードで 300 ms）、本家との細部の一致 | E5 の前の計測、E5 で 50 の場面を比べる |
| 見積もりの係数（メモリ＝圧縮の前のチェックポイント × 3）、ファイルの大きさの分布 | E7 の計測、試用の期間 |
| lavapipe での書き出しの時間 | E10 の `render-worker-core` の PoC |
| CloudFront の署名とキャッシュの振る舞い | 資料で確かめた（[export-and-assets.md](export-and-assets.md) の 6.4 節）。`image-sign-endpoint` の結合テストで実際の配信でも確かめる |
| CloudFront の応答の期限が WebSocket に効くか、接続の長さの上限 | E3 の `gateway-edge-websocket` の PoC（8 時間）。Fargate の退役は保護を待たない前提にした（資料は保護の対象を縮小とデプロイに限る。[infrastructure.md](infrastructure.md) の 3 節） |
| RTO の内訳、障害中にグローバルテーブルから東京のレプリカを外せるか | E12 の DR の訓練 |
| 費用の単価 | E12 の前に、AWS の料金の計算ツールで置き換える |
| 参照画像のテストの許容の値 | E2 で端末ごとの差を測って決め直す（[rendering-engine.md](rendering-engine.md) の 16.1 節） |

## 2026-09-27：推奨案で確定

PM の方針（「判断が要るところは推奨案でよい」）により、ロールの決定・確認を待っていた項目を、推奨案で確定した。各文書と ADR の「待ち」の書き方を消し、決定として書き直した。ADR を覆した直しには、日付付きの注記を残した（[process.md](../../../../docs/process.md) の 9 節）。法務の項目と、法務の結論に依る項目は決めていない（下の「残したもの」）。

| 決定 | 理由 | 文書 |
| --- | --- | --- |
| チームの可視性・参加・一般アクセスは、チームの中身に引き継がない。open のチームへの参加で見えるのはチームだけ。一般アクセスはプロジェクトとファイルにだけ置く | 本家は audience access を中身に引き継がない。本家に寄せる方針に合わせる | [permissions-and-sharing.md](permissions-and-sharing.md) の 3.3・4.3・13・15 節、[ADR-0029](../decisions/0029-hierarchy-roles-seats-and-link-access.md)、[search.md](search.md) の 3.3 節、[ADR-0032](../decisions/0032-name-search-in-aurora.md)、[quality.md](../quality.md) |
| ブレンドモードは 18 種 | 本家の一覧（`LINEAR_BURN`・`LINEAR_DODGE` を含む）に合わせる | [rendering-engine.md](rendering-engine.md) の 8.3 節 |
| `strokes_included_in_layout` の既定は true | 本家が内側の線を既定でレイアウトに含める | [layout.md](layout.md) の 2 節 |
| Gateway の再開のトークンの設計を承認 | 再接続の殺到で API のチケットの発行が律速になるのを避ける | [permissions-and-sharing.md](permissions-and-sharing.md) の 5.5 節、[ADR-0030](../decisions/0030-single-policy-engine-and-signed-capabilities.md) |
| 匿名の閲覧者にコメントを見せない | 「リンクを知っている全員」のファイルで、社内のやり取りを外に出さない | [comments-and-notifications.md](comments-and-notifications.md) の 10 節 |
| アプリで読んだコメントは、メールのまとめから除く | メールの数を減らす | 同上 |
| 無料のプランのバージョンの履歴は 30 日。過ぎたバージョンは消す | 本家の Starter と同じ | [intent.md](../intent.md)、[file-storage-and-history.md](file-storage-and-history.md) の 8.4 節、[ADR-0026](../decisions/0026-version-history-restore-and-deletion.md) |
| 画面の呼び名は、S1 は「プロジェクト」のまま。利用者の調査で混乱が見えたら見直す | 表とコードの名前と揃い、改名の費用がかからない | [permissions-and-sharing.md](permissions-and-sharing.md) の 15 節、[intent.md](../intent.md) |
| NFR-004 を CPU の側 1.5 GB と GPU の側 720 MB に分ける | GPU のメモリがタブのメモリに数えられるかは、ブラウザと OS で違う | [README.md](README.md) の 4 節、[quality.md](../quality.md) の 2.2 節、[rendering-engine.md](rendering-engine.md) の 11 節、[observability.md](observability.md) |
| 書き込みの予算の段に入ったファイルは NFR-001 の対象の外にし、反映の p99 1 秒を別に見る | 予算の段は、わざと反映を遅らせて編集を続ける仕組みだから | [README.md](README.md) の 4 節、[ADR-0052](../decisions/0052-journal-throughput-and-hot-file-budget.md)、[capacity.md](capacity.md) |
| 参照の端末は 3 台（標準 2・下限 1） | Windows と Mac の標準の端末と、WebGL2 だけの下限で NFR を判定する | [quality.md](../quality.md) の 2.4 節 |
| E7 を出す合格は、作り直しの影の検証の連続 10 万回の一致 | 本家の段階的な出し方に倣い、確定の損失を出す前に見つける | [quality.md](../quality.md) の 2.2.1 節 |
| インスタンスの中で、大きさの方式（hug・fill・fixed）を上書きできる | 拒否すると、オートレイアウトのインスタンスの使い勝手が大きく落ちる | [components-and-libraries.md](components-and-libraries.md) の 3.4・11 節、[layout.md](layout.md) の 16 節 |
| 絶対配置の子の制約は、利用者が親の大きさを変えたときだけ当てる。端末のフォントのノードの食い違いは、次にそのテキストを編集した人が直す | 今の振る舞いのままで、収束の規則を増やさない | [layout.md](layout.md) の 16 節 |
| 在席の `selection` は、MVP は `NodeId` だけ。導出したノードはインスタンスの `NodeId` で送る | 送受信の形式を変えない | [editor-and-tools.md](editor-and-tools.md) の 19 節 |
| セッションはアイドル 14 日・最長 30 日。匿名のセッションは 24 時間で、匿名の人数は 1 ファイルの参加の上限（500 人）の中で数える | 別の上限を足さず、既存の上限で抑える | [security.md](security.md) の 4・13 節 |
| プランを上げる前の監査ログは、組織の管理者に見せない | 本家と同じ | [security.md](security.md) の 13 節、[ADR-0045](../decisions/0045-audit-log-and-data-lifecycle.md) |
| 1 組織の画像の合計に、MVP では上限を置かない。合計を計測する | 1 枚の上限とファイルの大きさの上限で足りる。容量は料金の設計（MVP の後）で決める | [export-and-assets.md](export-and-assets.md) の 6.1・15 節 |
| 有料のプラグインは扱わない | 決済の仕組みが要り、範囲の外 | [plugins.md](plugins.md) の 15 節 |
| MCP のサーバーは出さない | intent は AI の生成を範囲の外にする。出すなら別の ADR | [api-and-webhooks.md](api-and-webhooks.md) の 13 節 |
| GPU 付きの VM の CI は、AWS の GPU のインスタンスをジョブごとに立てる自前の runner | GPU の種類を固定でき、計測の揺れを抑えやすい | [delivery.md](delivery.md) の 10 節、[ADR-0054](../decisions/0054-wasm-native-parity-and-bundle-budgets.md) |
| 端末のキャッシュは暗号化せず、組織の方針で止められるようにする。組織ごとの KMS の鍵は MVP で持たない | security.md と ADR-0044 の決定に揃え、file-storage-and-history.md の持ち越しから外した | [file-storage-and-history.md](file-storage-and-history.md) の 16 節、[ADR-0044](../decisions/0044-encryption-keys-and-client-cache.md) |

残したもの：

- 法務の確認待ち（[intent.md](../intent.md) の L1〜L6）と、その結論に依る項目：フォントの配布と埋め込み（L1）、権利侵害の申し立て（L2）、公開のリンクの扱い（L3）、削除とバックアップの期間・監査のアーカイブの 7 年（L4）、漏洩の報告（L5）、本家の UI・ショートカットへの寄せ方（L6）、クライアントの計測の利用規約への書き方。
- 計測・PoC で決めるもの（上の「持ち越し」の表と、各文書の「持ち越し」）。参照画像の許容の値は、E2 で決め直す。
- 利用者の声や将来の条件で見直すもの（未確定の変更の IndexedDB への保存、Undo の履歴のタブをまたぐ保存、500 人を超えるファイル、ShadowRealm など）。どれも今の決定があり、見直しの条件だけを書いている。

## 2026-09-28：データモデルの設計

データモデルを [data-model.md](data-model.md) と [data-model/](data-model/identity.md) の下に、ER 図つきの正本としてまとめた。ADR は変えていない。PM の方針（推奨案でよい）で、次を決めた。一覧と理由は data-model.md の 9.1 節（D-1〜D-23）。

- 形（表・列・キー・プロパティの番号）は data-model を正とし、振る舞いは領域の文書を正とする。
- トークンとグラント（`api_tokens`・`oauth_grants`）は `global` に置く。アカウントに属し、組織が決まる前に引くため（[api-and-webhooks.md](api-and-webhooks.md) の 14 節を直した）。
- `files.file_key` は組織をまたいで一意にし、`resolve_file_key` の関数で組織の文脈を決める。
- `file_leases` に `org_id` を持たせ、Document Server と回復のジョブが Aurora の文脈を得る（[infrastructure.md](infrastructure.md) の 5.1・5.2 節を直した）。
- ファイルの所有者は `files.owner_account_id` だけで表す（[permissions-and-sharing.md](permissions-and-sharing.md) の 4.3 節の計算を直した）。
- プロパティの番号の重なり（12・41）を分け、43〜46 を振った。69 `library_source` を予約した（[document-model.md](document-model.md) の 4.2 節を直した）。`NodeType` の値を振った。
- `outbox`・`global_outbox` と Relay、制御の出来事の Valkey のチャンネル（`ctl:*`）を置いた。
- 確認済みのドメインを `org_domains` にした（[security.md](security.md) の 14 節を直した）。

## 2026-12-23：壊れる順番を探す見直し

芯の約束は「何人で同時に編集しても、最後は全員が同じ絵を見る。確定した編集は消えない」である。各部が文書のとおりに動いても、この約束が壊れる順番だけを探した。見つけた候補は小さなモデルに書き、起こりうる順番をすべて試した（リポジトリ共通の [ADR-0012](../../../../docs/decisions/0012-runnable-models-of-core-claims.md)）。読み直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

「サーバーが順番を決め、ジャーナルに書いてから返す」という中心の手順は正しかった。穴はその前後にあった。文書のままだと、約束が壊れる順番が 8 つあった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 本人の画面だけが古い値に戻る。または、後の編集が保存されない（DOC-236） | A の変更が確定する → 返事の前に接続が切れる → A がつなぎ直すと、番号だけが届き、値が届かない。または、A の変更が 1 つ拒否される → 番号が飛んで見え、次の編集を受けない | つなぎ直しでは、自分の変更も中身を付けて送る。届くまで手元に持つ。番号は、判定した最後の番号と比べる（[multiplayer.md](multiplayer.md) の 4.3〜4.5・9 節、[ADR-0009](../decisions/0009-multiplayer-wire-protocol.md)） |
| ファイルを作り直すと、形が消える（DOC-237） | グループの最後の子 Y を外へ出す（サーバーが、空になったグループを消す）→ ジャーナルの同じまとまりの中で、Y をもう一度動かす → ジャーナルから作り直すと、グループと一緒に Y も消える | まとめでは、`parent_index` の操作を除かない。`map` は要素ごとに見る（[file-storage-and-history.md](file-storage-and-history.md) の 4.3 節、[ADR-0024](../decisions/0024-journal-items-and-fencing.md)） |
| Undo が、他の人の変更を、それより古い値で上書きする（DOC-238） | B の変更が確定する（A にはまだ届いていない）→ A が同じ色を変える → A が Undo する | 「前の値」は、確定した時に取り直す。Undo の中身は、送る時に決める（[multiplayer.md](multiplayer.md) の 10 節、[ADR-0012](../decisions/0012-multiplayer-undo-redo.md)） |
| 消したページが空で戻る。別のページから移ってきた形が、1 人にだけ見えない（DOC-239） | A が、まだ読み込んでいないページを消す → A が Undo する。または、B が、A の読み込んでいないページから、A の見ているページへ形を移す | 消す前に読み込む。読み終えていないページから形が移ってきたら、移った先のページを読み直す。`LoadPage` には、ジャーナルに書けた状態だけを返す（同 6.3 節） |
| 付けた名前のバージョンが残らない。復元の前の状態に戻れない（DOC-240） | 編集を止める → チェックポイントが書かれる → 名前を付ける（または、復元する） | チェックポイントが進まなくても、バージョンの行を足す。やり直しでは同じ ID を使う（[file-storage-and-history.md](file-storage-and-history.md) の 5.2 節） |
| 大阪に切り替えた後、1 人の画面だけが分かれたままになる。大阪で確定した編集が、30 日後に消える（DOC-241） | 東京で確定し、A に届く → 大阪へ切り替わる → 大阪が、同じ `seq` に別の変更を付ける → A が大阪につなぐ | `seq` は、世代と組で比べる。元の世代のマニフェストは、`base_end_seq` までのものだけを使う（[ADR-0048](../decisions/0048-osaka-dr-with-journal-generations.md)） |
| 誰もファイルを開けない。閲覧だけの人の画面が止まったままになる（DOC-242） | 持ち主が、ジャーナルに 10 秒書けずに手放す → 割り当ては残り、タスクも生きているので、同じ持ち主に送られ続ける。または、Document Server への回線が黙って消える → B が別の持ち主で編集する | 持っていない持ち主は `not_held` を返し、Router が `epoch` を上げて割り当て直す。無音が続いたら、切れたとみなす（[infrastructure.md](infrastructure.md) の 4・5.2 節、[ADR-0047](../decisions/0047-router-task-liveness-and-file-assignment.md)） |
| 消したメインコンポーネントが、Undo した人にだけ戻る（DOC-243） | A が、使っていないメインを消す → チェックポイントが書かれる → A が Undo する | 参照が 0 になっても、消したメインを残す（[components-and-libraries.md](components-and-libraries.md) の 3.6 節） |

- **決まりは、外すと壊れるものだけを残した。** つなぎ直し、Undo、ページの読み込み、世代の決まりは、1 つずつ外して試し、どれも、外すと壊れる順番があった。
- **採らなかった案**：
  - まとめで、間に `Delete` があるときだけ除かない。循環の検証も途中の移動に依るので、まだ壊れた（Y を X の下へ → Y を外へ → X を Y の下へ → Y を外へ）。
  - Undo は、取り消す変更の返事だけを待つ。1 つ前の Undo が拒否されると、次の Undo が、他の人の値を上書きした。
  - 手元にない形が移ってきたときだけ、ページを読み直す。見ていたフレームが別のページへ行き、中に別の形が入って戻ってくると、その形だけが見えない。
  - 手放す時に、割り当てへ `handoff` と書く。フェンスを上げた返事を失ったときは、書く機会がなく、同じ穴が残る。
  - 無音の見張りを、Gateway かクライアントの片方だけに置く。もう片方の回線が黙って消えると、画面が止まったままになる。
- **2026-12-24 に、続けて直した穴**：文書のフラグは、持ち主が変わっても評価し直さず、切り替えをジャーナルに書く（[ADR-0055](../decisions/0055-staged-rollout-and-schema-changes.md)）。大阪では、接続の番号を大きく飛ばして振り、本体が届いていない大きな変更は飛びとみなす（[ADR-0048](../decisions/0048-osaka-dr-with-journal-generations.md)）。全体の編集を止めるときは、送っている途中の編集を拒否せず、手元に残して後で確定する（[multiplayer.md](multiplayer.md) の 13 節）。1 つのファイルだけを止めるときも、同じにした（同 11 節。DOC-251）。
- **この時に決めずに残した 2 つ**（2026-12-24 に PM が決めた。下の「止めている間の閲覧と、ページの間の移動」）：
  - 全体の編集を止めている間（`ops.multiplayer_read_only`）、閲覧だけを続けられるようにするか。
  - ページの間の移動ができるかどうかが、文書によって違う（[editor-and-tools.md](editor-and-tools.md) の 5.1 節、[comments-and-notifications.md](comments-and-notifications.md) の 3.2 節）。

2 人が同じ形を同時に変えるときのモデルは [lab/model.js](../../lab/model.js) に残し、`npm run check` で動かし続ける。ほかは使い捨てのモデルで確かめた。モデルに入れていないのは、時間の長さと時計のずれ、大きさと費用、レイアウトなど導出の値、サーバーが振り直した並びの鍵、2 人が同じ値を書いたときの Undo、3 人以上の編集、4 MiB を超える変更である。

## 2026-12-24：検索の索引の見直し

Notion の検索で、索引の一部だけを書き換えた後に、次の更新が捨てられる穴が見つかった（[Notion の ADR-0023](../../../notion/docs/decisions/0023-search-engine-and-permission-filtering.md) の注記）。同じ形の穴がないかを、MVP の後に作る中身の検索で確かめた。OpenSearch の決まりは公式の文書で確かめ、見つけた候補は小さなモデルにすべての順番を実行させた。AI エージェントによるもので、人のレビューは受けていない。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 直した文字が、次に直すまで検索に出ない（DOC-305） | 文字を直す → ファイルを移す → 索引の Worker が、文字と置き場所を読む → 置き場所だけの書き換えが、文書のバージョンを 1 つ進める → Worker の書き込みが「古い」として捨てられる | 外部のバージョンを使わない。文書に、文字の番号と置き場所の番号を別に持ち、1 つのスクリプトで、それぞれ新しいときだけ置き換える（[search.md](search.md) の 4.2 節、[ADR-0033](../decisions/0033-content-search-from-checkpoints.md)） |
| 移したファイルの新しいページが、移した先のチームで探しても出ない（DOC-306） | 索引の Worker が、新しいページの文字と置き場所を読む → ファイルを移す → 置き場所の書き換えは、まだ索引にないので見つけない → Worker が、前の置き場所で書く | Worker は、書いた後に、置き場所を DB からもう一度読む。置き場所の書き換えは、索引を反映してから、古い番号の文書がなくなるまで繰り返す（同 4.2・4.3 節） |

- 前の置き場所のまま残っても、読めない人には見えない。返す前に、権限を DB で確かめ直しているからである。見つかるはずのものが、見つからない。
- **条件は、外すと壊れるものだけを残した。** 書いた後に読み直すこと、飛ばされた文書がなくなるまで繰り返すことは、どちらも、外すと壊れる順番があった。繰り返す前の 1 回目に索引を反映することは、なくても壊れなかったので、書いていない。
- **採らなかった案**：番号を 1 つにして、移動のたびに文字も取り出し直す。チェックポイントを開いて取り出す処理が、移したファイルの全部で要る。移動の反映の目標（p99 10 秒）には重いと見て、採らなかった（測ってはいない）。

モデルは使い捨てで、リポジトリには残していない。モデルに入れていないのは、OpenSearch の写しの間の遅れ、索引の全体の作り直しとの重なりである。

## 2026-12-24：再開のトークンの見直し

再開のトークンは、組織の最新の `acl_version` を Valkey で引き、変わっていなければ API を通さずに受ける。その値がない時にどうするかを、書いていなかった（DOC-372）。値は、権限の変更があった時にだけ書かれ、1 日で消える。変更の少ない組織では、ないのが普通になる。「ない」を「変わっていない」と読むと、Valkey が空から始まった直後に、権限を外された人が、外される前の水準で入れる。値がなければ API の一括の判定に回し、チケットで接続を受け入れた時にも値を書く形にした（[permissions-and-sharing.md](permissions-and-sharing.md) の 5.5 節）。

文書を読んで見つけたもので、モデルは作っていない。

## 2026-12-24：メンバーを止める側が 2 つある時の見直し

管理者が止めたメンバーが、IdP のいつもの照合で戻る順番があった（DOC-527）。管理者が止める → IdP が `active=true` を送る、の順で起きる。無効にした人を招待しても、前から開けない（[permissions-and-sharing.md](permissions-and-sharing.md) の判定の最初の行）。

SCIM は MVP の後なので、形だけを決めた。止めた側ごとに別の印を持ち、それぞれが自分の印だけを消す（[security.md](security.md) の SCIM の行）。どの直しが必要だったかと、採らなかった案は、[Dropbox の design-log.md](../../../dropbox/docs/architecture/design-log.md) の同じ日の節にある。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：錠や退会をまたぐ、書きかけの要求の見直し

乗っ取りの疑いでログインを止める手順は、前の回に決めた。止めたことをどこに書くかと、途中だったものが何を残すかを見た。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 外したはずのパスキーで、開けた後に入られる（DOC-565） | 乗っ取った者がパスキーを確かめる → 運用がログインを止め、全セッションが終わる → 本人と見直し、そのパスキーを外す → ログインを開ける → 途中だったログインが、セッションを作る | 止めた印を `accounts.login_locked_at` に置く。前は、置き場所がなかった。セッションを作るトランザクションが、その行を取って見る（[security.md](security.md) の 4 節） |
| 乗っ取った者が頼んだ削除で、本人のアカウントが消える（DOC-565） | 乗っ取った者が、アカウントの削除を求める → 30 日たつ → 運用がログインを止め、全セッションが終わる → 掃除が、アカウントを匿名にする | 止めている間は、匿名にする処理を始めない。本人と見直すものに、削除の求めも入れる（同 4・14 節） |

- **2 つとも要った。** 掃除が止めた印を見るだけでは、ログインを開けた後に消えた。削除の求めを見直すだけでは、見直しが終わる前に消えた。
- **引き受けるもの**：列が 1 つ増える。止めている間は、本人が前に求めた削除も進まない。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：アカウントの削除を、本人に知らせる

削除には 30 日の猶予がある。待つのは、頼んだのが本人でなかった時に、取り返せるようにするためである。ところが、求めがあったことを、だれにも知らせていなかった。

| 何が起きるか | 壊れる順番 | 直し方 |
| --- | --- | --- |
| 頼んでいない削除で、アカウントが消える（DOC-572） | 乗っ取った者がアカウントの削除を求める → 30 日たつ → 個人の情報が消え、ファイルの持ち主が変わる | 求めた時と、匿名にする 3 日前に、登録のメールへ知らせる。「自分ではない」で `login_locked_at` が入る（[security.md](security.md) の 4 節） |
| 役割を外した人が、戻ってくる（DOC-580） | 招待が 2 通出る（編集できる人が 2 人いる）→ 1 通で入る → 管理者が外す → 残りの 1 通を開く | 役割を外す時に、同じ資源への、その人あての招待を先に取り消す（[permissions-and-sharing.md](permissions-and-sharing.md) の 6.1 節） |

- **メールアドレスの変更も、前のアドレスに知らせる。** 先に替えられると、削除の知らせは、乗っ取った者にだけ届く。
- **残る制限**：30 日の間、今と前のどのメールも見ない人は、気づけない。
- **引き受けるもの**：知らせが、削除の求めのたびに 2 回増える。

起こりうる順番は、使い捨てのモデルで全部試した。見直しもモデルも AI エージェントによるもので、人のレビューは受けていない。

## 2026-12-24：止めている間の閲覧と、ページの間の移動

決めずに残していた 2 件を、PM が案のとおりに決めた。

| 決めたこと | 何が良くなるか | 気をつけた順番 |
| --- | --- | --- |
| 全体の編集を止めている間も、最後のチェックポイントを見せる（DOC-245） | 前は、止めている間に開いた人には何も出なかった | 全員の画面を替えると、未確定の編集が消える。大阪でファイルを作り直した後に、東京のチェックポイントが遅れて届くと、残らない編集を見せる（[multiplayer.md](multiplayer.md) の 13 節） |
| 別のページへ、ID を保って移せる（DOC-248） | 前は、できるかどうかが文書によって違った | ほかの人の画面への出方は、2026-12-23 に直した決まり（同 6.3 節）で足りる |

- **案に足したこと**：動かないバージョンを見せるのは、まだ何も出していない画面だけ。チェックポイントの時刻を出す。大阪への切り替えの間は出さない（フラグ `ops.static_view_enabled` を足した）。
- **引き受けるもの**：切り替えの手順で操作するフラグが 1 つ増える。止めている間に見えるものは、少し古いことがある。

閲覧の順番は、使い捨てのモデルで全部試した。モデルは AI エージェントが書いたもので、人のレビューは受けていない。
