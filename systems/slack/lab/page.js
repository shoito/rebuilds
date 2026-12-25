import { explore } from '../../../docs/lab/explore.js';
import { designs, model } from './model.js';
import { clock, run } from './timeline.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const event = (name, step) => window.gtag?.('event', name, { subject: 'slack', step });

const posts = [
  { mark: '傘', text: '傘、忘れずに', lost: '傘を持たずに来ます。' },
  { mark: '南', text: 'やっぱり南口で', lost: '北口で待っています。' },
  { mark: '19', text: 'ごめん、19 時で', lost: '1 時間早く来ます。' },
];
const stages = [
  {
    name: '工夫なし：届いた順に見せる',
    text: 'サーバーは投稿を、つながっている人へ送ります。',
    why: '送った時に切れていた人には、届きません。つなぎ直しても、サーバーはもう送りません。画面は届いた分を並べるだけなので、抜けたことが本人にも分かりません。',
  },
  {
    name: '工夫 1：投稿に番号を振る',
    text: '1 番の次に 3 番が届いたら、2 番を取り直します。失敗する場所は、まだ残っています。',
    why: '番号の飛びに気づけるのは、次の投稿が届いた時です。最後の 1 通が抜けると、次が来るまで気づけません。',
  },
  {
    name: '工夫 2：戻ったら、最後の番号を聞く',
    text: 'トンネルを出たら、読み取り用のレプリカに「最後は何番？」と聞き、足りない分を取り直します。失敗する場所は、まだわずかに残っています。',
    why: 'レプリカは、正本より少し遅れます。3 番がレプリカに届く前に聞くと「最後は 2 番」と返ってくるので、画面は自分が最新だと判断します。次の投稿が来るか画面を開き直すまで、抜けたままです。',
  },
  {
    name: '工夫 3：最後の番号は正本に聞く',
    text: 'トンネルでは、もう失敗しません。そこで障害をもう 1 つ足します。下のボタンで、1 通だけ送り損ねさせてみてください。',
    why: '最後の 1 通だけが届かないと、番号を聞き直すきっかけがありません。トンネルを 3 通目の後ろへ動かしてみてください。切れた人は、戻った時に聞くので直ります。つながり続けている人だけが、抜けたままになります。',
  },
  {
    name: '工夫 4：つながっていても、ときどき比べる',
    text: '手元の最後の番号と正本の番号を、ときどき比べます。トンネルと送り損ねを、両方使ってみてください。',
    why: '',
  },
];
const last = clock.end - clock.tunnel - clock.dial - clock.fetch;
const places = Array.from({ length: last * 2 + 1 }, (_, i) => i / 2);
const strips = stages.map((_, i) => places.map((enter) => Boolean(run(designs[i], { enter }).wrong)));

let stage = 0;
const calm = 2;                      // before the first post, where nothing is lost
let enter = 25.5;                    // at first, between two posts
let dropped = null;
let painted = stages.map(() => 0);   // how many places of the strip are shown
let broke = stages.map(() => false); // the reader has seen this stage fail
let sweeping = false;
let touched = false;

const input = $('#enter');
const svg = $('.dia svg');
input.max = last;

function strip(cells, shown, x, y, h) {
  const w = x(0.5) - x(0) + 0.6;
  return cells.slice(0, shown).map((bad, i) => bad ? `<rect x="${x(places[i] + clock.tunnel / 2) - w / 2}" y="${y}" width="${w}" height="${h}" fill="var(--red)"/>` : '').join('');
}

function draw(r) {
  const design = designs[stage];
  const width = $('.dia').clientWidth;
  const pad = 14;
  const x = (t) => pad + (t / clock.end) * (width - 2 * pad);
  const y = { record: 40, copy: 98, phone: 160, roof: 138, floor: 182, strip: 204 };
  const out = enter + clock.tunnel;
  const parts = [];
  const line = (x1, y1, x2, y2, color, extra = '') => parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2" ${extra}/>`);
  const label = (tx, ty, text, extra = '') => parts.push(`<text x="${tx}" y="${ty}" font-size="12" fill="var(--muted)" stroke="#fff" stroke-width="4" paint-order="stroke" ${extra}>${esc(text)}</text>`);
  const dot = (tx, ty, n, fill, ink, edge) => parts.push(`<circle cx="${tx}" cy="${ty}" r="12" fill="${fill}" stroke="${edge}" stroke-width="2"/><text x="${tx}" y="${ty + 4}" font-size="11.5" font-weight="700" fill="${ink}" text-anchor="middle">${posts[n - 1].mark}</text>`);
  const number = (tx, ty, n) => design.numbers && parts.push(`<text x="${tx + 14}" y="${ty - 8}" font-size="12" font-weight="700" fill="var(--navy)" stroke="#fff" stroke-width="3" paint-order="stroke">${n}</text>`);
  const round = (t1, lane, t2, color, dash = '') => { const m = (t1 + t2) / 2; line(x(t1), y.phone, x(m), y[lane], color, dash); line(x(m), y[lane], x(t2), y.phone, color, dash); };

  for (let t = 0; t <= clock.end; t += 5) parts.push(`<line x1="${x(t)}" y1="${y.record}" x2="${x(t)}" y2="${y.floor}" stroke="var(--grid)"/>`);
  line(x(0), y.record, x(clock.end), y.record, 'var(--ink)');
  line(x(0), y.phone, x(clock.end), y.phone, 'var(--ink)');

  const usesCopy = design.asksOnReturn === 'copy';
  if (usesCopy) line(x(0), y.copy, x(clock.end), y.copy, 'var(--muted)', 'stroke-dasharray="3 4"');
  if (design.compares) for (const t of clock.compare) round(t - 2, 'record', t, '#b9c3cf', 'stroke-dasharray="2 4"');

  // Deliveries: down to the screen, or lost.
  const arrived = new Set(r.log.filter((e) => e.name === 'arrive').map((e) => e.n));
  clock.posts.forEach((t, i) => {
    const n = i + 1;
    const end = t + clock.send + clock.travel;
    if (usesCopy) {
      line(x(t), y.record, x(t + clock.copy), y.copy, 'var(--muted)', 'stroke-dasharray="3 4"');
      parts.push(`<circle cx="${x(t + clock.copy)}" cy="${y.copy}" r="8" fill="#fff" stroke="var(--muted)" stroke-width="1.5"/><text x="${x(t + clock.copy)}" y="${y.copy + 4}" font-size="11" font-weight="700" fill="var(--muted)" text-anchor="middle">${n}</text>`);
    }
    if (arrived.has(n)) {
      line(x(t), y.record, x(end), y.phone, 'var(--navy)');
    } else {
      const roofTime = t + (end - t) * (y.roof - y.record) / (y.phone - y.record);
      const hitsRoof = dropped !== n && roofTime >= enter && roofTime <= out;
      const stop = hitsRoof ? roofTime - 0.5 : t + clock.send;
      const sy = y.record + (y.phone - y.record) * (stop - t) / (end - t);
      line(x(t), y.record, x(stop), sy, 'var(--red)', 'stroke-dasharray="5 4"');
      parts.push(`<path d="M${x(stop) - 6} ${sy - 6}l12 12m0 -12l-12 12" stroke="var(--red)" stroke-width="3" fill="none"/>`);
    }
  });

  // Questions from the phone, and what it gets back.
  const back = r.log.find((e) => e.name === 'back');
  if (back && design.asksOnReturn) {
    round(out, design.asksOnReturn, out + 4, 'var(--green)');
    const told = back.before[design.asksOnReturn];
    if (told) label(Math.min(x(out) + 2, width - 72), y.floor + 14, `最後は ${told} 番`, 'font-weight="700" style="fill:var(--green)"');
  }
  for (const e of r.log.filter((v) => v.name === 'answer')) {
    const fromReturn = back && e.t === back.t + clock.fetch;
    const source = usesCopy && e.before.copy >= e.before.asking ? 'copy' : 'record';
    round(e.t - (fromReturn ? 4 : clock.fetch), source, e.t, 'var(--green)');
  }

  clock.posts.forEach((t, i) => { dot(x(t), y.record, i + 1, 'var(--navy)', '#fff', 'var(--navy)'); number(x(t), y.record, i + 1); });
  for (const n of arrived) { const t = clock.posts[n - 1] + clock.send + clock.travel; dot(x(t), y.phone, n, '#fff', 'var(--navy)', 'var(--navy)'); number(x(t), y.phone, n); }
  for (const e of r.log.filter((v) => v.name === 'answer')) {
    e.after.screen.filter((n) => !e.before.screen.includes(n) && !arrived.has(n)).forEach((n, i) => { dot(x(e.t) + i * 26, y.phone, n, '#fff', 'var(--green)', 'var(--green)'); number(x(e.t) + i * 26, y.phone, n); });
  }

  label(pad - 2, 18, 'サーバーの記録（正本）', 'font-weight="700"');
  if (usesCopy) label(pad - 2, y.copy - 10, 'レプリカ', 'font-weight="700"');
  label(pad - 2, y.roof - 6, '電車の中', 'font-weight="700"');

  // The tunnel. Its foot points at the strip of all the places.
  const [a, b, mid] = [x(enter), x(out), x(enter + clock.tunnel / 2)];
  parts.push(`<path class="tunnel" d="M${a} ${y.floor}V${y.roof + 10}Q${a} ${y.roof} ${a + 10} ${y.roof}H${b - 10}Q${b} ${y.roof} ${b} ${y.roof + 10}V${y.floor}H${mid + 7}L${mid} ${y.floor + 9}L${mid - 7} ${y.floor}Z" fill="var(--tunnel)"/>`);
  parts.push(`<path d="M${mid - 8} ${y.phone - 6}l-6 6l6 6M${mid + 8} ${y.phone - 6}l6 6l-6 6" stroke="#fff" stroke-width="2.5" fill="none"/>`);
  if (!touched) label(mid, y.roof - 6, 'トンネル', 'text-anchor="middle" font-weight="700" style="fill:var(--ink)"');

  if (painted[stage]) parts.push(`<rect x="${x(clock.tunnel / 2)}" y="${y.strip}" width="${x(last) - x(0)}" height="8" fill="var(--grid)"/>`, strip(strips[stage], painted[stage], x, y.strip, 8));
  svg.innerHTML = parts.join('');

  input.style.left = `${x(0)}px`;
  input.style.width = `${x(last + clock.tunnel) - x(0)}px`;
  input.style.setProperty('--thumb', `${x(clock.tunnel) - x(0)}px`);
}

function show() {
  const design = designs[stage];
  const r = run(design, { enter, dropped });
  const has = (n) => r.end.screen.includes(n);
  const bubble = (n, lost) => `<li${lost ? ' class="lost"' : ''}>${design.numbers ? `<b>${n}</b>` : ''}<span>${esc(posts[n - 1].text)}</span></li>`;
  const old = '<li class="old">明日 18 時、北口で</li>';
  $('#record').innerHTML = old + posts.map((_, i) => bubble(i + 1, !has(i + 1))).join('');
  $('#screen').innerHTML = old + r.end.screen.map((n) => bubble(n)).join('');
  const part = (ok, yes, no) => (ok ? yes : `<em>${no}</em>`);
  $('#plan').innerHTML = `<span>予定</span>${part(has(3), '19 時', '18 時')}・${part(has(2), '南口', '北口')}・${part(has(1), '傘', '傘なし')}`;

  const again = r.log.filter((e) => e.name === 'answer').length > 0;
  const verdict = $('#verdict');
  const text = r.wrong
    ? `失敗。${r.missing.map((n) => posts[n - 1].lost).join('')}`
    : again ? '成功。一度抜けましたが、取り直せました。' : '成功。3 通とも、そのまま届きました。';
  if (verdict.textContent !== text) verdict.textContent = text;
  verdict.classList.toggle('ng', Boolean(r.wrong));
  if (r.wrong && !sweeping && touched && !broke[stage]) { broke[stage] = true; event('lab_break', stage); }
  input.value = enter;
  input.setAttribute('aria-valuetext', text);

  const swept = painted[stage] === places.length;
  const bad = strips[stage].filter(Boolean).length;
  const count = swept && !sweeping ? `${places.length} か所を試して、失敗は ${bad} か所でした。` : '';
  $('#why').hidden = !(count || broke[stage]);
  $('#why').textContent = count + (broke[stage] ? stages[stage].why : '');
  $('#sweep').disabled = sweeping;
  $('#next').classList.toggle('go', broke[stage] || swept);
  draw(r);
}

function go(to) {
  stage = to;
  dropped = null;
  if (touched) enter = calm;
  $('#name').textContent = stages[stage].name;
  $('#text').textContent = stages[stage].text;
  $('.drops').hidden = stage < 3;
  $('.drops input').checked = true;
  $('#next').textContent = stage < 4 ? stages[stage + 1].name.replace('：', ' へ：') : 'はじめに戻る';
  document.querySelectorAll('.tabs button').forEach((b, i) => (i === stage ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  show();
}

// Move the tunnel over every place and paint where it fails. End on a place that fails, if there is one.
async function sweep() {
  touched = sweeping = true;
  dropped = null;
  $('.drops input').checked = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; i < places.length; i += 1) {
    enter = places[i];
    painted[stage] = i + 1;
    if (!still) { show(); await new Promise((done) => setTimeout(done, 14)); }
  }
  sweeping = false;
  const bad = strips[stage].map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  enter = bad.length ? places[bad[Math.floor(bad.length / 2)]] : calm;
  if (bad.length) broke[stage] = true;
  event('lab_sweep', stage);
  show();
}

$('.tabs').innerHTML = stages.map((s, i) => `<button type="button" aria-label="${s.name}">${i ? `工夫 ${i}` : 'なし'}</button>`).join('');
document.querySelectorAll('.tabs button').forEach((b, i) => b.addEventListener('click', () => { if (sweeping) return; touched = true; go(i); }));
$('.drops div').innerHTML = ['なし', '傘', '南口', '19 時'].map((t, i) => `<label><input type="radio" name="drop" value="${i}"><span>${t}</span></label>`).join('');
$('.drops').addEventListener('change', (e) => { touched = true; dropped = Number(e.target.value) || null; show(); });
input.addEventListener('input', () => { if (sweeping) return; touched = true; enter = Number(input.value); show(); });
$('#sweep').addEventListener('click', sweep);
$('#next').addEventListener('click', () => {
  if (sweeping) return;
  touched = true;
  go((stage + 1) % stages.length);
  event('lab_stage', stage);
  $('#play').scrollIntoView({ block: 'start' });
});
new ResizeObserver(show).observe($('.dia'));
go(0);

// All five strips, one under another.
$('#rows').innerHTML = stages.map((s, i) => {
  const bad = strips[i].filter(Boolean).length;
  const x = (t) => (t / last) * 1000;
  const cells = strips[i].map((b, k) => (b ? `<rect x="${x(places[k])}" width="${x(0.5) + 1}" height="16" fill="var(--red)"/>` : '')).join('');
  return `<li><div class="name">${s.name}<span>失敗 ${bad} / ${places.length}</span></div><svg viewBox="0 0 1004 16" preserveAspectRatio="none" role="img" aria-label="${places.length} か所のうち ${bad} か所で失敗"><rect width="1004" height="16" fill="var(--grid)"/>${cells}</svg></li>`;
}).join('');

// Every order, worked out here and now.
const kinds = [['tunnel'], ['drop'], ['twice'], ['tunnel', 'drop', 'twice']];
const from = performance.now();
const found = stages.map((_, i) => kinds.map((k) => explore(model(designs[i], { kinds: k }))));
const cheaper = explore(model(designs.find((d) => d.id === 'compare-copy')));
const seconds = (performance.now() - from) / 1000;
$('#grid').innerHTML = found.map((row, i) => `<tr><th scope="row">${stages[i].name.split('：')[0]}</th>${row.map((c) => (c.wrongEndings ? '<td class="x">×</td>' : '<td class="o">○</td>')).join('')}</tr>`).join('');
const words = (n) => {
  const oku = n / 100000000n, man = (n % 100000000n) / 10000n;
  return `${oku ? `${oku.toLocaleString('ja')} 億 ` : ''}${man.toLocaleString('ja')} 万`;
};
$('#count').textContent = `いま、あなたの端末で計算しました（${seconds.toFixed(2)} 秒）。全部まぜた場合、工夫 2 では ${words(found[2][3].orders)}通りのうち ${words(found[2][3].wrongOrders)}通りで、抜けか重複が残ります。工夫 4 では、${words(found[4][3].orders)}通りのすべてで、画面が記録と同じになりました。`;
if (!cheaper.wrongEndings) $('#cheaper').textContent = `直し方を選ぶ時にも使えます。工夫 3 をやめて、ときどきレプリカと比べるだけにしても、${words(cheaper.orders)}通りのすべてで直りました。正本に聞く回数を増やさずに済みます。設計文書は、この形に直しました。ただし、直るまでの時間は比べる間隔しだいです。文書では 60 秒ごとにしています。`;
