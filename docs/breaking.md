# 壊れる順番の型

30 の題材の設計を、「どんな順番で起きると約束が守られなくなるか」だけに絞って読み直した。見つかった問題の多くは、サービスが違っても同じ型だった。その型を 18 に整理し、それぞれを、自分の設計に当てはめられる問いにした。

| 型 | 自分の設計に聞くこと |
| --- | --- |
| **2 つのことが同時に進む** | |
| [1. 確かめてから書くまでの間に変わる](#1-確かめてから書くまでの間に変わる) | 書く時点で、確かめた答えはまだ正しいか |
| [2. 同じことを 2 か所で決めている](#2-同じことを-2-か所で決めている) | それを決めるのは、1 か所だけか |
| [3. 止まったはずの処理が動き出す](#3-止まったはずの処理が動き出す) | 止まったのではなく遅れていただけの時、その書き込みを断れるか |
| **通知が思ったとおりに届かない** | |
| [4. 送ったのに返事が来ない](#4-送ったのに返事が来ない) | もう一度送っても、処理が 2 回行われないか |
| [5. 最後の通知が届かない](#5-最後の通知が届かない) | 次の変更が来なくても気づけるか |
| [6. 古い通知が後から届く](#6-古い通知が後から届く) | 前に送った通知が今ごろ届いても、受け取る側で捨てられるか |
| [7. 「分からない」を「ない」とみなす](#7-分からないをないとみなす) | 空の答えと、応答が返ってこないことを区別しているか |
| **途中で止まる、動く場所が替わる** | |
| [8. 保存する前に先へ進む](#8-保存する前に先へ進む) | 今止まったら、何が失われるか |
| [9. 「済み」の記録だけが残る](#9-済みの記録だけが残る) | 「済み」と書いた直後に止まったら、続きは誰がするか |
| [10. 引き継いだ側に最後の数秒がない](#10-引き継いだ側に最後の数秒がない) | 切り替える直前の変更や取り消しは残るか。それを見た相手はどうなるか |
| [11. 監視も一緒に止まる](#11-監視も一緒に止まる) | 監視が止まったことに、誰が気づくか |
| **古い情報で決める** | |
| [12. 古いコピーを見て決める](#12-古いコピーを見て決める) | そのコピーは、いつ読んだものか |
| [13. 長くオフラインだった端末が戻ってくる](#13-長くオフラインだった端末が戻ってくる) | 30 日前の画面で押された操作を、今の状態にどう反映するか |
| [14. どれを指しているかを伝えない](#14-どれを指しているかを伝えない) | 人が見ていたものと、操作の対象は同じか |
| [15. 締めた後に前の分が届く](#15-締めた後に前の分が届く) | 今日で締めた分が明日届いたら、どこに入れるか |
| [16. 規則や時計が後から変わる](#16-規則や時計が後から変わる) | 計算した結果だけを保存していないか |
| **止める、戻す** | |
| [17. 止めた後も、前からの依頼や鍵が生きている](#17-止めた後も前からの依頼や鍵が生きている) | 止める前に受けた依頼を、実行する直前に見直しているか |
| [18. 止める理由が 2 つ重なる](#18-止める理由が-2-つ重なる) | 片方の理由がなくなった時、もう片方は残るか |

## 使い方

1. **守りたい約束を 1 つの文で書く。** 例：「成功と答えた支払いは消えない」。
2. **登場するものを並べる。** DB、そのレプリカやキャッシュ、端末、通知、外部のサービス、途中で止まるかもしれないプロセス。
3. **「読む」と「書く」、「送る」と「届く」を、それぞれ 2 つの手順に分ける。** 問題の多くは、その間で起きる。
4. **上の表の問いを順に当てはめ、「この順番で起きたら約束はどうなるか」を考える。**
5. **怪しければ、起こりうる順番を全部試す。** 直した後も、もう一度試す。1 か所を直せば足りるのか、2 か所とも直す必要があるのかは、読むだけでは判断しにくい。試すためのコードは [explore.js](lab/explore.js)、使い方の例は各題材の `lab/model.js`（150 行まで）にある。

例に挙げた順番は、題材の文書で実際に見つけて直したものである。どれも、小さなモデルで順番を全部試して確かめた。「試す」のリンク先は、順番を自分で選んで設計を壊してみるページ、「同じ型」のリンク先は、その題材を見直した時の記録である。

## 2 つのことが同時に進む

### 1. 確かめてから書くまでの間に変わる

空いているのを確かめてから書く。その間に別の人が書いてしまう。

**例（Airbnb）**

1. A が部屋を 10 分だけ仮押さえし、支払う。
2. 10 分が過ぎ、B の予約が、期限の切れた A の仮押さえを外して入る。
3. 「A の支払いが済んだ」という通知が届く。今の行を見ずに確定し、同じ夜が 2 組に売れる。

**直し方**

- 書くのと同じトランザクションの中で、もう一度確かめる。
- できなければ、「確かめた時のままなら書く」という条件を付ける。
- 作る側と止める側は、同じ行をロックする。止める時に集めた一覧には、作りかけのものが出ないからである。
- 書き込む先が外部の部品で、同じトランザクションにできない時は、書いた後にもう一度確かめる。合わなければ、消して断る。確かめ終わるまで、「できた」と答えない。

**試す**：[Airbnb](../systems/airbnb/lab/index.html)（工夫なし、工夫 1）、[メルカリ](../systems/mercari/lab/index.html)（工夫なし）、[Shopify](../systems/shopify/lab/index.html)（工夫なし）、[Dropbox](../systems/dropbox/lab/index.html)（工夫 2）、[Workday](../systems/workday/lab/index.html)（工夫 2）

**同じ型**：[Auth0](../systems/auth0/docs/architecture/design-log.md)（ログアウトの直前に始まった手続きが、後から新しいトークンを出す）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（管理者が止めたアプリが、直前に始めた更新で新しいトークンを受け取る）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（失効したキーで作りかけていたブラウザが動き出す）、[GitHub](../systems/github/docs/architecture/design-log.md)（マージの直後に push した分が、ブランチの自動削除で消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（合計を計算し直す処理が、保存する前の値で上書きする）、[メルカリ](../systems/mercari/docs/architecture/design-log.md)（退会を受け付けている途中に、その人の商品が売れる）

### 2. 同じことを 2 か所で決めている

どちらの処理も、それぞれは正しく動く。ただ、確かめた時点が違うので、合わせるとつじつまが合わなくなる。

**例（Airbnb）**

1. 期限切れの予約を定期的に調べる処理が、A が払ったかをカード会社に聞く。まだ払っていない。
2. A が払う。支払いの処理は、予約がまだ有効なのを見て、「返金しなくてよい」と記録する。
3. 定期的に調べる処理が、先に聞いた答えのとおりに予約を取り消す。返金は支払いの処理に任せてあるので、何もしない。結局、お金は誰も返さない。

**直し方**

- 決める場所を 1 つにする。ほかの処理は、そこに頼む。
- 同じ仕事を 2 つの処理が受け持つなら、終える直前に、もう片方が済ませていないかを見る。
- 終わったものに後から届いたお金や操作を、どう扱うかを先に決めておく。

**試す**：[Airbnb](../systems/airbnb/lab/index.html)（工夫 2）、[メルカリ](../systems/mercari/lab/index.html)（工夫 3）、[Workday](../systems/workday/lab/index.html)（工夫 3）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（受け付けの処理と後片付けの処理が、同じ push に違う結果を付ける）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（2 つの拡張機能が同じキーに違う動作を割り当て、先に読み込んだほうが負ける）

### 3. 止まったはずの処理が動き出す

返事がないので、別のサーバーが引き継ぐ。しかし、前のサーバーは止まったのではなく、遅れていただけかもしれない。

**例（GitHub）**

1. push を受け付ける処理が、サーバーへ送っている途中で遅れる。
2. 後片付けのジョブが、「止まった」とみなして、台帳に「取り消し」と書く。
3. 遅れていた分がサーバーに届く。台帳と同じ中身のサーバーが 1 台もなくなり、誰も読めない。

**直し方**

- 担当が替わるたびに番号を上げ、書く時にその番号を確かめる。
- 片付ける側は、調べる前に前の仕事を止める。
- 担当でいられる期限は、仕事をしているプロセス自身が延ばす。別の処理が代わりに延ばすと、そのプロセスが固まっても気づけない。
- 「止まった」と決める時に、1 人の報告だけに頼らない。悪いのは、報告した人の回線かもしれない。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫 3）

**同じ型**：[Datadog](../systems/datadog/docs/architecture/design-log.md)（止まっていた処理が動き出し、続きを書いてしまう）、[Linear](../systems/linear/docs/architecture/design-log.md)（手元が古い状態に戻る）、[Figma](../systems/figma/docs/architecture/design-log.md)（担当を手放したサーバーに送られ続け、誰もファイルを開けない）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（1 人の回線が悪いだけで、動いているサーバーを止まったとみなし、関係のない会議まで移す）

## 通知が思ったとおりに届かない

### 4. 送ったのに返事が来ない

返事がないことと、失敗したことは違う。相手は、もう済ませているかもしれない。

**例（Coinbase）**

1. 東京が送金に署名して、世界中の台帳に流す。
2. まだ台帳に載らないうちに、東京が止まる。
3. 大阪の記録には、送ったことがまだ反映されていない。大阪が、別のコインでもう一度送る。

**直し方**

- 送る前に、「これから送る」と書く。二重に送ってはいけないものは、2 か所に書けてから送る。
- 再送するときは、同じ番号を使う。そうすれば、相手は 2 回目だと分かる。
- 分からない間は、「失敗」と言わない。相手に聞いてから決める。

**試す**：[Stripe](../systems/stripe/lab/index.html)（全部）、[Coinbase](../systems/coinbase/lab/index.html)（全部）、[Auth0](../systems/auth0/lab/index.html)（工夫 1、工夫 2）、[Uber](../systems/uber/lab/index.html)（工夫 2）、[YouTube](../systems/youtube/lab/index.html)（工夫 1）

**同じ型**：[Gmail](../systems/gmail/docs/architecture/design-log.md)（「元に戻した」と示したメールが送られている）、[Shopify](../systems/shopify/docs/architecture/design-log.md)（在庫を足す更新を繰り返し、2 回足す）、[Workday](../systems/workday/docs/architecture/design-log.md)（同じ振込ファイルを銀行に 2 回渡す）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（ページの「送信」が 2 回押される）、[Uber](../systems/uber/docs/architecture/design-log.md)（ログインを更新した返事が届かず、何もしていない人がログアウトさせられる）

### 5. 最後の通知が届かない

途中の通知が届かなくても、次が来れば気づける。しかし、最後の 1 件の後には何も来ない。

**例（Shopify）**

1. 在庫が 5 個になり、外の販売先に知らせる。
2. 同じ 1 秒のうちに 3 個になる。「通知は 1 秒に 1 回まで」なので、この通知は捨てる。
3. 在庫が次に動くまで、外の販売先は、5 個あるつもりで売る。

**直し方**

- 通知だけに頼らず、ときどき最後の番号を比べる。
- 「最後に変わった時の番号」と「最後に通知した番号」を DB の同じ行に持つ。違っていれば、まだ通知していない変更がある。
- 通知をまとめて送るなら、まとめる時間が終わった時に、今の値を読んで送る。
- 頼んだ処理が済んだと分かるまで、繰り返し頼む。

**試す**：[Slack](../systems/slack/lab/index.html)（工夫 1、工夫 3）、[App Store](../systems/app-store/lab/index.html)（工夫 1）、[Zoom](../systems/zoom/lab/index.html)（工夫 2）

**同じ型**：[Linear](../systems/linear/docs/architecture/design-log.md)（画面が古いまま残り、誰も気づかない）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（連携しているサービスが、次の変更まで古いままになる）、[Notion](../systems/notion/docs/architecture/design-log.md)（遅れて書かれた変更を飛ばし、誰にも届けない）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（終えたはずのブラウザが動き続ける）

### 6. 古い通知が後から届く

送った順に届くとは限らない。再送があると、なおさらである。前に設定したタイマーや予約した削除も、後から届く通知と同じように扱う。

**例（Datadog）**

1. 障害が収まり、「閉じる」を送る。失敗したので、後で再送することにする。
2. また障害が起き、「開く」が先に届く。
3. 再送した「閉じる」が届く。障害は続いているのに、当番の画面から消える。

**直し方**

- 通知は、きっかけとしてだけ使う。受け取ったら、今の状態を読みに行く。
- 通知に、どの試行の何番目のものかを書く。古ければ、受け取る側が捨てる。
- 順番が大事なら、前の答えが来るまで次を送らない。

**試す**：[Linear](../systems/linear/lab/index.html)（工夫なし、工夫 2）、[Shopify](../systems/shopify/lab/index.html)（工夫 3）、[App Store](../systems/app-store/lab/index.html)（工夫 2）、[Figma](../systems/figma/lab/index.html)（工夫 1）、[VS Code](../systems/vscode/lab/index.html)（工夫 2）、[ServiceNow](../systems/servicenow/lab/index.html)（工夫 2）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（プルリクエストの最新のコミットが前に戻る）、[Notion](../systems/notion/docs/architecture/design-log.md)（サーバーが「適用済み」と答えたのに、打った文字が消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（取り消した削除が 15 日後に行われる）

### 7. 「分からない」を「ない」とみなす

空の答えは、本当に「ない」時だけでなく、「失った」時や「まだ届いていない」時にも返ってくる。「今は誰も使っていない」も、「もう不要」という意味ではない。

**例（Google カレンダー）**

1. 変更を知らせる相手がいるカレンダーの一覧をメモリに持つ。
2. 一覧を持つサーバーが替わり、空の一覧から始まる。
3. 予定が変わる。一覧にないので、「知らせる相手はいない」と判断する。どの相手にも、何も届かなくなる。

**直し方**

- 「ない」と「分からない」を別の答えにする。分からなければ、元の DB を見る。
- 分からない間は、安全な側に倒す。どちらが安全かは、約束から決める。
- 連絡が来ないことを、「無事」とみなさない。

**試す**：[Datadog](../systems/datadog/lab/index.html)（工夫なし、工夫 1）、[X](../systems/x/lab/index.html)（工夫 3）、[CrowdStrike](../systems/crowdstrike/lab/index.html)（工夫 1）、[Netskope](../systems/netskope/lab/index.html)（工夫 2）、[VS Code](../systems/vscode/lab/index.html)（工夫 3）、[ServiceNow](../systems/servicenow/lab/index.html)（工夫 3）、[Zoom](../systems/zoom/lab/index.html)（工夫 3）

**同じ型**：[Netskope](../systems/netskope/docs/architecture/design-log.md)（何が送られるか分からない接続を、「調べなくてよい」とみなす）、[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（すぐ固まって報告できない端末を数えずに先へ進む）、[Figma](../systems/figma/docs/architecture/design-log.md)（権限の番号が見つからないのを、「変わっていない」とみなす）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（引き継いだ中継サーバーが、空の一覧を「隠す値はない」とみなす）、[Uber](../systems/uber/docs/architecture/design-log.md)（読み取りのポリシーがないロールに返った 0 行を、「止まっていない」とみなす）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（自分のキューが詰まって結果が来ないのを、相手の失敗とみなし、通知を止める）

## 途中で止まる、動く場所が替わる

### 8. 保存する前に先へ進む

メモリにしかないデータは、プロセスが止まると消える。保存する前に「できました」と答えたり、通信を通したりすると、後で取り返しがつかない。

**例（Gmail）**

1. 2 人の宛先に届かない。「届かなかった」という通知を 1 通にまとめるため、しばらく待つ。
2. 待っている間に、それを覚えていたサーバーが止まる。
3. 送った人は、届かなかったことを知らないままになる。

**直し方**

- 答えるのも通すのも渡すのも、書き終えてからにする。
- 待っている仕事は、きっかけのイベントと同じトランザクションで、DB の行にする。メモリは、速くするためだけに使う。
- 画面に「止めた」と出すのは、止めたという答えが来てからにする。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫なし）、[Figma](../systems/figma/lab/index.html)（工夫 2）、[Netskope](../systems/netskope/lab/index.html)（工夫 3）、[Browser Run](../systems/browser-run/lab/index.html)（工夫 3）

**同じ型**：[Netskope](../systems/netskope/docs/architecture/design-log.md)（検査せずに通したことが、記録に残らない）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（時刻の変更が参加者に知らされない）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（連携しているアプリへの通知が消える）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（「受けた」と答えた視聴がどこにも残らない）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（画面は「一時停止中」なのに、録画が続く）

### 9. 「済み」の記録だけが残る

同じ処理を 2 回しないように、「済み」という記録を付ける。付けた直後に止まると、まだしていないのに「済み」になる。

**例（Gmail）**

1. 2 通目を見分けるために、「受け取った」という記録を書く。
2. メールボックスに入れる前に、プロセスが止まる。
3. 再起動したプロセスが、その記録を見て「2 通目だ」と判断する。メールは、どのメールボックスにも入らない。

**直し方**

- 「済み」の記録は、処理結果と同じトランザクションで書く。できなければ、処理が終わった後に書く。
- 記録に、どのジョブが書いたかを入れる。自分が書いた記録なら、続きをする。
- 復元や切り替え後は、記録ではなく、データが本当にあるかを見る。

**試す**：[Gmail](../systems/gmail/lab/index.html)（工夫 3）、[UNIX 系 OS](../systems/unix-like/lab/index.html)（工夫 1、工夫 2）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（「作り直しは済んだ」と判定し、非公開のコードが検索に出る）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（規則のバージョンを戻してからもう一度上げると、再計算が走らない）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（切り替え後、「ここまで書いた」という記録だけが先に届く）

### 10. 引き継いだ側に最後の数秒がない

壊れた場所から引き継ぐと、最後の数秒が失われる。その数秒を、相手はもう見ているかもしれない。

**例（Google カレンダー）**

1. 主催者が会議を動かし、参加者の端末が、新しい時刻を読む。
2. その変更が大阪にコピーされる前に、東京が止まる。
3. 次の変更に、失われた変更と同じ番号が付く。端末は「変わっていない」とみなし、消えた時刻を持ち続ける。

**直し方**

- 番号の横に「世代」を持ち、引き継いだら 1 つ進める。または、前に出したどの番号よりも大きい番号まで飛ばす。
- 失ってはいけないものは、両方に書けてから「済み」と答える。
- 引き継いだ側から、相手に「何を持っているか」を聞く。足りなければ、再送してもらう。
- **「やめる」「止める」も、最後の数秒に入っている。** 相手は済んだと思っているので、誰も気づかない。
  - 期間を置いてから行う処理（削除、変えた口座への送金、アカウントの回復）は、本人への通知からやり直し、待つ期間を数え直す。待ち終わったばかりのものも含める。
  - 担当者が止めたものは、受け付けを再開する前に担当者に聞く。1 つの対象につき、最後の決定だけを入れ直す。順に全部やり直すと、もう解除したものをまた止めてしまう。
    - ただし、乗っ取りの疑いで止めたものは、解除した後でも、もう一度止めて見直す。見直しで外した鍵が、引き継いだ側では元に戻っているからである。
  - 利用者が自分で止めたものは、こちらからは分からない。記録が失われた時間帯を知らせ、もう一度確かめてもらう。
    - 人のデータを組織で分け合うサービスでは、外した人、使えなくしたキー、切ったログインの 3 つだけを、別の置き場所にも書いておく。受け付けを再開する前に、引き継いだ側に届いていないものだけをやり直す（[Slack の決定](../systems/slack/docs/decisions/0036-narrowing-journal-for-osaka.md)）。

**試す**：[App Store](../systems/app-store/lab/index.html)（工夫 3）、[Dropbox](../systems/dropbox/lab/index.html)（工夫 3）、[Coinbase](../systems/coinbase/lab/index.html)（工夫 1、工夫 2）

**同じ型**：[Notion](../systems/notion/docs/architecture/design-log.md)・[Figma](../systems/figma/docs/architecture/design-log.md)（1 台の画面だけが、食い違ったままになる）、[Uber](../systems/uber/docs/architecture/design-log.md)（乗客の画面が、古いまま止まる）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（退職した人が、まだログインできる）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（完了と答えた動画が 37 日後に消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（保存した値が別の項目に入る）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md) ほか 26 題材（直前に押した「やめる」「止める」が失われる）

### 11. 監視も一緒に止まる

監視が監視対象と同じ経路に頼っていると、監視対象と一緒に止まり、何も知らせなくなる。

**例（Datadog）**

1. 担当者に電話をかけるまでの経路が切れる。切れただけでは、どの警報も鳴らない。
2. 監視サービスが固まる。
3. 監視サービスを外から監視する仕組みは気づくが、知らせる経路がない。誰も呼び出されない。

**直し方**

- 監視の経路は、監視対象と何も共有しない所に置く。
- 決まった間隔で合図を送り、それが「来ない」時に警報を鳴らす。合図は、経路のいちばん先で受け取る。
- 毎日決まった時刻に、エンドツーエンドで試す。鳴らなかったことに気づくのは、人である。

**試す**：[Datadog](../systems/datadog/lab/index.html)（全部）

**同じ型**：[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（更新で通信を切られた PC が、自分を「元気」と判断する）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（記録と、欠けを見つけるための件数が、同じディスクと一緒に消える）、[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（呼び出す処理が止まり、誰も呼ばれないまま「当番の応答なし」になる）

## 古い情報で決める

### 12. 古いコピーを見て決める

速くするためのキャッシュやレプリカは、いつも少し古い。コピーを作っている途中で、元のデータが変わることもある。

**例（X）**

1. あるリクエストが、ログイン情報のキャッシュを探す。ないので、DB を読む。まだ有効である。
2. 利用者が別の端末からログアウトさせる。キャッシュも消す。
3. さっきのリクエストが、先に読んでおいた値でキャッシュを作る。ログアウトしたはずの端末を最長 10 分使えてしまう。

**直し方**

- 断るか、消すか、見せるかを決めるときは、コピーではなく元のデータを読む。
- キャッシュを作る前に「作りかけ」の目印を書いておく。作る時に目印がまだ残っていれば、キャッシュに書く。
- キャッシュの期限は、キャッシュに書いた時ではなく、元のデータを読んだ時から数える。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫 1）、[Slack](../systems/slack/lab/index.html)（工夫 2）、[Salesforce](../systems/salesforce/lab/index.html)（工夫 2）

**同じ型**：[Datadog](../systems/datadog/docs/architecture/design-log.md)（権限を狭めた後も、前の広い権限で見える）、[Notion](../systems/notion/docs/architecture/design-log.md)（共有を外した人が読み続ける）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md)・[Linear](../systems/linear/docs/architecture/design-log.md)・[Shopify](../systems/shopify/docs/architecture/design-log.md)（例と同じ問題）

### 13. 長くオフラインだった端末が戻ってくる

圏外の端末では、古い画面を見て操作する。その操作が後で今の状態に適用されてしまう。

**例（Gmail）**

1. 圏外の端末で、やり取りをゴミ箱へ移す。
2. その間に新しい返信が届く。
3. 端末がつながり、新しい返信も含めて、やり取り全体をゴミ箱へ移す。誰も読んでいない返信が、30 日後に消える。

**直し方**

- 操作に、押した時に見ていたものを添える。どのメッセージか、どの値か。
- 「消した」という記録は、しばらく残す。残さないと、久しぶりにつながった端末が、消したはずのものを送り返す。
- 送り終えていない手元の変更を先に消さない。

**試す**：[Dropbox](../systems/dropbox/lab/index.html)（工夫なし、工夫 1）、[Kindle](../systems/kindle/lab/index.html)（工夫 1）、[Notion](../systems/notion/lab/index.html)（工夫なし）、[Bitwarden](../systems/bitwarden/lab/index.html)（工夫 1、工夫 3）、[CrowdStrike](../systems/crowdstrike/lab/index.html)（工夫 3）

**同じ型**：[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（止めた更新を、翌朝に電源を入れた PC が読み込む）

### 14. どれを指しているかを伝えない

「あの名前のもの」「次の 1 回」という指し方では、伝えた時と実行される時で、別のものを指すことがある。

**例（Salesforce）**

1. 営業の人が画面を開く。社内だけで読む「メモ」が出ている。
2. 管理者がその項目を消し、お客さんが読む「メモ」を作る。
3. 営業の人が、社内のつもりで「値引きできる」と書いて保存する。画面が送るのは「メモ」という名前だけなので、お客さんが読む項目に入る。

**直し方**

- 操作には、名前ではなく、見ていたものの ID を添える。もうなければ、断って見せ直す。
- 人の承認には、承認した相手と中身を書き込む。「次の 1 回」を許さない。
- 使い終わった番号を別のものに使い回さない。

**試す**：[Salesforce](../systems/salesforce/lab/index.html)（工夫 1、工夫 3）、[Browser Run](../systems/browser-run/lab/index.html)（工夫 2）

**同じ型**：[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（参加者が見ていない日時に、承諾が付く）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（フォルダーの削除が、誰も見ていないファイルを巻き込む）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（`Enter` を押すと、画面に出ていない候補が入る）、[Shopify](../systems/shopify/docs/architecture/design-log.md)（ショップを移した後の片付けが、戻ってきたショップの今の行を消す）、[Slack](../systems/slack/docs/architecture/design-log.md)・[Notion](../systems/notion/docs/architecture/design-log.md)・[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（取り消した許可で渡したトークンが、もう一度許可した後にまた使える）

### 15. 締めた後に前の分が届く

日や月で区切って数えると、区切りをまたぐものが、2 回数えられるか、どこにも入らない。

**例（YouTube）**

1. 大みそかの夜に動画を見る。見た記録は届くが、返事が端末に届かない。
2. 日付が変わる。端末が、同じ記録をもう一度送る。
3. 元日の分では、初めて見る番号である。大みそかの分にも元日の分にも数え、2 回支払う。

**直し方**

- 締めた後に届いたものをどの区切りに入れるかを先に決める。締めた区切りは書き換えず、次の区切りで直す。
- 同じものかどうかは、前の区切りの分とも比べる。
- 済ませた額や数を残しておき、「変わった分」ではなく、「済ませた分との差」を足す。

**試す**：[YouTube](../systems/youtube/lab/index.html)（工夫 2、工夫 3）、[Workday](../systems/workday/lab/index.html)（工夫なし、工夫 1）

**同じ型**：[Workday](../systems/workday/docs/architecture/design-log.md)（月を締めた後に届いた打刻の分を誰も払わない）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（申し立てが終わった後に計上された 3 日分を誰も受け取れない）

### 16. 規則や時計が後から変わる

計算した結果だけを保存していると、計算の規則が変わった時に直せない。

**例（Google カレンダー）**

1. 毎週の会議をいつまで繰り返すかを UTC で保存する。
2. 国が夏時間をやめ、会議の時刻だけが 1 時間動く。
3. 最後の回が、保存した期限より後ろにずれて消える。

**直し方**

- 人が選んだもの（街と、その街の時刻）をそのまま保存する。
- 計算した結果は、いつでも作り直せるキャッシュとして扱う。規則が変わったら、計算し直す。
- 端末の時計を信用しない。どちらが新しいかは、サーバーに届いた順か、番号で決める。

**試す**：[Google カレンダー](../systems/google-calendar/lab/index.html)（全部）、[Kindle](../systems/kindle/lab/index.html)（工夫なし、工夫 3）、[Linear](../systems/linear/lab/index.html)（工夫 1）

**同じ型**：[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（登録し忘れた休日を足しても、「違反」のまま残る）

## 止める、戻す

### 17. 止めた後も、前からの依頼や鍵が生きている

アカウントを止めても、それまでに受けた依頼や、渡した鍵は残っている。停止を解くと、それが動き出す。

**例（Coinbase）**

1. 口座を乗っ取った人が、コインの送金を依頼する。依頼は承認を待つ。
2. 持ち主が気づき、口座を止める。窓口が本人だと確かめ、口座をまた使えるようにする。
3. 待っていた依頼の承認がそろい、コインが出ていく。

**直し方**

- 実行する直前に、「依頼を受けた後に、停止されたことがあるか」を見る。今は停止が解けていても、必ず見る。
- 本人に返す前に、有効な鍵、連絡先、待っている依頼を全部見せる。本人が残すと言ったものだけを残す。
- 書きかけのものは、見せた一覧に出ない。書き終える時に、始めた時のログインと鍵が今も有効かを見る。「今は止まっていない」ことを見るだけでは、停止を解いた後に書き終わるものを通してしまう。
- 停止を解くのは、いちばん後にする。先に解くと、見直している間に残った鍵で入られる。1 つずつ取り消せない鍵は、停止を解いた時刻より前に発行したものを断る。
- 止めてから停止を解くまでに、途中だったリクエストが終わるだけの間を置く。すぐに解くと、その後に書き終わるものがある。
- 通知の宛先は、登録した時のログインと結び付けておく。送る直前に、そのログインが今もあるかを見る。ログアウトさせる時に宛先を消すだけでは、期限の切れた端末に届き続ける。
- 止めている間は、消さない。削除を頼んだのが、本人とは限らない。
- 日を置いてから消すなら、頼まれた時に本人へ通知し、その通知から止められるようにする。日を置くだけでは、本人は気づけない。依頼を取り消すだけでも足りない。入り込んだ人が、もう一度頼めるからである。

**同じ型**：[メルカリ](../systems/mercari/docs/architecture/design-log.md)（止める前に頼まれた振り込みが、アカウントを返した後に実行される）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md)（朝に作った送金の一覧が、止めた後に銀行へ行く）、[Gmail](../systems/gmail/docs/architecture/design-log.md)（乗っ取った人が予約したメールが、アカウントを返した後に送られる）、[App Store](../systems/app-store/docs/architecture/design-log.md)・[Kindle](../systems/kindle/docs/architecture/design-log.md)（乗っ取った人が足した鍵で、また入られる）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（乗っ取った人が足した口座に、収益が支払われる）、[X](../systems/x/docs/architecture/design-log.md)・[Slack](../systems/slack/docs/architecture/design-log.md)（途中だったログインが、アカウントを返した後に使える）、[Uber](../systems/uber/docs/architecture/design-log.md)（ほかの端末からログアウトさせた端末に、通知が届き続ける）、[Notion](../systems/notion/docs/architecture/design-log.md)（取り消した削除を、もう一度頼まれて、アカウントが消える）、[Figma](../systems/figma/docs/architecture/design-log.md)（乗っ取った人が頼んだ削除が見直しの間に進む）、[Workday](../systems/workday/docs/architecture/design-log.md)（前に渡した取り出しの URL で、取り消した振り込みのファイルが開く）、[GitHub](../systems/github/docs/architecture/design-log.md)・[Stripe](../systems/stripe/docs/architecture/design-log.md)（外した人が、前に送られた別の招待で戻る）

### 18. 止める理由が 2 つ重なる

20 を超える題材で見つけた。止めたことを 1 つの値で持つと、2 つ目の理由がどこにも残らない。片方が片付くと、停止が解けてしまう。

**例（Slack）**

1. 通報を受けて、運営がワークスペースを止める。状態は「止めた」になる。
2. 持ち主がワークスペースの削除を頼む。状態は「削除待ち」に変わる。
3. 持ち主が削除を取り消す。状態は「使える」に戻る。通報は、まだ片付いていない。

**直し方**

- 止める理由は、1 件ずつ別の行に書く。外す時は、自分の行だけを外す。
- 状態は、残っている行から求める。1 行も残っていない時だけ、停止を解く。
- 状態を求める前に、止めるものの行をロックする。行を読んでからロックすると、その間に足された理由を見落とす。
- 親を止めたことを子の状態にはコピーしない。使うたびに両方を見る。
- 外したメンバーは、外したという記録を残しておく。行ごと消すと、会社の名簿との照合や次のログインで、同じ人がまた作られる。

**同じ型**：[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（2 件の通報で止めたファイルが、1 件を片付けただけで、また見られる）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)・[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（管理者が止めた人が、会社の名簿との照合で、また入れる）、[Shopify](../systems/shopify/docs/architecture/design-log.md)・[Auth0](../systems/auth0/docs/architecture/design-log.md)（外した人が、もう一度ログインするだけで、また入れる）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（組織の管理者が停止を解くと、運営が止めた人まで使える）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（漏れの疑いが残る鍵を、また使う）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（調べている公開者が、また公開できる）

## この一覧で分からないこと

- **漏れはある。** AI エージェントが文書を読み、小さなモデルで確かめたものである。人のレビューは受けていない。モデルに入れていないことは、すべての順番を試しても分からない。
- **扱ったのは、順番の問題だけである。** 性能、費用、使いやすさ、攻撃への強さは、別に確かめる。
- **本家のサービスに同じ問題があるという意味ではない。** 見つけたのは、このリポジトリの設計文書にあった問題である。
- 見つけた問題の全部と、それぞれをどう決めたかは、[open-decisions.md](open-decisions.md) の 4 節にある（DOC-112 以降の行）。まだ決まっていないものもある。
