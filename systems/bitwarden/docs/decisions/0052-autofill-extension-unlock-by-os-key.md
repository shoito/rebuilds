---
status: proposed
date: 2026-12-23
---

# ADR-0052: 自動入力の拡張は OS の鍵の保管で解錠し、拡張の中で Argon2id を動かさない

## Context

iOS の自動入力の拡張は、呼ばれるたびに解錠し直す（[ADR-0010](0010-unlocked-state-and-lock.md)）。マスターパスワードで開くには、拡張の中で Argon2id の 64 MiB を動かすことになる。

- 拡張のメモリ上限は本体より小さく、値は公表されていない（[ADR-0051](0051-mobile-local-store-and-fill-index.md)）。
- 本家のヘルプは、メモリが 64 MB を超える設定では iOS の自動入力のたびに警告が出るとし、避け方の 1 つに生体での解錠を挙げる（[Autofill from iOS App](https://bitwarden.com/help/auto-fill-ios/)、2026-12-23 に確認）。
- 動かないから値を下げる、は選べない（[ADR-0003](0003-login-with-opaque-and-kdf.md)）。

## Options

1. **拡張は、OS の鍵の保管にある鍵だけで開く。マスターパスワードは本体のアプリでだけ受ける**
2. 拡張でもマスターパスワードを受け、Argon2id を動かす
3. 本体が解錠中のときだけ、鍵を共有メモリで渡す

## Decision

1 を採用する。Android の自動入力の画面も同じ形にそろえる。

- 本体で最初に開いた時、端末ごとの乱数の鍵 `device_unlock_key` を作り、`account_key` をラップする。ラップ済みの鍵はローカル DB に置き、`device_unlock_key` は Keychain・Keystore に置く。
- iOS：本体と拡張で共有する Keychain の組に置く。この端末だけ、端末のパスコードがあるときだけ、現在の生体の登録に限る（[biometryCurrentSet](https://developer.apple.com/documentation/security/secaccesscontrolcreateflags/biometrycurrentset)）。
- Android：Keystore の鍵を、強い生体と使用のたびの認証に結ぶ。生体の登録が増えると無効になるのは既定の動きである（[Android Keystore](https://developer.android.com/privacy-and-security/keystore)、同日に確認）。
- **生体を使わない利用者**は、端末のパスコードでの解錠を選べる。パスコードを知る人は開けることを、選ぶ時に書く。既定にはしない。
- 端末のパスコードがない端末では、自動入力を使えない。
- 30 日ごとのマスターパスワード（ADR-0010）、生体の登録の変更、鍵の消失のときは、拡張は「アプリで開いてください」と出して終わる。マスターパスワードの欄を拡張に置かない。
- 開いた鍵は、その 1 回の処理が終わったら捨てる。
- 2 は、メモリの上限に安全がかかる。落ちた利用者は、弱い値を求める。3 は、解錠の状態が 2 つのプロセスに広がり、施錠の漏れを生む。

## Consequences

- 良くなること：KDF の値を、拡張の都合で下げる理由がなくなる。`kdf-device-poc` は、本体のアプリだけを見ればよい。自動入力の画面をまねてマスターパスワードを聞く手口に、「自動入力では聞かない」と説明できる。
- 引き受けるコスト：生体もパスコードも使わない利用者は、自動入力を使えない。30 日ごとに、アプリへ移る手間がある。

## Confirmation

- 実機：生体の追加、パスコードの削除、再起動の直後、30 日の経過で、拡張が開かない（DT-LOCK-002）。
- 依存関係の検査：自動入力の拡張の成果物に、Argon2id の呼び出しがない。
- メモリの検査：処理後、拡張のプロセスに目印の AK がない。
