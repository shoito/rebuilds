// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// One mark for each record of a day: whose it is, and crossed out if it does not count. Their styles are in index.html.
function marks(records, who, wrong) {
  const left = [...who];
  return records.map((v) => {
    const at = left.indexOf(v);
    if (at < 0) return `<del>${v}</del>`;
    left.splice(at, 1);
    return `<b class="${wrong(v) ? 'x' : v}">${v}</b>`;
  }).join('');
}

export const page = {
  subject: 'youtube', designs, model,
  stages: [
    {
      id: 'adds', name: '届くたびに 1 を足す',
      text: '端末から「見た」の記録が届くたびに、1 を足します。次の朝、その数だけ、お金を支払います。',
      hint: 'B の分も数えたまま、朝になると？',
      why: { 'a view that is not real is paid': 'サーバーは、届いた記録を数えただけです。B が本物の視聴かどうかは、だれも確かめていません。確かめないので、数が後から減ることもありません。' },
    },
    {
      id: 'checked', name: '支払う前に、確かめて除く',
      text: '数は、これまでどおりすぐに出します。支払う前に記録を確かめて、本物でない分を除きます。',
      hint: 'A さんの記録は届いたのに、「受け取った」の返事が消えたら？',
      why: { 'one view is paid twice': '端末は、返事が来ないと、同じ記録をもう一度送ります。サーバーには、新しい再生に見えます。どちらも本物の A さんなので、確かめても除けません。' },
    },
    {
      id: 'watched', name: '同じ再生は、見た日に 1 回',
      text: '再生ごとに番号を付けます。同じ番号は何度届いても、見た日に 1 回だけ数えます。',
      hint: 'A さんの記録が届かないまま、大みそかの分を支払ったら？',
      why: { 'a real view is not paid': 'A さんの記録が届いた時、大みそかの支払いはもう終わっていました。見た日に足したので、大みそかの数だけが増えて、支払いは増えません。' },
    },
    {
      id: 'arrived', name: '届いた日に数える',
      text: '見た日ではなく、記録が届いた日に数えます。遅れた分は、次の日の分として支払います。',
      hint: '返事が消えたまま、元日になったら？',
      why: { 'one view is paid twice': 'A さんの記録は、大みそかと元日に 1 通ずつ届きました。番号を比べるのは、同じ日の記録の中だけです。どちらの日にも、1 通しか見えませんでした。' },
    },
    {
      id: 'compared', name: '前の日の分とも比べる',
      text: '届いた日に数えるのは、同じです。前の日に同じ番号を数えていたら、もう足しません。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'the record of A arrives': 'A さんの記録が届く',
    'it arrives, but the answer to A is lost': 'A さんの記録は届いたが、返事が消える',
    'the record of A arrives again': 'A さんの記録が、もう一度届く',
    'midnight': '0 時を過ぎて、元日になる',
    'day 1 is paid': '元日の朝、大みそかの分を支払う',
    'day 2 is paid': '2 日の朝、元日の分を支払う',
  },
  wrongs: {
    'a view that is not real is paid': 'B は本物の視聴でないのに、お金が支払われました。',
    'one view is paid twice': 'A さんが見たのは 1 回なのに、お金が 2 回分支払われました。',
    'a real view is not paid': 'A さんは本当に見たのに、動画を作った人にお金が支払われません。',
  },
  fine: ({ fell }) => (fell
    ? `B を除いたので、みんなに見える数が ${fell} 回から 1 回に減りました。支払いも 1 回分です。`
    : 'B を除いて、みんなに見える数が 0 回に減り、A さんの分で 1 回になりました。支払いも 1 回分です。'),
  promise: 'どの順番でも、支払うのは A さんの 1 回分だけで、みんなに見える数も最後は 1 回です。',
  cards(s, design) {
    const { counted, shown } = model(design);
    const who = s.days.map((_, d) => counted(s, d));
    const twice = who.flat().filter((v) => v === 'A').length > 1;
    const day = (title, d) => {
      const { records, paid } = s.days[d];
      const wrong = (v) => (v === 'A' ? twice : Boolean(paid?.includes('B')));
      return { title, rows: [
        [paid && design.checks ? '確かめた数' : 'すぐ出す数', d > s.today ? '—' : `${who[d].length} 回${marks(records, who[d], wrong)}`, who[d].some(wrong) ? 'bad' : undefined],
        ['支払い', paid ? `${paid.length} 回分` : records.length ? 'まだ' : '—', paid ? (paid.some(wrong) || paid.length !== who[d].length ? 'bad' : 'good') : undefined],
      ] };
    };
    return [
      { title: 'いま', rows: [['日付', s.days[1].paid ? '1 月 2 日' : s.today ? '元日' : '大みそか'], ['A さんの端末', s.waiting.length ? '返事待ち' : '送り終えた']] },
      { title: '視聴回数', rows: [['みんなに見える数', `${s.fell === null ? '' : `<small>${s.fell} 回 →</small> `}${shown(s)} 回`, 'seen']] },
      day('大みそか', 0),
      day('元日', 1),
    ];
  },
};
