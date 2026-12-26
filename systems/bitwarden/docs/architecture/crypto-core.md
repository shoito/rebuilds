# Crypto core: Bitwarden

鍵の導出とラベル、暗号文の形式、公開鍵でのラップ、方式の組の入れ替え、アカウントの鍵のローテーション、固定のベクトルの設計。全体像は [README.md](README.md) にある。土台は [ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)（鍵の階層）と [ADR-0004](../decisions/0004-ciphertext-format-and-crypto-agility.md)（形式）で、この文書はそれをバイト列に落とす。

**この設計は、独立した暗号のレビューを受けていない。** 部品は公開の標準だが、組み合わせはこの文書で決めている。組み合わせた箇所には `CR-` の番号を付け、7.1 節にまとめた。レビューが終わるまで、実装を受け入れない（[quality.md](../quality.md) の 2.1 節）。

| 対象 | 決定 |
| --- | --- |
| ラベルと文脈の符号化 | [ADR-0014](../decisions/0014-derivation-labels-and-context-encoding.md) |
| 共通鍵の封印と、鍵の印 | [ADR-0015](../decisions/0015-single-seal-function-with-key-mark.md) |
| 公開鍵でのラップと、送り手の確認 | [ADR-0016](../decisions/0016-hpke-envelope-and-sender-authentication.md) |
| アカウントの鍵のローテーション | [ADR-0017](../decisions/0017-account-rekey-replaces-identity.md) |

## 1. 範囲

この領域が持つもの：

- `vault-crypto`（導出、封印、公開鍵でのラップ、署名）と `vault-format`（符号化、詰め、解析）の契約
- ラベルの一覧、文脈の表、理由コードの一覧
- `suite` と `format` の番号、入れ替えの手順
- `account_rekey` の順序
- 固定のベクトルと、参照実装 `vault-ref` の範囲

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| OPAQUE の流れ、KDF の構成の番号、パスキーの PRF、端末の承認画面 | [login-and-sessions.md](login-and-sessions.md) |
| 回復コードの文字の形、回復の手順 | [recovery.md](recovery.md) |
| マニフェストの中身、巻き戻しの判断、`object_rev` の進め方 | [sync-and-offline.md](sync-and-offline.md) |
| 名簿と権限の表の中身、鍵の世代を上げる手順、指紋を比べる画面 | [organizations-and-sharing.md](organizations-and-sharing.md) |
| 解錠中の鍵の置き場所、施錠、OS の鍵の保管 | [web-client-and-extension.md](web-client-and-extension.md)、[mobile-clients.md](mobile-clients.md) |
| パスワード付きの書き出しの形式 | [import-export-and-health.md](import-export-and-health.md)（封印の関数とラベルはここを使う） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-006 | 許可リストにない平文を外へ出さない。`vault-core` の API は、封印した値だけを返す |
| NFR-012 | 復号と検証の失敗を、理由コードで 100% 記録する（4.8 節） |
| NFR-001 | 封印の計算は、解錠の時間予算内に収める。10,000 項目の一覧を開く時間も含む |
| NFR-005 | 移行と入れ替えの途中で止まっても、開けない状態を作らない |
| K2 | 暗号文と方式の嘘を、端末が拒否するか、守れないと書く |
| intent | 検証に失敗したものを何も知らせずに受けない。暗号の部品と手順を発明しない |

## 3. 本家の仕様（確認したこと）

確認日はどれも 2026-12-23。

| 項目 | 本家 | 出典 |
| --- | --- | --- |
| 共通鍵の暗号 | V1 のアカウントは AES-256-CBC と HMAC、V2 は XAES-GCM。組織のデータは AES-256-CBC と HMAC | [Security White Paper](https://bitwarden.com/help/bitwarden-security-white-paper/) |
| 公開鍵の暗号 | RSA-OAEP | 同上 |
| 署名 | V2 で ML-DSA-44 | 同上 |
| 導出 | マスターキーを HKDF で伸ばし、利用者の鍵を開く | 同上 |
| 項目ごとの鍵 | 項目ごとに 1 つ。項目がある間は同じ | 同上 |
| 鍵のローテーション | 利用者の鍵は替えられる。公開鍵ペアと組織の鍵は替えられない | 同上 |
| 古い鍵の端末 | 入れ替え後に古い鍵のまま書くと、中身が壊れて戻せないと注意する。先にログアウトすることを勧める | [Account encryption key](https://bitwarden.com/help/account-encryption-key/) |
| 付帯情報に結ぶ文脈の中身 | 白書では確認できなかった | **未検証** |

白書の本文は、変更履歴（2026-11-23 の改訂まで）を含めて読んだ。

## 4. 設計

### 4.1 鍵のつながり

どの鍵から何が開くかを示す。四角の中が HKDF のラベルに当たる。すべての矢印の先は「封印して預ける」か「導く」のどちらかである。

```mermaid
flowchart TB
    mp["マスターパスワード<br/>OPAQUE の export_key"]
    pk["パスキー<br/>PRF の出力"]
    rc["回復コード<br/>256 ビット"]
    lp["ローカルの解錠<br/>Argon2id の出力"]
    ak["account_key（AK）"]
    pw["personal_wrap_key"]
    iw["identity_wrap_key"]
    mk["personal_manifest_key"]
    ls["local_store_key"]
    ik["item_key<br/>書くたびに新しい"]
    sk["秘密鍵の組<br/>X25519 と Ed25519"]
    ck["collection_key<br/>世代ごと"]
    ct["項目の中身"]

    mp -->|"password/kek で封印"| ak
    pk -->|"passkey/kek で封印"| ak
    rc -->|"recovery/kek で封印"| ak
    lp -->|"local/kek で封印"| ak
    ak --> pw
    ak --> iw
    ak --> mk
    ak --> ls
    pw -->|"封印"| ik
    iw -->|"封印"| sk
    sk -->|"HPKE"| ck
    ck -->|"封印"| ik
    ik -->|"封印"| ct
```

### 4.2 ラベルの一覧（表 LBL）

`info = 決定的な CBOR の ["vault-kdf/1", suite, ラベル, 文脈…]`。どれも HKDF-SHA-256 で 32 バイトを出す。塩は、`seal/*` だけが 32 バイトの乱数を使い、ほかは空にする（空の塩は HashLen 個の 0 として扱われる。[RFC 5869](https://www.rfc-editor.org/rfc/rfc5869) の 2.2 節）。

| ラベル | もとになる鍵 | 文脈 | 出る鍵と用途 |
| --- | --- | --- | --- |
| `password/kek` | OPAQUE の `export_key`（64 バイト） | `account_id`、`credential_id` | マスターパスワードのラップ用の鍵 |
| `passkey/kek` | PRF の出力（32 バイト） | `account_id`、資格情報の ID | パスキーのラップ用の鍵 |
| `recovery/kek` | 回復コード（32 バイト） | `account_id` | 回復のラップ用の鍵 |
| `recovery/auth` | 回復コード | `account_id` | サーバーへ見せる、本人確認の値 |
| `local/kek` | Argon2id の出力（32 バイト） | `account_id`、`device_id` | ローカルの包み（`local_wrap`）の鍵 |
| `ak/personal-wrap` | AK | `account_id` | `personal_wrap_key` |
| `ak/identity-wrap` | AK | `account_id` | `identity_wrap_key` |
| `ak/personal-manifest` | AK | `account_id` | `personal_manifest_key`（HMAC） |
| `ak/local-store` | AK | `account_id`、`device_id` | 未送信の列（[ADR-0025](../decisions/0025-local-store-and-locked-sync.md)） |
| `ak/web-store-wrap` | AK | `account_id` | 入れ替え前の、Web の `ak/local-store` の鍵を封印する鍵（4.7 節。2026-12-26 に追加） |
| `ak/fill-index` | AK | `account_id`、`device_id` | 自動入力の索引（[ADR-0051](../decisions/0051-mobile-local-store-and-fill-index.md)） |
| `export/kek` | Argon2id の出力 | 書き出しの ID | パスワード付きの書き出し |
| `seal/key` | 封印する鍵 | なし | 1 回の封印の AES-256-GCM の鍵 |
| `seal/mark` | 封印する鍵 | なし | 1 回の封印の「鍵の印」 |

- `collection_key` からは導かず、封印の鍵のもととしてだけ使う。コレクションのマニフェストは署名なので、HMAC の鍵は不要である。
- `export_key` は OPAQUE の外で暗号化に使ってよい値である（[RFC 9807](https://www.rfc-editor.org/rfc/rfc9807) の 10.4 節）。そのまま使わず、必ずラベルを通す。
- `device_unlock_key`（[ADR-0052](../decisions/0052-autofill-extension-unlock-by-os-key.md)）は、端末が作る 32 バイトの乱数で、用途が 1 つしかない。導出を通さず、そのまま `seal` に渡す。文脈は `account-key-wrap` で、`object_id` に端末の ID と手段の名前を入れる。
- ラベルが必要な領域は、この表への追加を求める。自分の文書で作らない。

### 4.3 文脈の表（表 CTX）

封印の `external_aad = 決定的な CBOR の ["vault-ctx/1", format, suite, purpose, owner_id, vault_id, object_id, object_rev, key_epoch]`。当てはまらない所は `null`。

| `purpose` | `owner_id` | `vault_id` | `object_id` | `object_rev` | `key_epoch` |
| --- | --- | --- | --- | --- | --- |
| `item` | アカウントか組織 | ○ | 項目 | ○ | `null` |
| `item-key-wrap` | 同上 | ○ | 項目 | ○ | ラップする鍵の世代 |
| `account-key-wrap` | アカウント | `null` | 手段の ID | `null` | `ak_epoch` |
| `identity-key-wrap` | アカウント | `null` | 公開鍵ペアの指紋 | `null` | `ak_epoch` |
| `web-store-key-wrap` | アカウント | `null` | 端末の ID と、もとの AK の世代の配列 | `null` | `ak_epoch` |
| `local-record` | アカウント | ○ | 行の ID | `null` | `ak_epoch` |
| `export-part`（[ADR-0060](../decisions/0060-portable-encrypted-export.md)） | アカウント | `null` | 書き出しの ID、部分の番号、全体の数の配列 | `null` | `null` |
| `collection-key-box` | 組織 | コレクション | 受け取る人の指紋 | `null` | コレクションの世代 |
| `recovery-key-box` | 組織 | `null` | 受け取る人の指紋 | `null` | 回復の鍵の世代 |
| `device-transfer` | アカウント | `null` | 依頼の ID | `null` | `ak_epoch` |
| `manifest-header`・`roster`・`access-list` | アカウントか組織 | あれば○ | 文書の種類 | 文書の番号 | 世代か `null` |

復号側は、この値を**どこから取るか**で保護が決まる。

| 値 | 端末が取る場所 | サーバーが嘘をつくと |
| --- | --- | --- |
| `format`、`suite`、`purpose` | 呼び出すコード（定数） | 影響しない。ヘッダーの番号と違えば止まる |
| `owner_id` | 前に見た値。初めての端末では、サーバーの応答 | ラップ済みの鍵が開かない。初めての端末では、ラップ済みの鍵が開いたことが正しさの証拠になる |
| `vault_id`、`object_id`、`object_rev` | 認証したマニフェスト | 項目が開かない |
| `key_epoch`（コレクション） | 認証した名簿と権限の表 | ラップ済みの鍵が開かない |
| `ak_epoch` | 前に見た最大。初めての端末では、サーバーの応答 | **前に見た端末は拒否する。初めての端末は、古いラップ済みの鍵に気づけない** |

- 初めての端末が気づけないことは、ADR-0004 の「巻き戻しの検出」と同じ残存リスクである。

### 4.4 封印の形

共通鍵の封印は `COSE_Encrypt0`（[RFC 9052](https://www.rfc-editor.org/rfc/rfc9052) の 5.2 節、手順は 5.3 節）で、口は 1 組だけである（[ADR-0015](../decisions/0015-single-seal-function-with-key-mark.md)）。

| 部分 | 中身 | 出典 |
| --- | --- | --- |
| 保護されたヘッダー | `alg` = 3（A256GCM）、`crit`、塩（番号 -65537、32 バイト）、鍵の印（番号 -65538、32 バイト） | 3.1 節。-65536 より小さい番号は私用（[IANA の COSE の一覧](https://www.iana.org/assignments/cose/cose.xhtml)） |
| 保護しないヘッダー | `IV`（番号 5、12 バイトの乱数） | 3.1 節。長さは [RFC 9053](https://www.rfc-editor.org/rfc/rfc9053) の 4.1 節 |
| 暗号文 | AES-256-GCM の結果と、16 バイトの検査の値 | RFC 9053 の 4.1 節 |

- `crit` に 2 つの私用の番号を入れる。知らない実装が、印を見ずに開くのを防ぐ。
- **詰め**：中身の後ろに `0x80` を 1 つ置き、段（1〜64 KiB）まで 0 で埋める。NIST SP 800-38A の付録 A が例に挙げる形と同じである（[本文](https://csrc.nist.gov/pubs/sp/800/38/a/final)）。詰めは GCM の中に入るので、外から推測する手がかりにならない。項目だけに使い、ラップ済みの鍵には使わない。1 KiB の段階に入る中身は 1,023 バイトまで。
- **そのほかの形**

  | 用途 | 形 | 出典 |
  | --- | --- | --- |
  | 個人のマニフェストのヘッダー | `COSE_Mac0`、HMAC-SHA-256（番号 5）。付帯情報は表 CTX | RFC 9052 の 6.2 節・6.3 節、RFC 9053 の 3.1 節 |
  | コレクションのマニフェスト、名簿、権限の表、包み | `COSE_Sign1`、Ed25519（番号 -19） | RFC 9052 の 4.2 節・4.4 節、[RFC 9864](https://www.rfc-editor.org/rfc/rfc9864)、[RFC 8032](https://www.rfc-editor.org/rfc/rfc8032) の 5.1 節 |
  | 公開鍵でのラップ | `hpke_box = [format, suite, enc, ct]` | [ADR-0016](../decisions/0016-hpke-envelope-and-sender-authentication.md) |
  | ハッシュ（マニフェスト、名簿のチェーン、指紋） | SHA-256 | FIPS 180-4 |

- 署名の検証は、鍵と署名の符号化が正規形でなければ拒否する。小さい位数の公開鍵も拒否する。Ed25519 の実装は、この端の扱いが実装ごとに違うので、4 つの端末と `vault-ref` で同じ結果になることを、ベクトルで確認する（CR-08）。

**指紋と見比べの数字**

| 値 | 作り方 | 長さ |
| --- | --- | --- |
| 公開鍵の指紋 | `SHA-256(決定的な CBOR の ["vault-fp/1", suite, account_id, X25519 の公開鍵, Ed25519 の公開鍵])` | 32 バイト |
| 表示する指紋（[ADR-0031](../decisions/0031-invitation-and-fingerprint-entry.md)） | 上の値を整数と見て、10^30 で割った余りを 30 桁で出す | 約 99 ビット |
| マニフェストの見比べ（[sync-and-offline.md](sync-and-offline.md)） | ヘッダーのハッシュを整数と見て、10^10 で割った余りを 10 桁で出す | 約 33 ビット |

- 固定や署名には、いつも 32 バイトのすべてを使う。桁の数字は、人が比べる時だけに使う。
- 256 ビットの値の余りなので、偏りは無視できる大きさになる。短くしたことの強さは CR-07 で確認する。

### 4.5 例：1 件のパスワードを書く

個人保管庫の項目を直して、バージョンが 40 から 41 になった場面。中身は 600 バイト、AK の世代は 3。

| 順 | すること | 大きさ |
| --- | --- | --- |
| 1 | 中身を CBOR にし、`0x80` と 0 で 1,024 バイトに詰める | 600 → 1,024 |
| 2 | `item_key` を 32 バイトの乱数で作る | 32 |
| 3 | `seal(item_key, 文脈 = item・41・null)`。塩から封印の鍵と印を導き、GCM で封印する | 1,155 |
| 4 | `personal_wrap_key` を AK から導く（`ak/personal-wrap`） | — |
| 5 | `seal(personal_wrap_key, item_key, 文脈 = item-key-wrap・41・3)` | 162 |
| 6 | 送るもの：中身の封印と、鍵の封 | **1,317** |
| 7 | マニフェストの組とヘッダーを書き直し、一緒に送る | sync-and-offline の領域 |

中身 600 バイトに対し、送るのは 1,317 バイトで、そのうち詰めが 424、封印の印やヘッダーが 293 バイトである。README の 2 節の「約 1 KiB」は、詰めた後の中身の大きさに当たる。S1 の 3,800 万件では、封印の 2 つで約 50 GB になる。

サーバーがこの項目に、バージョン 40 の鍵の封印を付けて返したとする。端末は、認証したマニフェストから 41 を取り、文脈を組む。印は同じ鍵なので合うが、付帯情報が違うので GCM が失敗し、`E_AEAD` で止まる。古い中身と古い鍵の封印の組を返したときは、マニフェストのハッシュが合わず、復号前に止まる。

導出の値の例（AK を `00 01 … 1f`、`account_id` を `00 … 00 01` とした時。形を示すための値で、正式のベクトルは `suite-1-format` の Story で作る）。

| 値 | 結果（16 進） |
| --- | --- |
| `ak/personal-wrap` の `info` | `846b7661756c742d6b64662f3101…`（全部で 48 バイト） |
| `personal_wrap_key` | `19adf36e4e9d0197cec0dee74e27a9155aa306c70d10b099c469cb2ae974397f` |
| `identity_wrap_key` | `1c302c29b4d73c34949b653b05d8dda0b8086723539c9ea1cd19f60256cb37cf` |
| `personal_manifest_key` | `5e1ea49247c78df73d1b549b46fa5e3dafe24c14ffae789c30113581a43ed731` |

### 4.6 方式の組の入れ替え

`suite` は 1 つの番号で、暗号・導出・公開鍵・署名をまとめて示す。端末ごとの状態は次のように進む。交渉はしない（ADR-0004）。

```mermaid
stateDiagram-v2
    [*] --> Unknown
    Unknown --> ReadOnlyNew: 読めるバージョンを配り終えた
    ReadOnlyNew --> Writing: 書く番号を替えるバージョンを配る
    Writing --> Retiring: 次の番号に替わった
    Retiring --> MigrationOnly: 180 日以上たった
    MigrationOnly --> Removed: 残りを数えて PM と暗号担当が決める
    Removed --> [*]
```

| 状態 | 読む | 書く | 進める条件 |
| --- | --- | --- | --- |
| `ReadOnlyNew` | ○ | × | 最低バージョン（[ADR-0058](../decisions/0058-minimum-and-blocked-client-versions.md)）が、読めるバージョンに上がった |
| `Writing` | ○ | ○ | 外部のレビューが済んだ |
| `Retiring` | ○ | × | 端末が開いた時に、古い項目を 500 件ずつ書き直す |
| `MigrationOnly` | 移行の画面だけ | × | 残る利用者に通知した |
| `Removed` | × | × | 開けなくなる人数を見て、人が決める |

- 1 台だけ古いクライアントが残っても、`ReadOnlyNew` の間は困らない。`Writing` に進むと、その端末は読めない項目を「更新が必要」と出す。壊れたとは出さない（`E_SUITE_NEW` と `E_SUITE_OLD` を分ける）。
- 組み込みの許可リストに、番号ごとの状態を持つ。サーバーは状態を変えられない。
- 弱点が見つかって急ぐときも、`MigrationOnly` を飛ばさない。飛ばすと、暗号文を持つ人が締め出される。危険の通知と、サイトのパスワード変更の案内を先に出す。

### 4.7 アカウントの鍵のローテーション（`account_rekey`）

侵害の疑いのときに、AK と公開鍵ペアを替える（[ADR-0017](../decisions/0017-account-rekey-replaces-identity.md)）。途中で切れても、古い状態か新しい状態のどちらかになる。

```mermaid
sequenceDiagram
    autonumber
    participant U as 利用者
    participant C as 操作する端末
    participant S as account-api と sync-api
    participant D as ほかの端末
    participant A as 組織の管理者

    U->>C: 入れ替えを選ぶ
    C->>U: 残る手段と失う手段を表示し、マスターパスワードと 2 つ目の要素を求める
    C->>S: 認証をやり直す
    C->>S: 書き込みの予約（今の ak_epoch は 3）
    C->>C: 新しい AK と公開鍵ペアを作り、項目の鍵をラップし直す
    C->>U: 新しい回復コードを表示し、2 組を打って確認してもらう
    C->>S: 下書きを 500 件ずつ送る
    C->>S: 切り替え（新しいラップ済みの鍵、登録の記録、マニフェスト、封印し直した古い秘密鍵、ak_epoch 4）
    alt その間に別の端末が書いていた
        S-->>C: 409。増えた項目だけを追加して、もう一度
    else 受けた
        S-->>C: 切り替えた。古いラップ済みの鍵を消した
        C->>U: 古い回復コードの紙は、もう使えない
    end
    S-->>D: セッションを切る。重要な通知を出す
    D->>S: 古い世代の書き込み
    S-->>D: 409 ak_epoch_stale。ローカルの変更は残し、開き直しを求める
    S-->>A: メンバーの鍵が変わった
    A->>U: 電話か対面で、新しい指紋を比べる
```

- 10,000 項目の人で、送るのは鍵の封だけの約 1.6 MB である。中身は再送しない。
- 切り替えは、500 件ずつ置いた下書きの ID を指すだけにし、1 つのトランザクションを短くする。下書きは 24 時間で捨てる。
- ほかの端末の未送信の変更は、古い AK の `ak/local-store` で封印してある。端末は、ログインし直した後に、古いローカルのラップ済みの鍵を、前のマスターパスワードか生体で開き、変更を新しい鍵で封印し直す。**封印し直した変更、新しいローカルのラップ済みの鍵、観測した最大の `ak_epoch`、古いラップ済みの鍵の削除は、ローカルの 1 回の書き込みで行う。** 古いラップ済みの鍵を開けない人には、送っていない変更の件数を表示し、後で開くか、捨てるかを選んでもらう。古い AK をサーバーへ送らない。
- Web はローカルにラップ済みの鍵を持たない（[ADR-0048](../decisions/0048-web-client-containment.md)）。閉じた画面に残った未送信の変更を開けるように、**Web の端末ごとに、古い AK から導いた `ak/local-store` の鍵だけを、新しい AK で封印して 14 日残す**（`web_store_key_wraps`。2026-12-26 に決定）。古い AK そのものは残さない。
  - 前の入れ替えで残した鍵がまだあれば、それも新しい AK で封印し直す。期限は延ばさない。
  - 切り替えの時に、Web の端末の一覧が、始めた時と変わっていたら 409 でやり直す。間に入ったブラウザの分が抜けるためである。
  - Web は、ログインし直した後に残っていた変更を開き、一覧で表示する。本人が選んだものだけを、新しい鍵で封印して送る。入れ替えの理由が漏えいなら、本人のものでない変更が混ざっていることもありうる。残した鍵は、新しい変更の封印には使わない。
  - 送るか捨てるかを選び終えたら、その端末の行を消す。14 日を過ぎたら件数だけを表示し、捨ててもらう。実行前の画面に、この期限を書く。
- **古い公開鍵ペアは、消さずに残す。** 組織の鍵の箱は、古い公開鍵にあてて作ってある。古い秘密鍵を、新しい AK から導いた `identity_wrap_key` で封印し直し、切り替えと一緒に置く。使うのは、その箱を開く時と、所有者が自分の新しい指紋を名簿に書く時だけである。新しい箱の宛先にも、ほかの署名にも使わない。古い公開鍵にあてた箱がなくなり、名簿に新しい指紋が載ったら消す。
- 組織のコレクションは、名簿に新しい指紋が載り、鍵の世代が上がるまで、読めるが書けない。手順は [organizations-and-sharing.md](organizations-and-sharing.md) の 4.3 節にある。実行前に通知する。

> 2026-12-24 の注記：前と変えた点は 3 つ。(1) ほかの端末が封印し直す時の、書き込みの分け方を決めていなかった。新しい `ak_epoch` だけを先に覚えて止まった端末は、自分の古いラップ済みの鍵を拒否し、送っていないパスワードが開けなくなった。(2) 切り替えで、古い秘密鍵を消していた。本人だけが開ける仕事用と、所有者が 1 人の組織のコレクションは、再ラップできる人がいないまま、誰にも開けなくなった。(3) 新しい回復コードを表示する時を決めていなかった。切り替え後に表示すると、その間に止まった人の紙は、もう何も開かず、そのことも伝わらない。

### 4.8 理由コード（表 ERR）

端末が記録し、件数だけを送る（NFR-012）。項目の ID、鍵の印、中身を送らない。「調べる」は、1 件でも原因を調べることを示す。

| コード | 起きたこと | 端末の振る舞い | 調べる |
| --- | --- | --- | --- |
| `E_FORMAT` | CBOR が決定的な形でない、知らないヘッダー、長さの違い | その項目を取り込まない | ○ |
| `E_SUITE_NEW` | 知らない新しい番号 | 「更新が必要」 | — |
| `E_SUITE_OLD` | 廃止した番号 | 移行の画面へ | — |
| `E_KEY_MARK` | 鍵の印が合わない | 復号しない。鍵の世代が違う時は取り直す | ○（取り直しても続くとき） |
| `E_AEAD` | GCM の検査の失敗 | 取り込まない。前の値を残す | ○ |
| `E_PAD` | 詰めの形の違い（GCM は合った） | 取り込まない | ○（クライアントの欠陥の疑い） |
| `E_SIG` | 署名の失敗、資格情報のない署名者 | 取り込まない。警告を出す | ○ |
| `E_MAC` | マニフェストの HMAC の失敗 | 取り込まない。警告を出す | ○ |
| `E_HPKE` | 公開鍵でのラップが開かない | 使わない。前の世代で読み続ける | ○ |
| `E_EPOCH_OLD` | 見た最大より古い `ak_epoch`・世代 | 拒否する。警告を出す | ○ |

- **ほかの表との関係**：この表は、封・署名・ラップ済みの鍵の 1 つを開いた結果である。取り込むかの判断は、[sync-and-offline.md](sync-and-offline.md) の DT-SYNC-002 と、[organizations-and-sharing.md](organizations-and-sharing.md) の DT-SHARE-001 が行い、別の理由コードを付ける。端末は両方を記録する。`E_MAC`・`E_SIG` は `manifest_auth`（名簿なら `roster_signer`、包みなら `wrap_signer`）に、`E_AEAD`・`E_PAD`・`E_KEY_MARK` は `item_decrypt` に、`E_EPOCH_OLD` は `wrap_epoch` に当たる。サーバーが返す `base_rev_stale`・`ak_epoch_stale` は、検証の失敗に数えない。
- 利用者には、コードではなく「この項目は、改ざんか破損の疑いがあるため開けません」と、前の値の有無を表示する。
- 失敗した後に、別の鍵・別の形・付帯情報なしで再試行する分岐を作らない（AGENTS.md）。

## 5. 障害のときの振る舞い

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| 乱数の API が失敗する | 戻り値 | 封印を作らず、書き込みを拒否する。弱い乱数に替えない | OS とブラウザの状態を案内する |
| 端末の欠陥で、間違った封印を書いた | 書いた直後に、別の経路（`open`）で開いて比べる | 送らずに止める。ローカルの入力は残す | 欠陥を直したバージョン |
| サーバーの保存の破損 | マニフェストのハッシュ、GCM | その項目だけを取り込まない | 別の端末のローカルのコピーから再送する |
| `account_rekey` の途中の切断 | 切り替えの応答がない | 現在の `ak_epoch` を再照会し、どちらの状態かを確認する。どちらの回復コードの紙が使えるかも伝える | 下書きが残っていれば続ける |
| 復旧で `account_rekey` を失った | サーバーの `ak_epoch` が、手元か `narrowing_journal` の値より小さい | 手元は使い続ける。再送は止め、理由を出す | 開ける端末で、もう一度入れ替える。`ak_epoch` は、ローカルと記録の大きいほうに 1 を足す（[ADR-0079](../decisions/0079-osaka-warm-standby-and-reopen-order.md)） |
| 使うライブラリの脆弱性 | 依存関係の検査、[ADR-0076](../decisions/0076-vulnerability-intake-and-disclosure.md) の受付 | 影響する `suite` と場面をこの文書の表から出す | 直したバージョン。形が変わるなら新しい `suite` |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| 1 つの封印の鍵での暗号化 | 1 回 | ADR-0015 |
| 1 つのラップ用の鍵での封 | 上限を置かない。塩が 256 ビットなので、重なりは起きないとみなす | CR-02 で確認する |
| 1 項目の中身 | 65,535 バイト（64 KiB の段階から詰めの 1 バイトを引く） | ADR-0004 |
| CBOR の入れ子の深さ／1 つの文書の大きさ | 8／1 MiB | 解析の暴走を止める（仮） |
| `account_rekey` の下書き | 500 件ずつ、24 時間 | [ADR-0032](../decisions/0032-member-removal-and-staged-rekey.md) にそろえる |
| 廃止の猶予 | 180 日以上（仮） | ADR-0004 |

## 7. セキュリティ

- **メモリ**：鍵の型は、表示・記録・複製ができないものにし、捨てる時に上書きする。WebAssembly では完全には保証できない（[ADR-0010](../decisions/0010-unlocked-state-and-lock.md)）。
- **定数時間**：印、HMAC、詰めの比較は定数時間で行う。AES の計算は、CPU の支援がない端末での時間の漏れを `crypto-library-review` で確認する。
- **口の形**：`vault-core` は、鍵のバイト列を返す関数を持たない。画面へ返すのは、`use_item` の結果か、`reveal_item` の値だけ（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- **ライブラリの状態**：`opaque-ke` の最新は 5.0.0-pre.0（2026-11-13）で、依存関係の脆弱性（RUSTSEC-2026-0387）を直しているが、正式なリリースではない。NCC Group の監査は v0.5.0 を対象にした 2021-06 のもので、現在のコードの監査ではない（[README](https://github.com/facebook/opaque-ke)、[CHANGELOG](https://github.com/facebook/opaque-ke/blob/main/CHANGELOG.md)、2026-12-23 に確認）。採否は `crypto-library-review` で決める。
- **量子計算機**：現在の公開鍵でのラップは、コピーを取っておいて後で開く攻撃に弱い。個人の保管庫は共通鍵だけなので、この影響は、共有と端末の承認に限られる。

### 7.1 暗号のレビューで確認する箇所（表 CR）

独立したレビューの依頼書の元にする。**どれも「未実施」であり、合格したものはない。** この節が一覧の正本である。CR-11〜CR-17 の中身は [login-and-sessions.md](login-and-sessions.md) の 7.1 節、CR-21〜CR-24 は [recovery.md](recovery.md) の 7.1 節にある。**すべての行のレビューが終わり、重大な指摘が直るまで、E2・E3・E8・E9 を受け入れない**（[quality.md](../quality.md) の 2.1 節）。

| # | 組み合わせた箇所 | 確認してほしいこと | 破れたときの影響 |
| --- | --- | --- | --- |
| CR-01 | ラベルと文脈の符号化（ADR-0014） | 用途が重ならないか。`suite` を `info` に入れる形で足りるか | 鍵の用途の混ざり |
| CR-02 | HKDF の塩を封ごとに替え、1 つのラップ用の鍵を長く使う（ADR-0015） | 多数の封での安全の余裕。塩をサーバーが書き換えられること（RFC 5869 の 3.4 節） | 全項目 |
| CR-03 | 鍵の印（ADR-0015） | 鍵への束縛として十分か。印が、推測の手がかりや、同じラップ済みの鍵の結びつけを増やさないか | 鍵の取り違え、推測の加速 |
| CR-04 | HPKE の Base と Ed25519 の署名の組（ADR-0016） | 署名の対象、受け取る人の結び方、署名の付け替え | 共有の全項目 |
| CR-05 | 文脈を HPKE の `info` と署名の両方に入れること | 2 つの文脈が食い違う余地 | 同上 |
| CR-06 | `account_rekey` の順序（ADR-0017） | 古い鍵で作った封やマニフェストが、新しい世代で受け入れられないか。古い公開鍵ペアを、箱を開く時と、所有者が名簿に書く時のために残してよいか。Web の端末ごとの `ak/local-store` の鍵を、新しい AK で封印して 14 日残してよいか（2026-12-26 に追加） | 入れ替えの無効化 |
| CR-07 | 30 桁の指紋と 10 桁の見比べ | 短くした値で、すり替えを作る費用 | 公開鍵のすり替え |
| CR-08 | Ed25519 の確認の端の扱い | 実装の間の違い | 端末ごとの判断の違い |
| CR-09 | 項目の文脈（`object_rev` とマニフェストのハッシュ） | ADR-0007 のマニフェストと合わせて、巻き戻しと入れ替えをすべて見つけられるか | 古いパスワードの提示 |
| CR-10 | OPAQUE の `export_key` から AK までの経路（RFC 9807 の 10.4 節） | HKDF-SHA-512 の出力を HKDF-SHA-256 に入れる形。ADR-0003 の Argon2id の値の変更 | 個人の全項目 |

ほかの領域で組み合わせた箇所。同じく、どれも「未実施」。

| # | 組み合わせた箇所 | 確認してほしいこと | 破れたときの影響 | 対象の Epic |
| --- | --- | --- | --- | --- |
| CR-31 | 3 段のマニフェストとヘッダーのチェーン（[ADR-0024](../decisions/0024-manifest-header-chain-and-buckets.md)） | 組の表とヘッダーの結び方。項目の欠落・巻き戻し・分岐をすべて見つけられるか | 古い値の提示、項目の隠し | E2、E4 |
| CR-32 | `restore_epoch` と、ローカルのチェーンの追記（[ADR-0026](../decisions/0026-resend-after-restore-epoch.md)） | 悪意のあるサーバーが「復旧した」と言って、端末に巻き戻しを受け入れさせられないか | 同上 | E4 |
| CR-33 | 新しい端末の最初のログイン（[ADR-0002](../decisions/0002-key-hierarchy-and-server-knowledge.md)） | 古い包み、低い `ksf_id`、古いマニフェストを見分けられない穴。許可リストと 10 桁の見比べで足りるか | 個人の全項目の古い状態 | E3 |
| CR-34 | 名簿の起点の固定と、両方向の照合（[ADR-0029](../decisions/0029-signed-roster-chain.md)、[ADR-0031](../decisions/0031-invitation-and-fingerprint-entry.md)） | 起点の置き換え、別の組織への取り違え、片方だけの照合の扱い | 共有の全項目 | E8 |
| CR-35 | 役割の変更の署名（ADR-0029） | 前の名簿の役割で判断する形に、権限を上げる方法がないか | 同上 | E8 |
| CR-36 | 締めと、下書きの切り替え（[ADR-0032](../decisions/0032-member-removal-and-staged-rekey.md)） | 脱退した人の署名を締め後に通せないか。脱退した人が抜けた後に署名した権限の表を、残る人が見直して署名し直す形（DT-SHARE-001 の行 9a）で足りるか。2 つの世代が混ざらないか。切り替えまでのウィンドウの説明が正しいか | 脱退した人への漏れ | E8 |
| CR-37 | 組織の回復の再ラップと、脱退した人の仕事用の引き継ぎ（[recovery.md](recovery.md) の 4.4 節の DT-REC-004、4.6 節） | 回復の鍵で開き、新しい世代で渡す順に、すり替えの余地がないか。`manage` の人が残らない時だけ、回復の管理者の署名を受け入れる例外の案を認めてよいか。忘れた本人に、回復の管理者が古い鍵を渡すだけの形（行 2）で、本人の端末が偽の鍵や古い名簿を受け入れないか。**確認するまで実行を出さない**（DOC-075、DOC-093） | 仕事用項目と、`manage` の人がいない共有の項目 | E9 |
| CR-38 | 書き出しのファイルの分けた部分の結び方（[ADR-0060](../decisions/0060-portable-encrypted-export.md)） | 部分の抜き取り・並べ替え・別のファイルとの混ぜを見つけられるか。ファイルのパスワードの強さ | 書き出した全項目 | E10 |
| CR-39 | OS の鍵の保管での包みと、入力用索引（[ADR-0051](../decisions/0051-mobile-local-store-and-fill-index.md)、[ADR-0052](../decisions/0052-autofill-extension-unlock-by-os-key.md)） | `device_unlock_key` の条件と、索引の鍵の分け方 | 端末内の全項目 | E6 |
| CR-40 | `storage.session` に AK を置く例外（[ADR-0046](../decisions/0046-extension-key-holding-context.md)） | 置いてよいか。`vault-core` に鍵のバイト列を返す口を追加することになる影響。**承認されるまで使わず、鍵を持つ所が止まったら施錠する**（DOC-076） | 解錠中の全項目 | E5 |

E4・E5・E6・E9（CR-37）・E10 では、この表で対象にした行のレビューが終わるまで、その行の機能を出さない。レビューの回と範囲の分け方は、`crypto-review-package` で決める。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| PROP-KEY-001 | 性質 | 任意の操作の列で、サーバーへ送ったバイト列に、AK・KEK・`item_key`・平文の目印が現れない |
| PROP-KEY-002 | 性質 | 異なる（ラベル、文脈）の `info` が、必ず異なる |
| PROP-KEY-003 | 性質 | `account_rekey` の後の個人の書き込みと、世代が上がった後のコレクションの書き込みは、古い AK から導ける鍵の集合では開かない |
| PROP-KEY-004 | 性質 | 任意の `account_rekey` と切断の列で、入れ替え前に開けて、今も権限のあるものは、本人の端末で開く。閉じた Web の画面に残る未送信の変更は、入れ替えから 14 日の間に限る |
| PROP-FMT-001 | 性質 | 封印の任意の 1 ビットの変更で、必ず失敗する |
| PROP-FMT-002 | 性質 | 表 CTX の任意の 1 つの値の変更で、必ず失敗する |
| PROP-FMT-003 | 性質 | 任意の 2 つの異なる鍵で、同じ塩でも印が一致しない（試す数の中で） |
| PROP-FMT-004 | 性質 | 公開鍵でのラップの、渡す人・受け取る人・世代・組織の任意の変更で、必ず失敗する |
| PROP-FMT-005 | 性質 | 符号化して解析すると元に戻る。決定的でない符号化はすべて拒否する |
| DT-CTX-001 | 決定表 | 表 CTX のすべての行で、組み立てたバイト列が固定のベクトルと一致する |
| DT-ERR-001 | 決定表 | 表 ERR のすべての行で、決まったコードと振る舞いになる |
| DT-SUITE-001 | 決定表 | 4.6 節の状態 × 読む・書く |

- **固定のベクトル**：ラベルごと、purpose ごと、理由コードごとに 1 つ以上。正しい例と壊れた例を同じファイルに置く。4 つの端末の成果物で流す。
- **`vault-ref`**：別の言語と別の暗号のライブラリで、この文書だけを読んで書く。`vault-crypto` のコードを見ない。見ると、同じ誤りをコピーする。
- **ファジング**：`COSE_Encrypt0`・`COSE_Sign1`・`COSE_Mac0`・`hpke_box`・詰めの解析。
- **`evil-server`**：項目の入れ替え、バージョンの違う鍵の封印、古い `ak_epoch`、知らない `suite`、印の書き換え。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E2 | `suite-1-format` | 表 LBL・CTX・ERR、`seal`・`open`、固定のベクトル（ADR-0014、ADR-0015） |
| E2 | `account-key-wraps` | AK、手段ごとの封 |
| E2 | `hpke-box-and-sign` | 公開鍵でのラップと署名（ADR-0016）。**新しい候補** |
| E2 | `vault-ref` | この文書だけから書く、別の実装 |
| E2 | `evil-server-base` | 暗号文、方式、世代の嘘 |
| E2 | `crypto-review-package` | 表 CR と、鍵の図、表 LBL・CTX をまとめた依頼書。**新しい候補** |
| E3 | `account-rekey` | 入れ替えの下書きと切り替え（ADR-0017）。**新しい候補** |

## 10. 未解決の問い

- HPKE の新しい文書（[draft-ietf-hpke-hpke-06](https://datatracker.ietf.org/doc/draft-ietf-hpke-hpke/)、RFC 9180 を置き換える予定）は、2026-12-23 の時点で RFC Editor の列にある。RFC になった時に、参照を替えるか。耐量子の組は別の文書（[draft-ietf-hpke-pq-05](https://datatracker.ietf.org/doc/draft-ietf-hpke-pq/)、作業部会の草案）で、まだ RFC にならない。Base と PSK の形は残るので、`suite` 1 のバイト列は変わらない見込み（要確認）。
- NIST は SP 800-38D（GCM）を改める準備をしている。2 回目の意見の募集は 2026-06-01 から 07-31 までで、96 ビットより短い検査の値をやめることと、広いブロックの GCM を追加することを挙げる。文書の草案はまだない（[CSRC のページ](https://csrc.nist.gov/pubs/sp/800/38/d/r1/2prd)、2026-12-23 に確認）。`suite` 1 の検査の値は 128 ビットなので、今は変えない。月 1 回の標準の見直しに入れる。
- 10,000 項目の封印を開く時間（HKDF が 1 項目に 4 回）。`suite-1-format` で計る。
- 封印した値の大きさと時刻から、項目の種類を当てられる度合い。段階で隠すのは中身の長さだけである。

### 未決の問い（intent へ）

なし。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2 節の PROP-KEY・PROP-FMT を、この文書の番号付きの ID に分ける。`DT-CTX-001`・`DT-ERR-001`・`DT-SUITE-001` を足す。
- 2.1 節のゲートの「対象」に、表 CR（CR-01〜CR-10、CR-11〜、CR-21〜）を入れる。

**runbooks**

- 計画の `decrypt-failure-spike.md`：表 ERR のコードごとに、疑うもの（クライアントの欠陥、保存の破損、悪意）と、公開を止める基準。
- [vault-store-breach.md](../runbooks/vault-store-breach.md)：利用者に `account_rekey` を勧める条件。コピーには効かないことも書く。

**data-model**

| 表・ローカルの状態 | 主な列 |
| --- | --- |
| `key_wraps` | `account_id`、`wrap_id`（手段の ID）、`method`（`password`・`passkey`・`recovery`）、`ak_epoch`、`sealed_account_key`、`created_at`。`(account_id, wrap_id)` で一意 |
| `identities` | `account_id`、`fingerprint`、`ak_epoch`、`sealed_private_keys`。`(account_id, fingerprint)` で一意。前の組も残す（4.7 節） |
| `public_identities` | `fingerprint`、`account_id`、`x25519_pub`、`ed25519_pub`。替えた後も残す |
| `accounts`（追加する列） | `ak_epoch`、`suite_write` |
| `rekey_drafts`・`rekey_draft_items`（コレクションの世代の更新と同じ表） | `draft_id`、`vault_id`、`kind`、`from_epoch`、`expires_at`。行ごとに `object_id`、`object_rev`、`sealed_item_key` |
| `vault_items`（追加する列） | `suite`、`format`、`sealed_content`、`object_rev` |
| `item_key_wraps`（追加する列） | `sealed_item_key`、`object_rev`、`key_epoch` |
| 端末内 | `max_ak_epoch`、`local_wrap`（塩、KDF の番号、封印）、固定した自分の指紋 |
