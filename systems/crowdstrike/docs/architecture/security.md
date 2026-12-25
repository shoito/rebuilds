# Security: CrowdStrike

セキュリティツールそのものを、どう守るかの設計。脅威モデル、署名の境界の乗っ取り、鍵の一覧と入れ替え、サプライチェーン、運用者の権限、取得したファイルの置き場所を扱う。全体像は [README.md](README.md) にある。

センサーは、30 社の 6 万台で強い権限を持つ。乗っ取られれば、攻撃者にとって最も便利なツールになる。この文書の中心は、**どこか 1 か所が破られても、全端末の操作にならないこと**である。

| 決定 | ADR |
| --- | --- |
| センサーに 2 つの信頼のルートを持たせ、署名鍵の一覧で鍵を入れ替える | [0058](../decisions/0058-two-trust-roots-and-signed-key-list.md) |
| センサーの配布の署名に、2 つのビルドの一致と来歴を求める | [0059](../decisions/0059-release-signing-requires-build-evidence.md) |
| 運用者に端末への命令の経路を持たせない | [0060](../decisions/0060-operators-have-no-device-command-path.md) |
| 隔離したファイルは端末に残し、取得したものは別のアカウントに閉じる | [0061](../decisions/0061-quarantined-files-stay-on-device.md) |

残る弱点は、一般の種類としてだけ書く。攻撃の手順や、センサーの止め方は書かない（[ADR-0013](../decisions/0013-agent-boundaries-and-defensive-only.md)）。

## 1. 範囲

持つもの：脅威モデル、信頼のルートと `trust-list`、鍵の台帳、配布の署名に求める証拠、運用者の権限、`samples-prod` の決まり。

| 持たないもの | 担当する領域 |
| --- | --- |
| 命令の形、上限、承認数、隔離の戻し方 | `response-and-isolation.md` |
| テナントの管理者の役割と再認証、端末証明書の発行 | `identity-and-device-enrollment.md` |
| センサーのプロセスの改ざんへの備え | `sensor-core-and-resilience.md` |
| 再現できるビルドと CI、OS の提供者の署名手順 | `delivery.md` |
| アカウントとネットワークの構成 | [infrastructure.md](infrastructure.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-013 | 署名・テナント・端末・期限を確認できない命令の実行 0 |
| NFR-012 | 別のテナントの記録・命令が見えた・届いた件数 0 |
| intent の価値 6 | 画面を乗っ取られても、任意のコードを端末で動かせない |
| REQ-SEC-001 | `prod` の全権を持っても、署名の境界の確認と上限を外せない |
| REQ-SEC-002 | 運用者とエージェントの資格情報で、端末への命令に署名される件数 0 |
| REQ-SEC-003 | 署名鍵を 1 つ失っても、端末を 1 台ずつ直さずに入れ替えられる |
| REQ-SEC-004 | 取得したファイルの中身を `prod` と運用者が読めない |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| 外部の確認 | 2024 年の障害後、2 つの独立した会社にセンサーのコードの確認を依頼し、開発から配布までの品質の工程も別に確認すると公表した。結果の公表は見つからなかった | [Root Cause Analysis の要約](https://www.crowdstrike.com/wp-content/uploads/2024/08/Executive-Summary_Root-Cause-Analysis_Channel-File-291.pdf)（検索結果の要約で確認した。2026-12-23） |
| 認証と報告 | SOC 2、ISO/IEC 27001、ISO/IEC 27017、PCI DSS v4.0.1、FedRAMP High などを挙げる | [Trust Center](https://trust.crowdstrike.com/)（2026-12-23） |
| 署名鍵の持ち方、信頼のルートの数、運用者の権限、取得したファイルの置き場所 | 公開ページで確認できなかった | **未検証** |

## 4. 信頼境界

破られた区画から隣へ進む時に、必ず別の確認があるようにする。矢印は、越えてよいものだけを示す。

```mermaid
flowchart LR
    dev["端末のセンサー<br/>申告は信用しない"]
    adm["テナントの管理者<br/>IdP と再認証"]
    ops["運用者<br/>期限付きの権限"]
    prod["prod<br/>受け口・相関・管理"]
    sign["signing-prod<br/>承認と上限の確かめ"]
    root["2 つのルート鍵<br/>ネットワークの外"]
    idn["identity<br/>端末証明書の発行"]
    smp["samples-prod<br/>取得したファイル"]
    log["log-archive<br/>消せない記録"]

    dev -->|"記録、端末証明書"| prod
    adm -->|"再認証の応答"| prod
    ops -->|"止める・直す"| prod
    prod -->|"署名の依頼だけ"| sign
    prod -->|"発行の依頼だけ"| idn
    sign -->|"署名したもの"| dev
    root -->|"trust-list"| dev
    dev -->|"暗号化したファイル"| smp
    sign --> log
    prod --> log
```

`signing-prod` は `prod` の言うことを信じない。再認証の応答を、自分が持つ鍵と役割のコピーで確認する。上限も自分で数える（[ADR-0008](../decisions/0008-response-automation-and-blast-limits.md)、[ADR-0009](../decisions/0009-typed-signed-remote-commands.md)）。

## 5. 脅威モデル

守るもの × 悪用しうる者 × 守り × 残ること。

| # | 守るもの | 悪用しうる者 | 主な対策 | 残ること |
| --- | --- | --- | --- | --- |
| T1 | 端末への命令 | テナントの管理者の資格情報を得た者 | 型の決まった命令、再認証、2 人の承認、台数の上限 | 上限内の被害。承認の 2 人とも乗っ取られた時 |
| T2 | 端末への命令 | `prod` に入った者 | 署名の境界が承認と上限を確認する | 命令を届けない妨害。保護は端末内の規則で続く |
| T3 | 規則とセンサーの配布 | ビルドのマシンや依存を汚した者 | 2 つのビルドの一致、依存の許可リスト、リング（[ADR-0004](../decisions/0004-ring-rollout-with-positive-health.md)） | 依存の元に紛れた、見た目の正しいコード |
| T4 | 署名鍵 | `signing-prod` に入った者 | 取り出せない鍵、2 人での入室、別に残る署名の記録、2 つのルート | 気づくまでの間に署名されたもの（6 節） |
| T5 | 信頼のルート | 金庫に近づける内部者 | 3 人のうち 2 人、別の場所と別の人 | 両方のルートを同時に失う時 |
| T6 | テナントの記録 | 運用者、サポートの資格情報を得た者 | テナントの許可、4 時間の権限、名前に解けない、消せない記録 | 許可の範囲内の閲覧 |
| T7 | テナント間の壁 | 別のテナント、論理の誤り | 証明書からのテナントの決定、型、DB（[ADR-0011](../decisions/0011-device-identity-and-tenant-isolation.md)） | 共通部品の未知の欠陥。監視用テナントで見つける |
| T8 | 記録の正しさ | 乗っ取られた端末 | 1 台の申告だけで、ほかの端末の状態を変えない | その端末についてのうその記録 |
| T9 | センサー自身 | 端末の管理者の権限を得た者 | OS の守られたサービス、クラウドでの無応答の監視（[observability.md](observability.md)） | OS のカーネルまで乗っ取られた端末 |
| T10 | 取得したファイル | `prod` や運用者の資格情報を得た者 | 別のアカウント、テナントごとの鍵、期間の後に消す | 受け取った後のテナント側の扱い |
| T11 | 担当者の判断 | 記録に文字を書ける者 | 記録を信用しない入力として表示、AI の出力を対応に使わない（ADR-0013） | 人が誤って信じること |
| T12 | 検知ルールの中身 | 端末や文書を読む者 | 読まれて困る規則はクラウドにだけ置く（[ADR-0007](../decisions/0007-split-detection-between-sensor-and-cloud.md)） | 端末の規則は読まれうる |

T1 と T2 が、この設計の要である。`prod` の全権があっても、任意のコードは端末に届かない。

## 6. 署名の境界の乗っ取りと、2 つ目のルート

### 6.1 どの鍵を疑うか（DT-SEC-001）

最初に、疑う範囲を決める。表が正本である。範囲が決まらなければ、疑いのある行のうち最も下の行を選ぶ。

| 行 | 疑うもの | すぐ止めるもの | 直し方 | ルートを使うか |
| --- | --- | --- | --- | --- |
| 1 | テナントの管理者の資格情報 | そのテナントの承認の役とセッション | テナントの資格情報を作り直す | 使わない |
| 2 | 署名鍵 1 つ（境界のほかの部分は正しい） | その鍵 | 予備の鍵へ切り替え、事前に署名したロールバックを署名し直す。その後で `trust-list` から古い鍵を外す | `root-primary`（後から） |
| 3 | `signing-prod` の全体 | すべての署名鍵 | 新しいアカウントに境界を作り直し、新しい鍵の一覧を配る。事前に署名したロールバックも署名し直す | `root-primary` |
| 4 | `root-primary` | すべての署名鍵 | `root-recovery` で、`root-primary` を外した一覧を配る。その後、新しいルートを持つセンサーを出す | `root-recovery` |
| 5 | `root-recovery` | ほかの新しい公開 | 新しいルートを持つセンサーを出す | 使わない |
| 6 | 両方のルート | すべての署名鍵と、受け口からの配布 | テナントの MDM でセンサーを入れ直す | 使えない |

止めている間も、端末は端末内の規則で守り続ける。隔離の解除は、つながらない時の解除コード（ADR-0008）で行う。このため、解除コードの鍵だけは、行 3 でも止めずに新しい境界へ引き継ぐ。悪用されても、できるのは 1 台ずつの隔離の解除だけである。

### 6.2 鍵の状態

`trust-list` の中の鍵の状態。用途ごとに、`active` と `standby` を 1 つずつ持つ。

```mermaid
stateDiagram-v2
    [*] --> standby : 一覧に入れてすべてのリングに配る
    standby --> active : 切り替え
    active --> retiring : 新しい鍵へ切り替えた
    retiring --> revoked : 90 日の重ね
    standby --> revoked : 疑い
    active --> revoked : 疑い
    revoked --> [*]
```

- 90 日より長く眠った端末は、登録のやり直しで新しい一覧を受ける（ADR-0011 の証明書の期間と同じ）。
- `revoked` の鍵で署名したものは、新しく受けない。その鍵で署名した**今動いている**バンドルは、代わりが届くまで使い続ける。すぐ捨てると、保護がなくなるためである。

### 6.3 受けてよいか（DT-SEC-002）

センサーが、署名したものを受ける前に見る順番。上から見て、最初に当たった行で決める。

| 行 | 条件 | 結果 |
| --- | --- | --- |
| 1 | 鍵が `trust-list` にない、または `revoked` | 拒否して通知する |
| 2 | 鍵の `key_purpose` が、署名したものの種類と違う | 拒否して通知する |
| 3 | 署名が合わない | 拒否して通知する |
| 4 | （`key_order`、`seq_gen`、`seq_no`）が、最後に受けたもの以下。規則とセンサーは、現在の組のものと比べる（例外は [detection-content.md](detection-content.md) の DT-CNT-002 の 3 行目） | 拒否して通知する |
| 5 | 上のどれでもない | 種類ごとの確認へ進む（規則は [ADR-0003](../decisions/0003-detection-content-as-typed-data.md)、命令は ADR-0009） |

番号の世代（`seq_gen`）は、大阪への切り替えのためにある（[ADR-0070](../decisions/0070-osaka-standby-with-signing-generation.md)）。

### 6.4 例：`signing-prod` の全体を疑った日

火曜の 14:00。署名の記録に、承認の記録のない命令の署名が 3 件見つかった。相手は 1 つのテナントの 3 台で、中身はプロセスの一覧の取得だった。つながっている端末は 4 万台と置く。

```mermaid
sequenceDiagram
    participant W as watch
    participant S as セキュリティ担当
    participant K as signing-prod の鍵
    participant R as root-primary の持ち主
    participant O as rollout-service
    participant D as センサー

    W->>S: 14:05 署名と承認数が合わない
    S->>K: 14:15 署名鍵を東京と大阪で無効にする
    Note over D: 端末内の規則で守り続ける。新しい命令は届かない
    S->>S: 14:15 DT-SEC-001 の行 3 と判断
    S->>R: 2 人を金庫へ呼ぶ
    S->>S: 新しいアカウントに境界を作る
    R->>O: 18:15 新しい鍵の一覧に署名
    O->>D: 緊急の待ちで R0 から R5 へ
    D->>D: テスト用データを新しい鍵で確認する
    D-->>O: apply_healthy
    Note over O: 20:15 R5 への案内を始める。命令を再開
```

| 時刻 | 起きたこと | 根拠 |
| --- | --- | --- |
| 14:15 | 新しい偽の署名が止まる | KMS の鍵は、リージョンごとに無効にできる（7 節） |
| 14:25 | 最後の偽の命令も期限が切れる | 命令の期限は 10 分（ADR-0009） |
| 18:15 | 新しい一覧ができる | 判断から 4 時間の見込み（ADR-0058） |
| 20:15 | R5 への案内を始める | 緊急の R0 から R4 の待ちの合計は 2 時間（ADR-0004）。18:15 は R0 の時間帯なので、部屋の切り替えは不要 |
| 20:45 | 残しておいた最後の 2,000 台に適用し始める | [ADR-0032](../decisions/0032-silence-statistics-and-control-group.md) |
| 翌日以降 | 残りの 2 万台は、つながった時に最初に一覧を受ける | 受け口は一覧を先に渡す |

- 14:15 から 20:15 までの約 6 時間、新しい隔離の命令は出せない。これは引き受ける代償である。
- 3 件の命令は読み取りだけだった。命令の種類と上限が被害を小さくした。
- 手順の正本は [signing-or-console-compromise.md](../runbooks/signing-or-console-compromise.md)。

## 7. 鍵の台帳

台帳の形（使える者を 1 つに決める、新旧を重ねる、台帳の外の鍵を作らない）は [Netskope の ADR-0070](../../../netskope/docs/decisions/0070-key-inventory-and-rotation.md) を引き継ぐ。この表が正本である。

| 鍵 | 置き場所 | 使える者 | 入れ替え | 漏れた時の範囲 |
| --- | --- | --- | --- | --- |
| `root-primary` | 東京の金庫の機器 | 3 人のうち 2 人 | 3 年。センサーの更新で | 全端末（行 4） |
| `root-recovery` | 大阪の金庫の機器 | 別の 3 人のうち 2 人 | 3 年。同上 | 全端末（行 5） |
| 規則の署名（使う・予備） | `signing-prod` の KMS | `content-signer` | 1 年、重ね 90 日 | 全端末。リングと解釈器の上限内 |
| センサーの配布マニフェストの署名（使う・予備） | 同上 | `content-signer` | 1 年、重ね 90 日 | 全端末。OS の提供者の署名も必要 |
| 命令の署名（使う・予備） | 同上 | `command-signer` | 1 年、重ね 90 日 | 全端末。命令の種類の中 |
| 解除コードのもとの鍵（HMAC） | 同上 | `command-signer` | 疑いがある時だけ | 隔離の解除。端末ごとの確認も必要（`response-and-isolation.md`） |
| OS の提供者のコード署名 | 提供者の決める場所。KMS の外（`delivery.md`） | 配布の担当 2 人 | 提供者の期間 | センサーの成りすまし。マニフェストの署名も必要 |
| 端末証明書の CA | `identity` の KMS。テナントごと | 発行の役割 | 3 年 | そのテナントの端末の成りすまし |
| 端末の鍵 | TPM、Secure Enclave | その端末 | 証明書は 90 日（ADR-0011） | その 1 台 |
| 隔離したファイルの鍵 | 端末の中。端末の鍵で守る | センサー | 端末の登録ごと | その 1 台 |
| `samples-prod` のデータキー | `samples-prod` の KMS。テナントごと | 受け渡しの役割 | 1 年 | そのテナントの取得したファイル |
| Aurora・S3 のデータキー | `prod` の KMS | 各サービス | 1 年 | 保管のコピーも得た時だけ |

- 規則と命令で鍵を分ける。片方の鍵で、もう片方に署名できない（DT-SEC-002 の行 2）。
- 署名鍵は、東京と大阪に同じ中身を置く。KMS の複数リージョンの鍵は非対称の鍵でも使え、有効・無効と権限はリージョンごとに別である（[AWS の文書](https://docs.aws.amazon.com/kms/latest/developerguide/multi-region-keys-overview.html)、2026-12-23）。**止める時は必ず両方で止める。**
- 3 年と 1 年は本システムの案である。訓練で見直す。

## 8. サプライチェーン

センサーの配布の署名は、[ADR-0059](../decisions/0059-release-signing-requires-build-evidence.md) の 5 つの証拠がそろった時だけ行う。

```mermaid
flowchart LR
    src["承認された main のコミット"]
    b1["1 つ目のビルド<br/>shared"]
    b2["2 つ目のビルド<br/>build-verify"]
    cmp{"ハッシュが一致し<br/>依存が許可の中か"}
    osv["OS の提供者の署名"]
    app["2 人の承認"]
    sig["マニフェストに署名<br/>signing-prod"]
    ring["リング R0〜R5"]
    stop["止めて調べる"]

    src --> b1 --> cmp
    src --> b2 --> cmp
    cmp -->|"はい"| osv --> sig
    app --> sig
    sig --> ring
    cmp -->|"いいえ"| stop
```

署名の判定（DT-SEC-003）。上から見る。`content-signer` が署名の直前に自分で確認する分だけを書く。公開手順の全体は、[delivery.md](delivery.md) の DT-DEL-001 が正本である。

| 行 | 条件 | 結果 |
| --- | --- | --- |
| 1 | コミットが `main` にない、または承認のない変更を含む | 署名しない |
| 2 | 2 つのビルドの、OS の提供者の署名前のハッシュが違う | 署名しない。呼び出して調べる |
| 3 | 来歴、依存関係の一覧、DT-DEL-001 の 4・5・6 行目の結果のどれかが欠ける | 署名しない |
| 4 | 許可のない依存、本家の部品、許可のないドライバーを含む | 署名しない |
| 5 | 承認が 2 人そろわない、または作成者を含む | 署名しない |
| 6 | 上のどれでもない | 署名し、証拠とともに記録する |

来歴の形は [SLSA v1.0 の provenance](https://slsa.dev/spec/v1.0/provenance) に合わせる（2026-12-23 に検索結果の要約で確認した）。

## 9. 運用者の権限

| すること | 必要なもの | 期限 |
| --- | --- | --- |
| 本番の計測を見る | Ops の役割 | 普段から |
| `prod` の部品を直す | 案件番号、理由、別の 1 人の承認 | 4 時間 |
| 配布・命令・自動隔離を止める。配布では「止めて戻す」も選べる | Ops の 1 人 | — |
| 止めたものを戻す | 2 人の承認 | — |
| テナントの記録を検索する | テナントの許可と、別の 1 人の承認 | 許可は最長 72 時間、権限は 4 時間 |
| `signing-prod` に入る | セキュリティの 2 人 | 4 時間 |
| 端末へ命令を送る | **できない** | — |
| 取得したファイルを読む | **できない** | — |

止めるのは 1 人、戻すのは 2 人にする。止めすぎの害より、止め遅れの害が大きいためである。

## 10. 隔離と取得のファイル

| | 端末の隔離 | 取得したファイル |
| --- | --- | --- |
| 置き場所 | 端末の中 | `samples-prod` |
| 始める条件 | `prevent` の規則、または担当者の命令 | テナントの 2 人の承認と理由 |
| 読める者 | センサーだけ | 取得を承認したテナントの役割 |
| 期間 | 30 日（延長は `response-and-isolation.md`） | 案は 30 日（L4・L5） |
| クラウドに出るもの | ハッシュ、大きさ、署名の状態、マスクした場所 | 暗号化した中身 |
| 法務の結論まで | 保管しない | 取得しない |

L4 と L5 は**法務の確認待ち**である。値は [regulatory-and-privacy-japan.md](regulatory-and-privacy-japan.md) の 4.2 節の鍵で持つ。

## 11. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `signing-prod` が応答しない | 依頼の失敗率 | 新しい命令と規則が出ない。端末の保護は続く | 直らなければ大阪へ（[infrastructure.md](infrastructure.md)） |
| 誤った `trust-list` を出した | リングで `apply_healthy` が来ない | センサーは検証に失敗し、現在の一覧を使い続ける | 新しい番号の一覧を出す |
| 承認の役割のコピーが古い | コピーの時刻 | 15 分より古ければ、その依頼を拒否する | コピーし直す |
| 署名の記録が `log-archive` に届かない | 件数の照合 | 境界の中にため、1 時間を超えたら署名を止める | 再送する |

## 12. 守れないこと

- OS のカーネルまで乗っ取られた端末で、センサーを守り続けること
- 承認の役の人が 2 人とも乗っ取られた時の、上限内の被害
- 依存の元の作者が紛れ込ませた、見た目の正しいコード
- 2 つのルートを同時に失った時の、遠隔だけでの復旧
- 気づくまでの間に、正しい鍵で署名されたもの

## 13. テスト

- 決定表：DT-SEC-001（机上訓練で全行）、DT-SEC-002、DT-SEC-003（どちらも表駆動で全行）
- 性質（PROP-SEC-001）：一覧と署名したものを任意の順で渡しても、`revoked` の鍵の新しいものを受けない
- 異常系：`prod` の全権、運用者、エージェントの資格情報で、署名・復号・発行の API を試す（毎日）
- 訓練：`root-primary` の入れ替えと `root-recovery` の取り消しを年 1 回
- 外部のペンテスト：画面の全権、`prod` の全権、運用者の資格情報の 3 つの想定（E14）

## 14. Story の候補

| Epic | Story |
| --- | --- |
| E1 | `key-inventory-and-iam-checks`、`trust-list-format-and-roots`、`operator-jit-access` |
| E4 | `trust-list-in-sensor`（DT-SEC-002） |
| E5 | `release-evidence-gate`（DT-SEC-003）、`trust-list-rollout` |
| E8 | `samples-account-and-handover`（法務：L4・L5） |
| E14 | `root-key-ceremony-drill`、`full-prod-compromise-pentest` |

## 15. 未決の問い（intent へ）

- 決定（P38）：テナントの管理者と連絡が取れない時も、運用者は隔離・解除をしない（ADR-0060）。緊急連絡先を 2 つ、契約時に求める。
- 決定（P39）：署名の境界の作り直しの間、約 6 時間、新しい隔離ができないことを顧客への説明に入れる。
- 法務（L4・L5）：取得したファイルの 30 日の保管と、テナントへの渡し方。

## 16. quality.md・runbooks・data-model への項目

- **quality.md**：接頭辞 DT-SEC、PROP-SEC、REQ-SEC を 2.2 節へ。4.1 節に「承認の記録のない署名 0」。
- **runbooks**：`signing-or-console-compromise.md` に DT-SEC-001 の 6 行と、両方のリージョンで鍵を止めることを追加する。定期作業に、記録の閲覧の照合（毎週）と、ルート鍵の訓練（年 1 回）を足す。
- **data-model**：

| 表 | 主な列 | 置き場所 |
| --- | --- | --- |
| `signing_keys` | `key_id`、`key_purpose`、`key_order`、`state` | `signing-prod` |
| `trust_lists` | `list_version`、`root_rank`、`content_hash`、`signed_at` | `signing-prod` |
| `signing_records` | `signing_id`、`key_id`、`seq_gen`、`seq_no`、`min_contract`（バンドル以外は 0）、`kind`、`tenant_id`、`content_hash`、`approval_refs` | `signing-prod`、`log-archive` |
| `release_evidence` | `release_id`、`source_commit`、`build_hash_a`、`build_hash_b`、`sbom_hash` | `signing-prod` |
| `operator_access_grants` | `case_id`、`operator_ref`、`tenant_id`、`scope`、`expires_at`、`approved_by` | `prod`、コピーは `log-archive` |
| `collected_files` | `file_id`、`tenant_id`、`device_id`、`sha256`、`size_bytes`、`command_id`、`delete_after` | `prod`（中身は `samples-prod`） |
