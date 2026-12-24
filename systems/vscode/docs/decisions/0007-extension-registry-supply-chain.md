---
status: proposed
date: 2026-12-23
---

# ADR-0007: 拡張はレジストリが署名した目録からだけ入れ、検査・待ち・取り下げを通す

## Context

拡張の更新は、多くの開発者の機械で他人のコードを自動で動かす。公開者のアカウントが 1 つ乗っ取られれば、数時間で全員に届く。信頼した拡張が、譲渡の後に悪意のものに変わることもある。サンドボックス（[ADR-0006](0006-extension-isolation-permissions-and-api.md)）は範囲を狭めるが、許した権限の中の悪用は止めない。

本家のレジストリは、複数の検査のエンジンでの検査、隔離した VM での実行、秘密の検査、署名、止める一覧と自動の削除を持つ（[本家の資料](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)）。

## Options

1. **自前のレジストリ。TUF の役割で署名した目録、公開の前の検査、段階の自動更新、取り下げの一覧**
2. 公開者のリポジトリから直接入れ、名簿だけを持つ
3. 公開者の署名だけに頼る

## Decision

1 を採用する。基盤は、ほかの題材と同じ AWS 東京・TypeScript（Hono）・Aurora・S3・CloudFront とする（[Stripe の ADR-0001](../../../stripe/docs/decisions/0001-platform-and-stack.md)）。

### 公開者

- 公開者の名前は最初に取った人のもので、消しても再利用しない。ログインはパスキーを必須にする。ドメインの所有を DNS で確かめたら印を付ける。印は安全の保証ではないと書く。
- 公開は、CI の OIDC による短い期限の資格を勧める。長い期限のトークンは作らない（OIDC の提供の側の形は [GitHub の ADR-0026](../../../github/docs/decisions/0026-actions-oidc-provider.md)）。
- 公開者の譲渡、復旧、新しいパスキーの後は、72 時間は公開を止め、既存の利用者への自動の更新を 7 日止める。

### 公開の状態

```mermaid
stateDiagram-v2
    [*] --> Uploaded: 公開者が送る
    Uploaded --> Scanning: 形式と名前の検査を通る
    Uploaded --> Rejected: 形式の誤り
    Scanning --> Published: 検査を通る
    Scanning --> Held: 疑い・重い権限が増えた
    Held --> Published: 人が承認する
    Held --> Rejected: 人が拒む
    Published --> Yanked: 公開者か運営が取り下げる
    Yanked --> Published: 運営が戻す
    Published --> Blocked: 運営が止める
    Yanked --> Blocked: 運営が止める
    Blocked --> Published: 誤りなら 2 人の承認で外す
    Rejected --> [*]
```

- `Published` になる時の署名は、人を待たない。`metadata-signer` が、公開者の証拠・検査の結果・（`Held` だったものは）審査の人のパスキーを自分で確かめてから行う（[ADR-0065](0065-tuf-roles-and-evidence-based-online-signing.md)）。
- 状態とは別に、広がりだけを止める `hold` を持つ。拡張 1 つか、全部に掛けられる。1 人のパスキーで足りる。
- `Yanked` は新しく入れられないだけで、入っているものは動く。`Blocked` は、手元の拡張も止める。疑いの段階では運営の 1 人が `Yanked` にでき、`Blocked` にするのは 2 人の承認を要する。
- 1 度出した名前とバージョンの中身は変えられない。
- 検査は、形式、秘密の混入、既知の悪意の型、権限と実際の import の一致、隔離した場所での実行（通信と起動の記録）、似た名前。結果が出ないときは通さず `Held` にする。検査に通ったことを「安全」と表示しない。

### 配り方

- 目録は [TUF](https://theupdateframework.github.io/specification/latest/) の役割（root・targets・snapshot・timestamp）に分けて署名する。巻き戻し、凍結、組み合わせのすり替えを、手元で見つけられる。root の鍵はオフラインで、5 人のうち 3 人で使う。timestamp の期限は 24 時間。
- 手元は、署名、ハッシュ、バージョンの前進、止める一覧を確かめてから入れる。直接のファイルからの導入は、開発者の設定でだけ許し、印を出し続ける（P8。2026-12-23 に PM が決定）。
- **自動の更新は 24 時間待つ。** 公開から 24 時間は新しい導入と手の更新だけに出し、その後 6 時間ごとに 10% → 50% → 100% と広げる。急ぎの修正は、運営の 1 人がパスキーで承認すると、待ちを飛ばす（[ADR-0066](0066-client-evaluated-extension-rollout.md)）。
- 止める一覧は 1 時間ごとに取りに来る。載った拡張は次の 1 分以内に止め、理由を示す。手元のデータは消さない。

## Consequences

- 良くなること：乗っ取りから被害までに、待ちと検査と段階の 3 つの壁がある。配信のネットワークが侵されても、偽の拡張は入らない。
- 引き受けるコスト：正しい修正が届くまで 24〜40 時間ほど遅れる。`Held` を見る人が要る。鍵の儀式の運用。遠くの機械の拡張を止める力を持つことの法的な整理（法務の L3・L8）。

## Confirmation

- 拒否の側の試験：古い目録、期限切れ、別の目録との混ぜ、1 バイトの改変、止めた拡張で、導入 0。
- `registry-scan-poc`：合成の悪意の見本 50 と、正しい拡張 50 で、見逃しと誤りの率を測る。本物の悪意の検体の扱いは L8 の結論まで行わない。
- 訓練：毎月、試験用の拡張を `Blocked` にし、つながっている端末の 95% が 2 時間以内に止めることを確かめる（NFR-010）。
