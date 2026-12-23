// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// The drawings. Their colours are in index.html. A window is 96 wide and 54 high.
// One letter is one block. w, v: wall, h: hair, f, g: face, b, c: body, x: rubbish.
const blocks = (rows) => rows.map((row, y) => [...row].map((c, x) => `<rect class="${c}" x="${(x * 96) / row.length}" y="${y * 9}" width="${96 / row.length}" height="9"/>`).join('')).join('');
const clear = '<rect class="w" width="96" height="54"/><path class="b" d="M20 54c0-14 12-18 28-18s28 4 28 18z"/><circle class="f" cx="48" cy="22" r="13"/><path class="h" d="M34 22a14 14 0 0 1 28 0c-7 0-12-3-14-7-2 4-7 7-14 7z"/><path class="ink" d="M43 23v3M53 23v3M44 30q4 3 8 0"/>';
const looks = {
  fine: ['くっきり', clear],
  coarse: ['粗い', blocks(['wvwhhwvw', 'vwvhhvwv', 'wvwfgwvw', 'vwvgfvwv', 'wvbcbbvw', 'vcbbcbcv'])],
  broken: ['崩れている', blocks(['wwwvxxxwwvwwbbww', 'vwwhhhhwwwvwwxxx', 'xxwwvwwwffggwwvw', 'wvwggffwwxxxwwww', 'wwwwvwwbbccbbbbw', 'bbccbbbbwwvfffxx'])],
  still: ['止まっている', `<g opacity=".4">${clear}</g><circle cx="48" cy="27" r="14"/><path class="bars" d="M44 20v14M52 20v14"/>`],
};
const word = { large: '大きい映像', small: '小さい映像', good: '太い回線', thin: '細い回線' };
const thick = { large: 14, small: 5 };
const arrow = (from, to, y, w) => `<path class="flow" d="M${from} ${y - w / 2}H${to - 8}v-3l8 ${w / 2 + 3}-8 ${w / 2 + 3}v-3H${from}z"/>`;
const text = (x, y, words, look = '') => `<text class="${look}" x="${x}" y="${y}">${words}</text>`;

// Sato and the pictures that go out. Below them, what the server asks for.
function sender(s, design) {
  const stream = (is, y) => {
    if (s.sends.includes(is)) return arrow(64, 148, y, thick[is]) + (is === 'large' ? text(102, y + 4, word[is], 'in') : text(104, y + 15, word[is]));
    return design.sizes ? `<path class="off" d="M64 ${y}h84"/>${text(104, y + 15, `${word[is]}は停止`)}` : '';
  };
  const wish = design.sizes ? 'まるごとの絵をください' : `${s.known === 'thin' ? '小さく' : '大きく'}してください`;
  const lost = s.request === 'lost';
  const missing = s.known === 'thin' && !s.sends.includes('small') && design.sizes;
  let below = '';
  if (missing) below = text(75, 86, '小さい映像が要るのに、ない', 'red');
  if (s.request) below = `<path class="ask" d="M148 74H${lost ? 96 : '30v-18'}"/>${lost ? '<path class="cross" d="M84 68l12 12m0-12l-12 12"/>' : '<path d="M30 49l5 8h-10z"/>'}${text(75, 92, wish)}${lost ? text(75, 108, '届いていない', 'red') : ''}`;
  const says = [`${s.sends.map((is) => word[is]).join('と')}を送っている。`, s.request ? `サーバーの頼み：${wish}。` : '', lost ? '届いていない。' : '', missing ? '小さい映像が要るのに、ない。' : ''].join('');
  return `<svg viewBox="0 0 150 116" role="img" aria-label="${says}"><g transform="translate(0 12) scale(.625)">${clear}</g>${stream('large', 20)}${stream('small', 40)}${below}</svg>`;
}

// The line from the server to one person, and that person's window.
function watcher(line, gets, look) {
  const stuck = line === 'thin' && gets === 'large';
  const pipe = line === 'thin' ? 9 : 22;
  const says = `${word[line]}に、${word[gets]}${stuck ? '。入りきらない' : ''}。`;
  return `<svg viewBox="0 0 160 58" role="img" aria-label="${says}"><rect class="pipe" x="15" y="${30 - pipe / 2}" width="44" height="${pipe}"/>${stuck ? '<path class="flow" d="M1 23h14v14H1z"/>' : arrow(1, 60, 30, thick[gets])}${text(35, 54, word[line])}<g transform="translate(62 2)">${looks[look][1]}</g></svg><span>${looks[look][0]}</span>`;
}

export const page = {
  subject: 'zoom', designs, model,
  stages: [
    {
      id: 'weakest', name: 'いちばん細い回線に合わせる',
      text: 'サーバーは、映像をそのまま渡します。細い回線の人がいたら、佐藤さんが小さい映像に替えます。',
      hint: '鈴木さんの映像を見ていてください。',
      why: { 'Suzuki sees a coarse picture, too': 'サーバーは、映像を小さく作り直しません。遅れと費用が増えるからです。佐藤さんの 1 つの映像を、そのまま 2 人に渡すので、田中さんの回線に合わせると、鈴木さんの分も小さくなります。' },
    },
    {
      id: 'at-once', name: '大きい映像と小さい映像を、両方送る',
      text: '佐藤さんは、同じ映像を 2 つの大きさで送ります。サーバーは、回線に合う方を 1 人ずつ選び、すぐに切り替えます。',
      hint: '切り替えた後の、田中さんの画面は？',
      why: { "Tanaka's picture is broken": '映像は、次々に届く絵でできています。ほとんどの絵は、前の絵から変わった所しか伝えません。途中から受け取った田中さんの手元には、もとになる絵がありません。' },
    },
    {
      id: 'once', name: '先に、1 枚まるごとの絵を頼む',
      text: '切り替える前に、サーバーは佐藤さんに「1 枚まるごとの絵」を頼みます。届くまでは、前の大きさのまま渡し続けます。',
      hint: '頼みが、佐藤さんに届かなかったら？',
      why: {
        "Tanaka's picture stands still": '頼みは、佐藤さんに届きませんでした。サーバーはそれを知らずに、まるごとの絵を待っています。その間も渡しているのは、細い回線に入りきらない、大きい映像です。',
        "Tanaka's picture stays coarse": '回線が戻ったので、サーバーは大きい映像の、まるごとの絵を頼みました。その頼みが届かなかったことを知らずに、待ち続けています。',
      },
    },
    {
      id: 'written', name: 'だれも見ていない映像は、止める',
      text: 'だれも見ていない映像は、5 秒たったら止めます。佐藤さんの回線を、むだに使わないためです。まるごとの絵が届かなければ、もう一度だけ頼みます。',
      hint: 'だれも見ていない映像は、本当に要らないでしょうか。',
      why: { "Tanaka's picture stands still": '小さい映像は、だれも見ていなかったので、止めてありました。細くなった回線に合うのは、その映像だけです。佐藤さんが送っていない映像は、サーバーにも渡せません。' },
    },
    {
      id: 'now', name: '小さい映像は、いつも送る',
      text: 'だれも見ていなくても、小さい映像は送り続けます。まるごとの絵は、届くまで何度でも頼みます。',
      hint: '今度は、小さい映像があります。最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'nobody has watched the small one for 5 seconds': 'だれも見ないので、小さい映像を止める',
    "Tanaka's line gets thin": '田中さんの回線が細くなる',
    "Tanaka's line gets good again": '田中さんの回線が、元に戻る',
    'the server tells Sato to change the size': 'サーバーが、大きさを変えるよう頼む',
    'Sato changes the size for everybody': '佐藤さんが、送る大きさを変える',
    'the server changes the size for Tanaka': 'サーバーが、田中さんの分を切り替える',
    'the server has nothing to change': 'サーバーは、今の大きさのままにする',
    'the server asks Sato for a full picture': 'サーバーが、まるごとの絵を頼む',
    'the server looks for the small one, but Sato does not send it': 'サーバーが探しても、小さい映像がない',
    'the full picture arrives: Tanaka gets the other size': 'まるごとの絵が届き、切り替わる',
    'the request gets lost': 'サーバーの頼みが、途中で消える',
    'nothing comes: the server asks again': 'サーバーが、もう一度頼む',
  },
  wrongs: {
    'Suzuki sees a coarse picture, too': '鈴木さんの映像まで、粗くなりました。',
    "Tanaka's picture is broken": '田中さんの映像は、崩れたままです。',
    "Tanaka's picture stands still": '田中さんの映像は、止まったままです。',
    "Tanaka's picture stays coarse": '回線は元に戻ったのに、田中さんの映像は粗いままです。',
  },
  fine: (s) => (s.line === 'thin'
    ? '田中さんの映像は粗いですが、動いています。鈴木さんの映像は、くっきりしたままです。'
    : '鈴木さんも田中さんも、くっきりした映像を見ています。'),
  promise: 'どの順番でも、鈴木さんの映像は、くっきりしたままです。田中さんの映像は、崩れることも、止まったままになることもなく、回線が戻ればくっきりします。',
  cards(s, design) {
    const { moves, wrong, sees } = model(design);
    const rest = moves(s).every((m) => m.failure || m.outside);
    const { Suzuki, Tanaka } = sees(s);
    const tone = (name) => (!rest ? undefined : wrong(s)?.startsWith(name) ? 'bad' : 'good');
    return [{ title: '会議のようす', rows: [
      ['佐藤さん（話す人）', sender(s, design)],
      ['', '中継するサーバー'],
      ['鈴木さん', watcher('good', s.sends[0], Suzuki), tone('Suzuki')],
      ['田中さん', watcher(s.line, s.gets, Tanaka), tone('Tanaka')],
    ] }];
  },
};
