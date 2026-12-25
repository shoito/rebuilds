# Steering and client: Netskope

端末のクライアント（`<brand>-client`）と、社員の通信を PoP へ運ぶ経路制御（steering）の設計。全体像は [README.md](README.md) にある。トンネルの形と PoP の選び方は [ADR-0003](../decisions/0003-steering-tunnel-and-pop-selection.md)、どの PoP にも届かないときの振る舞いは [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md)、端末証明書は [ADR-0012](../decisions/0012-identity-federation-and-user-binding.md) で決めている。この文書は、それを OS ごとの捕まえ方（[ADR-0014](../decisions/0014-client-traffic-capture-per-os.md)）、場所の判定とキャプティブポータル（[ADR-0015](../decisions/0015-network-location-and-captive-portal.md)）、フローの生死の監視と切り替えの時間（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)）、端末の状態（[ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md)）、クライアントの更新（[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)）に落とす。

## 1. 範囲

この領域が持つもの：

- クライアントの通信の捕まえ方（Windows、macOS）と、送信先の名前の付け方
- クライアントのステートマシン（候補の取得、接続、切り替え、どの PoP にも届かない）
- フローの形のクライアント側（ADR-0003 の HTTP/3 と HTTP/2 への戻り）、生死の監視と切り替えの時間
- 例外リストの照合、キャプティブポータル、事務所の内外の判定
- 端末の状態報告
- クライアントの更新と段階的な配布
- PAC と明示型プロキシの入口（クライアントのない場合）のクライアント側の決め事

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| `gslb` の健康の判定と候補の順、PoP の中の分散と drain | [pop-and-network.md](pop-and-network.md) |
| 端末の登録、端末証明書の発行と失効、明示型プロキシの認証の型 | identity-and-provisioning |
| どの PoP にも届かないときの結果（決定表の行） | [availability-and-failure-modes.md](availability-and-failure-modes.md) の DT-FAIL-001 |
| フローを受けた後の TLS の復号、復号しない規則 | tls-interception |
| クライアントの更新パッケージの CI と配布の宛先の構成 | delivery |
| 暗号の機能を持つクライアントの海外への配布の該非（法務の L6） | regulatory-compliance-japan |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-001 | クライアントは追加遅延予算を使わない（捕まえとフローの組み立ては端末の中で 1ms 未満を目標にする。**未検証**、`client-sim` の計測） |
| NFR-005 | PoP の停止から別の PoP のフローを開くまで p95 10 秒・p99 30 秒（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md) の時間予算） |
| NFR-006 | どの PoP にも届かないときの振る舞いが DT-FAIL-001 と違う件数 0 |
| NFR-012 | 端末証明書が失効したら、トンネルを張れない（identity-and-provisioning と一緒に） |

この領域の要件（ID は `REQ-STEER-*`）：

| ID | 要件 |
| --- | --- |
| REQ-STEER-001 | TCP の 80・443 の接続のうち、例外リストに当たらないものは、すべて PoP へのフローで運ぶ。捕まえ損ねて直接に出る接続 0 |
| REQ-STEER-002 | PoP を通さずに通した接続（どの PoP にも届かない、キャプティブポータルのウィンドウ）は、`inspection_skipped` と理由コードをローカルに記録し、PoP に届いたら送る（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |
| REQ-STEER-003 | 例外リスト、障害時プロファイルと上書き（クライアントの行）は、署名・テナント・連番を確認したバンドルからだけ読み込む。連番が今以下のものには戻さない（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)、[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)） |
| REQ-STEER-004 | フローの最初に、元の送信先（IP、ポート、名前）、場所（`office`・`remote`）、署名した端末の状態を PoP に渡す |
| REQ-STEER-005 | 署名の合わない更新パッケージ、前より古い番号のパッケージを入れない |

intent の守るべき振る舞いのうち、「検査を省略して通した通信は、必ず理由コード付きで記録する」のクライアント側を、この領域が持つ（REQ-STEER-002）。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| トンネル | TCP/443 の TLS と UDP/443 の DTLS。主と予備のゲートウェイの名前がある | [Netskope Client Network Configuration](https://docs.netskope.com/en/netskope-client-network-configuration)（2026-12-21） |
| PoP の選び方 | GSLB の API が既定で 10 のデータセンターを返し、クライアントが RTT を測って最も短いものを選ぶ。セッションの間に RTT を測り直さない | 同上 |
| GSLB に届かないとき | DNS over HTTPS（EDNS）、次に端末の DNS（LDNS）に戻る | 同上 |
| 社内のプロキシの後ろ | ゲートウェイに直接届かなければ、システムのプロキシの設定（PAC、WPAD、手の設定）を見て HTTP CONNECT で張る | 同上 |
| Fail Close | トンネルを張れないときにすべての通信を止める。ドメイン・IP・証明書ピンニングの例外は通し、分類の例外は止める。RFC 1918 は既定で外す。クライアントの 136.0.0 から、事務所の内外で別に有効にできる。Windows、macOS、iOS（iOS は 144.0.0 から試行） | [Creating a Steering Configuration](https://docs.netskope.com/en/creating-a-steering-configuration)（2026-12-21） |
| キャプティブポータル | 1〜10 分の時間の間、ポータルの検出と処理のために Fail Close を適用しない。検出できなければ Fail Close に戻る。Windows と macOS だけ | 同上 |
| 事務所の内外 | 動的な steering で、事務所の中の検出設定を最大 3 つ選び、中と外で別の steering の設定を適用する。検出の方式（DNS か HTTP か）は、このページには書かれていない | 同上（方式は**未検証**） |
| クライアントの更新 | golden release というバージョンの系列があり、テナントが自動更新と固定のバージョンを選ぶ。自動更新は、PoP へのトンネルに通信が流れている間は動かない | [Golden Release updates](https://docs.netskope.com/en/golden-release-updates-between-142-0-0-and-144-0-0)（ページの存在だけを確認した）、[コミュニティの投稿](https://community.netskope.com/next-gen-swg-2/netskope-client-upgrade-disruption-on-the-end-user-device-in-real-time-8442)（2026-12-21。公式文書ではなく**未検証**） |
| 対象の OS のバージョン | 公式文書を確認できなかった（第三者の資料のコピーは互いに食い違う） | **未検証**（2026-12-21） |
| 通信の捕まえ方（OS の仕組み）、端末の状態の確認方法、切り替えの時間 | 公式資料で確認できなかった | **未検証**（2026-12-21） |

本家との意図した違い（[README.md](README.md) の 1.4 節に統合で反映した）：

| 項目 | 本家 | 本システム | 理由 |
| --- | --- | --- | --- |
| 遅れの測り直し | セッションの間に測り直さない | ネットワークの変化のたび、1 時間ごと、切り替え後に測り直す | 近い PoP が戻ったら次の測り直しで戻す（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)） |
| GSLB に届かないとき | DNS over HTTPS、端末の DNS | 前回の候補の一覧、次に PoP の固定の名前を DNS で引く | ADR-0003 |

## 4. 設計

### 4.1 構成

クライアントは、OS の部分（捕まえと設定）と、共通の Rust の部分（`client-core`）に分ける（[ADR-0014](../decisions/0014-client-traffic-capture-per-os.md)）。

```mermaid
flowchart LR
    app["端末のアプリ<br/>ブラウザ、SaaS のアプリ"]
    os["OS の部分<br/>Windows は WFP、macOS は NETransparentProxyProvider"]
    core["client-core（Rust）<br/>例外の照合、名前の対応、流れ"]
    st["ローカルの状態<br/>バンドル、候補、記録"]
    pop["PoP の tunnel-gw<br/>HTTP/3・HTTP/2"]
    direct["直接の送信先<br/>例外、ポータル"]
    gslb["gslb"]

    app --> os --> core
    core --> st
    core -->|"流れ"| pop
    core -->|"例外だけ"| direct
    core --> gslb
```

| 部品 | 責務 |
| --- | --- |
| OS の部分 | TCP の 80・443 の接続を捕まえて `client-core` に渡す。UDP/443 の送信を止める。DNS の応答を観る。ネットワークの変化を通知する |
| `client-core` | 例外の照合（DT-STEER-001）、`IP → 名前` の対応、フローの組み立て、ステートマシン（DT-STEER-004）、場所の判定とポータル（DT-STEER-002）、端末の状態報告（DT-STEER-003）、ローカルの記録 |
| ローカルの状態 | 最後に受け取ったバンドルのクライアントの部分（例外リスト、障害時プロファイルと上書き、場所の目印）、`gslb` の前回の候補、`inspection_skipped` の記録（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |

バンドルのクライアントの部分は、フローの上で PoP の `tunnel-gw` から受け取り、署名・テナント・連番（今より大きい）を確認してから入れ替える（REQ-STEER-003）。PoP に届かない間は、最後のバンドルを使い続ける。

> 2026-12-24 の注記：前は、署名だけを確認した。古いバンドルにも正しい署名がある。管理者が型を `security_first` に変える → 端末が東京から新しい部分を受け取る → 専用線が切れて遅れている大阪へ移る：古い部分に入れ替える → どの PoP にも届かなくなる、の順で、変える前の型が当たった（使い捨てのモデルで確認した）。

### 4.2 捕まえと例外の照合（DT-STEER-001）

捕まえた接続ごとに、上から順に照らし、最初に当たった行の扱いにする。表が正本である。

| # | 送信先 | 扱い | 記録 |
| --- | --- | --- | --- |
| 1 | PoP の入口、`gslb`、`portal-check.<brand>.<domain>`、`identity-sync` の入口（登録画面と証明書の更新） | 直接（捕まえない） | なし |
| 1a | ステートマシンが `revoked` のとき（4.3 節）の、下の 2 と 5 のほかのすべて | 止める（DT-FAIL-001 の F18。型によらない） | 件数 |
| 2 | テナントの IdP（再ログインのため。ADR-0003） | 直接 | 件数 |
| 3 | RFC 1918 の宛先（ADR-0003） | 直接 | 件数 |
| 4 | テナントが指定した宛先（会議の音声と映像など） | 直接 | 件数 |
| 5 | クライアントの更新の配布の宛先（[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)） | 直接 | 件数 |
| 6 | キャプティブポータルのウィンドウの間（DT-STEER-002）の、ポータルのネットワークの宛先 | 直接 | `inspection_skipped`（`client_steering.captive_portal`） |
| 7 | ステートマシンが `no_pop` のとき | DT-FAIL-001 の「どの PoP にも届かない」の行（型と上書き）に従う | 通したものは `inspection_skipped`（`client_steering.no_pop`） |
| 8 | 上のどれでもない TCP の 80・443 | PoP への流れ | PoP で記録 |
| 9 | 例外に当たらない UDP/443 | 送信を止める（ブラウザは TCP に戻る。[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)） | なし |

- 例外に当たった直接の通信（2〜5）は、検査の対象外として決めたものなので `inspection_skipped` にしない。件数だけを数える（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。
- 名前の対応：DNS の応答を観て `IP → 名前` を持つ。同じ IP に複数の名前があるときは、直近の応答の名前を付ける。名前で照合する例外（4）は、名前がなければ当たらない（PoP へ運ぶ側に倒す）。

### 4.3 クライアントのステートマシン（DT-STEER-004）

クライアントの状態と遷移。表が正本で、図は要約である。

| 現在の状態 | 出来事 | 次の状態 | 動作 |
| --- | --- | --- | --- |
| `starting` | 拒否された印がディスクにある | `revoked` | 候補を探さない |
| `starting` | 拒否された印がなく、バンドルと証明書がある | `locating` | |
| `locating` | `gslb` の候補を得た、または前回の候補・固定の名前がある | `measuring` | 候補の遅れを測る（差 5ms 以内は `gslb` の順。ADR-0003） |
| `measuring` | 測り終えた | `connecting` | 最も短い候補へ |
| `connecting` | HTTP/3 で張れた | `connected` | |
| `connecting` | HTTP/3 が 3 秒で張れない | `connecting`（HTTP/2） | そのネットワークでは 1 時間 HTTP/2（ADR-0003） |
| `connecting` | HTTP/2 も張れない | `connecting`（次の候補） | |
| `connecting` | 全候補を 1 巡して張れない | `no_pop` | DT-FAIL-001 の F01 の行を適用する |
| `connecting` | PoP が「証明書の期限が切れた」（`cert_expired`）と答えた | `connecting`（同じ候補） | 先に `identity-sync` へ更新を求める。新しい証明書が出たら、再接続する |
| `connecting` | 上の更新の応答がない | `no_pop` | DT-FAIL-001 の F01 の行を適用する |
| `connected` | 4 秒の無応答、フローの切断 | `connecting`（次の候補） | 測り直さず、最後の遅れの順（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)） |
| `connected` | `GOAWAY`（drain） | `connecting`（次の候補） | 既存のフローは終わるまで残す |
| `connected` | 1 時間たった | `measuring` | 現在の PoP は動かさず、次の新しい接続から選び直す |
| `revoked` のほかのどの状態でも | 拒否された。PoP が `device_revoked` か `reenroll_required` と答えたか、`identity-sync` が更新を拒否した（DT-ID-002） | `revoked` | 拒否された印をディスクに書く。DT-FAIL-001 の F18 の行を適用する |
| `revoked` | 再登録が済んだ | `locating` | 拒否された印を消す |
| `revoked` のほかのどの状態でも | ネットワークの変化 | `probing` | 場所の目印とポータルの検出 |
| `probing` | ポータルの検出が 204 | `locating` | |
| `probing` | ポータルの中（204 以外） | `captive_window` | ウィンドウを開く（既定 5 分。1 時間に 1 回まで） |
| `captive_window` | 検出が 204 になった | `locating` | ウィンドウを閉じる |
| `captive_window` | ウィンドウが切れた | `no_pop` | |
| `no_pop` | 30 秒たった | `locating` | 候補を再試行する |

```mermaid
stateDiagram-v2
    [*] --> starting
    starting --> locating
    locating --> measuring
    measuring --> connecting
    connecting --> connected
    connecting --> no_pop : 全候補が失敗
    connected --> connecting : 無応答 4 秒、GOAWAY
    connected --> measuring : 1 時間
    probing --> locating : 204
    probing --> captive_window : ポータル
    captive_window --> locating : 204
    captive_window --> no_pop : ウィンドウが切れた
    no_pop --> locating : 30 秒
    connecting --> revoked : 拒否された
    connected --> revoked : 拒否された
    revoked --> locating : 再登録
```

ネットワークの変化は、`revoked` のほかのどの状態からでも `probing` に移る（図では省いた）。

> 2026-12-24 の注記：`revoked` の行と `cert_expired` の行を追加した。前は、この表に `revoked` がなく、期限の切れた端末を「PoP に届かない」と同じに扱っていた。社員が退職する → 証明書の期限が切れる → PoP が退職を知る → 更新を拒否される、の順で、拒否された端末に F01 が当たり、検査なしで直接につながった。直すには 5 つのことが必要だった（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md) の同じ日の注記。使い捨てのモデルで確認した）。

### 4.4 切り替えの時間予算

PoP の停止から別の PoP のフローを開くまでの、最悪に近い場合の予算（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)）。UDP の通るネットワークなら HTTP/3 のテストは 0.1 秒ほどで終わる。

```mermaid
gantt
    dateFormat HH:mm:ss
    axisFormat %H:%M:%S
    section 東京の停止
    無応答の監視 4 秒 :d1, 10:00:00, 4s
    section 大阪へ
    HTTP/3 の試行 3 秒 :h3, 10:00:04, 3s
    HTTP/2 と相互 TLS 1 秒 :h2, 10:00:07, 1s
    section 目標
    p95 10 秒 :crit, t1, 10:00:00, 10s
```

- 合計 約 8 秒で、p95 10 秒以内に入る。p99 30 秒は、スリープから戻った端末（ネットワークの変化として測り直す）と、回線の悪い端末を含めた値である。
- 予備の接続を事前に張らない（同時のフローと相互 TLS のハンドシェイクを 2 倍にしないため）。

### 4.5 場所の判定とキャプティブポータル（DT-STEER-002）

[ADR-0015](../decisions/0015-network-location-and-captive-portal.md) のとおり、場所は事務所の目印で、ポータルは検出の宛先で決める。表が正本である。

| 目印のどれかが合う | ポータルの検出 | ウィンドウをこのネットワークで 1 時間以内に開いた | 場所 | ウィンドウ |
| --- | --- | --- | --- | --- |
| はい | 204 | — | `office` | 開かない |
| いいえ（時間切れを含む） | 204 | — | `remote` | 開かない |
| いいえ | 204 以外 | いいえ | `remote` | 開く |
| いいえ | 204 以外 | はい | `remote` | 開かない（`no_pop` へ） |
| はい | 204 以外 | — | `office` | 開く（社内のネットワークの認証画面。1 時間に 1 回まで） |

- 場所はフローの最初に PoP へ渡し、DT-FAIL-002 の上書きとポリシーの条件に使う。
- クライアントのない通信（PAC と明示型プロキシ）の場所は、PoP がテナントの登録した事務所の IP の範囲で決める（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)）。

### 4.6 端末の状態（DT-STEER-003）

[ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md) のとおり、クライアントの署名付きの報告をフローの最初に使い、MDM の API で後から照合する。各項目（`managed`、`os_patch_level`、`disk_encrypted`、`mdm_enrolled`、`client_version`）の値は次の表で決める。表が正本である。

| 報告の署名 | 報告の古さ | MDM の照合 | 項目の値 |
| --- | --- | --- | --- |
| 合わない、または別の端末の鍵 | — | — | すべて `unknown` |
| 合う | 60 分より古い | — | `unknown` |
| 合う | 60 分以内 | つないでいない | 報告の値 |
| 合う | 60 分以内 | 一致 | 報告の値 |
| 合う | 60 分以内 | 食い違い | その項目は `unknown`（次の ID の差分で配る。[ADR-0053](../decisions/0053-scim-intake-and-identity-delta.md)） |

### 4.7 クライアントの更新

[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md) のとおり、最初の導入と OS の権限の許可は MDM で、以後は署名付きの自己更新で配る。系列は `stable` と `early`、段階は社内 → 監視用端末 → `early` → `stable` の 10%・50%・100%。フローを運んでいる途中では入れ替えない。

### 4.8 PAC と明示型プロキシ

クライアントのない場合（管理されていない端末、クライアントを入れられない場所）の入口。

- PAC ファイルは、テナントごとに `pac-<tenant>.<brand>.<domain>` から配る。中身は、例外リスト（DT-STEER-001 の 2〜4 に当たる宛先）を `DIRECT`、他を `HTTPS proxy-<tenant>.<brand>.<domain>:443` にする。ブラウザは TLS でプロキシにつなぎ、SNI の名前でテナントが決まる（[ADR-0055](../decisions/0055-explicit-proxy-authentication.md)、[tenant-isolation.md](tenant-isolation.md) の DT-TEN-001）。PAC はバンドルと同じ例外リストから作る（別に書かない）。
- PAC の `HTTPS` の型を使えないブラウザ（主なブラウザで使えるかは**未検証**。E11 の `explicit-proxy-auth` で確認する）には `PROXY proxy.<brand>.<domain>:8080` を返す。この場合、テナントは事務所の送信元の IP でだけ決まり、事務所の外からはテナントが決まらず止まる。
- 事務所の外では、利用者が決まらない通信を止める（[identity-and-provisioning.md](identity-and-provisioning.md) の DT-ID-003、DOC-097）。復号しない送信先を個人の端末で使わせるなら、テナントが PAC の `DIRECT` に入れる。その通信は記録できない。
- 明示型プロキシは TCP の CONNECT だけを受ける（[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）。認証は identity-and-provisioning の領域（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)）。
- PAC では、どの PoP にも届かないときの振る舞いをブラウザが決める（PAC の `PROXY` の後ろに `DIRECT` を書くかどうか）。既定は、型が `security_first` のテナントでは `DIRECT` を書かず、他の型では書く。これは DT-FAIL-001 の「どの PoP にも届かない」の行と同じ結果になるように PAC を作るということで、別の規則ではない。PAC の `DIRECT` で出た通信は、本システムには見えず記録できない（7 節）。

### 4.9 例：ホテルの Wi-Fi で、UDP の止められたネットワークから PoP へつなぐ

テナント A（型 `security_first`、ポータルのウィンドウ 5 分）の社員が、出張先のホテルでノートの端末を開く。ホテルのネットワークは、ログイン画面（ポータル）を通すまで外に出られず、ログイン後も UDP/443 を止めている。

```mermaid
sequenceDiagram
    participant C as client-core
    participant H as ホテルのネットワーク
    participant P as portal-check
    participant G as gslb
    participant T as PoP 東京

    C->>P: ネットワークの変化。HTTP で検出（10:00:00）
    H-->>C: 302 でログイン画面へ
    C->>C: ウィンドウを開く（5 分。ポータルの宛先だけ直接）
    Note over C,H: 社員がログイン画面で同意する（10:01:30）
    C->>P: 検出（10:01:35）
    P-->>C: 204
    C->>G: 候補（10:01:35）
    G-->>C: 東京、大阪
    C->>T: 遅れ 6ms（大阪 13ms）
    C->>T: HTTP/3（10:01:36）、3 秒で張れない
    C->>T: HTTP/2 と相互 TLS（10:01:39）
    T-->>C: フローを開けた（10:01:40）
```

1. 10:00:00〜10:01:35 のウィンドウの間に直接に出たのは、ポータルのネットワークの宛先への 14 件の接続である。クライアントは 14 件を `client_steering.captive_portal` でローカルに記録する。
2. 10:01:40 に東京の PoP に届いた後、14 件をストリームで送る。PoP の `log-spool` がマスクしてからコントロールプレーンへ送る（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)）。
3. このネットワークでは、以後 1 時間、新しい PoP への接続を最初から HTTP/2 で張る。
4. 社員がログインしないまま 10:05:00 にウィンドウが切れたら、`no_pop` になり、`security_first` の行（例外リストだけを通す）に従う。同じネットワークでウィンドウは 11:00:00 まで開かない。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| PoP の停止 | 4 秒の無応答 | 次の候補へ（4.4 節） | 1 時間ごとの測り直しで戻る |
| PoP の drain | `GOAWAY` | 新しいフローから次の候補へ | 同上 |
| `gslb` に届かない | 問い合わせの失敗 | 前回の候補、次に固定の名前（ADR-0003） | 次の問い合わせ |
| UDP/443 が止められている | HTTP/3 が 3 秒で張れない | HTTP/2（そのネットワークで 1 時間） | 1 時間後に HTTP/3 を試す |
| どの PoP にも届かない | 全候補の失敗 | DT-FAIL-001 の行（型と上書き）。通したものを記録 | 30 秒ごとに試す |
| キャプティブポータル | 検出が 204 以外 | ウィンドウの間だけ直接（DT-STEER-002） | ログインで 204 |
| 端末証明書が切れた | PoP の `cert_expired` の答え | 更新を求める。応答がないとき（コントロールプレーンの長い停止）だけ `no_pop` と同じ | 証明書の更新（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md) の古さの通知） |
| 拒否された（失効、再登録が必要） | PoP か `identity-sync` の答え | `revoked`（F18）。再起動でもネットワークの変化でも変わらない | 再登録 |
| クライアントの更新の不具合 | 段階の自動で止める条件 | 次の段階へ配らない。端末は前のバージョンに戻る | 修正のパッケージを新しい番号で出す |
| OS の更新で捕まえが壊れる | 捕まえ損ねの監視 | 監視で通知する（クライアントは自分では気づけない場合がある） | 緊急の修正を `early` と `stable` へ |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| ポータルのウィンドウ | 既定 5 分、1〜10 分、同じネットワークで 1 時間に 1 回 | ADR-0015 |
| 場所の目印 | 最大 3 つ、確認 2 秒、30 分ごと | ADR-0015 |
| 生死の確認 | 5 秒ごと、4 秒の無応答で切れたとみなす | ADR-0016 |
| HTTP/3 の試行 | 3 秒、戻ったら 1 時間 HTTP/2 | ADR-0003 |
| 端末の状態報告 | 15 分ごと、60 分で `unknown` | ADR-0017 |
| ローカルの `inspection_skipped` の記録 | 7 日か 10 万件 | ADR-0065 |
| 保守するクライアントのバージョン | 最新の 3 つ | ADR-0018 |

## 7. セキュリティ

- クライアントの改ざん：端末の管理者の権限があれば、クライアントを止められる。本システムは端末を守らない（intent の Non-goals）。止めたこと（フローが来ない）は、テナントの管理画面で端末ごとの最後の接続時刻として見せる。端末の状態報告は、MDM の照合で `unknown` に落ちる（DT-STEER-003）。
- 例外リストの悪用：例外はバンドルからだけ読み込み、署名を検証する。例外を追加する変更は spec の承認と決定表の行を要する（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- ポータルのウィンドウの悪用：ウィンドウは同じネットワークで 1 時間に 1 回まで。ウィンドウの間の直接の通信は記録する。
- 更新パッケージ：本システムの署名と番号の確認（REQ-STEER-005）。
- 名前の対応：DNS の応答を観るだけで、DNS の問い合わせを PoP に送らない。
- PAC の `DIRECT`：PAC で出た直接の通信は本システムに見えない。PAC を使うテナントには、管理画面でそう表示する。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-STEER-001 | 決定表 | 捕まえた接続 × 送信先の種類 × 状態で、扱いと記録が 4.2 節の表のとおり |
| DT-STEER-002 | 決定表 | 目印 × ポータルの検出 × ウィンドウの履歴で、場所とウィンドウが 4.5 節の表のとおり |
| DT-STEER-003 | 決定表 | 報告の署名・古さ・MDM の照合で、項目の値が 4.6 節の表のとおり |
| DT-STEER-004 | 決定表 | ステートマシンの遷移が 4.3 節の表のとおり（`client-sim`） |
| PROP-STEER-001 | 性質 | 任意の障害の列で、切り替えの時間が予算（8 秒）を超えない。4 秒未満の無応答では移らない（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)） |
| PROP-STEER-002 | 性質 | 署名の合わない端末の状態報告は、すべての項目が `unknown`（[ADR-0017](../decisions/0017-device-posture-reporting-and-freshness.md)） |
| PROP-STEER-003 | 性質 | 署名の合わないパッケージ・古い番号のパッケージを入れない（[ADR-0018](../decisions/0018-client-update-channels-and-rollout.md)） |
| PROP-STEER-004 | 性質 | 任意の接続の列で、例外に当たらない TCP の 80・443 の接続は、PoP への流れか、`inspection_skipped` の記録のどちらかになる（REQ-STEER-001・002） |
| PROP-STEER-005 | 性質 | 任意のイベントの列（退職、証明書の期限、再起動、PoP とコントロールプレーンの停止）で、一度断られた端末は、再登録まで直接につながらない。拒否されていない社員の端末は `revoked` に入らない |
| PROP-STEER-006 | 性質 | 任意の PoP の切り替えの列で、クライアントのバンドルの連番は下がらない（REQ-STEER-003） |

- 障害注入（[quality.md](../quality.md) の 2.2.1 節 I）：PoP の停止、`gslb` の停止、UDP の遮断、キャプティブポータル、両方の PoP の停止（型ごと）を `client-sim` と実機で。
- 実機の互換：対象の OS のバージョンごとに、捕まえ損ね 0（監視用端末）。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E3 | `client-core-crate` | フロー、ステートマシン（DT-STEER-004）、生死の監視（ADR-0016） |
| E3 | `client-windows` | WFP の振り向け、カーネルの部品の署名（ADR-0014） |
| E3 | `client-macos` | `NETransparentProxyProvider`、MDM の構成の雛形（ADR-0014） |
| E3 | `pop-selection-and-failover` | 候補、遅れ、切り替えの時間（ADR-0016） |
| E3 | `client-exceptions` | DT-STEER-001、名前の対応、UDP/443 の遮断 |
| E3 | `network-location-and-captive-portal` | DT-STEER-002（ADR-0015。**新しい候補**。`client-exceptions` から分けた） |
| E3 | `device-posture` | DT-STEER-003、MDM のアダプター（ADR-0017） |
| E3 | `client-skip-records` | クライアントのローカルの `inspection_skipped` の記録と送信（ADR-0065。**新しい候補**） |
| E3 | `client-update-channel` | 系列、段階、署名、自動で止める条件（ADR-0018。**新しい候補**） |
| E3 | `pac-and-explicit-proxy` | PAC の生成（4.8 節） |
| E3 | `client-sim-and-canary-devices` | `client-sim`、監視用端末 |

## 10. 未解決の問い

- 対象の OS のバージョンの範囲（最新の 3 つ）が、最初の顧客の端末の構成に合うか。`traffic-profile-poc` と一緒に確認する。
- MDM のアダプターの最初の 2 つ（Intune と Jamf を想定。**未検証**）。
- 名前なしのフロー（アプリが独自の DNS over HTTPS を使う）の率。高ければ、クライアントで DNS over HTTPS の宛先を止める案を検討する（例外の追加と同じ承認）。
- iOS・Android の基本の経路制御（S1 の後半）の捕まえ方は、ここでは決めていない。

### 未決の問い（intent へ）

- **決定（P8。2026-12-23 に PM が決定）**：PAC だけのテナント（クライアントなし）で、PAC の `DIRECT` で出た通信が記録できないことを受け入れ、契約前に説明する（4.8 節）。すべての記録が必要な顧客には、クライアントを使ってもらう。
- **決定（P9。2026-12-23 に PM が決定）**：キャプティブポータルのウィンドウは既定 5 分、1 時間に 1 回までにする。
- **法務（L6 に含める）**：クライアントの自己更新の配布の宛先が、海外の事務所の端末へ暗号の機能を持つソフトを送ることになる点。
- **法務（L5 に含める）**：クライアントのローカルの記録（送信先の名前と時刻）を、PoP に届くまで端末に 7 日持つこと。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.2 節の経路（E3）の ID に、DT-STEER-001〜004、PROP-STEER-001〜004 を足す。
- 2.2.1 節 I に、キャプティブポータルのウィンドウの 1 時間に 1 回の制限と、スリープからの復帰の場面を追加する。
- 2.2.1 節 G（漏れの経路の表）に、クライアントのローカルの `inspection_skipped` の記録の行を追加する。

**runbooks**

- `client-rollout-failure.md`（計画のもの）に、段階の自動で止める条件、端末が前のバージョンに戻ったことの確認、OS の更新で捕まえが壊れたときの緊急の修正の流れを入れる。
- [pop-failover.md](../runbooks/pop-failover.md) の「確認」に、端末ごとの切り替えの回数の多い端末（回線の悪い端末）を外して見ることを追加する。
- SLI の候補：捕まえ損ね（監視用端末）、名前なしのフローの率、端末ごとの切り替えの回数。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `client_configs` | `tenant_id`、`portal_window_minutes`、`update_channel`（`stable`・`early`）、`pinned_version`、`version` |
| `office_markers` | `tenant_id`、`marker_id`、`kind`（`dns`・`https`）、`name`、`expected_ip_ranges`、`spki_sha256`（最大 3 つ） |
| `devices`（追加する列） | `client_version`、`last_seen_at`、`last_pop_id`、`posture_reported_at`、`posture_mdm_checked_at` |
| `device_posture_overrides` | `tenant_id`、`device_id`、`attribute`、`value`（`unknown`）、`reason`（`mdm_mismatch`）、`created_at` |
| `client_releases` | `version`、`channel`、`stage`、`signed_at`、`halted_at`、`halt_reason` |
