// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const before = '前の中身';
const after = '新しい中身';

export const page = {
  subject: 'github', designs, model,
  stages: [
    {
      id: 'one', name: '1 台に届いたら「成功」',
      text: 'push が A に届いたら「成功」と返します。B と C は、後から A の中身をコピーし、A が壊れたら代わりになります。',
      hint: '「成功」と返した後、B と C がコピーする前に、A を壊してください。',
      why: { 'the push is gone': '新しい中身を持っていたのは、A だけでした。B と C がコピーするより前に、「成功」と返していたからです。' },
    },
    {
      id: 'two', name: '2 台に届いたら「成功」',
      text: '受付は push を 3 台へ送り、2 台に届いたら「成功」と返します。読むときは、どのサーバーが答えてもかまいません。',
      hint: '「成功」と返した時、C にはまだ届いていないかもしれません。',
      why: { 'the branch goes back': 'C は、自分が遅れていると知りません。だから、持っている前の中身をそのまま返しました。' },
    },
    {
      id: 'ledger', name: '正しい中身を台帳に書いておく',
      text: '送る前に台帳へ「途中」と書き、「成功」と返す時に「済み」にします。台帳と同じ中身のサーバーだけが答えます。「途中」の間は、次の push を断ります。',
      hint: '「途中」を「済み」にできるのは、受付だけです。',
      why: { 'nobody can push': '受付が止まったので、台帳は「途中」のままです。代わりに決める仕組みがありません。' },
    },
    {
      id: 'tidy', name: '止まった push を片付ける',
      text: '「途中」のまま 30 秒たったら、後片付けのジョブが 3 台を調べます。新しい中身が 2 台以上なら「済み」、そうでなければ「取り消し」と、台帳に書きます。',
      hint: 'ジョブには、受付が止まったのか、遅いだけなのかが分かりません。',
      why: { 'nobody can read': 'ジョブが調べた時は、新しい中身のサーバーがまだ 2 台そろっていなかったので、「取り消し」にしました。ところが、受付は遅れていただけで、残りは後から届きました。台帳と同じ中身のサーバーは、もう 1 台もありません。' },
    },
    {
      id: 'stop', name: '調べる前に push を止める',
      text: '後片付けのジョブは、調べる前に、3 台への push を止めます。後から届いた分は、サーバーが断ります。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'it reaches A': 'push が A に届く',
    'it reaches B': 'push が B に届く',
    'it reaches C': 'push が C に届く',
    'B and C copy A': 'B と C が A の中身をコピーする',
    'success is answered': '受付が「成功」と返す',
    'someone reads from C': 'だれかが C から読む',
    'the clean-up gives up': '30 秒後の後片付けで「取り消し」と書く',
    'the clean-up keeps it': '30 秒後の後片付けで「済み」と書く',
    'the front end stops': '受付が途中で止まる',
    'A is lost': 'A が壊れる',
  },
  wrongs: {
    'the push is gone': '「成功」と返した push が、どこにも残っていません。',
    'the branch goes back': '「成功」の後なのに、push の前の中身が見えました。',
    'nobody can push': '次に push する人が、何度送っても断られます。',
    'nobody can read': 'サーバーは動いているのに、だれも読めなくなりました。',
  },
  fine(s) {
    if (s.read) return `C は台帳と中身が違うので答えず、${s.alive[0]} が新しい中身を返しました。`;
    if (s.told) return s.alive === 'ABC' ? '新しい中身が、3 台にそろいました。' : 'A が壊れても、push は B と C に残りました。';
    if (s.ledger === 'done') return '2 台に届いていたので、push は残りました。エラーを見た人が再送しても、同じ中身になるだけです。';
    return 'push した人には、エラーと伝わりました。前の中身が読めて、もう一度 push できます。';
  },
  promise: 'サーバーが 1 台壊れても、「成功」と返した push は残り、読む人には新しい中身が見えます。途中で止まった push は片付き、次の push に進めます。',
  cards(s, design) {
    const servers = [...s.alive];
    const content = (x) => (s.has.includes(x) ? after : before);
    const right = s.ledger === 'done' ? after : before;                                 // what the ledger says
    const settled = s.ledger !== 'open' || !(s.sender || design.tidy);                  // nobody will write in the ledger any more
    const agree = servers.some((x) => content(x) === right);
    const gone = s.told && !s.has;
    // What a reader gets from the servers now.
    const view = s.read ? { old: before, new: after }[s.read]
      : design.ledger ? (agree ? right : settled ? '読めない' : '少し待つ')
        : design.two && new Set(servers.map(content)).size > 1 ? 'まちまち' : content(servers[0]);
    const lost = gone || s.read === 'old' || view === '読めない';
    return [
      { title: '見えるもの', rows: [
        ['push した人', s.told ? '「成功」' : s.ledger !== 'open' || !s.sender || !(s.way || s.has) ? 'エラー' : '返事を待つ', gone ? 'bad' : s.told ? 'good' : undefined],
        ['読む人', view, lost ? 'bad' : s.told && view === after ? 'good' : undefined],
      ] },
      { title: 'サーバー', rows: [
        ...['A', 'B', 'C'].map((x) => [x, servers.includes(x) ? content(x) : '壊れた', servers.includes(x) && gone ? 'bad' : undefined]),
        ['届く途中', s.way ? `${[...s.way].join('・')} へ` : 'なし'],
      ] },
      { title: '台帳', rows: [
        ['正しい中身', design.ledger ? right : '—', design.ledger && settled && !agree ? 'bad' : undefined],
        ['この push', design.ledger ? { open: '途中', done: '済み', 'given up': '取り消し' }[s.ledger] : '—', !design.ledger ? undefined : s.ledger === 'open' && settled ? 'bad' : s.ledger === 'done' ? 'good' : undefined],
      ] },
    ];
  },
};
