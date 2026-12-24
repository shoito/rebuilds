// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const pc = { old: '更新の前', off: '電源オフ', new: '試し中', well: '元気', frozen: '固まった', back: '元に戻った', kept: '元のまま' };
const disk = { old: 'ない', off: 'ある', new: '読み込んだ', well: '読み込んだ', frozen: '読み込んだ', back: '捨てた', kept: '捨てた' };

export const page = {
  subject: 'crowdstrike', designs, model,
  stages: [
    {
      id: 'once', name: '全部の PC に、一度に配る',
      text: '試験を通った更新を、会社の PC 全部に一度に配ります。早く届くほど、早く守れるからです。',
      hint: '会社には、試験に使わなかった種類の PC もあります。A が固まったら？',
      why: { 'the others freeze, too': '合わない PC があるかどうかは、配ってみるまで分かりません。一度に配ると、分かった時には、もう会社中に届いています。' },
    },
    {
      id: 'quiet', name: 'まず 2 台に配って、様子を見る',
      text: '先に A と B だけに配ります。しばらく待って、誤りの報告が来なければ、残りの PC にも配ります。',
      hint: '固まった A から、誤りの報告は来るでしょうか。',
      why: { 'the others freeze, too': '固まった PC は、誤りを報告できません。配る側に見えるのは「誤り 0 件」だけで、順調な時と同じです。だから、残りの PC にも配りました。' },
    },
    {
      id: 'well', name: '「元気です」がそろったら進む',
      text: '10 分動いた PC は「元気です」と知らせます。2 台からそろったら、残りにも配ります。来なければ更新を止め、動いている PC は元に戻します。',
      hint: 'これで、残りの PC には広がりません。固まった A は、どうなるでしょう。',
      why: { 'a PC stays frozen': '更新は止まり、残りの PC は無事です。けれど、固まった PC には「元に戻れ」という命令が届きません。電源を入れ直しても、同じ更新をまた読み込んで固まります。' },
    },
    {
      id: 'note', name: '読み込む前に、印を書く',
      text: 'PC は、更新を読み込む前に「これから試す」とディスクに書きます。固まっても、起動し直した時に印を見つけ、自分で元に戻ります。',
      hint: 'B の電源が切れている間に、更新が止まったら？',
      why: { 'a PC loads the stopped update': '電源が切れている間に、更新が止まりました。PC は、それを知りません。受け取った更新が手元に残っていたので、電源が入ると、そのまま読み込みました。' },
    },
    {
      id: 'ask', name: '読み込む直前に、聞く',
      text: 'PC は、読み込む直前に毎回「今から読み込んでよいか」と配る側に聞きます。更新が止まっていれば、手元の分を捨てます。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'the others load it': '残りの PC が、更新を読み込む',
    'no error came, so the others get it': '誤りの報告がないので、残りにも配る',
    'all are well, so the others get it': '2 台とも元気なので、残りにも配る',
    'the update is stopped': '配る側が、更新を止める',
    ...Object.fromEntries(['A', 'B'].flatMap((id) => [
      [`${id} loads it`, `${id} が、更新を読み込む`],
      [`${id} says: I am well`, `${id} が「元気です」と知らせる`],
      [`${id} freezes`, `${id} が固まる`],
      [`${id} starts again`, `${id} が起動し直し、自分で元に戻る`],
      [`${id} is switched off`, `${id} の電源を、更新の途中で切る`],
      [`${id} is switched on`, `${id} の電源を入れる`],
    ])),
  },
  wrongs: {
    'the others freeze, too': '会社中で PC が次々に固まり、仕事が止まります。',
    'a PC stays frozen': '固まった PC は、だれかが直しに行くまで使えません。',
    'a PC loads the stopped update': '後から電源を入れた PC が、止めたはずの更新を読み込みました。',
  },
  fine({ at, others }) {
    if (others) return 'どの PC も、新しい更新で動いています。';
    return `固まった PC は、自分で元に戻りました。残りの PC には、配っていません。${at.includes('kept') ? '後から電源を入れた PC も、聞いてから更新を捨てました。' : ''}`;
  },
  promise: 'どの順番でも、A か B が固まれば、残りの PC には届きません。固まった PC は起動し直すと元に戻り、電源を切っていた PC が、止めた更新を後から試すこともありません。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const { at, others, hurt, stopped, late } = s;
    const right = moves(s).every((m) => m.failure || m.outside) && !wrong(s);
    const each = (cell) => at.map((is, i) => [['A', 'B'][i], ...cell(is)]);

    // Red for the PC that is hurt: it stays frozen (with the note it will start again), or it runs the stopped update.
    const bad = (is) => (is === 'frozen' && !design.note) || (is === 'new' && late);
    const settled = (is) => is === 'back' || is === 'kept' || (is === 'old' && stopped);
    const state = (is) => {
      if (is === 'old' && stopped) return pc.kept;
      return !design.well && (is === 'new' || is === 'well') ? '動いている' : pc[is];    // nobody waits for "I am well"
    };
    const rest = !others ? [stopped ? pc.kept : pc.old, stopped ? 'good' : undefined] : hurt ? ['次々に固まる', 'bad'] : ['動いている', right ? 'good' : undefined];
    return [
      { title: 'PC の様子', rows: each((is) => [state(is), bad(is) ? 'bad' : right || settled(is) ? 'good' : undefined]) },
      ...(design.note ? [{ title: '手元の更新', rows: each((is) => [disk[is], is === 'new' && late ? 'bad' : undefined]) }] : []),
      { title: '残りの PC', rows: [['', ...rest]] },
      ...(design.well ? [{ title: '配る側', rows: [
        ['元気の知らせ', stopped ? '—' : `2 台中 ${at.filter((is) => is === 'well').length} 台`],
        ['更新', stopped ? '止めた' : '配っている'],
      ] }] : design.rings ? [{ title: '配る側', rows: [['誤りの報告', '0 件']] }] : []),
    ];
  },
};
