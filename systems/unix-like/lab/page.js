// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const early = '印が先に消えたので、パソコンは「もう終わった」と思い、控えからやり直しません。';

export const page = {
  subject: 'unix-like', designs, model,
  stages: [
    {
      id: 'place', name: 'その場所に、そのまま書く',
      text: 'ファイルを 1 つ足します。中身、目次、表紙を、その場所に書きます。ディスクに届く順番は、ばらばらです。',
      hint: '全部届く前に、電源を切ります。',
      why: {
        'the file has a strange text': '目次は届きましたが、中身は届く前に消えました。目次が指す場所には、前にあった別の中身が残っています。',
        'the list and the front page do not fit': '目次と表紙の、片方だけが届きました。後から見ても、どちらが正しいのか分かりません。',
      },
    },
    {
      id: 'note', name: '先に控えを書いて、印を付ける',
      text: '書き換える前に、これからの変更の控えを書き、印を付けます。電源を入れたとき、印があれば、控えからやり直します。',
      hint: '届く順番は、ばらばらです。印だけが先に届いたら、どうなるでしょう。',
      why: {
        'the list is junk': '印は届きましたが、控えは届いていませんでした。印を信じて、控えのない場所から目次と表紙を写しました。',
        'the file has a strange text': '印と控えは届きましたが、中身は届いていませんでした。控えからやり直すと、目次だけが新しくなります。',
        'the saved file is gone': early,
        'the list and the front page do not fit': early,
      },
    },
    {
      id: 'wait', name: '控えが届いてから、印を付ける',
      text: '中身と控えが届くのを待ってから、印を付けます。印があれば、控えは必ずそろっています。',
      hint: '次は後片付けです。印だけが先に消えたら、どうなるでしょう。',
      why: { 'the saved file is gone': early, 'the list and the front page do not fit': early },
    },
    {
      id: 'erase', name: '目次と表紙が届いてから、印を消す',
      text: 'やり直さなくてよくなってから、印を消します。ここからは、表紙が半分だけ届くことも考えます。',
      hint: '電源を入れたパソコンは、最初に表紙を読みます。',
      why: { 'the machine does not start': '表紙は、半分だけ新しくなりました。書き直すための控えはそろっています。でも、控えを見る前に、表紙が読めなくて止まりました。' },
    },
    {
      id: 'first', name: '電源を入れたら、先に控えを見る',
      text: '印があれば、表紙を読む前に、控えからやり直します。表紙が半分だけでも、控えから書き直せます。',
      hint: 'まだ壊せる順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'everything is written': '中身、目次、表紙を書く',
    'the text and the note are written': '中身と控えを書く',
    'the mark is written': '印を付ける',
    'the answer: saved': '全部届いたので「保存した」と答える',
    'the list and the front page are written, the mark is erased': '目次と表紙を書き、印を消す',
    'the list and the front page are written': '目次と表紙を書く',
    'the mark is erased': '印を消す',
    'the rest arrives': '残りも全部、ディスクに届く',
    'arrives: body': '中身が届く',
    'arrives: note': '控えが届く',
    'arrives: mark': '印が届く',
    'arrives: list': '目次が届く',
    'arrives: front': '表紙が届く',
    'arrives: half': '表紙が、半分だけ届く',
    'arrives: other half': '表紙の、残りの半分が届く',
    'arrives: no mark': 'ディスクから、印が消える',
    'the power goes': '電源が切れる',
    'the machine starts': 'もう一度、電源を入れる',
  },
  wrongs: {
    'the file has a strange text': '目次には載っているのに、中身がでたらめです。',
    'the list is junk': '目次がでたらめになり、前からあったファイルも開けません。',
    'the list and the front page do not fit': '目次と表紙が食い違い、どこが空いているのか分かりません。',
    'the saved file is gone': '「保存した」と答えたファイルが、ありません。',
    'the machine does not start': '「保存した」と答えたのに、もう起動しません。',
  },
  fine: (s) => (s.list === 'new' ? '新しいファイルは、中身も、目次も、表紙もそろっています。' : '新しいファイルはありませんが、前のままで使えます。まだ「保存した」とは答えていません。'),
  promise: 'どこで電源が切れても、また起動し、「保存した」と答えたファイルは残ります。答える前なら、全部あるか、全部ないかのどちらかです。',
  cards(s, design) {
    const over = s.on && !s.next && !s.way.length;           // nothing more will happen
    const wrong = over ? model(design).wrong(s) : null;
    const settled = over && !wrong && s.list === 'new' ? 'good' : undefined;
    const apart = wrong === 'the list and the front page do not fit' || wrong === 'the list is junk';
    const names = { body: '中身', note: '控え', mark: '印', list: '目次', front: '表紙', half: '表紙', 'other half': '表紙', 'no mark': '印を消す' };
    const there = (x) => (design.note ? (x ? 'ある' : 'なし') : '—');
    return [
      { title: 'パソコン', rows: [
        ['今', s.front === 'broken' ? '起動しない' : s.on ? '動いている' : '止まっている', s.front === 'broken' ? 'bad' : undefined],
        ['答え', s.saved ? '保存した' : 'まだ', s.saved && wrong ? 'bad' : undefined],
      ] },
      { title: 'ディスク', rows: [
        ['中身', wrong === 'the file has a strange text' ? 'でたらめ' : s.body ? 'ある' : 'なし', wrong === 'the file has a strange text' ? 'bad' : settled],
        ['目次', { old: '前のまま', new: '新しい', junk: 'でたらめ' }[s.list], apart || wrong === 'the saved file is gone' ? 'bad' : settled],
        ['表紙', { old: '前のまま', half: '半分だけ新しい', new: '新しい', junk: 'でたらめ', broken: '読めない' }[s.front], apart || s.front === 'broken' ? 'bad' : settled],
        ['届く途中', [...new Set(s.way.map((x) => names[x]))].join('・') || 'なし'],
      ] },
      { title: 'やり直し用', rows: [
        ['控え', there(s.note)],
        ['印', there(s.mark)],
      ] },
    ];
  },
};
