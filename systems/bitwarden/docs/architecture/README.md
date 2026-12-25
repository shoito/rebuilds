# Architecture: Bitwarden

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節）。工程ごとの経緯は [design-log.md](design-log.md) に残す。品質戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材は、信用の置き方で 2 つに分かれる。**端末**は、鍵を作り、暗号化し、確認し、入力する。**サーバー**は、暗号文とラップした鍵を預かって配る。サーバーは、中身を読めないだけでなく、嘘をつくかもしれない相手として扱う（[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md)）。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部システムの関係。中身の部品は 1.2 節に描く。

```mermaid
flowchart TB
    person["個人の利用者<br/>PC とスマートフォン"]
    member["組織のメンバー"]
    admin["組織の管理者<br/>回復の管理者"]
    ops["本システムの運用者<br/>Ops・サポート（中身は読めない）"]
    sys["本システム<br/>クライアントと、暗号文を預かるサーバー"]
    site["ログイン先のサイトとアプリ"]
    store["配布元<br/>Chrome・Firefox・Safari の拡張、App Store、Google Play"]
    hibp["漏えいしたパスワードの一覧<br/>Pwned Passwords"]
    push["通知の配信<br/>APNs・FCM・メール"]
    pay["決済代行"]

    person --> sys
    member --> sys
    admin --> sys
    ops --> sys
    sys -->|"値の入力・パスキーの署名"| site
    store -->|"署名したクライアント"| person
    sys -->|"ハッシュの先頭 5 文字（端末から直接）"| hibp
    sys --> push
    sys --> pay
```

### 1.2 コンテナ

主要なコンテナと、その間の呼び出し。大阪の DR とネットワークの構成は [infrastructure.md](infrastructure.md) で描く。

```mermaid
flowchart TB
    subgraph device["利用者の端末（鍵と平文があるのはここだけ）"]
        web["web-client<br/>ブラウザの Web アプリ"]
        ext["browser-extension<br/>自動入力とパスキー"]
        mobile["mobile-apps<br/>iOS・Android と自動入力の拡張"]
        core["vault-core（Rust）<br/>鍵、暗号、同期の統合、オリジンの判定"]
    end

    subgraph prod["本番のアカウント（AWS 東京、DR は大阪）"]
        account["account-api<br/>登録、ログイン、端末、契約"]
        sync["sync-api・sync-stream<br/>暗号文とマニフェスト、変更の知らせ"]
        org["org-api<br/>名簿、ラップした鍵、回復の依頼"]
        worker["worker<br/>outbox、メール、push、監査ログのハッシュチェーン"]
        db["Aurora PostgreSQL<br/>暗号文、ラップした鍵、名簿、監査"]
    end

    keysvc["login-keyservice（別のアカウント）<br/>OPAQUE のシードとサーバーの鍵"]
    release["client-release（別のアカウント）<br/>署名、Web の配信、公開の記録"]
    journal["narrowing_journal（東京と大阪）<br/>権限を狭める操作のコピー"]
    keep["backup・log-archive（別のアカウント）<br/>消せないコピーと監査"]
    watch["watch（別のアカウント）<br/>合成監視、配布物の照合、チェーンの検証、<br/>同意した端末の件数の受け口"]

    web --> core
    ext --> core
    mobile --> core
    core --> account
    core --> sync
    core --> org
    account --> keysvc
    account --> db
    sync --> db
    org --> db
    account --> journal
    org --> journal
    db --> worker
    db --> keep
    worker --> keep
    release -->|"静的なファイル"| web
    watch --> release
```

`vault-core` は、別に動くプロセスではなく、3 つのクライアントに組み込む 1 つのライブラリである。図では省いたものが 2 つある。サーバーのイメージを作る `shared` のアカウント（[infrastructure.md](infrastructure.md) の 4 節と 7 節）と、保管庫の画面と別のホストに置く契約の画面（[billing-and-plans.md](billing-and-plans.md)）である。

| コンテナ | 責務 | 主な ADR |
| --- | --- | --- |
| `vault-core` | 鍵の導出とラップし、暗号文の形式、マニフェストの検証、競合の統合、オリジンの判定、取り込みと書き出し | [0001](../decisions/0001-platform-and-stack.md)、[0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| `web-client` | 保管庫の画面、組織の管理、契約 | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| `browser-extension` | 自動入力、パスキー、保存の提案 | [0008](../decisions/0008-autofill-and-passkey-origin.md)、[0010](../decisions/0010-unlocked-state-and-lock.md) |
| `mobile-apps` | OS の自動入力とパスキーの提供者、生体での再解錠 | [0008](../decisions/0008-autofill-and-passkey-origin.md)、[0010](../decisions/0010-unlocked-state-and-lock.md) |
| `account-api` | 登録、OPAQUE の中継、2 段階認証、セッション、ラップした `account_key` の受け渡し | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| `login-keyservice` | OPAQUE のサーバー側の計算。シードを外へ出さない | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| `sync-api`、`sync-stream` | 暗号文とマニフェストの受け渡し、連番、変更の通知。`sync-stream` は、同じコードで通知の接続だけを持つ | [0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| `org-api` | 署名付きの名簿、人ごとのラップ済みの鍵、回復の依頼と承認 | [0005](../decisions/0005-organization-sharing-and-key-verification.md)、[0006](../decisions/0006-recovery-without-operator-access.md) |
| `worker` | outbox からのメールと push、監査ログのハッシュチェーン、掃除 | [0012](../decisions/0012-organization-admin-and-audit.md) |
| `narrowing_journal` | 外す、無効にする、取り消す、登録を替えるのコピー。大阪への切り替えでやり直す | [0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md) |
| `backup`、`log-archive` | 14 日の消せないコピー。監査と運用者の操作記録 | [0080](../decisions/0080-short-backup-retention.md)、[0064](../decisions/0064-audit-event-shape-and-delivery-ranges.md) |
| `client-release` | ビルドの照合、2 人の署名、Web の配信、公開の追記の記録 | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| `watch` | 本番と別の権限での監視と照合。同意した端末の件数を受ける（[0083](../decisions/0083-client-telemetry-counts-to-watch.md)） | [0009](../decisions/0009-client-integrity-and-distribution.md)、[0012](../decisions/0012-organization-admin-and-audit.md) |

原則：

- **平文と鍵は端末の外に出ない。** サーバーに渡してよい項目は、許可リストで決める。
- **端末は、サーバーの応答を確認してから使う。** 確認に失敗したら、取り込まずにローカルの状態で動き続ける。
- **保護の強さをサーバーから変えられない。** KDF の値、方式の組、照合の規則は、クライアントに組み込む。
- **読む権限の境界は鍵で作る。** サーバーの権限検査は、2 枚目の防御として重ねる。
- **守れないことを書く。** 画面とヘルプの説明は、ADR-0002 の攻撃者の表と一致させる。
- **サーバーが止まっても、拡張とアプリのローカルの保管庫は読める。** 書き込みはローカルにため、戻ってから送る。Web のクライアントは暗号文をローカルに残さないので、止まっている間は使えない（[ADR-0048](../decisions/0048-web-client-containment.md)）。

### 1.3 主な流れ

新しい端末での最初の解錠。マスターパスワードは端末の外へ出ない。

```mermaid
sequenceDiagram
    autonumber
    participant U as 利用者
    participant C as クライアント（vault-core）
    participant A as account-api
    participant K as login-keyservice
    participant S as sync-api

    U->>C: メールアドレスとマスターパスワード
    C->>A: OPAQUE の 1 通目（目隠しした値）
    A->>K: シードを使う計算を依頼する
    K-->>A: 計算結果
    A-->>C: 2 通目と、KDF の構成の番号
    C->>C: 構成の番号を許可リストと照合し、Argon2id を計算する
    C->>A: 3 通目（パスワードを知っている証明）
    A-->>C: 2 段階認証を求める
    U->>C: 2 つ目の要素
    C->>A: 2 つ目の要素の証明
    A-->>C: セッションと、包んだ account_key
    C->>C: export_key から導いた鍵で account_key を開く
    C->>S: 暗号文とマニフェストを求める
    S-->>C: 暗号文とマニフェスト
    C->>C: マニフェストの認証と項目のハッシュを確認し、復号する
```

オフラインの変更と、別の端末の変更がぶつかったとき。

```mermaid
sequenceDiagram
    autonumber
    participant P as スマートフォン（オフライン）
    participant S as sync-api
    participant L as PC

    P->>P: 項目 X のパスワードを直し、ローカルの列に暗号化して待たせる
    L->>S: 項目 X のメモを直した暗号文と、マニフェスト 41
    S-->>L: 受けた（連番を進める）
    P->>S: 項目 X の暗号文と、マニフェスト 40 に基づくマニフェスト
    S-->>P: 409（現在のマニフェストは 41）
    P->>S: 連番より後の変更を求める
    S-->>P: 項目 X の新しい暗号文と、マニフェスト 41
    P->>P: マニフェスト 41 がローカルの 40 につながることを確認する
    P->>P: 元・手元・サーバーの 3 つを比べ、両方の変更を取り込む
    P->>S: 統合した暗号文と、マニフェスト 42
    S-->>P: 受けた
    S-->>L: 変わったことだけを通知する
```

メンバーをコレクションに入れる。公開鍵のすり替えを指紋の照合で見つける。

```mermaid
sequenceDiagram
    autonumber
    participant A as 管理者の端末
    participant O as org-api
    participant M as 新しいメンバーの端末

    A->>O: 招待を作る
    O-->>M: 招待のメール
    M->>O: 招待を受ける操作と、自分の公開鍵
    O-->>A: メンバーの公開鍵
    A->>A: 指紋を計算して表示する
    Note over A,M: 電話や対面など、本システムの外で指紋を比べる
    A->>A: 指紋を固定し、名簿に署名する
    A->>O: 名簿と、メンバー宛てに包んだ collection_key（署名付き）
    O-->>M: 名簿と包み
    M->>M: 名簿の署名チェーンと、ラップ済みの鍵の署名を検証してから開く
```

### 1.4 本家の仕様（確認したこと）と、本家との違い

本家（Bitwarden）の公開文書から分かったこと。確認日は、特に書かないものは 2026-12-23。本家のソースは公開されているが、核に使わず、コピーしない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。この表は、文書に書かれた事実だけを使う。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 暗号の形式 | 2026-11 より前のアカウント（V1）は AES-256-CBC と HMAC。以後（V2）は XAES-GCM。組織のデータは AES-256-CBC と HMAC。V1 から V2 への自動の移行はまだない | [Security White Paper](https://bitwarden.com/help/bitwarden-security-white-paper/) |
| KDF | V1 は PBKDF2 の 600,000 回、V2 は Argon2id の 32 MiB・6 回。利用者が替えられる | [KDF algorithms](https://bitwarden.com/help/kdf-algorithms/)、白書 |
| ログイン | マスターキーから導いたハッシュを送り、サーバーで比べる | 白書 |
| 鍵の階層 | 利用者の鍵、項目ごとの鍵、組織の鍵。利用者の鍵は替えられ、組織の鍵と公開鍵ペアは替えられない | 白書 |
| 共有 | 組織の鍵をメンバーの RSA の公開鍵でラップする。指紋の語句を別の経路で比べられる | 白書、[Fingerprint phrase](https://bitwarden.com/help/fingerprint-phrase/) |
| 組織の回復 | Enterprise。利用者の鍵を組織の公開鍵でラップする | [Account recovery](https://bitwarden.com/help/account-recovery/) |
| 個人の回復 | 運用者は戻せない。別の端末、緊急時のアクセス、パスキーなどを案内する | [I forgot my master password](https://bitwarden.com/help/forgot-master-password/) |
| 自動入力 | ページを開いた時の入力は既定で切り。インラインのメニューを選べる。照合の既定はベースドメイン | [Autofill](https://bitwarden.com/help/auto-fill-browser/)、[URI match detection](https://bitwarden.com/help/uri-match-detection/) |
| パスキー | 拡張、iOS 17 以上、Android 14 以上など。1 項目に 1 つ。JSON の書き出しに含む | [Storing passkeys](https://bitwarden.com/help/storing-passkeys/) |
| パスキーでのログイン | 5 つまで。復号には PRF が必要 | [Log in with passkeys](https://bitwarden.com/help/login-with-passkeys/) |
| 施錠 | 時間と動作を選べる。「しない」は鍵を暗号化せずに端末に置く | [Vault timeout](https://bitwarden.com/help/vault-timeout/) |
| 監査 | Teams と Enterprise。60 種類以上、期限なし。端末からの記録は変えられうると明記 | [Event logs](https://bitwarden.com/help/event-logs/) |
| 価格 | 個人は無料と年 19.80 ドル、家族は年 47.88 ドル（6 人）、Teams は 1 人月 4 ドル、Enterprise は 6 ドル（年払い） | [Pricing](https://bitwarden.com/pricing/business/) |
| 外部の研究への対応 | ETH Zurich の研究の指摘 10 件のうち、7 件は対応済みか対応中、3 件は設計判断として受け入れると書く | [Bitwarden のブログ](https://bitwarden.com/blog/security-through-transparency-eth-zurich-audits-bitwarden-cryptography/) |
| 外部の評価 | SOC 2 Type II、ISO 27001。クライアントごとのソースの評価と侵入試験を毎年行い、報告書を公開する | [Compliance](https://bitwarden.com/compliance/) |
| 再現できるビルド、OPAQUE の採用 | 公式文書で見つけられなかった | **未検証** |

**本システムの設計は、外部の評価をまだ 1 つも受けていない。** 下の違いは設計の選び方の違いで、「本家より安全」という意味ではない。

本家との意図した違い：

| 違い | 本家 | 本システム | 理由 | ADR |
| --- | --- | --- | --- | --- |
| ログイン | 導いたハッシュを送る | OPAQUE | サーバーに推測の材料を渡さない | 0003 |
| 組織の鍵 | 組織に 1 つ。替えられない | コレクションごと・世代ごと | 脱退した人の後の中身を守り、担当の境界を鍵で作る | 0005 |
| 組織の回復 | 利用者の鍵を戻せる | 組織の項目だけ。個人の保管庫は対象外 | 管理者が個人の中身を開けない | 0006 |
| 個人の回復 | マスターパスワードが基本。ヒントがある | 回復コードを作る。ヒントを持たない | ヒントはサーバーに見える | 0006 |
| 自動入力の画面 | ページ内のメニューを選べる | S1 はページの外だけ | クリックの乗っ取り | 0008 |
| 照合の既定 | ベースドメイン | 1 回の操作はホストの一致、同じドメインは確認付き | サブドメインの乗っ取り | 0008 |
| 施錠の時間 | 「しない」を選べる | 上限がある | 平文の鍵を端末に置かない | 0010 |
| KDF の選択 | 利用者が選ぶ | 選べない。許可リストの中で本システムが上げる | 弱い値への引き下げを防ぐ | 0003 |
| 巻き戻しの検出 | 文書で確認できなかった（**未検証**） | 認証したマニフェストで見つける。初めての端末では見つけられない | サーバーによる巻き戻しと隠蔽 | 0007 |

領域の文書で追加した違い（出典は各文書の 3 節）：

| 違い | 本家 | 本システム | 理由 | ADR |
| --- | --- | --- | --- | --- |
| 端末の承認 | 指紋の語句を見比べる | QR コードで秘密を渡す。カメラのない組は対応しない | 見比べを飛ばせない形にする | 0021 |
| 新しい端末のメール確認 | 2 段階認証がない人に求める。外す設定がある | 外す設定を置かない（P17） | 使い回したパスワード 1 つで入られるのを防ぐ | 0022 |
| 回復コード | 2 段階の手段を外すもの | 中身も開く | 忘れた時に個人が自分で戻れる | 0034 |
| 作り直しの後の前の保管庫 | 本家の扱いは見ていない（**未検証**） | 封印して 90 日残す（P19） | 思い出した時に戻せる | 0035 |
| 組織への参加 | Enterprise は、参加用リンクと確認の自動化を選べる | どちらも持たない | 公開鍵の確認を飛ばさせない | 0031 |
| 管理者の範囲 | 全部の Shared folders（本システムのコレクション）を管理できる設定がある | 割り当てのないコレクションは開けない | 境界を鍵で作る | 0030 |
| 脱退した人の本人だけの保存先 | 管理者へ移る（My Items） | 2 人の承認で、名指しの 1 人へ渡す（P1） | 1 人の管理者だけで開けない | 0036 |
| オフライン | 読み出しだけ | 追加と編集もできる（Web を除く） | 電波のない場所で失わない | 0025 |
| 履歴 | 直近 5 件 | 10 件。競合で採用されなかった値は別に残す | 上書きで失わない | 0027 |
| 書き出しの禁止の方針 | 個人の項目にも効く | 組織の項目だけ（P20） | 個人の中身は本人のもの | 0063 |
| 平文の書き出し | JSON はパスキーを含む | パスキーを入れない（暗号化した書き出しには入る） | 秘密鍵を平文のファイルに残さない | 0060 |
| 同等のドメイン | 大手の組を既定で持つ | 登録した組だけ | 組の誤りで、別のサイトへ入れない | 0041 |
| 照合の種類 | 前方一致、正規表現も選べる | 持たない | 書き方の誤りで広く当たる | 0008 |
| URL の合わない項目 | 確認後に入れられる | 認めても入れない。URL を追加する画面へ案内する | 押し間違いを漏れにしない | 0038 |
| 1 項目のパスキー | 1 つ | 5 つまで | 同じサイトの別の鍵を 1 か所に置く | [passkeys.md](passkeys.md) の 6 節 |
| パスキーを使う時の本人確認 | 公式文書で見つけられなかった（**未検証**） | 毎回求める（P23） | 開いたままの PC で使われるのを防ぐ | 0008 |
| iOS のキーボードの候補 | 出る | 出さない（P24） | 利用者名の一覧を保管庫の外に置かない | 0051 |
| Android の入力 | ユーザー補助も使う | 使わない | 広い権限を求めない | 0053 |
| クリップボード | 既定 5 分で消す | 30 秒。消せない場面がある | 残る時間を短くする | 0010 |
| Web のローカルの保存 | 暗号化したデータを置く | 未送信の変更だけ | 共用の PC に残さない | 0048 |
| 古いクライアント | 一般には止めない | 古いものは読み出しだけ、悪いものはすべて拒否する | 悪い更新の広がりを止める | 0058 |
| バックアップ | 7 日。Azure の米国か EU | 14 日。東京と大阪 | 年末年始の休みを越える。最初の顧客が日本 | 0080 |
| 席 | 外しても減らない | 次の期間に自動で減る | 使わない席に支払わせない | 0067 |
| 組織の回復のプラン | Enterprise だけ | 有料プランに含め、分けて売らない（P11） | 保護に段階を付けない | 0067 |
| 支払いが止まった組織 | 7 日の猶予の後、所有者のほかは共有の項目を見られない | 読む、直す、退職者を外すは続けられる。増やすことだけ止める | 支払えない間も保護を止めない | 0069 |

## 2. 規模の段階と先送りの判断

数は、特に書かないものは**想定**で、右の列の計測で確認する。

| 項目 | S1（最初の顧客） | S2 | S3 | 確認方法 |
| --- | --- | --- | --- | --- |
| 個人のアカウント | 200,000 | 1,500,000 | 7,000,000 | 公開後の実績 |
| 組織／組織の利用者 | 2,000／50,000 | 20,000／500,000 | 100,000／3,000,000 | 同上 |
| 1 日に使う利用者 | 150,000 | 1,200,000 | 6,000,000 | 同上 |
| 1 人の項目の数（平均／上限） | 150／10,000 | 同じ | 同じ | 取り込みの件数 |
| 項目の総数 | 約 3,800 万 | 約 3 億 | 約 15 億 | 同上 |
| 1 項目の大きさ | 中身は 1 KiB の段階。送る・置く量は 1,317 バイト（暗号文 1,155、ラップ済みの鍵 162） | 同じ | 同じ | `manifest-poc` |
| 1 人の端末 | 2.5 | 2.5 | 3 | 端末の登録 |
| 同期のリクエスト（平均） | 58 件/s | 460 件/s | 2,300 件/s | `morning-unlock-poc` |
| 朝の解錠のピーク | 50 件/s | 400 件/s | 2,000 件/s | 同上 |
| 同期処理の目標 | 300 件/s | 2,400 件/s | 12,000 件/s | 負荷試験 |
| OPAQUE のログイン（ピーク／攻撃時の上限） | 20／500 件/s | 150／2,000 件/s | 800／8,000 件/s | `opaque-load-poc` |

計算の元（S1）：項目は 250,000 人 × 150 件に、2,000 組織 × 300 件の共有を足す。同期は、1 日 150,000 人が平均 33 回で約 500 万回、86,400 秒で割って 58 件/s。朝のピークは、1 日の利用者の 60%（90,000 人）が 1 時間に 2 台を解錠すると置き、180,000 回を 3,600 秒で割って 50 件/s。目標の 300 件/s は、災害の復旧後の取り直しと、朝のピークの 6 倍を見込む。

**KDF はサーバーの負荷にならない。** Argon2id は端末で動く。サーバーのログインの計算は、楕円曲線の計算が数回だけである。朝の解錠の多くはローカルの包みで開き、サーバーには差分同期だけが来る。

大きさの計算（S1）：項目だけで 3,810 万 × 1,317 バイト ＝ 約 50 GB。列、索引、マニフェスト、ヘッダー、90 日の監査を足すと約 125 GB になる（[capacity.md](capacity.md) の 7.1 節）。新しい端末の最初の同期は、150 項目で約 0.2 MB、上限の 10,000 項目で約 14 MB である。データモデルの後の見込みは約 150 GB である（[data-model.md](data-model.md) の 8 節）。

| 先送りすること | 始める条件 |
| --- | --- |
| 公開鍵の公開記録（key transparency） | S2、または IETF の仕様が RFC になったとき |
| 耐量子の鍵交換（`suite` 2） | HPKE の仕様が RFC になり、監査された実装が出たとき |
| OPRF の秘密を複数の事業者に分ける | S2。1 つの侵害で推測が始まる危険を費用と比べる |
| 保管庫の DB の分割 | 項目 5 億、または書き込み 3,000 件/s |
| オリジンを隠す漏えいの照合（OHTTP） | 相手側の対応が確認できたとき |
| 自分のサーバーで動かす形（セルフホスト）、開発者の秘密の管理、緊急時のアクセス、期限付きの送付、AI エージェントへの貸し出し | MVP の後の Epic（[roadmap.md](../roadmap.md)） |

### 2.1 費用モデル

S1 の月あたりの見積もり。単価の確認はまだなので、全体が**未検証**である。`cost-baseline-poc`（E1）で、AWS の見積もりのツールと 2 週間の実測から直す。

| 部分 | 月（USD） | 効くもの |
| --- | --- | --- |
| Aurora（書き込み 1、読み取り 1、約 125 GB） | 2,000 | 項目の数より、同期の回数 |
| Fargate（API 3 種類と worker。[capacity.md](capacity.md) の 36 タスクで収まるかは確認していない） | 900 | 変更の通知のための接続数 |
| `login-keyservice` のアカウント | 500 | 2 つの AZ に常に置く |
| CloudFront、WAF、ALB、NAT | 900 | ログインの攻撃 |
| バックアップ、大阪の DR、S3 | 1,000 | 保持の日数 |
| 監視と `watch` | 800 | 記録の量 |
| メールと push | 400 | 通知の数 |
| 合計 | **6,500**（1 アカウントあたり約 0.026） | |

入れていないもの：人件費、外部暗号のレビュー、ストアと決済の手数料、サポート。運用には最低 7 人が必要である（[ADR-0075](../decisions/0075-operator-access-and-split-of-secrets.md)、P26）。1 人あたりのインフラは小さく、**費用の中心は人とレビューとサポート**になる見込みである（想定）。

## 3. 非機能要件（NFR）

| ID | 要件 | 目標 | 確認方法 |
| --- | --- | --- | --- |
| NFR-001 | マスターパスワードから開くまで（KDF を含む） | 8 GB の PC で p95 1.0 秒、基準のスマートフォン（中位の Android、iPhone SE 第 3 世代相当）で p95 1.5 秒。計測で確認する目標 | `kdf-device-poc`、端末の計測 |
| NFR-002 | 変更が別の端末に届く | つながっている端末で p95 5 秒 | 合成監視 |
| NFR-003 | 差分同期の応答 | p99 300 ms（サーバー側） | 負荷試験 |
| NFR-004 | 可用性 | 同期とログイン 99.95%。止まっても、拡張とアプリではローカルの保管庫が読めて、変更は失われない。Web は、止まっている間は使えない（未送信の変更だけを残す） | SLO、停止の試験 |
| NFR-005 | パスワードの喪失 | 競合・同期・移行による喪失 0 件 | PROP-SYNC、本番の申告 |
| NFR-006 | サーバーが学ばないこと | 許可リストにない項目の平文が、API・DB・記録に 0 件 | PROP-KEY、スキーマの検査 |
| NFR-007 | 災害復旧 | RPO 5 分、RTO 1 時間。端末に残る新しい変更は再送する | 半年に 1 回の訓練 |
| NFR-008 | 権限を外した後の配布停止 | p95 1 分。鍵の世代の更新は、次にそのコレクションの `manage` の人が開いてから 5 分 | 結合テスト、監視 |
| NFR-009 | 重要な操作の通知（回復、端末の追加、ログイン手段の変更） | 100%。止める設定がない | 結合テスト |
| NFR-010 | 自動入力の成功 | 試験のサイト 200 で 95% 以上。誤ったオリジンへの入力は 0 件 | 通しのテスト、DT-FILL |
| NFR-011 | クライアントの完全性 | 配布物の 100% が公開の記録と一致し、違いを 10 分以内に知る | `watch` |
| NFR-012 | 暗号の誤り | 復号と検証の失敗を、**端末の中に**理由コードで 100% 記録し、既知でない原因を 0 件に保つ。サーバーに届くのは、同意した端末の件数だけ（[ADR-0083](../decisions/0083-client-telemetry-counts-to-watch.md)）なので、届かない失敗がある | 端末の記録の試験、同意した端末の件数、合成の利用者 |
| NFR-013 | 記録の中身 | パスワード、鍵、項目名、URL、ハッシュの先頭が 0 件 | 目印の値の検査 |
| NFR-014 | 使いやすさ | WCAG 2.2 AA。日本語。画面の読み上げで、入力・解錠・共有ができる | 自動検査と手の検査 |
| NFR-015 | データの場所 | 利用者のデータと監査は日本国内 | 構成の検査 |

## 4. 技術スタック

| 部分 | 選択 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 端末のコア | Rust、WebAssembly、ネイティブのバインディング | 1 つの実装で 4 つの端末 | 型とプロパティベーステストで、暗号の使い方の誤りを狭められる |
| 暗号 | AES-256-GCM、HKDF、Argon2id、OPAQUE、HPKE、Ed25519、COSE | 公開の標準。テストベクトルがある | 正解のベクトルと比べられる |
| 画面（Web、拡張） | TypeScript、React | 部品とテストツールがそろう | 例が多い |
| 画面（スマートフォン） | Swift・SwiftUI、Kotlin・Jetpack Compose | OS の自動入力と鍵の保管のエンドポイントが、OS の言語で出る | OS の文書の例をそのまま確認できる |
| API | TypeScript、Hono、Zod、OpenAPI | 共通の型 | 契約から、クライアントと検査を生成できる |
| ログインの鍵 | Rust、別の AWS アカウント、KMS | シードを扱うコードを小さくする | 触れる範囲が狭く、レビューしやすい |
| DB | Aurora PostgreSQL、行の権限（RLS） | トランザクションで暗号文とマニフェストを一緒に書く | 制約を DB に書ける |
| 通知 | Server-Sent Events（PC）、APNs・FCM | 中身のない通知だけを送る | 形が小さい |
| 基盤 | Fargate、CloudFront、SQS、S3、KMS、Terraform、AppConfig、OpenTelemetry | 共通の基盤 | ほかの題材の決定を使い回せる |
| 試験 | proptest、cargo-fuzz、fast-check、Playwright、`evil-server`、`site-sim` | 悪意のあるサーバーとサイトを再現する | 失敗の例がローカルで再現する |

ライブラリのバージョンは、開発リポジトリの依存関係の一覧で決める。

## 5. 主な決定

| 決定 | ADR |
| --- | --- |
| 暗号の処理は端末の Rust の 1 つのコアに閉じる。外部暗号のレビューを受け入れの条件にする | [0001](../decisions/0001-platform-and-stack.md) |
| 乱数の `account_key` を開く手段ごとにラップし、項目は書くたびに新しい鍵で暗号化する | [0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| ログインは OPAQUE、引き伸ばしは端末の Argon2id。弱い値へ下げさせない | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| COSE の形で文脈に結び、方式は番号の組で替える。古い形へ落とさない | [0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| コレクションごとの鍵を人ごとにラップし、公開鍵を指紋で確認する | [0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| 運用者は回復できない。組織の回復は組織の項目だけ | [0006](../decisions/0006-recovery-without-operator-access.md) |
| 項目ごとに同期し、認証したマニフェストで巻き戻しと欠落を検出する。採用されなかった値を残す | [0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| 自動入力とパスキーは、オリジンを確認し、利用者の操作でだけ動かす | [0008](../decisions/0008-autofill-and-passkey-origin.md) |
| 再現できるビルドと 2 人の署名。Web の残存リスクを明記する | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| 解錠の鍵はメモリだけ。生体は OS の鍵の保管 | [0010](../decisions/0010-unlocked-state-and-lock.md) |
| 漏えいの照合は、端末から直接にハッシュの先頭だけ | [0011](../decisions/0011-breached-password-check.md) |
| 監査は、サーバーが見た事実と端末の申告を分ける | [0012](../decisions/0012-organization-admin-and-audit.md) |
| 作るエージェントは暗号・回復・署名を決めない。使うエージェントに鍵を渡さない | [0013](../decisions/0013-agent-boundaries.md) |

ほかの題材から引き継ぐもの（ここでは設計し直さない）：

| 論点 | 参照先 | この題材で違うこと |
| --- | --- | --- |
| 2 段階認証、TOTP、回復コード | [Auth0 の ADR-0021](../../../auth0/docs/decisions/0021-authenticator-model-and-assurance-levels.md)、[ADR-0023](../../../auth0/docs/decisions/0023-otp-and-recovery-codes.md) | 通っても、ラップした鍵を渡すだけ。復号には別の鍵が必要 |
| パスキーの検証（サーバー側） | [Auth0 の ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md) | ログインには PRF を使う。預かるパスキーでは、こちらが認証器になる |
| 総当たりの制限 | [Auth0 の ADR-0024](../../../auth0/docs/decisions/0024-attack-protection-counters-and-enforcement.md) | 数えるのは OPAQUE の失敗 |
| 端末どうしの暗号と、サーバーを信じない範囲 | [Zoom の ADR-0004](../../../zoom/docs/decisions/0004-encryption-and-e2ee.md)、[ADR-0030](../../../zoom/docs/decisions/0030-security-code-and-e2ee-feature-limits.md) | 会議は終われば鍵を捨てる。ここでは何年も残す |
| Rust の 1 つのコアとテストベクトル | [Zoom の ADR-0024](../../../zoom/docs/decisions/0024-shared-rust-core-and-test-vectors.md) | 暗号の形式もコアに入れる |
| 同期、オフラインの列、シミュレーター | [Linear の ADR-0005](../../../linear/docs/decisions/0005-client-persistence-and-offline.md)、[ADR-0010](../../../linear/docs/decisions/0010-deterministic-sync-simulator.md)、[Dropbox の ADR-0006](../../../dropbox/docs/decisions/0006-sync-conflict-model.md) | サーバーが競合を解けず、嘘をつくかもしれない |
| 鍵を別のアカウントに置く | [Coinbase の ADR-0007](../../../coinbase/docs/decisions/0007-signing-service-and-key-custody.md) | 守るのはログインのシードと、クライアントの署名鍵 |
| 更新の署名と段階的な公開 | [Netskope の ADR-0018](../../../netskope/docs/decisions/0018-client-update-channels-and-rollout.md)、[Dropbox の ADR-0052](../../../dropbox/docs/decisions/0052-client-signing-staged-rollout-and-minimum-version.md) | 悪い更新は、暗号の保護をすべて外す |
| 監査ログのハッシュチェーン | [Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) | 項目名を持たない |
| 横断の型 | [docs/patterns.md](../../../../docs/patterns.md) | — |

## 6. リスクと未解決事項

| リスク・未解決 | 影響 | 現在の備え | 決める時 |
| --- | --- | --- | --- |
| 部品は標準でも、組み合わせに穴がある | 全利用者の中身 | 外部暗号のレビュー、`evil-server` | E2・E3・E8・E9 の受け入れの前 |
| 弱いマスターパスワード | サーバーが丸ごと盗まれた時に開く | 15 文字以上、漏えいの照合、パスキー、第 2 の秘密（P14） | PM。E3 の前 |
| Web のクライアントの狙い撃ち | その利用者のすべて | 別のホストと権限、外からの照合、説明。**防げない** | 標準の仕組みがそろうまで残る |
| `oprf_seed` の喪失 | マスターパスワードで誰も開けない | 大阪へのレプリケーション、2 人の復元、訓練。解錠済みの端末とパスキーは残る | E3 |
| 指紋の照合が飛ばされる | 公開鍵のすり替え | 管理者は必須、未確認の表示、固定 | P2、S2 で公開の記録 |
| Argon2id の値が端末で重い | 本体の解錠が遅い。iOS の自動入力の拡張では動かさない（[ADR-0052](../decisions/0052-autofill-extension-unlock-by-os-key.md)） | `kdf-device-poc` | E2 の前 |
| 初めての端末は、古いマニフェスト、古い `account_key` のラップ済みの鍵、下げられた KDF の番号を表示できても分からない | 古いパスワードを使う。入れ替えた後の古い鍵を使う | 別の端末との見比べ、許可リストの下限 | E3、E4。CR-33 |
| 1 人の運用者の乗っ取りで、DB とシードの両方に届く | 弱いマスターパスワードの推測が始まる | 組を分け、兼任を認めない（P26） | E1 の前 |
| 拡張の審査の遅れ | 緊急修正が届かない | 最低バージョン、サーバー側で止める手 | E11 |
| 法務の結論 L1〜L11 | 同意、報告、表示の形 | `legal.*` の設定で持つ | [intent.md](../intent.md) |
| 確認できていない事実 | 設計の前提 | 「未検証」と書いた。2026-12-23 に当たり直した結果は [design-log.md](design-log.md) | 各 PoC と、法務の確認 |

## 7. 領域の文書

ADR の番号は、領域に割り当てた範囲内で取る。余りの番号は 0018、0023、0033、0037、0045、0050、0054、0062、0066、0077、0087 で、その領域が次に使う。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| [crypto-core.md](crypto-core.md) | 鍵の導出とラベル、COSE の形、方式の組の入れ替え、ベクトル、束縛 | 0014〜0017 | 暗号担当、Dev、外部 | E2 |
| [login-and-sessions.md](login-and-sessions.md) | OPAQUE、`login-keyservice`、2 段階認証、パスキーでのログイン、端末の承認、セッション | 0019〜0022 | 暗号担当、Dev、Ops | E3 |
| [sync-and-offline.md](sync-and-offline.md) | マニフェスト、連番、オフラインの列、統合、復旧の世代、履歴とゴミ箱 | 0024〜0028 | Dev、QA | E4 |
| [organizations-and-sharing.md](organizations-and-sharing.md) | 名簿の署名、コレクション、役割、指紋、鍵の世代の更新 | 0029〜0032 | 暗号担当、PM、QA | E8 |
| [recovery.md](recovery.md) | 回復コード、組織の回復、通知と待ち | 0034〜0036 | PM、暗号担当、QA | E9 |
| [autofill.md](autofill.md) | 入力欄の見つけ方、DT-FILL、iframe、保存の提案、同等のドメイン | 0038〜0041 | Dev、QA | E7 |
| [passkeys.md](passkeys.md) | 預かるパスキーの登録と署名、OS ごとの API、共有、受け渡し | 0042〜0044 | Dev、暗号担当 | E7 |
| [web-client-and-extension.md](web-client-and-extension.md) | 画面の作り、拡張の権限と分離、CSP、生成、TOTP の表示 | 0046〜0049 | Dev、QA | E5、E7 |
| [mobile-clients.md](mobile-clients.md) | iOS・Android の作り、自動入力の拡張の上限、生体、ローカル DB | 0051〜0053 | Dev、QA | E6、E7 |
| [client-release.md](client-release.md) | 再現できるビルド、署名、公開の記録、段階的な公開、最低バージョン | 0055〜0058 | Ops、Dev | E11 |
| [import-export-and-health.md](import-export-and-health.md) | 他製品からの取り込み、暗号化した書き出し、漏えい・使い回しの検査 | 0059〜0061 | Dev、PM | E10 |
| [admin-and-audit.md](admin-and-audit.md) | 組織の方針、監査の種類とチェーン、運用者の画面 | 0063〜0065 | PM、Ops、QA | E12 |
| [billing-and-plans.md](billing-and-plans.md) | プラン、席の数え方、決済代行、解約後の扱い | 0067〜0069 | PM、Dev | E12 |
| [regulatory-compliance-japan.md](regulatory-compliance-japan.md) | 個人情報、外部送信、輸出、開示の求め、相続、未成年、特商法 | 0070〜0073 | 法務、PM | E13 |
| [security.md](security.md) | 脅威の一覧、鍵の置き場所、サーバーの保護、脆弱性の受付 | 0074〜0076 | Ops、暗号担当 | E1、E13 |
| [infrastructure.md](infrastructure.md) | アカウントの分け方、ネットワーク、大阪の DR、CI/CD | 0078〜0081 | Ops、Dev | E1、E13 |
| [observability.md](observability.md) | 中身を含まない計測、合成監視、SLO | 0082〜0084 | Ops、QA | E1、E13 |
| [capacity.md](capacity.md) | 朝のピーク、取り直しの殺到、上限、費用 | 0085、0086 | Ops、Dev | E4、E13 |

このほかに、工程ごとの経緯の [design-log.md](design-log.md) がある。データモデルの正本は [data-model.md](data-model.md)（規約、マニフェスト、全体の ER 図、流れ、不変条件）と [data-model/](data-model/) である。列ごとに「サーバーが読めるか」を書いた。置き場所ごとに盗んだ者が何を得るかは [data-model/stores.md](data-model/stores.md) の 3〜5 節にある。

## 8. 進め方

| Epic | 名前 | 主な ADR |
| --- | --- | --- |
| E1 | 基盤と、エンドツーエンドで通る細い 1 本 | 0001 |
| E2 | `vault-core`：鍵、形式、ベクトル | 0002、0004 |
| E3 | ログインと端末 | 0003 |
| E4 | 同期とオフライン | 0007 |
| E5 | Web のクライアントとブラウザの拡張 | 0010 |
| E6 | iOS と Android | 0010 |
| E7 | 自動入力とパスキー | 0008 |
| E8 | 組織と共有 | 0005 |
| E9 | 回復 | 0006 |
| E10 | 取り込み・書き出しと、パスワードの健康の検査 | 0011 |
| E11 | クライアントの完全性と配布 | 0009 |
| E12 | 組織の管理、監査、契約 | 0012 |
| E13 | 公開の準備（法務、訓練、負荷、外部の診断） | すべて |

順序と依存、Story は [roadmap.md](../roadmap.md) にある。
