// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, model } from './model.js';

const note = { asked: '依頼を受けた', sent: '送った', refused: '署名できない' };

export const page = {
  subject: 'coinbase', designs, model,
  stages: [
    {
      id: 'again', name: '返事がなければ、もう一度送る',
      text: '取引を流し、ブロックに入れば確定です。返事がなければ、新しい取引を作って流します。',
      hint: '送れたかどうかが、会社に分からないようにしてください。',
      why: { 'sent twice': '取引 A は、消えたように見えただけでした。取引 A と B は別々のコインを使うので、どちらもブロックに入れます。' },
    },
    {
      id: 'same', name: '同じ取引をそのまま再送する',
      text: '返事が来なければ、署名した取引 A をもう一度流します。同じ取引は、何度流しても 1 回しか入りません。',
      hint: '今度は、1 回も届かないようにしてください。',
      why: {
        'never arrives': 'みんなが急いで手数料を上げたので、安い取引 A は後回しのままです。同じ取引を何度流しても、手数料は変わりません。',
        'sent twice': '大阪の記録には、取引 A を送ったことがまだ反映されていませんでした。大阪は「まだ送っていない」と判断し、別のコインで取引 B を作りました。',
      },
    },
    {
      id: 'raise', name: '同じコインのまま、手数料だけを上げる',
      text: '詰まったら、手数料を上げた取引 A+ を作ります。A と同じコインを使うので、ブロックに入れるのは A と A+ のどちらか 1 つだけです。',
      hint: '会社の記録は、東京にあります。大阪の控えは、少し遅れて更新されます。',
      why: { 'sent twice': '大阪の記録には、取引 A を送ったことがまだ反映されていませんでした。大阪は「まだ送っていない」と判断し、別のコインで取引 B を作りました。' },
    },
    {
      id: 'both', name: '両方の記録に書けてから、送る',
      text: '署名した取引は、東京と大阪の両方の記録に書けてから流します。大阪が引き継いだら、まず記録を読み、あれば同じ取引を続けます。',
      hint: 'まだ失敗する順番があるでしょうか。',
      why: {},
    },
  ],
  moves: {
    'Tokyo signs and sends A': '東京が署名して、取引 A を流す',
    'Tokyo is refused': '東京はもう署名できない',
    'the copy catches up': '大阪の控えが東京に追いつく',
    'the network answers': 'ネットワークから「受け取った」と返事が来る',
    'the answer is lost': '返事が途中で消える',
    'nobody answers, so send again': '返事がないので、もう一度送る',
    'fees go up': '急に混み、手数料の相場が上がる',
    'raise the fee, same coins': '手数料を上げた取引 A+ を流す',
    'it is stuck, so send another': '詰まったので、新しい取引 B を流す',
    'the rush is over': '混み合いが収まる',
    'Tokyo stops': '東京のデータセンターが止まる',
    'Osaka takes over': '大阪が仕事を引き継ぐ',
    'Osaka signs and sends B': '大阪が署名して、取引 B を流す',
    'A enters a block': '取引 A がブロックに入る',
    'A+ enters a block': '取引 A+ がブロックに入る',
    'B enters a block': '取引 B がブロックに入る',
  },
  wrongs: {
    'sent twice': '0.5 BTC を 2 回送りました。取り返せません。',
    'never arrives': '0.5 BTC は、いつまでも届きません。',
  },
  fine: () => '0.5 BTC が 1 回だけ届きました。',
  promise: 'どの順番でも、0.5 BTC は 1 回だけ届きます。',
  cards(s, design) {
    const twice = s.block.length > 1;
    const list = (all) => all.length ? all.join(' と ') : 'なし';
    const waiting = s.sent.filter((t) => !s.block.some((b) => b[0] === t[0]));
    const osaka = s.osaka || s.copy;
    const behind = !s.osaka && s.copy !== s.tokyo && !s.record;
    return [
      { title: '東京', rows: [
        ['動いているか', !s.up ? '止まった' : s.osaka ? '切り離された' : '動いている', s.up ? undefined : 'bad'],
        ['記録', note[s.tokyo]],
      ] },
      { title: '大阪', rows: [
        ['役目', s.osaka ? '引き継いだ' : '待機'],
        ['記録', design.both && s.record ? note.sent : note[osaka], behind ? 'bad' : undefined],
      ] },
      { title: 'ネットワーク', rows: [
        ['待っている取引', list(waiting)],
        ['手数料', s.fees === 'high' ? '高い（A は後回し）' : 'ふつう', s.fees === 'high' ? 'bad' : undefined],
      ] },
      { title: '受け取る人', rows: [
        ['確定した取引', list(s.block)],
        ['届いた額', `${(s.block.length * 0.5).toFixed(1)} BTC`, twice ? 'bad' : s.block.length ? 'good' : undefined],
      ] },
    ];
  },
};
