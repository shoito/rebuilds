// Document checks for rebuilds (ADR-0009). Prints "file:line: message" and exits 1 on problems.
// Usage:
//   node scripts/check.mjs                 # all files, all checks
//   node scripts/check.mjs --no-mermaid    # skip the browser-based Mermaid check
//   node scripts/check.mjs --files a.md b.html
import { existsSync } from 'node:fs';
import path from 'node:path';
import { adrIndexProblems } from './adr-index.mjs';
import { openDecisionsProblems } from './open-decisions.mjs';
import { labProblems } from './lab.mjs';
import { ogProblems, ogUrl } from './og.mjs';
import { pagesProblems } from './pages.mjs';
import { sitemapProblems } from './sitemap.mjs';
import { ADR_FILE, adrTitle, frontmatter, lineOf, listFiles, read, root } from './lib.mjs';

const args = process.argv.slice(2);
const noMermaid = args.includes('--no-mermaid');
const fi = args.indexOf('--files');
const only = fi >= 0 ? args.slice(fi + 1).map((f) => path.relative(root, path.resolve(f))) : null;

const all = listFiles(['*.md', '*.html']);
const targets = only ? all.filter((f) => only.includes(f)) : all;
const md = targets.filter((f) => f.endsWith('.md'));
const html = targets.filter((f) => f.endsWith('.html'));
const problems = [];

// Links in templates resolve where the template is copied to, not where it lives.
const isTemplate = (f) => f.startsWith('docs/templates/');
const stripCode = (t) => t.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' '));

// 1. Relative links in Markdown.
for (const f of md) {
  if (isTemplate(f)) continue;
  const text = stripCode(read(f));
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const target = decodeURI(href.split('#')[0]);
    if (target && !existsSync(path.join(root, path.dirname(f), target))) {
      problems.push(`${f}:${lineOf(text, m.index)}: broken link ${href}`);
    }
  }
}

// 2. ADRs: duplicate numbers, number matches file name, title length for new ADRs (process.md §9).
const TITLE_RULE_FROM = '2026-10-11';
const TITLE_MAX = 60;
const seen = new Map();
for (const f of all.filter((x) => ADR_FILE.test(x))) {
  const num = f.match(ADR_FILE)[2];
  const key = `${path.dirname(f)}/${num}`;
  if (seen.has(key)) problems.push(`${f}:1: duplicate ADR number ${num} (also ${seen.get(key)})`);
  seen.set(key, f);
  if (!targets.includes(f)) continue;
  const text = read(f);
  const t = adrTitle(text);
  if (!t) {
    problems.push(`${f}:1: missing "# ADR-NNNN: <title>" heading`);
    continue;
  }
  if (t.number !== num) problems.push(`${f}:1: heading says ADR-${t.number} but file is ${num}`);
  const date = frontmatter(text).date ?? '';
  if (date >= TITLE_RULE_FROM && [...t.title].length > TITLE_MAX) {
    problems.push(`${f}:1: ADR title is ${[...t.title].length} chars (max ${TITLE_MAX}, process.md §9)`);
  }
}

// 3. ADR indexes are generated from the ADRs.
if (!only || md.some((f) => ADR_FILE.test(f) || f.endsWith('decisions/README.md'))) {
  problems.push(...adrIndexProblems());
}

// 3b. The generated tables in docs/open-decisions.md follow the ADRs and intents.
if (!only || md.some((f) => ADR_FILE.test(f) || f === 'docs/open-decisions.md' || f.endsWith('/intent.md'))) {
  problems.push(...openDecisionsProblems());
}

// 4. Published HTML: GA tag, favicon, site name (AGENTS.md, docs/primer/AUTHORING.md).
for (const f of html) {
  const text = read(f);
  if (!text.includes("gtag('config', 'G-LRH3HT8NDH')")) problems.push(`${f}:1: missing Google Analytics tag G-LRH3HT8NDH`);
  if (!/<link rel="icon" href="[^"]*favicon\.svg"/.test(text)) problems.push(`${f}:1: missing favicon link`);
  if (!text.includes('<meta property="og:site_name" content="rebuilds">')) problems.push(`${f}:1: missing og:site_name`);
  if (f !== '404.html' && (!text.includes('<meta property="og:title"') || !text.includes('<meta property="og:image"'))) problems.push(`${f}:1: missing og:title or og:image (docs/primer/AUTHORING.md)`);
  if (/^systems\/[^/]+\/docs\/primer\/index\.html$/.test(f)) {
    const learn = text.match(/<section class="s" id="learn">([\s\S]*?)<\/section>/);
    if (!learn) problems.push(`${f}:1: missing the「この題材から学べること」section (id="learn", docs/primer/AUTHORING.md)`);
    for (const role of ['PM', 'Dev', 'QA', 'Ops', 'AI エージェント']) {
      if (learn && !learn[1].includes(`<h3>${role}</h3>`)) problems.push(`${f}:1: 「この題材から学べること」has no ${role} card`);
    }
    // Each primer shares its own image (scripts/og.mjs, ADR-0011).
    const id = f.split('/')[1];
    if (!text.includes(`<meta property="og:image" content="${ogUrl(id)}">`)) problems.push(`${f}:1: og:image should be ${ogUrl(id)} (scripts/og.mjs)`);
    // Cross-subject links point at a section that exists (ADR-0011).
    for (const aside of text.matchAll(/<aside class="crosslink[^"]*">([\s\S]*?)<\/aside>/g)) {
      for (const m of aside[1].matchAll(/href="([^"]+)"/g)) {
        const [p, hash] = m[1].split('#');
        const target = path.join(path.dirname(f), p);
        const line = lineOf(text, aside.index);
        if (!existsSync(path.join(root, target))) problems.push(`${f}:${line}: broken cross-subject link ${m[1]}`);
        else if (hash && !read(target).includes(`id="${hash}"`)) problems.push(`${f}:${line}: cross-subject link ${m[1]} has no id="${hash}" in ${target}`);
      }
    }
  }
}

// 4a'. Quiz options give no hint by their length (docs/primer/AUTHORING.md「確認の問い」).
for (const f of html.filter((x) => /(^|\/)docs\/primer\/index\.html$/.test(x))) {
  const text = read(f);
  let n = 0;
  let longest = 0;
  for (const m of text.matchAll(/<div class="quiz" data-answer="(\d)">([\s\S]*?)<\/div>\s*<(?:p|div) class="why">/g)) {
    const opts = [...m[2].matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((x) => [...x[1].replace(/<[^>]+>/g, '').trim()].length);
    if (!opts.length) continue;
    n++;
    const max = Math.max(...opts);
    const ratio = max / Math.min(...opts);
    if (ratio > 2) problems.push(`${f}:${lineOf(text, m.index)}: quiz options differ too much in length (x${ratio.toFixed(1)}, max 2)`);
    const a = Number(m[1]) - 1;
    if (opts[a] === max && opts.filter((o) => o === max).length === 1) longest++;
  }
  if (n >= 3 && longest > Math.ceil(n / 2)) problems.push(`${f}:1: the right answer is the longest option in ${longest} of ${n} quizzes (at most half)`);
}

// 4a. Share images of the primers follow their inputs (scripts/og.mjs).
if (!only || html.length) problems.push(...ogProblems());

// 4b. sitemap.xml lists every published page (scripts/sitemap.mjs).
if (!only || html.length) problems.push(...sitemapProblems());

// 4c. Generated pages follow their sources (scripts/pages.mjs).
if (!only || md.length || html.length) problems.push(...pagesProblems());

// 4d. The models behind the lab pages still say what their pages claim (scripts/lab.mjs, ADR-0012).
if (!only || html.some((f) => f.includes('/lab/'))) problems.push(...(await labProblems()));

// 5. Wording rules that can be checked mechanically (AGENTS.md「言語」).
const WORDING = {
  状態機械: 'ステートマシン',
  状態の機械: 'ステートマシン',
  砂場: 'サンドボックス',
  頁: 'ページ',
  遮断器: 'サーキットブレーカー',
  作業の木: '作業ツリー',
  仮想の機械: '仮想マシン',
  捕らわれのポータル: 'キャプティブポータル',
  鍵の部屋: '署名用の部屋',
  心拍: 'ハートビート',
  墓標: 'トゥームストーン',
  制御の面: 'コントロールプレーン',
  分片: 'シャード',
  防火壁: 'ファイアウォール',
  再水和: 'リハイドレート',
  後方散乱: 'バックスキャッター',
  うるさい隣人: 'ノイジーネイバー',
  試験のベクトル: 'テストベクトル',
};
const wordingRe = new RegExp(Object.keys(WORDING).join('|'), 'g');
for (const f of [...md, ...html]) {
  const text = read(f);
  for (const m of text.matchAll(wordingRe)) {
    // Lines that state the rule itself mention both words.
    const line = text.split('\n')[lineOf(text, m.index) - 1];
    if (line.includes(WORDING[m[0]])) continue;
    problems.push(`${f}:${lineOf(text, m.index)}: write「${WORDING[m[0]]}」, not「${m[0]}」`);
  }
}

// 6. Mermaid syntax (Markdown fences and <pre class="mermaid"> in HTML).
// Loaded lazily so the other checks still run before `npm ci` has installed Mermaid.
if (!noMermaid) {
  const { mermaidProblems } = await import('./mermaid.mjs');
  problems.push(...(await mermaidProblems([...md, ...html])));
}

// 7. Layout of inline SVG figures: text inside its box and the viewBox, no overlaps (scripts/svg.mjs).
if (!noMermaid) {
  const { svgProblems } = await import('./svg.mjs');
  problems.push(...(await svgProblems(html)));
}

for (const p of problems) console.error(p);
console.error(problems.length ? `\n${problems.length} problem(s)` : `ok: ${targets.length} file(s) checked`);
process.exit(problems.length ? 1 : 0);
