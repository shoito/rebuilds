// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { by, designs, model, shown } from './model.js';

const word = { white: '白', red: '赤', blue: '青', left: '左', right: '右' };
const paint = { white: '#fff', red: '#d6392f', blue: '#2f6fd0' };
// The shape as a small picture, and the same in words.
const draw = ({ color, place }) => `<svg width="36" height="14" viewBox="0 0 36 14" aria-hidden="true" style="vertical-align:-2px"><rect width="36" height="14" rx="2" fill="#dfe5ec"/><rect x="${place === 'left' ? 2 : 24}" y="2" width="10" height="10" fill="${paint[color]}" stroke="#566170"/></svg> ${word[color]}・${word[place]}`;

export const page = {
  subject: 'figma', designs, model,
  stages: [
    {
      id: 'whole', name: '図形を、まるごと保存する',
      text: '変えた人は、見えている図形を、色も場所もまとめて送ります。サーバーは、届いた内容に置き換え、2 人に伝えます。',
      hint: 'A が赤にした後、それが届く前に、B に動かさせてください。',
      why: { 'a saved change is gone': '後から届いた人は、もう 1 人の変更を、まだ見ていませんでした。見えていた図形をそのまま送ったので、もう 1 人が変えた所まで、元に戻りました。' },
    },
    {
      id: 'arrival', name: '変えた所だけを送る',
      text: '色を変えたら色だけ、動かしたら場所だけを送ります。画面には、届いた変更を、届いたときに描きます。',
      hint: '今度は、届く前に、2 人に色を変えさせてください。',
      why: { 'the screens differ': 'どちらの画面にも、最後に描いた色が残ります。A が最後に描いたのは B の青、B が最後に描いたのは A の赤でした。' },
    },
    {
      id: 'order', name: 'サーバーに後から届いたほうを、勝ちにする',
      text: 'どの画面も、サーバーに届いた順に描きます。届く前の自分の変更は、その上に描いておきます。ここからは、サーバーも落ちます。',
      hint: 'サーバーは、届いたらすぐ「保存した」と答えます。記録に書くのは、その後です。',
      why: { 'a saved change is gone': '「保存した」と答えた時、その変更は、まだ記録にありませんでした。次のサーバーは、記録にある所から始めます。本人は、保存できたと思っているので、送り直しません。' },
    },
    {
      id: 'record', name: '記録に書いてから、答える',
      text: '記録に書いてから、2 人に伝えます。つなぎ直した人には、本人の変更をどこまで記録したかを答えます。ここからは、A の通信も切れます。',
      hint: 'A の変更が届いてから、答えが A に返るまでの間に、何が起こりうるでしょう。',
      why: { 'the screens differ': 'つなぎ直した A に、サーバーは「その変更は記録した」とだけ答えました。A は、手元に残していた変更を片づけました。でも、中身は届いていないので、A の画面からだけ消えました。' },
    },
    {
      id: 'content', name: 'つなぎ直した人に、中身も送る',
      text: '離れていた間の変更を、本人の分も、中身を付けて送ります。本人は、それを描いてから、手元の分を片づけます。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A paints it red': 'A が、図形を赤にする',
    'B paints it blue': 'B が、図形を青にする',
    'B moves it': 'B が、図形を右へ動かす',
    "A's change arrives": 'A の変更が、サーバーに届く',
    "B's change arrives": 'B の変更が、サーバーに届く',
    'the server writes the record': 'サーバーが、記録に書く',
    'the server dies': 'サーバーが落ちる',
    'both connect to the next server': '2 人が、次のサーバーにつなぐ',
    "A's connection drops": 'A の通信が切れる',
    'A connects again': 'A が、つなぎ直す',
  },
  wrongs: {
    'a saved change is gone': '保存できたはずの変更が、消えました。',
    'the screens differ': 'A と B は、違う色の図形を見たままです。',
  },
  fine(s) {
    const colors = s.file.filter((c) => c !== 'right');
    if (colors.length > 1) return `後から届いた ${by(colors.at(-1))} の色が勝ち、2 人の画面がそろいました。`;
    if (s.file.length > 1) return 'A の色も、B の移動も、2 人の画面に残りました。';
    return `${by(s.file[0])} の変更が、2 人の画面にそろいました。`;
  },
  promise: 'どの順番でも、2 人の画面は同じになります。同じ所を変えたときは、サーバーに後から届いたほうが勝ち、違う所なら両方が残ります。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = Object.keys(s.says).length && moves(s).every((m) => m.failure || m.outside);
    const trouble = over ? wrong(s) : null;
    const good = over && !trouble ? 'good' : undefined;
    const end = shown(s, 'server');
    const person = (who) => {
      const lost = trouble === 'a saved change is gone' && ['color', 'place'].some((k) => end[k] !== s.promised[k] && by(s.promised[k]) === who);
      const apart = trouble === 'the screens differ' && draw(shown(s, who, design)) !== draw(end);
      const made = Object.keys(s.says).some((c) => by(c) === who);
      return { title: `${who} の画面`, rows: [
        ['図形', draw(shown(s, who, design)), lost || apart ? 'bad' : good],
        ['表示', !s[who].on ? 'オフライン' : s[who].mine.length ? '送信中' : made ? '保存済み' : '—', lost ? 'bad' : undefined],
      ] };
    };
    return [
      person('A'),
      { title: 'サーバー', rows: [
        ['図形', s.alive ? draw(end) : '落ちた', good],
        ['記録', design.dies ? draw(shown(s, 'record')) : '—'],
      ] },
      person('B'),
    ];
  },
};
