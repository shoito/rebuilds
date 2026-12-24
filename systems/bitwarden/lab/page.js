// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const no = (n) => `${n + 1} 番`;
const all = (list) => (list.length > 2 ? `${list[0] + 1}〜${no(list.at(-1))}` : list.map(no).join('と '));

export const page = {
  subject: 'bitwarden', designs, model,
  stages: [
    {
      id: 'beside', name: '鍵も、サーバーに置く',
      text: 'パスワードを暗号化して、サーバーに預けます。それを開ける鍵も、同じサーバーに置きます。',
      hint: '1 つ預けた後で、盗まれたら？',
      why: { 'the copy opens at once': '暗号化したパスワードと、それを開ける鍵が、同じ所にありました。丸ごと盗まれると、両方が一緒に出ていきます。' },
    },
    {
      id: 'direct', name: 'マスターパスワードで暗号化する',
      text: 'サーバーに鍵を置かず、端末の中で、マスターパスワードを使って暗号化します。PC でマスターパスワードを変えたら、サーバーにある分を、新しいもので暗号化し直します。',
      hint: '変えたことを、スマホは知っているでしょうか。',
      why: { 'a saved password does not open': 'スマホは、変わったことを知りません。前のマスターパスワードで暗号化した分を、そのまま送りました。PC が暗号化し直したのは、変えた時にサーバーにあった分だけです。' },
    },
    {
      id: 'kept', name: '鍵を、マスターパスワードで包む',
      text: '端末で鍵を作り、それで暗号化します。その鍵は、マスターパスワードで暗号化して（包んで）預けます。変えたら、新しい包みを足し、変更を知らない端末のために、前の包みも残します。',
      hint: '変えたのは、前のものを、だれかに知られたからかもしれません。サーバーには、何が残っているでしょう。',
      why: { 'the copy opens with an old master password': 'サーバーには、前のマスターパスワードで包んだ鍵も残っていました。どの包みにも、同じ鍵が入っています。だから、前のものでも開きます。' },
    },
    {
      id: 'wiped', name: '前の包みも、ほかの端末の中も消す',
      text: '変えたら、前の包みをサーバーから消します。ほかの端末はログアウトさせ、中も消します。もう一度ログインすれば、全部サーバーから届くからです。',
      hint: '本当に、全部サーバーから届くでしょうか。',
      why: { 'a saved password is gone': 'スマホには、まだ送っていない分がありました。サーバーはそれを知らずにログアウトさせ、スマホも確かめずに消しました。' },
    },
    {
      id: 'asked', name: '消さずに、ログインし直してもらう',
      text: 'ほかの端末の中は、消しません。送る前に、ログインを求めます。新しいマスターパスワードで入れば、残っていた分を送ります。',
      hint: '今度は、盗まれた後で変えてみてください。',
      why: {},
    },
  ],
  moves: {
    'the phone saves a password': 'スマホで、パスワードを保存する',
    'the phone sends what it saved': 'スマホが、保存した分を送る',
    'the laptop changes the master password': 'PC で、マスターパスワードを変える',
    'everything on the servers is copied': 'サーバーが、丸ごと盗まれる',
    'the phone wipes itself': 'スマホが、中を全部消す',
    'the phone asks for the new master password': 'スマホで、ログインし直す',
  },
  wrongs: {
    'the copy opens at once': '盗んだ人が、あなたのパスワードを、そのまま読めます。',
    'a saved password does not open': 'スマホで保存したパスワードが、いまのマスターパスワードでは開きません。',
    'the copy opens with an old master password': '変える前のマスターパスワードを知っている人が、盗まれた写しを開けます。',
    'a saved password is gone': 'スマホで保存したパスワードが、どこにも残っていません。',
  },
  fine({ saved, master, copy }) {
    if (!saved) return 'マスターパスワードを変えただけで、まだ何も預けていません。';
    if (!copy) return `保存した ${saved} 件は、あなたが使えます。まだ、何も盗まれていません。`;
    return `盗まれた写しは、盗まれた時の ${no(copy.master)}でしか開きません。${copy.master < master ? 'ただし、後から変えても、写しには効きません。' : ''}`;
  },
  promise: 'どの順番でも、盗まれた写しは、盗まれた時のマスターパスワードでしか開きません（バックアップは別です）。スマホで保存したパスワードも、なくなりません。',
  cards(s, design) {
    const { moves, wrong, opens } = model(design);
    const { saved, master, phone, vault, copy } = s;
    const over = saved + master > 0 && moves(s).every((m) => m.failure || m.outside);
    const usable = phone.unsent.length + vault.filter((n) => n === 'key' || n === master).length;
    const lost = usable < saved;
    const failed = over && wrong(s);
    const tone = (hurt) => (failed ? hurt && 'bad' : over && 'good') || undefined;
    const unsent = `${phone.unsent.length} 件`;
    const yours = ['マスターパスワード', no(master)];

    // The first design has nothing to say about the phone and its master password.
    if (design.key === 'beside') {
      return [
        { title: 'あなた', rows: [yours, ['スマホだけにある分', unsent]] },
        { title: 'サーバー', rows: [['預かった分', `${vault.length} 件`], ['開ける鍵', '置いてある']] },
        { title: '盗まれた写し', rows: [['中身', copy ? `${copy.vault.length} 件` : '—'], ['開ける鍵', copy ? '一緒にある' : '—', copy ? tone(true) : undefined]] },
      ];
    }
    return [
      { title: 'あなた', rows: [yours, ['使える分', lost ? `${saved} 件中 ${usable} 件` : `${saved} 件`, saved ? tone(lost) : undefined]] },
      { title: 'スマホ', rows: [['マスターパスワード', no(phone.login)], ['まだ送っていない', unsent]] },
      { title: 'サーバー', rows: [['預かった分', `${vault.length} 件`], ['開けるもの', all(opens(s)) || '—']] },
      { title: '盗まれた写し', rows: [['中身', copy ? `${copy.vault.length} 件` : '—'], ['開けるもの', copy ? all(opens(copy)) : '—', copy ? tone(!lost) : undefined]] },
    ];
  },
};
