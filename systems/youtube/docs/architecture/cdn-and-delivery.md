# CDN and delivery: YouTube

セグメントとマニフェストを視聴者へ届けるところを決める。CDN の層（エッジ、Origin Shield、自前の中間のキャッシュ `origin-cache`、S3）、エッジのトークンと署名の検証、キャッシュのキーと期限、`origin-cache` の振り分けと入れる規則とリクエストの合流、ロングテールのヒット率の計算、人気の急上昇への事前の配置、措置での配信停止（60 秒以内の拒否リスト）、地域の制限、S2 の複数の CDN、費用を扱う。

前提となる決定は次のとおり。

- S1 は CloudFront と Origin Shield と自前の中間のキャッシュ。S2 から複数の CDN。署名付きの URL（6 時間、ライブは配信の間）。措置は拒否リストで 60 秒以内（[ADR-0005](../decisions/0005-cdn-and-origin-strategy.md)）
- セグメントの URL は中身が変わらない。索引で範囲の読み出しに直す（[ADR-0004](../decisions/0004-cmaf-packaging-and-drm-scope.md)、[ADR-0019](../decisions/0019-cmaf-files-segment-index-and-url-layout.md)）
- マニフェストは対応機能の組ごとに共有する（[ADR-0020](../decisions/0020-manifest-generation-and-capability-classes.md)）
- 措置は記録してから適用する。`playable()` のキャッシュは 60 秒以内（[ADR-0009](../decisions/0009-single-tenant-and-playable.md)）
- X の題材の拒否リストの形式（[X の ADR-0033](../../../x/docs/decisions/0033-media-delivery-and-takedown.md)）

この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0025](../decisions/0025-edge-token-signing-and-cache-keys.md) | エッジのトークンをパスの先頭（`/t/{kid}.{exp}.{caps}.{rg}.{sig}/`）に置き、エッジ関数が確認してから取り除いてキャッシュのキーにする。HMAC の鍵は KeyValueStore に 2 つ並べて置く。セグメントは 1 年、VOD のマニフェストは 1 時間 |
| [0026](../decisions/0026-origin-cache-routing-admission-and-coalescing.md) | `origin-cache` は AZ ごとのリング（rendezvous のハッシュ）にし、AZ をまたがない。NVMe に入れるのは 24 時間に 2 回目のリクエストと、動画の最初の 3 セグメントとライブ。同じ鍵の同時の外れは 1 つの S3 の読み出しにまとめる |
| [0027](../decisions/0027-takedown-deny-list-within-60s.md) | 措置は outbox から `delivery-blocker` が、KeyValueStore の拒否キー、`playable()` のキャッシュ、`origin-cache` の拒否の集合、cache tag の無効化の 4 つを並べて適用する。拒否キーは 7 日で外す。決定から新しい配信の 403 まで p99 30 秒、上限 60 秒 |

## 1. 範囲

- 扱う：
  - 層の構成とリクエストの流れ、VOD とライブのパスの振り分け
  - エッジのトークン、署名鍵の回し、キャッシュのキーと期限
  - `origin-cache`：振り分け、NVMe のキャッシュ、入れる規則、索引の参照、リクエストの合流
  - ヒット率の計算（ロングテール）
  - 人気の急上昇への事前の配置
  - 措置での配信停止と、その取り消し
  - 地域の制限のエッジでの判定
  - S2 の複数の CDN と振り分け、S3 の ISP の中のキャッシュの判断の基準
  - 配信費用の内訳
- 扱わない：
  - マニフェストとセグメントの中身（[packaging-and-drm.md](packaging-and-drm.md)）
  - ライブのオリジン（部分セグメントとリクエストの保留）の中身（[live-streaming.md](live-streaming.md)）。この文書はパスの振り分けだけ
  - 措置の判断（comments-and-moderation、copyright-claims-and-disputes の領域）
  - CloudFront と WAF の全体構成、ネットワーク（infrastructure の領域、security の領域）
  - 単価の確定（capacity の領域）

## 2. 要件

| 要件 | 目標 | NFR |
| --- | --- | --- |
| 配信の成功 | セグメントのリクエストの成功 月間 99.99%（エッジ） | NFR-008、K9 |
| キャッシュの外れ | バイトで 5% 以下（CDN から本システムのオリジンへ） | NFR-008 |
| 開始の速さ | セグメントの外れでも開始 p95 2.5 秒に入る。`origin-cache` の応答 p95 50 ms（NVMe）・200 ms（S3） | NFR-003 |
| 措置 | 決定から新しい再生とセグメントの配信が止まるまで 60 秒以内 | NFR-014、K10 |
| 人気の急上昇 | 1 つの動画へ同時に 10 万の再生を始めても、S3 の GET を 1 セグメントあたり数回に抑える | [quality.md](../quality.md) の 2.2.1 節 H |
| CDN の障害（S2） | 1 つの CDN の障害で 5 分以内に他へ移す | NFR-008 |
| 費用 | 配信 1 GB あたり 0.02 USD（S1 の予算） | [architecture/README.md](README.md) の 2.1 節 |

## 3. AWS と本家（確認したこと）

いずれも 2026-10-10 に確認。

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| Origin Shield | エッジとリージョンのエッジキャッシュの外れを 1 つの層にまとめ、同じオブジェクトのリクエストを合わせて、オリジンへのリクエストを 1 つにまで減らす。東京（ap-northeast-1）で使える。オリジンと同じリージョンにある、リージョンのエッジキャッシュからのリクエストは Origin Shield を通らない | [Use Amazon CloudFront Origin Shield](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html) |
| KeyValueStore | エッジ関数から読める鍵と値の保存先。鍵 512 バイト、値 1 KB、1 つの保存先 5 MB、1 回の更新 50 鍵か 3 MB、関数あたり保存先 1 つ | [Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)、[KeyValueStore](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/kvs-with-functions.html) |
| KeyValueStore の伝わる速さ | 公式文書に数値はない。AWS のブログは数秒で全エッジに広がると書く（数値は**未検証**。`delivery-block-list` で測る） | [AWS のブログ](https://aws.amazon.com/blogs/aws/introducing-amazon-cloudfront-keyvaluestore-a-low-latency-datastore-for-cloudfront-functions/) |
| CloudFront Functions | 関数の大きさ 10 KB、メモリ 2 MB | [Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html) |
| 無効化 | パスか cache tag で 1 秒に 150 件、ワイルドカードは 1 秒に 1 件。cache tag はオリジンのレスポンスヘッダーで付け、1 オブジェクト 50 個まで、`#` のヘッダーで無効化する。完了までの時間は書かれていない（**未検証**） | [Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)、[Invalidating content by cache tags](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/invalidation-by-tags.html) |
| ディストリビューションの既定の上限 | 転送 150 Gbps、リクエスト 25 万件/秒（引き上げを申請できる）。キャッシュできる最大 50 GB。オリジンの応答待ち 1〜120 秒 | [Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html) |
| S3 のリクエストの速さ | 分けた接頭辞ごとに GET・HEAD 5,500 件/秒以上。急に上げると 503 が出ることがある。小さなオブジェクトの最初のバイトまで 100〜200 ms | [Optimizing Amazon S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html) |
| 本家の CDN の構成、ISP の中のキャッシュ | 本家の公式資料で、本システムに使える数値は確認できなかった（**未検証**） | — |

- S1 の配信の平常時のピーク 0.3 Tbps（催しの日 0.9 Tbps）と、ライブの LL-HLS のリクエスト（20 万人で 120 万件/秒。[live-streaming.md](live-streaming.md) の 6.5 節）は、既定の上限を超える。VOD・ライブ・画面と API の 3 つのディストリビューションに分け、上限をそれぞれ申請する（`vod` 0.6 Tbps・50 万件/秒は E5 の前、`live` 1.2 Tbps・250 万件/秒は E12 の前。[ADR-0064](../decisions/0064-accounts-network-and-edge-distributions.md)、[infrastructure.md](infrastructure.md) の 3.3 節）。

## 4. 層と流れ

```mermaid
flowchart LR
    P[プレイヤー] --> E[CDN のエッジ<br/>エッジ関数：トークン、拒否、地域]
    E --> R[リージョンのエッジキャッシュ<br/>と Origin Shield（東京）]
    R --> N[NLB（AZ ごと、AZ をまたがない）]
    N --> OC1[origin-cache AZ-a のリング]
    N --> OC2[origin-cache AZ-c のリング]
    N --> OC3[origin-cache AZ-d のリング]
    OC1 --> S3[(S3 東京)]
    OC1 --> MS[manifest-service]
    OC1 --> LO[live-origin]
```

| パス | `origin-cache` の扱い |
| --- | --- |
| `/v/...`（VOD のセグメント、`init`、字幕、縮小の画像） | 索引で範囲の GET に直す。NVMe に入れる |
| `/m/{mf}/...`（マニフェスト。`mf` は形式の番号、[ADR-0071](../decisions/0071-encoder-pinning-reencode-and-manifest-format-versions.md)） | `manifest-service` へ。1 分だけメモリに持つ |
| `/l/...`（ライブのプレイリストと部分） | `live-origin` へそのまま渡す。リクエストの保留を切らない（[live-streaming.md](live-streaming.md)） |
| `/v/...` のライブの DVR の古いセグメント | VOD と同じ（S3 から） |

## 5. エッジのトークン（ADR-0025）

### 5.1 形

```
https://<brand>video.<domain>/t/{kid}.{exp}.{caps}.{rg}.{sig}/v/{video_id}/{gen}/{rendition}/{seq}.m4s
  kid  = 鍵の番号（1 文字）
  exp  = 期限（UNIX 秒、36 進）
  caps = 対応機能の組（ADR-0020）
  rg   = 許す地域（`jp`、`*` など。S1 は日本だけ）
  sig  = base64url(HMAC-SHA256(key[kid], video_id | caps | rg | exp)) の先頭 22 文字（128 ビット）
```

- トークンは `video_id` に結び付く。パスの `video_id` と組み合わせて確認するので、別の動画には使えない。
- 視聴者ごとの値を持たない（視聴者は再生トークンで識別する。ADR-0023）。同じ動画・同じ組・同じ時間帯の視聴者は同じ形のトークンを持ちうるが、キャッシュのキーから外すので関係しない。
- マニフェストの中のセグメントの URI は相対のパスで、プレイヤーが `/t/...` を含めて解決する（[packaging-and-drm.md](packaging-and-drm.md) の 5.3 節）。

### 5.2 エッジ関数（視聴者のリクエスト時）

1. パスの先頭の `/t/...` を分け、`exp` が今より後か確認する。
2. KeyValueStore の `k:{kid}` から HMAC の鍵を読み、`sig` を確認する。違えば 403。
3. `b:{video_id}` が KeyValueStore にあれば 403（措置。10 節）。値に地域（`r`）があれば、視聴者の国（`CloudFront-Viewer-Country`）がその中にある時だけ 403 にする。
4. 視聴者の国（`CloudFront-Viewer-Country`）が `rg` に含まれなければ 403（地域。11 節）。
5. `/m/` のパスなら、パスの `caps` とトークンの `caps` が同じか確認する。
6. URI から `/t/...` を取り除き、キャッシュのキーにする。クエリ文字列も鍵に入れない（ライブの `_HLS_msn`・`_HLS_part` だけを残す）。

- 鍵は KeyValueStore に 2 つ（今と次）を置き、30 日ごとに回す。再生の API は新しい鍵で署名し、エッジは両方で確認する。
- 公開鍵の署名（Ed25519）をエッジ関数で確認できるかは**未検証**。できれば再生トークンと 1 つにまとめる（[ADR-0023](../decisions/0023-playback-token-and-qoe-metrics.md)）。

### 5.3 キャッシュの期限

| 対象 | エッジ | 端末 | 備考 |
| --- | --- | --- | --- |
| VOD のセグメント・`init` | 1 年 | 1 日 | URL は中身が変わらない |
| VOD のマニフェスト | 1 時間 | 1 分 | 世代の切り替えで cache tag を無効化 |
| ライブのプレイリスト | 部分の長さ（0.5 秒） | なし | リクエストの保留の URL は `_HLS_msn`・`_HLS_part` ごと |
| ライブの部分・セグメント | 1 日（DVR の間） | 1 日 | — |
| 字幕・縮小の画像 | 1 日 | 1 日 | `rev` で変わる |
| エッジ関数の 403 | キャッシュしない | — | 取り消しをすぐ適用するため |

- `origin-cache` は応答に cache tag のヘッダー（`v:{video_id}`）を付ける。措置と世代の切り替えは、この tag で無効にする。

## 6. `origin-cache`（ADR-0026）

### 6.1 振り分け

- CloudFront のオリジンは NLB。AZ ごとの IP を持ち、AZ をまたぐ振り分けを切る。
- 各 AZ の中で、ノードは rendezvous のハッシュリングを作る。鍵は `video_id / gen / rendition / seq`。リクエストを受けたノードは、持ち主のノードへ 1 回だけ渡す（AZ の中）。
- AZ をまたがないので、AZ の間の転送費用がかからず、1 つの AZ の障害が他のリングに広がらない。代わりに、同じセグメントを 3 つの AZ がそれぞれ S3 から読む（最大 3 回）。

### 6.2 NVMe のキャッシュと入れる規則

| 規則 | 中身 |
| --- | --- |
| 入れる | 24 時間に 2 回目のリクエスト（頻度スケッチで覚える）。動画の最初の 3 セグメント（開始の速さ）とライブの DVR は 1 回目から |
| 追い出し | 区画付きの LRU（見習いの区画 20%、保護の区画 80%） |
| 索引 | `SIX1` をメモリに 8 GB まで（12 時間の動画でも 1 本 173 KB） |
| 確認 | 返す前に範囲の先頭が `styp` か確認する（[packaging-and-drm.md](packaging-and-drm.md) の 9 節） |
| 拒否の集合 | 措置の `video_id` の集合（10 節。起動時と 1 分ごとに、すべての一覧を読み直して入れ替える）と、`drm_required` の動画のクリアのパス（[packaging-and-drm.md](packaging-and-drm.md) の 8.6 節） |

- 1 回しか見られないロングテールのセグメントで、NVMe が埋まって人気の中程度のセグメントが追い出されるのを、入れる規則で防ぐ。

### 6.3 リクエストの合流

- 持ち主のノードは、同じ鍵の外れが同時に来たら、1 つの S3 の範囲の GET だけを出し、残りは結果を待つ（同じ飛行）。
- Origin Shield も同じオブジェクトのリクエストを合わせる（3 節）。人気の急上昇では、S3 の GET は 1 セグメントあたり最大で「AZ の数（3）」になる。

### 6.4 S1 の大きさ

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| ピークの外れの転送 | 30 Gbps（0.3 Tbps × 10%） | エッジとリージョンのキャッシュのヒットを 90% と見込む（7 節） |
| ノード | AZ ごとに 3（計 9）＋予備 3。`im4gn.4xlarge`（NVMe 7.5 TB、25 Gbps、1.707 USD/時間。[ADR-0065](../decisions/0065-media-fleets-msk-and-storage-tiers.md)） | 1 つの AZ のリング 約 22 TB。AZ を 1 つ失っても残りで 30 Gbps |
| 外れの応答 | p95 50 ms（NVMe）、200 ms（S3） | S3 の最初のバイトまで 100〜200 ms（3 節） |

## 7. ヒット率の計算（ロングテール）

### 7.1 モデル

- S1 の 1 年目の終わり：動画 約 260 万本（1,440 時間/日 × 365 日 ÷ 平均 12 分）、視聴 約 750 万回/日（100 万時間/日 ÷ 平均 8 分）、配信 約 900 TB/日。
- 動画の人気は Zipf の分布（順位 `i` の動画の視聴の速さ ∝ `1 / i^α`）と仮定し、`α` を 0.8〜1.0 で見る（本システムの仮定。`cdn-cost-poc` で自前の分布に置き換える）。
- LRU のキャッシュのヒット率は、Che の近似で求める：特性の時間 `T` を `Σ_i size × (1 − e^(−λ_i T)) = C` で決め、ヒット率 = `Σ_i λ_i (1 − e^(−λ_i T)) / Σ_i λ_i`。動画 1 本のキャッシュの大きさは 0.18 GB（12 分 × 2 Mbps の 1 段ぶん）と置く。

### 7.2 結果

リクエストのヒット率に必要なキャッシュの大きさ（実効）：

| `α` | 上位 1% の動画の視聴の割合 | 80% に必要な大きさ | 90% | 95% |
| --- | --- | --- | --- | --- |
| 0.8 | 37% | 223 TB | 326 TB | 390 TB |
| 0.9 | — | 142 TB | 264 TB | 351 TB |
| 1.0 | 70% | 51 TB | 160 TB | 273 TB |

- 尾が重い（`α` 0.8）と、95% のヒットに約 390 TB の実効のキャッシュが必要である。CloudFront のリージョンのエッジキャッシュの容量は公開されていない（**未検証**）。NFR-008 の 5% を満たすかは、`cdn-cost-poc` で実測する。
- 動画の中の人気の偏り（最初の数セグメントが多く見られる）は、このモデルより有利に動く。

### 7.3 層ごとの割合（S1 の見込み）

| 層 | ヒット | その層まで来るバイト（1 日） |
| --- | --- | --- |
| エッジとリージョンのキャッシュ | 90%（目標 95%） | 900 TB |
| `origin-cache`（AZ ごとのリング、入れる規則） | 外れの流れの 50% | 90 TB |
| S3 | — | 45 TB（約 4,500 万 GET、1 セグメント 1 MB） |

- S3 の GET の費用は、東京の公開の価格の概算（1,000 件あたり約 0.00037 USD。**未検証**）で 1 日約 17 USD。小さい。
- `origin-cache` の価値は費用より、外れの応答の速さ（NVMe と S3 の最初のバイトの差）、リクエストの合流、S3 の接頭辞ごとのリクエストのレート制限（5,500 GET/秒）の手前で受けることにある。
- CDN の外れの割合（10%）を 5% に近づけるのが、費用の主な手段ではない。配信の費用はエッジの転送（ヒットでも外れでも同じ量）で決まる。外れは開始の速さと、Origin Shield のリクエストの費用に効く。

## 8. 人気の急上昇への事前の配置

| きっかけ | 配置 |
| --- | --- |
| 仮の視聴が 1 時間に 200 回を超えた（AV1 の条件と同じ。[ADR-0016](../decisions/0016-av1-promotion-rule-and-cost.md)） | 3 つの AZ のリングに、H.264 の上位 4 段と音声の最初の 8 セグメント（32 秒）を読み込む |
| 登録者 10 万以上のチャンネルの予約の公開の 5 分前 | 同上。加えて、東京と大阪の EC2 の `warmer` が CloudFront を通して同じ URL を取り、リージョンのエッジキャッシュをウォームアップする |
| プレミア公開・ライブの開始 | ライブは事前の配置をしない（まだない）。`live-origin` のリクエストの保留と Origin Shield の合流で受ける |

- `warmer` の取得は CDN の転送の費用がかかるが、数十 MB/動画で小さい。
- 人気急上昇の試験：公開の直後に同時に 10 万の再生を始め、S3 の GET が 1 セグメントあたり 3 回以下、開始時間が NFR-003 に入ることを確認する（[quality.md](../quality.md) の 2.2.1 節 H）。

## 9. 費用（S1、月）

| 項目 | 見込み | 前提 |
| --- | --- | --- |
| CDN の転送 | 約 54 万 USD（公開の価格なら約 173 万 USD） | 27 PB × 0.02 USD（予算の単価。約 69% の約定の値引きが前提で、率は**未検証**。選択肢と推奨の既定は [architecture/README.md](README.md) の 2.1 節、PM の判断待ち） |
| エッジ関数の実行 | 約 3,000 USD | セグメントのリクエスト 約 270 億件/月 × 100 万回 0.10 USD（`AmazonCloudFront` の価格表、2026-10-03 の公開分） |
| Origin Shield のリクエスト | 小さい（東京リージョンのエッジキャッシュからのリクエストは通らない。3 節） | — |
| `origin-cache` | 9 ノード（単価は capacity の領域） | 6.4 節 |
| S3 の GET | 約 500 USD | 7.3 節 |

- 配信費用制御の手段は、平均のビットレート（ラダー、`mobile_top`、AV1）と、CDN の単価（約定、S2 の複数の CDN）である。

## 10. 措置での配信停止（ADR-0027）

### 10.1 流れ

```mermaid
sequenceDiagram
    participant M as 措置の判断
    participant DB as Aurora
    participant R as relay
    participant B as delivery-blocker
    participant K as KeyValueStore
    participant V as playable のコピー
    participant O as origin-cache
    participant CF as CloudFront の無効化
    M->>DB: 措置の記録と outbox（delivery_block）を同じトランザクションで
    R->>B: 合図（delivery_block か delivery_unblock。1 秒以内）
    B->>K: 保存先の現在の ETag を読む
    B->>DB: その動画を止める元を、writer からすべて読む
    par すべての地域を止める元が残っていれば、並べて適用する
        B->>K: b:{video_id} を置く（読んだ ETag が条件）
        B->>V: blocked にする（再生の API、マニフェスト、ライセンス）
        B->>O: SNS で拒否の集合に追加する
        B->>CF: #v:{video_id} の無効化
    end
    B->>DB: delivery_blocks に各段階の時刻を書く
```

| 段 | 効く範囲 | 時間の見込み |
| --- | --- | --- |
| `playable()` のキャッシュ | 新しい再生の API、マニフェストの生成、ライセンス | 2 秒 |
| KeyValueStore の `b:` | エッジでキャッシュにあるセグメントとマニフェスト（トークンを持つ視聴者を含む） | 置く API 2 秒＋全エッジへの伝わり（数秒と見込む。**未検証**） |
| `origin-cache` の拒否 | エッジの外れ | 2 秒 |
| cache tag の無効化 | エッジキャッシュの中身そのもの | 完了の時間は**未検証**。拒否キーが先に効くので、60 秒の目標はこれに頼らない |
| ライブ | 配信の差し替えの画面（[live-streaming.md](live-streaming.md) の 8 節） | 10 秒 |

- 目標：決定から新しい配信の 403 まで p99 30 秒、上限 60 秒（NFR-014）。監視用措置（毎日）で測る（[quality.md](../quality.md) の 2.2.1 節 I）。
- 記録してから適用する（AGENTS.md）。outbox の行がない措置は、配信を止めない。

**止めるか外すかは、イベントの中身でなく、現在の元で決める。** 1 本の動画を、措置、照合によるブロック、削除の申出、チャンネルの終了が別々に止めることがある。`delivery-blocker` は、どのイベントを受けても同じ手順を踏む。

1. KeyValueStore の現在の ETag を読む。ETag は保存先の全体に 1 つで、書き込みの条件になる（[PutKey](https://docs.aws.amazon.com/cloudfront/latest/APIReference/API_kvs_PutKey.html)、2026-12-24 に確認）。
2. その動画を止める元（取り消していない措置、ブロックになる申し立て、削除の申出、終了したチャンネル）を writer からすべて読む。`delivery_blocks` には、残っている元の行を追加し、停止を求めなくなった元の行に `lifted_at` を書く。
3. すべての地域を止める元が 1 つでも残っていれば、4 つの経路を止める。地域だけの元しか残っていなければ、その地域を合わせて、`b:` の値（`r`）とキャッシュに入れる。ほかの地域では表示するので、`origin-cache` の拒否リストと無効化には入れない。元が 1 つもなければ、すべてを外す。
4. KeyValueStore には、1 の ETag を条件に書く。拒否されたら 1 からやり直す。元を先に読むと、その後に入った別の元の鍵を消すことがある。

終了したチャンネルのように動画が多い時は、1 回の更新に 50 の鍵までまとめる（[CloudFront の上限](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)、2026-12-24 に確認）。

`origin-cache` のノードは、起動時と 1 分ごとに、すべての地域を止める元が残る動画の一覧（`delivery-blocker` が 1 分ごとに writer から作り直す S3 の `deny/origin.bin`）を読んで、リストを入れ替える。SNS は、それまでの間を早めるだけである。

> 2026-12-24 の注記：前は、`delivery_block` で鍵を置き、`delivery_unblock` で鍵を外していた。照合によるブロックと措置が重なった動画では、申し立てが外れると、措置が残っているのに再生できた。遅れて届いた古い停止が、取り消し後に鍵を置き、許した動画が再生できないこともあった。SNS の通知は順が入れ替わることがあり、1 つのノードだけが違う応答を返し続けた。地域だけの停止には鍵を置かなかったので、その地域でも、渡したトークンで最長 6 時間再生できた（使い捨てのモデルで確認した）。

### 10.2 拒否キーの寿命と容量

- `b:{video_id}` は 7 日で外す。それまでに、エッジのトークン（最長 6 時間）はすべて切れ、新しいトークンは `playable()` が出さず、キャッシュは無効化され、`origin-cache` は拒否を続ける。外す作業も 10.1 節の順に従う。ETag を先に読み、7 日以内に決めた停止が残っていないことを見てから、その ETag を条件に消す。
- 1 つの鍵は約 100 バイト（鍵 34 バイト＋値＋管理の分）と見込み、5 MB の保存先に約 5 万件。HMAC の鍵（`k:`）と同じ保存先（関数あたり 1 つ）。
- 1 日の措置が 5,000 件を超えて保存先の 80% に達したら、寿命を 24 時間に縮める（トークンの 6 時間より長いので安全）。それでも足りなければ Ops を呼ぶ。

### 10.3 取り消し

- 異議・再審査で措置を取り消したら、10.1 節の手順で元を読み直す。ほかに止める元がない時だけ、`b:` を消し、キャッシュと `origin-cache` の拒否を外す。残っていれば、止めたままにする。エッジの 403 はキャッシュしないので、外せばすぐに再生できる。無効化は不要である。

## 11. 地域の制限

- 照合方針の地域（copyright-claims-and-disputes の領域）と、措置の地域での非表示は、`playable(viewer, video, region)` が判定し、再生の API がエッジのトークンの `rg` に許す地域を入れる。
- エッジは視聴者の国のヘッダーと `rg` を比べる。S1 は日本だけを対象にし（[intent.md](../intent.md)）、`rg` は `jp` か、地域の制限のない `*`。
- 再生の途中で地域の方針が変わった動画は、措置と同じ経路で止める。`rg` の狭まりは、新しいトークンから効く。渡したトークン（最長 6 時間）は、拒否キーの値にある地域（`r`）で止める（10.1 節）。

## 12. 複数の CDN（S2）

- 2 つ目の CDN を追加し、再生の API が CDN のホストを返す形で振り分ける（DNS の振り分けではない。ADR-0005）。
- 重み：プレイヤーの QoE（開始時間、再バッファ、速さ）を CDN ごと・ISP（ASN）ごとに 5 分ごとに集め、良い CDN の重みを上げる。約定の量の上限で頭を抑える。
- プレイヤーは、セグメントの失敗が 3 回続いたら、再生の API が返した予備のホストへ移る。1 つの CDN の障害で 5 分以内に移る（NFR-008）。
- エッジのトークン・拒否リスト・cache tag の無効化は、CDN ごとの差を口 `EdgeAdapter` の後ろに隠す。どの CDN でも 10 節の 60 秒を満たせることを、2 つ目の CDN を選ぶ条件にする。
- 2 つ目の CDN のオリジンは、CloudFront の Origin Shield を通す形（AWS の文書の複数の CDN の例。3 節）と、`origin-cache` を直接見せる形を `multi-cdn-poc` で比べる。

## 13. ISP の中のキャッシュ（S3 の規模）

- 判断の基準：1 つの ISP への配信のピークが 100 Gbps を超え、その ISP の中に置く機器の費用（機器、運用、回線）が、その ISP への CDN の転送の費用の 30% 未満になるとき。S2 の計測（CDN の ISP ごとの転送）から毎四半期に計算する。
- 置く中身は人気の動画の夜間の事前の配置と、ライブの中継。拒否リストと署名の検証を機器の中でも行えることを条件にする。

## 14. 失敗と回復

| 失敗 | 起きること | 回復 |
| --- | --- | --- |
| `origin-cache` のノードの停止 | リングの一部の鍵が外れる | rendezvous のハッシュで、そのノードの鍵だけが他へ移る。NLB のヘルスチェックで外す |
| 1 つの AZ の停止 | その AZ のリングが使えない | CloudFront は残りの AZ の IP へ。残り 2 つのリングで 30 Gbps を受けられる大きさにする |
| S3 の 503（急なリクエスト） | 外れの応答が遅れる | リクエストの合流と、指数バックオフ。人気の急上昇は事前の配置で避ける |
| `origin-deny` の通知の欠落・入れ替わり | `origin-cache` のノードごとに拒否が食い違う | 1 分ごとに一覧を読み直して揃う。その間も、エッジの `b:` が止める |
| KeyValueStore の更新の失敗 | 拒否がエッジに効かない | `delivery-blocker` がやり直す（10 秒ごと、5 回。ETag で拒否された時は、すぐに 10.1 節の 1 から）。`playable()` と `origin-cache` の拒否は効いている。60 秒を超えたら Ops を呼び、パスの無効化を追加する |
| エッジ関数の誤り（デプロイ） | すべてのリクエストが 403 か、すべてを通す | 関数は段階のデプロイ（ステージングのディストリビューション）にし、監視用動画と監視用措置の両方が通ってから出す |
| HMAC の鍵の漏れ | 期限内のトークンを作られる | 鍵を外し（`k:` を消す）、新しい鍵で再生の API を出し直す。プレイヤーは 403 で再生の API を呼び直す |
| CloudFront の障害（S1） | 再生が止まる | S1 は 1 つの CDN（ADR-0005）。S2 で複数の CDN |

## 15. 上限

| 対象 | 値 |
| --- | --- |
| エッジのトークン | 6 時間（ライブは配信の間、6 時間ごとに取り直す） |
| HMAC の鍵 | 2 つ、30 日で回す |
| 拒否キー | 7 日（保存先の 80% で 24 時間） |
| KeyValueStore | 5 MB、1 回の更新 50 鍵 |
| 無効化 | 1 秒に 150 件（パスか tag） |
| ディストリビューション | 既定 150 Gbps・25 万件/秒（引き上げの申請が必要） |
| `origin-cache` の索引のメモリ | ノードあたり 8 GB |

## 16. data-model への項目

列・キー・索引の正本は [data-model.md](data-model.md) と [data-model/](data-model/) の各ファイルである。この節は提案の記録として残す（2026-10-10 のデータモデル工程）。

| 表・保存先 | 中身 | 主キー・索引 | 節 |
| --- | --- | --- | --- |
| `delivery_blocks` | `block_id`、`video_id`、`source_kind`・`source_id`（措置・削除の申出・申し立ての評価・アカウントの状態）、`kind`（`takedown`・`claim_block`・`region`・`channel_terminated`）、`decided_at`、`kvs_put_at`、`replica_at`、`origin_at`、`invalidation_id`、`invalidated_at`、`kvs_removed_at`、`lifted_at` | `(block_id)`、一意 `(source_kind, source_id, video_id)`、`(kvs_removed_at) WHERE kvs_removed_at IS NULL` | 10 |
| KeyValueStore `edge-kv` | `k:{kid}` → HMAC の鍵、`b:{video_id}` → `{"a":"<action_kind>","t":<epoch>}` | — | 5、10 |
| Valkey | `blocked:{video_id}`（`playable()` のキャッシュの一部） | outbox で更新 | 10 |
| SNS | `origin-deny`（`origin-cache` の拒否の集合の更新） | — | 10 |
| `cdn_weights`（S2） | CDN、ASN、重み、計算の時刻 | `(asn, cdn)` | 12 |

## 17. テストと性質

| ID | 性質・試験 |
| --- | --- |
| PROP-CDN-001 | 任意のトークン（期限切れ、別の `video_id`、別の `caps`、改ざん、外した鍵）で、エッジ関数が通すのは正しいものだけ |
| PROP-CDN-002 | エッジ関数は、通したリクエストのキャッシュのキーからトークンを取り除く。同じセグメントの 2 つの違うトークンのリクエストは同じ鍵になる |
| PROP-CDN-003 | 任意の措置・取り消しの列で、止める元が 1 つでも残る `video_id` は、KeyValueStore の `b:` か、7 日を過ぎて `origin-cache` と `playable()` の拒否の両方にある（どちらかが常に成り立つ）。元が 1 つも残らない `video_id` は、どこにもない。地域だけの元しか残らない時は、その地域の視聴者だけを止める。元が 2 つ以上ある時、イベントが遅れ・重なり・入れ替わった時、ワーカーが途中で止まって別のワーカーが引き継いだ時も同じ |
| PROP-CDN-004 | 任意のノードの増減で、rendezvous のハッシュで持ち主が変わる鍵は、増減したノードの鍵だけ |
| PROP-CDN-005 | 同じ鍵の同時の外れ N 件で、S3 の GET は AZ ごとに 1 件 |
| PROP-CDN-006 | `origin-deny` の通知を任意に落とし・重ね・入れ替え、ノードを再起動しても、2 分後にはすべてのノードの拒否の集合が、止める元の残る動画と一致する |
| 結合 | 監視用措置：措置から 60 秒でエッジが 403（毎日。[quality.md](../quality.md) の 2.2.1 節 G・I） |
| 負荷 | 人気の急上昇（10 万の同時の開始）で S3 の GET が 1 セグメントあたり 3 回以下 |
| 計測 | エッジとリージョンのキャッシュのヒット率、`origin-cache` のヒット率、外れのバイトの割合（NFR-008） |

## 18. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E5 | `cdn-cost-poc` | 7 節の分布と実測、上限の引き上げ、エッジ関数の Ed25519、関数の費用 |
| E5 | `cloudfront-and-shield` | 4・5.3 節 |
| E5 | `signed-delivery` | 5 節（ADR-0025、PROP-CDN-001・002） |
| E5 | `origin-cache` | 6 節（ADR-0026、PROP-CDN-004・005） |
| E5 | `delivery-block-list` | 10 節（ADR-0027、PROP-CDN-003・006） |
| E5 | `viral-prewarm` | 8 節 |
| S2 の前 | `multi-cdn-poc` | 12 節 |

## 19. 未解決の問い

### 決定（2026-10-10、既定案）

- **トークンの保存先**：パスの先頭（ADR-0025）。
- **`origin-cache` の振り分け**：AZ ごとのリング、AZ をまたがない（ADR-0026）。
- **入れる規則**：24 時間に 2 回目、最初の 3 セグメントとライブは 1 回目から（ADR-0026）。
- **拒否キー**：7 日、保存先の 80% で 24 時間（ADR-0027）。
- **ISP の中のキャッシュの基準**：1 ISP のピーク 100 Gbps と費用の比（13 節）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 人気の分布（`α`）と CloudFront の実効のキャッシュ、NFR-008 の 5% に届くか | `cdn-cost-poc` |
| KeyValueStore の伝わる速さ、無効化完了の時間（**未検証**） | `delivery-block-list` で測る |
| エッジ関数で Ed25519 を確認できるか（**未検証**） | `cdn-cost-poc` |
| 配信 1 GB の実効の単価（約定の率は**未検証**） | `cdn-cost-poc` と見積もり、PM の判断（[architecture/README.md](README.md) の 2.1 節） |
| 2 つ目の CDN の選定 | `multi-cdn-poc`（S2 の前） |
| 日本国外の地域の扱い | S3 の段階（海外の地域） |

## 出典

いずれも 2026-10-10 に確認。

- AWS, [Use Amazon CloudFront Origin Shield](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html)
- AWS, [Amazon CloudFront KeyValueStore](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/kvs-with-functions.html)
- AWS, [CloudFront Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)
- AWS, [Invalidating content by cache tags](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/invalidation-by-tags.html)
- AWS, [Optimizing Amazon S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)
- AWS News Blog, [Introducing Amazon CloudFront KeyValueStore](https://aws.amazon.com/blogs/aws/introducing-amazon-cloudfront-keyvaluestore-a-low-latency-datastore-for-cloudfront-functions/)
- H. Che, Y. Tung, Z. Wang, Hierarchical Web caching systems: modeling, design and experimental results, IEEE JSAC 2002（Che の近似。本文の確認は**未検証**）
