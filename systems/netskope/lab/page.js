// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

export const page = {
  subject: 'netskope', designs, model,
  stages: [
    {
      id: 'ask', name: '規則を毎回聞きに行く',
      text: '社員の通信は、中継サーバーを通ります。そこで毎回、管理サーバーに規則を聞き、検査サーバーで中身を調べます。答えがなければ、通しません。',
      hint: '途中で、管理サーバーが止まったら？',
      why: {
        'a page waits for the rule': '規則を知っているのは、管理サーバーだけでした。中継サーバーには、通してよいかを聞く相手がいません。',
        'a page is stopped': '検査サーバーが止まっていて、中身を調べられません。調べられないものは通さない決まりなので、仕事のページも止まりました。',
      },
    },
    {
      id: 'stop', name: '規則を先に配っておく',
      text: '規則は、前もって中継サーバーに配っておきます。もう、管理サーバーが止まっても困りません。検査サーバーから答えがなければ、通さずに止めます。',
      hint: '止まるかもしれないサーバーは、もう 1 台あります。',
      why: { 'a page is stopped': '検査サーバーから答えがないので、中継サーバーには、仕事のページと危ないページの見分けがつきません。だから全部止めました。' },
    },
    {
      id: 'pass', name: '答えがなければ、通す',
      text: '検査サーバーから答えがなければ、調べずに通します。仕事は止まりません。調べずに通したページは、後で分かるように記録します。',
      hint: '中継サーバーを通るのは、ページだけではありません。',
      why: {
        'the list is outside': '検査サーバーから答えがないので、中継サーバーには、何が送られるのか分かりませんでした。分からないまま、ページと同じ決まりで通しました。',
        'nobody can tell that a page was not checked': '調べなかったという記録は、まだ中継サーバーのメモリにしかありませんでした。ディスクに書く前に中継サーバーが止まり、記録も消えました。',
      },
    },
    {
      id: 'table', name: '通すものと、止めるものを分ける',
      text: '答えがないとき、ページは通し、社外へ送るファイルは止めます。どちらにするかは、種類ごとに前もって決めておきます。調べずに通したページは、通し終えたら記録します。',
      hint: 'ページを通してから記録を書くまでに、少し間があります。',
      why: { 'nobody can tell that a page was not checked': 'ページを通したのは、決めたとおりです。けれど、その記録はまだ中継サーバーのメモリにしかなく、止まった時に消えました。' },
    },
    {
      id: 'first', name: '通す前に、記録を書く',
      text: '調べずに通すと決めたら、そのことを先にディスクに書きます。書き終わるまで、ページは通しません。',
      hint: '記録を書く前か、書いた後に、中継サーバーを止めてみてください。',
      why: {},
    },
  ],
  moves: {
    'the employee opens the page': '社員が、仕事のページを開く',
    'the employee sends the list': '社員が、誤って顧客名簿を送る',
    'the page is checked': '検査が済み、ページが開く',
    'the list is checked': '検査が、顧客名簿を見つけて止める',
    'no answer: the page is stopped': '答えがないので、ページを止める',
    'no answer: the list is stopped': '答えがないので、顧客名簿を止める',
    'no answer: the page passes': '答えがないので、ページを通す',
    'no answer: the list passes': '答えがないので、顧客名簿を通す',
    'the record of the page is written': 'ページの記録を、ディスクに書く',
    'the control side stops': '管理サーバーが止まる',
    'the inspection stops': '検査サーバーが止まる',
    'the proxy stops and starts again': '中継サーバーが止まり、動き直す',
  },
  wrongs: {
    'a page waits for the rule': '社員は、仕事のページを開けません。',
    'a page is stopped': '社員は、仕事のページを開けません。',
    'the list is outside': '顧客名簿が、社外に出ました。',
    'nobody can tell that a page was not checked': '何を調べずに通したのか、後からだれにも分かりません。',
  },
  fine({ asks: [page, list] }) {
    const opened = page.at === 'through' && (page.checked ? 'ページは、調べてから開きました。' : 'ページは開き、調べなかったことも記録に残りました。');
    const kept = list.at !== 'no' && '顧客名簿は、社外に出ていません。';
    return [opened, kept].filter(Boolean).join('') || '社員はまだ何もしていないので、だれも困っていません。';
  },
  promise: 'どれがどの順番で止まっても、仕事のページは開き、顧客名簿は社外に出ず、調べずに通したページは記録に残ります。',
  cards(s, design) {
    const [page, list] = s.asks;
    const never = design.ask && !s.control;    // nobody can tell the rule any more
    const waiting = never ? '待ったまま' : '待っている';
    const server = (on) => (on ? '動いている' : '止まった');
    return [
      { title: '社員', rows: [
        ['仕事のページ', { no: 'まだ', asked: waiting, through: '開いた', stopped: '開かない' }[page.at], page.at === 'through' ? 'good' : page.at === 'stopped' || (page.at === 'asked' && never) ? 'bad' : undefined],
        ['顧客名簿', { no: 'まだ', asked: waiting, through: '社外に出た', stopped: '止められた' }[list.at], { through: 'bad', stopped: 'good' }[list.at]],
      ] },
      { title: 'サーバー', rows: [['管理', server(s.control)], ['検査', server(s.inspection)]] },
      ...(design.page === 'pass' ? [{ title: '記録', rows: [
        ['調べずに通すページ', { memory: 'メモリの中', disk: 'ディスクの中', lost: '消えた' }[page.record] ?? '—', { disk: 'good', lost: 'bad' }[page.record]],
      ] }] : []),
    ];
  },
};
