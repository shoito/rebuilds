# Distribution: App Store

バリアント、チャンクと詰め合わせ、目録、「今配るビルド」の決め方、CDN 2 社、段階のリリース、公開の日の負荷、掃除の設計。全体像は [README.md](README.md) にある。

大きな方針は [ADR-0006](../decisions/0006-variant-delta-and-staged-distribution.md) で決めている。この文書は、分ける軸（[ADR-0036](../decisions/0036-variant-axes-and-splitting-rules.md)）、目録と詰め合わせ（[ADR-0037](../decisions/0037-manifest-chunks-and-pack-files.md)）、指す先（[ADR-0038](../decisions/0038-release-pointer-and-manifest-access.md)）、段階の状態（[ADR-0039](../decisions/0039-phased-release-states-and-auto-pause.md)）、掃除（[ADR-0040](../decisions/0040-pack-retention-and-sweep.md)）を足す。

## 1. 範囲

持つもの：バリアントの作成の規則、チャンクと詰め合わせ、目録の中身、何を渡すかの決定（DT-DLV-002）、段階のリリース（`rollouts`）、CDN の振り分け、更新の量の調整、詰め合わせの掃除。

持たないもの：

| もの | 任せる領域 |
| --- | --- |
| 目録への署名と証拠 | [signing-and-keys.md](signing-and-keys.md) |
| 端末での検証と入れ替え | [device-contract.md](device-contract.md) |
| A0〜A3 をだれが命じるか | [enforcement.md](enforcement.md) |
| バンドルを開く隔離した環境 | [automated-analysis.md](automated-analysis.md) |
| `release` の画面、対象の国 | [app-catalog-and-submission.md](app-catalog-and-submission.md) |
| 有料のアプリの権利の確認 | [purchases-and-entitlements.md](purchases-and-entitlements.md) |

## 2. 要件

NFR-003（配信の停止 5 分）、NFR-007（成功率 99.5%）、NFR-014 と、README の 2 節の量（S1 で月 約 37 PB、最大 約 1 Tbps）が効く。

| ID | 要件 |
| --- | --- |
| REQ-DLV-001 | どの道で組み立てても、最後の全体が目録と一致しなければ入れない |
| REQ-DLV-002 | 同じバンドルと同じ規則のバージョンから、同じバリアントができる |
| REQ-DLV-003 | 措置の決定から 5 分以内に、対象の目録がどの地域からも取れない |
| REQ-DLV-004 | 段階の割合を上げると、前の対象を必ず含む |
| REQ-DLV-005 | CDN が 1 社止まっても、取得と更新が続く |
| REQ-DLV-006 | 自動の更新を遅らせても、安全の直しと、人の押した取得は遅れない |
| REQ-DLV-007 | 配っている目録の指す詰め合わせは、必ず取れる |

## 3. 本家の形（確かめたこと）

確認日は 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 端末ごとの部分 | 端末に要る資源とコードだけを配る。バリアントごとの大きさの報告を開発者に見せる | [アプリの大きさをさらに減らす](https://developer.apple.com/documentation/xcode/doing-advanced-optimization-to-further-reduce-your-app-s-size) |
| 更新の差分 | ストアが、前の 1 つ以上のバージョンと新しいものを比べ、変わった中身だけの更新のバンドルを作る。端末は、中身が変わったファイルだけを替える | 同上 |
| 段階のリリース | 7 日で 1・2・5・10・20・50・100%。停止は合計 30 日、回数の制限なし。再開は続きの日から。手での取得はいつでもできる。いつでも全員に広げられる | [段階のリリース](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/) |
| 販売の終わりと段階 | 途中で販売から外すと段階は終わり、戻したときは全員に届く | 同上 |
| 差分をファイルの中の何の単位で作るか、30 日を使い切ったとき、CDN の作り | 確かめられなかった | **未検証** |

意図した違い：本家は前のバージョンとの組ごとに更新のバンドルを作る。本システムは、どの前のバージョンからでも使えるチャンクにする（ADR-0006）。30 日を使い切ったら打ち切る（ADR-0039）。

## 4. バンドルから目録まで

提出のバンドルが、署名した目録になるまでを示す。公開の場所に写すのは、承認と署名の後だけである。

```mermaid
flowchart LR
    b["開発者のバンドル"]
    s["分ける（splitter_version）"]
    v["バリアント 約 12"]
    c["チャンクに区切る 平均 64 KiB"]
    old{"前のビルドにあるか"}
    ref["前の詰め合わせを指す"]
    p["新しい詰め合わせ 8 MiB まで"]
    m["目録（未署名）"]
    r["審査の承認"]
    g["署名"]
    pub["公開の S3 と CDN"]
    b --> s --> v --> c --> old
    old -->|"ある"| ref --> m
    old -->|"ない"| p --> m
    m --> r --> g --> pub
```

- `package-processor` の出力（目録のハッシュ、詰め合わせのハッシュ）は、審査と署名の両方が読む。間で中身が替われば、ハッシュが合わずに止まる。
- 詰め合わせは、審査の間は公開していない S3 に置く。承認の後に公開の場所へ写す。

### 4.1 例：1 回の更新

あるアプリの、ビルド 410 から 411 への更新を追う。入っている大きさは 180 MB、取得の大きさ（圧縮の後）は 90 MB。

1. 411 のバリアントは、圧縮の前で 180 MB、約 2,750 チャンク。
2. 実行ファイル 40 MB の大半と、画像の一部が変わった。端末は 410 のファイルを同じ規則で区切り、約 1,800 チャンクを手元で見つける。
3. 足りないのは 約 950 チャンク。圧縮の後で 約 31 MB。
4. 近いものをまとめると、範囲の要求は 38 回になる。1 チャンクずつなら 約 950 回だった。
5. 端末は 411 の全体を別の場所に組み立て、目録と照らす。合ったので、1 回の操作で入れ替える。
6. もし 1 つのチャンクが壊れていれば、そのチャンクだけをもう 1 社の CDN から取り直す。2 回合わなければ、バリアントの全体を取り直す。

開発者が、すべての画像を 1 つの圧縮したファイルに入れていれば、1 枚の差し替えでそのファイルの全部が変わる。提出の画面で「前のビルドからの更新は 約 72 MB」と出し、原因の大きいファイルを上位 5 つ示す。

## 5. 「今配るビルド」

端末が目録を得るまでを示す。中身の正しさは署名、新しさは `storefront-api` が受け持つ（ADR-0038）。

```mermaid
sequenceDiagram
    participant T as 端末
    participant A as storefront-api
    participant D as catalog
    participant C1 as CDN 1
    participant C2 as CDN 2
    T->>A: アプリの ID、今の番号、機種の条件
    A->>D: 指す先と A1〜A3 の行（30 秒ためる）
    A-->>T: 目録のハッシュ、URL（4 分）、段階の割合、一覧の番号
    T->>T: 段階の対象かを手元で計算
    T->>C1: 目録
    T->>T: 署名と停止の一覧を確かめる
    T->>C1: 足りない範囲
    C1--xT: 失敗
    T->>C2: 同じ範囲
    T->>T: 全体を照らして入れ替え
```

指す先を決める順（DT-DLV-002）。上から見て、最初に当たる行を使う。

| 行 | 条件 | 新しく入れる人・手で更新する人 | 自動の更新 |
| --- | --- | --- | --- |
| P1 | A3・A5・A6 が効いている | 渡さない | 渡さない |
| P2 | A1 が効いている | 新しい人には渡さない。前に入れた人の再取得と更新は P3 以下で決める | P3 以下で決める |
| P3 | 今のビルドに A2・A4 が効いている | 前の正しいビルド。なければ渡さない | 同じ。ただし、端末の番号より大きいときだけ |
| P4 | 国が対象の外、`min_contract` が端末より大きい | 読める最後の公開したビルド。なければ渡さない | 同じ |
| P5 | リリースが `phasing`・`paused` | 新しいビルド | 割合の対象なら新しいビルド。対象でなければ、前の公開したビルド（端末の番号より大きいときだけ）。`paused` では、だれにも新しいビルドを渡さない。例外として、端末の今のビルドが A4 なら、対象でなくても新しいビルド |
| P6 | リリースが `completed` | 新しいビルド | 新しいビルド |
| P7 | リリースが `halted` | 前の公開したビルド | 同じ。ただし、端末の番号より大きいときだけ |

- P3 で「前の正しいビルド」を渡しても、すでに悪いビルドの入った端末は番号を戻さない（[ADR-0042](../decisions/0042-privileged-install-agent-and-verify-order.md)）。
- `paused` で、すでに対象だった端末のうち、まだ更新していないものも待たせる。

## 6. 段階のリリース

遷移の表（DT-DLV-001）を正とする。状態は公開 1 回ごとの行 `rollouts` に持ち、書くのは `transitionRollout()` だけである。公開してよいかの条件は [app-catalog-and-submission.md](app-catalog-and-submission.md) の DT-APP-002 で決まる。

| 今 | 出来事 | 次 | すること |
| --- | --- | --- | --- |
| — | 公開の予約 | `scheduled` | 24 時間前に CDN へ置く |
| `scheduled` | 時刻が来た（有効な承認がある） | `phasing` | 段 1（1%） |
| `scheduled` | 時刻が来た、段階を選ばない | `completed` | 全員。急ぎの審査・自動の承認の更新では選べない |
| `scheduled` | 取り消し、A0 | `halted` | 指す先を替えない |
| `phasing` | 前の段から 24 時間 | `phasing` | 次の段。最後の段（100%）で `completed` |
| `phasing` | 開発者の停止、自動の判定、A0 | `paused` | 割合を変えない。理由を記録 |
| `phasing` | 「全員に広げる」 | `completed` | 急ぎの審査・自動の承認の更新では、段 4（10%）の後だけ |
| `paused` | 再開（止めた人か、より強い役割） | `phasing` | 続きの段から |
| `paused` | 停止の合計が 30 日 | `halted` | 指す先を前へ |
| `phasing`・`paused` | 新しいリリースの公開 | `superseded` | 新しいほうの段 1 から始める |
| `phasing`・`paused`・`completed` | A2・A3・A4・A5・A6 | `halted` | 指す先は DT-DLV-002 |

```mermaid
stateDiagram-v2
    [*] --> scheduled
    scheduled --> phasing: 公開の時刻
    scheduled --> completed: 段階なし
    scheduled --> halted: 取り消し
    phasing --> phasing: 24 時間ごと
    phasing --> paused: 停止
    paused --> phasing: 再開
    phasing --> completed: 100%・全員に広げる
    phasing --> halted: 措置
    paused --> halted: 30 日・措置
    completed --> halted: 措置
    phasing --> superseded: 次のリリース
    paused --> superseded: 次のリリース
    halted --> [*]
    superseded --> [*]
```

- 「急ぎの審査・自動の承認の更新は段階を省けない」（ADR-0006）を守りつつ、10% まで異常がなければ広げられるようにした。
- 自動の判定で止めたものを再開できるのは、開発者である。ストアは、判定の数字を見せる。
- `completed` の後に次のリリースが完了しても、行の状態は変えない。どれが今かは `releases` の指す先が示す。

### 6.1 例：異常な終了での自動の停止

自動の更新の対象が 70 万台のアプリ。前のバージョンの、起動から 60 秒以内の異常な終了の率は 0.4%。

1. 1 日目は 1% で 約 7,000 台。更新して起動した端末のうち、記録に同意したのは 2,800 台。
2. 異常な終了が 42 台、率は 1.5%。95% の片側の下限は 約 1.17%。
3. 前の 2 倍は 0.8%。下限が超え、率も 0.5% 以上なので、`paused` にして開発者に知らせる。
4. 仮に 23 台（0.82%）なら、率だけを見れば 2 倍を超えるが、下限は 約 0.58% なので止めない。次の 15 分を待つ。
5. 止まった時に入っていたのは、多くて 7,000 台。全員に配っていれば 70 万台だった。

## 7. 公開の日の負荷

例：500 MB のゲームを、19:00 に公開する。3 時間で 150 万台が取りに来ると置く。

- ゲームの分：150 万 × 500 MB ÷ 10,800 秒 ＝ 約 556 Gbps。
- 普段の自動の更新：夜の 6 時間の平均で 約 320 Gbps（README の 2 節）。
- 合計は 約 876 Gbps。平均で 1 Tbps の計画の 88% になり、ピークで超えうる。
- `ops.background_update_rate` を 50% に下げると、合計は 約 716 Gbps。止まった更新は深夜に移る。

時刻の並びを示す。

```mermaid
gantt
    title 公開の日の前後（日本時間）
    dateFormat YYYY-MM-DD HH:mm
    axisFormat %d日 %H:%M
    section 準備
    詰め合わせを CDN に置く     :a1, 2027-07-01 19:00, 20h
    2 社で取れることを確かめる  :a2, after a1, 2h
    section 公開
    ゲームの取得のピーク            :b1, 2027-07-02 19:00, 3h
    section 自動の更新
    量を 50% に下げる           :c1, 2027-07-02 18:30, 4h
    普段の量に戻す              :c2, after c1, 5h
```

量を減らす順（DT-DLV-003）：

| 混み具合（計画の最大に対して） | 自動の更新 | 人が押した取得 | 安全の直し |
| --- | --- | --- | --- |
| 70% 未満 | 100% | すぐ | すぐ |
| 70〜85% | 50% | すぐ | すぐ |
| 85〜95% | 10% | すぐ | すぐ |
| 95% 以上 | 0% | すぐ。1 台の同時の要求を 2 本に絞る | すぐ |

- 端末は、量の値（0〜100）を問い合わせの答えで受け取り、自分の乱数と比べて待つ。待つときは 1〜3 時間後にずらす。
- 「安全の直し」は、審査で急ぎの安全の直しと認めたもの、今のビルドが A4 の端末への直し、クライアントの更新である。
- 表の割合は最初の値で、`cdn-price-poc` と実測で直す。

## 8. CDN 2 社

- 端末ごとに、`hash(device_ref)` で 1 社目を決める。割合は重みで変えられる。最初は 50 と 50。
- 端末は、10 秒で最初のバイトが来ない、または 2 回失敗したら、もう 1 社へ移る。1 時間はそのまま使う。
- `ops.cdn_drain_<n>` は、1 社を新しい割り当てから外す。
- 1 社が止まると、残りに 2 倍が来る。1 社で最大の 60% までしか契約できないとき、足りない 40% は DT-DLV-003 で自動の更新を止めて収める。契約の量は `cdn-price-poc` で確かめる。
- 中身の正しさは端末が確かめるので、CDN に鍵や秘密を渡さない。目録の URL の署名の鍵だけは CDN と共有する。漏れても、期限の切れた URL を作れるだけで、偽の目録は作れない。

## 9. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| CDN 1 社の停止 | 端末の失敗の率、合成監視 | 端末がもう 1 社へ移る | 外してから戻す。戻しは 10% ずつ |
| CDN 2 社とも停止 | 同上 | 新しい入手と更新が止まる。入っているアプリは動く | 停止の一覧だけは S3 から直接に出せる道を残す |
| `storefront-api`・`catalog` の停止 | 合成監視 | ためた値を 60 秒使い、その後は「今は取れない」 | 大阪へ切り替え |
| 詰め合わせがない | 毎日の抜き取り、端末の 404 | その端末は全体の取り直しへ。なければ失敗 | S3 の前のバージョンから戻す。掃除を止める |
| 端末の空きが足りない | 端末 | 始める前に要る大きさを出し、入れない | 利用者が空ける。NFR-007 の数に入れない |
| 分け方の道具の誤り | 見張りの端末、異常な終了 | そのバージョンでの新しい提出を止める | 直した `splitter_version` で分け直し、署名し直す |

- `catalog` が止まっている間も、停止（A4 以上）は一覧の側で出せる。

## 10. 上限

| 対象 | 上限 |
| --- | --- |
| バンドルの大きさ | 4 GB（追加の中身を除く）。追加の中身は合計 20 GB |
| バリアント | 40（今の軸では 24） |
| チャンク | 16〜256 KiB |
| 詰め合わせ | 8 MiB |
| 目録 | 16 MB。超えたら差し戻す |
| 1 台の同時の要求 | 6 本。混雑の時は 2 本 |
| 1 アプリの公開 | 1 日 10 回 |

## 11. セキュリティ

- 圧縮の爆弾と、上の階層へ出るファイルの名前は、`package-processor` と端末の両方で拒む。端末は、目録に書いた大きさを超えて展開しない。
- 更新の問い合わせ（アプリの ID と番号の並び）は、応答のためだけに使い、アカウントと結んだ記録を残さない（[ADR-0012](../decisions/0012-privacy-and-minors.md)）。1 回の問い合わせに全部の一覧を入れず、20 個ずつに分け、アカウントの資格を付けない。
- CDN の記録には、端末の IP とパスが残る。詰め合わせの名前からアプリを推し量れるので、記録は 7 日で消し、分析には集計だけを使う。提供者を選ぶ条件に、記録の IP を切り詰められること（IPv4 は /24、IPv6 は /48）を入れる（[ADR-0099](../decisions/0099-data-classes-and-retention.md)）。

## 12. テスト

- 表駆動：DT-DLV-001・002・003 の全行。
- 性質：PROP-DLV-001（組み立ては一致か失敗）、PROP-DLV-002（対象の単調さ）、PROP-DLV-003（分け方の決定性、当たるのは 0 か 1）、PROP-DLV-004（停止の合計）、PROP-DLV-005（配っている目録の詰め合わせがある）。
- ファジング：目録の解析、範囲の応答。
- 障害の注入：CDN 1 社の停止、途中で切れる応答、別の範囲を返す CDN、古い中身を返す CDN。
- 負荷：7 節の公開の日。`device-sim` で要求の形を作る。

## 13. Story の候補

| Epic | Story |
| --- | --- |
| E7 | `delta-ratio-poc`（要求の数も測る）、`cdn-price-poc`（範囲の要求のためられ方も測る）、`variant-builder`、`chunk-store-and-manifest`、`pack-builder`、`release-pointer-and-url`、`two-cdn-routing`、`phased-release`、`crash-rate-auto-pause`、`preload-and-update-pacing`、`pack-sweep`、`update-size-report` |

## 14. 未決の問い（intent へ）

新しい問いはない。

ほかの領域への求め（2026-12-23 の統合で、受ける側の文書か ADR にあることを確かめた）：

- `app-catalog-and-submission`：段階の状態は DT-DLV-001 を使う。提出の画面に、更新の大きさの見積もりを出す。
- `automated-analysis`：チャンクと詰め合わせの作成を、バンドルを開く同じ環境の中で行う。
- `review-pipeline`：「急ぎの安全の直し」の印を、審査の決定に持たせる。

## 15. quality.md・runbooks・data-model への項目

quality.md と runbooks の項目は、2026-12-23 の統合で取り込んだ（[design-log.md](design-log.md)）。表の正本は [data-model/distribution-and-device.md](data-model/distribution-and-device.md) に移した。下の表の案は、提案の記録である。

- quality.md：DT-DLV-001〜003 を表駆動の一覧に、PROP-DLV-003〜005 を性質に足す。E7 の合否に「A3 の後 5 分で目録が取れない」を足す。
- runbooks：`cdn-outage.md` に DT-DLV-003 と、1 社を外す・戻す手順。掃除の誤りからの戻し（`pack-restore.md`）。README の 2 節に `ops.pack_sweep_enabled`（止めるだけ）を足す。
- data-model（`catalog`）：
  - `variants`（`build_id`, `variant_id`, `conditions`, `manifest_hash`, `size`, `splitter_version`）
  - `packs`（`pack_hash`, `app_id`, `size`, `unreferenced_since`）、`manifest_packs`（`manifest_hash`, `pack_hash`）
  - `releases`（正本は app-catalog-and-submission）に足す列：`current_rollout_id`, `previous_revision_id`
  - `rollouts`（`rollout_id`, `app_id`, `build_id`, `state`, `phase`, `phase_started_at`, `paused_total`, `can_expand_all`）、`rollout_events`（追記だけ）
  - 端末：`device_ref`、取得の途中の状態、手元のチャンクの索引
