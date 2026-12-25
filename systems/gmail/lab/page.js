// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const mail = { invoice: '請求書', forged: '偽のメール' };
const answer = { coming: '届く途中', arrived: '届いた', lost: '消えた' };
const place = { queue: '順番待ち', desk: '調べ中', inbox: '受信箱', 'spam box': '迷惑メールフォルダー', dropped: '捨てた', 'sent back': '送り返した', copy: '配らない' };

// The same story in every design that cannot tell a second copy.
const twice = { 'the invoice came twice': '「受け取った」の返事が消えたので、取引先は、もう一度送りました。サーバーには、どちらも新しいメールに見えます。だから、2 通とも配りました。' };

export const page = {
  subject: 'gmail', designs, model,
  stages: [
    {
      id: 'back', name: '差出人に送り返す',
      text: '「受け取った」と答えてから、中身を調べます。迷惑メールなら、受け取りを断る通知を差出人に送ります。',
      hint: '差出人が偽なら、だれに届くでしょう。',
      why: {
        'a stranger got the refusal': '差出人のアドレスは、偽れます。このメールには、関係のない人のアドレスが書いてありました。サーバーは確かめずに、受け取りを断る通知をそこへ送りました。',
        ...twice,
      },
    },
    {
      id: 'drop', name: '送り返さずに捨てる',
      text: '迷惑メールと判定したら、だれにも知らせずに捨てます。関係のない人には、もう何も届きません。',
      hint: '判定は、間違えることもあります。',
      why: {
        'the invoice is gone': '本物の請求書を、迷惑メールと間違えました。捨てたことは、だれにも知らせていません。取引先は「受け取った」と聞いたので、届いたと思っています。',
        ...twice,
      },
    },
    {
      id: 'box', name: '捨てずにフォルダーに分ける',
      text: '迷惑メールは、あなたも開ける「迷惑メールフォルダー」に入れます。間違って判定された請求書も、そこで見つかります。',
      hint: '請求書は、もうなくなりません。でも、「受け取った」の返事が消えたら？',
      why: twice,
    },
    {
      id: 'mark', name: '配る前に記録を残す',
      text: '調べ始める時に、そのメールの記録を残します。同じメールがもう 1 通来ても、記録があれば配りません。',
      hint: '記録を残してから配るまでの間に、何が起こりうるでしょう。',
      why: { 'the invoice is gone': '記録を残した後、配る前にサーバーが止まりました。再起動したサーバーは、自分が残した記録を見て、もう配ったと判断しました。取引先は「受け取った」と聞いたので、もう送りません。' },
    },
    {
      id: 'own', name: 'どちらのメールの記録かも書く',
      text: '1 通目と 2 通目の、どちらの記録かも書きます。自分の記録なら続きから配り、もう 1 通の記録なら配りません。',
      hint: 'さっきと同じ所で止めてから、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'an invoice comes in': '取引先から請求書が届く',
    'a forged mail comes in': '差出人を偽ったメールが届く',
    'the answer arrives': '「受け取った」の返事が送り手に届く',
    'the answer is lost': '「受け取った」の返事が途中で消える',
    'the sender sends it again': '送り手が同じメールをもう一度送る',
    'the first is picked up': 'サーバーが 1 通目を調べ始める',
    'the first is judged as spam': '1 通目を迷惑メールと判定する',
    'the first is judged as fine': '1 通目を問題なしと判定する',
    'the server stops at the first': '1 通目の途中でサーバーが止まる',
    'the second is picked up': 'サーバーが 2 通目を調べ始める',
    'the second is judged as spam': '2 通目を迷惑メールと判定する',
    'the second is judged as fine': '2 通目を問題なしと判定する',
    'the server stops at the second': '2 通目の途中でサーバーが止まる',
  },
  wrongs: {
    'a stranger got the refusal': 'メールを送っていない人に、受け取りを断る通知が届きました。',
    'the invoice is gone': '「受け取った」と答えた請求書が、どこにもありません。',
    'the invoice came twice': '同じ請求書が 2 通届き、2 回払うおそれがあります。',
  },
  fine({ kind, mails }) {
    const [inbox, spam] = [mails.includes('inbox'), mails.includes('spam box')];
    if (kind === 'invoice') {
      if (inbox) return '請求書は、受信箱に 1 通だけあります。';
      return spam ? '請求書は、迷惑メールフォルダーに 1 通だけあります。開けば見つかります。' : '請求書は送り返されました。取引先は、受け取りを断る通知で気づけます。';
    }
    if (inbox) return '関係のない人には、何も届いていません。偽のメールの見逃しは、失敗に数えていません。';
    return `偽のメールは、${spam ? '迷惑メールフォルダーに入りました' : 'どこにも入りませんでした'}。関係のない人には、何も届いていません。`;
  },
  promise: 'どの順番でも、「受け取った」と答えた請求書は、受信箱か迷惑メールフォルダーに 1 通だけ入ります。関係のない人には、何も届きません。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = s.kind && moves(s).every((m) => m.failure || m.outside);
    const failed = over && wrong(s);
    const found = s.mails.filter((m) => m === 'inbox' || m === 'spam box').length;
    const yours = s.kind !== 'invoice' ? undefined : found > 1 || failed ? 'bad' : over && found ? 'good' : undefined;
    const stranger = s.kind === 'forged' && s.mails.includes('sent back');
    const copy = (i) => [`${i + 1} 通目`, place[s.mails[i]] ?? '—'];
    const mark = s.mark === null ? 'なし' : design.mark === 'own' ? `${s.mark + 1} 通目の記録` : 'ある';
    return [
      { title: '送り手', rows: [['送ったメール', mail[s.kind] ?? '—'], ['受け取りの返事', answer[s.answer] ?? '—']] },
      { title: 'サーバー', rows: [copy(0), copy(1), ['メールの記録', design.mark ? mark : '—']] },
      { title: '届いたもの', rows: [
        ['あなたに', found ? `${mail[s.kind]} ${found} 通` : 'なし', yours],
        ['関係のない人に', stranger ? '断りの通知' : 'なし', stranger ? 'bad' : undefined],
      ] },
    ];
  },
};
