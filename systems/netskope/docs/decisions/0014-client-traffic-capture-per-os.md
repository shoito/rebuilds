---
status: proposed
date: 2026-12-21
---

# ADR-0014: 端末の通信を OS の接続ごとの仕組みで捕まえる

## Context

[ADR-0003](0003-steering-tunnel-and-pop-selection.md) で、端末のクライアントが TCP の 80・443 の接続を捕まえ、接続ごとのフローとして PoP に運ぶと決めた。どの OS の仕組みで捕まえるかを決める。

- 捕まえる仕組みは OS ごとに違う。Windows はネットワークのドライバの層、macOS は Network Extension（[architecture/README.md](../architecture/README.md) の 4 節）。
- PoP は、元の送信先の名前（ホスト名）をフローの最初に受け取りたい。名前が分からないと、復号しない規則・例外リスト・ECH の送信先の扱いが弱くなる（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）。
- 捕まえ損ねた接続は、検査なしで直接に出る。何も知らせずに通す経路を作らない（[ADR-0004](0004-fail-open-and-fail-closed.md)）。
- OS の更新でクライアントが壊れると、社員の通信が止まるか、検査なしで出る。

## Options

1. **仮想のネットワーク装置（TUN）で端末の IP の通信をすべて受け、クライアントの中の TCP の実装で接続に組み立て直す**
2. **OS の接続ごとの仕組みで TCP の接続を受ける**（Windows は WFP の接続の段階の振り向け、macOS は `NETransparentProxyProvider`）
3. **OS のプロキシの設定（PAC）だけを書き換える**

## Decision

2 を採用する。

- Windows：WFP（Windows Filtering Platform）の接続の段（ALE の connect の振り向け）で、TCP の 80・443 の接続をクライアントのサービスへ振り向ける。カーネルの部品は振り向けだけを持ち、判断（例外の照合、フローの組み立て）はユーザー空間の Rust の共通の部分で行う。
- macOS：`NETransparentProxyProvider` で TCP の 80・443 の接続を受ける。接続ごとに、元の送信先の IP・ポートと、アプリの識別子（署名の ID）が分かる。
- 送信先の名前：クライアントは端末の DNS の応答を観て、`IP → 名前` の対応をローカルに持つ（DNS の問い合わせ自体は端末の DNS へそのまま出す。PoP に送らない）。フローの最初に、捕まえたときの名前を付ける。対応がないときは名前なしで送り、PoP は TLS の SNI か HTTP の `Host` で補う。
- 例外の照合（[ADR-0003](0003-steering-tunnel-and-pop-selection.md) の例外リスト）は、捕まえた直後に共通の部分で行う。例外に当たった接続は直接に出し、件数を記録する（社員の通信の中身は記録しない）。
- UDP/443（QUIC）：S1 は QUIC を復号しない（[ADR-0005](0005-tls-interception-and-tenant-ca.md)）。クライアントは、例外に当たらない UDP/443 の送信先への送信を止め、ブラウザを TCP に戻す。
- 共通の部分（`client-core`）は OS によらない Rust の crate にし、OS の部分は捕まえと設定の読み書きだけにする。`client-sim` は OS の部分の代わりに、捕まえた接続を合成して `client-core` に渡す。
- 対象の OS の範囲（S1）：Windows 11 と macOS の、OS の提供者が保守している最新の 3 つのバージョン。iOS・Android は S1 の後半に基本の経路制御だけ（intent）。

### 他の案を選ばなかった理由

- **1（TUN）**：TCP の 80・443 以外も受けられるが、S1 は運ばない（ADR-0003）。クライアントの中に TCP の実装を持つことになり、OS の TCP との食い違い（ウィンドウ、再送、MTU）が新しい障害の元になる。アプリの識別子が取りにくい。S3 のクラウドのファイアウォールで全ポートを扱うときに見直す。
- **3（PAC だけ）**：アプリが PAC を無視すれば捕まらず、何も知らせずに直接に出る。端末証明書の相互 TLS（[ADR-0012](0012-identity-federation-and-user-binding.md)）も使えない。クライアントのない場合の入口としてだけ残す（ADR-0003）。

## Consequences

- 良くなること：
  - 接続ごとに元の送信先とアプリが分かり、フローの形（ADR-0003）とそのまま合う。
  - OS の TCP をそのまま使い、クライアントの中に TCP の実装を持たない。
  - 判断が共通の Rust の crate にあり、`client-sim` で OS なしに試せる。
- 引き受けるコスト：
  - Windows のカーネルの部品（WFP の振り向け）の署名と配布、OS の更新ごとの互換の確認が必要である。
  - macOS は、利用者か MDM が Network Extension を許可しないと動かない。MDM の構成の雛形を配る。
  - DNS の応答を観られない場合（アプリが独自の DNS over HTTPS を使う）、名前なしのフローが増える。名前なしの率を監視する。

## Confirmation

- `client-sim` の表駆動テスト（DT-STEER-001）：捕まえた接続ごとに、例外に当たる・当たらないと、名前の付け方が表のとおりになる。
- 実機の試験：対象の OS のバージョンごとに、捕まえ損ねた TCP の 80・443 の接続 0（監視用端末の送信先が PoP の記録に出ることで確認する）。
- 監視：名前なしのフローの率、例外に当たった接続の率を、テナントと OS のバージョンごとに見る（observability の領域）。
