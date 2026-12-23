// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { clock, designs, model, works } from './model.js';

const hour = (at) => `${clock(at)[1]} 時`;
const time = (at) => `${clock(at)[0] === 'Friday' ? '金曜' : '月曜'} ${hour(at)}`;

// The calendar: a box for each hour, a flag at the deadline, a dark mark at the time that it is now. Its styles are in index.html.
const last = 7;    // Monday at 13. No deadline on this page is later.
const x = (at) => 13 + at * 34;
function calendar({ now, used, deadline }) {
  const box = (at) => {
    const n = used.indexOf(at) + 1;
    if (n) return [n > 2 ? 'over' : 'used', n];
    if (!works(at)) return ['shut', at === 1 ? '閉' : '土日'];
    return at < now ? ['wait', '待'] : ['', ''];
  };
  const parts = [];
  for (let at = 0; at < last; at += 1) {
    const [kind, word] = box(at);
    parts.push(`<g class="${kind}"><rect x="${x(at)}" y="15" width="34" height="16"/><text x="${x(at) + 17}" y="27.5">${word}</text></g>`);
  }
  for (let at = 0; at <= last; at += 1) parts.push(`<g class="${at === now ? 'now' : 'mark'}"><rect x="${x(at) - 10}" y="34" width="20" height="14" rx="3"/><text x="${x(at)}" y="45">${clock(at)[1]}</text></g>`);
  if (deadline !== null) parts.push(`<path class="flag" d="M${x(deadline)} 32V2h11l-3 4 3 4h-11"/>`);
  return `<svg viewBox="0 0 264 49" aria-hidden="true"><text class="day" x="${x(0)}" y="10">金曜</text><text class="day" x="${x(3)}" y="10">月曜</text>${parts.join('')}</svg>`;
}

export const page = {
  subject: 'servicenow', designs, model,
  stages: [
    {
      id: 'wall', name: '2 時間をそのまま足す',
      text: '期限は、連絡の 2 時間後です。その時刻にタイマーが鳴ると、記録に「違反」と書きます。',
      hint: '窓口が閉まった後まで進めると？',
      why: { 'blamed too early': '金曜の 19 時に、タイマーが鳴りました。窓口は 18 時に閉まったので、約束の 2 時間のうち、まだ 1 時間以上が残っています。足し算は、窓口が閉まることを知りませんでした。' },
    },
    {
      id: 'hours', name: '夜と週末を飛ばす',
      text: '窓口が開いている時間だけを数えます。金曜に 1 時間、月曜の朝に 1 時間で、期限は月曜の 10 時です。',
      hint: '質問して、返事を待っている間は？',
      why: { 'blamed too early': '社員の返事を待つ間は、担当者は先へ進めないので、約束の時間に数えません。けれど、期限は待っていることを知らないので、そのまま来てしまいました。' },
    },
    {
      id: 'moved', name: '返事を待つ間は止める',
      text: '質問したら、期限を止めます。返事が来たら、待った分だけ期限を後ろへ動かし、新しいタイマーを掛けます。',
      hint: '金曜のうちに質問し、月曜の朝に返事が来たら？',
      why: { 'blamed too early': '返事が来て、期限は月曜の 11 時に延びました。けれど、前に掛けた 10 時のタイマーが残っていて、そのまま鳴りました。タイマーは、期限が動いたことを知りません。' },
    },
    {
      id: 'written', name: '前のタイマーを消す',
      text: '質問した時も、直した時も、前のタイマーを消します。ここからは、タイマーが遅れて鳴ることも試します。',
      hint: '期限の時刻から、タイマーが鳴るまでの間に、何が起こりうるでしょう。',
      why: {
        'a miss is hidden': '期限は過ぎていましたが、タイマーは遅れていて、まだ鳴っていませんでした。「違反」と書くのは、タイマーだけの仕事です。そのタイマーは、担当者が質問した時か、直した時に、消えました。',
        'a miss is written too late': '期限を過ぎてから質問したので、前のタイマーは消えました。返事が来ると、期限は月曜の 11 時へ動き、「違反」はその時刻で書かれました。',
      },
    },
    {
      id: 'now', name: '書く前に、時計を見る',
      text: '質問した時も、直した時も、先に今の時刻と期限を比べます。過ぎていたら、タイマーを待たずに「違反」と書きます。',
      hint: 'さっきと同じ順番で、最後まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'it is Friday 18': '金曜 18 時になり、窓口が閉まる',
    'it is Friday 19': '金曜 19 時になる',
    'it is Monday 9': '週末が過ぎ、月曜 9 時に窓口が開く',
    'it is Monday 10': '月曜 10 時になる',
    'it is Monday 11': '月曜 11 時になる',
    'the timer rings': '期限を知らせるタイマーが鳴る',
    'the person on duty asks': '担当者が、社員に質問する',
    'the reporter answers': '社員が、質問に答える',
    'the person on duty solves it': '担当者が、障害を直す',
  },
  wrongs: {
    'blamed too early': '担当者は、まだ時間が残っているうちに、「違反」と書かれました。',
    'a miss is hidden': '社員を約束より長く待たせたのに、記録からは分かりません。',
    'a miss is written too late': '社員との約束は 10 時に過ぎたのに、記録では 11 時の違反です。',
  },
  fine({ state, missed }) {
    if (missed !== null) return '約束の 2 時間を過ぎました。記録にも、その時刻で「違反」とあります。';
    return state === 'solved' ? '約束の 2 時間のうちに直しました。記録も「達成」です。' : 'まだ直っていませんが、約束の時間は残っています。';
  },
  promise: 'どの順番でも、約束の 2 時間を過ぎれば、その時刻で「違反」と残ります。時間が残っているうちに「違反」と書かれることはありません。',
  cards(s, design) {
    const solved = s.state === 'solved';
    // Red: the record says something else than what really happened, and no timer is left that will put it right.
    const lost = s.blamed === null ? s.missed !== null && !s.timers.includes(s.missed) : s.blamed !== s.missed;
    const late = !design.exact && s.timers.some((at) => at <= s.now);
    return [
      { title: '時計', rows: [['いま', time(s.now)], ['窓口', works(s.now) ? '開いている' : '閉まっている'], ['', calendar(s), 'calendar']] },
      { title: '本当のこと', rows: [
        ['障害', { open: '直っていない', waiting: '返事待ち', solved: '直った' }[s.state]],
        ['約束の 2 時間', s.missed !== null ? `${hour(s.missed)}に過ぎた` : solved ? '間に合った' : `残り ${2 - s.used.length} 時間`],
      ] },
      { title: '記録', rows: [
        ['期限', s.deadline === null ? '止めている' : time(s.deadline)],
        ...(design.forgets ? [] : [['タイマー', late ? '遅れている' : [...new Set(s.timers)].map(hour).join('と ') || 'なし']]),
        ['結果', s.blamed !== null ? `${hour(s.blamed)}に違反` : solved ? '達成' : 'まだ', lost ? 'bad' : solved && s.blamed === null ? 'good' : undefined],
      ] },
    ];
  },
};
