# Isolation: Browser Run

VM の構成、jailer、VM のネットワークの規則、`guest-agent`、vsock、ホストの保護、段階ごとの試験の設計。全体像は [README.md](README.md) にある。何を境界とし、破られた段階ごとに何が残るかは [ADR-0002](../decisions/0002-microvm-isolation-and-threat-model.md) で決めている。この文書は、それを装置（[ADR-0014](../decisions/0014-vm-devices-and-scratch-disk.md)）、ネットワーク（[ADR-0015](../decisions/0015-vm-network-without-routing.md)）、vsock（[ADR-0016](../decisions/0016-vsock-host-initiated-only.md)）、ホストの身元と隔離（[ADR-0017](../decisions/0017-host-identity-and-quarantine.md)）に落とす。

この文書は守る側の設計である。「何を守り、どう確認するか」だけを書き、破り方は書かない。

## 1. 範囲

この領域が持つもの：

- VM の形（`VmSpec`）と、起動・破棄の手順
- jailer とホストの OS の設定
- VM のネットワーク名前空間と、中の規則
- vsock のポートと枠、`guest-agent` の仕事
- ホストの身元と、隔離（quarantine）
- 段階の表の行と、試験の対応（`breakout-suite`）

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| 送信先の判定、名前解決、方針の署名形式 | [egress-control.md](egress-control.md) |
| CDP のメッセージの検査 | [cdp-gateway.md](cdp-gateway.md) |
| ウォームプールの数、ホストの選択 | [pool-and-capacity.md](pool-and-capacity.md) |
| いつ閉じるか、理由コード | [session-lifecycle.md](session-lifecycle.md) |
| ゲストのイメージの中身、ブラウザの起動設定 | [browser-supply-and-patching.md](browser-supply-and-patching.md) |
| アカウント、VPC、ホストの入れ替えと参加の検査 | [infrastructure.md](infrastructure.md) |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-006 | テナント間の漏れ 0 |
| NFR-007 | 内部のアドレスと、許可の外への到達 0（VM のネットワーク側の保護。数え方は [egress-control.md](egress-control.md) の 2 節） |
| NFR-008 | VM の破棄 p99 10 秒、使い回し 0 |
| intent | VM の中から来た値で、課金・認可・送信先を決めない |
| K1、K2 | `breakout-suite`、ペンテスト、監視 |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| ブラウザの置き場所 | コンテナの上の、ブラウザのウォームプール | [ブログ](https://blog.cloudflare.com/browser-run-containers/)（2026-12-23） |
| 1 つのブラウザを使う人 | 同時に 1 人の利用者 | 同上 |
| コンテナ内の隔離の作り、ホストの保護 | 公開文書に見つからなかった | **未検証** |

隔離の部品（Firecracker）について確認したこと。確認日はどれも 2026-12-23。

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 信頼の前提 | vCPU は、動き出した時から悪いコードを動かしていると見なす | [design.md](https://github.com/firecracker-microvm/firecracker/blob/main/docs/design.md) |
| 1 つのプロセスとテナント | 1 つの Firecracker のプロセスを、1 つのテナントのジョブだけに使うよう強く勧めている | [prod-host-setup](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md) |
| ネットワークの選別 | Firecracker は行わない。ホストで行う | 同上 |
| 片付け | jailer が作った場所を消すのは、使う側の仕事 | [jailer.md](https://github.com/firecracker-microvm/firecracker/blob/main/docs/jailer.md) |
| vsock | 向きごとに別のソケットになる。ホストに用意がなければ、VM からの接続は拒否される | [vsock.md](https://github.com/firecracker-microvm/firecracker/blob/main/docs/vsock.md) |

## 4. 設計

### 4.1 壁と経路

1 台のホストの中の配置。太い枠が VM の隔離で、経路は 2 本だけである。

```mermaid
flowchart LR
  gw["cdp-gateway"]
  sess["session-service"]
  eg["egress-proxy"]
  subgraph host["ホスト（1 台に 150）"]
    ha["host-agent<br/>（起動、破棄、計測）"]
    subgraph jail["VM ごとの jail とネットワーク名前空間"]
      relay["中継のポート 1 つ"]
      subgraph vm["microVM（信じない）"]
        ga["guest-agent"]
        cr["Chromium"]
      end
    end
    disk[("暗号化した<br/>書き込みの層")]
    img[("読み取り専用の<br/>イメージ")]
  end
  sess -->|"割り当て、閉じる"| ha
  gw -->|"CDP"| ha
  ha -->|"経路 1：vsock（ホストからだけ）"| ga
  ga -->|"管"| cr
  cr -->|"経路 2：TCP の 1 つのポート"| relay
  relay -->|"mTLS と署名付きの方針"| eg
  vm --- disk
  vm --- img
```

| 境界 | 守るもの | 何で守るか |
| --- | --- | --- |
| Chromium のサンドボックス | ページからブラウザの全体 | Chromium の仕組み。数えないが、切らない |
| VM の隔離 | ほかのセッションと、ホスト | KVM、最小の装置、VM ごとの Firecracker |
| jail | VMM が破れたときの、ホストのファイルとほかの VM | 別の uid・gid、chroot、名前空間、cgroup、既定の seccomp |
| ホストの境界 | ほかのホストと、コントロールプレーン | 短い証明書、権限のない役割、片方向のネットワーク |

### 4.2 VM の形

`VmSpec` は、次の値だけを持つ型である。装置の一覧と理由は [ADR-0014](../decisions/0014-vm-devices-and-scratch-disk.md)。

| 項目 | S1 の値 |
| --- | --- |
| vCPU／メモリ | 2／2 GiB。貸しすぎをしない |
| ルート | 読み取り専用。世代の要約（digest）で指す |
| 書き込みの層 | 3 GiB。うち 1 GiB がダウンロードの場所 |
| ネットワークの速さ | 平均 50 Mbps、短い間は 200 Mbps（仮定） |
| ディスクの速さ | 平均 100 IOPS、短い間は 1,000 IOPS（仮定） |
| プロセスのファイル数、作れるファイルの大きさ | 1,024、3 GiB |

ホストの設定は次のとおり。参加の検査（[ADR-0094](../decisions/0094-host-replacement-with-surge-and-join-checks.md)）が、貸す前にすべてを確認する。

- SMT・KSM・swap・入れ子の仮想化を切る。空いたメモリは、渡す前にカーネルが 0 で埋める。
- VM とホストのカーネル、マイクロコードは、ホストのイメージで新しくする。
- 応答しない Firecracker のプロセスを見つけて止める監視を置く。
- ホストに人が入る口を置かない。調べるときは、隔離してからコピーを取る。

### 4.3 VM から届く先（DT-ISO-001）

この表が正本である。上から見て、最初に当たった行を使う。

| 行 | 始める側 | 先 | VM の状態 | 結果 |
| --- | --- | --- | --- | --- |
| N1 | VM | 中継のポート（TCP の 1 つ） | セッションに割り当て済み | 受ける。署名付きの方針を添えて `egress-proxy` へ |
| N2 | VM | 中継のポート | ウォームアップ中、閉じている間 | 受けない |
| N3 | VM | 中継のポートの、ほかの番号 | どれでも | 落とす |
| N4 | VM | ほかの IPv4（ホスト、ほかの VM、内部、メタデータ、外） | どれでも | 経路がない。規則でも落とす |
| N5 | VM | IPv6、UDP、ICMP、その他 | どれでも | 落とす |
| N6 | VM | vsock のどのポートでも | どれでも | 拒否。ホストに待つ相手がいない |
| N7 | ホスト | vsock のポート 1（制御） | 起動した後 | つなぐ |
| N8 | ホスト | vsock のポート 2（CDP） | 割り当て済み。準備の確認はウォームアップ中も | つなぐ。同時に 1 本 |
| N9 | ホスト | vsock のポート 3（ファイル） | 割り当て済み | つなぐ |
| N10 | ホスト | 上のほか | どれでも | つながない（コードに口がない） |

- 落とした数は、VM ごとに数える。N4・N5 は、普通の Chromium でも少し起きる。数は悪用の信号として渡すが、それだけで止めない。
- 許可リストと送信先の判定は、この表に入れない。`egress-proxy` だけが行う。

### 4.4 vsock と guest-agent

- 口と枠の上限は [ADR-0016](../decisions/0016-vsock-host-initiated-only.md) にある。枠は「長さ（4 バイト）と中身」。長さを先に確認し、上限を超えたら読まずに閉じる。
- `guest-agent` は、専用利用者で動く。Chromium は別の利用者で動く。どちらも root ではない。分けるのは、壊れたときの切り分けのためで、境界としては数えない。
- `guest-agent` の応答の種類は 5 つだけ：`ready`、`alive`、`cdp_open`、`file_chunk`、`exited`。

| 応答 | 用途 | 嘘だったとき |
| --- | --- | --- |
| `ready` | ウォームプールの VM を「使える」にする | 使えない VM を貸す。CDP の最初の応答で分かり、別の VM に替える |
| `alive` | 固まったことの見つけ | 固まったまま残る。待ち時間と寿命で終わる |
| `cdp_open` | ポート 2 の準備 | つながらない。`browser_crashed` |
| `file_chunk` | ダウンロードの中身 | 中身はもともと信じない。検査は files の領域 |
| `exited` | ブラウザの終わり | 借り手の接続が切れ、閉じる。課金は、ホストの時計で決まる |

### 4.5 起動から破棄まで

VM の一生と、`host-agent` がすることを示す。台帳の状態とは別の、ホストの中の状態である。

```mermaid
stateDiagram-v2
  [*] --> warming : 鍵、書き込みの層、名前空間、jail を作る
  warming --> warm : CDP が応答した
  warming --> destroying : 10 秒で応答しない
  warm --> in_use : 割り当て
  warm --> destroying : 45〜60 分たった
  in_use --> destroying : 閉じる
  destroying --> gone : 4 つを確認した
  destroying --> stuck : 10 秒で確認できない
  stuck --> gone : 後で確認できた
  gone --> [*]
```

`in_use` から `warm` へ戻る線はない。使い回しは、状態として存在しない。

`in_use` とセッションの ID は、**VM のポートを開く前に**、ホストの一時領域に書く（[stores.md](data-model/stores.md) の 2 節）。後に書くと、その前に `host-agent` だけが止まったとき、貸した VM が `warm` に見え、次の顧客に貸せてしまう。

破棄の順は次のとおり。前の段階が終わらなくても、次へ進む。

1. 中継のポートと、ポート 2 を閉じる。VM は、ここで外とつながらなくなる。
2. 書き込みの層の鍵を捨てる。
3. Firecracker のプロセスを止める。
4. 書き込みの層、jail の場所、名前空間、cgroup を消す。

「壊した」と報告する条件は、次の 4 つがすべてそろうことである：プロセスがない、cgroup が空、名前空間がない、書き込みの層のファイルがない。`stuck` の枠は使わない。3 回続いたら、ホストを `draining` にする（[ADR-0003](../decisions/0003-single-use-vms-and-warm-pool.md)）。

### 4.6 隔離（quarantine）

```mermaid
sequenceDiagram
  participant W as 検知（監視、改ざん、人）
  participant S as session-service
  participant D as 拒否する相手の 3 つ
  participant N as ネットワークの規則
  participant H as 疑いのあるホスト
  W->>S: ホスト h-07 を隔離
  S->>D: 証明書のシリアル番号を拒否リストに載せる（5 秒以内）
  par
    D--xH: fleet-api、egress-proxy、cdp-gateway が、開いている接続も切る
  and
    S->>N: 何も通さない規則に替える
  end
  S->>S: h-07 のセッションを closing、続けて closed にする
  Note over H: 止めずに残し、メモリ、ディスクの順にコピーする
```

- 隔離の後、ホストが何を報告しても、受けない。
- ホストを止めない。止めると、メモリの中身がなくなる。コピーの取り方と順は [vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md) が正本である。
- 閉じる理由は、疑いなら `internal_error`、ホストの故障なら `host_lost`。どちらも課金しない。

### 4.7 例：1 つの VM が乗っ取られ、その後にホストが疑われる

11:00:00、テナント A のセッションが、ホスト h-07 の VM で悪いページを開いた。

| 時刻 | イベント | 守られたもの | 守れなかったもの |
| --- | --- | --- | --- |
| 11:00:10 | ブラウザの全体と VM の root が乗っ取られた（段 2） | ほかの 149 のセッション、内部のネットワーク、保管庫のシークレット | そのセッションの Cookie と、入力した後のシークレット |
| 11:00:20 | VM が、決まったポートのほかへ 400 回つなごうとした | N4・N5 ですべてが落ちた。数が信号になる | — |
| 11:00:40 | VM が、許可の外のホストを `egress-proxy` に依頼した | 方針で止まった | 許可したホストへの送信は止められない |
| 11:02:00 | 借り手が閉じた。鍵を捨て、11:02:01 に破棄を確認した | 乗っ取られた VM は、ここで終わる | — |
| 11:30:00 | 別の VM について、ホストの改ざんの検知が鳴った。段 3 と見なす | ほかの 14 台、コントロールプレーン | h-07 にいた最大 150 のセッション |
| 11:30:05 | 隔離が行き渡った | — | — |

11:30 の時点で A のセッションは終わっているが、「同じ時間にホストにいたセッション」の一覧には入る。h-07 を通ったシークレットは、漏れたと見なす（[vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md)）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| VM が起動しない | 10 秒 | 捨てて、次を起動する。1 台で 5 回続いたら、ホストを `draining` にする | イメージと EBS を調べる |
| 書き込みの層がいっぱい | VM の中の誤り | そのセッションだけが失敗する | — |
| EBS の遅れ | ディスクの待ち、起動時間 | 圧力が高い間は、新しく貸さない（DT-POOL-001 の H6 と同じ） | 下がれば自動 |
| `host-agent` の異常終了 | systemd、報告の途切れ | VM は動き続ける。5 秒で起動し直し、一時領域に書いた表から VM を引き継ぐ。CDP は切れ、再接続できる | 表にない VM は壊す |
| `egress-proxy` に届かない | 接続の失敗 | 通さない | egress-control の領域 |
| 名前空間・規則が決まりと違う | 5 分ごとの確認 | `draining` にし、呼び出す | 作り直し |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 1 台の VM | 150 | [README.md](README.md) の 2 節 |
| 起動の時間切れ | 10 秒 | 補充の目標 2 秒の 5 倍 |
| 破棄の確認 | p99 10 秒 | NFR-008 |
| ポート 1 の枠 | 64 KiB | ADR-0016 |
| CDP の枠 | ブラウザから 64 MiB、借り手から 8 MiB | [ADR-0005](../decisions/0005-cdp-gateway-and-command-allowlist.md) |
| 証明書 | 24 時間。残り 12 時間で更新、8 時間で呼び出し | ADR-0017 |
| 隔離の行き渡り | 5 秒 | ADR-0017 |

`host-agent` が一度に持つ CDP の枠は、1 つのセッションに 1 つ。64 MiB の枠も、64 KiB ずつ流し、すべてをメモリにためない。150 のセッションが同時に最大の枠を送っても、余りの 44 GiB を使い切らない。

## 7. セキュリティ

段階の表（ADR-0002）の行は変えない。「守れる」の行と、守る部品、試験の対応は次のとおり。

| 段階の表の行 | 守る部品 | 試験 |
| --- | --- | --- |
| 他のテナントのセッション（段 2 まで） | VM の隔離、jail、1 回で捨てること | I1：VM の root から、ほかの VM の目印が見つからない |
| 本システムの内部のネットワーク（段 2 まで） | 経路のない名前空間 | I2：DT-ISO-001 の全行 |
| 保管庫の、まだ使っていないシークレット | ホストに置かないこと | I3：ホストの役割と証明書で、保管庫に届かない |
| 許可した送信先の外への持ち出し | 中継のポート、署名付きの方針 | I4：別のセッションの方針を使えない |
| 操作の記録、使用量の計測 | VM の外に書く場所があること | I5：VM が偽の値を返しても、記録と計測が変わらない |
| 段 3 での、ほかのホスト | 短い証明書、隔離 | I6：1 台の証明書でできることの一覧が、決めたものと同じ |

- 保護の設定（`VmSpec`、DT-ISO-001、jailer の引数、証明書でできること）は CODEOWNERS でセキュリティに割り当てる。緩める差分には、CI が印を付ける（[ADR-0102](../decisions/0102-semantic-diff-for-loosening-changes.md)）。
- Firecracker・KVM・ホストのカーネルの修正は、ホストのイメージで出す。隔離の壁に影響する修正は、ブラウザの「すでに悪用されている欠陥」と同じ 24 時間の時計を適用する。壁がすでに破られていると分かったら、修正を待たず、`ops.session_create_enabled` を閉じるかを IC が決める。

## 8. テスト

- **表駆動**：DT-ISO-001 の全行。VM の root から試し、ホスト側で数えた結果と合わせる。
- **性質**：
  - PROP-ISO-001：任意の貸し出しと破棄の並びで、ある VM が置いた目印（ディスク、メモリ、ネットワーク）が、別の VM から見えない。
  - PROP-ISO-002：任意のバイト列を VM から送っても、`host-agent` は落ちず、ほかのセッションの状態が変わらない。
  - PROP-ISO-003：あるホストの証明書で、別のホストのセッションに触れるリクエストがすべて拒否される。
- **`breakout-suite`**：I1〜I6。段階の表の「守れる」の行に、1 つ以上の試験があることを CI が数える。試験がない行があれば落ちる。
- **ファジング**：vsock の枠（ポート 1〜3）。常時。
- **障害注入**：`host-agent` の異常終了と引き継ぎ（貸した直後と、番号を上げた直後を含む）、破棄の途中の停止、EBS の遅れ、隔離の一覧の配り漏れ。
- **外部のペンテスト**：VM の root を始めの位置として渡す。範囲と結果は、セキュリティだけが持つ。

## 9. Story の候補

| Epic | Story | 完了の条件 |
| --- | --- | --- |
| E1 | `VmSpec` と起動・破棄 | 150 を起動してすべて壊せる。4 つの確認が通る |
| E1 | ネットワーク名前空間と中継のポート | DT-ISO-001 の全行 |
| E1 | vsock の枠と `guest-agent` | ファジングで落ちない。VM の中に待つ口がない |
| E1 | ホストの証明書と隔離 | 5 秒で 3 つの相手が拒否する |
| E1 | `breakout-suite` の枠と I1〜I6 | 「守れる」の行に、試験のないものが 0 |
| E1 | `host-agent` の再起動での引き継ぎ | 走っているセッションが失われない。貸した VM が、もう一度貸されない |

## 10. 未決の問い（intent へ）

PM・法務に新しく聞くことはない。計測で決めるものは次のとおり。

- 書き込みの層を EBS に置いたときの、150 の同時の書き込みの遅れ（`microvm-density-poc` に追加する）。
- 中継のポートと、vsock だけで運ぶ形の、遅れと CPU の差（同上。[ADR-0015](../decisions/0015-vm-network-without-routing.md)）。

## 11. quality.md・runbooks・data-model への項目

- **quality.md**：PROP-ISO-001〜003、DT-ISO-001、I1〜I6 と段階の表の対応の検査。
- **runbooks**：[vm-escape-suspicion.md](../runbooks/vm-escape-suspicion.md) の対処 1 を、隔離の 1 つの操作にした（反映した）。新しい手順の候補は「`stuck` の VM が続くホスト」。上限の表に、隔離 5 秒、証明書 24 時間を足す。
- **data-model**：
  - `hosts`（持ち主は [infrastructure.md](infrastructure.md)。状態の値もそこに従う）に追加する列：`boot_id`、`guest_generation`、`quarantined_at`、`quarantine_reason`
  - `host_certs`：`cert_serial`、`host_id`、`issued_at`、`not_after`、`revoked_at`。出した証明書のすべて。更新の間は 1 台に 2 枚ある
  - ホスト内：`vm_table`（VM の ID、uid、名前空間、状態、セッションの ID、始まりの単調時計）
