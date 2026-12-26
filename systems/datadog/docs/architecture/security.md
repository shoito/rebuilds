# Security: Datadog

脅威モデル（キーの漏えい、ログの中のシークレット、組織をまたぐクエリの漏れ、悪意のあるエージェント、乗っ取られた連携）、信頼境界、暗号化と鍵の置き方、アプリシークレット、本システムの監査、データのライフサイクル（保持、解約、削除請求、法的な保全）、ログの PII の扱い（L1）、社内の運用者のアクセス、セキュリティの試験とインシデントへの対応を決める。法務の判断が必要なもの（L1・L3・L5・L6・L7）は枠だけを作り、結論を出さない。

| ADR | 決定 |
| --- | --- |
| [0056](../decisions/0056-encryption-keys-and-secrets.md) | 転送中は TLS 1.2 以上（取り込みとクエリの内部の経路を含む）。保存時は、データの種類ごと・リージョンごとのカスタマー管理の KMS の鍵（テレメトリー、アーカイブ、MSK、Aurora、監査、シークレット、キャッシュ）。S3 はバケットキー。インスタンスの NVMe はハードウェアの暗号化に任せ、ヘッドのチェックポイントは S3 の鍵で守る。組織ごとの鍵（BYOK）は MVP で持たない。アプリシークレット（Webhook の署名、通知の連携の資格情報、マスクの HMAC の鍵）は、東京と大阪のどちらの鍵でも復号できる形で置き、新旧の 2 つを並べて回す |
| [0057](../decisions/0057-data-lifecycle-and-deletion-framework.md) | 保持期間は `retention_policies` の 1 つの表で持ち、`compactor` がカタログを先に「削除中」にしてから消す。解約は 30 日の猶予の後に `tenant_id` の接頭辞ごと消し、S3 の古いバージョン（7 日）と大阪の複製を含めて消えたことを確認して記録する。個人データの削除請求はトゥームストーンと書き直し（[ADR-0036](../decisions/0036-personal-data-deletion-tombstones.md)）で、期限は法務の L5 の後。法的な保全は組織の単位で削除を止める |
| [0058](../decisions/0058-untrusted-senders-egress-and-operator-access.md) | 取り込みの送り手（エージェント、OTLP）は信頼しない。取り込みのキーは書き込みだけで読めず、漏れたときの被害を「データの注入と量の消費」に限る。外への送信（通知、Webhook、オンコールの連携）は egress のサブネットの専用送信の部品だけから出し、SSRF を拒否する。社内の運用者は、利用者のテレメトリーを日常の権限で読めず、読むときは組織の許可（サポートの許可）と JIT と監査の 3 つを要する |
| [0067](../decisions/0067-org-data-export.md) | 組織の設定とテレメトリーの書き出しを 1 つの非同期ジョブで持つ。設定は公開 API と同じ JSON のバンドル、テレメトリーは信号・期間・条件を選んで Parquet と JSON Lines で書き、同じクエリの経路とデータのアクセスの制限を通す。権限は管理者だけ、結果は 7 日で消す |

前提：組織とセルと鍵の先頭の `tenant_id`（[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)）、データのアクセスの制限（[ADR-0051](../decisions/0051-roles-permissions-and-data-access-restrictions.md)）、キーの形式と失効（[ADR-0015](../decisions/0015-key-format-validation-and-revocation.md)）、PII のマスク（[ADR-0031](../decisions/0031-pii-scrubbing-before-routing.md)）、保持の層（[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)）。アカウントとネットワークは [infrastructure.md](infrastructure.md)、利用者に表示する監査ログは [tenancy-and-rbac.md](tenancy-and-rbac.md) の 8 節にある。

## 1. 目標と前提

- **守るもの**：利用者のテレメトリー（メトリクスの値とタグ、ログの本文、スパンの属性）、組織の設定、キーと資格情報、アラートが届くこと。
- **目標**：
  - 他の組織・制限外のデータが、どの経路にも届かない（NFR-007、K7）。
  - 取り込みのキーが漏れても、データは読まれない。
  - ログ・トレースに混ざった個人データとシークレットは、マスクの規則に当たれば、どこにもマスクの前の形で残らない（intent の「守るべき振る舞い」）。
  - 社内の運用者が、利用者のテレメトリーを日常の権限で読めない。
  - 保持期間を過ぎたデータ、解約した組織のデータを、決めた期限までに確実に消す。
- **前提**：物理の保存と AWS の基盤は AWS の責任の範囲。暗号化はサーバー側（KMS）。利用者のホストでのシークレットの扱いは利用者の責任で、エージェントは送る前に消すツールを持つ（4.2 節）。

## 2. 信頼境界

```mermaid
flowchart LR
    subgraph Untrusted["信頼しない"]
        AG["<brand>-agent、OTLP の送り手<br/>（取り込みのキー）"]
        UI["Web の画面<br/>（セッション）"]
        AU["公開 API・Terraform<br/>（アプリケーションキー）"]
        RX["通知の先<br/>（チャット、Webhook、オンコール）"]
    end
    subgraph Edge["エッジ"]
        NLB["intake の NLB（TLS の終端）"]
        CF["CloudFront＋WAF<br/>app・api"]
    end
    subgraph Prod["本番のアカウント"]
        GW["intake-gateway<br/>（キー、上限）"]
        API["api・web-bff"]
        DP["データプレーン<br/>（MSK、インジェスター、クエリ）"]
        NT["notifier<br/>（復号、署名）"]
        EG["egress のサブネット<br/>notifier-egress"]
        DB[("Aurora（RLS）・S3（SSE-KMS）")]
    end
    subgraph Selfmon["自己監視のアカウント"]
        SM["AMP・CloudWatch・canary"]
    end
    AG -->|"TLS、書き込みだけ"| NLB --> GW --> DP
    UI -->|TLS| CF --> API --> DP
    AU -->|TLS| CF
    API --> DB
    DP --> DB
    DB --> NT -->|"署名済みのリクエスト"| EG -->|"許可した宛先だけ、SSRF の拒否"| RX
    DP -.->|"自己の計測だけ（利用者のデータなし）"| SM
```

| 境界 | 対策 |
| --- | --- |
| 送り手 → 取り込み | TLS（NLB で終端）、取り込みのキー（書き込みだけ）、本文の大きさ・展開の比率・タグ・ウィンドウの上限、割り当て（[ADR-0011](../decisions/0011-intake-gateway-pipeline-and-watermark-ticks.md)、[ADR-0012](../decisions/0012-intake-quota-coordination.md)） |
| 画面・API → 管理プレーン | CloudFront＋WAF、セッション・アプリケーションキー、`can()`、RLS（[ADR-0051](../decisions/0051-roles-permissions-and-data-access-restrictions.md)） |
| 管理プレーン → データプレーン | `RestrictedIr` だけを受ける（[ADR-0007](../decisions/0007-query-language.md)、ADR-0051）。サービスの間は mTLS |
| データプレーン → 外 | 外への経路を持たない（[ADR-0058](../decisions/0058-untrusted-senders-egress-and-operator-access.md)） |
| 管理プレーン → 通知の先 | `notifier` が復号と署名を行い、egress の `notifier-egress` が宛先を確認して送る。`notifier-egress` は、鍵も内部への経路も持たない（[notifications-and-integrations.md](notifications-and-integrations.md) の 8 節） |
| 本番 → 自己監視 | 自己の計測（ID と数と理由コード）だけを送る。自己監視のアカウントは本番に依存しない（[observability.md](observability.md)） |
| 運用者 → 本番 | JIT、人のロールにテレメトリーの読み出しと復号を与えない（8 節） |

## 3. 脅威モデル

### 3.1 取り込みのキーの漏えい

取り込みのキーはエージェントの設定・コンテナイメージ・CI のログ・公開リポジトリから漏れやすい。

| 脅威 | 対策 |
| --- | --- |
| 漏れたキーでデータを読む | 取り込みのキーは書き込みだけ。読み出しの API はアプリケーションキーかセッションだけを受ける。ゲートウェイは読み出しの経路を持たない |
| 偽のデータを注入して、グラフとアラートを誤らせる | 組織が気づけるように、キーごとの取り込みの量・送信元の IP の数・ASN・新しい系列数を指標にし、急な変化を組織の管理者に通知する（キーの使用の異常）。キーをホストのグループ・環境ごとに分けることを画面で勧める（組織あたり 50 本。[ADR-0015](../decisions/0015-key-format-validation-and-revocation.md)） |
| 量を使い切らせる（割り当て・費用） | 割り当てで 429（[ADR-0012](../decisions/0012-intake-quota-coordination.md)）、系列の上限（[ADR-0006](../decisions/0006-cardinality-policy.md)）、費用の上限（[usage-and-billing.md](usage-and-billing.md) の 7 節）。漏れたキーで生じた超過の扱いは**法務の確認待ち：L7**（利用規約） |
| 公開リポジトリへの漏えい | キーの形式（`<brand>_ik_`＋チェックサム）をシークレットスキャンの提携に登録する。通報を受けたら、組織に通知し、24 時間後に自動で失効する（組織が「すぐ失効」「残す」を選べる）。すぐに失効しないのは、本番のエージェントが止まって監視が切れるのを避けるため |
| 失効の遅れ | 60 秒（[ADR-0015](../decisions/0015-key-format-validation-and-revocation.md)）。Aurora の停止の間は既知の有効なキーを 15 分まで受けるので、失効が最大 15 分遅れる。漏えいの被害が書き込みだけなので、この遅れを受け入れる（ADR-0015 の「security.md で受け入れを確認する」への答え） |

アプリケーションキー（読み出しができる）の漏えいは、スコープ、期限（既定 1 年）、送信元の IP の範囲、持ち主の権限との積（[ADR-0052](../decisions/0052-identity-sso-scim-keys-and-audit-trail.md)）で被害を絞る。シークレットスキャンの通報では、アプリケーションキーは**すぐに**失効する（書き込みのキーと違い、読まれる被害が大きい）。

### 3.2 ログの中のシークレットと個人データ

| 脅威 | 対策 |
| --- | --- |
| 利用者のアプリケーションが、パスワード・トークン・カード番号をログに書く | `log-processor` のマスクの規則（`secret_key`、`jwt`、`credit_card` など。[ADR-0031](../decisions/0031-pii-scrubbing-before-routing.md)）を、索引・アーカイブ・ライブテールの前に適用する。シークレットの種類（キー、JWT）は既定で有効にする（個人データの種類の既定は法務の L1） |
| マスクの前の値が `logs-raw`・エラーのログに残る | `logs-raw` の保持を 24 時間にし、`log-processor` の外へ出さない（[ADR-0002](../decisions/0002-intake-log-on-msk.md)）。本システム自身のログに値を出さない（lint とログの抜き取りの走査、[observability.md](observability.md) の 2 節） |
| エージェントが送る前に消したい | エージェントに送る前のマスクの規則（ファイルのログ、OTLP の受け口）を持つ。既定で、本システムのキーの形式と、よく知られたシークレットの形式（クラウドの鍵の接頭辞など）を消す（[intake-and-agent.md](intake-and-agent.md)） |
| トレースの属性（HTTP のヘッダー、SQL の文） | スパンの属性にも同じマスクを適用する（[traces-and-sampling.md](traces-and-sampling.md)） |
| メトリクスのタグに個人データ（利用者の ID、メールアドレス） | タグはマスクしない（系列キーが変わる）。画面と文書で、タグに個人データを入れないことを勧める。タグの値を消す削除請求は 6.4 節 |

### 3.3 組織をまたぐクエリの漏れ

[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md) と [ADR-0051](../decisions/0051-roles-permissions-and-data-access-restrictions.md) の保護に加えて、次を置く。

| 経路 | 対策 |
| --- | --- |
| クエリの IR | `tenant_id` を認証のコンテキストからだけ入れる。`RestrictedIr` の型。実行側で `tenant_id` と制限の節を確認し直す |
| 結果のキャッシュ | 鍵に `tenant_id`・制限のハッシュ。キャッシュの値にも `tenant_id` を入れ、読んだ側で鍵と比べる（鍵の衝突・誤りに備えた 2 重の確認） |
| インジェスター・読み手の内部 | 系列の索引・ブロックは組織ごと。複数の組織のデータを 1 つのファイルに混ぜない（ADR-0003）。読み手はリクエストの `tenant_id` と、ブロックのヘッダーの `tenant_id` を比べ、違えば読まずにアラート |
| 補完・ファセット・サービスマップ・ライブテール | 同じ述語（ADR-0051） |
| 通知の本文 | モニターの評価の主体の制限の中の値だけ（ADR-0051） |
| エラーの応答、時間 | 他の組織・制限外の指標・索引の有無で、応答の形式と時間を変えない（「結果 0」で返す） |
| 本番での確認 | 応答の監査（[runbooks/](../runbooks/README.md) の 1 節の「分離」）。不一致 1 件で SEV1 の候補 |

### 3.4 悪意のあるエージェント・送り手

送り手は取り込みのキーを持つ利用者自身か、乗っ取られたホストである。

| 脅威 | 対策 |
| --- | --- |
| 解析の脆弱性（OTLP、StatsD、JSON、圧縮） | ゲートウェイは Rust。解析器をファジングする（[quality.md](../quality.md) の 2.2 節）。展開は流しながら、展開の後の大きさの上限（5 MB）と比率の上限で打ち切る（展開の爆弾） |
| 本文で `tenant_id`・他の組織を名乗る | 本文の `tenant_id`・組織のタグを使わない（ADR-0003）。`<brand>.*` の予約の名前空間の指標・タグは、取り込みで拒否する（本システムが作るものと区別する） |
| 時刻の悪用（遠い未来・過去） | 受け付けのウィンドウの外を拒否する（[ADR-0004](../decisions/0004-tsdb-storage-engine.md)） |
| カーディナリティの爆発で同じシャードの他の組織を巻き込む | 系列の上限と作成のレート制限（ADR-0006）、割り当て |
| 画面での注入（ログの本文の HTML・スクリプト、ANSI のエスケープ、CSV の式） | 画面はすべての利用者の値をテキストとして描く（`innerHTML` を使わない lint）。厳しい CSP。CSV の書き出しは `=`・`+`・`-`・`@` で始まる値を引用する |
| 利用者のエージェントの更新の乗っ取り | エージェントのパッケージとイメージに署名し、更新マニフェストを署名する（[delivery.md](delivery.md) の 5 節） |

### 3.5 乗っ取られた連携

MVP の連携は、外への通知（メール、チャットの受信の Webhook、汎用の Webhook、オンコールのサービス）と、オンコールのサービスからの解決の同期（受信）である。クラウドの統合（利用者の AWS のアカウントを読む）は MVP に含めない。

| 脅威 | 対策 |
| --- | --- |
| 通知の先が乗っ取られ、アラートの本文から利用者のデータが漏れる | 本文の既定は、モニターの名前・状態・値・リンク。ログの抜粋を入れるかは**法務の確認待ち：L2**。本文の変数はモニターの評価の主体の制限の中だけ |
| Webhook の宛先で内部のネットワークを狙う（SSRF） | 送信だけを行う `notifier-egress` を egress のサブネットに置き、VPC エンドポイントと内部への経路を持たせない。送信の直前に名前を引き、私的・リンクローカル・メタデータのアドレスへの接続を拒否する（[ADR-0058](../decisions/0058-untrusted-senders-egress-and-operator-access.md)） |
| 連携の資格情報（チャットの Webhook の URL、オンコールの連携の鍵）の漏えい | Aurora に、`kms-secrets` でのエンベロープ暗号化で持つ。画面とログに出さない（末尾 4 文字だけ）。`notifier` だけが復号できる。`notifier-egress` には、送る 1 件の分だけを渡す |
| 偽の解決の同期（受信） | オンコールのサービスからの受信は、連携ごとのシークレットの署名を検証する。受けるのはインシデントの状態変更だけ |
| Webhook を受ける利用者が、本システムを名乗る偽物を受ける | `<Brand>-Signature`（HMAC-SHA256、時刻付き）で署名する（[notifications-and-integrations.md](notifications-and-integrations.md)） |

### 3.6 社内の運用者とサプライチェーン

- 運用者のアクセスは 8 節。
- サプライチェーン：依存関係の固定、SBOM、脆弱性の走査、本家の実装と汎用時系列・ログのデータベースの依存の禁止（[ADR-0001](../decisions/0001-platform-and-stack.md)）。CI は GitHub Actions の OIDC で長い期限の鍵を持たない。エージェントの署名鍵は release のアカウントで 2 人の承認（[delivery.md](delivery.md) の 5 節）。

## 4. 暗号化と鍵

ADR-0056。

### 4.1 転送中

| 経路 | 方式 |
| --- | --- |
| 送り手 → NLB → ゲートウェイ | TLS 1.2 以上（1.3 を優先）。NLB の TLS のリスナーで終端し、NLB からゲートウェイまでは VPC の中で TLS を張り直す（[infrastructure.md](infrastructure.md) の 3 節） |
| 画面・API → CloudFront → ALB | TLS 1.2 以上 |
| サービスの間（ゲートウェイ → MSK、インジェスター ↔ クエリ、管理プレーン → `query-frontend`） | TLS。MSK はクライアントとブローカーの間の TLS とブローカーの間の暗号化を有効にする。データプレーンの RPC は mTLS（証明書は AWS Private CA、1 日で回す） |
| Aurora、Valkey | `rds.force_ssl`、転送中の暗号化 |
| S3 | バケットの方針で `aws:SecureTransport` を必須にする |

### 4.2 保存時

| 対象 | 鍵 | 注記 |
| --- | --- | --- |
| S3 のブロック・セグメント・トレース・評価の記録・ヘッドのチェックポイント | `kms-telemetry`（リージョンごと） | SSE-KMS とバケットキー（[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)） |
| S3 のアーカイブ | `kms-archive` | 鍵を分け、アーカイブの読み出し（リハイドレート）の権限を別のロールに絞る |
| MSK | `kms-msk` | 保存時の暗号化にカスタマー管理の鍵 |
| Aurora | `kms-aurora` | 大阪の二次は大阪の鍵 |
| 監査（log-archive のアカウント） | `kms-audit` | Object Lock |
| アプリシークレット、二要素認証のシークレット、削除請求の検索条件 | `kms-secrets`（RSA の鍵。東京と大阪に 1 つずつ） | 4.3 節 |
| Valkey | `kms-cache` | |
| インスタンスの NVMe（読み手のキャッシュ、インジェスターの一時領域） | ハードウェアの暗号化 | NVMe のインスタンスストアは、インスタンスのハードウェアの XTS-AES-256 で暗号化され、鍵は止めるか終えると消える（[Data protection in Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/data-protection.html)、2026-10-09 に確認）。追加の暗号化はしない |
| 自己監視のアカウント | `kms-selfmon` | 本番の鍵と別のアカウント |

- 鍵はデータの種類ごと・リージョンごとに分け、大阪の複製は大阪の鍵で暗号化し直す。マルチリージョンの鍵は使わない（影響範囲を絞る）。
- 鍵の方針で `kms:Decrypt` を決めたサービスのロールにだけ許す。人のロールは、break-glass を除いて復号できない。鍵削除の予約・無効化は SCP で break-glass に限る。鍵は 1 年で自動で回す（`kms-secrets` を除く。4.3 節）。
- **組織ごとの鍵（BYOK）を持たない**（[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)、[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)）。消去は、オブジェクトと行を本当に消すことで行う（5 節）。BYOK は MVP の後。

### 4.3 アプリシークレット

| シークレット | 置き場所 | 回し方 |
| --- | --- | --- |
| Webhook の署名シークレット（組織・連携ごと） | Aurora、`kms-secrets` のエンベロープ暗号化 | 組織が作り直す。新旧を 24 時間並べて両方で署名する |
| 通知の連携の資格情報（チャットの URL、オンコールの鍵） | 同上 | 組織が入れ直す |
| PII のマスクの HMAC の鍵（組織ごと。[ADR-0031](../decisions/0031-pii-scrubbing-before-routing.md)） | 同上 | 回すと同じ値の HMAC が変わる（過去と結び付かない）ことを組織に示す。既定は回さない |
| SAML の SP の署名鍵、OIDC のクライアントシークレット | Secrets Manager | 期限の 30 日前に通知する |
| メール送信の鍵、オンコールのサービスへの本システムの自己監視の連携の鍵 | Secrets Manager（本番）、自己監視のアカウントの Secrets Manager（自己監視） | 分ける |
| `mail-key`：招待のトークンと、アドレスのコードの HMAC に使う鍵 | Secrets Manager（大阪へレプリカ）。読めるのは `auth` だけ | 1 年ごとに新しい鍵を作り、大阪のレプリカに届いてから使い始める。古い鍵は 40 日残す。用途ごとに、HKDF-SHA-256 で別の鍵を導く |
| 取り込みのキー、アプリケーションキー、SCIM のトークン | ハッシュだけ（[ADR-0015](../decisions/0015-key-format-validation-and-revocation.md)） | — |
| 招待のトークン、パスワードの再設定のリンク、回復コード | ハッシュだけ（[tenancy-and-rbac.md](tenancy-and-rbac.md) の 7.4・7.5 節） | — |

**Aurora に暗号化して置く値は、東京と大阪のどちらの鍵でも復号できる形にする**（2026-12-26 に決定）。以前は、使っているリージョンの `kms-secrets` だけで暗号化していた。鍵はリージョンごとに別なので、大阪へ切り替えると、それまでの値を復号できない。チャット・Webhook・オンコールへの通知、PII のマスク、二要素認証が止まる。大阪で書いた値も、東京へ戻した後に復号できない（使い捨てのモデルで確認した）。

| 列 | 書くサービス | 復号するサービス |
| --- | --- | --- |
| `integration_secrets` | `api` | `notifier`、`log-processor`（マスクの鍵だけ） |
| `user_mfa_factors.totp_secret_ciphertext` | `auth` | `auth` |
| `deletion_requests.query_ciphertext` | `api` | `api`（承認する管理者に表示する）、`deletion-worker` |

- `kms-secrets` は RSA の鍵（`RSA_3072`）にし、列ごとに、東京と大阪に 1 つずつ作る。公開鍵は KMS の外で使える。秘密鍵は、暗号化しない形で KMS の外に出ることがない（[Asymmetric keys in AWS KMS](https://docs.aws.amazon.com/kms/latest/developerguide/symmetric-asymmetric.html)、2026-12-26 に確認）。
- 書く側は、値ごとにデータキーを作り、値を AES-256-GCM で暗号化する。データキーは、東京と大阪の公開鍵で 1 つずつ暗号化し（`RSAES_OAEP_SHA_256`）、2 つとも値に付ける。公開鍵は設定と一緒に配る。書く時に KMS を呼ばないので、片方のリージョンの KMS が応答しない間も、どちらの鍵でも復号できる値を書ける。
- 復号は、動いているリージョンの KMS に依頼する。鍵の方針で、表の「復号するサービス」だけに許す。`api` は、連携のシークレットを書くだけで、復号できない。
- テナントの ID、表の名前、行の ID を、AES-256-GCM の認証データにする。別の行へ移した値は復号できない。
- 復号した値は、暗号文が変わるまでメモリに持つ。RSA の鍵を使う依頼は、1 つのリージョンで合わせて 1 秒に 1,000 件までである（[Request quotas](https://docs.aws.amazon.com/kms/latest/developerguide/requests-per-second.html)、2026-12-26 に確認）。大阪へ切り替えた直後に、S1 の約 3 万件をすべて復号し直しても、30 秒ほどで終わる。
- RSA の鍵は、KMS が自動で回せない（[Rotate AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)、2026-12-26 に確認）。1 年ごとに、東京と大阪の鍵を 1 組として作り直し、両方の公開鍵がそろってから使い始める。値には、使った鍵の組の番号を付ける。古い組は、それを使う値がなくなるまで残す。

## 5. データのライフサイクル

ADR-0057。

### 5.1 保持期間（既定）

| データ | 既定 | 決める場所 |
| --- | --- | --- |
| メトリクス | 生 15 日、1 分 63 日、1 時間 15 か月 | [ADR-0009](../decisions/0009-retention-tiers-on-s3.md) |
| ログの索引 | 3・7・15・30 日（組織が索引ごとに選ぶ） | 同上 |
| ログのアーカイブ | 1 年 | 同上 |
| トレース（残したもの） | 15 日 | 同上 |
| MSK（`logs-raw` を含む） | 24 時間 | [ADR-0002](../decisions/0002-intake-log-on-msk.md) |
| モニターの評価記録 | 30 日 | [ADR-0008](../decisions/0008-monitor-evaluation-model.md) |
| 利用者に表示する監査ログ | 90 日（仮） | **法務の確認待ち：L6** |
| 本システムの監査（log-archive） | 1 年（仮） | **法務の確認待ち：L6** |
| 本システム自身のログ（自己監視） | 30 日 | [observability.md](observability.md) |
| 解約後の猶予 | 30 日（仮） | **法務の確認待ち：L5・L7** |

- 値は `retention_policies`（データの種類 → 既定・選べる値・法務の確認状態）の 1 つの表で持ち、`compactor` と画面が同じ表を読む。法務の結論で変えるときは、この表とこの節を同じ変更で直す。

### 5.2 保持期限の削除

- `compactor` がカタログ（`metric_blocks`、`log_segments` など）を見て、期限を過ぎた行を「削除中」にし、クエリの計画から外してから S3 のオブジェクトを消す。S3 のライフサイクル（保持＋1 日）は最後の歯止め（[ADR-0009](../decisions/0009-retention-tiers-on-s3.md)）。
- S3 のバージョニングの古いバージョンは 7 日で消える。大阪の複製は、`compactor` と `deletion-worker` が東京と同じ時に明示に消し、大阪のバケットのタグのライフサイクル（保持＋1 日）を最後の歯止めにする。タグで絞った複製の規則では、削除マーカーは複製されない（[Replicating delete markers](https://docs.aws.amazon.com/AmazonS3/latest/userguide/delete-marker-replication.html)、2026-10-09 に確認。[ADR-0057](../decisions/0057-data-lifecycle-and-deletion-framework.md) の注記）。

### 5.3 解約と組織の削除

```mermaid
stateDiagram-v2
    [*] --> active
    active --> suspended: 解約の申し出・未払い
    suspended --> active: 止める理由が 1 つも残っていない（取り消し・支払い）
    suspended --> purging: 残っている理由の猶予（30 日、仮）がすべて過ぎた
    purging --> purged: すべての置き場所で消えたことを確認した
    purged --> [*]
```

- `suspended`：取り込みを 403 にし、画面は管理者だけが入れる（書き出しのため）。モニターの評価と通知を止める。
- **止める理由（解約の申し出、未払い）は、1 件ずつ別の行で持つ**（`tenant_suspensions`）。支払いは未払いの行だけを、取り消しは解約の申し出の行だけを終わらせる。残っている行がある間は `active` に戻さない。
- **猶予は理由ごとに数える。消し始めるのは、残っている理由の猶予がすべて過ぎた後。** 未払いの 29 日目に解約を申し出た組織も、申し出から 30 日は書き出せる。未払いの請求がいくつあっても、未払いの猶予はいちばん古い請求から数える（請求のたびに延びないように）。
- 計画外のリージョンの切り替え後は、管理者へもう一度通知し、7 日は消さない。直前の取り消しが、大阪に届いていないことがあるためである（[disaster-recovery.md](../runbooks/disaster-recovery.md) の対処 2）。
- `purging`：`tenant-purge` の作業が、置き場所ごとに消す：S3 の `<cell>/<tenant_id>/` の接頭辞（東京・大阪、すべての区分）、Aurora の行（`tenant_id` で）、Valkey のキー、MSK（24 時間の保持で自然に消えるのを待つ）。キャッシュの世代番号を上げる。
- `purged`：S3 の古いバージョンが消える 7 日後に、接頭辞の一覧が空であること（東京・大阪）、Aurora の行が 0 であることを確認し、確認の記録（数だけ）を本システムの監査に残す。
- 猶予の期間、S3 の古いバージョンを含めた消去期限の約束は**法務の確認待ち：L5・L7**。

> 2026-12-24 の注記：前は、2 つの理由が 1 つの状態と 1 つの起点（`suspended_at`）を共有していた。未払いの 29 日目に解約を申し出ると、次の日に消し始めた。最後の請求を払うと、解約の申し出も消えた（使い捨てのモデルで確認した）。

### 5.4 個人データの削除請求

- ログ・トレースの行は、トゥームストーンで隠してから書き直しで消す（[ADR-0036](../decisions/0036-personal-data-deletion-tombstones.md)、[log-storage-and-search.md](log-storage-and-search.md)）。
- アーカイブ（1 年、Glacier Instant Retrieval）の書き直しは、取り出しの費用（0.03 USD/GB。[infrastructure.md](infrastructure.md) の出典）がかかる。請求ごとに読む量を見積もる。
- メトリクスのタグの値（系列キーに入った個人データ）は、系列ごと消す（ブロックの書き直しで、その系列の点を落とす）。合計の値が変わることを組織に示す。手段の細部は [tsdb-storage-engine.md](tsdb-storage-engine.md)。
- 結果のキャッシュは、組織の世代番号を上げて無効にする（[ADR-0007](../decisions/0007-query-language.md)）。
- 期限と、S3 の古いバージョン・大阪の複製の扱いは**法務の確認待ち：L5**。

### 5.5 法的な保全

- 組織の単位で `legal_hold` を付けると、その組織の保持の削除・解約の消去・削除請求の物理の消去（トゥームストーンは付ける）を止める。付け外しは法務と Ops の 2 人で、本システムの監査に残す。
- 保全の範囲（組織か、期間か、データの種類か）と手順は**法務の確認待ち：L6**。

### 5.6 組織のデータの書き出し

[ADR-0067](../decisions/0067-org-data-export.md)。組織の管理者が、設定とテレメトリーを本システムの外へ持ち出す手段。設定とテレメトリーの両方を MVP に入れる（2026-10-25 の PM の判断）。

| 種類 | 中身 | 形 |
| --- | --- | --- |
| 設定のバンドル | ダッシュボード（現在のバージョン）、モニター、ダウンタイム、SLO、ログのパイプライン・索引・ログから作るメトリクス、テールサンプリングの規則、クエリに残すタグ、チーム・役割・データセット、通知の宛先の名前 | 公開 API と同じ JSON（同じ Zod のスキーマ）の ZIP と `manifest.json`。公開 API にそのまま戻せる |
| メトリクス | 選んだ指標・条件・期間・解像度（生・1 分・1 時間のうち保持の層に残るもの） | Parquet（時刻、指標、タグの組、合計・個数・最小・最大・最後、分布は指数ヒストグラムの区間） |
| ログ・スパン | 選んだ索引・条件・期間（アーカイブを含む） | 検索の API と同じ属性の形の JSON Lines（gzip） |

- **入れないもの**：取り込みのキー・アプリケーションキー、Webhook と連携のシークレット（[ADR-0056](../decisions/0056-encryption-keys-and-secrets.md) の `integration_secrets`）、SSO の証明書、本システムの監査（7 節）。
- **同じ経路を通す**：テレメトリーは IR にコンパイルし、要求した人の役割のデータのアクセスの制限を AND で追加して読む（[ADR-0007](../decisions/0007-query-language.md)）。マスクの後の値だけが出る。削除請求のトゥームストーンの行は出ない（[ADR-0036](../decisions/0036-personal-data-deletion-tombstones.md)）。書き出しのための別の読み出しの経路を作らない。
- **作業**：組織の同時 1 本。費用の見積もりで受け付け、評価とダッシュボードと別の低い優先度の待ち行列で流す（[ADR-0003](../decisions/0003-tenancy-cells-and-isolation.md)）。結果は S3 の `<cell>/<tenant_id>/exports/` に置き、7 日の署名付きの URL で渡して 7 日で消す（保持の区分 `exports-7d` を `retention_policies` に追加する）。利用者の S3 へ直接書くのは E18。
- **権限と記録**：`org.data_export.write`（管理者の役割だけ。[tenancy-and-rbac.md](tenancy-and-rbac.md) の 5.1 節）。リクエスト・完成・ダウンロードを組織の監査ログに書く（[tenancy-and-rbac.md](tenancy-and-rbac.md) の 8.1 節）。
- **解約との関係**（5.3 節）：`suspended` の猶予の間は作れる。`purging` に入ると作れず、作りかけを取り消し、`exports/` も接頭辞ごと消える。猶予の長さと「書き出しの期間」の約束の文言は**法務の確認待ち：L5・L7**。
- 既存のログの検索のエクスポート（1 回 10 万行。[log-storage-and-search.md](log-storage-and-search.md) の 11 節）は、画面の検索結果を少し持ち出す手段として残す。

## 6. ログの PII の扱い（L1 の枠）

- マスクの実行場所と方式は [ADR-0031](../decisions/0031-pii-scrubbing-before-routing.md)（パイプラインの後、振り分け・ログから作るメトリクス・ライブテールの前、すべての文字列の値）。この節は、法務の結論に合わせて変えられるようにする枠である。
- **既定で有効にする種類**：シークレットの種類（`secret_key`、`jwt`）は既定で有効にする（個人データではなく、漏れたときの被害が利用者の外に及ぶため）。個人データの種類（`email`、`phone_jp`、`ipv4`・`ipv6`、`credit_card`、`my_number`）の既定は**法務の確認待ち：L1**。設定の値（`pii_defaults`）で切り替えられるようにし、結論まで「組織が選ぶ（既定は無効）」で作る。
- **委託の扱い**：本システムが利用者のテレメトリーの個人データを、委託として扱うか（安全管理措置、再委託先の一覧、漏えい等の報告の責任と手順）は**法務の確認待ち：L1・L7**。設計は、委託として扱う場合に必要な統制（アクセスの記録、運用者の読み出しの制限、再委託先の一覧の管理、漏えいの検知と組織への通知）を持つ形にする（8 節、9 節）。
- **通信の秘密**：利用者のログに含まれる他人の通信の中身を、マスク・索引・検索のために機械で読むことの扱いは**法務の確認待ち：L3**。
- **本番での確認**：毎日、索引のセグメントの抜き取りを、マスクの規則と同じ検出器で走査し、マスクされずに残った値の数を数える（値は記録しない。[quality.md](../quality.md) の 4.2 節）。

## 7. 本システムの監査

利用者に表示する監査ログ（[tenancy-and-rbac.md](tenancy-and-rbac.md) の 8 節）とは別に、本システムの運用と統制の記録を持つ。

| 記録 | 置き場所 | 改ざんの検出 |
| --- | --- | --- |
| AWS の操作（CloudTrail、組織の証跡）、Config | log-archive のアカウント、Object Lock | CloudTrail のログのファイルの整合性の検証 |
| 運用者のアクセス（JIT の付与、break-glass、サポートの許可での読み出し） | Aurora の `operator_access_log` と log-archive へのレプリカ | 日ごとのハッシュチェーン |
| 利用者の監査ログの複製 | log-archive の Object Lock（[tenancy-and-rbac.md](tenancy-and-rbac.md) の 8.2 節） | 組織・日ごとのハッシュチェーン |
| 削除・解約の消去の確認記録 | 同上 | 同上 |

- 日ごとのハッシュチェーン：その日のイベントを並べたハッシュに、前の日の連鎖の値を含める。毎日、連鎖を検算し、合わなければ呼び出す。
- 保持（仮 1 年）は**法務の確認待ち：L6**。

## 8. 社内の運用者のアクセス

ADR-0058。

| 種類 | 許す操作 | 条件 |
| --- | --- | --- |
| 日常（Ops の当番） | 自己監視のアカウントの Grafana、本番のメタデータ（組織の ID、数、状態、SLI）、`ops.*` のフラグ | SSO（IAM Identity Center）。テレメトリーの値・ログの本文・クエリ文字列に触れない |
| 本番の変更 | デプロイの承認、Terraform の適用 | 作成者と別の人の承認（[runbooks/](../runbooks/README.md) の 3 節） |
| サポートでの読み出し | 組織のデータを、その組織の利用者として見る（読み取り用のロール） | 組織の管理者の「サポートの許可」（期限 72 時間まで、画面で付ける）＋ JIT（4 時間）＋ 監査（組織の監査ログと本システムの監査の両方）。値の書き出しはしない |
| break-glass | KMS の復号、Object Lock の外の操作など | 2 人の承認、使用ですぐに呼び出しとセキュリティ担当への通知、事後のレビュー |

- 人のロールに、S3 のテレメトリーの `GetObject`、`kms-telemetry`・`kms-archive` の復号、MSK のトピックの読み出しを与えない。IAM の方針の検査で拒否する（[infrastructure.md](infrastructure.md) の 8 節）。
- 開示請求・捜査機関からの照会への応答の手順（利用者への事前の通知を含む）は**法務の確認待ち：L6**。応答はサポートでの読み出しと同じ経路で行い、書き出したものは記録する。
- 国外からの運用者の参照（データの所在）は**法務の確認待ち：L2**。SCP と IAM の条件で、運用者の参照元の国を絞れる形にしておく（送信元の IP の条件）。

## 9. セキュリティの試験と脆弱性管理

| 試験 | 中身 | いつ |
| --- | --- | --- |
| ファジング | 取り込みの形式、展開、クエリの構文解析、ブロック・セグメントの復号 | 夜間（[quality.md](../quality.md) の 2.2 節） |
| 漏れの経路の表 | [quality.md](../quality.md) の 2.2.1 節 G、[tenancy-and-rbac.md](tenancy-and-rbac.md) の 12 節 | PR |
| IAM・ネットワークの方針の検査 | 8 節の人のロール、egress、データプレーンの外への経路 | Terraform の plan |
| シークレットの漏れの検査 | 本システムのログ・トレースに、キーの形式・利用者のログの本文が出ない（抜き取りの走査） | 毎日 |
| 外部のペンテスト | 取り込み、API、画面、データのアクセスの制限、SSRF、組織をまたぐ漏れ | E13 の `pentest-external`、その後は年 1 回 |
| 脆弱性の走査 | コンテナイメージ、AMI、依存（Rust の `cargo audit`、npm） | PR と毎日。Critical は 7 日、High は 30 日で直す |

## 10. インシデントへの対応

| イベント | 最初の手 | 手順 |
| --- | --- | --- |
| 組織をまたぐ漏れの疑い（応答の監査の不一致） | その経路（キャッシュ、補完など）を `ops.*` で止める。組織の `authz_version` を上げる | `access-leak-response.md` |
| PII の漏れ（走査で検出） | 当たったセグメントをトゥームストーンで隠し、マスクの規則を直す | `pii-leak-response.md`（法務の L1 の後に確定） |
| 取り込みのキーの大量の漏えい（公開リポジトリ） | 組織へ通知し、24 時間後に失効（3.1 節） | `key-leak-response.md` |
| 運用者の資格情報の乗っ取りの疑い | Identity Center のセッションの取り消し、break-glass の鍵の回し | `operator-credential-compromise.md` |

- 利用者への通知と公表、個人情報保護委員会への報告の要否と手順は**法務の確認待ち：L1**。

## 11. テスト

| 種類 | 中身 | 要件 |
| --- | --- | --- |
| 方針の検査 | 人のロールにテレメトリーの読み出し・復号がない。許可リストを通らないインターネットへの経路を持つのは、`notifier-egress` だけ。`notifier-egress` から内部への経路がない。鍵の方針の復号の主体が決めたロールだけ | `REQ-SEC-*` |
| 結合 | 取り込みのキーで読み出しの API を呼ぶと 401。シークレットスキャンの通報で、取り込みのキーは 24 時間後、アプリケーションキーはすぐに失効する。東京で暗号化した値を、大阪の `kms-secrets` だけで復号できる。`api` のロールは、連携のシークレットを、どちらの鍵でも復号できない | `REQ-SEC-*` |
| プロパティベース | 任意の組織の列で、読み手がブロックのヘッダーの `tenant_id` とリクエストの `tenant_id` の違いを必ず拒否する | `PROP-SEC-001` |
| 解約 | 縮めた規模で、組織の解約から `purged` までに、東京・大阪のすべての接頭辞と Aurora の行が 0 になる | `PROP-SEC-002` |
| プロパティベース | 任意の未払い・支払い・解約の申し出・取り消し・日付の進捗の列で、理由が残る組織は開かず、残らない組織は閉じたままにならない。残っている理由のどれかの猶予の中では消し始めず、すべて過ぎたら消し始める | `PROP-SEC-004` |
| 書き出し | 任意の組織・役割の制限・削除請求の列で、書き出しの中身が、同じ人の同じ条件の検索・クエリの結果と一致し、制限の外・トゥームストーン・他の組織の行が入らない。設定のバンドルを空の組織に戻すと同じ定義になり、シークレットが入らない（5.6 節） | `PROP-SEC-003` |
| SSRF | 私的・リンクローカル・メタデータのアドレス、DNS の再結合、リダイレクトで内部へ向ける Webhook を拒否する（テストベクトル） | `REQ-SEC-*` |

## 12. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E1 | `kms-keys-and-policies` | 4.2 節の鍵と鍵の方針、SCP |
| E1 | `audit-log-table-and-archive` | 7 節の本システムの監査、ハッシュチェーン（roadmap の Story を広げる） |
| E1 | `operator-access-jit` | 8 節の JIT、サポートの許可、break-glass |
| E2 | `intake-key-anomaly-alerts` | 3.1 節のキーの使用の異常の通知、シークレットスキャンの通報の受け口 |
| E5 | `pii-defaults-framework` | 6 節の `pii_defaults` の切り替え（logs-pipeline と共同）。既定は法務：L1 |
| E8 | `egress-ssrf-guard` | 3.5 節（notifications-and-integrations と共同） |
| E11 | `support-access-grants` | 8 節のサポートの許可の画面と監査 |
| E13 | `tenant-purge` | 5.3 節。猶予と期限は法務：L5・L7 |
| E13 | `org-data-export` | 5.6 節の設定のバンドルとテレメトリーの書き出し（[ADR-0067](../decisions/0067-org-data-export.md)）。設定とテレメトリーの両方を MVP に入れる（2026-10-25 の PM の判断）。猶予の約束は法務：L5・L7 |
| E13 | `legal-hold` | 5.5 節。範囲は法務：L6 |
| E13 | `pentest-external` | 9 節 |

## 13. 未解決の問い

### 決定

2026-10-09 の既定案。E1・E11・E13 で覆りうる。

- **鍵**：データの種類ごと・リージョンごとのカスタマー管理の鍵。BYOK なし（ADR-0056）。
- **ライフサイクル**：`retention_policies` の 1 つの表、カタログを先に削除中、解約は接頭辞ごと消して確認する（ADR-0057）。
- **送り手と外への送信と運用者**：取り込みのキーは書き込みだけ、egress の 1 つの部品、運用者はサポートの許可＋JIT＋監査（ADR-0058）。
- **シークレットスキャンの通報**：取り込みのキーは 24 時間後に失効、アプリケーションキーはすぐ（3.1 節）。
- **ADR-0015 の Aurora の停止中の失効の遅れ（15 分）**：書き込みだけのキーなので受け入れる（3.1 節）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| PII の既定、委託の扱い、漏えいの報告 | **法務の確認待ち：L1** |
| 国外からの運用者の参照、通知の本文 | **法務の確認待ち：L2** |
| 通信の秘密（ログの機械の読み取り） | **法務の確認待ち：L3** |
| 削除請求の期限、S3 の古いバージョン・大阪の複製の扱い、解約の猶予 | **法務の確認待ち：L5** |
| 監査ログの保持、開示請求・捜査機関への応答、法的な保全の範囲 | **法務の確認待ち：L6** |
| 漏れたキーで生じた超過の扱い、消去の約束の文言 | **法務の確認待ち：L7** |
| 大阪の複製の明示的な削除（タグの複製の規則では削除マーカーはコピーされないと確認した。[ADR-0057](../decisions/0057-data-lifecycle-and-deletion-framework.md) の注記） | E1 の `s3-buckets-baseline` で実の S3 で確認する |
| BYOK | MVP の後 |
| テレメトリーの一括書き出しを MVP に入れるか、書き出しの費用を利用量に数えるか（5.6 節） | PM の判断（[intent.md](../intent.md) の「PM が決めるもの」）。E13 の `org-data-export` の spec の承認前 |

## 14. quality.md・runbooks・data-model への項目

### quality.md

- 2.2.1 節 G の表に「読み手のブロックのヘッダーの `tenant_id` の確認」「キャッシュの値の `tenant_id` の確認」の行を追加する。
- E13 の合否基準に `PROP-SEC-002`（解約の消去）を追加する。

### runbooks

- `key-leak-response.md`、`operator-credential-compromise.md` を追加する（10 節）。
- `access-leak-response.md`、`pii-leak-response.md` に 10 節の最初の手を追加する。

### data-model への項目

| 表・置き場所 | 中身 | 節 |
| --- | --- | --- |
| `retention_policies`（保守のスキーマ） | データの種類、既定、選べる値、法務の確認状態 | 5.1 |
| `tenants` に追加する列 | `lifecycle_state`（`active`・`suspended`・`purging`・`purged`）、`purge_after`、`legal_hold` | 5.3、5.5 |
| `tenant_suspensions` | 止める理由。1 件 1 行。種類、始まり、猶予の終わり、終わった時刻 | 5.3 |
| `tenant_purge_runs` | 置き場所ごとの消去と確認の結果（数だけ） | 5.3 |
| `support_access_grants` | 組織、許可した人、期限、範囲 | 8 |
| `operator_access_log` | 運用者、組織、操作、JIT の ID、理由コード | 7、8 |
| `integration_secrets` | 連携の資格情報・Webhook のシークレット（東京と大阪のどちらの鍵でも復号できる暗号文） | 4.3 |
| `pii_defaults`（AppConfig） | 既定で有効にするマスクの種類 | 6 |

## 出典

いずれも 2026-10-09 に確認。

- AWS, [Data protection in Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/data-protection.html)：NVMe のインスタンスストアは、インスタンスのハードウェアの XTS-AES-256 で暗号化され、鍵は顧客・ボリュームごと、止めるか終えると消える。無効にできず、自分の鍵も使えない
