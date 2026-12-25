// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const part = { intake: '受信サーバー', alerts: '通知サーバー', watcher: '外の監視', road: '電話までの経路', phone: '電話のサービス' };

export const page = {
  subject: 'datadog', designs, model,
  stages: [
    {
      id: 'own', name: '自分で自分を監視する',
      text: 'データを受け取る受信サーバーと、異常を知らせる通知サーバーがあります。受信サーバーが止まると、データが来なくなるので、通知サーバーが当番の電話を鳴らします。',
      hint: '通知サーバーが止まったら、だれが電話を鳴らすでしょう。',
      why: { 'nobody knows': '「止まった」と知らせるのも、止まった通知サーバーの仕事でした。だから、電話は鳴りません。当番から見ると、何も起きていない日と区別がつきません。' },
    },
    {
      id: 'outside', name: '外から監視する',
      text: '別の場所に、監視を置きます。監視は毎分、テスト用のデータを送り、その通知が返ってくるかを確かめます。返らなければ、当番の電話を鳴らします。',
      hint: '監視も、止まることがあります。',
      why: { 'nobody knows': '監視が止まっていました。監視が動いていなければ、通知が返らないことに、だれも気づきません。監視が止まったこと自体も、だれも知りませんでした。' },
    },
    {
      id: 'silence', name: '合図が途切れたら鳴らす',
      text: '監視は、無事なら毎分合図を送ります。合図が途切れたら警報が鳴り、電話までの経路を通って当番に届きます。監視が止まっても、途切れるので鳴ります。',
      hint: '警報は、その経路を通らないと電話に届きません。',
      why: { 'nobody knows': '警報は鳴りました。しかし、電話までの経路が切れていたので、当番には届きません。経路が切れたことも、だれも知りませんでした。' },
    },
    {
      id: 'far', name: '経路の先で合図を待つ',
      text: '合図を、経路の先にある、電話をかけるサービスまで送ります。届かなければ、監視と経路のどちらに原因があっても、電話のサービスが当番を呼び出します。',
      hint: 'まだ、だれも見ていないものが 1 つあります。',
      why: { 'nobody knows': '合図を待つ電話のサービスが、止まっていました。待つ側が動いていなければ、合図が途切れても、だれも気づきません。監視する仕組みをいくつ足しても、最後の 1 つは、だれも見ていません。' },
    },
    {
      id: 'person', name: '毎朝、人が電話を待つ',
      text: '毎朝 10 時に、テストの電話を鳴らします。当番の人は、その時刻に鳴ることを知っています。鳴らなければ、自分で調べて直します。',
      hint: '電話のサービスを止めてから、朝まで進めてください。',
      why: {},
    },
  ],
  moves: {
    'a minute passes': '1 分たつ',
    'the morning comes': '朝 10 時になる',
    'the person repairs it': '当番の人が全部直す',
    'the intake stops': '受信サーバーが止まる',
    'the alerts stop': '通知サーバーが止まる',
    'the watcher stops': '外の監視が止まる',
    'the road is cut': '電話までの経路が切れる',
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
