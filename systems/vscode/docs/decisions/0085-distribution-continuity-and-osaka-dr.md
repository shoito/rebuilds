---
status: proposed
date: 2026-12-23
---

# ADR-0085: 配布は大阪の写しへ自動で切り替え、公開は人が切り替える

## Context

配布（目録、拡張、更新、止める一覧）と、公開（公開者、審査、DB）では、止まった時の意味が違う。目録の timestamp は 24 時間で切れるので、配布と署名が 1 日止まると、新しい導入と更新が全部止まる（[ADR-0007](0007-extension-registry-supply-chain.md)）。公開が半日止まっても、編集には影響しない。

目標は、配布 RTO 1 時間・RPO 15 分、公開 RTO 8 時間・RPO 5 分である（[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md)）。

写しは、置いた順に届くとは限らない。timestamp が先に大阪へ届き、それが指す目録がまだないと、大阪からは正しい組を取れない。

## Options

1. **配布は CDN の第 2 の元（大阪）へ自動、DB は計算なしの二次から人の判断で昇格**
2. 東京と大阪の両方で、いつも公開も受ける
3. 大阪には控えだけを置き、災害の時に全部を作る

## Decision

1 を採用する。

- **配布**：CloudFront の元の組に、東京の S3 を第 1、大阪の S3 を第 2 に置く。つなげない時と 5xx の時に切り替わる。この切り替えは GET・HEAD・OPTIONS だけに効く（[CloudFront の資料](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/high_availability_origin_failover.html)）ので、公開の要求には使わない。待ちを短くするため、つなぐ時間を 3 秒、回数を 2 回にする。
- **写しの順**：拡張と更新の中身は S3 の写しで送る。目録は `metadata-signer` が両方の S3 に書く。大阪の timestamp は、それが指すものが大阪に全部あることを確かめてから、最後に書く。遅れた時は、大阪は 1 つ前の正しい組のままである。
- 大阪が古い組を返しても、端末は番号の戻りを拒んで今の目録を使い続ける。新しい導入が待つだけで、誤ったものは入らない。
- **署名**：大阪に、東京と**別の** `timestamp`・`snapshot`・`control` の鍵を置く。拡張とアプリの 2 つの目録（[ADR-0065](0065-tuf-roles-and-evidence-based-online-signing.md)）のそれぞれで、役割を任せる側の目録に、両方の鍵を前もって書く。`control` は拡張の目録だけにある。これがないと、東京の障害の間に悪い拡張を止められない。同じ鍵の写し（KMS のマルチリージョンキー）にしない。片方が漏れた時に、その鍵だけを外せるからである。拡張を載せる役割（`ext-bin-*`）と `targets` の鍵は、公開を再開する時まで使わない。
- **二重の署名を防ぐ**：大阪で署名を始めるのは、東京の `metadata-signer` の役割を外した後だけにする。目録を出すたびに「回」を 1 つ進め、`timestamp` の番号は「回 × 2 ＋ 場所（東京 1、大阪 0）」にする。大阪で始める時は、最後に見えた回に 1,000 を足す。東京が戻っても、東京の番号は古いので端末は受けない。署名の時刻は、段階の計算（[ADR-0066](0066-client-evaluated-extension-rollout.md)）が使うので、大阪でも本当の時刻を書く。
- **DB**：Aurora Global Database の大阪の二次を、DB のインスタンスなしで持つ。Aurora PostgreSQL では、この形のまま切り替えられ、後でインスタンスを作る（[Aurora の資料](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-attach.console.headless.html)）。昇格は人が決める。

2 を採らない理由：公開の順と番号を 2 か所で決めることになる。S1 の量では得るものがない。3 を採らない理由：timestamp が切れる前に、署名と配布の全部を作り直す賭けになる。

## Consequences

- 良くなること：東京が止まっても、取得は数秒の遅れで続く。二次の計算の費用がかからない。
- 引き受けるコスト：大阪の鍵の保守と、root の目録の行が増える。DB のインスタンスを作る時間が、復旧に足される。写しの順の処理を自作する。

## Confirmation

- PROP-INF-001：写しの遅れと順の入れ替わりを無作為に作っても、大阪の timestamp が指すものが、大阪に全部ある。
- 四半期ごとに、検証の環境で東京の S3 への道を塞ぎ、見張りの端末の導入が続くことを確かめる。
- 半年ごとの訓練で、大阪の署名、DB の昇格、目録との照らし合わせまで行い、時間を測る。
