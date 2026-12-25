// What the reader sees on this page. The rules are in model.js, the player in docs/lab/player.js.
import { designs, home, model } from './model.js';

// The same story in both designs that copy to everybody.
const stopped = { 'a post is missing': '1,000 万人分のコピーが、途中で止まりました。どこまでコピーしたかは、どこにも残っていません。あなたのホームからは、A が投稿しなかったように見えます。' };

export const page = {
  subject: 'x', designs, model,
  stages: [
    {
      id: 'copy', name: '全員のホームにコピーする',
      text: '投稿を、フォロワー全員のホームにコピーしておきます。開くたびにデータベースから集めると遅いからです。',
      hint: '投稿を消したら、どうなるでしょう。',
      why: {
        'a deleted post is shown': 'A が消したのは、元の投稿です。コピーする作業にも、コピー先のホームにも、消されたことは伝わりません。',
        ...stopped,
      },
    },
    {
      id: 'check', name: '開いた時に確かめる',
      text: 'コピー先を全部回って消すのは大変です。開いた時に、消された投稿かどうかを確かめて外します。',
      hint: '1,000 万人分のコピーは、最後まで終わるでしょうか。',
      why: stopped,
    },
    {
      id: 'mixed', name: 'フォロワーが多い間はコピーしない',
      text: '1 つの投稿を 1,000 万回コピーするのは、時間がかかります。フォロワーが多い間はコピーせず、開いた時に、A の投稿の一覧から混ぜます。人数は、人気が出れば増え、冷めれば減ります。',
      hint: '投稿した後で、フォロワー数が変わったら？',
      why: {
        'a post is shown twice': '投稿した時はフォロワーが少なかったので、ホームにコピーしました。開く時には多いので、同じ投稿を混ぜました。コピーする側も混ぜる側も、その時の人数しか見ていません。',
        'a post is missing': 'フォロワーが多い時の投稿なので、ホームにはコピーしていません。その後でフォロワーが減ったり、一覧が途中から始まったりすると、一覧から混ぜることもありません。',
      },
    },
    {
      id: 'both', name: 'コピーと一覧を合わせる',
      text: 'コピーしなかった投稿があれば、フォロワーが減った後も、一覧を混ぜます。コピーと一覧の両方にある投稿は、1 回だけ出します。',
      hint: '一覧を失った後に、また投稿したら？',
      why: { 'a post is missing': '一覧は、2 つ目の投稿の 1 件だけから、また作られ始めました。ホームからは、全部そろった一覧に見えます。1 つ目が足りないことは、どこにも書いてありません。' },
    },
    {
      id: 'since', name: 'どこからそろっているかを書く',
      text: '一覧に、「この投稿から後は全部ある」と書いておきます。それより前は、データベースから読みます。',
      hint: 'もう一度、一覧を失ってから投稿させてください。',
      why: {},
    },
  ],
  moves: {
    'A posts': 'A が投稿する',
    'A deletes the first post': 'A が 1 つ目の投稿を消す',
    'A gets ten million followers': 'A のフォロワーが 1,000 万人になる',
    'most followers leave A': 'A のフォロワーが大きく減る',
    'the post is copied to V': '投稿があなたのホームにコピーされる',
    'the copying stops before V': 'あなたのホームにコピーする前に作業が止まる',
    'the list of A is lost': 'サーバーが壊れて、A の一覧を失う',
  },
  wrongs: {
    'a deleted post is shown': 'A が消した投稿を、あなたはまだ読めます。',
    'a post is shown twice': 'A の同じ投稿が、あなたのホームに 2 回出ます。',
    'a post is missing': 'A が投稿したのに、あなたのホームには出ません。',
  },
  fine({ posts, deleted }) {
    const left = posts - (deleted ? 1 : 0);
    if (!posts) return 'A はまだ投稿していないので、あなたのホームは空です。';
    if (!left) return 'A が消した投稿は、あなたのホームに出ません。';
    return `${deleted ? '残った' : 'A の'}投稿は、あなたのホームに 1 回${left > 1 ? 'ずつ' : 'だけ'}出ます。${deleted ? '消した投稿は出ません。' : ''}`;
  },
  promise: 'どの順番でも、A の投稿は、あなたのホームに 1 回ずつ出ます。消した投稿は出ません。',
  cards(s, design) {
    const { moves, wrong } = model(design);
    const over = s.posts > 0 && moves(s).every((m) => m.failure || m.outside);
    const good = over && !wrong(s) ? 'good' : undefined;
    const seen = home(s, design);
    const coming = (p) => s.sending.some((x) => x.post === p);
    const each = (cell) => [1, 2].map((p) => [`${p} つ目`, ...(p > s.posts ? ['—'] : cell(p))]);

    const posts = !s.posts ? 'まだない' : !s.deleted ? `${s.posts} つ` : s.posts > 1 ? '2 つ目だけ' : '消した';
    // What is mixed in when the home is opened. The same rule as home() in model.js.
    const mixed = !(design.both ? s.skipped : s.many) ? 'なし' : s.list && (s.whole || !design.since) ? '一覧' : 'データベース';
    return [
      { title: 'A', rows: [['投稿', posts], ['フォロワー', s.many ? '1,000 万人' : '少ない']] },
      { title: 'ホームのコピー', rows: each((p) => [s.copies.includes(p) ? 'コピーした' : coming(p) ? 'コピーの途中' : design.mixed ? 'コピーしない' : '止まった']) },
      ...(design.mixed ? [{ title: 'A の一覧', rows: [
        ...each((p) => [s.list?.includes(p) ? 'ある' : '失われた']),
        ...(design.since ? [['全部あるのは', s.list?.length ? `${s.list[0]} つ目から` : '—']] : []),
      ] }] : []),
      { title: 'あなたの画面', rows: [
        ...each((p) => {
          const times = seen.filter((x) => x === p).length;
          const right = times === (p === s.deleted ? 0 : 1);
          return [times > 1 ? '2 回出る' : times ? '出る' : coming(p) ? 'まだ' : '出ない', over && !right ? 'bad' : good];
        }),
        ...(design.mixed ? [['混ぜるもの', mixed]] : []),
      ] },
    ];
  },
};
