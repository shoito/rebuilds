# Delivery: CrowdStrike

CI、センサーのビルドと署名、クラウドのデプロイ、フラグ、規則の公開の手順の設計。全体像は [README.md](README.md) にある。時間帯と凍結の正本は [runbooks/README.md](../runbooks/README.md) の 3 節で、ここにはそれを実現する仕組みを書く。

出すものは 3 つあり、速さも危なさも違う。クラウドは毎日出して、すぐ戻せる。規則は平日に毎日、輪で広げる。センサーは月に 1 回で、最も戻しにくい。

| 出すもの | 頻度 | 広げ方 | 決定 |
| --- | --- | --- | --- |
| クラウド | 毎日 | 検証 → 5% → 25% → 100% | [ADR-0073](../decisions/0073-receiver-first-order-and-contract-window.md) |
| 規則、評判の一覧 | 平日に毎日 | 6 つの輪、約 3 営業日 | [ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)、[ADR-0028](../decisions/0028-publish-gates-with-shipped-sensor-binaries.md) |
| センサー | 月 1 回 | 6 つの輪、15 営業日（重い弱点を直す時は最短 5 営業日） | [ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md)、[ADR-0072](../decisions/0072-dual-build-and-os-vendor-signing-chain.md) |

## 1. 範囲

| 持つもの | 持たないもの（任せる領域） |
| --- | --- |
| 開発リポジトリの CI、守る物の承認者 | 署名の側が確かめる証拠、鍵の一覧（`security.md`） |
| センサーのビルド、OS の提供者の署名、目録 | 輪の進め方（`content-and-sensor-rollout.md`） |
| クラウドのデプロイと DB の変更 | AWS のアカウントとネットワーク（`infrastructure.md`） |
| フラグ（`release.*`・`ops.*`・`legal.*`）の扱い | `legal.*` の中身（`regulatory-and-privacy-japan.md`） |
| 規則の公開の手順と、2 つのリポジトリの分け方 | 規則の形と関門の中身（`detection-content.md`） |

## 2. 要件

| 要件 | この領域でやること |
| --- | --- |
| NFR-003・NFR-004 | 署名の前に、実機での導入と読み込みを確かめる。輪の外で配る道を作らない |
| NFR-011 | クラウドのデプロイで、受け口を止めない |
| NFR-013 | エージェントと CI の資格だけでは、署名も配布もできない（[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)） |

| ID | 要件 |
| --- | --- |
| REQ-DEL-001 | 2 か所のビルドが一致しないセンサーに、署名しない |
| REQ-DEL-002 | 受け手が読めない項目を、作り手が送り始めない |
| REQ-DEL-003 | 検知・対応・障害の時の規則を、フラグで変えられない |
| REQ-DEL-004 | 180 日以内に出したセンサーは、記録を送れ、人の手なしで最新に上がれる |

## 3. OS の提供者の決まりと本家の形（確かめたこと）

いずれも 2026-12-23 に確認。

| 項目 | 中身 | 出典 |
| --- | --- | --- |
| Windows の守られたサービス | 実行ファイルと、読み込む DLL に同じ証明書の署名が要る。従来の道では、証明書の情報を ELAM のドライバーに入れる。WESP には、このドライバーなしの道がある（手順は**未検証**。[sensor-windows.md](sensor-windows.md)） | [Protecting anti-malware services](https://learn.microsoft.com/en-us/windows/win32/services/protecting-anti-malware-services-) |
| 署名のしかた | 利用者の空間のウイルス対策のサービスの実行ファイルは、Microsoft の Artifact Signing で署名する。証明書の期間は 3 日。鍵は渡されない | [Artifact Signing FAQ](https://learn.microsoft.com/en-us/azure/artifact-signing/faq) |
| ドライバーの署名 | 核の側の署名は Partner Center で行い、Artifact Signing とは別 | 同上 |
| macOS の Developer ID の署名、公証、System Extension の配布 | Apple のページの本文を取得できなかった | **未検証**（`mac-platform-poc` で確かめる） |
| 本家のセンサーの試験と配布 | 単体、結合、性能、負荷の試験の後、社内 → 早く受ける顧客 → 全体 | [Preliminary PIR](https://www.crowdstrike.com/blog/falcon-content-update-preliminary-post-incident-report/) |
| 本家のビルドと署名の仕組み | 公開のページで確かめていない | **未検証** |

## 4. 設計

### 4.1 リポジトリと承認者

| 場所 | 中身 | 承認 |
| --- | --- | --- |
| 開発リポジトリ：核の crate（`content-interp`、`detect-core`、`sensor-failure`、`redact`、`command-verify`）、`sensor-guard` | 端末を止めうる部分 | Dev のテックリードと QA |
| 同：OS の層 | `unsafe` を含む | Dev 2 人 |
| 同：`event-contract`、命令の種類、決定表 | 契約と規則 | QA とテックリード。命令の種類はセキュリティも |
| 同：クラウド、画面 | — | 作成者と別の Dev |
| 規則のリポジトリ（非公開、別の権限） | 規則の原稿、場面の組、誤りの例 | 検知の担当 2 人 |

規則のリポジトリを分ける理由は、読める人を絞るためと、規則の公開を開発の CI の都合で止めないためである。開発リポジトリの試験は、合成の規則だけを使う。

### 4.2 CI

| 段 | 中身 | いつ |
| --- | --- | --- |
| 速い検査 | lint、型、依存の許可の一覧、許可のないドライバー、`unsafe` の場所、シェルを起動する呼び出し | PR |
| 決定表と性質 | 全部の DT、PROP は 2,000 試行 | PR。夜間は 20 万試行 |
| 模型 | `rollout-sim`、`power-cut-sim`、`behavior-sim`、`intel-sim` | PR |
| 契約 | 足すだけの検査、窓の中の全センサーの見本を受け手に流す | PR |
| 試験を緩める変更の検出 | 削除、skip、期待する値の変更。QA の承認を求める | PR |
| 結合 | センサー → 受け口 → 相関 → 命令 → センサー | PR（変わった範囲） |
| ファジング | 解釈器、バンドル、命令、受け口 | 常時 |
| 実機 | 60 台の部屋での導入、更新、戻し、取り外し、重さ | 夜間 |

- 性質、模型、ファジングの失敗を、再実行で緑にしない（[quality.md](../quality.md) の 2.3 節）。
- エージェントは PR を作り、確認ループを回す。承認はしない。

### 4.3 センサーのビルドから R0 まで

署名は 2 種類ある。OS の提供者の署名は「OS が動かしてよいか」を、目録の署名は「本システムのセンサーが受け取ってよいか」を示す。両方がそろわないと、端末に入らない。

```mermaid
sequenceDiagram
    participant A as ビルド A（shared）
    participant B as ビルド B（build-verify）
    participant H as 承認者 2 人
    participant V as OS の提供者の署名
    participant K as content-signer（KMS）
    participant L as 実機の部屋
    participant R as rollout-service

    A->>K: 署名の前のハッシュと来歴
    B->>K: 署名の前のハッシュと来歴
    K->>K: 全ファイルを比べる
    alt 一致しない
        K-->>H: 止める。例外なし
    else 一致
        H->>V: 承認したハッシュの署名を求める
        V-->>K: 署名の付いた包み
        K->>K: 署名を外し、元のハッシュに戻るか
        K->>L: 試験用の目録で導入、更新、戻し
        L-->>K: 全台が通った
        H->>K: 目録の承認（再認証）
        K-->>R: 署名した目録と戻し。R0 へ
    end
```

**DT-DEL-001 目録に署名するか**（上から順に見る。1 つでも当たれば署名しない）

| # | 条件 | 結果 |
| --- | --- | --- |
| 1 | `main` の承認されたコミットでない | 拒む |
| 2 | A と B のハッシュが違う | 拒む |
| 3 | 来歴か依存の一覧が欠ける。許可のない依存、ドライバー、本家の部品がある | 拒む |
| 4 | 署名を外しても、承認したハッシュに戻らない | 拒む |
| 5 | 実機の部屋の 1 台でも、導入・更新・戻しに失敗した | 拒む |
| 6 | 受け手が、このセンサーの契約をまだ受けられない（4.5 節） | 拒む |
| 7 | 承認が、作成者でない 2 人の再認証でない | 拒む |
| 8 | 凍結の期間（重い安全の修正を除く） | 待つ |
| 9 | どれにも当たらない | 署名する。戻しの目録も一緒に |

- この表が、公開の手順の全体の正本である。署名の境界の `content-signer` は、このうち 1・2・3・7 行目を自分で確かめ直し、4・5・6 行目は結果の記録がそろっているかを見る（[security.md](security.md) の DT-SEC-003）。
- **ELAM のドライバーは作らない**（[ADR-0017](../decisions/0017-windows-protected-service-and-membership.md)）。守られたサービスとして起動できることは、毎回 5 行目の試験で確かめる。ドライバーなしの道が `win-platform-poc` で使えない時だけ、ADR-0002 を見直し、ドライバーをセンサーとは別の公開にして 6 つの輪を通す。
- 署名を外して戻す確かめが、2 つの OS でできるかは `repro-build-poc` で確かめる。できない部分があれば、差の一覧を期限つきで持つ。

### 4.4 規則の公開の 1 日

| 時刻（目安） | すること | 誰 |
| --- | --- | --- |
| 前日 | 原稿の PR、合成の場面の試験 | 検知の担当、エージェント（草案） |
| 8:00 | 関門 1〜4（ADR-0028）。目標 30 分 | `content-builder` |
| 8:30 | 差分、当たりの見込み、入らない契約を見て承認 | 検知の担当 2 人（作成者以外） |
| 8:45 | 境界の中でもう一度翻訳し、一致したら署名。戻しも一緒に | `content-signer` |
| 9:00 | R0 を開ける | `rollout-service` |

- 9 時に間に合わなければ、その日の公開はやめ、翌日にまとめる。途中から詰めて出さない。
- 評判の一覧は、差分が決めた幅（1 時間に平常の 10 倍未満）の内なら、当番 2 人が数の要約で承認する。1 件ずつは見ない。
- 緊急の公開は、時刻の決まりだけを外す。関門、承認、輪は同じである。

### 4.5 クラウドのデプロイと、出す順番

クラウドは、検証 → 5% → 25% → 100% で出す。各段で 15 分、次の条件を前のイメージと比べ、どれかに当たれば前のイメージに自動で戻す。

| 条件 | 値 |
| --- | --- |
| 受け口の誤りの率 | 前の 2 倍、かつ 0.1% 以上 |
| p99 の遅れ | 前の 1.5 倍 |
| 見張りの端末・テナントの失敗 | 1 件 |
| テナントの取り違え、確かめの失敗した命令の実行 | 1 件。戻して SEV1 の候補 |

**DT-DEL-002 契約に項目を足す時の順番**（ADR-0073）

| # | 段 | 次へ進む条件 |
| --- | --- | --- |
| 1 | `event-contract` に足す | 足すだけの検査、集める理由、[ADR-0010](../decisions/0010-telemetry-minimization-and-retention.md) の「集めない」一覧にない |
| 2 | クラウドの受け手を 100% に | 1 つ前のイメージに戻しても、読み飛ばせる |
| 3 | センサーを R0 から R5 へ | DT-DEL-001 の 6 行目 |
| 4 | その項目を使う規則を出す | 最新のセンサーが R5 を終えた。1 つ前のセンサーには入らない（[ADR-0026](../decisions/0026-event-contract-versions-and-per-contract-bundles.md)） |

次の図は、項目を 1 つ足してから、規則で使えるまでの長さの例である。

```mermaid
gantt
    title 新しい項目が規則で使えるまで
    dateFormat YYYY-MM-DD
    excludes weekends
    section 契約
    契約の変更と承認 :a1, 2027-06-01, 2d
    section クラウド
    受け手を 100 パーセントに :a2, after a1, 1d
    section センサー
    2 か所のビルドと署名 :a3, after a2, 2d
    R0 から R4 :a4, after a3, 15d
    R5 :a5, after a4, 1d
    section 規則
    observe で R0 から R5 :a6, after a5, 3d
```

合計で約 24 営業日である。急ぐ検知は、今ある項目で書くか、クラウドの相関で補う。

- DB の変更は、広げる・書き換える・縮めるの 3 回に分ける。
- `device-gateway` の入れ替えでは、つながっている端末を 10 分かけて別のタスクへ移す。一斉に切ると、6 万台が同時につなぎ直す。
- 署名の境界の変更は、別の経路で、セキュリティの担当 2 人の承認で出す。クラウドのデプロイと同じ日にしない。

### 4.6 フラグ

| 種類 | 使い道 | できないこと |
| --- | --- | --- |
| `release.*`（kebab-case） | 未完成のクラウドと画面の機能を隠す。100% の後 30 日で消す | センサーの振る舞いを変える |
| `ops.*`（snake_case） | 止めるだけ。[runbooks/README.md](../runbooks/README.md) の 2 節 | 広げる、上限を上げる、輪を飛ばす |
| `legal.*` | 法務の結論を値として持つ | 結論の前に既定で有効にする |

- センサーは、`release.*` を読まない。未完成の機能は、ビルドの時に外す。端末ごとに違う組み合わせが増えると、輪の判定の意味が薄れるためである。
- 止める値をセンサーに届ける時は、署名した設定として配る（[content-and-sensor-rollout.md](content-and-sensor-rollout.md) の 4.9 節）。
- lint が、決定表の crate の中でフラグを読む呼び出しを落とす。

### 4.7 例：センサー 1.14 を出す

| 日 | 起きること |
| --- | --- |
| 6 月 1 日（火） | `main` を固定する。A と B のビルドで、1 つのファイルのハッシュが違う。DT-DEL-001 の 2 行目で止まる |
| 6 月 1 日 | 原因は、B だけ新しかったリンクの道具。イメージを固定し直し、作り直して一致する |
| 6 月 2 日（水） | 承認、OS の提供者の署名、実機の部屋の 60 台で導入・更新・戻し。目録に署名し、R0 を開ける |
| 6 月 4 日（金） | R0 の 2 営業日が終わる。15 時からの凍結の前に R1 を開ける |
| 6 月 8 日（火） | R1 の 2 営業日が終わり、R2 の 600 台を開ける |
| 6 月 11 日（金） | R2 の 3 営業日が終わり、R3 を開ける |
| 6 月 17 日（木） | R3 の 4 営業日が終わり、R4 を開ける |
| 6 月 23 日（水） | R4 の 4 営業日が終わり、R5 を開ける。これで 1.13 が「1 つ前」になり、1.12 の端末を 1.13 へ上げ始める |

もし 6 月 9 日に 2 台で `trial_failed` が出れば、その時点で止まる。当たっているのは最大 600 台で、1.13 への戻しの目録は、6 月 2 日に署名してある。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| ビルドが一致しない | DT-DEL-001 の 2 行目 | センサーを出さない。規則は出せる | 差の原因を直す |
| OS の提供者の署名のサービスが止まる | 署名の求めの失敗 | 新しいセンサーを出せない。戻しは署名済みなので使える | 復旧を待つ |
| OS の提供者の署名の口座が止められる | 署名の求めの失敗、知らせ | 同上。今のセンサーが動き続けるかは**未検証** | 提供者に連絡する。手順は `security.md` |
| 署名の境界が止まる | 心拍 | 新しい規則、センサー、命令が出せない。端末は今の規則で守る | [disaster-recovery.md](../runbooks/disaster-recovery.md) |
| クラウドのデプロイの後の悪化 | 4.5 節の条件 | 前のイメージへ自動で戻す | [deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) |
| 受け手を戻したいが、新しい契約のセンサーが出ている | 目録の契約と輪 | R1 より先なら戻さない | 直したイメージを出す |

## 6. 上限

| 項目 | 値 | 根拠 |
| --- | --- | --- |
| 受け手が読むセンサーの契約 | 180 日以内 | ADR-0073 |
| 規則を作る契約 | 3 つ | ADR-0026 |
| 依存を取り込むまで | 公開から 7 日 | ADR-0072 |
| クラウドの各段 | 15 分 | 4.5 節 |
| `release.*` の寿命 | 100% の後 30 日 | 4.6 節 |

## 7. セキュリティ

- ビルド A と B、OS の提供者の口座、KMS は、別の資格と別の人に分ける。1 つの乗っ取りで、端末に入るセンサーを作れない。
- CI の資格は短い期間だけ有効で、本番と署名の境界に書けない。PR から動く仕事には、秘密を渡さない。
- 規則のリポジトリの原稿を、CI の記録や失敗の知らせに出さない。
- 包みの中に、鍵、テナントの登録のトークン、試験の設定が入っていないかを、署名の前に調べる。
- 公開の知らせには、変えたことを一般の言葉で書く。直した弱点の細かい再現の手順は書かない。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-DEL-001 | 決定表 | 全行。1 バイト違う成果物、許可のないドライバー、同じ人の 2 回の承認 |
| DT-DEL-002 | 決定表 | 順番を逆にした公開を拒む |
| PROP-DEL-001 | 性質 | 任意のデプロイと戻しの列で、受け手が読めない契約のセンサーが R1 より先にいない |
| — | 契約 | 180 日以内の各センサーの見本を、受け手の今と 1 つ前に流す |
| — | 仮想マシン | 150 日前のセンサーが、人の手なしで最新に上がる（毎月） |
| — | 再現 | 直近のリリースを 2 か所で作り直す（毎週） |
| — | 権限 | エージェントと CI の資格で、署名・配布・本番の API を呼べない（毎日） |

## 9. Story の候補

| Story | Epic | 内容 |
| --- | --- | --- |
| `dev-repo-bootstrap` | E1 | CI の段、承認者、試験を緩める変更の検出 |
| `repro-build-poc`（新） | E1 | 2 つの OS で一致するか、署名を外して戻せるか |
| `sensor-release-pipeline`（新） | E1 | 2 か所のビルド、OS の提供者の署名、DT-DEL-001 |
| `cloud-deploy-stages`（新） | E1 | 段、自動の戻し、DB の 3 段 |
| `flags-and-legal-config` | E1 | フラグの種類と lint |
| `contract-window-tests`（新） | E5 | DT-DEL-002、古いセンサーの見本 |
| `rules-repo-and-publish`（新） | E5 | 規則のリポジトリ、公開の 1 日の手順 |

## 10. 未決の問い（intent へ）

- **Microsoft の会員の条件と、署名の口座を持つまでの期間（PM、Dev）**：E2 の前に始めないと、R0 に入れない。`mvi-and-signing-readiness` で確かめる。会員になれない時は macOS を先に出す（決定 P9）。
- **急ぎの安全の修正（決定 P32）**：輪と判定は同じにし、2 人の承認で、待ちを各輪 1 営業日まで縮められる（合計で最短 5 営業日）。決まりは [ADR-0034](../decisions/0034-sensor-rings-and-customer-timing-choices.md) に置く。
- macOS の署名と公証の決まり：`mac-platform-poc` で確かめる。

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：2.2 節の決定表に DT-DEL を足す。2.2 節のレベルに「契約の窓（180 日）」を足す。
- **runbooks**：[deploy-and-rollback.md](../runbooks/deploy-and-rollback.md) の対処 2 に「新しい契約のセンサーが R1 より先に出ていたら、受け手を戻さない」を足す。[README.md](../runbooks/README.md) の 5 節に、毎週の作り直しと、毎日の署名の記録の照らしを足す。

| 表 | 主な列 |
| --- | --- |
| `sensor_releases` | `release_id`、`sensor_version`、`os`、`contract_version`、`source_commit`、`seq_gen`、`seq_no`、`released_at`、`support_until` |
| `release_evidence`（署名の境界。[security.md](security.md) の 16 節と同じ表） | `release_id`、`source_commit`、`build_hash_a`、`build_hash_b`、`provenance_refs`、`sbom_hash` |
| `os_vendor_signatures` | `release_id`、`vendor`、`approval_id`、`signed_sha256`、`signed_at` |
| `cloud_deploys` | `service`、`image_digest`、`stage`、`started_at`、`result`、`approved_by` |
