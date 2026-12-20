// Renders the reader-level blocks of a primer from systems/<id>/docs/primer/summary.json (ADR-0009):
//   <!-- generated:audience -->   the three ways to read, at the end of the hero
//   <!-- generated:summary -->    「5 分で読む要点」: the big-picture SVG, three points, the biggest decision
//   <!-- generated:decisions -->  「設計の判断の地図」: chosen and rejected options with their cost, as SVG
// Reader hooks (ADR-0011), from the optional `question` and `scene` and from `decisions`:
//   the question at the top of the audience block, 「素朴に作ると」 before the summary,
//   and 「あなたならどちら」 (pick an option, then see the chosen one) before the decision map.
// Each block is replaced between `<!-- generated:NAME -->` and `<!-- /generated:NAME -->`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listFiles, root } from './lib.mjs';

const REPO = 'https://github.com/shoito/rebuilds/blob/main/';
const BLOCKS = ['audience', 'summary', 'decisions'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Rough text width: full-width characters take 1em, capitals about 0.7em, the rest about 0.6em.
const charWidth = (c, size) => (/[　-鿿＀-￯]/.test(c) ? size : /[A-Z]/.test(c) ? size * 0.7 : size * 0.6);
const NO_LINE_START = /^[、。）」』・ー]/;

// Greedy line breaking that keeps words (ASCII and Japanese) together.
const KATAKANA = /^[\u30A1-\u30FA\u30FC-\u30FF]+$/u; // without the middle dot ・
const SEGMENTER = new Intl.Segmenter('ja', { granularity: 'word' });

// Avoid a last line of only one or two characters: narrow the measure until the
// tail grows, as long as the number of lines stays the same.
function wrap(text, width, size) {
  const lines = greedyWrap(text, width, size);
  if (lines.length < 2) return lines;
  for (let w = width - size; w >= width * 0.6; w -= size) {
    const tail = lines.at(-1);
    if ([...tail].length > 2) break;
    const next = greedyWrap(text, w, size);
    if (next.length !== lines.length) break;
    lines.splice(0, lines.length, ...next);
  }
  return lines;
}

function greedyWrap(text, width, size) {
  // Break at Japanese word boundaries so lines never split inside a word;
  // a single word wider than the box falls back to per-character breaks.
  const segs = [];
  for (const { segment } of SEGMENTER.segment(String(text))) {
    if (KATAKANA.test(segment) && KATAKANA.test(segs.at(-1) || '')) segs[segs.length - 1] += segment;
    else segs.push(segment);
  }
  const tokens = segs.flatMap((segment) =>
    [...segment].reduce((n, c) => n + charWidth(c, size), 0) > width ? [...segment] : [segment]);
  const lines = [];
  let line = '';
  let w = 0;
  for (const t of tokens) {
    const tw = [...t].reduce((n, c) => n + charWidth(c, size), 0);
    if (w + tw > width && line.trim() && !NO_LINE_START.test(t)) {
      lines.push(line.trim());
      line = t.trimStart();
      w = [...line].reduce((n, c) => n + charWidth(c, size), 0);
    } else {
      line += t;
      w += tw;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

const textLines = (lines, x, y, size, lh, attrs = '') =>
  lines.map((l, i) => `<text x="${x}" y="${y + i * lh}" style="font-size:${size}px"${attrs}>${esc(l)}</text>`).join('');

function adrHref(id, adr) {
  const dir = path.join(root, 'systems', id, 'docs/decisions');
  const file = existsSync(dir) && readdirSync(dir).find((f) => f.startsWith(`${adr}-`));
  if (!file) throw new Error(`ADR-${adr} not found in systems/${id}/docs/decisions`);
  return `${REPO}systems/${id}/docs/decisions/${file}`;
}

// Big picture: actors on the left, this system in the middle, outside services on the right.
function overviewSvg(o) {
  const W = 800, PAD = 12, BOX_H = 52, GAP = 12;
  const A = { x: 0, w: 160 }, C = { x: 300, w: 200 }, E = { x: 640, w: 160 };
  const n = Math.max(o.actors.length, o.external.length, Math.ceil((o.core.parts.length * 40 + 40) / (BOX_H + GAP)));
  const H = PAD * 2 + n * (BOX_H + GAP) - GAP;
  const rowY = (i, count) => PAD + ((n - count) * (BOX_H + GAP)) / 2 + i * (BOX_H + GAP);
  const box = (x, y, w, label, cls) => {
    const lines = wrap(label, w - 12, 15).slice(0, 2);
    const ty = y + BOX_H / 2 - ((lines.length - 1) * 18) / 2 + 5;
    return `<rect x="${x}" y="${y}" width="${w}" height="${BOX_H}" rx="4" class="${cls}"/>` +
      textLines(lines, x + w / 2, ty, 15, 18, ' text-anchor="middle"');
  };
  const arrow = (x1, x2, y, label, dir) => {
    const lines = wrap(label, x2 - x1 - 8, 13).slice(0, 2);
    const start = dir === 'both' ? ' marker-start="url(#sm-arrow-start)"' : '';
    return `<line x1="${x1 + 4}" y1="${y}" x2="${x2 - 4}" y2="${y}" class="sm-line" marker-end="url(#sm-arrow)"${start}/>` +
      textLines(lines, (x1 + x2) / 2, y - 7 - (lines.length - 1) * 15, 13, 15, ' text-anchor="middle" class="sm-label"');
  };
  const parts = [];
  o.actors.forEach((a, i) => {
    const y = rowY(i, o.actors.length);
    parts.push(box(A.x, y, A.w, a.label, 'sm-actor'), arrow(A.x + A.w, C.x, y + BOX_H / 2, a.flow, a.dir));
  });
  o.external.forEach((e, i) => {
    const y = rowY(i, o.external.length);
    parts.push(box(E.x, y, E.w, e.label, 'sm-ext'), arrow(C.x + C.w, E.x, y + BOX_H / 2, e.flow, e.dir));
  });
  parts.push(`<rect x="${C.x}" y="${PAD}" width="${C.w}" height="${H - PAD * 2}" rx="6" class="sm-core"/>`);
  parts.push(`<text x="${C.x + C.w / 2}" y="${PAD + 26}" text-anchor="middle" class="sm-core-title">${esc(o.core.label)}</text>`);
  const top = PAD + 26 + (H - PAD * 2 - 26 - o.core.parts.length * 40) / 2;
  o.core.parts.forEach((p, i) => {
    if (wrap(p, C.w - 40, 13).length > 1) throw new Error(`core part too long for one line: ${p}`);
    const y = top + i * 40;
    parts.push(`<rect x="${C.x + 16}" y="${y}" width="${C.w - 32}" height="30" rx="15" class="sm-part"/>` +
      `<text x="${C.x + C.w / 2}" y="${y + 20}" text-anchor="middle" style="font-size:13px">${esc(p)}</text>`);
  });
  // Insert a space where Japanese meets a Latin word, as the writing rules ask.
  const jp = (t) => t.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])([A-Za-z0-9])/gu, '$1 $2')
    .replace(/([A-Za-z0-9])([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '$1 $2');
  const legend = jp(`${o.actors.map((a) => a.label).join('、')}が、${o.core.label}を使う。${o.core.label}は${o.external.map((e) => e.label).join('、')}とつながる`);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(legend)}" class="summary-map">` +
    '<defs><marker id="sm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="sm-head"/></marker>' +
    '<marker id="sm-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10,0 L0,5 L10,10 z" class="sm-head"/></marker></defs>' +
    parts.join('') + '</svg>';
}

// Decision map: one row per decision — the question, the chosen option (with its ADR), the rejected ones, the cost taken on.
function decisionsSvg(id, decisions) {
  const W = 800, Q = { x: 4, w: 170 }, CH = { x: 186, w: 320 }, CO = { x: 520, w: 280 };
  let y = 44;
  const rows = [];
  for (const d of decisions) {
    const q = wrap(d.question, Q.w - 8, 15);
    const ch = wrap(d.chosen, CH.w - 24, 15);
    const rej = d.rejected.flatMap((r) => wrap(`× ${r}`, CH.w - 8, 13));
    const co = wrap(d.cost, CO.w - 24, 14);
    const chH = 16 + ch.length * 20 + 22;
    const h = Math.max(q.length * 20, chH + 8 + rej.length * 17, 16 + co.length * 19 + 12) + 24;
    const top = y + 12;
    rows.push(
      `<line x1="0" y1="${y}" x2="${W}" y2="${y}" class="dm-rule"/>`,
      textLines(q, Q.x, top + 16, 15, 20, ' class="dm-q"'),
      `<rect x="${CH.x}" y="${top}" width="${CH.w}" height="${chH}" rx="4" class="dm-chosen"/>`,
      textLines(ch, CH.x + 12, top + 22, 15, 20),
      `<a href="${esc(adrHref(id, d.adr))}"><text x="${CH.x + CH.w - 12}" y="${top + chH - 10}" text-anchor="end" class="dm-adr">ADR-${esc(d.adr)} →</text></a>`,
      textLines(rej, CH.x + 4, top + chH + 20, 13, 17, ' class="dm-rej"'),
      `<rect x="${CO.x}" y="${top}" width="${CO.w}" height="${16 + co.length * 19 + 4}" rx="4" class="dm-cost"/>`,
      textLines(co, CO.x + 12, top + 22, 14, 19),
    );
    y += h;
  }
  const head = [
    [Q.x, '論点'], [CH.x, '選んだ案（× は選ばなかった案）'], [CO.x, '引き受けたコスト'],
  ].map(([x, t]) => `<text x="${x}" y="26" class="dm-head">${t}</text>`).join('');
  const label = decisions.map((d) => `${d.question}：${d.chosen}`).join('。');
  return `<svg viewBox="0 0 ${W} ${y}" role="img" aria-label="${esc(label)}" class="decision-map">${head}${rows.join('')}</svg>`;
}

// Put the chosen option at a fixed but varied place, so it is not always first.
function choiceOrder(d) {
  const opts = d.rejected.slice(0, 3);
  const h = [...d.question].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0, 2166136261); // FNV-1a
  const at = h % (opts.length + 1);
  opts.splice(at, 0, d.chosen);
  return { opts, answer: at + 1 };
}

function choiceSection(id, decisions) {
  const picks = decisions.filter((d) => d.rejected.length).slice(0, 3);
  if (!picks.length) return '';
  const quizzes = picks.map((d) => {
    const { opts, answer } = choiceOrder(d);
    return `<div class="quiz choice" data-answer="${answer}"><p class="q">${esc(d.question)}</p><div class="opts">${opts.map((o) => `<button>${esc(o)}</button>`).join('')}</div>` +
      `<p class="why">この設計は「${esc(d.chosen)}」を選びました（<a href="${esc(adrHref(id, d.adr))}">ADR-${esc(d.adr)}</a>）。<span class="cost">引き受けたコスト：${esc(d.cost)}</span></p></div>`;
  }).join('\n    ');
  return `
  <section class="s" id="choose">
    <h2>あなたならどちらを選ぶか</h2>
    <p>設計の判断の地図に進む前に、主な判断を自分で選んでみます。選ぶと、この設計の答えと、そのために引き受けたコストが出ます。正解は 1 つではありません。</p>
    ${quizzes}
  </section>
  `;
}

function sceneSection(s) {
  if (!s.scene) return '';
  const { naive, breaks, answer, href } = s.scene;
  return `
  <section class="s" id="naive">
    <h2>素朴に作ると、何が壊れるか</h2>
    <div class="compare scene">
      <div class="bad"><span class="label">素朴に作ると</span><p>${esc(naive)}</p><p>${esc(breaks)}</p></div>
      <div class="good"><span class="label">この設計では</span><p>${esc(answer)}</p><p><a href="${esc(href)}">仕組みを読む →</a></p></div>
    </div>
  </section>
  `;
}

function validateHooks(file, s, html) {
  if (s.question !== undefined) {
    const n = [...s.question].length;
    if (n < 8 || n > 32) throw new Error(`${file}: question should be 8-32 characters (now ${n})`);
    if (/[？?]$/.test(s.question)) throw new Error(`${file}: question ends without「？」`);
  }
  if (s.scene) {
    for (const k of ['naive', 'breaks', 'answer', 'href']) if (!s.scene[k]) throw new Error(`${file}: scene.${k} is missing`);
    const target = s.scene.href.replace(/^#/, '');
    if (!html.includes(`id="${target}"`)) throw new Error(`${file}: scene.href #${target} is not in the primer`);
  }
}

function blocks(id, s) {
  const question = s.question ? `
    <p class="hook-q">${esc(s.question)}</p>` : '';
  const audience = `${question}
    <nav class="audience" aria-label="読み方を選ぶ">
      <a href="#summary"><strong>5 分で読む</strong><span>全体像の図と要点 3 つ</span></a>
      <a href="#learn"><strong>20〜30 分で読む</strong><span>前提知識を図解で順に</span></a>
      <a href="#decisions"><strong>エキスパート向け</strong><span>設計の判断と、選ばなかった案</span></a>
    </nav>
    `;
  const points = s.points.map((p, i) =>
    `<div class="card"><p class="point-n">${i + 1}</p><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p><p><a href="${esc(p.href)}">詳しく →</a></p></div>`).join('\n      ');
  const summary = `${sceneSection(s)}
  <section class="s" id="summary">
    <h2>5 分で読む要点</h2>
    <p>${esc(s.lead)}</p>
    <figure class="diagram">
      ${overviewSvg(s.overview)}
      <figcaption>全体像：誰が、この設計と何をやり取りするか</figcaption>
    </figure>
    <div class="cards summary-points">
      ${points}
    </div>
    <div class="callout key-decision"><p><strong>この設計で一番大きな決定</strong>：${esc(s.biggest.title)}。${esc(s.biggest.body)}（<a href="${esc(adrHref(id, s.biggest.adr))}">ADR-${esc(s.biggest.adr)}</a>）</p></div>
    <p class="hint">続きは、次の節から順に読みます。設計の判断だけを見たいときは、<a href="#decisions">設計の判断の地図</a>へ。</p>
  </section>
  `;
  const decisions = `${choiceSection(id, s.decisions)}
  <section class="s" id="decisions">
    <h2>設計の判断の地図</h2>
    <p>${esc(s.decisionsLead)}</p>
    <figure class="diagram">
      ${decisionsSvg(id, s.decisions)}
      <figcaption>各行の ADR に、比べた案と理由、確かめ方があります</figcaption>
    </figure>
  </section>
  `;
  return { audience, summary, decisions };
}

function render(file, html) {
  const id = file.split('/')[1];
  const s = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  validateHooks(file, s, html);
  const b = blocks(id, s);
  let out = html;
  for (const name of BLOCKS) {
    const re = new RegExp(`(<!-- generated:${name} -->)[\\s\\S]*?(<!-- /generated:${name} -->)`);
    if (!re.test(out)) throw new Error(`${file}: the primer has no <!-- generated:${name} --> block`);
    out = out.replace(re, `$1${b[name]}$2`);
  }
  return out;
}

// [primer path, rendered primer] for every subject with a summary.json.
export function summaryPages() {
  return listFiles(['systems/*/docs/primer/summary.json']).map((f) => {
    const primer = f.replace(/summary\.json$/, 'index.html');
    return [primer, render(f, readFileSync(path.join(root, primer), 'utf8'))];
  });
}

// Render one subject only, so parallel authors do not rewrite each other's primers.
// Usage: node scripts/summaries.mjs <subject-id>
if (import.meta.url === `file://${process.argv[1]}`) {
  const id = process.argv[2];
  const file = `systems/${id}/docs/primer/summary.json`;
  if (!id || !existsSync(path.join(root, file))) throw new Error(`usage: node scripts/summaries.mjs <subject-id> (needs ${file})`);
  const primer = file.replace(/summary\.json$/, 'index.html');
  writeFileSync(path.join(root, primer), render(file, readFileSync(path.join(root, primer), 'utf8')));
  console.error(`wrote ${primer}`);
}
