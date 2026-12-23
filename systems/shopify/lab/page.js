// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

export const page = {
  subject: 'shopify', designs, model,
  stages: [
    {
      id: 'look', name: '残りがあれば、売る',
      text: '残りが 1 個以上なら、支払いに進めます。払い終えたら注文を作り、残りを 1 減らします。',
      hint: '払う前に、2 人とも支払いに進めてください。',
      why: { 'sold twice': '2 人とも、残り 1 個を見てから支払いに進みました。払い終えた時に、まだ残っているかは確かめていません。' },
    },
    {
      id: 'check', name: '減らせたときだけ、注文にする',
      text: '払い終えたら、データベースが 1 つの命令で「残りがあれば 1 減らす」を行います。減らせたときだけ、注文を作ります。',
      hint: 'もう 2 人には売れません。払ったのに買えない人を作ってください。',
      why: { 'paid, no order': '残りを確かめるのは、払った後です。後から払った人は断られますが、お金はもう払っています。返す決まりは、まだありません。' },
    },
    {
      id: 'hold', name: '支払いの前に、1 個を取り置く',
      text: '支払いに進む時に、残りを 1 減らして、その人の分にします。残りがなければ、支払いに進めません。',
      hint: '取り置いた 1 個を、だれも買えないままにしてください。',
      why: { 'kept for nobody': 'A は離れましたが、店には分かりません。A が払うのを、いつまでも待っています。' },
    },
    {
      id: 'free', name: '買われない取り置きは、戻す',
      text: '取り置きは 10 分で終わります。買い手がやめたら、すぐ戻します。遅れて払った人には、まだあれば売り、なければお金を返します。',
      hint: 'A に一度やめさせてください。「やめた」の知らせは、いつ届くでしょう。',
      why: { 'paid, no order': '「やめた」は、1 回目の支払いの知らせでした。店は 2 回目のことだと思い、A を待つのをやめました。だから、A が払っても注文を作りません。' },
    },
    {
      id: 'number', name: 'どの支払いの知らせかを見る',
      text: '前の支払いについての知らせなら、今の支払いは変えません。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A starts to pay': 'A が、支払いに進む',
    'A starts to pay again': 'A がもう一度、支払いに進む',
    'B starts to pay': 'B が、支払いに進む',
    'A pays': 'A が支払う',
    'B pays': 'B が支払う',
    'A leaves': 'A が、払わずに離れる',
    'A goes back': 'A が支払いをやめて、店に戻る',
    'the hold of A ends': 'A の取り置きの 10 分が過ぎる',
    'the hold of B ends': 'B の取り置きの 10 分が過ぎる',
    'the notice about try 1 of A arrives': '「やめた」の知らせが、店に届く',
  },
  wrongs: {
    'sold twice': '1 個しかないのに、2 人に売りました。',
    'paid, no order': '払ったのに、品物もお金もない人がいます。',
    'kept for nobody': 'B が買いに来ても、ずっと売り切れのままです。',
  },
  fine(s) {
    const who = (at) => ['A', 'B'][s.buyers.findIndex((x) => x.at === at)];
    return (who('order') ? `${who('order')} が買えました。` : '売れなかった 1 個は、また買えます。')
      + (who('refund') ? `遅れて払った ${who('refund')} には、お金が返りました。` : '');
  },
  promise: 'どの順番でも、1 個を 2 人には売りません。払った人には品物かお金が残り、売れなかった 1 個はまた買えます。',
  cards(s, design) {
    const [a, b] = s.buyers;
    const [now, before] = [...a.tries].reverse();
    const twice = s.stock < 0;
    const lost = ({ tries: t }) => t.at(-1)?.page === 'paid' && t.at(-1).hold !== 'sold';
    const person = (x) => {
      const { page } = x.tries.at(-1) ?? {};
      const at = x.left ? '離れた' : x.at === 'order' ? '買えた' : lost(x) || x.at === 'refund' ? '買えなかった' : page === 'open' ? '支払い中' : '店を見ている';
      return { title: `買い手 ${x.name}`, rows: [
        ['今', at, lost(x) || (twice && x.at === 'order') ? 'bad' : x.at === 'order' ? 'good' : undefined],
        ['お金', { paid: '払った', returned: '返ってきた' }[page] ?? '払っていない', lost(x) ? 'bad' : undefined],
      ] };
    };
    const held = s.buyers.find((x) => x.tries.some((t) => t.hold === 'held'));
    const counts = design.ends && !design.mixes;
    const record = { shop: now ? 'やめた' : 'まだ', bank: lost(a) ? '断った' : counts ? `${a.tries.length} 回目を待つ` : '待っている', order: '受け取った', refund: '返した' }[a.at];
    const notice = [now, before].some((t) => t?.news) ? (counts ? '1 回目やめた' : 'やめた') : 'なし';
    return [
      person(a),
      person(b),
      { title: '店の在庫', rows: [
        ['売れる数', `${twice ? '−1' : s.stock} 個`, twice ? 'bad' : undefined],
        ['取り置き', !design.takes ? '—' : held ? `${held.name} の分` : 'なし', held?.left && !design.ends ? 'bad' : undefined],
      ] },
      { title: '店の記録', rows: [
        ['A の支払い', record, lost(a) ? 'bad' : undefined],
        ['届く途中の知らせ', design.ends ? notice : '—'],
      ] },
    ];
  },
};
