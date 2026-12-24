// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// Whose edits are in a file. In the model every save is a letter.
const edits = (text) => (text.length > 1 ? '両方の編集' : { '': '元のまま', a: 'A の編集', b: 'B の編集' }[text]);
const spaced = (text) => edits(text).replace(/^(?=[AB])/, ' ');

// The same story, once for each PC that lost an edit.
const either = (why) => ({ 'a save on A is gone': why('A', 'B'), 'a save on B is gone': why('B', 'A') });

export const page = {
  subject: 'dropbox', designs, model,
  stages: [
    {
      id: 'last', name: 'あとの編集で、上書きする',
      text: '編集を保存すると、PC がサーバーに送ります。サーバーは、あとから届いたほうで上書きします。',
      hint: '2 台とも編集してから、順に送ります。',
      why: either((mine, other) => `PC ${other} は、${mine} の編集を受け取る前の中身を編集し、そのまま送りました。サーバーは、先に届いていた ${mine} の編集を、それで上書きしました。PC ${mine} も、それを受け取って上書きしました。`),
    },
    {
      id: 'version', name: '古い中身への編集は、断る',
      text: 'PC は、どの中身を編集したのかも送ります。サーバーにもっと新しい中身があれば、断って、そちらを渡します。',
      hint: 'サーバーの中身は、もう上書きされません。断られた PC の中身は、どうなるでしょう。',
      why: either((mine, other) => `サーバーにある ${other} の編集は、守られました。でも、断られた PC ${mine} は、渡された中身で自分のファイルを上書きしました。${mine} の編集は、そこにしかありませんでした。`),
    },
    {
      id: 'written', name: '断られた編集は、別の名前で残す',
      text: '断られた編集は、別の名前のコピーにして残します。新しい中身を受け取ったら、手元に編集がないことを確かめてから、置き換えます。',
      hint: '確かめてから、置き換えるまでの間に、何が起こりうるでしょう。',
      why: either((mine) => `PC ${mine} は、手元に編集がないことを確かめました。${mine} で保存したのは、その後です。PC ${mine} は確かめた時の答えのまま、新しい中身で上書きしました。`),
    },
    {
      id: 'aside', name: '元のファイルをどけてから、確かめる',
      text: '置き換える時は、先に元のファイルをどけます。そこに編集があれば、元に戻します。ここからは、東京のサーバーが止まり、大阪の控えに切り替わることも考えます。',
      hint: '大阪の控えには、いちばん新しい変化が、まだ届いていないかもしれません。',
      why: either((mine) => `大阪の控えには、${mine} の編集がまだ届いていませんでした。でも PC ${mine} は、もう送ったと思っています。サーバーと違うのは、だれかが変えたからだと考えて、自分のファイルを合わせました。`),
    },
    {
      id: 'now', name: '切り替わったら、何が消えたか聞く',
      text: 'サーバーが切り替わったら、PC は、送った編集が残っているかを聞きます。なければ、まだ送っていない編集として、送り直します。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'A saves': 'A で編集して、保存する',
    'B saves': 'B で編集して、保存する',
    'A sends': 'A が、編集を送る',
    'B sends': 'B が、編集を送る',
    'A receives': 'A が、サーバーの変化を受け取る',
    'B receives': 'B が、サーバーの変化を受け取る',
    'A looks': 'A が、手元に編集がないか確かめる',
    'B looks': 'B が、手元に編集がないか確かめる',
    'A replaces': 'A が、ファイルを置き換える',
    'B replaces': 'B が、ファイルを置き換える',
    'the region is lost': '東京が止まり、大阪に切り替わる',
    'A asks what was lost': 'A が、消えた編集がないか聞く',
    'B asks what was lost': 'B が、消えた編集がないか聞く',
  },
  wrongs: {
    'a save on A is gone': 'A で保存した編集が、どこにも残っていません。',
    'a save on B is gone': 'B で保存した編集が、どこにも残っていません。',
  },
  fine({ A, B, service: { file, copies } }) {
    if (copies.length) return `${file ? `ファイルには${spaced(file)}` : 'ファイルは元のままで'}、別名のコピーには${spaced(copies[0])}が残りました。`;
    return A.saved && B.saved ? 'A と B の編集が、1 つのファイルに入りました。' : `${edits(file)}が、2 台にそろいました。`;
  },
  promise: 'どの順番でも、保存した編集はすべて残り、2 台のファイルも最後は同じになります。ぶつかったら、片方はファイルに、もう片方は別名のコピーに入ります。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const quiet = (s.A.saved || s.B.saved) && moves(s).every((m) => m.failure || m.outside);
    const gone = quiet ? wrong(s) : null;
    const settled = quiet && !gone ? 'good' : undefined;
    const pc = (who) => {
      const me = s[who];
      // What the PC believes. It does not know yet that another region has taken over.
      const unsent = me.disk !== me.was || (me.epoch === s.service.epoch && me.copies.some((c) => !s.service.copies.includes(c)));
      const sync = me.looked ? '編集なし' : me.get ? '受け取った' : unsent ? '未送信' : '済み';
      return { title: `PC ${who}`, rows: [['ファイル', edits(me.disk), gone?.includes(` ${who} `) ? 'bad' : settled], ['同期', sync]] };
    };
    return [
      pc('A'),
      pc('B'),
      { title: 'サーバー', rows: [
        ['ファイル', edits(s.service.file), gone ? 'bad' : settled],
        ['別名のコピー', !design.copy ? '—' : s.service.copies.length ? edits(s.service.copies[0]) : 'なし', s.service.copies.length ? settled : undefined],
      ] },
    ];
  },
};
