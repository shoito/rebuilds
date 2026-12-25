// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const booking = { none: 'まだ', pending: '支払い待ち', booked: '確定', cancelled: '取り消し' };
const money = { none: '払っていない', paid: '払った', returned: '返ってきた' };

export const page = {
  subject: 'airbnb', designs, model,
  stages: [
    {
      id: 'look', name: '空きを見てから、予約を書く',
      text: '画面で空きを確かめてから、予約を書き込みます。見るのと書くのは、別々の処理です。',
      hint: '2 人に、同じ空きを見せてください。',
      why: { 'two guests, one night': '2 人とも、空きを見たあとで書きました。見た答えは、書く時にはもう古くなっていました。' },
    },
    {
      id: 'row', name: '夜を 10 分だけ仮押さえする',
      text: '同じ夜の行は 1 つしか書けないように、データベースに守らせます。A が予約すると、夜を 10 分だけ押さえ、支払いの通知が届いたら確定します。',
      hint: 'A が払ってから通知が届くまでの間に、何が起こりうるでしょう。',
      why: {
        'two guests, one night': '10 分が過ぎたので、夜の行は B に渡りました。そこへ A の支払いの通知が届き、行が残っているかを確かめずに確定しました。',
        'paid, but no room': '定期チェックは、A が払う前に聞いたので、「まだ払っていない」と判断して取り消しました。支払いの処理は、記録した時には予約がまだ有効だったので、返金しませんでした。',
      },
    },
    {
      id: 'again', name: '確定前に夜の行をもう一度見る',
      text: '支払いの通知が届いたら、夜の行が A のものかを確かめます。B に渡っていたら、取り消して返金します。',
      hint: '同じ夜は、もう 2 組に売れません。今度は、払った A から部屋もお金も奪ってください。',
      why: { 'paid, but no room': '定期チェックは、A が払う前に聞いたので、「まだ払っていない」と判断して取り消しました。支払いの処理は、記録した時には予約がまだ有効だったので、返金しませんでした。どちらの処理も、返金は相手側がするものとして作られていました。' },
    },
    {
      id: 'back', name: '返すかどうかは 1 か所で決める',
      text: '支払いの通知を受け取る処理だけが、返金を決めます。通知が届いた時に予約が終わっていたら、その場で返します。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A sees a free night': 'A が空きを見る',
    'B sees a free night': 'B が空きを見る',
    'A books': 'A が予約する',
    'B books': 'B が同じ夜を予約する',
    'A pays': 'A が支払う',
    'the payment is recorded': '支払いの処理が成功を記録する',
    'the news arrives': '支払いの通知が予約の処理に届く',
    '10 minutes pass': 'A の 10 分の期限が来る',
    'the watcher asks': '定期チェックがカード会社に聞く',
    'the watcher decides': '定期チェックが聞いた答えで決める',
  },
  wrongs: {
    'two guests, one night': '同じ夜を 2 組に売りました。',
    'paid, but no room': 'A は払ったのに、部屋もお金もありません。',
  },
  fine(s) {
    if (s.a === 'booked') return 'A が泊まれます。';
    if (s.a === 'pending') return 'この夜の予約は、A の 1 件だけです。';
    if (s.a === 'none') return 'この夜の予約は、B の 1 件だけです。';
    if (s.card === 'returned') return s.b === 'booked' ? 'B が泊まれます。A には、お金が返りました。' : 'A の予約は取り消し。お金は返りました。';
    return s.b === 'booked' ? 'B が泊まれます。A は払っていません。' : 'A は払わなかったので、夜は空きに戻りました。';
  },
  promise: 'どの順番でも、同じ夜は 1 組だけのものです。払った A には、部屋かお金のどちらかが残ります。',
  cards(s, design) {
    const a = s.rowA || s.a === 'booked';
    const twice = a && s.rowB;
    const holder = [a && (s.a === 'booked' ? 'A' : 'A（仮）'), s.rowB && 'B'].filter(Boolean).join(' と ');
    const lost = s.a === 'cancelled' && s.card === 'paid' && s.told && !s.news;
    const heard = { none: '「まだ」と聞いた', paid: '「払った」と聞いた' };
    return [
      { title: 'ゲスト A', rows: [
        ['予約', booking[s.a], twice || lost ? 'bad' : s.a === 'booked' ? 'good' : undefined],
        ['お金', money[s.card], lost ? 'bad' : undefined],
      ] },
      { title: 'ゲスト B', rows: [
        ['予約', booking[s.b], twice ? 'bad' : s.b === 'booked' ? 'good' : undefined],
        ['お金', s.b === 'booked' ? '払った' : '払っていない'],
      ] },
      { title: 'その夜の部屋', rows: [
        ['だれの夜か', holder || '空き', twice ? 'bad' : undefined],
        ['A の仮押さえ', !design.row ? '期限なし' : s.a !== 'pending' ? '—' : s.late ? '期限切れ' : '10 分以内'],
      ] },
      { title: 'サーバーの中', rows: [
        ['支払いの通知', s.news ? '届く途中' : s.told ? '届いた' : 'まだ'],
        ['定期チェック', s.heard ? heard[s.heard] : design.row ? '待っている' : 'なし'],
      ] },
    ];
  },
};
