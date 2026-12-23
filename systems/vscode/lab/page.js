// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

// Keys and lines of text look like keys and lines of text. The styles are in index.html.
const line = (left, right) => `<code>${left}<i role="img" aria-label="カーソル"></i>${right}</code>`;

export const page = {
  subject: 'vscode', designs, model,
  stages: [
    {
      id: 'wait', name: '拡張の答えを待ってから描く',
      text: '打ったキーを、先に拡張に見せます。拡張が整えた行が届いたら、画面に描きます。',
      hint: '「a」は、うまく出ます。次の「(」で、拡張が固まったら？',
      why: { 'a letter is not on the screen': '拡張の答えが届くまで、描かない決まりでした。その拡張が固まったので、答えはもう来ません。エディタからは、遅いだけなのか、固まったのかが見えないので、待ち続けます。' },
    },
    {
      id: 'limit', name: '少しだけ待って、先へ進む',
      text: '待つ時間を、数ミリ秒に限ります。答えが間に合わなければ、打った文字だけを描いて、先へ進みます。',
      hint: '拡張が固まっても、文字は出ます。「(」の答えだけが、間に合わなかったら？',
      why: { 'the same keys, another text': '「(」の答えが、待つ時間に間に合いませんでした。拡張が忙しい時や固まった時だけ、閉じ括弧が付きません。いつもの結果を当てにして打ち続ける人には、結果が時々変わるのも、遅いのと同じように困ります。' },
    },
    {
      id: 'late', name: 'すぐに描き、答えは後で入れる',
      text: '打った文字は、待たずに描きます。拡張には、描いた後の行を見せます。答えが届いたら、画面の行を、その答えに置き換えます。',
      hint: '拡張が「a」を見ている間に、続きを打ったら？',
      why: {
        'a typed letter is gone': '拡張が見ていたのは、その文字を打つ前の行です。その答えで今の行を置き換えたので、後から打った文字が消えました。',
        'the same keys, another text': '閉じ括弧を足すのは、拡張の仕事でした。「(」に答える前に固まったので、もう付きません。',
      },
    },
    {
      id: 'version', name: '古い答えは捨て、括弧は表で足す',
      text: '行が変わっていたら、答えを捨てて頼み直します。閉じ括弧は、拡張の持つ表を見て、エディタが足します。早く打ち始められるように、拡張を動かすのも、表を読むのも、最初の文字を描いた後です。',
      hint: '拡張が動く前に、続けて打ったら？',
      why: { 'the same keys, another text': '「(」を打った時、拡張はまだ動いていませんでした。表も読んでいなかったので、エディタは、閉じ括弧を足すことを知りませんでした。もう少し遅く打てば、付いていました。' },
    },
    {
      id: 'table', name: '表は、打ち始める前に読む',
      text: '括弧の表だけは、最初のキーを受け付ける前に読んでおきます。表はただのデータなので、拡張を動かさなくても読めます。',
      hint: '今度は、好きな所で拡張を固まらせてください。',
      why: {},
    },
  ],
  moves: {
    'press a': '<kbd>a</kbd> を打つ',
    'press (': '<kbd role="img" aria-label="開き括弧">(</kbd> を打つ',
    'press b': '<kbd>b</kbd> を打つ',
    'the extension starts': '拡張が、動き始める',
    'the extension answers': '拡張の答えが届く',
    'the answer is too old': '古い答えが届き、捨てて頼み直す',
    'the extension hangs': '拡張が固まる',
    'the wait is over': '待つ時間が、先に終わる',
  },
  wrongs: {
    'a letter is not on the screen': '打った文字が、いつまで待っても画面に出ません。',
    'a typed letter is gone': '一度は画面に出た文字が、消えました。',
    'the same keys, another text': '同じキーなのに、いつもは付く閉じ括弧が付きません。',
  },
  fine({ typed, extension }) {
    const shown = ['打った「a」が、画面に出ました。', '「(」には、閉じ括弧も付きました。', '打った文字は全部出て、括弧も閉じています。'][typed.length - 1];
    return `${shown}${extension === 'hangs' ? '拡張は、固まったままです。' : ''}`;
  },
  promise: 'どの順番でも、打った文字はすぐに出て、消えません。同じキーからは、いつも同じ文字が出ます（後から入る空白は別です）。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const { typed, left, right, extension, closes, job, version } = s;
    const over = typed && moves(s).every((m) => m.failure || m.outside);
    // The line as it should be. The space that the extension puts in is not judged (model.js), so both lines have it, or none.
    const due = line(left.includes(' ') ? typed.replace('(', ' (') : typed, typed.includes('(') ? ')' : '');
    const doing = { asleep: '起動前', awake: job ? '考えている' : '空いている', hangs: '固まった' };
    return [
      { title: '画面', rows: [['いまの行', line(left, right), over ? (wrong(s) ? 'bad' : 'good') : undefined], ['出るはずの行', due]] },
      ...(design.table ? [{ title: 'エディタ', rows: [
        ['括弧の表', closes ? '読んだ' : 'まだない'],
        ['答えが届いたら', job && extension === 'awake' ? (job.version === version ? '使う' : '捨てる') : '—'],
      ] }] : []),
      { title: '拡張', rows: [['様子', doing[extension]], ['見ている行', job ? `<code>${job.left}${job.right}</code>` : '—']] },
    ];
  },
};
