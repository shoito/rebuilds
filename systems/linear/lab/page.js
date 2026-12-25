// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model, says, shown, time } from './model.js';

const word = { high: '高', medium: '中', low: '低' };
const say = (change) => word[says[change]];

export const page = {
  subject: 'linear', designs, model,
  stages: [
    {
      id: 'arrival', name: '届いたものから、そのまま描く',
      text: '自分の変更は、その場で描きます。相手の変更は、届いたら描きます。',
      hint: '相手の変更が届く前に、2 人とも変えてください。',
      why: { 'the screens differ': '画面には、最後に描いた変更が残ります。A と B では、最後に描いたものが違いました。' },
    },
    {
      id: 'clock', name: 'いちばん新しい時刻の変更を残す',
      text: '変更に、その人の端末の時刻を付けます。どの画面も、時刻がいちばん新しい変更を残します。A の時計は 3 分進んでいます。',
      hint: 'A の変更が B に届いてから、B に変えさせてください。',
      why: { 'an older choice comes back': 'B は、A の変更を見てから「中」に変えました。でも A の時計は進んでいるので、A の変更のほうが新しい時刻になります。' },
    },
    {
      id: 'number', name: '時計をやめて、サーバーに届いた順で決める',
      text: 'サーバーに最後に届いた変更を残します。まだ届いていない自分の変更は、その上に描いておきます。',
      hint: 'A に続けて 2 回変えさせ、1 つ目だけを再送にしてください。',
      why: { 'an older choice comes back': '「高」は、サーバーが混んでいて受け取ってもらえず、再送になりました。その間に、後から選んだ「低」が先に届きました。' },
    },
    {
      id: 'chain', name: '前の変更が済むまで、次を受け取らない',
      text: '続けて送る変更には、「この前にもう 1 つある」と書きます。サーバーは、前の変更が届くまで、次の変更を受け取りません。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A sets high': 'A が優先度を「高」にする',
    'A sets low': 'A が考え直して、「低」にする',
    'B sets medium': 'B が優先度を「中」にする',
    'the server takes high': 'A の「高」がサーバーに届く',
    'the server takes low': 'A の「低」がサーバーに届く',
    'the server takes medium': 'B の「中」がサーバーに届く',
    'the server is busy and sends high back': 'サーバーが混んでいて、「高」を受け取らない',
    'the server waits for the earlier change of A': '「高」がまだなので、「低」を受け取らない',
    'A hears of medium': 'B の「中」が A の画面に届く',
    'B hears of high': 'A の「高」が B の画面に届く',
    'B hears of low': 'A の「低」が B の画面に届く',
  },
  wrongs: {
    'the screens differ': 'A と B の画面が食い違ったままです。',
    'an older choice comes back': '変えたのに、前の値に戻りました。',
  },
  fine: () => 'A も B も、サーバーと同じ値になりました。',
  promise: 'どの順番でも、2 人の画面は同じ値になり、変える前の値には戻りません。',
  cards(s, design) {
    const end = shown(s, 'server', design);
    const quiet = s.log.length && ['A', 'B'].every((who) => !s.sent[who].length && !s.inbox[who].length);
    const old = Object.values(s.over).some((before) => before.includes(end));
    const value = (change) => (change ? say(change) + (design.clock ? `（10:0${time[change]}）` : '') : 'なし');
    const row = (changes) => (changes.length ? changes.map(say).join(' → ') : 'なし');
    const person = (who) => ({ title: `${who} の画面`, rows: [
      ['優先度', value(shown(s, who, design)), quiet ? (old || shown(s, who, design) !== end ? 'bad' : 'good') : undefined],
      ['送っている途中', row(s.sent[who])],
    ] });
    return [
      person('A'),
      { title: 'サーバー', rows: [['優先度', value(end), quiet && old ? 'bad' : undefined], ['届いた順', row(s.log)]] },
      person('B'),
    ];
  },
};
