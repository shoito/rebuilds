# Runbook: デプロイとロールバック

- Owner: Ops
- 対応するアラート: デプロイ中の自動ロールバック、Web のクライアントの段階の止める条件（[README.md](README.md) の 4 節）
- 最終確認日: 2026-10-04

方針の正本は [README.md](README.md) の 3 節、仕組みは [delivery.md](../architecture/delivery.md) の 4・5 節にある。

## 症状

- ECS のデプロイのサーキットブレーカー、またはアラーム（5xx、書き込みの p99、4xx の率、展開の索引の照合の不一致、CalDAV の 4xx の急増）で、自動ロールバックが起きた。
- Web のクライアントの段階の止める条件（JavaScript のエラー率 2 倍など）に当たった。
- デプロイ後に、照合・応答の監査・合成監視で異常が出た。

## 影響

デプロイの途中の新旧のバージョンの混在。予定の読み書きの SLO、展開の正しさ、権限の分離を消費しうる。

## 確認

1. どのサービスのどのバージョンか。デプロイの順（マイグレーション → api・caldav・booking・auth → relay → worker-* → realtime → Web の資産）のどこで止まったか。
2. 自動ロールバックの理由のアラームと、新旧のバージョンでの指標の比較。
3. 同じリリースに、マイグレーションの縮める・消す段階が入っていないか（入っていれば、前のバージョンへ戻せない。CI で 1 つの PR に入らないことを確認しているが、リリース全体で確認する）。
4. 展開・時刻・権限のパッケージ（`packages/recurrence`・`tz`・`tzdata`・`policy`・`writer`）の変更が入っているか。

## 対処

### サーバー

1. 未完成の振る舞いが原因なら、`release.*` のフラグを戻す。
2. それ以外は 1 つ前のイメージへ戻す。マイグレーションは広げる段階だけなので、前のバージョンが現在の DB で動く。
3. **展開・時刻・権限の規則の不具合**はフラグで戻さない。前のイメージへ戻し、次を行う：
   - 展開（`expand()`）：新しいバージョンで書いた期間の展開の索引を、`expander` が前のバージョンの `expand()` で作り直す（照合の不一致が 0 に戻るまで見る）。
   - 権限（`redact()`・`can()`）：戻す前に、漏れている経路を `ops.*` で止める（検索、ICS の公開、Webhook など）。漏れの範囲は `access-leak-response.md`（予定）と [incident-response.md](incident-response.md)。
   - 時刻（`resolve()`）：AppConfig の `tzdata.active_version` が原因なら [tzdb-update.md](tzdb-update.md) のロールバック。
4. `worker-reminder-scheduler`・`worker-notifier` の戻しも、毎時 05〜15 分・35〜45 分に始める。集中の時間帯に入ったら待つ。

### Web のクライアント

1. CloudFront KeyValueStore のバージョンごとの割合で、新しいバージョンを 0% にする。開いたままのタブは、次の起動で前のバージョンのシェルを使う。
2. 最低バージョン（`<Brand>-Client-Min`）を上げていたら、前の値に戻す。
3. ローカル DB のバージョン（`cache_schema`）を変えていたバージョンは、戻すとローカル DB を作り直す（捨ててよいコピー。失うものはない）。

### マイグレーション

- 縮める段階の後は前のバージョンへ戻さない。前へ進めて直す。
- 展開の索引の構造の変更はシャドー表で行うので、読み出しの切り替えを戻すだけで済む（[ADR-0049](../decisions/0049-tzdata-rollout-and-schema-change-ordering.md)）。

## リリース前

- CalDAV・招待に触れたリリースは、相互運用手動の確認の表（K9。[delivery.md](../architecture/delivery.md) の 2.3 節の段 3）を通す。
- エラーバジェットの残りと、凍結の時間帯（[README.md](README.md) の 3.1 節）を確認する。

## エスカレーション

- 自動ロールバックが 2 回続いた、または戻しても指標が戻らない：テックリードと Ops の責任者。
- 権限の漏れの疑い：SEV1 として [incident-response.md](incident-response.md)。

## 事後

- 調査結果を `changes/` の新しい `intent.md` として起票する（Maintain 段階）。
- 自動ロールバックの条件に足りないものがあれば、[delivery.md](../architecture/delivery.md) の 4 節への変更を起票する。
