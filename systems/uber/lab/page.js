// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, minutes, model } from './model.js';

const doing = {
  free: () => '空車', asked: (p) => `返事待ち（${p}）`, 'held up': () => '「はい」が途中', late: () => '時間切れ',
  comes: (p) => `${p} に向かう`, 'for nothing': () => '客がいない',
};
const coming = (s, p) => s.car.flatMap((c, i) => (c.who === p && c.is === 'comes' ? [i] : []));
const wait = (s, p) => minutes[p][coming(s, p)[0]];
const best = minutes.A[1] + minutes.B[0];   // the smallest sum. If you change the minutes, change 1, 5, 7, 9 and 11 in the words below, too.

export const page = {
  subject: 'uber', designs, model,
  stages: [
    {
      id: 'nearest', name: 'いちばん近い空車を呼ぶ',
      text: 'だれかが呼ぶたびに、その時いちばん近い空車に、すぐ頼みます。「はい」と答えた車が向かいます。',
      hint: 'うまく組めば、2 人合わせて 5 分で済みます。A が先に呼んだら？',
      why: { 'they wait longer than they have to': '先に呼んだ A が、いちばん近い車 1 を取りました。B に残ったのは、9 分の車 2 だけです。A が車 2 に乗れば、A の待ちは 1 分延びますが、B は 7 分早く乗れました。' },
    },
    {
      id: 'several', name: '2 秒ためて組み、残りにも頼む',
      text: '2 秒ごとに区切り、その間に呼んだ人の待ちの合計が、いちばん短くなる組を選びます。早く決まるように、残った空車にも同時に頼み、先に届いた「はい」で決めます。',
      hint: '今度は、ドライバーを困らせてください。1 人だけが車を呼ぶと？',
      why: { 'a driver said yes for nothing': '1 人の客を、2 台に同時に頼みました。使うのは、先に届いた「はい」だけです。もう 1 台のドライバーは、受けたのに、行く所がありません。' },
    },
    {
      id: 'any', name: '1 人の客に、1 台ずつ頼む',
      text: '1 台に頼んだら、返事を 15 秒ほど待ちます。断られるか、時間切れになったら、次の区切りで別の車に頼みます。',
      hint: '「はい」の返事が、時間切れのあとで届いたら？',
      why: { 'two cars for one person': '「はい」が途中で遅れている間に、時間切れになりました。サービスに分かるのは、返事がないことだけなので、別の車にも頼みました。遅れた「はい」もあとから届いて、両方が使われました。' },
    },
    {
      id: 'lone', name: '遅れた返事は断り、1 人なら急ぐ',
      text: '時間切れのあとに届いた「はい」は、断ります。また、待っている人が 1 人だけなら、2 秒を待たずに 0.5 秒で頼みます。1 人なら、待っても選ぶ車は同じだからです。',
      hint: '本当に同じでしょうか。頼んだすぐ後に、もう 1 人が呼んだら？',
      why: { 'they wait longer than they have to': '頼んだ時、待っていたのは A だけだったので、いちばん近い車 1 を選びました。すぐ後に呼んだ B には、9 分の車 2 しか残っていません。2 秒の区切りまで待っていれば、B に車 1 を回せました。' },
    },
    {
      id: 'now', name: '1 人だけでも、2 秒待つ',
      text: '待っている人が 1 人だけでも、2 秒の区切りまで待ってから組みます。最大 2 秒遅くなりますが、すぐ後に呼んだ人と、まとめて組めます。',
      hint: 'A のすぐ後に B が呼んでも、もう大丈夫でしょうか。',
      why: {},
    },
  ],
  moves: {
    'A asks': 'A が車を呼ぶ',
    'B asks': 'B が車を呼ぶ',
    'half a second passes': '0.5 秒たつ',
    'the two seconds are over': '2 秒の区切りが来る',
    ...Object.fromEntries([1, 2].flatMap((n) => [
      [`car ${n} says yes`, `車 ${n} が「はい」と答える`],
      [`car ${n} says no or nothing`, `車 ${n} が断るか、返事をしない`],
      [`the yes of car ${n} is held up`, `車 ${n} の「はい」が、途中で遅れる`],
      [`the time for car ${n} is over`, `車 ${n} の返事が、時間切れになる`],
      [`the yes of car ${n} arrives`, `車 ${n} の「はい」が、遅れて届く`],
    ])),
  },
  wrongs: {
    'they wait longer than they have to': 'B は 9 分待ちます。2 人の合計は 11 分で、5 分で済むはずでした。',
    'a driver said yes for nothing': '「はい」と答えたドライバーに、客がいません。',
    'two cars for one person': '1 人の客に、車が 2 台向かっています。片方は、無駄に走ります。',
  },
  fine(s) {
    const asked = ['A', 'B'].filter((p) => s.asked[p] !== null);
    const left = asked.filter((p) => !coming(s, p).length);
    const car = (p) => `${p} には、車 ${coming(s, p)[0] + 1} が向か`;
    if (left.length) return `${asked.filter((p) => !left.includes(p)).map((p) => `${car(p)}います。`).join('')}${left.join(' と ')} が頼める車は、いまはありません。車が足りないことは、失敗に数えていません。`;
    if (asked.length === 1) return `${car(asked[0])}い、${wait(s, asked[0])} 分で着きます。`;
    const both = `A は ${wait(s, 'A')} 分、B は ${wait(s, 'B')} 分`;
    if (wait(s, 'A') + wait(s, 'B') === best) return `${both}。合わせて ${best} 分で、いちばん短い組です。`;
    return `${both}です。${s.out.A.length || s.out.B.length ? '断るか、時間切れになった車があるときの長さは' : 'B が呼んだのは、次の 2 秒になってからなので'}、失敗に数えていません。`;
  },
  promise: '同じ 2 秒の間に呼んだ 2 人は、頼んだ車が時間内に「はい」と答えれば、どの順番でも、合わせて 5 分で乗れます。1 人に 2 台が向かうことも、時間内の「はい」が無駄になることもありません。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = (s.asked.A ?? s.asked.B) !== null && moves(s).every((m) => m.failure || m.outside);
    const failed = over && wrong(s);
    // Green only if it could not be shorter. Red for the one who is hurt.
    const tone = (hurt) => (failed ? hurt && 'bad' : over && !(wait(s, 'A') + wait(s, 'B') > best) && 'good') || undefined;

    const map = (p) => ({ title: `${p} まで`, rows: [0, 1].map((i) => [`車 ${i + 1} なら`, `${minutes[p][i]} 分`]) });
    const car = ({ is, who }, i) => [`車 ${i + 1}`, doing[is](who), is === 'comes' || is === 'for nothing' ? tone(is === 'for nothing' || coming(s, who).length > 1) : undefined];
    const person = (p) => {
      if (s.asked[p] === null) return [p, '呼ぶ前'];
      const n = coming(s, p).length;
      if (n) return [p, n > 1 ? '2 台来る' : `${wait(s, p)} 分`, tone(n > 1 || wait(s, p) === 9)];
      const open = s.car.some((c, i) => (c.who === p && c.is !== 'late') || (c.is === 'free' && !s.out[p].includes(i)));
      return [p, open ? '車を待つ' : '頼める車なし'];
    };
    return [map('A'), map('B'), { title: '車の様子', rows: s.car.map(car) }, { title: '待ち時間', rows: ['A', 'B'].map(person) }];
  },
};
