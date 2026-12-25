// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model, paidFor } from './model.js';

// The model counts a pay of 3 or 4 and a difference of 1. The reader sees 30 or 31, and 1 (all in 10,000 yen).
const pay = (n) => 27 + n;
const yen = (...parts) => `${parts.join('＋')} 万円`;

export const page = {
  subject: 'workday', designs, model,
  stages: [
    {
      id: 'overwrite', name: '額が変わったら、書き換える',
      text: '毎月、書いてある額で計算し、給料日に払います。額が変わったら、新しい額に書き換えます。',
      hint: '4 月の分を払った後で直したら？',
      why: { 'a difference is forgotten': '4 月の給料は、直す前の 30 万円で計算してありました。額を書き換えても、計算した分や払った分は変わりません。5 月の給与計算は、5 月の分しか見ないので、差額に気づきません。' },
    },
    {
      id: 'dated', name: '「いつから」も書いておく',
      text: '書き換えずに、「4 月から 31 万円」と書き足します。給与計算は、前の月にさかのぼる変更を見つけたら、増えた分も足して払います。',
      hint: '4 月の給与計算より先に直したら？',
      why: { 'a difference is paid twice': '4 月の給料は、直した後の 31 万円で、もう正しく払われていました。5 月の給与計算は、いくら払ったかを見ません。「4 月から 1 万円増えた」という変更だけを見て、もう一度足しました。' },
    },
    {
      id: 'compared', name: '払った額と比べて足す',
      text: '直した時に、もう払っていた月を書き留めます。次の給与計算は、その月に払った額を、直した後の額と比べ、足りない分だけを足します。',
      hint: '計算してから払うまでの間に直したら？',
      why: { 'a difference is forgotten': '直した時、その月はまだ払っていなかったので、書き留めませんでした。けれど、計算はもう 30 万円で終わっていて、そのまま払いました。次の給与計算が見るのは、書き留めた月だけです。' },
    },
    {
      id: 'noted', name: 'まだ払っていない月も書き留める',
      text: '直したら、まだ払っていない月も書き留めます。次の給料日まで待てない人のために、差額だけを払う、臨時の給与計算もできるようにします。',
      hint: '臨時の給与計算と、5 月の給与計算が重なったら？',
      why: { 'a difference is paid twice': '5 月の給与計算も、臨時の給与計算も、「4 月の差額は、まだ払っていない」と見て計算しました。先に片方が払っても、もう片方は、計算した時のまま払いました。' },
    },
    {
      id: 'checked', name: '払う直前にもう一度見る',
      text: '計算した後で、ほかの給与計算が先に払っていないかを、払う直前に見ます。払っていたら、計算をやり直します。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'people correct the pay': '人事が 4 月から 31 万円に直す',
    'the April run reads': '4 月の給与計算をする',
    'the April run pays': '4 月の給料を払う',
    'the May run reads': '5 月の給与計算をする',
    'the May run reads again': '5 月の給与計算をやり直す',
    'the May run pays': '5 月の給料を払う',
    'the extra run reads': '臨時の給与計算をする',
    'the extra run reads again': '臨時の給与計算をやり直す',
    'the extra run pays': '臨時の給与計算の分を払う',
    'the extra run has nothing to pay': '臨時の給与計算は何も払わずに終わる',
  },
  wrongs: {
    'a difference is forgotten': '足りない分は、いつまで待っても払われません。',
    'a difference is paid twice': '同じ 1 万円が、2 回払われました。',
  },
  fine(s) {
    if (s.pay === 3) return '4 月も 5 月も、30 万円を払いました。まだ、だれも間違いに気づいていません。';
    const left = [0, 1].reduce((sum, m) => sum + s.pay - paidFor(s, m), 0);
    return left ? `足りない ${left} 万円は、次の給与計算で足す分として残っています。` : '4 月も 5 月も、31 万円がちょうど払われました。';
  },
  promise: 'どの順番でも、差額は 1 回だけ払われるか、次の給与計算で足す分として残ります。忘れることも、2 回払うこともありません。',
  cards(s, design) {
    const { moves, wrong, difference } = model(design);
    const right = moves(s).every((m) => m.failure || m.outside) && !wrong(s);
    const each = (cell) => [0, 1].map((m) => [`${m + 4} 月`, ...cell(m)]);
    const gap = (m) => s.pay - paidFor(s, m);
    const next = (m) => difference(s, m);    // what the next run will add
    // Red: too much was paid, or something is missing that nobody will add.
    const tone = (m) => (gap(m) < 0 || gap(m) > next(m) ? 'bad' : right && !gap(m) ? 'good' : undefined);

    const now = s.runs[0].paid ? 1 : 0;    // the month whose run is next
    const [run, extra] = [s.runs[now], s.runs[2]].map((r) => (r?.read && !r.paid ? r.read.amounts : null));    // read, but not paid yet
    const sum = extra?.reduce((all, n) => all + n, 0);
    // What a month got: its own run first, then the differences.
    const paid = (m) => [pay(s.runs[m].read.amounts[m]), ...s.runs.filter((r, i) => i !== m && r.paid && r.read.amounts[m]).map((r) => r.read.amounts[m])];
    const state = (m) => {
      if (!s.runs[m].paid) return design.compares && s.notes[m] ? '書き留めた' : '—';
      if (next(m)) return `次に＋${next(m)} 万円`;
      return !gap(m) ? 'なし' : gap(m) > 0 ? `${gap(m)} 万円不足` : `${-gap(m)} 万円払いすぎ`;
    };
    return [
      { title: '給料の額', rows: each(() => [yen(pay(s.pay))]) },
      { title: '払う予定', rows: [
        [`${now + 4} 月の給与計算`, run ? yen(pay(run[now]), ...run.filter((n, m) => n && m !== now)) : '—'],
        ...(design.extra ? [['臨時の給与計算', !extra ? '—' : sum ? `差額 ${sum} 万円` : '差額なし']] : []),
      ] },
      { title: '払った額', rows: each((m) => (s.runs[m].paid ? [yen(...paid(m)), tone(m)] : ['まだ'])) },
      { title: '差額', rows: each((m) => [state(m), s.runs[m].paid ? tone(m) : undefined]) },
    ];
  },
};
