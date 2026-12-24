// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const mark = { free: '空き', lent: '貸した', gone: '捨てた' };

// The picture in the first card. Left: what the machine that lends the browsers remembers. Middle: who is in which browser.
// Right: the gate, and what has come out. Its styles are in index.html.
function rooms(s, design) {
  const parts = [];
  const words = [];    // the same for a screen reader
  const box = (kind, x, y, w, h, word) => parts.push(`<g class="${kind}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/><text x="${x + w / 2}" y="${y + h / 2 + 4}">${word}</text></g>`);
  const top = (i) => 16 + i * 70;

  parts.push(`<text class="head${s.up ? '' : ' down'}" x="0" y="10">${s.up ? '貸す機械の記憶' : '止まって、記憶が消えた'}</text>`);
  s.table.forEach((now, i) => {
    const y = top(i);
    const name = design.one ? 'ブラウザ' : `ブラウザ ${i + 1}`;
    const tag = s.up ? mark[now] : '？';
    const [a, b] = [s.a === i && !s.back, s.b === i];
    const bad = s.a === i && s.bad && now !== 'gone';
    const screen = s.a === i && !s.over ? ['a', 'A 社の画面'] : b ? ['b', 'B 社の画面'] : null;
    const wrong = b && s.a === i && (bad || !design.one);
    box(`tag ${s.up ? now : 'gone'}`, 0, y + 19, 50, 26, tag);
    parts.push(`<g class="room ${now}${bad ? ' bad' : ''}${wrong ? ' wrong' : ''}"><rect x="58" y="${y}" width="158" height="64" rx="4"/><path d="M58 ${y + 18}v-14a4 4 0 0 1 4-4h150a4 4 0 0 1 4 4v14z"/><text x="65" y="${y + 13}">${name}</text><text class="end" x="209" y="${y + 13}">${bad ? '乗っ取られた' : ''}</text></g>`);
    if (a) box('who a', 64, y + 23, 38, 18, 'A 社');
    if (b) box('who b', a ? 107 : 64, y + 23, 38, 18, 'B 社');
    if (screen) box(`screen ${screen[0]}`, 64, y + 44, 66, 16, screen[1]);
    if (bad) box('page', 134, y + 44, 60, 16, '悪いページ');
    words.push(`${name}：記憶は「${tag}」。${a ? 'A 社が使っている。' : ''}${b ? 'B 社が使っている。' : ''}${screen ? `${screen[1]}がある。` : ''}${bad ? '悪いページに乗っ取られた。' : ''}`);
  });

  // The gate. Outside it has a piece for each receiver, and a person can open them.
  const gate = (kind, x, y, h) => parts.push(`<rect class="gate ${kind}" x="${x}" y="${y}" width="15" height="${h}"/>`);
  if (design.inside) {
    gate(s.bad ? 'bad' : '', 198, 37, 40);
    parts.push('<text class="gate" x="205.5" y="50">門</text>');
  } else {
    const given = s.approval === 'given';
    parts.push('<text class="head mid" x="241.5" y="10">門</text>');
    gate(given && design.next ? 'open' : '', 234, 16, design.one ? 64 : 67);
    if (!design.one) gate(given ? 'open' : '', 234, 83, 67);
  }

  // What came out, and where to.
  const leaked = s.sent.includes('to a stranger');
  const report = s.sent.includes('report');
  const receiver = (kind, name, i, word) => {
    const y = top(i) + 10;
    parts.push(`<g class="out ${kind}"><rect x="262" y="${y}" width="74" height="54" rx="4"/><text x="299" y="${y + 18}">${name}</text><text class="in" x="299" y="${y + 40}">${word}</text></g>`);
    words.push(`${name}：${word || '何も届いていない'}。`);
  };
  receiver(leaked ? 'bad' : '', '知らない相手', 0, leaked ? 'A 社の画面' : s.calls ? '届いていない' : '');
  if (!design.one) receiver(report ? 'good' : '', '報告の相手', 1, report ? '報告' : '');
  if (leaked) parts.push(`<path class="way bad" d="M${design.inside ? 196 : 216} 68H256m-6-5 6 5-6 5"/>`);
  else if (s.calls && !s.over) parts.push('<path class="way bad" d="M216 68h14"/><path class="stop" d="M236 62l11 11m0-11-11 11"/>');
  if (report && !s.over) parts.push('<path class="way good" d="M216 76h9v60h31m-6-5 6 5-6 5"/>');

  return `<svg viewBox="0 0 336 ${top(s.table.length) - 5}" role="img" aria-label="${words.join('')}">${parts.join('')}</svg>`;
}

const notClean = '掃除をするのは、ブラウザ自身です。乗っ取られていれば、していなくても「きれいになった」と答えられます。外からは、見分けられません。';

export const page = {
  subject: 'browser-run', designs, model,
  stages: [
    {
      id: 'inside', name: '行き先は、ブラウザが調べる',
      text: '開いてよいサイトを、一覧で決めてあります。ほかの相手への通信は、ブラウザの中の門が止めます。',
      hint: 'ブラウザが、悪いページに乗っ取られたら？',
      why: {
        'it went to a stranger': '門は、ブラウザの中にありました。ブラウザごと乗っ取られたので、その門も、もう止めてくれません。',
        'the page is still there when B comes': notClean,
      },
    },
    {
      id: 'gate', name: '行き先は、外の門で調べる',
      text: '門を、ブラウザの外に移しました。使い終わったブラウザは、掃除して次の会社に貸します。',
      hint: '悪いページは、掃除で出ていくでしょうか。',
      why: { 'the page is still there when B comes': notClean },
    },
    {
      id: 'fresh', name: '使ったブラウザは捨てる',
      text: '掃除をやめて、1 回使ったブラウザは捨てます。一覧にない相手に送りたい時は、人が「次の 1 回」だけ門を開けます。',
      hint: '人が許した後、先に門を通るのは、どちらでしょう。',
      why: { 'something else was done with the approval': '人が許したのは「次の 1 回」でした。それが報告かどうかを、門は見分けません。先に通ったのは、乗っ取られたブラウザの通信でした。' },
    },
    {
      id: 'written', name: '許すのは、1 つの相手だけ',
      text: '人が許すのは、報告を送る相手だけです。ほかの相手へは、門は開きません。ここからは、貸す機械のプログラムが止まることも試します。',
      hint: '悪いページは要りません。貸してから「貸した」と書くまでの間を、見てください。',
      why: { 'B is in the browser of A': 'プログラムは、止まると記憶をなくし、書いた控えを読み直します。「貸した」と書くのは渡した後なので、控えは「空き」のままでした。そこで、同じブラウザを B 社に渡しました。' },
    },
    {
      id: 'now', name: '渡す前に、「貸した」と書く',
      text: 'ブラウザを渡す前に、「貸した」と控えに書きます。書き終わるまで、渡しません。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'A borrows a browser': 'A 社が、ブラウザを借りる',
    'A gets the browser': '貸す機械が、A 社に渡す',
    'B borrows a browser': 'B 社が、ブラウザを借りる',
    'the host notes the loan': '貸す機械が、「貸した」と書く',
    'the page takes over the browser': '悪いページが、ブラウザを乗っ取る',
    'A gives the browser back': 'A 社が、ブラウザを返す',
    'the used browser is cleared away': '使ったブラウザを片づける',
    'the program asks to send a report': 'AI が、報告を送る許しを求める',
    'the person approves': '人が、それを許す',
    'the report is sent': '報告が、外へ送られる',
    'the browser calls a stranger': 'ブラウザが、知らない相手へ送ろうとする',
    'the program on the host stops': '貸す機械のプログラムが止まる',
    'the program on the host is back': '貸す機械のプログラムが動き直す',
  },
  wrongs: {
    'it went to a stranger': 'A 社の画面が、知らない相手に届きました。',
    'the page is still there when B comes': '悪いページが残ったブラウザを、B 社が使っています。',
    'something else was done with the approval': '人は報告を許しただけなのに、A 社の画面が、知らない相手に届きました。',
    'B is in the browser of A': 'A 社の使ったブラウザが、B 社にも渡りました。A 社の画面が、B 社に見えています。',
  },
  fine(s) {
    return [
      !s.bad ? '今回は、乗っ取られませんでした。' : s.calls ? '乗っ取られたブラウザからの通信は、門で止まりました。' : 'ブラウザは乗っ取られましたが、知らない相手には何も送られていません。',
      s.sent.includes('report') ? '報告は、人が許した相手に届きました。' : '',
      s.b === s.a ? '掃除したブラウザを、B 社が使っています。' : 'B 社が使っているのは、別のブラウザです。',
      s.b !== s.a && s.table[s.a] === 'free' ? 'けれど、A 社が使ったブラウザが、空きに見えています。' : '',
    ].join('');
  },
  promise: 'どの順番でも、知らない相手には何も届きません。A 社が使ったブラウザが、B 社に渡ることもありません。',
  cards(s, design) {
    const permit = {
      asked: ['返事待ち'],
      given: [design.next ? '次の 1 回だけ' : '報告の相手だけ'],
      none: s.sent.includes('to a stranger') ? ['別の通信が使った', 'bad'] : s.sent.includes('report') ? ['報告が使った', 'good'] : [s.asks ? '取り消した' : 'まだない'],
    }[s.approval];
    return [
      { title: 'ブラウザ', rows: [['', rooms(s, design), 'rooms']] },
      ...(design.one ? [] : [{ title: '人の許し', rows: [['', ...permit]] }]),
      ...(design.steady ? [] : [{ title: '書いた控え', rows: s.notes.map((x, i) => [`ブラウザ ${i + 1}`, mark[x]]) }]),
    ];
  },
};
