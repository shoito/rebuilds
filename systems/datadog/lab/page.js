// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const part = { intake: '受け取る係', alerts: '知らせる係', watcher: '外の見張り', road: '電話までの道', phone: '電話のサービス' };

export const page = {
  subject: 'datadog', designs, model,
  stages: [
    {
      id: 'own', name: '自分で自分を見張る',
      text: 'データを受け取る係と、知らせる係がいます。受け取る係が止まると、データが来なくなるので、知らせる係が当番の電話を鳴らします。',
      hint: '知らせる係が止まったら、だれが電話を鳴らすでしょう。',
      why: { 'nobody knows': '「止まった」と知らせるのも、止まった係の仕事でした。だから、電話は鳴りません。鳴らない電話は、何も起きていない日と同じに見えます。' },
    },
    {
      id: 'outside', name: '外から見張る',
      text: '別の場所に、見張りを置きます。見張りは毎分、試しのデータを送り、その知らせが返ってくるかを見ます。返らなければ、当番の電話を鳴らします。',
      hint: '見張りも、止まることがあります。',
      why: { 'nobody knows': '見張りが止まっていました。見張りがいなければ、知らせが返らないことに、だれも気づきません。見張りが止まったことも、だれにも見えていませんでした。' },
    },
    {
      id: 'silence', name: '合図が途切れたら鳴らす',
      text: '見張りは、無事なら毎分、合図を送ります。合図が途切れたら警報が鳴り、電話までの道を通って当番に届きます。見張りが止まっても、途切れるので鳴ります。',
      hint: '警報は、道を通らないと電話に届きません。',
      why: { 'nobody knows': '警報は鳴りました。けれど、電話までの道が切れていたので、当番には届きません。道が切れたことも、だれにも見えていませんでした。' },
    },
    {
      id: 'far', name: '道の先で、合図を待つ',
      text: '合図を、道の先にある、電話をかけるサービスまで送ります。届かなければ、見張りと道のどちらが止まっていても、電話のサービスが当番を呼びます。',
      hint: 'まだ、だれも見ていないものが 1 つあります。',
      why: { 'nobody knows': '合図を待つ電話のサービスが、止まっていました。待つ相手がいなければ、合図が途切れても、だれも気づきません。見張る機械をいくつ足しても、最後の 1 つは、だれも見ていません。' },
    },
    {
      id: 'person', name: '毎朝、人が電話を待つ',
      text: '毎朝 10 時に、試しの電話を鳴らします。当番の人は、その時刻に鳴ることを知っています。鳴らなければ、自分で調べて直します。',
      hint: '電話のサービスを止めてから、朝まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'a minute passes': '1 分たつ',
    'the morning comes': '朝 10 時になる',
    'the person repairs it': '当番の人が、全部直す',
    'the intake stops': '受け取る係が止まる',
    'the alerts stop': '知らせる係が止まる',
    'the watcher stops': '外の見張りが止まる',
    'the road is cut': '電話までの道が切れる',
    'the phone service stops': '電話のサービスが止まる',
  },
  wrongs: { 'nobody knows': '監視が止まっているのに、当番の人は知りません。' },
  fine({ down }) {
    const off = Object.keys(down).filter((p) => down[p]);
    return off.length ? `監視は動いています。ただし、${off.map((p) => part[p]).join('と')}が使えないことには、だれも気づいていません。` : '当番の人が気づいて、直しました。';
  },
  promise: 'どの順番で止まっても、次の朝 10 時までには、当番の人が気づきます。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = Object.values(s.stopped).some(Boolean) && moves(s).every((m) => m.failure || m.outside);
    const bad = over && wrong(s);
    const off = Object.values(s.down).some(Boolean);
    const works = (p) => [part[p], s.down[p] === undefined ? '—' : s.down[p] ? (p === 'road' ? '切れている' : '止まっている') : (p === 'road' ? '通じている' : '動いている'), bad && s.down[p] ? 'bad' : undefined];
    const knows = s.told ? '知っている' : off ? '知らない' : over ? '直した' : 'なし';
    return [
      { title: '監視', rows: [works('intake'), works('alerts')] },
      { title: 'その外側', rows: [works('watcher'), works('road')] },
      { title: '当番の人', rows: [works('phone'), ['監視の異常', knows, bad ? 'bad' : over && !off ? 'good' : undefined]] },
    ];
  },
};
