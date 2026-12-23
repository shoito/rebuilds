# Roadmap: CrowdStrike

## 進め方の原則

- **最初に walking skeleton を通す。** テナントの作成 → 1 台の登録 → プロセスの起動の記録 → 1 つの規則（合成の印に当たる）→ 検知 → 画面 → 隔離と解除。Windows の仮想マシン 1 台で通す。
- **壊れない仕組みを、検知より先に作る。** `sensor-guard`、`trial` の印、輪を、2 つ目の規則を書く前に入れる。
- **PoC を先に済ませる。** `win-platform-poc`（E2 の前）、`mac-platform-poc`（E3 の前）、`sensor-cost-poc`（E4 の前）、`intel-provider-poc`（E7 の前）。
- **契約を先に固定する。** `event-contract`、バンドルの形、命令の種類、3 つの決定表。
- **長くかかる手続きを先に始める。** macOS の権利の申請、Windows の会員と署名の準備。
- **法務の確認待ちの Story は、spec を承認しない。**

## Epic

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS、CI、Aurora と RLS、署名の境界、模型の枠、監視 | 未着手 |
| E2 Windows のセンサー | 出来事、停止、通信の遮断、守られたサービス、インストール | 未着手（前に `win-platform-poc`） |
| E3 macOS のセンサー | 出来事、停止、通信の遮断、許可、インストール | 未着手（前に `mac-platform-poc`） |
| E4 センサーの核と復旧 | `sensor-guard`、`trial`、`safe_mode`、手元の保管、伏せ方、決定表 | 未着手（前に `sensor-cost-poc`。法務：L1・L7） |
| E5 規則の形と段階の配布 | 契約、コンパイラー、解釈器、輪、元気の報告 | 未着手 |
| E6 記録の流れと検索 | 受け口、保管、検索、保持 | 未着手（法務：L2） |
| E7 クラウドの検知と評判 | 相関、インシデント、評判の提供者 | 未着手（前に `intel-provider-poc`。法務：L3） |
| E8 対応と遠隔の操作 | 決定表、上限、命令、隔離 | 未着手（法務：L4・L5） |
| E9 管理画面と調査 | プロセスの木、検索、承認、SIEM、社員への知らせ | 未着手（法務：L1） |
| E10 AI の要約 | インシデントの要約、報告の下書き | 未着手（法務：L3） |
| E11 ID と端末の登録 | IdP、SCIM、役割、証明書、複製 | 未着手 |
| E12 日本の法令の対応 | `legal.*`、説明の雛形、照会の手順 | 未着手（法務：L1〜L9） |
| E13 DR | 大阪、送り直し | 未着手 |
| E14 本番の準備と GA | 90 日の試し、負荷、外部のレビュー | 未着手（法務：L9） |
| E15 Linux のサーバー（MVP の後） | サーバーのセンサー、仮想の端末 | MVP の後 |
| E16 ウイルス対策の置き換え（MVP の後） | 自前のモデル | MVP の後 |
| E17 代行の画面（MVP の後） | パートナーの会社が複数のテナントを見る | MVP の後 |

### Epic の依存

E1 はすべての前にある（図では省く）。

```mermaid
flowchart LR
    E2["E2 Windows"]
    E3["E3 macOS"]
    E4["E4 核と復旧"]
    E5["E5 規則と配布"]
    E6["E6 記録と検索"]
    E7["E7 クラウドの検知"]
    E8["E8 対応"]
    E9["E9 管理画面"]
    E10["E10 AI の要約"]
    E11["E11 ID と登録"]
    E12["E12 日本の法令"]
    E13["E13 DR"]
    E14["E14 GA"]

    E11 --> E6
    E4 --> E2
    E4 --> E3
    E4 --> E5
    E2 --> E8
    E3 --> E8
    E5 --> E7
    E6 --> E7
    E7 --> E8
    E6 --> E9
    E8 --> E9
    E9 --> E10
    E6 --> E13
    E9 --> E12
    E12 --> E14
    E13 --> E14
```

## Story

着手するときに `changes/YYMMDD-<slug>/` として起票する。工程 2 の領域の文書の「Story の候補」を、統合の工程でここに足す。

| Epic | Story |
| --- | --- |
| E1 | `dev-repo-bootstrap`、`aws-accounts-and-network`、`aurora-and-rls`、`signing-boundary-account`、`simulators-skeleton`、`flags-and-legal-config` |
| E2 | `win-platform-poc`、`win-event-source`、`win-auth-and-kill`、`win-network-isolation`、`win-protected-service`、`win-installer` |
| E3 | `mac-platform-poc`、`mac-event-source`、`mac-auth-and-kill`、`mac-network-isolation`、`mac-installer-and-mdm` |
| E4 | `sensor-cost-poc`、`sensor-guard-and-trial`、`safe-mode`、`sensor-failure-table`、`on-device-spool`、`redaction-crate`（法務：L1） |
| E5 | `event-contract`、`content-compiler`、`content-interp`、`ring-assignment`、`positive-health-reports`、`auto-stop-and-revert`、`urgent-path` |
| E6 | `device-gateway`、`event-processor`、`columnar-store-and-search`、`retention-tiers`（法務：L2）、`loss-reconciliation` |
| E7 | `intel-provider-poc`、`correlator`、`incident-grouping`、`rule-stages`、`false-positive-feedback`、`intel-adapter`（法務：L3） |
| E8 | `response-table`、`command-signer`、`isolation-and-release`、`offline-release-code`、`file-quarantine`（法務：L5）、`file-collection`（法務：L4・L5） |
| E9 | `incident-view`、`process-tree`、`approvals`、`exclusions-ui`、`siem-export`、`employee-notice`（法務：L1） |
| E10 | `incident-summary`（法務：L3）、`summary-eval` |
| E11 | `idp-and-scim`、`roles-and-step-up`、`device-enrollment`、`clone-detection`、`device-retirement` |
| E12 | `legal-config-catalog`、`legal-request-procedure`（法務：L8） |
| E13 | `osaka-dr`、`resend-after-outage` |
| E14 | `pilot-90-days`、`load-tests`、`external-review`、`bad-content-drill`、`ga-decision`（法務：L9） |

## エージェントに任せないこと

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 規則の公開と、段を上げること | 6 万台の動きが変わる | 署名の境界で 2 人の承認。輪 |
| 輪の再開と、緊急の道の使用 | 止まった理由の判断が要る | `rollout-service` は人の再認証を求める |
| 端末への命令、隔離の承認 | 顧客の業務に直に効く | エージェントの資格では `command-signer` を呼べない |
| 決定表・上限・輪の条件の変更 | 試験を通すために緩めうる | CODEOWNERS で QA とテックリード |
| 命令の種類を足すこと | 攻撃者にも使える道になる | セキュリティの承認。lint |
| ドライバーを足すこと | OS を止めうる | ADR-0002 の見直し。成果物の検査 |
| テナントの記録を見ること | 社員の行動の記録である | 本番に経路を持たない |
| 攻撃の手順や検知の避け方を書くこと | 公開のリポジトリである | レビューの観点（ADR-0013） |
| 法務と PM の判断 | 解釈と範囲は人が決める | spec を承認しない |

## 後回しにしたもの

- 仮想の端末（VDI）、Linux のサーバー、コンテナ、スマートフォン
- 自前の機械学習のモデルと、検体の大きな置き場所
- USB などの機器の制御、端末の防火壁の管理
- 自由な遠隔のシェル（出さない方針。P5）
- 端末の自動の修復（書き換えられた設定を元に戻す）
