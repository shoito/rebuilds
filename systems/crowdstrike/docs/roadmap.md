# Roadmap: CrowdStrike

## 進め方の原則

- **最初に walking skeleton を通す。** テナントの作成 → 1 台の登録 → プロセスの起動記録 → 1 つの規則（合成の印に当たる）→ 検知 → 画面 → 隔離と解除。Windows の仮想マシン 1 台で通す。
- **壊れない仕組みを検知より先に作る。** `sensor-guard`、`trial` の印、リングを、2 つ目の規則を書く前に入れる。
- **Windows を使えるかを最初に確認する。** `mvi-and-signing-readiness` で、会員の条件、会員になる前の試験の署名、第三者の試験の時期の 3 つに応答を得る。回答がそろうまで、E2 の spec を承認しない（[ADR-0017](decisions/0017-windows-protected-service-and-membership.md)）。会員になれない、または遅れる時は、macOS を先に出す（P9）。ドライバーは作らない。
- **PoC を先に済ませる。** `win-platform-poc`（`mvi-and-signing-readiness` の後、E2 の前）、`mac-platform-poc`（E3 の前）、`sensor-cost-poc`（E4 の前）、`rollout-baseline-poc`（E5 の前）、`intel-provider-poc`（E7 の前）。
- **普段の無応答率を、リングを作る前に測る。** 何も配らない時の率が 1% を大きく超えると、普段の経路が R2 の入口で止まり続ける。
- **契約を先に固定する。** `event-contract`、バンドルの形式、命令の種類、3 つの決定表。
- **長くかかる手続きを先に始める。** macOS の権利の申請（`mac-entitlement-request`）、Windows の会員と署名の準備、法務の確認。
- **法務の確認待ちの Story は、spec を承認しない。**
- **L1・L2・L7 と、L4 の通知の部分は、90 日の試験運用の前に結論が必要である。** 人が使う端末を登録するゲートだからである。自社の社員のリング（R1）も同じゲートで止める（[ADR-0063](decisions/0063-legal-config-catalog-with-minimal-collection.md)）。GA の 90 日以上前になる（P44）。

## Epic

| Epic | 目的 | 状態 |
| --- | --- | --- |
| E1 基盤 | AWS、CI、Aurora と RLS、署名の境界、モデルの枠、監視 | 未着手 |
| E2 Windows のセンサー | イベント、停止、通信の遮断、守られたサービス、インストール | 未着手（最初に `mvi-and-signing-readiness`、次に `win-platform-poc`） |
| E3 macOS のセンサー | イベント、停止、通信の遮断、許可、インストール | 未着手（前に `mac-platform-poc`） |
| E4 センサーのコアと復旧 | `sensor-guard`、`trial`、`safe_mode`、ローカルの保管、マスキング、決定表 | 未着手（前に `sensor-cost-poc`。法務：L1・L7） |
| E5 規則の形式と段階的な配布 | 契約、コンパイラ、解釈器、リング、正常稼働の報告 | 未着手（前に `rollout-baseline-poc`） |
| E6 記録の流れと検索 | 受け口、保管、検索、保持 | 未着手（法務：L2・L7・L8） |
| E7 クラウドの検知とレピュテーション | 相関、インシデント、レピュテーションの提供者 | 未着手（前に `intel-provider-poc`。法務：L3） |
| E8 対応と遠隔の操作 | 決定表、上限、命令、隔離 | 未着手（法務：L4・L5） |
| E9 管理画面と調査 | プロセスのツリー、検索、承認、SIEM、社員への通知 | 未着手（法務：L1） |
| E10 AI の要約 | インシデントの要約、報告の下書き | 未着手（法務：L3） |
| E11 ID と端末の登録 | IdP、SCIM、役割、証明書、複製 | 未着手（人が使う端末の登録は、法務：L1・L2・L7・L4 の通知） |
| E12 日本の法令の対応 | `legal.*`、説明の雛形、照会の手順 | 未着手（法務：L1〜L9） |
| E13 DR | 大阪、再送 | 未着手 |
| E14 本番の準備と GA | 90 日の試験運用、負荷、外部のレビュー | 未着手（テスト用の前に、法務：L1・L2・L7・L4 の通知。GA の前に L5・L8・L9） |
| E15 Linux のサーバー（MVP の後） | サーバーのセンサー、仮想の端末 | MVP の後 |
| E16 ウイルス対策の置き換え（MVP の後） | 自前のモデル | MVP の後 |
| E17 代行の画面（MVP の後） | パートナーの会社が複数のテナントを見る | MVP の後 |

### Epic の依存

E1 はすべての前にある（図では省く）。

```mermaid
flowchart LR
    E2["E2 Windows"]
    E3["E3 macOS"]
    E4["E4 コアと復旧"]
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
    E8 --> E13
    E11 --> E8
    E12 --> E11
    E12 --> E14
    E10 --> E14
    E9 --> E14
    E13 --> E14
```

- E12 のうち `legal-config-catalog` と `human-device-intake-gate` は、ほかの Epic と並べて早く始める。人が使う端末の登録（E11）と 90 日の試験運用（E14）の前に必要である。
- E8 が E11 に頼るのは、承認の鍵登録（`approver-passkeys-in-signer`）が、命令の署名前に必要なためである。
- E13 が E8 に頼るのは、切り替え後に隔離の状態を照合するためである。
- 会員の応答が遅れた時は、E3 を E2 より先に進める。

## Story

着手するときに `changes/YYMMDD-<slug>/` として起票する。領域の文書の「Story の候補」は、統合（2026-12-23）でここに足した。初めの `command-signer` と `isolation-and-release` は、E8 の 6 つの Story（`signer-limit-ledger`、`command-kinds-and-verify`、`isolation-desired-state`、`reconnect-resign`、`isolation-survives-reboot`、`large-isolation-delay`）に分けた。

| Epic | Story |
| --- | --- |
| E1 | `dev-repo-bootstrap`、`aws-accounts-and-network`、`scp-region-lock`、`aurora-and-rls`、`tenant-context-package`、`signing-boundary-account`、`key-inventory-and-iam-checks`、`trust-list-format-and-roots`、`signing-sequence-with-generation`、`operator-jit-access`、`simulators-skeleton`、`flags-and-legal-config`、`telemetry-schema-allowlist`、`watch-account-and-heartbeats`、`cloud-deploy-stages`、`repro-build-poc`、`sensor-release-pipeline`、`device-lab-bootstrap`、`lab-dual-boot-poc` |
| E2 | `mvi-and-signing-readiness`（最初）、`win-platform-poc`、`win-event-source`、`win-auth-and-kill`、`win-network-isolation`、`win-protected-service`、`win-installer` |
| E3 | `mac-entitlement-request`（最初）、`mac-platform-poc`、`mac-event-source`、`mac-auth-and-kill`、`mac-network-isolation`、`mac-installer-and-mdm`、`mac-extension-revert` |
| E4 | `sensor-cost-poc`、`sensor-guard-and-trial`、`safe-mode`、`sensor-failure-table`、`sensor-resource-levels`、`on-device-spool`（法務：L1・L7）、`redaction-crate`（法務：L1）、`sensor-defaults-to-no-upload`（法務：L1・L7）、`guard-self-update`、`sensor-self-protection`、`trust-list-in-sensor`、`sensor-heartbeat-and-going-offline` |
| E5 | `rollout-baseline-poc`（最初）、`event-contract`、`contract-window-tests`、`content-compiler`、`content-interp`、`rules-repo-and-publish`、`publish-gates`、`release-evidence-gate`、`ring-assignment`、`positive-health-reports`、`rollout-judgement`、`auto-stop-and-revert`、`urgent-path`、`sensor-rings`、`tenant-timing-and-config-rollout`、`trust-list-rollout` |
| E6 | `device-gateway`、`event-processor`、`cloud-redaction-check`、`backlog-admission`、`columnar-store-and-search`、`retention-tiers`（法務：L2）、`evidence-copy`（法務：L2・L8）、`loss-reconciliation`、`silence-monitor` |
| E7 | `intel-provider-poc`、`correlator`、`rarity-table`、`incident-grouping`、`incident-notifications`、`rule-stages`、`false-positive-feedback`、`exclusion-model`、`intel-adapter`（法務：L3）、`hash-bundle` |
| E8 | `response-table`、`signer-limit-ledger`、`command-kinds-and-verify`、`isolation-desired-state`、`reconnect-resign`、`offline-release-code`、`isolation-survives-reboot`、`large-isolation-delay`、`file-quarantine`（法務：L5）、`file-collection`（法務：L4・L5）、`samples-account-and-handover`（法務：L4・L5） |
| E9 | `incident-view`、`process-tree`、`timeline-with-gaps`、`untrusted-text-component`、`bounded-search-ui`、`approvals`、`approval-payload-binding`、`exclusions-ui`、`siem-export`（宛先が国外の時は、法務：L3）、`employee-notice`（法務：L1）、`isolation-screen-on-device`（法務：L1）、`quiet-devices-weekly-list`、`console-accessibility` |
| E10 | `summary-worker-isolation`、`incident-summary`（法務：L3）、`summary-citation-check`、`summary-eval` |
| E11 | `idp-and-scim`、`roles-and-step-up`、`approver-passkeys-in-signer`、`break-glass-admins`、`enrollment-tokens`、`device-enrollment`、`hardware-key-attestation`、`mdm-reconciliation`、`cert-renewal-and-revocation`、`clone-detection`、`reenrollment-inherits-isolation`、`device-retirement`、`os-account-links` |
| E12 | `legal-config-catalog`（最初）、`human-device-intake-gate`、`legal-config-to-sensor`、`tenant-attestation-records`（法務：L1）、`legal-request-procedure`（法務：L8）、`scoped-legal-hold`（法務：L8）、`incident-evidence-export`（法務：L9） |
| E13 | `osaka-dr`、`signing-generation-switch`、`post-switch-reconciliation`、`resend-after-outage`、`failback-to-tokyo` |
| E14 | `pilot-90-days`（法務：L1・L2・L7・L4 の通知）、`load-tests`、`cost-actuals`、`silence-threshold-tuning`、`watch-devices-end-to-end`、`external-review`、`full-prod-compromise-pentest`、`root-key-ceremony-drill`、`bad-content-drill`、`ga-decision`（法務：L5・L8・L9） |

## エージェントに任せないこと

| 任せないこと | 理由 | 誤りを止める仕組み |
| --- | --- | --- |
| 規則の公開と、段階を上げること | 6 万台の動きが変わる | 署名の境界で 2 人の承認。リング |
| リングの再開と、緊急の経路の使用 | 止まった理由の判断が必要 | `rollout-service` は人の再認証を求める |
| 端末への命令、隔離の承認 | 顧客の業務に直に効く | エージェントの資格情報では `command-signer` を呼べない |
| 決定表・上限・リングの条件の変更 | 試験を通すために緩めうる | CODEOWNERS で QA とテックリード |
| 命令の種類を追加すること | 攻撃者にも使える経路になる | セキュリティの承認。lint |
| ドライバーを追加すること | OS を止めうる | ADR-0002 の見直し。成果物の検査 |
| テナントの記録を見ること | 社員の行動の記録である | 本番に経路を持たない |
| 攻撃の手順や検知の避け方を書くこと | 公開リポジトリである | レビューの観点（ADR-0013） |
| 法務と PM の判断 | 解釈と範囲は人が決める | spec を承認しない |

## 後回しにしたもの

- 仮想の端末（VDI）、Linux のサーバー、コンテナ、スマートフォン
- 自前の機械学習のモデルと、検体の大きな置き場所
- USB などの機器の制御、端末のファイアウォールの管理
- 自由な遠隔のシェル（出さない方針。P5）
- 端末の自動修復（書き換えられた設定を元に戻す）
