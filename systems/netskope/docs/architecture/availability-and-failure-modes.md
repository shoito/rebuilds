# Availability and failure modes: Netskope

障害時に通すか止めるかの決定表、3 つの型と上書き、`failure-mode` の crate、部品の障害の見つけ方、コントロールプレーンの障害時の古さの扱い、PoP の切り替え、`inspection_skipped` の記録と監視の設計。全体像は [README.md](README.md) にある。原則と決定表の最初の行は [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) で決めている。この文書は、それを表の行の形式と上書きの解決の順（[ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md)）、部品の障害の見つけ方と過負荷（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)）、理由コードと監視と古さの通知（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）に落とす。

## 1. 範囲

この領域が持つもの：

- 障害の決定表の全体（DT-FAIL-001）と、上書きの解決（DT-FAIL-002）
- `failure-mode` の crate（`decide_on_failure`、`FailureOutcome`、理由コード）
- 部品の障害の見つけ方（時間予算とサーキットブレーカー。DT-FAIL-003）と、過負荷の扱い
- コントロールプレーンの障害時の古さの扱いと通知
- PoP の切り替えの全体の筋（クライアントと `gslb` の部品は他の領域）
- `inspection_skipped` の記録の形式と監視
- データプレーンの可用性の予算の考え方

持たないもの：

| もの | 担当する領域 |
| --- | --- |
| クライアントの切り替えの時間、キャプティブポータル、どの PoP にも届かないことの検出 | [steering-and-client.md](steering-and-client.md) |
| `gslb` の健康、サーバーの drain と過負荷の `GOAWAY` | [pop-and-network.md](pop-and-network.md) |
| 各部品の時間予算の値の正本（DLP、マルウェアの検査） | dlp、url-categories-and-threat-protection（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)、[ADR-0009](../decisions/0009-inspection-engines-boundary.md)） |
| 型と上書きを編集する管理画面 | admin-console-and-policy-lifecycle |
| 型と上書きをバンドルに入れて配る形 | policy-model-and-engine（[ADR-0006](../decisions/0006-policy-model-and-compilation.md)） |
| コントロールプレーンの大阪の DR の構成 | infrastructure、[runbooks/disaster-recovery.md](../runbooks/disaster-recovery.md) |
| イベントの形式とマスキングの全体 | event-logs-alerts-and-siem（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md)） |

## 2. 要件

| 要件 | この領域に効くこと |
| --- | --- |
| NFR-004 | データプレーン（どれかの PoP で受けられる）月間 99.99%。1 つの PoP 月間 99.9% |
| NFR-005 | PoP の停止から別の PoP のフローを開くまで p95 10 秒・p99 30 秒 |
| NFR-006 | 決定表と違う振る舞い 0。コントロールプレーンの障害でポリシーの適用が変わった件数 0 |
| NFR-013 | テナントの検査の待ちのあふれは、DT-FAIL-001 の行で扱い、他のテナントの遅れに広げない |
| K4 | 部品ごとの障害注入（全行）で、表と違う振る舞い 0 |

この領域の要件（ID は `REQ-FAIL-*`）：

| ID | 要件 |
| --- | --- |
| REQ-FAIL-001 | 障害時に通すか止めるかは `decide_on_failure` だけが決める。部品のコードは `FailureReport` を返すだけ |
| REQ-FAIL-002 | 通す結果（`pass_*`）は、必ず `inspection_skipped` と一覧の中の理由コードを伴う |
| REQ-FAIL-003 | 上書きできない行の結果は、上書きで変わらない。型ごとの値は DT-FAIL-001 のとおり |
| REQ-FAIL-004 | 部品が止まったら、サーキットブレーカーが開いた後は時間予算を待たずに表の結果になる |
| REQ-FAIL-005 | 過負荷を理由に検査を省略しない |
| REQ-FAIL-006 | バンドル・ID の差分・端末証明書の古さを監視し、決めた時間で通知する。古さでポリシーの適用を変えない |

intent の守るべき振る舞いのうち、「コントロールプレーンが止まっても、PoP は最後のポリシーでポリシーの適用を続ける。障害時のフェイルオープン・クローズは決定表だけが決める」と「検査を省略して通した通信は、必ず理由コード付きで記録する」をこの領域が持つ。

## 3. 本家の仕様（確認したこと）

| 項目 | 本家 | 出典（確認日） |
| --- | --- | --- |
| Fail Close | トンネルを張れないときにすべての通信を止める。ドメイン・IP・証明書ピンニングの例外は通し、分類の例外は止める。RFC 1918 は既定で外す。136.0.0 から事務所の内外で別に有効にできる | [Creating a Steering Configuration](https://docs.netskope.com/en/creating-a-steering-configuration)（2026-12-21） |
| キャプティブポータル | 1〜10 分間、Fail Close を適用しない | 同上 |
| 既定 | トンネルを張れないときの既定は通す側（Fail Close は管理者が選ぶ） | [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の Context（README の 1.4 節の出典による） |
| 可用性の SLA | 公開ページに、インラインのサービスの可用性 99.999% の記述がある | [NewEdge のページ](https://www.netskope.com/netskope-one/newedge)（検索結果の要約で確認した。本文と契約の文書は**未検証**。2026-12-21。[pop-and-network.md](pop-and-network.md) の 3 節） |
| 部品ごとの障害時の振る舞い（検査エンジン、鍵の部品、DLP） | 公式資料で確認できなかった | **未検証**（2026-12-21） |

## 4. 設計

### 4.1 `failure-mode` の crate

```
decide_on_failure(report: FailureReport, traffic_class, profile, overrides, ctx: &TenantContext) -> Decision
FailureReport { component, cause }               // 部品のコードが返すのはこれだけ
Decision { outcome: FailureOutcome, skip_reason: Option<SkipReason> }
```

- `component`・`traffic_class`・`cause` は閉じた列挙。列挙を追加するには DT-FAIL-001 に行を足すか、行の理由コードを直す変更が必要である（spec の承認、QA とテックリードの承認。[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- `FailureOutcome` は [ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md) の列挙。`pass_*` と `pass_direct` は `SkipReason` なしに作れない（型で止める。REQ-FAIL-002）。
- `SkipReason` は `<component>.<cause>` の組で、使ってよい組の一覧を crate が持つ（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。
- クライアント（`client-core`）も同じ crate を使う（DT-FAIL-001 の F01・F16・F18・F22）。
- crate は I/O を持たない純粋な関数で、`policy-eval` と同じく表駆動テストで全組み合わせを流す。

### 4.2 決定表（DT-FAIL-001）

この表が正本である。F01〜F11 は [ADR-0004](../decisions/0004-fail-open-and-fail-closed.md) の表の行で、値を変えていない。F12 は ADR-0004 の原則を行にしたもの、F13〜F17 は [ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md) で追加した行である。F18〜F21 は統合（2026-12-21）で、ほかの領域の提案から追加した行である（F18 は [ADR-0054](../decisions/0054-device-certificate-lifecycle.md)、F19 は [ADR-0042](../decisions/0042-malware-scan-flow-and-buffering.md) と DT-SCAN-001、F20 は [policy-model-and-engine.md](policy-model-and-engine.md) の 5 節、F21 は [ADR-0069](../decisions/0069-proxy-egress-deny-and-abuse-prevention.md)）。F19・F20 の値は 2026-12-23 に決めた（DOC-047）。F22 は 2026-12-24 に追加した（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。

| 行 | 止まった部品 | トラフィックの種類 | `balanced`（既定） | `availability_first` | `security_first` | 上書きで選べる結果 | 理由コード |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F01 | どの PoP にも届かない（クライアント） | 会社の端末のすべて | `pass_direct` | `pass_direct` | `exceptions_only` | `pass_direct`、`exceptions_only` | `client_steering.no_pop` |
| F02 | 1 つの PoP | すべて | `switch_pop` | 同じ | 同じ | 上書きできない | — |
| F03 | リーフ証明書を作れない（HSM・鍵の部品）でキャッシュにない | 本文の検査が必要な規則に当たりうる（選び方は下） | `block` | `pass_without_decrypt` | `block` | `block`、`pass_without_decrypt` | `leaf_cert.timeout`・`error`・`circuit_open` |
| F04 | 同上 | 本文の検査が必要な規則に当たりえない | `pass_without_decrypt` | `pass_without_decrypt` | `block` | `block`、`pass_without_decrypt` | 同上 |
| F05 | マルウェアの検査エンジン（時間切れ・誤り） | 実行形式・アーカイブ・Office のマクロ付きのダウンロード | `block` | `pass_scan_later` | `block` | `block`、`pass_scan_later` | `malware_scan.timeout`・`error`・`circuit_open` |
| F06 | 同上 | その他のダウンロード | `pass_scan_later` | `pass_scan_later` | `block` | `block`、`pass_scan_later` | 同上 |
| F07 | DLP の内側の検査（時間切れ・誤り・索引のバンドルがまだない） | 承認していない送信先へのアップロード | `block` | `pass_scan_later` | `block` | `block`、`pass_scan_later` | `dlp_inline.timeout`・`error`・`circuit_open`・`index_pending` |
| F08 | 同上 | 承認した会社のインスタンスへのアップロード | `pass_scan_later` | `pass_scan_later` | `block` | `block`、`pass_scan_later` | 同上 |
| F09 | 利用者が分からない（ID の対応がない・古い）。明示型プロキシは、先に [DT-ID-003](identity-and-provisioning.md) で見る | すべて | `unknown_user_rule` | 同じ | 同じ（既定の規則は止める） | 上書きできない（不明な利用者の規則はテナントのポリシー） | — |
| F10 | ポリシーバンドルが壊れている（署名の検査失敗） | すべて | `last_good_bundle` | 同じ | 同じ | 上書きできない | — |
| F11 | ログの送信（コントロールプレーン・MSK） | すべて | `spool_locally` | 同じ | 同じ | 上書きできない | — |
| F12 | コントロールプレーンに届かない（バンドルの通知、ID の差分、カタログのバンドル） | すべて | `last_good_bundle`（古さは 4.6 節で通知する） | 同じ | 同じ | 上書きできない | — |
| F13 | PoP のサーバーの過負荷 | すべて | `shed_to_other_pop` | 同じ | 同じ | 上書きできない | — |
| F14 | テナントの検査の待ちのあふれ（[ADR-0007](../decisions/0007-tenant-isolation-in-shared-proxy.md)） | F05〜F08 と同じ種類 | `same_as_row`（F05〜F08 の該当する行） | 同じ | 同じ | 該当する行に従う | `malware_scan.queue_full`・`dlp_inline.queue_full` |
| F15 | 「事後検査」のコピーを取れない・送れない | F05〜F08 で `pass_scan_later` になったトランザクション | `pass_without_copy` | 同じ | 同じ（`security_first` では `pass_scan_later` が既定にないので、上書きで選んだときだけ） | 上書きできない | `async_copy.oversize`・`unreachable`・`disabled` |
| F16 | キャプティブポータルの中（クライアント） | ポータルのネットワークの宛先 | `pass_direct`（ウィンドウの間だけ） | 同じ | 同じ | 上書きできない（ウィンドウの長さはテナントが選ぶ） | `client_steering.captive_portal` |
| F17 | ハッシュのレピュテーションの問い合わせ（時間切れ・誤り） | ダウンロード | `static_result_only` | 同じ | 同じ | 上書きできない | なし（検査は飛ばしていない） |
| F18 | 拒否された（クライアント）。PoP か `identity-sync` が、失効か再登録を答えた（[DT-STEER-004](steering-and-client.md)） | 会社の端末のすべて | `exceptions_only` | 同じ | 同じ | 上書きできない（障害ではなく失効） | `client_steering.device_revoked` |
| F19 | マルウェアの検査エンジンの片方だけが失敗（時間切れ・誤り・サーキットブレーカーの開き `circuit_open`） | ダウンロード | `remaining_engine_result`（残りのエンジンの判定で決め、イベントに `degraded` を書く） | 同じ | F05 の種類は `block`、F06 の種類は `remaining_engine_result` | 上書きできない | なし（片方で検査したか、止めた。`degraded` で監視する） |
| F20 | `policy-eval` の想定外の誤り（起きてはいけない） | そのトランザクション | `block` | 同じ | 同じ | 上書きできない | なし（止める。`policy_eval.error` を記録） |
| F21 | 送信先の名前解決の部品の障害 | すべて | `block`（送信先へつながない） | 同じ | 同じ | 上書きできない | なし（止める。`dns_failure` を記録） |
| F22 | 検査せずに通す記録をローカルに書けない（PoP は `log-spool`、クライアントは自分のディスク） | 検査せずに通すことになった通信（ほかの行の `pass_*`・`pass_direct`、規則の `on_oversize` などの指定） | `block` | 同じ | 同じ | 上書きできない | なし（止める。`skip_record_failed` を計測に数える） |

- `pass_scan_later` は、本文のコピー（上限付き）を後の検査に回し、結果が悪ければアラートにする（[ADR-0008](../decisions/0008-dlp-inline-and-async-boundary.md)）。コピーを取れなければ F15 になる。通した後にコピーを失ったものは、1 時間ごとの照合で見つけて、テナントに表示する（[dlp.md](dlp.md) の 4.7 節）。
- `pass_without_decrypt` は、復号せずに SNI の段階の判定で通す。判定が `block` なら止める（障害で判定結果を変えない）。
- **F03 と F04 は、接続の始まり（ClientHello）に選ぶ。** この時に分かるのは、送信先の名前と、利用者と、端末までである。アプリの操作や、会社のインスタンスかどうかは、まだ分からない。分からない条件は「当たるかもしれない」と読む。規則を上から見て、動作が確かに決まる規則に着くまでに、DLP の条件を持つ規則が 1 つでも当たりうるなら F03、なければ F04 にする。どちらかは `policy-eval` が答える。
  - 通すと決めた後の SNI の段階の判定は、これまでどおり、分からない条件を偽とする（[ADR-0035](../decisions/0035-unknown-values-and-unknown-user-rules.md)）。
  - マルウェアの検査だけが必要な規則は F04 に入れる。ダウンロードはどの接続でも起こりうるので、F03 に入れると、リーフ証明書のない名前がほぼすべて止まる。

  > 2026-12-24 の注記：前は、どちらの行かの選び方を書いていなかった。ADR-0032 と 0035 のとおりに「分からない条件は偽」と読むと、アップロードを調べる規則は、接続の始まりにはいつも外れる。HSM が 2 台とも止まる → 社員がファイルの受け渡しのサイトへつなぐ：F04 で復号せずに通す → HSM が戻る → 社員がファイルを送る、の順で、止めるはずのファイルが検査なしで出た。すべてを F03 にすると、検査の不要なページまで止まった（どちらも使い捨てのモデルで確認した）。広い DLP の規則を持つテナントほど、HSM が 2 台とも止まった時に止まる接続が増える。困るテナントは、F03 の行を上書きできる。

- `exceptions_only` の例外リストは、ADR-0004 の `security_first` の行のもの（IdP、PoP、キャプティブポータル、OS とクライアントの更新）と、テナントの例外リスト（[steering-and-client.md](steering-and-client.md) の DT-STEER-001）。
- 他の領域の部品の障害は、その領域の ADR で値を決めて、この表に行を追加する。統合で確認した既存の行への当てはめは次のとおり。
  - 送信先の証明書失効の集合（`trust bundle`）が届かない・古い：F12 に含める。古い集合で検証を続け、48 時間で通知する（[ADR-0030](../decisions/0030-upstream-trust-store-and-revocation.md)）。
  - DLP の索引のバンドル署名・ID の検査の失敗：F10 と同じく前の正しい索引のバンドルで照合する（[dlp.md](dlp.md) の 5 節）。
  - テナントの検査のバッファの池の使い切り：F14（`dlp_inline.queue_full`。[inline-proxy.md](inline-proxy.md)）。
  - 索引のバンドルがまだ PoP にない：「一致なし」にせず、`dlp_inline.index_pending` として F07・F08 に適用する。索引を使う DLP の条件を持つ規則が候補のときに起きる。ふだんは、索引が全 PoP に届くまで、それを指すポリシーのバージョンを公開できないので起きない（[ADR-0037](../decisions/0037-policy-version-lifecycle-and-staged-rollout.md)、[dlp.md](dlp.md) の 5 節）。
- F18 は障害ではなく失効なので、型によらない。`revoked` の間の例外リストは IdP、登録画面、OS とクライアントの更新（ADR-0054）。
- F19 の結果 `remaining_engine_result` は [ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md) の結果の列挙に統合で追加した（ADR-0063 の注記）。残りのエンジンが `suspicious`・`malicious` なら、型によらず DT-SCAN-001 の上の行で決まる。`security_first` で F05 の種類（実行形式・アーカイブ・Office のマクロ付き）を止めるのは、片方だけを時間切れにするファイルで検査を 1 つに減らせないようにするためである。
- F20 と F21 は、通すと判定や接続先の確認（ADR-0069 の禁止の範囲）を飛ばすことになるので、型によらず止める。
- F20 は、壊れたバンドル 1 つでテナントのすべてのトランザクションを止めうる。`policy_eval.error` の率を監視し、バンドルの公開後に増えたら [runbooks/bad-bundle-rollout.md](../runbooks/bad-bundle-rollout.md) でバンドルを戻す。シャドー評価の中の誤りには F20 を適用しない（シャドー評価は動作を変えない。[ADR-0038](../decisions/0038-shadow-evaluation-on-pop.md)）。
- **F22：通す前に記録する。** 検査せずに通すときは、理由コード付きの記録をローカルディスクに書き終えてから通す。書けなければ、部品は「書けない」と報告し、この行で止める。書けないサーバーは受け入れから外れ、端末は別のサーバーにつながる（[pop-and-network.md](pop-and-network.md) の 4.3 節）。検査した通信は、これまでどおり記録の障害で止めない（F11）。**業務を優先する `availability_first` のテナントでも止める**（2026-12-24 の PM の決定）。通すと、何が検査なしで通ったかを、後で答えられない。このことを契約前に説明する。記録の形式は [ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)。

  > 2026-12-24 の注記：前は、イベントをトランザクションの終わりに 1 件だけ書き、それまではプロセスのメモリにだけ置いていた。検査エンジンが止まる → 社員がページを開く：表のとおりに通す → エンジンが戻る → プロキシが止まる、の順で、検査せずに通したことがどこにも残らなかった。先に記録するだけでは足りず、記録を書けない間に通したものが残らないので、F22 が必要だった（どちらも使い捨てのモデルで確認した）。

### 4.3 上書きの解決（DT-FAIL-002）

テナントの型の既定に、上書きを重ねる（[ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md)）。上書きの範囲は `device_group`（`managed`・`unmanaged`）と `location`（`office`・`remote`。[steering-and-client.md](steering-and-client.md) の 4.5 節）。表が正本である。

| 行が上書きできるか | `device_group` と `location` の両方の上書き | `device_group` だけ | `location` だけ | 結果 |
| --- | --- | --- | --- | --- |
| できない | — | — | — | 型の既定（DT-FAIL-001） |
| できる | 合う | — | — | 両方の上書きの結果 |
| できる | 合わない・ない | 合う | — | `device_group` の上書き |
| できる | 合わない・ない | 合わない・ない | 合う | `location` の上書き |
| できる | 合わない・ない | 合わない・ない | 合わない・ない | 型の既定 |

- 上書きの結果は、DT-FAIL-001 の「上書きで選べる結果」の中だけ。管理画面で選べず、バンドルの翻訳でも拒否する。
- 同じ範囲の上書きは 1 つしか作れない（一意制約）。結果は入力ごとに 1 つに決まる（PROP-FAIL-001）。
- 上書きを含む設定はポリシーと同じくバージョンを持ち、変更は監査に残る（ADR-0004、ADR-0006）。

### 4.4 部品の障害の見つけ方（DT-FAIL-003）

依頼ごとの時間予算と、サーバーごと・部品ごとのサーキットブレーカーで見つける（[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)）。

| 部品 | 時間予算 | 正本 |
| --- | --- | --- |
| DLP の内側の検査 | 1 つの本文 2 秒 | ADR-0008 |
| マルウェアの検査 | 1 ファイル 1 秒 | ADR-0009 |
| ハッシュのレピュテーション | 200ms | ADR-0009 |
| リーフ証明書の取得 | 50ms | [tls-interception.md](tls-interception.md) |
| 検査せずに通す記録の書き込み（F22） | 100ms | ADR-0065 |
| テナントの検査の待ち | 部品の予算の半分 | ADR-0064 |

サーキットブレーカーの遷移（表が正本、図は要約）：

| 現在の状態 | 出来事 | 次の状態 | 依頼の扱い |
| --- | --- | --- | --- |
| `closed` | 直近 10 秒に 20 件以上、その 50% 以上が時間切れか誤り | `open` | |
| `closed` | 続けて 5 件が誤り（接続の拒否、プロセスの消失） | `open` | |
| `closed` | 上のどれでもない | `closed` | 依頼を出す。失敗した依頼は 1 件ずつ表の結果 |
| `open` | 開いてから待ちの時間（最初 10 秒）がたった | `half_open` | 開いている間は依頼を出さず表の結果（`circuit_open`） |
| `half_open` | 10 件が続けて成功 | `closed` | 依頼の 5% だけを出し、残りは表の結果 |
| `half_open` | 1 件でも失敗 | `open` | 待ちの時間を倍にする（最長 60 秒） |

```mermaid
stateDiagram-v2
    [*] --> closed
    closed --> open : 10 秒で 50% 失敗、続けて 5 件の誤り
    open --> half_open : 待ちの時間
    half_open --> closed : 10 件続けて成功
    half_open --> open : 1 件の失敗
```

- サーキットブレーカーはサーバーごと・部品ごとに 1 つ（テナントごとではない）。テナントの待ちのあふれは F14 で、サーキットブレーカーを開かない。
- サーキットブレーカーの状態の変化は、PoP の計測とアラートに出し、開いた時間とその間の `inspection_skipped` の件数を記録する。

### 4.5 過負荷

- サーバーの CPU が 90% を 10 秒超える、メモリが上限の 90% を超える、フローの数が上限を超える、のどれかで、そのサーバーは新しいフローを拒否する（F13、[pop-and-network.md](pop-and-network.md) の 4.3 節の `shedding`）。
- PoP のサーバーの半分以上が過負荷なら、`gslb` に `degraded` を伝え、新しい端末を他の PoP へ向ける。
- 過負荷を理由に検査を省略しない（REQ-FAIL-005）。足りないときは、利用者の遅れと接続の拒否として出る。容量の余裕は [capacity.md](capacity.md)（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)）で持つ。

### 4.6 コントロールプレーンの障害と古さ

コントロールプレーンが止まっても、PoP は最後に受け取ったバンドル・証明書・ID の対応・例外リストで動き続ける（ADR-0004、F12）。サーバー間で古さが違えば、コントロールプレーンなしで新しいほうに揃える（[ADR-0034](../decisions/0034-bundle-signing-sequence-and-distribution.md)）。古さに期限を設けず、通知だけを出す（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。

| 見るもの | 通知 | ポリシーの適用 | 影響 |
| --- | --- | --- | --- |
| ポリシーバンドル | 15 分でチケット | 変えない | テナントの新しい公開が効かない |
| カタログのバンドル・分類のバンドル | 24 時間でチケット | 変えない | 新しいアプリの署名が効かない |
| ID の差分（利用者とグループ、端末の失効） | 15 分でチケット | 変えない | 退職者の取り消しが遅れる（NFR-012 を外れる）。テナントに通知する |
| 端末証明書の更新 | コントロールプレーンの停止が 24 時間を超えたら呼び出し | 変えない | 証明書は 7 日で切れる（[ADR-0012](../decisions/0012-identity-federation-and-user-binding.md)）。クライアントは残りが 2 日を切ったら更新する（[ADR-0054](../decisions/0054-device-certificate-lifecycle.md)）ので、停止の始まりに更新を待っていた端末は約 2 日で切れ始め、更新の応答がない間は F01 になる（統合で、仮に置いていた有効期間の半分の 3.5 日を ADR-0054 の値に直した） |

コントロールプレーンの停止の時間の軸。コントロールプレーンの RTO 4 時間（[runbooks/README.md](../runbooks/README.md) の 1 節）は、端末証明書が切れ始める時点よりずっと前にある。

```mermaid
gantt
    dateFormat YYYY-MM-DD HH:mm
    axisFormat %d日 %H時
    section コントロールプレーン
    停止 :crit, cp, 2026-12-01 09:00, 4h
    section 通知
    バンドルとIDの古さ 15 分 :n1, 2026-12-01 09:00, 15m
    大阪での再開 RTO 4 時間 :n2, 2026-12-01 09:00, 4h
    証明書の更新の呼び出し 24 時間 :n3, 2026-12-01 09:00, 24h
    section 端末証明書
    切れ始めるまで約 2 日 :c1, 2026-12-01 09:00, 48h
```

### 4.7 PoP の切り替え

PoP の停止時の流れ（[README.md](README.md) の 1.3 節 C）を、領域の部品で分けると次のとおり。

| 段階 | 持ち主 | 決め事 |
| --- | --- | --- |
| 停止の検出（クライアント） | [steering-and-client.md](steering-and-client.md) | 4 秒の無応答（[ADR-0016](../decisions/0016-tunnel-liveness-and-reconnect-timers.md)） |
| 停止の検出（`gslb`） | [pop-and-network.md](pop-and-network.md) | 外からの確認 3 回の失敗で候補から外す（[ADR-0020](../decisions/0020-gslb-health-and-candidates.md)） |
| 次の PoP の容量 | [capacity.md](capacity.md) | 1 つの PoP で全体の最大を受ける（[ADR-0073](../decisions/0073-pop-sized-for-full-peak-with-n-plus-one.md)） |
| どの PoP にも届かない | この領域 | DT-FAIL-001 の F01 |
| 手順 | [runbooks/pop-failover.md](../runbooks/pop-failover.md) | drain、復帰 |

### 4.8 例：朝のピークに東京の HSM が 2 台とも止まる

平日 10:30 に、東京の HSM 2 台が、同じ保守の作業の誤りで 20 分止まる。両方の PoP が動いていて、東京は全体の約半分を受けている。

- リーフ証明書の作成（キャッシュの外れ）は、全体の最大 500 件/秒（[README.md](README.md) の 2 節）の半分で、東京は 250 件/秒と置く。事前に作ったリーフ証明書（テナントごとの上位の数千。[ADR-0005](../decisions/0005-tls-interception-and-tenant-ca.md)）とキャッシュに当たる接続は、影響を受けない。
- テナント A（型 `balanced`、全体の 10% の通信）とテナント B（型 `security_first`、全体の 5%）を見る。キャッシュの外れのうち、本文の検査が必要な規則に当たりうるものを 6 割と置く（**未検証**の仮定。`traffic-profile-poc` で直す）。

```mermaid
sequenceDiagram
    participant C as クライアント（テナント A）
    participant P as inline-proxy（東京）
    participant K as pop-keyservice
    participant F as failure-mode
    participant L as log-spool

    C->>P: ClientHello（キャッシュにない名前）
    P->>K: リーフ証明書（10:30:01）
    K--xP: 50ms の時間切れ
    P->>F: FailureReport（leaf_cert、timeout）
    F-->>P: F03・F04 の結果
    Note over P,K: 10:30:03 にサーキットブレーカーが開く（10 秒で 20 件以上、50% 以上の失敗）
    C->>P: 次の ClientHello（10:30:04）
    P->>F: FailureReport（leaf_cert、circuit_open）
    F-->>P: 待たずに表の結果
    P->>L: inspection_skipped（leaf_cert.circuit_open）
    L-->>P: ディスクに書いた
    Note over P: F04 の接続は、ここから通す
```

| 項目 | テナント A（`balanced`） | テナント B（`security_first`） |
| --- | --- | --- |
| 20 分のリーフ証明書の外れ（250 件/秒 × 1,200 秒 × 通信の割合） | 3 万件 | 1.5 万件 |
| 本文の検査が必要な規則に当たりうる（6 割） | F03：`block` 1.8 万件 | F03：`block` 0.9 万件 |
| 当たりえない（4 割） | F04：`pass_without_decrypt` 1.2 万件（`inspection_skipped`） | F04：`block` 0.6 万件 |
| 最初の 2 秒（サーキットブレーカーが開く前） | 外れの接続が 50ms ずつ待つ | 同じ |

1. サーキットブレーカーが開く 10:30:03 までの外れの接続は、50ms の時間切れを待ってから表の結果になる。開いた後は待たない（REQ-FAIL-004）。
2. テナント A の `inspection_skipped` の率は、平常（ほぼ 0）の 10 倍を超え、呼び出しになる（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)）。テナントの管理画面に、理由コードごとの件数とサーキットブレーカーの開いた時間が出る。
3. HSM が戻った 10:50 以降、`half_open` で依頼の 5% から試し、10 件の成功で `closed` に戻る。
4. HSM の停止は鍵の部品の障害で、PoP の停止ではない。`gslb` は東京を候補から外さない（F02 に当たらない）。東京の外れが続くなら、当番は PoP の drain（`ops.pop_drain.tokyo`）で大阪へ移すことを判断できる（[runbooks/pop-failover.md](../runbooks/pop-failover.md)）。

### 4.9 例：データプレーンの可用性の予算

NFR-004 のデータプレーン 月間 99.99% は、30 日で約 259 秒の失敗の予算である。SLI は、監視用端末のリクエストのうち、どれかの PoP で判定を受けて応答したもの（[runbooks/README.md](../runbooks/README.md) の 1 節）。

| イベント | 予算の使い方の見込み | 1 か月に許される回数 |
| --- | --- | --- |
| 1 つの PoP の停止 | その PoP の監視用端末（約半分）が、切り替えの間（約 8 秒。[steering-and-client.md](steering-and-client.md) の 4.4 節）失敗する。0.5 × 8 秒 ＝ 約 4 秒 | 約 60 回 |
| 両方の PoP の同時の停止 | 停止の時間がそのまま予算を使う | 合計 4 分 19 秒まで |
| 予定の作業の drain | 数えない（NFR-004） | — |

- 1 つの PoP の 99.9%（約 43 分）を使い切る停止があっても、切り替えが目標どおりなら、データプレーンの予算はほとんど減らない。データプレーンの予算を本当に使うのは、両方の PoP に同時に効く原因（両方への同じ日のデプロイ、誤ったバンドル、共通部品の欠陥）である。2 つの PoP を同じ日に入れ替えない規則（[runbooks/README.md](../runbooks/README.md) の 3 節）と、バンドルの段階的な適用は、このためにある。

## 5. 障害のときの振る舞い

この領域の部品そのものの障害。

| 障害 | 検知 | 振る舞い | 回復 |
| --- | --- | --- | --- |
| `failure-mode` のバンドルの値（型と上書き）が壊れている | 署名の検査 | F10（前の正しいバンドル） | バンドルの再公開 |
| サーキットブレーカーが開いたまま | 開いた時間の監視 | 表の結果が続く | 部品の復旧で `half_open` から戻る |
| 理由コード一覧の外の組が出た | 型で作れない（コンパイルで落ちる） | — | — |
| `inspection_skipped` の急増 | 平常時の 3 倍・10 倍 | チケット・呼び出し | `inspection-engine-outage.md`（計画） |
| 古さの通知が出ない（監視の障害） | 監視の監視（observability の領域） | — | — |

## 6. 上限

| 対象 | 値 | 根拠 |
| --- | --- | --- |
| サーキットブレーカーの開く条件 | 10 秒に 20 件以上で 50% の失敗、または続けて 5 件の誤り | ADR-0064 |
| サーキットブレーカーの待ち | 最初 10 秒、倍にして最長 60 秒 | ADR-0064 |
| `half_open` の試行 | 依頼の 5%、10 件の成功で戻す | ADR-0064 |
| 過負荷 | CPU 90% を 10 秒、メモリ 90%、フローの数の上限 | ADR-0064 |
| `inspection_skipped` の監視 | 5 分のウィンドウ、平常時の 3 倍でチケット、10 倍で呼び出し | ADR-0065、[runbooks/README.md](../runbooks/README.md) |
| 古さの通知 | バンドルと ID 15 分、カタログ 24 時間、証明書の更新 24 時間 | ADR-0065 |

## 7. セキュリティ

- エージェントの「とりあえず通す」：通す結果は `failure-mode` の外で作れない（lint）。理由コードのない通す結果は型で作れない。決定表の期待する値は QA が持つ（[ADR-0013](../decisions/0013-agent-boundaries.md)）。
- 障害を起こして検査を外す攻撃：過負荷では検査を省略しない（F13）。検査エンジンへの壊れたファイルで時間切れを起こす攻撃は、F05〜F08 の型で扱い、`balanced` では承認していない送信先と危ない種類のダウンロードを止める。`inspection_skipped` の急増の監視で気づく。
- 上書きの悪用：上書きの変更は監査に残り、選べる結果は行ごとの一覧の中だけ。
- 古さの悪用：コントロールプレーンを止めても、PoP の判定は最後のバンドルのまま変わらない。取り消しの遅れは通知する（4.6 節）。

## 8. テスト

| ID | 種類 | 内容 |
| --- | --- | --- |
| DT-FAIL-001 | 決定表 | 行 × 型 × 上書きの全組み合わせで、`decide_on_failure` が 4.2 節の表のとおり。期待する値は QA が持つ |
| DT-FAIL-002 | 決定表 | 上書きの解決が 4.3 節の表のとおり |
| DT-FAIL-003 | 決定表 | サーキットブレーカーの遷移が 4.4 節の表のとおり |
| PROP-FAIL-001 | 性質 | 任意の上書きの集合で、結果が 1 つに決まる。上書きできない行の結果は変わらない。上書きの結果は選べる一覧の中（[ADR-0063](../decisions/0063-failure-table-rows-and-override-precedence.md)） |
| PROP-FAIL-002 | 性質 | 任意の CPU・メモリの負荷の列で、`inspection_skipped` が増えない（過負荷で検査を省略しない。[ADR-0064](../decisions/0064-component-failure-detection-and-load-shedding.md)） |
| PROP-FAIL-003 | 性質 | 通す結果のとき、イベントに `inspection_skipped` と一覧の中の理由コードが必ずある（[ADR-0065](../decisions/0065-inspection-skipped-reasons-and-monitoring.md)） |
| PROP-FAIL-004 | 性質 | 任意の時にプロキシかクライアントを止めても、検査せずに通したものは、ローカルディスクに記録がある。記録を書けない間に検査せずに通るものは 0（F22） |

- 障害注入（[quality.md](../quality.md) の 2.2.1 節 A）：HSM、検査エンジン、DLP、コントロールプレーンへの接続、ログの送信に加え、テナントの待ちのあふれ（F14）、コピーの送信停止（F15）、サーバーの過負荷（F13）、記録を書けない（F22）。
- コントロールプレーンを 24 時間止めて、PoP の判定が変わらず、4.6 節の通知が決めた時間に出る。

## 9. Story の候補

| Epic | Story | 内容 |
| --- | --- | --- |
| E14 | `failure-mode-crate` | `decide_on_failure`、`FailureOutcome`、`SkipReason`、DT-FAIL-001・002（ADR-0063） |
| E14 | `failure-profiles-and-overrides` | 3 つの型、上書きの範囲と選べる結果、管理画面（P1） |
| E14 | `circuit-breakers-and-shedding` | 時間予算、サーキットブレーカー（DT-FAIL-003）、過負荷の `GOAWAY`（ADR-0064。**新しい候補**） |
| E14 | `skip-reasons-and-monitoring` | 理由コード、通す前の記録（F22）、監視、テナントの画面、古さの通知（ADR-0065。**新しい候補**） |
| E14 | `fault-injection-suite` | F01〜F22 の障害注入 |
| E14 | `control-plane-dr` | 大阪の DR（infrastructure と一緒に） |

## 10. 未解決の問い

- サーキットブレーカーの閾値（10 秒、20 件、50%、5 件）は初期値。障害注入と本番の計測で直す。
- 4.8 節の「本文の検査が必要な規則の割合 6 割」は仮定。`traffic-profile-poc` で直す。
- 他の領域が工程 2 で提案した行は、統合で F18〜F21 として足すか、既存の行に当てはめた（4.2 節の注）。F19・F20 の値と、索引のバンドルが届いていないときの扱い（F07・F08 の原因 `index_pending`）は 2026-12-23 に決めた（DOC-047、DOC-048）。

### 未決の問い（intent へ）

- **決定（P1。2026-12-23 に PM が決定）**：型の既定は `balanced` にし、F15（コピーを取れないときはコピーなしで通す）を、`balanced` の説明に含めて顧客に示す。コピーなしで通すトランザクションは、後で調べられない。
- **決定（P27。2026-12-23 に PM が決定）**：テナントに表示する `inspection_skipped` の画面は、理由コードごとの件数だけにする。利用者ごとの表示は、法務の L5 の結論の後に決める。利用者ごとに表示すると、社員のモニタリング（法務の L5）にかかわる。

## 11. quality.md・runbooks・data-model への項目

**quality.md**

- 2.2.1 節 A に、F12〜F21 の行、サーキットブレーカーの遷移（DT-FAIL-003）、過負荷での検査の飛ばし 0（PROP-FAIL-002）を足す（統合で反映した）。
- 2.2.2 節の障害時の振る舞い（E14）の ID を、DT-FAIL-001〜003、PROP-FAIL-001〜003 にする。

**runbooks**

- `inspection-engine-outage.md`（計画のもの）に、サーキットブレーカーの状態確認、`inspection_skipped` の理由コードごとの見方、HSM の停止のときに PoP の drain を判断する基準（4.8 節）を入れる。
- [disaster-recovery.md](../runbooks/disaster-recovery.md) に、コントロールプレーンの停止中の古さの通知（4.6 節）と、停止が 24 時間を超えたら端末証明書の期限を確認することを追加する。
- SLI：サーキットブレーカーの開いた時間（部品・PoP ごと）、理由コードごとの `inspection_skipped` の率、バンドルと ID の古さ。

**data-model**

| 表 | 主な列 |
| --- | --- |
| `failure_profiles`（データモデルではポリシーのバージョンの `content.settings.failure` の節。表にしない。[data-model.md](data-model.md) の 7 節の N8） | `tenant_id`、`profile`（`balanced`・`availability_first`・`security_first`）、`version`、`updated_by`、`updated_at` |
| `failure_overrides`（同じく `content.settings.failure` の `overrides`） | `tenant_id`、`row_id`（F01〜F22）、`device_group`（null 可）、`location`（null 可）、`outcome`、`version`。`(tenant_id, row_id, device_group, location)` で一意 |
| `breaker_events` | `pop_id`、`machine_id`、`component`、`from_state`、`to_state`、`at`、`skipped_count`（運用の計測。テナントの ID を持たない） |
| イベント（追加する項目） | `inspection_skipped`、`skip_reason`、`failure_profile`（[ADR-0011](../decisions/0011-event-logs-privacy-and-retention.md) のトランザクションの項目に追加する） |
