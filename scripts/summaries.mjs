// Renders the reader-level blocks of a primer from systems/<id>/docs/primer/summary.json (ADR-0009):
//   <!-- generated:intro -->      the question, level, reading time, prerequisites and the lab page if there is one, under the h1
//   <!-- generated:cover -->      the question on the slide cover
//   <!-- generated:audience -->   goals, the three ways to read and the symbol guide, at the end of the hero
//   <!-- generated:summary -->    「5 分で読む要点」: the big-picture SVG, three points, the biggest decision
//   <!-- generated:decisions -->  「設計の判断の地図」: chosen and rejected options with their cost, as SVG
// Reader hooks (ADR-0011), from `question`, `scene`, `goals`, `level`, `prerequisites`, `uses` and `decisions[].choice`:
//   「素朴に作ると」 before the summary, 「あなたなら、どれを選ぶか」 before the decision map,
//   and 「振り返り」 after it.
// Each block is replaced between `<!-- generated:NAME -->` and `<!-- /generated:NAME -->`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listFiles, root } from './lib.mjs';

const REPO = 'https://github.com/shoito/rebuilds/blob/main/';
const BLOCKS = ['intro', 'cover', 'audience', 'summary', 'decisions'];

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
  const opts = d.choice.rejected.map((r) => r.short);
  const h = [...d.question].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0, 2166136261); // FNV-1a
  const at = h % (opts.length + 1);
  opts.splice(at, 0, d.choice.chosen);
  return { opts, answer: at + 1 };
}

// Three decisions to pick from: those with a `choice`, leaving out the one already told as「一番大きな決定」.
function choicePicks(s) {
  return s.decisions.filter((d) => d.choice && d.adr !== s.biggest.adr).slice(0, 3);
}

function choiceSection(id, s) {
  const picks = choicePicks(s);
  if (!picks.length) return '';
  const quizzes = picks.map((d) => {
    const { opts, answer } = choiceOrder(d);
    const when = d.choice.rejected.map((r) => `<li><strong>${esc(r.short)}</strong>：${esc(r.when)}</li>`).join('');
    return `<div class="quiz choice" data-answer="${answer}"><p class="q">${esc(d.question)}</p><p class="ctx">前提：${esc(d.choice.context)}</p>` +
      `<div class="opts">${opts.map((o) => `<button>${esc(o)}</button>`).join('')}</div>` +
      `<div class="why"><p>この設計は「${esc(d.choice.chosen)}」を選びました。${esc(d.chosen)}（<a href="${esc(adrHref(id, d.adr))}">ADR-${esc(d.adr)}</a>）</p>` +
      `<p class="cost">引き受けたコスト：${esc(d.cost)}</p><p class="when-h">ほかの案が向くとき</p><ul class="when">${when}</ul></div></div>`;
  }).join('\n    ');
  return `
  <section class="s" id="choose">
    <h2>あなたなら、どれを選ぶか</h2>
    <p>設計の判断の地図に進む前に、主な判断を自分で選んでみます。前提を読んで 1 つ選ぶと、この設計の答えと、引き受けたコスト、ほかの案が向く条件が出ます。正解は 1 つではありません。前提が変われば、答えも変わります。</p>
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
    <p>本家で起きたことではなく、いちばん素直な作り方を選んだと仮定した思考実験です。</p>
    <div class="compare scene">
      <div class="bad"><span class="label">素朴に作ると</span><p>${esc(naive)}</p></div>
    </div>
    <details class="reveal">
      <summary>何が壊れるか、考えてから開く</summary>
      <div class="compare scene">
        <div class="bad"><span class="label">壊れる場面</span><p>${esc(breaks)}</p></div>
        <div class="good"><span class="label">この設計では</span><p>${esc(answer)}</p><p><a href="${esc(href)}">仕組みを読む →</a></p></div>
      </div>
    </details>
  </section>
  `;
}

// The closing section: answer the opening question in your own words, then compare.
function recapSection(s) {
  if (!s.question || !s.goals) return '';
  return `
  <section class="s" id="recap">
    <h2>振り返り：最初の問いに答える</h2>
    <p class="hook-q">${esc(s.question)}</p>
    <p>資料の最初の問いに、自分の言葉で 3 文で答えてみます。書けたら、下を開いて比べます。</p>
    <details class="reveal">
      <summary>この設計の答えと、確かめたいこと</summary>
      <p>${esc(s.scene ? s.scene.answer : s.biggest.body)}</p>
      <p class="goals-h">次のことができれば、この資料の目標に届いています。</p>
      <ul class="goals">${s.goals.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
      <p class="hint">足りないところは、<a href="#summary">5 分で読む要点</a>の 3 つから、該当する節へ戻ります。</p>
    </details>
  </section>
  `;
}

// Section titles of the common primer, for「先に読むと楽な共通の前提知識」.
let commonTitles;
function commonTitle(key) {
  if (!commonTitles) {
    const html = readFileSync(path.join(root, 'docs/primer/index.html'), 'utf8');
    commonTitles = new Map([...html.matchAll(/<section class="s" id="([a-z0-9-]+)">\s*<h2>([^<]+)<\/h2>/g)].map((m) => [m[1], m[2].trim()]));
  }
  return commonTitles.get(key);
}

const LEVELS = ['入門', '標準', '発展'];
const len = (t) => [...String(t)].length;

// Reading time from the hand-written text only (generated blocks, figures, code and the glossary left out), at 600 characters a minute.
export function readingMinutes(html) {
  const text = html
    .replace(/<!-- generated:(\w+) -->[\s\S]*?<!-- \/generated:\1 -->/g, '')
    .replace(/<(script|style|svg|pre|dl)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, '');
  return Math.max(10, Math.round(len(text) / 600 / 5) * 5);
}

function validateHooks(file, s, html) {
  const fail = (m) => { throw new Error(`${file}: ${m}`); };
  if (s.question !== undefined) {
    const n = len(s.question);
    if (n < 8 || n > 32) fail(`question should be 8-32 characters (now ${n})`);
    if (/[？?]$/.test(s.question)) fail('question ends without「？」');
  }
  if (s.scene) {
    for (const k of ['naive', 'breaks', 'answer', 'href']) if (!s.scene[k]) fail(`scene.${k} is missing`);
    const target = s.scene.href.replace(/^#/, '');
    if (!html.includes(`id="${target}"`)) fail(`scene.href #${target} is not in the primer`);
  }
  if (s.goals !== undefined) {
    if (!Array.isArray(s.goals) || s.goals.length !== 3) fail('goals should be 3 items');
    for (const g of s.goals) if (len(g) < 10 || len(g) > 60 || !/(できる|られる)$/.test(g)) fail(`goal should be 10-60 characters and end with「できる」「られる」: ${g}`);
  }
  if (s.level !== undefined && !LEVELS.includes(s.level)) fail(`level should be one of ${LEVELS.join('・')}`);
  if (s.prerequisites !== undefined && (len(s.prerequisites) < 6 || len(s.prerequisites) > 70)) fail('prerequisites should be 6-70 characters');
  if (s.uses !== undefined) {
    if (!Array.isArray(s.uses) || s.uses.length < 1 || s.uses.length > 4) fail('uses should list 1-4 sections of the common primer');
    for (const u of s.uses) if (!commonTitle(u)) fail(`uses: no section id="${u}" in docs/primer/index.html`);
  }
  for (const d of s.decisions) {
    if (!d.choice) continue;
    const c = d.choice;
    if (!c.context || len(c.context) > 70) fail(`choice.context (1-70 characters) for「${d.question}」`);
    if (!Array.isArray(c.rejected) || c.rejected.length < 1) fail(`choice needs 1 or more rejected options for「${d.question}」`);
    const opts = [c.chosen, ...c.rejected.map((r) => r.short)];
    for (const o of opts) if (!o || len(o) < 4 || len(o) > 30) fail(`choice option should be 4-30 characters: ${o}`);
    const ratio = Math.max(...opts.map(len)) / Math.min(...opts.map(len));
    if (ratio > 1.6) fail(`choice options differ too much in length (x${ratio.toFixed(2)}, max 1.6) for「${d.question}」`);
    for (const r of c.rejected) if (!r.when || len(r.when) > 70) fail(`choice.rejected.when (1-70 characters) for ${r.short}`);
  }
  if (STRICT) {
    for (const k of ['question', 'scene', 'goals', 'level', 'prerequisites', 'uses']) if (s[k] === undefined) fail(`${k} is missing (ADR-0011)`);
    if (choicePicks(s).length < 2) fail('at least 2 decisions (besides the biggest one) need a choice (ADR-0011)');
  }
}
// Every primer must have the reader hooks; turn off only while adding them.
const STRICT = true;

// The first hand-written section after the generated summary: where「20〜30 分で読む」starts.
function firstBodyId(html) {
  const after = html.split('<!-- /generated:summary -->')[1] || '';
  const ids = [...after.matchAll(/<section class="s" id="([a-z0-9-]+)">/g)].map((m) => m[1]).filter((x) => x !== 'learn');
  return ids[0] || 'summary';
}

function blocks(id, s, html) {
  const minutes = readingMinutes(html);
  const meta = [s.level ? `<span class="level">${esc(s.level)}</span>` : '', `約 ${minutes} 分`, s.prerequisites ? `前提：${esc(s.prerequisites)}` : '']
    .filter(Boolean).join('<span class="sep"> · </span>');
  const lab = existsSync(path.join(root, `systems/${id}/lab/index.html`))
    ? '\n    <p><a href="../../lab/index.html">自分で壊して確かめる（5&nbsp;分）</a></p>' : '';
  const intro = `
    ${s.question ? `<p class="hook-q">${esc(s.question)}</p>` : ''}
    <p class="meta">${meta}</p>${lab}
    `;
  const cover = s.question ? `
    <p class="hook-q">${esc(s.question)}</p>
    ` : '\n    ';
  const common = '../../../../docs/primer/index.html';
  const uses = (s.uses || []).map((u) => `<a href="${common}#${u}">${esc(commonTitle(u))}</a>`).join('・');
  const goals = s.goals ? `
    <div class="goals-box"><p class="goals-h">読み終えると、できること</p><ul class="goals">${s.goals.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>` : '';
  const audience = `${goals}
    <nav class="audience" aria-label="読み方を選ぶ">
      <a href="#summary"><strong>5 分で読む</strong><span>全体像の図と要点 3 つ</span></a>
      <a href="#${firstBodyId(html)}"><strong>${minutes} 分ほどで読む</strong><span>前提知識を図解で順に</span></a>
      <a href="#choose"><strong>判断から読む</strong><span>自分で選んでから、設計の判断の地図へ</span></a>
    </nav>
    <details class="before">
      <summary>読む前に：記号の意味${uses ? 'と、先に読むと楽な共通の資料' : ''}</summary>
      <ul>
        <li><strong>ADR-0001</strong> などは、設計の判断の記録の番号です（<a href="${common}#adr">ADR とは</a>）。</li>
        <li><strong>S1・S2・S3</strong> は、規模の段階です。S1 が最初に作る大きさです（<a href="${common}#stages">規模の段階</a>）。</li>
        <li><strong>REQ-…・NFR-…・PROP-…</strong> は、要件・非機能要件・性質の ID です（<a href="${common}#requirements">要件の書き方</a>）。</li>
        <li><strong>E1・E1-S2</strong> は、作る順の計画（roadmap）の Epic と Story の番号です（<a href="${common}#lifecycle">開発の流れ</a>）。</li>
      </ul>
      ${uses ? `<p>先に読むと楽な共通の前提知識：${uses}</p>` : ''}
    </details>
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
    <p class="hint">続きは、次の節から順に読みます。設計の判断だけを見たいときは、<a href="#choose">あなたなら、どれを選ぶか</a>へ。</p>
  </section>
  `;
  const decisions = `${choiceSection(id, s)}
  <section class="s" id="decisions">
    <h2>設計の判断の地図</h2>
    <p>${esc(s.decisionsLead)}</p>
    <figure class="diagram">
      ${decisionsSvg(id, s.decisions)}
      <figcaption>各行の ADR に、比べた案と理由、確かめ方があります</figcaption>
    </figure>
  </section>
  ${recapSection(s)}`;
  return { intro, cover, audience, summary, decisions };
}

function render(file, html) {
  const id = file.split('/')[1];
  const s = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  validateHooks(file, s, html);
  const b = blocks(id, s, html);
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
