# 壊れる順番の型

30 の題材の設計を、「どの順番で起きたら、約束が破れるか」だけを探して読み直した。見つけた穴の多くは、サービスが違っても、同じ型だった。その型を 18 に分け、それぞれを、自分の設計に当てられる問いにした。

| 型 | 自分の設計に聞くこと |
| --- | --- |
| **2 つのことが、同時に進む** | |
| [1. 確かめてから書くまでの間に、変わる](#1-確かめてから書くまでの間に変わる) | 書く時に、確かめた答えはまだ正しいか |
| [2. 決める係が、2 つある](#2-決める係が2-つある) | それを決めるのは、だれか 1 人か |
| [3. 止まったはずの持ち主が、目を覚ます](#3-止まったはずの持ち主が目を覚ます) | 遅れていただけだったら、その書き込みを断れるか |
| **知らせが、思ったとおりに届かない** | |
| [4. 送ったのに、返事が来ない](#4-送ったのに返事が来ない) | もう一度送ったら、2 回起きないか |
| [5. 最後の知らせが落ちる](#5-最後の知らせが落ちる) | 次の変更が来なくても、気づけるか |
| [6. 古い知らせが、後から着く](#6-古い知らせが後から着く) | 前の知らせが今届いたら、受け取る側は断れるか |
| [7. 分からないことを、「ない」と読む](#7-分からないことをないと読む) | 空の答えと、答えがないことを、分けているか |
| **途中で止まる。動く場所が替わる** | |
| [8. 残る前に、先へ進む](#8-残る前に先へ進む) | 今止まったら、何を忘れるか |
| [9. 「済み」の印だけが残る](#9-済みの印だけが残る) | 印を書いた直後に止まったら、続きはだれがするか |
| [10. 引き継いだ側に、最後の数秒がない](#10-引き継いだ側に最後の数秒がない) | 切り替えの直前の変更や「やめる」は、残るか。見た相手は、どうなるか |
| [11. 見張りが、一緒に止まる](#11-見張りが一緒に止まる) | 見張りが止まったことに、だれが気づくか |
| **古いもので決める** | |
| [12. 古い写しで決める](#12-古い写しで決める) | その写しは、いつ読んだものか |
| [13. 長くつながらなかった端末が、戻る](#13-長くつながらなかった端末が戻る) | 30 日前の画面で押された操作を、どう当てるか |
| [14. どれのことかを、言わない](#14-どれのことかを言わない) | 人が見ていたものと、操作が当たるものは、同じか |
| [15. 締めた後に、前の分が届く](#15-締めた後に前の分が届く) | 今日締めた分が明日届いたら、どこに入れるか |
| [16. 規則や時計が、後から変わる](#16-規則や時計が後から変わる) | 計算した結果だけを、保存していないか |
| **止める、戻す** | |
| [17. 止めた後に、前からあったものが動く](#17-止めた後に前からあったものが動く) | 止める前に頼まれたことを、動かす直前に見直しているか |
| [18. 止める理由が、2 つ重なる](#18-止める理由が2-つ重なる) | 片方の理由が終わった時、もう片方は残るか |

## 使い方

1. **守りたい約束を、1 つの文にする。** 例：「成功と答えた支払いは、消えない」。
2. **出てくるものを並べる。** DB、その写し、端末、知らせ、外の相手、途中で止まるかもしれないプロセス。
3. **「読む」と「書く」、「送る」と「届く」を、2 つの手順に分ける。** 穴の多くは、この間にある。
4. **上の表の問いを当てて、「この順番で起きたら、約束はどうなるか」と聞く。**
5. **怪しければ、起こりうる順番を全部試す。** 直した後も、もう一度試す。1 つの直しで足りるか、2 つとも要るかは、読むだけでは決めにくい。道具は [explore.js](lab/explore.js)、例は各題材の `lab/model.js`（150 行まで）。

例の手順は、題材の文書で実際に見つけ、直したものである。どれも、小さなモデルで順番を全部試して確かめた。「試す」は、順番を自分で選んで壊せるページ、「同じ型」は、その題材の見直しの記録である。

## 2 つのことが、同時に進む

### 1. 確かめてから書くまでの間に、変わる

空いているのを見てから、書く。その間に、別の人が書く。

**例（Airbnb）**

1. A が部屋を 10 分だけ仮押さえし、支払う。
2. 10 分が過ぎ、B の予約が、期限の切れた A の仮押さえを外して入る。
3. 「A の支払いが済んだ」という知らせが届く。今の行を見ずに確定し、同じ夜が 2 組に売れる。

**直し方**

- 書くのと同じトランザクションの中で、もう一度確かめる。
- できなければ、「確かめた時のままなら書く」という条件を付ける。
- 作る側と止める側は、同じ行をロックする。止める時に集めた一覧には、作りかけのものが出ないからである。
- 書くのが外の部品で、同じトランザクションにできない時は、書いた後にもう一度見る。合わなければ、消して断る。見終わるまで、「できた」と答えない。

**試す**：[Airbnb](../systems/airbnb/lab/index.html)（工夫なし、工夫 1）、[メルカリ](../systems/mercari/lab/index.html)（工夫なし）、[Shopify](../systems/shopify/lab/index.html)（工夫なし）、[Dropbox](../systems/dropbox/lab/index.html)（工夫 2）、[Workday](../systems/workday/lab/index.html)（工夫 2）

**同じ型**：[Auth0](../systems/auth0/docs/architecture/design-log.md)（ログアウトの直前に始まった手続きが、後から新しいトークンを出す）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（失効したキーで作りかけていたブラウザが、動き出す）、[GitHub](../systems/github/docs/architecture/design-log.md)（マージの直後に push した分が、ブランチの自動削除で消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（合計を数え直す係が、保存の前の値で上書きする）、[メルカリ](../systems/mercari/docs/architecture/design-log.md)（退会を受け付ける途中で、その人の品が売れる）

### 2. 決める係が、2 つある

どちらの係も、正しく動く。ただ、見た時が違うので、合わせると穴になる。

**例（Airbnb）**

1. 見回りの係が、A が払ったかをカード会社に聞く。まだ払っていない。
2. A が払う。支払いの係は、予約が続いているのを見て、「返さなくてよい」と記録する。
3. 見回りの係が、聞いた答えのとおりに予約を取り消す。返金は、支払いの係がすると思っている。お金は、だれも返さない。

**直し方**

- 決める係を 1 つにする。ほかの係は、その係に頼む。
- 同じ仕事を 2 つの係がするなら、終える直前に、もう片方が済ませていないかを見る。
- 終わったものに後から届いたお金や操作を、どう扱うかを先に決めておく。

**試す**：[Airbnb](../systems/airbnb/lab/index.html)（工夫 2）、[メルカリ](../systems/mercari/lab/index.html)（工夫 3）、[Workday](../systems/workday/lab/index.html)（工夫 3）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（受付と後片付けの係が、同じ push を違う結果にする）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（2 つの拡張が、同じキーに違う決まりを書き、先に読み終えたほうが負ける）

### 3. 止まったはずの持ち主が、目を覚ます

返事がないので、別の者が引き継ぐ。前の持ち主は、止まったのではなく、遅れていただけかもしれない。

**例（GitHub）**

1. push を受け付ける係が、サーバーへ送っている途中で遅れる。
2. 後片付けの係が、「止まった」とみなして、台帳に「取り消し」と書く。
3. 遅れていた分が、サーバーに届く。台帳と同じ中身のサーバーが 1 台もなくなり、だれも読めない。

**直し方**

- 持ち主が替わるたびに番号を上げ、書く時に、その番号を確かめる。
- 片付ける側は、調べる前に、前の仕事を止める。
- 持ち主でいられる期限は、仕事をしている本人が延ばす。別の係が代わりに延ばすと、固まっても気づけない。
- 「止まった」と決めるのに、1 人の報告だけを使わない。悪いのは、報告した人の回線かもしれない。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫 3）

**同じ型**：[Datadog](../systems/datadog/docs/architecture/design-log.md)（眠っていた係が、続きを書く）、[Linear](../systems/linear/docs/architecture/design-log.md)（手元が古い状態に戻る）、[Figma](../systems/figma/docs/architecture/design-log.md)（手放した持ち主に送られ続け、だれもファイルを開けない）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（1 人の回線が悪いだけで、動いているサーバーを止まったとみなし、関係のない会議まで移す）

## 知らせが、思ったとおりに届かない

### 4. 送ったのに、返事が来ない

返事がないことと、失敗したことは違う。相手は、もう済ませているかもしれない。

**例（Coinbase）**

1. 東京が、送金に署名して、世界中の台帳に流す。
2. まだ台帳に載らないうちに、東京が止まる。
3. 大阪の記録には、送ったことが写っていない。大阪が、別のコインで、もう一度送る。

**直し方**

- 送る前に、「これから送る」と書く。二重に送ってはいけないものは、2 か所に書けてから送る。
- 送り直すときは、同じ番号を使う。相手は、2 回目だと分かる。
- 分からない間は、「失敗」と言わない。相手に聞いてから決める。

**試す**：[Stripe](../systems/stripe/lab/index.html)（全部）、[Coinbase](../systems/coinbase/lab/index.html)（全部）、[Auth0](../systems/auth0/lab/index.html)（工夫 1、工夫 2）、[Uber](../systems/uber/lab/index.html)（工夫 2）、[YouTube](../systems/youtube/lab/index.html)（工夫 1）

**同じ型**：[Gmail](../systems/gmail/docs/architecture/design-log.md)（「元に戻した」と示したメールが、送られている）、[Shopify](../systems/shopify/docs/architecture/design-log.md)（在庫を足す更新を繰り返し、2 回足す）、[Workday](../systems/workday/docs/architecture/design-log.md)（同じ振込ファイルを、銀行に 2 回渡す）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（ページの「送信」が、2 回押される）、[Uber](../systems/uber/docs/architecture/design-log.md)（ログインの更新の答えが失われ、何もしていない人がログアウトする）

### 5. 最後の知らせが落ちる

途中の知らせが落ちても、次が来れば気づく。最後の 1 件の後には、何も来ない。

**例（Shopify）**

1. 在庫が 5 個になり、外の販売先に知らせる。
2. 同じ 1 秒のうちに 3 個になる。「知らせは 1 秒に 1 回まで」なので、この知らせは捨てる。
3. 在庫が次に動くまで、外の販売先は、5 個あるつもりで売る。

**直し方**

- 知らせだけに頼らず、ときどき、最後の番号を比べる。
- 「変わった番号」と「知らせた番号」を、DB の同じ行に持つ。違っていれば、まだ知らせていない。
- 知らせをまとめるなら、まとめの終わりに、今の値を読んで送る。
- 頼みごとは、済んだと分かるまで、繰り返し頼む。

**試す**：[Slack](../systems/slack/lab/index.html)（工夫 1、工夫 3）、[App Store](../systems/app-store/lab/index.html)（工夫 1）、[Zoom](../systems/zoom/lab/index.html)（工夫 2）

**同じ型**：[Linear](../systems/linear/docs/architecture/design-log.md)（画面が古いまま残り、だれも気づかない）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（つないだサービスが、次の変更まで古い）、[Notion](../systems/notion/docs/architecture/design-log.md)（遅れて書かれた変更を飛ばし、だれにも届けない）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（終えたはずのブラウザが、動き続ける）

### 6. 古い知らせが、後から着く

送った順に着くとは限らない。送り直しがあると、なおさらである。前に掛けたタイマーや、予約した削除も、後から着く知らせである。

**例（Datadog）**

1. 障害が収まり、「閉じる」を送る。失敗したので、後で送り直すことにする。
2. また障害が起き、「開く」が先に届く。
3. 送り直した「閉じる」が届く。障害は続いているのに、当番の画面から消える。

**直し方**

- 知らせは合図にだけ使う。受け取ったら、今の状態を読みに行く。
- 知らせに、どの試みの、何番目のものかを書く。古ければ、受け取る側が捨てる。
- 順番が大事なら、前の答えが来るまで、次を送らない。

**試す**：[Linear](../systems/linear/lab/index.html)（工夫なし、工夫 2）、[Shopify](../systems/shopify/lab/index.html)（工夫 3）、[App Store](../systems/app-store/lab/index.html)（工夫 2）、[Figma](../systems/figma/lab/index.html)（工夫 1）、[VS Code](../systems/vscode/lab/index.html)（工夫 2）、[ServiceNow](../systems/servicenow/lab/index.html)（工夫 2）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（プルリクエストの最新のコミットが、前に戻る）、[Notion](../systems/notion/docs/architecture/design-log.md)（打った文字が「適用済み」と答えられ、消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（取り消した削除が、15 日後に行われる）

### 7. 分からないことを、「ない」と読む

空の答えは、「ない」のことも、「失った」「まだ届いていない」のこともある。「今はだれも使っていない」も、「要らない」ではない。

**例（Google カレンダー）**

1. 変更を知らせる相手のいるカレンダーを、メモリーの一覧に持つ。
2. 一覧を持つ機械が替わり、空の一覧から始まる。
3. 予定が変わる。一覧にないので、「知らせる相手はいない」と判断する。どの相手にも、何も届かなくなる。

**直し方**

- 「ない」と「分からない」を、別の答えにする。分からなければ、元の DB を見る。
- 分からない間は、安全な側に倒す。どちらが安全かは、約束から決める。
- 知らせが来ないことを、「無事」と数えない。

**試す**：[Datadog](../systems/datadog/lab/index.html)（工夫なし、工夫 1）、[X](../systems/x/lab/index.html)（工夫 3）、[CrowdStrike](../systems/crowdstrike/lab/index.html)（工夫 1）、[Netskope](../systems/netskope/lab/index.html)（工夫 2）、[VS Code](../systems/vscode/lab/index.html)（工夫 3）、[ServiceNow](../systems/servicenow/lab/index.html)（工夫 3）、[Zoom](../systems/zoom/lab/index.html)（工夫 3）

**同じ型**：[Netskope](../systems/netskope/docs/architecture/design-log.md)（何が送られるか分からない接続を、「調べなくてよい」とみなす）、[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（すぐ固まって報告できない端末を、数えずに先へ進む）、[Figma](../systems/figma/docs/architecture/design-log.md)（権限の番号が見つからないのを、「変わっていない」と読む）、[Browser Run](../systems/browser-run/docs/architecture/design-log.md)（引き継いだ中継が、空の一覧を「隠す値はない」と読む）、[Uber](../systems/uber/docs/architecture/design-log.md)（読む方針のない役割に返った 0 行を、「止まっていない」と読む）

## 途中で止まる。動く場所が替わる

### 8. 残る前に、先へ進む

メモリーにあるだけのものは、止まると消える。先に「できました」と答えたり、先に通したりすると、後で取り返せない。

**例（Gmail）**

1. 2 人の宛先に届かない。知らせを 1 通にまとめるため、しばらく待つ。
2. 待っている間に、覚えていた機械が止まる。
3. 送った人は、届かなかったことを、知らないままになる。

**直し方**

- 書いてから、答える。書いてから、通す。書いてから、渡す。
- 待っている仕事は、きっかけの出来事と同じトランザクションで、DB の行にする。メモリーは、速くするためだけに使う。
- 画面に「止めた」と出すのは、止めたという答えが来てからにする。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫なし）、[Figma](../systems/figma/lab/index.html)（工夫 2）、[Netskope](../systems/netskope/lab/index.html)（工夫 3）、[Browser Run](../systems/browser-run/lab/index.html)（工夫 3）

**同じ型**：[Netskope](../systems/netskope/docs/architecture/design-log.md)（検査せずに通したことが、記録に残らない）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（時刻の変更が、参加者に知らされない）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（つないだアプリへの知らせが消える）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（「受けた」と答えた視聴が、どこにも残らない）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（画面は「一時停止中」なのに、録画が続く）

### 9. 「済み」の印だけが残る

同じことを 2 回しないために、印を書く。印を書いてから止まると、していないのに「済み」になる。

**例（Gmail）**

1. 2 通目を見分けるために、「受け取った」という印を書く。
2. 箱に配る前に、プロセスが止まる。
3. 動き直したプロセスが、その印を見て「2 通目だ」と判断する。メールは、どの箱にも入らない。

**直し方**

- 印は、することと同じトランザクションで書く。できなければ、終わった後に書く。
- 印に、どの仕事が書いたかを入れる。自分の印なら、続きをする。
- 復元や切り替えの後は、印ではなく、物が本当にあるかを見る。

**試す**：[Gmail](../systems/gmail/lab/index.html)（工夫 3）、[UNIX 系 OS](../systems/unix-like/lab/index.html)（工夫 1、工夫 2）

**同じ型**：[GitHub](../systems/github/docs/architecture/design-log.md)（「作り直しは済んだ」と判定し、非公開のコードが検索に出る）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（規則を戻してからもう一度上げると、計算し直しが走らない）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（切り替えの後、「ここまで書いた」の印だけが先に届く）

### 10. 引き継いだ側に、最後の数秒がない

壊れた場所から引き継ぐと、最後の数秒が失われる。その数秒を、相手はもう見ているかもしれない。

**例（Google カレンダー）**

1. 主催者が会議を動かし、参加者の端末が、新しい時刻を読む。
2. その変更が大阪に写る前に、東京が止まる。
3. 次の変更に、失われた変更と同じ番号が付く。端末は「変わっていない」とみなし、消えた時刻を持ち続ける。

**直し方**

- 番号の横に「世代」を持ち、引き継いだら 1 つ進める。または、前に出したどの番号よりも先へ、番号を跳ばす。
- 失ってはいけないものは、両方に書けてから「済み」と答える。
- 引き継いだ側から、相手に「何を持っているか」を聞く。足りなければ、送り直してもらう。
- **「やめる」「止める」も、最後の数秒に入っている。** 相手は済んだと思っているので、だれも気づかない。
  - 待ってから行う仕事（削除、変えた口座への送金、回復）は、知らせからやり直し、待ちを数え直す。終わったばかりの待ちも含める。
  - 担当が止めたものは、開ける前に担当に聞く。1 つの対象につき、最後の決定だけを入れ直す。順に全部やり直すと、解いたものをまた止める。
    - ただし、乗っ取りの疑いで止めたものは、解いた後でも、もう一度止めて見直す。見直しで外した鍵が、引き継いだ側では戻っているからである。
  - 相手が止めたものは、こちらからは分からない。失った時間を知らせ、もう一度確かめてもらう。

**試す**：[App Store](../systems/app-store/lab/index.html)（工夫 3）、[Dropbox](../systems/dropbox/lab/index.html)（工夫 3）、[Coinbase](../systems/coinbase/lab/index.html)（工夫 1、工夫 2）

**同じ型**：[Notion](../systems/notion/docs/architecture/design-log.md)・[Figma](../systems/figma/docs/architecture/design-log.md)（1 台の画面だけが、分かれたままになる）、[Uber](../systems/uber/docs/architecture/design-log.md)（乗客の画面が、古いまま止まる）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（退職した人が、入れるままになる）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（完了と答えた動画が、37 日後に消える）、[Salesforce](../systems/salesforce/docs/architecture/design-log.md)（保存した値が、別の項目に入る）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md) ほか 26 題材（直前に押した「やめる」「止める」が失われる）

### 11. 見張りが、一緒に止まる

見張りが、見張られるものと同じ道を使っていると、同じ時に黙る。

**例（Datadog）**

1. 電話までの道が切れる。それ自体は、どこも鳴らさない。
2. 監視のサービスが固まる。
3. 見張りは気づくが、知らせる道がない。だれも呼び出されない。

**直し方**

- 見張りの道は、見張られるものと何も共有しない所に置く。
- 合図が「来ない」ことで鳴らす。合図は、道のいちばん先で待つ。
- 毎日決まった時に、端から端まで試す。鳴らないことに気づくのは、人である。

**試す**：[Datadog](../systems/datadog/lab/index.html)（全部）

**同じ型**：[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（更新で通信を切られた PC が、自分を「元気」と判断する）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（記録と、欠けを見つけるための件数が、同じディスクと一緒に消える）、[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（呼び出す係が止まり、だれも呼ばれないまま「当番の応答なし」になる）

## 古いもので決める

### 12. 古い写しで決める

速くするための写しは、いつも少し古い。写しを作る途中で、元が変わることもある。

**例（X）**

1. ある要求が、ログインの写しを探す。ないので、DB を読む。まだ有効である。
2. 利用者が、別の端末からログアウトさせる。写しも消す。
3. さっきの要求が、読んでおいた値で写しを作る。ログアウトしたはずの端末が、最長 10 分使える。

**直し方**

- 断る、消す、見せる、を決めるときは、写しではなく、元を読む。
- 写しを作る前に「作りかけ」の印を置く。印が残っているときだけ、写しにする。
- 写しの期限は、写しに書いた時ではなく、元を読んだ時から数える。

**試す**：[GitHub](../systems/github/lab/index.html)（工夫 1）、[Slack](../systems/slack/lab/index.html)（工夫 2）、[Salesforce](../systems/salesforce/lab/index.html)（工夫 2）

**同じ型**：[Datadog](../systems/datadog/docs/architecture/design-log.md)（権限を狭めた後も、前の広い権限で見える）、[Notion](../systems/notion/docs/architecture/design-log.md)（共有を外した人が、読み続ける）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md)・[Linear](../systems/linear/docs/architecture/design-log.md)・[Shopify](../systems/shopify/docs/architecture/design-log.md)（例と同じ穴）

### 13. 長くつながらなかった端末が、戻る

圏外の端末は、古い画面を見て操作する。その操作が、今の状態に当たる。

**例（Gmail）**

1. 圏外の端末で、やり取りをゴミ箱へ移す。
2. その間に、新しい返信が届く。
3. 端末がつながり、今のやり取りの全部をゴミ箱へ移す。だれも見ていない返信が、30 日後に消える。

**直し方**

- 操作に、押した時に見ていたものを添える。どのメッセージか、どの値か。
- 「消した」という印は、しばらく残す。残さないと、戻ってきた端末が、消したものを送り返す。
- 送り終えていない手元の変更を、先に消さない。

**試す**：[Dropbox](../systems/dropbox/lab/index.html)（工夫なし、工夫 1）、[Kindle](../systems/kindle/lab/index.html)（工夫 1）、[Notion](../systems/notion/lab/index.html)（工夫なし）、[Bitwarden](../systems/bitwarden/lab/index.html)（工夫 1、工夫 3）、[CrowdStrike](../systems/crowdstrike/lab/index.html)（工夫 3）

**同じ型**：[CrowdStrike](../systems/crowdstrike/docs/architecture/design-log.md)（止めた更新を、翌朝に電源を入れた PC が読み込む）

### 14. どれのことかを、言わない

「あの名前のもの」「次の 1 回」は、言った時と当たる時で、別のものを指すことがある。

**例（Salesforce）**

1. 営業の人が画面を開く。社内だけで読む「メモ」が出ている。
2. 管理者がその項目を消し、お客さんが読む「メモ」を作る。
3. 営業の人が、社内のつもりで「値引きできる」と書いて保存する。画面が送るのは「メモ」という名前だけなので、お客さんが読む項目に入る。

**直し方**

- 操作には、名前ではなく、見ていたものの ID を添える。もうなければ、断って見せ直す。
- 人の承認には、承認した相手と中身を書き込む。「次の 1 回」を許さない。
- 使い終わった番号を、別のものに使い回さない。

**試す**：[Salesforce](../systems/salesforce/lab/index.html)（工夫 1、工夫 3）、[Browser Run](../systems/browser-run/lab/index.html)（工夫 2）

**同じ型**：[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)（参加者が見ていない日時に、承諾が付く）、[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（フォルダーの削除が、だれも見ていないファイルを巻き込む）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（`Enter` を押すと、画面に出ていない候補が入る）、[Shopify](../systems/shopify/docs/architecture/design-log.md)（ショップを移した後の片付けが、戻ってきたショップの今の行を消す）

### 15. 締めた後に、前の分が届く

日や月で区切って数えると、区切りをまたぐものが、2 回数えられるか、どこにも入らない。

**例（YouTube）**

1. 大みそかの夜に動画を見る。見た記録は届くが、返事が端末に届かない。
2. 日付が変わる。端末が、同じ記録をもう一度送る。
3. 元日の分では、初めて見る番号である。大みそかの分にも、元日の分にも数え、2 回支払う。

**直し方**

- 締めた後に届いたものを、どの区切りに入れるかを、先に決める。締めた区切りは書き換えず、次の区切りで直す。
- 同じものかどうかは、前の区切りの分とも比べる。
- 済ませた額や数を残しておき、「変わった分」ではなく、「済ませた分との差」を足す。

**試す**：[YouTube](../systems/youtube/lab/index.html)（工夫 2、工夫 3）、[Workday](../systems/workday/lab/index.html)（工夫なし、工夫 1）

**同じ型**：[Workday](../systems/workday/docs/architecture/design-log.md)（月を締めた後に届いた打刻の分を、だれも払わない）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（申し立てが終わった後に計上された 3 日分を、だれも受け取れない）

### 16. 規則や時計が、後から変わる

計算した結果だけを保存すると、計算の規則が変わった時に、直せない。

**例（Google カレンダー）**

1. 毎週の会議の終わりを、世界の標準の時刻で保存する。
2. 国が夏時間をやめ、会議の時刻だけが 1 時間動く。
3. 最後の回が、保存した終わりの外に出て、消える。

**直し方**

- 人が選んだもの（街と、その街の時刻）を、そのまま保存する。
- 計算した結果は、作り直せる写しとして扱う。規則が変わったら、計算し直す。
- 端末の時計を信じない。新しい順は、サーバーに届いた順か、番号で決める。

**試す**：[Google カレンダー](../systems/google-calendar/lab/index.html)（全部）、[Kindle](../systems/kindle/lab/index.html)（工夫なし、工夫 3）、[Linear](../systems/linear/lab/index.html)（工夫 1）

**同じ型**：[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（登録し忘れた休日を足しても、「違反」のまま残る）

## 止める、戻す

### 17. 止めた後に、前からあったものが動く

止めても、前に頼まれたことや、前に渡した鍵は残っている。止め終わって開けると、それが動き出す。

**例（Coinbase）**

1. 口座を乗っ取った人が、コインを送るように頼む。頼みは、承認を待つ。
2. 持ち主が気づき、口座を止める。窓口が本人を確かめ、口座を返す。
3. 待っていた頼みの承認がそろい、コインが出ていく。

**直し方**

- 動かす直前に、「頼まれた後に、止まったことがあるか」を見る。今は開いていても、見る。
- 返す前に、生きている鍵、連絡先、待っている頼みを全部見せる。本人が残すと言ったものだけを残す。
- 書きかけのものは、見せた一覧に出ない。書き終える時に、始めた時のログインと鍵が、今も生きているかを見る。「今は止まっていない」を見るだけでは、開けた後に書き終わるものを通す。
- 開けるのは、いちばん後にする。先に開けると、見直している間に、残った鍵で入られる。1 つずつ取り消せない鍵は、開けた時刻より前に出たものを断る。
- 止めてから開けるまでに、途中だった要求が終わるだけの間を置く。すぐに開けると、その後に書き終わるものがある。
- 知らせの宛先は、登録した時のログインに結ぶ。送る直前に、そのログインが今もあるかを見る。切る時に消すだけでは、期限の切れた端末に届き続ける。
- 止めている間は、消さない。消すように頼んだのが、本人とは限らない。
- 待ってから消すなら、頼まれた時に本人へ知らせ、その知らせから止められるようにする。日数を置くだけでは、本人は気づけない。頼みを取り消すだけでも足りない。入り込んだ人が、もう一度頼む。

**同じ型**：[メルカリ](../systems/mercari/docs/architecture/design-log.md)（止める前に頼まれた振り込みが、返した後に出る）、[Airbnb](../systems/airbnb/docs/architecture/design-log.md)（朝に作った送金の一覧が、止めた後に銀行へ行く）、[Gmail](../systems/gmail/docs/architecture/design-log.md)（乗っ取った人が予約したメールが、返した後に送られる）、[App Store](../systems/app-store/docs/architecture/design-log.md)・[Kindle](../systems/kindle/docs/architecture/design-log.md)（足された鍵で、また入られる）、[YouTube](../systems/youtube/docs/architecture/design-log.md)（足された口座に、収益が支払われる）、[X](../systems/x/docs/architecture/design-log.md)・[Slack](../systems/slack/docs/architecture/design-log.md)（途中だったログインが、返した後に使える）、[Uber](../systems/uber/docs/architecture/design-log.md)（ほかの端末から切った端末に、知らせが届き続ける）、[Notion](../systems/notion/docs/architecture/design-log.md)（取り消した削除を、もう一度頼まれて、アカウントが消える）、[Figma](../systems/figma/docs/architecture/design-log.md)（乗っ取った人が頼んだ削除が、見直しの間に進む）、[Workday](../systems/workday/docs/architecture/design-log.md)（前に渡した取り出しの URL で、取り消した振り込みのファイルが開く）、[GitHub](../systems/github/docs/architecture/design-log.md)・[Stripe](../systems/stripe/docs/architecture/design-log.md)（外した人が、前に送られた別の招待で戻る）

### 18. 止める理由が、2 つ重なる

20 を超える題材で見つけた。止めたことを 1 つの値で持つと、2 つ目の理由は、どこにも残らない。片方が終わると、開く。

**例（Slack）**

1. 通報を受けて、運営がワークスペースを止める。状態は「止めた」になる。
2. 持ち主が、ワークスペースの削除を頼む。状態は「削除待ち」に変わる。
3. 持ち主が、削除を取り消す。状態は「使える」に戻る。通報は、まだ片付いていない。

**直し方**

- 止める理由は、1 件ずつ別の行に書く。外す時は、自分の行だけを外す。
- 状態は、残っている行から求める。1 行も残っていない時だけ、開ける。
- 状態を求める前に、止めるものの行をロックする。行を読んでからロックすると、その間に足された理由を見落とす。
- 親を止めたことを、子の状態に写さない。使うたびに、両方を見る。
- 外した人も、外したことを覚えておく。行ごと消すと、会社の名簿との照合や次のログインが、同じ人を作り直す。

**同じ型**：[Dropbox](../systems/dropbox/docs/architecture/design-log.md)（2 件の通報で止めたファイルが、1 件の片付けで開く）、[Google カレンダー](../systems/google-calendar/docs/architecture/design-log.md)・[ServiceNow](../systems/servicenow/docs/architecture/design-log.md)（管理者が止めた人が、会社の名簿との照合で、また入れる）、[Shopify](../systems/shopify/docs/architecture/design-log.md)・[Auth0](../systems/auth0/docs/architecture/design-log.md)（外した人が、もう一度ログインするだけで、また入れる）、[Zoom](../systems/zoom/docs/architecture/design-log.md)（組織の管理者が解くと、運営が止めた人が使える）、[Netskope](../systems/netskope/docs/architecture/design-log.md)（漏れの疑いが残る鍵を、また使う）、[VS Code](../systems/vscode/docs/architecture/design-log.md)（調べている公開者が、また公開できる）

## この一覧で分からないこと

- **漏れはある。** AI エージェントが文書を読み、小さなモデルで確かめたものである。人のレビューは受けていない。モデルに入れていないことは、全部の順番を試しても分からない。
- **扱ったのは、順番の穴だけである。** 重さ、費用、使いやすさ、攻撃は、別に確かめる。
- **本家のサービスに、この穴があるという意味ではない。** 見つけたのは、このリポジトリの設計の文書の穴である。
- 見つけた穴の全部と、どう決めたかは、[open-decisions.md](open-decisions.md) の 4 節にある（DOC-112 から後の行）。まだ決まっていないものもある。
