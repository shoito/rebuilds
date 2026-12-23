# Architecture: Bitwarden

全体像と横断的な方針。領域ごとの設計は、同じディレクトリに領域ごとのファイルとして置く（一覧は 7 節。工程 2 で書く）。品質の戦略は [quality.md](../quality.md)、Epic と Story は [roadmap.md](../roadmap.md)、SLO と運用は [runbooks/](../runbooks/README.md) にある。

この題材は、信用の置き方で 2 つに分かれる。**端末**は、鍵を作り、暗号化し、確かめ、入力する。**サーバー**は、暗号文と包んだ鍵を預かって配る。サーバーは、中身を読めないだけでなく、嘘をつくかもしれない相手として扱う（[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md)）。

## 1. 全体構成

### 1.1 コンテキスト

本システムと、使う人・外部のシステムの関係。中身の部品は 1.2 節に描く。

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
    push["知らせの配信<br/>APNs・FCM・メール"]
    pay["決済の代行"]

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

主要なコンテナと、その間の呼び出し。大阪の DR とネットワークの構成は infrastructure の領域で描く。

```mermaid
flowchart TB
    subgraph device["利用者の端末（鍵と平文があるのはここだけ）"]
        web["web-client<br/>ブラウザの Web アプリ"]
        ext["browser-extension<br/>自動入力とパスキー"]
        mobile["mobile-apps<br/>iOS・Android と自動入力の拡張"]
        core["vault-core（Rust）<br/>鍵、暗号、同期の統合、送り元の判定"]
    end

    subgraph prod["本番のアカウント（AWS 東京、DR は大阪）"]
        account["account-api<br/>登録、ログイン、端末、契約"]
        sync["sync-api<br/>暗号文と目録、変更の知らせ"]
        org["org-api<br/>名簿、包んだ鍵、回復の依頼"]
        worker["worker<br/>outbox、メール、push、監査の鎖"]
        db["Aurora PostgreSQL<br/>暗号文、包んだ鍵、名簿、監査"]
    end

    keysvc["login-keyservice（別のアカウント）<br/>OPAQUE の種とサーバーの鍵"]
    release["client-release（別のアカウント）<br/>署名、Web の配信、公開の記録"]
    watch["watch（別のアカウント）<br/>合成監視、配布物の照合、鎖の検証"]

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
    db --> worker
    release -->|"静的なファイル"| web
    watch --> release
```

`vault-core` は、別に動くプロセスではなく、3 つのクライアントに組み込む 1 つのライブラリである。

| コンテナ | 責務 | 主な ADR |
| --- | --- | --- |
| `vault-core` | 鍵の導出と包み、暗号文の形式、目録の検証、競合の統合、送り元の判定、取り込みと書き出し | [0001](../decisions/0001-platform-and-stack.md)、[0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)、[0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| `web-client` | 保管庫の画面、組織の管理、契約 | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| `browser-extension` | 自動入力、パスキー、保存の提案 | [0008](../decisions/0008-autofill-and-passkey-origin.md)、[0010](../decisions/0010-unlocked-state-and-lock.md) |
| `mobile-apps` | OS の自動入力とパスキーの提供者、生体での再解錠 | [0008](../decisions/0008-autofill-and-passkey-origin.md)、[0010](../decisions/0010-unlocked-state-and-lock.md) |
| `account-api` | 登録、OPAQUE の中継、2 段階のログイン、セッション、包んだ `account_key` の受け渡し | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| `login-keyservice` | OPAQUE のサーバー側の計算。種を外へ出さない | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| `sync-api` | 暗号文と目録の受け渡し、連番、変更の知らせ | [0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| `org-api` | 署名つきの名簿、人ごとの包み、回復の依頼と承認 | [0005](../decisions/0005-organization-sharing-and-key-verification.md)、[0006](../decisions/0006-recovery-without-operator-access.md) |
| `worker` | outbox からのメールと push、監査の鎖、掃除 | [0012](../decisions/0012-organization-admin-and-audit.md) |
| `client-release` | ビルドの照合、2 人の署名、Web の配信、公開の追記の記録 | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| `watch` | 本番と別の権限での監視と照合 | [0009](../decisions/0009-client-integrity-and-distribution.md)、[0012](../decisions/0012-organization-admin-and-audit.md) |

原則：

- **平文と鍵は端末の外に出ない。** サーバーに渡してよい項目は、許可の一覧で決める。
- **端末は、サーバーの応答を確かめてから使う。** 確かめに失敗したら、取り込まずに手元の状態で動き続ける。
- **守りの強さをサーバーから変えられない。** KDF の値、方式の組、照合の規則は、クライアントに組み込む。
- **読む権限の境界は鍵で作る。** サーバーの権限の検査は、2 枚目の守りとして重ねる。
- **守れないことを書く。** 画面とヘルプの説明は、ADR-0002 の攻撃者の表と一致させる。
- **サーバーが止まっても、手元の保管庫は読める。** 書き込みは手元にため、戻ってから送る。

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
    A->>K: 種を使う計算を頼む
    K-->>A: 計算の結果
    A-->>C: 2 通目と、KDF の構成の番号
    C->>C: 構成の番号を許可の一覧と照らし、Argon2id を計算する
    C->>A: 3 通目（パスワードを知っている証明）
    A-->>C: 2 段階のログインを求める
    U->>C: 2 つ目の要素
    C->>A: 2 つ目の要素の証明
    A-->>C: セッションと、包んだ account_key
    C->>C: export_key から導いた鍵で account_key を開く
    C->>S: 暗号文と目録を求める
    S-->>C: 暗号文と目録
    C->>C: 目録の認証と項目のハッシュを確かめ、復号する
```

オフラインの変更と、別の端末の変更がぶつかったとき。

```mermaid
sequenceDiagram
    autonumber
    participant P as スマートフォン（オフライン）
    participant S as sync-api
    participant L as PC

    P->>P: 項目 X のパスワードを直し、手元の列に暗号化して待たせる
    L->>S: 項目 X のメモを直した暗号文と、目録 41
    S-->>L: 受けた（連番を進める）
    P->>S: 項目 X の暗号文と、目録 40 に基づく目録
    S-->>P: 409（今の目録は 41）
    P->>S: 連番より後の変更を求める
    S-->>P: 項目 X の新しい暗号文と、目録 41
    P->>P: 目録 41 が手元の 40 につながることを確かめる
    P->>P: 元・手元・サーバーの 3 つを比べ、両方の変更を取り込む
    P->>S: 統合した暗号文と、目録 42
    S-->>P: 受けた
    S-->>L: 変わったことだけを知らせる
```

メンバーをコレクションに入れる。公開鍵のすり替えを、指紋の照合で見つける。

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
    A->>A: 指紋を計算して見せる
    Note over A,M: 電話や対面など、本システムの外で指紋を比べる
    A->>A: 指紋を固定し、名簿に署名する
    A->>O: 名簿と、メンバー宛てに包んだ collection_key（署名つき）
    O-->>M: 名簿と包み
    M->>M: 名簿の署名の鎖と、包みの署名を確かめてから開く
```

### 1.4 本家の形（確かめたこと）と、本家との違い

本家（Bitwarden）の公開の文書から分かったこと。確認日は、特に書かないものは 2026-12-23。本家のソースは公開されているが、核に使わず、写さない（[リポジトリ共通の ADR-0007](../../../../docs/decisions/0007-no-reuse-of-original-implementation.md)）。この表は、文書に書かれた事実だけを使う。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 暗号の形 | 2026-11 より前のアカウント（V1）は AES-256-CBC と HMAC。以後（V2）は XAES-GCM。組織のデータは AES-256-CBC と HMAC。V1 から V2 への自動の移行はまだない | [Security White Paper](https://bitwarden.com/help/bitwarden-security-white-paper/) |
| KDF | V1 は PBKDF2 の 600,000 回、V2 は Argon2id の 32 MiB・6 回。利用者が替えられる | [KDF algorithms](https://bitwarden.com/help/kdf-algorithms/)、白書 |
| ログイン | マスターキーから導いたハッシュを送り、サーバーで比べる | 白書 |
| 鍵の階層 | 利用者の鍵、項目ごとの鍵、組織の鍵。利用者の鍵は替えられ、組織の鍵と公開鍵の組は替えられない | 白書 |
| 共有 | 組織の鍵をメンバーの RSA の公開鍵で包む。指紋の語句を別の経路で比べられる | 白書、[Fingerprint phrase](https://bitwarden.com/help/fingerprint-phrase/) |
| 組織の回復 | Enterprise。利用者の鍵を組織の公開鍵で包む | [Account recovery](https://bitwarden.com/help/account-recovery/) |
| 個人の回復 | 運用者は戻せない。別の端末、緊急時のアクセス、パスキーなどを案内する | [I forgot my master password](https://bitwarden.com/help/forgot-master-password/) |
| 自動入力 | ページを開いた時の入力は既定で切り。インラインのメニューを選べる。照合の既定はベースドメイン | [Autofill](https://bitwarden.com/help/auto-fill-browser/)、[URI match detection](https://bitwarden.com/help/uri-match-detection/) |
| パスキー | 拡張、iOS 17 以上、Android 14 以上など。1 項目に 1 つ。JSON の書き出しに含む | [Storing passkeys](https://bitwarden.com/help/storing-passkeys/) |
| パスキーでのログイン | 5 つまで。復号には PRF が要る | [Log in with passkeys](https://bitwarden.com/help/login-with-passkeys/) |
| 施錠 | 時間と動作を選べる。「しない」は鍵を暗号化せずに端末に置く | [Vault timeout](https://bitwarden.com/help/vault-timeout/) |
| 監査 | Teams と Enterprise。60 種類以上、期限なし。端末からの記録は変えられうると明記 | [Event logs](https://bitwarden.com/help/event-logs/) |
| 価格 | 個人は無料と年 19.80 ドル、家族は年 47.88 ドル（6 人）、Teams は 1 人月 4 ドル、Enterprise は 6 ドル（年払い） | [Pricing](https://bitwarden.com/pricing/business/) |
| 外部の研究への対応 | ETH Zurich の研究の指摘 10 件のうち、7 件は対応済みか対応中、3 件は設計の判断として受け入れると書く | [Bitwarden のブログ](https://bitwarden.com/blog/security-through-transparency-eth-zurich-audits-bitwarden-cryptography/) |
| 再現できるビルド、OPAQUE の採用 | 公式の文書で見つけられなかった | **未検証** |

本家との意図した違い：

| 違い | 本家 | 本システム | 理由 | ADR |
| --- | --- | --- | --- | --- |
| ログイン | 導いたハッシュを送る | OPAQUE | サーバーに推測の材料を渡さない | 0003 |
| 組織の鍵 | 組織に 1 つ。替えられない | コレクションごと・世代ごと | 抜けた人の後の中身を守り、担当の境界を鍵で作る | 0005 |
| 組織の回復 | 利用者の鍵を戻せる | 組織の項目だけ。個人の保管庫は対象外 | 管理者が個人の中身を開けない | 0006 |
| 個人の回復 | マスターパスワードが基本。ヒントがある | 回復コードを作る。ヒントを持たない | ヒントはサーバーに見える | 0006 |
| 自動入力の画面 | ページの中のメニューを選べる | S1 はページの外だけ | クリックの乗っ取り | 0008 |
| 照合の既定 | ベースドメイン | 1 回の操作はホストの一致、同じドメインは確認つき | サブドメインの乗っ取り | 0008 |
| 施錠の時間 | 「しない」を選べる | 上限がある | 平文の鍵を端末に置かない | 0010 |
| KDF の選択 | 利用者が選ぶ | 選べない。許可の一覧の中で本システムが上げる | 弱い値への引き下げを防ぐ | 0003 |
| 戻しの検出 | 文書で確かめられなかった（**未検証**） | 認証した目録で見つける | サーバーの戻しと隠し | 0007 |

## 2. 規模の段階と先送りの判断

数は、特に書かないものは**想定**で、右の列の計測で確かめる。

| 項目 | S1（最初の顧客） | S2 | S3 | 確かめ方 |
| --- | --- | --- | --- | --- |
| 個人のアカウント | 200,000 | 1,500,000 | 7,000,000 | 公開後の実績 |
| 組織／組織の利用者 | 2,000／50,000 | 20,000／500,000 | 100,000／3,000,000 | 同上 |
| 1 日に使う利用者 | 150,000 | 1,200,000 | 6,000,000 | 同上 |
| 1 人の項目の数（平均／上限） | 150／10,000 | 同じ | 同じ | 取り込みの件数 |
| 項目の総数 | 約 3,800 万 | 約 3 億 | 約 15 億 | 同上 |
| 1 項目の大きさ（丸めた後） | 約 1 KiB | 同じ | 同じ | `manifest-poc` |
| 1 人の端末 | 2.5 | 2.5 | 3 | 端末の登録 |
| 同期の要求（平均） | 58 件/s | 460 件/s | 2,300 件/s | `morning-unlock-poc` |
| 朝の解錠の山 | 50 件/s | 400 件/s | 2,000 件/s | 同上 |
| 同期の処理の目標 | 300 件/s | 2,400 件/s | 12,000 件/s | 負荷試験 |
| OPAQUE のログイン（山／攻撃時の上限） | 20／500 件/s | 150／2,000 件/s | 800／8,000 件/s | `opaque-load-poc` |

計算の元（S1）：項目は 250,000 人 × 150 件に、2,000 組織 × 300 件の共有を足す。同期は、1 日 150,000 人が平均 33 回で約 500 万回、86,400 秒で割って 58 件/s。朝の山は、1 日の利用者の 60%（90,000 人）が 1 時間に 2 台を解錠すると置き、180,000 回を 3,600 秒で割って 50 件/s。目標の 300 件/s は、災害の復旧の後の取り直しと、朝の山の 6 倍を見込む。

**KDF はサーバーの負荷にならない。** Argon2id は端末で動く。サーバーのログインの計算は、楕円曲線の計算が数回だけである。朝の解錠の多くは手元の包みで開き、サーバーには差分の同期だけが来る。

| 先送りすること | 始める条件 |
| --- | --- |
| 公開鍵の公開の記録（key transparency） | S2、または IETF の仕様が RFC になったとき |
| 耐量子の鍵交換（`suite` 2） | HPKE の仕様が RFC になり、監査された実装が出たとき |
| OPRF の秘密を複数の事業者に分ける | S2。1 つの侵害で推測が始まる危険を、費用と比べる |
| 保管庫の DB の分割 | 項目 5 億、または書き込み 3,000 件/s |
| 送り元を隠す漏えいの照合（OHTTP） | 相手側の対応が確かめられたとき |
| 自分のサーバーで動かす形（セルフホスト）、開発者の秘密の管理、緊急時のアクセス、期限つきの送付、AI エージェントへの貸し出し | MVP の後の Epic（[roadmap.md](../roadmap.md)） |

### 2.1 費用のモデル

S1 の月あたりの見積もり。単価の確認はまだなので、全体が**未検証**である。`cost-baseline-poc`（E1）で、AWS の見積もりの道具と 2 週間の実測から直す。

| 部分 | 月（USD） | 効くもの |
| --- | --- | --- |
| Aurora（書き込み 1、読み取り 1、約 100 GB） | 2,000 | 項目の数より、同期の回数 |
| Fargate（API 3 種と worker） | 900 | 変更の知らせのための接続の数 |
| `login-keyservice` のアカウント | 500 | 2 つの AZ に常に置く |
| CloudFront、WAF、ALB、NAT | 900 | ログインの攻撃 |
| バックアップ、大阪の DR、S3 | 1,000 | 保持の日数 |
| 監視と `watch` | 800 | 記録の量 |
| メールと push | 400 | 知らせの数 |
| 合計 | **6,500**（1 アカウントあたり約 0.026） | |

入れていないもの：人件費、外部の暗号のレビュー、ストアと決済の手数料、サポート。1 人あたりのインフラは小さく、**費用の中心は人とレビューとサポート**になる見込みである（想定）。

## 3. 非機能要件（NFR）

| ID | 要件 | 目標 | 確かめ方 |
| --- | --- | --- | --- |
| NFR-001 | マスターパスワードから開くまで（KDF を含む） | 8 GB の PC で p95 1.0 秒、基準のスマートフォン（中位の Android、iPhone SE 第 3 世代の級）で p95 1.5 秒。計測で確かめる目標 | `kdf-device-poc`、端末の計測 |
| NFR-002 | 変更が別の端末に届く | つながっている端末で p95 5 秒 | 合成監視 |
| NFR-003 | 差分の同期の応答 | p99 300 ms（サーバー側） | 負荷試験 |
| NFR-004 | 可用性 | 同期とログイン 99.95%。止まっても、手元の保管庫は読めて、変更は失われない | SLO、停止の試験 |
| NFR-005 | パスワードの喪失 | 競合・同期・移行による喪失 0 件 | PROP-SYNC、本番の申告 |
| NFR-006 | サーバーが学ばないこと | 許可の一覧にない項目の平文が、API・DB・記録に 0 件 | PROP-KEY、スキーマの検査 |
| NFR-007 | 災害の復旧 | RPO 5 分、RTO 1 時間。端末に残る新しい変更は送り直す | 半年に 1 回の訓練 |
| NFR-008 | 権限を外した後の配布の停止 | p95 1 分。鍵の世代の更新は、次に管理者が開いてから 5 分 | 結合テスト、監視 |
| NFR-009 | 大事な操作の知らせ（回復、端末の追加、ログインの手段の変更） | 100%。止める設定がない | 結合テスト |
| NFR-010 | 自動入力の成功 | 試験のサイト 200 で 95% 以上。誤った送り元への入力は 0 件 | 通しのテスト、DT-FILL |
| NFR-011 | クライアントの完全性 | 配布物の 100% が公開の記録と一致し、違いを 10 分以内に知る | `watch` |
| NFR-012 | 暗号の誤り | 復号と検証の失敗を、理由のコードで 100% 記録し、既知でない原因を 0 件に保つ | 端末の計測 |
| NFR-013 | 記録の中身 | パスワード、鍵、項目の名前、URL、ハッシュの先頭が 0 件 | 目印の値の検査 |
| NFR-014 | 使いやすさ | WCAG 2.2 AA。日本語。画面の読み上げで、入力・解錠・共有ができる | 自動の検査と手の検査 |
| NFR-015 | データの場所 | 利用者のデータと監査は日本国内 | 構成の検査 |

## 4. 技術スタック

| 部分 | 選択 | 理由 | エージェントにとっての理由 |
| --- | --- | --- | --- |
| 端末の核 | Rust、WebAssembly、ネイティブの束縛 | 1 つの実装で 4 つの端末 | 型と性質のテストで、暗号の使い方の誤りを狭められる |
| 暗号 | AES-256-GCM、HKDF、Argon2id、OPAQUE、HPKE、Ed25519、COSE | 公開の標準。試験のベクトルがある | 正解のベクトルと比べられる |
| 画面（Web、拡張） | TypeScript、React | 部品と試験の道具がそろう | 例が多い |
| 画面（スマートフォン） | Swift・SwiftUI、Kotlin・Jetpack Compose | OS の自動入力と鍵の保管の口が、OS の言語で出る | OS の文書の例をそのまま確かめられる |
| API | TypeScript、Hono、Zod、OpenAPI | 共通の型 | 契約から、クライアントと検査を生成できる |
| ログインの鍵 | Rust、別の AWS アカウント、KMS | 種を扱うコードを小さくする | 触れる範囲が狭く、レビューしやすい |
| DB | Aurora PostgreSQL、行の権限（RLS） | トランザクションで暗号文と目録を一緒に書く | 制約を DB に書ける |
| 知らせ | Server-Sent Events（PC）、APNs・FCM | 中身のない知らせだけを送る | 形が小さい |
| 基盤 | Fargate、CloudFront、SQS、S3、KMS、Terraform、AppConfig、OpenTelemetry | 共通の基盤 | ほかの題材の決定を使い回せる |
| 試験 | proptest、cargo-fuzz、fast-check、Playwright、`evil-server`、`site-sim` | 悪意のあるサーバーとサイトを再現する | 失敗の例が手元で再現する |

ライブラリのバージョンは、開発リポジトリの依存の一覧で決める。

## 5. 主な決定

| 決定 | ADR |
| --- | --- |
| 暗号の処理は端末の Rust の 1 つの核に閉じる。外部の暗号のレビューを受け入れの条件にする | [0001](../decisions/0001-platform-and-stack.md) |
| 乱数の `account_key` を開く手段ごとに包み、項目は書くたびに新しい鍵で暗号化する | [0002](../decisions/0002-key-hierarchy-and-server-knowledge.md) |
| ログインは OPAQUE、引き伸ばしは端末の Argon2id。弱い値へ下げさせない | [0003](../decisions/0003-login-with-opaque-and-kdf.md) |
| COSE の形で文脈に結び、方式は番号の組で替える。古い形へ落とさない | [0004](../decisions/0004-ciphertext-format-and-crypto-agility.md) |
| コレクションごとの鍵を人ごとに包み、公開鍵を指紋で確かめる | [0005](../decisions/0005-organization-sharing-and-key-verification.md) |
| 運用者は回復できない。組織の回復は組織の項目だけ | [0006](../decisions/0006-recovery-without-operator-access.md) |
| 項目ごとに同期し、認証した目録で戻しと欠けを見つける。負けた値を残す | [0007](../decisions/0007-encrypted-sync-and-conflicts.md) |
| 自動入力とパスキーは、送り元を確かめ、利用者の操作でだけ動かす | [0008](../decisions/0008-autofill-and-passkey-origin.md) |
| 再現できるビルドと 2 人の署名。Web の残る穴を明記する | [0009](../decisions/0009-client-integrity-and-distribution.md) |
| 解錠の鍵はメモリだけ。生体は OS の鍵の保管 | [0010](../decisions/0010-unlocked-state-and-lock.md) |
| 漏えいの照合は、端末から直接に、ハッシュの先頭だけ | [0011](../decisions/0011-breached-password-check.md) |
| 監査は、サーバーが見た事実と端末の申告を分ける | [0012](../decisions/0012-organization-admin-and-audit.md) |
| 作るエージェントは暗号・回復・署名を決めない。使うエージェントに鍵を渡さない | [0013](../decisions/0013-agent-boundaries.md) |

ほかの題材から引き継ぐもの（ここでは設計し直さない）：

| 論点 | 参照先 | この題材で違うこと |
| --- | --- | --- |
| 2 段階のログイン、TOTP、回復コード | [Auth0 の ADR-0021](../../../auth0/docs/decisions/0021-authenticator-model-and-assurance-levels.md)、[ADR-0023](../../../auth0/docs/decisions/0023-otp-and-recovery-codes.md) | 通っても、包んだ鍵を渡すだけ。復号には別の鍵が要る |
| パスキーの検証（サーバー側） | [Auth0 の ADR-0022](../../../auth0/docs/decisions/0022-webauthn-and-passkeys.md) | ログインには PRF を使う。預かるパスキーでは、こちらが認証器になる |
| 総当たりの制限 | [Auth0 の ADR-0024](../../../auth0/docs/decisions/0024-attack-protection-counters-and-enforcement.md) | 数えるのは OPAQUE の失敗 |
| 端末どうしの暗号と、サーバーを信じない範囲 | [Zoom の ADR-0004](../../../zoom/docs/decisions/0004-encryption-and-e2ee.md)、[ADR-0030](../../../zoom/docs/decisions/0030-security-code-and-e2ee-feature-limits.md) | 会議は終われば鍵を捨てる。ここでは何年も残す |
| Rust の 1 つの核と試験のベクトル | [Zoom の ADR-0024](../../../zoom/docs/decisions/0024-shared-rust-core-and-test-vectors.md) | 暗号の形式も核に入れる |
| 同期、オフラインの列、シミュレーター | [Linear の ADR-0005](../../../linear/docs/decisions/0005-client-persistence-and-offline.md)、[ADR-0010](../../../linear/docs/decisions/0010-deterministic-sync-simulator.md)、[Dropbox の ADR-0006](../../../dropbox/docs/decisions/0006-sync-conflict-model.md) | サーバーが競合を解けず、嘘をつくかもしれない |
| 鍵を別のアカウントに置く | [Coinbase の ADR-0007](../../../coinbase/docs/decisions/0007-signing-service-and-key-custody.md) | 守るのはログインの種と、クライアントの署名の鍵 |
| 更新の署名と段階の公開 | [Netskope の ADR-0018](../../../netskope/docs/decisions/0018-client-update-channels-and-rollout.md)、[Dropbox の ADR-0052](../../../dropbox/docs/decisions/0052-client-signing-staged-rollout-and-minimum-version.md) | 悪い更新は、暗号の守りを全部外す |
| 監査の鎖 | [Workday の ADR-0048](../../../workday/docs/decisions/0048-audit-log-hash-chain-and-anchoring.md) | 項目の名前を持たない |
| 横断の型 | [docs/patterns.md](../../../../docs/patterns.md) | — |

## 6. リスクと未解決事項

| リスク・未解決 | 影響 | 今の備え | 決める時 |
| --- | --- | --- | --- |
| 部品は標準でも、組み合わせに穴がある | 全利用者の中身 | 外部の暗号のレビュー、`evil-server` | E2・E3・E8・E9 の受け入れの前 |
| 弱いマスターパスワード | サーバーが丸ごと盗まれた時に開く | 15 文字以上、漏えいの照合、パスキー、第 2 の秘密（P14） | PM。E3 の前 |
| Web のクライアントの狙い撃ち | その利用者の全部 | 別のホストと権限、外からの照合、説明。**防げない** | 標準の仕組みがそろうまで残る |
| `oprf_seed` の喪失 | マスターパスワードで誰も開けない | 大阪への写し、2 人の復元、訓練。解錠済みの端末とパスキーは残る | E3 |
| 指紋の照合が飛ばされる | 公開鍵のすり替え | 管理者は必須、未確認の表示、固定 | P2、S2 で公開の記録 |
| Argon2id の値が端末で重い | 解錠が遅い、iOS の自動入力が落ちる | `kdf-device-poc` | E2 の前 |
| 新しい端末は、古い状態を見せられても分からない | 古いパスワードを使う | 別の端末との見比べ | E4 で画面を決める |
| 拡張の審査の遅れ | 緊急の修正が届かない | 最低のバージョン、サーバーの側で止める手 | E11 |
| 法務の結論 L1〜L9 | 同意、報告、表示の形 | `legal.*` の設定で持つ | [intent.md](../intent.md) |
| 確かめられていない事実 | 設計の前提 | 「未検証」と書いた。工程 3 で当たり直す | 工程 3 |

## 7. 領域の文書

領域の文書は工程 2 で書く。ADR の番号は、領域に割り当てた範囲の中で取る。範囲には 1〜2 個の余りを入れてある。

| ファイル | 範囲 | ADR | レビュー | 関わる Epic |
| --- | --- | --- | --- | --- |
| `crypto-core.md` | 鍵の導出とラベル、COSE の形、方式の組の入れ替え、ベクトル、束縛 | 0014〜0018 | 暗号の担当、Dev、外部 | E2 |
| `login-and-sessions.md` | OPAQUE、`login-keyservice`、2 段階のログイン、パスキーでのログイン、端末の承認、セッション | 0019〜0023 | 暗号の担当、Dev、Ops | E3 |
| `sync-and-offline.md` | 目録、連番、オフラインの列、統合、復旧の世代、履歴とゴミ箱 | 0024〜0028 | Dev、QA | E4 |
| `organizations-and-sharing.md` | 名簿の署名、コレクション、役割、指紋、鍵の世代の更新 | 0029〜0033 | 暗号の担当、PM、QA | E8 |
| `recovery.md` | 回復コード、組織の回復、知らせと待ち | 0034〜0037 | PM、暗号の担当、QA | E9 |
| `autofill.md` | 入力欄の見つけ方、DT-FILL、iframe、保存の提案、同等のドメイン | 0038〜0041 | Dev、QA | E7 |
| `passkeys.md` | 預かるパスキーの登録と署名、OS ごとの口、共有、受け渡し | 0042〜0045 | Dev、暗号の担当 | E7 |
| `web-client-and-extension.md` | 画面の作り、拡張の権限と分離、CSP、生成、TOTP の表示 | 0046〜0050 | Dev、QA | E5、E7 |
| `mobile-clients.md` | iOS・Android の作り、自動入力の拡張の上限、生体、手元の DB | 0051〜0054 | Dev、QA | E6、E7 |
| `client-release.md` | 再現できるビルド、署名、公開の記録、段階の公開、最低のバージョン | 0055〜0058 | Ops、Dev | E11 |
| `import-export-and-health.md` | 他製品からの取り込み、暗号化した書き出し、漏えい・使い回しの検査 | 0059〜0062 | Dev、PM | E10 |
| `admin-and-audit.md` | 組織の方針、監査の種類と鎖、運用者の画面 | 0063〜0066 | PM、Ops、QA | E12 |
| `billing-and-plans.md` | プラン、席の数え方、決済の代行、解約の後の扱い | 0067〜0069 | PM、Dev | E12 |
| `regulatory-compliance-japan.md` | 個人情報、外部送信、輸出、開示の求め、相続、未成年、特商法 | 0070〜0073 | 法務、PM | E13 |
| `security.md` | 脅威の一覧、鍵の置き場所、サーバーの守り、脆弱性の受付 | 0074〜0077 | Ops、暗号の担当 | E1、E13 |
| `infrastructure.md` | アカウントの分け方、ネットワーク、大阪の DR、CI/CD | 0078〜0081 | Ops、Dev | E1、E13 |
| `observability.md` | 中身を含まない計測、合成監視、SLO | 0082〜0084 | Ops、QA | E1、E13 |
| `capacity.md` | 朝の山、取り直しの殺到、上限、費用 | 0085〜0087 | Ops、Dev | E4、E13 |

このほかに、工程 3 で `design-log.md`、工程 4 で `data-model.md` を書く。

## 8. 進め方

| Epic | 名前 | 主な ADR |
| --- | --- | --- |
| E1 | 基盤と、端から端まで通る細い 1 本 | 0001 |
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
| E13 | 公開の準備（法務、訓練、負荷、外部の診断） | 全部 |

順序と依存、Story は [roadmap.md](../roadmap.md) にある。
