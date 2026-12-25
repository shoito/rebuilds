---
status: accepted
date: 2026-09-26
---

# ADR-0007: fork はネットワークごとの共有の objects（alternates）で持ち、ネットワークを配置の単位にする

詳細は [git-storage.md](../architecture/git-storage.md) の 7 節。

## Context

fork は、元のリポジトリとほとんど同じ objects を持つ。人気のリポジトリは数万の fork を持つ。fork ごとに objects を複製すると、容量が fork の数に比例して増え、3 つの複製でさらに 3 倍になる。

本家は、fork を objects を持たない浅いコピーとし、ネットワークのすべての objects を持つ `network.git` を Git の alternates で参照させる（[Counting objects](https://github.blog/2015-09-22-counting-objects/)）。その結果、ある fork に push したコミットは、ネットワークの他のリポジトリからも見えうる。本家はこれを仕様として文書にしている（[About forks](https://docs.github.com/en/pull-requests/reference/forks)）。

## Options

1. **ネットワークごとに `network.git` を持ち、各リポジトリが alternates で参照する。ネットワークを 3 つの同じノードに置く**（本家に合わせる）
2. **fork ごとに objects を完全に持つ**（ハードリンクや、ファイルシステムの重複排除に任せる）
3. **objects を S3 などの内容でアドレスする保存先に集め、リポジトリをまたいで重複を除く**

## Decision

> 2026-09-26 の注記：「`upload-pack` は、そのリポジトリの ref から到達できる objects だけを返す設定にする」は、プロトコル v0・v1 にしか効かない。v2 の `fetch` は、広告していない `want` も object store（alternates の先の `network.git` を含む）にあれば返し、Git の本体の設定では制限できない（[gitprotocol-v2](https://git-scm.com/docs/gitprotocol-v2)、[upload-pack.c](https://github.com/git/git/blob/master/upload-pack.c)）。本家も、ネットワークのどのリポジトリに push したコミットも上流を含む他のリポジトリから到達できうると文書にしている（[About permissions and visibility of forks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/about-permissions-and-visibility-of-forks)）。そこで、公開ネットワークでは Git の経路も Web・API と同じく仕様として受け入れる。非公開ネットワークで Git の経路を制限するなら、`gitd` が v2 の `want` を到達可能性で検査する処理を自前で持つ。採るかは Web・API と一緒に E3 の `fork-network-reachability-check` で決め、この ADR を改める ADR を起票する（[git-storage.md](../architecture/git-storage.md) の 7.2 節）。下の Confirmation の 2 つ目も、この注記に従って読む。

> 2026-09-28 の注記：非公開ネットワークの扱いを決めた。**非公開ネットワークでは、SHA の参照に到達可能性の検査を既定でかける。** Go のストレージの層（`gitd` と読み取りの RPC）に自前で持ち、Git の v2 の `want` と、Web・API の SHA の参照（`/commit/<sha>` など）の両方がここを通る。要求したリポジトリの ref から到達できない objects は、存在しないものとして扱う（Git は `not our ref`、Web・API は 404）。検査の費用は E1 の `fork-network-want-poc` で測る。公開ネットワークは、本家と同じく仕様として受け入れたまま。非公開ネットワークでの扱いは本家より厳しく、**本家との違い** になる。別の ADR は起票せず、この ADR を直した（[docs/process.md](../../../../docs/process.md) の 9 節の例外）。

1 を採用する。

- ネットワークのすべてのリポジトリの objects を保守で `network.git` に集める。`network.git` は各リポジトリの ref を `refs/networks/<repo_id>/*` にコピーして持ち、到達可能性のルートにする。
- **別のリポジトリの ref から指す objects は、保守を待たず、その ref を書く前に `network.git` へ移す**（fork からの PR とマージ、上流との同期、fork の作成）。
- **objects を消す直前に、コピーではなく、すべてのリポジトリの今の ref をルートとして読み直す。** 消し終わるまで、その複製は ref の更新を待たせる。終わっていない実行と、まだやり直せる実行の `<BRAND>_SHA` も、ルートに加える。

> 2026-12-23 の注記：上の 2 つを足した。以前は、移すのは保守のときだけで、消すかどうかはコピーの ref で決めていた。fork からの PR を開いてから保守の前に fork を消すと、PR とマージした後の base が指すコミットが消えた。repack がルートを読んだ後に PR を開いても、同じことが起きた。

- ネットワークを配置の単位にし、同じネットワークのリポジトリは必ず同じ 3 つのノードに置く（alternates は同じファイルシステムを必要とする）。
- 公開と非公開をネットワークで混ぜない。公開範囲を変えたら、本家と同じく、ネットワークを分ける。分け終えるまで、公開範囲の変更を完了にしない。
- 読み取りの認可は、ネットワークではなくリポジトリごとに行う（ADR-0002）。`upload-pack` は、そのリポジトリの ref から到達できる objects だけを返す設定にする（v0・v1）。
- **公開ネットワーク**：同じネットワークの中で、ハッシュを指定すれば他の fork のコミットが見えうることは、本家と同じく仕様として受け入れ、Web で「このリポジトリのブランチに属さないコミット」と表示する。
- **非公開ネットワーク**：ストレージの層で、要求したリポジトリの ref からの到達可能性を検査する（Git の v2 の `want` と、Web・API の SHA の参照）。到達できなければ返さない（本家との違い）。例外は 1 つだけで、ジョブは自分の実行の `<BRAND>_SHA` を取得できる。ほかの SHA には、検査をそのままかける。

> 2026-12-24 の注記：上の例外と、実行の `<BRAND>_SHA` を消さない規則を追加した。以前は、待っているジョブの対象のコミットも返さなかった。base が動いてテストマージを作り直すと、ジョブが自分のコミットを取得できずに失敗した。

- clone で他の fork の objects との delta を使わないよう、delta islands を使う（[git-pack-objects](https://git-scm.com/docs/git-pack-objects#_delta_islands)）。
- 2 を採らない理由：容量が fork の数に比例する。ハードリンクは、repack でパックが作り直されると共有が外れる。
- 3 を採らない理由：Git の読み取り（パックの生成）で、毎回 objects を組み立て直す費用がかかる（ADR-0003 で採用しなかった理由と同じ）。

## Consequences

- 良くなること：
  - fork の作成が、ref のコピーだけで済み、速い。容量が fork の数にほぼ比例しない。
  - fork の間の PR の差分・マージの計算が、同じリポジトリ内の操作と同じように行える。
- 悪くなること、引き受けるコスト：
  - fork に push した内容（秘密情報を含む）は、ネットワークに残りうる。fork を消しても消えない。完全な消去には運用の手順が必要である。
  - 空でないネットワークに属していたリポジトリは、削除後に復元できない（本家と同じ制約）。
  - 巨大なネットワークは 3 つのノードに収まらなければならない。専用の大きなノードのグループが必要である。
  - 保守（到達できない objects の削除）が、ネットワークのすべてのリポジトリの ref を見なければ判定できず、重い。
  - 公開範囲の変更で、objects のコピーを伴うネットワークの分割が起きる。

## Confirmation

- 結合テスト：非公開ネットワークで、あるリポジトリの読み取り権限がない利用者は、そのリポジトリの経路（Git、Web、API）から、同じネットワークの他のリポジトリの objects を含め、何も読めない。
- 結合テスト：fork の ref にしかないコミットを、元のリポジトリの Git の経路から `want` したときの振る舞いを固定する。公開ネットワークでは返り、非公開ネットワークでは v0・v1・v2 のいずれでも返らない。Web・API の SHA の参照も、非公開ネットワークでは 404 になる。
- 結合テスト：非公開ネットワークで base を動かした後、待っていたジョブは、自分の実行の `<BRAND>_SHA` だけを取得できる。ほかの到達できない SHA は取得できず、同じ SHA を後から求めた人にも返らない。
- プロパティベーステスト：公開範囲の変更後、公開ネットワークに、非公開リポジトリだけから到達できる objects がない。
- プロパティベーステスト：任意の push・PR・マージ・fork の削除・保守の列（repack の途中を含む）の後で、残るリポジトリのすべての ref（`refs/pull/*` を含む）から、すべての objects に到達できる。
- レビュー観点：保守の到達可能性の判定が、消す直前に読み直した、ネットワークのすべてのリポジトリの ref をルートにしていること。
