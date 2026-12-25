// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// Two fields have the same name, and a copy can be old. The small words say so, for the reader only. The styles are in index.html.
const use = (id) => `<small class="use${id}">${id === 1 ? '社内用' : 'お客さん用'}</small>`;
const typed = { 1: '値引きできる', 2: '明日届きます' };
const text = (cell) => (cell ? (cell.saved === 'before' ? '支払いが遅い' : typed[cell.for]) : '');

const row = (kind, head, cells) => `<tr class="${kind}"><th scope="row">${head}</th>${cells.map(([value, tone]) => `<td class="${tone ?? ''}">${value}</td>`).join('')}</tr>`;
const rest = (n) => `<tr class="rest"><td colspan="${n}">ほかの 998 社も、この表を使う</td></tr>`;

// The first design: every field is a column, and each column belongs to one company.
function columns(s) {
  const more = s.columns > 0;
  const saved = s.others && !(s.locked && s.waited);
  return `<table>${row('head', '', [['メモ<small>A 社</small>'], ['業種<small>B 社</small>'], ...(more ? [['地域<small>A 社</small>', 'added']] : [])])}
    ${row('', 'A 社', [[text(s.cells[1])], ['', 'no'], ...(more ? [['']] : [])])}
    ${row('', 'B 社', [['', 'no'], [saved ? '運送業' : ''], ...(more ? [['', 'no']] : [])])}
    ${rest(more ? 4 : 3)}</table>${s.locked ? '<p><span>列を足し終わるまで、だれも使えません</span></p>' : ''}`;
}

// All the others: numbered places, and above them the list of company A, which says what each number is.
function places(s, design) {
  const { place } = model(design);
  const all = [1, 2, 3];
  const list = (n) => {
    if (s.field !== null && place(s.field) === n) return `<b>メモ${use(s.field)}</b>`;
    if (n === 1 && s.field !== 1) return '<i><s>メモ</s> 消した</i>';
    return n === 2 && s.lines ? '<b><span class="added">地域</span></b>' : '';
  };
  const value = (n) => {
    const cell = s.cells[n];
    const seen = s.field !== null && place(s.field) === n;
    const bad = cell && (cell.saved === 'late' || (seen && cell.for !== s.field));
    return [text(cell), bad ? 'bad' : !seen ? 'unseen' : cell && cell.saved !== 'before' ? 'typed' : ''];
  };
  return `<table>${row('list', 'A 社の一覧', all.map((n) => [list(n)]))}
    ${row('head', '', all.map((n) => [`${n} 番${n === 3 ? '…' : ''}`]))}
    ${row('', 'A 社', all.map(value))}
    ${row('', 'B 社', [[design.form || s.others ? '業種：運送' : ''], [''], ['']])}
    ${rest(4)}</table>`;
}

export const page = {
  subject: 'salesforce', designs, model,
  stages: [
    {
      id: 'columns', name: '項目ごとに表の列を足す',
      text: '項目が増えるたびに、みんなで使う表に列を足します。足し終わるまで、表はロックされます。',
      hint: '足し終わる前に、B 社が保存すると？',
      why: { 'another company had to wait': '表は 1 つだけなので、ロックされると、全員の読み書きが止まります。B 社は、A 社が項目を足したことを知りません。1,000 社のどこかが項目を足すたびに、同じことが起こります。' },
    },
    {
      id: 'places', name: '番号の付いた場所に入れる',
      text: '表には、番号の付いた場所だけを用意します。どの項目が何番かは、会社ごとの一覧に書きます。サーバーは、一覧のコピーを手元に持ち、それを見ます。消した項目の番号は、次の項目が使います。',
      hint: '「メモ」を消して、同じ名前の項目を作ると？',
      why: { 'an old value is in the new field': '項目を消しても、1 番の値はしばらく残ります。その 1 番を、新しい「メモ」が使いました。表にあるのは番号と値だけなので、サーバーには、それが前の「メモ」の値だと分かりませんでした。' },
    },
    {
      id: 'numbers', name: '番号を使い回さない',
      text: '消した項目の番号は、二度と使いません。ここからは、A 社の営業の人が、画面で書くことも試します。サーバーは、手元のコピーを見て、書く場所を決めます。',
      hint: '一覧が変わったことを、サーバーはいつ知るでしょう。',
      why: {
        'a saved value is gone': 'サーバーの手元のコピーは古く、そこには社内用の「メモ」がまだありました。そのとおり 1 番に書き、「保存しました」と答えました。けれど、1 番を指す項目はもうありません。',
        'a value is in another field': '画面に出ていたのは、社内用の「メモ」です。けれど、画面が送ったのは、「メモ」という名前と文だけでした。サーバーは、いま「メモ」という名前の項目に書きました。',
      },
    },
    {
      id: 'version', name: '保存前に一覧を確かめる',
      text: '保存する時に、サーバーは、手元のコピーが古くないかを確かめます。古ければ、新しい一覧を読んでから書きます。',
      hint: '確かめるのは、保存が届いてからです。その前は？',
      why: { 'a value is in another field': 'サーバーは、確かめた新しい一覧のとおりに書きました。けれど、画面が送ったのは、「メモ」という名前と文だけです。画面に出ていたのが社内用の「メモ」だったことは、サーバーには分かりませんでした。' },
    },
    {
      id: 'now', name: 'どの項目を見ていたかを送る',
      text: '画面は、名前ではなく、見せていた項目の ID を送ります。ID は、名前が別の項目に移っても変わりません。その項目がもうなければ、保存を断ります。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'add another field': 'A 社が項目「地域」を足す',
    'another company saves': 'B 社の人が保存する',
    'the table is ready': '表に列を足し終わる',
    'open the form': '営業の人が画面を開いて書き始める',
    'save the form': '営業の人が保存する',
    'remove the field': 'A 社が社内用の「メモ」を消す',
    'add a field with its name': 'A 社がお客さん用の「メモ」を作る',
    'the server reads the list': 'サーバーが新しい一覧を読む',
  },
  wrongs: {
    'another company had to wait': 'A 社と関係のない B 社の人が、保存を待たされました。',
    'an old value is in the new field': 'お客さんが読む「メモ」に、社内の「支払いが遅い」が出ています。',
    'a saved value is gone': '「保存しました」と出たのに、営業の人が書いた文は、どこにも見えません。',
    'a value is in another field': '社内のつもりで書いた「値引きできる」を、お客さんが読みます。',
  },
  fine({ field, lines, columns: added, others, form, told }) {
    if (told === 'refused') return '社内用の「メモ」は、もうありません。保存は断られ、書いた文は画面に残っています。';
    if (told === 'saved') return `書いた文は、見ていた「メモ」に入りました。${field === form ? '' : 'その「メモ」は、後で A 社が消しました。'}`;
    if (form !== null) return 'まだ保存していません。書いた文は、画面にあるだけです。';
    if (field === null) return '社内用の「メモ」は、もう画面に出ません。';
    if (field > 1) return '新しい「メモ」は 2 番です。1 番に残っている前の値は、もう画面に出ません。';
    if (lines) return `増えたのは、一覧の 1 行だけです。表の構造は変わらず、${others ? 'B 社の人も、待たずに保存できました。' : 'ロックもされません。'}`;
    return added ? '列が増えました。ロックされている間に、保存しに来た人はいませんでした。' : 'B 社の人は、待たずに保存できました。';
  },
  promise: 'どの順番でも、書いた文が別の「メモ」に入ることも、消した「メモ」に入って見えなくなることもありません。',
  cards(s, design) {
    const { place, wrong } = model(design);
    const sheet = { title: 'みんなで使う表', rows: [['', (design.columns ? columns : places)(s, design), 'sheet']] };
    const company = { title: 'B 社の人', rows: [
      ['表', s.locked ? '使えない' : '使える'],
      ['保存', !s.others ? 'まだ' : !s.waited ? 'すぐにできた' : s.locked ? '待っている' : '待たされた', s.waited ? 'bad' : s.others ? 'good' : undefined],
    ] };
    if (design.columns) return [sheet, company];

    const cell = s.map === null ? null : s.cells[place(s.map)];
    const server = { title: 'サーバーの手元', rows: [
      [`メモの場所${s.map === s.field ? '' : '<small class="old">古い</small>'}`, s.map === null ? 'なし' : `${place(s.map)} 番${use(s.map)}`],
      ['画面に出す値', s.map === null ? '—' : text(cell) || '空', cell && cell.for !== s.map ? 'bad' : undefined],
    ] };
    if (!design.form) return [sheet, server, company];

    return [sheet, server, { title: '営業の人の画面', rows: [
      [s.form === null ? '入力欄' : `メモ${use(s.form)}`, s.form === null ? '開いていない' : typed[s.form]],
      ['サーバーの返事', { saved: '保存しました', refused: '断りました' }[s.told] ?? (s.form === null ? '—' : 'まだ'), s.told && (wrong(s) ? 'bad' : 'good')],
    ] }];
  },
};
