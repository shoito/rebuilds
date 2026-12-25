// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model, opens } from './model.js';

const device = { phone: 'スマートフォン', reader: '電子ペーパー' };
const chapter = (n) => `第 ${n} 章`;

export const page = {
  subject: 'kindle', designs, model,
  stages: [
    {
      id: 'page', name: 'ページの番号を覚える',
      text: '読んだページの番号を送り、最後に届いた番号を続きにします。電子ペーパーは文字が大きいので、ページ数は 2 倍です。',
      hint: 'スマートフォンで読んでから、電子ペーパーをつなぐと？',
      why: { 'it opens somewhere else': 'ページの番号は、文字の大きさが同じときだけ、同じ所を指します。もう 1 台では、同じ番号が別の章でした。' },
    },
    {
      id: 'arrival', name: '本文の文字で覚える',
      text: '画面のいちばん上にあるのが、本文のどの文字かを送ります。文字を大きくしても、その文字は変わりません。最後に届いた所を、続きにします。',
      hint: '電子ペーパーは、読んでいる間はつながっていません。',
      why: { 'it opens somewhere else': '電子ペーパーの記録は、先に読んだのに、あとから届きました。届いた順で決めたので、前に読んだ所へ戻りました。' },
    },
    {
      id: 'furthest', name: 'いちばん先まで読んだ所を続きにする',
      text: '届いた順では決めません。いちばん先まで読んだ所を、続きにします。',
      hint: '前の章を読み返すと、どうなるでしょう。',
      why: { 'it opens somewhere else': '最後に読んでいたのは、読み返していた第 1 章です。いちばん先まで読んだ所が、いま読みたい所とは限りません。' },
    },
    {
      id: 'elapsed', name: '読んだ順で決める',
      text: '「何分前に読んだか」も送ります。端末を起動してからの時間で数えるので、再起動すると分からなくなります。そのときだけ、端末の時計を使います。電子ペーパーの時計は、3 日進んでいます。',
      hint: '電子ペーパーで読んでから、つながるまでの間に、何が起こりうるでしょう。',
      why: { 'it opens somewhere else': '再起動したので、何分前に読んだかが分かりません。端末の時計は進んでいたので、「いま読んだ」ことになりました。そのため、あとに読んだスマートフォンの記録が、古いほうとして扱われました。' },
    },
    {
      id: 'ask', name: '分からないときは聞く',
      text: '端末の時計は使いません。サーバーの時刻が分かっているうちは、読んだ時刻を書いておきます。分からなければ、「どちらから続けますか」と聞きます。',
      hint: '電子ペーパーを、読む前と読んだ後の 2 回、再起動させてください。',
      why: {},
    },
  ],
  moves: {
    'the phone reads on': 'スマートフォンで先を読む',
    'the phone goes back': 'スマートフォンで第 1 章へ戻る',
    'the e-reader reads on': '電子ペーパーで先を読む',
    'the e-reader restarts': '電子ペーパーが再起動する',
    'the e-reader connects': '電子ペーパーがつながる',
  },
  wrongs: { 'it opens somewhere else': '最後に読んだ所とは、別の所が開きます。' },
  fine(s) {
    const places = opens(s, 'phone', designs.at(-1));
    return places.length > 1 ? `${places.map(chapter).join('と')}の、どちらから続けるかを聞かれます。` : `どちらの端末でも、最後に読んだ${chapter(places[0])}が開きます。`;
  },
  promise: 'どの順番でも、最後に読んだ所が開くか、選べます。聞くのは、どちらを後に読んだか分からないときだけです。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = s.t > 0 && moves(s).every((m) => m.failure || m.outside);
    const good = over && !wrong(s) ? 'good' : undefined;
    const row = (d) => {
      const places = opens(s, d, design);
      return [device[d], places.length > 1 ? '選ぶ' : chapter(places[0]), over && !places.includes(s.last.place) ? 'bad' : good];
    };
    const [first] = s.server;
    const unknown = opens(s, 'phone', design).length > 1;
    return [
      { title: 'あなた', rows: [['最後に読んだ所', chapter(s.last.place)], ['読んだ端末', device[s.last.by]]] },
      { title: 'サーバー', rows: [['続き', unknown ? '2 つある' : design.page && first.page ? `${first.page} ページ` : chapter(first.place)], ['読んだ端末', unknown ? '両方' : device[first.by]]] },
      { title: '次に開くと', rows: [row('phone'), row('reader')] },
    ];
  },
};
