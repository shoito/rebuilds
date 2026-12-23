// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const number = (...tokens) => `「${tokens.map((t) => t + 1).join('・')} 番」`;

export const page = {
  subject: 'auth0', designs, model,
  stages: [
    {
      id: 'fixed', name: 'ずっと同じトークンを使う',
      text: 'トークンは、ログインした時にもらう、当てられない文字列です。アプリは、ときどきこれをサービスに送って、ログインを続けます。',
      hint: 'だれかにトークンを写させて、2 人とも使わせてください。',
      why: { 'nobody notices': 'だれが使っても、サービスに届くのは同じ「1 番」です。1 人が何度も使っているのと、見分けがつきません。' },
    },
    {
      id: 'rotated', name: '使うたびに、新しいトークンに替える',
      text: '使うたびに、トークンの番号が進みます。「1 番」を使うと、答えと一緒に「2 番」が届き、「1 番」はもう使えません。',
      hint: '写した人が、本人より先に使ったら、どうなるでしょう。',
      why: {
        'the copy goes on alone': '写した人が先に使ったので、次のトークンは、そちらに渡りました。本人に残ったのは、使い終わったトークンです。サービスはそれを断っただけで、写した人のほうは止めませんでした。',
        'logged out for nothing': '次のトークンは、消えた答えの中にありました。受け取れなかったアプリは、前のトークンをもう一度送りました。サービスは、使い終わったものとして断りました。',
      },
    },
    {
      id: 'family', name: '使い終わったトークンが来たら、全部止める',
      text: '使い終わった「1 番」がまた来たら、写しがあると考えます。どちらが本人かは分からないので、このログインのトークンを全部止めます。',
      hint: '写した人がいなくても、壊せます。答えが届かなかったら？',
      why: { 'logged out for nothing': 'サービスに見えたのは、使い終わったトークンが、また来たことだけです。写した人が使ったのか、答えを受け取れなかった本人が送り直したのかは、見分けがつきません。' },
    },
    {
      id: 'another', name: '60 秒の内なら、別の新しいトークンを渡す',
      text: '60 秒の内に「1 番」がまた来たら、答えが届かなかったと考えて、新しい「3 番」を渡します。過ぎていれば、全部止めます。',
      hint: '60 秒の内に、2 人とも使ったら、どうなるでしょう。',
      why: { 'nobody notices': '60 秒の内だったので、後から使った人にも、別の新しいトークンが渡りました。このあとは、それぞれが自分のトークンを使います。サービスからは、どちらも正しい使い方に見えます。' },
    },
    {
      id: 'same', name: '60 秒の内なら、前と同じ答えを返す',
      text: '60 秒の内に「1 番」がまた来たら、前と同じ「2 番」を渡します。過ぎているか、「2 番」がもう使われていれば、全部止めます。',
      hint: '60 秒あけて、2 人に使わせてください。',
      why: {},
    },
  ],
  moves: {
    'the answer arrives': 'サービスの答えが、アプリに届く',
    'the answer is lost': 'サービスの答えが、途中で消える',
    'the app asks again': 'アプリが、もう一度送る',
    'somebody copies the token': 'だれかが、トークンを写す',
    'the other one asks': '写した人が、トークンを使う',
    'the app asks': '本人のアプリが、トークンを使う',
    'time passes': '60 秒たつ',
  },
  wrongs: {
    'nobody notices': '2 人とも使い続けられるのに、サービスは気づきません。',
    'the copy goes on alone': '本人はログアウトされ、写した人だけが使い続けられます。',
    'logged out for nothing': '答えが 1 回消えただけで、本人がログアウトされました。',
  },
  fine({ ended, copy }) {
    if (ended) return '使い終わったトークンが来たので、サービスが気づき、全部を止めました。本人は、ログインし直します。';
    return copy.refused ? '写した人は断られ、本人はそのまま使えます。' : '本人は、ログインしたままです。';
  },
  promise: '2 人とも使い続ければ、どの順番でも、サービスが気づいて全部を止めます。答えが消えただけで、本人がログアウトされることもありません。',
  cards(s, design) {
    const { moves, wrong, accepts } = model(design);
    const { ended, app, copy } = s;
    const over = (app.asks > 0 || copy.token !== null) && moves(s).every((m) => m.failure || m.outside);
    const failed = over && wrong(s);
    const tone = (right, bad) => (failed ? bad && 'bad' : over && right && 'good') || undefined;
    const inUse = copy.asks > 0 && !copy.refused && !ended;

    const login = { waiting: '答え待ち', lost: '答えが来ない', out: '切れた', idle: ended ? '切れた' : '続いている' }[app.state];
    const result = copy.token === null ? '—' : copy.refused ? '断られた' : !copy.asks ? 'まだ' : ended ? '止められた' : '使えた';
    const knows = ended ? (copy.asks ? '気づいた' : '気づいたつもり') : copy.token === null ? '—' : '気づいていない';
    return [
      { title: '本人', rows: [['トークン', number(app.token)], ['ログイン', login, tone(login === '続いている', app.state === 'out')]] },
      { title: '写した人', rows: [['トークン', copy.token === null ? '—' : number(copy.token)], ['使った結果', result, tone(copy.refused || ended, inUse)]] },
      { title: 'サービス', rows: [['使えるトークン', ended ? 'なし' : number(...accepts(s))], ['写しのこと', knows, tone(ended, inUse || ended)]] },
    ];
  },
};
