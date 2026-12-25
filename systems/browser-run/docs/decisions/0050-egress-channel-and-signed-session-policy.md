---
status: proposed
date: 2026-12-23
---

# ADR-0050: VM の通信は host-agent が包み、署名した方針を添えて送る

## Context

[ADR-0006](0006-egress-proxy-and-ssrf.md) は、VM の通信を `egress-proxy` の 1 本にし、どのセッションの通信かを `host-agent` が付けると決めた。残る問いは 2 つある。

- VM と `egress-proxy` の間をどの形でつなぐか。
- `egress-proxy` は内部への経路を持たない。セッションの許可リストをどうやって知るか。

確認したこと（2026-12-23）。

- Chromium は、HTTP プロキシを使うとき、名前解決をプロキシに任せる。`https://` は `CONNECT` を使う。`http://` のリクエストは、平文のままプロキシに届く。HTTP/1.1 のプロキシへの同時接続は、全ドメインの合計で 32 までである（[Chromium のプロキシの文書](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md)）。
- 同じ文書によると、`localhost` とリンクローカルの IP は、既定でプロキシを通らない。`--proxy-bypass-list="<-loopback>"` で、この例外を消せる。

## Options

方針の届け方で比べる。

1. **`session-service` が方針に署名し、`host-agent` が接続に添える**
2. `egress-proxy` が、内部の API に問い合わせる
3. `host-agent` が判定する

## Decision

1 を採用する。

### パスの形式

- VM のネットワークのポートから届くのは、`host-agent` がその VM のためだけに開く HTTP プロキシのポート 1 つにする。VM のネットワークの規則は `isolation.md` が持つ。
- `host-agent` は、接続ごとに `egress-proxy` への mTLS の経路を開き、セッションの方針を添える。中身は変えない。
- Chromium には、固定のプロキシと `<-loopback>` を渡す。これは使いやすさのためである。保護はネットワークの規則が担う。破られたブラウザが指定を無視しても、ほかに届く先はない。
- 送信先のアドレスを決めるのは `egress-proxy` だけである。`host-agent` は決めない。

### 方針

`session-service` が、セッションを割り当てるときに作り、KMS の非対称の鍵で署名する。

| 項目 | 中身 |
| --- | --- |
| 宛先の縛り | `session_id`、`host_id`、期限（寿命の終わり ＋ 5 分） |
| 一覧 | 種類（`list` か `public`）、許可、拒否。形は [ADR-0052](0052-allowlist-patterns-and-exceptions.md) |
| 送信 | IP の組（[ADR-0053](0053-egress-ip-pools-and-affinity.md)）、入り口の種類（セッション、1 回だけの操作、クロール） |
| 遅らせる指定 | ホストと、テナントの合計の速さ（[ADR-0089](0089-metadata-signals-and-human-stop.md) の R1）。ふだんは空 |
| 番号 | `policy_seq`。狭めるたびに 1 つ増える |

- `egress-proxy` は、署名、期限、`host_id` と mTLS の証明書の一致を確認する。1 つでも外れれば通さない。拒否リスト（[ADR-0017](0017-host-identity-and-quarantine.md)）で終わったセッションと、一覧の番号より古い方針も通さない。
- 途中で狭めたら、新しい番号の方針を出す。`egress-proxy` は、新しい番号を見たら古い番号を拒否し、合わなくなった接続を切る。
- `host-agent` は、新しい番号を受けたら、**次の接続を待たずに**、そのセッションの接続が開いている全部の `egress-proxy` に送る。受け取らないサーバーへの接続は、ホスト側で切る。それが済んでから、`session-service` に応答をする。

> 2026-12-24 の注記：3 つ目と、拒否リストを追加した。前は、新しい方針は次の接続に添えて届くだけだった。ページが新しい接続を開かなければ、拒否に追加した送信先への接続が開いたまま残った。ホストに届かないときは、古い番号のまま寿命まで通った（使い捨てのモデルで確認した）。

### 採用しなかった理由

- 2 は、内部への経路を作る。ADR-0006 の「判定を間違えても届かない」が崩れる。
- 3 は、段 3（ホストの乗っ取り）で判定ごと失う。1 なら、ホストが使えるのは、そこにいるセッションの方針だけである（[ADR-0002](0002-microvm-isolation-and-threat-model.md) の表のとおり）。

## Consequences

- 良くなること：`egress-proxy` は DB も内部の API も不要である。コントロールプレーンが止まっても、走っているセッションの判定は続く。
- 引き受けるコスト：
  - 乗っ取られたホストは、狭めた方針を届けずに「済んだ」と答えることができる。急いで止めるときは、ホストを外すか、全体の禁止リストを使う。
  - `http://` のリクエストでは、パスと中身が `egress-proxy` のメモリを通る。記録しない（[egress-control.md](../architecture/egress-control.md) の 4.6 節）。
  - 同時 32 接続の上限で、部品の多いページが遅くなりうる。`egress-bypass-poc` で、読み込みの時間も測る。

## Confirmation

- 署名なし、期限切れ、別のホスト、古い番号の方針を拒否する（DT-EGR-001 の E01・E02）。
- VM の root から、プロキシのポートのほかに 1 つも届かない（`egress-bypass`）。
- 性質：任意の順で方針が届いても、使われる番号は下がらない（PROP-EGR-002）。
