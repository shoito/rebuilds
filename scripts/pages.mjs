// Generates site pages from the documents (ADR-0009). Usage: node scripts/pages.mjs
//   docs/patterns/index.html  from docs/patterns.md
//   docs/agents/index.html    from docs/agents.md
//   docs/breaking/index.html  from docs/breaking.md
//   docs/glossary/index.html  from every primer's <dl class="glossary">
//   the generated blocks of a primer from its summary.json (scripts/summaries.mjs)
//   index.html                the questions (docs/questions.json, summary.json) and the recent updates (docs/updates.json)
//   systems/*/lab/index.html  the link to the next question that can be played
//   feed.xml                  an Atom feed of docs/updates.json (ADR-0011)
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import { isMain, listFiles, read, root } from './lib.mjs';
import { readingMinutes, summaryPages } from './summaries.mjs';

const SITE = 'https://shoito.github.io/rebuilds/';
const REPO = 'https://github.com/shoito/rebuilds/';

const MD_PAGES = [
  {
    src: 'docs/patterns.md',
    out: 'docs/patterns/index.html',
    description: '同じ設計の問題が、どの題材のどの文書に出てくるかをテーマごとにまとめた索引。',
    lead: '同じ設計の問題が、題材を変えて何度も出てきます。テーマごとに、どの題材のどの文書から読むとよいかをまとめました。',
  },
  {
    src: 'docs/agents.md',
    out: 'docs/agents/index.html',
    description: 'AI エージェントに主に作らせるときの問いに、30 の題材がどう答えたかをまとめた索引。',
    lead: 'AI エージェントを主な作り手にするなら、何を任せず、誤りをどう止めるか。30 の題材の答えを、型ごとに並べました。',
  },
  {
    src: 'docs/breaking.md',
    out: 'docs/breaking/index.html',
    description: '設計が壊れる順番を 18 の型に分けた一覧。型ごとに、例、直し方、自分で順番を選んで試せるページをまとめました。',
    lead: '1 つずつの処理は正しくても、起きる順番によっては、守るはずの約束が守られなくなります。そういう順番を、自分の設計の中で探すための一覧です。',
    toc: false, // its first table is the list of contents
  },
];
const GLOSSARY_OUT = 'docs/glossary/index.html';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rel = (from, to) => path.posix.relative(path.posix.dirname(from), to) || './';
const pageUrl = (out) => SITE + out.replace(/index\.html$/, '');

// Rewrite one href in a Markdown source so it works on the published page `out`.
function rewriteHref(href, src, out) {
  if (href.startsWith(SITE)) return rel(out, href.slice(SITE.length) || 'index.html');
  if (/^([a-z]+:|#)/i.test(href)) return href;
  const [p, hash] = href.split('#');
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(src), decodeURI(p)));
  const anchor = hash ? `#${hash}` : '';
  const page = MD_PAGES.find((x) => x.src === target);
  if (page) return rel(out, page.out) + anchor;
  if (target.endsWith('.html')) return rel(out, target) + anchor;
  const abs = path.join(root, target);
  const kind = existsSync(abs) && statSync(abs).isDirectory() ? 'tree' : 'blob';
  return `${REPO}${kind}/main/${target.replace(/\/$/, '')}${anchor}`;
}

function shell({ out, title, description, body, script = '' }) {
  const back = path.posix.relative(path.posix.dirname(out), '.');
  const up = back ? `${back}/` : '';
  const home = `${up}index.html`;
  return `<!doctype html>
<html lang="ja">
<head>
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-LRH3HT8NDH"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-LRH3HT8NDH');
</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | rebuilds</title>
<meta property="og:site_name" content="rebuilds">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)} | rebuilds">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${pageUrl(out)}">
<meta property="og:image" content="${SITE}docs/primer/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="${esc(description)}">
<link rel="icon" href="${up}docs/primer/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}docs/primer/assets/primer.css?v=20261223f">
<style>
  main.page { margin: 0 auto; padding: 24px 16px 64px; max-width: 980px; }
  .page .hero { margin-bottom: 24px; }
  .page .source { color: var(--muted); font-size: .85em; margin: 3em 0 0; padding-top: 1em; border-top: 1px solid var(--border); }
  .page .page-lead { color: var(--muted); margin: .4em 0 0; max-width: 42em; }
  .page .page-toc { margin: 1em 0 0; padding: 10px 14px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); font-size: .9em; }
  .page .page-toc ol { margin: .3em 0 0; padding-left: 1.4em; columns: 2 16em; }
  .page a.gh::after { content: " ↗"; font-size: .8em; color: var(--muted); }
  .page h2 { font-size: 1.3em; margin: 1.8em 0 .7em; padding-bottom: .35em; border-bottom: 2px solid var(--accent); color: var(--accent-strong); }
  .page tr:has(> td:last-child:empty) td { background: var(--surface); border-right-color: transparent; color: var(--accent-strong); }
  /* Keep cells readable on phones; the table scrolls sideways instead (primer.css). */
  .page table th, .page table td { min-width: 9em; overflow-wrap: break-word; }
</style>
</head>
<body>
<a class="skip" href="#page">本文へ移る</a>
<header class="bar">
  <a class="home" href="${home}" aria-label="題材の一覧へ戻る">← <span>題材の一覧</span></a>
  <div class="title">${esc(title)}</div>
</header>
<main class="page" id="page">
${body}
</main>
${script}</body>
</html>
`;
}

const MERMAID = `<script type="module">
  const blocks = document.querySelectorAll('pre.mermaid');
  if (blocks.length) {
    const mermaid = (await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs')).default;
    mermaid.initialize({ startOnLoad: false, theme: 'base', fontFamily: getComputedStyle(document.body).fontFamily });
    await mermaid.run({ nodes: blocks });
  }
</script>
`;

// GitHub names a heading after its text. Here a section is #s1, #s2, …, and a numbered part ("### 3. …") keeps its number: #k3.
function anchors(text) {
  let sections = 0;
  return new Map([...text.matchAll(/^(?:## (.+)|### ((\d+)\. .+))$/gm)].map(([, section, part, n]) => [
    (section ?? part).toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').replace(/ /g, '-'), section ? `s${(sections += 1)}` : `k${n}`,
  ]));
}

function markdownPage({ src, out, description, lead, toc: showToc = true }) {
  const text = read(src);
  const m = text.match(/^# (.+)\n/);
  if (!m) throw new Error(`${src}: missing "# " heading`);
  const title = m[1].trim();
  const ids = anchors(text);
  const inPage = (href) => {
    const id = ids.get(decodeURIComponent(href.slice(1)));
    if (!id) throw new Error(`${src}: no heading for ${href}`);
    return `#${id}`;
  };
  const marked = new Marked({
    gfm: true,
    walkTokens(t) {
      if (t.type === 'link') t.href = t.href.startsWith('#') ? inPage(t.href) : rewriteHref(t.href, src, out);
    },
    renderer: {
      code({ text: code, lang }) {
        if (lang === 'mermaid') return `<pre class="mermaid">${esc(code)}</pre>\n`;
        return false;
      },
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const part = depth === 3 && inner.match(/^(\d+)\. /);
        if (part) return `<h3 id="k${part[1]}">${inner}</h3>\n`;
        if (depth !== 2) return false;
        toc.push(inner.replace(/<[^>]+>/g, ''));
        return `<h2 id="s${toc.length}">${inner}</h2>\n`;
      },
      link({ href, title: t, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const gh = href.startsWith(REPO) ? ' class="gh"' : '';
        return `<a href="${esc(href)}"${gh}${t ? ` title="${esc(t)}"` : ''}>${inner}</a>`;
      },
    },
  });
  const toc = [];
  const content = marked.parse(text.slice(m[0].length));
  const tocHtml = showToc && toc.length > 2 ? `\n  <nav class="page-toc" aria-label="このページの目次"><strong>目次</strong><ol>${toc.map((t, i) => `<li><a href="#s${i + 1}">${t}</a></li>`).join('')}</ol></nav>` : '';
  const body = `<header class="hero">
  <h1>${esc(title)}</h1>
  <p class="page-lead">${esc(lead)} ↗ の付いたリンクは、GitHub の設計文書に移ります。</p>${tocHtml}
</header>
${content.trim()}
<p class="source">このページは <a href="${REPO}blob/main/${src}">${src}</a> から生成しています。</p>`;
  return shell({ out, title, description, body, script: /<pre class="mermaid">/.test(content) ? MERMAID : '' });
}

// Glossary entries of every primer: [{ term, key, entries: [{ subject, href, dd }] }]
function glossaryGroups(out) {
  const primers = listFiles(['docs/primer/index.html', 'systems/*/docs/primer/index.html']).sort();
  const DISPLAY_NAMES = { mercari: 'メルカリ', 'google-calendar': 'Google カレンダー' };
  const groups = new Map();
  const subjects = new Set();
  for (const f of primers) {
    const html = read(f);
    const t = html.match(/<title>(.+?) \| rebuilds<\/title>/);
    const id = (f.match(/^systems\/([^/]+)\//) || [])[1];
    // Use the display names of the top page where they differ from the page titles.
    const subject = f.startsWith('docs/') ? '共通' : (DISPLAY_NAMES[id] ?? t[1].replace(/ の前提知識$/, ''));
    for (const dl of html.matchAll(/<dl class="glossary">([\s\S]*?)<\/dl>/g)) {
      const ids = (dl[1].match(/<dt id="g-/g) || []).length;
      const items = [...dl[1].matchAll(/<dt id="(g-[^"]+)"[^>]*>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)];
      if (items.length !== ids) throw new Error(`${f}: a <dt id="g-…"> is not followed by <dd>`);
      for (const [, id, dt, dd] of items) {
        const term = dt.replace(/<[^>]+>/g, '').trim();
        const key = term.normalize('NFKC');
        if (!groups.has(key)) groups.set(key, { term, key, entries: [] });
        // Links inside a definition point into its own primer; keep their text only.
        const def = dd.replace(/<\/?a\b[^>]*>/g, '').trim();
        groups.get(key).entries.push({ subject, href: `${rel(out, f)}#${id}`, def });
        subjects.add(subject);
      }
    }
  }
  const collator = new Intl.Collator('ja', { sensitivity: 'base', numeric: true });
  const list = [...groups.values()].sort((a, b) => collator.compare(a.key, b.key) || (a.key < b.key ? -1 : 1));
  for (const g of list) g.entries.sort((a, b) => (a.subject === '共通' ? -1 : b.subject === '共通' ? 1 : collator.compare(a.subject, b.subject)));
  return { list, subjects: subjects.size, sources: primers.length };
}

function glossaryPage() {
  const out = GLOSSARY_OUT;
  const { list, subjects } = glossaryGroups(out);
  const title = '用語の索引';
  const description = '前提知識の資料の用語集を、題材をまたいで 1 つにまとめた索引。';
  const rows = list
    .map((g) => {
      const items = g.entries
        .map((e) => `<li><a class="subj" href="${e.href}">${esc(e.subject)}</a><span class="def">${e.def}</span></li>`)
        .join('');
      return `<div class="entry"><div class="term">${esc(g.term)}</div><ul>${items}</ul></div>`;
    })
    .join('\n');
  const body = `<style>
  .filter { position: sticky; top: 56px; z-index: 10; background: var(--bg); padding: 8px 0 10px; border-bottom: 1px solid var(--border); margin-bottom: 8px; }
  .filter input { width: 100%; font: inherit; padding: 6px 10px; border: 1px solid var(--border); border-radius: var(--radius); }
  .filter input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
  .filter .count { color: var(--muted); font-size: .85em; margin: 4px 0 0; }
  .entry { display: grid; grid-template-columns: minmax(8em, 14em) minmax(0, 1fr); gap: 4px 16px; padding: 10px 0; border-bottom: 1px solid var(--border); }
  .entry[hidden] { display: none; }
  .entry .term { font-weight: 700; color: var(--accent-strong); }
  .entry ul { list-style: none; margin: 0; padding: 0; }
  .entry li + li { margin-top: .4em; }
  .entry li { display: grid; grid-template-columns: 8em minmax(0, 1fr); gap: 0 .6em; }
  .entry .subj { font-size: .85em; font-weight: 700; }
  .entry .def { color: var(--muted); }
  @media (max-width: 560px) { .entry { grid-template-columns: minmax(0, 1fr); } .entry li { grid-template-columns: minmax(0, 1fr); } }
</style>
<header class="hero">
  <h1>${title}</h1>
  <p class="lead">前提知識の資料の用語集を、題材をまたいで 1 つにまとめました。同じ用語は 1 行にまとめ、題材ごとの説明と、資料の用語集へのリンクを並べています。</p>
  <p class="source">このページは、共通の前提知識と各題材の資料（<code>docs/primer/index.html</code>、<code>systems/*/docs/primer/index.html</code>）の用語集から生成しています。</p>
</header>
<div class="filter">
  <input id="q" type="search" placeholder="用語や説明で絞り込む" aria-label="用語や説明で絞り込む" autocomplete="off">
  <p class="count" id="count" aria-live="polite">${list.length} 語（${subjects} の資料：共通の前提知識と ${subjects - 1} 題材）</p>
</div>
<div id="list">
${rows}
</div>`;
  const script = `<script>
  (() => {
    const norm = (s) => s.normalize('NFKC').toLowerCase();
    const rows = Array.from(document.querySelectorAll('#list .entry')).map((el) => ({ el, text: norm(el.textContent) }));
    const q = document.getElementById('q');
    const count = document.getElementById('count');
    const total = count.textContent;
    q.addEventListener('input', () => {
      const v = norm(q.value.trim());
      let n = 0;
      for (const r of rows) { const hit = !v || r.text.includes(v); r.el.hidden = !hit; if (hit) n++; }
      count.textContent = v ? n + ' 語が一致（全 ' + rows.length + ' 語）' : total;
    });
  })();
</script>
`;
  return shell({ out, title, description, body, script });
}

// Updates, newest first (docs/updates.json): { date, title, subject? , url? }.
const UPDATES = 'docs/updates.json';
const FEED_OUT = 'feed.xml';
function updates() {
  const list = JSON.parse(read(UPDATES));
  for (const u of list) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(u.date) || !u.title) throw new Error(`${UPDATES}: each entry needs date (YYYY-MM-DD) and title`);
    if (u.subject && !existsSync(path.join(root, `systems/${u.subject}/docs/primer/index.html`))) throw new Error(`${UPDATES}: no primer for subject ${u.subject}`);
  }
  return [...list].sort((a, b) => b.date.localeCompare(a.date));
}
const updateHref = (u) => u.url || `systems/${u.subject}/docs/primer/index.html`;

function feedXml() {
  const list = updates();
  const entries = list.map((u, i) => {
    const href = SITE + updateHref(u).replace(/index\.html$/, '');
    return `  <entry>
    <title>${esc(u.title)}</title>
    <link href="${esc(href)}"/>
    <id>${SITE}feed.xml#${u.date}-${u.subject || `site-${list.length - i}`}</id>
    <updated>${u.date}T00:00:00+09:00</updated>
  </entry>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>rebuilds の更新</title>
  <link href="${SITE}"/>
  <link rel="self" href="${SITE}feed.xml"/>
  <id>${SITE}</id>
  <updated>${list[0].date}T00:00:00+09:00</updated>
  <author><name>rebuilds</name></author>
${entries}
</feed>
`;
}

// The top page: every question, grouped by what goes wrong (docs/questions.json), and the latest updates.
const QUESTIONS = 'docs/questions.json';
const lab = (id) => `systems/${id}/lab/index.html`;
const hasLab = (s) => existsSync(path.join(root, lab(s.id)));
const question = (id) => esc(JSON.parse(read(`systems/${id}/docs/primer/summary.json`)).question);
function questionsHtml() {
  const groups = JSON.parse(read(QUESTIONS));
  const subjects = groups.flatMap((g) => g.subjects);
  const ids = subjects.map((s) => s.id).sort().join(' ');
  const primers = listFiles(['systems/*/docs/primer/summary.json']).map((f) => f.split('/')[1]).sort().join(' ');
  if (ids !== primers) throw new Error(`${QUESTIONS}: list every subject that has a primer, once`);

  const text = (s) => s.replace(/(\d) /g, '$1&nbsp;'); // no line break between a number and its unit
  const labs = subjects.filter(hasLab).length;
  const rest = subjects.length - labs;
  const row = (s) => {
    const primer = `systems/${s.id}/docs/primer/index.html`;
    const minutes = `約 ${readingMinutes(read(primer))} 分`;
    const end = hasLab(s) ? `${rest ? '<b>動かせる</b>' : ''}<a class="min" href="${primer}">資料 ${minutes}</a>` : `<span class="min">${minutes}</span>`;
    return `<li data-subject="${s.id}"><a class="t" href="${hasLab(s) ? lab(s.id) : primer}">${text(question(s.id))}</a><p><strong>${esc(s.name)}</strong><span>${esc(s.genre)}</span>${end}</p></li>`;
  };
  return `
    <h2>${subjects.length} の問い</h2>
    <p class="small">${rest ? text(`「動かせる」と書いた ${labs} 問は、自分で壊して確かめられます。ほかの ${rest} 問は、図解の資料を読めます。`) : 'どの問いも、起こる順番を自分で選びながら、設計を壊してみることができます。図解で読むときは「資料」をどうぞ。'}</p>
    <div class="cols">
${groups.map((g) => `      <div>
        <h3>${esc(g.title)}</h3>
        <ul class="q">
          ${g.subjects.map(row).join('\n          ')}
        </ul>
      </div>`).join('\n')}
    </div>
    `;
}

function indexPage() {
  const items = updates().slice(0, 4).map((u) => `<li><time>${u.date}</time> <a href="${esc(updateHref(u))}">${esc(u.title)}</a></li>`);
  const blocks = {
    questions: questionsHtml(),
    updates: `
      <ul class="updates">
        ${items.join('\n        ')}
      </ul>
      `,
  };
  return fill('index.html', blocks);
}

function fill(file, blocks) {
  let html = read(file);
  for (const [name, block] of Object.entries(blocks)) {
    const re = new RegExp(`(<!-- generated:${name} -->)[\\s\\S]*?(<!-- /generated:${name} -->)`);
    if (!re.test(html)) throw new Error(`${file}: missing <!-- generated:${name} --> block`);
    html = html.replace(re, (_, open, close) => open + block + close);
  }
  return html;
}

// The kinds of breaking orders that can be tried on each lab page: { slack: [{ n: '5', title: '…' }, …], … }
function kindsToTry() {
  const kinds = {};
  for (const part of read('docs/breaking.md').split(/^### /m).slice(1)) {
    const [, n, title] = part.match(/^(\d+)\. (.+)/);
    const [line = ''] = part.match(/^\*\*試す\*\*：.*$/m) ?? [];
    for (const [, id] of line.matchAll(/systems\/([^/]+)\/lab\//g)) (kinds[id] ??= []).push({ n, title });
  }
  return kinds;
}

// Every page that can be played leads to the next one, in the order of the top page, and to other subjects that break in the same way.
function labPages() {
  const kinds = kindsToTry();
  const labs = JSON.parse(read(QUESTIONS)).flatMap((g) => g.subjects).filter(hasLab);
  return labs.map((s, i) => {
    const next = labs[(i + 1) % labs.length];
    return [lab(s.id), fill(lab(s.id), { next: `
      <li>次の問い：<a href="../../${next.id}/lab/index.html">${question(next.id)}</a>（${esc(next.name)}）</li>${kinds[s.id] ? `
      <li>同じ壊れ方を、ほかの題材で見る：${kinds[s.id].map((k) => `<a href="../../../docs/breaking/index.html#k${k.n}">${esc(k.title)}</a>`).join('、')}</li>` : ''}
      ` })];
  });
}

export function pages() {
  return [...MD_PAGES.map((p) => [p.out, markdownPage(p)]), [GLOSSARY_OUT, glossaryPage()], ...summaryPages(), ...labPages(),
    ['index.html', indexPage()], [FEED_OUT, feedXml()]];
}

export function glossaryStats() {
  const { list, subjects } = glossaryGroups(GLOSSARY_OUT);
  return { terms: list.length, entries: list.reduce((n, g) => n + g.entries.length, 0), subjects };
}

export function pagesProblems() {
  let all;
  try {
    all = pages();
  } catch (e) {
    return [`scripts/pages.mjs:1: ${e.message}`];
  }
  return all
    .filter(([out, html]) => !existsSync(path.join(root, out)) || readFileSync(path.join(root, out), 'utf8') !== html)
    .map(([out]) => `${out}:1: out of date with its source; run \`npm run pages\``);
}

if (isMain(import.meta.url)) {
  for (const [out, html] of pages()) {
    mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
    writeFileSync(path.join(root, out), html);
    console.error(`wrote ${out}`);
  }
  const s = glossaryStats();
  console.error(`glossary: ${s.terms} terms, ${s.entries} entries, ${s.subjects} sources`);
}
