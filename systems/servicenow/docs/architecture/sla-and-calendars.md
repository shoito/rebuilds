# SLA and calendars: ServiceNow

業務カレンダー（営業時間、タイムゾーン、祝日、会社の休日）、日本の祝日のデータの取り込み（内閣府の CSV、バージョン付き）、SLA・OLA の定義（開始・一時停止・再開・停止・リセット・取り消し、さかのぼりの開始）、期限の計算（純粋な関数）、タイマーの登録、警告と違反の通知、カレンダーの変更のときの計算し直しを決める。

前提の決定は、SLA の期限をカレンダーから計算してタイマーに登録し、計時の核を純粋な関数にし、日本の祝日を内閣府の CSV から取り込んだバージョン付きの表にすること（[ADR-0004](../decisions/0004-workflow-and-sla-engine.md)）、そして [AGENTS.md](../../AGENTS.md) の「SLA とカレンダー」の規則（純粋な関数、性質ベーステスト、カレンダーとタイムゾーンのジェネレーター、祝日をコードに埋め込まない）である。この文書で決めたことは次の ADR にある。

| ADR | 決定 |
| --- | --- |
| [0019](../decisions/0019-business-calendar-and-pure-time-functions.md) | カレンダーは IANA のタイムゾーンの上の週の型・祝日の集合のバージョン・会社の休日・例外の不変のバージョンで持ち、計時は秒の単位の半開区間の上の純粋な関数 2 つで行う。祝日はその暦の日の 0〜24 時を除く。期限は「業務時間がちょうど d になる最も早い時刻」 |
| [0020](../decisions/0020-japanese-holiday-data.md) | 内閣府の CSV を月に 1 回取りに行き、内容のハッシュが変われば草案のバージョンを作る。法の規則から求めた振替休日・国民の休日との突き合わせと人の承認を経て公開する。収録の範囲の外は祝日なしで計算し、印を付けて後で計算し直す |
| [0021](../decisions/0021-sla-definitions-and-timers.md) | SLA の定義はバージョン付きで、計時の行は定義のバージョン・カレンダーのバージョン・タイムゾーンを開始の時に固定する。条件の評価は保存と同じトランザクションで、停止 ＞ リセット ＞ 取り消し ＞ 一時停止・再開の順。警告は 50%・75%、違反は 100% のタイマー。違反の事実は後の計算し直しで取り消さない |

この文書の決定表・性質は設計の草案である。ID は E5 の各変更の `spec.md` に移すときに確定する。

## 1. 目的と範囲

- 扱う：カレンダーのモデルとバージョン、計時の純粋な関数、祝日のデータの取り込みとバージョン、SLA の定義、計時の行のステートマシン、保存の時の条件の評価、期限と警告・違反のタイマー、通知の依頼、カレンダー・祝日・定義の変更のときの計算し直し、残り時間の表示。
- 扱わない：タイマーの表と取得の仕組み（[workflow-engine.md](workflow-engine.md) の 5・8 節。SLA は `priority = 0` で共有する）、通知の本文と配信（`notifications-and-email-ingest.md`）、SLA の達成率のレポート（`reports.md`）、当番表とエスカレーション（`assignment-and-on-call.md`。業務カレンダーの関数は共有する）、優先度の表（`itsm-processes.md`）。

## 2. 本家と外の資料（確かめたこと）

| 項目 | 内容 | 出典（2026-09-28 に確認） |
| --- | --- | --- |
| SLA の定義の種類 | SLA、OLA、Underpinning contract。目標は「なし」「応答」「解決」 | [Create an SLA definition](https://www.servicenow.com/docs/bundle/zurich-it-service-management/page/product/service-level-management/task/t_CreateAnSLADefinition.html) |
| 長さ | 利用者が指定する長さ、または相対の長さ（将来の日付から計算） | 同上 |
| スケジュールの取り方 | スケジュールなし（24 時間 365 日）、SLA の定義のスケジュール、タスクのフィールドのスケジュール | 同上 |
| タイムゾーンの取り方 | 呼び出し元のタイムゾーン、SLA の定義のタイムゾーン、CI の場所、タスクの場所、呼び出し元の場所 | 同上 |
| 条件 | 開始・一時停止・停止・リセット。取り消しの時点：「開始の条件を満たさなくなったとき」（既定）、「取り消しの条件を満たしたとき」、「しない」。再開の時点：「一時停止の条件を満たさなくなったとき」（既定）、「再開の条件を満たしたとき」 | 同上 |
| さかのぼりの開始 | 開始の時刻を、タスクの日時のフィールド（例：作成の時刻）にできる。さかのぼりの一時停止を選ぶと、その間の一時停止の時間も数える | 同上。さかのぼりの一時停止は、さかのぼりの開始から今までにたまった一時停止の時間を新しい計時の行に入れ、違反の時刻をその分だけ後ろにずらす（[Configure SLA retroactive start and pause](https://www.servicenow.com/docs/r/it-service-management/service-level-management/t_UseSLARetroactiveStartAndPause.html)） |
| 計時の更新 | 違反までの近さで分けた 6 つの定期のジョブで更新する（10 分以内は 1 分ごと、1 時間以内は 10 分ごと、1 日以内は 1 時間ごと、30 日以内は毎日、30 日より先は 5 日ごと、違反済みは毎日）。一時停止の行は対象外 | [Scheduled jobs for SLA](https://www.servicenow.com/docs/r/it-service-management/service-level-management/c_ScheduledJobsForSLA.html) |
| 祝日のスケジュール | 祝日は、除外の型の予定を持つ子のスケジュールとして、営業時間のスケジュールに付ける。毎年の繰り返しの設定がないと効かない | コミュニティの記事で確認（[SLA Schedule excluding Holidays](https://www.servicenow.com/community/sysadmin-forum/sla-schedule-excluding-holidays/m-p/2530767)）。公式の文書は未検証（本家の振る舞いで、設計の前提ではない） |
| 警告の既定 | 既定の SLA のワークフローが 50%・75% で警告、100% で違反の事象を出す | コミュニティの記事で確認（[Send 50% and 75% SLA notifications](https://www.servicenow.com/community/developer-forum/send-50-and-75-sla-notifications/m-p/1442198)）。公式の文書は未検証（本家の振る舞いで、設計の前提ではない。本システムの既定は 6.1 節） |
| 日本の祝日の CSV | 内閣府が「昭和 30 年（1955 年）から令和 9 年（2027 年）国民の祝日（csv 形式）」を公開。翌々年の分（令和 10 年）は前年の 2 月に掲載する | [国民の祝日について](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html) |
| CSV の形 | `https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv`。Shift_JIS、見出し「国民の祝日・休日月日,国民の祝日・休日名称」、日付は `YYYY/M/D`（0 で埋めない）。振替休日と国民の休日は、どちらも名称が「休日」（例：`2026/5/6,休日`（振替）、`2026/9/22,休日`（国民の休日））。取得の時点で 21,538 バイト、更新の日時は 2026-02-02 | CSV を取得して確認 |
| 振替休日・国民の休日 | 祝日が日曜日に当たるときは、その日の後で最も近い祝日でない日を休日とする（第 3 条第 2 項）。前日と翌日が祝日である祝日でない日は休日とする（第 3 条第 3 項） | [国民の祝日について](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html) |
| CSV の利用の条件 | ページに利用の条件の記載はない。内閣府のサイトの利用規約は、権利の表記のないコンテンツに公共データ利用規約（第 1.0 版）を当てる。この規約は商用の利用を認め、出典の記載（加工したときはその旨も）を求め、数値のデータ・簡単な表は著作権の保護の対象でないとする | [内閣府ホームページ利用規約](https://www.cao.go.jp/notice/rule.html)、[公共データ利用規約（第 1.0 版）](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0)。当てはめの判断は法務の L9 |
| ITIL 4 のサービスレベル管理 | 目的は、事業に基づくサービスレベルの目標を定め、提供をそれに照らして評価・監視・管理すること。ITIL 4 は OLA・UC の区別を用語から外した | [What's New and Changed in the ITIL 4 Service Level Management Practice](https://www.beyond20.com/blog/itil-4-service-level-management-practice/)（二次の資料。PeopleCert の原典は会員向けで未検証。画面の文言の理由にだけ使い、設計の前提にしない） |

- 本システムは、SLA・OLA・UC の種類を定義の属性として持つ（本家と同じ）。ITIL 4 が用語の区別を外したことは、画面の文言で「SLA」を総称に使う理由にする。種類ごとの振る舞いの違いは持たない（レポートの絞り込みにだけ使う）。
- 本家の「定期のジョブで更新する」方式は採らない（[ADR-0004](../decisions/0004-workflow-and-sla-engine.md)）。

## 3. カレンダー（[ADR-0019](../decisions/0019-business-calendar-and-pure-time-functions.md)）

### 3.1 モデル

```
Calendar（バージョンごとに不変）{
  time_zone: IANA の名前（例：Asia/Tokyo、America/New_York）
  weekly: [ { weekday: 1..7（月..日）, start: "HH:MM", end: "HH:MM" } ... ]
            end ≤ start のときは翌日の end まで（日付をまたぐ営業時間）
            end = "24:00" を許す
  holiday_sets: [ { set_id, version: 固定のバージョン | "latest" } ]    ← 国民の祝日など
  company_holidays: [ { from: "YYYY-MM-DD", to: "YYYY-MM-DD", name } ]   ← 年末年始など
  exceptions: [ { from: 現地の日時, to: 現地の日時, kind: "closed" | "open" } ]
}
none（カレンダーなし）＝ すべての時間を数える（24 時間 365 日）
```

| 表 | 列 |
| --- | --- |
| `calendar` | `tenant_id`、`id`、`stable_key`、`name`、`active_version_id` |
| `calendar_version` | `tenant_id`、`id`、`calendar_id`、`version_no`、`definition`（上の形）、`resolved_holiday_versions`（`latest` を公開の時点で解いたバージョンの組）、`content_hash`、`published_at` |
| `holiday_set` | `id`、`tenant_id`（国民の祝日は NULL＝全テナント共通）、`source`（`jp_cabinet_office` / `tenant`）、`name` |
| `holiday_set_version` | `id`、`set_id`、`version_no`、`status`（`draft` / `published` / `retired`）、`covers_from`、`covers_to`、`source_sha256`、`fetched_at`、`approved_by`、`published_at`、`diff_summary` |
| `holiday` | `set_version_id`、`date`、`name`、`kind`（`national` / `substitute` / `citizens` / `tenant`） |

- **カレンダーのバージョンは、祝日の集合の `latest` を公開の時点で具体的なバージョンに解いて持つ。** 祝日の集合に新しいバージョンが出たら、`latest` を参照するカレンダーの新しいバージョンを自動で作る（8 節）。計時の行は、常に具体的なバージョンの組を指す。
- テナントの作成のときの既定のカレンダー：「平日 9:00〜18:00、Asia/Tokyo、国民の祝日（`latest`）、会社の休日 12/29〜1/3」。テナントは変えられる（決定。13 節）。
- 本家の「子のスケジュールとして祝日を付け、除外の予定を持つ」形（2 節）は写さない。祝日の集合をバージョン付きの別の表にし、カレンダーから参照する。

### 3.2 業務時間の区間

- カレンダーの意味は、UTC の時刻の上の**業務時間の区間の列**（互いに重ならず、昇順の半開区間 `[s, e)`）である。
- 区間の作り方（現地の暦の日 D ごと）：
  1. D の曜日の `weekly` の項目から、現地の `[D start, D end)`（または日付をまたぐとき `[D start, D+1 end)`）を作る。
  2. `exceptions` の `open` を足し、`closed` を引く。
  3. 祝日（祝日の集合のバージョンの日付）と会社の休日の日付 H について、現地の `[H 00:00, H+1 00:00)` を引く。**日付をまたぐ営業時間では、祝日の日付にかかる部分だけを引く。**
  4. 現地の時刻を、IANA のタイムゾーンで UTC に直す。存在しない現地の時刻（夏時間の始まりの空白）は、空白の直後の時刻に寄せる。2 回ある現地の時刻（夏時間の終わり）は、区間の始まりは早い方、終わりは遅い方を採る（その日の営業時間の実際の長さを数える）。
  5. 重なる区間・隣り合う区間をまとめる。
- 時刻は整数の秒で扱う。入力の時刻は秒に切り捨てる（K2 の「1 秒の差もなく一致」の単位）。

## 4. 計時の関数（[ADR-0019](../decisions/0019-business-calendar-and-pure-time-functions.md)）

### 4.1 形

```ts
type Instant = number;           // UTC の Unix 秒（整数）
type Seconds = number;           // 0 以上の整数
type CompiledCalendar = {
  intervals(from: Instant, to: Instant): Iterable<[Instant, Instant]>;  // 3.2 節の区間を遅延して出す
  horizon: Instant;              // 区間を出せる最後の時刻（祝日のバージョンの収録の範囲など。5.4 節）
};

addBusinessTime(start: Instant, d: Seconds, cal: CompiledCalendar | null): Result<Instant, CalendarError>
businessTimeBetween(from: Instant, to: Instant, cal: CompiledCalendar | null): Seconds
```

- どちらも純粋な関数で、現在の時刻・DB・キャッシュを読まない（[AGENTS.md](../../AGENTS.md)）。`CompiledCalendar` は、カレンダーのバージョンと祝日のバージョンから作った値で、呼び出す側が渡す。
- `cal = null`（カレンダーなし）のとき、`addBusinessTime(s, d) = s + d`、`businessTimeBetween(f, t) = max(0, t − f)`。

### 4.2 意味

- `businessTimeBetween(f, t)`：`f ≥ t` なら 0。そうでなければ、`[f, t)` と業務時間の区間の重なりの長さの合計。
- `addBusinessTime(s, d)`：
  - `d = 0` なら `s`。
  - `d > 0` なら、`businessTimeBetween(s, t) = d` を満たす**最も早い** `t`。区間の中で d を使い切ったら、その時刻（区間の終わりちょうどのこともある）を返す。次の区間の始まりへ進めない。
  - 例：営業時間 9:00〜18:00、`s` = 17:00、`d` = 1 時間 → 同じ日の 18:00。`d` = 2 時間 → 翌営業日の 10:00。
- `s` が業務時間の外なら、次の区間の始まりから数える（`businessTimeBetween` の定義から自然にそうなる）。
- 業務時間が 1 秒もないまま、`s` から 5 年先まで進んだら、`CalendarError.no_working_time` を返す（無限の探索を防ぐ）。

### 4.3 計算の方法

- 区間は、年ごとにまとめて作り、`(calendar_version_id, 年)` をキーにプロセスの中にキャッシュする（キャッシュは呼び出す側が持つ。関数の中ではない）。
- `addBusinessTime` は、区間を順にたどり、1 つの区間の長さを丸ごと引ける間は引き、最後の区間の中で残りを足す。長い d（数週間）は、週ごとの業務時間の合計で先に大きく進めてから細かくたどる（祝日の週は個別に数える）。
- 参照の実装：1 分ごと（秒の端数は別に数える）に業務時間かを判定する素朴な実装を、テストのためだけに持つ（11.2 節）。K2 の「参照の実装と 1 秒の差もなく一致」の参照はこれである。

### 4.4 カレンダーの誤り（保存の時の検証）

DT-CAL-001：

| # | 検査 | 結果 |
| --- | --- | --- |
| 1 | タイムゾーンが IANA の名前でない | 422 |
| 2 | `weekly` の時刻の書式、`start = end`（長さ 0） | 422 |
| 3 | 同じ曜日の項目が重なる | 422 `overlapping_hours` |
| 4 | 週の業務時間の合計が 0（`exceptions` の `open` もない） | 422 `no_working_time` |
| 5 | `company_holidays` の `from > to`、または 1 つの範囲が 366 日を超える | 422 |
| 6 | 参照する祝日の集合がない、または `published` のバージョンがない | 422 |
| 7 | そのほか | 保存する（新しいバージョン） |

## 5. 日本の祝日のデータ（[ADR-0020](../decisions/0020-japanese-holiday-data.md)）

### 5.1 取り込みの流れ

```
月に 1 回（毎月 1 日と、2 月は毎週）＋ 運用者の手動の実行
  1. CSV を取得する（HTTPS。取得の元の URL は設定に持つ。コードに埋めない）
  2. SHA-256 が最新のバージョンの source_sha256 と同じなら終わる
  3. Shift_JIS → UTF-8、見出しの行を確かめ、行を解析する（YYYY/M/D, 名称）
  4. 検証（DT-HOL-001）
  5. 草案のバージョン（status = draft）を作り、前のバージョンとの差分（足した日・消えた日・名称の変更）を diff_summary に入れる
  6. 運用者（Ops）に承認を依頼する（2 人目の確認。差分を見て承認する）
  7. 承認で published にする。前のバージョンは retired にしない（固定のバージョンを参照するカレンダーのため残す）
  8. latest を参照するカレンダーの新しいバージョンを作り、動いている計時を計算し直す（8 節）
```

- CSV の取得の失敗（通信、404、見出しの違い）は、SEV4 で知らせ、翌日に再び試す。データを変えない。
- **祝日のデータは、コードにもテストのフィクスチャーのコードにも埋め込まない。** テストでは、取り込んだ CSV のファイルそのもの（固定のバージョン）を読み込む（[AGENTS.md](../../AGENTS.md)）。

### 5.2 検証（DT-HOL-001）

| # | 検査 | 失敗のとき |
| --- | --- | --- |
| 1 | 見出しが「国民の祝日・休日月日,国民の祝日・休日名称」 | 取り込みを止める（`header_changed`）。形式の変更として人が調べる |
| 2 | すべての日付が正しい暦の日付、重複がない | 止める |
| 3 | 収録の年が 1955 年から切れ目なく続き、最後の年が前のバージョンの最後の年以上 | 止める |
| 4 | 名称が「休日」の日は、法の規則（第 3 条第 2 項・第 3 項）で、名称が「休日」以外の日から求めた振替休日・国民の休日の集合と一致する | 草案にするが、承認の画面で強く示す（`rule_mismatch`）。法の改正（特例の法律による移動など）で規則だけでは決まらない日がありうるため、止めはしない |
| 5 | 取り込みの日より前の日付が、前のバージョンから変わった（足された・消えた） | 草案にするが、承認に 2 人目を要る（`past_changed`）。過去の計時の結果に関わるため |
| 6 | 前のバージョンより日付の数が 5% 以上減った | 止める（取得の誤りの疑い） |

- `kind` の付け方：名称が「休日」で、第 3 条第 2 項で説明できる日は `substitute`、第 3 項で説明できる日は `citizens`、どちらでもなければ `national`（名称は「休日」のまま）。計時は `kind` を使わない（すべて休み）。`kind` は画面の表示とテストのジェネレーターのために持つ。

### 5.3 テナントの祝日

- テナントは、自分の祝日の集合（`source = tenant`。創立記念日、地域の祭りの日など）を作れる。バージョンの扱いは国民の祝日と同じだが、承認はテナントの `sla_admin` が行う。
- 海外の拠点の祝日（米国の祝日など）は、MVP ではテナントの祝日の集合として手で入れる。国ごとの公式のデータの取り込みは MVP の後（持ち越し）。

### 5.4 収録の範囲の外

- 祝日の集合のバージョンは `covers_to`（CSV の最後の年の 12 月 31 日）を持つ。計時の関数は、`covers_to` より後の日付を「祝日なし」として計算する。
- 期限が `covers_to` を越える計時の行は、`calendar_coverage_exceeded = true` にする。翌年の分を含む新しいバージョンが公開されたら、8 節の計算し直しの対象になる。
- 内閣府の掲載の時期（前年の 2 月）から、通常は 10 か月以上先まで収録される。`today + 10 か月 > covers_to` になったら、SEV4 で取り込みの遅れを知らせる。

## 6. SLA の定義と計時の行（[ADR-0021](../decisions/0021-sla-definitions-and-timers.md)）

### 6.1 定義

| 列 | 意味 |
| --- | --- |
| `id`、`stable_key`、`version_no`、`content_hash` | メタデータの共通の列。定義はバージョン付き（公開で新しいバージョン）。表は定義の `sla_def` と不変のバージョンの `sla_def_version` に分ける（[data-model/sla-and-calendars.md](data-model/sla-and-calendars.md) の 4 節） |
| `name`、`kind`（`sla` / `ola` / `uc`）、`target`（`none` / `response` / `resolution`） | |
| `table_id` | 対象のクラス。子のクラスにも効く |
| `duration` | 業務時間の秒（MVP は長さだけ。相対の長さは持ち越し） |
| `schedule_source` | `none`（24 時間 365 日）/ `definition`（`calendar_id`）/ `task_field`（タスクの参照のフィールド。値が空なら `definition` の既定） |
| `tz_source` | `requester` / `definition` / `ci_location` / `task_location` / `requester_location`。値が取れなければカレンダーのタイムゾーン |
| `start_condition`、`pause_condition`、`stop_condition`、`reset_condition` | 式の言語の条件（保存の後の値で評価） |
| `cancel_when` | `start_not_met`（既定）/ `cancel_condition`（`cancel_condition` を持つ）/ `never` |
| `resume_when` | `pause_not_met`（既定）/ `resume_condition`（`resume_condition` を持つ） |
| `retroactive_start_field` | 日時のフィールド（空なら今）。`kind = sla` の定義は `opened_at` を既定にする（6.5.2 節） |
| `retroactive_pause` | 真なら、さかのぼった区間の一時停止も数える（6.5 節）。`kind = sla` の定義は真を既定にする |
| `warn_at` | 警告の割合（既定 `[50, 75]`） |
| `notify` | 警告と違反の通知の受け手（担当者、担当のグループ、グループの管理者）と通知のテンプレート |
| `active` | |

- 本家の「タイムゾーンの取り方」「スケジュールの取り方」「取り消し・再開の時点」の選択肢（2 節）に寄せた。名前は本システムのもの。
- タイムゾーンの取り方の値（利用者の `time_zone`、場所のタイムゾーン）は、開始の時に解いて計時の行に固定する（6.2 節）。
- **組み込みの定義の一時停止の既定は、[itsm-processes.md](itsm-processes.md) の 4.4 節で決めた**（統合で決めた）。SLA（インシデントの応答・解決）は、依頼者の回答待ち（`on_hold` かつ `hold_reason = awaiting_requester`）と解決（`resolved`）でだけ止める。ベンダー待ち・問題待ち・変更待ちは IT の側の都合なので、依頼者との約束を止めない。担当のグループの OLA は、ベンダー待ち（`awaiting_vendor`）でも止める。組み込みの定義は、テナントの作成の時にテナントの行として作り、テナントが変えられる（[data-model.md](data-model.md) の 3 節）。

### 6.2 計時の行

| 列 | 意味 |
| --- | --- |
| `tenant_id`、`id`、`task_id`、`sla_def_version_id` | |
| `stage` | `in_progress` / `paused` / `completed` / `cancelled` |
| `version` | タイマーを消す・登録し直す変更（開始、一時停止、再開、停止、取り消し、計算し直し）ごとに 1 上げる。警告と違反の発火では上げない（7 節）。タイマーの `target_version` と比べる |
| `calendar_version_id`（NULL は 24 時間 365 日）、`time_zone` | 開始の時に固定 |
| `start_at`、`duration` | |
| `pause_since` | `paused` のとき、一時停止の始まり |
| `paused_business`、`paused_wall` | 一時停止の累計（業務時間・実時間） |
| `planned_end` | 期限の時刻（UTC）。`paused` のときは再開までの目安として持たず NULL |
| `stop_at` | |
| `breached`、`breached_at` | 違反したか（段階とは別に持つ。違反の後も進む） |
| `breach_disputed_at` | 計算し直しで期限が後ろに動き、違反した行の新しい期限がまだ来ていないと分かった時刻（8 節）。`sla_clock_event` の `breach_disputed` と同じトランザクションで入れる。レポートの分類（[reports.md](reports.md) の DT-RPT-002）はこの列で判定する。統合で足した |
| `disputed_end` | 止まった行だけ。変わった休日を当てた期限（8 節の「止まった行」）。`planned_end` は書き換えない |
| `warned_pct` | 送った警告の最大の割合 |
| `calendar_coverage_exceeded` | 5.4 節 |
| `cancel_reason` | `start_not_met` / `cancel_condition` / `reset` / `definition_deactivated` / `task_deleted` |

- `sla_clock_event`：計時の行の変化（開始、一時停止、再開、停止、取り消し、リセット、警告、違反、計算し直し）を、前後の値と原因とともに追記する。監査の対象。

### 6.3 ステートマシン

計時の行の段階（`stage`）の遷移を次の図に示す。遷移の正は 6.4 節の DT-SLA-001 で、図はその要約（括弧の数字は表の #）。

```mermaid
stateDiagram-v2
  [*] --> in_progress: 開始の条件が真（3）
  [*] --> paused: 開始の条件と一時停止の条件が真（3）
  in_progress --> paused: 一時停止の条件（7）
  paused --> in_progress: 再開（8）
  in_progress --> completed: 停止の条件（4）
  paused --> completed: 停止の条件（4）
  in_progress --> cancelled: リセット（5）・取り消し（6）
  paused --> cancelled: リセット（5）・取り消し（6）
  completed --> [*]
  cancelled --> [*]
  note right of cancelled: リセットなら、同じ保存で新しい行を開始できる
```

- `breached` は段階ではなく印。`in_progress` で期限を過ぎたときに立つ。`completed`・`cancelled` でも残る。

### 6.4 保存の時の評価（DT-SLA-001）

保存の流れ（[data-dictionary-and-tables.md](data-dictionary-and-tables.md) の 5 節の 8 段）で、タスクのクラス（祖先を含む）に合う有効な定義ごとに、保存の後の値で評価する。1 つの定義について、次の順で行う。

1. 今の計時の行を `FOR UPDATE` でロックし、**その後に** DB の時計を読む（`clock_timestamp()`、秒に切り捨て。以下の `now`）。
2. `in_progress` で `breached = false`、`planned_end ≤ now` なら、**先に違反を記録する**（7 節の DT-SLA-002 の 6 行と同じ書き込み）。タイマーの発火が遅れているだけで、期限は過ぎている。
3. 下の表を上から評価し、最初に一致した行を採る。

計時の行を変えるほかの処理（8 節の計算し直し、定義の無効化）も、1 と 2 を先に行う。

> 2026-12-24 の注記：前は、`now` をトランザクションの始まりの時刻とし、2 がなかった。違反の発火は、期限より少し遅れる（目標は p99 60 秒以内で、フェイルオーバーの間は止まる）。その間に解決や質問を保存すると、表がタイマーを消し、過ぎた期限が「達成」と数えられた。逆に、期限の直前に始まった保存がロックを待つ間に違反が立つと、間に合った時刻で止まった行に違反が残った。

| # | 今の計時の行 | 停止 | リセット | 取り消し（`cancel_when` に従う） | 一時停止 | 再開（`resume_when` に従う） | 開始 | 結果 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | なし | - | - | - | - | - | 偽 | 何もしない |
| 2 | なし | 真 | - | - | - | - | 真 | 何もしない（開始と停止が同時に真。記録だけ残す） |
| 3 | なし | - | - | - | - | - | 真 | 開始（6.5 節）。一時停止の条件が真なら `paused` で始める |
| 4 | `in_progress`・`paused` | 真 | - | - | - | - | - | `completed`。`stop_at = now`、タイマーを消す。`paused` からなら、先に一時停止を終える（6.6 節） |
| 5 | `in_progress`・`paused` | 偽 | 真 | - | - | - | - | `cancelled`（`reset`）。開始の条件が真なら、新しい行を開始（6.5 節） |
| 6 | `in_progress`・`paused` | 偽 | 偽 | 真 | - | - | - | `cancelled`、タイマーを消す |
| 7 | `in_progress` | 偽 | 偽 | 偽 | 真 | - | - | `paused`。`pause_since = now`、タイマーを消す |
| 8 | `paused` | 偽 | 偽 | 偽 | - | 真 | - | `in_progress`。一時停止を終え、タイマーを登録し直す（6.6 節） |
| 9 | - | - | - | - | - | - | - | 何もしない |

- 優先の順は、停止 ＞ リセット ＞ 取り消し ＞ 一時停止・再開（決定。13 節）。同じ保存で複数が真になっても、1 つの遷移だけを行う。
- `cancel_when = never` のとき、取り消しの列は常に偽。
- 1 つのタスクに、同じ定義の `in_progress`・`paused` の行は高々 1 つ（部分一意索引 `(tenant_id, task_id, sla_def_id) WHERE stage IN ('in_progress','paused')`）。
- 定義の新しいバージョンの公開は、動いている行を変えない（行は開始の時のバージョンに固定）。定義を無効にしたら、動いている行を `cancelled`（`definition_deactivated`）にする（管理者が選べば、そのまま最後まで動かす）。

### 6.5 開始

```
start_at   = retroactive_start_field の値（空・未来なら now）を秒に切り捨て
cal        = schedule_source から解いたカレンダーの active のバージョン（なければ none）
tz         = tz_source から解いたタイムゾーン（なければ cal のタイムゾーン）
cc         = compile(cal のバージョン, tz)            ← カレンダーのタイムゾーンを tz で置き換えて使う
paused_bus = retroactive_pause なら、[start_at, now) の間の一時停止の区間（6.5.1）の業務時間の合計、でなければ 0
planned_end = addBusinessTime(start_at, duration + paused_bus, cc)
```

- **`tz_source` のタイムゾーンは、カレンダーの営業時間を読み替えるタイムゾーンである。** 例：カレンダーが「平日 9〜18 時」で、呼び出し元がニューヨークなら、ニューヨークの 9〜18 時を数える。祝日の日付も、そのタイムゾーンの暦の日で引く。本家の意味と同じかは未検証（2 節の「タイムゾーンの取り方」から推した。本家の振る舞いで、設計の前提ではない。本システムの意味は PROP-SLA の性質で固める）。
- `planned_end` を秒で持ち、警告と違反のタイマーを登録する（7 節）。
- **`cal` は、カレンダーの行（`calendar`）を `FOR SHARE` で読んで決める。** カレンダーの公開はこの行を更新するので、開始の保存が終わるまで待つ。保存は、公開が終わるまで待つ。

> 2026-12-24 の注記：前は、ロックを決めていなかった。前のバージョンを読んだ保存が、公開と計算し直し（8 節）の後にコミットすると、その行を計算し直すものがなく、古いカレンダーのまま残った。

#### 6.5.1 さかのぼりの一時停止

- `retroactive_pause` のとき、監査の履歴（[data-dictionary-and-tables.md](data-dictionary-and-tables.md) の 7 節の `record_change`）から、`start_at` から今までのタスクの値の変化を読み、一時停止の条件の真の区間を求める。純粋な関数 `pauseIntervals(history, pause_condition)` にする。
- 読む履歴は 1,000 件まで。超えたら、さかのぼりの一時停止を 0 として計算し、`sla_clock_event` に `retro_pause_truncated` を残す。
- 求めた区間は、`sla_clock_event` の `started` の行に残す（8 節の計算し直しで使う）。
- 一時停止の条件が、監査から外したフィールドを使うときは、定義の保存の時に 422 にする（履歴から求められないため）。

#### 6.5.2 優先度が変わったとき

優先度ごとに定義を分けると、優先度の変更で、前の行は取り消され（6 行）、別の定義の行が始まる（3 行）。

- **新しい行は、起票の時刻 `opened_at` から数え、それまでの一時停止も入れる**（2026-12-24 の PM の決定）。期限は、はじめからその優先度だった場合と同じになる。優先度を上げ下げしても、使った時間は戻らない。
- `priority` を開始の条件に使う `sla` の定義で、`retroactive_start_field` を空にして保存すると、「優先度を変えると時計が戻る」と警告する。
- 優先度を上げた時に、新しい期限がもう過ぎていることがある。そのまま違反にする（`breached_at` は期限の時刻）。変える前の画面に、新しい期限を出す（[itsm-processes.md](itsm-processes.md) の 5.2 節）。
- `opened_at` は、作る時だけ入る。画面と API からは書けない。過去の時刻を入れるのは、メールの取り込み（6.6 節）と、前のシステムからの移行だけにする。
- 担当のグループの OLA は、グループが入った時から数えるので、`opened_at` を使わない。OLA を優先度ごとに分けると、変えた時から数え直す（残る制限）。

### 6.6 一時停止と再開

```
一時停止：          pause_since = now、planned_end = NULL、警告・違反のタイマーを消す
一時停止を終える：  end = メールの返事で再開するなら max(pause_since, received_at)、ほかは now
                    paused_business += businessTimeBetween(pause_since, end, cc)
                    paused_wall     += end − pause_since
                    planned_end = addBusinessTime(start_at, duration + paused_business, cc)
再開：              一時停止を終え、警告・違反のタイマーを登録し直す（7 節）
paused からの停止： 一時停止を終え、planned_end を残す（レポートが stop_at と比べる）
```

> 2026-12-24 の注記：前は、`paused` からの停止（解決した後の完了）で `planned_end` が空のままだった。争いのある違反（8 節）を、レポートが分けられなかった。再開の行には「すでに過ぎた割合の警告は送らない」とあり、7 節と食い違っていた。

- **メールの取り込みの遅れは、こちらの時間とする**（2026-12-24 の PM の決定）。メールで起票したレコードの `opened_at` は `inbound_email.received_at` にする。返事での再開（保留の解除と、解決した後の再オープン）も、`received_at` で一時停止を終える。保留の一覧から担当者が取り込んだメールも同じ。
- `received_at` が `pause_since` より前なら、`pause_since` で終える。解決の前に届いたメールを、解決の後に取り込むことがある。そのまま引くと、一時停止の長さが負になり、期限が早くなる。
- 遅れの分だけ、取り込んだ時にもう期限を過ぎていることがある。`started`・`resumed` の事象に `inbound_email` の ID を残し、遅れが原因の違反を後で分けられるようにする。

次の図は、営業時間が平日 9:00〜18:00、`duration` が 4 時間の計時の行で、月曜（2026-10-05）16:00 に開始し、17:00 から火曜 10:00 まで一時停止したときの例（日付は説明のための例）。一時停止の間の業務時間（月曜 17:00〜18:00 と火曜 9:00〜10:00 の 2 時間）を `paused_business` に足し、`planned_end` を `start_at` から計算し直すので、期限は火曜 11:00 から 13:00 に動く。業務時間の外の夜の間は、一時停止していなくても数えない。

```mermaid
gantt
  title 一時停止と再開での期限の計算し直し（平日 9 時〜18 時、duration 4 時間の例）
  dateFormat YYYY-MM-DD HH:mm
  axisFormat %H:%M
  todayMarker off
  section 業務時間
  月曜 9 時〜18 時 :done, w1, 2026-10-05 09:00, 2026-10-05 18:00
  火曜 9 時〜18 時 :done, w2, 2026-10-06 09:00, 2026-10-06 18:00
  section 計時の行
  in_progress（1 時間を数える） :active, c1, 2026-10-05 16:00, 2026-10-05 17:00
  paused（業務時間 2 時間） :crit, c2, 2026-10-05 17:00, 2026-10-06 10:00
  in_progress（残り 3 時間） :active, c3, 2026-10-06 10:00, 2026-10-06 13:00
  section planned_end
  一時停止の前の期限 :milestone, e1, 2026-10-06 11:00, 0m
  再開の後の期限 :milestone, e2, 2026-10-06 13:00, 0m
```

- **経過の業務時間** ＝ `businessTimeBetween(start_at, t, cc) − paused_business −（paused なら businessTimeBetween(pause_since, t, cc)）`。
- `planned_end` を毎回 `start_at` から計算し直すのは、再開のたびの丸めの誤差を溜めないためである（一時停止の区間の分け方によらない。PROP-SLA-004）。
- 残り時間の表示：画面・API は、読み取りのときに `duration − 経過の業務時間` を上の関数で計算して返す（純粋な関数なので安い）。

## 7. 警告・違反のタイマーと通知

- 開始・再開・計算し直しのとき、同じトランザクションで次のタイマーを登録する（[workflow-engine.md](workflow-engine.md) の 5.1 節の `timer`、`priority = 0`）。時刻を過ぎているものは、今すぐ発火させる。
  - 警告：`warn_at` のうち `warned_pct` より大きい各 p について、`addBusinessTime(start_at, ⌈duration × p / 100⌉ + paused_business, cc)`。**登録するかどうかは、送ったかで決める。時刻を過ぎたかでは決めない。**
  - 違反：`planned_end`。`breached = true` なら登録しない。
  - `target_version` は計時の行の `version`。
- タイマーを消すときは、ロックの取れた行だけを消す（[workflow-engine.md](workflow-engine.md) の 5.1 節）。発火と重なっても、互いに待たない。
- 発火のトランザクション：計時の行を `FOR UPDATE`、バージョンがタイマーと違えば何もしない。同じなら、警告は `warned_pct = p`、違反は `breached = true`・`breached_at = due_at`（発火の時刻ではなく期限の時刻）、`sla_clock_event`、outbox（`sla.warning` / `sla.breached`。通知とフローのトリガーが使う）を書き、タイマーを消す。**`version` は上げない。** 上げると、50% の警告の後で、75% の警告と違反のタイマーが捨てられる。
- 警告の p は、発火の時に求める：時刻を過ぎた割合のうち、いちばん大きいもの（タイマーの行は割合を持たない）。遅れて 2 つが重なっても、知らせは 1 回になる。
- 違反の後も計時は続く（停止まで経過の時間を数える）。違反の時刻は `planned_end` で、発火の遅れの影響を受けない。
- 通知の受け手は、送る直前に受け手の主体で ACL を判定する（[access-control.md](access-control.md) の 6.2 節の 11 行）。
- NFR-003：違反の発火は期限から p99 60 秒以内。発火の遅れ（`fired_at − due_at`）を計測する。

DT-SLA-002（タイマーの発火）：

| # | 計時の行の段階 | バージョン | 種類 | 結果 |
| --- | --- | --- | --- | --- |
| 1 | `completed`・`cancelled`、または行がない | - | - | タイマーを消すだけ |
| 2 | - | タイマーと違う | - | タイマーを消すだけ |
| 3 | `paused` | 同じ | - | タイマーを消すだけ（一時停止でタイマーを消し忘れた場合の守り） |
| 4 | `in_progress` | 同じ | 警告 p、`warned_pct < p`、`breached = false` | `warned_pct = p`、`sla.warning` |
| 5 | `in_progress` | 同じ | 警告 p、`warned_pct ≥ p` または `breached = true` | タイマーを消すだけ |
| 6 | `in_progress` | 同じ | 違反、`breached = false` | `breached = true`、`breached_at = due_at`、`sla.breached` |
| 7 | `in_progress` | 同じ | 違反、`breached = true` | タイマーを消すだけ |

> 2026-12-24 の注記：前は、6.6 節の「すでに過ぎた割合の警告は送らない」に従うと、警告の時刻に質問の保存が先に入ったとき、その警告が二度と出なかった。6.2 節の「変更ごとに `version` を上げる」に従うと、最初の警告が、後の警告と違反のタイマーを無効にした。4 行に `breached = false` がなく、違反の後に警告が届くこともあった。

## 8. 計算し直し

| きっかけ | 対象 | 振る舞い |
| --- | --- | --- |
| 国民の祝日の新しいバージョンの公開 | `latest` を参照するカレンダーを使う、動いている計時の行 | カレンダーの新しいバージョンを作り、行ごとに新しいバージョンで計算し直す |
| テナントの祝日の集合・カレンダーの公開 | そのカレンダーを使う、動いている計時の行 | 同上。管理者は「新しく始まる計時だけに効かせる」も選べる（既定は動いている行にも効かせる） |
| 上の 2 つで、過ぎた日の休日・特別な営業日が変わった | その日にかかる、違反して止まった行（`completed`・`cancelled`） | 印だけを付ける（下の「止まった行」） |
| SLA の定義の新しいバージョン | なし | 動いている行は開始の時のバージョンのまま |

- ジョブが、対象の行を ID の順に 500 件ずつ、行ごとのトランザクションで処理する：6.4 節の 1 と 2 の後、`calendar_version_id` を新しいバージョンに替え、`paused_business`・`planned_end` を計算し直し、タイマーを登録し直し、`version += 1`、`sla_clock_event`（`recalculated`、前後の `planned_end` とカレンダーのバージョン）を書く。
- **`paused_business` も、新しいバージョンで数え直す。** 終わった一時停止の区間を `sla_clock_event`（`paused` と `resumed` の組、`started` に残したさかのぼりの区間）から読み、区間ごとに `businessTimeBetween` を足す。
- 次の 2 つは、**残り**（`duration` − 新しいバージョンで数えた経過の業務時間）で決める。`paused` の行は `planned_end` を持たないためである。
- **違反の事実は取り消さない。** すでに `breached = true` の行で、残りが 0 より大きいとき、`breached` はそのままにし、`sla_clock_event` に `breach_disputed` を残し、同じトランザクションで `breach_disputed_at` を入れる（決定。13 節）。レポートは `breach_disputed` の行を別に数えられる。
- **まだ違反していない行で、残りが 0 以下のときは、新しいバージョンに替えない。** 前のバージョンのまま続け、`sla_clock_event`（`calendar_kept`）に残す。替えると、期限が過去の時刻になり、警告のないまま違反になる。
- **止まった行**（2026-12-24 の PM の決定）：休日の登録漏れで付いた違反は、直すのが完了の前でも後でも、同じ扱いにする。
  - 対象は `breached = true` で、`start_at` から `stop_at` の間に、変わった日がある行。何日前の行かは問わない。
  - 数えるのは、**その行のカレンダーのバージョンに、変わった日だけを当てたもの** である。新しいバージョンの全部は使わない。後から変えた営業時間が、前の行に入ってしまう。
  - `stop_at` までの経過が `duration` より短ければ、`breach_disputed_at` を入れ、その日を当てた期限を `disputed_end` に書く。`breached`・`planned_end`・`calendar_version_id` は変えない。
  - 休日の直しを、もう一度直したときも、同じ行を調べる。`breach_disputed_at` は残し、`disputed_end` を入れ直す。
  - 動いている行と 1 つの一覧で探し、段階はロックの後に読む。止まった行を先に調べると、その間に止まった行が漏れる。
- 計算し直しのジョブは冪等である（同じカレンダーのバージョンなら何も変えない）。途中で落ちたら、最後に処理した ID の次から続ける。前のバージョンのままの行が残るので、「バージョンの違う行」を探し直す形にはしない。

> 2026-12-24 の注記：前は、次の 3 つが違った。使い捨てのモデルで確かめた。
> - `paused_business` を、前のカレンダーで数えた合計のまま使った。質問の返事を待つ間の月曜が休日になると、その月曜の業務時間が期限に足されたままで、期限が 1 日遅くなった。
> - 違反した行の扱いを、`planned_end` で決めた。解決した行は `paused` で `planned_end` がなく、休日の登録漏れで付いた違反が「争いのある違反」にならなかった。
> - 残りが 0 以下の行を、今すぐ違反にした。月曜の朝に終業を 18 時から 20 時に延ばすと、金曜 17 時に始まった 2 時間の期限が金曜 19 時に動き、窓口が閉まっていた時刻の違反になった。

## 9. 障害のときの振る舞い

| 障害 | 振る舞い |
| --- | --- |
| Aurora の writer のフェイルオーバー | 保存と発火が数十秒止まる。復旧の後、期限の古い順に発火する。`breached_at` は `planned_end` なので、遅れても違反の時刻は正しい |
| タイマーのワーカーの遅れ（9 時の集中） | SLA のタイマーは優先度 0 で先に取る（[workflow-engine.md](workflow-engine.md) の 8.2 節）。p99 60 秒を超えたら SEV2 |
| CSV の取得の失敗・形式の変更 | バージョンを作らない。前のバージョンのまま計算する。SEV4 |
| 祝日のバージョンの誤った公開 | 前のバージョンを「最新」に戻す新しいバージョンを公開する（バージョンは消さない）。計算し直しが走り、`sla_clock_event` に残る |
| カレンダーの業務時間が 0 のバージョン | 保存の時の検証で防ぐ（DT-CAL-001）。関数は `no_working_time` を返し、計時の行は開始せず、`sla_clock_event`（`calendar_error`）と管理者への通知を残す |
| 計算し直しのジョブの停止 | 行ごとのトランザクションなので、最後に処理した ID の次から続ける。進み具合を計測する |

## 10. セキュリティ

- SLA の定義・カレンダー・テナントの祝日の変更は `sla_admin`。国民の祝日のバージョンの承認は、本システムの運用者（Ops）の 2 人（5.1 節）。
- CSV の取得は HTTPS で、取得の元の URL は設定で固定する。リダイレクトで別のホストに移ったら止める。
- 計時の行と `sla_clock_event` は、タスクの ACL に従って読む（計時の行の `read` はタスクの `read` を要る組み込みの規則）。
- 通知は受け手ごとに判定する（7 節）。

## 11. テスト

### 11.1 決定表

- DT-SLA-001（保存の時の評価）、DT-SLA-002（タイマーの発火）、DT-CAL-001（カレンダーの検証）、DT-HOL-001（祝日の検証）を、`spec.md` から読む表駆動テストにする。

### 11.2 性質ベーステスト（fast-check）

ジェネレーター：

- タイムゾーン：`Asia/Tokyo`、`America/New_York`、`Europe/London`、`Australia/Sydney`（南半球の夏時間）、`UTC`、`Asia/Kolkata`（30 分のずれ）。
- 週の型：平日の日中、土曜の半日、日付をまたぐ夜勤（22:00〜翌 06:00）、24 時間の曜日、1 日に 2 つの区間（昼休み）。
- 祝日：固定のバージョンの内閣府の CSV（テストのリソースのファイル）から、振替休日と国民の休日を含む年（2026 年の 5 月・9 月、2027 年の 3 月）を選ぶ。会社の休日の年末年始（12/29〜1/3）。
- 時刻：うるう年の 2 月 29 日（2028 年）、夏時間の切り替えの前後 3 時間、年の変わり目、祝日の前日の夜勤。
- 長さ：0、1 秒、区間の長さちょうど、数週間。

性質：

- **PROP-SLA-001（加算と測定が逆）**：任意の `s`・`d`・`cal` で、`businessTimeBetween(s, addBusinessTime(s, d, cal), cal) = d`。
- **PROP-SLA-002（最も早い）**：任意の `s`・`d > 0`・`cal` で、`t = addBusinessTime(s, d, cal)` とすると、`businessTimeBetween(s, t − 1, cal) < d`。
- **PROP-SLA-003（単調）**：`d1 ≤ d2` なら `addBusinessTime(s, d1) ≤ addBusinessTime(s, d2)`。`t1 ≤ t2` なら `businessTimeBetween(s, t1) ≤ businessTimeBetween(s, t2)`。
- **PROP-SLA-004（一時停止の分け方によらない）**：任意の開始・停止の時刻と、一時停止の区間の任意の分割（同じ合計の区間を細かく分ける、隣り合う区間をつなぐ）で、6.6 節の式の経過の業務時間と `planned_end` は同じ。
- **PROP-SLA-005（休みは数えない）**：任意の `f`・`t` で、`[f, t)` が祝日・会社の休日・営業時間の外だけにあれば `businessTimeBetween(f, t) = 0`。
- **PROP-SLA-006（加法）**：`f ≤ m ≤ t` なら `businessTimeBetween(f, t) = businessTimeBetween(f, m) + businessTimeBetween(m, t)`。
- **PROP-SLA-007（参照の実装と一致）**：任意の入力（長さは 30 日以下）で、2 つの関数の結果は、4.3 節の素朴な参照の実装と秒で一致する（K2）。
- **PROP-SLA-008（決定性）**：同じ入力で、何度・どのプロセスで・どの時刻に呼んでも同じ結果（関数が現在の時刻を読まないことの確かめ。実行の時計を任意にずらして比べる）。
- **PROP-SLA-009（評価の 1 回）**：任意の保存の列（条件の真偽の任意の組）で、DT-SLA-001 の後の計時の行は、同じ定義で動いている行が高々 1 つで、`sla_clock_event` の列を順に適用すると今の行になる。
- **PROP-SLA-010（計算し直しの冪等）**：同じカレンダーのバージョンで 2 回計算し直しても、2 回目は何も変えない。
- **PROP-SLA-011（印と時刻が合う）**：任意の保存・発火・計算し直しの列（発火の遅れとロックの待ちを含む）の後で、`completed` の行は、`stop_at < planned_end` なら `breached = false` か `breach_disputed`、そうでなければ `breached = true`。
- **PROP-SLA-012（優先度の変え方によらない）**：任意の優先度の上げ下げ、質問、返事の列の後で、動いている `sla` の行の期限は、はじめから今の優先度だった場合の期限と同じ。
- **PROP-SLA-013（取り込みの遅れによらない）**：メールの取り込みを任意に遅らせ、解決や質問とどう前後させても、遅れがない場合より期限が後ろにも前にも動かない。
- **PROP-SLA-014（直す時によらない）**：同じ休日の直しを、完了の前と後のどちらで公開しても、DT-RPT-002 の分類は同じ。
- **PROP-HOL-001（法の規則）**：固定のバージョンの CSV の、名称が「休日」以外の日から第 3 条第 2 項・第 3 項で求めた集合は、名称が「休日」の日の集合と一致する（DT-HOL-001 の 4 行の検査が正しいことの確かめ）。

### 11.3 障害注入（workflow-engine と共有）

- 違反のタイマーの発火のトランザクションのコミットの直前・直後でプロセスを落とし、`sla.breached` がちょうど 1 回だけ outbox に入ることを確かめる。
- 一時停止の保存と、違反のタイマーの発火を同時に起こし、どちらの順でも最終の状態が DT-SLA-001・002 と合うことを確かめる。
- 計算し直しのジョブを途中で落とし、再開の後にすべての行が新しいバージョンになり（8 節で前のバージョンのままにした行を除く）、二重の `recalculated` がないことを確かめる。
- 違反の発火を止めたまま期限を過ぎさせ、解決、質問、取り消し、計算し直しをそれぞれ行い、違反が残ることを確かめる。期限の直前に始めた保存をロックで待たせ、その間に発火させた場合も確かめる。
- 警告の時刻に、発火より先に質問を保存し、再開の後に警告が 1 回だけ届くことを確かめる。50% の警告の後に、75% の警告と違反が届くことも確かめる。
- 開始の保存をコミットの前で止め、カレンダーを公開し、計算し直しを終えてから進める。その行が新しいバージョンになることを確かめる。
- 一時停止を挟んだ行、解決した行、違反した行に、休日の追加と終業の延長をそれぞれ公開し、期限と `breach_disputed` を参照の実装と比べる。

## 12. Story の候補

| Epic | Story | 中身 |
| --- | --- | --- |
| E5 | `business-time-functions` | 3.2・4 節、参照の実装（PROP-SLA-001〜008） |
| E5 | `calendar-model-and-versions` | 3.1 節、DT-CAL-001、既定のカレンダー |
| E5 | `jp-holiday-import` | 5.1・5.2 節、DT-HOL-001（PROP-HOL-001）、承認の画面 |
| E5 | `tenant-holiday-sets` | 5.3 節 |
| E5 | `sla-definition-model` | 6.1 節、定義のバージョン |
| E5 | `sla-clock-evaluation-in-save` | 6.2〜6.6 節、DT-SLA-001（PROP-SLA-009） |
| E5 | `sla-retroactive-pause` | 6.5.1・6.5.2 節（PROP-SLA-012） |
| E5 | `sla-timers-and-notifications` | 7 節、DT-SLA-002 |
| E5 | `sla-recalculation-job` | 8 節（PROP-SLA-010・014） |
| E5 | `sla-remaining-time-api` | 残り時間の表示の API と画面の部品 |
| E5 | `holiday-coverage-monitor` | 5.4 節の監視 |
| E5 | `business-time-wait` | フローの業務時間の待ち（workflow-engine と一緒に） |
| E6 | `incident-default-slas` | インシデントの既定の定義（優先度ごとの応答・解決） |
| E11 | `sla-attainment-report` | 達成率、`breach_disputed` の扱い（`reports.md` と一緒に） |
| E12 | `timer-burst-load-test` | 200 万件の計時と 9 時の集中の負荷試験、フェイルオーバーでの発火の遅れの計測（workflow-engine・capacity と同じ Story） |

## 13. 未解決の問い

### 決定（2026-09-28、既定案）

- **祝日は、その暦の日の 0〜24 時を除く**：日付をまたぐ夜勤でも、祝日の日付にかかる部分だけを引く（3.2 節、ADR-0019）。
- **期限は「業務時間がちょうど d になる最も早い時刻」**：区間の終わりで使い切ったら次の区間へ進めない（4.2 節）。
- **時刻は整数の秒**（3.2 節）。
- **既定のカレンダーは平日 9〜18 時、Asia/Tokyo、国民の祝日、12/29〜1/3**（3.1 節）。
- **条件の優先は停止 ＞ リセット ＞ 取り消し ＞ 一時停止・再開**（6.4 節、ADR-0021）。
- **`tz_source` のタイムゾーンで、カレンダーの営業時間を読み替える**（6.5 節）。
- **警告の既定は 50%・75%**（6.1 節）。
- **違反の事実は計算し直しで取り消さず、`breach_disputed` を残す**（8 節）。
- **収録の範囲の外は祝日なしで計算し、印を付けて後で計算し直す**（5.4 節、ADR-0020）。
- **祝日のバージョンの公開は運用者 2 人の承認**（5.1 節）。
- **一時停止の既定：SLA は依頼者の回答待ちだけ、OLA はベンダー待ちでも止める**（6.1 節、[itsm-processes.md](itsm-processes.md) の 4.4 節。統合で決めた）。
- **`sla_clock.breach_disputed_at` の列を足す**（6.2・8 節。統合で決めた）。
- **法の規則との不一致は止めずに強く示す**（DT-HOL-001 の 4 行）。

### 持ち越し

| 問い | いつ・どう決めるか |
| --- | --- |
| 相対の長さ（「翌営業日の 12 時まで」） | E5 の後。顧客の要望を見て |
| 海外の祝日の公式のデータの取り込み | 海外のリージョン（S3）の前 |
| 内閣府の CSV の利用の条件（政府標準利用規約の適用の有無）と、取得の元の変更の通知の受け方 | 法務の確認待ち（[intent.md](../intent.md) の L9）。E5 の `jp-holiday-import` の着手の前に、PM が内閣府の問い合わせの窓口で確かめ、法務が判断する |
| `breach_disputed` を契約の SLA のレポートでどう扱うか | E11 で PM が決める |
| タイマーの 9 時の集中での発火の遅れの実測 | E12 の `timer-burst-load-test` |

## 14. quality.md・runbooks・data-model への項目

### quality.md

- 違反の発火の遅れ（`fired_at − planned_end`）の p50・p99（K2、NFR-003）。
- 参照の実装との不一致の件数（性質ベーステストと、本番の抜き取りの再計算）：0 件。
- 計算し直しの件数と、`breach_disputed` の件数。
- `calendar_coverage_exceeded` の行の数と、祝日の収録の残りの月数。
- 祝日の取り込みの結果（取得の成否、`rule_mismatch`・`past_changed` の件数）。
- SLA の達成率（テナント別・定義別。E11 のレポートと同じ数え方）。

### runbooks

- `holiday-import.md`：祝日の CSV の取り込みの確かめ方、差分の見方、承認と公開、誤った公開の戻し方（前の内容の新しいバージョン）。
- `sla-breach-lag.md`：違反の発火の遅れの警告の確かめ方（タイマーの取得、DB の負荷、優先度）。
- `sla-recalculation.md`：計算し直しのジョブの進み具合の確かめ方と、止まったときの再開。
- `calendar-misconfiguration.md`：テナントのカレンダーの誤り（業務時間 0、タイムゾーンの誤り）で計時が始まらないときの対応。

### data-model（索引への追加の提案）

| 置き場所 | 中身 |
| --- | --- |
| Aurora `calendar`、`calendar_version` | 3.1 節。メタデータ |
| Aurora `holiday_set`、`holiday_set_version`、`holiday` | 3.1・5 節。国民の祝日は `tenant_id` が NULL の共通のデータ（RLS の例外として許可の一覧に載せる） |
| Aurora `sla_def`、`sla_def_version`（不変のバージョン） | 6.1 節。メタデータ |
| Aurora `sla_clock` | 6.2 節。部分一意索引 `(tenant_id, task_id, sla_def_id) WHERE stage IN ('in_progress','paused')`。`breach_disputed_at` と `disputed_end` の列を持つ |
| Aurora `sla_clock_event` | 6.2 節。追記だけ、月ごとのパーティション、監査の対象 |
| Aurora `timer`（`sla_warning`・`sla_breach`、`priority = 0`） | 7 節。workflow-engine と共有 |
| S3（取り込みの元の CSV の原本、バージョンごと） | 5.1 節。バージョンの `source_sha256` と対応 |
