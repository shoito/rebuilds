import { explore } from '../../../docs/lab/explore.js';
import { designs, model } from './model.js';
import { clock, run } from './timeline.js';

const $ = (s) => document.querySelector(s);
const event = (name, step) => window.gtag?.('event', name, { subject: 'stripe', step });
const design = (id) => designs.find((d) => d.id === id);

// What the reader can move. `rest` is a place where it does no harm.
const troubles = {
  cut: { name: '通信が切れる', rest: 0, width: clock.cut },
  stop: { name: 'サーバーが止まる', rest: 4, width: 0 },
  cancel: { name: '取り消しを押す', rest: 60, width: 0 },
};
const firstPlace = 36;                    // where the cut waits when the page opens, with its name beside it
const stages = [
  {
    id: 'plain', add: 'cut',
    name: '工夫なし：返事がなければ「失敗」と言う',
    text: '返事が来ないと、画面に「失敗しました」と出ます。客は、もう一度払います。',
    why: '行きで切れたなら、カード会社に届いていないので、「失敗」で合っています。帰りで切れたときは、もう承認されています。決済サービスからは、どちらも「返事が来ない」としか見えません。',
  },
  {
    id: 'written', add: 'stop',
    name: '工夫 1：「失敗」と言わず、あとで聞く',
    text: '「確認中」と出して、カード会社に結果を聞きます。通信が切れても、もう失敗しません。今度は、「停止」を動かして、決済サービスのサーバーを止めてください。',
    why: '返事を待っていたサーバーが止まると、代わりのサーバーは、待っていた支払いがあることを知りません。聞き方は決めたのに、だれが聞き始めるかを決めていませんでした。',
  },
  {
    id: 'swept', add: 'cancel',
    name: '工夫 2：止まった支払いを探しに行く',
    text: '止まったままの支払いがないかを、ときどき定期チェックます。サーバーが止まっても、もう失敗しません。今度は、「取り消す」を動かしてください。',
    why: '送ってから返事が来るまで、記録は「支払い前」のままです。だから、取り消しを受け付けてしまいます。そのあとに承認が届きます。何も壊れていないのに起きる失敗です。',
  },
  {
    id: 'both', add: null,
    name: '工夫 3：送る前に「処理中」と書く',
    text: '処理中の間は、取り消しを断ります。3 つとも動かして、壊してみてください。',
    why: '',
  },
];
const last = 64;
const places = Array.from({ length: last * 2 + 1 }, (_, i) => i / 2);
// Neighbouring places that fail, as [first, last].
const runs = (strip) => strip.reduce((list, b, i) => { if (b) strip[i - 1] ? (list.at(-1)[1] = i) : list.push([i, i]); return list; }, []);
const strips = stages.map((s) => Object.fromEntries(Object.keys(troubles).map((k) => [k, places.map((t) => Boolean(run(design(s.id), { [k]: t }).wrong))])));

let stage = 0;
let at = {};                              // where each trouble is now
let newest = 'cut';
let painted = stages.map(() => ({}));     // how many places of each strip are shown
let broke = stages.map(() => false);
let sweeping = false;
let touched = false;

const svg = $('.dia svg');
const tools = () => stages.slice(0, stage + 1).map((s) => s.add).filter(Boolean);
const yen = (n) => `${n.toLocaleString('ja')} 円`;

// The same thing said in full and shorter, for the narrow blocks of the picture.
const words = { requires_confirmation: ['支払い前', '前'], processing: ['処理中'], succeeded: ['支払い済み', '済み'], requires_payment_method: ['失敗'], canceled: ['取り消し', '取消'] };
const lines = {
  pay: ['払う'],
  wait: ['お待ちください', 'お待ち…'],
  asking: ['結果を確認しています', '確認中'],
  done: ['お支払いが済みました', '済みました', '済み'],
  failed: ['失敗しました。もう一度お試しください', '失敗しました', '失敗'],
  canceled: ['取り消しました', '取り消し', '取消'],
};

// What the customer reads, one line after another, each with its time.
function said(r) {
  const list = [[-1, lines.pay]];
  const say = (t, line) => list.at(-1)[1] !== line && list.push([t, line]);
  const asking = (s) => s.tries.some((t) => t.state === 'unknown');
  for (const e of r.log) {
    const turned = e.before.status !== e.after.status && e.after.status;
    if (e.name === 'pay') say(e.t, lines.wait);
    else if (turned === 'canceled') say(e.t, lines.canceled);
    else if (turned === 'succeeded') say(e.t, lines.done);
    else if (turned === 'requires_payment_method' || (e.name === 'sweep' && !asking(e.after))) say(e.t, lines.failed);
    else if (asking(e.after) && e.after.status === 'processing') say(e.t, lines.asking);
  }
  return list;
}

function draw(r) {
  const has = (k) => tools().includes(k);
  const width = $('.dia').clientWidth;
  const pad = 6;
  const x = (t) => pad + (t / clock.end) * (width - 2 * pad);
  // Rows from top to bottom. A row for a trouble opens when the reader gets it.
  const y = {}; let top = 18;
  y.screen = top; top += 24;
  y.cancel = top + 4; top += has('cancel') ? 58 : 34;
  y.record = top; top += 24;
  y.stop = top + 4; top += has('stop') ? 42 : 6;
  y.cut = top; top += 50;
  top += 22; y.bank = top; top += 48;
  $('.dia').style.height = `${top}px`;

  const parts = [];
  const line = (x1, y1, x2, y2, color, extra = '') => parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2" ${extra}/>`);
  const text = (tx, ty, s, extra = '') => parts.push(`<text x="${tx}" y="${ty}" font-size="12" ${extra}>${s}</text>`);
  // `clear` hides the lines that pass behind a name, down to the row below it.
  const label = (ty, s, clear = 0) => {
    if (clear) parts.push(`<rect x="${pad}" y="${ty - 12}" width="${s.length * 12 + 4}" height="${clear}" fill="#fff"/>`);
    text(pad, ty, s, 'font-weight="700" fill="var(--muted)"');
  };
  // A row of blocks, each from its time to the next. What comes after the end of the picture is pulled in behind a gap.
  const blocks = (ty, list, look) => list.forEach(([t, said], i) => {
    const late = (v) => (v > clock.end - 11 ? clock.end - 11 : v);
    const next = i + 1 < list.length ? late(list[i + 1][0]) : clock.end;
    const from = x(Math.max(0, late(t))) + (t > clock.end - 11 ? 7 : 0), to = x(next);
    if (to <= from) return;
    const c = look(i);
    parts.push(`<rect x="${from + 0.5}" y="${ty + 0.5}" width="${Math.max(1, to - from - 1)}" height="23" rx="3" fill="${c.fill}" stroke="${c.edge ?? 'none'}"/>`);
    const fits = said.find((s) => s.length * 12 + 8 <= to - from);
    if (fits) text(from + 6, ty + 16.5, fits, `font-weight="700" fill="${c.ink}"`);
    if (t > clock.end - 11) parts.push(`<path d="M${from - 6} ${ty + 20}l3 -16m1 16l3 -16" stroke="var(--muted)" stroke-width="1.5" fill="none"/>`);
  });

  const screen = said(r);
  const record = [[-1, words.requires_confirmation]];
  for (const e of r.log) if (words[e.after.status] !== record.at(-1)[1]) record.push([e.t, words[e.after.status]]);
  const bad = Boolean(r.wrong);
  const calm = { fill: '#eef2f7', ink: 'var(--ink)' };
  const dark = { fill: 'var(--navy)', ink: '#fff' };
  const red = { fill: 'var(--red)', ink: '#fff' };

  // Money the card company has set aside, and the lines between the server and the card company.
  const mid = y.cut + 25;
  for (const e of r.log.filter((v) => v.name === 'pay')) line(x(e.t), y.screen + 24, x(e.t), y.record, 'var(--navy)');
  for (const t of r.trips) {
    const color = t.ask ? 'var(--green)' : 'var(--navy)';
    const [y1, y2] = t.down ? [y.record + 24, y.bank] : [y.bank, y.record + 24];
    if (!t.lost) {
      // An answer that nobody waits for ends in a cross at the server's door.
      const heard = t.down || (t.ask ? !t.deaf : r.log.some((e) => e.name === 'answer' && e.i === t.i));
      line(x(t.from), y1, x(t.from + clock.travel), y2, heard ? color : 'var(--red)', heard ? '' : 'stroke-dasharray="5 4"');
      if (!heard) parts.push(cross(x(t.from + clock.travel), y2 + 7));
    } else {
      const xm = x(t.from + clock.travel / 2);
      line(x(t.from), y1, xm, mid, 'var(--red)', 'stroke-dasharray="5 4"');
      parts.push(cross(xm, mid));
    }
  }
  // An answer reaches the screen only if it changes the record.
  for (const e of r.log.filter((v) => ['answer', 'ask the bank'].includes(v.name) && v.before.status !== v.after.status)) line(x(e.t), y.record, x(e.t), y.screen + 24, e.name === 'answer' ? 'var(--navy)' : 'var(--green)');

  blocks(y.screen, screen, (i) => (i === 0 ? { fill: '#fff', ink: 'var(--navy)', edge: 'var(--navy)' } : i < screen.length - 1 ? calm : bad ? { fill: '#fff', ink: 'var(--red)', edge: 'var(--red)' } : dark));
  blocks(y.record, record, (i) => (i && i === record.length - 1 ? { fill: '#dfe7f1', ink: 'var(--ink)' } : calm));
  const holds = r.log.filter((e) => e.name === 'bank approves');
  line(x(0), y.bank, x(clock.end), y.bank, 'var(--ink)');
  holds.forEach((e, i) => blocks(y.bank + 1 + i * 24, [[e.t, [yen(8000), '']]], () => (bad && (i || holds.length === 1) ? red : dark)));

  label(13, '客の画面');
  label(y.record - 6, '決済サービスの記録', 18);
  label(y.bank - 7, 'カード会社', 16);

  // The things the reader moves.
  const band = (k, ty) => painted[stage][k] && parts.push(`<rect x="${x(0)}" y="${ty}" width="${x(last) - x(0)}" height="6" fill="var(--grid)"/>`, ...runs(strips[stage][k].slice(0, painted[stage][k])).map(([a, b]) => {
    const [from, to] = [places[a] - 0.25, places[b] + 0.25].map((v) => x(v + troubles[k].width / 2));
    return `<rect x="${from}" y="${ty}" width="${to - from}" height="6" fill="var(--red)"/>`;
  }));
  const arrows = (cx, cy, gap) => `<path d="M${cx - gap} ${cy - 5}l-5 5l5 5M${cx + gap} ${cy - 5}l5 5l-5 5" stroke="#fff" stroke-width="2.2" fill="none"/>`;
  const pill = (k, ty, s, tip) => {
    const cx = x(at[k]), w = 64, px = Math.min(Math.max(cx - w / 2, 0), width - w);
    parts.push(`<g class="h-${k}"><path d="M${cx - 6} ${tip < 0 ? ty + 1 : ty + 27}l6 ${tip * 7}l6 ${-tip * 7}z" fill="var(--dark)"/><rect class="body" x="${px}" y="${ty}" width="${w}" height="28" rx="14" fill="var(--dark)"/><text x="${px + w / 2}" y="${ty + 18.5}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${s}</text></g>`);
  };
  if (has('cut')) {
    const a = x(at.cut), b = x(at.cut + clock.cut);
    parts.push(`<g class="h-cut"><rect class="body" x="${a}" y="${y.cut + 4}" width="${b - a}" height="42" rx="6" fill="var(--dark)"/>${arrows((a + b) / 2, mid, 5)}</g>`);
    if (!touched) text(b + 8, mid + 4.5, '← 通信の切れ目', 'font-weight="700" fill="var(--ink)"');
    band('cut', y.cut + 49);
  }
  if (has('stop')) { pill('stop', y.stop + 6, '停止', -1); band('stop', y.stop + 36); }
  if (has('cancel')) { pill('cancel', y.cancel, '取り消す', -1); band('cancel', y.cancel + 30); }
  svg.innerHTML = parts.join('');

  for (const [k, t] of Object.entries(troubles)) {
    const input = $(`#${k}`);
    input.hidden = !has(k);
    if (input.hidden) continue;
    const thumb = Math.max(t.width ? x(t.width) - x(0) : 0, 56);
    const half = t.width ? (x(t.width) - x(0)) / 2 : 0;
    input.style.left = `${x(0) + half - thumb / 2}px`;
    input.style.width = `${x(last) - x(0) + thumb}px`;
    input.style.top = `${{ cut: y.cut, stop: y.stop, cancel: y.cancel - 6 }[k]}px`;
    input.style.setProperty('--thumb', `${thumb}px`);
  }
}
const cross = (cx, cy) => `<path d="M${cx - 6} ${cy - 6}l12 12m0 -12l-12 12" stroke="var(--red)" stroke-width="3" fill="none"/>`;

function verdict(r) {
  const held = r.end.tries.filter((t) => t.held).length;
  const saw = (name) => r.log.some((e) => e.name === name);
  if (r.wrong) {
    if (held > 1) return `失敗。${yen(8000)}のチケット 1 枚に、${yen(8000 * held)}払っています。`;
    if (r.end.status === 'canceled') return `失敗。取り消したのに、${yen(8000)}がカードに残っています。`;
    if (held) return `失敗。${yen(8000)}を払ったのに、画面は「お待ちください」のままです。`;
    return '失敗。まだ払えていないのに、画面は「お待ちください」のままです。';
  }
  if (!held) return '成功。取り消しました。カードには何も請求されていません。';
  if (r.end.tries.length > 1) return '成功。届いていなかったので、もう一度払いました。';
  if (saw('ask the bank')) return '成功。返事は来ませんでしたが、聞いたら払えていました。';
  const refused = r.log.find((e) => e.name === 'refused');
  if (refused && refused.before.status === 'processing') return '成功。送っている間の取り消しは、断りました。';
  return `成功。${yen(8000)}を 1 回だけ払いました。`;
}

function show() {
  const r = run(design(stages[stage].id), Object.fromEntries(tools().map((k) => [k, at[k]])));
  const text = verdict(r);
  const el = $('#verdict');
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('ng', Boolean(r.wrong));
  const read = said(r).slice(1);
  $('#said').innerHTML = read.map(([, s], i) => `<li${i + 1 < read.length ? ' class="old"' : ''}>${s[0]}</li>`).join('') || '<li class="old">まだ何も出ていません</li>';
  const held = r.end.tries.filter((t) => t.held).length;
  $('#bill').innerHTML = Array.from({ length: held }, (_, i) => `<li${r.wrong && (i || held === 1) ? ' class="lost"' : ''}><span>チケット</span><b>${yen(8000)}</b></li>`).join('') || '<li class="old">何も請求されていません</li>';

  if (r.wrong && !sweeping && touched && !broke[stage]) { broke[stage] = true; event('lab_break', stage); }
  for (const k of Object.keys(troubles)) { const input = $(`#${k}`); input.value = at[k]; input.setAttribute('aria-valuetext', text); }
  const swept = tools().filter((k) => painted[stage][k] === places.length);
  const count = !sweeping && swept.length ? `${swept.length > 1 ? '1 つずつ動かして、' : ''}${swept.length * places.length} か所を試しました。失敗は ${swept.reduce((n, k) => n + strips[stage][k].filter(Boolean).length, 0)} か所でした。` : '';
  $('#why').hidden = !(count || broke[stage]);
  $('#why').textContent = count + (broke[stage] ? stages[stage].why : '');
  $('#sweep').disabled = sweeping;
  $('#next').classList.toggle('go', broke[stage] || Boolean(swept.length));
  draw(r);
}

function rest() { at = Object.fromEntries(Object.entries(troubles).map(([k, t]) => [k, k === 'cut' && !stage ? firstPlace : t.rest])); }

function go(to) {
  stage = to;
  newest = stages[stage].add ?? 'cut';
  rest();
  $('#name').textContent = stages[stage].name;
  $('#text').textContent = stages[stage].text;
  $('#next').textContent = stage < stages.length - 1 ? stages[stage + 1].name.replace('：', ' へ：') : 'はじめに戻る';
  document.querySelectorAll('.tabs button').forEach((b, i) => (i === stage ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  show();
}

// Move the newest trouble over every place and paint where it fails. In the last stage, all three, one after another.
async function sweep() {
  touched = sweeping = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const k of stages[stage].add ? [stages[stage].add] : tools()) {
    rest();
    for (let i = 0; i < places.length; i += 1) {
      at[k] = places[i];
      painted[stage][k] = i + 1;
      if (!still) { show(); await new Promise((done) => setTimeout(done, stages[stage].add ? 14 : 7)); }
    }
    const bad = strips[stage][k].map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
    at[k] = bad.length ? places[bad[Math.floor(bad.length / 2)]] : troubles[k].rest;
    if (bad.length) broke[stage] = true;
  }
  sweeping = false;
  event('lab_sweep', stage);
  show();
}

$('.tabs').innerHTML = stages.map((s, i) => `<button type="button" aria-label="${s.name}">${i ? `工夫 ${i}` : 'なし'}</button>`).join('');
document.querySelectorAll('.tabs button').forEach((b, i) => b.addEventListener('click', () => { if (sweeping) return; touched = true; go(i); }));
for (const [k, t] of Object.entries(troubles)) {
  const input = $(`#${k}`);
  input.max = last;
  input.setAttribute('aria-label', `${t.name}時`);
  input.addEventListener('input', () => { if (sweeping) return; touched = true; at[k] = Number(input.value); show(); });
}
$('#sweep').addEventListener('click', sweep);
$('#next').addEventListener('click', () => {
  if (sweeping) return;
  touched = true;
  go((stage + 1) % stages.length);
  event('lab_stage', stage);
  $('#play').scrollIntoView({ block: 'start' });
});
new ResizeObserver(show).observe($('main'));
go(0);

// Where each trouble hurts, stage by stage.
$('#rows').innerHTML = stages.map((s, i) => `<tr><th scope="row">${s.name.split('：')[0]}</th>${Object.keys(troubles).map((k) => {
  const bad = strips[i][k].filter(Boolean).length;
  const cells = runs(strips[i][k]).map(([a, b]) => `<rect x="${a}" width="${b - a + 1}" height="10" fill="var(--red)"/>`).join('');
  return `<td><svg viewBox="0 0 ${places.length} 10" preserveAspectRatio="none" role="img" aria-label="${places.length} か所のうち ${bad} か所で失敗"><rect width="${places.length}" height="10" fill="var(--grid)"/>${cells}</svg></td>`;
}).join('')}</tr>`).join('');

// Every order, worked out here and now.
const kinds = [['cut'], ['stop'], ['cancel'], undefined];
const rows = [['plain', 'なし'], ['written', '1'], ['swept', '1 と 2'], ['marked', '1 と 3'], ['both', '1 と 2 と 3']];
const found = rows.map(([id]) => kinds.map((k) => explore(model(design(id), k ? { kinds: k } : {}))));
$('#grid').innerHTML = found.map((row, i) => `<tr><th scope="row">${rows[i][1]}</th>${row.map((c) => (c.wrongEndings ? '<td class="x">×</td>' : '<td class="o">○</td>')).join('')}</tr>`).join('');
const n = (row, what) => found[row][3][what].toLocaleString('ja');
$('#count').textContent = `いま、あなたの端末で計算しました。全部まぜた場合、工夫 1 だけでは ${n(1, 'orders')} 通りのうち ${n(1, 'wrongOrders')} 通りで失敗します。3 つそろえると、${n(4, 'orders')} 通りのすべてで、画面と明細が合いました。`;
