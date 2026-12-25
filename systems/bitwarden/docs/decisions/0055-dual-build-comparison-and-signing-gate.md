---
status: proposed
date: 2026-12-23
---

# ADR-0055: 2 か所のビルドを署名前で比べ、一致したものだけを署名する

## Context

[ADR-0009](0009-client-integrity-and-distribution.md) は、独立した 2 つの環境でビルドし、ハッシュが一致したものだけを署名へ進めると決めた。何を比べるか、ストアが後から手を入れる分をどう扱うか、一致しないときにどうするかが残っている。

- Firefox の拡張は、束ねるツールや縮めるツールを使うとソースの提出が必要である。審査する人が指示どおりにビルドし、提出した拡張と差がないことを求める（[Source code submission](https://extensionworkshop.com/documentation/publish/source-code-submission/)、2026-12-23 に確認）。
- Android は、Play のアプリの署名鍵を Google が持つ。別に、開発者だけが持つ鍵で DEX とネイティブのライブラリのハッシュに署名する code transparency がある。OS は入れる時にこれを確認しない。リソースやマニフェストは対象外である（[Code transparency](https://developer.android.com/guide/app-bundle/code-transparency)、同日に確認）。
- iOS で、配られたアプリとローカルのビルドを利用者が比べる公式の方法は見つけられなかった（**未検証**）。

## Options

1. **署名前の成果物を 2 か所で比べ、一致しなければ例外なく止める**
2. 1 と同じだが、緊急の修正は 2 人が差を確認すれば進める（[VS Code の ADR-0072](../../../vscode/docs/decisions/0072-reproducible-unsigned-build-and-signing.md)）
3. 1 か所でビルドし、来歴の証明を付ける

## Decision

1 を採用する。

- **2 か所**：CI（A）と、`client-release` のアカウントの使い捨ての機械（B）。資格情報、イメージの作り手、依存の取り元を分ける。iOS は、管理の違う 2 台の Mac で行う。
- **比べるもの**：署名前の全ファイル。時刻、パス、並びの順を固定する。Web は、`index.html` と、配る時に付けるヘッダー（CSP など）の文面も成果物に数える。
- **一致しない部分**は、`repro-build-poc` で一覧にする。一覧は「ファイル、理由、差の形、期限」を持ち、追加するには暗号担当と Ops の承認が必要である。`vault-core` の成果物は、この一覧に載せられない。
- **署名**：DT-REL-001（[client-release.md](../architecture/client-release.md) の 4.2 節）の全行を満たしたハッシュにだけ、KMS の鍵の使用を許す。承認は、成果物のハッシュに結んだパスキーの応答で行い、署名側が自分で確認する。
- **Android** は code transparency も付ける。鍵は `client-release` の KMS に置き、公開鍵を公開の記録に載せる。`vault-core` はネイティブのライブラリなので、対象に入る。
- **Firefox** の審査へ渡すソースと手順は、B の手順と同じものを使う。3 つ目の独立したビルドになる。

2 を採らない理由：この題材では、悪い 1 回で動かした全員の中身を失う。緊急の時こそ、侵害された CI からの成果物を見分けたい。サーバー側で止める手（[ADR-0058](0058-minimum-and-blocked-client-versions.md)）があるので、待てる。3 は、破られた CI も正しい証明を作れる。

## Consequences

- 良くなること：CI か署名の環境のどちらか 1 つの侵害では、署名まで進めない。
- 引き受けるコスト：ビルドのツールの更新で一致が壊れると、直るまで何も出せない。Mac を 2 か所で持つ。
- 残存リスク：2 か所に同じ依存の悪いコードが入れば、一致したまま通る。これは依存関係の固定と 7 日の待ちで狭める。

## Confirmation

- 異常系のテスト：1 バイト違う成果物、承認のハッシュの違い、同じ人の 2 回の承認、期限の切れた例外リスト。
- 毎週、直近のリリースを両方で作り直し、一致を確認する。
- `repro-build-poc`（E2 の前）。
