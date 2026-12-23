// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, lastIsGone, model } from './model.js';

export const page = {
  subject: 'google-calendar', designs, model,
  stages: [
    {
      id: 'moment', name: '世界の時計で保存する',
      text: 'この街の 9 時は、世界共通の時計（UTC）では 5 時です。その 5 時だけを保存して、画面に出す時に、街の時刻へ戻します。',
      hint: '国が夏時間をやめると、世界の 5 時は、街の何時になるでしょう。',
      why: { 'the meeting is at another hour': '保存したのは、世界の時計の時刻だけでした。それが街の何時に当たるかは、国の規則で変わります。「街の何時」と決めたことは、どこにも残っていませんでした。' },
    },
    {
      id: 'wall', name: '街の時刻のまま保存する',
      text: '「この街の 9 時」と、そのまま保存します。リマインダーは、鳴らす時刻を世界の時計に直して、先に予約しておきます。',
      hint: '先に予約しておいたリマインダーは、どうなるでしょう。',
      why: { 'the reminder comes at another hour': '会議は、決めた時刻のまま残りました。けれど、先に予約したリマインダーは、前の規則で計算した時刻のままです。計算し直す人が、いませんでした。' },
    },
    {
      id: 'again', name: '規則が変わったら、計算し直す',
      text: '新しい規則が届いたら、計算し直す係が動きます。予定を読み、リマインダーの時刻を計算して、予定ごと書き戻します。',
      hint: '係が読んでから書き戻すまでの間に、主催者が時刻を変えたら？',
      why: { 'a change is gone': '係が読んだのは、主催者が変える前の予定でした。直したかったのはリマインダーだけですが、予定ごと書き戻したので、主催者の変更も前に戻りました。' },
    },
    {
      id: 'locked', name: '読み書きの間、変更を待たせる',
      text: '係が読んでから書き戻すまで、ほかの変更を待たせます。ここからは、最後の回も決められます。その時刻は、世界の時計で保存します。',
      hint: '最後の回を決めてから、国が夏時間をやめたら？',
      why: { 'the last meeting is gone': '計算し直した会議は、世界の時計では 1 時間遅くなりました。最後の回として保存した時刻は、前の規則で計算したままです。7 月 26 日の会議は、それより後になったので、外れました。' },
    },
    {
      id: 'end', name: '最後の回も、街の時刻で保存する',
      text: '最後の回も、「7 月 26 日の、この街の 9 時」の形で保存します。会議と最後の回を、いつも街の時刻どうしで比べます。',
      hint: 'まだ間違える順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'the country ends summer time': '国が、夏時間をやめる',
    'the service takes the new rules': 'カレンダーに、新しい規則が届く',
    'the job reads the meeting': '係が、予定を読む',
    'the job computes it again and writes it back': '係が、計算し直して書き戻す',
    'the owner moves it to ten': '主催者が、10 時に変える',
    'the owner moves it to nine': '主催者が、9 時に戻す',
    'the owner ends the series': '主催者が、7 月 26 日を最後にする',
  },
  wrongs: {
    'the meeting is at another hour': 'カレンダーを見た人が、1 時間早く来てしまいます。',
    'the reminder comes at another hour': '会議の 1 時間前に、「始まります」と呼ばれてしまいます。',
    'a change is gone': '主催者が変えたはずの時刻が、元に戻っています。',
    'the last meeting is gone': '7 月 26 日の会議が、だれのカレンダーにもありません。',
  },
  fine: ({ wanted }) => `会議もリマインダーも、主催者が決めた ${wanted.hour} 時です。${wanted.ended ? '最後の回も、7 月 26 日のままです。' : ''}`,
  promise: 'どの順番でも、会議も、リマインダーも、最後の回も、主催者が決めたとおりです。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const { wanted, meeting, copy } = s;
    const over = s.changes + s.edits > 0 && moves(s).every((m) => m.failure || m.outside);
    const good = over && !wrong(s) ? 'good' : undefined;
    const tone = (right) => (over && !right ? 'bad' : good);
    const town = (hour) => `街の ${hour} 時`;
    const plan = design.wall ? meeting.hour : meeting.moment + s.rules;    // the first design knows the moment only
    const rings = meeting.moment + s.country;
    const job = copy ? (copy.hour === meeting.hour ? '予定を読んだ' : '前の予定を持つ') : s.todo ? 'これから直す' : s.rules === 4 ? '待っている' : '直し終えた';
    const gone = lastIsGone(meeting, design);
    return [
      { title: 'いまの様子', rows: [['街の夏時間', s.country === 4 ? 'あり' : 'なし'], design.again ? ['計算し直す係', job] : ['カレンダーの規則', s.rules === 4 ? '夏時間あり' : '夏時間なし']] },
      { title: '会議の時刻', rows: [['主催者が決めた', town(wanted.hour)], ['カレンダーでは', town(plan), tone(plan === wanted.hour)]] },
      { title: 'リマインダー', rows: [['鳴る時刻', town(rings), tone(rings === wanted.hour)], ['世界の時計では', `${meeting.moment} 時`]] },
      // A meeting every Monday. The last one is on the 26th, unless it was dropped.
      ...(design.ends ? [{ title: '最後の回', rows: [['主催者が決めた', wanted.ended ? '7 月 26 日' : '—'], ['カレンダーでは', meeting.end === null ? '—' : gone ? '7 月 19 日' : '7 月 26 日', wanted.ended ? tone(!gone) : undefined]] }] : []),
    ];
  },
};
