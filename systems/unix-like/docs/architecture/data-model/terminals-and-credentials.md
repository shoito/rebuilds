# Data model: 端末と資格情報

端末の物（`Tty`）、カーネルの構成の `termios`、`winsize`、プロセスの資格情報（uid・gid）を書く。プロセスグループとセッションは [processes-and-signals.md](processes-and-signals.md) の 2.10・2.11 節、規約は [data-model.md](../data-model.md) の 3 節。

- 振る舞いの正本は [terminals-and-shell.md](../terminals-and-shell.md) の 4 節と [security.md](../security.md) の 4.4 節。決定は [ADR-0090](../../decisions/0090-single-console-tty-and-no-pty-in-s1.md)、[ADR-0091](../../decisions/0091-line-discipline-in-interrupt-context.md)、[ADR-0122](../../decisions/0122-s1-credentials-and-file-permissions.md)、[ADR-0052](../../decisions/0052-abi-struct-layout-golden-table.md)（受け渡しの構造体の構造）。
- どれもカーネルのメモリ内の表で、永続しない。

## 1. ER 図

```mermaid
erDiagram
    tty ||--|| termios : "settings"
    tty ||--|| winsize : "size"
    tty }o--o| session : "controlling session (nullable)"
    tty }o--o| process_group : "foreground (nullable)"
    session ||--o{ process_group : "groups"
    process_group ||--|{ process : "members"
    process ||--|| credentials : "cred"
    tty ||--|| console_port : "virtio console port 0"

    tty {
        u32 id PK
        i32 fg_pgrp FK
        i32 sid FK
        u16 in_len
        u16 out_len
    }
    termios {
        u32 c_iflag
        u32 c_oflag
        u32 c_cflag
        u32 c_lflag
        u8_array c_cc
    }
    winsize {
        u16 ws_row
        u16 ws_col
    }
    credentials {
        u32 ruid
        u32 euid
        u32 suid
        u32 rgid
        u32 egid
        u32 sgid
    }
    session {
        i32 sid PK
    }
    process_group {
        i32 pgid PK
    }
    process {
        i32 pid PK
    }
    console_port {
        text name "hvc0"
    }
```

## 2. 表

### 2.1 `Tty`

端末の物。S1 は `/dev/console`（virtio のコンソールのポート 0）の 1 つ。`tty` のスピンロック（順位 210。シグナルを送る間に持つので `signal` より小さい）で守る。入力の割り込み処理の中でも取る（ADR-0091）。定義元：[terminals-and-shell.md](../terminals-and-shell.md) の 4.1・4.5・4.6・6 節。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `termios` | `Termios`（2.2 節） | 適用する設定 |
| `winsize` | `Winsize`（2.3 節） | 既定 80 桁 × 24 行 |
| `fg_pgrp` | `Option<i32>` | 前面のプロセスグループ |
| `session` | `Option<i32>` | 制御するセッション |
| `input` | 4096 バイトの環 | 入力のバッファ。カノニカルの 1 行は 4095 バイト + 行を終える文字。割り込みの中で割り当てない |
| `output` | 4096 バイトの環 | 出力のバッファ。満ちたら書き手は眠り、送信の完了の割り込みが起こす |
| `read_chan`、`write_chan` | 待機チャネル | 読み手と書き手 |

- `MAX_CANON`・`MAX_INPUT` は 4096（未検証）。
- `write` はユーザーのバッファを、ロックを持たずにカーネルの 256 バイトの区画にコピーしてから、ロックの中で出力のバッファへ移す。

### 2.2 `Termios`（カーネルの構成）

`TCGETS`・`TCSETS*` で受け渡す、カーネルの構成の `termios`。`<termios.h>` の形とは違い、musl が変換する（未検証）。大きさと各項目の位置、`c_cc` の数と添え字は ADR-0052 の正解の表で決め、`abi` の crate に置く（ここでは項目と既定値だけ）。定義元：[terminals-and-shell.md](../terminals-and-shell.md) の 4.2 節、[syscalls-and-abi.md](../syscalls-and-abi.md) の 4.5 節。

| 項目 | 型 | S1 の既定（適用するもの） |
| --- | --- | --- |
| `c_iflag` | `u32` | `ICRNL`。`INLCR`・`IGNCR` は既定なし。`IXON` は適用しない |
| `c_oflag` | `u32` | `OPOST`・`ONLCR` |
| `c_cflag` | `u32` | 保存だけ（速さのビットを含む） |
| `c_lflag` | `u32` | `ICANON`・`ECHO`・`ECHOE`・`ECHOK`・`ECHOCTL`・`ISIG`・`IEXTEN`。`ECHONL`・`NOFLSH`・`TOSTOP` は既定なし |
| `c_line` | `u8` | 保存だけ（カーネルの構成にあるとされる項目。正解の表で確認する） |
| `c_cc` | `[u8; NCCS]` | `VINTR` 0x03、`VQUIT` 0x1c、`VERASE` 0x7f、`VKILL` 0x15、`VEOF` 0x04、`VSUSP` 0x1a、`VWERASE` 0x17、`VLNEXT` 0x16、`VEOL` 0、`VMIN` 1、`VTIME` 0。値 0 で無効 |
| `c_ispeed`、`c_ospeed` | `u32` | 保存だけ（カーネルの構成にあるかは正解の表で確認する） |

既定値は Linux の既定と同じにする（未検証。差分テストで確認する）。適用しないビットも受け取って保存し、`TCGETS` で返す。

### 2.3 `Winsize`

`TIOCGWINSZ`・`TIOCSWINSZ` で受け渡す。`TIOCSWINSZ` で変えたら前面のグループに `SIGWINCH`。形は ADR-0052 の正解の表で決める。

| 項目 | 型 | 既定 |
| --- | --- | --- |
| `ws_row` | `u16` | 24 |
| `ws_col` | `u16` | 80 |
| `ws_xpixel`、`ws_ypixel` | `u16`×2 | 0 |

### 2.4 `Credentials`

プロセスの資格情報。`Process` の「まとまり」の項目（ADR-0007）。fork で引き継ぎ、`execve` で保存の uid・gid を実効の値にする。定義元：[security.md](../security.md) の 4.4 節、ADR-0122。

| 項目 | 型 | 意味 |
| --- | --- | --- |
| `ruid`、`euid`、`suid` | `u32`×3 | 実・実効・保存の uid |
| `rgid`、`egid`、`sgid` | `u32`×3 | 実・実効・保存の gid |

- 持たないもの（S2）：補助のグループ（`getgroups` は 0 個）、`fsuid`（実効の uid を使う）、ケイパビリティ（特権は `euid` = 0）。
- 権限判定は DT-SEC-001（ファイル）、DT-SEC-002（`kill`）、DT-SEC-003（`chmod`・`chown`・`setuid`・`setgid`）の表で、この 6 つと inode の `uid`・`gid`・`mode` だけを見る（PROP-SEC-003・004）。
- init とシェルは 0、0 で動く。補助の情報の `AT_UID`・`AT_EUID`・`AT_GID`・`AT_EGID` はこの値から入れる。
