# Decisions: Netskope

Netskope の再構築に関する決定。リポジトリ共通の決定は [docs/decisions/](../../../../docs/decisions/README.md) にある（本家の名前・接頭辞を使わない規則は、その ADR-0006。本家の実装を核に使わない規則は、その ADR-0007）。領域ごとの設計と、領域ごとの ADR の番号の範囲は [architecture/](../architecture/README.md) の 7 節を見る。

0001〜0013 は最初の設計の起票で、どれも `proposed`（人の承認を待つ）。

<!-- adr-index:start -->
| ADR | 決定 | 状態 |
| --- | --- | --- |
| [0001](0001-platform-and-stack.md) | 制御の面は共通の基盤、データプレーンは自前の PoP に置く | proposed |
| [0002](0002-data-plane-proxy-in-rust.md) | データプレーンのプロキシを Rust で自作し、汎用の crate を使う | proposed |
| [0003](0003-steering-tunnel-and-pop-selection.md) | 通信を HTTP/3 の上の流れで PoP に運び、GSLB と遅れで PoP を選ぶ | proposed |
| [0004](0004-fail-open-and-fail-closed.md) | 障害の時の開け閉めを、部品とトラフィックの種類の決定表で決める | proposed |
| [0005](0005-tls-interception-and-tenant-ca.md) | TLS をテナントごとの CA で復号し、鍵を HSM に閉じる | proposed |
| [0006](0006-policy-model-and-compilation.md) | ポリシーを 1 つのモデルで書き、PoP 向けの形に翻訳して配る | proposed |
| [0007](0007-tenant-isolation-in-shared-proxy.md) | 共有のプロキシで、テナントの鍵・メモリ・ログを分け、うるさい隣を抑える | proposed |
| [0008](0008-dlp-inline-and-async-boundary.md) | DLP は上限の中を内側で調べ、上限の外は規則の指定で扱う | proposed |
| [0009](0009-inspection-engines-boundary.md) | マルウェアの検査と ML の分類器を、提供者の境界の後ろに置く | proposed |
| [0010](0010-saas-app-and-activity-identification.md) | SaaS のアプリ・インスタンス・操作を、自前の目録と署名で見分ける | proposed |
| [0011](0011-event-logs-privacy-and-retention.md) | イベントのログは記録する項目と伏せ方を決め、日本に置いて SIEM へ出す | proposed |
| [0012](0012-identity-federation-and-user-binding.md) | テナントの IdP に任せ、端末の証明書で通信を利用者に結ぶ | proposed |
| [0013](0013-agent-boundaries.md) | AI エージェントを本番のポリシー・鍵・ログ・PoP の経路から外す | proposed |
<!-- adr-index:end -->
