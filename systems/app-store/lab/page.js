// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

export const page = {
  subject: 'app-store', designs, model,
  stages: [
    {
      id: 'shelf', name: '棚から外す',
      text: '止めると決めたら、ストアの棚から外します。もう、だれも新しく入れられません。',
      hint: '先に入れた人は、どうなるでしょう。',
      why: { 'the harmful app still runs': '棚から外して変わるのは、ストアの中だけです。先に入れていた端末には、何も伝わりません。' },
    },
    {
      id: 'message', name: 'すべての端末に 1 回知らせる',
      text: '先に入れていた端末も止まるように、すべての端末に「止めて」と知らせます。取り消すときは「戻して」と知らせます。どちらも、送るのは 1 回だけです。',
      hint: '通知が来た時、圏外だったら？',
      why: {
        'the harmful app still runs': '「止めて」が送られた時、端末は圏外でした。送るのは 1 回だけなので、電波が戻っても、もう来ません。端末は、止めると決まったことを知らないままです。',
        'the freed app cannot be used': '「止めて」は届きましたが、「戻して」が送られた時は圏外でした。送るのは 1 回だけなので、電波が戻っても、もう来ません。端末は、取り消されたことを知らないままです。',
      },
    },
    {
      id: 'list', name: '一覧を取りに来てもらう',
      text: '止めるものを、1 枚の一覧に書いておきます。端末は、ときどき一覧を取りに来て、そのとおりにします。圏外だった端末も、後から追いつけます。',
      hint: '決める前の一覧と、決めた後の一覧が、両方とも途中にあったら？',
      why: {
        'the phone forgot the stop': '「止める」の一覧が届いた後で、先に頼んでいた古い一覧が届きました。端末には、どちらが新しいか分かりません。次に取りに行くまで、後から届いた方に従います。',
        'the freed app cannot be used': '取り消した後の一覧が届いた後で、先に頼んでいた古い一覧が届きました。端末には、どちらが新しいか分かりません。次に取りに行くまで、後から届いた方に従います。',
      },
    },
    {
      id: 'numbered', name: '一覧に番号を付ける',
      text: '端末は、手元より小さい番号の一覧を使いません。東京のストアが災害で止まったら、大阪が引き継ぎ、自分の控えと、最後に配られた一覧の、どちらかにある停止を全部配ります。',
      hint: '大阪の控えは、少し遅れています。停止を取り消した直後に、東京が止まったら？',
      why: { 'the freed app cannot be used': '大阪の控えに届いていたのは、止めたことまでで、取り消したことはまだ届いていませんでした。大阪は、控えに残っていた停止を配りました。番号は新しいので、端末はそのとおりに止めます。' },
    },
    {
      id: 'base', name: '最後に配った一覧から始める',
      text: '大阪が最初に配る一覧は、東京が最後に配った一覧と、同じ中身にします。変えるのは、番号だけです。控えは、その一覧に合わせて直します。',
      hint: 'さっきと同じ所で、東京を止めてください。',
      why: {},
    },
  ],
  moves: {
    'you get the app': 'あなたがアプリを入れる',
    'people stop the app': 'ストアがアプリを止めると決める',
    'people take it back': 'ストアが停止を取り消す',
    'the message arrives': '通知が端末に届く',
    'the phone goes out of range': '端末が圏外に入る',
    'the phone is back in range': '端末が圏外から戻る',
    'the phone asks for the list': '端末が一覧を取りに行く',
    'the list arrives': '一覧が端末に届く',
    'the older list arrives': '先に頼んだ古い一覧が端末に届く',
    'the copy in Osaka gets one change': '大阪の控えに変更が 1 つ反映される',
    'Tokyo stops and Osaka takes over': '東京が止まり、大阪が引き継ぐ',
  },
  wrongs: {
    'the harmful app still runs': '止めたはずのアプリが、あなたの端末で動き続けます。',
    'the phone forgot the stop': '一度止まったアプリが、あなたの端末でまた動きます。',
    'the freed app cannot be used': '停止は取り消されたのに、あなたの端末では、アプリを使えません。',
  },
  fine({ stopped, turns, phone }) {
    if (!phone.app) return stopped ? 'アプリは棚にないので、あなたの端末には入りません。' : '停止は取り消され、アプリは棚に戻りました。';
    if (stopped) return 'アプリは、あなたの端末で止まっています。';
    return turns ? '停止は取り消され、あなたの端末でアプリを使えます。' : 'ストアはまだ何も止めていないので、アプリはふつうに使えます。';
  },
  promise: 'どの順番でも、新しい一覧を受け取った端末は、ストアが最後に決めたとおりになります。止めたアプリは止まり、取り消したアプリは使えます。',
  cards(s, design) {
    const { stopped, turns, out, copy, osaka, phone, air } = s;
    const { moves, wrong } = model(design);
    const over = turns > 0 && moves(s).every((m) => m.failure || m.outside);
    const says = (x) => (design.message ? (x.stop ? '止めて' : '戻して') : x.stop ? '止める' : '止めない');
    const number = (x) => `${x.no.toLocaleString('ja')} 番`;
    const coming = [0, 1].map((i) => [air[i] && design.numbers ? number(air[i]) : `${i + 1} つ目`, air[i] ? says(air[i]) : '—']);
    return [
      { title: 'ストア', rows: [
        ['決めたこと', !turns ? 'まだない' : stopped ? '停止' : '取り消し'],
        ...(design.list ? [[design.numbers ? `一覧 ${number(out)}` : '一覧', says(out), out.stop !== stopped ? 'bad' : undefined]] : design.message ? [] : [['棚', out.stop ? 'ない' : 'ある']]),
      ] },
      ...(design.numbers ? [{ title: '大阪', rows: [['役目', osaka ? '引き継いだ' : '待機'], [`控え ${number(copy)}`, says(copy)]] }] : []),
      ...(design.message || design.list ? [{ title: design.list ? '途中の一覧' : '途中の通知', rows: coming }] : []),
      { title: 'あなたの端末', rows: [
        ['アプリ', !phone.app ? '入っていない' : phone.stop ? '止まる' : '動く', over ? (wrong(s) ? 'bad' : 'good') : undefined],
        ...(design.list ? [[design.numbers ? `手元の ${number(phone)}` : '手元の一覧', says(phone)]] : []),
        ...(design.message || design.list ? [['電波', phone.on ? '届く' : '圏外']] : []),
      ] },
    ];
  },
};
