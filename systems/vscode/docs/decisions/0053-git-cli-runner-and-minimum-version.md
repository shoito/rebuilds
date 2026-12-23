---
status: proposed
date: 2026-12-23
---

# ADR-0053: Git は利用者の機械のコマンドを `git-runner` だけから動かす

## Context

Git の操作を作る道は 2 つある。利用者の Git を動かすか、リポジトリの形式を読み書きする部品を組み込むか。利用者は、同じリポジトリを端末でも触る。設定、hook、認証、LFS などの変換が端末と違う振る舞いをすると、「エディタからコミットすると壊れる」になる。

`architecture/README.md` は「リポジトリを自作で読む範囲」を未解決に挙げている。

## Options

1. **利用者の Git を子のプロセスで動かす。自作で読むのは、信頼の前の枝の名前だけ**
2. 組み込みの部品（libgit2、gitoxide など）で読み書きする
3. 読むのは部品、書くのはコマンドと分ける

## Decision

1 を採用する。本家も利用者の Git を使う（[本家の資料](https://code.visualstudio.com/docs/sourcecontrol/overview)）。

- **自作で読む範囲**：`.git/HEAD` の枝の名前（信頼の前。[ADR-0005](0005-workspace-trust.md)）と、途中の操作を示すファイルの**有無**だけ。索引、オブジェクト、設定は自分で解釈しない。
- **`git-runner`** が、`spawn-guard` の種類 `git`（[ADR-0075](0075-spawn-guard-launch-specs.md)）で起動する唯一の入口になる。
  - 引数は配列で渡す。パスは標準入力から NUL 区切りで渡し（`--pathspec-from-file=- --pathspec-file-nul`）、型として解釈させない（`--literal-pathspecs`）。枝の名前は `--` と検査で守る。
  - 読む出力は、機械向けの形だけにする（`status --porcelain=v2 -z`、`for-each-ref --format`、`push --porcelain`、`diff` の本体）。人向けの文は読まず、そのまま見せる。言語の設定を変えないため、hook の文も利用者の言葉で出る。
  - 自動で動くものと、利用者が押したものを型で分ける。前者には、余分なロックを取らない指定（`GIT_OPTIONAL_LOCKS=0`）と、[ADR-0056](0056-credential-relay-and-repository-config-guard.md) の抑えを付ける。
- **必要なバージョン**：2.40 以上を支える（仮の値）。CI で 2.40 と最新の両方を試す。古い時と、ない時は、Git の画面にだけ理由と入れ方を示す。ほかの機能は動く。
- **同梱しない。** 利用者の設定と別の Git が 2 つできる。Git の条件（GPL）の扱いも増える。
- macOS の `/usr/bin/git` は、開発の道具がないと導入の窓を出す（**未検証**）。自動の起動の前に、道具の有無を先に見る。

2 を採らない理由：hook、認証、`filter`、新しいリポジトリの形式で、端末と違う結果になる。3 は、読みと書きで見え方がずれ、2 つの実装を追い続ける。

## Consequences

- 良くなること：端末と同じ結果になる。失敗を、同じコマンドで再現できる。
- 引き受けるコスト：プロセスの起動の時間（Windows で 1 回 30〜50ms と置く。未検証）。利用者の Git のバージョンの差。

## Confirmation

- 比べの試験：決めた操作の列を、`git-runner` と素の Git で別の写しに行い、`HEAD`、索引、作業ツリーが一致する。
- 悪い名前の試験：`-rf`、`:(exclude)*`、改行、NUL の手前までの全部のバイト、`%` を含む名前で、対象がその 1 ファイルだけ。
- lint：`git-runner` の外で、種類 `git` の起動を作れない。
