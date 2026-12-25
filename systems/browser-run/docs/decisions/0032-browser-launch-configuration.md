---
status: proposed
date: 2026-12-23
---

# ADR-0032: ブラウザの起動設定を 1 つに固定し、保護を外す設定を CI で禁じる

## Context

Chromium の振る舞いは、起動のフラグと管理のポリシーで大きく変わる。動かすために保護を外す設定（サンドボックスを切るなど）が、小さな差分で入りうる。これを 1 か所で決め、理由なく変えられないようにする。

確認したこと（2026-12-23）。

- Chrome 136 から、`--remote-debugging-pipe` などは、既定ではないデータの場所（`--user-data-dir`）を指定したときだけ効く（[Chrome の告知](https://developer.chrome.com/blog/remote-debugging-port)）。
- GPU のないサーバーで WebGL を描く方式（SwiftShader）への自動切り替えは、非推奨になった。使うには `--enable-unsafe-swiftshader` が要り、文書は、信頼しない内容を動かすためのものではないと書いている（[swiftshader.md](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/gpu/swiftshader.md)）。

## Options

1. **設定を 1 つの表に固定する。WebGL は動かさない**
2. 1 に加えて、WebGL をソフトで描く
3. 借り手が起動のフラグを追加できるようにする

## Decision

1 を採用する。設定の表の正本は [browser-supply-and-patching.md](../architecture/browser-supply-and-patching.md) の 4.4 節に置く。

- Chromium のサンドボックスとサイトの分離を有効のまま使う。境界には数えないが、段 1 を段 2 にしないために必要である（[ADR-0002](0002-microvm-isolation-and-threat-model.md)）。Chromium は、VM の中でも root で動かさない。
- 制御は管（pipe）だけで行い、ポートを開けない。
- 借り手は、フラグもポリシーも指定できない。変えられるのは、画面の大きさ・言語・時間帯のように、CDP で変えられるものだけ。
- 外への自動の通信（部品の更新、統計、クラッシュの報告、同期）を切る。ブラウザの更新は、世代の入れ替えだけで行う。
- WebGL・WebGPU は使えない。使えないことを「動かないものの一覧」に書く。

### 採用しなかった理由

- 2 は、「信頼しない内容には使わない」と書かれている方式を、信頼しない内容だけを開くサービスで使うことになる。VM の隔離があっても、段 2 になる経路を増やす。地図や 3D のサイトの要望が多ければ、装置と密度を含めて別の ADR で決める。
- 3 は、保護を外すフラグを 1 つずつ見分ける必要がある。

## Consequences

- 良くなること：起動設定の差分がいつも 1 つのファイルに出る。
- 引き受けるコスト：地図・3D・一部のゲームのサイトが動かない。本家も、普通のセッションと 1 回だけの操作では WebGL を使えない。試験用セッションでだけ使える（[変更の記録](https://developers.cloudflare.com/changelog/product/browser-run/)、2026-12-14 の項、確認日 2026-12-23）。

## Confirmation

- 動いている Chromium のフラグとポリシーを読み、表と比べる試験をイメージごとに行う。
- 禁じるフラグ（サンドボックス・サイトの分離・証明書の確認を外すもの、ポートを開けるもの）が、設定のどこかに現れたら CI が落ちる。この一覧を変えるには、セキュリティの承認が必要である（[ADR-0013](0013-agent-boundaries.md)）。
