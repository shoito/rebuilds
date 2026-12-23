// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model, seen, words } from './model.js';

const word = { x: '牛乳', y: '卵', A1: 'パン', B1: '米' };
const say = (list) => list.map((w) => word[w]).join(' ');

// The same story, once for each of them.
const either = (why) => ({ 'what A wrote is gone': why('A', 'B'), 'what B wrote is gone': why('B', 'A') });
const noPlace = either((mine) => `${mine} が打った 2 行目は、先に 1 行目とつながって、もうありませんでした。空の行に打った文字は、「どの文字の次か」を書けません。だから、入れる場所が分かりませんでした。`);

export const page = {
  subject: 'notion', designs, model,
  stages: [
    {
      id: 'whole', name: '行ごとに、まるごと保存する',
      text: '行を変えるたびに、その行をまるごと送ります。サーバーには、後に届いた方が残ります。',
      hint: '届く前に、2 人とも打たせてください。',
      why: either((mine, other) => `${other} は、${mine} の文字が見えないうちに打ちました。だから、後に届いた ${other} の行には、${mine} の文字が入っていません。サーバーは、その行でまるごと置き換えました。`),
    },
    {
      id: 'letters', name: '打った文字だけを送る',
      text: '「どの文字の次に、何を打ったか」だけを送るので、どちらも残ります。行頭で Backspace を押すと、その行の文字を上の行に打ち直して、元の行を消します。',
      hint: '2 人が、同じ行の行頭で Backspace を押したら、どうなるでしょう。',
      why: {
        'words are there twice': '2 人とも、同じ文字を上の行に打ち直しました。打ち直した文字は、新しく打った文字と見分けがつきません。だから、サーバーは両方を残しました。',
        'a line is gone': '1 人が、3 行目の文字を 2 行目に打ち直しました。もう 1 人は、それを知らずに、空の 2 行目を 1 行目につなげました。2 行目が消えたので、打ち直した文字も消えました。',
        ...either((mine, other) => `行をつなげた ${other} には、2 行目は空に見えていました。だから、何も打ち直さずに、2 行目を消しました。${mine} がそこに打った文字も、残りませんでした。`),
      },
    },
    {
      id: 'moved', name: '打ち直さずに、文字をそのまま移す',
      text: '行頭の Backspace は、元の文字をそのまま上の行へ移します。もう移っていれば、何もしません。',
      hint: 'つなげる先の行も、同じころに消えるかもしれません。',
      why: {
        'a line is gone': 'つなげる先の 2 行目は、先に 1 行目とつながって、もうありませんでした。それを確かめずに、ない行へ文字を移しました。',
        ...noPlace,
      },
    },
    {
      id: 'above', name: '見ていた行がなければ、つなげない',
      text: 'つなげる先の行が、今もすぐ上にあるかを確かめます。なければ、つなげずに、押した人に知らせます。',
      hint: '空の行に打つと、「どの文字の次か」を書けません。',
      why: noPlace,
    },
    {
      id: 'first', name: 'どの行も、見えない 1 文字で始める',
      text: '空の行にも、だれにも見えない文字が 1 つあります。何を打っても、その文字の次に入ります。行をつなげると、その文字も一緒に移ります。',
      hint: 'まだ文字が消える順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A writes in line 2': 'A が、2 行目に「パン」と打つ',
    'B writes in line 2': 'B が、2 行目に「米」と打つ',
    'A joins line 2 to line 1': 'A が、2 行目の行頭で Backspace',
    'B joins line 2 to line 1': 'B が、2 行目の行頭で Backspace',
    'A joins line 3 to line 2': 'A が、3 行目の行頭で Backspace',
    'B joins line 3 to line 2': 'B が、3 行目の行頭で Backspace',
    'the change of A arrives': 'A の変更が、サーバーに届く',
    'the change of B arrives': 'B の変更が、サーバーに届く',
  },
  wrongs: {
    'what A wrote is gone': 'A が打った「パン」が、だれの画面にもありません。',
    'what B wrote is gone': 'B が打った「米」が、だれの画面にもありません。',
    'a line is gone': 'A も B も消していない「卵」が、なくなりました。',
    'words are there twice': '1 つしか書いていない「卵」が、2 つに増えました。',
  },
  fine({ told, wrote, did }) {
    const who = ['A', 'B'].find((w) => told[w]);
    if (who) return `${who} の Backspace は取り消して、${who} に知らせました。文字はすべて残っています。`;
    if (wrote.length > 1) return '2 人が打った文字は、どちらも残りました。';
    if (!wrote.length) return '行がつながり、文字は 1 つずつ残りました。';
    return did.A && did.B ? '打った文字も、前からあった文字も、すべて残りました。' : '打った文字が、2 人の画面に出ました。';
  },
  promise: 'どの順番でも、2 人が打った文字と、前からあった文字が、1 つずつ残ります。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = (s.did.A || s.did.B) && moves(s).every((m) => m.failure || m.outside);
    const bad = over && wrong(s);
    const screens = ['A', 'B'].map((who) => [`${who} の画面`, seen(s, who, design)]);
    const line = (i) => ({ title: `${i + 1} 行目`, rows: screens.map(([who, page]) => {
      const text = page[i] && say(words(page[i]));
      // What went wrong was last seen in line 2, in every failure of this model.
      return [who, text || (page[i] ? '空の行' : '—'), bad ? (i === 1 ? 'bad' : undefined) : over && text ? 'good' : undefined];
    }) });
    const way = (who) => {
      const [change] = s.sent[who];
      if (!change) return 'なし';
      if (!change.word) return '行をつなげる';
      return `「${say(design.letters ? [change.word] : [...change.saw, change.word])}」`;
    };
    return [line(0), line(1), line(2), { title: '送る途中', rows: [['A から', way('A')], ['B から', way('B')]] }];
  },
};
