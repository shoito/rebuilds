# Networking: UNIX 系 OS

S2 で足すネットワークの設計の骨組み。virtio-net のドライバの上に、Ethernet・ARP・IPv4・ICMP・UDP・TCP と、ソケットの API を置く。S1 には含めない（[intent.md](../intent.md)、[roadmap.md](../roadmap.md) の E13）。S1 の判定（E14）の後に詳しく決めるので、この文書は範囲、構成、決める必要のあることの選択肢と推奨にとどめる。全体像は [README.md](README.md) にある。

前提となる決定は次のとおり。

- 装置は PCI の上の virtio に限る。virtio-net は S2 で足す（[ADR-0003](../decisions/0003-device-model-virtio-over-pci.md)）
- ランチャーは S2 でネットワーク（NAT）を追加する（[ADR-0012](../decisions/0012-host-launcher-on-virtualization-framework.md)）
- ソケットの番号と構造体の構造（`sockaddr_in` など）は Linux の AArch64 の ABI に合わせる。`epoll` は S2 以降で検討（[ADR-0005](../decisions/0005-linux-aarch64-syscall-abi-subset.md)）
- 割り込み処理の中で眠らない。ロックの順序は `lock_order` の表で決める（[ADR-0009](../decisions/0009-locking-rules-and-lock-order.md)）

この文書で決めたことは次の ADR にある。どちらも S2 の開始のときに判断する。

| ADR | 決定 |
| --- | --- |
| [0110](../decisions/0110-network-stack-placement-and-threading.md) | ネットワークの層はカーネルの中に自前で作り、プロトコルの処理は入出力を持たない crate（ホストで試験する）に置く。受けた枠の処理は、割り込みでなく 1 本のカーネルの実行の流れ（ネットワークのタスク）で行う |
| [0111](../decisions/0111-tcp-scope-and-timers.md) | TCP は RFC 9293 の 11 の状態と、RFC 6298 の再送の時間（初め 1 秒、下限 1 秒、上限 60 秒）を持つ。選択的確認応答・ウィンドウスケール・タイムスタンプは最初は持たない。MSS は 1460、TIME-WAIT は 2 × MSL を 60 秒に縮める |

## 1. 範囲

- 扱う：
  - virtio-net のドライバの使い方（機能の交渉、受信と送信の仮想キュー）。ドライバの共通の部分は devices-and-drivers の領域
  - Ethernet、ARP（表と期限）、IPv4（送信と受信、断片の扱い）、ICMP（エコー）
  - UDP、TCP
  - ソケットの API（`socket`・`bind`・`listen`・`accept4`・`connect`・`sendto`・`recvfrom`・`shutdown`・`getsockname`・`setsockopt` の一部）と、`poll`・`ppoll` での待ち
  - ループバック（`127.0.0.1`）
  - アドレスの設定（DHCP か固定か）
- 扱わない：
  - virtio の共通の部分と割り込みの割り当て（[devices-and-drivers.md](devices-and-drivers.md)）
  - IPv6、経路の表の複数の項目、パケットのふるい（ファイアウォール）、名前解決（DNS のクライアントは musl の側）。S3 以降か扱わない
  - ネットワークの脅威モデル（[security.md](security.md)）
  - ランチャーの NAT の設定（ADR-0012、[delivery.md](delivery.md)）

## 2. 要件

S2 の要件の候補。数値は S2 の開始のときに capacity の領域と決める。

| 要件 | 目標の候補 |
| --- | --- |
| REQ-NET-001 POSIX のソケット | [quality.md](../quality.md) の 2.2.3 の「ソケット」のまとまり（S2）の適合性テストに合格 |
| REQ-NET-002 Linux との差分 | ループバックの上の UDP と TCP の差分テストで、説明のない差 0 |
| REQ-NET-003 外への接続 | ランチャーの NAT と QEMU のユーザーモードのネットワークで、ホストの外の TCP の相手に接続できる |
| REQ-NET-004 壊れた枠でパニックしない | どんな枠を受けても、パニックせずに捨てる |
| REQ-NET-005 割り込みで眠らない | 受けた枠の処理を割り込みの中で行わない |
| REQ-NET-006 速さ | ループバックの TCP で 100 MB/s 以上（候補） |

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| TCP の規格 | RFC 9293（2022 年 8 月）。RFC 793 を廃する。状態は 11（LISTEN、SYN-SENT、SYN-RECEIVED、ESTABLISHED、FIN-WAIT-1、FIN-WAIT-2、CLOSE-WAIT、CLOSING、LAST-ACK、TIME-WAIT、CLOSED）。MSL は 2 分。MSS の選択肢がなければ IPv4 で 536 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html)（2026-12-19） |
| 再送の時間 | 初めは 1 秒。計算した値が 1 秒より小さければ 1 秒に切り上げる。上限を置くなら 60 秒以上 | [RFC 6298](https://www.rfc-editor.org/rfc/rfc6298.html)（2026-12-19） |
| `connect` | `ECONNREFUSED`・`ETIMEDOUT`・`EISCONN`・`EADDRINUSE`。`O_NONBLOCK` なら `EINPROGRESS` を返して裏で接続し、終われば `poll` で書ける。終わる前の 2 回目は `EALREADY`。失敗した後のソケットの状態は決めない | [POSIX connect](https://pubs.opengroup.org/onlinepubs/9799919799/functions/connect.html)（2026-12-19） |
| virtio-net | 装置の番号 1。`VIRTIO_NET_F_CSUM` はビット 0、`VIRTIO_NET_F_MAC` はビット 5、`VIRTIO_NET_F_MRG_RXBUF` はビット 15。受信の仮想キューは 0、送信は 1。枠の前に `virtio_net_hdr`（`flags`・`gso_type`・`hdr_len`・`gso_size`・`csum_start`・`csum_offset`・`num_buffers`）を付ける | [virtio 1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/csd01/virtio-v1.2-csd01.html) の 5.1（2026-12-19） |
| smoltcp | `no_std` で使える Rust の TCP/IP の層。ARP、IPv4、TCP、UDP、ICMP、DHCP のクライアントを持つ。0BSD のライセンス | [smoltcp](https://github.com/smoltcp-rs/smoltcp)（2026-12-19） |
| Virtualization.framework の NAT | `VZNATNetworkDeviceAttachment` は NAT でホストの接続を共有する。ゲストに DHCP でアドレスを配るかは未検証 | [Apple](https://developer.apple.com/documentation/virtualization/vznatnetworkdeviceattachment)（2026-12-19。ページの本文は読めなかった） |
| QEMU のユーザーモードのネットワーク | ゲストのアドレス、DHCP、ICMP の扱いは未検証（文書のページが自動の取得を拒否した） | — |

## 4. 構成

### 4.1 層と実行の流れ

受けた枠は、割り込み処理では仮想キューの印を見てネットワークのタスクを起こすだけにする。プロトコルの処理はタスクの中で行い、ソケットの待機側を起こす（ADR-0110）。

```mermaid
sequenceDiagram
  participant D as virtio-net
  participant I as 割り込み処理
  participant W as ネットワークのタスク（カーネルの実行の流れ）
  participant S as ソケット
  participant P as プロセス
  D->>I: 受信の仮想キューに枠が入った
  I->>W: タスクを起こす（眠らない）
  W->>W: Ethernet、ARP、IPv4、TCP の crate に枠を渡す
  W->>S: 受信のバッファにデータを入れる
  S->>P: recv の待機側を起こす
  P->>S: send
  S->>W: 送信のリクエスト
  W->>D: 送信の仮想キューに枠を置く
```

- プロトコルの処理（ARP の表、IPv4、TCP のステートマシン）は、入出力と時計を引数で受ける crate に置き、ホストでプロパティベーステストと決定的な模擬のネットワークの試験を動かす（ADR-0001 の考え方）。
- 時間（再送、遅れた確認、TIME-WAIT）は、タスクがカーネルのタイマーで進める。crate は「現在の時刻」を引数で受け、次に起きる時刻を返す。

### 4.2 TCP のステートマシン

RFC 9293 の 11 の状態を、決定表 DT-NET-001 として S2 の spec で書く。図は要約である。

```mermaid
stateDiagram-v2
  [*] --> CLOSED
  CLOSED --> LISTEN: listen
  CLOSED --> SYN_SENT: connect（SYN を送る）
  LISTEN --> SYN_RECEIVED: SYN を受ける（SYN と ACK を送る）
  SYN_SENT --> ESTABLISHED: SYN と ACK を受ける（ACK を送る）
  SYN_RECEIVED --> ESTABLISHED: ACK を受ける
  ESTABLISHED --> FIN_WAIT_1: close（FIN を送る）
  ESTABLISHED --> CLOSE_WAIT: FIN を受ける
  FIN_WAIT_1 --> FIN_WAIT_2: FIN の ACK を受ける
  FIN_WAIT_1 --> CLOSING: FIN を受ける
  FIN_WAIT_2 --> TIME_WAIT: FIN を受ける
  CLOSING --> TIME_WAIT: FIN の ACK を受ける
  CLOSE_WAIT --> LAST_ACK: close（FIN を送る）
  LAST_ACK --> CLOSED: FIN の ACK を受ける
  TIME_WAIT --> CLOSED: 2 × MSL（本システムは 60 秒）
```

RST の受け取り、再送の回数上限、同時に開く場合の遷移は、決定表の行で書く。

### 4.3 アドレスの設定

| 選択肢 | 中身 | 推奨 |
| --- | --- | --- |
| (a) ユーザーランドの DHCP のクライアント | init のスクリプト（`/etc/rc`）が小さな Rust の `dhcpc` を動かし、アドレス・経路・DNS を設定する | ○。カーネルを小さく保ち、Linux でも同じツールを動かせる |
| (b) カーネルの中の DHCP のクライアント | 起動引数 `ip=dhcp` でカーネルが設定する | ネットワークから起動するときに必要だが、S2 の範囲外 |
| (c) 固定の設定 | 起動引数か `/etc` のファイルで固定のアドレス | (a) の失敗のときの退路として持つ |

DHCP を使えるかは、Virtualization.framework の NAT と QEMU のユーザーモードのネットワークで、S2 の最初に確認する（3 節の未検証）。

## 5. 例：ループバックの上の TCP の接続

S2 の spec で数字を確認する見込みの 1 件。

| 時刻 | イベント | 状態 |
| --- | --- | --- |
| 0 ms | サーバーが `127.0.0.1:8080` に `bind`・`listen` | LISTEN |
| 0.01 ms | クライアントが `connect`。SYN（シーケンス番号は乱数。MSS 65495 の候補。ループバックの MTU を 65536 にしたとき） | SYN-SENT |
| 0.02 ms | タスクが SYN を受け、SYN と ACK を返す | SYN-RECEIVED |
| 0.03 ms | ACK。`accept4` が戻る | ESTABLISHED |
| — | 1 MiB を送る。受信のバッファ 256 KiB、送信のバッファ 256 KiB（候補） | ESTABLISHED |
| 1 s 後 | 枠が 1 つ失われた想定（障害注入）：再送の時間 1 秒で再送 | — |
| 終わり | クライアントが `close`：FIN-WAIT-1 → FIN-WAIT-2 → TIME-WAIT、60 秒で CLOSED | TIME-WAIT |

## 6. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 壊れた枠（長さ、チェックサム） | 各層の検査 | 捨てて数える | — |
| 受信のバッファが一杯 | ソケットのバッファ | TCP はウィンドウを 0 に、UDP は捨てて数える | 読み手が読む |
| ARP が答えない | 3 回、1 秒ごとに問う | 送信を捨て、`EHOSTUNREACH` | 次の送信で問い直す |
| 相手が答えない（TCP） | 再送の回数上限（候補 8 回） | `ETIMEDOUT` | — |
| タスクが止まる | タスクの監視（observability の領域） | パニックの記録 | [runbooks の kernel-panic-triage](../runbooks/kernel-panic-triage.md) |

## 7. 上限

S2 の開始のときに決める候補：ソケットの数は全体で 4096、TCP の受信と送信のバッファは各 256 KiB、`listen` の待ちの列は 128、ARP の表は 256 項目で 60 秒の期限。

## 8. セキュリティ

- 受けた枠は信用しない入力である。長さと範囲の検査は crate の中で行い、ホストのファジングで確認する（PROP-NET-002）。
- TCP の最初のシーケンス番号は、virtio-rng でシードをまいた乱数から作る（RFC 9293 が求める推測の難しさ。方式の選択は S2 の spec で）。
- 1024 より小さいポートへの `bind` を root に限るかは、S2 の複数の利用者と合わせて [security.md](security.md) で決める。

## 9. テスト

| ID | 内容 |
| --- | --- |
| PROP-NET-001 | TCP の crate は DT-NET-001 にない遷移をしない（ホストのプロパティベーステスト） |
| PROP-NET-002 | どんな枠を受けても、crate はパニックしない（ホストのファジング） |
| PROP-NET-003 | 決定的な模擬のネットワーク（失う、順を入れ替える、重ねる）の上で、送ったバイト列が、受けた側で同じ順・同じ中身で現れる |
| DT-NET-001 | TCP の状態とイベントの決定表（S2 の spec） |

- 模擬のネットワークの試験は、Linear の決定的なシミュレーター（[ADR-0010](../../../linear/docs/decisions/0010-deterministic-sync-simulator.md)）の考え方を引き継ぐ。
- 差分テストは、ループバックの上で同じ ELF を Linux と本システムで動かす（[conformance-and-testing.md](conformance-and-testing.md) の 6 節）。

## 10. Story の候補

| Story | 中身 | 要件 |
| --- | --- | --- |
| E13-S1 | virtio-net のドライバ（機能の交渉は `VIRTIO_NET_F_MAC` だけ。チェックサムの肩代わりは使わない）、ループバック | REQ-NET-004・005 |
| E13-S2 | Ethernet、ARP、IPv4、ICMP のエコー、アドレスの設定（`dhcpc`） | REQ-NET-003、PROP-NET-002 |
| E13-S3 | UDP とソケットの API、`poll` | REQ-NET-001・002 |
| E13-S4 | TCP の crate（DT-NET-001、模擬のネットワーク）とカーネルへの接続 | REQ-NET-001・002・006、PROP-NET-001・003 |

## 11. 未解決の問い

| 問い | 選択肢 | 推奨 | 決める人 |
| --- | --- | --- | --- |
| ネットワークの層を自前で作るか、smoltcp を使うか。ネットワークが [リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md) の「題材の核」に入るか（AGENTS.md のコアの一覧にはない） | (a) 自前、(b) smoltcp（0BSD）、(c) ARP・IPv4・UDP は自前、TCP だけ smoltcp | (a) に決めた（P6。2026-12-23 に PM が決定）。学ぶ価値と、差分テストで Linux と比べるときの説明のしやすさのため。S2 の予定が詰まれば (b)。その前に、題材の核に入るかを Dev が決める | Dev |
| IPv4 の断片の組み立て | (a) 受けた断片を捨てる、(b) 組み立てる | (a) から始める。送信は断片にしない（DF を立てる） | Dev |
| `epoll` | S2 に入れるか | `poll`・`ppoll` だけで始める | PM |
| TIME-WAIT の長さ | RFC 9293 の 2 × MSL = 4 分、本システムは 60 秒 | 60 秒（Linux の値に近いとされる。未検証） | Dev |

## 12. quality.md・runbooks・data-model への項目

- **quality.md**：2.2.1 に networking の行（「壊れた枠、TCP の決定表、模擬のネットワーク」）を S2 として足す。2.2.2 に PROP-NET-001〜003 と DT-NET-001 を S2 として足す。
- **runbooks**：S2 で、ネットワークがつながらないときの確認方法（ランチャーの NAT、DHCP、ARP の表）を追加する。
- **data-model**：S2 で、ソケットの表と TCP の接続の項目を書く。
- **README.md の 1.4 節**：TIME-WAIT を 60 秒にする行を、S2 で足す候補。
