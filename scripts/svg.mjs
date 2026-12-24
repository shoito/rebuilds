// Layout check for inline SVG figures in published HTML (ADR-0009).
// Each <svg> is rendered in headless Chrome with the primer styles, and every <text> must
//   1. stay inside the viewBox,
//   2. fit inside the smallest <rect> that holds its center, and
//   3. not overlap another <text>.
// Text widths depend on the installed Japanese fonts, so CI (other fonts) skips this check.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { CHROME_CANDIDATES } from './mermaid.mjs';
import { lineOf, read } from './lib.mjs';

const CSS = 'docs/primer/assets/primer.css';

function extract(files) {
  const svgs = [];
  for (const f of files) {
    const text = read(f);
    for (const m of text.matchAll(/<svg\b[^>]*\bviewBox="[^"]*"[\s\S]*?<\/svg>/g)) {
      if (/class="viz-defs"/.test(m[0])) continue;
      svgs.push({ where: `${f}:${lineOf(text, m.index)}`, src: m[0] });
    }
  }
  return svgs;
}

export async function svgProblems(files) {
  if (process.env.CI) return [];
  const svgs = extract(files.filter((f) => f.endsWith('.html')));
  if (!svgs.length) return [];
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!chrome) return ['svg: Chrome not found (set CHROME_PATH)'];
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800 });
    await page.setContent(`<!doctype html><html lang="ja"><head><style>${read(CSS)}</style></head><body><main><figure class="diagram" id="f"></figure></main></body></html>`);
    const results = await page.evaluate(async (srcs) => {
      await document.fonts.ready;
      const fig = document.getElementById('f');
      const out = [];
      const T = 1.5;
      const inside = (a, b) => a.left >= b.left - T && a.right <= b.right + T && a.top >= b.top - T && a.bottom <= b.bottom + T;
      const area = (r) => Math.max(0, r.width) * Math.max(0, r.height);
      for (const [i, src] of srcs.entries()) {
        fig.innerHTML = src;
        const svg = fig.querySelector('svg');
        svg.style.width = svg.viewBox.baseVal.width + 'px'; // 1 user unit = 1 px
        svg.style.minWidth = '0';
        svg.style.maxWidth = 'none';
        const frame = svg.getBoundingClientRect();
        const rects = [...svg.querySelectorAll('rect')].map((r) => r.getBoundingClientRect()).filter((r) => r.width > 4 && r.height > 4);
        const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim()).map((t) => ({ t, b: t.getBoundingClientRect() }));
        const msgs = [];
        for (const { t, b } of texts) {
          const label = t.textContent.trim().slice(0, 30);
          if (!inside(b, frame)) { msgs.push(`text outside the viewBox: 「${label}」`); continue; }
          // The text's anchor point decides which box it belongs to.
          const anchor = getComputedStyle(t).textAnchor;
          const cx = anchor === 'middle' ? (b.left + b.right) / 2 : anchor === 'end' ? b.right - 2 : b.left + 2;
          const cy = (b.top + b.bottom) / 2;
          const holder = rects.filter((r) => cx > r.left && cx < r.right && cy > r.top && cy < r.bottom).sort((p, q) => area(p) - area(q))[0];
          // A label may span adjacent cells of one row (a strip of days, a bit field).
          let box = holder && { left: holder.left, right: holder.right, top: holder.top, bottom: holder.bottom };
          for (let grown = true; box && grown;) {
            grown = false;
            for (const r of rects) {
              if (Math.abs(r.top - box.top) > 1 || Math.abs(r.bottom - box.bottom) > 1) continue;
              if (r.left < box.left - T && r.right >= box.left - T) { box.left = r.left; grown = true; }
              if (r.right > box.right + T && r.left <= box.right + T) { box.right = r.right; grown = true; }
            }
          }
          if (holder && !inside(b, box)) msgs.push(`text sticks out of its box by ${Math.round(Math.max(b.right - box.right, box.left - b.left, b.bottom - box.bottom, box.top - b.top))}px: 「${label}」`);
        }
        for (let a = 0; a < texts.length; a++) {
          for (let c = a + 1; c < texts.length; c++) {
            const p = texts[a].b, q = texts[c].b;
            const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
            const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
            if (w > 2 && h > 3 && w * h > 0.2 * Math.min(area(p), area(q))) {
              msgs.push(`texts overlap: 「${texts[a].t.textContent.trim().slice(0, 20)}」 and 「${texts[c].t.textContent.trim().slice(0, 20)}」`);
            }
          }
        }
        if (!svg.getAttribute('aria-label') && !svg.querySelector('title') && svg.getAttribute('aria-hidden') !== 'true') msgs.push('svg needs role="img" and aria-label');
        for (const m of msgs) out.push([i, m]);
      }
      return out;
    }, svgs.map((s) => s.src));
    return results.map(([i, msg]) => `${svgs[i].where}: svg: ${msg}`);
  } finally {
    await browser.close();
  }
}
