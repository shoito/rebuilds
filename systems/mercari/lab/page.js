// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// After 30 minutes we ask, then decide. A may pay in between, or after the end.
const late = 'カード会社に聞いた時、A はまだ払っていませんでした。運営はその答えで取引を終えましたが、支払い画面は開いたままで、A は後から払えました。';
const slip = '閉じるのと入れ違いに、お金が動いていました。通知は届きましたが、終わった取引のお金をどこで返すかが、決まっていません。';

export const page = {
  subject: 'mercari', designs, model,
  stages: [
    {
      id: 'look', name: '販売中か確かめてから、取引を書く',
      text: '販売中と確かめてから、取引を書き込みます。確かめるのと書くのは、別々の処理です。',
      hint: 'A が確かめたあと、買う前に B に買わせてください。',
      why: {
        'sold to two people': 'A が確かめた時は、まだ販売中でした。書く時には、もう B のものでした。確かめた答えは、古くなっていました。',
        'A paid for an item that B got': late,
        'A paid, but got nothing': late,
      },
    },
    {
      id: 'mark', name: '先に押した人にロックを渡す',
      text: 'メモリ上の速い置き場所に、ロックを 1 つ用意します。先に取った人だけが買えます。ただし、この置き場所は止まると中身を失います。',
      hint: 'A のロックは、買うまで残っているでしょうか。',
      why: {
        'sold to two people': 'A のロックが消えたので、B も買えました。A の処理は、ロックを取れたものとして、そのまま取引を書きました。',
        'A paid for an item that B got': late,
        'A paid, but got nothing': late,
      },
    },
    {
      id: 'row', name: '商品の行を先に書き換えた 1 人に売る',
      text: '「販売中なら A のものにする」を、データベースの 1 回の書き込みで行います。30 分たったら、払ったかをカード会社に聞き、まだなら取引を終えます。',
      hint: 'もう 2 人には売れません。30 分がたつころに、A に払わせてください。',
      why: { 'A paid for an item that B got': 'カード会社に聞いた時、A はまだ払っていませんでした。運営はその答えで取引を終え、商品は B が買いました。でも支払い画面は開いたままで、A は後から払えました。', 'A paid, but got nothing': late },
    },
    {
      id: 'close', name: '先に支払い画面を閉じる',
      text: '聞く代わりに、A の支払いを閉じるよう、カード会社に頼みます。もう払っていたら、A に売ります。返事がなければ、もう一度頼みます。',
      hint: '閉じるのと入れ違いに、お金が動いていたら、どうなるでしょう。',
      why: { 'A paid for an item that B got': slip, 'A paid, but got nothing': slip },
    },
    {
      id: 'back', name: 'それでも届いたお金は全額を返す',
      text: '取引が終わった後にお金が届いたら、必ず A に返します。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A sees it for sale': 'A の購入：販売中と確かめる',
    'A takes the mark': 'A の購入：先着のロックを取る',
    'the mark is lost': '置き場所が止まり、ロックが消える',
    'A buys': 'A の購入：取引を書く',
    'B buys': 'B が買って、すぐに払う',
    'A pays': 'A が払う',
    'we ask if A paid': '30 分たち、払ったかを聞く',
    'we decide': '運営が聞いた答えで決める',
    'we close the payment': '30 分たち、A の支払いを閉じる',
    'no answer': '閉じる依頼に返事がない',
    'the money had already left': '入れ違いにお金が動いていた',
    'the news arrives': 'A の支払いの通知が届く',
    'the news is lost': 'A の支払いの通知が消える',
  },
  wrongs: {
    'sold to two people': '1 つしかない商品を 2 人に売りました。',
    'A paid for an item that B got': 'A は、B が買った商品の代金を払いました。',
    'A paid, but got nothing': 'A は払ったのに、商品もお金もありません。',
  },
  fine(s) {
    if (s.a === 'paid') return 'A が買えました。';
    if (s.a === 'none') return 'B が買えました。';
    if (s.money === 'returned') return s.b === 'bought' ? 'B が買えました。A のお金は返りました。' : 'A のお金は返り、商品はまた売りに出ました。';
    return s.b === 'bought' ? 'B が買えました。A は払っていません。' : 'A は払わなかったので、商品はまた売りに出ました。';
  },
  promise: 'どの順番でも、商品が売れるのは 1 人だけです。払った A には、商品かお金のどちらかが残ります。',
  cards(s, design) {
    const both = s.a === 'paid' && s.b === 'bought';
    const gone = s.a === 'over' && s.money === 'taken' && !s.news;
    const deal = { none: !s.saw ? 'まだ' : design.mark ? 'ロックを取った' : '販売中と見た', waiting: '払うのを待つ', paid: '買えた', over: '時間切れ' };
    const money = { none: '—', open: 'まだ払える', closed: 'もう払えない', taken: '払った', returned: '返ってきた' };
    const holders = [s.mark && 'ロックは A', s.a === 'waiting' && 'A（仮）', s.a === 'paid' && 'A', s.b === 'bought' && 'B'].filter(Boolean).join(' と ');
    const known = { none: '—', waiting: { open: '「まだ」と聞いた', taken: '「払った」と聞いた' }[s.heard] ?? '待っている', paid: '受け取った', over: s.money === 'returned' ? '返した' : '待つのをやめた' };
    return [
      { title: 'A', rows: [
        ['取引', deal[s.a], both ? 'bad' : s.a === 'paid' ? 'good' : undefined],
        ['支払い', money[s.money], gone ? 'bad' : undefined],
      ] },
      { title: 'B', rows: [
        ['取引', s.b === 'bought' ? '買えた' : 'まだ', both ? 'bad' : s.b === 'bought' ? 'good' : undefined],
        ['支払い', s.b === 'bought' ? '払った' : '—'],
      ] },
      { title: '運営', rows: [
        ['商品はだれのものか', holders || '販売中', both ? 'bad' : undefined],
        ['A の支払い', known[s.a]],
      ] },
    ];
  },
};
